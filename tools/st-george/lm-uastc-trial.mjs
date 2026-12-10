// lm-uastc-trial.mjs — 120-wall-repair: linear, single-level UASTC+Zstd on the SAME three cached stage PNGs.
// 119 showed the ETC1S walls grid is effort-independent (format-borne): the repair stage is the encode format.
// This trial measures the higher-fidelity representation at the shapes the budget could afford (zstd level, UASTC
// RDO lambda, a half-scale box proxy) and reads BOTH quality (lm-probe's measure() gate units + this tool's
// per-class residual/seam; the control = the PUBLISHED ktx2 decoded through the same transcoder) and bytes (the
// frozen LM total / the LM hard cap / the room's texture room). Nothing is published: receipts land under
// probes/sg-uastc-trial (gitignored); swap/restore run only on the orchestrator's word, with backup + receipt.
// node tools/st-george/lm-uastc-trial.mjs trial --states day [--shapes a,b] [--toktx <exe>] [--stage <dir>] [--out <dir>] [--layout <json>] [--walls <id>] [--threads 1] [--no-images]
// node tools/st-george/lm-uastc-trial.mjs trial --states dusk,nightChandeliers
// node tools/st-george/lm-uastc-trial.mjs extra --state day --input <stage.png> --transfer srgb [--slug srgb-e2] [--encode etc1s|uastc] [--zcmp 19] [--rdo 3]
// node tools/st-george/lm-uastc-trial.mjs report | swap --shape <slug> | restore
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import Module from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { buildClassMask, measure } from './lm-probe.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TOKTX_DEFAULT = String.raw`C:\Users\v.argunov\Desktop\agent2\ktx-4.4.2\bin\toktx.exe`;
const STAGE_DEFAULT = join(ROOT, 'node_modules/.cache/zimny-asset-stage/st-george');
const OUT_DEFAULT = join(ROOT, 'probes/sg-uastc-trial');
const PUBLIC_LM = join(ROOT, 'public/assets/st-george/lm');
const MANIFEST = join(ROOT, 'public/assets/st-george/manifest.json');
const GAIN = 2;
const STATES = [
  { state: 'day', file: 'day', dir: 'bake-day' },
  { state: 'dusk', file: 'dusk', dir: 'bake-dusk' },
  { state: 'nightChandeliers', file: 'night', dir: 'bake-night' },
];
// The three byte readings (docs/budget-ledger.md:47; the frozen LM total 119 read): the frozen gate, the LM hard
// cap, and the room's texture cap minus the plates 1,624,546 — the whole room an LM set could take. Caps are contracts.
const LIMITS = {
  frozenLmTotal: 253_595,
  hardCap: 480_000,
  textureRoom: 2_400_000 - 1_624_546,
  shippedSum: 248_622,
};
// The six frozen gate values (probes/sg-codec-rung/rung.md, table 1): the control row must reproduce them.
const FROZEN = {
  day: { RG: 24.06786, BG: 33.549138 },
  dusk: { RG: 18.265582, BG: 18.151422 },
  nightChandeliers: { RG: 3.123601, BG: 3.056009 },
};
// 119's pre-registered bar, unchanged: a reduction on the DAY walls class that transfers nowhere.
const BAR = {
  p50DropCodes: 2,
  stepRatioDrop: 0.1,
  transferP99Codes: 1,
  transferStepRatio: 0.02,
  transferGateRel: 0.01,
};
// The shape ladder: UASTC quality 2 (the plate's), linear, single level (the LM samples LinearFilter, no mips).
// scale 2 = the half-scale PROXY (occupied-only box 2x2 of the stage, compared after bilinear upsampling) — not a bake.
const SHAPES = [
  { slug: 'u2048-z3', scale: 1, rdo: null, zcmp: 3 },
  { slug: 'u2048-z19', scale: 1, rdo: null, zcmp: 19 },
  { slug: 'u2048-r1-z19', scale: 1, rdo: 1, zcmp: 19 },
  { slug: 'u2048-r3-z19', scale: 1, rdo: 3, zcmp: 19 },
  { slug: 'u2048-r6-z19', scale: 1, rdo: 6, zcmp: 19 },
  { slug: 'u1024-z19', scale: 2, rdo: null, zcmp: 19 },
  { slug: 'u1024-r1-z19', scale: 2, rdo: 1, zcmp: 19 },
  { slug: 'u1024-r3-z19', scale: 2, rdo: 3, zcmp: 19 },
  { slug: 'u1024-r6-z19', scale: 2, rdo: 6, zcmp: 19 },
  // 512 rows are frontier information only: no publisher path bakes at that density (the 1024 shell exists).
  { slug: 'u512-z19', scale: 4, rdo: null, zcmp: 19 },
  { slug: 'u512-r3-z19', scale: 4, rdo: 3, zcmp: 19 },
];

// 119's inputs (probes/sg-codec-rung/rung.md table 1): the stage PNGs and the shipped ktx2s this trial must see.
const KNOWN = {
  day: {
    png: 'bb502c7fb4bf44b001b56828e408cc1ad4ce37997dc18c987a2a51202016d3ec',
    ktx2: 'c84b4faf2606f7b9c225b120e321aed2dbb04367a7f7403a2b6eed2c3520d9f3',
    bytes: 74_437,
  },
  dusk: {
    png: '03f1e9b262370c5d127c595383b9facbec6615f57f6537a1fcf1d7cd7d729ca0',
    ktx2: '045163ef7a2bd1960730a1609c25c7050b7376f7f4b7b6fca5b0e1aa62284960',
    bytes: 65_553,
  },
  nightChandeliers: {
    png: 'b430e1d3af9c88172460f3210ba086138650196ac7da21b3fd4b3b6e01735d93',
    ktx2: '41d6ba6a9454587e25de193bb268904ebd4c69adaddd6b094434649e8be547f5',
    bytes: 108_632,
  },
};
// 119's walls class is 243,432 texels per state: the fallback identification when no id normalizes to 'walls'.
const WALLS_TEXELS_119 = 243_432;
// The shipped ETC1S tuple (119's control); only --assign_oetf follows the stage's transfer.
const ETC1S_CONTROL = [
  '--t2',
  '--encode',
  'etc1s',
  '--qlevel',
  '255',
  '--clevel',
  '2',
  '--no_endpoint_rdo',
  '--no_selector_rdo',
];
// Residuals are read in LINEAR CODES (1/255 of the white point) so a linear stage and an sRGB-coded stage compare
// on one scale: identity for linear codes, the sRGB EOTF x 255 for sRGB codes; 1/16-code bins over [0, 256).
const LIN_LUT = Float32Array.from({ length: 256 }, (_, v) => v);
const SRGB_LUT = Float32Array.from({ length: 256 }, (_, v) => {
  const s = v / 255;
  return (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * 255;
});
const lutFor = (transfer) => (transfer === 'srgb' ? SRGB_LUT : LIN_LUT);
const BIN_SCALE = 16;
const BINS = 256 * BIN_SCALE;

class TrialError extends Error {}
const must = (ok, why) => {
  if (!ok) throw new TrialError(why);
};
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const round = (v, d = 4) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v);
const normalize = (s) => String(s).toLowerCase().replace(/[ _]+/g, '-');
const fmt = (v) => (v === null || v === undefined ? '—' : String(v));

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out._.push(a);
      continue;
    }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

function findFiles(dir, test) {
  const hits = [];
  if (!existsSync(dir)) return hits;
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (test(name)) hits.push(p);
    }
  };
  walk(dir);
  return hits.sort();
}

function locateLayout(stageDir, dir, override) {
  if (override) return resolve(String(override));
  const isLayout = (name) => /layout.*\.json$/i.test(name);
  const inState = findFiles(join(stageDir, dir), isLayout);
  const found = inState.length ? inState : findFiles(stageDir, isLayout);
  must(found.length > 0, `no bake-layout json under ${stageDir} (pass --layout <json>)`);
  return found[0];
}

function classMask(layout, width, height) {
  // SEAM (120, applied): the probe's buildClassMask takes (layout, law, width, height);
  // law = tools/st-george/law.json — the lm-codec-rung.mjs:368 precedent.
  const law = json(join(ROOT, 'tools/st-george/law.json'));
  let r;
  try {
    r = buildClassMask(layout, law, width, height);
  } catch (err) {
    throw new TrialError(
      `buildClassMask(layout, width, height) threw — mirror lm-codec-rung.mjs's call in classMask(): ${err?.message ?? err}`,
    );
  }
  must(
    r && r.mask && Array.isArray(r.ids) && r.mask.length === width * height,
    "buildClassMask: unexpected shape (mask length / ids) — mirror lm-codec-rung.mjs's call in classMask()",
  );
  return r;
}

function readPng(path) {
  const png = PNG.sync.read(readFileSync(path));
  return {
    data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length),
    width: png.width,
    height: png.height,
    colorType: typeof png.colorType === 'number' ? png.colorType : 6,
  };
}

function writePng(path, data, width, height, colorType = 6) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data.buffer, data.byteOffset, data.length);
  writeFileSync(path, PNG.sync.write(png, { colorType }));
}

async function loadBasis() {
  const filename = join(ROOT, 'public/basis/basis_transcoder.cjs');
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(dirname(filename));
  // In-memory CJS compile of the shipped transcoder (lm-probe's precedent); no temporary file is written.
  mod._compile(readFileSync(join(ROOT, 'public/basis/basis_transcoder.js'), 'utf8'), filename);
  must(typeof mod.exports === 'function', 'Basis factory not exported by shipped source');
  const wasm = readFileSync(join(ROOT, 'public/basis/basis_transcoder.wasm'));
  let done;
  let fail;
  const ready = new Promise((ok, no) => {
    done = ok;
    fail = no;
  });
  const config = {
    wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
    onRuntimeInitialized: () => done(config),
    onAbort: (why) => fail(new Error(`Basis aborted: ${why}`)),
  };
  const timer = setTimeout(
    () => fail(new Error('Basis initialization timed out after 30s')),
    30000,
  );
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

function decodeKtx2(basis, bytes) {
  const file = new basis.KTX2File(new Uint8Array(bytes));
  try {
    must(
      file.isValid(),
      'invalid/unsupported KTX2 (zstd/UASTC not handled by the shipped transcoder?)',
    );
    const width = file.getWidth();
    const height = file.getHeight();
    let format = 'unknown';
    if (typeof file.isUASTC === 'function') format = file.isUASTC() ? 'UASTC' : 'ETC1S';
    must(file.startTranscoding(), 'startTranscoding failed');
    const target = 13; // cTFRGBA32 — the probe's format
    const size = file.getImageTranscodedSizeInBytes(0, 0, 0, target);
    must(size === width * height * 4, `unexpected RGBA32 byte size ${size}`);
    const rgba = new Uint8Array(size);
    const status = file.transcodeImage(rgba, 0, 0, 0, target, 0, -1, -1);
    must(status === 1 || status === true, `transcodeImage failed: ${status}`);
    return { width, height, rgba, format };
  } finally {
    try {
      file.close();
    } finally {
      file.delete();
    }
  }
}

function toktxArgs(shape, threads, outPath, inPath, transfer = 'linear') {
  const etc1s = shape.encode === 'etc1s';
  const args = etc1s ? [...ETC1S_CONTROL] : ['--t2', '--encode', 'uastc', '--uastc_quality', '2'];
  if (!etc1s && shape.rdo !== null) {
    args.push('--uastc_rdo_l', String(shape.rdo));
    // RDO's own threading is non-deterministic; pin it whenever the encode is not already single-threaded.
    if (String(threads) !== '1') args.push('--uastc_rdo_m');
  }
  if (!etc1s) args.push('--zcmp', String(shape.zcmp));
  args.push(
    '--threads',
    String(threads),
    '--assign_oetf',
    transfer,
    '--assign_primaries',
    'bt709',
    outPath,
    inPath,
  );
  return args;
}

function runToktx(exe, args, logPath) {
  const t0 = Date.now();
  const r = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  const seconds = (Date.now() - t0) / 1000;
  writeFileSync(
    logPath,
    `${[exe, ...args].join(' ')}\nexit ${r.status}\n${r.stdout ?? ''}\n${r.stderr ?? ''}\n`,
  );
  must(
    r.status === 0,
    `toktx exit ${r.status}: ${String(r.stderr ?? r.error ?? '')
      .trim()
      .slice(0, 400)}`,
  );
  return seconds;
}

function boxDown(src, w, h, s) {
  const W = w / s;
  const H = h / s;
  must(Number.isInteger(W) && Number.isInteger(H), 'box scale must divide the stage');
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let n = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let yy = 0; yy < s; yy++)
        for (let xx = 0; xx < s; xx++) {
          const i = ((y * s + yy) * w + (x * s + xx)) * 4;
          if (src[i + 3] === 0 || Math.max(src[i], src[i + 1], src[i + 2]) === 0) continue;
          n++;
          r += src[i];
          g += src[i + 1];
          b += src[i + 2];
        }
      const o = (y * W + x) * 4;
      if (n > 0) {
        out[o] = Math.round(r / n);
        out[o + 1] = Math.round(g / n);
        out[o + 2] = Math.round(b / n);
      }
      out[o + 3] = 255;
    }
  return { data: out, width: W, height: H };
}

function nearestDownMask(mask, w, h, s, k) {
  const W = w / s;
  const H = h / s;
  const out = new Int32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = mask[y * s * w + x * s];
      out[y * W + x] = v >= 0 && v < k ? v : -1;
    }
  return out;
}

function bilinearUp(src, W, H, s) {
  const w = W * s;
  const h = H * s;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(H - 1, Math.max(0, (y + 0.5) / s - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(H - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(W - 1, Math.max(0, (x + 0.5) / s - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(W - 1, x0 + 1);
      const tx = fx - x0;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = src[(y0 * W + x0) * 4 + c];
        const b = src[(y0 * W + x1) * 4 + c];
        const d = src[(y1 * W + x0) * 4 + c];
        const e = src[(y1 * W + x1) * 4 + c];
        out[o + c] = Math.round((a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty);
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

function unionMask(mask, targetSet, n) {
  const out = new Int32Array(n).fill(-1);
  for (let p = 0; p < n; p++) if (targetSet.has(mask[p])) out[p] = 0;
  return out;
}

function pctBins(hist, n, q, scale) {
  if (n === 0) return null;
  const rank = Math.max(1, Math.ceil(q * n));
  let acc = 0;
  for (let v = 0; v < hist.length; v++) {
    acc += hist[v];
    if (acc >= rank) return v / scale;
  }
  return (hist.length - 1) / scale;
}

// Per class, in LINEAR CODES: nearest-rank p50/p99 (1/16-code bins), max and mean of the per-texel max-channel
// |decoded - stage|, and the seam ratio = mean |jump of the signed mean residual| across pairs straddling a
// 4-aligned seam / mean across the three interior phases (1.0 = no seam structure). Eligibility = stage-occupied
// (alpha > 0 and max RGB > 0) and classed. lutS / lutD map the stage's / the decode's codes to linear codes.
function classMetrics(stage, decoded, width, height, mask, labels, lutS = LIN_LUT, lutD = lutS) {
  const n = width * height;
  const k = labels.length;
  const hist = labels.map(() => new Uint32Array(BINS));
  const counts = new Uint32Array(k);
  const maxima = new Float64Array(k);
  const sums = new Float64Array(k);
  const e = new Float32Array(n);
  const ok = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const c = mask[p];
    if (!(c >= 0 && c < k)) continue;
    const i = p * 4;
    if (stage[i + 3] === 0 || Math.max(stage[i], stage[i + 1], stage[i + 2]) === 0) continue;
    ok[p] = 1;
    let d = 0;
    let sum = 0;
    for (let ch = 0; ch < 3; ch++) {
      const v = lutD[decoded[i + ch]] - lutS[stage[i + ch]];
      sum += v;
      d = Math.max(d, Math.abs(v));
    }
    e[p] = sum / 3;
    hist[c][Math.min(BINS - 1, Math.floor(d * BIN_SCALE))]++;
    counts[c]++;
    sums[c] += d;
    if (d > maxima[c]) maxima[c] = d;
  }
  const seam = new Float64Array(k);
  const seamN = new Uint32Array(k);
  const inner = new Float64Array(k);
  const innerN = new Uint32Array(k);
  const jump = (p, q, atSeam, c) => {
    const j = Math.abs(e[q] - e[p]);
    if (atSeam) {
      seam[c] += j;
      seamN[c]++;
    } else {
      inner[c] += j;
      innerN[c]++;
    }
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (!ok[p]) continue;
      const c = mask[p];
      if (x + 1 < width && ok[p + 1] && mask[p + 1] === c) jump(p, p + 1, (x + 1) % 4 === 0, c);
      if (y + 1 < height && ok[p + width] && mask[p + width] === c)
        jump(p, p + width, (y + 1) % 4 === 0, c);
    }
  return labels.map((label, c) => ({
    class: label,
    texels: counts[c],
    p50: pctBins(hist[c], counts[c], 0.5, BIN_SCALE),
    p99: pctBins(hist[c], counts[c], 0.99, BIN_SCALE),
    max: counts[c] ? round(maxima[c], 2) : null,
    mean: counts[c] ? round(sums[c] / counts[c], 3) : null,
    seam:
      seamN[c] > 0 && innerN[c] > 0 && inner[c] > 0
        ? round(seam[c] / seamN[c] / (inner[c] / innerN[c]))
        : null,
  }));
}

// measure()'s result shape is the probe's; the gate's RG_P99/BG_P99 are read by key, not by position,
// and the key path travels in the receipts so the orchestrator can confirm it is the gate's own.
// gateValues is the lm-codec-rung.mjs:176-216 precedent verbatim (the orchestrator's integration repair,
// 2026-12-10: the probe returns distributions, not numbers — the tool's first gate() read them wrong).
function gateValues(result) {
  const hits = [];
  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      const m = /^(rg|bg)(?:[_-]?p99)?$/i.exec(k);
      if (m && Number.isFinite(v))
        hits.push({ axis: m[1].toUpperCase(), path: [...path, k].join('.'), P99: v });
      else if (m && v && typeof v === 'object' && Number.isFinite(v.P99))
        hits.push({
          axis: m[1].toUpperCase(),
          path: [...path, k].join('.'),
          P99: v.P99,
          P50: v.P50,
        });
      else walk(v, [...path, k]);
    }
  };
  walk(result, []);
  const pick = (axis) =>
    hits
      .filter((h) => h.axis === axis)
      .sort(
        (a, b) => Number(/chroma|amplif/i.test(b.path)) - Number(/chroma|amplif/i.test(a.path)),
      )[0];
  const rg = pick('RG'),
    bg = pick('BG');
  must(
    rg && bg,
    `measure() result: no RG/BG P99 found; top-level keys: ${Object.keys(result).join(',')}`,
  );
  return {
    RG_P99: rg.P99,
    BG_P99: bg.P99,
    RG_P50: rg.P50,
    BG_P50: bg.P50,
    paths: { RG: rg.path, BG: bg.path },
  };
}

function gate(stage, decoded, width, height, mult, include) {
  const m = include
    ? measure(stage, decoded, width, height, mult, include)
    : measure(stage, decoded, width, height, mult);
  const g = gateValues(m);
  return { RG: g.RG_P99, BG: g.BG_P99, paths: g.paths };
}

function writeResidual(path, stage, decoded, width, height) {
  const out = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(decoded[i + c] - stage[i + c]));
    const v = Math.min(255, d * 8);
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  writePng(path, out, width, height);
}

const wallsOf = (st, row) =>
  st.wallsClass && row ? (row.classes.find((c) => c.class === st.wallsClass) ?? null) : null;
const w5 = (r) =>
  r ? `${fmt(r.p50)}/${fmt(r.p99)}/${fmt(r.max)}/${fmt(r.mean)}/${fmt(r.seam)}` : '—';
const w4 = (r) => (r ? `${r.p50}/${r.p99}/${r.max}/${fmt(r.seam)}` : '—');
const t3 = (r) => (r ? `${r.p50}/${r.p99}/${fmt(r.seam)}` : '—');

// The byte-free representation the LM_OETF law already carries for a sibling room (mg-block-turn: 'srgb'): where
// the walls' codes sit in the linear stage, and how much finer one code step would be in linear terms under the
// sRGB OETF at that level. A prediction, not a trial — the sRGB stage needs the publisher's EXR re-encode (extra).
function transferPrediction(stage, width, height, mask, wallsIndex) {
  if (wallsIndex < 0) return null;
  const hist = new Uint32Array(256);
  let n = 0;
  for (let p = 0; p < width * height; p++) {
    if (mask[p] !== wallsIndex) continue;
    const i = p * 4;
    const m = Math.max(stage[i], stage[i + 1], stage[i + 2]);
    if (stage[i + 3] === 0 || m === 0) continue;
    hist[m]++;
    n++;
  }
  const oetf = (L) => (L <= 0.0031308 ? 12.92 * L : 1.055 * L ** (1 / 2.4) - 0.055);
  const eotfSlope = (s) =>
    s <= 0.04045 ? 1 / 12.92 : (2.4 / 1.055) * ((s + 0.055) / 1.055) ** 1.4;
  const at = (q) => {
    const code = pctBins(hist, n, q, 1);
    if (code === null) return null;
    const s = oetf(code / 255);
    const slope = eotfSlope(s);
    return {
      linearCode: code,
      srgbCode: round(s * 255, 1),
      linearStepPct: round(100 / Math.max(code, 1), 2),
      srgbStepPct: round((100 * slope) / Math.max(code, 1), 2),
      finer: round(1 / slope, 2),
    };
  };
  return { wallsTexels: n, p5: at(0.05), p50: at(0.5), p95: at(0.95) };
}

// One state's shipped linear stage + its class geometry, shared by trial and extra.
function prepareState(s, stageDir, a, manifest) {
  const pngPath = join(stageDir, s.dir, 'lm', `${s.file}.png`);
  must(existsSync(pngPath), `stage png missing: ${pngPath}`);
  const pngBytes = readFileSync(pngPath);
  const stage = readPng(pngPath);
  const { width, height } = stage;
  const wp = manifest.lightmaps?.intensity?.[s.state];
  must(Number.isFinite(wp) && wp > 0, `manifest white point missing for ${s.state}`);
  const layoutPath = locateLayout(stageDir, s.dir, a.layout);
  const { mask, ids, targetIndices } = classMask(json(layoutPath), width, height);
  const labels = ids.map((id) => normalize(id));
  const targetSet = new Set(targetIndices);
  const n = width * height;
  // The walls class: by id, by --walls, else by 119's texel count among the probe's targets.
  let wallsIndex = labels.findIndex((l) => /^walls?$/.test(l));
  let wallsSource = 'id';
  if (wallsIndex < 0 && a.walls) {
    wallsIndex = labels.indexOf(normalize(a.walls));
    wallsSource = '--walls';
  }
  if (wallsIndex < 0) {
    const classed = new Uint32Array(labels.length);
    const eligible = new Uint32Array(labels.length);
    for (let p = 0; p < n; p++) {
      const c = mask[p];
      if (!(c >= 0 && c < labels.length)) continue;
      classed[c]++;
      const i = p * 4;
      if (
        stage.data[i + 3] > 0 &&
        Math.max(stage.data[i], stage.data[i + 1], stage.data[i + 2]) > 0
      )
        eligible[c]++;
    }
    wallsIndex = labels.findIndex(
      (_, c) =>
        targetSet.has(c) && (classed[c] === WALLS_TEXELS_119 || eligible[c] === WALLS_TEXELS_119),
    );
    wallsSource = wallsIndex >= 0 ? `texel-count ${WALLS_TEXELS_119}` : 'unresolved';
  }
  return {
    pngPath,
    pngBytes,
    stage,
    width,
    height,
    wp,
    mult: wp * GAIN,
    layoutPath,
    mask,
    ids,
    labels,
    targetSet,
    union: unionMask(mask, targetSet, n),
    includeTargets: (p) => targetSet.has(mask[p]),
    wallsIndex,
    wallsClass: wallsIndex >= 0 ? labels[wallsIndex] : null,
    wallsSource,
  };
}

async function trial(a) {
  const toktx = a.toktx ? resolve(String(a.toktx)) : TOKTX_DEFAULT;
  const stageDir = a.stage ? resolve(String(a.stage)) : STAGE_DEFAULT;
  const outDir = a.out ? resolve(String(a.out)) : OUT_DEFAULT;
  const threads = a.threads ? String(a.threads) : '1';
  const images = a['no-images'] !== true;
  const want = String(a.states ?? 'day')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const states = STATES.filter((s) => want.includes(s.state));
  must(
    states.length === want.length && states.length > 0,
    `unknown state in --states ${want.join(',')}`,
  );
  const slugs = a.shapes
    ? String(a.shapes)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : SHAPES.map((s) => s.slug);
  const shapes = slugs.map((slug) => {
    const s = SHAPES.find((x) => x.slug === slug);
    must(s, `unknown shape ${slug}`);
    return s;
  });
  must(existsSync(toktx), `toktx missing: ${toktx}`);
  const manifest = json(MANIFEST);
  const basis = await loadBasis();
  mkdirSync(outDir, { recursive: true });
  for (const s of states) {
    const dir = join(outDir, s.state);
    mkdirSync(dir, { recursive: true });
    const pngPath = join(stageDir, s.dir, 'lm', `${s.file}.png`);
    must(existsSync(pngPath), `stage png missing: ${pngPath}`);
    const pngBytes = readFileSync(pngPath);
    const stage = readPng(pngPath);
    const { width, height } = stage;
    const wp = manifest.lightmaps?.intensity?.[s.state];
    must(Number.isFinite(wp) && wp > 0, `manifest white point missing for ${s.state}`);
    const mult = wp * GAIN;
    const layoutPath = locateLayout(stageDir, s.dir, a.layout);
    const { mask, ids, targetIndices } = classMask(json(layoutPath), width, height);
    const labels = ids.map((id) => normalize(id));
    const targetSet = new Set(targetIndices);
    const union = unionMask(mask, targetSet, width * height);
    const wallsIndex = labels.findIndex((l) => /^walls?$/.test(l));
    const wallsClass = wallsIndex >= 0 ? labels[wallsIndex] : null;
    // The control: the PUBLISHED ktx2 decoded through the same transcoder; it must reproduce the frozen six.
    const pubPath = join(PUBLIC_LM, `${s.file}.ktx2`);
    must(existsSync(pubPath), `published ktx2 missing: ${pubPath}`);
    const pubBytes = readFileSync(pubPath);
    const ctrl = decodeKtx2(basis, pubBytes);
    must(
      ctrl.width === width && ctrl.height === height,
      `control dims ${ctrl.width}x${ctrl.height}`,
    );
    const includeTargets = (p) => targetSet.has(mask[p]);
    const gT = gate(stage.data, ctrl.rgba, width, height, mult, includeTargets);
    const gA = gate(stage.data, ctrl.rgba, width, height, mult);
    const frozen = FROZEN[s.state];
    const near = (g) => Math.abs(g.RG - frozen.RG) <= 1e-4 && Math.abs(g.BG - frozen.BG) <= 1e-4;
    const includeMode = near(gT) ? 'targets' : near(gA) ? 'all' : 'targets';
    const include = includeMode === 'all' ? null : includeTargets;
    const control = {
      file: relative(ROOT, pubPath),
      bytes: pubBytes.length,
      sha256: sha256(pubBytes),
      format: ctrl.format,
      gate: includeMode === 'all' ? gA : gT,
      gateTargets: gT,
      gateAll: gA,
      gateIncludeMode: includeMode,
      reproducesFrozen: near(includeMode === 'all' ? gA : gT),
      classes: classMetrics(stage.data, ctrl.rgba, width, height, mask, labels),
      targets: classMetrics(stage.data, ctrl.rgba, width, height, union, ['targets'])[0],
    };
    console.log(
      `${s.state} control: ${control.bytes} B ${control.format} · gate ${round(control.gate.RG)}/${round(control.gate.BG)} (frozen ${frozen.RG}/${frozen.BG}, ${includeMode}, reproduces ${control.reproducesFrozen}) · walls ${w4(wallsOf({ wallsClass }, control))}`,
    );
    if (images)
      writeResidual(join(dir, 'residual-control.png'), stage.data, ctrl.rgba, width, height);
    const results = {};
    for (const shape of shapes) {
      let inPath = pngPath;
      let input = stage;
      let maskIn = mask;
      if (shape.scale !== 1) {
        input = boxDown(stage.data, width, height, shape.scale);
        inPath = join(dir, `input-${input.width}.png`);
        if (!existsSync(inPath)) writePng(inPath, input.data, input.width, input.height);
        maskIn = nearestDownMask(mask, width, height, shape.scale, labels.length);
      }
      const ktxPath = join(dir, `${shape.slug}.ktx2`);
      const args = toktxArgs(shape, threads, ktxPath, inPath);
      const seconds = runToktx(toktx, args, join(dir, `toktx-${shape.slug}.log`));
      const bytes = readFileSync(ktxPath);
      const dec = decodeKtx2(basis, bytes);
      must(
        dec.width === input.width && dec.height === input.height,
        `${shape.slug}: decode dims ${dec.width}x${dec.height}`,
      );
      const delivered =
        shape.scale === 1 ? dec.rgba : bilinearUp(dec.rgba, dec.width, dec.height, shape.scale);
      const g = gate(stage.data, delivered, width, height, mult, include);
      const nativeRows =
        shape.scale === 1
          ? null
          : classMetrics(input.data, dec.rgba, dec.width, dec.height, maskIn, labels);
      const row = {
        slug: shape.slug,
        scale: shape.scale,
        rdo: shape.rdo,
        zcmp: shape.zcmp,
        argv: args,
        seconds: round(seconds, 1),
        bytes: bytes.length,
        sha256: sha256(bytes),
        bytesPerTexel: round(bytes.length / (dec.width * dec.height), 3),
        format: dec.format,
        gate: g,
        gateDeltaRel: {
          RG: round(g.RG / control.gate.RG - 1),
          BG: round(g.BG / control.gate.BG - 1),
        },
        classes: classMetrics(stage.data, delivered, width, height, mask, labels),
        targets: classMetrics(stage.data, delivered, width, height, union, ['targets'])[0],
        codecNativeWalls:
          nativeRows && wallsClass
            ? (nativeRows.find((r) => r.class === wallsClass) ?? null)
            : null,
      };
      if (images)
        writeResidual(
          join(dir, `residual-${shape.slug}.png`),
          stage.data,
          delivered,
          width,
          height,
        );
      results[shape.slug] = row;
      console.log(
        `${s.state} ${shape.slug}: ${row.bytes} B (${row.bytesPerTexel} B/texel) ${row.format} · ${row.seconds}s · gate ${round(g.RG)}/${round(g.BG)} · walls ${w4(wallsOf({ wallsClass }, row))} · targets ${t3(row.targets)}`,
      );
    }
    const statePath = join(dir, 'state.json');
    const prev = existsSync(statePath) ? (json(statePath).shapes ?? {}) : {};
    const receipt = {
      state: s.state,
      generated: new Date().toISOString(),
      toktx,
      threads,
      stage: { png: relative(ROOT, pngPath), sha256: sha256(pngBytes), width, height },
      layout: relative(ROOT, layoutPath),
      whitePoint: wp,
      multiplier: mult,
      classIds: ids,
      wallsClass,
      control,
      shapes: { ...prev, ...results },
    };
    writeFileSync(statePath, JSON.stringify(receipt, null, 2));
  }
  report(outDir);
}

function tier(sum) {
  if (sum <= LIMITS.frozenLmTotal) return 'A within frozen';
  if (sum <= LIMITS.hardCap) return 'B over frozen, within hard cap (re-stamp ruling)';
  if (sum <= LIMITS.textureRoom) return 'C over the LM hard cap (inadmissible)';
  return 'D over the texture room';
}

function verdict(states, slug) {
  const day = states.find((st) => st.state === 'day');
  const row = day?.shapes?.[slug];
  if (!day || !row)
    return { reduction: null, transfer: null, flags: [], p50Drop: null, seamDrop: null };
  const dc = wallsOf(day, day.control);
  const dr = wallsOf(day, row);
  const p50Drop = dc && dr ? dc.p50 - dr.p50 : 0;
  const seamDrop = dc && dr && dc.seam !== null && dr.seam !== null ? dc.seam - dr.seam : 0;
  const reduction = p50Drop >= BAR.p50DropCodes || seamDrop >= BAR.stepRatioDrop;
  const flags = [];
  for (const st of states) {
    const r = st.shapes?.[slug];
    if (!r) continue;
    for (const k of ['RG', 'BG']) {
      const rel = r.gate[k] / st.control.gate[k] - 1;
      if (rel > BAR.transferGateRel) flags.push(`${st.state} gate ${k} +${round(rel * 100, 2)}%`);
    }
    for (const cr of r.classes) {
      const cc = st.control.classes.find((x) => x.class === cr.class);
      if (!cc || !cr.texels) continue;
      if (cr.p99 - cc.p99 >= BAR.transferP99Codes)
        flags.push(`${st.state}/${cr.class} p99 ${cc.p99}->${cr.p99}`);
      if (cr.seam !== null && cc.seam !== null && cr.seam - cc.seam >= BAR.transferStepRatio)
        flags.push(`${st.state}/${cr.class} seam ${cc.seam}->${cr.seam}`);
    }
  }
  return { reduction, p50Drop, seamDrop: round(seamDrop), transfer: flags.length > 0, flags };
}

function worstClass(st, row) {
  let best = null;
  for (const cr of row.classes) {
    const cc = st.control.classes.find((x) => x.class === cr.class);
    if (!cc || !cr.texels) continue;
    const dp = cr.p99 - cc.p99;
    const ds = cr.seam !== null && cc.seam !== null ? round(cr.seam - cc.seam) : null;
    if (!best || dp > best.dp || (dp === best.dp && (ds ?? -1) > (best.ds ?? -1)))
      best = { name: cr.class, dp, ds };
  }
  if (!best) return '—';
  const sign = (v) => (v >= 0 ? `+${v}` : String(v));
  return `${best.name} (${sign(best.dp)}, ${best.ds === null ? '—' : sign(best.ds)})`;
}

function report(outDir) {
  const states = STATES.map((s) => {
    const p = join(outDir, s.state, 'state.json');
    return existsSync(p) ? json(p) : null;
  }).filter(Boolean);
  must(states.length > 0, `no state receipts under ${outDir}`);
  const lines = [
    '# 120-wall-repair — linear single-level UASTC+Zstd on the shipped stage PNGs',
    `limits: frozen LM total ${LIMITS.frozenLmTotal} · LM hard cap ${LIMITS.hardCap} · texture room for the LM ${LIMITS.textureRoom} (2,400,000 - plates 1,624,546) · shipped sum ${LIMITS.shippedSum} · bar: day walls p50 down >= ${BAR.p50DropCodes} or seam down >= ${BAR.stepRatioDrop}; transfer = any class p99 up ${BAR.transferP99Codes}, seam up ${BAR.transferStepRatio}, any gate up ${BAR.transferGateRel * 100}% in any state`,
    '',
    '| state | stage png sha256 | control (published) sha256 | B | format | gate RG/BG (frozen) | reproduces | include | walls p50/p99/max/seam | targets p50/p99/seam | layout |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const st of states) {
    const c = st.control;
    const f = FROZEN[st.state];
    lines.push(
      `| ${st.state} | ${st.stage.sha256.slice(0, 16)} | ${c.sha256.slice(0, 16)} | ${c.bytes} | ${c.format} | ${round(c.gate.RG)}/${round(c.gate.BG)} (${f.RG}/${f.BG}) | ${c.reproducesFrozen} | ${c.gateIncludeMode} | ${w4(wallsOf(st, c))} | ${t3(c.targets)} | ${st.layout} |`,
    );
  }
  lines.push(
    '',
    '| shape | state | B | B/texel | s | format | gate RG/BG (rel vs control) | walls p50/p99/max/seam | targets p50/p99/seam | worst class (p99 d, seam d) | codec-native walls (half-scale) |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  );
  for (const shape of SHAPES)
    for (const st of states) {
      const r = st.shapes?.[shape.slug];
      if (!r) continue;
      lines.push(
        `| ${r.slug} | ${st.state} | ${r.bytes} | ${r.bytesPerTexel} | ${r.seconds} | ${r.format} | ${round(r.gate.RG)}/${round(r.gate.BG)} (${r.gateDeltaRel.RG}/${r.gateDeltaRel.BG}) | ${w4(wallsOf(st, r))} | ${t3(r.targets)} | ${worstClass(st, r)} | ${w4(r.codecNativeWalls)} |`,
      );
    }
  lines.push(
    '',
    '| shape | day B | dusk B | night B | sum (states) | projected x3 | tier | day walls p50 drop / seam drop | reduction | transfer | ruling |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  );
  const rulings = [];
  for (const shape of SHAPES) {
    const slug = shape.slug;
    const per = STATES.map(
      (s) => states.find((st) => st.state === s.state)?.shapes?.[slug]?.bytes ?? null,
    );
    const present = per.filter((b) => b !== null);
    if (present.length === 0) continue;
    const sum = present.reduce((x, y) => x + y, 0);
    const projected = Math.round((sum / present.length) * 3);
    const complete = present.length === 3;
    const t = tier(complete ? sum : projected);
    const v = verdict(states, slug);
    let ruling;
    if (v.reduction === null) ruling = 'day not measured';
    else if (!v.reduction) ruling = 'TIE: no reduction beyond the bar on the day walls class';
    else if (v.transfer) ruling = `REDUCED but transfers (${v.flags.length} flags)`;
    else if (t.startsWith('A'))
      ruling = complete
        ? 'ADMISSIBLE: reduction, no transfer, within the frozen gate'
        : 'reduction, no transfer; count the other two states';
    else if (t.startsWith('B'))
      ruling = 'REDUCED, no transfer, over the frozen gate: a re-stamp ruling, not a ship';
    else ruling = 'REDUCED, no transfer, over the LM hard cap: inadmissible';
    rulings.push({ slug, sum, projected, complete, tier: t, ...v, ruling });
    lines.push(
      `| ${slug} | ${fmt(per[0])} | ${fmt(per[1])} | ${fmt(per[2])} | ${sum} (${present.length}/3) | ${projected} | ${t} | ${fmt(v.p50Drop)} / ${fmt(v.seamDrop)} | ${fmt(v.reduction)} | ${fmt(v.transfer)} | ${ruling} |`,
    );
  }
  for (const r of rulings)
    if (r.flags.length)
      lines.push('', `## ${r.slug} transfer flags`, ...r.flags.map((f) => `- ${f}`));
  const ceiling = rulings.find((r) => r.slug === 'u2048-z3');
  const admissible = rulings.filter(
    (r) => r.complete && r.reduction && !r.transfer && r.tier.startsWith('A'),
  );
  const byQuality = rulings
    .filter((r) => r.reduction && !r.transfer)
    .sort((x, y) => (x.complete ? x.sum : x.projected) - (y.complete ? y.sum : y.projected));
  lines.push('', '## ruling');
  if (!ceiling) lines.push('- mechanism: u2048-z3 (the fidelity ceiling) not measured');
  else if (ceiling.reduction)
    lines.push(
      `- mechanism CONFIRMED: u2048-z3 reduces the day walls class (p50 drop ${ceiling.p50Drop}, seam drop ${ceiling.seamDrop}) while the control row stays the shipped decode — the walls grid is format-borne (ETC1S)`,
    );
  else
    lines.push(
      '- mechanism NOT confirmed: UASTC at the ceiling does not clear the day walls class — the encode is not the stage; re-route (source/band), spend no bytes',
    );
  if (admissible.length)
    lines.push(
      `- ADMISSIBLE: ${admissible.map((r) => `${r.slug} (${r.sum} B)`).join(', ')} — next: the publisher tuple OP + the staged witness`,
    );
  else {
    const nearest = byQuality[0];
    const nearestText = nearest
      ? `; nearest by quality: ${nearest.slug} at ${nearest.complete ? nearest.sum : `~${nearest.projected} projected`} B (${nearest.tier})`
      : '';
    lines.push(
      `- no shape is a reduction without transfer within the frozen LM total ${LIMITS.frozenLmTotal}: the shipped c2 set stays as the best admissible state; the bug stays OPEN${nearestText}`,
    );
  }
  const md = `${lines.join('\n')}\n`;
  writeFileSync(join(outDir, 'trial.md'), md);
  writeFileSync(
    join(outDir, 'trial.json'),
    JSON.stringify(
      {
        generated: new Date().toISOString(),
        limits: LIMITS,
        bar: BAR,
        frozen: FROZEN,
        states,
        rulings,
      },
      null,
      2,
    ),
  );
  console.log(md);
  console.log(`receipts: ${relative(ROOT, join(outDir, 'trial.md'))} / trial.json`);
}

function swap(a) {
  const outDir = a.out ? resolve(String(a.out)) : OUT_DEFAULT;
  const slug = String(a.shape ?? '');
  must(
    SHAPES.some((s) => s.slug === slug),
    'swap: --shape <slug> required',
  );
  const backupDir = join(outDir, 'backup');
  mkdirSync(backupDir, { recursive: true });
  const receipt = { slug, at: new Date().toISOString(), files: [] };
  for (const s of STATES) {
    const src = join(outDir, s.state, `${slug}.ktx2`);
    if (!existsSync(src)) continue;
    const dst = join(PUBLIC_LM, `${s.file}.ktx2`);
    const bak = join(backupDir, `${s.file}.ktx2`);
    if (!existsSync(bak)) copyFileSync(dst, bak);
    copyFileSync(src, dst);
    receipt.files.push({
      published: relative(ROOT, dst),
      from: relative(ROOT, src),
      sha256: sha256(readFileSync(dst)),
      backupSha256: sha256(readFileSync(bak)),
    });
  }
  must(receipt.files.length > 0, `swap: no ${slug}.ktx2 under ${outDir}`);
  writeFileSync(join(outDir, 'swap.json'), JSON.stringify(receipt, null, 2));
  console.log(
    `swapped ${receipt.files.length} published file(s) to ${slug}; restore with: node tools/st-george/lm-uastc-trial.mjs restore`,
  );
}

function restore(a) {
  const outDir = a.out ? resolve(String(a.out)) : OUT_DEFAULT;
  const backupDir = join(outDir, 'backup');
  let n = 0;
  for (const s of STATES) {
    const bak = join(backupDir, `${s.file}.ktx2`);
    if (!existsSync(bak)) continue;
    const dst = join(PUBLIC_LM, `${s.file}.ktx2`);
    copyFileSync(bak, dst);
    must(sha256(readFileSync(dst)) === sha256(readFileSync(bak)), `restore mismatch ${dst}`);
    n++;
  }
  must(n > 0, 'restore: no backups found');
  writeFileSync(
    join(outDir, 'restore.json'),
    JSON.stringify({ at: new Date().toISOString(), restored: n }, null, 2),
  );
  console.log(`restored ${n} published file(s) from ${relative(ROOT, backupDir)}`);
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const cmd = a._[0];
  if (cmd === 'trial') await trial(a);
  else if (cmd === 'report') report(a.out ? resolve(String(a.out)) : OUT_DEFAULT);
  else if (cmd === 'swap') swap(a);
  else if (cmd === 'restore') restore(a);
  else throw new TrialError('usage: trial [--states ...] | report | swap --shape <slug> | restore');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err instanceof TrialError ? `lm-uastc-trial: ${err.message}` : err);
    process.exitCode = 1;
  });
}
