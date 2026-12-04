# eagle-crisp — the eagle plate: the heads, the line hierarchy, the crisp encode

The round: the owner's four items (2026-12-04) — the eagles' low-resolution read
("crisp" look), the goose heads ("a very amateur drawing"), the Forward press's
look-up ("no reason (at least for now)"), an optional creative improvement; "The
creative model comes up with decisions - we trust its rationale and taste".
Continues the sg-redraw round's eagle item (2026-12-03). The round ran ON MAIN,
serially, no lane branch. The vault:
`03-3_projects/hermitage-3d-2026-12-04-eagle-crisp/round-1/` (briefs 15–21, the
replies, the harvests, DECISION-15.md, verify-15/18/21.md, FINDINGS.md,
17-measure.md).

## The decision (brief 15, Fable 5.2)
- The adopted plan: six briefs, one encode point, the measure before the bytes,
  the cheapest first (the camera).
- The record's amendments (DECISION-15.md carries nine): the capacity ruling
  (taste → Fable 5.1, purely mechanical → Sol 6.1); the census/witness alignment
  accepted (the +88 exported triangles land at the next rebuild, inside the
  budgets); the R3 size amended (UASTC from the 2048×1024 raster); the glb sha
  `30d0631d` retired at the encode; R2's scope (the room's whole albedo set, the
  lightmap path untouched).

## The trail
- Brief 16 (Sol): the hall's five stop aims levelled to eye height; the old
  subjects kept recorded-not-steering (the B9c gallery precedent); the look
  limits re-centred (the aim-referenced envelope preserved); the canopy's crownY
  pinned to the recorded THRONE_RISE (the naive subject edit would have dropped
  the crown — the glb would have changed); the hand mirror in contract.ts; the
  new level-aims pin. validate green (~1 min measured). The emitted census
  shifted +88 exported triangles (50 faces: gilt +54, flame +34) — the witness
  cone now equals the runtime's drag envelope.
- Brief 17 (the orchestrator's execution — the measure, no relay): the plate's
  footprint 230×138 px at 1080/55° from H4; the sampled mip level 3; texel/px
  0.56 → 1.1 after the raster change; the R-rule verdict: R1 (the aspect-true
  raster), R2 (anisotropy — absent), R3 (UASTC — the sampled-mip ETC1S RMSE
  15.4–17.4 vs UASTC 3.4–3.8, maxDelta 144 vs 40) all fire. The tables:
  `round-1/17-measure.md`.
- Brief 18 (Fable 5.1): the head redraw — the skull block 142×114 u, the flat
  crown over a jutting brow, the eye high under the brow, the short deep hooked
  open beak with the tongue and the dark gape, the tufted tapering neck, the
  head scale ≈1.26. verify-18: the spatial constraints all hold (the frame's top
  clearance ~19.5 u binds the crown seat; the great crown's zone clears by 27.4
  u; the mirror ≤785; the ribbon tips ≥30 inside the skull; the body collision
  clear). Two sitting items: the throat corner's ~0.5 px dark edge (the skull's
  closure partly outside the gilt band — may read as the intended jaw-neck
  line) and the 78-cap healed by the gilt (invisible).
- Brief 19 (Fable 5.1, optional): the line-weight hierarchy matched to the new
  head — the form outlines 8–9 units (one screen px at 1080 from H4), the tail
  quill 15 at its 0.54 scale, ribs/highlights/scallops/links stay 5–7 as tone.
  verify: the finds unique; the smoke raster ×2 identical.
- Brief 20 (Sol): R1 (PICTURE_SIZES eagle → 2048×1024; the verified PNG
  installed, sha `26f6cb93…`, ×2 identical), R2 (anisotropy in loaders.ts, the
  roomId guard), R3 (the per-slot map: the eagle UASTC+zstd, the others keep
  ETC1S q128; the own-key guard after the review). The encode chain bpy + gltf
  (~25 s) + manifest (the sg-redraw lesson: the manifest step is separate and
  was the missed one then).
- The review (astra-6.2, 8/10): 3 fixed (the level-aims pin re-scoped to the
  aim guarantee; the sweep fixture's degrees-then-tangent interpolation — the
  stricter cone certified every exported face; the own-key guard), 1 declined
  (the anisotropy scope — no defect), 2 deferred (the stale-lightmap UV
  comparison at the next bake; the RELIEF wiring refactor), 1 sitting material
  (the throat corner; the body stroke crossing the neck roots at 8 units —
  reverting the stroke alone is separable; the open-beak gap's contrast over a
  gilt feather). FINDINGS.md in the vault.

## The determinism and the encode
- The eagle PNG 2048×1024: 1,299,134 B, sha256 `26f6cb93…` (×2 identical).
- The encode: bpy + gltf (~25 s) + manifest; the glb REBUILT 199,900 B, sha256
  `aa40ff6d…` (was 198,460 / `30d0631d` — the witness alignment's +88 exported
  triangles materialised at this rebuild; tris 30,114 → 30,202).
- The four albedo ktx2s: eagle-plate 1,138,456 B (UASTC+zstd; was 308,773
  ETC1S q128) · ornament-gilt 215,817 · ornament-parquet 217,086 · relief
  71,201 (all ETC1S, unchanged).
- texture 1,642,560 / 2,400,000 · payload 1,887,927 (the manifest sum) /
  1,892,302 (the budget gate's count) / 4,000,000 · draws 17/24 · tris
  30,202/70,000.

## The gates
- The branch gate (`pnpm validate`): GREEN ×3 measured (after the camera brief;
  after the encode + the format fix; after the review fixes) — vitest 1,469
  passed / 2 skipped (85 files), typecheck, biome, build, budget (the payload
  room st-george 1,892,302 / 4,000,000), records-check green; ~21 s. The plate
  briefs' own gate ran at the encode point (the raster ×2 equal shas), per the
  plan.
- The FULL e2e battery (`pnpm exec playwright test`): the quiet verdict run — **PASS with the
  declared flips**: 100 passed / 4 failed / 22 skipped (35.4m), the four = exactly the declared
  flip classes (golden-s1-noon + the S0b pair: the wp-crisp class; golden-dec-night: the
  wp-night class), the pixel diffs identical to the first (non-quiet) run 50.9m (11311 /
  132391 / 19733 / 108173 px); **no new failures** — the st-george smoke + touch-rail walked
  green (the keyboard walk reached every stop). The re-baseline rides the sitting.
- The sitting: PENDING — the owner reads the eagle in the room from H4 (the
  plate ~12–19° above a level aim; drag to centre) and rules on the crisp read,
  the heads, the level walk, and the sitting items (the throat corner; the body
  stroke at the neck roots; the beak gap's contrast; the sg-redraw plates fold
  in).
