/// <reference types="node" />
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureChart } from '../rooms/st-george/chart-geometry';
import { room } from '../rooms/st-george/room';
import { applyWeights } from '../src/assets/blend-gl';
import { fetchManifest } from '../src/assets/manifests';
import {
  digest,
  requireChart,
  requiredShelf,
  SG_IMAGES,
  singleFlight,
} from '../src/assets/sg-required';
import { emptyPrefetchState, noteManifest, planPrefetch } from '../src/world/prefetch';
import type { LmMode, RoomFileRow, RoomLoadContext, RoomManifest } from '../src/world/registry';

const fixture = vi.hoisted(() => ({
  tape: { signature: '', runs: [] as number[] },
  retry: vi.fn(),
}));
vi.mock('../rooms/st-george/sg-tape.generated', () => ({ SG_TAPE: fixture.tape }));
vi.mock('../src/assets/sg-retry', () => ({ offerChartRetry: fixture.retry }));
const dir = new URL('../public/assets/st-george/', import.meta.url);
const raw = readFileSync(new URL('manifest.json', dir), 'utf8');
const m = JSON.parse(raw) as RoomManifest;
const file = (r: RoomFileRow) => Uint8Array.from(readFileSync(new URL(r.path, dir))).buffer;
const signal = () => new AbortController().signal;
let last: RoomLoadContext | undefined;
afterEach(() => {
  if (last) room.unmount(last);
  last = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fixture.retry.mockClear();
});

describe('required shelf', () => {
  it('rejects downgrade, wrong generation, wrong white, alias, mixed core, duplicate and stock', async () => {
    await requireChart(m);
    const first = m.files.find((r) => r.kind === 'plate')!;
    for (const bad of [
      { ...m, lightmaps: { ...m.lightmaps, requiredChart: null } },
      {
        ...m,
        lightmaps: {
          ...m.lightmaps,
          requiredChart: { ...m.lightmaps.requiredChart, generation: '0'.repeat(64) },
        },
      },
      { ...m, lightmaps: { ...m.lightmaps, intensity: { ...m.lightmaps.intensity, day: 1 } } },
      { ...m, files: m.files.map((r) => (r === first ? { ...r, path: 'lm/plate-day.png' } : r)) },
      {
        ...m,
        files: m.files.map((r) => (r.kind === 'glb' ? { ...r, sha256: '1'.repeat(64) } : r)),
      },
      { ...m, files: [...m.files, first] },
      { ...m, files: [...m.files, { ...first, path: 'lm/day.ktx2', kind: 'ktx2' }] },
    ])
      await expect(requireChart(bad as unknown as RoomManifest)).rejects.toThrow(/manifest/);
  });

  it('keeps idle failure silent, rejects skew before caching, offers foreground Retry', async () => {
    const fail = async () => new Response('', { status: 503 });
    await expect(fetchManifest(m.id, signal(), fail)).rejects.toThrow(/503/);
    expect(fixture.retry).not.toHaveBeenCalled();
    await expect(
      fetchManifest.entry(m.id, signal(), async () => new Response(raw + ' ')),
    ).rejects.toThrow(/sha256/);
    expect(fixture.retry).toHaveBeenCalledTimes(1);
    const ok = vi.fn(async () => new Response(raw));
    const pair = await Promise.all([
      fetchManifest(m.id, signal(), ok),
      fetchManifest.entry(m.id, signal(), ok),
    ]);
    expect(pair[0]).toBe(pair[1]);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it('detaches one cancelled waiter, not the surviving owner', async () => {
    const cache = singleFlight<number>(),
      c = new AbortController();
    let finish!: (n: number) => void;
    const pull = vi.fn(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
    const idle = cache.get('day', undefined, pull),
      wait = cache.get('day', c.signal, pull);
    c.abort(new Error('left'));
    await expect(wait).rejects.toThrow('left');
    finish(1);
    expect(await idle).toBe(1);
    expect(pull).toHaveBeenCalledTimes(1);
  });

  it('stages every byte once, never stages image decode, never hands out shelf backing', async () => {
    const pull = vi.fn(async (r: RoomFileRow) => file(r)),
      shelf = requiredShelf(pull);
    let state = noteManifest(emptyPrefetchState, 'st-george', m.files);
    const units = [];
    for (;;) {
      const step = planPrefetch(state, {
        settled: 'military-gallery',
        busy: false,
        neighbors: [{ to: 'st-george', airlock: 'throne-airlock' }],
      });
      if (!step.unit) break;
      units.push(step.unit);
      state = step.state;
    }
    expect(units.filter((u) => u.kind === 'plate')).toHaveLength(3);
    expect(units.some((u) => u.kind === 'decode')).toBe(false);
    const [p] = await Promise.all([
      shelf.fetchRoom(m, signal(), null),
      ...units.map((u) => shelf.stageUnit(u, m)),
    ]);
    const buf = p.chart!.images.get(SG_IMAGES[0][1])!;
    new Uint8Array(buf).fill(0);
    const again = await shelf.fetchRoom(m, signal(), null);
    expect(new Uint8Array(again.chart!.images.get(SG_IMAGES[0][1])!)[0]).toBe(82);
    expect(pull).toHaveBeenCalledTimes(m.files.length);
  });

  it.each(['glb', 'ktx2', 'plate'])(
    'rejects same-size %s poison and retries only the missing row',
    async (kind) => {
      const bad = m.files.find((r) => r.kind === kind)!;
      let poison = true;
      const pull = vi.fn(async (r: RoomFileRow) =>
        poison && r === bad ? new ArrayBuffer(r.bytes) : file(r),
      );
      const shelf = requiredShelf(pull);
      await expect(shelf.fetchRoom(m, signal(), null)).rejects.toThrow(/sha256/);
      poison = false;
      await shelf.fetchRoom(m, signal(), null);
      expect(pull).toHaveBeenCalledTimes(m.files.length + 1);
    },
  );
});

async function setup(mode: LmMode = 'a') {
  const root = new THREE.Group();
  const mats = ['wall-marble', 'column-marble'].map(
    (name) => new THREE.MeshStandardMaterial({ name }),
  );
  for (const mat of mats) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array([0, 0, 0.01, 0, 0, 0.01]), 2));
    g.setAttribute(
      'sgBox',
      new THREE.BufferAttribute(new Uint16Array([0, 0, 31, 31, 0, 0, 31, 31, 0, 0, 31, 31]), 4),
    );
    g.setIndex([0, 1, 2]);
    root.add(new THREE.Mesh(g, mat));
  }
  const sample = captureChart(root);
  fixture.tape.runs = sample.runs;
  fixture.tape.signature = await digest(new Float32Array(sample.stream).buffer);
  for (const child of root.children) (child as THREE.Mesh).geometry.deleteAttribute('sgBox');
  const c = new AbortController(),
    fault = { at: '' };
  const closes: ReturnType<typeof vi.fn>[] = [],
    disposes: ReturnType<typeof vi.fn>[] = [];
  const opened: object[] = [],
    uploads: THREE.Texture[] = [];
  const bitmap = vi.fn(async (blob: Blob, options: ImageBitmapOptions) => {
    expect(blob.type).toBe('image/webp');
    expect(options).toMatchObject({ colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const n = opened.length;
    const close = vi.fn();
    const b = { width: fault.at === 'size' && n === 1 ? 652 : 2048, height: 2048, close };
    opened.push(b);
    if (fault.at === 'decode' && n === 1) throw Error('decode');
    if (n === 2) {
      await Promise.resolve();
      if (fault.at === 'cancel') c.abort(Error('cancel'));
    }
    closes.push(close);
    return b;
  });
  vi.stubGlobal('createImageBitmap', bitmap);
  const initTexture = vi.fn((t: THREE.Texture) => {
    const dispose = vi.fn();
    disposes.push(dispose);
    t.addEventListener('dispose', dispose);
    uploads.push(t);
    if (fault.at === 'upload' && uploads.length === 2) throw Error('upload');
  });
  const register = vi.fn((_id: string, kind: string, _bytes: number, label: string) => {
    if (
      (fault.at === 'payload' && kind === 'plate') ||
      (fault.at === 'gpu' && label === 'chart/dusk') ||
      (fault.at === 'rt' && label === 'preblend-rt') ||
      (fault.at === 'box' && label.startsWith('sgBox/'))
    )
      throw Error(fault.at);
  });
  const ledger = { register, release: vi.fn() };
  const shelf = requiredShelf(async (r) => {
    if (fault.at === 'core' && r.kind === 'glb') throw Error('core 404');
    return file(r);
  });
  const assets = {
    fetchRoom: vi.fn(async (manifest: RoomManifest, s: AbortSignal) => {
      const p = await shelf.fetchRoom(manifest, s, null);
      if (fault.at === 'swap') new Uint8Array(p.chart!.images.get(SG_IMAGES[2][1])!).fill(1);
      return p;
    }),
    mountParsed: vi.fn(async () => {
      if (fault.at === 'parse') throw Error('parse');
      if (fault.at === 'abort-parse') c.abort(Error('abort-parse'));
      return root;
    }),
    mountEnvironment: vi.fn(async () => {
      if (fault.at === 'pmrem') throw Error('pmrem');
      return new THREE.Texture();
    }),
    disposeEnvironment: vi.fn(),
    disposeParsed: vi.fn(() => {
      for (const mat of mats) expect(mat.lightMap).toBeNull();
      for (const child of root.children) (child as THREE.Mesh).geometry.deleteAttribute('sgBox');
    }),
  };
  const scene = {
    add: vi.fn(() => {
      if (fault.at === 'add') throw Error('add');
    }),
    remove: vi.fn(),
    setEnvironment: vi.fn(() => {
      if (fault.at === 'publish') throw Error('publish');
    }),
    clearEnvironmentIfCurrent: vi.fn(() => false),
  };
  const renderer = {
    initTexture,
    capabilities: { isWebGL2: true },
    getContext: () => ({
      getExtension: () => ({}),
      getError: () => 0,
      isContextLost: () => false,
      NO_ERROR: 0,
    }),
  };
  const ctx = { assets, scene, renderer, ledger, lmMode: mode } as unknown as RoomLoadContext;
  last = ctx;
  const load = () => room.load(ctx, m, c.signal);
  const enter = async () => {
    await load();
    await room.mount(ctx);
  };
  return {
    ctx,
    c,
    fault,
    enter,
    load,
    mats,
    scene,
    ledger,
    uploads,
    closes,
    disposes,
    assets,
    opened,
    bitmap,
  };
}

describe('visit owner', () => {
  it.each([
    'core',
    'swap',
    'payload',
    'decode',
    'size',
    'cancel',
    'parse',
    'abort-parse',
    'proof',
    'box',
    'upload',
    'gpu',
    'rt',
    'pmrem',
    'add',
    'publish',
  ])('unwinds %s exactly once and permits another entry', async (at) => {
    const a = await setup(at === 'rt' ? 'b-rt' : 'a');
    const rt = vi.spyOn(THREE.WebGLRenderTarget.prototype, 'dispose');
    a.fault.at = at;
    if (at === 'proof') fixture.tape.signature = 'bad';
    const message = at === 'swap' ? 'sha256' : at === 'size' ? '652x2048' : at;
    await expect(a.enter()).rejects.toThrow(message);
    room.unmount(a.ctx);
    room.unmount(a.ctx);
    expect(a.ledger.release).toHaveBeenCalledTimes(1);
    expect(fixture.retry).toHaveBeenCalledTimes(at === 'cancel' || at === 'abort-parse' ? 0 : 1);
    if (['core', 'swap', 'payload'].includes(at)) expect(a.bitmap).not.toHaveBeenCalled();
    else expect(a.closes).toHaveLength(at === 'decode' ? 2 : 3);
    if (at === 'upload') {
      expect(a.disposes).toHaveLength(2);
      expect(a.ledger.register.mock.calls.some((r) => r[1] === 'texture')).toBe(false);
    }
    if (at === 'rt') expect(rt).toHaveBeenCalledTimes(1);
    if (at === 'proof' || at === 'box') expect(a.uploads).toHaveLength(0);
    if (at === 'abort-parse') expect(a.assets.disposeParsed).toHaveBeenCalledTimes(1);
    if (at === 'add' || at === 'publish') {
      expect(a.scene.remove).toHaveBeenCalledTimes(1);
      expect(a.assets.disposeEnvironment).toHaveBeenCalledTimes(1);
    } else expect(a.scene.add).not.toHaveBeenCalled();
    for (const f of [...a.closes, ...a.disposes]) expect(f).toHaveBeenCalledTimes(1);
    await expect(room.mount(a.ctx)).rejects.toThrow(/before settled/);
    const b = await setup();
    await b.enter();
    room.unmount(b.ctx);
    expect(b.ledger.release).toHaveBeenCalledTimes(1);
    for (const f of [...b.closes, ...b.disposes]) expect(f).toHaveBeenCalledTimes(1);
  });

  it('closes a settled but unconsumed decode on cancellation without a host unmount', async () => {
    const a = await setup();
    await a.load();
    a.c.abort();
    expect(a.ledger.release).toHaveBeenCalledTimes(1);
    for (const f of a.closes) expect(f).toHaveBeenCalledTimes(1);
    expect(a.assets.mountParsed).not.toHaveBeenCalled();
    expect(fixture.retry).not.toHaveBeenCalled();
  });

  it.each(['a', 'b-discrete', 'b-rt'] as const)(
    'binds one cubic reader for both materials in %s',
    async (mode) => {
      const a = await setup(mode);
      await a.enter();
      await room.mount(a.ctx);
      expect(a.uploads).toHaveLength(3);
      expect(
        a.ledger.register.mock.calls.filter((r) => r[1] === 'plate').reduce((n, r) => n + r[2], 0),
      ).toBe(748160);
      expect(
        a.ledger.register.mock.calls.filter((r) => r[1] === 'texture').map((r) => r[2]),
      ).toEqual([16777216, 16777216, 16777216]);
      a.uploads.forEach((t, i) => {
        expect(t.image).toBe(a.opened[i]);
        expect(t).toMatchObject({
          channel: 1,
          flipY: false,
          generateMipmaps: false,
          minFilter: THREE.LinearFilter,
          colorSpace: THREE.NoColorSpace,
        });
      });
      const shaders = a.mats.map((mat) => {
        const s = {
          vertexShader: '#include <uv_vertex>',
          fragmentShader: '#include <lights_fragment_maps>',
          uniforms: {} as Record<string, { value: unknown }>,
        };
        mat.onBeforeCompile(s as never, a.ctx.renderer as never);
        expect(s.vertexShader).toContain('sgRc = sgBox + 0.5');
        expect(s.fragmentShader).toContain('textureLod');
        expect(s.fragmentShader).not.toMatch(/lmPlate|LMP_ROWS|lmpHit/);
        expect(s.fragmentShader.includes('uniform sampler2D lmB')).toBe(mode === 'a');
        return s;
      });
      // The two materials share one chart reader; only the daylight continuation define
      // (wall vs shaft) differs between their composed programs.
      const shared = (fs: string) => fs.replace(/^#define SG_DL_[A-Z]+ 1\n/, '');
      expect(shaders[0]!.fragmentShader).toMatch(/^#define SG_DL_WALL 1\n/);
      expect(shaders[1]!.fragmentShader).toMatch(/^#define SG_DL_SHAFT 1\n/);
      expect(shared(shaders[0]!.fragmentShader)).toBe(shared(shaders[1]!.fragmentShader));
      if (mode === 'a') {
        expect(shaders[0]!.uniforms.lmB).toBe(shaders[1]!.uniforms.lmB);
        applyWeights('st-george', { day: 0.75, dusk: 0.25, nightChandeliers: 0 });
        expect(shaders[0]!.uniforms.lmB!.value).toBe(a.uploads[1]);
        applyWeights('st-george', { day: 0, dusk: 0, nightChandeliers: 1 });
        for (const mat of a.mats) expect(mat.lightMap).toBe(a.uploads[2]);
        expect(shaders[0]!.uniforms.lmScale!.value).toBe(0);
      }
      expect(a.assets.fetchRoom).toHaveBeenCalledTimes(1);
      expect(a.bitmap).toHaveBeenCalledTimes(3);
      room.unmount(a.ctx);
      room.unmount(a.ctx);
      expect(a.assets.disposeParsed).toHaveBeenCalledTimes(1);
      expect(a.assets.disposeEnvironment).toHaveBeenCalledTimes(1);
      expect(a.scene.clearEnvironmentIfCurrent).toHaveBeenCalledTimes(1);
      expect(a.ledger.release).toHaveBeenCalledTimes(1);
      for (const f of [...a.closes, ...a.disposes]) expect(f).toHaveBeenCalledTimes(1);
      await a.enter();
      room.unmount(a.ctx);
      expect(a.ledger.release).toHaveBeenCalledTimes(2);
      expect(a.bitmap).toHaveBeenCalledTimes(6);
      for (const f of [...a.closes, ...a.disposes]) expect(f).toHaveBeenCalledTimes(1);
    },
  );
});
