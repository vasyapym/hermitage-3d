// rooms/st-george/cloth-material.ts
/**
 * Room-local wrapper for St George's `throne-cloth` chart: chains onto the charted
 * shader hook installed by blend-gl and edits diffuseColor in linear space after
 * `color_fragment`, using the metric (role, u, v) `sgCloth` attribute in metres.
 * Only the cloth program appends this module's cache-key suffix; every other
 * material keeps the base charted program and key.
 */
import type * as THREE from 'three';
import { CLOTH_MATERIAL_NAME, CLOTH_ROLES } from './cloth-address';
import { CLOTH_FALLS_GLSL, FALL_LAYOUT } from './cloth-falls';
import { clothPatch, glslFloat } from './cloth-glsl';
import { CLOTH_SEAT_GLSL } from './cloth-seat';
import { CLOTH_VALANCE_GLSL } from './cloth-valance';
import { patchDaylightShader } from './daylight';

/** Composed onto the charted program cache key for the cloth program only. */
export const CLOTH_ORNAMENT_CACHE_SUFFIX = 'sg-cloth';

/** Linear RGB: carpet galloon body and crown derived from the throne-gilt family
 *  (throne-gilt base factor 0.95 / 0.74 / 0.32, metallic 0.65). The carpet cord is
 *  duller and more ochre; cloth has no metal response, so no albedo copy or false flash. */
export const CARPET_THREAD_BODY = [0.56, 0.36, 0.12] as const;
export const CARPET_THREAD_CREST = [0.72, 0.52, 0.22] as const;
/** The wine seating seam is the original cloth colour darkened by this gain. */
export const CARPET_SEAM_GAIN = 0.34;

/** Raised-cord profile proportions relative to the body half-width w (artistic). */
const CLOTH_CORD_RATIOS = {
  crestHalf: 0.3, // crown half-width / w, inside the body
  crestShift: 0.2, // crown offset toward the upper/inward side / w
  seamHalf: 0.12, // wine seating seam half-width / w, hugging the upper edge
} as const;

const CARPET_ROLE_MIN = CLOTH_ROLES.carpetRiser0;
const CARPET_ROLE_MAX = CLOTH_ROLES.carpetRiser2;

// Carpet galloon layout: artistic choices in metres (v = 0 at the top edge, growing down).
// 6 mm crimson gap to the top edge and a 17 mm body; the riser height itself is measured.
const CARPET_TOP_GAP = 0.006;
const CARPET_CORD_HALF_WIDTH = 0.0085;

/** Metres on the carpet risers (v = 0 at the top edge, growing down). */
export const CARPET_GALLOON = (() => {
  const w = CARPET_CORD_HALF_WIDTH;
  const seamWidth = 2 * CLOTH_CORD_RATIOS.seamHalf * w;
  const bodyTop = CARPET_TOP_GAP + seamWidth;
  const centre = bodyTop + w;
  return {
    riserRise: clothPatch(CLOTH_ROLES.carpetRiser0).height,
    topGap: CARPET_TOP_GAP,
    seamTop: CARPET_TOP_GAP,
    seamWidth,
    bodyTop,
    bodyWidth: 2 * w,
    bodyBottom: bodyTop + 2 * w,
    crestWidth: 2 * CLOTH_CORD_RATIOS.crestHalf * w,
    crestShift: CLOTH_CORD_RATIOS.crestShift * w,
    centre,
    crestCentre: centre - CLOTH_CORD_RATIOS.crestShift * w,
  } as const;
})();

/**
 * Shared filtered coverage: exact 1D box-filter coverage of the band |d| <= halfWidth
 * over a pixel footprint px in the same units (metres). Resolved features get a
 * one-pixel antialiased edge; features thinner than the footprint fade linearly as
 * width/px (energy-preserving, no minimum screen width, no fattening).
 */
const CLOTH_COVERAGE_GLSL = `
float sgClothCover( float d, float halfWidth, float px ) {
  float w = max( px, 1e-5 );
  float h = 0.5 * w;
  float hi = min( d + h, halfWidth );
  float lo = max( d - h, -halfWidth );
  return clamp( ( hi - lo ) / w, 0.0, 1.0 );
}
`;

/**
 * Shared analytic raised cord: one body, a finer crown displaced toward the
 * upper/inward side, and a narrow wine seating seam hugging the upper edge.
 * `sgClothCordMasks( d, w, px )` returns vec3( seam, body, crest ) coverages for a
 * signed coordinate d (metres from the cord centre; negative = upper/inward) of body
 * half-width w. The crown is nested inside the body and the seam is disjoint beside
 * it, so `sgClothApplyCord` combines them without double counting: resolved up close,
 * one soft average line of the right coverage at distance. All linear albedo operations.
 */
const CLOTH_CORD_GLSL = `
vec3 sgClothCordMasks( float d, float w, float px ) {
  float body = sgClothCover( d, w, px );
  float seam = sgClothCover( d + w * ${glslFloat(1 + CLOTH_CORD_RATIOS.seamHalf)}, w * ${glslFloat(CLOTH_CORD_RATIOS.seamHalf)}, px );
  float crest = sgClothCover( d + w * ${glslFloat(CLOTH_CORD_RATIOS.crestShift)}, w * ${glslFloat(CLOTH_CORD_RATIOS.crestHalf)}, px );
  return vec3( seam, body, crest );
}
vec3 sgClothApplyCord( vec3 albedo, vec3 cord, vec3 bodyCol, vec3 crestCol, float seamGain ) {
  vec3 seamCol = albedo * seamGain;
  return albedo + seamCol * cord.x + bodyCol * ( cord.y - cord.z ) + crestCol * cord.z
    - albedo * ( cord.x + cord.y );
}
`;

/** Complete cloth ornament fragment helpers + role entry. */
const CLOTH_ORNAMENT_GLSL = `${CLOTH_COVERAGE_GLSL}${CLOTH_CORD_GLSL}${CLOTH_FALLS_GLSL}${CLOTH_VALANCE_GLSL}${CLOTH_SEAT_GLSL}
vec3 sgClothCarpetGalloon( vec3 albedo, vec2 uv, float px ) {
  float d = uv.y - ${glslFloat(CARPET_GALLOON.centre)};
  vec3 cord = sgClothCordMasks( d, ${glslFloat(CARPET_CORD_HALF_WIDTH)}, px );
  return sgClothApplyCord( albedo, cord, vec3( ${CARPET_THREAD_BODY.map(glslFloat).join(', ')} ), vec3( ${CARPET_THREAD_CREST.map(glslFloat).join(', ')} ), ${glslFloat(CARPET_SEAM_GAIN)} );
}
vec3 sgClothOrnament( vec3 albedo, float role, vec2 uv, vec2 dx, vec2 dy ) {
  vec2 px = abs( dx ) + abs( dy );
  if ( role > ${glslFloat(CARPET_ROLE_MIN - 0.5)} && role < ${glslFloat(CARPET_ROLE_MAX + 0.5)} )
    return sgClothCarpetGalloon( albedo, uv, px.y );
  if ( role == ${glslFloat(CLOTH_ROLES.fallSouthFront)} )
    return sgClothFallFront( albedo, ${glslFloat(FALL_LAYOUT.width)} - uv.x, uv.y, px.x );
  if ( role == ${glslFloat(CLOTH_ROLES.fallNorthFront)} )
    return sgClothFallFront( albedo, uv.x, uv.y, px.x );
  if ( role == ${glslFloat(CLOTH_ROLES.fallSouthInner)} || role == ${glslFloat(CLOTH_ROLES.fallNorthInner)} )
    return sgClothFallTurn( albedo, uv.x );
  if ( role == ${glslFloat(CLOTH_ROLES.valanceFrontFace)} )
    return sgClothValance( albedo, uv, dx, dy );
  if ( role == ${glslFloat(CLOTH_ROLES.seatCushionFront)} )
    return sgClothSeatFront( albedo, uv, dx, dy );
  if ( role == ${glslFloat(CLOTH_ROLES.seatCushionTop)} )
    return sgClothSeatTop( albedo, uv );
  if ( role == ${glslFloat(CLOTH_ROLES.seatBackFront)} )
    return sgClothSeatBack( albedo, uv, dx, dy );
  return albedo;
}
`;

const CLOTH_VERTEX_DECL =
  'in highp vec3 sgCloth;\nflat out highp float vSgClothRole;\nout highp vec2 vSgClothUv;\n';
const CLOTH_FRAGMENT_DECL = `flat in highp float vSgClothRole;\nin highp vec2 vSgClothUv;\n${CLOTH_ORNAMENT_GLSL}`;
const CLOTH_FRAGMENT_CALL = `\thighp vec2 sgClothDx = dFdx( vSgClothUv );
\thighp vec2 sgClothDy = dFdy( vSgClothUv );
\tdiffuseColor.rgb = sgClothOrnament( diffuseColor.rgb, vSgClothRole, vSgClothUv, sgClothDx, sgClothDy );`;
const BEGIN_VERTEX = '#include <begin_vertex>';
const COLOR_FRAGMENT = '#include <color_fragment>';

function patchClothShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
  if (
    !shader.vertexShader.includes(BEGIN_VERTEX) ||
    !shader.fragmentShader.includes(COLOR_FRAGMENT)
  )
    throw new Error('st-george: cloth ornament anchors');
  shader.vertexShader =
    CLOTH_VERTEX_DECL +
    shader.vertexShader.replace(
      BEGIN_VERTEX,
      `${BEGIN_VERTEX}\n\tvSgClothRole = sgCloth.x;\n\tvSgClothUv = sgCloth.yz;`,
    );
  shader.fragmentShader =
    CLOTH_FRAGMENT_DECL +
    shader.fragmentShader.replace(COLOR_FRAGMENT, `${COLOR_FRAGMENT}\n${CLOTH_FRAGMENT_CALL}`);
  // The cloth is a receiver too: the shared St George daylight field rides this existing
  // cloth owner (no extra onBeforeCompile owner stacked over it).
  patchDaylightShader(shader, 'cloth');
}

/**
 * Chains the cloth ornament onto the already-installed charted shader hook of the
 * `throne-cloth` material only (called in room.ts right after applyTechnique), and
 * composes the program cache key so the cloth program is isolated.
 */
export function installClothOrnament(root: THREE.Object3D): void {
  const seen = new Set<THREE.Material>();
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material.name !== CLOTH_MATERIAL_NAME || seen.has(material)) continue;
      seen.add(material);
      const baseHook = material.onBeforeCompile;
      const baseKey = material.customProgramCacheKey;
      material.onBeforeCompile = (shader, renderer) => {
        baseHook.call(material, shader, renderer);
        patchClothShader(shader);
      };
      material.customProgramCacheKey = () =>
        `${baseKey.call(material)}|${CLOTH_ORNAMENT_CACHE_SUFFIX}`;
      material.needsUpdate = true;
    }
  });
}
