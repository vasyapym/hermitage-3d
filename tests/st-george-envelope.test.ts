// tests/st-george-envelope.test.ts
/**
 * The optical envelope's independent projection regression — head picture-envelope
 * (round 1, 2026-12-13).
 *
 * The envelope helper (tools/st-george/optical-envelope.mjs) is checked against an
 * independent projector written HERE: the camera basis is rebuilt from the rail's own
 * angle convention, the frustum rays are formed the way main.ts composes them
 * (lookAt basis + the world-yaw / local-right pitch rotations, no roll), and the world
 * angles of the screen corners and edge midpoints are asserted to fit the helper — at
 * the portrait phone, the supported floor and the limiting supported aspect, both side
 * looks, every pitch extreme, and an interpolated eye between stops (including the
 * between-sample eye-interval spread over real room geometry).
 *
 * The named previously-omitted face is retained as a regression: the bay-2 north wall
 * shaft's axis-facing strip (`column--1-2-1-shaft/side-1`) was `bake-only` under the
 * yaw-35° forward-cone certificate (its cone needed a stop ≈10.62 m WEST of the face and
 * no sweep eye ever is), yet it sits inside the legal picture H0 can hold — the left
 * free look on a portrait phone. Head swept-witness consumed the envelope to admit it;
 * this test pins both halves of that fact.
 *
 * Read-only towards the certificate: buildLaw/railWitness are imported to assert today's
 * state; nothing in law.json, census.json or the runtime is touched.
 */
import { describe, expect, it } from 'vitest';
import { contract as georgeContract } from '../rooms/st-george/contract';
import { clampLook, type LookOffset } from '../src/camera/look';
import { CAMERA_VFOV_DEG } from '../src/camera/portrait-frame';
import { restingAt, sampleLimits, samplePose } from '../src/camera/rail';
import type { Rail, Vec3 } from '../src/world/registry';
import { buildLaw, type Face, type Vec3 as LawVec3, railWitness } from '../tools/st-george/law.mjs';
import {
  bearingSpreadDeg,
  CAMERA_HALF_VFOV_DEG,
  envelopeCoversDeg,
  envelopeEyes,
  eyeEnvelopeDeg,
  flareYawDeg,
  halfHorizontalFovDeg,
  poseEnvelopeDeg,
  SUPPORTED_VIEWPORT,
} from '../tools/st-george/optical-envelope.mjs';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** The owner's screenshot device class: a portrait phone at the deployed site. */
const PORTRAIT = 390 / 844;
/** The supported viewport floor and the limiting (widest) supported aspect. */
const FLOOR_ASPECT = SUPPORTED_VIEWPORT.minAspect;
const LIMITING_ASPECT = SUPPORTED_VIEWPORT.maxAspect;

const at = <T>(rows: readonly T[], index: number, what: string): T => {
  const row = rows[index];
  if (row === undefined) throw new Error(`fixture: missing ${what} at ${index}`);
  return row;
};

/** Direction angles in the rail's own convention (yaw atan2(dx, −dz), pitch up). */
const anglesDeg = (from: Vec3, to: Vec3): { yaw: number; pitch: number } => {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  return { yaw: Math.atan2(dx, -dz) * DEG, pitch: Math.atan2(dy, Math.hypot(dx, dz)) * DEG };
};

/**
 * The no-roll lookAt basis main.ts's look rotations compose onto, rebuilt independently:
 * forward from the rail's angle convention, right = cross(forward, worldUp) normalized,
 * up = cross(right, forward) — the same basis three.js's lookAt produces for a world-up
 * camera with no roll (the pitch rotation never tips the right axis out of horizontal).
 */
const cameraBasis = (axisYawDeg: number, axisPitchDeg: number) => {
  const yaw = axisYawDeg * RAD;
  const pitch = axisPitchDeg * RAD;
  const forward: Vec3 = [
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  ];
  const rightRaw: Vec3 = [-forward[2], 0, forward[0]];
  const rightLength = Math.hypot(rightRaw[0], rightRaw[1], rightRaw[2]);
  const right: Vec3 = [
    rightRaw[0] / rightLength,
    rightRaw[1] / rightLength,
    rightRaw[2] / rightLength,
  ];
  const up: Vec3 = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  return { forward, right, up };
};

interface ProjectedRay {
  label: string;
  direction: Vec3;
  yaw: number;
  pitch: number;
}

/** The four screen corners and four edge midpoints of the frustum, projected to world
 * angles — camera space (±tan h, ±tan V, −1) mapped through the basis. */
const projectRays = (
  axisYawDeg: number,
  axisPitchDeg: number,
  aspect: number,
): { rays: ProjectedRay[]; halfHFovDeg: number } => {
  const halfHFovDeg = Math.atan(Math.tan((CAMERA_VFOV_DEG / 2) * RAD) * aspect) * DEG;
  const tanH = Math.tan(halfHFovDeg * RAD);
  const tanV = Math.tan((CAMERA_VFOV_DEG / 2) * RAD);
  const { forward, right, up } = cameraBasis(axisYawDeg, axisPitchDeg);
  const rays: ProjectedRay[] = [];
  const offsets: ReadonlyArray<readonly [number, number, string]> = [
    [-1, -1, 'bottom-left'],
    [1, -1, 'bottom-right'],
    [-1, 1, 'top-left'],
    [1, 1, 'top-right'],
    [0, -1, 'mid-bottom'],
    [0, 1, 'mid-top'],
    [-1, 0, 'mid-left'],
    [1, 0, 'mid-right'],
  ];
  for (const [sx, sy, label] of offsets) {
    const direction: Vec3 = [
      sx * tanH * right[0] + sy * tanV * up[0] + forward[0],
      sx * tanH * right[1] + sy * tanV * up[1] + forward[1],
      sx * tanH * right[2] + sy * tanV * up[2] + forward[2],
    ];
    rays.push({ label, direction, ...anglesDeg([0, 0, 0], direction) });
  }
  return { rays, halfHFovDeg };
};

const fits = (
  ray: { yaw: number; pitch: number },
  env: { yawMin: number; yawMax: number; pitchMin: number; pitchMax: number },
): boolean =>
  ray.yaw >= env.yawMin - 1e-6 &&
  ray.yaw <= env.yawMax + 1e-6 &&
  ray.pitch >= env.pitchMin - 1e-6 &&
  ray.pitch <= env.pitchMax + 1e-6;

/** Independent frustum membership: the point's camera-space offsets against the frustum. */
const insideFrustum = (
  eye: Vec3,
  axisYawDeg: number,
  axisPitchDeg: number,
  aspect: number,
  point: Vec3,
): boolean => {
  const halfHFovDeg = Math.atan(Math.tan((CAMERA_VFOV_DEG / 2) * RAD) * aspect) * DEG;
  const { forward, right, up } = cameraBasis(axisYawDeg, axisPitchDeg);
  const dx = point[0] - eye[0];
  const dy = point[1] - eye[1];
  const dz = point[2] - eye[2];
  const length = Math.hypot(dx, dy, dz);
  const q: Vec3 = [dx / length, dy / length, dz / length];
  const along = q[0] * forward[0] + q[1] * forward[1] + q[2] * forward[2];
  if (!(along > 0)) return false;
  const lateral = (q[0] * right[0] + q[1] * right[1] + q[2] * right[2]) / along;
  const vertical = (q[0] * up[0] + q[1] * up[1] + q[2] * up[2]) / along;
  return (
    Math.abs(lateral) < Math.tan(halfHFovDeg * RAD) * 0.999 &&
    Math.abs(vertical) < Math.tan((CAMERA_VFOV_DEG / 2) * RAD) * 0.999
  );
};

/** The distance along a ray from an eye inside the room where it exits the room's bounds. */
const roomBoxExit = (eye: Vec3, direction: Vec3, bounds: { min: Vec3; max: Vec3 }): number => {
  let exit = Number.POSITIVE_INFINITY;
  for (let axis = 0; axis < 3; axis += 1) {
    const d = direction[axis];
    const origin = eye[axis];
    if (d === undefined || origin === undefined || Math.abs(d) < 1e-12) continue;
    const limit = d > 0 ? bounds.max[axis] : bounds.min[axis];
    if (limit === undefined) continue;
    const t = (limit - origin) / d;
    if (t > 0) exit = Math.min(exit, t);
  }
  if (!Number.isFinite(exit) || exit <= 0)
    throw new Error('fixture: the ray never exits the room bounds');
  return exit;
};

const rail: Rail = georgeContract.rail;
const envelopeEyesAll = envelopeEyes(rail);

/** The rendered camera axis of a real samplePose result, in degrees (the composeAim law). */
const renderedAxisDeg = (pose: ReturnType<typeof samplePose>) => {
  const base = anglesDeg(pose.position, pose.target);
  return { yaw: base.yaw + pose.look.yaw, pitch: base.pitch + pose.look.pitch };
};

/** The envelope eye at a stop: the sweep sample whose position IS the stop's. */
const envelopeEyeAt = (position: Vec3): ReturnType<typeof envelopeEyes>[number] => {
  const eye = envelopeEyesAll.find(
    (candidate) =>
      candidate.position[0] === position[0] &&
      candidate.position[1] === position[1] &&
      candidate.position[2] === position[2],
  );
  if (eye === undefined) throw new Error(`fixture: no envelope eye at ${String(position)}`);
  return eye;
};

/** One real reachable pose at a stop, rendered and projected against both envelopes. */
const checkStopPose = (stopIndex: number, look: LookOffset, aspect: number): void => {
  const stop = at(rail.stops, stopIndex, 'stop');
  const u = stopIndex / (rail.stops.length - 1);
  const resting = restingAt(u);
  const limits = sampleLimits(rail, resting);
  const clamped = clampLook(look, limits);
  const pose = samplePose(rail, { ...resting, look: clamped, lookTarget: clamped });
  const axis = renderedAxisDeg(pose);
  const eye = envelopeEyeAt(stop.position);
  const { rays } = projectRays(axis.yaw, axis.pitch, aspect);
  for (const ray of rays) {
    expect(
      fits(ray, eyeEnvelopeDeg(eye)),
      `${stop.id} look ${clamped.yaw}/${clamped.pitch} aspect ${aspect.toFixed(4)} ${ray.label}`,
    ).toBe(true);
    expect(
      fits(ray, poseEnvelopeDeg(axis.yaw, axis.pitch, aspect)),
      `${stop.id} pose envelope ${ray.label}`,
    ).toBe(true);
  }
};

describe('the supported viewport range carries the repo’s own basis', () => {
  it('bounds the aspect exactly as the pinned battery does', () => {
    expect(SUPPORTED_VIEWPORT.minAspect).toBe(320 / 568);
    expect(SUPPORTED_VIEWPORT.maxAspect).toBe(844 / 390);
    // Cross-wired to tests/portrait-frame.test.ts's pinned values (the same camera law).
    expect(halfHorizontalFovDeg(390 / 844)).toBeCloseTo(13.52533, 5);
    expect(halfHorizontalFovDeg(320 / 568)).toBeCloseTo(16.345211, 5);
    expect(CAMERA_HALF_VFOV_DEG).toBe(CAMERA_VFOV_DEG / 2);
  });
});

describe('the sweep eyes match the certificate’s own eye law', () => {
  it('sweeps 0.25 m chords with the stops first and last: 152 eyes', () => {
    expect(envelopeEyesAll).toHaveLength(152);
    expect(at(envelopeEyesAll, 0, 'eye').id).toBe('H0-H1#0');
    expect(at(envelopeEyesAll, 151, 'eye').id).toBe('H3-H4#26');
    for (const stop of rail.stops) {
      const eye = envelopeEyeAt(stop.position);
      expect(eye.isStop).toBe(true);
    }
    expect(at(envelopeEyesAll, 1, 'eye').halfStepM).toBe(0.125);
  });

  it('keeps every stop’s committed framing and row exact at its samples', () => {
    for (const stop of rail.stops) {
      const eye = envelopeEyeAt(stop.position);
      const target = stop.subject;
      if (target === null) throw new Error(`fixture: ${stop.id} lost its subject`);
      const expected = anglesDeg(stop.position, target);
      expect(eye.baseYawMin).toBeCloseTo(expected.yaw, 9);
      expect(eye.baseYawMax).toBeCloseTo(expected.yaw, 9);
      expect(eye.basePitchMin).toBeCloseTo(expected.pitch, 9);
      expect(eye.basePitchMax).toBeCloseTo(expected.pitch, 9);
      expect(eye.yawLimitDeg).toBe(stop.look.yaw);
      expect(eye.pitchUpDeg).toBe(stop.look.pitchUp);
      expect(eye.pitchDownDeg).toBe(stop.look.pitchDown);
    }
  });
});

describe('independently projected screen corners fit the helper', () => {
  it('at every stop, both side looks, both pitch extremes and all three supported aspects', () => {
    for (let stopIndex = 0; stopIndex < rail.stops.length; stopIndex += 1) {
      const stop = at(rail.stops, stopIndex, 'stop');
      for (const aspect of [PORTRAIT, FLOOR_ASPECT, LIMITING_ASPECT]) {
        checkStopPose(stopIndex, { yaw: -stop.look.yaw, pitch: 0 }, aspect);
        checkStopPose(stopIndex, { yaw: stop.look.yaw, pitch: 0 }, aspect);
        checkStopPose(stopIndex, { yaw: 0, pitch: stop.look.pitchUp }, aspect);
        checkStopPose(stopIndex, { yaw: 0, pitch: -stop.look.pitchDown }, aspect);
      }
    }
  });

  it('the H4 up-look corners sit exactly on the flare bound — tight, not a guessed extra angle', () => {
    const u = 1;
    const pose = samplePose(rail, restingAt(u));
    const axis = renderedAxisDeg(pose);
    const { rays, halfHFovDeg } = projectRays(axis.yaw, axis.pitch, LIMITING_ASPECT);
    const flare = flareYawDeg(axis.pitch, halfHFovDeg);
    for (const ray of rays) {
      if (ray.label === 'top-left' || ray.label === 'top-right') {
        expect(Math.abs(Math.abs(ray.yaw - axis.yaw) - flare)).toBeLessThan(1e-6);
      }
      if (ray.label === 'mid-top') {
        expect(ray.pitch).toBeCloseTo(axis.pitch + CAMERA_HALF_VFOV_DEG, 9);
      }
    }
  });

  it('at an interpolated eye between stops, corners fit the pose envelope and the sweep eye’s spread covers real room points', () => {
    const u = 0.375; // mid H1–H2
    const resting = restingAt(u);
    const limits = sampleLimits(rail, resting);
    const look = clampLook({ yaw: -limits.yaw, pitch: limits.pitchUp / 2 }, limits);
    const pose = samplePose(rail, { ...resting, look, lookTarget: look });
    const axis = renderedAxisDeg(pose);
    for (const aspect of [PORTRAIT, LIMITING_ASPECT]) {
      const { rays } = projectRays(axis.yaw, axis.pitch, aspect);
      for (const ray of rays) {
        expect(
          fits(ray, poseEnvelopeDeg(axis.yaw, axis.pitch, aspect)),
          `${aspect.toFixed(4)} ${ray.label}`,
        ).toBe(true);
      }
      // The between-sample consumption path: the nearest sweep eye (the true eye sits
      // inside its half-step interval) must cover the corner ray's exit point through
      // the room's own bounds — envelope + per-point bearing spread.
      let nearest = at(envelopeEyesAll, 0, 'eye');
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (const candidate of envelopeEyesAll) {
        const distance = Math.hypot(
          candidate.position[0] - pose.position[0],
          candidate.position[1] - pose.position[1],
          candidate.position[2] - pose.position[2],
        );
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = candidate;
        }
      }
      expect(nearestDistance).toBeLessThanOrEqual(nearest.halfStepM + 1e-9);
      const spreadProbe = bearingSpreadDeg(nearest, nearest.halfStepM, [
        pose.position[0] + 10,
        pose.position[1],
        pose.position[2],
      ]);
      expect(spreadProbe.yaw).toBeGreaterThan(0);
      for (const ray of rays) {
        const exit = roomBoxExit(pose.position, ray.direction, georgeContract.bounds);
        const point: Vec3 = [
          pose.position[0] + ray.direction[0] * exit,
          pose.position[1] + ray.direction[1] * exit,
          pose.position[2] + ray.direction[2] * exit,
        ];
        expect(envelopeCoversDeg(nearest, point), `${aspect.toFixed(4)} ${ray.label}`).toBe(true);
      }
    }
  });

  it('keeps today’s admitted cone inside every eye envelope (no admission may shrink)', () => {
    for (const eye of envelopeEyesAll) {
      const env = eyeEnvelopeDeg(eye);
      // The certificate's cone at this eye: the base aim ± the yaw row, the pitch band
      // base ∓ the pitch rows (all base aims here are level and on the axis).
      expect(env.yawMin).toBeLessThanOrEqual(eye.baseYawMin - eye.yawLimitDeg + 1e-9);
      expect(env.yawMax).toBeGreaterThanOrEqual(eye.baseYawMax + eye.yawLimitDeg - 1e-9);
      expect(env.pitchMin).toBeLessThanOrEqual(eye.basePitchMin - eye.pitchDownDeg + 1e-9);
      expect(env.pitchMax).toBeGreaterThanOrEqual(eye.basePitchMax + eye.pitchUpDeg - 1e-9);
    }
  });
});

describe('the named previously-omitted face clipped into a legal picture', () => {
  // The bay-2 north wall shaft's axis-facing strip: x ≈ 101.13–101.43, z ≈ 7.417,
  // normal +z (facing the axis). The old certificate needed a stop eye ≥ 10.62 m west of
  // the face (dz 7.4375 lateral · cot 35°) — the sweep starts at x 93.5, so no eye
  // qualified and the whole face was bake-only. The envelope admits it from H0.
  const FACE_ID = 'column--1-2-1-shaft/side-1';
  const H0_LOOK: LookOffset = { yaw: -35, pitch: 0 };
  const centreOf = (face: Face): LawVec3 => {
    const sum: LawVec3 = [0, 0, 0];
    for (const vertex of face.vertices) {
      sum[0] += vertex[0];
      sum[1] += vertex[1];
      sum[2] += vertex[2];
    }
    const n = face.vertices.length;
    return [sum[0] / n, sum[1] / n, sum[2] / n];
  };

  it('now exports with a swept-eye witness (the head swept-witness admission)', () => {
    const law = buildLaw();
    const shafts = law.classes.find((group) => group.id === 'column-shafts');
    if (shafts === undefined) throw new Error('fixture: the column-shafts class is missing');
    const instance = shafts.instances.find((row) => row.id === 'column--1-2-1-shaft');
    if (instance === undefined) throw new Error('fixture: the named shaft instance is missing');
    const face = instance.faces.find((row) => row.id === FACE_ID);
    if (face === undefined) throw new Error('fixture: the named face is missing');
    expect(face.visibility).toBe('exported');
    expect(face.witness).not.toBeNull();
    expect(envelopeEyesAll.some((eye) => eye.id === face.witness?.stop)).toBe(true);
    expect(railWitness(face)).not.toBeNull();
  });

  it('front-faces H0 and sits inside H0’s left-look portrait picture (independent projection)', () => {
    const law = buildLaw();
    const shafts = law.classes.find((group) => group.id === 'column-shafts');
    const instance = shafts?.instances.find((row) => row.id === 'column--1-2-1-shaft');
    const face = instance?.faces.find((row) => row.id === FACE_ID);
    if (face === undefined) throw new Error('fixture: the named face is missing');
    const stop = at(rail.stops, 0, 'H0');
    const centre = centreOf(face);
    const toEye: Vec3 = [
      stop.position[0] - centre[0],
      stop.position[1] - centre[1],
      stop.position[2] - centre[2],
    ];
    expect(
      face.normal[0] * toEye[0] + face.normal[1] * toEye[1] + face.normal[2] * toEye[2],
    ).toBeGreaterThan(0);

    const u = 0;
    const resting = restingAt(u);
    const limits = sampleLimits(rail, resting);
    const look = clampLook(H0_LOOK, limits);
    const pose = samplePose(rail, { ...resting, look, lookTarget: look });
    const axis = renderedAxisDeg(pose);
    // Dense edge samples of the face, independently projected into the portrait frustum.
    const samples: LawVec3[] = [centre];
    for (let i = 0; i < face.vertices.length; i += 1) {
      const a = at(face.vertices, i, 'vertex');
      const b = at(face.vertices, (i + 1) % face.vertices.length, 'vertex');
      samples.push(a);
      for (let k = 1; k < 16; k += 1) {
        const t = k / 16;
        samples.push([
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
        ]);
      }
    }
    const inside = samples.filter((point) =>
      insideFrustum(pose.position, axis.yaw, axis.pitch, PORTRAIT, point),
    );
    expect(
      inside.length,
      'edge samples of the named face inside the H0 left-look portrait frustum',
    ).toBeGreaterThan(0);

    // The same fact in the envelope's terms: the H0 sweep eye covers the face centre.
    const eye = envelopeEyeAt(stop.position);
    expect(envelopeCoversDeg(eye, centre)).toBe(true);
    // And the witness pose the next head will record: H0, left free look, portrait phone.
    const env = eyeEnvelopeDeg(eye);
    const bearing = anglesDeg(stop.position, centre);
    expect(bearing.yaw).toBeGreaterThanOrEqual(env.yawMin);
    expect(bearing.yaw).toBeLessThanOrEqual(env.yawMax);
    expect(bearing.pitch).toBeGreaterThanOrEqual(env.pitchMin);
    expect(bearing.pitch).toBeLessThanOrEqual(env.pitchMax);
  });
});
