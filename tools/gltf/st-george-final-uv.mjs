/* Geometry-only final-byte proof. UV equality uses raw quantized accessor arrays. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';

const CLASS_IDS = [
  'walls',
  'floor',
  'ceiling',
  'column-bases',
  'column-shafts',
  'column-capitals',
  'windows',
  'chandeliers',
  'dais-standards',
  'glazing-bars',
  'balconies',
  'balcony-rails',
  'cornice',
  'throne-dais',
  'throne-seat',
  'canopy',
  'eagle-plate',
  'relief-plate',
  'throne-wall',
  'throne-wall-niche',
  'ceiling-ornament',
  'parquet-ornament',
  // AL-SG-7/8 (the 2026-12-09 emits): the measured class-census refresh.
  'balusters',
  'ceiling-ribs',
];
const EPS = 2e-3;
const die = (message) => {
  throw new Error(`F1 final UV: ${message}`);
};
const row = () => ({ triangles: 0, collapsed: 0, texcoord0Collapsed: 0, texcoord1Collapsed: 0 });

function chunksOf(input) {
  const bytes = Buffer.from(input);
  if (
    bytes.length < 20 ||
    bytes.readUInt32LE(0) !== 0x46546c67 ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length
  )
    die('GLB header');
  let json, bin;
  for (let p = 12; p < bytes.length; ) {
    if (p + 8 > bytes.length) die('chunk header');
    const size = bytes.readUInt32LE(p),
      kind = bytes.readUInt32LE(p + 4);
    if (size % 4 || p + 8 + size > bytes.length) die('chunk bounds');
    const chunk = bytes.subarray(p + 8, p + 8 + size);
    if (kind === 0x4e4f534a) {
      if (json !== undefined) die('duplicate JSON');
      json = JSON.parse(chunk.toString('utf8'));
    } else if (kind === 0x004e4942) {
      if (bin !== undefined) die('duplicate BIN');
      bin = chunk;
    }
    p += 8 + size;
  }
  if (!json || !bin) die('missing JSON/BIN');
  return { json, bin };
}

/* Decode an in-memory, repacked GLB without reading images or writing scratch files. */
export async function decodeFinalUvDocument(bytes) {
  const { json, bin } = chunksOf(bytes);
  if (!json.buffers?.length || json.buffers[0].uri) die('missing implicit GLB buffer');
  if (json.buffers.some((b) => b.uri)) die('external geometry buffer');
  const compressed = (json.bufferViews ?? []).filter((b) => b.extensions?.EXT_meshopt_compression);
  if (!compressed.length) die('missing EXT_meshopt_compression buffer views');
  for (const b of compressed) {
    const e = b.extensions.EXT_meshopt_compression;
    if (
      e.buffer !== 0 ||
      !Number.isInteger(e.byteOffset ?? 0) ||
      !Number.isInteger(e.byteLength) ||
      (e.byteOffset ?? 0) < 0 ||
      e.byteLength < 1 ||
      (e.byteOffset ?? 0) + e.byteLength > bin.length
    ) {
      die('meshopt source bounds');
    }
  }
  // Restore the virtual decoded destination removed by the publication repack.
  // Keep compressed-source offsets in buffer 0; fallback byte offsets stay unchanged.
  if (!json.buffers[1]) {
    let fallbackLength = 0;
    for (const b of compressed) {
      const start = b.byteOffset ?? 0;
      if (
        !Number.isInteger(start) ||
        start < 0 ||
        !Number.isInteger(b.byteLength) ||
        b.byteLength < 1
      )
        die('fallback bounds');
      fallbackLength = Math.max(fallbackLength, start + b.byteLength);
      b.buffer = 1;
    }
    json.buffers.push({
      byteLength: fallbackLength,
      extensions: { EXT_meshopt_compression: { fallback: true } },
    });
  }
  // Texture payloads and material properties cannot affect this geometry census.
  // Removing their references avoids filesystem/network access for external KTX2s.
  json.materials = (json.materials ?? []).map((m) => ({ name: m.name ?? '' }));
  delete json.images;
  delete json.textures;
  delete json.samplers;
  json.buffers[0].uri = '@glb.bin';
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, ...KHRONOS_EXTENSIONS])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  return io.readJSON({ json, resources: { '@glb.bin': bin } });
}

function lawBoxes(law) {
  if (
    !Array.isArray(law.classes) ||
    law.classes.length !== CLASS_IDS.length ||
    new Set(law.classes.map((g) => g.id)).size !== CLASS_IDS.length ||
    CLASS_IDS.some((id) => !law.classes.some((g) => g.id === id))
  )
    die('law class ids');
  const boxes = [];
  for (const group of law.classes) {
    if (!Array.isArray(group.instances) || !group.instances.length)
      die(`empty law class ${group.id}`);
    for (const instance of group.instances) {
      let min, max;
      if (instance.min && instance.max) {
        min = [...instance.min];
        max = [...instance.max];
      } else if (instance.center && instance.size) {
        min = instance.center.map((v, k) => v - instance.size[k] / 2);
        max = instance.center.map((v, k) => v + instance.size[k] / 2);
      } else {
        min = [Infinity, Infinity, Infinity];
        max = [-Infinity, -Infinity, -Infinity];
        for (const face of instance.faces ?? [])
          for (const v of face.vertices) {
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k], v[k]);
              max[k] = Math.max(max[k], v[k]);
            }
          }
      }
      if (
        min.length !== 3 ||
        max.length !== 3 ||
        !min.every((v, k) => Number.isFinite(v) && Number.isFinite(max[k]) && v <= max[k])
      ) {
        die(`invalid law box ${group.id}/${instance.id}`);
      }
      boxes.push({ classId: group.id, min, max });
    }
  }
  return boxes;
}

function snapshot(primitive) {
  if (primitive.getMode() !== 4) die('non-triangle primitive');
  const position = primitive.getAttribute('POSITION');
  if (position?.getType() !== 'VEC3') die('missing POSITION');
  const uv = ['TEXCOORD_0', 'TEXCOORD_1'].map((semantic) => {
    const a = primitive.getAttribute(semantic);
    const array = a?.getArray();
    // The plates' mirror-law UV0 spans [0, 2] and cannot be normalized-quantized:
    // the committed chain leaves those two meshes Float32 (verified on the published
    // bytes: ornament-gilt, ornament-parquet TEXCOORD_0). Accept either raw encoding;
    // the collapse comparison is exact on both. Orchestrator correction at integration.
    if (
      a?.getType() !== 'VEC2' ||
      a.getCount() !== position.getCount() ||
      (!(a.getNormalized() && (array instanceof Uint8Array || array instanceof Uint16Array)) &&
        !(array instanceof Float32Array))
    ) {
      die(`missing/unsupported UV encoding ${semantic}`);
    }
    // getArray(), unlike getElement(), exposes the normalized accessor's raw integers.
    return array.slice();
  });
  const accessor = primitive.getIndices();
  const indices = accessor?.getArray()?.slice() ?? null;
  if (
    accessor &&
    (accessor.getType() !== 'SCALAR' ||
      accessor.getNormalized() ||
      !(
        indices instanceof Uint8Array ||
        indices instanceof Uint16Array ||
        indices instanceof Uint32Array
      ))
  ) {
    die('invalid indices');
  }
  const count = indices?.length ?? position.getCount();
  if (!count || count % 3) die('triangle count');
  return { uv, indices, count, vertices: position.getCount() };
}

function pointCollapsed(array, ids) {
  const u = array[ids[0] * 2],
    v = array[ids[0] * 2 + 1];
  return ids.every((id) => array[id * 2] === u && array[id * 2 + 1] === v);
}
function tally(target, c0, c1) {
  target.triangles++;
  if (c0 || c1) target.collapsed++;
  if (c0) target.texcoord0Collapsed++;
  if (c1) target.texcoord1Collapsed++;
}

export async function inspectFinalUvSpread(bytes, options = {}) {
  const law =
    options.law ??
    JSON.parse(readFileSync(new URL('../st-george/law.json', import.meta.url), 'utf8'));
  const boxes = lawBoxes(law);
  const doc = await decodeFinalUvDocument(bytes);
  const snapshots = new Map();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) snapshots.set(primitive, snapshot(primitive));
  }
  // Only positions/world matrices below use the dequantized document. UV copies above do not.
  await doc.transform(dequantize());
  const worlds = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    if (worlds.has(mesh)) die(`multiply-instanced mesh ${mesh.getName()}`);
    worlds.set(mesh, node.getWorldMatrix());
  }
  const meshes = Object.create(null);
  const perClass = Object.fromEntries(CLASS_IDS.map((id) => [id, row()]));
  const total = row();
  // Boundary-adjacency (the precedent's recorded rule; round-1: 344 recorded, not guessed):
  // a triangle inside 2+ class AABBs tallies into EACH found class (the perClass sum stays
  // the triangle total) and counts here — never into one class by guess. Only ZERO classes
  // is the loud failure. Orchestrator correction at integration, against census-decode.mjs:203-217.
  let ambiguous = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    const name = mesh.getName(),
      matrix = worlds.get(mesh);
    if (!name || Object.hasOwn(meshes, name) || !matrix)
      die('missing/duplicate mesh name or missing node');
    const meshRow = row();
    meshes[name] = meshRow;
    for (const primitive of mesh.listPrimitives()) {
      const saved = snapshots.get(primitive);
      if (!saved) die('dequantize changed primitive identity');
      const position = primitive.getAttribute('POSITION');
      if (position.getCount() !== saved.vertices) die('dequantize changed vertex count');
      for (let i = 0; i < saved.count; i += 3) {
        const ids = [0, 1, 2].map((k) => (saved.indices ? saved.indices[i + k] : i + k));
        if (!ids.every((id) => Number.isInteger(id) && id >= 0 && id < saved.vertices))
          die('index bounds');
        const positions = ids.map((id) => {
          const [x, y, z] = position.getElement(id, []);
          return [
            matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
            matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
            matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
          ];
        });
        if (!positions.every((p) => p.every(Number.isFinite))) die('non-finite POSITION');
        const min = [0, 1, 2].map((k) => Math.min(...positions.map((p) => p[k])));
        const max = [0, 1, 2].map((k) => Math.max(...positions.map((p) => p[k])));
        const found = new Set();
        for (const b of boxes) {
          if (min.every((v, k) => v >= b.min[k] - EPS && max[k] <= b.max[k] + EPS))
            found.add(b.classId);
        }
        if (found.size === 0) {
          die(
            `class assignment ${name} triangle ${i / 3}: 0 classes; positions ${JSON.stringify(positions)}`,
          );
        }
        if (found.size > 1) ambiguous += found.size - 1;
        const c0 = pointCollapsed(saved.uv[0], ids),
          c1 = pointCollapsed(saved.uv[1], ids);
        tally(total, c0, c1);
        tally(meshRow, c0, c1);
        tally(perClass[[...found][0]], c0, c1);
      }
    }
    if (!meshRow.triangles) die(`empty mesh ${name}`);
  }
  if (!total.triangles) die('no triangles');
  return {
    ...total,
    ambiguous,
    meshes,
    perClass,
    glbSha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

export async function gateFinalUvSpread(bytes, options = {}) {
  const proof = await inspectFinalUvSpread(bytes, options);
  if (proof.collapsed !== 0) die(`collapse: ${JSON.stringify(proof)}`);
  return proof;
}

/* Shared publication guard; the caller supplies the hash of the actual output bytes. */
export function assertFinalUvProof(final, expectedHash) {
  if (!final || typeof final !== 'object') {
    throw new Error(
      'manifest: uvSpread.final missing — run the st-george gltf step at this commit',
    );
  }
  if (final.collapsed !== 0) {
    throw new Error(
      `manifest: uvSpread.final collapsed ${final.collapsed} — the final F1 gate failed`,
    );
  }
  if (final.glbSha256 !== expectedHash) {
    throw new Error(
      'manifest: uvSpread.final.glbSha256 != the published st-george.glb — a stale final proof',
    );
  }
}
