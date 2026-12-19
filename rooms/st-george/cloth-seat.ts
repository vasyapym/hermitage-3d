// rooms/st-george/cloth-seat.ts
/**
 * Seat upholstery drawing (roles 16–18 only): a softly padded back with one fine inset
 * galloon in the chair thread family, a constructed cushion front (held upper piping over
 * a convex lip rolling to burgundy, softly compressed at its ends), and a calm cushion
 * top that continues the front turn and no gold. Coordinates are the measured metric
 * `sgCloth` (u across +z; v down the front faces, front-to-back across the cushion top).
 * The back face is exposed only above the cushion (v <= 1.25 of 1.35 m): the galloon sits
 * 0.06 m inside that true opening and tucks under the cushion, with no bottom run.
 */
import { CLOTH_ROLES } from './cloth-address';
import { clothPatch, glslFloat } from './cloth-glsl';

// Chair thread family (D8a): linear body/crest and velvet seam gain shared by the back
// galloon and the cushion piping; cloth has no metal response.
const THREAD_BODY = [0.6, 0.395, 0.14] as const;
const THREAD_CREST = [0.75, 0.54, 0.235] as const;
const SEAM_GAIN = 0.48;

const back = clothPatch(CLOTH_ROLES.seatBackFront);
const front = clothPatch(CLOTH_ROLES.seatCushionFront);
const top = clothPatch(CLOTH_ROLES.seatCushionTop);

// Exposed back opening (D8/D8a): full face width between the gilt stiles, from the crest
// line (v = 0) down to the cushion top y = 11.25 (v = 1.25); the lower 0.10 m is hidden.
const BACK_EXPOSED_V = back.max[1]! - top.min[1]!;

// Back pad turn (D8a): 0.81 at the exposed boundary easing to original red over 0.085 m
// on the sides (top 0.095 m, seat 0.075 m so the upper corners are a little more held),
// with a broad, separable 1.05 centre gain that settles almost to a single red.
const PAD_TURN_GAIN = 0.81;
const PAD_CENTRE_GAIN = 1.05;
const PAD_TURN_SIDE = 0.085;
const PAD_TURN_TOP = 0.095;
const PAD_TURN_SEAT = 0.075;
const PAD_DOME_U = [0.08, 0.38, 0.62, 0.92] as const;
const PAD_DOME_V = [0.1, 0.46, 0.84, 1.2] as const;

// Inset galloon (D8a): a single rounded-rectangle pen line 0.06 m inside the exposed
// opening on the left, right and top; its bottom is taken 0.06 m past the cushion line so
// both lower corner arcs (from v = 1.26) stay hidden under the cushion and the two side
// runs terminate tucked at v = 1.25 rather than forming a second crossbar behind the piping.
const GALLOON_INSET = 0.06;
const GALLOON_CORNER_RADIUS = 0.05;
const GALLOON_HALF_WIDTH = 0.0055; // 0.011 m body
const GALLOON_CX = back.width / 2;
const GALLOON_CY = GALLOON_INSET + BACK_EXPOSED_V / 2;
const GALLOON_HX = back.width / 2 - GALLOON_INSET;
const GALLOON_HY = BACK_EXPOSED_V / 2;

// Cushion front (D8b/D8c): 0.94 at the upper turn, held piping centred 0.021 m below the
// top (0.012 m body), soft recovery to full red 1.09 by 0.050 m, then a quicker turn over
// the final 0.028 m to 0.72 burgundy at the real bottom. The full lip diminishes over the
// outer 0.065 m at either end.
const FRONT_UPPER_GAIN = 0.94;
const FRONT_LIP_GAIN = 1.09;
const FRONT_BOTTOM_GAIN = 0.72;
const FRONT_RECOVERY_END = 0.05;
const FRONT_LOWER_START = 0.072;
const PIPING_CENTRE = 0.021;
const PIPING_HALF_WIDTH = 0.006; // 0.012 m body

// Shared end compression (D8b/D8c): the front lip and the cushion top both dim softly over
// the outer 0.065 m toward the ends/arms, so their shared edge carries one continuous gain.
const END_SPREAD = 0.065;
const END_DROP = 0.13;

// Cushion top (D8b): continues the front turn at the shared edge gain (0.94), recovers
// gently to a slightly fuller 1.04 centre, then compresses to 0.84 where it meets the back.
// No gold on the top and no mapped seam.
const TOP_FRONT_GAIN = FRONT_UPPER_GAIN;
const TOP_CENTRE_GAIN = 1.04;
const TOP_BACK_GAIN = 0.84;
const TOP_RISE_END = 0.28;
const TOP_BACK_START = 0.38;

/** Measured seat extents, the exposed opening and the chair drawing controls. */
export const SEAT_LAYOUT = {
  back: {
    width: back.width,
    height: back.height,
    exposedBottomV: BACK_EXPOSED_V,
    hiddenBottom: back.height - BACK_EXPOSED_V,
    turnGain: PAD_TURN_GAIN,
    centreGain: PAD_CENTRE_GAIN,
    turn: { side: PAD_TURN_SIDE, top: PAD_TURN_TOP, seat: PAD_TURN_SEAT },
    galloon: {
      inset: GALLOON_INSET,
      cornerRadius: GALLOON_CORNER_RADIUS,
      halfWidth: GALLOON_HALF_WIDTH,
      bodyWidth: 2 * GALLOON_HALF_WIDTH,
      centre: { u: GALLOON_CX, v: GALLOON_CY },
      half: { u: GALLOON_HX, v: GALLOON_HY },
      topV: GALLOON_CY - GALLOON_HY,
      bottomV: GALLOON_CY + GALLOON_HY,
      sideU: { low: GALLOON_CX - GALLOON_HX, high: GALLOON_CX + GALLOON_HX },
      arcStartV: GALLOON_CY + GALLOON_HY - GALLOON_CORNER_RADIUS,
    },
    thread: { body: THREAD_BODY, crest: THREAD_CREST, seamGain: SEAM_GAIN },
  },
  cushionFront: {
    width: front.width,
    height: front.height,
    upperGain: FRONT_UPPER_GAIN,
    lipGain: FRONT_LIP_GAIN,
    bottomGain: FRONT_BOTTOM_GAIN,
    recoveryEnd: FRONT_RECOVERY_END,
    lowerTurnStart: FRONT_LOWER_START,
    lowerTurnLength: front.height - FRONT_LOWER_START,
    piping: {
      centre: PIPING_CENTRE,
      halfWidth: PIPING_HALF_WIDTH,
      bodyWidth: 2 * PIPING_HALF_WIDTH,
      topV: PIPING_CENTRE - PIPING_HALF_WIDTH,
      bottomV: PIPING_CENTRE + PIPING_HALF_WIDTH,
    },
  },
  cushionTop: {
    width: top.width,
    depth: top.height,
    frontGain: TOP_FRONT_GAIN,
    centreGain: TOP_CENTRE_GAIN,
    backGain: TOP_BACK_GAIN,
    riseEnd: TOP_RISE_END,
    backStart: TOP_BACK_START,
  },
  endCompression: { spread: END_SPREAD, drop: END_DROP },
} as const;

const vec3 = (rgb: readonly [number, number, number]): string =>
  `vec3( ${rgb.map(glslFloat).join(', ')} )`;

/** Complete seat drawing GLSL block (appended after the shared coverage/cord helpers). */
export const CLOTH_SEAT_GLSL = `
float sgSeatEnds( float u, float width ) {
  return ( 1.0 - smoothstep( 0.0, ${glslFloat(END_SPREAD)}, u ) )
    + ( 1.0 - smoothstep( 0.0, ${glslFloat(END_SPREAD)}, width - u ) );
}
vec3 sgSeatCord( vec3 albedo, float d, float w, float px ) {
  vec3 cord = sgClothCordMasks( d, w, px );
  return sgClothApplyCord( albedo, cord, ${vec3(THREAD_BODY)}, ${vec3(THREAD_CREST)}, ${glslFloat(SEAM_GAIN)} );
}
vec3 sgClothSeatFront( vec3 albedo, vec2 uv, vec2 dx, vec2 dy ) {
  vec2 px = abs( dx ) + abs( dy );
  float gain = mix( ${glslFloat(FRONT_UPPER_GAIN)}, ${glslFloat(FRONT_LIP_GAIN)}, smoothstep( 0.0, ${glslFloat(FRONT_RECOVERY_END)}, uv.y ) );
  gain = mix( gain, ${glslFloat(FRONT_BOTTOM_GAIN)}, smoothstep( ${glslFloat(FRONT_LOWER_START)}, ${glslFloat(front.height)}, uv.y ) );
  float ends = 1.0 - ${glslFloat(END_DROP)} * sgSeatEnds( uv.x, ${glslFloat(front.width)} );
  return sgSeatCord( albedo * ( gain * ends ), uv.y - ${glslFloat(PIPING_CENTRE)}, ${glslFloat(PIPING_HALF_WIDTH)}, px.y );
}
vec3 sgClothSeatTop( vec3 albedo, vec2 uv ) {
  float gain = mix( ${glslFloat(TOP_FRONT_GAIN)}, ${glslFloat(TOP_CENTRE_GAIN)}, smoothstep( 0.0, ${glslFloat(TOP_RISE_END)}, uv.y ) );
  gain = mix( gain, ${glslFloat(TOP_BACK_GAIN)}, smoothstep( ${glslFloat(TOP_BACK_START)}, ${glslFloat(top.height)}, uv.y ) );
  float ends = 1.0 - ${glslFloat(END_DROP)} * sgSeatEnds( uv.x, ${glslFloat(top.width)} );
  return albedo * ( gain * ends );
}
vec3 sgClothSeatBack( vec3 albedo, vec2 uv, vec2 dx, vec2 dy ) {
  float recoverH = smoothstep( 0.0, ${glslFloat(PAD_TURN_SIDE)}, uv.x )
    * smoothstep( 0.0, ${glslFloat(PAD_TURN_SIDE)}, ${glslFloat(back.width)} - uv.x );
  float recoverV = smoothstep( 0.0, ${glslFloat(PAD_TURN_TOP)}, uv.y )
    * smoothstep( 0.0, ${glslFloat(PAD_TURN_SEAT)}, ${glslFloat(BACK_EXPOSED_V)} - uv.y );
  float domeX = smoothstep( ${glslFloat(PAD_DOME_U[0])}, ${glslFloat(PAD_DOME_U[1])}, uv.x )
    * ( 1.0 - smoothstep( ${glslFloat(PAD_DOME_U[2])}, ${glslFloat(PAD_DOME_U[3])}, uv.x ) );
  float domeY = smoothstep( ${glslFloat(PAD_DOME_V[0])}, ${glslFloat(PAD_DOME_V[1])}, uv.y )
    * ( 1.0 - smoothstep( ${glslFloat(PAD_DOME_V[2])}, ${glslFloat(PAD_DOME_V[3])}, uv.y ) );
  vec3 cloth = albedo * ( ${glslFloat(PAD_TURN_GAIN)} + ${glslFloat(1 - PAD_TURN_GAIN)} * recoverH * recoverV + ${glslFloat(PAD_CENTRE_GAIN - 1)} * domeX * domeY );
  vec2 p = vec2( uv.x - ${glslFloat(GALLOON_CX)}, uv.y - ${glslFloat(GALLOON_CY)} );
  float qx = abs( p.x ) - ${glslFloat(GALLOON_HX)} + ${glslFloat(GALLOON_CORNER_RADIUS)};
  float qy = abs( p.y ) - ${glslFloat(GALLOON_HY)} + ${glslFloat(GALLOON_CORNER_RADIUS)};
  float mx = max( qx, 0.0 );
  float my = max( qy, 0.0 );
  float d = length( vec2( mx, my ) ) + min( max( qx, qy ), 0.0 ) - ${glslFloat(GALLOON_CORNER_RADIUS)};
  vec2 g;
  float gl = length( vec2( mx, my ) );
  if ( gl > 1e-6 ) g = vec2( sign( p.x ) * mx, sign( p.y ) * my ) / gl;
  else if ( qx > qy ) g = vec2( sign( p.x ), 0.0 );
  else g = vec2( 0.0, sign( p.y ) );
  float pxD = abs( dot( g, dx ) ) + abs( dot( g, dy ) );
  return sgSeatCord( cloth, d, ${glslFloat(GALLOON_HALF_WIDTH)}, pxD );
}
`;
