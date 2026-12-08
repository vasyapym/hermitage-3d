/* F1 §(a): inspect plain stage TEXCOORD_1; refuse point-collapsed exported triangles. */
import { createHash } from 'node:crypto';
export function inspectUvSpread(bytes) {
  const die = (message) => {
    throw new Error(`F1 UV: ${message}`);
  };
  if (
    bytes.length < 20 ||
    bytes.readUInt32LE(0) !== 0x46546c67 ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length
  )
    die('GLB header');
  let json = null,
    bin = null;
  for (let p = 12; p < bytes.length; ) {
    if (p + 8 > bytes.length) die('chunk header');
    const n = bytes.readUInt32LE(p),
      kind = bytes.readUInt32LE(p + 4);
    if (n % 4 || p + 8 + n > bytes.length) die('chunk bounds');
    const chunk = bytes.subarray(p + 8, p + 8 + n);
    if (kind === 0x4e4f534a) {
      if (json !== null) die('duplicate JSON');
      json = JSON.parse(chunk.toString('utf8'));
    } else if (kind === 0x004e4942) {
      if (bin !== null) die('duplicate BIN');
      bin = chunk;
    }
    p += 8 + n;
  }
  if (json === null || bin === null) die('missing JSON/BIN');
  const accessor = (id, type) => {
    const a = json.accessors?.[id],
      b = json.bufferViews?.[a?.bufferView];
    const formats = {
      5121: [1, 'readUInt8'],
      5123: [2, 'readUInt16LE'],
      5125: [4, 'readUInt32LE'],
      5126: [4, 'readFloatLE'],
    };
    const format = formats[a?.componentType],
      width = type === 'VEC2' ? 2 : 1;
    if (
      !a ||
      !b ||
      a.type !== type ||
      a.sparse ||
      a.normalized ||
      b.buffer !== 0 ||
      b.extensions?.EXT_meshopt_compression ||
      !format
    )
      die('non-plain accessor');
    if ((type === 'VEC2') !== (a.componentType === 5126)) die('accessor component type');
    const [size, method] = format,
      start = a.byteOffset ?? 0;
    const base = b.byteOffset ?? 0,
      stride = b.byteStride ?? width * size;
    if (
      ![a.count, start, base, stride, b.byteLength].every(Number.isInteger) ||
      a.count < 1 ||
      start < 0 ||
      base < 0 ||
      stride < width * size ||
      start + (a.count - 1) * stride + width * size > b.byteLength ||
      base + b.byteLength > bin.length
    )
      die('accessor bounds');
    return {
      count: a.count,
      get(i, k = 0) {
        if (!Number.isInteger(i) || i < 0 || i >= a.count) die('index bounds');
        const value = bin[method](base + start + i * stride + k * size);
        if (!Number.isFinite(value)) die('non-finite UV');
        return value;
      },
    };
  };
  const meshes = {};
  for (const mesh of json.meshes ?? []) {
    if (!mesh.name || Object.hasOwn(meshes, mesh.name)) die('missing/duplicate mesh name');
    const row = { triangles: 0, collapsed: 0 };
    for (const p of mesh.primitives ?? []) {
      if ((p.mode ?? 4) !== 4) die('non-triangle primitive');
      accessor(p.attributes?.TEXCOORD_0, 'VEC2');
      const uv = accessor(p.attributes?.TEXCOORD_1, 'VEC2');
      const ix = p.indices === undefined ? null : accessor(p.indices, 'SCALAR');
      const count = ix?.count ?? uv.count;
      if (count % 3) die('triangle count');
      for (let i = 0; i < count; i += 3) {
        const ids = [0, 1, 2].map((k) => (ix === null ? i + k : ix.get(i + k)));
        const corners = ids.map((id) => [uv.get(id, 0), uv.get(id, 1)]);
        row.triangles++;
        if (corners.every(([u, v]) => u === corners[0][0] && v === corners[0][1])) row.collapsed++;
      }
    }
    if (!row.triangles) die('empty mesh');
    Object.defineProperty(meshes, mesh.name, { value: row, enumerable: true });
  }
  const rows = Object.values(meshes);
  if (!rows.length) die('no meshes');
  return {
    meshes,
    triangles: rows.reduce((n, r) => n + r.triangles, 0),
    collapsed: rows.reduce((n, r) => n + r.collapsed, 0),
    stageSha256: createHash('sha256').update(bytes).digest('hex'),
  };
}
export function gateUvSpread(bytes) {
  const proof = inspectUvSpread(bytes);
  if (proof.collapsed) throw new Error(`F1 UV collapse: ${JSON.stringify(proof)}`);
  return proof;
}
