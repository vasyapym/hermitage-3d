// tests/st-george-cloth-address.test.ts
// Head cloth-address: the throne-cloth address binding against the authoritative
// law and the actual delivered glb triangles (decoded without touching the assets).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  bindClothAddress,
  CLOTH_ADDRESS_ATTRIBUTE,
  CLOTH_ADDRESS_EPSILON,
  CLOTH_PATCHES,
  CLOTH_PLAIN_ROLE,
  CLOTH_ROLES,
} from '../rooms/st-george/cloth-address';
import type { RoomLedger } from '../src/world/registry';
import { buildLaw, type Face, type Law } from '../tools/st-george/law.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const GLB = join(ROOT, 'public/assets/st-george/st-george.glb');
const GENERATED = join(ROOT, 'rooms/st-george/cloth-address.generated.ts');
const EPS = CLOTH_ADDRESS_EPSILON;

type Point = readonly [number, number, number];

// Independent patch inventory (key, law face, outward normal, width, height, metres).
const EXPECTED: readonly [string, string, readonly [number, number, number], number, number][] = [
  ['carpet-riser-0', 'dais-0/west', [-1, 0, 0], 5.666667, 0.2],
  ['carpet-riser-1', 'dais-1/west', [-1, 0, 0], 5.1, 0.2],
  ['carpet-riser-2', 'dais-2/west', [-1, 0, 0], 4.533333, 0.2],
  ['fall-south-front', 'canopy-drape--1/west', [-1, 0, 0], 0.708333, 4.4],
  ['fall-south-inner', 'canopy-drape--1/north', [0, 0, 1], 0.0085, 4.4],
  ['fall-north-front', 'canopy-drape-1/west', [-1, 0, 0], 0.708333, 4.4],
  ['fall-north-inner', 'canopy-drape-1/south', [0, 0, -1], 0.0085, 4.4],
  ['valance-front-face', 'valance-front/west', [-1, 0, 0], 4.917143, 0.34],
  ['valance-front-underside', 'valance-front/bottom', [0, -1, 0], 4.917143, 0.03],
  ['valance-return-south-end', 'valance-side--1/west', [-1, 0, 0], 0.03, 0.38],
  ['valance-return-south-underside', 'valance-side--1/bottom', [0, -1, 0], 1.264646, 0.03],
  ['valance-return-south-inner', 'valance-side--1/north', [0, 0, 1], 1.264646, 0.38],
  ['valance-return-north-end', 'valance-side-1/west', [-1, 0, 0], 0.03, 0.38],
  ['valance-return-north-underside', 'valance-side-1/bottom', [0, -1, 0], 1.264646, 0.03],
  ['valance-return-north-inner', 'valance-side-1/south', [0, 0, -1], 1.264646, 0.38],
  ['seat-cushion-front', 'cushion/west', [-1, 0, 0], 1, 0.1],
  ['seat-cushion-top', 'cushion/top', [0, 1, 0], 1, 0.65],
  ['seat-back-front', 'back/west', [-1, 0, 0], 1, 1.35],
];
const ROLE_BY_FACE = new Map(EXPECTED.map(([, face], index) => [face, index + 1]));
const EXCLUDED = ['dais-0/top', 'dais-1/top', 'dais-2/top', 'canopy-back/front'];

const crossDot = (a: Point, b: Point, c: Point, n: readonly number[]): number => {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const cx = e1[1] * e2[2] - e1[2] * e2[1];
  const cy = e1[2] * e2[0] - e1[0] * e2[2];
  const cz = e1[0] * e2[1] - e1[1] * e2[0];
  return cx * n[0]! + cy * n[1]! + cz * n[2]!;
};

function faceBounds(face: Face) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const vertex of face.vertices)
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis]!, vertex[axis]!);
      max[axis] = Math.max(max[axis]!, vertex[axis]!);
    }
  return { min, max };
}

function matchLawFaces(points: readonly Point[], faces: readonly Face[]): string[] {
  const hits: string[] = [];
  for (const face of faces) {
    const axis = Math.abs(face.normal[0]!) === 1 ? 0 : Math.abs(face.normal[1]!) === 1 ? 1 : 2;
    const { min, max } = faceBounds(face);
    let inside = true;
    for (const point of points) {
      if (Math.abs(point[axis]! - min[axis]!) > EPS) {
        inside = false;
        break;
      }
      const a = (axis + 1) % 3;
      const b = (axis + 2) % 3;
      if (
        point[a]! < min[a]! - EPS ||
        point[a]! > max[a]! + EPS ||
        point[b]! < min[b]! - EPS ||
        point[b]! > max[b]! + EPS
      ) {
        inside = false;
        break;
      }
    }
    if (inside && crossDot(points[0]!, points[1]!, points[2]!, face.normal) > 0) hits.push(face.id);
  }
  return hits;
}

type ClothFixture = {
  law: Law;
  faces: readonly Face[];
  exportedFaces: readonly Face[];
  raw: Int16Array;
  indices: Uint16Array;
  translation: number[];
  scale: number[];
  world: Float64Array;
  triangles: { ids: [number, number, number]; face: string; points: [Point, Point, Point] }[];
};

let fix!: ClothFixture;

async function loadFixture(): Promise<ClothFixture> {
  const law = buildLaw();
  const faces: Face[] = [];
  for (const cls of law.classes)
    for (const instance of cls.instances)
      for (const face of instance.faces) if (face.materialSlot === 11) faces.push(face);
  const exportedFaces = faces.filter((face) => face.visibility === 'exported');
  const decoder = await import(pathToFileURL(join(ROOT, 'tools/gltf/st-george-final-uv.mjs')).href);
  const doc = await decoder.decodeFinalUvDocument(readFileSync(GLB));
  const root = doc.getRoot();
  const node = root.listNodes().find((n: { getName(): string }) => n.getName() === 'throne-cloth');
  const mesh = root.listMeshes().find((m: { getName(): string }) => m.getName() === 'throne-cloth');
  if (!node || !mesh) throw new Error('fixture: throne-cloth node/primitive missing');
  const primitive = mesh.listPrimitives()[0];
  const position = primitive.getAttribute('POSITION');
  const raw = Int16Array.from(position.getArray());
  expect(position.getNormalized()).toBe(true);
  expect(position.getComponentType()).toBe(5122); // int16 normalized
  const indices = Uint16Array.from(primitive.getIndices().getArray());
  const translation = node.getTranslation() as number[];
  const scale = node.getScale() as number[];
  const world = new Float64Array(raw.length);
  for (let i = 0; i < raw.length; i += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      world[i + axis] = (raw[i + axis]! / 32767) * scale[axis]! + translation[axis]!;
    }
  }
  const point = (id: number): Point => [world[id * 3]!, world[id * 3 + 1]!, world[id * 3 + 2]!];
  const triangles: ClothFixture['triangles'] = [];
  for (let k = 0; k < indices.length; k += 3) {
    const ids = [indices[k]!, indices[k + 1]!, indices[k + 2]!] as [number, number, number];
    const points = [point(ids[0]), point(ids[1]), point(ids[2])] as [Point, Point, Point];
    const hits = matchLawFaces(points, exportedFaces);
    expect(hits, `actual triangle ${k / 3}`).toHaveLength(1);
    triangles.push({ ids, face: hits[0]!, points });
  }
  return { law, faces, exportedFaces, raw, indices, translation, scale, world, triangles };
}

type Bound = {
  root: THREE.Group;
  geometry: THREE.BufferGeometry;
  data: Float32Array;
  unrelated: THREE.BufferGeometry;
  ledger: { register: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> };
};

function buildBound(
  source: { raw: Int16Array; indices: Uint16Array } = fix,
  transform: { translation: number[]; scale: number[] } = fix,
): Bound {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(Int16Array.from(source.raw), 3, true),
  );
  geometry.setIndex(new THREE.BufferAttribute(Uint16Array.from(source.indices), 1, false));
  const material = new THREE.MeshStandardMaterial({ name: 'throne-cloth' });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.fromArray(transform.translation);
  mesh.scale.fromArray(transform.scale);
  root.add(mesh);
  const unrelated = new THREE.BufferGeometry();
  unrelated.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3),
  );
  unrelated.setIndex([0, 1, 2]);
  root.add(new THREE.Mesh(unrelated, new THREE.MeshStandardMaterial({ name: 'parquet' })));
  const register = vi.fn();
  const ledger = { register, release: vi.fn() };
  bindClothAddress(root, ledger as unknown as RoomLedger);
  const attribute = geometry.getAttribute(CLOTH_ADDRESS_ATTRIBUTE) as THREE.BufferAttribute;
  expect(attribute).toBeDefined();
  expect(attribute.itemSize).toBe(3);
  expect(attribute.normalized).toBe(false);
  return {
    root,
    geometry,
    data: attribute.array as Float32Array,
    unrelated,
    ledger,
  };
}

beforeAll(async () => {
  fix = await loadFixture();
});

describe('cloth-address table — generated drift and authoritative inventory', () => {
  it('regenerates the generated table byte for byte from the law', async () => {
    const generator = await import(
      pathToFileURL(join(ROOT, 'tools/st-george/cloth-address.mjs')).href
    );
    const source: string = generator.serializeClothAddress(fix.law);
    expect(source).toBe(readFileSync(GENERATED, 'utf8'));
    expect(generator.clothPatches(fix.law)).toEqual(CLOTH_PATCHES);
  });

  it('has the 18 intended patches with the expected roles, normals and dimensions', () => {
    expect(CLOTH_PATCHES).toHaveLength(EXPECTED.length);
    expect(CLOTH_PATCHES.map((patch) => patch.role)).toEqual(EXPECTED.map((_, index) => index + 1));
    for (let i = 0; i < EXPECTED.length; i += 1) {
      const [key, face, normal, width, height] = EXPECTED[i]!;
      const patch = CLOTH_PATCHES[i]!;
      expect(patch.key).toBe(key);
      expect(patch.face).toBe(face);
      expect(patch.normal).toEqual(normal);
      expect(patch.width).toBeCloseTo(width, 5);
      expect(patch.height).toBeCloseTo(height, 5);
    }
    const roles = CLOTH_ROLES as Record<string, number>;
    const camel = (key: string) => key.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
    for (const [index, row] of EXPECTED.entries()) {
      expect(roles[camel(row[0])]).toBe(index + 1);
    }
  });

  it('matches each patch to its authoritative law face and valid coordinate axes', () => {
    const lawFaces = new Map(fix.faces.map((face) => [face.id, face]));
    const exported = fix.exportedFaces.map((face) => face.id).sort();
    const intended = EXPECTED.map((row) => row[1]);
    expect([...intended, ...EXCLUDED].sort()).toEqual(exported);
    expect(new Set(intended).size).toBe(intended.length);
    for (const patch of CLOTH_PATCHES) {
      const face = lawFaces.get(patch.face);
      expect(face, patch.face).toBeDefined();
      expect(face!.materialSlot).toBe(11);
      expect(face!.visibility).toBe('exported');
      expect(patch.normal).toEqual(face!.normal.map((v) => Math.round(v * 1e6) / 1e6));
      const { min, max } = faceBounds(face!);
      for (let axis = 0; axis < 3; axis += 1) {
        expect(patch.min[axis]).toBeCloseTo(min[axis]!, 5);
        expect(patch.max[axis]).toBeCloseTo(max[axis]!, 5);
      }
      const normalAxis = patch.normal.findIndex((v) => Math.abs(v) === 1);
      expect(normalAxis).toBeGreaterThanOrEqual(0);
      expect(patch.u.axis).not.toBe(patch.v.axis);
      expect(patch.u.axis).not.toBe(normalAxis);
      expect(patch.v.axis).not.toBe(normalAxis);
      expect(patch.width).toBeGreaterThan(0);
      expect(patch.height).toBeGreaterThan(0);
      expect(patch.u.origin).toBeCloseTo(
        patch.u.dir === 1 ? patch.min[patch.u.axis]! : patch.max[patch.u.axis]!,
        5,
      );
      expect(patch.v.origin).toBeCloseTo(
        patch.v.dir === 1 ? patch.min[patch.v.axis]! : patch.max[patch.v.axis]!,
        5,
      );
      expect(patch.width).toBeCloseTo(patch.max[patch.u.axis]! - patch.min[patch.u.axis]!, 5);
      expect(patch.height).toBeCloseTo(patch.max[patch.v.axis]! - patch.min[patch.v.axis]!, 5);
    }
  });

  it('pins the paired inner edges and vertical height direction', () => {
    const byKey = new Map(CLOTH_PATCHES.map((patch) => [patch.key, patch]));
    for (const key of [
      'fall-south-inner',
      'fall-north-inner',
      'valance-return-south-inner',
      'valance-return-north-inner',
    ]) {
      const patch = byKey.get(key)!;
      expect(patch.u.axis).toBe(0);
      expect(patch.u.dir).toBe(1);
      expect(patch.u.origin).toBeCloseTo(patch.min[0]!, 5);
    }
    expect(byKey.get('fall-south-inner')!.u).toEqual(byKey.get('fall-north-inner')!.u);
    expect(byKey.get('fall-south-inner')!.v).toEqual(byKey.get('fall-north-inner')!.v);
    expect(byKey.get('valance-return-south-inner')!.u).toEqual(
      byKey.get('valance-return-north-inner')!.u,
    );
    expect(byKey.get('valance-return-south-inner')!.v).toEqual(
      byKey.get('valance-return-north-inner')!.v,
    );
    for (const patch of CLOTH_PATCHES) {
      if (patch.normal[1] === 0) {
        expect(patch.v.axis, patch.key).toBe(1);
        expect(patch.v.dir, patch.key).toBe(-1);
        expect(patch.v.origin, patch.key).toBeCloseTo(patch.max[1]!, 5);
        expect(patch.height, patch.key).toBeCloseTo(patch.max[1]! - patch.min[1]!, 5);
      }
    }
    for (let i = 0; i < 3; i += 1) {
      const riser = byKey.get(`carpet-riser-${i}`)!;
      expect(riser.normal).toEqual([-1, 0, 0]);
      expect(riser.height).toBeCloseTo(0.2, 6);
      expect(riser.v.origin).toBeCloseTo(riser.max[1]!, 6);
    }
  });
});

describe('cloth-address binding — actual delivered triangles', () => {
  it('binds all 18 intended faces, constant roles, finite snapped coordinates and exclusions', () => {
    const bound = buildBound();
    expect(bound.data).toHaveLength(fix.world.length);
    expect(bound.ledger.register).toHaveBeenCalledTimes(1);
    expect(bound.ledger.register).toHaveBeenCalledWith(
      'st-george',
      'geometry',
      bound.data.byteLength,
      expect.stringMatching(/^clothAddress\//),
    );
    expect(bound.unrelated.hasAttribute(CLOTH_ADDRESS_ATTRIBUTE)).toBe(false);

    const trianglesByFace = new Map<string, typeof fix.triangles>();
    for (const triangle of fix.triangles) {
      const list = trianglesByFace.get(triangle.face) ?? [];
      list.push(triangle);
      trianglesByFace.set(triangle.face, list);
      const roles = triangle.ids.map((id) => bound.data[id * 3]!);
      expect(roles[0]).toBe(roles[1]);
      expect(roles[1]).toBe(roles[2]);
      expect(roles[0]).toBe(ROLE_BY_FACE.get(triangle.face) ?? CLOTH_PLAIN_ROLE);
      for (const id of triangle.ids) {
        expect(
          [bound.data[id * 3]!, bound.data[id * 3 + 1]!, bound.data[id * 3 + 2]!].every(
            Number.isFinite,
          ),
        ).toBe(true);
      }
    }
    expect(fix.triangles).toHaveLength(44);
    expect([...trianglesByFace.keys()].sort()).toEqual(
      [...ROLE_BY_FACE.keys(), ...EXCLUDED].sort(),
    );
    for (const triangle of fix.triangles) {
      expect(trianglesByFace.get(triangle.face)).toHaveLength(2);
    }

    for (const patch of CLOTH_PATCHES) {
      const triangles = trianglesByFace.get(patch.face)!;
      const ids = [...new Set(triangles.flatMap((triangle) => triangle.ids))];
      expect(ids, patch.key).toHaveLength(4);
      const corners = new Set<string>();
      let countZeroU = 0;
      let countZeroV = 0;
      for (const id of ids) {
        expect(bound.data[id * 3]).toBe(patch.role);
        const u = bound.data[id * 3 + 1]!;
        const v = bound.data[id * 3 + 2]!;
        expect(Math.abs(u - 0) < 1e-4 || Math.abs(u - patch.width) < 1e-5).toBe(true);
        expect(Math.abs(v - 0) < 1e-4 || Math.abs(v - patch.height) < 1e-5).toBe(true);
        const uCorner = Math.abs(u) < 1e-4 ? 0 : patch.width;
        const vCorner = Math.abs(v) < 1e-4 ? 0 : patch.height;
        corners.add(`${uCorner},${vCorner}`);
        if (uCorner === 0) countZeroU += 1;
        if (vCorner === 0) countZeroV += 1;
        const point = [fix.world[id * 3]!, fix.world[id * 3 + 1]!, fix.world[id * 3 + 2]!] as Point;
        const expectedOriginU =
          patch.u.dir === 1 ? patch.min[patch.u.axis]! : patch.max[patch.u.axis]!;
        const expectedOriginV =
          patch.v.dir === 1 ? patch.min[patch.v.axis]! : patch.max[patch.v.axis]!;
        const expectedU = expectedOriginU + patch.u.dir * uCorner;
        const expectedV = expectedOriginV + patch.v.dir * vCorner;
        expect(Math.abs(point[patch.u.axis]! - expectedU), `${patch.key} u corner`).toBeLessThan(
          2 * EPS,
        );
        expect(Math.abs(point[patch.v.axis]! - expectedV), `${patch.key} v corner`).toBeLessThan(
          2 * EPS,
        );
      }
      expect(corners.size).toBe(4);
      expect(ids.length).toBe(4);
      expect(countZeroU).toBe(2);
      expect(countZeroV).toBe(2);
    }

    for (const faceId of EXCLUDED) {
      const triangles = trianglesByFace.get(faceId)!;
      const ids = [...new Set(triangles.flatMap((triangle) => triangle.ids))];
      for (const id of ids) {
        expect(bound.data[id * 3]).toBe(CLOTH_PLAIN_ROLE);
        expect(bound.data[id * 3 + 1]).toBe(0);
        expect(bound.data[id * 3 + 2]).toBe(0);
      }
    }
    const plainVertices = Array.from({ length: fix.world.length / 3 }, (_, i) => i).filter(
      (id) => bound.data[id * 3] === CLOTH_PLAIN_ROLE,
    );
    expect(plainVertices).toHaveLength(16);
  });

  it('orients the two broad fall fronts with s = 0 on the eagle side and v = 0 at the top', () => {
    const bound = buildBound();
    const axisZ = 14.5;
    for (const key of ['fall-south-front', 'fall-north-front'] as const) {
      const patch = CLOTH_PATCHES.find((candidate) => candidate.key === key)!;
      const ids = [
        ...new Set(fix.triangles.filter((t) => t.face === patch.face).flatMap((t) => t.ids)),
      ];
      expect(ids).toHaveLength(4);
      const corners = ids.map((id) => {
        const u = bound.data[id * 3 + 1]!;
        const v = bound.data[id * 3 + 2]!;
        const s = key === 'fall-south-front' ? patch.width - u : u;
        return {
          s,
          v,
          y: fix.world[id * 3 + 1]!,
          z: fix.world[id * 3 + 2]!,
        };
      });
      const s0 = corners.filter((corner) => Math.abs(corner.s) < 1e-4);
      const sW = corners.filter((corner) => Math.abs(corner.s - patch.width) < 1e-4);
      expect(s0).toHaveLength(2);
      expect(sW).toHaveLength(2);
      const innerDistance = Math.min(...sW.map((corner) => Math.abs(corner.z - axisZ)));
      for (const corner of s0) {
        expect(Math.abs(corner.z - axisZ)).toBeLessThan(innerDistance);
      }
      for (const corner of corners) {
        // v grows downward from the real top edge; the quantized corner sits within 2 epsilon.
        expect(Math.abs(corner.y - (patch.max[1]! - corner.v))).toBeLessThan(2 * EPS);
      }
    }
  });

  it('proves no delivered cloth vertex is shared across law faces', () => {
    const facesByVertex = new Map<number, Set<string>>();
    for (const triangle of fix.triangles) {
      for (const id of triangle.ids) {
        const set = facesByVertex.get(id) ?? new Set<string>();
        set.add(triangle.face);
        facesByVertex.set(id, set);
      }
    }
    expect(facesByVertex.size).toBe(88);
    for (const [id, faces] of facesByVertex) {
      expect(faces.size, `vertex ${id}`).toBe(1);
    }
    for (const face of [...ROLE_BY_FACE.keys(), ...EXCLUDED]) {
      const ids = new Set(fix.triangles.filter((t) => t.face === face).flatMap((t) => t.ids));
      expect(ids.size, face).toBe(4);
    }
    // The binding succeeded without a shared-vertex conflict.
    expect(() => buildBound()).not.toThrow();
  });

  it('leaves an unrecognised cloth face plain without stealing a neighbour role', () => {
    const raw = Int16Array.from(fix.raw);
    const shifted = new Set(
      fix.triangles.filter((t) => t.face === 'dais-0/west').flatMap((t) => t.ids),
    );
    const step = fix.scale[0]! / 32767;
    const delta = Math.round(0.01 / step); // 1 cm east: off the plane, beyond the 1 mm match
    for (const id of shifted) raw[id * 3] = raw[id * 3]! + delta;
    const bound = buildBound({ raw, indices: fix.indices }, fix);
    for (const id of shifted) {
      expect(bound.data[id * 3]).toBe(CLOTH_PLAIN_ROLE);
      expect(bound.data[id * 3 + 1]).toBe(0);
      expect(bound.data[id * 3 + 2]).toBe(0);
    }
    const remaining = new Set(
      fix.triangles
        .filter((t) => t.face !== 'dais-0/west')
        .flatMap((t) => t.ids)
        .filter((id) => !shifted.has(id)),
    );
    for (const id of remaining) {
      const face = fix.triangles.find((t) => t.face !== 'dais-0/west' && t.ids.includes(id))!.face;
      expect(bound.data[id * 3]).toBe(ROLE_BY_FACE.get(face) ?? CLOTH_PLAIN_ROLE);
    }
  });

  it('is deterministic across triangle order and binds a geometry once', () => {
    const baseline = buildBound().data.slice();
    const reordered = new Uint16Array(fix.indices.length);
    const triangleCount = fix.indices.length / 3;
    for (let t = 0; t < triangleCount; t += 1) {
      const source = (triangleCount - 1 - t) * 3;
      // Cyclic rotation preserves winding; only the triangle order changes.
      reordered[t * 3] = fix.indices[source + 1]!;
      reordered[t * 3 + 1] = fix.indices[source + 2]!;
      reordered[t * 3 + 2] = fix.indices[source]!;
    }
    const shuffled = buildBound({ raw: fix.raw, indices: reordered }, fix);
    expect(Array.from(shuffled.data)).toEqual(Array.from(baseline));

    const ledger = { register: vi.fn(), release: vi.fn() };
    const attribute = shuffled.geometry.getAttribute(CLOTH_ADDRESS_ATTRIBUTE);
    bindClothAddress(shuffled.root, ledger as unknown as RoomLedger);
    expect(ledger.register).not.toHaveBeenCalled();
    expect(shuffled.geometry.getAttribute(CLOTH_ADDRESS_ATTRIBUTE)).toBe(attribute);
  });
});
