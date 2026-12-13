/* AL-SG-6: class/bounds/census pins, disjoint envelopes and protected sightlines. */
import { describe, expect, it } from 'vitest';
import * as M from '../../tools/st-george/law.mjs';

const law = M.buildLaw();
const get = (id) => {
  const c = law.classes.find((g) => g.id === id);
  if (!c) throw new Error(`missing ${id}`);
  return c;
};
const groups = [get('throne-wall'), get('throne-wall-niche')];
const instances = groups.flatMap((g) => g.instances);
const boxes = instances.map(M.instanceAabb);
const overlap = (a, b) =>
  [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 1e-9);
const rows = [];
for (const s of [-1, 1]) {
  for (const [k, d] of [3.93125, 5.92875].entries()) {
    const z = 14.5 + s * d;
    for (const [part, x, lo, hi, h, slot] of [
      ['plinth', 137.68125, 10, 10.32, 0.53125, 10],
      ['shaft', 137.7875, 10.32, 16.35, 17 / 48, 1],
      ['capital', 137.68125, 16.35, 16.8, 0.53125, 2],
    ])
      rows.push([`pilaster-${s}-${k}-${part}`, [x, lo, z - h], [138, hi, z + h], slot]);
  }
  rows.push([
    `wall-band-${s}`,
    [137.7875, 16.8, s < 0 ? 8.04 : 17.9],
    [138, 17.05, s < 0 ? 11.1 : 20.96],
    4,
  ]);
}
rows.push(
  ['niche-panel', [137.70625, 10.6, 11.1], [138, 17.85, 17.9], 10],
  ['niche-head', [137.70625 - 17 / 96, 17.85, 11.1 - 17 / 96], [138, 18.1, 17.9 + 17 / 96], 4],
);
describe('throne wall AL-SG-6', () => {
  it('pins classes, sequence, sixteen boxes, slots and the drawn-face pattern', () => {
    const ids = law.classes.map((g) => g.id),
      n = ids.indexOf('relief-plate');
    expect(ids.slice(n, n + 4)).toEqual([
      'relief-plate',
      'throne-wall',
      'throne-wall-niche',
      'ceiling-ornament',
    ]);
    groups.forEach((g, k) => {
      expect(g).toMatchObject({
        source: 'C',
        licence: 'AL-SG-6',
        count: k ? 2 : 14,
        backfaceCull: 'eye-plane',
        censusStatus: 'provisional',
        caps: { drawnTriangles: k ? 300 : 1200, draws: 0 },
      });
      expect(Object.hasOwn(g, 'lightmap')).toBe(false);
      expect(Object.hasOwn(g, 'lightmapHost')).toBe(false);
    });
    expect(instances.map((i) => i.id)).toEqual(rows.map((r) => r[0]));
    instances.forEach((i, n) => {
      const b = boxes[n],
        row = rows[n],
        inner = i.id.includes('--1') ? 'north' : 'south';
      const visible =
        i.id === 'niche-panel'
          ? ['west']
          : i.id === 'niche-head'
            ? ['west', 'bottom']
            : [
                'west',
                inner,
                ...(i.id.endsWith('plinth') ? ['top'] : i.id.endsWith('shaft') ? [] : ['bottom']),
              ];
      expect(i.faces).toHaveLength(6);
      for (const [j, key] of ['min', 'max'].entries())
        for (const a of [0, 1, 2]) expect(b[key][a]).toBeCloseTo(row[j + 1][a], 9);
      for (const f of i.faces) {
        expect(f.materialSlot).toBe(row[3]);
        expect(f.triangles).toBe(2);
        const drawn = visible.includes(f.id.split('/').at(-1));
        expect(f.visibility).toBe(drawn ? 'exported' : 'bake-only');
        if (drawn) expect(M.railWitness(f)).not.toBeNull();
      }
    });
    const census = M.buildCensus(law);
    groups.forEach((g, k) => {
      expect(census.rows.find((r) => r.id === g.id)).toMatchObject({
        count: k ? 2 : 14,
        triangles: { drawn: k ? 6 : 76, bakeOnly: k ? 18 : 92 },
        exportedFaces: k ? 3 : 38,
        bakeOnlyFaces: k ? 9 : 46,
      });
    });
    // AL-SG-7/8 (2026-12-09, the measured emit): the drawn total 33,588 -> 35,368.
    // Reply 5-reopen-thinker (2026-12-13): the optical envelope (head swept-witness)
    // certified 62,474 drawn plan triangles (the throne-wall rows above are unchanged)
    // and the plan gate moves to 63,000 (90 % × 70,000); the measured total re-pins.
    expect(census.totals.triangles).toBe(62474);
    expect(census.totals.draws).toBe(17);
  });
  it('keeps all new boxes disjoint from the throne envelopes and protected rays', () => {
    const protectedIds = [
      'throne-dais',
      'throne-seat',
      'canopy',
      'eagle-plate',
      'dais-standards',
      'column-capitals',
      'balconies',
      'balcony-rails',
      'cornice',
    ];
    const old = protectedIds.flatMap((id) => get(id).instances.map(M.instanceAabb));
    const relief = M.instanceAabb(get('relief-plate').instances[0]);
    boxes.forEach((b, n) => {
      for (const o of [...old, ...boxes.slice(n + 1)]) expect(overlap(b, o)).toBe(false);
      expect(
        Math.max(
          ...[0, 1, 2].map((a) => Math.max(b.min[a] - relief.max[a], relief.min[a] - b.max[a])),
        ),
      ).toBeGreaterThan(0.1);
      for (const stop of law.rail) {
        const targets = [stop.subject, [137.6, 16.6, 14.5]];
        for (const id of ['relief-plate', 'eagle-plate']) {
          const p = M.instanceAabb(get(id).instances[0]);
          for (const y of [p.min[1], (p.min[1] + p.max[1]) / 2, p.max[1]])
            for (const z of [p.min[2], 14.5, p.max[2]]) targets.push([p.min[0], y, z]);
        }
        for (const t of targets)
          expect(M.segmentHitsBox(stop.position, t, b.min, b.max)).toBe(false);
      }
    });
    const roof = M.instanceAabb(get('canopy').instances.find((i) => i.id === 'canopy-roof'));
    const eye = law.rail[4].position;
    const y = eye[1] + ((16.6 - eye[1]) * (roof.min[0] - eye[0])) / (137.6 - eye[0]);
    expect(y - roof.max[1]).toBeCloseTo(0.1, 6);
    expect(() => M.validatePlan(law)).not.toThrow();
  });
});
