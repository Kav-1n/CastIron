# Review: FIX-SEARCH-STALE (`79b87f5e`)

**Verdict:** PASS WITH NITS — `0 blocking, 0 major, 1 minor, 2 nit`

- **Reviewed branch:** `origin/Kav1n/fix-search-stale` at `79b87f5e` (`74aadb5b` fix, `5641e137` + `1efecadb` tests,
  `79b87f5e` note)
- **Base:** `origin/Kav1n/fix-askai-shift` at `803d3e99`
- **Review branch:** `Kav1n/fix-search-stale-review` (in `ui-refresh-b`, `E2E_PORT=4959`)
- **Host load note:** Server 1-min load was `17.9`–`35.2` across all runs (above `12`); per brief, all browser timings
  and passes are report-only.

## Findings

### Minor

1. **M1 — `dropAnswerFromLoading` is a no-op during `loading`, resurrecting the loading banner on a later ready search**
   - **Location:** `apps/web/src/features/nutrition/add/AddFoodPage.tsx:633-636` (callers at `:993`, `:1047`, `:1067`)
   - **What happens:** `dropAnswerFromLoading()` returns early when `catalogLoading` is `true`
     (`if (catalogLoading) return;`). If a user searches `'oats'` while the catalog loads
     (`searchResult = { query: 'oats', total: 0, whileLoading: true }`) and then clears the box, taps **Quick add**
     (the action the loading banner invites), or switches to another tab **while the catalog is still loading**,
     `searchResult.whileLoading` stays `true`. When the catalog finishes (`status: 'ready'`) while the box is empty
     (`trimmed === ''`), the search effect returns at `:788` without clearing `searchResult`. Arbitrarily long after
     the catalog is ready, typing any query satisfies `showCatalogLoadingBanner` (`status === 'ready'`,
     `query !== ''`, `answeredWhileLoading === true`) and pops `"Food database is loading…"` back onto the screen for
     the typing + 120 ms debounce + search window; re-typing `'oats'` also matches `shownSearch` and briefly replays
     `"No local matches for 'oats'"` under that banner. The same stale state survives if URL `q` clears via browser
     Back/Forward without going through `onChange`.
   - **Evidence:** Reproduced live in `Probe B` on Tip `79b87f5e` across all three Playwright projects
     (`desktop-chromium`, `desktop-webkit`, `iphone-webkit`):
     `{"resurrectedBanner":true,"resurrectedEmptyWithBanner":true,"samples":["b=true,e=true"]}`.
   - **Why minor (not major):** Temporary (resolves once the follow-up search lands ~120 ms+ after typing stops), never
     leaves the banner stuck indefinitely, and never exposes bare `"No local matches"` without the banner.
   - **Suggested fix:** Remove `if (catalogLoading) return;` from `dropAnswerFromLoading()` (while loading, line 31 of
     `catalogBanner.ts` already keeps the banner visible regardless of `answeredWhileLoading`), and optionally reset
     `whileLoading` when `trimmed === ''` so URL Back/Forward clears it too.

### Nits

1. **N1 — Extra search + duplicate `announcePolite` on `loading -> error`**
   - **Location:** `apps/web/src/features/nutrition/add/AddFoodPage.tsx:821-822`
   - **Detail:** `catalogLoading` is in the search `useEffect` deps (`[trimmed, prepare, catalogLoading]`) for
     `react-hooks/exhaustive-deps`. On `loading -> ready`, `prepare` changes in the same render so only one re-run
     occurs. On `loading -> error`, `catalogLoading` flips alone, re-running the search and re-announcing
     `No local matches` via `announcePolite`. Mutation `(d)` also confirmed no unit test exercises `catalogLoading`
     independently of `prepare`.
2. **N2 — Duplicated `SEARCH_DEBOUNCE_MS = 120` in E2E spec**
   - **Location:** `e2e/food-search-catalog-ready.spec.ts:68` vs
     `apps/web/src/features/nutrition/add/AddFoodPage.tsx:79`
   - **Detail:** Duplicated to avoid importing TSX into Playwright. Safe because changing `AddFoodPage.tsx:79` leaves
     `heldCount === 0` and fails the spec loudly (no silent no-op). Adding a cross-reference comment at
     `AddFoodPage.tsx:79` would help future edits.

### Separate observation on base `803d3e99` (`origin/Kav1n/fix-askai-shift`)

- `apps/web/src/features/nutrition/add/ScrollAnchor.tsx` (introduced in `803d3e99`) reads `anchorRef` in
  `getSnapshotBeforeUpdate` and calls `window.scrollBy` in `componentDidUpdate` on every `AddFoodPage` re-render, not
  only on banner mount/unmount. No regression with `FIX-SEARCH-STALE` (`askai-shift.spec.ts` passes 3/3 on all three
  projects); noted separately since `fix-askai-shift` is outside this diff.

## Checklist Answers (Items 1–11)

1. **Scope:** Clean. `git diff --stat 803d3e99..79b87f5e` touches only the 7 expected files (`+542 / -6`):
   `catalogBanner.ts`, `catalogBanner.test.ts`, `AddFoodPage.tsx`, `AddFoodPage.test.tsx`,
   `e2e/food-search-catalog-ready.spec.ts`, `e2e/nutrition-off.spec.ts` (`openSearch` only), and
   `docs/notes/FIX-SEARCH-STALE.md`. Zero copy changes; zero `playwright.config.ts`, console-guard, retry, or worker
   changes.
2. **Repro on base `803d3e99` (`desktop-webkit`):** Reproduced naturally without holding any timer:
   `"No local matches for 'oats'"` rendered bare without `"Food database is loading…"` for **124 ms across 5 rAF
   frames** (`{"durationMs":124,"rafStaleFrames":5,"sawStale":true}`).
3. **Correctness & edge cases:**
   - Core transition (`loading -> ready -> debounce -> refresh -> search`): verified one-commit swap in browser rAF
     probes (`bannerOffFrame === resultsOnFrame` on all 3 engines: `16/16` Chromium, `19/19` Desktop WebKit, `18/18`
     iPhone WebKit; `0` stale frames, `0` MutationObserver violations, `0` blank frames).
   - First search still in flight when catalog turns `ready`: old effect cleanup sets `live = false` immediately,
     dropping the late response; `searchResult` stays `null`, so `<LoadingSkeleton />` shows instead of stale
     `"No local matches"`.
   - `client.search()` returning `null` (sequence superseding): verified all `getSearchClient()` callers; no concurrent
     component shares `search()` while `AddFoodPage` Search tab is active (`MultiAddPanel` calls `matchLines`,
     `RowSearch` is on `quick` tab, `ItemPicker` is on library route, `usage.ts` calls `setUsage`).
   - Worker failure (`searchFailed: true`), `catalog.status === 'error'`, clear after `ready`, and typing a new query
     while held all behave cleanly.
   - Clearing/switching tabs/tapping Quick add **while still `loading`** hits **M1** above.
4. **Interaction with `ScrollAnchor` (`803d3e99`) & FD-9 button:**
   - At `scrollY = 0` (`maxScrollY = 0` before results): `bannerHeight = 72 px`; at the single swap commit, `searchRow`
     moves up by `84 px` (`252 -> 168` desktop, `244 -> 160` iPhone) and FD-9 `"Search Open Food Facts"` moves once
     (`703 -> 800` desktop, `695 -> 792` iPhone) instead of shifting twice.
   - When scrolled down, `e2e/askai-shift.spec.ts` passes 3/3 on all three projects.
5. **Accessibility (live regions & focus):**
   - `<Banner variant="info">` renders `<div role="status" data-ui="banner">` and stays mounted through the held window
     (no unmount/remount re-announcement on `loading -> ready`).
   - `announcePolite` fires once at the swap (`["3 local foods found"]` on all 3 projects).
   - Focus remains in `<input type="search">` (`focusLostFrames: 0` across all 3 projects).
   - `e2e/a11y/axe.spec.ts -g "Add Food"` passes 2/2 on `desktop-chromium` and `iphone-webkit`.
6. **Test quality (6a, 6b, 6c):**
   - **6a (120 ms timer hold):** Audited all 196 production JS chunks in `apps/web/dist/assets/*.js`. On
     `/food/$day/add`, `AddFoodPage`'s `SEARCH_DEBOUNCE_MS = 120` is the only 120 ms `setTimeout` (the only other 120 ms
     timer in the entire bundle is `AccountFlowPage` / `PassphraseField.tsx:46`, on `/account/*`). No library uses a
     120 ms timer. If `SEARCH_DEBOUNCE_MS` changes, `heldCount` stays `0` and the test fails loudly.
   - **6b (`e2e/nutrition-off.spec.ts`):** Waiting for `'Food database is loading'` to hide (`timeout: 60_000`) in
     `openSearch` (`:54`) matches `food-search-catalog-ready.spec.ts:50` and prevents clicking FD-9 before local
     results settle; all 7 tests pass on all 3 projects.
   - **6c (4 scratch Vitest mutations on `AddFoodPage.tsx`):** See mutation table below.
7. **Browser runs (fail-before on `803d3e99`, pass-after on `79b87f5e`):**
   - Base `803d3e99` (`e2e/food-search-catalog-ready.spec.ts -g "FIX-SEARCH-STALE"`): **FAILED** on all 3 projects at
     `:151` (`expect(banner).toBeVisible()`).
   - Tip `79b87f5e`: `food-search-catalog-ready` (2/2 × 3), `nutrition-off` (7/7 × 3), `askai-shift` (3/3 × 3),
     `nutrition-add` (6/6 × 3), `nutrition-layout` (15/15 Chromium, 11p/4s Desktop WebKit, 9p/6s iPhone WebKit),
     `axe.spec.ts -g "Add Food"` (2/2 Chromium & iPhone WebKit) — all passed.
8. **Other search surfaces (`RowSearch.tsx`, `ItemPicker.tsx`):** Confirmed author's claim. Both call
   `useCatalogSearchGate()`, neither reads `useCatalogStatus()` or renders a loading banner, and both swap `"No match"`
   with results in one React commit when the K65 re-run resolves.
9. **Visual sheet (`ui-refresh-a/.shots/SEARCH-STALE-sheet/`):** Inspected `index.html` and `sheet.png`. All 12
   screenshots (3 moments × before/after × iPhone 390×844 WebKit & Desktop 1440×900 Chromium) render cleanly with
   accurate captions. Moments 1 and 3 are identical before/after; moment 2 shows the held banner vs missing banner.
   Kavin's UI rules hold (no copy, step-order, or tap-count changes; actions stay where expected).
10. **Static, unit, build, bundle & chunks:** `typecheck` pass, `lint:changed` (base `587fd104`, 9 files) pass,
    Prettier pass on all 7 changed files, `vitest run apps/web/src/features/nutrition` 64/64 files (732/732 tests) pass,
    `npm run build` pass, `check:bundle` PASS (`15.77 KB` headroom under 200 KB gzip), `perf:chunks` pass (11/13
    initial JS chunks, `AddFoodPage` `8.79 KB` gz).
11. **Merge fit (`git merge-tree --write-tree 79b87f5e`):** All 5 targets merge cleanly with zero conflicts:
    - `refs/coord/batch18` (`587fd104`): clean (`de2bda07…`)
    - `origin/Kav1n/segctrl-ro` (`a139e4fd`): clean (`123ed61f…`; disjoint edits in `AddFoodPage.tsx` — `MineTab`
      `:512-527` vs search/banner `:623-1068`)
    - `origin/Kav1n/fix-onboarding-footer` (`82107e46`): clean (`1039b0b3…`)
    - `origin/Kav1n/test-as177` (`cd1d2ba1`): clean (`3e9aced8…`)
    - `origin/Kav1n/sync-import-fail` (`3a14d96d`): clean (`8b925609…`)

## Mutation & Probe Tables

### Item 6c — Scratch Vitest Mutations (`AddFoodPage.test.tsx`, 37 tests)

| Mutation | Change in `AddFoodPage.tsx` | Result | Failing test(s) |
| --- | --- | --- | --- |
| `(a)` | `whileLoading: false` (`:809`) | 2 failed / 35 passed | keeps "No local matches" under banner; drops banner when box is cleared |
| `(b)` | no-op `dropAnswerFromLoading()` (`:635`) | 1 failed / 36 passed | drops banner when box is cleared |
| `(c)` | `searchFailed: false` (`:843`) | 1 failed / 36 passed | drops banner when the re-run fails |
| `(d)` | drop `catalogLoading` from effect deps (`:822`) | 37 passed / 0 failed | none (caught by ESLint `exhaustive-deps`; see N1) |

### Browser Probes (Tip `79b87f5e` & Base `803d3e99`)

| Probe | Project | Key measurements |
| --- | --- | --- |
| Tip Probe A (rAF / layout / a11y) | `desktop-chromium` | `bannerOffFrame=16, resultsOnFrame=16`, `0` violations, `focusLost=0`, `polite=["3 local foods found"]`, `searchRowTop 252->168`, `fd9Top 703->800` |
| Tip Probe A (rAF / layout / a11y) | `desktop-webkit` | `bannerOffFrame=19, resultsOnFrame=19`, `0` violations, `focusLost=0`, `polite=["3 local foods found"]`, `searchRowTop 252->168`, `fd9Top 703->800` |
| Tip Probe A (rAF / layout / a11y) | `iphone-webkit` | `bannerOffFrame=18, resultsOnFrame=18`, `0` violations, `focusLost=0`, `polite=["3 local foods found"]`, `searchRowTop 244->160`, `fd9Top 695->792` |
| Tip Probe B (clear while loading) | all 3 projects | `resurrectedBanner=true, resurrectedEmptyWithBanner=true` (reproduces M1) |
| Base natural repro (`803d3e99`) | `desktop-webkit` | `sawStale=true, durationMs=124, rafStaleFrames=5` (reproduces Item 2) |

## Commands Run

| Command | Start load (1m) | Result |
| --- | --- | --- |
| 4× Vitest mutations (`AddFoodPage.test.tsx`) | `30.42` | `(a)` 2f, `(b)` 1f, `(c)` 1f, `(d)` 0f |
| `nice -n 10 npm run typecheck` | `25.98` | PASS |
| `LINT_BASE=587fd104 nice -n 10 npm run lint:changed` | `22.68` | PASS (9 files) |
| `npx prettier --check` (7 changed files) | `21.04` | PASS |
| `nice -n 10 npx vitest run apps/web/src/features/nutrition --maxWorkers=2` | `22.00` | PASS (64 files, 732 tests) |
| `nice -n 10 npm run build` (Tip `79b87f5e`) | `~29` | PASS |
| `npm run check:bundle` | `~29` | PASS (`15.77 KB` headroom) |
| `npm run perf:chunks` | `29.58` | PASS (11 initial JS, 195 lazy) |
| `e2e/food-search-catalog-ready.spec.ts` (Tip, 3 projects) | `30.17 / 28.93 / 30.57` | PASS (2/2 × 3) |
| Throwaway probe `Probe A` & `Probe B` (Tip, 3 projects) | `22.87 / 21.68 / 22.38` | PASS (data recorded above) |
| `e2e/nutrition-off.spec.ts` (Tip, 3 projects) | `19.79 / 17.94 / 19.01` | PASS (7/7 × 3) |
| `e2e/askai-shift.spec.ts` (Tip, 3 projects) | `20.47 / 20.89 / 20.09` | PASS (3/3 × 3) |
| `e2e/nutrition-add.spec.ts` (Tip, 3 projects) | `19.43 / 18.11 / 20.63` | PASS (6/6 × 3) |
| `e2e/nutrition-layout.spec.ts` (Tip, 3 projects) | `24.50 / 28.01 / 27.35` | PASS (`15/15`, `11p/4s`, `9p/6s`) |
| `e2e/a11y/axe.spec.ts -g "Add Food"` (Tip, Chromium & iPhone) | `26.15 / 26.49` | PASS (2/2 × 2) |
| `nice -n 10 npm run build` (Base `803d3e99` temporary) | `32.90` | PASS |
| `e2e/food-search-catalog-ready.spec.ts -g "FIX-SEARCH-STALE"` (Base, 3 projects) | `32.74 / 35.23 / 34.10` | FAIL-BEFORE (exit 1 × 3 at `:151`) |
| Natural stale-window repro (Base `803d3e99`, `desktop-webkit`) | `31.68` | Reproduced (`124 ms`, `5` rAF frames) |

---

## Fix round re-check (`92bbf9c8`)

**Verdict:** PASS — `0 blocking, 0 major, 0 minor, 0 nit`

- **Re-checked tip:** `origin/Kav1n/fix-search-stale` at `92bbf9c8` (merge `9dbf63bc` of `79b87f5e` + `03e041b1`, then
  `d1608d0c` fix, `357dac9b` Vitest, `82c63663` E2E, `92bbf9c8` note)
- **Worktree:** `ui-directions` (`E2E_PORT=4966`), branch `Kav1n/fix-search-stale-review` (merged with `92bbf9c8`)
- **Host load note:** Runs starting at 1-min load `> 12` are report-only; runs starting at `<= 12` are noted in the
  table below.

### Status of prior findings

- **M1 — FIXED (`AddFoodPage.tsx:644`, `AddFoodPage.test.tsx:489-563`,
  `e2e/food-search-catalog-ready.spec.ts:200-245`):**
  Replaced `dropAnswerFromLoading()` and its three handler calls with the render-phase rule
  `if (trimmed === '' && searchResult?.whileLoading === true) setSearchResult(null);`. Verified across all three
  Playwright projects (`desktop-chromium`, `desktop-webkit`, `iphone-webkit`) on all four empty-box routes (clear,
  Quick add, tab switch to Recent, SPA Back/Forward clearing `q`): `0` banner resurrections and `0` stale empty-state
  replays. Verified queries still in the box when the catalog turns ready keep holding the banner until the re-run
  lands.
- **N1 — FIXED (`AddFoodPage.tsx:648`, `:803`, `:834`, `AddFoodPage.test.tsx:565-584`):**
  Reads `catalogLoading` through React 19 `useEffectEvent`, restoring search effect deps to `[trimmed, prepare]`.
  `loading -> error` no longer re-searches or re-announces; verified by the new N1 Vitest case and mutation check.
- **N2 — FIXED (`AddFoodPage.tsx:88`):**
  Added doc comment at `SEARCH_DEBOUNCE_MS` naming its copy in `e2e/food-search-catalog-ready.spec.ts`.
- **Separate `803d3e99` observation — RESOLVED by merged `03e041b1`:**
  `ScrollAnchor.tsx` now gates on banner unmount, checks `window.scrollY > 0` first, and rounds its target.

### Re-check checklist (Items 1–8)

1. **Scope & merge:** `9dbf63bc` parents are `79b87f5e` and `03e041b1`; `git show --cc 9dbf63bc` shows zero conflict
   resolution. `ScrollAnchor.tsx`, `ScrollAnchor.test.tsx`, and `e2e/askai-shift.spec.ts` have `0` diff lines against
   `03e041b1`. `03e041b1..92bbf9c8` touches only the 7 expected files (`+856 / -6`); `82c63663..92bbf9c8` is note-only.
   No copy, layout, style, guard, timeout, retry, worker-cap, or `playwright.config.ts` changes. Author note prose
   lines are all `<= 120` chars (`0` over).
2. **M1 verification & mutations:** All 4 browser routes passed on all 3 engines (table below). Restoring `79b87f5e`'s
   early-return `dropAnswerFromLoading` handler failed all 4 M1 tests (`4/42` failed); mutation `(c)` failed `1/42`;
   restoring `catalogLoading` to effect deps failed the N1 test (`1/42`). Note: adding `!catalogLoading` to the
   render-phase rule still passes because the rule also executes on the `ready` render while `trimmed === ''`, showing
   the render-phase design is strictly stronger than the old event handlers.
3. **N1 & N2:** Verified above.
4. **ScrollAnchor under the new rule:** Clamped scrolled Zorblat probe at `390x844` (holding 120 ms debounce): at
   `ready` (held), `bannerVisible=true`, `0` instant `scrollTo` calls, `rowTop=293`, `fd9Top=760`; at answer commit,
   `bannerVisible=false`, `rowTop=293` (`0 px` shift), `fd9Top=760` (`0 px` shift; moves at most once), instant
   `scrollTo` calls = `1` on `desktop-webkit` and `iphone-webkit` and `0` on `desktop-chromium`.
   `e2e/askai-shift.spec.ts` passed 4/4 on all 3 projects.
5. **Sheet (`ui-refresh-b/.shots/SEARCH-STALE-sheet/`):** Inspected `index.html` and `sheet.png`. Header names base
   `803d3e99` and tip `82c63663` (code-identical to `92bbf9c8`), all 12 images render cleanly and match the first round
   pixel for pixel, captions are exact, and Kavin's UI rules hold.
6. **Single-spec E2E on `92bbf9c8`:** All 14 spec × project runs passed (commands table below).
7. **Static, Vitest, build, bundle & chunks:** All passed (`64` files / `738` tests, `15.78 KB` gzip headroom,
   `AddFoodPage` `8.83 KB` gz, `11/13` initial JS chunks).
8. **Merge fit (`git merge-tree --write-tree 92bbf9c8`):** All 6 targets clean: `refs/coord/batch18` (`587fd104`),
   `origin/Kav1n/segctrl-ro` (`a139e4fd`), `origin/Kav1n/fix-onboarding-footer` (`fc5ebb02`),
   `origin/Kav1n/test-as177` (`2ed8ae36`), `origin/Kav1n/sync-import-fail` (`df09b9cb`), and
   `origin/Kav1n/fix-askai-shift` (`03e041b1`).

### Re-check mutations & probes

| Check | Scope / Project | Result |
| --- | --- | --- |
| Mutation `(c)` (`searchFailed: false`) | `AddFoodPage.test.tsx` | 1 failed / 41 passed (fails on re-run failure test) |
| Mutation M1 (restore `79b87f5e` early-return handler) | `AddFoodPage.test.tsx` | 4 failed / 38 passed (all 4 M1 tests fail) |
| Mutation N1 (restore `catalogLoading` dep) | `AddFoodPage.test.tsx` | 1 failed / 41 passed (N1 test fails) |
| M1 browser probes (`clear`, `Quick add`, `tab`, `SPA Back/Fwd`) | all 3 projects | `resurrectedBanner=false, resurrectedEmpty=false` (12/12 pass) |
| Item 4 ScrollAnchor + FD-9 clamped probe (`390x844`) | `desktop-chromium` | `rowTop 293->293->293`, `fd9Top 760->760->760`, `calls=0` |
| Item 4 ScrollAnchor + FD-9 clamped probe (`390x844`) | `desktop-webkit` | `rowTop 293->293->293`, `fd9Top 760->760->760`, `calls=1` |
| Item 4 ScrollAnchor + FD-9 clamped probe (`390x844`) | `iphone-webkit` | `rowTop 293->293->293`, `fd9Top 760->760->760`, `calls=1` |

### Re-check commands run

| Command | Start load (1m) | Result |
| --- | --- | --- |
| Vitest mutations `(c)`, M1, N1 (`AddFoodPage.test.tsx`) | `4.00 / 2.94` | `(c)` 1f, M1 4f, N1 1f |
| `nice -n 10 npm run typecheck` | `2.52` | PASS |
| `LINT_BASE=587fd104 nice -n 10 npm run lint:changed` | `2.78` | PASS (9 files) |
| `npx prettier --check` (10 changed files) | `2.84` | PASS |
| `nice -n 10 npx vitest run apps/web/src/features/nutrition --maxWorkers=2` | `2.84` | PASS (64 files, 738 tests) |
| `nice -n 10 npm run build` (`92bbf9c8`) | `3.64` | PASS |
| `npm run check:bundle` | `3.64` | PASS (`15.78 KB` headroom) |
| `npm run perf:chunks` | `3.64` | PASS (11 initial JS, 195 lazy) |
| M1 & ScrollAnchor probes (3 projects) | `2.20–10.07` (all `<= 12`) | PASS (all 12 M1 routes + 3 ScrollAnchor) |
| `e2e/food-search-catalog-ready.spec.ts` (`chromium / iphone / webkit`) | `17.83 / 19.74 / 18.29` | PASS (3/3 × 3; report-only) |
| `e2e/askai-shift.spec.ts` (`chromium / iphone / webkit`) | `17.61 / 16.62 / 14.52` | PASS (4/4 × 3; report-only) |
| `e2e/nutrition-off.spec.ts` (`chromium / iphone / webkit`) | `14.89 / 15.07 / 11.34` | PASS (7/7 × 3; `desktop-webkit <= 12`) |
| `e2e/nutrition-add.spec.ts` (`chromium / iphone / webkit`) | `9.66 / 8.86 / 8.36` | PASS (6/6 × 3; all `<= 12`) |
| `e2e/a11y/axe.spec.ts -g "Add Food"` (`chromium / iphone`) | `9.06 / 12.30` | PASS (2/2 × 2; `chromium <= 12`) |
