# 2026-12-22 · St George's Hall retired to the backlog (DEC-064, retire-st-george)

Owner's words (verbatim): «Retire St George's room to a backlog, i.e. make it not available to visitors. We might continue developing it later or might make it anew - we'll see.» Reason (verbatim): «It is made mostly by smallers models. And it doesn't have the look I want.» Direct on main; no creative relay; byte-check off (standing).

## What changed on the visitor surface
- `rooms/index.ts`: the `st-george` ENTRIES row (route `/throne`, lazy chunk) and the `throne-airlock` def are removed; the live registry is square → rastrelli-gallery → jordan → military-gallery (4 entries, 3 airlocks).
- `rooms/1812/contract.ts`: the `st-george` neighbor is removed. The east-wall doorway and its hinged leaves stay in the shell (closed at rest; `rooms/1812/kit-layout.ts` still tags them `throne-airlock`, so no beat opens them).
- `src/main.ts`: `RAIL_CHAIN` ends at `military-gallery`; M4 is the route's inert end again.
- `src/i18n/en.ts` + `src/i18n/ru.ts`: `caption.m4` returns to the closed-doors wording it carried before mg-1812-look — «The doors are closed; beyond them — St George's Hall.» / «Двери закрыты: за дверями — Георгиевский зал.» (`caption.m3b` unchanged).
- A cold `#/throne` (with or without query) now resolves to `square` with `unknown-route`; the «Залы» index omits the hall; no airlock enters `st-george`.
- Pins updated: `tests/rooms-registry.test.ts`, `tests/room-index.test.ts`, `tests/entrance-title-holds.test.ts`, `tests/st-george-wiring.test.ts` (P1/P2/P4/P8 re-pinned to the retired state; P3/P5/P6 keep the kept contract/manifest), `tests/e2e/smoke.spec.ts`, `tests/e2e/touch-rail.spec.ts`.

## Kept on disk as the backlog (not deleted)
- `rooms/st-george/` (contract, room, daylight, cloth, openings, …), `public/assets/st-george/` (glb, chart, plates, manifest), `tools/st-george/`, the `tools/bpy|gltf|bake` st-george files, `tests/st-george*` (+ `tests/st-george/`), the i18n st-george keys, and the `RoomId`/`AirlockId`/`RouteKey` union values (`'st-george'`, `'throne-airlock'`, `'/throne'`) so the moved module still typechecks and its pins still run.
- `public/assets/st-george/` still counts in the payload rows (2,762,313 / 4,000,000; `lm-hard-cap` 748,160 / 748,160 OK); the room's lazy JS chunk is no longer built or shipped; shared st-george loader code stays in the main chunk.
- The backlog entry and restore recipe live in `docs/parking-lot.md` («St George's Hall — retired to the backlog»).

## Restore recipe
1. `rooms/index.ts`: import `georgeContract` again; re-add the `throne-airlock` def and the `st-george` ENTRIES row.
2. `rooms/1812/contract.ts`: re-add `{ to: 'st-george', airlock: 'throne-airlock' }` to `neighbors`.
3. `src/main.ts`: append `'st-george'` to `RAIL_CHAIN`.
4. Restore the `caption.m4` wording (and smoke BEATS) if the doors open again; re-pin `tests/rooms-registry.test.ts`, `tests/room-index.test.ts`, `tests/entrance-title-holds.test.ts`, `tests/st-george-wiring.test.ts`, `tests/e2e/smoke.spec.ts`, `tests/e2e/touch-rail.spec.ts`; re-measure the ledger.

## Gates on the retirement tree
- `pnpm typecheck`: clean. `pnpm lint`: exit 0 (183 pre-existing warnings, 0 errors). `node tools/records-check.mjs`: green.
- Build / budget: `pnpm build` ok + `pnpm budget` ok (incl. `check-plates`), JS **306,878 / 350,000 gz** (8 chunks; −22,689 vs 329,567 — the st-george room chunk 22,217 gz no longer ships; RU 7,965 vs 7,968, −3). Payload rows unchanged incl. st-george 2,762,313 / 4,000,000 and lm-hard-cap 748,160 / 748,160 OK.
- Unit suite: 100 files / 1,619 passed + 2 skipped with `pnpm exec vitest run --maxWorkers=4 --testTimeout=120000 --hookTimeout=120000`. The default-timeout run (`pnpm test`) hit 6 pre-existing 5-s timeouts (plus one 10-s `beforeAll` hook timeout) in the untouched st-george geometry suites on this 4-core Mac box; the same files pass alone with the relaxed timeout — not caused by this change.
- Targeted unit files on the retirement change: `tests/rooms-registry.test.ts`, `tests/room-index.test.ts`, `tests/entrance-title-holds.test.ts`, `tests/st-george-wiring.test.ts`, `tests/mobile-capture.test.ts` — 5 files / 77 passed.
- e2e: Playwright `--list` parses `smoke.spec.ts`, `touch-rail.spec.ts`, `index-dialog.spec.ts` (39 tests); the CI smoke job rides the push. No golden touched (the hall has no golden).
- Earlier round gates on `32e580b`: `sg-shadow` close record `docs/archive/2026-12-22-sgshadow.md`.

## Debt moved from STATE Owed (retired with the room)
- `- The sg-room stills' re-capture — the probe's stop-seat on a cold deep-link is unverified (the close-ups were never captured) — closes when: the probe fixed, the nine pairs re-captured → round-1/FINDINGS.md`
- `- st-george sittings — owner's eye at deployed build: improve cloth + light + shadow round (walk if live; «raw»/shadow) → docs/archive/2026-12-19-stgeorge-improve.md·2026-12-20-sglight.md·2026-12-22-sgshadow.md`
- `- sg-room / sg-improve sitting — closes on the owner's throne-group, cloth, hem and fire verdicts; heads unchanged → docs/archive/2026-12-06-sgroom.md#the-sitting`
- `- SG batteries — sg-room's verdict landed (99/5/22: the 4 prior flips + 1 box-class touch-rail); the re-baselines ride the sittings; sg-improve's retry disposition is the owner's word → docs/archive/2026-12-06-sgroom.md#the-battery-verdict`
- `- mg-black-tail — closes on portrait/door verdicts and silk dead-code disposition → docs/archive/2026-12-06-sgroom.md#carry-mg` (STATE keeps the surviving 1812 portrait/silk debt: «closes on portrait verdicts and silk dead-code disposition»)

## Ledger row displaced at retirement
The pre-retirement ledger row (its notes condensed in `docs/budget-ledger.md`; the numbers are unchanged) read:

`| st-george | 2,762,313 / 4,000,000 (including manifest; the st-george sitting round: the glb 510,612 B — 4,396 exported faces, the optical envelope's +1,411) | 2,238,636 / 2,400,000 (the plates 748,160 byte-held — lm/plate-{day,dusk,night}.webp, the chart 21933e09→e54cc10f re-derived, the pixel-identical reuse proved; the tex ktx2 set 1,490,476 (+25 re-encode); probe 7,760 — **the row sits ABOVE its former 85% plan gate (2,040,000): the overage inherited from the walls/atlas rounds (+25 this round), NAMED per the close ruling; RATCHET: no texture growth without an owner ruling**) | 70,000 / 62,474 (the plan gate 63,000 = 0.9×70,000 by the close ruling; 526 spare) | 24 / 17 | the st-george sitting round (2026-12-13): the optical envelope drove the export certificate — 1,411 bake-only faces exported (the bays 0–2 columns, the windows' panes+mullions 416, the balusters, the chandeliers…), zero reverse flips; the chart reuse PROVED (the comparison re-bake never published, drift ≤22 codes); the generation honestly re-derived e54cc10f; the ornament STOPPED by D2's own guard (24 shared capital blocks vs 48 shafts — deferred with the witness); the native witness: the striping = the balustrade's own rhythm, no texel-scale steps (S2: 15 west-pocket faces measured — the next round's first job; the S3 census) · the improvement round (2026-12-19): five runtime cloth heads — sgCloth metric attribute (1,056 B), carpet galloon, velvet falls + cords, 11-unit 3-leaf valance border, seat upholstery; code-only, no asset/chart/tape/texture/tri/draw change; JS 321,252/350,000 (+6,636 over 314,616); close ACCEPT; deferred findings: terminal-cord filter edge + bindGeometry role-0 guard · the st-george sitting detail: docs/archive/2026-12-13-stgeorge.md; the improvement detail: docs/archive/2026-12-19-stgeorge-improve.md; light round: docs/archive/2026-12-20-sglight.md (openings + daylight receivers + parquet + varnish; ACCEPT); shadow round: SHIP, 2026-12-22-sgshadow.md |`
