// tests/st-george-valance.test.ts
// Head embroidered-valance: eleven-unit layout / cord-axis alignment / closing bays /
// vertical fit and the role-8-only cloth-program scope.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOTH_PATCHES, CLOTH_ROLES } from '../rooms/st-george/cloth-address';
import { FALL_LAYOUT } from '../rooms/st-george/cloth-falls';
import {
  CLOTH_ORNAMENT_CACHE_SUFFIX,
  installClothOrnament,
} from '../rooms/st-george/cloth-material';
import { VALANCE_LAYOUT } from '../rooms/st-george/cloth-valance';
import { applyTechnique, disposeTechnique } from '../src/assets/blend-gl';
import type { RoomLedger, StateId } from '../src/world/registry';

const valancePatch = CLOTH_PATCHES.find(
  (candidate) => candidate.role === CLOTH_ROLES.valanceFrontFace,
)!;

describe('embroidered valance — layout, alignment and fit', () => {
  it('sets out eleven complete units from the throne axis and the two sewn verticals', () => {
    const l = VALANCE_LAYOUT;
    expect(l.count).toBe(11);
    expect(l.count % 2).toBe(1);
    expect(l.centralCount).toBe(9);
    expect(l.width).toBeCloseTo(2 * (0.682333 + 4 * 0.44406), 3);
    expect(l.width).toBe(valancePatch.width);
    expect(l.height).toBe(valancePatch.height);
    expect(valancePatch.normal).toEqual([-1, 0, 0]);
    expect(valancePatch.u.axis).toBe(2);
    expect(valancePatch.v.axis).toBe(1);
    expect(valancePatch.v.dir).toBe(-1);
    expect(valancePatch.v.origin).toBeCloseTo(15, 6);
    expect(l.height).toBeCloseTo(0.34, 6);
    // The valance front is centred on the throne axis z = 14.5.
    expect(valancePatch.min[2]! + l.width / 2).toBeCloseTo(14.5, 5);
    expect(l.centralCount % 2).toBe(1);

    const p = l.interiorPitch;
    expect(p).toBeCloseTo((l.width / 2 - l.axisA) / 4, 9);
    const interiorCentres = Array.from(
      { length: l.centralCount },
      (_, i) => l.centre + (i - 4) * p,
    );
    // Middle device is centred on the throne/valance centre, not on a join.
    expect(interiorCentres[4]).toBeCloseTo(l.width / 2, 9);
    // The two outer interior fan axes match the actual sewn cord axes.
    expect(interiorCentres[0]).toBeCloseTo(FALL_LAYOUT.valanceAxisU.south, 6);
    expect(interiorCentres[8]).toBeCloseTo(FALL_LAYOUT.valanceAxisU.north, 5);
    expect(l.axisA).toBeCloseTo(interiorCentres[0]!, 9);
    expect(l.axisNorth).toBeCloseTo(interiorCentres[8]!, 9);
    expect(l.axisA + l.axisNorth).toBeCloseTo(l.width, 5);
    expect(l.runStart).toBeCloseTo(l.axisA - p / 2, 9);
    expect(l.runEnd).toBeCloseTo(l.width - l.runStart, 9);
    expect(l.runEnd - l.runStart).toBeCloseTo(l.centralCount * p, 9);
  });

  it('adds a symmetric complete closing bay at each end with positive red margins', () => {
    const l = VALANCE_LAYOUT;
    const e = l.closingPitch;
    expect(e).toBeGreaterThan(0);
    expect(e).toBeLessThan(l.interiorPitch);
    expect(e / l.interiorPitch).toBeGreaterThan(0.85);
    expect(e / l.interiorPitch).toBeLessThan(0.95);
    // Closing pitches continue the run exactly to the outer cell boundaries.
    expect(l.margin + e).toBeCloseTo(l.runStart, 9);
    expect(l.runEnd + e).toBeCloseTo(l.width - l.margin, 9);
    const leftEnd = l.margin + e / 2;
    const rightEnd = l.width - l.margin - e / 2;
    expect(leftEnd + rightEnd).toBeCloseTo(l.width, 9);
    expect(leftEnd - e / 2).toBe(l.margin);
    expect(rightEnd + e / 2).toBeCloseTo(l.width - l.margin, 9);
    // Full eleven centres are spaced from margin to margin and mirrored about the axis.
    const centres = [
      leftEnd,
      ...Array.from({ length: l.centralCount }, (_, i) => l.centre + (i - 4) * l.interiorPitch),
      rightEnd,
    ].sort((a, b) => a - b);
    expect(centres).toHaveLength(l.count);
    for (let i = 0; i < centres.length; i += 1) {
      expect(centres[i]! + centres[centres.length - 1 - i]!).toBeCloseTo(l.width, 9);
    }
    // Positive plain red margins and the terminal knot oval fits inside the face.
    expect(l.margin).toBeGreaterThan(0);
    expect(l.margin - l.knotHalfWidth).toBeGreaterThan(0);
    // Closing fans are complete inside their bays and horizontally scaled by E/P.
    expect(l.endFanHalfWidth).toBeCloseTo(l.fanHalfWidth * (e / l.interiorPitch), 9);
    expect(l.endFanHalfWidth).toBeLessThan(e / 2);
    expect(l.fanHalfWidth).toBeLessThan(l.interiorPitch / 2);
    expect(l.interiorPitch / 2 - l.fanHalfWidth).toBeGreaterThan(l.knotHalfWidth);
  });

  it('fits the fans, foot, cord and knots above the fringe with a red interval below', () => {
    const l = VALANCE_LAYOUT;
    expect(l.fanTopV).toBeGreaterThan(0);
    expect(l.fanTopV).toBeLessThan(l.footV);
    expect(l.footV).toBeLessThan(l.height);
    // A little red separates the foot from the cord top at the low point.
    expect(l.cordLowV - l.cordHalfWidth).toBeGreaterThan(l.footBottomV);
    expect(l.cordLowV - l.cordHalfWidth - l.footBottomV).toBeGreaterThan(0);
    // The cord ends above the real gilt fringe at v = 0.34, leaving a red interval.
    expect(l.cordBottomV).toBeCloseTo(l.cordLowV + l.cordHalfWidth, 9);
    expect(l.height - l.cordBottomV).toBeGreaterThan(0.02);
    expect(l.cordHighV).toBeLessThan(l.cordLowV);
    // The wrapped knot is inside the face and clear of the top edge.
    expect(l.knotTopV).toBeGreaterThan(0);
    expect(l.knotBottomV).toBeLessThan(l.height);
    expect(l.knotHalfWidth * 2).toBeCloseTo(0.027, 6);
  });
});

describe('embroidered valance — cloth program dispatch', () => {
  const ledger = { register: vi.fn(), release: vi.fn() } as unknown as RoomLedger;
  const noRenderer = {} as THREE.WebGLRenderer;
  const states: readonly StateId[] = ['day', 'dusk', 'nightChandeliers'];

  afterEach(() => disposeTechnique('st-george'));

  it('dispatches role 8 only, leaving hidden valance roles 9–15 plain', () => {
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
      'float sgValB(',
      'float sgValSpan(',
      'vec2 sgValCentreW(',
      'vec2 sgValSideW(',
      'float sgValLeafSide(',
      'vec3 sgClothValance(',
      'float covBody = max( covFan, max( covCord, covKnot ) );',
      'vec3 deviceCol = red * ( 1.0 - covSeam - covBody )',
      'return mix( meanCol, deviceCol, deviceW );',
      'return sgClothFallFront( albedo, 0.70833 - uv.x, uv.y, px.x );',
      'return sgClothCarpetGalloon( albedo, uv, px.y );',
    ])
      expect(fs, symbol).toContain(symbol);
    const call = `if ( role == ${CLOTH_ROLES.valanceFrontFace.toFixed(5)} )\n    return sgClothValance( albedo, uv, dx, dy );`;
    expect(fs).toContain(call);
    expect(fs.split(call)).toHaveLength(2);
    // No dispatch for the concealed valance roles 9–15; seat roles 16–18 belong to the
    // seat drawing, not to the valance.
    for (const hidden of [
      CLOTH_ROLES.valanceFrontUnderside,
      CLOTH_ROLES.valanceReturnSouthEnd,
      CLOTH_ROLES.valanceReturnSouthUnderside,
      CLOTH_ROLES.valanceReturnSouthInner,
      CLOTH_ROLES.valanceReturnNorthEnd,
      CLOTH_ROLES.valanceReturnNorthUnderside,
      CLOTH_ROLES.valanceReturnNorthInner,
    ]) {
      expect(fs).not.toContain(`role == ${hidden.toFixed(5)}`);
    }
    for (const seatCall of [
      `if ( role == ${CLOTH_ROLES.seatCushionFront.toFixed(5)} )\n    return sgClothSeatFront( albedo, uv, dx, dy );`,
      `if ( role == ${CLOTH_ROLES.seatCushionTop.toFixed(5)} )\n    return sgClothSeatTop( albedo, uv );`,
      `if ( role == ${CLOTH_ROLES.seatBackFront.toFixed(5)} )\n    return sgClothSeatBack( albedo, uv, dx, dy );`,
    ]) {
      expect(fs).toContain(seatCall);
    }
  });
});
