/*
 * 111-lm-fix M3 — the st-george lightmap publication gate.
 *
 * Runs the lm-probe's machinery on the three PUBLISHED ktx2 files after encode and
 * before the manifest: the SHA256 preflight (committed vs staged, the probe's own
 * assertMatchingHashes), the per-state per-opponent P99 amplified relative linear
 * chroma MAE over the walls+ceiling+column-shafts mask set (buildClassMask's direct
 * layout→law join) and the three files' byte sum — against
 * tools/st-george/lm-gate-baseline.json.
 *
 * Modes:
 *  - the baseline file ABSENT  -> CALIBRATION: compute, print, WRITE the candidate
 *    baseline (schema below), do NOT block. The chain freezes it as an explicit step;
 *    a passing run never rewrites it.
 *  - the baseline file PRESENT -> gate: refuse (exit 1, the numbers printed) when
 *    E[state,opponent] > E_limit = E_fixed + max(0.10 × E_fixed, 0.005) (the chroma
 *    is a RATIO — the 0.5-percentage-point floor converts to 0.005 per T3) or when
 *    bytes > B_limit = min(480000, ceil(1.02 × B_fixed_total)).
 *
 * Usage: node tools/st-george/lm-gate.mjs [--stage <dir>] [--baseline <path>]
 *   --stage  the bake stage root (bake-<state>/... under it); default the sibling
 *            worktree's zimny-asset-stage path, mirroring the probe's default.
 * Exit 0 = publication may proceed (calibration or gate pass); 1 = refuse.
 */

import { readFileSync } from 'node:fs';
import Module from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { sgLmRows } from '../common.mjs';
import { charge, hasChart, live, reportChart, stage, staged } from './chart-lock.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_STAGE = stage;
const BASELINE = join(ROOT, 'tools/st-george/lm-gate-baseline.json');
const GAIN = 2; // the sitting's dial (lightmap-look.ts) — recorded in the baseline

const { assertMatchingHashes, buildClassMask, measure } = await import(
  new URL('./lm-probe.mjs', import.meta.url)
);
// The probe does not export its Basis loader/decoder and is read-only for this
// lane — the two functions below are its own loadBasis/decodeKtx2 bodies, kept
// call-shape-identical so a future export can replace them without edits here.
async function loadBasis() {
  const filename = join(ROOT, 'public/basis/basis_transcoder.cjs');
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(dirname(filename));
  mod._compile(readFileSync(join(ROOT, 'public/basis/basis_transcoder.js'), 'utf8'), filename);
  if (typeof mod.exports !== 'function') throw new Error('Basis factory not exported');
  const wasm = readFileSync(join(ROOT, 'public/basis/basis_transcoder.wasm'));
  let done, fail;
  const ready = new Promise((ok, no) => {
    done = ok;
    fail = no;
  });
  const config = {
    wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
    onRuntimeInitialized: () => done(config),
    onAbort: (why) => fail(new Error(`Basis aborted: ${why}`)),
  };
  const timer = setTimeout(() => fail(new Error('Basis init timed out after 30s')), 30000);
  try {
    const result = mod.exports(config);
    if (result && typeof result.then === 'function') result.then((m) => done(m ?? config), fail);
    const basis = await ready;
    basis.initializeBasis();
    return basis;
  } finally {
    clearTimeout(timer);
  }
}
function decodeKtx2(basis, bytes) {
  const file = new basis.KTX2File(new Uint8Array(bytes));
  try {
    if (!file.isValid()) throw new Error('invalid/unsupported KTX2');
    const width = file.getWidth(),
      height = file.getHeight();
    if (!file.startTranscoding()) throw new Error('startTranscoding failed');
    const format = 13; // cTFRGBA32, the probe's own decode format
    const size = file.getImageTranscodedSizeInBytes(0, 0, 0, format);
    if (size !== width * height * 4) throw new Error(`unexpected RGBA32 size ${size}`);
    const rgba = new Uint8Array(size);
    const status = file.transcodeImage(rgba, 0, 0, 0, format, 0, -1, -1);
    if (!(status === 1 || status === true)) throw new Error(`transcodeImage failed: ${status}`);
    return { width, height, rgba };
  } finally {
    try {
      file.close();
    } finally {
      file.delete();
    }
  }
}

const DEFINITIONS =
  'E[state,opponent] = per-state P99 amplified relative linear chroma MAE over the ' +
  'walls+ceiling+column-shafts classes (buildClassMask direct join; layout y maps ' +
  'directly to PNG rows), units = ratio (the probe measure() amplifiedRelativeLinear' +
  'ChromaMAE, stored-linear denominator). B = the byte sum of the three published lm files. ' +
  'Gain = 2 (the sitting dial) in the multiplier. E_limit = E_fixed + max(0.10*E_fixed, 0.005); ' +
  'B_limit = min(480000, ceil(1.02*B_fixed_total)).';

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--staged-chart') {
  reportChart(staged);
  process.exit(0);
}
let stageRoot = DEFAULT_STAGE;
let baselinePath = BASELINE;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--stage' && i + 1 < args.length) stageRoot = resolve(args[++i]);
  else if (args[i] === '--baseline' && i + 1 < args.length) baselinePath = resolve(args[++i]);
  else {
    console.error(`lm-gate: unknown/incomplete argument ${args[i]}`);
    process.exit(2);
  }
}

const manifest = JSON.parse(
  readFileSync(join(ROOT, 'public/assets/st-george/manifest.json'), 'utf8'),
);
if (hasChart(manifest.lightmaps)) {
  reportChart(live, stageRoot);
  process.exit(0);
}
const delivered = charge(sgLmRows(live));
const intensity = manifest.lightmaps.intensity;
const law = JSON.parse(readFileSync(join(ROOT, 'tools/st-george/law.json'), 'utf8'));
const STATES = [
  ['day', 'day'],
  ['dusk', 'dusk'],
  ['nightChandeliers', 'night'],
];
const basis = await loadBasis();
const metrics = {};
const hashes = {};
let bytesTotal = 0;
for (const [state, fileState] of STATES) {
  const committedPath = join(ROOT, 'public/assets/st-george/lm', `${fileState}.ktx2`);
  const stagedPath = join(stageRoot, `bake-${fileState}`, 'lm', `${fileState}.ktx2`);
  const pngPath = join(stageRoot, `bake-${fileState}`, 'lm', `${fileState}.png`);
  const committed = readFileSync(committedPath);
  const staged = readFileSync(stagedPath);
  const hash = assertMatchingHashes(committed, staged, state);
  hashes[state] = hash;
  bytesTotal += committed.length;
  const decoded = decodeKtx2(basis, staged);
  const png = PNG.sync.read(readFileSync(pngPath));
  if (decoded.width !== png.width || decoded.height !== png.height) {
    throw new Error(`${state}: PNG/KTX dimensions differ`);
  }
  const layout = JSON.parse(readFileSync(join(stageRoot, `bake-layout.${state}.json`), 'utf8'));
  const { mask, targetIndices } = buildClassMask(layout, law, png.width, png.height);
  if (targetIndices.length === 0) throw new Error(`${state}: the plain-class mask set is empty`);
  const targets = new Set(targetIndices);
  const wp = intensity[state];
  const run = measure(png.data, decoded.rgba, png.width, png.height, wp * GAIN, (p) =>
    targets.has(mask[p]),
  );
  const chroma = run.blocks.amplifiedRelativeLinearChromaMAE;
  metrics[state] = {
    RG_P99: chroma.RG.P99,
    BG_P99: chroma.BG.P99,
    whitePoint: wp,
    nonEmpty: run.stageCodes.count,
  };
  console.error(
    `${state}: RG_P99=${chroma.RG.P99.toPrecision(5)} BG_P99=${chroma.BG.P99.toPrecision(5)} ` +
      `wp=${wp} gain=${GAIN} sha=${hash.slice(0, 12)} (${committed.length} B)`,
  );
}
console.error(
  `atlas ${bytesTotal} B; delivered light ${delivered.bytes} B (cap ${delivered.hard})`,
);
if (delivered.bytes > delivered.frozen) throw Error('delivered light exceeds stamp');

let baseline = null;
try {
  baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
} catch {
  baseline = null; // absent -> calibration
}
if (baseline === null) {
  if (baselinePath === BASELINE || delivered.bytes !== bytesTotal)
    throw Error('historical baseline unavailable; refusing calibration');
  const candidate = {
    schema: 1,
    definitions: DEFINITIONS,
    perState: Object.fromEntries(
      Object.entries(metrics).map(([s, m]) => [s, { RG_P99: m.RG_P99, BG_P99: m.BG_P99 }]),
    ),
    lmBytesTotal: bytesTotal,
    sourceHashes: hashes,
    wpSource: 'public/assets/st-george/manifest.json lightmaps.intensity',
    gain: GAIN,
  };
  const { writeFileSync } = await import('node:fs');
  writeFileSync(baselinePath, `${JSON.stringify(candidate, null, 2)}\n`, 'utf8');
  console.error(
    `lm-gate: CALIBRATION — candidate baseline written to ${baselinePath}; NOT a gate pass. ` +
      'Freeze it by an explicit commit before the gate goes live.',
  );
  process.exit(0);
}
let failed = false;
for (const [state, m] of Object.entries(metrics)) {
  for (const opponent of ['RG', 'BG']) {
    const fixed = baseline.perState[state]?.[`${opponent}_P99`];
    if (!Number.isFinite(fixed)) {
      console.error(`lm-gate: REFUSE — the baseline lacks a finite ${state}/${opponent}_P99`);
      failed = true;
      continue;
    }
    const limit = fixed + Math.max(0.1 * fixed, 0.005);
    const actual = m[`${opponent}_P99`];
    const over = !(Number.isFinite(actual) && actual <= limit);
    failed = failed || over;
    console.error(
      `lm-gate: ${state}/${opponent} P99 ${actual.toPrecision(5)} vs limit ${limit.toPrecision(5)}` +
        ` (fixed ${fixed.toPrecision(5)}) — ${over ? 'REFUSE' : 'ok'}`,
    );
  }
}
const bFixed = baseline.lmBytesTotal;
const bLimit =
  delivered.bytes === bytesTotal
    ? Math.min(delivered.hard, Math.ceil(1.02 * bFixed))
    : delivered.frozen;
bytesTotal = delivered.bytes;
const bytesOver = !Number.isFinite(bLimit) || bytesTotal > bLimit;
failed = failed || bytesOver;
console.error(
  `lm-gate: bytes ${bytesTotal} vs limit ${bLimit} (fixed ${bFixed}) — ${bytesOver ? 'REFUSE' : 'ok'}`,
);
if (failed) {
  console.error('lm-gate: REFUSED — fix the lightmaps or re-run calibration after a re-cut');
  process.exit(1);
}
console.error('lm-gate: PASS — publication may proceed');
