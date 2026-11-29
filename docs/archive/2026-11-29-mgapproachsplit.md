# mg-approach-split — the round archive (merged 2026-11-29)

The second session's own round (the mg-block-turn session continued on the branch mg-approach-split off main e4add7d), merged c835c10 after the wave's three; the FULL GATE = this session's battery, in flight on the box (the job mg-approach-fullgate, filed d376f1b — the chromium battery + the box's win32 golden set per ADR-0012 amended).

## The task and the owner's words

The follow-up verdicts (the vault task-2.md, verbatim): «ok let's separate into two moves. i want it like in palace square - like 30% of the camera rotation is done after the movement stops on the last move.» + the clarification «как в square когда он оборачивается на монумент потом обратно на дворец» + «Найди в Square-коде» (the mechanism hunt). The owner's standing frame stands («As it always goes - the creative model comes up with the solution and decision - we trust its rationale and taste»); the mandate «proceed».

## What landed

- **Move 1 — the two-click division**: the new stop **M3b** on the axis (z 6.0, the look rows = M3's ±90/+20/−10, caption.m3b DRAFT — the owner's sitting word pending). The subject **EAST_TURN_3 [90.5, 12.7, 8.66]** — the exact bearing atan(4.25/2.66) = 57.99° ≈ 58° east (27° at M3 + the first sub-leg's 31°); the height = the door's actual mid (FLOOR_Y + 1.7; the instruction's «the door's mid ≈ FLOOR_Y + 2.6» mis-stated the mid, its tan(31°) formula contradicted its own 58° text — the owner's 31/32 split and the stated intent ruled). The measured swings: **M3→M3b 31.06°, M3b→M4 32.02°** (the pins 31.1/32.0; the full rows 0.5/13.7/13.5/31.1/32.0; rail-b9's leg-5 held-look framings re-derived; the backward tap rests at M3b; the smoke's walk counts updated). The shorter gaps ride the same 1500 ms/gap → ≈ 4 m/s — the jordan pace, the free anti-slide win.
- **Move 2 — the settle (the square hunt's truth)**: the square's «оборачивается на монумент потом обратно» = the **monument-PAUSE subject chain** (S0b's subject = the Column, src/camera/square-rail.ts:36,66-70 — the look ~33° off the walk line; the pans back «onto the pavilion» at S0b→Sh ≈38.6°). **NO after-stop rotation existed in the square's code**: the position-only law forbids it and the literal B9d was costed (+120–170 gz, a clock tail) and DEFERRED to the owner's second play 2026-11-17 (the rg-move trail, docs/archive/2026-11-17-rgmove.md). The owner played it now: the Stop gains the opt-in `settle` share (src/world/registry.ts), **M4 = 0.3** — ~9.6° of the M3b→M4 arc plays across **LOOK_TAIL_MS 240** (rail.ts) AFTER the body stops: the kink-free smoothstep joins the walk's zero-rate landing at zero rate and lands on the committed framing at zero rate; the limits blend keeps the full weight; the reduced-motion cut skips the tail (no added motion); a press during the tail folds the remainder into the look (the B10 surface, no jump — pinned). The capture safety: the tail completes inside the harness's 300 ms arrival margin.

## The prices and the verification

JS +415 gz measured on the branch (297,688/350,000 — the tail state, turnFrame's wg, the arrival branch, the press fold; over the declared +100–250 reserve, the honest engine price, the owner pre-approved the move); the merged tree re-measured **300,480/350,000** (+411 — the branch's +415 less the overlap dust on the sq-night-law base). Draws 19/19, payloads/RU +0. The unit suites: stops/rail-b9/rail-walk/rail.test/rail-anchor/st-george-wiring green (the new settle-tail test pins the arrival's hold-back, the drain's exact landing, and the fold's no-jump); the FULL vitest 1,405 on the branch, 1,452 on the merged tree — one pre-existing load-flake class recorded (tests/st-george-law.test.ts P7 trips its own 5 s timeout at 81 workers under the lanes' server load; solo 1.84 s, 17/17 every run). The golden suite: zero flips from the round's commits (the M0 trio bit-identical; the gallery-G1 ×3 = the known pre-existing main drift; the 22 fixtures skipped by the guard bug — the st-george registry fence widened for the settle vocabulary, the mg-1812-look precedent).

## The union verdict

The four M3b composed look-box corners (−32°/+148° yaw × +20.6°/−9.4° pitch, the absolute poses through the app's own drag law — probes/mg-approach/) shot and LOOKED at: the vault fully coffered, the equestrian wall built, no uncoffered span, no single-quad back, no naked geometry — **the cheap branch stands, no re-bake**.

## Parked

- caption.m3b — RU «Двери Святого Георгия — ещё клик: порог в восточной стене.» · EN «The St George doors — one click more: the threshold in the east wall.» — DRAFT, the owner's sitting word pending.
- The settle feel — the owner judges the LOOK_TAIL_MS 240 tail on the live app; a longer tail (a ~500 ms class) is the first dial if the settle reads too quick.
- The gallery-G1 Mac drift + the fixtures guard bug — the tracked Owed lines (STATE); the FULL gate's box set does not touch the Mac drift.
