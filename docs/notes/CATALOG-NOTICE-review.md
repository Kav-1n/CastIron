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
