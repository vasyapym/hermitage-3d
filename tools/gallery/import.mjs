/*
 * Military Gallery portrait atlas v2 — the offline import pipeline
 * (design-gallery-atlas-v2.md §4; DEC-016 toolchain pins, DEC-024 determinism).
 *
 *   pnpm gallery:transcribe   hang.source.json → roster.json (the §2.3 row-tail-painted rule)
 *   pnpm gallery:fetch        Commons API + downloads → .cache/gallery-sources/ (never committed)
 *   pnpm gallery:lock         cache → atlas.lock.json (per-key sha/license/tone/crop)
 *   pnpm gallery:compose      lock + cache → out/military-gallery/level-N.png + the digest
 *   pnpm gallery:encode       toktx 4.4.2 on level-0.png → the committed ktx2 (§3.7 ladder)
 *   pnpm gallery:verify       re-read by lock, re-compose, re-encode, byte-compare
 *   pnpm gallery:attrib       regenerates the ATTRIBUTIONS.md block between the markers
 *   pnpm gallery:report       atlas bytes vs the fence, texture/payload totals vs the manifest
 *   pnpm gallery:all          transcribe → fetch → lock → compose → encode → attrib → report
 *
 *   node tools/gallery/import.mjs paint-missing
 *                             the delta lineage (§4.1): decode the COMMITTED ktx2's mip 0,
 *                             find the cells that still carry the law's missing-source
 *                             umber placeholder, repaint exactly those from their locked +
 *                             cached sources through compose's own painting path, re-encode
 *                             and re-pin. A run with nothing to repaint is a byte-level
 *                             no-op (the committed artifact stays pinned).
 *
 * `gallery:compose --mock` runs the whole composition law on mockTiles (§3.8): the CI-pinned
 * mode — no sources, no lock, no toktx. CI never runs any of this: it recomputes the mock
 * digest in Vitest and checks the committed KTX2 against the digest (and against the lock,
 * when the lock exists — the mock-first gate keeps both states green).
 *
 * This file is a NODE TOOL (imports, process, network are all allowed here); every law it
 * applies lives in the pure modules atlas-law.mjs / resample.mjs / hang-law.mjs.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';
import {
  ATLAS_BYTES_MAX,
  ATLAS_COLUMNS,
  ATLAS_LAW_VERSION,
  ATLAS_SIZE_PX,
  encodePng,
  isFamilyLicense,
  LICENSE_STEMS,
  MIP_LEVELS,
  MISSING_SLOT,
  mockTiles,
  paintAtlas,
  QLEVEL_LADDER,
  SILK_COUNT,
  SLOT_H_PX,
  SLOT_INSET_PX,
  SLOT_W_PX,
  slotRoles,
} from './atlas-law.mjs';
import {
  applyHang,
  HANG_ROWS_PER_WALL,
  HANG_W_PER_ROW,
  HANG_WALLS,
  smallRankToSlot,
  superBlockRankToSlot,
} from './hang-law.mjs';
import {
  boxDownHalf,
  cropRectCover,
  histogramY16,
  percentileY16,
  resizeBoxTone,
  toneParams,
} from './resample.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GALLERY = join(ROOT, 'tools', 'gallery');
export const HANG_PATH = join(GALLERY, 'hang.source.json');
export const ROSTER_PATH = join(GALLERY, 'roster.json');
export const LOCK_PATH = join(GALLERY, 'atlas.lock.json');
export const DIGEST_PATH = join(GALLERY, 'atlas.digest.json');
export const ATTRIBUTIONS_PATH = join(ROOT, 'ATTRIBUTIONS.md');
export const CACHE_DIR = join(ROOT, '.cache', 'gallery-sources');
export const OUT_DIR = join(ROOT, 'out', 'military-gallery');
export const KTX2_PATH = join(
  ROOT,
  'public',
  'assets',
  'military-gallery',
  'tex',
  'military-gallery-portraits.ktx2',
);
export const MANIFEST_PATH = join(ROOT, 'public', 'assets', 'military-gallery', 'manifest.json');
/** The proven encode path (orchestrator correction A): ONE base PNG + toktx's own --genmipmap. */
export const TOKTX_VERSION = '4.4.2';
export const TOKTX_ARGS = (qlevel) => [
  '--t2',
  '--encode',
  'etc1s',
  '--clevel',
  '1',
  '--qlevel',
  String(qlevel),
  '--threads',
  '1',
  '--genmipmap',
  '--assign_oetf',
  'srgb',
  '--assign_primaries',
  'bt709',
];
export const ATTRIB_BEGIN = '<!-- gallery-atlas:begin -->';
export const ATTRIB_END = '<!-- gallery-atlas:end -->';
const CONTENT_W = SLOT_W_PX - 2 * SLOT_INSET_PX; // 130 — the small cell's content rect
const CONTENT_H = SLOT_H_PX - 2 * SLOT_INSET_PX; // 166
const MONARCH_CONTENT_W = 2 * SLOT_W_PX - 2 * SLOT_INSET_PX; // 274 — the super-block's rect
const MONARCH_CONTENT_H = 2 * SLOT_H_PX - 2 * SLOT_INSET_PX; // 346
const UA = 'zimny-gallery-import/2 (atlas-v2; contact: the repo owner)';
/** Commons rate-limit etiquette (the home-IP 429 storm of 2026-11-01): small batches, a real
 * pause between batches, back off by Retry-After — but a Retry-After beyond RATE_WAIT_MAX
 * becomes a COLLECTED failure ("re-run later on a cold IP") instead of a ten-minute stall.
 * The pace constants are env-overridable for the burst-ban hypothesis tests (default law: the
 * numbers below). */
const FETCH_PAUSE_MS = Number(process.env.H3D_FETCH_PAUSE_MS ?? 1500);
const FETCH_TIMEOUT_MS = 30_000;
const RATE_WAIT_MAX_MS = 120_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchRetry(url, tries = 6) {
  const host = new URL(url).host;
  for (let attempt = 1; ; attempt += 1) {
    let res;
    try {
      res = await fetch(url, {
        headers: { 'user-agent': UA },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (e) {
      if (attempt < tries) {
        await sleep(attempt * 4000);
        continue;
      }
      throw new ImportSkip(
        `network: ${host} unreachable after ${tries} tries (${e?.cause?.code ?? e?.name ?? 'error'})`,
      );
    }
    if (res.ok) return res;
    if ((res.status === 429 || res.status >= 500) && attempt < tries) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const headerWait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 0;
      if (headerWait > RATE_WAIT_MAX_MS) {
        throw new ImportSkip(`rate-limited: ${host} asks to wait ${headerWait} ms — re-run later`);
      }
      const wait = headerWait > 0 ? headerWait : attempt * 4000;
      process.stderr.write(`fetch: ${res.status} — retry ${attempt} in ${wait} ms (${host})\n`);
      await sleep(wait);
      continue;
    }
    throw new Error(`import: ${url} answered ${res.status}`);
  }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const cacheImagePath = (meta) =>
  join(CACHE_DIR, `${meta.sha256}.${meta.mime === 'image/png' ? 'png' : 'jpg'}`);

/** Canonical serialisation (§2.1): sorted keys, 2-space indent, trailing newline. */
export function canonicalJson(value) {
  return `${JSON.stringify(sortKeysDeep(value), null, 2)}\n`;
}

/** Recursively sort object keys so JSON.stringify is order-stable. */
function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) sorted[key] = sortKeysDeep(value[key]);
    return sorted;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Decoders — jpeg-js pinned (exact devDependency; verify refuses a mismatch, §4.4), PNG via
// node zlib inflate (lossless, implementation-independent). 8-bit truecolor only; anything
// else fails loud — the composer never guesses.
// ---------------------------------------------------------------------------
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Minimal PNG decode: 8-bit truecolor (colour type 2 or 6), filters 0–4, no interlace. */
export function decodePng(bytes) {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('import: not a PNG');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  let colourType = 0;
  const idat = [];
  for (let o = 8; o + 12 <= bytes.length; ) {
    const len = view.getUint32(o);
    const type = bytes.toString('latin1', o + 4, o + 8);
    if (type === 'IHDR') {
      width = view.getUint32(o + 8);
      height = view.getUint32(o + 12);
      colourType = bytes[o + 8 + 9];
      if (bytes[o + 8 + 8] !== 8 || (colourType !== 2 && colourType !== 6)) {
        throw new Error(
          `import: PNG colour type ${colourType} needs 8-bit RGB/RGBA — convert the source`,
        );
      }
    } else if (type === 'IDAT') {
      idat.push(bytes.subarray(o + 8, o + 8 + len));
    }
    o += 12 + len;
  }
  const channels = colourType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const lines = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const src = raw[y * (stride + 1) + 1 + x];
      const left = x >= channels ? lines[y * stride + x - channels] : 0;
      const up = y > 0 ? lines[(y - 1) * stride + x] : 0;
      const ul = y > 0 && x >= channels ? lines[(y - 1) * stride + x - channels] : 0;
      let v = src;
      if (filter === 1) v = src + left;
      else if (filter === 2) v = src + up;
      else if (filter === 3) v = src + ((left + up) >> 1);
      else if (filter === 4) {
        const p = left + up - ul;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - ul);
        v = src + (pa <= pb && pa <= pc ? left : pb <= pc ? up : ul);
      }
      lines[y * stride + x] = v & 0xff;
    }
  }
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    out[i * 4] = lines[i * channels];
    out[i * 4 + 1] = lines[i * channels + 1];
    out[i * 4 + 2] = lines[i * channels + 2];
    out[i * 4 + 3] = colourType === 6 ? lines[i * channels + 3] : 255;
  }
  return { width, height, data: out };
}

/** JPEG via jpeg-js (0.4.4); PNG (8-bit truecolor) via the minimal decoder above. */
export function decodeImage(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
    return { width: img.width, height: img.height, data: img.data };
  }
  return decodePng(bytes);
}

// ---------------------------------------------------------------------------
// transcribe — hang.source.json (the hand-transcribed scheme, owner decision #10) → roster.json
// The committed transcription's schema (2026-11-01 revision): halfLengths rows over walls
// «A»/«B» with kind 'painted'|'silk', ГЭ numbers in Cyrillic form, and the anchors incl. the
// northPair array. buildRoster is the adapter from that human artifact to the roster law.
// ---------------------------------------------------------------------------
/** The design's declared orientation default (§2.3): real wall A → the kit's west wall. */
const WALL_OF_REAL = { A: 'west', B: 'east' };
/** `ГЭ-7894` → `ge-7894` (the roster's key law §2.2). */
const keyOfGe = (ge) => `ge-${String(ge).replace(/\D/g, '')}`;
/**
 * The 13 silk sitters → their §2.5 latin keys. The transcription carries only the RU sitter
 * names; this map is the declared transliteration (an unknown silk sitter fails loud).
 */
const SILK_KEY_OF_SITTER = {
  'А. А. Юрковский': 'silk-yurkovsky',
  'В. И. Каратаев': 'silk-karataev',
  'Ф. П. Алексополь': 'silk-aleksopol',
  'А. И. Балла': 'silk-balla',
  'Н. В. Давыдов': 'silk-davydov-n',
  'А. М. Всеволожский': 'silk-vsevolozhsky',
  'А. И. Гурьев': 'silk-guryev',
  'Ф. П. Наний': 'silk-naniy',
  'А. Н. Потапов': 'silk-potapov',
  'И. Д. Иванов': 'silk-ivanov',
  'С. Э. Жевахов': 'silk-zhevakhov',
  'Е. В. Давыдов': 'silk-davydov-e',
  'Н. И. Лавров': 'silk-lavrov',
};
/**
 * The transcriber documented (hang.source.json `uncertain`) that Barclay de Tolly's parade
 * portrait has NO published ГЭ number; ГЭ-7809 is their sequence hypothesis. The roster uses
 * it so the key law holds; the owner's review confirms or replaces it (one key edit).
 */
const BARCLAY_KEY_FALLBACK = 'ge-7809';

/** The transcription rows normalised to the law's field names (shared by transcribe + fetch). */
function normalizedHangRows(hang) {
  const source = hang.halfLengths ?? hang.frames;
  if (!Array.isArray(source))
    throw new Error('import: hang.source.json carries no halfLengths table');
  return source.map((f) => {
    const wall = WALL_OF_REAL[f.wall];
    if (wall === undefined)
      throw new Error(`import: hang row ${f.ge ?? f.sitter} hangs on unknown wall "${f.wall}"`);
    // The silk rows: the owner's 2026-11-30 ruling put the omitted sitters' PD portraits on
    // the silk panels, so a silk row may now carry a real ГЭ number — its key routes by ge
    // (the lock/attrib path); only the ge-less silk rows (a bare procedural panel) keep the
    // SILK_KEY_OF_SITTER key.
    const key =
      f.kind === 'silk'
        ? f.ge !== null && f.ge !== undefined
          ? keyOfGe(f.ge)
          : SILK_KEY_OF_SITTER[f.sitter]
        : f.ge === null
          ? null
          : keyOfGe(f.ge);
    if (key === null || key === undefined) {
      throw new Error(
        `import: hang row "${f.sitter}" (${f.wall}/${f.row}/${f.col}) has no key — the silk map or the ГЭ number is missing`,
      );
    }
    return { ...f, key, silk: f.kind === 'silk', wall };
  });
}

export function buildRoster(hang) {
  const { frames: kept, omitted } = applyHang(
    { frames: normalizedHangRows(hang) },
    { w: HANG_W_PER_ROW, rowsPerWall: HANG_ROWS_PER_WALL, walls: HANG_WALLS },
  );
  const anchors = hang.anchors;
  const anchorKey = (a, what) => {
    const key = a.ge === null || a.ge === undefined ? null : keyOfGe(a.ge);
    if (key === null)
      throw new Error(
        `import: the ${what} anchor has no ГЭ number — see hang.source.json uncertain`,
      );
    return key;
  };
  const monarchs = ['portal', 'westAlly', 'eastAlly'].map((slotName, rank) => {
    const a = anchors[slotName];
    if (a === undefined) throw new Error(`import: hang.source.json misses the ${slotName} anchor`);
    return {
      artist: a.artist,
      key: anchorKey(a, slotName),
      kind: 'monarch',
      rank,
      slot: slotName,
      title: a.sitter,
      year: a.year,
    };
  });
  // The north door pair anchors to small ranks 330/331 (slots 342/343, the §2.4 ruling);
  // the pair rides in the transcription's anchors.northPair order (Kutuzov, Barclay).
  const northPair = anchors.northPair;
  if (!Array.isArray(northPair) || northPair.length !== 2) {
    throw new Error('import: hang.source.json misses the two-entry anchors.northPair');
  }
  const flanking = northPair.map((a, i) => {
    if ((a.ge === null || a.ge === undefined) && i !== 1) {
      throw new Error('import: northPair[0] (Kutuzov) must carry a documented ГЭ number');
    }
    return {
      artist: a.artist,
      col: i,
      key: a.ge === null || a.ge === undefined ? BARCLAY_KEY_FALLBACK : keyOfGe(a.ge),
      kind: 'painted',
      rank: 330 + i,
      row: 0,
      sitter: a.sitter,
      wall: 'north',
      year: a.year,
    };
  });
  return {
    frames: [
      ...monarchs,
      ...kept.map(({ col, key, kind, rank, row, sitter, wall }) => ({
        col,
        key,
        kind,
        rank,
        row,
        sitter,
        wall,
      })),
      ...flanking,
    ],
    law: 'military-gallery-1812/roster/v2',
    omitRule: 'row-tail-painted',
    omitted,
    orientation: { realWallA: 'west', realWallB: 'east', row0: 'lowest', walk: 'north->south' },
  };
}

function transcribe() {
  const roster = buildRoster(readJson(HANG_PATH));
  writeFileSync(ROSTER_PATH, canonicalJson(roster), 'utf8');
  console.log(
    `transcribe: ${ROSTER_PATH} — ${roster.frames.length} frames, ${roster.omitted.length} omitted`,
  );
}

// ---------------------------------------------------------------------------
// fetch — Commons API + original download, license-gated (§4.1 posture A)
// The gate checks the file's LICENSE TEMPLATES in the wikitext (the design's law: "rejects
// files whose template is outside the PD-Art FAMILY (LICENSE_STEMS)") — extmetadata's
// LicenseShortName reads
// "Public domain" for PD-Art files and does not name the template.
// ---------------------------------------------------------------------------
/** {{PD-Art}} and its family — the §6.3 stem law over the file's license templates. */
function licenseTemplateOf(wikitext) {
  for (const m of wikitext.matchAll(/\{\{\s*([a-z0-9 :_-]+)/gi)) {
    const name = m[1].trim().toLowerCase();
    if (isFamilyLicense(name)) return m[1].trim();
  }
  return null;
}

/** The batched metadata law (the 2026-11-01 politeness pass): imageinfo AND license wikitext
 * are queried 50 files per call — ~14 API requests cover the whole roster instead of two per
 * file. The bytes stay one download per file (that is the part the byte host can throttle). */
const API_BATCH = 50;

async function apiQuery(params) {
  const api = new URL('https://commons.wikimedia.org/w/api.php');
  for (const [k, v] of Object.entries(params)) api.searchParams.set(k, String(v));
  const res = await fetchRetry(api);
  return res.json();
}

async function preloadMetadata(titles) {
  const infoByTitle = new Map();
  const licenseByTitle = new Map();
  const norm = new Map(); // the API's from → to title normalisation
  const keyOf = (t) => norm.get(t) ?? t;
  const batches = [];
  for (let i = 0; i < titles.length; i += API_BATCH) batches.push(titles.slice(i, i + API_BATCH));
  for (const [index, batch] of batches.entries()) {
    process.stdout.write(`meta: batch ${index + 1}/${batches.length} (${batch.length} files)\n`);
    const joined = batch.map((t) => (t.startsWith('File:') ? t : `File:${t}`)).join('|');
    const infoJson = await apiQuery({
      action: 'query',
      format: 'json',
      prop: 'imageinfo',
      iiprop: 'url|sha1|size|mime',
      titles: joined,
    });
    for (const n of infoJson?.query?.normalized ?? []) norm.set(n.from, n.to);
    for (const p of Object.values(infoJson?.query?.pages ?? {})) {
      const info = p.imageinfo?.[0];
      if (info !== undefined) infoByTitle.set(p.title, info);
      else process.stderr.write(`meta: no imageinfo for ${p.title}\n`);
    }
    const wikiJson = await apiQuery({
      action: 'query',
      format: 'json',
      prop: 'revisions',
      rvprop: 'content',
      rvslots: 'main',
      titles: joined,
    });
    for (const p of Object.values(wikiJson?.query?.pages ?? {})) {
      const wikitext = p.revisions?.[0]?.slots?.main?.['*'] ?? '';
      licenseByTitle.set(p.title, wikitext === '' ? null : licenseTemplateOf(wikitext));
    }
    await sleep(FETCH_PAUSE_MS * 2);
  }
  return { infoByTitle, licenseByTitle, keyOf };
}

/** A substitutable source failure (no family license / no file) — collected, not fatal (§4.1:
 * "pick another Commons file" is a one-key re-lock; the run must list ALL of them at once). */
class ImportSkip extends Error {}

async function downloadOne(key, title, preloaded) {
  const normTitle = preloaded.keyOf(title.startsWith('File:') ? title : `File:${title}`);
  const info = preloaded.infoByTitle.get(normTitle) ?? preloaded.infoByTitle.get(title);
  if (info === undefined) throw new ImportSkip(`${key}: no imageinfo for ${title} — bad title?`);
  const license =
    preloaded.licenseByTitle.get(normTitle) ?? preloaded.licenseByTitle.get(title) ?? null;
  const legal = license !== null && license !== undefined && isFamilyLicense(license.toLowerCase());
  if (!legal) {
    throw new ImportSkip(
      `${key} (${title}): none of the PD-Art-family templates [${LICENSE_STEMS.join(', ')}] — pick another Commons file`,
    );
  }
  const img = await fetchRetry(info.url);
  const bytes = Buffer.from(await img.arrayBuffer());
  if (typeof info.sha1 === 'string' && info.sha1.length === 40) {
    // Integrity: the bytes must hash to the API's sha1 (the imageinfo field is hexadecimal).
    const hex = createHash('sha1').update(bytes).digest('hex');
    if (hex !== info.sha1) {
      throw new Error(
        `import: ${key} sha1 mismatch against the API — the upload changed mid-fetch`,
      );
    }
  }
  const digest = sha256(bytes);
  const ext = info.mime === 'image/png' ? 'png' : 'jpg';
  writeFileSync(join(CACHE_DIR, `${digest}.${ext}`), bytes);
  return {
    bytes: bytes.length,
    commonsSha1: info.sha1 ?? '',
    commonsTitle: title,
    height: info.height,
    license,
    mime: info.mime,
    sha256: digest,
    url: info.url,
    width: info.width,
  };
}

async function fetchAll() {
  const hang = readJson(HANG_PATH);
  const roster = readJson(ROSTER_PATH);
  const titleOf = new Map();
  for (const f of normalizedHangRows(hang)) if (f.commonsTitle) titleOf.set(f.key, f.commonsTitle);
  const anchors = hang.anchors ?? {};
  for (const slotName of ['portal', 'westAlly', 'eastAlly']) {
    const a = anchors[slotName];
    if (a?.commonsTitle) titleOf.set(keyOfGe(a.ge), a.commonsTitle);
  }
  // The north pair: Kutuzov carries a documented ГЭ number; Barclay rides the transcriber's
  // documented hypothesis key (BARCLAY_KEY_FALLBACK — see buildRoster).
  const northPair = anchors.northPair ?? [];
  northPair.forEach((a, i) => {
    if (a?.commonsTitle)
      titleOf.set(
        i === 1 && (a.ge === null || a.ge === undefined) ? BARCLAY_KEY_FALLBACK : keyOfGe(a.ge),
        a.commonsTitle,
      );
  });
  // The titled silk frames fetch too (the owner's 2026-11-30 ruling: the silk panels carry
  // the omitted sitters' portraits — their Commons titles live on the silk rows); only the
  // ge-less title-less silks (a bare procedural panel) have nothing to fetch.
  const painted = roster.frames.filter(
    (f) => f.kind !== 'silk' || titleOf.get(f.key) !== undefined,
  );
  mkdirSync(CACHE_DIR, { recursive: true });
  // Resume: metas land on disk after EVERY file, so a rate-limited restart fetches only the rest.
  const metaPath = join(CACHE_DIR, 'meta.json');
  const metas = existsSync(metaPath) ? readJson(metaPath) : {};
  const failures = [];
  let done = 0;
  // The batched-metadata pass first: ~14 API calls cover every remaining key (the polite §§4.1;
  // license gates evaluate BEFORE any byte is downloaded), then the byte downloads run solo.
  const preloadable = painted.filter((f) => metas[f.key] === undefined && titleOf.get(f.key));
  const preloaded =
    preloadable.length > 0
      ? await preloadMetadata([...new Set(preloadable.map((f) => titleOf.get(f.key)))])
      : { infoByTitle: new Map(), licenseByTitle: new Map(), keyOf: (t) => t };
  for (const frame of painted) {
    const title = titleOf.get(frame.key);
    if (title === undefined || title === '') {
      throw new Error(
        `import: ${frame.key} has no Commons title in hang.source.json — transcribe first (owner decision #10)`,
      );
    }
    if (metas[frame.key] !== undefined) {
      done += 1;
      continue;
    }
    process.stdout.write(`fetch: ${frame.key} ← ${title}\n`);
    try {
      metas[frame.key] = await downloadOne(frame.key, title, preloaded);
    } catch (e) {
      if (!(e instanceof ImportSkip)) throw e;
      failures.push(e.message);
      process.stderr.write(`fetch: SKIP ${e.message}\n`);
      continue;
    }
    writeFileSync(metaPath, canonicalJson(metas), 'utf8');
    done += 1;
    if (done < painted.length) await sleep(FETCH_PAUSE_MS);
  }
  if (failures.length > 0) {
    process.stderr.write(
      `fetch: ${failures.length} substitutable source(s) failed the family gate — fix hang.source.json (one-key re-lock), then re-run:\n` +
        failures.map((m) => `  - ${m}`).join('\n') +
        '\n',
    );
    process.exitCode = 1;
  }
  console.log(`fetch: ${done}/${painted.length} source(s) cached under ${CACHE_DIR}`);
}

// ---------------------------------------------------------------------------
// lock — cache → atlas.lock.json (per-key provenance + tone/crop so a re-compose never
// recomputes statistics, §3.5)
// ---------------------------------------------------------------------------
export function computeToneCrop(bytes, contentW, contentH) {
  const img = decodeImage(bytes);
  const crop = cropRectCover(img.width, img.height, contentW, contentH);
  const { hist, total } = histogramY16(img.data, img.width, crop);
  const p1 = percentileY16(hist, total, 1);
  const p98 = percentileY16(hist, total, 98);
  return { crop: [crop.x, crop.y, crop.w, crop.h], tone: toneParams(p1, p98) };
}

function lockAll() {
  const roster = readJson(ROSTER_PATH);
  const metas = readJson(join(CACHE_DIR, 'meta.json'));
  const entries = {};
  for (const frame of roster.frames) {
    // The silk frames: only the ge-less procedural panels skip the lock — the owner's
    // 2026-11-30 ruling put the omitted sitters' portraits on the silk panels, so a silk
    // frame with a real ГЭ key locks like any painted frame (the attrib block follows).
    if (frame.kind === 'silk' && frame.key.startsWith('silk-')) continue;
    const meta = metas[frame.key];
    if (meta === undefined) {
      throw new Error(`import: ${frame.key} is not in the cache — run gallery:fetch`);
    }
    const monarch = frame.kind === 'monarch';
    const { crop, tone } = computeToneCrop(
      readFileSync(cacheImagePath(meta)),
      monarch ? MONARCH_CONTENT_W : CONTENT_W,
      monarch ? MONARCH_CONTENT_H : CONTENT_H,
    );
    entries[frame.key] = { ...meta, crop, tone };
  }
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const jpegVersion = pkg.devDependencies['jpeg-js'];
  if (!/^\d+\.\d+\.\d+$/.test(jpegVersion)) {
    throw new Error(`import: jpeg-js must be pinned exact (no caret/range), got "${jpegVersion}"`);
  }
  const lock = {
    artifact: null,
    entries,
    law: ATLAS_LAW_VERSION,
    toolchain: {
      'jpeg-js': jpegVersion,
      flags: TOKTX_ARGS(QLEVEL_LADDER[0]).join(' '),
      node: process.versions.node,
      toktx: TOKTX_VERSION,
    },
  };
  writeFileSync(LOCK_PATH, canonicalJson(lock), 'utf8');
  console.log(`lock: ${LOCK_PATH} — ${Object.keys(entries).length} entries`);
}

// ---------------------------------------------------------------------------
// fetch-silk — the silk-portraits delta fetch (the owner's 2026-11-30 ruling: the silk
// panels carry the omitted sitters' PD portraits — their Commons titles live on the silk
// rows, keyed by the silk-* keys). The same politeness as fetchAll (the batched metadata +
// the solo byte downloads + the per-file resume); the migration pass first (a title already
// cached under another key's meta costs no download). The lock never carries the silk
// entries (the test pins the lock's entries to the painted keys) — the silk sources' tone/
// crop compute on the fly in compose/paint-silk (deterministic).
// ---------------------------------------------------------------------------
async function fetchSilk() {
  const hang = readJson(HANG_PATH);
  const roster = readJson(ROSTER_PATH);
  const titleOf = new Map();
  for (const f of normalizedHangRows(hang)) if (f.commonsTitle) titleOf.set(f.key, f.commonsTitle);
  const silk = roster.frames.filter((f) => f.kind === 'silk' && titleOf.get(f.key) !== undefined);
  const bare = roster.frames.filter((f) => f.kind === 'silk' && titleOf.get(f.key) === undefined);
  for (const f of bare) {
    console.log(`fetch-silk: ${f.key} has no Commons title — stays procedural (silk)`);
  }
  mkdirSync(CACHE_DIR, { recursive: true });
  const metaPath = join(CACHE_DIR, 'meta.json');
  const metas = existsSync(metaPath) ? readJson(metaPath) : {};
  const failures = [];
  let done = 0;
  // The migration pass first: the bytes for a title may already sit in the cache under an
  // earlier key's meta (the same source, the same sha-named file) — copying the meta costs
  // no download and keeps the rate windows for the genuinely missing files.
  for (const frame of silk) {
    if (metas[frame.key] !== undefined || titleOf.get(frame.key) === undefined) continue;
    const title = titleOf.get(frame.key);
    const sameTitle = Object.entries(metas).find(([, m]) => m.commonsTitle === title);
    if (sameTitle !== undefined) {
      metas[frame.key] = sameTitle[1];
      writeFileSync(metaPath, canonicalJson(metas), 'utf8');
      console.log(
        `fetch-silk: ${frame.key} ← migrated the cached bytes of ${sameTitle[0]} (the same title)`,
      );
    }
  }
  const preloadable = silk.filter(
    (f) => metas[f.key] === undefined && titleOf.get(f.key) !== undefined,
  );
  const preloaded =
    preloadable.length > 0
      ? await preloadMetadata([...new Set(preloadable.map((f) => titleOf.get(f.key)))])
      : { infoByTitle: new Map(), licenseByTitle: new Map(), keyOf: (t) => t };
  for (const frame of silk) {
    const title = titleOf.get(frame.key);
    if (title === undefined || title === '') {
      throw new Error(`import: ${frame.key} has no Commons title in hang.source.json`);
    }
    if (metas[frame.key] !== undefined) {
      done += 1;
      continue;
    }
    process.stdout.write(`fetch-silk: ${frame.key} ← ${title}\n`);
    try {
      metas[frame.key] = await downloadOne(frame.key, title, preloaded);
    } catch (e) {
      if (!(e instanceof ImportSkip)) throw e;
      failures.push(e.message);
      process.stderr.write(`fetch-silk: SKIP ${e.message}\n`);
      continue;
    }
    writeFileSync(metaPath, canonicalJson(metas), 'utf8');
    done += 1;
    if (done < silk.length) await sleep(FETCH_PAUSE_MS);
  }
  if (failures.length > 0) {
    process.stderr.write(
      `fetch-silk: ${failures.length} source(s) skipped (the rate window or the gate) — ` +
        're-run after the wait; nothing lost (the metas resume):\n' +
        failures.map((m) => `  - ${m}`).join('\n') +
        '\n',
    );
    process.exitCode = 1;
  }
  console.log(`fetch-silk: ${done}/${silk.length} silk source(s) cached under ${CACHE_DIR}`);
}

// ---------------------------------------------------------------------------
// compose — lock + cache (or mock) → level PNGs + the digest section
// ---------------------------------------------------------------------------
/** The roster's silk keys by atlas slot (smallRankToSlot of the frame's rank). */
export function silkSlotsOfRoster(roster) {
  const slots = new Map();
  for (const frame of roster.frames) {
    if (frame.kind !== 'silk') continue;
    slots.set(smallRankToSlot(frame.rank), frame.key);
  }
  return slots;
}

/** The painted roster keys by atlas slot: small ranks walk the slot law, monarchs 0/2/4. */
export function rosterSlotsMap(roster) {
  const map = new Map();
  for (const frame of roster.frames) {
    if (frame.kind === 'monarch') map.set(superBlockRankToSlot(frame.rank), frame.key);
    else if (frame.kind === 'painted') map.set(smallRankToSlot(frame.rank), frame.key);
  }
  return map;
}

/**
 * The compose painting path for ONE image tile (§3.4/§3.5): the cached source decoded, the
 * lock's pinned crop + tone through resizeBoxTone at the cell's content size. Shared by the
 * canonical compose and paint-missing — never re-implemented (the delta must paint exactly
 * what compose would have painted).
 */
function imageTileFromLock(key, entry, rect, bytes) {
  let source = bytes;
  if (source === undefined) source = readFileSync(cacheImagePath(entry));
  const img = decodeImage(source);
  if (img.width !== entry.width || img.height !== entry.height) {
    throw new Error(
      `import: ${key} decoded ${img.width}×${img.height}, the lock pins ${entry.width}×${entry.height}`,
    );
  }
  const [cx, cy, cw, ch] = entry.crop;
  return {
    kind: 'image',
    rgba: resizeBoxTone({
      black: entry.tone.black,
      crop: { x: cx, y: cy, w: cw, h: ch },
      dh: rect.h - 2 * SLOT_INSET_PX,
      dw: rect.w - 2 * SLOT_INSET_PX,
      gain: entry.tone.gain,
      rgba: img.data,
      sw: img.width,
    }),
  };
}

function writeLevelPngs(rgba) {
  mkdirSync(OUT_DIR, { recursive: true });
  const pngs = [];
  let level = rgba;
  let size = ATLAS_SIZE_PX;
  for (let l = 0; l < MIP_LEVELS; l += 1) {
    const png = encodePng(level, size, size);
    writeFileSync(join(OUT_DIR, `level-${l}.png`), png);
    pngs.push(png);
    if (l + 1 < MIP_LEVELS) {
      level = boxDownHalf(level, size, size);
      size = Math.max(1, Math.floor(size / 2));
    }
  }
  return pngs;
}

function updateDigest(section, value) {
  // The digest is always the §4.3 v2 shape — a pre-v2 file's fields are dropped here.
  const old = existsSync(DIGEST_PATH) ? readJson(DIGEST_PATH) : {};
  const digest = {
    artifact: old.artifact ?? null,
    composed: old.composed ?? null,
    law: ATLAS_LAW_VERSION,
    mock: old.mock ?? null,
  };
  digest[section] = value;
  writeFileSync(DIGEST_PATH, canonicalJson(digest), 'utf8');
  return digest;
}

async function compose(mock) {
  const roster = readJson(ROSTER_PATH);
  const silkBySlot = silkSlotsOfRoster(roster);
  let tiles;
  if (mock) {
    // §3.8: the CI mode — silk by the roster's keys, everything else the v1-style stand-ins.
    tiles = (slot) => {
      const silkKey = silkBySlot.get(slot);
      return silkKey === undefined ? mockTiles() : { kind: 'silk', key: silkKey };
    };
  } else {
    const lock = readJson(LOCK_PATH);
    const slots = rosterSlotsMap(roster);
    const cache = new Map();
    // The silk sources' routing: the silk rows' Commons titles (the omitted sitters' files)
    // + the cache's metas keyed by the silk keys (the fetch's own bookkeeping).
    const hangTitleOf = new Map();
    for (const f of normalizedHangRows(readJson(HANG_PATH))) {
      if (f.commonsTitle) hangTitleOf.set(f.key, f.commonsTitle);
    }
    const cacheMetas = readJson(join(CACHE_DIR, 'meta.json'));
    tiles = (slot, rect) => {
      const silkKey = silkBySlot.get(slot);
      if (silkKey !== undefined) {
        // The silk slots: the owner's 2026-11-30 ruling put the omitted sitters' portraits
        // on the silk panels — a titled silk slot paints its cached source through the
        // compose's own painting path; the tone/crop compute on the fly (deterministic —
        // the lock's painted entries keep theirs pinned). The untitled ge-less silks keep
        // the procedural tile.
        const title = hangTitleOf.get(silkKey);
        const meta = title !== undefined ? cacheMetas[silkKey] : undefined;
        if (meta !== undefined) {
          const file = cacheImagePath(meta);
          if (!existsSync(file)) {
            throw new Error(
              `import: silk slot ${slot} (${silkKey}) has a meta but no cached file — run gallery:fetch`,
            );
          }
          let bytes = cache.get(silkKey);
          if (bytes === undefined) {
            bytes = readFileSync(file);
            cache.set(silkKey, bytes);
          }
          const { crop, tone } = computeToneCrop(bytes, CONTENT_W, CONTENT_H);
          return imageTileFromLock(silkKey, { ...meta, crop, tone }, rect, bytes);
        }
        if (title !== undefined) {
          throw new Error(
            `import: silk slot ${slot} (${silkKey}) has a title but no cache meta — run gallery:fetch`,
          );
        }
        return { kind: 'silk', key: silkKey };
      }
      const key = slots.get(slot);
      if (key === undefined) return null; // spare / missing → the neutral law
      const entry = lock.entries[key];
      if (entry === undefined) {
        throw new Error(`import: slot ${slot} needs ${key} — no lock entry; run gallery:lock`);
      }
      let bytes = cache.get(key);
      if (bytes === undefined) {
        bytes = readFileSync(cacheImagePath(entry));
        cache.set(key, bytes);
      }
      return imageTileFromLock(key, entry, rect, bytes);
    };
  }
  const atlas = paintAtlas({ tiles });
  const pngs = writeLevelPngs(atlas);
  if (mock) {
    updateDigest('mock', {
      pngBytes: pngs[0].length,
      pngSha256: sha256(pngs[0]),
      rgbaSha256: sha256(atlas),
    });
    console.log(`compose(mock): atlas ${ATLAS_SIZE_PX}² painted — mock digest pinned`);
  } else {
    updateDigest('composed', { rgbaSha256: sha256(atlas) });
    console.log(`compose: atlas ${ATLAS_SIZE_PX}² painted from the lock's sources`);
  }
  console.log(`compose: ${MIP_LEVELS} level PNG(s) → ${OUT_DIR}; next: pnpm gallery:encode`);
}

// ---------------------------------------------------------------------------
// encode — toktx 4.4.2, the §3.7 ladder, the lock/digest artifact rows
// ---------------------------------------------------------------------------
function probeToktx() {
  const probe = spawnSync('toktx', ['--version'], { encoding: 'utf8' });
  const out = `${probe.stdout ?? ''}${probe.stderr ?? ''}`;
  if (probe.error !== undefined) {
    throw new Error(
      `import: toktx not found — install KTX-Software ${TOKTX_VERSION} (toktx on PATH); CI never encodes, only the maintainer does`,
    );
  }
  if (!out.includes(TOKTX_VERSION)) {
    throw new Error(
      `import: the law pins toktx ${TOKTX_VERSION}, found "${(out.trim().split('\n')[0] ?? '').trim()}"`,
    );
  }
}

function runToktx(out, input, qlevel) {
  execFileSync('toktx', [...TOKTX_ARGS(qlevel), out, input], { stdio: 'inherit' });
}

function encode() {
  probeToktx();
  const base = join(OUT_DIR, 'level-0.png');
  if (!existsSync(base)) throw new Error(`import: ${base} missing — run gallery:compose first`);
  const tmp = join(OUT_DIR, 'atlas-encode.tmp.ktx2');
  let accepted = null;
  for (const qlevel of QLEVEL_LADDER) {
    runToktx(tmp, base, qlevel);
    const bytes = statSync(tmp).size;
    console.log(`encode: qlevel ${qlevel} → ${bytes} B (fence ${ATLAS_BYTES_MAX})`);
    if (bytes <= ATLAS_BYTES_MAX) {
      accepted = { bytes, qlevel };
      break;
    }
  }
  if (accepted === null) {
    throw new Error(
      `import: the atlas exceeds ${ATLAS_BYTES_MAX} B even at qlevel ${QLEVEL_LADDER[QLEVEL_LADDER.length - 1]} — stop and report (owner decision, no silent loosening)`,
    );
  }
  mkdirSync(dirname(KTX2_PATH), { recursive: true });
  rmSync(KTX2_PATH, { force: true });
  renameSync(tmp, KTX2_PATH);
  const artifact = {
    bytes: statSync(KTX2_PATH).size,
    height: ATLAS_SIZE_PX,
    levels: MIP_LEVELS,
    qlevel: accepted.qlevel,
    sha256: sha256(readFileSync(KTX2_PATH)),
    width: ATLAS_SIZE_PX,
  };
  updateDigest('artifact', { bytes: artifact.bytes, sha256: artifact.sha256 });
  if (existsSync(LOCK_PATH)) {
    const lock = readJson(LOCK_PATH);
    lock.artifact = artifact;
    lock.toolchain.flags = TOKTX_ARGS(accepted.qlevel).join(' ');
    writeFileSync(LOCK_PATH, canonicalJson(lock), 'utf8');
  }
  console.log(
    `encode: ${KTX2_PATH} ${artifact.bytes} B sha256 ${artifact.sha256} (qlevel ${artifact.qlevel}); next: pnpm asset:manifest military-gallery`,
  );
}

// ---------------------------------------------------------------------------
// paint-missing — the delta lineage mode (the §4 repo law "assets are code" applied to a
// delta state: the committed ktx2 was composed before some sources were locked+cached, so
// its cells for those keys carry the law's missing-source umber placeholder; this mode IS
// the committed script that regenerates the delta artifact from the committed atlas + the
// lock + the cache, where the canonical full compose cannot run — the cache is incomplete).
//
// The algorithm (each step deterministic, no lists, no heuristics):
// 1. decode the committed ktx2's mip 0 to 3072² RGBA — tools/probes/mg-ktx2-mip0.mjs, the
//    app's own KTX2Loader path at texel-exact 1:1 (the mg-lm-plate mechanics, the vertical
//    flip + colour transforms neutralized; its PNG reads the stored codes).
// 2. the target set derives WITHOUT lists: for every roster painted/silk frame whose key
//    has an atlas.lock.json entry AND whose source file exists in the cache, the law's
//    missing-source umber pattern for that cell (paintAtlas' null-tile path — the pattern
//    is a pure function of the atlas cell index, which is what the placeholder painter
//    painted) is compared with the decoded cell. MATCH_TOL codes per channel apply to the
//    cell's channel MEANS — documented calibration (2026-11-30, the committed artifact):
//    the ETC1S clevel-1 encode's own block quantisation moves a flat umber cell's mean by
//    up to 3.06 codes under ANY decode (the GPU ETC1 hardware decode and `ktx extract`
//    agree to the third decimal), so the first-guess ≤2 can never hold; 8 keeps a 2.6×
//    margin over that worst guaranteed-neutral cell and sits 1.8× under the weakest real
//    portrait (14.28, slot 186). A match = the cell is the placeholder → repaint it from
//    the cached source through compose's own painting path (imageTileFromLock); no match =
//    real content → untouched. Per-cell verdicts print.
// 3. write the patched level set exactly as compose does (writeLevelPngs), re-encode with
//    the encode step's own toktx invocation (encode() — the §3.7 ladder + digest/lock
//    re-pin), re-pin the manifest's atlas row (asset:manifest's row shape), and nothing
//    else. ATTRIBUTIONS.md is never touched (the sources are already lock entries).
// A run that finds no placeholder cell is a byte-level no-op: the committed artifact and
// its pins stay exactly as they are.
// ---------------------------------------------------------------------------

/** The mip-0 decode instrument beside mg-lm-plate.mjs (3072², texel-exact, stored codes). */
const MIP0_DECODE_HELPER = join(ROOT, 'tools', 'probes', 'mg-ktx2-mip0.mjs');
const MIP0_DECODE_PNG = join(OUT_DIR, 'delta-mip0-decode.png');
/** The documented decode/encode round-trip tolerance: ≤ MATCH_TOL codes per channel on the
 * cell means. Calibrated on the committed artifact's guaranteed-neutral cells (worst 3.06 —
 * the clevel-1 encode's block quantisation) and its weakest real portrait (14.28); see the
 * stage comment above. */
const MATCH_TOL = 8;
/** toktx's local install beside the repo (the DEC-016 pin 4.4.2) — a PATH fallback. */
const TOKTX_FALLBACK_BIN = join(ROOT, '..', 'ktx-4.4.2', 'bin');

/** Atlas cell rect for one slot (atlas-law cellRect at edge 1 — the grid law's constants). */
function cellRectOf(slot) {
  return {
    x: (slot % ATLAS_COLUMNS) * SLOT_W_PX,
    y: Math.floor(slot / ATLAS_COLUMNS) * SLOT_H_PX,
    w: SLOT_W_PX,
    h: SLOT_H_PX,
  };
}

/** Max |mean(per-channel)| difference between two atlas buffers' cells (the MATCH_TOL rule). */
function cellMeanDiff(a, b, rect) {
  const sums = [0, 0, 0];
  let n = 0;
  for (let ly = 0; ly < rect.h; ly += 1) {
    for (let lx = 0; lx < rect.w; lx += 1) {
      const o = ((rect.y + ly) * ATLAS_SIZE_PX + rect.x + lx) * 4;
      sums[0] += a[o] - b[o];
      sums[1] += a[o + 1] - b[o + 1];
      sums[2] += a[o + 2] - b[o + 2];
      n += 1;
    }
  }
  return Math.max(Math.abs(sums[0] / n), Math.abs(sums[1] / n), Math.abs(sums[2] / n));
}

/** The per-channel mean of one cell rect in an RGBA atlas buffer (the verdict prints). */
function cellMeans(buf, rect) {
  const sums = [0, 0, 0];
  let n = 0;
  for (let ly = 0; ly < rect.h; ly += 1) {
    for (let lx = 0; lx < rect.w; lx += 1) {
      const o = ((rect.y + ly) * ATLAS_SIZE_PX + rect.x + lx) * 4;
      sums[0] += buf[o];
      sums[1] += buf[o + 1];
      sums[2] += buf[o + 2];
      n += 1;
    }
  }
  return [sums[0] / n, sums[1] / n, sums[2] / n];
}

/** Copy one cell rect (the band law's full 144×180 footprint) from src into dst. */
function copyCellRect(dst, src, rect) {
  for (let ly = 0; ly < rect.h; ly += 1) {
    const o = ((rect.y + ly) * ATLAS_SIZE_PX + rect.x) * 4;
    dst.set(src.subarray(o, o + rect.w * 4), o);
  }
}

function runMip0Decode() {
  const run = spawnSync(
    process.execPath,
    [MIP0_DECODE_HELPER, KTX2_PATH, MIP0_DECODE_PNG, String(ATLAS_SIZE_PX)],
    {
      cwd: ROOT,
      stdio: 'inherit',
    },
  );
  if (run.status !== 0) {
    throw new Error('import: the mip-0 decode failed — see the helper output above');
  }
  const decoded = decodePng(readFileSync(MIP0_DECODE_PNG));
  if (decoded.width !== ATLAS_SIZE_PX || decoded.height !== ATLAS_SIZE_PX) {
    throw new Error(
      `import: the mip-0 decode is ${decoded.width}×${decoded.height}, want ${ATLAS_SIZE_PX}²`,
    );
  }
  return decoded.data;
}

/** The local toktx fallback (the brief's known install) — probe, then prepend to PATH. */
function ensureToktxOnPath() {
  const probe = spawnSync('toktx', ['--version'], { encoding: 'utf8' });
  if (probe.error === undefined) return;
  const dir = process.env.H3D_TOKTX_BIN ?? TOKTX_FALLBACK_BIN;
  if (!existsSync(join(dir, 'toktx.exe'))) {
    throw new Error(
      `import: toktx not found — install KTX-Software ${TOKTX_VERSION} or set H3D_TOKTX_BIN`,
    );
  }
  process.env.PATH = `${dir}${delimiter}${process.env.PATH ?? ''}`;
  process.env.Path = process.env.PATH;
}

/** The atlas row in the room manifest (asset:manifest's row shape) — bytes + sha256 re-pin. */
function rePinManifestRow(artifact) {
  const manifest = readJson(MANIFEST_PATH);
  const row = manifest.files.find((f) => f.path === 'tex/military-gallery-portraits.ktx2');
  if (row === undefined) {
    throw new Error('import: the room manifest has no atlas row — run pnpm asset:manifest');
  }
  const before = { bytes: row.bytes, sha256: row.sha256 };
  row.bytes = artifact.bytes;
  row.sha256 = artifact.sha256;
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return before;
}

async function paintMissing() {
  if (!existsSync(LOCK_PATH)) {
    throw new Error('import: paint-missing needs atlas.lock.json — run gallery:lock first');
  }
  if (!existsSync(KTX2_PATH)) {
    throw new Error('import: paint-missing needs the committed ktx2 — nothing to paint from');
  }
  // Lineage guard: the on-disk artifact must be exactly the pinned committed bytes, or the
  // delta's input is not the artifact the pins describe.
  const committedSha = sha256(readFileSync(KTX2_PATH));
  const digest = existsSync(DIGEST_PATH) ? readJson(DIGEST_PATH) : {};
  const lock = readJson(LOCK_PATH);
  if (digest.artifact?.sha256 !== committedSha || lock.artifact?.sha256 !== committedSha) {
    throw new Error(
      'import: the on-disk ktx2 does not match the digest/lock artifact pins — the lineage ' +
        'is broken; re-run the canonical compose+encode from the full cache instead',
    );
  }
  const roster = readJson(ROSTER_PATH);

  // 1. the committed atlas's mip 0, texel-exact.
  const decoded = runMip0Decode();
  // 2. the law's missing-source umber pattern for every cell (paintAtlas' null-tile path —
  //    the same neutralShade(standInParams(slot)) the placeholder cells were painted with).
  const neutralAtlas = paintAtlas({ tiles: () => null });
  // Calibration gate: the guaranteed-neutral cells (spares + the missing slot) must sit
  // within MATCH_TOL of the law's pattern in the decode, or no verdict can be trusted.
  const roles = slotRoles();
  for (const [slot, role] of roles.entries()) {
    if (role !== 'spare' && slot !== MISSING_SLOT) continue;
    const diff = cellMeanDiff(decoded, neutralAtlas, cellRectOf(slot));
    if (diff > MATCH_TOL) {
      throw new Error(
        `import: paint-missing calibration failed at ${role} cell ${slot} — the decode sits ` +
          `${diff.toFixed(2)} codes from the law's neutral pattern (> ${MATCH_TOL}); the ` +
          'round-trip tolerance does not hold for this artifact',
      );
    }
  }

  // The candidates and their verdicts. Silk keys never carry lock entries (the lock law
  // skips silk), so silk frames self-exclude — the list-free gate is the lock + the cache.
  const matched = [];
  let untouched = 0;
  for (const frame of roster.frames) {
    if (frame.kind === 'monarch') continue;
    const entry = lock.entries[frame.key];
    if (entry === undefined || !existsSync(cacheImagePath(entry))) continue;
    const slot = smallRankToSlot(frame.rank);
    const diff = cellMeanDiff(decoded, neutralAtlas, cellRectOf(slot));
    if (diff <= MATCH_TOL) {
      matched.push({ diff: +diff.toFixed(3), entry, frame, slot });
    } else {
      untouched += 1;
      console.log(
        `paint-missing: real content → untouched  slot ${slot}  ${frame.key}  (${diff.toFixed(2)} codes)`,
      );
    }
  }
  if (matched.length === 0) {
    console.log(
      `paint-missing: no placeholder cells found (${untouched} candidate cell(s) all carry ` +
        'real content) — the committed atlas is fully painted; nothing re-encoded, the pins ' +
        'stay as they are',
    );
    return;
  }
  for (const m of matched) {
    console.log(
      `paint-missing: PLACEHOLDER → repaint  slot ${m.slot}  ${m.frame.key}  (${m.diff} codes)`,
    );
  }

  // 3. repaint through compose's own painting path: paintAtlas with the matched slots'
  //    image tiles, the null-tile law everywhere else; then the matched cell rects move
  //    into the decoded buffer (everything else keeps its committed pixels).
  const matchedBySlot = new Map(matched.map((m) => [m.slot, m]));
  const bytesBySlot = new Map();
  const patched = paintAtlas({
    tiles: (slot, rect) => {
      const m = matchedBySlot.get(slot);
      if (m === undefined) return null;
      let bytes = bytesBySlot.get(m.frame.key);
      if (bytes === undefined) {
        bytes = readFileSync(cacheImagePath(m.entry));
        bytesBySlot.set(m.frame.key, bytes);
      }
      return imageTileFromLock(m.frame.key, m.entry, rect, bytes);
    },
  });
  for (const m of matched) copyCellRect(decoded, patched, cellRectOf(m.slot));

  // 4. the compose output convention + the canonical encode step (the ladder, the digest
  //    and lock artifact re-pins ride encode() verbatim).
  writeLevelPngs(decoded);
  ensureToktxOnPath();
  encode();
  // 5. the manifest's atlas row (the asset:manifest shape); nothing else, never ATTRIBUTIONS.
  const ktx2 = readFileSync(KTX2_PATH);
  const before = rePinManifestRow({ bytes: ktx2.length, sha256: sha256(ktx2) });
  // 6. the summary.
  console.log(
    `paint-missing: repainted ${matched.length} cell(s), ${untouched} real cell(s) untouched; ` +
      `ktx2 ${ktx2.length} B of ${ATLAS_BYTES_MAX} fence`,
  );
  console.log(
    `paint-missing: digest.artifact → ${digest.artifact.sha256.slice(0, 8)}…→` +
      `${sha256(ktx2).slice(0, 8)}…; manifest row ${before.bytes} → ${ktx2.length} B`,
  );
}

// ---------------------------------------------------------------------------
// paint-silk — the silk-portraits delta mode (the owner's 2026-11-30 ruling, two beats:
// the «чёрные» silk frames remedy — the brightness dial — then «can't we just put random
// pictures of generals there»: the silk panels carry the OMITTED SITTERS' PD portraits
// (roster.json's omitted 12 + one approved repeat — Багратион's Dawe on two frames)). The
// stage repaints every roster silk cell FROM ITS LOCKED SOURCE through compose's own
// painting path (imageTileFromLock); the silk-*/procedural tile leaves the painted cells
// entirely (it stays as the ge-less fallback and the CI's mock look). The mechanism is
// paint-missing's with the target set being the roster's 13 silk slots (silkSlotsOfRoster
// — a law-fact, not a list).
//
// 1-2. the same texel-exact mip-0 decode; the per-cell verdict prints the decoded (old)
//      means and the new painter's means; a slot with no locked source stays silk and
//      reports (the honest-hunt remainder).
// 3-5. writeLevelPngs + encode() (the §3.7 ladder + the digest/lock artifact re-pins) +
//      rePinManifestRow, exactly as paint-missing does; the digest's mock row is re-pinned
//      too (the silk keys' change moves the mock's noise seeds), and nothing else is
//      touched. ATTRIBUTIONS.md regenerates via gallery:attrib (the lock entries).
// A second run is a byte-level no-op by construction (the painter is deterministic): the
// ktx2's sha256 prints on every run for the ×2 check.
// ---------------------------------------------------------------------------
async function paintSilk() {
  if (!existsSync(KTX2_PATH)) {
    throw new Error('import: paint-silk needs the committed ktx2 — nothing to paint from');
  }
  // Lineage guard: the on-disk artifact must be exactly the pinned committed bytes.
  const committedSha = sha256(readFileSync(KTX2_PATH));
  const digest = existsSync(DIGEST_PATH) ? readJson(DIGEST_PATH) : {};
  const lock = readJson(LOCK_PATH);
  if (digest.artifact?.sha256 !== committedSha || lock.artifact?.sha256 !== committedSha) {
    throw new Error(
      'import: the on-disk ktx2 does not match the digest/lock artifact pins — the lineage ' +
        'is broken; re-run the canonical compose+encode from the full cache instead',
    );
  }
  const roster = readJson(ROSTER_PATH);
  const silkBySlot = silkSlotsOfRoster(roster);
  if (silkBySlot.size !== SILK_COUNT) {
    throw new Error(
      `import: paint-silk expects ${SILK_COUNT} silk frames, the roster gives ${silkBySlot.size}`,
    );
  }

  // 1. the committed atlas's mip 0, texel-exact.
  const decoded = runMip0Decode();

  // 2. the new painter: the roster's silk slots paint FROM THEIR SOURCES through compose's
  //    own painting path (the owner's 2026-11-30 ruling: the omitted sitters' portraits on
  //    the silk panels — the procedural tile leaves the cells entirely); the tone/crop
  //    compute on the fly from the cache metas (deterministic). A silk slot with no cached
  //    source keeps the procedural tile (the step-6 fallback: an unhunted source stays
  //    silk, reported).
  const hangTitleOf = new Map();
  for (const f of normalizedHangRows(readJson(HANG_PATH))) {
    if (f.commonsTitle) hangTitleOf.set(f.key, f.commonsTitle);
  }
  const cacheMetas = readJson(join(CACHE_DIR, 'meta.json'));
  const cache = new Map();
  const imageSlots = new Set();
  const patched = paintAtlas({
    tiles: (slot, rect) => {
      const silkKey = silkBySlot.get(slot);
      if (silkKey === undefined) return null;
      const meta = hangTitleOf.get(silkKey) !== undefined ? cacheMetas[silkKey] : undefined;
      if (meta === undefined) {
        return { kind: 'silk', key: silkKey };
      }
      let bytes = cache.get(silkKey);
      if (bytes === undefined) {
        bytes = readFileSync(cacheImagePath(meta));
        cache.set(silkKey, bytes);
      }
      imageSlots.add(slot);
      const { crop, tone } = computeToneCrop(bytes, CONTENT_W, CONTENT_H);
      return imageTileFromLock(silkKey, { ...meta, crop, tone }, rect, bytes);
    },
  });

  // The mock digest re-pin (both paths): the mock compose is a pure function of the law +
  // the roster — when the silk frames' key identity changes (the roster's history), the
  // CI's recompute must find the current mock pinned here.
  const rePinMock = () => {
    const mockAtlas = paintAtlas({
      tiles: (slot) => {
        const silkKey = silkBySlot.get(slot);
        return silkKey === undefined ? mockTiles() : { kind: 'silk', key: silkKey };
      },
    });
    updateDigest('mock', {
      pngBytes: encodePng(mockAtlas, ATLAS_SIZE_PX, ATLAS_SIZE_PX).length,
      pngSha256: sha256(encodePng(mockAtlas, ATLAS_SIZE_PX, ATLAS_SIZE_PX)),
      rgbaSha256: sha256(mockAtlas),
    });
  };

  // The no-op gate (the mode's own convention): when every IMAGE-painted silk cell's
  // decoded means sit within MATCH_TOL of the painter's (the ETC1S round-trip's own
  // tolerance), the artifact is already painted — nothing re-encodes, the pins and the
  // bytes stay as they are. Without it a second run would re-encode the first run's decode
  // (a second ETC1S round-trip over the whole atlas) and drift off the lineage.
  let painted = true;
  for (const slot of imageSlots) {
    if (cellMeanDiff(decoded, patched, cellRectOf(slot)) > MATCH_TOL) {
      painted = false;
      break;
    }
  }
  if (painted) {
    console.log(
      `paint-silk: all ${imageSlots.size} image-painted silk cell(s) already carry the ` +
        `painter's output (within the ${MATCH_TOL}-code round-trip tolerance) — nothing ` +
        're-encoded, the artifact and its pins stay as they are',
    );
    rePinMock();
    console.log(`paint-silk: ktx2 ${committedSha}`);
    return;
  }

  // the per-cell verdicts; the silk slots that keep the procedural tile (no locked source
  // — the honest-hunt remainder) print as left-as-is.
  for (const [slot, silkKey] of [...silkBySlot.entries()].sort((a, b) => a[0] - b[0])) {
    if (!imageSlots.has(slot)) {
      console.log(`paint-silk: slot ${slot}  ${silkKey}  NO LOCKED SOURCE — left as-is (silk)`);
      continue;
    }
    const rect = cellRectOf(slot);
    const oldMeans = cellMeans(decoded, rect);
    const newMeans = cellMeans(patched, rect);
    if (!(oldMeans[1] > oldMeans[0] && oldMeans[1] > oldMeans[2])) {
      throw new Error(
        `import: paint-silk cell ${slot} (${silkKey}) does not read as the committed green ` +
          `silk in the decode (means ${oldMeans.map((v) => v.toFixed(1)).join('/')}) — wrong ` +
          'slot or artifact',
      );
    }
    console.log(
      `paint-silk: slot ${slot}  ${silkKey}  decoded ${oldMeans.map((v) => v.toFixed(1)).join('/')} → painted ${newMeans.map((v) => v.toFixed(1)).join('/')}`,
    );
    copyCellRect(decoded, patched, rect);
  }

  // 3-5. the compose output convention + the canonical encode step + the manifest row.
  writeLevelPngs(decoded);
  ensureToktxOnPath();
  encode();
  const ktx2 = readFileSync(KTX2_PATH);
  rePinManifestRow({ bytes: ktx2.length, sha256: sha256(ktx2) });
  rePinMock();
  console.log(
    `paint-silk: repainted ${silkBySlot.size} silk cell(s); ktx2 ${ktx2.length} B of ` +
      `${ATLAS_BYTES_MAX} fence; sha256 ${sha256(ktx2)}`,
  );
}

// ---------------------------------------------------------------------------
// verify — re-read by lock, re-compose, re-encode, byte-compare (§4.1)
// ---------------------------------------------------------------------------
async function verify() {
  if (!existsSync(LOCK_PATH))
    throw new Error('import: nothing to verify — atlas.lock.json does not exist yet');
  const lock = readJson(LOCK_PATH);
  if (lock.artifact === null)
    throw new Error('import: the lock has no artifact row — run gallery:encode');
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  if (pkg.devDependencies['jpeg-js'] !== lock.toolchain['jpeg-js']) {
    throw new Error(
      `import: jpeg-js ${pkg.devDependencies['jpeg-js']} != the lock's ${lock.toolchain['jpeg-js']} — a decoder swap is a re-lock (§4.4)`,
    );
  }
  if (!existsSync(KTX2_PATH) || sha256(readFileSync(KTX2_PATH)) !== lock.artifact.sha256) {
    throw new Error('import: the committed KTX2 does not match the lock — re-run gallery:encode');
  }
  for (const [key, entry] of Object.entries(lock.entries)) {
    const path = cacheImagePath(entry);
    if (!existsSync(path)) throw new Error(`import: ${key} cache miss — re-run gallery:fetch`);
    if (sha256(readFileSync(path)) !== entry.sha256) {
      throw new Error(`import: ${key} source changed upstream — re-lock`);
    }
  }
  // Re-compose from the verified cache and re-encode at the locked qlevel; byte-compare.
  await compose(false);
  const tmp = join(OUT_DIR, 'verify.tmp.ktx2');
  runToktx(tmp, join(OUT_DIR, 'level-0.png'), lock.artifact.qlevel);
  if (!readFileSync(tmp).equals(readFileSync(KTX2_PATH))) {
    throw new Error(
      'import: re-encode differs byte-wise from the committed KTX2 — determinism broken',
    );
  }
  rmSync(tmp, { force: true });
  console.log('verify: cache, compose and encode all reproduce the committed artifact');
}

// ---------------------------------------------------------------------------
// attrib — the ATTRIBUTIONS.md block (§6.5): one line per lock entry
// ---------------------------------------------------------------------------
const WRAP = 100;

function attribLine(key, frame, entry) {
  const ge = `ГЭ-${key.slice(3)}`;
  const title = frame.title ?? frame.sitter ?? key;
  const year = frame.year === undefined ? '' : ` (${frame.year})`;
  return wrapSegments([
    '- 1812 canvases',
    key,
    `${frame.artist ?? 'unknown artist'}, «${title}»${year}, Hermitage ${ge}`,
    `Commons ${entry.commonsTitle}`,
    entry.license,
    `sha256 ${entry.sha256.slice(0, 8)}`,
  ]);
}

/** Greedy wrap over the ·-separated segments at WRAP columns; continuations indent 2 spaces. */
export function wrapSegments(segments) {
  const lines = [];
  let line = '';
  for (const segment of segments) {
    const next = line === '' ? segment : `${line} · ${segment}`;
    if (next.length <= WRAP) {
      line = next;
    } else {
      if (line !== '') lines.push(line);
      line = `  ${segment}`; // a markdown list continuation
    }
  }
  if (line !== '') lines.push(line);
  return lines.join('\n');
}

/** The §6.5 block: the header line, then one line per lock entry, keys sorted. */
export function attribBlock(lock, roster) {
  const entries = lock?.entries ?? {};
  const byKey = new Map((roster?.frames ?? []).map((f) => [f.key, f]));
  const lines = [
    'Military Gallery atlas v2 — source scans are not committed; see tools/gallery/atlas.lock.json',
  ];
  for (const key of Object.keys(entries).sort()) {
    lines.push(attribLine(key, byKey.get(key) ?? {}, entries[key]));
  }
  return lines.join('\n');
}

function attrib() {
  const lock = existsSync(LOCK_PATH) ? readJson(LOCK_PATH) : null;
  const roster = existsSync(ROSTER_PATH) ? readJson(ROSTER_PATH) : null;
  const block = attribBlock(lock, roster);
  let text = readFileSync(ATTRIBUTIONS_PATH, 'utf8');
  if (!text.includes(ATTRIB_BEGIN)) {
    text = `${text.trimEnd()}\n\n## 1812 canvases (atlas v2)\n\n${ATTRIB_BEGIN}\n${ATTRIB_END}\n`;
  }
  const begin = text.indexOf(ATTRIB_BEGIN);
  const end = text.indexOf(ATTRIB_END);
  text = `${text.slice(0, begin + ATTRIB_BEGIN.length)}\n${block}\n${text.slice(end)}`;
  writeFileSync(ATTRIBUTIONS_PATH, text, 'utf8');
  console.log(
    `attrib: ${ATTRIBUTIONS_PATH} block regenerated (${block.split('\n').length - 1} source line(s))`,
  );
}

// ---------------------------------------------------------------------------
// report — the §3.7 cap arithmetic, printed
// ---------------------------------------------------------------------------
function report() {
  const manifest = readJson(MANIFEST_PATH);
  const atlasRow = manifest.files.find((f) => f.path === 'tex/military-gallery-portraits.ktx2');
  const textureBytes = manifest.files
    .filter((f) => f.kind === 'ktx2')
    .reduce((t, f) => t + f.bytes, 0);
  const payloadBytes = manifest.files.reduce((t, f) => t + f.bytes, 0);
  console.log(`report: atlas ${atlasRow?.bytes ?? 0} B of ${ATLAS_BYTES_MAX} B fence`);
  console.log(
    `report: textures ${textureBytes} of ${manifest.budget.textureBytesMax} B; payload ${payloadBytes} of ${manifest.budget.payloadBytesMax} B`,
  );
  if (atlasRow === undefined || atlasRow.bytes > ATLAS_BYTES_MAX) {
    throw new Error('report: the atlas breaches its fence');
  }
  if (
    textureBytes > manifest.budget.textureBytesMax ||
    payloadBytes > manifest.budget.payloadBytesMax
  ) {
    throw new Error('report: budget breach — see the rows above');
  }
}

// ---------------------------------------------------------------------------
// dispatch — the pipeline runs only when invoked as main (the tests import the helpers)
// ---------------------------------------------------------------------------
function all() {
  transcribe();
  // fetch → lock need the network + the owner's reviewed transcription; `all` is the
  // maintainer's full pass (§4.1), never CI.
  return fetchAll()
    .then(lockAll)
    .then(() => compose(process.argv.includes('--mock')))
    .then(encode)
    .then(attrib)
    .then(report);
}

const STAGES = {
  all,
  attrib,
  compose: () => compose(process.argv.includes('--mock')),
  encode,
  fetch: fetchAll,
  'fetch-silk': fetchSilk,
  lock: lockAll,
  'paint-missing': paintMissing,
  'paint-silk': paintSilk,
  report,
  transcribe,
  verify,
};

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const stage = process.argv[2];
  const run = STAGES[stage];
  if (run === undefined) {
    console.error(
      `import: unknown stage "${stage}" — one of ${Object.keys(STAGES).sort().join(', ')}`,
    );
    process.exit(1);
  }
  await run();
}
