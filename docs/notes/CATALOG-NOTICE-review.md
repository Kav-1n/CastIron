# Review: CATALOG-NOTICE (`e8d62b96`)

**Verdict:** FAIL — `0 blocking, 1 major, 2 minor, 2 nit`

- **Reviewed branch:** `origin/Kav1n/catalog-notice` at `e8d62b96` (`b2690d1f` code, `09fa6eee` unit tests, `bc801b84`
  E2E, `e8d62b96` note)
- **Base:** `Kav1n/fix-search-stale` at `92bbf9c8`
- **Review branch:** `Kav1n/catalog-notice-review` (in `ui-directions`, `E2E_PORT=4966`)
- **Early stop per brief:** Stopped after confirming **M1 (Major)** and completing the fast static, probe, mutation,
  sheet, and merge-fit checks (host 1-min load was `25`–`53` during a concurrent full CI). Browser runs (Items 4,
  5-measurements, 6-browser, 8, 9-E2E, and 11-build/bundle/chunks) are deferred until the fix round.

## Findings

### Major

1. **M1 — Permanently stuck `"Food database is loading…"` notice after `ready` when the row with `"Search again"` open
   is removed or edited**
   - **Location:** `apps/web/src/features/nutrition/add/MultiAddPanel.tsx:213-233`, `:322-329`, `:354-368`, `:399-407`
   - **Root cause:** `MultiAddReview` keeps `searching: string | null` (`:213`) and `rowSearchFromLoading: boolean`
     (`:215`), and renders `<CatalogLoadingNotice />` while `searching !== null && rowSearchFromLoading` (`:226`).
     Those two states are cleared only by `openSearch(null)` (Cancel at `:365` or Swap at `:285`), never when
     `<RowSearch />` unmounts because its row is **removed** (`:402`) or **edited** (`:323` makes
     `line.text !== line.resolvedText`, which unmounts `<RowSearch />` at `:354`).
   - **Reproduced failure paths (both verified empirically in Vitest):**
     1. **Remove row while `"Search again"` is open (`BUG1_STUCK_NOTICE_PRESENT=true`):** While loading, open `"Search
        again"` on line 1 (`rowSearchFromLoading` becomes `true`), then press **Remove line 1** (`X`). When the
        database turns `ready` and all remaining lines match (or even when zero lines remain), `searching` stays `'l1'`
        and `rowSearchFromLoading` stays `true`, so `"Food database is loading…"` remains stuck on screen
        **indefinitely** after the database has loaded.
     2. **Edit row while `"Search again"` is open (`BUG2_STUCK_NOTICE_PRESENT=true`):** While loading, open `"Search
        again"` on line 1 (`rowSearchFromLoading` becomes `true`), then edit Line 1's input. `<RowSearch />` unmounts
        immediately at `:354`, leaving `searching === 'l1'` and `rowSearchFromLoading === true`. If the user leaves the
        field unblurred or blurs text the parser rejects (e.g. `"200"`, where `line.query === undefined`),
        `<RowSearch />` never remounts and `"Food database is loading…"` stays stuck **indefinitely** after `ready`. If
        the user edits Line 1 to a valid food and blurs it, `rematch` (`:300`) keeps the row's `key`, so
        `searching === line.key` remains true and **`<RowSearch />` unexpectedly pops back open**.
   - **Suggested fix:** Check whether `searching` still matches a live searchable row (`lines.some((item) =>
     item.key === searching && item.query !== undefined && item.text === item.resolvedText)`), and reset both
     `searching` and `rowSearchFromLoading` via a render-phase guard (and/or inside Remove and `onChange`). Add unit
     and E2E tests covering remove-row and edit-row while `"Search again"` holds an answer from loading.

### Minor

1. **m1 — Missing `.catch(...)` on `client.search(...)` in `RowSearch` and `ItemPicker`**
   - **Location:** `apps/web/src/features/nutrition/add/RowSearch.tsx:85-102`,
     `apps/web/src/features/nutrition/library/ItemPicker.tsx:109-125`
   - **Detail:** Unlike `AddFoodPage.tsx:813-815`, neither `RowSearch` nor `ItemPicker` attaches a `.catch` handler to
     `client.search(...)`. Production `createSearchClient()` wraps calls in `guarded()` (which catches and sets
     `client.failed = true`), so this does not fail under the real worker today, but any rejected promise leaves
     `whileLoading` stuck (`ItemPicker`) or skips `reportFromLoading(false)` (`RowSearch`). Adding `.catch` matching
     `AddFoodPage.tsx:813` closes the gap defensively.
2. **m2 — `AskAiReview` waits on `<LoadingSkeleton />` indefinitely if `useCatalogStatus()` never resolves**
   - **Location:** `apps/web/src/features/nutrition/ask-ai/AskAiReview.tsx:95-108`
   - **Detail:** `useCatalogStatus()` (`apps/web/src/db/catalogStatus.ts:133`) uses `useLiveQuery`. If IndexedDB fails
     to open or hangs, `catalog.resolved` stays `false`, keeping `catalogStatus === 'unknown'` and `catalogKnown ===
     false` forever so `AskAiReview` never leaves `<LoadingSkeleton />` or reaches `MATCH_FAILED`. In healthy sessions
     Dexie resolves in milliseconds and the skeleton matches what `AskAiReview` already renders during `resolveLines`.

### Nits

1. **n1 — Content-sized picker `<Sheet>` shifts search box when loading ends with an empty box**
   - **Location:** `apps/web/src/features/nutrition/library/ItemPicker.tsx:134-142`
   - **Detail:** Placing `<CatalogLoadingNotice />` below `<SearchInput>` keeps the box fixed relative to the sheet
     top, and results already resize the content-sized `<Sheet>` today. When loading finishes with the box empty, the
     sheet shrinks (~50 px on iPhone, ~30 px on desktop per author's note). Acceptable as a documented follow-up
     (fixed-height sheet); exact pixel measurements will run in the fix-round re-check.
2. **n2 — Cross-reference comments for `DEBOUNCE_MS = 150` and Comlink message hold**
   - **Location:** `e2e/catalog-notice.spec.ts:37`, `:74-95`; `apps/web/src/features/nutrition/add/RowSearch.tsx:20`;
     `apps/web/src/features/nutrition/library/ItemPicker.tsx:32`
   - **Detail:** Add cross-reference comments at `RowSearch.tsx:20` and `ItemPicker.tsx:32` pointing to
     `e2e/catalog-notice.spec.ts:37` (as in `AddFoodPage.tsx:88`). Note: `e2e/catalog-notice.spec.ts:276` polls
     `heldMatchCount > 0`, so a Comlink message-shape change actually fails the spec loudly (safer than noted in
     `docs/notes/CATALOG-NOTICE.md:206-208`).

## Checklist Status (Items 1–12)

1. **Scope:** PASS. `git diff --stat -M 92bbf9c8..e8d62b96` touches only the 16 allowed files (`+1867 / -203`). Zero
   stale imports of `add/catalogBanner`; zero changes to `e2e/support`, `playwright.config.ts`, timeouts, retries, or
   worker caps; author note prose lines all `<= 120` chars (`0` over).
2. **The rule:** **FAIL (M1 above)**; also noted **m1** and **m2**. Otherwise clean: `'unknown'` prevents ready-start
   flash while Add Food keeps raw status byte-for-byte; failed re-match clears `matchedWhileLoading` via
   `landRematch(asked, null)`; `RowSearch` Cancel, Swap, and box-clear paths reset `rowSearchFromLoading` cleanly;
   in-flight `resolveLines` drops stale updates when `rematchKeys` changes or review unmounts (`live = false`).
3. **Re-matching (`resolveLines`, `matchedWhileLoading`, `resolvedText`):** PASS. Row keys stay stable (`{ ...answer,
   key: item.key }`), matched/swapped/edited rows are untouched, `"Add all (n)"` updates in the same state write.
   **Kavin decision check:** re-matching an edited-and-blurred row while loading and again once ready is the right UX
   (gives immediate feedback for custom foods/recipes while still upgrading to catalog matches when ready).
4. **One commit (rAF sampling):** Deferred to fix round (early stop on M1).
5. **Placement & layout shift:** Static check clean on Quick-tab suppression (`pageNoticeShown={catalogBanner}`) and
   `<ScrollAnchor anchorRef={listRef}>`; picker empty-box shift noted as **n1**. Browser px measurements & WebKit
   `ScrollAnchor` probe deferred to fix round.
6. **Accessibility:** Static check clean (`CatalogLoadingNotice` uses `<Banner variant="info">` with `role="status"`;
   `pageNoticeShown` prevents double announcements on Quick tab). Browser focus/screen-reader probe deferred to fix
   round.
7. **Tests & 5 Vitest mutations (`(a)–(e)`):** PASS. `e2e/catalog-notice.spec.ts` copies helpers without importing
   other specs. All 5 scratch mutations failed the expected unit tests (table below).
8. **Fail-before / pass-after E2E:** Deferred to fix round (early stop on M1).
9. **Regression specs & `food-states.visual.ts`:** Static check of `e2e/visual/food-states.visual.ts:219-239` confirms
   Multi-Add runs on a seeded/settled DB with all 4 lines matched and never opens `ItemPicker` while loading (no visual
   baseline impact). Regression browser runs deferred to fix round.
10. **Sheet (`ui-refresh-b/.shots/CATALOG-NOTICE-sheet/`):** PASS. Inspected `index.html` and `sheet.png`: header names
    `92bbf9c8` (before) and `bc801b84` (after, code-identical to `e8d62b96`), all 7 states × light/dark × iPhone
    390×844 WebKit & Desktop 1440×900 Chromium render cleanly with exact captions and no unintended UI changes.
11. **Static:** `typecheck` PASS, `LINT_BASE=92bbf9c8 npm run lint:changed` PASS (13 files), Prettier PASS on all 14
    changed files. Full `nutrition` Vitest, build, `check:bundle`, and `perf:chunks` deferred to fix round.
12. **Merge fit (`git merge-tree --write-tree e8d62b96`):** PASS — all 4 present refs clean:
    - `refs/coord/batch18` (`587fd104`): CLEAN (`d1df9bd6`)
    - `refs/coord/batch19` (`225e1b91`): CLEAN (`d57a97f3`)
    - `origin/Kav1n/clock-parse` (`bfe62f82`): CLEAN (`789e6ba7`)
    - `origin/Kav1n/pal-note` (`07fa1bf5`): CLEAN (`9e591acf`)
    - `origin/Kav1n/perf-k96c`, `origin/Kav1n/wipe-xtab`: not present on `origin` at check time.

## Probe & Mutation Results

### Stuck-Notice Probe (`_cn-stuck-probe.test.tsx`, scratch, deleted)

| Probe | Outcome |
| --- | --- |
| Remove row while `"Search again"` holds answer from loading, then catalog turns `ready` | `BUG1_STUCK_NOTICE_PRESENT=true` (reproduces M1) |
| Edit row to invalid text while `"Search again"` holds answer from loading, then `ready` | `BUG2_STUCK_NOTICE_PRESENT=true` (reproduces M1) |

### Item 7 — Scratch Vitest Mutations (5 touched test files, 32 tests)

| Mutation | Change | Result |
| --- | --- | --- |
| `(a)` | `showCatalogLoadingNotice` ignores `awaitingLoadedCatalog` (`catalogBanner.ts:58`) | 5 failed / 27 passed (3 files) |
| `(b)` | Disable re-match effect on `ready` (`MultiAddPanel.tsx:263`) | 5 failed / 27 passed (2 files) |
| `(c)` | Remove `line.text === line.resolvedText` check (`MultiAddPanel.tsx:167`) | 1 failed / 31 passed (`MultiAddPanel.catalogNotice`) |
| `(d)` | Remove `!pageNoticeShown` suppression (`MultiAddPanel.tsx:223`) | 1 failed / 31 passed (`MultiAddPanel.catalogNotice`) |
| `(e)` | `ItemPicker` records `whileLoading = false` (`ItemPicker.tsx:106`) | 2 failed / 30 passed (`ItemPicker.test.tsx`) |

## Commands Run

| Command | Start load (1m) | Result |
| --- | --- | --- |
| Scratch Vitest stuck-notice probe (`_cn-stuck-probe.test.tsx`) | `~25` | Reproduced M1 (both remove-row and edit-row paths) |
| 5× Vitest mutations `(a)–(e)` (5 test files, 32 tests) | `40.36` | `(a)` 5f, `(b)` 5f, `(c)` 1f, `(d)` 1f, `(e)` 2f |
| `nice -n 10 npm run typecheck` | `53.44` | PASS |
| `LINT_BASE=92bbf9c8 nice -n 10 npm run lint:changed` | `43.20` | PASS (13 files) |
| `npx prettier --check` (14 changed files) | `43.54` | PASS |

---

## Fix round re-check (`2a956c02`)

**Verdict:** PASS — `0 blocking, 0 major, 0 minor, 0 nit` (`n1` accepted as a separate follow-up for Kavin)

- **Re-checked tip:** `origin/Kav1n/catalog-notice` at `2a956c02` (`58033755` M1, `e70fcee0` m1, `d751de86` m2,
  `8f6aa069` + `7dd21bb2` E2E, `2a956c02` note)
- **Worktree:** `ui-directions` (`E2E_PORT=4966`), branch `Kav1n/catalog-notice-review` (merged with `2a956c02`)
- **Host load note:** Tip builds, probes, `catalog-notice`, and all 15 Item 9 regression + axe runs started at 1-min
  load `4.56`–`11.78` (`<= 12`). Only the mutation and base `92bbf9c8` fail-before runs started above `12`
  (`19.99`–`31.25`, report-only).

### Status of round 1 findings

- **M1 — FIXED (`MultiAddPanel.tsx:222-243`, `:333`, `:413`, `MultiAddPanel.catalogNotice.test.tsx`,
  `e2e/catalog-notice.spec.ts:330-363`):**
  Both row `onChange` and Remove call `closeSearchOf(line.key)` (no state update during render), and `searchOpen` is
  also derived from live `lines` so parent-replaced rows cannot keep the notice up. Re-ran our 3-path probe (remove
  row, edit to rejected `"200"`, edit to valid `"100 g oats"` + reopen via `"Search again"`): all pass with zero React
  console warnings. Reverting `MultiAddPanel.tsx` to `e8d62b96` fails all 3 new M1 Vitest tests (`3/12` failed) and
  fails the new `e2e/catalog-notice.spec.ts` remove-row case (`desktop-chromium`).
- **m1 — FIXED (`RowSearch.tsx:106-110`, `ItemPicker.tsx:130-133`, `RowSearch.test.tsx`, `ItemPicker.test.tsx`):**
  Both `client.search(...)` calls now attach `.catch` handlers matching `AddFoodPage.tsx:825-827` (setting `failed`
  and calling `reportFromLoading(false)` in `RowSearch`), covered by 2 new unit tests.
- **m2 — CLOSED (`AskAiReview.tsx:95-115`, `AskAiReview.catalogNotice.test.tsx`):**
  Verified `dexie-react-hooks` 4.4.0 (`node_modules/dexie-react-hooks/dist/dexie-react-hooks.mjs:82-96`) throws
  querier rejections during render to the error boundary. For a never-settling read, `CATALOG_STATUS_WAIT_MS` (2 s)
  starts matching with `whileLoading: true` while keeping the notice hidden on `'unknown'`. Normal reads (`< 2 s`,
  ready or loading) cancel the timer and take the old flash-free path; a late `'loading'` does not double-match
  (`catalogKnown` stays `true`); a late `'ready'` re-matches only flagged unmatched rows (no debounce); unmount
  clears the timer cleanly (`window.clearTimeout(timer)`).
- **n2 — FIXED (`RowSearch.tsx:20`, `ItemPicker.tsx:32`, `docs/notes/CATALOG-NOTICE.md:206-208`):**
  Both `DEBOUNCE_MS` cross-reference comments added; Comlink hold remark corrected.
- **n1 — Accepted follow-up (measured below):**
  Picker empty-box shift when loading ends: `+61 px` on `iphone-webkit` (`390x844`, `722 -> 783`) and `+31 px` on
  `desktop-chromium` (`1440x900`, `447 -> 478`). Stays a separate fixed-height sheet follow-up for Kavin.

### Re-check checklist (Items 1–7)

1. **Scope:** PASS. `e8d62b96..2a956c02` touches only 10 allowed files (`+385 / -44`); `92bbf9c8..2a956c02` stays
   within the exact 16 allowed files. Zero copy, layout, style, guard, timeout, retry, worker-cap, `e2e/support`, or
   `playwright.config.ts` changes. Author note prose lines `<= 120` chars (`0` over).
2. **M1:** PASS (probe + Vitest & E2E mutations verified above; Cancel, Swap, and box-clear unchanged).
3. **m1 & m2:** PASS (both closed above).
4. **n2:** PASS (verified above).
5. **Deferred round 1 browser & static checks on `2a956c02`:**
   - **Item 4 (one-commit rAF sampling):** Verified across all 3 engines — `0` stale frames without notice, `0` frames
     with two notices, `0` blank frames, and exact same-frame swaps in Picker (`16/16` Chromium, `19/19` iPhone),
     Multi-Add review (`7/7` Chromium, `12/12` iPhone), and `"Search again"` (`16/16` Chromium, `17/17` iPhone,
     `17/17` Desktop WebKit).
   - **Item 5 (placement & layout):** Picker empty-box shift measured (`+61 px` iPhone, `+31 px` desktop; n1).
     Multi-Add review `ScrollAnchor` on clamped `390x844` scrolled list: **`0 px` row shift** (`row6Top -456 -> -456`,
     `scrollY 1709 -> 1644`) across all 3 engines. Quick tab with non-empty `q` shows `1` notice (never 2).
     `e2e/askai-shift.spec.ts` passes 4/4 on `desktop-chromium` and `iphone-webkit`.
   - **Item 6 (a11y & focus):** Banner renders `<div role="status" data-ui="banner">`, at most `1` notice per screen
     (`maxNotices=1` on Quick tab). Focus stays pinned (`focusLost=0`) in Picker search box, Multi-Add review row
     input, and `"Search again"` search box across swaps on all 3 engines.
   - **Item 8 (fail-before / pass-after):** `e2e/catalog-notice.spec.ts` (all 4 cases) fails `4/4` on base `92bbf9c8`
     and passes `4/4` on tip `2a956c02` across `desktop-chromium`, `iphone-webkit`, and `desktop-webkit`.
   - **Item 9 (regression specs + axe):** All 15 runs passed at load `6.48`–`11.78` (`<= 12`).
   - **Item 11 (static & build):** `typecheck` PASS, `lint:changed` (`LINT_BASE=92bbf9c8`, 13 files) PASS, Prettier
     PASS, `vitest run apps/web/src/features/nutrition --maxWorkers=2` PASS (`66` files, `770/770` tests), build PASS,
     `check:bundle` PASS (`15.78 KB` headroom, unchanged), `perf:chunks` PASS (`11/13` initial JS chunks, no initial
     weight added).
6. **Sheet (`ui-refresh-b/.shots/CATALOG-NOTICE-sheet/`):** Not retaken in round 2; confirmed no visible state in the
   7-row sheet changes under round 2's edge-case fixes. Kavin's UI rules hold.
7. **Merge fit (`git merge-tree --write-tree 2a956c02`):** All 7 targets CLEAN: `refs/coord/batch18` (`587fd104`),
   `refs/coord/batch19` (`c665230f`), `origin/Kav1n/clock-parse` (`bfe62f82`), `origin/Kav1n/pal-note` (`f2f850a0`),
   `origin/Kav1n/wipe-xtab` (`612e39ac`), `origin/Kav1n/perf-k96c` (`46e80652`), and `origin/Kav1n/test-fd9-type`
   (`5239d2be`).

### Re-check probes, frame sampling & mutations

| Probe / Mutation | Project / Scope | Result |
| --- | --- | --- |
| M1 3-path probe (remove, invalid edit, valid edit + reopen) | Vitest (`_cn-r2-probe`) | PASS (`0` React console warnings) |
| M1 Vitest mutation (`MultiAddPanel.tsx` from `e8d62b96`) | `MultiAddPanel.catalogNotice` | 3 failed / 9 passed (all 3 M1 tests fail) |
| M1 E2E mutation (`MultiAddPanel.tsx` from `e8d62b96`) | `desktop-chromium` | 1 failed (`removing the row` fails) |
| Picker empty-box shift (n1) | `desktop-chromium` / `iphone-webkit` | `+31 px` (`447->478`) / `+61 px` (`722->783`) |
| Picker rAF one-commit + focus | `desktop-chromium` / `iphone-webkit` | `16/16` & `19/19`, `0` violations, `focusLost=0` |
| Review rAF one-commit | `desktop-chromium` / `iphone-webkit` | `7/7` & `12/12`, `0` violations |
| Search again rAF one-commit + focus | all 3 projects | `16/16`, `17/17`, `17/17`, `focusLost=0`, `role=status` |
| Review row focus + Quick-tab single notice | all 3 projects | `quickNotices=1`, `maxNotices=1`, `focusLost=0` |
| Review `ScrollAnchor` (clamped `390x844`) | all 3 projects | `scrollY 1709->1644`, `row6Top -456->-456` (`0 px` shift) |

### Re-check commands run

| Command | Start load (1m) | Result |
| --- | --- | --- |
| M1 probe + M1 Vitest mutation | `4.56` | Probe PASS; mutation 3f/9p |
| `nice -n 10 npm run typecheck` | `5.34` | PASS |
| `LINT_BASE=92bbf9c8 nice -n 10 npm run lint:changed` | `6.88` | PASS (13 files) |
| `npx prettier --check` (14 changed files) | `6.97` | PASS |
| `nice -n 10 npx vitest run apps/web/src/features/nutrition --maxWorkers=2` | `6.81` | PASS (66 files, 770 tests) |
| `nice -n 10 npm run build` (`2a956c02`) | `7.40` | PASS |
| `npm run check:bundle` / `npm run perf:chunks` | `7.05` | PASS (`15.78 KB` headroom; 11 initial JS) |
| `e2e/catalog-notice.spec.ts` (`chromium / iphone / webkit`, Tip) | `6.42 / 7.62 / 9.99` | PASS (4/4 × 3; all `<= 12`) |
| Browser probes (rAF, focus, Quick-tab, `ScrollAnchor`, n1 shift) | `6.99–11.58` | PASS (all `<= 12`; data above) |
| `e2e/food-search-catalog-ready.spec.ts` (`chromium / iphone`) | `6.48 / 6.68` | PASS (3/3 × 2) |
| `e2e/nutrition-add.spec.ts` (`chromium / iphone`) | `6.91 / 7.06` | PASS (6/6 × 2) |
| `e2e/nutrition-search.spec.ts` (`chromium / iphone`) | `7.48 / 7.84` | PASS (`6/6`, `3p/3s`) |
| `e2e/journeys/recipes-meals.spec.ts` (`chromium / iphone`) | `7.58 / 8.01` | PASS (1/1 × 2) |
| `e2e/nutrition-library.spec.ts` (`chromium / iphone`) | `8.39 / 11.78` | PASS (`12/12`, `7p/5s`) |
| `e2e/nutrition-ask-ai.spec.ts` (`chromium / iphone`) | `11.33 / 9.73` | PASS (`17/17`, `13p/4s`) |
| `e2e/askai-shift.spec.ts` (`chromium / iphone`) | `11.13 / 10.97` | PASS (4/4 × 2) |
| `e2e/a11y/axe.spec.ts -g "Add Food\|Food library"` (`chromium`) | `10.16` | PASS (4/4) |
| M1 E2E mutation (`e8d62b96` `MultiAddPanel`, `chromium`) | `19.99` | FAIL as expected (exit 1; report-only) |
| `e2e/catalog-notice.spec.ts` on base `92bbf9c8` (`chromium / iphone / webkit`) | `23.08 / 28.57 / 31.25` | FAIL-BEFORE (4/4 failed × 3; report-only) |
