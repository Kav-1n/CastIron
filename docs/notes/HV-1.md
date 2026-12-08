# HV-1 — Training: repeat a past workout and edit workout times

## Outcome

- **Status:** Complete (`TR-12` Repeat a past workout + past-workout Save as new routine, and `TR-13` Edit workout times with Undo).
- **Branch:** `Kav1n/hv1-repeat-times` (branched from `Kav1n/feat-fitness-nutrition-app` at `1f4c559`).
- **Schema / migrations:** None (`workouts` v1 and `routines` v1 unchanged; respects `g:placement`, `g:lifecycle`, and `g:source` write groups).
- **HV-2 & coordinator boundaries:** Zero edits to `ExerciseSlotCard.tsx`, `routines/`, `components/RestPresetControl.tsx`, `packages/core`, `ui/`, `app/`, `db/`, or coordinator-owned docs.

## Files changed

### New files
- `apps/web/src/features/training/history/copy.ts` — Centralized user-visible copy for `TR-12`, past-workout routine save, and `TR-13` (`HISTORY_COPY`).
- `apps/web/src/features/training/history/repeat.ts` — Pure `buildRepeatedWorkout(source, sets, { now, readiness, bodyweight })` builder and `repeatWorkout(source, options)` action enforcing active-workout, read-only, and `checkWorkoutSize` guards.
- `apps/web/src/features/training/history/workoutTimes.ts` — Pure local-time input formatters/parsers, `validateWorkoutTimes({ startedAt, endedAt, now })`, `resolveCompletedWorkoutTimes` (including overnight next-day rollover), and `resolveActiveWorkoutTimes`.
- `apps/web/src/features/training/logger/WorkoutTimesDialog.tsx` — Responsive `Sheet` (`desktopMode="modal"`) for editing completed (`Date`, `Start time`, `End time`, live `Duration`, `"Ends the next day"` hint) and active (`Start time` only) workout times with inline `aria-describedby` field errors and focus restoration.
- `apps/web/src/features/training/history/hv1-unit.test.ts` — 13 unit tests covering `buildRepeatedWorkout`, `repeatWorkout`, `buildRoutineDraftFromWorkout` zero-distance mapping, `validateWorkoutTimes` boundaries, and overnight midnight date/time resolution.
- `apps/web/src/features/training/logger/hv1-integration.test.tsx` — 6 integration/component tests (`fake-indexeddb` + Testing Library + TanStack Router) covering repeat flows, readiness check-in, active-workout guard, read-only hiding, past-workout `Save as new routine`, `WorkoutTimesDialog`, focus return, and Undo.
- `e2e/training-repeat-times.spec.ts` — 3 end-to-end Playwright tests (`[TR-12]` and `[TR-13]`) with keyboard checks, `expectNoAxeViolations`, and reviewer screenshot capture at `390×844` and `1440×900`.
- `docs/notes/HV-1.md` — This hand-off note.

### Small edits to existing files
- `apps/web/src/features/training/actions.ts` — Additive re-export of `buildRepeatedWorkout`, `repeatWorkout`, and their types from `./history/repeat`.
- `apps/web/src/features/training/history/HistoryPage.tsx` — Added `Repeat workout` button (before `Delete`, hidden on read-only records, wired through `useReadinessStart`) in the desktop preview card header, and the active-workout guard (`"Finish or discard the workout in progress first."` + `Resume workout` link) right under the summary line.
- `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx` — Added `Edit times` button (clock icon, 44×44 px target) next to `Add exercise` for active and completed non-read-only workouts; added `Repeat workout`, `Save as new routine`, and the active-workout guard in the bottom actions area for completed workouts; mounted `WorkoutTimesDialog` with 5s+ Undo toast restoring `day`, `startedAt`, and `endedAt`.
- `apps/web/src/features/training/logger/saveAsRoutine.ts` — Mapped logged `distance` with `value <= 0` (`0`) to `null` in `buildRoutineDraftFromWorkout` so cardio sets with 0 distance satisfy `PlannedSet.distance` (`gt: 0`).

## Commands and tests run

All commands run with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4965`:

- `npx prettier --check` (all 12 touched/added files including `docs/notes/HV-1.md`): **PASS** (`All matched files use Prettier code style!`)
- `npm run lint:changed`: **PASS** (0 errors, 0 warnings across 11 changed TS/TSX files)
- `npm run typecheck`: **PASS** (`@castiron/server`, `@castiron/web`, `@castiron/core`, `@castiron/data`, root, and `e2e/tsconfig.json` clean)
- `npx vitest run apps/web/src/features/training/history/hv1-unit.test.ts apps/web/src/features/training/logger/hv1-integration.test.tsx apps/web/src/features/training/training-core.test.ts apps/web/src/features/training/training-ui.test.tsx`: **PASS** (4 test files passed; HV-1 suites: **19/19 tests passed** — 13 unit + 6 integration)
- `npm run build && npm run check:bundle`: **PASS** (`185.00 KB` gzip initial route, within 200 KB budget with 15.00 KB headroom)
- `timeout 900 npx playwright test e2e/training-repeat-times.spec.ts --project=desktop-chromium --workers=1`: **PASS** (**3/3 passed** in ~27 s)
- `nice -n 10 timeout 1200 npx playwright test e2e/training-repeat-times.spec.ts --project=iphone-webkit --workers=1`: **PASS** (**3/3 passed** in 29.1 s)

## Decisions made (and why)

1. **Overlay pattern (`Sheet` with `desktopMode="modal"`):** Matches every other modal/sheet in `logger/` (`AddExerciseSheet`, `PlateCalculatorSheet`, `FinishSummarySheet`, `ReadinessPromptSheet`). Renders a bottom sheet on phones (`< 768px`) and a centered `ModalDialog` (`max-w-[520px]`) on desktop (`≥ 768px`), with `useRestoreFocus` returning focus to the `Edit times` trigger button on close.
2. **Local calendar & clock construction:** `workoutTimes.ts` constructs epoch timestamps strictly via `new Date(y, m - 1, d, hh, mm, 0, 0)` and formats prefilled `Date` / `Start time` / `End time` from local getters (`getFullYear`, `getMonth`, `getDate`, `getHours`, `getMinutes`). When `endMinutes < startMinutes` on a completed workout, `endedAt` is placed on `addDays(startDay, 1)` while `day` remains `startDay`; when `endMinutes === startMinutes`, `endedAt === startedAt` so `validateWorkoutTimes` flags `"The end must be after the start."`.
3. **Flexible clock input normalization:** While `TextField` uses native `type="time"` (matching `MetricSheet.tsx`), `parseClockTime` also accepts `H:MM`, `H.MM`, `HH.MM`, and 3–4 bare digits (`730` → `07:30`) and normalizes on blur (`_feature-common.md` clock pitfall).
4. **Live-record Undo for workout times:** Clicking `Undo` on the `"Workout times updated"` toast fetches the latest `workouts` row by ID (`getRecord('workouts', targetWorkoutId)`) and patches only `day`, `startedAt`, and `endedAt` (preserving `endedAt: null` if `active`). This works even after navigating back to `/train/history` and never clobbers concurrent edits to `name`, `notes`, or `exercises`. Set `completedAt` timestamps are never modified.
5. **Double active-workout guard:** In addition to disabling `Repeat workout` and showing `"Finish or discard the workout in progress first."` + `Resume workout` in the UI whenever an active workout exists (or while `activeWorkouts` is still loading), `repeatWorkout()` also checks `listActiveWorkouts()` before writing so concurrent tabs or rapid presses can never create a second active workout.
6. **Wrapping header in desktop History preview card:** Because `SplitPane` (`main-inspector`) constrains the secondary pane to `420px`, the preview card header uses a wrapping flex row (`min-w-[7.5rem] flex-1 truncate` on `<h2>` + `flex-wrap` action cluster) so `Edit workout`, `Repeat workout`, and `Delete` never crush the workout title or overflow horizontally.

## Story → test table

| Story ID | Test layer | File | Test name |
|---|---|---|---|
| `TR-12` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `keeps warm-ups, skips deleted and uncompleted sets, respects order, maps reps / RIR-from-RPE / distance 0 -> null, and clears source/program metadata` |
| `TR-12` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `caps planned sets at PLANNED_SETS_MAX (20) per slot` |
| `TR-12` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `blocks repeatWorkout without writing when checkWorkoutSize fails` |
| `TR-12` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `refuses to start a second active workout when one is already in progress` |
| `TR-12` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `writes a new active workout with latest EWMA trend bodyweight and readiness when valid` |
| `TR-12` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `maps logged distance of 0 to null in buildRoutineDraftFromWorkout so past cardio workouts save cleanly` |
| `TR-12` | Integration | `apps/web/src/features/training/logger/hv1-integration.test.tsx` | `repeats a completed workout from WorkoutLoggerPage, preserving warm-ups and navigating to the new active workout` |
| `TR-12` | Integration | `apps/web/src/features/training/logger/hv1-integration.test.tsx` | `prompts for readiness when repeating from HistoryPage with readinessPrompt on, and shows the active-workout guard when busy` |
| `TR-12` | Integration | `apps/web/src/features/training/logger/hv1-integration.test.tsx` | `saves a past workout as a new routine from WorkoutLoggerPage and hides HV-1 actions on read-only workouts` |
| `TR-12` | E2E | `e2e/training-repeat-times.spec.ts` | `[TR-12] repeat past workout with warm-ups, readiness prompt, Save as new routine, and active-workout guard` |
| `TR-13` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `enforces start <= now + 1 min boundary` |
| `TR-13` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `enforces end > start boundary (equal start and end is invalid)` |
| `TR-13` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `enforces end <= now + 1 min boundary` |
| `TR-13` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `enforces duration <= 24 h boundary` |
| `TR-13` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `returns the first problem in order when multiple rules fail` |
| `TR-13` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `resolves overnight workouts across midnight, keeping day on the local start date` |
| `TR-13` | Unit | `apps/web/src/features/training/history/hv1-unit.test.ts` | `parses flexible clock formats and rejects empty/invalid inputs cleanly` |
| `TR-13` | Integration | `apps/web/src/features/training/logger/hv1-integration.test.tsx` | `edits a completed workout across midnight with live duration, inline aria-describedby errors, focus return, and Undo` |
| `TR-13` | Integration | `apps/web/src/features/training/logger/hv1-integration.test.tsx` | `edits an active workout start time (Start time field only), updates elapsed readout, and supports Undo` |
| `TR-13` | Integration | `apps/web/src/features/training/logger/hv1-integration.test.tsx` | `shows inline future-start, future-end, and cleared-field errors in WorkoutTimesDialog and keeps Save disabled` |
| `TR-13` | E2E | `e2e/training-repeat-times.spec.ts` | `[TR-13] edit completed workout date and times across midnight, validate future end error, keyboard focus return, axe, and Undo` |
| `TR-13` | E2E | `e2e/training-repeat-times.spec.ts` | `[TR-13] edit active workout start time (Start time only), update elapsed readout, axe clean, and Undo` |

## Public exports (`features/training/index.ts`)

- None added to `apps/web/src/features/training/index.ts` (all `TR-12` and `TR-13` helpers are internal to lazy `/train/*` routes; `actions.ts` re-exports `buildRepeatedWorkout` and `repeatWorkout` within `features/training/`).

## Copy for `content.md`

All strings below live in `apps/web/src/features/training/history/copy.ts` (`HISTORY_COPY`):

| Key / surface | String |
|---|---|
| Repeat workout button (logger bottom actions & desktop history preview) | `"Repeat workout"` |
| Active-workout guard text (next to disabled `Repeat workout` / under preview summary) | `"Finish or discard the workout in progress first."` |
| Active-workout guard link | `"Resume workout"` |
| Repeat workout fallback error toast | `"Could not repeat workout."` |
| Fallback workout name | `"Workout"` |
| Past-workout save routine button | `"Save as new routine"` |
| Past-workout routine saved confirmation label | `"Routine saved"` |
| Past-workout routine saved toast | `"Saved routine \"{name}\""` |
| Past-workout save routine fallback error toast | `"Could not save routine."` |
| Edit times button & dialog title | `"Edit times"` |
| Completed dialog date field label | `"Date"` |
| Start time field label | `"Start time"` |
| Completed dialog end time field label | `"End time"` |
| Completed dialog live duration label & empty placeholder | `"Duration"` / `"—"` |
| Overnight end time hint (`end < start`) | `"Ends the next day"` |
| Validation: `startedAt > now + 1 min` | `"The start can't be in the future."` |
| Validation: `endedAt <= startedAt` | `"The end must be after the start."` |
| Validation: `endedAt > now + 1 min` | `"The end can't be in the future."` |
| Validation: `endedAt - startedAt > 24 h` | `"A workout can't be longer than 24 hours."` |
| Validation: empty/malformed date | `"Enter a valid date."` |
| Validation: empty/malformed start time | `"Enter a start time."` |
| Validation: empty/malformed end time | `"Enter an end time."` |
| Dialog actions | `"Cancel"` / `"Save"` |
| Post-save Undo toast & action | `"Workout times updated"` / `"Undo"` |

## Bundle before and after

| Commit / state | Initial-route raw | Initial-route gzip | Preload-dependency gzip | Delta (gzip) |
|---|---:|---:|---:|---:|
| Base (`1f4c559`) | `536.37 KB` | `185.01 KB` | `0.08 KB` | — |
| After HV-1 | `536.37 KB` | `185.00 KB` | `0.08 KB` | **`−0.01 KB`** (max allowed `+0.05 KB`) |

## Screenshots (`.shots/HV-1/`, gitignored)

- `.shots/HV-1/past-workout-actions-390x844.png` — Completed workout bottom actions (`Add exercise`, `Edit times`, `Delete workout`, `Repeat workout`, `Save as new routine`) on iPhone `390×844`.
- `.shots/HV-1/past-workout-actions-1440x900.png` — Completed workout bottom actions on desktop `1440×900`.
- `.shots/HV-1/history-preview-actions-1440x900.png` — Desktop `/train/history` split-pane preview card with `Edit workout`, `Repeat workout`, and `Delete` at `1440×900`.
- `.shots/HV-1/active-workout-guard-390x844.png` — Disabled `Repeat workout` with `"Finish or discard the workout in progress first."` and `Resume workout` link on iPhone `390×844`.
- `.shots/HV-1/active-workout-guard-1440x900.png` — Disabled `Repeat workout` and guard copy + `Resume workout` link under the summary line in the desktop history preview card at `1440×900`.
- `.shots/HV-1/times-dialog-completed-390x844.png` — `Edit times` sheet on a completed workout across midnight (`Ends the next day`, `Duration 55 min`) at `390×844`.
- `.shots/HV-1/times-dialog-completed-1440x900.png` — `Edit times` centered modal dialog on a completed workout across midnight at `1440×900`.
- `.shots/HV-1/times-dialog-active-390x844.png` — `Edit times` sheet (`Start time` only) on an active workout at `390×844`.
- `.shots/HV-1/times-dialog-active-1440x900.png` — `Edit times` centered modal dialog (`Start time` only) on an active workout at `1440×900`.

## `ui/` candidates, core proposals & deviations

- **`ui/` candidates:** None (uses existing `Button`, `Sheet`, `TextField`, and `Toast` primitives).
- **Core proposals:** None.
- **ADR / ARCHITECTURE / D1 deviations:** None.

## Open issues & recommended follow-ups

- **Open issues:** None.
- **Follow-ups:**
  1. When `B8` merges into `Kav1n/feat-fitness-nutrition-app`, merge `origin/Kav1n/feat-fitness-nutrition-app` into `Kav1n/hv1-repeat-times` and re-run targeted checks + `npm run check:bundle`.
  2. Include native iOS `type="date"` / `type="time"` wheel picker behaviour inside `WorkoutTimesDialog` (standalone Home Screen mode) in the K5 real-iPhone check.

---

## Fix round 1

Addresses every actionable finding from `docs/notes/HV-1-review.md` (`origin/Kav1n/hv1-review` at `781d253`):

1. **Issue 1 (MAJOR — `e2e/training-logger.spec.ts` `[TR-9]` locator collision):**
   - Scoped the `Save as new routine`, `Routine saved`, and `Done` locators at `e2e/training-logger.spec.ts:602-605` to `page.getByRole('dialog', { name: 'Workout complete' })` so they do not match the inert completed-logger page's bottom actions behind the modal.
   - Searched all `e2e/*.spec.ts` for any other locators that could match HV-1's controls (`"Save as new routine"`, `"Routine saved"`, `"Repeat workout"`, `"Edit times"`, `"Resume workout"`, `"Finish or discard the workout in progress first."`): `e2e/training-share.spec.ts` and `e2e/training-deload.spec.ts` already scope `FinishSummarySheet` actions to `page.getByRole('dialog')`, and no other spec in `e2e/` touches completed `/train/workout/$id` actions or `/train/history` preview actions.
2. **Issue 2 (MINOR — DST fall-back ambiguous repeated hour in `Edit times`):**
   - Updated `resolveCompletedWorkoutTimes` and `resolveActiveWorkoutTimes` in `apps/web/src/features/training/history/workoutTimes.ts` (and passed `originalStartedAt` / `originalEndedAt` from `WorkoutTimesDialog.tsx` for both live `Duration` and `Save`) so any field whose draft date and normalized `HH:MM` equal its prefilled strings preserves its original epoch untouched. Updated `handleSaveWorkoutTimes` in `WorkoutLoggerPage.tsx` to skip `updateWorkout` when `day`, `startedAt`, and `endedAt` are unchanged. Documented the first-occurrence rule for edited times in the ambiguous hour in code comments.
   - Added `apps/web/src/features/training/history/hv1-dst.test.tsx` (`process.env.TZ = 'America/Los_Angeles'` set in `beforeAll` and restored in `afterAll`) covering: unchanged `Save` on `2026-11-01` `01:30–02:10 PST` (`09:30Z–10:10Z`, live `Duration` `40 min`, `hlc` unchanged); end-only edit (`02:10` → `02:25`, `startedAt` and `fieldHlc['g:placement']` unchanged, `55 min`); active workout unchanged `Save` in the repeated hour; fall-back `01:00–03:00` on `2026-11-01` (`3 h`); and spring-forward `01:30–03:30` on `2026-03-08` (`1 h`).
3. **Issue 3 (MINOR — `restSec` `0` vs `null` test coverage):**
   - Pinned `restSec: 0` (Off) vs `restSec: null` (Use default) in `apps/web/src/features/training/history/hv1-unit.test.ts` (`buildRepeatedWorkout`) and in `apps/web/src/features/training/logger/hv1-integration.test.tsx` (routine saved via past-workout `Save as new routine`: `[0, null]`).
4. **Issue 4 (MINOR — Non-UTC `timezoneId` E2E test for midnight-crossing `Edit times`):**
   - Added `[TR-13] America/Los_Angeles overnight Edit times shows Ends the next day, rolls end to next day, and writes local start date as day` (`test.use({ timezoneId: 'America/Los_Angeles' })`) in `e2e/training-repeat-times.spec.ts`, verifying `2026-12-02 23:40 PST` (`2026-12-03T07:40Z`) → `00:30 PST` next day (`2026-12-03T08:30Z`) shows `"Ends the next day"` + `50 min` and writes `day: '2026-12-02'` (local start date, not UTC `'2026-12-03'`).
5. **Issue 5 (NIT — `HistoryPage.tsx` preview card comment):**
   - Added a comment above `<section data-ui="card">` in `apps/web/src/features/training/history/HistoryPage.tsx` noting that it mirrors `ui/Card` because `Card`'s header cannot wrap three buttons yet, and should switch back to `Card` once `Card` supports a wrapping header (UI-refresh task).
   - Issues 6, 7, and 8 required no code changes.

### Files changed in Fix round 1
- `apps/web/src/features/training/history/workoutTimes.ts`
- `apps/web/src/features/training/logger/WorkoutTimesDialog.tsx`
- `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx`
- `apps/web/src/features/training/history/HistoryPage.tsx`
- `apps/web/src/features/training/history/hv1-dst.test.tsx` (new)
- `apps/web/src/features/training/history/hv1-unit.test.ts`
- `apps/web/src/features/training/logger/hv1-integration.test.tsx`
- `e2e/training-logger.spec.ts`
- `e2e/training-repeat-times.spec.ts`
- `docs/notes/HV-1.md`

### Fix round 1 checks and results
- `npx prettier --check` (all changed files): **PASS**
- `npm run lint:changed`: **PASS** (0 errors, 0 warnings)
- `npm run typecheck`: **PASS**
- `npx vitest run apps/web/src/features/training/history/hv1-unit.test.ts apps/web/src/features/training/logger/hv1-integration.test.tsx apps/web/src/features/training/history/hv1-dst.test.tsx`: **PASS** (**21/21** in default TZ `UTC`)
- `TZ=America/Los_Angeles npx vitest run ...`: **PASS** (**21/21**)
- `TZ=Asia/Kolkata npx vitest run ...`: **PASS** (**21/21**)
- `npm run build && npm run check:bundle`: **PASS** (**`185.00 KB` gzip** initial route, `536.37 KB` raw, `0.08 KB` preload — `−0.01 KB` vs `185.01 KB` base)
- `timeout 900 npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1`: **PASS** (**5/5** in 22.9 s)
- `timeout 900 npx playwright test e2e/training-repeat-times.spec.ts --project=desktop-chromium --workers=1`: **PASS** (**4/4** in 24.6 s)
- `nice -n 10 timeout 1200 npx playwright test e2e/training-repeat-times.spec.ts --project=iphone-webkit --workers=1`: **PASS** (**4/4** in 43.7 s)
