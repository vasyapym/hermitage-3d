// FILE tests/st-george-final-uv.test.ts
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRONOS_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const decoder = import(pathToFileURL(join(ROOT, 'tools/gltf/st-george-final-uv.mjs')).href);
const bytes = () => readFileSync(join(ROOT, 'public/assets/st-george/st-george.glb'));
const digest = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');

describe('B1 — final meshopt/raw-quantized UV gate', () => {
  it('certifies the published final bytes, both UV sets, and all law classes', async () => {
    const { gateFinalUvSpread } = await decoder;
    const glb = bytes();
    const proof = await gateFinalUvSpread(glb);
    expect(proof.glbSha256).toBe(digest(glb));
    // AL-SG-7/8 (2026-12-09, the measured publish): the drawn census 33,588 -> 35,368;
    // the class census 22 -> 24 (the balusters + the ceiling-ribs); the meshes stay 17.
    expect(proof.triangles).toBe(35368);
    expect(proof.collapsed).toBe(0);
    expect(proof.texcoord0Collapsed).toBe(0);
    expect(proof.texcoord1Collapsed).toBe(0);
    expect(Object.keys(proof.meshes)).toHaveLength(17);
    expect(Object.keys(proof.perClass)).toHaveLength(24);
    const rows = Object.values(proof.perClass) as { triangles: number; collapsed: number }[];
    expect(rows.reduce((n, r) => n + r.triangles, 0)).toBe(35368);
    expect(rows.every((r) => r.collapsed === 0)).toBe(true);
  }, 120000);

  for (const semantic of ['TEXCOORD_0', 'TEXCOORD_1']) {
    it(`refuses a final-GLB copy with a point collapse in ${semantic}`, async () => {
      const { decodeFinalUvDocument, gateFinalUvSpread, inspectFinalUvSpread } = await decoder;
      // Decode without dequantize: the mutation changes raw normalized integers only.
      const doc = await decodeFinalUvDocument(bytes());
      await MeshoptEncoder.ready;
      const io = new NodeIO()
        .registerExtensions([EXTMeshoptCompression, ...KHRONOS_EXTENSIONS])
        .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
      // Prove that this test's serialization alone does not introduce a collapse.
      const control = await io.writeBinary(doc);
      await expect(gateFinalUvSpread(control)).resolves.toMatchObject({ collapsed: 0 });
      const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0];
      const uv = primitive.getAttribute(semantic);
      if (uv === undefined || uv.getArray() === undefined) {
        throw new Error(`the gates semantic attribute is missing on the control primitive`);
      }
      const raw = uv.getArray().slice();
      const indices = primitive.getIndices()?.getArray();
      const ids = [0, 1, 2].map((k) => (indices ? indices[k] : k));
      for (const id of ids) {
        raw[id * 2] = raw[ids[0] * 2];
        raw[id * 2 + 1] = raw[ids[0] * 2 + 1];
      }
      uv.setArray(raw);
      const mutated = await io.writeBinary(doc);
      const encoded = Buffer.from(mutated);
      const json = JSON.parse(encoded.subarray(20, 20 + encoded.readUInt32LE(12)).toString('utf8'));
      expect(
        json.bufferViews.some(
          (b: { extensions?: Record<string, unknown> }) => b.extensions?.EXT_meshopt_compression,
        ),
      ).toBe(true);
      const inspected = await inspectFinalUvSpread(mutated);
      expect(inspected.collapsed).toBeGreaterThan(0);
      expect(
        inspected[semantic === 'TEXCOORD_0' ? 'texcoord0Collapsed' : 'texcoord1Collapsed'],
      ).toBeGreaterThan(0);
      await expect(gateFinalUvSpread(mutated)).rejects.toThrow(/F1 final UV: collapse/);
      // Publication must also refuse a hash-matching summary reporting that failure.
      const { assertFinalUvProof } = await decoder;
      expect(() => assertFinalUvProof(inspected, digest(mutated))).toThrow(/final collapsed/);
    }, 120000);
  }

  it('refuses a missing final block, nonzero/missing collapse count, and stale final hash', async () => {
    const { assertFinalUvProof } = await decoder;
    const hash = digest(bytes());
    expect(() => assertFinalUvProof(undefined, hash)).toThrow(/final missing/);
    expect(() => assertFinalUvProof(null, hash)).toThrow(/final missing/);
    expect(() => assertFinalUvProof({ glbSha256: hash }, hash)).toThrow(/final collapsed/);
    expect(() => assertFinalUvProof({ collapsed: 1, glbSha256: hash }, hash)).toThrow(
      /final collapsed/,
    );
    expect(() => assertFinalUvProof({ collapsed: 0, glbSha256: 'stale' }, hash)).toThrow(
      /stale final proof/,
    );
    expect(() => assertFinalUvProof({ collapsed: 0, glbSha256: hash }, hash)).not.toThrow();
  });
});
