// src/content/lightmap-look.ts

/**
 * Interior lightmap look gain — design-staircase §4.4 (r17c per-state scalar law).
 * The artistic multiplier applied AFTER the manifest white point restores the ktx2 encoding:
 * eff(room, state) = whitePoint(state) × INTERIOR_LOOK_GAIN[room][state]. Runtime design
 * configuration, not a second encoding scale: the interior exposure stays 1.0 and ADR-0013's
 * probe scalars are untouched. Every entry explicit and positive. Pure; no three, no DOM.
 *
 * Jordan's sRGB container is GPU-decoded before this linear multiplier. Its kappa=1
 * pins W × gain at the uniform level, not outgoing radiance: three's stock indirect
 * diffuse BRDF still supplies its Lambert 1/pi and glTF-compatible Fresnel factors.
 */

import type { LightState, RoomId } from '../world/registry';

/** The three baked states in manifest order; the record types above are keyed by it. */
export const LIGHT_STATES: readonly LightState[] = ['day', 'dusk', 'nightChandeliers'];

export const INTERIOR_LOOK_GAIN: Readonly<Record<RoomId, Readonly<Record<LightState, number>>>> = {
  // lm-percentile's landed row (fresh-bake plates): g_s = decimal half-up round2(κ / W),
  // κ = 1 → 1/0.45, 1/0.35, 1/4. Landed alongside ROOM.lightmaps.intensity in the room
  // descriptor (tools/bake-logs/jordan.md § Encode).
  jordan: { day: 2.22, dusk: 2.86, nightChandeliers: 0.25 },

  // RG-D1 (details program, iteration 1 — the lamps' light; the R-UX4 band rule is retired for
  // this room by owner call, design-walkthrough-ux §5 record): the three atlases carry the
  // SAME lamp field at GALLERY_LAMP_SCALE = 8 × the rig's emission (tools/lm-recipes.mjs) and
  // encode at the manifest's shared white point 0.8, so night ≤ dusk ≤ day holds per texel BY
  // CONSTRUCTION and the room carries ONE gain: eff = 0.8 × 2 = 1.6 in every state. The
  // encoded lamp toe is C = k/wp = 10 × the R-UX4 texel (wp = k/10 would make retunes of k a
  // no-op — any (k, k/10) pair encodes the same atlas; raise C by raising k with wp held).
  // The atlas numbers and the acceptance band live in the §5 RG-D1 record.
  // RG-E1 (the pale gallery round) re-tunes the knob to 4: the published night atlas at k = 8
  // (the old committed value) rendered the G1 night still 2.3× brighter than the ratified
  // golden-gallery-night baseline (0.3505 vs 0.1528 pixel mean) — the pale albedos' reflectance
  // adds on top of the lamp field, so matching the ratified look scales the knob k := 8/2.3 ≈
  // 3.5 → 4 (wp HELD at 0.8; the derivation + the runs live in tools/lm-recipes.mjs's RG-E1
  // note). The gains STAY 2/2/2: eff = 0.8 × 2 = 1.6 in every state, one gain, one k.
  'rastrelli-gallery': { day: 2, dusk: 2, nightChandeliers: 2 },

  // R4 (design-gallery.md §4.6): the Military Gallery of 1812; the states differ by an order
  // of magnitude in the bake (§4.3). The manifest white points are encode ranges only (the
  // r17c retune law: descriptor edit + reencode, never a re-bake; 3be6e50 moved the day wp
  // 0.5 → 1.5), so the rendered light is bake × gain and this row is the room's light knob.
  // B10 (owner call, «around 15 % more light»): every state × 1.15 — one shape, so night ≤ day
  // per texel and every inter-state ratio (incl. the dusk compose's 1/3 candelabra) holds.
  // mg-1812-look DECISION-2 (the owner, «around 10 %» brighter again): every state × 1.10,
  // PINNED AS LITERALS (1.725 × 1.1 is not exact in floating point) — the same one-shape law:
  // eff = wp × gain = 1.5 × 1.8975 / 0.15 × 3.795 / 0.3 × 2.53 = 2.84625 / 0.56925 / 0.759.
  'military-gallery': { day: 1.8975, dusk: 3.795, nightChandeliers: 2.53 },

  // DECISION-1 (the appended hall): the bake landed (the manifest's white points day 2.3 /
  // dusk 0.51 / night 0.15 confirmed — the lightmapsRow agreement gate holds) and the pane
  // field is EQUAL across the three states (the state brightness rides the bake's
  // PANE_BAKE_EMISSION strengths, not the gain), so the rastrelli shape holds: one gain,
  // eff = wp × gain = 4.6 / 1.02 / 0.3. The round-42 white-point lift is ENCODE headroom
  // only — the rendered light is bake × gain (the military-gallery law), so the gains stay
  // the committed 2/2/2 and the room's daylight genuinely rose with the gilt lit (the
  // golden sitting grades the look). The owner's light knob at the golden sitting.
  'st-george': { day: 2, dusk: 2, nightChandeliers: 2 },
};

// The dial's material keys are the exported material names (the slot id verbatim —
// 'chandelier-flame' is St George's shared candle+flame emission material).
export type InteriorEmissiveMaterial =
  | 'pane'
  | 'sconce_glow'
  | 'chandelier_glow'
  | 'stairlight'
  | 'window-light'
  | 'chandelier-flame';

export type InteriorEmissiveStateScale = Readonly<Record<LightState, number>>;

export type InteriorEmissiveRoomScale = Readonly<
  Partial<Record<InteriorEmissiveMaterial, InteriorEmissiveStateScale>>
>;

/**
 * Missing room/material means no write, not a default multiplier.
 * The applyWeights consumer resolves rows generically by roomId (blend-gl's
 * captureEmissiveScale) — jordan is the current row, not a hard-wire. It retains each
 * material's original authored strength and multiplies it by the same frame's weighted
 * state scale. Never multiply last frame's emissiveIntensity or mutate another room's
 * material.
 */
export const INTERIOR_EMISSIVE_SCALE: Readonly<Partial<Record<RoomId, InteriorEmissiveRoomScale>>> =
  {
    jordan: {
      // The round-29 Neva backcloth: the pane's emission now CARRIES the painted view
      // (emissiveTexture = the neva plate). The scale is the per-state EXPOSURE dial,
      // tuned by the F-captures - NOT a screen-brightness percentage: blend-gl scales
      // only the material's emissiveIntensity, the textured base still answers the
      // lighting, and the display chain follows (the round-30 review's F-9). Day 0.35
      // keeps the daylight read, dusk 0.15 holds the view legible, night 0.01 leaves
      // the dark-glass read to the base (the owner's reference night crop is the F4
      // target).
      pane: { day: 0.35, dusk: 0.15, nightChandeliers: 0.01 },
      sconce_glow: { day: 0, dusk: 0.5, nightChandeliers: 1 },
      chandelier_glow: { day: 0, dusk: 0.5, nightChandeliers: 1 },
    },

    'rastrelli-gallery': {
      // D2 («the hour on the glass» + the door card): the export glb's pane and stairlight
      // materials carry authored emission (emissiveFactor, strength 1.0 - the glTF default,
      // no KHR_materials_emissive_strength), and this row is the per-state dial over that
      // base. The pane: day 1.4 keeps the daylight read, dusk 0.3 holds the hour legible,
      // night 0 is the night byte-hold (the dark-glass read goes to the lightmaps).
      // The sconce_glow: dusk sits near the night hold (the strip's lamps carry the dusk
      // read), day 0.6 leaves the daylight to the rig. The stairlight (the door card's
      // warm term): dark by day, and dusk/night lift it to the approved 0.30/0.40 - the
      // card reads after the hour turns, never in daylight.
      pane: { day: 1.4, dusk: 0.3, nightChandeliers: 0 },
      sconce_glow: { day: 0.6, dusk: 0.85, nightChandeliers: 1 },
      stairlight: { day: 0, dusk: 0.3, nightChandeliers: 0.4 },
    },

    'st-george': {
      // S2 (pp4c/pp4d): the chandelier candles + flames share one emissive material, 'chandelier-flame' (the slot id
      // verbatim = the exported material name). Day 0 reads as daylit wax (the day bake also carries strength 0);
      // light round head 1 keeps day off and lifts the evening chip ×1.6 (dusk 0.8 / night 1.6) so the warm-white
      // flame points read as small bright sources against the receding windows, not tan chips (the baked light is
      // the bake's ABSOLUTE 12.0 — this dial only scales the visible chip, blend-gl's emissiveIntensity).
      'chandelier-flame': { day: 0, dusk: 0.8, nightChandeliers: 1.6 },
      // Light round head 1 (the two long walls): window panes = authored warm emissive (0.88, 0.83, 0.70)
      // × this state exposure × the room-local cool tint in rooms/st-george/openings.ts. Day is a luminous
      // cool near-white opening (×4), dusk a receding cooler pearl (×0.5), night a quiet blue-grey
      // recess composed against the stock probe's residual pane reflection (×0.18 — not black sheers).
      'window-light': { day: 4, dusk: 0.5, nightChandeliers: 0.18 },
    },
  };
