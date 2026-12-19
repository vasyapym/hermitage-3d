// rooms/st-george/cloth-address.ts
/**
 * Head cloth-address: deterministic address binding for the delivered throne-cloth
 * geometry (material slot 11). At mount, the decoded cloth triangles are matched
 * against the compact law-derived patch table and receive one room-local vertex
 * attribute, `sgCloth` = vec3(role, u, v): the patch role id, and two metric surface
 * coordinates in metres measured from the patch's real edges. Role 0 is ordinary
 * cloth (the canopy backing and the dais tops stay unbound). No ornament is drawn
 * and no visible result changes in this head.
 *
 * The match tolerance is 1e-3 m: the delivered quantized positions sit within
 * 3.1e-4 m of the law corners and the nearest distinct cloth face separation is
 * 8.5e-3 m (drape thickness), so the tolerance is unambiguous. No runtime law JSON
 * is imported; the generated table carries only the 18 intended patch rectangles.
 */
import * as THREE from 'three';
import type { RoomLedger } from '../../src/world/registry';
import {
  CLOTH_ADDRESS_ATTRIBUTE,
  CLOTH_PATCHES,
  type ClothCoord,
  type ClothPatch,
} from './cloth-address.generated';

export type { ClothCoord, ClothPatch, ClothRole, ClothVec3 } from './cloth-address.generated';
export { CLOTH_ADDRESS_ATTRIBUTE, CLOTH_PATCHES, CLOTH_ROLES } from './cloth-address.generated';

/** Material name of the throne-cloth primitive (slot 11). */
export const CLOTH_MATERIAL_NAME = 'throne-cloth';

/** Role 0: ordinary cloth (no decorative role; u = v = 0). */
export const CLOTH_PLAIN_ROLE = 0;

/** Metres: decoded corner error (~3.1e-4) vs the nearest face separation (8.5e-3). */
export const CLOTH_ADDRESS_EPSILON = 1e-3;

type Point = readonly [number, number, number];

function worldPositions(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): Float64Array {
  const position = geometry.getAttribute('position');
  if (position === undefined) throw new Error('st-george: cloth geometry has no position');
  // BufferAttribute.getX/Y/Z denormalize the delivered int16 normalized accessor.
  const out = new Float64Array(position.count * 3);
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    point.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(matrix);
    out[i * 3] = point.x;
    out[i * 3 + 1] = point.y;
    out[i * 3 + 2] = point.z;
  }
  return out;
}

function crossesPositive(points: readonly Point[], normal: readonly number[]): boolean {
  const [a, b, c] = points as [Point, Point, Point];
  const e1x = b[0] - a[0];
  const e1y = b[1] - a[1];
  const e1z = b[2] - a[2];
  const e2x = c[0] - a[0];
  const e2y = c[1] - a[1];
  const e2z = c[2] - a[2];
  const cx = e1y * e2z - e1z * e2y;
  const cy = e1z * e2x - e1x * e2z;
  const cz = e1x * e2y - e1y * e2x;
  return cx * normal[0]! + cy * normal[1]! + cz * normal[2]! > 0;
}

function matchPatch(points: readonly Point[]): ClothPatch | null {
  const epsilon = CLOTH_ADDRESS_EPSILON;
  for (const patch of CLOTH_PATCHES) {
    const normal = patch.normal;
    const axis = Math.abs(normal[0]!) === 1 ? 0 : Math.abs(normal[1]!) === 1 ? 1 : 2;
    const a = (axis + 1) % 3;
    const b = (axis + 2) % 3;
    let inside = true;
    for (const point of points) {
      if (Math.abs(point[axis] - patch.min[axis]) > epsilon) {
        inside = false;
        break;
      }
      if (
        point[a]! < patch.min[a]! - epsilon ||
        point[a]! > patch.max[a]! + epsilon ||
        point[b]! < patch.min[b]! - epsilon ||
        point[b]! > patch.max[b]! + epsilon
      ) {
        inside = false;
        break;
      }
    }
    if (inside && crossesPositive(points, normal)) return patch;
  }
  return null;
}

/** Maps a decoded vertex onto a patch axis coordinate, snapping the quantized corner to its edge. */
function axisCoordinate(spec: ClothCoord, value: number, extent: number): number {
  const raw = spec.dir * (value - spec.origin);
  if (raw <= CLOTH_ADDRESS_EPSILON) return 0;
  if (raw >= extent - CLOTH_ADDRESS_EPSILON) return extent;
  return raw;
}

function bindGeometry(
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  ledger: RoomLedger,
): void {
  if (geometry.hasAttribute(CLOTH_ADDRESS_ATTRIBUTE)) return;
  const positions = worldPositions(geometry, matrix);
  const vertexCount = positions.length / 3;
  const index = geometry.getIndex();
  const cornerCount = index === null ? vertexCount : index.count;
  const triangleCount = Math.floor(cornerCount / 3);
  const data = new Float32Array(vertexCount * 3);
  const assigned = new Int16Array(vertexCount).fill(-1);
  for (let t = 0; t < triangleCount; t += 1) {
    const ids = [0, 1, 2].map((k) =>
      index === null ? t * 3 + k : (index.getX(t * 3 + k) as number),
    );
    const points = ids.map(
      (id) => [positions[id * 3]!, positions[id * 3 + 1]!, positions[id * 3 + 2]!] as Point,
    );
    const patch = matchPatch(points);
    if (patch === null) continue;
    for (let k = 0; k < 3; k += 1) {
      const id = ids[k]!;
      const role = patch.role;
      if (assigned[id] === -1) assigned[id] = role;
      else if (assigned[id] !== role)
        throw new Error('st-george: cloth address shared vertex crosses roles');
      const point = points[k]!;
      data[id * 3] = role;
      data[id * 3 + 1] = axisCoordinate(patch.u, point[patch.u.axis]!, patch.width);
      data[id * 3 + 2] = axisCoordinate(patch.v, point[patch.v.axis]!, patch.height);
    }
  }
  geometry.setAttribute(CLOTH_ADDRESS_ATTRIBUTE, new THREE.BufferAttribute(data, 3, false));
  ledger.register('st-george', 'geometry', data.byteLength, `clothAddress/${geometry.uuid}`);
}

/**
 * Binds the throne-cloth primitive of a parsed room root. Called once per mount
 * (rooms/st-george/room.ts); the attribute lives on the parsed geometry and is
 * disposed with it by disposeParsed, so re-entry binds the new geometry again.
 */
export function bindClothAddress(root: THREE.Object3D, ledger: RoomLedger): void {
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!materials.some((material) => material.name === CLOTH_MATERIAL_NAME)) return;
    bindGeometry(mesh.geometry, mesh.matrixWorld, ledger);
  });
}
