import { ok, deepStrictEqual as same } from 'node:assert';
import { chartTap } from './sg-chart-read.mjs';
import { BLENDS, decodeBlend } from './sg-wall-metrics.mjs';

const hist = () => new Uint32Array(256),
  summary = (h) => {
    let n = 0,
      sum = 0,
      max = null;
    h.forEach((v, k) => {
      if (v) max = k;
      n += v;
      sum += v * k;
    });
    const q = (p) => {
      let t = Math.ceil(n * p);
      // biome-ignore lint/suspicious/noAssignInExpressions: quantile scan with a running decrement
      return n ? h.findIndex((x) => (t -= x) <= 0) : null;
    };
    return { n, mean: n ? sum / n : null, p50: q(0.5), p90: q(0.9), p99: q(0.99), max };
  };
const jump = (x, a, b, y) => {
  let z = 0;
  for (let c = 0; c < 3; c++)
    z = Math.max(z, Math.abs(x[a + c] - x[b + c] - (y ? y[a + c] - y[b + c] : 0)));
  return z;
};
export function bindings(x, old, view, eff, table) {
  const blend = BLENDS.find((b) => b.id === view),
    state = view === 'night' ? 'nightChandeliers' : view,
    target = blend ? [blend.lmi, blend.lmScale] : [eff[state], 0];
  ok(x.draws.length && x.draws.length === x.lock[8]);
  const scales = x.draws[0].scales,
    weights = decodeBlend(...scales, eff);
  ok(
    weights && scales.every((v, i) => Math.abs(v - Math.fround(target[i])) <= 2e-6),
    `clock ${view}: ${scales} vs ${target}`,
  );
  for (const d of x.draws) {
    const wall = old && d.shape[1] === 'wall-marble';
    same(d.scales, scales);
    ok(d.shape[7]?.length === 9, 'lightMapTransform');
    const pair = (a, b, lane) => [
      [a, lane, weights.a],
      [b, weights.b ? lane : 'black', weights.b],
    ];
    same(
      d.samplers.map(([name, , lane, s]) => [name, lane, s]),
      [
        ...pair('lightMap', 'lmB', old ? 'stock' : 'chart'),
        ...(wall ? pair('lmPlateA', 'lmPlateB', 'plate') : []),
      ],
    );
    if (!old) same(d.key, 'zimny-sg-chart-v2-a');
    if (wall)
      same(
        d.cells,
        table.rows.map((r) => [[...r.lo, ...r.hi].map(Math.fround), r.d.map(Math.fround)]),
      );
  }
  return { scales, weights };
}
// Exact two-sided world edges only. Check the projected contact actually crosses the centre segment.
function edges(g, host) {
  const byEdge = new Map(),
    paired = new Map(),
    touched = new Set();
  let open = 0,
    ambiguous = 0;
  for (let f = 1; f < host.length; f++)
    for (let j = 0; j < 3; j++) {
      const a = 23 * f + 5 + 6 * j,
        b = 23 * f + 5 + 6 * ((j + 1) % 3),
        c = 23 * f + 5 + 6 * ((j + 2) % 3);
      const key = [String(g.subarray(a, a + 3)), String(g.subarray(b, b + 3))].sort().join('|');
      if (!byEdge.has(key)) byEdge.set(key, []);
      byEdge.get(key).push([f, a, b, c]);
    }
  for (const items of byEdge.values()) {
    if (items.length !== 2) {
      if (items.length === 1) open++;
      else ambiguous++;
      continue;
    }
    const [[f, a, b, c], [h, , , d]] = items;
    if (host[f] === host[h]) continue;
    paired.set(`${f}:${h}`, [a, b, c, d]);
  }
  const test = (f, h, x, y, dx, dy) => {
    const key = `${Math.min(f, h)}:${Math.max(f, h)}`,
      e = paired.get(key);
    if (!e || e.some((a) => g[a + 5] <= 0)) return false;
    const [a, b, c, d] = e,
      u = g[a + 3],
      v = g[a + 4],
      X = g[b + 3] - u,
      Y = g[b + 4] - v,
      side = (i) => X * (g[i + 4] - v) - Y * (g[i + 3] - u);
    if (side(c) * side(d) >= 0) return false;
    const det = dx * Y - dy * X,
      s = ((u - x) * Y - (v - y) * X) / det,
      t = ((u - x) * dy - (v - y) * dx) / det;
    if (!(s >= 0 && s <= 1 && t >= 0 && t <= 1)) return false;
    touched.add(key);
    return true;
  };
  return {
    test,
    counts: () => ({
      exactDifferentSurface: paired.size,
      seen: touched.size,
      unseen: paired.size - touched.size,
      open,
      ambiguous,
    }),
  };
}
export function grade(a, d, rawA, rawD, pin, rgba, stage, seam) {
  same(a.lock, d.lock);
  same(a.slots, d.slots);
  same(a.hashes.geo, d.hashes.geo);
  same(a.draws.map((x) => x.shape).sort(), d.draws.map((x) => x.shape).sort());
  const [W, H] = d.lock,
    [A, B, C, D] = [rawA.base, rawA.stage, rawD.stage, rawD.base],
    imgs = [A, B, C, D],
    {
      scales: [sa, sb],
      weights,
    } = pin,
    sum = sa + sb;
  const floats = (b, F = Float32Array) =>
      new F(b.buffer, b.byteOffset, b.byteLength / F.BYTES_PER_ELEMENT),
    ma = floats(rawA.mask),
    m = floats(rawD.mask),
    la = floats(rawA.light),
    ld = floats(rawD.light),
    g = floats(rawD.geo, Float64Array);
  const host = Array.from(
      { length: g.length / 23 },
      (_, i) => `${d.slots[g[23 * i]]}@${g.subarray(23 * i + 1, 23 * i + 5)}`,
    ),
    edge = edges(g, host),
    rows = new Map(),
    pairs = [],
    matched = new Uint8Array(W * H);
  const exclusions = {
      background: 0,
      visibility: 0,
      silhouette: 0,
      otherEdge: 0,
      withinFace: 0,
      rough: 0,
      guard: 0,
      undersampled: 0,
      levelStep: 0,
    },
    twin = { n: 0, max: 0, worst: null, bar: 1e-3 };
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    if (!m[i + 2] && !ma[i + 2]) {
      exclusions.background++;
      continue;
    }
    if (
      !(
        Number.isInteger(m[i + 2]) &&
        m[i + 2] > 0 &&
        m[i + 2] < host.length &&
        m[i + 2] === ma[i + 2] &&
        m[i] === ma[i] &&
        m[i + 1] === ma[i + 1] &&
        m[i + 3] === ma[i + 3] &&
        la[i + 3] === 1 &&
        ld[i + 3] === 1
      )
    )
      exclusions.visibility++;
    else matched[p] = 1;
  }
  const response = (r, i) => [0, 1, 2].some((c) => r[0][i + c] !== r[1][i + c]),
    rgb = (b, i) => [b[i], b[i + 1], b[i + 2]],
    stages = [stage[weights.a], stage[weights.b ?? weights.a]];
  const flat = (i, j) =>
    [0, 1, 2].every(
      (c) =>
        sa * (stages[0][i + c] - stages[0][j + c]) + sb * (stages[1][i + c] - stages[1][j + c]) ===
        0,
    );
  for (let p = 0; p < W * H; p++) {
    if (!matched[p]) continue;
    const i = p * 4,
      f = m[i + 2],
      key = host[f],
      x = p % W,
      y = Math.floor(p / W);
    if (!rows.has(key))
      rows.set(key, {
        n: 0,
        hitA: 0,
        hitD: 0,
        residual: imgs.map(hist),
        flat: [0, 0, 0, 0],
        smoothPairs: 0,
        phase: new Map(),
        terraces: 0,
        box: [...g.subarray(23 * f + 1, 23 * f + 5)],
      });
    const row = rows.get(key),
      box = row.box;
    row.n++;
    row.hitA += +response(rawA, i);
    row.hitD += +response(rawD, i);
    for (let j = 0; j < 4; j++) {
      const b = imgs[j];
      row.residual[j][Math.max(...[0, 1, 2].map((c) => Math.abs(b[i + c] - C[i + c])))]++;
    }
    if (row.n === 1 || p % 127 === 0) {
      const l = chartTap(rgba[weights.a], box, m[i], m[i + 1]),
        r = sb ? chartTap(rgba[weights.b], box, m[i], m[i + 1]) : l;
      twin.n++;
      for (let c = 0; c < 3; c++) {
        const want = (sa * l[c] + sb * r[c]) / sum,
          got = ld[i + c] / sum,
          err = Math.abs(want - got);
        ok(Number.isFinite(err));
        if (err > twin.max) {
          twin.max = err;
          twin.worst = { key, x, y, c, got, want };
        }
      }
    }
    for (const stride of [1, W]) {
      if (stride === 1 ? x === W - 1 : y === H - 1) continue;
      const q = p + stride,
        j = q * 4,
        h = m[j + 2];
      if (!matched[q]) {
        exclusions.silhouette++;
        continue;
      }
      if (f !== h) {
        if (edge.test(f, h, x + 0.5, y + 0.5, +(stride === 1), +(stride === W))) {
          const before = jump(la, i, j) / sum,
            after = jump(ld, i, j) / sum;
          pairs.push({
            xy: [x, y],
            stride,
            faces: [f, h],
            surface: [key, host[h]],
            uv: [m[i], m[i + 1], m[j], m[j + 1]],
            scales: [sa, sb],
            A: [rgb(la, i), rgb(la, j)],
            D: [rgb(ld, i), rgb(ld, j)],
            before,
            after,
            rise: after - before,
          });
        } else exclusions.otherEdge++;
        continue;
      }
      if (
        x < 1 ||
        y < 1 ||
        x >= W - 2 ||
        y >= H - 2 ||
        [-1, 1, -W, W].some(
          (s) =>
            !matched[p + s] ||
            !matched[q + s] ||
            m[4 * (p + s) + 2] !== f ||
            m[4 * (q + s) + 2] !== f,
        )
      ) {
        exclusions.withinFace++;
        continue;
      }
      const du = Math.abs(m[i] - m[j]),
        dv = Math.abs(m[i + 1] - m[j + 1]),
        axis = +(dv > du),
        step = Math.max(du, dv),
        lo = Math.floor(Math.min(m[i + axis], m[j + axis]));
      if (
        step > 1 ||
        Math.floor(Math.max(m[i + axis], m[j + axis])) !== lo + 1 ||
        Math.floor(m[i + 1 - axis]) !== Math.floor(m[j + 1 - axis])
      ) {
        exclusions.undersampled++;
        continue;
      }
      if (
        [i, j].some((k) =>
          [0, 1].some((c) => m[k + c] < box[c] + 1.5 || m[k + c] > box[c + 2] - 0.5),
        )
      ) {
        exclusions.guard++;
        continue;
      }
      const z = 4 * stride;
      if (
        [i, j].some((k) =>
          [0, 1, 2].some((c) => Math.abs(C[k - z + c] - 2 * C[k + c] + C[k + z + c]) > 2),
        )
      ) {
        exclusions.rough++;
        continue;
      }
      const t = 4 * (axis ? 2048 : 1),
        l = 4 * (axis ? 2048 * lo + Math.floor(m[i]) : 2048 * Math.floor(m[i + 1]) + lo);
      row.smoothPairs++;
      imgs.forEach((b, k) => {
        if (!jump(b, i, j)) row.flat[k]++;
      });
      if (!flat(l, l + t) && (flat(l - t, l) || flat(l + t, l + 2 * t))) {
        row.terraces++;
        exclusions.levelStep++;
        continue;
      }
      const bin = [axis, stride, Math.ceil(4 * step)].join('/'),
        phase = (lo + 1) % 4;
      if (!row.phase.has(bin))
        row.phase.set(
          bin,
          Array.from({ length: 4 }, () => new Array(9).fill(0)),
        );
      const v = row.phase.get(bin)[phase];
      v[0]++;
      imgs.forEach((b, k) => {
        v[k + 1] += jump(b, i, j);
        v[k + 5] += jump(b, i, j, C);
      });
    }
  }
  const surfaces = {};
  let usable = 0;
  for (const [k, r] of rows) {
    const residual = r.residual.map(summary),
      phase = [];
    for (const [bin, v] of r.phase) {
      const n = v.map((x) => x[0]),
        mean = v.map((x) => x.slice(1).map((y) => (x[0] ? y / x[0] : null))),
        contrast = n.every(Boolean)
          ? mean[0].map((x, j) => x - (mean[1][j] + mean[2][j] + mean[3][j]) / 3)
          : null;
      if (contrast) usable++;
      phase.push({ bin, n, mean, contrast });
    }
    const flatFraction = r.flat.map((v) => (r.smoothPairs ? v / r.smoothPairs : null));
    surfaces[k] = {
      ...r,
      residual,
      phase,
      flatFraction,
      displayHint117: flatFraction.map((v, i) =>
        v === null ? null : v > flatFraction[2] * 1.5 && residual[i].p90 >= 1,
      ),
    };
  }
  const rise = pairs.reduce((m, p) => Math.max(m, p.rise), -Infinity),
    join = {
      ...edge.counts(),
      n: pairs.length,
      maxPairRise: pairs.length ? rise : null,
      pairsAbove002: pairs.filter((x) => x.rise > 0.02).length,
      status: 'BLOCKED',
      bar: 0.02,
    };
  if (seam && pairs.length) {
    const before = seam(pairs, 'A'),
      after = seam(pairs, 'D');
    ok(Number.isFinite(before) && Number.isFinite(after));
    Object.assign(join, {
      before,
      after,
      seamUp: after - before,
      status: after - before > 0.02 ? 'RISE' : 'WITHIN ON SAMPLED PAIRS',
    });
  }
  const hits = (name) =>
    Object.entries(surfaces)
      .filter(([k]) => k.includes(`/${name}@`))
      .reduce((v, [, r]) => [v[0] + r.n, v[1] + r.hitA, v[2] + r.hitD], [0, 0, 0]);
  return {
    surfaces,
    exclusions,
    usable,
    twin,
    join,
    pairs,
    walls: hits('wall-marble'),
    columnSlot: hits('column-marble'),
  };
}
