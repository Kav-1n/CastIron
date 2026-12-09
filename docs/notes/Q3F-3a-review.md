# Q3F-3a review — logger and finish-sheet fixes from the Q3-3 audit

- **Verdict:** `FAIL`
- **Counts:** **1 blocking, 0 major, 2 minor, 3 nit**
- **Reviewed branch / commit:** `Kav1n/q3f-3a-logger` at `7b31e64017d4c507204f1328061682a0aec788f7` (base `c34b9f5481b62861f427f0e7f6bed6531ef1ec15`; K68 `db08b1c` merged in `24010f3` with F1 applied in `fe71215`)
- **Review branch:** `Kav1n/q3f-3a-review`
- **Author / Reviewer:** Claude Opus (author) / Gemini (reviewer)
- **Date:** 2026-12-09

## Summary

The logger and finish-sheet fixes for Q3-3-2, Q3-3-3, Q3-3-4, Q3-3-5, Q3-3-10, Q3-3-15 (K40), K41, Q3-3-21, Q3-3-23, Q3-3-24, and the K68 merge + F1 (`revalidateOnWrite={!isActive}`) are well-structured, clean in scope, visually verified against the frozen Q3-3 capture, and proven by break-and-revert. However, **`e2e/charts.spec.ts:217` fails deterministically (2/2 on `desktop-chromium`, both 390×844 and 1440×900)** with a Playwright strict-mode violation caused by `FinishSummarySheet.tsx:524` wrapping the PR badge value (`600 kg`) in its own `<span className="whitespace-nowrap">` element — the same change that required updating `SessionComparison.test.tsx:199` in commit `8688998`, after which `e2e/charts.spec.ts` was not re-run. Fixing that one locator (and re-running `e2e/charts.spec.ts`) clears the only blocker.

## Scope check

`git diff --stat c34b9f5...7b31e64` shows exactly **36 files changed** (+1,740 / −204 lines):

- **K68 merge (8 source/test/doc files outside `WorkoutLoggerPage.tsx`):** `apps/web/src/db/derived.ts`, `apps/web/src/db/derived.test.tsx`, `apps/web/src/db/index.ts`, `apps/web/src/features/training/components/ExerciseHistoryPanel.tsx`, `apps/web/src/features/training/progression/deload.ts`, `apps/web/src/features/training/progression/deload-reads.test.tsx`, `apps/web/src/features/training/stats.ts`, `docs/notes/K68.md`. Verified byte-identical to `db08b1c` (`git diff db08b1c...7b31e64 -- <those 8 files>` is empty).
- **Training logger, styles & unit tests (14 files):** `ExerciseSlotCard.tsx`, `FinishSummarySheet.tsx`, `SessionComparison.test.tsx`, `SetRow.tsx`, `WorkoutKpiStrip.tsx`, `WorkoutLoggerPage.tsx`, `WorkoutNameField.tsx`, `WorkoutNumberPad.tsx`, `copy.ts`, `setRow.css`, `workoutNameField.css` (new), `training-fixround.test.tsx`, `training-logger.test.tsx`, `docs/notes/Q3F-3a.md`.
- **E2E & visual specs (14 files):** `e2e/support/finish.ts` (new), `e2e/visual/train-states.visual.ts`, and 12 E2E specs (`charts.spec.ts`, `journeys/privacy-no-third-party.spec.ts`, `journeys/programs-progression.spec.ts`, `journeys/progress-body.spec.ts`, `journeys/training-session.spec.ts`, `muscle-map.spec.ts`, `theme.spec.ts`, `training-deload.spec.ts`, `training-logger.spec.ts`, `training-programs.spec.ts`, `training-share.spec.ts`, `ui-refresh-training.spec.ts`).

Confirmed: **zero changes** to config files (`playwright.config.ts`, `vite.config.ts`, `tsconfig*`, ESLint), the console guard (`e2e/support/test.ts`), coordinator-owned docs (`STATUS`, `TASKS`, `CHECKPOINTS`, `MODEL_ROUTING`, `KNOWN_ISSUES`), `package.json`/lockfiles, `apps/web/src/ui/`, or `docs/qa/`.

## Findings

### F1 — `blocking` — `e2e/charts.spec.ts:217` (triggered by `apps/web/src/features/training/logger/FinishSummarySheet.tsx:524`)

- **Issue:** Both `[TR-15] finish summary hides session comparison when there is no earlier matching session` tests (`390x844` and `1440x900`) fail deterministically in Playwright with a strict-mode violation on `await expect(sheet.getByText('600 kg', { exact: true })).toBeVisible()`. Because `FinishSummarySheet.tsx:524` now renders `{badge.label} <span className="whitespace-nowrap">{badge.value}</span>`, `sheet.getByText('600 kg', { exact: true })` matches **two** elements:
  1. `<dd ...>600 kg</dd>` (the core metrics Volume cell, `FinishSummarySheet.tsx:396-400`), and
  2. `<span class="whitespace-nowrap">600 kg</span>` (the `Set vol 600 kg` PR badge, `FinishSummarySheet.tsx:524`).
- **Why it matters:** This breaks CI deterministically on `e2e/charts.spec.ts` across all three Playwright projects (2 failures per project = 6 failures total). The author hit the exact same break in Vitest (`SessionComparison.test.tsx:199`) and fixed it in commit `8688998`, after the earlier 13-spec E2E sweep ran, and did not re-run `e2e/charts.spec.ts` afterward.
- **Suggested fix:** Scope the assertion at `e2e/charts.spec.ts:217` to the core metrics `<dl>` definition — e.g. `await expect(sheet.getByRole('definition').filter({ hasText: /^600 kg$/ })).toBeVisible()` — and re-run `e2e/charts.spec.ts`. (A grep across `e2e/` confirms `e2e/charts.spec.ts:217` is the only exact-text `kg` locator against `FinishSummarySheet`.)

### F2 — `minor` — `e2e/training-logger.spec.ts:698-720`, `e2e/journeys/programs-progression.spec.ts:100`, `e2e/training-deload.spec.ts:529`, `e2e/training-logger.spec.ts:603`

- **Issue:** Every E2E test that finishes a workout was switched to `finishWorkout(page)` (`e2e/support/finish.ts:11-20`), which races `guard.or(summary)` and confirms the guard if it appears. Even specs whose workouts are fully logged with zero undone sets (`e2e/journeys/programs-progression.spec.ts:90-100`, `e2e/training-deload.spec.ts:475-529`, `e2e/training-logger.spec.ts:570-603`) were switched to `finishWorkout(page)`. As a result, **no E2E test asserts that a fully logged workout finishes in one tap without the guard** (only unit tests in `apps/web/src/features/training/programs/b6b1-integration.test.tsx:1203,1294` still prove one-tap finish).
- **Why it matters:** Keeping one-tap Finish for a fully logged workout is an explicit Q3-3-4 requirement (`docs/qa/Q3-3.md:64`, `docs/notes/Q3F-3a.md:54`). If a regression caused `requestFinish` to always open the guard, every E2E test using `finishWorkout(page)` would silently accept and click through it.
- **Suggested fix:** Add a one-tap fully-logged finish assertion to `e2e/training-logger.spec.ts` (asserting `page.getByRole('alertdialog')` has count `0` and `Workout complete` opens after a single click on `Finish`), or restore direct 1-click Finish in one of the fully-logged specs (e.g. `e2e/training-deload.spec.ts:529`).

### F3 — `minor` — `apps/web/src/features/training/logger/setRow.css:308-310, 349-352`

- **Issue:** Stage 1 (`@container set-list (max-width: 20.25rem)`) sets `.set-row-prev-text { white-space: nowrap; }` (`setRow.css:308-310`) while `.set-row-prev` spans the whole row (`grid-column: 1 / -1`), and Stage 3 (`<= 13.75rem`) restores `white-space: normal` (`setRow.css:422-424`). Stage 2 (`13.75rem < width <= 16.75rem`, `setRow.css:349-352`) shrinks `.set-row-prev` to `grid-column: 1 / span 2` (roughly half the row) without resetting `.set-row-prev-text` to `white-space: normal`.
- **Why it matters:** Standard phone targets (390 px at 100% = Stage 0; 320 px at 100% = Stage 1; both at 200% = Stage 3) are unaffected, but at intermediate container widths hitting Stage 2 (e.g. ~480–540 px at 200% text, where `grid-column: 1 / span 2` is ~164 px at 28 px `--text-sm`), long Previous strings such as `"BW +15×10"` or `"100.25×12"` cannot wrap at `<wbr>` and will clip inside `overflow: hidden`.
- **Suggested fix:** Add `.set-row-prev-text { white-space: normal; }` inside the Stage 2 `@container set-list (max-width: 16.75rem)` block at `setRow.css:349-352`.

### F4 — `nit` — `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:1898-1903`

- **Issue:** The finish-guard `<AlertDialog isOpen={finishGuard !== null} ...>` does not pass an explicit `opener` prop (unlike the Q3-3-5 `<Sheet>` at `WorkoutLoggerPage.tsx:1699`), relying on `useRestoreFocus` reading `document.activeElement` during render (`apps/web/src/ui/focusRestore.ts:113-117`).
- **Why it matters:** Both Chromium and WebKit E2E pass because React Aria's `Button` focuses on press, but K24-shell (`docs/KNOWN_ISSUES.md`, K24) recommends passing `opener` explicitly so focus restoration stays reliable if `activeElement` is not on the trigger at render time.
- **Suggested fix:** Store the Finish button ref (or `e.target`) and pass `opener={finishButtonRef.current}` to `<AlertDialog>`.

### F5 — `nit` — `apps/web/src/features/training/logger/FinishSummarySheet.tsx:370-374`

- **Issue:** The `!computed` placeholder sets `className="min-h-[100dvh] w-full"` inside `Sheet`'s `max-h-[90dvh]` scrollable body (`apps/web/src/ui/Dialog.tsx:200,238`). For full workouts taller than `90dvh` (including the seeded Upper A profile), the sheet stays pinned at `90dvh` with `0.0000` CLS. For a short workout on desktop (e.g. an empty or 1-set workout with no PRs/comparison on 1440×900, where `90dvh` is 810 px and loaded content is ~360–480 px), the sheet opens at `90dvh` and shrinks once `computed` resolves (and briefly exposes scrollbar overflow inside the skeleton body).
- **Why it matters:** Only affects short workouts on tall desktop viewports for the brief frame while the summary computes; seeded workouts measure `0.0000` CLS at both 1440 and 390 px.
- **Suggested fix:** Consider matching a modest fixed `min-h` across both skeleton and loaded content on desktop if zero CLS on empty/1-set desktop workouts is desired.

### F6 — `nit` — `apps/web/src/features/training/logger/workoutNameField.css:11-23`

- **Issue:** `.workout-name:has(> textarea[data-clamped]:not(:focus))::after` paints `…` over `background: linear-gradient(to right, transparent, var(--surface-raised) 1em)`. Under `forced-colors: active` (Windows High Contrast), browsers strip CSS gradient `background-image`, leaving `…` painted transparently over the underlying characters on line 2.
- **Why it matters:** Minor readability overlap on >2-line workout titles in forced-colors mode only; dark, light, and high-contrast themes are unaffected.
- **Suggested fix:** Add `@media (forced-colors: active) { .workout-name:has(> textarea[data-clamped]:not(:focus))::after { background: Canvas; padding-left: 0.25em; } }`.

## Soundness answers (3a–3h)

### 3a. Q3-3-2 — Number pad height measurement & scroll effect

- **No feedback loop or jank:**
  - `WorkoutNumberPad` (`apps/web/src/features/training/logger/WorkoutNumberPad.tsx:98-116,176-180`) renders a `position: fixed; right: 0; bottom: 0; left: 0` container and measures `Math.ceil(el.getBoundingClientRect().height)` inside `useLayoutEffect` + `ResizeObserver`, reporting via `onHeightChange` (`setKeypadHeight`, a stable React state setter passed at `WorkoutLoggerPage.tsx:1732`). Because the pad is `position: fixed`, its height depends only on its own controls and viewport width — never on `loggerPrimary`'s `paddingBottom` (`WorkoutLoggerPage.tsx:1082-1086`) or `window.scrollY`. Duplicate integer measurements bail out in React `useState`.
  - In React's commit phase, child `WorkoutNumberPad`'s `useLayoutEffect` runs before parent `WorkoutLoggerPage`'s `useLayoutEffect` (`WorkoutLoggerPage.tsx:504-527`), updating `keypadHeight` synchronously before paint so commit 2 applies `paddingBottom: max(5rem, calc(${keypadHeight}px + var(--space-4)))` and runs `window.scrollBy` once, with room already reserved for the bottom-most set row.
  - Scroll dependencies are `[keypadRowId, keypadField, keypadOpener, keypadHeight]` (`WorkoutLoggerPage.tsx:527`): scrolling itself does not mutate any dependency, and the `if (rect.bottom > padTop - gap) ... else if (rect.top < headerBottom + gap)` branch (`lines 519-522`) with a `< 1` px deadzone cannot oscillate.
- **Reduced motion:** Checked at `WorkoutLoggerPage.tsx:523-526` (`window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'`).
- **Desktop (fine pointer) layout:** Unchanged. `isCoarsePointer` (`WorkoutLoggerPage.tsx:194`) is `false`, `SetRow` renders inline `<input>`s instead of keypad buttons, `keypad` stays `null`, `keypadHeight` stays `0`, `loggerPrimary`'s `style` is `undefined` (retaining `pb-20`), and the `useLayoutEffect` returns early at line 505.

### 3b. Q3-3-3 and Q3-3-10 — Previous cell (`<wbr>`), KPI strip, and RIR caption

- **Screen reader announcement:** `SetRow.tsx:924-936` puts an explicit `aria-label` on the Previous `<button>` (`Copy previous ${prevText} into ${setDesc}` or `No previous record for ${setDesc}`) constructed from the unmodified `prevText` string before `renderPreviousText` inserts `<wbr />` (`SetRow.tsx:197-207`). Under AccName 1.2, `aria-label` overrides the inner text, and `<wbr />` inserts zero text characters regardless — screen readers announce `"68.75×10"` intact.
- **390 px, 320 px, and 200% text in both themes:**
  - At **390 px / 100%** (Stage 0): `66.25×10` / `68.75×10` breaks cleanly before `×` onto two tabular lines (`66.25` / `×10`) with zero clipping (`setRow.css:163-185`, verified in `after_lat_390.png` and `e2e/training-logger.spec.ts:680-696`).
  - At **320 px / 100%** (Stage 1, `<= 20.25rem`): `.set-row-prev` spans `grid-column: 1 / -1` on row 2 with `white-space: nowrap` (`setRow.css:300-310`), and `WorkoutKpiStrip` (`WorkoutKpiStrip.tsx:32-37,69`) now stacks below `20rem` (was `18rem`), keeping `"24:16"` and `"7,896.25 kg"` unbroken.
  - At **390 px and 320 px / 200% text** (Stage 3, `<= 13.75rem`): `.set-row-prev` wraps to full width with `white-space: normal` (`setRow.css:417-424`), `.set-row-rir` becomes a flex row showing its visible uppercase `.set-row-rir-caption` (`RIR` / `RPE`, `SetRow.tsx:785-847`, `setRow.css:355-378`), and `WorkoutKpiStrip` wraps values cleanly under their labels (`flex-wrap` + `whitespace-nowrap`). See **F3** for the intermediate Stage 2 (`13.75rem < w <= 16.75rem`) gap.
  - **Both themes:** Styles use semantic tokens (`--text-tertiary`, `--text-primary`, `--surface-raised`) with identical geometry; `e2e/ui-refresh-training.spec.ts` passes light, dark, and forced-colors axe + reflow checks.
- **44 px row height:** Holds at 390 px / 100% — two lines at `--text-sm` (14 px) × `line-height: 1.15` = 32.2 px ≤ `min-height: 44px` (`setRow.css:165-168`), verified visually in `after_lat_390.png`.

### 3c. Q3-3-4 — Finish guard & E2E spec edits

- **Which sets count as undone (`WorkoutLoggerPage.tsx:760-774,849-852`, `ExerciseSlotCard.tsx:486-496`, `workoutKpis.ts:31-49`, `packages/core/src/training/stats.ts:73-102`):**
  - `plannedWorkingSets` sums `displayRows.filter((row) => row.values.kind !== 'warmup').length` across all slots; `done` is `workoutStats(...).workingSetCount` (counts stored, non-deleted, `completedAt !== null`, `kind !== 'warmup'` sets); `total = Math.max(plannedWorkingSets, done)`; guard opens iff `done < total`.
  - **Warm-up sets:** Excluded from both `plannedWorkingSets` and `done` → undone warm-ups do **not** trigger the guard.
  - **Drop and failure sets:** Included in both (`kind !== 'warmup'`) → undone drop/failure sets **do** count as undone.
  - **Set with values entered but not ticked done (`completedAt === null`):** In `displayRows` (counted in `plannedWorkingSets`), excluded by `toWorkoutHistorySet` (`sessionTotals.ts:46`, not counted in `done`) → **counts as undone**.
  - **Empty workout (0 exercises):** `plannedWorkingSets = 0`, `done = 0`, `done < total` is `false` → finishes in **1 tap**. (An ad-hoc exercise added with no prior history prefills 3 default working rows via `prefill.ts:57,136`, so 0/3 done triggers the guard.)
  - **Program workout:** Counts all non-warm-up planned rows from `slot.target.sets`; if all are completed, `done === total` → finishes in **1 tap**; otherwise opens the guard with the exact undone count.
- **Focus, Escape, accessible name, no double finish:**
  - **Accessible name:** `role="alertdialog"` with `<Heading slot="title">` `"Finish with N sets undone?"` (singular `"1 set undone?"`, `copy.ts:1068-1069`).
  - **Escape:** `AlertDialog` (`ui/Dialog.tsx:128-132`) sets `isDismissable={false}` (no scrim click) and leaves `isKeyboardDismissDisabled` false, so **Escape** closes the guard without finishing.
  - **Focus:** `Keep training` and Escape return focus to the `Finish` button (verified in `e2e/training-logger.spec.ts:713`); see **F4** regarding explicit `opener`.
  - **No double finish:** Protected at four layers — `finishingWorkoutIdRef` check in both `requestFinish` (`WorkoutLoggerPage.tsx:761`) and `handleFinish` (`line 727`), `isDisabled={finishing}` on both header `Finish` (`line 1624`) and guard `Finish workout` (`line 1918`), synchronous `setFinishGuard(null)` before `handleFinish()` (`lines 1920-1921`), and idempotent `finishActiveWorkout`.
- **`e2e/support/finish.ts` & 12 spec edits:**
  - `finishWorkout(page)` (`e2e/support/finish.ts:11-20`) confirms the guard **only when it shows** (`guard.or(summary)` then `if (await guard.isVisible())`).
  - Across all 12 modified E2E specs, no downstream assertions (summary text, axe checks, session comparison, PRs, navigation, routine save) were weakened; however, converting every E2E spec — including fully logged workouts — to `finishWorkout(page)` leaves zero E2E assertions of the 1-tap fully-logged finish path (see **F2**; unit tests in `b6b1-integration.test.tsx:1203,1294` still prove it).

### 3d. Q3-3-5 — History menu item, exercise name button, heading structure & phone sheet

- **Menu item & focus return:** `ExerciseSlotCard.tsx:875-883` prepends `History` (with `<History />` icon) to `menuItems` whenever `onOpenHistory && exercise` are present. Selecting it calls `onOpenHistory(menuWrapRef.current?.querySelector('button') ?? null)` (`line 909`), explicitly passing the `ActionMenu` trigger button so focus returns to it after the menu unmounts and the sheet closes.
- **Exercise name button & heading structure:** `ExerciseSlotCard.tsx:987-1016` renders `<button type="button" aria-haspopup="dialog" aria-describedby={nameHintId} data-ui="exercise-name-history">` inside the existing `<h2>`. The page has `<h1 className="sr-only">` (`WorkoutLoggerPage.tsx:1581`), cards stay `<h2>` with the exact exercise name (`accessibleName`), and the history `<Sheet>` (`ui/Dialog.tsx:222`) renders an `<h2>` title (`"{Exercise} history"`) above `ExerciseHistoryPanel`'s `<h3>` headings (`Personal records`, `Last N sessions`, `ExerciseHistoryPanel.tsx:107,152`) — clean, valid heading hierarchy. The `::before` `min-h-[44px]` pseudo-element (`ExerciseSlotCard.tsx:1001`) overhangs ~12.5 px into non-interactive header padding/subtitle space without colliding with `RestPresetControl` below.
- **Phone sheet & lazy host:** `WorkoutLoggerPage.tsx:53,1692-1718` uses the lazy `ExerciseHistoryPanel` host from `../hosts` (giving `hosts.tsx:123` its consumer and code-splitting the panel for both desktop inspector and sheet), `desktopMode="drawer"`, explicit `opener={historyState.opener}`, and a `min-h-[44px]` `Exercise info` `<Link to="/train/exercises/$id">` in the footer.

### 3e. Q3-3-15 (K40) and K41 — Layout stability behind the finish sheet, scroll on close, full height, 200% width

- **CLS 0.164 / 0.631 → 0.0000:**
  - `WorkoutLoggerPage.tsx:221-225` sets `keepActiveLayout = (summaryOpen && snapshotIsThisWorkout) || (workout != null && finishingWorkoutId === workout.id && !snapshotIsThisWorkout)` and `isActive = workout?.status === 'active' || keepActiveLayout`. This closes both the async live-query window (where Dexie reports `status: 'completed'` a frame before `setFinishedSnapshot` runs) and the open-sheet window, preventing the header (`Finish` → `ShareSummaryButton`) and footer actions from swapping behind the sheet.
  - `FinishSummarySheet.tsx:370-374` gives the `!computed` `<LoadingSkeleton>` `className="min-h-[100dvh] w-full"` so the `Sheet` (`max-h-[90dvh]`) opens immediately at its final height instead of expanding when summary data arrives. Verified `0.0000` CLS at both 1440 and 390 px (see **F5** for short-workout edge case).
- **Scroll position on close:** Closing `FinishSummarySheet` via `Done`, `×`, Escape, or scrim invokes `onOpenChange(false)` / `onDone`, both of which call `void navigate({ to: '/train' })` (`WorkoutLoggerPage.tsx:1884-1893`). Closing the finish guard or history sheet restores body scroll via React Aria `ModalOverlay` and restores focus with `focus({ preventScroll: true })` (`ui/focusRestore.ts:30`), preserving scroll position.
- **200% text width (K41):** Keeping the active header layout behind the sheet, stacking `WorkoutKpiStrip` below `20rem` with `flex-wrap`, reflowing `SetRow` to Stage 3, and keeping only PR badge values `whitespace-nowrap` ensures `document.documentElement.scrollWidth <= window.innerWidth` at 390 px with 200% text (verified on both `desktop-chromium` and `iphone-webkit` in `e2e/training-logger.spec.ts:830-841` and `e2e/ui-refresh-training.spec.ts` test 6).

### 3f. K68 merge and F1 (`revalidateOnWrite={!isActive}`)

- **Merge correctness:** `git show --stat 24010f3` confirms a clean 9-file merge from `db08b1c`; all 8 non-logger K68 files are byte-identical to `db08b1c`. `hosts.tsx:123-131` forwards `...props` (including `revalidateOnWrite`) straight to `LazyExerciseHistoryPanelImpl`.
- **Completed workouts follow edits:** Both the desktop inspector (`WorkoutLoggerPage.tsx:1530`) and the history sheet (`line 1715`) pass `revalidateOnWrite={!isActive}`. On a completed workout (`isActive === false`), `revalidateOnWrite` is `true`, so editing a set weight/reps triggers `useDerived`'s idle recompute (`derived.ts:167-188`) and updates the panel without a remount (proven by break-and-revert on `[PL-6] K68 F1`).
- **Active workouts avoid per-write re-query:** On an active workout (`isActive === true`, including while `keepActiveLayout` holds during finish), `revalidateOnWrite` is `false`, so `useDerived` (`derived.ts:174`) skips recomputation on every set tick after the initial mount compute (`computedOnce.current && hasValue`).

### 3g. P3 items done (Q3-3-21, 23, 24) and items left

- **Done and matching the audit (`git show 4417fec:docs/qa/Q3-3.md`):**
  - **Q3-3-21:** `WorkoutNameField.tsx:82-108` + `workoutNameField.css` adds `title={value}`, blur `scrollTop = 0`, and a resting `…` overlay when `data-clamped` and unfocused, showing the full scrollable field on focus. (See **F6** for forced-colors.)
  - **Q3-3-23:** `ExerciseSlotCard.tsx:301,951` gates the accent outline on `showCurrentOutline = isFocused && workout.status === 'active'`, removing it from past completed workouts while keeping `data-focused`.
  - **Q3-3-24:** `FinishSummarySheet.tsx:404-538` moves Strength Score directly under the core totals (above the fold at 390 px) and wraps each PR badge value (`"437.5 kg"`) in `whitespace-nowrap` so the unit never splits from its number while labels and `(est.)` still wrap at 320 px / 200% text. (See **F1** for the resulting `e2e/charts.spec.ts:217` strict-mode break.)
- **Items left (all reasonable to defer):**
  - **Q3-3-22** (header subtitle into KPI tile): `e2e/ui-refresh-training.spec.ts:266` explicitly asserts `"Screen awake"` in `<header>` and belongs to UI-refresh's area.
  - **Q3-3-25** (share card polish): B6b's spec requires system fonts ("never external fonts") and `share.test.ts` pins token contrast pairs; changing them needs a spec decision.
  - **Q3-3-24 bar value labels:** Lives in `apps/web/src/ui/MiniBarChart.tsx` (outside allowed paths).
  - **Q3-3-4 "Resume workout":** Requires `completed` → `active` rollback plus decisions on undoing `advanceProgramOnWorkoutFinish` and PR side effects; the finish guard eliminates the accidental-finish hazard in the meantime.

### 3h. Cross-area regression check

- **Today's training card:** Only shares `useDeloadBannerState` via `DeloadBanner` (already verified equivalent in K68 review); no logger imports touched.
- **History (`/train/history`, completed `/train/workout/:id`):** Completed workouts benefit cleanly from Q3-3-23 (no active outline), F1 (`revalidateOnWrite={true}` live updates), Q3-3-5 (phone history sheet works on completed workouts too), Q3-3-3/10 (Previous & KPI reflow), and Q3-3-21 (long name ellipsis).
- **Programs:** `handleFinish` still calls `advanceProgramOnWorkoutFinish(completed, storedSets)` once (`WorkoutLoggerPage.tsx:744-755`); `e2e/training-programs.spec.ts` passes 6/6.
- **Sharing:** `ShareSummaryButton` inside `FinishSummarySheet` footer (`FinishSummarySheet.tsx:355`) and completed logger header (`WorkoutLoggerPage.tsx:1631`) is unchanged; `keepActiveLayout` prevents the header share button from flashing behind the open finish sheet.
- **Charts / FinishSummarySheet consumers:** `FinishSummarySheet.tsx:524` broke `e2e/charts.spec.ts:217` (**F1**).

## Break-and-revert tallies

Each fix was undone individually in app code (keeping tests intact), rebuilt with `npm run build`, tested with its named E2E test on `desktop-chromium` (`nice -n 10 --workers=1 --retries=0 --trace=off`), then restored and re-tested:

| Item | Undone app change | Test (`e2e/training-logger.spec.ts`) | Broken result | Restored result | Failure detail |
|---|---|---|---|---|---|
| **Q3-3-4** | `WorkoutLoggerPage.tsx:1626`: `onPress={requestFinish}` → `void handleFinish()` | `--grep "Q3-3-4"` | **1 failed, 0 passed (1)** (load 27.55) | **1 passed, 0 failed (1)** (load 31.57) | `alertdialog` `"Finish with 11 sets undone?"` not found (`:704`) |
| **Q3-3-15 (K40)** | `WorkoutLoggerPage.tsx:225`: dropped `keepActiveLayout`; `FinishSummarySheet.tsx:373`: dropped `min-h-[100dvh] w-full` | `--grep "Q3-3-15"` | **2 failed, 0 passed (2)** (load 35.04) | **2 passed, 0 failed (2)** (load 33.87) | CLS `0.1636` (1440 px) and `0.6314` (390 px) vs `< 0.1`; restored `0.0000` / `0.0000` |
| **K68 F1** | `WorkoutLoggerPage.tsx:1530,1715`: `revalidateOnWrite={false}` / omitted | `--grep "K68 F1"` | **1 failed, 0 passed (1)** (load 33.72) | **1 passed, 0 failed (1)** (load 41.31) | Heaviest load stayed `"152.5 kg"` instead of `/^168\s?(kg\|lb)$/` (`:867`) |

- **Totals:** **4 failed / 4** on broken builds → **4 passed / 4** after restoring.
- **Tree after restore:** `git diff --stat` empty (exact match to `7b31e64017d4c507204f1328061682a0aec788f7`).

## Pictures checked

Compared the author's after captures and montages in `.shots/Q3F-3a/` against the frozen before set in `q3-shots-58b48a3/train/`, plus four detail crops written to `.shots/Q3F-3a-review/`:

- `pair__active__keypad-dark__390.jpg`: Q3-3-2 confirmed — Barbell Bent-Over Row Set 1 sits cleanly above the docked pad with active focus ring; summary reads `"Set 1 · Weight: 75 kg"` with `"Barbell Bent-Over Row"` underneath.
- `pair__active__long-dark__390.jpg`: Q3-3-21 confirmed — `"Upper body volume / block with"` now ends with `…` on line 2.
- `.shots/Q3F-3a-review/before_lat_390.png` vs `after_lat_390.png` (cropped from `train-workout-active__active-dark__390.png`): Q3-3-3 confirmed — `"66.25×10"` (previously clipped to `"66.25×1C"`) wraps cleanly onto two centered tabular lines (`66.25` / `×10`) inside the 44 px row.
- `pair__active__text200-dark__390.jpg`, `pair__active__text200-dark__320.jpg`, and crops `.shots/Q3F-3a-review/after_text200_rows_390.png`, `after_text200_rows_320.png`: Q3-3-10 & Q3-3-3 confirmed — KPI Duration (`24:56`) and Volume (`1,312.5 kg`) stay whole under their labels, Previous (`86.25×5`) stays unclipped, and stacked rows display the uppercase `RIR` caption next to the cell.
- `new__guard-and-history__390.jpg`, `after/train-workout-active__dialog-finish-guard-dark__1440.png`, `after/train-workout-active__sheet-history-dark__1440.png`: Q3-3-4 finish guard (`"Finish with 10 sets undone?"`, `"4 of 14 working sets are done…"`, `Keep training` / `Finish workout`) and Q3-3-5 history sheet/drawer (`"Barbell Bench Press history"`, Personal records, Last 3 sessions, `Full history`, footer `Exercise info`) are crisp at both 390 and 1440 px.
- `pair__active__sheet-finish-dark__390.jpg` & `pair__active__sheet-finish-dark__1440.jpg`: Q3-3-15 & Q3-3-24 confirmed — the header behind the sheet retains the active `Finish` layout (no `Share summary card` swap), Strength Score (`381 → 383 · Intermediate (+2)`) sits directly under the totals above the fold at 390 px, and PR badge values keep their unit (`Set vol 437.5 kg`).
- `pair__active__active-dark__390.jpg`, `pair__active__active-dark__1440.jpg`: No desktop layout regression; desktop inspector history panel and muscle map render fully (no skeleton artifact).
- `pair__active__menu-exercise-dark__390.jpg`: Q3-3-5 confirmed — `History` item with icon sits at top of the `•••` menu.
- `pair__past__small-dark__320.jpg`: Q3-3-10 & Q3-3-23 confirmed — KPI tiles stack cleanly at 320 px (`7,896.25 kg` unbroken) and the past workout's purple "current exercise" outline is removed.

## Commands and results

Environment prefix for every bash session:
`source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4963`

| Command | Load before (1m / 5m / 15m) | Result |
|---|---|---|
| `df -h / /home` | — | 15 GB free (77% used; ≥ 10 GB) |
| `git fetch origin && git switch -c Kav1n/q3f-3a-review 7b31e64017d4c507204f1328061682a0aec788f7` | 43.94 / 49.21 / 50.36 | Exit 0 (`HEAD` = `7b31e64017d4c507204f1328061682a0aec788f7`) |
| `npm run build` | — | Exit 0 (web built in 3.54s, SW 83ms, 326 precache entries) |
| `git diff --name-only c34b9f5...7b31e64 \| xargs npx prettier --check` | — | Exit 0 (all 36 changed files match Prettier) |
| `npm run typecheck` | — | Exit 0 (all workspaces + root + `e2e/tsconfig.json`) |
| `npx tsc -p e2e/tsconfig.json --noEmit` | — | Exit 0 |
| `LINT_BASE=c34b9f5481b62861f427f0e7f6bed6531ef1ec15 npm run lint:changed` | — | Exit 0 (32 changed files clean) |
| `npm run check:bundle` | — | Exit 0 (`TOTAL raw 550.93 KB \| gzip 185.67 KB`, PASS, 14.33 KB headroom) |
| `npx vitest run --maxWorkers=2` (5 changed unit test files: `derived.test.tsx`, `SessionComparison.test.tsx`, `deload-reads.test.tsx`, `training-fixround.test.tsx`, `training-logger.test.tsx`) | 34.17 / 37.62 / 44.63 | Exit 0 (**5 files passed, 48 tests passed**, 21.47s) |
| `timeout 600 nice -n 10 npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | 24.39 / 34.07 / 42.47 | Exit 0 (**14 passed, 1 skipped**, 1.5m; K40 CLS `0.0000` / `0.0000`; 1-tap persistence 21.0 ms) |
| `timeout 900 nice -n 10 npx playwright test e2e/training-logger.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | 19.09 / 29.85 / 40.08 | Exit 0 (**12 passed, 3 skipped**, 2.1m; 1-tap persistence 77.0 ms) |
| `timeout 600 nice -n 10 npx playwright test e2e/ui-refresh-training.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | 23.41 / 27.62 / 37.87 | Exit 0 (**27 passed**, 3.7m) |
| `timeout 600 nice -n 10 npx playwright test e2e/journeys/training-session.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | 30.85 / 29.55 / 36.38 | Exit 0 (**2 passed**, 33.8s) |
| `timeout 600 nice -n 10 npx playwright test e2e/training-programs.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | 31.27 / 29.95 / 36.20 | Exit 0 (**6 passed**, 55.9s) |
| `timeout 600 nice -n 10 npx playwright test e2e/charts.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | 30.02 / 30.09 / 35.81 | **Exit 1 — 17 passed, 2 failed** (2.3m; both `[TR-15]` hidden-comparison tests at `:217`, strict mode violation on `'600 kg'` — **F1**) |
| Break-and-revert Q3-3-4 (`--grep "Q3-3-4"`, `desktop-chromium`) | 27.55 / 31.57 | Broken: exit 1 (1 failed); Restored: exit 0 (1 passed) |
| Break-and-revert Q3-3-15 (`--grep "Q3-3-15"`, `desktop-chromium`) | 35.04 / 33.87 | Broken: exit 1 (2 failed: CLS `0.1636` / `0.6314`); Restored: exit 0 (2 passed: `0.0000` / `0.0000`) |
| Break-and-revert K68 F1 (`--grep "K68 F1"`, `desktop-chromium`) | 33.72 / 41.31 | Broken: exit 1 (1 failed: `"152.5 kg"`); Restored: exit 0 (1 passed) |
| `rm -rf test-results` | — | Exit 0 (clean working tree) |
