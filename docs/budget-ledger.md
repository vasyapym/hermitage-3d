# The budget ledger — one authoritative table of committed and reserved costs

main @ st-george merge · 2026-12-14 (the sg-sitting lane: the optical envelope's export) — the snapshot this table's historical columns are measured against (mirrors STATE's Tree label).

**What this file is:** the single place where the project's byte/triangle/draw BALANCES are kept
honest across parallel sessions. `tools/budget.mjs` measures the COMMITTED tree at build; STATE
bullets and DEC rows carry history. This file carries the CURRENT truth: committed costs per
snapshot, the reservations of in-flight branches against the shared envelope, and the headroom
that decides whether a next round's declared allowance fits. The project-course dossier
(`docs/design-project-course.md` §3, recorded 2026-11-04) set the rules; this file implements them.

**The laws (the dossier's, verbatim in intent):**
- Charge shared JS and shared assets ONCE; distinguish committed use from reserved deltas; a
  reservation is RELEASED when its candidate is abandoned (remove the row).
- Update this table at every integration (a merge into main, a closed candidate, a re-dimension).
- A declared +3,000 B gz allowance must fit the REMAINING shared envelope alongside the other
  open reservations — the declaration is a request against a finite balance, not a recurring
  entitlement.
- **DEC numbers are assigned by the integrating authority** (the session that lands the round);
  parallel branches park their DEC-ready rows and do NOT infer the next number from an old count.
- No branch spends another branch's optimistic savings before those savings land.
- Balances are nested, not additive (payload ⊃ textures; the RU chunk rides inside the JS total);
  compressed bytes do not establish decoded GPU cost or transition peaks.

**Snapshot discipline:** the committed numbers below name their commit. Re-measure with
`pnpm build && pnpm budget` at merge; never present a pre-branch table as indefinitely current.

## Shared lines

| line | cap | operating ceiling | committed (main @ records-decision · 2026-11-26) | committed (branch `rg-improve`, merged 2026-11-26) | remaining to the operating ceiling |
|---|---|---|---|---|---|
| JS gzip (all chunks) | 350,000 | 285,707 — proposed explicit ceiling, owner ratification pending (design-project-course §1); the rg-walk-tune merge lands +185 OVER it — the OWNER PLATE line (the hard CI cap holds with 61,842 spare) | 289,447 @ main, the socle re-tune, 2026-11-23 (the union merge 289,411 → +36, the derived lower-tier stretch law) | **291,653 measured at the round's close, 2026-11-25** (the P1 review batch + the DEC-054 pick-set; +2,134 over main's 289,519; RU +0) — **MERGED at the wave's slot 2/3 (the merge e72c442)**; the rg-next/rg-improve merges re-measured: 291,807 - 291,847 (+40 - the D2 emissive dial rows; the per-merge detail in the git history) | **293,483 @ the merged main, the st-george merge, 2026-11-27** (+1,636 gz — the wiring's P9 +1,642 measured on the lane base; RU +324 = 7,933); the sq-improve merge re-measured: **310,967** (+5,563; RU 7,968); the sq-improve2/shaft-rake head re-measured: **311,572** (+605); the sq-improve2/catch-under-the-lip head re-measured: **311,884** (+312); the sq-improve2/ground-bearing head re-measured: **312,324** (+440; RU 7,968); the sq-improve2/recalibration + the allowed recut re-measured: **312,339** (+15; RU 7,968); the sq-improve2/mobile-fix (the close-review's late addendum) re-measured: **312,934** (+595 — the bake law + the WebKit gate + the HUD block; RU 7,968) |
| RU strings (lazy chunk) | 12,000 | — | 7,546 @ main, the sq-facade union merge, 2026-11-23 (the jordan-next captions +97 → the sq-facade formula chips +19; the dressings law's declared RU +0 held — the +19 is the notes page's own re-wording) | +0 measured (no strings touched); the merged tree re-measured: the rg-next merge 7,609 · the st-george wiring +324 = 7,933 · the sq-fix-improve merge re-measured 7,933 (no i18n in the round) | 4,067 |
| basis transcoder | 600,000 | — | 584,862 @ main, square-env2 merge 2026-11-05 | none | 15,138 — effectively closed |
| exterior (square payload) | 4,000,000 | — | 0 @ main, square-env2 merge 2026-11-05 | none | full |
| _check canary | 500,000 | — | 37,157 @ main, square-env2 merge 2026-11-05 | none | full |
| mobile plan determinism | — | — | 717,197 B byte-identical (--check --frozen-at) @ main, square-env2 merge 2026-11-05 | none | reproducibility result, not a spending balance |

## Rooms

| room | payload | texture | tris (cap / measured drawn) | draws (cap / measured) | notes |
|---|---|---|---|---|---|
| rastrelli-gallery | 1,410,877 dir / 1,408,050 rows of 2,000,000 | 993,014 / 1,000,000 (lm 336,627/303,413/301,235 · probe 2,348 · tex 49,391 (flags 17,619 · plaster 24,945 · stucco 2,782 · band 2,133 · runner_wool 1,912)) | 110,000 / 18,091 drawn (17,233 unique) | 25 / 9 | the D2 round (merged 2026-11-26; archive 2026-11-26-rgimprove): the emission dial + the laid-stone floor; the layout drift fixed; rg-improve round 1 (PARALLEL): the threshold dress (the slab + two guard stones) and the ceremonial runner — exported-never-baked on the adopted host lightmap, +1 draw (runner_wool); the stale 861,675 corrected; rg-improve «sash»: the courtyard glazing bars - 11 x 7-member white sash (56 tris/window, plaster_pale shell dress, FLAT-clamped onto each bay's west flank cell), +616 drawn, +0 draws, layout 38df8415 held, plates/probe byte-held |
| jordan | 1,777,597 dir / 1,783,733 budget row of 7,000,000 | 1,337,949 / 4,000,000 (tex 198,347 · lm 1,133,912 · probe 5,690) | 380,000 / 36,178 (unique 11,330) | 60 / 47 | decode-cell ledger 3,372 / 4,096 (warn 3,500); slice 2b wall order (2026-11-24): +4,296 tris drawn AND unique (merged, no instancing), +3 draws (wall_order 2 + the cornice's L7 gilt slot), +0 cells (the exported-never-baked dress, the adopted host lightmap), glb 439,648 sha 38050c79… (the review batch: −236 B, the corrected flank windings); the 2026-11-24 Mac re-baseline (glb −84 / neva +9 / plafond −60 — the encoder-parity class, the owner-accepted reference switch); 2c bands day [0.2,0.45] W 0.45 · dusk [0.35,0.45] W 0.35 · night [4.0,4.5] W 4.0, κ=1; the bands fix landed 2026-11-17 (F1 the per-wall/per-tier rep split + F3 q255/clevel 2) · the ghost-split landed 2026-11-18 (the per-pier north shafts; the warn 3,500) · shared-JS delta 0 B gz |
| military-gallery | 3,713,959 / 4,000,000 (the manifest's dir total, re-measured at the mg-black-tail merge) | 2,762,972 / 2,800,000 (the atlas 1,527,168 — the omitted sitters' portraits, mg-black-tail; the G1 fence) | 60,000 / 31,090 | 19 / 17 — last 2 draws contingency | the six lm sRGB-encoded per the LM_OETF law (both charts); the omitted sitters' portraits in the atlas (the delta repaint, determinism ×2) |
| military (atlas fence) | — | 1,527,168 / 1,900,000 | — | — | the omitted sitters' portraits replace the silk cells (mg-black-tail; the painted cells byte-held within the re-encode tolerance) |
| st-george | 2,762,313 / 4,000,000 (including manifest; the st-george sitting round: the glb 510,612 B — 4,396 exported faces, the optical envelope's +1,411) | 2,238,636 / 2,400,000 (the plates 748,160 byte-held — lm/plate-{day,dusk,night}.webp, the chart 21933e09→e54cc10f re-derived, the pixel-identical reuse proved; the tex ktx2 set 1,490,476 (+25 re-encode); probe 7,760 — **the row sits ABOVE its former 85% plan gate (2,040,000): the overage inherited from the walls/atlas rounds (+25 this round), NAMED per the close ruling; RATCHET: no texture growth without an owner ruling**; the per-class cap rows (census flags) are RECORDS, not gates — the dais-standards row was violated pre-round, restated 4,500) | 70,000 / 62,474 (the plan gate 63,000 = 0.9×70,000 by the close ruling; 526 spare) | 24 / 17 | the st-george sitting round (2026-12-13): the optical envelope drove the export certificate — 1,411 bake-only faces exported (the bays 0–2 columns, the windows' panes+mullions 416, the balusters, the chandeliers…), zero reverse flips; the chart reuse PROVED (the comparison re-bake never published, drift ≤22 codes); the generation honestly re-derived e54cc10f; the ornament STOPPED by D2's own guard (24 shared capital blocks vs 48 shafts — deferred with the witness); the native witness: the striping = the balustrade's own rhythm, no texel-scale steps (S2: 15 west-pocket faces measured — the next round's first job; the S3 census) · the detail: docs/archive/2026-12-13-stgeorge.md |
| square | 123,927 / 1,500,000 (the DEC-049 KIT row + the square-next rounds + the sq-facade-art kit bytes, re-stamped at the wp-crisp merge; kit.glb 122,664 + manifest 1,250 — the exterior umbrella row reads assets/exterior = 0 of 4,000,000) | no cap | no cap / whole-frame inside the e2e caps 96/120,000 (the square-kit.ts constants 56/75,000 are STALE against the spec — the cap-pair question to the owner; measured ≤ 116,344 at dec-noon S0, the wp-crisp merge re-measure on a matched basis — the 2026-11-19-era ≤ 54,377 superseded, the intervening rounds grew the frame) | no cap / inside the e2e caps 96 draws (measured ≤ 86 at dec-noon S0, the wp-crisp merge re-measure; kit draws 6 of drawsMax 6 EXACT — the wall's five material primitives + the junction's one; the reserved slot consumed) | DEC-049 (2026-11-19): the exterior kit machinery + the node el:hq-east; DEC-038 bronze fence stands; the T2 void 42–47 % → 0.0 % · the square-next round 1 (2026-11-21, PARALLEL): the HQ joins the ONE night law — the 124 quads re-slotted by the generated lit map into the three pane slots; PANE_BASE_TONE unified; ADD golden-s0b-dec-night · the square-next round 2 (2026-11-22, PARALLEL): the HQ joins the DAY laws — the hour-driven pane albedo, the 124 white surround quads on the existing dressing slot, the wSnow-gated cornice lip merged into the cap's morph; the owner's tone ruling (0xc0b36d → 0xc0bc6d 2026-11-23: +5 % yellow — the night hue off the gold/brown axis — the eye's chain: orange → too prominent → too dark/brown → the balance found); the el:gs-junction rider on the reserved 6th draw; golden-s0b-dec-noon re-baselined (the one declared flip) |

## Open reservations

| sq-improve2 (head `shaft-rake`) | shared JS gzip ≤ **+1,500 B gz** — the per-fragment southern field + the position/normal varyings arrive, the height-only gain curve and its stations retire (the net is declared at the commit) | declared pre-commit · 2026-12-13 · one ordered batch on main · +1,967 spent through the mobile-fix commit (605 + 312 + 440 + 15 + 595) — the owner's late mobile addendum spent +595 beyond the declared ≤ +1,500, the reservation amended at the close (the hard cap holds with 37,066 spare); the sqground=0 twin arm recorded as a capture-only host addition (the owner's word: harmless, kept) |


**Update log:** cut — history lives in the round archives.
