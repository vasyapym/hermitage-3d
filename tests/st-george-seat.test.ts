// tests/st-george-seat.test.ts
// Head seat-upholstery: the exposed back opening and its tucked inset galloon, the cushion
// front piping/lip and cushion-top continuation, and the roles-16–18-only cloth program scope.
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOTH_PATCHES, CLOTH_ROLES } from '../rooms/st-george/cloth-address';
import {
  CLOTH_ORNAMENT_CACHE_SUFFIX,
  installClothOrnament,
} from '../rooms/st-george/cloth-material';
import { SEAT_LAYOUT } from '../rooms/st-george/cloth-seat';
import { applyTechnique, disposeTechnique } from '../src/assets/blend-gl';
import type { RoomLedger, StateId } from '../src/world/registry';

const patch = (role: number) => {
  const found = CLOTH_PATCHES.find((candidate) => candidate.role === role);
  if (found === undefined) throw new Error(`fixture: no patch for role ${role}`);
  return found;
};

describe('seat upholstery — exposed back opening and inset galloon', () => {
  it('opens the back face between the cushion top and the crest across the full width', () => {
    const front = patch(CLOTH_ROLES.seatCushionFront);
    const top = patch(CLOTH_ROLES.seatCushionTop);
    const back = patch(CLOTH_ROLES.seatBackFront);
    // Cushion front and top share the y = 11.25 top edge; back face is 1.0 × 1.35 m.
    expect(front.max[1]).toBeCloseTo(top.min[1]!, 6);
    expect(back.min[1]).toBeCloseTo(front.min[1]!, 6);
    expect(back.normal).toEqual([-1, 0, 0]);
    expect(top.normal).toEqual([0, 1, 0]);
    expect(back.u.axis).toBe(2);
    expect(back.v.axis).toBe(1);
    expect(back.v.dir).toBe(-1);
    expect(back.width).toBeCloseTo(1, 6);
    expect(back.height).toBeCloseTo(1.35, 6);
    // Exposed v runs from the crest line (v = 0) down to the cushion top: 1.25 m, with the
    // lower 0.10 m hidden under the cushion.
    expect(SEAT_LAYOUT.back.width).toBe(back.width);
    expect(SEAT_LAYOUT.back.height).toBe(back.height);
    expect(SEAT_LAYOUT.back.exposedBottomV).toBeCloseTo(1.25, 6);
    expect(SEAT_LAYOUT.back.exposedBottomV).toBeCloseTo(back.max[1]! - top.min[1]!, 6);
    expect(SEAT_LAYOUT.back.hiddenBottom).toBeCloseTo(0.1, 6);
  });

  it('insets one rounded galloon from the true opening and tucks it under the cushion', () => {
    const g = SEAT_LAYOUT.back.galloon;
    expect(g.inset).toBeGreaterThanOrEqual(0.055);
    expect(g.inset).toBeLessThanOrEqual(0.065);
    // Left, right and top sit exactly `inset` inside the exposed opening.
    expect(g.sideU.low).toBeCloseTo(g.inset, 9);
    expect(SEAT_LAYOUT.back.width - g.sideU.high).toBeCloseTo(g.inset, 9);
    expect(g.topV).toBeCloseTo(g.inset, 9);
    // Positive red reveal between the cord body and the exposed frame/boundary.
    expect(g.inset - g.halfWidth).toBeGreaterThan(0.04);
    // The bottom edge is taken past the cushion line, so both lower arcs stay hidden and
    // the side runs terminate tucked at the cushion instead of forming a bottom crossbar.
    expect(g.bottomV).toBeCloseTo(SEAT_LAYOUT.back.exposedBottomV + g.inset, 9);
    expect(g.arcStartV).toBeGreaterThan(SEAT_LAYOUT.back.exposedBottomV);
    expect(g.cornerRadius).toBeGreaterThanOrEqual(0.045);
    expect(g.cornerRadius).toBeLessThanOrEqual(0.06);
    expect(g.cornerRadius).toBeLessThan(g.half.u);
    expect(g.cornerRadius).toBeLessThan(g.half.v);
    // Body within the specified fine-galloon window; seam/crest share the chair family.
    expect(g.bodyWidth).toBeCloseTo(2 * g.halfWidth, 9);
    expect(g.bodyWidth).toBeGreaterThanOrEqual(0.01);
    expect(g.bodyWidth).toBeLessThanOrEqual(0.012);
    expect(SEAT_LAYOUT.back.thread.seamGain).toBeLessThan(1);
    for (const channel of SEAT_LAYOUT.back.thread.body) expect(channel).toBeGreaterThan(0);
    for (const channel of SEAT_LAYOUT.back.thread.crest) expect(channel).toBeGreaterThan(0);
  });

  it('gives the back a padded turn with held upper corners and a subtle centre', () => {
    const l = SEAT_LAYOUT.back;
    expect(l.turnGain).toBeGreaterThanOrEqual(0.78);
    expect(l.turnGain).toBeLessThanOrEqual(0.84);
    expect(l.centreGain).toBeGreaterThan(1);
    expect(l.centreGain).toBeGreaterThanOrEqual(1.035);
    expect(l.centreGain).toBeLessThanOrEqual(1.065);
    for (const span of [l.turn.side, l.turn.top, l.turn.seat]) {
      expect(span).toBeGreaterThanOrEqual(0.07);
      expect(span).toBeLessThanOrEqual(0.1);
    }
    // Upper corners are a little more held than the long sides.
    expect(l.turn.top).toBeGreaterThanOrEqual(l.turn.side);
  });
});

describe('seat upholstery — cushion front piping, lip and top continuation', () => {
  it('holds the piping below the top and leaves a readable roll above the bottom', () => {
    const f = SEAT_LAYOUT.cushionFront;
    const p = f.piping;
    expect(f.height).toBeCloseTo(0.1, 6);
    expect(p.centre).toBeGreaterThanOrEqual(0.019);
    expect(p.centre).toBeLessThanOrEqual(0.024);
    expect(p.bodyWidth).toBeCloseTo(2 * p.halfWidth, 9);
    expect(p.bodyWidth).toBeGreaterThanOrEqual(0.011);
    expect(p.bodyWidth).toBeLessThanOrEqual(0.013);
    // Piping sits inside the face with a red upper turn above and a red lip below.
    expect(p.topV).toBeGreaterThan(0);
    expect(p.bottomV).toBeLessThan(f.height);
    expect(p.centre).toBeLessThan(f.height - p.centre);
  });

  it('recovers to a full lip and turns down faster over the last 25–30 mm', () => {
    const f = SEAT_LAYOUT.cushionFront;
    expect(f.upperGain).toBeLessThan(1);
    expect(f.lipGain).toBeGreaterThanOrEqual(1.07);
    expect(f.lipGain).toBeLessThanOrEqual(1.11);
    expect(f.bottomGain).toBeGreaterThanOrEqual(0.68);
    expect(f.bottomGain).toBeLessThanOrEqual(0.76);
    expect(f.bottomGain).toBeLessThan(f.upperGain);
    expect(f.upperGain).toBeLessThan(f.lipGain);
    expect(f.recoveryEnd).toBeGreaterThanOrEqual(0.045);
    expect(f.recoveryEnd).toBeLessThanOrEqual(0.055);
    expect(f.recoveryEnd).toBeLessThan(f.lowerTurnStart);
    expect(f.lowerTurnLength).toBeGreaterThanOrEqual(0.025);
    expect(f.lowerTurnLength).toBeLessThanOrEqual(0.03);
    // End compression softens the ends without collapsing the lip below the bottom turn.
    const end = SEAT_LAYOUT.endCompression;
    expect(end.spread).toBeGreaterThanOrEqual(0.055);
    expect(end.spread).toBeLessThanOrEqual(0.075);
    expect(end.drop).toBeGreaterThan(0);
    expect(f.lipGain * (1 - end.drop)).toBeGreaterThan(f.bottomGain);
  });

  it('continues the front turn onto the top, fullers the centre, compresses at back and arms', () => {
    const f = SEAT_LAYOUT.cushionFront;
    const t = SEAT_LAYOUT.cushionTop;
    expect(t.depth).toBeCloseTo(0.65, 6);
    expect(t.width).toBeCloseTo(f.width, 6);
    // Same underlying textile gain at the shared front/top edge, one shared end factor.
    expect(t.frontGain).toBe(f.upperGain);
    expect(t.frontGain).toBeLessThan(t.centreGain);
    expect(t.centreGain).toBeGreaterThan(1);
    expect(t.centreGain).toBeLessThan(f.lipGain);
    expect(t.backGain).toBeLessThan(t.centreGain);
    expect(t.backGain).toBeLessThan(1);
    expect(t.riseEnd).toBeGreaterThan(0);
    expect(t.backStart).toBeGreaterThan(t.riseEnd);
    expect(t.backStart).toBeLessThan(t.depth);
    expect(SEAT_LAYOUT.endCompression.spread).toBeLessThan(t.width / 2);
  });
});

describe('seat upholstery — cloth program dispatch', () => {
  const ledger = { register: vi.fn(), release: vi.fn() } as unknown as RoomLedger;
  const noRenderer = {} as THREE.WebGLRenderer;
  const states: readonly StateId[] = ['day', 'dusk', 'nightChandeliers'];

  afterEach(() => disposeTechnique('st-george'));

  it('dispatches roles 16–18 only, with no pattern machinery and no gold on the top', () => {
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
      'float sgSeatEnds(',
      'vec3 sgSeatCord(',
      'vec3 sgClothSeatFront(',
      'vec3 sgClothSeatTop(',
      'vec3 sgClothSeatBack(',
    ])
      expect(fs, symbol).toContain(symbol);

    const dispatches = [
      `if ( role == ${CLOTH_ROLES.seatCushionFront.toFixed(5)} )\n    return sgClothSeatFront( albedo, uv, dx, dy );`,
      `if ( role == ${CLOTH_ROLES.seatCushionTop.toFixed(5)} )\n    return sgClothSeatTop( albedo, uv );`,
      `if ( role == ${CLOTH_ROLES.seatBackFront.toFixed(5)} )\n    return sgClothSeatBack( albedo, uv, dx, dy );`,
    ];
    for (const call of dispatches) {
      expect(fs).toContain(call);
      expect(fs.split(call)).toHaveLength(2);
    }
    // Role 0 backing and every non-seat role stay plain (no seat decoration on carpets,
    // falls, valance, concealed faces or the backing).
    expect(fs).not.toContain('role == 0.00000');
    for (const plain of [
      CLOTH_ROLES.valanceFrontUnderside,
      CLOTH_ROLES.valanceReturnSouthEnd,
      CLOTH_ROLES.valanceReturnNorthEnd,
    ]) {
      expect(fs).not.toContain(`role == ${plain.toFixed(5)}`);
    }

    // Extract the seat drawing block between its first helper and the next drawing block.
    const start = fs.indexOf('float sgSeatEnds(');
    const end = fs.indexOf('vec3 sgClothCarpetGalloon(');
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const seat = fs.slice(start, end);
    // No repeating pattern, motif cells, loops, extra uniforms or texture taps.
    for (const forbidden of ['for (', 'fract(', 'floor(', 'mod(', 'uniform', 'texture']) {
      expect(seat).not.toContain(forbidden);
    }
    // One shared cord colouring (union seam/body/crest, no double count) used by the front
    // and back only; the cushion top carries red gain alone (no gold perimeter/seam).
    const cordColourings = seat.split('sgClothApplyCord(').length - 1;
    expect(cordColourings).toBe(1);
    const topFn = seat.slice(
      seat.indexOf('vec3 sgClothSeatTop('),
      seat.indexOf('vec3 sgClothSeatBack('),
    );
    expect(topFn).not.toContain('sgSeatCord');
    expect(topFn).not.toContain('CordMasks');
    expect(topFn).toContain('sgSeatEnds(');
    // Front and top apply the same shared end factor and both multiply the incoming cloth.
    const frontFn = seat.slice(
      seat.indexOf('vec3 sgClothSeatFront('),
      seat.indexOf('vec3 sgClothSeatTop('),
    );
    expect(frontFn).toContain(`sgSeatEnds( uv.x, ${SEAT_LAYOUT.cushionFront.width.toFixed(5)} )`);
    expect(topFn).toContain(`sgSeatEnds( uv.x, ${SEAT_LAYOUT.cushionTop.width.toFixed(5)} )`);
    expect(frontFn).toContain('albedo * (');
    expect(topFn).toContain('albedo * (');
  });
});
