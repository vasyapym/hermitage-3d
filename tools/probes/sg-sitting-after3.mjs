// tools/probes/sg-sitting-after3.mjs — the sg-sitting round's AFTER-publication
// capture (head same-light-return). The banked control grammar of
// tools/probes/sg-sitting-capture.mjs (deterministic pose boot, the app's own drag
// law, the live blend-weight readback) is REUSED VERBATIM — the harness functions
// are copied, not imported, because that probe runs its full main() at import (its
// own reproducibility is the banked control's; the round's dispositions record it).
// This driver does NOT search: the owner's pose is BANKED (the control capture's
// matched reconstruction — H0, look +34.9/+12.0, zoom 1.0925, 414×753 @ DPR 2,
// day 0.80437 / dusk 0.19563) and the after-captures re-run it EXACTLY on the local
// build with the new export installed, plus the ruled extras: the OPPOSITE look and
// the small pan through the suspect edge (the bays 0–2 near columns the envelope
// admitted), and the receiver-evidence crops cut mechanically by the matched
// geometry.
//
//   node tools/probes/sg-sitting-after3.mjs                # all frames + crops
//   SG_AFTER_ONLY=matched|opposite|pan|crops node ...      # one stage
//   SG_AFTER_BASE=http://127.0.0.1:5199 node ...           # the local build
//   SG_AFTER_OUT=probes/sg-sitting-after3 node ...         # the artifact dir
//
// Local-only artifacts under probes/sg-sitting-after3/ (the root probes/ rule).

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const OUT = resolve(ROOT, process.env.SG_AFTER_OUT ?? 'probes/sg-sitting-after3');
const BASE = (process.env.SG_AFTER_BASE ?? 'http://127.0.0.1:5199').replace(/\/$/, '');
const ONLY = (process.env.SG_AFTER_ONLY ?? 'all').trim();

// The banked control pose (the control capture's provenance.json, verbatim):
// rail u = 0 (H0, x 93.5), look offset +34.9°/+12.0° (the app's clamp, sub-pixel),
// presentation zoom 1.0925, viewport 414×753 @ DPR 2, tier T0.
const POSE = {
  u: 0,
  yaw: 34.9,
  pitch: 12.0,
  zoom: 1.0925,
  viewport: { width: 414, height: 753 },
  dpr: 2,
  tier: 't0',
};
const OPPOSITE = { u: 0, yaw: -34.9, pitch: 12.0, zoom: 1.0925 };
// The small pan through the suspect edge: the rail's first segment, H0 → mid-H0/H1,
// at the matched look — the bays 0–2 shafts the envelope admitted ride the frame's
// left half; the pan walks them at reading distance.
const PAN = [
  { u: 0, label: 'pan-0-h0' },
  { u: 0.02, label: 'pan-1-into' },
  { u: 0.04, label: 'pan-2-suspect' },
];

// The round instant: the control's in-scene 14:36 6 января 2027 (Moscow +3).
const AT = '2027-01-06T11:36:00Z';
const READY_TIMEOUT_MS = 120_000;
const POST_READY_MS = 1500;
const DRAG_HOLD_MS = 1700;
const DRAG_RELEASE_MS = 600;
const DRAG_TOL_DEG = 0.02;

mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log('[sg-sitting-after3]', ...a);

// ---------------------------------------------------------------------------
// The rail position sampler — the banked port (validated against the stops).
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
  const a3 = lerp3(p2, p3, (s - t2) / (t3 - t1));
  const b1 = lerp3(a1, a2, s / t2);
  const b2 = lerp3(a2, a3, (s - t1) / (t2 - t1));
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
  if (dist3(got, ROOM_STOPS[i].position) > 1e-9) throw Error(`rail port drift at stop ${i}`);
}

// ---------------------------------------------------------------------------
const VIEWPORT = POSE.viewport;
const DPR = POSE.dpr;
const HIDE_CSS =
  '#hud, #load-line, #caption, #caption-title, #scene-recovery, #travel-hint, #edge-prompt { visibility: hidden !important; }';
const fmtU = (u) => (Number.isInteger(u) ? String(u) : Number(u.toFixed(6)).toString());
const pageUrl = (u) =>
  `${BASE}/#/throne?at=${AT}&det=1&cam=${fmtU(u)}&q=${POSE.tier}&hud=1&lmprobe=1&sqdebug=1`;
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
async function bootRoom(page, u) {
  await page.goto(pageUrl(u), { waitUntil: 'commit' });
  const hud = page.locator('#hud');
  await expectPoll(page, hud, 'data-room', (v) => v === 'st-george');
  await expectPoll(page, hud, 'data-ledger-bytes', (v) => v !== '0');
  await expectPoll(page, hud, 'data-hold-ms', (v) => Number(v) === 0);
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: HIDE_CSS });
  await page.waitForTimeout(POST_READY_MS);
  const rail = page.locator('#touch-rail');
  await expectPoll(page, rail, 'data-u', (v) => Math.abs(Number(v) - u) < 1e-3);
  await expectPoll(page, rail, 'data-moving', (v) => v === 'false');
  await page.waitForTimeout(300);
}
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
    const dyaw = plan.yaw - cur.yaw;
    const dpitch = plan.pitch - cur.pitch;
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
      for (const m of list) if (m?.isMeshStandardMaterial && !mats.includes(m)) mats.push(m);
    });
    const room = mats.filter(
      (m) => m.lightMap !== null && m.lightMap !== undefined && m.lightMapIntensity > 1,
    );
    const first = room[0] ?? null;
    let scaleB = null;
    let scaleA = null;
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
    out.drawCalls = renderer.info.render.calls;
    out.triangles = renderer.info.render.triangles;
    return out;
  });
}
const decodeWeights = (scaleA, scaleB, intensity) => {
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
    return { eff, scaleA, scaleB, note: 'no (a, b=null) solution' };
  }
  for (const s of states)
    for (const t of states) {
      if (s === t) continue;
      const wA = scaleA / eff[s];
      const wB = scaleB / eff[t];
      if (wA >= wB && Math.abs(wA + wB - 1) < 2e-3)
        return { eff, a: s, b: t, wA, wB, residual: Math.abs(wA + wB - 1) };
    }
  return { eff, scaleA, scaleB, note: 'no (a, b) pair solves scaleA/eff(a) + scaleB/eff(b) = 1' };
};
// The composed reconstruction frame: the shot's visible window at the banked zoom
// resampled to the control's canvas size (828×1506 device px) — the control grammar.
function composeFrame(shotPng, zoom) {
  const regionW = Math.min(shotPng.width, 828 / zoom);
  const regionH = Math.min(shotPng.height, 1506 / zoom);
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
// The control's mechanical crops: the upper mark = the darkest 64-window in the
// upper-right region; the two feet = the widest bright-column runs in the bottom band.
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
  const WIN = 64;
  const STEP = 4;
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
// The receiver evidence: a still-exposed shadow shoulder and its adjacent quiet
// receiver — the darkest window (the shoulder) and the window one step right in the
// LEFT-middle band (the near-column region this pose reads), both mechanical.
function shoulderBox(frame) {
  const W = frame.width;
  const lum = (x, y) => {
    const i = (y * W + x) * 4;
    return 0.2126 * frame.data[i] + 0.7152 * frame.data[i + 1] + 0.0722 * frame.data[i + 2];
  };
  const reg = {
    x0: Math.round(828 * 0.02),
    y0: Math.round(1506 * 0.3),
    x1: Math.round(828 * 0.42),
    y1: Math.round(1506 * 0.72),
  };
  const WIN = 96;
  const STEP = 8;
  let best = null;
  for (let y = reg.y0; y < reg.y1 - WIN; y += STEP)
    for (let x = reg.x0; x < reg.x1 - WIN; x += STEP) {
      let s = 0;
      for (let dy = 0; dy < WIN; dy += 4)
        for (let dx = 0; dx < WIN; dx += 4) s += lum(x + dx, y + dy);
      const mean = s / 576;
      if (!best || mean < best.mean) best = { mean, x, y };
    }
  const neighbor = { x: Math.min(reg.x1 - WIN, best.x + WIN), y: best.y };
  const meanAt = (o) => {
    let s = 0;
    for (let dy = 0; dy < WIN; dy += 4)
      for (let dx = 0; dx < WIN; dx += 4) s += lum(o.x + dx, o.y + dy);
    return s / 576;
  };
  return {
    region: reg,
    win: WIN,
    shoulder: { ...best, box: { x: best.x, y: best.y, w: WIN, h: WIN } },
    receiver: {
      ...neighbor,
      mean: meanAt(neighbor),
      box: { x: neighbor.x, y: neighbor.y, w: WIN, h: WIN },
    },
  };
}
function cutAndSave(srcPng, box, name) {
  const out = new PNG({ width: box.w, height: box.h });
  for (let y = 0; y < box.h; y++)
    for (let x = 0; x < box.w; x++) {
      const si = ((box.y + y) * srcPng.width + (box.x + x)) * 4;
      const di = (y * box.w + x) * 4;
      for (let c = 0; c < 4; c++) out.data[di + c] = srcPng.data[si + c];
    }
  writeFileSync(join(OUT, name), PNG.sync.write(out));
}

// ---------------------------------------------------------------------------
const want = (s) => ONLY === 'all' || ONLY === s;
const errors = [];
let context = null;
async function withPage(u, fn) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror @u=${u}: ${e.message}`));
  try {
    await bootRoom(page, u);
    return await fn(page);
  } finally {
    await page.close();
  }
}
async function shoot(page, pose, name) {
  const readback = await dragLookTo(page, { yaw: pose.yaw, pitch: pose.pitch });
  await page.waitForTimeout(800);
  const state = await readState(page);
  const buf = await page.screenshot({
    clip: { x: 0, y: 0, width: VIEWPORT.width, height: VIEWPORT.height },
  });
  const png = PNG.sync.read(buf);
  writeFileSync(join(OUT, `${name}-raw.png`), buf);
  const composed = composeFrame(png, pose.zoom);
  writeFileSync(join(OUT, `${name}.png`), PNG.sync.write(composed));
  appendFileSync(join(OUT, 'frames.jsonl'), `${JSON.stringify({ name, pose, readback, state })}\n`);
  return { readback, state, composed };
}

const intensity = (() => {
  const m = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
  return m.lightmaps.intensity;
})();

const started = Date.now();
log('base', BASE, '→', OUT);
const browser = await chromium.launch();
context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: DPR });
try {
  let matched = null;
  if (want('matched')) {
    matched = await withPage(POSE.u, (page) => shoot(page, POSE, 'matched'));
    log('matched frame at the banked pose; readback', JSON.stringify(matched.readback));
  }
  if (want('opposite')) {
    await withPage(OPPOSITE.u, (page) => shoot(page, OPPOSITE, 'opposite'));
    log('opposite look frame');
  }
  if (want('pan')) {
    for (const step of PAN) await withPage(step.u, (page) => shoot(page, POSE, step.label));
    log('pan frames', PAN.map((p) => p.label).join(', '));
  }
  if (want('crops')) {
    if (!matched) {
      matched = {
        composed: PNG.sync.read(readFileSync(join(OUT, 'matched.png'))),
        state: JSON.parse(
          readFileSync(join(OUT, 'frames.jsonl'), 'utf8').split('\n').filter(Boolean)[0],
        ).state,
      };
    }
    const mark = findMarkBox(matched.composed);
    const feet = findFeetBox(matched.composed);
    const sr = shoulderBox(matched.composed);
    cutAndSave(matched.composed, mark.box, 'crop-mark-after.png');
    cutAndSave(matched.composed, feet.box, 'crop-feet-after.png');
    cutAndSave(matched.composed, sr.shoulder.box, 'crop-shadow-shoulder.png');
    cutAndSave(matched.composed, sr.receiver.box, 'crop-quiet-receiver.png');
    log(
      'crops cut:',
      JSON.stringify({
        mark: mark.box,
        feet: feet.box,
        shoulder: sr.shoulder.box,
        receiver: sr.receiver.box,
      }),
    );
    const weights = decodeWeights(matched.state.scaleA, matched.state.scaleB, intensity);
    const served = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
    writeFileSync(
      join(OUT, 'provenance.json'),
      `${JSON.stringify(
        {
          label:
            'AFTER-PUBLICATION capture — the banked control pose re-run exactly on the local build with the +1,411-face export installed',
          base: BASE,
          servedGeneration: served.lightmaps.requiredChart.generation,
          servedGlb: served.files.find((f) => f.kind === 'glb'),
          bankedPose: POSE,
          oppositeLook: OPPOSITE,
          pan: PAN,
          matchedReadback: matched.readback,
          blendWeights: weights,
          liveReadback: matched.state,
          crops: {
            mark: 'crop-mark-after.png',
            feet: 'crop-feet-after.png',
            shoulder: 'crop-shadow-shoulder.png',
            receiver: 'crop-quiet-receiver.png',
            shoulderDetection: sr.shoulder,
            receiverDetection: sr.receiver,
            recipes:
              "the control probe's findMarkBox/findFeetBox + the shoulder/receiver darkest-window pair, all mechanical",
          },
          frames: ['matched.png', 'opposite.png', ...PAN.map((p) => `${p.label}.png`)],
          pageErrors: errors,
        },
        null,
        2,
      )}\n`,
    );
  }
  log(`done in ${((Date.now() - started) / 60000).toFixed(1)} min; page errors: ${errors.length}`);
  if (errors.length) writeFileSync(join(OUT, 'errors.log'), `${errors.join('\n')}\n`);
} finally {
  await context.close();
  await browser.close();
}
