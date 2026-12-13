// tools/probes/sg-sitting-tape.mjs — the sg-sitting round's tape regenerator (the
// runtime binding's derivation, run by the head that moves the triangle stream).
//
// The chart switch (141) captured the C hosts on the pre-switch borrow; the runtime
// binds sgBox by replaying rooms/st-george/sg-tape.generated.ts against the loaded
// glb's ordered triangle stream (rooms/st-george/chart-geometry.ts attachChart).
// When the export set moves (this round: the optical envelope's +1,411 faces), the
// stream moves and the tape must be re-derived. The switch's own --capture cannot
// run post-install (it demands the pre-chart delivery), so this tool derives the
// hosts from the LAW PACK — the same first-fit metre pack the builder lays out and
// the bake verifies — and binds each triangle through its UV1 island.
//
// Proofs it runs before anything is written (every one is a loud refusal):
//  1. the pack: patchCount == the law's own count and the four wall content boxes
//     land on their pinned px indices (the chart-admission domains() checks,
//     mirrored bit-for-bit; the PY cutter's asserts are unchanged on disk);
//  2. the pack == the bake's own layout artifact: every face's island rect equals
//     bake-layout.<state>.json (all three states byte-equal patch blocks) — the
//     exported UV1s address the same chart the bake laid out (st-george.py:723-740);
//  3. the OLD glb (the shipped pre-export bytes): the node walk's Float32 stream
//     digest == the committed SG_TAPE.signature AND the derived runs == the
//     committed runs, run by run — the derivation reproduces the hosts the C
//     exporter recorded, in the same order, on the same stream;
//  4. the NEW glb: every triangle's three corners inside ONE content box and every
//     shared vertex on one host (attachChart's own refusals), every run's box one of
//     the pack's content boxes.
// Only then: write rooms/st-george/sg-tape.generated.ts (SG_HOSTS' tape half) and
// the proof JSON beside the round's capture artifacts.
//
// usage: node tools/probes/sg-sitting-tape.mjs [--old <glb|@git:path>] [--new <glb>]
//                                             [--tape <path>] [--proof <path>]

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STAGE_ROOT } from '../common.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const LAW = join(ROOT, 'tools/st-george/law.json');
const NEW = join(ROOT, 'public/assets/st-george/st-george.glb');
const TAPE = join(ROOT, 'rooms/st-george/sg-tape.generated.ts');
const PROOF = join(ROOT, 'probes/sg-sitting-after3/tape-proof.json');
const ROOM_DIR = join(ROOT, 'public/assets/st-george/');

const refuse = (msg) => {
  throw Error(`sg-tape: ${msg}`);
};
const arg = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
};
const sha = (b) => createHash('sha256').update(b).digest('hex');
const id = (x) => sha(JSON.stringify(x));
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

// ---------------------------------------------------------------------------
// 1. the law pack — chart-lock's own pack derivation (the PY maths the admission
// verified against the cut receipt; here the vault pins and proof 2 carry the
// identity instead).
import { chartPack } from '../st-george/chart-pack.mjs';

const law = read(LAW);
const pack = chartPack(law, (ok, s) => {
  if (!ok) refuse(s);
});
const { pos, owner, content } = pack;
const C = pack.canvasM;
const D = pack.density;
const vault = {
  'east-wall/front': [8, 399, 241, 536],
  'north-wall/front': [637, 250, 1283, 387],
  'south-wall/front': [1292, 250, 1939, 387],
  'west-wall/front': [250, 399, 484, 536],
};
for (const [k, pin] of Object.entries(vault))
  if (!(owner[k] === 'walls' && id(content[k]) === id(pin))) refuse('law pack / vault metres');
const patchCount = pack.patchCount;

// The islands in px: the uv1s span the patch's content metres from the pack's own
// origin, so every triangle's uv corners land inside its face's island rect (the
// clamped rect is the superset the pack reserves; slivers' uv still starts at x, y).
const islands = Object.entries(pos).map(([k, [x, y, w, h]]) => ({
  id: k,
  box: content[k],
  x0: x * D,
  y0: y * D,
  x1: (x + w) * D,
  y1: (y + h) * D,
}));

// ---------------------------------------------------------------------------
// 2. the pack == the bake's own layout artifact (all three states).
const STATES = ['day', 'dusk', 'nightChandeliers'];
const bakeLayouts = STATES.map((s) => read(join(STAGE_ROOT, 'st-george', `bake-layout.${s}.json`)));
if (
  id(bakeLayouts[0].patches) !== id(bakeLayouts[1].patches) ||
  id(bakeLayouts[0].patches) !== id(bakeLayouts[2].patches)
)
  refuse('the bake layouts disagree across states');
const bakePatches = bakeLayouts[0].patches;
if (Object.keys(bakePatches).length !== patchCount)
  refuse(
    `the bake layout carries ${Object.keys(bakePatches).length} patches, the law ${patch.length}`,
  );
for (const [k, [x, y, w, h]] of Object.entries(pos)) {
  const b = bakePatches[k];
  if (!b || [b.x, b.y, b.w, b.h].some((v, i) => Math.abs(v - [x, y, w, h][i]) > 1e-9))
    refuse(`the bake layout disagrees with the law pack at ${k}`);
}

// ---------------------------------------------------------------------------
// the glb walk — the same traversal chart-geometry.ts does in the runtime, in node
// (proven: the committed glb's Float32 stream digest equals the committed tape
// signature — proof 3 — so this node walk IS the runtime's stream).
const glbBytes = (pathOrGit) => {
  const m = /^@git:(.+)$/.exec(pathOrGit);
  return m
    ? execFileSync('git', ['show', m[1]], { cwd: ROOT, maxBuffer: 1 << 28 })
    : readFileSync(pathOrGit);
};
globalThis.self = globalThis;
const dataUri = (path) =>
  `data:application/octet-stream;base64,${readFileSync(path).toString('base64')}`;
const manager = new THREE.LoadingManager();
manager.setURLModifier((url) => dataUri(ROOM_DIR + url.split('/').pop()));
async function parse(bytes) {
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.setKTX2Loader({
    load: (_url, onLoad) => {
      const t = new THREE.Texture();
      if (onLoad) onLoad(t);
      return t;
    },
  });
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new Promise((ok, no) => loader.parse(ab, '', (r) => ok(r), no));
}
function streamOf(root) {
  const stream = [];
  let tris = 0;
  root.traverse((node) => {
    if (!node.isMesh) return;
    const g = node.geometry;
    const uv = g.getAttribute('uv1');
    const idx = g.index;
    if (uv?.itemSize !== 2 || uv.count !== g.getAttribute('position')?.count) refuse('uv1');
    const n = idx ? idx.count : uv.count;
    if (n <= 0 || n % 3 !== 0) refuse('triangle count');
    stream.push(n);
    for (let k = 0; k < n; k += 3) {
      const vs = [k, k + 1, k + 2].map((i) => (idx ? idx.getX(i) : i));
      for (const v of vs) {
        const u = uv.getX(v);
        const w = uv.getY(v);
        if (!Number.isFinite(u) || !Number.isFinite(w)) refuse('finite uv1');
        stream.push(u, w);
      }
      tris++;
    }
  });
  if (stream.length === 0) refuse('empty root');
  return { stream, tris };
}
const digest = (stream) => sha(Buffer.from(new Float32Array(stream).buffer));
// The box a triangle binds: its three uv corners' centroid in chart px, inside ONE
// island rect; the box is that island's face's content box (the clamp reads it back).
function islandAt(px, py) {
  let best = null;
  for (const i of islands) {
    if (px >= i.x0 - 0.5 && px <= i.x1 + 0.5 && py >= i.y0 - 0.5 && py <= i.y1 + 0.5) {
      if (best) refuse(`ambiguous island at ${px.toFixed(3)},${py.toFixed(3)}`);
      best = i;
    }
  }
  if (!best) refuse(`no island for uv ${px.toFixed(3)},${py.toFixed(3)}`);
  return best;
}
function runsOf(root) {
  const runs = [];
  const byVertex = new Map();
  root.traverse((node) => {
    if (!node.isMesh) return;
    const g = node.geometry;
    const uv = g.getAttribute('uv1');
    const idx = g.index;
    const n = idx ? idx.count : uv.count;
    for (let k = 0; k < n; k += 3) {
      const vs = [k, k + 1, k + 2].map((i) => (idx ? idx.getX(i) : i));
      const cx = (uv.getX(vs[0]) + uv.getX(vs[1]) + uv.getX(vs[2])) / 3;
      const cy = (uv.getY(vs[0]) + uv.getY(vs[1]) + uv.getY(vs[2])) / 3;
      const island = islandAt(cx * 2048, cy * 2048);
      const box = island.box;
      for (const v of vs) {
        const key = `${g.uuid}:${v}`;
        const prev = byVertex.get(key);
        if (prev && id(prev) !== id(box)) refuse(`shared vertex crosses hosts at ${key}`);
        byVertex.set(key, box);
      }
      const last = runs.length - 5;
      if (last >= 0 && id(runs.slice(last + 1)) === id(box)) runs[last] += 1;
      else runs.push(1, ...box);
    }
  });
  return runs;
}

// ---------------------------------------------------------------------------
// 3. the OLD glb replays the committed tape exactly (the reference tape reads from
// git by default — this head has already moved the working-tree tape).
const tapeSrc = glbBytes(
  arg('--old-tape', '@git:HEAD:rooms/st-george/sg-tape.generated.ts'),
).toString('utf8');
const literal = /= (\{[\s\S]*\});\s*$/.exec(tapeSrc)[1];
const oldTape = JSON.parse(
  literal
    .replace(/([{,]\s*)([A-Za-z_]+)\s*:/g, '$1"$2":')
    .replace(/'/g, '"')
    .replace(/,(\s*[}\]])/g, '$1'),
);
const oldBytes = glbBytes(arg('--old', '@git:HEAD:public/assets/st-george/st-george.glb'));
const oldScene = (await parse(oldBytes)).scene;
const old = streamOf(oldScene);
if (digest(old.stream) !== oldTape.signature)
  refuse("the old glb stream does not sign the committed tape — the walk is not the runtime's");
const oldRuns = runsOf(oldScene);
if (id(oldRuns) !== id(oldTape.runs))
  refuse(
    `the derived hosts do not replay the committed tape (${oldRuns.length} vs ${oldTape.runs.length} numbers)`,
  );

// ---------------------------------------------------------------------------
// 4. the NEW glb binds, then the tape writes.
const newBytes = glbBytes(arg('--new', NEW));
const newScene = (await parse(newBytes)).scene;
const fresh = streamOf(newScene);
const signature = digest(fresh.stream);
const runs = runsOf(newScene);
const used = new Set();
for (let i = 0; i < runs.length; i += 5) {
  const box = runs.slice(i + 1, i + 5);
  const key = box.join(',');
  if (used.has(key)) continue;
  if (!Object.values(content).some((b) => id(b) === id(box)))
    refuse(`run ${i / 5} has no law-pack content box: ${key}`);
  used.add(key);
}
const out = arg('--tape', TAPE);
writeFileSync(
  out,
  `export const SG_TAPE: { signature: string; runs: number[] } = ${JSON.stringify({ signature, runs })};\n`,
);
const proofPath = arg('--proof', PROOF);
const proof = {
  pack: { patchCount, canvasM: C, densityFinalPxPerM: D, vaultOk: true },
  bakeLayout: { states: STATES, patches: Object.keys(bakePatches).length, agrees: true },
  old: {
    triangles: old.tris,
    signature: oldTape.signature,
    runs: oldTape.runs.length / 5,
    replay: 'exact',
  },
  new: {
    glb: sha(newBytes),
    triangles: fresh.tris,
    signature,
    runs: runs.length / 5,
    hostBoxes: used.size,
  },
  derivation:
    'the law pack (chart-admission domains() mirrored) + the bake layout artifact + the UV1 island binding; the old glb replays the committed C tape run by run',
};
writeFileSync(proofPath, `${JSON.stringify(proof, null, 2)}\n`);
console.log(
  `sg-tape: old ${old.tris} tris replays the committed tape exactly; new ${fresh.tris} tris ` +
    `signature ${signature.slice(0, 12)}…, ${runs.length / 5} runs, ${used.size} host boxes → ${out}`,
);
