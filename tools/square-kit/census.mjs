// sq-hq-look §§2.4–2.5: deterministic chain, complete node bounds, linear COLOR_0 gate.
// Pure node; Blender 4.2.23 LTS remains the only geometry tool.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ASSETS_DIR,
  BLENDER,
  ChainError,
  ensureDir,
  parseGlbJson,
  readToolchain,
  requirePinned,
  requireTool,
  run,
  STAGE_ROOT,
  sha256,
} from '../common.mjs';

const KIT_DIR = join(ASSETS_DIR, 'square');
const KIT_GLB = 'kit.glb';
const BUDGET = {
  trianglesMax: 18_000,
  drawsMax: 6,
  textureBytesMax: 1,
  payloadBytesMax: 1_500_000,
};
const fail = (msg) => {
  throw new ChainError(`census: ${msg}`);
};
const IDENTITY_MATRIX = '1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1';

function isIdentityTransform(node) {
  return (
    (!node.matrix || node.matrix.join(',') === IDENTITY_MATRIX) &&
    (!node.translation || node.translation.every((v) => v === 0)) &&
    (!node.rotation || node.rotation.join(',') === '0,0,0,1') &&
    (!node.scale || node.scale.every((v) => v === 1))
  );
}

function binaryChunk(buf) {
  for (let offset = 12; offset + 8 <= buf.length; ) {
    const size = buf.readUInt32LE(offset);
    const end = offset + 8 + size;
    if (end > buf.length) fail('truncated GLB chunk');
    if (buf.readUInt32LE(offset + 4) === 0x004e4942) {
      return buf.subarray(offset + 8, end);
    }
    offset = end;
  }
  fail('missing GLB BIN chunk');
}

function accessorReader(json, bin, index) {
  const a = json.accessors?.[index];
  const v = json.bufferViews?.[a?.bufferView];
  const width = { VEC3: 3, VEC4: 4 }[a?.type];
  const size = { 5121: 1, 5123: 2, 5126: 4 }[a?.componentType];
  if (!a || !v || !width || !size || a.sparse || (v.buffer ?? 0) !== 0) {
    fail(`unsupported accessor ${index}`);
  }
  if (a.componentType !== 5126 && !a.normalized) fail('unnormalized integer attribute');
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const stride = v.byteStride ?? width * size;
  const end = start + (a.count - 1) * stride + width * size;
  if (
    !Number.isInteger(a.count) ||
    a.count < 1 ||
    stride < width * size ||
    start < (v.byteOffset ?? 0) ||
    end > (v.byteOffset ?? 0) + v.byteLength ||
    end > bin.length
  )
    fail(`out-of-bounds accessor ${index}`);
  return {
    count: a.count,
    read: (vertex) =>
      Array.from({ length: width }, (_, component) => {
        const offset = start + vertex * stride + component * size;
        if (a.componentType === 5126) return bin.readFloatLE(offset);
        if (a.componentType === 5123) return bin.readUInt16LE(offset) / 65535;
        return bin.readUInt8(offset) / 255;
      }),
  };
}

function censusNodes(json, bin) {
  let roofChecked = false;
  const nodes = (json.nodes ?? []).flatMap((node, nodeIndex) => {
    if (node.mesh === undefined) return [];
    if (!isIdentityTransform(node)) fail(`node ${nodeIndex}: non-identity transform (G6)`);
    const mesh = json.meshes?.[node.mesh];
    if (!mesh?.primitives?.length) fail(`node ${nodeIndex}: missing mesh/primitives`);
    let tris = 0;
    const materials = [];
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const p of mesh.primitives) {
      if ((p.mode ?? 4) !== 4) fail(`node ${nodeIndex}: non-triangle primitive (G3)`);
      const count = json.accessors?.[p.indices ?? p.attributes?.POSITION]?.count;
      if (!Number.isInteger(count) || count < 1 || count % 3 !== 0) {
        fail(`node ${nodeIndex}: invalid triangle accessor count`);
      }
      tris += count / 3;
      const name = json.materials?.[p.material]?.name;
      if (!name) fail(`node ${nodeIndex}: missing named material`);
      materials.push(name);
      const position = json.accessors?.[p.attributes?.POSITION];
      if (!position?.min || !position.max || position.type !== 'VEC3') {
        fail(`node ${nodeIndex}: POSITION without VEC3 min/max`);
      }
      for (let axis = 0; axis < 3; axis++) {
        if (
          !Number.isFinite(position.min[axis]) ||
          !Number.isFinite(position.max[axis]) ||
          position.min[axis] > position.max[axis]
        )
          fail('invalid POSITION bounds');
        min[axis] = Math.min(min[axis], position.min[axis]);
        max[axis] = Math.max(max[axis], position.max[axis]);
      }
      const colourIndex = p.attributes?.COLOR_0;
      if (colourIndex === undefined) fail(`node ${nodeIndex}: missing COLOR_0`);
      const colours = accessorReader(json, bin, colourIndex);
      if (colours.count !== position.count) fail('COLOR_0/POSITION count mismatch');
      if (node.name === 'el:hq-east' && name === 'dressing' && !roofChecked) {
        const positions = accessorReader(json, bin, p.attributes.POSITION);
        for (let vertex = 0; vertex < positions.count; vertex++) {
          const point = positions.read(vertex);
          // Dressing also contains white frames: locate the first roof ridge vertex.
          if (Math.abs(point[0] - 122) > 1e-4 || Math.abs(point[1] - 24.4) > 1e-4) {
            continue;
          }
          const colour = colours.read(vertex);
          const tone = [0.055, 0.065, 0.062];
          if (
            tone.some(
              (value, axis) =>
                !Number.isFinite(colour[axis]) || Math.abs(colour[axis] - value) > 1 / 255,
            ) ||
            (colour.length === 4 && Math.abs(colour[3] - 1) > 1 / 255)
          ) {
            fail('roof COLOR_0 is not the authored linear tone');
          }
          roofChecked = true;
          break;
        }
      }
    }
    return [{ name: node.name ?? `node_${nodeIndex}`, tris, aabb: { min, max }, materials }];
  });
  if (!roofChecked) fail('no roof ridge colour probe found');
  return nodes;
}

function censusGlb(glbPath) {
  const buf = readFileSync(glbPath);
  const json = parseGlbJson(buf);
  if ((json.images ?? []).length || (json.textures ?? []).length || (json.samplers ?? []).length)
    fail('images/textures/samplers violate G5');
  if (json.buffers?.length !== 1 || json.buffers.some((b) => b.uri !== undefined)) {
    fail('the content kit must be a strict single-buffer GLB');
  }
  const nodes = censusNodes(json, binaryChunk(buf));
  const wall = nodes.find((node) => node.name === 'el:hq-east');
  const junction = nodes.find((node) => node.name === 'el:gs-junction');
  if (
    nodes.length !== 2 ||
    wall?.tris !== 1496 ||
    junction?.tris !== 54 ||
    nodes.reduce((sum, node) => sum + node.tris, 0) !== 1550
  )
    fail('final triangle pins');
  if (nodes.reduce((sum, node) => sum + node.materials.length, 0) !== 6) {
    fail('the kit must carry exactly six draws');
  }
  if (Math.abs(wall.aabb.max[1] - 24.4) > 1e-4 || wall.aabb.max[2] !== 300) {
    fail('roof envelope pins');
  }
  if (buf.length > BUDGET.payloadBytesMax) fail('payload allowance exceeded');
  return { bytes: buf.length, digest: sha256(buf), nodes };
}

async function main() {
  const tc = readToolchain();
  requireTool(
    BLENDER,
    ['--version'],
    requirePinned(tc, 'blender'),
    `Blender ${tc.blender} (or set ZIMNY_BLENDER=<binary>)`,
  );
  const runs = ['run-a', 'run-b'].map((name) => join(STAGE_ROOT, 'square', name));
  for (const stage of runs) ensureDir(stage);
  let summaryLine = null;
  for (const stage of runs) {
    const out = run(
      BLENDER,
      [
        '-b',
        '--factory-startup',
        '-noaudio',
        '-P',
        join('tools', 'square-kit', 'build_square_kit.py'),
        '--',
        '--out',
        stage,
      ],
      { capture: true },
    );
    if (stage === runs[0]) {
      summaryLine = out.split('\n').find((line) => line.startsWith('ZIMNY_SUMMARY '));
      if (!summaryLine) fail('the bpy script printed no ZIMNY_SUMMARY line');
    }
  }
  writeFileSync(
    join(runs[0], 'summary.json'),
    `${summaryLine.slice('ZIMNY_SUMMARY '.length).trim()}\n`,
  );
  const digests = runs.map((stage) => sha256(readFileSync(join(stage, 'square.raw.glb'))));
  if (digests[0] !== digests[1]) {
    fail(`G2 determinism: the two builds differ (${digests[0]} vs ${digests[1]})`);
  }
  // The review fix: census the STAGED glb before it touches the committed tree — a failing
  // census must leave the tree's pair untouched (a replaced glb beside the old manifest
  // would pass validateSquareManifest and load mismatched bytes silently).
  const { bytes, digest, nodes } = censusGlb(join(runs[0], 'square.raw.glb'));
  ensureDir(KIT_DIR);
  const kitPath = join(KIT_DIR, KIT_GLB);
  copyFileSync(join(runs[0], 'square.raw.glb'), kitPath);
  const manifest = {
    id: 'square',
    files: [{ path: KIT_GLB, bytes, sha256: digest, kind: 'glb' }],
    lightmaps: { states: [], res: null, intensity: null },
    budget: BUDGET,
    toolchain: { blender: requirePinned(tc, 'blender'), three: requirePinned(tc, 'three') },
    nodes,
    glbSha256: digest,
  };
  writeFileSync(join(KIT_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const tris = nodes.reduce((sum, node) => sum + node.tris, 0);
  console.log(
    `kit:square: ${nodes.length} node(s), ${tris} tris, ${bytes} B payload, ` +
      `sha ${digest.slice(0, 12)}…`,
  );
}

await main();
