// rooms/st-george/room.ts
/**
 * St George's Hall room module — the record's FILES line: jordan's module with the contract
 * swapped (design-staircase.md §8.1). load: fetchRoom → ledger.register glb + ktx2 rows →
 * manifest intensity; mount: mountParsed → mountEnvironment → setEnvironment → applyTechnique →
 * scene.add; unmount: disposeTechnique → releaseOwnedEnvironment → remove → disposeParsed →
 * ledger.release. The glb's placeholder materials ship committed; the lightmap blend (§4.1
 * technique A) patches them at mount under the manifest's per-state intensity record (the r17c
 * scalar law). Module-level state is safe: the coordinator serializes transits, so a room is
 * never mounted twice. The ledger (§8.3 layer 1) registers payload bytes in load and releases
 * the whole scope in unmount.
 */

import type { Object3D, WebGLRenderer } from 'three';
import {
  applyTechnique,
  disposeTechnique,
  setWallPlate,
  type WallPlate,
} from '../../src/assets/blend-gl';
import { releaseOwnedEnvironment } from '../../src/assets/environment-slot';
import { LIGHT_STATES } from '../../src/content/lightmap-look';
import { stateOfPath } from '../../src/world/blend';
import type {
  LightmapIntensity,
  RoomLoadContext,
  RoomManifest,
  RoomModule,
  RoomObject,
  RoomPayload,
  RoomTexture,
  StateId,
} from '../../src/world/registry';
import { contract } from './contract';
import {
  closePlateLane,
  disposeWallPlate,
  loadPlateLane,
  type PlateLane,
  wallPlateFor,
} from './wall-plate';

let payload: RoomPayload | null = null;
let whitePoint: LightmapIntensity | null = null;
let object: RoomObject | null = null;
/** R24-ux: the environment handle THIS mount created (per-load; the slot may be replaced). */
let envHandle: RoomTexture | null = null;
let plateLane: PlateLane | null = null; // settled in load, consumed by the mount
let plateMount: WallPlate | null = null; // the uploaded plate this mount owns

export const room: RoomModule = {
  contract,
  async load(ctx, manifest, signal) {
    closePlateLane(plateLane);
    plateLane = null; // a lane no mount consumed (a re-load after a cancel)
    // Head 133: the core payload and the optional plate lane run concurrently on the SAME
    // signal and both settle here, before mount. Abort cancels the room (never a fallback);
    // a core error propagates; the lane never rejects.
    const core = ctx.assets.fetchRoom(manifest, signal).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    const [settled, lane] = await Promise.all([core, loadPlateLane(ctx.assets, manifest, signal)]);
    if (signal.aborted) {
      closePlateLane(lane);
      throw signal.reason;
    }
    if (!settled.ok) {
      closePlateLane(lane);
      throw settled.e;
    }
    payload = settled.v;
    plateLane = lane;
    const glbRow = manifest.files.find((row) => row.kind === 'glb');
    if (glbRow === undefined) throw new Error(`${contract.id}: manifest has no glb row`);
    ctx.ledger.register(contract.id, 'glb', payload.glb.byteLength, glbRow.path);
    for (const [path, bytes] of payload.ktx2) {
      ctx.ledger.register(contract.id, 'ktx2', bytes.byteLength, path);
    }
    if (lane.ok)
      for (const f of lane.files) ctx.ledger.register(contract.id, 'plate', f.bytes, f.path);
    whitePoint = manifestIntensity(manifest);
  },
  async mount(ctx) {
    if (payload === null || whitePoint === null) {
      throw new Error(`${contract.id}: mount before load`);
    }
    if (object !== null) return; // idempotent
    object = await ctx.assets.mountParsed(contract.id, payload);
    const env = await ctx.assets.mountEnvironment(contract.id, payload);
    ctx.scene.setEnvironment(env); // §5/ADR-0013: the probe is mounted once, inside the hold
    envHandle = env; // R24-ux: the identity this mount owns (environment-slot.ts)
    const textures = await stateTextures(ctx);
    // Head 133: the plate mounts whole or not at all — the lane's verdict, then the mount proof
    // on the runtime uv1; any miss takes the unchanged stock program for the whole slot with
    // the ONE warning. Nothing swaps after mount.
    const lane = plateLane;
    plateLane = null;
    let reason = `lmMode ${ctx.lmMode}`;
    if (ctx.lmMode === 'a') {
      if (lane === null || !lane.ok) reason = lane?.reason ?? 'no plate lane';
      else {
        plateMount = wallPlateFor(
          object as unknown as Object3D,
          lane,
          ctx.renderer as unknown as WebGLRenderer,
          ctx.ledger,
          contract.id,
        );
        reason = 'mount proof failed';
      }
    }
    if (plateMount === null) {
      closePlateLane(lane);
      console.warn(`st-george: wall plate not mounted (${reason}); the wall keeps the stock light`);
    }
    setWallPlate(plateMount);
    try {
      applyTechnique(
        ctx.lmMode,
        contract.id,
        object,
        textures,
        whitePoint,
        ctx.renderer,
        ctx.ledger,
      );
    } catch (e) {
      disposeWallPlate(plateMount);
      plateMount = null;
      throw e;
    } finally {
      setWallPlate(null); // the spec never leaks into another room
    }
    ctx.scene.add(object);
  },
  unmount(ctx) {
    // head 135 C: the pending-lane cleanup BEFORE the object-null return — a loaded-but-
    // unmounted scope releases exactly once through this owning cancellation path
    closePlateLane(plateLane);
    plateLane = null;
    if (object === null) {
      ctx.ledger.release(contract.id);
      return;
    }
    disposeTechnique(contract.id);
    disposeWallPlate(plateMount);
    plateMount = null;
    closePlateLane(plateLane);
    plateLane = null; // ours alone: no material references the plate, disposeParsed never meets it; the ledger rows go with the scope release below
    // R24-ux: clear the slot ONLY if it still holds this mount's handle (interior
    // lifetimes overlap during a transit — the destination published already); the
    // resource is disposed regardless, exactly this mount's own (never early-return).
    releaseOwnedEnvironment(ctx.scene, envHandle, () => ctx.assets.disposeEnvironment(contract.id));
    envHandle = null;
    ctx.scene.remove(object);
    ctx.assets.disposeParsed(object);
    ctx.ledger.release(contract.id);
    object = null;
  },
};

const manifestIntensity = (manifest: RoomManifest): LightmapIntensity => {
  const record = manifest.lightmaps.intensity;
  if (record === null) {
    throw new Error(`${contract.id}: manifest has no lightmap intensity record`);
  }
  for (const state of LIGHT_STATES) {
    const value = record[state];
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`${contract.id}: lightmap intensity[${state}] must be finite and > 0`);
    }
  }
  return record;
};

const stateTextures = async (ctx: RoomLoadContext): Promise<ReadonlyMap<StateId, unknown>> => {
  if (payload === null) throw new Error(`${contract.id}: no payload`);
  const decoded = await ctx.assets.decodeRoomTextures(contract.id, payload);
  const out = new Map<StateId, unknown>();
  for (const [path, texture] of decoded) {
    const state = stateOfPath(path);
    if (state !== null) out.set(state, texture);
  }
  if (out.size !== 3) {
    throw new Error(`${contract.id}: expected three baked states, got ${out.size}`);
  }
  return out;
};
