/**
 * R12 — the ground-snow slot (design-ground-snow.md §§1–4); DEC-037 re-centres the lane.
 *
 * ONE onBeforeCompile + customProgramCacheKey on the ground MeshLambertMaterial:
 * an ALBEDO term only (Lambert has no roughness/metalness). No draws, no triangles,
 * no textures, no lights — every edge is an analytic smoothstep of world position.
 * The §4.3 `#ifdef GROUND_SNOW` fallback is NOT implemented: the direct path only.
 *
 * At uSnow = 0 the fragment's snow mix is exactly diffuseColor.rgb in IEEE, so
 * out-of-season frames are analytically unchanged. No early-out branch, by design.
 *
 * Brief 19 §B.2: the paving slot composes INSIDE this hook — one hook, one material, the slot
 * list Ground/paving-slot@1 (the paving call runs before the snow mix; at uSnow=1 the snow mix
 * fully replaces the paved base, so every committed winter golden's field pixels are unchanged
 * by construction; the June golden re-baselines via the DEC-paving request).
 *
 * sq-arch-day B3 (the Q7/Q8 picks + the deltas' shared-noise path): ONE shared hash
 * value-noise `gsNoise` (emitted before the paving function, which samples it for the june
 * macro octave) drives three uniform-paired terms — the winter drift octaves (5.5 m @ 0.8 +
 * 1.2 m @ 0.2, floor uDriftMin 0.5, gated OFF-lane per the review's P1 ordering, inside the
 * uSnow mix), the june macro octave (6 m @ ±6 %, the whole ground's albedo) and the day lane
 * law (the delta × 0.5, the edge feather 0.35 m).
 * Every day term blends by uDay (E(h)) and is the IDENTITY at uDay = 0 — x·1.0 is bit-exact —
 * and the paving slot's distance fade blends the same way, so the night/dusk/white-night
 * ground is bit-exact today's. Extends DEC-035/041/043.
 *
 * sq-fix-improve R3 (the snow drift lighting — creative's DEC-056 proposal): the paving slot's
 * snow normal tilt splices AFTER #include <normal_fragment_begin> — the snow mode's one
 * physical lever under a frontal low sun (±≈3° from the shared gsNoise gradient, gated by the
 * existing uSnow). At uSnow = 0 the tilt term is exactly vec3(0.0): the asphalt seasons keep
 * the committed normal. No new uniform, no draw.
 */
import type { Material } from 'three';
import {
  COLUMN_GROUND_BEARING,
  COLUMN_PLINTH,
  COLUMN_THROW,
  COLUMN_X,
  COLUMN_Z,
} from '../world/column';
import {
  GROUND_DRIFT_MIN,
  GROUND_DRIFT_OCTAVES,
  GROUND_LANE,
  GROUND_LANE_LINE,
  GROUND_MACRO_OCTAVE,
  GROUND_SNOW_FRESH_LINEAR,
  GROUND_SNOW_TRAMPLED_LINEAR,
  GROUND_TRAMPLE_BASE,
  LANE_DAY_CONTRAST,
  LANE_DAY_FEATHER_M,
} from '../world/ground-snow';
import { PAVING_SLOT, pavingGlsl, pavingNormalGlsl } from './ground-paving';

export type GroundSnowUniforms = Readonly<{
  uSnow: { value: number };
  /** sq-arch-day B3: E(h), the §8 day weight — the day-class blend factor, 0 at night. */
  uDay: { value: number };
  /** The ground bearing's one shared night drive (the ground-bearing head): the same
   * wNight the column's throw rides, written once per epoch; exactly 0 by day. */
  uNight: { value: number };
  uDriftMin: { value: number };
  uOctaveA: { value: readonly [number, number] };
  uOctaveB: { value: readonly [number, number] };
  uMacro: { value: readonly [number, number] };
}>;

/** The uniforms the host writes per epoch (uSnow + uDay + uNight) and the static octave pairs. */
export const GROUND_SNOW_UNIFORMS: GroundSnowUniforms = {
  uSnow: { value: 0 },
  uDay: { value: 0 },
  uNight: { value: 0 },
  uDriftMin: { value: GROUND_DRIFT_MIN },
  uOctaveA: { value: [GROUND_DRIFT_OCTAVES.a.scaleM, GROUND_DRIFT_OCTAVES.a.amp] },
  uOctaveB: { value: [GROUND_DRIFT_OCTAVES.b.scaleM, GROUND_DRIFT_OCTAVES.b.amp] },
  uMacro: { value: [GROUND_MACRO_OCTAVE.scaleM, GROUND_MACRO_OCTAVE.amp] },
};

// The winter-square round bumped the snow slot to @2 (the emitted body changed —
// the re-declared lane/tone/base constants are interpolated into the fragment).
// sq-arch-day B3 bumps to @3: the drift + macro + day-lane body and the noise uniforms.
// @4: the drift gates OFF-lane (the review's P1 ordering — it cannot refill the lane).
// sq-fix-improve R3 bumps to @5: the paving slot's snow normal tilt splices after
// #include <normal_fragment_begin> (the snow mode's one physical lever under a frontal sun).
// The review fix bumps to @6: the tilt's calibration (the gradient divides by
// SNOW_TILT_GRAD_BOUND) and the uSnow = 0 exact-identity select — the emitted body changed.
// The ground-bearing head bumps to @7: the bearing chunk splices after the snow body (the
// cool contact shade + the one-sided reflected warmth, uNight-gated) — the emitted body
// changed again.
const GROUND_SNOW_CACHE_KEY = 'Ground/snow-slot@7';

const glslFloat = (x: number): string => (Number.isInteger(x) ? `${x}.0` : `${x}`);

/** Splice discipline: a missing anchor is a build error, never a silent no-op. */
function spliceChunk(source: string, anchor: string, replacement: string): string {
  if (!source.includes(anchor)) {
    throw new Error(`[ground-snow] anchor missing from shader: ${anchor}`);
  }
  return source.replace(anchor, replacement);
}

const FRESH_GLSL = GROUND_SNOW_FRESH_LINEAR.map(glslFloat).join(', ');
const TRAMPLED_GLSL = GROUND_SNOW_TRAMPLED_LINEAR.map(glslFloat).join(', ');
const BASE_GLSL = glslFloat(GROUND_TRAMPLE_BASE);
const NEAR_X = glslFloat(GROUND_LANE_LINE.nearX);
const NEAR_Z = glslFloat(GROUND_LANE_LINE.nearZ);
const FAR_X = glslFloat(GROUND_LANE_LINE.farX);
const FAR_Z = glslFloat(GROUND_LANE_LINE.farZ);
const CORE = glslFloat(GROUND_LANE.coreHalfM);
const EDGE = glslFloat(GROUND_LANE.edgeHalfM);
const FEATHER = glslFloat(LANE_DAY_FEATHER_M);
const CONTRAST = glslFloat(LANE_DAY_CONTRAST);

/**
 * The ONE shared hash value-noise (sq-arch-day B3): the drift octaves and the june macro
 * octave both sample it. Emitted before the paving function so `pavingAlbedo` can call it
 * for the macro octave — one function, one material, no second noise implementation.
 * Hash inputs wrap mod 1024 (period 123 m) for mobile float precision (the paving law's own
 * wrap). Exported so the unit test can pin the GLSL/TS agreement against the same constants.
 */
export const GROUND_NOISE_GLSL_FN = 'gsNoise';
export const GROUND_NOISE_GLSL = `float ${GROUND_NOISE_GLSL_FN}Hash(vec2 p){p=mod(p,1024.0);
return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ${GROUND_NOISE_GLSL_FN}(vec2 p){vec2 i=floor(p);vec2 u=fract(p);u=u*u*(3.0-2.0*u);
return mix(mix(${GROUND_NOISE_GLSL_FN}Hash(i),${GROUND_NOISE_GLSL_FN}Hash(i+vec2(1.0,0.0)),u.x),
mix(${GROUND_NOISE_GLSL_FN}Hash(i+vec2(0.0,1.0)),${GROUND_NOISE_GLSL_FN}Hash(i+vec2(1.0,1.0)),u.x),u.y);}`;

/**
 * Exported so the unit test can pin GLSL/TS agreement against the same constants. The lane lines
 * mirror laneCentreX / laneValueDay operation for operation (vGroundXZ.y is world Z); every
 * B3 day term blends by uDay and is the identity (×1.0) at uDay = 0.
 */
export const GROUND_SNOW_FRAGMENT_BODY = `#include <color_fragment>
float groundDist = length( vViewPosition );
diffuseColor.rgb *= mix( 1.0, 1.0 + ( ${GROUND_NOISE_GLSL_FN}( vGroundXZ / uMacro.x ) - 0.5 ) * 2.0 * uMacro.y, uDay );
diffuseColor.rgb = pavingAlbedo( vGroundXZ, diffuseColor.rgb, groundDist );
{
float groundLaneZ = clamp( vGroundXZ.y, ${NEAR_Z}, ${FAR_Z} );
float groundLaneX = ${NEAR_X} + ( ${FAR_X} - ${NEAR_X} ) * ( ( groundLaneZ - ${NEAR_Z} ) / ( ${FAR_Z} - ${NEAR_Z} ) );
float groundLane = 1.0 - smoothstep( ${CORE}, ${EDGE} + ${FEATHER} * uDay, abs( vGroundXZ.x - groundLaneX ) );
float groundTrample = ${BASE_GLSL} + ( 1.0 - ${BASE_GLSL} ) * groundLane * ( 1.0 + ( ${CONTRAST} - 1.0 ) * uDay );
vec3 groundSnowRgb = mix( vec3( ${FRESH_GLSL} ), vec3( ${TRAMPLED_GLSL} ), groundTrample );
float groundDrift = uDriftMin + ( 1.0 - uDriftMin ) * ( uOctaveA.y * ${GROUND_NOISE_GLSL_FN}( vGroundXZ / uOctaveA.x ) + uOctaveB.y * ${GROUND_NOISE_GLSL_FN}( vGroundXZ / uOctaveB.x ) );
// The review's P1 ordering: the drift gates OFF-lane (mix by 1 − lane) so it cannot refill
// the cleared lane — the DEC-043 lane law rides its original inputs, before any drift.
groundSnowRgb *= mix( 1.0, mix( 1.0, groundDrift, 1.0 - groundLane ), uDay );
diffuseColor.rgb = mix( diffuseColor.rgb, groundSnowRgb, uSnow );
}`;

/**
 * The ground bearing (the ground-bearing head): the lit south stone's return to the night
 * ground, spliced AFTER the snow body — the resolved surface response (paving → snow, lane
 * and drift included) is in diffuseColor.rgb by then, so the warmth scales with it and
 * snow takes more than setts. Two uNight-gated terms, baked from src/world/column.ts
 * (COLUMN_GROUND_BEARING / COLUMN_PLINTH / COLUMN_THROW / COLUMN_X / COLUMN_Z — the law
 * owns the numbers; vGroundXZ is the world xz the slot's vertex stage already provides):
 * the cool contact shade (about a fifth of the ground light falls away at the contact — a
 * ×0.8 multiplier at the seam, recovering within 0.8 m of the true square footprint,
 * never a lift) and the faint, broad, ONE-SIDED reflected warmth (rising just beyond the
 * seam, feathering at the two corners, vanishing within 2.5 m of the south face). The
 * neighbourhood bypass bounds the cost; at uNight 0 the chunk is skipped entirely — the
 * day read is bit-exact (and the mix/adding zero paths are exact besides).
 */
const GB = COLUMN_GROUND_BEARING;
const GB_HALF = COLUMN_PLINTH.footprintM / 2;
const GB_TINT = COLUMN_THROW.incidentTint;
const GB_SMOOTHER =
  'float gbSstep(float t){t=clamp(t,0.0,1.0);return t*t*t*(t*(t*6.0-15.0)+10.0);}';
export const GROUND_BEARING_FRAGMENT_BODY = `{
if ( uNight > 0.0 ) {
vec2 gbAxis = vGroundXZ - vec2( ${glslFloat(COLUMN_X)}, ${glslFloat(COLUMN_Z)} );
if ( abs( gbAxis.x ) < ${glslFloat(GB_HALF + GB.cornerFeatherM)} && gbAxis.y > ${glslFloat(-(GB_HALF + GB.shadeRecoverM))} && gbAxis.y < ${glslFloat(GB_HALF + GB.warmthReachM)} ) {
float gbAbsX = abs( gbAxis.x );
vec2 gbRect = abs( gbAxis ) - vec2( ${glslFloat(GB_HALF)} );
float gbOut = length( max( gbRect, 0.0 ) );
float gbShade = 1.0 - ${glslFloat(GB.shadeDrop)} * ( 1.0 - gbSstep( gbOut / ${glslFloat(GB.shadeRecoverM)} ) );
float gbSouth = gbAxis.y - ${glslFloat(GB_HALF)};
float gbWarmth = gbSstep( gbSouth / ${glslFloat(GB.warmthRiseM)} )
* gbSstep( ( ${glslFloat(GB.warmthReachM)} - gbSouth ) / ${glslFloat(GB.warmthReachM - GB.warmthRiseM)} )
* ( 1.0 - gbSstep( ( gbAbsX - ${glslFloat(GB_HALF)} ) / ${glslFloat(GB.cornerFeatherM)} ) );
diffuseColor.rgb *= mix( 1.0, gbShade, uNight );
diffuseColor.rgb += uNight * ${glslFloat(GB.warmthGain)} * vec3( ${GB_TINT.map(glslFloat).join(', ')} ) * gbWarmth * diffuseColor.rgb;
}
}
}`;

const VERTEX_COMMON = `#include <common>
varying vec2 vGroundXZ;`;

// The ground mesh is not instanced, and three's `worldPosition` exists in the Lambert
// vertex shader only under USE_SHADOWMAP et al. — recompute from modelMatrix instead.
const VERTEX_WORLDPOS = `#include <worldpos_vertex>
vGroundXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;`;

const FRAGMENT_COMMON = `#include <common>
uniform float uSnow;
uniform float uDay;
uniform float uNight;
uniform float uDriftMin;
uniform vec2 uOctaveA;
uniform vec2 uOctaveB;
uniform vec2 uMacro;
varying vec2 vGroundXZ;
${GROUND_NOISE_GLSL}
${GB_SMOOTHER}`;

export function patchGroundSnowSlot(
  material: Material,
  uniforms: GroundSnowUniforms = GROUND_SNOW_UNIFORMS,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = uniforms.uSnow;
    shader.uniforms.uDay = uniforms.uDay;
    shader.uniforms.uNight = uniforms.uNight;
    shader.uniforms.uDriftMin = uniforms.uDriftMin;
    shader.uniforms.uOctaveA = uniforms.uOctaveA;
    shader.uniforms.uOctaveB = uniforms.uOctaveB;
    shader.uniforms.uMacro = uniforms.uMacro;
    shader.vertexShader = spliceChunk(shader.vertexShader, '#include <common>', VERTEX_COMMON);
    shader.vertexShader = spliceChunk(
      shader.vertexShader,
      '#include <worldpos_vertex>',
      VERTEX_WORLDPOS,
    );
    shader.fragmentShader = spliceChunk(
      shader.fragmentShader,
      '#include <common>',
      `${FRAGMENT_COMMON}\n${pavingGlsl()}`,
    );
    // The ground bearing rides the SAME hook, spliced after the snow body (the resolved
    // surface response is in diffuseColor.rgb by then) — one hook, one material, no draw.
    shader.fragmentShader = spliceChunk(
      shader.fragmentShader,
      '#include <color_fragment>',
      `${GROUND_SNOW_FRAGMENT_BODY}\n${GROUND_BEARING_FRAGMENT_BODY}`,
    );
    // sq-fix-improve R3: the snow normal tilt — after the include that defines `normal`, so
    // the Lambert lighting (lights_fragment_begin's geometryNormal) reads the tilted one.
    shader.fragmentShader = spliceChunk(
      shader.fragmentShader,
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>\n${pavingNormalGlsl()}`,
    );
  };
  material.customProgramCacheKey = (): string => `${GROUND_SNOW_CACHE_KEY}|${PAVING_SLOT}`;
}
