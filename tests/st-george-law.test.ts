/*
 * DECISION-1 P7 and brief TEST: committed byte pins, deterministic regeneration,
 * 85% census gates and independent per-face visibility certificates.
 * Node-only; never imports the writer and never writes generated files.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAMERA_VFOV_DEG } from '../src/camera/portrait-frame';
import type { Face, Instance, Vec3 } from '../tools/st-george/law.mjs';
import {
  buildCensus,
  buildLaw,
  instanceAabb,
  segmentHitsBox,
  serializeCensus,
  serializeLaw,
  validateConstants,
  validateFrame,
} from '../tools/st-george/law.mjs';

const lawPath = new URL('../tools/st-george/law.json', import.meta.url);
const censusPath = new URL('../tools/st-george/census.json', import.meta.url);

/*
 * Independent fixture from the brief, deliberately not imported from the builder or
 * from the optical envelope helper. The camera laws are re-derived HERE: the vertical
 * FOV's one source (src/camera/portrait-frame), the supported viewport battery's floor
 * and widest frame (docs/design-mobile-tier.md §4.2/§13), the rail's own angle
 * convention, composeAim's additive rows and clampLook's fence (DEC-008's ±35° yaw row).
 * The eyes sweep the H0–H4 path at the record's own density (0.25 m) with the look
 * limits the componentwise endpoint rows between stops — the same sweep the law
 * certifies with. The base aim is the hull of the segment's endpoint framings (the
 * record's subjects are level with the eyes, so the hull is degenerate here).
 */
const STOPS = [
  {
    id: 'H0',
    x: 93.5,
    subjectX: 136,
    yawRow: 35,
    up: Math.tan((41.68 * Math.PI) / 180),
    down: Math.tan((13.32 * Math.PI) / 180),
  },
  {
    id: 'H1',
    x: 103,
    subjectX: 136,
    yawRow: 35,
    up: Math.tan((46.14 * Math.PI) / 180),
    down: Math.tan((13.86 * Math.PI) / 180),
  },
  {
    id: 'H2',
    x: 114.5,
    subjectX: 130,
    yawRow: 35,
    up: Math.tan((53.02 * Math.PI) / 180),
    down: Math.tan((11.98 * Math.PI) / 180),
  },
  {
    id: 'H3',
    x: 124,
    subjectX: 136,
    yawRow: 35,
    up: Math.tan((40.95 * Math.PI) / 180),
    down: Math.tan((19.05 * Math.PI) / 180),
  },
  {
    id: 'H4',
    x: 130.5,
    subjectX: 137.6,
    yawRow: 35,
    up: Math.tan((59.88 * Math.PI) / 180),
    down: Math.tan((0.12 * Math.PI) / 180),
  },
];
const SWEEP_STEP_M = 0.25;
/** The supported viewport floor and the widest (limiting) supported frame. */
const LIMITING_ASPECT = 844 / 390;
const EYE_Y = 11.65;
const AXIS_Z = 14.5;

const HALF_VFOV_DEG = CAMERA_VFOV_DEG / 2;
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** The horizontal half-FOV of the visitor camera at one viewport aspect. */
const halfFovDeg = (aspect: number): number =>
  Math.atan(Math.tan(HALF_VFOV_DEG * RAD) * aspect) * DEG;

/** The frustum's largest world-yaw offset at one axis pitch and half-FOV (deg). */
const flareDeg = (axisPitchDeg: number, halfHFovDeg: number): number => {
  const p = axisPitchDeg * RAD;
  const denominator = Math.cos(p) - Math.tan(HALF_VFOV_DEG * RAD) * Math.abs(Math.sin(p));
  if (denominator <= 0) return 180;
  return Math.atan2(Math.tan(halfHFovDeg * RAD), denominator) * DEG;
};

/** One frustum edge row's world-pitch extreme (deg): the vertical edge, or the corner's sag past it. */
const rowExtentDeg = (
  axisPitchDeg: number,
  dy: number,
  halfHFovDeg: number,
): { min: number; max: number } => {
  const p = axisPitchDeg * RAD;
  const num = Math.sin(p) + dy * Math.cos(p);
  const denom = Math.cos(p) - dy * Math.sin(p);
  const tanH = Math.tan(halfHFovDeg * RAD);
  return {
    min:
      num <= 0
        ? denom > 0
          ? Math.atan2(num, denom) * DEG
          : -90
        : Math.atan2(num, Math.hypot(tanH, denom)) * DEG,
    max:
      num >= 0
        ? denom > 0
          ? Math.atan2(num, denom) * DEG
          : 90
        : Math.atan2(num, Math.hypot(tanH, denom)) * DEG,
  };
};

/** The frustum's exact world-pitch extent at one axis pitch (the union of both edge rows). */
const pitchExtentDeg = (axisPitchDeg: number, halfHFovDeg: number) => {
  const tanV = Math.tan(HALF_VFOV_DEG * RAD);
  const top = rowExtentDeg(axisPitchDeg, tanV, halfHFovDeg);
  const bottom = rowExtentDeg(axisPitchDeg, -tanV, halfHFovDeg);
  return {
    pitchMin: Math.min(top.min, bottom.min),
    pitchMax: Math.max(top.max, bottom.max),
  };
};

/** The rail's own direction angles (yaw atan2(dx, −dz), pitch up) in degrees. */
const bearingDeg = (fromX: number, to: readonly number[]): { yaw: number; pitch: number } => {
  const x0 = to[0];
  const y0 = to[1];
  const z0 = to[2];
  if (x0 === undefined || y0 === undefined || z0 === undefined) {
    throw new Error('the bearing fixture lost a coordinate');
  }
  const dx = x0 - fromX;
  const dy = y0 - EYE_Y;
  const dz = z0 - AXIS_Z;
  return { yaw: Math.atan2(dx, -dz) * DEG, pitch: Math.atan2(dy, Math.hypot(dx, dz)) * DEG };
};

const aimDeg = (stop: (typeof STOPS)[number]): { yaw: number; pitch: number } =>
  bearingDeg(stop.x, [stop.subjectX, EYE_Y, AXIS_Z]);

const eyes = STOPS.slice(0, -1).flatMap((stop, index) => {
  const next = STOPS[index + 1];
  if (next === undefined) throw new Error('the sweep fixture lost a stop');
  const count = Math.ceil((next.x - stop.x) / SWEEP_STEP_M);
  const aimA = aimDeg(stop);
  const aimB = aimDeg(next);
  const rowA = {
    yawRow: stop.yawRow,
    upDeg: Math.atan(stop.up) * DEG,
    downDeg: Math.atan(stop.down) * DEG,
  };
  const rowB = {
    yawRow: next.yawRow,
    upDeg: Math.atan(next.up) * DEG,
    downDeg: Math.atan(next.down) * DEG,
  };
  const rows: Array<{
    id: string;
    x: number;
    t: number;
    rowA: { yawRow: number; upDeg: number; downDeg: number };
    rowB: { yawRow: number; upDeg: number; downDeg: number };
    baseYawMin: number;
    baseYawMax: number;
    basePitchMin: number;
    basePitchMax: number;
  }> = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i === 0 ? 0 : i === count ? 1 : i / count;
    rows.push({
      id: `${stop.id}-${next.id}#${i}`,
      x: stop.x + (next.x - stop.x) * (i / count),
      t,
      rowA,
      rowB,
      baseYawMin: t === 0 ? aimA.yaw : t === 1 ? aimB.yaw : Math.min(aimA.yaw, aimB.yaw),
      baseYawMax: t === 0 ? aimA.yaw : t === 1 ? aimB.yaw : Math.max(aimA.yaw, aimB.yaw),
      basePitchMin: t === 0 ? aimA.pitch : t === 1 ? aimB.pitch : Math.min(aimA.pitch, aimB.pitch),
      basePitchMax: t === 0 ? aimA.pitch : t === 1 ? aimB.pitch : Math.max(aimA.pitch, aimB.pitch),
    });
  }
  return rows;
});

/** The eye's picture rectangle (deg): the reachable looks' union, the limiting aspect's frustum.
 * The rows are the eye's own reachable blend (the same committed-dial lag law the law states,
 * re-derived here from the runtime's blend formula — src/camera/rail.ts turnFrame), the hull
 * of the two walk headings, not the segment-wide endpoint max. */
const LOOK_LAG = 0.9;
const smoothstep = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const rowsDeg = (
  a: { yawRow: number; upDeg: number; downDeg: number },
  b: { yawRow: number; upDeg: number; downDeg: number },
  t: number,
) => {
  if (t === 0) return a;
  if (t === 1) return b;
  const wEast = smoothstep(Math.max(0, 1 - (1 - t) / LOOK_LAG));
  const wWest = 1 - smoothstep(Math.max(0, 1 - t / LOOK_LAG));
  const lo = Math.min(wEast, wWest);
  const hi = Math.max(wEast, wWest);
  const at = (w: number) => ({
    yawRow: a.yawRow + (b.yawRow - a.yawRow) * w,
    upDeg: a.upDeg + (b.upDeg - a.upDeg) * w,
    downDeg: a.downDeg + (b.downDeg - a.downDeg) * w,
  });
  const low = at(lo);
  const high = at(hi);
  return {
    yawRow: Math.max(low.yawRow, high.yawRow),
    upDeg: Math.max(low.upDeg, high.upDeg),
    downDeg: Math.max(low.downDeg, high.downDeg),
  };
};

const rectangleDeg = (eye: (typeof eyes)[number]) => {
  const blended = rowsDeg(eye.rowA, eye.rowB, eye.t);
  const halfH = halfFovDeg(LIMITING_ASPECT);
  const pitchLow = eye.basePitchMin - blended.downDeg;
  const pitchHigh = eye.basePitchMax + blended.upDeg;
  const yawHalf = Math.max(flareDeg(pitchLow, halfH), flareDeg(pitchHigh, halfH));
  const low = pitchExtentDeg(pitchLow, halfH);
  const high = pitchExtentDeg(pitchHigh, halfH);
  return {
    yawMin: eye.baseYawMin - blended.yawRow - yawHalf,
    yawMax: eye.baseYawMax + blended.yawRow + yawHalf,
    pitchMin: low.pitchMin,
    pitchMax: high.pitchMax,
  };
};

/** Wrap-aware membership of one bearing in one rectangle (no extra spread: the caller folds margins in). */
const bearingInRectangle = (
  bearing: { yaw: number; pitch: number },
  rect: { yawMin: number; yawMax: number; pitchMin: number; pitchMax: number },
): boolean => {
  if (bearing.pitch < rect.pitchMin || bearing.pitch > rect.pitchMax) return false;
  const span = rect.yawMax - rect.yawMin;
  if (span >= 360) return true;
  const offset = (((bearing.yaw - rect.yawMin) % 360) + 360) % 360;
  const y = rect.yawMin + offset;
  return y <= rect.yawMax;
};

function independentlySeen(face: Face): boolean {
  const centre: Vec3 = [0, 0, 0];
  for (const vertex of face.vertices) {
    centre[0] += vertex[0];
    centre[1] += vertex[1];
    centre[2] += vertex[2];
  }
  centre[0] /= face.vertices.length;
  centre[1] /= face.vertices.length;
  centre[2] /= face.vertices.length;

  // Derive a normal from geometry, not from the builder's normal or witness.
  const first = face.vertices[0];
  const second = face.vertices[1];
  const third = face.vertices[2];
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error(`Invalid test face: ${face.id}`);
  }
  const ax = second[0] - first[0];
  const ay = second[1] - first[1];
  const az = second[2] - first[2];
  const bx = third[0] - first[0];
  const by = third[1] - first[1];
  const bz = third[2] - first[2];
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;

  /*
   * The certificate consumes the sampled eye's own rectangle (the record's 0.25 m
   * sweep law). The envelope's between-sample spread stays the helper's point-level
   * surface; no face-level scalar margin is applied here for the same reason the
   * law states — a face crossing the sweep line would have its whole yaw
   * constraint released by the smallest-perpendicular-distance bound.
   */

  // Dense edge sampling: the centre, every vertex, and 32 points per edge.
  const samples: Vec3[] = [centre];
  for (let i = 0; i < face.vertices.length; i += 1) {
    const a = face.vertices[i];
    const b = face.vertices[(i + 1) % face.vertices.length];
    if (a === undefined || b === undefined) throw new Error(`Invalid test face: ${face.id}`);
    samples.push(a);
    for (let k = 1; k < 32; k += 1) {
      const t = k / 32;
      samples.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }

  for (const eye of eyes) {
    const facing = nx * (eye.x - centre[0]) + ny * (EYE_Y - centre[1]) + nz * (AXIS_Z - centre[2]);
    if (facing <= 0) continue;
    const margined = rectangleDeg(eye);
    for (const point of samples) {
      if (bearingInRectangle(bearingDeg(eye.x, point), margined)) return true;
    }
    /*
     * The whole-slice case: no sampled edge point sits in the rectangle, but the
     * face's image may still contain it (a large face can hold the entire visible
     * slice). All four rectangle corners' directions must then strike the polygon;
     * each corner ray meets the face plane and the hit point is tested in the
     * polygon's own winding.
     */
    const planeLength = Math.hypot(nx, ny, nz);
    const unitN: Vec3 = [nx / planeLength, ny / planeLength, nz / planeLength];
    const ex = second[0] - first[0];
    const ey = second[1] - first[1];
    const ez = second[2] - first[2];
    const edgeLength = Math.hypot(ex, ey, ez);
    const u: Vec3 = [ex / edgeLength, ey / edgeLength, ez / edgeLength];
    const w: Vec3 = [
      unitN[1] * u[2] - unitN[2] * u[1],
      unitN[2] * u[0] - unitN[0] * u[2],
      unitN[0] * u[1] - unitN[1] * u[0],
    ];
    const polygon2d = face.vertices.map((vertex) => {
      const ox = vertex[0] - first[0];
      const oy = vertex[1] - first[1];
      const oz = vertex[2] - first[2];
      return [ox * u[0] + oy * u[1] + oz * u[2], ox * w[0] + oy * w[1] + oz * w[2]];
    });
    let corners = true;
    for (const yawDeg of [margined.yawMin, margined.yawMax]) {
      for (const pitchDeg of [margined.pitchMin, margined.pitchMax]) {
        const y = yawDeg * RAD;
        const p = pitchDeg * RAD;
        const direction: Vec3 = [
          Math.cos(p) * Math.sin(y),
          Math.sin(p),
          -Math.cos(p) * Math.cos(y),
        ];
        const denom = direction[0] * nx + direction[1] * ny + direction[2] * nz;
        const s =
          (nx * (first[0] - eye.x) + ny * (first[1] - EYE_Y) + nz * (first[2] - AXIS_Z)) / denom;
        if (!Number.isFinite(s) || !(s > 0)) {
          corners = false;
          break;
        }
        const hx = eye.x + direction[0] * s - first[0];
        const hy = EYE_Y + direction[1] * s - first[1];
        const hz = AXIS_Z + direction[2] * s - first[2];
        const px = hx * u[0] + hy * u[1] + hz * u[2];
        const py = hx * w[0] + hy * w[1] + hz * w[2];
        let sign = 0;
        for (let i = 0; i < polygon2d.length; i += 1) {
          const a = polygon2d[i];
          const b = polygon2d[(i + 1) % polygon2d.length];
          if (a === undefined || b === undefined) throw new Error(`Invalid test face: ${face.id}`);
          const a0 = a[0];
          const a1 = a[1];
          const b0 = b[0];
          const b1 = b[1];
          if (a0 === undefined || a1 === undefined || b0 === undefined || b1 === undefined) {
            throw new Error(`Invalid test face: ${face.id}`);
          }
          const turn = (b0 - a0) * (py - a1) - (b1 - a1) * (px - a0);
          if (turn > 0) {
            if (sign < 0) {
              corners = false;
              break;
            }
            sign = 1;
          } else if (turn < 0) {
            if (sign > 0) {
              corners = false;
              break;
            }
            sign = -1;
          }
        }
        if (!corners) break;
      }
      if (!corners) break;
    }
    if (corners) return true;
  }
  return false;
}

describe('st-george P7 byte pins', () => {
  it('adds the cornice and the throne wall while preserving the dais dressing (91/92/102/103)', () => {
    const law = buildLaw();
    // AL-SG-7 (2026-12-09) adds the balusters class: 22 -> 23.
    // AL-SG-8 (2026-12-09) adds the ceiling-ribs class: 23 -> 24.
    expect(law.classes).toHaveLength(24);
    const dais = law.classes.find((group) => group.id === 'throne-dais');
    if (dais === undefined) throw new Error('the throne-dais class is missing');
    expect(dais.count).toBe(3);
    expect(dais.instances.map((instance) => instance.id)).toEqual(['dais-0', 'dais-1', 'dais-2']);
    let clothFaces = 0;
    for (const [step, instance] of dais.instances.entries()) {
      const halfLength = 47 / 24 - (step * 47) / 240;
      const halfWidth = 17 / 6 - (step * 17) / 60;
      const bounds = instanceAabb(instance);
      const min = [136 - halfLength, 10 + step * 0.2, 14.5 - halfWidth];
      const max = [136 + halfLength, 10 + (step + 1) * 0.2, 14.5 + halfWidth];
      for (let axis = 0; axis < 3; axis += 1) {
        expect(bounds.min[axis]).toBeCloseTo(min[axis] ?? NaN, 9);
        expect(bounds.max[axis]).toBeCloseTo(max[axis] ?? NaN, 9);
      }
      expect(instance.faces.map((face) => face.id)).toEqual(
        ['west', 'east', 'bottom', 'top', 'south', 'north'].map((side) => `${instance.id}/${side}`),
      );
      for (const face of instance.faces) {
        const cloth = face.id === `${instance.id}/top` || face.id === `${instance.id}/west`;
        expect(face.materialSlot).toBe(cloth ? 11 : 10);
        if (cloth) clothFaces += 1;
      }
    }
    expect(clothFaces).toBe(6);
  });

  it('pins the four outside valance boxes without changing the canopy roof (92)', () => {
    const law = buildLaw();
    const canopy = law.classes.find((group) => group.id === 'canopy');
    if (canopy === undefined) throw new Error('the canopy class is missing');
    expect(canopy.count).toBe(8);
    expect(canopy.instances.map((instance) => instance.id)).toEqual([
      'canopy-roof',
      'canopy-back',
      'canopy-drape--1',
      'canopy-drape-1',
      'valance-front',
      'valance-fringe',
      'valance-side--1',
      'valance-side-1',
    ]);
    const roof = canopy.instances.find((instance) => instance.id === 'canopy-roof');
    if (roof === undefined) throw new Error('the canopy roof is missing');
    const roofBounds = instanceAabb(roof);
    const frontX = roofBounds.min[0];
    const roofBottom = roofBounds.min[1];
    const half = 17 / 7;
    expect(roofBounds.max[1]).toBeCloseTo(15.2, 9);
    expect(roofBottom).toBeCloseTo(15, 9);
    const expected = [
      {
        id: 'valance-front',
        slot: 11,
        min: [frontX - 0.03, roofBottom - 0.34, 14.5 - half - 0.03],
        max: [frontX, roofBottom, 14.5 + half + 0.03],
      },
      {
        id: 'valance-fringe',
        slot: 12,
        min: [frontX - 0.03, roofBottom - 0.38, 14.5 - half - 0.03],
        max: [frontX, roofBottom - 0.34, 14.5 + half + 0.03],
      },
      {
        id: 'valance-side--1',
        slot: 11,
        min: [frontX, roofBottom - 0.38, 14.5 - half - 0.03],
        max: [137, roofBottom, 14.5 - half],
      },
      {
        id: 'valance-side-1',
        slot: 11,
        min: [frontX, roofBottom - 0.38, 14.5 + half],
        max: [137, roofBottom, 14.5 + half + 0.03],
      },
    ];
    for (const row of expected) {
      const instance = canopy.instances.find((entry) => entry.id === row.id);
      if (instance === undefined) throw new Error(`missing valance instance ${row.id}`);
      const bounds = instanceAabb(instance);
      expect(instance.faces).toHaveLength(6);
      expect(instance.faces.every((face) => face.materialSlot === row.slot)).toBe(true);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(bounds.min[axis]).toBeCloseTo(row.min[axis] ?? NaN, 9);
        expect(bounds.max[axis]).toBeCloseTo(row.max[axis] ?? NaN, 9);
      }
      for (const other of canopy.instances) {
        if (other.id === instance.id) continue;
        const otherBounds = instanceAabb(other);
        const overlaps = [0, 1, 2].map(
          (axis) =>
            Math.min(bounds.max[axis] ?? -Infinity, otherBounds.max[axis] ?? -Infinity) -
            Math.max(bounds.min[axis] ?? Infinity, otherBounds.min[axis] ?? Infinity),
        );
        expect(overlaps.every((overlap) => overlap > 1e-9)).toBe(false);
      }
    }
  });

  it('regenerates law.json byte for byte', () => {
    expect(serializeLaw(buildLaw())).toBe(readFileSync(lawPath, 'utf8'));
  });

  it('regenerates census.json byte for byte', () => {
    expect(serializeCensus(buildCensus())).toBe(readFileSync(censusPath, 'utf8'));
  });

  it('is stable across independent builds and serializations', () => {
    expect(serializeLaw(buildLaw())).toBe(serializeLaw(buildLaw()));
    expect(serializeCensus(buildCensus())).toBe(serializeCensus(buildCensus()));
  }, 120000);
});

describe('st-george P7 plan gates', () => {
  it('holds every cap below its admission threshold (the plan gate at 90 %)', () => {
    const census = buildCensus();
    expect(census.totals.triangles).toBeGreaterThan(0);
    expect(census.totals.draws).toBeGreaterThan(0);
    // Reply 5-reopen-thinker (2026-12-13): the plan-triangle gate moves 59,500 →
    // 63,000 (90 % × the 70,000 contract cap) — the optical envelope (head
    // swept-witness) certified 62,474 drawn plan triangles and the old 85 % gate
    // refused it; 526 triangles of headroom remain beyond the envelope. Every
    // other cap keeps its 85 % admission threshold.
    expect(census.totals.triangles).toBeLessThanOrEqual(70_000 * 0.9);
    expect(census.totals.draws).toBeLessThanOrEqual(24 * 0.85);
    expect(census.totals.textureBytes).toBeLessThanOrEqual(2_400_000 * 0.85);
    expect(census.totals.payloadBytes).toBeLessThanOrEqual(4_000_000 * 0.85);
  });

  it('independently checks every exported face and its front-facing winding', () => {
    const law = buildLaw();
    let exported = 0;
    for (const group of law.classes) {
      for (const instance of group.instances) {
        for (const face of instance.faces) {
          const visible = independentlySeen(face);
          expect(face.visibility, face.id).toBe(visible ? 'exported' : 'bake-only');
          if (face.visibility === 'exported') {
            exported += 1;
            expect(face.witness, face.id).not.toBeNull();
            expect(
              eyes.some((eye) => eye.id === face.witness?.stop),
              face.id,
            ).toBe(true);
          } else {
            expect(face.witness, face.id).toBeNull();
          }
        }
      }
    }
    expect(exported).toBeGreaterThan(0);
  });

  it('computes the west wall as bake-only without a wall-name exception', () => {
    const walls = buildLaw().classes.find((group) => group.id === 'walls');
    expect(walls).toBeDefined();
    const west = walls?.instances.find((instance) => instance.id === 'west-wall');
    expect(west).toBeDefined();
    for (const face of west?.faces ?? []) {
      expect(face.visibility).toBe('bake-only');
      expect(independentlySeen(face)).toBe(false);
    }
  });

  it('places FIVE licensed chandeliers (AL-SG-2) on the bay module, provisional until the bake', () => {
    const law = buildLaw();
    const chandeliers = law.classes.find((group) => group.id === 'chandeliers');
    expect(chandeliers?.count).toBe(5);
    expect(chandeliers?.licence).toBe('AL-SG-2');
    expect(chandeliers?.censusStatus).toBe('provisional');
    expect(chandeliers?.instances).toHaveLength(5);
    const row = buildCensus(law).rows.find((entry) => entry.id === 'chandeliers');
    expect(row?.count).toBe(5);
    expect(row?.flags.census).toBe('provisional');
    expect(row?.flags.licence).toBe('AL-SG-2');
    expect(row?.triangles.drawn).toBeLessThanOrEqual(9000);
  });

  it('has paired design columns, two window tiers and a source for every constant', () => {
    const law = buildLaw();
    expect(law.grid.bayCount).toBe(12);
    expect(law.grid.bayPitch).toBe(47 / 12);
    expect(law.classes.find((group) => group.id === 'column-shafts')?.count).toBe(48);
    expect(law.classes.find((group) => group.id === 'windows')?.count).toBe(48);
    for (const entry of Object.values(law.constants)) {
      expect(entry.value).not.toBeNull();
      expect(entry.source).not.toBeNull();
      if (entry.source === null) throw new Error('Missing source');
      expect(law.sources[entry.source]).toBeDefined();
    }
  });

  it('refuses missing source rows and an area-incompatible frame', () => {
    expect(() =>
      validateConstants({
        TEST_CONSTANT: { kind: 'historical', value: null, source: null },
      }),
    ).toThrow('st-george-law: TEST_CONSTANT has no source row');
    expect(() =>
      validateConstants({
        TEST_CONSTANT: { kind: 'historical', value: 1, source: 'missing' },
      }),
    ).toThrow('st-george-law: TEST_CONSTANT has no source row');
    expect(() => validateFrame(47, 17)).not.toThrow();
    expect(() => validateFrame(60, 17)).toThrow(
      'st-george-law: frame L×W = 1020 m² contradicts the sourced area 800 m² ± 2 %',
    );
  });

  it('keeps every placed vertex inside the admitted bounds', () => {
    const law = buildLaw();
    for (const group of law.classes) {
      for (const instance of group.instances) {
        for (const face of instance.faces) {
          for (const point of face.vertices) {
            expect(point[0]).toBeGreaterThanOrEqual(91);
            expect(point[0]).toBeLessThanOrEqual(139);
            expect(point[1]).toBeGreaterThanOrEqual(9.5);
            expect(point[1]).toBeLessThanOrEqual(20.5);
            expect(point[2]).toBeGreaterThanOrEqual(5);
            expect(point[2]).toBeLessThanOrEqual(24);
          }
        }
      }
    }
  });
});

describe('st-george review fixes (pass 1)', () => {
  it('gates every texture subcap at 85 % and labels the shell density (R1, R8)', () => {
    const census = buildCensus();
    expect(census.textureReservations.lightmaps).toBeLessThanOrEqual(1_500_000 * 0.85);
    expect(census.textureReservations.plates).toBeLessThanOrEqual(550_000 * 0.85);
    expect(census.textureReservations.probe).toBeLessThanOrEqual(8_000 * 0.85);
    expect(census.lightmap.shellAtlasSize).toBe(1024);
    expect(census.lightmap.finalAtlasSize).toBe(2048);
    expect(census.lightmap.texelsPerMetreShell).toBe(census.lightmap.texelsPerMetreFinal / 2);
  });

  it('sees the bay-3 paired capital north face from H0 (R2 regression)', () => {
    const law = buildLaw();
    const caps = law.classes.find((group) => group.id === 'column-capitals');
    const instance = caps?.instances.find((entry) => entry.id === 'column-capital--1-3');
    const face = instance?.faces.find((entry) => entry.id.endsWith('/north'));
    if (face === undefined) throw new Error('missing the bay-3 capital north face');
    expect(face.visibility).toBe('exported');
    expect(eyes.some((eye) => eye.id === face.witness?.stop)).toBe(true);
    expect(independentlySeen(face)).toBe(true);
  });

  it('joins the paired capitals without overlap (R5)', () => {
    const law = buildLaw();
    const caps = law.classes.find((group) => group.id === 'column-capitals');
    const instances = caps?.instances ?? [];
    expect(instances).toHaveLength(24);
    for (const instance of instances) {
      const width = (instance.max?.[0] ?? 0) - (instance.min?.[0] ?? 0);
      // The joined block spans the pair spacing plus two capitalRadius arms;
      // it must still be narrower than the bay pitch so adjacent pairs
      // never touch.
      const expected = 2 * (law.grid.bayPitch * (1 / 8) + (17 / 48) * 1.5);
      expect(width).toBeCloseTo(expected, 9);
      expect(width).toBeLessThan(law.grid.bayPitch);
    }
  });

  it('derives the support chain from one height (R6)', () => {
    const law = buildLaw();
    const height = law.frame.CEILING_Y - law.frame.FLOOR_Y;
    const supportTop = law.frame.FLOOR_Y + height * law.design.columnHeight;
    const deck = law.classes.find((group) => group.id === 'balconies')?.instances[0];
    expect(deck?.min?.[1]).toBe(supportTop);
    const deckTop = deck?.max?.[1] ?? 0;
    const upperWindows = (
      law.classes.find((group) => group.id === 'windows')?.instances ?? []
    ).filter((instance) => instance.id.endsWith('-1'));
    expect(upperWindows).toHaveLength(24);
    for (const window of upperWindows) {
      const bottom = Math.min(...(window.vertices ?? []).map((vertex) => vertex[1]));
      expect(bottom).toBeGreaterThanOrEqual(deckTop);
    }
  });

  it('keeps all hall rest aims level (the aims never rise; a held look travels by the B9 turn)', () => {
    const { rail } = buildLaw();
    expect(rail.map((stop) => stop.id)).toEqual(['H0', 'H1', 'H2', 'H3', 'H4']);
    let previousPitch: number | undefined;
    for (const { position, subject } of rail) {
      const pitch = Math.atan2(
        subject[1] - position[1],
        Math.hypot(subject[0] - position[0], subject[2] - position[2]),
      );
      expect(Math.abs(pitch)).toBeLessThanOrEqual(1e-6);
      if (previousPitch !== undefined) {
        expect(pitch - previousPitch).toBeLessThanOrEqual(0);
      }
      previousPitch = pitch;
    }
  });

  it('keeps the H4→relief sightline clear of the reshaped canopy (R3)', () => {
    const law = buildLaw();
    const canopy = law.classes.find((group) => group.id === 'canopy');
    const roof = canopy?.instances.find((instance) => instance.id === 'canopy-roof');
    expect(roof?.max?.[1]).toBe(15.2); // Recorded THRONE_RISE height, not the steering aim.
    const h4 = law.rail[4];
    const relief = [137.6, 16.6]; // Recorded RELIEF x/y, not the steering aim.
    const slope = ((relief?.[1] ?? 0) - 11.65) / ((relief?.[0] ?? 0) - (h4?.position[0] ?? 0));
    const clearX = (h4?.position[0] ?? 0) + ((roof?.max?.[1] ?? 0) + 0.1 - 11.65) / slope;
    expect(roof?.min?.[0]).toBeCloseTo(clearX, 9);
  });

  it('refuses evidence-class mismatches between constants and source rows (R4c)', () => {
    expect(() =>
      validateConstants({ TEST: { kind: 'historical', value: 1, source: 'DETAIL' } }),
    ).toThrow('st-george-law: TEST claims historical evidence from a design row DETAIL');
    expect(() => validateConstants({ TEST: { kind: 'design', value: 1, source: 'A' } })).toThrow(
      'st-george-law: TEST claims design authority from a non-design row A',
    );
  });

  it('splits the column claims by evidence and era (R4b)', () => {
    const law = buildLaw();
    expect(law.constants.COLUMN_ARRANGEMENT).toMatchObject({ kind: 'historical', source: 'B' });
    expect(law.constants.COLUMN_ORDER).toMatchObject({ kind: 'observed', source: 'L' });
    expect(law.sources.L).toBeDefined();
  });
});

/*
 * The dais standards (AL-SG-3, round 27): the licensed candle-standard pair on the
 * dais's two long sides, wired mechanically from the law's own primitives. The
 * helpers below derive everything from the emitted faces — no tessellation or
 * triangle-count estimates are hard-coded.
 */
describe('st-george dais standards (AL-SG-3, round 27)', () => {
  // The prescribed centre and the plinth formulae (law artifact steps 2–3).
  const CENTRE_X = 136 - 47 / 24 - 17 / 32; // throneX - L/24 - W/32 = 133.51041666666667
  const Z_W = 14.5 - (17 / 6 + 17 / 17); // 10.666666666666666
  const Z_E = 14.5 + (17 / 6 + 17 / 17); // 18.333333333333332

  const standards = () => {
    const law = buildLaw();
    const group = law.classes.find((entry) => entry.id === 'dais-standards');
    if (group === undefined) throw new Error('the dais-standards class is missing');
    return { law, group, instances: group.instances };
  };

  const partFaces = (instance: Instance, part: string) =>
    instance.faces.filter((face) => face.id.startsWith(`${instance.id}/${part}/`));

  const aabb = (faces: Face[]) => {
    const min: Vec3 = [Infinity, Infinity, Infinity];
    const max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const face of faces) {
      for (const vertex of face.vertices) {
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis] ?? Infinity, vertex[axis] ?? Infinity);
          max[axis] = Math.max(max[axis] ?? -Infinity, vertex[axis] ?? -Infinity);
        }
      }
    }
    return { min, max };
  };

  it('builds the licensed dais-standard pair with the prescribed parts (item 1)', () => {
    const { law, group, instances } = standards();
    expect(group.source).toBe('F');
    expect(group.licence).toBe('AL-SG-3');
    expect(group.count).toBe(2);
    expect(group.censusStatus).toBe('provisional');
    expect(group.lightmap).toBe('adopted');
    // the orchestrator's amendment: the choice's host 'parquet' re-aimed to 'floor' —
    // the adopted-host resolver keys by CLASS id and the parquet floor's class id
    // is 'floor'.
    expect(group.lightmapHost).toBe('floor');
    expect(group.backfaceCull).toBe('eye-plane');
    // the orchestrator's amendment: the choice's class cap 3,000 → 3,500 (the real
    // census drawn 3,236 — the choice's 564-per-shaft estimate met
    // DESIGN.shaftStrips 96):
    // reply 5-reopen-thinker (2026-12-13): the optical envelope (head swept-witness)
    // witnessed four more faces into the export (+768 drawn, the class stands at
    // 4,004) and the cap is restated 3,500 → 4,500 — the next 500-round above the
    // witnessed figure, the same convention the 3,000 → 3,500 step used.
    expect(group.caps).toEqual({ drawnTriangles: 4500, draws: 0 });
    expect(instances.map((instance) => instance.id)).toEqual([
      'dais-standard-0',
      'dais-standard-1',
    ]);
    expect(law.classes.findIndex((entry) => entry.id === 'dais-standards')).toBe(
      law.classes.findIndex((entry) => entry.id === 'chandeliers') + 1,
    );
    const slots = new Set(
      instances.flatMap((instance) => instance.faces.map((face) => face.materialSlot)),
    );
    expect([...slots].sort((a, b) => a - b)).toEqual([10, 15, 16]);
    const row = buildCensus(law).rows.find((entry) => entry.id === 'dais-standards');
    expect(row?.materialSlots).toEqual([10, 15, 16]);
    expect(row?.flags.census).toBe('provisional');
    expect(row?.flags.licence).toBe('AL-SG-3');
  });

  it('shapes the standards to the prescribed form (item 2, the form test)', () => {
    const { instances } = standards();
    expect(instances).toHaveLength(2);
    const chipPrefixes = new Set<string>();
    for (const instance of instances) {
      const k = Number(instance.id.slice(-1));
      const zCentre = k === 0 ? Z_W : Z_E;
      // the plinth: W/56 half-square, y 10..10.5, slot 10
      const plinth = aabb(partFaces(instance, 'plinth'));
      expect(plinth.min[0]).toBeCloseTo(CENTRE_X - 17 / 56, 9);
      expect(plinth.max[0]).toBeCloseTo(CENTRE_X + 17 / 56, 9);
      expect(plinth.min[1]).toBeCloseTo(10, 9);
      expect(plinth.max[1]).toBeCloseTo(10.5, 9);
      expect(plinth.min[2]).toBeCloseTo(zCentre - 17 / 56, 9);
      expect(plinth.max[2]).toBeCloseTo(zCentre + 17 / 56, 9);
      // the cap: W/76 half-square, y 10.5..10.65, slot 10
      const cap = aabb(partFaces(instance, 'plinth-cap'));
      expect(cap.min[0]).toBeCloseTo(CENTRE_X - 17 / 76, 9);
      expect(cap.max[0]).toBeCloseTo(CENTRE_X + 17 / 76, 9);
      expect(cap.min[1]).toBeCloseTo(10.5, 9);
      expect(cap.max[1]).toBeCloseTo(10.65, 9);
      expect(cap.min[2]).toBeCloseTo(zCentre - 17 / 76, 9);
      expect(cap.max[2]).toBeCloseTo(zCentre + 17 / 76, 9);
      // the stem: r W/240, y 10.65..12.55, slot 15; the pan: r W/52, y 12.55..12.65
      const stem = aabb(partFaces(instance, 'stem'));
      expect(stem.min[0]).toBeCloseTo(CENTRE_X - 17 / 240, 9);
      expect(stem.max[0]).toBeCloseTo(CENTRE_X + 17 / 240, 9);
      expect(stem.min[1]).toBeCloseTo(10.65, 9);
      expect(stem.max[1]).toBeCloseTo(12.55, 9);
      const pan = aabb(partFaces(instance, 'pan'));
      expect(pan.min[0]).toBeCloseTo(CENTRE_X - 17 / 52, 9);
      expect(pan.max[0]).toBeCloseTo(CENTRE_X + 17 / 52, 9);
      expect(pan.min[1]).toBeCloseTo(12.55, 9);
      expect(pan.max[1]).toBeCloseTo(12.65, 9);
      // eight candles at i*pi/4, radius 0.26, 0.03-square footprints, y 12.65..12.90;
      // eight flame chips translated verbatim to the candle tops (y 12.90 up).
      const candleFaces = instance.faces.filter(
        (face) => /\/candle-\d+\//.test(face.id) && !/\/flame\//.test(face.id),
      );
      const chipFaces = instance.faces.filter((face) => /\/flame\/\d+$/.test(face.id));
      expect(candleFaces.length).toBe(8 * 6);
      expect(chipFaces.length).toBe(8 * 4);
      for (let i = 0; i < 8; i += 1) {
        const angle = (i * Math.PI) / 4;
        const cx = CENTRE_X + 0.26 * Math.cos(angle);
        const cz = zCentre + 0.26 * Math.sin(angle);
        const candle = aabb(
          candleFaces.filter((face) => face.id.startsWith(`${instance.id}/candle-${i}/`)),
        );
        expect(candle.min[0]).toBeCloseTo(cx - 0.015, 9);
        expect(candle.max[0]).toBeCloseTo(cx + 0.015, 9);
        expect(candle.min[1]).toBeCloseTo(12.65, 9);
        expect(candle.max[1]).toBeCloseTo(12.9, 9);
        expect(candle.min[2]).toBeCloseTo(cz - 0.015, 9);
        expect(candle.max[2]).toBeCloseTo(cz + 0.015, 9);
        for (const face of candleFaces.filter((entry) =>
          entry.id.startsWith(`${instance.id}/candle-${i}/`),
        )) {
          expect(face.materialSlot).toBe(15);
        }
        const chip = chipFaces.filter((entry) =>
          entry.id.startsWith(`${instance.id}/candle-${i}/flame/`),
        );
        expect(chip.length).toBe(4);
        for (const face of chip) {
          expect(face.materialSlot).toBe(16);
          expect(face.tessellation.kind).toBe('first-vertex-fan');
          chipPrefixes.add(face.id.replace(/\/flame\/\d+$/, ''));
        }
        const chipBox = aabb(chip);
        // chip base at the candle top 12.90; the VERBATIM 0.12-tall primitive tops at
        // 13.02 — amendment 2 moves the envelope bound 13.0 → 13.0333, asserted
        // PASSING: the intent-form is the standard's top >= 0.05 below the eagle
        // plate's bottom edge y 13.083333, and 13.02 clears it.
        expect(chipBox.min[1]).toBeCloseTo(12.9, 9);
        expect(chipBox.max[1]).toBeLessThanOrEqual(13.0333);
        expect(chipBox.max[1]).toBeCloseTo(12.9 + 0.12, 9);
      }
    }
    // sixteen candle boxes and sixteen semantic flame chips across the pair, counted
    // by their distinct primitive prefixes:
    const candles = instances.flatMap((instance) =>
      instance.faces
        .filter((face) => /\/candle-\d+\//.test(face.id) && !/\/flame\//.test(face.id))
        .map((face) => face.id.replace(/\/(west|east|bottom|top|south|north)$/, '')),
    );
    expect(new Set(candles).size).toBe(16);
    expect(chipPrefixes.size).toBe(16);
    // each chip is the unchanged chandelier chip: compare translation-normalized
    // vertices, winding, tessellation, slot and cull options — not the translated
    // visibility certificates.
    const law = buildLaw();
    const chandelier0 = law.classes.find((entry) => entry.id === 'chandeliers')?.instances[0];
    if (chandelier0 === undefined) throw new Error('the chandelier-0 instance is missing');
    const chandelierChip = chandelier0.faces.filter((face) =>
      face.id.startsWith('chandelier-0/tier0/seg0/flame/'),
    );
    expect(chandelierChip.length).toBe(4);
    const chipBase = (faces: Face[]) => {
      const baseY = Math.min(...faces.flatMap((face) => face.vertices.map((v) => v[1])));
      const base = faces.flatMap((face) => face.vertices).filter((v) => v[1] === baseY);
      return [
        base.reduce((t, v) => t + v[0], 0) / base.length,
        baseY,
        base.reduce((t, v) => t + v[2], 0) / base.length,
      ] as Vec3;
    };
    const chandelierBase = chipBase(chandelierChip);
    for (const instance of instances) {
      for (let i = 0; i < 8; i += 1) {
        const chip = instance.faces.filter((face) =>
          face.id.startsWith(`${instance.id}/candle-${i}/flame/`),
        );
        const base = chipBase(chip);
        for (let j = 0; j < 4; j += 1) {
          const reference = chandelierChip[j];
          const mine = chip.find((face) => face.id.endsWith(`/flame/${j}`));
          if (reference === undefined || mine === undefined) {
            throw new Error(`missing flame face ${j}`);
          }
          expect(mine.tessellation.kind).toBe(reference.tessellation.kind);
          expect(mine.materialSlot).toBe(reference.materialSlot);
          expect(mine.vertices.length).toBe(reference.vertices.length);
          for (let v = 0; v < reference.vertices.length; v += 1) {
            const rv = reference.vertices[v];
            const mv = mine.vertices[v];
            if (rv === undefined || mv === undefined) throw new Error('the vertex lists diverge');
            for (let axis = 0; axis < 3; axis += 1) {
              expect((mv[axis] ?? 0) - (base[axis] ?? 0)).toBeCloseTo(
                (rv[axis] ?? 0) - (chandelierBase[axis] ?? 0),
                5,
              );
            }
          }
        }
      }
    }
  });

  it('pins the standard AABBs without hiding the choice’s x-envelope contradiction (item 3, amended)', () => {
    const { instances } = standards();
    for (const instance of instances) {
      // min/max computed independently from every face vertex …
      const derived = aabb(instance.faces);
      // … compared with instanceAabb and the stored min/max.
      const viaHelper = instanceAabb(instance);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(viaHelper.min[axis] ?? 0).toBeCloseTo(derived.min[axis] ?? 0, 12);
        expect(viaHelper.max[axis] ?? 0).toBeCloseTo(derived.max[axis] ?? 0, 12);
        if (instance.min && instance.max) {
          expect(instance.min[axis] ?? 0).toBeCloseTo(derived.min[axis] ?? 0, 12);
          expect(instance.max[axis] ?? 0).toBeCloseTo(derived.max[axis] ?? 0, 12);
        }
      }
      const k = Number(instance.id.slice(-1));
      const zCentre = k === 0 ? Z_W : Z_E;
      // the plinth part's own extrema (exact; item 3's plinth pins):
      const plinth = aabb(partFaces(instance, 'plinth'));
      expect(plinth.min[0]).toBeCloseTo(CENTRE_X - 17 / 56, 9);
      expect(plinth.max[0]).toBeCloseTo(CENTRE_X + 17 / 56, 9);
      expect(plinth.min[1]).toBeCloseTo(10, 9);
      expect(plinth.max[1]).toBeCloseTo(10.5, 9);
      expect(plinth.min[2]).toBeCloseTo(zCentre - 17 / 56, 9);
      expect(plinth.max[2]).toBeCloseTo(zCentre + 17 / 56, 9);
    }
    /*
     * The choice's literal acceptance inequalities, as amended by the
     * orchestrator — asserted PASSING. The choice's originals: xMin >= 133.2 and
     * xMax <= 133.8 (its own prescribed geometry gives the plinth's xMax =
     * 133.8139881 > 133.8), y within [10, 13] (the verbatim 0.12-tall chip tops
     * at 13.02 > 13.0), west z within [10.3, 11.0], east z within [18.0, 18.7].
     * Amendment 1's intent-form: the plinth's east surface >= 0.2 m clear of the
     * dais's first-step edge at x 134.04; the prescribed geometry gives 133.814,
     * a 0.226 m gap (exact: 134.04166666666667 - 133.8139880952381 = 0.2276786).
     * The xMax bound is asserted as <= 133.84; the xMin >= 133.2 bound stays as-is
     * (the prescribed 133.207 passes). The pan (r W/52, RING extent 1) is wider
     * than the plinth, so the instance envelope reaches x 133.183494..133.837340:
     * the instance xMax 133.837340 still clears 133.84, while the instance xMin
     * 133.183494 runs 0.016506 past the choice's plinth-scoped xMin 133.2 —
     * recorded here, not smoothed (amendment 1's own math scopes the x-envelope
     * to the plinth's surfaces).
     */
    for (const instance of instances) {
      const plinth = aabb(partFaces(instance, 'plinth'));
      // amendment 1: xMax <= 133.84 asserted PASSING (the choice's original 133.8):
      expect(plinth.max[0]).toBeLessThanOrEqual(133.84);
      // the xMin >= 133.2 bound stays as-is (the prescribed 133.207 passes):
      expect(plinth.min[0]).toBeGreaterThanOrEqual(133.2);
      // the same amended bound holds on the widest (instance) envelope too:
      const box = instanceAabb(instance);
      expect(box.max[0]).toBeLessThanOrEqual(133.84);
      // amendment 2: the y envelope asserted PASSING at [10, 13.0333]
      // (the choice's original top 13.0; the intent-form: the top >= 0.05 below
      // the eagle plate's bottom edge y 13.083333; the verbatim 0.12-tall chip
      // tops at 13.02):
      expect(box.min[1]).toBeGreaterThanOrEqual(10);
      expect(box.max[1]).toBeLessThanOrEqual(13.0333);
      // the z windows (the choice's, unamended), on the instance envelope:
      const k = Number(instance.id.slice(-1));
      if (k === 0) {
        expect(box.min[2]).toBeGreaterThanOrEqual(10.3);
        expect(box.max[2]).toBeLessThanOrEqual(11.0);
      } else {
        expect(box.min[2]).toBeGreaterThanOrEqual(18.0);
        expect(box.max[2]).toBeLessThanOrEqual(18.7);
      }
    }
  });

  it('keeps both standards outside the dais and below the eagle (item 4)', () => {
    const { law, instances } = standards();
    const dais0 = law.classes
      .find((entry) => entry.id === 'throne-dais')
      ?.instances.find((entry) => entry.id === 'dais-0');
    if (dais0 === undefined) throw new Error('the dais-0 instance is missing');
    const daisBox = instanceAabb(dais0);
    const eagle = law.classes.find((entry) => entry.id === 'eagle-plate')?.instances[0];
    if (eagle === undefined) throw new Error('the eagle instance is missing');
    const eagleMinY = Math.min(...eagle.faces.flatMap((face) => face.vertices.map((v) => v[1])));
    // the eagle plate's bottom edge (amendment 2's reference):
    expect(eagleMinY).toBeCloseTo(13.083333, 5);
    for (const instance of instances) {
      const box = instanceAabb(instance);
      // no positive-volume AABB overlap with the dais's first step: the boxes
      // intersect only if they overlap on ALL three axes (the standards and the
      // dais share the floor's y-band by construction — a per-axis test would
      // reject every floor-standing object).
      const overlapsOn = [0, 1, 2].filter((axis) => {
        const mn = box.min[axis] ?? 0;
        const mx = box.max[axis] ?? 0;
        const dmn = daisBox.min[axis] ?? 0;
        const dmx = daisBox.max[axis] ?? 0;
        return mn < dmx && dmn < mx;
      });
      expect(overlapsOn.length, `overlapping axes: ${overlapsOn}`).toBeLessThan(3);
      // below the eagle band. The gap: the choice expected ~1/12 (0.0833) from its
      // 13.00 chip top; the verbatim 0.12-tall chip tops at 13.02, so the actual
      // gap is 0.0633333; the amendment's floor is 0.05. (The centre's 0.53 m
      // westward offset is the W/32 term; the plinth's nearest-surface gap to the
      // dais edge is the 0.2277 m of item 3 — different quantities.)
      expect(box.max[1]).toBeLessThan(eagleMinY);
      expect(eagleMinY - box.max[1]).toBeGreaterThan(0.05);
      expect(eagleMinY - box.max[1]).toBeCloseTo(0.063333, 5);
    }
  });

  it('clears every relief-top rail sightline by at least 1.8 m (item 5)', () => {
    const { law, instances } = standards();
    const boxes = instances.map((instance) => instanceAabb(instance));
    const west = boxes[0];
    const east = boxes[1];
    if (west === undefined || east === undefined) throw new Error('the standard boxes are missing');
    const zTargets = [12.8, 14.5, 16.2];
    let checked = 0;
    for (const stop of law.rail) {
      for (const z of zTargets) {
        for (const box of boxes) {
          expect(segmentHitsBox(stop.position, [137.6, 17.433, z], box.min, box.max)).toBe(false);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(30);
    // every segment's z lies in [12.8, 16.2]; the conservative separations on the
    // widest (instance) envelopes: the pan is wider than the plinth, so these read
    // 1.8064102564 — still above the 1.8 m bar.
    expect(12.8 - west.max[2]).toBeGreaterThanOrEqual(1.8);
    expect(east.min[2] - 16.2).toBeGreaterThanOrEqual(1.8);
    expect(12.8 - west.max[2]).toBeCloseTo(1.8064102564, 9);
    expect(east.min[2] - 16.2).toBeCloseTo(1.8064102564, 9);
    // the choice's pin (1.8297619047619) is the plinth-face separation — exact on
    // the plinth's z faces; both readings recorded, nothing hidden.
    const plinthZ = (instance: Instance) => {
      const box = aabb(partFaces(instance, 'plinth'));
      return { min: box.min[2], max: box.max[2] };
    };
    expect(12.8 - plinthZ(instances[0] as Instance).max).toBeCloseTo(1.8297619047619, 9);
    expect(plinthZ(instances[1] as Instance).min - 16.2).toBeCloseTo(1.8297619047619, 9);
  });

  it('removes only the throne back and preserves the seat (item 6)', () => {
    const law = buildLaw();
    const seat = law.classes.find((entry) => entry.id === 'throne-seat');
    if (seat === undefined) throw new Error('the throne-seat class is missing');
    expect(seat.count).toBe(8);
    expect(seat.source).toBe('G');
    expect(seat.instances.some((instance) => instance.id === 'seat-back')).toBe(false);
    const expected = [
      { id: 'seat', slot: 12, min: [135.8, 10.6, 13.9], max: [136.7, 11.15, 15.1] },
      { id: 'cushion', slot: 11, min: [135.85, 11.15, 14], max: [136.5, 11.25, 15] },
      { id: 'arm--1', slot: 12, min: [135.85, 11.15, 13.9], max: [136.5, 11.75, 14] },
      { id: 'arm-1', slot: 12, min: [135.85, 11.15, 15], max: [136.5, 11.75, 15.1] },
      { id: 'back', slot: 11, min: [136.5, 11.15, 14], max: [136.7, 12.5, 15] },
      { id: 'stile--1', slot: 12, min: [136.5, 11.15, 13.9], max: [136.7, 12.5, 14] },
      { id: 'stile-1', slot: 12, min: [136.5, 11.15, 15], max: [136.7, 12.5, 15.1] },
      { id: 'crest', slot: 12, min: [136.48, 12.5, 13.88], max: [136.72, 12.6, 15.12] },
    ];
    expect(seat.instances.map((instance) => instance.id)).toEqual(expected.map((row) => row.id));
    for (const row of expected) {
      const instance = seat.instances.find((entry) => entry.id === row.id);
      if (instance === undefined) throw new Error(`missing chair instance ${row.id}`);
      const bounds = instanceAabb(instance);
      expect(instance.faces).toHaveLength(6);
      expect(instance.faces.every((face) => face.materialSlot === row.slot)).toBe(true);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(bounds.min[axis]).toBeCloseTo(row.min[axis] ?? NaN, 9);
        expect(bounds.max[axis]).toBeCloseTo(row.max[axis] ?? NaN, 9);
      }
    }
    for (const [i, left] of seat.instances.entries()) {
      for (const right of seat.instances.slice(i + 1)) {
        const a = instanceAabb(left);
        const b = instanceAabb(right);
        const overlaps = [0, 1, 2].map(
          (axis) =>
            Math.min(a.max[axis] ?? -Infinity, b.max[axis] ?? -Infinity) -
            Math.max(a.min[axis] ?? Infinity, b.min[axis] ?? Infinity),
        );
        expect(overlaps.every((overlap) => overlap > 1e-9)).toBe(false);
      }
    }
  });

  it('records why the old back hid the eagle (item 7)', () => {
    const law = buildLaw();
    const eagle = law.classes.find((entry) => entry.id === 'eagle-plate')?.instances[0];
    if (eagle === undefined) throw new Error('the eagle instance is missing');
    const xs = eagle.faces.flatMap((face) => face.vertices.map((v) => v[0]));
    const ys = eagle.faces.flatMap((face) => face.vertices.map((v) => v[1]));
    const zs = eagle.faces.flatMap((face) => face.vertices.map((v) => v[2]));
    const eagleX = xs[0];
    if (eagleX === undefined) throw new Error('the eagle plane has no x');
    const eagleMinY = Math.min(...ys);
    const eagleMaxY = Math.max(...ys);
    const eagleMinZ = Math.min(...zs);
    const eagleMaxZ = Math.max(...zs);
    expect(new Set(xs).size).toBe(1); // the plate is one x-plane
    // the historical seat-back, built only inside this test (the deleted geometry):
    const backMin: Vec3 = [136 + 17 / 48, 12.9, 14.5 - 17 / 24];
    const backMax: Vec3 = [136 + 17 / 24, 14.2, 14.5 + 17 / 24];
    const topCentre: Vec3 = [eagleX, eagleMaxY, 14.5];
    for (const stopId of ['H3', 'H4']) {
      const stop = law.rail.find((entry) => entry.id === stopId);
      if (stop === undefined) throw new Error(`missing stop ${stopId}`);
      expect(segmentHitsBox(stop.position, topCentre, backMin, backMax)).toBe(true);
    }
    // the whole-plate obstruction regression: every rail stop against all four
    // plate corners crossed the old back.
    const corners: Vec3[] = [
      [eagleX, eagleMinY, eagleMinZ],
      [eagleX, eagleMinY, eagleMaxZ],
      [eagleX, eagleMaxY, eagleMinZ],
      [eagleX, eagleMaxY, eagleMaxZ],
    ];
    for (const stop of law.rail) {
      for (const corner of corners) {
        expect(segmentHitsBox(stop.position, corner, backMin, backMax)).toBe(true);
      }
    }
  });

  it('exposes the eagle top and upper 34 percent after the re-cut (items 8–9)', () => {
    const law = buildLaw();
    const eagle = law.classes.find((entry) => entry.id === 'eagle-plate')?.instances[0];
    if (eagle === undefined) throw new Error('the eagle instance is missing');
    const xs = eagle.faces.flatMap((face) => face.vertices.map((v) => v[0]));
    const ys = eagle.faces.flatMap((face) => face.vertices.map((v) => v[1]));
    const zs = eagle.faces.flatMap((face) => face.vertices.map((v) => v[2]));
    const eagleX = xs[0];
    if (eagleX === undefined) throw new Error('the eagle plane has no x');
    const eagleMinY = Math.min(...ys);
    const eagleMaxY = Math.max(...ys);
    const eagleMinZ = Math.min(...zs);
    const eagleMaxZ = Math.max(...zs);
    const chair = law.classes.find((entry) => entry.id === 'throne-seat')?.instances;
    const canopy = law.classes.find((entry) => entry.id === 'canopy')?.instances;
    if (chair === undefined || canopy === undefined) throw new Error('missing throne classes');
    const crest = chair.find((instance) => instance.id === 'crest');
    if (crest === undefined) throw new Error('the crest instance is missing');
    const crestBounds = instanceAabb(crest);
    const crestTop = crestBounds.max[1];
    const crestMinX = crestBounds.min[0];
    const eyeY = 11.65;
    const obstacles = [...chair, ...canopy].map((instance) => instanceAabb(instance));
    // Every chair part and every canopy part participates, at all five stops.
    // The plate's bottom and corners are now clear, not merely its upper 34%.
    for (const stop of law.rail) {
      for (const y of [eagleMinY, (eagleMinY + eagleMaxY) / 2, eagleMaxY]) {
        for (const z of [eagleMinZ, 14.5, eagleMaxZ]) {
          const target: Vec3 = [eagleX, y, z];
          for (const box of obstacles) {
            expect(segmentHitsBox(stop.position, target, box.min, box.max)).toBe(false);
          }
        }
      }
    }
    // Item 9: grazing shadow of the crest top 12.60, at its front x 136.48.
    const shadow = (eyeX: number) =>
      eyeY + (crestTop - eyeY) * ((eagleX - eyeX) / (crestMinX - eyeX));
    expect(shadow(130.5)).toBeCloseTo(12.681, 3);
    expect(shadow(124)).toBeCloseTo(12.639, 3);
    const fraction = (eyeX: number) =>
      Math.min(
        1,
        Math.max(0, (eagleMaxY - Math.max(eagleMinY, shadow(eyeX))) / (eagleMaxY - eagleMinY)),
      );
    const hem = canopy.find((instance) => instance.id === 'valance-fringe');
    if (hem === undefined) throw new Error('the valance fringe is missing');
    const hemBounds = instanceAabb(hem);
    for (const stop of law.rail) {
      const eyeX = stop.position[0];
      expect(shadow(eyeX)).toBeLessThan(eagleMinY);
      expect(fraction(eyeX)).toBe(1);
      const plateTopAtHem =
        eyeY + (eagleMaxY - eyeY) * ((hemBounds.min[0] - eyeX) / (eagleX - eyeX));
      expect(plateTopAtHem).toBeLessThan(hemBounds.min[1]);
    }
  });
  it('gates the standards at the class cap and the room budget (item 10)', () => {
    const { law } = standards();
    const census = buildCensus(law);
    const row = census.rows.find((entry) => entry.id === 'dais-standards');
    if (row === undefined) throw new Error('the dais-standards census row is missing');
    // the ACTUAL exported triangles (never the choice's 564-per-shaft estimate).
    // The orchestrator's amendments: the class bound 3,000 → 3,500 and the room
    // bound 33,300 → 33,500 — the real census is 3,236 drawn / 33,434 room (the
    // choice's tessellation estimate met DESIGN.shaftStrips 96); the cornice
    // ring's +24 drawn moves the room total to 33,506 (AL-SG-5):
    // AL-SG-6 adds 82 drawn; the bound re-pins to the measured census 33,588.
    // AL-SG-7 (2026-12-09, the real emit): the refined rails +8 and the 376
    // posts +1,700 drawn move the room total to 35,296 (the adopted posts draw
    // their host-lit faces). AL-SG-8 (the real emit): the 24 filtered rib
    // boxes' kept faces add +72 drawn (the wall-facing sides ride the swept
    // look cone into bake-only) -> 35,368.
    // Reply 5-reopen-thinker (2026-12-13): the optical envelope (head
    // swept-witness) flips the class's four unseen sides into the export —
    // stem/pan side-0 on standard-0, side-6 on standard-1 (stops H3-H4#24 /
    // H3-H4#25), +768 drawn — the class stands at the witnessed 4,004 and its
    // cap is restated 3,500 → 4,500; the certified room total is 62,474 and the
    // plan gate moves to 63,000 (90 % × 70,000) in the same ruling.
    expect(row.triangles.drawn).toBeLessThanOrEqual(4500);
    expect(census.totals.triangles).toBeLessThanOrEqual(62_474);
    expect(census.totals.draws).toBe(17);
  });
});
