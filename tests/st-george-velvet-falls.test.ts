// tests/st-george-velvet-falls.test.ts
// Head velvet-falls: the measured fall orientation and exposed descent, the straight
// opening cord and its valance axes, the foot overhang facts, and the cloth-program scope.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOTH_PATCHES, CLOTH_ROLES } from '../rooms/st-george/cloth-address';
import { FALL_LAYOUT } from '../rooms/st-george/cloth-falls';
import {
  CLOTH_ORNAMENT_CACHE_SUFFIX,
  installClothOrnament,
} from '../rooms/st-george/cloth-material';
import { applyTechnique, disposeTechnique } from '../src/assets/blend-gl';
import type { RoomLedger, StateId } from '../src/world/registry';

const patch = (role: number) => {
  const found = CLOTH_PATCHES.find((candidate) => candidate.role === role);
  if (found === undefined) throw new Error(`fixture: no patch for role ${role}`);
  return found;
};

const AXIS_Z = 14.5;

describe('velvet falls — orientation, exposure and cord layout', () => {
  it('maps s = 0 to the eagle-side edge on both fronts and t = 0 below the fringe', () => {
    const south = patch(CLOTH_ROLES.fallSouthFront);
    const north = patch(CLOTH_ROLES.fallNorthFront);
    expect(south.normal).toEqual([-1, 0, 0]);
    expect(north.normal).toEqual([-1, 0, 0]);
    expect(south.width).toBeCloseTo(0.708333, 6);
    expect(north.width).toBeCloseTo(south.width, 6);
    expect(south.height).toBeCloseTo(4.4, 6);
    expect(north.height).toBeCloseTo(south.height, 6);
    // role 4: u = +z from min z -> s = W - u is 0 at max z (the inner/eagle edge).
    // role 6: u = +z from min z -> s = u is 0 at min z (the inner/eagle edge).
    expect(Math.abs(south.max[2] - AXIS_Z)).toBeLessThan(Math.abs(south.min[2] - AXIS_Z));
    expect(Math.abs(north.min[2] - AXIS_Z)).toBeLessThan(Math.abs(north.max[2] - AXIS_Z));
    expect(Math.abs(south.max[2] - AXIS_Z)).toBeCloseTo(Math.abs(north.min[2] - AXIS_Z), 5);
    expect(Math.abs(south.min[2] - AXIS_Z)).toBeCloseTo(Math.abs(north.max[2] - AXIS_Z), 5);
    expect(south.v.origin).toBeCloseTo(15, 6);
    expect(south.v.dir).toBe(-1);
    expect(north.v.origin).toBeCloseTo(15, 6);
    expect(north.v.dir).toBe(-1);

    // The concealed 0.38 m drop is the valance face (measured) plus the 0.04 m fringe.
    const valance = patch(CLOTH_ROLES.valanceFrontFace);
    expect(FALL_LAYOUT.hiddenTop).toBeCloseTo(valance.height + 0.04, 6);
    expect(FALL_LAYOUT.exposedHeight).toBeCloseTo(south.height - 0.38, 6);
    expect(FALL_LAYOUT.width).toBe(south.width);
    expect(FALL_LAYOUT.height).toBe(south.height);
    // Exposed descent runs from the fringe's bottom edge (y 14.62) to the real mesh foot (y 10.6).
    expect(south.max[1]! - FALL_LAYOUT.hiddenTop).toBeCloseTo(14.62, 6);
    expect(south.max[1]! - FALL_LAYOUT.hiddenTop - FALL_LAYOUT.exposedHeight).toBeCloseTo(
      south.min[1]!,
      6,
    );
    expect(south.min[1]).toBeCloseTo(10.6, 6);
  });

  it('sews the opening cord inside each real hanging, mirrored about the throne axis', () => {
    const south = patch(CLOTH_ROLES.fallSouthFront);
    const north = patch(CLOTH_ROLES.fallNorthFront);
    const cord = FALL_LAYOUT.cord;
    expect(cord.centre - cord.halfWidth).toBeGreaterThan(0); // red strip inside the cord
    expect(cord.centre + cord.halfWidth).toBeLessThan(FALL_LAYOUT.width); // cord inside the cloth
    expect(cord.halfWidth * 2).toBeCloseTo(0.016, 6);

    // Physical z from each face's real origin: role 4 s = W - u, role 6 s = u.
    const southFromInner = cord.centre;
    const northFromInner = cord.centre;
    expect(southFromInner).toBeCloseTo(northFromInner, 9);
    expect(FALL_LAYOUT.cordZ.south).toBeCloseTo(south.max[2] - cord.centre, 5);
    expect(FALL_LAYOUT.cordZ.north).toBeCloseTo(north.min[2] + cord.centre, 5);
    expect((FALL_LAYOUT.cordZ.south + FALL_LAYOUT.cordZ.north) / 2).toBeCloseTo(AXIS_Z, 5);
    expect(FALL_LAYOUT.cordZ.south - south.min[2]!).toBeCloseTo(
      north.max[2]! - FALL_LAYOUT.cordZ.north,
      5,
    );
    // Body extents stay inside each hanging's z span with positive margins.
    expect(FALL_LAYOUT.cordZ.south - cord.halfWidth).toBeGreaterThan(south.min[2]!);
    expect(FALL_LAYOUT.cordZ.south + cord.halfWidth).toBeLessThan(south.max[2]!);
    expect(FALL_LAYOUT.cordZ.north - cord.halfWidth).toBeGreaterThan(north.min[2]!);
    expect(FALL_LAYOUT.cordZ.north + cord.halfWidth).toBeLessThan(north.max[2]!);
  });

  it('places the cord axes on the front valance at the documented inset u positions', () => {
    const valance = patch(CLOTH_ROLES.valanceFrontFace);
    const south = patch(CLOTH_ROLES.fallSouthFront);
    const north = patch(CLOTH_ROLES.fallNorthFront);
    // The valance front extends 0.03 m past the outer edge of each hanging.
    expect(valance.min[2]).toBeCloseTo(south.min[2]! - 0.03, 5);
    expect(valance.max[2]).toBeCloseTo(north.max[2]! + 0.03, 5);
    expect(FALL_LAYOUT.valanceWidth).toBe(valance.width);
    expect(FALL_LAYOUT.valanceAxisU.south).toBeCloseTo(0.682333, 5);
    expect(FALL_LAYOUT.valanceAxisU.north).toBeCloseTo(4.23481, 5);
    // Symmetric about the valance centre and well inside its extreme ends.
    expect(FALL_LAYOUT.valanceAxisU.south + FALL_LAYOUT.valanceAxisU.north).toBeCloseTo(
      valance.width,
      5,
    );
    expect(FALL_LAYOUT.valanceAxisU.south).toBeGreaterThan(0.03);
    expect(valance.width - FALL_LAYOUT.valanceAxisU.north).toBeGreaterThan(0.03);
  });

  it('records the real foot: symmetric 162 mm overhang past the upper carpet, cord inside it', () => {
    const south = patch(CLOTH_ROLES.fallSouthFront);
    const north = patch(CLOTH_ROLES.fallNorthFront);
    const upperCarpet = patch(CLOTH_ROLES.carpetRiser2);
    const southOverhang = upperCarpet.min[2] - south.min[2]!;
    const northOverhang = north.max[2]! - upperCarpet.max[2];
    expect(southOverhang).toBeCloseTo(0.161904, 5);
    expect(northOverhang).toBeCloseTo(southOverhang, 6);
    expect(FALL_LAYOUT.cordZ.south).toBeGreaterThan(upperCarpet.min[2]);
    expect(FALL_LAYOUT.cordZ.north).toBeLessThan(upperCarpet.max[2]);
    // Hanging foot y meets the upper step top y = 10.6.
    expect(south.min[1]).toBeCloseTo(upperCarpet.max[1]!, 6);
    expect(north.min[1]).toBeCloseTo(upperCarpet.max[1]!, 6);
  });
});

describe('velvet falls — cloth program dispatch', () => {
  const ledger = { register: vi.fn(), release: vi.fn() } as unknown as RoomLedger;
  const noRenderer = {} as THREE.WebGLRenderer;
  const states: readonly StateId[] = ['day', 'dusk', 'nightChandeliers'];

  afterEach(() => disposeTechnique('st-george'));

  it('dispatches fall fronts and inner faces by their generated role ids, carpet unchanged', () => {
    const material = new THREE.MeshStandardMaterial({ name: 'throne-cloth' });
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    const chart = new Map(
      states.map((state) => {
        const texture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
        texture.colorSpace = THREE.NoColorSpace;
        return [state, texture] as const;
      }),
    );
    applyTechnique(
      'a',
      'st-george',
      root,
      chart,
      { day: 1, dusk: 1, nightChandeliers: 1 },
      noRenderer,
      ledger,
    );
    installClothOrnament(root);
    expect(material.customProgramCacheKey()).toBe(
      `zimny-sg-chart-v2-a|${CLOTH_ORNAMENT_CACHE_SUFFIX}`,
    );
    const shader = {
      uniforms: {},
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
    };
    material.onBeforeCompile(
      shader as unknown as THREE.WebGLProgramParametersWithUniforms,
      noRenderer,
    );
    const fs = shader.fragmentShader;
    for (const symbol of [
      'float sgFallKeep(',
      'float sgFallB(',
      'vec3 sgClothFallFront(',
      'vec3 sgClothFallTurn(',
      'return sgClothCarpetGalloon( albedo, uv, px.y );',
    ])
      expect(fs, symbol).toContain(symbol);
    expect(fs).toContain(`if ( role == ${CLOTH_ROLES.fallSouthFront.toFixed(5)} )`);
    expect(fs).toContain(`if ( role == ${CLOTH_ROLES.fallNorthFront.toFixed(5)} )`);
    expect(fs).toContain(
      `if ( role == ${CLOTH_ROLES.fallSouthInner.toFixed(5)} || role == ${CLOTH_ROLES.fallNorthInner.toFixed(5)} )`,
    );
    expect(fs).toContain(
      `return sgClothFallFront( albedo, ${FALL_LAYOUT.width.toFixed(5)} - uv.x, uv.y, px.x );`,
    );
    expect(fs).toContain('return sgClothFallFront( albedo, uv.x, uv.y, px.x );');
    expect(fs).toContain('return sgClothFallTurn( albedo, uv.x );');
  });
});
