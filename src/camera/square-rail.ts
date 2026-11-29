/**
 * The square's rail (design-staircase §6.1 — S0 «the facade and the hour», S1 «the arch
 * approach»; design-walkthrough-ux §3 «the gate composition», §12 R-UX3, §8 R-UX5). The square
 * is a resident without a contract, so its stop data lives here; ids follow the design's naming.
 *
 * The square's gaze is authored, not the room pose law: S0 — level with the boot camera, up at
 * the cornice line — is what the noon and white-night goldens pin. The square has three stops
 * (R18-ux D1) — five since the 2026-11-12/13 stops round (the owner's stop order, Fable 5.1's
 * placement): S0b and Shb split the two 54.3 m gaps — at the line's quarter points until the
 * 2026-11-28 turn note slid S0b back to t 0.203 (the softer first Forward's pan, the ruling's
 * gate-checked slide; the stop table carries the figures). S0 faces the
 * facade. Sh (R18-ux D1) stands halfway (z 177), so the first Forward comes closer without
 * arriving. S1 (R-UX3, D7) stands back so the gate pavilion composes as architecture. Under the
 * glide look law, each glide holds its destination's subject: S0→S0b holds the Column, S0b→Sh
 * holds the gate pavilion on the arch plane, Sh→Shb holds the arch mouth, and Shb→S1 is locked
 * onto it.
 *
 * DEC-037 (the post-1834 square): the Alexander Column stands on the gate axis at z 190, so the
 * rail no longer lies ON the axis — it runs WEST of it and MEETS it at S1. The three stops stay
 * XZ-collinear (S0 24 m west, Sh 12 m west, S1 on the axis); S1's pose and all three subjects are
 * the committed values. The line's perpendicular clearance to the Column axis is 14.57449 m
 * (floor COLUMN_RAIL_CLEARANCE_M 12; the sourced fence half-diagonal 11.67 m keeps ≈2.9 m).
 * West, not east: one mirrored choice; the gaze subjects stay on x = 0 either way.
 */
import type { Rail, Vec3 } from '../world/registry';

/** The authored S0 subject (§6.1 «exists today»): the boot pose the goldens pin. */
export const SQUARE_S0_GAZE: Vec3 = [0, 11, 0];
/** The authored Sh subject (R18-ux D1): the gate pavilion on the arch plane, halfway. */
export const SQUARE_SH_GAZE: Vec3 = [0, 8.5, 87];
/** The authored S1 subject (R-UX3): inside the mouth (z 93.5), ≈ ⅔ of the 9.55 m opening.
 * From S1 this is 8.7° up: the frame's top edge meets the facade near y 24 (entablature in). */
export const SQUARE_S1_GAZE: Vec3 = [0, 6.6, 92];
/** The authored S0b subject (the 2026-11-12/13 stops round): the Column's pedestal top / the
 * shaft's foot on the axis (x = 0) — the round's capture-checked judgment call. */
export const SQUARE_S0B_GAZE: Vec3 = [0, 7, 190];

export const SQUARE_RAIL = {
  stops: [
    {
      id: 'S0',
      position: [-24, 1.7, 230],
      subject: SQUARE_S0_GAZE,
      look: { yaw: 35, pitchUp: 35, pitchDown: 35 },
      caption: 'caption.s0',
    },
    {
      // The 2026-11-12/13 stops round (the owner's stop order; Fable 5.1's placement): the
      // first quarter-point insert on the committed XZ line (x = −24 + 24t, z = 230 − 106t).
      // The 2026-11-28 turn note (the creative ruling, brief 1): the owner read the first
      // Forward's right pan as «a bit too much» and asked ≈ 15 % less; the ruling slid the
      // insert to t 0.203 — the pan 40.7° (0.85 × the 47.9 the quarter point measured).
      // The 2026-11-29 round two (the owner's second 0.85× on the same pinned metric, the
      // same slide mechanism, applied directly): t 0.147 — the pan 34.6° (0.85 × 40.7), the
      // pan back ≈ 32.6°, the gaps read 16.0/38.4 m (the owner's ask the reason). The
      // monument pause keeps its law: the Column gets its own frame before the walk passes
      // it — 31.8 m off the axis (≈ 20.2 m clear of the fence's NW corner), gaze 9.5° up
      // with the pedestal centred and the shaft rising through the upper frame; pitchUp 20
      // lets the visitor tilt to the capital without a strong committed look-up. Still the
      // only square stop that looks away from the axis (≈ 27° right of the walk line): the
      // pan onto the monolith as it grows, then back onto the pavilion («past the column»
      // lands at Sh exactly as written). DEC-049's flanking: the centre ray's HQ-wall hit
      // stays north of the wall's end (z ≈ 59 vs the end z 100) — the wall FLANKS the
      // Column on the right, the palace's east massing backs it (the bare-field band
      // re-measured at this slide's gate — the ≤ 20 % bar not bent). Subject y 7 is set
      // from the real monument's proportions (the pedestal top / the shaft's foot) — the
      // one value capture may move.
      id: 'S0b',
      position: [-20.462, 1.7, 214.376],
      subject: SQUARE_S0B_GAZE,
      look: { yaw: 30, pitchUp: 20, pitchDown: 20 },
      caption: 'caption.s0b',
    },
    {
      // R18-ux D1: halfway (z 177), so the first Forward comes closer without arriving. DEC-037:
      // the three stops lie on one XZ line meeting x = 0 at S1; the three subjects stay on x = 0.
      // The look rows are checked at capture for set edges.
      id: 'Sh',
      position: [-12, 1.7, 177],
      subject: SQUARE_SH_GAZE,
      look: { yaw: 30, pitchUp: 25, pitchDown: 20 },
      // The winter-square round's draw: the close pass of the monument gets its own words
      // (Sh stands ≈3.75 m west / 4.75 m north of the fence's NW corner — just past the
      // Column it swept through the S0→Sh glide). Owner-ratified copy.
      caption: 'caption.sh',
    },
    {
      // The round's second quarter-point insert, t 0.75 — the 54.3 m Sh→S1 gap splits the
      // same way. The gate pavilion whole: from 58.8 m the gaze is 4.8° up and the frame's
      // top edge meets the facade near y 37, so the pavilion composes above the mouth's dark
      // slot, where S1 later crops it at the entablature (y 24). Subject: SQUARE_S1_GAZE by
      // reference — the equal-subjects lock — so Sh→Shb→S1 is one locked dolly onto the arch,
      // the same hold the Sh→S1 glide has today; Sh→Shb itself drifts ≈1.8° (3D) from Sh's
      // own pavilion point.
      id: 'Shb',
      position: [-6, 1.7, 150.5],
      subject: SQUARE_S1_GAZE,
      look: { yaw: 25, pitchUp: 20, pitchDown: 15 },
      caption: 'caption.shb',
    },
    {
      id: 'S1',
      position: [0, 1.7, 124],
      subject: SQUARE_S1_GAZE,
      look: { yaw: 25, pitchUp: 20, pitchDown: 10 },
      caption: 'caption.s1',
    },
  ],
} satisfies Rail;
