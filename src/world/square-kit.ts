/**
 * DEC-045, batch M1 — design §§3–4: square-kit manifest, material-name, allowance,
 * geometry and backdrop laws. Pure world metres: +X east, +Y up, +Z south.
 * The resident mounts the kit at identity; content never supplies runtime transforms.
 * The square-next round: the HQ's window quads join the palace's ONE night law — the
 * bind keys widen by the three pane slots (dark/dim/bright-pane, mirroring
 * night-facade's PANE_LEVELS) and the generated lit-map law (hqPaneLevelTable) feeds
 * the bpy content; Python holds data, never a law (the vitest twin pin enforces it).
 * sq-arch-day B5: KIT_PORTAL_BOX becomes explicit (±2.75 × 10.0) — it clears the
 * middle arch's concentric family out to the kit ring's outer edge.
 */

import { type LinearRgb, levelOf, type PaneLevel } from './night-facade';
import type { Bounds, RoomBudget, RoomManifest, Vec3 } from './registry';

export type KitAllow = Readonly<{
  meshes: number;
  tris: number;
  payloadB: number;
  texVramB: number;
}>;

export const SQUARE_KIT_URL = '/assets/square/manifest.json';
export const SQUARE_KIT_GLB = 'kit.glb';
export const KIT_NODE_PREFIX = 'el:';

export const SQUARE_KIT_ALLOW = {
  meshes: 6,
  tris: 18_000,
  payloadB: 1_500_000,
  texVramB: 8_388_608,
} satisfies KitAllow;

export const KIT_TEXTURES_ALLOWED = 0;
/** Whole-frame caps include shadow passes; these are not disposal-ledger rows. */
export const SQUARE_DRAW_CAP = 56;
export const SQUARE_TRI_CAP = 75_000;

export const SQUARE_KIT_BUDGET = {
  trianglesMax: 18_000,
  drawsMax: 6,
  textureBytesMax: 1,
  payloadBytesMax: 1_500_000,
} satisfies RoomBudget;

/**
 * The material-name bind table: every slot must resolve to the matching shared material.
 * No fallback to an imported material is legal; one unknown slot rejects the whole kit.
 * The three pane keys mirror PANE_LEVELS in order (night-facade): the HQ's window quads
 * join the palace's ONE night law through the same three stock materials. 'hq-massing' is
 * the HQ's own tone slot (the owner's ruling, the square-next-2 round); 'massing' stays
 * admitted for future shared-massing nodes (the west-flank class).
 */
export const KIT_BIND_KEYS = [
  'massing',
  'hq-massing',
  'dressing',
  'dark-pane',
  'dim-pane',
  'bright-pane',
] as const;
export type BindKey = (typeof KIT_BIND_KEYS)[number];

export const KIT_RAIL_CLEARANCE_M = 3;
/** The committed S0→S1 XZ segment; the excluded eye band is y = 0…3. */
export const KIT_RAIL_SEGMENT = {
  start: [-24, 0, 230],
  end: [0, 0, 124],
} satisfies Readonly<{ start: Vec3; end: Vec3 }>;

/**
 * sq-arch-day B5 (the Q10 pick): the portal exclusion is now EXPLICIT — it clears the middle
 * arch's concentric family (THROAT_VOID: halfWidth = radius 2.45, crown 9.70) out to the kit
 * ring's outer edge: xHalf 2.75 = the ring's outer r (the void→ring-outer margin 0.30), yTop
 * 10.0 above the crown. The old derivation from THROAT_VOID is retired with the arch.
 */
export const KIT_PORTAL_BOX = {
  xHalf: 2.75,
  yTop: 10.0,
  zSouth: 93.5,
} satisfies Readonly<{ xHalf: number; yTop: number; zSouth: number }>;

/**
 * With no north face specified, the portal exclusion extends north from the mouth.
 * This conservatively protects the entire passage, not an invented finite-depth box.
 */
export const KIT_WORLD_LAW =
  'World metres: +X east, +Y up, +Z south; mount at identity under palace.';

export const KIT_MOUNT_ATTR = 'data-square-kit';
export const KIT_MOUNT_STATES = ['loading', 'ready', 'failed'] as const;
export type KitMountState = (typeof KIT_MOUNT_STATES)[number];

export const HQ_FACE_X = 110;
export const HQ_DEPTH_M = 24;
/** North is 8 m south of the facade face z = 92 (the corrected declared license). */
export const HQ_Z = { north: 100, south: 240 } satisfies Readonly<{
  north: number;
  south: number;
}>;
export const HQ_CORNICE_M = 20.5;
export const HQ_FLOORS = 4;
export const HQ_RUSTICATED_FLOORS = 2;
export const HQ_STRING_COURSE_Y = 9;
export const HQ_PORTICO = {
  columns: 12,
  pitchM: 4.2,
  radiusM: 0.7,
  threeQuarter: true,
  baseY: 9,
  heightM: 10.2,
  centreZ: 170,
} satisfies Readonly<{
  columns: number;
  pitchM: number;
  radiusM: number;
  threeQuarter: boolean;
  baseY: number;
  heightM: number;
  centreZ: number;
}>;
export const HQ_BAYS = 31;
export const HQ_WINDOW_ROWS_Y = [
  [1.5, 4],
  [5, 8],
  [10.5, 14],
  [15, 17.5],
] as const;
export const HQ_NODE_TRI_CAP = 1_500;

/** The HQ pane re-slot: 31 bays × 4 declared rows = 124 window quads (the census's 248 pane tris / 2). */
export const HQ_PANE_ROWS = HQ_WINDOW_ROWS_Y.length;
export const HQ_PANE_COUNT = HQ_BAYS * HQ_PANE_ROWS;
/**
 * The pane hash keys: the SAME FNV hash and the SAME LEVEL_SPLIT as the palace's
 * placement ids (night-facade's levelOf) — one law, one place. The `el:hq-east/pane/`
 * prefix keeps the namespace disjoint from the palace's placement ids. Bay 0–30 runs
 * north→south, row 0–3 bottom→top (the bpy loop's own nesting order).
 */
export function hqPaneKey(bay: number, row: number): string {
  return `el:hq-east/pane/b${bay}/r${row}`;
}
/** One char per window in the generated bpy table — 'd' dark · 'i' dim · 'b' bright. */
export const HQ_PANE_LEVEL_CODES = {
  dark: 'd',
  dim: 'i',
  bright: 'b',
} as const satisfies Readonly<Record<PaneLevel, string>>;
/** The 124-char lit map, index bay * HQ_PANE_ROWS + row. GENERATED by this law; the bpy
 * script carries a pasted copy pinned bit-exact by the law's vitest gate (the law-twin
 * pin) — the real HQ's night occupancy is unsourced, this declared split stands in. */
export function hqPaneLevelTable(): string {
  let table = '';
  for (let bay = 0; bay < HQ_BAYS; bay += 1) {
    for (let row = 0; row < HQ_PANE_ROWS; row += 1) {
      table += HQ_PANE_LEVEL_CODES[levelOf(hqPaneKey(bay, row))];
    }
  }
  return table;
}
/** The bpy material_index per pane level: the placeholders' slot order after 'dressing'. */
export const HQ_PANE_SLOT = {
  dark: 2,
  dim: 3,
  bright: 4,
} as const satisfies Readonly<Record<PaneLevel, number>>;

/** The HQ's declared tone (the owner's ruling, the square-next-2 round; the eye's chain
 * 2026-11-22: 0xc4a86e read orange at night → 0xc6ba64 too prominent day+night, «a toy
 * building» → 0xa3985d read BROWN at darker times — the luminance drop crushed the chroma —
 * → 0xc0b36d: the original's luminance restored, the saturation held −15% (the toy pop was
 * the saturation, not the brightness) → 0xc0bc6d: +5% yellow (the G raised) — the night hue
 * off the gold/brown axis per the owner's steer): a muted yellow ochre of the GS/HQ family —
 * unsourced in-repo, an artistic-license row; slot 0 of el:hq-east (and of the
 * el:gs-junction rider) binds to it through the 'hq-massing' bind key. */
export const HQ_TONE_HEX = 0xc0bc6d;

/** The HQ's flat-surround law (наличник, the square-next-2 round): ONE white dressing quad per
 * window, the pane 2 cm further proud of it — the relief-windows posture becomes the
 * flat-surround illusion (the true recess stays rejected: it does not fit HQ_NODE_TRI_CAP). */
export const HQ_SURROUND = { sideM: 0.3, headM: 0.3, sillM: 0.3 } as const satisfies Readonly<{
  sideM: number;
  headM: number;
  sillM: number;
}>;
/** The window opening's width (the py's WINDOW_W twin — pinned equal by the law gate). */
export const HQ_WINDOW_WIDTH_M = 2.2;
/** The surround's footprint width: the opening + a band each side (1.716 m of wall remains
 * between neighbouring surrounds on the ≈ 4.516 m pitch). */
export const HQ_SURROUND_WIDTH_M = HQ_WINDOW_WIDTH_M + 2 * HQ_SURROUND.sideM;
/** The pane/surround stand-offs from the face: the pane sits 4 cm proud, the surround 2 cm —
 * the proven 2 cm separation class, now between the pane and its own surround. */
export const HQ_PANE_PROUD_M = 0.06;
export const HQ_SURROUND_PROUD_M = 0.02;
/** The derived surround opening rows: HQ_WINDOW_ROWS_Y widened by headM/sillM. A test derives
 * these and asserts the clearances: above the plinth top 0.6, clear of the тяга 8.85–9.15. */
export function hqSurroundRows(): ReadonlyArray<readonly [number, number]> {
  return HQ_WINDOW_ROWS_Y.map(([z0, z1]) => [z0 - HQ_SURROUND.sillM, z1 + HQ_SURROUND.headM]);
}
/** The surround census: one quad (2 tris) per window; the node's record pin 944 + 248 = 1,192. */
export const HQ_SURROUND_TRIS = 2 * HQ_PANE_COUNT;
export const HQ_NODE_TRIS = 1_496;

/** The HQ cornice's snow lip (the square-next-2 round): the uppermost-cornice-only precedent of
 * the palace lip — ONE box strip on the cornice top, wSnow-gated by the cap's own group and
 * morph (merged into the cap's geometry: the base collapsed inside the cornice solid, the
 * target the full strip). x = the cornice band (109.7…110.15, the py's PROUD pair) widened
 * 0.15 both sides; y = the cornice top + 0.2; z = the wall's full span. */
export const HQ_SNOW_LIP = {
  min: [109.55, 20.5, 100],
  max: [110.3, 20.7, 240],
} as const satisfies Bounds;

/** The cornice band the lip's collapsed base seats into (the py's own cornice-course pair:
 * x 109.7…110.15, y ≤ the cornice top). The cap's morph base clamps strictly inside it. */
export const HQ_SNOW_LIP_BAND = {
  xMin: HQ_FACE_X - 0.3,
  xMax: HQ_FACE_X + 0.15,
} as const satisfies Readonly<{ xMin: number; xMax: number }>;

/** The el:gs-junction rider (the square-next-2 round): the General Staff junction's massing at
 * the HQ wall's south end — the sourced relation «HQ = the GS height» reads the HQ's own
 * cornice law; 'hq-massing' slot only. z 300 = where the S0b max-right edge ray met x 110 at
 * the quarter-point placement (≈ 296); the 2026-11-28 S0b slide eases that ray north, so the
 * extent still closes past the frame edge (golden-neutral by the record's arithmetic). Its
 * plinth/cornice courses mirror the HQ wall's vocabulary (the PROUD pair). */
export const GS_JUNCTION = {
  xWest: HQ_FACE_X,
  xEast: HQ_FACE_X + HQ_DEPTH_M,
  zNorth: HQ_Z.south,
  zSouth: 300,
  corniceM: HQ_CORNICE_M,
  plinthTopM: 0.6,
} as const satisfies Readonly<{
  xWest: number;
  xEast: number;
  zNorth: number;
  zSouth: number;
  corniceM: number;
  plinthTopM: number;
}>;

/** sq-hq-look §§2.2–2.5 and riders 1–2: roof, shade, reveal, depth and final census. */

export const HQ_ROOF = {
  eaveY: 20.7,
  eaveX: [HQ_FACE_X + 0.3, HQ_FACE_X + HQ_DEPTH_M - 0.3],
  ridgeX: HQ_FACE_X + HQ_DEPTH_M / 2,
  ridgeY: 24.4,
  hipRunM: 11.7,
  zEave: [HQ_Z.north, GS_JUNCTION.zSouth],
} as const satisfies Readonly<{
  eaveY: number;
  eaveX: readonly [number, number];
  ridgeX: number;
  ridgeY: number;
  hipRunM: number;
  zEave: readonly [number, number];
}>;
export const HQ_ROOF_TONE: LinearRgb = [0.055, 0.065, 0.062];
export const HQ_SHADE = { base: 0.82, recess: 0.55 } as const satisfies Readonly<{
  base: number;
  recess: number;
}>;
export const HQ_SHADE_BANDS_Y = {
  base: [0, 8.6],
  stringShadow: [8.6, 8.85],
  upper: [8.85, 18.8],
  soffit: [18.8, 20.5],
} as const satisfies Readonly<
  Record<'base' | 'stringShadow' | 'upper' | 'soffit', readonly [number, number]>
>;
const LOGGIA_HALF_M = 5.5 * HQ_PORTICO.pitchM + HQ_PORTICO.radiusM;
export const HQ_LOGGIA_Z = [
  HQ_PORTICO.centreZ - LOGGIA_HALF_M,
  HQ_PORTICO.centreZ + LOGGIA_HALF_M,
] as const satisfies readonly [number, number];
export const HQ_REVEAL = { headM: 0.25, sideM: 0.18 } as const satisfies Readonly<{
  headM: number;
  sideM: number;
}>;
export const HQ_REVEAL_TONE: LinearRgb = [0.04, 0.036, 0.03];
export const HQ_REVEAL_PROUD_M = 0.04;
export const HQ_REVEAL_TRIS = 2 * HQ_PANE_COUNT;
export const HQ_ROOF_TRIS = 6;
export const HQ_BODY_GRID_TRIS = 22;
export const GS_JUNCTION_TRIS = 54;
/** R4 (the review-fixed centres): the doors share the frontmost pane depth and the existing
 * bright-pane slot. The centres are the PIER midpoints between bays 14/15 and 15/16 — the bay
 * centres (165.484 / 170 / 174.516) own the ground-row panes, coplanar at the same depth (the
 * review finding 1); 1.6 m clears the neighbouring 2.8 m surrounds by 0.058 each side. */
export const HQ_ENTRANCE = {
  centresZ: [167.7419, 172.2581],
  widthM: 1.6,
  y: [0.6, 4.0],
  slot: 4,
} as const satisfies Readonly<{
  centresZ: readonly [number, number];
  widthM: number;
  y: readonly [number, number];
  slot: number;
}>;
export const HQ_ENTRANCE_TRIS = 4;
/** R4 (the review fix): the parapet stops at the coping's underside y 21.8 — no coplanar
 * top with the white coping (21.8…22.0). Roof interpenetration is accepted; no roof split. */
export const HQ_ATTIC = {
  min: [109.85, 20.5, 146.2],
  max: [110.15, 21.8, 193.8],
} as const satisfies Bounds;
export const HQ_ATTIC_COPING = {
  min: [109.8, 21.8, 146.2],
  max: [110.2, 22.0, 193.8],
} as const satisfies Bounds;
export const HQ_ATTIC_TRIS = 24;

export type SquareKitNode = Readonly<{
  name: string;
  tris: number;
  aabb: Bounds;
  materials: readonly BindKey[];
}>;

export type SquareManifest = RoomManifest &
  Readonly<{
    nodes: readonly SquareKitNode[];
    glbSha256: string;
  }>;

const SHA_PATTERN = /^[0-9a-f]{64}$/;
const NODE_PATTERN = /^el:[a-z0-9-]+$/;
const RAY_EPSILON = 1e-9;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCount(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isSafeInteger(value) && value >= 0;
}

function isVec3(value: unknown): value is Vec3 {
  return isArray(value) && value.length === 3 && value.every(isFiniteNumber);
}

function isBounds(value: unknown): value is Bounds {
  if (!isRecord(value) || !isVec3(value.min) || !isVec3(value.max)) return false;
  return (
    value.min[0] <= value.max[0] && value.min[1] <= value.max[1] && value.min[2] <= value.max[2]
  );
}

export function isKitNodeName(value: unknown): value is string {
  return typeof value === 'string' && NODE_PATTERN.test(value);
}

export function isKitBindKey(value: unknown): value is BindKey {
  return KIT_BIND_KEYS.some((key) => key === value);
}

function pointRectangleDistanceSq(x: number, z: number, box: Bounds): number {
  const dx = Math.max(box.min[0] - x, 0, x - box.max[0]);
  const dz = Math.max(box.min[2] - z, 0, z - box.max[2]);
  return dx * dx + dz * dz;
}

function pointSegmentDistanceSq(x: number, z: number): number {
  const a = KIT_RAIL_SEGMENT.start;
  const b = KIT_RAIL_SEGMENT.end;
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)));
  const ex = x - (a[0] + t * dx);
  const ez = z - (a[2] + t * dz);
  return ex * ex + ez * ez;
}

function segmentCrossesRectangle(box: Bounds): boolean {
  const a = KIT_RAIL_SEGMENT.start;
  const b = KIT_RAIL_SEGMENT.end;
  let enter = 0;
  let leave = 1;
  for (const axis of [0, 2] as const) {
    const delta = b[axis] - a[axis];
    if (delta === 0) {
      if (a[axis] < box.min[axis] || a[axis] > box.max[axis]) return false;
    } else {
      const near = (box.min[axis] - a[axis]) / delta;
      const far = (box.max[axis] - a[axis]) / delta;
      enter = Math.max(enter, Math.min(near, far));
      leave = Math.min(leave, Math.max(near, far));
      if (enter > leave) return false;
    }
  }
  return true;
}

/** Exact XZ segment-to-AABB clearance, not centre-point or sampled-rail clearance. */
export function squareKitClearsRail(box: Bounds): boolean {
  if (!isBounds(box)) return false;
  if (box.max[1] < 0 || box.min[1] > 3) return true;
  if (segmentCrossesRectangle(box)) return false;

  const a = KIT_RAIL_SEGMENT.start;
  const b = KIT_RAIL_SEGMENT.end;
  let distanceSq = Math.min(
    pointRectangleDistanceSq(a[0], a[2], box),
    pointRectangleDistanceSq(b[0], b[2], box),
  );
  for (const x of [box.min[0], box.max[0]]) {
    for (const z of [box.min[2], box.max[2]]) {
      distanceSq = Math.min(distanceSq, pointSegmentDistanceSq(x, z));
    }
  }
  return distanceSq >= KIT_RAIL_CLEARANCE_M * KIT_RAIL_CLEARANCE_M;
}

/** Touching the protected portal boundary counts as intersection. */
export function squareKitClearsPortal(box: Bounds): boolean {
  if (!isBounds(box)) return false;
  return (
    box.max[0] < -KIT_PORTAL_BOX.xHalf ||
    box.min[0] > KIT_PORTAL_BOX.xHalf ||
    box.max[1] < 0 ||
    box.min[1] > KIT_PORTAL_BOX.yTop ||
    box.min[2] > KIT_PORTAL_BOX.zSouth
  );
}

/**
 * Forward XZ ray through subject. Parallel/degenerate rays and planes behind the eye
 * have no hit. The returned z is not clamped to the wall span.
 */
export function squareKitBackdropHitZ(stop: Vec3, subject: Vec3, faceX: number): number | null {
  if (!isVec3(stop) || !isVec3(subject) || !Number.isFinite(faceX)) return null;
  const dx = subject[0] - stop[0];
  if (Math.abs(dx) <= RAY_EPSILON) return null;
  const t = (faceX - stop[0]) / dx;
  if (!Number.isFinite(t) || t < 0) return null;
  const z = stop[2] + t * (subject[2] - stop[2]);
  return Number.isFinite(z) ? z : null;
}

/**
 * The kit is geometry-only: it mounts with the square's shared materials and carries
 * no baked lightmap states, so the manifest's lightmaps row is exactly the null record.
 */
function isSquareLightmaps(value: unknown): value is RoomManifest['lightmaps'] {
  if (!isRecord(value) || !isArray(value.states)) return false;
  return value.states.length === 0 && value.res === null && value.intensity === null;
}

function isBudget(value: unknown): value is RoomBudget {
  if (!isRecord(value)) return false;
  return (
    value.trianglesMax === SQUARE_KIT_BUDGET.trianglesMax &&
    value.drawsMax === SQUARE_KIT_BUDGET.drawsMax &&
    value.textureBytesMax === SQUARE_KIT_BUDGET.textureBytesMax &&
    value.payloadBytesMax === SQUARE_KIT_BUDGET.payloadBytesMax
  );
}

function isNode(value: unknown): value is SquareKitNode {
  return (
    isRecord(value) &&
    isKitNodeName(value.name) &&
    isCount(value.tris) &&
    value.tris <= HQ_NODE_TRI_CAP &&
    isBounds(value.aabb) &&
    squareKitClearsRail(value.aabb) &&
    squareKitClearsPortal(value.aabb) &&
    isArray(value.materials) &&
    value.materials.length > 0 &&
    value.materials.every(isKitBindKey)
  );
}

/**
 * Runtime shape/allowance gate. Hash syntax and manifest-row equality are checked here;
 * actual GLB digest, primitive census, COLOR_0 and world-frame identity require the chain.
 * Geometry-only means exactly one relative GLB row and no texture files.
 */
export function validateSquareManifest(json: unknown): json is SquareManifest {
  if (!isRecord(json) || json.id !== 'square') return false;
  if (!isSquareLightmaps(json.lightmaps) || !isBudget(json.budget)) return false;
  if (!isRecord(json.toolchain)) return false;
  if (!Object.values(json.toolchain).every((value) => typeof value === 'string')) return false;
  if (typeof json.glbSha256 !== 'string' || !SHA_PATTERN.test(json.glbSha256)) return false;
  if (!isArray(json.files) || json.files.length !== 1) return false;
  const file = json.files[0];
  if (
    !isRecord(file) ||
    file.path !== SQUARE_KIT_GLB ||
    file.kind !== 'glb' ||
    !isCount(file.bytes) ||
    file.bytes === 0 ||
    file.bytes > SQUARE_KIT_ALLOW.payloadB ||
    file.sha256 !== json.glbSha256
  ) {
    return false;
  }
  if (!isArray(json.nodes) || json.nodes.length > SQUARE_KIT_ALLOW.meshes) return false;

  const names = new Set<string>();
  let tris = 0;
  let draws = 0;
  for (const node of json.nodes) {
    if (!isNode(node) || names.has(node.name)) return false;
    names.add(node.name);
    tris += node.tris;
    draws += node.materials.length;
  }
  return tris <= SQUARE_KIT_ALLOW.tris && draws <= SQUARE_KIT_BUDGET.drawsMax;
}

/**
 * Corrected S0 golden prediction: gaze 5.96° + half-FOV 42.78° gives a right-edge
 * hit at x = 110, z ≈ 112.4; the facade-line hit is x ≈ 133.3.
 * The wall sliver z = 100…112.4 occupies ≈ 0.57% of frame pixels, below the 1%
 * diff budget plus AA allowance: predict no flips, not invisibility.
 * The targeted t = 0.1 battery decides; a trip requires a DEC-named re-baseline.
 */
