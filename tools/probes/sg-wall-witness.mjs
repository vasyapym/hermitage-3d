// tools/probes/sg-wall-witness.mjs — 117-wall-witness: ONE frozen hall view replayed with three
// interchangeable lighting inputs on the product's own lightMap slots (technique A, the lmprobe hook):
// ktx2 = the shipped lm/<state>.ktx2 as the page loaded it (leg a; leg b again after the restore = the noise floor)
// png = the encoder's exact 8-bit toktx input, the stage lm/<state>.png (flipY false, linear, uv1, LinearFilter)
// exr = the denoised EXR banded by the shipped white point, float16 (sg-wall-witness-exr.py)
// Both bound states (A on material.lightMap, B on the patched lmB uniform) are substituted with their OWN
// state's input; lightMapIntensity/lmScale (wA·eff, wB·eff) are never touched. Pose, projection, viewport,
// DPR, exposure and the renderer facts are read per shot and must be identical across the four shots.
// Frames land under probes/ (gitignored). COMMITTED code, never run by CI.
// pnpm build && node tools/probes/sg-wall-witness.mjs
// env: WITNESS_AT (UTC ISO) WITNESS_LABEL WITNESS_STOP (H0..H4) WITNESS_VIEWPORT=1280x720@1 WITNESS_CROP=96
// WITNESS_CLASS=<regex over object/material names> WITNESS_STAGE=<cache dir> WITNESS_BASE=<served build>
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { PNG } from 'pngjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOM = 'st-george';
const STATES = ['day', 'dusk', 'nightChandeliers'];
const FILE = { day: 'day', dusk: 'dusk', nightChandeliers: 'night' };
const DIR = { day: 'bake-day', dusk: 'bake-dusk', nightChandeliers: 'bake-night' };
const GAIN = 2; // src/content/lightmap-look.ts:53-61 — eff = wp × gain
const STOPS = {
  H0: [93.5, 11.65, 14.5],
  H1: [103, 11.65, 14.5],
  H2: [114.5, 11.65, 14.5],
  H3: [124, 11.65, 14.5],
  H4: [130.5, 11.65, 14.5],
};
const AT = process.env.WITNESS_AT ?? '2026-12-12T06:20:00Z';
const LABEL = process.env.WITNESS_LABEL ?? 'dim';
const STOP = process.env.WITNESS_STOP ?? 'H0';
const STAGE =
  process.env.WITNESS_STAGE ?? join(ROOT, 'node_modules/.cache/zimny-asset-stage', ROOM);
const CROP = Number(process.env.WITNESS_CROP ?? 96);
const CLASS = new RegExp(
  process.env.WITNESS_CLASS ?? 'wall|shaft|column|marble|plaster|pilaster',
  'i',
);
const VP = /^(\d+)x(\d+)@([\d.]+)$/.exec(process.env.WITNESS_VIEWPORT ?? '1280x720@1');
if (!VP) throw new Error('WITNESS_VIEWPORT must be WxH@dpr');
const VIEWPORT = { width: Number(VP[1]), height: Number(VP[2]) };
const DPR = Number(VP[3]);
const INPUTS = join(ROOT, 'probes', 'sg-wall-witness', 'inputs');
const OUT = join(ROOT, 'probes', 'sg-wall-witness', LABEL);
const HIDE =
  '#title, #scrub, #chrome-row, #lang-toggle, #index-open, #index-dialog, #travel-hint, #edge-prompt, #hud, #caption, #caption-title, #load-line, #touch-rail { visibility: hidden !important; }';
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
};
const manifest = JSON.parse(
  readFileSync(join(ROOT, 'public/assets', ROOM, 'manifest.json'), 'utf8'),
);
const WP = manifest.lightmaps.intensity;
const EFF = Object.fromEntries(STATES.map((s) => [s, WP[s] * GAIN]));
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const stagePath = (s, ext) => join(STAGE, DIR[s], 'lm', `${FILE[s]}.${ext}`);
const rawPath = (s) => join(INPUTS, `${FILE[s]}.rgba16f`);

const identity = () => {
  const log = readFileSync(join(ROOT, 'tools/bake-logs', `${ROOM}.json`), 'utf8');
  return Object.fromEntries(
    STATES.map((s) => {
      const row = manifest.files.find((f) => f.path === `lm/${FILE[s]}.ktx2`);
      const k = sha(stagePath(s, 'ktx2'));
      const e = sha(stagePath(s, 'exr'));
      const raw = existsSync(`${rawPath(s)}.json`)
        ? JSON.parse(readFileSync(`${rawPath(s)}.json`, 'utf8'))
        : null;
      return [
        s,
        {
          wp: WP[s],
          eff: EFF[s],
          ktx2Sha: k,
          ktx2MatchesManifest: k === row?.sha256,
          exrSha: e,
          exrShaInBakeLog: log.includes(e),
          pngSha: sha(stagePath(s, 'png')),
          banded: raw && {
            present: existsSync(rawPath(s)),
            wpMatches: Math.abs(raw.whitePoint - WP[s]) < 1e-9,
            exrMatches: raw.exrSha256 === e,
            dims: [raw.width, raw.height],
            pngVsRoundedBand: raw.pngVsRoundedBand,
            meanAbs: raw.pngVsRoundedBandMeanAbs,
            flippedControlMeanAbs: raw.flippedControlMeanAbs,
          },
        },
      ];
    }),
  );
};

const serve = () =>
  new Promise((ok) => {
    const dist = join(ROOT, 'dist');
    if (!existsSync(join(dist, 'index.html')))
      throw new Error('witness: dist/index.html missing — pnpm build first');
    const threeDir = dirname(createRequire(import.meta.url).resolve('three'));
    const srv = createServer((req, res) => {
      const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
      let file = join(dist, url === '/' ? 'index.html' : url);
      if (url.startsWith('/__witness/three.'))
        file = join(threeDir, url.slice('/__witness/'.length)); // three.module.js imports three.core.js internally — serve the build dir
      else if (url.startsWith('/__witness/stage/'))
        file = join(STAGE, url.slice('/__witness/stage/'.length));
      else if (url.startsWith('/__witness/inputs/'))
        file = join(INPUTS, url.slice('/__witness/inputs/'.length));
      if (!existsSync(file)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        'content-type': MIME[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(readFileSync(file));
    });
    srv.listen(0, '127.0.0.1', () => ok({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });

// ---- page-side functions (serialized by playwright: no closures over node scope) ----
const INIT = async () => {
  const hook = window.__lmProbe;
  if (!hook) throw new Error('__lmProbe absent (lmprobe=1 missing or the hook retired)');
  window.__witness ??= { orig: new Map(), frames: 0, cam: null };
  const W = window.__witness;
  W.THREE ??= await import('/__witness/three.module.js');
  if (!W.wrapped) {
    const r = hook.renderer.render.bind(hook.renderer);
    hook.renderer.render = (s, c) => {
      if (s === hook.scene) {
        W.cam = c;
        W.frames++;
      }
      return r(s, c);
    };
    W.wrapped = true;
  }
  W.mats = [];
  W.meshes = [];
  const seen = new Set();
  const box = new W.THREE.Box3();
  hook.scene.traverse((o) => {
    if (!o.isMesh || !o.material?.lightMap) return;
    const c = box.setFromObject(o).getCenter(new W.THREE.Vector3());
    if (!(c.x >= 91 && c.x <= 139 && c.z >= 5 && c.z <= 24)) return; // rooms/st-george/contract.ts bounds — the 1812 neighbour's lm stays out
    W.meshes.push(o);
    if (!seen.has(o.material)) {
      seen.add(o.material);
      W.mats.push(o.material);
      if (!W.orig.has(o.material)) W.orig.set(o.material, o.material.lightMap);
    }
  });
  if (W.mats.length === 0) throw new Error('no st-george lightMap materials mounted');
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
};
const RECEIPT = () => {
  const W = window.__witness;
  const { renderer } = window.__lmProbe;
  const cam = W.cam;
  const tex = (t) =>
    t
      ? {
          uuid: t.uuid,
          w: t.image?.width ?? null,
          h: t.image?.height ?? null,
          format: t.format,
          type: t.type,
          colorSpace: t.colorSpace,
          channel: t.channel,
          flipY: t.flipY,
          min: t.minFilter,
          mag: t.magFilter,
          mips: t.mipmaps?.length ?? 0,
          aniso: t.anisotropy,
          compressed: !!t.isCompressedTexture,
          data: !!t.isDataTexture,
        }
      : null;
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    frames: W.frames,
    meshes: W.meshes.length,
    materials: W.mats.map((m) => {
      const u = renderer.properties.get(m)?.uniforms;
      return {
        name: m.name,
        lmi: m.lightMapIntensity,
        lm: tex(m.lightMap),
        orig: tex(W.orig.get(m)),
        lmB: u?.lmB ? tex(u.lmB.value) : 'absent',
        lmScale: u?.lmScale ? u.lmScale.value : null,
      };
    }),
    renderer: {
      dpr: renderer.getPixelRatio(),
      canvas: [renderer.domElement.width, renderer.domElement.height],
      css: [innerWidth, innerHeight],
      toneMapping: renderer.toneMapping,
      exposure: renderer.toneMappingExposure,
      outputColorSpace: renderer.outputColorSpace,
      gl: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      ext: [
        'WEBGL_compressed_texture_s3tc',
        'WEBGL_compressed_texture_etc',
        'WEBGL_compressed_texture_astc',
        'EXT_texture_compression_bptc',
        'OES_texture_half_float_linear',
      ].filter((e) => renderer.extensions.has(e)),
    },
    camera: cam
      ? {
          type: cam.type,
          pos: cam.position.toArray(),
          matrixWorld: [...cam.matrixWorld.elements],
          projection: [...cam.projectionMatrix.elements],
          fov: cam.fov,
          aspect: cam.aspect,
          near: cam.near,
          far: cam.far,
        }
      : null,
    hud: { ...document.querySelector('#hud')?.dataset },
    labels: ['#title', '#caption', '#caption-title', '#scrub'].map((s) => [
      s,
      document.querySelector(s)?.textContent?.trim() ?? null,
    ]),
  };
};
const SWAP = async ({ kind, legs }) => {
  const W = window.__witness;
  const THREE = W.THREE;
  const { renderer } = window.__lmProbe;
  const ref = W.orig.get(W.mats[0]);
  const make = async ({ url, w, h }) => {
    let t;
    if (kind === 'png') {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (img.naturalWidth !== w || img.naturalHeight !== h)
        throw new Error(`png dims ${img.naturalWidth}x${img.naturalHeight}`);
      t = new THREE.Texture(img);
    } else {
      const buf = await (await fetch(url)).arrayBuffer();
      if (buf.byteLength !== w * h * 8) throw new Error(`rgba16f bytes ${buf.byteLength}`);
      t = new THREE.DataTexture(new Uint16Array(buf), w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    }
    t.flipY = false;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.colorSpace = ref.colorSpace;
    t.channel = ref.channel;
    t.wrapS = ref.wrapS;
    t.wrapT = ref.wrapT;
    t.anisotropy = ref.anisotropy;
    t.needsUpdate = true;
    return t;
  };
  W.swap = {};
  for (const leg of legs) W.swap[leg.slot] = await make(leg);
  for (const m of W.mats) {
    m.lightMap = W.swap.A ?? W.orig.get(m);
    m.needsUpdate = true;
    const u = renderer.properties.get(m)?.uniforms;
    if (u?.lmB) {
      if (kind === 'restore') {
        if (W.origB) u.lmB.value = W.origB;
      } else if (W.swap.B) {
        W.origB ??= u.lmB.value;
        u.lmB.value = W.swap.B;
      }
    }
  }
  await new Promise((ok) =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok))),
  );
  return W.mats.every((m) => m.lightMap === (W.swap.A ?? W.orig.get(m)));
};
const RAYS = ({ step, rects }) => {
  const W = window.__witness;
  const THREE = W.THREE;
  const rc = new THREE.Raycaster();
  const v = new THREE.Vector2();
  const w = innerWidth;
  const h = innerHeight;
  const cast = (x, y) => {
    v.set(((x + 0.5) / w) * 2 - 1, 1 - ((y + 0.5) / h) * 2);
    rc.setFromCamera(v, W.cam);
    const i = rc.intersectObjects(W.meshes, false)[0];
    return i
      ? [
          i.object.name || i.object.uuid,
          i.object.material.name || '',
          i.distance,
          i.uv1?.x ?? null,
          i.uv1?.y ?? null,
          i.face ? i.face.normal.toArray() : null,
        ]
      : null;
  };
  if (step) {
    const cells = [];
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) cells.push(cast(x, y));
    return { cols: Math.ceil(w / step), rows: Math.ceil(h / step), cells };
  }
  return rects.map((r) => {
    const u = [];
    const vv = [];
    const d = [];
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) {
        const c = cast(x, y);
        u.push(c ? c[3] : null);
        vv.push(c ? c[4] : null);
        d.push(c ? c[2] : null);
      }
    return { u, v: vv, d };
  });
};

// ---- node side ----
const decodeBlend = (lmi, lmScale) => {
  for (const a of STATES) {
    const wA = lmi / EFF[a];
    if (lmScale === 0 && Math.abs(wA - 1) < 1e-6)
      return { a, b: null, wA: 1, wB: 0, path: 'one-hot' };
    for (const b of STATES) {
      if (b === a) continue;
      const wB = lmScale / EFF[b];
      if (Math.abs(wA + wB - 1) < 1e-6 && wA >= wB) return { a, b, wA, wB, path: 'blend A+B' };
    }
  }
  return null;
};
const pick = (scan) => {
  const { cols, rows, cells } = scan;
  const n = Math.round(CROP / 8);
  const at = (x, y) => cells[y * cols + x];
  const cand = [];
  for (let gy = 0; gy + n <= rows; gy++)
    for (let gx = 0; gx + n <= cols; gx++) {
      const c0 = at(gx, gy);
      if (!c0 || c0[3] === null) continue;
      let ok = true;
      let umin = 2;
      let umax = -1;
      let vmin = 2;
      let vmax = -1;
      for (let y = gy; ok && y < gy + n; y++)
        for (let x = gx; x < gx + n; x++) {
          const c = at(x, y);
          const l = x > gx ? at(x - 1, y) : c;
          if (
            !c ||
            !l ||
            c[0] !== c0[0] ||
            c[1] !== c0[1] ||
            c[3] === null ||
            Math.abs(l[2] - c[2]) > 0.05 * c[2] ||
            (c[5] &&
              c0[5] &&
              Math.hypot(c[5][0] - c0[5][0], c[5][1] - c0[5][1], c[5][2] - c0[5][2]) > 1e-3)
          ) {
            ok = false;
            break;
          }
          umin = Math.min(umin, c[3]);
          umax = Math.max(umax, c[3]);
          vmin = Math.min(vmin, c[4]);
          vmax = Math.max(vmax, c[4]);
        }
      if (!ok) continue;
      const blocks = (umax - umin) * 512 * ((vmax - vmin) * 512); // 2048 texels / 4 per block
      if (blocks < 4) continue;
      cand.push({
        x: gx * 8,
        y: gy * 8,
        w: CROP,
        h: CROP,
        object: c0[0],
        material: c0[1],
        blocks: Number(blocks.toFixed(1)),
        dist: Number(c0[2].toFixed(2)),
        cls: CLASS.test(`${c0[0]} ${c0[1]}`),
      });
    }
  cand.sort((p, q) => Number(q.cls) - Number(p.cls) || q.blocks - p.blocks);
  const chosen = [];
  const clear = (c) =>
    chosen.every((o) => Math.abs(o.x - c.x) >= CROP || Math.abs(o.y - c.y) >= CROP);
  for (const c of cand)
    if (chosen.length < 3 && clear(c) && !chosen.some((o) => o.object === c.object)) chosen.push(c);
  for (const c of cand) if (chosen.length < 3 && clear(c) && !chosen.includes(c)) chosen.push(c);
  const counts = {};
  for (const c of cells)
    if (c) {
      const k = `${c[0]} | ${c[1]}`;
      counts[k] = (counts[k] ?? 0) + 1;
    }
  return {
    chosen,
    inventory: Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24),
  };
};
const pct = (arr, q) => {
  if (!arr.length) return Number.NaN;
  const s = Float64Array.from(arr).sort();
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
};
const stats = (arr) => ({
  n: arr.length,
  mean: Number((arr.reduce((a, b) => a + b, 0) / (arr.length || 1)).toFixed(3)),
  p50: Number(pct(arr, 0.5).toFixed(3)),
  p90: Number(pct(arr, 0.9).toFixed(3)),
  p99: Number(pct(arr, 0.99).toFixed(3)),
  max: Number(Math.max(0, ...arr).toFixed(3)),
});
const steps = (R, tx, ty, dx, dy) => {
  // per-cell means on the (shifted) 4-texel grid, steps between 4-adjacent cells
  const cells = new Map();
  for (let i = 0; i < R.length; i++) {
    if (!R[i] || !Number.isFinite(tx[i])) continue;
    const cx = Math.floor((tx[i] + dx) / 4);
    const cy = Math.floor((ty[i] + dy) / 4);
    const k = `${cx},${cy}`;
    let c = cells.get(k);
    if (!c) {
      c = { cx, cy, n: 0, s: [0, 0, 0] };
      cells.set(k, c);
    }
    c.n++;
    for (let ch = 0; ch < 3; ch++) c.s[ch] += R[i][ch];
  }
  const out = [];
  for (const c of cells.values()) {
    if (c.n < 8) continue;
    for (const [ox, oy] of [
      [1, 0],
      [0, 1],
    ]) {
      const d = cells.get(`${c.cx + ox},${c.cy + oy}`);
      if (!d || d.n < 8) continue;
      out.push(Math.max(...[0, 1, 2].map((ch) => Math.abs(c.s[ch] / c.n - d.s[ch] / d.n))));
    }
  }
  return stats(out);
};
const gridWitness = (R, tx, ty) => {
  const t = steps(R, tx, ty, 0, 0);
  const shifted = [];
  for (let dx = 0; dx < 4; dx++)
    for (let dy = 0; dy < 4; dy++) if (dx || dy) shifted.push(steps(R, tx, ty, dx, dy).mean);
  const ctrl = pct(shifted, 0.5);
  const best = Math.max(...shifted);
  return {
    trueGrid: t,
    controlMedianMean: Number(ctrl.toFixed(3)),
    controlMaxMean: Number(best.toFixed(3)),
    ratioToControl: Number((t.mean / (ctrl || 1e-9)).toFixed(2)),
    trueIsMax: t.mean > best,
    aligned: t.mean / (ctrl || 1e-9) >= 1.5 && t.mean > best,
  };
};
const readPng = (p) => PNG.sync.read(readFileSync(p));
const savePng = async (path, w, h, px) => {
  const img = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = px(x, y);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  await writeFile(path, PNG.sync.write(img));
};
const analyse = async (crops, maps, legs) => {
  const img = Object.fromEntries(Object.entries(legs).map(([k, p]) => [k, readPng(p)]));
  const px = (im, X, Y) => {
    const i = (Y * im.width + X) * 4;
    return [im.data[i], im.data[i + 1], im.data[i + 2]];
  };
  const results = [];
  for (const [ci, r] of crops.entries()) {
    const m = maps[ci];
    const W = r.w * DPR;
    const H = r.h * DPR;
    const X0 = r.x * DPR;
    const Y0 = r.y * DPR;
    const tx = [];
    const ty = [];
    const R1 = [];
    const R2 = [];
    const R0 = [];
    const K = [];
    const P = [];
    const E = [];
    const abs1 = [];
    const abs2 = [];
    const abs0 = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const mi = Math.floor(y / DPR) * r.w + Math.floor(x / DPR);
        const u = m.u[mi];
        const v = m.v[mi];
        const hit = u !== null && v !== null;
        tx.push(hit ? u * 2048 : Number.NaN);
        ty.push(hit ? v * 2048 : Number.NaN);
        const k = px(img.ktx2a, X0 + x, Y0 + y);
        const p = px(img.png, X0 + x, Y0 + y);
        const e = px(img.exr, X0 + x, Y0 + y);
        const kb = px(img.ktx2b, X0 + x, Y0 + y);
        K.push(k);
        P.push(p);
        E.push(e);
        const d1 = k.map((c, i) => c - p[i]);
        const d2 = p.map((c, i) => c - e[i]);
        const d0 = k.map((c, i) => c - kb[i]);
        R1.push(hit ? d1 : null);
        R2.push(hit ? d2 : null);
        R0.push(hit ? d0 : null);
        if (hit) {
          abs1.push(Math.max(...d1.map(Math.abs)));
          abs2.push(Math.max(...d2.map(Math.abs)));
          abs0.push(Math.max(...d0.map(Math.abs)));
        }
      }
    const flat = (L) => {
      let n = 0;
      let f = 0;
      for (let i = 0; i + 1 < L.length; i++)
        if (R1[i] && (i + 1) % W !== 0 && R1[i + 1]) {
          n++;
          if (L[i].every((c, ch) => c === L[i + 1][ch])) f++;
        }
      return Number((f / (n || 1)).toFixed(3));
    };
    const ds = [];
    for (let i = 0; i + 1 < tx.length; i++)
      if ((i + 1) % W !== 0 && Number.isFinite(tx[i]) && Number.isFinite(tx[i + 1]))
        ds.push(Math.hypot(tx[i + 1] - tx[i], ty[i + 1] - ty[i]));
    const texelsPerPx = pct(ds, 0.5);
    const name = (s) => join(OUT, `crop${ci}-${s}.png`);
    for (const [leg, im] of Object.entries(img)) {
      await savePng(name(leg), W, H, (x, y) => px(im, X0 + x, Y0 + y));
      await savePng(name(`${leg}-x4`), W * 4, H * 4, (x, y) =>
        px(im, X0 + (x >> 2), Y0 + (y >> 2)),
      );
    }
    const amp = (A, B) => (x, y) => {
      const a = px(A, X0 + (x >> 2), Y0 + (y >> 2));
      const b = px(B, X0 + (x >> 2), Y0 + (y >> 2));
      return a.map((c, i) => Math.max(0, Math.min(255, 128 + 8 * (c - b[i]))));
    };
    await savePng(name('res-ktx2-minus-png-x8-x4'), W * 4, H * 4, amp(img.ktx2a, img.png));
    await savePng(name('res-png-minus-exr-x8-x4'), W * 4, H * 4, amp(img.png, img.exr));
    await savePng(name('res-ktx2a-minus-ktx2b-x8-x4'), W * 4, H * 4, amp(img.ktx2a, img.ktx2b));
    const cell = (i) =>
      Number.isFinite(tx[i]) ? `${Math.floor(tx[i] / 4)},${Math.floor(ty[i] / 4)}` : null;
    await savePng(name('grid-on-exr-x4'), W * 4, H * 4, (x, y) => {
      const X = x >> 2;
      const Y = y >> 2;
      const i = Y * W + X;
      const edge =
        cell(i) !== null &&
        ((X + 1 < W && cell(i + 1) !== cell(i)) || (Y + 1 < H && cell(i + W) !== cell(i)));
      return edge ? [255, 0, 255] : px(img.exr, X0 + X, Y0 + Y);
    });
    results.push({
      crop: r,
      hitFraction: Number((abs1.length / (W * H)).toFixed(3)),
      devicePxPerTexel: Number((1 / texelsPerPx).toFixed(2)),
      blockPctOfWidth: Number((400 / texelsPerPx / (VIEWPORT.width * DPR)).toFixed(2)),
      floor_ktx2a_minus_ktx2b: stats(abs0),
      ktx2_minus_png: stats(abs1),
      png_minus_exr: stats(abs2),
      grid_ktx2_minus_png: gridWitness(R1, tx, ty),
      grid_png_minus_exr: gridWitness(R2, tx, ty),
      grid_floor: gridWitness(R0, tx, ty),
      grid_exrLeg_itself: gridWitness(
        E.map((c, i) => (R1[i] ? c : null)),
        tx,
        ty,
      ),
      flatPairFraction: { ktx2: flat(K), png: flat(P), exr: flat(E) },
    });
  }
  return results;
};

const main = async () => {
  await mkdir(OUT, { recursive: true });
  const ident = identity();
  const served = process.env.WITNESS_BASE
    ? { srv: null, base: process.env.WITNESS_BASE }
    : await serve();
  const browser = await chromium.launch();
  const page = await (
    await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: DPR })
  ).newPage();
  const logs = [];
  page.on('console', (msg) => logs.push(msg.text()));
  page.on('pageerror', (e) => logs.push(`pageerror ${e.message}`));
  const url = `${served.base}/#/throne?at=${AT}&det=1&stop=${STOP}&hud=1&lmprobe=1`;
  await page.goto(url);
  const hud = page.locator('#hud');
  const T = { timeout: 240_000 };
  await expect(hud).toHaveAttribute('data-room', ROOM, T);
  await expect(hud).not.toHaveAttribute('data-ledger-bytes', '0', T);
  await expect(hud).toHaveAttribute('data-hold-ms', '0', T);
  let stopSeated = true;
  try {
    await expect(hud).toHaveAttribute('data-stop', STOP, { timeout: 15_000 });
  } catch {
    stopSeated = false;
  }
  const labelsBeforeHide = await page.evaluate(() =>
    ['#title', '#caption', '#caption-title', '#scrub'].map((s) => [
      s,
      document.querySelector(s)?.textContent?.trim() ?? null,
    ]),
  );
  await page.addStyleTag({ content: HIDE });
  await page.waitForTimeout(1500);
  await page.evaluate(INIT);
  const rec = {};
  const shot = async (leg) => {
    const file = join(OUT, `leg-${leg}.png`);
    await page.screenshot({ path: file, fullPage: false });
    return file;
  };
  rec.ktx2a = await page.evaluate(RECEIPT);
  const legs = { ktx2a: await shot('ktx2-a') };
  const m0 = rec.ktx2a.materials[0];
  const blend = m0.lmB === 'absent' ? null : decodeBlend(m0.lmi, m0.lmScale);
  if (!blend)
    throw new Error(
      `cannot decode the blend path from lmi=${m0.lmi} lmScale=${m0.lmScale} (technique not A, or a changed eff law)`,
    );
  const bound = [['A', blend.a], ...(blend.b ? [['B', blend.b]] : [])];
  for (const [, s] of bound)
    if (!existsSync(rawPath(s)))
      throw new Error(`missing ${rawPath(s)} — run sg-wall-witness-exr.py for ${s} first)`);
  const held = {};
  held.png = await page.evaluate(SWAP, {
    kind: 'png',
    legs: bound.map(([slot, s]) => ({
      slot,
      url: `/__witness/stage/${DIR[s]}/lm/${FILE[s]}.png`,
      w: 2048,
      h: 2048,
    })),
  });
  rec.png = await page.evaluate(RECEIPT);
  legs.png = await shot('png');
  held.exr = await page.evaluate(SWAP, {
    kind: 'exr',
    legs: bound.map(([slot, s]) => ({
      slot,
      url: `/__witness/inputs/${FILE[s]}.rgba16f`,
      w: 2048,
      h: 2048,
    })),
  });
  rec.exr = await page.evaluate(RECEIPT);
  legs.exr = await shot('exr');
  held.restore = await page.evaluate(SWAP, { kind: 'restore', legs: [] });
  rec.ktx2b = await page.evaluate(RECEIPT);
  legs.ktx2b = await shot('ktx2-b');
  const scan = await page.evaluate(RAYS, { step: 8 });
  const { chosen, inventory } = pick(scan);
  const maps = chosen.length ? await page.evaluate(RAYS, { rects: chosen }) : [];
  await browser.close();
  served.srv?.close();
  const results = chosen.length ? await analyse(chosen, maps, legs) : [];
  const same = (k) => new Set(Object.values(rec).map((r) => JSON.stringify(r[k]))).size === 1;
  const poseFrozen = same('camera') && same('renderer') && rec.ktx2a.camera !== null;
  const pos = rec.ktx2a.camera?.pos ?? [0, 0, 0];
  const nearest = Object.entries(STOPS)
    .map(([id, p]) => ({
      id,
      m: Number(Math.hypot(p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]).toFixed(3)),
    }))
    .sort((a, b) => a.m - b.m)[0];
  const p50 = results.map((r) => r.ktx2_minus_png.p50);
  const witness = {
    schema: 1,
    label: LABEL,
    url,
    at: AT,
    requestedStop: STOP,
    stopSeated,
    nearestStop: nearest,
    poseFrozen,
    swapHeld: held,
    blend: {
      ...blend,
      lmi: m0.lmi,
      lmScale: m0.lmScale,
      effLaw: EFF,
      boundTextures: { A: m0.orig, B: m0.lmB },
    },
    surrogate: {
      viewport: VIEWPORT,
      dpr: DPR,
      renderer: rec.ktx2a.renderer,
      ownerDevice:
        'UNKNOWN — IMG_0207/IMG_0208 viewport, DPR, zoom and pose were not captured; this run is a labelled surrogate',
      labelsAtCapture: labelsBeforeHide,
      hud: rec.ktx2a.hud,
    },
    identity: ident,
    receipts: rec,
    inventory,
    crops: results,
    orientationSuspect: p50.length > 0 && Math.min(...p50) > 24,
    verdictHints: results.map((r, i) => ({
      crop: i,
      object: r.crop.object,
      codecGridAligned:
        r.grid_ktx2_minus_png.aligned &&
        r.grid_ktx2_minus_png.trueGrid.mean > 3 * (r.grid_floor.trueGrid.mean || 0.001),
      eightBitTerraces:
        r.flatPairFraction.png > r.flatPairFraction.exr * 1.5 && r.png_minus_exr.p90 >= 1,
      stepsInAllThree: r.grid_exrLeg_itself.aligned,
    })),
    consoleTail: logs.slice(-40),
  };
  await writeFile(join(OUT, 'witness.json'), JSON.stringify(witness, null, 1));
  const md = [
    `# sg-wall-witness ${LABEL}`,
    `url ${url}`,
    `pose frozen ${poseFrozen} · requested ${STOP} seated ${stopSeated} · nearest stop ${nearest.id} at ${nearest.m} m · camera pos ${pos.map((n) => n.toFixed(2)).join(', ')}`,
    `blend ${blend.path}: A=${blend.a} wA=${blend.wA.toFixed(5)} B=${blend.b} wB=${blend.wB.toFixed(5)} · lmi ${m0.lmi} lmScale ${m0.lmScale} · GPU format A ${m0.orig?.format} · gl ${rec.ktx2a.renderer.gl} · ext ${rec.ktx2a.renderer.ext.join('/')}`,
    `identity: ${STATES.map((s) => `${s} ktx2=manifest ${ident[s].ktx2MatchesManifest} exr-in-log ${ident[s].exrShaInBakeLog} band ${JSON.stringify(ident[s].banded)}`).join(' | ')}`,
    `swap held ${JSON.stringify(held)} · orientationSuspect ${witness.orientationSuspect}`,
    `labels ${JSON.stringify(labelsBeforeHide)}`,
    `inventory ${inventory.map(([k, n]) => `${k}:${n}`).join('; ')}`,
    '',
  ];
  for (const [i, r] of results.entries())
    md.push(
      `## crop${i} ${r.crop.object} / ${r.crop.material} @${r.crop.x},${r.crop.y} ${r.crop.w}px dist ${r.crop.dist} m · ${r.crop.blocks} blocks · ${r.devicePxPerTexel} px/texel · block ${r.blockPctOfWidth}% of width`,
      `floor |ktx2a-ktx2b| p50 ${r.floor_ktx2a_minus_ktx2b.p50} p99 ${r.floor_ktx2a_minus_ktx2b.p99} · |ktx2-png| p50 ${r.ktx2_minus_png.p50} p99 ${r.ktx2_minus_png.p99} max ${r.ktx2_minus_png.max} · |png-exr| p50 ${r.png_minus_exr.p50} p99 ${r.png_minus_exr.p99}`,
      `grid steps ktx2-png: true ${r.grid_ktx2_minus_png.trueGrid.mean} vs control ${r.grid_ktx2_minus_png.controlMedianMean} (max ${r.grid_ktx2_minus_png.controlMaxMean}) ratio ${r.grid_ktx2_minus_png.ratioToControl} aligned ${r.grid_ktx2_minus_png.aligned} · png-exr ratio ${r.grid_png_minus_exr.ratioToControl} aligned ${r.grid_png_minus_exr.aligned} · floor ratio ${r.grid_floor.ratioToControl} · exr-leg itself ratio ${r.grid_exrLeg_itself.ratioToControl} aligned ${r.grid_exrLeg_itself.aligned}`,
      `flat-pair fraction ktx2 ${r.flatPairFraction.ktx2} png ${r.flatPairFraction.png} exr ${r.flatPairFraction.exr} · hints ${JSON.stringify(witness.verdictHints[i])}`,
      '',
    );
  await writeFile(join(OUT, 'witness.md'), md.join('\n'));
  console.log(md.join('\n'));
  const bad = [
    !poseFrozen && 'pose/renderer not frozen across the four shots',
    ...Object.entries(held).map(([kind, ok]) => !ok && `${kind} swap did not hold`),
    ...bound.flatMap(([, s]) => {
      const b = ident[s].banded;
      return [
        !ident[s].ktx2MatchesManifest && `${s}: staged KTX2 does not match manifest`,
        !ident[s].exrShaInBakeLog && `${s}: EXR SHA absent from bake log`,
        !b?.present && `${s}: banded EXR input/receipt missing`,
        b && !b.wpMatches && `${s}: band white point differs from manifest`,
        b && !b.exrMatches && `${s}: band receipt EXR SHA differs from staged EXR`,
        b &&
          (b.dims[0] !== 2048 || b.dims[1] !== 2048) &&
          `${s}: band dimensions are not 2048x2048`,
        b &&
          b.pngVsRoundedBand?.gt1 !== 0 &&
          `${s}: rounded band differs from PNG by more than one byte level`,
        b &&
          !(
            Number.isFinite(b.meanAbs) &&
            Number.isFinite(b.flippedControlMeanAbs) &&
            b.flippedControlMeanAbs > b.meanAbs
          ) &&
          `${s}: orientation control does not distinguish top-down from flipped`,
      ];
    }),
    witness.orientationSuspect &&
      'orientation/source mismatch suspected from KTX2-minus-PNG residual',
    results.length === 0 && 'no usable receiver crops found',
    ...results.map(
      (r, i) =>
        (r.hitFraction !== 1 ||
          !Number.isFinite(r.devicePxPerTexel) ||
          r.devicePxPerTexel <= 0 ||
          !Number.isFinite(r.ktx2_minus_png.p50) ||
          !Number.isFinite(r.png_minus_exr.p50) ||
          !Number.isFinite(r.floor_ktx2a_minus_ktx2b.p50)) &&
        `crop${i}: incomplete receiver hits or invalid crop statistics`,
    ),
  ].filter(Boolean);
  if (bad.length) {
    for (const reason of bad) console.error(`witness: ${reason}`);
    process.exitCode = 1;
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
