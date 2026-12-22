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
 * mg-block-turn (2026-11-29): the 89.9° M3→M4 pan was pre-distributed over the three clicks
 * to the owner's literal 15/15/55 re-shade (DEC-062) via the EAST_TURN far anchors on the
 * east wall's face. The door-look ruling (the owner's live verdict 2026-11-30, mg-black-tail)
 * retires that machinery: the approach's rests (M2/M3/M3b) look straight at the St George
 * doors — the turns ride the walks; M0/M1 keep their entrance looks.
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
/** M4 — and, per the door-look ruling (the owner's live verdict 2026-11-30), every approach
 * rest's subject: the St George doors — the real opening the mg-1812-look round built into
 * the east wall's last bay (design-gallery §2.5's seat; DECISION-1 of that round): wall
 * plane x 90.5, centre line z 12.5, 1.9 × 3.4 m, the leaves runtime-hinged. The door centre
 * sits 1.7 m up. M3b→M4 is one locked dolly (equal subjects: the shared point held
 * bit-exact; the mg-black-tail round retired the after-stop settle from M4). */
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
        // The door-look ruling (the owner's live verdict 2026-11-30): the approach's rests
        // look at the doors — the subject is ST_GEORGE_DOORS (the mg-block-turn far anchor
        // EAST_TURN_1 retired); the turn rides the M1→M2 walk. M0/M1 keep their entrance
        // looks.
        id: 'M2',
        position: [AXIS_X, EYE, -12.5],
        subject: ST_GEORGE_DOORS,
        look: { yaw: 90, pitchUp: 55, pitchDown: 0 },
        caption: 'caption.m2',
      },
      {
        // R18-ux D5: z 9→0, so the monarch wall reads at 14.9 m. The corner flag retired with
        // the mg-1812-look round's DECISION-1: M4 re-sited ONTO the axis makes M2→M3→M4 one
        // collinear run — the flag's run split and the walk's hard stop both lost their seat,
        // and the visitor reaches the door in one walk.
        // The door-look ruling (2026-11-30): the subject is ST_GEORGE_DOORS (the far anchor
        // EAST_TURN_2 retired) — the turn rides the M2→M3 walk; the monarchs stay the
        // drag-left reward (MONARCHS, exported).
        id: 'M3',
        position: [AXIS_X, EYE, 0],
        subject: ST_GEORGE_DOORS,
        look: { yaw: 90, pitchUp: 20, pitchDown: 10 },
        caption: 'caption.m3',
      },
      {
        // mg-approach-split (the owner's two-click ask): the mid-approach rest — M3b at
        // z 6.0 (the last click split in two; the shorter gap rides the jordan pace, free).
        // The door-look ruling (2026-11-30): the subject is ST_GEORGE_DOORS (the far anchor
        // EAST_TURN_3 retired) — the M3b→M4 leg becomes one locked dolly (equal subjects:
        // the shared point held bit-exact; the last sub-leg's turn is the dolly's own
        // parallax). The rows copy M3's (the R22-ux cap law holds; the east overshoot is
        // the drag reward).
        id: 'M3b',
        position: [AXIS_X, EYE, 6.0],
        subject: ST_GEORGE_DOORS,
        look: { yaw: 90, pitchUp: 20, pitchDown: 10 },
        caption: 'caption.m3b',
      },
      {
        // mg-1812-look DECISION-1: on the axis at the door's centre line, facing due east —
        // the doors whole at 4.25 m between the two torcheres. The yaw row ±15 (was 40): the
        // R22-ux cap law holds (no row exceeds 90; the row squares the east wall it faces),
        // and the west wall stays read from the axial stops, 141.7° round.
        // The live verdicts 2026-11-30: the after-stop rotation reads robotic — the arrival
        // lands on the committed framing directly (the settle share leaves the contract;
        // the slice law stays as the opt-in machinery in src/camera/rail.ts, the contract
        // stops opting in), and the approach's rests share this subject (the door-look
        // ruling; M3b→M4 one locked dolly).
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
    // DEC-064: the throne-airlock neighbor to St George's Hall is retired with the room
    // (backlog, docs/parking-lot.md); the east-wall door leaves stay closed in place.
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
