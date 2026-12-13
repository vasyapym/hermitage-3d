/*
 * DECISION-1: SHAPE, FRAME, P7 and step 1; brief: SOURCED CONSTANTS,
 * SEEN-FROM-RAIL, LAW.JSON and determinism fence.
 *
 * Surface patches are explicit, ordered polygons. Their tessellation is data:
 * a quad's u/v counts prescribe a regular bilinear grid, not another room law.
 * Polygon caps use a first-vertex fan. No instancing is assumed in the census.
 *
 * Visibility uses the swept rail eyes of the optical envelope (head
 * picture-envelope's tools/st-george/optical-envelope.mjs; head swept-witness
 * feeds it into this certificate). The witness is an actual swept eye, never an
 * invented camera. A face is visible from an eye when the eye's PICTURE — the
 * envelope's angular rectangle over the reachable looks and the supported
 * viewport range, widened by the between-sample bearing margin — intersects the
 * face's polygon; the intersection is decided EXACTLY per edge by quadratic
 * t-intervals, and the whole-slice case (a large face that contains the entire
 * visible slice while no edge point bears inside it) is decided by the four
 * rectangle-corner rays against the polygon. This is a deterministic
 * visibility certificate, not an occlusion test.
 *
 * All small geometry ratios below are DESIGN choices, not historical claims.
 * Failure flags distinguish plan checks from checks awaiting actual bakes.
 */

import {
  CAMERA_HALF_VFOV_DEG,
  envelopeEyes,
  eyeEnvelopeDeg,
  SUPPORTED_VIEWPORT,
} from './optical-envelope.mjs';

export const SOURCES = {
  A:
    'Brief SOURCES Row A: official Hermitage EN, archived 2018; 800 m², ' +
    'two window tiers, double Corinthian columns; original interior.',
  B:
    'Brief SOURCES Row B: ru.wikipedia, Георгиевский (Большой тронный) ' +
    'зал Зимнего дворца; approximately 800 m², paired wall columns.',
  C:
    'Brief SOURCES Row C: post-1837 Stasov restoration; white Carrara ' +
    'marble walls and columns; official museum corroboration.',
  D:
    'Brief SOURCES Row D: sixteen woods; parquet repeats ceiling divisions ' +
    'and ornament, except state symbols.',
  E: 'Brief SOURCES Row E: marble Saint George and dragon relief above throne.',
  F:
    'Brief SOURCES Row F: Ukhtomsky, Георгиевский зал, 1862; observed gilt ' +
    'multi-tier chandeliers along axis; total count not established.',
  G: 'Brief SOURCES Row G: crimson canopy and stepped throne dais.',
  H:
    'Brief SOURCES Row H: double-headed eagle observed in 1862 watercolour ' +
    'and 2015 photograph; observed, not text-confirmed.',
  I: 'Brief SOURCES Row I: long-wall balcony galleries observed in primary visuals.',
  J:
    'Brief SOURCES Row J: east palace block; west approach, east throne inferred ' +
    'from text and plans and fixed in-world by committed doors.',
  K: 'Brief SOURCES Row K: Stasov white-marble interior, throne restored by 2000.',
  L:
    'Brief SOURCES (observed): К. А. Ухтомский, «Виды залов Зимнего дворца. ' +
    'Георгиевский зал», 1862 watercolour — the restored hall as built: ' +
    'Corinthian capitals on the paired columns (row F shares this source).',
  FRAME:
    'DECISION-1 FRAME and Amendments; rooms/1812/contract.ts lines 9–14, ' +
    '29–30, 45, 93–98; X0 91, axis 14.5, floor 10, eye 11.65.',
  BOUNDS: 'DECISION-1 step-0 P5 amendment: [91,9.5,5] to [139,20.5,24].',
  DESIGN:
    'DECISION-1 adopted design: L 47, W 17, 48 design columns; ' +
    'not historical measurements or a historically confirmed column count.',
  DETAIL:
    'Step-1 implementation design choices under DECISION-1 SHAPE: ' +
    'stylised capitals, neutral shell, plates, two reserved heroes; ' +
    'ratios and tessellation are artistic construction, not historical evidence.',
  RAIL: 'DECISION-1 CONTRACT and re-anchored brief FRAME: H0–H4 and subjects.',
  ANGLES:
    'Brief SEEN-FROM-RAIL: the rail look rows (yaw ±35, the pitch pairs) plus the ' +
    'optical envelope camera laws (vfov 55, the supported viewport battery).',
  BUDGET: 'DECISION-1 CONTRACT, BUDGET ROW and P7; estimates, not asset measurements.',
};

export const CONSTANTS = {
  AREA: { kind: 'historical', value: 800, source: 'A' },
  COLUMN_ARRANGEMENT: {
    kind: 'historical',
    value: 'paired columns along the walls',
    source: 'B',
  },
  COLUMN_ORDER: {
    kind: 'observed',
    value: 'Corinthian capitals on the restored paired columns',
    source: 'L',
  },
  CHANDELIER_COUNT: {
    kind: 'licence',
    value: 5,
    source: 'F',
    licence: 'AL-SG-2',
    derivation: 'one fixture per two window bays of the 12-bay tier',
  },
  MARBLE: {
    kind: 'historical',
    value: 'white Carrara marble walls and columns',
    source: 'C',
  },
  WINDOW_TIERS: { kind: 'historical', value: 2, source: 'A' },
  PARQUET_WOODS: { kind: 'historical', value: 16, source: 'D' },
  PARQUET_RULE: {
    kind: 'historical',
    value: 'repeat ceiling divisions and ornament, excluding state symbols',
    source: 'D',
  },
  RELIEF: {
    kind: 'historical',
    value: 'white marble Saint George spearing the dragon above throne',
    source: 'E',
  },
  CHANDELIER_FORM: {
    kind: 'observed',
    value: 'gilded multi-tier; line along hall axis',
    source: 'F',
  },
  CANOPY: { kind: 'historical', value: 'crimson canopy', source: 'G' },
  DAIS: { kind: 'historical', value: 'stepped throne dais', source: 'G' },
  EAGLE: { kind: 'observed', value: 'double-headed eagle plate', source: 'H' },
  BALCONIES: {
    kind: 'observed',
    value: 'galleries along both long walls',
    source: 'I',
  },
  ORIENTATION: {
    kind: 'inferred',
    value: 'west entrance, east throne; east palace block',
    source: 'J',
  },
  ERA: {
    kind: 'historical',
    value: 'Stasov restoration, throne and canopy restored by 2000',
    source: 'K',
  },
  L: { kind: 'design', value: 47, source: 'DESIGN' },
  W: { kind: 'design', value: 17, source: 'DESIGN' },
  COLUMN_COUNT: { kind: 'design', value: 48, source: 'DESIGN' },
};

export const X0 = 91;
export const AXIS_Z = 14.5;
export const FLOOR_Y = 10;
export const CEILING_Y = 20;

export const FRAME = {
  X0,
  AXIS_Z,
  FLOOR_Y,
  CEILING_Y,
  source: 'FRAME',
  bounds: {
    min: [X0, FLOOR_Y - 0.5, AXIS_Z - 9.5],
    max: [X0 + 48, CEILING_Y + 0.5, AXIS_Z + 9.5],
    source: 'BOUNDS',
  },
};

/* These are angles encoded as exact source literals, not runtime trig. */
export const COS_YAW = 0.8191520442889918; // cos(35 degrees).
export const TANGENTS = {
  15: 0.2679491924311227, // tan(15 degrees).
  20: 0.36397023426620234, // tan(20 degrees).
  25: 0.4663076581549986, // tan(25 degrees).
  35: 0.7002075382097097, // tan(35 degrees).
  40: 0.8390996311772799, // tan(40 degrees).
};

/** Recorded architectural subjects; not rail steering targets. */
export const THRONE = [X0 + 45, FLOOR_Y + 2.9, AXIS_Z];
export const THRONE_RISE = [X0 + 45, FLOOR_Y + 5.2, AXIS_Z];
export const PLAFOND = [X0 + 39, CEILING_Y - 0.1, AXIS_Z];
export const RELIEF = [X0 + 46.6, FLOOR_Y + 6.6, AXIS_Z];

export const RAIL = [
  {
    id: 'H0',
    position: [X0 + 2.5, FLOOR_Y + 1.65, AXIS_Z],
    subject: [X0 + 45, FLOOR_Y + 1.65, AXIS_Z],
    look: { yaw: 35, pitchUp: 41.68, pitchDown: 13.32 },
    source: 'RAIL',
  },
  {
    id: 'H1',
    position: [X0 + 12, FLOOR_Y + 1.65, AXIS_Z],
    subject: [X0 + 45, FLOOR_Y + 1.65, AXIS_Z],
    look: { yaw: 35, pitchUp: 46.14, pitchDown: 13.86 },
    source: 'RAIL',
  },
  {
    id: 'H2',
    position: [X0 + 23.5, FLOOR_Y + 1.65, AXIS_Z],
    subject: [X0 + 39, FLOOR_Y + 1.65, AXIS_Z],
    look: { yaw: 35, pitchUp: 53.02, pitchDown: 11.98 },
    source: 'RAIL',
  },
  {
    id: 'H3',
    position: [X0 + 33, FLOOR_Y + 1.65, AXIS_Z],
    subject: [X0 + 45, FLOOR_Y + 1.65, AXIS_Z],
    look: { yaw: 35, pitchUp: 40.95, pitchDown: 19.05 },
    source: 'RAIL',
  },
  {
    id: 'H4',
    position: [X0 + 39.5, FLOOR_Y + 1.65, AXIS_Z],
    subject: [X0 + 46.6, FLOOR_Y + 1.65, AXIS_Z],
    look: { yaw: 35, pitchUp: 59.88, pitchDown: 0.12 },
    source: 'RAIL',
  },
];

export const CAPS = {
  triangles: 70_000,
  draws: 24,
  textureBytes: 2_400_000,
  payloadBytes: 4_000_000,
};

/*
 * The record's texture subcaps (the BUDGET ROW's parenthetical), gated at the
 * same 85 % admission fraction as the room-wide caps (review finding R1).
 */
export const SUBCAPS = {
  lightmaps: 1_500_000,
  plates: 550_000,
  probe: 8_000,
  source: 'BUDGET',
};

/*
 * DESIGN construction parameters. Fractions refer to L, W or room height.
 * 96 vertical shaft strips preserve a roughly 32–40k drawn-triangle plan;
 * this is an explicit stylisation/tessellation choice, not measured detail.
 * The support chain is one height: the balcony deck's underside sits on the
 * capital tops (columnHeight), and the upper window tier is clerestory above
 * the deck slab (review findings R5/R6).
 */
export const DESIGN = {
  source: 'DETAIL',
  pairHalfPitch: 1 / 8,
  columnInsetWidth: 1 / 16,
  columnRadiusWidth: 1 / 48,
  columnHeight: 0.68,
  baseHeight: 0.032,
  capitalHeight: 0.045,
  capitalRadius: 1.5,
  shaftStrips: 96,
  windowWidthPitch: 0.46,
  windowHeight: 0.22,
  lowerWindowCentre: 0.27,
  upperWindowCentre: 0.825,
  balconyInnerWidth: 0.38,
  balconyHeight: 0.68,
  balconyThickness: 0.025,
  railingHeight: 0.075,
  railingThicknessWidth: 1 / 160,
  plateOffsetWidth: 1 / 2000,
  atlasSize: 2048,
  shellAtlasSize: 1024,
  atlasOccupancy: 0.7,
  lightmapBytesPerState: 420_000,
  plateBytesEach: 150_000,
  probeBytes: 6_800,
  geometryBytesPerDrawnTriangle: 24,
  containerBytes: 65_536,
};

/* sqrt(2)-1, pinned; unit chamfered octagon in the x/z plane. */
const CHAMFER = 0.4142135623730951;
const RING = [
  [1, CHAMFER],
  [CHAMFER, 1],
  [-CHAMFER, 1],
  [-1, CHAMFER],
  [-1, -CHAMFER],
  [-CHAMFER, -1],
  [CHAMFER, -1],
  [1, -CHAMFER],
];

export function refuse(message) {
  throw new Error(`st-george-law: ${message}`);
}

/* The rows that carry the repo's own decisions, not historical evidence. */
const DESIGN_SOURCES = new Set(['FRAME', 'BOUNDS', 'DESIGN', 'DETAIL', 'RAIL', 'ANGLES', 'BUDGET']);

export function validateConstants(constants = CONSTANTS) {
  for (const [name, entry] of Object.entries(constants)) {
    if (entry.value === null || !entry.source || !SOURCES[entry.source]) {
      refuse(`${name} has no source row`);
    }
    const designRow = DESIGN_SOURCES.has(entry.source);
    if (entry.kind === 'design' && !designRow) {
      refuse(`${name} claims design authority from a non-design row ${entry.source}`);
    }
    if (entry.kind !== 'design' && designRow) {
      refuse(`${name} claims ${entry.kind} evidence from a design row ${entry.source}`);
    }
  }
}

export function validateFrame(length, width) {
  const area = CONSTANTS.AREA.value;
  // The rounded historical area permits a two-percent discrepancy.
  if (Math.abs(length * width - area) > area * 0.02) {
    refuse(`frame L×W = ${length * width} m² contradicts the sourced area 800 m² ± 2 %`);
  }
}

export function subtract(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function centreOf(vertices) {
  const sum = [0, 0, 0];
  for (const vertex of vertices) {
    for (let axis = 0; axis < 3; axis += 1) sum[axis] += vertex[axis];
  }
  return sum.map((value) => value / vertices.length);
}

function normalOf(vertices, id) {
  const vector = cross(subtract(vertices[1], vertices[0]), subtract(vertices[2], vertices[0]));
  const length = Math.sqrt(dot(vector, vector));
  if (!(length > 0)) refuse(`face ${id} is degenerate`);
  return vector.map((value) => value / length);
}

export function areaOf(vertices) {
  let area = 0;
  for (let i = 1; i < vertices.length - 1; i += 1) {
    const vector = cross(
      subtract(vertices[i], vertices[0]),
      subtract(vertices[i + 1], vertices[0]),
    );
    area += Math.sqrt(dot(vector, vector)) / 2;
  }
  return area;
}

/*
 * The optical-envelope certificate (head swept-witness, round 1, 2026-12-13).
 * The old yaw-35° forward-cone test (review finding R2's own shape) admitted a
 * stop eye only when a face stood ≈10.62 m east of it (dz·cot 35° for the
 * lateral wall columns), so bays 0–2 of both walls baked although they sit
 * inside legal pictures. The record's rule is unchanged in kind — «a face is
 * exported only if it front-faces at least one eye on the segment H0…H4 within
 * the look limits» — but the look limits are now the REACHABLE PICTURE: for
 * each swept eye, the envelope's angular rectangle (the union of camera frusta
 * over the reachable looks and the supported viewport range).
 *
 * The face-level test is EXACT for convex faces, in two branches:
 *   1. some edge point (vertices included) bears inside the margined rectangle
 *      — decided per edge by the closed quadratic t-interval algebra the cone
 *      certificate used;
 *   2. failing that, all four rectangle-corner rays strike the polygon — the
 *      face contains the whole visible slice (a large wall or floor face whose
 *      image swallows the rectangle while no edge point bears inside it);
 *   3. otherwise image and rectangle are provably disjoint: a path in the
 *      connected rectangle from a corner outside the image to any common point
 *      would cross an edge image, and branch 1 would have fired.
 * Front-facing winding is kept (the dot-product guard runs first); occlusion is
 * still not tested; conservative export is still allowed.
 */

const RAD = Math.PI / 180;

function linearIntervals(slope, intercept) {
  if (slope === 0) return intercept >= 0 ? [[0, 1]] : [];
  const t0 = -intercept / slope;
  return slope > 0 ? clipIntervals([[t0, 1]]) : clipIntervals([[0, t0]]);
}

function quadraticIntervals(a, b, c) {
  if (a === 0) return linearIntervals(b, c);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return a > 0 ? [[0, 1]] : [];
  const root = Math.sqrt(disc);
  const t0 = (-b - root) / (2 * a);
  const t1 = (-b + root) / (2 * a);
  return a > 0
    ? clipIntervals([
        [0, Math.min(t0, t1)],
        [Math.max(t0, t1), 1],
      ])
    : clipIntervals([[Math.min(t0, t1), Math.max(t0, t1)]]);
}

function clipIntervals(list) {
  const out = [];
  for (const interval of list) {
    const lo = Math.max(interval[0], 0);
    const hi = Math.min(interval[1], 1);
    if (lo <= hi) out.push([lo, hi]);
  }
  return out;
}

function unionIntervals(left, right) {
  const merged = [...left, ...right].sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const [a, b] of merged) {
    const last = out[out.length - 1];
    if (last !== undefined && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function intersectIntervals(left, right) {
  const out = [];
  for (const [a0, a1] of left) {
    for (const [b0, b1] of right) {
      const lo = Math.max(a0, b0);
      const hi = Math.min(a1, b1);
      if (lo <= hi) out.push([lo, hi]);
    }
  }
  return out;
}

/*
 * The swept rail eyes: the record's own sweep law (0.25 m straight chords,
 * stops first and last of their segments, ids `A-B#i`) carrying per eye the
 * position, the segment tangent, the base-aim hull and the limit rows in force
 * — the envelope's eye law. Between stops the limit rows are the componentwise
 * max of the two endpoint rows (which covers every monotone blend of
 * clampLook's fence); at a stop sample the rows are that stop's own. The five
 * stops are the first and last samples of their segments — the sweep includes
 * them.
 */
const RAIL_SWEEP_STEP_M = 0.25;

const RAIL_SWEEP_EYES = envelopeEyes({ stops: RAIL }, RAIL_SWEEP_STEP_M);

/*
 * The reachable look rows at a swept eye. Between stops the runtime blends the
 * two endpoint rows by the B9c lag law (src/camera/rail.ts turnFrame:
 * w = smoothstep(max(0, 1 − (1 − wd) / LOOK_LAG)), wd the distance-slaved
 * segment progress, LOOK_LAG the bounded dial committed at 0.9) — eastbound
 * under the committed framings, and westbound under the scrubbed walk with dest
 * and orig swapped (the weight then runs from the other endpoint, so the
 * lerp(A, B, ·) weight is 1 − smoothstep(max(0, 1 − t / LOOK_LAG))). The
 * certificate consumes the componentwise hull of the two headings' blends at
 * the eye's own parameter — tighter than the envelope module's segment-wide
 * endpoint-row max (which stays the helper's own declared between-sample bound)
 * and sound for the committed dial: no committed-dial walk, either heading,
 * holds a row past this eye's blend. A departure anchor's absorbed look (B10)
 * stays out of scope, as the envelope declared it.
 */
const LOOK_LAG = 0.9; // src/camera/rail.ts:208 — the bounded dial's committed value.

const smoothstep = (x) => {
  const clamped = Math.min(1, Math.max(0, x));
  return clamped * clamped * (3 - 2 * clamped);
};

function eyeRows(a, b, t) {
  if (t === 0) {
    return { yawLimitDeg: a.look.yaw, pitchUpDeg: a.look.pitchUp, pitchDownDeg: a.look.pitchDown };
  }
  if (t === 1) {
    return { yawLimitDeg: b.look.yaw, pitchUpDeg: b.look.pitchUp, pitchDownDeg: b.look.pitchDown };
  }
  const wEast = smoothstep(Math.max(0, 1 - (1 - t) / LOOK_LAG));
  const wWest = 1 - smoothstep(Math.max(0, 1 - t / LOOK_LAG));
  const lo = Math.min(wEast, wWest);
  const hi = Math.max(wEast, wWest);
  const at = (w) => ({
    yaw: a.look.yaw + (b.look.yaw - a.look.yaw) * w,
    pitchUp: a.look.pitchUp + (b.look.pitchUp - a.look.pitchUp) * w,
    pitchDown: a.look.pitchDown + (b.look.pitchDown - a.look.pitchDown) * w,
  });
  const low = at(lo);
  const high = at(hi);
  return {
    yawLimitDeg: Math.max(low.yaw, high.yaw),
    pitchUpDeg: Math.max(low.pitchUp, high.pitchUp),
    pitchDownDeg: Math.max(low.pitchDown, high.pitchDown),
  };
}

/* The per-eye reachable rows, in lockstep with the sweep eye list. */
const RAIL_EYE_ROWS = (() => {
  const rows = [];
  for (let s = 0; s + 1 < RAIL.length; s += 1) {
    const a = RAIL[s];
    const b = RAIL[s + 1];
    if (a === undefined || b === undefined) refuse('st-george-law: the rail lost a stop');
    const span = Math.hypot(
      b.position[0] - a.position[0],
      b.position[1] - a.position[1],
      b.position[2] - a.position[2],
    );
    const count = Math.ceil(span / RAIL_SWEEP_STEP_M);
    for (let i = 0; i <= count; i += 1) {
      rows.push(eyeRows(a, b, i === 0 ? 0 : i === count ? 1 : i / count));
    }
  }
  if (rows.length !== RAIL_SWEEP_EYES.length) {
    refuse('st-george-law: the eye-row table drifted from the sweep eye list');
  }
  return rows;
})();

/*
 * The per-eye picture rectangles: the envelope helper's own algebra (the flare
 * and the exact pitch extents) fed the eye's REACHABLE rows — the rectangle of
 * what this eye can actually hold, not the segment's widest rows.
 */
const RAIL_PICTURE_RECTANGLES = RAIL_SWEEP_EYES.map((eye, index) => {
  const rows = RAIL_EYE_ROWS[index];
  if (rows === undefined) refuse('st-george-law: the eye-row table lost an eye');
  return eyeEnvelopeDeg({ ...eye, ...rows });
});

/*
 * The certificate's eye set is the record's own 0.25 m sweep — «the eye walks the
 * stop path at RAIL_SWEEP_STEP_M intervals» — the same sampled-eye discretization
 * the cone certificate used, so the envelope rectangle is consumed at the sample
 * eye itself. The envelope's between-sample bearing spread stays the helper's
 * point-level consumption surface (envelopeCoversDeg); a face-level scalar analog
 * of that spread is not sound here — the smallest per-face perpendicular distance
 * to the sweep line (zero for any face crossing it) would release the yaw
 * constraint for the WHOLE face while only the near-line points could ever swing
 * (the west wall's on-line points keep their bearing exactly as the eye moves).
 * No law face comes within 2.5 m of the eye path, so the sampled-eye rectangle is
 * the certificate's rule, verbatim.
 */

/*
 * The exact per-edge rectangle test — the cone certificate's interval algebra
 * (review finding R2's exact shape) with the envelope's rows. For the segment
 * P(t) = a + t·(b − a), t ∈ [0, 1], a point is inside the eye's picture
 * rectangle when
 *   yaw:   the horizontal direction stays within the arc's half-width of the
 *          arc bisector: proj ≥ cos(half)·h (proj = dx·sin mid − dz·cos mid,
 *          horizontal² = dx² + dz²), decided as
 *          [proj ≥ 0 and proj² ≥ cos²half·h²] when half ≤ 90°, and as
 *          [proj ≥ 0 or proj² ≤ cos²half·h²] past it (the arc then excludes
 *          only a convex wedge about its opposite direction); a span ≥ 360°
 *          admits every direction;
 *   pitch: rect.pitchMin ≤ dy/h ≤ rect.pitchMax, each bound either signed-away
 *          or bounded by the squared form dy² ≤ tan²·(dx² + dz²) — the cone
 *          certificate's own rows.
 * Every condition's solution on [0, 1] is a union of a few closed intervals
 * (quadratic roots, or a linear sign half); the edge meets the rectangle when
 * the intersection is non-empty. Squaring is exact because every dropped side
 * is provably signed. A vertex inside the rectangle is an edge endpoint, so
 * the closed intervals admit it too. The measure-zero case of a segment
 * passing through the eye itself would be admitted by the closed intervals;
 * no edge on this plan comes within metres of an eye, and the front-facing
 * check runs first.
 */
function edgeInRectangle(a, b, eye, rect) {
  const dx0 = a[0] - eye.position[0];
  const dy0 = a[1] - eye.position[1];
  const dz0 = a[2] - eye.position[2];
  const ddx = b[0] - a[0];
  const ddy = b[1] - a[1];
  const ddz = b[2] - a[2];
  const horizontalSqA = ddx * ddx + ddz * ddz;
  const horizontalSqB = 2 * (dx0 * ddx + dz0 * ddz);
  const horizontalSqC = dx0 * dx0 + dz0 * dz0;

  // yaw(t): proj(t) ≥ cos(half)·h(t).
  const mid = (rect.yawMin + rect.yawMax) / 2;
  const half = (rect.yawMax - rect.yawMin) / 2;
  const dirX = Math.sin(mid * RAD);
  const dirZ = -Math.cos(mid * RAD);
  const proj0 = dx0 * dirX + dz0 * dirZ;
  const dproj = ddx * dirX + ddz * dirZ;
  const projSqA = dproj * dproj;
  const projSqB = 2 * proj0 * dproj;
  const projSqC = proj0 * proj0;
  let intervals;
  if (half >= 180) {
    intervals = [[0, 1]];
  } else {
    const cosHalf = Math.cos(half * RAD);
    const cosSq = cosHalf * cosHalf;
    const yawA = projSqA - cosSq * horizontalSqA;
    const yawB = projSqB - cosSq * horizontalSqB;
    const yawC = projSqC - cosSq * horizontalSqC;
    const inside = linearIntervals(dproj, proj0);
    intervals =
      cosHalf >= 0
        ? intersectIntervals(inside, quadraticIntervals(yawA, yawB, yawC))
        : unionIntervals(inside, quadraticIntervals(-yawA, -yawB, -yawC));
  }

  // Upper pitch(t): dy ≤ 0, or dy > 0 and tanUp²·h² − dy² ≥ 0 (the bound at or
  // above the horizon; below it, dy ≤ 0 and dy² ≥ tanUp²·h²).
  const tangentUp = Math.tan(rect.pitchMax * RAD);
  let upper;
  if (rect.pitchMax >= 0) {
    upper = unionIntervals(
      linearIntervals(-ddy, -dy0),
      intersectIntervals(
        linearIntervals(ddy, dy0),
        quadraticIntervals(
          tangentUp * tangentUp * horizontalSqA - ddy * ddy,
          tangentUp * tangentUp * horizontalSqB - 2 * dy0 * ddy,
          tangentUp * tangentUp * horizontalSqC - dy0 * dy0,
        ),
      ),
    );
  } else {
    upper = intersectIntervals(
      linearIntervals(-ddy, -dy0),
      quadraticIntervals(
        ddy * ddy - tangentUp * tangentUp * horizontalSqA,
        2 * dy0 * ddy - tangentUp * tangentUp * horizontalSqB,
        dy0 * dy0 - tangentUp * tangentUp * horizontalSqC,
      ),
    );
  }
  intervals = intersectIntervals(intervals, upper);

  // Lower pitch(t): dy ≥ 0, or dy < 0 and tanDown²·h² − dy² ≥ 0 (the bound at
  // or below the horizon; above it, dy ≥ 0 and dy² ≥ tanDown²·h²).
  const tangentDown = Math.tan(rect.pitchMin * RAD);
  let lower;
  if (rect.pitchMin <= 0) {
    lower = unionIntervals(
      linearIntervals(ddy, dy0),
      intersectIntervals(
        linearIntervals(-ddy, -dy0),
        quadraticIntervals(
          tangentDown * tangentDown * horizontalSqA - ddy * ddy,
          tangentDown * tangentDown * horizontalSqB - 2 * dy0 * ddy,
          tangentDown * tangentDown * horizontalSqC - dy0 * dy0,
        ),
      ),
    );
  } else {
    lower = intersectIntervals(
      linearIntervals(ddy, dy0),
      quadraticIntervals(
        ddy * ddy - tangentDown * tangentDown * horizontalSqA,
        2 * dy0 * ddy - tangentDown * tangentDown * horizontalSqB,
        dy0 * dy0 - tangentDown * tangentDown * horizontalSqC,
      ),
    );
  }
  intervals = intersectIntervals(intervals, lower);

  return intervals.length > 0 ? intervals[0][0] : null;
}

/*
 * The face's polygon in its own plane basis (u along the first edge, w =
 * normal × u) — the corner-ray test's 2D target. Computed once per face.
 */
function planePolygon(face) {
  const v0 = face.vertices[0];
  const v1 = face.vertices[1];
  if (v0 === undefined || v1 === undefined) refuse(`face ${face.id} is degenerate`);
  const raw = subtract(v1, v0);
  const length = Math.sqrt(dot(raw, raw));
  if (!(length > 0)) refuse(`face ${face.id} is degenerate`);
  const u = raw.map((value) => value / length);
  const w = cross(face.normal, u);
  return {
    v0,
    u,
    w,
    points: face.vertices.map((vertex) => {
      const offset = subtract(vertex, v0);
      return [dot(offset, u), dot(offset, w)];
    }),
  };
}

/*
 * One rectangle-corner ray against the polygon: the ray meets the face's plane
 * (the eye is strictly on the outer side, so the plane parameter is finite and
 * signed) and the hit point is tested in the plane basis — all edge cross
 * products one sign, closed at the boundary. A parallel ray never meets the
 * plane: the corner is then simply outside the image.
 */
function cornerInPolygon(eye, direction, face, polygon) {
  const denom = dot(direction, face.normal);
  const s = dot(face.normal, subtract(polygon.v0, eye.position)) / denom;
  if (!Number.isFinite(s) || !(s > 0)) return false;
  const hit = [
    eye.position[0] + direction[0] * s,
    eye.position[1] + direction[1] * s,
    eye.position[2] + direction[2] * s,
  ];
  const offset = subtract(hit, polygon.v0);
  const px = dot(offset, polygon.u);
  const py = dot(offset, polygon.w);
  let sign = 0;
  const count = polygon.points.length;
  for (let i = 0; i < count; i += 1) {
    const a = polygon.points[i];
    const b = polygon.points[(i + 1) % count];
    if (a === undefined || b === undefined) return false;
    const turn = (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]);
    if (turn > 0) {
      if (sign < 0) return false;
      sign = 1;
    } else if (turn < 0) {
      if (sign > 0) return false;
      sign = -1;
    }
  }
  return true;
}

/*
 * The whole-slice branch: all four rectangle corners' rays strike the polygon
 * (each corner direction is a rectangle point, so the corners themselves are
 * common points of image and rectangle).
 */
function pictureSwallowed(eye, rect, face, polygon) {
  for (const yaw of [rect.yawMin, rect.yawMax]) {
    for (const pitch of [rect.pitchMin, rect.pitchMax]) {
      const cosPitch = Math.cos(pitch * RAD);
      const direction = [
        cosPitch * Math.sin(yaw * RAD),
        Math.sin(pitch * RAD),
        -cosPitch * Math.cos(yaw * RAD),
      ];
      if (!cornerInPolygon(eye, direction, face, polygon)) return false;
    }
  }
  return true;
}

export function railWitness(face) {
  const centre = centreOf(face.vertices);
  const vertices = face.vertices;
  if (RAIL_SWEEP_EYES.length === 0) return null;
  const polygon = planePolygon(face);
  for (let index = 0; index < RAIL_SWEEP_EYES.length; index += 1) {
    const eye = RAIL_SWEEP_EYES[index];
    if (dot(face.normal, subtract(eye.position, centre)) <= 0) continue;
    const rect = RAIL_PICTURE_RECTANGLES[index];
    for (let edge = 0; edge < vertices.length; edge += 1) {
      const t = edgeInRectangle(vertices[edge], vertices[(edge + 1) % vertices.length], eye, rect);
      if (t !== null) return { stop: eye.id, edge, t };
    }
    if (pictureSwallowed(eye, rect, face, polygon)) {
      return { stop: eye.id, edge: null, t: null };
    }
  }
  return null;
}

export function seenFromRail(face) {
  return railWitness(face) !== null;
}

function makeFace(id, vertices, materialSlot, u = 1, v = 1, opts = {}) {
  const normal = normalOf(vertices, id);
  const face = {
    id,
    vertices,
    normal,
    materialSlot,
    tessellation:
      vertices.length === 4
        ? { kind: 'bilinear-grid', u, v }
        : { kind: 'first-vertex-fan', u: 1, v: 1 },
    triangles: vertices.length === 4 ? 2 * u * v : vertices.length - 2,
    area: areaOf(vertices),
  };
  // The eye-plane backface rule (the S2/S3 classes opt in via
  // opts.backfaceCull): a horizontal face whose front faces away from the
  // shared stop eye height can never be seen from the rail — bake-only
  // without a witness, before the cone certificate runs.
  if (opts.backfaceCull === 'eye-plane' && eyePlaneBackface(normal, vertices, EYE_PLANE_Y)) {
    return {
      ...face,
      visibility: 'bake-only',
      witness: null,
      reason: 'eye-plane-backface',
    };
  }
  const witness = railWitness(face);
  return {
    ...face,
    visibility: witness === null ? 'bake-only' : 'exported',
    witness,
  };
}

/*
 * The stage-2 patch (pp4c/pp4d): Appendix M verbatim plus the tail (ring faces with
 * verified outward windings, candles/flames in slot 16, -y spokes, bipyramid finial, stem
 * foot), the S3 glazing class, the slot rows, the eye-plane wiring and the class pushes.
 * The splice anchors are the committed lines named in the appendix ([A] materialSlots,
 * [B] eagle/front, [C] figureRuling, [D] makeFace opts, [F] CHANDELIER_COUNT, [E] the
 * class pushes).
 */

// [C] the relief-plate class field, verbatim:
export const RELIEF_FIGURE_RULING =
  'SETTLED by the owner 2026-11-28: a drawn low-relief depiction is not a charter figure; the relief ships as the drawn plate';

// ---- shared helpers (pp4c) ------------------------------------------------------------
const r6 = (v) => Math.round(v * 1e6) / 1e6; // the byte pin survives libm ulps
const P = (x, y, z) => [r6(x), r6(y), r6(z)];
const TAU = 2 * Math.PI;
// u x v = the face normal; vertices CCW seen from the front (the emit computes normal/area/triangles).
const AXES = {
  '+x': [
    [0, 1, 0],
    [0, 0, 1],
  ],
  '-x': [
    [0, 0, 1],
    [0, 1, 0],
  ],
  '+y': [
    [0, 0, 1],
    [1, 0, 0],
  ],
  '-y': [
    [1, 0, 0],
    [0, 0, 1],
  ],
  '+z': [
    [1, 0, 0],
    [0, 1, 0],
  ],
  '-z': [
    [0, 1, 0],
    [1, 0, 0],
  ],
};
function face(id, materialSlot, vertices) {
  // 4 vertices: the law's bilinear grid 1x1; more: the law's own first-vertex-fan kind.
  return {
    id,
    materialSlot,
    vertices,
    tessellation:
      vertices.length === 4 ? { kind: 'bilinear-grid', u: 1, v: 1 } : { kind: 'first-vertex-fan' },
  };
}
function rectFace(id, slot, key, c, hu, hv) {
  const [u, v] = AXES[key];
  const at = (su, sv) =>
    P(
      c[0] + su * hu * u[0] + sv * hv * v[0],
      c[1] + su * hu * u[1] + sv * hv * v[1],
      c[2] + su * hu * u[2] + sv * hv * v[2],
    );
  return face(id, slot, [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
}
// the outward faces of an axis-aligned box [min, max], chosen by key. Named keyedBoxFaces:
// the committed boxFaces(id, min, max, slot) above emits all six sides — this keyed variant
// is the patch's own and must not collide with it.
function keyedBoxFaces(id, slot, min, max, keys) {
  const mid = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const half = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
  return keys.map((key) => {
    const axis = 'xyz'.indexOf(key[1]);
    const c = mid.slice();
    c[axis] = key[0] === '+' ? max[axis] : min[axis];
    const [u, v] = AXES[key];
    return rectFace(`${id}/${key}`, slot, key, c, half[u.indexOf(1)], half[v.indexOf(1)]);
  });
}
// [D] the eye-plane backface rule — OPT-IN per class (cls.backfaceCull === 'eye-plane'),
// applied after the normal is computed and BEFORE the cone certificate: a horizontal face
// whose front faces away from the shared stop eye height can never be seen from the rail
// -> visibility 'bake-only', witness null, reason 'eye-plane-backface'. No committed class
// opts in, so no committed census row moves.
export function eyePlaneBackface(normal, vertices, eyeY) {
  // The shortcut is exact only for FLAT faces: a tilted one (the normal within 1e-9 of
  // +y/-y) could front the rail where its extended plane does not — require equal vertex
  // y instead of the normal tolerance (the review's S7; the certificate handles the rest).
  const ys = vertices.map((v) => v[1]);
  if (Math.max(...ys) - Math.min(...ys) > 1e-9) return false;
  return normal[1] > 0 ? Math.min(...ys) > eyeY : Math.max(...ys) < eyeY;
}

// ---- S2 (pp4c): chandeliers — SOURCES F (existence) + licence AL-SG-2 (count, form) -----------
/* Cornice spec: AL-SG-5 profile, window-head guard and eye-plane ring. */
export const CORNICE = {
  licence: 'AL-SG-5',
  slot: 5 /* balcony-gilt */,
  crown: { depthWidth: 1 / 40, heightFraction: 0.03 },
  bed: { depthWidth: 1 / 80 }, // the bed's height derives from bottomFraction (crown.heightFraction is the only live one; the reviewer's dead-field finding, fixed at the close)
  bottomFraction: 0.05,
  windowHeadClearanceMin: 0.1,
  lowestY: 19.5,
};

export const BALUSTRADE = {
  slot: 5, // balcony-gilt — the committed rail's own slot
  postsPerSide: 188,
  // W rides CONSTANTS.W.value here (the module has no bare W binding; the cornice
  // const uses unit fractions for the same reason).
  postWidth: CONSTANTS.W.value / 160,
  railWidth: CONSTANTS.W.value / 120,
  railHeightFraction: 0.01,
  licence:
    'AL-SG-7 (pending the sitting): open gilt balustrade on the committed rail line; post module W/160 at L/188 centres; design under I/A, L observed',
};

export const CEILING_RIBS = {
  slot: 5, // balcony-gilt — the cornice ring's slot; ring and ribs are one system
  widthWidth: 1 / 40, // × W = 0.425 — the crown's depth as the rib's plan width
  depth: 0.3, // the crown's height; the soffit lands on the crown/bed junction 19.70
  plateClearance: 0.5, // the omission band around the EMITTED ornament plate, x and z
  licence:
    'AL-SG-8 (pending the sitting): the cornice crown section carried across the ceiling as the galleries’ coffer band and two long ribs, filtered 0.5 m clear of the emitted ornament plate; design under A/I, L observed',
};
export const CHANDELIER = {
  // Five fixtures (the licence's pre-authorized fallback): the eagle-sightline pin measured
  // chandelier-5 (bay 10) only 0.2347 m clear of the H0 sightline to the relief's top edge
  // (< the 0.25 m requirement), so bay 10 is dropped — one fixture per two window bays:
  // the 1st, 3rd, 5th, 7th and 9th of the twelve.
  bays: [0, 2, 4, 6, 8],
  bayModule: 47 / 12, // the window tier's module: 12 panes per wall-tier over L 47
  axisZ: 14.5,
  ceilingY: 20,
  stem: { half: 0.07, bottomY: 17.2 },
  tiers: [
    { y: 18.85, R: 0.55, n: 12 },
    { y: 18.25, R: 0.85, n: 16 },
    { y: 17.55, R: 1.15, n: 24 },
  ],
  band: 0.16,
  ringWidth: 0.25,
  spokes: 3,
  spokeHalf: 0.03,
  candle: { half: 0.025, height: 0.22, inset: 0.12 },
  flame: { half: 0.035, height: 0.12 },
  finial: { y: 17.1, r: 0.16, up: 0.15, down: 0.15, n: 8 },
  slot: { gilt: 15, flame: 16 },
  lowestY: 16.95, // finial.y - finial.down; the relief-clearance pin reads it
};
function ringPoint(cx, y, cz, r, i, n) {
  const a = (i / n) * TAU;
  return P(cx + r * Math.cos(a), y, cz + r * Math.sin(a));
}
function chandelier(k, cx) {
  const C = CHANDELIER;
  const cz = C.axisZ;
  const id = `chandelier-${k}`;
  const g = C.slot.gilt;
  const f = C.slot.flame;
  const faces = [];
  faces.push(
    ...keyedBoxFaces(
      `${id}/stem`,
      g,
      [cx - C.stem.half, C.stem.bottomY, cz - C.stem.half],
      [cx + C.stem.half, C.ceilingY, cz + C.stem.half],
      ['+x', '-x', '+z', '-z'],
    ),
  );
  C.tiers.forEach((t, ti) => {
    const yb = t.y - C.band / 2;
    const yt = t.y + C.band / 2;
    const ri = t.R - C.ringWidth;
    for (let i = 0; i < t.n; i++) {
      const j = (i + 1) % t.n;
      const Ob = ringPoint(cx, yb, cz, t.R, i, t.n);
      const Ob1 = ringPoint(cx, yb, cz, t.R, j, t.n);
      const Ot = ringPoint(cx, yt, cz, t.R, i, t.n);
      const Ot1 = ringPoint(cx, yt, cz, t.R, j, t.n);
      const Ib = ringPoint(cx, yb, cz, ri, i, t.n);
      const Ib1 = ringPoint(cx, yb, cz, ri, j, t.n);
      const It = ringPoint(cx, yt, cz, ri, i, t.n);
      const It1 = ringPoint(cx, yt, cz, ri, j, t.n);
      const seg = `${id}/tier${ti}/seg${i}`;
      // windings verified at angle 0 (+x out, +z = increasing angle): (v1-v0) x (v3-v0) is the front normal
      faces.push(face(`${seg}/outer`, g, [Ob1, Ob, Ot, Ot1])); // radial out
      faces.push(face(`${seg}/inner`, g, [Ib, Ib1, It1, It])); // radial in, toward the stem
      faces.push(face(`${seg}/top`, g, [Ot1, Ot, It, It1])); // +y: bake-only by the eye-plane rule (never seen from the rail)
      faces.push(face(`${seg}/bottom`, g, [Ob, Ob1, Ib1, Ib])); // -y: the underside the rail sees
      // one candle per segment (slot 16, the emitter): a wax box on the band's top at the
      // segment's mid-angle, inset from the rim, a 4-tri flame pyramid on it
      const am = ((i + 0.5) / t.n) * TAU;
      const rc = t.R - C.candle.inset;
      const qx = cx + rc * Math.cos(am);
      const qz = cz + rc * Math.sin(am);
      const y0 = yt + C.candle.height;
      faces.push(
        ...keyedBoxFaces(
          `${seg}/candle`,
          f,
          [qx - C.candle.half, yt, qz - C.candle.half],
          [qx + C.candle.half, y0, qz + C.candle.half],
          ['+x', '-x', '+z', '-z'],
        ),
      );
      faces.push(...pyramidFaces(`${seg}/flame`, f, qx, y0, qz, C.flame.half, C.flame.height));
    }
    // three spokes per tier: flat bars stem -> band inner face, flush with the band's
    // UNDERSIDE, front -y (a +y spoke would be culled by the eye-plane rule)
    for (let s = 0; s < C.spokes; s++) {
      const a = (s / C.spokes) * TAU;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const px = -Math.sin(a) * C.spokeHalf;
      const pz = Math.cos(a) * C.spokeHalf;
      const r0 = C.stem.half;
      const r1 = ri;
      faces.push(
        face(`${id}/tier${ti}/spoke${s}`, g, [
          P(cx + r0 * dx - px, yb, cz + r0 * dz - pz),
          P(cx + r1 * dx - px, yb, cz + r1 * dz - pz),
          P(cx + r1 * dx + px, yb, cz + r1 * dz + pz),
          P(cx + r0 * dx + px, yb, cz + r0 * dz + pz),
        ]),
      );
    }
  });
  // the stem's foot: the finial's upper cone (r 0.053 at y 17.2) does not cover the stem's
  // 0.07 square, so the -y face is drawn (pp4d: +2 tris per fixture)
  faces.push(
    ...keyedBoxFaces(
      `${id}/stem-foot`,
      g,
      [cx - C.stem.half, C.stem.bottomY, cz - C.stem.half],
      [cx + C.stem.half, C.ceilingY, cz + C.stem.half],
      ['-y'],
    ),
  );
  // the 8-fold finial: a bipyramid on the stem's foot; the lower apex is the fixture's
  // lowest point (CHANDELIER.lowestY)
  const F = C.finial;
  const up = P(cx, F.y + F.up, cz);
  const down = P(cx, F.y - F.down, cz);
  for (let i = 0; i < F.n; i++) {
    const j = (i + 1) % F.n;
    const Ri = ringPoint(cx, F.y, cz, F.r, i, F.n);
    const Rj = ringPoint(cx, F.y, cz, F.r, j, F.n);
    faces.push(face(`${id}/finial/up${i}`, g, [Rj, Ri, up])); // out + up
    faces.push(face(`${id}/finial/down${i}`, g, [Ri, Rj, down])); // out + down
  }
  return faces;
  // 1,084 triangles per fixture: stem 8 + foot 2 + rings 416 + spokes 18 + candles 624 +
  // finial 16 (x5 = 5,420; the ring tops 104 x 5 bake-only -> drawn <= 4,900)
}
// a square pyramid, open base, apex up; base order q0..q3 chosen so [q_i, q_{i+1}, apex]
// has the outward normal (verified per side)
function pyramidFaces(id, slot, x, y0, z, h, H) {
  const q = [P(x + h, y0, z - h), P(x - h, y0, z - h), P(x - h, y0, z + h), P(x + h, y0, z + h)];
  const apex = P(x, y0 + H, z);
  return q.map((v, i) => face(`${id}/${i}`, slot, [v, q[(i + 1) % 4], apex]));
}
export const CHANDELIER_X0 = 91; // FRAME X0 — the law's own constant; the pin asserts equality
// chandelierX: 92.958333 100.791667 108.625 116.458333 124.291667
export const chandelierX = (bay) => r6(CHANDELIER_X0 + (bay + 0.5) * CHANDELIER.bayModule);
export const CHANDELIER_LICENCE = 'AL-SG-2';
// The chandeliers' faces draw but bake nothing of their own: they adopt the ceiling's
// lightmap cells (the rg-f5 borrowed-cells pattern — the exporter's TEXCOORD_1 borrows
// the host cell, the bake chain never builds their charts).
export const CHANDELIER_ISLAND_CLASS =
  'adopted host cells (rg-f5 pattern); no atlas cells of their own';

// ---- S3 (pp4c/pp4d): glazing bars + surround per pane — SOURCES A (the windows), form
// DETAIL; rides S2's bake -----
// Per pane: a 0.12 architrave OUTSIDE the pane rectangle on the wall (head + sill full width
// with end faces, jambs between: 16 faces), one mullion 0.07 proud (3 faces), two
// through-transoms 0.055 proud passing BEHIND the mullion (3 faces each; no coplanar fronts)
// -> 6 lights, 25 quads = 50 tris per pane, 2,400 total (cap 2,500), slot 0 wall-marble,
// 0 draws. Tops/undersides fall to the eye-plane rule.
export const GLAZING = {
  mullionHalf: 0.04,
  transomHalf: 0.04,
  surround: 0.12,
  proud: 0.07,
  transomProud: 0.055,
  slot: 0,
  lights: 6,
};
function glazingBars(paneId, vertices) {
  const G = GLAZING;
  const s = G.slot;
  const z0 = vertices[0][2];
  if (vertices.some((v) => Math.abs(v[2] - z0) > 1e-9)) {
    throw new Error(`glazing: pane ${paneId} is not a z-plane — extend the frame mapping`);
  }
  const inward = CHANDELIER.axisZ > z0 ? 1 : -1;
  const front = inward > 0 ? '+z' : '-z';
  const xs = vertices.map((v) => v[0]);
  const ys = vertices.map((v) => v[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const S = G.surround;
  const xm = (x0 + x1) / 2;
  const h = y1 - y0;
  const faces = [];
  const box = (name, xa, xb, ya, yb, d, keys) =>
    faces.push(
      ...keyedBoxFaces(
        `${paneId}/bars/${name}`,
        s,
        [xa, ya, inward > 0 ? z0 : z0 - d],
        [xb, yb, inward > 0 ? z0 + d : z0],
        [front, ...keys],
      ),
    );
  box('head', x0 - S, x1 + S, y1, y1 + S, G.proud, ['-y', '+y', '-x', '+x']);
  box('sill', x0 - S, x1 + S, y0 - S, y0, G.proud, ['+y', '-y', '-x', '+x']);
  box('jamb-w', x0 - S, x0, y0, y1, G.proud, ['+x', '-x']);
  box('jamb-e', x1, x1 + S, y0, y1, G.proud, ['-x', '+x']);
  box('mullion', xm - G.mullionHalf, xm + G.mullionHalf, y0, y1, G.proud, ['-x', '+x']);
  box(
    'transom-lo',
    x0,
    x1,
    y0 + h / 3 - G.transomHalf,
    y0 + h / 3 + G.transomHalf,
    G.transomProud,
    ['+y', '-y'],
  );
  box(
    'transom-hi',
    x0,
    x1,
    y0 + (2 * h) / 3 - G.transomHalf,
    y0 + (2 * h) / 3 + G.transomHalf,
    G.transomProud,
    ['+y', '-y'],
  );
  return faces; // 25 quads
}

export { chandelier, glazingBars, pyramidFaces };

// [D-wiring] makeFace above gained one trailing opts argument; the committed call sites
// are unchanged. EYE_PLANE_Y == the shared stop eye height (FRAME: eye 11.65); the pin
// asserts it equals the rail's H0 eye y.
export const EYE_PLANE_Y = 11.65;

function instancesOf(faces, opts) {
  // u = v = 1 for the quads; the polygons ride makeFace's own first-vertex-fan branch
  // (the law's one face constructor dispatches on the vertex count).
  return faces.map((fc) => makeFace(fc.id, fc.vertices, fc.materialSlot, 1, 1, opts));
}

function boxFaces(id, min, max, slot) {
  const [a, b, c] = min;
  const [d, e, f] = max;
  return [
    makeFace(
      `${id}/west`,
      [
        [a, b, c],
        [a, b, f],
        [a, e, f],
        [a, e, c],
      ],
      slot,
    ),
    makeFace(
      `${id}/east`,
      [
        [d, b, f],
        [d, b, c],
        [d, e, c],
        [d, e, f],
      ],
      slot,
    ),
    makeFace(
      `${id}/bottom`,
      [
        [a, b, f],
        [a, b, c],
        [d, b, c],
        [d, b, f],
      ],
      slot,
    ),
    makeFace(
      `${id}/top`,
      [
        [a, e, c],
        [a, e, f],
        [d, e, f],
        [d, e, c],
      ],
      slot,
    ),
    makeFace(
      `${id}/south`,
      [
        [d, b, c],
        [a, b, c],
        [a, e, c],
        [d, e, c],
      ],
      slot,
    ),
    makeFace(
      `${id}/north`,
      [
        [a, b, f],
        [d, b, f],
        [d, e, f],
        [a, e, f],
      ],
      slot,
    ),
  ];
}

function boxInstance(id, min, max, slot) {
  return {
    id,
    position: centreOf([min, max]),
    size: subtract(max, min),
    min,
    max,
    faces: boxFaces(id, min, max, slot),
  };
}

function plateInstance(id, vertices, slot) {
  return {
    id,
    position: centreOf(vertices),
    vertices,
    faces: [makeFace(`${id}/front`, vertices, slot)],
  };
}

function verticalPlate(id, x, y, z, width, height, slot) {
  // Ordered for a west-facing normal: the throne and relief face the entrance.
  return plateInstance(
    id,
    [
      [x, y - height / 2, z - width / 2],
      [x, y - height / 2, z + width / 2],
      [x, y + height / 2, z + width / 2],
      [x, y + height / 2, z - width / 2],
    ],
    slot,
  );
}

function shaftInstance(id, x, z, radius, bottom, top, slot) {
  const lower = RING.map(([rx, rz]) => [x + rx * radius, bottom, z + rz * radius]);
  const upper = RING.map(([rx, rz]) => [x + rx * radius, top, z + rz * radius]);
  const faces = [];
  for (let i = 0; i < RING.length; i += 1) {
    const next = (i + 1) % RING.length;
    faces.push(
      makeFace(
        `${id}/side-${i}`,
        [lower[i], upper[i], upper[next], lower[next]],
        slot,
        DESIGN.shaftStrips,
        1,
      ),
    );
  }
  faces.push(makeFace(`${id}/bottom`, lower, slot));
  faces.push(makeFace(`${id}/top`, [...upper].reverse(), slot));
  return {
    id,
    position: [x, (bottom + top) / 2, z],
    size: [2 * radius, top - bottom, 2 * radius],
    ring: lower.map((point, index) => [point, upper[index]]),
    faces,
  };
}

function elementClass(id, source, instances, extra = {}) {
  return { id, source, count: instances.length, instances, ...extra };
}

function materialSlots() {
  const rows = [
    ['wall-marble', 'C', 2],
    ['column-marble', 'C', 2],
    ['capital-gilt', 'DETAIL', 2],
    ['window-light', 'A', 2],
    ['balcony-stone', 'I', 2],
    ['balcony-gilt', 'I', 2],
    ['parquet', 'D', 2],
    ['ceiling', 'DETAIL', 2],
    ['ornament-gilt', 'D', 4],
    ['ornament-parquet', 'D', 4],
    ['throne-stone', 'G', 2],
    ['throne-cloth', 'G', 4],
    ['throne-gilt', 'H', 4],
    ['relief', 'E', 4],
    // [A-concrete] appended (slot = index; the builder's MATERIAL_ROWS mirror them):
    ['eagle-plate', 'H', 4],
    ['chandelier-gilt', 'F', 4],
    ['chandelier-flame', 'F', 4],
  ];
  return rows.map(([id, source, authoredStep], slot) => ({
    slot,
    id,
    source,
    authoredStep,
    drawRule: 'one merged primitive per exported material slot',
    step2Fallback: 'neutral standard material',
  }));
}

export function buildLaw() {
  validateConstants();
  const L = CONSTANTS.L.value;
  const W = CONSTANTS.W.value;
  validateFrame(L, W);
  const height = CEILING_Y - FLOOR_Y;
  const x1 = X0 + L;
  const z0 = AXIS_Z - W / 2;
  const z1 = AXIS_Z + W / 2;
  const inset = W * DESIGN.plateOffsetWidth;

  // Two long walls, paired columns: count / (2 walls * 2 columns per pair).
  const bayCount = CONSTANTS.COLUMN_COUNT.value / (2 * 2);
  if (bayCount !== Math.floor(bayCount)) refuse('COLUMN_COUNT cannot form paired bays');
  const pitch = L / bayCount;
  const stations = [];
  for (let bay = 0; bay < bayCount; bay += 1) {
    stations.push(X0 + (bay + 0.5) * pitch);
  }
  const grid = {
    source: 'DESIGN',
    bayCount,
    bayPitch: pitch,
    origin: X0,
    stationXs: stations,
    derivation: 'COLUMN_COUNT / (two long walls × paired columns); pitch = L / bays',
  };

  const classes = [];
  const walls = [
    plateInstance(
      'west-wall',
      [
        [X0, FLOOR_Y, z1],
        [X0, FLOOR_Y, z0],
        [X0, CEILING_Y, z0],
        [X0, CEILING_Y, z1],
      ],
      0,
    ),
    plateInstance(
      'east-wall',
      [
        [x1, FLOOR_Y, z0],
        [x1, FLOOR_Y, z1],
        [x1, CEILING_Y, z1],
        [x1, CEILING_Y, z0],
      ],
      0,
    ),
    plateInstance(
      'south-wall',
      [
        [X0, FLOOR_Y, z0],
        [x1, FLOOR_Y, z0],
        [x1, CEILING_Y, z0],
        [X0, CEILING_Y, z0],
      ],
      0,
    ),
    plateInstance(
      'north-wall',
      [
        [x1, FLOOR_Y, z1],
        [X0, FLOOR_Y, z1],
        [X0, CEILING_Y, z1],
        [x1, CEILING_Y, z1],
      ],
      0,
    ),
  ];
  classes.push(elementClass('walls', 'C', walls));
  classes.push(
    elementClass('floor', 'D', [
      plateInstance(
        'floor',
        [
          [X0, FLOOR_Y, z0],
          [X0, FLOOR_Y, z1],
          [x1, FLOOR_Y, z1],
          [x1, FLOOR_Y, z0],
        ],
        6,
      ),
    ]),
  );
  classes.push(
    elementClass('ceiling', 'DETAIL', [
      plateInstance(
        'ceiling',
        [
          [X0, CEILING_Y, z1],
          [X0, CEILING_Y, z0],
          [x1, CEILING_Y, z0],
          [x1, CEILING_Y, z1],
        ],
        7,
      ),
    ]),
  );

  const bases = [];
  const shafts = [];
  const capitals = [];
  const windows = [];
  const balconies = [];
  const railings = [];
  const radius = W * DESIGN.columnRadiusWidth;
  const baseTop = FLOOR_Y + height * DESIGN.baseHeight;
  const orderTop = FLOOR_Y + height * DESIGN.columnHeight;
  const capitalBottom = orderTop - height * DESIGN.capitalHeight;

  for (const side of [-1, 1]) {
    const columnZ = AXIS_Z + side * (W / 2 - W * DESIGN.columnInsetWidth);
    for (let bay = 0; bay < stations.length; bay += 1) {
      const centreX = stations[bay];
      for (const member of [-1, 1]) {
        const x = centreX + member * pitch * DESIGN.pairHalfPitch;
        const id = `column-${side}-${bay}-${member}`;
        bases.push(
          boxInstance(
            `${id}-base`,
            [x - radius, FLOOR_Y, columnZ - radius],
            [x + radius, baseTop, columnZ + radius],
            1,
          ),
        );
        shafts.push(shaftInstance(`${id}-shaft`, x, columnZ, radius, baseTop, capitalBottom, 1));
      }

      /*
       * One joined capital per column pair (review finding R5): the paired
       * columns share a single cap block spanning both shafts plus the
       * capitalRadius overhang each side, so no two exported capital faces
       * overlap in the same plane.
       */
      const capRadius = radius * DESIGN.capitalRadius;
      const capHalf = pitch * DESIGN.pairHalfPitch + capRadius;
      capitals.push(
        boxInstance(
          `column-capital-${side}-${bay}`,
          [centreX - capHalf, capitalBottom, columnZ - capRadius],
          [centreX + capHalf, orderTop, columnZ + capRadius],
          2,
        ),
      );

      const tierCentres = [DESIGN.lowerWindowCentre, DESIGN.upperWindowCentre];
      for (let tier = 0; tier < CONSTANTS.WINDOW_TIERS.value; tier += 1) {
        const y = FLOOR_Y + height * tierCentres[tier];
        const halfW = (pitch * DESIGN.windowWidthPitch) / 2;
        const halfH = (height * DESIGN.windowHeight) / 2;
        const z = AXIS_Z + side * (W / 2 - inset);
        const vertices = [
          [centreX - halfW, y - halfH, z],
          [centreX + halfW, y - halfH, z],
          [centreX + halfW, y + halfH, z],
          [centreX - halfW, y + halfH, z],
        ];
        if (side > 0) vertices.reverse();
        windows.push(plateInstance(`window-${side}-${bay}-${tier}`, vertices, 3));
      }
    }

    const innerZ = AXIS_Z + side * W * DESIGN.balconyInnerWidth;
    const outerZ = AXIS_Z + (side * W) / 2;
    const lowZ = Math.min(innerZ, outerZ);
    const highZ = -Math.min(-innerZ, -outerZ);
    const deckY = FLOOR_Y + height * DESIGN.balconyHeight;
    const deckTop = deckY + height * DESIGN.balconyThickness;
    balconies.push(boxInstance(`balcony-${side}`, [X0, deckY, lowZ], [x1, deckTop, highZ], 4));
    const railHalf = BALUSTRADE.railWidth / 2;
    const railHeight = height * BALUSTRADE.railHeightFraction;
    const railTop = deckTop + height * DESIGN.railingHeight;
    railings.push(
      boxInstance(
        `balcony-baserail-${side}`,
        [X0, deckTop, innerZ - railHalf],
        [x1, deckTop + railHeight, innerZ + railHalf],
        BALUSTRADE.slot,
      ),
      boxInstance(
        `balcony-handrail-${side}`,
        [X0, railTop - railHeight, innerZ - railHalf],
        [x1, railTop, innerZ + railHalf],
        BALUSTRADE.slot,
      ),
    );
  }

  classes.push(elementClass('column-bases', 'DESIGN', bases));
  classes.push(elementClass('column-shafts', 'DESIGN', shafts));
  classes.push(elementClass('column-capitals', 'DETAIL', capitals));
  classes.push(elementClass('windows', 'A', windows));
  // [E] the stage-2 class pushes (the glazing derives from windows in law order): the
  // census emitter copies licence / censusStatus / caps into the row's flags; 17 slots =
  // 17 merged meshes <= the law cap of 24.
  {
    const cull = { backfaceCull: 'eye-plane' };
    // The law's instance shape: one object per fixture / pane carrying its faces
    // (instancesOf maps the raw faces through makeFace; the committed census, the lm
    // chart plan and the builder read instance.faces).
    const chandeliers = CHANDELIER.bays.map((b, k) => ({
      id: `chandelier-${k}`,
      faces: instancesOf(chandelier(k, chandelierX(b)), cull),
    }));
    classes.push(
      elementClass('chandeliers', 'F', chandeliers, {
        licence: CHANDELIER_LICENCE,
        backfaceCull: 'eye-plane',
        censusStatus: 'provisional',
        // The borrowed-cells mode (rg-f5): every face adopts its host face's lightmap
        // cell; the chart plan carries no patches for this class.
        lightmap: 'adopted',
        lightmapHost: 'ceiling',
        islandClass: CHANDELIER_ISLAND_CLASS,
        caps: { drawnTriangles: 9000, draws: 2 },
      }),
    );
    const glazing = windows.map((w) => ({
      id: w.id,
      faces: instancesOf(glazingBars(w.id, w.vertices), cull),
    }));
    classes.push(
      elementClass('glazing-bars', 'A', glazing, {
        formSource: 'DETAIL',
        backfaceCull: 'eye-plane',
        lightmap: 'adopted',
        lightmapHost: 'walls',
        islandClass: 'adopted host cells (rg-f5 pattern); no atlas cells of their own',
        caps: { drawnTriangles: 2500, draws: 0 },
      }),
    );
  }
  classes.push(elementClass('balconies', 'I', balconies));
  classes.push(elementClass('balcony-rails', 'I', railings));
  {
    const postPitch = L / BALUSTRADE.postsPerSide;
    const postHalf = BALUSTRADE.postWidth / 2;
    const deckTop = FLOOR_Y + height * (DESIGN.balconyHeight + DESIGN.balconyThickness);
    const yBase1 = deckTop + height * BALUSTRADE.railHeightFraction;
    const yHand0 = deckTop + height * DESIGN.railingHeight - height * BALUSTRADE.railHeightFraction;
    const posts = [-1, 1]
      .flatMap((side) => {
        const innerZ = AXIS_Z + side * W * DESIGN.balconyInnerWidth;
        return Array.from({ length: BALUSTRADE.postsPerSide }, (_, k) => {
          const x = X0 + (k + 0.5) * postPitch;
          return boxInstance(
            `baluster-${side}-${k}`,
            [x - postHalf, yBase1, innerZ - postHalf],
            [x + postHalf, yHand0, innerZ + postHalf],
            BALUSTRADE.slot,
          );
        });
      })
      .map((box) => ({
        ...box,
        faces: instancesOf(box.faces, { backfaceCull: 'eye-plane' }),
      }));
    classes.push(
      elementClass('balusters', 'I', posts, {
        licence: BALUSTRADE.licence,
        formSource: 'DETAIL',
        backfaceCull: 'eye-plane',
        censusStatus: 'provisional',
        lightmap: 'adopted',
        lightmapHost: 'balcony-rails',
        islandClass: 'adopted host cells (rg-f5 pattern); no atlas cells of their own',
        caps: { drawnTriangles: 4000, draws: 0 },
      }),
    );
  }
  /*
   * The ornament plate instance is constructed HERE, before the ceiling-ribs emit
   * below: the ribs' omission filter keys on THIS emitted instance's xz rect (the
   * design's no-constant rule), and the ceiling-ornament class pushes the same
   * object further down. The metre constants are the ornament block's own.
   */
  const ornamentX0 = X0 + pitch / 4;
  const ornamentX1 = x1 - pitch / 4;
  const ornamentZ0 = z0 + W / 5;
  const ornamentZ1 = z1 - W / 5;
  const ceilingOrnamentPlate = plateInstance(
    'ceiling-ornament',
    [
      [ornamentX0, CEILING_Y - inset, ornamentZ1],
      [ornamentX0, CEILING_Y - inset, ornamentZ0],
      [ornamentX1, CEILING_Y - inset, ornamentZ0],
      [ornamentX1, CEILING_Y - inset, ornamentZ1],
    ],
    8,
  );
  {
    const dC = W * CORNICE.crown.depthWidth;
    const dB = W * CORNICE.bed.depthWidth;
    const yTop = CEILING_Y;
    const yMid = CEILING_Y - height * CORNICE.crown.heightFraction;
    const yBot = CEILING_Y - height * CORNICE.bottomFraction;
    const windowHead = FLOOR_Y + height * (DESIGN.upperWindowCentre + DESIGN.windowHeight / 2);
    if (yBot - windowHead < CORNICE.windowHeadClearanceMin) {
      refuse('cornice crowds the upper window heads');
    }
    const ring = [
      boxInstance('cornice-crown-south', [X0, yMid, z0], [x1, yTop, z0 + dC], CORNICE.slot),
      boxInstance('cornice-crown-north', [X0, yMid, z1 - dC], [x1, yTop, z1], CORNICE.slot),
      boxInstance(
        'cornice-crown-west',
        [X0, yMid, z0 + dC],
        [X0 + dC, yTop, z1 - dC],
        CORNICE.slot,
      ),
      boxInstance(
        'cornice-crown-east',
        [x1 - dC, yMid, z0 + dC],
        [x1, yTop, z1 - dC],
        CORNICE.slot,
      ),
      boxInstance('cornice-bed-south', [X0, yBot, z0], [x1, yMid, z0 + dB], CORNICE.slot),
      boxInstance('cornice-bed-north', [X0, yBot, z1 - dB], [x1, yMid, z1], CORNICE.slot),
      boxInstance('cornice-bed-west', [X0, yBot, z0 + dB], [X0 + dB, yMid, z1 - dB], CORNICE.slot),
      boxInstance('cornice-bed-east', [x1 - dB, yBot, z0 + dB], [x1, yMid, z1 - dB], CORNICE.slot),
    ].map((box) => ({ ...box, faces: instancesOf(box.faces, { backfaceCull: 'eye-plane' }) }));
    classes.push(
      elementClass('cornice', 'L', ring, {
        licence: CORNICE.licence,
        formSource: 'DETAIL',
        backfaceCull: 'eye-plane',
        censusStatus: 'provisional',
        caps: { drawnTriangles: 400, draws: 0 },
      }),
    );
  }

  /*
   * AL-SG-8 (115-ceiling-ribs-ruling): the crown's section carried across the
   * ceiling. The original 35-candidate grid (2 long ribs + 11 bay lines × 3
   * segments) filtered against the EMITTED ornament plate's xz rect — the hoisted
   * plate instance above is the object the ceiling-ornament class pushes; no
   * constant stands in for P. A candidate emits only if it stands >= 0.5 m clear
   * of P in plan (at least one axis); a long rib not clear in z splits 0.5 m
   * clear of P in x. The rungs' bay lines are the midpoints of CONSECUTIVE
   * entries of the emitted stations array — never a re-derived uniform grid.
   */
  {
    const rh = (W * CEILING_RIBS.widthWidth) / 2;
    const dC = W * CORNICE.crown.depthWidth;
    const yS = CEILING_Y - CEILING_RIBS.depth;
    const yT = CEILING_Y;
    if (Math.abs(yS - (CEILING_Y - height * CORNICE.crown.heightFraction)) > 1e-9)
      refuse('ceiling-ribs: the soffit is not the crown/bed junction');
    const xF0 = X0 + dC;
    const xF1 = x1 - dC;
    const zF0 = z0 + dC;
    const zF1 = z1 - dC;
    const zGs = AXIS_Z - W * DESIGN.balconyInnerWidth;
    const zGn = AXIS_Z + W * DESIGN.balconyInnerWidth;
    const pv = ceilingOrnamentPlate.vertices;
    const P = {
      x0: Math.min(...pv.map((v) => v[0])),
      x1: Math.max(...pv.map((v) => v[0])),
      z0: Math.min(...pv.map((v) => v[2])),
      z1: Math.max(...pv.map((v) => v[2])),
    };
    // axisClear: the candidate's [a0, a1] stands >= plateClearance clear of P's
    // [p0, p1] on this axis (no touch, no overlap within the band).
    const axisClear = (a0, a1, p0, p1) =>
      a1 < p0 - CEILING_RIBS.plateClearance + 1e-9 || a0 > p1 + CEILING_RIBS.plateClearance - 1e-9;
    const candidates = [];
    for (const [side, zG] of [
      ['s', zGs],
      ['n', zGn],
    ]) {
      const z0g = zG - rh;
      const z1g = zG + rh;
      if (axisClear(z0g, z1g, P.z0, P.z1)) {
        candidates.push({ id: `rib-long-${side}`, min: [xF0, yS, z0g], max: [xF1, yT, z1g] });
      } else {
        // split 0.5 m clear of P in x; retain positive-length in-field pieces.
        const gap0 = P.x0 - CEILING_RIBS.plateClearance;
        const gap1 = P.x1 + CEILING_RIBS.plateClearance;
        const westEnd = Math.min(gap0, xF1);
        if (westEnd - xF0 > 1e-9)
          candidates.push({
            id: `rib-long-${side}-w`,
            min: [xF0, yS, z0g],
            max: [westEnd, yT, z1g],
          });
        const eastStart = Math.max(gap1, xF0);
        if (xF1 - eastStart > 1e-9)
          candidates.push({
            id: `rib-long-${side}-e`,
            min: [eastStart, yS, z0g],
            max: [xF1, yT, z1g],
          });
      }
    }
    for (let k = 1; k < stations.length; k += 1) {
      const bk = (stations[k - 1] + stations[k]) / 2;
      const nn = String(k).padStart(2, '0');
      const x0r = bk - rh;
      const x1r = bk + rh;
      for (const [name, za, zb] of [
        ['s', zF0, zGs - rh],
        ['nave', zGs + rh, zGn - rh],
        ['n', zGn + rh, zF1],
      ]) {
        if (zb - za <= 1e-9) continue;
        if (!(axisClear(za, zb, P.z0, P.z1) || axisClear(x0r, x1r, P.x0, P.x1))) continue;
        candidates.push({ id: `rung-${name}-${nn}`, min: [x0r, yS, za], max: [x1r, yT, zb] });
      }
    }
    // The FACES rule: drop the +y face (against the ceiling plane) and every face
    // lying on a butt plane (the long ribs' ±x end-crown faces; the rungs' ±z
    // faces at the crowns and the long ribs). The box face ids name their planes;
    // each dropped face's plane identity is asserted below, so the id filter and
    // the geometry cannot drift apart.
    const dropSide = (faceId, instanceId) => {
      const side = faceId.slice(faceId.lastIndexOf('/') + 1);
      if (side === 'top') return true;
      if (instanceId.startsWith('rib-long-')) return side === 'east' || side === 'west';
      return side === 'north' || side === 'south';
    };
    const instances = candidates.map((cand) => {
      const box = boxInstance(cand.id, cand.min, cand.max, CEILING_RIBS.slot);
      const planeOf = (side) => {
        if (side === 'top') return [1, yT];
        if (side === 'bottom') return [1, yS];
        if (side === 'west') return [0, cand.min[0]];
        if (side === 'east') return [0, cand.max[0]];
        if (side === 'south') return [2, cand.min[2]];
        if (side === 'north') return [2, cand.max[2]];
        return null;
      };
      for (const fc of box.faces) {
        const side = fc.id.slice(fc.id.lastIndexOf('/') + 1);
        const plane = planeOf(side);
        if (!plane) refuse(`ceiling-ribs: ${fc.id} has no plane mapping`);
        const [axis, val] = plane;
        if (!fc.vertices.every((v) => Math.abs(v[axis] - val) <= 1e-9))
          refuse(`ceiling-ribs: ${fc.id} does not lie on its ${side} plane`);
      }
      return {
        ...box,
        faces: instancesOf(
          box.faces.filter((fc) => !dropSide(fc.id, cand.id)),
          { backfaceCull: 'eye-plane' },
        ),
      };
    });
    classes.push(
      elementClass('ceiling-ribs', 'L', instances, {
        licence: CEILING_RIBS.licence,
        formSource: 'design AL-SG-8 (crown section carried; L reading unconfirmed)',
        backfaceCull: 'eye-plane',
        censusStatus: 'provisional',
        lightmap: 'adopted',
        lightmapHost: 'ceiling',
        islandClass: 'adopted host cells (rg-f5 pattern); no atlas cells of their own',
        caps: { drawnTriangles: 288, draws: 0 },
      }),
    );
  }

  /*
   * Throne-place proportions are deliberately schematic DESIGN dimensions:
   * three diminishing dais steps; seat at +45; canopy behind it at +46.
   * These fractions never purport to measure the historical throne.
   */
  const throneX = X0 + 45;
  const stepHeight = height / 50;
  const dais = [];
  for (let step = 0; step < 3; step += 1) {
    const halfLength = L / 24 - (step * L) / 240;
    const halfWidth = W / 6 - (step * W) / 60;
    const id = `dais-${step}`;
    const instance = boxInstance(
      id,
      [throneX - halfLength, FLOOR_Y + step * stepHeight, AXIS_Z - halfWidth],
      [throneX + halfLength, FLOOR_Y + (step + 1) * stepHeight, AXIS_Z + halfWidth],
      10,
    );
    // AL-SG-4 / 92: per-face dressing, not overlay geometry. Keep the
    // original vertices, tessellation, witnesses and AABB; only six slots
    // across the three instances change. The 5 mm overlay remains fallback.
    dais.push({
      ...instance,
      faces: instance.faces.map((fc) =>
        fc.id === `${id}/top` || fc.id === `${id}/west` ? { ...fc, materialSlot: 11 } : fc,
      ),
    });
  }
  classes.push(elementClass('throne-dais', 'G', dais));

  const seatY = FLOOR_Y + 3 * stepHeight;
  // AL-SG-4 / 91: furniture-metre offsets, not hall fractions. The
  // frozen form puts the arms on the seat and frames the cloth back with
  // gilt stiles. Keep the existing class/source and the seat instance id.
  // No adopted-lightmap override: every new face follows the class default.
  const chair = (id, x0, x1, y0, y1, z0, z1, slot) =>
    boxInstance(
      id,
      [throneX + x0, seatY + y0, AXIS_Z + z0],
      [throneX + x1, seatY + y1, AXIS_Z + z1],
      slot,
    );
  classes.push(
    elementClass('throne-seat', 'G', [
      chair('seat', -0.2, 0.7, 0, 0.55, -0.6, 0.6, 12),
      chair('cushion', -0.15, 0.5, 0.55, 0.65, -0.5, 0.5, 11),
      chair('arm--1', -0.15, 0.5, 0.55, 1.15, -0.6, -0.5, 12),
      chair('arm-1', -0.15, 0.5, 0.55, 1.15, 0.5, 0.6, 12),
      chair('back', 0.5, 0.7, 0.55, 1.9, -0.5, 0.5, 11),
      chair('stile--1', 0.5, 0.7, 0.55, 1.9, -0.6, -0.5, 12),
      chair('stile-1', 0.5, 0.7, 0.55, 1.9, 0.5, 0.6, 12),
      chair('crest', 0.48, 0.72, 1.9, 2, -0.62, 0.62, 12),
    ]),
  );

  /*
   * The dais standards (AL-SG-3, the round-27 choice wired mechanically): one
   * candle standard per dais long side, built from the law's own primitives —
   * the plinth and its cap on the throne-stone slot, the stem, pan and candles
   * on the chandelier-gilt slot, and the chandelier's own flame chips (slot 16)
   * called verbatim through pyramidFaces with the base translated to the candle
   * top. The chip is the unchanged 0.12-tall primitive (CHANDELIER.flame.height),
   * so it occupies 12.90–13.02: the choice's 13.00 stop-clause is superseded by
   * the chip-fit amendment (the test envelope bound is 13.0333 = the eagle
   * plate's bottom edge 13.083333 minus 0.05); nothing is scaled. The instance's
   * min/max/position/size are computed from its actual face vertices — the pan
   * (r W/52) is wider than the plinth (W/56), so the instance envelope is the
   * pan's, not the plinth's.
   */
  const standardCull = { backfaceCull: 'eye-plane' };
  const standard = (side) => {
    const k = side < 0 ? 0 : 1;
    const id = `dais-standard-${k}`;
    const x = throneX - L / 24 - W / 32;
    const z = AXIS_Z + side * (W / 6 + W / 17);
    const parts = [
      boxInstance(
        `${id}/plinth`,
        [x - W / 56, FLOOR_Y, z - W / 56],
        [x + W / 56, FLOOR_Y + 0.5, z + W / 56],
        10,
      ),
      boxInstance(
        `${id}/plinth-cap`,
        [x - W / 76, FLOOR_Y + 0.5, z - W / 76],
        [x + W / 76, FLOOR_Y + 0.65, z + W / 76],
        10,
      ),
      shaftInstance(`${id}/stem`, x, z, W / 240, FLOOR_Y + 0.65, FLOOR_Y + 2.55, 15),
      shaftInstance(`${id}/pan`, x, z, W / 52, FLOOR_Y + 2.55, FLOOR_Y + 2.65, 15),
    ];
    const chips = [];
    for (let i = 0; i < 8; i += 1) {
      const angle = (i * Math.PI) / 4;
      const cx = x + 0.26 * Math.cos(angle);
      const cz = z + 0.26 * Math.sin(angle);
      parts.push(
        boxInstance(
          `${id}/candle-${i}`,
          [cx - 0.015, FLOOR_Y + 2.65, cz - 0.015],
          [cx + 0.015, FLOOR_Y + 2.9, cz + 0.015],
          15,
        ),
      );
      // The chandelier's own chip expression (law-artifact step 5): the same
      // pyramidFaces helper, half and height verbatim — only the id prefix and
      // the translated base change.
      chips.push(
        ...pyramidFaces(
          `${id}/candle-${i}/flame`,
          CHANDELIER.slot.flame,
          cx,
          FLOOR_Y + 2.9,
          cz,
          CHANDELIER.flame.half,
          CHANDELIER.flame.height,
        ),
      );
    }
    // Flatten: the part descriptors carry makeFace'd faces, the chips the
    // chandelier path's raw face() descriptors — the one makeFace constructor
    // re-runs over both with the eye-plane opts, carrying each face's OWN
    // tessellation through: instancesOf's fixed u=v=1 is exact for the
    // chandelier's 1x1 quads and would collapse the shafts' 96-strip sides,
    // which step 3 pins unchanged.
    const faces = [...parts.flatMap((part) => part.faces), ...chips].map((fc) => {
      const tess = fc.tessellation;
      const u = tess.kind === 'bilinear-grid' ? tess.u : 1;
      const v = tess.kind === 'bilinear-grid' ? tess.v : 1;
      return makeFace(fc.id, fc.vertices, fc.materialSlot, u, v, standardCull);
    });
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const all = [];
    for (const fc of faces) {
      for (const vertex of fc.vertices) {
        all.push(vertex);
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis], vertex[axis]);
          max[axis] = Math.max(max[axis], vertex[axis]);
        }
      }
    }
    return { id, position: centreOf(all), size: subtract(max, min), min, max, faces };
  };
  // The orchestrator's amendments: the class cap 3,000 → 3,500 (the real census
  // drawn 3,236 — the choice's 564-per-shaft estimate met DESIGN.shaftStrips 96)
  // and the lightmap host 'parquet' → 'floor' (the adopted-host resolver keys by
  // CLASS id, and the parquet floor's class id is 'floor').
  // Reply 5-reopen-thinker (2026-12-13): the optical envelope (head swept-witness)
  // witnessed four more faces into the export — dais-standard-0/stem/side-0 and
  // dais-standard-1/stem/side-6 (stop H3-H4#24), dais-standard-0/pan/side-0 and
  // dais-standard-1/pan/side-6 (stop H3-H4#25), +768 drawn (4 × 192) — the class's
  // drawn stands at 4,004 and the old 3,500 cap refused it; the cap is restated to
  // 4,500, the next 500-round above the witnessed figure, the same amendment
  // convention the 3,000 → 3,500 step used.
  const standardsClass = elementClass('dais-standards', 'F', [standard(-1), standard(+1)], {
    licence: 'AL-SG-3',
    backfaceCull: 'eye-plane',
    censusStatus: 'provisional',
    lightmap: 'adopted',
    lightmapHost: 'floor',
    caps: { drawnTriangles: 4500, draws: 0 },
  });
  // The emitted class order: immediately after 'chandeliers' (the artifact's
  // step-7 splice; constructed here, after throneX's initialization, so no
  // temporal-dead-zone reference).
  classes.splice(classes.findIndex((group) => group.id === 'chandeliers') + 1, 0, standardsClass);

  /*
   * The canopy is reshaped around the pinned gazes (review finding R3): the
   * crown is the H1 subject's height (THRONE_RISE), and the roof's front edge
   * is derived so the H4→RELIEF sightline clears the roof top by 0.1 m. The
   * back plate rises to the crown, the drapes hang from the front edge to the
   * roof underside, and the eagle plate sits clear beneath the roof. The
   * sightline itself is gated in validatePlan (segment vs every canopy box).
   */
  const RELIEF_X = X0 + 46.6;
  const RELIEF_Y = FLOOR_Y + 6.6;
  const canopyX = throneX + L / 47;
  const canopyHalf = W / 7;
  const crownY = THRONE_RISE[1];
  const reliefSlope = (RELIEF_Y - RAIL[4].position[1]) / (RELIEF_X - RAIL[4].position[0]);
  const canopyFrontX = RAIL[4].position[0] + (crownY + 0.1 - RAIL[4].position[1]) / reliefSlope;
  const roofBottom = crownY - height / 50;
  const clothWidth = W / 24;
  const canopy = [
    boxInstance(
      'canopy-roof',
      [canopyFrontX, roofBottom, AXIS_Z - canopyHalf],
      [canopyX, crownY, AXIS_Z + canopyHalf],
      12,
    ),
    verticalPlate(
      'canopy-back',
      canopyX,
      (seatY + crownY) / 2,
      AXIS_Z,
      2 * canopyHalf,
      crownY - seatY,
      11,
    ),
  ];
  for (const side of [-1, 1]) {
    const z = AXIS_Z + side * (canopyHalf - clothWidth / 2);
    canopy.push(
      boxInstance(
        `canopy-drape-${side}`,
        [canopyFrontX, seatY, z - clothWidth / 2],
        [canopyFrontX + inset, roofBottom, z + clothWidth / 2],
        11,
      ),
    );
  }
  // AL-SG-4 / 92: the drapes occupy the roof's front plane. Hang the
  // front cloth outside that plane and the returns outside the roof sides;
  // all contacts are face-to-face, without intersecting the drape heads.
  // The 0.04 gilt fringe is INCLUDED in the frozen 0.38 total drop.
  const valanceThickness = 0.03;
  const valanceHalf = canopyHalf + valanceThickness;
  canopy.push(
    boxInstance(
      'valance-front',
      [canopyFrontX - valanceThickness, roofBottom - 0.34, AXIS_Z - valanceHalf],
      [canopyFrontX, roofBottom, AXIS_Z + valanceHalf],
      11,
    ),
    boxInstance(
      'valance-fringe',
      [canopyFrontX - valanceThickness, roofBottom - 0.38, AXIS_Z - valanceHalf],
      [canopyFrontX, roofBottom - 0.34, AXIS_Z + valanceHalf],
      12,
    ),
  );
  for (const side of [-1, 1]) {
    const z0 = AXIS_Z + side * canopyHalf;
    const z1 = AXIS_Z + side * valanceHalf;
    canopy.push(
      boxInstance(
        `valance-side-${side}`,
        [canopyFrontX, roofBottom - 0.38, Math.min(z0, z1)],
        [canopyX, roofBottom, Math.max(z0, z1)],
        11,
      ),
    );
  }
  // No adopted cells: retain the canopy class's default lightmap path.
  classes.push(elementClass('canopy', 'G', canopy));
  classes.push(
    elementClass('eagle-plate', 'H', [
      verticalPlate(
        'eagle',
        canopyX - inset,
        FLOOR_Y + height * 0.35,
        AXIS_Z,
        W / 12,
        height / 12,
        // [B-concrete] 12 -> 14: the eagle-plate class (leaves the throne-gilt mesh; +1 draw)
        14,
      ),
    ]),
  );
  classes.push(
    elementClass(
      'relief-plate',
      'E',
      [verticalPlate('relief', RELIEF_X, RELIEF_Y, AXIS_Z, W / 5, height / 6, 13)],
      // [C-concrete] the relief class field, the settled string verbatim (law.json follows):
      { figureRuling: RELIEF_FIGURE_RULING },
    ),
  );

  {
    // AL-SG-6: lower order and niche; own cells unless the recorded atlas fallback fires.
    const wallX = x1;
    const deckY = FLOOR_Y + height * DESIGN.balconyHeight;
    const deckTop = deckY + height * DESIGN.balconyThickness;
    const pilasterHalf = radius,
      pilasterProud = W / 80;
    const capRadius = radius * DESIGN.capitalRadius;
    const pilasterCapHalf = capRadius;
    const pilasterCapProud = pilasterProud * DESIGN.capitalRadius;
    const nicheHalf = W / 5,
      reliefStandoff = W / 160;
    const nicheFaceX = RELIEF_X + reliefStandoff;
    const nicheTop = RELIEF_Y + height / 8;
    const nicheHeadOverhang = capRadius - radius;
    const nicheHeadTop = nicheTop + height * DESIGN.balconyThickness;
    const bandProud = W / 80;
    const pilasterZ = [nicheHalf + pilasterCapHalf, W * DESIGN.balconyInnerWidth - pilasterCapHalf];
    const order = [],
      niche = [];
    const wallBox = (id, min, max, slot) => {
      const box = boxInstance(id, min, max, slot);
      return { ...box, faces: instancesOf(box.faces, { backfaceCull: 'eye-plane' }) };
    };
    for (const s of [-1, 1]) {
      for (const k of [0, 1]) {
        const zc = AXIS_Z + s * pilasterZ[k];
        order.push(
          wallBox(
            `pilaster-${s}-${k}-plinth`,
            [wallX - pilasterCapProud, FLOOR_Y, zc - pilasterCapHalf],
            [wallX, baseTop, zc + pilasterCapHalf],
            10,
          ),
          wallBox(
            `pilaster-${s}-${k}-shaft`,
            [wallX - pilasterProud, baseTop, zc - pilasterHalf],
            [wallX, capitalBottom, zc + pilasterHalf],
            1,
          ),
          wallBox(
            `pilaster-${s}-${k}-capital`,
            [wallX - pilasterCapProud, capitalBottom, zc - pilasterCapHalf],
            [wallX, orderTop, zc + pilasterCapHalf],
            2,
          ),
        );
      }
      const ends = [s * nicheHalf, s * W * DESIGN.balconyInnerWidth];
      order.push(
        wallBox(
          `wall-band-${s}`,
          [wallX - bandProud, deckY, AXIS_Z + Math.min(...ends)],
          [wallX, deckTop, AXIS_Z + Math.max(...ends)],
          4,
        ),
      );
    }
    niche.push(
      wallBox(
        'niche-panel',
        [nicheFaceX, seatY, AXIS_Z - nicheHalf],
        [wallX, nicheTop, AXIS_Z + nicheHalf],
        10,
      ),
      wallBox(
        'niche-head',
        [nicheFaceX - nicheHeadOverhang, nicheTop, AXIS_Z - nicheHalf - nicheHeadOverhang],
        [wallX, nicheHeadTop, AXIS_Z + nicheHalf + nicheHeadOverhang],
        4,
      ),
    );
    const flags = { licence: 'AL-SG-6', backfaceCull: 'eye-plane', censusStatus: 'provisional' };
    classes.push(
      elementClass('throne-wall', 'C', order, {
        ...flags,
        caps: { drawnTriangles: 1200, draws: 0 },
      }),
    );
    classes.push(
      elementClass('throne-wall-niche', 'C', niche, {
        ...flags,
        caps: { drawnTriangles: 300, draws: 0 },
      }),
    );
  }

  /*
   * One shared ornament layout, two palettes; no state symbols in this drawing.
   * Inset one quarter-bay at each end and one fifth-width at each side.
   * The metre constants and the ceiling plate instance are constructed above the
   * cornice block (the ceiling-ribs filter keys on the plate instance); the
   * parquet plate below reuses the same consts.
   */
  classes.push(
    elementClass('ceiling-ornament', 'D', [ceilingOrnamentPlate], {
      drawing: 'shared-ornament',
      palette: 'gilt',
    }),
  );
  classes.push(
    elementClass(
      'parquet-ornament',
      'D',
      [
        plateInstance(
          'parquet-ornament',
          [
            [ornamentX0, FLOOR_Y + inset, ornamentZ0],
            [ornamentX0, FLOOR_Y + inset, ornamentZ1],
            [ornamentX1, FLOOR_Y + inset, ornamentZ1],
            [ornamentX1, FLOOR_Y + inset, ornamentZ0],
          ],
          9,
        ),
      ],
      { drawing: 'shared-ornament', palette: 'parquet' },
    ),
  );

  /*
   * The chandeliers class is pushed in the stage-2 [E] block above (the deferred empty
   * placeholder retired once CHANDELIER_COUNT settled under licence AL-SG-2).
   */

  const law = {
    schema: 'st-george-law-1',
    sources: SOURCES,
    constants: CONSTANTS,
    frame: FRAME,
    design: DESIGN,
    box: { min: [X0, FLOOR_Y, z0], max: [x1, CEILING_Y, z1] },
    grid,
    rail: RAIL,
    visibilityRule: {
      source: 'ANGLES',
      rule:
        'the optical envelope: a face exports when a swept eye front-faces it and the ' +
        "face's angular image meets the eye's margined picture rectangle — exactly per edge by quadratic t-intervals, or by the four corner rays when the face contains the whole slice",
      envelope: {
        module: 'tools/st-george/optical-envelope.mjs (head picture-envelope)',
        cameraHalfVfovDeg: CAMERA_HALF_VFOV_DEG,
        viewport: SUPPORTED_VIEWPORT,
        yawRows:
          'the base-aim hull ± the stop yaw row, flared by the frustum yaw flare at the reachable axis-pitch ends',
        pitchRows:
          'the exact frustum pitch extents at the reachable axis-pitch ends, corner sag included',
      },
      betweenSamples:
        'per-face sound margins: yaw atan(halfStep / perpendicular distance to the sweep line), pitch atan(halfStep / eye-to-plane distance)',
      samples: 'polygon arithmetic centre, then ordered vertices',
      eyes: `the swept H0–H4 eye path: ${RAIL_SWEEP_EYES.length} samples at ${RAIL_SWEEP_STEP_M} m, the look limits the componentwise endpoint rows between stops`,
      occlusion: 'not tested; conservative export is allowed',
    },
    materialSlots: materialSlots(),
    classes,
    lighting: {
      atlasSize: DESIGN.atlasSize,
      states: ['day', 'dusk', 'nightChandeliers'],
      probes: ['dusk'],
      lmChart: lmChartPlan(classes),
      source: 'BUDGET',
    },
    caps: CAPS,
  };
  validatePlan(law);
  return law;
}

/*
 * The lightmap chart plan (the builder's packer reads this block from law.json).
 * Patches are the faces' in-plane metre rectangles (u = the longest loop edge,
 * v = normal × u — the military-gallery ArchChart rule); each placed patch
 * carries the pad on every side. The canvas is bisected in METRES until the
 * placed demand fits the occupancy share, so the chart's normalized UVs are
 * identical at the 1024² shell bake and the 2048² final bake — the glb built
 * once never re-packs. The densities are the canvas's px/m at each resolution.
 */
const LM_PAD_PX = 2;
const LM_MIN_PX = 8;
const CHART_OCCUPANCY = 0.72;

function patchExtents(vertices, normal) {
  let u = subtract(vertices[1], vertices[0]);
  let longest = 0;
  for (let i = 0; i < vertices.length; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const edge = subtract(b, a);
    const length = Math.sqrt(dot(edge, edge));
    if (length > longest) {
      longest = length;
      u = edge.map((value) => value / length);
    }
  }
  const v = cross(normal, u);
  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const vertex of vertices) {
    const du = dot(vertex, u);
    const dv = dot(vertex, v);
    uMin = Math.min(uMin, du);
    uMax = Math.max(uMax, du);
    vMin = Math.min(vMin, dv);
    vMax = Math.max(vMax, dv);
  }
  return { wM: uMax - uMin, hM: vMax - vMin };
}

function placedDemand(patches, canvasM, res) {
  // The pad and the min-clamp are pixel constants; in metres they scale with
  // canvas/res. The SHELL resolution carries the larger metre-pads, so the
  // bisection runs against it and the final bake's pads shrink inside the
  // same layout.
  const padM = (LM_PAD_PX * canvasM) / res;
  const minM = (LM_MIN_PX * canvasM) / res;
  let total = 0;
  for (const patch of patches) {
    const w = Math.max(patch.wM, minM) + 2 * padM;
    const h = Math.max(patch.hM, minM) + 2 * padM;
    total += w * h;
  }
  return total;
}

function lmChartPlan(classes) {
  const patches = [];
  let totalArea = 0;
  for (const group of classes) {
    // The adopted classes (rg-f5) borrow their host faces' lightmap cells: no atlas
    // patches of their own, no area in the chart's demand — the bisection never sees
    // them (their per-face micro-patches at the pad floor would explode the demand).
    if (group.lightmap === 'adopted') continue;
    for (const instance of group.instances) {
      for (const face of instance.faces) {
        const extents = patchExtents(face.vertices, face.normal);
        patches.push(extents);
        totalArea += face.area;
      }
    }
  }
  // Bisection on the canvas against the shell resolution's demand: the placed
  // demand (patches + pads + the min clamp) must fit the occupancy share.
  // 60 fixed iterations, no tolerance fuzz — byte-stable.
  let lo = 1;
  let hi = 400;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (placedDemand(patches, mid, DESIGN.shellAtlasSize) <= CHART_OCCUPANCY * mid * mid) hi = mid;
    else lo = mid;
  }
  const canvasM = hi;
  return {
    canvasM,
    padPx: LM_PAD_PX,
    minPx: LM_MIN_PX,
    occupancy: CHART_OCCUPANCY,
    patchCount: patches.length,
    totalPatchArea: totalArea,
    shellRes: DESIGN.shellAtlasSize,
    finalRes: DESIGN.atlasSize,
    densityShellPxPerM: DESIGN.shellAtlasSize / canvasM,
    densityFinalPxPerM: DESIGN.atlasSize / canvasM,
  };
}

/*
 * Exact segment-vs-AABB slab test: both parameters of the entry/exit span per
 * axis, intersected. Returns true when the open segment crosses the box.
 */
export function segmentHitsBox(from, to, min, max) {
  let lo = 0;
  let hi = 1;
  for (let axis = 0; axis < 3; axis += 1) {
    const direction = to[axis] - from[axis];
    if (direction === 0) {
      if (from[axis] < min[axis] || from[axis] > max[axis]) return false;
      continue;
    }
    const t0 = (min[axis] - from[axis]) / direction;
    const t1 = (max[axis] - from[axis]) / direction;
    lo = Math.max(lo, Math.min(t0, t1));
    hi = Math.min(hi, Math.max(t0, t1));
    if (lo > hi) return false;
  }
  return lo < hi;
}

export function instanceAabb(instance) {
  if (instance.min && instance.max) return { min: instance.min, max: instance.max };
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const face of instance.faces) {
    for (const vertex of face.vertices) {
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], vertex[axis]);
        max[axis] = Math.max(max[axis], vertex[axis]);
      }
    }
  }
  return { min, max };
}

export function validatePlan(law) {
  for (const group of law.classes) {
    if (!SOURCES[group.source]) refuse(`${group.id} has no source row`);
    for (const instance of group.instances) {
      for (const face of instance.faces) {
        if (face.vertices.length < 3) refuse(`face ${face.id} has too few vertices`);
        for (const vertex of face.vertices) {
          for (let axis = 0; axis < 3; axis += 1) {
            const value = vertex[axis];
            if (!Number.isFinite(value)) refuse(`face ${face.id} has a non-finite vertex`);
            if (value < FRAME.bounds.min[axis] || value > FRAME.bounds.max[axis]) {
              refuse(`face ${face.id} leaves contract bounds`);
            }
          }
        }
        if (!(face.area > 0)) refuse(`face ${face.id} has no area`);
        if (face.visibility === 'exported' && !seenFromRail(face)) {
          refuse(`face ${face.id} is exported without a rail witness`);
        }
        if (!law.materialSlots.some((slot) => slot.slot === face.materialSlot)) {
          refuse(`face ${face.id} has no material slot`);
        }
      }
    }
  }
  // The pinned subject sightlines (review finding R3): for every stop whose
  // subject lies beyond the canopy, the gaze segment must clear the canopy.
  const canopy = law.classes.find((group) => group.id === 'canopy');
  if (canopy !== undefined) {
    const canopyBoxes = canopy.instances.map(instanceAabb);
    for (const stop of law.rail) {
      if (stop.subject[0] <= canopyBoxes[0].max[0]) continue;
      for (const box of canopyBoxes) {
        if (segmentHitsBox(stop.position, stop.subject, box.min, box.max)) {
          refuse(
            `the ${stop.id}→subject sightline crosses canopy ${canopy.instances[canopyBoxes.indexOf(box)].id}`,
          );
        }
      }
    }
  }
}

export function buildCensus(law = buildLaw()) {
  validatePlan(law);
  let exportedArea = 0;
  for (const group of law.classes) {
    for (const instance of group.instances) {
      for (const face of instance.faces) {
        if (face.visibility === 'exported') exportedArea += face.area;
      }
    }
  }
  // The chart's real densities come from the law's bisected canvas (the whole
  // patch demand, pads included) — the same numbers the builder packs with.
  const chart = law.lighting.lmChart;
  const activeSlots = new Set();
  const rows = law.classes.map((group) => {
    let drawn = 0;
    let bakeOnly = 0;
    let exportedFaces = 0;
    let bakeOnlyFaces = 0;
    const slots = new Set();
    for (const instance of group.instances) {
      for (const face of instance.faces) {
        slots.add(face.materialSlot);
        if (face.visibility === 'exported') {
          drawn += face.triangles;
          exportedFaces += 1;
          activeSlots.add(face.materialSlot);
        } else {
          bakeOnly += face.triangles;
          bakeOnlyFaces += 1;
        }
      }
    }
    return {
      id: group.id,
      count: group.count,
      placedCount: group.instances.length,
      triangles: {
        drawn,
        unique: drawn,
        bakeOnly,
        basis: 'no instancing credit; explicit patch tessellation',
      },
      materialSlots: [...slots].sort((a, b) => a - b),
      visibility: exportedFaces === 0 ? 'bake-only' : bakeOnlyFaces === 0 ? 'exported' : 'mixed',
      exportedFaces,
      bakeOnlyFaces,
      lightmap: {
        // The adopted classes' rows carry the borrowed truth: no atlas cells of their
        // own, the host class named, no own texel density (they sample the host cells
        // at the host's density).
        ...(group.lightmap === 'adopted' ? { adopted: true, host: group.lightmapHost } : {}),
        islandClass:
          group.islandClass === undefined
            ? 'one planar patch; packed by later bake stage'
            : group.islandClass,
        texelsPerMetreFinal:
          exportedFaces === 0 || group.lightmap === 'adopted' ? 0 : chart.densityFinalPxPerM,
        texelsPerMetreShell:
          exportedFaces === 0 || group.lightmap === 'adopted' ? 0 : chart.densityShellPxPerM,
      },
      flags: {
        bands: 'pending-three-state-bake',
        ghostSplit: 'pending-three-state-bake',
        deadCells: 'pending-atlas-pack',
        junctionRelief: 'pending-three-state-bake',
        winding: 'checked-from-ordered-vertices',
        paneOrientation:
          group.id === 'windows' ? 'inward-plan-normals; pending-glb-check' : 'not-applicable',
        encoderParity: 'pending-encoder',
        UNSOURCED: group.count === null,
        // The stage-2 classes' own extra rows copy into the flags verbatim (licence /
        // censusStatus / caps); classes without them emit no key.
        ...(group.licence === undefined ? {} : { licence: group.licence }),
        ...(group.censusStatus === undefined ? {} : { census: group.censusStatus }),
        ...(group.caps === undefined ? {} : { caps: group.caps }),
      },
    };
  });

  let triangles = 0;
  let uniqueTriangles = 0;
  let bakeOnlyTriangles = 0;
  for (const row of rows) {
    triangles += row.triangles.drawn;
    uniqueTriangles += row.triangles.unique;
    bakeOnlyTriangles += row.triangles.bakeOnly;
  }

  // Three states, three plates, one probe: compressed-byte reservations only.
  const textureBytes =
    law.lighting.states.length * DESIGN.lightmapBytesPerState +
    3 * DESIGN.plateBytesEach +
    DESIGN.probeBytes;
  const geometryBytes = uniqueTriangles * DESIGN.geometryBytesPerDrawnTriangle;
  const payloadBytes = textureBytes + geometryBytes + DESIGN.containerBytes;
  const totals = {
    triangles,
    uniqueTriangles,
    bakeOnlyTriangles,
    draws: activeSlots.size,
    textureBytes,
    payloadBytes,
  };
  /*
   * The admission fractions (reply 5-reopen-thinker, 2026-12-13): the optical
   * envelope (head swept-witness) certified 62,474 drawn plan triangles, which
   * the old 85 % × 70,000 = 59,500 gate refused — the plan-triangle gate moves
   * to 63,000 = 90 % × 70,000, admitting the whole envelope and still binding
   * every future admission beyond it (526 triangles of headroom; any geometry
   * that would cross 63,000 comes back to the thinker). Every other cap keeps
   * the record's 85 % admission fraction (R1), as do the subcaps below.
   */
  const CAP_FRACTIONS = {
    triangles: 0.9,
    draws: 0.85,
    textureBytes: 0.85,
    payloadBytes: 0.85,
  };
  for (const [metric, cap] of Object.entries(CAPS)) {
    const fraction = CAP_FRACTIONS[metric] ?? 0.85;
    if (totals[metric] > cap * fraction) {
      refuse(
        `census ${metric} = ${totals[metric]} exceeds ${Math.round(fraction * 100)} % of cap ${cap}`,
      );
    }
  }
  // The record's texture subcaps gate at the same admission fraction (R1).
  const reservations = {
    lightmaps: law.lighting.states.length * DESIGN.lightmapBytesPerState,
    plates: 3 * DESIGN.plateBytesEach,
    probe: DESIGN.probeBytes,
  };
  for (const [metric, cap] of Object.entries(SUBCAPS)) {
    if (metric === 'source') continue;
    if (reservations[metric] > cap * 0.85) {
      refuse(
        `census reservation ${metric} = ${reservations[metric]} exceeds 85 % of subcap ${cap}`,
      );
    }
  }
  const shellScale = DESIGN.shellAtlasSize / DESIGN.atlasSize;
  return {
    schema: 'st-george-census-1',
    source: 'BUDGET',
    status: 'plan estimates, not measured GLB/KTX2 or decoded resource costs',
    drawRule: 'merge exported patches by material slot; no per-instance draws',
    rows,
    totals,
    caps: CAPS,
    subcaps: SUBCAPS,
    // The binding maximum of the admission fractions above: 90 % (the plan-triangle
    // gate's, reply 5-reopen-thinker); every other cap gates at 85 % (R1).
    maximumCapFraction: 0.9,
    capFractions: { ...CAP_FRACTIONS },
    textureReservations: reservations,
    lightmap: {
      exportedArea,
      totalPatchArea: chart.totalPatchArea,
      patchCount: chart.patchCount,
      canvasM: chart.canvasM,
      finalAtlasSize: DESIGN.atlasSize,
      shellAtlasSize: DESIGN.shellAtlasSize,
      texelsPerMetreFinal: chart.densityFinalPxPerM,
      texelsPerMetreShell: chart.densityShellPxPerM,
      shellScale,
    },
    deferred: [
      'Chandelier count and instances remain unsourced and absent.',
      'Actual compressed bytes and decoded costs require later asset gates.',
      'Atlas packability and all bake/encoder failure classes require later gates.',
      'Relief rider requires the deferred figure ruling.',
      'The 8.5 mm canopy-drape returns sit at the chart min-px floor: a specific minimum-island check for the step-2 packer.',
    ],
  };
}

export function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeysDeep(value[key]);
    }
    return sorted;
  }
  return value;
}

export function serializeLaw(law) {
  return `${JSON.stringify(sortKeysDeep(law), null, 2)}\n`;
}

export function serializeCensus(census) {
  return `${JSON.stringify(sortKeysDeep(census), null, 2)}\n`;
}
