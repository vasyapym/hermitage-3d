// rooms/st-george/room.ts
import * as THREE from 'three';
import { applyTechnique, disposeTechnique } from '../../src/assets/blend-gl';
import { requireChart, requirePayload, SG_IMAGES } from '../../src/assets/sg-required';
import { offerChartRetry } from '../../src/assets/sg-retry';
import type {
  LightmapIntensity,
  RoomLoadContext,
  RoomModule,
  RoomPayload,
  StateId,
} from '../../src/world/registry';
import { attachChart } from './chart-geometry';
import { bindClothAddress } from './cloth-address';
import { installClothOrnament } from './cloth-material';
import { contract } from './contract';
import { installDaylight } from './daylight';
import { installOpenings } from './openings';
import { SG_TAPE } from './sg-tape.generated';

const id = contract.id;
let current: Visit | null = null;

class Visit {
  readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  readonly undo: (() => void)[] = [];
  readonly bitmaps = new Map<StateId, ImageBitmap>();
  busy = true;
  mounted = false;
  ready?: { payload: RoomPayload; white: LightmapIntensity };
  readonly parent: AbortSignal;
  readonly abort = () => this.stop(this.parent.reason);

  constructor(ctx: RoomLoadContext, parent: AbortSignal) {
    this.parent = parent;
    this.undo.push(() => ctx.ledger.release(id));
    if (parent.aborted) this.controller.abort(parent.reason);
    else parent.addEventListener('abort', this.abort, { once: true });
  }

  stop(reason?: unknown) {
    this.controller.abort(reason);
    // Non-cancellable parser and bitmap promises must hand us their result before unwind.
    if (!this.busy) this.close();
  }

  close() {
    this.parent.removeEventListener('abort', this.abort);
    if (current === this) current = null;
    const errors: unknown[] = [];
    while (this.undo.length) {
      try {
        this.undo.pop()!();
      } catch (e) {
        errors.push(e);
      }
    }
    this.bitmaps.clear();
    delete this.ready;
    if (errors.length) throw new AggregateError(errors, 'st-george: release');
  }

  fail(error: unknown): never {
    const aborted = this.signal.aborted;
    let cause: unknown = aborted ? this.signal.reason : error;
    try {
      this.close();
    } catch (cleanup) {
      cause = new AggregateError([cause, cleanup], 'st-george: entry rollback');
    }
    if (!aborted) offerChartRetry();
    throw cause;
  }

  async decode(images: ReadonlyMap<string, ArrayBuffer>) {
    const settled = await Promise.allSettled(
      SG_IMAGES.map(async ([state, path]) => {
        this.signal.throwIfAborted();
        const bitmap = await createImageBitmap(
          new Blob([images.get(path)!], { type: 'image/webp' }),
          {
            colorSpaceConversion: 'none',
            premultiplyAlpha: 'none',
          },
        );
        this.undo.push(() => bitmap.close());
        if (bitmap.width !== 2048 || bitmap.height !== 2048)
          throw new Error(`${path}: ${bitmap.width}x${bitmap.height}, expected 2048x2048`);
        this.bitmaps.set(state, bitmap);
      }),
    );
    this.signal.throwIfAborted();
    for (const r of settled) if (r.status === 'rejected') throw r.reason;
  }

  upload(ctx: RoomLoadContext) {
    const renderer = ctx.renderer as THREE.WebGLRenderer;
    const textures = new Map<StateId, THREE.Texture>();
    for (const [state] of SG_IMAGES) {
      this.signal.throwIfAborted();
      const t = new THREE.Texture(this.bitmaps.get(state)!);
      this.undo.push(() => t.dispose());
      t.channel = 1;
      t.flipY = t.premultiplyAlpha = t.generateMipmaps = false;
      t.format = THREE.RGBAFormat;
      t.type = THREE.UnsignedByteType;
      t.colorSpace = THREE.NoColorSpace;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 1;
      t.needsUpdate = true;
      renderer.initTexture(t);
      textures.set(state, t);
    }
    this.signal.throwIfAborted();
    for (const [state] of SG_IMAGES)
      ctx.ledger.register(id, 'texture', 2048 * 2048 * 4, `chart/${state}`);
    return textures;
  }
}

export const room: RoomModule = {
  contract,
  async load(ctx, manifest, signal) {
    if (current?.busy || current?.mounted) throw new Error('st-george: overlapping visit');
    current?.stop();
    const v = new Visit(ctx, signal);
    current = v;
    try {
      v.signal.throwIfAborted();
      const white = await requireChart(manifest);
      v.signal.throwIfAborted();
      const payload = await ctx.assets.fetchRoom(manifest, v.signal);
      v.signal.throwIfAborted();
      const images = await requirePayload(manifest, payload);
      v.signal.throwIfAborted();
      for (const row of manifest.files) ctx.ledger.register(id, row.kind, row.bytes, row.path);
      await v.decode(images);
      v.signal.throwIfAborted();
      v.ready = { payload, white };
      v.busy = false;
    } catch (error) {
      v.fail(error);
    }
  },
  async mount(ctx) {
    const v = current;
    if (!v?.ready || v.busy) throw new Error('st-george: mount before settled load');
    if (v.mounted) return;
    v.busy = true;
    const { payload, white } = v.ready;
    try {
      v.signal.throwIfAborted();
      const root = (await ctx.assets.mountParsed(id, payload)) as THREE.Object3D;
      v.undo.push(() => ctx.assets.disposeParsed(root));
      v.signal.throwIfAborted();
      await attachChart(root, SG_TAPE, ctx.ledger);
      bindClothAddress(root, ctx.ledger);
      const textures = v.upload(ctx);
      v.signal.throwIfAborted();
      applyTechnique(ctx.lmMode, id, root, textures, white, ctx.renderer, ctx.ledger);
      v.undo.push(() => disposeTechnique(id));
      installClothOrnament(root);
      installOpenings(root);
      installDaylight(root);
      v.signal.throwIfAborted();
      const env = await ctx.assets.mountEnvironment(id, payload);
      v.undo.push(() => ctx.assets.disposeEnvironment(id));
      v.signal.throwIfAborted();
      // WebGL can reject allocation without throwing from initTexture.
      const gl = (ctx.renderer as THREE.WebGLRenderer).getContext();
      const status = gl.getError();
      if (gl.isContextLost() || status !== gl.NO_ERROR)
        throw new Error(`st-george: WebGL not ready for entry (${status})`);
      v.undo.push(() => ctx.scene.remove(root));
      ctx.scene.add(root);
      v.signal.throwIfAborted();
      v.undo.push(() => {
        ctx.scene.clearEnvironmentIfCurrent(env);
      });
      ctx.scene.setEnvironment(env);
      v.signal.throwIfAborted();
      v.parent.removeEventListener('abort', v.abort);
      v.mounted = true;
      v.busy = false;
    } catch (error) {
      v.fail(error);
    }
  },
  unmount() {
    current?.stop();
  },
};
