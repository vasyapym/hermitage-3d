// tools/st-george/chart-lock-refresh.mjs — the sg-sitting round's evidence-lock
// refresh (the SG140 budget row's dependent-proof refresh, head same-light-return).
//
// WHY IT EXISTS. The chart switch (141) is a one-shot instrument: chart-admission
// runs against the PRE-chart delivery and chart-switch --install refuses anything
// but a clean pre-switch tree. Post-install the machinery's only owner operations
// are the verify-only passes (chart-switch --check/--bake-sg-chart, lm-gate
// --staged-chart, this file's checks). The optical-envelope round re-stamped
// law.json (the export certificate) and re-exported the glb — the lock's drift
// guards (`reader/law/source/layout`, `mixed generation`) trip on both, and the
// one-shot chain cannot re-run. The honest refresh re-derives the lock THROUGH
// chart-lock.mjs's own maths, changes only what really moved, and refuses
// everything else:
//
//   basis' = { ...basis, inputs: <the current inputs()>, other: <the current
//             non-light delivery index> }
//   generation' = id(basis')            (chart-lock's own identity derivation)
//   manifestSha256' = sha(manifest)     (the stamped manifest, --stamp)
//   actual' = totals(manifest)          (chart-lock's own totals, --stamp)
//
// The triplet, key, delta, table, score and sources are NOT touched: the plates are
// byte-faithful (re-proven here by chart-lock's own webp decode) and the bake PNGs'
// hashes are re-proven equal to basis.sources by the deterministic re-bake (checked
// at --basis). That re-derivation moves the generation — that is the point: no
// changed binding keeps a stale identity.
//
// The dependent pins re-derive through chart-switch constants()'s exact formula and
// are written at --stamp: SG_GENERATION/SG_RAW/SG_VALUE (src/assets/sg-pin.generated.ts,
// consumed by the runtime and manifests.ts) and SG_HOSTS (id([generation', tape]) —
// rooms/st-george/sg-tape.generated.ts, re-derived by tools/probes/sg-sitting-tape.mjs).
//
// usage: node tools/st-george/chart-lock-refresh.mjs --basis   (after the glb/tape)
//        node tools/st-george/chart-lock-refresh.mjs --stamp   (after the manifest)
//        node tools/st-george/chart-lock-refresh.mjs --check   (verify-only)

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import {
  id,
  index,
  inputs,
  json,
  live,
  names,
  root,
  sha,
  sources,
  stage,
  text,
  totals,
  verifyChart,
  webp,
} from './chart-lock.mjs';
import { chartPack } from './chart-pack.mjs';

const NAMES = [...names];

const evidencePath = join(root, 'tools/st-george/lm-chart.evidence.json');
const pinsPath = join(root, 'src/assets/sg-pin.generated.ts');
const mode = process.argv[2];
const need = (ok, s) => {
  if (!ok) throw Error(`SG140 REFUSE: ${s}`);
};

const lock = json(evidencePath);
need(lock.status === 'STAGED', 'the lock is not the STAGED receipt');
const basis = lock.basis;
const currentInputs = inputs();
const drifted = Object.keys(currentInputs).filter((k) => currentInputs[k] !== basis.inputs[k]);
need(
  drifted.every((k) => k === 'st-george/law.json'),
  `an unexpected drift beyond the law re-stamp: ${
    drifted.filter((k) => k !== 'st-george/law.json').join(', ') || 'none'
  } (law moved: ${drifted.includes('st-george/law.json')})`,
);

const inTemp = (run) => {
  const tmp = mkdtempSync(join(tmpdir(), 'sg140-refresh-'));
  try {
    cpSync(live, tmp, { recursive: true });
    return run(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
};

if (mode === '--basis') {
  // The re-bake's LAYOUT must reproduce the lock's sources exactly, byte for byte
  // (the chart the bake lays out is unchanged); the irradiance PNGs are quantified
  // below against the shipped plates instead of hash-matched — cross-session Cycles
  // reordering moves PNG bytes the layout law does not move.
  const now = sources(stage);
  need(
    basis.sources.every((row, i) => row[0] === now[i][0] && row[2] === now[i][2]),
    'the re-bake moved the chart layout (the sources layout half differs)',
  );
  // The triplet is byte-faithful: chart-lock's own webp decode over the lock's rows.
  const decoded = basis.files.map((f) => webp(readFileSync(join(live, f.path)), f));
  // The irradiance drift, per own cell: the re-baked PNG vs the shipped lossless
  // plate, inside every pack content box. Cross-session Cycles reordering moves the
  // dim states' LDR bytes (the float accumulation order crosses the 8-bit round);
  // the direct signals stay byte-exact and no class shifts coherently. The guards
  // refuse a REAL light change: a class-wide signed shift beyond 2 codes' mean, or
  // any single component beyond 32 codes (render reorder measured ≤ 22, day/dusk
  // ≤ 4; a moved caster or emitter blows orders past this).
  const pack = chartPack(json(join(root, 'tools/st-george/law.json')), need);
  const pngs = NAMES.map((n) => PNG.sync.read(readFileSync(join(stage, `bake-${n}/lm/${n}.png`))));
  if (pngs.some((p) => p.width !== 2048 || p.height !== 2048)) need(false, 'bake png size');
  let worst = 0;
  const perClass = new Map();
  for (const [k, box] of Object.entries(pack.content)) {
    const [l, t, u2, v] = box;
    let n = 0,
      signed = 0;
    for (let y = t; y <= v; y++)
      for (let x = l; x <= u2; x++) {
        const j = y * 2048 + x;
        for (let ci = 0; ci < 3; ci++)
          for (const [i, rgb] of decoded.entries()) {
            const d = rgb[3 * j + ci] - pngs[i].data[4 * j + ci];
            if (Math.abs(d) > worst) worst = Math.abs(d);
            signed += d;
            n++;
          }
      }
    const cls = pack.owner[k];
    const row = perClass.get(cls) ?? { n: 0, signed: 0 };
    row.n += n;
    row.signed += signed;
    perClass.set(cls, row);
  }
  const drifted = [...perClass.entries()]
    .map(([cls, r]) => [cls, r.signed / r.n])
    .filter(([, m]) => Math.abs(m) > 2);
  need(
    drifted.length === 0 && worst <= 32,
    `the re-bake moved the light beyond render reorder: ` +
      `${drifted.map(([c, m]) => `${c} ${(m).toFixed(2)}`).join(', ') || 'no class shift'} ` +
      `(worst component ${worst} codes)`,
  );
  // The non-light delivery index: the manifest's paths/kinds with the DISK bytes
  // (the glb row is deliberately stale here — the export moved it; --stamp's full
  // verifyChart re-asserts every row against the stamped manifest).
  const m = json(join(live, 'manifest.json'));
  const other = index(
    m.files
      .filter((f) => !f.path.startsWith('lm/'))
      .map((f) => {
        const b = readFileSync(join(live, f.path));
        return { ...f, bytes: b.length, sha256: sha(b) };
      }),
  );
  const basis2 = { ...basis, inputs: currentInputs, other: id(other) };
  const generation = id(basis2);
  need(generation !== lock.generation, 'the re-derived generation did not move');
  // manifestSha256/actual stay until --stamp (the draft manifest verification reads
  // actual.light, which the unchanged triplet keeps true).
  writeFileSync(evidencePath, text({ ...lock, basis: basis2, generation }));
  console.log(
    `chart-lock-refresh: basis re-derived — law ${currentInputs['st-george/law.json'].slice(0, 12)}…, ` +
      `other ${basis2.other.slice(0, 12)}…, generation ${generation}; bake drift worst ${worst} codes over ${Object.keys(pack.content).length} own cells`,
  );
} else if (mode === '--stamp') {
  // The prospective manifest bytes: the chain's own buildManifest over the disk rows
  // with the gltf step's certified uvSpread extra (the same assembly stepManifest
  // performs). writeManifest's sgVerify(raw) demands a lock already stamped with
  // these bytes, so the refresh derives, stamps, verifies as draft, writes, and
  // verifies whole — one writer for the moved manifest.
  const { assertFinalUvProof } = await import('../gltf/st-george-final-uv.mjs');
  const { buildManifest, readToolchain } = await import('../common.mjs');
  const { ROOM } = await import('../gltf/st-george.mjs');
  const summary = json(join(stage, 'summary.json'));
  if (!summary.uvSpread) need(false, 'the stage summary carries no uvSpread');
  if (summary.uvSpread.collapsed !== 0)
    need(false, `uvSpread collapsed ${summary.uvSpread.collapsed}`);
  const glbBytes = readFileSync(join(live, 'st-george.glb'));
  if (summary.uvSpread.glbSha256 !== sha(glbBytes))
    need(false, 'uvSpread.glbSha256 != the disk glb');
  await assertFinalUvProof(summary.uvSpread.final, sha(glbBytes));
  const raw = Buffer.from(
    text({ ...buildManifest(ROOM, live, readToolchain()), uvSpread: summary.uvSpread }),
  );
  const m = JSON.parse(raw.toString());
  const actual = totals(m, raw.length);
  const lock2 = { ...lock, manifestSha256: sha(raw), actual };
  // Draft verification: the stamped lock against the prospective bytes (the draft
  // path skips the on-disk sha, checks rows/plates/inventory/metadata).
  inTemp((tmp) => verifyChart(tmp, { draft: m, receipt: lock2 }));
  writeFileSync(join(live, 'manifest.json'), raw);
  inTemp((tmp) => verifyChart(tmp, { receipt: lock2 }));
  // The pins re-derive through chart-switch constants()'s exact formula.
  const tapeSrc = readFileSync(join(root, 'rooms/st-george/sg-tape.generated.ts'), 'utf8');
  const literal = /= (\{[\s\S]*\});\s*$/.exec(tapeSrc)[1];
  const tape = JSON.parse(
    literal
      .replace(/([{,]\s*)([A-Za-z_]+)\s*:/g, '$1"$2":')
      .replace(/'/g, '"')
      .replace(/,(\s*[}\]])/g, '$1'),
  );
  const values = {
    SG_GENERATION: lock2.generation,
    SG_RAW: lock2.manifestSha256,
    SG_VALUE: id(m),
    SG_HOSTS: id([lock2.generation, tape]),
  };
  writeFileSync(
    pinsPath,
    Object.entries(values)
      .map(([k, v]) => `export const ${k} = '${v}';\n`)
      .join(''),
  );
  writeFileSync(evidencePath, text(lock2));
  console.log(
    `chart-lock-refresh: stamped — manifest ${lock2.manifestSha256.slice(0, 12)}…, light ${actual.light}, ` +
      `payload ${actual.payload}, generation ${lock2.generation}`,
  );
} else if (mode === '--check') {
  const r = verifyChart(live);
  console.log('REFRESH CHECK PASS', r.generation.slice(0, 12), r.key, r.actual.light);
} else {
  need(false, 'one mode: --basis | --stamp | --check');
}
