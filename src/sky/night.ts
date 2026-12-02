// src/sky/night.ts — the authored night laws + constants (the sq-night-law lane;
// round-1/DECISION-1.md's design §2/§3). Pure, node-tested (the fill.ts precedent);
// the constants ARE the re-tune surface (the step-8 sitting's ladder).
// Every gate is a pure function of the SUN's elevation h and is EXACTLY 0 at h ≥ 0
// (smootherstep clamps: S(x ≤ 0) = 0) — the law is inert above the horizon by construction.
import type { Rgb3 } from '../content/sky-time';
import { smootherstep } from './easing';
import type { LunarPosition } from './lunar';
import { moonBrightness } from './lunar';
import type { SolarPosition } from './solar';

/** wDusk = S(−h/6): 0 at h ≥ 0, 1 at h ≤ −6 (civil twilight's end). */
export const DUSK_RAMP_DEG = 6;
/** The moon's light fades in across nautical twilight (the sky falls ≈2.5× per degree there). */
export const MOON_TWILIGHT_START_DEG = -6;
export const MOON_TWILIGHT_END_DEG = -12;
/** altGain = S(hMoon/10) — the sun's own 3·S(h/10) shape. */
export const MOON_ALT_RAMP_DEG = 10;
/** Scene-linear, full moon at culmination — the nocturne key, not photometry (ladder 0.8/1.2/1.6). */
export const MOON_IRRADIANCE_FULL = 1.2;
/** Cool moonlight (Purkinje), amber low — the mirror of lowSunMix. */
export const MOON_COLOR: Rgb3 = [0.8, 0.86, 1.0];
export const MOON_LOW_COLOR: Rgb3 = [1.0, 0.72, 0.46];
export const MOON_LOW_MIX_DEG = 12;
/** The Moon casts from 8°, full at 16°. */
export const MOON_SHADOW_FLOOR_DEG = 8;
export const MOON_SHADOW_FULL_DEG = 16;
/** The disc saturates to AgX white — the frame's brightest pixels, as the real Moon;
 * dim and amber at the horizon. */
export const MOON_DISC_RADIANCE = 6.0;
export const MOON_DISC_COLOR: Rgb3 = [1.0, 0.97, 0.9];
export const MOON_EXTINCTION_FLOOR = 0.25;
export const MOON_EXTINCTION_RAMP_DEG = 15;
/** ≈1.5° half-width glow, phase-scaled — what carries a 6-px disc at 720p. */
export const MOON_HALO_GAIN = 0.03;
export const MOON_HALO_POW = 2000;
/** The moonlit dome lift at full moon (zenith 0.010 → 0.030: blue-grey, not navy). */
export const MOON_SKY_RGB: Rgb3 = [0.006, 0.01, 0.02];
/** wp-night: moonlit horizon band, dome lookup only, never the fill.
 * Scene-linear luma ladder 0.07 / 0.10 / 0.14; adopted RGB has Y ≈ 0.095. */
export const MOON_HORIZON_RGB: Rgb3 = [0.088, 0.096, 0.112];
export const MOON_HORIZON_POW = 2;
export const MOON_EARTHSHINE = 0.015;
/** The lift's authored chroma (the sq-night-tune v2 ruling R1): luma-normalised to a hair
 * (Y ≈ 0.996), b/r 1.06 — the ONE sanctioned blue stays the moon's. The B2 ladder:
 * grey [1,1,1] / [0.97,1,1.03] / [0.92,0.98,1.10]. */
export const NIGHT_FILL_TINT: Rgb3 = [0.92, 0.98, 1.1];
/** The ground side's share of the sky-side lift (the v2 ruling R2): the up-facing planes take
 * the full lift, a vertical wall 0.75, a soffit 0.5; the warm bounce input is never √-lifted. */
export const MESOPIC_GROUND_SHARE = 0.5;
/** The mesopic lift: L′ = A·√Y (per LUMA) — the sq-night-tune re-tune ladder 2.0/3.0/4.0,
 * picked by the B1 battery against the wall band (sRGB 40–48); the authored 2.0/2.5/3.0
 * lifted the night fill ×15–23. */
export const MESOPIC_A = 3.0;
/** The stars' laws (the tail — cut first if the reservation or the t0 frame breaks). */
export const STAR_PEAK = 0.6;
export const STAR_SIGMA_PX = 1.0;
export const STAR_GATE_BASE_DEG = 3;
export const STAR_GATE_PER_MAG_DEG = 1.6;
export const STAR_GATE_RAMP_DEG = 4;

/** The dusk weight: exactly 0 at h ≥ 0, 1 at h ≤ −6. */
export function duskWeight(hSunDeg: number): number {
  return smootherstep(-hSunDeg / DUSK_RAMP_DEG);
}

/** The moon-light's twilight weight: exactly 0 at h ≥ −6, 1 at h ≤ −12. The design's literal
 * law wMoonTw = S((−h − 6)/6): the numerator starts at civil twilight's end (START = −6). */
export function moonTwilightWeight(hSunDeg: number): number {
  return smootherstep((-hSunDeg + MOON_TWILIGHT_START_DEG) / -MOON_TWILIGHT_START_DEG);
}

/** The moon's altitude gain: the sun's own S(h/10) shape. */
export function moonAltitudeGain(hMoonDeg: number): number {
  return smootherstep(hMoonDeg / MOON_ALT_RAMP_DEG);
}

/** The moon's colour: amber at the horizon, cool high (the lowSunMix mirror). */
export function moonColor(hMoonDeg: number): Rgb3 {
  const k = smootherstep(hMoonDeg / MOON_LOW_MIX_DEG);
  return [
    MOON_LOW_COLOR[0] + (MOON_COLOR[0] - MOON_LOW_COLOR[0]) * k,
    MOON_LOW_COLOR[1] + (MOON_COLOR[1] - MOON_LOW_COLOR[1]) * k,
    MOON_LOW_COLOR[2] + (MOON_COLOR[2] - MOON_LOW_COLOR[2]) * k,
  ];
}

/** The moon light's scalar irradiance: MOON_IRRADIANCE_FULL · wMoonLight(hSun) — the sun's
 * slot intensity stands in only where the sun itself is exactly 0 (the invariant below). */
export function moonLightIntensity(
  hSunDeg: number,
  hMoonDeg: number,
  phaseAngleDeg: number,
): number {
  return (
    MOON_IRRADIANCE_FULL *
    moonTwilightWeight(hSunDeg) *
    moonAltitudeGain(hMoonDeg) *
    moonBrightness(phaseAngleDeg)
  );
}

/** The moon's shadow strength: S((hM − 8)/8) · min(1, 4·wMoonTw(hSun)) — casts from 8°,
 * full at 16°; the twilight gate keeps it exactly 0 while the sun could still be the light. */
export function moonShadowIntensity(hSunDeg: number, hMoonDeg: number): number {
  const gate = smootherstep(
    (hMoonDeg - MOON_SHADOW_FLOOR_DEG) / (MOON_SHADOW_FULL_DEG - MOON_SHADOW_FLOOR_DEG),
  );
  return gate * Math.min(1, 4 * moonTwilightWeight(hSunDeg));
}

/** The mesopic lift per LUMA: lift = A·√Y·NIGHT_FILL_TINT — Y-exact for a grey input (the
 * tint's Y ≈ 1), the chroma AUTHORED, never input-derived: the v1 per-channel √ was
 * blue-tilting every add (the measured Neptune mechanism — the dim channels lift relatively
 * harder, the warm input's add came out teal). */
export function mesopicLift(rgb: Rgb3): Rgb3 {
  const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const root = MESOPIC_A * Math.sqrt(Math.max(0, y));
  return [root * NIGHT_FILL_TINT[0], root * NIGHT_FILL_TINT[1], root * NIGHT_FILL_TINT[2]];
}

/** The ADDED night light: wDusk·max(0, lift − rgb) per channel; exactly [0,0,0] at wDusk 0. */
export function nightFillAdd(rgb: Rgb3, wDusk: number): Rgb3 {
  const lifted = mesopicLift(rgb);
  return [
    wDusk * Math.max(0, lifted[0] - rgb[0]),
    wDusk * Math.max(0, lifted[1] - rgb[1]),
    wDusk * Math.max(0, lifted[2] - rgb[2]),
  ];
}

/** The star gate: S((−hSun − 3 − 1.6·V)/4) — every star exactly 0 at hSun ≥ 0. */
export function starWeight(vMag: number, hSunDeg: number): number {
  return smootherstep(
    (-hSunDeg - STAR_GATE_BASE_DEG - STAR_GATE_PER_MAG_DEG * vMag) / STAR_GATE_RAMP_DEG,
  );
}

export type NightWeights = Readonly<{
  wDusk: number;
  wMoonLight: number; // twilight·altitude·phase ∈ [0,1]
  moonShadow: number;
  moonLightRgb: Rgb3;
  moonDiscRgb: Rgb3; // DISC_RADIANCE·colour(hM)·extinction(hM)·horizonClip(hM)·wDusk
  moonCosR: number;
  moonHalo: number; // HALO_GAIN·phaseB·wDusk
  moonSky: number; // = wMoonLight
}>;

/** The assembled night weights for one instant — pure in the two positions. */
export function nightWeights(solar: SolarPosition, lunar: LunarPosition): NightWeights {
  const h = solar.elevationDeg;
  const hM = lunar.elevationDeg;
  const wDusk = duskWeight(h);
  const wMoonTw = moonTwilightWeight(h);
  const altGain = moonAltitudeGain(hM);
  const phaseB = moonBrightness(lunar.phaseAngleDeg);
  const wMoonLight = wMoonTw * altGain * phaseB;
  const extinction =
    MOON_EXTINCTION_FLOOR +
    (1 - MOON_EXTINCTION_FLOOR) * smootherstep(hM / MOON_EXTINCTION_RAMP_DEG);
  const horizonClip = smootherstep((hM + 1) / 2);
  // The review's FIX 4: the disc WARMS at low altitude — MOON_LOW_COLOR→MOON_DISC_COLOR over
  // the same 12° ramp the light's colour law uses, BEFORE the radiance/extinction/horizonClip
  // multipliers (extinction dims without warming; the design's «dim and amber at the horizon»).
  // The LIGHT's colour law (moonColor) is unchanged.
  const discMix = smootherstep(hM / MOON_LOW_MIX_DEG);
  const discCol: Rgb3 = [
    MOON_LOW_COLOR[0] + (MOON_DISC_COLOR[0] - MOON_LOW_COLOR[0]) * discMix,
    MOON_LOW_COLOR[1] + (MOON_DISC_COLOR[1] - MOON_LOW_COLOR[1]) * discMix,
    MOON_LOW_COLOR[2] + (MOON_DISC_COLOR[2] - MOON_LOW_COLOR[2]) * discMix,
  ];
  const lightCol = moonColor(hM);
  return {
    wDusk,
    wMoonLight,
    moonShadow: moonShadowIntensity(h, hM),
    moonLightRgb: [
      MOON_IRRADIANCE_FULL * wMoonLight * lightCol[0],
      MOON_IRRADIANCE_FULL * wMoonLight * lightCol[1],
      MOON_IRRADIANCE_FULL * wMoonLight * lightCol[2],
    ],
    moonDiscRgb: [
      MOON_DISC_RADIANCE * discCol[0] * extinction * horizonClip * wDusk,
      MOON_DISC_RADIANCE * discCol[1] * extinction * horizonClip * wDusk,
      MOON_DISC_RADIANCE * discCol[2] * extinction * horizonClip * wDusk,
    ],
    moonCosR: Math.cos(lunar.angularRadiusDeg * (Math.PI / 180)),
    moonHalo: MOON_HALO_GAIN * phaseB * wDusk,
    moonSky: wMoonLight,
  };
}
