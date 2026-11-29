# 2026-11-29 — sq-pan-creative (the wave's LAST of three)

The lane: the Palace Square's night light law + the S0b round-two pan slide. PARALLEL worktree
(`hermitage-3d-sq-pan-creative`, branch off main 1bf659c), merged no-ff into main this commit.

## The trail

1. **The S0b round-two slide** (commit 07bb2d2): the owner's second 0.85× on the pinned S0→S0b
   swing (40.7° → 34.6°) — the slide to t 0.147, [−20.462, 1.7, 214.376]; the back pan 32.6°; the
   gaps 16.0/38.4 m. The pins rode: the rail clearance 14.57437 (≥ the floor 12), the backdrop hit
   58.959 (the DEC-049 flanking bend, the bare-field fence 0.0 % held), the S0b goldens
   re-baselined once.
2. **The judgment round** (brief 2, Fable-class, staged after a rushed first attempt — the
   owner's bar: «i want it very high quality»): the verdict «the night sky lights the square» —
   the Moon as the night's sun, the mesopic dark end, the luminous white night; adopted verbatim
   (the vault DECISION-1.md). The evidence base: 20 frame captures described (5 stops × 4
   instants), the ranked faults, the computed ephemeris table (the Dec full moon 2026-12-24,
   culmination 57.0° — the verdict's ≈53° refuted upward, holds a fortiori).
3. **The design round** (brief 3): the law in three parts mirroring the sun's — the ephemeris in
   sampleSky, the disc + halo + moonlit-sky terms in the dome's fragment (the day dome
   bit-identical by the exactly-zero gates), the ONE directional slot re-used after sunset, the
   second palace-group HemisphereLight (L′ = A·√L mesopic add), the stars as the tail.
4. **The implementation** (steps 1–7, one worker rung per design stage): lunar.ts (Schlyter, 12
   perturbation terms), night.ts (the constants = the re-tune surface), stars.ts, square-night.ts,
   the rig's GLSL + the applyEpoch slot swap, the docs (the ledger reservation, the DEC-note
   stub, the licence row, architecture.md:54 «analytic sun, moon and sky»).
5. **The review pass** (astra-6.2, 8/10): 11 findings' worth — 6 fixed: the slot leak into
   interiors at a moon-up instant (the restore/replay on the room flips), the starless-shader
   compile landmine (STAR_COUNT 0 generated invalid GLSL), the star minute-cache's first-visitor
   determinism hole, the disc's missing horizon warmth, the intensity-1 claim false at −2° (the
   mesopic add re-based on the incident fill), the three Schlyter terms' signs/arguments; 2
   declined (nicer). The ledger: the vault round-1/FINDINGS.md.
6. **The desktop sitting**: «it is not so apparent but it looks good for desktop» — the law
   accepted; the 4 night goldens re-baselined (white night, dec night, S0b dec night, oct night);
   the 4 day goldens = the identity gate, 0-diff through every touching step.
7. **The stars ship 0** (dormant machinery): the t0 software-GL residue +14–20 % measured; the
   device sitting (q=t0: the stars 0 vs 24 + the frame row) = the Owed row.

## The budgets (the merged tree measures at the merge commit)

JS 300,069/350,000 at the merge (+2,796 over the wave's 297,273 — inside the released reservation +4…6 K) ·
RU 7,938/12,000 +0 · payload/tris/draws +0 (kit 6/6 untouched) · records-check green ·
the 1812 luminance fences' state unchanged (the dusk band's failure pre-exists on main).

## The gate split

The FULL gate does NOT ride this merge: the owner moved it to the second session's additional
task (the owner's word, 2026-11-29). The merged tree's validate chain + the goldens ran here.
