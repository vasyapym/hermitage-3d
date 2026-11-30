# mg-black-tail — the round archive (the branch mg-black-tail-lane, 2026-11-30; merge on the owner's word)

The owner's PARALLEL round: the changes live in the worktree `agent2\hermitage-3d-mgblacktail`, the branch mg-black-tail-lane off main 146baa8; the merge waits for the owner's word; the FULL gate deferred (the owner rules by last finish).

## The task and the owner's words

Two items (verbatim): «1. Some of the photos/paintings (of generals?) in this room got black. i.e. they are empty with total black placeholder instead of them. I haven't noticed them before, they might have got removed accidentally in previous rounds.» · «2. The last click on Forward button, i.e. the click prior to entering St George's Hall. The previous session's agent understood me incorrectly. The last camera rotation should be smooth, not jerky (currently it is like that). I like how it is as of now; only the last bit when it makes a jerky move - make it smooth and consistent with the last click's camera rotation.» The standing trust frame + the sitting-page conduct; brief 49 composed to the creative (the ruling landed byte-exact through the collapsed-paste restoration).

## What landed

- **The settle slice law (item 2; brief 49, the creative's ruling; commit b623f70):** `LOOK_TAIL_LEAD_MS = 300` (the slice starts before the predicted rest — the brake's closed form knows its remaining time) + `LOOK_TAIL_MS = 600` (ends after the rest), ONE smoothstep across both; the slice share is DERIVED — `sliceShare(settle) = settle / (1 − smoothstep(1/3))` = 0.405 for 0.3 — so exactly 30 % of the arc plays after the rest for ANY brake length (the owner's literal holds by construction). The turnaround + the reduced-motion cut clear a live slice; the drain reads a 1e-6 ms completion tolerance (the FP landing); the fold's progress on the t/ms law. Pins: the pace window ≥10 ≤22°/s across [rest−150, rest+450] (the measured peak 21.6 = the click's own pace), the rest-identity ±5e-7, the departure + cut pins; rail-b9's field + held-look tests re-pinned on sliceShare; the capture margin 300 → 1000 (LEAD+TAIL+100). JS +100 gz measured (300,580/350,000). The rest frames bit-identical ×6. Validate green (tsc 0, biome, vitest 1455, build, budget, records-check). DEC-063 amended.
- **The silk remedy → superseded by the portraits (the owner's live arc, 2026-11-30):** the silk tone fix (SILK_BRIGHTNESS ×2.5, the atlas 1,519,624) landed first (07d4cc8); the owner's verdict «green is a bit too prominent. can't we just put random pictures of generals there?» superseded it: the 13 silk panels now carry the OMITTED SITTERS' PD portraits (12 found in the already-transcribed registered rows + one approved Багратион Dawe repeat on two frames; 0 substituted, 0 missing) — the delta repaint through the committed tool (the atlas **1,527,168/1,900,000**, sha 84457499…; determinism ×2; the atlas slice 125+1 green; the capture: canvas_323 = a uniformed face, maxSum 131 vs 7). ATTRIBUTIONS regenerated. The SILK_BRIGHTNESS dial + the procedural silk tile leave the roster's cells (the dead-code question rides the review pass).
- **The settle's live verdict → landed (2026-11-30):** the owner on the live slice: «i don't like it that the movement stops and then it rotates. it looks robotic» — the after-stop rotation retired: M4's `settle: 0.3` left the contract (the arrival lands on the committed framing directly; the slice law stays as the opt-in machinery — src/camera/rail.ts + src/world/registry.ts untouched; its tests moved onto a synthetic three-stop rail in tests/rail-walk.test.ts, the mg-approach-split describe retired). The door-look ruling landed with it: «i want the camera rotation to look to the door on the stopping points which proceed the last one» — M2/M3/M3b's subjects → ST_GEORGE_DOORS (the EAST_TURN_1/2/3 far anchors retired; M0/M1 keep their entrance looks; M3b→M4 one locked dolly). Re-points: the stops.test.ts swing rows ×4 (13.7→9.8, 13.5→9.1, 31.1→14.4, 32.0→56.8); the e2e slice (the smoke's leg table/walk counts, the touch-rail's STOPS map) needed none — the pins are index-based.

## The diagnosis chain's corrections (the honest record)

1. The «13 umber slots 8–20» = a MIRRORED reading: the mg-lm-plate 2048 render flips (compressed textures ignore flipY); the atlas was healthy — the flat cells are exactly the reserved band 344–356 (the law's own paint).
2. The «GLB UV transposition» = a mis-aimed raycast; the corrected ray verified canvas_326 verbatim-parsed AND rendering fine (it is the top-edge sliver).
3. The first kit census inherited the flip; the TRUE decodes (the native 1024, texel-exact) corrected it.
4. The black's cause settled by the material bisection in the live app: albedo-only = green silk; light-only = warm dark; the room's CANVAS = A×D (13.9 measured / 13.5 predicted). The runtime/merge/GLB/atlas all exonerated.

## Instruments added

tools/probes/mg-ktx2-mip0.mjs (the orientation-correct mip-0 decode, 3072/1024 texel-exact) · the paint-missing / paint-silk stages in tools/gallery/import.mjs (the delta lineage: the digest+lock+manifest re-pins, the no-op gate) · black-frame-probe.mjs (the raycast chain dump at a stop) · the slot scan's `--true` orientation flag.

## Parked / pends

- The sitting verdicts: the silk tone (×2.5 — a re-dial is a ~5-minute re-encode) + the tail's feel (the live link on the sitting page) — the owner's eye.
- slot 186 (ge-7854, Шербатов 1): the source itself is very dark (p50 27–29) — visible, but dark; a source swap = a separate decision.
- The kit-day chart reads darker than kit-night (the day 36.4 < night 79.3 mean) — the recorded anomaly, unruled; the room's day look was the owner's accepted trade.
- caption.m3b — the sitting word pending (the mg-approach-split's debt).
- The review pass + the FULL gate — the owner's call on the timing (the last-merge law).
