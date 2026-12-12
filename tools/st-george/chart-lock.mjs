import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = fileURLToPath(new URL('../../', import.meta.url)),
  live = join(root, 'public/assets/st-george');
export const stage = join(root, 'node_modules/.cache/zimny-asset-stage/st-george'),
  out = join(root, 'probes/st-george/chart-admission');
export const staged = join(out, 'assets/st-george'),
  states = ['day', 'dusk', 'nightChandeliers'],
  names = ['day', 'dusk', 'night'];
export const sourceKey = 'f0d94447cf4b724e8ecd25b40b9e400d6b649e3c9e4bd16d3c9287762d7a0648';
export const requestKey = 'cfcb8a83bb944ab1ef16e77864b5c47a03aecb8c35e476a94e032222a7a1dbc1';
export const need = (ok, s) => {
  if (!ok) throw Error(`SG140 REFUSE: ${s}`);
};
export const json = (p) => JSON.parse(readFileSync(p, 'utf8')),
  sha = (b) => createHash('sha256').update(b).digest('hex');
export const id = (x) => sha(JSON.stringify(x)),
  text = (x) => JSON.stringify(x, null, 2) + '\n';
export const hasChart = (l) => Object.hasOwn(l ?? {}, 'requiredChart');
export const marker = (generation) => ({
  kind: 'sg-chart',
  version: 2,
  required: true,
  generation,
});
export const inputs = () =>
  Object.fromEntries(
    [
      'st-george/law.json',
      'probes/sg-chart-read.mjs',
      'probes/sg-wall-metrics.mjs',
      'st-george/wall-plate-score.mjs',
      'st-george/chart-admission.mjs',
      'st-george/chart-lock.mjs',
    ].map((p) => [p, sha(readFileSync(join(root, 'tools', p)))]),
  );
export const sources = (dir) =>
  states.map((s, i) => [
    s,
    ...[`bake-${names[i]}/lm/${names[i]}.png`, `bake-layout.${s}.json`].map((p) =>
      sha(readFileSync(join(dir, p))),
    ),
  ]);
export function webp(bytes, f, w = 2048, h = 2048) {
  need(bytes.length === f.bytes && sha(bytes) === f.sha256, `encoded ${f.path}`);
  need(
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.readUInt32LE(4) + 8 === bytes.length &&
      bytes.toString('ascii', 8, 16) === 'WEBPVP8L',
    'lossless container',
  );
  const py =
    'import io,sys; from PIL import Image; a=Image.open(io.BytesIO(sys.stdin.buffer.read())); a.load(); sys.stdout.buffer.write(a.convert("RGB").tobytes() if a.size==tuple(map(int,sys.argv[1:])) and a.n_frames==1 and a.convert("RGBA").getextrema()[3]==(255,255) else b"")';
  const r = spawnSync('python3', ['-c', py, String(w), String(h)], {
    input: bytes,
    maxBuffer: 16 * 1024 * 1024,
  });
  need(
    r.status === 0 && r.stdout.length === 3 * w * h && sha(r.stdout) === f.rgbSha256,
    `decoded ${f.path}: ${r.error ?? r.stderr}`,
  );
  return r.stdout;
}
export function charge(rows) {
  const bytes = rows.reduce((n, f) => n + f.bytes, 0),
    plate = rows.some((f) => f.kind === 'plate');
  const hard =
    rows.length === 3 && rows.every((f) => f.kind === 'plate') ? Math.max(480000, bytes) : 480000;
  return { bytes, hard, frozen: plate ? hard : 253595 };
}
export const index = (files) =>
  files
    .map((f) => [f.path, f.kind, f.bytes, f.sha256])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
export function totals(m, n) {
  need(
    m.id === 'st-george' &&
      m.budget.textureBytesMax === 2400000 &&
      m.budget.payloadBytesMax === 4000000,
    'room caps',
  );
  const sum = (fn) => m.files.filter(fn).reduce((a, f) => a + f.bytes, 0),
    light = sum((f) => f.path.startsWith('lm/'));
  const texture = sum((f) => f.kind !== 'glb'),
    payload = n + sum(() => true),
    envelope = Math.min(1128271, 909549, 2400000 - texture + light, 4000000 - payload + light);
  return {
    light,
    texture,
    payload,
    manifest: n,
    envelope,
    firstMargin: 480000 - light,
    margin: envelope - light,
  };
}
export function inventory(dir, m) {
  const disk = readdirSync(dir, { recursive: true })
    .filter((p) => {
      const st = lstatSync(join(dir, p));
      need(st.isFile() || st.isDirectory(), `special file ${p}`);
      return st.isFile();
    })
    .map((p) => p.split(sep).join('/'))
    .filter((p) => p !== 'manifest.json')
    .sort();
  need(
    id(disk) === id(m.files.map((f) => f.path).sort()) &&
      m.files.filter((f) => f.kind === 'glb').length === 1,
    'delivery inventory',
  );
  for (const f of m.files) {
    const b = readFileSync(join(dir, f.path));
    need(b.length === f.bytes && sha(b) === f.sha256, `disk ${f.path}`);
  }
}
export function verifyChart(dir, { draft, raw, source, receipt } = {}) {
  const local = resolve(dir) === staged,
    lock =
      receipt ??
      json(
        local ? join(out, 'selected.json') : join(root, 'tools/st-george/lm-chart.evidence.json'),
      );
  const { basis: b, generation: g } = lock;
  need(
    lock.status === 'STAGED' &&
      id(b) === g &&
      b.sourceKey === sourceKey &&
      b.requestKey === requestKey,
    'independent generation',
  );
  need(
    id(inputs()) === id(b.inputs) && (!source || id(sources(source)) === id(b.sources)),
    'reader/law/source/layout',
  );
  const bytes = draft ? null : (raw ?? readFileSync(join(dir, 'manifest.json'))),
    m = draft ?? JSON.parse(bytes.toString());
  need(
    id(m.lightmaps) === id({ ...b.lightmaps, requiredChart: marker(g) }),
    'required chart metadata',
  );
  const rows = m.files.filter((f) => f.path.startsWith('lm/'));
  need(
    rows.length === 3 &&
      b.files.length === 3 &&
      id(index(rows)) === id(index(b.files)) &&
      id(index(m.files.filter((f) => !f.path.startsWith('lm/')))) === b.other,
    'mixed generation',
  );
  inventory(dir, m);
  b.files.forEach((f, i) => {
    need(
      f.state === states[i] && f.path === `lm/plate-${names[i]}.webp` && f.kind === 'plate',
      'state order',
    );
    webp(readFileSync(join(dir, f.path)), f);
  });
  const actual = draft ? lock.actual : totals(m, bytes.length);
  need(
    (draft || sha(bytes) === lock.manifestSha256) &&
      id(actual) === id(lock.actual) &&
      actual.light === charge(rows).bytes &&
      actual.margin >= 0 &&
      actual.light <= 909549,
    'manifest/stamp',
  );
  return { generation: g, key: b.key, actual, rows };
}
export function reportChart(dir, source = stage) {
  console.log('CHART PASS', JSON.stringify(verifyChart(dir, { source })));
}
