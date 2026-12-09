# Q3F-3d Review — Train Hub, History & Exercise Library Fixes

- **Branch reviewed:** `Kav1n/q3f-3d-hub` (review branch `Kav1n/q3f-3d-review`)
- **Base commit:** `e338b67552da9c5afdbf7e0c22d371d478a41486` (excluding Q3F-3b merge `b3b642b` / `aa4677774dcb76b599153a1d74b30df06dc73031`)
- **Reviewed tip:** `03a4deeb2ec25edcf6000aabc5557a96c9601f70`
- **Author's note:** `docs/notes/Q3F-3d.md`
- **Date:** 2026-12-09
- **Verdict:** **FAIL**
- **Counts:** `0 blocking, 1 major, 4 minor, 3 nit`

## Summary

The core engineering in Q3F-3d is strong: the K68 `workoutSummaries` derived cache matches the finish sheet's set/volume/PR rules (including equal-timestamp ties and late catalog loading), eliminates live `listAll('sets')` scans from History and the hub's Recent list, all 6 break-and-revert guards fail on base and pass on tip, `MuscleMapCanvas` never loads on phones, and all static, unit, and non-TR-6 E2E checks pass. However, the review found **1 major** defect (hub quick tiles reintroduce the Q3-3-26 2-line wrap at `1920 px` and `640 px` because `min-[112rem]:grid-cols-4` ignores `--shell-max-w: 1440px`) and **4 minor** usability/accessibility/navigation issues (custom exercise editor sticky CTA obscured mid-scroll and 10 px clipped at bottom when a workout is active; History filter live announcement, `Clear filters` focus drop, and `Back to History` filter loss; hub active-workout highlight card dead-end and keyboard tab order against Kavin's navigation feedback; stale PR count after in-place workout deletion in History).

## Scope check

`git log --no-merges --name-only --format= e338b67..03a4dee ^aa46777 | sort -u` lists **exactly the 25 expected files** (`copy.ts`, `exercises/*`, `history/*`, `hub/TrainHubPage.tsx`, `logger/AddExerciseSheet.{tsx,test.tsx}`, `programs/ProgramDetailPage.tsx`, `programs/TrainHubProgramSections.tsx`, `routes.tsx`, `hub-history-q3f3d.test.tsx`, `training-core.test.ts`, `training-ui.test.tsx`, `MovementGlyph.integration.test.tsx`, `e2e/journeys/account-sync.spec.ts`, `e2e/journeys/data-portability.spec.ts`, and `docs/notes/Q3F-3d.md`). Merge `b3b642b` brought in only `aa46777`'s 8 Q3F-3b files with zero extra diffs. Zero changes to `ui/*`, router config, console guard, coordinator-owned docs, `package.json`, `playwright.config.ts`, `docs/qa`, `docs/design`, and zero temporary/perf-probe/log files committed.

## Findings

### Major

1. **`M-1` — Hub quick tiles wrap `"142 available"` and `"48 workouts"` onto two lines at 1920 px (and 640 px)**
   - **Location:** `apps/web/src/features/training/hub/TrainHubPage.tsx:121` (interacting with `apps/web/src/ui/tokens.css:87` and `apps/web/src/app/Shell.tsx:548`)
   - **Severity:** Major
   - **Why it matters:** `Shell.tsx:548` caps the app layout at `max-w-[var(--shell-max-w)]` (`1440px`). Adding `min-[112rem]:grid-cols-4` (`1792px`) switches the tiles back to 4 columns even though the hub's left column never grows wider than `564px`, squeezing every tile down to **`140 px`** wide at `1920 px` and reintroducing the exact Q3-3-26 2-line wrap on standard 1080p desktop monitors. At `640 px` (`sm:grid-cols-4`), tiles are `151 px` wide and wrap the same two tiles onto 2 lines. Measured in Chromium:
     - `640 px`: `4 cols`, `151 px` wide → `Exercises` (`2 lines`), `History` (`2 lines`)
     - `768 / 1024 / 1280 / 1440 px`: `183 / 177 / 241 / 281 px` wide → all 4 tiles `1 line`
     - `1920 px`: `4 cols`, `140 px` wide → `Exercises` (`2 lines`), `History` (`2 lines`)
   - **Suggested fix:** Change `TrainHubPage.tsx:121` from `sm:grid-cols-4 lg:grid-cols-2 min-[112rem]:grid-cols-4` to `md:grid-cols-4 lg:grid-cols-2`. That drops the broken `1792px` jump and uses 4 columns only across `768–1023 px` (where tiles are `183+ px` wide), keeping every tile on a single line from `320 px` through `1920 px+`.

### Minor

2. **`m-1` — Custom exercise editor sticky action bar sits behind the floating workout bar at 390 px**
   - **Location:** `apps/web/src/features/training/exercises/CustomExerciseEditor.tsx:539-561`
   - **Severity:** Minor
   - **Why it matters:** The sticky footer uses `bottom-[calc(var(--tabbar-h)+var(--safe-bottom))]` at `z-[var(--z-sticky)]` (`10`), directly under the floating workout bar (`Shell.tsx:577`, `z-[var(--z-floating)]` = `30`). Measured on `iphone-webkit` at `390×844` with an active workout (`.shots/Q3F-3d-review/train-exercises-new__active-text200-light__390.png` and `train-exercises-new__active-text200-bottom-light__390.png`):
     - At 200% text mid-scroll: `Cancel` and `Create exercise` stack on two rows and the floating workout bar **completely covers `Create exercise`**.
     - At 100% text full scroll: `Create exercise` (`top: 684, bottom: 728`) is clipped by **10 px** under the workout bar (`top: 718, bottom: 780`), leaving 34 px clickable.
     - At 200% text full scroll: `Create exercise` (`top: 650, bottom: 700`) clears the bar (`top: 702`) by 2 px.
   - **Suggested fix:** Read `useActiveWorkout()` in `CustomExerciseEditor` (same pattern as `TrainHubPage.tsx:286`). While a workout is active on phones, add `pb-[calc(var(--workout-bar-h)+1rem)]` to the form and disable mobile stickiness (`lg:sticky`) so the footer does not fight the workout bar for viewport height and clears it cleanly at full scroll at both 100% and 200% text.

3. **`m-2` — History filters: unannounced match count, focus lost on `Clear filters`, generic `"Select an option"` for unmatched URL filters, and `Back to History` drops filters**
   - **Location:** `apps/web/src/features/training/history/HistoryPage.tsx:87-90,206-240,258-260,315-318` (and `WorkoutLoggerPage.tsx:1473`, outside Q3F-3d)
   - **Severity:** Minor
   - **Why it matters:**
     1. The match count (`HistoryPage.tsx:233-235`) has no `role="status"` / `aria-live="polite"`, so screen readers get no status announcement when filters narrow results.
     2. Clicking `Clear filters` (`:236` or `:258`) clears all filters and unmounts the button without moving focus, dropping keyboard/SR focus to `document.body`.
     3. Navigating to `/train/history?program=unknown` or `/train/history?month=2026-01` (valid format, no matching workouts) passes a `selectedKey` missing from `options`, so `Select` shows `"Select an option"` (`.shots/Q3F-3d-review/train-history__nomatch-light__390.png`).
     4. Opening a workout from a filtered History list and pressing the header's `Back to History` link navigates to bare `/train/history` and discards the active Program/Month/search filters (conflicts with Kavin's navigation feedback).
   - **Suggested fix:** Keep a persistent `role="status"` / `aria-live="polite"` region for the filtered match count; focus the `Search workouts` input inside `clearFilters()`; when a URL `program` or `month` is valid syntax but absent from options, append a fallback option label (formatted month or `"Unknown program"`) or clear unknown program IDs once programs load; and preserve History filters on back navigation (pass `returnTo` or track with Q3F-3a for `WorkoutLoggerPage.tsx:1473`).

4. **`m-3` — Q3-3-6 hub active-workout card drops `Resume` into a dead-end highlight card and pushes keyboard `Resume` behind the entire hub**
   - **Location:** `apps/web/src/features/training/hub/TrainHubPage.tsx:52-69`
   - **Severity:** Minor
   - **Why it matters:** On `/train` while a workout is active, `PrimaryActionSection` still renders a primary purple-bordered `variant="highlight"` card at top-left, but with no action button — only text saying `"Open it from the workout bar to pick up where you left off."` At `1440 px` (`.shots/Q3F-3d-review/train__workout-bar-bottom-light__1440.png`), the floating bar is diagonally opposite in the bottom-right corner while `"My Routines"` right under the card still shows a `"Resume"` button. By keyboard, a user on `/train` must Tab through every tile, routine, and recent workout in `<main>` (15–30+ Tab stops) before reaching `<aside aria-label="Active session controls">` (`Shell.tsx:575`). This works against Kavin's navigation feedback ("keep key actions where users look for them").
   - **Suggested fix:** Use the audit's other explicit option (`Q3-3-6` in `docs/qa/Q3-3.md:85`): restore the primary `Resume workout` button to `PrimaryActionSection` (reusing `ctx.onResume(active.id)`, still wired at `TrainHubPage.tsx:263,274`) and hide `ActiveWorkoutBar` on `/train` when no rest timer or completion banner is active (matching `ActiveWorkoutBar.tsx:133-140` on the logger route). Keep `pb-[calc(var(--workout-bar-h)+1rem)]` on `TrainHubPage.tsx:286` so a running rest timer still clears the last Recent row.

5. **`m-4` — Deleting a workout from History's desktop preview pane leaves remaining rows' PR counts stale until the next visit**
   - **Location:** `apps/web/src/features/training/history/HistoryPage.tsx:170-186` and `apps/web/src/features/training/history/workoutSummaries.ts:229-269`
   - **Severity:** Minor
   - **Why it matters:** `useWorkoutSummaries` uses `{ revalidateOnWrite: false }` (`workoutSummaries.ts:235`). Navigating to History after finishing or editing a workout remounts `HistoryPage` and recomputes cleanly, and a newly synced workout triggers the `missing` check (`:238-267`). However, deleting a workout directly inside History's desktop preview pane (`HistoryPage.tsx:175`) keeps `HistoryPage` mounted with `computedOnce.current === true`: if the deleted session previously held a PR, a later session that is now a PR keeps showing the old PR count (and Undo has the same lag) until the user leaves and returns.
   - **Suggested fix:** Trigger `getDerived(WORKOUT_SUMMARIES_KEY, WORKOUT_SUMMARIES_INPUTS, WORKOUT_SUMMARIES_CALC_VERSION, readWorkoutSummaries)` right after `deleteWorkoutAndSets(idToDelete)` and inside its Undo callback in `HistoryPage.tsx:175-185`.

### Nit

6. **`n-1` — Copy drift: History/Hub say `"sets"` while Finish summary sheet and Share card still say `"Working sets"`**
   - **Location:** `apps/web/src/features/training/history/WorkoutRowStats.tsx:35` vs `apps/web/src/features/training/logger/FinishSummarySheet.tsx:383` and `apps/web/src/features/training/share/copy.ts:11,14`
   - **Severity:** Nit
   - **Why it matters:** A user finishing a workout sees `Working sets` on the finish sheet and share card, then immediately sees `sets` for the exact same number in History and Recent workouts.
   - **Suggested fix:** Log a copy-alignment follow-up across FinishSummarySheet/ShareCard (or align on one label per `train.md`).

7. **`n-2` — `e2e/journeys/account-sync.spec.ts` clicks `.getByRole('button').first()` inside the workout bar region**
   - **Location:** `e2e/journeys/account-sync.spec.ts:230-234`
   - **Severity:** Nit
   - **Why it matters:** Relying on `.first()` is brittle: if a `"Rest complete"` banner is rendered in `ActiveWorkoutBar.tsx:181-200`, the first button in the region is `"Dismiss"`, not Resume.
   - **Suggested fix:** Select by accessible name (`.getByRole('button', { name: 'Resume' })`, or the hub's `Resume workout` button if `m-3` is adopted).

8. **`n-3` — Repeated invalid submit in `CustomExerciseEditor` does not re-scroll the error banner into view**
   - **Location:** `apps/web/src/features/training/exercises/CustomExerciseEditor.tsx:262-267`
   - **Severity:** Nit
   - **Why it matters:** `useEffect([errorMessage])` does not re-run when the user submits twice with the same invalid state after scrolling down, so the second tap appears unresponsive on mobile.
   - **Suggested fix:** Track a monotonic validation-error counter (or scroll directly on failed submit) so every invalid submit brings the error banner into view.

## Soundness answers (`3a`–`3k`)

- **3a (`history/workoutSummaries.ts`):**
  - **Parity with finish sheet:** Verified. `workingSets` (`workoutSummaries.ts:166`) counts live completed non-warmup sets matching `workoutStats` (`packages/core/src/training/stats.ts:81-86`); `volumeKg` (`:167-170`) calls `computeSessionTotals` (identical CH-1 helper used in `FinishSummarySheet.tsx:172`); `prCount` (`isPr` at `:93-107`) checks `loadAtReps`, `maxE1rmKg`, and `maxSetVolumeKg` with identical strict `>` logic to `workoutPrs` (`packages/core/src/training/stats.ts:53-71`).
  - **One-pass equivalence & tie rule:** Verified. Every stat in `exerciseStats` is a running maximum; workouts sharing `startedAt` are grouped (`:131-186`), each compared against `running` plus every *other* member of the group (`if (other === item) continue`), and merged into `running` only after the whole group is scored — exact match for `FinishSummarySheet.tsx:152` (`w.startedAt <= workout.startedAt && w.id !== workout.id`).
  - **Edits, deletes, sync, mass unit, late catalog:**
    - *Finish or edit workout then visit History/Hub:* Navigating from `/train/workout/$id` mounts `HistoryPage`/`TrainHubPage` fresh (`computedOnce.current = false` in `apps/web/src/db/derived.ts:149`), so `useDerived` recomputes once at idle (brief stale-while-revalidate flash, then exact updated numbers). Acceptable for cross-route edits; however, deleting a workout directly in History's desktop preview pane stays mounted and leaves later PR counts stale (`m-4` above).
    - *Synced workout from another device:* New workout ID is absent from `value`, so `missing` (`workoutSummaries.ts:238-239,256-267`) triggers `getDerived` immediately.
    - *Mass unit change:* Only raw `volumeKg: number | null` is stored (`:59`); `WorkoutRowStats.tsx:14-17,37` converts at render time, so kg↔lb updates instantly.
    - *Late catalog load (`ae22561`):* `useCatalogStatus().release` change triggers `getDerived` (`:241-255`), and `db/catalog.ts:235-238` updates `meta.catalog` and bumps `catalogExercises` in one transaction. Observed live: `Upper B` updated from `4,410 kg` (pre-catalog) to `6,385 kg` (post-catalog). (Note: pre-existing `db/derived.ts:91` uses unconditional `db.derived.put`, so an out-of-order slower pre-catalog compute could theoretically overwrite a faster post-catalog compute, though that lives in `db/derived.ts` outside Q3F-3d.)
    - *Lifecycle clearing:* `deleteDatabase()` (`db/account.ts:139-147`, called on sign-out remove-data / delete-all in `sync/account.ts:319`) deletes the whole DB including `derived`. `wipeSyncedStores()` (`db/account.ts:102-118`, called on account switch Replace in `sync/account.ts:285`) explicitly clears `'derived'` and bumps `SYNCED_TABLES`. JSON/CSV data import (`db/transfer.ts:414`, `workoutCsvImport.ts:818`) writes via `putMany`/`putMergedMany`, bumping `meta.tableVersions` just like every other derived key (`nutritionDaily`, `exerciseStats`, `readinessTrend`), so the next visit recomputes.
- **3b (History filters — `HistoryPage.tsx`, `routes.tsx`):**
  - *Time zone (23:30 on last day of month):* Safe. `w.day` is a local calendar `Day` (`lib/dates.ts:70-80`, never UTC); `HistoryPage.tsx:111` slices `w.day.slice(0, 7)` and `:46-49` formats via `dateFromDay(w.day)` (local noon `12:00:00`, `lib/dates.ts:86-93`), so 23:30 local time stays in the right month.
  - *"No program":* `HistoryPage.tsx:93-106` shows `No program` (`HISTORY_NO_PROGRAM = 'none'`) when both program workouts (`named.length > 0`) and unassociated workouts (`used.has(null)`) exist, and hides the Program select when no completed workouts belong to any program.
  - *Bad month / unknown program in URL:* `parseHistorySearch` (`routes.tsx:129-137`) drops invalid `month` formats (`MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/`), and caps `program` at 200 chars. Valid-format months with no workouts (`?month=2026-01`) or unknown `program` IDs render `0` matches (`"No matching workouts"` + working `Clear filters`), but `<Select>` falls back to `"Select an option"` (`m-2`).
  - *Match count, Clear filters focus, empty result, Back from workout:* Empty result renders cleanly with `"No matching workouts"` and `"Clear filters"`. Match count lacks `role="status"`/`aria-live`, `Clear filters` drops focus to `document.body` when unmounted, and `Back to History` (`WorkoutLoggerPage.tsx:1473`) drops all filters (`m-2`).
- **3c (Q3-3-6 hub active-workout card & bar — recommendation: CHANGE):**
  - *Visibility & reachability:* `ActiveWorkoutBar` (`ActiveWorkoutBar.tsx:133-140`) is always mounted on `/train` at 390 and 1440 inside `<aside aria-label="Active session controls">` (`Shell.tsx:575-587`), with `role="region" aria-label="Active workout and rest timer"`. However, on `/train` it sits at the very end of the `<main>` Tab order (15–30+ stops after the highlighted card) and diagonally opposite in the bottom-right corner at 1440 px, while the top-left highlighted card has no action button and vaguely points to `"the workout bar"`.
  - *Recommendation:* **Change (`m-3`)** — restore `Resume workout` to the hub's highlight card and hide `ActiveWorkoutBar` on `/train` while no rest timer or completion banner is active (the audit's first option in `Q3-3-6`, matching the logger route). This puts the primary CTA where users look and where keyboard focus lands first (Kavin's feedback), removes the duplicate Resume, and avoids bottom-row overlap without needing explanatory prose.
  - *Bottom padding & safe area:* `--workout-bar-h: 56px` is always defined at `:root` (`tokens.css:97`). `<main>` (`Shell.tsx:565`) already includes `pb-[calc(var(--tabbar-h)+var(--safe-bottom)+32px)] lg:pb-8`, so adding `pb-[calc(var(--workout-bar-h)+1rem)]` on `TrainHubPage.tsx:286` properly accounts for the iPhone home-indicator safe area and clears the last Recent row cleanly at both 390 and 1440 (verified in `.shots/Q3F-3d-review/train__workout-bar-bottom-light__390.png` and `__1440.png`).
- **3d (Q3-3-17 `CustomExerciseEditor.tsx`):**
  - *Muscle chip groups:* `MuscleChipPicker` (`:114-161`) renders `role="group"`, `aria-labelledby={labelId}` (`<h3>` with `"· N selected"`), `aria-describedby={descriptionId}`, and `ToggleButton` chips (`aria-pressed`). Clean and accessible.
  - *One-group-per-muscle:* `togglePrimary` / `toggleSecondary` (`:269-285`) strictly remove the toggled muscle from the opposite group.
  - *Validation & error banner:* `scrollIntoView` is guarded with `'scrollIntoView' in banner` (`:266`) and `scroll-mt-24` (`:509`); minor nit on repeated identical submit not re-scrolling (`n-3`).
  - *Sticky action bar with active workout & 200% text:* At 390 px, the floating workout bar (`z-floating: 30`) sits over the sticky bar (`z-sticky: 10`), completely covering `Create exercise` mid-scroll at 200% text and clipping its bottom 10 px at 100% text full scroll (`m-1`).
  - *`useWideLayout`:* `useSyncExternalStore` with `subscribeWide` (`:92-108`) properly calls `list.removeEventListener('change', onChange)` on cleanup.
  - *Phone chunk loading:* Verified via Playwright network capture on `iphone-webkit` at 390 px: `MUSCLE_MAP_REQUESTS_AT_390 = [".../assets/MuscleMap-CkXHJezM.js"]`. Only the tiny `MuscleMap` wrapper is statically imported; the heavy `MuscleMapCanvas` chunk (`37.43 KB` / `16.18 KB` gzip + CSS) is **never requested** at 390 px.
- **3e (Q3-3-27 `AddExerciseSheet.tsx`, `copy.ts`, `ExercisesPage.tsx`):**
  - *Order, headings, replace mode:* Search comes first (`AddExerciseSheet.tsx:130`), then `GymSwitcher` + `Fits <gym>` (`:137-142`), then replace-mode `"Suggested for <gym>"` (`:148-206`), then grouped `<h3>` sections (`Recent` + `A–Z` with no query, `Best matches` with query, each `<section>` and `<ul>` wired with `aria-labelledby`, `:226-279`). In replace mode `recentIds` is `[]`, so results show `A–Z` under the swap suggestions.
  - *Equipment labels:* Verified every caller in `apps/web/src/`: `EQUIPMENT_LABELS` (singular) is used in `ExercisesPage.tsx:48,266`, `ExerciseDetailView.tsx:226`, `ExerciseSlotCard.tsx:907`, `CustomExerciseEditor.tsx:62,198`, and `AddExerciseSheet.tsx:190,261` — all read naturally. `GYM_EQUIPMENT_LABELS` (plural) is used exclusively for gym inventories (`EquipmentSettingsSection.tsx:48`, `GymEquipmentChecklist.tsx:105`).
- **3f (Q3-3-18 & not-found `h1`):**
  - Verified exactly one `<h1>` on `/train/exercises/$id` (`ExerciseDetailPage.tsx:38` `PageHeader`; `ExerciseDetailView.tsx:148-165` no longer renders a duplicate heading, so the exercise name is announced once), `/train/programs/$id` loaded/new (`ProgramDetailPage.tsx:872`; all cards use `headingLevel={2}`), and `/train/programs/<unknown>` (`ProgramDetailPage.tsx:446` `PageHeader` `"Program"` + `EmptyState` `<h2>` `"Program not found"`).
- **3g (Q3-3-26 hub tiles & routine names):**
  - Routine names (`TrainHubProgramSections.tsx:422`) now match Recent workout names (`--text-base` semibold, `leading-6`).
  - Hub tiles (`TrainHubPage.tsx:121`): zero horizontal page overflow at all 6 widths, and single-line at `768 / 1024 / 1280 / 1440 px`, **but wrap onto 2 lines at `640 px` (`151 px` tiles) and `1920 px` (`140 px` tiles)** (`M-1` above).
- **3h (Copy `"working sets"` → `"sets"`):**
  - `WorkoutRowStats.tsx:35` now says `"sets"`, while `FinishSummarySheet.tsx:383`, `share/copy.ts:11,14`, `logger/copy.ts:41` (`setsSpoken`), and `progress/today/weekTrainingBars.ts:16` still say `"Working sets"` for the same count (`n-1`).
- **3i (Test edits):**
  - `e2e/journeys/account-sync.spec.ts:230-234`: uses `.getByRole('button').first()` inside the workout bar region — brittle if a `"Rest complete"` banner's `Dismiss` button is present (`n-2`).
  - `e2e/journeys/data-portability.spec.ts:283,299`, `training-core.test.ts:1103,1112-1119`, `training-ui.test.tsx:660-664`, `MovementGlyph.integration.test.tsx:144-146`: zero weakened or removed assertions (`training-core.test.ts` and `MovementGlyph.integration.test.tsx` were strengthened).
- **3j (K68):**
  - Grepped `'sets'` and `listAll('sets')` across `apps/web/src/features/training/`: zero `listAll('sets')` or full-table `sets` scans remain in `HistoryPage.tsx` or `TrainHubPage.tsx` (`RecentWorkoutsSection`). `HistoryPage.tsx:162` reads the selected preview workout's sets via `listByIndex('sets', 'workoutId', { equals: selectedWorkoutId })`. Remaining `listAll('sets')` calls in training are inside `workoutSummaries.ts:194` (cached derived compute), `stats.ts:218` (cached `exerciseStats`), `FinishSummarySheet.tsx:107`, `ShareSummaryButton.tsx:37`, and `programs/actions.ts:171` (outside Q3F-3d).
- **3k (Cross-area impact):**
  - Checked Today, Progress, Logger, Sync, and Share card: `routes.tsx` stays Zod-free (`check:bundle` `185.77 KB` gzip), `EQUIPMENT_LABELS` singular strings fit `ExerciseSlotCard` subtitles cleanly, `workoutSummaries` uses its own derived key (`'workoutSummaries'`) and touches no synced tables or sync protocol, and `TrainHubPage` keeps `ctx.onResume` on `TrainHubSectionContext` so no caller breaks.

## Break-and-revert tallies

Each source file was checked out at `e338b67` (or `d31633f` for item 6) while keeping tests at `03a4dee`, run under `nice -n 10 npx vitest run --maxWorkers=2` from `apps/web`, then restored via `git checkout HEAD` and re-run. Tree verified clean at `03a4deeb2ec25edcf6000aabc5557a96c9601f70` (`git diff` empty).

| # | Item | Reverted file(s) | Test file | Broken result (loadavg) | Restored result (loadavg) |
|---|---|---|---|---|---|
| 1 | Q3-3-14 History | `history/HistoryPage.tsx` (`e338b67`) | `hub-history-q3f3d.test.tsx` | **2 failed / 3 passed (5)** (`39.98`) | **5/5 passed** (`41.80`) |
| 2 | Q3-3-6 & hub Recent | `hub/TrainHubPage.tsx` (`e338b67`) | `hub-history-q3f3d.test.tsx` | **2 failed / 3 passed (5)** (`40.24`) | **5/5 passed** (`40.25`) |
| 3 | Q3-3-17 | `exercises/CustomExerciseEditor.tsx` (`e338b67`) | `exercises/CustomExerciseEditor.test.tsx` | **5 failed / 5** (`39.50`) | **5/5 passed** (`42.53`) |
| 4 | Q3-3-27 | `logger/AddExerciseSheet.tsx`, `copy.ts` (`e338b67`) | `logger/AddExerciseSheet.test.tsx` | **3 failed / 3** (`41.99`) | **3/3 passed** (`47.47`) |
| 5 | Not-found `h1` | `programs/ProgramDetailPage.tsx` (`e338b67`) | `hub-history-q3f3d.test.tsx` | **1 failed / 4 passed (5)** (`47.61`) | **5/5 passed** (`47.28`) |
| 6 | Catalog recompute | `history/workoutSummaries.ts` (`d31633f`) | `history/useWorkoutSummaries.test.tsx` | **1 failed / 1** (`100` vs `900`, `50.19`) | **1/1 passed** (`49.19`) |

## Pictures checked

- **Author before/after dark pairs** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ci-batch-b/.shots/Q3F-3d/{before,after}/`):
  - Checked `train__workout-bar-dark__390.png`, `train__workout-bar-bottom-dark__390.png`, `train__workout-bar-dark__1440.png`, `train__loaded-dark__1440.png`, `train-history__loaded-dark__390.first.png`, `train-history__loaded-dark__1440.first.png`, `train-exercises-new__empty-dark__390.png`, `train-exercises-new__empty-dark__1440.first.png`, `train-exercises-id__loaded-dark__390.first.png`, `train-exercises__loaded-dark__390.first.png`, `train-workout-active__sheet-add-exercise-dark__390.png`, and `train-programs-id__empty-dark__390.png` against their `before/` counterparts. Confirmed the History rows/filters, hub bar clearance, single title on exercise detail and custom editor, singular pills on meta lines, `Recent` heading in add-exercise sheet, and program not-found `h1` all improved as described, while also noticing the top-left dead-end highlight card on `train__workout-bar-dark__1440.png`.
- **Own Q3-0 harness light-theme & missing-state captures** (`.shots/Q3F-3d-review/`, all viewport-only `screenOnly: true`):
  - `train-history__filtered-light__390.png` & `__1440.png` — clean light contrast, `3 workouts` + `Clear filters`, `5 PRs` legible in dark green, split-pane preview crisp.
  - `train-history__nomatch-light__390.png` & `__1440.png` — clean empty state with `Clear filters`, exposes `"Select an option"` placeholder on unmatched `?month=2026-01` (`m-2`).
  - `train__workout-bar-bottom-light__390.png` & `__1440.png` — last Recent row clears the floating bar cleanly; confirms desktop top-left dead-end card (`m-3`).
  - `train-exercises-new__active-text200-light__390.png` & `train-exercises-new__active-text200-bottom-light__390.png` — confirms floating workout bar covers `Create exercise` mid-scroll at 200% text and clips bottom 10 px at 100% text full scroll (`m-1`).
  - `train-workout-active__sheet-add-exercise-light__390.png` — search first, `Fits Gym` below, `RECENT` heading, singular `BARBELL`/`DUMBBELL`/`MACHINE`/`BODYWEIGHT` pills on meta line, clean contrast in light theme.
  - `train__loaded-light__1024.png` & `__1440.png` — 2×2 tiles fit on 1 line cleanly in light theme (while DOM measurements at `640` and `1920` exposed `M-1`).

## Commands run

| Command | Loadavg (before) | Result | Notes |
|---|---|---|---|
| `df -h /` | — | **18G avail** | 61G total, 44G used (72%) |
| `nice -n 10 npm run build` | `48.02 48.94 50.51` | **PASS** | 4,300 modules, `dist/sw.js` (`9.33s` + `277ms`) |
| `npx prettier --check <25 own files>` | `51.36 47.54 48.84` | **PASS** | All 25 own files formatted |
| `nice -n 10 npm run typecheck` | `51.36 47.54 48.84` | **PASS** | 0 errors across all workspaces + root + `e2e` |
| `LINT_BASE=e338b67552da9c5afdbf7e0c22d371d478a41486 nice -n 10 npm run lint:changed` | `51.36 47.54 48.84` | **PASS** | 31 changed files, 0 errors/warnings |
| `npm run check:bundle` | `51.36 47.54 48.84` | **PASS** | `185.77 KB` gzip / `200.00 KB` (`14.23 KB` headroom) |
| `(cd apps/web && timeout 480 nice -n 10 npx vitest run --maxWorkers=2 src/features/training)` | `47.26 47.77 48.73` | **35/38 files PASS (336/338 tests)** | `b6b2-integration.test.tsx:68` & `share.test.ts:290` fail from `apps/web` cwd due to pre-existing repo-root-relative `readFileSync` paths; `ActiveWorkoutBar.test.tsx:172` (untouched) hit a high-load timer flake |
| `timeout 180 nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/features/training/progression/b6b2-integration.test.tsx` (repo root) | `69.84 61.57 54.36` | **PASS (15/15)** | `41.91s` |
| `timeout 120 nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/features/training/share/share.test.ts apps/web/src/features/training/components/ActiveWorkoutBar.test.tsx` (repo root) | `58.50 59.84 55.00` | **PASS (12/12)** | `share.test.ts` 7/7 + `ActiveWorkoutBar.test.tsx` 5/5 (`13.14s`) — all 38/38 training test files green |
| `e2e/training-library-gyms.spec.ts --project=desktop-chromium` | `59.06 60.57 54.54` | **PASS (6/6)** | `1.6m` (search p95 `34.8 ms`) |
| `e2e/training-programs.spec.ts --project=desktop-chromium` | `59.96 60.02 55.21` | **PASS (7/7)** | `1.2m` |
| `e2e/training-routines.spec.ts --project=desktop-chromium` | `60.04 60.59 55.97` | **PASS (6/6)** | `55.5s` |
| `e2e/training-repeat-times.spec.ts --project=desktop-chromium` | `54.01 58.56 55.57` | **PASS (4/4)** | `39.7s` |
| `e2e/training-logger.spec.ts --project=desktop-chromium` | `48.66 55.91 54.86` | **PASS (5/5)** | `37.5s` (1-tap persist `40.6 ms`) |
| `e2e/journeys/account-sync.spec.ts --project=desktop-chromium` | `50.08 55.29 54.70` | **PASS (1/1)** | `37.1s` |
| `e2e/journeys/data-portability.spec.ts --project=desktop-chromium` | `43.06 52.73 53.87` | **PASS (1/1)** | `52.6s` |
| `e2e/journeys/training-session.spec.ts --project=desktop-chromium` | `50.46 52.77 53.79` | **PASS (2/2)** | `1.1m` |
| `e2e/ui-refresh-training.spec.ts --project=desktop-chromium` (run 1, `timeout 360`) | `63.29 56.56 55.05` | **TIMEOUT (exit 124)** | Tests 1–18 & 20–26 passed; test 19 (`TR-6`) failed at Program detail; timed out during test 27 at 6m1s under load 63–74 |
| `e2e/ui-refresh-training.spec.ts --project=desktop-chromium` (run 2, `timeout 600`) | `72.90 67.01 60.14` | **26 passed, 1 failed (`TR-6`)** | `5.5m`; only failure is known Q3F-3b `TR-6` Program detail at 320 px, 200% text (`page: 137, boxes: 137`) |
| `e2e/training-library-gyms.spec.ts --project=iphone-webkit` | `64.67 66.76 62.19` | **PASS (5 passed, 1 skipped)** | `1.7m` (Chromium-only perf test skipped) |
| `e2e/journeys/training-session.spec.ts --project=iphone-webkit` | `50.35 60.77 60.54` | **PASS (2/2)** | `2.7m` |
| Step 7 visual captures + geometry (`iphone-webkit`) | `58.69 61.38 60.90` | **PASS (3 passed, 1 skipped)** | `1.7m`; 6 PNGs saved to `.shots/Q3F-3d-review/` |
| Step 7 visual captures + geometry (`desktop-chromium`) | `53.39 58.53 59.91` | **PASS (3 passed, 1 skipped)** | `41.1s`; 5 PNGs saved to `.shots/Q3F-3d-review/` |
