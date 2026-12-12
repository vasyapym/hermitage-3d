// tools/probes/sg-wall-metrics.mjs — head 134's shared pure-metrics module. Everything here is
// lifted or factored VERBATIM from the named sources (no behaviour change, no eager work):
//   BLENDS — tools/probes/sg-wall-receiver.mjs (the frozen witness blends).
//   decodeBlend — tools/probes/sg-wall-witness.mjs, EFF passed as the third argument.
//   pct — tools/probes/sg-wall-receiver.mjs.
//   residualSample — the single signed-RGB-to-one-absolute-code sample of 128's float
//     residual row (classMetricsF's per-texel max-channel absolute), lifted before rank
//     selection.
//   gridSteps / localizationFromPhases / runLocalization — extracted from runLocalization's
//     actual body (the canvas-aligned 4-texel lattice). Single-cell runLocalization stays a
//     wrapper reducing gridSteps to its mean or null.
//   plateTerraces — 117's actual eightBitTerraces detector (the verdict-hint body in
//     sg-wall-witness.mjs) with its numeric input preparation (flat-pair fraction, the
//     abs-residual stats); the plate substitutes for the PNG leg only, the reference leg is
//     the adapter-supplied composition. No terrace finding vetoes a rung.
// Pure by the house standard: no imports of any probe CLI, no parseShipped(), no I/O, no
// occupancy test, display transform, block MAE, three-channel flattening or f4.
export const BLENDS = [
  { id: 'dim', a: 'dusk', b: 'day', lmi: 13.6957158797939, lmScale: 0.01558198493462455 },
  { id: 'bright', a: 'day', b: 'dusk', lmi: 41.40950038709798, lmScale: 4.476191703615384 },
];

/** The witness's decodeBlend (sg-wall-witness.mjs:343) with EFF as the third argument. */
export const decodeBlend = (lmi, lmScale, EFF) => {
  for (const a of Object.keys(EFF)) {
    const wA = lmi / EFF[a];
    if (lmScale === 0 && Math.abs(wA - 1) < 1e-6)
      return { a, b: null, wA: 1, wB: 0, path: 'one-hot' };
    for (const b of Object.keys(EFF)) {
      if (b === a) continue;
      const wB = lmScale / EFF[b];
      if (Math.abs(wA + wB - 1) < 1e-6 && wA >= wB) return { a, b, wA, wB, path: 'blend A+B' };
    }
  }
  return null;
};

/** The receiver's pct (sg-wall-receiver.mjs:359), verbatim. */
export const pct = (arr, q) => {
  if (!arr.length) return Number.NaN;
  const s = Float64Array.from(arr).sort();
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
};

/** The single signed-RGB-to-one-absolute-code sample of 128's float residual row
 * (classMetricsF's per-texel `d` before rank selection), lifted for shared use. */
export const residualSample = (dr, dg, db) => Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db));

/**
 * runLocalization's lattice walk (sg-wall-receiver.mjs:369), factored: one pass at the
 * (dx, dy) phase. Starts at 4*ceil(x0/4)+dx, 4*ceil(y0/4)+dy — the canvas-aligned codec
 * lattice, never shifted back to admit an extra block. Complete blocks only; signed means;
 * right/down steps; max channel. Returns the steps array ([] instead of an early null).
 */
export function gridSteps(getField, cell, dx, dy) {
  const [x0, y0, x1, y1] = cell;
  const ax0 = Math.ceil(x0 / 4) * 4 + dx;
  const ay0 = Math.ceil(y0 / 4) * 4 + dy;
  const means = [];
  for (let by = ay0; by + 3 <= y1; by += 4) {
    for (let bx = ax0; bx + 3 <= x1; bx += 4) {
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
  if (means.length < 2) return [];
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
  return steps;
}

/** runLocalization's tail, factored: the true-grid mean + the 15 shifted controls' median. */
export function localizationFromPhases(meanAt) {
  const trueMean = meanAt(0, 0);
  if (trueMean === null) return { trueMean, controlMedian: null, ratio: null };
  const shifted = [];
  for (let dy = 0; dy < 4; dy++)
    for (let dx = 0; dx < 4; dx++) {
      if (!dx && !dy) continue;
      const m = meanAt(dx, dy);
      if (m !== null) shifted.push(m);
    }
  const controlMedian = pct(shifted, 0.5);
  return { trueMean, controlMedian, ratio: trueMean / (controlMedian || 1e-9) };
}

/** Single-cell runLocalization preserved as a wrapper: gridSteps reduced to its mean or null. */
export function runLocalization(getField, cell) {
  const latticeStepMean = (dx, dy) => {
    const steps = gridSteps(getField, cell, dx, dy);
    return steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : null;
  };
  return localizationFromPhases(latticeStepMean);
}

/**
 * 117's actual eightBitTerraces detector (the verdict-hint body in sg-wall-witness.mjs:
 * `flatPairFraction.png > flatPairFraction.exr * 1.5 && png_minus_exr.p90 >= 1`) with its
 * numeric input preparation (the flat-pair fraction over horizontal same-code pairs of the
 * residual-eligible lattice, the abs-residual stats). The adapter composes the three legs
 * from the scorer's crops: the plate substitutes for the PNG leg ONLY; the reference leg is
 * the composition named in plan (the stage codes — the float EXR leg's buffers are absent on
 * this machine, and stage-as-EXR file substitution is forbidden, so the leg carries the
 * stage's real numeric buffer and the receipt labels it). Units and report value verbatim,
 * false/empty findings preserved. Never vetoes a rung.
 */
export const statsOf = (arr) => {
  let sum = 0;
  let top = 0;
  for (const v of arr) {
    sum += v;
    if (v > top) top = v;
  }
  return {
    n: arr.length,
    mean: Number((sum / (arr.length || 1)).toFixed(3)),
    p50: Number(pct(arr, 0.5).toFixed(3)),
    p90: Number(pct(arr, 0.9).toFixed(3)),
    p99: Number(pct(arr, 0.99).toFixed(3)),
    max: Number(top.toFixed(3)),
  };
};

/** The witness's flat() over one leg: the fraction of horizontal pairs with identical codes
 * among the residual-eligible lattice (the hit mask is all-true over atlas crops); the
 * row-end exclusion is the witness's own spatial support. */
export const flatPairFractionOf = (L, rowW) => {
  let n = 0;
  let f = 0;
  for (let i = 0; i + 1 < L.length; i++)
    if ((i + 1) % rowW !== 0) {
      n++;
      if (L[i].every((c, ch) => c === L[i + 1][ch])) f++;
    }
  return Number((f / (n || 1)).toFixed(3));
};

export async function plateTerraces({ crops }) {
  // Numeric input preparation: per-crop pixel triples, row-major, top-down, box inclusive.
  const rowW = crops.reduce((n, c) => n + c.w, 0);
  const K = []; // the ktx2 leg = the shipped composition (stock)
  const P = []; // the PNG leg = the plate (the substitution the wiring names)
  const E = []; // the reference leg = the adapter's composition (the stage codes)
  const abs2 = []; // the png−exr absolute residuals (max channel)
  for (const c of crops) {
    for (let i = 0; i < c.w * c.h; i++) {
      const s = [c.stage[3 * i], c.stage[3 * i + 1], c.stage[3 * i + 2]];
      const u = [c.stock[3 * i], c.stock[3 * i + 1], c.stock[3 * i + 2]];
      const p = [c.plate[3 * i], c.plate[3 * i + 1], c.plate[3 * i + 2]];
      K.push(u);
      P.push(p);
      E.push(s);
      const d = p.map((v, ch) => v - s[ch]);
      abs2.push(residualSample(d[0], d[1], d[2]));
    }
  }
  // 117's detector body, verbatim conditions on the substituted legs:
  const png = flatPairFractionOf(P, rowW);
  const exr = flatPairFractionOf(E, rowW);
  const pngMinusExr = statsOf(abs2);
  return {
    referenceLeg:
      'stage composition (the float EXR leg is absent on this machine; see the receipt)',
    flatPairFraction: { stock: flatPairFractionOf(K, rowW), png, exr },
    png_minus_exr: pngMinusExr,
    eightBitTerraces: png > exr * 1.5 && pngMinusExr.p90 >= 1,
  };
}
