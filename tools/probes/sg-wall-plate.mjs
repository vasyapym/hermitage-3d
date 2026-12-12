// tools/probes/sg-wall-plate.mjs — head 133's probe: the wall plate's GPU↔CPU agreement,
// the decode readback, the table proof and the frame census. Modelled on the retired
// sg-wall-receiver.mjs's harness (the sibling precedent; that tool retires with the kernel).
//
// Modes:
//   node tools/probes/sg-wall-plate.mjs proof    (pure node — the table + the twin's ring weight 0)
//   node tools/probes/sg-wall-plate.mjs gpu      (playwright chromium — PLATE block vs the JS twin)
//   node tools/probes/sg-wall-plate.mjs decode   (playwright chromium — readPixels vs the cutter RGB)
//   node tools/probes/sg-wall-plate.mjs frame <label> <atISO> <stop>   (the dist app census)
//
// While awaiting-134 nothing is installed: the measured plate bytes come from the cutter's
// R2-d1 candidate (probes/st-george/wall-plate/webp/R2-d1/, gitignored) — the receipt binds
// them (paths + sha256 + rgbSha256). The GPU↔CPU bar is the 128 row: max |gpu − cpu| ≤ 1e-3
// stored linear. Nothing here writes the repo.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'probes', 'sg-wall-plate');
const WEBP_DIR = join(ROOT, 'probes', 'st-george', 'wall-plate', 'webp');
const RECEIPT = join(WEBP_DIR, 'receipt.json');
const CANDIDATE = 'R2-d1'; // the byte-fitting rung the gpu/decode modes measure

const round = (v, d = 6) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v);
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** The generated table, parsed (the emit is a JSON object literal — no TS types inside). */
function readTable(root = ROOT) {
  const src = readFileSync(join(root, 'rooms', 'st-george', 'lm-plate.table.ts'), 'utf8');
  const m = src.match(/export const LM_PLATE_TABLE(?:: LmPlateTable)? = ([\s\S]*?);\s*$/);
  if (!m) throw new Error('table: LM_PLATE_TABLE literal not found in lm-plate.table.ts');
  const lit = m[1]
    .replace(/([\s\S]*?)\s*as const$/, '$1')
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/'/g, '"')
    .replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(lit);
}

/** The receipt; `pick` binds one candidate's files (sha-checked) to the cutter's work dir. */
function readCandidate() {
  const receipt = JSON.parse(readFileSync(RECEIPT, 'utf8'));
  const cand = receipt.candidates.find((c) => c.key === CANDIDATE);
  if (!cand) throw new Error(`receipt: no candidate ${CANDIDATE}`);
  const files = cand.files.map((f) => {
    const p = join(WEBP_DIR, CANDIDATE, `${f.path.split('/').pop()}`);
    if (!existsSync(p)) throw new Error(`candidate bytes missing: ${f.path} — run the cut first`);
    const webp = readFileSync(p);
    if (webp.length !== f.bytes || sha256(webp) !== f.sha256)
      throw new Error(`candidate changed: ${f.path}`);
    const rgbPath = p.replace(/\.webp$/, '.rgb');
    if (!existsSync(rgbPath)) throw new Error(`rgb twin missing: ${rgbPath}`);
    const rgb = readFileSync(rgbPath);
    if (rgb.length !== receipt.size[0] * receipt.size[1] * 3)
      throw new Error(`rgb twin size mismatch: ${rgbPath}`);
    if (sha256(rgb) !== f.rgbSha256) throw new Error(`rgb twin sha mismatch: ${rgbPath}`);
    return { ...f, webpPath: p, rgbPath, rgb };
  });
  return { receipt, cand, files };
}

/** PLATE_DECLS / PLATE_BLOCK extracted from blend-gl.ts by the wiring's markers. */
function extractGlsl() {
  const src = readFileSync(join(ROOT, 'src', 'assets', 'blend-gl.ts'), 'utf8');
  const grab = (name, marker) => {
    const m = src.match(
      new RegExp(`const ${name} = (\`\\$\\{)?\\[([\\s\\S]*?)\\]\\.join\\('\\\\n'\\)`),
    );
    if (!m) throw new Error(`extract: ${name} literal not found`);
    const parts = [...m[2].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]);
    const text = parts.join('\n');
    if (!text.includes(marker)) throw new Error(`extract: ${name} lacks the marker ${marker}`);
    return text;
  };
  const decls = `${grab('PLATE_DECLS', 'vec3 lmpRead(')}\n`;
  const block = grab('PLATE_BLOCK', 'lmpRead( lmPlateA');
  if (!decls.includes('lmPlateA') || !block.includes('lmPlateUv'))
    throw new Error('extract: markers incomplete');
  return { decls, block };
}

/** The JS twin (§3, the wiring's formula): per axis t=x−0.5, i=⌊t⌋, f=t−i, w0..w3 cubic;
 * q0/q1 clamped to the row's plate cell on texel centres; Σ g·g·bilinear, index-clamped. */
function plateRead(rgb, W, H, cell, x, y) {
  // cell = [lo.x, lo.y, hi.x, hi.y] in PLATE px (texel centres); x,y = sample px in the plate.
  const at = (tx, ty) => {
    const cx = Math.min(W - 1, Math.max(0, tx));
    const cy = Math.min(H - 1, Math.max(0, ty));
    return [rgb[(cy * W + cx) * 3], rgb[(cy * W + cx) * 3 + 1], rgb[(cy * W + cx) * 3 + 2]];
  };
  const bilinear = (q) => {
    const tx = q[0] - 0.5;
    const ty = q[1] - 0.5;
    const ix = Math.floor(tx);
    const iy = Math.floor(ty);
    const fx = tx - ix;
    const fy = ty - iy;
    const o = [0, 0, 0];
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const w = (j === 0 ? 1 - fy : fy) * (i === 0 ? 1 - fx : fx);
        const s = at(ix + i, iy + j);
        o[0] += w * s[0];
        o[1] += w * s[1];
        o[2] += w * s[2];
      }
    }
    return o;
  };
  const out = [0, 0, 0];
  const sx = x - 0.5;
  const sy = y - 0.5;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const w0x = (1 - fx) ** 3 / 6;
  const w1x = (3 * fx ** 3 - 6 * fx ** 2 + 4) / 6;
  const w2x = (-3 * fx ** 3 + 3 * fx ** 2 + 3 * fx + 1) / 6;
  const w3x = fx ** 3 / 6;
  const w0y = (1 - fy) ** 3 / 6;
  const w1y = (3 * fy ** 3 - 6 * fy ** 2 + 4) / 6;
  const w2y = (-3 * fy ** 3 + 3 * fy ** 2 + 3 * fy + 1) / 6;
  const w3y = fy ** 3 / 6;
  const g0x = w0x + w1x;
  const g1x = w2x + w3x;
  const g0y = w0y + w1y;
  const g1y = w2y + w3y;
  const qx0 = Math.min(cell[2], Math.max(cell[0], ix - 0.5 + w1x / g0x));
  const qx1 = Math.min(cell[2], Math.max(cell[0], ix + 1.5 + w3x / g1x));
  const qy0 = Math.min(cell[3], Math.max(cell[1], iy - 0.5 + w1y / g0y));
  const qy1 = Math.min(cell[3], Math.max(cell[1], iy + 1.5 + w3y / g1y));
  const q00 = bilinear([qx0, qy0]);
  const q10 = bilinear([qx1, qy0]);
  const q01 = bilinear([qx0, qy1]);
  const q11 = bilinear([qx1, qy1]);
  for (let c = 0; c < 3; c++)
    out[c] = g0y * (g0x * q00[c] + g1x * q10[c]) + g1y * (g0x * q01[c] + g1x * q11[c]);
  return out;
}

/** The row's PLATE-space cell: the atlas cell shifted by d. */
const plateCell = (row) => [
  row.lo[0] + row.d[0],
  row.lo[1] + row.d[1],
  row.hi[0] + row.d[0],
  row.hi[1] + row.d[1],
];
async function proof() {
  const table = readTable();
  const out = {
    schema: 1,
    mode: 'proof',
    table: { rung: table.rung, delta: table.delta, size: table.size, rows: table.rows.length },
  };
  const rows = table.rows;
  // 1 · the pick boxes (centre boxes ± the 1.5 px gutter) pairwise ≥ 8 px apart, re-gap −3 > 0.
  const pickGap = Math.min(
    ...rows.flatMap((a, i) =>
      rows
        .slice(i + 1)
        .map(
          (b) =>
            Math.max(a.lo[0] - b.hi[0], b.lo[0] - a.hi[0], a.lo[1] - b.hi[1], b.lo[1] - a.hi[1]) -
            3,
        ),
    ),
  );
  if (!(pickGap > 0)) throw new Error(`proof: pick boxes overlap (${pickGap})`);
  out.pickGapPx = round(pickGap);
  // 2 · shelves disjoint and inside size, every row's cell + d inside its shelf (the receipt's shelves).
  const { receipt } = readCandidate();
  const shelves = receipt.proof.shelves;
  for (const [i, [ax, ay, ax2, ay2]] of shelves.entries()) {
    if (ax < 0 || ay < 0 || ax2 > table.size[0] || ay2 > table.size[1])
      throw new Error(`proof: shelf ${i} outside the canvas`);
    for (const [j, [bx, by, bx2, by2]] of shelves.entries()) {
      if (i !== j && ax < bx2 && bx < ax2 && ay < by2 && by < ay2)
        throw new Error(`proof: shelves ${i}/${j} overlap`);
    }
  }
  rows.forEach((r, i) => {
    const [x0, y0, x1, y1] = plateCell(r);
    const s = shelves[i] ?? shelves[0];
    if (x0 < s[0] - 0.01 || y0 < s[1] - 0.01 || x1 > s[2] + 0.01 || y1 > s[3] + 0.01)
      throw new Error(
        `proof: row ${r.id} cell+d outside its shelf (${x0},${y0},${x1},${y1} vs ${s})`,
      );
  });
  out.shelves = shelves;
  // 3 · ring weight 0: perturb the ring texels (everything outside every row's own cell in
  // plate px) in a copy of the RGB twin — plateRead over the whole 1/8 lattice is unchanged.
  const { files } = readCandidate();
  const file = files[0];
  const [W, H] = table.size;
  const perturbed = Buffer.from(file.rgb);
  const inAnyCell = new Uint8Array(W * H);
  for (const r of rows) {
    const c = plateCell(r);
    for (let y = Math.floor(c[1]); y <= Math.ceil(c[3]); y++)
      for (let x = Math.floor(c[0]); x <= Math.ceil(c[2]); x++)
        if (x >= 0 && y >= 0 && x < W && y < H) inAnyCell[y * W + x] = 1;
  }
  let touched = 0;
  for (let p = 0; p < W * H; p++) {
    if (inAnyCell[p]) continue;
    perturbed[p * 3] ^= 0xff;
    perturbed[p * 3 + 1] ^= 0xff;
    perturbed[p * 3 + 2] ^= 0xff;
    touched++;
  }
  out.ringTexels = touched;
  let maxDelta = 0;
  for (const r of rows) {
    const c = plateCell(r);
    const loX = Math.floor(r.lo[0] - 1.5);
    const hiX = Math.ceil(r.hi[0] + 1.5);
    const loY = Math.floor(r.lo[1] - 1.5);
    const hiY = Math.ceil(r.hi[1] + 1.5);
    for (let sy = loY; sy <= hiY; sy += 1) {
      for (let sx = loX; sx <= hiX; sx += 1) {
        const x = Math.min(r.hi[0], Math.max(r.lo[0], sx));
        const y = Math.min(r.hi[1], Math.max(r.lo[1], sy));
        const px = x + r.d[0];
        const py = y + r.d[1];
        const a = plateRead(file.rgb, W, H, c, px, py);
        const b = plateRead(perturbed, W, H, c, px, py);
        for (let k = 0; k < 3; k++) maxDelta = Math.max(maxDelta, Math.abs(a[k] - b[k]));
      }
    }
  }
  if (maxDelta !== 0) throw new Error(`proof: ring perturbation moved the read (${maxDelta})`);
  out.ringWeight = 0;
  out.ringMaxDelta = maxDelta;
  writeReceipt(out);
  console.log(
    `proof OK: pickGap ${out.pickGapPx} px · ring texels ${touched} · ringMaxDelta ${maxDelta} · rows ${rows.length}`,
  );
}

/** The server harness (the receiver's pattern): /__gpu hosts an importmap page; everything
 * else maps repo/public paths. */
async function serve() {
  const { createServer } = await import('node:http');
  const MIME = {
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.wasm': 'application/wasm',
    '.ktx2': 'application/octet-stream',
    '.webp': 'image/webp',
    '.html': 'text/html',
    '.json': 'application/json',
  };
  const srv = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (url === '/__gpu') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(
        '<!doctype html><html><head><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script></head><body></body></html>',
      );
      return;
    }
    let file = null;
    for (const candidate of [join(ROOT, url), join(ROOT, 'public', url)]) {
      if (url.length > 1 && existsSync(candidate) && !existsSync(join(candidate, 'index.html'))) {
        file = candidate;
        break;
      }
    }
    if (file === null) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[url.slice(url.lastIndexOf('.'))] ?? 'application/octet-stream',
    });
    res.end(readFileSync(file));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

/** The gpu mode: one quad per row, vLightMapUv on the 1/8-px lattice over cell ± 1.5 px,
 * RGBA16F, two weight settings, vs the JS twin. Bar: max |gpu − cpu| ≤ 1e-3. */
async function gpu() {
  const table = readTable();
  const { files } = readCandidate();
  const { decls, block } = extractGlsl();
  mkdirSync(OUT, { recursive: true });
  for (const f of files) {
    const dest = join(OUT, 'webp', f.path.split('/').pop());
    mkdirSync(dirname(dest), { recursive: true });
    if (!existsSync(dest)) writeFileSync(dest, readFileSync(f.webpPath));
  }
  const { srv, base } = await serve();
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  const page = await (
    await browser.newContext({ viewport: { width: 640, height: 480 } })
  ).newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push(`pageerror ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()} ${m.text()}`);
  });
  await page.goto(`${base}/__gpu`);
  const summary = await page.evaluate(
    async ({ urls, size, rows, decls, block, rgbs }) => {
      // ---- the browser side: render + read back + the JS twin, all in-page (bounded memory).
      const THREE = await import('/node_modules/three/build/three.module.js');
      const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // no output OETF: the codes ARE the codes
      document.body.appendChild(renderer.domElement);
      const texOf = async (url) => {
        const res = await fetch(url);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob, {
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });
        const t = new THREE.Texture(bmp);
        t.flipY = false;
        t.premultiplyAlpha = false;
        t.colorSpace = THREE.NoColorSpace;
        t.minFilter = THREE.LinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.generateMipmaps = false;
        t.needsUpdate = true;
        return t;
      };
      const textures = [];
      for (const url of urls) textures.push(await texOf(url));
      // DEBUG: the plate texture's own readback at texel centres (a bare lod quad)
      const dbg = [];
      {
        const rt = new THREE.WebGLRenderTarget(4, 4, {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          colorSpace: THREE.NoColorSpace,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
          generateMipmaps: false,
          depthBuffer: false,
          stencilBuffer: false,
        });
        const mat = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader:
            'in vec2 position; void main(){ gl_Position = vec4( position, 0.0, 1.0 ); }',
          fragmentShader: `precision highp float; out vec4 o; uniform sampler2D t; uniform vec2 inv; void main(){ o = textureLod( t, ( floor( gl_FragCoord.xy ) + 0.5 ) * inv, 0.0 ); }`,
          uniforms: {
            t: { value: textures[0] },
            inv: { value: new THREE.Vector2(1 / size[0], 1 / size[1]) },
          },
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2),
        );
        const scene = new THREE.Scene();
        const quad = new THREE.Mesh(geo, mat);
        quad.frustumCulled = false;
        scene.add(quad);
        const buf = new Uint16Array(4 * 4 * 4);
        renderer.setRenderTarget(rt);
        renderer.render(scene, new THREE.Camera());
        renderer.readRenderTargetPixels(rt, 0, 0, 4, 4, buf);
        renderer.setRenderTarget(null);
        const half = (u16) => {
          const s = u16 & 0x8000,
            e = (u16 >> 10) & 0x1f,
            f = u16 & 0x3ff;
          const v =
            e === 0
              ? f * 2 ** -24
              : e === 31
                ? f
                  ? NaN
                  : Infinity
                : 2 ** (e - 15) * (1 + f / 1024);
          return s ? -v : v;
        };
        for (let i = 0; i < 4; i++)
          dbg.push([half(buf[i * 4]), half(buf[i * 4 + 1]), half(buf[i * 4 + 2]), buf[i * 4 + 3]]);
        rt.dispose();
      }
      const cells = new Float32Array(rows.length * 4);
      const shifts = new Float32Array(rows.length * 2);
      rows.forEach((r, i) => {
        // lmPlateCell = the ATLAS cell (the shader's containment + clamp run in atlas px);
        // the plate cell = cell + d, which the shader derives as lmpRc + lmpD.
        cells.set([r.lo[0], r.lo[1], r.hi[0], r.hi[1]], i * 4);
        shifts.set(r.d, i * 2);
      });
      const [W, H] = size;
      const half = (u16) => {
        const s = u16 & 0x8000;
        const e = (u16 >> 10) & 0x1f;
        const f = u16 & 0x3ff;
        const v =
          e === 0 ? f * 2 ** -24 : e === 31 ? (f ? NaN : Infinity) : 2 ** (e - 15) * (1 + f / 1024);
        return s ? -v : v;
      };
      const texel = (rgb, tx, ty) => {
        const cx = Math.min(W - 1, Math.max(0, tx));
        const cy = Math.min(H - 1, Math.max(0, ty));
        return [rgb[(cy * W + cx) * 3], rgb[(cy * W + cx) * 3 + 1], rgb[(cy * W + cx) * 3 + 2]];
      };
      const bilinear = (rgb, qx, qy) => {
        const tx = qx - 0.5,
          ty = qy - 0.5;
        const ix = Math.floor(tx),
          iy = Math.floor(ty);
        const fx = tx - ix,
          fy = ty - iy;
        const o = [0, 0, 0];
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) {
            const w = (j === 0 ? 1 - fy : fy) * (i === 0 ? 1 - fx : fx);
            const s0 = texel(rgb, ix + i, iy + j);
            o[0] += w * s0[0];
            o[1] += w * s0[1];
            o[2] += w * s0[2];
          }
        return o;
      };
      // the twin (§3): the fragment's own math, one plate read per (x, y, cell)
      const plateRead = (rgb, cell, x, y) => {
        const sx = x - 0.5,
          sy = y - 0.5;
        const ix = Math.floor(sx),
          iy = Math.floor(sy);
        const fx = sx - ix,
          fy = sy - iy;
        const wx = [
          (1 - fx) ** 3 / 6,
          (3 * fx ** 3 - 6 * fx ** 2 + 4) / 6,
          (-3 * fx ** 3 + 3 * fx ** 2 + 3 * fx + 1) / 6,
          fx ** 3 / 6,
        ];
        const wy = [
          (1 - fy) ** 3 / 6,
          (3 * fy ** 3 - 6 * fy ** 2 + 4) / 6,
          (-3 * fy ** 3 + 3 * fy ** 2 + 3 * fy + 1) / 6,
          fy ** 3 / 6,
        ];
        const g0x = wx[0] + wx[1],
          g1x = wx[2] + wx[3],
          g0y = wy[0] + wy[1],
          g1y = wy[2] + wy[3];
        const qx0 = Math.min(cell[2], Math.max(cell[0], ix - 0.5 + wx[1] / g0x));
        const qx1 = Math.min(cell[2], Math.max(cell[0], ix + 1.5 + wx[3] / g1x));
        const qy0 = Math.min(cell[3], Math.max(cell[1], iy - 0.5 + wy[1] / g0y));
        const qy1 = Math.min(cell[3], Math.max(cell[1], iy + 1.5 + wy[3] / g1y));
        const q00 = bilinear(rgb, qx0, qy0),
          q10 = bilinear(rgb, qx1, qy0);
        const q01 = bilinear(rgb, qx0, qy1),
          q11 = bilinear(rgb, qx1, qy1);
        const o = [0, 0, 0];
        for (let c = 0; c < 3; c++)
          o[c] = g0y * (g0x * q00[c] + g1x * q10[c]) + g1y * (g0x * q01[c] + g1x * q11[c]);
        return o;
      };
      const vert =
        'in vec2 position; out vec2 vProbeUv; void main(){ vProbeUv = position * 0.5 + 0.5; gl_Position = vec4( position, 0.0, 1.0 ); }';
      const fragBody = `precision highp float;
#define texture2D texture // the runtime's own GLSL3 define (three's WebGLProgram prefix)
in vec2 vProbeUv; out vec4 outColor;
uniform sampler2D lightMap; uniform sampler2D lmB; // the stock samplers: the block's miss path
uniform float lightMapIntensity; uniform float lmScale;
uniform vec2 uStart;
${decls}
void main(){
  vec2 vLightMapUv = ( uStart + floor( gl_FragCoord.xy ) ) / 8.0 / 2048.0;
  vec3 irradiance = vec3( 0.0 );
${block}
  outColor = vec4( irradiance, 1.0 );
}`;
      const renderRow = (lmi, lmScale, startX, startY, w, h) => {
        // lmi/lmScale switch the pass
        const rt = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          colorSpace: THREE.NoColorSpace,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
          generateMipmaps: false,
          depthBuffer: false,
          stencilBuffer: false,
        });
        const mat = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: vert,
          fragmentShader: `#define LMP_ROWS ${rows.length}\n${fragBody}`,
          uniforms: {
            lightMap: { value: textures[0] }, // the miss path's stock pair (bound, never unlit)
            lmB: { value: textures[1] },
            lmPlateA: { value: textures[0] },
            lmPlateB: { value: textures[1] },
            lmPlateCell: { value: cells },
            lmPlateD: { value: shifts },
            lmPlateUv: { value: new THREE.Vector4(0, 0, 2048, 2048) },
            lmPlateInv: { value: new THREE.Vector2(1 / W, 1 / H) },
            lightMapIntensity: { value: lmi },
            lmScale: { value: lmScale },
            uStart: { value: new THREE.Vector2(startX, startY) }, // raw eighth indices
          },
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2),
        );
        const scene = new THREE.Scene();
        const quad = new THREE.Mesh(geo, mat);
        quad.frustumCulled = false;
        scene.add(quad);
        const buf = new Uint16Array(w * h * 4);
        renderer.setRenderTarget(rt);
        renderer.render(scene, new THREE.Camera());
        renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
        renderer.setRenderTarget(null);
        rt.dispose();
        mat.dispose();
        return buf;
      };
      const out = {
        rows: [],
        gl: renderer.getContext().getParameter(renderer.getContext().VERSION),
      };
      let maxA = 0,
        maxBlend = 0,
        worst = null;
      for (const row of rows) {
        const startX = Math.floor(8 * (row.lo[0] - 1.5));
        const endX = Math.ceil(8 * (row.hi[0] + 1.5));
        const startY = Math.floor(8 * (row.lo[1] - 1.5));
        const endY = Math.ceil(8 * (row.hi[1] + 1.5));
        const w = endX - startX + 1;
        const h = endY - startY + 1;
        const a = renderRow(1, 0, startX, startY, w, h); // lmScale 0: A only
        const blend = renderRow(0.63, 0.37, startX, startY, w, h); // both plates
        const cell = [
          row.lo[0] + row.d[0],
          row.lo[1] + row.d[1],
          row.hi[0] + row.d[0],
          row.hi[1] + row.d[1],
        ];
        let rowA = 0,
          rowB = 0,
          rowWorst = null;
        for (let py = 0; py < h; py++) {
          for (let px = 0; px < w; px++) {
            const ax = (startX + px) / 8; // atlas px on the 1/8 lattice
            const ay = (startY + py) / 8;
            const cx = Math.min(row.hi[0], Math.max(row.lo[0], ax));
            const cy = Math.min(row.hi[1], Math.max(row.lo[1], ay));
            const sx = cx + row.d[0],
              sy = cy + row.d[1];
            const tA = plateRead(rgbs[0], cell, sx, sy);
            const tB = plateRead(rgbs[1], cell, sx, sy);
            const idx = (py * w + px) * 4;
            for (let c = 0; c < 3; c++) {
              // the 128 row's bar domain: normalized [0,1] stored linear (1e-3 = 0.255 code)
              const dA = Math.abs(half(a[idx + c]) - tA[c] / 255);
              const dB = Math.abs(half(blend[idx + c]) - (0.63 * tA[c] + 0.37 * tB[c]) / 255);
              if (dA > rowA) rowA = dA;
              if (dB > rowB) {
                rowB = dB;
                rowWorst = {
                  at: [ax, ay],
                  got: half(blend[idx + c]),
                  want: 0.63 * tA[c] + 0.37 * tB[c],
                };
              }
            }
          }
        }
        maxA = Math.max(maxA, rowA);
        maxBlend = Math.max(maxBlend, rowB);
        if (rowWorst && !worst) worst = rowWorst;
        const samples = [];
        for (let sx = 0; sx < w; sx += Math.max(1, Math.floor(w / 8))) {
          for (let sy = 0; sy < h; sy += Math.max(1, Math.floor(h / 8))) {
            const idx = (sy * w + sx) * 4;
            const ax = (startX + sx) / 8;
            const ay = (startY + sy) / 8;
            const cx = Math.min(row.hi[0], Math.max(row.lo[0], ax));
            const cy = Math.min(row.hi[1], Math.max(row.lo[1], ay));
            const tA = plateRead(rgbs[0], cell, cx + row.d[0], cy + row.d[1]);
            samples.push({
              at: [ax, ay],
              gpuA: [half(a[idx]), half(a[idx + 1]), half(a[idx + 2])],
              wantA: tA,
            });
          }
        }
        out.rows.push({
          id: row.id,
          lattice: [startX, startY, endX, endY],
          maxAbsA: rowA,
          maxAbsBlend: rowB,
          samples,
        });
      }
      out.maxAbsA = maxA;
      out.maxAbsBlend = maxBlend;
      out.worst = worst;
      out.dbgTextureRow = dbg;
      return out;
    },
    {
      urls: files.map((f) => `/probes/sg-wall-plate/webp/${f.path.split('/').pop()}`),
      size: table.size,
      rows: table.rows,
      decls,
      block,
      rgbs: files.map((f) => Array.from(f.rgb)),
    },
  );
  await browser.close();
  srv.close();
  // fatal: a page error or a shader error; the NaN-bounding-sphere + ReadPixels-stall
  // warnings are the receiver probe's own noise class (2-vertex position, big triangle).
  const fatal = logs.filter((l) => l.startsWith('pageerror') || l.includes('Shader Error'));
  if (fatal.length) throw new Error(`gpu: ${fatal.join(' | ')}`);
  writeFileSync(join(OUT, 'gpu-logs.txt'), logs.join('\n'));
  const out = {
    schema: 1,
    mode: 'gpu',
    gl: summary.gl,
    rows: summary.rows.map((r) => ({
      ...r,
      maxAbsA: round(r.maxAbsA, 9),
      maxAbsBlend: round(r.maxAbsBlend, 9),
    })),
    maxAbsA: round(summary.maxAbsA, 9),
    dbgTextureRow: summary.dbgTextureRow,
    maxAbsBlend: round(summary.maxAbsBlend, 9),
    worst: summary.worst,
    bar: 1e-3,
    agree: summary.maxAbsA <= 1e-3 && summary.maxAbsBlend <= 1e-3,
    fetchesPerFragment: { atRest: 4, midBlend: 8, stock: 2 }, // lmpRead = 4 taps × A/B
    weights: {
      atRest: 'lightMapIntensity 1, lmScale 0',
      midBlend: 'lightMapIntensity 0.63, lmScale 0.37',
    },
  };
  writeReceipt(out);
  console.log(
    `gpu ${out.agree ? 'AGREE' : 'DISAGREE'}: max|A| ${out.maxAbsA} · max|blend| ${out.maxAbsBlend} (bar 1e-3)`,
  );
  if (!out.agree) process.exitCode = 1;
}

/** The decode readback: readPixels of each uploaded plate 1:1 vs the cutter's RGB bytes. */
async function decode() {
  const table = readTable();
  const { files } = readCandidate();
  mkdirSync(OUT, { recursive: true });
  for (const f of files) {
    const dest = join(OUT, 'webp', f.path.split('/').pop());
    mkdirSync(dirname(dest), { recursive: true });
    if (!existsSync(dest)) writeFileSync(dest, readFileSync(f.webpPath));
  }
  const { srv, base } = await serve();
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 64, height: 64 } })).newPage();
  await page.goto(`${base}/__gpu`);
  const [W, H] = table.size;
  const receipt = await page.evaluate(
    async ({ urls, w, h }) => {
      const THREE = await import('/node_modules/three/build/three.module.js');
      const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      const out = [];
      for (const url of urls) {
        const res = await fetch(url);
        const bmp = await createImageBitmap(await res.blob(), {
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });
        if (bmp.width !== w || bmp.height !== h)
          throw new Error(`decode: ${url} ${bmp.width}x${bmp.height}`);
        const t = new THREE.Texture(bmp);
        t.flipY = false;
        t.premultiplyAlpha = false;
        t.colorSpace = THREE.NoColorSpace;
        t.minFilter = THREE.NearestFilter;
        t.magFilter = THREE.NearestFilter;
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        const rt = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.UnsignedByteType,
          format: THREE.RGBAFormat,
          colorSpace: THREE.NoColorSpace,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
          generateMipmaps: false,
          depthBuffer: false,
          stencilBuffer: false,
        });
        const scene = new THREE.Scene();
        const mat = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader:
            'in vec2 position; void main(){ gl_Position = vec4( position, 0.0, 1.0 ); }',
          fragmentShader: `precision highp float; out vec4 o; uniform sampler2D t; uniform vec2 inv; void main(){ o = textureLod( t, ( floor( gl_FragCoord.xy ) + 0.5 ) * inv, 0.0 ); }`,
          uniforms: { t: { value: t }, inv: { value: new THREE.Vector2(1 / w, 1 / h) } },
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2),
        );
        const quad = new THREE.Mesh(geo, mat);
        quad.frustumCulled = false;
        scene.add(quad);
        const buf = new Uint8Array(w * h * 4);
        renderer.setRenderTarget(rt);
        renderer.render(scene, new THREE.Camera());
        renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
        renderer.setRenderTarget(null);
        rt.dispose();
        out.push(Array.from(buf));
      }
      return out;
    },
    { urls: files.map((f) => `/probes/sg-wall-plate/webp/${f.path.split('/').pop()}`), w: W, h: H },
  );
  await browser.close();
  srv.close();
  const out = { schema: 1, mode: 'decode', files: [] };
  let differing = 0;
  files.forEach((f, i) => {
    const buf = receipt[i];
    let diff = 0;
    for (let p = 0; p < W * H; p++) {
      for (let c = 0; c < 3; c++) {
        if (buf[p * 4 + c] !== f.rgb[p * 3 + c]) diff++;
      }
      if (buf[p * 4 + 3] !== 255) diff++; // alpha checked independently at 255
    }
    differing += diff;
    out.files.push({ path: f.path, differingRgbBytes: diff });
  });
  out.differingTotal = differing;
  writeReceipt(out);
  console.log(`decode: differing bytes ${differing} (bar 0)`);
  if (differing !== 0) process.exitCode = 1;
}

/** The frame mode: the dist app at the wall-filling view — draws/programs + the mount warn. */
async function frame(label, at, stop, adapter) {
  if (!label || !at || !stop)
    throw new Error(
      'frame: usage: node tools/probes/sg-wall-plate.mjs frame <label> <atISO> <stop>',
    );
  const { chromium } = await import('@playwright/test');
  const { createServer } = await import('node:http');
  const witness = adapter?.w142,
    dist = witness?.dist ?? join(ROOT, 'dist');
  if (!existsSync(join(dist, 'index.html')))
    throw new Error('frame: dist/index.html missing — pnpm build first');
  const require = createRequire(import.meta.url);
  const threeDir = dirname(require.resolve('three'));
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
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
  };
  const srv = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (witness?.io(url, req, res, threeDir)) return;
    let file = join(dist, url === '/' ? 'index.html' : url);
    if (url.startsWith('/__witness/')) file = join(threeDir, url.slice('/__witness/'.length));
    if (!existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(readFileSync(file));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  let visitPage;
  const browser =
    witness?.browser ??
    (await chromium.launch().catch((error) => {
      srv.close();
      throw error;
    }));
  try {
    const warns = [];
    const page = await (
      await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    ).newPage();
    page.on('console', (m) => {
      if (m.type() === 'warning') warns.push(m.text());
    });
    if (adapter) await adapter.install(page);
    if (witness) {
      visitPage = page;
      return await witness.visit(
        page,
        `${base}/#/throne?at=${at}&det=1&stop=${stop}&hud=1&lmprobe=1`,
        warns,
      );
    }
    await page.goto(`${base}/#/throne?at=${at}&det=1&stop=${stop}&hud=1&lmprobe=1`, {
      waitUntil: 'domcontentloaded',
    });
    await page
      .locator('#hud')
      .waitFor({ state: 'visible', timeout: 60_000 })
      .catch(() => {});
    await page.waitForFunction(
      () => {
        const h = document.querySelector('#hud');
        return (
          h && h.getAttribute('data-room') === 'st-george' && h.getAttribute('data-hold-ms') === '0'
        );
      },
      null,
      { timeout: 60_000 },
    );
    if (adapter) return await adapter.capture(page, warns);
    const census = await page.evaluate(async () => {
      const hook = window.__lmProbe;
      const THREE = await import('/__witness/three.module.js');
      const renderer = hook?.renderer;
      const info = renderer?.info;
      const materials = [];
      hook?.scene?.traverse((o) => {
        if (o.isMesh) {
          const list = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of list) {
            const key = m.customProgramCacheKey ? m.customProgramCacheKey() : null;
            materials.push({ name: m.name, key });
          }
        }
      });
      return {
        draws: info ? info.render.calls : null,
        tris: info ? info.render.triangles : null,
        programs: info ? (info.programs?.length ?? null) : null,
        materials,
        three: THREE.REVISION,
      };
    });
    const out = {
      schema: 1,
      mode: 'frame',
      label,
      draws: census.draws,
      tris: census.tris,
      programs: census.programs,
      slotKeys: census.materials.filter((m) => m.name === 'wall-marble'),
      plateWarns: warns.filter((w) => w.includes('wall plate not mounted')),
      fetchesPerFragment: { atRest: 4, midBlend: 8, stock: 2 },
    };
    out.drawsLaw = out.draws === 17 ? 'holds' : 'BROKEN';
    writeReceipt(out);
    console.log(
      `frame ${label}: draws ${out.draws} (${out.drawsLaw}) · programs ${out.programs} · plate warns ${out.plateWarns.length}`,
    );
  } finally {
    if (witness) await visitPage?.context().close();
    else await browser.close();
    srv.close();
  }
}

function writeReceipt(data) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${data.mode}.json`), `${JSON.stringify(data, null, 2)}\n`);
}

// ============ head 134 (items 6/9): the shared plate runtime, the visit, the report ============

/** The generated table, parsed (the emit is a JSON object literal; quoting + trailing commas
 * tolerated). Exported for the report mode; lm-probe uses the TS loader instead. */
export const readPlateTable = readTable;

/**
 * plateTap(T, W, row, p): the §3 read the fragment shader performs, in atlas centre
 * coordinates. p = [x, y] atlas px (texel centres at n + 0.5); the fragment clamps to the
 * row's own lo..hi, translates by d, then reads the plate with the 4-tap cubic B-spline
 * (per axis i = floor(x−0.5), f = x−0.5−i, w0..w3, g0 = w0+w1, g1 = w2+w3; the two linear
 * taps clamped SEPARATELY to the translated centre bounds). No integer rounding. For a
 * stage input pass d = [0, 0] and the atlas stride.
 */
export function plateTap(T, W, row, p) {
  const [px, py] = p;
  const [dx, dy] = row.d;
  const H = T.size[1];
  const axis = (v, lo, hi, d, stride) => {
    const c = Math.min(hi, Math.max(lo, v)) + d - 0.5;
    const i = Math.floor(c);
    const f = c - i;
    const w0 = (1 - f) ** 3 / 6;
    const w1 = (3 * f ** 3 - 6 * f ** 2 + 4) / 6;
    const w2 = (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) / 6;
    const w3 = f ** 3 / 6;
    const g0 = w0 + w1;
    const g1 = w2 + w3;
    // the taps clamp to the TRANSLATED centre bounds (the plate cell), not the atlas cell
    const tLo = lo + d;
    const tHi = hi + d;
    const q0 = Math.min(tHi, Math.max(tLo, i - 0.5 + w1 / g0)) - 0.5;
    const q1 = Math.min(tHi, Math.max(tLo, i + 1.5 + w3 / g1)) - 0.5;
    return { g: [g0, g1], q: [q0, q1], stride };
  };
  const ax = axis(px, row.lo[0], row.hi[0], dx, 1);
  const ay = axis(py, row.lo[1], row.hi[1], dy, W);
  const sample = (x, y) => {
    const tx = Math.max(0, Math.min(T.size[0] - 1, Math.round(x)));
    const ty = Math.max(0, Math.min(H - 1, Math.round(y)));
    return [
      T.rgb[3 * (ty * T.size[0] + tx)],
      T.rgb[3 * (ty * T.size[0] + tx) + 1],
      T.rgb[3 * (ty * T.size[0] + tx) + 2],
    ];
  };
  const out = [0, 0, 0];
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      const w = ay.g[j] * ax.g[i];
      const s = sample(ax.q[i], ay.q[j]);
      out[0] += w * s[0];
      out[1] += w * s[1];
      out[2] += w * s[2];
    }
  return out;
}

/** proveTaps (item 6): the ±1.5 pick interval at 1/8 px per axis — positive-weight taps all
 * own, weights finite/nonnegative/sum to one, zero guard weight; axis products = the 2D
 * lattice. Delegates to the checker's shared implementation. */
export async function proveTaps(table) {
  const { provePlateTable } = await import('../st-george/check-wall-plate.mjs');
  return provePlateTable(table);
}

/**
 * measureSeams (item 7): the ring rows are computable; the JOIN is BLOCKED. The 128 seam
 * machinery (classMetrics' jump reducer) is a raster-adjacency statistic over the atlas
 * mask — it has NO physical wall↔neighbour pairing, and the GLB's uv1 is
 * EXT_meshopt_compressed (the 132 record: the offline NodeIO read crashes), so the join
 * pairing the wiring names cannot be reconstructed on this machine. Per the wiring: that
 * BLOCKS RELEASE, not the cutter selection. This function returns the ring rows and names
 * the coverage/unmatched-edges state honestly.
 */
export function measureSeams(rows, plan) {
  // the ring rows: for p on the outermost OWN row/column (corners once), compare
  //   |K(P)(p+d) - P(p+d)| - the stored plate vs its own smooth read (the 128 ring analogue)
  //   |K(P)(p+d) - A(p)|   - the movement against the corresponding old wall rect centre
  // A is the stock atlas (the old wall's composition at the same atlas px).
  const storedVsSmooth = [];
  const storedVsStock = [];
  const W = plan.table.size[0];
  const at = (T, x, y) => [
    T.rgb[T.stride ? 4 * (y * W + x) : 3 * (y * W + x)],
    T.rgb[T.stride ? 4 * (y * W + x) + 1 : 3 * (y * W + x) + 1],
    T.rgb[T.stride ? 4 * (y * W + x) + 2 : 3 * (y * W + x) + 2],
  ];
  const maxAbs = (a, b) =>
    Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
  for (const r of rows) {
    const x0 = Math.floor(r.lo[0]);
    const x1 = Math.ceil(r.hi[0]);
    const y0 = Math.floor(r.lo[1]);
    const y1 = Math.ceil(r.hi[1]);
    for (let x = x0; x <= x1; x++) {
      for (const y of [y0, y1]) {
        const smooth = plateTap({ size: plan.table.size, rgb: plan.plate.rgb }, W, r, [
          x + 0.5,
          y + 0.5,
        ]);
        const stored = at(plan.plate, x + r.d[0], y + r.d[1]);
        const old = at({ rgb: plan.stock, stride: 4 }, x, y);
        storedVsSmooth.push(maxAbs(stored, smooth));
        storedVsStock.push(maxAbs(stored, old));
      }
    }
    for (let y = y0 + 1; y < y1; y++) {
      for (const x of [x0, x1]) {
        const smooth = plateTap({ size: plan.table.size, rgb: plan.plate.rgb }, W, r, [
          x + 0.5,
          y + 0.5,
        ]);
        const stored = at(plan.plate, x + r.d[0], y + r.d[1]);
        const old = at({ rgb: plan.stock, stride: 4 }, x, y);
        storedVsSmooth.push(maxAbs(stored, smooth));
        storedVsStock.push(maxAbs(stored, old));
      }
    }
  }
  const pctOf = (a, q) => {
    const s = Float64Array.from(a).sort();
    return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
  };
  return {
    ring: {
      storedVsSmooth: {
        p50: round(pctOf(storedVsSmooth, 0.5)),
        p99: round(pctOf(storedVsSmooth, 0.99)),
        n: storedVsSmooth.length,
      },
      storedVsStock: {
        p50: round(pctOf(storedVsStock, 0.5)),
        p99: round(pctOf(storedVsStock, 0.99)),
        n: storedVsStock.length,
      },
      note: 'the 128 ring analogue - recorded evidence, never a cutter rejection flag',
    },
    join: {
      status: 'BLOCKED',
      why: "the 128 seam machinery is a raster-adjacency statistic (classMetrics' jump reducer over the atlas mask) with no physical wall-neighbour pairing, and the GLB's uv1 is EXT_meshopt_compressed - the offline NodeIO read crashes (the 132 record). The wiring's own rule: missing join support blocks RELEASE, not the cutter selection.",
      coverage: 'not paired',
      unmatchedEdges: 'all wall/other-face boundary segments',
      blocksRelease: true,
      blocksCutterSelection: false,
    },
  };
}

/** The report mode (item 9): the installed plan → scoreRungs with the visit computing the
 * signed smear/read fields (the pooled p50/p99 pairs via summarize grid=false) + the ring
 * rows + the centre-sample fingerprint; writes tools/st-george/lm-plate.evidence.json. */
async function report() {
  const stageArg =
    rest[0] === '--stage' && rest[1]
      ? rest[1]
      : join(ROOT, 'node_modules/.cache/zimny-asset-stage/st-george');
  const table = readTable();
  const { installedInputs, cleanupInstalledInputs } = await import(
    '../st-george/wall-plate-input.mjs'
  );
  const { scoreRungs, summarize } = await import('../st-george/wall-plate-score.mjs');
  const plan = await installedInputs(table, resolve(stageArg));
  try {
    const { loadBasis, decodeKtx2 } = await import('../st-george/lm-probe.mjs');
    // the stock composition (A) per state, from the committed atlas decode
    const basis = await loadBasis();
    const stock = {};
    const pngOf = {};
    for (const s of ['day', 'dusk', 'nightChandeliers']) {
      const atlas = decodeKtx2(basis, readFileSync(plan.states[s].atlas.path));
      stock[s] = atlas.rgba;
      pngOf[s] = PNG.sync.read(readFileSync(plan.states[s].png.path));
    }
    const readFieldOf = (row, view, stageData) => {
      // the own crop's signed read field: plateTap(plate) − stage composition
      const w = Math.floor(row.hi[0]) - Math.floor(row.lo[0]) + 1;
      const h = Math.floor(row.hi[1]) - Math.floor(row.lo[1]) + 1;
      const data = new Float64Array(3 * w * h);
      const plateT = { size: plan.table.size, rgb: plateRgb[view.a] };
      const A = stageData.a,
        B = stageData.b ?? stageData.a;
      let k = 0;
      for (let y = Math.floor(row.lo[1]); y <= Math.floor(row.hi[1]); y++)
        for (let x = Math.floor(row.lo[0]); x <= Math.floor(row.hi[0]); x++) {
          const i = 4 * (y * 2048 + x);
          const smooth = plateTap(plateT, plan.table.size[0], row, [x + 0.5, y + 0.5]);
          for (let c = 0; c < 3; c++, k++) {
            const sa = stock[A] ?? stock[view.a] ?? stock.day;
            const sb = stock[B] ?? sa;
            const a = sa[i + c];
            const b = sb[i + c];
            const st = view.wA + view.wB === 1 && A === B ? a : view.wA * a + view.wB * b;
            data[k] = smooth[c] - st;
          }
        }
      return {
        w,
        h,
        data,
        box: [
          Math.floor(row.lo[0]),
          Math.floor(row.lo[1]),
          Math.floor(row.hi[0]),
          Math.floor(row.hi[1]),
        ],
      };
    };
    const plateRgb = {};
    for (const s of ['day', 'dusk', 'nightChandeliers']) {
      plateRgb[s] = readFileSync(plan.rgb[table.rung][s].path);
    }
    const fingerprintChunks = [];
    const visitRows = {};
    const rungs = await scoreRungs(plan, [table.rung], async ({ key, view, cls, crops }) => {
      if (cls !== 'walls' || key !== table.rung) return;
      // the sheet's `row` is the metric row — the TABLE row rides each crop
      const readCrops = crops.map((c) => ({
        row: c.row,
        ...readFieldOf(c.row, view, { a: view.a, b: view.b }),
      }));
      const smear = summarize(crops, 'after', false).pooled;
      const read = summarize(readCrops, 'data', false).pooled;
      visitRows[view.id] = {
        smear: { p50: smear.p50, p99: smear.p99 },
        read: { p50: read.p50, p99: read.p99 },
      };
      // the fingerprint: the ordered K(plate) centre samples (one per row, the row's centres)
      const W = plan.table.size[0];
      for (const r of plan.table.rows) {
        for (let y = Math.floor(r.lo[1]); y <= Math.floor(r.hi[1]); y++)
          for (let x = Math.floor(r.lo[0]); x <= Math.floor(r.hi[0]); x++) {
            const j = 3 * ((y + r.d[1]) * W + x + r.d[0]);
            fingerprintChunks.push(
              view.id,
              r.id,
              plateRgb[view.a][j],
              plateRgb[view.a][j + 1],
              plateRgb[view.a][j + 2],
            );
          }
      }
    });
    const sheet = rungs[table.rung];
    const seams = measureSeams(plan.table.rows, {
      table: { size: plan.table.size, rows: plan.table.rows },
      plate: { rgb: plateRgb.day },
      stock: stock.day,
    });
    const evidence = {
      schema: 1,
      kind: 'wall-plate numeric selected-set receipt',
      mode: 'report --stage',
      installed: {
        manifest: JSON.parse(
          readFileSync(join(ROOT, 'public/assets/st-george/manifest.json'), 'utf8'),
        ).files.filter((f) => f.kind === 'plate'),
        plateFiles: plan.table.files ?? table.files,
        atlasBytes: { day: 74437, dusk: 65553, night: 108632 },
        plateBytes: (plan.table.files ?? table.files).map((f) => f.bytes),
        plateTotal: (plan.table.files ?? table.files).reduce((t, f) => t + f.bytes, 0),
        lmTotal: 248622 + (plan.table.files ?? table.files).reduce((t, f) => t + f.bytes, 0),
        hardCap: 480000,
        frozenLimit: 253595,
      },
      table: {
        rung: table.rung,
        delta: table.delta,
        size: table.size,
        rows: table.rows.length,
        container: table.container,
      },
      hashes: {
        atlasSha256: Object.fromEntries(
          ['day', 'dusk', 'nightChandeliers'].map((s) => [s, plan.states[s].atlas.sha256]),
        ),
        plateSha256: Object.fromEntries(
          (plan.table.files ?? table.files).map((f) => [f.state, f.sha256]),
        ),
        stagePngSha256: Object.fromEntries(
          ['day', 'dusk', 'nightChandeliers'].map((s) => [s, plan.states[s].png.sha256]),
        ),
      },
      storedSheets: sheet,
      smearRead: visitRows,
      seams,
      fingerprint: createHash('sha256').update(JSON.stringify(fingerprintChunks)).digest('hex'),
      notes: [
        'the terraces reference leg is the stage composition (the float EXR leg is absent on this machine)',
        'the join seam is BLOCKED per the wiring (blocks release, not the cutter selection)',
      ],
    };
    mkdirSync(join(ROOT, 'tools/st-george'), { recursive: true });
    writeFileSync(
      join(ROOT, 'tools/st-george/lm-plate.evidence.json'),
      `${JSON.stringify(evidence, null, 2)}\n`,
    );
    const walls = sheet; // sheet[view].walls — the scorer's shape
    console.log(
      `report: rung ${table.rung} (delta ${table.delta}) · plate ${evidence.installed.plateTotal} B · LM ${evidence.installed.lmTotal}/480000 (frozen 253595 BY DESIGN until 135)`,
    );
    for (const view of ['day', 'dusk', 'nightChandeliers', 'dim', 'bright']) {
      const w = walls?.[view]?.walls ?? walls?.[view]; // the scorer's block is view.walls
      console.log(
        `  ${view}: stored p50 ${w.new.p50} p99 ${w.new.p99} max ${w.new.max} ratio ${w.new.ratio} | smear p50 ${visitRows[view].smear.p50} p99 ${visitRows[view].smear.p99} | read p50 ${visitRows[view].read.p50} p99 ${visitRows[view].read.p99}`,
      );
    }
    console.log(
      `  ring: stored-vs-smooth p99 ${evidence.seams.ring.storedVsSmooth.p99} · join BLOCKED (blocks release)`,
    );
  } finally {
    cleanupInstalledInputs(plan);
  }
}

async function live(...args) {
  const { liveChart } = await import('./sg-live-chart.mjs');
  return liveChart({ root: ROOT, out: OUT, frame, table: readTable() }, ...args);
}
async function installed(...args) {
  const { run } = await import('./sg142.mjs');
  return run({ frame, readTable }, ...args);
}
const modes = { proof, gpu, decode, frame, report, live, installed };
const [, , mode, ...rest] = process.argv;
const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  if (!modes[mode]) {
    console.error(
      'usage: node tools/probes/sg-wall-plate.mjs <proof|gpu|decode|frame|live|report|installed> [args]',
    );
    process.exit(1);
  }
  await modes[mode](...rest).catch((e) => {
    console.error(e.stack ?? e);
    process.exitCode = 1;
  });
}
