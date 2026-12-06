# B6b-1-review — Independent review of task B6b-1 (routines, programs, schedule and progression)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: B6b-1 (`docs/task-specs/B6b-1.md`), author **gemini-4-neon**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b6b1-programs` (branch `Kav1n/b6b1-programs`).
- Output: `docs/notes/B6b-1-review.md`, committed alone as `docs(notes): B6b-1 review`.
- Extra reading: PRD §6.1 ON-3, §6.2 TD-1, TD-2, §6.7 PG-1–PG-4, PG-6, PG-7; `docs/design/screens/train.md` Routes
  1, 2, 4 and 5 and `screens/onboarding.md` Route 2; `docs/KNOWN_ISSUES.md` K15, K17; `docs/research/science.md`
  §§10, 11 and 13; `docs/notes/B6a.md` (D20 `worstCaseWorkoutBytes`, prefill and hub seams) and `docs/notes/B7a.md`
  (`onboardingSteps`).

## Focus items (in addition to the common checks)
1. **Onboarding `program` step (ON-3).** It is one registration line through B7a's `onboardingSteps` and lists the
   five templates with Route 2 copy plus **Use this program** and **Not now**. Pick `fullBody3`: routines and an
   active program with `startDay` today are written in one `putMany` when the summary is saved (inside B7a's
   transaction if its slot API offers one; say which). **Not now**, or leaving before the summary save, writes no
   routine or program. Do the step by keyboard only; afterwards `/train` shows Up next.
2. **5/3/1 and GZCLP numbers.** Hand-check: Training Maxes must be positive (try `0`, `-5`, `1,5` in `de-DE`); Weeks
   1–3 are 65/75/85, 70/80/90 and 75/85/95 % and Week 4 40/50/60 %, rounded with `roundLoadDownOnTie`; a completed
   non-deload cycle adds +2.5 kg/5 lb upper and +5 kg/10 lb lower, capped at +10 % (a 30 kg lower TM gains at most
   3 kg). GZCLP: T1 5×3+ → 6×2+ → 10×1+ → 85 % reset; T2 3×10 → 3×8 → 3×6 → reset + increment; T3 `double` 3×15.
   Deload sessions advance neither scheme.
3. **Templates and programs.** Every exercise ID in the five `PROGRAM_TEMPLATES` is in
   `tools/data/fixtures/select.json`; default weekdays are Mon–Sat (`ppl6`), Mon/Tue/Thu/Fri (`upperLower4`) and
   Mon/Wed/Fri (`fullBody3`). Activating a program sets `{active: false, endedDay: today}` on the old one, so at most
   one is active. `routineIds` stops at 14. `deloadEveryWeeks` offers `null`, 4, 5 or 6; a synced `8` shows "Every 8
   weeks" and survives an unrelated edit and Save. Say what an unknown `?template=` does on `programs/new`.
4. **Routine size guard (K17).** Every growing edit and Save checks both `canonicalByteLength(stampedRoutine)` and
   B6a's `worstCaseWorkoutBytes` against 40,960; `routines/` has no second worst-case implementation (grep). In the
   UI, with 30 slots and 500-character slot notes, the unit test's `n` sets per slot pass and `n + 1` is disabled with
   "This routine would exceed the 40 KB workout sync limit. …"; the 31st slot and 21st set show their copy; nothing is
   written and no `put` fails. The unit test also asserts that 30 slots × 2 sets pass (B6b-1.md:165–167; the editor
   stops at `ROUTINE_EXERCISES_MAX` = 30). A `v: 2` routine is read-only, but **Start** works.
5. **Routine editor.** Folder chips list only non-empty folders of active routines (archive the last routine in a
   folder: its chip goes); rename and move are one `putMany` with Undo; **Duplicate** makes new ids; cards say
   **Resume** while a workout is active; progression defaults to `'double'`. With `effort: 'rpe'`, RPE 8 stores
   `rir: 2`, and switching to RIR shows 2. `distanceTime` sets take a positive distance in m, km or mi (0 is refused).
6. **Weekday schedule.** `programDayIndex` counts scheduled weekdays in `[startDay, D)` and picks
   `routineIds[index % length]`. Try a start on a non-scheduled day, a rest day showing "Up next · Thu", starting that
   workout early (it gets Thursday's index), a skipped scheduled day (it keeps its index and Up next moves on), a
   future `startDay` ("Starts <date>"), a DST week and the 100,000 clamp. `programId` and
   `programDayIndex` are both set or both `null`; an ad-hoc workout has both `null`.
7. **Rotation and Skip day.** `rotationCursor` advances on completion and on **Skip day**; desktop `[Skip]` has the
   accessible name "Skip day". The toast reads "Skipped <name> for today — you can start it any time." with Undo
   (cursor and `skippedDays` restored) and a polite announcement, and no screen has streak or guilt copy. Seed
   `skippedDays` older than 90 days: the next write prunes them. No new `localStorage` key, U1's `DeviceKey` union is
   unchanged, and the note records the `schemeState` merge-unit risk for KNOWN_ISSUES.
8. **1-tap start.** From Today's training card and the `Start workout` quick action, today's scheduled routine starts
   in 1 tap (count it) with `routineId`, `programId` and `programDayIndex` set. With no program, the hub shows
   "Choose a starter program".
9. **Progression prefill.** `target.sets` snapshots `slot.sets`; `target.suggestion` comes from core `progression`
   (or `schemes.ts`) over completed workouts only, oldest first (an in-progress or discarded workout changes nothing).
   Per-hand dumbbells: with `settings.equipment.dumbbells` set, the suggestion steps to the next available per-hand
   load and is never doubled. Ad-hoc exercises fall back to the last session. `rpeBackoff` changes the remaining
   working rows after a logged top-set RPE only when `rule === 'rpe'`.
10. **Manual pause.** Pause and Resume in exercise preferences write `pausedReason: 'manual'` and `null` in the
    `g:pause` group; while paused, `progression` gets `paused: true`. Check the change stays in B6a's preferences
    component or a new `progression/` component, as Allowed paths says.
11. **Reason copy.** Seed each of the nine codes and compare the line word for word with the spec, with `{delta}`
    (suggestion minus the last top working load, via `lib/format.ts`) in kg, lb and `de-DE`. `'futureHeuristicV2'`
    shows "Suggested target: {load} × {reps}" and a `null` suggestion "Suggested from your training history"; never a
    raw code or a crash. `{rpe}` is `10 - rir` of the slot's first `kind: 'working'` `PlannedSet` (B6b-1.md:144–145),
    the same value passed to core `progression` as `targetRpe`; nothing reads a `progression.targetRpe` field (grep).
    A `rule: 'rpe'` slot with history and `rir: 2` reads "Matched to target RPE 8 from recent e1RM (…)"; with
    `rir: null` core gets `targetRpe: null` and returns `null`, so the line is "Suggested from your training history",
    never "RPE NaN". The formatter is exported for B6b-2.
