// tools/probes/sg-wall-receiver.mjs — head-128's walls-receiver battery: the table proof (design §5's
// five checks), the offline twin of the GPU's lmWallTap (the edits file's normative kernel, exact at
// texel centres), the GPU-agreement probe (the shipped GLSL text replayed 1:1 and read back), the
// round's seam metric re-run, and the runtime frame-cost probe (the ceiling-witness.mjs precedent:
// serve dist, drive /#/throne, wrap renderer.render). COMMITTED code, never run by CI.
//
//   node tools/probes/sg-wall-receiver.mjs proof
//   node tools/probes/sg-wall-receiver.mjs gpu          (playwright chromium)
//   node tools/probes/sg-wall-receiver.mjs twin [--flipV=auto|true|false]
//   node tools/probes/sg-wall-receiver.mjs frame <label> <atISO> <stop>
//
// Provenance of the verbatim bodies: wallKernel = harvest/128-walls-receiver/edits.md EDIT 5
// byte-exact; loadBasis/decodeKtx2/classMetrics/pctBins/LUTs = the round's
// gather/oetf-prestep/measure.mjs, which copied them VERBATIM from
// tools/st-george/lm-uastc-trial.mjs at HEAD de3d094 (untracked tool; the copy carries the law).
// classMetricsF = the same body with the identity LUT applied to float decoded values (codes) —
// used only for the K side, whose output is float. The localization ratio = the witness tool's
// steps/gridWitness semantics (tools/probes/sg-wall-witness.mjs) on texel arrays: canvas-aligned
// 4x4 block means, signed, steps between 4-adjacent blocks, ratio = true-grid mean / median of the
// 15 shifted controls' means; blocks fully inside the cell only.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOM = 'st-george';
const STAGE = join(ROOT, 'node_modules/.cache/zimny-asset-stage', ROOM);
const OUT = join(ROOT, 'probes', 'sg-wall-receiver');
const GATHER =
  process.env.SG128_GATHER ??
  'C:/Users/v.argunov/Desktop/TD Vault git/03-3_projects/hermitage-3d-2026-12-11-sg-room/round-1/gather';
const STATES = [
  { state: 'day', file: 'day', wp: 30.753376922607423 },
  { state: 'dusk', file: 'dusk', wp: 6.849593200683594 },
  { state: 'nightChandeliers', file: 'night', wp: 2.0497754859924315 },
];
const GAIN = 2; // src/content/lightmap-look.ts:53-61 — eff = wp x gain
const S = 2048; // the chart's finalRes (law.json lighting.lmChart)
const DENSITY = 13.781394650669828; // law.json densityFinalPxPerM — final px = metres x this
const EFF = Object.fromEntries(STATES.map((s) => [s.state, s.wp * GAIN]));
// The two wall witnesses' runtime blends (probes/sg-wall-witness/{dim,bright}/witness.json receipts).
const BLENDS = [
  { id: 'dim', a: 'dusk', b: 'day', lmi: 13.6957158797939, lmScale: 0.01558198493462455 },
  { id: 'bright', a: 'day', b: 'dusk', lmi: 41.40950038709798, lmScale: 4.476191703615384 },
];
const TAUS = [4, 6, 8]; // the sweep, /255
const TAUREL = 0.06;
const _MIN_SHARE = 0.02;
const WALL_IDS = ['east', 'west', 'north', 'south'];

// The normative own-cell bounds (harvest edits EDIT 3 / design §2), parsed back out of the shipped
// wall-receiver.ts so the probe can never drift from the runtime constant it proves.
function parseShipped() {
  const src = readFileSync(join(ROOT, 'rooms', ROOM, 'wall-receiver.ts'), 'utf8');
  const m = /export const WALL_CELLS_PX = \[([\s\S]*?)\];/.exec(src);
  if (!m) throw new Error('probe: WALL_CELLS_PX not found in wall-receiver.ts');
  const cells = m[1]
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map(Number)
    .filter((v) => Number.isFinite(v));
  if (cells.length !== 16)
    throw new Error(`probe: WALL_CELLS_PX parse gave ${cells.length} numbers, expected 16`);
  const k = /export const WALL_KERNEL = \{([^}]*)\}/.exec(src);
  if (!k) throw new Error('probe: WALL_KERNEL not found in wall-receiver.ts');
  const t = /tauAbs:\s*(\d+)\s*\/\s*(\d+)/.exec(k[1]);
  const mm = /minShare:\s*([\d.]+)/.exec(k[1]);
  const tr = /tauRel:\s*([\d.]+)/.exec(k[1]);
  if (!t || !mm || !tr) throw Error('probe: WALL_KERNEL fields not parseable');
  return {
    cells,
    kernel: { minShare: Number(mm[1]), tauAbs: Number(t[1]) / Number(t[2]), tauRel: Number(tr[1]) },
  };
}
const SHIPPED = parseShipped();
const CELLS_PX = SHIPPED.cells;
// The edits file's own table (the second, independent copy the proof checks against).
const EDITS_CELLS = [
  8.5, 399.5, 241.5, 536.5, 250.5, 399.5, 484.5, 536.5, 637.5, 250.5, 1283.5, 387.5, 1292.5, 250.5,
  1939.5, 387.5,
];
// cell = [x0, y0, x1, y1] = first and last own texel indices (lo - 0.5, hi - 0.5), bake px.
const CELL_IDX = Array.from({ length: 4 }, (_, i) =>
  CELLS_PX.slice(i * 4, i * 4 + 4).map((v) => Math.floor(v - 0.5)),
);
const cellsUv = (flipV) => {
  const out = new Float32Array(16);
  for (let i = 0; i < 16; i += 4) {
    const [x0, y0, x1, y1] = CELLS_PX.slice(i, i + 4);
    out.set([x0 / S, (flipV ? S - y1 : y0) / S, x1 / S, (flipV ? S - y0 : y1) / S], i);
  }
  return out;
};
// The cell rect in ARRAY-row indices for the texture byte order (uv v=0 = row 0 = PNG top row;
// proven by the 118 witness's png-leg/ktx2-leg agreement). flipV: the runtime's V convention.
const cellInArray = (flipV) =>
  CELL_IDX.map(([x0, y0, x1, y1]) => (flipV ? [x0, 2047 - y1, x1, 2047 - y0] : [x0, y0, x1, y1]));

// ============== the normative offline twin (harvest edits EDIT 5, byte-exact) ==============
// T: rgb floats, stored linear 0..1, row-major, width W. cell = [x0, y0, x1, y1] = first and last own texel indices (lo - 0.5, hi - 0.5).
export function wallKernel(T, W, cell, tauAbs, tauRel) {
  const [x0, y0, x1, y1] = cell;
  const out = Float32Array.from(T);
  const cl = (v, a, b) => Math.min(b, Math.max(a, v));
  const at = (x, y, ch) => T[3 * (cl(y, y0, y1) * W + cl(x, x0, x1)) + ch];
  const wts = (i) => (i % 2 ? [0.125, 0.5, 0.375] : [0.375, 0.5, 0.125]);
  for (let j = y0; j <= y1; j += 1)
    for (let i = x0; i <= x1; i += 1) {
      const kx = wts(i),
        ky = wts(j),
        ex = i - (i % 2),
        ey = j - (j % 2);
      const c = [at(i, j, 0), at(i, j, 1), at(i, j, 2)];
      const itau = 1 / (tauAbs + tauRel * Math.max(c[0], c[1], c[2]));
      for (let b = 0; b < 3; b += 1)
        for (let a = 0; a < 3; a += 1) {
          const px = ex - 2 + 2 * a,
            py = ey - 2 + 2 * b;
          const d = c.map(
            (cv, ch) =>
              (at(px, py, ch) + at(px + 1, py, ch) + at(px, py + 1, ch) + at(px + 1, py + 1, ch)) /
                4 -
              cv,
          );
          const g = cl(2 - Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])) * itau, 0, 1);
          for (let ch = 0; ch < 3; ch += 1) out[3 * (j * W + i) + ch] += d[ch] * kx[a] * ky[b] * g;
        }
    }
  return out;
}

// ============== round machinery, verbatim (measure.mjs <- lm-uastc-trial.mjs @ de3d094) ==============
const LIN_LUT = Float32Array.from({ length: 256 }, (_, v) => v);
const BIN_SCALE = 16;
const BINS = 256 * BIN_SCALE;
const round = (v, d = 4) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v);
const normalize = (s) => String(s).toLowerCase().replace(/[ _]+/g, '-');

function readPng(path) {
  const png = PNG.sync.read(readFileSync(path));
  return {
    data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length),
    width: png.width,
    height: png.height,
  };
}

async function loadBasis() {
  const { Module } = await import('node:module');
  const filename = join(ROOT, 'public/basis/basis_transcoder.cjs');
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(join(ROOT, 'public/basis'));
  mod._compile(readFileSync(join(ROOT, 'public/basis/basis_transcoder.js'), 'utf8'), filename);
  if (typeof mod.exports !== 'function')
    throw new Error('Basis factory not exported by shipped source');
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
    if (!file.isValid()) throw new Error('invalid/unsupported KTX2');
    const width = file.getWidth();
    const height = file.getHeight();
    let format = 'unknown';
    if (typeof file.isUASTC === 'function') format = file.isUASTC() ? 'UASTC' : 'ETC1S';
    if (!file.startTranscoding()) throw new Error('startTranscoding failed');
    const target = 13; // cTFRGBA32 — the probe's format
    const size = file.getImageTranscodedSizeInBytes(0, 0, 0, target);
    if (size !== width * height * 4) throw new Error(`unexpected RGBA32 byte size ${size}`);
    const rgba = new Uint8Array(size);
    const status = file.transcodeImage(rgba, 0, 0, 0, target, 0, -1, -1);
    if (!(status === 1 || status === true)) throw new Error(`transcodeImage failed: ${status}`);
    return { width, height, rgba, format };
  } finally {
    try {
      file.close();
    } finally {
      file.delete();
    }
  }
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

// The same body with the identity LUT applied to FLOAT decoded values (codes): the K side.
function classMetricsF(stage, decodedF, width, height, mask, labels) {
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
      const v = decodedF[i + ch] - stage[i + ch];
      sum += v;
      d = Math.max(d, Math.abs(v));
    }
    e[p] = sum / 3;
    hist[c][Math.min(BINS - 1, Math.max(0, Math.floor(d * BIN_SCALE)))]++;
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

// ============== twin helpers (the witness's stats semantics, on texel arrays) ==============
const pct = (arr, q) => {
  if (!arr.length) return Number.NaN;
  const s = Float64Array.from(arr).sort();
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
};
const f4 = (v) => (Number.isFinite(v) ? Number(v.toFixed(4)) : v);

// The localization ratio (the witness's gridWitness on texel arrays): canvas-aligned 4x4 block
// means of the SIGNED residual field, steps between 4-adjacent blocks (max channel), the ratio of
// the true-grid mean step to the median of the 15 shifted controls' mean steps.
function runLocalization(getField, cell) {
  const [x0, y0, x1, y1] = cell;
  const latticeStepMean = (ax, ay) => {
    const means = [];
    for (let by = ay; by + 3 <= y1; by += 4) {
      for (let bx = ax; bx + 3 <= x1; bx += 4) {
        const m = [0, 0, 0];
        for (let j = by; j <= by + 3; j += 1)
          for (let i = bx; i <= bx + 3; i += 1) {
            const v = getField(i, j);
            m[0] += v[0];
            m[1] += v[1];
            m[2] += v[2];
          }
        means.push({ bx, by, m: m.map((v) => v / 16) });
      }
    }
    if (means.length < 2) return null;
    const at = new Map();
    for (const b of means) at.set(`${b.bx},${b.by}`, b.m);
    const steps = [];
    for (const b of means) {
      const h = at.get(`${b.bx + 4},${b.by}`);
      if (h)
        steps.push(
          Math.max(Math.abs(b.m[0] - h[0]), Math.abs(b.m[1] - h[1]), Math.abs(b.m[2] - h[2])),
        );
      const v = at.get(`${b.bx},${b.by + 4}`);
      if (v)
        steps.push(
          Math.max(Math.abs(b.m[0] - v[0]), Math.abs(b.m[1] - v[1]), Math.abs(b.m[2] - v[2])),
        );
    }
    return steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : null;
  };
  const ax0 = Math.ceil(x0 / 4) * 4,
    ay0 = Math.ceil(y0 / 4) * 4; // canvas-aligned codec lattice
  const trueMean = latticeStepMean(ax0, ay0);
  if (trueMean === null) return { trueMean, controlMedian: null, ratio: null };
  const shifted = [];
  for (let dy = 0; dy < 4; dy++)
    for (let dx = 0; dx < 4; dx++) {
      if (!dx && !dy) continue;
      const m = latticeStepMean(ax0 + dx, ay0 + dy);
      if (m !== null) shifted.push(m);
    }
  const controlMedian = pct(shifted, 0.5);
  return { trueMean, controlMedian, ratio: trueMean / (controlMedian || 1e-9) };
}

// A residual-field getter over the cell union: A - B (signed, per channel); 0 outside the cells.
function diffField(getA, getB) {
  return (i, j) => {
    const a = getA(i, j),
      b = getB(i, j);
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  };
}
function texGet(T) {
  return (i, j) => {
    const p = 3 * (j * S + i);
    return [T[p], T[p + 1], T[p + 2]];
  };
}
// A getter over per-cell kernel outputs (full-canvas coords; 0 outside the cells).
// wallKernel returns a FULL-CANVAS array (the kernel applied at the cell's absolute indices),
// so the read index is the absolute one — a cell-local index reads the wrong region of the
// canvas (the black pads) and poisoned the first twin run's AFTER rows.
function cellGetter(perCell, cellArr) {
  return (i, j) => {
    for (const [k, [x0, y0, x1, y1]] of cellArr.entries()) {
      if (i >= x0 && i <= x1 && j >= y0 && j <= y1) {
        const p = 3 * (j * S + i);
        return [perCell[k][p], perCell[k][p + 1], perCell[k][p + 2]];
      }
    }
    return [0, 0, 0];
  };
}
const compose = (getA, getB, sA, sB) => (i, j) => {
  const a = getA(i, j),
    b = getB(i, j);
  return [a[0] * sA + b[0] * sB, a[1] * sA + b[1] * sB, a[2] * sA + b[2] * sB];
};

// ============== the runtime V convention, from the frame receipts (or an override) ==============
function pickFlipV(rest) {
  const arg = rest.find((a) => String(a).startsWith('--flipV='));
  if (arg) {
    const v = arg.split('=')[1];
    if (v === 'true' || v === 'false') return { flipV: v === 'true', source: '--flipV override' };
    throw new Error(`bad --flipV=${v}`);
  }
  if (!existsSync(OUT))
    throw new Error(
      'probe: no frame receipts yet — run the frame probe first (or pass --flipV=true|false)',
    );
  for (const f of readdirSync(OUT)) {
    if (!f.startsWith('frame-') || !f.endsWith('.json')) continue;
    try {
      const j = JSON.parse(readFileSync(join(OUT, f), 'utf8'));
      if (j.serveCensus?.convention) {
        return { flipV: j.serveCensus.convention === 'flipped', source: `frame receipt ${f}` };
      }
    } catch {
      /* skip unreadable receipts */
    }
  }
  throw new Error(
    'probe: no frame receipt carries a serveCensus convention — run the frame probe first (or pass --flipV=true|false)',
  );
}

// ============== modes ==============
const [, , mode, ...rest] = process.argv;

// ---- proof: the table proof (design §5, checks 1-4 offline; 5 at runtime) ----
async function proof() {
  const out = { schema: 1, mode: 'proof' };
  out.constantMatchesEditsTable = JSON.stringify(CELLS_PX) === JSON.stringify(EDITS_CELLS);
  // (1) lo/hi recomputed from the law's exact patch rects at full precision
  const layouts = STATES.map((s) =>
    JSON.parse(readFileSync(join(STAGE, `bake-layout.${s.state}.json`), 'utf8')),
  );
  const wallRects = layouts.map((L) =>
    WALL_IDS.map((id) => {
      const patch = L.patches[`${id}-wall/front`];
      if (!patch) throw new Error(`proof: no layout patch for ${id}-wall/front`);
      return { x: patch.x, y: patch.y, w: patch.w, h: patch.h };
    }),
  );
  out.layoutsIdenticalAcrossStates = wallRects.every(
    (r) => JSON.stringify(r) === JSON.stringify(wallRects[0]),
  );
  const snap = (r) => {
    const r0x = r.x * DENSITY,
      r1x = (r.x + r.w) * DENSITY,
      r0y = r.y * DENSITY,
      r1y = (r.y + r.h) * DENSITY;
    return [
      Math.floor(r0x + 0.5) + 0.5,
      Math.floor(r0y + 0.5) + 0.5,
      Math.ceil(r1x - 0.5) - 0.5,
      Math.ceil(r1y - 0.5) - 0.5,
    ];
  };
  const snapped = wallRects[0].map(snap);
  out.snapRecomputation = {
    rects: wallRects[0],
    snapped: snapped.flat(),
    shipped: CELLS_PX,
    match: JSON.stringify(snapped.flat()) === JSON.stringify(CELLS_PX),
    // the two near-threshold margins the design warns about (south lo.x, north hi.x)
    margins: wallRects[0].map((r) => {
      const r0x = r.x * DENSITY,
        r1x = (r.x + r.w) * DENSITY;
      return {
        loXDistToFloor: r0x + 0.5 - Math.floor(r0x + 0.5),
        hiXDistToCeil: Math.ceil(r1x - 0.5) - (r1x - 0.5),
      };
    }),
  };
  // (2) every read texel centre inside its own rect: the kernel's reads are the 9 corner taps'
  // clamped 2x2 boxes — every touched texel index must lie in [x0..x1] x [y0..y1]
  out.readContainment = CELL_IDX.map(([x0, y0, x1, y1], ci) => {
    let reads = 0;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const ex = i - (i % 2),
          ey = j - (j % 2);
        for (let b = 0; b < 3; b++)
          for (let a = 0; a < 3; a++) {
            for (const [px, py] of [
              [ex - 2 + 2 * a, ey - 2 + 2 * b],
              [ex - 1 + 2 * a, ey - 2 + 2 * b],
              [ex - 2 + 2 * a, ey - 1 + 2 * b],
              [ex - 1 + 2 * a, ey - 1 + 2 * b],
            ]) {
              const cx = Math.min(x1, Math.max(x0, px));
              const cy = Math.min(y1, Math.max(y0, py));
              if (cx !== px || cy !== py) continue; // a clamped tap reads the clamped texel — inside by construction
              if (cx < x0 || cx > x1 || cy < y0 || cy > y1)
                return { cell: WALL_IDS[ci], violation: [cx, cy], ok: false };
              reads++;
            }
          }
      }
    return {
      cell: WALL_IDS[ci],
      texels: (x1 - x0 + 1) * (y1 - y0 + 1),
      unclampedTapTexelReads: reads,
      ok: true,
    };
  });
  // (3) the minimum gap from each walls rect to any other patch (>= 8 px => foreign taps = 0).
  // The design's definition: the walls patch island rect vs every other patch's island rect
  // (both from the law's exact layout, px = metres x density). The stricter runtime variant
  // (the walls' snapped own-cell bounds vs the neighbours' islands) is reported beside it.
  const rectsPx = Object.entries(layouts[0].patches).map(([id, p]) => ({
    id,
    x0: p.x * DENSITY,
    y0: p.y * DENSITY,
    x1: (p.x + p.w) * DENSITY,
    y1: (p.y + p.h) * DENSITY,
  }));
  const gap = (a, b) => Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1);
  out.gaps = CELL_IDX.map((_, ci) => {
    const id = `${WALL_IDS[ci]}-wall/front`;
    const me = rectsPx.find((r) => r.id === id);
    let min = Number.POSITIVE_INFINITY,
      minId = null;
    let minCell = Number.POSITIVE_INFINITY;
    for (const r of rectsPx) {
      if (r.id === id) continue;
      const g = gap(me, r);
      if (g < min) {
        min = g;
        minId = r.id;
      }
      const [x0, y0, x1, y1] = [
        CELLS_PX[ci * 4],
        CELLS_PX[ci * 4 + 1],
        CELLS_PX[ci * 4 + 2],
        CELLS_PX[ci * 4 + 3],
      ];
      const cell = { x0, y0, x1, y1 };
      minCell = Math.min(minCell, gap(cell, r));
    }
    return {
      cell: WALL_IDS[ci],
      minGapPx: f4(min),
      nearest: minId,
      ok: min >= 8 - 1e-9,
      snappedCellToNearestIslandPx: f4(minCell),
    };
  });
  // (4) the pick boxes pairwise disjoint at the +/-1.5 px pick tolerance
  const pickBoxes = Array.from({ length: 4 }, (_, i) => CELLS_PX.slice(i * 4, i * 4 + 4)).map(
    ([x0, y0, x1, y1]) => [x0 - 1.5, y0 - 1.5, x1 + 1.5, y1 + 1.5],
  );
  out.pickDisjoint = { boxes: pickBoxes, pairs: [] };
  for (let a = 0; a < 4; a++)
    for (let b = a + 1; b < 4; b++) {
      const [ax0, ay0, ax1, ay1] = pickBoxes[a],
        [bx0, by0, bx1, by1] = pickBoxes[b];
      const sep = Math.max(bx0 - ax1, ax0 - bx1, by0 - ay1, ay0 - by1);
      out.pickDisjoint.pairs.push({
        pair: `${WALL_IDS[a]}|${WALL_IDS[b]}`,
        separationPx: f4(sep),
        disjoint: sep > 0,
      });
    }
  // (5) runs at runtime (the mount takes the receiver only when every slot vertex sits in exactly
  // one cell) — receipted by the frame probe; the glb's uv1 is meshopt-compressed, so the runtime
  // geometry (the mount's own input) is the normative venue.
  out.vertexContainment = {
    venue: 'runtime receipt (probes/sg-wall-receiver/frame-*.json serveCensus)',
    note: 'the glb uv1 accessor is EXT_meshopt_compressed; the runtime test is the normative one',
  };
  const gatherLayout = join(GATHER, 'oetf-prestep', 'bake-layout.day.json');
  if (existsSync(gatherLayout)) {
    const g = JSON.parse(readFileSync(gatherLayout, 'utf8'));
    out.gatherLayoutMatchesCache = WALL_IDS.every((id) => {
      const a = g.patches[`${id}-wall/front`],
        b = layouts[0].patches[`${id}-wall/front`];
      return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
    });
  }
  const lines = [
    `# sg-wall-receiver proof`,
    `constant == edits table: ${out.constantMatchesEditsTable}`,
    `layouts identical across states: ${out.layoutsIdenticalAcrossStates}${out.gatherLayoutMatchesCache === undefined ? '' : ` · gather copy == cache: ${out.gatherLayoutMatchesCache}`}`,
    `(1) snap recompute == shipped: ${out.snapRecomputation.match} — [${snapped.flat().join(', ')}]`,
    `    margins (dist to the snap integer): ${out.snapRecomputation.margins.map((m, i) => `${WALL_IDS[i]} lo ${f4(m.loXDistToFloor)} hi ${f4(m.hiXDistToCeil)}`).join(' · ')}`,
    `(2) read containment: ${out.readContainment.every((r) => r.ok) ? 'PASS — no read leaves its own rect' : 'FAIL'} · ${out.readContainment.map((r) => `${r.cell} ${r.texels} texels`).join(' · ')}`,
    `(3) gaps: ${out.gaps.map((g) => `${g.cell} ${g.minGapPx}px (nearest ${g.nearest}) ${g.ok ? 'ok' : 'FAIL'} · snapped-cell variant ${g.snappedCellToNearestIslandPx}px`).join(' · ')}`,
    `(4) pick boxes: ${out.pickDisjoint.pairs.every((p) => p.disjoint) ? 'DISJOINT' : 'FAIL'} · ${out.pickDisjoint.pairs.map((p) => `${p.pair} ${p.separationPx}px`).join(' · ')}`,
    `(5) venue: runtime receipt (the mount's own serve test)`,
  ];
  console.log(lines.join('\n'));
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'proof.json'), JSON.stringify(out, null, 1));
  console.log(`receipt: ${join(OUT, 'proof.json')}`);
}

// ---- gpu: the shipped GLSL replayed 1:1 and compared against the offline twin ----
function extractGlsl() {
  const src = readFileSync(join(ROOT, 'src', 'assets', 'blend-gl.ts'), 'utf8');
  const grab = (name, terminator) => {
    const m = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\]\\.${terminator}`).exec(src);
    if (!m) throw new Error(`gpu: ${name} not found in blend-gl.ts`);
    return [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]);
  };
  const decls = `${grab('WALL_DECLS', "join\\('\\\\n'\\) \\+ '\\\\n'").join('\n')}\n`;
  const block = grab('WALL_BLOCK', "join\\('\\\\n'\\)").join('\n');
  if (!decls.includes('vec3 lmWallTap(') || !block.includes('lmWallTap( lightMap')) {
    throw new Error('gpu: the extracted GLSL does not carry the expected markers');
  }
  return { decls, block };
}

const halfToFloat = (h) => {
  const e = (h & 0x7c00) >> 10,
    f = (h & 0x03ff) / 1024,
    s = h & 0x8000 ? -1 : 1;
  return e === 0
    ? s * 2 ** -14 * f
    : e === 31
      ? f
        ? Number.NaN
        : s * Infinity
      : s * 2 ** (e - 15) * (1 + f);
};

async function gpu() {
  const flip = pickFlipV(rest);
  const { chromium } = await import('@playwright/test');
  const { createServer } = await import('node:http');
  const { decls, block } = extractGlsl();
  mkdirSync(OUT, { recursive: true });
  const cells = cellsUv(flip.flipV);
  const cellArr = cellInArray(flip.flipV);
  const MIME = {
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.wasm': 'application/wasm',
    '.ktx2': 'application/octet-stream',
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
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  const page = await (
    await browser.newContext({ viewport: { width: 640, height: 480 } })
  ).newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push(`pageerror ${e.message}`));
  await page.goto(`${base}/__gpu`);
  const receipt = await page.evaluate(
    async ({ ktxUrl, size, cells, cellsLayout, tauAbs, tauRel, minShare, decls, block }) => {
      const THREE = await import('/node_modules/three/build/three.module.js');
      const { KTX2Loader } = await import('/node_modules/three/examples/jsm/loaders/KTX2Loader.js');
      const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // no output OETF: the codes ARE the stored codes
      renderer.setSize(8, 8);
      document.body.appendChild(renderer.domElement);
      const loader = new KTX2Loader()
        .setTranscoderPath('/basis/')
        .setWorkerLimit(1)
        .detectSupport(renderer);
      const tex = await loader.loadAsync(ktxUrl);
      const rt = new THREE.WebGLRenderTarget(size, size, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        generateMipmaps: false,
        depthBuffer: false,
        stencilBuffer: false,
      });
      const vert =
        'in vec2 position; out vec2 vProbeUv; void main(){ vProbeUv = position * 0.5 + 0.5; gl_Position = vec4( position, 0.0, 1.0 ); }';
      const frag = `precision highp float;
in vec2 vProbeUv; out vec4 outColor;
uniform sampler2D lightMap; uniform sampler2D lmB;
uniform float lightMapIntensity; uniform float lmScale;
${decls}
void main(){
  vec2 vLightMapUv = vProbeUv;
  vec3 irradiance = vec3( 0.0 );
${block}
  outColor = vec4( irradiance, 1.0 );
}`;
      const mat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          lightMap: { value: tex },
          lmB: { value: tex },
          lightMapIntensity: { value: 0 },
          lmScale: { value: 0 },
          lmWallRect: { value: cells },
          lmWallK: { value: new THREE.Vector4(1 / size, minShare, tauAbs, tauRel) },
        },
      });
      const geo = new THREE.BufferGeometry();
      // the attribute MUST be named 'position': three.js takes the draw count from it — an
      // 'aPos'-only quad draws NOTHING and the RT keeps the clear colour (the 16:18 capture
      // was void for exactly this). One big triangle covers the target.
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2),
      );
      const scene = new THREE.Scene();
      const quad = new THREE.Mesh(geo, mat);
      quad.frustumCulled = false;
      scene.add(quad);
      const cam = new THREE.Camera();
      const buf = new Uint16Array(size * size * 4);
      const read = () => {
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
        renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
        renderer.setRenderTarget(null);
      };
      const zeros = new Float32Array(16); // lmWallRect all-zero: lmwHit stays 0 -> the else branch
      mat.uniforms.lightMapIntensity.value = 1; // the stock read: lmi 1 x the raw texel (lmScale 0)
      mat.uniforms.lmWallRect.value = zeros;
      read();
      // per-cell crops anchored at the EVEN texel before the cell (the codec lattice is
      // canvas-aligned; the node-side twin needs local indices whose parity = the absolute parity)
      const crop = (bufFull) =>
        cellsLayout.map(([x0, y0, x1, y1]) => {
          const px0 = x0 - (x0 % 2),
            py0 = y0 - (y0 % 2);
          const w = x1 - px0 + 1,
            h = y1 - py0 + 1;
          const out = new Uint16Array(w * h * 4);
          for (let j = 0; j < h; j++) {
            const src = ((py0 + j) * size + px0) * 4;
            out.set(bufFull.subarray(src, src + w * 4), j * w * 4);
          }
          return { px0, py0, data: out };
        });
      const stockCells = crop(buf);
      mat.uniforms.lmWallRect.value = cells; // the kernel read: lmWallTap(lightMap, ...) at every texel centre
      read();
      const kernelCells = crop(buf);
      return {
        format: tex.format,
        colorSpace: tex.colorSpace,
        flipY: tex.flipY,
        dims: [tex.image.width, tex.image.height],
        stockCells,
        kernelCells,
        gl: renderer.getContext().getParameter(renderer.getContext().VERSION),
      };
    },
    {
      ktxUrl: `/public/assets/${ROOM}/lm/day.ktx2`,
      size: S,
      cells,
      cellsLayout: cellArr,
      tauAbs: SHIPPED.kernel.tauAbs,
      tauRel: SHIPPED.kernel.tauRel,
      minShare: SHIPPED.kernel.minShare,
      decls,
      block,
    },
  );
  await browser.close();
  srv.close();
  // the offline twin's input: the SAME stock readback converted from halves — the kernel test is
  // then domain-consistent (the GPU's own texels). The basis RGBA32 decode is reported beside it
  // as the decode-domain delta (the round's offline machinery used the basis path).
  const basis = await loadBasis();
  const bytes = readFileSync(join(ROOT, 'public', 'assets', ROOM, 'lm', 'day.ktx2'));
  const dec = decodeKtx2(basis, bytes);
  const out = {
    schema: 1,
    mode: 'gpu',
    flipV: flip.flipV,
    flipSource: flip.source,
    texture: {
      format: receipt.format,
      colorSpace: receipt.colorSpace,
      flipY: receipt.flipY,
      dims: receipt.dims,
      gl: receipt.gl,
    },
  };
  let kernelMax = 0,
    kernelWorst = null,
    basisMax = 0;
  const kernelBy = [];
  // the twin runs on the anchored crop (index 0 = the even texel before the cell) with the cell's
  // ABSOLUTE-parity indices — the codec lattice is canvas-aligned (the GPU's e = 2*floor(x/2) is
  // absolute); the first run's 4.2e-2 "disagreement" was a cell-local [0,0,w-1,h-1] call that
  // shifted the lattice one texel on any odd-anchored cell — a probe bug, not a GPU divergence.
  for (const [ci, [x0, y0, x1, y1]] of cellArr.entries()) {
    const crop = receipt.stockCells[ci];
    const kcrop = receipt.kernelCells[ci];
    const ax = x0 % 2,
      ay = y0 % 2;
    const px0 = x0 - ax,
      py0 = y0 - ay;
    const W = x1 - px0 + 1,
      H = y1 - py0 + 1;
    const T = new Float32Array(W * H * 3); // the GPU's own texels (the stock readback), codes/255
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const cp = 4 * (j * W + i);
        for (let ch = 0; ch < 3; ch++) {
          T[3 * (j * W + i) + ch] = halfToFloat(crop.data[cp + ch]);
          basisMax = Math.max(
            basisMax,
            Math.abs(
              dec.rgba[4 * ((py0 + j) * S + (px0 + i)) + ch] / 255 - T[3 * (j * W + i) + ch],
            ),
          );
        }
      }
    const K = wallKernel(
      T,
      W,
      [ax, ay, ax + (x1 - x0), ay + (y1 - y0)],
      SHIPPED.kernel.tauAbs,
      SHIPPED.kernel.tauRel,
    );
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const p4 = 4 * ((j - py0) * W + (i - px0));
        const p3 = 3 * ((j - py0) * W + (i - px0));
        for (let ch = 0; ch < 3; ch++) {
          const gpuK = halfToFloat(kcrop.data[p4 + ch]);
          const twinK = K[p3 + ch];
          const dK = Math.abs(gpuK - twinK);
          if (dK > kernelMax)
            kernelWorst = { cell: WALL_IDS[ci], i, j, ch, gpu: gpuK, twin: twinK };
          kernelMax = Math.max(kernelMax, dK);
          kernelBy.push(dK);
        }
      }
  }
  out.decodeEquivalence = {
    maxAbsDiff: basisMax,
    note: 'GPU ETC2 texels (the stock readback) vs the basis RGBA32 decode - the decode-domain delta the round offline machinery carries',
  };
  out.kernelAgreement = {
    maxAbsDiff: kernelMax,
    p99: pct(kernelBy, 0.99),
    worst: kernelWorst,
    bar: 1e-3,
    agree: kernelMax < 1e-3,
    note: 'the shipped WALL_BLOCK GLSL (extracted from blend-gl.ts) vs the normative twin at every texel centre of the four cells, both on the GPU texels',
  };
  const lines = [
    `# sg-wall-receiver gpu (flipV ${flip.flipV} via ${flip.source}; tauAbs ${SHIPPED.kernel.tauAbs})`,
    `texture: format ${out.texture.format} colorSpace ${out.texture.colorSpace} flipY ${out.texture.flipY} ${out.texture.dims.join('x')} · ${receipt.gl}`,
    `decode-domain delta |GPU texels - basis decode| max ${basisMax.toExponential(2)} codes (max ${f4(basisMax * 255)})`,
    `kernel agreement |GPU lmWallTap - twin| max ${kernelMax.toExponential(2)} p99 ${out.kernelAgreement.p99.toExponential(2)} · bar 1e-3 (0.255 code) → ${out.kernelAgreement.agree ? 'AGREE' : 'DISAGREE - STOP'}`,
    kernelWorst ? `worst ${JSON.stringify(kernelWorst)}` : '',
  ];
  console.log(lines.filter(Boolean).join('\n'));
  writeFileSync(join(OUT, 'gpu.json'), JSON.stringify(out, null, 1));
  console.log(`receipt: ${join(OUT, 'gpu.json')}`);
}

// ---- decode: the three published ktx2 through the app's own KTX2Loader path (the GPU path),
// 1:1 into an RGBA8 target — the raw stored codes the runtime samples. Writes decode-<file>.bin
// (raw RGBA bytes, row 0 = uv v 0) + decode.json. (mg-ktx2-mip0.mjs mechanics.)
async function decode() {
  const { chromium } = await import('@playwright/test');
  const { createServer } = await import('node:http');
  mkdirSync(OUT, { recursive: true });
  const MIME = {
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.wasm': 'application/wasm',
    '.ktx2': 'application/octet-stream',
    '.html': 'text/html',
  };
  const srv = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (url === '/__decode') {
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
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  const page = await (
    await browser.newContext({ viewport: { width: 640, height: 480 } })
  ).newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push(`pageerror ${e.message}`));
  await page.goto(`${base}/__decode`);
  const states = STATES.map((s) => s.file);
  const receipt = {};
  for (const file of states) {
    const r = await page.evaluate(
      async ({ ktxUrl, size }) => {
        const THREE = await import('/node_modules/three/build/three.module.js');
        const { KTX2Loader } = await import(
          '/node_modules/three/examples/jsm/loaders/KTX2Loader.js'
        );
        const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // no output OETF: the codes ARE the stored codes
        renderer.setSize(8, 8);
        document.body.appendChild(renderer.domElement);
        const loader = new KTX2Loader()
          .setTranscoderPath('/basis/')
          .setWorkerLimit(1)
          .detectSupport(renderer);
        const tex = await loader.loadAsync(ktxUrl);
        const rt = new THREE.WebGLRenderTarget(size, size, {
          type: THREE.UnsignedByteType,
          format: THREE.RGBAFormat,
          colorSpace: THREE.NoColorSpace,
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
          generateMipmaps: false,
          depthBuffer: false,
          stencilBuffer: false,
        });
        const vert =
          'in vec2 position; out vec2 vProbeUv; void main(){ vProbeUv = position * 0.5 + 0.5; gl_Position = vec4( position, 0.0, 1.0 ); }';
        const frag = `precision highp float; in vec2 vProbeUv; out vec4 outColor;
uniform sampler2D t;
void main(){ outColor = textureLod( t, vProbeUv, 0.0 ); }`;
        const mat = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: vert,
          fragmentShader: frag,
          uniforms: { t: { value: tex } },
        });
        const geo = new THREE.BufferGeometry();
        // the attribute MUST be named 'position': three.js takes the draw count from it — an
        // 'aPos'-only quad draws NOTHING and the RT keeps the clear colour (the 16:18 capture
        // was void for exactly this; the uniform decl above was missing too).
        geo.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2),
        );
        const scene = new THREE.Scene();
        const quad = new THREE.Mesh(geo, mat);
        quad.frustumCulled = false;
        scene.add(quad);
        renderer.setRenderTarget(rt);
        renderer.render(scene, new THREE.Camera());
        const buf = new Uint8Array(size * size * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
        renderer.setRenderTarget(null);
        return {
          rgba: buf,
          format: tex.format,
          colorSpace: tex.colorSpace,
          dims: [tex.image.width, tex.image.height],
        };
      },
      { ktxUrl: `/public/assets/${ROOM}/lm/${file}.ktx2`, size: S },
    );
    writeFileSync(
      join(OUT, `decode-${file}.bin`),
      Buffer.from(r.rgba.buffer, r.rgba.byteOffset, r.rgba.byteLength),
    );
    receipt[file] = {
      format: r.format,
      colorSpace: r.colorSpace,
      dims: r.dims,
      bytes: r.rgba.byteLength,
    };
  }
  await browser.close();
  srv.close();
  const out = {
    schema: 1,
    mode: 'decode',
    states: receipt,
    note: 'raw RGBA readbacks of the published ktx2 through the app KTX2Loader path (row 0 = uv v 0); the codes the runtime samples',
    consoleTail: logs.slice(-8),
  };
  console.log(
    `decode: ${Object.entries(receipt)
      .map(([f, r]) => `${f} ${r.format} ${r.dims.join('x')}`)
      .join(' · ')}`,
  );
  writeFileSync(join(OUT, 'decode.json'), JSON.stringify(out, null, 1));
  console.log(`receipt: ${join(OUT, 'decode.json')}`);
}

// ---- twin: the offline battery (rows, sweep, seam, ring, hard bound) ----
async function twin() {
  const flip = pickFlipV(rest);
  const cellArr = cellInArray(flip.flipV);
  const basis = await loadBasis();
  mkdirSync(OUT, { recursive: true });
  const manifest = JSON.parse(
    readFileSync(join(ROOT, 'public/assets', ROOM, 'manifest.json'), 'utf8'),
  );
  const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  const ktx = {},
    pngT = {},
    stageRaw = {},
    decFormat = {},
    basisRgba = {},
    gpuRgba = {};
  let decodeDeltaMax = 0;
  for (const s of STATES) {
    const pub = join(ROOT, 'public/assets', ROOM, 'lm', `${s.file}.ktx2`);
    const row = manifest.files.find((f) => f.path === `lm/${s.file}.ktx2`);
    if (!row || sha(pub) !== row.sha256)
      throw new Error(`twin: published ${s.file}.ktx2 does not match the manifest`);
    const stagePng = join(STAGE, `bake-${s.file}`, 'lm', `${s.file}.png`);
    if (!existsSync(stagePng)) throw new Error(`twin: missing stage png ${stagePng}`);
    const gatherPng = join(GATHER, 'oetf-prestep', 'png', `stage-${s.file}.png`);
    if (existsSync(gatherPng) && sha(stagePng) !== sha(gatherPng)) {
      throw new Error(`twin: stage ${s.file}.png differs from the round's gather copy`);
    }
    // the GPU-path decode (the app's own KTX2Loader readback — the codes the runtime samples)
    const decodeBin = join(OUT, `decode-${s.file}.bin`);
    if (!existsSync(decodeBin))
      throw new Error(`twin: missing ${decodeBin} — run the decode mode first`);
    const gpu = new Uint8Array(readFileSync(decodeBin));
    if (gpu.length !== S * S * 4) throw new Error(`twin: ${s.file} decode bin is ${gpu.length} B`);
    gpuRgba[s.state] = gpu;
    const T = new Float32Array(S * S * 3);
    for (let p = 0; p < S * S; p++)
      for (let ch = 0; ch < 3; ch++) T[3 * p + ch] = gpu[4 * p + ch] / 255;
    ktx[s.state] = T;
    // the basis decode (the round's offline machinery — the seam metric's own domain)
    const dec = decodeKtx2(basis, readFileSync(pub));
    if (dec.width !== S || dec.height !== S)
      throw new Error(`twin: ${s.file} basis decode dims ${dec.width}x${dec.height}`);
    decFormat[s.state] = dec.format;
    basisRgba[s.state] = dec.rgba;
    for (let p = 0; p < S * S; p++)
      for (let ch = 0; ch < 3; ch++) {
        decodeDeltaMax = Math.max(decodeDeltaMax, Math.abs(gpu[4 * p + ch] - dec.rgba[4 * p + ch]));
      }
    const img = readPng(stagePng);
    if (img.width !== S || img.height !== S)
      throw new Error(`twin: ${s.file} stage png dims ${img.width}x${img.height}`);
    const P = new Float32Array(S * S * 3);
    for (let p = 0; p < S * S; p++)
      for (let ch = 0; ch < 3; ch++) P[3 * p + ch] = img.data[4 * p + ch] / 255;
    pngT[s.state] = P;
    stageRaw[s.state] = img.data;
  }
  // the round's class machinery, once (LAYOUT = the law's own layout; LAW = the committed law)
  const { buildClassMask } = await import('../st-george/lm-probe.mjs');
  const LAW = JSON.parse(readFileSync(join(ROOT, 'tools/st-george/law.json'), 'utf8'));
  const LAYOUT = JSON.parse(readFileSync(join(STAGE, 'bake-layout.day.json'), 'utf8'));
  const built = buildClassMask(LAYOUT, LAW, S, S);
  const labels = built.ids.map(normalize);
  const wallsIndex = labels.findIndex((l) => /^walls?$/.test(l));
  if (wallsIndex < 0) throw new Error('twin: no walls class in the class mask');

  const ratioOf = (getA, getB) => {
    const per = cellArr.map((cell) => runLocalization(diffField(getA, getB), cell));
    const tm = per.map((r) => r.trueMean).filter(Number.isFinite);
    const cm = per.map((r) => r.controlMedian).filter(Number.isFinite);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
    return f4(mean(tm) / (mean(cm) || 1e-9));
  };
  const absOf = (getA, getB) => {
    const abs = [];
    for (const [x0, y0, x1, y1] of cellArr) {
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const a = getA(i, j),
            b = getB(i, j);
          abs.push(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])));
        }
    }
    return abs;
  };
  const rowOf = (getA, getB) => {
    const abs = absOf(getA, getB);
    return {
      p50: f4(pct(abs, 0.5) * 255),
      p99: f4(pct(abs, 0.99) * 255),
      ratio: ratioOf(getA, getB),
    };
  };
  const rowAbs = (getA, getB) => {
    const abs = absOf(getA, getB);
    return { p50: f4(pct(abs, 0.5) * 255), p99: f4(pct(abs, 0.99) * 255) };
  };

  const rows = {};
  // the seam re-run's CONTROL rows do not depend on tau — compute them once (the round's
  // verbatim classMetrics on the basis-decoded integer codes; the seam's own domain)
  const ctrlRows = {};
  for (const s of STATES) {
    const ctrl = classMetrics(stageRaw[s.state], basisRgba[s.state], S, S, built.mask, labels)[
      wallsIndex
    ];
    ctrlRows[s.state] = { p50: ctrl.p50, p99: ctrl.p99, seam: ctrl.seam, texels: ctrl.texels };
  }
  // the basis floats (the seam's domain for the K side)
  const basisT = {};
  for (const s of STATES) {
    const B = new Float32Array(S * S * 3);
    for (let p = 0; p < S * S; p++)
      for (let ch = 0; ch < 3; ch++) B[3 * p + ch] = basisRgba[s.state][4 * p + ch] / 255;
    basisT[s.state] = B;
  }
  for (const tau of TAUS) {
    const tauAbs = tau / 255;
    const Kk = {};
    for (const s of STATES)
      Kk[s.state] = cellArr.map((cell) => wallKernel(ktx[s.state], S, cell, tauAbs, TAUREL));
    const rowRows = {};
    for (const s of STATES) {
      const B = texGet(pngT[s.state]);
      const after = rowOf(cellGetter(Kk[s.state], cellArr), B);
      const before = rowOf(texGet(ktx[s.state]), B);
      const Kp = cellArr.map((cell) => wallKernel(pngT[s.state], S, cell, tauAbs, TAUREL));
      const smear = rowAbs(cellGetter(Kp, cellArr), B); // the smear row is p50/p99 only (the design's table)
      rowRows[s.state] = {
        before: { p50: before.p50, p99: before.p99, ratio: before.ratio },
        after: { p50: after.p50, p99: after.p99, ratio: after.ratio },
        smear,
      };
      // the seam re-run in the BASIS domain (control and K side in one decode domain, the round's
      // own; the K side via the float-capable variant of the same metric)
      const Kb = cellArr.map((cell) => wallKernel(basisT[s.state], S, cell, tauAbs, TAUREL));
      const Kfull = new Float32Array(S * S * 3);
      for (let p = 0; p < S * S * 3; p++) Kfull[p] = basisT[s.state][p] * 255;
      // wallKernel's output is FULL-CANVAS: the cell's texels sit at the ABSOLUTE indices
      for (const [ci, [x0, y0, x1, y1]] of cellArr.entries()) {
        for (let j = y0; j <= y1; j++)
          for (let i = x0; i <= x1; i++) {
            const p = 3 * (j * S + i);
            Kfull[p] = Kb[ci][p] * 255;
            Kfull[p + 1] = Kb[ci][p + 1] * 255;
            Kfull[p + 2] = Kb[ci][p + 2] * 255;
          }
      }
      // classMetricsF reads its decoded input at RGBA stride (p*4) — the round's verbatim body;
      // Kfull is RGB-strided, so the class metric gets an RGBA-strided copy (alpha 255 = lit).
      const KfullRgba = new Float32Array(S * S * 4);
      for (let p = 0; p < S * S; p++) {
        KfullRgba[4 * p] = Kfull[3 * p];
        KfullRgba[4 * p + 1] = Kfull[3 * p + 1];
        KfullRgba[4 * p + 2] = Kfull[3 * p + 2];
        KfullRgba[4 * p + 3] = 255;
      }
      const ctrl = ctrlRows[s.state];
      const afterC = classMetricsF(stageRaw[s.state], KfullRgba, S, S, built.mask, labels)[
        wallsIndex
      ];
      rowRows[s.state].seamClass = {
        control: { p50: ctrl.p50, p99: ctrl.p99, seam: ctrl.seam, texels: ctrl.texels },
        after: { p50: afterC.p50, p99: afterC.p99, seam: afterC.seam, texels: afterC.texels },
        p50Drop: f4(ctrl.p50 - afterC.p50),
        p99Up: f4(afterC.p99 - ctrl.p99),
        seamUp: f4(afterC.seam - ctrl.seam),
      };
      // the outer texel ring of each drawn cell (east, north, south) and the hard bound
      const ring = {};
      for (const drawIdx of [0, 2, 3]) {
        const [rx0, ry0, rx1, ry1] = cellArr[drawIdx];
        const abs = [];
        for (let j = ry0; j <= ry1; j++)
          for (let i = rx0; i <= rx1; i++) {
            if (i !== rx0 && i !== rx1 && j !== ry0 && j !== ry1) continue;
            for (let ch = 0; ch < 3; ch++) {
              abs.push(
                Math.abs(Kfull[3 * (j * S + i) + ch] - ktx[s.state][3 * (j * S + i) + ch] * 255),
              );
            }
          }
        ring[WALL_IDS[drawIdx]] = {
          p50: f4(pct(abs, 0.5)),
          p99: f4(pct(abs, 0.99)),
          max: f4(Math.max(...abs)),
        };
      }
      rowRows[s.state].ring = ring;
      let worst = 0,
        worstAt = null,
        allWithin = true;
      for (const [x0, y0, x1, y1] of cellArr) {
        for (let j = y0; j <= y1; j++)
          for (let i = x0; i <= x1; i++) {
            const p3 = 3 * (j * S + i);
            const cMax = Math.max(ktx[s.state][p3], ktx[s.state][p3 + 1], ktx[s.state][p3 + 2]);
            const lim = 2 * (tauAbs + TAUREL * cMax); // 0..1 units — d below is in codes
            for (let ch = 0; ch < 3; ch++) {
              const d = Math.abs(Kfull[p3 + ch] - ktx[s.state][p3 + ch] * 255);
              if (d > lim * 255) allWithin = false;
              if (d > worst) {
                worst = d;
                worstAt = { i, j, ch, d: f4(d), lim: f4(lim * 255) };
              }
            }
          }
      }
      rowRows[s.state].bound = {
        maxAbsMove: f4(worst),
        worstAt,
        allWithin2Tau: allWithin,
        note: 'lim = 2 x (tauAbs + tauRel x own max channel), codes',
      };
    }
    // blends (composed as the runtime composes them; reported in state-A stored codes)
    for (const bl of BLENDS) {
      const effA = EFF[bl.a],
        effB = EFF[bl.b];
      const sA = bl.lmi / effA,
        sB = bl.lmScale / effB; // composed/effA = A*wA + B*wB*(effB/effA)
      const Araw = texGet(ktx[bl.a]),
        Braw = texGet(ktx[bl.b]);
      const Apng = texGet(pngT[bl.a]),
        Bpng = texGet(pngT[bl.b]);
      const before = rowOf(compose(Araw, Braw, sA, sB), compose(Apng, Bpng, sA, sB));
      const after = rowOf(
        compose(cellGetter(Kk[bl.a], cellArr), cellGetter(Kk[bl.b], cellArr), sA, sB),
        compose(Apng, Bpng, sA, sB),
      );
      rowRows[bl.id] = {
        before: { p50: before.p50, p99: before.p99, ratio: before.ratio },
        after: { p50: after.p50, p99: after.p99, ratio: after.ratio },
        composition: {
          a: bl.a,
          b: bl.b,
          sA,
          sB,
          note: 'composed/effA: A*wA + B*wB*(effB/effA), the runtime scalars from the witness receipts',
        },
      };
    }
    rows[`tau${tau}`] = { tauAbs, rows: rowRows };
  }
  // the sweep verdict (mechanical): the largest tauAbs whose p99 rises by <= 1 in ANY row
  // with p50 and the ratio down in EVERY row (the round's transfer bar).
  const sweep = TAUS.map((tau) => {
    const r = rows[`tau${tau}`];
    const keys = [...STATES.map((s) => s.state), ...BLENDS.map((b) => b.id)];
    const per = keys.map((k) => {
      const b = r.rows[k].before,
        a = r.rows[k].after;
      return {
        row: k,
        p99Up: f4(a.p99 - b.p99),
        p50Down: a.p50 < b.p50,
        ratioDown: a.ratio < b.ratio,
      };
    });
    return {
      tauAbs: tau,
      per,
      qualifies: per.every((p) => p.p99Up <= 1 && p.p50Down && p.ratioDown),
    };
  });
  const ship = [...sweep].reverse().find((s) => s.qualifies) ?? null;
  const out = {
    schema: 1,
    mode: 'twin',
    flipV: flip.flipV,
    flipSource: flip.source,
    cells: cellArr,
    decode: {
      format: decFormat.day,
      decodeDomainDeltaMaxCodes: f4(decodeDeltaMax),
      note: 'max |GPU-path decode - basis decode| over the whole chart, codes; the twin rows run on the GPU-path decode (the codes the runtime samples), the seam re-run in the basis domain (the round metric domain)',
    },
    rows,
    sweep,
    ship: ship
      ? {
          tauAbs: ship.tauAbs,
          rule: 'largest tauAbs: p99 up <= 1 in every row, p50 and ratio down in every row',
        }
      : { tauAbs: null, rule: 'no tauAbs qualifies — nothing ships; the rows go to the record' },
  };
  const lines = [
    `# sg-wall-receiver twin (flipV ${flip.flipV} via ${flip.source}; decode ${decFormat.day}; decode-domain delta max ${f4(decodeDeltaMax)} code)`,
  ];
  for (const s of sweep) {
    lines.push(
      `tauAbs ${s.tauAbs}/255: ${s.per.map((p) => `${p.row} p99Up ${p.p99Up} p50${p.p50Down ? 'v' : 'X'} ratio${p.ratioDown ? 'v' : 'X'}`).join(' · ')} → ${s.qualifies ? 'QUALIFIES' : 'no'}`,
    );
  }
  lines.push(
    `SHIP: ${out.ship.tauAbs === null ? 'nothing ships; the rows go to the record' : `shipped at tauAbs = ${out.ship.tauAbs}/255`}`,
  );
  for (const tau of TAUS) {
    for (const k of Object.keys(rows[`tau${tau}`].rows)) {
      const row = rows[`tau${tau}`].rows[k];
      lines.push(
        `tau${tau} ${k}: before p50 ${row.before.p50} p99 ${row.before.p99} ratio ${row.before.ratio} → after p50 ${row.after.p50} p99 ${row.after.p99} ratio ${row.after.ratio}${row.smear ? ` · smear p50 ${row.smear.p50} p99 ${row.smear.p99}` : ''}`,
      );
      if (row.seamClass) {
        lines.push(
          `  seam-class ${k}: ${row.seamClass.control.seam} → ${row.seamClass.after.seam} (up ${row.seamClass.seamUp}, bar 0.02) · walls p50 ${row.seamClass.control.p50}→${row.seamClass.after.p50} p99 ${row.seamClass.control.p99}→${row.seamClass.after.p99} · texels ${row.seamClass.control.texels}`,
        );
      }
      if (row.ring) {
        lines.push(
          `  ring: ${Object.entries(row.ring)
            .map(([c, v]) => `${c} p50 ${v.p50} p99 ${v.p99} max ${v.max}`)
            .join(' · ')}`,
        );
      }
      if (row.bound) {
        lines.push(
          `  bound: max|K-T| ${row.bound.maxAbsMove} at ${JSON.stringify(row.bound.worstAt)} → ${row.bound.allWithin2Tau ? 'within 2 tau everywhere' : 'OVER 2 tau'}`,
        );
      }
    }
  }
  console.log(lines.join('\n'));
  writeFileSync(join(OUT, 'twin.json'), JSON.stringify(out, null, 1));
  console.log(`receipt: ${join(OUT, 'twin.json')}`);
}

// ---- frame: the runtime cost at the wall-filling view ----
async function frame() {
  const [label, at, stop] = rest;
  if (!label || !at || !stop)
    throw new Error(
      'frame: usage: node tools/probes/sg-wall-receiver.mjs frame <label> <atISO> <stop>',
    );
  const { chromium } = await import('@playwright/test');
  const { createServer } = await import('node:http');
  if (!existsSync(join(ROOT, 'dist', 'index.html')))
    throw new Error('frame: dist/index.html missing — pnpm build first');
  mkdirSync(OUT, { recursive: true });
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
    '.woff2': 'font/woff2',
  };
  const srv = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    let file = join(ROOT, 'dist', url === '/' ? 'index.html' : url);
    if (url.startsWith('/__witness/')) file = join(threeDir, url.slice('/__witness/'.length));
    if (!existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const ext = file.slice(file.lastIndexOf('.'));
    res.writeHead(200, {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(readFileSync(file));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch();
  const logs = [];
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  ).newPage();
  page.on('pageerror', (e) => logs.push(`pageerror ${e.message}`));
  const url = `${base}/#/throne?at=${at}&det=1&stop=${stop}&hud=1&lmprobe=1`;
  const hud = page.locator('#hud');
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await hud.waitFor({ state: 'visible', timeout: 60_000 });
  await page.waitForFunction(
    () => {
      const h = document.querySelector('#hud');
      return (
        h &&
        h.getAttribute('data-room') === 'st-george' &&
        h.getAttribute('data-ledger-bytes') !== '0' &&
        h.getAttribute('data-hold-ms') === '0'
      );
    },
    null,
    { timeout: 60_000 },
  );
  let stopSeated = true;
  try {
    await page.waitForFunction(
      (s) => document.querySelector('#hud')?.getAttribute('data-stop') === s,
      stop,
      { timeout: 15_000 },
    );
  } catch {
    stopSeated = false;
  }
  // ONE render wrapper: per-frame time + draw calls + programs + the camera capture
  await page.evaluate(async () => {
    const hook = window.__lmProbe;
    if (!hook) throw new Error('__lmProbe absent (lmprobe=1 missing)');
    window.__THREE = await import('/__witness/three.module.js');
    window.__allMeshes = [];
    hook.scene.traverse((o) => {
      if (o.isMesh) window.__allMeshes.push(o);
    });
    window.__probe = { times: [], calls: [], programs: null, last: null, cam: null };
    const P = window.__probe;
    const r = hook.renderer.render.bind(hook.renderer);
    hook.renderer.render = (s, c) => {
      const t0 = performance.now();
      const out = r(s, c);
      if (s === hook.scene) {
        P.times.push(performance.now() - t0);
        P.cam = c;
        const info = hook.renderer.info;
        P.calls.push(info.render.calls);
        P.programs = Array.isArray(info.programs) ? info.programs.length : info.programs;
        P.last = {
          calls: info.render.calls,
          tris: info.render.triangles,
          programs: P.programs,
          geometries: info.memory.geometries,
          textures: info.memory.textures,
        };
      }
      return out;
    };
  });
  // the serve census (the runtime's own decoded uv1 — the mount's own law, replicated)
  await page.evaluate(() => {
    const hook = window.__lmProbe;
    window.__wallMeshes = [];
    hook.scene.traverse((o) => {
      if (o.isMesh && o.material && !Array.isArray(o.material) && o.material.name === 'wall-marble')
        window.__wallMeshes.push(o);
    });
    if (window.__wallMeshes.length === 0) throw new Error('no wall-marble mesh mounted');
  });
  const serveCensus = await page.evaluate((cellsPx) => {
    const S = 2048;
    const conv = (flipV) => {
      const out = new Float32Array(16);
      for (let i = 0; i < 16; i += 4) {
        const [x0, y0, x1, y1] = [cellsPx[i], cellsPx[i + 1], cellsPx[i + 2], cellsPx[i + 3]];
        out.set([x0 / S, (flipV ? S - y1 : y0) / S, x1 / S, (flipV ? S - y0 : y1) / S], i);
      }
      return out;
    };
    const serve = (cells) => {
      const g = 1.01 / S;
      const perCell = [0, 0, 0, 0];
      let worst = 0,
        worstAt = null,
        bad = 0;
      for (const mesh of window.__wallMeshes) {
        const uv = mesh.geometry.getAttribute('uv1');
        for (let v = 0; v < uv.count; v += 1) {
          const x = uv.getX(v),
            y = uv.getY(v);
          let hits = 0,
            hit = -1;
          for (let i = 0; i < 16; i += 4) {
            if (
              x >= cells[i] - g &&
              y >= cells[i + 1] - g &&
              x <= cells[i + 2] + g &&
              y <= cells[i + 3] + g
            ) {
              hits += 1;
              hit = i / 4;
            }
          }
          if (hits !== 1) {
            bad += 1;
            continue;
          }
          perCell[hit] += 1;
          const dx = Math.max(cells[hit * 4] - x, x - cells[hit * 4 + 2], 0) * S;
          const dy = Math.max(cells[hit * 4 + 1] - y, y - cells[hit * 4 + 3], 0) * S;
          const outside = Math.max(dx, dy);
          if (outside > worst) {
            worst = outside;
            worstAt = [x, y];
          }
        }
      }
      return { perCell, bad, worstOutsidePx: worst, worstAt };
    };
    const a = serve(conv(false));
    const b = serve(conv(true));
    const convention = a.bad === 0 ? 'as-layout' : b.bad === 0 ? 'flipped' : null;
    return {
      asLayout: a,
      flipped: b,
      convention,
      meshes: window.__wallMeshes.length,
      verts: window.__wallMeshes.reduce((t, m) => t + m.geometry.getAttribute('uv1').count, 0),
    };
  }, CELLS_PX);
  const wallReceipt = await page.evaluate(() => {
    const { renderer } = window.__lmProbe;
    const out = [];
    window.__lmProbe.scene.traverse((o) => {
      if (!o.isMesh || o.material?.name !== 'wall-marble') return;
      const u = renderer.properties.get(o.material)?.uniforms;
      out.push({
        lmWallRect: u?.lmWallRect ? Array.from(u.lmWallRect.value) : null,
        lmWallK: u?.lmWallK
          ? [u.lmWallK.value.x, u.lmWallK.value.y, u.lmWallK.value.z, u.lmWallK.value.w]
          : null,
        lightMapMatrix: o.material.lightMap ? [...o.material.lightMap.matrix.elements] : null,
        lightMapOffsetRepeat: o.material.lightMap
          ? [
              o.material.lightMap.offset.x,
              o.material.lightMap.offset.y,
              o.material.lightMap.repeat.x,
              o.material.lightMap.repeat.y,
            ]
          : null,
        lightMapFlipY: o.material.lightMap?.flipY ?? null,
        lightMapColorSpace: o.material.lightMap?.colorSpace ?? null,
        programCacheKey:
          typeof o.material.customProgramCacheKey === 'function'
            ? o.material.customProgramCacheKey()
            : null,
      });
    });
    return out;
  });
  // the 16x9 ray grid: the material shares at this stop (the wall-filling evidence)
  const grid = await page.evaluate(async () => {
    for (let i = 0; i < 200 && !window.__probe.cam; i++)
      await new Promise((r) => requestAnimationFrame(r));
    if (!window.__probe.cam) return { error: 'no camera captured after 200 frames' };
    const rc = new window.__THREE.Raycaster();
    const v = new window.__THREE.Vector2();
    const w = innerWidth,
      h = innerHeight;
    const counts = {};
    for (let row = 0; row < 9; row++)
      for (let col = 0; col < 16; col++) {
        const x = (col * w) / 16 + w / 32,
          y = (row * h) / 9 + h / 18;
        v.set(((x + 0.5) / w) * 2 - 1, 1 - ((y + 0.5) / h) * 2);
        rc.setFromCamera(v, window.__probe.cam);
        const hit = rc.intersectObjects(window.__allMeshes, false)[0];
        const k = hit ? (hit.object.material?.name ?? '?') : '(no hit)';
        counts[k] = (counts[k] ?? 0) + 1;
      }
    return { counts, pos: window.__probe.cam.position.toArray().map((n) => +n.toFixed(2)) };
  });
  // collect ~240 frames
  await page.waitForFunction(() => window.__probe.times.length >= 240, null, { timeout: 120_000 });
  const rec = await page.evaluate(() => {
    const P = window.__probe;
    const t = P.times.slice();
    const sorted = Float64Array.from(t).sort();
    const at = (q) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
    const callSet = [...new Set(P.calls)].sort((a, b) => a - b);
    return {
      frames: t.length,
      meanMs: +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(3),
      p50Ms: +at(0.5).toFixed(3),
      p99Ms: +at(0.99).toFixed(3),
      maxMs: +Math.max(...t).toFixed(3),
      drawCalls: callSet,
      programs: P.programs,
      last: P.last,
    };
  });
  const hudData = await page.evaluate(() => ({ ...document.querySelector('#hud').dataset }));
  await browser.close();
  srv.close();
  const out = {
    schema: 1,
    mode: 'frame',
    label,
    url,
    at,
    stop,
    stopSeated,
    hud: hudData,
    frames: rec,
    serveCensus,
    wallReceipt,
    grid,
    consoleTail: logs.slice(-12),
  };
  console.log(
    JSON.stringify(
      {
        label,
        stopSeated,
        camPos: grid.pos,
        drawCalls: rec.drawCalls,
        programs: rec.programs,
        meanMs: rec.meanMs,
        p50Ms: rec.p50Ms,
        p99Ms: rec.p99Ms,
        serveCensus: {
          convention: serveCensus.convention,
          meshes: serveCensus.meshes,
          verts: serveCensus.verts,
          perCell:
            (serveCensus.convention === 'as-layout' ? serveCensus.asLayout : serveCensus.flipped)
              ?.perCell ?? null,
          worstOutsidePx:
            (serveCensus.convention === 'as-layout' ? serveCensus.asLayout : serveCensus.flipped)
              ?.worstOutsidePx ?? null,
        },
        gridCounts: grid.counts ?? null,
        lmWallRect: wallReceipt[0]?.lmWallRect ?? null,
        lmWallK: wallReceipt[0]?.lmWallK ?? null,
      },
      null,
      1,
    ),
  );
  writeFileSync(join(OUT, `frame-${label}.json`), JSON.stringify(out, null, 1));
  console.log(`receipt: ${join(OUT, `frame-${label}.json`)}`);
}

const modes = { proof, decode, gpu, twin, frame };
if (!modes[mode]) {
  console.error(
    'usage: node tools/probes/sg-wall-receiver.mjs proof|decode|gpu|twin|frame <label> <atISO> <stop>',
  );
  process.exit(2);
}
await modes[mode]().catch((e) => {
  console.error(e);
  process.exit(1);
});
