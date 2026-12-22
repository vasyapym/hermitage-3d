// tests/st-george-wiring.test.ts
// The DECISION-1 step-3 pins (the vault record
// 03-1_projects/hermitage-3d-2026-11-26-new-room/round-1/DECISION-1.md, PINS P1–P6, P8, P10,
// with the round-2 amendments): they PIN the committed wiring, they probe nothing. P10 is the
// lane's diff-scope fence — it retires at the merge (the integrating authority owns the tree
// afterwards). P6 is conditional on the room manifest existing: the bake lands separately (the
// all-or-nothing manifest law, step 2 part 1), so the pin skips loud until then — never faked.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contract as militaryContract } from '../rooms/1812/contract';
import { AIRLOCKS, ENTRIES } from '../rooms/index';
import { contract as georgeContract } from '../rooms/st-george/contract';
import { indexRows } from '../src/ui/room-index';
import type { Bounds, Vec3 } from '../src/world/registry';
import {
  airlockEntering,
  nextAirlockOnPath,
  resolveRoute,
  validateRegistry,
} from '../src/world/registry';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const roomEntries = ENTRIES.filter((e) => e.kind === 'room');

const inside = (p: Vec3, b: Bounds): boolean =>
  p[0] >= b.min[0] &&
  p[0] <= b.max[0] &&
  p[1] >= b.min[1] &&
  p[1] <= b.max[1] &&
  p[2] >= b.min[2] &&
  p[2] <= b.max[2];

describe('P1 — the registry fences clean; the graph is one chain (St George retired, DEC-064)', () => {
  it('validates with zero issues', () => {
    expect(validateRegistry(ENTRIES, AIRLOCKS)).toEqual([]);
  });
  it('is exactly the chain square → rastrelli-gallery → jordan → military-gallery', () => {
    expect(ENTRIES.map((e) => e.id)).toEqual([
      'square',
      'rastrelli-gallery',
      'jordan',
      'military-gallery',
    ]);
    expect(ENTRIES.some((e) => e.id === 'st-george')).toBe(false);
    const handles = ENTRIES.map((e) => e.id);
    for (let i = 0; i + 1 < handles.length; i += 1) {
      const from = handles[i];
      const to = handles[i + 1];
      if (from === undefined || to === undefined) throw new Error('fixture: missing handle');
      const def = nextAirlockOnPath(ENTRIES, AIRLOCKS, from, to);
      expect(def, `${from} → ${to}`).not.toBeNull();
      const pair = [def?.from, def?.to];
      expect(pair).toContain(from);
      expect(pair).toContain(to);
    }
  });
});

describe('P2 — the throne-airlock is retired; the hall’s kept module still names its counterpart', () => {
  it('is absent from AIRLOCKS and from the live military-gallery neighbors', () => {
    expect(AIRLOCKS.some((a) => a.id === 'throne-airlock')).toBe(false);
    expect(militaryContract.neighbors).not.toContainEqual({
      to: 'st-george',
      airlock: 'throne-airlock',
    });
    expect(roomEntries.some((e) => e.id === 'st-george')).toBe(false);
    // The backlog contract stays intact for a future return.
    expect(georgeContract.neighbors).toContainEqual({
      to: 'military-gallery',
      airlock: 'throne-airlock',
    });
  });
});

describe('P3 — five stops H0…H4 on one axis; every gaze east', () => {
  const { stops } = georgeContract.rail;
  const { bounds } = georgeContract;
  it('is exactly H0…H4 in order, x strictly increasing, one shared y and z', () => {
    expect(stops.map((s) => s.id)).toEqual(['H0', 'H1', 'H2', 'H3', 'H4']);
    const xs = stops.map((s) => s.position[0]);
    for (let i = 0; i + 1 < xs.length; i += 1) {
      const a = xs[i];
      const b = xs[i + 1];
      if (a === undefined || b === undefined) throw new Error(`fixture: missing x at ${i}`);
      expect(a < b, `x ${String(a)} < ${String(b)}`).toBe(true);
    }
    expect(new Set(stops.map((s) => s.position[1])).size).toBe(1);
    expect(new Set(stops.map((s) => s.position[2])).size).toBe(1);
  });
  it('keeps every position and subject inside bounds; every subject east of its stop', () => {
    for (const stop of stops) {
      expect(inside(stop.position, bounds), `${stop.id} position`).toBe(true);
      expect(stop.subject, `${stop.id} has an authored subject`).not.toBeNull();
      if (stop.subject === null) continue;
      expect(inside(stop.subject, bounds), `${stop.id} subject`).toBe(true);
      expect(stop.subject[0], `${stop.id} subject east`).toBeGreaterThan(stop.position[0]);
    }
  });
});

describe('P4 — the throne-airlock def is retired (DEC-064)', () => {
  it('is absent from AIRLOCKS; every live airlock keeps headingFrom/headingTo null', () => {
    expect(AIRLOCKS.some((a) => a.id === 'throne-airlock')).toBe(false);
    for (const def of AIRLOCKS) {
      expect(def.headingFrom, def.id).toBeNull();
      expect(def.headingTo, def.id).toBeNull();
    }
  });
});

describe('P5 — the hall bounds intersect no other room’s bounds', () => {
  it('is disjoint from the committed rooms', () => {
    const disjoint = (a: Bounds, b: Bounds): boolean =>
      a.max[0] < b.min[0] ||
      b.max[0] < a.min[0] ||
      a.max[1] < b.min[1] ||
      b.max[1] < a.min[1] ||
      a.max[2] < b.min[2] ||
      b.max[2] < a.min[2];
    for (const entry of roomEntries) {
      if (entry.kind !== 'room' || entry.id === 'st-george') continue;
      expect(
        disjoint(georgeContract.bounds, entry.contract.bounds),
        `st-george vs ${entry.id}`,
      ).toBe(true);
    }
  });
});

describe('P6 — the manifest mirrors the contract', () => {
  const manifestPath = join(ROOT, 'public', 'assets', 'st-george', 'manifest.json');
  it('budget equals the contract budget; sha256 rows revalidate; states, res, intensity, uvSpread', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      files: readonly { path: string; bytes: number; sha256: string; kind: string }[];
      lightmaps: {
        states: readonly string[];
        res: number | null;
        intensity: Record<string, number> | null;
      };
      budget: Record<string, number>;
      uvSpread: {
        triangles: number;
        collapsed: number;
        stageSha256: string;
        glbSha256: string;
        meshes: Record<string, { triangles: number; collapsed: number }>;
        final: {
          triangles: number;
          collapsed: number;
          glbSha256: string;
          meshes: Record<string, { triangles: number; collapsed: number }>;
          perClass: Record<string, { triangles: number; collapsed: number }>;
        };
      };
    };
    expect(manifest.budget).toEqual(georgeContract.budget);
    for (const row of manifest.files) {
      const bytes = readFileSync(join(ROOT, 'public', 'assets', 'st-george', row.path));
      expect(bytes.length, row.path).toBe(row.bytes);
      expect(createHash('sha256').update(bytes).digest('hex'), row.path).toBe(row.sha256);
    }
    expect(manifest.lightmaps.states).toEqual(['day', 'dusk', 'nightChandeliers']);
    expect(manifest.lightmaps.res).toBe(2048); // the S4 flip: the final bake's chart
    const intensity = manifest.lightmaps.intensity;
    expect(intensity).not.toBeNull();
    for (const state of ['day', 'dusk', 'nightChandeliers']) {
      const v = intensity?.[state];
      expect(typeof v === 'number' && Number.isFinite(v) && v > 0, `intensity.${state}`).toBe(true);
    }
    // the published geometry grew to the optical envelope's certified export (the law's
    // own 62,474 drawn pin; the manifest's measured evidence row re-pinned with it —
    // head same-light-return's export, reply 5-reopen-thinker + 6942494's certificate)
    expect(manifest.uvSpread.triangles).toBe(62474);
    expect(manifest.uvSpread.collapsed).toBe(0);
    expect(manifest.uvSpread.stageSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.keys(manifest.uvSpread.meshes)).toHaveLength(17);
    expect(Object.values(manifest.uvSpread.meshes).every((r) => r.collapsed === 0)).toBe(true);
    const glb = manifest.files.find((r) => r.kind === 'glb');
    expect(glb).toBeDefined();
    expect(manifest.uvSpread.glbSha256).toBe(glb?.sha256);
    const final = manifest.uvSpread.final;
    expect(final).toBeDefined();
    expect(final.triangles).toBe(62474);
    expect(final.collapsed).toBe(0);
    expect(final.glbSha256).toBe(glb?.sha256);
    expect(Object.keys(final.meshes)).toHaveLength(17);
    expect(Object.values(final.meshes).every((r) => r.collapsed === 0)).toBe(true);
    // AL-SG-7/8: the class census is 24 (the balusters + the ceiling-ribs).
    expect(Object.keys(final.perClass)).toHaveLength(24);
    expect(Object.values(final.perClass).every((r) => r.collapsed === 0)).toBe(true);
    expect(Object.values(final.perClass).reduce((n, r) => n + r.triangles, 0)).toBe(62474);
  });
});

describe('P8 — St George is retired from every visitor surface (DEC-064)', () => {
  it('a cold entry at #/throne falls back to the square with unknown-route', () => {
    expect(resolveRoute(ENTRIES, '#/throne')).toEqual({
      node: 'square',
      route: '/throne',
      issues: ['unknown-route'],
    });
    expect(resolveRoute(ENTRIES, '#/throne?at=2026-06-21T12:00:00Z')).toEqual({
      node: 'square',
      route: '/throne',
      issues: ['unknown-route'],
    });
  });
  it('no airlock enters st-george; the kept contract keeps its H0 entry stop for a future return', () => {
    expect(airlockEntering(AIRLOCKS, 'st-george')).toBeNull();
    expect(georgeContract.rail.stops[0]?.id).toBe('H0');
  });
  it('the «Залы» index omits the hall (the registry is the index)', () => {
    const rows = indexRows(ENTRIES, null);
    expect(rows.map((r) => r.route)).not.toContain('/throne');
    expect(rows.some((r) => r.node === 'st-george')).toBe(false);
  });
});

describe('P10 — the lane’s diff-scope fence (retires at the merge)', () => {
  // The lane fence (the record's P10): nothing under src/engine/; rooms/jordan/,
  // rooms/rastrelli-gallery/, their assets, and the 1812 module and assets byte-identical;
  // registry.ts widened on the union lines only. The census misses the record's FILES list
  // named: src/world/prefetch.ts ROOM_IDS (noteManifest throws on the hall's manifest — the
  // load path), src/main.ts RAIL_CHAIN (the walk's boundary chain — M4 was inert without it),
  // and the typecheck-mandatory INTERIOR_LOOK_GAIN row (Record<RoomId, …>). All three are
  // one-line widenings of "the list's data" (DECISION-1, amendment 10); the protected rooms
  // stay byte-identical either way. The diff base is the BRANCH's own start commit,
  // computed as the merge-base with origin/main (d38cec0 for the st-george lane, whatever
  // the branch point is for any other lane) — cumulative over every landed step plus the
  // working tree, so the fence holds at review time AND at the merge, where a
  // working-tree status pin would be empty. The records rows (ROUNDS.md, budget-ledger.md)
  // joined the allowlist: a PARALLEL lane flips its own records rows on the branch (the
  // records law), the merge lands them.
  const gitDir = (): string => {
    const dotPath = join(ROOT, '.git');
    if (statSync(dotPath).isDirectory()) return dotPath;
    const dot = readFileSync(dotPath, 'utf8').trim();
    const m = /^gitdir:\s*(.+)$/.exec(dot);
    return m?.[1] ?? dotPath;
  };
  const ALLOWED = [
    /^src\/world\/registry\.ts$/,
    /^src\/world\/prefetch\.ts$/,
    /^src\/content\/lightmap-look\.ts$/,
    /^src\/main\.ts$/,
    /^src\/i18n\/(keys|en|ru)\.ts$/,
    /^rooms\/index\.ts$/,
    /^rooms\/1812\/contract\.ts$/,
    /^rooms\/st-george\//,
    /^tests\/st-george-wiring\.test\.ts$/,
    /^tests\/st-george-law\.test\.ts$/,
    /^tests\/rooms-registry\.test\.ts$/,
    /^tests\/room-index\.test\.ts$/,
    /^tests\/lightmap-look\.test\.ts$/,
    /^tests\/st-george\/stage2-pins\.test\.mjs$/,
    // the round's per-object pin files (the 102/103 specs' verify items): each new
    // object's pin test is the lane's own test, created on its own branch
    /^tests\/st-george\/cornice-pins\.test\.mjs$/,
    /^tests\/st-george\/throne-wall-pins\.test\.mjs$/,
    // the estimate amendment (head estimate-amendment, round 1): the certified
    // 62,474 room total re-stamps the two earlier pin files' own room-total rows
    // (ceiling-ribs T8, balustrade A7) — pre-existing st-george pin tests the
    // envelope's emit outgrew (head swept-witness's «breaks at the next
    // successful emit», handed to this head)
    /^tests\/st-george\/ceiling-ribs-pins\.test\.mjs$/,
    /^tests\/st-george\/balustrade-pins\.test\.mjs$/,
    // the optical envelope's regression (head picture-envelope, round 1): the lane's own
    // test beside the law/wiring pins
    /^tests\/st-george-envelope\.test\.ts$/,
    // the control-capture support task's probe (round 1, the thinker's control decision):
    // the served-state reconstruction of IMG_0229.PNG, run against the deployed site
    /^tools\/probes\/sg-sitting-capture\.mjs$/,
    // head same-light-return (round 1): the runtime tape's re-derivation after the
    // +1,411-face export (the switch's one-shot --capture cannot run post-install)
    /^tools\/probes\/sg-sitting-tape\.mjs$/,
    // head same-light-return (round 1): the after-publication captures (the banked
    // control pose re-run on the local build, the opposite look, the small pan) —
    // the banked control probe's own grammar, artifacts local-only under probes/
    /^tools\/probes\/sg-sitting-after3\.mjs$/,
    // head same-light-return (round 1): the chart evidence lock's dependent-proof
    // refresh (the SG140 row's owner step; the switch itself is one-shot) re-derives
    // the runtime pins through chart-switch constants()'s formula
    /^src\/assets\/sg-pin\.generated\.ts$/,
    // head same-light-return (round 1): the certified 62,474 drawn total re-stamps
    // the final-UV gate's own census pins (the P6 twin)
    /^tests\/st-george-final-uv\.test\.ts$/,
    // head cloth-address (round 1): the throne-cloth address binding's law/glb test
    /^tests\/st-george-cloth-address\.test\.ts$/,
    // head carpet-galloon (round 1): the cloth ornament hook/cache/lifecycle + galloon test
    /^tests\/st-george-carpet-galloon\.test\.ts$/,
    // head velvet-falls (round 1): fall profile orientation, cord axes and foot/clearance test
    /^tests\/st-george-velvet-falls\.test\.ts$/,
    // head embroidered-valance (round 1): eleven-unit layout, cord-axis alignment and fit test
    /^tests\/st-george-valance\.test\.ts$/,
    // head seat-upholstery (round 1): exposed back opening/galloon and cushion front/top test
    /^tests\/st-george-seat\.test\.ts$/,
    // light round heads (shared charted family stays the one existing lightmap-blend path):
    // head existing-light-and-openings — the shared sgState uniform and pane opening test
    /^src\/assets\/blend-gl\.ts$/,
    /^tests\/st-george-openings\.test\.ts$/,
    // light round head light-across-marble — receiver field / shared daylight balance test
    /^tests\/st-george-daylight\.test\.ts$/,
    // light round head light-across-marble — the shared chart-reader equality accounts for
    // the wall/shaft daylight continuation define (one chart reader, distinct materials)
    /^tests\/chart-owner\.test\.ts$/,
    // the asset chain's own lane files (the record's FILES block + amendment 7's rows)
    /^tools\/st-george\//,
    /^tools\/bake-logs\/st-george/,
    /^tools\/bpy\/st-george/,
    /^tools\/bpy\/plate-raster\.mjs$/,
    /^tools\/bpy\/bake\.py$/,
    /^tools\/bake\.mjs$/,
    /^tools\/gltf\/st-george(\.mjs|-uv\.mjs)?$/,
    // the shared asset driver carries the F1 uvSpread gate's manifest wiring; the
    // diff is scoped to that block by the test below (the registry test's shape)
    /^tools\/asset\.mjs$/,
    /^public\/assets\/st-george\//,
    /^\.gitignore$/,
    /^biome\.json$/,
    /^package\.json$/,
    /^docs\/STATE\.md$/,
    // the records rows a PARALLEL lane flips on its own branch (the records law); the
    // row-level check below pins them to the lane's key
    /^docs\/briefs\/ROUNDS\.md$/,
    /^docs\/budget-ledger\.md$/,
    /^docs\/artistic-license\.md$/,
    // the A–L source register's backfill (the brief-104 records op R2): the hall's own
    // register rows land in ATTRIBUTIONS.md on the lane's branch
    /^ATTRIBUTIONS\.md$/,
    // the round's own archive (the brief-104 records op R3; the lane's STATE/ROUNDS rows
    // point to it)
    /^docs\/archive\/2026-12-07-sgroom\.md$/,
  ];
  const FORBIDDEN = [
    /^src\/engine\//,
    /^rooms\/jordan\//,
    /^rooms\/rastrelli-gallery\//,
    /^public\/assets\/jordan\//,
    /^public\/assets\/rastrelli-gallery\//,
    /^public\/assets\/military-gallery\//,
    /^rooms\/1812\/room\.ts$/,
  ];
  // The base resolves ONLY when the fence applies (a non-main head): a main checkout with
  // no origin/main must not throw at suite collection (the review's R3). A missing base on
  // an applicable lane fails LOUD, never passes.
  const headRef = () =>
    execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
  const laneBase = (): string => {
    try {
      return execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], {
        cwd: ROOT,
        encoding: 'utf8',
      }).trim();
    } catch {
      throw new Error('the lane fence needs origin/main ancestry — fetch the base before the run');
    }
  };
  // The fence's trigger: a lane whose diff touches the hall's OWN content surface. The
  // shared files (lightmap-look, registry, main, i18n, the records rows) are not triggers —
  // another room's lane may widen its own row there; the st-george policy judges only
  // the lanes it protects (the review's R4). The fence test itself is not a trigger:
  // a lane that only fixes the fence (the t0-residue class) is not hall content.
  const HALL_SURFACE = [
    /^rooms\/st-george\//,
    /^tools\/st-george\//,
    /^tools\/bpy\/st-george/,
    /^tools\/gltf\/st-george\.mjs$/,
    /^tools\/bake-logs\/st-george/,
    /^public\/assets\/st-george\//,
    /^tests\/st-george-law\.test\.ts$/,
    /^tests\/st-george\/stage2-pins\.test\.mjs$/,
    /^tests\/st-george\/cornice-pins\.test\.mjs$/,
    /^tests\/st-george\/throne-wall-pins\.test\.mjs$/,
  ];
  it('every changed or added path is inside the lane’s allowlist', () => {
    const head = headRef();
    if (head === 'main' || existsSync(join(gitDir(), 'MERGE_HEAD'))) {
      // retired: the merge happened (or is in progress — the integrating session's tree
      // carries the other lanes' files by the merge itself, the fence's own law).
      return;
    }
    const branchPoint = laneBase();
    const paths = execFileSync('git', ['diff', '--name-only', branchPoint], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .split('\n')
      .filter((line) => line.length > 0)
      .concat(
        execFileSync('git', ['ls-files', '--others', '--exclude-standard'], {
          cwd: ROOT,
          encoding: 'utf8',
        })
          .split('\n')
          .filter((line) => line.length > 0),
      );
    const triggered = paths.some((p) => HALL_SURFACE.some((re) => re.test(p)));
    if (!triggered) return; // another room's lane: this fence does not judge its paths
    expect(paths.length, 'the lane has changes to pin').toBeGreaterThan(0);
    // The records rows are the lane's own data: every changed line carries the lane's
    // key — a foreign row's deletion does not pass under this lane's name (the review's
    // R7: the file-level allowance was broader than row ownership).
    for (const p of paths.filter((p) =>
      /^docs\/(briefs\/ROUNDS|budget-ledger|artistic-license|STATE)\.md$/.test(p),
    )) {
      const recordDiff = execFileSync('git', ['diff', branchPoint, '--', p], {
        cwd: ROOT,
        encoding: 'utf8',
      });
      for (const line of recordDiff
        .split('\n')
        .filter(
          (l) =>
            (l.startsWith('+') || l.startsWith('-')) &&
            !l.startsWith('+++') &&
            !l.startsWith('---'),
        )) {
        const body = line.slice(1).trim();
        // blank lines and table separators carry no row data
        if (body === '' || body.startsWith('|---')) continue;
        // the lane TEMPLATE's neutral placeholder is the law-mandated flip's removed side
        if (body.startsWith('Lanes: <!--')) continue;
        // the budget-ledger's st-george room row IS this lane's own data (the records law):
        // both sides of its measured re-stamp are the lane's flip — the row's head names the
        // room, not the lane key, by the ledger's own row format
        if (p === 'docs/budget-ledger.md' && body.startsWith('| st-george ')) continue;
        // the Lanes row is the ONE-LINE lane registry: the records law rewrites it at every
        // lane open/close, so BOTH sides of that flip are the registry's own data (the
        // sg-room-improve open commit replaced the standing 'Lanes: none open — …' row).
        if (body.startsWith('Lanes:')) continue;
        // STATE.md's room-family bullets: the lane edits its own room's live-state bullets
        // (the sg-room-improve open commit flipped the sg-room F1 disposition bullet). A ±
        // head naming the room family ('sg-room…') is this lane's own data; a foreign
        // room's bullet still fails (the review's R7, scoped to the room family, not the
        // exact lane key).
        if (p === 'docs/STATE.md' && body.slice(0, 80).includes('sg-room')) continue;
        // the lane key is the branch's own name (a '-lane' suffix stripped) — the same
        // branch-relative law as the base above (the review's R3/R4 shape): a lane
        // passes under its own key only, never a foreign row's name.
        const laneKey = head.replace(/-lane$/, '');
        // the review's S9: ownership is the row's HEAD naming the lane — a foreign row
        // that merely mentions this lane deep in its text must not pass.
        expect(
          body.slice(0, 80).includes(laneKey),
          `a records line of ${p} carries the lane key in its head: ${body.slice(0, 80)}`,
        ).toBe(true);
      }
    }
    for (const p of paths) {
      expect(
        ALLOWED.some((re) => re.test(p)),
        `changed path ${p} is inside the step-3 scope`,
      ).toBe(true);
      expect(
        FORBIDDEN.some((re) => re.test(p)),
        `protected path ${p} is untouched`,
      ).toBe(false);
    }
  });
  it('registry.ts’s diff touches only the union lines', () => {
    if (headRef() === 'main') return; // the fence's own retire law
    const diff = execFileSync('git', ['diff', laneBase(), '--', 'src/world/registry.ts'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const changed = diff
      .split('\n')
      .filter(
        (l) =>
          (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---'),
      )
      .map((l) => l.slice(1).trim());
    // The fence's protective clause, made conditional: a lane branch that never touched
    // the registry has an empty diff — nothing to fence (the widening assertion was the
    // st-george lane's own fact). The fence bites only when the diff exists.
    if (changed.length === 0) return;
    for (const line of changed) {
      expect(
        /^export type (RoomId|AirlockId|RouteKey)/.test(line) ||
          /^\| '/.test(line) ||
          line === ';' ||
          // mg-1812-look DECISION-1: the declared-doorway widening — the AirlockDef gains
          // headingFrom/headingTo (null on every other airlock; src/world/door.ts owns the
          // law). The block's own vocabulary is the fence's allowance; everything else in
          // the registry stays fenced.
          /heading(From|To)/.test(line) ||
          /mg-1812-look|src\/world\/door|declared door heading|levelled unit vector|declares one/.test(
            line,
          ) ||
          // mg-approach-split: the settle widening — the Stop gains the opt-in `settle` share
          // (the post-stop tail slice of the incoming leg's arc; src/camera/rail.ts owns the
          // law). The block's own vocabulary is the fence's allowance; everything else in
          // the registry stays fenced.
          /settle|mg-approach-split|mg-black-tail|B9d|kink-free|LOOK_TAIL_MS|LOOK_TAIL_LEAD_MS|SETTLE_MARGIN_MS|settle slice|time clock|reduced-motion cut|B10 surface|INCOMING leg|position-only law/.test(
            line,
          ) ||
          /^\/\*\*?$/.test(line) ||
          /^\*\/$/.test(line) ||
          /^\*/.test(line),
        `a union line only, got: ${line.slice(0, 60)}`,
      ).toBe(true);
    }
  });
  it('tools/asset.mjs’s diff is the uvSpread wiring only', () => {
    if (headRef() === 'main') return; // the fence's own retire law
    const diff = execFileSync('git', ['diff', laneBase(), '--', 'tools/asset.mjs'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const changed = diff
      .split('\n')
      .filter(
        (l) =>
          (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---'),
      )
      .map((l) => l.slice(1).trim());
    // conditional like the registry fence: a lane that never touched the driver has no diff.
    if (changed.length === 0) return;
    for (const line of changed) {
      // The F1 uvSpread block's own vocabulary (the st-george-scoped manifest gate +
      // the sha256 import); everything else in the shared driver stays fenced.
      expect(
        /uvSpread|st-george|sha256|F1|writeManifest|spread|summaryPath|summary\.json|existsSync|lm \?/.test(
          line,
        ) || /^[{}(]|^\}/.test(line),
        `the asset driver's diff is uvSpread wiring only, got: ${line.slice(0, 60)}`,
      ).toBe(true);
    }
  });
});
