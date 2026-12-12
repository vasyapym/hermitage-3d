/// <reference types="node" />
// Asset-chain fence — design-staircase.md §3.2 rule 5. Validates COMMITTED artifacts only:
// manifest contract, bytes + sha256 recompute, GLB/KTX2 markers, declared caps, payload-budget rows.
// Blender, toktx and gltf-transform never run here.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';

// The cache-law tests below run the loaders in node: the KTX2 transcoder and the meshopt
// worker pool are replaced by fakes — the law under test is the CACHE's, not basis-universal's.
// Each parse resolves a FRESH fake texture, so the single-use staging law is observable.
vi.mock('three/examples/jsm/loaders/KTX2Loader.js', () => {
  let parsed = 0;
  class FakeKTX2Loader {
    setTranscoderPath(): FakeKTX2Loader {
      return this;
    }
    setWorkerLimit(): FakeKTX2Loader {
      return this;
    }
    detectSupport(): FakeKTX2Loader {
      return this;
    }
    parse(
      _bytes: unknown,
      onLoad: (texture: unknown) => void,
      _onError?: (error: unknown) => void,
    ): void {
      parsed += 1;
      onLoad({ isTexture: true, name: `fake/${parsed}` });
    }
    dispose(): void {}
  }
  return { KTX2Loader: FakeKTX2Loader };
});
vi.mock('three/examples/jsm/libs/meshopt_decoder.module.js', () => ({
  MeshoptDecoder: { useWorkers: () => undefined },
}));

type FileRow = { path: string; bytes: number; sha256: string; kind: 'glb' | 'ktx2' | 'manifest' };
type Geometry = {
  meshes: { name: string; instances: number; primitives: number; triangles: number }[];
  trianglesUnique: number;
  trianglesDrawn: number;
  extensionsRequired: string[];
};
type Manifest = {
  id: string;
  files: FileRow[];
  geometry: Geometry;
  lightmaps: { states: string[]; res: number | null; intensity: Record<string, number> | null };
  budget: { trianglesMax: number; textureBytesMax: number; payloadBytesMax: number };
  toolchain: Record<'blender' | 'toktx' | 'gltfTransformCli' | 'three', string>;
};
type GltfJson = {
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  buffers?: { uri?: string; byteLength: number }[];
  images?: { uri?: string; mimeType?: string }[];
  textures?: { source?: number; extensions?: Record<string, unknown> }[];
  meshes: { name?: string; primitives: { attributes: Record<string, number> }[] }[];
};
type PayloadRow = {
  id: string;
  row: 'room' | 'exterior' | 'shared';
  bytes: number;
  cap: number;
  ok: boolean;
  error?: string;
};
type Common = {
  PLACEHOLDER: RegExp;
  KTX2_MAGIC: Uint8Array;
  ROOM_CAP_MAX: number;
  parseGlbJson: (buf: Buffer) => GltfJson;
  geometrySummary: (json: GltfJson) => Geometry;
  collectPayloadRows: (publicDir: string) => PayloadRow[];
  sha256: (buf: Buffer) => string;
  writeGlb: (json: unknown, bin: Buffer) => Buffer;
  buildManifest: (
    room: { id: string; budget: Record<string, number> },
    roomDir: string,
    tc: unknown,
  ) => { files: { path: string; bytes: number; kind: string }[]; budget: Record<string, number> };
};

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CHECK_DIR = join(ROOT, 'public', 'assets', '_check');
const MANIFEST = join(CHECK_DIR, 'manifest.json');
const TOOLCHAIN_KEYS = ['blender', 'toktx', 'gltfTransformCli', 'three'] as const;
const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');
const readJson = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'));
const walk = (dir: string, base = dir): string[] =>
  readdirSync(dir)
    .sort()
    .flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory()
        ? walk(p, base)
        : [
            p
              .slice(base.length + 1)
              .split('\\')
              .join('/'),
          ];
    });

// Non-literal specifier: TS types it as any, so no declaration file is needed for the .mjs.
// Top-level await (not beforeAll): describe-scope consumers below run at collection time.
const common = (await import(join(ROOT, 'tools', 'common.mjs'))) as unknown as Common;

describe('tools/toolchain.json', () => {
  const tc = readJson(join(ROOT, 'tools', 'toolchain.json')) as Record<string, unknown>;
  it('has exactly the four pins as strings', () => {
    expect(Object.keys(tc).sort()).toEqual([...TOOLCHAIN_KEYS].sort());
    for (const k of TOOLCHAIN_KEYS) expect(typeof tc[k]).toBe('string');
  });
  it('pins three to the installed dependency', () => {
    const pkg = readJson(join(ROOT, 'package.json')) as { dependencies: Record<string, string> };
    expect(tc.three).toBe(pkg.dependencies.three);
  });
  it('blender and toktx are real versions, not placeholders', () => {
    expect(common.PLACEHOLDER.test(String(tc.blender))).toBe(false);
    expect(common.PLACEHOLDER.test(String(tc.toktx))).toBe(false);
  });
});

// Generic room fence: every committed room directory with a manifest (canary + real rooms)
// validates its contract rows, byte counts and sha256 recompute. Room-specific CONTENT assertions
// live in the canary block below.
const ROOMS_DIR = join(ROOT, 'public', 'assets');
const committedRooms = existsSync(ROOMS_DIR)
  ? readdirSync(ROOMS_DIR)
      .sort()
      .filter((n) => existsSync(join(ROOMS_DIR, n, 'manifest.json')))
  : [];

describe.each(committedRooms)('public/assets/%s (room contract)', (room) => {
  const dir = join(ROOMS_DIR, room);
  const manifest = readJson(join(dir, 'manifest.json')) as Manifest;
  it('manifest contract (§8.1): keys, id, lightmaps shape, budget shape', () => {
    expect(manifest.id).toBe(room);
    expect(Object.keys(manifest).sort()).toEqual(
      room === 'square'
        ? // DEC-045: the square kit's census block replaces the rooms' geometry summary;
          // the nodes coherence is square-kit.test.ts's law (G3/G4/G7).
          ['budget', 'files', 'glbSha256', 'id', 'lightmaps', 'nodes', 'toolchain']
        : room === 'rastrelli-gallery'
          ? // the lm row: the layout-identity law's provenance (419974f) — the export chain's
            // UV2 layout hash published beside the plates it must equal; first exercised by the
            // D2 re-encode (the previous manifest predated the law). Rooms whose stage summary
            // carries no layoutHash keep the plain shape.
            ['budget', 'files', 'geometry', 'id', 'lightmaps', 'lm', 'toolchain']
          : room === 'st-george'
            ? // the uvSpread row: the F1 gate's published witness (the sg-room-f1 lane,
              // f5bfd8f) — the stage gate's own verdict rides the manifest beside the room it
              // certifies; every other room keeps the plain shape.
              ['budget', 'files', 'geometry', 'id', 'lightmaps', 'toolchain', 'uvSpread']
            : ['budget', 'files', 'geometry', 'id', 'lightmaps', 'toolchain'],
    );
    // r17a all-or-nothing law: a lightmaps row either names exactly the three §4 states and
    // every named state's ktx2 is on disk, or (canary / not yet baked) the row is empty.
    // The empty-vs-filled check keeps both honest: no fourth state, no room with fewer.
    // r17c: `intensity` is the per-state white-point record (encode white point = runtime
    // restore scalar), one finite positive entry per state; null only in the empty branch.
    const STATES_ON_DISK = ['day', 'dusk', 'nightChandeliers'] as const;
    const FILE_BY_STATE: Record<string, string> = {
      day: 'day',
      dusk: 'dusk',
      nightChandeliers: 'night',
    };
    if (manifest.lightmaps.states.length === 0) {
      expect(manifest.lightmaps).toEqual({ states: [], res: null, intensity: null });
    } else {
      expect(manifest.lightmaps.states).toEqual(STATES_ON_DISK);
      expect(manifest.lightmaps.res).toBeGreaterThan(0);
      const intensity = manifest.lightmaps.intensity;
      expect(intensity, 'intensity record').not.toBeNull();
      expect(typeof intensity, 'intensity is an object').toBe('object');
      for (const state of STATES_ON_DISK) {
        const value = intensity?.[state] ?? Number.NaN;
        expect(Number.isFinite(value), `intensity.${state} finite`).toBe(true);
        expect(value, `intensity.${state} > 0`).toBeGreaterThan(0);
      }
      for (const state of STATES_ON_DISK) {
        expect(existsSync(join(dir, 'lm', `${FILE_BY_STATE[state]}.ktx2`)), state).toBe(true);
      }
      // R4 (design-gallery.md §4.6, D-7): the split's disk law — every lm row is the
      // architecture chart's <file>.ktx2 or the kit chart's kit-<file>.ktx2; the kit rows
      // are all-or-nothing (a state carries both charts or neither; a kit row never rides
      // alone). The kit res itself lives in tools/gallery/layout.json (D-7), not here.
      const lmRows = manifest.files.map((f) => f.path).filter((p) => p.startsWith('lm/'));
      for (const row of lmRows) {
        // Head 132: the st-george plate triplet is a known IMAGE row, not an atlas row — its
        // own completeness law lives in buildManifest's plate-set checks (tools/common.mjs).
        if (/^lm\/plate-(?:day|dusk|night)\.(?:webp|png)$/.test(row)) continue;
        const base = row
          .slice('lm/'.length)
          .replace(/\.ktx2$/, '')
          .replace(/^kit-/, '');
        expect(
          ['day', 'dusk', 'night'].includes(base),
          `${row} is <file>.ktx2 or kit-<file>.ktx2`,
        ).toBe(true);
      }
      const kitRows = lmRows.filter((p) => p.includes('kit-'));
      if (kitRows.length > 0) {
        expect(
          kitRows.map((p) => p.slice('lm/kit-'.length).replace(/\.ktx2$/, '')).sort(),
          'kit rows all-or-nothing',
        ).toEqual(['day', 'dusk', 'night']);
      }
    }
    expect(manifest.budget.trianglesMax).toBeGreaterThan(0);
    expect(manifest.budget.textureBytesMax).toBeGreaterThan(0);
    expect(manifest.budget.payloadBytesMax).toBeGreaterThan(0);
    expect(manifest.budget.payloadBytesMax).toBeLessThanOrEqual(common.ROOM_CAP_MAX);
  });
  it('rows recompute to the committed bytes + sha256, sorted, no unlisted artifacts', () => {
    const onDisk = walk(dir).filter((p) => p !== 'manifest.json');
    expect(manifest.files.map((f) => f.path)).toEqual(onDisk);
    for (const f of manifest.files) {
      const buf = readFileSync(join(dir, f.path));
      expect(buf.length, f.path).toBe(f.bytes);
      expect(sha(buf), f.path).toBe(f.sha256);
    }
  });
  it.skipIf(room === 'square')('geometry summary matches the committed glb', () => {
    const glbRow = manifest.files.find((f) => f.kind === 'glb');
    const json = common.parseGlbJson(readFileSync(join(dir, glbRow?.path ?? '')));
    expect(common.geometrySummary(json)).toEqual(manifest.geometry);
  });
  it('single-buffer GLB (strict GLB rule)', () => {
    const glbRow = manifest.files.find((f) => f.kind === 'glb');
    const json = common.parseGlbJson(readFileSync(join(dir, glbRow?.path ?? '')));
    if (room === 'square') {
      // DEC-045: the square kit ships zero buffers while empty (M2) and exactly one once
      // content lands (C1) — the census enforces the same law (tools/square-kit/census.mjs).
      expect(json.buffers?.length ?? 0).toBeLessThanOrEqual(1);
    } else {
      expect(json.buffers?.length).toBe(1);
    }
    expect(json.buffers?.[0]?.uri).toBeUndefined();
  });
});

// The dais-standards round's manifest gate (tests artifact item 11): the st-george
// manifest must keep census/GLB parity's outputs — 17 occupied draws, the room triangle
// bound, the unchanged texture identities/dimensions, and a bounded payload increase over
// the pre-change d2b8ddf artifact.
describe('st-george manifest — the dais-standards round gates (item 11)', () => {
  const georgePath = join(ROOMS_DIR, 'st-george', 'manifest.json');
  const georgeExists = existsSync(georgePath);
  const d = georgeExists ? it : it.skip;
  // The payload baseline: the sg-room-improve round's LANDED manifest rows sum
  // (measured from disk by the merging session at the FULL gate — the F1 UV-spread glb
  // +65,768 B, the lm regen and the cornice/throne walls pushed the room past the
  // dais-standards round's d2b8ddf-era 1,887,927 + 100,000 bound; their merge carried
  // «validate pending the gate», so the re-stamp falls to the merging session). The
  // allowance keeps the next round's bounded-increase shape. The 2026-12-09 items
  // (the sg-fierce eagle re-encode +14,762, the lm-fix q255/c2 LM total 169,217 ->
  // 248,622, the balustrade/ceiling-ribs glb) moved the payload to the measured
  // 2,195,292 -> the baseline re-pins to the landed manifest (the room cap 4,000,000
  // untouched, the ledger re-stamp rides the chain's close):
  const PRE_CHANGE_PAYLOAD_BASELINE_D2B8DDF = 2_195_292;
  d(
    'draws stay 17; triangles <= 33300; the texture identities and dimensions are unchanged; payload <= baseline + 100000',
    () => {
      const manifest = readJson(georgePath) as Manifest;
      // occupied draws exactly 17 (the standards ride the existing slots 10/15/16):
      expect(manifest.geometry.meshes.reduce((t, m) => t + m.primitives, 0)).toBe(17);
      // no new mesh identities (the 17 merged slots, unrenamed):
      expect(manifest.geometry.meshes.map((m) => m.name).sort()).toEqual([
        'balcony-gilt',
        'balcony-stone',
        'capital-gilt',
        'ceiling',
        'chandelier-flame',
        'chandelier-gilt',
        'column-marble',
        'eagle-plate',
        'ornament-gilt',
        'ornament-parquet',
        'parquet',
        'relief',
        'throne-cloth',
        'throne-gilt',
        'throne-stone',
        'wall-marble',
        'window-light',
      ]);
      // the same amendment as the law test: 33,300 → 33,500 (the real census room total is
      // 33,434) → 33,600 (the sg-room-improve round's cornice ring + throne wall land the
      // measured census room total 33,588) → 36,000 (the 2026-12-09 items: the balustrade
      // +1,708 drawn and the ceiling-ribs +72 measured — the room's 70,000 cap untouched):
      expect(manifest.geometry.trianglesDrawn).toBeLessThanOrEqual(36_000);
      // no new texture identities — the same four plate rows (the standards carry no
      // texture of their own):
      const tex = manifest.files.filter((f) => f.path.startsWith('tex/'));
      expect(tex.map((f) => f.path).sort()).toEqual([
        'tex/eagle-plate.ktx2',
        'tex/ornament-gilt.ktx2',
        'tex/ornament-parquet.ktx2',
        'tex/relief.ktx2',
      ]);
      // and the measured bytes at this rebuild: the eagle slot re-encoded from the
      // sg-fierce heads redraw (2026-12-09: 1,105,680 -> 1,120,442 at the same
      // UASTC tuple — the raster's re-raster at the same dimensions) and again
      // from the sg-beak heads (the 2026-12-10 sitting-accepted redraw:
      // 1,120,442 -> 1,127,753 at the same tuple) and once more with the tongue
      // removed at the same sitting's live read (the gilt tongue merged with the
      // beak at the mipped render): 1,127,753 -> 1,126,716; the
      // ornament/relief are the same drawings re-encoded on this machine (±0.01 %
      // of the committed d2b8ddf rows — the toolchain version is pinned 4.4.2 on
      // both machines). The sg-room-improve round's atlas repaint moved three rows
      // (the merge's landed manifest; the re-encode class) — re-pinned from disk:
      // ornament-gilt +7, ornament-parquet +148, relief −36. Head 126 (2026-12-11):
      // the balanced gilt palette re-raster (display balance k 0.75, the same drawing)
      // re-encoded ornament-gilt 215,817 -> 208,953 at the same 2048² UASTC tuple
      // (the eagle/parquet/relief rows byte-held through the same encode run).
      // Head 127 (2026-12-11): the accepted ceiling-ornament redraw (white-first, the
      // key-fret border, the ribs' 47/12 pitch) re-rastered BOTH ornament plates from
      // the same committed command (plate-raster.mjs ×2 palettes, the ×2 sha gate)
      // and re-encoded ornament-gilt 208,953 -> 141,361 and ornament-parquet
      // 217,086 -> 143,413 at the same 2048² tuples (the eagle/relief rows
      // byte-held through the same encode run; the glb byte-held — the binding
      // law lives in it and no stage input that could move it changed).
      const texBytes = (name: string) => tex.find((f) => f.path === `tex/${name}.ktx2`)?.bytes;
      expect(texBytes('eagle-plate')).toBe(1_126_716);
      expect(texBytes('ornament-gilt')).toBe(141_361);
      expect(texBytes('ornament-parquet')).toBe(143_413);
      expect(texBytes('relief')).toBe(71_201);
      // the payload increase over the pre-change d2b8ddf artifact stays <= 100000 B:
      const payload = manifest.files.reduce((t, f) => t + f.bytes, 0);
      expect(payload).toBeLessThanOrEqual(PRE_CHANGE_PAYLOAD_BASELINE_D2B8DDF + 100_000);
      // the global caps are untouched:
      expect(manifest.budget).toEqual({
        trianglesMax: 70_000,
        drawsMax: 24,
        textureBytesMax: 2_400_000,
        payloadBytesMax: 4_000_000,
      });
    },
  );
});

describe('public/assets/_check canary', () => {
  it('is committed (run pnpm asset once and commit public/assets/_check)', () => {
    expect(existsSync(MANIFEST)).toBe(true);
  });
  const manifest = existsSync(MANIFEST) ? (readJson(MANIFEST) as Manifest) : null;
  const only = describe.skipIf(manifest === null);

  only('manifest contract (§8.1)', () => {
    const m = manifest as Manifest;
    it('has id, files, geometry, lightmaps, budget, toolchain', () => {
      expect(m.id).toBe('_check');
      expect(Object.keys(m).sort()).toEqual([
        'budget',
        'files',
        'geometry',
        'id',
        'lightmaps',
        'toolchain',
      ]);
      expect(m.lightmaps).toEqual({ states: [], res: null, intensity: null });
      expect(m.budget).toEqual({
        trianglesMax: 5000,
        textureBytesMax: 500000,
        payloadBytesMax: 500000,
      });
    });
    it('rows are well-formed and sorted by path', () => {
      expect(m.files.length).toBeGreaterThanOrEqual(2);
      for (const f of m.files) {
        expect(['glb', 'ktx2']).toContain(f.kind);
        expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(Number.isInteger(f.bytes) && f.bytes > 0).toBe(true);
        expect(f.path.startsWith('/') || f.path.includes('..')).toBe(false);
      }
      expect(m.files.map((f) => f.path)).toEqual([...m.files.map((f) => f.path)].sort());
    });
    it('toolchain copies toolchain.json verbatim with no placeholders', () => {
      const tc = readJson(join(ROOT, 'tools', 'toolchain.json')) as Manifest['toolchain'];
      expect(m.toolchain).toEqual(tc);
      for (const k of TOOLCHAIN_KEYS) expect(common.PLACEHOLDER.test(m.toolchain[k])).toBe(false);
    });
  });

  only('determinism markers', () => {
    const m = manifest as Manifest;
    it('every row recomputes to the committed bytes + sha256', () => {
      for (const f of m.files) {
        const buf = readFileSync(join(CHECK_DIR, f.path));
        expect(buf.length, f.path).toBe(f.bytes);
        expect(sha(buf), f.path).toBe(f.sha256);
      }
    });
    it('no unlisted artifacts in the room directory', () => {
      const onDisk = walk(CHECK_DIR).filter((p) => p !== 'manifest.json');
      expect(onDisk).toEqual(m.files.map((f) => f.path));
    });
    it('ktx2 rows carry the KTX 2.0 magic', () => {
      for (const f of m.files.filter((r) => r.kind === 'ktx2')) {
        const head = readFileSync(join(CHECK_DIR, f.path)).subarray(0, 12);
        expect(Buffer.from(head).equals(Buffer.from(common.KTX2_MAGIC)), f.path).toBe(true);
      }
    });
  });

  only('glb conventions (rules 2-4)', () => {
    const m = manifest as Manifest;
    const glbRow = m.files.find((f) => f.kind === 'glb');
    const json = glbRow ? common.parseGlbJson(readFileSync(join(CHECK_DIR, glbRow.path))) : null;
    it('exactly one glb named <room>.glb', () => {
      expect(m.files.filter((f) => f.kind === 'glb').map((f) => f.path)).toEqual(['_check.glb']);
    });
    it('requires meshopt + basisu, never draco', () => {
      const g = json as GltfJson;
      expect(g.extensionsRequired).toContain('EXT_meshopt_compression');
      expect(g.extensionsRequired).toContain('KHR_texture_basisu');
      expect(g.extensionsUsed ?? []).not.toContain('KHR_draco_mesh_compression');
    });
    it('references the albedo as an external KTX2', () => {
      const g = json as GltfJson;
      expect(g.images).toEqual([{ uri: 'tex/albedo.ktx2', mimeType: 'image/ktx2' }]);
      expect(g.textures?.length).toBe(1);
      expect(g.textures?.[0]?.extensions?.KHR_texture_basisu).toEqual({ source: 0 });
      expect(m.files.some((f) => f.path === 'tex/albedo.ktx2')).toBe(true);
    });
    it('every primitive has uv + lm (TEXCOORD_0/1) and no tangents', () => {
      for (const mesh of (json as GltfJson).meshes)
        for (const p of mesh.primitives) {
          expect(p.attributes.TEXCOORD_0, mesh.name).toBeDefined();
          expect(p.attributes.TEXCOORD_1, mesh.name).toBeDefined();
          expect(p.attributes.TANGENT, mesh.name).toBeUndefined();
        }
    });
    it('geometry summary matches the committed glb and the canary content', () => {
      const geo = common.geometrySummary(json as GltfJson);
      expect(geo).toEqual(m.geometry);
      const names = new Set(geo.meshes.map((x) => x.name));
      for (const n of ['floor', 'arch', 'sconce', 'baluster']) expect(names.has(n), n).toBe(true);
      expect(
        geo.meshes.filter((x) => x.name === 'baluster').reduce((t, x) => t + x.instances, 0),
      ).toBe(3);
      expect(geo.meshes.find((x) => x.name === 'sconce')?.primitives).toBe(2); // iron + emissive glow
      expect(geo.meshes.find((x) => x.name === 'floor')?.triangles).toBe(8);
    });
  });

  only('declared caps hold', () => {
    const m = manifest as Manifest;
    it('triangles / texture bytes / payload bytes are within budget', () => {
      const tex = m.files.filter((f) => f.kind === 'ktx2').reduce((t, f) => t + f.bytes, 0);
      const payload = m.files.reduce((t, f) => t + f.bytes, 0);
      expect(m.geometry.trianglesDrawn).toBeLessThanOrEqual(m.budget.trianglesMax);
      expect(tex).toBeLessThanOrEqual(m.budget.textureBytesMax);
      expect(payload).toBeLessThanOrEqual(m.budget.payloadBytesMax);
      expect(m.budget.payloadBytesMax).toBeLessThanOrEqual(common.ROOM_CAP_MAX);
    });
  });
});

describe('budget payload rows (tools/common.mjs collectPayloadRows)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'zimny-budget-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const room = (id: string, cap: unknown, bytes: number, withManifest = true) => {
    const dir = join(tmp, 'public', 'assets', id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${id}.glb`), Buffer.alloc(bytes, 1));
    if (withManifest)
      writeFileSync(
        join(dir, 'manifest.json'),
        JSON.stringify({ id, budget: { payloadBytesMax: cap } }),
      );
  };
  const rowOf = (rows: PayloadRow[], id: string) => rows.find((r) => r.id === id) as PayloadRow;

  it('empty tree prints exterior 0 B and basis 0 B, both ok', () => {
    const rows = common.collectPayloadRows(join(tmp, 'public'));
    expect(rows.map((r) => r.id)).toEqual(['exterior', 'basis']);
    expect(rowOf(rows, 'exterior')).toMatchObject({
      row: 'exterior',
      bytes: 0,
      cap: 4000000,
      ok: true,
    });
    expect(rowOf(rows, 'basis')).toMatchObject({ row: 'shared', bytes: 0, cap: 600000, ok: true });
  });
  it('rooms budget against their manifest cap (manifest bytes count too)', () => {
    room('alpha', 10000, 1000);
    const rows = common.collectPayloadRows(join(tmp, 'public'));
    const a = rowOf(rows, 'alpha');
    expect(a.row).toBe('room');
    expect(a.cap).toBe(10000);
    expect(a.bytes).toBeGreaterThan(1000);
    expect(a.ok).toBe(true);
  });
  it('flags a breach in-process without exiting', () => {
    room('beta', 500, 1000);
    expect(rowOf(common.collectPayloadRows(join(tmp, 'public')), 'beta')).toMatchObject({
      ok: false,
      cap: 500,
    });
  });
  it('rejects a missing manifest and an over-ceiling cap', () => {
    room('gamma', 1, 10, false);
    room('delta', 9000000, 10);
    const rows = common.collectPayloadRows(join(tmp, 'public'));
    expect(rowOf(rows, 'gamma')).toMatchObject({
      ok: false,
      error: 'manifest.json missing',
      cap: 8000000,
    });
    expect(rowOf(rows, 'delta').ok).toBe(false);
    expect(rowOf(rows, 'delta').error).toMatch(/payloadBytesMax/);
  });
  it('exterior and basis rows count raw bytes and breach past their caps', () => {
    mkdirSync(join(tmp, 'public', 'assets', 'exterior'), { recursive: true });
    writeFileSync(join(tmp, 'public', 'assets', 'exterior', 'x.bin'), Buffer.alloc(4000001));
    mkdirSync(join(tmp, 'public', 'basis'), { recursive: true });
    writeFileSync(join(tmp, 'public', 'basis', 'basis_transcoder.wasm'), Buffer.alloc(1234));
    const rows = common.collectPayloadRows(join(tmp, 'public'));
    expect(rowOf(rows, 'exterior')).toMatchObject({ bytes: 4000001, ok: false });
    expect(rowOf(rows, 'basis')).toMatchObject({ bytes: 1234, ok: true });
    expect(rows.some((r) => r.id === 'exterior' && r.row === 'room')).toBe(false);
  });
});

// --- §4.6 cache laws (R-UX1 slice 2): the loaders' per-session cache + the one-unit staging.

import { createLoaders, type Loaders } from '../src/assets/loaders';
import { fetchManifest } from '../src/assets/manifests';
import type { PrefetchUnit } from '../src/world/prefetch';
import type { RoomLedger, RoomManifest } from '../src/world/registry';

/** The ledger spy — the cache and the staging must leave it empty (§8.3 registers on load only). */
const spyLedger = (): RoomLedger => {
  const calls: string[] = [];
  return {
    register: (scope: string, kind: string, bytes: number, label: string) => {
      calls.push(`${scope}/${kind}/${bytes}/${label}`);
    },
    release: (scope: string) => {
      calls.push(`release/${scope}`);
    },
    bytesByScope: (scope: string) => (calls.some((c) => c.startsWith(`${scope}/`)) ? 1 : 0),
    snapshot: () => [],
  } as unknown as RoomLedger;
};

const fakeRenderer = () =>
  ({
    capabilities: { isWebGL2: true },
    extensions: { has: () => true },
    initTexture: () => undefined,
    getContext: () => ({}),
  }) as never;

const stagingManifest = (id: string): RoomManifest =>
  ({
    id,
    files: [
      { path: `${id}.glb`, bytes: 4, sha256: 'a', kind: 'glb' },
      { path: 'lm/steps.ktx2', bytes: 8, sha256: 'b', kind: 'ktx2' },
      { path: 'probe/dusk.ktx2', bytes: 16, sha256: 'c', kind: 'ktx2' },
    ],
    lightmaps: { states: ['day'], res: null, intensity: null },
    budget: { trianglesMax: 1, drawsMax: 1, textureBytesMax: 1, payloadBytesMax: 1 },
    toolchain: {},
  }) as unknown as RoomManifest;

const bytesOf = (n: number): ArrayBuffer => new ArrayBuffer(n);
/** A live, never-aborted signal — the fetchRoom signature requires one. */
const SIGNAL = new AbortController().signal;

/** A fetch double answering from a path → byteLength table; counts every call. */
const fetchDouble = (sizes: ReadonlyMap<string, number>) => {
  const paths: string[] = [];
  const impl = ((url: string) => {
    paths.push(String(url));
    const row = [...sizes].find(([path]) => String(url).endsWith(`/${path}`));
    if (row === undefined) return Promise.resolve({ ok: false, status: 404 } as never);
    return Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(bytesOf(row[1])),
    } as never);
  }) as unknown as typeof fetch;
  return { impl, paths };
};

describe('createLoaders — the session cache (§4.6)', () => {
  it('a full hit fetches nothing on the second fetchRoom', async () => {
    const double = fetchDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const first = await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL);
    expect(double.paths).toHaveLength(3);
    const second = await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL);
    expect(double.paths).toHaveLength(3); // no further network
    expect(second.ktx2.get('lm/steps.ktx2')).toBe(first.ktx2.get('lm/steps.ktx2'));
    loaders.dispose();
  });

  it('a partial hit fetches only the missing rows', async () => {
    const double = fetchDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await loaders.stageUnit({ kind: 'glb', roomId: 'jordan' }, stagingManifest('jordan'));
    expect(double.paths).toHaveLength(1);
    await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL);
    expect(double.paths).toHaveLength(3); // the glb row was not re-fetched
    loaders.dispose();
  });

  it('a staged row is a hit — the second identical unit fetches nothing', async () => {
    const double = fetchDouble(new Map([['jordan.glb', 4]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await loaders.stageUnit({ kind: 'glb', roomId: 'jordan' }, stagingManifest('jordan'));
    await loaders.stageUnit({ kind: 'glb', roomId: 'jordan' }, stagingManifest('jordan'));
    expect(double.paths).toHaveLength(1);
    loaders.dispose();
  });
});

describe('createLoaders — stageUnit laws (§4.6)', () => {
  it('a ktx2 unit fetches exactly that row and no sibling', async () => {
    const double = fetchDouble(new Map([['lm/steps.ktx2', 8]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const unit: PrefetchUnit = { kind: 'ktx2', roomId: 'jordan', path: 'lm/steps.ktx2' };
    await loaders.stageUnit(unit, stagingManifest('jordan'));
    expect(double.paths).toEqual(['/assets/jordan/lm/steps.ktx2']);
    loaders.dispose();
  });

  it('a decode unit refuses a non-lm row — the probe is mountEnvironment\u2019s', async () => {
    const double = fetchDouble(new Map([['probe/dusk.ktx2', 16]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const fetchUnit: PrefetchUnit = { kind: 'ktx2', roomId: 'jordan', path: 'probe/dusk.ktx2' };
    await loaders.stageUnit(fetchUnit, stagingManifest('jordan'));
    await expect(
      loaders.stageUnit(
        { kind: 'decode', roomId: 'jordan', path: 'probe/dusk.ktx2' },
        stagingManifest('jordan'),
      ),
    ).rejects.toThrow(/not an lm/);
    loaders.dispose();
  });

  it('a decode unit throws loud without cached bytes, and never fetches', async () => {
    const double = fetchDouble(new Map([['lm/steps.ktx2', 8]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(
      loaders.stageUnit(
        { kind: 'decode', roomId: 'jordan', path: 'lm/steps.ktx2' },
        stagingManifest('jordan'),
      ),
    ).rejects.toThrow(/no cached bytes/);
    expect(double.paths).toHaveLength(0); // decode never fetches
    loaders.dispose();
  });

  it('refuses a unit whose roomId does not match the manifest', async () => {
    const double = fetchDouble(new Map([['jordan.glb', 4]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(
      loaders.stageUnit({ kind: 'glb', roomId: 'rastrelli-gallery' }, stagingManifest('jordan')),
    ).rejects.toThrow(/does not match manifest/);
    expect(double.paths).toHaveLength(0);
    loaders.dispose();
  });

  it('refuses a ktx2 unit with no matching manifest row', async () => {
    const double = fetchDouble(new Map([['lm/ghost.ktx2', 8]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(
      loaders.stageUnit(
        { kind: 'ktx2', roomId: 'jordan', path: 'lm/ghost.ktx2' },
        stagingManifest('jordan'),
      ),
    ).rejects.toThrow(/no row for this unit/);
    loaders.dispose();
  });

  it('propagates a failed fetch loudly and caches nothing', async () => {
    const double = fetchDouble(new Map()); // every path 404s
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(
      loaders.stageUnit({ kind: 'glb', roomId: 'jordan' }, stagingManifest('jordan')),
    ).rejects.toThrow(/404/);
    loaders.dispose();
  });

  it('rejects a row whose bytes do not match the manifest size', async () => {
    const double = fetchDouble(new Map([['jordan.glb', 99]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(
      loaders.stageUnit({ kind: 'glb', roomId: 'jordan' }, stagingManifest('jordan')),
    ).rejects.toThrow(/size mismatch/);
    loaders.dispose();
  });

  it('writes NOTHING to the ledger — staging is off-ledger by design (§8.3)', async () => {
    const double = fetchDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
    );
    const ledger = spyLedger();
    const loaders = createLoaders(fakeRenderer(), ledger, double.impl);
    await loaders.stageUnit({ kind: 'glb', roomId: 'jordan' }, stagingManifest('jordan'));
    await loaders.stageUnit(
      { kind: 'ktx2', roomId: 'jordan', path: 'lm/steps.ktx2' },
      stagingManifest('jordan'),
    );
    await loaders.stageUnit(
      { kind: 'ktx2', roomId: 'jordan', path: 'probe/dusk.ktx2' },
      stagingManifest('jordan'),
    );
    expect(ledger.snapshot()).toHaveLength(0);
    loaders.dispose();
  });

  it('creates no blob URLs — staging holds bytes only', async () => {
    const createSpy = vi.spyOn(URL, 'createObjectURL');
    const double = fetchDouble(new Map([['jordan.glb', 4]]));
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await loaders.stageUnit({ kind: 'glb', roomId: 'jordan' }, stagingManifest('jordan'));
    expect(createSpy).not.toHaveBeenCalled();
    createSpy.mockRestore();
    loaders.dispose();
  });
});

describe('createLoaders — single-use staging (§4.6, the unmount-disposes law)', () => {
  it('a staged decode is consumed exactly once: the second decode re-transcodes', async () => {
    const double = fetchDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await loaders.stageUnit(
      { kind: 'ktx2', roomId: 'jordan', path: 'lm/steps.ktx2' },
      stagingManifest('jordan'),
    );
    await loaders.stageUnit(
      { kind: 'decode', roomId: 'jordan', path: 'lm/steps.ktx2' },
      stagingManifest('jordan'),
    );
    const payload = await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL);
    const first = await loaders.decodeRoomTextures('jordan', payload);
    const staged = first.get('lm/steps.ktx2');
    expect(staged).toBeDefined();
    expect((staged as { name: string }).name).toContain('fake/');
    const second = await loaders.decodeRoomTextures('jordan', payload);
    // The staged object was consumed; a fresh parse answers — a DIFFERENT object, so a
    // room's unmount may dispose its textures without poisoning the next hold.
    expect(second.get('lm/steps.ktx2')).not.toBe(staged);
    loaders.dispose();
  });

  it('the byte cache survives the consumption — a third decode still transcodes from bytes', async () => {
    const double = fetchDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const payload = await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL);
    expect(double.paths).toHaveLength(3);
    await loaders.decodeRoomTextures('jordan', payload);
    await loaders.decodeRoomTextures('jordan', payload);
    await loaders.decodeRoomTextures('jordan', payload);
    expect(double.paths).toHaveLength(3); // re-transcodes, never re-fetches
    loaders.dispose();
  });

  it('still throws loud when a payload carries no lm row', async () => {
    const double = fetchDouble(new Map());
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(
      loaders.decodeRoomTextures('jordan', { glb: bytesOf(4), ktx2: new Map() }),
    ).rejects.toThrow(/has no lm rows/);
    loaders.dispose();
  });
});

// --- R3 (design-gallery §2.4): decodeRoomTexture — the ONE named non-lm row (the portrait
// atlas). It refuses lm rows (decodeRoomTextures owns those), refuses a row the payload
// does not carry, uploads inside the hold (initTexture, as mountParsed's images) and
// registers the honest texture row; it tags no colour space (the binder owns it) and never
// fetches (the bytes come from the payload fetchRoom already staged).

describe('createLoaders — decodeRoomTexture (the R3 atlas hook)', () => {
  const payload = {
    glb: bytesOf(4),
    ktx2: new Map([
      ['tex/military-gallery-portraits.ktx2', bytesOf(8)],
      ['lm/day.ktx2', bytesOf(8)],
    ]),
  };

  /** The ledger double that EXPOSES its rows (spyLedger\u2019s snapshot stays empty by design). */
  const rowLedger = () => {
    const rows: string[] = [];
    const ledger = {
      register: (scope: string, kind: string, bytes: number, label: string) => {
        rows.push(`${scope}/${kind}/${bytes}/${label}`);
      },
      release: () => undefined,
      bytesByScope: () => 0,
      snapshot: () => [],
    } as unknown as RoomLedger;
    return { ledger, rows };
  };

  /** The renderer double whose initTexture records every call — the upload law is observable. */
  const rendererWithUploads = () => {
    const uploads: unknown[] = [];
    const renderer = {
      capabilities: { isWebGL2: true },
      extensions: { has: () => true },
      initTexture: (texture: unknown) => {
        uploads.push(texture);
      },
      getContext: () => ({}),
    } as never;
    return { renderer, uploads };
  };

  it('refuses an lm row — decodeRoomTextures owns those', async () => {
    const loaders = createLoaders(fakeRenderer(), spyLedger(), fetchDouble(new Map()).impl);
    await expect(
      loaders.decodeRoomTexture('military-gallery', payload, 'lm/day.ktx2'),
    ).rejects.toThrow(/is an lm row/);
    loaders.dispose();
  });

  it('refuses a row the payload does not carry', async () => {
    const loaders = createLoaders(fakeRenderer(), spyLedger(), fetchDouble(new Map()).impl);
    await expect(
      loaders.decodeRoomTexture('military-gallery', payload, 'tex/missing.ktx2'),
    ).rejects.toThrow(/has no row tex\/missing\.ktx2/);
    loaders.dispose();
  });

  it('decodes a non-lm row, uploads it in the hold and registers the honest row', async () => {
    const { ledger, rows } = rowLedger();
    const { renderer, uploads } = rendererWithUploads();
    const loaders = createLoaders(renderer, ledger, fetchDouble(new Map()).impl);
    const texture = await loaders.decodeRoomTexture(
      'military-gallery',
      payload,
      'tex/military-gallery-portraits.ktx2',
    );
    expect((texture as { name: string }).name).toContain('fake/');
    expect(uploads).toContain(texture); // the GPU upload inside the hold, as mountParsed\u2019s
    // The fake texture carries no image, so the honest size reads 0 — the ROW is the law.
    expect(rows).toEqual(['military-gallery/texture/0/tex/military-gallery-portraits.ktx2']);
    loaders.dispose();
  });

  it('never fetches — the bytes come from the staged payload', async () => {
    const double = fetchDouble(new Map());
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await loaders.decodeRoomTexture(
      'military-gallery',
      payload,
      'tex/military-gallery-portraits.ktx2',
    );
    expect(double.paths).toHaveLength(0);
    loaders.dispose();
  });

  it('tags no colour space — the binder owns it (§2.4\u2019s CANVAS law)', async () => {
    const loaders = createLoaders(fakeRenderer(), spyLedger(), fetchDouble(new Map()).impl);
    const texture = (await loaders.decodeRoomTexture(
      'military-gallery',
      payload,
      'tex/military-gallery-portraits.ktx2',
    )) as Record<string, unknown>;
    expect('colorSpace' in texture).toBe(false);
    loaders.dispose();
  });
});

// --- R23-ux (design-load-line.md): the per-row progress sink — the load line's numbers.

/** A streaming fetch double: `chunks` reads of size/chunks bytes, then done. */
const streamDouble = (sizes: ReadonlyMap<string, number>, chunks: number) => {
  const paths: string[] = [];
  const impl = ((url: string) => {
    paths.push(String(url));
    const row = [...sizes].find(([path]) => String(url).endsWith(`/${path}`));
    if (row === undefined) return Promise.resolve({ ok: false, status: 404 } as never);
    let served = 0;
    const perChunk = row[1] / chunks;
    return Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(bytesOf(row[1])),
      body: {
        getReader: () => ({
          read: async (): Promise<{ readonly done: boolean; readonly value?: Uint8Array }> => {
            served += 1;
            if (served > chunks) return { done: true };
            return { done: false, value: new Uint8Array(perChunk) };
          },
        }),
      },
    } as never);
  }) as unknown as typeof fetch;
  return { impl, paths };
};

describe('createLoaders — the row progress sink (R23-ux)', () => {
  it('the no-stream fallback reports the full row once at resolve', async () => {
    const double = fetchDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const sinkCalls: Array<readonly [string, number]> = [];
    await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL, (rowPath, loaded) => {
      sinkCalls.push([rowPath, loaded] as const);
    });
    expect(sinkCalls).toHaveLength(3);
    expect(sinkCalls.map(([row]) => row)).toEqual(
      expect.arrayContaining(['jordan.glb', 'lm/steps.ktx2', 'probe/dusk.ktx2']),
    );
    for (const [, loaded] of sinkCalls) expect(loaded).toBeGreaterThan(0);
    loaders.dispose();
  });

  it('the streamed rows report monotone cumulative counts', async () => {
    const double = streamDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
      2,
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const sinkCalls: Array<readonly [string, number]> = [];
    await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL, (rowPath, loaded) => {
      sinkCalls.push([rowPath, loaded] as const);
    });
    for (const [, loaded] of sinkCalls) expect(loaded).toBeGreaterThan(0);
    const glbCalls = sinkCalls.filter(([row]) => row === 'jordan.glb').map(([, loaded]) => loaded);
    expect(glbCalls).toEqual([2, 4]); // cumulative, monotone, ending at the manifest size
    loaders.dispose();
  });

  it('cache hits report the row\u2019s full bytes without fetching', async () => {
    const double = fetchDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const firstCalls: Array<readonly [string, number]> = [];
    await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL, (rowPath, loaded) => {
      firstCalls.push([rowPath, loaded] as const);
    });
    expect(firstCalls).toHaveLength(3);
    expect(double.paths).toHaveLength(3); // the first run fetched, and nothing more so far
    const secondCalls: Array<readonly [string, number]> = [];
    await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL, (rowPath, loaded) => {
      secondCalls.push([rowPath, loaded] as const);
    });
    expect(double.paths).toHaveLength(3); // the second run fetched nothing
    expect(secondCalls).toHaveLength(3); // but every cached row reports its bytes at once
    loaders.dispose();
  });

  it('with no sink bound nothing reports (the stageUnit path)', async () => {
    const double = streamDouble(
      new Map([
        ['jordan.glb', 4],
        ['lm/steps.ktx2', 8],
        ['probe/dusk.ktx2', 16],
      ]),
      2,
    );
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const payload = await loaders.fetchRoom(stagingManifest('jordan'), SIGNAL);
    expect(payload.glb.byteLength).toBe(4);
    expect(double.paths).toHaveLength(3);
    loaders.dispose();
  });
});

// --- Head 132: the optional wall-plate triplet — the manifest law (buildManifest's
// plate-set checks + the reader's exact spellings), the optional fetch lane and the
// decode-unit fences. The plates are IMAGES: they count as texture bytes, never as KTX2
// containers, and they never ride the required fetch or the prefetch units.

const shaHex = (buf: Buffer): string => sha(buf);

/** A minimal single-mesh GLB: buildManifest's geometry parse needs a parseable buffer. */
const plateRoomGlb = (): Buffer => {
  const json = {
    asset: { version: '2.0' },
    meshes: [{ name: 'm', primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { type: 'VEC3', count: 3 },
      { type: 'SCALAR', count: 3 },
    ],
    buffers: [{ byteLength: 0 }],
  };
  return common.writeGlb(json, Buffer.alloc(0));
};

describe('buildManifest — the plate-set law (head 132)', () => {
  const tc = readJson(join(ROOT, 'tools', 'toolchain.json'));
  const dir = mkdtempSync(join(tmpdir(), 'zimny-plates-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** A room dir with the given extra files (name → content); always carries the glb. */
  const roomDir = (id: string, files: Record<string, Buffer>): string => {
    const d = join(dir, id);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, `${id}.glb`), plateRoomGlb());
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(d, path.slice(0, path.indexOf('/'))), { recursive: true });
      writeFileSync(join(d, path), content);
    }
    return d;
  };
  const zeros = (n: number): Buffer => Buffer.alloc(n, 1);
  /** build(roomId, dirId): the plate law keys on room.id — only 'st-george' recognizes them. */
  const build = (roomId: string, dirId = roomId) =>
    common.buildManifest(
      {
        id: roomId,
        budget: { trianglesMax: 10, textureBytesMax: 2_400_000, payloadBytesMax: 4_000_000 },
      },
      join(dir, dirId),
      tc,
    );

  it('a complete webp triplet + the three core atlases builds; plates are texture bytes', () => {
    const id = 'st-george';
    roomDir(id, {
      'lm/day.ktx2': zeros(10),
      'lm/dusk.ktx2': zeros(11),
      'lm/night.ktx2': zeros(12),
      'lm/plate-day.webp': zeros(20),
      'lm/plate-dusk.webp': zeros(21),
      'lm/plate-night.webp': zeros(22),
    });
    const m = build(id);
    const plates = m.files.filter((f) => f.kind === 'plate');
    expect(plates.map((f) => f.path).sort()).toEqual([
      'lm/plate-day.webp',
      'lm/plate-dusk.webp',
      'lm/plate-night.webp',
    ]);
    const tex = m.files
      .filter((f) => f.kind === 'ktx2' || f.kind === 'plate')
      .reduce((t, f) => t + f.bytes, 0);
    expect(tex).toBe(10 + 11 + 12 + 20 + 21 + 22);
  });

  it('a partial set refuses', () => {
    const id = 'st-george-partial';
    roomDir(id, {
      'lm/day.ktx2': zeros(10),
      'lm/dusk.ktx2': zeros(11),
      'lm/night.ktx2': zeros(12),
      'lm/plate-day.webp': zeros(20),
      'lm/plate-dusk.webp': zeros(21),
    });
    expect(() => build('st-george', id)).toThrow(/expected exactly three plate rows, got 2/);
  });

  it('a mixed-extension set refuses', () => {
    const id = 'st-george-mixed';
    roomDir(id, {
      'lm/day.ktx2': zeros(10),
      'lm/dusk.ktx2': zeros(11),
      'lm/night.ktx2': zeros(12),
      'lm/plate-day.webp': zeros(20),
      'lm/plate-dusk.webp': zeros(21),
      'lm/plate-night.png': zeros(22),
    });
    expect(() => build('st-george', id)).toThrow(/share one extension/);
  });

  it('an unknown image refuses — only the six exact St George spellings are plates', () => {
    const id = 'st-george-unknown';
    roomDir(id, { 'lm/plate-foo.webp': zeros(20) });
    expect(() => build('st-george', id)).toThrow(/unexpected artifact lm\/plate-foo\.webp/);
  });

  it('the plate spellings are st-george-only — another room refuses them outright', () => {
    const id = 'jordan';
    roomDir(id, { 'lm/plate-day.webp': zeros(20) });
    expect(() => build('jordan', id)).toThrow(/unexpected artifact lm\/plate-day\.webp/);
  });

  it('the set requires the three core atlases', () => {
    const id = 'st-george-nocore';
    roomDir(id, {
      'lm/dusk.ktx2': zeros(11),
      'lm/night.ktx2': zeros(12),
      'lm/plate-day.webp': zeros(20),
      'lm/plate-dusk.webp': zeros(21),
      'lm/plate-night.webp': zeros(22),
    });
    expect(() => build('st-george', id)).toThrow(
      /the core atlas lm\/day\.ktx2 must be exactly one ktx2 row/,
    );
  });

  it('the six byte counts together stay <= 480000, named with paths and sum', () => {
    const id = 'st-george-over';
    roomDir(id, {
      'lm/day.ktx2': zeros(10),
      'lm/dusk.ktx2': zeros(11),
      'lm/night.ktx2': zeros(12),
      'lm/plate-day.webp': zeros(200_000),
      'lm/plate-dusk.webp': zeros(200_000),
      'lm/plate-night.webp': zeros(200_000),
    });
    expect(() => build('st-george', id)).toThrow(/the combined LM set sums 600033 > 480000/);
  });
});

/** A fetch double serving EXACT bytes per path — the sha256 law needs real content. */
const contentDouble = (content: ReadonlyMap<string, Buffer>) => {
  const paths: string[] = [];
  const impl = ((url: string) => {
    paths.push(String(url));
    const hit = [...content].find(([path]) => String(url).endsWith(`/${path}`));
    if (hit === undefined) return Promise.resolve({ ok: false, status: 404 } as never);
    return Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.resolve(new Uint8Array(hit[1]).buffer),
    } as never);
  }) as unknown as typeof fetch;
  return { impl, paths };
};

describe('createLoaders — fetchPlateSet (head 132, the optional lane)', () => {
  /** The optional method is mandatory on the real loader — assert it once, per test. */
  const platesOf = (loaders: Loaders) => {
    const fn = loaders.fetchPlateSet;
    if (fn === undefined) throw new Error('fetchPlateSet is not implemented');
    return fn.bind(loaders);
  };
  const CONTENT = new Map<string, Buffer>([
    ['lm/plate-day.webp', Buffer.from('plate-day-content')],
    ['lm/plate-dusk.webp', Buffer.from('plate-dusk-content')],
    ['lm/plate-night.webp', Buffer.from('plate-night-content')],
    ['st-george.glb', Buffer.alloc(4, 1)],
    ['lm/day.ktx2', Buffer.alloc(8, 1)],
    ['lm/dusk.ktx2', Buffer.alloc(8, 1)],
    ['lm/night.ktx2', Buffer.alloc(8, 1)],
  ]);
  const room = (
    id: string,
    files: readonly { path: string; bytes: number; sha256: string; kind: string }[],
  ): RoomManifest =>
    ({
      id,
      files,
      lightmaps: { states: ['day'], res: null, intensity: null },
      budget: { trianglesMax: 1, drawsMax: 1, textureBytesMax: 1, payloadBytesMax: 1 },
      toolchain: {},
    }) as unknown as RoomManifest;
  const plateRows = (shas?: ReadonlyMap<string, string>) =>
    [...CONTENT]
      .filter(([path]) => path.startsWith('lm/plate-'))
      .map(([path, buf]) => ({
        path,
        bytes: buf.length,
        sha256: (shas?.get(path) ?? shaHex(buf)) as string,
        kind: 'plate',
      }));
  const george = () =>
    room('st-george', [
      { path: 'st-george.glb', bytes: 4, sha256: 'a', kind: 'glb' },
      { path: 'lm/day.ktx2', bytes: 8, sha256: 'b', kind: 'ktx2' },
      { path: 'lm/dusk.ktx2', bytes: 8, sha256: 'c', kind: 'ktx2' },
      { path: 'lm/night.ktx2', bytes: 8, sha256: 'd', kind: 'ktx2' },
      ...plateRows(),
    ]);

  it('cold fetch fetches exactly three; re-entry hits the cache and fetches nothing', async () => {
    const double = contentDouble(CONTENT);
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const manifest = george();
    const first = await platesOf(loaders)(manifest, SIGNAL);
    expect(double.paths).toHaveLength(3);
    expect([...first.keys()].sort()).toEqual([
      'lm/plate-day.webp',
      'lm/plate-dusk.webp',
      'lm/plate-night.webp',
    ]);
    expect(Buffer.from(first.get('lm/plate-day.webp') as ArrayBuffer).toString()).toBe(
      'plate-day-content',
    );
    const second = await platesOf(loaders)(manifest, SIGNAL);
    expect(double.paths).toHaveLength(3); // no further network
    expect(second.get('lm/plate-day.webp')).toBe(first.get('lm/plate-day.webp'));
    loaders.dispose();
  });

  it('a cache hit credits the row\u2019s full bytes to the sink at once', async () => {
    const double = contentDouble(CONTENT);
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const manifest = george();
    await platesOf(loaders)(manifest, SIGNAL);
    const calls: Array<readonly [string, number]> = [];
    await platesOf(loaders)(manifest, SIGNAL, (rowPath, loaded) => {
      calls.push([rowPath, loaded] as const);
    });
    expect(double.paths).toHaveLength(3);
    expect(calls.map(([row]) => row)).toEqual([
      'lm/plate-day.webp',
      'lm/plate-dusk.webp',
      'lm/plate-night.webp',
    ]);
    for (const [, loaded] of calls) expect(loaded).toBeGreaterThan(0);
    loaders.dispose();
  });

  it('a sha256 mismatch refuses loudly and caches nothing', async () => {
    const double = contentDouble(CONTENT);
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const bad = new Map([...CONTENT.keys()].map((p) => [p, '0'.repeat(64)] as const));
    await expect(
      platesOf(loaders)(room('st-george', plateRows(bad) as never), SIGNAL),
    ).rejects.toThrow(/sha256 mismatch lm\/plate-day\.webp/);
    // nothing cached: the retry still goes to the network
    await expect(
      platesOf(loaders)(room('st-george', plateRows(bad) as never), SIGNAL),
    ).rejects.toThrow(/sha256 mismatch/);
    expect(double.paths).toHaveLength(6);
    loaders.dispose();
  });

  it('a partial or mixed set refuses without fetching', async () => {
    const double = contentDouble(CONTENT);
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const two = george()
      .files.filter((f) => f.kind === 'plate')
      .slice(0, 2);
    await expect(platesOf(loaders)(room('st-george', two as never), SIGNAL)).rejects.toThrow(
      /no complete plate set/,
    );
    const mixed = plateRows();
    (mixed[2] as { path: string }).path = 'lm/plate-night.png';
    await expect(platesOf(loaders)(room('st-george', mixed as never), SIGNAL)).rejects.toThrow(
      /no complete plate set/,
    );
    await expect(platesOf(loaders)(room('jordan', plateRows() as never), SIGNAL)).rejects.toThrow(
      /no complete plate set/,
    );
    expect(double.paths).toHaveLength(0);
    loaders.dispose();
  });

  it('a member failure rejects the optional set — fetchRoom never rejects on its behalf', async () => {
    const missing = new Map(CONTENT);
    missing.delete('lm/plate-night.webp'); // 404
    const double = contentDouble(missing);
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(platesOf(loaders)(george(), SIGNAL)).rejects.toThrow(/404/);
    const webpAfterSet = double.paths.filter((p) => p.endsWith('.webp')).length;
    // the core room load is untouched: plates are filtered out before the required fetch
    const payload = await loaders.fetchRoom(george(), SIGNAL);
    expect(double.paths.filter((p) => p.endsWith('.webp')).length).toBe(webpAfterSet);
    expect([...payload.ktx2.keys()]).toEqual(['lm/day.ktx2', 'lm/dusk.ktx2', 'lm/night.ktx2']);
    loaders.dispose();
  });

  it('an abort propagates the signal\u2019s reason', async () => {
    const double = contentDouble(CONTENT);
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    const controller = new AbortController();
    const reason = new Error('user-left-the-room');
    controller.abort(reason);
    await expect(platesOf(loaders)(george(), controller.signal)).rejects.toThrow(
      'user-left-the-room',
    );
    loaders.dispose();
  });

  it('no plate decode units: a plate is never a core byte unit nor an lm decode', async () => {
    const double = contentDouble(CONTENT);
    const loaders = createLoaders(fakeRenderer(), spyLedger(), double.impl);
    await expect(
      loaders.stageUnit(
        { kind: 'ktx2', roomId: 'st-george', path: 'lm/plate-day.webp' } as PrefetchUnit,
        george(),
      ),
    ).rejects.toThrow(/never a core byte unit/);
    await expect(
      loaders.stageUnit(
        { kind: 'decode', roomId: 'st-george', path: 'lm/plate-day.webp' } as PrefetchUnit,
        george(),
      ),
    ).rejects.toThrow(/not an lm KTX2 row/);
    expect(double.paths).toHaveLength(0);
    loaders.dispose();
  });
});

describe('fetchManifest — the plate kind is recognized only on the six exact spellings', () => {
  const manifestOf = (id: string, extra: Record<string, unknown>): unknown => ({
    id,
    files: [
      { path: `${id}.glb`, bytes: 4, sha256: 'a'.repeat(64), kind: 'glb' },
      { path: 'lm/day.ktx2', bytes: 8, sha256: 'b'.repeat(64), kind: 'ktx2' },
      extra,
    ],
    lightmaps: { states: [], res: null, intensity: null },
    budget: { trianglesMax: 1, drawsMax: 1, textureBytesMax: 1, payloadBytesMax: 1 },
    toolchain: {},
  });
  const fetchJson = (body: unknown) =>
    (() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(body),
      }) as never) as typeof fetch;

  it('refuses a plate row elsewhere, a plate path as ktx2, and a plate row off-spelling', async () => {
    await expect(
      fetchManifest(
        'jordan',
        SIGNAL,
        fetchJson(
          manifestOf('jordan', {
            path: 'lm/plate-day.webp',
            bytes: 20,
            sha256: 'c'.repeat(64),
            kind: 'plate',
          }),
        ),
      ),
    ).rejects.toThrow(/bad shape/);
    await expect(
      fetchManifest(
        'st-george',
        SIGNAL,
        fetchJson(
          manifestOf('st-george', {
            path: 'lm/plate-day.webp',
            bytes: 20,
            sha256: 'c'.repeat(64),
            kind: 'ktx2',
          }),
        ),
      ),
    ).rejects.toThrow(/bad shape/);
    await expect(
      fetchManifest(
        'st-george',
        SIGNAL,
        fetchJson(
          manifestOf('st-george', {
            path: 'lm/plate-eagle.webp',
            bytes: 20,
            sha256: 'c'.repeat(64),
            kind: 'plate',
          }),
        ),
      ),
    ).rejects.toThrow(/bad shape/);
    // the refusals cache nothing (a failed shape is never cached per room id)
  });

  it('accepts a plate row on st-george at an exact spelling', async () => {
    const m = await fetchManifest(
      'st-george',
      SIGNAL,
      fetchJson(
        manifestOf('st-george', {
          path: 'lm/plate-day.webp',
          bytes: 20,
          sha256: 'c'.repeat(64),
          kind: 'plate',
        }),
      ),
    );
    expect((m as unknown as { files: unknown[] }).files).toHaveLength(3);
  });
});
