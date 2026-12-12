// tools/st-george/wall-plate-input.mjs — head 134: the scorer's input binding. Factored as the
// INVERSE of tools/st-george/wall-plate.mjs's actual score-request writer:
//   const request = { version: 1, sourceKey, sources, work: rel(work), tables };
//   request.key = sha256(Buffer.from(text(request)));
// where sources[state] = { name, png, pngSha256, atlas, atlasBytes, atlasSha256 } (paths
// ROOT-relative via rel()) and tables[key] = { version, atlasRes, size, ring, container,
// rung, delta, rows, files } with files[].{state,path,bytes,sha256,rgbSha256}.
// The raw candidate pixels are work/<rung>/plate-<fileState>.rgb — the raw sha is
// files[].rgbSha256, NOT the encoded sha256. nightChandeliers maps to night for FILES only.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const STATES = ['day', 'dusk', 'nightChandeliers'];
const FILE_STATE = { day: 'day', dusk: 'dusk', nightChandeliers: 'night' };
const S = 2048;
const ROOM_DIR = 'public/assets/st-george';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const need = (ok, why) => {
  if (!ok) throw new Error(`wall-plate-input: ${why}`);
};

/** The scorer's raw-descriptor table: rgb[rung][state] = { path, sha256 } (the .rgb twin). */
const rgbDescriptor = (workAbs, key, file) => ({
  path: join(workAbs, key, basename(file.path).replace(/\.webp$/, '.rgb')),
  sha256: file.rgbSha256,
});

/** scoreInputs(request, absoluteRequestPath) — item 1. Rejects stale/mismatched inputs
 * BEFORE any scoring: the committed atlas bytes, the fresh stage PNGs and the row geometry. */
export async function scoreInputs(request, absoluteRequestPath) {
  need(isAbsolute(absoluteRequestPath), 'the request path must be absolute');
  need(request && request.version === 1, 'request version');
  need(typeof request.sourceKey === 'string' && request.sourceKey.length === 64, 'sourceKey');
  need(
    request.sources &&
      STATES.every((s) => request.sources[s]) &&
      Object.keys(request.sources).length === STATES.length,
    'missing/duplicate states in sources',
  );
  need(typeof request.work === 'string' && !isAbsolute(request.work), 'work must be ROOT-relative');
  const workAbs = resolve(ROOT, request.work);
  need(existsSync(workAbs), `work dir missing ${workAbs}`);
  need(request.tables && typeof request.tables === 'object', 'tables missing');

  // The committed atlas rebind (132's own check): manifest bytes + sha per state.
  const manifest = JSON.parse(readFileSync(join(ROOT, ROOM_DIR, 'manifest.json'), 'utf8'));
  const states = {};
  for (const s of STATES) {
    const src = request.sources[s];
    need(src && typeof src.name === 'string' && src.name === FILE_STATE[s], `sources[${s}].name`);
    const atlasAbs = resolve(ROOT, src.atlas);
    const pngAbs = resolve(ROOT, src.png);
    need(isAbsolute(atlasAbs) && isAbsolute(pngAbs), `unresolved paths for ${s}`);
    const atlasBytes = statSync(atlasAbs).size;
    need(
      atlasBytes === src.atlasBytes &&
        atlasBytes === manifest.files.find((f) => f.path === `lm/${FILE_STATE[s]}.ktx2`)?.bytes,
      `atlas length drift ${s}`,
    );
    const atlas = readFileSync(atlasAbs);
    need(sha256(atlas) === src.atlasSha256, `atlas hash drift ${s}`);
    need(
      sha256(atlas) === manifest.files.find((f) => f.path === `lm/${FILE_STATE[s]}.ktx2`)?.sha256,
      `atlas ≠ committed manifest ${s}`,
    );
    const png = readFileSync(pngAbs);
    need(sha256(png) === src.pngSha256, `stage png hash drift ${s}`);
    // the fresh stage's own summary (132's check: res 2048, the lm png row present)
    const stageDir = join(
      ROOT,
      'node_modules/.cache/zimny-asset-stage/st-george',
      `bake-${FILE_STATE[s]}`,
    );
    const summary = JSON.parse(readFileSync(join(stageDir, 'summary.json'), 'utf8'));
    need(
      !summary.preview &&
        summary.res === S &&
        summary.files.some((f) => f.rel === `lm/${FILE_STATE[s]}.png`),
      `stage summary ${s}`,
    );
    states[s] = {
      atlas: { path: atlasAbs, sha256: src.atlasSha256 },
      png: { path: pngAbs, sha256: src.pngSha256 },
    };
  }

  // The table + candidate geometry: duplicate ids, ownership, class/slot, the rgb twins.
  const rgb = {};
  const table = {};
  for (const [key, t] of Object.entries(request.tables)) {
    need(t.version === 1 && t.atlasRes === S && Array.isArray(t.rows), `table ${key} shape`);
    const ids = new Set();
    const boxes = [];
    for (const r of t.rows) {
      need(!ids.has(r.id), `duplicate row id ${r.id}`);
      ids.add(r.id);
      need(r.class === 'walls' && r.slot === 'wall-marble', `wrong class/slot ${r.id}`);
      need(
        Array.isArray(r.lo) &&
          Array.isArray(r.hi) &&
          Array.isArray(r.d) &&
          r.lo.length === 2 &&
          r.hi.length === 2 &&
          r.d.length === 2,
        `row shape ${r.id}`,
      );
      boxes.push([r.lo[0], r.lo[1], r.hi[0], r.hi[1]]);
      const [dx, dy] = r.d;
      need(
        r.lo[0] + dx >= 0 &&
          r.lo[1] + dy >= 0 &&
          r.hi[0] + dx < (t.size?.[0] ?? 0) &&
          r.hi[1] + dy < (t.size?.[1] ?? 0),
        `candidate geometry ${r.id}`,
      );
    }
    // non-disjoint ownership: the pick boxes (lo..hi centres) must stay pairwise clear
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [ax, ay, ax2, ay2] = boxes[i];
        const [bx, by, bx2, by2] = boxes[j];
        need(Math.max(ax - bx2, bx - ax2, ay - by2, by - ay2) > 0, `overlapping rows ${i}/${j}`);
      }
    table[key] = { size: t.size, rows: t.rows };
    rgb[key] = Object.fromEntries(
      STATES.map((s) => {
        const file = t.files.find(
          (f) => f.state === s || (s === 'nightChandeliers' && f.state === 'night'),
        );
        need(file, `missing candidate file for ${s} in ${key}`);
        const desc = rgbDescriptor(workAbs, key, file);
        need(existsSync(desc.path), `missing rgb twin ${desc.path}`);
        const raw = readFileSync(desc.path);
        need(sha256(raw) === desc.sha256, `rgb twin hash mismatch ${desc.path}`);
        need(raw.length === 3 * t.size[0] * t.size[1], `rgb twin size ${desc.path}`);
        // the encoded candidate bytes beside it (132's descriptor: the encoded sha)
        const encoded = join(workAbs, key, basename(file.path));
        need(existsSync(encoded), `missing encoded candidate ${encoded}`);
        need(sha256(readFileSync(encoded)) === file.sha256, `encoded hash mismatch ${encoded}`);
        return [s, { ...desc, bytes: raw.length }];
      }),
    );
  }
  // The plan's single geometry table: every rung's table carries the SAME size and rows —
  // verify that here and return one {size, rows} in 132 form (the wiring's plan shape).
  const first = Object.entries(request.tables)[0];
  for (const [key, t] of Object.entries(request.tables)) {
    need(
      JSON.stringify(t.size) === JSON.stringify(first[1].size) &&
        JSON.stringify(t.rows) === JSON.stringify(first[1].rows),
      `candidate geometry drift at ${key}`,
    );
  }
  return {
    table: { size: first[1].size, rows: first[1].rows },
    states,
    rgb,
  };
}

/** The PIL decode driver (132's own decode path): open each installed file, verify the
 * container, write a packed top-down RGB (no stride) temp file, print the sha of the whole
 * canvas. One JSON line per input. */
const DECODE_PY = `import sys,json,hashlib,struct
from pathlib import Path
from PIL import Image
out=[]
for arg in json.load(sys.stdin):
    p=Path(arg['path']); b=p.read_bytes()
    if arg['container']=='webp':
        n=int.from_bytes(b[16:20],'little')
        assert b[:4]==b'RIFF' and int.from_bytes(b[4:8],'little')==len(b)-8 and b[8:16]==b'WEBPVP8L' and b[20]==47 and len(b)==20+n+(n&1)
    else:
        i=8; tags=[]
        assert b[:8]==bytes.fromhex('89504e470d0a1a0a') and b[24:29]==bytes([8,2,0,0,0])
        while i<len(b):
            ln=struct.unpack_from('>I',b,i)[0]; tags.append(b[i+4:i+8]); i+=12+ln
        assert i==len(b) and tags[0]==b'IHDR' and set(tags[1:-1])=={b'IDAT'} and tags[-1]==b'IEND'
    im=Image.open(p); im.load()
    assert im.mode=='RGB' and (im.width,im.height)==(arg['w'],arg['h']), (p,im.mode,im.size)
    rgb=im.tobytes()
    outPath=Path(arg['out']); outPath.write_bytes(rgb)
    out.append({'path':str(p),'rgb':str(outPath),'rgbSha256':hashlib.sha256(rgb).hexdigest(),'w':im.width,'h':im.height})
print(json.dumps(out))`;

/** installedInputs(table, stageRoot) — item 5: bind the installed set, decode it anew with
 * 132's PIL decode into fresh temporary packed RGB paths, hash whole canvases against the
 * table's files, return the same plan shape with rgb[table.rung] only. Never reads a work
 * directory; cleans its temporaries in finally. */
export async function installedInputs(table, stageRoot) {
  const manifest = JSON.parse(readFileSync(join(ROOT, ROOM_DIR, 'manifest.json'), 'utf8'));
  const states = {};
  for (const s of STATES) {
    const fileState = FILE_STATE[s];
    const atlasAbs = join(ROOT, ROOM_DIR, 'lm', `${fileState}.ktx2`);
    const pngAbs = join(stageRoot, `bake-${fileState}`, 'lm', `${fileState}.png`);
    need(existsSync(pngAbs), `missing stage png ${pngAbs}`);
    const atlas = readFileSync(atlasAbs);
    const row = manifest.files.find((f) => f.path === `lm/${fileState}.ktx2`);
    need(row && row.bytes === atlas.length && row.sha256 === sha256(atlas), `installed atlas ${s}`);
    states[s] = {
      atlas: { path: atlasAbs, sha256: row.sha256 },
      png: { path: pngAbs, sha256: sha256(readFileSync(pngAbs)) },
    };
  }
  const tmp = mkdtempSync(join(ROOT, 'node_modules/.cache', 'wall-plate-installed-'));
  try {
    const args = table.files.map((f) => ({
      path: join(ROOT, ROOM_DIR, f.path),
      container: table.container,
      w: table.size[0],
      h: table.size[1],
      out: join(tmp, `${basename(f.path)}.rgb`),
    }));
    for (const a of args)
      need(
        existsSync(a.path) &&
          statSync(a.path).size ===
            table.files.find((f) => f.path.endsWith(basename(a.path)))?.bytes,
        `installed plate length mismatch ${a.path}`,
      );
    const decoded = JSON.parse(
      execFileSync('python3', ['-c', DECODE_PY], {
        cwd: ROOT,
        input: JSON.stringify(args),
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      }),
    );
    const rgb = {
      [table.rung]: Object.fromEntries(
        STATES.map((s) => {
          const fileState = s === 'nightChandeliers' ? 'night' : s;
          const d = decoded.find((x) => x.path.endsWith(`plate-${fileState}.${table.container}`));
          need(d, `installed decode missing ${s}`);
          const file = table.files.find(
            (f) => f.state === s || (s === 'nightChandeliers' && f.state === 'night'),
          );
          need(d.rgbSha256 === file.rgbSha256, `installed decode hash ≠ table ${s}`);
          need(
            sha256(readFileSync(d.rgb)) === file.rgbSha256 &&
              readFileSync(d.rgb).length === 3 * table.size[0] * table.size[1],
            `installed rgb ${s}`,
          );
          return [
            s,
            { path: d.rgb, sha256: file.rgbSha256, bytes: 3 * table.size[0] * table.size[1] },
          ];
        }),
      ),
    };
    // the temporaries stay alive for the consumer (scoreRungs reads the rgb paths after
    // this returns); the caller cleans them via cleanupInstalledInputs in its own finally.
    return {
      table: { size: table.size, rows: table.rows, atlasRes: table.atlasRes },
      states,
      rgb,
      tmp,
    };
  } catch (error) {
    rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
}

/** The consumer-side cleanup for the installed decode's temporary packed RGB paths. */
export function cleanupInstalledInputs(plan) {
  if (plan?.tmp) rmSync(plan.tmp, { recursive: true, force: true });
}
