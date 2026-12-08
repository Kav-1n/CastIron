VERDICT: PASS

# P1-review — Independent review of P1-polish (polish round 1)

- **Reviewed:** `Kav1n/p1-polish` at `40da417` against `3310daf` (6 commits, 27 files). Review branch `Kav1n/p1-review`.
- **Reviewer:** independent, Linux build server (Node 26, Playwright Chromium and WebKit), machine load 25–30 on 8 cores.
- **Overall:** all ten follow-ups do what the brief asked, inside the allowed paths (27 of 27 files). No blocker, major or minor issue. Seven nits and two informational points are listed below; none needs to hold the merge.
- **Full CI skipped on purpose** (coordinator ruling 2026-12-07 23:50: fix and polish rounds and their reviews run targeted checks only). The coordinator's batch CI on the merged result is the gate. No full E2E, coverage run or flake loop was run here.

## Checks run

| Check | Result |
|---|---|
| `npm run data:ensure`, `npm run build` | OK |
| `npm run check:bundle` | PASS, initial route 532.04 KB raw, **183.29 KB gzip** (16.71 KB headroom); preload lists 0.08 KB (`routes-*.js` only); 2 lazy CSS emitted (`WorkoutLoggerPage-*.css`, `uPlot-*.css`); the initial HTML links only `index-*.css` |
| Prettier on the changed files | clean |
| `npm run lint:changed` | 22 files, clean |
| `npm run typecheck` | clean |
| `npm run test:scripts` | 23/23 |
| Vitest `features/nutrition`, `features/targets`, `packages/core/src/text` (2 workers) | first run: 79 files, 1,078 tests, **1 failed** (N1, load flake); `checkLabel.integration.test.tsx` alone: 2/2; rerun of `features/nutrition`: **56 files, 650/650, rc=0** |
| E2E `nutrition-off.spec.ts`, desktop-chromium, 2 workers | 7/7 (17.4 s) |
| E2E `db-liveupdate.spec.ts`, desktop-chromium | 1/1 (4.9 s) |
| E2E `checkin-flow.spec.ts`, desktop-chromium, 2 workers | 10/10 (23.2 s) |
| E2E `nutrition-off.spec.ts`, iphone-webkit, `nice -n 10 --workers=1` | first run 6/7 (55.8 s): `:203` "a search right after another Open Food Facts request waits its turn" failed at load 25-30 (message not captured); that test does not call `openSearch` and this round did not change it (it steps `page.clock` and waits on a throttle). Alone with `--workers=1`: 1/1 (6.8 s). Full spec rerun with `--workers=1`: **7/7** (42.8 s). Machine load (K24/K36 class), not a finding |

## Focus-by-focus

### 1. Multi-add plural — OK
- `ask-ai/copy.ts:141-147` `reviewReadyAnnouncement(ready, total)` picks `needs`/`need` and `food`/`foods` by count. `MultiAddPanel.tsx:319` calls it, so the hard-coded strings are gone. No other hard-coded "need a fix" announcement remains (`MultiAddPanel.tsx:383` is the static left-out note).
- Pinned: `ask-ai/copy.test.ts` (1/1, 4/4, 3/4, 0/1, 2/4) and `AddFoodPage.test.tsx` (about line 581-605): "1 food ready to add", "1 of 2 foods ready. 1 needs a fix.", "0 of 2 foods ready. 2 need a fix.". The 1 and more-than-1 forms of both counts are covered. All pass.
- Side effect (fine): numbers now go through `formatNumber` instead of `String`.

### 2. TOTAL_FIRST_WORD — OK, with two nits
- `packages/core/src/text/assistant-reply.ts:311-316`: the outer `*` is `{0,4}`.
- Probe (`/tmp/p1r-probes/regex.mjs`, Node 26/V8, and `/tmp/p1r-probes/webkit.mjs`, Playwright WebKit), hostile input `≈`/`~ ` repeated N times then `a`:

  | Engine | N | old | new |
  |---|---|---|---|
  | V8 | 10,000 | 0.19 ms | 0.016 ms |
  | WebKit | 5,000 | 26 ms | 0 ms |
  | WebKit | 10,000 | 62 ms | 0 ms |
  | WebKit | 20,000 | 87 ms | 0 ms |
  | WebKit (`~ ` ×5,000) | | 21.6 ms | 0 ms |

  So the old pattern was never exponential in V8; the cost is JavaScriptCore's YARR falling back from its JIT. The author's note already says this. The task wording "catastrophic backtracking" overstates it. The bound removes the cost in both engines.
- Hedged totals still parse with the new regex: "Estimated ~ total: 650 g", "About roughly ~ total 400 g", "Approximately total – 650 g", "est. approx. about approximately total: 5" (4 hedges), "≈ total 3", "Sum: 1". Every old test case passes (122+ tests in `assistant-reply.test.ts` green).
- B5c note lines 308 and 336-339 are corrected and accurate.
- N2 (nit): five or more leading hedges no longer parse ("about about about about about total: 1" → false). That is the intended trade-off; say so in the note or keep a negative test.
- N3 (nit): the new hostile tests ('fenced ≈ a', '≈ a', 'fenced ~ a') run in V8 only with a 100 ms bound, so they pass with the old regex too. Nothing pins `{0,4}`. Suggest a 5-hedge negative test or a structural assertion on the source.

### 3. Check-in palette error — OK
- `targets/checkin/copy.ts:27-29` adds `LOAD_ERROR_TITLE`, `LOAD_ERROR_DESCRIPTION`, `LOAD_ERROR_COPY`. `CheckInPage.tsx:~86-93` checks `view === null && state.status === 'error'` first, then the already-checked-in state, then loading, so a failed proposal announces "Couldn't load your check-in. Nothing was changed. Try again." instead of "still loading". The `ErrorState` (`CheckInPage.tsx:138`) uses the same constants, so its text is unchanged.
- Test: "announces the load error (not 'still loading')…" covers both accept and keep-current and asserts that nothing was written. Passes. Loading and ready states are untouched; `checkin-flow.spec.ts` 10/10.
- N4 (nit): the test sits in the "already checked in this week" describe block; it belongs in a block of its own.

### 4. B5b-1 nits — OK
- (a) `e2e/nutrition-off.spec.ts:46-57` `openSearch` waits for the `Search results` list or the "No local matches" heading when the query is non-empty, with the file's existing `20_000` timeout. No fixed waits, no longer timeouts. 7/7 on chromium (and WebKit, see table).
- (b) `scan/lookup.ts:~169-175`: `startsWith('/') && !startsWith('//') && !includes('\\') && endsWith('/')`. Probe `/tmp/p1r-probes/base.mjs` mirrors the condition: `//host/x`, `//host/x/`, `/\host`, `/\host/`, `\\host`, `https://evil.example/x(/)`, `javascript:`, `/data/ok` and `""` are all rejected; `/data/ok/` is accepted. The new unit cases ('//elsewhere.example/', '/\\elsewhere.example/', '/data/upc\\2026/') pass. `/data/ok` is rejected only for the missing trailing slash (pre-existing rule, correct for a folder URL).
- (c) `B5b-1.md` line 136 now agrees with line 246 (Scan again next to Search foods).

### 5. checkLabel end to end — OK, one missed path (N5)
- `AddFoodPage.tsx:125` adds `needsCheckLabel(source, per)` (not custom, not recipe, `per` known, core `shouldCheckLabel`). It is used in `onLog` (:763), the serving-picker banner (:806), the picker `onSubmit` (:828) and multi-add `onSubmit` (:945). Open Food Facts search and scan already pass `flags: { checkLabel: true }` (`OffSearch.tsx`, `ResultSheet.tsx`).
- The flag fits the existing `entry.flags.checkLabel` field of the diary entry; `packages/core/src/schema` is untouched.
- New `checkLabel.integration.test.tsx` (2 tests): scan via `ResultSheet`, and Open Food Facts search via `AddFoodPage`. Each checks that the stored entry has `flags.checkLabel` true, that the diary shows "Check the label", that Fix → food editor save clears the flag and the banner goes. Passes alone. Foods without the flag: the picker test "does not show the banner for a plausible food or a custom food" covers the banner; the existing add/log tests pass unchanged.
- Behaviour broadened: the picker banner now uses `shouldCheckLabel`, a superset of the old plausibility check (adds energy density above 950 kcal per 100 g or 1,425 per 100 ml). The banner and the stored flag now agree, which is the point.
- N5 (nit): `onLogMeal` (`AddFoodPage.tsx:770`) logs saved-meal snapshots without a flag. Multi-add (:945) flags per snapshot, so a saved meal containing an implausible Open Food Facts item logs it unflagged. Suggest `flags: needsCheckLabel(snapshot.source, snapshot.per) ? { checkLabel: true } : undefined` per item. Quick add uses `energyDerived` and is fine.

### 6. B5b-2 component tests — OK
All five areas have a test. Four of the five files **already existed before 3310daf** (added in `1423d68`, an ancestor):
| Area | Test | Before 3310daf? |
|---|---|---|
| DiaryPage banner and Fix | `DiaryPage.checkLabel.test.tsx` | yes; P1 adds the read-only (v:2) entry, Fix disabled |
| AddFoodPage picker banner | `AddFoodPage.library.test.tsx` | yes; P1 adds plausible and custom food, no banner |
| MineTab links | `AddFoodPage.library.test.tsx` "Mine tab library links" | yes |
| MultiAddPanel Create food | `MultiAddPanel.createFood.test.tsx` | yes |
| Scan round trip | `FoodEditor.scan.test.tsx` (and `ScanPage.test.tsx`) | yes |
P1's new value is the integration test and the edge cases, not the five areas. `B5b-2.md:119-120` still lists follow-up 4; the author flagged it, and the file is outside the allowed paths (I1).

### 7. BELOW_BMR — OK
`BELOW_BMR_NOTICE` and `WARNING_COPY` are defined once in `targets/copy.ts:25-33`. `TargetsEditor.tsx:19,229` and `checkin/ProposalCards.tsx:11` import them. The diff's removed and added strings are identical, so the rendered text is unchanged; the existing editor and proposal tests pass.

### 8. db-liveupdate — OK
`2165899` (on integration before `3310daf`) filters catalog-only `castiron-data` announcements (`isCatalogAnnouncement`) in `e2e/db-liveupdate.spec.ts`. That fixes the boot-catalog race by filtering rather than waiting. P1 does not touch the spec. I ran it: 1/1 on desktop-chromium.

### 9. Bundle guard — OK, two nits
- `vite.config.ts`: comments only (diff minus comment lines is empty). The new comment's numbers (about 50 ms at 40 ms RTT; +80 to +170 ms on the 70 ms profile once; 0 ms with a warm service worker) match `BND-preload-review.md:29-33`. It says `resolveDependencies` is `@experimental`; verified against the installed Vite 8.4.1 type file.
- `scripts/check-bundle.ts`: budget-reason comment, `LAZY_ONLY_CSS`, `findHtmlStylesheets`, `extractPreloadDeps` (calls `stripPreloadLists` first, so format drift throws), `checkLazyCssPreloads` (wired into `main()`).
- Scratch experiments on a copy in `/tmp/p1r-scratch` (not the worktree):
  - A: a new `import './x.css'` in a lazy page (`app/MoreHub.tsx`) → PASS (3 lazy CSS, preload lists 0.17 KB).
  - B: `void import('uplot/dist/uPlot.min.css')` in `main.tsx` → FAIL "Lazy-only stylesheet … leaked into initial-route chunk … preload list", exit 1.
  - C: a static uPlot CSS import in `main.tsx` → FAIL "leaked into index.html <link rel="stylesheet">", exit 1.
  - D: delete `resolveDependencies` → FAIL, preload lists 10.43 KB over the 1 KB budget, plus 600 per-dependency lines.
  - Mutating `check-bundle.ts` (uPlot regex, JS-dependency check, unreferenced-CSS check, `stripPreloadLists` validation, budget) made exactly one of the 18 `check-bundle.test.ts` tests fail each time.
- False-trip analysis for B7b/B8: the uPlot CSS is `await import()`ed in `ui/ChartContainer.tsx:117` and sits only in BodyPage's lazy chunk. The guard trips only if ChartContainer lands in an initial chunk (an eager Today card importing it statically), which is a true positive, because it would add a CSS fetch to the first route. New CSS in lazy settings or account pages passes (experiment A). The "emitted CSS not referenced by any chunk" rule could false-trip on a stylesheet emitted through `?url` or a worker; unlikely, and it fails loudly with the file name.
- N6 (nit): experiment D prints 600 individual FAIL lines; aggregate per chunk. The `ok` field returned by the check function is not used by `main()` and ignoring `leakedHtmlCss` in it is not caught by any test (redundant field).

### 10. content.md — OK
§8 "Food diary & add food (B5a)" strings match the code: "Micronutrients" (`DiaryPage.tsx:303`, `MicrosSheet.tsx:94`), the import messages (`data.ts:384-387`, `library/copy.ts:153-154`), the unit-mismatch text (`multiAdd.ts:40`). Straight quotes match the rest of the file.

### 11. Scope and ADRs — OK
All 27 files are inside the brief's allowed paths. The B5c.md hunks touch only lines 308 and 336-339; B5b-1.md and BND-preload.md change one line each; `vite.config.ts` has comments only. No synced schema change, no ADR conflict. "Decided, no code" items and the follow-ups are in P1.md's decisions list. Nothing unrelated was reformatted.

### 12. Accessibility and copy of the changed UI text — OK
Announcements go through the existing polite live region with grammatical singular and plural; the palette error uses plain wording with the cause and the next step. Check-in error copy is unchanged on screen. No new visible UI, so no new contrast or focus questions. Not exercised on a real iPhone (see unverified).

## Issues

| # | Sev | Where | What |
|---|---|---|---|
| N1 | nit | `checkLabel.integration.test.tsx` (Open Food Facts search test) | Failed once in a Vitest run of three directories at load 27–30 (`Unable to find role="list" and name "Open Food Facts results"` after the 5 s `asyncUtilTimeout`, `apps/web/src/test/setup.ts:9`). Passes alone (2/2) and in a rerun of `features/nutrition` (650/650). Suggest a longer `findBy` timeout on that first list, or waiting for the search request to settle. Author reported 1,078/1,078 on a quieter machine. |
| N2 | nit | `assistant-reply.ts:311-316` | Five or more leading hedges no longer parse. Intended; document it or add a negative test. |
| N3 | nit | `assistant-reply.test.ts` (new hostile cases) | They cannot fail on V8, so nothing pins `{0,4}`. Add a 5-hedge negative test. |
| N4 | nit | `CheckInPage.test.tsx` | The load-error palette test sits in the "already checked in this week" describe. |
| N5 | nit | `AddFoodPage.tsx:770` | `onLogMeal` skips the checkLabel flag that multi-add (:945) sets. |
| N6 | nit | `scripts/check-bundle.ts` | 600 FAIL lines when `resolveDependencies` is lost; `ok` field unused. |
| N7 | nit | `docs/notes/BND-preload.md` | Says B6a and B7b are not present although `features/training/hosts.tsx` exists. The claim is hedged; informational. |
| I1 | info | `docs/notes/B5b-2.md:119-120` | Follow-up 4 is stale (the tests exist), but the file is outside this round's allowed paths. Coordinator can fix it when merging. |
| I2 | info | task wording | "Catastrophic backtracking" is not what happens in V8; the cost is a WebKit JIT fallback. The fix is right either way. |

## Checked and fine
- Singular and plural announcements, both counts, one shared helper. No double announcement.
- `{0,4}` removes the WebKit slowdown (26–87 ms to 0 ms) without breaking any valid hedged total up to four hedges.
- Manifest `baseUrl` rejects protocol-relative, backslash, absolute, scheme and empty values.
- checkLabel flag stored from single log, search, scan, serving picker and multi-add; Fix clears it; no schema change.
- Shared BMR and macro warning copy, text unchanged.
- Bundle: 183.29 KB gzip (+0.00 on `3310daf`), preload lists 0.08 KB, guard fails on the three leak shapes I tried.
- A search `list` wait with no fixed sleep in `nutrition-off.spec.ts`.

## Unverified
- Full `npm run ci`, coverage, the full E2E run on all three projects and `desktop-webkit`: skipped by ruling; the coordinator's batch CI is the gate.
- Real iPhone behaviour and VoiceOver reading of the plural announcements.
- WebKit timing of the regex beyond my Playwright WebKit probe (one machine, load 25–30).
- Behaviour after merging with B6b-1 (integration is now `9b93ccc`); `git merge-tree` showed no conflict, but I did not run the merged result. B7b and B8 are not on this branch, so the guard's reaction to them is my analysis only.
- The scan and add E2E specs (`nutrition-scan`, `nutrition-add`, `nutrition-library`) were not run; the checkLabel paths are covered by the Vitest integration test instead.
