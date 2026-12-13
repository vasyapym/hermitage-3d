// tools/st-george/optical-envelope.mjs
/**
 * The build-side optical envelope — head picture-envelope (round 1, 2026-12-13).
 *
 * What it computes: for every gaze the visitor camera can legally hold in St George's Hall
 * (a sweep eye on the rail plus its free-look allowance), the angular bounds — yaw and pitch,
 * the rail's own angle conventions — of the PICTURE: the union of camera frusta over the
 * reachable looks and the supported viewport range. The export certificate's yaw-35°
 * forward-cone test (law.mjs `edgeInLook`) admits a stop eye only when a face stands
 * ≈10.62 m east of it (dz·cot 35° for the 7.4375 m lateral wall columns), so bays 0–2 of
 * both walls are entirely `bake-only` although they sit inside legal pictures. The next
 * head (swept-witness) feeds these bounds into `railWitness`; this module touches nothing
 * in law.json, census.json or the runtime.
 *
 * The visitor camera it derives from (read from the code, not guessed):
 * - Projection: `PerspectiveCamera(CAMERA_VFOV_DEG, aspect, 0.5, 2000)` (src/main.ts:613);
 *   the vertical FOV law's one source is CAMERA_VFOV_DEG = 55 (src/camera/portrait-frame.ts:17),
 *   so the vertical half-FOV is 27.5° at every aspect and the horizontal half-FOV is
 *   atan(tan 27.5° · aspect) with aspect = innerWidth / innerHeight (src/main.ts:3075).
 * - Pose: rail.ts `samplePose` → `camera.lookAt(target)`, then the user look composes ON
 *   TOP of the default gaze: `rotateOnWorldAxis(UP, −look.yaw)` then
 *   `rotateOnAxis(right, +look.pitch)` (src/main.ts applyRailPose). `composeAim`
 *   (src/camera/rail.ts) is the same composition in aim-angle space: rendered yaw =
 *   base yaw + look.yaw (degrees), rendered pitch = base pitch + look.pitch (degrees).
 *   No roll: the camera's right axis stays horizontal in the yaw composition.
 * - Reachability: `clampLook` (src/camera/look.ts) clamps look.yaw to ±lim.yaw and
 *   look.pitch to [−lim.pitchDown, +lim.pitchUp]. At a stop the rows are the stop's own
 *   (sampleLimits' fence); between stops they blend monotonically between the two
 *   endpoint rows, so per-eye conservative limits are the componentwise max of the
 *   segment's two endpoint rows. DEC-008's ±35° free look IS the rows' yaw field.
 *
 * The supported viewport range and its sources (the repo's own laws, no invented bound):
 * - minAspect 320/568 — the declared 320-CSS-px floor («the same at the 320 floor and at
 *   844 landscape», docs/design-mobile-tier.md §4.2) and the narrowest frame of §13's
 *   battery («Exercise 320×568, 360×744, 744×360, 844×390 and the 767/768 width
 *   boundary»); halfHorizontalFovDeg(320/568) is pinned in tests/portrait-frame.test.ts.
 * - maxAspect 844/390 — the battery's widest frame (landscape phone), also the widest
 *   aspect pinned in tests/portrait-frame.test.ts's aspect table; the desktop e2e
 *   viewport 1280/720 (tests/e2e/mobile-tier.spec.ts) is narrower.
 * Residual, declared: a desktop window wider than 844/390 (e.g. 21:9) sees more than this
 * envelope admits; widening the range is one constant here plus a re-baseline DEC.
 *
 * The envelope algebra (exact where exactness is cheap, conservative elsewhere):
 * - Pitch: a frustum ray with camera-local offsets (dx, dy) renders at world pitch
 *   atan2(sin p + dy·cos p, hypot(dx, cos p − dy·sin p)) off a camera axis pitched at p.
 *   Per edge row (dy = ±tan V) the extent is exact: when the row's numerator sits on the
 *   horizon side of zero the extreme is the row's own vertical edge — the familiar
 *   p ± V identity (exact at axis pitch 0 and pinned to 1e-9 by the regression's mid-top
 *   ray) — and when it sits beyond, the row's CORNER sags past the vertical edge (larger
 *   horizontal radius, same-sign numerator), which the branch below computes exactly.
 *   The frustum's pitch extent is the union of the two rows' extents.
 * - Yaw: the same ray renders at world yaw offset atan2(dx, cos p − dy·sin p) off the
 *   axis yaw. Maximising over the frustum (|dx| ≤ tan h, |dy| ≤ tan V, h the horizontal
 *   half-FOV at the widest supported aspect) gives the flare
 *   atan2(tan h, cos p − tan V·|sin p|) — reached exactly by the corner rays on the
 *   row nearer the horizon, so the bound is tight, not a guessed extra angle. Past
 *   90° − V the frustum's edge passes the horizon pole and the flare widens to 180°
 *   (never reached on this rail: the largest reachable axis pitch is H4's 59.88°).
 * - Per eye the envelope is the union rectangle over the reachable axis looks: yaw in
 *   [base − yawLim − flare, base + yawLim + flare], pitch the union of the two axis-pitch
 *   ends' exact extents.
 *
 * Between samples: the certificate sweeps 0.25 m eyes (the record's own sweep law). The
 * actual rail path is the straight chord — all five stops share y and z (pinned by
 * tests/st-george-wiring.test.ts P3), so the centripetal Catmull-Rom path IS the segment —
 * and the base aim holds the committed framings' hull (here constant: every subject is
 * level with the eyes). The envelope covers the eye interval between samples three ways:
 * segment-wide limit rows (the componentwise max), the base aim's hull across the
 * segment's endpoint aims, and a per-point bearing spread (`bearingSpreadDeg`) covering
 * the eye's ±half-step displacement.
 *
 * Reachability scope (declared): a sweep eye with its free-look allowance — DEC-008's ±35°
 * composed onto the committed framing, the same reachability the certificate's eyes carry.
 * A departure anchor's ABSORBED look (rail.ts B10) can stack a further allowance onto the
 * base aim while walking; those transient compositions sit outside this envelope's
 * declared set and are left to the next head to rule on.
 */

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

/** The vertical half-FOV: CAMERA_VFOV_DEG / 2 — src/camera/portrait-frame.ts:17 is the law's
 * one source; src/main.ts:613 reads it into the visitor camera. */
export const CAMERA_HALF_VFOV_DEG = 55 / 2;

/**
 * The supported viewport range — the repo's own exercised and pinned frame set (the
 * sources are quoted in the header; nothing here is invented). Aspects are w / h of the
 * CSS viewport, exactly what src/main.ts:3075 feeds the camera.
 */
export const SUPPORTED_VIEWPORT = {
  minAspect: 320 / 568,
  maxAspect: 844 / 390,
  sources:
    'docs/design-mobile-tier.md §4.2 (the 320 floor) and §13 (the 320×568 … 844×390 battery); ' +
    'tests/portrait-frame.test.ts (the pinned aspect table); tests/e2e/mobile-tier.spec.ts ' +
    '(the 1280/720 desktop e2e viewport)',
};

/** The certificate's own sweep density (law.mjs RAIL_SWEEP_STEP_M, not exported there). */
export const SWEEP_STEP_M = 0.25;

const assertFinitePositive = (value, name) => {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(
      `optical-envelope: ${name} must be finite and positive, got ${String(value)}`,
    );
  }
};

/** The horizontal half-FOV at a supported aspect (deg) — portrait-frame.ts's own rule. */
export const halfHorizontalFovDeg = (aspect) => {
  assertFinitePositive(aspect, 'aspect');
  return Math.atan(Math.tan(CAMERA_HALF_VFOV_DEG * RAD) * aspect) * DEG;
};

/**
 * The exact world-pitch extent (deg) of one frustum edge row (dy fixed): the ray renders
 * at atan2(num, hypot(dx, denom)) with num = sin p + dy·cos p and denom = cos p − dy·sin p.
 * num on the horizon side of zero → the extreme is the row's own vertical edge (dx = 0;
 * past the pole the extent saturates at ±90); num beyond it → the row's corner sags past
 * the edge and the extreme is at |dx| = tan h.
 */
const rowPitchExtentDeg = (axisPitchDeg, dy, tanH) => {
  const p = axisPitchDeg * RAD;
  const num = Math.sin(p) + dy * Math.cos(p);
  const denom = Math.cos(p) - dy * Math.sin(p);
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

/**
 * The exact world-pitch extent (deg) of the whole frustum of a camera pitched at
 * `axisPitchDeg` with horizontal half-FOV `halfHFovDeg` — the union of the two edge rows'
 * extents (top: dy = +tan V, bottom: dy = −tan V).
 */
export const frustumPitchExtentDeg = (axisPitchDeg, halfHFovDeg) => {
  const tanV = Math.tan(CAMERA_HALF_VFOV_DEG * RAD);
  const tanH = Math.tan(halfHFovDeg * RAD);
  const top = rowPitchExtentDeg(axisPitchDeg, tanV, tanH);
  const bottom = rowPitchExtentDeg(axisPitchDeg, -tanV, tanH);
  return { pitchMin: Math.min(top.min, bottom.min), pitchMax: Math.max(top.max, bottom.max) };
};

/**
 * The yaw flare (deg): the largest world-yaw offset any frustum ray of a camera pitched at
 * `axisPitchDeg` can carry, at the horizontal half-FOV `halfHFovDeg`. Exact maximum of
 * atan2(dx, cos p − dy·sin p) over |dx| ≤ tan h, |dy| ≤ tan V; 180° once the frustum's
 * edge passes the horizon pole (cos p ≤ tan V·|sin p|).
 */
export const flareYawDeg = (axisPitchDeg, halfHFovDeg) => {
  const p = axisPitchDeg * RAD;
  const tanV = Math.tan(CAMERA_HALF_VFOV_DEG * RAD);
  const denominator = Math.cos(p) - tanV * Math.abs(Math.sin(p));
  if (denominator <= 0) return 180;
  return Math.atan2(Math.tan(halfHFovDeg * RAD), denominator) * DEG;
};

const wrapArcDeg = (d) => {
  const r = d % 360;
  if (r > 180) return r - 360;
  if (r <= -180) return r + 360;
  return r;
};

/** Direction angles in the rail's own convention (rail.ts yawPitch, degrees). */
export const bearingDegFrom = (eye, point) => {
  const dx = point[0] - eye[0];
  const dy = point[1] - eye[1];
  const dz = point[2] - eye[2];
  return {
    yaw: Math.atan2(dx, -dz) * DEG,
    pitch: Math.atan2(dy, Math.hypot(dx, dz)) * DEG,
  };
};

/** The committed gaze target of stop `index` — rail.ts committedTarget's rule verbatim. */
const committedTargetOf = (rail, index) => {
  const stop = rail.stops[index];
  if (stop === undefined) throw new RangeError(`optical-envelope: rail has no stop ${index}`);
  if (stop.subject !== null) return stop.subject;
  const n = rail.stops.length;
  const p = stop.position;
  if (n < 2) return [p[0], p[1], p[2] - 1];
  const neighbour = rail.stops[index === n - 1 ? index - 1 : index + 1];
  if (neighbour === undefined)
    throw new RangeError(`optical-envelope: rail has no stop next to ${index}`);
  return neighbour.position;
};

/**
 * The envelope's sweep eyes: the certificate's own eye law (straight chords at
 * `stepM`, stops first and last of their segments, ids `A-B#i`) carrying, per eye:
 * - `position` and the unit `tangent` toward increasing parameter;
 * - `baseYawMin/Max`, `basePitchMin/Max` — the base aim's hull across the segment's
 *   endpoint aims (degenerate at the stop samples, where the aim is that stop's own);
 * - `yawLimitDeg`, `pitchUpDeg`, `pitchDownDeg` — the limit rows in force (the stop's own
 *   row at its samples; the componentwise max of the two endpoint rows between them,
 *   which covers every monotone blend);
 * - `halfStepM` — the eye interval half-width the between-sample spread covers.
 */
export function envelopeEyes(rail, stepM = SWEEP_STEP_M) {
  assertFinitePositive(stepM, 'stepM');
  const stops = rail.stops;
  if (stops.length === 0) throw new RangeError('optical-envelope: rail has no stops');
  const eyes = [];
  for (let s = 0; s + 1 < stops.length; s += 1) {
    const a = stops[s];
    const b = stops[s + 1];
    if (a === undefined || b === undefined) throw new RangeError('optical-envelope: missing stop');
    const span = [
      b.position[0] - a.position[0],
      b.position[1] - a.position[1],
      b.position[2] - a.position[2],
    ];
    const length = Math.hypot(span[0], span[1], span[2]);
    if (!(length > 0)) {
      throw new RangeError(`optical-envelope: segment ${a.id}-${b.id} is degenerate`);
    }
    const tangent = [span[0] / length, span[1] / length, span[2] / length];
    const aimA = bearingDegFrom(a.position, committedTargetOf(rail, s));
    const aimB = bearingDegFrom(b.position, committedTargetOf(rail, s + 1));
    const yawDelta = wrapArcDeg(aimB.yaw - aimA.yaw);
    const baseYawMin = Math.min(aimA.yaw, aimA.yaw + yawDelta);
    const baseYawMax = Math.max(aimA.yaw, aimA.yaw + yawDelta);
    const basePitchMin = Math.min(aimA.pitch, aimB.pitch);
    const basePitchMax = Math.max(aimA.pitch, aimB.pitch);
    const yawLimit = Math.max(a.look.yaw, b.look.yaw);
    const pitchUp = Math.max(a.look.pitchUp, b.look.pitchUp);
    const pitchDown = Math.max(a.look.pitchDown, b.look.pitchDown);
    const count = Math.ceil(length / stepM);
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const atStopA = i === 0;
      const atStopB = i === count;
      eyes.push({
        id: `${a.id}-${b.id}#${i}`,
        position: [
          a.position[0] + span[0] * t,
          a.position[1] + span[1] * t,
          a.position[2] + span[2] * t,
        ],
        tangent,
        halfStepM: stepM / 2,
        isStop: atStopA || atStopB,
        baseYawMin: atStopA ? aimA.yaw : atStopB ? aimB.yaw : baseYawMin,
        baseYawMax: atStopA ? aimA.yaw : atStopB ? aimB.yaw : baseYawMax,
        basePitchMin: atStopA ? aimA.pitch : atStopB ? aimB.pitch : basePitchMin,
        basePitchMax: atStopA ? aimA.pitch : atStopB ? aimB.pitch : basePitchMax,
        yawLimitDeg: atStopA ? a.look.yaw : atStopB ? b.look.yaw : yawLimit,
        pitchUpDeg: atStopA ? a.look.pitchUp : atStopB ? b.look.pitchUp : pitchUp,
        pitchDownDeg: atStopA ? a.look.pitchDown : atStopB ? b.look.pitchDown : pitchDown,
      });
    }
  }
  return eyes;
}

/**
 * The per-eye union envelope (deg): every reachable camera axis at this eye (the base
 * aim's hull ± the limit rows), every supported aspect, every frustum ray.
 */
export function eyeEnvelopeDeg(eye) {
  const hMax = halfHorizontalFovDeg(SUPPORTED_VIEWPORT.maxAspect);
  const yawHalf = Math.max(
    flareYawDeg(eye.basePitchMin - eye.pitchDownDeg, hMax),
    flareYawDeg(eye.basePitchMax + eye.pitchUpDeg, hMax),
  );
  const axisYawMin = eye.baseYawMin - eye.yawLimitDeg;
  const axisYawMax = eye.baseYawMax + eye.yawLimitDeg;
  // The exact frustum pitch extent at both reachable axis-pitch ends — the extent is
  // monotone in the axis pitch (raising the camera raises every ray), so the union over
  // the range is the union of the two ends.
  const low = frustumPitchExtentDeg(eye.basePitchMin - eye.pitchDownDeg, hMax);
  const high = frustumPitchExtentDeg(eye.basePitchMax + eye.pitchUpDeg, hMax);
  return {
    yawMin: axisYawMin - yawHalf,
    yawMax: axisYawMax + yawHalf,
    pitchMin: low.pitchMin,
    pitchMax: high.pitchMax,
  };
}

/**
 * The tight per-pose envelope (deg): ONE rendered camera axis at ONE aspect. The pitch
 * extent is the exact p ± V identity; the yaw extent is the axis ± the exact flare at
 * this aspect. This is the bound the regression's independent corner projections check.
 */
export function poseEnvelopeDeg(axisYawDeg, axisPitchDeg, aspect) {
  const halfHFovDeg = halfHorizontalFovDeg(aspect);
  const yawHalf = flareYawDeg(axisPitchDeg, halfHFovDeg);
  const pitch = frustumPitchExtentDeg(axisPitchDeg, halfHFovDeg);
  return {
    yawMin: axisYawDeg - yawHalf,
    yawMax: axisYawDeg + yawHalf,
    pitchMin: pitch.pitchMin,
    pitchMax: pitch.pitchMax,
  };
}

/**
 * The per-point bearing spread (deg) for the eye's ±`halfStepM` displacement along its
 * sweep tangent: the largest angular shift of the point's bearing over the eye interval.
 * Exact at the interval's ends — the bearing is monotone along a straight sweep unless
 * the eye interval straddles the point's perpendicular foot, and the two guards below
 * return the full spread for exactly those cases (horizontal straddle → yaw; the pitch
 * extremum foot of a sloping sweep, or a 3D straddle → pitch). This rail's tangent is
 * horizontal (all stops share y — wiring P3), so the horizontal guard is the live one.
 */
export function bearingSpreadDeg(eye, halfStepM, point) {
  const centre = bearingDegFrom(eye.position, point);
  if (!(halfStepM > 0)) return { yaw: 0, pitch: 0 };
  const t = eye.tangent;
  const rx = point[0] - eye.position[0];
  const ry = point[1] - eye.position[1];
  const rz = point[2] - eye.position[2];
  const horizontal = Math.hypot(t[0], t[2]);
  if (!(horizontal > 0)) return { yaw: 180, pitch: 90 };
  // The perpendicular horizontal distance from the point to the sweep line.
  const perp = Math.abs(rx * (t[2] / horizontal) - rz * (t[0] / horizontal));
  if (perp <= halfStepM) return { yaw: 180, pitch: 90 };
  if (t[1] !== 0) {
    // A sloping sweep's pitch extremum foot: s* = (t₁|P−E|² − ry·proj)/(t₁·proj − ry)
    // for eye(s) = E + s·t (derived in the head report); inside the interval → full pitch.
    const proj = rx * t[0] + ry * t[1] + rz * t[2];
    const distanceSq = rx * rx + ry * ry + rz * rz;
    const denominator = t[1] * proj - ry;
    if (denominator !== 0) {
      const foot = (t[1] * distanceSq - ry * proj) / denominator;
      if (Math.abs(foot) <= halfStepM) return { yaw: 180, pitch: 90 };
    }
  }
  const lo = bearingDegFrom(
    [
      eye.position[0] - t[0] * halfStepM,
      eye.position[1] - t[1] * halfStepM,
      eye.position[2] - t[2] * halfStepM,
    ],
    point,
  );
  const hi = bearingDegFrom(
    [
      eye.position[0] + t[0] * halfStepM,
      eye.position[1] + t[1] * halfStepM,
      eye.position[2] + t[2] * halfStepM,
    ],
    point,
  );
  return {
    yaw: Math.max(
      Math.abs(wrapArcDeg(lo.yaw - centre.yaw)),
      Math.abs(wrapArcDeg(hi.yaw - centre.yaw)),
    ),
    pitch: Math.max(Math.abs(lo.pitch - centre.pitch), Math.abs(hi.pitch - centre.pitch)),
  };
}

/**
 * Whether one bearing (optionally spread by `spread`, the between-sample eye margin) sits
 * inside an envelope. The yaw test is wrap-aware: the bearing is normalised into the
 * envelope's unwrapped frame and its circular distance to the interval must fit the spread.
 */
export function pointCoveredDeg(env, bearing, spread = { yaw: 0, pitch: 0 }) {
  const span = env.yawMax - env.yawMin;
  let yawDist;
  if (span >= 360) {
    yawDist = 0;
  } else {
    const offset = (((bearing.yaw - env.yawMin) % 360) + 360) % 360;
    const y = env.yawMin + offset;
    yawDist = y <= env.yawMax ? 0 : Math.min(y - env.yawMax, env.yawMin + 360 - y);
  }
  const pitchLow = bearing.pitch - spread.pitch;
  const pitchHigh = bearing.pitch + spread.pitch;
  return yawDist <= spread.yaw && pitchHigh >= env.pitchMin && pitchLow <= env.pitchMax;
}

/** The one-call consumption surface for the certificate: is `point` inside the legal
 * picture of sweep eye `eye` (its envelope, expanded by the eye interval's bearing spread)? */
export function envelopeCoversDeg(eye, point) {
  return pointCoveredDeg(
    eyeEnvelopeDeg(eye),
    bearingDegFrom(eye.position, point),
    bearingSpreadDeg(eye, eye.halfStepM, point),
  );
}
