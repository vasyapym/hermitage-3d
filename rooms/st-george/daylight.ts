// rooms/st-george/daylight.ts
/**
 * St George's receiver-side daylight response — light round head 2 (the two long walls),
 * tuned by the fifth taste batch, plus head 3 (`parquet-return`): a soft view-dependent
 * reflected radiance of the same finite two-tier window banks on the varnished parquet.
 *
 * A compact, smooth room-space field for the charted receiver materials, composed around the
 * two real finite window banks (z = wallZ0 / wallZ1, bays along x, tier band centred in y):
 *   - two broad wrapped bank sources whose angular response is a soft positive average, with
 *     a soft spread along the hall axis (`sgBankDiffuse`): the long bank broadens the light
 *     most where its representative ray grazes a surface facing along the hall, bringing it
 *     round a shaft without a periodic modulation or window-shaped diffuse light; the
 *     finite-length representative station turns light back into the hall at either end wall,
 *     and the vertical offset softens close to the wall so the near bank reads across it;
 *     the stronger day bank (`dayKey`/`dayFill`, only in daylight) gives the freer Z0 side a
 *     clear preference on upright receivers without changing the evening banks, via the
 *     shaft's near-bank preference and the wall's squared x-turn;
 *   - a broad upper and end passage (`sgDaylightPassage`): the two banks' soft 5 m reach gives
 *     the overhead ground a clean daylight increment towards the long walls and an end-face
 *     traverse that is stronger near the short walls — a smooth shoulder on the signed
 *     bank-reach difference carrying more light across the inner end work without increasing
 *     the corners, with a partial upright response around cloth folds and a stronger
 *     cloth-only end-passage response — applied on top of the local irradiance (w.x- and
 *     mask-faded, wood excluded, with shaft/cloth/gilt continuations, and no artwork changes);
 *   - a warm interior return from below (the room's own white/warm bounce), strongest on the
 *     underside of the ceiling and filling the turns between the two banks;
 *   - a broad axial warm fill for the evening handover, with a gentle bay-periodic variation
 *     along the hall (cadence of the window bays, not a registration to the five suspended
 *     chandelier stations; the existing fixture bake remains the physical fixture light);
 *   - a per-state plate balance plus a local-irradiance availability mask: the white stone
 *     receivers come onto a flatter response earlier while dark pockets stay cautious, with a
 *     separate continuation for each material group (wall, shaft, ceiling, wood, relief,
 *     gilt — with chandelier as a metallic compile-time specialisation of gilt — and cloth)
 *     so that a wood surface, an ivory ground, a cylinder and the painted relief are not
 *     treated as the same receiver; the relief partially shares the daylight field with the
 *     surround while retaining its plate and unmodified drawing (its daylight neutralisation
 *     working on its current base luminance; the artwork itself is untouched);
 *   - a restrained broad directional return of the same source through the existing
 *     metallic specular response, emitted only on the metallic gilt programs (radiance *
 *     metalness), with separate day/evening state radiances: the directional daylight pair is
 *     a cubic broad straw plus a narrower s^12 catch on architectural and throne gilt. The
 *     exported `chandelier-gilt` slot contains both the standing standards and the suspended
 *     chandeliers; its material/program specialisation is chosen at compile time, and within
 *     that program a fixed height selection in empty space between the two separated groups
 *     decides which response applies — an economical separation of two groups of metal that
 *     happen to share one exported slot, not a measure of shadow or occlusion. Standing work
 *     retains the ordinary cubic straw, suspended work replaces only the broad member with a
 *     wider smooth shoulder s²(3−2s) on the same bank alignment, and both share the same
 *     narrow catch — one pair, not three additive day lobes. The two evening glass and
 *     fixture lobes are unchanged and remain cubic on all gilt;
 *   - a view-dependent reflected radiance of the two long window banks on the varnished
 *     parquet only (`SG_DL_WOOD` / the exported `parquet` and `ornament-parquet` slots),
 *     added to the final outgoing radiance before tone mapping as light, never as an albedo
 *     stripe or emissive floor: the true reflected eye ray from the world parquet plane
 *     intersects whichever long wall it heads toward, and an analytic repeated aperture of
 *     the real finite bay spacing, pane extent, two tier heights and pane plane (constant
 *     work, no loop) is evaluated there. A Schlick dielectric Fresnel on the view grazing
 *     angle keeps it modest looking down and livelier along the floor; the shared cool
 *     source vectors weighted by the raw `sgState` weights carry the windows' colour and
 *     state strength (so the day return recedes at dusk and night), and the lower tier
 *     carries the same shared pane foot attenuation as the glass. Along the bank the
 *     individual aperture is the difference of two smoothsteps over one fixed softening
 *     interval derived from the clear bay spacing (half the gap between adjacent panes),
 *     so the softened tails of neighbouring openings meet at the bay midpoint with zero
 *     value and slope while both edges still shape the centre; a partial near fraction of
 *     that individual-aperture detail then dissolves smoothly to the bank's mean pane fill
 *     with reflected path length. The tier edges soften with the reflected path length
 *     only and stop just short of the pane half-height; the bank fades across the real
 *     finite ends and the analytic wall intersection is clipped to the bank's own x range,
 *     so no return continues through an end wall or onto the non-parquet dais geometry.
 *     The varnish numbers in `SG_DAYLIGHT.parquet` carry the creative tuning;
 *   - a local merged-lattice correction on the wall program only: the part of `wall-marble`
 *     that is the existing projecting glazing bars (merged into that slot) inside the actual
 *     opening rectangles close to the pane plane, attenuated by the illumination already in
 *     hand; the wall around the openings, the pane emission and the stock environment are
 *     untouched.
 *
 * Marble-turn (head 1): the vertical sides of the 48 true bay column shafts read as one
 * continuous cylindrical marble turn: a state-calibrated pooled ambient fill plus the
 * existing broad bank/return/fixture field evaluated with the horizontal radial normal,
 * a redistribution of daylight between the two unweighted bank lobes, gentle partner-inward
 * shaping, a soft shelter under the projecting capital and a gradual exchange towards a
 * quieter warmer return low down. The local facet plate — including its old balance, availability
 * mask and shoulder — no longer contributes on true shaft sides; the analytic field and
 * Three's physical/environment lighting both use the radial normal on those fragments, with
 * the environments damped (`SG_DAYLIGHT.shaft.envScale`) so the PMREM stripe cannot reinstate
 * a hard grazing edge. True shaft sides are identified from room geometry before any normal
 * override; pilasters, bases, tops/bottoms and every other receiver keep the existing path.
 *
 * State weights are the shared raw `sgState` (day, dusk, nightChandeliers) written from the
 * frame's BlendWeights; the cool source colours derive from the shared pane tint in
 * openings.ts. `installDaylight` chains onto the already-installed charted shader hook of
 * every charted receiver material; the cloth program calls `patchDaylightShader` from its
 * existing cloth owner so no extra hook owner is stacked over it. The emitter materials
 * (`window-light`, `chandelier-flame`) are left untouched.
 */
import type * as THREE from 'three';
import { CLOTH_MATERIAL_NAME } from './cloth-address';
import { SG_OPENINGS, SG_PANE_FOOT, SG_PANE_TINT, SG_ROOM, WINDOW_MATERIAL_NAME } from './openings';

/** Composed onto the charted program cache key for the receiver materials only. */
export const DAYLIGHT_CACHE_SUFFIX = 'sg-daylight';

type DaylightPart =
  | 'wall'
  | 'shaft'
  | 'ceiling'
  | 'wood'
  | 'relief'
  | 'gilt'
  | 'chandelier'
  | 'cloth'
  | '';
function daylightPart(name: string): DaylightPart {
  switch (name) {
    case 'wall-marble':
      return 'wall';
    case 'column-marble':
      return 'shaft';
    case 'ceiling':
      return 'ceiling';
    case 'parquet':
    case 'ornament-parquet':
      return 'wood';
    case 'relief':
      return 'relief';
    case 'capital-gilt':
    case 'balcony-gilt':
    case 'ornament-gilt':
    case 'throne-gilt':
    case 'eagle-plate':
      return 'gilt';
    case 'chandelier-gilt':
      return 'chandelier';
    case CLOTH_MATERIAL_NAME:
      return 'cloth';
    default:
      return '';
  }
}

/** Linear RGB luminance weights (same as the shader's local mask). */
export const SG_LUMINANCE = [0.2126, 0.7152, 0.0722] as const;
const lum = (rgb: readonly number[]): number =>
  SG_LUMINANCE[0] * (rgb[0] ?? 0) +
  SG_LUMINANCE[1] * (rgb[1] ?? 0) +
  SG_LUMINANCE[2] * (rgb[2] ?? 0);

/**
 * Unit-luminance cool illuminant derived from a source pane tint: the tint's channel
 * balance, damped towards neutral by `neutral` (the pane tint stays on the glass, the light
 * it casts is cleaner, D5a) and scaled to luminance 1.
 */
function coolSource(tint: readonly number[], neutral: number): [number, number, number] {
  const y = lum(tint);
  return tint.map((v) => 1 - neutral + (neutral * v) / y) as [number, number, number];
}

/** Scale a linear RGB direction by a scalar strength. */
const scaled = (rgb: readonly [number, number, number], s: number): [number, number, number] => [
  rgb[0] * s,
  rgb[1] * s,
  rgb[2] * s,
];

const COOL_DAY = coolSource(SG_PANE_TINT.day, 0.22);
const COOL_DUSK = coolSource(SG_PANE_TINT.dusk, 0.55);
const COOL_NIGHT = coolSource(SG_PANE_TINT.nightChandeliers, 0.55);

/** Warm interior constants anchored to the hall's wood/gold/flame palette (linear RGB). */
const WARM_FIXTURE = [1.3, 1.0, 0.64] as const;
const WARM_RETURN = [1.67, 1.0, 0.46] as const;

/** Centre of light in height from the shared tier centres; the upper tier is freer, so it
 *  carries the larger share (0.65 upper / 0.35 lower). */
const BANK_Y = SG_OPENINGS.lowerCentreY * 0.35 + SG_OPENINGS.upperCentreY * 0.65;
/** The standing and suspended fixtures share chandelier-gilt. The highest standing
 *  metal is 12.9 m and the lowest suspended metal 16.95 m; select in the empty gap. */
const HANGING_GILT_SPLIT_Y = 14.925;
const HALF_X = (SG_ROOM.x1 - SG_ROOM.x0) / 2;
const MID_X = (SG_ROOM.x0 + SG_ROOM.x1) / 2;
/** Vertical-offset softening floor (m) near a bank plane: keeps the near bank thick, not pointlike. */
const VERTICAL_FLOOR = 0.2;
/** Finite bank extents on the wall: first/last pane edges in x and the pane plane in z. */
const PARQUET_PANE_X0 = SG_ROOM.x0 + 0.5 * SG_OPENINGS.bayPitch - SG_OPENINGS.paneHalfWidth;
const PARQUET_PANE_X1 =
  SG_ROOM.x0 + (SG_OPENINGS.bays - 0.5) * SG_OPENINGS.bayPitch + SG_OPENINGS.paneHalfWidth;
const PARQUET_PANE_Z0 = SG_ROOM.wallZ0 + SG_OPENINGS.paneInset;
const PARQUET_PANE_Z1 = SG_ROOM.wallZ1 - SG_OPENINGS.paneInset;
/** Mean luminous-glass fill fraction of one bay (46 % authored pane width). */
const PARQUET_FILL_X = (2 * SG_OPENINGS.paneHalfWidth) / SG_OPENINGS.bayPitch;
/** Half the clear interval between panes: softened neighbouring apertures just meet. */
const PARQUET_SOFT_X = 0.5 * SG_OPENINGS.bayPitch - SG_OPENINGS.paneHalfWidth;

/**
 * Shared St George daylight field parameters and per-state source vectors. Colours are
 * linear RGB already multiplied by their state strength (irradiance units comparable to the
 * plate's weighted irradiance). `balance` is the per-state multiplier on the baked plate
 * irradiance; `knee` is the local-irradiance mask half-point in the same units. The bank's
 * `dayKey`/`dayFill` are additional daytime factors on the Z0/Z1 weights (effective 1.3608
 * and 0.6888), giving the freer bank a clearer distribution without changing the evening
 * banks; `reachRadius` is the soft 5 m reach of the upper/end passage. `specularCool` is the
 * existing evening glass coefficient; `specularDay`/`specularCatch` are the daylight-only
 * two-width metal return on architectural and throne gilt (cubic broad straw plus a narrower
 * s^12 catch). The exported `chandelier-gilt` slot contains both standing and suspended
 * fixtures: its compile-time program specialisation (`SG_DL_CHANDELIER`) is separate from the
 * within-program height choice in empty space between the standing metal (ordinary cubic
 * broad member, `specularDay`) and the suspended metal (`specularChandelierDay`, the same
 * s^12 catch paired with a wider smooth shoulder s²(3−2s) in that same daylight lobe, not a
 * third additive lobe). The two evening glass and fixture lobes are unchanged and remain
 * cubic on all gilt. `parquet` is the varnish return on the two wood slots only: `f0` its
 * normal-incidence reflectance, `gain` the overall radiance scale, `softFloor` /
 * `softSlope` / `softMax` the wall-space vertical tier-edge softening (m, m per m of
 * reflected path, cap), `detailNear` the near fraction of individual-aperture detail, and
 * `detailStart` / `detailEnd` the reflected-path distances (m) over which that detail
 * dissolves into the bank's mean pane fill. The along-bank aperture interval is fixed by
 * the clear bay spacing, not a tuning member.
 */
export const SG_DAYLIGHT = {
  wrap: 0.24,
  balance: { day: 0.56, dusk: 0.57, nightChandeliers: 0.62 },
  knee: { day: 0.68, dusk: 0.12, nightChandeliers: 0.12 },
  bank: {
    y: BANK_Y,
    midX: MID_X,
    halfX: HALF_X,
    wallZ0: SG_ROOM.wallZ0,
    wallZ1: SG_ROOM.wallZ1,
    xWarp: 0.26,
    verticalScale: 2.0,
    verticalFloor: VERTICAL_FLOOR,
    radius: 60.0,
    weightZ0: 1.08,
    weightZ1: 0.84,
    dayKey: 1.26,
    dayFill: 0.82,
    nearRadius: 3.2,
    reachRadius: 5.0,
  },
  /** Broad axial warm fill for the evening handover; `firstX`/`period` follow alternating
   *  window bays and `xWarp` a continuous representative axial station, not the five built
   *  chandelier positions. */
  fixture: {
    y: 18.0,
    z: SG_ROOM.axisZ,
    xWarp: 0.85,
    radius: 12.0,
    firstX: SG_ROOM.x0 + 0.5 * SG_OPENINGS.bayPitch,
    period: 2 * SG_OPENINGS.bayPitch,
    floor: 0.55,
  },
  returnFloor: 0.09,
  specularCool: 0.115,
  specularDay: 0.07,
  specularChandelierDay: 0.24,
  specularCatch: 0.11,
  specularWarm: 0.42,
  /** Varnish: soft individual openings passing into a quieter continuous bank at distance. */
  parquet: {
    f0: 0.045,
    gain: 0.36,
    softFloor: 0.32,
    softSlope: 0.052,
    softMax: 1.06,
    detailNear: 0.84,
    detailStart: 6.0,
    detailEnd: 35.0,
  },
  /** Marble-turn (head 1): true vertical shaft sides. `ambient` is the per-state constant
   *  fill calibrated against the delivered plates' pooled open mid-band in the existing
   *  shader response: A_s = T_s − k_s·F̄_s, with T_s the pooled current output (day
   *  [3.06471, 2.84744, 2.55177], dusk [0.65556, 0.52525, 0.44155], night
   *  [0.37711, 0.31509, 0.23887]) and F̄_s the pooled existing clean directional field over
   *  the 384 faces at mid-shaft with the radial normal (day [1.46622, 1.42175, 1.48896],
   *  dusk [0.20598, 0.19151, 0.19658], night [0.18490, 0.14101, 0.09750]). That calibration
   *  and its ambient subtraction describe the pre-shaping reference only; the final shaft
   *  light below is a redistribution of the same pooled level, not a renormalised fit to it.
   *  `gain` scales that broad field; `dayTransfer` moves equal-and-opposite weights out of
   *  the unweighted Z1 bank lobe and into the unweighted Z0 lobe (`south`/`north` by row);
   *  `southRelease` is the normalised distance along the half-hall over which the south-row
   *  transfer fades back out towards both ends; `inward` gently dims the flank facing the
   *  partner; `shelter` and its y range feather the small shade under the projecting capital;
   *  `lowReturn` is the reduced warmer T_s target (the calibrated pooled T_s multiplied
   *  channelwise by [0.70, 0.58, 0.45]) and `lowMix` its maximum share of the local
   *  analytic illumination near the base, exchanged smoothly over the bottom 1.10 m;
   *  `envScale` damps the shaft-side environment response. All values are linear irradiance
   *  constants. */
  shaft: {
    gain: { day: 1.55, dusk: 1.5, nightChandeliers: 0.9 },
    ambient: {
      day: [0.79207, 0.64373, 0.24388],
      dusk: [0.34659, 0.23799, 0.14668],
      nightChandeliers: [0.2107, 0.18818, 0.15112],
    },
    dayTransfer: { south: 0.1, north: 0.44 },
    southRelease: { start: 0.48, end: 0.82 },
    inward: 0.12,
    shelter: 0.16,
    shelterStartY: 15.78,
    shelterEndY: 16.35,
    lowMix: 0.3,
    lowReturn: {
      day: [2.1453, 1.65152, 1.1483],
      dusk: [0.45889, 0.30465, 0.1987],
      nightChandeliers: [0.26398, 0.18275, 0.10749],
    },
    lowBaseY: 10.32,
    lowTopY: 11.42,
    envScale: 0.35,
  },
  /** Quiet-stone (head 2): the two inner pilaster west fronts flanking the throne (south
   *  `pilaster--1-0-shaft/west` zc 10.56875; north `pilaster-1-0-shaft/west` zc 18.43125).
   *  `low`/`middle`/`high` are pre-balance plate references for those fronts, not final fill:
   *  linear RGB in plate-entry units (decoded chart byte/255 times that state's effective
   *  white point × gain), the channelwise median of the central-seven-row averages in the
   *  world-y intervals low 10.725–11.925, middle 12.485–14.185, high 14.745–15.945 m.
   *  `strength` is the share of the early plate exchange towards the shallow quadratic
   *  through those three levels. */
  innerPier: {
    strength: 0.84,
    south: {
      low: {
        day: [1.20601, 0.96481, 0.72361],
        dusk: [0.26861, 0.16117, 0.05372],
        nightChandeliers: [0.16077, 0.11254, 0.06431],
      },
      middle: {
        day: [1.20601, 0.99927, 0.72361],
        dusk: [0.27629, 0.16117, 0.05372],
        nightChandeliers: [0.17225, 0.12632, 0.08038],
      },
      high: {
        day: [1.34385, 1.15433, 0.72361],
        dusk: [0.32233, 0.16117, 0.05372],
        nightChandeliers: [0.17455, 0.12861, 0.08038],
      },
    },
    north: {
      low: {
        day: [1.10264, 0.96481, 0.72361],
        dusk: [0.26861, 0.16117, 0.05372],
        nightChandeliers: [0.14699, 0.11254, 0.06431],
      },
      middle: {
        day: [1.24047, 1.05096, 0.72361],
        dusk: [0.28396, 0.16117, 0.05372],
        nightChandeliers: [0.16766, 0.12861, 0.08038],
      },
      high: {
        day: [1.3783, 1.20601, 0.72361],
        dusk: [0.32233, 0.16117, 0.09977],
        nightChandeliers: [0.17455, 0.12861, 0.08038],
      },
    },
  },
  /** Wine-recess (head 3): open canopy-back cloth in linear plate-entry units,
   *  before cloth balance and availability. Common clean core on both sides:
   *  day (4,3,2), dusk (4,2,1), night (8.5,6,4) in the corresponding byte scales.
   *  The room field and passage supply the broad traverse of the daylight.
   *  Reaches and chair radii are in metres on the back. */
  recess: {
    open: {
      day: [0.96481, 0.72361, 0.48241],
      dusk: [0.21489, 0.10744, 0.05372],
      nightChandeliers: [0.13665, 0.09646, 0.06431],
    },
    lintelReach: 0.66,
    sideReach: 1.62,
    lowReach: 1.32,
    chairRadiusZ: 1.22,
    chairRadiusY: 1.6,
  },
  /** Weight on the floor: core/skirt end distances in metres and their peak
   *  fractional losses of the local received light, before footprint filtering. */
  contact: {
    marble: { core: 0.085, skirt: 0.225, firm: 0.4, soft: 0.14 },
    dais: { core: 0.07, skirt: 0.165, firm: 0.27, soft: 0.085 },
    standard: { core: 0.048, skirt: 0.115, firm: 0.18, soft: 0.055 },
    tread: { core: 0.035, skirt: 0.085, firm: 0.14, soft: 0.035 },
    chair: { core: 0.052, skirt: 0.12, firm: 0.19, soft: 0.045 },
  },
  source: {
    coolDay: scaled(COOL_DAY, 1.34),
    coolDusk: scaled(COOL_DUSK, 0.155),
    coolNight: scaled(COOL_NIGHT, 0.016),
    fixtureDusk: scaled(WARM_FIXTURE, 0.48),
    fixtureNight: scaled(WARM_FIXTURE, 0.74),
    returnDay: scaled(WARM_RETURN, 1.72),
    returnDusk: scaled(WARM_RETURN, 0.185),
    returnNight: scaled(WARM_RETURN, 0.215),
  },
} as const;

const f = (value: number): string => value.toFixed(5);
const vec3 = (rgb: readonly number[]): string => `vec3( ${rgb.map(f).join(', ')} )`;

const { balance, knee, bank, fixture, shaft, innerPier, recess, contact, source } = SG_DAYLIGHT;
const contactProfile = (a: (typeof contact)[keyof typeof contact]): string =>
  `vec4( ${f(a.core)}, ${f(a.skirt)}, ${f(a.firm)}, ${f(a.soft)} )`;
type PierAnchor = (typeof innerPier)['south' | 'north']['low' | 'middle' | 'high'];
const pierLight = (a: PierAnchor): string =>
  `( w.x * ${vec3(a.day)} + w.y * ${vec3(a.dusk)} + w.z * ${vec3(a.nightChandeliers)} )`;
const bankDy = (d: string): string =>
  `dy * ( ${d} * ${d} + ${f(bank.verticalFloor * bank.verticalFloor)} ) / ( ${d} * ${d} + ${f(bank.verticalScale * bank.verticalScale)} )`;

const DAYLIGHT_GLSL = `void sgDaylightGeometry( vec3 p, out vec3 v0, out vec3 v1, out vec3 vFix, out float near, out float fixMod ) {
  float tx = clamp( ( p.x - ${f(bank.midX)} ) / ${f(bank.halfX)}, -1.0, 1.0 );
  float xBank = ${f(bank.midX)} + ${f(bank.halfX)} * tx / ( 1.0 + ${f(bank.xWarp)} * tx * tx );
  float d0 = abs( ${f(bank.wallZ0)} - p.z );
  float d1 = abs( ${f(bank.wallZ1)} - p.z );
  float dy = ${f(bank.y)} - p.y;
  float dx = xBank - p.x;
  float endTurn = smoothstep( 0.60, 1.0, abs( tx ) );
  float reach0 = mix( 0.28 + 0.72 * d0 / ( d0 + 3.0 ), 1.34, endTurn );
  float reach1 = mix( 0.28 + 0.72 * d1 / ( d1 + 3.0 ), 1.34, endTurn );
  v0 = vec3( dx * reach0, ${bankDy('d0')}, ${f(bank.wallZ0)} - p.z );
  v1 = vec3( dx * reach1, ${bankDy('d1')}, ${f(bank.wallZ1)} - p.z );
  float nearWall = min( d0, d1 );
  near = 1.0 / ( 1.0 + nearWall * nearWall / ${f(bank.nearRadius * bank.nearRadius)} );
  float xFix = ${f(bank.midX)} + ${f(bank.halfX)} * tx / ( 1.0 + ${f(fixture.xWarp)} * tx * tx );
  vFix = vec3( xFix - p.x, ${f(fixture.y)} - p.y, ${f(fixture.z)} - p.z );
  float fixPhase = 0.5 + 0.5 * cos( 6.28318545 * ( p.x - ${f(fixture.firstX)} ) / ${f(fixture.period)} );
  fixMod = ${f(fixture.floor)} + ${f(1 - fixture.floor)} * fixPhase * fixPhase;
}
float sgDaylightLobe( vec3 n, vec3 v, float radius ) {
  float r2 = max( dot( v, v ), 1e-4 );
  float d = dot( n, v ) * inversesqrt( r2 );
  return clamp( ( d + ${f(SG_DAYLIGHT.wrap)} ) / ${f(1 + SG_DAYLIGHT.wrap)}, 0.0, 1.0 ) / ( 1.0 + r2 / ( radius * radius ) );
}
float sgBankDiffuse( vec3 n, vec3 v ) {
  float r2 = dot( v, v );
  float invR = inversesqrt( r2 + 0.85 );
  float d = dot( n, v ) * invR;
  float along = n.x - d * v.x * invR;
  float spread = 0.10 + 0.34 * along * along;
  float lobe = 0.5 * ( d + sqrt( d * d + spread ) );
  return ( 0.055 + 0.91 * lobe ) / ( 1.0 + r2 / ${f(bank.radius * bank.radius)} );
}
#ifndef SG_DL_WOOD
vec2 sgDaylightPassage( vec3 p, vec3 n ) {
  float d0 = p.z - ${f(bank.wallZ0)};
  float d1 = ${f(bank.wallZ1)} - p.z;
  float a0 = ${f(bank.reachRadius * bank.reachRadius)} / ( ${f(bank.reachRadius * bank.reachRadius)} + d0 * d0 );
  float a1 = ${f(bank.reachRadius * bank.reachRadius)} / ( ${f(bank.reachRadius * bank.reachRadius)} + d1 * d1 );
  float broad = a0 + a1 - 0.52;
  float across = a0 - a1;
  float tx = abs( ( p.x - ${f(bank.midX)} ) / ${f(bank.halfX)} );
  float ends = smoothstep( 0.48, 0.94, tx );
  float high = smoothstep( ${f(SG_OPENINGS.upperCentreY - 0.65)}, ${f(SG_ROOM.ceilingY - 0.3)}, p.y );
  float soffit = high * smoothstep( 0.24, 0.92, -n.y );
  float top = 0.34 * broad + 0.095 * across - 0.075 * ends;
  float face = n.x * n.x;
#ifdef SG_DL_CLOTH
  face = mix( face, 1.0 - n.y * n.y, 0.42 );
#endif
  float sweep = across * inversesqrt( 0.0625 + across * across );
  float traverse = 0.16 * across + 0.22 * sweep + 0.035 * broad;
  float endLight = ends * face * traverse;
  return vec2( soffit * top, ( 1.0 - soffit ) * endLight );
}
#endif
#ifdef SG_DL_WALL
float sgGlassFootprint( vec3 p ) {
  float wallD = min( abs( p.z - ${f(SG_ROOM.wallZ0)} ), abs( p.z - ${f(SG_ROOM.wallZ1)} ) );
  float dx = abs( mod( p.x - ${f(SG_ROOM.x0)}, ${f(SG_OPENINGS.bayPitch)} ) - ${f(0.5 * SG_OPENINGS.bayPitch)} );
  float dy = min( abs( p.y - ${f(SG_OPENINGS.lowerCentreY)} ), abs( p.y - ${f(SG_OPENINGS.upperCentreY)} ) );
  float inside = min( ${f(SG_OPENINGS.paneHalfWidth)} - dx, ${f(SG_OPENINGS.paneHalfHeight)} - dy );
  float inFront = smoothstep( ${f(SG_OPENINGS.paneInset - 0.004)}, ${f(SG_OPENINGS.paneInset + 0.002)}, wallD );
  return smoothstep( 0.0, 0.018, inside ) * inFront * ( 1.0 - smoothstep( 0.075, 0.14, wallD ) );
}
#endif
#ifdef SG_DL_SHAFT
vec4 sgShaftSolve( vec3 p, vec3 n ) {
  vec3 origN = normalize( n );
  float isSide = ( abs( origN.y ) < 0.05 && p.y > 10.321 && p.y < 16.349 && p.x < 137.0 ) ? 1.0 : 0.0;
  float pitch = 47.0 / 12.0;
  float bay = clamp( floor( ( p.x - 91.0 ) / pitch ), 0.0, 11.0 );
  float stat = 91.0 + ( bay + 0.5 ) * pitch;
  float member = p.x - stat >= 0.0 ? 1.0 : -1.0;
  float cx = stat + member * pitch * 0.125;
  float cz = p.z < 14.5 ? 7.0625 : 21.9375;
  return vec4( cx, cz, member, isSide );
}
#endif
#if defined( SG_DL_WOOD ) || defined( SG_DL_CLOTH )
// Metres covered on the supporting plane. Evaluate derivatives before receiver branches.
float sgContactPixel( vec3 p ) {
  vec2 dx = dFdx( p.xz );
  vec2 dy = dFdy( p.xz );
  return sqrt( dot( dx, dx ) + dot( dy, dy ) );
}
// Exterior distance to a solid rectangle, or to a finite segment when halfSize.x is zero.
float sgFootDistance( vec2 delta, vec2 halfSize ) {
  return length( max( abs( delta ) - halfSize, vec2( 0.0 ) ) );
}
float sgContactLoss( float d, float pixel, vec4 profile ) {
  float core = profile.x;
  float skirt = profile.y;
  float spread = min( 0.5 * pixel, 0.5 * core );
  float width = core + spread;
  float firm = ( 1.0 - smoothstep( 0.0, width, d ) ) * core / width;
  float soft = 1.0 - smoothstep( 0.0, skirt, d );
  float resolved = 1.0 - smoothstep( 0.65 * skirt, 1.75 * skirt, pixel );
  return resolved * ( profile.z * firm + profile.w * soft );
}
#endif
#ifdef SG_DL_WOOD
float sgWoodContact( vec3 p, vec3 n, float pixel ) {
  if ( n.y < 0.999 || abs( p.y - 10.00425 ) > 0.006 ) return 0.0;
  float az = abs( p.z - 14.5 );
  if ( az > 6.8 ) {
    float pitch = 47.0 / 12.0;
    float bay = clamp( floor( ( p.x - 91.0 ) / pitch ), 0.0, 11.0 );
    float stat = 91.0 + ( bay + 0.5 ) * pitch;
    vec2 pairDelta = vec2( abs( p.x - stat ) - pitch * 0.125, az - 7.4375 );
    float marble = sgFootDistance( pairDelta, vec2( 17.0 / 48.0 ) );
    return sgContactLoss( marble, pixel, ${contactProfile(contact.marble)} );
  }
  if ( p.x < 133.0 ) return 0.0;
  float standard = sgFootDistance( vec2( p.x - 133.510417, az - 3.833333 ), vec2( 17.0 / 56.0 ) );
  float dais = sgFootDistance( vec2( p.x - 134.041667, az ), vec2( 0.0, 17.0 / 6.0 ) );
  return max( sgContactLoss( standard, pixel, ${contactProfile(contact.standard)} ),
              sgContactLoss( dais, pixel, ${contactProfile(contact.dais)} ) );
}
#endif
#ifdef SG_DL_CLOTH
float sgTreadContact( vec3 p, vec3 n, float pixel ) {
  if ( n.y < 0.999 ) return 0.0;
  float z = p.z - 14.5;
  if ( abs( p.y - 10.2 ) < 0.002 ) {
    float d = sgFootDistance( vec2( p.x - 134.237500, z ), vec2( 0.0, 2.550000 ) );
    return sgContactLoss( d, pixel, ${contactProfile(contact.tread)} );
  }
  if ( abs( p.y - 10.4 ) < 0.002 ) {
    float d = sgFootDistance( vec2( p.x - 134.433333, z ), vec2( 0.0, 2.266667 ) );
    return sgContactLoss( d, pixel, ${contactProfile(contact.tread)} );
  }
  if ( abs( p.y - 10.6 ) < 0.002 ) {
    float d = sgFootDistance( vec2( p.x - 136.250000, z ), vec2( 0.45, 0.60 ) );
    return sgContactLoss( d, pixel, ${contactProfile(contact.chair)} );
  }
  return 0.0;
}
#endif
vec3 sgDaylightIrradiance( vec3 plate, vec3 w, vec3 p, vec3 n ) {
  vec3 nn = normalize( n );
#if defined( SG_DL_WOOD ) || defined( SG_DL_CLOTH )
  float contactPixel = sgContactPixel( p );
#endif
#ifdef SG_DL_SHAFT
  vec4 sh = sgShaftSolve( p, n );
  if ( sh.w > 0.5 ) nn = normalize( vec3( p.x - sh.x, 0.0, p.z - sh.y ) );
  else if ( nn.x < -0.999 && abs( p.x - 137.78750 ) < 0.002
         && abs( abs( p.z - ${f(SG_ROOM.axisZ)} ) - 3.93125 ) < 0.355
         && p.y > 10.32000 && p.y < 16.35000 ) {
    float pierNorth = step( ${f(SG_ROOM.axisZ)}, p.z );
    vec3 pierLow = mix( ${pierLight(innerPier.south.low)}, ${pierLight(innerPier.north.low)}, pierNorth );
    vec3 pierMid = mix( ${pierLight(innerPier.south.middle)}, ${pierLight(innerPier.north.middle)}, pierNorth );
    vec3 pierHigh = mix( ${pierLight(innerPier.south.high)}, ${pierLight(innerPier.north.high)}, pierNorth );
    float h = ( smoothstep( 10.32000, 16.35000, p.y ) - 0.5 ) * ( 54.0 / 23.0 );
    vec3 pierOpen = pierMid + 0.5 * h * ( pierHigh - pierLow
                  + h * ( pierHigh + pierLow - 2.0 * pierMid ) );
    float pierFree = smoothstep( 10.36000, 10.68000, p.y )
                   * ( 1.0 - smoothstep( 15.55000, 16.25000, p.y ) );
    plate = mix( plate, pierOpen, ${f(innerPier.strength)} * pierFree );
  }
#endif
#ifdef SG_DL_CLOTH
  // canopy-back/front only: replace its drawing before both base and availability.
  if ( nn.x < -0.999 && abs( p.x - 137.00000 ) < 0.002
       && abs( p.z - ${f(SG_ROOM.axisZ)} ) < 2.42900
       && p.y > 10.59900 && p.y < 15.20100 ) {
    float recessZ = p.z - ${f(SG_ROOM.axisZ)};
    float recessAcross = recessZ / 2.42857;
    float lintelShade = 1.0 - smoothstep( -0.10, ${f(recess.lintelReach)}, 15.0 - p.y );
    float returnShade = 1.0 - smoothstep( 0.0, ${f(recess.sideReach)}, 2.42857 - abs( recessZ ) );
    float lowShade = 1.0 - smoothstep( 0.0, ${f(recess.lowReach)}, p.y - 10.6 );

    // A single rounded fall about the chair back, mostly hidden by the chair.
    // Lateral radius: half-width 0.50 m plus 1.44 times its 0.50 m gap.
    vec2 chairQ = vec2( recessZ / ${f(recess.chairRadiusZ)}, ( p.y - 11.73 ) / ${f(recess.chairRadiusY)} );
    float chairShade = max( 0.0, 1.0 - dot( chairQ, chairQ ) );
    chairShade *= chairShade;

    float recessDay = ( 1.0 - 0.72 * lintelShade )
                    * ( 1.0 - ( 0.22 + 0.045 * recessAcross ) * returnShade )
                    * ( 1.0 - 0.14 * lowShade )
                    * ( 1.0 - ( 0.40 + 0.065 * recessZ ) * chairShade );
    float recessEvening = ( 1.0 - 0.70 * lintelShade )
                        * ( 1.0 - 0.16 * returnShade )
                        * ( 1.0 - 0.10 * lowShade )
                        * ( 1.0 - 0.23 * chairShade );
    plate = w.x * ${vec3(recess.open.day)} * recessDay
          + ( w.y * ${vec3(recess.open.dusk)}
            + w.z * ${vec3(recess.open.nightChandeliers)} ) * recessEvening;
  }
#endif
  vec3 v0; vec3 v1; vec3 vFix; float near; float fixMod;
  sgDaylightGeometry( p, v0, v1, vFix, near, fixMod );
  float b0 = ${f(bank.weightZ0)} * sgBankDiffuse( nn, v0 );
  float b1 = ${f(bank.weightZ1)} * sgBankDiffuse( nn, v1 );
  float bankField = b0 + b1;
  float dayBank = bankField;
#ifndef SG_DL_WOOD
  float upright = 1.0 - abs( nn.y );
  float turn = 1.0 - nn.y * nn.y;
#ifdef SG_DL_WALL
  turn = nn.x * nn.x;
#endif
  float k0 = b0 * mix( 1.0, ${f(bank.dayKey)}, turn );
  float k1 = b1 * mix( 1.0, ${f(bank.dayFill)}, turn );
  dayBank = k0 + k1;
  float side = clamp( ( ${f(SG_ROOM.axisZ)} - p.z ) / 4.0, -1.0, 1.0 );
#ifdef SG_DL_SHAFT
  float preference = 0.58 * side * near;
  dayBank = 1.23 * ( dayBank + preference * ( k0 - k1 ) );
  float shaftEnd = abs( ( sh.x - ${f(bank.midX)} ) / ${f(bank.halfX)} );
  float southKeep = 1.0 - smoothstep( ${f(shaft.southRelease.start)}, ${f(shaft.southRelease.end)}, shaftEnd );
  float shaftTransfer = mix( ${f(shaft.dayTransfer.north)}, ${f(shaft.dayTransfer.south)} * southKeep, 0.5 + 0.5 * side );
  float shaftAcross = b0 / ${f(bank.weightZ0)} - b1 / ${f(bank.weightZ1)};
  dayBank += sh.w * 1.23 * shaftTransfer * shaftAcross;
#elif !defined( SG_DL_WALL ) && !defined( SG_DL_CLOTH )
  dayBank += 0.24 * side * near * ( k0 - k1 ) * upright;
#endif
#endif
  float fixField = sgDaylightLobe( nn, vFix, ${f(fixture.radius)} ) * fixMod;
  float returnField = ${f(SG_DAYLIGHT.returnFloor)} + ${f(1 - SG_DAYLIGHT.returnFloor)} * clamp( -nn.y, 0.0, 1.0 );
  vec3 dayField = ${vec3(source.coolDay)} * dayBank + ${vec3(source.returnDay)} * returnField;
  vec3 duskField = ${vec3(source.coolDusk)} * near * bankField
                 + ${vec3(source.fixtureDusk)} * fixField
                 + ${vec3(source.returnDusk)} * returnField;
  vec3 nightField = ${vec3(source.coolNight)} * near * bankField
                  + ${vec3(source.fixtureNight)} * fixField
                  + ${vec3(source.returnNight)} * returnField;
  vec3 eveningField = w.y * duskField + w.z * nightField;
  float baseBalance = dot( w, ${vec3([balance.day, balance.dusk, balance.nightChandeliers])} );
  float knees = dot( w, ${vec3([knee.day, knee.dusk, knee.nightChandeliers])} );
  float rawY = dot( plate, vec3( ${SG_LUMINANCE.map(f).join(', ')} ) );
  float availability = rawY * baseBalance / max( knees, 0.0001 );
  float mask = smoothstep( 0.0, 2.0, availability );
  vec3 base = plate * baseBalance;
  vec3 field = w.x * dayField + eveningField;
#if !defined( SG_DL_WOOD ) && !defined( SG_DL_GILT ) && !defined( SG_DL_CLOTH )
  float stoneMask = smoothstep( 0.18, 1.44, availability );
  mask = mix( mask, stoneMask, 0.80 );
  base = mix( base, vec3( rawY * baseBalance ), 0.48 * w.y + 0.25 * w.z );
#endif
#ifdef SG_DL_SHAFT
  base *= 1.0 - 0.065 * w.x;
  float shaftY = dot( base, vec3( ${SG_LUMINANCE.map(f).join(', ')} ) );
  float excess = max( shaftY - 1.50, 0.0 );
  float shoulder = excess * excess / ( excess + 0.85 );
  base *= 1.0 - w.x * 0.72 * shoulder / max( shaftY, 0.001 );
#elif defined( SG_DL_CEILING )
  float overhead = clamp( -nn.y, 0.0, 1.0 );
  vec3 ivory = vec3( 1.0 ) + w.x * ( 0.40 + 0.60 * overhead ) * vec3( 0.19, 0.08, 0.0 );
  base *= ivory;
  field *= ivory;
#elif defined( SG_DL_WOOD )
  base = plate * dot( w, vec3( 0.89, 0.85, 0.82 ) );
  field = 0.085 * w.x * dayField + 0.32 * w.y * duskField + 0.52 * w.z * nightField;
#elif defined( SG_DL_RELIEF )
  base += 0.30 * w.x * plate;
  float reliefY = dot( base, vec3( ${SG_LUMINANCE.map(f).join(', ')} ) );
  base = mix( base, vec3( reliefY ), 0.52 * w.x );
  field = 0.405 * w.x * dayField + 0.64 * eveningField;
#elif defined( SG_DL_GILT )
  float ground = smoothstep( 0.58, 0.96, -nn.y ) * smoothstep( 18.75, 19.70, p.y );
  base += 0.26 * w.x * ( 1.0 - ground ) * plate;
  field = w.x * dayField * mix( 0.32, 0.98, ground ) + 0.88 * eveningField;
#elif defined( SG_DL_CLOTH )
  float clothBalance = dot( w, vec3( 0.56, 0.60, 0.64 ) );
  base = plate * clothBalance;
  mask = smoothstep( 0.0, 2.0 * knees, rawY * clothBalance );
  field = w.x * dayField * vec3( 0.94, 0.89, 0.81 ) + 0.92 * eveningField;
#endif
  vec3 result = base + field * mask;
#ifdef SG_DL_SHAFT
  float shaftInward = max( 0.0, -sh.z * nn.x );
  float shaftShelter = smoothstep( ${f(shaft.shelterStartY)}, ${f(shaft.shelterEndY)}, p.y );
  float shaftLow = 1.0 - smoothstep( ${f(shaft.lowBaseY)}, ${f(shaft.lowTopY)}, p.y );
  vec3 shaftDir = w.x * ${f(shaft.gain.day)} * dayField
                + w.y * ${f(shaft.gain.dusk)} * duskField
                + w.z * ${f(shaft.gain.nightChandeliers)} * nightField;
  vec3 shaftAmb = w.x * ${vec3(shaft.ambient.day)}
                + w.y * ${vec3(shaft.ambient.dusk)}
                + w.z * ${vec3(shaft.ambient.nightChandeliers)};
  vec3 shaftLowReturn = w.x * ${vec3(shaft.lowReturn.day)}
                      + w.y * ${vec3(shaft.lowReturn.dusk)}
                      + w.z * ${vec3(shaft.lowReturn.nightChandeliers)};
  shaftDir *= 1.0 - ${f(shaft.inward)} * shaftInward * shaftInward;
  vec3 shaftResult = shaftAmb + shaftDir;
  shaftResult = mix( shaftResult, shaftLowReturn, ${f(shaft.lowMix)} * shaftLow );
  shaftResult *= 1.0 - ${f(shaft.shelter)} * shaftShelter;
  result = mix( result, shaftResult, sh.w );
#endif
#ifndef SG_DL_WOOD
  vec2 passage = sgDaylightPassage( p, nn );
#ifdef SG_DL_SHAFT
  passage.y *= 0.35;
#elif defined( SG_DL_CLOTH )
  passage.y *= 2.55;
#elif defined( SG_DL_GILT )
  passage.x *= mix( 0.60, 1.0, ground );
  passage.y *= 0.60;
#endif
  float openLight = w.x * mask;
#ifdef SG_DL_SHAFT
  openLight = w.x * mix( mask, 1.0, sh.w );
#endif
  float topY = dot( result, vec3( ${SG_LUMINANCE.map(f).join(', ')} ) );
  vec3 daylightWhite = ${vec3(COOL_DAY)};
  vec3 topLight = mix( result, topY * daylightWhite, 0.72 );
  result += openLight * ( passage.x * topLight + passage.y * result );
#endif
#ifdef SG_DL_WALL
  float glass = sgGlassFootprint( p );
  float wallY = dot( result, vec3( ${SG_LUMINANCE.map(f).join(', ')} ) );
  float hot = smoothstep( 0.65, 2.40, wallY / max( knees, 0.0001 ) );
  float lattice = dot( w, vec3( 0.265, 0.32, 0.36 ) );
  result *= 1.0 - glass * hot * ( 1.0 - lattice );
#endif
#ifdef SG_DL_WOOD
  result *= 1.0 - sgWoodContact( p, nn, contactPixel );
#elif defined( SG_DL_CLOTH )
  result *= 1.0 - sgTreadContact( p, nn, contactPixel );
#endif
  return result;
}
vec3 sgDaylightSpecLobe( vec3 r, vec3 v, float radius ) {
  float r2 = max( dot( v, v ), 1e-4 );
  float s = clamp( ( dot( r, v ) * inversesqrt( r2 ) - 0.05 ) / 0.95, 0.0, 1.0 );
  float s3 = s * s * s;
  float s6 = s3 * s3;
  float suspended = s * s * ( 3.0 - 2.0 * s );
  return vec3( s3, s6 * s6, suspended ) / ( 1.0 + r2 / ( radius * radius ) );
}
vec3 sgDaylightSpecular( vec3 w, vec3 p, vec3 n, vec3 viewDir ) {
  vec3 r = reflect( -viewDir, n );
  vec3 v0; vec3 v1; vec3 vFix; float near; float fixMod;
  sgDaylightGeometry( p, v0, v1, vFix, near, fixMod );
  vec3 s0 = ${f(bank.weightZ0)} * sgDaylightSpecLobe( r, v0, ${f(bank.radius)} );
  vec3 s1 = ${f(bank.weightZ1)} * sgDaylightSpecLobe( r, v1, ${f(bank.radius)} );
  vec3 dayLobes = ${f(bank.dayKey)} * s0 + ${f(bank.dayFill)} * s1;
#ifdef SG_DL_CHANDELIER
  bool hanging = p.y > ${f(HANGING_GILT_SPLIT_Y)};
  float daySpec = hanging
    ? dot( dayLobes.zy, vec2( ${f(SG_DAYLIGHT.specularChandelierDay)}, ${f(SG_DAYLIGHT.specularCatch)} ) )
    : dot( dayLobes.xy, vec2( ${f(SG_DAYLIGHT.specularDay)}, ${f(SG_DAYLIGHT.specularCatch)} ) );
#else
  float daySpec = dot( dayLobes.xy, vec2( ${f(SG_DAYLIGHT.specularDay)}, ${f(SG_DAYLIGHT.specularCatch)} ) );
#endif
  float eveningSpec = ${f(SG_DAYLIGHT.specularCool)} * ( s0.x + s1.x );
  float fixSpec = sgDaylightSpecLobe( r, vFix, ${f(fixture.radius)} ).x * fixMod;
  return w.x * ${vec3(source.coolDay)} * daySpec
       + ( w.y * ${vec3(source.coolDusk)} + w.z * ${vec3(source.coolNight)} ) * near * eveningSpec
       + ${f(SG_DAYLIGHT.specularWarm)} * ( w.y * ${vec3(source.fixtureDusk)} + w.z * ${vec3(source.fixtureNight)} ) * fixSpec;
}
`;

const { parquet } = SG_DAYLIGHT;
const PARQUET_GLSL = `vec3 sgParquetReturn( vec3 eye, vec3 p, vec3 n, vec3 w ) {
  float contactPixel = sgContactPixel( p );
  vec3 viewDir = normalize( eye - p );
  float cosView = dot( n, viewDir );
  if ( cosView <= 0.0001 ) return vec3( 0.0 );
  vec3 r = reflect( -viewDir, n );
  if ( abs( r.z ) < 0.0001 ) return vec3( 0.0 );
  float wallZ = r.z < 0.0 ? ${f(PARQUET_PANE_Z0)} : ${f(PARQUET_PANE_Z1)};
  float t = ( wallZ - p.z ) / r.z;
  if ( t <= 0.0 ) return vec3( 0.0 );
  vec3 q = p + t * r;
  float bankX = smoothstep( ${f(SG_ROOM.x0)}, ${f(PARQUET_PANE_X0)}, q.x )
    * ( 1.0 - smoothstep( ${f(PARQUET_PANE_X1)}, ${f(SG_ROOM.x1)}, q.x ) );
  if ( bankX <= 0.0 ) return vec3( 0.0 );
  float soft = min( ${f(parquet.softFloor)} + ${f(parquet.softSlope)} * t, ${f(parquet.softMax)} );
  float softX = ${f(PARQUET_SOFT_X)};
  float dx = abs( fract( ( q.x - ${f(SG_ROOM.x0)} ) / ${f(SG_OPENINGS.bayPitch)} ) - 0.5 ) * ${f(SG_OPENINGS.bayPitch)};
  float paneX = smoothstep( -softX, softX, dx + ${f(SG_OPENINGS.paneHalfWidth)} )
              - smoothstep( -softX, softX, dx - ${f(SG_OPENINGS.paneHalfWidth)} );
  float detail = ${f(parquet.detailNear)} * ( 1.0 - smoothstep( ${f(parquet.detailStart)}, ${f(parquet.detailEnd)}, t ) );
  float xCover = mix( ${f(PARQUET_FILL_X)}, paneX, detail );
  float lower = 1.0 - smoothstep( ${f(SG_OPENINGS.paneHalfHeight)} - soft, ${f(SG_OPENINGS.paneHalfHeight)} + soft, abs( q.y - ${f(SG_OPENINGS.lowerCentreY)} ) );
  float upper = 1.0 - smoothstep( ${f(SG_OPENINGS.paneHalfHeight)} - soft, ${f(SG_OPENINGS.paneHalfHeight)} + soft, abs( q.y - ${f(SG_OPENINGS.upperCentreY)} ) );
  float footT = clamp( ( q.y - ${f(SG_OPENINGS.lowerFootY)} ) / ${f(2 * SG_OPENINGS.paneHalfHeight)}, 0.0, 1.0 );
  float foot = mix( ${f(SG_PANE_FOOT)}, 1.0, footT * ( 2.0 - footT ) );
  float coverY = lower * foot + upper;
  float grazing = 1.0 - clamp( cosView, 0.0, 1.0 );
  float grazing2 = grazing * grazing;
  float fresnel = ${f(parquet.f0)} + ${f(1 - parquet.f0)} * grazing2 * grazing2 * grazing;
  vec3 pane = w.x * ${vec3(source.coolDay)} + w.y * ${vec3(source.coolDusk)} + w.z * ${vec3(source.coolNight)};
  pane *= 1.0 - sgWoodContact( p, n, contactPixel );
  return pane * ( ${f(parquet.gain)} * fresnel * bankX * xCover * coverY );
}`;

const VERTEX_DECL = 'out highp vec3 vSgWorld;\nout highp vec3 vSgWorldN;\n';
const VERTEX_CALL =
  '\n\tvSgWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\n\tvSgWorldN = normalize( mat3( modelMatrix ) * normal );';
const UV_VERTEX = '#include <uv_vertex>';
const FRAGMENT_DECL = `in highp vec3 vSgWorld;\nin highp vec3 vSgWorldN;\n${DAYLIGHT_GLSL}`;
const CHART_READ =
  /vec3 lightMapIrradiance = lmpRead\(lightMap, sgP, sgRc\) \* lightMapIntensity;(?:\nif \(lmScale > 0\.0\) lightMapIrradiance \+= lmpRead\(lmB, sgP, sgRc\) \* lmScale;)?/;
const IRRADIANCE_CALL =
  '\n\tlightMapIrradiance = sgDaylightIrradiance( lightMapIrradiance, sgState, vSgWorld, normalize( vSgWorldN ) );';
const SPECULAR_CALL =
  '\n\tradiance += sgDaylightSpecular( sgState, vSgWorld, normalize( vSgWorldN ), normalize( cameraPosition - vSgWorld ) ) * material.metalness;';
const OUTGOING_LINE = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
const OUTGOING_CALL = `${OUTGOING_LINE}\n\toutgoingLight += sgParquetReturn( cameraPosition, vSgWorld, normalize( vSgWorldN ), sgState );`;
const NORMAL_MAPS = '#include <normal_fragment_maps>';
const NORMAL_OVERRIDE = `#ifdef SG_DL_SHAFT
	vec4 shP = sgShaftSolve( vSgWorld, normalize( vSgWorldN ) );
	if ( shP.w > 0.5 ) {
		vec3 nW = normalize( vec3( vSgWorld.x - shP.x, 0.0, vSgWorld.z - shP.y ) );
		vec3 nV = normalize( ( viewMatrix * vec4( nW, 0.0 ) ).xyz ) * faceDirection;
		normal = nV;
		nonPerturbedNormal = nV;
	}
#endif`;
const ENV_ANCHOR = 'radiance += iblRadiance;';
const ENV_DAMP = `${ENV_ANCHOR}
#ifdef SG_DL_SHAFT
	vec4 shE = sgShaftSolve( vSgWorld, normalize( vSgWorldN ) );
	if ( shE.w > 0.5 ) { iblIrradiance *= ${f(shaft.envScale)}; radiance *= ${f(shaft.envScale)}; }
#endif`;

/**
 * Patches the charted receiver program: one world-space position/normal varying pair and the
 * shared daylight field applied to the chart irradiance after the A+B plate reads. Runs from
 * the room-local receiver wrapper and from the existing cloth owner (no extra cloth wrapper).
 * The part define names the receiving material's continuation (wall, shaft, ceiling, wood,
 * relief, gilt, chandelier or cloth); chandelier is a compile-time specialisation of gilt
 * for the shared `chandelier-gilt` slot, which contains both standing and suspended fixtures
 * (it receives both SG_DL_GILT and SG_DL_CHANDELIER, still metallic-only; the standing vs
 * suspended choice is made inside that program by a fixed height selection in empty space),
 * and the metallic specular return is emitted only for the metallic gilt programs. The wood
 * program alone receives `sgParquetReturn` and its outgoing-radiance call; every other
 * receiver keeps the smaller program without it.
 */
export function patchDaylightShader(
  shader: THREE.WebGLProgramParametersWithUniforms,
  part: DaylightPart = '',
): void {
  if (
    !shader.vertexShader.includes(UV_VERTEX) ||
    !shader.fragmentShader.includes('uniform vec3 sgState;') ||
    !CHART_READ.test(shader.fragmentShader)
  )
    throw new Error('st-george: daylight anchors');
  const wood = part === 'wood';
  if (wood && !shader.fragmentShader.includes(OUTGOING_LINE))
    throw new Error('st-george: daylight anchors');
  const metallic = part === 'gilt' || part === 'chandelier';
  const call = metallic ? `${IRRADIANCE_CALL}${SPECULAR_CALL}` : IRRADIANCE_CALL;
  const partDefine = part ? `#define SG_DL_${part.toUpperCase()} 1\n` : '';
  const giltDefine = part === 'chandelier' ? '#define SG_DL_GILT 1\n' : '';
  shader.vertexShader =
    VERTEX_DECL + shader.vertexShader.replace(UV_VERTEX, `${UV_VERTEX}${VERTEX_CALL}`);
  const fragment = shader.fragmentShader
    .replace(CHART_READ, (read) => `${read}\n${call}`)
    .replace(NORMAL_MAPS, `${NORMAL_MAPS}\n${NORMAL_OVERRIDE}`)
    .replace(ENV_ANCHOR, ENV_DAMP);
  shader.fragmentShader =
    giltDefine +
    partDefine +
    FRAGMENT_DECL +
    (wood ? PARQUET_GLSL : '') +
    (wood ? fragment.replace(OUTGOING_LINE, OUTGOING_CALL) : fragment);
}

/**
 * Chains the daylight field onto the already-installed charted shader hook of every charted
 * receiver material (called in room.ts right after applyTechnique / the cloth and openings
 * installers). Emitters and the cloth material (which patches from its own existing owner)
 * keep their own hooks; every receiver program gets its own composed cache key named by the
 * material's continuation.
 */
export function installDaylight(root: THREE.Object3D): void {
  const seen = new Set<THREE.Material>();
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (
        material.name === WINDOW_MATERIAL_NAME ||
        material.name === 'chandelier-flame' ||
        material.name === CLOTH_MATERIAL_NAME ||
        seen.has(material)
      )
        continue;
      seen.add(material);
      const part = daylightPart(material.name);
      const baseHook = material.onBeforeCompile;
      const baseKey = material.customProgramCacheKey;
      material.onBeforeCompile = (shader, renderer) => {
        baseHook.call(material, shader, renderer);
        patchDaylightShader(shader, part);
      };
      material.customProgramCacheKey = () =>
        `${baseKey.call(material)}|${DAYLIGHT_CACHE_SUFFIX}${part ? ':' + part : ''}`;
      material.needsUpdate = true;
    }
  });
}
