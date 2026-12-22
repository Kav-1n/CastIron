# CATALOG-NOTICE — "Food database is loading…" in the picker, the Multi-Add review and Ask AI's review

Branch `Kav1n/catalog-notice`, from `Kav1n/fix-search-stale` `92bbf9c8`. Worker: claude-opus.
Worktree: `ui-refresh-b` (E2E port 4959; the fail-before worktree `/tmp/cn-base` used 4960).

## Outcome (what changes for the user)

- **Food picker** (recipe and saved-meal editors, "Add ingredient" / "Add food"): while the food database loads, the
  search step shows "Food database is loading…" between the search box and the answer. Once the database is ready,
  the notice stays until the answer asked while loading is replaced by the new one, the box is cleared, or the search
  fails. "No foods match…" from loading never shows without it; the notice and the results change in one commit.
- **Multi-Add review** (Add Food → Quick → Multi-Add → Review): one notice above the list while the database loads.
  It also covers the open "Search again" box. Rows that still show "No match" from loading are matched again once
  the database is ready; the rows, the notice and "Add all (n)" change in one commit.
- **Ask AI review**: the same behaviour. The notice sits below the "AI estimate" note, above the rows.
- **Never two notices**: on Add Food's Quick tab, while the page's own banner shows (the search box has text), the
  review's notice is suppressed.
- No new copy: the notice is the first sentence of Add Food's banner, whose text stays byte for byte
  (`'Food database is loading… You can still quick add or create custom foods.'`). No new steps, taps or
  announcements; back links and key actions are unchanged.

## Design and why

### One shared rule (`search/catalogBanner.ts`)

`add/catalogBanner.ts` moved to `search/catalogBanner.ts` (with its test), since three features now use it.

- `CATALOG_LOADING_SHORT_TEXT = 'Food database is loading…'`; Add Food builds its banner text from it.
- `showCatalogLoadingNotice(status, awaiting)` = `status === 'loading' || (status === 'ready' && awaiting)`. This is
  the FIX-SEARCH-STALE rule with the "is an answer from loading still on screen" part passed in.
- `answerAwaitsLoadedCatalog({ query, answeredWhileLoading, searchFailed })` gives `awaiting` for a search box; the
  picker and Add Food use it through `showCatalogLoadingBanner` (unchanged behaviour for Add Food).
- `catalogNoticeStatus(catalog)` adds an `'unknown'` status. `useCatalogStatus()` answers `loading` with
  `resolved: false` before its first Dexie read; a screen mounted after the database loaded would otherwise flash
  the notice for a frame. The notice never shows while unknown, and an answer sent then is not counted as "from
  loading". Add Food keeps passing the raw status, so its behaviour is unchanged.
- `search/CatalogLoadingNotice.tsx` renders the info `Banner` with the short text, so the three screens cannot drift.

### Placement

- **Picker**: between the search box and the answer, right above the answer it qualifies. Nothing above the box
  changes, so inside the sheet the box keeps its place and no ScrollAnchor is needed. One caveat: the picker sheet
  sizes to its content (pinned to the bottom on iPhone, centred on desktop). So anything below the box moves the box
  on screen, as results already do today. The notice shows as soon as the picker opens while loading, before any
  typing. Once ready, it leaves in the same update as the answer it qualifies. It changes on its own only when the
  database finishes with the box empty. Then the box moves down (about 50 px on iPhone, about 30 px on desktop)
  while nobody is typing. A fixed-height sheet would avoid that, but it is outside this task.
- **Reviews**: one notice above the list (`<ol aria-label="Foods to review">`), inside a `ScrollAnchor` anchored on
  the list. When it goes while the reader is scrolled down the list, the rows stay where they are. A notice per row
  would repeat the same sentence n times; above the list, it is read before the rows it explains and stays put
  while "Search again" opens inside a row.

### Re-matching review rows

- `resolveLines(lines, { whileLoading, prepare })` marks food rows that found no match while loading with
  `matchedWhileLoading`. `prepare` is the screen's K65 catalog gate, called before matching.
- A row awaits the loaded database while: it is marked, its text is unchanged since it was matched
  (`text === resolvedText`), it has no food, and its error is still its own "No match found for '…'".
- When the status turns `ready`, `MultiAddReview` matches all awaiting rows again in one `resolveLines` call, with no
  debounce. The answer lands only on rows still awaiting from the same text; it keeps the row key. Edited (and not
  yet left), swapped and removed rows are left alone; rows matched while loading are never touched. A failed
  re-match clears the mark, so the notice goes and the row keeps its "No match" and its actions.
- "Search again": `RowSearch` reports `onAnswerFromLoading(whileLoading)` in the same async callback as its
  `setFound` (one batched commit), `false` on a failed search or an emptied box. The review's notice counts the open
  box as awaiting while it shows an answer from loading.
- Swapping a row (picking a "Search again" candidate) clears its mark.
- **Decision for Kavin**: a row edited and left (blurred) while loading is matched again then, still under the
  loading database; if that finds nothing it is marked again, so it is re-matched once ready from its new text. A
  row being edited (text differs from what was matched) is left alone until it is left.
- **Ask AI**: `AskAiReview` waits for the first status read before it matches the answer (its skeleton shows
  meanwhile, usually one frame). Otherwise an answer matched before the read could not be told apart from one matched
  under the loaded database, and its "No match" rows would never be re-matched.

## Files changed

| File | Change |
|---|---|
| `apps/web/src/features/nutrition/search/catalogBanner.ts` | moved from `add/`; shared rule, short text, unknown status |
| `apps/web/src/features/nutrition/search/catalogBanner.test.ts` | moved from `add/`; tests for the shared rule |
| `apps/web/src/features/nutrition/search/CatalogLoadingNotice.tsx` | new: the info `Banner` with the short text |
| `apps/web/src/features/nutrition/add/AddFoodPage.tsx` | imports; banner text built from the short text; `pageNoticeShown` |
| `apps/web/src/features/nutrition/library/ItemPicker.tsx` | notice in the search step; answer records `whileLoading` |
| `apps/web/src/features/nutrition/add/RowSearch.tsx` | `onAnswerFromLoading`; answer records `whileLoading` |
| `apps/web/src/features/nutrition/add/MultiAddPanel.tsx` | `matchedWhileLoading`, `resolveLines` options, notice, re-match |
| `apps/web/src/features/nutrition/ask-ai/AskAiReview.tsx` | waits for the status; passes `whileLoading` and `prepare` |
| `apps/web/src/features/nutrition/library/ItemPicker.test.tsx` | 5 new tests |
| `apps/web/src/features/nutrition/add/RowSearch.test.tsx` | 4 new tests |
| `apps/web/src/features/nutrition/add/MultiAddPanel.catalogNotice.test.tsx` | new: 6 review tests, 3 Add Food tests |
| `apps/web/src/features/nutrition/ask-ai/AskAiReview.catalogNotice.test.tsx` | new: 2 tests |
| `e2e/catalog-notice.spec.ts` | new: picker, Multi-Add review, "Search again" |
| `docs/notes/CATALOG-NOTICE.md` | this note |
| `.shots/CATALOG-NOTICE-sheet/` | before/after sheet (git-ignored, not committed) |

## Commands and results

Run in `ui-refresh-b` on the server, Node 26, under the CPU rules: Vitest `--maxWorkers=2`, Playwright
`--workers=1 --retries=0` under `nice -n 10 dbus-run-session --` and `timeout`, against one production build. No
heavy.sh runs. A full CI from another worker ran on the server during the browser runs, so the load was above 20.

| Command | Load at start | Result |
|---|---|---|
| `npx vitest run` on the 5 touched test files | ~8 | 32/32 pass |
| `npx vitest run` on 20 nearby files (catalogBanner, RowSearch, ItemPicker, AddFoodPage, AddFoodPage.library, MultiAddPanel.createFood, ScrollAnchor, ItemsSection, useCatalogSearchGate, all of `add/` and `ask-ai/`) | ~16 | 265/265 pass |
| `npm run typecheck` | — | pass |
| `npx tsc -p e2e/tsconfig.json --noEmit` | — | pass |
| `LINT_BASE=92bbf9c8 npm run lint:changed` | — | clean (13 files) |
| `npx prettier --check` on the changed files | — | clean |
| `npm run build` | — | OK |
| `npm run check:bundle` | — | PASS, 15.78 KB headroom (unchanged from FIX-SEARCH-STALE) |
| `npm run perf:chunks` | — | OK: MultiAddPanel 9.74 KB gz, AddFoodPage 8.35 KB gz, AskAiPage 10.93 KB gz |

### Regression specs (tip, `--retries=0`)

| Spec | Project | Start (UTC) | Load | Result |
|---|---|---|---|---|
| `food-search-catalog-ready.spec.ts` | desktop-chromium | 11:15:59 | 22.04 | 3 passed |
| `food-search-catalog-ready.spec.ts` | iphone-webkit | 11:16:06 | 21.16 | 3 passed |
| `nutrition-add.spec.ts` | desktop-chromium | 11:16:17 | 21.53 | 6 passed |
| `nutrition-add.spec.ts` | iphone-webkit | 11:16:31 | 20.23 | 6 passed |
| `journeys/recipes-meals.spec.ts` | desktop-chromium | 11:16:53 | 20.35 | 1 passed |
| `journeys/recipes-meals.spec.ts` | iphone-webkit | 11:17:12 | 21.89 | 1 passed |
| `nutrition-library.spec.ts` | desktop-chromium | 11:17:43 | 27.70 | 12 passed |
| `nutrition-library.spec.ts` | iphone-webkit | 11:18:53 | 25.49 | 7 passed, 5 skipped (the spec's own phone-size skip) |
| `nutrition-ask-ai.spec.ts` | desktop-chromium | 11:19:52 | 33.61 | 17 passed |
| `askai-shift.spec.ts` | desktop-chromium | 11:21:07 | 33.18 | 4 passed |
| `a11y/axe.spec.ts -g "Add Food\|loaded Food library routes"` | desktop-chromium | 11:21:21 | 33.28 | 3 passed (Today/diary/Add Food, Food library routes, Add Food sheets) |

Visual baselines: not run and not changed. The notice shows only while the database loads. The visual specs that
cover the Multi-Add and Ask AI reviews (`food-states.visual.ts`, `q3-2-extra.visual.ts`) shoot them with every line
matched to a catalog food, so with the database ready, where the screens are unchanged. No visual spec opens the
picker while the database loads.

## Fail before, pass after

### Vitest

The tip's test files run against the `92bbf9c8` sources (the new `search/catalogBanner.ts` kept so imports resolve,
the base `add/catalogBanner.ts` put back for the base screens): **14 fail, 18 pass**. On the tip: **32/32 pass**.

| Fails on 92bbf9c8 | File |
|---|---|
| all 4 CATALOG-NOTICE tests | `RowSearch.test.tsx` |
| notice between the box and the answer; keeps the notice once ready until the answer lands; drops it on clear | `ItemPicker.test.tsx` |
| one notice; re-matches only stale rows; rows, notice and Add all in one commit; failed re-match drops the notice; edited-and-left row | `MultiAddPanel.catalogNotice.test.tsx` (review) |
| review notice when the page banner is hidden | `MultiAddPanel.catalogNotice.test.tsx` (Add Food) |
| waits for the first status read, then re-matches once ready | `AskAiReview.catalogNotice.test.tsx` |

The 18 that pass on the base are guards: no notice when the database is ready from the start (Multi-Add, Ask AI),
only the page banner while Add Food's box has text, Add Food's text byte for byte, the shared-rule tests, and two
picker tests.

### E2E (`e2e/catalog-notice.spec.ts`, `--retries=0 --workers=1`)

| Build | Project | Start (UTC) | Load | Result |
|---|---|---|---|---|
| tip | desktop-chromium | 11:04:16 | 21.55 | 3 passed |
| tip | iphone-webkit | 11:05:19 | 23.45 | 3 passed |
| tip | desktop-webkit | 11:05:30 | 22.01 | 3 passed |
| 92bbf9c8 | desktop-chromium | 11:04:30 | 23.58 | 3 failed |
| 92bbf9c8 | iphone-webkit | 11:05:42 | 21.16 | 3 failed |
| 92bbf9c8 | desktop-webkit | 11:06:26 | 24.93 | 3 failed |

On the base each test fails at its first notice check: the picker at `expect(notice).toBeVisible()`, the review and
"Search again" at `expect(notice).toHaveCount(1)`.

The spec copies the helpers from `food-search-catalog-ready.spec.ts` (the database file held at the network, the
150 ms debounce held so the post-ready re-run waits). The review's re-match has no debounce, so the spec holds the
worker's `matchLines` call instead (a `Worker.prototype.postMessage` wrapper that holds comlink's
`{ type: 'APPLY', path: ['matchLines'] }` message). A `MutationObserver` records any DOM state where an answer from
loading shows without the notice; the test fails if it recorded one.

## Merge fit

`git merge-tree --write-tree` of the final tip against each ref, after `git fetch origin` and
`git fetch origin '+refs/coord/*:refs/coord/*'`: clean (exit 0, no conflicts) against all six.

| Ref | SHA | Result |
|---|---|---|
| `refs/coord/batch18` | `587fd104` | clean |
| `refs/coord/batch19` | `225e1b91` | clean |
| `origin/Kav1n/test-as177` | `2ed8ae36` | clean |
| `origin/Kav1n/segctrl-ro` | `a139e4fd` | clean |
| `origin/Kav1n/sync-import-fail` | `df09b9cb` | clean |
| `origin/Kav1n/fix-onboarding-footer` | `ab9e8c93` | clean |

`origin/Kav1n/fix-search-stale` had no new commits past `92bbf9c8`; nothing was merged in.

## Sheet

`.shots/CATALOG-NOTICE-sheet/` (`index.html`, `sheet.png`, `img/`; in the `ui-refresh-b` worktree, not committed:
`.shots/` is git-ignored, as with SEARCH-STALE's sheet). Before `92bbf9c8`, after `bc801b84`, iPhone 390 × 844
WebKit (light and dark) and desktop 1440 × 900 Chromium (light and dark). Seven states: the picker while loading,
just after loading with the re-run held, and with results; the Multi-Add review while loading and after loading;
the "Search again" box while loading; Ask AI's review while loading. **Kavin's OK is needed on the sheet.**

The shots came from a throwaway spec (deleted) using the same holds as the committed spec. Its iPhone WebKit runs
ended with the known "CSP console errors detected" teardown check; every shot was written before teardown, and the
committed spec passes on WebKit.

## Open issues and follow-ups

- Picker sheet height (see Placement): when the database finishes while the picker's box is empty, the notice
  leaves on its own and the content-sized sheet moves the box by about 50 px (iPhone) or 30 px (desktop). Results
  already move it the same way today. A fixed-height picker sheet would fix both; that is a separate task.

- The E2E hold for the review depends on comlink's message shape (`type: 'APPLY'`, `path`). If comlink changes it,
  the spec fails loudly rather than passing untested: it polls `heldMatchCount > 0` (`e2e/catalog-notice.spec.ts`,
  the review test) before it checks anything, and that poll times out when nothing is held (corrected in round 2).
- Ask AI has no E2E test of its own here (the unit tests cover it; the sheet shows it). The flow is the same
  `MultiAddReview` component as Multi-Add.
- The notice is the same info `Banner` as Add Food's, with its `role="status"`: screen readers hear it once when it
  appears, as on Add Food.

## Round 2 (review fixes)

The review (`docs/notes/CATALOG-NOTICE-review.md` on `Kav1n/catalog-notice-review`, f1d9115e) found 1 major, 2 minor
and 2 nits. No copy, steps, taps, back links or key-action positions change; nothing on screen looks different
outside the edge cases below, so the sheet in `.shots/CATALOG-NOTICE-sheet/` was not retaken.

### Findings and what was done

- **M1, the notice stuck after removing or editing the row whose "Search again" box was open.** Both approaches
  together, neither with a state update during render:
  - *Handler reset* (the fix that matters): the row's text `onChange` and its Remove button call `closeSearchOf(key)`
    first, which closes the box (`openSearch(null)` also clears `rowSearchFromLoading`) only when it is that row's
    box. Closing it for good is what stops the reopen: before, the box stayed open in state while it was merely
    hidden, so a row edited back to valid text showed it again on blur without a tap. Now only a tap on "Search
    again" opens it.
  - *Derived from live rows* (a guard): the notice counts the box only while `searchOpen` holds, which is computed in
    render from `lines` (a live row with that key that still shows its box, not edited since it resolved). So if the
    parent ever replaces the rows by another path (both Multi-Add and Ask AI own the rows they pass in), a box
    answer from loading cannot keep the notice up for a row that is gone. Deriving alone would not have fixed the
    reopen, and resetting state from render to cover it would be a setState during render; the handler does the
    reset instead.
- **m1, a rejected search left the loading flags set.** `RowSearch.tsx` and `library/ItemPicker.tsx` now end
  `client.search(...)` with `.catch`, like `AddFoodPage.tsx:825-827`: when still live it sets `failed` (the existing
  "Search isn't available" text) and RowSearch reports `false` to the review, so the notice stops waiting.
- **m2, Ask AI's review could wait on the skeleton forever.** Evidence first: `useCatalogStatus` reads
  `meta.catalog` with dexie-react-hooks' `useLiveQuery`; in 4.4.0 a failed read is thrown during render
  (`dexie-react-hooks.mjs:93-96`), so it reaches the error boundary and does not leave the skeleton up. Only a read
  that never settles (for example an IndexedDB open blocked by another tab) keeps `resolved: false`, and the rest of
  Ask AI renders through it (`useSettings` has a boot default). The smallest fix: after `CATALOG_STATUS_WAIT_MS`
  (2 s) without a first read, matching starts as if the database were loading, so rows that find nothing are flagged
  and matched again once the status reads ready. An unknown status shows no notice. A read that answers within 2 s
  (every normal start) takes the old path, so "no flash when ready from the start" holds. In the slow path only, a
  database that turns out ready shows the notice briefly over the flagged rows until their re-match lands.
- **n1, the picker box moving about 50 px when the notice leaves an empty picker.** No change; it stays a follow-up
  for Kavin (Open issues above).
- **n2.** RowSearch's and ItemPicker's `DEBOUNCE_MS` now say they are copied in `e2e/catalog-notice.spec.ts:37`
  (change both). The comlink bullet in Open issues is corrected: a message-shape change fails the spec loudly.

### Files changed (round 2)

| File | Change |
|---|---|
| `apps/web/src/features/nutrition/add/MultiAddPanel.tsx` | `closeSearchOf` in the row's edit and Remove handlers; derived `searchOpen` for the notice |
| `apps/web/src/features/nutrition/add/MultiAddPanel.catalogNotice.test.tsx` | 3 tests: remove the row, edit it to rejected text, edit it to a valid food |
| `apps/web/src/features/nutrition/add/RowSearch.tsx` | `.catch` on the search; `DEBOUNCE_MS` cross-reference |
| `apps/web/src/features/nutrition/add/RowSearch.test.tsx` | rejected search reports `false` and shows the unavailable text |
| `apps/web/src/features/nutrition/library/ItemPicker.tsx` | `.catch` on the search; `DEBOUNCE_MS` cross-reference |
| `apps/web/src/features/nutrition/library/ItemPicker.test.tsx` | rejected search drops the notice and shows the warning |
| `apps/web/src/features/nutrition/ask-ai/AskAiReview.tsx` | `CATALOG_STATUS_WAIT_MS` fallback; unknown status matches as loading |
| `apps/web/src/features/nutrition/ask-ai/AskAiReview.catalogNotice.test.tsx` | status read that never answers |
| `e2e/catalog-notice.spec.ts` | remove-row case |
| `docs/notes/CATALOG-NOTICE.md` | this section; comlink bullet corrected |

### Commands and results (round 2)

Run in `ui-refresh-b`, same rules as round 1 (Vitest `--maxWorkers=2`; Playwright `--workers=1 --retries=0` under
`nice -n 10 dbus-run-session --` and `timeout`, one production build; no heavy.sh). A full CI from another worker was
running, so browser runs waited until the 1-minute load was under 30.

| Command | Load at start | Result |
|---|---|---|
| `npx vitest run` on the 4 touched test files | 25.14 | 28/28 pass |
| `npx vitest run` on 21 nearby files (round 1's list: catalogBanner, RowSearch, ItemPicker, AddFoodPage, AddFoodPage.library, MultiAddPanel.createFood, ScrollAnchor, ItemsSection, useCatalogSearchGate, all of `add/` and `ask-ai/`) | 54.47 | 273/273 pass |
| `npm run typecheck` | 37.82 | pass |
| `npx tsc -p e2e/tsconfig.json --noEmit` | — | pass |
| `LINT_BASE=92bbf9c8 npm run lint:changed` | 37.82 | clean (13 files) |
| `npx prettier --check` on the changed files | — | clean |
| `npm run build` | 42.79 | OK |
| `npm run check:bundle` | — | PASS, 15.78 KB headroom (unchanged) |
| `npm run perf:chunks` | — | OK: MultiAddPanel 9.79 KB gz (+0.05), AddFoodPage 8.35 KB gz, AskAiPage 10.98 KB gz (+0.05) |

#### Specs (tip build, `--workers=1 --retries=0`)

| Spec | Project | Start (UTC) | Load | Result |
|---|---|---|---|---|
| `catalog-notice.spec.ts` | desktop-chromium | 12:20:28 | 24.76 | 4 passed |
| `catalog-notice.spec.ts` | iphone-webkit | 12:20:36 | 23.09 | 4 passed |
| `catalog-notice.spec.ts` | desktop-webkit | 12:20:47 | 20.58 | 4 passed |
| `nutrition-add.spec.ts` | desktop-chromium | 12:18:29 | 25.32 | 6 passed |
| `nutrition-ask-ai.spec.ts` | desktop-chromium | 12:18:45 | 25.08 | 17 passed |

A first catalog-notice run (12:17-12:18, load 24.6-27.4) failed the new case on the tip at its last line only: it
counted every search box on the page, and Add Food's own search box is one. The check now names the row's box
(`Search for line …`); the notice checks before it had passed. The runs above are with the corrected spec.

### Fail before, pass after (round 2)

**Vitest.** The 4 round-2 test files copied into a worktree at e8d62b96 (the test importing `CATALOG_STATUS_WAIT_MS`
given a local 2000 instead): **6 fail, 22 pass**; all 6 are the new tests. On the tip: 28/28 pass.

| New test | Fails on e8d62b96 with |
|---|---|
| remove the row with the open box, then ready | the notice is still there (1 instead of 0) |
| edit that row to rejected text, then ready | the notice is still there (1 instead of 0) |
| edit that row to a valid food | the "Search for line 1" box is back without a tap |
| RowSearch: rejected search | no "Search isn't available" text (unhandled rejection) |
| ItemPicker: rejected search | no picker warning (unhandled rejection) |
| Ask AI: status read never answers | matching never starts ("Add all (0)" instead of "Add all (1)") |

**E2E.** The new remove-row case (`-g "removing the row"`), run against an e8d62b96 build with the round-2 spec:

| Build | Project | Start (UTC) | Load | Result |
|---|---|---|---|---|
| e8d62b96 | desktop-chromium | 12:21:05 | 21.12 | 1 failed: the notice stays after ready (`expect(notice).toBeHidden()`) |
| e8d62b96 | iphone-webkit | 12:21:20 | 18.68 | 1 failed: the same line |
| tip | desktop-chromium | 12:20:28 | 24.76 | passed |
| tip | iphone-webkit | 12:20:36 | 23.09 | passed |

The case holds the database file, reviews "80 g oats" and "1 banana", opens "Search again" on line 1 and waits for
its "No match" from loading, removes line 1, then releases the database: the notice must go once the banana row is
matched and still be gone a second later, with no row search box open.

### Merge fit (round 2)

`git merge-tree --write-tree` of the round-2 code tip (8f6aa069; the later commits change only the spec's last line
and this note) after `git fetch`: no conflicts with `refs/coord/batch18` (587fd104), `refs/coord/batch19`
(225e1b91), `origin/Kav1n/clock-parse` (bfe62f82), `origin/Kav1n/pal-note` (f2f850a0), `origin/Kav1n/wipe-xtab`
(612e39ac), `origin/Kav1n/perf-k96c` (46e80652) or `origin/Kav1n/test-fd9-type` (5239d2be).
