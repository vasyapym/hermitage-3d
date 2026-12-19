// tests/st-george-openings.test.ts
// Light round head 1: the St George openings hook — the visible window source's
// program specialisation, the shared state mixture (sgState), the env path the
// chart replacement keeps, and the emissive row on the pane material.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installClothOrnament } from '../rooms/st-george/cloth-material';
import {
  installOpenings,
  OPENINGS_CACHE_SUFFIX,
  SG_OPENINGS,
  SG_PANE_FOOT,
  SG_PANE_TINT,
  SG_ROOM,
  WINDOW_MATERIAL_NAME,
} from '../rooms/st-george/openings';
import { applyTechnique, applyWeights, disposeTechnique } from '../src/assets/blend-gl';
import type { RoomLedger, StateId } from '../src/world/registry';

const ledger = { register: vi.fn(), release: vi.fn() } as unknown as RoomLedger;
const noRenderer = {} as THREE.WebGLRenderer;
const WHITE = { day: 1, dusk: 1, nightChandeliers: 1 } as const;
const STATES: readonly StateId[] = ['day', 'dusk', 'nightChandeliers'];

const texture = (): THREE.Texture => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.colorSpace = THREE.NoColorSpace;
  return t;
};
const chart = (): Map<StateId, THREE.Texture> => new Map(STATES.map((s) => [s, texture()]));

type Shader = {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
};

/** Drives onBeforeCompile with the real standard shader includes as three would. */
const compile = (material: THREE.MeshStandardMaterial): Shader => {
  const shader: Shader = {
    uniforms: {},
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
  };
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    noRenderer,
  );
  return shader;
};

const roomRoot = (names: string[]) => {
  const root = new THREE.Group();
  const materials = names.map((name) => new THREE.MeshStandardMaterial({ name }));
  for (const material of materials) root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  return { root, materials };
};

const CALL = '\ttotalEmissiveRadiance *= sgOpeningsTint( sgState ) * sgOpeningsFoot( vSgRoomY );';

describe('St George openings — charted pane specialisation and shared state', () => {
  afterEach(() => disposeTechnique('st-george'));

  it('patches window-light only, keeps the charted env path, and shares sgState', () => {
    const { root, materials } = roomRoot([WINDOW_MATERIAL_NAME, 'wall-marble', 'throne-cloth']);
    const [pane, marble, cloth] = materials as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    const baseKey = pane.customProgramCacheKey();
    expect(baseKey).toBe('zimny-sg-chart-v2-a');
    expect(marble.customProgramCacheKey()).toBe(baseKey);

    installOpenings(root);
    installClothOrnament(root);
    expect(pane.customProgramCacheKey()).toBe(`${baseKey}|${OPENINGS_CACHE_SUFFIX}`);
    expect(pane.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-openings');
    expect(marble.customProgramCacheKey()).toBe(baseKey);
    expect(cloth.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-cloth');

    const paneShader = compile(pane);
    expect(paneShader.vertexShader).toContain('out highp float vSgRoomY;');
    expect(paneShader.vertexShader).toContain(
      'vSgRoomY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;',
    );
    expect(paneShader.fragmentShader).toContain('in highp float vSgRoomY;');
    expect(paneShader.fragmentShader).toContain('uniform vec3 sgState;');
    expect(paneShader.fragmentShader).toContain('vec3 sgOpeningsTint( vec3 w )');
    expect(paneShader.fragmentShader).toContain('float sgOpeningsFoot( float roomY )');
    expect(paneShader.fragmentShader).toContain(
      'float transmission = mix( 0.77000, 1.0, t * ( 2.0 - t ) );',
    );
    expect(paneShader.fragmentShader).toContain('return mix( 1.0, transmission, lower );');
    expect(paneShader.fragmentShader).toContain('float lower = 1.0 - step( 15.47500, roomY );');
    expect(paneShader.fragmentShader).not.toContain(
      'return mix( 1.0, mix( 0.77000, 1.0, t ), lower );',
    );
    expect(paneShader.fragmentShader).toContain(CALL);
    expect(paneShader.fragmentShader.split(CALL)).toHaveLength(2);
    expect(paneShader.fragmentShader.split('float sgOpeningsFoot(')).toHaveLength(2);
    const includeAt = paneShader.fragmentShader.indexOf('#include <emissivemap_fragment>');
    expect(paneShader.fragmentShader.indexOf(CALL)).toBeGreaterThan(includeAt);
    expect(paneShader.fragmentShader.indexOf(CALL)).toBeLessThan(
      paneShader.fragmentShader.indexOf('#include <lights_physical_fragment>'),
    );
    // The chart replacement leaves the stock lightmap-blend chunk's environment
    // contributions intact: both the diffuse irradiance and specular radiance terms.
    expect(paneShader.fragmentShader).toContain('getIBLIrradiance( geometryNormal )');
    expect(paneShader.fragmentShader).toContain('getIBLRadiance( geometryViewDir');
    expect(paneShader.fragmentShader).toContain('radiance += iblRadiance;');

    // The raw state mixture is one shared uniform object across every charted program,
    // including the independently chained cloth program.
    const marbleShader = compile(marble);
    const clothShader = compile(cloth);
    expect(paneShader.uniforms.sgState).toBe(marbleShader.uniforms.sgState);
    expect(paneShader.uniforms.sgState).toBe(clothShader.uniforms.sgState);
    expect(clothShader.fragmentShader).toContain('sgClothOrnament(');
    expect(clothShader.fragmentShader).not.toContain('sgOpenings');
    const sgState = paneShader.uniforms.sgState?.value;
    expect(sgState).toBeInstanceOf(THREE.Vector3);
    if (!(sgState instanceof THREE.Vector3)) throw new Error('expected shared sgState vector');
    applyWeights('st-george', { day: 0.75, dusk: 0.25, nightChandeliers: 0 });
    expect(sgState.toArray()).toEqual([0.75, 0.25, 0]);
    applyWeights('st-george', { day: 0, dusk: 0, nightChandeliers: 1 });
    expect(sgState.toArray()).toEqual([0, 0, 1]);

    // The existing emissive row drives the pane's per-state strength; disposal restores base.
    applyWeights('st-george', { day: 0.75, dusk: 0.25, nightChandeliers: 0 });
    expect(pane.emissiveIntensity).toBeCloseTo(0.75 * 4 + 0.25 * 0.5, 12);
    applyWeights('st-george', { day: 0, dusk: 0, nightChandeliers: 1 });
    expect(pane.emissiveIntensity).toBeCloseTo(0.18, 12);

    for (const other of [marble, cloth]) {
      const shader = compile(other);
      expect(shader.vertexShader).not.toContain('vSgRoomY');
      expect(shader.fragmentShader).not.toContain('sgOpenings');
    }
  });

  it('clears on disposeTechnique and re-enters without compounding the hook or key', () => {
    const { root, materials } = roomRoot([WINDOW_MATERIAL_NAME, 'wall-marble']);
    const [pane, marble] = materials as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installOpenings(root);
    applyWeights('st-george', { day: 1, dusk: 0, nightChandeliers: 0 });
    expect(pane.emissiveIntensity).toBeCloseTo(4, 12);
    expect(pane.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-openings');

    disposeTechnique('st-george');
    expect(pane.emissiveIntensity).toBe(1);
    expect(pane.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
    expect(pane.customProgramCacheKey).toBe(THREE.Material.prototype.customProgramCacheKey);
    expect(marble.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);

    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installOpenings(root);
    expect(pane.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-openings');
    const shader = compile(pane);
    expect(shader.fragmentShader.split(CALL)).toHaveLength(2);
    expect(shader.fragmentShader.split('float sgOpeningsFoot(')).toHaveLength(2);
    expect(shader.vertexShader.split('out highp float vSgRoomY;')).toHaveLength(2);
  });

  it('charts the pane response constants and the shared room convention coherently', () => {
    expect(SG_ROOM.x0).toBe(91);
    expect(SG_ROOM.x1).toBe(138);
    expect(SG_ROOM.axisZ).toBe(14.5);
    expect(SG_ROOM.floorY).toBe(10);
    expect(SG_ROOM.ceilingY).toBe(20);
    expect(SG_ROOM.wallZ0).toBe(6);
    expect(SG_ROOM.wallZ1).toBe(23);
    expect(SG_OPENINGS.bays).toBe(12);
    expect(SG_OPENINGS.bayPitch).toBeCloseTo(47 / 12, 12);
    expect(SG_OPENINGS.lowerFootY).toBeCloseTo(11.6, 12);
    expect(SG_OPENINGS.lowerHeadY).toBeCloseTo(13.8, 12);
    expect(SG_OPENINGS.upperFootY).toBeCloseTo(17.15, 12);
    expect(SG_OPENINGS.upperHeadY).toBeCloseTo(19.35, 12);
    expect(SG_PANE_FOOT).toBe(0.77);
    expect(SG_PANE_FOOT).toBeGreaterThan(0);
    expect(SG_PANE_FOOT).toBeLessThan(1);
    // The tier split sits between the lower head and upper foot: the lower opening takes
    // the foot attenuation and the whole upper tier keeps full transmission.
    const splitY = (SG_OPENINGS.lowerCentreY + SG_OPENINGS.upperCentreY) / 2;
    expect(SG_OPENINGS.lowerHeadY).toBeLessThan(splitY);
    expect(SG_OPENINGS.upperFootY).toBeGreaterThan(splitY);
    // Every state lifts the authored warm emissive's blue more than its red (cool panes).
    for (const state of STATES) {
      const tint = SG_PANE_TINT[state];
      expect(tint[2]).toBeGreaterThan(tint[0]);
    }
    expect(SG_PANE_TINT.nightChandeliers[0]).toBeLessThan(SG_PANE_TINT.day[0]);
  });

  it('throws loud if the standard shader anchors are missing', () => {
    const material = new THREE.MeshStandardMaterial({ name: WINDOW_MATERIAL_NAME });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = 'void main() {}';
      shader.fragmentShader = 'void main() {}';
    };
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    installOpenings(root);
    expect(() => compile(material)).toThrow(/openings anchors/);
  });
});
