# FIX-SEARCH-STALE — Add Food showed a pre-load "No local matches" without the loading banner

Branch `Kav1n/fix-search-stale`, from `origin/Kav1n/fix-askai-shift` `803d3e99`. Worker: claude-opus.
Worktree: `ui-refresh-a` (E2E port 4971; the fail-before worktree used 4972).

## Outcome

Fixed. Once the food database is ready, Add Food keeps the "Food database is loading…" banner above the search box
until the answer asked under the loaded database arrives, the search fails, or the box is cleared. A pre-load
"No local matches" is therefore never shown on its own. The banner and the new results then change in one commit.
Nothing changes while the database is still loading, no copy is added, and no skeleton flashes. The FIX-ASKAI-SHIFT
`ScrollAnchor` still wraps the banner, so the scroll behaviour is unchanged.

`openSearch` in `e2e/nutrition-off.spec.ts` now waits for the banner to be hidden before it waits for the final answer,
so FD-9 can no longer press "Search Open Food Facts" while the results are about to replace the empty state.

## Mechanism (triage confirmed by reading the code)

- The banner condition was `catalog.status === 'loading' && (tab === 'search' || trimmed !== '')`, so it depended
  only on the catalog status.
- A query typed while the catalog loads is answered from the index as it was then, usually empty: "No local matches
  for 'oats'".
- When the status turns `ready`, the banner unmounted in that same render. The K65 re-run (the search effect runs again
  because `prepare` changes identity) still needed the 120 ms debounce, `prepare` re-reading `catalogFoods` in the
  search worker, and the search itself. During that window the screen showed the old empty answer with no banner.
- When the answer arrived, the results list pushed "Search Open Food Facts" down. In CI this happened in the middle
  of FD-9's press, and React Aria cancelled the press. PERF-K99 (the catalog import moved into a worker) made this
  overlap likely on desktop-webkit.

## Fix

- New `apps/web/src/features/nutrition/add/catalogBanner.ts`: `showCatalogLoadingBanner(input)`, a pure rule.
  - Not on the Search tab with an empty query: no banner. This is the existing rule.
  - Status `loading`: banner. This is the existing rule.
  - Status `ready`: banner only when the query is non-empty, the last search has not failed, and the stored answer
    was asked while the catalog was loading.
  - Status `error`: never. It never showed the banner before.
- `AddFoodPage.tsx`:
  - The stored `searchResult` records `whileLoading`.
  - The search effect also depends on `catalogLoading`. On loading→ready, `prepare` changes identity in the same
    render, so this adds no extra run. It adds runs only on loading↔error, which is rare and harmless.
  - The banner uses the new rule.
  - Clearing the box, a tab change that clears the query, and "Quick add" from the empty state call
    `dropAnswerFromLoading()`. Once the catalog is ready, that forgets a pre-load answer, so the banner does not come
    back for a later query. These are event handlers, not effects, to stay clear of the React hooks lint rules
    (`eslint-plugin-react-hooks` 7).
  - A new query typed after "ready" keeps the banner until its own answer lands (one debounce plus a search). The
    banner does not drop and come back.

### RowSearch and ItemPicker: unchanged (decision needed)

- `RowSearch.tsx` (Multi-Add row candidates) and `library/ItemPicker.tsx` use the same catalog gate, so they have the
  same stale window: a row typed while loading shows "No match" until the K65 re-run answers.
- They have **no loading banner at all**, during loading or after it. Their stale answer is replaced by the new one
  in a single commit, which is the same as before PERF-K99. There is no state that is "answer without banner" to fix.
- Fixing them "the same way" would mean adding a loading banner or line to each, which is a new UI element. Kavin's
  rule is that copy does not increase, so I left both unchanged.
- Coordinator or Kavin to decide whether those two should show `CATALOG_LOADING_TEXT` while loading. That would be its
  own small task.

## Tests

- `catalogBanner.test.ts` (new, 4 tests): the pure rule.
- `AddFoodPage.test.tsx`, new describe "FIX-SEARCH-STALE: the loading banner stays until the answer asked under the
  loaded catalog lands" (4 tests). A held search client answers the first search empty and holds every later one.
  - The stale "No local matches" stays under the banner after "ready". Then the results and the banner swap together.
    Calls: search, refresh, search.
  - The re-run fails: the banner drops and the search warning shows.
  - The box is cleared: the banner drops, and typing "rice" does not bring it back.
  - While loading: nothing changes.
- `e2e/food-search-catalog-ready.spec.ts`, new test `[FIX-SEARCH-STALE] once the database loads, the old empty
  answer never shows without the loading banner`:
  - Holds the foods bundle route, types "oats", and waits for the empty answer and the banner.
  - Arms a `MutationObserver` that records every DOM state showing "No local matches for 'oats'" without the banner
    text.
  - An init script wraps `window.setTimeout` and holds only 120 ms timers (`SEARCH_DEBOUNCE_MS`; nothing else in `src`
    uses 120 ms). This keeps the window between "ready" and "re-run answered" open, so the check is deterministic.
    `page.clock` would freeze every page timer (Dexie, React Aria, boot), so I did not use it.
  - Releases the bundle and waits until the held debounce shows that the page saw "ready". Then it expects the banner
    and the empty answer visible and no violations.
  - Runs the held timers, then expects the results visible, the banner and the empty answer hidden, and still no
    violations.
- `e2e/nutrition-off.spec.ts` `openSearch`: waits for the banner to be hidden (60 s) before the existing
  results-or-empty wait.

## Commands and results (2026-12-10, after the coordinator's Resume)

The host load was 28–40 for every browser run, above the limit of 12, because of other work on the server. So all
browser results below are **report only**. The coordinator may want them re-run on a quiet machine.

| Time (UTC) | Load | Command | Result |
|---|---|---|---|
| 09:08 | 11.7 | `npm ci` | ok, 688 packages |
| 09:08 | 12.9 | `npm run typecheck` | pass |
| 09:09 | 20.0 | `LINT_BASE=803d3e99 npm run lint:changed` | first run: Prettier issues in 3 files; fixed with `prettier --write` (commit `1efecadb`) |
| 09:10 | 28.1 | `LINT_BASE=803d3e99 npm run lint:changed` | pass |
| 09:10 | 28.1 | `vitest run catalogBanner.test.ts AddFoodPage.test.tsx RowSearch.test.tsx --maxWorkers=2` | 3 files, 42/42 pass |
| 09:11 | 29.7 | `npm run build`; `npm run check:bundle`; `npm run perf:chunks` | pass; bundle within 200 KB gzip (15.77 KB headroom); AddFoodPage chunk 8.79 KB gz |

E2E: production build, `nice -n 10 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1
--retries=0`.

| Start (UTC) | Load | Spec | Project | Result |
|---|---|---|---|---|
| 09:11:21 | 31.3 | `food-search-catalog-ready.spec.ts` | desktop-chromium | 2 passed |
| 09:11:30 | 32.8 | `food-search-catalog-ready.spec.ts` | desktop-webkit | 2 passed |
| 09:11:41 | 34.7 | `food-search-catalog-ready.spec.ts` | iphone-webkit | 2 passed |
| 09:11:57 | 34.5 | `nutrition-off.spec.ts` | desktop-webkit | 7 passed |
| 09:12:29 | 32.7 | `nutrition-off.spec.ts` | desktop-chromium | 7 passed |
| 09:12:52 | 28.2 | `nutrition-off.spec.ts` | iphone-webkit | 7 passed |
| 09:13:22 | 29.1 | `askai-shift.spec.ts` | desktop-chromium | 3 passed |
| 09:13:35 | 28.6 | `askai-shift.spec.ts` | desktop-webkit | 3 passed |
| 09:13:53 | 32.6 | `askai-shift.spec.ts` | iphone-webkit | 3 passed |
| 09:14:10 | 34.4 | `nutrition-add.spec.ts` | desktop-chromium | 6 passed |
| 09:14:32 | 35.4 | `nutrition-add.spec.ts` | desktop-webkit | 6 passed |
| 09:15:00 | 36.5 | `nutrition-add.spec.ts` | iphone-webkit | 6 passed |
| 09:15:23 | 34.5 | `a11y/axe.spec.ts -g "Add Food"` | desktop-chromium | 2 passed |
| 09:16:24 | 28.6 | `a11y/axe.spec.ts -g "Add Food"` | iphone-webkit | 2 passed |

### Fail-before / pass-after

The base is a detached worktree at `803d3e99` with the new tests copied in. It was built separately (09:17, load 28.1).

| Check | 803d3e99 (before) | fix tip |
|---|---|---|
| E2E `[FIX-SEARCH-STALE]`, desktop-chromium (09:17:34, load 29.9) | **fail**: banner not found at the held moment (line 151) | pass |
| E2E `[FIX-SEARCH-STALE]`, desktop-webkit (09:17:49, load 27.7) | **fail**, same line | pass |
| E2E `[FIX-SEARCH-STALE]`, iphone-webkit (09:18:06, load 33.7) | **fail**, same line | pass |
| Vitest "keeps 'No local matches' under the banner…" (09:12, load 32.8) | **fail**: banner text not found | pass |
| Vitest "drops the banner when the box is cleared…" | **fail**: banner text not found | pass |
| Vitest "drops the banner when the re-run fails…" (guard) | pass | pass |
| Vitest "changes nothing while the catalog is still loading" (guard) | pass | pass |

## Before/after sheet (Kavin's approval needed)

`.shots/SEARCH-STALE-sheet/` (`index.html`, `sheet.png`, `img/`; not committed, `.shots/` is git-ignored). It shows
three moments: database loading; database ready with the re-run held; results. Each is shown before and after, at
iPhone 390×844 (WebKit) and desktop 1440×900 (Chromium). The only difference is moment 2: before, "No local matches
for 'oats'" shows with no banner; after, the banner stays. Moments 1 and 3 look the same before and after.

The shots came from a throwaway spec, deleted afterwards, that uses the same timer hold. The WebKit shot runs ended with
the suite's "CSP console errors" teardown check. This happened before and after the fix, on screenshot runs only.
All shots were written before teardown. The committed spec passes on WebKit without it.

## Merge fit (`git merge-tree --write-tree HEAD <ref>`, tip `1efecadb`)

| Ref | Tip | Result |
|---|---|---|
| `refs/coord/batch18` | 587fd104 | clean |
| `origin/Kav1n/segctrl-ro` | 2fa3e1b2 (touches `AddFoodPage.tsx`) | clean |
| `origin/Kav1n/test-as177` | cd1d2ba1 | clean |
| `origin/Kav1n/fix-onboarding-footer` | 9fad3199 | clean |
| `origin/Kav1n/sync-import-fail` | 3a14d96d | clean |

`origin/Kav1n/fix-askai-shift` is still `803d3e99`, so nothing needed merging.

## Files changed

- `apps/web/src/features/nutrition/add/catalogBanner.ts` (new)
- `apps/web/src/features/nutrition/add/catalogBanner.test.ts` (new)
- `apps/web/src/features/nutrition/add/AddFoodPage.tsx`
- `apps/web/src/features/nutrition/add/AddFoodPage.test.tsx`
- `e2e/food-search-catalog-ready.spec.ts`
- `e2e/nutrition-off.spec.ts` (`openSearch` only)
- `docs/notes/FIX-SEARCH-STALE.md`

## Open issues and follow-ups

- **Decision:** whether RowSearch (Multi-Add) and ItemPicker should get a loading line. They have none today; see
  above.
- **Load:** every browser run was at load 28–40, so all of them are report only. Re-run them on a quiet machine,
  or in the pre-merge CI.
- **Edge case:** suppose a pre-load answer is on screen, the catalog turns ready, and the URL query then changes by
  navigation (for example, back) before the re-run answers. The banner then stays until the new query's answer lands.
  That is at most one debounce plus a search, and it is never wrong, only late.
- **Pre-existing:** if the re-run fails, the search warning shows above the stale empty state. That is how failures
  already look; this fix does not change it.
- Timing on a real iPhone is unverified. The fix does not depend on timing; the E2E holds the window open on purpose.
