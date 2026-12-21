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
const OUTGOING_LINE = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
const PARQUET_CALL =
  '\n\toutgoingLight += sgParquetReturn( cameraPosition, vSgWorld, normalize( vSgWorldN ), sgState );';
const ff = (value: number): string => value.toFixed(5);
const v3 = (rgb: readonly number[]): string => `vec3( ${rgb.map(ff).join(', ')} )`;
const pierLight = (a: {
  day: readonly number[];
  dusk: readonly number[];
  nightChandeliers: readonly number[];
}): string => `( w.x * ${v3(a.day)} + w.y * ${v3(a.dusk)} + w.z * ${v3(a.nightChandeliers)} )`;
const pierExchange = (): string => {
  const pier = SG_DAYLIGHT.innerPier;
  return [
    '  vec4 sh = sgShaftSolve( p, n );',
    '  if ( sh.w > 0.5 ) nn = normalize( vec3( p.x - sh.x, 0.0, p.z - sh.y ) );',
    '  else if ( nn.x < -0.999 && abs( p.x - 137.78750 ) < 0.002',
    `         && abs( abs( p.z - ${ff(SG_ROOM.axisZ)} ) - 3.93125 ) < 0.355`,
    '         && p.y > 10.32000 && p.y < 16.35000 ) {',
    `    float pierNorth = step( ${ff(SG_ROOM.axisZ)}, p.z );`,
    `    vec3 pierLow = mix( ${pierLight(pier.south.low)}, ${pierLight(pier.north.low)}, pierNorth );`,
    `    vec3 pierMid = mix( ${pierLight(pier.south.middle)}, ${pierLight(pier.north.middle)}, pierNorth );`,
    `    vec3 pierHigh = mix( ${pierLight(pier.south.high)}, ${pierLight(pier.north.high)}, pierNorth );`,
    '    float h = ( smoothstep( 10.32000, 16.35000, p.y ) - 0.5 ) * ( 54.0 / 23.0 );',
    '    vec3 pierOpen = pierMid + 0.5 * h * ( pierHigh - pierLow',
    '                  + h * ( pierHigh + pierLow - 2.0 * pierMid ) );',
    '    float pierFree = smoothstep( 10.36000, 10.68000, p.y )',
    '                   * ( 1.0 - smoothstep( 15.55000, 16.25000, p.y ) );',
    `    plate = mix( plate, pierOpen, ${ff(pier.strength)} * pierFree );`,
    '  }',
  ].join('\n');
};
const recessExchange = (): string => {
  const { open, lintelReach, sideReach, lowReach, chairRadiusZ, chairRadiusY } = SG_DAYLIGHT.recess;
  return [
    '#ifdef SG_DL_CLOTH',
    '  // canopy-back/front only: replace its drawing before both base and availability.',
    '  if ( nn.x < -0.999 && abs( p.x - 137.00000 ) < 0.002',
    `       && abs( p.z - ${ff(SG_ROOM.axisZ)} ) < 2.42900`,
    '       && p.y > 10.59900 && p.y < 15.20100 ) {',
    `    float recessZ = p.z - ${ff(SG_ROOM.axisZ)};`,
    '    float recessAcross = recessZ / 2.42857;',
    `    float lintelShade = 1.0 - smoothstep( -0.10, ${ff(lintelReach)}, 15.0 - p.y );`,
    `    float returnShade = 1.0 - smoothstep( 0.0, ${ff(sideReach)}, 2.42857 - abs( recessZ ) );`,
    `    float lowShade = 1.0 - smoothstep( 0.0, ${ff(lowReach)}, p.y - 10.6 );`,
    '',
    '    // A single rounded fall about the chair back, mostly hidden by the chair.',
    '    // Lateral radius: half-width 0.50 m plus 1.44 times its 0.50 m gap.',
    `    vec2 chairQ = vec2( recessZ / ${ff(chairRadiusZ)}, ( p.y - 11.73 ) / ${ff(chairRadiusY)} );`,
    '    float chairShade = max( 0.0, 1.0 - dot( chairQ, chairQ ) );',
    '    chairShade *= chairShade;',
    '',
    '    float recessDay = ( 1.0 - 0.72 * lintelShade )',
    '                    * ( 1.0 - ( 0.22 + 0.045 * recessAcross ) * returnShade )',
    '                    * ( 1.0 - 0.14 * lowShade )',
    '                    * ( 1.0 - ( 0.40 + 0.065 * recessZ ) * chairShade );',
    '    float recessEvening = ( 1.0 - 0.70 * lintelShade )',
    '                        * ( 1.0 - 0.16 * returnShade )',
    '                        * ( 1.0 - 0.10 * lowShade )',
    '                        * ( 1.0 - 0.23 * chairShade );',
    `    plate = w.x * ${v3(open.day)} * recessDay`,
    `          + ( w.y * ${v3(open.dusk)}`,
    `            + w.z * ${v3(open.nightChandeliers)} ) * recessEvening;`,
    '  }',
    '#endif',
  ].join('\n');
};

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
  expect(fs).toContain('vec2 sgDaylightPassage(');
  expect(fs).toContain('vec3 sgDaylightIrradiance(');
  expect(fs).toContain('vec3 sgDaylightSpecLobe(');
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
    const ordinaryGiltNames = [
      'capital-gilt',
      'balcony-gilt',
      'ornament-gilt',
      'throne-gilt',
      'eagle-plate',
    ];
    const giltNames = [...ordinaryGiltNames, 'chandelier-gilt'];
    for (const name of ordinaryGiltNames)
      expect(material(name).customProgramCacheKey()).toBe('zimny-sg-chart-v2-a|sg-daylight:gilt');
    // Chandelier is a compile-time specialisation within gilt, not a new metallic family.
    expect(material('chandelier-gilt').customProgramCacheKey()).toBe(
      'zimny-sg-chart-v2-a|sg-daylight:chandelier',
    );
    expect(material('chandelier-gilt').customProgramCacheKey()).toBe(
      `${baseKey}|${DAYLIGHT_CACHE_SUFFIX}:chandelier`,
    );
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

    // Second taste batch, B: dayKey/dayFill are additional daytime factors on k0/k1.
    // The raw bankField stays the input to the evening diffuse terms; only dayField uses dayBank.
    expect(marbleFs).toContain('float bankField = b0 + b1;');
    expect(marbleFs).toContain('float dayBank = bankField;');
    expect(marbleFs).toContain(
      '#ifndef SG_DL_WOOD\n  float upright = 1.0 - abs( nn.y );\n  float turn = 1.0 - nn.y * nn.y;\n#ifdef SG_DL_WALL\n  turn = nn.x * nn.x;\n#endif',
    );
    expect(marbleFs).toContain('float k0 = b0 * mix( 1.0, 1.26000, turn );');
    expect(marbleFs).toContain('float k1 = b1 * mix( 1.0, 0.82000, turn );');
    expect(marbleFs).toContain('dayBank = k0 + k1;');
    expect(marbleFs).toContain('float side = clamp( ( 14.50000 - p.z ) / 4.0, -1.0, 1.0 );');
    // Marble-turn tune: true shaft sides transfer equal-and-opposite unweighted bank
    // weights (Z1 -> Z0), gated by sh.w, with a north/south row choice and a south-only
    // end release; the non-side continuation keeps its original signed preference.
    const shShaft = SG_DAYLIGHT.shaft;
    expect(marbleFs).toContain(
      '#ifdef SG_DL_SHAFT\n' +
        '  float preference = 0.58 * side * near;\n' +
        '  dayBank = 1.23 * ( dayBank + preference * ( k0 - k1 ) );\n' +
        `  float shaftEnd = abs( ( sh.x - ${ff(SG_DAYLIGHT.bank.midX)} ) / ${ff(SG_DAYLIGHT.bank.halfX)} );\n` +
        `  float southKeep = 1.0 - smoothstep( ${ff(shShaft.southRelease.start)}, ${ff(shShaft.southRelease.end)}, shaftEnd );\n` +
        `  float shaftTransfer = mix( ${ff(shShaft.dayTransfer.north)}, ${ff(shShaft.dayTransfer.south)} * southKeep, 0.5 + 0.5 * side );\n` +
        `  float shaftAcross = b0 / ${ff(SG_DAYLIGHT.bank.weightZ0)} - b1 / ${ff(SG_DAYLIGHT.bank.weightZ1)};\n` +
        '  dayBank += sh.w * 1.23 * shaftTransfer * shaftAcross;\n' +
        '#elif !defined( SG_DL_WALL ) && !defined( SG_DL_CLOTH )',
    );
    expect(marbleFs).toContain('dayBank += 0.24 * side * near * ( k0 - k1 ) * upright;');
    const fieldDefs = marbleFs.slice(
      marbleFs.indexOf('float bankField = b0 + b1;'),
      marbleFs.indexOf('float baseBalance'),
    );
    expect(fieldDefs).toContain('* dayBank +');
    const eveningDefs = fieldDefs.slice(fieldDefs.indexOf('vec3 duskField'));
    expect(eveningDefs.match(/\* near \* bankField/g)).toHaveLength(2);
    expect(eveningDefs).not.toContain('dayBank');

    // Second taste batch, C/D: analytic upper/end passage, world-space and wood-excluded,
    // applied to the local irradiance after base + field * mask and before the lattice.
    expect(marbleFs).toMatch(
      /#ifndef SG_DL_WOOD\nvec2 sgDaylightPassage\( vec3 p, vec3 n \) \{[\s\S]*?\n\}\n#endif/,
    );
    const passageDef = marbleFs.slice(
      marbleFs.indexOf('vec2 sgDaylightPassage('),
      marbleFs.indexOf('#ifdef SG_DL_WALL\nfloat sgGlassFootprint('),
    );
    expect(passageDef).toContain(`float d0 = p.z - ${ff(SG_ROOM.wallZ0)};`);
    expect(passageDef).toContain(`float d1 = ${ff(SG_ROOM.wallZ1)} - p.z;`);
    expect(passageDef).toContain(`float a0 = ${ff(25)} / ( ${ff(25)} + d0 * d0 );`);
    expect(passageDef).toContain(`float a1 = ${ff(25)} / ( ${ff(25)} + d1 * d1 );`);
    expect(passageDef).toContain('float broad = a0 + a1 - 0.52;');
    expect(passageDef).toContain('float across = a0 - a1;');
    expect(passageDef).toContain(
      `float tx = abs( ( p.x - ${ff(SG_DAYLIGHT.bank.midX)} ) / ${ff(SG_DAYLIGHT.bank.halfX)} );`,
    );
    expect(passageDef).toContain('float ends = smoothstep( 0.48, 0.94, tx );');
    expect(passageDef).toContain(
      `float high = smoothstep( ${ff(SG_OPENINGS.upperCentreY - 0.65)}, ${ff(SG_ROOM.ceilingY - 0.3)}, p.y );`,
    );
    expect(passageDef).toContain('float soffit = high * smoothstep( 0.24, 0.92, -n.y );');
    expect(passageDef).toContain('float top = 0.34 * broad + 0.095 * across - 0.075 * ends;');
    // Third taste batch, B: cloth-only upright squared-sine blend and the signed sweep.
    expect(passageDef).toContain(
      'float face = n.x * n.x;\n' +
        '#ifdef SG_DL_CLOTH\n' +
        '  face = mix( face, 1.0 - n.y * n.y, 0.42 );\n' +
        '#endif\n' +
        '  float sweep = across * inversesqrt( 0.0625 + across * across );\n' +
        '  float traverse = 0.16 * across + 0.22 * sweep + 0.035 * broad;\n' +
        '  float endLight = ends * face * traverse;',
    );
    expect(passageDef).toContain('return vec2( soffit * top, ( 1.0 - soffit ) * endLight );');
    const passageCall = marbleFs.indexOf('  vec2 passage = sgDaylightPassage( p, nn );');
    expect(passageCall).toBeGreaterThan(0);
    expect(marbleFs.slice(passageCall - '#ifndef SG_DL_WOOD\n'.length, passageCall)).toBe(
      '#ifndef SG_DL_WOOD\n',
    );
    expect(marbleFs).toContain('  passage.y *= 0.35;');
    expect(marbleFs).toContain('  passage.y *= 2.55;');
    expect(marbleFs).toContain('  passage.x *= mix( 0.60, 1.0, ground );');
    expect(marbleFs).toContain('  passage.y *= 0.60;');
    expect(marbleFs).toContain('float openLight = w.x * mask;');
    const dayTint = SG_PANE_TINT.day;
    const dayLum =
      SG_LUMINANCE[0] * dayTint[0] + SG_LUMINANCE[1] * dayTint[1] + SG_LUMINANCE[2] * dayTint[2];
    const unitCoolDay = dayTint.map((v) => 1 - 0.22 + (0.22 * v) / dayLum);
    expect(marbleFs).toContain(`vec3 daylightWhite = ${v3(unitCoolDay)};`);
    expect(marbleFs).toContain('vec3 topLight = mix( result, topY * daylightWhite, 0.72 );');
    expect(marbleFs).toContain(
      'result += openLight * ( passage.x * topLight + passage.y * result );',
    );
    expect(passageCall).toBeLessThan(marbleFs.indexOf('float glass = sgGlassFootprint( p );'));

    // Second taste batch, E: relief neutralisation uses the current relief base luminance.
    expect(marbleFs).toContain('base += 0.30 * w.x * plate;');
    expect(marbleFs).toContain(
      `float reliefY = dot( base, vec3( ${SG_LUMINANCE.map(ff).join(', ')} ) );`,
    );
    expect(marbleFs).toContain('base = mix( base, vec3( reliefY ), 0.52 * w.x );');
    expect(marbleFs).toContain('field = 0.405 * w.x * dayField + 0.64 * eveningField;');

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
      expect(fs).not.toContain('#define SG_DL_CHANDELIER 1');
      expect(fs.split(IRRADIANCE_CALL)).toHaveLength(2);
      expect(fs.split(SPECULAR_CALL)).toHaveLength(1);
      if (define === 'WOOD') {
        // Head 3 parquet-return: the wood program alone carries the reflected-window
        // radiance function and its outgoing-radiance call, added before tone mapping.
        expect(fs).toContain('vec3 sgParquetReturn( vec3 eye, vec3 p, vec3 n, vec3 w ) {');
        expect(fs.split(PARQUET_CALL)).toHaveLength(2);
        expect(fs).toContain(`${OUTGOING_LINE}${PARQUET_CALL}`);
      } else {
        expect(fs).not.toContain('sgParquetReturn');
        expect(fs).not.toContain('outgoingLight += sgParquetReturn(');
      }
    }

    // Only the six gilt programs emit the metallic specular return; chandelier-gilt is the
    // shared standing/suspended compile-time specialisation within that same metallic family.
    expect(giltNames).toHaveLength(6);
    for (const name of giltNames) {
      const shader = compile(material(name));
      expectReceiverProgram(shader);
      const fs = shader.fragmentShader;
      expect(fs.split(IRRADIANCE_CALL)).toHaveLength(2);
      expect(fs.split(SPECULAR_CALL)).toHaveLength(2);
      expect(fs).toContain('material.metalness');
      expect(fs).not.toContain('sgParquetReturn');
      if (name === 'chandelier-gilt') {
        // Both active defines precede the shared field; the conditional text in DAYLIGHT_GLSL
        // is not an active define.
        expect(fs.startsWith('#define SG_DL_GILT 1\n#define SG_DL_CHANDELIER 1\n')).toBe(true);
        expect(fs.split('#define SG_DL_CHANDELIER 1')).toHaveLength(2);
        expect(fs.indexOf('#define SG_DL_CHANDELIER 1')).toBeLessThan(
          fs.indexOf('in highp vec3 vSgWorld;'),
        );
        expect(fs).toContain(
          '#ifdef SG_DL_CHANDELIER\n' +
            '  bool hanging = p.y > 14.92500;\n' +
            '  float daySpec = hanging\n' +
            '    ? dot( dayLobes.zy, vec2( 0.24000, 0.11000 ) )\n' +
            '    : dot( dayLobes.xy, vec2( 0.07000, 0.11000 ) );\n' +
            '#else\n' +
            '  float daySpec = dot( dayLobes.xy, vec2( 0.07000, 0.11000 ) );\n' +
            '#endif',
        );
      } else {
        expect(fs.startsWith('#define SG_DL_GILT 1\nin highp vec3 vSgWorld;')).toBe(true);
        expect(fs).not.toContain('#define SG_DL_CHANDELIER 1');
      }
    }

    // Fourth/fifth taste batches, B4/B5/C1: one daytime pair whose broad member is a smooth
    // shoulder on the suspended metal only, selected at the fixed empty-space height within
    // the shared chandelier-gilt program; evening glass and fixture lobes remain cubic.
    const giltFs = compile(material('capital-gilt')).fragmentShader;
    expect(giltFs).toContain('vec3 sgDaylightSpecLobe( vec3 r, vec3 v, float radius ) {');
    expect(giltFs).toContain('float s3 = s * s * s;');
    expect(giltFs).toContain('float s6 = s3 * s3;');
    expect(giltFs).toContain('float suspended = s * s * ( 3.0 - 2.0 * s );');
    expect(giltFs).toContain(
      'return vec3( s3, s6 * s6, suspended ) / ( 1.0 + r2 / ( radius * radius ) );',
    );
    expect(giltFs).toContain(
      '  vec3 s0 = 1.08000 * sgDaylightSpecLobe( r, v0, 60.00000 );\n' +
        '  vec3 s1 = 0.84000 * sgDaylightSpecLobe( r, v1, 60.00000 );\n' +
        '  vec3 dayLobes = 1.26000 * s0 + 0.82000 * s1;',
    );
    expect(giltFs).toContain(
      '#ifdef SG_DL_CHANDELIER\n' +
        '  bool hanging = p.y > 14.92500;\n' +
        '  float daySpec = hanging\n' +
        '    ? dot( dayLobes.zy, vec2( 0.24000, 0.11000 ) )\n' +
        '    : dot( dayLobes.xy, vec2( 0.07000, 0.11000 ) );\n' +
        '#else\n' +
        '  float daySpec = dot( dayLobes.xy, vec2( 0.07000, 0.11000 ) );\n' +
        '#endif',
    );
    expect(giltFs).toContain('float eveningSpec = 0.11500 * ( s0.x + s1.x );');
    expect(giltFs.split('float eveningSpec = 0.11500 * ( s0.x + s1.x );')).toHaveLength(2);
    expect(giltFs).toContain(
      `float fixSpec = sgDaylightSpecLobe( r, vFix, ${ff(SG_DAYLIGHT.fixture.radius)} ).x * fixMod;`,
    );
    const src = SG_DAYLIGHT.source;
    expect(giltFs).toContain(
      `return w.x * ${v3(src.coolDay)} * daySpec\n` +
        `       + ( w.y * ${v3(src.coolDusk)} + w.z * ${v3(src.coolNight)} ) * near * eveningSpec\n` +
        `       + 0.42000 * ( w.y * ${v3(src.fixtureDusk)} + w.z * ${v3(src.fixtureNight)} ) * fixSpec;`,
    );
    const lobeFn = giltFs.slice(
      giltFs.indexOf('vec3 sgDaylightSpecLobe('),
      giltFs.indexOf('vec3 sgDaylightSpecular('),
    );
    expect(lobeFn).not.toContain('pow(');

    // The cloth program receives the same field through its existing owner (no third hook).
    const clothShader = compile(cloth);
    expectReceiverProgram(clothShader);
    expect(clothShader.fragmentShader.startsWith('#define SG_DL_CLOTH 1\n')).toBe(true);
    expect(clothShader.fragmentShader).toContain('sgClothOrnament(');
    expect(clothShader.fragmentShader).not.toContain('sgOpenings');
    expect(clothShader.fragmentShader).not.toContain('#define SG_DL_CHANDELIER 1');
    expect(clothShader.fragmentShader).not.toContain('sgParquetReturn');
    expect(clothShader.fragmentShader.split(SPECULAR_CALL)).toHaveLength(1);

    // Emitters keep their own programs without the receiver daylight code.
    const paneShader = compile(pane);
    expect(paneShader.fragmentShader).toContain('sgOpeningsTint(');
    expect(paneShader.fragmentShader).not.toContain('sgDaylight');
    expect(paneShader.fragmentShader).not.toContain('sgParquetReturn');
    expect(paneShader.fragmentShader).not.toContain('#define SG_DL_CHANDELIER 1');
    expect(paneShader.fragmentShader.split(SPECULAR_CALL)).toHaveLength(1);
    const flameFs = compile(flame).fragmentShader;
    expect(flameFs).not.toContain('sgDaylight');
    expect(flameFs).not.toContain('sgParquetReturn');
    expect(flameFs).not.toContain('#define SG_DL_CHANDELIER 1');
    expect(flameFs.split(SPECULAR_CALL)).toHaveLength(1);
  });

  it('turns true shaft sides by the radial normal and state-calibrated fill on both consumers', () => {
    const { root, materials } = roomRoot(['wall-marble', 'column-marble']);
    const [marble, shaftMaterial] = materials as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installDaylight(root);
    const wallFs = compile(marble).fragmentShader;
    const shaftFs = compile(shaftMaterial).fragmentShader;
    expect(shaftFs.startsWith('#define SG_DL_SHAFT 1\n')).toBe(true);
    expect(wallFs.startsWith('#define SG_DL_WALL 1\n')).toBe(true);
    expect(wallFs).not.toContain('#define SG_DL_SHAFT 1\n');

    // True shaft-side identity comes from room geometry before any normal override:
    // the 48 bay members (8-sided shafts), excluding square bases (y <= 10.32), horizontal
    // faces and the planar east-wall pilasters (x >= 137.7875).
    const solve = [
      'vec4 sgShaftSolve( vec3 p, vec3 n ) {',
      '  vec3 origN = normalize( n );',
      '  float isSide = ( abs( origN.y ) < 0.05 && p.y > 10.321 && p.y < 16.349 && p.x < 137.0 ) ? 1.0 : 0.0;',
      '  float pitch = 47.0 / 12.0;',
      '  float bay = clamp( floor( ( p.x - 91.0 ) / pitch ), 0.0, 11.0 );',
      '  float stat = 91.0 + ( bay + 0.5 ) * pitch;',
      '  float member = p.x - stat >= 0.0 ? 1.0 : -1.0;',
      '  float cx = stat + member * pitch * 0.125;',
      '  float cz = p.z < 14.5 ? 7.0625 : 21.9375;',
      '  return vec4( cx, cz, member, isSide );',
      '}',
    ].join('\n');
    for (const fs of [wallFs, shaftFs]) {
      expect(fs).toContain(`#ifdef SG_DL_SHAFT\n${solve}\n#endif`);
    }

    // Analytic field: radial horizontal normal on true shaft sides only; quiet-stone adds
    // the inner pilaster front exchange as the else-branch after the true-shaft test.
    // Head 4 adds the guarded contact-pixel metric immediately after the normalized normal.
    expect(shaftFs).toContain(
      'vec3 nn = normalize( n );\n' +
        '#if defined( SG_DL_WOOD ) || defined( SG_DL_CLOTH )\n' +
        '  float contactPixel = sgContactPixel( p );\n' +
        '#endif\n' +
        `#ifdef SG_DL_SHAFT\n${pierExchange()}\n#endif`,
    );

    // Shaft-side output: pooled state fill + gained existing broad field, gentle inward
    // partner shaping, a gradual exchange towards the reduced warmer T_s target near the
    // base and capital shelter; no local plate/base/mask/shoulder.
    const s = SG_DAYLIGHT.shaft;
    const shaftBlock = [
      '#ifdef SG_DL_SHAFT',
      '  float shaftInward = max( 0.0, -sh.z * nn.x );',
      `  float shaftShelter = smoothstep( ${ff(s.shelterStartY)}, ${ff(s.shelterEndY)}, p.y );`,
      `  float shaftLow = 1.0 - smoothstep( ${ff(s.lowBaseY)}, ${ff(s.lowTopY)}, p.y );`,
      `  vec3 shaftDir = w.x * ${ff(s.gain.day)} * dayField`,
      `                + w.y * ${ff(s.gain.dusk)} * duskField`,
      `                + w.z * ${ff(s.gain.nightChandeliers)} * nightField;`,
      `  vec3 shaftAmb = w.x * ${v3(s.ambient.day)}`,
      `                + w.y * ${v3(s.ambient.dusk)}`,
      `                + w.z * ${v3(s.ambient.nightChandeliers)};`,
      `  vec3 shaftLowReturn = w.x * ${v3(s.lowReturn.day)}`,
      `                      + w.y * ${v3(s.lowReturn.dusk)}`,
      `                      + w.z * ${v3(s.lowReturn.nightChandeliers)};`,
      `  shaftDir *= 1.0 - ${ff(s.inward)} * shaftInward * shaftInward;`,
      '  vec3 shaftResult = shaftAmb + shaftDir;',
      `  shaftResult = mix( shaftResult, shaftLowReturn, ${ff(s.lowMix)} * shaftLow );`,
      `  shaftResult *= 1.0 - ${ff(s.shelter)} * shaftShelter;`,
      '  result = mix( result, shaftResult, sh.w );',
      '#endif',
    ].join('\n');
    expect(shaftFs).toContain(shaftBlock);
    expect(shaftBlock).not.toMatch(/plate|rawY|availability|mask|shoulder/);
    // The old additive lowWarm term is gone; the low return is a raw-state mix applied
    // after inward shaping and before the capital shelter, linear in w.
    expect(shaftFs).not.toContain('shaftLowWarm');
    expect(shaftFs).not.toContain('lowWarm');
    const inwardAt = shaftFs.indexOf(
      `  shaftDir *= 1.0 - ${ff(s.inward)} * shaftInward * shaftInward;`,
    );
    const lowMixAt = shaftFs.indexOf(
      `  shaftResult = mix( shaftResult, shaftLowReturn, ${ff(s.lowMix)} * shaftLow );`,
    );
    const shelterAt = shaftFs.indexOf(`  shaftResult *= 1.0 - ${ff(s.shelter)} * shaftShelter;`);
    expect(inwardAt).toBeGreaterThan(0);
    expect(lowMixAt).toBeGreaterThan(inwardAt);
    expect(shelterAt).toBeGreaterThan(lowMixAt);
    expect(shaftFs).toContain('float openLight = w.x * mask;');
    expect(shaftFs).toContain('openLight = w.x * mix( mask, 1.0, sh.w );');

    // Physical/environment consumer: world radial normal in view space, faceDirection-aware,
    // inserted after normal_fragment_maps and before clearcoat/lights_physical_fragment so
    // geometryNormal, dfg, geometryRoughness and IBL all see it; horizontal faces stay excluded.
    const normalAt = shaftFs.indexOf('#include <normal_fragment_maps>');
    const overrideAt = shaftFs.indexOf(
      'vec4 shP = sgShaftSolve( vSgWorld, normalize( vSgWorldN ) );',
    );
    expect(normalAt).toBeGreaterThan(0);
    expect(overrideAt).toBeGreaterThan(normalAt);
    expect(overrideAt).toBeLessThan(shaftFs.indexOf('#include <clearcoat_normal_fragment_begin>'));
    expect(overrideAt).toBeLessThan(shaftFs.indexOf('#include <lights_physical_fragment>'));
    expect(shaftFs).toContain(
      'vec4 shP = sgShaftSolve( vSgWorld, normalize( vSgWorldN ) );\n' +
        '\tif ( shP.w > 0.5 ) {\n' +
        '\t\tvec3 nW = normalize( vec3( vSgWorld.x - shP.x, 0.0, vSgWorld.z - shP.y ) );\n' +
        '\t\tvec3 nV = normalize( ( viewMatrix * vec4( nW, 0.0 ) ).xyz ) * faceDirection;\n' +
        '\t\tnormal = nV;\n' +
        '\t\tnonPerturbedNormal = nV;\n' +
        '\t}',
    );
    const dampAt = shaftFs.indexOf(
      'radiance += iblRadiance;\n' +
        '#ifdef SG_DL_SHAFT\n' +
        '\tvec4 shE = sgShaftSolve( vSgWorld, normalize( vSgWorldN ) );\n' +
        '\tif ( shE.w > 0.5 ) { iblIrradiance *= 0.35000; radiance *= 0.35000; }\n' +
        '#endif',
    );
    expect(dampAt).toBeGreaterThan(0);
    expect(dampAt).toBeLessThan(shaftFs.indexOf('#include <lights_fragment_end>'));
    // The wall program carries the same guarded text (shared source) but never the shaft define.
    expect(wallFs).toContain('vec4 shP = sgShaftSolve( vSgWorld, normalize( vSgWorldN ) );');
    expect(wallFs).toContain('radiance += iblRadiance;');
    expect(wallFs).not.toContain('#define SG_DL_SHAFT 1\n');
  });

  it('quiet-stone: exchanges the two inner pilaster west fronts on the raw state before rawY', () => {
    const { root, materials } = roomRoot(['column-marble', 'wall-marble']);
    const [shaftMaterial, marble] = materials as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installDaylight(root);
    const shaftFs = compile(shaftMaterial).fragmentShader;
    const wallFs = compile(marble).fragmentShader;
    const pier = SG_DAYLIGHT.innerPier;

    // The two inner fronts' pre-balance plate references, in plate-entry linear RGB
    // (decoded byte/255 x effective white point x gain), pinned per side and level.
    expect(pier).toEqual({
      strength: 0.84,
      south: {
        low: {
          day: [1.20601, 0.96481, 0.72361],
          dusk: [0.26861, 0.16117, 0.05372],
          nightChandeliers: [0.16077, 0.11254, 0.06431],
        },
        middle: {
          day: [1.20601, 0.99927, 0.72361],
          dusk: [0.27629, 0.16117, 0.05372],
          nightChandeliers: [0.17225, 0.12632, 0.08038],
        },
        high: {
          day: [1.34385, 1.15433, 0.72361],
          dusk: [0.32233, 0.16117, 0.05372],
          nightChandeliers: [0.17455, 0.12861, 0.08038],
        },
      },
      north: {
        low: {
          day: [1.10264, 0.96481, 0.72361],
          dusk: [0.26861, 0.16117, 0.05372],
          nightChandeliers: [0.14699, 0.11254, 0.06431],
        },
        middle: {
          day: [1.24047, 1.05096, 0.72361],
          dusk: [0.28396, 0.16117, 0.05372],
          nightChandeliers: [0.16766, 0.12861, 0.08038],
        },
        high: {
          day: [1.3783, 1.20601, 0.72361],
          dusk: [0.32233, 0.16117, 0.09977],
          nightChandeliers: [0.17455, 0.12861, 0.08038],
        },
      },
    });

    // Both programs carry the shared source text; the wall program still has no shaft define.
    const block = `#ifdef SG_DL_SHAFT\n${pierExchange()}\n#endif`;
    expect(shaftFs).toContain(block);
    expect(wallFs).toContain(block);
    expect(wallFs.startsWith('#define SG_DL_WALL 1\n')).toBe(true);
    expect(shaftFs.startsWith('#define SG_DL_SHAFT 1\n')).toBe(true);
    expect(shaftFs).not.toContain('#define SG_DL_PIER');

    // The exchange is one early plate replacement inside sgDaylightIrradiance and strictly
    // precedes sgDaylightGeometry, rawY/availability and base so both consumers see it.
    const irradianceAt = shaftFs.indexOf(
      'vec3 sgDaylightIrradiance( vec3 plate, vec3 w, vec3 p, vec3 n ) {',
    );
    const exchangeAt = shaftFs.indexOf(pierExchange());
    const geometryAt = shaftFs.indexOf(
      'sgDaylightGeometry( p, v0, v1, vFix, near, fixMod );',
      irradianceAt,
    );
    const rawYAt = shaftFs.indexOf('float rawY = dot( plate, vec3(', irradianceAt);
    const availabilityAt = shaftFs.indexOf(
      'float availability = rawY * baseBalance / max( knees, 0.0001 );',
      irradianceAt,
    );
    const baseAt = shaftFs.indexOf('vec3 base = plate * baseBalance;', irradianceAt);
    expect(irradianceAt).toBeGreaterThanOrEqual(0);
    expect(exchangeAt).toBeGreaterThan(irradianceAt);
    expect(exchangeAt).toBeLessThan(geometryAt);
    expect(exchangeAt).toBeLessThan(rawYAt);
    expect(rawYAt).toBeLessThan(availabilityAt);
    expect(exchangeAt).toBeLessThan(baseAt);
    expect(shaftFs.split('plate = mix( plate, pierOpen, 0.84000 * pierFree );')).toHaveLength(2);

    // Ordinary state weights: six anchors, each a linear combination of raw w components
    // with the state's own reference RGB; no other weights or balance factors enter.
    const anchors = [
      pier.south.low,
      pier.south.middle,
      pier.south.high,
      pier.north.low,
      pier.north.middle,
      pier.north.high,
    ];
    for (const anchor of anchors) expect(shaftFs).toContain(pierLight(anchor));
    expect((pierExchange().match(/w\.x \* /g) ?? []).length).toBe(6);
    expect((pierExchange().match(/w\.y \* /g) ?? []).length).toBe(6);
    expect((pierExchange().match(/w\.z \* /g) ?? []).length).toBe(6);
    expect(shaftFs).toContain('uniform vec3 sgState;');
    expect(shaftFs).toContain(IRRADIANCE_CALL);

    // Geometry selection mirrored from the emitted line: the west normal excludes the
    // returns; the inner offsets accept both inner fronts and reject the two outer fronts;
    // the true-shaft branch keeps every actual bay column out of the exchange.
    type Vec3 = readonly [number, number, number];
    const len = (n: Vec3) => Math.hypot(n[0], n[1], n[2]);
    const isSide = (p: Vec3, n: Vec3) =>
      Math.abs(n[1] / len(n)) < 0.05 && p[1] > 10.321 && p[1] < 16.349 && p[0] < 137.0;
    const isInnerFront = (p: Vec3, n: Vec3) => {
      if (isSide(p, n)) return false;
      const nnx = n[0] / len(n);
      return (
        nnx < -0.999 &&
        Math.abs(p[0] - 137.7875) < 0.002 &&
        Math.abs(Math.abs(p[2] - SG_ROOM.axisZ) - 3.93125) < 0.355 &&
        p[1] > 10.32 &&
        p[1] < 16.35
      );
    };
    const west: Vec3 = [-1, 0, 0];
    const southZ = SG_ROOM.axisZ - 3.93125;
    const northZ = SG_ROOM.axisZ + 3.93125;
    expect(southZ).toBeCloseTo(10.56875, 10);
    expect(northZ).toBeCloseTo(18.43125, 10);
    const midY = 13.335;
    expect(isInnerFront([137.7875, midY, southZ], west)).toBe(true);
    expect(isInnerFront([137.7875, midY, northZ], west)).toBe(true);
    // Outer west fronts (|z - axisZ| = 5.92875) and east-facing/return faces stay out.
    expect(isInnerFront([137.7875, midY, SG_ROOM.axisZ - 5.92875], west)).toBe(false);
    expect(isInnerFront([137.7875, midY, SG_ROOM.axisZ + 5.92875], west)).toBe(false);
    expect(isInnerFront([137.7875, midY, southZ], [0, 0, 1])).toBe(false);
    expect(isInnerFront([137.7875, midY, southZ], [0, 0, -1])).toBe(false);
    expect(isInnerFront([137.7875, midY, southZ], [1, 0, 0])).toBe(false);
    expect(isInnerFront([137.7875, midY, southZ], [0, 1, 0])).toBe(false);
    // A true bay shaft side (horizontal normal, x < 137) stays on its radial branch.
    expect(isInnerFront([120.0, 13.0, southZ], west)).toBe(false);
    expect(shaftFs).toContain(
      'if ( sh.w > 0.5 ) nn = normalize( vec3( p.x - sh.x, 0.0, p.z - sh.y ) );\n  else if',
    );

    // Height profile and end meetings: the shallow quadratic passes through the three
    // references at their centres and exchange weight dies at the plinth/capital meetings.
    const smoothstep = (a: number, b: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const hAt = (y: number) => (smoothstep(10.32, 16.35, y) - 0.5) * (54 / 23);
    const pierFree = (y: number) => smoothstep(10.36, 10.68, y) * (1 - smoothstep(15.55, 16.25, y));
    const centres = [
      [11.325, 'low'],
      [13.335, 'middle'],
      [15.345, 'high'],
    ] as const;
    expect(hAt(11.325)).toBeCloseTo(-1, 10);
    expect(hAt(13.335)).toBeCloseTo(0, 10);
    expect(hAt(15.345)).toBeCloseTo(1, 10);
    for (const y of [11.325, 13.335, 15.345]) expect(pierFree(y)).toBe(1);
    // The two end meetings (plinth y=10.32 and capital y=16.35) retain the original
    // light: the selection excludes the exact ends and pierFree is zero at both, with the
    // lower exchange completing by 10.68 and the upper one starting only at 15.55.
    expect(isInnerFront([137.7875, 10.32, southZ], west)).toBe(false);
    expect(isInnerFront([137.7875, 16.35, southZ], west)).toBe(false);
    for (const y of [10.32, 10.35, 10.36, 16.25, 16.3, 16.35]) {
      expect(pierFree(y)).toBe(0);
      expect(pier.strength * pierFree(y)).toBe(0);
    }
    expect(pierFree(10.68)).toBe(1);
    expect(pierFree(15.55)).toBe(1);
    for (const side of ['south', 'north'] as const) {
      const s = pier[side];
      for (const state of STATES) {
        for (const [y, level] of centres) {
          const low = s.low[state];
          const mid = s.middle[state];
          const high = s.high[state];
          const h = hAt(y);
          const open = low.map((l, i) => {
            const m = mid[i] ?? 0;
            const u = high[i] ?? 0;
            return m + 0.5 * h * (u - l + h * (u + l - 2 * m));
          });
          const refs = s[level][state];
          for (let i = 0; i < refs.length; i++) expect(open[i]).toBeCloseTo(refs[i] ?? 0, 12);
        }
      }
    }
    expect(shaftFs).toContain(
      'float pierFree = smoothstep( 10.36000, 10.68000, p.y )\n' +
        '                   * ( 1.0 - smoothstep( 15.55000, 16.25000, p.y ) );',
    );
  });

  it('wine-recess: exchanges the canopy-back plate on the raw state before rawY and cloth base', () => {
    const { root, materials } = roomRoot(['throne-cloth', 'wall-marble']);
    const [cloth, marble] = materials as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installClothOrnament(root);
    installDaylight(root);
    const clothFs = compile(cloth).fragmentShader;
    const wallFs = compile(marble).fragmentShader;
    const r = SG_DAYLIGHT.recess;

    // Parameter pin: open clean-core references in linear plate-entry units and the
    // lintel/side/low reaches and chair radii in metres on the back.
    expect(r).toEqual({
      open: {
        day: [0.96481, 0.72361, 0.48241],
        dusk: [0.21489, 0.10744, 0.05372],
        nightChandeliers: [0.13665, 0.09646, 0.06431],
      },
      lintelReach: 0.66,
      sideReach: 1.62,
      lowReach: 1.32,
      chairRadiusZ: 1.22,
      chairRadiusY: 1.6,
    });

    // The block is guarded by the cloth part define; the cloth owner is the only active
    // program carrying SG_DL_CLOTH, while the shared source text is present in all programs.
    const block = recessExchange();
    expect(clothFs).toContain(block);
    expect(wallFs).toContain(block);
    expect(clothFs.startsWith('#define SG_DL_CLOTH 1\n')).toBe(true);
    expect(wallFs.startsWith('#define SG_DL_WALL 1\n')).toBe(true);
    expect(wallFs).not.toContain('#define SG_DL_CLOTH 1\n');

    // Guarded west-facing canopy-back/front plane with the delivered-quad bounds.
    expect(block).toContain(
      '#ifdef SG_DL_CLOTH\n' +
        '  // canopy-back/front only: replace its drawing before both base and availability.\n' +
        '  if ( nn.x < -0.999 && abs( p.x - 137.00000 ) < 0.002\n' +
        `       && abs( p.z - ${ff(SG_ROOM.axisZ)} ) < 2.42900\n` +
        '       && p.y > 10.59900 && p.y < 15.20100 ) {',
    );
    // Lintel, side and low distances: roof underside, half-width and dais.
    expect(block).toContain(
      `    float lintelShade = 1.0 - smoothstep( -0.10, ${ff(r.lintelReach)}, 15.0 - p.y );`,
    );
    expect(block).toContain(
      `    float returnShade = 1.0 - smoothstep( 0.0, ${ff(r.sideReach)}, 2.42857 - abs( recessZ ) );`,
    );
    expect(block).toContain(
      `    float lowShade = 1.0 - smoothstep( 0.0, ${ff(r.lowReach)}, p.y - 10.6 );`,
    );
    // Compact squared chair falloff centred below the chair-back midpoint.
    expect(block).toContain(
      `    vec2 chairQ = vec2( recessZ / ${ff(r.chairRadiusZ)}, ( p.y - 11.73 ) / ${ff(r.chairRadiusY)} );\n` +
        '    float chairShade = max( 0.0, 1.0 - dot( chairQ, chairQ ) );\n' +
        '    chairShade *= chairShade;',
    );
    // Full weighted plate assignment: the common state references combine with raw w once.
    expect(block).toContain(
      `    plate = w.x * ${v3(r.open.day)} * recessDay\n` +
        `          + ( w.y * ${v3(r.open.dusk)}\n` +
        `            + w.z * ${v3(r.open.nightChandeliers)} ) * recessEvening;`,
    );
    expect((block.match(/plate = /g) ?? []).length).toBe(1);

    // The exchange is one early sibling after the shaft block's #endif and before geometry,
    // rawY/availability and the cloth base/mask, so both base and admission see it.
    const irradianceAt = clothFs.indexOf(
      'vec3 sgDaylightIrradiance( vec3 plate, vec3 w, vec3 p, vec3 n ) {',
    );
    const pierAt = clothFs.indexOf(pierExchange(), irradianceAt);
    const recessAt = clothFs.indexOf(block, irradianceAt);
    const geometryAt = clothFs.indexOf(
      'sgDaylightGeometry( p, v0, v1, vFix, near, fixMod );',
      irradianceAt,
    );
    const rawYAt = clothFs.indexOf('float rawY = dot( plate, vec3(', irradianceAt);
    const availabilityAt = clothFs.indexOf(
      'float availability = rawY * baseBalance / max( knees, 0.0001 );',
      irradianceAt,
    );
    const baseAt = clothFs.indexOf('vec3 base = plate * baseBalance;', irradianceAt);
    const clothBaseAt = clothFs.indexOf('base = plate * clothBalance;', irradianceAt);
    const clothMaskAt = clothFs.indexOf(
      'mask = smoothstep( 0.0, 2.0 * knees, rawY * clothBalance );',
      irradianceAt,
    );
    expect(irradianceAt).toBeGreaterThanOrEqual(0);
    expect(pierAt).toBeGreaterThan(irradianceAt);
    expect(recessAt).toBeGreaterThan(pierAt);
    // Sibling of the SG_DL_SHAFT block: the shaft block's #endif sits between the two.
    expect(clothFs.slice(pierAt + pierExchange().length, recessAt)).toBe('\n#endif\n');
    expect(recessAt).toBeLessThan(geometryAt);
    expect(recessAt).toBeLessThan(rawYAt);
    expect(rawYAt).toBeLessThan(availabilityAt);
    expect(recessAt).toBeLessThan(baseAt);
    expect(clothBaseAt).toBeGreaterThan(baseAt);
    expect(clothMaskAt).toBeGreaterThan(clothBaseAt);
    expect(clothFs).toContain('mask = smoothstep( 0.0, 2.0 * knees, rawY * clothBalance );');
    expect(clothFs).toContain('passage.y *= 2.55;');

    // Chair falloff shape: a single rounded fall that withdraws at the base and above the crest.
    const chairShade = (z: number, y: number) => {
      const q = (z / r.chairRadiusZ) ** 2 + ((y - 11.73) / r.chairRadiusY) ** 2;
      const s = Math.max(0, 1 - q);
      return s * s;
    };
    expect(chairShade(0.7, 11.73)).toBeCloseTo(0.45, 2);
    expect(chairShade(1.0, 11.73)).toBeCloseTo(0.11, 2);
    expect(chairShade(1.22, 11.73)).toBe(0);
    expect(chairShade(0.75, 10.6)).toBeLessThan(0.02);
  });

  it('reflects the finite two-tier bank on the wood program only, sharing the room and pane geometry', () => {
    const { root, materials } = roomRoot(['parquet', 'ornament-parquet', 'wall-marble']);
    const [parquet, ornament, marble] = materials as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installDaylight(root);
    const parquetFs = compile(parquet).fragmentShader;
    const p = SG_DAYLIGHT.parquet;
    const paneX0 = SG_ROOM.x0 + 0.5 * SG_OPENINGS.bayPitch - SG_OPENINGS.paneHalfWidth;
    const paneX1 =
      SG_ROOM.x0 + (SG_OPENINGS.bays - 0.5) * SG_OPENINGS.bayPitch + SG_OPENINGS.paneHalfWidth;
    const paneZ0 = SG_ROOM.wallZ0 + SG_OPENINGS.paneInset;
    const paneZ1 = SG_ROOM.wallZ1 - SG_OPENINGS.paneInset;
    // The two parquet slots share the one wood program and its exact reflected-radiance body.
    expect(compile(ornament).fragmentShader).toBe(parquetFs);
    expect(compile(marble).fragmentShader).not.toContain('sgParquetReturn');
    expect(compile(marble).fragmentShader).toContain(OUTGOING_LINE);

    // True reflected eye ray intersected with the pane plane on the selected long wall.
    expect(parquetFs).toContain('vec3 viewDir = normalize( eye - p );');
    expect(parquetFs).toContain('float cosView = dot( n, viewDir );');
    expect(parquetFs).toContain('vec3 r = reflect( -viewDir, n );');
    expect(parquetFs).toContain(`float wallZ = r.z < 0.0 ? ${ff(paneZ0)} : ${ff(paneZ1)};`);
    expect(parquetFs).toContain('float t = ( wallZ - p.z ) / r.z;');
    expect(parquetFs).toContain('vec3 q = p + t * r;');
    // Finite bank ends, real repeated bay spacing and pane width, two shared tier centres.
    expect(parquetFs).toContain(
      `float bankX = smoothstep( ${ff(SG_ROOM.x0)}, ${ff(paneX0)}, q.x )\n` +
        `    * ( 1.0 - smoothstep( ${ff(paneX1)}, ${ff(SG_ROOM.x1)}, q.x ) );`,
    );
    expect(parquetFs).toContain(
      `float dx = abs( fract( ( q.x - ${ff(SG_ROOM.x0)} ) / ${ff(SG_OPENINGS.bayPitch)} ) - 0.5 ) * ${ff(SG_OPENINGS.bayPitch)};`,
    );
    const softX = 0.5 * SG_OPENINGS.bayPitch - SG_OPENINGS.paneHalfWidth;
    expect(parquetFs).toContain(`float softX = ${ff(softX)};`);
    expect(parquetFs).toContain(
      `float paneX = smoothstep( -softX, softX, dx + ${ff(SG_OPENINGS.paneHalfWidth)} )\n` +
        `              - smoothstep( -softX, softX, dx - ${ff(SG_OPENINGS.paneHalfWidth)} );`,
    );
    expect(parquetFs).toContain(
      `float lower = 1.0 - smoothstep( ${ff(SG_OPENINGS.paneHalfHeight)} - soft, ${ff(SG_OPENINGS.paneHalfHeight)} + soft, abs( q.y - ${ff(SG_OPENINGS.lowerCentreY)} ) );`,
    );
    expect(parquetFs).toContain(
      `float upper = 1.0 - smoothstep( ${ff(SG_OPENINGS.paneHalfHeight)} - soft, ${ff(SG_OPENINGS.paneHalfHeight)} + soft, abs( q.y - ${ff(SG_OPENINGS.upperCentreY)} ) );`,
    );
    // Shared lower-tier foot attenuation, mean bay fill and path-length softening/dissolve.
    expect(parquetFs).toContain(
      `float footT = clamp( ( q.y - ${ff(SG_OPENINGS.lowerFootY)} ) / ${ff(2 * SG_OPENINGS.paneHalfHeight)}, 0.0, 1.0 );`,
    );
    expect(parquetFs).toContain(
      `float foot = mix( ${ff(SG_PANE_FOOT)}, 1.0, footT * ( 2.0 - footT ) );`,
    );
    expect(parquetFs).toContain('float coverY = lower * foot + upper;');
    expect(parquetFs).toContain(
      `float soft = min( ${ff(p.softFloor)} + ${ff(p.softSlope)} * t, ${ff(p.softMax)} );`,
    );
    expect(parquetFs).toContain(
      `float detail = ${ff(p.detailNear)} * ( 1.0 - smoothstep( ${ff(p.detailStart)}, ${ff(p.detailEnd)}, t ) );`,
    );
    expect(parquetFs).toContain(
      `float xCover = mix( ${ff((2 * SG_OPENINGS.paneHalfWidth) / SG_OPENINGS.bayPitch)}, paneX, detail );`,
    );
    // Grazing-angle dielectric Fresnel and the shared state-weighted cool pane radiance.
    expect(parquetFs).toContain('float grazing = 1.0 - clamp( cosView, 0.0, 1.0 );');
    expect(parquetFs).toContain('float grazing2 = grazing * grazing;');
    expect(parquetFs).toContain(
      `float fresnel = ${ff(p.f0)} + ${ff(1 - p.f0)} * grazing2 * grazing2 * grazing;`,
    );
    const src = SG_DAYLIGHT.source;
    expect(parquetFs).toContain(
      `vec3 pane = w.x * ${v3(src.coolDay)} + w.y * ${v3(src.coolDusk)} + w.z * ${v3(src.coolNight)};`,
    );
    expect(parquetFs).toContain(
      `return pane * ( ${ff(p.gain)} * fresnel * bankX * xCover * coverY );`,
    );
    // Constant work, no sampler, no loop in the parquet return body; outgoing call is unique.
    const bodyStart = parquetFs.indexOf('vec3 sgParquetReturn(');
    const bodyEnd = parquetFs.indexOf('\n}', bodyStart) + 2;
    const body = parquetFs.slice(bodyStart, bodyEnd);
    expect(body.length).toBeGreaterThan(0);
    expect(body).toContain(`return pane * ( ${ff(p.gain)} * fresnel * bankX * xCover * coverY );`);
    expect(body).not.toMatch(/for\s*\(/);
    expect(body).not.toMatch(/while\s*\(/);
    expect(body).not.toContain('texture');
    expect(body).not.toContain('sampler');
    expect(parquetFs.split(PARQUET_CALL)).toHaveLength(2);
    expect(parquetFs.split(`${OUTGOING_LINE}${PARQUET_CALL}`)).toHaveLength(2);
    expect(parquetFs.indexOf('vec3 sgParquetReturn(')).toBeLessThan(
      parquetFs.indexOf(OUTGOING_LINE),
    );
    expect(parquetFs.indexOf(OUTGOING_LINE)).toBeLessThan(
      parquetFs.indexOf('#include <tonemapping_fragment>'),
    );
  });

  it('weight-on-floor: pins the contact profiles, folded footprints, gates and loss application', () => {
    const { root, materials } = roomRoot([
      'parquet',
      'ornament-parquet',
      'throne-cloth',
      'wall-marble',
      'column-marble',
    ]);
    const [parquet, ornament, cloth, marble, shaftMaterial] = materials as [
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
      THREE.MeshStandardMaterial,
    ];
    applyTechnique('a', 'st-george', root, chart(), WHITE, noRenderer, ledger);
    installClothOrnament(root);
    installDaylight(root);
    const woodFs = compile(parquet).fragmentShader;
    const clothFs = compile(cloth).fragmentShader;
    const wallFs = compile(marble).fragmentShader;
    const shaftFs = compile(shaftMaterial).fragmentShader;
    expect(compile(ornament).fragmentShader).toBe(woodFs);

    // Head 4 weight-on-floor: the five closed-profile contact pins (core end, skirt end,
    // peak firm and soft fractional losses of the local received light).
    const c = SG_DAYLIGHT.contact;
    // Declared between recess and source in the shared parameter object.
    const contactKeys = Object.keys(SG_DAYLIGHT);
    expect(contactKeys.indexOf('contact')).toBe(contactKeys.indexOf('recess') + 1);
    expect(contactKeys.indexOf('source')).toBe(contactKeys.indexOf('contact') + 1);
    expect(c).toEqual({
      marble: { core: 0.085, skirt: 0.225, firm: 0.4, soft: 0.14 },
      dais: { core: 0.07, skirt: 0.165, firm: 0.27, soft: 0.085 },
      standard: { core: 0.048, skirt: 0.115, firm: 0.18, soft: 0.055 },
      tread: { core: 0.035, skirt: 0.085, firm: 0.14, soft: 0.035 },
      chair: { core: 0.052, skirt: 0.12, firm: 0.19, soft: 0.045 },
    });
    for (const profile of Object.values(c)) {
      expect(profile.core).toBeGreaterThan(0);
      expect(profile.skirt).toBeGreaterThan(profile.core);
      expect(profile.firm).toBeGreaterThan(profile.soft);
      expect(profile.soft).toBeGreaterThan(0);
      expect(profile.firm + profile.soft).toBeLessThan(1);
    }
    const profile = (a: (typeof c)[keyof typeof c]): string =>
      `vec4( ${ff(a.core)}, ${ff(a.skirt)}, ${ff(a.firm)}, ${ff(a.soft)} )`;
    const contactHelpers = [
      '#if defined( SG_DL_WOOD ) || defined( SG_DL_CLOTH )',
      '// Metres covered on the supporting plane. Evaluate derivatives before receiver branches.',
      'float sgContactPixel( vec3 p ) {',
      '  vec2 dx = dFdx( p.xz );',
      '  vec2 dy = dFdy( p.xz );',
      '  return sqrt( dot( dx, dx ) + dot( dy, dy ) );',
      '}',
      '// Exterior distance to a solid rectangle, or to a finite segment when halfSize.x is zero.',
      'float sgFootDistance( vec2 delta, vec2 halfSize ) {',
      '  return length( max( abs( delta ) - halfSize, vec2( 0.0 ) ) );',
      '}',
      'float sgContactLoss( float d, float pixel, vec4 profile ) {',
      '  float core = profile.x;',
      '  float skirt = profile.y;',
      '  float spread = min( 0.5 * pixel, 0.5 * core );',
      '  float width = core + spread;',
      '  float firm = ( 1.0 - smoothstep( 0.0, width, d ) ) * core / width;',
      '  float soft = 1.0 - smoothstep( 0.0, skirt, d );',
      '  float resolved = 1.0 - smoothstep( 0.65 * skirt, 1.75 * skirt, pixel );',
      '  return resolved * ( profile.z * firm + profile.w * soft );',
      '}',
      '#endif',
      '#ifdef SG_DL_WOOD',
      'float sgWoodContact( vec3 p, vec3 n, float pixel ) {',
      '  if ( n.y < 0.999 || abs( p.y - 10.00425 ) > 0.006 ) return 0.0;',
      '  float az = abs( p.z - 14.5 );',
      '  if ( az > 6.8 ) {',
      '    float pitch = 47.0 / 12.0;',
      '    float bay = clamp( floor( ( p.x - 91.0 ) / pitch ), 0.0, 11.0 );',
      '    float stat = 91.0 + ( bay + 0.5 ) * pitch;',
      '    vec2 pairDelta = vec2( abs( p.x - stat ) - pitch * 0.125, az - 7.4375 );',
      '    float marble = sgFootDistance( pairDelta, vec2( 17.0 / 48.0 ) );',
      `    return sgContactLoss( marble, pixel, ${profile(c.marble)} );`,
      '  }',
      '  if ( p.x < 133.0 ) return 0.0;',
      '  float standard = sgFootDistance( vec2( p.x - 133.510417, az - 3.833333 ), vec2( 17.0 / 56.0 ) );',
      '  float dais = sgFootDistance( vec2( p.x - 134.041667, az ), vec2( 0.0, 17.0 / 6.0 ) );',
      `  return max( sgContactLoss( standard, pixel, ${profile(c.standard)} ),`,
      `              sgContactLoss( dais, pixel, ${profile(c.dais)} ) );`,
      '}',
      '#endif',
      '#ifdef SG_DL_CLOTH',
      'float sgTreadContact( vec3 p, vec3 n, float pixel ) {',
      '  if ( n.y < 0.999 ) return 0.0;',
      '  float z = p.z - 14.5;',
      '  if ( abs( p.y - 10.2 ) < 0.002 ) {',
      '    float d = sgFootDistance( vec2( p.x - 134.237500, z ), vec2( 0.0, 2.550000 ) );',
      `    return sgContactLoss( d, pixel, ${profile(c.tread)} );`,
      '  }',
      '  if ( abs( p.y - 10.4 ) < 0.002 ) {',
      '    float d = sgFootDistance( vec2( p.x - 134.433333, z ), vec2( 0.0, 2.266667 ) );',
      `    return sgContactLoss( d, pixel, ${profile(c.tread)} );`,
      '  }',
      '  if ( abs( p.y - 10.6 ) < 0.002 ) {',
      '    float d = sgFootDistance( vec2( p.x - 136.250000, z ), vec2( 0.45, 0.60 ) );',
      `    return sgContactLoss( d, pixel, ${profile(c.chair)} );`,
      '  }',
      '  return 0.0;',
      '}',
      '#endif',
    ].join('\n');
    // Shared source text is compiled into every receiver program under its part guard;
    // only wood and cloth carry the active defines (wall/shaft preprocess the text away).
    for (const fs of [woodFs, clothFs, wallFs, shaftFs]) {
      expect(fs).toContain(
        `  return vec4( cx, cz, member, isSide );\n}\n#endif\n${contactHelpers}\nvec3 sgDaylightIrradiance(`,
      );
      expect(fs).toContain(
        '#ifdef SG_DL_WOOD\nfloat sgWoodContact( vec3 p, vec3 n, float pixel ) {',
      );
      expect(fs).toContain(
        '#ifdef SG_DL_CLOTH\nfloat sgTreadContact( vec3 p, vec3 n, float pixel ) {',
      );
      expect(fs.split('float sgContactPixel( vec3 p ) {')).toHaveLength(2);
      expect(fs.split('float sgWoodContact(')).toHaveLength(2);
      expect(fs.split('float sgTreadContact(')).toHaveLength(2);
    }
    expect(woodFs.startsWith('#define SG_DL_WOOD 1\n')).toBe(true);
    expect(clothFs.startsWith('#define SG_DL_CLOTH 1\n')).toBe(true);
    expect(wallFs.startsWith('#define SG_DL_WALL 1\n')).toBe(true);
    expect(shaftFs.startsWith('#define SG_DL_SHAFT 1\n')).toBe(true);
    expect(wallFs).not.toContain('#define SG_DL_WOOD 1\n');
    expect(wallFs).not.toContain('#define SG_DL_CLOTH 1\n');
    expect(clothFs).not.toContain('#define SG_DL_WOOD 1\n');
    expect(woodFs).not.toContain('#define SG_DL_CLOTH 1\n');
    expect(shaftFs).not.toContain('#define SG_DL_WOOD 1\n');
    expect(shaftFs).not.toContain('#define SG_DL_CLOTH 1\n');
    expect(woodFs).toContain('vec3 sgParquetReturn(');
    expect(clothFs).not.toContain('sgParquetReturn');
    expect(wallFs).not.toContain('sgParquetReturn');
    expect(shaftFs).not.toContain('sgParquetReturn');

    // The derivative metric is computed once in the irradiance entry, after the normal
    // and before the shaft/pier/recess plate exchanges, for wood and cloth only.
    const metric = [
      '#if defined( SG_DL_WOOD ) || defined( SG_DL_CLOTH )',
      '  float contactPixel = sgContactPixel( p );',
      '#endif',
    ].join('\n');
    for (const fs of [woodFs, clothFs, wallFs, shaftFs]) {
      expect(fs).toContain(`vec3 nn = normalize( n );\n${metric}\n#ifdef SG_DL_SHAFT`);
    }
    // Wood also carries the same derivative line inside sgParquetReturn (checked below).
    expect(woodFs.split('  float contactPixel = sgContactPixel( p );')).toHaveLength(3);
    expect(clothFs.split('  float contactPixel = sgContactPixel( p );')).toHaveLength(2);
    expect(wallFs.split('  float contactPixel = sgContactPixel( p );')).toHaveLength(2);
    expect(shaftFs.split('  float contactPixel = sgContactPixel( p );')).toHaveLength(2);

    // The final received-light loss applies after result is formed, after the passage
    // (cloth) and the wall lattice block, guarded to the active wood/cloth program.
    const resultLoss = [
      '#ifdef SG_DL_WOOD',
      '  result *= 1.0 - sgWoodContact( p, nn, contactPixel );',
      '#elif defined( SG_DL_CLOTH )',
      '  result *= 1.0 - sgTreadContact( p, nn, contactPixel );',
      '#endif',
      '  return result;',
    ].join('\n');
    for (const fs of [woodFs, clothFs, wallFs, shaftFs]) {
      expect(fs).toContain(
        `  result *= 1.0 - glass * hot * ( 1.0 - lattice );\n#endif\n${resultLoss}\n}`,
      );
      expect(fs.split('  return result;')).toHaveLength(2);
      const formedAt = fs.indexOf('  vec3 result = base + field * mask;');
      const passageAt = fs.indexOf(
        '  result += openLight * ( passage.x * topLight + passage.y * result );',
      );
      const wallAt = fs.indexOf('  result *= 1.0 - glass * hot * ( 1.0 - lattice );');
      const lossAt = fs.indexOf('  result *= 1.0 - sgWoodContact( p, nn, contactPixel );');
      expect(formedAt).toBeGreaterThan(0);
      expect(passageAt).toBeGreaterThan(formedAt);
      expect(wallAt).toBeGreaterThan(passageAt);
      expect(lossAt).toBeGreaterThan(wallAt);
    }
    // Wood carries the same final wood loss on its active program; cloth the tread loss.
    expect(resultLoss).toContain('result *= 1.0 - sgWoodContact( p, nn, contactPixel );');
    expect(resultLoss).toContain('result *= 1.0 - sgTreadContact( p, nn, contactPixel );');
    // Wood-height and upward gates: both wood heights pass (floor 10, ornament 10.0085),
    // anything else fails; wood and tread receivers must face up.
    expect(woodFs).toContain('  if ( n.y < 0.999 || abs( p.y - 10.00425 ) > 0.006 ) return 0.0;');
    expect(clothFs).toContain('  if ( n.y < 0.999 ) return 0.0;');
    expect(Math.abs(10 - 10.00425)).toBeLessThanOrEqual(0.006);
    expect(Math.abs(10.0085 - 10.00425)).toBeLessThanOrEqual(0.006);
    expect(Math.abs(10.2 - 10.00425)).toBeGreaterThan(0.006);
    expect(Math.abs(10.6 - 10.00425)).toBeGreaterThan(0.006);

    // Parquet return: the metric is evaluated before any non-uniform early exit, and the
    // pane is attenuated by the same wood loss right before the unchanged return line.
    const parquetStart = woodFs.indexOf('vec3 sgParquetReturn(');
    const parquetBody = woodFs.slice(parquetStart, woodFs.indexOf('\n}', parquetStart) + 2);
    const metricAt = parquetBody.indexOf('  float contactPixel = sgContactPixel( p );');
    expect(parquetBody.indexOf('  vec3 viewDir = normalize( eye - p );')).toBe(
      metricAt + '  float contactPixel = sgContactPixel( p );\n'.length,
    );
    expect(metricAt).toBeGreaterThan(0);
    for (const exit of [
      '  if ( cosView <= 0.0001 ) return vec3( 0.0 );',
      '  if ( abs( r.z ) < 0.0001 ) return vec3( 0.0 );',
      '  if ( t <= 0.0 ) return vec3( 0.0 );',
      '  if ( bankX <= 0.0 ) return vec3( 0.0 );',
    ]) {
      expect(parquetBody.indexOf(exit)).toBeGreaterThan(metricAt);
    }
    const paneLine = `  vec3 pane = w.x * ${v3(SG_DAYLIGHT.source.coolDay)} + w.y * ${v3(SG_DAYLIGHT.source.coolDusk)} + w.z * ${v3(SG_DAYLIGHT.source.coolNight)};`;
    expect(parquetBody).toContain(
      `${paneLine}\n` +
        '  pane *= 1.0 - sgWoodContact( p, n, contactPixel );\n' +
        `  return pane * ( ${ff(SG_DAYLIGHT.parquet.gain)} * fresnel * bankX * xCover * coverY );`,
    );
    expect(woodFs).not.toContain('outgoingLight *=');
    expect(woodFs.split(PARQUET_CALL)).toHaveLength(2);
    expect(woodFs).toContain(`${OUTGOING_LINE}${PARQUET_CALL}`);

    // Small numerical checks of the emitted law (no shader mirror): symmetry of the folded
    // pair, clear inter-bay floor, weak pair midpoint, finite tread/chair ends, projection
    // filtering bounded to the core and retiring at coarse pixels.
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const foot = (dx: number, dz: number, hx: number, hz: number) =>
      Math.hypot(Math.max(Math.abs(dx) - hx, 0), Math.max(Math.abs(dz) - hz, 0));
    const loss = (
      d: number,
      pixel: number,
      a: { core: number; skirt: number; firm: number; soft: number },
    ) => {
      const spread = Math.min(0.5 * pixel, 0.5 * a.core);
      const width = a.core + spread;
      const firm = (1 - smooth(0, width, d)) * (a.core / width);
      const soft = 1 - smooth(0, a.skirt, d);
      const resolved = 1 - smooth(0.65 * a.skirt, 1.75 * a.skirt, pixel);
      return resolved * (a.firm * firm + a.soft * soft);
    };
    const pitch = 47 / 12;
    const marbleAt = (x: number, z: number) => {
      const bay = Math.max(0, Math.min(11, Math.floor((x - 91) / pitch)));
      const stat = 91 + (bay + 0.5) * pitch;
      return foot(
        Math.abs(x - stat) - pitch * 0.125,
        Math.abs(z - 14.5) - 7.4375,
        17 / 48,
        17 / 48,
      );
    };
    // Pair symmetry and footprint meeting: both member centres sit at zero distance,
    // the folded midpoint is the weak skirt only, and neighbouring bays are clear.
    const stat = 91 + (3 + 0.5) * pitch;
    expect(marbleAt(stat + pitch / 8, 7.0625)).toBeCloseTo(0, 10);
    expect(marbleAt(stat - pitch / 8, 7.0625)).toBeCloseTo(0, 10);
    expect(marbleAt(stat + 0.6, 7.0625)).toBeCloseTo(marbleAt(stat - 0.6, 7.0625), 10);
    const gapMid = marbleAt(stat, 7.0625);
    expect(gapMid).toBeCloseTo(pitch / 8 - 17 / 48, 10);
    expect(loss(gapMid, 0, c.marble)).toBeLessThan(0.06);
    expect(loss(0, 0, c.marble)).toBeCloseTo(c.marble.firm + c.marble.soft, 10);
    expect(loss(gapMid, 0, c.marble)).toBeLessThan(loss(0, 0, c.marble) / 8);
    // The inter-bay boundary is beyond the marble skirt (loss exactly zero).
    const boundary = marbleAt(91 + pitch, 7.0625);
    expect(boundary).toBeGreaterThan(c.marble.skirt);
    expect(loss(boundary, 0, c.marble)).toBe(0);
    // Both standards' real plinth centres (z = 10.666667 / 18.333333), not the dais edges;
    // the air gap between standard and dais survives (no cross-hall cut).
    const az = (z: number) => Math.abs(z - 14.5);
    const standardAt = (x: number, z: number) =>
      foot(x - 133.510417, az(z) - 3.833333, 17 / 56, 17 / 56);
    const daisAt = (x: number, z: number) => foot(x - 134.041667, az(z), 0, 17 / 6);
    for (const z of [10.666667, 18.333333]) {
      expect(standardAt(133.510417, z)).toBeCloseTo(0, 10);
      expect(standardAt(133.510417 + 17 / 56, z)).toBeCloseTo(0, 10);
      expect(standardAt(133.510417 + 17 / 56 + 0.1, z)).toBeCloseTo(0.1, 10);
    }
    expect(standardAt(133.510417, 14.5 - (17 / 56 + 3.833333) - 0.1)).toBeCloseTo(0.1, 10);
    expect(standardAt(133.510417, 11.666667)).toBeCloseTo(0.696429, 5);
    expect(daisAt(133.510417, 11.666667)).toBeCloseTo(0.53125, 10);
    for (const z of [11.666667, 17.333333, 14.5]) expect(daisAt(134.041667, z)).toBeCloseTo(0, 6);
    expect(daisAt(134.041667, 11.666667 - 0.1)).toBeCloseTo(0.1, 5);
    // Finite tread segments (x line, rounded z ends) and the chair's square-cornered
    // footprint on the top tread (interior distance zero, exterior distance to the rect).
    expect(foot(0, 0, 0, 2.55)).toBe(0);
    expect(foot(0, 2.55, 0, 2.55)).toBe(0);
    expect(foot(0, 2.55 + 0.1, 0, 2.55)).toBeCloseTo(0.1, 10);
    expect(foot(0.1, 0, 0, 2.55)).toBeCloseTo(0.1, 10);
    expect(foot(0, 2.266667, 0, 2.266667)).toBe(0);
    expect(foot(0, 2.266667 + 0.1, 0, 2.266667)).toBeCloseTo(0.1, 10);
    expect(foot(0, 0, 0.45, 0.6)).toBe(0);
    expect(foot(0.45 + 0.1, 0, 0.45, 0.6)).toBeCloseTo(0.1, 10);
    expect(foot(0.45 + 0.05, 0.6 + 0.05, 0.45, 0.6)).toBeCloseTo(Math.hypot(0.05, 0.05), 10);
    // Projection filtering: peak pays for the bounded core broadening, the skirt reach is
    // unchanged, and a coarse pixel retires the whole contact instead of a dotted line.
    expect(loss(0, 0.1, c.marble)).toBeLessThan(loss(0, 0, c.marble));
    expect(loss(0, 0.1, c.marble)).toBeGreaterThan(0);
    expect(loss(0.2, 0.1, c.marble)).toBeCloseTo(loss(0.2, 0, c.marble), 10);
    expect(loss(0, 1.75 * c.marble.skirt, c.marble)).toBe(0);
    expect(loss(0, 2, c.marble)).toBe(0);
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
    expect(SG_DAYLIGHT.bank.weightZ0).toBe(1.08);
    expect(SG_DAYLIGHT.bank.weightZ1).toBe(0.84);
    expect(SG_DAYLIGHT.bank.dayKey).toBe(1.26);
    expect(SG_DAYLIGHT.bank.dayFill).toBe(0.82);
    expect(SG_DAYLIGHT.bank.reachRadius).toBe(5.0);
    expect(SG_DAYLIGHT.bank.weightZ0 * SG_DAYLIGHT.bank.dayKey).toBeCloseTo(1.3608, 10);
    expect(SG_DAYLIGHT.bank.weightZ1 * SG_DAYLIGHT.bank.dayFill).toBeCloseTo(0.6888, 10);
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
    expect(SG_DAYLIGHT.specularCool).toBe(0.115);
    expect(SG_DAYLIGHT.specularDay).toBe(0.07);
    expect(SG_DAYLIGHT.specularChandelierDay).toBe(0.24);
    expect(SG_DAYLIGHT.specularCatch).toBe(0.11);
    expect(SG_DAYLIGHT.specularWarm).toBe(0.42);
    // Head 3 parquet-return varnish tuning batch 1 (creative-owned pins).
    const q = SG_DAYLIGHT.parquet;
    expect(q.f0).toBe(0.045);
    expect(q.gain).toBe(0.36);
    expect(q.softFloor).toBe(0.32);
    expect(q.softSlope).toBe(0.052);
    expect(q.softMax).toBe(1.06);
    expect(q.detailNear).toBe(0.84);
    expect(q.detailStart).toBe(6.0);
    expect(q.detailEnd).toBe(35.0);
    expect(q.f0).toBeGreaterThan(0);
    expect(q.f0).toBeLessThan(1);
    expect(q.gain).toBeGreaterThan(0);
    expect(q.softFloor).toBeGreaterThan(0);
    expect(q.softSlope).toBeGreaterThan(0);
    expect(q.softMax).toBeGreaterThan(q.softFloor);
    expect(q.softMax).toBeLessThan(2 * SG_OPENINGS.paneHalfHeight);
    expect(q.detailNear).toBeGreaterThan(0);
    expect(q.detailNear).toBeLessThan(1);
    expect(q.detailStart).toBeGreaterThan(0);
    expect(q.detailEnd).toBeGreaterThan(q.detailStart);
    // Marble-turn (head 1) starting prescription, calibrated against the pooled delivered
    // plate open mid-band in the existing shader response.
    const sh = SG_DAYLIGHT.shaft;
    expect(sh.gain).toEqual({ day: 1.55, dusk: 1.5, nightChandeliers: 0.9 });
    expect(sh.ambient).toEqual({
      day: [0.79207, 0.64373, 0.24388],
      dusk: [0.34659, 0.23799, 0.14668],
      nightChandeliers: [0.2107, 0.18818, 0.15112],
    });
    // Marble-turn tune 1: day transfer between unweighted bank lobes, south-only end
    // release, gradual low-return exchange and the extended capital shelter reach.
    expect(sh.dayTransfer).toEqual({ south: 0.1, north: 0.44 });
    expect(sh.southRelease).toEqual({ start: 0.48, end: 0.82 });
    expect(sh.inward).toBe(0.12);
    expect(sh.shelter).toBe(0.16);
    expect(sh.shelterStartY).toBe(15.78);
    expect(sh.shelterEndY).toBe(16.35);
    expect(sh.lowMix).toBe(0.3);
    expect(sh.lowReturn).toEqual({
      day: [2.1453, 1.65152, 1.1483],
      dusk: [0.45889, 0.30465, 0.1987],
      nightChandeliers: [0.26398, 0.18275, 0.10749],
    });
    expect(sh.lowBaseY).toBe(10.32);
    expect(sh.lowTopY).toBe(11.42);
    expect(sh.envScale).toBe(0.35);
    for (const state of STATES) {
      expect(sh.gain[state]).toBeGreaterThan(0);
      for (const channel of sh.ambient[state]) expect(channel).toBeGreaterThan(0);
    }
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
      expect(fs).not.toContain('#define SG_DL_CHANDELIER 1');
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
    expect(shader('relief')).toContain(
      `float reliefY = dot( base, vec3( ${SG_LUMINANCE.map(ff).join(', ')} ) );`,
    );
    expect(shader('relief')).toContain('base += 0.30 * w.x * plate;');
    expect(shader('relief')).toContain('base = mix( base, vec3( reliefY ), 0.52 * w.x );');
    expect(shader('relief')).toContain('field = 0.405 * w.x * dayField + 0.64 * eveningField;');
    expect(shader('relief')).toContain('#ifndef SG_DL_WOOD\nvec2 sgDaylightPassage(');
    expect(shader('relief')).toContain(
      '#ifndef SG_DL_WOOD\n  vec2 passage = sgDaylightPassage( p, nn );',
    );
    expect(shader('parquet')).toContain('#define SG_DL_WOOD 1\n');
    expect(shader('parquet')).toContain('#ifndef SG_DL_WOOD\nvec2 sgDaylightPassage(');
    expect(shader('parquet')).toContain(
      '#ifndef SG_DL_WOOD\n  vec2 passage = sgDaylightPassage( p, nn );',
    );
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
    // The wood program also requires the final outgoing-light line for the parquet return.
    const wood = new THREE.MeshStandardMaterial({ name: 'parquet' });
    wood.onBeforeCompile = (shader) => {
      shader.vertexShader = THREE.ShaderLib.standard.vertexShader;
      shader.fragmentShader = `uniform vec3 sgState;\n${THREE.ShaderLib.standard.fragmentShader
        .replace(
          '#include <lights_fragment_maps>',
          '#include <lights_fragment_maps>\nvec3 lightMapIrradiance = lmpRead(lightMap, sgP, sgRc) * lightMapIntensity;',
        )
        .replace(OUTGOING_LINE, 'vec3 outgoingLight = totalDiffuse;')}`;
    };
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), wood));
    installDaylight(root);
    expect(() => compile(wood)).toThrow(/daylight anchors/);
  });
});
