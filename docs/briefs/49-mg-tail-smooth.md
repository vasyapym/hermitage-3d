Answer as a chat model — no agentic operations. Do not run tools, commands or tests, and do not change any of your settings; an agentic session does all of that.

There's a 10–15-minute time limit for you to output your answer — i.e. thinking even shouldn't last over that time period. After that there's a hard stop which is not graceful — unfortunately, your progress gets lost. It seems to me that the only solution is for you to output even if the result seems unfinished to you, because the priority for you is to finish on time, not to dwell thinking about finer details and nuances. The other reason for that is diminishing returns on time spent — your answer will be good enough if you spend thinking on the task either 15 or 40 minutes. 1. If you output only partly then that can be continued in a new session, which is better than nothing. 2. If you output as specs then the mechanical writing of code can be done by the orchestrator (a smaller model which sets the task and then integrates, tests it).

You are the room's engineering lead for this round. The orchestrator hands you the room's committed source tree inside this brief and takes your work back — it integrates, runs the bake chain, and validates everything against the repository's own gates (build chain, budgets, the tests it writes from your pins). Everything you may consult is inside this brief. Every brief is a fresh session — carry forward whatever the reply itself needs.

## The task
Rule the settle tail of the Military Gallery's last Forward click (M3b→M4, the approach to St George's Hall): the post-stop camera rotation reads jerky today; make that last bit smooth and continuous with the rotation the click itself plays. Everything else in the approach stays committed — the owner likes it. (Standing grant: we own the codebase, rewrite freely.)

## Facts (observed; a settled decision is a fact too)
- The owner, today (verbatim): «The last camera rotation should be smooth, not jerky (currently it is like that). I like how it is as of now; only the last bit when it makes a jerky move - make it smooth and consistent with the last click's camera rotation.» — the click prior to entering St George's Hall.
- The residue this re-opens (the vault's task-2.md, verbatim): «good. though the last click still feels like the character is sliding or something. bit dramatic. can there be done something which is not non-trivial?» — the brake fix landed after it — «ok i guess this is fine. maybe i'll fix it later.»
- The standing trust frame (the room's settled word): «As it always goes - the creative model comes up with the solution and decision - we trust its rationale and taste.»
- M4 is the only settle-declared stop: `settle: 0.3` (rooms/1812/contract.ts:163) — the M3b→M4 arc ≈ 32° plays 70% during the walk (rail.ts:344-345), 30% ≈ 9.6° across the post-stop tail (rail.ts:798-811).
- The tail clock LOOK_TAIL_MS = 240 (src/camera/rail.ts:208), bound by its own comment: «240 stays inside the harness's 300 ms arrival margin (the capture-safety law; the 2026-11-17 costing's bound)».
- Computed from the committed constants: the M3b→M4 walk ≈ 6.5 m at ≈ 4 m/s ≈ 1.5–1.7 s, carrying ≈ 22.4° across the last LOOK_LAG 0.9 (smoothstep, zero end slopes) ≈ 16°/s avg; the tail then plays ≈ 9.6° in 240 ms ≈ 40°/s avg, peak ≈ 60°/s — a ≈ 2.5–3× pace step exactly where the body stops. That step is the jerk the owner reads. The authoritative check is the live capture, not this arithmetic.
- The machinery is shared, not 1812-local: LOOK_TAIL_MS is pinned by tests/rail-walk.test.ts:176 (toBe 240), named by tests/st-george-wiring.test.ts:432 (a law-phrase regex), and the capture harness carries the arrival margin SETTLE_MARGIN_MS = 300 (tools/probes/mg-look-capture.mjs:40). A longer tail must move every consumer of the 300 ms arrival assumption, or captures/e2e shoot a still-moving camera.
- The owner's earlier rulings stand unless you rule against them: «like 30% of the camera rotation is done after the movement stops on the last move» (the two-move split, DEC-063) and the accepted brake WALK_BRAKE_MS 1200 (rail.ts:190).
- Budget: this round's declared shared-JS reservation is ≤ +300 B gz (docs/budget-ledger.md, the mg-black-tail-lane row); the tail tune is runtime behavior and declares its delta against the shared envelope.
- Standing situation (the owner's directive, docs/STATE.md «Standing situation»): a verdict-law can hold and still face an un-enumerated task space — how this repair advances (enumerate-first, rule-per-class, scope reduction, another disposition) is your call; the entry marks a situation, not a procedure. This round's measured class: the post-stop pace step (the numbers above).

## Assumptions (mine; may be wrong — mark or drop)
- The complaint is the tail's PACE (a speed step at the stop), not its share — the 30%-after-stop ruling and the ≈ 9.6° amount stay; the open dial is the tail clock and its easing. Challenge if you read the owner differently.
- «Consistent with the last click's camera rotation» = the tail's angular pace continues the walk-gaze pace (no step up at the stop), not merely a re-eased curve of the same 240 ms.
- The tail clock is global (every settle arrival rides it); M4 is today the only settle-declared stop, so the blast radius is the machinery's consumers, not other rooms' looks.

## Open questions (mine)
- None blocking; if you want the reduced-motion or touch paths re-checked, name them in the ruling.

## Context and code (verbatim; labelled with path)
rooms/1812/contract.ts:138-165 — the M3b/M4 stops (the settle share), current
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
        id: 'M4',
        position: [AXIS_X, EYE, 12.5],
        subject: ST_GEORGE_DOORS,
        look: { yaw: 15, pitchUp: 15, pitchDown: 10 },
        settle: 0.3,
        caption: 'caption.m4',
      },
src/camera/rail.ts:185-208 — the walk constants + LOOK_TAIL_MS, current
/** The walk law's declared pacing (the movement-ux ruling §1.4; STEP/SCROLL glides retired):
 * one typeface of motion — presses assert intent, the pace never multiplies, and every leg
 * cruise-runs the stop gaps. */
export const WALK_CRUISE_MS = 1500; // ms per stop gap at cruise — the sustained walking pace
export const WALK_ACCEL_MS = 420; // the rest → cruise ramp; covers 0.14 gap from rest
export const WALK_BRAKE_MS = 1200; // the cruise → rest ramp; an early brake uses T = 2r/v (≤ this)
// mg-block-turn (the owner's slide fix, the feel-tune class): 700 → 1200 — the deceleration
// starts earlier (the brake horizon widens to v·600 = 0.4 gap), so the post-turn arrive tail
// READS as braking, not sliding. GLOBAL: every leg's arrival softens (the owner's accepted
// trade). The 1812's slide-read is partly the room's long legs at a global pace tuned for
// shorter gaps (the jordan's reference legs run 3.0–4.3 m/s at the same 1500 ms/gap, the
// 1812's 8.3) — a per-room pace dial is the named bend NOT taken now.
export const WALK_LEASE_MS = 600; // a tap's intent grace — taps ≤ this far apart never brake
export const WALK_HOLD_MS = 300; // held duration at release that a HOLD needs (intent ends now)
export const REDUCED_DWELL_MS = 600; // the reduced-motion cut cooldown (one cut ≈ 1.7/s)
/** B9c (2026-11-17, supersedes B9b's LOOK_LEAD): the gaze plays its whole arc across the LAST
 * LOOK_LAG of the anchor's remaining segment and holds the anchor's aim before it. Bounded dial,
 * 0 < LOOK_LAG ≤ 1: 1 = smoothstep over the whole segment (no hold); the trail strengthens as it
 * falls. The end beat does not move with the dial (a position law rests with the body). */
export const LOOK_LAG = 0.9;
/** mg-approach-split (the B9d realization): the settle tail's clock — the post-stop slice of a
 * settle-declared leg's arc plays across this span after the body rests. 240 stays inside the
 * harness's 300 ms arrival margin (the capture-safety law; the 2026-11-17 costing's bound). */
export const LOOK_TAIL_MS = 240;
src/camera/rail.ts:332-346 — the frame weight (the B9c lag + the settle hold-back), current
  const remaining = Math.abs(dest - a.u0);
  const wd = remaining > 0 ? Math.min(1, Math.abs(k - a.u0) / remaining) : 1;
  // B9c: the lag — the look holds the anchor's aim across the first 1 − LOOK_LAG of the
  // remaining segment and plays its arc across the last LOOK_LAG. Written as 1 − (1 − wd) /
  // LOOK_LAG so wd = 1 maps to exactly 1 for ANY value of the dial (the fence); smoothstep's
  // zero end slopes keep the gaze-turn rate zero where the hold ends and at the stop, so
  // pass-through stops are met with a continuous (zero) rate.
  const w = smoothstep(Math.max(0, 1 - (1 - wd) / LOOK_LAG));
  // mg-approach-split: a settle-declared destination holds back its share of the incoming
  // arc for the post-stop tail — the gaze plays w × (1 − share) during the travel, the tail
  // clock completes it after the rest. The LIMITS blend keeps the full weight: the rows are
  // the destination's own the moment the body stops (the drag domain never shrinks).
  const settle = stopAt(rail, dest).settle ?? 0;
  const wg = w * (1 - clamp(settle, 0, 1));
  return { a, dest, D: committedTarget(rail, dest), w, wg };
src/camera/rail.ts:786-817 — the brake completion + the tail start, current
    } else if (step === phaseLeft && w.phase === 'brake') {
      // A brake's completion: the closed form lands ON its destination — the code swaps to the
      // exact stop parameter, never relying on a tolerance for arrival. The completion
      // DECISIONS (and the successor's intent clocks) read this slice's DRAINED clocks — never
      // the pre-slice state (a same-frame tap must not inherit its pre-drain lease).
      if (w.brakeTo !== null) {
        const j = w.brakeTo;
        // mg-approach-split: a settle-declared arrival starts the tail — the remaining share
        // of the leg's arc (the offset FROM the committed framing, the frame read a hair
        // inside the completed leg so dest = j) plays across LOOK_TAIL_MS after the rest.
        // The pre-clear anchor feeds the frame: a dragged departure's arc plays from the
        // look in force, and the tail continues the same arc.
        const settleShare = stopAt(rail, j).settle ?? 0;
        let tail: RailState['tail'] = null;
        if (settleShare > 0) {
          const f = turnFrame(rail, j - w.heading * 1e-9, w.heading, s.anchor);
          if (dist(f.a.point, f.D) !== 0) {
            const aims = arcAims(rail, f);
            tail = {
              yaw: wrapArc(aims.a.yaw - aims.d.yaw) * settleShare,
              pitch: (aims.a.pitch - aims.d.pitch) * settleShare,
              ms: LOOK_TAIL_MS,
            };
          }
        }
        s = { ...s, u: stopParameter(rail, j), walk: null, anchor: null, tail };
        const atEnd = j === 0 || j === n - 1;
        const aliveAfterSlice = heldNow || leaseMs > 0;
        if (atEnd || !aliveAfterSlice) {
          s = settle(rail, s); // the walk rests: at a rail end, or where the intent ended
          break;
        }
tools/probes/mg-look-capture.mjs:38-40 — the capture harness margins, current
const VIEWPORT = { width: 1280, height: 720 };
const SETTLE_TIMEOUT_MS = 45_000;
const SETTLE_MARGIN_MS = 300;

## Output contract
In this order: (1) the ruling — the new tail law as exact constants (the tail clock value, the easing if you change it, and EVERY consumer that must move with it: the capture harness margin, the test pins, any e2e wait — file:line each), (2) the rationale in ≤6 lines, (3) CHALLENGES bullets. Cap: ≤60 lines; hard stop at 10–15 minutes — output even if unfinished. First line, verbatim: `reply 49-mg-tail-smooth`. The artifact travels as the block below, ONE physical line between its markers, breaks replaced by the dictated delimiter, absent from the artifact — default ⏎ (U+23CE); if the artifact documents it, dictate another or ship a raw file — decoded mechanically after the cut. Trim commentary before the artifact first. End with COMPLETE on its own line; if cut off, end without it.

=== begin tail-ruling ===
<the artifact, ONE <BREAK>-joined line>
=== end tail-ruling ===

Before answering, challenge key assumptions, consider a credible alternative, and check likely failure cases; give the requested output with concise rationale and any material uncertainties.
