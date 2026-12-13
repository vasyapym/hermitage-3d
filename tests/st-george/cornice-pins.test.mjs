/* Cornice spec AL-SG-5: verify items 2–7 and 9–10; own cells before atlas fallback. */
import { describe, expect, it } from 'vitest';
import * as M from '../../tools/st-george/law.mjs';

const law = M.buildLaw();
const group = law.classes.find((c) => c.id === 'cornice');
if (!group) throw new Error('missing cornice');
const rows = [
  ['cornice-crown-south', [91, 19.7, 6], [138, 20, 6.425]],
  ['cornice-crown-north', [91, 19.7, 22.575], [138, 20, 23]],
  ['cornice-crown-west', [91, 19.7, 6.425], [91.425, 20, 22.575]],
  ['cornice-crown-east', [137.575, 19.7, 6.425], [138, 20, 22.575]],
  ['cornice-bed-south', [91, 19.5, 6], [138, 19.7, 6.2125]],
  ['cornice-bed-north', [91, 19.5, 22.7875], [138, 19.7, 23]],
  ['cornice-bed-west', [91, 19.5, 6.2125], [91.2125, 19.7, 22.7875]],
  ['cornice-bed-east', [137.7875, 19.5, 6.2125], [138, 19.7, 22.7875]],
];
const bounds = (i) => {
  const vertices = i.faces.flatMap((f) => f.vertices);
  return {
    min: [0, 1, 2].map((a) => Math.min(...vertices.map((v) => v[a]))),
    max: [0, 1, 2].map((a) => Math.max(...vertices.map((v) => v[a]))),
  };
};
const overlaps = (a, b) =>
  [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 1e-9);
const boxes = group.instances.map(bounds);
describe('cornice AL-SG-5', () => {
  it('pins class, insertion order, eight bounds and all slots', () => {
    expect(group).toMatchObject({
      source: 'L',
      formSource: 'DETAIL',
      count: 8,
      licence: 'AL-SG-5',
      censusStatus: 'provisional',
      backfaceCull: 'eye-plane',
      caps: { drawnTriangles: 400, draws: 0 },
    });
    const ids = law.classes.map((c) => c.id);
    // AL-SG-7 (2026-12-09): the balusters class pushes before the cornice;
    // AL-SG-8: the ceiling-ribs push immediately after it.
    expect(ids.slice(ids.indexOf('cornice') - 1, ids.indexOf('cornice') + 2)).toEqual([
      'balusters',
      'cornice',
      'ceiling-ribs',
    ]);
    expect(group.instances.map((i) => i.id)).toEqual(rows.map((r) => r[0]));
    group.instances.forEach((i, n) => {
      expect(i.faces).toHaveLength(6);
      expect(i.faces.every((f) => f.materialSlot === 5 && f.triangles === 2)).toBe(true);
      for (const key of ['min', 'max'])
        for (const a of [0, 1, 2]) {
          expect(boxes[n][key][a]).toBeCloseTo(rows[n][key === 'min' ? 1 : 2][a], 9);
          expect(i[key][a]).toBeCloseTo(boxes[n][key][a], 9);
        }
    });
    let pairs = 0;
    boxes.forEach((a, n) => {
      boxes.slice(n + 1).forEach((b) => {
        expect(overlaps(a, b)).toBe(false);
        pairs += 1;
      });
    });
    expect(pairs).toBe(28);
  });
  it('measures window, ornament and chandelier clearances without redesign', () => {
    const windows = law.classes.find((c) => c.id === 'windows').instances.map(bounds);
    const bottom = Math.min(...boxes.map((b) => b.min[1]));
    const gap = bottom - Math.max(...windows.map((b) => b.max[1]));
    expect(bottom).toBe(M.CORNICE.lowestY);
    expect(gap).toBeCloseTo(0.15, 9);
    expect(gap).toBeGreaterThanOrEqual(M.CORNICE.windowHeadClearanceMin);
    const ornament = bounds(law.classes.find((c) => c.id === 'ceiling-ornament').instances[0]);
    expect(ornament.min[2] - boxes[0].max[2]).toBeCloseTo(2.975, 9);
    expect(ornament.min[0] - boxes[2].max[0]).toBeCloseTo(47 / 48 - 0.425, 9);
    const fixtures = law.classes.find((c) => c.id === 'chandeliers').instances;
    for (const i of fixtures) for (const b of boxes) expect(overlaps(bounds(i), b)).toBe(false);
    const stem = bounds({ faces: fixtures[0].faces.filter((f) => f.id.includes('/stem/')) });
    expect(stem.min[2] - boxes[0].max[2]).toBeCloseTo(8.005, 9);
    // the law's own r6 rounding carries the constant (the measured emit 2026-12-07)
    expect(stem.min[0] - boxes[2].max[0]).toBeCloseTo(1.4633330000000058, 12);
    expect(bottom - (M.CHANDELIER.tiers[0].y + M.CHANDELIER.band / 2)).toBeCloseTo(0.57, 9);
    for (const b of boxes) expect(overlaps(b, ornament)).toBe(false);
    expect(M.CHANDELIER.lowestY).toBe(16.95);
  });
  it('pins every face against the optical envelope and eye-plane rule', () => {
    for (const i of group.instances)
      for (const f of i.faces) {
        const side = f.id.slice(f.id.lastIndexOf('/') + 1);
        const drawn = i.id.endsWith('-south')
          ? ['north', 'bottom'].includes(side)
          : i.id.endsWith('-north')
            ? ['south', 'bottom'].includes(side)
            : i.id.endsWith('-east') && ['west', 'bottom'].includes(side)
              ? true
              : // the optical envelope (head swept-witness, round 1, 2026-12-13): the west
                // crown block's room-facing east side and its underside sit inside H0's
                // left look's up-look picture (the witness eye H0-H1#0, axis yaw 55,
                // axis pitch ≈43, the limiting aspect) — the bed block below stays baked
                // (its lower pitch row misses the same look).
                i.id === 'cornice-crown-west' && ['east', 'bottom'].includes(side);
        expect(f.visibility, `${f.id}: ${JSON.stringify(M.railWitness(f))}`).toBe(
          drawn ? 'exported' : 'bake-only',
        );
        expect(M.railWitness(f) !== null).toBe(Boolean(drawn));
        if (side === 'top') expect(M.eyePlaneBackface(f.normal, f.vertices, 11.65)).toBe(true);
      }
    for (const eye of law.rail) {
      const y =
        eye.position[1] +
        (17.43 - eye.position[1]) * ((137.575 - eye.position[0]) / (137.6 - eye.position[0]));
      expect(19.5 - y).toBeGreaterThanOrEqual(2.07);
    }
  });
  it('pins own-cell demand and the drawn census, not physical triangles', () => {
    expect(group.lightmap).toBeUndefined();
    const own = law.classes
      .filter((c) => c.lightmap !== 'adopted')
      .reduce((n, c) => n + c.instances.reduce((m, i) => m + i.faces.length, 0), 0);
    // AL-SG-7/8 (the 2026-12-09 measured emit): the refined rails' +12 own cells
    // and the two adopted classes moved the census: own 1,247 -> 1,259,
    // canvasM 143.143 -> 148.606 (the pad-dominated placed demand), drawn 33,588 -> 35,368.
    expect(own).toBe(1259);
    expect(law.lighting.lmChart.patchCount).toBe(1259);
    expect(law.lighting.lmChart.canvasM).toBe(148.60614995162769);
    const census = M.buildCensus(law);
    // Reply 5-reopen-thinker (2026-12-13): the optical envelope (head swept-witness)
    // moves the west crown block's room-facing east side and underside into the
    // export (head 2's amendment) — the cornice row reads 28 drawn / 68 bake-only,
    // 14 exported / 34 bake-only faces (was 24/72, 12/36 at the pre-envelope emit).
    expect(census.rows.find((r) => r.id === 'cornice')).toMatchObject({
      count: 8,
      triangles: { drawn: 28, bakeOnly: 68 },
      exportedFaces: 14,
      bakeOnlyFaces: 34,
      materialSlots: [5],
      flags: { licence: 'AL-SG-5', census: 'provisional', caps: { drawnTriangles: 400, draws: 0 } },
    });
    // Reply 5-reopen-thinker (2026-12-13): the optical envelope (head swept-witness)
    // certified 62,474 drawn plan triangles (the cornice's own row is unchanged) and
    // the plan gate moves to 63,000 (90 % × 70,000); the measured-emit total re-pins.
    expect(census.totals.triangles).toBe(62474);
    expect(census.totals.draws).toBe(17);
    expect(24 / 400).toBeLessThanOrEqual(census.maximumCapFraction);
  });
});
