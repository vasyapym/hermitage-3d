/*
 * tools/bake.mjs тАФ round 17a bake driver (pure node; the bake side of round 17).
 *
 * Implements docs/design-staircase.md
 *   ┬з3.2  `pnpm asset:bake <room> <state>`: one Blender process per state (tools/bpy/bake.py),
 *         bake log at tools/bake-logs/<room>.md with time / samples / res / Blender version;
 *         a bake over ~45 min/state goes on the borrowed-hardware menu and never blocks.
 *   ┬з3.3  committed layout: public/assets/<room>/lm/{day,dusk,night}.ktx2 + probe/dusk.ktx2,
 *         content-hashed into the room manifest like every other artifact.
 *   ┬з4    bakes carry absolute brightness; manifest lightmaps.intensity = the room white point.
 *   ┬з5 / ADR-0013 (amended): the dusk probe is a single equirect 512x256 ktx2.
 *
 * State law: states run in the fixed order day, dusk, nightChandeliers; file names day, dusk,
 * night. Determinism law: a fresh stage dir per state, toktx --threads 1, linear OETF, CPU
 * Cycles inside bake.py; `--verify` bakes the room twice and asserts sha256 equality of every
 * ktx2. Fence: never writes public/basis; the ROOM descriptor (tools/gltf/<room>.mjs) is read,
 * never edited; never import this from tests (Blender is absent in CI).
 */
if (process.argv.length === 3 && process.argv[2] === '--bake-sg-chart') {
  await import('./st-george/chart-switch.mjs');
  process.exit(0);
}

import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path, { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ASSETS_DIR,
  BLENDER,
  ChainError,
  ensureDir,
  KTX2_MAGIC,
  ROOT,
  readToolchain,
  requirePinned,
  requireTool,
  run,
  STAGE_ROOT,
  sha256,
  writeManifest,
} from './common.mjs';
// The compose table (the review's fix 3): a composed room's publication belongs to the
// re-encode тАФ the bake stops at the stage (the gate in main()).
import { composeRecipeFor } from './lm-recipes.mjs';

const ROOMS = ['rastrelli-gallery', 'jordan', 'military-gallery', 'st-george'];
const STATES = ['day', 'dusk', 'nightChandeliers'];
const STATE_FILE = { day: 'day', dusk: 'dusk', nightChandeliers: 'night' };
const STATE_ALIASES = { night: 'nightChandeliers' };
const BAKE_SCRIPT = path.join(ROOT, 'tools', 'bpy', 'bake.py');
const LOG_DIR = path.join(ROOT, 'tools', 'bake-logs');
const LAYOUT_JSON = path.join(ROOT, 'tools', 'gallery', 'layout.json');
const SUMMARY_PREFIX = 'ZIMNY_SUMMARY ';
const SLOW_BAKE_SECONDS = 45 * 60;
const PUBLISH_PREFIXES = ['lm/', 'probe/'];

import { existsSync as sgExists } from 'node:fs';
import { sgLmRows as sgDelivered } from './common.mjs';
import { hasChart as sgChart, live as sgDir } from './st-george/chart-lock.mjs';

if (process.argv[2] === '--stage-sg-chart') {
  if (process.argv.length !== 3) throw new ChainError('one complete SG chart only');
  await (await import('./st-george/chart-admission.mjs')).admit('--stage');
  process.exit(process.exitCode ?? 0);
}

// Same ETC1S economics as the committed albedo path, but the data is linear irradiance:
// the OETF is assigned linear so KTX2Loader hands three.js NoColorSpace data.
const TOKTX_LINEAR_FLAGS = [
  '--t2',
  '--encode',
  'etc1s',
  '--clevel',
  '1',
  '--qlevel',
  '128',
  '--threads',
  '1',
  '--assign_oetf',
  'linear',
  '--assign_primaries',
  'bt709',
];
// ORCHESTRATOR-ADJUDICATE: a mip chain bleeds across the 2 px lm cell pads below mip 1.
const TOKTX_GENMIPMAP = false;
const BLENDER_INSTALL =
  'install Blender 4.2 LTS (brew install --cask blender@lts) or point ZIMNY_BLENDER at it';
const TOKTX_INSTALL = 'install KTX-Software 4.4.2 (brew install ktx) so `toktx` is on PATH';

function usage(message) {
  console.error(`bake: ${message}`);
  console.error(
    'usage: node tools/bake.mjs <rastrelli-gallery|jordan|military-gallery|st-george> <day|dusk|night|all> [--verify]',
  );
  process.exit(2);
}

function parseArgs(argv) {
  const flags = argv.filter((arg) => arg.startsWith('--'));
  const positional = argv.filter((arg) => !arg.startsWith('--'));
  for (const flag of flags) {
    if (flag !== '--verify') usage(`unknown flag ${flag}`);
  }
  const [room, stateArg] = positional;
  if (!room || !stateArg || positional.length > 2) usage('expected <room> <state|all>');
  if (!ROOMS.includes(room)) usage(`unknown room ${room}`);
  const state = STATE_ALIASES[stateArg] ?? stateArg;
  if (stateArg !== 'all' && !STATES.includes(state)) usage(`unknown state ${stateArg}`);
  const states = stateArg === 'all' ? STATES : [state];
  return { room, states, verifyMode: flags.includes('--verify') };
}

function stageDir(room, state, suffix) {
  // Never the bpy stage dir: bake-<file-state>[suffix] under the shared stage root.
  return path.join(STAGE_ROOT, room, `bake-${STATE_FILE[state]}${suffix}`);
}

function runBlenderBake(room, state, stage, lmTransfer) {
  rmSync(stage, { recursive: true, force: true });
  ensureDir(stage);
  const args = [
    '-b',
    '--factory-startup',
    '-noaudio',
    '--python-exit-code',
    '1',
    '-P',
    BAKE_SCRIPT,
    '--',
    '--room',
    room,
    '--state',
    state,
    '--out',
    stage,
    // The LM_OETF law rides to the plate writer (bake.py's encode_ldr): the sRGB rooms'
    // LDR plates are sRGB-encoded in float before the 8-bit round. Explicit on every run.
    '--transfer',
    lmTransfer,
  ];
  const started = performance.now();
  const stdout = run(BLENDER, args, { capture: true });
  const seconds = Math.round((performance.now() - started) / 100) / 10;
  const line = stdout.split('\n').find((text) => text.startsWith(SUMMARY_PREFIX));
  if (!line) {
    throw new ChainError(`bake.py printed no ${SUMMARY_PREFIX.trim()} line for ${room}/${state}`);
  }
  console.log(line.trim());
  // bake.py reads no clock; the wall time is measured here around the subprocess.
  const summary = { ...JSON.parse(line.slice(SUMMARY_PREFIX.length)), seconds };
  // R4: bake.py --preview is a layout check only тАФ its plates never reach the log or the room.
  if (summary.preview) {
    throw new ChainError(
      'bake.py ran in preview mode тАФ previews are never recorded or published',
    );
  }
  writeFileSync(path.join(stage, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  return { summary, command: `node tools/bake.mjs ${room} ${state}` };
}

const SG_ROOM = 'st-george';
const LIGHTMAP_TOKTX_BASE = [
  '--t2',
  '--encode',
  'etc1s',
  '--no_endpoint_rdo',
  '--no_selector_rdo',
  '--threads',
  '1',
];
// M2's ladder, in the spec's order: the landed tuple (q255/c2) first; the c3
// promotion is MEASURED (landed only if strictly better); then c1 and the
// qlevel descent at c2. Both RDO-off flags + the transfer flags ride every tuple.
// NO --genmipmap: the ORCHESTRATOR-ADJUDICATE (TOKTX_GENMIPMAP = false, "mips bleed
// across the 2 px lm pads") stands and the probe's preflight requires mips:1.
const SG_LM_LADDER = [
  { label: 'q255/c2', qlevel: 255, clevel: 2 },
  { label: 'q255/c3', qlevel: 255, clevel: 3, promotion: true },
  { label: 'q255/c1', qlevel: 255, clevel: 1 },
  { label: 'q240/c2', qlevel: 240, clevel: 2 },
  { label: 'q224/c2', qlevel: 224, clevel: 2 },
  { label: 'q208/c2', qlevel: 208, clevel: 2 },
  { label: 'q192/c2', qlevel: 192, clevel: 2 },
  { label: 'q160/c2', qlevel: 160, clevel: 2 },
  { label: 'q128/c2', qlevel: 128, clevel: 2 },
];
// 111-lm-fix S3/M2 (2026-12-09): st-george's three LM states ride their own quality
// flags at the shared dispatch, and their byte sum is laddered against the 480,000 B
// cap ONCE after all three states bake (the driver invokes bake.py per state, so the
// collector accumulates across the loop and finishSgLm runs after it). The transfer
// behavior is UNCHANGED: the assign flags follow lmTransfer exactly as the shared
// path assigns them (no tag flip; st-george stays linear per LM_ENCODE's absence).
function finishSgLm(sgLmFiles, lmTransfer, artifacts) {
  const manifestPath = path.join(sgDir, 'manifest.json');
  if (sgExists(manifestPath) && sgChart(JSON.parse(readFileSync(manifestPath, 'utf8')).lightmaps))
    throw new ChainError('required SG chart: legacy LM publication forbidden');
  const retained = sgExists(manifestPath)
    ? sgDelivered(sgDir).filter((f) => f.kind === 'plate')
    : [];
  const SG_LM_CAP = 480_000 - retained.reduce((n, f) => n + f.bytes, 0);
  if (sgLmFiles.length !== 3) {
    throw new ChainError(
      `st-george: expected the three LM states (day/dusk/night), got ${sgLmFiles.length} lm PNG row(s)`,
    );
  }
  const assign =
    lmTransfer === 'srgb'
      ? ['--assign_oetf', 'srgb', '--assign_primaries', 'bt709']
      : ['--assign_oetf', 'linear', '--assign_primaries', 'bt709'];
  const encodeGroup = (tuple) => {
    const group = [];
    for (const file of sgLmFiles) {
      const rel = file.rel.replace(/\.png$/, '.ktx2');
      const input = path.join(file.stage, file.rel);
      const output = path.join(file.stage, rel);
      ensureDir(path.dirname(output));
      run('toktx', [
        ...LIGHTMAP_TOKTX_BASE,
        '--qlevel',
        String(tuple.qlevel),
        '--clevel',
        String(tuple.clevel),
        ...assign,
        output,
        input,
      ]);
      const bytes = readFileSync(output);
      if (!bytes.subarray(0, Buffer.from(KTX2_MAGIC).length).equals(Buffer.from(KTX2_MAGIC))) {
        throw new ChainError(`${rel} is not a KTX2 container`);
      }
      group.push({ rel, abs: output, bytes: bytes.length, sha256: sha256(bytes) });
    }
    return group;
  };
  let landed = null;
  let landedSum = 0;
  let previousSum = Infinity;
  const tried = [];
  for (const tuple of SG_LM_LADDER) {
    if (tuple.promotion && landed === null) continue; // promotion only after c2 landed
    const group = encodeGroup(tuple);
    const sum = group.reduce((acc, a) => acc + a.bytes, 0);
    tried.push(`${tuple.label}=${sum} B`);
    const fits = sum <= SG_LM_CAP;
    const better = sum < previousSum;
    if (tuple.promotion) {
      // measured promotion: land c3 only when it fits AND strictly improves.
      if (fits && better) {
        landed = group;
        landedSum = sum;
        console.log(`lm ladder: PROMOTED ${tuple.label} (${sum} B, was ${previousSum} B)`);
      } else {
        console.log(
          `lm ladder: ${tuple.label} ${fits ? `${sum} B (not better than ${previousSum} B)` : `${sum} B > ${SG_LM_CAP}`} — c2 stays`,
        );
        // re-encode the landed tuple so the stage holds its artifacts
        landed = encodeGroup(SG_LM_LADDER[0]);
        landedSum = landed.reduce((acc, a) => acc + a.bytes, 0);
      }
      break; // the promotion decision closes the ladder
    }
    if (fits) {
      landed = group;
      landedSum = sum;
      console.log(`lm ladder: LANDED ${tuple.label} (${sum} B <= ${SG_LM_CAP})`);
      break;
    }
    previousSum = sum;
    console.log(`lm ladder: ${tuple.label} ${sum} B > ${SG_LM_CAP} — stepping down the ladder`);
  }
  if (landed === null) {
    throw new ChainError(
      `st-george: no tested encode tuple fits ${SG_LM_CAP} B — tried: ${tried.join(', ')}`,
    );
  }
  console.log(
    `lm ladder: st-george LM landed at ${landed.length} file(s), ${landedSum} B <= ${SG_LM_CAP}; tuples tried: ${tried.join('; ')}`,
  );
  artifacts.push(...landed);
}

function encodeOutputs(summary, stage, percentileMode, lmTransfer, room, sgLmFiles) {
  const flags = TOKTX_GENMIPMAP ? [...TOKTX_LINEAR_FLAGS, '--genmipmap'] : TOKTX_LINEAR_FLAGS;
  // The LM_OETF law's second reader (mg-block-turn): an sRGB room's lm rows carry the sRGB
  // OETF ASSIGNMENT (the plate is already sRGB-encoded in float by bake.py's encode_ldr тАФ
  // assigned, never converted); the probe rows stay LINEAR always тАФ the dusk probe's bytes
  // and DFD are invariants (the round's untouched-artifact law).
  const lmFlags = (() => {
    if (lmTransfer !== 'srgb') return flags;
    const at = flags.indexOf('--assign_oetf');
    return [...flags.slice(0, at + 1), 'srgb', ...flags.slice(at + 2)];
  })();
  const magic = Buffer.from(KTX2_MAGIC);
  const artifacts = [];
  // S4: the probe's subcap ladder (8,000 B; the quality steps 80 -> 72 -> 64 -> 60; the
  // edge fallback 256 -> 224 is a manual follow-up at the floor). The lm charts keep the
  // committed flags тАФ the ladder is probe-only.
  const PROBE_LADDER = [80, 72, 64, 60];
  const PROBE_CAP = 8000;
  for (const file of summary.files) {
    if (!file.rel.endsWith('.png')) continue;
    // D1: a percentile room's lm charts bake EXR ONLY тАФ their PNGs never exist, and a
    // probe PNG (the unchanged dusk-probe path) is the only bake-time ktx2 left.
    if (percentileMode && !file.rel.startsWith('probe/')) continue;
    if (room === SG_ROOM && file.rel.startsWith('lm/')) {
      sgLmFiles.push({ rel: file.rel, stage }); // the ladder owns these — finishSgLm runs after the states
      continue;
    }
    const rel = file.rel.replace(/\.png$/, '.ktx2');
    const input = path.join(stage, file.rel);
    const output = path.join(stage, rel);
    ensureDir(path.dirname(output));
    if (file.rel.startsWith('probe/')) {
      let landed = null;
      for (const q of PROBE_LADDER) {
        run('toktx', [
          ...flags.slice(0, flags.indexOf('--qlevel')),
          '--qlevel',
          String(q),
          ...flags.slice(flags.indexOf('--qlevel') + 2),
          output,
          input,
        ]);
        const bytes = readFileSync(output);
        if (bytes.length <= PROBE_CAP) {
          landed = { q, bytes: bytes.length };
          break;
        }
      }
      if (!landed) {
        throw new ChainError(
          `probe ${rel} stays above ${PROBE_CAP} B through the quality ladder ${PROBE_LADDER.join(' -> ')} тАФ the edge fallback (PROBE_RES 256 -> 224) is a manual follow-up`,
        );
      }
      console.log(
        `probe ladder: ${rel} landed at qlevel ${landed.q} (${landed.bytes} B <= ${PROBE_CAP})`,
      );
    } else {
      run('toktx', [...(file.rel.startsWith('lm/') ? lmFlags : flags), output, input]);
    }
    const bytes = readFileSync(output);
    if (!bytes.subarray(0, magic.length).equals(magic)) {
      throw new ChainError(`${rel} is not a KTX2 container`);
    }
    artifacts.push({ rel, abs: output, bytes: bytes.length, sha256: sha256(bytes) });
  }
  // A percentile room legally emits zero artifacts for the sun-only states (day /
  // nightChandeliers): the EXR + cells.json ARE the deliverables; reencode +
  // lm-percentile own the publication.
  if (artifacts.length === 0 && !percentileMode && sgLmFiles.length === 0) {
    throw new ChainError('bake.py emitted no PNG to encode');
  }
  return artifacts;
}

function publish(room, artifacts) {
  for (const artifact of artifacts) {
    if (!PUBLISH_PREFIXES.some((prefix) => artifact.rel.startsWith(prefix))) {
      throw new ChainError(
        `refusing to publish ${artifact.rel}: only lm/ and probe/ are bake outputs`,
      );
    }
    const target = path.join(ASSETS_DIR, room, artifact.rel);
    ensureDir(path.dirname(target));
    copyFileSync(artifact.abs, target);
    console.log(`wrote ${path.relative(ROOT, target)} (${artifact.bytes} B, ${artifact.sha256})`);
  }
}

async function loadRoom(room) {
  const file = path.join(ROOT, 'tools', 'gltf', `${room}.mjs`);
  const mod = await import(pathToFileURL(file).href);
  if (!mod.ROOM) throw new ChainError(`${path.relative(ROOT, file)} has no ROOM export`);
  // The module itself (NOT just ROOM): D1/D4 read mod.LM_ENCODE тАФ the encode contract
  // bake.mjs logs for percentile rooms (mode === 'percentile') and the per-state kappa.
  return mod;
}

function logPaths(room) {
  return { json: path.join(LOG_DIR, `${room}.json`), md: path.join(LOG_DIR, `${room}.md`) };
}

function readLog(room) {
  const { json } = logPaths(room);
  if (!existsSync(json)) return { room, states: {} };
  return JSON.parse(readFileSync(json, 'utf8'));
}

/** D1-e: the per-state encode placeholders a percentile room's log carries; lm-percentile
 * fills wRaw/w/gain/clipFraction/haloFraction/artifact after its own measurement. */
function plantEncode(mod, state, summary) {
  const encode = mod.LM_ENCODE;
  return {
    artifact: null,
    cellsSha256: summary.cellsSha256 ?? null,
    clipFraction: null,
    gain: null,
    haloFraction: null,
    kappa: encode.displayClip[state] ?? null,
    mode: encode.mode,
    percentile: encode.percentile,
    scope: encode.scope,
    transfer: encode.transfer,
    w: null,
    wRaw: null,
  };
}

function record(state, result, artifacts, blenderVersion, mod) {
  const { summary, command } = result;
  const row = {
    blender: blenderVersion,
    charts: summary.charts ?? null,
    clippedFraction: summary.clippedFraction,
    command,
    denoiser: summary.denoiser,
    duskFixtures: summary.duskFixtures ?? null,
    margin: summary.margin,
    peak: summary.peak,
    probe: summary.probe ?? null,
    res: summary.res,
    samples: summary.samples,
    seconds: summary.seconds,
    state,
    whitePoint: summary.whitePoint,
    artifacts: artifacts.map(({ rel, bytes, sha256: digest }) => ({ rel, bytes, sha256: digest })),
  };
  // Sibling byte-stability: the two new provenance keys land only when a bake EMITS them
  // (jordan's rig + the builder's cells.json; absent rows on the siblings' paths).
  if (summary.rig !== null && summary.rig !== undefined) row.rig = summary.rig;
  if (summary.cellsSha256) row.cellsSha256 = summary.cellsSha256;
  // The bands round: per-group representative picks; absent on every room whose bake
  // emits no multi-instance centroid groups (the sibling byte-stability law).
  if (summary.reps) row.reps = summary.reps;
  // RG-AUDIT batch B (the junction law): the S2A provenance rides only when the bake EMITS
  // it (rastrelli-gallery day/dusk); absent rows on every other room/state (byte-stability).
  if (summary.s2a) row.s2a = summary.s2a;
  if (mod.LM_ENCODE?.mode === 'percentile') {
    row.encode = plantEncode(mod, state, summary); // the D2 retired whitePoint row's +1
  }
  return row;
}

function minutes(seconds) {
  return (seconds / 60).toFixed(1);
}

function renderLog(room, log) {
  const lines = [
    `# Bake log тАФ ${room}`,
    '',
    'Rewritten by `node tools/bake.mjs <room> <state|all>` (design ┬з3.2). Wall seconds are',
    'measured by the driver around the Blender subprocess; everything else is deterministic.',
    'The committed ktx2 bytes + sha256 below are the byte-identity gate (`--verify`).',
    '',
    '| state | command | Blender | res | samples | denoiser | white point | peak | clipped | wall s |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const state of STATES) {
    const row = log.states[state];
    if (!row) continue;
    const kitChart = (row.charts ?? []).find((chart) => chart.name !== 'arch');
    lines.push(
      `| ${state} | \`${row.command}\` | ${row.blender} | ${row.res}` +
        `${kitChart ? `+${kitChart.res}` : ''} | ${row.samples} | ` +
        `${row.denoiser} | ${row.whitePoint} | ${row.peak} | ${row.clippedFraction} | ` +
        `${row.seconds.toFixed(1)} |`,
    );
  }
  lines.push(
    '',
    '## Artifacts',
    '',
    '| state | file | bytes | sha256 |',
    '| --- | --- | --- | --- |',
  );
  for (const state of STATES) {
    const row = log.states[state];
    if (!row) continue;
    for (const artifact of row.artifacts) {
      lines.push(`| ${state} | ${artifact.rel} | ${artifact.bytes} | ${artifact.sha256} |`);
    }
  }
  // D1-e: the encode section mirrors the per-state encode placeholders; a room without
  // them (the siblings) renders exactly the committed md bytes.
  const encodedStates = STATES.filter((state) => log.states[state]?.encode !== undefined);
  if (encodedStates.length > 0) {
    lines.push(
      '',
      '## Encode',
      '',
      '| state | mode | transfer | wRaw | w | gain | kappa | clipped | halo | artifact |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    );
    for (const state of encodedStates) {
      const row = log.states[state].encode;
      const artifact =
        row.artifact === null || row.artifact === undefined
          ? null
          : `${row.artifact.bytes} B ${row.artifact.sha256}`;
      lines.push(
        `| ${state} | ${row.mode} | ${row.transfer} | ${row.wRaw} | ${row.w} | ` +
          `${row.gain} | ${row.kappa} | ${row.clipFraction} | ${row.haloFraction} | ` +
          `${artifact} |`,
      );
    }
  }
  lines.push('', '## Borrowed-hardware menu', '');
  const slow = STATES.filter((state) => (log.states[state]?.seconds ?? 0) > SLOW_BAKE_SECONDS);
  if (slow.length === 0) {
    lines.push(`No state exceeded the ~${SLOW_BAKE_SECONDS / 60} min/state threshold here.`);
  }
  for (const state of slow) {
    const row = log.states[state];
    const rate = ((row.res * row.res * row.samples) / row.seconds / 1e6).toFixed(2);
    lines.push(
      `- ${state}: ${minutes(row.seconds)} min wall at ${rate} Msamples/s on this CPU; the full ` +
        `room (${STATES.length} states) projects to ~${minutes(row.seconds * STATES.length)} min ` +
        'at this rate тАФ borrowed hardware recommended (┬з3.2); this never blocks.',
    );
  }
  return `${lines.join('\n')}\n`;
}

function writeLog(room, log) {
  ensureDir(LOG_DIR);
  const { json, md } = logPaths(room);
  // THE MEMORY LAW (trap 8): the bake log carries the OTHER writers' keys (the reencode's
  // postEncode rows, the gate's deadCells memory) тАФ this rewrite owns ONLY the room and
  // the states blocks; every other key survives the round-trip untouched.
  const preserved = {};
  try {
    const previous = JSON.parse(readFileSync(json, 'utf8'));
    for (const [key, value] of Object.entries(previous)) {
      if (key !== 'room' && key !== 'states') preserved[key] = value;
    }
  } catch {
    // no previous log (the first bake) тАФ nothing to preserve
  }
  const ordered = { room, states: {}, ...preserved };
  for (const state of STATES) {
    if (log.states[state]) ordered.states[state] = log.states[state];
  }
  writeFileSync(json, `${JSON.stringify(ordered, null, 2)}\n`);
  writeFileSync(md, renderLog(room, ordered));
  console.log(`wrote ${path.relative(ROOT, md)}`);
}

/** The kit chart's committed resolution тАФ tools/gallery/layout.json's lightmap.sizePx (the
 * one home the kit res already has; never duplicated into the manifest row, D-7). */
function kitRes() {
  if (!existsSync(LAYOUT_JSON)) return null;
  return JSON.parse(readFileSync(LAYOUT_JSON, 'utf8')).lightmap.sizePx;
}

function chartOf(row, name) {
  const charts = row.charts ?? [];
  return charts.find((chart) => chart.name === name) ?? null;
}

function lightmapsRow(descriptor, log, kit) {
  const committed = descriptor.lightmaps;
  // The committed row may exist as an EMPTY placeholder ({states: [], res, intensity null}) тАФ
  // only a row that actually names states counts as filled (orchestrator adjudication).
  if (committed && Array.isArray(committed.states) && committed.states.length > 0) {
    // R4 (D-14): the filled row must agree with the bake records on the chart resolutions
    // and тАФ when the descriptor carries a true per-state table (the values differ, 1812's
    // r17c shape) тАФ on the white points. The siblings' scalar-era rows keep the committed
    // behaviour: their encode scalar was superseded by the re-encode law, never by a re-bake.
    for (const state of STATES) {
      const rec = log.states[state];
      if (!rec) {
        throw new ChainError(
          `lightmaps row names ${state} but no bake record exists тАФ bake it first`,
        );
      }
      const arch = chartOf(rec, 'arch') ?? { res: rec.res };
      if (arch.res !== committed.res) {
        throw new ChainError(
          `bake record ${state}: arch res ${arch.res} !== the descriptor's ${committed.res}`,
        );
      }
      const kitRec = chartOf(rec, 'kit');
      if (kitRec !== null && kitRec.res !== kit) {
        throw new ChainError(
          `bake record ${state}: kit res ${kitRec.res} !== layout.json's ${kit}`,
        );
      }
      const values = Object.values(committed.intensity ?? {});
      const isPerStateTable = values.length > 0 && !values.every((v) => v === values[0]);
      // D1/D2: a 'percentile' bake record carries the SENTINEL, not a white point тАФ the
      // per-state dict's numbers are owned by the manifest + lm-percentile now, so the
      // equality gate against the bake-time white point applies to scalar bake rooms only.
      const isPercentileRecord = rec.whitePoint === 'percentile';
      if (isPerStateTable && !isPercentileRecord && committed.intensity[state] !== rec.whitePoint) {
        throw new ChainError(
          `bake record ${state}: white point ${rec.whitePoint} !== the descriptor's ` +
            `${committed.intensity[state]}`,
        );
      }
    }
    return { row: committed, proposed: false };
  }
  // All-or-nothing law: the manifest may name a state only when its ktx2 is on disk (the
  // artifact fence asserts manifest.files == the walked directory, and the runtime fetches
  // EVERY manifest row). A partial bake set therefore publishes nothing and rebuilds nothing.
  const records = STATES.map((state) => log.states[state]);
  if (records.some((r) => !r)) {
    throw new ChainError(
      'lightmaps row needs every state baked тАФ bake the remaining states first ' +
        `(have: ${
          records
            .filter(Boolean)
            .map((r) => r.state)
            .join(', ') || 'none'
        })`,
    );
  }
  const [first] = records;
  const archRes = (chartOf(first, 'arch') ?? { res: first.res }).res;
  const firstKit = chartOf(first, 'kit');
  for (const entry of records) {
    const arch = chartOf(entry, 'arch') ?? { res: entry.res };
    const kitRec = chartOf(entry, 'kit');
    if (arch.res !== archRes) {
      throw new ChainError('bake records disagree on the arch res; re-bake the room');
    }
    if ((kitRec?.res ?? null) !== (firstKit?.res ?? null)) {
      throw new ChainError('bake records disagree on the kit res; re-bake the room');
    }
  }
  return {
    row: {
      states: STATES,
      res: archRes,
      intensity: Object.fromEntries(records.map((r) => [r.state, r.whitePoint])),
    },
    proposed: true,
  };
}

function verify(room, states, percentileMode, lmTransfer) {
  const passes = [];
  for (const suffix of ['-verify-a', '-verify-b']) {
    const artifacts = [];
    const sgLmVerify = [];
    for (const state of states) {
      const stage = stageDir(room, state, suffix);
      const { summary } = runBlenderBake(room, state, stage, lmTransfer);
      artifacts.push(
        ...encodeOutputs(summary, stage, percentileMode, lmTransfer, room, sgLmVerify),
      );
    }
    if (room === SG_ROOM) artifacts.push(...finishSgLm(sgLmVerify, lmTransfer, []));
    passes.push(new Map(artifacts.map((artifact) => [artifact.rel, artifact.sha256])));
  }
  const [first, second] = passes;
  const rels = [...new Set([...first.keys(), ...second.keys()])].sort();
  let failed = false;
  for (const rel of rels) {
    const same = first.has(rel) && first.get(rel) === second.get(rel);
    failed = failed || !same;
    console.log(
      `${same ? 'PASS' : 'FAIL'} ${rel} ${first.get(rel) ?? '-'} ${second.get(rel) ?? '-'}`,
    );
  }
  console.log(failed ? 'VERIFY FAIL: bake is not byte-identical' : 'VERIFY PASS: byte-identical');
  if (failed) process.exit(1);
}

async function main() {
  const { room, states, verifyMode } = parseArgs(process.argv.slice(2));
  const tc = readToolchain();
  requireTool(BLENDER, ['--version'], requirePinned(tc, 'blender'), BLENDER_INSTALL);
  requireTool('toktx', ['--version'], requirePinned(tc, 'toktx'), TOKTX_INSTALL);
  const mod = await loadRoom(room);
  const descriptor = mod.ROOM;
  const percentileMode = mod.LM_ENCODE?.mode === 'percentile';
  // The LM_OETF law (mg-block-turn): the room's gltf module owns the transfer ('srgb' for
  // military-gallery; every sibling without the export stays 'linear'). One law, two
  // readers тАФ reencode.mjs (the shipped plates) and this driver (a re-bake reproduces them).
  const lmTransfer = mod.LM_ENCODE?.transfer === 'srgb' ? 'srgb' : 'linear';
  if (verifyMode) {
    verify(room, states, percentileMode, lmTransfer);
    return;
  }
  const blenderVersion = run(BLENDER, ['--version'], { capture: true }).split('\n')[0].trim();
  const log = readLog(room);
  const sgLmFiles = [];
  for (const state of states) {
    const stage = stageDir(room, state, '');
    const result = runBlenderBake(room, state, stage, lmTransfer);
    const artifacts = encodeOutputs(
      result.summary,
      stage,
      percentileMode,
      lmTransfer,
      room,
      sgLmFiles,
    );
    log.states[state] = record(state, result, artifacts, blenderVersion, mod);
    if (result.summary.seconds > SLOW_BAKE_SECONDS) {
      console.log(`bake: ${state} took ${minutes(result.summary.seconds)} min тАФ see the menu`);
    }
  }
  if (room === SG_ROOM) {
    // 111-lm-fix M2: the ladder runs ONCE after all three states' PNGs exist; the
    // landed ktx2s stay in the stage dirs — the publish walk picks them up below.
    finishSgLm(sgLmFiles, lmTransfer, []);
  }
  writeLog(room, log);
  // All-or-nothing law (lightmapsRow): publish + manifest rebuild only when EVERY state of
  // the room has a bake record тАФ a partial set would break the artifact fence (manifest must
  // equal the walked directory) and the runtime (it fetches every manifest row).
  const complete = STATES.every((state) => log.states[state] !== undefined);
  if (!complete) {
    console.log(
      `bake: not all states baked (${STATES.filter((s) => log.states[s]).join(', ') || 'none'} ` +
        `of ${STATES.join(', ')}) тАФ nothing published, manifest untouched`,
    );
    return;
  }
  // The composed-room law (the review's fix 3): a room whose published states are COMPOSED at
  // re-encode (tools/lm-recipes.mjs carries its recipes) must not publish unchecked bake-time
  // ktx2s over the checked compositions, and its manifest rows belong to the re-encode too тАФ
  // the bake's publication stops at the stage, loud.
  if (STATES.some((state) => composeRecipeFor(room, state) !== null)) {
    console.log(
      `bake: ${room} composes at re-encode тАФ the staged artifacts stay; publication rides ` +
        `\`node tools/reencode.mjs ${room} all\``,
    );
    return;
  }
  // Publish every state's CURRENT ktx2 from its stage dir: a state baked in an earlier run
  // keeps its stage output, so one run publishing only its own artifacts would leave the
  // other states' manifest rows pointing at nothing. The log rows carry the same sha256
  // values тАФ each was recorded from the very bake that left the stage file in place.
  const staged = [];
  for (const state of STATES) {
    const stage = stageDir(room, state, '');
    for (const prefix of PUBLISH_PREFIXES) {
      const dir = path.join(stage, prefix);
      if (!existsSync(dir)) continue;
      for (const name of readdirSync(dir).sort()) {
        if (!name.endsWith('.ktx2')) continue;
        const abs = path.join(dir, name);
        const bytes = readFileSync(abs);
        if (!bytes.subarray(0, Buffer.from(KTX2_MAGIC).length).equals(Buffer.from(KTX2_MAGIC))) {
          throw new ChainError(`${prefix}${name} is not a KTX2 container`);
        }
        staged.push({
          rel: `${prefix}${name}`,
          abs,
          bytes: bytes.length,
          sha256: sha256(bytes),
        });
      }
    }
  }
  // The agreement gate runs BEFORE publish (the sg-improve review's R2): an incremental rebake
  // against a moved descriptor must fail LOUD with public/ untouched тАФ publish-then-gate
  // left the tree mixed (the old states' stage ktx2s published, the manifest not rebuilt).
  const { row, proposed } = lightmapsRow(descriptor, log, kitRes());
  // The layout-identity law's manifest key AND the publish fence (the tear-tbdr review's fix 1): the
  // builder writes bake-layout.<state>.json at the STAGE ROOT (beside the bake-<state> dirs,
  // never inside them); common.mjs writeManifest rebuilds the manifest from the walked
  // directory, so the lm.layoutHash extra must ride every layout-law bake's write or the
  // contract key drops. The sidecar's hash is cross-checked against the export summary's lm
  // block; for a layout-law room a missing/malformed sidecar or a hash divergence fails the
  // bake BEFORE publish тАФ the public files and the manifest stay untouched.
  const stageRoot = join(STAGE_ROOT, room);
  const sidecarPath = join(stageRoot, `bake-layout.${STATES[0]}.json`);
  let layoutHash = null;
  try {
    layoutHash = JSON.parse(readFileSync(sidecarPath, 'utf8')).lm?.layoutHash ?? null;
  } catch {
    layoutHash = null;
  }
  if (layoutHash !== null) {
    const summaryPath = join(stageRoot, 'summary.json');
    let exportHash = null;
    try {
      exportHash = JSON.parse(readFileSync(summaryPath, 'utf8')).lm?.layoutHash ?? null;
    } catch {
      exportHash = null;
    }
    if (exportHash !== layoutHash) {
      throw new ChainError(
        `bake: the layout identity diverges: the stage sidecar ${layoutHash ?? 'absent'} vs ` +
          `the export summary ${exportHash ?? 'absent'} тАФ nothing published`,
        'run the export stage at this commit (node tools/asset.mjs bpy <room>)',
      );
    }
  }
  const lmExtra = layoutHash === null ? {} : { lm: { layoutHash } };
  publish(room, staged);
  writeManifest({ ...descriptor, lightmaps: row }, path.join(ASSETS_DIR, room), tc, lmExtra);
  if (proposed) {
    console.log(
      `bake: ROOM.lightmaps is empty in tools/gltf/${room}.mjs тАФ write this row there, then run ` +
        `\`pnpm asset:manifest ${room}\`: ${JSON.stringify(row)}`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof ChainError ? `bake: ${error.message}` : error);
  process.exit(1);
});
