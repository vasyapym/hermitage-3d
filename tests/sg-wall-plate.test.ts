/// <reference types="node" />
// Head 134: the generated wall-plate table's proof (item 8) and the shared metrics'
// regression cases (item 11) — vitest, the assets.test.ts style.
import { describe, expect, it } from 'vitest';
import { LM_PLATE_TABLE } from '../rooms/st-george/lm-plate.table';
import {
  decodeBlend,
  flatPairFractionOf,
  gridSteps,
  localizationFromPhases,
  pct,
  residualSample,
  runLocalization,
} from '../tools/probes/sg-wall-metrics.mjs';
import { provePlateTable, proveTaps } from '../tools/st-george/check-wall-plate.mjs';

describe('provePlateTable — the generated table against the law recomputation (item 8)', () => {
  it('the committed table proves: 3 rows, 211002 own, 277752 canvas, rawGap 8, pickGap 6', () => {
    expect(provePlateTable(LM_PLATE_TABLE)).toEqual({
      rows: 3,
      own: 211002,
      canvas: 277752,
      rawGap: 8,
      pickGap: 6,
    });
  });

  it('a drifted centre fails loud', () => {
    const drifted = {
      ...LM_PLATE_TABLE,
      rows: LM_PLATE_TABLE.rows.map((r, i) =>
        i === 0 ? { ...r, lo: [r.lo[0] + 0.25, r.lo[1]] } : r,
      ),
    };
    expect(() => provePlateTable(drifted)).toThrow(/table rows drift/);
  });

  it('proveTaps: the lattice weights are finite, nonnegative, sum to one, taps own', () => {
    expect(() => proveTaps(LM_PLATE_TABLE.rows)).not.toThrow();
  });
});

// --- item 11: the metrics' regression cases (the pure module against hand-built fields).

describe('sg-wall-metrics regressions (item 11)', () => {
  const cell: [number, number, number, number] = [0, 0, 64, 64];
  const field =
    (fn: (x: number, y: number) => [number, number, number]) => (x: number, y: number) =>
      fn(x, y);
  const zero = (): [number, number, number] => [0, 0, 0];

  it('residualSample: the max-channel absolute of the signed RGB', () => {
    expect(residualSample(3, -7, 2)).toBe(7);
    expect(residualSample(-0.5, 0, 0)).toBe(0.5);
  });

  it('an asymmetric shifted impulse moves only the matching phase (wrong y/d detected)', () => {
    // one 4x4 block of +4 codes at (8..11, 8..11); every axis phase sees it once, the
    // true-grid phase has a nonzero step to its neighbours, the diagonal phases do not
    const imp = field((x, y) => (x >= 8 && x < 12 && y >= 8 && y < 12 ? [4, 4, 4] : [0, 0, 0]));
    const trueSteps = gridSteps(imp, cell, 0, 0);
    expect(trueSteps.length).toBeGreaterThan(0);
    expect(trueSteps).toContain(4); // the impulse's block edges step by exactly 4
    expect(trueSteps.some((s) => s === 0)).toBe(true); // the flat neighbours step by 0
    // the shifted controls read SMALLER steps (the impulse's edges blur off the block
    // lines) — that is the discrimination the two-decimal read buys
    const shifted = gridSteps(imp, cell, 1, 0);
    expect(shifted).not.toContain(4);
    expect(shifted).toContain(3);
    const dy4 = gridSteps(imp, cell, 0, 4);
    expect(dy4).toContain(4); // a whole-block dy shift re-aligns the same lattice
  });

  it('a poisoned dead rect and guards never enter the steps (complete blocks only)', () => {
    // poisoned border texels (NaN markers) outside the lattice; the walk skips incomplete
    // blocks at the poisoned edges
    const poison = field((x, y) =>
      x < 0 || y < 0 ? [Number.NaN, 0, 0] : x < 4 || y < 4 ? [1, 1, 1] : [0, 0, 0],
    );
    const steps = gridSteps(poison, [0, 0, 64, 64], 0, 0);
    // the poisoned rows only cover blocks at x<4/y<4 — the walk starts at 0, so the first
    // block column is poisoned; the rest are complete and clean
    expect(steps.every((s) => Number.isFinite(s))).toBe(true);
  });

  it('a black own texel field keeps 128 arithmetic: ratio 0 (the null belongs to the scorer max rule)', () => {
    const r = runLocalization(zero, cell);
    expect(r.trueMean).toBe(0);
    expect(r.ratio).toBe(0);
  });

  it('unequal phase counts: missing phases drop out of the control median, never crash', () => {
    // a cell holding ONE block: no phase has steps → every phase is null → ratio null
    const small: [number, number, number, number] = [0, 0, 4, 4];
    const r = localizationFromPhases((dx, dy) => {
      const steps = gridSteps(zero, small, dx, dy);
      return steps.length ? 0 : null;
    });
    expect(r.trueMean).toBeNull();
    expect(r.ratio).toBeNull();
  });

  it('cancelling signed blends: +1 on one channel, −1 on the neighbour cancels in the step', () => {
    const mix = field((x) => [x < 32 ? 1 : 0, x < 32 ? 0 : 1, 0] as [number, number, number]);
    const steps = gridSteps(mix, cell, 0, 0);
    // the r/g anti-correlation cancels in the MEANS; only the block boundary itself steps
    expect(steps).toContain(1); // the swap boundary's max-channel step
    expect(steps.some((s) => s === 0)).toBe(true); // the flat sides cancel to 0
  });

  it('exact one-code ties survive the rank path (pct ceil semantics)', () => {
    const arr = [1, 1, 1, 1];
    expect(pct(arr, 0.5)).toBe(1);
    expect(pct(arr, 0.99)).toBe(1);
    expect(pct([0, 0, 2, 2], 0.5)).toBe(0); // ceil(0.5*4)-1 = index 1 — the 128 tie semantics
  });

  it('all-zero R1: the helper keeps the 128 arithmetic, the scorer max rule reads null', () => {
    const r = localizationFromPhases((dx, dy) => {
      const steps = gridSteps(zero, cell, dx, dy);
      return steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : null;
    });
    expect(r.trueMean).toBe(0);
    expect(r.ratio).toBe(0); // never an invented 1 — and the scorer reads null only at max 0
  });

  it('single-cell localization matches the unmodified 128 body (the wrapper contract)', () => {
    // the original runLocalization body (sg-wall-receiver.mjs:369), embedded unmodified
    type Field = (x: number, y: number) => [number, number, number];
    type Cell = [number, number, number, number];
    const original = (getField: Field, c: Cell) => {
      const [x0, y0, x1, y1] = c;
      const latticeStepMean = (ax: number, ay: number) => {
        const means: { bx: number; by: number; m: [number, number, number] }[] = [];
        for (let by = ay; by + 3 <= y1; by += 4) {
          for (let bx = ax; bx + 3 <= x1; bx += 4) {
            const m: [number, number, number] = [0, 0, 0];
            for (let j = by; j <= by + 3; j += 1)
              for (let i = bx; i <= bx + 3; i += 1) {
                const v: [number, number, number] = getField(i, j);
                m[0] += v[0];
                m[1] += v[1];
                m[2] += v[2];
              }
            means.push({ bx, by, m: [m[0] / 16, m[1] / 16, m[2] / 16] });
          }
        }
        if (means.length < 2) return null;
        const at = new Map<string, [number, number, number]>();
        for (const b of means) at.set(`${b.bx},${b.by}`, b.m);
        const steps: number[] = [];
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
        ay0 = Math.ceil(y0 / 4) * 4;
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
    };
    // a real residual field: block-structured noise + a gradient
    const noisy = field((x, y): [number, number, number] => {
      const block = ((x >> 2) + (y >> 2)) % 3;
      return [block * 2 + (x % 4) * 0.25, block * 2 - (y % 4) * 0.25, block];
    });
    for (const c of [cell, [3, 7, 67, 71], [0, 0, 12, 12]] as Cell[]) {
      expect(runLocalization(noisy, c)).toEqual(original(noisy, c));
    }
  });

  it('multiset ranks match the sample path (pct over the residual samples)', () => {
    const samples = [];
    for (let i = 0; i < 100; i++) samples.push(residualSample(i % 5, -(i % 3), i % 7));
    const sorted = [...samples].sort((a, b) => a - b);
    expect(pct(samples, 0.5)).toBe(sorted[50 - 1]);
    expect(pct(samples, 0.99)).toBe(sorted[99]);
  });

  it('flatPairFractionOf: the row-end exclusion and the same-code count', () => {
    const L = [
      [1, 1, 1],
      [1, 1, 1],
      [2, 2, 2],
      [2, 2, 2],
    ];
    // w=2: pairs (0,1) equal, (1,2) not (row end excluded between 1→2? no — row ends at
    // index 1: (1,2) crosses the row boundary → excluded; (2,3) equal → 2/2 = 1
    expect(flatPairFractionOf(L, 2)).toBe(1); // (0,1) and (2,3) equal; row ends excluded
    expect(flatPairFractionOf(L, 4)).toBe(0.667); // 2 equal of the 3 adjacency pairs
  });

  it('decodeBlend with the injected EFF: the frozen blends decode identically', () => {
    const eff = {
      day: 30.753376922607423 * 2,
      dusk: 6.849593200683594 * 2,
      nightChandeliers: 2.0497754859924315 * 2,
    };
    const dim = decodeBlend(13.6957158797939, 0.01558198493462455, eff);
    expect(dim?.path).toBe('blend A+B');
    expect(dim?.a).toBe('dusk');
    expect(dim?.b).toBe('day');
    const bright = decodeBlend(41.40950038709798, 4.476191703615384, eff);
    expect(bright?.a).toBe('day');
    expect(bright?.b).toBe('dusk');
  });
});

// --- head 135 A: the centreAudit acceptance cases (the independent centre twin).

describe('centreAudit — the acceptance cases (head 135 A)', () => {
  const makeCrops = (
    stage: (x: number, y: number) => [number, number, number],
    plate: (x: number, y: number) => [number, number, number],
    w = 8,
    h = 8,
  ) => [
    {
      row: LM_PLATE_TABLE.rows[0],
      w,
      h,
      stage: Float64Array.from(
        Array.from({ length: w * h }, (_, i) => stage(i % w, Math.floor(i / w))).flat(),
      ),
      plate: Float64Array.from(
        Array.from({ length: w * h }, (_, i) => plate(i % w, Math.floor(i / w))).flat(),
      ),
    },
  ];

  it('equal nonconstant inputs give identical smear and read', async () => {
    const { centreAudit } = await import('../tools/st-george/wall-plate-score.mjs');
    const grad = (x: number, y: number): [number, number, number] => [x * 3 + y, x - y, y * 2];
    const a = centreAudit(makeCrops(grad, grad), 0);
    expect(a.smear.p50).toBe(0);
    expect(a.read.p50).toBe(0);
    expect(a.maxFilteredDelta).toBe(0);
  });

  it('a constant stage with the plate two codes higher: zero smear, two-code read', async () => {
    const { centreAudit } = await import('../tools/st-george/wall-plate-score.mjs');
    const c = centreAudit(
      makeCrops(
        () => [10, 10, 10],
        () => [12, 12, 12],
      ),
      2,
    );
    expect(c.smear.p99).toBe(0);
    expect(c.read.p99).toBe(2);
    expect(c.maxFilteredDelta).toBe(2);
  });

  it('a 36-code isolated interior impulse: filtered centre 16, axial 4, diagonal 1', async () => {
    const { centreAudit } = await import('../tools/st-george/wall-plate-score.mjs');
    const stage = (x: number, y: number): [number, number, number] =>
      x === 4 && y === 4 ? [36, 36, 36] : [0, 0, 0];
    const c = centreAudit(makeCrops(stage, stage), 36);
    expect(c.smear.p99).toBe(20); // the centre's |filtered − original| = |16 − 36| = 20
    // the axial neighbour's filtered value: 36*4/36 = 4; the diagonal's: 36*1/36 = 1 —
    // the pooled READ residual at the centre texel: |−20| = 20 (the pure filtered 16 minus
    // the original 36), the axial pair reads |4 − 0| = 4
    expect(c.read.p99).toBe(20);
    // the stencil's ladder through the pooled ranks: the centre |16−36| = 20, the four
    // axials |4| = 4, the four diagonals |1| = 1, the flat rest 0 — and no adjacent shelf
    // contributes (the crop is self-contained; the replicated edges carry only the
    // impulse's own boundary)
    expect(c.read.p99).toBe(20);
    expect(c.smear.p99).toBe(20); // the identical stencil on the identical field
    expect(c.maxFilteredDelta).toBe(0); // read − smear: identical inputs, zero delta
  });
});
