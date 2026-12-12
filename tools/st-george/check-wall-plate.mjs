// tools/st-george/check-wall-plate.mjs — head 134 item 8: the generated plate table's proof.
// Recomputes the walls' layout FROM law.json (the cutter's pure layout/shelf algorithm
// mirrored in JS — the PY original asserts the same numbers at cut time) and compares the
// generated table at full precision: ids/class/slot, centres, translations, ring, size,
// files/rung, shelves (guards included) disjoint/in bounds, the exact own count, 218822
// occupied vs 277752 canvas, guard replication, black slack, the raw gutter (≥8, floating
// representation allowed) and the expanded ±1.5 pick boxes (minimum clear 6, not 8).
// proveTaps enumerates the ±1.5 pick interval at 1/8 px and proves the 2D lattice: positive-
// weight taps all own, weights finite/nonnegative/summing to one, zero guard weight.
// Called from the build-only buildStart hook (vite.config.ts) and tests/sg-wall-plate.test.ts.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export { computeLayout, computeRows };

const need = (ok, why) => {
  if (!ok) throw new Error(`check-wall-plate: ${why}`);
};

/** The cutter's pure layout, mirrored from its PY (sorted by (−h, −w, id) first-fit with
 * free-rect splitting; pad = padPx × canvasM / shellRes; snap at the final density). */
function computeLayout(law, canvas) {
  const c = canvas;
  const pad = c.padPx * (c.canvasM / 1024);
  const minimum = c.minPx * (c.canvasM / 1024);
  const groups = [];
  const walk = (o) => {
    if (o && typeof o === 'object') {
      if (
        Array.isArray(o.instances) &&
        o.instances.some((i) => i && typeof i === 'object' && 'faces' in i)
      )
        groups.push(o);
      else for (const v of Object.values(o)) walk(v);
    } else if (Array.isArray(o)) for (const v of o) walk(v);
  };
  walk(law);
  const patch = [];
  const owner = {};
  for (const g of groups) {
    if (g.lightmap === 'adopted') continue;
    for (const inst of g.instances)
      for (const f of inst.faces) {
        let k = f.id ?? f.name ?? f.faceId ?? f.instanceId ?? f.classId ?? f.key;
        if (!k || !k.includes('/')) {
          const instName = inst.id ?? inst.name ?? inst.instanceId ?? inst.classId ?? inst.key;
          k = `${instName}/${k}`;
        }
        const v = f.vertices;
        const e = v.map((b, i) => v[(i + 1) % v.length].map((x, j) => x - v[i][j]));
        const a = e.reduce((best, x) =>
          Math.hypot(x[0], x[1], x[2]) > Math.hypot(best[0], best[1], best[2]) ? x : best,
        );
        const length = Math.hypot(a[0], a[1], a[2]);
        const u = a.map((x) => x / length);
        const n = f.normal;
        const t = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
        const dims = [u, t].map((axis) => {
          const dots = v.map((p) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]);
          return Math.max(minimum, Math.max(...dots) - Math.min(...dots));
        });
        need(!owner[k], `duplicate face ${k}`);
        owner[k] = g.id ?? g.name ?? g.classId;
        patch.push([k, dims[0], dims[1]]);
      }
  }
  need(patch.length === c.patchCount, `law geometry ${patch.length} ≠ ${c.patchCount}`);
  const pos = {};
  const free = [[pad, pad, c.canvasM - 2 * pad, c.canvasM - 2 * pad]];
  for (const [k, w, h] of [...patch].sort(
    (p, q) => q[2] - p[2] || q[1] - p[1] || (p[0] < q[0] ? -1 : 1),
  )) {
    const a = w + 2 * pad;
    const b = h + 2 * pad;
    const i = free.findIndex((r) => a <= r[2] && b <= r[3]);
    need(i >= 0, `no shelf for ${k}`);
    const [x, y, rw, rh] = free[i];
    pos[k] = [x + pad, y + pad, w, h];
    free.splice(i, 1, [x + a, y, rw - a, b], [x, y + b, rw, rh - b]);
  }
  return { pos, owner, pad, minimum, free };
}

/** The cutter's snap + row build (d = the atlas→plate translation). */
function computeRows(law, canvas, layout, selection) {
  const D = canvas.densityFinalPxPerM;
  const snap = (r) => {
    const [x, y, w, h] = r;
    return [
      Math.floor(x * D + 0.5),
      Math.floor(y * D + 0.5),
      Math.ceil((x + w) * D - 0.5) - 1,
      Math.ceil((y + h) * D - 0.5) - 1,
    ];
  };
  const rows = [];
  const shelves = [];
  let W = 0;
  let H = 0;
  let own = 0;
  for (const [cls, slot, ids] of selection) {
    for (const k of ids) {
      const [x, y, X, Y] = snap(layout.pos[k]);
      const w = X - x + 1;
      const h = Y - y + 1;
      rows.push({
        id: k,
        slot,
        lo: [x + 0.5, y + 0.5],
        hi: [X + 0.5, Y + 0.5],
        d: [2 - x, H + 2 - y],
        class: cls,
      });
      shelves.push([0, H, w + 4, H + h + 4]);
      W = Math.max(W, w + 4);
      H += h + 4;
      own += w * h;
    }
  }
  return { rows, shelves, W, H, own };
}

/** The row's ±1.5 pick box; the axis lattice walk from 131 §3 (the shader's own weights). */
function axisWeights(lo, hi, d) {
  const start = Math.floor(8 * (lo - 1.5));
  const end = Math.floor(8 * (hi + 1.5));
  const out = [];
  for (let eighth = start; eighth <= end; eighth++) {
    const t = Math.min(hi, Math.max(lo, eighth / 8)) + d - 0.5;
    const i = Math.floor(t);
    const f = t - i;
    const a = (1 - f) ** 3 / 6;
    const b = (3 * f ** 3 - 6 * f ** 2 + 4) / 6;
    const c = (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) / 6;
    const e = f ** 3 / 6;
    const g0 = a + b;
    const g1 = c + e;
    // the taps clamp to the TRANSLATED centre bounds (the plate cell), not the atlas cell
    const tLo = lo + d;
    const tHi = hi + d;
    const q0 = Math.min(tHi, Math.max(tLo, i - 0.5 + b / g0)) - 0.5;
    const q1 = Math.min(tHi, Math.max(tLo, i + 1.5 + e / g1)) - 0.5;
    out.push({ t, taps: [q0, q1], weights: [g0, g1] });
  }
  return out;
}

/** provePlateTable(table) — the build-only proof; throws on any drift. */
export function provePlateTable(table) {
  const law = JSON.parse(readFileSync(`${ROOT}tools/st-george/law.json`, 'utf8'));
  const canvas = law.lighting.lmChart;
  const layout = computeLayout(law, canvas);
  const selection = [];
  // The cutter's own selection (its CLASSES row): the three DRAWN walls — the west wall is
  // bake-only (0 runtime verts) and must NOT appear in the table rows.
  const drawn = ['east-wall/front', 'north-wall/front', 'south-wall/front'];
  need(
    drawn.every((k) => layout.owner[k] === 'walls') && layout.owner['west-wall/front'] === 'walls',
    'the law walls faces moved',
  );
  selection.push(['walls', 'wall-marble', drawn]);
  const computed = computeRows(law, canvas, layout, selection);

  need(
    !table.rows.some((r) => r.id === 'west-wall/front'),
    'the west wall (bake-only) must not carry a plate row',
  );
  need(
    JSON.stringify(table.rows) === JSON.stringify(computed.rows),
    'table rows drift from the law recomputation',
  );
  need(table.ring === 2, 'ring');
  need(JSON.stringify(table.size) === JSON.stringify([computed.W, computed.H]), 'size');
  // shelves (guards included) disjoint and in bounds; the exact own count; the occupied/canvas
  const shelves = computed.shelves;
  for (const [i, s] of shelves.entries()) {
    need(
      s[0] >= 0 && s[1] >= 0 && s[2] <= computed.W && s[3] <= computed.H,
      `shelf ${i} out of bounds`,
    );
    for (const [j, t] of shelves.entries())
      if (i !== j)
        need(
          s[2] <= t[0] || t[2] <= s[0] || s[3] <= t[1] || t[3] <= s[1],
          `shelves ${i}/${j} overlap`,
        );
  }
  need(canvas.finalRes === 2048, `atlasRes ${canvas.finalRes} ≠ 2048`);
  need(computed.own === 211002, `own texels ${computed.own} ≠ 211002`);
  // head 135 B: BOTH shelf dimensions including guards, and the occupied shelf sum 218822
  const shelfArea = shelves.reduce((t, [sx, sy, sx2, sy2]) => t + (sx2 - sx) * (sy2 - sy), 0);
  need(shelfArea === 218822, `occupied shelf texels ${shelfArea} ≠ 218822`);
  need(computed.W * computed.H === 277752, `canvas texels ${computed.W * computed.H} ≠ 277752`);
  // guard replication: the shelf width exceeds the island by exactly 2 × ring on each axis
  for (const [i, s] of shelves.entries())
    need(s[2] - s[0] === computed.rows[i].hi[0] - computed.rows[i].lo[0] + 5, `shelf guard ${i}`);
  // the raw atlas gutter ≥ 8 (only floating representation error allowed) and the expanded
  // ±1.5 pick boxes disjoint with minimum clear 6
  const rect = (r) => [r.lo[0] - 0.5, r.lo[1] - 0.5, r.hi[0] + 0.5, r.hi[1] + 0.5];
  const gap = (a, b) => Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]);
  const rawGap = Math.min(
    ...computed.rows.flatMap((r, i) =>
      computed.rows.slice(i + 1).map((q) => gap(rect(r), rect(q))),
    ),
  );
  need(rawGap >= 8 - 1e-9, `raw gutter ${rawGap}`);
  const pickGap = Math.min(
    ...computed.rows.flatMap((r, i) =>
      computed.rows.slice(i + 1).map((q) => gap(r.lo.concat(r.hi), q.lo.concat(q.hi)) - 3),
    ),
  );
  need(pickGap >= 6 - 1e-9, `expanded pick clear ${pickGap} < 6`);
  proveTaps(computed.rows);
  return {
    rows: computed.rows.length,
    own: computed.own,
    canvas: computed.W * computed.H,
    rawGap,
    pickGap,
  };
}

/** proveTaps: the 1/8-px lattice over each axis of the ±1.5 pick interval — every
 * positive-weight tap index is the row's own, weights finite/nonnegative/sum to one, and
 * the guard weight is zero. Axis products prove the 2D lattice. */
export function proveTaps(rows) {
  for (const r of rows) {
    const [dx, dy] = r.d;
    const wx = axisWeights(r.lo[0], r.hi[0], dx);
    const wy = axisWeights(r.lo[1], r.hi[1], dy);
    for (const [k, axis] of [wx, wy].entries()) {
      for (const { t, taps, weights } of axis) {
        need(Number.isFinite(t) && taps.every(Number.isFinite), 'non-finite tap');
        need(
          weights.every((w) => Number.isFinite(w) && w >= 0),
          'negative weight',
        );
        need(Math.abs(weights[0] + weights[1] - 1) < 1e-12, 'weights do not sum to one');
        const first = r.lo[k] + r.d[k] - 0.5,
          last = r.hi[k] + r.d[k] - 0.5;
        for (const [j, q] of taps.entries())
          if (weights[j] > 0)
            need(
              Math.floor(q) >= first && Math.ceil(q) <= last,
              'bilinear support outside own cell: ' + r.id + '/' + k,
            );
      }
    }
  }
}
