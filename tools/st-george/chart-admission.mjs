import { throws } from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync as write,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { LM_PLATE_TABLE as wall } from '../../rooms/st-george/lm-plate.table.ts';
import { sgLmRows } from '../common.mjs';
import { chartTap, readSpec } from '../probes/sg-chart-read.mjs';
import {
  id,
  index,
  inputs,
  inventory,
  json,
  live,
  marker,
  names,
  need,
  out,
  requestKey,
  root,
  sha,
  sourceKey,
  sources,
  stage,
  staged,
  states,
  text,
  totals,
  verifyChart,
  webp,
} from './chart-lock.mjs';
import { provePlateTable } from './check-wall-plate.mjs';
import { assertKtx2Header, buildClassMask, decodeKtx2, loadBasis } from './lm-probe.mjs';
import { centreAudit, crop, summarize, views } from './wall-plate-score.mjs';

const cut = join(root, 'probes/st-george/chart-cut/webp'),
  keys = ['R1', 'R2-d1', 'R2-d2', 'R2-d3'],
  N = 2048,
  size = N * N;
const selected = join(out, 'selected.json'),
  scoresPath = join(out, 'scores.json'),
  mapStates = (fn) => Object.fromEntries(states.map((s, i) => [s, fn(s, i)]));
const canonical = (x) =>
  Array.isArray(x)
    ? x.map(canonical)
    : x && typeof x === 'object'
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, canonical(x[k])]),
        )
      : x;
const label = (s) => (s === 'night' ? 'nightChandeliers' : s),
  log = (tag, obj) => console.log(tag, JSON.stringify(obj));
function request() {
  const r = json(join(cut, 'receipt.json')),
    raw = read(join(cut, 'score-request.json')),
    q = JSON.parse(raw),
    { key, requestKey: rk, ...body } = q;
  need(
    r.status === 'MEASURED' &&
      r.picked === null &&
      r.sourceKey === sourceKey &&
      r.requestKey === requestKey &&
      q.version === 2 &&
      q.kind === 'sg-chart' &&
      q.sourceKey === sourceKey,
    '139 identity',
  );
  need(
    (key ?? rk ?? requestKey) === requestKey &&
      [
        sha(raw),
        sha(raw.toString().trimEnd()),
        id(q),
        id(canonical(q)),
        id(body),
        sha(Buffer.from(text({ ...q, key: undefined }))),
        id(canonical(body)),
      ].includes(requestKey),
    'v2 request digest',
  );
  need(
    Object.keys(q.pins).length > 0 &&
      q.proof &&
      q.sources &&
      q.work &&
      Object.keys(q.tables).length === 4 &&
      r.candidates.length === 4,
    'incomplete request',
  );
  for (const [k, p] of Object.entries(q.pins)) {
    const [path, h] = Array.isArray(p) ? p : [p.path ?? p.rel ?? k, p.sha256 ?? p];
    need(sha(read(resolve(root, path))) === h, `139 pin ${path}`);
  }
  const audit = q.proof.nativeAudit ?? r.nativeAudit;
  need(
    audit.decoder === 'pngjs' &&
      audit.canvases === 12 &&
      audit.crops === 15108 &&
      r.proof.ownTexels === 1160652 &&
      r.proof.guardTexels === 0,
    '139 audit',
  );
  return { q, r, rawSha: sha(raw) };
}
function asset(key, f) {
  const d = join(cut, key),
    paths = readdirSync(d, { recursive: true }).filter((p) => basename(p) === basename(f.path));
  need(paths.length === 1, `unique ${key}/${f.path}`);
  return read(join(d, paths[0]));
}
function candidate(q, r, key, delta) {
  const t = q.tables[key] ?? Object.values(q.tables).find((v) => v.delta === delta),
    c = r.candidates.find((v) => v.key === key);
  need(
    t?.sourceKey === sourceKey &&
      [key, key.split('-')[0]].includes(t.rung) &&
      t.delta === delta &&
      t.filterPasses === (delta ? 4 : 0),
    `recipe ${key}`,
  );
  need(
    c &&
      t.files.length === 3 &&
      c.files.length === 3 &&
      ['setSha256', 'rgbSetSha256'].every((k) => /^[0-9a-f]{64}$/.test(t[k]) && t[k] === c[k]),
    `triplet ${key}`,
  );
  const bytes = [],
    files = states.map((state, i) => {
      const f = t.files[i],
        a = c.files[i];
      need(
        label(f.state) === state &&
          label(a.state) === state &&
          f.sha256 === a.sha256 &&
          f.bytes === a.bytes &&
          f.rgbSha256 === a.rgbSha256,
        `ordered file ${state}`,
      );
      bytes.push(asset(key, a));
      return {
        state,
        path: `lm/plate-${names[i]}.webp`,
        kind: 'plate',
        bytes: f.bytes,
        sha256: f.sha256,
        rgbSha256: f.rgbSha256,
      };
    });
  return {
    key,
    delta,
    files,
    bytes,
    table: id(t),
    encoded: id(files.map((f) => [f.state, f.sha256])),
    decoded: id(files.map((f) => [f.state, f.rgbSha256])),
  };
}
export function domains(law, r) {
  // The 139 decision, mirrored 1:1 from the authoritative PY chart block in
  // wall-plate.mjs (after `if chart:`): rows are the closed UV-corner CONTENT boxes —
  // the packed metre origin + the face's RAW span (ext_raw: longest-edge unit vector
  // u, tangent t = n×u, spans with NO minimum clamp), sliver-clamped to the minimal
  // non-empty box; never the min-clamped island shelf (computeRows), which the cut's
  // law retired. The pack (pos) itself uses the min-clamped ext, exactly as the PY's
  // pack loop does, and owner[k] is name() of the LAW GROUP the face belongs to.
  const c = law.lighting.lmChart,
    C = c.canvasM,
    D = c.densityFinalPxPerM,
    minimum = (c.minPx * C) / 1024,
    pad = (c.padPx * C) / 1024;
  need(
    [c.patchCount, C, c.finalRes, D, c.padPx, c.minPx].join() ===
      [1259, 148.60614995162769, 2048, 13.781394650669828, 2, 8].join(),
    'wrong chart law',
  );
  const groups = [],
    walk = (o) => {
      if (Array.isArray(o)) for (const v of o) walk(v);
      else if (o && typeof o === 'object') {
        if (
          Array.isArray(o.instances) &&
          o.instances.some((i) => i && typeof i === 'object' && 'faces' in i)
        )
          groups.push(o);
        else for (const v of Object.values(o)) walk(v);
      }
    };
  walk(law);
  const name = (o) => {
    for (const k of ['id', 'name', 'faceId', 'instanceId', 'classId', 'key'])
      if (typeof o[k] === 'string' && o[k]) return o[k];
    need(false, 'unnamed object');
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    spanAxes = (f) => {
      const v = f.vertices,
        e = v.map((p, i) => v[(i + 1) % v.length].map((x, j) => x - p[j]));
      let longest = e[0],
        len = Math.hypot(longest[0], longest[1], longest[2]);
      for (const x of e) {
        const l = Math.hypot(x[0], x[1], x[2]);
        if (l > len) {
          longest = x;
          len = l;
        }
      }
      const u = longest.map((x) => x / len),
        n = f.normal,
        t = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      return [u, t].map((axis) => {
        const dots = v.map((p) => dot(p, axis));
        return Math.max(...dots) - Math.min(...dots);
      });
    };
  // PY pack loop: keys per name(), patch sorted by (−h, −w, id) first-fit over the
  // free-rect list; pos keeps the CLAMPED (minimum) metre rect; raw spans stay raw.
  const pos = {},
    owner = {},
    raw = {},
    patch = [],
    free = [[pad, pad, C - 2 * pad, C - 2 * pad]];
  for (const g of groups) {
    if (g.lightmap === 'adopted') continue;
    for (const inst of g.instances)
      for (const f of inst.faces) {
        let k = name(f);
        if (!k.includes('/')) k = `${name(inst)}/${k}`;
        need(!(k in owner), `duplicate face ${k}`);
        const [wu, wt] = spanAxes(f);
        raw[k] = [wu, wt];
        const w = Math.max(minimum, wu),
          h = Math.max(minimum, wt);
        owner[k] = name(g);
        patch.push([k, w, h]);
      }
  }
  need(
    patch.length === c.patchCount,
    'incomplete law geometry; do not substitute the gather for proof 1',
  );
  for (const [k, w, h] of [...patch].sort(
    (p, q) => q[2] - p[2] || q[1] - p[1] || (p[0] < q[0] ? -1 : 1),
  )) {
    const a = w + 2 * pad,
      b = h + 2 * pad,
      i = free.findIndex((r) => a <= r[2] && b <= r[3]);
    need(i >= 0, `no shelf for ${k}`);
    const [x, y, rw, rh] = free[i];
    pos[k] = [x + pad, y + pad, w, h];
    free.splice(
      i,
      1,
      ...[
        [x + a, y, rw - a, b],
        [x, y + b, rw, rh - b],
      ].filter((r) => r[2] > 0 && r[3] > 0),
    );
  }
  const snap = ([x, y, w, h]) => [
    Math.floor(x * D + 0.5),
    Math.floor(y * D + 0.5),
    Math.ceil((x + w) * D - 0.5) - 1,
    Math.ceil((y + h) * D - 0.5) - 1,
  ];
  const content = {};
  for (const [k, [x, y]] of Object.entries(pos)) {
    const box = snap([x, y, raw[k][0], raw[k][1]]);
    if (box[2] < box[0]) box[2] = box[0];
    if (box[3] < box[1]) box[3] = box[1];
    content[k] = box;
  }
  const vault = {
    'east-wall/front': [8, 399, 241, 536],
    'north-wall/front': [637, 250, 1283, 387],
    'south-wall/front': [1292, 250, 1939, 387],
    'west-wall/front': [250, 399, 484, 536],
  };
  need(
    Object.entries(vault).every(([k, pin]) => owner[k] === 'walls' && id(content[k]) === id(pin)),
    'law pack / vault metres / pinned indices disagree',
  );
  const ids = Object.keys(pos).sort();
  // PY builds rows in host order — the cut receipt preserves it.
  const rows = r.rows.map((a) => {
    const [x, y, X, Y] = content[a.id];
    return {
      id: a.id,
      d: [0, 0],
      class: owner[a.id],
      domain: [x, y, X, Y],
      lo: [x + 0.5, y + 0.5],
      hi: [X + 0.5, Y + 0.5],
    };
  });
  need(
    id(ids) === id(r.rows.map((a) => a.id).sort()) &&
      readSpec({ hosts: rows, size: N, source: sourceKey }, law, wall).e === 3,
    'domain identity',
  );
  const own = Buffer.alloc(size),
    host = new Map(rows.map((a) => [a.id, a]));
  for (const a of r.rows) {
    const h = host.get(a.id);
    need(
      id(a.domain ?? a.box ?? h.domain) === id(h.domain) && (!a.class || a.class === h.class),
      `cut domain ${a.id}`,
    );
  }
  for (const {
    domain: [l, t, u, v],
  } of rows)
    for (let y = t; y <= v; y++) own.fill(1, N * y + l, N * y + u + 1);
  need(
    own.reduce((n, x) => n + x, 0) === 1160652 &&
      r.proof.maskSha256.startsWith('8ec688c74b3d9a25') &&
      [sha(own), sha(own.map((x) => 255 * x))].includes(r.proof.maskSha256),
    'own mask',
  );
  return { rows, own };
}
async function baseline(q, m, law, rows, own) {
  const old = json(join(root, 'tools/st-george/lm-plate.evidence.json')),
    basis = await loadBasis(),
    exterior = {};
  provePlateTable(wall);
  need(
    wall.rung === 'R2' &&
      wall.delta === 2 &&
      old.fingerprint === 'a39aea817ce9a33ec633c665ce2ec1248e42af5debd18897b2880f880c8cc999',
    'live walls',
  );
  const src = mapStates((s, i) => {
    const name = names[i],
      wp = m.lightmaps.intensity[s],
      mac = [30.753376922607423, 6.849593200683594, 2.0497754859924315][i];
    need(Math.abs(wp / mac - 1) <= 1.3e-6, `white point ${s}`);
    const p = read(join(stage, `bake-${name}/lm/${name}.png`)),
      a = read(join(live, `lm/${name}.ktx2`)),
      f = old.installed.plateFiles.find((v) => v.state === s);
    const pins = JSON.stringify(q.sources[s] ?? q.sources[name] ?? q.sources);
    need(
      sha(p) === old.hashes.stagePngSha256[s] &&
        sha(a) === old.hashes.atlasSha256[s] &&
        [sha(p), sha(a), f.sha256].every((h) => pins.includes(h)),
      `named comparison ${s}`,
    );
    need(
      wall.files.some((v) => v.path === f.path && v.bytes === f.bytes && v.sha256 === f.sha256),
      `wall file ${s}`,
    );
    const png = PNG.sync.read(p),
      plate = webp(read(join(live, f.path)), f, ...wall.size);
    assertKtx2Header(a, s);
    need(
      png.depth === 8 && png.width === N && png.height === N && png.colorType === 2,
      `linear RGB8 ${s}`,
    );
    const stock = decodeKtx2(basis, a).rgba,
      { mask, ids } = buildClassMask(json(join(stage, `bake-layout.${s}.json`)), law, N, N);
    let writes = 0;
    for (const {
      lo,
      hi,
      d: [dx, dy],
    } of wall.rows)
      for (let y = lo[1] - 0.5; y < hi[1]; y++)
        for (let x = lo[0] - 0.5; x < hi[0]; x++) {
          const j = 3 * ((y + dy) * wall.size[0] + x + dx);
          stock.set(plate.subarray(j, j + 3), 4 * (N * y + x));
          writes++;
        }
    need(writes === 211002, 'wall composite');
    for (const h of rows) {
      const [l, t, u, v] = h.domain;
      for (let y = t; y <= v; y++)
        for (let x = l; x <= u; x++)
          if (ids[mask[y * N + x]] !== h.class) need(false, `class ${h.id}`);
    }
    let unassigned = 0,
      nonBlack = 0,
      liveNonBlack = 0;
    for (let j = 0; j < size; j++)
      if (!own[j]) {
        const k = 4 * j;
        unassigned += Number(mask[j] < 0);
        nonBlack += Number(!!(png.data[k] | png.data[k + 1] | png.data[k + 2]));
        liveNonBlack += Number(!!(stock[k] | stock[k + 1] | stock[k + 2]));
      }
    exterior[s] = {
      n: 3033652,
      unassigned,
      nonBlack,
      liveNonBlack,
      disposition: 'outside proved support; candidate zero checked, not ranked',
    };
    return { stage: png.data, stock };
  });
  return { src, old, exterior };
}
function metric(cs, field, grid) {
  let a;
  try {
    a = summarize(cs, field, grid);
  } catch (e) {
    if (!grid || !/missing grid evidence|invalid localization/.test(e.message)) throw e;
    a = summarize(cs, field, false);
  }
  const ratio = a.pooled.ratio;
  return {
    max: a.max,
    ...a.pooled,
    status:
      a.max === 0 ? 'EXACT' : !grid ? 'RANKED' : Number.isFinite(ratio) ? 'MEASURED' : 'NO GRID',
    ...(grid ? { ratio2: Number.isFinite(ratio) ? Number(ratio.toFixed(2)) : null } : {}),
  };
}
function pool(cs, grid = true) {
  if (!cs.length)
    return { n: 0, status: 'NO OWN HOST; borrower/non-chart disposition in coverage' };
  return {
    n: cs.reduce((n, c) => n + c.w * c.h, 0),
    live: metric(cs, 'before', grid),
    stored: metric(cs, 'after', grid),
    smear: metric(cs, 'smear', false),
    filtered: metric(cs, 'filtered', false),
    total: metric(cs, 'read', false),
  };
}
const ranksOK = (a, b) => a.p50 <= b.p50 && a.p99 <= b.p99;
const passes = (a, d) =>
  a.max <= d && a.p50 <= 1 && a.p99 <= 3 && (a.max === 0 || (a.ratio2 !== null && a.ratio2 <= 1));
function score(c, ctx) {
  const { src, rows, own, old, law } = ctx,
    fail = [],
    sheets = {},
    rgb = mapStates((_s, i) => webp(c.bytes[i], c.files[i]));
  for (const v of views()) {
    const cs = rows.map((h) => crop(h, v, src, rgb, N, N)),
      byId = new Map(cs.map((x) => [x.row.id, x]));
    let rgba;
    if (!v.b) {
      rgba = new Uint8Array(4 * size);
      const p = rgb[v.a];
      for (let j = 0; j < size; j++) {
        const k = 3 * j;
        if (!own[j] && p[k] | p[k + 1] | p[k + 2]) need(false, 'nonzero exterior');
        for (let i = 0; i < 3; i++) rgba[4 * j + i] = p[k + i];
      }
    }
    const twin = centreAudit(cs, c.delta, (h, smear, read) => {
      const a = byId.get(h.id);
      Object.assign(a, { smear, read, filtered: read.map((x, i) => x - smear[i]) });
      if (rgba)
        for (let y = 0; y < a.h; y++)
          for (let x = 0; x < a.w; x++) {
            const got = chartTap(rgba, a.box, x + a.box[0] + 0.5, y + a.box[1] + 0.5),
              j = 3 * (y * a.w + x);
            for (let k = 0; k < 3; k++)
              if (!(Math.abs(255 * got[k] - a.stage[j + k] - read[j + k]) < 1e-9))
                need(false, `chartTap ${h.id}`);
          }
    });
    const all = pool(cs),
      refs = wall.rows.map((h) => byId.get(h.id)),
      walls = pool(refs),
      a = walls.stored,
      b = walls.live;
    need(
      all.n === 1160652 &&
        walls.n === 211002 &&
        all.filtered.max <= c.delta + 1e-9 &&
        all.filtered.max === twin.maxFilteredDelta,
      'centre comparison',
    );
    const prior = old.storedSheets[v.id].walls;
    need(
      b.max === 2 && b.p50 === 0 && b.p99 === 2 && b.ratio2 === Number(prior.new.ratio.toFixed(2)),
      `live reference ${v.id}`,
    );
    if (!passes(all.stored, c.delta)) fail.push(`${v.id}/room`);
    if (!passes(a, Math.min(2, c.delta)) || !ranksOK(a, b) || (a.max !== 0 && a.ratio2 > b.ratio2))
      fail.push(`${v.id}/walls`);
    const hosts = Object.fromEntries(cs.map((x) => [x.row.id, pool([x], false)]));
    for (const {
      row: { id: k },
    } of refs) {
      const h = hosts[k];
      if (!ranksOK(h.stored, h.live) || h.stored.max > h.live.max) fail.push(`${v.id}/${k}`);
    }
    const classes = Object.fromEntries(
      law.classes.map(({ id: k }) => [k, pool(cs.filter((x) => x.row.class === k))]),
    );
    sheets[v.id] = {
      view: v,
      all,
      walls,
      classes,
      hosts,
      west: 'west-wall/front: bake-only; stock comparator, not live reference',
    };
  }
  return { fail, sheets };
}
function negative(r) {
  const lock = json(selected),
    tmp = mkdtempSync(join(tmpdir(), 'sg140-')),
    check = () => verifyChart(tmp, { receipt: lock, source: stage });
  try {
    cpSync(staged, tmp, { recursive: true });
    check();
    const f = lock.basis.files[0],
      path = join(tmp, f.path),
      good = read(path),
      bad = Buffer.from(good);
    bad[bad.length - 1] ^= 1;
    write(path, bad);
    throws(check, /disk lm/);
    console.log('REJECT bytes');
    const alt = r.candidates.find(
        (x) => x.key !== lock.basis.key && x.files[0].sha256 !== f.sha256,
      ),
      other = asset(alt.key, alt.files[0]);
    const mp = join(tmp, 'manifest.json'),
      m = json(mp);
    Object.assign(
      m.files.find((x) => x.path === f.path),
      { bytes: other.length, sha256: sha(other) },
    );
    write(path, other);
    write(mp, text(m));
    throws(check, /mixed generation/);
    console.log('REJECT mixed+manifest');
    throws(() => webp(good, { ...f, rgbSha256: '0'.repeat(64) }), /decoded/);
    console.log('REJECT decoded');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
export async function admit(mode) {
  need(['--stage', '--check', '--negative'].includes(mode), '--stage | --check | --negative');
  const { q, r, rawSha } = request();
  if (mode === '--negative') return negative(r);
  const mp = read(join(live, 'manifest.json')),
    m = JSON.parse(mp),
    law = json(join(root, 'tools/st-george/law.json'));
  inventory(live, m);
  const prior = totals(m, mp.length),
    other = m.files.filter((f) => !f.path.startsWith('lm/'));
  need(
    sgLmRows(live).length === 6 &&
      prior.light === 459584 &&
      prior.texture - prior.light === 1490451 &&
      !m.lightmaps.requiredChart,
    'prior walk',
  );
  const { rows, own } = domains(law, r),
    base = await baseline(q, m, law, rows, own),
    list = [],
    scores = { rows, proof: q.proof, unassigned: base.exterior, ladder: {} };
  const common = {
    sourceKey,
    requestKey,
    rawSha,
    inputs: inputs(),
    sources: sources(stage),
    layout: id(rows),
    mask: r.maskSha256,
    proof: id(q.proof),
    priorManifest: sha(mp),
    other: id(index(other)),
    lightmaps: m.lightmaps,
  };
  for (const [d, key] of keys.entries()) {
    const c = candidate(q, r, key, d),
      result = score(c, { ...base, law, rows, own });
    scores.ladder[key] = result;
    const { bytes, ...recipe } = c,
      basis = { ...common, ...recipe, score: id(result) },
      generation = id(basis);
    const files = [
      ...other,
      ...c.files.map(({ path, bytes, sha256, kind }) => ({ path, bytes, sha256, kind })),
    ].sort((a, b) => (a.path < b.path ? -1 : 1));
    const model = { ...m, files, lightmaps: { ...m.lightmaps, requiredChart: marker(generation) } },
      raw = Buffer.from(text(model)),
      proposed = totals(model, raw.length);
    const line = {
      key,
      ...proposed,
      fail: result.fail,
      views: Object.fromEntries(
        Object.entries(result.sheets).map(([k, v]) => [k, [v.all.stored, v.walls.stored]]),
      ),
    };
    list.push({ line, raw, bytes, basis, generation, proposed });
    log('LADDER', line);
  }
  const qualified = list.filter((x) => !x.line.fail.length),
    cheap = [...qualified].sort((a, b) => a.line.light - b.line.light);
  const pick =
    qualified.find((x) => x.line.firstMargin >= 0 && x.line.margin >= 0) ??
    cheap.find((x) => x.line.margin >= 0);
  const report = {
    prior,
    smallestQualified: cheap[0]?.line.key ?? null,
    ladder: list.map((x) => x.line),
    scoresSha256: id(scores),
  };
  need(
    id(inputs()) === id(common.inputs) &&
      id(sources(stage)) === id(common.sources) &&
      sha(read(join(live, 'manifest.json'))) === common.priorManifest,
    'input drift',
  );
  if (!pick) {
    const no = { status: 'NO-INSTALL', ...report };
    log('NO-INSTALL', no);
    if (mode === '--stage') {
      mkdirSync(out, { recursive: true });
      write(selected, text(no));
      write(scoresPath, JSON.stringify(scores));
    }
    process.exitCode = 1;
    return;
  }
  const { line, raw, basis, generation, proposed } = pick;
  log(line.firstMargin < 0 ? 'AMENDMENT' : 'FIRST', {
    key: line.key,
    prior,
    proposed,
    increase: line.light - prior.light,
    needed: Math.max(0, -line.firstMargin),
    delta: basis.delta,
    alternative: cheap.map((x) => [x.line.key, x.line.light]),
  });
  const lock = {
    status: 'STAGED',
    ...report,
    basis,
    generation,
    manifestSha256: sha(raw),
    actual: proposed,
  };
  if (mode === '--check' || existsSync(staged)) {
    need(
      id(json(selected)) === id(lock) && sha(read(scoresPath)) === report.scoresSha256,
      'selection replay',
    );
    log('REPLAY PASS', verifyChart(staged, { source: stage }));
    return;
  }
  mkdirSync(join(out, 'assets'), { recursive: true });
  const tmp = mkdtempSync(join(out, 'assets/.candidate-'));
  try {
    for (const f of other) cpSync(join(live, f.path), join(tmp, f.path));
    mkdirSync(join(tmp, 'lm'), { recursive: true });
    basis.files.forEach((f, i) => {
      write(join(tmp, f.path), pick.bytes[i]);
    });
    write(join(tmp, 'manifest.json'), raw);
    const actual = verifyChart(tmp, { source: stage, receipt: lock });
    lock.actual = actual.actual;
    write(scoresPath, JSON.stringify(scores));
    renameSync(tmp, staged);
    write(selected, text(lock));
    log('STAGED', actual);
  } finally {
    if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  need(process.argv.length === 3, 'one mode');
  await admit(process.argv[2]);
}
