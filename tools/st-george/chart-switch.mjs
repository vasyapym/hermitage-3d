import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  hasChart,
  id,
  index,
  inventory,
  json,
  live,
  need,
  out,
  root,
  sha,
  stage,
  staged,
  text,
  totals,
  verifyChart,
} from './chart-lock.mjs';

// The reviewed winner's generation. 141 staged it as 21933e09…; head same-light-return's
// evidence-lock refresh (tools/st-george/chart-lock-refresh.mjs — the SG140 dependent-proof
// refresh after the optical envelope's law re-stamp and the +1,411-face export) re-derived
// it through chart-lock's own identity maths: the triplet, key R2-d2 and the 748,160 B
// light are unchanged; the law input hash and the non-light delivery index moved, so the
// generation moved with them (no changed binding keeps a stale identity).
const generation = 'e54cc10fd8448a405266ab96b3aa6a9374f36a7c47a6a683d138c3e3928a8a78';
const path = (p) => join(root, p);
const evidence = path('tools/st-george/lm-chart.evidence.json');
const pins = path('src/assets/sg-pin.generated.ts'),
  boxes = path('rooms/st-george/sg-tape.generated.ts');
const trace = join(out, 'sg141-hosts.json'),
  selected = join(out, 'selected.json');
const retired = [
  'rooms/st-george/wall-plate.ts',
  'rooms/st-george/lm-plate.table.ts',
  'tests/wall-plate.test.ts',
].map(path);
const command = process.argv[2];
const manifest = (d) => join(d, 'manifest.json');
const read = (p) => readFileSync(p, 'utf8');
function verify(d, receipt, source) {
  const r = verifyChart(d, { receipt, source });
  need(
    r.generation === generation && r.key === 'R2-d2' && r.actual.light === 748160,
    'not the reviewed winner',
  );
  return r;
}
function prior(lock) {
  const m = json(manifest(live));
  inventory(live, m);
  need(
    !hasChart(m.lightmaps) &&
      totals(m, readFileSync(manifest(live)).length).light === 459584 &&
      id(index(m.files.filter((f) => !f.path.startsWith('lm/')))) === lock.basis.other,
    'wrong A/non-light delivery',
  );
  verify(staged, lock, stage);
  need(sha(readFileSync(join(out, 'scores.json'))) === lock.scoresSha256, 'scores changed');
}

// The old borrow already has the proven attribute; export that actual binding before retiring it.
async function capture() {
  const lock = json(selected);
  prior(lock);
  const [bin, ...args] = process.argv.slice(3);
  need(bin, 'supply the 138 C launcher');
  const file = path('src/assets/blend-gl.ts'),
    original = read(file);
  const needle = ' const iso = installChartRead(trial);';
  need(
    original.split(needle).length === 2 && original.includes('no frozen plated A'),
    'not the pre-switch borrow',
  );
  const token = `/${randomUUID()}`;
  let tape;
  const server = createServer(async (req, res) => {
    const origin = req.headers.origin ?? '';
    if (req.url !== token || !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.writeHead(204).end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        need(size < 16000000, 'oversize trace');
        chunks.push(chunk);
      }
      const { stream, runs } = JSON.parse(Buffer.concat(chunks).toString());
      need(
        Array.isArray(stream) &&
          stream.length &&
          stream.every(Number.isFinite) &&
          Array.isArray(runs) &&
          runs.length > 0 &&
          runs.length % 5 === 0 &&
          runs.every(Number.isSafeInteger),
        'C trace',
      );
      const next = { signature: sha(Buffer.from(new Float32Array(stream).buffer)), runs };
      need(!tape || id(tape) === id(next), 'C changed between trials');
      tape = next;
      res.writeHead(204).end();
    } catch (e) {
      console.error(e);
      res.writeHead(400).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}${token}`;
  const instrumented =
    `import { captureChart } from '../../rooms/st-george/chart-geometry';\nlet sent141 = false;\n` +
    original.replace(
      needle,
      `${needle}
 if (test === 'a' && !sent141) {
 const req = new XMLHttpRequest();
 req.open('POST', '${url}', false);
 req.send(JSON.stringify(captureChart(object as THREE.Object3D)));
 if (req.status !== 204) throw Error('C host export');
 sent141 = true;
 }`,
    );
  const restore = () => {
    if (read(file) === instrumented) writeFileSync(file, original);
  };
  process.once('exit', restore);
  try {
    writeFileSync(file, instrumented);
    const child = spawn(bin, args, {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, VITE_SG138: '1' },
    });
    const [code] = await once(child, 'exit');
    need(code === 0 && tape, 'no successful C trial; use the actual C runner');
  } finally {
    server.close();
    restore();
    process.off('exit', restore);
  }
  need(read(file) === original, 'concurrent edit during trace');
  prior(lock);
  writeFileSync(trace, text({ generation, tape, seal: id([generation, tape]) }));
  console.log('C HOSTS', tape.signature, tape.runs.length / 5, 'runs');
}

function constants(lock, m, tape) {
  return {
    SG_GENERATION: generation,
    SG_RAW: lock.manifestSha256,
    SG_VALUE: id(m),
    SG_HOSTS: id([generation, tape]),
  };
}
function checkWalk(d, lock, source) {
  const result = verify(d, lock, source),
    m = json(manifest(d));
  const files = m.files.map(({ path: p, kind, ...rest }) => {
    const b = readFileSync(join(d, p));
    const actual = /^lm\/plate-(day|dusk|night)\.webp$/.test(p)
      ? 'plate'
      : p.endsWith('.glb')
        ? 'glb'
        : p.endsWith('.ktx2')
          ? 'ktx2'
          : null;
    need(actual && actual === kind && (!p.startsWith('lm/') || actual === 'plate'), `kind ${p}`);
    return { ...rest, path: p, kind: actual, bytes: b.length, sha256: sha(b) };
  });
  verifyChart(d, { draft: { ...m, files }, receipt: lock, source });
  return result;
}
async function checkInstalled(source) {
  const lock = json(evidence),
    r = checkWalk(live, lock, source);
  const { SG_TAPE } = await import(pathToFileURL(boxes).href);
  const values = await import(pathToFileURL(pins).href);
  for (const [k, v] of Object.entries(constants(lock, json(manifest(live)), SG_TAPE)))
    need(values[k] === v, `pin ${k}`);
  need(
    retired.every((f) => !existsSync(f)),
    'old owner still installed',
  );
  return r;
}
async function install() {
  const lock = json(selected);
  prior(lock);
  const proof = json(trace);
  need(
    proof.generation === generation && proof.seal === id([generation, proof.tape]),
    'unbound host trace',
  );
  need(
    [pins, boxes, evidence].every((f) => !existsSync(f)) && retired.every(existsSync),
    'not a clean switch; use --check if installed',
  );
  const temp = mkdtempSync(path('.sg141-')),
    next = join(temp, 'next');
  const undo = [];
  const move = (a, b) => {
    renameSync(a, b);
    undo.push(() => renameSync(b, a));
  };
  try {
    cpSync(staged, next, { recursive: true });
    checkWalk(next, lock, stage);
    const values = constants(lock, json(manifest(next)), proof.tape);
    writeFileSync(
      join(temp, 'pins'),
      Object.entries(values)
        .map(([k, v]) => `export const ${k} = '${v}';\n`)
        .join(''),
    );
    writeFileSync(
      join(temp, 'boxes'),
      `export const SG_TAPE: { signature: string; runs: number[] } = ${JSON.stringify(proof.tape)};\n`,
    );
    cpSync(selected, join(temp, 'receipt'));
    for (const [i, f] of retired.entries()) move(f, join(temp, `old-${i}`));
    move(join(temp, 'receipt'), evidence);
    move(join(temp, 'pins'), pins);
    move(join(temp, 'boxes'), boxes);
    move(live, join(temp, 'old-public'));
    move(next, live);
    const r = await checkInstalled(stage);
    console.log('INSTALLED', r.generation, r.key, r.actual.light);
  } catch (e) {
    for (const reverse of undo.reverse()) reverse();
    throw e;
  }
  rmSync(temp, { recursive: true });
}
if (command === '--capture') await capture();
else if (command === '--install') await install();
else if (command === '--check' || command === '--bake-sg-chart') {
  const bake = command === '--bake-sg-chart';
  const r = await checkInstalled(bake ? stage : undefined);
  console.log(bake ? 'BAKE PASS' : 'OWNER PASS', r.generation, r.key, r.actual.light);
} else throw Error('expected --capture, --install, --bake-sg-chart or --check');
