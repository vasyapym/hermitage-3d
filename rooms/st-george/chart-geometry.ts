import * as THREE from 'three';
import type { RoomLedger } from '../../src/world/registry';

type Geometry = THREE.BufferGeometry;
type Tape = { signature: string; runs: readonly number[] };
const demand = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`st-george: chart proof ${what}`);
};

// Sign the actual ordered triangle corners, not a material name, class or nonzero mask.
function walk(root: THREE.Object3D, triangle: (g: Geometry, vertices: number[]) => void) {
  const stream: number[] = [];
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      uv = g.getAttribute('uv1'),
      idx = g.index;
    demand(
      !!uv && uv.itemSize === 2 && uv.count > 0 && uv.count === g.getAttribute('position')?.count,
      'uv1',
    );
    const n = idx?.count ?? uv.count;
    demand(n > 0 && n % 3 === 0, 'triangle count');
    stream.push(n);
    for (let k = 0; k < n; k += 3) {
      const vertices = [k, k + 1, k + 2].map((i) => (idx ? idx.getX(i) : i));
      for (const v of vertices) {
        demand(Number.isInteger(v) && v >= 0 && v < uv.count, 'index');
        const u = uv.getX(v),
          w = uv.getY(v);
        demand(Number.isFinite(u) && Number.isFinite(w), 'finite uv1');
        stream.push(u, w);
      }
      triangle(g, vertices);
    }
  });
  demand(stream.length > 0, 'empty root');
  return stream;
}

function valid(b: number[]) {
  demand(
    b.length === 4 &&
      b.every((x) => Number.isInteger(x) && x >= 0 && x < 2048) &&
      b[0]! <= b[2]! &&
      b[1]! <= b[3]!,
    'inclusive host',
  );
}

// Called only by the pre-switch C exporter. sgBox is BEFORE the shader's +0.5.
export function captureChart(root: THREE.Object3D) {
  const runs: number[] = [];
  const stream = walk(root, (g, vertices) => {
    const a = g.getAttribute('sgBox');
    demand(
      !!a && a.itemSize === 4 && a.count === g.getAttribute('uv1').count,
      'missing C attribute',
    );
    const read = (v: number) => [a.getX(v), a.getY(v), a.getZ(v), a.getW(v)];
    const box = read(vertices[0]!);
    valid(box);
    demand(
      vertices.every((v) => read(v).every((x, i) => x === box[i])),
      'non-flat C triangle',
    );
    const prev = runs.length - 5;
    if (prev >= 0 && box.every((x, i) => x === runs[prev + i + 1])) runs[prev] = runs[prev]! + 1;
    else runs.push(1, ...box);
  });
  return { stream, runs };
}

export async function attachChart(root: THREE.Object3D, tape: Tape, ledger: RoomLedger) {
  const attrs = new Map<Geometry, Uint16Array>();
  let cursor = 0,
    left = 0,
    box: number[] = [];
  const stream = walk(root, (g, vertices) => {
    if (left === 0) {
      left = tape.runs[cursor++]!;
      demand(Number.isSafeInteger(left) && left > 0, 'short tape');
      box = tape.runs.slice(cursor, cursor + 4);
      valid(box);
      cursor += 4;
    }
    left--;
    let data = attrs.get(g);
    if (!data) {
      demand(!g.hasAttribute('sgBox'), 'unexpected bound attribute');
      data = new Uint16Array(g.getAttribute('uv1').count * 4).fill(65535);
      attrs.set(g, data);
    }
    for (const v of vertices) {
      for (let j = 0; j < 4; j++) {
        const offset = 4 * v + j;
        demand(data[offset] === 65535 || data[offset] === box[j], 'shared vertex crosses hosts');
        data[offset] = box[j]!;
      }
    }
  });
  demand(left === 0 && cursor === tape.runs.length, 'long tape');
  const digest = await crypto.subtle.digest('SHA-256', new Float32Array(stream).buffer);
  const hex = Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
  demand(hex === tape.signature, 'UV1 or triangle order changed');
  for (const [g, data] of attrs) {
    g.setAttribute('sgBox', new THREE.BufferAttribute(data, 4, false));
    ledger.register('st-george', 'geometry', data.byteLength, `sgBox/${g.uuid}`);
  }
}
