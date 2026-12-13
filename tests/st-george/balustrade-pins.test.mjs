/* AL-SG-7 balustrade: the galleries' three-member parapet and its 376 posts.
 * Rounding note: law vertices carry r6 (law.mjs:580-581, six-decimal rounding).
 * The balustrade's own numbers sit on exact 0.25-grid/6-decimal values (postHalf
 * 0.053125, postPitch 0.25, deckTop 17.05), so they pin at 1e-9; the RAIL bounds
 * ride r6(W/240) = 0.070833 (the exact value is 0.0708333…), so rail z assertions
 * pin at precision 6 and rail-vs-post plan containment at 1e-5.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as M from '../../tools/st-george/law.mjs';

const law = M.buildLaw();
const balusters = law.classes.find((c) => c.id === 'balusters');
const rails = law.classes.find((c) => c.id === 'balcony-rails');
if (!balusters) throw new Error('missing balusters');
if (!rails) throw new Error('missing balcony-rails');
const W = M.CONSTANTS.W.value;
const L = M.CONSTANTS.L.value;
const X0 = M.X0;
const AXIS_Z = M.AXIS_Z;
const DESIGN = M.DESIGN;
const height = M.CEILING_Y - M.FLOOR_Y;
const deckTop = M.FLOOR_Y + height * (DESIGN.balconyHeight + DESIGN.balconyThickness);
const _railHeight = height * M.BALUSTRADE.railHeightFraction;
const railTop = deckTop + height * DESIGN.railingHeight;
const postHalf = M.BALUSTRADE.postWidth / 2;
const _postPitch = L / M.BALUSTRADE.postsPerSide;

const bounds = (i) => {
  const vertices = i.faces.flatMap((f) => f.vertices);
  return {
    min: [0, 1, 2].map((a) => Math.min(...vertices.map((v) => v[a]))),
    max: [0, 1, 2].map((a) => Math.max(...vertices.map((v) => v[a]))),
  };
};
const overlaps = (a, b) =>
  [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 1e-9);

const expectedRailIds = ['-1', '1'].flatMap((side) => [
  `balcony-baserail-${side}`,
  `balcony-handrail-${side}`,
]);
const expectedPostIds = ['-1', '1'].flatMap((side) =>
  Array.from({ length: M.BALUSTRADE.postsPerSide }, (_, k) => `baluster-${side}-${k}`),
);

describe('balustrade AL-SG-7', () => {
  it('A1: 376 posts + 4 rails on slot 5, exact ids, class metadata and caps', () => {
    expect(balusters.instances).toHaveLength(376);
    expect(rails.instances).toHaveLength(4);
    expect(balusters.instances.map((i) => i.id)).toEqual(expectedPostIds);
    expect(rails.instances.map((i) => i.id)).toEqual(expectedRailIds);
    for (const group of [balusters, rails])
      expect(group.instances.every((i) => i.faces.every((f) => f.materialSlot === 5))).toBe(true);
    expect(balusters).toMatchObject({
      source: 'I',
      formSource: 'DETAIL',
      censusStatus: 'provisional',
      caps: { drawnTriangles: 4000, draws: 0 },
    });
  });

  it('A2: the refined rails span deckTop 17.05 to railTop 17.80', () => {
    const all = rails.instances.map(bounds);
    expect(Math.min(...all.map((b) => b.min[1]))).toBeCloseTo(17.05, 9);
    expect(Math.max(...all.map((b) => b.max[1]))).toBeCloseTo(17.8, 9);
    expect(deckTop).toBeCloseTo(17.05, 9);
    expect(railTop).toBeCloseTo(17.8, 9);
  });

  it('A3: every post is W/160 square, y 17.15-17.70, gap 0.14375, no overlap, inside the field', () => {
    const postBoxes = balusters.instances.map(bounds);
    for (const [n, b] of postBoxes.entries()) {
      expect(b.max[0] - b.min[0]).toBeCloseTo(W / 160, 9);
      expect(b.max[2] - b.min[2]).toBeCloseTo(W / 160, 9);
      expect(b.min[1]).toBeCloseTo(17.15, 9);
      expect(b.max[1]).toBeCloseTo(17.7, 9);
      void n;
    }
    for (const side of ['-1', '1']) {
      const sidePosts = balusters.instances
        .filter((i) => i.id.startsWith(`baluster-${side}-`))
        .map(bounds)
        .sort((a, b) => a.min[0] - b.min[0]);
      for (let k = 1; k < sidePosts.length; k += 1) {
        expect(sidePosts[k].min[0] - sidePosts[k - 1].max[0]).toBeCloseTo(0.14375, 9);
        expect(overlaps(sidePosts[k - 1], sidePosts[k])).toBe(false);
      }
      expect(sidePosts[0].min[0]).toBeGreaterThanOrEqual(X0 + 0.05);
      expect(sidePosts[sidePosts.length - 1].max[0]).toBeLessThanOrEqual(X0 + L - 0.05);
    }
  });

  it('A4: posts on the gallery lines inside the rail plan band; rails identical per side', () => {
    for (const [side, signed] of [
      ['-1', -1],
      ['1', 1],
    ]) {
      const innerZ = AXIS_Z + signed * W * DESIGN.balconyInnerWidth;
      const sidePosts = balusters.instances
        .filter((i) => i.id.startsWith(`baluster-${side}-`))
        .map(bounds);
      for (const b of sidePosts) expect((b.min[2] + b.max[2]) / 2).toBeCloseTo(innerZ, 9);
      const base = bounds(rails.instances.find((i) => i.id === `balcony-baserail-${side}`));
      const hand = bounds(rails.instances.find((i) => i.id === `balcony-handrail-${side}`));
      for (const a of [0, 2]) {
        expect(base.min[a]).toBeCloseTo(hand.min[a], 6);
        expect(base.max[a]).toBeCloseTo(hand.max[a], 6);
      }
      const railHalf = M.BALUSTRADE.railWidth / 2;
      expect(postHalf).toBeLessThan(railHalf);
      for (const b of sidePosts) {
        expect(b.min[2]).toBeGreaterThanOrEqual(base.min[2] - 1e-5);
        expect(b.max[2]).toBeLessThanOrEqual(base.max[2] + 1e-5);
      }
    }
  });

  it('A5: no post intersects any instance of any other class (AABB, shared faces allowed)', () => {
    const postBoxes = balusters.instances.map(bounds);
    const others = law.classes
      .filter((c) => c.id !== 'balusters')
      .flatMap((c) => c.instances.map((i) => ({ id: `${c.id}/${i.id}`, b: bounds(i) })));
    for (const pb of postBoxes)
      for (const other of others) expect(overlaps(pb, other.b), `${other.id}`).toBe(false);
  });

  it('A6: the posts adopt host balcony-rails cells (rg-f5); no atlas cells of their own', () => {
    expect(balusters.lightmap).toBe('adopted');
    expect(balusters.lightmapHost).toBe('balcony-rails');
    expect(balusters.islandClass).toBe(
      'adopted host cells (rg-f5 pattern); no atlas cells of their own',
    );
    const census = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../tools/st-george/census.json', import.meta.url)),
        'utf8',
      ),
    );
    const row = census.rows.find((r) => r.id === 'balusters');
    expect(row).toBeTruthy();
    expect(row.lightmap).toMatchObject({
      adopted: true,
      host: 'balcony-rails',
      islandClass: 'adopted host cells (rg-f5 pattern); no atlas cells of their own',
      texelsPerMetreFinal: 0,
      texelsPerMetreShell: 0,
    });
    // adopted rows carry placedCount = the instance count (the chandeliers' rg-f5
    // precedent: 5 fixtures, 48 panes); the no-cells truth is the zero texel densities.
    expect(row.placedCount).toBe(376);
  });

  it('A7: the normal-path census: draws 17, drawn <= 62474, patches 1259, canvasM at the measured 148.606 under the round cap 152', () => {
    const census = JSON.parse(
      readFileSync(
        fileURLToPath(new URL('../../tools/st-george/census.json', import.meta.url)),
        'utf8',
      ),
    );
    expect(census.totals.draws).toBe(17);
    // Reply 5-reopen-thinker (2026-12-13): the optical envelope (head swept-witness)
    // certified 62,474 drawn plan triangles and the plan gate moves to 63,000
    // (90 % × 70,000); the stale room-total headroom 45,588 (head swept-witness's
    // «breaks at the next successful emit») re-pins to the certified figure.
    expect(census.totals.triangles).toBeLessThanOrEqual(62474);
    const row = census.rows.find((r) => r.id === 'balusters');
    expect(row.triangles.drawn).toBeLessThanOrEqual(4000);
    expect(law.lighting.lmChart.patchCount).toBe(1259);
    // The design's ≤144.0 was its own estimate; the thinker's decision cap is ≤152.
    // Measured 148.606 at integration: the 24 refined rail patches are pad-dominated
    // (LM_PAD_PX × canvasM scaling) — placedDemand rose ~1,180 m² despite the −70 m²
    // of area. Orchestrator ruling 2026-12-09: the pin asserts the round cap, the
    // measured value is pinned beside it, the chart economy (the deferred divergence)
    // reclaims the growth next round.
    expect(law.lighting.lmChart.canvasM).toBeCloseTo(148.606, 2);
    expect(law.lighting.lmChart.canvasM).toBeLessThanOrEqual(152);
  });

  it('A8: no exported baluster face has a positive-y normal (the eye-plane rule held in export)', () => {
    for (const i of balusters.instances)
      for (const f of i.faces) {
        const up = f.normal[1] > 1e-9;
        if (up) expect(f.visibility, f.id).toBe('bake-only');
        if (f.visibility !== 'bake-only') expect(f.normal[1], f.id).toBeLessThanOrEqual(1e-9);
      }
  });

  it('A9: every rail sightline (subject, RELIEF, THRONE_RISE) clears every rail and post box', () => {
    const boxes = [...rails.instances, ...balusters.instances].map((i) => ({
      id: i.id,
      min: i.min,
      max: i.max,
    }));
    const targets = [M.RELIEF, M.THRONE_RISE];
    for (const stop of law.rail) {
      const segments = [[stop.position, stop.subject], ...targets.map((t) => [stop.position, t])];
      for (const [from, to] of segments)
        for (const box of boxes)
          expect(M.segmentHitsBox(from, to, box.min, box.max), `${stop.id} -> ${box.id}`).toBe(
            false,
          );
    }
  });
});
