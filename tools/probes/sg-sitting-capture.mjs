// tools/probes/sg-sitting-capture.mjs — the sg-sitting round's CONTROL capture probe.
// (Authored by the round's capture-control lane; RUN only at the round's capture phase —
// never by CI. Local-only artifacts under probes/sg-sitting-control/, the root probes/ rule.)
//
// Purpose: reconstruct the owner's screenshot (~/Downloads/IMG_0229.PNG) from the DEPLOYED
// site (SG_SITTING_BASE, default https://hermitage-3d.pages.dev) by PROGRAMMATIC pose
// matching — coarse-to-fine over (rail u, yaw, pitch) with the presentation zoom searched
// too — against the target's canvas crop (the browser chrome excluded mechanically).
//
//   node tools/probes/sg-sitting-capture.mjs                 # full run: verify, target, search, final
//   SG_SITTING_ONLY=verify|target|search|final node ...      # one stage (in this order)
//   SG_SITTING_BASE=http://127.0.0.1:5199 node ...           # an already-served base
//   SG_SITTING_OUT=probes/sg-sitting-control node ...        # the artifact dir (default)
//
// Facts the probe encodes (all read from the tree, none decreed):
// - The room's route is /throne (rooms/index.ts); the rail runs axis z 14.5, stops H0–H4,
//   H0 at x 93.5, all-gaze-east (rooms/st-george/contract.ts:33-89) — every stop's subject
//   lies due east at level pitch, so the BASE aim is (yaw +90°, pitch 0) everywhere on the
//   rail; only the POSITION moves. The look offsets are the user-facing degrees on top.
// - The in-scene instant «14:36 6 января 2027 г. Зима» = 2027-01-06T11:36:00Z (Moscow +3);
//   the season derives from the instant (6 January → winter). ?at= + ?det=1 freeze it.
// - ?q=t0 pins the owner's tier (the phone's coarse pointer auto-settles t0: dprCap 1 —
//   src/engine/tier.ts R17-A); the drawing buffer lands at 414×753 exactly like the phone's.
// - The target is a portrait phone capture 828×1792 (iPhone XR class, DPR 2) with a pure
//   black status bar on top and the Safari bottom bar below; the app canvas crop is
//   DETECTED (black-row runs), never decreed. The page was pinch-zoomed by the browser
//   compositor (the UI anchors fit Z ≈ 1.09–1.13; the visible frame shows the canvas's
//   top-left css region magnified) — Z is a SEARCH dimension, not a constant.
// - The pose is realized through the app's OWN drag law (one synthetic pointer drag,
//   dragDegPerPx mouse sensitivity 33/viewportHeight, grab-the-world signs — main.ts),
//   with a corrective re-drag loop against the #touch-rail data-look readback; the rail
//   position through ?cam=<u> (u = 0 IS H0). No camera-control feature anywhere.
// - The blend weights are READ from the live materials (lightMapIntensity = scaleA, the
//   program's lmScale = scaleB) and decoded against the manifest white points × the room
//   gain (INTERIOR_LOOK_GAIN['st-george'] = 2 in every state): the pair (a, b) and the
//   actual weights fall out of scaleA/eff(a) + scaleB/eff(b) = 1.
//
// Determinism: fixed clock (?at&det), fixed viewport per context, fixed settle margins,
// fixed scorer grid; every candidate's score and readbacks land in scores.jsonl.

import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const OUT = resolve(ROOT, process.env.SG_SITTING_OUT ?? 'probes/sg-sitting-control');
const BASE = (process.env.SG_SITTING_BASE ?? 'https://hermitage-3d.pages.dev').replace(/\/$/, '');
const TARGET_PATH = process.env.SG_SITTING_TARGET ?? '/Users/vasyapym/Downloads/IMG_0229.PNG';
const ONLY = (process.env.SG_SITTING_ONLY ?? 'all').trim();

// The round instant: the UI showed «14:36 6 января 2027 г.» in Moscow (+3) → 11:36 UTC.
const AT = '2027-01-06T11:36:00Z';
// The owner's tier (the phone's coarse pointer settles t0 before any probe).
const TIER = 't0';
// The layout viewport: the visible canvas crop is 828×1506 device px at DPR 2 → css 414×753.
const VIEWPORT = { width: 414, height: 753 };
const DPR = 2;
// The scorer grid (the framing region of BOTH frames is 828×1506 device px).
const GRID_W = 64;
const GRID_H = 116;
// Pose bounds (the contract's own rows bound the drag domain; mid-segment they blend).
const YAW_MAX = 34.9;
const PITCH_LO = -13,
  PITCH_HI = 41.5;
// Settle margins (ms). The look ease snaps inside ~1.05 s for any 35° gap; the hold is generous.
const READY_TIMEOUT_MS = 120_000;
const POST_READY_MS = 1500;
const DRAG_HOLD_MS = 1700;
const DRAG_RELEASE_MS = 600;
const DRAG_TOL_DEG = 0.02;

mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log('[sg-sitting-capture]', ...a);
const fail = (msg) => {
  console.error('[sg-sitting-capture] FAIL:', msg);
  process.exit(2);
};

// ---------------------------------------------------------------------------
// The rail position sampler — a faithful port of src/camera/rail.ts's pure core for
// THIS rail (5 stops, no corner flags → one run, centripetal Catmull-Rom with mirrored
// end phantoms). Validated against the stops at boot.
const ROOM_STOPS = [
  { id: 'H0', position: [93.5, 11.65, 14.5] },
  { id: 'H1', position: [103.0, 11.65, 14.5] },
  { id: 'H2', position: [114.5, 11.65, 14.5] },
  { id: 'H3', position: [124.0, 11.65, 14.5] },
  { id: 'H4', position: [130.5, 11.65, 14.5] },
];
const N_STOPS = ROOM_STOPS.length;
const lerp3 = (a, b, w) => [
  a[0] + (b[0] - a[0]) * w,
  a[1] + (b[1] - a[1]) * w,
  a[2] + (b[2] - a[2]) * w,
];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mirror3 = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]];
function catmullRom(p0, p1, p2, p3, t) {
  const t1 = Math.max(1e-6, Math.sqrt(dist3(p0, p1)));
  const t2 = t1 + Math.max(1e-6, Math.sqrt(dist3(p1, p2)));
  const t3 = t2 + Math.max(1e-6, Math.sqrt(dist3(p2, p3)));
  const s = t1 + (t2 - t1) * t;
  const a1 = lerp3(p0, p1, s / t1);
  const a2 = lerp3(p1, p2, (s - t1) / (t2 - t1));
  const a3 = lerp3(p2, p3, (s - t2) / (t3 - t2));
  const b1 = lerp3(a1, a2, s / t2);
  const b2 = lerp3(a2, a3, (s - t1) / (t3 - t1));
  return lerp3(b1, b2, (s - t1) / (t2 - t1));
}
const control = (i) => {
  if (i < 0) return mirror3(ROOM_STOPS[0].position, ROOM_STOPS[1].position);
  if (i > N_STOPS - 1)
    return mirror3(ROOM_STOPS[N_STOPS - 1].position, ROOM_STOPS[N_STOPS - 2].position);
  return ROOM_STOPS[i].position;
};
function railPosition(u) {
  const k = Math.min(1, Math.max(0, u)) * (N_STOPS - 1);
  const near = Math.round(k);
  if (Math.abs(k - near) < 1e-9 || k >= N_STOPS - 1)
    return [...ROOM_STOPS[Math.min(N_STOPS - 1, near)].position];
  const i = Math.floor(k);
  return catmullRom(control(i - 1), control(i), control(i + 1), control(i + 2), k - i);
}
for (let i = 0; i < N_STOPS; i++) {
  const got = railPosition(i / (N_STOPS - 1));
  if (dist3(got, ROOM_STOPS[i].position) > 1e-9) fail(`rail port drift at stop ${i}: ${got}`);
}
log('rail port validated at the five stops');

// ---------------------------------------------------------------------------
// Stage: verify the served state
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
async function verifyServed() {
  const pinSrc = readFileSync(join(ROOT, 'src/assets/sg-pin.generated.ts'), 'utf8');
  const pinGen = /SG_GENERATION = '([0-9a-f]+)'/.exec(pinSrc)?.[1];
  if (!pinGen) fail('cannot read SG_GENERATION from src/assets/sg-pin.generated.ts');
  const chartSwitch = readFileSync(join(ROOT, 'tools/st-george/chart-switch.mjs'), 'utf8');
  const switchGen = /const generation = '([0-9a-f]+)'/.exec(chartSwitch)?.[1];

  const res = await fetch(`${BASE}/assets/st-george/manifest.json`);
  if (!res.ok) fail(`served manifest fetch ${res.status}`);
  const manifest = await res.json();
  const servedGen = manifest.lightmaps?.requiredChart?.generation;
  const receipt = {
    base: BASE,
    servedGeneration: servedGen,
    pinGeneration: pinGen,
    chartSwitchGeneration: switchGen,
    generationMatchesPin: servedGen === pinGen,
    generationMatchesChartSwitch: servedGen === switchGen,
    plateTripletBytes: 0,
    rows: [],
  };
  if (servedGen !== pinGen || servedGen !== switchGen) {
    writeFileSync(join(OUT, 'verification.json'), JSON.stringify(receipt, null, 2));
    fail(
      `SERVED GENERATION MISMATCH: served ${servedGen} vs pin ${pinGen} / chart-switch ${switchGen} — ` +
        'the deployed build is not the pinned 21933e09 chart; the control would be invalid. STOP.',
    );
  }
  // Row sizes + digests: the plate triplet must total 748,160 B (the reviewed winner);
  // every fetched row must match the manifest's own sha256/bytes.
  const wanted = [
    'lm/plate-day.webp',
    'lm/plate-dusk.webp',
    'lm/plate-night.webp',
    'st-george.glb',
  ];
  for (const row of manifest.files.filter((f) => wanted.includes(f.path))) {
    const r = await fetch(`${BASE}/assets/st-george/${row.path}`);
    if (!r.ok) fail(`row fetch ${row.path}: ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    const digest = sha256(buf);
    const ok = digest === row.sha256 && buf.length === row.bytes;
    receipt.rows.push({
      path: row.path,
      bytes: row.bytes,
      servedBytes: buf.length,
      sha256: row.sha256,
      fetchedSha256: digest,
      ok,
    });
    if (row.path.startsWith('lm/plate-')) receipt.plateTripletBytes += row.bytes;
    if (!ok) fail(`served row digest mismatch: ${row.path}`);
  }
  writeFileSync(join(OUT, 'verification.json'), JSON.stringify(receipt, null, 2));
  writeFileSync(join(OUT, 'served-manifest.json'), JSON.stringify(manifest, null, 2));
  if (receipt.plateTripletBytes !== 748_160)
    fail(`plate triplet ${receipt.plateTripletBytes} B ≠ 748,160 B`);
  log(
    `served state OK: generation ${servedGen.slice(0, 8)}…, plate triplet ${receipt.plateTripletBytes} B, ${receipt.rows.length} rows digest-verified`,
  );
  return manifest;
}

// ---------------------------------------------------------------------------
// The target — mechanical bar detection + the canvas crop
function prepareTarget() {
  if (!existsSync(TARGET_PATH)) fail(`target screenshot missing: ${TARGET_PATH}`);
  const png = PNG.sync.read(readFileSync(TARGET_PATH));
  const { width: W, height: H, data } = png;
  const lum = (i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  const rows = [];
  for (let y = 0; y < H; y++) {
    let sum = 0,
      max = 0,
      bright = 0;
    for (let x = 0; x < W; x++) {
      const L = lum((y * W + x) * 4);
      sum += L;
      if (L > max) max = L;
      if (L > 200) bright++;
    }
    rows.push({ mean: sum / W, max, brightFrac: bright / W });
  }
  const pureBlack = (r) => r.mean < 8 && r.max < 80;
  const topBarLike = (r) => r.mean < 45 && r.brightFrac < 0.15; // the status bar's text rows qualify
  const bottomChromeish = (r) => r.mean < 60 && r.brightFrac < 0.2; // the bottom bar's pill rows

  let top = 0;
  while (top < H && topBarLike(rows[top])) top++;
  for (let k = 0; k < 8; k++)
    if (topBarLike(rows[Math.min(H - 1, top + k)]))
      fail(`canvas top detection unstable at y=${top + k}`);

  let yEnd = H - 1;
  while (yEnd > 0 && pureBlack(rows[yEnd])) yEnd--;
  yEnd++; // the last black row of the bottom block
  let y = yEnd - 1,
    walked = 0;
  while (y > 0 && walked < 260 && (pureBlack(rows[y]) || bottomChromeish(rows[y]))) {
    y--;
    walked++;
  }
  const bottom = y + 1; // the first scene row above the walked band
  if (bottom - top < 1000) fail(`canvas crop implausible: rows ${top}..${bottom}`);
  const cropH = bottom - top;

  const crop = new PNG({ width: W, height: cropH });
  for (let yy = 0; yy < cropH; yy++)
    for (let x = 0; x < W; x++) {
      const si = ((top + yy) * W + x) * 4,
        di = (yy * W + x) * 4;
      for (let c = 0; c < 4; c++) crop.data[di + c] = data[si + c];
    }
  writeFileSync(join(OUT, 'target-canvas.png'), PNG.sync.write(crop));
  const receipt = {
    source: TARGET_PATH,
    size: { width: W, height: H },
    canvasRows: [top, bottom],
    crop: { width: W, height: cropH },
    cssAtDpr2: { width: W / DPR, height: cropH / DPR },
    detector: {
      pureBlack: 'mean<8 & max<80',
      topBarLike: 'mean<45 & brightFrac<0.15',
      bottomChromeish: 'mean<60 & brightFrac<0.2',
      bottomWalkCapRows: 260,
    },
    rowSamples: { firstScene: rows[top], lastScene: rows[bottom - 1], firstBar: rows[bottom] },
  };
  writeFileSync(join(OUT, 'bars.json'), JSON.stringify(receipt, null, 2));
  log(
    `target canvas crop: rows ${top}..${bottom - 1} (${W}×${cropH} device = ${W / DPR}×${cropH / DPR} css @ DPR ${DPR})`,
  );
  return { crop, grid: sampleGrid(crop, 0, 0, W, cropH, W, cropH) };
}

// Bilinear grayscale grid sampling of a PNG region into GRID_W×GRID_H.
function sampleGrid(png, x0, y0, w, h, regionW, regionH) {
  const g = new Float32Array(GRID_W * GRID_H);
  const lumAt = (x, y) => {
    const xi = Math.min(w - 1, Math.max(0, x)),
      yi = Math.min(h - 1, Math.max(0, y));
    const i = ((y0 + yi) * png.width + (x0 + xi)) * 4;
    return 0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2];
  };
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const fx = ((gx + 0.5) * regionW) / GRID_W - 0.5;
      const fy = ((gy + 0.5) * regionH) / GRID_H - 0.5;
      const ix = Math.floor(fx),
        iy = Math.floor(fy);
      const tx = fx - ix,
        ty = fy - iy;
      const a = lumAt(ix, iy),
        b = lumAt(ix + 1, iy),
        c = lumAt(ix, iy + 1),
        d = lumAt(ix + 1, iy + 1);
      g[gy * GRID_W + gx] =
        a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
    }
  }
  return g;
}

// The scorer: MAE + Sobel-gradient correlation on the grids. Lower score = better.
function scoreGrids(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  const mae = sum / a.length / 255;
  const grad = (g) => {
    const out = new Float32Array(g.length);
    for (let y = 1; y < GRID_H - 1; y++)
      for (let x = 1; x < GRID_W - 1; x++) {
        const i = y * GRID_W + x;
        out[i] = Math.hypot(g[i + 1] - g[i - 1], g[i + GRID_W] - g[i - GRID_W]);
      }
    return out;
  };
  const ga = grad(a),
    gb = grad(b);
  let sa = 0,
    sb = 0,
    saa = 0,
    sbb = 0,
    sab = 0,
    n = 0;
  for (let i = 0; i < ga.length; i++) {
    if (ga[i] === 0 && gb[i] === 0) continue;
    sa += ga[i];
    sb += gb[i];
    saa += ga[i] * ga[i];
    sbb += gb[i] * gb[i];
    sab += ga[i] * gb[i];
    n++;
  }
  const corr =
    n < 100
      ? 0
      : (sab - (sa * sb) / n) /
        Math.sqrt(Math.max(1e-9, (saa - (sa * sa) / n) * (sbb - (sb * sb) / n)));
  return { mae, corr, score: 0.7 * mae + 0.3 * (1 - corr) };
}

// A candidate's comparison grid: the shot's top-left region (the zoomed page's visible
// window: device 828×1506 of the zoomed render) sampled at the target's normalized grid.
function shotGrid(shotPng, zoom) {
  return sampleGrid(
    shotPng,
    0,
    0,
    shotPng.width,
    shotPng.height,
    Math.min(shotPng.width, 828 / zoom),
    Math.min(shotPng.height, 1506 / zoom),
  );
}

// The composed reconstruction frame: the shot's visible window resampled to the target
// crop's exact device size (828×1506) — the side-by-side artifact.
function composeFrame(shotPng, zoom) {
  const regionW = Math.min(shotPng.width, 828 / zoom),
    regionH = Math.min(shotPng.height, 1506 / zoom);
  const out = new PNG({ width: 828, height: 1506 });
  const at = (fx, fy) => {
    const xi = Math.min(shotPng.width - 1, Math.max(0, Math.round(fx)));
    const yi = Math.min(shotPng.height - 1, Math.max(0, Math.round(fy)));
    const i = (yi * shotPng.width + xi) * 4;
    return [shotPng.data[i], shotPng.data[i + 1], shotPng.data[i + 2]];
  };
  for (let y = 0; y < 1506; y++)
    for (let x = 0; x < 828; x++) {
      const [r, g, b] = at((x * regionW) / 828, (y * regionH) / 1506);
      const di = (y * 828 + x) * 4;
      out.data[di] = r;
      out.data[di + 1] = g;
      out.data[di + 2] = b;
      out.data[di + 3] = 255;
    }
  return out;
}

// ---------------------------------------------------------------------------
// The capture harness: one browser context reused across pages (the HTTP cache keeps the
// deployed payload warm); a fresh page per rail position (a same-page hash navigation never
// re-seeds a room's rail — the seed rides applySwap).
const HIDE_CSS =
  '#hud, #load-line, #caption, #caption-title, #scene-recovery, #travel-hint, #edge-prompt { visibility: hidden !important; }';
const fmtU = (u) => (Number.isInteger(u) ? String(u) : Number(u.toFixed(6)).toString());
const pageUrl = (u) =>
  `${BASE}/#/throne?at=${AT}&det=1&cam=${fmtU(u)}&q=${TIER}&hud=1&lmprobe=1&sqdebug=1`;
async function expectPoll(page, locator, name, test, timeout = READY_TIMEOUT_MS) {
  const start = Date.now();
  for (;;) {
    const got = await locator.getAttribute(name).catch(() => null);
    if (got !== null && test(got)) return got;
    if (Date.now() - start > timeout)
      throw new Error(`attr ${name} never satisfied (last: ${got})`);
    await page.waitForTimeout(250);
  }
}

async function bootRoom(page, u, attempt = 0) {
  await page.goto(pageUrl(u), { waitUntil: 'commit' });
  const hud = page.locator('#hud');
  try {
    const room = await expectPoll(page, hud, 'data-room', (v) => v === 'st-george');
    await expectPoll(page, hud, 'data-ledger-bytes', (v) => v !== '0');
    await expectPoll(page, hud, 'data-hold-ms', (v) => Number(v) === 0);
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: HIDE_CSS });
    await page.waitForTimeout(POST_READY_MS);
    const rail = page.locator('#touch-rail');
    await expectPoll(page, rail, 'data-u', (v) => Math.abs(Number(v) - u) < 1e-3);
    await expectPoll(page, rail, 'data-moving', (v) => v === 'false');
    await page.waitForTimeout(300);
    return { room };
  } catch (err) {
    // One retry: a contended load can stall the hold poll (never a silent drift).
    if (attempt >= 1) throw err;
    log(`bootRoom retry at u=${u}: ${err.message}`);
    return bootRoom(page, u, attempt + 1);
  }
}

// One look change through the app's own drag law, verified against the readback, with
// corrective re-drags (the clamp is the app's law — a residual beyond it is recorded).
async function dragLookTo(page, plan) {
  const box = await page.locator('#scene').boundingBox();
  if (!box || Math.abs(box.width - VIEWPORT.width) > 1)
    throw new Error(`scene box drifted: ${JSON.stringify(box)}`);
  const rail = page.locator('#touch-rail');
  const k = 33 / VIEWPORT.height; // dragDegPerPx mouse law, §6.1
  const anchor = { x: box.x + 200, y: box.y + 380 };
  let readback = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = JSON.parse(await rail.getAttribute('data-look'));
    const dyaw = plan.yaw - cur.yaw,
      dpitch = plan.pitch - cur.pitch;
    if (Math.abs(dyaw) <= DRAG_TOL_DEG && Math.abs(dpitch) <= DRAG_TOL_DEG) return cur;
    await page.mouse.move(anchor.x, anchor.y);
    await page.mouse.down();
    await page.mouse.move(anchor.x - dyaw / k, anchor.y + dpitch / k, { steps: 8 });
    await page.waitForTimeout(DRAG_HOLD_MS);
    await page.mouse.up();
    await page.waitForTimeout(DRAG_RELEASE_MS);
    readback = JSON.parse(await rail.getAttribute('data-look'));
  }
  return readback;
}

// The live readback bundle for the record: rail, look, blend scalars, renderer facts.
async function readState(page) {
  return page.evaluate(() => {
    const probe = window.__lmProbe;
    const dbg = window.__sqShadowDebug;
    const out = { probePresent: !!probe, sqPresent: !!dbg };
    if (dbg) {
      out.sunIntensity = dbg.sun.intensity;
      out.hemiIntensity = dbg.hemi.intensity;
    }
    out.tier = document.querySelector('#hud')?.getAttribute('data-tier') ?? null;
    if (!probe) return out;
    const { scene, renderer } = probe;
    const mats = [];
    scene.traverse((n) => {
      if (!n.isMesh) return;
      const list = Array.isArray(n.material) ? n.material : [n.material];
      for (const m of list) if (m && m.isMeshStandardMaterial && !mats.includes(m)) mats.push(m);
    });
    const room = mats.filter(
      (m) => m.lightMap !== null && m.lightMap !== undefined && m.lightMapIntensity > 1,
    );
    const first = room[0] ?? null;
    let scaleB = null,
      scaleA = null;
    if (first) {
      scaleA = first.lightMapIntensity;
      const props = renderer.properties.get(first) ?? {};
      const u = props.uniforms ?? {};
      if (u.lmScale) scaleB = u.lmScale.value;
    }
    out.scaleA = scaleA;
    out.scaleB = scaleB;
    out.roomMaterials = room.length;
    out.pixelRatio = renderer.getPixelRatio();
    out.buffer = { w: renderer.domElement.width, h: renderer.domElement.height };
    out.canvasCss = { w: renderer.domElement.clientWidth, h: renderer.domElement.clientHeight };
    out.drawCalls = renderer.info.render.calls;
    out.triangles = renderer.info.render.triangles;
    return out;
  });
}

const decodeWeights = (scaleA, scaleB, intensity) => {
  // eff(s) = whitePoint(s) × INTERIOR_LOOK_GAIN['st-george'][s] (= 2 in every state).
  const GAIN = 2;
  const eff = {
    day: intensity.day * GAIN,
    dusk: intensity.dusk * GAIN,
    nightChandeliers: intensity.nightChandeliers * GAIN,
  };
  const states = ['day', 'dusk', 'nightChandeliers'];
  if (scaleA === null) return { eff, note: 'no room material readback' };
  if (!scaleB || scaleB <= 0) {
    for (const s of states) {
      const w = scaleA / eff[s];
      if (w > 0 && w <= 1.000001)
        return { eff, a: s, b: null, wA: w, wB: 0, residual: Math.abs(w - 1) };
    }
    return { eff, scaleA, scaleB, note: 'no (a, b=null) solution — scaleA matches no eff' };
  }
  for (const s of states)
    for (const t of states) {
      if (s === t) continue;
      const wA = scaleA / eff[s],
        wB = scaleB / eff[t];
      if (wA >= wB && Math.abs(wA + wB - 1) < 2e-3)
        return { eff, a: s, b: t, wA, wB, residual: Math.abs(wA + wB - 1) };
    }
  return { eff, scaleA, scaleB, note: 'no (a, b) pair solves scaleA/eff(a) + scaleB/eff(b) = 1' };
};

// ---------------------------------------------------------------------------
// The search
// The coarse grid must cover the yaw CLAMP (35) and the match's own pitch band densely
// enough (the owner's pose sits at the clamp with pitch ≈ 12 — a between-steps value that
// a 8° pitch ladder misses). The presentation zoom is scored per candidate across a coarse
// sweep (compose-only: the zoom changes WHICH region of the same shot is sampled — no
// extra loads), so the pose and the zoom co-rank from stage A on.
const COARSE = {
  us: [0, 0.2, 0.4, 0.6, 0.8, 1.0],
  pitches: [36, 30, 24, 18, 12, 6, 0],
  yaws: [-30, -15, 0, 15, 30, 35],
};
const coarseZoomSweep = [];
for (let z = 1.06; z <= 1.3001; z += 0.02) coarseZoomSweep.push(Number(z.toFixed(2)));

class Capture {
  constructor(browser, targetGrid) {
    this.browser = browser;
    this.context = null;
    this.targetGrid = targetGrid;
    this.errors = [];
    this.shotIndex = 0;
  }
  async open() {
    this.context = await this.browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: DPR });
  }
  async close() {
    if (this.context) await this.context.close();
    this.context = null;
  }
  async withPage(u, fn) {
    const page = await this.context.newPage();
    page.on('pageerror', (e) => this.errors.push(`pageerror @u=${u}: ${e.message}`));
    try {
      await bootRoom(page, u);
      return await fn(page);
    } finally {
      await page.close();
    }
  }
  // One candidate ON AN OPEN PAGE: drag to the plan pose, settle, shoot, score.
  async shootOnPage(page, u, yaw, pitch, zoom, stage, withZoomSweep) {
    const index = this.shotIndex++;
    const started = Date.now();
    try {
      const readback = await dragLookTo(page, { yaw, pitch });
      await page.waitForTimeout(800);
      const state = await readState(page);
      const shotBuf = await page.screenshot({
        clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height },
      });
      const shotPng = PNG.sync.read(shotBuf);
      const rows = [];
      const zooms = withZoomSweep ? withZoomSweep : [zoom];
      let best = null;
      for (const z of zooms) {
        const s = scoreGrids(shotGrid(shotPng, z), this.targetGrid);
        const row = {
          stage,
          index,
          u,
          yaw,
          pitch,
          readback,
          zoom: z,
          mae: s.mae,
          corr: s.corr,
          score: s.score,
          url: pageUrl(u),
          ms: Date.now() - started,
          sunIntensity: state.sunIntensity,
          hemiIntensity: state.hemiIntensity,
          scaleA: state.scaleA,
          scaleB: state.scaleB,
          roomMaterials: state.roomMaterials,
          tier: state.tier,
          pixelRatio: state.pixelRatio,
          buffer: state.buffer,
          canvasCss: state.canvasCss,
          drawCalls: state.drawCalls,
          triangles: state.triangles,
        };
        appendFileSync(join(OUT, 'scores.jsonl'), JSON.stringify(row) + '\n');
        rows.push(row);
        if (!best || row.score < best.score) best = row;
      }
      return best;
    } catch (err) {
      this.errors.push(`candidate u=${u} yaw=${yaw} pitch=${pitch}: ${err.message}`);
      appendFileSync(
        join(OUT, 'scores.jsonl'),
        JSON.stringify({ stage, index, u, yaw, pitch, zoom, error: err.message, score: 9 }) + '\n',
      );
      return { u, yaw, pitch, zoom, score: 9, error: err.message };
    }
  }
  candidate(u, yaw, pitch, zoom, stage, withZoomSweep) {
    return this.withPage(u, (page) =>
      this.shootOnPage(page, u, yaw, pitch, zoom, stage, withZoomSweep),
    );
  }
}

const clampYaw = (y) => Math.max(-YAW_MAX, Math.min(YAW_MAX, y));
const clampPitch = (p) => Math.max(PITCH_LO, Math.min(PITCH_HI, p));

async function runSearch(cap, targetGrid) {
  // Stage A — the coarse grid at the fixed presentation zoom; one page per u, the
  // yaw×pitch block walked serpentine in-page.
  log('stage A: coarse grid', JSON.stringify(COARSE));
  const stageA = [];
  for (const u of COARSE.us) {
    await cap.withPage(u, async (page) => {
      for (let pi = 0; pi < COARSE.pitches.length; pi++) {
        const yawList = pi % 2 === 0 ? COARSE.yaws : [...COARSE.yaws].reverse();
        const pitch = COARSE.pitches[pi];
        for (const yaw of yawList) {
          const row = await cap.shootOnPage(page, u, yaw, pitch, 0, 'A-coarse', coarseZoomSweep);
          stageA.push(row);
          if (row.score !== undefined && row.score < 9)
            log(
              `  A u=${u} yaw=${yaw} pitch=${pitch} → zoom ${row.zoom} score ${row.score.toFixed(4)} (mae ${(row.mae * 255).toFixed(1)})`,
            );
        }
      }
    });
  }
  const okA = stageA
    .filter((r) => r.score !== undefined && r.score < 9)
    .sort((a, b) => a.score - b.score);
  const landscape = {
    stageA: {
      best: okA.slice(0, 12).map((r) => ({
        u: r.u,
        yaw: r.readback?.yaw ?? r.yaw,
        pitch: r.readback?.pitch ?? r.pitch,
        zoom: r.zoom,
        score: r.score,
        mae: r.mae,
        corr: r.corr,
      })),
    },
  };
  if (!okA[0]) {
    writeFileSync(join(OUT, 'search-landscape.json'), JSON.stringify(landscape, null, 2));
    fail('the coarse stage produced no scored candidate — see scores.jsonl');
  }
  writeFileSync(join(OUT, 'search-landscape.json'), JSON.stringify(landscape, null, 2));

  // Stage B — refine the top-3 seeds: a pitch/yaw neighborhood in-page at each seed's u
  // (one page per seed), then a u-walk at the local best pose with the zoom swept per shot.
  log('stage B: refine the top-3');
  const stageB = [];
  const zoomSweep = [];
  for (let z = 1.02; z <= 1.3201; z += 0.01) zoomSweep.push(Number(z.toFixed(2)));
  for (const seed of okA.slice(0, 3)) {
    const su = seed.u,
      sy = seed.readback?.yaw ?? seed.yaw,
      sp = seed.readback?.pitch ?? seed.pitch;
    const pitches = [sp - 5, sp - 2.5, sp, sp + 2.5, sp + 5].map(clampPitch);
    const yaws = [sy - 7, sy - 3.5, sy, sy + 3.5, sy + 7].map(clampYaw);
    await cap.withPage(su, async (page) => {
      for (const pitch of pitches)
        for (const yaw of yaws) {
          const row = await cap.shootOnPage(page, su, yaw, pitch, 0, 'B-refine', zoomSweep);
          stageB.push(row);
        }
    });
  }
  const okB = stageB
    .filter((r) => r.score !== undefined && r.score < 9)
    .sort((a, b) => a.score - b.score);
  const lb = okB[0];
  if (lb) {
    for (const du of [-0.04, -0.02, 0, 0.02, 0.04]) {
      const uu = Math.min(1, Math.max(0, lb.u + du));
      const row = await cap.candidate(
        uu,
        lb.readback?.yaw ?? lb.yaw,
        lb.readback?.pitch ?? lb.pitch,
        0,
        'B-zoom',
        zoomSweep,
      );
      stageB.push(row);
      log(`  B u=${uu.toFixed(3)} → best zoom ${row.zoom} score ${row.score.toFixed(4)}`);
    }
  }
  const okBz = stageB
    .filter((r) => r.score !== undefined && r.score < 9)
    .sort((a, b) => a.score - b.score);
  landscape.stageB = {
    best: okBz.slice(0, 12).map((r) => ({
      u: r.u,
      yaw: r.readback?.yaw ?? r.yaw,
      pitch: r.readback?.pitch ?? r.pitch,
      zoom: r.zoom,
      score: r.score,
      mae: r.mae,
      corr: r.corr,
    })),
  };
  writeFileSync(join(OUT, 'search-landscape.json'), JSON.stringify(landscape, null, 2));
  if (!okBz[0]) fail('stage B produced no scored candidate');

  // Stage C — the fine grid around the stage-B best at its zoom, then the fine zoom sweep.
  log('stage C: fine');
  const sb = okBz[0];
  const stageC = [];
  const cu = sb.u,
    cy = clampYaw(sb.readback?.yaw ?? sb.yaw),
    cp = clampPitch(sb.readback?.pitch ?? sb.pitch);
  await cap.withPage(cu, async (page) => {
    for (const pitch of [cp - 1.5, cp - 0.75, cp, cp + 0.75, cp + 1.5].map(clampPitch))
      for (const yaw of [cy - 1.5, cy - 0.75, cy, cy + 0.75, cy + 1.5].map(clampYaw)) {
        const row = await cap.shootOnPage(page, cu, yaw, pitch, sb.zoom, 'C-fine');
        stageC.push(row);
      }
  });
  const okC = stageC
    .filter((r) => r.score !== undefined && r.score < 9)
    .sort((a, b) => a.score - b.score);
  const cb = okC[0];
  if (cb) {
    const fineZoom = [];
    for (let z = sb.zoom - 0.03; z <= sb.zoom + 0.03 + 1e-9; z += 0.0025)
      fineZoom.push(Number(z.toFixed(4)));
    const row = await cap.candidate(
      cb.u,
      cb.readback?.yaw ?? cb.yaw,
      cb.readback?.pitch ?? cb.pitch,
      0,
      'C-zoom',
      fineZoom,
    );
    stageC.push(row);
    log(`  C zoom fine → ${row.zoom} score ${row.score.toFixed(4)}`);
  }
  const okCz = stageC
    .filter((r) => r.score !== undefined && r.score < 9)
    .sort((a, b) => a.score - b.score);
  landscape.stageC = {
    best: okCz.slice(0, 8).map((r) => ({
      u: r.u,
      yaw: r.readback?.yaw ?? r.yaw,
      pitch: r.readback?.pitch ?? r.pitch,
      zoom: r.zoom,
      score: r.score,
      mae: r.mae,
      corr: r.corr,
    })),
  };
  writeFileSync(join(OUT, 'search-landscape.json'), JSON.stringify(landscape, null, 2));
  if (!okCz[0]) fail('stage C produced no scored candidate');
  return okCz;
}

// The two named crops, cut mechanically from the RECONSTRUCTION (the matched frame):
// the upper mark = the darkest window in the upper-right region; the two feet = the
// widest bright-column runs in the bottom band (the near pair's plinths).
function findMarkBox(frame) {
  const W = frame.width;
  const lum = (x, y) => {
    const i = (y * W + x) * 4;
    return 0.2126 * frame.data[i] + 0.7152 * frame.data[i + 1] + 0.0722 * frame.data[i + 2];
  };
  const reg = {
    x0: Math.round(828 * 0.4),
    y0: Math.round(1506 * 0.15),
    x1: 828,
    y1: Math.round(1506 * 0.5),
  };
  const WIN = 64,
    STEP = 4;
  let best = null;
  for (let y = reg.y0; y < reg.y1 - WIN; y += STEP)
    for (let x = reg.x0; x < reg.x1 - WIN; x += STEP) {
      let s = 0;
      for (let dy = 0; dy < WIN; dy += 4)
        for (let dx = 0; dx < WIN; dx += 4) s += lum(x + dx, y + dy);
      const mean = s / 256;
      if (!best || mean < best.mean) best = { mean, x, y };
    }
  return {
    region: reg,
    win: WIN,
    detection: best,
    box: { x: Math.max(0, best.x - 10), y: Math.max(0, best.y - 10), w: WIN + 20, h: WIN + 20 },
  };
}
function findFeetBox(frame) {
  const W = frame.width;
  const lum = (x, y) => {
    const i = (y * W + x) * 4;
    return 0.2126 * frame.data[i] + 0.7152 * frame.data[i + 1] + 0.0722 * frame.data[i + 2];
  };
  const reg = { x0: Math.round(828 * 0.2), y0: Math.round(1506 * 0.84), x1: 828, y1: 1504 };
  const vals = [];
  for (let y = reg.y0; y < reg.y1; y += 6)
    for (let x = reg.x0; x < reg.x1; x += 6) vals.push(lum(x, y));
  vals.sort((a, b) => a - b);
  const median = vals[Math.floor(vals.length / 2)];
  const thr = median + 45;
  const colHits = new Array(W).fill(0);
  for (let y = reg.y0; y < reg.y1; y++)
    for (let x = reg.x0; x < reg.x1; x++) if (lum(x, y) > thr) colHits[x]++;
  const runs = [];
  let start = -1;
  for (let x = reg.x0; x < reg.x1; x++) {
    const on = colHits[x] >= 4;
    if (on && start === -1) start = x;
    if (!on && start !== -1) {
      if (x - start >= 24) runs.push({ x0: start, x1: x - 1 });
      start = -1;
    }
  }
  runs.sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0));
  const picked = runs.filter((r) => r.x1 - r.x0 >= 30).slice(0, 2);
  const box = picked.length
    ? {
        x: Math.max(0, Math.min(...picked.map((r) => r.x0)) - 24),
        y: reg.y0,
        w:
          Math.min(W - 1, Math.max(...picked.map((r) => r.x1)) + 24) -
          Math.max(0, Math.min(...picked.map((r) => r.x0)) - 24),
        h: reg.y1 - reg.y0,
      }
    : { x: reg.x0, y: reg.y0, w: reg.x1 - reg.x0, h: reg.y1 - reg.y0 };
  return { region: reg, median, thr, blobs: runs.slice(0, 6), picked, box };
}
function cutAndSave(srcPng, box, name) {
  const out = new PNG({ width: box.w, height: box.h });
  for (let y = 0; y < box.h; y++)
    for (let x = 0; x < box.w; x++) {
      const si = ((box.y + y) * srcPng.width + (box.x + x)) * 4,
        di = (y * box.w + x) * 4;
      for (let c = 0; c < 4; c++) out.data[di + c] = srcPng.data[si + c];
    }
  writeFileSync(join(OUT, name), PNG.sync.write(out));
}

// ---------------------------------------------------------------------------
async function main() {
  const want = (s) => ONLY === 'all' || ONLY === s;
  const started = Date.now();

  // 1. The served-state verification (always — the control is invalid without it; the
  // receipt short-circuits the fetch on a same-run re-entry only).
  const verificationPath = join(OUT, 'verification.json');
  let intensity = null;
  if (!existsSync(join(OUT, 'served-manifest.json'))) {
    const manifest = await verifyServed();
    intensity = manifest.lightmaps.intensity;
  } else {
    const manifest = JSON.parse(readFileSync(join(OUT, 'served-manifest.json'), 'utf8'));
    intensity = manifest.lightmaps.intensity;
    log(
      `using the cached served-manifest.json (generation ${manifest.lightmaps.requiredChart.generation.slice(0, 8)}…); delete it to re-verify`,
    );
  }

  // 2. The target.
  if (!want('target') && !want('search') && !want('final')) return log('nothing to do');
  const { crop: targetCrop, grid: targetGrid } = prepareTarget();

  // 3. The search.
  let okFinal = null;
  if (want('search')) {
    writeFileSync(join(OUT, 'scores.jsonl'), ''); // a fresh run's ledger
    const browser = await chromium.launch();
    const cap = new Capture(browser, targetGrid);
    await cap.open();
    try {
      okFinal = await runSearch(cap, targetGrid);
    } finally {
      if (cap.errors.length) writeFileSync(join(OUT, 'errors.log'), cap.errors.join('\n') + '\n');
      await cap.close();
      await browser.close();
    }
    log(
      `search done in ${((Date.now() - started) / 60000).toFixed(1)} min; page errors: ${cap.errors.length}`,
    );
  }

  // 4. The final control shot at the matched pose + the full provenance.
  if (want('final')) {
    const landscape = JSON.parse(readFileSync(join(OUT, 'search-landscape.json'), 'utf8'));
    const best =
      landscape.stageC?.best?.[0] ?? landscape.stageB?.best?.[0] ?? landscape.stageA?.best?.[0];
    if (!best) fail('no matched pose — run SG_SITTING_ONLY=search first');
    const u = best.u,
      yaw = clampYaw(best.yaw),
      pitch = clampPitch(best.pitch),
      zoom = best.zoom ?? Z_STAGE_A;
    log(`final control: u=${u} yaw=${yaw} pitch=${pitch} zoom=${zoom}`);
    const browser = await chromium.launch();
    const cap = new Capture(browser, targetGrid);
    await cap.open();
    const page = await cap.context.newPage();
    page.on('pageerror', (e) => cap.errors.push(`final pageerror: ${e.message}`));
    try {
      await bootRoom(page, u);
      const readback = await dragLookTo(page, { yaw, pitch });
      await page.waitForTimeout(800);
      const state = await readState(page);
      const shotBuf = await page.screenshot({
        clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height },
      });
      const shotPng = PNG.sync.read(shotBuf);
      const s = scoreGrids(shotGrid(shotPng, zoom), targetGrid);
      const weights = decodeWeights(state.scaleA, state.scaleB, intensity);
      const composed = composeFrame(shotPng, zoom);
      writeFileSync(join(OUT, 'matched-frame.png'), PNG.sync.write(composed));

      const mark = findMarkBox(composed);
      const feet = findFeetBox(composed);
      cutAndSave(composed, mark.box, 'crop-mark-reconstruction.png');
      cutAndSave(targetCrop, mark.box, 'crop-mark-target.png');
      cutAndSave(composed, feet.box, 'crop-feet-reconstruction.png');
      cutAndSave(targetCrop, feet.box, 'crop-feet-target.png');

      const pose = {
        railU: u,
        railWorldPosition: railPosition(u),
        nearestStop: ROOM_STOPS[Math.round(u * (N_STOPS - 1))].id,
        lookOffset: readback,
        composedDirectionDeg: { yawDeg: 90 + readback.yaw, pitchDeg: readback.pitch }, // the base aim is due east level everywhere on this rail
        limitsNote:
          'the stop rows bound the drag domain (yaw ±35, pitchUp 41.68, pitchDown 13.32 at H0); mid-segment they blend per rail.ts',
        camera: {
          fovVerticalDeg: 55,
          aspect: VIEWPORT.width / VIEWPORT.height,
          near: 0.5,
          far: 2000,
          note: 'portrait-frame law; the camera object is not reachable through __lmProbe — the projection is derived from the law + the readbacks',
        },
      };
      const provenance = {
        label:
          "RECONSTRUCTION — a programmatic pose match against the owner's screenshot, not the original capture",
        target: TARGET_PATH,
        targetCropRows: JSON.parse(readFileSync(join(OUT, 'bars.json'), 'utf8')).canvasRows,
        servedGeneration: JSON.parse(readFileSync(verificationPath, 'utf8')).servedGeneration,
        base: BASE,
        instant: AT,
        season: 'winter (derived from the instant)',
        url: pageUrl(u),
        match: { zoom, score: s.score, mae: s.mae, gradCorr: s.corr, grid: `${GRID_W}x${GRID_H}` },
        pose,
        blendWeights: weights,
        liveReadback: state,
        tier: TIER,
        dpr: DPR,
        viewportCss: VIEWPORT,
        runnerUps: {
          stageC: (landscape.stageC?.best ?? []).slice(1, 5),
          stageB: (landscape.stageB?.best ?? []).slice(1, 5),
          stageA: (landscape.stageA?.best ?? []).slice(1, 5),
        },
        artifacts: {
          matchedFrame: 'matched-frame.png',
          targetCanvas: 'target-canvas.png',
          crops: [
            'crop-mark-reconstruction.png',
            'crop-mark-target.png',
            'crop-feet-reconstruction.png',
            'crop-feet-target.png',
          ],
          cropDetection: { mark, feet },
        },
        pageErrors: cap.errors,
      };
      writeFileSync(join(OUT, 'provenance.json'), JSON.stringify(provenance, null, 2));
      log(
        `final: score ${s.score.toFixed(4)} (mae ${(s.mae * 255).toFixed(1)}, corr ${s.corr.toFixed(3)}) at u=${u} look=(${readback.yaw?.toFixed(2)}, ${readback.pitch?.toFixed(2)}) zoom=${zoom}`,
      );
      log(
        `weights: ${weights.a ? JSON.stringify({ a: weights.a, b: weights.b, wA: weights.wA, wB: weights.wB }) : JSON.stringify(weights)}`,
      );
    } finally {
      await page.close();
      await cap.close();
      await browser.close();
    }
  }
  log(`all stages done in ${((Date.now() - started) / 60000).toFixed(1)} min → ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
