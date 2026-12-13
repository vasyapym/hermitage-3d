/**
 * DEC-037 — the Alexander Column on the Palace Square (post-1834). The pure half: constants and
 * laws only — no three, no DOM, no clock (the throat precedent). tests/column.test.ts scans it.
 *
 * SOURCED (wiki-ru «Александровская колонна», «Характеристики»): total 47.5 m; plinth (цоколь)
 * 3.9 m on 6.3 × 6.3 m; pedestal 4.25 m; reliefs 5.24 × 3.1 m; shaft 25.6 m, Ø 3.66 → 3.15 m;
 * angel 4.26 m; cross 6.4 m; fence 16.5 × 16.5 × 1.5 m. On the gate axis, «в центре Дворцовой
 * площади» (wiki-ru «Дворцовая площадь»).
 * DECLARED (docs/artistic-license.md): the 96.5 m plan distance, the pedestal width, the plinth
 * step insets, the capital / angel-pedestal / figure allocation, the two tuning colours.
 */
import type { SourceKey } from '../content/facade-spec';

export type Rgb = readonly [number, number, number];

export const COLUMN_SOURCE: SourceKey = 'wiki-ru';

/** The era the exterior commits to (DEC-037); the ATTRIBUTIONS line cites it. */
export const COLUMN_ERA = 'post-1834';

/** The facade's outer face: PALACE.halfDepth 87.5 + protrude 6 (main.ts). */
export const FACADE_OUTER_FACE_Z = 87.5 + 6;
/** DECLARED: the plan distance south of the outer face, on the gate axis. */
export const COLUMN_PLAN_DISTANCE_M = 96.5;
export const COLUMN_X = 0;
export const COLUMN_Z = FACADE_OUTER_FACE_Z + COLUMN_PLAN_DISTANCE_M; // 190
export const COLUMN_TOTAL_HEIGHT_M = 47.5;

export const COLUMN_PLINTH = {
  heightM: 3.9,
  footprintM: 6.3,
  steps: 3, // the sourced three rows, plain boxes
  stepInsetM: 0.125, // DECLARED: 6.3 → 6.05 → 5.8
} as const;

/** widthM DECLARED: the 5.24 m relief plus 0.18 m granite borders. */
export const COLUMN_PEDESTAL = { heightM: 4.25, widthM: 5.6 } as const;

/** One flat bronze face per pedestal side, standing 3 cm proud: no relief geometry. */
export const COLUMN_RELIEF = { widthM: 5.24, heightM: 3.1, standoffM: 0.03 } as const;

/**
 * DECLARED (the bearing recut): the cap assembly that owns the free 0.575 m between the relief
 * band's top edge (y 7.575) and the pinned shaft onset (y 8.15) — the base mouldings the research
 * sheet's «ground → shaft bottom ~10 m» implies and the pinned chain compresses into this zone
 * (docs/artistic-license.md, this round's row). Bottom-up: the recessed return course, the square
 * cap's lip (a tall plain fascia over a deep dark soffit — no intermediate tilted lit band: at a
 * 6.6° sun every such band self-acnes in the shadow map), then the circular roll whose convex
 * underside turns under. The section is spent on what the below-eye walk sees; the horizontal
 * top is tucked under the roll and gets nothing.
 */
export const COLUMN_BEARING = {
  returnH: 0.175, // the return course: y 7.575–7.75
  returnInsetM: 0.08, // its face set back from the 5.6 m pedestal plane
  lipH: 0.22, // the lip course: y 7.75–7.97 (fascia the full height, soffit its full depth)
  lipProjectionM: 0.15, // the fascia proud of the pedestal plane (half-width 2.95)
  rollH: 0.18, // the roll: y 7.97–8.15
  rollBedRadiusM: 2.55, // its bed on the cap head's sealing face
  rollCrownRadiusM: 3.0, // the crown — it must overhang the lip's plane (2.95): from below,
  // a roll recessed behind a projecting lip is invisible; the overhang is what reads. It also
  // stays shallow on purpose: a deeper overhang throws the high-sun shadow boundary onto the
  // sunlit fascia (dithered steps), while this one lands every boundary on the down-facing
  // soffit ring and roll underside — faces that read dark from the walk (the «no direct sun
  // at any hour» claim is withdrawn: a 6.6° low sun does graze a turned-under face that
  // leans out; the shade stays, the sunlessness law does not)
  rollCrownY: 0.09, // the crown's height above the roll's bed
} as const;

export const COLUMN_SHAFT = {
  heightM: 25.6,
  baseRadiusM: 3.66 / 2,
  topRadiusM: 3.15 / 2, // the Характеристики pin (the history section's 3.19 is the variance)
  segments: 24,
  rings: 8,
  entasisFromT: 1 / 3, // cylindrical lower third, parabolic diminution above (unfluted)
} as const;

/**
 * DECLARED: the bearing roll's lathe silhouette, BOTTOM-UP per the lathe normal convention —
 * [radius, height above its bed]. The swell crowns past the lip's plane, the underside turns
 * under (dark from the walk), the taper narrows onto the shaft, and the closing band is
 * tangent-vertical at the shaft base radius — the join the cylindrical light reads through
 * without a crease (and the lathe's seam carries it around the circumference unchanged).
 */
export const COLUMN_ROLL_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [COLUMN_BEARING.rollBedRadiusM, 0],
  [2.85, 0.02], // the declared swell stations between bed and crown
  [2.97, 0.055],
  [COLUMN_BEARING.rollCrownRadiusM, 0.075],
  [COLUMN_BEARING.rollCrownRadiusM, COLUMN_BEARING.rollCrownY], // the closing outward band is
  // vertical: the crown's tangent passes through vertical, so the roll crowns smoothly instead
  // of ridging
  [2.87, 0.12], // the declared taper stations between crown and shaft
  [COLUMN_BEARING.rollBedRadiusM, 0.145],
  [2.1, 0.165],
  [COLUMN_SHAFT.baseRadiusM, 0.17],
  [COLUMN_SHAFT.baseRadiusM, COLUMN_BEARING.rollH],
];

/**
 * DECLARED (the oak festoon): the shallow bronze swag hanging from the lip's top edge on each
 * pedestal face — the research sheet's «double-headed eagles at upper corners holding oak
 * garlands on the cornice ledge» compresses into one plain shared corner shoulder per arris
 * (no badge; docs/artistic-license.md, this round's row). One contour carries the read: the
 * upper edge runs flush under the lip's top edge, so the straight course above the two falls
 * stays uninterrupted, and the lower edge sags on a parabola that clears the relief band's
 * top edge (y 7.575 — THE HARD FLOOR) and rises into the shoulders. The underside turns the
 * gathered casting under; broad overlapping leaf planes turn toward the binding; both ends
 * of both faces disappear under the same plain shoulder, so no end caps and no centre
 * ornament on any face.
 */
export const COLUMN_FESTOON = {
  spanHalfM: 2.7, // the swag runs the lip's face, its ends tucked under the corner shoulders
  stations: 8, // band quads per contour — a 0.675 m pitch, broader and slower than DEC-038's
  // 0.45 m fence staffs (the «broader and slower than the rail below» comparison)
  endY: 7.9, // the lower contour at the ends, under the shoulders
  sagM: 0.24, // its drop to mid-span → 7.66, 0.085 clear of the y 7.575 floor
  topY: 7.965, // the upper contour, flush under the lip's top edge (7.97)
  backStandoffM: 0.03, // the swag's back plane off the fascia (2.95 → 2.98), as the reliefs
  frontProudM: 0.1, // the belly's front plane (2.95 + 0.1 = 3.05)
  underRiseM: 0.03, // the underside's rise from back to front — the dark turn under
  leaves: 5, // broad overlapping planes per face, turning toward the binding (the shoulder)
  leafSpreadM: 1.35, // their in-plane half-spread (the outermost clears the shoulder's face)
  leafWidthM: 0.7,
  leafHeightM: 0.16,
  leafClearanceM: 0.075, // the leaf bottoms ride clear of the lower outline (it carries the sag)
  leafTurnDeg: 10, // yaw graded toward the arris — the planes turn toward the binding
  leafTiltDeg: 10, // every second leaf tilts down: a value step on the patina, no bright dots
  leafOffsetM: 0.04, // the leaf planes ride proud of the swag's front plane (3.05 → 3.09)
  leafOffsetStepM: 0.015, // alternating depth — the overlap that gathers them
  shoulderM: 0.53, // the plain corner shoulder's plan size (2.535–3.065 on both axes)
  shoulderBottomY: 7.6, // it lands inside the return course's corner stone, above the floor
  shoulderTopY: 8.0, // it rises 0.03 over the ledge — the single shared return at each corner
} as const;

/** DERIVED: the band above the shaft top — capital, angel pedestal, figure, cross. 13.75 m. */
export const COLUMN_FINIAL_BAND_M =
  COLUMN_TOTAL_HEIGHT_M - COLUMN_PLINTH.heightM - COLUMN_PEDESTAL.heightM - COLUMN_SHAFT.heightM;

export const COLUMN_FIGURE_HEIGHT_M = 4.26;
export const COLUMN_CROSS_HEIGHT_M = 6.4;

/** DECLARED allocation inside the 7.35 m between the shaft top and the cross bottom. */
export const COLUMN_CAPITAL = {
  echinusM: 0.6,
  echinusTopRadiusM: 1.95,
  abacusM: 0.9,
  abacusWidthM: 4.2,
} as const;

export const COLUMN_ANGEL_PEDESTAL = {
  drumM: 2.4,
  radiusM: 1.1,
  domeM: 0.6,
  domeRings: 2,
} as const;

/** The angel as a tapering silhouette mass: no face, limbs or wings (the charter). */
export const COLUMN_FIGURE = { baseRadiusM: 0.55, topRadiusM: 0.2, segments: 8 } as const;

/** The cross: two thin boxes, the pole rising behind (north of) the figure. */
export const COLUMN_CROSS = {
  poleM: 0.2,
  barWidthM: 1.6,
  barBelowTopM: 1.5,
  behindM: 0.35,
} as const;

const plinthTop = COLUMN_PLINTH.heightM;
const pedestalTop = plinthTop + COLUMN_PEDESTAL.heightM;
const shaftTop = pedestalTop + COLUMN_SHAFT.heightM;
const capitalTop = shaftTop + COLUMN_CAPITAL.echinusM + COLUMN_CAPITAL.abacusM;
const drumTop = capitalTop + COLUMN_ANGEL_PEDESTAL.drumM;
const domeTop = drumTop + COLUMN_ANGEL_PEDESTAL.domeM;

/** Levels above the square (m): 3.9 / 8.15 / 33.75 / 35.25 / 37.65 / 38.25 / 42.51 / 41.1 / 47.5. */
export const COLUMN_Y = {
  plinthTop,
  pedestalTop,
  shaftTop,
  capitalTop,
  drumTop,
  domeTop, // the figure's feet stand here
  figureTop: domeTop + COLUMN_FIGURE_HEIGHT_M,
  crossBottom: COLUMN_TOTAL_HEIGHT_M - COLUMN_CROSS_HEIGHT_M,
  crossTop: COLUMN_TOTAL_HEIGHT_M,
} as const;

/** TUNING TARGET (linear): pink rapakivi granite — plinth, pedestal, shaft. */
export const GRANITE_RAPAKIVI_LINEAR: Rgb = [0.3, 0.15, 0.12];
/** TUNING TARGET (linear): patinated bronze — panels, capital, angel pedestal, figure, cross. */
export const BRONZE_PATINA_LINEAR: Rgb = [0.09, 0.11, 0.09];

/** The rail's floor clearance to the axis (the built rail clears 14.57449 m). */
export const COLUMN_RAIL_CLEARANCE_M = 12;

/** SOURCED, not modelled this round: the fence envelope (half-diagonal 11.67 m). */
export const COLUMN_FENCE = { sideM: 16.5, heightM: 1.5 } as const;

/**
 * The common southern throw (the shaft-rake head; the adopted decisions verbatim): the
 * stylized read of Lensvet's «the column is lit from below by 32 fixtures» (research-square-
 * grounds.md) compressed into ONE low southern throw, fixed to the monument, not the eye —
 * no fixtures, no beams, no new light object. The existing column hook is the transport for
 * reflected light: per fragment, the receiving part's actual RGB (the vertex colour) once,
 * a nearly neutral warm incident tint [1, 0.90, 0.80], a positive normal-to-source cosine,
 * a soft inverse-square attenuation with half gain at 12 m, and a broad horizontal
 * cosine-fourth feather about the source's −Z aim. Unit common strength (the peak added red
 * on the exposed shaft lands ≈ 0.05–0.07, not 0.30); one shared night drive applied once.
 * The crown's rising shadow: in the YZ section the steepest ray from the source over the
 * actual south crown profile is continued to the fragment's Z, and the field feathers in
 * across ~1.6 m of clearance above that ray — the seat stays dark. The return runs farther
 * up than the retired gain curve, easing out from 13 to 21 m. Head 2 (catch-under-the-lip)
 * brings the same throw down onto the lower work: the receivers carry per-part responses
 * (COLUMN_RECEIVERS — the near plinth restrained, the upper work stronger), the crown
 * shadow is guarded to the shaft's regime (fragments above the crown edge — the YZ ray
 * model only means anything behind the occluder), and the lower receivers gain the cool
 * contact shade (a soft screen over the ground contact — the adopted decisions' «cool
 * contact shade», the anti-band at the foot).
 */
export const COLUMN_THROW = {
  /** The imagined optical centre, column-local (m): just inside the south fence. */
  source: [0, 0.2, 7.5] as const,
  /** The nearly neutral warm incident tint (linear). */
  incidentTint: [1, 0.9, 0.8] as const,
  /** Soft inverse-square attenuation: atten = 1 / (1 + (d / halfGainM)²) — half gain at 12 m. */
  halfGainM: 12,
  /** The broad horizontal cosine-fourth feather about the source's −Z aim. */
  featherPower: 4,
  /** The crown shadow feathers in across this much clearance above the ray (m). */
  clearanceFeatherM: 1.6,
  /** The return's vertical ease-out: 1 at/below startM, 0 at/above endM (smootherstep). */
  envelopeStartM: 13,
  envelopeEndM: 21,
  /** The cool contact shade's span (m): the lower receivers' soft screen over the ground
   * contact — the contact stays cool, the upper half of the plinth step can catch
   * (the recalibration: 1.2 → 0.6). */
  contactScreenM: 0.6,
  /** The one common strength for the square (the recalibration: the unit start read too
   * quiet twice — the owner's «it seems about the same» / «barely visible»; 2.5 puts the
   * exposed face's peak added red ≈ 0.12–0.18 linear, still × the part's own RGB, so the
   * stone stays red-brown; the close-review's describer read 2.5 as pale/pink/flat and
   * lampshade on the shaft oval — the ONE allowed recut landed 2, the receivers kept). */
  strength: 2,
} as const;

/**
 * The receivers' part responses (the catch-under-the-lip head): the alpha each part carries
 * into the shared field. The near plinth work is RESTRAINED (0.10 — the nearer surfaces
 * catch less, the anti-foot-band restraint), the upper work (the relief, the projecting
 * course, the hanging oak) starts at 0.22, the shaft keeps its unit 1. The EXCLUSIONS are
 * the dark seat and the hidden work: the recessed return course, the cap head (its soffit
 * ring and top deck — «no lit top deck») and the roll («no lit roll») stay 0 — the dark
 * seat separates the lit lower band from the lit shaft; the bronze above the shaft stays 0.
 * The responses ride the merge's part slot; no second shader.
 */
export const COLUMN_RECEIVERS = {
  /** The three plinth steps: the near stone now carries the throw (the recalibration:
   * the near stone may not sit at a fifth of the shaft's response — the inverted read). */
  plinthStep: 0.3,
  /** The pedestal body's wide faces: ≈ 0.38 effective at the pedestal's south face against
   * ≈ 0.35 at the shaft foot — continuous, the pedestal slightly ahead (the light visibly
   * rises out of the ground). */
  pedestalBody: 0.45,
  /** The relief panels: kept below the body so the reliefs keep their weight as shadow —
   * and the bronze keeps its weight through the receiver's own RGB, never overridden. */
  relief: 0.35,
  /** The projecting course (the lip's fascia + its downward-facing soffit, which catches
   * hardest: the down-facing band's normal-to-source cosine is the strongest in the field —
   * the direction cue that survives with the shaft covered). */
  lip: 0.5,
  /** The hanging oak (bands, leaves, corner shoulders): the upper work. */
  festoon: 0.4,
  /** The shaft: the unit receiver (the shaft law untouched). */
  shaft: 1,
} as const;

/**
 * The crown shadow's ray, in the YZ section (y up, z south): the steepest ray from the
 * throw's source over the actual south crown profile — it grazes the roll's outer top edge
 * (the profile's farthest-south, highest point), and every other profile point sits on or
 * below it (the builder's own comment: the crown overhangs the lip). Continued past the
 * edge to a fragment's Z, the ray's height is the shadow boundary; fragments below it read
 * the crown's rising shadow, feathering in over COLUMN_THROW.clearanceFeatherM.
 */
export const COLUMN_CROWN_RAY = {
  sourceY: COLUMN_THROW.source[1],
  sourceZ: COLUMN_THROW.source[2],
  crownY:
    plinthTop +
    COLUMN_PEDESTAL.heightM / 2 +
    COLUMN_RELIEF.heightM / 2 +
    COLUMN_BEARING.returnH +
    COLUMN_BEARING.lipH +
    COLUMN_BEARING.rollCrownY,
  crownZ: COLUMN_BEARING.rollCrownRadiusM,
  /** y gained per metre of northward run from the source (the steepest ray's slope). */
  slopeM:
    (plinthTop +
      COLUMN_PEDESTAL.heightM / 2 +
      COLUMN_RELIEF.heightM / 2 +
      COLUMN_BEARING.returnH +
      COLUMN_BEARING.lipH +
      COLUMN_BEARING.rollCrownY -
      COLUMN_THROW.source[1]) /
    (COLUMN_THROW.source[2] - COLUMN_BEARING.rollCrownRadiusM),
} as const;

/** The ray's height at a column-local z: fragments below it sit in the crown's rising
 * shadow. The GLSL patch mirrors this arithmetic with the same baked constants. */
export function columnCrownRayY(z: number): number {
  return COLUMN_CROWN_RAY.sourceY + COLUMN_CROWN_RAY.slopeM * (COLUMN_CROWN_RAY.sourceZ - z);
}

/** A vertex ON the seat (the shaft's base ring) resolves to the shadow side: baked per vertex, its value spreads over a whole ring interval, so the per-fragment law's measure-zero tie must not light it. */
const CROWN_SEAT_TOLERANCE_M = 1e-3;

/**
 * The common southern throw at one surface point (merged LOCAL position + normal) × the part's
 * receiver response. Baked per vertex by the column merge and carried in the vertex-colour alpha:
 * iOS WebKit lost the per-fragment field (R7 mobile); the vertex-colour path survived. Pure; 0 for
 * an excluded part and for degenerate inputs (where GLSL normalize would have produced NaN).
 */
export function columnThrowFieldAt(
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  response: number,
): number {
  if (!(response > 0)) return 0;
  const t = COLUMN_THROW;
  const unit = (v: number): number => Math.min(1, Math.max(0, v));
  const dx = t.source[0] - px;
  const dy = t.source[1] - py;
  const dz = t.source[2] - pz;
  const dist = Math.hypot(dx, dy, dz);
  const nLen = Math.hypot(nx, ny, nz);
  const fLen = Math.hypot(px - t.source[0], pz - t.source[2]);
  if (dist === 0 || nLen === 0 || fLen === 0) return 0;
  const g = dist / t.halfGainM;
  const atten = 1 / (1 + g * g);
  const cos = unit((nx * dx + ny * dy + nz * dz) / (nLen * dist));
  const feather = unit((t.source[2] - pz) / fLen) ** t.featherPower;
  const below = py < COLUMN_CROWN_RAY.crownY - CROWN_SEAT_TOLERANCE_M;
  const contact = below ? columnContactScreenAt(py) : 1;
  const shadow = below ? 1 : unit((py - columnCrownRayY(pz)) / t.clearanceFeatherM);
  return atten * cos * feather * shadow * contact * columnThrowEnvelopeAt(py) * response;
}

/** The throw's vertical envelope: smootherstep from 1 at/below envelopeStartM to 0 at/above
 * envelopeEndM — the return eases out from 13 to 21 m instead of the retired hard end. */
export function columnThrowEnvelopeAt(y: number): number {
  const { envelopeStartM, envelopeEndM } = COLUMN_THROW;
  const t = Math.min(1, Math.max(0, (envelopeEndM - y) / (envelopeEndM - envelopeStartM)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** The cool contact shade (the lower receivers' regime): smootherstep from 0 at the ground
 * contact to 1 at contactScreenM up — the foot stays dark, the face opens across its
 * middle. The GLSL patch applies it only below the crown edge (the shaft's regime keeps
 * its own dark contact through the crown shadow, bit-identical); the GLSL mirrors this. */
export function columnContactScreenAt(y: number): number {
  const t = Math.min(1, Math.max(0, y / COLUMN_THROW.contactScreenM));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * The ground bearing (the ground-bearing head; the adopted decisions): the lit south stone
 * returns a little light to the night ground — a soft close contact shade and a faint,
 * broad, one-sided reflection. The receiver is the square's OWN ground material (one more
 * chunk inside the ground-snow slot's existing hook — the round's one narrowly local
 * extension), positioned relative to the TRUE square plinth footprint (COLUMN_PLINTH's
 * 6.3 m square at the column axis), never a UV or a circular decal. Two terms, blended
 * once by the shared night weight: the cool contact shade (about a fifth of the ground
 * light falls away at the contact, recovering within 0.8 m of the footprint) and the
 * muted reflected warmth (rising just beyond the seam, feathering at the two corners,
 * vanishing within 2.5 m of the south face). The resolved surface response scales the
 * warmth — snow takes more than setts. The neighbourhood bypass bounds the cost; no
 * overlay, no fence edit, no draw.
 */
export const COLUMN_GROUND_BEARING = {
  /** The cool contact shade: about a third of the ground light falls away at the contact
   * (the recalibration: the snow should disclose the bearing). */
  shadeDrop: 0.3,
  /** The shade recovers within this distance of the footprint (m). */
  shadeRecoverM: 0.8,
  /** The reflected warmth rises to its muted read within this distance of the seam (m). */
  warmthRiseM: 0.9,
  /** The reflected warmth vanishes within this distance of the south face (m)
   * (the recalibration: 2.5 → 3.5 — in step with the stone). */
  warmthReachM: 3.5,
  /** The warmth feathers away at the two corners over this width (m). */
  cornerFeatherM: 1.0,
  /** The muted return gain (the recalibration: 0.1 → 0.35 — still muted against the
   * stone): the warmth term is gain × tint × profile × surface response. */
  warmthGain: 0.35,
} as const;

/** The cool contact shade's multiplier at a rectangle distance d outside the footprint:
 * 0.8 at the seam, recovering to 1 within shadeRecoverM — never a lift. The ground chunk
 * mirrors this arithmetic with the same baked constants. */
export function columnGroundShadeAt(d: number): number {
  const t = Math.min(1, Math.max(0, d / COLUMN_GROUND_BEARING.shadeRecoverM));
  return 1 - COLUMN_GROUND_BEARING.shadeDrop * (1 - t * t * t * (t * (t * 6 - 15) + 10));
}

/** The reflected warmth's profile: the along-seam rise (out = metres beyond the south
 * face) × the reach falloff (vanishing at warmthReachM) × the corner feather (cornerOut =
 * metres beyond the face's half-width). The ground chunk mirrors this arithmetic. */
export function columnGroundWarmthAt(out: number, cornerOut: number): number {
  const b = COLUMN_GROUND_BEARING;
  const sstep = (t: number): number => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * c * (c * (c * 6 - 15) + 10);
  };
  return (
    sstep(out / b.warmthRiseM) *
    sstep((b.warmthReachM - out) / (b.warmthReachM - b.warmthRiseM)) *
    (1 - sstep(cornerOut / b.cornerFeatherM))
  );
}

/** The preserved topology: the ONE added profile row the field's read rides — the row
 * inside the shaft's cylindrical lower third (the retired gain curve's peak station,
 * kept because the profile, the daylight silhouette and the triangle count pin it). */
export const COLUMN_SHAFT_PEAK_ROW_M = 9.2;

/** r(t), t = 0 at the shaft base → 1 at its top: monotone non-increasing, end-exact. */
export function shaftRadiusAt(t: number): number {
  const { baseRadiusM, topRadiusM, entasisFromT } = COLUMN_SHAFT;
  const s = Math.min(1, Math.max(0, (t - entasisFromT) / (1 - entasisFromT)));
  const e = s * s;
  return baseRadiusM * (1 - e) + topRadiusM * e;
}

/** The lathe silhouette: the rings + 1 owned points, plus the preserved 9.20 m peak row spliced
 * after the base ring ([radius, height above the shaft base]). */
export function shaftProfile(): ReadonlyArray<readonly [number, number]> {
  const out: Array<readonly [number, number]> = [];
  for (let k = 0; k <= COLUMN_SHAFT.rings; k++) {
    const t = k / COLUMN_SHAFT.rings;
    out.push([shaftRadiusAt(t), t * COLUMN_SHAFT.heightM]);
  }
  // The preserved peak row (the ONE added profile row): spliced after the base ring,
  // inside the shaft's cylindrical lower third (t < entasisFromT), so its radius is
  // exactly the base radius, the bands stay collinear and the daylight silhouette —
  // positions and normals alike — is unchanged. The row is topology now: the retired
  // gain curve's peak station, kept because the profile and the count pin it.
  const peakH = COLUMN_SHAFT_PEAK_ROW_M - COLUMN_Y.pedestalTop;
  out.splice(1, 0, [shaftRadiusAt(peakH / COLUMN_SHAFT.heightM), peakH]);
  return out;
}

/** The exact built count, part by part (the builder asserts it; the test pins 1,410). */
export const COLUMN_PART_TRIANGLES = {
  plinth: COLUMN_PLINTH.steps * 12,
  pedestal: 12, // the body box — the bearing recut moved its top edge to the relief band's top
  reliefs: 4 * 2,
  bearingReturn: 12,
  bearingLip: 4 * 2 * 2, // the swept lip: four sides × two bands (soffit, fascia), hard arrises
  bearingCapHead: 4 * 1 * 2 + 2, // the soffit ring under the roll + the sealing top face
  bearingRoll: COLUMN_SHAFT.segments * (COLUMN_ROLL_PROFILE.length - 1) * 2,
  festoonBands: 4 * 2 * COLUMN_FESTOON.stations * 2, // four faces × (underside + front) bands
  festoonLeaves: 4 * COLUMN_FESTOON.leaves * 2, // four faces × broad overlapping leaf planes
  festoonShoulders: 4 * 12, // one plain shared corner shoulder per arris
  shaft: COLUMN_SHAFT.segments * (COLUMN_SHAFT.rings + 1) * 2, // +1: the preserved peak row
  echinus: COLUMN_SHAFT.segments * 2,
  abacus: 12,
  drum: COLUMN_SHAFT.segments * 2,
  dome: COLUMN_SHAFT.segments * (2 * COLUMN_ANGEL_PEDESTAL.domeRings - 1),
  figure: COLUMN_FIGURE.segments * 4,
  cross: 2 * 12,
} as const;

export const COLUMN_TRIANGLES = Object.values(COLUMN_PART_TRIANGLES).reduce((a, b) => a + b, 0);

export const COLUMN_TRIANGLE_CEILING = 1500;

/**
 * DEC-037 sun-shadow fit: the committed ±130 m box (mapSize 1024²) re-centred on z = 95, halfway
 * between the palace centre and the Column — the south front and the Column then sit ≤ 113 m from
 * the box centre in light space for EVERY sun direction. main.ts carries the light and its target
 * on a rig at (0, 0, centreZ), so the light direction stays sampleSky's.
 */
export const SUN_SHADOW_FIT = {
  centreZ: COLUMN_Z / 2,
  left: -130,
  right: 130,
  top: 130,
  bottom: -130,
  near: 100,
  far: 2200,
} as const;
