import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import {
  BLENDS,
  decodeBlend,
  gridSteps,
  localizationFromPhases,
  pct,
  plateTerraces,
  residualSample,
} from '../probes/sg-wall-metrics.mjs';
import { decodeKtx2, loadBasis } from './lm-probe.mjs';
import { scoreInputs } from './wall-plate-input.mjs';

const STATES = ['day', 'dusk', 'nightChandeliers'];
const RUNGS = ['R1', 'R2-d1', 'R2-d2', 'R2-d3'];
const S = 2048;
function need(ok, why) {
  if (!ok) throw new Error(`wall-plate-score: ${why}`);
}
function bytes({ path, sha256 }, length) {
  need(isAbsolute(path), `unresolved input ${path}`);
  const b = readFileSync(path);
  need(length === undefined || b.length === length, `bad length ${path}`);
  need(createHash('sha256').update(b).digest('hex') === sha256, `hash mismatch ${path}`);
  return b;
}

export { crop, views };

function views() {
  const path = new URL('../../public/assets/st-george/manifest.json', import.meta.url);
  const wp = JSON.parse(readFileSync(path, 'utf8')).lightmaps.intensity;
  const eff = Object.fromEntries(STATES.map((s) => [s, wp[s] * 2]));
  need(
    STATES.every((s) => Number.isFinite(eff[s]) && eff[s] > 0),
    'bad white points',
  );
  const out = STATES.map((a) => ({ id: a, a, b: null, wA: 1, wB: 0 }));
  for (const id of ['dim', 'bright']) {
    const spec = BLENDS.find((v) => v.id === id);
    const v = decodeBlend(spec.lmi, spec.lmScale, eff);
    need(v && v.a === spec.a && v.b === spec.b && v.wB > 0, `blend drift ${id}`);
    out.push({ id, ...v });
  }
  return out;
}
function crop(row, view, src, rgb, W, H) {
  const box = [...row.lo, ...row.hi].map((x) => x - 0.5);
  const [x0, y0, x1, y1] = box,
    [dx, dy] = row.d;
  const w = x1 - x0 + 1,
    h = y1 - y0 + 1;
  need([...box, dx, dy].every(Number.isInteger) && w > 0 && h > 0, row.id);
  need(x0 >= 0 && y0 >= 0 && x1 < S && y1 < S, `atlas bounds ${row.id}`);
  need(x0 + dx >= 0 && y0 + dy >= 0 && x1 + dx < W && y1 + dy < H, `plate bounds ${row.id}`);
  const { a, wA, wB } = view,
    b = view.b ?? a;
  const A = src[a],
    B = src[b],
    P = rgb[a],
    Q = rgb[b];
  const mix = (u, v) => (u === v && wA + wB === 1 ? u : wA * u + wB * v);
  const alloc = () => new Float64Array(3 * w * h);
  const stage = alloc(),
    stock = alloc(),
    plate = alloc(),
    before = alloc(),
    after = alloc();
  let k = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = 4 * (y * S + x),
        j = 3 * ((y + dy) * W + x + dx);
      for (let c = 0; c < 3; c++, k++) {
        const s = A.stage[i + c],
          t = B.stage[i + c],
          u = A.stock[i + c],
          v = B.stock[i + c];
        stage[k] = mix(s, t);
        stock[k] = mix(u, v);
        plate[k] = mix(P[j + c], Q[j + c]);
        // Subtract the two compositions in a common origin, before abs/ranking.
        // Subtracting two large rounded sums can turn an exact one-code tie into >1.
        before[k] = mix(u - s, v - t);
        after[k] = mix(P[j + c] - s, Q[j + c] - t);
      }
    }
  return { row, box, w, h, stage, stock, plate, before, after };
}
function localization(crops, field) {
  const result = localizationFromPhases((dx, dy) => {
    let sum = 0,
      count = 0;
    for (const c of crops) {
      const [x0, y0] = c.box,
        D = c[field];
      const get = (x, y) => {
        const i = 3 * ((y - y0) * c.w + x - x0);
        return [D[i], D[i + 1], D[i + 2]];
      };
      for (const step of gridSteps(get, c.box, dx, dy)) {
        sum += step;
        count++;
      }
    }
    need(count > 0 && Number.isFinite(sum), `missing grid evidence ${dx},${dy}`);
    return sum / count;
  });
  need(Number.isFinite(result.ratio), 'invalid localization');
  return result.ratio;
}
const ranks = (a) => ({ p50: pct(a, 0.5), p99: pct(a, 0.99) });
export function summarize(crops, field, grid = true) {
  const all = new Float64Array(crops.reduce((n, c) => n + c.w * c.h, 0));
  const faces = Object.create(null);
  let n = 0,
    max = 0;
  for (const c of crops) {
    const start = n,
      D = c[field];
    need(D.length === 3 * c.w * c.h && !Object.hasOwn(faces, c.row.id), c.row.id);
    for (let i = 0; i < D.length; i += 3) {
      const r = D[i],
        g = D[i + 1],
        b = D[i + 2];
      max = Math.max(max, Math.abs(r), Math.abs(g), Math.abs(b));
      all[n++] = residualSample(r, g, b);
    }
    faces[c.row.id] = ranks(all.subarray(start, n));
  }
  need(n > 0 && n === all.length && Number.isFinite(max) && all.every(Number.isFinite), field);
  const pooled = ranks(all);
  if (grid) pooled.ratio = max === 0 ? null : localization(crops, field);
  return { n, max, pooled, faces };
}
export async function scoreRungs(plan, keys = RUNGS, visit) {
  const { table, states, rgb } = plan,
    [W, H] = table.size;
  const basis = await loadBasis(),
    src = {},
    groups = new Map();
  for (const s of STATES) {
    const png = PNG.sync.read(bytes(states[s].png));
    const atlas = decodeKtx2(basis, bytes(states[s].atlas));
    need(png.width === S && png.height === S && png.depth === 8, `stage ${s}`);
    need(atlas.width === S && atlas.height === S, `atlas ${s}`);
    src[s] = { stage: png.data, stock: atlas.rgba };
  }
  for (const r of table.rows) {
    if (!groups.has(r.class)) groups.set(r.class, []);
    groups.get(r.class).push(r);
  }
  need(groups.has('walls'), 'missing walls');
  const baseline = new Map(),
    rungs = Object.create(null),
    list = views();
  for (const key of keys) {
    const plate = Object.fromEntries(STATES.map((s) => [s, bytes(rgb[key][s], 3 * W * H)]));
    const sheet = Object.create(null);
    rungs[key] = sheet;
    for (const view of list) {
      const block = Object.create(null);
      sheet[view.id] = block;
      for (const [cls, rows] of groups) {
        const crops = rows.map((r) => crop(r, view, src, plate, W, H));
        const id = JSON.stringify([view.id, cls]);
        if (!baseline.has(id)) baseline.set(id, summarize(crops, 'before'));
        const old = baseline.get(id),
          next = summarize(crops, 'after');
        need(old.n === next.n && (cls !== 'walls' || next.n === 211002), id);
        const cells = Object.fromEntries(
          rows.map(({ id }) => [id, { old: old.faces[id], new: next.faces[id] }]),
        );
        const eightBitTerraces = await plateTerraces({ view, cls, crops, plan, key });
        need(eightBitTerraces != null, `missing terraces ${key} ${id}`);
        const row = {
          old: old.pooled,
          new: { max: next.max, ...next.pooled },
          cells,
          eightBitTerraces,
        };
        block[cls] = row;
        if (visit) await visit({ key, view, cls, crops, row, src, plate, table });
      }
    }
  }
  return rungs;
}
/**
 * Head 135 A: the independent centre twin — the exact separable 1,4,1 cubic stencil with
 * replicated edges at an own texel centre. Independent of atlas offsets and of the
 * optimized four-tap decomposition. `bound` is this selection's stored delta; a
 * maxFilteredDelta above it fails loud. Never edits results to fit the bound.
 */
export function centreAudit(crops, bound, emit) {
  let maxFilteredDelta = 0;
  const fields = crops.map(({ row, w, h, stage, plate }) => {
    const smear = new Float64Array(stage.length),
      read = new Float64Array(stage.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 3 * (y * w + x);
        for (let v = -1; v <= 1; v++)
          for (let u = -1; u <= 1; u++) {
            const xx = Math.min(w - 1, Math.max(0, x + u)),
              yy = Math.min(h - 1, Math.max(0, y + v));
            const j = 3 * (yy * w + xx),
              m = (u === 0 ? 4 : 1) * (v === 0 ? 4 : 1);
            for (let c = 0; c < 3; c++) {
              smear[i + c] += m * (stage[j + c] - stage[i + c]);
              read[i + c] += m * (plate[j + c] - stage[i + c]);
            }
          }
      }
    for (let i = 0; i < stage.length; i++) {
      smear[i] /= 36;
      read[i] /= 36;
      maxFilteredDelta = Math.max(maxFilteredDelta, Math.abs(read[i] - smear[i]));
    }
    emit?.(row, smear, read);
    return { row, w, h, smear, read };
  });
  need(
    Number.isFinite(maxFilteredDelta) && maxFilteredDelta <= bound + 1e-9,
    'filtered delta exceeds stored bound',
  );
  return {
    smear: summarize(fields, 'smear', false).pooled,
    read: summarize(fields, 'read', false).pooled,
    maxFilteredDelta,
  };
}
async function main() {
  const [, , flag, path] = process.argv;
  need(
    process.argv.length === 4 && flag === '--request' && isAbsolute(path),
    '--request <absolute-score-request.json>',
  );
  const request = JSON.parse(readFileSync(path, 'utf8'));
  need(request.key != null, 'missing request key');
  const rungs = await scoreRungs(await scoreInputs(request, path));
  process.stdout.write(
    JSON.stringify({ key: request.key, rungs }, (k, v) => {
      need(
        v !== undefined && (typeof v !== 'number' || Number.isFinite(v)),
        `invalid JSON evidence ${k}`,
      );
      return v;
    }) + '\n',
  );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.stack ?? e);
    process.exitCode = 1;
  });
