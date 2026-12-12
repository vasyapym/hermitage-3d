import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import Module from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { sgLmRows } from '../common.mjs';
import { charge, hasChart, live, reportChart, staged } from './chart-lock.mjs';
import { cleanupInstalledInputs, installedInputs } from './wall-plate-input.mjs';
import { centreAudit, scoreRungs } from './wall-plate-score.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DEFAULT_STAGE = join(ROOT, 'node_modules/.cache/zimny-asset-stage/st-george'); // the repository cache path (was a machine-specific absolute)
const STATES = [
  ['day', 'day', 37.57],
  ['dusk', 'dusk', 8.24],
  ['nightChandeliers', 'night', 2.48],
];
const PERCENTILES = [
  ['P1', 0.01],
  ['P10', 0.1],
  ['P50', 0.5],
  ['P90', 0.9],
  ['P99', 0.99],
  ['P99.5', 0.995],
  ['P99.9', 0.999],
];
export const linear = (code) => {
  const v = code / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const encode = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const LUT = Float64Array.from({ length: 256 }, (_, i) => linear(i));
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const requireValue = (condition, message) => {
  if (!condition) throw new Error(message);
};
/** Head 134: the KTX2 container's own header checks, factored from the CLI preflight for
 * reuse on the committed inputs (the scorer's decode path). */
export function assertKtx2Header(bytes, name = 'ktx2') {
  const magic = 'ab4b5458203230bb0d0a1a0a';
  requireValue(
    bytes.length >= 80 && bytes.subarray(0, 12).toString('hex') === magic,
    `${name}: invalid KTX2 header`,
  );
  requireValue(
    bytes.readUInt32LE(20) === 2048 &&
      bytes.readUInt32LE(24) === 2048 &&
      bytes.readUInt32LE(40) === 1 &&
      bytes.readUInt32LE(44) === 1,
    `${name}: expected 2048x2048, one mip, BasisLZ`,
  );
}
export function assertMatchingHashes(committed, staged, name = 'KTX2') {
  const a = sha(committed),
    b = sha(staged);
  requireValue(
    a === b,
    `${name}: stage/committed SHA256 mismatch: committed=${a}, stage=${b}; refusing diff`,
  );
  return a;
}
function histogram(hist) {
  const n = hist.reduce((a, b) => a + b, 0);
  if (!n)
    return { count: 0, percentiles: null, max: null, fractionUnder32: null, fractionUnder64: null };
  const at = (p) => {
    let sum = 0;
    const rank = Math.max(1, Math.ceil(p * n));
    for (let i = 0; i < 256; i++) {
      sum += hist[i];
      if (sum >= rank) return i;
    }
  };
  return {
    count: n,
    percentiles: Object.fromEntries(PERCENTILES.map(([k, p]) => [k, at(p)])),
    max: at(1),
    fractionUnder32: hist.slice(0, 32).reduce((a, b) => a + b, 0) / n,
    fractionUnder64: hist.slice(0, 64).reduce((a, b) => a + b, 0) / n,
  };
}
function distribution(values) {
  values.sort((a, b) => a - b);
  const at = (p) => (values.length ? values[Math.max(0, Math.ceil(p * values.length) - 1)] : null);
  return { count: values.length, P50: at(0.5), P99: at(0.99) };
}
function tagCheck(hist) {
  const full = histogram(hist);
  if (!full.count) return { assessment: 'no non-empty texels' };
  const cutoff = full.percentiles.P50,
    dark = hist.slice();
  for (let i = cutoff + 1; i < 256; i++) dark[i] = 0;
  const median = histogram(dark).percentiles.P50,
    peak = full.max;
  const predictions = { linear: peak / 30, sRGB: encode(linear(peak) / 30) };
  const distance = Object.fromEntries(
    Object.entries(predictions).map(([k, v]) => [k, Math.abs(median - v)]),
  );
  return {
    assessment: 'underdetermined from PNG codes alone',
    heuristicReadsAs:
      distance.sRGB === distance.linear
        ? 'tie'
        : distance.sRGB < distance.linear
          ? 'sRGB-encoded'
          : 'linear',
    darkDefinition:
      'non-empty texels whose max RGB code is <= the full non-empty P50 (ties included)',
    fullP50Code: cutoff,
    darkP50Code: median,
    peakCode: peak,
    oneThirtiethPeakCode: predictions,
    caveat:
      'Nearest prediction is conditional on dark P50 representing 1/30 of peak radiance; the histogram cannot establish that premise.',
    inputs: 'PNG only; no EXR or bake-summary peak used',
  };
}
export function measure(stage, decoded, width, height, multiplier, include = () => true) {
  requireValue(
    Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0,
    'invalid dimensions',
  );
  requireValue(
    stage.length === width * height * 4 && decoded.length === stage.length,
    'RGBA dimensions/length mismatch',
  );
  requireValue(Number.isFinite(multiplier) && multiplier > 0, 'invalid wpgain');
  const hs = new Uint32Array(256),
    hd = new Uint32Array(256);
  const eligible = (p) =>
    include(p) &&
    stage[p * 4 + 3] > 0 &&
    Math.max(stage[p * 4], stage[p * 4 + 1], stage[p * 4 + 2]) > 0;
  for (let p = 0; p < width * height; p++)
    if (eligible(p)) {
      const i = p * 4;
      hs[Math.max(stage[i], stage[i + 1], stage[i + 2])]++;
      hd[Math.max(decoded[i], decoded[i + 1], decoded[i + 2])]++;
    }
  const code = [[], [], []],
    chroma = [[], []];
  for (let y = 0; y < height; y += 4)
    for (let x = 0; x < width; x += 4) {
      const error = [0, 0, 0];
      let n = 0,
        meanSum = 0,
        rg = 0,
        bg = 0;
      for (let yy = y; yy < Math.min(height, y + 4); yy++)
        for (let xx = x; xx < Math.min(width, x + 4); xx++) {
          const p = yy * width + xx;
          if (!eligible(p)) continue;
          const i = p * 4;
          n++;
          for (let c = 0; c < 3; c++) error[c] += Math.abs(decoded[i + c] - stage[i + c]);
          const r = LUT[stage[i]],
            g = LUT[stage[i + 1]],
            b = LUT[stage[i + 2]];
          const dr = LUT[decoded[i]] - r,
            dg = LUT[decoded[i + 1]] - g,
            db = LUT[decoded[i + 2]] - b;
          meanSum += (r + g + b) / 3;
          rg += Math.abs(dr - dg);
          bg += Math.abs(db - dg);
        }
      if (n) {
        for (let c = 0; c < 3; c++) code[c].push(error[c] / n);
        chroma[0].push((multiplier * rg) / meanSum);
        chroma[1].push((multiplier * bg) / meanSum);
      }
    }
  let quads = 0,
    constant = 0,
    occupiedQuads = 0,
    occupiedConstant = 0;
  for (let y = 0; y + 1 < height; y += 2)
    for (let x = 0; x + 1 < width; x += 2) {
      const ps = [y * width + x, y * width + x + 1, (y + 1) * width + x, (y + 1) * width + x + 1];
      if (!ps.every(include)) continue;
      quads++;
      const same = ps.every((p) =>
        [0, 1, 2, 3].every((c) => stage[p * 4 + c] === stage[ps[0] * 4 + c]),
      );
      if (same) constant++;
      if (ps.every(eligible)) {
        occupiedQuads++;
        if (same) occupiedConstant++;
      }
    }
  return {
    stageCodes: histogram(hs),
    decodedCodes: histogram(hd),
    blocks: {
      meanAbsoluteCodeError: Object.fromEntries(
        ['R', 'G', 'B'].map((c, i) => [c, distribution(code[i])]),
      ),
      amplifiedRelativeLinearChromaMAE: {
        RG: distribution(chroma[0]),
        BG: distribution(chroma[1]),
      },
    },
    shell: {
      quads,
      constant,
      fraction: quads ? constant / quads : null,
      occupiedQuads,
      occupiedConstant,
      occupiedFraction: occupiedQuads ? occupiedConstant / occupiedQuads : null,
    },
    tag: tagCheck(hs),
  };
}
export function buildClassMask(layout, law, width, height) {
  requireValue(
    Number.isFinite(layout.canvasM) &&
      layout.canvasM > 0 &&
      layout.patches &&
      typeof layout.patches === 'object',
    'invalid bake-layout',
  );
  requireValue(Array.isArray(law.classes), 'law.classes must be an array');
  const faces = new Map(),
    names = new Map();
  for (const cls of law.classes) {
    requireValue(typeof cls.id === 'string' && Array.isArray(cls.instances), 'invalid law class');
    names.set(cls.id, typeof cls.name === 'string' ? cls.name : cls.id);
    for (const instance of cls.instances)
      for (const face of instance.faces ?? []) {
        requireValue(typeof face.id === 'string', 'law face has no id');
        requireValue(
          !faces.has(face.id) || faces.get(face.id) === cls.id,
          `ambiguous law face ${face.id}`,
        );
        faces.set(face.id, cls.id);
      }
  }
  const ids = [],
    index = new Map(),
    mask = new Int32Array(width * height);
  mask.fill(-1);
  for (const [faceId, rect] of Object.entries(layout.patches)) {
    requireValue(faces.has(faceId), `layout face absent from law: ${faceId}`);
    const id = faces.get(faceId);
    if (!index.has(id)) {
      index.set(id, ids.length);
      ids.push(id);
    }
    const owner = index.get(id),
      { x, y, w, h } = rect,
      m = layout.canvasM;
    requireValue(
      [x, y, w, h].every(Number.isFinite) &&
        w > 0 &&
        h > 0 &&
        x >= 0 &&
        y >= 0 &&
        x + w <= m + 1e-6 &&
        y + h <= m + 1e-6,
      `invalid rect ${faceId}`,
    );
    const x0 = Math.max(0, Math.ceil((x / m) * width - 0.5)),
      x1 = Math.min(width, Math.ceil(((x + w) / m) * width - 0.5));
    // Orientation RESOLVED at integration: the exporter writes v = 1 - (y_m + t*h_m)/canvasM (st-george.py:26),
    // so layout y is already top-down metres and row = y/m * height — direct mapping, no flip.
    const y0 = Math.max(0, Math.ceil((y / m) * height - 0.5)),
      y1 = Math.min(height, Math.ceil(((y + h) / m) * height - 0.5));
    for (let yy = y0; yy < y1; yy++)
      for (let xx = x0; xx < x1; xx++) {
        const p = yy * width + xx;
        requireValue(
          mask[p] === -1 || mask[p] === owner,
          `different-class layout overlap at ${xx},${yy}`,
        );
        mask[p] = owner;
      }
  }
  const targetPattern = /^(walls?|ceilings?|column-shafts?)$/;
  const normalize = (s) => s.toLowerCase().replace(/[ _]+/g, '-');
  const targetIndices = ids.flatMap((id, i) =>
    [id, names.get(id)].some((s) => targetPattern.test(normalize(s))) ? [i] : [],
  );
  return { mask, ids, targetIndices };
}
export async function loadBasis() {
  const filename = join(ROOT, 'public/basis/basis_transcoder.cjs');
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(dirname(filename));
  // In-memory equivalent of the supplied .cjs-copy precedent; no temporary file is written.
  // VERIFY: shipped source remains CJS-compilable (no unguarded top-level await/import.meta).
  mod._compile(readFileSync(join(ROOT, 'public/basis/basis_transcoder.js'), 'utf8'), filename);
  requireValue(typeof mod.exports === 'function', 'Basis factory not exported by shipped source');
  const wasm = readFileSync(join(ROOT, 'public/basis/basis_transcoder.wasm'));
  let done, fail, timer;
  const ready = new Promise((ok, no) => {
    done = ok;
    fail = no;
  });
  const config = {
    wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
    onRuntimeInitialized: () => done(config),
    onAbort: (why) => fail(new Error(`Basis aborted: ${why}`)),
    // Route the Basis runtime's prints to stderr (head 134): stdout is evidence-only.
    print: (text) => process.stderr.write(`[basis] ${text}\n`),
    printErr: (text) => process.stderr.write(`[basis] ${text}\n`),
  };
  timer = setTimeout(() => fail(new Error('Basis initialization timed out after 30s')), 30000);
  try {
    const result = mod.exports(config);
    if (result && typeof result.then === 'function')
      result.then((module) => done(module ?? config), fail);
    const basis = await ready;
    basis.initializeBasis();
    return basis;
  } finally {
    clearTimeout(timer);
  }
}
export function decodeKtx2(basis, bytes) {
  const file = new basis.KTX2File(new Uint8Array(bytes));
  try {
    requireValue(file.isValid(), 'invalid/unsupported KTX2');
    const width = file.getWidth(),
      height = file.getHeight();
    requireValue(file.startTranscoding(), 'startTranscoding failed');
    const format = 13; // cTFRGBA32, matching the supplied in-repo precedent.
    const size = file.getImageTranscodedSizeInBytes(0, 0, 0, format);
    requireValue(size === width * height * 4, `unexpected RGBA32 byte size ${size}`);
    const rgba = new Uint8Array(size);
    const status = file.transcodeImage(rgba, 0, 0, 0, format, 0, -1, -1);
    requireValue(status === 1 || status === true, `transcodeImage failed: ${status}`);
    return { width, height, rgba };
  } finally {
    try {
      file.close();
    } finally {
      file.delete();
    }
  }
}
const DEFINITIONS = {
  occupancy:
    'Stage alpha > 0 AND stage max(R,G,B) > 0; decoded histogram uses this identical mask. Black occupied texels are necessarily excluded by this operational definition.',
  histogram:
    'Max RGB byte, no alpha weighting; nearest-rank percentiles; under means strictly less than threshold.',
  blocks:
    'Origin-aligned 4x4; edge blocks clipped. Mean over selected occupied texels, then equal-weight nearest-rank P50/P99 over non-empty blocks. Class-boundary blocks use only that class, and can occur in multiple class results.',
  chroma:
    'sRGB EOTF applied to each RGB code BEFORE differencing. RG = mean(abs((Dlin.R-Dlin.G)-(Slin.R-Slin.G))) * wpgain / mean(Slin RGB); BG analogous. No signed-code EOTF, no cancellation across texels.',
  normalization:
    'Denominator is normalized stored-domain stage linear mean, NOT rendered mean. These are the requested amplified diagnostic ratios; dividing numerator by rendered mean instead would cancel wpgain.',
  shell:
    'Origin-aligned complete 2x2 quads, exact RGBA equality. fraction includes empty quads; occupiedFraction requires all four texels occupied. Scoped quads require all four texel centers in the scope.',
  classRects:
    'Direct layout faceId -> law face.id -> class.id. Metres scaled by decoded dimensions/canvasM, texel-center inclusion; layout y maps DIRECTLY to PNG rows (the exporter writes v = 1 - y/canvasM, st-george.py:26 - orientation resolved at integration, no flip). Unmapped padding is reported separately; no nearest-island assignment.',
  tag: 'Conditional histogram heuristic, not transfer-function identification; spatial radiance distribution is unknown.',
};
function summary(result) {
  const f = (v) => (v == null ? 'n/a' : Number(v).toPrecision(5));
  // head 135 A: the summary reports the ACTUAL hash-equality state — the pinned replay
  // never claims 'SHA256 match'
  const hashText =
    typeof result.provenance?.hashEquality === 'string' &&
    result.provenance.hashEquality.startsWith('pinned-replay')
      ? 'pinned replay (atlas drift recorded — no SHA256 match claim)'
      : 'SHA256 match';
  const lines = [
    `${result.state}: ${result.width}x${result.height}; ${hashText}; wp*gain=${result.multiplier}`,
    `non-empty=${result.all.stageCodes.count}; histogram percentiles are nearest-rank max RGB bytes`,
  ];
  for (const [label, value] of [
    ['stage', result.all.stageCodes],
    ['decoded', result.all.decodedCodes],
  ])
    lines.push(
      `${label}: ${JSON.stringify(value.percentiles)} max=${value.max} <32=${f(value.fractionUnder32)} <64=${f(value.fractionUnder64)}`,
    );
  const show = (label, m) => {
    const b = m.blocks,
      c = b.amplifiedRelativeLinearChromaMAE;
    lines.push(
      `${label}: code MAE P50/P99 RGB=${['R', 'G', 'B'].map((k) => `${f(b.meanAbsoluteCodeError[k].P50)}/${f(b.meanAbsoluteCodeError[k].P99)}`).join(' ')}; chroma RG=${f(c.RG.P50)}/${f(c.RG.P99)} BG=${f(c.BG.P50)}/${f(c.BG.P99)}`,
    );
  };
  show('all', result.all);
  for (const [label, m] of Object.entries(result.groups)) show(label, m);
  const s = result.all.shell,
    t = result.all.tag;
  lines.push(
    `constant 2x2 RGBA: all=${f(s.fraction)} (${s.constant}/${s.quads}); occupied=${f(s.occupiedFraction)} (${s.occupiedConstant}/${s.occupiedQuads})`,
  );
  lines.push(
    `tag: ${t.assessment}; heuristic=${t.heuristicReadsAs ?? 'n/a'}; P50=${t.fullP50Code ?? 'n/a'}, dark P50=${t.darkP50Code ?? 'n/a'}, 1/30 peak codes=${JSON.stringify(t.oneThirtiethPeakCode ?? null)}`,
  );
  lines.push(
    `classes=${Object.keys(result.perClass).length}; selected=${result.targetClassIds.join(',') || '(none matched)'}; per-class details in JSON; rect y orientation confirmed (st-george.py:26).`,
  );
  lines.push(
    'Ratios use stored-linear denominator; histogram tag/shell signatures alone do not prove causation.',
  );
  return lines.join('\n');
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--staged-chart') return reportChart(staged);
  let stageRoot = DEFAULT_STAGE;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--help') {
      console.log(
        'pnpm probe:sg-lm [--stage <dir>]\nstdout: one JSON line/state; stderr: one-screen summary/state. Measurement only.',
      );
      return;
    }
    requireValue(
      args[i] === '--stage' && i + 1 < args.length && !args[i + 1].startsWith('--'),
      `unknown/incomplete argument ${args[i]}`,
    );
    stageRoot = args[++i];
  }
  stageRoot = resolve(stageRoot);
  const manifest = json(join(live, 'manifest.json'));
  if (hasChart(manifest.lightmaps)) return reportChart(live, stageRoot);
  const deliveredLight = charge(sgLmRows(live));
  requireValue(deliveredLight.bytes <= deliveredLight.frozen, 'installed light exceeds stamp');
  // Preflight every hash and PNG before any numeric output. Never inspect the main checkout's stage cache.
  // Head 135 A: the pinned replay — when the local stage is NOT the accepted comparison
  // (its atlas drifts from the committed one), the state may still run ALONE if the stage
  // PNG and the installed plates hash-match the selected receipt (the producer's own
  // record). The actual equality, absence, both sources and the drift are reported; the
  // exception never claims 'SHA256 match' and hashEquality is never hardcoded.
  const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  let pinnedReceipt = null;
  const pinnedSources = () => {
    if (pinnedReceipt) return pinnedReceipt.sources;
    try {
      const receiptPath = join(ROOT, 'probes/st-george/wall-plate/webp/receipt.json');
      pinnedReceipt = JSON.parse(readFileSync(receiptPath));
      return pinnedReceipt.sources;
    } catch {
      return null;
    }
  };
  const inputs = STATES.map(([state, fileState, wp]) => {
    const committedPath = join(ROOT, 'public/assets/st-george/lm', `${fileState}.ktx2`);
    const stagedPath = join(stageRoot, `bake-${fileState}`, 'lm', `${fileState}.ktx2`);
    const pngPath = join(stageRoot, `bake-${fileState}`, 'lm', `${fileState}.png`);
    const bytes = readFileSync(committedPath);
    assertKtx2Header(bytes, state);
    let hash;
    let hashEquality;
    const committedSha = createHash('sha256').update(bytes).digest('hex');
    let stageAtlasSha = null;
    try {
      stageAtlasSha = sha(stagedPath);
    } catch {
      stageAtlasSha = null;
    }
    if (stageAtlasSha === committedSha) {
      hash = committedSha;
      hashEquality = 'committed==stage';
    } else {
      const src = pinnedSources();
      const pngSha = src ? src[state]?.pngSha256 : null;
      const pngMatches = pngSha !== null && pngSha === sha(pngPath);
      requireValue(
        pngMatches,
        `${state}: the stage atlas drifts from committed (${stageAtlasSha} vs ${committedSha}) and the stage PNG does not hash-match the selected receipt (${pngSha}) — refusing the pinned replay`,
      );
      requireValue(
        typeof pngSha === 'string',
        `${state}: the selected receipt carries no stage PNG sha for the pinned replay`,
      );
      hash = committedSha; // the COMMITTED atlas is the measured object
      hashEquality = `pinned-replay: stage atlas ${stageAtlasSha} drifts from committed ${committedSha}; the stage PNG matches the selected receipt's ${pngSha} (drift recorded, no 'SHA256 match' claim)`;
    }
    return {
      state,
      fileState,
      wp: manifest.lightmaps.intensity[state],
      bytes,
      hash,
      hashEquality,
      committedPath,
      stagedPath,
      pngPath,
      png: PNG.sync.read(readFileSync(pngPath)),
    };
  });
  const law = json(join(ROOT, 'tools/st-george/law.json')),
    basis = await loadBasis();

  // Head 135 A: the installed replay — the generated table is inspected EVEN WITH ZERO
  // manifest plates. Stock only when table.rung === null, table.files is empty AND no
  // manifest or on-disk plate exists; any disagreement fails before stdout.
  const manifestPlates = manifest.files.filter((f) => f.kind === 'plate');
  const tableModule = await import(
    new URL('../../rooms/st-george/lm-plate.table.ts', import.meta.url)
  ); // the TS loader (node strip-types)
  const table = tableModule.LM_PLATE_TABLE;
  const onDiskPlates = ['day', 'dusk', 'night'].map((fs) =>
    join(ROOT, 'public/assets/st-george/lm', `plate-${fs}.${table.container}`),
  );
  const anyPlate =
    manifestPlates.length > 0 || table.rung !== null || onDiskPlates.some(existsSync);
  let installedPlan = null;
  const stockOnly =
    table.rung === null &&
    table.files.length === 0 &&
    manifestPlates.length === 0 &&
    !onDiskPlates.some(existsSync);
  requireValue(
    stockOnly || anyPlate,
    'installed set disagreement: the table, the manifest and the on-disk plates must agree on stock or installed',
  );
  if (!stockOnly) {
    // normalize night → nightChandeliers for state matching (the table's file states are
    // canonical night; the runtime states are nightChandeliers — files only)
    requireValue(
      table.rung !== null && table.files.length === 3 && manifestPlates.length === 3,
      'installed set partial: the remedy is neither fully installed nor stock',
    );
    for (const f of table.files)
      requireValue(
        manifest.files.some(
          (m) =>
            m.path === f.path && m.kind === 'plate' && m.bytes === f.bytes && m.sha256 === f.sha256,
        ),
        `installed set invalid: ${f.path} not bound by the manifest`,
      );
    for (const p of onDiskPlates)
      requireValue(existsSync(p), `installed set invalid: ${p} missing on disk`);
    installedPlan = await installedInputs(table, stageRoot);
    // one installed key for the scorer, visitor, RGB and composite: the adapter's actual
    // selected RGB key (the plan's unique rgb key — this table's 'R2'), with its unique
    // R2-d2 alias accepted, never a guessed delta.
    const rgbKeys = Object.keys(installedPlan.rgb);
    requireValue(rgbKeys.length === 1, `ambiguous installed rgb keys ${rgbKeys}`);
    const rgbKey = rgbKeys[0];
    requireValue(
      rgbKey === 'R2' || rgbKey === 'R2-d2',
      `installed rgb key ${rgbKey} is not this remedy's selection`,
    );
    installedPlan.table.rung = rgbKey; // bind the selected key onto the plan's table
    requireValue(
      installedPlan.rgb[rgbKey] &&
        ['day', 'dusk', 'nightChandeliers'].every((st) => installedPlan.rgb[rgbKey][st]),
      'installed rgb missing a state',
    );
    // the temporaries are consumed by the per-state loop below; cleanup rides the CLI's end
    process.on('exit', () => cleanupInstalledInputs(installedPlan));
  }

  // The live composite (item 5): the plate's own texels replace the stock atlas rows;
  // measure sees live through the include wrapper. decoded.rgba stays immutable. No V flip:
  // the plate is packed top-down like the stage.
  const composite = (decoded, plan, rung, state, layoutMask, layoutIds) => {
    const [W, H] = plan.table.size;
    const S = plan.table.atlasRes; // head 135 A: the composite's own S, checked against the decode
    requireValue(S === 2048 && decoded.width === S && decoded.height === S, 'atlas resolution');
    const rgb = plan.rgb[rung][state];
    requireValue(rgb && isAbsoluteLike(rgb.path), `installed rgb missing for ${state}`);
    const plate = readFileSync(rgb.path);
    requireValue(plate.length === 3 * W * H, `installed rgb size ${state}`);
    const live = decoded.rgba.slice();
    const own = new Uint8Array(S * S);
    const classIndex = (cls) => layoutIds.indexOf(cls);
    const platedClasses = new Set();
    for (const row of plan.table.rows) {
      const ci = classIndex(row.class);
      requireValue(ci >= 0, `layout has no class ${row.class}`);
      const [dx, dy] = row.d;
      for (let y = Math.floor(row.lo[1]); y <= Math.floor(row.hi[1]); y++)
        for (let x = Math.floor(row.lo[0]); x <= Math.floor(row.hi[0]); x++) {
          const p = y * S + x;
          requireValue(
            layoutMask[p] === ci,
            `buildClassMask owner mismatch at ${x},${y} (${row.id})`,
          );
          requireValue(!own[p], `plate overlap at ${x},${y} (${row.id})`);
          const j = 3 * ((y + dy) * W + x + dx);
          live[4 * p] = plate[j];
          live[4 * p + 1] = plate[j + 1];
          live[4 * p + 2] = plate[j + 2];
          live[4 * p + 3] = 255;
          own[p] = 1;
          platedClasses.add(ci);
        }
    }
    // head 135 A: the walls class writes exactly its 211,002 own texels per state
    const writes = own.reduce((n, v) => n + v, 0);
    requireValue(writes === 211002, `the composite wrote ${writes} wall texels, expected 211002`);
    return { live, own, platedClasses };
  };
  const isAbsoluteLike = (p) => typeof p === 'string' && (p.startsWith('/') || p[1] === ':');

  // The stored walls rows (item 5): scoreRungs over the installed plan, walls class only —
  // separate from measure's histograms (the legacy occupied/block diagnostics stay labelled).
  let storedWalls = null;
  if (installedPlan) {
    const visitRows = {};
    const centreAudits = {};
    const visit = ({ key, view, cls, crops, row }) => {
      if (key !== installedPlan.table.rung || cls !== 'walls') return;
      // head 135 A: this selection's admission bound — the plate's own delta
      requireValue(
        row.new.max <= 2,
        `the installed selection's stored max ${row.new.max} exceeds the R2 delta bound 2`,
      );
      // the independent centre twin, retained BY VIEW separately from the stored rank rows
      centreAudits[view.id] = centreAudit(crops, row.new.max);
      visitRows[view.id] = { old: row.old, new: row.new };
    };
    const rungs = await scoreRungs(installedPlan, [installedPlan.table.rung], visit);
    const sheet = rungs[installedPlan.table.rung];
    // head 135 A: the five-id views map (sheet[view].walls), the legacy diagnostics retained
    const views = Object.fromEntries(
      ['day', 'dusk', 'nightChandeliers', 'dim', 'bright'].map((id) => {
        const row = sheet[id]?.walls;
        requireValue(row, `missing walls ${id}`);
        return [id, row];
      }),
    );
    storedWalls = {
      rung: installedPlan.table.rung,
      source: 'scoreRungs (the 134 sheets), not measure histograms',
      views,
      visitRows,
      centreAudits,
      legacyDiagnostics: 'the occupied/block shell fractions are the legacy diagnostics, NOT §4',
    };
  }

  for (const input of inputs) {
    const { state, fileState, wp, bytes, png } = input,
      decoded = decodeKtx2(basis, bytes);
    requireValue(
      decoded.width === png.width && decoded.height === png.height,
      `${state}: PNG/KTX dimensions differ`,
    );
    const layoutPath = join(stageRoot, `bake-layout.${state}.json`);
    const { mask, ids, targetIndices } = buildClassMask(
        json(layoutPath),
        law,
        png.width,
        png.height,
      ),
      targets = new Set(targetIndices);
    // Head 134: installed mode measures the LIVE composite through the include wrapper —
    // the plated classes count only where the plate actually wrote; everything else unchanged.
    const live =
      installedPlan === null
        ? null
        : composite(decoded, installedPlan, installedPlan.table.rung, state, mask, ids);
    const run = (include = () => true) =>
      measure(
        png.data,
        live === null ? decoded.rgba : live.live,
        png.width,
        png.height,
        wp * 2,
        live === null
          ? include
          : (p) => include(p) && (!live.platedClasses.has(mask[p]) || live.own[p]),
      );
    const result = {
      schema: 1,
      deliveredLight,
      state,
      fileState,
      width: png.width,
      height: png.height,
      whitePoint: wp,
      gain: 2,
      multiplier: wp * 2,
      provenance: {
        committed: input.committedPath,
        stagedKtx2: input.stagedPath,
        png: input.pngPath,
        layout: layoutPath,
        sha256: input.hash,
        hashEquality: input.hashEquality,
        decode: 'repository Basis KTX2File RGBA32, level 0',
        ...(installedPlan === null
          ? {}
          : {
              mode: 'installed',
              rung: installedPlan.table.rung,
              atlasSha256: input.hash,
              plateSha256: Object.fromEntries(
                ['day', 'dusk', 'night'].map((fs) => {
                  const f = table.files.find((x) => x.state === fs);
                  return [fs, f?.sha256 ?? null];
                }),
              ),
              stagePngSha256: installedPlan.states[state].png.sha256,
              platedTexelCount: live.own.reduce((n, v) => n + v, 0),
              platedSource:
                'rooms/st-george/lm-plate.table.ts via installedInputs (132 PIL decode)',
            }),
      },
      definitions: DEFINITIONS,
      all: run(),
      perClass: Object.fromEntries(ids.map((id, i) => [id, run((p) => mask[p] === i)])),
      targetClassIds: targetIndices.map((i) => ids[i]),
      groups: {
        wallsCeilingColumnShafts: run((p) => targets.has(mask[p])),
        rest: run((p) => mask[p] >= 0 && !targets.has(mask[p])),
      },
      unassigned: run((p) => mask[p] < 0),
      classSource:
        'census rows have no rects; split uses bake-layout + law direct face-id join, not census guessing',
      ...(storedWalls === null ? {} : { storedWalls }),
      legacyDiagnostics:
        'occupied/block shell fractions above are the legacy occupied/block diagnostics, NOT §4 head 134 metrics',
      warnings: [
        'Layout y maps directly to PNG rows (v = 1 - y/canvasM, st-george.py:26); orientation confirmed from the bake UV writer.',
        ...(targets.size
          ? []
          : [
              'No exact wall/ceiling/column-shaft class id/name matched; inspect perClass keys; target group is empty.',
            ]),
      ],
    };
    console.log(JSON.stringify(result));
    console.error(summary(result));
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.stack ?? error);
    process.exitCode = 1;
  });
