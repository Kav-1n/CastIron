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
  navigation (for example, back) to another non-empty query before the re-run answers. The banner then stays until
  the new query's answer lands. That is at most one debounce plus a search, and it is never wrong, only late. A URL
  query cleared by Back is no longer a case: the fix round forgets the answer (see "Fix round" below).
- **Pre-existing:** if the re-run fails, the search warning shows above the stale empty state. That is how failures
  already look; this fix does not change it.
- Timing on a real iPhone is unverified. The fix does not depend on timing; the E2E holds the window open on purpose.

## Fix round (2026-12-10, review `FIX-SEARCH-STALE-review.md` on 79b87f5e: 0 blocking, 0 major, 1 minor, 2 nits)

Commits on `Kav1n/fix-search-stale`:

| Commit | What |
|---|---|
| 9dbf63bc | Merge of `origin/Kav1n/fix-askai-shift` 03e041b1 (its fix round; clean, no conflicts) |
| d1608d0c | `fix(nutrition)`: M1, N1, N2 in `AddFoodPage.tsx` |
| 357dac9b | `test(nutrition)`: 4 M1 tests and 1 N1 test in `AddFoodPage.test.tsx` |
| 82c63663 | `test(e2e)`: clear-while-loading case in `e2e/food-search-catalog-ready.spec.ts` |

### What changed and why

- **M1 (minor).** `dropAnswerFromLoading` returned early while the catalog was loading, and it was called only from
  three handlers (box `onChange`, the tab change, Quick add). An answer given while loading therefore outlived its
  query, and a URL `q` cleared by Back or Forward never reached any handler. The helper and its three calls are gone.
  In their place is one rule, applied while rendering, right after the search-result state:
  `if (trimmed === '' && searchResult?.whileLoading === true) setSearchResult(null);`.
  Every route that empties the box (clearing it, Quick add, a tab change, Back or Forward clearing `q`) ends with
  `trimmed === ''`, because `query` is derived from the draft and the URL. So one rule covers all of them, including
  routes added later. React re-renders before the commit when state is set during render, so no frame shows the old
  answer. The rule works the same while loading and after; while loading, the banner still shows (its rule is
  unchanged), and once the catalog is ready a new query asks fresh instead of replaying "No local matches".
  `lint:changed` raises nothing on it (react-hooks 7.1.1 allows a conditional set during render).
- **N1 (nit).** On loading→error, the search effect ran again because `catalogLoading` was in its dependencies, and
  re-announced the same answer. The effect now reads the loading state through `useEffectEvent` (React 19.3.1) at the
  moment the debounced search is sent. Its dependencies are back to `[trimmed, prepare]`. Loading→ready still re-runs
  it through `prepare` (K65); loading→error does not, since `prepare` keeps its identity there. A search sent while
  loading and still in flight when the catalog turns ready is dropped by the re-run's cleanup (`live = false`), as
  before.
- **N2 (nit).** A doc comment at `SEARCH_DEBOUNCE_MS` names its copy in `e2e/food-search-catalog-ready.spec.ts`.
- **E2E.** The new case reuses the existing holds; the timer hold and the bundle hold are now two helpers in the spec
  (`installDebounceHold`, `holdFoodsBundle`), shared by the existing FIX-SEARCH-STALE case and the new one. The
  existing case's steps and assertions are unchanged. The new case types "oats" while the bundle is held, clears the
  box, releases the bundle and waits for the banner to go (with an empty box on Search it shows only while loading,
  so its going means ready). It then types "oats" again with the debounce held: the banner and the old empty state
  must stay hidden, and the results must arrive without the banner once the debounce runs.

No copy, layout, style, timeout, retry or worker-cap change; no `playwright.config.ts` change.

### Fail-before / pass-after

Vitest: 79b87f5e's `AddFoodPage.tsx` swapped in (unchanged by the merge), then the fix restored; the diff was
checked afterwards.

| Test | 79b87f5e | Tip |
|---|---|---|
| M1 "clearing the box while loading" | **fail**: loading banner found after ready | pass |
| M1 "tapping Quick add while loading" | **fail**: banner found | pass |
| M1 "switching tabs while loading" | **fail**: banner found | pass |
| M1 "a URL query cleared by Back while loading, then restored by Forward" | **fail**: banner found | pass |
| N1 "does not ask again or announce again when the catalog fails to load" | **fail**: 2 searches, expected 1 | pass |

E2E `[FIX-SEARCH-STALE] clearing the box while the database loads does not bring the banner back later`: 79b87f5e was
built in a detached worktree (port 4960) with the new spec copied in.

| Project | 79b87f5e | Tip |
|---|---|---|
| desktop-chromium | **fail** at line 235: banner visible after typing "oats" again | pass |
| iphone-webkit | **fail** at line 235 | pass |
| desktop-webkit | **fail** at line 235 | pass |

### ScrollAnchor check

Since 03e041b1, ScrollAnchor measures only when the banner unmounts. Under this fix, that happens when the
post-load answer lands, not when the catalog turns ready. A throwaway probe spec (deleted afterwards) used the
setup of `askai-shift.spec.ts`: 390×844, Zorblat custom foods, catalog worker and manifest held, and a scroll position
that is clamped (10 foods, `maxY - 60`) or not (28 foods, 320). It then held the search debounce, released the catalog,
measured at "ready, answer held", and ran the held debounce.

| Project | Case | At ready (held) | Row top before → after | Instant `scrollTo` calls |
|---|---|---|---|---|
| desktop-chromium | clamped (scrollY 719 → 635) | banner shown, 0 calls, row 293 | 293 → 293 | 0 (native anchoring) |
| desktop-chromium | unclamped (320 → 236) | banner shown, 0 calls, row 692 | 692 → 692 | 0 |
| desktop-webkit | clamped (719 → 635) | banner shown, 0 calls, row 293 | 293 → 293 | **1** (compensation) |
| desktop-webkit | unclamped (320 → 236) | banner shown, 0 calls, row 692 | 692 → 692 | 0 |
| iphone-webkit | clamped (719 → 635) | banner shown, 0 calls, row 293 | 293 → 293 | **1** (compensation) |
| iphone-webkit | unclamped (320 → 236) | banner shown, 0 calls, row 692 | 692 → 692 | 0 |

The WebKit compensation fires once, at the answer commit, while scrolled, and the anchor does not move. Nothing
scrolls at "ready". `e2e/askai-shift.spec.ts` passes 4/4 on all 3 projects (its banner unmount is now that same
answer commit). No ScrollAnchor problem to report.

### Sheet

`.shots/SEARCH-STALE-sheet/` was copied from ui-refresh-a. The after shots were retaken with the throwaway shot spec on
the build of 82c63663 (desktop-chromium and iphone-webkit), then compared with sharp's raw pixels. All 6 match the old
after shots exactly (0 differing pixels each). No image changed and no caption changed. The header now names base
803d3e99 and after 82c63663, plus the pixel match; `sheet.png` was re-rendered. The iphone-webkit shot run again ended
with the "CSP console errors" teardown check after all shots were written (screenshot runs only; see above).

### Commands and results (load = 1-minute load average at start; all above 12, so browser runs are report only)

| Command | Load | Result |
|---|---|---|
| `npx prettier --write` (2 source files, the spec) | 14.2 | unchanged |
| `npm run typecheck` | 14.2 | pass |
| `LINT_BASE=587fd104 npm run lint:changed` | 21.6 | pass (9 files) |
| Vitest `AddFoodPage.test.tsx` + `catalogBanner.test.ts` | 21.6 | 46/46 pass |
| Vitest fail-before, `-t "fix round"`, 79b87f5e page | 19.3 | 5/5 fail (as intended) |
| `npx vitest run apps/web/src/features/nutrition --maxWorkers=2` | 21.1 | 64 files, 738/738 pass |
| `npm run build` | 28.8 | pass |
| `npm run check:bundle` | 28.1 | pass (15.78 KB headroom) |
| `npm run perf:chunks` | 28.1 | pass (AddFoodPage 8.83 KB gz) |

E2E on one production build of 82c63663 (port 4959), each
`nice -n 10 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1 --retries=0`:

| Spec | desktop-chromium | iphone-webkit | desktop-webkit |
|---|---|---|---|
| `food-search-catalog-ready` | 3/3 pass (load 27.4) | 3/3 pass (27.2) | 3/3 pass (25.4) |
| `askai-shift` | 4/4 pass (25.4) | 4/4 pass (24.6) | 4/4 pass (23.8) |
| `nutrition-off` | 7/7 pass (26.3) | 7/7 pass (26.0) | 7/7 pass (32.5) |
| `nutrition-add` | 6/6 pass (27.3) | 6/6 pass (24.3) | 6/6 pass (20.3) |
| `a11y/axe.spec.ts -g "Add Food"` | 2/2 pass (16.6) | 2/2 pass (14.5) | not asked |
| ScrollAnchor probe (throwaway) | 2/2 pass (26.7) | 2/2 pass (28.7) | 2/2 pass (26.6) |
| New case on 79b87f5e (port 4960) | 1/1 fail, as intended (27.4) | 1/1 fail (26.8) | 1/1 fail (25.4) |

`e2e/nutrition-off.spec.ts` needed no change this round.

### Merge fit (`git merge-tree --write-tree HEAD <ref>`, tip 82c63663, after `git fetch`)

| Ref | Tip | Result |
|---|---|---|
| `refs/coord/batch18` | 587fd104 | clean |
| `origin/Kav1n/segctrl-ro` | a139e4fd | clean |
| `origin/Kav1n/fix-onboarding-footer` | 82107e46 | clean |
| `origin/Kav1n/test-as177` | 2ed8ae36 | clean |
| `origin/Kav1n/sync-import-fail` | df09b9cb | clean |
| `origin/Kav1n/fix-askai-shift` | 03e041b1 | already merged (9dbf63bc) |

### Open after the fix round

- **Decision (unchanged):** whether RowSearch (Multi-Add) and ItemPicker should get a loading line.
- **Load:** every browser run started at load 14–33, so all of them are report only.
- **Sheet:** unchanged pixel for pixel, so the approval already asked for still covers it.
