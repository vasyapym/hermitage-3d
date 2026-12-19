// rooms/st-george/cloth-falls.ts
/**
 * Velvet falls drawing (roles 4–7): the transverse fold relief on the two broad front
 * faces, the single straight opening cord, and the quiet burgundy turn on the 8.5 mm cut
 * faces. Coordinates are the measured metric `sgCloth` (u across, v down from the top).
 * W, H and the inner thickness come from the generated patch table; the profile, tuck,
 * cord and warp numbers beside the drawing are artistic choices in metres.
 */
import { CLOTH_PATCHES, CLOTH_ROLES, type ClothPatch } from './cloth-address';

/** Simple source-side lookup of the measured patch geometry for a role. */
function clothPatch(role: number): ClothPatch {
  const patch = CLOTH_PATCHES.find((candidate) => candidate.role === role);
  if (patch === undefined) throw new Error(`st-george: no cloth patch for role ${role}`);
  return patch;
}

/** GLSL floating-point literal (always carries a decimal point). */
const glslFloat = (value: number): string => value.toFixed(5);

// Artistic profile in metres from the opening-side edge s = 0 (measured width W from the
// patch table). The hidden top is the 0.34 m valance face plus the 0.04 m gilt fringe.
const FALL_HIDDEN_TOP = 0.38;
const FALL_CORD_CENTRE = 0.056; // centre of the straight opening cord from s = 0
const FALL_CORD_HALF_WIDTH = 0.008; // half of the 0.016 m cord body
const FALL_CORD_SEAM_GAIN = 0.45;
const FALL_CORD_BODY = [0.61, 0.405, 0.145] as const; // linear
const FALL_CORD_CREST = [0.77, 0.56, 0.245] as const; // linear
const FALL_TUCK_HEAD = 0.278; // principal tuck centre at t = 0
const FALL_TUCK_FOOT = 0.308; // principal tuck centre at t = 1
const FALL_TUCK_GATHER_TOP = 1.08; // principal recess strength just under the valance
const FALL_TUCK_GATHER_REST = 0.94; // settled strength for the long descent
const FALL_TURN_GAIN = 0.69; // opening-edge gain carried onto the 8.5 mm cut faces
const FALL_TURN_LIFT = 0.03; // slight easing toward the back edge of the thickness

/** Measured spans, artistic opening/cord layout and the shared fall profile controls. */
export const FALL_LAYOUT = (() => {
  const south = clothPatch(CLOTH_ROLES.fallSouthFront);
  const north = clothPatch(CLOTH_ROLES.fallNorthFront);
  const southInner = clothPatch(CLOTH_ROLES.fallSouthInner);
  const valance = clothPatch(CLOTH_ROLES.valanceFrontFace);
  const width = south.width;
  const height = south.height;
  // s = W - u on the south face, s = u on the north face: s = 0 is the edge toward the eagle.
  const southCordZ = south.min[2] + (width - FALL_CORD_CENTRE);
  const northCordZ = north.min[2] + FALL_CORD_CENTRE;
  return {
    width,
    height,
    hiddenTop: FALL_HIDDEN_TOP,
    exposedHeight: height - FALL_HIDDEN_TOP,
    innerFaceWidth: southInner.width,
    cord: { centre: FALL_CORD_CENTRE, halfWidth: FALL_CORD_HALF_WIDTH },
    cordZ: { south: southCordZ, north: northCordZ },
    valanceAxisU: {
      south: southCordZ - valance.min[2],
      north: northCordZ - valance.min[2],
    },
    valanceWidth: valance.width,
  } as const;
})();

// Warp: the principal tuck drifts from FALL_TUCK_HEAD at the top to FALL_TUCK_FOOT at the
// foot, confined to the middle of the width and zero on the held edge and outer boundary.
const WARP_DELTA = FALL_TUCK_FOOT - FALL_TUCK_HEAD; // ±15 mm around the 0.293 m tuck lobe
const WARP_MASK = [0.095, 0.265, 0.37, 0.635] as const; // S up, then 1 - S down

// Profile lobes as [a, b, c] of B(a,b,c,x), plus the opening lip and outer turn spans;
// sgFallKeep fades a lobe toward its surrounding red when its span is sub-pixel.
const LIP_SPAN = 0.044;
const SMALL_TUCK = [0.083, 0.123, 0.169] as const;
const PLUMP_ROLL = [0.133, 0.205, 0.286] as const;
const PRINCIPAL_TUCK = [0.244, 0.293, 0.407] as const;
const OUTER_MASS = [0.316, 0.505, 0.69] as const;
const OUTER_TURN = [0.619] as const; // S(0.619, W, s)

const span = (lobe: readonly [number, number, number]): number => lobe[2] - lobe[0];

/** Complete fall drawing GLSL block (appended after the shared coverage/cord helpers). */
export const CLOTH_FALLS_GLSL = `
float sgFallKeep( float span, float px ) {
  return 1.0 - smoothstep( 0.25 * span, 0.75 * span, px );
}
float sgFallB( float a, float b, float c, float x ) {
  return smoothstep( a, b, x ) * ( 1.0 - smoothstep( b, c, x ) );
}
vec3 sgClothFallFront( vec3 albedo, float s, float v, float px ) {
  float t = clamp( ( v - ${glslFloat(FALL_HIDDEN_TOP)} ) / ${glslFloat(FALL_LAYOUT.exposedHeight)}, 0.0, 1.0 );
  float x = s - ( ${glslFloat(WARP_DELTA)} * t - ${glslFloat(WARP_DELTA / 2)} ) * smoothstep( ${glslFloat(WARP_MASK[0])}, ${glslFloat(WARP_MASK[1])}, s ) * ( 1.0 - smoothstep( ${glslFloat(WARP_MASK[2])}, ${glslFloat(WARP_MASK[3])}, s ) );
  float gather = ${glslFloat(FALL_TUCK_GATHER_TOP)} - ${glslFloat(FALL_TUCK_GATHER_TOP - FALL_TUCK_GATHER_REST)} * smoothstep( 0.0, ${glslFloat(2 / 3)}, t );
  float gain = 0.975
    - 0.285 * sgFallKeep( ${glslFloat(LIP_SPAN)}, px ) * ( 1.0 - smoothstep( 0.0, ${glslFloat(LIP_SPAN)}, s ) )
    - 0.165 * sgFallKeep( ${glslFloat(span(SMALL_TUCK))}, px ) * sgFallB( ${glslFloat(SMALL_TUCK[0])}, ${glslFloat(SMALL_TUCK[1])}, ${glslFloat(SMALL_TUCK[2])}, x )
    + 0.145 * sgFallKeep( ${glslFloat(span(PLUMP_ROLL))}, px ) * sgFallB( ${glslFloat(PLUMP_ROLL[0])}, ${glslFloat(PLUMP_ROLL[1])}, ${glslFloat(PLUMP_ROLL[2])}, x )
    - 0.315 * sgFallKeep( ${glslFloat(span(PRINCIPAL_TUCK))}, px ) * gather * sgFallB( ${glslFloat(PRINCIPAL_TUCK[0])}, ${glslFloat(PRINCIPAL_TUCK[1])}, ${glslFloat(PRINCIPAL_TUCK[2])}, x )
    + 0.145 * sgFallKeep( ${glslFloat(span(OUTER_MASS))}, px ) * sgFallB( ${glslFloat(OUTER_MASS[0])}, ${glslFloat(OUTER_MASS[1])}, ${glslFloat(OUTER_MASS[2])}, x )
    - 0.135 * sgFallKeep( ${glslFloat(FALL_LAYOUT.width - OUTER_TURN[0])}, px ) * smoothstep( ${glslFloat(OUTER_TURN[0])}, ${glslFloat(FALL_LAYOUT.width)}, s );
  vec3 cloth = albedo * gain;
  float d = s - ${glslFloat(FALL_CORD_CENTRE)};
  vec3 cord = sgClothCordMasks( d, ${glslFloat(FALL_CORD_HALF_WIDTH)}, px );
  return sgClothApplyCord( cloth, cord, vec3( ${FALL_CORD_BODY.map(glslFloat).join(', ')} ), vec3( ${FALL_CORD_CREST.map(glslFloat).join(', ')} ), ${glslFloat(FALL_CORD_SEAM_GAIN)} );
}
vec3 sgClothFallTurn( vec3 albedo, float u ) {
  return albedo * ( ${glslFloat(FALL_TURN_GAIN)} + ${glslFloat(FALL_TURN_LIFT)} * smoothstep( 0.0, ${glslFloat(FALL_LAYOUT.innerFaceWidth)}, u ) );
}
`;
