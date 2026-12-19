// tests/st-george-carpet-galloon.test.ts
// Head carpet-galloon: the cloth ornament hook, its program-cache isolation, its
// lifecycle through the St George charted technique, and the carpet galloon geometry.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOTH_PATCHES, CLOTH_ROLES } from '../rooms/st-george/cloth-address';
import {
  CARPET_GALLOON,
  CARPET_THREAD_BODY,
  CARPET_THREAD_CREST,
  CLOTH_ORNAMENT_CACHE_SUFFIX,
  installClothOrnament,
} from '../rooms/st-george/cloth-material';
import { applyTechnique, disposeTechnique } from '../src/assets/blend-gl';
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

describe('carpet galloon geometry — the three risers only', () => {
  it('roles 1–3 are the three 0.2 m dais west risers', () => {
    const risers = CLOTH_PATCHES.filter((patch) => patch.role >= 1 && patch.role <= 3);
    expect(risers.map((patch) => patch.role)).toEqual([
      CLOTH_ROLES.carpetRiser0,
      CLOTH_ROLES.carpetRiser1,
      CLOTH_ROLES.carpetRiser2,
    ]);
    expect(risers.map((patch) => patch.key)).toEqual([
      'carpet-riser-0',
      'carpet-riser-1',
      'carpet-riser-2',
    ]);
    for (const patch of risers) {
      expect(patch.face).toMatch(/^dais-[012]\/west$/);
      expect(patch.normal).toEqual([-1, 0, 0]);
      expect(patch.height).toBeCloseTo(0.2, 6);
      expect(patch.v.dir).toBe(-1); // v = 0 at the top edge, growing down
      expect(CARPET_GALLOON.riserRise).toBe(patch.height); // measured from CLOTH_PATCHES
    }
  });

  it('places one narrow cord just below the top, crest nested toward the top, treads untouched', () => {
    const c = CARPET_GALLOON;
    expect(c.riserRise).toBe(0.2);
    expect(c.topGap).toBeGreaterThan(0);
    expect(c.seamTop).toBeCloseTo(c.topGap, 9);
    // One coherent band: seam + body 15–22 mm, entirely inside the upper part of the rise.
    expect(c.seamWidth + c.bodyWidth).toBeGreaterThanOrEqual(0.015);
    expect(c.seamWidth + c.bodyWidth).toBeLessThanOrEqual(0.022);
    expect(c.seamTop + c.seamWidth).toBeCloseTo(c.bodyTop, 9);
    expect(c.bodyTop).toBeGreaterThan(c.seamTop);
    expect(c.bodyBottom).toBeCloseTo(c.bodyTop + c.bodyWidth, 9);
    expect(c.bodyBottom).toBeLessThan(c.riserRise * 0.25); // no foot outline, treads stay crimson
    // Crown inside the body, displaced toward the top (negative v direction).
    expect(c.crestCentre).toBeLessThan(c.centre);
    expect(c.crestCentre - c.crestWidth / 2).toBeGreaterThan(c.bodyTop);
    expect(c.crestCentre + c.crestWidth / 2).toBeLessThan(c.bodyBottom);
    expect(c.crestWidth).toBeLessThan(c.bodyWidth);
    // Thread family: warm linear albedo, quieter than the gilt metal factor (0.95, 0.74, 0.32).
    expect(CARPET_THREAD_CREST[0]).toBeGreaterThan(CARPET_THREAD_BODY[0]);
    expect(CARPET_THREAD_BODY[0]).toBeLessThan(0.95);
    expect(CARPET_THREAD_BODY[0]).toBeGreaterThan(CARPET_THREAD_BODY[1]);
    expect(CARPET_THREAD_BODY[1]).toBeGreaterThan(CARPET_THREAD_BODY[2]);
    expect(CARPET_THREAD_CREST[0]).toBeGreaterThan(CARPET_THREAD_CREST[1]);
  });
});

describe('cloth ornament hook — charted shader installation and cache isolation', () => {
  afterEach(() => disposeTechnique('st-george'));

  it('adds sgCloth and the galloon only to the throne-cloth program; other materials stay base', () => {
    const { root, materials } = roomRoot(['throne-cloth', 'wall-marble', 'throne-gilt']);
    const [cloth, marble, gilt] = materials as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    const baseKey = cloth.customProgramCacheKey();
    expect(baseKey).toBe('zimny-sg-chart-v2-a');
    expect(marble.customProgramCacheKey()).toBe(baseKey);

    installClothOrnament(root);

    expect(cloth.customProgramCacheKey()).toBe(`${baseKey}|${CLOTH_ORNAMENT_CACHE_SUFFIX}`);
    expect(cloth.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-cloth');
    expect(marble.customProgramCacheKey()).toBe(baseKey);
    expect(gilt.customProgramCacheKey()).toBe(baseKey);

    const clothShader = compile(cloth);
    expect(clothShader.vertexShader).toContain('in highp vec3 sgCloth;');
    expect(clothShader.vertexShader).toContain('flat out highp float vSgClothRole;');
    expect(clothShader.vertexShader).toContain('out highp vec2 vSgClothUv;');
    expect(clothShader.vertexShader).toContain('vSgClothRole = sgCloth.x;');
    expect(clothShader.vertexShader).toContain('vSgClothUv = sgCloth.yz;');
    expect(clothShader.vertexShader).toContain('sgRc = sgBox + 0.5;');
    expect(clothShader.fragmentShader).toContain('flat in highp float vSgClothRole;');
    expect(clothShader.fragmentShader).toContain('in highp vec2 vSgClothUv;');
    for (const symbol of [
      'float sgClothCover(',
      'vec3 sgClothCordMasks(',
      'vec3 sgClothApplyCord(',
      'vec3 sgClothCarpetGalloon(',
      'vec3 sgClothOrnament(',
    ])
      expect(clothShader.fragmentShader, symbol).toContain(symbol);
    expect(clothShader.fragmentShader).not.toContain('sgClothBand');
    expect(clothShader.fragmentShader).toContain('vec2 px = abs( dx ) + abs( dy );');
    expect(clothShader.fragmentShader).toContain('if ( role > 0.50000 && role < 3.50000 )');
    expect(clothShader.fragmentShader).toContain(
      'return sgClothCarpetGalloon( albedo, uv, px.y );',
    );
    expect(clothShader.fragmentShader).toContain('uniform sampler2D lmB;');
    expect(clothShader.fragmentShader).toContain('textureLod');
    expect(clothShader.fragmentShader).not.toContain('#include <lights_fragment_maps>');

    // Derivatives are taken once from the continuous metric uv before dispatch; the albedo
    // edit sits after color_fragment and before the lighting/normal setup.
    const dx = '\thighp vec2 sgClothDx = dFdx( vSgClothUv );';
    const dy = '\thighp vec2 sgClothDy = dFdy( vSgClothUv );';
    const call =
      '\tdiffuseColor.rgb = sgClothOrnament( diffuseColor.rgb, vSgClothRole, vSgClothUv, sgClothDx, sgClothDy );';
    const colorAt = clothShader.fragmentShader.indexOf('#include <color_fragment>');
    const dxAt = clothShader.fragmentShader.indexOf(dx);
    const dyAt = clothShader.fragmentShader.indexOf(dy);
    const at = clothShader.fragmentShader.indexOf(call);
    expect(dxAt).toBeGreaterThan(colorAt);
    expect(dyAt).toBeGreaterThan(dxAt);
    expect(at).toBeGreaterThan(dyAt);
    expect(at).toBeLessThan(clothShader.fragmentShader.indexOf('#include <roughnessmap_fragment>'));
    expect(clothShader.fragmentShader.split(call)).toHaveLength(2);
    expect(clothShader.fragmentShader.split(dx)).toHaveLength(2);
    expect(clothShader.fragmentShader.split(dy)).toHaveLength(2);

    for (const other of [marble, gilt]) {
      const shader = compile(other);
      expect(shader.vertexShader).not.toContain('sgCloth');
      expect(shader.fragmentShader).not.toContain('sgCloth');
      expect(shader.fragmentShader).not.toContain('CarpetGalloon');
      expect(shader.fragmentShader).toContain('uniform sampler2D lmB;');
    }
  });

  it('composes whatever base hook and key the material already carries', () => {
    const material = new THREE.MeshStandardMaterial({ name: 'throne-cloth' });
    material.onBeforeCompile = (shader) => {
      // The carried base is a charted hook: sgState + the single-chart plate read.
      shader.fragmentShader =
        'uniform vec3 sgState;\n' +
        shader.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n\t// base-slot-marker')
          .replace(
            '#include <lights_fragment_maps>',
            '\tvec3 lightMapIrradiance = lmpRead(lightMap, sgP, sgRc) * lightMapIntensity;',
          );
    };
    material.customProgramCacheKey = () => 'base-slot-key';
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    installClothOrnament(root);
    expect(material.customProgramCacheKey()).toBe('base-slot-key|sg-cloth');
    const shader = compile(material);
    expect(shader.fragmentShader).toContain('// base-slot-marker');
    expect(shader.fragmentShader).toContain('sgClothOrnament(');
  });

  it('clears on disposeTechnique and re-enters without compounding the hook or key', () => {
    const { root, materials } = roomRoot(['throne-cloth', 'wall-marble']);
    const [cloth, marble] = materials as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installClothOrnament(root);
    expect(cloth.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-cloth');

    disposeTechnique('st-george');
    expect(cloth.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
    expect(cloth.customProgramCacheKey).toBe(THREE.Material.prototype.customProgramCacheKey);
    expect(marble.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);

    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installClothOrnament(root);
    expect(cloth.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-cloth');
    const shader = compile(cloth);
    expect(shader.fragmentShader.split('float sgClothCover(')).toHaveLength(2);
    expect(shader.fragmentShader.split('diffuseColor.rgb = sgClothOrnament(')).toHaveLength(2);
    expect(shader.vertexShader).toContain('in highp vec3 sgCloth;');
  });

  it('throws loud if the standard shader anchors are missing', () => {
    const material = new THREE.MeshStandardMaterial({ name: 'throne-cloth' });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = 'void main() {}';
      shader.fragmentShader = 'void main() {}';
    };
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    installClothOrnament(root);
    expect(() => compile(material)).toThrow(/cloth ornament anchors/);
  });
});
