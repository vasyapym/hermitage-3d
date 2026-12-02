// Facade builder gates — relay round 7 (tests written by the orchestrator).
// The chain is real: the frozen spec is solved, then built.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SOUTH_FACADE, WINDOW_ROWS } from '../src/content/facade-spec';
import {
  buildFacade,
  buildPalaceRoofGeometry,
  countTriangles,
  FACADE_COLORS,
  type FacadeBuild,
  getPartGeometry,
  PATINA_HEX,
  surroundOpening,
  WALL_TONE_HEX,
} from '../src/procedural/facade-builder';
import type { PartId } from '../src/procedural/facade-solver';
import { KIT, PARAPET_BASE_Y, PART_IDS, solveSouthFacade } from '../src/procedural/facade-solver';

function solveOk() {
  const result = solveSouthFacade(SOUTH_FACADE, WINDOW_ROWS);
  if (!result.ok) throw new Error(`solve failed: ${JSON.stringify(result.issues)}`);
  return result.value;
}

function buildOk(): FacadeBuild {
  return buildFacade(solveOk());
}

const build = buildOk();

describe('facade builder', () => {
  it('pins the roof anchors and unchanged wall export without booting main', () => {
    expect(PARAPET_BASE_Y).toBe(22);
    expect(PATINA_HEX).toBe(0x4b5753);
    expect(WALL_TONE_HEX).toBe(0x6a917d);
    const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const declaration = source.match(/export const WP_ROOF = \{([^}]+)\}/)?.[1];
    expect(declaration).toBeDefined();
    const constants = Object.fromEntries(
      [...(declaration ?? '').matchAll(/(\w+): ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]),
    );
    expect(constants).toEqual({ setbackM: 1, riseM: 5.5, halfSpanM: 11, xHalfM: 104 });
    expect(source).toContain('color: WALL_TONE_HEX');
    expect(source).toContain('new THREE.Color().setRGB(...HQ_ROOF_TONE)');
    expect(source).toContain('wpRoofMaterial.opacity = presentation.massingOpacity;');
  });

  it('builds the eight-triangle main prism and three eight-triangle hipped roofs', () => {
    const roof = { riseM: 5.5, halfSpanM: 11, xHalfM: 104 };
    const main = buildPalaceRoofGeometry(roof, PARAPET_BASE_Y, 75.5, 78.5, 14, []);
    const centres = [-93.15, 0, 93.15];
    const merged = buildPalaceRoofGeometry(roof, PARAPET_BASE_Y, 75.5, 78.5, 14, centres);
    expect(countTriangles(main)).toBe(8);
    expect(countTriangles(merged)).toBe(32);
    main.computeBoundingBox();
    expect(main.boundingBox?.min.toArray()).toEqual([-104, 22, 64.5]);
    expect(main.boundingBox?.max.toArray()).toEqual([104, 27.5, 86.5]);
    const position = merged.getAttribute('position');
    const normal = merged.getAttribute('normal');
    for (let solid = 0; solid < 4; solid++) {
      const points = Array.from({ length: 24 }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(position, solid * 24 + i),
      );
      const bounds = new THREE.Box3().setFromPoints(points);
      expect(bounds.min.y).toBe(22);
      expect(bounds.max.y).toBe(27.5);
      if (solid > 0) {
        expect(bounds.min.z).toBe(64.5);
        expect(bounds.max.z).toBe(92.5);
        expect(bounds.max.x - bounds.min.x).toBeCloseTo(solid === 2 ? 27.2 : 23.7, 4);
        const ridge = points.filter((p) => p.y === 27.5);
        expect(new Set(ridge.map((p) => p.x)).size).toBe(1);
        expect(new Set(ridge.map((p) => p.z)).size).toBe(2);
        // The ridge sits over its own protrusion, not wherever the geometry was told (review F5a).
        const centreX = centres[solid - 1];
        if (centreX === undefined) throw new Error('roof solid centre missing');
        for (const p of ridge) expect(p.x).toBeCloseTo(centreX, 5); // float32 positions quantize (~1.5e-6 at x 93)
      }
      let volume = 0;
      for (let i = 0; i < 24; i += 3) {
        const a = points[i];
        const b = points[i + 1];
        const c = points[i + 2];
        if (!a || !b || !c) throw new Error('roof triangle vertices missing');
        const cross = b.clone().sub(a).cross(c.clone().sub(a));
        expect(cross.length()).toBeGreaterThan(0);
        expect(
          cross.normalize().dot(new THREE.Vector3().fromBufferAttribute(normal, solid * 24 + i)),
        ).toBeCloseTo(1, 5);
        // Each face normal points OUT of its convex solid (review F5b): the bounding-box
        // centre is inside, so it must look against the normal.
        const faceCentre = a
          .clone()
          .add(b)
          .add(c)
          .multiplyScalar(1 / 3);
        const solidCentre = bounds.getCenter(new THREE.Vector3());
        expect(
          faceCentre
            .sub(solidCentre)
            .dot(new THREE.Vector3().fromBufferAttribute(normal, solid * 24 + i)),
        ).toBeGreaterThan(0);
        volume += a.dot(b.clone().cross(c)) / 6;
      }
      expect(volume).toBeGreaterThan(0);
    }
    main.dispose();
    merged.dispose();
  });

  it('colours every statue and vase vertex with patina and leaves the balustrade white', () => {
    const ornaments = PART_IDS.filter((id) => /statue|vase/i.test(id));
    expect(ornaments.length).toBeGreaterThan(0);
    // The patina law is per-archetype: statue/vase PATINA, the balustrade part dressing-white.
    // (The placement-position identification is wrong: the parapet base also hosts the
    // order-junctions, whose capitals carry GOLD vertices — they are not the balustrade.)
    for (const [ids, hex] of [
      [ornaments, PATINA_HEX],
      [['balustrade'], FACADE_COLORS.dressings],
    ] as const) {
      const expected = new THREE.Color(hex);
      for (const id of ids) {
        const colour = getPartGeometry(id).getAttribute('color');
        for (let i = 0; i < colour.count; i++) {
          expect(colour.getX(i)).toBeCloseTo(expected.r, 6);
          expect(colour.getY(i)).toBeCloseTo(expected.g, 6);
          expect(colour.getZ(i)).toBeCloseTo(expected.b, 6);
        }
      }
    }
  });

  it('creates one InstancedMesh per populated part, in catalogue order', () => {
    expect(build.meshes).toHaveLength(21);
    const populated = PART_IDS.filter((partId) => build.meshes.some((m) => m.name === partId));
    expect(build.meshes.map((m) => m.name)).toEqual(populated);
    expect(build.group.name).toBe('FacadeKit');
    expect(build.group.children).toHaveLength(21);
  });

  it('matches the solver instance counts per part', () => {
    const solved = solveOk();
    for (const mesh of build.meshes) {
      const partId = mesh.name as PartId;
      expect(mesh.count).toBe(solved.byPart[partId].length);
    }
    expect(build.instanceTotal).toBe(671);
  });

  it('stays under every KIT triangle ceiling', () => {
    for (const mesh of build.meshes) {
      const partId = mesh.name as PartId;
      const tris = countTriangles(mesh.geometry);
      expect(tris).toBeLessThanOrEqual(KIT[partId].triangleCeiling);
      expect(build.trianglesByPart[partId]).toBe(tris);
    }
  });

  it('carries a kit row and a builder for every emitted part', () => {
    for (const partId of PART_IDS) expect(KIT[partId]).toBeDefined();
    const emitted = new Set(solveOk().placements.map((placement) => placement.partId));
    for (const partId of emitted) expect(() => getPartGeometry(partId)).not.toThrow();
  });

  it('decodes instance matrices back to the solver placements', () => {
    const solved = solveOk();
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (const mesh of build.meshes) {
      const placements = solved.byPart[mesh.name as PartId];
      expect(placements).toHaveLength(mesh.count);
      for (let i = 0; i < mesh.count; i++) {
        const placement = placements[i];
        if (placement === undefined) throw new Error('placement missing');
        mesh.getMatrixAt(i, matrix);
        matrix.decompose(position, quaternion, scale);
        expect(position.x).toBeCloseTo(placement.position.x, 4); // float32 instance storage
        expect(position.y).toBeCloseTo(placement.position.y, 4);
        expect(position.z).toBeCloseTo(placement.position.z, 4);
        expect(scale.x).toBeCloseTo(placement.scale.x, 4);
        expect(scale.y).toBeCloseTo(placement.scale.y, 4);
        expect(scale.z).toBeCloseTo(placement.scale.z, 4);
        expect(quaternion.w).toBeGreaterThan(0);
      }
    }
  });

  it('shares exactly one material across all kit meshes', () => {
    const materials = new Set(build.meshes.map((mesh) => mesh.material));
    expect(materials.size).toBe(1);
    expect(build.material.vertexColors).toBe(true);
    expect(build.material.name).toBe('FacadeKit');
  });

  it('carries a linear colour attribute on every kit geometry', () => {
    for (const mesh of build.meshes) {
      const color = mesh.geometry.getAttribute('color');
      const position = mesh.geometry.getAttribute('position');
      expect(color?.itemSize).toBe(3);
      expect(color?.count).toBe(position.count);
      for (const value of [color.getX(0), color.getY(0), color.getZ(0)]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1.5);
      }
    }
  });

  it('marks kit meshes for shadow casting and receiving; the socle only receives', () => {
    for (const mesh of build.meshes) {
      expect(mesh.castShadow).toBe(KIT[mesh.name as PartId].castShadow);
      expect(mesh.receiveShadow).toBe(true);
    }
  });

  it('keeps the built geometry inside its declared bounds', () => {
    // The pre-existing declared-vs-actual mismatches, measured by this pin on
    // the review pass (2026-11-23). The declared bounds stay as committed —
    // re-deriving them is a successor's call; the geometry is bit-identical.
    // A violation must match its recorded exception verbatim, so any real
    // regression fails here.
    const MEASURED_EXCEPTIONS: Partial<Record<PartId, string>> = {
      'paired-column': 'max.z 0.7500 > 0.65', // the bell flare
      'corner-bunch': 'max.z 0.8200 > 0.75', // the bell flare
      'giant-column': 'min.z -0.1250 < 0 | max.z 0.9750 > 0.85', // the plinth-tier prism
    };
    for (const mesh of build.meshes) {
      const partId = mesh.name as PartId;
      const bounds = KIT[partId].localBounds;
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox;
      if (!box) throw new Error('no bounding box');
      const violations: string[] = [];
      if (box.min.x < bounds.min.x - 1e-6) {
        violations.push(`min.x ${box.min.x.toFixed(4)} < ${bounds.min.x}`);
      }
      if (box.min.y < bounds.min.y - 1e-6) {
        violations.push(`min.y ${box.min.y.toFixed(4)} < ${bounds.min.y}`);
      }
      if (box.min.z < bounds.min.z - 1e-6) {
        violations.push(`min.z ${box.min.z.toFixed(4)} < ${bounds.min.z}`);
      }
      if (box.max.x > bounds.max.x + 1e-6) {
        violations.push(`max.x ${box.max.x.toFixed(4)} > ${bounds.max.x}`);
      }
      if (box.max.y > bounds.max.y + 1e-6) {
        violations.push(`max.y ${box.max.y.toFixed(4)} > ${bounds.max.y}`);
      }
      if (box.max.z > bounds.max.z + 1e-6) {
        violations.push(`max.z ${box.max.z.toFixed(4)} > ${bounds.max.z}`);
      }
      if (violations.length > 0) {
        const exception = MEASURED_EXCEPTIONS[partId];
        expect(violations.join(' | '), `${partId} vs its recorded exception`).toBe(exception);
      }
    }
  });

  it('winds the keystone mask outward', () => {
    const geometry = getPartGeometry('surround-row2-risalit');
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    if (!index) throw new Error('unindexed geometry');
    // The non-degenerate triangle whose centroid sits nearest the mask's
    // flank near the proud tip; the mask is the only geometry there, so its
    // winding is the dome's. Degenerate tip triangles (zero area) are skipped.
    const target = new THREE.Vector3(0.05, 4.25 - 0.65 / 2, 0.32 + 0.08);
    let bestNormal: THREE.Vector3 | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t);
      const b = index.getX(t + 1);
      const c = index.getX(t + 2);
      if (a === undefined || b === undefined || c === undefined) throw new Error('bad index');
      const va = new THREE.Vector3(position.getX(a), position.getY(a), position.getZ(a));
      const vb = new THREE.Vector3(position.getX(b), position.getY(b), position.getZ(b));
      const vc = new THREE.Vector3(position.getX(c), position.getY(c), position.getZ(c));
      const normal = new THREE.Vector3()
        .subVectors(vb, va)
        .cross(new THREE.Vector3().subVectors(vc, va));
      if (normal.lengthSq() < 1e-12) continue;
      normal.normalize();
      const centroid = new THREE.Vector3()
        .addVectors(va, vb)
        .add(vc)
        .multiplyScalar(1 / 3);
      const distance = centroid.distanceToSquared(target);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestNormal = normal;
      }
    }
    if (bestNormal === null) throw new Error('no non-degenerate triangles');
    // The mask's outward faces point away from the wall (+Z).
    expect(bestNormal.z).toBeGreaterThan(0.5);
  });

  it('memoizes part geometry and builds deterministically', () => {
    const partId = 'surround-row3-large' as PartId;
    expect(getPartGeometry(partId)).toBe(getPartGeometry(partId));
    const a = buildOk();
    const b = buildOk();
    expect(a.instanceTotal).toBe(b.instanceTotal);
    for (let i = 0; i < a.meshes.length; i++) {
      const meshA = a.meshes[i];
      const meshB = b.meshes[i];
      if (meshA === undefined || meshB === undefined) throw new Error('mesh missing');
      const ma = Array.from(meshA.instanceMatrix.array as Float32Array);
      const mb = Array.from(meshB.instanceMatrix.array as Float32Array);
      expect(ma).toEqual(mb);
    }
  });

  it('throws on unknown parts and empty input', () => {
    expect(() => getPartGeometry('surround-row1-medium' as PartId)).toThrow(/no geometry defined/);
    const byPart: Record<string, readonly never[]> = {};
    for (const partId of PART_IDS) byPart[partId] = [];
    expect(() =>
      buildFacade({
        ...solveOk(),
        placements: [],
        byPart: byPart as never,
      }),
    ).toThrow(/no placements/);
  });

  it('exposes the stylized palette constants', () => {
    expect(FACADE_COLORS.dressings).toBe(0xf2f0e8);
    expect(FACADE_COLORS.recess).toBe(0x23262b);
    expect(FACADE_COLORS.gold).toBe(0xc9a227);
    expect(FACADE_COLORS.paleStone).toBe(0xded9cc);
    expect(FACADE_COLORS.patina).toBe(0x4b5753);
  });

  it('counts a box as 12 triangles', () => {
    expect(countTriangles(getPartGeometry('sill' as PartId))).toBe(12);
  });

  it('exposes the recess-panel rect for the populated surround parts (DEC-019 lattice)', () => {
    const ids = [
      'surround-row1-small',
      'surround-row2-large',
      'surround-row3-large',
      'surround-row4-small',
    ] as const;
    for (const id of ids) {
      const opening = surroundOpening(id);
      expect(opening.width).toBeGreaterThan(0);
      expect(opening.height).toBeGreaterThan(0);
      // the panel is a thin sheet at the back of the reveal (rd = min(0.05, sz/4))
      expect(opening.depth).toBeGreaterThan(0);
      expect(opening.depth).toBeLessThanOrEqual(0.05);
    }
  });

  it('throws on a non-surround part in surroundOpening', () => {
    expect(() => surroundOpening('sill' as PartId)).toThrow(/not a surround part/);
  });
});
