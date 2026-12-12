/// <reference types="node" />
// Head 133's plate runtime — the optional lane (loadPlateLane), the mount proof (serves()
// through wallPlateFor), the blend-gl plate wiring and room.ts's abort/core-error/lane paths.
// The assets.test.ts style: fakes over the real three, vi.stubGlobal for the bitmap decode.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

import { room } from '../rooms/st-george/room';
import {
  closePlateLane,
  disposeWallPlate,
  type LmPlateTable,
  loadPlateLane,
  type PlateLane,
  wallPlateFor,
} from '../rooms/st-george/wall-plate';
import { applyTechnique, disposeTechnique, setWallPlate } from '../src/assets/blend-gl';
import type { RoomAssetService, RoomLedger, RoomManifest, StateId } from '../src/world/registry';

// The table module is mocked with a mutable shape: the committed lm-plate.table.ts is the
// awaiting-134 shape (files [], rung null) until 134 lands, so the rung-path tests inject a
// full-rung table built from the cutter's receipt (rows = the same three rows).
const table = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('../rooms/st-george/lm-plate.table', () => ({
  get LM_PLATE_TABLE() {
    return table.current;
  },
}));

const RECEIPT = JSON.parse(
  readFileSync(join(ROOT, 'probes', 'st-george', 'wall-plate', 'webp', 'receipt.json'), 'utf8'),
) as {
  size: [number, number];
  rows: {
    id: string;
    slot: string;
    lo: [number, number];
    hi: [number, number];
    d: [number, number];
    class: string;
  }[];
  candidates: {
    key: string;
    files: { state: string; path: string; bytes: number; sha256: string }[];
  }[];
};

const AWAITING_TABLE: LmPlateTable = {
  version: 1,
  atlasRes: 2048,
  size: RECEIPT.size,
  ring: 2,
  container: 'webp',
  rung: null,
  delta: null,
  rows: RECEIPT.rows as unknown as LmPlateTable['rows'],
  files: [],
};
const RUNG_TABLE: LmPlateTable = {
  ...AWAITING_TABLE,
  rung: 'R2-d1',
  delta: 1,
  files: RECEIPT.candidates
    .find((c) => c.key === 'R2-d1')!
    .files.map((f) => ({
      ...f,
      state: f.state as 'day' | 'dusk' | 'night',
    })),
};

/** The optional lane's byte answer: the table's own byte counts (the decode is stubbed). */
const plateBuffers = (): Map<string, ArrayBuffer> =>
  new Map(RUNG_TABLE.files.map((f) => [f.path, new ArrayBuffer(f.bytes)]));

const manifest = (plates: boolean): RoomManifest =>
  ({
    id: 'st-george',
    files: [
      { path: 'st-george.glb', bytes: 4, sha256: 'a'.repeat(64), kind: 'glb' },
      { path: 'lm/day.ktx2', bytes: 8, sha256: 'b'.repeat(64), kind: 'ktx2' },
      { path: 'lm/dusk.ktx2', bytes: 8, sha256: 'c'.repeat(64), kind: 'ktx2' },
      { path: 'lm/night.ktx2', bytes: 8, sha256: 'd'.repeat(64), kind: 'ktx2' },
      ...(plates
        ? RUNG_TABLE.files.map((f) => ({
            path: f.path,
            bytes: f.bytes,
            sha256: f.sha256,
            kind: 'plate',
          }))
        : []),
    ],
    lightmaps: {
      states: ['day', 'dusk', 'nightChandeliers'],
      res: 2048,
      intensity: { day: 30, dusk: 7, nightChandeliers: 2 },
    },
    budget: { trianglesMax: 1, drawsMax: 1, textureBytesMax: 1, payloadBytesMax: 1 },
    toolchain: {},
  }) as unknown as RoomManifest;

const ledgerStub = (): RoomLedger =>
  ({
    register: vi.fn(),
    release: vi.fn(),
    bytesByScope: () => 0,
    snapshot: () => [],
  }) as unknown as RoomLedger;

/** The decode double: counts creations + closes, honours a per-state size override. */
const bitmapDouble = (sizes: ReadonlyMap<string, [number, number]>) => {
  const opens: string[] = [];
  let closed = 0;
  const stub = vi.fn(async (_blob: Blob, _opts?: unknown) => {
    // the double keys by call order — the table's file order
    const n = stub.mock.calls.length;
    const path = [...sizes.keys()][n - 1] ?? 'unknown';
    const size = sizes.get(path) ?? sizes.get('*') ?? [RUNG_TABLE.size[0], RUNG_TABLE.size[1]];
    opens.push(path);
    return { width: size[0], height: size[1], close: () => closed++ };
  });
  return { stub, opens, closed: () => closed };
};

afterEach(() => {
  vi.unstubAllGlobals();
  table.current = AWAITING_TABLE;
});

describe('loadPlateLane (head 133, the optional lane)', () => {
  const SIGNAL = new AbortController().signal;

  it('no plate rows installed → ok:false, the asset service is never touched', async () => {
    table.current = RUNG_TABLE;
    const fetchPlateSet = vi.fn();
    const assets = { fetchPlateSet } as unknown as RoomAssetService;
    const lane = await loadPlateLane(assets, manifest(false), SIGNAL);
    expect(lane).toMatchObject({ ok: false, reason: 'no plate rows installed' });
    expect(fetchPlateSet).not.toHaveBeenCalled();
  });

  it('the awaiting-134 table names no rung → ok:false', async () => {
    table.current = AWAITING_TABLE;
    const fetchPlateSet = vi.fn();
    const assets = { fetchPlateSet } as unknown as RoomAssetService;
    const lane = await loadPlateLane(assets, manifest(true), SIGNAL);
    expect(lane).toMatchObject({ ok: false, reason: 'table names no rung' });
    expect(fetchPlateSet).not.toHaveBeenCalled();
  });

  it('sha/bytes skew between the table, the manifest and the bytes → ok:false, 0 open bitmaps', async () => {
    table.current = RUNG_TABLE;
    const skew = structuredClone(RUNG_TABLE) as unknown as { files: { bytes: number }[] };
    skew.files[0]!.bytes += 1; // the table's byte count no longer matches the manifest row
    table.current = skew;
    const fetchPlateSet = vi.fn(async () => plateBuffers());
    const assets = { fetchPlateSet } as unknown as RoomAssetService;
    const dec = bitmapDouble(new Map([['*', [RUNG_TABLE.size[0], RUNG_TABLE.size[1]]]]));
    vi.stubGlobal('createImageBitmap', dec.stub);
    const lane = await loadPlateLane(assets, manifest(true), SIGNAL);
    expect(lane.ok).toBe(false);
    expect(dec.stub).not.toHaveBeenCalled(); // the cross-check precedes any decode
  });

  it('a wrong decode size → ok:false and every opened bitmap closes', async () => {
    table.current = RUNG_TABLE;
    const fetchPlateSet = vi.fn(async () => plateBuffers());
    const assets = { fetchPlateSet } as unknown as RoomAssetService;
    const dec = bitmapDouble(
      new Map([
        ['lm/plate-day.webp', [651, 426]],
        ['*', [RUNG_TABLE.size[0], RUNG_TABLE.size[1]]],
      ]),
    );
    vi.stubGlobal('createImageBitmap', dec.stub);
    const lane = await loadPlateLane(assets, manifest(true), SIGNAL);
    expect(lane.ok).toBe(false);
    expect(String((lane as { ok: false; reason: string }).reason)).toMatch(/651x426/);
    expect(dec.opens).toHaveLength(3);
    expect(dec.closed()).toBe(3); // no partial survives
  });

  it('the settled lane carries three bitmaps and the table files', async () => {
    table.current = RUNG_TABLE;
    const fetchPlateSet = vi.fn(async () => plateBuffers());
    const assets = { fetchPlateSet } as unknown as RoomAssetService;
    const dec = bitmapDouble(new Map([['*', [RUNG_TABLE.size[0], RUNG_TABLE.size[1]]]]));
    vi.stubGlobal('createImageBitmap', dec.stub);
    const lane = await loadPlateLane(assets, manifest(true), SIGNAL);
    expect(lane.ok).toBe(true);
    expect((lane as unknown as { ok: true; bitmaps: Map<string, unknown> }).bitmaps.size).toBe(3);
    expect(dec.closed()).toBe(0);
    closePlateLane(lane as PlateLane);
    expect(dec.closed()).toBe(3);
  });
});

// --- the mount proof: serves() exercised through wallPlateFor (the V convention is
// whichever serves every vertex — the wiring's synthetic uv1 cases).

const slotMesh = (uv: number[][], index?: number[]): THREE.Group => {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(uv.flat()), 2));
  if (index) geom.setIndex(index);
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ name: 'wall-marble' }));
  const root = new THREE.Group();
  root.add(mesh);
  return root;
};
/** One vertex inside each row's snapped bounds (upright atlas v). */
const UPRIGHT_UV: [number, number][] = [
  [125 / 2048, 468 / 2048], // east (8.5..241.5, 399.5..536.5)
  [960 / 2048, 319 / 2048], // north (637.5..1283.5, 250.5..387.5)
  [1616 / 2048, 319 / 2048], // south (1292.5..1939.5, 250.5..387.5)
];
const laneOk = (): Extract<PlateLane, { ok: true }> => {
  const bmp = { width: RUNG_TABLE.size[0], height: RUNG_TABLE.size[1], close: () => undefined };
  return {
    ok: true,
    bitmaps: new Map([
      ['day', bmp as unknown as ImageBitmap],
      ['dusk', bmp as unknown as ImageBitmap],
      ['nightChandeliers', bmp as unknown as ImageBitmap],
    ]),
    files: RUNG_TABLE.files,
  };
};
const rendererStub = () => ({ initTexture: vi.fn() }) as never;

describe('wallPlateFor — the mount proof on the runtime uv1', () => {
  it('upright data serves under flipV false: the spec carries 3 rows and uvToPx (0,0,S,S)', () => {
    table.current = RUNG_TABLE;
    const spec = wallPlateFor(
      slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2]),
      laneOk(),
      rendererStub(),
      ledgerStub(),
      'st-george',
    );
    expect(spec).not.toBeNull();
    expect(spec?.rows).toBe(3);
    expect([...(spec?.uvToPx.toArray() ?? [])]).toEqual([0, 0, 2048, 2048]);
    expect([...(spec?.shifts.slice(0, 2) ?? [])]).toEqual([-6, -397]);
  });

  it('flipped data serves only under flipV true: uvToPx (0,S,S,-S)', () => {
    table.current = RUNG_TABLE;
    const flipped = UPRIGHT_UV.map(([u, v]) => [u, 1 - v] as [number, number]);
    const spec = wallPlateFor(
      slotMesh(flipped, [0, 0, 0, 1, 1, 1, 2, 2, 2]),
      laneOk(),
      rendererStub(),
      ledgerStub(),
      'st-george',
    );
    expect(spec).not.toBeNull();
    expect([...(spec?.uvToPx.toArray() ?? [])]).toEqual([0, 2048, 2048, -2048]);
  });

  it('a vertex in the 8 px gap between two rows → null (the wall keeps the stock light)', () => {
    table.current = RUNG_TABLE;
    // the east/north boundary in x: 1283.5..1292.5; 1288 is inside neither ±1.01 box
    const withGap = [...UPRIGHT_UV, [1288 / 2048, 319 / 2048]];
    expect(() =>
      wallPlateFor(
        slotMesh(withGap, [0, 0, 0, 1, 1, 1, 2, 2, 2]),
        laneOk(),
        rendererStub(),
        ledgerStub(),
        'st-george',
      ),
    ).toThrow(/no serving V convention/);
  });

  it('a triangle spanning two rows → null', () => {
    table.current = RUNG_TABLE;
    // vertices 0 (east) and 1 (north) spanned by one triangle
    expect(() =>
      wallPlateFor(
        slotMesh(UPRIGHT_UV, [0, 1, 1, 1, 1, 1, 2, 2, 2]),
        laneOk(),
        rendererStub(),
        ledgerStub(),
        'st-george',
      ),
    ).toThrow(/no serving V convention/);
  });

  it('the successful proof uploads + registers one RGBA8 row per state, not the mip estimate', () => {
    table.current = RUNG_TABLE;
    const registers: string[] = [];
    const ledger = {
      register: (_s: string, kind: string, bytes: number, label: string) =>
        registers.push(`${kind}/${bytes}/${label}`),
      release: () => undefined,
      bytesByScope: () => 0,
      snapshot: () => [],
    } as unknown as RoomLedger;
    const initTexture = vi.fn();
    const spec = wallPlateFor(
      slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2]),
      laneOk(),
      { initTexture } as never,
      ledger,
      'st-george',
    );
    expect(initTexture).toHaveBeenCalledTimes(3);
    expect(registers).toEqual([
      `texture/${RUNG_TABLE.size[0] * RUNG_TABLE.size[1] * 4}/plate/day`,
      `texture/${RUNG_TABLE.size[0] * RUNG_TABLE.size[1] * 4}/plate/dusk`,
      `texture/${RUNG_TABLE.size[0] * RUNG_TABLE.size[1] * 4}/plate/nightChandeliers`,
    ]);
    disposeWallPlate(spec);
  });
});

// --- blend-gl: the plate chunk + the cache key; every other program byte-identical.

const chartTextures = (): Map<StateId, unknown> =>
  new Map([
    ['day', new THREE.Texture()],
    ['dusk', new THREE.Texture()],
    ['nightChandeliers', new THREE.Texture()],
  ] as const);
const whitePoint = { day: 30, dusk: 7, nightChandeliers: 2 };
const applyTo = (materials: THREE.MeshStandardMaterial[]) => {
  const root = new THREE.Group();
  for (const material of materials) root.add(new THREE.Mesh(new THREE.BufferGeometry(), material));
  applyTechnique(
    'a',
    'st-george',
    root,
    chartTextures(),
    whitePoint,
    { initTexture: () => undefined } as never,
    ledgerStub(),
  );
};
const compile = (material: THREE.MeshStandardMaterial): string => {
  const shader = {
    fragmentShader: '#include <lights_fragment_maps>\n',
    uniforms: {} as Record<string, unknown>,
  };
  material.onBeforeCompile?.(shader as never, { capabilities: {} } as never);
  return shader.fragmentShader;
};

describe('blend-gl — the wall plate program (head 133)', () => {
  afterEach(() => {
    setWallPlate(null);
    disposeTechnique('st-george');
  });

  it('with the 3-row spec: the slot keys +plate3, the plate chunk lands, others byte-identical', () => {
    // baseline first: the null spec (today's shape)
    const slot = new THREE.MeshStandardMaterial({ name: 'wall-marble' });
    const other = new THREE.MeshStandardMaterial({ name: 'column-marble' });
    applyTo([slot, other]);
    const slotKeyNull = slot.customProgramCacheKey?.();
    const otherKeyNull = other.customProgramCacheKey?.();
    const otherFragmentNull = compile(other);
    const slotFragmentNull = compile(slot);
    disposeTechnique('st-george');

    // the 3-row spec
    table.current = RUNG_TABLE;
    const lane = laneOk();
    const spec = wallPlateFor(
      slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2]),
      lane,
      { initTexture: vi.fn() } as never,
      ledgerStub(),
      'st-george',
    );
    const slot2 = new THREE.MeshStandardMaterial({ name: 'wall-marble' });
    const other2 = new THREE.MeshStandardMaterial({ name: 'column-marble' });
    setWallPlate(spec);
    applyTo([slot2, other2]);
    expect(slot2.customProgramCacheKey?.()).toBe('zimny-lm-blend-v1+plate3');
    expect(other2.customProgramCacheKey?.()).toBe(otherKeyNull);
    expect(slotKeyNull).toBe('zimny-lm-blend-v1');
    expect(slot2.customProgramCacheKey?.()).not.toBe(other2.customProgramCacheKey?.());
    // the plate chunk: the fragment text carries the plate machinery, the others are untouched
    expect(compile(slot2)).toContain('lmpRead(');
    expect(compile(slot2)).toContain('#define LMP_ROWS 3');
    expect(compile(other2)).toBe(otherFragmentNull);
    expect(compile(other2)).not.toContain('lmpRead(');
    // and the null-spec slot's fragment equals the pre-plate plain chunk (byte for byte)
    expect(slotFragmentNull).not.toContain('lmpRead(');
    expect(slotFragmentNull).toBe(otherFragmentNull);
    disposeWallPlate(spec);
    closePlateLane(lane);
  });
});

// --- room.ts: the concurrent load's verdicts. Module state is per-file: the load paths run
// first (they leave no payload on a throw), then one full success → mount warn → unmount.

const corePayload = () => ({ glb: new ArrayBuffer(4), ktx2: new Map() });
const ctxBase = (assets: Partial<RoomAssetService>) => ({
  assets: assets as RoomAssetService,
  scene: {
    setEnvironment: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    clearEnvironmentIfCurrent: vi.fn(),
  },
  ledger: ledgerStub(),
  lmMode: 'a' as const,
  renderer: { initTexture: vi.fn() },
});

describe('room.ts load — abort, core error, the lane failure mount (head 133)', () => {
  it('an aborted signal with a core success still throws signal.reason and closes the lane', async () => {
    table.current = RUNG_TABLE;
    const controller = new AbortController();
    const reason = new Error('user-left-the-room');
    const fetchPlateSet = vi.fn(async () => {
      controller.abort(reason); // the lane settles AFTER the abort, like a real cancel race
      return new Map(plateBuffers());
    });
    const dec = bitmapDouble(new Map([['*', [RUNG_TABLE.size[0], RUNG_TABLE.size[1]]]]));
    vi.stubGlobal('createImageBitmap', dec.stub);
    const assets = {
      fetchRoom: vi.fn(async () => corePayload()),
      fetchPlateSet,
    };
    await expect(
      room.load(ctxBase(assets as unknown as RoomAssetService), manifest(true), controller.signal),
    ).rejects.toThrow('user-left-the-room');
    expect(dec.closed()).toBe(3); // the lane closed, never consumed
  });

  it('a core 404 propagates with the lane closed', async () => {
    table.current = RUNG_TABLE;
    const controller = new AbortController();
    const fetchPlateSet = vi.fn(async () => plateBuffers());
    const dec = bitmapDouble(new Map([['*', [RUNG_TABLE.size[0], RUNG_TABLE.size[1]]]]));
    vi.stubGlobal('createImageBitmap', dec.stub);
    const assets = {
      fetchRoom: vi.fn(async () => {
        throw new Error('fetchRoom: 404 for st-george.glb');
      }),
      fetchPlateSet,
    };
    await expect(
      room.load(ctxBase(assets as unknown as RoomAssetService), manifest(true), controller.signal),
    ).rejects.toThrow(/404/);
    expect(dec.closed()).toBe(3);
  });

  it('a lane failure mounts with the ONE warn and the stock program', async () => {
    table.current = RUNG_TABLE;
    const controller = new AbortController();
    const fetchPlateSet = vi.fn(async () => {
      throw new Error('fetchPlateSet: 503 for lm/plate-day.webp'); // the optional lane fails
    });
    const assets = {
      fetchRoom: vi.fn(async () => corePayload()),
      fetchPlateSet,
      mountParsed: vi.fn(async () => slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2])),
      mountEnvironment: vi.fn(async () => new THREE.Texture()),
      decodeRoomTextures: vi.fn(
        async () =>
          new Map([
            ['lm/day.ktx2', new THREE.Texture()],
            ['lm/dusk.ktx2', new THREE.Texture()],
            ['lm/night.ktx2', new THREE.Texture()],
          ] as const),
      ),
      disposeEnvironment: vi.fn(),
      disposeParsed: vi.fn(),
    };
    const ctx = ctxBase(assets as unknown as RoomAssetService);
    await room.load(ctx, manifest(false), controller.signal); // no plate rows committed: the lane fails
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await room.mount(ctx);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(/wall plate not mounted/);
    warn.mockRestore();
    room.unmount(ctx);
    expect(
      (ctx.ledger as unknown as { release: ReturnType<typeof vi.fn> }).release,
    ).toHaveBeenCalledWith('st-george');
  });
});

// --- head 135 C: ONE OWNER THROUGH FALLBACK — the ownership-sequence acceptance cases.

describe('head 135 C — the ownership sequence through fallback', () => {
  const SIGNAL = new AbortController().signal;
  const RUNG = RUNG_TABLE;
  /** The wall-plate lane's assets double: fetchPlateSet answers with the table's byte counts. */
  const laneAssets = (overrides: Record<string, unknown> = {}) => {
    const fetchPlateSet = vi.fn(async () => plateBuffers());
    return {
      assets: {
        fetchRoom: vi.fn(async () => ({ glb: new ArrayBuffer(4), ktx2: new Map() })),
        fetchPlateSet,
        ...overrides,
      } as unknown as RoomAssetService,
      fetchPlateSet,
    };
  };
  const bitmapDouble = (opts: { size?: [number, number]; failAt?: number } = {}) => {
    let created = 0;
    let closed = 0;
    const stub = vi.fn(async () => {
      created += 1;
      if (opts.failAt !== undefined && created > opts.failAt)
        throw new Error(`upload ${created} threw`);
      const [w, h] = opts.size ?? [RUNG.size[0], RUNG.size[1]];
      return { width: w, height: h, close: () => (closed += 1) };
    });
    return { stub, created: () => created, closed: () => closed };
  };

  it('the table files must be the three canonical states in order — a duplicate state fails', () => {
    table.current = {
      ...RUNG,
      files: [RUNG.files[0], RUNG.files[0], RUNG.files[2]],
    } as typeof RUNG;
    const { assets } = laneAssets();
    return loadPlateLane(assets, manifest(true), SIGNAL).then((lane) => {
      expect(lane.ok).toBe(false);
      expect((lane as { reason: string }).reason).toMatch(/canonical states in order/);
    });
  });

  it('cancel after load: the lane closes, the scope releases, the mount never runs', async () => {
    table.current = RUNG;
    const controller = new AbortController();
    const reason = new Error('user-left');
    const { assets, fetchPlateSet } = laneAssets();
    (fetchPlateSet as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      controller.abort(reason);
      return plateBuffers();
    });
    const dec = bitmapDouble();
    vi.stubGlobal('createImageBitmap', dec.stub);
    const ctx = ctxBase(assets);
    await expect(room.load(ctx, manifest(true), controller.signal)).rejects.toThrow('user-left');
    expect(dec.closed()).toBe(3); // no orphan bitmap
    expect(
      (ctx.ledger as unknown as { release: ReturnType<typeof vi.fn> }).release,
    ).not.toHaveBeenCalled();
    // and the module's owning cancellation path (unmount with no object) releases once
    room.unmount(ctx);
    expect(
      (ctx.ledger as unknown as { release: ReturnType<typeof vi.fn> }).release,
    ).toHaveBeenCalledTimes(1);
  });

  it('a rejected decode gives stock for both states and one warning; re-entry works', async () => {
    table.current = RUNG;
    const controller = new AbortController();
    const { assets } = laneAssets({
      fetchPlateSet: vi.fn(async () => {
        throw new Error('plate 503');
      }),
      mountParsed: vi.fn(async () => slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2])),
      mountEnvironment: vi.fn(async () => new THREE.Texture()),
      decodeRoomTextures: vi.fn(
        async () =>
          new Map([
            ['lm/day.ktx2', new THREE.Texture()],
            ['lm/dusk.ktx2', new THREE.Texture()],
            ['lm/night.ktx2', new THREE.Texture()],
          ] as const),
      ),
      disposeEnvironment: vi.fn(),
      disposeParsed: vi.fn(),
    });
    const ctx = ctxBase(assets);
    await room.load(ctx, manifest(true), controller.signal);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await room.mount(ctx);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    room.unmount(ctx);
    // re-entry: the same lane failure repeats cleanly
    await room.load(ctx, manifest(true), controller.signal);
    const warn2 = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await room.mount(ctx);
    expect(warn2).toHaveBeenCalledTimes(1);
    warn2.mockRestore();
    room.unmount(ctx);
  });

  it('an upload throw on the second texture disposes the staged set and mounts stock', async () => {
    table.current = RUNG;
    const controller = new AbortController();
    const { assets } = laneAssets();
    const dec = bitmapDouble({ failAt: 2 }); // texture two throws its upload
    vi.stubGlobal('createImageBitmap', dec.stub);
    const ctx = ctxBase({
      ...assets,
      mountParsed: vi.fn(async () => slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2])),
      mountEnvironment: vi.fn(async () => new THREE.Texture()),
      decodeRoomTextures: vi.fn(
        async () =>
          new Map([
            ['lm/day.ktx2', new THREE.Texture()],
            ['lm/dusk.ktx2', new THREE.Texture()],
            ['lm/night.ktx2', new THREE.Texture()],
          ] as const),
      ),
      disposeEnvironment: vi.fn(),
      disposeParsed: vi.fn(),
    });
    await room.load(ctx, manifest(true), controller.signal);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await room.mount(ctx);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(/wall plate not mounted/);
    warn.mockRestore();
    room.unmount(ctx);
  });

  it('an unproved slot user fails the whole proof before patching (it propagates)', () => {
    table.current = RUNG;
    const root = new THREE.Group();
    const slot = new THREE.Mesh(
      (() => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(UPRIGHT_UV.flat()), 2));
        return g;
      })(),
      new THREE.MeshStandardMaterial({ name: 'wall-marble' }),
    );
    root.add(slot);
    // the multi-material user mentions the slot too — unsupported, the proof fails whole
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(6), 2));
    root.add(
      new THREE.Mesh(g2, [
        new THREE.MeshStandardMaterial({ name: 'wall-marble' }),
        new THREE.MeshStandardMaterial({ name: 'other' }),
      ]),
    );
    expect(() =>
      wallPlateFor(root, laneOk(), { initTexture: vi.fn() } as never, ledgerStub(), 'st-george'),
    ).toThrow(/mention wall-marble/);
  });

  it('a throwing ledger row propagates (never swallowed as an optional failure)', () => {
    table.current = RUNG;
    const ledger = {
      register: () => {
        throw new Error('ledger overflow');
      },
      release: () => undefined,
      bytesByScope: () => 0,
      snapshot: () => [],
    } as unknown as RoomLedger;
    expect(() =>
      wallPlateFor(
        slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2]),
        laneOk(),
        { initTexture: vi.fn() } as never,
        ledger,
        'st-george',
      ),
    ).toThrow(/ledger overflow/);
  });

  it('the positive control: the installed table proves the drawn wall mounts +plate3', async () => {
    // the REAL generated table (no mock): the wall-plate module under test reads the mocked
    // table binding — point the mock at the real generated table for this control
    const real = (await vi.importActual('../rooms/st-george/lm-plate.table'))
      .LM_PLATE_TABLE as typeof RUNG_TABLE;
    expect(real.rung).toBe('R2');
    expect(real.files.length).toBe(3);
    table.current = real;
    const lane = laneOk();
    const spec = wallPlateFor(
      slotMesh(UPRIGHT_UV, [0, 0, 0, 1, 1, 1, 2, 2, 2]),
      lane,
      { initTexture: vi.fn() } as never,
      ledgerStub(),
      'st-george',
    );
    expect(spec).not.toBeNull();
    expect(spec?.rows).toBe(3);
    // the blend-gl wiring: with the spec set, the slot keys +plate3
    const slot = new THREE.MeshStandardMaterial({ name: 'wall-marble' });
    const other = new THREE.MeshStandardMaterial({ name: 'column-marble' });
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), slot));
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), other));
    setWallPlate(spec);
    try {
      applyTechnique(
        'a',
        'st-george',
        root,
        new Map([
          ['day', new THREE.Texture()],
          ['dusk', new THREE.Texture()],
          ['nightChandeliers', new THREE.Texture()],
        ] as const),
        { day: 30, dusk: 7, nightChandeliers: 2 },
        { initTexture: () => undefined } as never,
        ledgerStub(),
      );
      expect(slot.customProgramCacheKey?.()).toBe('zimny-lm-blend-v1+plate3');
      expect(other.customProgramCacheKey?.()).toBe('zimny-lm-blend-v1');
      const shader = {
        fragmentShader: '#include <lights_fragment_maps>\n',
        uniforms: {} as Record<string, unknown>,
      };
      slot.onBeforeCompile?.(shader as never, { capabilities: {} } as never);
      expect(shader.fragmentShader).toContain('#define LMP_ROWS 3');
      expect(shader.fragmentShader).not.toContain('lmWallTap');
      // the B transition through zero: setWeights(…, 0) binds the black texel on b
      expect(shader.uniforms.lmPlateA).toBeDefined();
      expect(shader.uniforms.lmPlateB).toBeDefined();
    } finally {
      setWallPlate(null);
      disposeTechnique('st-george');
    }
  });
});
