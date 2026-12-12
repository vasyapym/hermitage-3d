import { deepStrictEqual as eq, ok } from 'node:assert';
import { readFileSync as read } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { SG_TAPE as tape } from '../../rooms/st-george/sg-tape.generated.ts';
import { SG_GENERATION, SG_HOSTS } from '../../src/assets/sg-pin.generated.ts';
import {
  id,
  json,
  live,
  names,
  out,
  root,
  sha,
  stage,
  states,
  verifyChart,
} from '../st-george/chart-lock.mjs';
import { chartTap } from './sg-chart-read.mjs';

const run = process.argv[2] ?? 'run-6-wQSR4y';
ok(/^run-6-[A-Za-z0-9_-]+$/.test(run));
const dir = join(root, 'probes/st-george', run);
const report = json(join(dir, 'index.json'));
const lock = json(join(root, 'tools/st-george/lm-chart.evidence.json'));
const proof = verifyChart(live, { source: stage });
eq(proof, report.lock.proof);
eq(verifyChart(join(root, 'dist/assets/st-george')), proof);
eq(proof.generation, SG_GENERATION);
eq(proof.key, 'R2-d2');
eq(tape.signature, report.lock.tape);
eq(id([SG_GENERATION, tape]), SG_HOSTS);
const raw = read(join(out, 'scores.json'));
eq(sha(raw), report.lock.scoreSha);
eq(sha(raw), lock.scoresSha256);
const { rows } = JSON.parse(raw.toString('utf8'));
eq(id(rows), lock.basis.layout);
const hosts = new Map(rows.map((h) => [h.domain.join(','), h]));
eq(hosts.size, 1259);
eq(tape.runs.length, 464 * 5);
const used = new Set();
for (let i = 0; i < tape.runs.length; i += 5) {
  const box = tape.runs.slice(i + 1, i + 5).join(',');
  ok(Number.isSafeInteger(tape.runs[i]) && tape.runs[i] > 0);
  ok(hosts.has(box), `run ${i / 5} has no scored content box: ${box}`);
  used.add(box);
}
const images = Object.fromEntries(
  states.map((s, i) => {
    const name = names[i];
    const image = PNG.sync.read(read(join(stage, `bake-${name}/lm/${name}.png`)));
    eq([image.width, image.height, image.depth], [2048, 2048, 8]);
    return [s, image.data];
  }),
);
const keys = ['day', 'dusk', 'night', 'dim', 'bright'].flatMap((s) =>
  [0, 1, 2, 3, 4].map((h) => `${s}:${h}:0`),
);
keys.push('dim:2:1', 'dim:2:-1');
eq(Object.keys(report.views).sort(), keys.sort());
const jump = ([a, b]) => Math.max(...[0, 1, 2].map((c) => Math.abs(a[c] - b[c])));
let total = 0,
  above = 0,
  affected = 0,
  worst = null;
for (const key of keys) {
  const v = report.views[key];
  const [view, h, shot] = key.split(':');
  eq(v.file, `${view}-h${h}-${shot}`);
  const load = (suffix) => json(join(dir, `${v.file}-${suffix}.json`));
  const surfaces = load('surfaces'),
    pairs = load('pairs');
  const [W, H] = load('draws').D.lock;
  const [a, b] = v.pin.scales,
    sum = a + b,
    w = v.pin.weights;
  ok(sum > 0 && a >= 0 && b >= 0);
  let usable = 0,
    high = -Infinity,
    count = 0;
  const cues = [],
    edges = new Map();
  for (const [surface, r] of Object.entries(surfaces)) {
    const box = r.box.join(',');
    ok(used.has(box), `${key}: unbound ${surface}`);
    const host = hosts.get(box);
    const bins = r.phase.filter((p) => p.contrast !== null);
    usable += bins.length;
    cues.push({
      surface,
      host: host.id,
      owner: host.class,
      hits: [r.n, r.hitA, r.hitD],
      p99vsC: r.residual.map((x) => x.p99),
      hint117: r.displayHint117,
      phase: bins.map((p) => [p.bin, p.n, p.contrast]),
    });
  }
  eq(usable, v.usable);
  for (const p of pairs) {
    eq(p.scales, v.pin.scales);
    const before = jump(p.A) / sum,
      after = jump(p.D) / sum,
      rise = after - before;
    ok(Number.isFinite(rise) && Math.abs(rise - p.rise) < 1e-12);
    high = Math.max(high, rise);
    if (rise <= 0.02) continue;
    count++;
    const C = p.surface.map((s, i) => {
      const tap = (state) => chartTap(images[state], surfaces[s].box, p.uv[2 * i], p.uv[2 * i + 1]);
      const x = tap(w.a),
        y = b ? tap(w.b) : x;
      return [0, 1, 2].map((c) => (a * x[c] + b * y[c]) / sum);
    });
    const error = Math.max(...C.flatMap((x, i) => x.map((z, c) => Math.abs(z - p.D[i][c] / sum))));
    ok(
      error <= 2 / 255 + v.twin.bar + 1e-12,
      `${key}: inspect D versus stage at ${p.xy}: ${error}`,
    );
    const [x, y] = p.xy;
    ok(p.stride === 1 || p.stride === W);
    const spot = {
      key,
      surface: p.surface,
      hosts: p.surface.map((s) => hosts.get(surfaces[s].box.join(',')).id),
      faces: p.faces,
      screenTopLeft: [x, H - 1 - y],
      direction: p.stride === 1 ? 'right' : 'up',
      before,
      stageModel: jump(C),
      after,
      rise,
      error,
    };
    const edge = [...p.faces].sort((x, y) => x - y).join(':');
    const group = edges.get(edge) ?? { count: 0, peak: spot };
    group.count++;
    if (rise > group.peak.rise) group.peak = spot;
    edges.set(edge, group);
    if (!worst || rise > worst.rise) worst = spot;
  }
  eq([pairs.length, count, high], [v.join.n, v.join.pairsAbove002, v.join.maxPairRise]);
  total += pairs.length;
  above += count;
  affected += Number(count > 0);
  console.log(
    JSON.stringify({
      key,
      joinStatus: v.join.status,
      count,
      edges: [...edges.values()].sort((x, y) => y.count - x.count || y.peak.rise - x.peak.rise),
      cues,
    }),
  );
}
console.log(
  JSON.stringify({
    status: 'DIAGNOSTIC ONLY — NOT 128',
    run,
    usedBoxes: used.size,
    total,
    above,
    affected,
    worst,
  }),
);
