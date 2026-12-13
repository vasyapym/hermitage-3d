/*
 * Type declarations for tools/st-george/optical-envelope.mjs.
 * Head picture-envelope (round 1, 2026-12-13): the build-side optical envelope the export
 * certificate's next head consumes. Direct pure-library import with allowJs disabled —
 * the same pattern as tools/st-george/law.d.mts.
 */

export type Vec3 = readonly [number, number, number];

export interface LookRow {
  yaw: number;
  pitchUp: number;
  pitchDown: number;
}

export interface EnvelopeRail {
  stops: ReadonlyArray<{
    id: string;
    position: Vec3;
    subject: Vec3 | null;
    look: LookRow;
  }>;
}

/** One sweep eye of the envelope: geometry, base-aim hull, limit rows, eye-interval half width. */
export interface EnvelopeEye {
  id: string;
  position: Vec3;
  tangent: Vec3;
  halfStepM: number;
  isStop: boolean;
  baseYawMin: number;
  baseYawMax: number;
  basePitchMin: number;
  basePitchMax: number;
  yawLimitDeg: number;
  pitchUpDeg: number;
  pitchDownDeg: number;
}

/** An angular rectangle (deg, the rail's own yaw/pitch conventions, yaw unwrapped). */
export interface Envelope {
  yawMin: number;
  yawMax: number;
  pitchMin: number;
  pitchMax: number;
}

export interface Bearing {
  yaw: number;
  pitch: number;
}

export interface Spread {
  yaw: number;
  pitch: number;
}

export declare const CAMERA_HALF_VFOV_DEG: number;
export declare const SUPPORTED_VIEWPORT: {
  readonly minAspect: number;
  readonly maxAspect: number;
  readonly sources: string;
};
export declare const SWEEP_STEP_M: number;

export declare function halfHorizontalFovDeg(aspect: number): number;
export declare function flareYawDeg(axisPitchDeg: number, halfHFovDeg: number): number;
export declare function frustumPitchExtentDeg(
  axisPitchDeg: number,
  halfHFovDeg: number,
): { pitchMin: number; pitchMax: number };
export declare function bearingDegFrom(eye: Vec3, point: Vec3): Bearing;
export declare function envelopeEyes(rail: EnvelopeRail, stepM?: number): EnvelopeEye[];
export declare function eyeEnvelopeDeg(eye: EnvelopeEye): Envelope;
export declare function poseEnvelopeDeg(
  axisYawDeg: number,
  axisPitchDeg: number,
  aspect: number,
): Envelope;
export declare function bearingSpreadDeg(eye: EnvelopeEye, halfStepM: number, point: Vec3): Spread;
export declare function pointCoveredDeg(env: Envelope, bearing: Bearing, spread?: Spread): boolean;
export declare function envelopeCoversDeg(eye: EnvelopeEye, point: Vec3): boolean;
