# Q3F-3b Review — Routines, Programs, and Start-Flow Fixes

- **Reviewed branch / tip:** `Kav1n/q3f-3b-routines` at `d288f5b37a90e9c2422662d5e6efd087d7aa734e` (8 commits on `c34b9f5`)
- **Review branch:** `Kav1n/q3f-3b-review` (code untouched; this note only)
- **Author's note:** `docs/notes/Q3F-3b.md`
- **Audit references:** `git show 4417fec:docs/qa/Q3-3.md` (`Q3-3-1`, `7`, `8`, `11`, `16`, `19`, `20`, `31`) and `git show c21c65c:docs/qa/Q3-1.md` (`Q3-1-10`)
- **Verdict:** **FAIL** — **0 blocking, 1 major, 4 minor, 3 nit**

The fixes for `Q3-3-1`, `Q3-3-7`, `Q3-3-11`, `Q3-3-16`, `Q3-1-10`, and all three P3s (`Q3-3-19`, `20`, `31`) are clean, well-tested, and pass all static, unit, bundle, and E2E gates. However, commit `a7f63a5` (`whitespace-nowrap` on planned-set summary parts inside a non-wrapping disclosure button) regresses `Q3-3-8` at **200% text**: the collapsed set summary overflows its disclosure button into the `Remove set` button's horizontal band at `390 px @ 200%` (WCAG 1.4.4) and clips off the right edge of the viewport with `26 px` horizontal overflow at `320 px @ 200%`. A two-line `flex-wrap` fix on the disclosure button resolves it cleanly.

## Scope check (Step 2)

- `git diff --stat c34b9f5...d288f5b`: **23 files changed** (`1,794 insertions(+), 520 deletions(-)`):
  - 14 source files under `apps/web/src/features/training/` (`components/look.ts`, `programs/ProgramDetailPage.tsx`, `programs/TrainHubProgramSections.tsx`, `progression/ReadinessPromptFallback.tsx`, `progression/copy.ts`, `progression/readinessCopy.ts`, `progression/useReadinessStart.tsx`, `routines/RoutineDetailPage.tsx`, `routines/RoutineEditorView.tsx`, `routines/RoutinesPage.tsx`, `routines/VolumePreviewPanel.tsx`, `routines/activeWorkoutGuard.tsx`, `routines/copy.ts`, `settings/EquipmentSettingsSection.tsx`)
  - 1 UI kit file (`apps/web/src/ui/NumberField.tsx`)
  - 4 unit/integration test files (`logger/hv1-integration.test.tsx`, `programs/b6b1-integration.test.tsx`, `progression/b6b2-integration.test.tsx`, `progression/useReadinessStart.chunk.test.tsx`)
  - 3 E2E specs (`e2e/training-library-gyms.spec.ts`, `e2e/training-programs.spec.ts`, `e2e/training-routines.spec.ts`)
  - 1 hand-off note (`docs/notes/Q3F-3b.md`)
- Confirmed **zero** changes to configs (`playwright.config.ts`, `vite.config.ts`, `tsconfig*.json`, `package*.json`), `e2e/support/test.ts`, console guard, `quietChunk`/`retryableLazy`, coordinator-owned docs (`STATUS`, `TASKS`, `CHECKPOINTS`, `MODEL_ROUTING`, `KNOWN_ISSUES`), or `docs/qa/`.
- **`RoutineEditorView.tsx` churn breakdown:**
  - Full diff: `+569 / -419` (`988` changed lines).
  - Whitespace-ignored diff (`git diff -w`): `+259 / -109` (`368` changed lines).
  - About **620 lines (63%)** are pure re-indentation from wrapping the planned-set fields inside the disclosure `<li>` and extracting `editorBody` for `SplitPane`; the remaining **+259 / -109** lines are new behaviour (`plannedSetSummary`, `openSetRows` disclosure state/button/panel, `previewPlacement="aside"` with `SplitPane`, `size="compact"` auto-fill grid, `QUIET_DISABLED_ICON`, full-width slot name `flex-[1_1_14rem]`, and hiding the preview toggle when `!hasPlannedSet`).

## Findings

### Blocking (0)

None.

### Major (1)

1. **Collapsed planned-set summary overflows its disclosure button into the Remove set button at `390 px @ 200%` and clips off-screen (`26 px` overflow) at `320 px @ 200%`.**
   - **Location:** `apps/web/src/features/training/routines/RoutineEditorView.tsx:970-1003` (introduced by `a7f63a5`).
   - **Evidence:** On the clean `d288f5b` build (captures `.shots/Q3F-3b-review/routine-collapsed-390-t200-dark.png` and `routine-collapsed-320-t200-dark.png`):
     - At `390 px @ 200%` text (WCAG 1.4.4): `btnRight = 288`, `trashLeft = 296`, `liRight = 341`, while summary parts render at `x = 202..306` (`"Working"`), `202..323` (`"Auto load"`), and `202..312` (`"6–8 reps"`), overflowing `btnRight` by up to `35 px` and overlapping the `Remove set` button's horizontal band by `27 px` (also leaving `" · "` on standalone orphan lines).
     - At `320 px @ 200%` text: `btnRight = 218`, `trashLeft = 226`, `liRight = 271`, while `"Auto load"` renders `x = 202..323`, crossing directly across the trash button and card border, clipping past the `320 px` viewport, and producing `documentElement.scrollWidth - clientWidth = 26 px`.
     - Why it slipped past tests: `[Q3-3-1]` opens every set row before checking geometry, never checking collapsed rows at 200% text; the author's post-`a7f63a5` visual re-capture only re-ran `train-routines-id` at `390 px @ 100%`, leaving `.shots/Q3F-3b/train-routines-id__text200-dark__320.png` stale from pre-`a7f63a5` (where the text broke 1 character per line).
   - **Why it matters:** Breaks WCAG 1.4.4 (200% text resize without overlapping/clipped content) and Q3's no-overflow/no-overlap layout rule on the primary control of the routine editor.
   - **Suggested fix:** Add `flex-wrap` to the disclosure `<button>` at `RoutineEditorView.tsx:977` (grouping the chevron and `Set {setNumber}` in a `shrink-0 inline-flex items-center gap-2` span, and giving the summary `<span>` `min-w-0 flex-[1_1_12rem]` or wrapping it onto a second line below `Set N` when space is narrow), and add a collapsed-row bounding-box + `docOverflow === 0` check at `390 px @ 200%` (and `320 px @ 200%`) in `e2e/training-routines.spec.ts`.

### Minor (4)

2. **Empty workout name produces malformed copy in the active-workout guard dialog.**
   - **Location:** `apps/web/src/features/training/routines/activeWorkoutGuard.tsx:65` (`const workoutName = activeWorkout?.name ?? '';`).
   - **Why it matters:** `packages/core/src/schema/tables/workouts.ts:172` allows `name: ''`. If an active workout has a blank/whitespace name (e.g., cleared in the logger or imported/synced), `ACTIVE_WORKOUT_GUARD_COPY` renders `"Finish or discard  first"`, `"Resume  to finish or discard it..."`, and `"Resume "`. Other training surfaces fall back to `'Workout'` (`TrainingTodayCard.tsx:303`, `actions.ts:91`, `programs/actions.ts:283`).
   - **Suggested fix:** Use `const workoutName = activeWorkout?.name.trim() || 'Workout';` at `activeWorkoutGuard.tsx:65`.

3. **Closed `distanceTime` set validation error does not expand the offending row; stale error banner on collapse; `openSetRows` not reset on routine switch.**
   - **Location:** `apps/web/src/features/training/routines/RoutineEditorView.tsx:351-376,499-503,613-625,1138-1143`.
   - **Why it matters:** (a) If `handleSave` flags an invalid distance inside a collapsed set row (`line 615`), the slot-level `Banner` (`line 865`) renders without opening the offending set row so the user can fix it; (b) if a user types invalid text in an open `distanceTime` set, blurs (`line 1139` sets `slotErrors[slot.key]`), and collapses the row, `DecimalDraftField` unmounts (discarding the draft) while the error banner stays visible until another commit or save; (c) switching routines in `RoutinesPage` (`prevSyncKey !== syncKey`, `line 351`) does not clear `openSetRows` (nor does `handleRemoveSlot` prune removed keys).
   - **Suggested fix:** Reset `setOpenSetRows(new Set())` on `prevSyncKey !== syncKey`, prune removed slot keys in `handleRemoveSlot`, clear stale `slotErrors` when a row's invalid draft unmounts or open offending set rows during `handleSave`.

4. **Dangling `aria-controls` IDREF while planned-set rows are collapsed.**
   - **Location:** `apps/web/src/features/training/routines/RoutineEditorView.tsx:973,1016-1018`.
   - **Why it matters:** `aria-controls={panelId}` is set unconditionally even when `isOpen === false` and `<div id={panelId}>` is not mounted. Axe passes, but conditional `...(isOpen ? { 'aria-controls': panelId } : {})` avoids dangling IDREFs in assistive technologies.
   - **Suggested fix:** Pass `aria-controls` only when `isOpen` is true.

5. **Brief error-sheet mount (`role="alert"`) on reopen after a background chunk failure.**
   - **Location:** `apps/web/src/features/training/progression/ReadinessPromptFallback.tsx:116-119`.
   - **Why it matters:** If a user cancels the loading sheet (`isOpen` → `false`) and the chunk subsequently rejects while closed, `state.failed` becomes `true`. On the next Start tap (`isOpen` → `true`), `render()` briefly mounts the failure `Sheet` (`role="alert"`) for one render before `componentDidUpdate` resets `failed: false`.
   - **Suggested fix:** Reset `failed: false` in `static getDerivedStateFromProps` on closed→open transition, or increment a `requestId` key on `ReadinessChunkBoundary` in `startWithReadiness`.

### Nits (3)

6. **Pre-existing two-tab simultaneous start race (`apps/web/src/features/training/programs/actions.ts:158-301`).** `useActiveWorkout()` updates live across tabs via Dexie/BroadcastChannel, so normal two-tab starts are guarded. However, if Tab 1 opens the readiness sheet or `StartRoutineSheet` before Tab 2 starts another workout, `startWorkoutFromRoutine` writes a new `active` workout without re-checking `listActiveWorkouts()` (unlike `startOrResumeScheduledWorkout` at `programs/actions.ts:346`). Pre-existing; never discards the active workout.
7. **Synchronous double-press guard in `useReadinessStart.tsx:75-81`.** `handleSelect` relies on React state (`pending` / `isBusy`) rather than a synchronous ref guard (compare `StartRoutineSheet.tsx:50`'s `startingRef`). Normal taps are protected; a ref would make `"Start without check-in"` airtight against synchronous double clicks.
8. **Minor note discrepancies (`docs/notes/Q3F-3b.md:232-233,245`).** `npm run check:bundle` measured `185.72 KB` gzip on our build (`185.71 KB` in note, `0.01 KB` difference, `14.28 KB` headroom); `.shots/Q3F-3b/train-routines-id__text200-dark__320.png` was not refreshed after `a7f63a5`.

## Soundness answers (Step 3a–3g)

- **3a (`Q3-3-1` and `Q3-1-10`):**
  - Opened reps steppers (`RoutineEditorView.tsx:1021,1062-1096`) sit in `grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))]` with `size="compact"` on `NumberField`. Verified visually and by E2E `[Q3-3-1]` at `390 px`, `320 px`, and `390 px @ 200%` text in both themes (and visually at `320 px @ 200%` in `.shots/Q3F-3b-review/routine-opened-320-t200-dark.png`): inputs are wide and legible, `−` and `+` keep `≥ 44 px` targets clear of the input, and opened steppers have zero overflow.
  - Compact `NumberField` (`apps/web/src/ui/NumberField.tsx:23-89`) keeps React Aria's `<Label>`, accessible name, `unit`, `minValue`/`maxValue`/`step`, and keyboard stepping (`ArrowUp`/`ArrowDown`/`PageUp`/`PageDown`/`Home`/`End`).
  - Audited all 7 other `NumberField` call sites (`GoalStep.tsx:72`, `ModeGoalSections.tsx:197`, `RestPresetControl.tsx:292`, `ExerciseDetailView.tsx:281`, `EquipmentSettingsSection.tsx:549,583`, `TrainingSettingsSection.tsx:128`): `size` defaults to `'default'` (opt-in), and `inputSizing` only changes when `unit` is passed (`min-w-0 flex-1 pl-3 pr-1` + `shrink-0` on the unit span). Every non-unit `NumberField` renders byte-for-byte identical classes (`w-full min-w-[4rem] px-3`). Plate rows (`EquipmentSettingsSection.tsx:546,561`) widen from `w-40` to `w-44` with `min-w-16` weight labels, keeping `"pairs"` clear of `+` on one line at `390 px` (verified in `[Q3-1-10]` and screenshots).

- **3b (`Q3-3-7`, `activeWorkoutGuard.tsx`):**
  - `isResumeFor(activeWorkout, routineId)` (`activeWorkoutGuard.tsx:15-20`) returns true strictly when `activeWorkout != null && activeWorkout.routineId === routineId`, applied consistently across `RoutinesPage.tsx:423,479-485`, `TrainHubProgramSections.tsx:434`, and `RoutineDetailPage.tsx:175-179`.
  - **No-routine (empty) workout (`routineId: null`):** `isResumeFor` is `false` for all routines; every routine shows `Start` and opens the explaining dialog (`Finish or discard <name> first`). See Minor #2 for empty `workout.name`.
  - **Program workout (`programId` + `routineId` set):** Only the matching routine shows `Resume`; all others show `Start` and open the dialog.
  - **Deleted source routine:** No remaining routine matches `activeWorkout.routineId`; every remaining routine shows `Start` and opens the dialog, whose `Resume <workoutName>` button still navigates cleanly to `/train/workout/$id`.
  - **Two tabs:** `useActiveWorkout()` (`training/data.ts:203`, backed by `useByIndex` in `db/hooks.ts:74-86`) updates live across tabs via Dexie observation + `castiron-data` BroadcastChannel; if the workout finishes in another tab while the dialog is open, `dialog` cleanly unmounts (`activeWorkout != null ? ... : null`). Starting another routine never discards the active workout; see Nit #6 for the pre-existing race when a readiness/adapt sheet is already open before another tab starts a workout.
  - **Accessibility (`ui/Dialog.tsx:113-155`):** Uses `<Dialog role="alertdialog" aria-modal="true">`, `<Heading slot="title">` (wired by React Aria as the dialog's accessible name), `useRestoreFocus` returning focus to `state.opener` (`Not now` or `Escape` both close and restore focus; scrim clicks do not dismiss), verified axe-clean in `[Q3-3-7]`.

- **3c (`Q3-3-8`, compact set rows & layout):**
  - Each planned set renders as an `<li>` with `<button type="button" aria-expanded={isOpen}>` toggling a `role="group" aria-label="Set N of <exercise>"` (`RoutineEditorView.tsx:956-1022`). Native `<button>` supports Enter/Space toggling and keeps focus on the toggle button. See Major #1 (200%-text summary overflow/clipping from `a7f63a5`) and Minor #4 (unconditional `aria-controls`).
  - **Validation error inside a closed row:** See Minor #3 (`handleSave` sets `slotErrors` without auto-expanding the set row; collapsing after an invalid distance leaves `slotErrors` stale).
  - **Read-only routines (`RoutineEditorView.tsx:960`):** `const isOpen = readOnly || openSetRows.has(rowKey)` keeps every set row open so `ReadOnlyGuard`'s disabled fieldset never traps fields shut.
  - **Preview pane from `1024 px`:** `RoutineDetailPage.tsx:150,180` widens the container to `lg:max-w-[1320px]` and passes `previewPlacement="aside"`, placing `VolumePreviewPanel` in `<SplitPane variant="main-inspector">` beside `editorBody` from `lg` (`1024 px`), while `RoutinesPage.tsx` keeps `inline` inside its narrower desktop detail pane.
  - **Add / remove / reorder sets and exercises:** `handleAddSet` (`line 545`) auto-opens the newly added row; `handleRemoveSet` (`lines 571-580`) shifts `openSetRows` indices after the removed row so open rows stay aligned; existing `hv2-integration.test.tsx`, `b6b1-integration.test.tsx`, and `e2e/training-routines.spec.ts` all pass.

- **3d (`Q3-3-16`, native date control):**
  - `ProgramDetailPage.tsx:576-589` renders `<TextField label="Start date" type="date" value={startDay} description={isDay(startDay) ? formatDayHeading(startDay, { today, style: 'long' }) : undefined} />`.
  - **Midnight / DST safety:** `startDay` stays a pure calendar string (`YYYY-MM-DD`) end-to-end; `formatDayHeading` calls `dateFromDay` (`apps/web/src/lib/dates.ts:86-93`), which constructs `new Date(year, month - 1, date, 12, 0, 0, 0)` at local **noon**, so DST spring-forward/fall-back at midnight never shifts the calendar day.
  - **Stored start dates:** Hydrated verbatim from `existing.startDay` (`ProgramDetailPage.tsx:201,242`) and written back directly (`lines 391,415`).
  - **Empty / invalid value:** When cleared (`""`) or non-calendar, `isDay(startDay)` is `false` so description is omitted and Save blocks with `PROGRAM_START_DATE_REQUIRED` (`"Choose a start date."`, `lines 75,355-356`).
  - **iPhone WebKit:** Verified passing in `e2e/training-programs.spec.ts` (`[Q3-3-16]`, 7/7 passed on `iphone-webkit`).

- **3e (`Q3-3-11`, `useReadinessStart.tsx` and `ReadinessPromptFallback.tsx`):**
  - `ReadinessPromptLoading` (`ReadinessPromptFallback.tsx:28,47-89`) delays rendering by `READINESS_LOADING_DELAY_MS = 150 ms` (cleaning up `clearTimeout` on unmount), then opens the real `Sheet` with title `"How ready do you feel?"`, `"<workoutLabel> · Optional 1–5 check-in before you start."`, `role="status"` (`aria-label="Loading the check-in"`), and five `56 px` `motion-safe:animate-pulse` skeleton blocks.
  - `ReadinessChunkBoundary` (`lines 102-159`) catches chunk rejection, logs `widget.chunkFailed { widget: 'readiness' }`, and renders the retry card (`role="alert"`, **Try again**, **Start without check-in**). See Minor #5 for the 1-frame alert mount on reopen after background failure.
  - Confirmed `apps/web/src/lib/quietLazy.ts` (`quietChunk`, `retryableLazy`) is **completely untouched** (`git diff c34b9f5...d288f5b -- apps/web/src/lib/quietLazy.ts` is empty).
  - **Double tap while chunk loads:** `startWithReadiness` (`useReadinessStart.tsx:47-67`) only stores `setPending(request)` without calling `onStart`, so a second tap while the chunk loads replaces `pending` and never starts two workouts. See Nit #7 for synchronous double-click on **Start without check-in**.
  - **Cancel:** Closing the loading or failure sheet calls `handleOpenChange(false)` → `setPending(null)`, leaving `onStart` uncalled and restoring focus to `opener`.

- **3f (P3s `Q3-3-19`, `Q3-3-20`, `Q3-3-31`):**
  - `Q3-3-19`: `QUIET_DISABLED_ICON` (`components/look.ts:60-61`) removes sunken fill/border and applies `opacity-40` on disabled reorder arrows in both `RoutineEditorView.tsx:821,831` and `ProgramDetailPage.tsx:660,670`. Matches audit.
  - `Q3-3-20`: `VolumePreviewPanel.tsx:118-137` gives the muscle name `min-w-0 flex-1` and puts the bar, set count, and band label in a fixed CSS grid (`grid-cols-[56px_4.5rem_5.5rem]` for weekly, `grid-cols-[56px_4.5rem]` for session), aligning every bar at the same x across `"6–20 target"` and `"Below 6"` rows. Matches audit.
  - `Q3-3-31`: Preview toggle is gated on `hasPlannedSet` (`RoutineEditorView.tsx:1329`); `RoutinesPage.tsx:521-544` omits the header `New routine` action when `routines?.length === 0` (leaving only the empty-state CTA); `ProgramDetailPage.tsx:546-566` adds solid accent fill (`bg-accent! text-fg-on-accent!`) + `<Check>` icon to selected weekday chips. None of these alter stored data (`routines`, `programs`, or `settings` records).

- **3g (Cross-area impact — logger, history, Today's training card):**
  - `useReadinessStart.tsx` is shared by `Today` (`TrainingTodayCard`), `HistoryPage`, `WorkoutLoggerPage`, `TrainHubPage`, `RoutinesPage`, and `RoutineDetailPage`. Its return signature `{ startWithReadiness, promptElement }` is unchanged; `hv1-integration.test.tsx`, `b6b2-integration.test.tsx`, and `e2e/journeys/training-session.spec.ts` (which starts a workout from Today with readiness prompt enabled) all pass cleanly.
  - `RoutineEditorView`'s `previewPlacement` defaults to `'inline'`, so callers outside `RoutineDetailPage` keep inline placement. `activeWorkoutGuard` is only wired into routine Start surfaces (`RoutinesPage`, `RoutineDetailPage`, `TrainHubProgramSections`); logger, history, and Today's workout card are unaffected.

## Break-and-revert tallies (Step 4)

Each break was applied individually while keeping the tests, verified to fail on the named test, then reverted to `d288f5b` and verified to pass (leaving `git diff` completely empty).

| Item | Broken change | Test run | Break result | Restored (`d288f5b`) result |
| --- | --- | --- | --- | --- |
| **Q3-3-11** | `git checkout c34b9f5 -- apps/web/src/features/training/progression/useReadinessStart.tsx` | `npx vitest run --maxWorkers=2 apps/web/src/features/training/progression/useReadinessStart.chunk.test.tsx` | **FAIL 2/3** (`Unable to find [data-testid="readiness-loading"]`; `isStillLoading() expected true, received false`; 1 unhandled chunk error) | **PASS 3/3** |
| **Q3-3-1** | Re-wrapped `Min reps` and `Max reps` in `<div className="w-24">` and dropped `size="compact"` in `RoutineEditorView.tsx` + `npm run build` | `e2e/training-routines.spec.ts --project=desktop-chromium --grep "Q3-3-1"` (loadavg `49.26`) | **FAIL 1/1** (`Min reps at 390 px, 100% text`: `Expected >= 144, Received 87`, `+` button overlaps input) | **PASS 1/1** (combined pass below, loadavg `47.29`) |
| **Q3-3-7** | Reverted `activeWorkoutGuard.tsx` (`isResumeFor` returns `activeWorkout != null`, `intercept` always resumes) + `npm run build` | `e2e/training-routines.spec.ts --project=desktop-chromium --grep "Q3-3-7"` (loadavg `45.52`) | **FAIL 1/1** (`card('Pull day').getByRole('button', { name: 'Start', exact: true })` not found — Pull day showed Resume) | **PASS 1/1** (2/2 on `--grep "Q3-3-1\|Q3-3-7"`, loadavg `47.29`) |

## Pictures checked (Step 7)

### Author's after images (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ci-batch-b/.shots/Q3F-3b/`) vs frozen before set (`q3-shots-58b48a3/`)

- `train-routines-id__loaded-dark__390.first.png` & `__loaded-light__390.first.png` vs before: Details card now first, full-width `1. Barbell Bench Press`, quiet disabled `↑` arrow in both themes.
- `train-routines-id__loaded-dark__1440.first.png` & `__loaded-light__1440.first.png`: Right-hand `Session volume & muscle preview` pane sits level with Routine details & exercises in both themes; bars aligned.
- `train-routines-id__loaded-dark__390.png` & `__loaded-light__390.png`: Compact collapsed set rows (`RIR 2` whole at 390 px @ 100%), preview at bottom after all 5 exercises, quiet disabled `↑` / `↓`.
- `train-routines-id__text200-dark__320.first.png` & `train-routines-id__text200-dark__320.png`: Stale pre-`a7f63a5` capture (set summary stacked 1 character per line).
- `train-routines__empty-dark__390.png` & `train-routines-new__empty-dark__390.png`: Single `+ New routine` CTA in empty state; no `"Hide volume preview"` toggle when empty.
- `train-programs-id__loaded-dark__390.first.png`, `__loaded-light__390.first.png`, `__loaded-dark__390.png` vs before: Native `<input type="date">` (`09/13/2026`) with `"Sunday, September 13"` above it (no raw `YYYY-MM-DD`), quiet disabled `↑` on row 1, and every weekly volume bar aligned at the exact same x (`Hamstrings` through `Traps`, including `"Below 6"`).
- `train-programs-new__loaded-dark__390.first.png` & `__loaded-light__390.first.png`: Selected weekday chips (`✓ Mon`, `✓ Tue`, `✓ Thu`, `✓ Fri`) show solid accent fill + checkmark in both themes.
- `today-readiness__loading-chunk-dark__390.png` & `__1440.png` vs before: Loading bottom sheet / modal with title, subtitle, and five skeleton boxes instead of an unchanged Today screen.
- `settings-equipment__loaded-dark__390.png` vs before: Every plate row (`25 kg`–`1.25 kg`) keeps `"pairs"` cleanly between the count and `+` on one line (before had `pair+` overlapping).

### Fresh review captures (`.shots/Q3F-3b-review/`, gitignored, on `d288f5b`)

- `routine-opened-390-dark.png` & `routine-opened-390-light.png`: Opened `Set 1` shows `Min reps` and `Max reps` side-by-side with full 44 px buttons and clear digits in both themes.
- `routine-opened-320-t200-dark.png`: Opened `Set 1` steppers stack cleanly at `320 px @ 200%` text with legible digits and 44 px buttons.
- `resume-dialog-390-dark.png` & `resume-dialog-390-light.png`: `"Finish or discard Lower A first"` AlertDialog renders cleanly with `Not now` and `Resume Lower A` in both themes.
- `routine-collapsed-390-t200-dark.png` & `routine-collapsed-320-t200-dark.png`: **Reproduced Major #1** — collapsed set summary parts overflow `btnRight` into the trash button band at `390 px @ 200%` and clip past the `320 px` viewport (`docOverflow = 26 px`).

## Commands run and results (Steps 1, 5, 6)

| Command | Load avg (1m) | Result |
| --- | ---: | --- |
| `df -h /` | — | `16G` free (`75%` used) |
| `nice -n 10 npm ci && nice -n 10 npm run data:ensure && nice -n 10 npm run build` | — | **PASS** (644 packages, 4,298 modules, `dist/sw.js` built) |
| `npx prettier --check <23 changed files>` | — | **PASS** |
| `nice -n 10 npm run typecheck` | — | **PASS** (all workspaces, root, `e2e`) |
| `LINT_BASE=c34b9f5481b62861f427f0e7f6bed6531ef1ec15 nice -n 10 npm run lint:changed` | — | **PASS** (22 changed files) |
| `npm run check:bundle` | — | **PASS** (`185.72 KB` gzip / `200.00 KB` budget, `14.28 KB` headroom) |
| `nice -n 10 npx vitest run --maxWorkers=2 <6 training test files>` (`hv1`, `b6b1`, `b6b2`, `useReadinessStart.chunk`, `routines/estimate`, `routines/hv2`) | `44.14` | **PASS** (6 files, 57/57 tests) |
| `nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/ui/components.test.tsx` | `51.95` | **PASS** (1 file, 17/17 tests, includes `NumberField`) |
| `timeout 300 nice -n 10 npx playwright test e2e/training-routines.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `52.96` | **PASS** (5/5, 1.3m) |
| `timeout 360 nice -n 10 npx playwright test e2e/training-routines.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `51.47` | **PASS** (5/5, 3.4m) |
| `timeout 300 nice -n 10 npx playwright test e2e/training-programs.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `51.36` | **PASS** (7/7, 1.6m) |
| `timeout 420 nice -n 10 npx playwright test e2e/training-programs.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `53.27` | **PASS** (7/7, 3.4m) |
| `timeout 300 nice -n 10 npx playwright test e2e/training-library-gyms.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `56.77` | **PASS** (6/6, 1.5m; search p95 `24.9 ms` < `50 ms`) |
| `timeout 300 nice -n 10 npx playwright test e2e/journeys/training-session.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `54.93` | **PASS** (2/2, 52.9s) |
