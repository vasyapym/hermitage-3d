// tools/probes/mg-look-capture.mjs — the mg-1812-look round's capture battery (COMMITTED code,
// authored by the round; RUN only at the round's capture phases — never by CI, no runtime JS,
// no camera-control feature). The room's standing state instrument per the rg-f4 precedent:
// FRESH PAGE per shot, the roomReady/ledger HUD contract, OVERLAY-HIDE, 1280×720 dpr 1
// page-level clip, the committed det instants.
//
// mg-block-turn: frame 7 (the owner's IMG_0086 framing) is an ABSOLUTE pose — the composed
// yaw/pitch the turn's M3 delivers at its full drag-up. It is realized through the app's OWN
// drag law (one synthetic pointer drag, the rail's clampLook/dragDegPerPx against the live
// contract's rest aim) — input synthesis, not a camera-control feature; the six standing
// frames never enter that branch.
//
//   node tools/probes/mg-look-capture.mjs                  # serve dist/ on a fresh port, shoot all
//   MG_LOOK_ROUND=before node ...                          # out dir probes/mg-look-before (default after)
//   MG_LOOK_BASE=http://127.0.0.1:5199 node ...            # shoot an ALREADY-served dev server
//   MG_LOOK_ONLY='^(m0-|m4-)' node ...                     # restrict the battery (partial run)
//
// Frame storage law (the rg-f4 law): frames land ONLY under probes/ (gitignored, local-only);
// a run EVICTS its selected frames' PNGs before shooting and EXITS NONZERO if any failed.

import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const ROUND = (process.env.MG_LOOK_ROUND ?? 'after').trim();
if (!/^[a-z0-9-]+$/.test(ROUND)) {
  console.error(`mg-look-capture: bad MG_LOOK_ROUND name (regex ^[a-z0-9-]+$)`);
  process.exit(2);
}
const OUT = join(ROOT, 'probes', `mg-look-${ROUND}`);
const ONLY = process.env.MG_LOOK_ONLY ? new RegExp(process.env.MG_LOOK_ONLY) : null;

const VIEWPORT = { width: 1280, height: 720 };
const SETTLE_TIMEOUT_MS = 45_000;
// mg-black-tail (2026-11-30): 300 → 1000 — the settle slice law: one margin above
// LOOK_TAIL_LEAD_MS + LOOK_TAIL_MS + the 100 ms headroom; the shot must wait out the slice.
const SETTLE_MARGIN_MS = 1000;
const HIDE_OVERLAYS_CSS =
  '#title, #scrub, #chrome-row, #lang-toggle, #index-open, #index-dialog, #travel-hint, #edge-prompt, #hud, #caption, #caption-title, #load-line, #touch-rail { visibility: hidden !important; }';
const DET_AT = {
  day: '2026-06-22T03:18:00Z',
  dusk: '2026-06-20T21:50:00Z',
  night: '2026-02-17T16:25:00Z',
};

// The battery: (name, route, stop, state). The vault view rides the M2 rest pose (pitchUp 55
// at the lantern) — the committed equivalent of the owner's look-up sighting.
const FRAMES = [
  { name: 'm0-day', route: '1812', stop: 'M0', state: 'day' },
  { name: 'm2-day', route: '1812', stop: 'M2', state: 'day' },
  { name: 'm3-day', route: '1812', stop: 'M3', state: 'day' },
  { name: 'm4-day', route: '1812', stop: 'M4', state: 'day' },
  { name: 'm0-dusk', route: '1812', stop: 'M0', state: 'dusk' },
  { name: 'm0-night', route: '1812', stop: 'M0', state: 'night' },
  // mg-block-turn frame 7 — the owner's IMG_0086 framing (the look-up to the vault and the
  // east springing): M3's stop position, the ABSOLUTE pose { yaw, pitch } = the composed gaze
  // in east-positive degrees from due south / pitch up. The tail's pinned M3 rest yaw 23.88°
  // east + the composed look-up ceiling 23.0° (the new-law full drag-up: the before-law
  // ceiling 25.9° drops 2.9° — named, not compensated). ABSOLUTE on purpose: the M2/M3 base
  // moves with the turn commit, and this frame must reproduce the same view on both sides of
  // it (the fence compares identical framings). Realized per applyPose below.
  {
    name: 'm3-lookup-day',
    route: '1812',
    stop: 'M3',
    state: 'day',
    pose: { yaw: 23.88, pitch: 23 },
  },
];

import { dirname } from 'node:path';

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.ktx2': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function serveDist() {
  const dist = join(ROOT, 'dist');
  return new Promise((resolveServe) => {
    const server = createServer((req, res) => {
      const url = (req.url ?? '/').split('?')[0];
      let path = join(dist, url === '/' ? 'index.html' : url);
      if (!existsSync(path) && !extname(path)) path = join(dist, 'index.html');
      try {
        const body = readFileSyncSafe(path);
        res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404);
        res.end('no');
      }
    });
    server.listen(0, '127.0.0.1', () => resolveServe(server));
  });
}

import { readFileSync } from 'node:fs';

const readFileSyncSafe = (p) => readFileSync(p);

const hudLocator = (page) => page.locator('#hud');

// The ABSOLUTE-pose realization (mg-block-turn). The frame's pose is the composed gaze the
// committed rail must render; the look offset is derived AT SHOOT TIME from the live
// contract's own stop row (position → subject by the rail's yawPitch law, rail.ts) — never
// from a hardcoded base, so the turn commit moves the base and this frame still lands the
// same absolute view. The offset is laid through the app's own drag law (clampLook against
// the stop's look row, dragDegPerPx) as ONE synthetic pointer drag on #scene. The pointer is
// HELD through the ease's settle (LOOK_TAU_MS 100 → the snap inside ~1 s): the release snaps
// lookTarget := the eased look (cancelCanvasLook), so the hold must reach the snap first.
// The readback is #touch-rail's data-look; a miss fails the frame (never a silent drift).
const CONTRACT_BY_ROUTE = { 1812: '/rooms/1812/contract.ts' };

const applyPose = async (page, frame) => {
  const box = await page.locator('#scene').boundingBox();
  if (!box) throw new Error('applyPose: no #scene box');
  const plan = await page.evaluate(
    async ({ contractUrl, stop, pose, viewportH }) => {
      const { clampLook, dragDegPerPx } = await import('/src/camera/look.ts');
      const { contract } = await import(contractUrl);
      const stopRow = contract.rail.stops.find((s) => s.id === stop);
      if (!stopRow) throw new Error(`applyPose: no stop ${stop} in ${contractUrl}'s contract`);
      const [ex, ey, ez] = stopRow.position;
      const [sx, sy, sz] = stopRow.subject;
      const dx = sx - ex;
      const dy = sy - ey;
      const dz = sz - ez;
      // rail.ts's yawPitch law, read in the tail's east-positive degrees: due south is 0
      const eastDeg = 180 - (Math.atan2(dx, -dz) * 180) / Math.PI;
      const basePitchDeg = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
      // look-domain yaw: look.yaw > 0 turns right = west when facing south (rail.ts's sign law)
      const look = clampLook(
        { yaw: eastDeg - pose.yaw, pitch: pose.pitch - basePitchDeg },
        stopRow.look,
      );
      const k = dragDegPerPx(viewportH, 'mouse');
      return { look, dxPx: -look.yaw / k, dyPx: look.pitch / k };
    },
    {
      contractUrl: CONTRACT_BY_ROUTE[frame.route],
      stop: frame.stop,
      pose: frame.pose,
      viewportH: VIEWPORT.height,
    },
  );
  // the anchor sits clear of the drag's own extent (both deltas stay inside the viewport)
  const ax = box.x + 400;
  const ay = box.y + 60;
  await page.mouse.move(ax, ay);
  await page.mouse.down();
  await page.mouse.move(ax + plan.dxPx, ay + plan.dyPx);
  await page.waitForTimeout(2000); // the ease settles onto the target while the pointer is held
  await page.mouse.up();
  await page.waitForTimeout(SETTLE_MARGIN_MS);
  const got = JSON.parse(await page.locator('#touch-rail').getAttribute('data-look'));
  // 0.01° tolerance: the px→deg round-trip through dragDegPerPx is exact to ~1e-3° (sub-pixel
  // at the 55° frame); the readback guards a WRONG pose (a clamp, a moved base), not float noise.
  if (Math.abs(got.yaw - plan.look.yaw) > 0.01 || Math.abs(got.pitch - plan.look.pitch) > 0.01) {
    throw new Error(
      `applyPose: look readback ${JSON.stringify(got)} ≠ plan ${JSON.stringify(plan.look)}`,
    );
  }
};

async function shoot(page, frame, base) {
  const at = DET_AT[frame.state];
  await page.goto(`${base}/#/${frame.route}?at=${at}&det=1&stop=${frame.stop}&hud=1`);
  const hud = hudLocator(page);
  await expectAttr(hud, 'data-room', frame.route === '1812' ? 'military-gallery' : frame.route);
  await expectAttrNot(hud, 'data-ledger-bytes', '0');
  await expectAttr(hud, 'data-hold-ms', '0');
  await page.addStyleTag({ content: HIDE_OVERLAYS_CSS });
  if (frame.pose) await applyPose(page, frame);
  await page.waitForTimeout(SETTLE_MARGIN_MS);
  const box = await page.locator('#scene').boundingBox();
  if (!box || Math.abs(box.x) > 0.5 || Math.abs(box.width - VIEWPORT.width) > 1) {
    throw new Error(`scene box drifted: ${JSON.stringify(box)}`);
  }
  const shot = await page.screenshot({ clip: { x: 0, y: 0, ...VIEWPORT } });
  return { shot, hudData: await hudData(page) };
}

// The HUD is aria-hidden chrome (the golden rig reads its attributes, never its visibility):
// poll attributes with an expect-style retry, no visible wait.
const expectAttr = async (locator, name, value) => {
  await expect
    .poll(async () => locator.getAttribute(name), { timeout: SETTLE_TIMEOUT_MS })
    .toBe(value);
};
const expectAttrNot = async (locator, name, value) => {
  await expect
    .poll(async () => locator.getAttribute(name), { timeout: SETTLE_TIMEOUT_MS })
    .not.toBe(value);
};
const hudData = async (page) => {
  const hud = hudLocator(page);
  const picks = ['data-draws', 'data-tris', 'data-tier', 'data-ledger-bytes'];
  const out = {};
  for (const p of picks) out[p] = await hud.getAttribute(p);
  return out;
};

const main = async () => {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const server = process.env.MG_LOOK_BASE ? null : await serveDist();
  const base = process.env.MG_LOOK_BASE ?? `http://127.0.0.1:${server.address().port}`;
  console.log(`mg-look-capture: base ${base}, out ${OUT}`);
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
  });
  const errors = [];
  let failed = 0;
  const rows = [];
  for (const frame of FRAMES) {
    if (ONLY && !ONLY.test(frame.name)) continue;
    // FRESH PAGE per shot (transport trap 4 — a same-base goto is a fragment nav: the app's
    // hashchange path re-parses but never re-seeds a room's rail; the seed rides applySwap).
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(`${frame.name} pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`${frame.name} console: ${msg.text()}`);
    });
    try {
      const { shot, hudData: data } = await shoot(page, frame, base);
      await writeFile(join(OUT, `${frame.name}.png`), shot);
      rows.push(`${frame.name} ok ${JSON.stringify(data)}`);
      console.log(`  ${frame.name} ok ${JSON.stringify(data)}`);
    } catch (err) {
      failed += 1;
      rows.push(`${frame.name} FAILED: ${err.message}`);
      console.error(`  ${frame.name} FAILED: ${err.message}`);
    }
    await page.close();
  }
  await writeFile(join(OUT, 'reads.md'), `${rows.join('\n')}\n`);
  await browser.close();
  if (server) server.close();
  if (errors.length > 0) console.error(`console/page errors:\n${errors.join('\n')}`);
  if (failed > 0) process.exit(1);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
