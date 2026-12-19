// rooms/st-george/cloth-valance.ts
/**
 * Embroidered valance drawing (role 8 only): eleven shallow scalloped swags aligned to the
 * throne axis and the two sewn opening cords, each carrying a three-leaf palmette fan on a
 * quiet crimson hem, with an optical transition to an intentional mean at distance.
 * Coordinates are the measured metric `sgCloth` (u = +z across, v downward from the top).
 */
import { CLOTH_ROLES } from './cloth-address';
import { FALL_LAYOUT } from './cloth-falls';
import { clothPatch, glslFloat } from './cloth-glsl';

// Layout (D7a): measured W, H from the patch table; A from the integrated fall cord axis.
const VALANCE_MARGIN = 0.06; // plain red margin to the outer terminal binding centre
const VALANCE_COUNT = 11;
const VALANCE_CENTRAL_COUNT = 9;

// Artistic swag / cord controls in metres. Body 0.017 m, seam gain 0.47, linear thread
// body/crest; the cord hangs low at the unit centre and meets the high points at the cells.
const CORD_BODY_WIDTH = 0.017;
const CORD_HALF_WIDTH = CORD_BODY_WIDTH / 2;
const CORD_LOW_V = 0.276;
const CORD_DROP = 0.112;
const CORD_HIGH_V = CORD_LOW_V - CORD_DROP;
const CORD_SEAM_GAIN = 0.47;
const THREAD_BODY = [0.69, 0.475, 0.175] as const;
const THREAD_CREST = [0.84, 0.635, 0.29] as const;

// Wrapped oval binding: 0.027 m wide x 0.034 m high, slightly fuller below the meeting.
const KNOT_HALF_WIDTH = 0.0135;
const KNOT_HALF_HEIGHT = 0.017;
const KNOT_SHIFT = 0.002;
const KNOT_SIMPLE_RADIUS = 0.01; // simplified round join at lower resolution

// Palmette construction (D7c1): common foot at v = 0.237; central lance reaches h = 0.182,
// side leaves sweep to p = 1 (h = 0.122, |x| ~ 0.106 m); small transverse foot gathering.
const FOOT_V = 0.237;
const FOOT_HALF_WIDTH = 0.023;
const FOOT_HALF_HEIGHT = 0.0095;
const CENTRE_NECK = 0.006;
const CENTRE_PEAK = 0.024;
const CENTRE_RISE_H = 0.095;
const CENTRE_TOP_H = 0.182;
const SIDE_NECK = 0.006;
const SIDE_PEAK = 0.021;
const SIDE_PEAK_P = 0.58;
const SIDE_TOP_H = 0.122;
const SIDE_C0 = 0.012;
const SIDE_C1 = 0.043;
const SIDE_C2 = 0.051;
const SIDE_MAX_HALF_SPAN = SIDE_C0 + SIDE_C1 + SIDE_C2; // 0.106 m, about P/4.2
// Simplified single upright mass at D7d1: centre-lance widths scaled horizontally so its
// area equals the union area of the three leaves (0.011972 / 0.005460 = 2.19256).
const MASS_SCALE = 2.19256;

// Quiet crimson hem (D7b/D7f): upper face stays original; lower half eases to 0.88 red.
const RED_START_V = 0.17;
const RED_DEPTH = 0.12;

// Optical transitions by samples per reference pitch P (D7d1; crest and knot detail complete
// by 18 samples); mean lobes by vertical band (D7d2; integrated gold thickness 0.047825 m per
// pitch equals the full-cell fan/cord/knot area 0.02122 m2).
const FULL_LEAF_R = [10.5, 14.0] as const;
const DETAIL_R = [14.0, 18.0] as const;
const DEVICES_R = [5.0, 10.0] as const;
const MEAN_FAN = [0.05, 0.17, 0.25] as const; // a, b, c of B(a,b,c,v)
const MEAN_FAN_GAIN = 0.28;
const MEAN_SWAG = [0.165, 0.255, 0.295] as const;
const MEAN_SWAG_GAIN = 0.305;

const valance = clothPatch(CLOTH_ROLES.valanceFrontFace);
const W = valance.width;
const H = valance.height;
const C = W / 2;
const A = FALL_LAYOUT.valanceAxisU.south;
const P = (C - A) / 4;
const L = A - P / 2;
const E = L - VALANCE_MARGIN;

/** Valance layout, derived extents and the integrated cord-axis correspondence. */
export const VALANCE_LAYOUT = {
  width: W,
  height: H,
  centre: C,
  count: VALANCE_COUNT,
  centralCount: VALANCE_CENTRAL_COUNT,
  margin: VALANCE_MARGIN,
  interiorPitch: P,
  closingPitch: E,
  runStart: L,
  runEnd: W - L,
  axisA: A,
  axisNorth: W - A,
  actualCordAxisU: FALL_LAYOUT.valanceAxisU,
  cordHalfWidth: CORD_HALF_WIDTH,
  cordHighV: CORD_HIGH_V,
  cordLowV: CORD_LOW_V,
  cordBottomV: CORD_LOW_V + CORD_HALF_WIDTH,
  fanTopV: FOOT_V - CENTRE_TOP_H,
  footV: FOOT_V,
  footBottomV: FOOT_V + FOOT_HALF_HEIGHT,
  fanHalfWidth: SIDE_MAX_HALF_SPAN,
  endFanHalfWidth: SIDE_MAX_HALF_SPAN * (E / P),
  knotHalfWidth: KNOT_HALF_WIDTH,
  knotTopV: CORD_HIGH_V + KNOT_SHIFT - KNOT_HALF_HEIGHT,
  knotBottomV: CORD_HIGH_V + KNOT_SHIFT + KNOT_HALF_HEIGHT,
} as const;

/** Complete valance drawing GLSL block (appended after the shared coverage/cord helpers). */
export const CLOTH_VALANCE_GLSL = `
float sgValB( float a, float b, float c, float x ) {
  return smoothstep( a, b, x ) * ( 1.0 - smoothstep( b, c, x ) );
}
float sgValSpan( float x, float L, float R, float px ) {
  float w = max( px, 1e-5 );
  float h = 0.5 * w;
  float hi = min( x + h, R );
  float lo = max( x - h, L );
  return clamp( ( hi - lo ) / w, 0.0, 1.0 );
}
vec2 sgValCentreW( float h ) {
  if ( h <= 0.0 || h >= ${glslFloat(CENTRE_TOP_H)} ) return vec2( 0.0 );
  if ( h <= ${glslFloat(CENTRE_RISE_H)} ) {
    float s = h / ${glslFloat(CENTRE_RISE_H)};
    float sm = s * s * ( 3.0 - 2.0 * s );
    return vec2( ${glslFloat(CENTRE_NECK)} + ${glslFloat(CENTRE_PEAK - CENTRE_NECK)} * sm, ${glslFloat(CENTRE_PEAK - CENTRE_NECK)} * 6.0 * s * ( 1.0 - s ) / ${glslFloat(CENTRE_RISE_H)} );
  }
  float b = ( h - ${glslFloat(CENTRE_RISE_H)} ) / ${glslFloat(CENTRE_TOP_H - CENTRE_RISE_H)};
  return vec2( ${glslFloat(CENTRE_PEAK)} * ( 1.0 - 1.5 * b * b + 0.5 * b * b * b ), ${glslFloat(CENTRE_PEAK)} * ( -3.0 * b + 1.5 * b * b ) / ${glslFloat(CENTRE_TOP_H - CENTRE_RISE_H)} );
}
vec2 sgValSideW( float h ) {
  if ( h < 0.0 || h >= ${glslFloat(SIDE_TOP_H)} ) return vec2( 0.0 );
  float p = h / ${glslFloat(SIDE_TOP_H)};
  if ( p <= ${glslFloat(SIDE_PEAK_P)} ) {
    float s = p / ${glslFloat(SIDE_PEAK_P)};
    float sm = s * s * ( 3.0 - 2.0 * s );
    return vec2( ${glslFloat(SIDE_NECK)} + ${glslFloat(SIDE_PEAK - SIDE_NECK)} * sm, ${glslFloat(SIDE_PEAK - SIDE_NECK)} * 6.0 * s * ( 1.0 - s ) / ${glslFloat(SIDE_PEAK_P * SIDE_TOP_H)} );
  }
  float b = ( p - ${glslFloat(SIDE_PEAK_P)} ) / ${glslFloat(1 - SIDE_PEAK_P)};
  return vec2( ${glslFloat(SIDE_PEAK)} * ( 1.0 - 1.5 * b * b + 0.5 * b * b * b ), ${glslFloat(SIDE_PEAK)} * ( -3.0 * b + 1.5 * b * b ) / ${glslFloat((1 - SIDE_PEAK_P) * SIDE_TOP_H)} );
}
float sgValSideC( float h ) {
  float p = h / ${glslFloat(SIDE_TOP_H)};
  return ${glslFloat(SIDE_C0)} + ${glslFloat(SIDE_C1)} * p + ${glslFloat(SIDE_C2)} * p * p;
}
float sgValLeafSym( float x, vec2 w, vec2 dxF, vec2 dyF ) {
  // Horizontal limits +-w(h); d/dv = -d/dh because h = 0.237 - v.
  float rv = -w.y;
  float lv = w.y;
  float pxR = abs( dxF.x - rv * dxF.y ) + abs( dyF.x - rv * dyF.y );
  float pxL = abs( dxF.x - lv * dxF.y ) + abs( dyF.x - lv * dyF.y );
  return sgValSpan( x, -w.x, w.x, 0.5 * ( pxR + pxL ) );
}
float sgValLeafSide( float ax, float c, float cv, vec2 w, vec2 dxA, vec2 dyA ) {
  float dcv = -cv;
  float dwv = -w.y;
  float pxL = abs( dxA.x - ( dcv - dwv ) * dxA.y ) + abs( dyA.x - ( dcv - dwv ) * dyA.y );
  float pxR = abs( dxA.x - ( dcv + dwv ) * dxA.y ) + abs( dyA.x - ( dcv + dwv ) * dyA.y );
  return sgValSpan( ax, c - w.x, c + w.x, 0.5 * ( pxL + pxR ) );
}
vec3 sgClothValance( vec3 albedo, vec2 uv, vec2 dx, vec2 dy ) {
  vec2 px = abs( dx ) + abs( dy );
  float r = ${glslFloat(P)} / max( max( px.x, px.y ), 1e-5 );
  float fullLeaf = smoothstep( ${glslFloat(FULL_LEAF_R[0])}, ${glslFloat(FULL_LEAF_R[1])}, r );
  float detailW = smoothstep( ${glslFloat(DETAIL_R[0])}, ${glslFloat(DETAIL_R[1])}, r );
  float deviceW = smoothstep( ${glslFloat(DEVICES_R[0])}, ${glslFloat(DEVICES_R[1])}, r );
  vec3 red = albedo * ( 1.0 - ${glslFloat(RED_DEPTH)} * smoothstep( ${glslFloat(RED_START_V)}, ${glslFloat(H)}, uv.y ) );
  float meanCov = clamp( ${glslFloat(MEAN_FAN_GAIN)} * sgValB( ${glslFloat(MEAN_FAN[0])}, ${glslFloat(MEAN_FAN[1])}, ${glslFloat(MEAN_FAN[2])}, uv.y ) + ${glslFloat(MEAN_SWAG_GAIN)} * sgValB( ${glslFloat(MEAN_SWAG[0])}, ${glslFloat(MEAN_SWAG[1])}, ${glslFloat(MEAN_SWAG[2])}, uv.y ), 0.0, 1.0 );
  vec3 meanCol = mix( red, vec3( ${THREAD_BODY.map(glslFloat).join(', ')} ), meanCov );
  if ( deviceW <= 0.0 ) return meanCol;
  float sideSign = uv.x < ${glslFloat(C)} ? 1.0 : -1.0;
  float um = sideSign > 0.0 ? uv.x : ${glslFloat(W)} - uv.x;
  vec2 dxL = vec2( sideSign * dx.x, dx.y );
  vec2 dyL = vec2( sideSign * dy.x, dy.y );
  bool inRun = um >= ${glslFloat(VALANCE_MARGIN)};
  float pitch = ${glslFloat(P)};
  float xloc = 0.0;
  if ( inRun ) {
    if ( um < ${glslFloat(L)} ) {
      pitch = ${glslFloat(E)};
      xloc = um - ${glslFloat(VALANCE_MARGIN + E / 2)};
    } else {
      float j = floor( ( um - ${glslFloat(L)} ) / ${glslFloat(P)} );
      xloc = um - ( ${glslFloat(L)} + ( j + 0.5 ) * ${glslFloat(P)} );
    }
  }
  float xk = um < ${glslFloat(VALANCE_MARGIN)} ? um - ${glslFloat(VALANCE_MARGIN)} : xloc - ( xloc < 0.0 ? -0.5 * pitch : 0.5 * pitch );
  float knotRx = mix( ${glslFloat(KNOT_SIMPLE_RADIUS)}, ${glslFloat(KNOT_HALF_WIDTH)}, detailW );
  float knotRy = mix( ${glslFloat(KNOT_SIMPLE_RADIUS)}, ${glslFloat(KNOT_HALF_HEIGHT)}, detailW );
  float kv = uv.y - ( ${glslFloat(CORD_HIGH_V)} + ${glslFloat(KNOT_SHIFT)} * detailW );
  float qk = length( vec2( xk / knotRx, kv / knotRy ) );
  vec2 gk = vec2( xk / ( knotRx * knotRx ), kv / ( knotRy * knotRy ) );
  float glk = length( gk );
  float dKnot = ( qk - 1.0 ) / max( glk / max( qk, 1e-6 ), 1e-5 );
  vec2 nk = glk > 1e-5 ? gk / glk : vec2( 1.0, 0.0 );
  float pxK = abs( dot( nk, dxL ) ) + abs( dot( nk, dyL ) );
  float covKnot = clamp( 0.5 - dKnot / max( pxK, 1e-5 ), 0.0, 1.0 );
  float covCord = 0.0;
  float covSeam = 0.0;
  float covCrest = 0.0;
  float covFan = 0.0;
  if ( inRun ) {
    float q = 2.0 * xloc / pitch;
    float vc = ${glslFloat(CORD_LOW_V)} - ${glslFloat(CORD_DROP)} * q * q;
    float slope = -2.0 * ${glslFloat(CORD_DROP)} * q * ( 2.0 / pitch );
    float inv = inversesqrt( 1.0 + slope * slope );
    vec2 nc = vec2( -slope, 1.0 ) * inv;
    float dC = ( uv.y - vc ) * inv;
    float pxC = abs( dot( nc, dxL ) ) + abs( dot( nc, dyL ) );
    vec3 cord = sgClothCordMasks( dC, ${glslFloat(CORD_HALF_WIDTH)}, pxC );
    covCord = cord.y;
    covSeam = cord.x * ( 1.0 - covKnot ) * detailW;
    covCrest = cord.z * ( 1.0 - covKnot ) * detailW;
    float fanScale = ${glslFloat(P)} / pitch;
    float xf = xloc * fanScale;
    vec2 dxF = vec2( fanScale * dxL.x, dxL.y );
    vec2 dyF = vec2( fanScale * dyL.x, dyL.y );
    float h = ${glslFloat(FOOT_V)} - uv.y;
    vec2 cw = sgValCentreW( h );
    float covCentre = sgValLeafSym( xf, cw, dxF, dyF );
    vec2 sw = h >= 0.0 && h < ${glslFloat(SIDE_TOP_H)} ? sgValSideW( h ) : vec2( 0.0 );
    float sc = h >= 0.0 && h < ${glslFloat(SIDE_TOP_H)} ? sgValSideC( h ) : 0.0;
    float scv = h >= 0.0 && h < ${glslFloat(SIDE_TOP_H)} ? ( ${glslFloat(SIDE_C1)} + 2.0 * ${glslFloat(SIDE_C2)} * ( h / ${glslFloat(SIDE_TOP_H)} ) ) / ${glslFloat(SIDE_TOP_H)} : 0.0;
    float signX = xf < 0.0 ? -1.0 : 1.0;
    vec2 dxA = vec2( signX * dxF.x, dxF.y );
    vec2 dyA = vec2( signX * dyF.x, dyF.y );
    float covSide = sgValLeafSide( abs( xf ), sc, scv, sw, dxA, dyA );
    float fv = uv.y - ${glslFloat(FOOT_V)};
    float qf = length( vec2( xf / ${glslFloat(FOOT_HALF_WIDTH)}, fv / ${glslFloat(FOOT_HALF_HEIGHT)} ) );
    vec2 gf = vec2( xf / ${glslFloat(FOOT_HALF_WIDTH * FOOT_HALF_WIDTH)}, fv / ${glslFloat(FOOT_HALF_HEIGHT * FOOT_HALF_HEIGHT)} );
    float glf = length( gf );
    float dFoot = ( qf - 1.0 ) / max( glf / max( qf, 1e-6 ), 1e-5 );
    vec2 nf = glf > 1e-5 ? gf / glf : vec2( 1.0, 0.0 );
    float pxF = abs( dot( nf, dxF ) ) + abs( dot( nf, dyF ) );
    float covFoot = clamp( 0.5 - dFoot / max( pxF, 1e-5 ), 0.0, 1.0 );
    float covFanFull = max( max( covCentre, covSide ), covFoot );
    float covMass = sgValLeafSym( xf, cw * ${glslFloat(MASS_SCALE)}, dxF, dyF );
    float covFanSimple = max( covMass, covFoot );
    covFan = mix( covFanSimple, covFanFull, fullLeaf );
  }
  float covBody = max( covFan, max( covCord, covKnot ) );
  vec3 deviceCol = red * ( 1.0 - covSeam - covBody )
    + red * ${glslFloat(CORD_SEAM_GAIN)} * covSeam
    + vec3( ${THREAD_BODY.map(glslFloat).join(', ')} ) * ( covBody - covCrest )
    + vec3( ${THREAD_CREST.map(glslFloat).join(', ')} ) * covCrest;
  return mix( meanCol, deviceCol, deviceW );
}
`;
