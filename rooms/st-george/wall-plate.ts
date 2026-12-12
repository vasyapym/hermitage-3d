// rooms/st-george/wall-plate.ts — heads 131/133: the plate spec. The cutter's table (lm-plate.table.ts, generated,
// never hand-edited) gives the rows; this file loads the three states beside the payload (never rejecting), proves the
// slot's runtime uv1 against the rows at mount and hands blend-gl the spec. null = the wall keeps the stock light.
import * as THREE from 'three';
import type { WallPlate } from '../../src/assets/blend-gl';
import type {
  RoomAssetService,
  RoomId,
  RoomLedger,
  RoomManifest,
  StateId,
} from '../../src/world/registry';
import { LM_PLATE_TABLE } from './lm-plate.table';
export const WALL_SLOT = 'wall-marble';
const MAX_ROWS = 16; // the fragment pick's loop (design §6)
const TOL_PX = 1.01; // a face corner lies up to 1 px outside the snapped bounds (§2)
type PlateRow = Readonly<{
  class: string;
  slot: string;
  id: string;
  lo: readonly [number, number];
  hi: readonly [number, number];
  d: readonly [number, number];
}>;
type PlateFile = Readonly<{
  state: 'day' | 'dusk' | 'night' | StateId;
  path: string;
  bytes: number;
  sha256: string;
  rgbSha256?: string;
}>;
export type LmPlateTable = Readonly<{
  version: number;
  atlasRes: number;
  size: readonly [number, number];
  ring: number;
  container: 'webp' | 'png';
  rung: string | null;
  delta: number | null;
  rows: readonly PlateRow[];
  files: readonly PlateFile[];
}>;
/** The settled optional lane: three decoded bitmaps, or the one reason the wall keeps the stock light. */
export type PlateLane = Readonly<
  | { ok: true; bitmaps: ReadonlyMap<StateId, ImageBitmap>; files: readonly PlateFile[] }
  | { ok: false; reason: string }
>;
const stateOf = (s: PlateFile['state']): StateId => (s === 'night' ? 'nightChandeliers' : s);
export function closePlateLane(lane: PlateLane | null): void {
  if (lane?.ok) for (const b of lane.bitmaps.values()) b.close();
}
// Fetch + decode on the room's own signal. Never rejects; closes its own partials; the caller checks signal.aborted first.
export async function loadPlateLane(
  assets: RoomAssetService,
  manifest: RoomManifest,
  signal: AbortSignal,
): Promise<PlateLane> {
  const T = LM_PLATE_TABLE;
  const fail = (reason: string): PlateLane => ({ ok: false, reason });
  if (!manifest.files.some((r) => r.kind === 'plate')) return fail('no plate rows installed');
  if (assets.fetchPlateSet === undefined) return fail('asset service has no plate lane');
  if ((T.files.length as number) !== 3 || (T.rows.length as number) === 0)
    return fail('table names no rung');
  // head 135 C: three DISTINCT canonical states and paths with the expected mapping
  // (day→lm/plate-day, dusk→lm/plate-dusk, night→lm/plate-night), one extension.
  const EXPECTED = [
    { state: 'day', path: 'lm/plate-day' },
    { state: 'dusk', path: 'lm/plate-dusk' },
    { state: 'night', path: 'lm/plate-night' },
  ] as const;
  const ext = T.files[0]?.path.split('.').pop();
  for (const [i, want] of EXPECTED.entries()) {
    const f = T.files[i];
    // both canonical spellings of the third state (the table contract: files[].state uses
    // nightChandeliers, its URL/path uses night)
    const stateOk =
      f && (f.state === want.state || (want.state === 'night' && f.state === 'nightChandeliers'));
    if (!stateOk || !f.path.startsWith(`${want.path}.`) || !f.path.endsWith(`.${ext}`))
      return fail(`table files are not the three canonical states in order (${want.state})`);
  }
  if (new Set(T.files.map((f) => f.path)).size !== 3) return fail('duplicate plate paths');
  if (typeof createImageBitmap !== 'function') return fail('no createImageBitmap');
  const bitmaps = new Map<StateId, ImageBitmap>();
  try {
    const bytes = await assets.fetchPlateSet(manifest, signal);
    const bufs = T.files.map((f) => {
      // the table ↔ manifest ↔ bytes cross-check: any skew is a whole-set failure
      const row = manifest.files.find((r) => r.path === f.path);
      const buf = bytes.get(f.path);
      if (
        row?.kind !== 'plate' ||
        row.bytes !== f.bytes ||
        row.sha256 !== f.sha256 ||
        buf === undefined ||
        buf.byteLength !== f.bytes
      )
        throw new Error(`table/manifest skew at ${f.path}`);
      return [f, buf] as const;
    });
    const settled = await Promise.allSettled(
      bufs.map(async ([f, buf]) => {
        // every decode settles before any verdict
        const bmp = await createImageBitmap(new Blob([buf], { type: `image/${T.container}` }), {
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });
        bitmaps.set(stateOf(f.state), bmp);
        if (bmp.width !== T.size[0] || bmp.height !== T.size[1])
          throw new Error(
            `${f.path} decodes ${bmp.width}x${bmp.height}, table says ${T.size[0]}x${T.size[1]}`,
          );
      }),
    );
    for (const s of settled) if (s.status === 'rejected') throw s.reason;
    if (bitmaps.size !== 3) throw new Error('plate states incomplete');
    return { ok: true, bitmaps, files: T.files };
  } catch (e) {
    for (const b of bitmaps.values()) b.close(); // no partial survives
    return fail(signal.aborted ? 'aborted' : e instanceof Error ? e.message : String(e));
  }
}
type Uv1 = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
function slotGeometry(root: THREE.Object3D): THREE.BufferGeometry | null {
  const found: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (
      mesh.isMesh &&
      !Array.isArray(mesh.material) &&
      mesh.material.name === WALL_SLOT &&
      mesh.geometry.getAttribute('uv1')
    )
      found.push(mesh.geometry);
  });
  return found.length === 1 ? (found[0] ?? null) : null;
}
// The mount proof (§2) under one flip: every vertex in exactly one row (±1.01 px, bake px), every triangle within one row.
function serves(
  rows: readonly PlateRow[],
  S: number,
  flipV: boolean,
  geom: THREE.BufferGeometry,
): boolean {
  const uv = geom.getAttribute('uv1') as Uv1;
  const rowOf = new Int8Array(uv.count);
  for (let v = 0; v < uv.count; v += 1) {
    const x = uv.getX(v) * S,
      y = flipV ? S - uv.getY(v) * S : uv.getY(v) * S;
    let hit = -1;
    rows.forEach((r, k) => {
      if (
        x >= r.lo[0] - TOL_PX &&
        y >= r.lo[1] - TOL_PX &&
        x <= r.hi[0] + TOL_PX &&
        y <= r.hi[1] + TOL_PX
      )
        hit = hit < 0 ? k : 99;
    });
    if (hit < 0 || hit === 99) return false;
    rowOf[v] = hit;
  }
  const idx = geom.index,
    n = idx ? idx.count : uv.count,
    at = (k: number): number => (idx ? idx.getX(k) : k);
  for (let k = 0; k + 2 < n; k += 3) {
    const a = rowOf[at(k)];
    if (a !== rowOf[at(k + 1)] || a !== rowOf[at(k + 2)]) return false;
  }
  return true;
}
// Linear data, no colour conversion, no premultiply, unflipped (row r at v = (r + 0.5) / H), one level, clamp — the §3 sampler.
function plateTexture(bitmap: ImageBitmap): THREE.Texture {
  const t = new THREE.Texture(bitmap);
  t.flipY = false;
  t.premultiplyAlpha = false;
  t.colorSpace = THREE.NoColorSpace;
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 1;
  t.needsUpdate = true;
  return t;
}
// The spec, or null (stock light). The OWNERSHIP SEQUENCE (head 135 C): the lane owns all
// bitmaps until a complete spec returns; the textures stage in a local collection BEFORE
// each initTexture — a thrown upload disposes every staged texture (including the throwing
// one) and returns the failed optional verdict (the caller closes the lane once); the VRAM
// ledger registers only after ALL uploads succeed. Core, abort, ledger and shader-contract
// errors PROPAGATE (never swallowed as optional failures); on success only disposeWallPlate
// owns the bitmap closure.
export function wallPlateFor(
  root: THREE.Object3D,
  lane: Extract<PlateLane, { ok: true }>,
  renderer: THREE.WebGLRenderer,
  ledger: RoomLedger,
  scope: RoomId,
): WallPlate | null {
  const T = LM_PLATE_TABLE,
    rows = T.rows.filter((r) => r.slot === WALL_SLOT),
    S = T.atlasRes;
  if (rows.length === 0 || rows.length > MAX_ROWS) return null;
  // head 135 C: count EVERY mesh mentioning the slot before filtering — exactly one
  // supported single-material user; any unsupported user fails the whole proof BEFORE
  // patching (a mesh-contract error propagates, it is never a stock fallback).
  const users: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (list.some((m) => m && m.name === WALL_SLOT)) users.push(mesh);
    }
  });
  if (users.length !== 1)
    throw new Error(
      `wall-plate: ${users.length} meshes mention ${WALL_SLOT}, expected exactly one`,
    );
  const geom = slotGeometry(root);
  if (geom === null)
    throw new Error(
      `wall-plate: the ${WALL_SLOT} user is unsupported (multi-material, missing or empty uv1)`,
    );
  const uv = geom.getAttribute('uv1') as THREE.BufferAttribute | undefined;
  if (!uv || uv.count === 0)
    throw new Error(`wall-plate: the ${WALL_SLOT} user's uv1 stream is empty`);
  const flipV = [false, true].find((f) => serves(rows, S, f, geom)); // the V convention is whichever serves every vertex
  if (flipV === undefined)
    throw new Error(
      `wall-plate: no serving V convention for the ${WALL_SLOT} user (the proof failed before patching)`,
    );
  const textures = new Map<StateId, THREE.Texture>();
  const staged: THREE.Texture[] = [];
  try {
    for (const [state, bitmap] of lane.bitmaps) {
      const t = plateTexture(bitmap);
      staged.push(t);
      renderer.initTexture(t); // the GPU upload inside the hold (loaders' mountParsed precedent)
      textures.set(state, t);
    }
  } catch {
    for (const t of staged) t.dispose(); // the staged set, including the throwing one
    return null; // the failed optional verdict; the caller closes the lane once
  }
  // the VRAM ledger only after ALL uploads succeeded (one RGBA8 level, not the mip estimate)
  for (const [state] of textures)
    ledger.register(scope, 'texture', T.size[0] * T.size[1] * 4, `plate/${state}`);
  return {
    material: WALL_SLOT,
    rows: rows.length,
    cells: Float32Array.from(rows.flatMap((r) => [r.lo[0], r.lo[1], r.hi[0], r.hi[1]])),
    shifts: Float32Array.from(rows.flatMap((r) => [r.d[0], r.d[1]])),
    uvToPx: flipV ? new THREE.Vector4(0, S, S, -S) : new THREE.Vector4(0, 0, S, S),
    invSize: new THREE.Vector2(1 / T.size[0], 1 / T.size[1]),
    textures,
  };
}
export function disposeWallPlate(spec: WallPlate | null): void {
  if (spec === null) return;
  for (const t of spec.textures.values()) {
    t.dispose();
    (t.image as ImageBitmap).close();
  }
}
