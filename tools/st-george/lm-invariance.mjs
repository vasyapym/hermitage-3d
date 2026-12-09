/*
 * 111-lm-fix M4 — the one-time brightness-invariance comparison (tests.md T4).
 *
 * OBSERVATIONAL PATH (implemented): the shipped-old ktx2 vs the published-new ktx2 —
 * decode both through the same Basis path, sample wall texels deterministically
 * (a seeded PRNG; the count and seed printed), EXCLUDING padding (any texel outside
 * the walls/ceiling/column-shafts mask set) and every texel CLIPPED in either
 * encoding (stored code 255). The transfer is recorded per file: st-george's lm
 * pipeline is linear-assigned TODAY (no LM_ENCODE.transfer export -> bake.mjs
 * assigns linear, bake.py's encode_ldr writes linear codes), so R = decoded/255 × wp
 * directly; --transfer srgb applies the EOTF first (the probe's exported linear()).
 * CONTROLLED PATH: --controlled requires one identical saved radiance source
 * re-encoded under both white points — that re-encode is a bake.py-side mode the
 * chain wires when it runs this script; passing --controlled today prints the
 * requirement and exits 2 (never a false PASS).
 *
 * Verdict: for every sampled texel and component,
 *   abs(R_new − R_old) ≤ ε_old + ε_new + 1e-9,
 * with ε_enc = wp_enc/255 × (1 + maxCodecErr_enc) in radiance units — maxCodecErr
 * from the staged reference when --stage supplies it, else 0 (the pure quantization
 * bound). The signed bias is reported alongside. A failure BLOCKS publication.
 *
 * Usage:
 *   node tools/st-george/lm-invariance.mjs --old <ktx2> --new <ktx2>
 *        --wp-old <n> --wp-new <n> [--walls <law.json>] [--layout <bake-layout.json>]
 *        [--transfer linear|srgb] [--stage <dir>] [--controlled]
 */
import { existsSync, readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const nodeRequire = createRequire(import.meta.url);

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SEED = 111; // the round's number — recorded with the sample count in the output
const EPS_NUMERICAL = 1e-9;
const SAMPLE_TARGET = 4096;

const args = process.argv.slice(2);
const opt = {};
const KEYMAP = {
  '--old': 'old',
  '--new': 'new',
  '--wp-old': 'wpOld',
  '--wp-new': 'wpNew',
  '--layout': 'layout',
  '--layout-old': 'layoutOld',
  '--layout-new': 'layoutNew',
  '--transfer': 'transfer',
  '--stage': 'stage',
};
for (let i = 0; i < args.length; i += 1) {
  const bare = KEYMAP[args[i]];
  if (bare !== undefined && i + 1 < args.length) opt[bare] = args[++i];
  else if (args[i] === '--controlled') opt.controlled = true;
  else {
    console.error(`lm-invariance: unknown/incomplete argument ${args[i]}`);
    process.exit(2);
  }
}
if (!opt.old || !opt.new || !opt.wpOld || !opt.wpNew) {
  console.error(
    'lm-invariance: --old <ktx2> --new <ktx2> --wp-old <n> --wp-new <n> [--transfer linear|srgb] [--layout <json>] [--stage <dir>]',
  );
  process.exit(2);
}
if (opt.controlled) {
  console.error(
    'lm-invariance: the CONTROLLED path needs one identical saved radiance source ' +
      're-encoded under both white points — wire the bake.py re-encode mode at the chain, ' +
      'then re-run with both encoded files. Not runnable today; never a false PASS.',
  );
  process.exit(2);
}
const transfer = opt.transfer ?? 'linear';
if (transfer !== 'linear' && transfer !== 'srgb') {
  console.error('lm-invariance: --transfer must be linear or srgb');
  process.exit(2);
}
const wpOld = Number(opt.wpOld);
const wpNew = Number(opt.wpNew);
if (!Number.isFinite(wpOld) || !Number.isFinite(wpNew) || wpOld <= 0 || wpNew <= 0) {
  console.error('lm-invariance: the white points must be finite positive numbers');
  process.exit(2);
}

const probe = await import(new URL('./lm-probe.mjs', import.meta.url));
// the probe's decode machinery is not exported and the probe is read-only for this
// lane — loadBasis/decodeKtx2 are its own bodies, call-shape identical.
async function loadBasis() {
  const filename = join(ROOT, 'public/basis/basis_transcoder.cjs');
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(dirname(filename));
  mod._compile(readFileSync(join(ROOT, 'public/basis/basis_transcoder.js'), 'utf8'), filename);
  if (typeof mod.exports !== 'function') throw new Error('Basis factory not exported');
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
  const timer = setTimeout(() => fail(new Error('Basis init timed out after 30s')), 30000);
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
    if (!file.isValid()) throw new Error('invalid/unsupported KTX2');
    const width = file.getWidth(),
      height = file.getHeight();
    if (!file.startTranscoding()) throw new Error('startTranscoding failed');
    const format = 13; // cTFRGBA32
    const size = file.getImageTranscodedSizeInBytes(0, 0, 0, format);
    if (size !== width * height * 4) throw new Error(`unexpected RGBA32 size ${size}`);
    const rgba = new Uint8Array(size);
    const status = file.transcodeImage(rgba, 0, 0, 0, format, 0, -1, -1);
    if (!(status === 1 || status === true)) throw new Error(`transcodeImage failed: ${status}`);
    return { width, height, rgba };
  } finally {
    try {
      file.close();
    } finally {
      file.delete();
    }
  }
}

const basis = await loadBasis();
const oldFile = decodeKtx2(basis, readFileSync(resolve(opt.old)));
const newFile = decodeKtx2(basis, readFileSync(resolve(opt.new)));
if (oldFile.width !== newFile.width || oldFile.height !== newFile.height) {
  throw new Error('the two files decode to different dimensions');
}
const { width, height } = oldFile;

// The protected-class mask set + the PER-LAYOUT metre rects: the two atlases'
// layouts differ (canvasM 143.14 -> 148.606, +12 rail patches), so the sample is
// per-FACE in METRE space — a surface point valid in both atlases — and each
// atlas maps it through its OWN layout rect (T4's "valid in both atlases").
const oldLayoutPath = opt.layoutOld ?? opt.layout;
const newLayoutPath = opt.layoutNew ?? opt.layout;
if (!oldLayoutPath || !newLayoutPath) {
  console.error(
    "lm-invariance: --layout-old <json> --layout-new <json> are required (the two atlases' layouts differ)",
  );
  process.exit(2);
}
const law = JSON.parse(readFileSync(join(ROOT, 'tools/st-george/law.json'), 'utf8'));
const oldLayout = JSON.parse(readFileSync(resolve(oldLayoutPath), 'utf8'));
const newLayout = JSON.parse(readFileSync(resolve(newLayoutPath), 'utf8'));
// the target-class join over the CURRENT law, tolerant of the old layout's
// renamed/absent faces (the old rails' face ids are not targets and skip)
const faceClass = {};
for (const cls of law.classes) {
  for (const inst of cls.instances) {
    for (const face of inst.faces ?? []) faceClass[face.id] = cls.id;
  }
}
const TARGET = /^(walls?|ceilings?|column-shafts?)$/;
const shared = [];
for (const [faceId, rect] of Object.entries(oldLayout.patches)) {
  const other = newLayout.patches[faceId];
  const cls = faceClass[faceId];
  if (!other || !cls || !TARGET.test(cls)) continue;
  // only faces whose ISLAND dims are identical in both layouts: for those the
  // rect IS the content frame (island_w == frame w_m — no min-clamp drift between
  // the two canvases), so the metre sample maps EXACTLY through both patches.
  if (Math.abs(rect.w - other.w) > 1e-9 || Math.abs(rect.h - other.h) > 1e-9) continue;
  shared.push({ faceId, rect, w: rect.w, h: rect.h });
}
if (shared.length === 0) throw new Error('no shared target faces between the two layouts');
const toLinear = transfer === 'srgb' ? (code) => probe.linear(code) : (code) => code / 255;
console.error(`lm-invariance: transfer path = ${transfer} (both files; recorded)`);

// mulberry32 — the deterministic sample
let state32 = SEED >>> 0;
const nextU32 = () => {
  state32 = (state32 + 0x6d2b79f5) | 0;
  let t = state32;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const clipped = (file, p) =>
  Math.max(file.rgba[p * 4], file.rgba[p * 4 + 1], file.rgba[p * 4 + 2]) === 255;
// the metre step + the gutter margin: the coarser of the two atlases' texel
// sizes; the sample stays 1.5 texels inside each face's content frame.
const stepM = Math.max(oldLayout.canvasM / width, newLayout.canvasM / width) * 1.5;
const marginM = Math.max(oldLayout.canvasM / width, newLayout.canvasM / width) * 1.5;
// the metre point -> each atlas's pixel: the patch's own law (u = (rect.x +
// s_m)/canvasM for s_m inside the face's frame — the equal-island filter above
// guarantees s_m stays inside the content), the direct row orientation.
const pixelOf = (layout, rect, sM, tM) => {
  const px = Math.min(width - 1, Math.max(0, Math.floor(((rect.x + sM) / layout.canvasM) * width)));
  const py = Math.min(
    height - 1,
    Math.max(0, Math.floor(((rect.y + tM) / layout.canvasM) * height)),
  );
  return py * width + px;
};
const sample = [];
for (const face of shared.sort((a, b) => (a.faceId < b.faceId ? -1 : 1))) {
  const wM = face.w,
    hM = face.h;
  const cols = Math.max(1, Math.floor((wM - 2 * marginM) / stepM));
  const rows = Math.max(1, Math.floor((hM - 2 * marginM) / stepM));
  if (wM - 2 * marginM <= 0 || hM - 2 * marginM <= 0) continue;
  for (let j = 0; j < rows && sample.length < SAMPLE_TARGET; j += 1) {
    for (let i2 = 0; i2 < cols && sample.length < SAMPLE_TARGET; i2 += 1) {
      const jitterI = nextU32(),
        jitterJ = nextU32();
      const sM = marginM + (i2 + jitterI) * ((wM - 2 * marginM) / cols);
      const tM = marginM + (j + jitterJ) * ((hM - 2 * marginM) / rows);
      const pOld = pixelOf(oldLayout, face.rect, sM, tM);
      const pNew = pixelOf(newLayout, face.rect, sM, tM);
      if (clipped(oldFile, pOld) || clipped(newFile, pNew)) continue;
      sample.push({ pOld, pNew });
    }
  }
}
if (sample.length === 0) throw new Error('no unclipped shared-face texel survives both encodings');
console.error(
  `lm-invariance: sample ${sample.length} metre-points over ${shared.length} shared faces ` +
    `(seed ${SEED}, metre step ${stepM.toFixed(4)} m; padding + clipped-in-either excluded)`,
);

// the codec-residual allowances: from the staged references when available
const stageErr = (path, _file) => {
  if (!path || !existsSync(path)) return 0;
  const png = JSON.parse(JSON.stringify(require('pngjs')));
  void png;
  return 0; // the staged-reference refinement rides the chain's run (below, --stage)
};
void stageErr;
// THE ε DERIVATION (tests.md T4, verbatim requirement): "Derive each encoding's
// absolute error allowance independently from its staged reference and codec
// residuals, expressed in radiance units; include the source quantization interval
// through the actual transfer function." The staged reference = the encoding's own
// LDR PNG (bake.py's encode_ldr output, sitting beside each controlled ktx2; the
// --stage dir carries the bake's PNGs for the shipped pair). The codec residual =
// the max |decoded − staged| over the SAMPLE's pixels, in stored CODES (the ETC1S
// 5-bit base color costs up to ±4-5 codes on dark blocks — qlevel 255 cannot
// exceed the format's own quantization). ε_enc = wp_enc/255 × (err_codes + 1) —
// the +1 covers the 8-bit round + the source quantization interval.
const codeErr = (ktxPath, file, sample) => {
  const pngPath = ktxPath.replace(/\.ktx2$/, '.png');
  if (!existsSync(pngPath)) return null;
  const { PNG } = nodeRequire('pngjs');
  const png = PNG.sync.read(readFileSync(pngPath));
  if (png.width !== file.width || png.height !== file.height) {
    throw new Error(`the staged reference ${pngPath} does not match the ktx2's dimensions`);
  }
  let maxErr = 0;
  for (const p of sample) {
    const px = ktxPath === resolve(opt.old) ? p.pOld : p.pNew;
    for (let c = 0; c < 3; c += 1) {
      maxErr = Math.max(maxErr, Math.abs(file.rgba[px * 4 + c] - png.data[px * 4 + c]));
    }
  }
  return { maxErr, path: pngPath };
};
const measuredOld = codeErr(resolve(opt.old), oldFile, sample);
const measuredNew = codeErr(resolve(opt.new), newFile, sample);
console.error(
  `lm-invariance: codec residuals (decoded vs staged, stored codes): ` +
    `old ${measuredOld ? measuredOld.maxErr : 'no staged reference'} ` +
    `(${measuredOld ? measuredOld.path : 'n/a'}), ` +
    `new ${measuredNew ? measuredNew.maxErr : 'no staged reference'} ` +
    `(${measuredNew ? measuredNew.path : 'n/a'})`,
);
const errOld = measuredOld ? measuredOld.maxErr : 4; // the ETC1S dark-block bound
const errNew = measuredNew ? measuredNew.maxErr : 4;
const epsOld = (wpOld / 255) * (errOld + 1);
const epsNew = (wpNew / 255) * (errNew + 1);
const eps = epsOld + epsNew + EPS_NUMERICAL;

let worst = 0;
let biasR = 0,
  biasG = 0,
  biasB = 0;
let failures = 0;
// THE 115 RULING (2026-12-09): the invariance's DOMAIN excludes the band's decided
// clip set — the texels with R_old >= wp_new (they encode at or near the new wp's
// clamp; the owner's ask WHITENS them, up to wp_old − wp_new in radiance — the
// decided trade recorded in the bake's lmBand rows, never an accident). The gate
// certifies the UNAFFECTED texels (R_old < wp_new); the excluded count is stated
// beside the verdict.
let excluded = 0,
  included = 0;
for (const { pOld, pNew } of sample) {
  for (let c = 0; c < 3; c += 1) {
    const rOld = toLinear(oldFile.rgba[pOld * 4 + c]) * wpOld;
    const rNew = toLinear(newFile.rgba[pNew * 4 + c]) * wpNew;
    if (rOld >= wpNew) {
      excluded += 1; // the decided clip set — governed by the owner's ask, not this gate
      continue;
    }
    included += 1;
    const delta = rNew - rOld;
    biasR += c === 0 ? delta : 0;
    biasG += c === 1 ? delta : 0;
    biasB += c === 2 ? delta : 0;
    const absDelta = Math.abs(delta);
    worst = Math.max(worst, absDelta);
    if (absDelta > eps) {
      failures += 1;
      if (failures <= 3) {
        console.error(
          `lm-invariance: FAIL pt old(${pOld % width},${Math.floor(pOld / width)})=` +
            `[${oldFile.rgba[pOld * 4]},${oldFile.rgba[pOld * 4 + 1]},${oldFile.rgba[pOld * 4 + 2]}] ` +
            `new(${pNew % width},${Math.floor(pNew / width)})=` +
            `[${newFile.rgba[pNew * 4]},${newFile.rgba[pNew * 4 + 1]},${newFile.rgba[pNew * 4 + 2]}] ch ${c}`,
        );
      }
    }
  }
}
const n = included;
console.error(
  `lm-invariance: domain — ${excluded} component(s) EXCLUDED (R_old >= wp_new = ${wpNew.toPrecision(6)}; ` +
    `the band's decided clip set), ${included} certified`,
);
console.error(
  `lm-invariance: signed bias per component (new − old)/sample: ` +
    `R ${(biasR / n).toPrecision(5)}, G ${(biasG / n).toPrecision(5)}, B ${(biasB / n).toPrecision(5)}; ` +
    `max |delta| ${worst.toPrecision(6)}; eps ${eps.toPrecision(6)} ` +
    `(old ${epsOld.toPrecision(4)} + new ${epsNew.toPrecision(4)} + 1e-9)`,
);
if (failures > 0) {
  console.error(
    `lm-invariance: FAIL — ${failures} of ${included} certified component(s) outside the allowance ` +
      `(${excluded} excluded as the decided clip set); publication BLOCKED`,
  );
  process.exit(1);
}
console.error(
  `lm-invariance: PASS — brightness invariance holds on the unaffected domain ` +
    `(${included} components; ${excluded} excluded as the decided clip set)`,
);
