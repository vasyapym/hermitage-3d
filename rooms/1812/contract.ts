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
 * turn's first far anchor (z 7.5 = bay 9's centre, 20.0 m ahead): from M2 the gaze carries
 * 12.0° east, pitch +3.8° (was +2.8°). */
export const EAST_TURN_1: Vec3 = [90.5, FLOOR_Y + 3.0, 7.5];
/** M3's subject (mg-block-turn): the east wall at the bay-9/10 pier, the door's north
 * torchère at candle height — the turn's second far anchor: from M3 the gaze carries 23.9°
 * east, pitch +3.0° (was +5.9°); the door centre reads at 18.8°, ≈5° off the frame centre. */
export const EAST_TURN_2: Vec3 = [90.5, FLOOR_Y + 2.2, 9.6];
/** M4: the St George doors — the real opening the mg-1812-look round built into the east
 * wall's last bay (design-gallery §2.5's seat; DECISION-1 of that round): wall plane x 90.5,
 * centre line z 12.5, 1.9 × 3.4 m, the leaves runtime-hinged. The door centre sits 1.7 m up. */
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
        // row-3 height, 20.0 m ahead (the split's 13.5 %: M1→M2 carries 12.0° of the 89.9°
        // pan); the lantern read rides the pitchUp 55 look-up, 12° off the centre line.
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
        // mg-block-turn: the subject pre-turns east — EAST_TURN_2, the bay-9/10 pier at the
        // door's north torchère, candle height (the split's 13.2 %: M2→M3 carries 11.9°); the
        // monarchs became the drag-left reward (MONARCHS, exported). The last click keeps 66°
        // instead of 90 — the body already faces the door's wall (the split's 73.5 %).
        id: 'M3',
        position: [AXIS_X, EYE, 0],
        subject: EAST_TURN_2,
        look: { yaw: 90, pitchUp: 20, pitchDown: 10 },
        caption: 'caption.m3',
      },
      {
        // mg-1812-look DECISION-1: on the axis at the door's centre line, facing due east —
        // the doors whole at 4.25 m between the two torcheres. The yaw row ±15 (was 40): the
        // R22-ux cap law holds (no row exceeds 90; the row squares the east wall it faces),
        // and the west wall stays read from the axial stops, 141.7° round.
        id: 'M4',
        position: [AXIS_X, EYE, 12.5],
        subject: ST_GEORGE_DOORS,
        look: { yaw: 15, pitchUp: 15, pitchDown: 10 },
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
