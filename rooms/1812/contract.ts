// rooms/1812/contract.ts
/**
 * Military Gallery of 1812 room contract — docs/design-gallery.md §2.2 (bounds, portal box),
 * §6.1 (the five M-stops, verbatim values), §6.4 (data.title1812); DEC-025 (the landing
 * airlock's cut, the compression note riding the card), DEC-029 (route /1812), DEC-024
 * (the stand-in atlas). Budget rows mirror the generated manifest.
 *
 * Readings declared (the round's open questions, R3):
 * - FLOOR_Y = 10: §2.2 "floor y equal to the committed jordan landing floor height"; the
 *   built kit's floor and the landing-airlock portalFrom box both sit at y 10
 *   (tools/bpy/military-gallery.py FLOOR_Y, rooms/index.ts portalFrom.min[1] = 10).
 * - EYE = floor + 1.65: §6.1 declares M0's eye 1.65; the uniform reading applies it to all
 *   five stops (the floor is flat; the portrait rows hang from 1.6 to 4.4 and the eye sits
 *   level with the bottom row's centre (5 cm above it: eye 11.65, row 11.6)).
 * - Subjects are authored from the committed stop descriptions (§6.1): M0 down the axis to
 *   the monarch end wall; M1 at the west wall's block ≥ 2.2 m off the face; M4 at the closed
 *   St George's doors on the east wall. Framed by capture at integration.
 *
 * R18-ux D5: the gallery is one axial dolly. M0–M3 stand on AXIS_X; M0–M1 hold AXIS_FAR (a
 * locked dolly: the gaze marches down the axis). The west block and the lantern are drag
 * rewards in the look rows (M1 yaw 60, M2 pitchUp 55), not base subjects: a subject beside
 * its stop makes the held gaze sweep in the last metres, which read as jumpy.
 *
 * mg-block-turn (the owner's split, the ruling's turn shares): the 89.9° M3→M4 pan
 * pre-distributes 13.5 / 13.2 / 73.5 % across M1→M2 / M2→M3 / M3→M4 — swings 12.1 / 11.9 /
 * 66.1° (the yaw components 12.0 / 11.9 / 66.1; the three yaw components sum to exactly
 * 90.0°). The last click keeps 66° instead of 90 — the body already faces the door's wall
 * (the M3 frame centre on the pier and torchère at the door's north jamb, the door ≈5° off
 * centre). The Jordan technique's far anchors sit on the bounds face x 90.5 (the
 * ST_GEORGE_DOORS precedent); the walk check holds — the dest bearing changes ≤ 2.2°/m on
 * both new legs, no last-metre sweep. Back travel mirrors: −66 / −12 / −12.
 *
 * mg-1812-look DECISION-1 (the owner's door ask): M4 re-sited onto the axis at the door's
 * centre line (z 12.5), facing due east — the run is axial end to end and the door's heading
 * rides the throne-airlock's declared `headingFrom` (src/world/door.ts), not the rail tangent.
 */
import type { RoomContract, Vec3 } from '../../src/world/registry';

const FLOOR_Y = 10;
const EYE = FLOOR_Y + 1.65;
const AXIS_X = 86.25;

/** M0: the long view down the axis to the monarch end wall (z +15). */
const AXIS_FAR: Vec3 = [AXIS_X, FLOOR_Y + 3.0, 14.9];
/** M1: the west wall's block — kept as an EXPORTED landmark and the M1 look-row drag reward
 * (R18-ux D5), not a subject: a subject beside its stop makes the held gaze sweep in the last
 * metres. */
export const WEST_BLOCK: Vec3 = [82.0, FLOOR_Y + 2.2, -25.0];
/** M2: the middle lantern (z −5.5): 7 m ahead, 4.9 m up = the 35° look-up (§6.1) — kept as an
 * EXPORTED landmark and the M2 look-row drag reward (R18-ux D5), not a subject. */
export const LANTERN: Vec3 = [AXIS_X, EYE + 4.9, -5.5];
/** M3: the H3 super-block on the end wall (z +15) — kept as an EXPORTED landmark and the M3
 * look-row drag reward (mg-block-turn; the WEST_BLOCK / LANTERN pattern): a small drag-left
 * squares it, no longer a base subject. */
export const MONARCHS: Vec3 = [AXIS_X, FLOOR_Y + 3.2, 14.9];
/** M2's subject (mg-block-turn): the east wall at bay 9's centre column, row-3 height — the
 * turn's first far anchor. mg-block-turn re-shade (the owner's literal 15 %): z 7.5 → 5.2
 * lifts the first leg's share 13.5 → 15 % — the bearing 13.5° east (atan 4.25/17.7), pitch
 * +3.8°. The torchère-centred shading yields to the owner's instinct; the lantern read rides
 * the pitchUp 55 look-up. */
export const EAST_TURN_1: Vec3 = [90.5, FLOOR_Y + 3.0, 5.2];
/** M3's subject (mg-block-turn): the east wall at bay 9's portraits — the turn's second far
 * anchor. mg-block-turn re-shade (the owner's literal 15 %): z 9.6 → 8.34 lifts the second
 * leg's share 13.2 → 15 % — the bearing 27.0° east (atan 4.25/8.34 = 8.341), pitch +3.4°.
 * The named cost: the M3 frame centre now sits on bay 9's portraits, the door ≈8° off centre
 * (was the door's north torchère at candle height, the door 5° off). */
export const EAST_TURN_2: Vec3 = [90.5, FLOOR_Y + 2.2, 8.34];
/** M3b (mg-approach-split, the owner's two-click ask): the mid-approach rest on the axis at
 * z 6.0 — the second east-wall far anchor. From M3b the gaze carries the bearing
 * atan(4.25/2.66) = 57.99° ≈ 58° east (27° at M3 + the first sub-leg's 31°; the split's
 * 31/32), pitch +0.6° — the door's centre height (FLOOR_Y + 1.7; the instruction's «the
 * door's mid»; the 2.6 figure read high). The shorter gap rides the same 1500 ms/gap →
 * ≈ 4 m/s (the jordan pace — free). */
export const EAST_TURN_3: Vec3 = [90.5, FLOOR_Y + 1.7, 8.66];
/** M4: the St George doors — the real opening the mg-1812-look round built into the east
 * wall's last bay (design-gallery §2.5's seat; DECISION-1 of that round): wall plane x 90.5,
 * centre line z 12.5, 1.9 × 3.4 m, the leaves runtime-hinged. The door centre sits 1.7 m up.
 * mg-approach-split: the stop declares the settle share 0.3 — 30 % of the M3b→M4 leg's arc
 * plays AFTER the body stops (the owner: «like 30% of the camera rotation is done after the
 * movement stops on the last move»; the square's monument-pause feel). */
const ST_GEORGE_DOORS: Vec3 = [90.5, FLOOR_Y + 1.7, 12.5];

export const contract: RoomContract = {
  id: 'military-gallery',
  title: 'data.title1812',
  bounds: { min: [82.0, FLOOR_Y, -40.0], max: [90.5, FLOOR_Y + 9.6, 15.0] },
  rail: {
    // R22-ux (owner ruling): yaw rows square the gaze on the portrait walls — 90 on the axis,
    // where both walls sit at ±90 from the due-south framing; no row exceeds 90, so a look
    // never faces back past the side. Pitch rows are unchanged: at 4.2 m the five-row ladder
    // spans −3.6..+35.2°, inside the 55° frame at every axial stop's pitchUp.
    stops: [
      {
        // R22-ux: yaw 90 brings the north end-wall corners (2 m behind) into the frusta union.
        id: 'M0',
        position: [AXIS_X, EYE, -38.0],
        subject: AXIS_FAR,
        look: { yaw: 90, pitchUp: 25, pitchDown: 10 },
        caption: 'caption.m0',
      },
      {
        // R18-ux D5: on the axis; the west block became a drag reward — it lies due west, so
        // the R22-ux yaw-90 row lets a drag-left square on it.
        id: 'M1',
        position: [AXIS_X, EYE, -25.0],
        subject: AXIS_FAR,
        look: { yaw: 90, pitchUp: 25, pitchDown: 15 },
        caption: 'caption.m1',
      },
      {
        // R18-ux D5: the lantern became the drag reward (pitchUp 55 keeps it as the look-up).
        // mg-block-turn: the subject pre-turns east — EAST_TURN_1, bay 9's centre column at
        // row-3 height (the split's 15 %: M1→M2 carries 13.5°; the owner's literal 15/15/55
        // re-shade); the lantern read rides the pitchUp 55 look-up.
        id: 'M2',
        position: [AXIS_X, EYE, -12.5],
        subject: EAST_TURN_1,
        look: { yaw: 90, pitchUp: 55, pitchDown: 0 },
        caption: 'caption.m2',
      },
      {
        // R18-ux D5: z 9→0, so the monarch wall reads at 14.9 m. The corner flag retired with
        // the mg-1812-look round's DECISION-1: M4 re-sited ONTO the axis makes M2→M3→M4 one
        // collinear run — the flag's run split and the walk's hard stop both lost their seat,
        // and the visitor reaches the door in one walk.
        // mg-block-turn: the subject pre-turns east — EAST_TURN_2, bay 9's portraits (the
        // split's 15 %: M2→M3 carries 13.5°; the owner's literal 15/15/55 re-shade, the
        // torchère-centred shading retired); the monarchs stay the drag-left reward (MONARCHS,
        // exported). The last click keeps ~63° instead of 90 — the body already faces the
        // door's wall. The named cost: the frame centre sits on bay 9's portraits, the door
        // ≈8° off centre.
        id: 'M3',
        position: [AXIS_X, EYE, 0],
        subject: EAST_TURN_2,
        look: { yaw: 90, pitchUp: 20, pitchDown: 10 },
        caption: 'caption.m3',
      },
      {
        // mg-approach-split (the owner's two-click ask, the new verdicts: «ok let's separate
        // into two moves… like 30% of the camera rotation is done after the movement stops on
        // the last move»): the mid-approach rest — M3b at z 6.0, the subject EAST_TURN_3 (the
        // 58° east bearing; the split's first sub-leg 31°). The rows copy M3's (the R22-ux cap
        // law holds: the row ±90 from the 58° base composes −32..+148 — the east overshoot is
        // the drag reward, the west read cuts to −32).
        id: 'M3b',
        position: [AXIS_X, EYE, 6.0],
        subject: EAST_TURN_3,
        look: { yaw: 90, pitchUp: 20, pitchDown: 10 },
        caption: 'caption.m3b',
      },
      {
        // mg-1812-look DECISION-1: on the axis at the door's centre line, facing due east —
        // the doors whole at 4.25 m between the two torcheres. The yaw row ±15 (was 40): the
        // R22-ux cap law holds (no row exceeds 90; the row squares the east wall it faces),
        // and the west wall stays read from the axial stops, 141.7° round.
        // mg-approach-split: the settle share 0.3 — the M3b→M4 leg's arc plays 70 % in the
        // walk, 30 % across the post-stop tail (the square's settle feel; the kink-free
        // clock). The last sub-leg carries ≈32° (the split's 55 % hold: 31 + 32 = 63).
        // mg-black-tail: the slice law — 0.405 of the arc rides the time clock, 0.105 of it
        // before the rest, exactly 0.300 after; the owner's 30 % literal holds by construction.
        id: 'M4',
        position: [AXIS_X, EYE, 12.5],
        subject: ST_GEORGE_DOORS,
        look: { yaw: 15, pitchUp: 15, pitchDown: 10 },
        settle: 0.3,
        caption: 'caption.m4',
      },
    ],
  },
  // Baked in R4 (three states, the kit/arch resolution split, white points); the module reads
  // the MANIFEST's all-or-nothing row and mounts dark until then — honest, never fake-lit.
  lighting: { states: ['day', 'dusk', 'nightChandeliers'], blend: 'lightmapBlend' },
  neighbors: [
    { to: 'jordan', airlock: 'landing-airlock' },
    // DECISION-1 (the appended hall): the east end's doorway — the throne-airlock's other end.
    { to: 'st-george', airlock: 'throne-airlock' },
  ],
  budget: {
    trianglesMax: 60_000,
    drawsMax: 19,
    // Raised 1_000_000 -> 1_200_000 after the owner's ruling (R4) — the cap was a
    // pre-light plan estimate; the lit room measured 1,131,373 B of ktx2 (the
    // jordan-class sharp-light content: 219-264 K per 2048 lm + the atlas 419 K).
    // Raised again 1_200_000 -> 2_650_000 for atlas v2 (the 3072² portrait atlas:
    // ≤ 1.9 M fence + the measured 712,391 B of the other ktx2): third figure,
    // atlas v2, owner ruling 2026-11-01.
    // Raised again 2_650_000 -> 2_800_000 for the lm sRGB reencode (the LM_OETF law,
    // mg-block-turn): measured 2,719,072 B, the fence P ≤ 4/255 PASS — the owner's
    // G1 grant 2026-11-29.
    textureBytesMax: 2_800_000,
    payloadBytesMax: 4_000_000,
  },
};
