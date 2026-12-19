// tests/st-george-daylight.test.ts
// Light round head 2: the St George receiver daylight field — receiver-only program
// specialisation, the cloth owner composition, shared state/source derivation, the metal
// specular return, anchors, and teardown/re-entry without compounding the hook.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CLOTH_ORNAMENT_CACHE_SUFFIX,
  installClothOrnament,
} from '../rooms/st-george/cloth-material';
import {
  DAYLIGHT_CACHE_SUFFIX,
  installDaylight,
  SG_DAYLIGHT,
  SG_LUMINANCE,
} from '../rooms/st-george/daylight';
import {
  installOpenings,
  OPENINGS_CACHE_SUFFIX,
  SG_OPENINGS,
  SG_ROOM,
  WINDOW_MATERIAL_NAME,
} from '../rooms/st-george/openings';
import { applyTechnique, applyWeights, disposeTechnique } from '../src/assets/blend-gl';
import type { RoomLedger, StateId } from '../src/world/registry';

const ledger = { register: vi.fn(), release: vi.fn() } as unknown as RoomLedger;
const noRenderer = {} as THREE.WebGLRenderer;
const WHITE = { day: 1, dusk: 1, nightChandeliers: 1 } as const;
const STATES: readonly StateId[] = ['day', 'dusk', 'nightChandeliers'];
const FLAME = 'chandelier-flame';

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

const IRRADIANCE_CALL =
  '\n\tlightMapIrradiance = sgDaylightIrradiance( lightMapIrradiance, sgState, vSgWorld, normalize( vSgWorldN ) );';
const SPECULAR_CALL =
  '\n\tradiance += sgDaylightSpecular( sgState, vSgWorld, normalize( vSgWorldN ), normalize( cameraPosition - vSgWorld ) ) * material.metalness;';

const expectReceiverProgram = (shader: Shader): void => {
  const { vertexShader: vs, fragmentShader: fs } = shader;
  expect(vs).toContain('out highp vec3 vSgWorld;');
  expect(vs).toContain('out highp vec3 vSgWorldN;');
  expect(vs).toContain('vSgWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
  expect(vs).toContain('vSgWorldN = normalize( mat3( modelMatrix ) * normal );');
  expect(fs).toContain('in highp vec3 vSgWorld;');
  expect(fs).toContain('in highp vec3 vSgWorldN;');
  expect(fs).toContain('uniform vec3 sgState;');
  expect(fs).toContain('void sgDaylightGeometry(');
  expect(fs).toContain('float sgDaylightLobe(');
  expect(fs).toContain('float sgBankDiffuse(');
  expect(fs).toContain('vec3 sgDaylightIrradiance(');
  expect(fs).toContain('float sgDaylightSpecLobe(');
  expect(fs).toContain('vec3 sgDaylightSpecular(');
};

describe('St George daylight — receiver specialisation and cloth owner composition', () => {
  afterEach(() => disposeTechnique('st-george'));

  it('patches charted receivers only, keeps emitters and the cloth owner untouched, and composes keys', () => {
    const names = [
      WINDOW_MATERIAL_NAME,
      FLAME,
      'throne-cloth',
      'wall-marble',
      'column-marble',
      'ceiling',
      'parquet',
      'ornament-parquet',
      'relief',
      'capital-gilt',
      'balcony-gilt',
      'ornament-gilt',
      'throne-gilt',
      'eagle-plate',
      'chandelier-gilt',
      'balcony-stone',
      'throne-stone',
    ];
    const { root, materials } = roomRoot(names);
    const material = (name: string) => materials[names.indexOf(name)] as THREE.MeshStandardMaterial;
    const pane = material(WINDOW_MATERIAL_NAME);
    const flame = material(FLAME);
    const cloth = material('throne-cloth');
    const marble = material('wall-marble');
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installOpenings(root);
    installClothOrnament(root);
    const before = {
      paneHook: pane.onBeforeCompile,
      flameHook: flame.onBeforeCompile,
      clothHook: cloth.onBeforeCompile,
      paneKey: pane.customProgramCacheKey(),
      flameKey: flame.customProgramCacheKey(),
      clothKey: cloth.customProgramCacheKey(),
    };
    const baseKey = marble.customProgramCacheKey();
    installDaylight(root);

    // Each named continuation lands on its own cache key; the two wood slots share one.
    expect(marble.customProgramCacheKey()).toBe(`${baseKey}|${DAYLIGHT_CACHE_SUFFIX}:wall`);
    expect(marble.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight:wall');
    expect(material('column-marble').customProgramCacheKey()).toBe(
      'zimny-sg-chart-v2-a|sg-daylight:shaft',
    );
    expect(material('ceiling').customProgramCacheKey()).toBe(
      'zimny-sg-chart-v2-a|sg-daylight:ceiling',
    );
    expect(material('parquet').customProgramCacheKey()).toBe(
      'zimny-sg-chart-v2-a|sg-daylight:wood',
    );
    expect(material('ornament-parquet').customProgramCacheKey()).toBe(
      material('parquet').customProgramCacheKey(),
    );
    expect(material('relief').customProgramCacheKey()).toBe(
      'zimny-sg-chart-v2-a|sg-daylight:relief',
    );
    const giltNames = [
      'capital-gilt',
      'balcony-gilt',
      'ornament-gilt',
      'throne-gilt',
      'eagle-plate',
      'chandelier-gilt',
    ];
    for (const name of giltNames)
      expect(material(name).customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight:gilt');
    // The residual ordinary stone keeps the unsuffixed continuation.
    for (const name of ['balcony-stone', 'throne-stone'])
      expect(material(name).customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight');
    // The wall, shaft and plain ceiling specialisations cannot collide.
    expect(
      new Set([
        marble.customProgramCacheKey(),
        material('column-marble').customProgramCacheKey(),
        material('ceiling').customProgramCacheKey(),
        material('parquet').customProgramCacheKey(),
        material('relief').customProgramCacheKey(),
        material('capital-gilt').customProgramCacheKey(),
        material('balcony-stone').customProgramCacheKey(),
      ]).size,
    ).toBe(7);
    expect(pane.customProgramCacheKey()).toBe(`${baseKey}|${OPENINGS_CACHE_SUFFIX}`);
    expect(flame.customProgramCacheKey()).toBe(baseKey);
    expect(cloth.customProgramCacheKey()).toBe(`${baseKey}|${CLOTH_ORNAMENT_CACHE_SUFFIX}`);
    expect(cloth.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-cloth');
    // The daylight installer leaves the emitters and the cloth owner's hook untouched.
    expect(pane.onBeforeCompile).toBe(before.paneHook);
    expect(flame.onBeforeCompile).toBe(before.flameHook);
    expect(cloth.onBeforeCompile).toBe(before.clothHook);
    expect(pane.customProgramCacheKey()).toBe(before.paneKey);
    expect(flame.customProgramCacheKey()).toBe(before.flameKey);
    expect(cloth.customProgramCacheKey()).toBe(before.clothKey);

    const marbleShader = compile(marble);
    expectReceiverProgram(marbleShader);
    const marbleFs = marbleShader.fragmentShader;
    expect(marbleFs.startsWith('#define SG_DL_WALL 1\n')).toBe(true);
    // The merged-lattice footprint helper is guarded by the wall-only define.
    expect(marbleFs).toMatch(/#ifdef SG_DL_WALL\nfloat sgGlassFootprint\( vec3 p \)[\s\S]*?#endif/);
    expect(marbleFs).toContain('float glass = sgGlassFootprint( p );');
    expect(marbleFs.split(IRRADIANCE_CALL)).toHaveLength(2);
    expect(marbleFs.split(SPECULAR_CALL)).toHaveLength(1);
    const read = marbleFs.indexOf(
      'vec3 lightMapIrradiance = lmpRead(lightMap, sgP, sgRc) * lightMapIntensity;',
    );
    const call = marbleFs.indexOf(IRRADIANCE_CALL);
    expect(read).toBeGreaterThanOrEqual(0);
    expect(call).toBeGreaterThan(read);
    expect(call).toBeLessThan(marbleFs.indexOf('#include <lights_fragment_end>'));
    // The stock environment blocks stay intact beside the chart read.
    expect(marbleFs).toContain('getIBLIrradiance( geometryNormal )');
    expect(marbleFs).toContain('radiance += iblRadiance;');

    // Non-gilt receivers get their own define and no second geometry call for zero specular.
    for (const [name, define] of [
      ['column-marble', 'SHAFT'],
      ['ceiling', 'CEILING'],
      ['parquet', 'WOOD'],
      ['ornament-parquet', 'WOOD'],
      ['relief', 'RELIEF'],
      ['balcony-stone', ''],
    ] as const) {
      const shader = compile(material(name));
      expectReceiverProgram(shader);
      const fs = shader.fragmentShader;
      if (define) expect(fs.startsWith(`#define SG_DL_${define} 1\n`)).toBe(true);
      else expect(fs.startsWith('in highp vec3 vSgWorld;')).toBe(true);
      expect(fs).not.toContain('#define SG_DL_WALL 1\n');
      expect(fs.split(IRRADIANCE_CALL)).toHaveLength(2);
      expect(fs.split(SPECULAR_CALL)).toHaveLength(1);
    }

    // Only the six gilt programs emit the metallic specular return.
    for (const name of giltNames) {
      const shader = compile(material(name));
      expectReceiverProgram(shader);
      const fs = shader.fragmentShader;
      expect(fs.startsWith('#define SG_DL_GILT 1\n')).toBe(true);
      expect(fs.split(IRRADIANCE_CALL)).toHaveLength(2);
      expect(fs.split(SPECULAR_CALL)).toHaveLength(2);
      expect(fs).toContain('material.metalness');
    }

    // The cloth program receives the same field through its existing owner (no third hook).
    const clothShader = compile(cloth);
    expectReceiverProgram(clothShader);
    expect(clothShader.fragmentShader.startsWith('#define SG_DL_CLOTH 1\n')).toBe(true);
    expect(clothShader.fragmentShader).toContain('sgClothOrnament(');
    expect(clothShader.fragmentShader).not.toContain('sgOpenings');
    expect(clothShader.fragmentShader.split(SPECULAR_CALL)).toHaveLength(1);

    // Emitters keep their own programs without the receiver daylight code.
    const paneShader = compile(pane);
    expect(paneShader.fragmentShader).toContain('sgOpeningsTint(');
    expect(paneShader.fragmentShader).not.toContain('sgDaylight');
    expect(compile(flame).fragmentShader).not.toContain('sgDaylight');
  });

  it('carries the shared raw state mixture in both dual and single chart reads', () => {
    const { root, materials } = roomRoot(['wall-marble']);
    const [marble] = materials as [THREE.MeshStandardMaterial];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installDaylight(root);
    const dual = compile(marble);
    expectReceiverProgram(dual);
    expect(dual.fragmentShader).toContain('uniform sampler2D lmB;');
    expect(dual.fragmentShader.split(IRRADIANCE_CALL)).toHaveLength(2);
    expect(dual.fragmentShader.split(SPECULAR_CALL)).toHaveLength(1);
    const state = dual.uniforms.sgState?.value;
    expect(state).toBeInstanceOf(THREE.Vector3);
    if (!(state instanceof THREE.Vector3)) throw new Error('expected shared sgState vector');
    applyWeights('st-george', { day: 0.6, dusk: 0.4, nightChandeliers: 0 });
    expect(state.toArray()).toEqual([0.6, 0.4, 0]);
    applyWeights('st-george', { day: 0, dusk: 0, nightChandeliers: 1 });
    expect(state.toArray()).toEqual([0, 0, 1]);

    disposeTechnique('st-george');
    applyTechnique('b-discrete', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installDaylight(root);
    const discrete = compile(marble);
    expectReceiverProgram(discrete);
    expect(discrete.fragmentShader.split(IRRADIANCE_CALL)).toHaveLength(2);
    expect(discrete.fragmentShader.split(SPECULAR_CALL)).toHaveLength(1);
    expect(discrete.fragmentShader).not.toContain('uniform sampler2D lmB;');
    expect(discrete.fragmentShader).toContain('uniform vec3 sgState;');
  });

  it('clears on disposeTechnique and re-enters without compounding the hook or key', () => {
    const { root, materials } = roomRoot(['wall-marble', 'throne-cloth', 'capital-gilt']);
    const [marble, cloth, gilt] = materials as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installClothOrnament(root);
    installDaylight(root);
    const first = compile(marble);
    expect(first.fragmentShader.split(IRRADIANCE_CALL)).toHaveLength(2);
    expect(marble.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight:wall');
    expect(gilt.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight:gilt');
    expect(cloth.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-cloth');
    expect(compile(cloth).fragmentShader.split(IRRADIANCE_CALL)).toHaveLength(2);

    disposeTechnique('st-george');
    expect(marble.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
    expect(marble.customProgramCacheKey).toBe(THREE.Material.prototype.customProgramCacheKey);
    expect(cloth.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
    expect(cloth.customProgramCacheKey).toBe(THREE.Material.prototype.customProgramCacheKey);
    expect(gilt.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
    expect(gilt.customProgramCacheKey).toBe(THREE.Material.prototype.customProgramCacheKey);

    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installClothOrnament(root);
    installDaylight(root);
    expect(marble.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight:wall');
    expect(gilt.customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight:gilt');
    const second = compile(marble);
    expect(second.fragmentShader.split(IRRADIANCE_CALL)).toHaveLength(2);
    expect(second.fragmentShader.split(SPECULAR_CALL)).toHaveLength(1);
    expect(second.vertexShader.split('out highp vec3 vSgWorld;')).toHaveLength(2);
    expect(second.fragmentShader.split('vec3 sgDaylightIrradiance(')).toHaveLength(2);
    expect(compile(gilt).fragmentShader.split(SPECULAR_CALL)).toHaveLength(2);
    expect(compile(cloth).fragmentShader.split(IRRADIANCE_CALL)).toHaveLength(2);
  });

  it('charts the receiver field against the shared room and source conventions', () => {
    expect(SG_DAYLIGHT.bank.wallZ0).toBe(SG_ROOM.wallZ0);
    expect(SG_DAYLIGHT.bank.wallZ1).toBe(SG_ROOM.wallZ1);
    expect(SG_DAYLIGHT.bank.midX).toBe((SG_ROOM.x0 + SG_ROOM.x1) / 2);
    expect(SG_DAYLIGHT.bank.halfX).toBe((SG_ROOM.x1 - SG_ROOM.x0) / 2);
    expect(SG_DAYLIGHT.bank.y).toBeGreaterThan(SG_OPENINGS.lowerCentreY);
    expect(SG_DAYLIGHT.bank.y).toBeLessThan(SG_OPENINGS.upperCentreY);
    expect(SG_DAYLIGHT.fixture.z).toBe(SG_ROOM.axisZ);
    expect(SG_DAYLIGHT.fixture.firstX).toBe(SG_ROOM.x0 + 0.5 * SG_OPENINGS.bayPitch);
    expect(SG_DAYLIGHT.fixture.period).toBe(2 * SG_OPENINGS.bayPitch);
    expect(SG_DAYLIGHT.bank.weightZ0).toBeGreaterThan(SG_DAYLIGHT.bank.weightZ1);
    expect(SG_DAYLIGHT.bank.weightZ1).toBeGreaterThan(0);
    expect(SG_DAYLIGHT.returnFloor).toBeGreaterThan(0);
    expect(SG_DAYLIGHT.returnFloor).toBeLessThan(1);
    expect(SG_DAYLIGHT.wrap).toBeGreaterThan(0);
    expect(SG_DAYLIGHT.wrap).toBeLessThan(1);
    expect(SG_LUMINANCE[0] + SG_LUMINANCE[1] + SG_LUMINANCE[2]).toBeCloseTo(1, 6);

    // The old half-point constants stay pinned as the reference for local availability.
    expect(SG_DAYLIGHT.knee).toEqual({ day: 0.68, dusk: 0.12, nightChandeliers: 0.12 });
    for (const state of STATES) {
      expect(SG_DAYLIGHT.balance[state]).toBeGreaterThan(0);
      expect(SG_DAYLIGHT.balance[state]).toBeLessThan(1);
      expect(SG_DAYLIGHT.knee[state]).toBeGreaterThan(0);
    }
    const s = SG_DAYLIGHT.source;
    // Cool daylight sources stay cooler than neutral and recede through dusk into night.
    for (const cool of [s.coolDay, s.coolDusk, s.coolNight]) {
      expect(cool[2]).toBeGreaterThan(cool[0]);
      expect(cool[1]).toBeGreaterThan(0);
    }
    expect(s.coolDay[0]).toBeGreaterThan(s.coolDusk[0]);
    expect(s.coolDusk[0]).toBeGreaterThan(s.coolNight[0]);
    // Warm evening fixture and interior return carry the room's wood/gold warmth.
    for (const warm of [s.fixtureDusk, s.fixtureNight, s.returnDay, s.returnDusk, s.returnNight]) {
      expect(warm[0]).toBeGreaterThan(warm[2]);
      expect(warm[1]).toBeGreaterThan(0);
    }
    expect(s.fixtureNight[0]).toBeGreaterThan(s.fixtureDusk[0]);
    expect(SG_DAYLIGHT.specularCool).toBeGreaterThan(0);
    expect(SG_DAYLIGHT.specularWarm).toBeGreaterThan(0);
  });

  it('specialises the white-receiver availability curve by receiving material', () => {
    const names = [
      'wall-marble',
      'column-marble',
      'ceiling',
      'parquet',
      'relief',
      'capital-gilt',
      'throne-cloth',
    ];
    const { root, materials } = roomRoot(names);
    const material = (name: string) => materials[names.indexOf(name)] as THREE.MeshStandardMaterial;
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installClothOrnament(root);
    installDaylight(root);
    const shader = (name: string) => compile(material(name)).fragmentShader;

    for (const [name, define] of [
      ['wall-marble', 'SG_DL_WALL'],
      ['column-marble', 'SG_DL_SHAFT'],
      ['ceiling', 'SG_DL_CEILING'],
      ['parquet', 'SG_DL_WOOD'],
      ['relief', 'SG_DL_RELIEF'],
      ['capital-gilt', 'SG_DL_GILT'],
      ['throne-cloth', 'SG_DL_CLOTH'],
    ] as const) {
      const fs = shader(name);
      expect(fs.startsWith(`#define ${define} 1\n`)).toBe(true);
      // The white stone availability curve is guarded off wood, gilt and cloth; those
      // materials keep their own continuation instead of sharing one admission rule.
      expect(fs).toContain(
        '#if !defined( SG_DL_WOOD ) && !defined( SG_DL_GILT ) && !defined( SG_DL_CLOTH )',
      );
      expect(fs).toContain('float availability = rawY * baseBalance / max( knees, 0.0001 );');
      expect(fs).toContain('float stoneMask = smoothstep( 0.18, 1.44, availability );');
      expect(fs).toContain('mask = mix( mask, stoneMask, 0.80 );');
      expect(fs).toContain('float knees = dot( w, vec3( 0.68000, 0.12000, 0.12000 ) );');
    }
    expect(shader('parquet')).toContain(
      'field = 0.085 * w.x * dayField + 0.32 * w.y * duskField + 0.52 * w.z * nightField;',
    );
    expect(shader('capital-gilt')).toContain(
      'float ground = smoothstep( 0.58, 0.96, -nn.y ) * smoothstep( 18.75, 19.70, p.y );',
    );
    expect(shader('relief')).toContain('base += 0.30 * w.x * plate;');
    expect(shader('throne-cloth')).toContain(
      'mask = smoothstep( 0.0, 2.0 * knees, rawY * clothBalance );',
    );
  });

  it('throws loud if the standard shader anchors are missing', () => {
    const cases = [
      ['void main() {}', 'void main() {}'],
      ['#include <uv_vertex>', 'uniform vec3 sgState;\nvoid main() {}'],
    ] as const;
    for (const [vertexShader, fragmentShader] of cases) {
      const material = new THREE.MeshStandardMaterial({ name: 'wall-marble' });
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = vertexShader;
        shader.fragmentShader = fragmentShader;
      };
      const root = new THREE.Group();
      root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
      installDaylight(root);
      expect(() => compile(material)).toThrow(/daylight anchors/);
    }
  });
});
