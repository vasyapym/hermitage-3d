import { deepStrictEqual as eq, ok } from 'node:assert';
import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync as read,
  readdirSync,
  writeFileSync as write,
} from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import * as pw from '@playwright/test';
import { PNG } from 'pngjs';
import { SG_TAPE as tape } from '../../rooms/st-george/sg-tape.generated.ts';
import { SG_GENERATION, SG_HOSTS, SG_RAW } from '../../src/assets/sg-pin.generated.ts';
import {
  id,
  index,
  inventory,
  json,
  live,
  names,
  out,
  root,
  sha,
  stage,
  states,
  totals,
  verifyChart,
  webp,
} from '../st-george/chart-lock.mjs';
import { observe, watch } from './sg142-browser.mjs';
import { bindings, grade } from './sg142-grade.mjs';

const iso = {
    day: '2026-06-22T03:18:00Z',
    dusk: '2026-06-20T21:50:00Z',
    night: '2026-02-17T16:25:00Z',
    dim: '2026-12-12T06:20:00Z',
    bright: '2026-12-22T08:21:00Z',
  },
  stops = [93.5, 103, 114.5, 124, 130.5];
const room = '/assets/st-george/',
  from = process.env.SG142_FROM ?? '#/1812',
  timeout = 60000;
function chunks(dist) {
  const files = readdirSync(join(dist, 'assets'), { recursive: true })
    .filter((x) => x.endsWith('.js'))
    .map((x) => {
      const b = read(join(dist, 'assets', x));
      return [x, gzipSync(b).length, sha(b)];
    });
  return { files, gzip: files.reduce((n, x) => n + x[1], 0) };
}
async function memory(browser) {
  const session = await browser.newBrowserCDPSession(),
    rows = [];
  let busy = false,
    error = null;
  const sample = async () => {
    if (busy || error) return;
    busy = true;
    try {
      const { processInfo } = await session.send('SystemInfo.getProcessInfo'),
        ids = processInfo.map((p) => Number(p.id)).filter((n) => Number.isSafeInteger(n) && n > 0);
      const { stdout } = await promisify(execFile)('ps', ['-o', 'pid=,rss=', '-p', ids.join(',')], {
        timeout: 2000,
      });
      let rss = 0,
        gpu = 0;
      for (const line of stdout.trim().split('\n')) {
        const [pid, kb] = line.trim().split(/\s+/).map(Number);
        rss += kb * 1024;
        if (processInfo.find((p) => p.id === pid)?.type === 'GPU') gpu += kb * 1024;
      }
      ok(rss > 0);
      rows.push([Date.now(), rss, gpu]);
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
    }
  };
  await sample();
  const timer = setInterval(sample, 125);
  return async () => {
    clearInterval(timer);
    while (busy) await new Promise((r) => setTimeout(r, 10));
    await sample();
    await session.detach();
    return { rows, error, peak: rows.length ? Math.max(...rows.map((x) => x[1])) : null };
  };
}
export async function run({ frame, readTable }, archive) {
  ok(archive && resolve(archive) !== resolve(root), 'supply private plated archive');
  const dir = mkdtempSync(join(root, 'probes/st-george/run-6-'));
  console.log('142 OUT', dir);
  const save = (k, x) =>
      write(
        join(dir, `${k}.json`),
        `${JSON.stringify(x, (_, v) => {
          if (typeof v === 'number') ok(Number.isFinite(v), `${k} nonfinite`);
          return v;
        })}\n`,
      ),
    missing = [],
    report = {
      iso,
      stops,
      from,
      missing,
      decode: {},
      views: {},
      cost: [],
      negative: {},
      eye: 'PENDING',
    };
  const miss = (k, e) => {
      const row = [k, String(e?.stack ?? e)];
      missing.push(row);
      console.error('142 MISSING', ...row);
    },
    attempt = async (k, f) => {
      try {
        return await f();
      } catch (e) {
        miss(k, e);
      } finally {
        save('index', report);
      }
    };
  const aDist = resolve(archive, 'dist'),
    dDist = join(root, 'dist'),
    ad = join(aDist, room),
    dd = join(dDist, room),
    lock = json(join(root, 'tools/st-george/lm-chart.evidence.json')),
    table = readTable(resolve(archive));
  const proof = verifyChart(live, { source: stage });
  eq(verifyChart(dd), proof);
  eq(proof.generation, SG_GENERATION);
  eq(lock.manifestSha256, SG_RAW);
  eq(id([SG_GENERATION, tape]), SG_HOSTS);
  eq(proof.key, 'R2-d2');
  eq(proof.actual.light, 748160);
  eq(
    sha(read(join(out, 'selected.json'))),
    sha(read(join(root, 'tools/st-george/lm-chart.evidence.json'))),
  );
  const scoreSha = sha(read(join(out, 'scores.json')));
  if (lock.scoresSha256) eq(scoreSha, lock.scoresSha256);
  const ab = read(join(ad, 'manifest.json')),
    am = JSON.parse(ab),
    // Only A's optional wall images are outside the byte schedule.
    warmRows = (m) =>
      m.files
        .filter((f) => f.kind !== 'plate' || m.lightmaps.requiredChart?.required === true)
        .map((f) => f.path),
    dm = json(join(dd, 'manifest.json')),
    warmA = warmRows(am),
    warmD = warmRows(dm);
  const lm = am.files.filter((f) => f.path.startsWith('lm/')),
    plates = lm.filter((f) => f.kind === 'plate'),
    files = lock.basis.files;
  inventory(ad, am);
  eq(sha(ab), sha(read(join(archive, 'public', room, 'manifest.json'))));
  if (typeof lock.basis.priorManifest === 'string') eq(sha(ab), lock.basis.priorManifest);
  eq(id(index(am.files.filter((f) => !f.path.startsWith('lm/')))), lock.basis.other);
  eq(lm.length, 6);
  eq(plates.length, 3);
  eq(totals(am, ab.length).light, 459584);
  ok(
    table.rung === 'R2' || table.rung === 'R2-d2',
    `archive rung ${table.rung} is not this remedy's selection`,
  );
  eq(table.size, [652, 426]);
  const eff = {},
    rgba = {},
    png = {},
    assets = {},
    af = [];
  for (const [i, s] of states.entries()) {
    eff[s] = 2 * am.lightmaps.intensity[s];
    eq(am.lightmaps.intensity[s], lock.basis.lightmaps.intensity[s]);
    const f = files[i],
      p = plates.find((x) => x.path === f.path),
      k = lm.find((x) => x.kind === 'ktx2' && x.bytes === [74437, 65553, 108632][i]);
    ok(p && k);
    af.push({ ...p, state: s });
    assets[`ktx/${s}`] = read(join(ad, k.path));
    // biome-ignore lint/suspicious/noAssignInExpressions: record the decoded bytes and reuse the result
    const ref = (assets[`rgb/${s}`] = webp(read(join(dd, f.path)), f));
    // biome-ignore lint/suspicious/noAssignInExpressions: allocate the canvas buffer and index it by view
    const t = (rgba[s] = Buffer.alloc(2048 * 2048 * 4, 255));
    for (let j = 0; j < ref.length; j += 3) {
      const u = 4 * (j / 3);
      t[u] = ref[j];
      t[u + 1] = ref[j + 1];
      t[u + 2] = ref[j + 2];
    }
    const b = PNG.sync.read(read(join(stage, `bake-${names[i]}/lm/${names[i]}.png`)));
    eq([b.width, b.height], [2048, 2048]);
    png[s] = assets[`stage/${s}`] = b.data;
  }
  const reducer = process.env.SG142_SEAM,
    seam = reducer ? (await import(pathToFileURL(resolve(reducer)).href)).seam : null;
  if (reducer) ok(typeof seam === 'function');
  const config = (await import('../../playwright.config.ts')).default,
    projects = config.projects ?? [],
    chromium = projects.find((p) => p.name === 'chromium');
  ok(chromium, 'CI chromium project');
  report.lock = {
    proof,
    prior: totals(am, ab.length),
    priorSha: sha(ab),
    scoreSha,
    eff,
    tape: tape.signature,
    reducer: reducer ? sha(read(reducer)) : null,
    js: { A: chunks(aDist), D: chunks(dDist) },
    softwareGL: process.env.ZIMNY_SOFTWARE_GL,
  };
  report.units = {
    display: 'bottom-up RGBA8, max absolute RGB code vs C; order A B C D',
    hit: 'responsive pixels low/high; wall A swaps plates alone; other A slots swap stock',
    phase:
      'same triangle, 1px support, C second difference <=2, no contact/clamp/level step; bin atlas axis/screen stride/quarter-texel speed; n at global phases 0..3; mean RGB jump then residual jump A..D; contrast phase 0 minus equally weighted 1..3',
    terrace:
      '117-shaped display hint with C replacement, not EXR or stored admission; separate exact stage plateau transitions',
    joins:
      'adjacent visible centres straddling a shared projected world edge, linear irradiance before restoration removal; diagnostic pair jumps divided by sum of scales; unmatched not waived',
    cost: 'ms to first lit HUD-ready RAF; [CPU submit, through one-pixel readback] ms; controlled renderer replay, not coordinator FPS; RSS samples [epoch ms, summed Chromium RSS bytes, GPU process RSS bytes], shared pages may repeat; logical bitmap sizes are not driver allocations',
  };
  save('index', report);
  console.log('142 LOCK', proof.generation, proof.actual);
  let legacy = {},
    browser;
  // the phases share one chromium instance; if it dies mid-run (software-GL crash),
  // relaunch it with the CI chromium project's options instead of failing every
  // remaining attempt with 'Target page, context or browser has been closed'.
  const ensureBrowser = async () => {
    if (browser?.isConnected?.()) return;
    if (browser) {
      try {
        await browser.close();
      } catch {}
      browser = null;
    }
    const project = projects.find((p) => p.name === 'chromium'),
      use = { ...config.use, ...project?.use },
      launch = { ...use.launchOptions };
    if (use.channel) launch.channel = use.channel;
    if (use.headless !== undefined) launch.headless = use.headless;
    browser = await pw.chromium.launch(launch);
  };
  async function visit(old, kind, view = 'dim', stop = 2, shot = 0, failure = '', warm = false) {
    const images = old ? af : files,
      raw = {},
      paths = [],
      logs = [],
      audit = kind === 'view' || kind === 'decode',
      fault = failure === 'bitmap' || failure === 'upload' ? failure : '';
    let failed = 0,
      allow = false,
      stopMemory;
    function io(url, req, res, threeDir) {
      if (!url.startsWith('/__142/')) return false;
      const k = url.slice(7);
      let b = assets[k],
        type = 'application/octet-stream';
      if (
        k.startsWith('out/') &&
        req.method === 'POST' &&
        /^out\/(base|stage|0|1|geo|mask|light)$/.test(k)
      ) {
        const chunks = [];
        req.on('data', (x) => chunks.push(x));
        req.on('end', () => {
          raw[k.slice(4)] = Buffer.concat(chunks);
          res.end();
        });
        return true;
      }
      if (k.startsWith('lib/')) {
        const lib = resolve(threeDir, '../examples/jsm'),
          f = resolve(lib, k.slice(4));
        if (f.startsWith(lib + sep) && existsSync(f) && /\.(js|wasm)$/.test(f)) {
          b = read(f);
          type = f.endsWith('.js') ? 'text/javascript' : 'application/wasm';
        }
      }
      res.writeHead(Buffer.isBuffer(b) ? 200 : 404, { 'content-type': type });
      res.end(Buffer.isBuffer(b) ? b : undefined);
      return true;
    }
    const adapter = {
      install: async () => {},
      w142: {
        dist: old ? aDist : dDist,
        browser,
        io,
        async visit(page, url, warns) {
          const route = new URL(url);
          route.hash = from;
          const hash = new URLSearchParams(route.hash.split('?')[1]);
          for (const [k, v] of Object.entries({ hud: 1, lmprobe: 1, det: 1, at: iso[view] }))
            hash.set(k, v);
          route.hash = `${route.hash.split('?')[0]}?${hash}`;
          const retry = page.getByRole('button', { name: /retry|повтор|снова|ещё раз|еще раз/i }),
            waitRoom = () =>
              page.waitForFunction(
                () =>
                  document.querySelector('#hud')?.dataset.room === 'military-gallery' &&
                  document.querySelector('#hud').dataset.holdMs === '0',
                null,
                { timeout },
              );
          page.on('request', (q) => {
            const p = new URL(q.url()).pathname;
            if (p.startsWith(room)) paths.push(p.slice(room.length));
          });
          page.on('pageerror', (e) => logs.push(String(e)));
          if (fault)
            await page.exposeFunction('reject142', () => {
              if (allow) return false;
              failed++;
              return true;
            });
          if (failure && !fault)
            await page.route('**/assets/st-george/**', async (r) => {
              const p = new URL(r.request().url()).pathname.slice(room.length);
              if (
                allow ||
                p !==
                  (failure === 'idle'
                    ? 'manifest.json'
                    : failure === 'corrupt'
                      ? files[0].path
                      : failure)
              )
                return r.continue();
              failed++;
              if (failure === 'corrupt') {
                const b = read(join(dd, p));
                b[b.length - 1] ^= 1;
                return r.fulfill({ status: 200, body: b, contentType: 'image/webp' });
              }
              return r.fulfill({ status: 503, body: 'unavailable' });
            });
          await page.addInitScript(watch, { files: images, audit, fault, warm });
          if (kind === 'cost') stopMemory = await memory(browser);
          await page.goto(warm ? route.href : url, { waitUntil: 'domcontentloaded' });
          const result = { paths, logs, warns };
          const go = async () =>
            page.evaluate((to) => {
              const w = window.sg142;
              w.start = performance.now();
              location.hash = to;
              return w.token;
            }, new URL(url).hash);
          if (warm) {
            await waitRoom();
            if (failure === 'idle') {
              await page.waitForFunction(
                () =>
                  performance
                    .getEntriesByType('resource')
                    .some((e) => e.name.includes('/assets/st-george/manifest.json')),
                null,
                { timeout: 12000 },
              );
              eq(failed, 1);
              eq(await retry.count(), 0);
              allow = true;
            } else
              await page.waitForFunction(
                (list) =>
                  list.every((p) =>
                    performance
                      .getEntriesByType('resource')
                      .some((e) => e.name.includes(`/assets/st-george/${p}`) && e.responseEnd > 0),
                  ),
                warm ? (old ? warmA : warmD) : images.map((f) => f.path),
                { timeout },
              );
            result.prefetched = paths.slice();
            result.token = await go();
          }
          if (failure && !old && failure !== 'idle') {
            await retry.first().waitFor({ state: 'visible', timeout: 20000 });
            eq(await retry.count(), 1);
            eq(failed, 1);
            result.rollback = await page.evaluate(() => ({
              seen: window.sg142.seen,
              records: window.sg142.snapshot(),
              injected: window.sg142.uploadErrorInjected === true,
              room: document.querySelector('#hud')?.dataset.room,
              hold: document.querySelector('#hud')?.dataset.holdMs,
            }));
            if (failure === 'upload') {
              eq(result.rollback.injected, true);
              eq(result.rollback.records.length, 3);
              ok(result.rollback.records.every((b) => b.uploads === 1));
            }
            ok(
              !result.rollback.seen &&
                // DEC-018: during a transit the installed HUD names the node being entered,
                // so a failed entry reads room='st-george' with the transit hold still up
                // (observed hold=800). "No prior hall" is the unsettled room: hold must not
                // have reached 0 while Retry is up; the lit frame (seen) stays forbidden.
                (result.rollback.room !== 'st-george' || result.rollback.hold !== '0') &&
                result.rollback.records.every((b) => b.closes === 1 && b.deletes === b.uploads),
              `published or leaked before Retry: seen=${result.rollback.seen} room=${result.rollback.room} hold=${result.rollback.hold} records=${JSON.stringify(result.rollback.records.map(({ path, closes, deletes, uploads, bound }) => ({ path, closes, deletes, uploads, bound })))}`,
            );
            allow = true;
            await retry.click();
          }
          await page.waitForFunction(() => !!window.sg142?.first, null, { timeout });
          if (warm) eq(await page.evaluate(() => window.sg142.token), result.token);
          eq(await retry.count(), 0);
          result.failed = failed;
          result.entryPaths = paths.slice();
          result.entry = await page.evaluate(observe, {
            kind,
            old,
            files: images,
            states,
            legacy,
            table,
            tape: audit ? tape : null,
            shot,
            view,
            eff,
          });
          const e = result.entry;
          if (!old)
            ok(
              !paths.some((p) => p.startsWith('lm/') && !images.some((f) => f.path === p)),
              'unexpected light',
            );
          if (!failure && logs.length) throw Error(logs.join(' | '));
          if (audit) {
            if (old) legacy = e.legacy;
            return { entry: e, raw, paths, warns };
          }
          if (old && failure) {
            eq(failed, 1);
            eq(e.plate, false);
            eq(warns.filter((s) => s.includes('wall plate not mounted')).length, 1);
            return result;
          }
          eq(e.plate, old);
          if (!old) {
            ok(e.keys.every(([, k]) => k === 'zimny-sg-chart-v2-a'));
            eq(e.records.filter((b) => b.bound && !b.deletes).length, 3);
            if (!failure) for (const f of files) eq(paths.filter((x) => x === f.path).length, 1);
          }
          result.readyAt = Date.now();
          const token = await page.evaluate((h) => {
            location.hash = h;
            return window.sg142.token;
          }, route.hash);
          await waitRoom();
          result.left = await page.evaluate(() => ({
            token: window.sg142.token,
            records: window.sg142.snapshot(),
            memory: window.__lmProbe?.renderer.info.memory,
          }));
          eq(result.left.token, token);
          if (!old)
            ok(
              result.left.records.every((b) => b.closes === 1 && b.deletes === b.uploads),
              'release',
            );
          return result;
        },
      },
    };
    let x;
    try {
      x = await frame(kind, iso[view], `H${stop}`, adapter);
    } finally {
      if (stopMemory) {
        const rss = await stopMemory();
        if (x) x.rss = rss;
      }
    }
    return x;
  }
  for (const engine of ['firefox', 'webkit', 'chromium'])
    await attempt(`decode/${engine}`, async () => {
      const project = projects.find((p) => p.name === engine),
        use = { ...config.use, ...project?.use },
        launch = { ...use.launchOptions };
      if (use.channel) launch.channel = use.channel;
      if (use.headless !== undefined) launch.headless = use.headless;
      report.decode[engine] = { launch, status: 'MISSING' };
      // biome-ignore lint/performance/noDynamicNamespaceImportAccess: per-engine launch
      browser = await pw[engine].launch(launch);
      try {
        const { entry } = await visit(false, 'decode');
        Object.assign(report.decode[engine], {
          version: browser.version(),
          entry,
          status: 'CHECK',
        });
        console.log('142 DECODE', engine, entry.decoded);
        ok(
          entry.decoded.length === 3 &&
            entry.decoded.every((x) => !x.rgb && !x.alpha && x.sha === x.expected),
          'RGB disagreement',
        );
        report.decode[engine].status = 'ZERO';
      } finally {
        if (engine !== 'chromium') {
          await browser.close();
          browser = null;
        }
      }
    });
  if (!browser) {
    process.exitCode = 1;
    return;
  }
  try {
    for (const [old, name] of [
      [true, af[0].path],
      [false, 'manifest.json'],
      ...files.map((f) => [false, f.path]),
      [false, 'corrupt'],
      [false, 'bitmap'],
      [false, 'upload'],
      [false, 'idle'],
    ]) {
      const k = (old ? 'A-' : 'D-') + name.split('/').at(-1);
      await attempt(k, async () => {
        await ensureBrowser();
        const v = await visit(old, 'negative', 'dim', 2, 0, name, name === 'idle');
        report.negative[k] = v;
        console.log('142 NEG', k, v.failed, v.entry.first);
      });
    }
    for (const warm of [false, true])
      for (const view of ['day', 'bright'])
        for (let i = 0; i < 3; i++)
          await attempt(`cost/${warm}/${view}/${i}`, async () => {
            await ensureBrowser();
            const row = { warm, view, i };
            report.cost.push(row);
            for (const old of i % 2 ? [false, true] : [true, false])
              row[old ? 'A' : 'D'] = await visit(old, 'cost', view, 2, 0, '', warm);
            row.deltaMs = row.D.entry.first.ms - row.A.entry.first.ms;
            console.log('142 COST', warm, view, i, row.deltaMs);
            ok(row.deltaMs <= 2000, 'over two seconds');
            for (const x of [row.A, row.D]) {
              ok(x.rss.peak && !x.rss.error, 'RSS unavailable');
              eq([x.entry.first.calls, x.entry.first.tris], [17, 35368]);
              for (const [phase, v] of Object.entries(x.entry.phases)) {
                const [l, h] = v.ends;
                ok(v.ends.every((t) => t[4] === 17 && t[5] === 35368));
                if (phase === 'fade') ok(l[0] === h[0] && l[1] !== h[1] && l[2] !== h[2]);
                if (phase === 'move') ok(l[0] !== h[0] && id(l[3]) !== id(h[3]));
              }
            }
          });
    const cases = new Set([
      'dim:2:0',
      'dim:2:1',
      'dim:2:-1',
      'bright:3:0',
      ...Object.keys(iso).flatMap((v) => stops.map((_, i) => `${v}:${i}:0`)),
    ]);
    for (const key of cases)
      await attempt(key, async () => {
        await ensureBrowser();
        const [view, h, s] = key.split(':'),
          file = [view, `h${h}`, s].join('-'),
          a = await visit(true, 'view', view, +h, +s),
          d = await visit(false, 'view', view, +h, +s);
        const A = a.entry,
          D = d.entry;
        save(`${file}-draws`, { A, D, paths: [a.paths, d.paths], warnings: [a.warns, d.warns] });
        for (const x of [a, d]) {
          ok(!x.warns.some((v) => v.includes('wall plate not mounted')));
          for (const [k, b] of Object.entries(x.raw)) eq(sha(b), x.entry.hashes[k]);
        }
        const pin = bindings(D, false, view, eff, table);
        eq(bindings(A, true, view, eff, table), pin);
        ok(
          D.lock[2].every((x, i) => Math.abs(x - [stops[h], 11.65, 14.5][i]) < 1e-4),
          'stop',
        );
        const { pairs, surfaces, ...stats } = grade(A, D, a.raw, d.raw, pin, rgba, png, seam);
        save(`${file}-pairs`, pairs);
        save(`${file}-surfaces`, surfaces);
        report.views[key] = { file, pin, ...stats };
        console.log(
          '142 VIEW',
          key,
          stats.walls,
          stats.columnSlot,
          stats.usable,
          stats.twin.max,
          stats.join.status,
        );
        ok(
          stats.twin.n && stats.twin.max <= stats.twin.bar && !stats.exclusions.visibility,
          'twin or visibility',
        );
        if (!+s) {
          eq(D.lock.slice(-2), [17, 35368]);
          ok(stats.walls.every(Boolean), 'plate/chart response');
        }
        if (view === 'dim' && h === '2') ok(stats.columnSlot.every(Boolean), 'column response');
        ok(stats.usable, 'no matched phase bins');
        if (!pairs.length || stats.join.status === 'RISE')
          miss(key, 'no paired samples or seam rise');
      });
    if (!seam) miss('128', 'original reducer absent; measured pair rises are diagnostic only');
  } finally {
    await browser.close();
    save('index', report);
    console.log(
      '142 INDEX',
      dir,
      Object.keys(report.views).length,
      'views;',
      missing.length,
      'missing',
    );
    if (missing.length) process.exitCode = 1;
  }
}
