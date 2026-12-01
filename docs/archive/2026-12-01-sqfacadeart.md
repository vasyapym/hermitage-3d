# sq-facade-art — the Palace Square's distant-facade look (the HQ distance-read)

The round: the owner's «improve the distant building-facade artwork and its visual
readability in the existing Palace Square room» — the Guards Corps HQ east wall
(el:hq-east + el:gs-junction) read across the square from the rail's 110–134 m. The
creative ruled (the relay v2, Fable 5.2 max; accepted with two orchestrator corrections),
the mechanical relay implemented (Sonnet 5.5; its reply's four challenges resolved in brief
3 — the runner's overlap read withdrew the orchestrator's one-corner hip), the orchestrator
integrated in the PARALLEL worktree (branch sq-facade-art off main bbbd71f) and merged
here (bf2575f→the merge). The lane's records: the vault
03-3_projects/hermitage-3d-2026-12-01-sq-facade-art/round-1/ (briefs 1–4, replies, gather-1/2,
FINDINGS.md).

## The ruling (the five cues, as shipped)
- (a) THE ROOF: one continuous low hipped metal roof — eave y 20.7 (the snow lip's top),
  ridge y 24.4 at x 122, hip run 11.7, z 100–300, dark slate [0.055, 0.065, 0.062] linear;
  the full-width north hip + the south gable; 6 tris.
- (b) RELIEF BY SHADE: the body's west face a 3×4 tone-band grid multiplied onto the ochre —
  base ×0.82, string shadow ×0.55, soffit ×0.55, loggia back ×0.55; HQ_TONE_HEX stays the
  one tone; +22 tris.
- (c) THE REVEAL L: one dark quad per window (head 0.25 m / south jamb 0.18 m) between the
  surround and the pane — the 0.02/0.04/0.06 proud stack; 248 tris; the parked true-recess
  successor closed as superseded (parking-lot.md).
- (d) THE NIGHT untouched: the lattice's three stocks, the generated lit map, the
  hour-driven albedo — bit-exact; the composure reads white frame → dark L → glow under
  the roof line.
- (e) THE JUNCTION on the vocabulary (its own string course + the bands) + the two riders:
  the lit entrance (two bright-pane quads at the PIER midpoints [167.7419, 172.2581] — the
  review fix; the bay panes were coplanar) and the attic (the parapet to the coping's
  underside 21.8 — the review fix). The shafts read white on the dressing slot (the review
  fix — the ochre shafts had shipped 2026-11-19…2026-12-01).

## The measured
- Kit: HQ 1,496 of 1,500 (4 spare), junction 54, kit 1,550 of 18,000; kit.glb 122,664 B sha
  75194733405cdf…; draws 6/6 EXACT; whole-frame tris +644 worst case (×2 with the shadow
  pass), draws +0.
- The exporter route (measured in the lane's probes/col-test2–4.py): Blender 4.2.23 does
  not export FLOAT_COLOR layers; the byte layer authored sRGB-encoded lands the linear
  target (±1/255); the material-split path drops unreferenced colour attributes to white
  ubyte — the Color Attribute node in the placeholder materials carries the values
  (runtime-neutral: the mount binds every slot away by name).
- Shared JS +140 → 300,646/350,000 (the sq-hq-look laws block in square-kit.ts + the
  vertexColors flag; the declared reservation was +0–100 — the overage rides the owner's
  plate); RU 7,968; payload square 123,927/1,500,000.
- Gates: the chain (build ×2 sha-equal, the census pins, the COLOR_0 roof-tone gate; the
  census reads the STAGED glb before it touches the tree — the review fix) + validate GREEN
  (typecheck, biome 265, vitest 1,458|2, build, budget, records-check).
- The review pass astra-6.2 7/10 (FINDINGS.md): 5 fixed, 2 deferred (F6 the eave/cornice
  slit — 1–2 px sub-gate, no golden established, the fix is one 2-tri quad; F7 the stale
  «2 cm» comment), the ledger attribution corrected (the +140 is the laws block + the flag;
  a WebGL program variant is runtime GPU, not the gz bundle).

## Deferred (the owner's signals)
- The S0b golden pair (golden-s0b-dec-noon, golden-s0b-dec-night) re-baselines at the
  sitting — the declared flips; golden-dec-night/golden-oct-night at risk (the dark roof
  wedge in the S0 sliver; DEC-049's night pair measured 2 % when the wall landed); the
  baselines are darwin-only.

## The FULL gate verdict (the union tree, the owner's signal 2026-12-01)
- The quiet conditions held (the pre-run check: the OpenCode GPU/renderer processes at
  0.01/0 cores; mains, the battery 98 %).
- The chromium battery: **87 passed / 0 failed (39.3m)** — the box clean including the
  touch-rail R16 line (`ok 77`) — cleaner than the recorded Mac class.
- The goldens: **15 passed / 2 failed / 22 skipped (3.1m)** — the 2 failed = exactly the
  declared class (`golden-s0b-dec-noon`, `golden-s0b-dec-night` — the HQ look in frame;
  the received/expected/diff triplets under test-results/); golden-dec-night and
  golden-oct-night HELD (the at-risk rows did not trip); the 22 skipped = the fixtures
  guard bug (the tracked Owed).
- Verdict: the gate PASS with the declared flips — the re-baseline decision rides the
  sitting (or the owner's mechanical word); the logs: gate-battery.log, gate-goldens.log
  in the merge working tree.
- The sitting composes with the sq-night-tune one: the M3 contrast, the I4/B5 pairs, the
  device pass — and the F6 slit and the F7 comment ruled on the owner's word.
- The FULL gate (the chromium battery + the goldens) on the final merged tree, on the
  owner's signal — the last merging session's task, deferred NOT waived.

## The reservation (released; the row displaced by the union's none-shape)
| **sq-facade-art** (PARALLEL, off main bbbd71f) | shared JS: the HQ distance-read look — the one material flag (vertexColors on hq-massing) — measured **+140** gz (300,646/350,000; the delta is the sq-hq-look laws block in square-kit.ts + the flag line; the declared +0–100 covered the flag alone, the rest rides the owner's plate; a WebGL program variant is runtime GPU, not the gz bundle), release at merge · kit payload measured 123,927 of 1,500,000 (kit.glb 122,664 — the sha re-stamps at the review-fix chain), draws 6/6 EXACT unchanged, tris +322 (+644 with the shadow pass; the earlier +294 omitted the riders) | opened 2026-12-01; released at the merge (the merged tree re-measured 300,646 - the branch's +140 rides main's 300,506, no overlap dust) |
