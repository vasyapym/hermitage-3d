import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { readSpec } from './sg-chart-read.mjs';
import { census } from './sg-live-census.mjs';
import { liveFrame, tagChartSources } from './sg-live-frame.mjs';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const check = (v, why) => {
  if (!v) throw new Error(`live: ${why}`);
};
export async function liveChart({ root, out, frame, table }, label, at, stop, flag, ...extra) {
  check(
    /^h[0-4]-[a-zA-Z0-9-]+$/.test(label) &&
      !label.endsWith('-miss') &&
      Number.isFinite(Date.parse(at)) &&
      stop &&
      (!flag || flag === '--miss' || flag === '--read') &&
      !extra.length,
    'live hN-view <atISO> <stop> [--miss|--read]',
  );
  const miss = flag === '--miss',
    read = flag === '--read',
    dir = join(out, 'live', label + (miss ? '-miss' : read ? '-read' : ''));
  mkdirSync(dir, { recursive: true });
  const write = (k, v) => {
    const text = `${JSON.stringify(v)}\n`;
    writeFileSync(join(dir, k), text);
    return sha(text);
  };
  const errors = [],
    receipt = { schema: read ? 138 : 137, label, at, stop, miss, errors, status: 'INCOMPLETE' };
  write('receipt.json', receipt);
  try {
    const room = 'assets/st-george',
      manifest = json(join(root, 'public', room, 'manifest.json'));
    receipt.manifestSha256 = sha(readFileSync(join(root, 'public', room, 'manifest.json')));
    check(
      receipt.manifestSha256 === sha(readFileSync(join(root, 'dist', room, 'manifest.json'))),
      'stale dist manifest',
    );
    const white = manifest.lightmaps.intensity,
      keys = ['day', 'dusk', 'nightChandeliers'];
    check(
      keys.every(
        (s, i) => white[s] === [30.753376922607423, 6.849593200683594, 2.0497754859924315][i],
      ),
      'white points',
    );
    for (const row of manifest.files) {
      const buf = readFileSync(join(root, 'dist', room, row.path));
      check(buf.length === row.bytes && sha(buf) === row.sha256, `dist ${row.path}`);
    }
    const source = join(root, 'tools/st-george'),
      evidence = join(source, 'lm-plate.evidence.json');
    const known = existsSync(evidence) ? json(evidence).hashes?.stagePngSha256 : null;
    const raw = new Map(),
      files = miss
        ? []
        : keys.map((state, i) => {
            const s = ['day', 'dusk', 'night'][i],
              path = `bake-${s}/lm/${s}.png`;
            const bytes = readFileSync(
                join(root, 'node_modules/.cache/zimny-asset-stage/st-george', path),
              ),
              digest = sha(bytes);
            check(
              bytes.length === [811061, 750288, 1006556][i] &&
                digest.startsWith(
                  ['ed544b23d552a9d6', '19556e19d9647242', 'd91db2127e71adb3'][i],
                ) &&
                (!known?.[state] || known[state] === digest),
              `Mac identity ${s}`,
            );
            const png = PNG.sync.read(bytes);
            check(
              png.width === 2048 && png.height === 2048 && bytes[24] === 8 && bytes[25] === 2,
              `RGB8 ${s}`,
            );
            raw.set(state, png.data);
            return { state, path, bytes: bytes.length, sha256: digest, rgbaSha256: sha(png.data) };
          });
    const pack = join(out, 'hosts.json'),
      lawPath = join(source, 'law.json'),
      law = json(lawPath);
    const native = law.lighting?.layout,
      book = json(join(source, 'census.json'));
    const layout = existsSync(pack)
      ? json(pack)
      : !native
        ? null
        : {
            source: `law.lighting.layout@${sha(readFileSync(lawPath))}`,
            size: native.size ?? law.design.atlasSize,
            hosts: Array.isArray(native) ? native : (native.hosts ?? native.patches ?? native.rows),
          };
    Object.assign(receipt, {
      white,
      files,
      drift: 'named Mac vs Windows 1.29e-6 relative; no rescale',
      lawSha256: sha(readFileSync(lawPath)),
      hostSha256: layout ? sha(JSON.stringify(layout)) : null,
      installed: manifest.files.filter((r) => r.path.startsWith('lm/')),
    });
    const spec = read ? readSpec(layout, law, table) : null;
    let forced = 0;
    const wire = [];
    const result = await frame(label, encodeURIComponent(at), encodeURIComponent(stop), {
      async install(page) {
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => {
          if (m.text().includes('Shader Error')) errors.push(m.text());
        });
        page.on('response', (res) => {
          const path = new URL(res.url()).pathname;
          if (!path.startsWith(`/${room}/lm/`)) return;
          const row = { path: path.slice(room.length + 2), status: res.status() };
          wire.push(
            res.body().then(
              (b) => ({ ...row, sha256: sha(b), bytes: b.length }),
              () => row,
            ),
          );
        });
        await page.addInitScript(tagChartSources);
        if (miss)
          await page.route('**/assets/st-george/lm/plate-day.webp*', (route) => {
            forced++;
            return route.fulfill({ status: 503, body: '137 forced miss' });
          });
        else
          await page.route('**/__sg/*', (route) =>
            read && route.request().url().endsWith('/reader.mjs')
              ? route.fulfill({
                  contentType: 'text/javascript',
                  path: join(root, 'tools/probes/sg-chart-read.mjs'),
                })
              : route.fulfill({
                  contentType: 'application/octet-stream',
                  body: raw.get(route.request().url().split('/').pop()),
                }),
          );
      },
      async capture(page, warns) {
        const value = await page.evaluate(liveFrame, { files, miss, spec });
        receipt.responses = await Promise.all(wire);
        for (const row of receipt.installed) {
          const seen = receipt.responses.filter((r) => r.path === row.path);
          const blocked = miss && row.path === 'lm/plate-day.webp';
          if (
            !seen.length ||
            seen.some((r) =>
              blocked
                ? r.status !== 503
                : r.status !== 200 || r.bytes !== row.bytes || r.sha256 !== row.sha256,
            )
          )
            errors.push(`response ${row.path}`);
        }
        receipt.warnings = warns.filter((s) => s.includes('wall plate not mounted'));
        return value;
      },
    });
    const { lock, readback } = result,
      lockSha256 = sha(JSON.stringify(lock)),
      [w, h] = lock.size;
    const pose = lock.camera.slice(12, 15),
      expected = [[93.5, 103, 114.5, 124, 130.5][Number(label[1])], 11.65, 14.5];
    if (
      pose.some((v, i) => Math.abs(v - expected[i]) > 0.001) ||
      w !== 1280 ||
      h !== 720 ||
      lock.viewport.join() !== '0,0,1280,720' ||
      lock.calls !== 17 ||
      lock.draws.length !== 17 ||
      lock.triangles !== 35368 ||
      lock.draws.reduce((n, d) => n + d.count, 0) !== 106104
    )
      errors.push('pose/resolution/draw law');
    const walls = lock.draws.filter((d) => d.name === 'wall-marble'),
      wall = walls[0];
    const pair = (d) => [d.samplers.lightMap?.state, d.samplers.lmB?.state],
      states = wall && pair(wall);
    if (
      walls.length !== 1 ||
      !states?.[0] ||
      forced !== Number(miss) ||
      receipt.warnings.length !== Number(miss) ||
      (miss && !receipt.warnings[0]?.includes('503')) ||
      (!miss && lock.draws.filter((d) => d.plate).length !== 1)
    )
      errors.push('mount/control');
    const view = label.slice(3);
    if (keys.includes(view) && (states?.[0] !== view || wall?.scales[1] !== 0))
      errors.push(`not the requested ${view} endpoint`);
    const { draws, ...common } = lock;
    const bindings = draws
      .map((d) => [
        d.name,
        d.mesh,
        d.group,
        d.start,
        d.count,
        d.model,
        d.modelView,
        d.projection,
        d.matrix,
        d.channel,
        d.scales,
        d.exposure,
        d.nonChart,
        pair(d),
      ])
      .sort(([a], [b]) => a.localeCompare(b));
    receipt.matchSha256 = sha(
      JSON.stringify([at, stop, common, bindings, receipt.manifestSha256, receipt.hostSha256]),
    );
    if (miss) {
      const path = join(out, 'live', label, 'receipt.json'),
        ref = existsSync(path) ? json(path) : null;
      receipt.controlFor = ref?.pictures?.A;
      if (!receipt.controlFor || ref.miss || ref.matchSha256 !== receipt.matchSha256)
        errors.push('M lacks a matching A');
    }
    for (const d of lock.draws.filter((d) => !d.nonChart)) {
      if (
        pair(d).join() !== states?.join() ||
        d.scales.join() !== wall?.scales.join() ||
        d.scales[0] <= 0 ||
        d.scales[1] < 0 ||
        (/-dim$|-bright$/.test(label) && !(d.scales[1] > 0 && states[1] !== states[0]))
      )
        errors.push(`blend ${d.name}`);
      if (
        d.plate &&
        ['lmPlateA', 'lmPlateB'].some(
          (k, j) =>
            d.samplers[k]?.state !== states[j] ||
            (d.samplers[k] && d.samplers[k].size.join() !== table.size.join()),
        )
      )
        errors.push('plate pair');
    }
    const pictures = {},
      pixels = {},
      shots = { a: result.a, ...result.controls };
    if (!miss) shots.b = result.b;
    for (const [key, png] of Object.entries(shots)) {
      const id =
        key === 'a'
          ? miss
            ? 'M'
            : 'A'
          : key === 'b'
            ? 'B'
            : key === 'C' || key.includes('-')
              ? key
              : `plate-${key}`;
      const buf = Buffer.from(png, 'base64'),
        image = PNG.sync.read(buf);
      check(image.width === w && image.height === h, `capture dimensions ${id}`);
      writeFileSync(join(dir, `${id}.png`), buf);
      pictures[id] = sha(buf);
      pixels[key] = image.data;
    }
    const differs = (a, b, i) => a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2];
    let positive = 0,
      stockChanged = 0,
      wallStock = 0;
    for (let i = 0; i < pixels.a.length; i += 4) {
      if (differs(pixels['wall-low'], pixels['wall-high'], i)) wallStock++;
      if (miss) continue;
      const plate = differs(pixels.low, pixels.high, i),
        stock = differs(pixels['stock-low'], pixels['stock-high'], i);
      const changed = differs(pixels.a, pixels.b, i);
      if (plate && !stock && !changed) positive++;
      if (stock && !plate && changed) stockChanged++;
    }
    if (
      miss
        ? !wallStock
        : pictures['wall-low'] !== pictures.A || pictures['wall-high'] !== pictures.A
    )
      errors.push('unexpected wall stock-control response');
    if (!miss && (!positive || !stockChanged))
      errors.push('no isolated invariant plate response or no isolated A/B stock change');
    Object.assign(receipt, {
      lock,
      lockSha256,
      readback,
      pictures,
      positive,
      stockChanged,
      wallStock,
      exchanges: result.swaps,
    });
    const coverage = census(
      result,
      law,
      book,
      layout,
      table,
      miss ? null : pixels,
      errors,
      raw,
      spec?.e,
    );
    receipt.coverageSha256 = write('coverage.json', coverage);
    const { witnesses } = coverage;
    if (read) {
      receipt.chart = result.chart;
      const { gpu } = result.chart,
        prior = json(join(out, 'live', label, 'receipt.json'));
      if (
        prior.miss ||
        prior.matchSha256 !== receipt.matchSha256 ||
        prior.pictures.A !== pictures.A ||
        prior.pictures.B !== pictures.B
      )
        errors.push('137 A/B mismatch');
      if (!(gpu.max <= 1e-3 && gpu.guard === 0)) errors.push('chart twin/guard');
      const lead = witnesses[label === 'h3-bright' ? 'walls' : 'column-shafts']?.darkABC;
      if (!lead) errors.push('no isolated ABC witness');
      if (!coverage.users.some((u) => u.orientation.directOnly)) errors.push('unresolved global V');
      console.log(
        JSON.stringify({
          id: 'C',
          png: pictures.C,
          source: 'Mac RGBA8 / chart cubic',
          lead,
          gpu,
          eye: 'PENDING',
        }),
      );
    }
    if (!miss && label === 'h2-dim' && !witnesses['column-shafts']?.stockSensitive)
      errors.push('no stock-sensitive shaft witness');
    if (!miss && label === 'h3-bright' && !witnesses.walls?.plateSensitive)
      errors.push('no wall witness');
    const required = ['walls', 'column-shafts', 'balconies', 'cornice', 'floor', 'ceiling'];
    const gaps = miss ? [] : required.filter((k) => !witnesses[k]?.samples);
    if (
      !miss &&
      !Object.entries(witnesses).some(
        ([k, v]) => !required.includes(k) && !k.startsWith('unassigned:') && v.samples,
      )
    )
      gaps.push('tail');
    const summary = {
      users: coverage.users.length,
      servedHosts: coverage.hosts.filter((r) => r.triangles).length,
      positive,
      stockChanged,
      wallStock,
      gaps,
      chartTriangles: coverage.triangles.length,
      unmatched: coverage.unmatched.length,
      witnesses,
      forced,
      warnings: receipt.warnings,
      errors,
    };
    Object.assign(receipt, { summary, status: errors.length ? 'BLOCKED' : 'MEASURED' });
    write('receipt.json', receipt);
    for (const id of miss ? ['M'] : ['A', 'B'])
      console.log(
        JSON.stringify({
          id,
          png: pictures[id],
          source: { A: 'installed+plate', B: 'Mac RGBA8+same plate', M: 'forced stock' }[id],
          exchanges: id === 'B' ? result.swaps.length : 0,
          lockSha256,
          pose,
          exposure: lock.exposure,
          resolution: lock.size,
          states,
          scales: wall?.scales,
          draws: lock.calls,
          tris: lock.triangles,
          wallKey: wall?.key,
          positive,
          stockChanged,
          wallStock,
        }),
      );
    console.log(JSON.stringify(summary));
    if (errors.length) process.exitCode = 1;
  } catch (error) {
    errors.push(String(error));
    receipt.status = 'BLOCKED';
    write('receipt.json', receipt);
    throw error;
  }
}
