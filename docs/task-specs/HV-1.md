# HV-1 — Training: repeat a past workout and edit workout times

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover). `AGENTS.md` and this spec win where they differ from those two files.
- Model: gemini-4-carbon-high (reviewer: claude-sonnet-5-5-high).
- Worktree: `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/hv1-repeat-times`, branch `Kav1n/hv1-repeat-times`
  (child of `Kav1n/feat-fitness-nutrition-app`); commit there and push the branch. E2E port 4965.
- Environment: the Linux build server. Use the bash lines in `AGENTS.md` (Environment, Linux build server), not the
  PowerShell lines in `_build-common.md`. Follow the server CPU rules and the kill rule there.
- Setup: `npm ci`, then `npm run data:ensure` (fixture data bundles, `docs/notes/B2.md`).
- Depends on B6a, B6b-1 and B6b-2 (all merged into your base). Runs next to HV-2 (rest control and routine estimate),
  which owns `ExerciseSlotCard.tsx`, `routines/` and `components/RestPresetControl.tsx`: don't touch those.
- Area: `apps/web/src/features/training/` (`history/`, `logger/`, `actions.ts`).
- Source: Kavin's picks #2 and #4 in `docs/research/hevy-features.md` (2026-12-08): both ship before the first deploy.

## Goal
Two Hevy-style conveniences for the training log, both offline, with no schema change and nothing added to the
initial route: start a new workout that **repeats a past workout** (`TR-12`), and **fix a workout's start and end
time** afterwards (`TR-13`), for example after forgetting to tap Finish.

## Read
- `docs/research/hevy-features.md`: Executive summary and candidates 2 and 4.
- PRD §6.6 TR-3, TR-8, TR-9, TR-10, TR-12 and TR-13. `docs/design/screens/train.md` Route 2 (logger, past workout
  view, read-only state) and Route 3 (history); `components.md` (Dialog, Sheet, TextField, Button); `content.md` §§1–3.
- ARCHITECTURE §4.9 `workouts`: `day`, `startedAt`, `endedAt`, `status`; the invariants (active ⇒ `endedAt` null,
  completed ⇒ `endedAt` set, `programId` null ⇔ `programDayIndex` null) and the write groups `g:placement`
  (`day`, `startedAt`), `g:lifecycle` (`status`, `endedAt`) and `g:source` (`routineId`, `programId`,
  `programDayIndex`).
- Code you build on:
  - `features/training/actions.ts`: `startEmptyWorkout` (copies the latest trend body weight; reuse that read),
    `listActiveWorkouts`;
  - `progression/useReadinessStart.tsx`: `startWithReadiness({ workoutLabel, opener, onStart(readiness) })`; resume
    paths never call it;
  - `sizeGuards.ts`: `checkWorkoutSize(candidate)`;
  - `logger/saveAsRoutine.ts`: `buildRoutineDraftFromWorkout` (a similar set → planned-set mapping),
    `canSaveWorkoutAsRoutine`, `saveWorkoutAsRoutine`;
  - `logger/prefill.ts`: how the logger prefills rows from `slot.target.sets` (a null suggestion uses `planned.load`
    and `planned.reps.min`, and RPE = 10 − RIR);
  - `history/HistoryPage.tsx` (desktop preview card: `Edit workout`, `Delete`; phones open the logger instead);
  - `logger/WorkoutLoggerPage.tsx` (header readout, bottom actions, `updateWorkout`, `isReadOnlyRecord`);
  - `features/body/MetricSheet.tsx` (date and time `TextField`s).

## Deliverables
All paths under `apps/web/src/features/training/` unless stated.

1. **Repeat a past workout (`TR-12`, Must)** (`history/repeat.ts` new, plus the entry points below):
   - A pure `buildRepeatedWorkout(source, sets, { now, readiness, bodyweight })` returns a `PutInput<'workouts'>` for a
     new `active` workout. **Decision (coordinator):**
     - copied: `name`; each slot's `exerciseId`, `supersetGroup`, `restSec` and `notes`, in the source order;
     - new: `id` and every slot `key` (`crypto.randomUUID()`), `day` and `startedAt` from `now`, `endedAt` null;
     - cleared: `routineId`, `programId` and `programDayIndex` null, `isDeload` false, `gymAdapt` null, workout
       `notes` `''`; `readiness` from the readiness prompt; `bodyweight` from the latest trend weight, as
       `startEmptyWorkout` does;
     - `target.suggestion` null. `target.sets` = that slot's completed (`completedAt` set), non-deleted sets in
       `order`, **warm-ups kept**, capped at `PLANNED_SETS_MAX` (20), each mapped to a `PlannedSet`: `kind`;
       `reps` `{ min: r, max: r }` (null when the set has no reps); `load` = `weight`; `rir` = `rir`, or `10 − rpe`
       when only RPE was logged, else null; `durationSec`; `distance`, with a logged distance of 0 mapped to null
       (a planned distance must be greater than 0). A slot with no completed sets keeps the source slot's
       `target.sets`.
   - `repeatWorkout(...)` (in `history/repeat.ts` or additively in `actions.ts`) runs `checkWorkoutSize` on the
     candidate and never writes when it fails: show the guard's reason in an error toast. Otherwise it `put`s the
     workout and the page navigates to `/train/workout/$id` of the new workout.
   - Start it through `startWithReadiness` with the source name as `workoutLabel`, so the readiness check-in applies
     when it is on (TR-10).
   - **Entry points:** a **`Repeat workout`** button on a completed workout in the logger (all sizes, in the bottom
     actions area) and in the header actions of the desktop history preview card, before `Delete`. Hide it on
     read-only (newer-version) workouts. Use `isDisabled` while it runs (K33).
   - **A workout is already active:** the button is disabled, and visible text next to it says
     `"Finish or discard the workout in progress first."` with a **`Resume workout`** link to that workout (in the
     preview card, under the summary line). Never start a second active workout from Repeat.
   - **Save as new routine on past workouts:** add B6a's `"Save as new routine"` action (the same
     `canSaveWorkoutAsRoutine` guard, `saveWorkoutAsRoutine` and confirmation as `FinishSummarySheet.tsx`) next to
     `Repeat workout` on a completed workout in the logger (research candidate 2 includes it). In
     `buildRoutineDraftFromWorkout`, map a logged distance of 0 to null for the same reason as above.

2. **Edit workout times (`TR-13`, Must)** (`logger/WorkoutTimesDialog.tsx` and `history/workoutTimes.ts` new, plus a
   trigger in `WorkoutLoggerPage.tsx`):
   - An **`Edit times`** button (clock icon, 44×44 px target) in the logger's bottom actions row, next to
     `Add exercise`, for active and completed workouts; hidden on read-only workouts. It opens a U1 `Dialog` (a
     `Sheet` on phones if that is the logger's pattern); focus returns to the button on close.
   - **Completed workout:** fields `Date`, `Start time` and `End time` (`TextField` `type="date"` / `type="time"`,
     as `MetricSheet.tsx`), pre-filled in local time, and a live `Duration` line formatted with
     `formatDuration(sec, 'summary')`. When the end time is earlier than the start time, the end falls on the next
     day and the hint `"Ends the next day"` shows. An end time equal to the start time is invalid. Save writes
     `startedAt`, `endedAt` and `day` = the local date of the start (the history list moves the workout).
   - **Active workout:** a `Start time` field only, on the workout's `day`; Save writes `startedAt` and the elapsed
     readout follows.
   - A pure `validateWorkoutTimes({ startedAt, endedAt, now })` (in `history/workoutTimes.ts`) returns the first
     problem or ok: start ≤ now + 1 min (`"The start can't be in the future."`); end > start
     (`"The end must be after the start."`); end ≤ now + 1 min (`"The end can't be in the future."`); duration
     ≤ 24 h. Show the message inline, tied to its field with `aria-describedby`, and keep Save disabled while invalid.
   - Build epoch times from the local date and time (`new Date(y, m − 1, d, hh, mm)`), never from UTC strings; no new
     date library.
   - Write with the page's `updateWorkout` (the `g:placement` group, plus `g:lifecycle` for a completed workout).
     Set `completedAt` values stay as they are. After saving, a toast `"Workout times updated"` offers **Undo** for at
     least 5 s, writing back the previous `day`, `startedAt` and `endedAt`.

3. **Copy:** keep every new user-visible string in a new `history/copy.ts` (the logger dialog imports it) and list
   them in `docs/notes/HV-1.md` under `"Copy for content.md"`.

## Tests
Everything in `_feature-common.md`, except as below, plus:
- **Unit (Vitest):** `buildRepeatedWorkout` (warm-ups kept; deleted and uncompleted sets skipped; `order` respected;
  reps, RIR from RPE, distance 0 → null; the 20-set cap; a slot without completed sets keeps its source targets; new
  unique keys; copied and cleared fields; readiness and body weight passed through); `repeatWorkout` blocked by
  `checkWorkoutSize` without a write; `validateWorkoutTimes` (each rule and its boundary, including the 1-minute
  allowance); the next-day end rule and the `day` written for a start just before midnight.
- **Integration (Vitest + `fake-indexeddb` + Testing Library):** Repeat from a completed workout writes the expected
  record and navigates; the active-workout guard (text and `Resume workout` link); `WorkoutTimesDialog` for completed
  and active workouts (live duration, inline errors, Save disabled while invalid, focus return) and Undo restoring
  the previous times; `Save as new routine` on a past workout.
- **E2E (Playwright), new `e2e/training-repeat-times.spec.ts`:** `[TR-12]` repeat from the desktop history preview
  (1440×900) and from the logger's past-workout view (390×844): the new active workout has the same exercises and its
  planned rows show the past loads and reps, warm-ups included; with the readiness check-in on, the prompt appears
  first; with a workout active, the guard text and `Resume workout` link show. `[TR-13]` change a completed workout's
  date and times across midnight and see the new day and duration in history; a future end time shows its error;
  change an active workout's start time and see the elapsed readout change; Undo restores the times. Keyboard
  checks and `expectNoAxeViolations` with the dialog open.
- **Do not run `npm run ci`, full E2E or coverage runs.** Run targeted checks only, as `AGENTS.md` says:
  `npx prettier --check` on your files, `npm run lint:changed`, `npm run typecheck`, the Vitest files you touch or
  add, `npm run build` then `npm run check:bundle`, and your E2E spec alone on `--project=desktop-chromium` and
  `--project=iphone-webkit` with `--workers=1` (WebKit under `nice -n 10`), each under `timeout`. The coordinator's
  batch CI through the shared queue runs everything, on all three projects, at the merge gate.
- **Bundle:** the initial-route gzip may grow by at most 0.05 KB over your base (185.01 KB at `d65b64a`; measure
  again after each integration merge). Everything here loads with the lazy training routes.

## Allowed paths
- New files in `apps/web/src/features/training/history/` and `apps/web/src/features/training/logger/` (with tests).
- Additive edits to `apps/web/src/features/training/actions.ts`.
- Small edits, each listed in `docs/notes/HV-1.md`, to `history/HistoryPage.tsx` (Repeat and the guard in the preview
  card), `logger/WorkoutLoggerPage.tsx` (the bottom actions: Repeat, Save as new routine, Edit times; the dialog
  mount) and `logger/saveAsRoutine.ts` (the distance mapping).
- `e2e/training-repeat-times.spec.ts` (new).
- `docs/notes/HV-1.md`, and the shared files in `docs/task-specs/_feature-common.md`.
- Not allowed: `packages/core`, `ui/`, `app/`, `db/`, `routines/`, `components/`, `logger/ExerciseSlotCard.tsx`,
  `routines/RoutineEditorView.tsx`, root configs, `package.json` / `package-lock.json`.
