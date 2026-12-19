/*
 * Head cloth-address: derives the compact throne-cloth patch table from the
 * authoritative law (tools/st-george/law.mjs) and writes the client-side
 * generated module. Deterministic; never changes the room assets.
 *
 * Each intended face gets one role. u/v are metric coordinates in the face
 * plane, measured from the named edge (from: 'min' | 'max') inward in metres.
 * The runtime binder in rooms/st-george/cloth-address.ts matches decoded
 * triangles against these rectangles and writes (role, u, v) per vertex.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLaw } from './law.mjs';

/** The throne-cloth material slot in law.materialSlots / the delivered glb. */
export const CLOTH_SLOT = 11;

const AXIS = { x: 0, y: 1, z: 2 };

/**
 * Intended visible cloth patches, grouped by the later shader heads:
 * carpet-galloon (1-3), velvet-falls (4-7), embroidered-valance (8-15),
 * seat-upholstery (16-18). Role 0 is ordinary cloth (backing / dais tops).
 *
 * Coordinate rules:
 * - vertical faces, normal -x (all west-facing fronts/ends): u = +z from min z,
 *   v = down from max y;
 * - vertical faces, normal ±z (inner edges / return inner faces): u = +x from
 *   min x on both sides (paired faces agree, not mirrored), v = down from max y;
 * - cushion top (+y): u = +z from min z, v = +x from min x (front to back);
 * - valance front underside (-y): u = +z from min z, v = +x from min x;
 * - return undersides (-y): u = +x from min x, v = 0 at the inner edge,
 *   growing outward to 0.03 (south return inner edge = max z; north = min z).
 */
export const CLOTH_PATCH_SPECS = [
  {
    role: 1,
    key: 'carpet-riser-0',
    face: 'dais-0/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 2,
    key: 'carpet-riser-1',
    face: 'dais-1/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 3,
    key: 'carpet-riser-2',
    face: 'dais-2/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 4,
    key: 'fall-south-front',
    face: 'canopy-drape--1/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 5,
    key: 'fall-south-inner',
    face: 'canopy-drape--1/north',
    u: { axis: 'x', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 6,
    key: 'fall-north-front',
    face: 'canopy-drape-1/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 7,
    key: 'fall-north-inner',
    face: 'canopy-drape-1/south',
    u: { axis: 'x', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 8,
    key: 'valance-front-face',
    face: 'valance-front/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 9,
    key: 'valance-front-underside',
    face: 'valance-front/bottom',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'x', from: 'min' },
  },
  {
    role: 10,
    key: 'valance-return-south-end',
    face: 'valance-side--1/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 11,
    key: 'valance-return-south-underside',
    face: 'valance-side--1/bottom',
    u: { axis: 'x', from: 'min' },
    v: { axis: 'z', from: 'max' },
  },
  {
    role: 12,
    key: 'valance-return-south-inner',
    face: 'valance-side--1/north',
    u: { axis: 'x', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 13,
    key: 'valance-return-north-end',
    face: 'valance-side-1/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 14,
    key: 'valance-return-north-underside',
    face: 'valance-side-1/bottom',
    u: { axis: 'x', from: 'min' },
    v: { axis: 'z', from: 'min' },
  },
  {
    role: 15,
    key: 'valance-return-north-inner',
    face: 'valance-side-1/south',
    u: { axis: 'x', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 16,
    key: 'seat-cushion-front',
    face: 'cushion/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
  {
    role: 17,
    key: 'seat-cushion-top',
    face: 'cushion/top',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'x', from: 'min' },
  },
  {
    role: 18,
    key: 'seat-back-front',
    face: 'back/west',
    u: { axis: 'z', from: 'min' },
    v: { axis: 'y', from: 'max' },
  },
];

const round6 = (value) => {
  const rounded = Math.round(value * 1e6) / 1e6;
  return rounded === 0 ? 0 : rounded;
};
const num = (value) => String(round6(value));
const camel = (key) => key.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

function findFace(law, id) {
  const hits = [];
  for (const cls of law.classes)
    for (const instance of cls.instances)
      for (const face of instance.faces ?? []) if (face.id === id) hits.push(face);
  if (hits.length !== 1) throw new Error(`cloth-address: face ${id} occurs ${hits.length} times`);
  const face = hits[0];
  if (face.materialSlot !== CLOTH_SLOT)
    throw new Error(`cloth-address: ${id} is slot ${face.materialSlot}, not ${CLOTH_SLOT}`);
  if (face.visibility !== 'exported') throw new Error(`cloth-address: ${id} is not exported`);
  return face;
}

function describePatch(law, spec) {
  const face = findFace(law, spec.face);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const vertex of face.vertices) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], vertex[axis]);
      max[axis] = Math.max(max[axis], vertex[axis]);
    }
  }
  const normal = face.normal.map(round6);
  const normalAxis = normal.findIndex((value) => Math.abs(value) === 1);
  if (normalAxis < 0 || normal.filter((value) => value !== 0).length !== 1)
    throw new Error(`cloth-address: ${spec.face} normal is not a signed axis`);
  const coord = (axisName, from) => {
    const axis = AXIS[axisName];
    if (axis === undefined || axis === normalAxis)
      throw new Error(`cloth-address: ${spec.face} coordinate axis ${axisName} is invalid`);
    const origin = from === 'min' ? min[axis] : max[axis];
    const dir = from === 'min' ? 1 : -1;
    return { axis, origin: round6(origin), dir };
  };
  const u = coord(spec.u.axis, spec.u.from);
  const v = coord(spec.v.axis, spec.v.from);
  if (u.axis === v.axis) throw new Error(`cloth-address: ${spec.face} u and v share an axis`);
  return {
    role: spec.role,
    key: spec.key,
    face: spec.face,
    normal,
    min: min.map(round6),
    max: max.map(round6),
    u,
    v,
    width: round6(max[u.axis] - min[u.axis]),
    height: round6(max[v.axis] - min[v.axis]),
  };
}

export function clothPatches(law = buildLaw()) {
  return CLOTH_PATCH_SPECS.map((spec) => describePatch(law, spec));
}

export function serializeClothAddress(law = buildLaw()) {
  const patches = clothPatches(law);
  const lines = [];
  lines.push('// Generated by tools/st-george/cloth-address.mjs from tools/st-george/law.mjs.');
  lines.push('// Do not edit by hand. Head cloth-address; no runtime law import.');
  lines.push('');
  lines.push('/** Vertex attribute carried by the throne-cloth geometry: vec3 (role, u, v). */');
  lines.push("export const CLOTH_ADDRESS_ATTRIBUTE = 'sgCloth';");
  lines.push('');
  lines.push('/** Role ids grouped by the later shader heads (0 = ordinary cloth). */');
  lines.push('export const CLOTH_ROLES = {');
  for (const patch of patches) lines.push(`  ${camel(patch.key)}: ${patch.role},`);
  lines.push('} as const;');
  lines.push('');
  lines.push('export type ClothRole = (typeof CLOTH_ROLES)[keyof typeof CLOTH_ROLES];');
  lines.push('export type ClothAxis = 0 | 1 | 2;');
  lines.push(
    'export type ClothCoord = Readonly<{ axis: ClothAxis; origin: number; dir: 1 | -1 }>;',
  );
  lines.push('export type ClothVec3 = readonly [number, number, number];');
  lines.push('export type ClothPatch = Readonly<{');
  lines.push('  role: ClothRole;');
  lines.push('  key: string;');
  lines.push('  face: string;');
  lines.push('  normal: ClothVec3;');
  lines.push('  min: ClothVec3;');
  lines.push('  max: ClothVec3;');
  lines.push('  u: ClothCoord;');
  lines.push('  v: ClothCoord;');
  lines.push('  width: number;');
  lines.push('  height: number;');
  lines.push('}>;');
  lines.push('');
  lines.push('export const CLOTH_PATCHES: readonly ClothPatch[] = [');
  for (const patch of patches) {
    lines.push('  {');
    lines.push(`    role: ${patch.role},`);
    lines.push(`    key: '${patch.key}',`);
    lines.push(`    face: '${patch.face}',`);
    lines.push(`    normal: [${patch.normal.map(num).join(', ')}],`);
    lines.push(`    min: [${patch.min.map(num).join(', ')}],`);
    lines.push(`    max: [${patch.max.map(num).join(', ')}],`);
    lines.push(
      `    u: { axis: ${patch.u.axis}, origin: ${num(patch.u.origin)}, dir: ${patch.u.dir} },`,
    );
    lines.push(
      `    v: { axis: ${patch.v.axis}, origin: ${num(patch.v.origin)}, dir: ${patch.v.dir} },`,
    );
    lines.push(`    width: ${num(patch.width)},`);
    lines.push(`    height: ${num(patch.height)},`);
    lines.push('  },');
  }
  lines.push('];');
  lines.push('');
  return `${lines.join('\n')}`;
}

export function main() {
  const path = fileURLToPath(
    new URL('../../rooms/st-george/cloth-address.generated.ts', import.meta.url),
  );
  const source = serializeClothAddress();
  writeFileSync(path, source, 'utf8');
  return { path, bytes: Buffer.byteLength(source), patches: clothPatches().length };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = main();
  process.stdout.write(
    `cloth-address: ${result.patches} patches, ${result.bytes} B → ${result.path}\n`,
  );
}
