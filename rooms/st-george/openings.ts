// rooms/st-george/openings.ts
/**
 * St George's visible window openings: the shared room-space convention and the
 * smallest pane-specific colour/transmission response on the `window-light` material.
 *
 * The 48 panes (12 bays × 2 tiers × 2 long walls) are one merged mesh/material. Per-state
 * brightness rides the existing emissive row (`INTERIOR_EMISSIVE_SCALE['st-george']
 * ['window-light']`); the raw state mixture the charted runtime already writes into the
 * `sgState` uniform (day, dusk, nightChandeliers weights) carries the pane tint here.
 * `installOpenings` chains onto the charted hook of `window-light` only, exactly like the
 * cloth ornament chains onto `throne-cloth`, and composes its program cache key so no
 * other material's program changes.
 */
import type * as THREE from 'three';

/** Material name of the window-pane primitive (slot 3). */
export const WINDOW_MATERIAL_NAME = 'window-light';
/** Composed onto the charted program cache key for the window program only. */
export const OPENINGS_CACHE_SUFFIX = 'sg-openings';

/**
 * Room-space convention, metres, in the law frame (tools/st-george/law.mjs): the hall
 * is x 91..138, y 10..20, z 6..23 with its long axis at z = 14.5. All world positions
 * in the room's shaders are these coordinates; the walls hold the openings at z = 6
 * (inward normal +z) and z = 23 (inward normal −z).
 */
export const SG_ROOM = {
  x0: 91,
  x1: 138,
  axisZ: 14.5,
  floorY: 10,
  ceilingY: 20,
  wallZ0: 6,
  wallZ1: 23,
} as const;

/**
 * The 48 openings: bay pitch 47/12 m, station x = x0 + (bay + 0.5) · bayPitch for
 * bay 0..11; each pane 1.8017 m wide × 2.2 m high, set 0.0085 m inward of the wall
 * plane; lower tier y 11.6..13.8 (centre 12.7), upper y 17.15..19.35 (centre 18.25).
 */
export const SG_OPENINGS = {
  bays: 12,
  bayPitch: 47 / 12,
  paneHalfWidth: ((47 / 12) * 0.46) / 2,
  paneHalfHeight: (10 * 0.22) / 2,
  lowerCentreY: 10 + 10 * 0.27,
  upperCentreY: 10 + 10 * 0.825,
  lowerFootY: 10 + 10 * 0.27 - (10 * 0.22) / 2,
  lowerHeadY: 10 + 10 * 0.27 + (10 * 0.22) / 2,
  upperFootY: 10 + 10 * 0.825 - (10 * 0.22) / 2,
  upperHeadY: 10 + 10 * 0.825 + (10 * 0.22) / 2,
  paneInset: 17 / 2000,
} as const;

/**
 * Linear RGB multipliers over the authored warm pane emissive (0.88, 0.83, 0.70) and the
 * emissive-row state scale: day cool near-white (×4 → effective linear ≈ 2.89, 3.45, 4.48),
 * dusk a receding cooler pearl (×0.5 → ≈ 0.25, 0.35, 0.50), night a quiet blue-grey composed
 * against the stock probe's residual pane reflection (×0.18 → ≈ 0.05, 0.08, 0.15). The state
 * brightness stays in the look row; these are the white-balance multipliers.
 */
export const SG_PANE_TINT = {
  day: [0.82, 1.04, 1.6],
  dusk: [0.57, 0.84, 1.43],
  nightChandeliers: [0.32, 0.55, 1.21],
} as const;

/** Lower-tier foot attenuation (broad across the whole lower opening; upper tier free). */
export const SG_PANE_FOOT = 0.77;

const f = (value: number): string => value.toFixed(5);
const vec3 = (rgb: readonly number[]): string => `vec3( ${rgb.map(f).join(', ')} )`;
const TIER_SPLIT_Y = (SG_OPENINGS.lowerCentreY + SG_OPENINGS.upperCentreY) / 2;

const OPENINGS_GLSL = `vec3 sgOpeningsTint( vec3 w ) {
  return w.x * ${vec3(SG_PANE_TINT.day)} + w.y * ${vec3(SG_PANE_TINT.dusk)} + w.z * ${vec3(SG_PANE_TINT.nightChandeliers)};
}
float sgOpeningsFoot( float roomY ) {
  float t = clamp( ( roomY - ${f(SG_OPENINGS.lowerFootY)} ) / ${f(2 * SG_OPENINGS.paneHalfHeight)}, 0.0, 1.0 );
  float lower = 1.0 - step( ${f(TIER_SPLIT_Y)}, roomY );
  float transmission = mix( ${f(SG_PANE_FOOT)}, 1.0, t * ( 2.0 - t ) );
  return mix( 1.0, transmission, lower );
}
`;

const VERTEX_DECL = 'out highp float vSgRoomY;\n';
const VERTEX_CALL = '\n\tvSgRoomY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;';
const BEGIN_VERTEX = '#include <begin_vertex>';
const FRAGMENT_DECL = `in highp float vSgRoomY;\n${OPENINGS_GLSL}`;
const EMISSIVEMAP_FRAGMENT = '#include <emissivemap_fragment>';
const FRAGMENT_CALL =
  '\ttotalEmissiveRadiance *= sgOpeningsTint( sgState ) * sgOpeningsFoot( vSgRoomY );';
const STATE_UNIFORM_DECL = 'uniform vec3 sgState;';

function patchOpeningsShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
  if (
    !shader.vertexShader.includes(BEGIN_VERTEX) ||
    !shader.fragmentShader.includes(EMISSIVEMAP_FRAGMENT) ||
    !shader.fragmentShader.includes(STATE_UNIFORM_DECL)
  )
    throw new Error('st-george: openings anchors');
  shader.vertexShader =
    VERTEX_DECL + shader.vertexShader.replace(BEGIN_VERTEX, `${BEGIN_VERTEX}${VERTEX_CALL}`);
  shader.fragmentShader =
    FRAGMENT_DECL +
    shader.fragmentShader.replace(
      EMISSIVEMAP_FRAGMENT,
      `${EMISSIVEMAP_FRAGMENT}\n${FRAGMENT_CALL}`,
    );
}

/**
 * Chains the openings response onto the already-installed charted shader hook of the
 * `window-light` material only (called in room.ts right after applyTechnique).
 */
export function installOpenings(root: THREE.Object3D): void {
  const seen = new Set<THREE.Material>();
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material.name !== WINDOW_MATERIAL_NAME || seen.has(material)) continue;
      seen.add(material);
      const baseHook = material.onBeforeCompile;
      const baseKey = material.customProgramCacheKey;
      material.onBeforeCompile = (shader, renderer) => {
        baseHook.call(material, shader, renderer);
        patchOpeningsShader(shader);
      };
      material.customProgramCacheKey = () => `${baseKey.call(material)}|${OPENINGS_CACHE_SUFFIX}`;
      material.needsUpdate = true;
    }
  });
}
