/* AL-SG-8 ceiling ribs (115-ceiling-ribs-ruling): the 24-box filtered grid.
 * Conventions follow tests/st-george/balustrade-pins.test.mjs. The ribs' numbers
 * sit on exact decimals (0.25-grid midpoints ± 0.2125, z 6.425/7.8275/…), so 1e-9
 * pins hold; canvasM is the bisection's float (148.60614995162769) and pins at 6.
 * The design's pre-cull 144 tris halve to 72 drawn: the house's swept look cone
 * bakes the wall-facing sides (the cornice's own precedent) — the cap 288 holds.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as M from '../../tools/st-george/law.mjs';

const law = M.buildLaw();
const ribs = law.classes.find((c) => c.id === 'ceiling-ribs');
if (!ribs) throw new Error('missing ceiling-ribs');
const chandeliers = law.classes.find((c) => c.id === 'chandeliers');
const W = M.CONSTANTS.W.value;
const L = M.CONSTANTS.L.value;
const X0 = M.X0;
const AXIS_Z = M.AXIS_Z;
const DESIGN = M.DESIGN;
const CEILING_RIBS = M.CEILING_RIBS;
const CORNICE = M.CORNICE;
const _height = M.CEILING_Y - M.FLOOR_Y;
const _pitch = L / 12; // COLUMN_COUNT 48 / (two long walls x paired columns)
const rh = (W * CEILING_RIBS.widthWidth) / 2;
const dC = W * CORNICE.crown.depthWidth;
const xF0 = X0 + dC;
const xF1 = X0 + L - dC;
const zF0 = M.AXIS_Z - W / 2 + dC;
const zF1 = M.AXIS_Z + W / 2 - dC;
const zGs = AXIS_Z - W * DESIGN.balconyInnerWidth;
const zGn = AXIS_Z + W * DESIGN.balconyInnerWidth;

// P from the EMITTED plate instance (law.json — the committed artifact, not a model).
const lawJson = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../tools/st-george/law.json', import.meta.url)), 'utf8'),
);
const plate = lawJson.classes.find((c) => c.id === 'ceiling-ornament').instances[0];
const P = {
  x0: Math.min(...plate.vertices.map((v) => v[0])),
  x1: Math.max(...plate.vertices.map((v) => v[0])),
  z0: Math.min(...plate.vertices.map((v) => v[2])),
  z1: Math.max(...plate.vertices.map((v) => v[2])),
};
const axisClear = (a0, a1, p0, p1) =>
  a1 < p0 - CEILING_RIBS.plateClearance + 1e-9 || a0 > p1 + CEILING_RIBS.plateClearance - 1e-9;
// the 35-candidate recompute (T2): 2 longs + 11 bay lines x 3 segments
const expectedIds = (() => {
  const ids = [];
  for (const [side, zG] of [
    ['s', zGs],
    ['n', zGn],
  ]) {
    if (axisClear(zG - rh, zG + rh, P.z0, P.z1)) ids.push(`rib-long-${side}`);
    else {
      // split path: untriggered at today's plate, but re-derived for the pin
      const g0 = P.x0 - CEILING_RIBS.plateClearance,
        g1 = P.x1 + CEILING_RIBS.plateClearance;
      if (Math.min(g0, xF1) - xF0 > 1e-9) ids.push(`rib-long-${side}-w`);
      if (xF1 - Math.max(g1, xF0) > 1e-9) ids.push(`rib-long-${side}-e`);
    }
  }
  const stations = lawJson.grid.stationXs;
  for (let k = 1; k < stations.length; k += 1) {
    const bk = (stations[k - 1] + stations[k]) / 2;
    const nn = String(k).padStart(2, '0');
    for (const [name, za, zb] of [
      ['s', zF0, zGs - rh],
      ['nave', zGs + rh, zGn - rh],
      ['n', zGn + rh, zF1],
    ]) {
      if (zb - za <= 1e-9) continue;
      if (!(axisClear(za, zb, P.z0, P.z1) || axisClear(bk - rh, bk + rh, P.x0, P.x1))) continue;
      ids.push(`rung-${name}-${nn}`);
    }
  }
  return ids;
})();

const bounds = (i) => {
  const vertices = i.faces.flatMap((f) => f.vertices);
  return {
    min: [0, 1, 2].map((a) => Math.min(...vertices.map((v) => v[a]))),
    max: [0, 1, 2].map((a) => Math.max(...vertices.map((v) => v[a]))),
  };
};
const overlaps = (a, b) =>
  [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 1e-9);

describe('ceiling ribs AL-SG-8', () => {
  it('T1: 24 instances, exact ids, slot 5, adopted host ceiling with the rg-f5 string', () => {
    expect(ribs.instances).toHaveLength(24);
    expect(ribs.instances.map((i) => i.id)).toEqual(expectedIds);
    expect(ribs.instances.every((i) => i.faces.every((f) => f.materialSlot === 5))).toBe(true);
    expect(ribs.lightmap).toBe('adopted');
    expect(ribs.lightmapHost).toBe('ceiling');
    expect(ribs.islandClass).toBe(chandeliers.islandClass);
    expect(ribs).toMatchObject({
      source: 'L',
      formSource: 'design AL-SG-8 (crown section carried; L reading unconfirmed)',
      censusStatus: 'provisional',
      backfaceCull: 'eye-plane',
      caps: { drawnTriangles: 288, draws: 0 },
    });
  });

  it('T2: the emitted set equals the 35-candidate filter recomputed from the emitted plate', () => {
    expect(expectedIds).toHaveLength(24);
    const boxes = ribs.instances.map(bounds);
    for (const b of boxes) {
      const zClear = axisClear(b.min[2], b.max[2], P.z0, P.z1);
      const xClear = axisClear(b.min[0], b.max[0], P.x0, P.x1);
      expect(zClear || xClear).toBe(true);
    }
  });

  it('T3: every rib spans y 19.70 (>= 19.45) to 20.0', () => {
    for (const i of ribs.instances) {
      expect(i.min[1]).toBeCloseTo(19.7, 9);
      expect(i.max[1]).toBeCloseTo(20, 9);
      expect(i.min[1]).toBeGreaterThanOrEqual(19.45);
      expect(bounds(i).min[1]).toBeGreaterThanOrEqual(19.45);
    }
  });

  it('T4: each rung centre is the station midpoint and 91 + k*47/12 within 1e-6', () => {
    const stations = lawJson.grid.stationXs;
    for (let k = 1; k <= 11; k += 1) {
      const nn = String(k).padStart(2, '0');
      for (const name of ['s', 'n']) {
        const inst = ribs.instances.find((i) => i.id === `rung-${name}-${nn}`);
        if (!inst) continue; // a dropped nave never emits; the aisles always do today
        const centre = (bounds(inst).min[0] + bounds(inst).max[0]) / 2;
        expect(centre).toBeCloseTo((stations[k - 1] + stations[k]) / 2, 6);
        expect(centre).toBeCloseTo(91 + (k * 47) / 12, 6);
      }
    }
  });

  it('T5: no emitted face lies on a butt plane or y = 20; the kept butts coincide exactly', () => {
    for (const i of ribs.instances)
      for (const f of i.faces) {
        const side = f.id.slice(f.id.lastIndexOf('/') + 1);
        expect(side, f.id).not.toBe('top');
        if (i.id.startsWith('rib-long-')) expect(side, f.id).not.toMatch(/^(east|west)$/);
        else expect(side, f.id).not.toMatch(/^(north|south)$/);
      }
    // the kept side faces butt their neighbours exactly:
    const byId = Object.fromEntries(ribs.instances.map((i) => [i.id, bounds(i)]));
    for (let k = 1; k <= 11; k += 1) {
      const nn = String(k).padStart(2, '0');
      const s = byId[`rung-s-${nn}`],
        n = byId[`rung-n-${nn}`];
      expect(s.max[2]).toBeCloseTo(byId['rib-long-s'].min[2], 9);
      expect(n.min[2]).toBeCloseTo(byId['rib-long-n'].max[2], 9);
      expect(s.min[2]).toBeCloseTo(zF0, 9);
      expect(n.max[2]).toBeCloseTo(zF1, 9);
    }
    expect(byId['rib-long-s'].min[0]).toBeCloseTo(xF0, 9);
    expect(byId['rib-long-n'].max[0]).toBeCloseTo(xF1, 9);
  });

  it('T6: pairwise interior overlap volume is 0', () => {
    const boxes = ribs.instances.map(bounds);
    for (let a = 0; a < boxes.length; a += 1)
      for (let b = a + 1; b < boxes.length; b += 1)
        expect(overlaps(boxes[a], boxes[b]), `${a}/${b}`).toBe(false);
  });

  it('T7: each chandelier is >= 6 m in plan from every rib; four of five sit on coffer centres', () => {
    const boxes = ribs.instances.map(bounds);
    // the interior coffer centres: the midpoints of adjacent rung centres
    const centres = [];
    for (let k = 1; k <= 10; k += 1) {
      const a = bounds(ribs.instances.find((i) => i.id === `rung-s-${String(k).padStart(2, '0')}`));
      const b = bounds(
        ribs.instances.find((i) => i.id === `rung-s-${String(k + 1).padStart(2, '0')}`),
      );
      centres.push(((a.min[0] + a.max[0]) / 2 + (b.min[0] + b.max[0]) / 2) / 2);
    }
    const planDist = (stemX, stemZ, b) => {
      const dx = Math.max(0, b.min[0] - stemX, stemX - b.max[0]);
      const dz = Math.max(0, b.min[2] - stemZ, stemZ - b.max[2]);
      return Math.hypot(dx, dz);
    };
    for (const bay of [0, 2, 4, 6, 8]) {
      const stemX = M.chandelierX(bay);
      for (const b of boxes) expect(planDist(stemX, 14.5, b)).toBeGreaterThanOrEqual(6);
      if (bay === 0) {
        // MEASURED: the west-end coffer is bounded by the end crown (xF0), not by a
        // rung — the design's "each chandelierX within 1e-6 of a coffer centre"
        // holds for the four interior stems but not this one: the first station
        // 92.958333 sits exactly rh = W/80 = 0.2125 m west of the west-end
        // panel's centre 93.170833 (the r6'd stem constant vs the unrounded
        // panel centre leaves a 3.33e-7 residue — pinned at 1e-6).
        const westPanelCentre = (xF0 + 91 + (1 * 47) / 12) / 2;
        expect(westPanelCentre - stemX).toBeCloseTo(0.2125, 6);
      } else {
        const best = Math.min(...centres.map((c) => Math.abs(c - stemX)));
        expect(best, `stem ${stemX}`).toBeLessThanOrEqual(1e-6);
      }
    }
  });

  it('T8: totals — draws 17, patchCount 1259, canvasM unchanged, drawn <= 62474', () => {
    const census = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../tools/st-george/census.json', import.meta.url)),
        'utf8',
      ),
    );
    expect(census.totals.draws).toBe(17);
    expect(law.lighting.lmChart.patchCount).toBe(1259);
    expect(law.lighting.lmChart.canvasM).toBeCloseTo(148.60614995162769, 6);
    // Reply 5-reopen-thinker (2026-12-13): the optical envelope (head swept-witness)
    // certified 62,474 drawn plan triangles and the plan gate moves to 63,000
    // (90 % × 70,000); the stale room-total headroom 35,584 (head swept-witness's
    // «breaks at the next successful emit») re-pins to the certified figure.
    expect(census.totals.triangles).toBeLessThanOrEqual(62474);
    const row = census.rows.find((r) => r.id === 'ceiling-ribs');
    expect(row.triangles.drawn).toBeLessThanOrEqual(288);
  });

  it('T9: every rail sightline clears every rib', () => {
    const boxes = ribs.instances.map((i) => ({ id: i.id, min: i.min, max: i.max }));
    const plateTargets = [
      [P.x0, plate.vertices[0][1], P.z1],
      [P.x0, plate.vertices[0][1], P.z0],
      [P.x1, plate.vertices[0][1], P.z0],
      [P.x1, plate.vertices[0][1], P.z1],
      [(P.x0 + P.x1) / 2, plate.vertices[0][1], (P.z0 + P.z1) / 2],
    ];
    const relief = lawJson.classes.find((c) => c.id === 'relief-plate').instances[0];
    const reliefTop = [relief.vertices[0][0], 17.43, relief.vertices[0][2]];
    const throneWall = lawJson.classes.find((c) => c.id === 'throne-wall').instances;
    const headBox = throneWall.find((i) => i.id.includes('head')) ?? throneWall[0];
    const throneHead = [(headBox.min[0] + headBox.max[0]) / 2, 18.1, 14.5];
    for (const stop of law.rail) {
      for (const target of [...plateTargets, reliefTop, throneHead]) {
        for (const box of boxes)
          expect(
            M.segmentHitsBox(stop.position, target, box.min, box.max),
            `${stop.id} -> ${box.id}`,
          ).toBe(false);
      }
    }
  });
});
