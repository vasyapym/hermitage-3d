// lm-codec-rung.mjs — 119-codec-rung: ETC1S effort rungs on the SAME three cached stage PNGs.
// c2 = control (must reproduce the shipped bytes), c3 = the trial; only --clevel moves. Nothing is published:
// receipts land under probes/sg-codec-rung (gitignored). Error units are lm-probe's own measure() over its own
// buildClassMask targets at manifest white point x gain 2 (the probe's STATES pins are stale and never read).
// node tools/st-george/lm-codec-rung.mjs trial [--rungs 2,3] [--toktx `<exe>`] [--stage `<dir>`] [--out `<dir>`] [--no-images]
// node tools/st-george/lm-codec-rung.mjs swap --rung c3 | restore | witness-diff --a <witness.json> --b <witness.json>
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import Module from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { buildClassMask, measure } from './lm-probe.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TOKTX_DEFAULT = String.raw`C:\Users\v.argunov\Desktop\agent2\ktx-4.4.2\bin\toktx.exe`;
const HARD_CAP = 480_000;
const GAIN = 2;
const STATES = [
  { state: 'day', file: 'day', dir: 'bake-day' },
  { state: 'dusk', file: 'dusk', dir: 'bake-dusk' },
  { state: 'nightChandeliers', file: 'night', dir: 'bake-night' },
];
// The pre-registered bar (119's call, adjustable by 120, not a gate): a repair is a reduction on the walls
// class of the day state (the bright view's dominant input) that transfers nowhere; bytes read against BOTH limits.
const BAR = {
  p50DropCodes: 2,
  stepRatioDrop: 0.1,
  transferP99Codes: 1,
  transferStepRatio: 0.02,
  transferGateRel: 0.01,
};

class RungError extends Error {}
const must = (ok, why) => {
  if (!ok) throw new RungError(why);
};
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const round = (v, d = 4) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v);
const normalize = (s) => String(s).toLowerCase().replace(/[ _]+/g, '-');

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out._.push(a);
      continue;
    }
    const key = a.slice(2);
    if (key.startsWith('no-')) {
      out[key.slice(3)] = false;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

// The shipped tuple's flags verbatim (bake.mjs LIGHTMAP_TOKTX_BASE + qlevel/clevel + the linear lane's transfer
// flags, in the controlled-encode precedent's order). Only --clevel moves between rungs. No --genmipmap.
const toktxArgv = (clevel, out, png) => [
  '--t2',
  '--encode',
  'etc1s',
  '--qlevel',
  '255',
  '--clevel',
  String(clevel),
  '--no_endpoint_rdo',
  '--no_selector_rdo',
  '--threads',
  '1',
  '--assign_oetf',
  'linear',
  '--assign_primaries',
  'bt709',
  out,
  png,
];
function encode(toktx, clevel, out, png, log) {
  const argv = toktxArgv(clevel, out, png);
  const t0 = Date.now();
  const run = spawnSync(toktx, argv, { encoding: 'utf8', maxBuffer: 1 << 26 });
  const ms = Date.now() - t0;
  writeFileSync(
    log,
    `${toktx} ${argv.join(' ')}\nstatus ${run.status} ${ms} ms\n--- stdout\n${run.stdout ?? ''}\n--- stderr\n${run.stderr ?? ''}\n`,
  );
  must(
    run.status === 0 && existsSync(out),
    `toktx failed for ${out} (status ${run.status}, see ${log})`,
  );
  const buffer = readFileSync(out);
  return {
    argv,
    ms,
    bytes: buffer.length,
    sha256: sha256(buffer),
    buffer,
    stderr: (run.stderr ?? '').trim(),
  };
}

// Mirrored from lm-probe.mjs (module-private there): the same shipped transcoder the GPU path uses.
async function loadBasis() {
  const filename = join(ROOT, 'public/basis/basis_transcoder.cjs');
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(dirname(filename));
  mod._compile(readFileSync(join(ROOT, 'public/basis/basis_transcoder.js'), 'utf8'), filename);
  must(typeof mod.exports === 'function', 'Basis factory not exported by shipped source');
  const wasm = readFileSync(join(ROOT, 'public/basis/basis_transcoder.wasm'));
  let done, fail;
  const ready = new Promise((ok, no) => {
    done = ok;
    fail = no;
  });
  const config = {
    wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
    onRuntimeInitialized: () => done(config),
    onAbort: (why) => fail(new Error(`Basis aborted: ${why}`)),
  };
  const timer = setTimeout(
    () => fail(new Error('Basis initialization timed out after 30s')),
    30000,
  );
  try {
    const result = mod.exports(config);
    if (result && typeof result.then === 'function') result.then((m) => done(m ?? config), fail);
    const basis = await ready;
    basis.initializeBasis();
    return basis;
  } finally {
    clearTimeout(timer);
  }
}
function decodeKtx2(basis, bytes) {
  const file = new basis.KTX2File(new Uint8Array(bytes));
  try {
    must(file.isValid(), 'invalid/unsupported KTX2');
    const width = file.getWidth(),
      height = file.getHeight();
    must(file.startTranscoding(), 'startTranscoding failed');
    const format = 13; // cTFRGBA32, as in lm-probe.mjs
    const size = file.getImageTranscodedSizeInBytes(0, 0, 0, format);
    must(size === width * height * 4, `unexpected RGBA32 byte size ${size}`);
    const rgba = new Uint8Array(size);
    const status = file.transcodeImage(rgba, 0, 0, 0, format, 0, -1, -1);
    must(status === 1 || status === true, `transcodeImage failed: ${status}`);
    return { width, height, rgba };
  } finally {
    try {
      file.close();
    } finally {
      file.delete();
    }
  }
}

// measure()'s result shape is the probe's; the gate's RG_P99/BG_P99 are read by key, not by position,
// and the key path travels in the receipts so the orchestrator can confirm it is the gate's own.
function gateValues(result) {
  const hits = [];
  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      const m = /^(rg|bg)(?:[_-]?p99)?$/i.exec(k);
      if (m && Number.isFinite(v))
        hits.push({ axis: m[1].toUpperCase(), path: [...path, k].join('.'), P99: v });
      else if (m && v && typeof v === 'object' && Number.isFinite(v.P99))
        hits.push({
          axis: m[1].toUpperCase(),
          path: [...path, k].join('.'),
          P99: v.P99,
          P50: v.P50,
        });
      else walk(v, [...path, k]);
    }
  };
  walk(result, []);
  const pick = (axis) =>
    hits
      .filter((h) => h.axis === axis)
      .sort(
        (a, b) => Number(/chroma|amplif/i.test(b.path)) - Number(/chroma|amplif/i.test(a.path)),
      )[0];
  const rg = pick('RG'),
    bg = pick('BG');
  must(
    rg && bg,
    `measure() result: no RG/BG P99 found; top-level keys: ${Object.keys(result).join(',')}`,
  );
  return {
    RG_P99: rg.P99,
    BG_P99: bg.P99,
    RG_P50: rg.P50,
    BG_P50: bg.P50,
    paths: { RG: rg.path, BG: bg.path },
  };
}

// One pass over the atlas: per-class (plus the gate's target union at index nClasses) max-channel |decoded-png|
// histograms over stage alpha>0 texels, and residual seam jumps by phase (x&3 / y&3 of the left/upper texel;
// phase 3 is the 4x4 block seam). stepRatio = seam jump / mean interior jump; 1.0 = no block structure.
function residualStatsByClass(stage, dec, w, h, mask, nClasses, targets) {
  const K = nClasses + 1,
    hist = new Uint32Array(K * 256),
    sums = new Float64Array(K * 4),
    cnts = new Uint32Array(K * 4);
  const own = (p) => (stage[p * 4 + 3] > 0 ? mask[p] : -1);
  const R = (p) => {
    const i = p * 4;
    return (dec[i] - stage[i] + dec[i + 1] - stage[i + 1] + dec[i + 2] - stage[i + 2]) / 3;
  };
  const jump = (o, ph, j) => {
    sums[o * 4 + ph] += j;
    cnts[o * 4 + ph]++;
    if (targets.has(o)) {
      sums[nClasses * 4 + ph] += j;
      cnts[nClasses * 4 + ph]++;
    }
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x,
        o = own(p);
      if (o < 0) continue;
      const i = p * 4;
      let e = 0;
      for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(dec[i + c] - stage[i + c]));
      hist[o * 256 + e]++;
      if (targets.has(o)) hist[nClasses * 256 + e]++;
      const r = R(p);
      if (x + 1 < w && own(p + 1) === o) jump(o, x & 3, Math.abs(R(p + 1) - r));
      if (y + 1 < h && own(p + w) === o) jump(o, y & 3, Math.abs(R(p + w) - r));
    }
  const stats = (k) => {
    let n = 0,
      max = 0;
    for (let v = 0; v < 256; v++)
      if (hist[k * 256 + v]) {
        n += hist[k * 256 + v];
        max = v;
      }
    const pct = (q) => {
      const t = Math.ceil(q * n);
      let acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += hist[k * 256 + v];
        if (acc >= t) return v;
      }
      return 255;
    };
    const mean = [0, 1, 2, 3].map((ph) =>
      cnts[k * 4 + ph] ? sums[k * 4 + ph] / cnts[k * 4 + ph] : 0,
    );
    const ctrl = (mean[0] + mean[1] + mean[2]) / 3;
    return {
      texels: n,
      p50: n ? pct(0.5) : null,
      p99: n ? pct(0.99) : null,
      max: n ? max : null,
      seamJump: round(mean[3]),
      interiorJumps: mean.slice(0, 3).map((v) => round(v)),
      stepRatio: ctrl > 0 ? round(mean[3] / ctrl) : null,
    };
  };
  return {
    perClass: (ids) => Object.fromEntries(ids.map((id, k) => [id, stats(k)])),
    targets: stats(nClasses),
  };
}

function writeImage(path, width, height, fill) {
  const png = new PNG({ width, height });
  fill(png.data);
  writeFileSync(path, PNG.sync.write(png));
}
// The published lm files are found by CONTENT (sha of the shipped stage ktx2), never by a guessed path.
function findPublished(dir) {
  const found = new Map();
  const walk = (d) => {
    if (!existsSync(d)) return;
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.ktx2')) found.set(sha256(readFileSync(p)), p);
    }
  };
  walk(dir);
  return found;
}

function markdown(r) {
  const L = [
    '# 119-codec-rung — ETC1S effort rungs on the shipped stage PNGs',
    `toktx ${r.toktx} · stage ${r.stage} · rungs ${r.rungs.join(',')} · frozen byte limit ${r.frozenLimit} · hard cap ${r.hardCap} · shipped sum ${r.shippedBytesTotal}`,
    '',
    '| state | input png sha256 | shipped ktx2 sha256 | shipped B | published | wp | frozen RG/BG | limit RG/BG | shipped re-measured RG/BG |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [s, v] of Object.entries(r.states))
    L.push(
      `| ${s} | ${v.inputs.pngSha256} | ${v.inputs.shippedSha256} | ${v.inputs.shippedBytes} | ${v.inputs.published ? relative(ROOT, v.inputs.published) : 'not found'} | ${v.whitePoint} | ${round(v.gate.old.RG_P99)} / ${round(v.gate.old.BG_P99)} | ${round(v.gate.limit.RG_P99)} / ${round(v.gate.limit.BG_P99)} | ${round(v.gate.shippedNow.RG_P99)} / ${round(v.gate.shippedNow.BG_P99)}${v.gate.shippedNowReproducesOld ? '' : ` (x${round(v.gate.shippedNowOverOld.RG)} of the frozen stamp)`} |`,
    );
  L.push(
    '',
    '| rung | state | bytes | sha256 | == shipped | RG_P99 new (frozen) | BG_P99 new (frozen) | within limit | targets p50/p99/max | targets seam | walls p50/p99 | walls seam |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  );
  for (const [s, v] of Object.entries(r.states))
    for (const [rung, x] of Object.entries(v.rungs)) {
      const w = v.wallsClass ? x.perClass[v.wallsClass] : null;
      L.push(
        `| ${rung} | ${s} | ${x.bytes} | ${x.sha256.slice(0, 16)} | ${x.identicalToShipped ? 'yes' : x.decodeEqualsShipped ? 'texels only' : 'NO'} | ${round(x.gate.new.RG_P99)} (${round(x.gate.old.RG_P99)}) | ${round(x.gate.new.BG_P99)} (${round(x.gate.old.BG_P99)}) | ${x.gate.withinFrozenLimit ? 'yes' : 'NO'} | ${x.targets.p50}/${x.targets.p99}/${x.targets.max} | ${x.targets.stepRatio} | ${w ? ` ${w.p50}/${w.p99} ` : '-'} | ${w ? w.stepRatio : '-'} |`,
      );
    }
  L.push('', '| rung | sum B | vs shipped | frozen limit | hard cap |', '|---|---|---|---|---|');
  for (const [rung, s] of Object.entries(r.sums))
    L.push(
      `| ${rung} | ${s.bytes} | ${s.vsShipped >= 0 ? '+' : ''}${s.vsShipped} | ${s.withinFrozenLimit ? 'within' : 'OVER'} (${s.headroomFrozen}) | ${s.withinHardCap ? 'within' : 'OVER'} (${s.headroomHard}) |`,
    );
  L.push('');
  for (const [rung, v] of Object.entries(r.verdict ?? {})) {
    L.push(`## ${rung} vs c2: ${v.verdict}`);
    for (const f of v.findings) L.push(`- ${f}`);
  }
  L.push(
    '',
    `bar: day walls p50 down >= ${r.bar.p50DropCodes} codes or seam ratio down >= ${r.bar.stepRatioDrop}; transfer = any class p99 up ${r.bar.transferP99Codes} or seam ratio up ${r.bar.transferStepRatio} or any gate value up ${r.bar.transferGateRel * 100}% in any state. seam ratio = mean |residual jump| across the 4-aligned block seams / mean across the three interior phases (1.0 = no seam structure).`,
  );
  return L.join('\n');
}

async function trial(a) {
  const toktx = a.toktx ?? TOKTX_DEFAULT;
  const stage = resolve(a.stage ?? join(ROOT, 'node_modules/.cache/zimny-asset-stage/st-george'));
  const outDir = resolve(a.out ?? join(ROOT, 'probes/sg-codec-rung'));
  const rungs = String(a.rungs ?? '2,3')
    .split(',')
    .map((s) => Number(s.trim()));
  must(
    rungs.every((c) => Number.isInteger(c) && c >= 0 && c <= 6),
    `bad --rungs ${a.rungs}`,
  );
  must(rungs.includes(2), 'the c2 control must be in --rungs');
  must(existsSync(toktx), `toktx missing: ${toktx}`);
  const images = a.images !== false;
  mkdirSync(outDir, { recursive: true });
  const manifest = json(join(ROOT, 'public/assets/st-george/manifest.json'));
  const baseline = json(join(ROOT, 'tools/st-george/lm-gate-baseline.json'));
  const law = json(join(ROOT, 'tools/st-george/law.json'));
  const frozenLimit = Math.min(HARD_CAP, Math.ceil(1.02 * baseline.lmBytesTotal));
  const eLimit = (e) => e + Math.max(0.1 * e, 0.005);
  const basis = await loadBasis();
  const published = findPublished(join(ROOT, 'public/assets/st-george'));
  const report = {
    schema: 1,
    relay: '119-codec-rung',
    createdAt: new Date().toISOString(),
    toktx,
    stage,
    rungs,
    gain: GAIN,
    bar: BAR,
    frozenLimit,
    hardCap: HARD_CAP,
    shippedBytesTotal: baseline.lmBytesTotal,
    states: {},
    sums: {},
    verdict: null,
  };
  const ctx = {};
  // Phase 1 — inputs, the shipped reference decode, the probe's masks and a measure() shape check BEFORE any encode.
  for (const { state, file, dir } of STATES) {
    const pngPath = join(stage, dir, 'lm', `${file}.png`),
      shippedPath = join(stage, dir, 'lm', `${file}.ktx2`);
    must(
      existsSync(pngPath) && existsSync(shippedPath),
      `${state}: stage inputs missing (${pngPath} | ${shippedPath})`,
    );
    const pngBytes = readFileSync(pngPath),
      shippedBytes = readFileSync(shippedPath);
    const png = PNG.sync.read(pngBytes);
    const wp = manifest.lightmaps?.intensity?.[state];
    must(Number.isFinite(wp) && wp > 0, `${state}: manifest lightmaps.intensity missing`);
    const shipped = decodeKtx2(basis, shippedBytes);
    must(
      shipped.width === png.width && shipped.height === png.height,
      `${state}: PNG/KTX dimensions differ`,
    );
    const { mask, ids, targetIndices } = buildClassMask(
      json(join(stage, `bake-layout.${state}.json`)),
      law,
      png.width,
      png.height,
    );
    const targets = new Set(targetIndices);
    const include = (p) => targets.has(mask[p]);
    const wallsIndex = ids.findIndex((id) => /^wall/.test(normalize(id)));
    const old = baseline.perState[state];
    must(
      old && Number.isFinite(old.RG_P99) && Number.isFinite(old.BG_P99),
      `${state}: frozen baseline row missing`,
    );
    const shippedGate = gateValues(
      measure(png.data, shipped.rgba, png.width, png.height, wp * GAIN, include),
    );
    const pngSha = sha256(pngBytes),
      shippedSha = sha256(shippedBytes),
      baseHash = baseline.sourceHashes?.[state] ?? null;
    ctx[state] = {
      png,
      pngPath,
      wp,
      shipped,
      shippedSha,
      mask,
      ids,
      targets,
      include,
      wallsIndex,
      old,
    };
    report.states[state] = {
      file,
      inputs: {
        png: pngPath,
        pngSha256: pngSha,
        shippedKtx2: shippedPath,
        shippedSha256: shippedSha,
        shippedBytes: shippedBytes.length,
        published: published.get(shippedSha) ?? null,
        baselineSourceHash: baseHash,
        baselineHashMatches:
          baseHash === pngSha ? 'png' : baseHash === shippedSha ? 'ktx2' : 'none',
      },
      whitePoint: wp,
      multiplier: wp * GAIN,
      classIds: ids,
      targetClassIds: targetIndices.map((i) => ids[i]),
      wallsClass: wallsIndex >= 0 ? ids[wallsIndex] : null,
      gate: {
        old,
        limit: { RG_P99: eLimit(old.RG_P99), BG_P99: eLimit(old.BG_P99) },
        shippedNow: { RG_P99: shippedGate.RG_P99, BG_P99: shippedGate.BG_P99 },
        shippedNowOverOld: {
          RG: shippedGate.RG_P99 / old.RG_P99,
          BG: shippedGate.BG_P99 / old.BG_P99,
        },
        shippedNowReproducesOld:
          Math.abs(shippedGate.RG_P99 / old.RG_P99 - 1) < 1e-6 &&
          Math.abs(shippedGate.BG_P99 / old.BG_P99 - 1) < 1e-6,
        readFrom: shippedGate.paths,
      },
      rungs: {},
    };
    console.log(
      `${state}: png ${pngSha.slice(0, 12)} · shipped ${shippedSha.slice(0, 12)} ${shippedBytes.length} B · wp ${wp} · shipped re-measured RG ${round(shippedGate.RG_P99)} BG ${round(shippedGate.BG_P99)} vs frozen ${round(old.RG_P99)}/${round(old.BG_P99)} · read from ${shippedGate.paths.RG}`,
    );
  }
  // Phase 2 — the rungs: encode, decode through the shipped transcoder, measure in the gate's units, atlas residuals.
  for (const clevel of rungs) {
    const rung = `c${clevel}`;
    let sum = 0;
    for (const { state } of STATES) {
      const c = ctx[state],
        dir = join(outDir, state),
        { width, height, data } = c.png;
      mkdirSync(dir, { recursive: true });
      const out = join(dir, `${rung}.ktx2`);
      const enc = encode(toktx, clevel, out, c.pngPath, join(dir, `toktx-${rung}.log`));
      const dec = decodeKtx2(basis, enc.buffer);
      must(
        dec.width === width && dec.height === height,
        `${state} ${rung}: decode dimensions differ`,
      );
      const full = measure(data, dec.rgba, width, height, c.wp * GAIN, c.include);
      const gate = gateValues(full);
      const rs = residualStatsByClass(
        data,
        dec.rgba,
        width,
        height,
        c.mask,
        c.ids.length,
        c.targets,
      );
      const perClass = rs.perClass(c.ids),
        targetsStats = rs.targets;
      const identicalToShipped = enc.sha256 === c.shippedSha;
      let decodeEqualsShipped = identicalToShipped;
      if (!identicalToShipped) {
        decodeEqualsShipped = true;
        for (let i = 0; i < dec.rgba.length; i++)
          if (dec.rgba[i] !== c.shipped.rgba[i]) {
            decodeEqualsShipped = false;
            break;
          }
      }
      c[rung] = { dec, gate, perClass, targetsStats };
      report.states[state].rungs[rung] = {
        tuple: {
          encode: 'etc1s',
          qlevel: 255,
          clevel,
          endpointRdo: false,
          selectorRdo: false,
          oetf: 'linear',
          primaries: 'bt709',
          mips: 1,
        },
        argv: enc.argv,
        toktxMs: enc.ms,
        toktxStderr: enc.stderr,
        bytes: enc.bytes,
        sha256: enc.sha256,
        file: out,
        identicalToShipped,
        decodeEqualsShipped,
        gate: {
          new: { RG_P99: gate.RG_P99, BG_P99: gate.BG_P99 },
          old: c.old,
          delta: { RG_P99: gate.RG_P99 - c.old.RG_P99, BG_P99: gate.BG_P99 - c.old.BG_P99 },
          withinFrozenLimit:
            gate.RG_P99 <= eLimit(c.old.RG_P99) && gate.BG_P99 <= eLimit(c.old.BG_P99),
          P50: { RG: gate.RG_P50 ?? null, BG: gate.BG_P50 ?? null },
          readFrom: gate.paths,
        },
        targets: targetsStats,
        perClass,
        measureFull: full,
      };
      sum += enc.bytes;
      console.log(
        `${state} ${rung}: ${enc.bytes} B ${enc.sha256.slice(0, 12)}${identicalToShipped ? ' == shipped' : decodeEqualsShipped ? ' (bytes differ, texels identical)' : ' != shipped'} · gate RG ${round(gate.RG_P99)} BG ${round(gate.BG_P99)} (frozen ${round(c.old.RG_P99)}/${round(c.old.BG_P99)}) · targets p50 ${targetsStats.p50} p99 ${targetsStats.p99} seam ${targetsStats.stepRatio} · ${enc.ms} ms`,
      );
      if (images)
        writeImage(join(dir, `residual-${rung}.png`), width, height, (px) => {
          for (let p = 0; p < width * height; p++) {
            const i = p * 4;
            let e = 0;
            for (let ch = 0; ch < 3; ch++)
              e = Math.max(e, Math.abs(dec.rgba[i + ch] - data[i + ch]));
            const v = Math.min(255, e * 6),
              on = c.include(p);
            px[i] = on ? v : v >> 2;
            px[i + 1] = on ? v : v >> 2;
            px[i + 2] = on ? v : v >> 1;
            px[i + 3] = 255;
          }
        });
    }
    report.sums[rung] = {
      bytes: sum,
      vsShipped: sum - baseline.lmBytesTotal,
      frozenLimit,
      withinFrozenLimit: sum <= frozenLimit,
      headroomFrozen: frozenLimit - sum,
      hardCap: HARD_CAP,
      withinHardCap: sum <= HARD_CAP,
      headroomHard: HARD_CAP - sum,
    };
    console.log(
      `${rung}: sum ${sum} B (shipped ${baseline.lmBytesTotal}) · frozen limit ${frozenLimit} ${sum <= frozenLimit ? 'within' : 'OVER'} · hard cap ${HARD_CAP} ${sum <= HARD_CAP ? 'within' : 'OVER'}`,
    );
  }
  // Phase 3 — the verdict per trial rung against the c2 control, and the gain maps (green = closer to the PNG).
  const control = 'c2';
  const verdicts = {};
  for (const rung of rungs.filter((c) => c !== 2).map((c) => `c${c}`)) {
    const findings = [];
    let reduction = false,
      transfer = false;
    for (const { state } of STATES) {
      const c = ctx[state],
        A = c[control],
        B = c[rung];
      if (!A || !B) continue;
      const wallsId = c.wallsIndex >= 0 ? c.ids[c.wallsIndex] : null;
      const wa = wallsId ? A.perClass[wallsId] : A.targetsStats,
        wb = wallsId ? B.perClass[wallsId] : B.targetsStats;
      const p50Drop = (wa.p50 ?? 0) - (wb.p50 ?? 0),
        stepDrop = (wa.stepRatio ?? 0) - (wb.stepRatio ?? 0);
      const reduced = p50Drop >= BAR.p50DropCodes || stepDrop >= BAR.stepRatioDrop;
      if (state === 'day' && reduced) reduction = true;
      for (const id of Object.keys(A.perClass)) {
        const x = A.perClass[id],
          y = B.perClass[id];
        if (!x.texels) continue;
        if (
          y.p99 > x.p99 + BAR.transferP99Codes ||
          (y.stepRatio ?? 0) > (x.stepRatio ?? 0) + BAR.transferStepRatio
        ) {
          transfer = true;
          findings.push(
            `${state}/${id}: ${rung} WORSE (p99 ${x.p99}->${y.p99}, seam ${x.stepRatio}->${y.stepRatio})`,
          );
        }
      }
      for (const axis of ['RG_P99', 'BG_P99'])
        if (B.gate[axis] > A.gate[axis] * (1 + BAR.transferGateRel)) {
          transfer = true;
          findings.push(
            `${state}: gate ${axis} ${round(A.gate[axis])}->${round(B.gate[axis])} (worse)`,
          );
        }
      findings.push(
        `${state}/${wallsId ?? 'targets'}: p50 ${wa.p50}->${wb.p50} · p99 ${wa.p99}->${wb.p99} · seam ${wa.stepRatio}->${wb.stepRatio}${reduced ? ' REDUCED' : ' tie'}`,
      );
      if (images)
        writeImage(
          join(outDir, state, `gain-${rung}-vs-${control}.png`),
          c.png.width,
          c.png.height,
          (px) => {
            const { width, height, data } = c.png;
            for (let p = 0; p < width * height; p++) {
              const i = p * 4;
              let ea = 0,
                eb = 0;
              for (let ch = 0; ch < 3; ch++) {
                ea = Math.max(ea, Math.abs(A.dec.rgba[i + ch] - data[i + ch]));
                eb = Math.max(eb, Math.abs(B.dec.rgba[i + ch] - data[i + ch]));
              }
              const d = ea - eb,
                on = c.include(p);
              px[i] = d < 0 ? Math.min(255, -d * 24) : 0;
              px[i + 1] = d > 0 ? Math.min(255, d * 24) : 0;
              px[i + 2] = on ? 0 : 48;
              if (!on) {
                px[i] >>= 2;
                px[i + 1] >>= 2;
              }
              px[i + 3] = 255;
            }
          },
        );
    }
    const sums = report.sums[rung];
    const allGate = STATES.every(
      ({ state }) => report.states[state].rungs[rung]?.gate.withinFrozenLimit,
    );
    const controlOk = STATES.every(
      ({ state }) =>
        report.states[state].rungs[control]?.identicalToShipped ||
        report.states[state].rungs[control]?.decodeEqualsShipped,
    );
    const verdict = !controlOk
      ? 'INVALID: the c2 control does not reproduce the shipped bytes — the comparison has no baseline (see verify)'
      : !sums.withinHardCap
        ? `REJECT: ${rung} sum ${sums.bytes} B exceeds the hard cap ${HARD_CAP}`
        : reduction && !transfer && allGate
          ? sums.withinFrozenLimit
            ? `IMPROVEMENT within the frozen gate (${sums.bytes} B <= ${frozenLimit}) — promotion candidate for the close`
            : `IMPROVEMENT over the frozen byte reference (${sums.bytes} B > ${frozenLimit}, within the hard cap) — explicit quality-for-bytes promotion: close + owner decide`
          : reduction && transfer
            ? 'TRANSFER: the day walls reduction moves the defect elsewhere — not a repair; c2 stays'
            : reduction
              ? 'OVER GATE: day walls reduced but a frozen opponent value exceeds its limit — c2 stays unless the close re-stamps'
              : 'TIE: no reduction beyond the bar on the day walls class — c2 stays; the symptom routes to 120';
    verdicts[rung] = {
      verdict,
      reduction,
      transfer,
      allSixWithinFrozenLimit: allGate,
      controlReproducesShipped: controlOk,
      findings,
    };
    console.log(`${rung} vs ${control}: ${verdict}`);
    for (const f of findings) console.log(`${f}`);
  }
  report.verdict = verdicts;
  writeFileSync(join(outDir, 'rung.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(outDir, 'rung.md'), markdown(report));
  console.log(`receipts: ${join(outDir, 'rung.json')} · ${join(outDir, 'rung.md')}`);
}

// swap/restore: a transient substitution of the published lm files for the screen witness; never leaves the tree dirty.
function swap(a) {
  const outDir = resolve(a.out ?? join(ROOT, 'probes/sg-codec-rung')),
    rung = typeof a.rung === 'string' ? a.rung : 'c3';
  const report = json(join(outDir, 'rung.json'));
  const backup = join(outDir, 'backup');
  mkdirSync(backup, { recursive: true });
  for (const { state } of STATES) {
    const s = report.states[state],
      target = s.inputs.published,
      candidate = s.rungs[rung]?.file;
    must(
      target && existsSync(target),
      `${state}: no published lm file matched the shipped sha — nothing to swap`,
    );
    must(candidate && existsSync(candidate), `${state}: rung ${rung} not encoded in ${outDir}`);
    const current = sha256(readFileSync(target)),
      keep = join(backup, `${state}.ktx2`);
    if (current === s.inputs.shippedSha256) copyFileSync(target, keep);
    else
      must(
        existsSync(keep) && sha256(readFileSync(keep)) === s.inputs.shippedSha256,
        `${state}: ${target} is neither the shipped file nor backed up — refusing to overwrite`,
      );
    copyFileSync(candidate, target);
    console.log(
      `swap ${state}: ${relative(ROOT, target)} <- ${rung} ${s.rungs[rung].sha256.slice(0, 12)} · backup ${keep}`,
    );
  }
  console.log(
    'swapped — run the 117 bright witness now, then `restore`. Its identity line will read ktx2=manifest false: that is the trial under test, not a fault.',
  );
}
function restore(a) {
  const outDir = resolve(a.out ?? join(ROOT, 'probes/sg-codec-rung'));
  const report = json(join(outDir, 'rung.json'));
  for (const { state } of STATES) {
    const s = report.states[state],
      target = s.inputs.published,
      keep = join(outDir, 'backup', `${state}.ktx2`);
    must(target && existsSync(keep), `${state}: nothing to restore`);
    copyFileSync(keep, target);
    must(
      sha256(readFileSync(target)) === s.inputs.shippedSha256,
      `${state}: restore mismatch at ${target}`,
    );
    console.log(
      `restore ${state}: ${relative(ROOT, target)} == shipped ${s.inputs.shippedSha256.slice(0, 12)}`,
    );
  }
}
// witness-diff: every numeric crop/ktx2/grid field that moved between two witness.json receipts (schema-agnostic).
async function witnessDiff(a) {
  must(
    typeof a.a === 'string' && typeof a.b === 'string',
    'witness-diff needs --a <witness.json> --b <witness.json>',
  );
  const A = json(resolve(a.a)),
    B = json(resolve(a.b));
  const flat = (node, path, out) => {
    if (node && typeof node === 'object')
      for (const [k, v] of Object.entries(node)) flat(v, path ? `${path}.${k}` : k, out);
    else if (Number.isFinite(node)) out.set(path, node);
    return out;
  };
  const fa = flat(A, '', new Map()),
    fb = flat(B, '', new Map());
  const lines = [];
  for (const [k, va] of fa) {
    const vb = fb.get(k);
    if (vb !== undefined && vb !== va && /crop|ktx2|grid|step|p50|p99|ratio|flat/i.test(k))
      lines.push(`${k}: ${round(va)} -> ${round(vb)} (${vb - va > 0 ? '+' : ''}${round(vb - va)})`);
  }
  const text = lines.length
    ? lines.join('\n')
    : 'no numeric crop/ktx2 field differs between the two witness receipts';
  console.log(text);
  const outDir = (() => {
    // appended blind to the header's imports and arg parsing: this tail re-reads argv itself
    const argv = process.argv.slice(2),
      flag = argv.indexOf('--out'),
      assigned = argv.find((arg) => arg.startsWith('--out='));
    if (flag >= 0 && argv[flag + 1]) return argv[flag + 1];
    if (assigned) return assigned.slice('--out='.length);
    const positional = argv.filter(
      (arg, i) =>
        !arg.startsWith('--') && !(argv[i - 1]?.startsWith('--') && !argv[i - 1].includes('=')),
    );
    return positional[2] ?? null;
  })();
  {
    const { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } = await import(
      'node:fs'
    );
    const { basename, dirname, join, resolve } = await import('node:path');
    const { createHash } = await import('node:crypto');
    const offendingRe = new RegExp(
      (process.argv.find((arg) => arg.startsWith('--offending=')) ?? '--offending=wall').slice(
        '--offending='.length,
      ),
      'i',
    );
    const located = process.argv
      .slice(2)
      .filter((arg) => !arg.startsWith('--'))
      .map((arg) =>
        existsSync(arg) && statSync(arg).isDirectory() ? join(arg, 'witness.json') : arg,
      )
      .filter((arg) => arg.endsWith('.json') && existsSync(arg));
    const [oldPath, newPath] = located;
    const target =
      outDir ??
      (newPath ? join(dirname(resolve(newPath)), 'codec-pair') : 'probes/sg-codec-rung/wall-pair');
    const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
    const runOf = (path) =>
      (resolve(path).match(/(dim192|bright|dim)(?=[/]|$)/i) ?? [
        null,
        basename(dirname(resolve(path))),
      ])[1];
    const leaves = (node, path = '', out = []) => {
      if (typeof node === 'number' && Number.isFinite(node)) out.push([path, node]);
      else if (Array.isArray(node))
        node.forEach((v, i) => {
          leaves(v, `${path}[${i}]`, out);
        });
      else if (node && typeof node === 'object')
        for (const [k, v] of Object.entries(node)) leaves(v, path ? `${path}.${k}` : k, out);
      return out;
    };
    const cropsOf = (receipt) => {
      if (Array.isArray(receipt?.crops)) return receipt.crops;
      const found = [];
      const scan = (node) => {
        if (Array.isArray(node)) {
          if (
            node.length &&
            node.every((v) => v && typeof v === 'object' && !Array.isArray(v)) &&
            /ktx2/i.test(JSON.stringify(node))
          )
            found.push(node);
          node.forEach(scan);
        } else if (node && typeof node === 'object') Object.values(node).forEach(scan);
      };
      scan(receipt);
      return found[0] ?? [];
    };
    const lastSeg = (p) =>
      p
        .split('.')
        .pop()
        .replace(/[\d+]$/, '');
    const endsIn = (re) => (p) => re.test(lastSeg(p));
    const isFloor = (p) => /floor|ktx2a|ktx2b|noise/i.test(p);
    const isCodec = (p) =>
      /ktx2.*png|png.*ktx2|codec|residual/i.test(p) && !isFloor(p) && !/exr/i.test(p);
    const isGrid = (p) => /grid|step/i.test(p);
    const notGrid = (p) => !isGrid(p);
    const worst = (ls, ...tests) => {
      const hits = ls.filter(([p]) => tests.every((t) => t(p))).map(([, v]) => v);
      return hits.length ? Math.max(...hits) : null;
    };
    const objectOf = (crop) =>
      ['object', 'material', 'label', 'class', 'name', 'id']
        .map((k) => crop?.[k])
        .find((v) => typeof v === 'string') ??
      (JSON.stringify(crop).match(
        /(wall|column|ornament|balcony|throne|capital|chandelier|eagle|window)-[a-z]+/i,
      ) ?? ['?'])[0];
    const geometry = (ls) =>
      ls
        .filter(([p]) => /^(x|y|w|h)$/.test(lastSeg(p)))
        .map(([p, v]) => `${p}=${v}`)
        .join(' ');
    const read = (path) => ({
      path,
      run: runOf(path),
      sha256: sha(path),
      crops: cropsOf(JSON.parse(readFileSync(path, 'utf8'))),
    });
    const pair = oldPath && newPath ? [read(oldPath), read(newPath)] : null;
    const perCrop = [],
      problems = [];
    if (!pair) problems.push(`receipts not located from argv: ${process.argv.slice(2).join(' ')}`);
    else {
      const [control, trial] = pair;
      if (control.crops.length !== trial.crops.length)
        problems.push(
          `crop count differs: ${control.crops.length} (control) vs ${trial.crops.length} (trial)`,
        );
      for (let i = 0; i < Math.min(control.crops.length, trial.crops.length); i++) {
        const la = leaves(control.crops[i]),
          lb = leaves(trial.crops[i]);
        if (geometry(la) !== geometry(lb))
          problems.push(`crop ${i}: geometry differs — ${geometry(la)} vs ${geometry(lb)}`);
        const stat = (ls, re, grid) => worst(ls, isCodec, grid ? isGrid : notGrid, endsIn(re));
        const both = (re, grid) => ({ old: stat(la, re, grid), new: stat(lb, re, grid) });
        const delta = (pairing) =>
          pairing.old === null || pairing.new === null ? null : pairing.new - pairing.old;
        const row = {
          crop: i,
          object: objectOf(control.crops[i]),
          offending: offendingRe.test(JSON.stringify(control.crops[i])),
          floorP99: Math.max(
            worst(la, isFloor, endsIn(/^p99$/i)) ?? 0,
            worst(lb, isFloor, endsIn(/^p99$/i)) ?? 0,
          ),
          codec: {
            p50: both(/^p50$/i, false),
            p99: both(/^p99$/i, false),
            max: both(/^max$/i, false),
          },
          grid: {
            true: both(/^true/i, true),
            control: both(/^(control|shift)/i, true),
            ratio: both(/^ratio/i, true),
          },
        };
        row.margin = Math.max(1, row.floorP99);
        row.delta = {
          p50: delta(row.codec.p50),
          p99: delta(row.codec.p99),
          max: delta(row.codec.max),
          gridTrue: delta(row.grid.true),
          gridRatio: delta(row.grid.ratio),
        };
        row.readable = row.delta.p50 !== null && row.delta.p99 !== null;
        row.reduced = row.readable ? row.delta.p50 <= -row.margin && row.delta.p99 <= 0 : null;
        row.worsened = row.readable
          ? row.delta.p50 >= row.margin ||
            row.delta.p99 >= row.margin ||
            (row.delta.gridRatio ?? 0) > 0.05
          : null;
        row.tie = row.readable
          ? Math.abs(row.delta.p50) < row.margin && Math.abs(row.delta.p99) < row.margin
          : null;
        row.stepsDown =
          row.delta.gridTrue === null
            ? null
            : row.delta.gridTrue < 0 && (row.delta.gridRatio ?? 0) <= 0;
        row.repairOnCrop = row.reduced === true && row.stepsDown === true;
        if (!row.readable)
          problems.push(
            `crop ${i}: no codec residual p50/p99 found; numeric paths: ${la.map(([p]) => p).join(', ')}`,
          );
        perCrop.push(row);
      }
    }
    const offending = perCrop.filter((r) => r.offending),
      transfer = perCrop.filter((r) => r.worsened === true).map((r) => r.crop),
      unreadable = perCrop.filter((r) => !r.readable).map((r) => r.crop),
      floorZero = perCrop.length > 0 && perCrop.every((r) => r.floorP99 === 0);
    const label = !perCrop.length
      ? 'unreadable'
      : !offending.length
        ? transfer.length
          ? 'transfer'
          : 'watch-only'
        : offending.every((r) => r.repairOnCrop) && !transfer.length
          ? 'repair-candidate'
          : offending.every((r) => r.tie === true)
            ? 'tie'
            : transfer.length
              ? 'transfer'
              : offending.some((r) => r.reduced === true)
                ? 'reduction-same-visible-steps'
                : 'no-reduction';
    const fmt = (v) =>
      v === null || v === undefined
        ? '—'
        : typeof v === 'number'
          ? Number.isInteger(v)
            ? String(v)
            : v.toFixed(3)
          : String(v);
    const arrow = (pairing) => `${fmt(pairing.old)}→${fmt(pairing.new)}`;
    const table = [
      '| crop | object | offending | floor p99 | codec p50 | codec p99 | codec max | grid true | grid ratio | reduced | steps down | worsened | tie |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
      ...perCrop.map(
        (r) =>
          `| ${r.crop} | ${r.object} | ${r.offending ? 'yes' : 'no'} | ${fmt(r.floorP99)} | ${arrow(r.codec.p50)} | ${arrow(r.codec.p99)} | ${arrow(r.codec.max)} | ${arrow(r.grid.true)} | ${arrow(r.grid.ratio)} | ${fmt(r.reduced)} | ${fmt(r.stepsDown)} | ${fmt(r.worsened)} | ${fmt(r.tie)} |`,
      ),
    ];
    const rule =
      'margin = max(1 code, floor p99 of either receipt); reduced = codec |ktx2-png| p50 falls by >= margin and p99 does not rise; steps down = the true-grid step falls and its ratio does not rise; worsened = p50 or p99 rises by >= margin or the grid ratio rises by > 0.05; tie = |dp50| and |dp99| both < margin. repair-candidate = every offending crop reduced with steps down and no crop worsened. A tie, a smaller file alone or a lower P99 with the same visible steps is not a repair; the promotion decision stays with the close and the owner.';
    const md = [
      `# codec-rung wall pair — ${pair ? `${pair[0].run} (control c2) vs ${pair[1].run} (trial c3)` : 'receipts not located'}`,
      pair ? `control ${pair[0].path} sha256 ${pair[0].sha256}` : '',
      pair ? `trial ${pair[1].path} sha256 ${pair[1].sha256}` : '',
      `rule: ${rule}`,
      `verdict: ${label}${transfer.length ? ` · worsened crops ${transfer.join(', ')}` : ''}${unreadable.length ? ` · unreadable crops ${unreadable.join(', ')}` : ''}`,
      `reproducibility: ${floorZero ? 'floor p99 = 0 in both receipts — the decode/render path is bit-stable; pair a repeat of the trial witness against itself and expect tie with zero deltas' : 'floor p99 > 0 — any delta under the margin is capture variation, not a codec effect'}`,
      '',
      ...table,
      '',
      '## field diff',
      '',
      '',
      text,
      '',
      problems.length ? `\n## problems\n${problems.map((p) => `- ${p}`).join('\n')}` : '',
    ].join('\n');
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'wall-pair.md'), md);
    writeFileSync(
      join(target, 'wall-pair.json'),
      `${JSON.stringify(
        {
          schema: 1,
          order: 'first receipt = control (c2), second = trial (c3)',
          pair: pair ? pair.map(({ path, run, sha256 }) => ({ path, run, sha256 })) : null,
          rule,
          verdict: { label, transfer, unreadable, floorZero },
          perCrop,
          problems,
          fieldDiff: lines,
        },
        null,
        2,
      )}\n`,
    );
    console.log(md);
    console.log(`wall-pair: rule ${typeof rule === 'string' ? rule : JSON.stringify(rule)}`);
    console.log(
      `wall-pair: ${label}${transfer ? ' · TRANSFER (the defect moved to the bright wall or another crop/state)' : ''}${floorZero ? '' : ' · floor NOT zero (the pair is not bit-stable — compare with caution)'}${unreadable ? ' · UNREADABLE' : ''} · crops ${(perCrop ?? []).length} · problems ${(problems ?? []).length}`,
    );
    console.log(
      `wall-pair: receipts ${join(target, 'wall-pair.md')} · ${join(target, 'wall-pair.json')}`,
    );
    // Exit status reports the PAIRING, never the verdict: a tie or a loss is evidence and exits 0 with
    // both receipts kept; 1 = the two receipts are not like-for-like (the problems listed above);
    // 2 = a receipt was unreadable (pair: null in the json). The promotion decision is the close's, not this script's.
    process.exitCode = unreadable ? 2 : (problems ?? []).length > 0 ? 1 : 0;
    // end of the wall-pair script — a top-level synchronous body; if the earlier splice wrapped it in a main(), close that wrapper here.
  }
}

// The command dispatch (an integration completion, recorded in the worker report): the tool
// artifact was cut before any dispatch existed, leaving parseArgs and the four functions
// unreachable; the run artifact invokes all four. Pattern: lm-probe.mjs's own main()/guard.
async function main() {
  const a = parseArgs(process.argv.slice(2));
  const command = a._[0];
  must(
    command === 'trial' ||
      command === 'swap' ||
      command === 'restore' ||
      command === 'witness-diff',
    `unknown command ${command ?? '(none)'} — usage: lm-codec-rung.mjs trial [--rungs 2,3] [--toktx <exe>] | swap --rung c3 | restore | witness-diff --a <witness.json> --b <witness.json>`,
  );
  if (command === 'trial') return trial(a);
  if (command === 'swap') return swap(a);
  if (command === 'restore') return restore(a);
  return witnessDiff(a);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.stack ?? error);
    process.exitCode = 1;
  });
