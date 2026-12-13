/**
 * DEC-037 — the Alexander Column: the nine invariants (brief 11 §2).
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { samplePosition } from '../src/camera/rail';
import {
  SQUARE_RAIL,
  SQUARE_S0_GAZE,
  SQUARE_S0B_GAZE,
  SQUARE_S1_GAZE,
  SQUARE_SH_GAZE,
} from '../src/camera/square-rail';
import {
  buildColumn,
  columnThrowBakes,
  patchColumnNightShader,
  setColumnNight,
  setColumnOpacity,
} from '../src/procedural/column';
import { GROUND_SNOW_FRAGMENT_BODY } from '../src/procedural/ground-snow';
import { sampleSky } from '../src/sky/appearance';
import {
  type ArrivalState,
  advanceArrival,
  initialArrival,
  presentationForArrival,
} from '../src/sky/arrival';
import {
  COLUMN_BEARING,
  COLUMN_CAPITAL,
  COLUMN_CROSS_HEIGHT_M,
  COLUMN_CROWN_RAY,
  COLUMN_ERA,
  COLUMN_FESTOON,
  COLUMN_FIGURE,
  COLUMN_FIGURE_HEIGHT_M,
  COLUMN_FINIAL_BAND_M,
  COLUMN_PEDESTAL,
  COLUMN_PLINTH,
  COLUMN_RAIL_CLEARANCE_M,
  COLUMN_RECEIVERS,
  COLUMN_RELIEF,
  COLUMN_ROLL_PROFILE,
  COLUMN_SHAFT,
  COLUMN_SHAFT_PEAK_ROW_M,
  COLUMN_SOURCE,
  COLUMN_THROW,
  COLUMN_TOTAL_HEIGHT_M,
  COLUMN_TRIANGLE_CEILING,
  COLUMN_X,
  COLUMN_Y,
  COLUMN_Z,
  columnContactScreenAt,
  columnCrownRayY,
  columnThrowEnvelopeAt,
  columnThrowFieldAt,
  FACADE_OUTER_FACE_Z,
  SUN_SHADOW_FIT,
  shaftProfile,
} from '../src/world/column';
import {
  GROUND_LANE,
  GROUND_LANE_LINE,
  GROUND_SNOW_FRESH_LINEAR,
  GROUND_SNOW_TRAMPLED_LINEAR,
  GROUND_TRAMPLE_BASE,
  groundSnowAlbedo,
  laneValue,
} from '../src/world/ground-snow';
import type { LinearRgb } from '../src/world/night-facade';

type V3 = readonly [number, number, number];
const RAD = Math.PI / 180;

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const stopAt = (i: number) => {
  const s = SQUARE_RAIL.stops[i];
  if (!s) throw new Error(`square stop ${i} missing`);
  return s;
};

describe('1 · the sourced chain', () => {
  it('sums 3.9 + 4.25 + 25.6 + 13.75 = 47.5; the cross tops out; the figure and cross pins', () => {
    const sum =
      COLUMN_PLINTH.heightM + COLUMN_PEDESTAL.heightM + COLUMN_SHAFT.heightM + COLUMN_FINIAL_BAND_M;
    expect(sum).toBeCloseTo(COLUMN_TOTAL_HEIGHT_M, 9);
    expect(COLUMN_FINIAL_BAND_M).toBeCloseTo(13.75, 12);
    expect(COLUMN_Y.crossTop).toBe(COLUMN_TOTAL_HEIGHT_M);
    expect(COLUMN_Y.crossBottom + COLUMN_CROSS_HEIGHT_M).toBeCloseTo(47.5, 9);
    expect(COLUMN_FIGURE_HEIGHT_M).toBe(4.26);
    expect(COLUMN_CROSS_HEIGHT_M).toBe(6.4);
    expect(COLUMN_Y.shaftTop).toBeCloseTo(33.75, 9);
    expect(COLUMN_Y.crossBottom - COLUMN_Y.shaftTop).toBeCloseTo(7.35, 9);
  });

  it('allocates the capital and angel pedestal under the cross; the feet stand on the dome', () => {
    expect(COLUMN_Y.domeTop - COLUMN_Y.shaftTop).toBeLessThanOrEqual(
      COLUMN_Y.crossBottom - COLUMN_Y.shaftTop,
    );
    expect(COLUMN_Y.figureTop - COLUMN_Y.domeTop).toBeCloseTo(COLUMN_FIGURE_HEIGHT_M, 9);
    expect(COLUMN_Y.figureTop).toBeGreaterThan(COLUMN_Y.crossBottom); // the pole rises behind it
    expect(COLUMN_Y.figureTop).toBeLessThan(COLUMN_Y.crossTop);
  });

  it('resolves the shaft radii monotone non-increasing, end-exact, inside the pedestal', () => {
    const profile = shaftProfile();
    // RETAINED (the shaft-rake head): the profile carries the preserved 9.20 m row (the ONE
    // added foot row, spliced after the base ring) beside the owned rings — the retired
    // gain curve's topology stays.
    expect(profile).toHaveLength(COLUMN_SHAFT.rings + 2);
    expect(profile[1]?.[1]).toBe(COLUMN_SHAFT_PEAK_ROW_M - COLUMN_Y.pedestalTop);
    expect(profile[0]?.[0]).toBe(1.83);
    expect(profile.at(-1)?.[0]).toBe(1.575);
    for (let k = 1; k < profile.length; k++) {
      expect(profile[k]?.[0] ?? Number.NaN).toBeLessThanOrEqual(profile[k - 1]?.[0] ?? Number.NaN);
    }
    const halfPlinth = COLUMN_PLINTH.footprintM / 2;
    for (const r of [
      COLUMN_SHAFT.baseRadiusM,
      COLUMN_CAPITAL.echinusTopRadiusM,
      COLUMN_CAPITAL.abacusWidthM / 2,
      COLUMN_FIGURE.baseRadiusM,
    ]) {
      expect(r).toBeLessThan(halfPlinth);
    }
    expect(COLUMN_SHAFT.baseRadiusM).toBeLessThan(COLUMN_PEDESTAL.widthM / 2);
    expect(COLUMN_PEDESTAL.widthM).toBeLessThan(COLUMN_PLINTH.footprintM);
  });

  it('recuts the bearing: the cap assembly fills the free 0.575 m and crowns past the lip', () => {
    const b = COLUMN_BEARING;
    // The free zone: the pedestal's height above the relief band's top edge — the assembly must
    // fill it exactly, so the pinned shaft onset (y 8.15) stays the roll's head.
    const free = COLUMN_PEDESTAL.heightM - (COLUMN_PEDESTAL.heightM + COLUMN_RELIEF.heightM) / 2;
    expect(b.returnH + b.lipH + b.rollH).toBeCloseTo(free, 9);
    const lipHalf = COLUMN_PEDESTAL.widthM / 2 + b.lipProjectionM;
    expect(lipHalf).toBeGreaterThan(COLUMN_PEDESTAL.widthM / 2); // the lip projects
    expect(b.rollCrownRadiusM).toBeGreaterThan(lipHalf); // the crown overhangs the lip: from
    // the below-eye walk, a roll recessed behind a projecting lip is invisible — the overhang
    // is the rounded seat's only read
    const profile = COLUMN_ROLL_PROFILE;
    expect(profile[0]?.[1]).toBe(0); // the bed sits on the lip's top face
    expect(profile[0]?.[0]).toBeLessThan(COLUMN_PEDESTAL.widthM / 2); // …inside the lip's plane
    const last = profile.length - 1;
    expect(profile[last]?.[0]).toBe(COLUMN_SHAFT.baseRadiusM); // the join at the shaft base
    expect(profile[last]?.[1]).toBeCloseTo(b.rollH, 9);
    const prev = profile[last - 1];
    expect((profile[last]?.[0] ?? 0) - (prev?.[0] ?? 0)).toBe(0); // the closing band is
    // tangent-vertical: the cylindrical light reads through the join without a crease
    expect((prev?.[1] ?? 0) - (profile[last]?.[1] ?? 0)).toBeLessThan(0); // bottom-up lathe
  });
  it('hangs the festoon between the hard floor and the straight course above', () => {
    const f = COLUMN_FESTOON;
    // The relief band's top edge (y 7.575) — THE HARD FLOOR; the lip's top edge (y 7.97).
    const floor = COLUMN_Y.plinthTop + COLUMN_PEDESTAL.heightM / 2 + COLUMN_RELIEF.heightM / 2;
    const lipTop = floor + COLUMN_BEARING.returnH + COLUMN_BEARING.lipH;
    expect(f.endY - f.sagM).toBeGreaterThan(floor); // the sag clears the floor with room
    expect(f.topY).toBeLessThan(lipTop); // flush under the lip: the course above stays straight
    expect(f.shoulderTopY).toBeGreaterThan(lipTop); // the shared return rises over the ledge
    expect(f.shoulderBottomY).toBeGreaterThan(floor); // the shoulder stays above the floor too
    const half = COLUMN_PEDESTAL.widthM / 2;
    expect(f.leafSpreadM + f.leafWidthM / 2).toBeLessThan(half - f.shoulderM / 2); // the
    // outermost leaf clears the shoulder's inner face — the binding owns the corner
  });
});

describe('1b · the festoon hang, recorrected (the oak correction: the drop at mid-span)', () => {
  const build = buildColumn();
  const pos = build.mesh.geometry.getAttribute('position');

  // The built south face (side 0 — no quarter rotation), read straight off the merged
  // geometry: the lower back edge at z 2.98, the lower front edge at z 3.05. Only the south
  // face's festoon can carry these (x, z) pairs — the other three faces' quarter rotations
  // map them elsewhere.
  const builtLowerY = (x: number, z: number): number => {
    const ys: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i) - x) < 1e-4 && Math.abs(pos.getZ(i) - z) < 1e-4) {
        ys.push(pos.getY(i));
      }
    }
    expect(ys.length).toBeGreaterThan(0);
    return Math.min(...ys); // the lower edge — the front-top row rides the same (x, z)
  };

  it('hangs the parabola the design wanted: 7.90 at the ends, 7.66 at mid-span', () => {
    // The three stations x −2.70 / 0 / +2.70, within 0.00001 m — the inversion the review
    // caught (the drop sitting at the ends) cannot pass these pins: they see WHICH station
    // is lowest, not just that something clears the floor.
    expect(builtLowerY(-2.7, 2.98)).toBeCloseTo(7.9, 5); // the back edge: the ends up
    expect(builtLowerY(0, 2.98)).toBeCloseTo(7.66, 5); // …the drop sits at mid-span
    expect(builtLowerY(2.7, 2.98)).toBeCloseTo(7.9, 5);
    expect(builtLowerY(-2.7, 3.05)).toBeCloseTo(7.93, 5); // the lower outline = back + rise
    expect(builtLowerY(0, 3.05)).toBeCloseTo(7.69, 5);
    expect(builtLowerY(2.7, 3.05)).toBeCloseTo(7.93, 5);
  });

  it('refits the five leaves: every transformed corner ahead of the front, under the lip, over the outline', () => {
    const f = COLUMN_FESTOON;
    const lipFace = COLUMN_PEDESTAL.widthM / 2 + COLUMN_BEARING.lipProjectionM; // 2.95
    const front = lipFace + f.frontProudM; // the swag's front curtain (3.05)
    // The piecewise-linear lower outline (the front-bottom row across the 9 stations).
    const frontBottomAt = (x: number): number => {
      const step = (2 * f.spanHalfM) / f.stations;
      const j = Math.min(f.stations - 1, Math.max(0, Math.floor((x + f.spanHalfM) / step)));
      const s0 = -f.spanHalfM + step * j;
      const y = (s: number) => f.endY - f.sagM * (1 - (s / f.spanHalfM) ** 2) + f.underRiseM;
      return y(s0) + ((y(s0 + step) - y(s0)) * (x - s0)) / step;
    };
    // The law's five transformed quads — the same tilt → yaw → translate order festoonLeaf
    // applies, re-derived from the constants so the pins stay the law, not the code path.
    const quads: Array<Array<[number, number, number]>> = [];
    for (let k = 0; k < f.leaves; k++) {
      const s = -f.leafSpreadM + (2 * f.leafSpreadM * k) / (f.leaves - 1);
      const backY = f.endY - f.sagM * (1 - (s / f.spanHalfM) ** 2);
      const tx = k % 2 === 1 ? f.leafTiltDeg * RAD : 0; // the value step on the odd stations
      const ty = (s / f.spanHalfM) * f.leafTurnDeg * RAD; // the yaw toward the binding
      const z0 = lipFace + f.frontProudM + f.leafOffsetM + (k % 2) * f.leafOffsetStepM;
      const hx = f.leafWidthM / 2;
      const hy = f.leafHeightM / 2;
      const corner = (lx: number, ly: number): [number, number, number] => {
        const y1 = ly * Math.cos(tx); // rotateX about the leaf's centre (the plane at z 0)
        const z1 = ly * Math.sin(tx);
        return [
          s + lx * Math.cos(ty) + z1 * Math.sin(ty), // then rotateY about the leaf's centre
          backY + f.leafClearanceM + hy + y1,
          z0 - lx * Math.sin(ty) + z1 * Math.cos(ty),
        ];
      };
      quads.push([corner(-hx, -hy), corner(hx, -hy), corner(hx, hy), corner(-hx, hy)]);
    }
    // The built south-face leaf vertices (proud of the 3.05 curtain; the bands, the
    // shoulders and the other three faces never enter this window).
    const built: Array<[number, number, number]> = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (z > front + 0.004 && z < front + 0.2 && Math.abs(x) < f.leafSpreadM + 0.4) {
        built.push([x, y, z]);
      }
    }
    expect(built).toHaveLength(f.leaves * 6); // five leaf planes, two triangles each
    const matched: Array<Array<[number, number, number]>> = [];
    for (const quad of quads) {
      const found: Array<[number, number, number]> = [];
      for (const [ex, ey, ez] of quad) {
        let best: [number, number, number] | undefined;
        let bestD = Infinity;
        for (const b of built) {
          const d = Math.hypot(b[0] - ex, b[1] - ey, b[2] - ez);
          if (d < bestD) {
            bestD = d;
            best = b;
          }
        }
        expect(bestD).toBeLessThan(1e-5); // the built quad IS the law's transformed corners
        found.push(best as [number, number, number]);
      }
      matched.push(found);
      for (const [x, y, z] of found) {
        expect(z).toBeGreaterThan(front); // strictly ahead of the front curtain
        expect(y).toBeLessThan(f.topY); // below the lip's top edge (7.965)
        expect(y).toBeGreaterThan(frontBottomAt(x)); // above the lower outline at its own x
      }
    }
    // Adjacent x extents overlap — the leaves gather instead of stringing apart.
    for (let k = 0; k + 1 < f.leaves; k++) {
      const a = matched[k] as Array<[number, number, number]>;
      const b = matched[k + 1] as Array<[number, number, number]>;
      const lo = Math.max(Math.min(...a.map((c) => c[0])), Math.min(...b.map((c) => c[0])));
      const hi = Math.min(Math.max(...a.map((c) => c[0])), Math.max(...b.map((c) => c[0])));
      expect(hi - lo).toBeGreaterThan(0); // the shared x extent exists
    }
  });
});

describe('2 · one draw, one material, the exact count', () => {
  const build = buildColumn();

  it('builds 1,410 triangles under the 1,500 ceiling (the preserved 9.20 m row adds 48)', () => {
    expect(build.triangles).toBe(1410);
    expect(build.triangles).toBeLessThanOrEqual(COLUMN_TRIANGLE_CEILING);
    expect(build.mesh.geometry.getAttribute('position').count).toBe(1410 * 3);
  });

  it('is one mesh, one Lambert, vertex colours, no groups', () => {
    expect(build.mesh.children).toHaveLength(0);
    expect(build.mesh.geometry.groups).toHaveLength(0);
    expect(build.mesh.material).toBe(build.material);
    expect(build.material).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect(build.material.vertexColors).toBe(true);
    expect(build.material.transparent).toBe(true);
    // RETAINED (the shaft-rake head): the colour attribute is itemSize 4 — the vertex alpha
    // now carries the constant part response, the throat idiom's own carrier. The one-mesh /
    // one-Lambert / vertexColors / 0-groups pins above stay.
    expect(build.mesh.geometry.getAttribute('color').itemSize).toBe(4);
    // AMENDED (the CONTINGENCY): the material carries ONE material-local shader hook per
    // variant — the trivial bake hook or the 9c63548 field hook — never a general
    // facility. The customProgramCacheKey row is REPLACED by the bake gate's explicit
    // keys (the recorded amendment: two onBeforeCompile variants need distinct keys —
    // three's toString-based default would also distinguish them, but the artifact's
    // strings are the law).
    expect(build.material.onBeforeCompile).not.toBe(THREE.Material.prototype.onBeforeCompile);
    expect(build.material.customProgramCacheKey?.()).toBe(
      build.material.customProgramCacheKey?.() === 'column-throw-bake'
        ? 'column-throw-bake'
        : 'column-throw-field',
    );
    expect(build.mesh.castShadow).toBe(true);
    expect(build.mesh.receiveShadow).toBe(true);
  });

  it('the bake gate picks the variant: bake → the trivial hook + the baked alpha, field → the 9c63548 hook + the raw response', () => {
    // The CONTINGENCY ONLY (the artifact's pins): buildColumn(false) installs the field
    // patch with the OLD assertions; buildColumn(true) installs the new trivial one.
    const baked = buildColumn(true);
    const field = buildColumn(false);
    expect(baked.material.customProgramCacheKey?.()).toBe('column-throw-bake');
    expect(field.material.customProgramCacheKey?.()).toBe('column-throw-field');
    // The bake hook's fragment (the new trivial two lines):
    const bakeShader = {
      vertexShader: 'void main() {}',
      fragmentShader:
        'void main() {\n\tvec3 totalEmissiveRadiance = emissive;\n\t#include <color_fragment>\n}',
    };
    (baked.material.onBeforeCompile as unknown as (shader: object) => void)(bakeShader);
    expect(bakeShader.fragmentShader).toContain(
      '#include <color_fragment>\n\ttotalEmissiveRadiance = emissive * vColor.a * vColor.rgb;\n\tdiffuseColor.a = opacity;',
    );
    // The field hook's fragment (the OLD assertions, restored from 9c63548): the varyings
    // declared on both sides, the per-fragment field, the alpha restore, the loud failure.
    const fieldShader = {
      vertexShader:
        'void main() {\n\t#include <common>\n\t#include <beginnormal_vertex>\n\t#include <begin_vertex>\n}',
      fragmentShader:
        'void main() {\n\t#include <common>\n\tvec3 totalEmissiveRadiance = emissive;\n\t#include <color_fragment>\n}',
    };
    (field.material.onBeforeCompile as unknown as (shader: object) => void)(fieldShader);
    expect(fieldShader.vertexShader).toContain('varying vec3 vColumnPos;');
    expect(fieldShader.vertexShader).toContain('varying vec3 vColumnNormal;');
    expect(fieldShader.vertexShader).toContain('vColumnNormal = objectNormal;');
    expect(fieldShader.vertexShader).toContain('vColumnPos = transformed;');
    expect(fieldShader.fragmentShader).toContain('varying vec3 vColumnPos;');
    expect(fieldShader.fragmentShader).toContain('vColumnPos');
    expect(fieldShader.fragmentShader).toContain('vColumnNormal');
    expect(fieldShader.fragmentShader).toContain('colAtten');
    expect(fieldShader.fragmentShader).toContain('colCos');
    expect(fieldShader.fragmentShader).toContain('colFeather');
    expect(fieldShader.fragmentShader).toContain('colShadow');
    expect(fieldShader.fragmentShader).toContain('colEnv');
    expect(fieldShader.fragmentShader).toContain('vColor.rgb');
    expect(fieldShader.fragmentShader).toContain('vColor.a');
    expect(fieldShader.fragmentShader).toContain('diffuseColor.a = opacity;');
    expect(fieldShader.fragmentShader).toContain(
      `if (vColumnPos.y < ${COLUMN_CROWN_RAY.crownY.toFixed(2)})`,
    );
    // The baked build's alpha carries the field × response; the field build's carries the
    // raw response — the same vertex classified both ways (the pedestal body's band).
    const bakeAlpha = baked.mesh.geometry.getAttribute('color');
    const fieldAlpha = field.mesh.geometry.getAttribute('color');
    const bakePos = baked.mesh.geometry.getAttribute('position');
    const bakeNrm = baked.mesh.geometry.getAttribute('normal');
    let seen = 0;
    for (let i = 0; i < bakePos.count; i++) {
      const y = bakePos.getY(i);
      const plan = Math.max(Math.abs(bakePos.getX(i)), Math.abs(bakePos.getZ(i)));
      // The pedestal body's front/back rims: the box is 1-segment, so its vertices sit on
      // the two rings (plan 2.8, y 3.9 / 7.575) — both carry the body's response.
      if (
        Math.abs(plan - COLUMN_PEDESTAL.widthM / 2) < 1e-3 &&
        (Math.abs(y - COLUMN_Y.plinthTop) < 1e-3 ||
          Math.abs(y - (COLUMN_Y.plinthTop + COLUMN_PEDESTAL.heightM - COLUMN_RELIEF.heightM / 2)) <
            1e-3)
      ) {
        seen++;
        expect(fieldAlpha.getW(i)).toBeCloseTo(COLUMN_RECEIVERS.pedestalBody, 6);
        expect(bakeAlpha.getW(i)).toBe(
          Math.fround(
            columnThrowFieldAt(
              bakePos.getX(i),
              y,
              bakePos.getZ(i),
              bakeNrm.getX(i),
              bakeNrm.getY(i),
              bakeNrm.getZ(i),
              COLUMN_RECEIVERS.pedestalBody,
            ),
          ),
        );
        if (seen >= 50) break;
      }
    }
    expect(seen).toBeGreaterThanOrEqual(8);
  });
});

describe('2b · the common southern throw (shaft-rake + catch-under-the-lip)', () => {
  // The bake build (the iOS path) — the classifier's exact compares are the bake's.
  const build = buildColumn(true);

  it('assigns the receivers: alpha = the baked field × the part response; the near stone carries the throw, the lip catches, the seat and the hidden returns excluded', () => {
    const alpha = build.mesh.geometry.getAttribute('color');
    const pos = build.mesh.geometry.getAttribute('position');
    const nrm = build.mesh.geometry.getAttribute('normal');
    const rcv = COLUMN_RECEIVERS;
    const pw = COLUMN_PEDESTAL.widthM;
    const capBottom = COLUMN_Y.plinthTop + COLUMN_PEDESTAL.heightM / 2 + COLUMN_RELIEF.heightM / 2;
    const lipBottom = capBottom + COLUMN_BEARING.returnH;
    const lipTop = lipBottom + COLUMN_BEARING.lipH;
    const lipFace = pw / 2 + COLUMN_BEARING.lipProjectionM;
    const returnPlan = pw / 2 - COLUMN_BEARING.returnInsetM;
    // The oak's plan signature: the bands' front (3.05) and the leaves (to 3.09) run out
    // past everything below the roll; the bands' back row rides 2.98 between the lip's
    // face (2.95) and nothing else in its y range; the shoulders' inner faces ride 2.535.
    const isFestoon = (plan: number, fy: number): boolean =>
      plan > 3.03 ||
      (plan >= 2.97 && fy > 7.6 + 1e-6 && fy < lipTop - 1e-6) ||
      (Math.abs(plan - (pw / 2 - COLUMN_FESTOON.shoulderM / 2)) < 1e-3 &&
        (Math.abs(fy - COLUMN_FESTOON.shoulderBottomY) < 1e-6 ||
          Math.abs(fy - COLUMN_FESTOON.shoulderTopY) < 1e-6));
    const seen: Record<string, number> = {};
    const bump = (k: string): void => {
      seen[k] = (seen[k] ?? 0) + 1;
    };
    // The exact baked value at a vertex for a candidate response (the same Float32
    // inputs merge used, so the compare is exact — the artifact's Math.fround route).
    const baked = (
      vx: number,
      vy: number,
      vz: number,
      vnx: number,
      vny: number,
      vnz: number,
      r: number,
    ): number => Math.fround(columnThrowFieldAt(vx, vy, vz, vnx, vny, vnz, r));
    // The baked values for the whole law set — the global per-vertex check draws from it.
    const lawSet = [
      0,
      rcv.plinthStep,
      rcv.relief,
      rcv.festoon,
      rcv.pedestalBody,
      rcv.lip,
      rcv.shaft,
    ];
    let maxShaft = 0;
    let maxPedestal = 0;
    let maxLip = 0;
    for (let i = 0; i < pos.count; i++) {
      const a = alpha.getW(i);
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const nx = nrm.getX(i);
      const ny = nrm.getY(i);
      const nz = nrm.getZ(i);
      const plan = Math.max(Math.abs(x), Math.abs(z)); // the plan half-width proxy
      // AMENDED (the bake): every vertex's alpha is the baked field × its part response —
      // exact against the same inputs. The candidate set is the law's responses.
      expect(
        lawSet.some((r) => a === baked(x, y, z, nx, ny, nz, r)),
        `alpha ${a} at (${x}, ${y}, ${z})`,
      ).toBe(true);
      expect(Number.isFinite(a) && a >= 0 && a <= 1).toBe(true); // finite, in [0, 1]
      if (y < COLUMN_Y.plinthTop - 1e-6) {
        expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.plinthStep)); // the near work, restrained
        bump('plinth');
      } else if (y < capBottom - 1e-6) {
        if (Math.abs(plan - (pw / 2 + COLUMN_RELIEF.standoffM)) < 2e-3) {
          expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.relief)); // the panel: the bronze keeps its weight
          bump('relief');
        } else if (Math.abs(y - COLUMN_Y.plinthTop) < 1e-6) {
          // The plinth's top-face rim and the pedestal's bottom rim share the y 3.9 ring —
          // both responses lawfully occur there (the plinth step 0.3, the body 0.45).
          expect(
            a === baked(x, y, z, nx, ny, nz, rcv.plinthStep) ||
              a === baked(x, y, z, nx, ny, nz, rcv.pedestalBody),
          ).toBe(true);
          bump('pedestal');
        } else {
          expect(plan).toBeLessThanOrEqual(pw / 2 + 1e-3); // nothing else lives in the band
          expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.pedestalBody)); // the wide near face, restrained
          bump('pedestal');
        }
      } else if (y < lipBottom - 1e-6) {
        if (isFestoon(plan, y)) {
          expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.festoon)); // the oak crosses the return's y band
          bump('festoon');
        } else if (Math.abs(y - capBottom) < 1e-3 && plan <= pw / 2 + 1e-3) {
          // The 7.575 ring is position-shared: the pedestal's top rim and the return's
          // bottom rim (excluded) lawfully coincide there.
          expect(a === 0 || a === baked(x, y, z, nx, ny, nz, rcv.pedestalBody)).toBe(true);
          bump('pedestal');
        } else if (Math.abs(plan - (pw / 2 + COLUMN_RELIEF.standoffM)) < 2e-3) {
          // The relief's top rim rides the same ring (Float32, again).
          expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.relief));
          bump('relief');
        } else {
          expect(plan).toBeLessThanOrEqual(returnPlan + 1e-3);
          expect(a).toBe(0); // the recessed return course: rejected, hidden round the back
          bump('return');
        }
      } else if (y < lipTop - 1e-6) {
        if (isFestoon(plan, y)) {
          expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.festoon));
          bump('festoon');
        } else if (Math.abs(y - lipBottom) < 1e-6 && plan <= returnPlan + 1e-3) {
          // The shared ring: the return's top rim (excluded) meets the soffit's inner
          // edge — both lawfully occur at the coincident position, and each is counted.
          expect(a === 0 || a === baked(x, y, z, nx, ny, nz, rcv.lip)).toBe(true);
          if (a === 0) {
            bump('return'); // the return course's own rim: the rejection is observable here
          } else {
            bump('soffit'); // the lip's down-facing soffit — the catch
          }
        } else {
          expect(plan).toBeCloseTo(lipFace, 6);
          expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.lip)); // the projecting course's fascia + soffit rims
          bump('lip');
        }
      } else if (y < COLUMN_Y.pedestalTop - 1e-6) {
        // The boundary rings (7.575 / 7.75 / 7.97) are position-shared between the excluded
        // seat work and the lit course/oak — only the lawfully-coincident pairs are asserted.
        if (isFestoon(plan, y)) {
          expect(a).toBe(baked(x, y, z, nx, ny, nz, rcv.festoon)); // the leaves rise past the seat's y band
          bump('festoon');
        } else if (Math.abs(y - lipTop) < 1e-6 && plan > 2.56 && plan < 2.94) {
          expect(a).toBe(0); // the cap head's soffit ring + the sealing top deck: the seat
          bump('seat-ring');
        } else if (Math.abs(y - lipTop) < 1e-6 && Math.abs(plan - lipFace) < 1e-3) {
          // The fascia's top rim rides the 7.97 ring against the cap head's outer edge —
          // both responses lawfully occur at the coincident position.
          expect(a === 0 || a === baked(x, y, z, nx, ny, nz, rcv.lip)).toBe(true);
          if (a === baked(x, y, z, nx, ny, nz, rcv.lip)) bump('lip');
        } else if (y > lipTop + 1e-6) {
          // The roll's own y band: the taper region (plan ≤ 2.6) is uniquely the roll —
          // pinned dark; the outer body shares its plan range with the yawed leaves, so
          // both the roll's exclusion and the oak's bake lawfully occur there.
          if (plan <= 2.6) {
            expect(a).toBe(0); // the roll: no lit roll — the dark seat holds
            bump('roll');
          }
        }
      } else if (y < COLUMN_Y.shaftTop - 1e-6) {
        // Above the seat: the shaft's interior is the unit receiver; the roll's body and
        // the capital stay excluded (the boundary rings are position-shared, both lawful).
        if (y > COLUMN_Y.pedestalTop + 1e-6) {
          bump('shaft');
          maxShaft = Math.max(maxShaft, a);
        } else if (y > lipTop + 1e-6 && plan <= 2.6 && y < COLUMN_Y.pedestalTop - 1e-6) {
          expect(a).toBe(0); // the roll's taper region: the dark seat holds
          bump('roll');
        }
      } else if (y <= COLUMN_Y.shaftTop + 1e-6) {
        // The 33.75 ring is position-shared: the shaft's top rim and the echinus's bottom
        // rim (excluded) lawfully coincide there.
        expect(a === 0 || a === baked(x, y, z, nx, ny, nz, rcv.shaft)).toBe(true);
      } else {
        expect(a).toBe(0); // the bronze above the shaft stays excluded
      }
      // AMENDED (the bake): the alpha carries the FIELD now — the old alpha === 1 row is
      // vacuous. The artifact's rows instead: the max baked response > 0 on the shaft,
      // the pedestal body and the lip (tracked here; asserted below).
      if (y > capBottom && y < lipTop) maxPedestal = Math.max(maxPedestal, a);
      if (y >= lipBottom && y <= lipTop) maxLip = Math.max(maxLip, a);
    }
    for (const k of [
      'plinth',
      'pedestal',
      'relief',
      'return',
      'lip',
      'soffit',
      'festoon',
      'roll',
      'shaft',
    ]) {
      expect(seen[k] ?? 0).toBeGreaterThan(0); // every class is exercised
    }
    // The artifact's rows: the cap-head band (lip top < y ≤ the crown edge) is the seat.
    // Its real occupants are the roll lathe (its vertices ride the profile radii exactly)
    // and the cap head — all excluded, so alpha is exactly 0 there; the oak's leaves
    // legitimately overlap the band's y range (their bake is asserted by the classifier),
    // so the row scopes to the lathe's own radius signature.
    const crownY = COLUMN_CROWN_RAY.crownY;
    const rollRadii = new Set(COLUMN_ROLL_PROFILE.map(([radius]) => radius));
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const radial = Math.hypot(x, z);
      if (y > lipTop && y <= crownY && [...rollRadii].some((r) => Math.abs(radial - r) < 1e-4)) {
        expect(alpha.getW(i)).toBe(0);
      }
      if (y > COLUMN_Y.shaftTop + 1e-6) {
        expect(alpha.getW(i)).toBe(0); // the bronze above the shaft
      }
    }
    expect(maxShaft).toBeGreaterThan(0); // the shaft carries the baked throw
    expect(maxPedestal).toBeGreaterThan(0); // the pedestal body carries it
    expect(maxLip).toBeGreaterThan(0); // the lip catches
    // The cap head owns no unique-position vertices (its flat rings are shared with the
    // lip's rim and the roll's bed — both lawfully 0), so its exclusion rides the law's
    // assignment and the per-vertex checks above rather than a counted class.
    // AMENDED (the recalibration, kept): the ordering invariant — the near stone must
    // carry the throw, so the inversion cannot return. The model is the artifact's own:
    // the pedestal's effective incidence is its south-plane distance from the source,
    // square-on (atten ≈ 0.87 at 4.7 m); the shaft foot's is its slant distance × the
    // grazing cosine (≈ 0.60 × 0.58). The pedestal's received light may not fall below
    // 90 % of the shaft foot's.
    const atten = (d: number): number => 1 / (1 + (d / COLUMN_THROW.halfGainM) ** 2);
    const pedestalSouthPlane = COLUMN_THROW.source[2] - COLUMN_PEDESTAL.widthM / 2;
    const shaftFootSlant = Math.hypot(
      COLUMN_Y.pedestalTop - COLUMN_THROW.source[1],
      COLUMN_THROW.source[2] - COLUMN_SHAFT.baseRadiusM,
    );
    const pedestalReceived = rcv.pedestalBody * atten(pedestalSouthPlane);
    const shaftFootReceived =
      (rcv.shaft * atten(shaftFootSlant) * (COLUMN_THROW.source[2] - COLUMN_SHAFT.baseRadiusM)) /
      shaftFootSlant;
    expect(pedestalReceived).toBeGreaterThanOrEqual(shaftFootReceived * 0.9);
  });

  it("the crown ray: the steepest ray grazes the roll's outer top edge and keeps the seat dark", () => {
    const r = COLUMN_CROWN_RAY;
    // The edge: the roll's farthest-south, highest point (the profile's crown).
    expect(r.crownZ).toBe(COLUMN_BEARING.rollCrownRadiusM);
    expect(r.crownY).toBeCloseTo(8.06, 9); // the lip top 7.97 + the crown's rise 0.09
    // The steepest ray's slope runs source → edge:
    expect(r.slopeM).toBeCloseTo((r.crownY - r.sourceY) / (r.sourceZ - r.crownZ), 9);
    // At the shaft's south plane the ray sits ~10.10 m — the seat (8.15) stays below it:
    const rayAtShaft = columnCrownRayY(COLUMN_SHAFT.baseRadiusM);
    expect(rayAtShaft).toBeCloseTo(
      r.sourceY + r.slopeM * (r.sourceZ - COLUMN_SHAFT.baseRadiusM),
      9,
    );
    expect(rayAtShaft).toBeGreaterThan(COLUMN_Y.pedestalTop); // the dark contact holds
    expect(rayAtShaft).toBeLessThan(COLUMN_THROW.envelopeStartM); // the shadow owns the low shaft
    // The steepest property: every crown profile point lies on or below the ray.
    const lipTop =
      COLUMN_Y.plinthTop +
      COLUMN_PEDESTAL.heightM / 2 +
      COLUMN_RELIEF.heightM / 2 +
      COLUMN_BEARING.returnH +
      COLUMN_BEARING.lipH;
    for (const [radius, h] of COLUMN_ROLL_PROFILE) {
      expect(columnCrownRayY(radius)).toBeGreaterThanOrEqual(lipTop + h - 1e-9);
    }
    // The vertical ease-out: the return runs from 13 to 21 m (smootherstep).
    expect(columnThrowEnvelopeAt(COLUMN_THROW.envelopeStartM)).toBe(1);
    expect(columnThrowEnvelopeAt(COLUMN_THROW.envelopeStartM - 1)).toBe(1);
    expect(columnThrowEnvelopeAt(COLUMN_THROW.envelopeEndM)).toBe(0);
    expect(columnThrowEnvelopeAt(COLUMN_THROW.envelopeEndM + 1)).toBe(0);
    expect(columnThrowEnvelopeAt(17)).toBeCloseTo(0.5, 9); // the ease's midpoint
    // AMENDED (the catch-under-the-lip head): the lower receivers' regime — the cool contact
    // shade opens over the ground contact while the crown shadow stays the shaft's alone.
    expect(COLUMN_THROW.contactScreenM).toBe(0.6); // the recalibration: 1.2 → 0.6
    expect(columnContactScreenAt(0)).toBe(0); // the cool contact shade: the foot stays dark
    expect(columnContactScreenAt(COLUMN_THROW.contactScreenM)).toBe(1);
    expect(columnContactScreenAt(COLUMN_THROW.contactScreenM + 1)).toBe(1);
    expect(columnContactScreenAt(COLUMN_THROW.contactScreenM / 2)).toBeCloseTo(0.5, 9);
    expect(columnContactScreenAt(COLUMN_Y.pedestalTop)).toBe(1); // the shaft's regime untouched
  });

  it('the shader hook: no custom varyings, the baked field rides vColor.a, alpha restored unconditionally, loud on a renamed token', () => {
    const vertex = 'void main() {\n\t#include <common>\n}';
    const fragment = [
      'void main() {',
      '\tvec3 totalEmissiveRadiance = emissive;',
      '\t#include <color_fragment>',
      '}',
    ].join('\n');
    const shader = { vertexShader: vertex, fragmentShader: fragment };
    patchColumnNightShader(shader);
    // The vertex shader passes through untouched — no vertex patch any more:
    expect(shader.vertexShader).toBe(vertex);
    // The fragment drives the baked field and restores the alpha, nothing else:
    expect(shader.fragmentShader).toContain(
      '#include <color_fragment>\n\ttotalEmissiveRadiance = emissive * vColor.a * vColor.rgb;\n\tdiffuseColor.a = opacity;',
    );
    // No custom varyings anywhere (the R7 iOS failure class is gone):
    expect(shader.vertexShader.includes('vColumnPos')).toBe(false);
    expect(shader.vertexShader.includes('vColumnNormal')).toBe(false);
    expect(shader.fragmentShader.includes('vColumnPos')).toBe(false);
    expect(shader.fragmentShader.includes('vColumnNormal')).toBe(false);
    // Loud failure on a renamed token (the repo's silent-noop law):
    expect(() =>
      patchColumnNightShader({ vertexShader: vertex, fragmentShader: 'no tokens' }),
    ).toThrow(/found no <fragment color> token/);
  });

  it('the bake gate: WebKit/iOS bakes, Chromium/Firefox keeps the field, ?throw overrides both ways', () => {
    // The CONTINGENCY ONLY (the artifact's pins) — the matrix:
    const iPhoneSafari =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
    const iPhoneYandex =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) YaBrowser/23.9.0 Mobile/15E148 Safari/604.1';
    const iPhoneCriOS =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1';
    const macSafari =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
    const macChrome =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    const windowsYandex =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 YaBrowser/23.9.2.938 Safari/604.1';
    const androidChrome =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
    const firefox =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:120.0) Gecko/20100101 Firefox/120.0';
    const gate = (ua: string, platform = 'MacIntel', touch = 0, search = ''): boolean =>
      columnThrowBakes(ua, platform, touch, search);
    expect(gate(iPhoneSafari)).toBe(true); // iPhone Safari
    expect(gate(iPhoneYandex)).toBe(true); // iPhone Yandex
    expect(gate(iPhoneCriOS)).toBe(true); // iPhone CriOS
    expect(gate(macSafari, 'MacIntel', 5)).toBe(true); // iPadOS desktop mode ('MacIntel', touch 5)
    expect(gate(macSafari)).toBe(true); // Mac Safari
    expect(gate(macChrome)).toBe(false); // Mac Chrome
    expect(gate(windowsYandex, 'Win32')).toBe(false); // Windows Yandex
    expect(gate(androidChrome, 'Linux armv8l')).toBe(false); // Android Chrome
    expect(gate(firefox)).toBe(false); // desktop Firefox
    // The overrides both ways:
    expect(gate(macChrome, 'MacIntel', 0, '?throw=bake')).toBe(true);
    expect(gate(iPhoneSafari, 'iPhone', 5, '?throw=field')).toBe(false);
  });

  it('columnThrowFieldAt: the law per vertex', () => {
    // An excluded part bakes to 0 regardless of position:
    expect(columnThrowFieldAt(0, 5, 2.8, 0, 0, 1, 0)).toBe(0);
    // The contact screen: the seat's contact stays dark.
    expect(columnThrowFieldAt(0, 0, 1, 0, 0, 1, 1)).toBe(0);
    // The envelope: the return is out above 21 m.
    expect(columnThrowFieldAt(0, 21, 1, 0, 0, 1, 1)).toBe(0);
    // The inline atten · cos at the pedestal's south-face point (0, 5, 0.6):
    expect(columnThrowFieldAt(0, 5, 0.6, 0, 0, 1, 1)).toBeCloseTo(0.5507, 4);
    // The back face catches nothing:
    expect(columnThrowFieldAt(0, 5, 0.6, 0, 0, -1, 1)).toBe(0);
    // The feather: south of the source there is no throw.
    expect(columnThrowFieldAt(0, 2, 8, 0, 0, -1, 1)).toBe(0);
    // Degenerate inputs — where GLSL normalize would produce NaN — bake 0:
    expect(columnThrowFieldAt(0, 0.2, 7.5, 0, 0, 1, 1)).toBe(0); // at the source
    expect(columnThrowFieldAt(0, 5, 2.8, 0, 0, 0, 1)).toBe(0); // a zero normal
    // The seat's dark side: at the crown edge the shadow regime clamps to 0.
    expect(columnThrowFieldAt(0, COLUMN_CROWN_RAY.crownY, 1.5, 0, 0, 1, 1)).toBe(0);
    // The contact regime just below the crown edge still catches.
    expect(columnThrowFieldAt(0, COLUMN_CROWN_RAY.crownY - 0.01, 2.5, 0, 0, 1, 1)).toBeGreaterThan(
      0,
    );
  });

  it('gates on ONE shared night drive, idempotent, exactly 0 at wNight 0, the incident tint on the material', () => {
    expect(build.material.emissiveIntensity).toBe(0); // the build's day state
    setColumnNight(build, 0);
    expect(build.material.emissiveIntensity).toBe(0); // the day read is bit-exact
    setColumnNight(build, 1);
    expect(build.material.emissiveIntensity).toBe(COLUMN_THROW.strength);
    setColumnNight(build, 1);
    expect(build.material.emissiveIntensity).toBe(COLUMN_THROW.strength); // no accumulation
    expect([
      build.material.emissive.r,
      build.material.emissive.g,
      build.material.emissive.b,
    ]).toEqual([
      COLUMN_THROW.incidentTint[0],
      COLUMN_THROW.incidentTint[1],
      COLUMN_THROW.incidentTint[2],
    ]);
  });
});

describe('3 · placement', () => {
  it('stands on the throat axis, 96.5 m south of the outer face, inside the ±300 ground', () => {
    expect(COLUMN_X).toBe(0);
    expect(COLUMN_X).toBe(SQUARE_S1_GAZE[0]); // the arch mouth: the gate axis
    expect(FACADE_OUTER_FACE_Z).toBe(93.5);
    expect(COLUMN_Z).toBe(190);
    expect(COLUMN_Z).toBeGreaterThan(FACADE_OUTER_FACE_Z);
    expect(COLUMN_Z + COLUMN_PLINTH.footprintM / 2).toBeLessThan(300);
    const build = buildColumn();
    expect(build.mesh.position.toArray()).toEqual([0, 0, 190]);
  });
});

describe('4 · the rail west of the axis', () => {
  it('keeps the stops XZ-collinear; S1 and all five subjects committed', () => {
    // The 2026-11-12/13 stops round: five collinear stops — the quarter-point inserts ride
    // the same XZ line, so the DEC-037 triple (first, halfway, S1) still pins the cross.
    const [a, b, c] = [stopAt(0).position, stopAt(2).position, stopAt(4).position];
    const cross = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
    expect(Math.abs(cross)).toBeLessThan(1e-9);
    expect(stopAt(4).position).toEqual([0, 1.7, 124]);
    expect(stopAt(0).subject).toEqual([0, 11, 0]);
    expect(stopAt(1).subject).toEqual([0, 7, 190]);
    expect(stopAt(2).subject).toEqual([0, 8.5, 87]);
    expect(stopAt(3).subject).toEqual([0, 6.6, 92]);
    expect(stopAt(4).subject).toEqual([0, 6.6, 92]);
    expect(
      [SQUARE_S0_GAZE, SQUARE_S0B_GAZE, SQUARE_SH_GAZE, SQUARE_S1_GAZE].map((g) => g[0]),
    ).toEqual([0, 0, 0, 0]);
  });

  it('clears the Column axis by 14.57437 m (≥ COLUMN_RAIL_CLEARANCE_M) along the polyline', () => {
    const p = [COLUMN_X, COLUMN_Z] as const;
    const segment = (i: number): number => {
      const a = stopAt(i).position;
      const b = stopAt(i + 1).position;
      const [abx, abz] = [b[0] - a[0], b[2] - a[2]];
      const t = Math.min(
        1,
        Math.max(0, ((p[0] - a[0]) * abx + (p[1] - a[2]) * abz) / (abx * abx + abz * abz)),
      );
      return Math.hypot(a[0] + abx * t - p[0], a[2] + abz * t - p[1]);
    };
    const clearance = Math.min(segment(0), segment(1));
    expect(clearance).toBeCloseTo(14.57437, 4);
    expect(clearance).toBeGreaterThanOrEqual(COLUMN_RAIL_CLEARANCE_M);
    for (let k = 0; k <= 512; k++) {
      const at = samplePosition(SQUARE_RAIL, k / 512);
      const d = Math.hypot((at[0] ?? Number.NaN) - p[0], (at[2] ?? Number.NaN) - p[1]);
      expect(d).toBeGreaterThanOrEqual(COLUMN_RAIL_CLEARANCE_M);
    }
    const xAt190 = (-24 * (190 - 124)) / (230 - 124);
    expect(xAt190).toBeCloseTo(-14.94, 2);
  });
});

describe('5 · the look reward from S0', () => {
  // A camera on the S0 default gaze (bearing/elevation from S0 → its subject), pitched up by the
  // look offset; fov 55 (main.ts), the golden 1280 × 720 frame. NDC inside ⇔ |x|, |y| ≤ 1.
  const ndc = (pitchUpDeg: number, p: V3): readonly [number, number] => {
    const eye = stopAt(0).position;
    const gaze = stopAt(0).subject ?? SQUARE_S0_GAZE;
    const [dx, dy, dz] = [gaze[0] - eye[0], gaze[1] - eye[1], gaze[2] - eye[2]];
    const b = Math.atan2(dx, -dz);
    const e = Math.atan2(dy, Math.hypot(dx, dz)) + pitchUpDeg * RAD;
    const f: V3 = [Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e)];
    const r: V3 = [Math.cos(b), 0, Math.sin(b)];
    const u: V3 = [-Math.sin(b) * Math.sin(e), Math.cos(e), Math.cos(b) * Math.sin(e)];
    const q: V3 = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const tanHalf = Math.tan(27.5 * RAD);
    return [dot(q, r) / (dot(q, f) * tanHalf * (1280 / 720)), dot(q, u) / (dot(q, f) * tanHalf)];
  };
  const top: V3 = [COLUMN_X, COLUMN_TOTAL_HEIGHT_M, COLUMN_Z];

  it('the finial top (47.5 m at 46.65 m) enters the frame at pitchUp 35, not at pitch 0', () => {
    const eye = stopAt(0).position;
    const distance = Math.hypot(COLUMN_X - eye[0], COLUMN_Z - eye[2]);
    expect(distance).toBeCloseTo(46.65, 2);
    expect(stopAt(0).look.pitchUp).toBe(35);
    const [x35, y35] = ndc(stopAt(0).look.pitchUp, top);
    expect(Math.abs(x35)).toBeLessThanOrEqual(1);
    expect(Math.abs(y35)).toBeLessThanOrEqual(1);
    expect(ndc(0, top)[1]).toBeGreaterThan(1);

    // Level, the frame's top edge cuts the shaft at ≈ 26 m.
    const cut = eye[1] + distance * Math.tan(27.5 * RAD);
    expect(cut).toBeCloseTo(26, 0);
    expect(cut).toBeGreaterThan(COLUMN_Y.pedestalTop);
    expect(cut).toBeLessThan(COLUMN_Y.shaftTop);
  });
});

describe('6 · the fade and the group', () => {
  it('equals the massing opacity at every arrival sample (both presentation modes)', () => {
    const build = buildColumn();
    for (const deterministic of [false, true]) {
      let state: ArrivalState = initialArrival();
      for (let frame = 0; frame < 64; frame++) {
        const { massingOpacity } = presentationForArrival(state, deterministic);
        setColumnOpacity(build, massingOpacity);
        expect(build.material.opacity).toBe(massingOpacity);
        expect(build.material.transparent).toBe(massingOpacity < 1);
        state = advanceArrival(state, 16, true, deterministic);
      }
      expect(state.phase).toBe('settled');
    }
  });

  it('rides the throat statement in applyPresentation and is a child of PalaceMassing', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toMatch(
      /setThroatOpacity\(throat, presentation\.massingOpacity\);\s*setColumnOpacity\(alexanderColumn, presentation\.massingOpacity\);/,
    );
    expect(main).toContain("palace.name = 'PalaceMassing';");
    const adds = [...main.matchAll(/palace\.add\(([^)]*)\)/g)].map((m) => m[1] ?? '');
    expect(adds.some((args) => args.includes('alexanderColumn.mesh'))).toBe(true);
  });
});

describe('7 · the ground-snow slot under the moved rail', () => {
  const asphalt: LinearRgb = [0.0497, 0.0497, 0.0497];

  it('is the identity at uSnow = 0 and lane 1 under each stop (full twin: ground-snow.test)', () => {
    // Render-relevant samples: under each stop, the Column's plan centre, the noon finial-shadow
    // ground point, the courtyard and points off the lane on both sides.
    for (const [x, z] of [
      [-24, 230], // S0
      [-12, 177], // Sh
      [0, 124], // S1
      [0, 190], // the Column itself
      [29, 159], // the noon finial shadow's ground point
      [-30, 190], // west of S1, inside the lane's falloff
      [60, 230], // east of the axis, outside the lane
      [-60, 230], // west edge of the ground
      [0, 100], // the courtyard (north of the lane's reach)
    ] as const) {
      expect(groundSnowAlbedo(x, z, 0, asphalt), `(${x}, ${z})`).toEqual(asphalt);
    }
    expect(laneValue(-24, 230)).toBe(1);
    expect(laneValue(-12, 177)).toBe(1);
    expect(laneValue(0, 124)).toBe(1);
  });

  it('carries the law constants and the clamped-rail shape into the fragment body', () => {
    const body = GROUND_SNOW_FRAGMENT_BODY;
    const glslFloat = (x: number): string => (Number.isInteger(x) ? `${x}.0` : `${x}`);
    for (const n of [
      GROUND_LANE_LINE.nearX,
      GROUND_LANE_LINE.nearZ,
      GROUND_LANE_LINE.farX,
      GROUND_LANE_LINE.farZ,
      GROUND_LANE.coreHalfM,
      GROUND_LANE.edgeHalfM,
      GROUND_TRAMPLE_BASE,
    ]) {
      expect(body).toContain(glslFloat(n));
    }
    for (const channel of [...GROUND_SNOW_FRESH_LINEAR, ...GROUND_SNOW_TRAMPLED_LINEAR]) {
      expect(body).toContain(glslFloat(channel));
    }
    // The DEC-037 lane shape: world-Z clamped to the S1..S0 span, x measured FROM the rail line.
    expect(body).toContain('clamp( vGroundXZ.y');
    expect(body).toContain('abs( vGroundXZ.x - groundLaneX )');
  });
});

describe('8 · the shadow fit (DEC-037)', () => {
  // The math (three.js's LightShadow.updateMatrices): the ortho shadow camera sits AT the light's
  // world position and aims at sun.target's world position. The rig (main.ts) carries both, so
  // with main.ts's SUN_DISTANCE 1000 the rig-local sun.position direction × 1000 gives
  //   L = R + sunDirection · 1000, R = (0, 0, SUN_SHADOW_FIT.centreZ) = the rig origin,
  //   f = normalize(R − L) = −sunDirection, and Matrix4.lookAt(L, R, worldUp) is its basis.
  // A point P is inside the committed box iff in that basis LATERAL |x| ≤ fit.right (left −130,
  // symmetric), LATERAL |y| ≤ fit.top, and DEPTH from L along f within [fit.near, fit.far].
  // The depth: P sits beyond the target seen from L ⇒ depth = dot(f, P − L) = dot(f, P − R) −
  // dot(f, L − R) = dot(f, P − R) + 1000 = 1000 − dot(P − R, sunDirection). Transforming the
  // reduced point (P − R) by the rotation-only lookAt matrix therefore yields the laterals as-is
  // (the sunDirection part of L − R is orthogonal to both in-plane axes) and a camera z whose
  // negation needs only the constant |L − R| offset: depth = −(that z) + 1000.
  const SPEC = readFileSync('tests/e2e/golden.spec.ts', 'utf8');
  const queries = [...SPEC.matchAll(/settledPage\(page, '([^']+)'\)/g)].map((m) => m[1] ?? '');
  const names = [...SPEC.matchAll(/toHaveScreenshot\('golden-([a-z0-9-]+)\.png'/g)].map(
    (m) => m[1] ?? '',
  );
  // The eight square rows the shadow re-fit covers (rooms come after, via roomReady):
  // the DEC-049 round added golden-s0b-dec-noon (the missing wall's acceptance frame);
  // the square-next round added golden-s0b-dec-night (the lit wall's night twin).
  expect(queries).toHaveLength(8);
  expect(names).toEqual([
    'noon',
    'white-night',
    's1-noon',
    'dec-night',
    'dec-noon',
    's0b-dec-noon',
    's0b-dec-night',
    'oct-night',
  ]);

  const worldUp = new THREE.Vector3(0, 1, 0);
  const rig = new THREE.Vector3(0, 0, SUN_SHADOW_FIT.centreZ);
  /** basis = lookAt(L, R, up)⁻¹ (rotation-only; applies a RIG-REDUCED world point). */
  const basis = (dir: readonly [number, number, number]): THREE.Matrix4 =>
    new THREE.Matrix4()
      .lookAt(rig.clone().addScaledVector(new THREE.Vector3(...dir), 1000), rig, worldUp)
      .invert();

  const inFootprint = (
    basis: THREE.Matrix4,
    sar: readonly [number, number, number],
    label: string,
  ): void => {
    const q = new THREE.Vector3(...sar).sub(rig).applyMatrix4(basis);
    const depth = 1000 - q.z;
    expect(Math.abs(q.x), `${label} lateral x`).toBeLessThanOrEqual(SUN_SHADOW_FIT.right);
    expect(Math.abs(q.y), `${label} lateral y`).toBeLessThanOrEqual(SUN_SHADOW_FIT.top);
    expect(depth, `${label} depth from the light`).toBeGreaterThanOrEqual(SUN_SHADOW_FIT.near);
    expect(depth, `${label} depth from the light`).toBeLessThanOrEqual(SUN_SHADOW_FIT.far);
  };

  for (const [i, name] of names.entries()) {
    const query = queries[i] ?? '';
    const at = /at=([^&']+)/.exec(query)?.[1] ?? '';
    it(`${name} (${at}): the base and the finial's ground shadow sit in the ±130 box`, () => {
      const s = sampleSky(Date.parse(at));
      const dir = s.sunDirection; // component-wise: |dir| = 1
      const m = basis(dir);
      // P1 — the Column's base: covered at EVERY instant, the three sun-below-horizon rows too.
      inFootprint(m, [0, 0, 190], 'the base');
      // P2 — where the 47.5 m finial's shadow lands: from (0, 47.5, 190) along f = −dir until
      // y = 0, i.e. t = 47.5 / dir.y. Only a sun ABOVE the horizon (dir.y > 0) makes t a real
      // downward step; at the three intensity-0 instants (white-night −6.6°, the two nights)
      // the direction lies below the horizon, the ray rises, and no ground tip exists to assert.
      const t = COLUMN_TOTAL_HEIGHT_M / (dir[1] ?? Number.NaN);
      if (Number.isFinite(t) && t > 0) {
        expect(s.atmosphere.sunIntensity, 'a sunlit instant').toBeGreaterThan(0);
        inFootprint(
          m,
          [-(dir[0] ?? 0) * t, 0, 190 - (dir[2] ?? 0) * t],
          'the finial-shadow ground point',
        );
      } else {
        // measured: the three rows' sun intensities are 0 — the skip is the physics, not a miss.
        expect(s.atmosphere.sunIntensity, 'the skipped tip row is a night instant').toBe(0);
      }
    });
  }

  it('the kit wall casts from its west face: the fit covers the visible face, not the hidden depth', () => {
    // DEC-049's residual, measured (the design asked the orchestrator to read the fit's
    // right bound): SUN_SHADOW_FIT.right 130 reaches the wall's west face (x 109.3, the
    // visible face — every corner IN at the dec-noon basis) and stops inside the body's
    // hidden depth (the east face x 134, lateral 134.1 — OUT). The wall's shadow comes from
    // its west face and cornice edge; the deep body casts nothing — invisible either way.
    const s = sampleSky(Date.parse('2026-12-21T10:00:00Z'));
    const m = basis(s.sunDirection);
    inFootprint(m, [109.3, 0, 100], 'the west face base (north)');
    inFootprint(m, [109.3, 20.5, 100], 'the west face top (north)');
    inFootprint(m, [109.3, 0, 240], 'the west face base (south)');
    inFootprint(m, [109.3, 20.5, 240], 'the west face top (south)');
    const east = new THREE.Vector3(134, 0, 100).sub(rig).applyMatrix4(m);
    expect(Math.abs(east.x), 'the hidden east face sits beyond the right bound').toBeGreaterThan(
      SUN_SHADOW_FIT.right,
    );
  });
});

describe('9 · the era and the source key', () => {
  it('commits post-1834 and cites the wiki-ru key', () => {
    expect(COLUMN_ERA).toBe('post-1834');
    expect(COLUMN_SOURCE).toBe('wiki-ru');
  });

  it('borrows the SourceKey type from the facade-spec typing header (brief 9 §10)', () => {
    const spec = readFileSync('src/content/facade-spec.ts', 'utf8');
    expect(spec).toMatch(/export type SourceKey =\s*\|\s*'wiki-ru'/); // 'wiki-ru' IS a member
    const column = readFileSync('src/world/column.ts', 'utf8');
    expect(column).toMatch(/import type \{ SourceKey \} from '\.\.\/content\/facade-spec';/);
  });
});
