VERDICT: FIX NEEDED

# B6b-1 review (routines, programs, schedule, onboarding program step, Adapt for gym)

Reviewer: independent (different model family from the author). Branch `Kav1n/b6b1-review`, reviewed HEAD `bbb69cb`, diff base `2fc94e0` (`git diff 2fc94e0...HEAD`, 8 commits, 43 files, +12.7k lines). B6a's code and its later fix round are out of scope.

## CI statement

**I skipped the full CI.** The author's final gate (heavy.sh ticket 48) is queued on the same app code as `bbb69cb` (the HEAD only adds the note), and the coordinator's batch CI gates the merge. Instead I ran, outside the queue, on `bbb69cb`:

| Check | Result |
|---|---|
| `LINT_BASE=2fc94e0 npm run lint:changed` (42 files) | exit 0 |
| `npm run typecheck` (all workspaces) | exit 0 |
| `npm run data:ensure`, `npm run build`, `npm run check:bundle` | exit 0. Initial route 190.42 KB gzip (note says 190.40 KB; 9.58 KB headroom to 200). The +0.93 KB claim over `2fc94e0` is plausible; I did not rebuild `2fc94e0` (**unverified** delta, total verified). |
| Vitest from the repo root, changed-file suites (programs, onboarding, training-core/ui/logger/fixround): 11 files | 138 / 138 pass. Note: `b6b1-unit.test.ts` and `b6b1-integration.test.tsx` read `tools/data/fixtures/exercises.json` relative to `process.cwd()`, so they fail with ENOENT when run from `apps/web/`. They pass from the repo root (what `npm test` does), so this is not a defect, but see issue 12. |
| `e2e/training-routines.spec.ts`, desktop-chromium | 2 / 2 pass |
| `e2e/training-programs.spec.ts`, desktop-chromium | 5 / 5 pass |
| `e2e/onboarding-flow.spec.ts`, desktop-chromium | 9 / 9 pass |
| `e2e/training-programs.spec.ts`, iphone-webkit | 5 / 5 pass |
| `e2e/training-routines.spec.ts`, iphone-webkit | 2 / 2 pass |

Probe of the 5/3/1 math (Node, real `schemes.ts`, kg TM 85): Week 1 `55 / 62.5 / 72.5`, Week 2 `60 / 67.5 / 77.5`, Week 3 `62.5 / 72.5 / 80`, Week 4 `35 / 42.5 / 50`; lb TM 225 Week 1 `145 / 170 / 190`; TM 30 kg lower lift gains +3 kg (10% cap), TM 20 kg upper gains +2 kg (cap beats +2.5). Every value matches the spec percentages and `roundLoadDownOnTie` (63.75 → 62.5 at the tie).

Real iPhone, Safari behaviour beyond Playwright WebKit: **unverified** (always).

## Issues (most severe first)

### 1. [major] Program Training Max / GZCLP loads keep their stored unit, while the editor labels, and onboarding writes, use another one

`programs/ProgramDetailPage.tsx` `init531DraftTexts` / `initGzclpDraftTexts` (≈L90–120) print `tms.squat.value` raw, the card title says `Training Maxes (${massUnit})` (≈L593), and `parse531Scheme` / `parseGzclpScheme` (≈L255–300) save the typed number with the **stored** unit (`existing531?.trainingMaxes[lift].unit ?? massUnit`). Two ways to reach it:

- **Onboarding (the common one).** `programs/onboarding.ts:commitOnboardingProgram` (L182–204) builds the program with `massUnit: settings.units.mass` read from IndexedDB. The top-bar **Skip** works on the Units step and does not call `saveUnits` (`OnboardingPage.tsx` `skip`, L283–300, only `Next` saves). An en-US user (draft default `lb`) who skips Units and then taps `Use this program` with 5/3/1 or GZCLP gets a program whose TMs / starting loads are the kg defaults (85 / 60 / 100 / 42.5 kg), while `finishOnboarding` then stores `units.mass = 'lb'` (`finish.ts:176`). Their main lifts round in kg steps (`roundUnitLoad(..., 'kg')`) and show as odd lb values.
- **Unit change later.** Change mass unit kg → lb in Settings after creating a 5/3/1 program, open the program, and the editor shows `85` under a `(lb)` heading. Editing it to `185` saves 185 **kg**.

Evidence: code read of the three places above; the existing E2E `an en-US run that skips Units…` actually clicks `Next` on Units, so it does not exercise the skip path. I did not drive the skip path in a browser.

Fix: have `commit` use the draft's units (the `finish` slot hook could pass `draft.units`, or `finishOnboarding` could write the units before it calls `commit`), and in the program editor convert the stored TMs / loads to `massUnit` when showing them and save them in `massUnit` (or label the field with the stored unit). Doesn't change a B6b-2 seam (`program.schemeState` shape stays the same).

### 2. [major] Up next / Today card never knows the scheduled workout is already done

`programs/schedule.ts` `resolveUpNext(program, today)` takes no workout history; `TrainHubProgramSections.tsx` `HubUpNextSection` and `today/TrainingTodayCard.tsx` call it with only the program. For a `weekdays` program, finishing today's Upper A leaves the hub card on `Up next · Upper A … Start Upper A` for the rest of the day, and a second tap starts a second workout stamped with the same `programDayIndex` (for `gzclp` it advances the stages a second time through `advanceProgramOnWorkoutFinish`, and a `rotation` program's cursor moves again). `screens/train.md` defines no "done today" state, so this is a design gap rather than a spec miss, but it is the first thing every user sees after every program workout. No test covers it.

Fix: pass today's completed program workouts (or `lastCompletedDay`) into `resolveUpNext` and move to the next scheduled day (`Up next · Thu`), the way `skippedToday` does; or show a calm "Done today" card with `Start another`. Resolving it adds a parameter to `resolveUpNext` only; B6b-2 does not call it today, so no seam breaks (**unverified** against B6b-2's branch, which I did not read).

### 3. [minor] `handleFinish` can lose the program advance and never show the summary

`logger/WorkoutLoggerPage.tsx:566-575`: `finishWorkout(workout)` then `await advanceProgramOnWorkoutFinish(...)` then `setFinishedSnapshot`. The two writes are separate transactions. If the second throws (or the tab dies between them), the workout is completed, the rotation cursor / TM / GZCLP advance is lost for good (nothing retries), and the summary sheet never opens (the user sees the write-error toast for a workout that did save). Also `buildRotationAdvanceSchemeState` does `cursor + 1` (not `programDayIndex + 1`), so finishing a workout that was started before a Skip day, or an older started-early workout, double-advances.

Fix: put the advance in a `try` of its own after `setFinishedSnapshot`/`setSummaryOpen` (a toast on failure is enough), and set the rotation cursor from `workout.programDayIndex + 1`. Do both in `programs/actions.ts`; `advanceProgramOnWorkoutFinish` stays the entry point so B6b-2 is unaffected.

### 4. [minor] GZCLP / 5/3/1 tiers are positional

`progression/engine.ts` (≈L273–278) and `programs/actions.ts` (≈L542–547) take slot 0 as T1 and slot 1 as T2 (5/3/1 uses slot 0 only) of the **workout**, not of the routine. Reordering slots in the routine editor, or an `Adapt for <gym>` that leaves out the T1 slot (the T2 lift then moves to index 0), silently gives the wrong tier prescription and wrong stage advance. Low likelihood (the GZCLP / 5/3/1 templates need a barbell, rack and bench), but the failure is silent and wrong loads.

Fix: key tier by the slot's `notes`/`key` captured at program creation, or at least skip the scheme when `mainLiftForExerciseId(slot 0)` is null instead of shifting.

### 5. [minor] Desktop "My Routines" quick-start has no error handling

`TrainHubProgramSections.tsx` `HubDesktopRoutinesSection.handleStart` (L286–303) uses `try/finally` with no `catch`, and its `StartRoutineSheet` gets no `onError`. `startWorkoutFromRoutine` throws a plain `Error` when the K17 size check fails (`actions.ts`), so a failure is an unhandled rejection and the user sees nothing. Every other caller (Routines, Routine detail, Up next, Today card) toasts. Same missing `catch` on `handleSkipDay` in `HubUpNextSection` (L108–128) and `TrainingTodayCard` (≈L158). Also the global `training.startWorkout` quick action (`index.ts:47`) has no `catch` around `startOrResumeScheduledWorkout`.

Fix: add the toast `catch` as the other callers do.

### 6. [minor] Onboarding commits made-up Training Maxes with no disclosure

At `4 days · Experienced` the recommended template is 5/3/1 and `Use this program` commits `default531TrainingMaxes` (squat 85 kg, bench 60, deadlift 100, OHP 42.5) without telling the user; the spec asks 5/3/1 to "collect" TMs. `ProgramOnboardingStep.tsx` shows no line about it, and the hub has no "set your Training Maxes" prompt, so the first session is prescribed from placeholder numbers for a lifter who may squat 180 kg. The direction (too light) is safe, but it is silent.

Fix: one calm line on the recommended card for 5/3/1 / GZCLP ("Starts from default Training Maxes — set yours in the program"), or a notice on Up next until the TMs are saved once.

### 7. [nit] `formatSuggestionReason` formats `{delta}` itself

`progression/copy.ts`: delta is built as `` `${n} ${massUnit}` `` instead of going through `lib/format`; in de-DE the decimal separator will be `.`. The reason strings otherwise match the spec; `rir: null` gives "Suggested from your training history" (no "RPE NaN").

### 8. [nit] Note lists a copy string that is not in the code

`docs/notes/B6b-1.md` "Copy for content.md" includes `"No history yet — pick a comfortable starting weight."` for a null suggestion; it is not in `apps/web/src` (grep empty). The null path shows "Suggested from your training history". Remove the line from the note before A1x folds it into `content.md`.

### 9. [nit] 5/3/1 Week 4 deload uses the already-raised TM

TMs rise when the last Week-3 lift completes, so Week 4 is computed from the new TM. That matches "per completed non-deload cycle" in the spec, so it is a note for the user guide, not a defect.

### 10. [nit] `programs` count on the hub includes ended programs

`hub/TrainHubPage.tsx` `QuickAccessSection` counts `usePrograms()` entries, so "N programs" includes ended ones. Minor copy accuracy only.

### 11. [minor, process] `programs.schemeState` merge-unit risk: acceptable for v1, needs a KNOWN_ISSUES entry

I looked at it as asked. `skippedDays`, `rotationCursor`, `hiddenGymNotices`, the 5/3/1 and GZCLP state and (later) B6b-2's `deloadDismissedUntil` are all one last-write-wins unit. The realistic loss is two devices offline: a Skip day on one and a workout finish (cursor / TM advance) on the other; one write wins. Impact is one lost skip or one lost advance, which the user can redo, and the writes are rare. I judge it **acceptable for v1**. `docs/KNOWN_ISSUES.md` has no entry for it (the diff does not touch it; it is coordinator-owned): please add one next to K15 ("`programs.schemeState` is one merge unit…, accepted for v1"). A per-key split would change the B6b-2 seam (`program.schemeState`) and `programToPutInput`, so it should not be done now.

### 12. [nit] Test fixtures use a `process.cwd()`-relative path

`b6b1-unit.test.ts:89` and `b6b1-integration.test.tsx:84` resolve `tools/data/fixtures/exercises.json` from `process.cwd()`. They only pass from the repo root. Prefer `new URL('../../../../../../tools/data/fixtures/exercises.json', import.meta.url)` (or the repo's existing fixture helper).

## Missing deliverables

None found against `docs/task-specs/B6b-1.md`: five templates, routines CRUD + folders + K17 guard, programs page / detail, weekday + rotation schedule with Skip day + Undo, onboarding `program` step, `Adapt for <gym>` (sheet + program notice), progression prefill + reason banner, manual pause, hub sections, seams. KNOWN_ISSUES entry for `schemeState` missing (issue 11, coordinator-owned).

## `ui/` candidates, core proposals, design deviations

- **`ui/` candidates:** none proposed by the author that I would reject; no new `ui/` primitive was added in the diff (everything reuses `Button`, `Card`, `Sheet`, `SegmentedControl`, `ToggleButton`).
- **Core proposals:** none. `routines/sizeGuard.ts` delegates to B6a's `worstCaseWorkoutBytes`; there is no second size implementation in `routines/` (grep clean).
- **Design deviation:** I agree with the note that there is none, apart from issue 2's missing "done today" state and issue 6's silent defaults, neither of which `screens/train.md` / `onboarding.md` specify.

## Seams for B6b-2

- `EXTRA_HUB_SECTIONS` in `hub/sections.ts`: works as described (sections.ts imports components, the components import only types from sections.ts, so no runtime cycle). B6b-2 can append a descriptor.
- `progression/copy.ts` `formatSuggestionReason`: nine codes + unknown handled, matches the spec strings.
- `startWorkoutFromRoutine` / `startOrResumeScheduledWorkout` / `advanceProgramOnWorkoutFinish` in `programs/actions.ts`: callable as described. Fixes for issues 3 and 5 stay inside `actions.ts` and the callers.
- `program.schemeState` + `programToPutInput`: `programToPutInput` strips envelope fields; B6b-2 must spread the existing `schemeState` (the note says so). See issue 11.
- No fix above changes a B6b-2 seam.

## Checked and fine (F1 pitfalls and focus items)

- **5/3/1 and GZCLP math:** wave percentages, rounding, +10% cap (probe above); GZCLP stage tables, T1 85% reset and T2 reset from `baseLoad` read in `schemes.ts`; deload workouts never advance.
- **Templates:** every template exercise id is in the 22 `TEMPLATE_EXERCISE_IDS` and in the fixture catalog (`collectTemplateExerciseIds` test); default weekdays Mon–Sat / Mon-Tue-Thu-Fri / Mon-Wed-Fri.
- **K17 size guard:** one implementation (B6a's), cap 30 slots / 20 sets, exact `n` / `n+1` byte boundary asserted in `b6b1-unit.test.ts`; editor blocks the 31st exercise (E2E passes).
- **Routine editor:** RPE ↔ RIR conversion `10 − rir`, `v: 2` read-only through `ReadOnlyGuard` with Start still active, folder chips, volume preview.
- **Schedule:** `weekdayProgramDayIndex` O(1) with the 100,000 clamp (DST-safe), `Up next · Thu`, `Starts <date>`, skipped days keep their index, `skippedDays` pruned to 90 days, Undo restores the record in one `put`, no new localStorage key, `DeviceKey` union untouched.
- **1-tap start:** Up next, Today card and the global quick action start without a sheet when the routine fits the active gym; the sheet opens only for unfitting exercises (E2E covers it).
- **Progression prefill:** exposures from completed workouts only; per-hand dumbbell loads use `resolveDumbbellLoadsKg` (never doubled); manual pause lives in the new `ProgressionPauseControl` mounted in `ExerciseDetailView`; `ExerciseSlotCard` diff only adds the banner, the `rpeBackoff` wiring and the pause copy.
- **Single-active-program:** `saveProgramWithSingleActive` and `programTemplateOps` end the old program in the same `putMany`.
- **Onboarding ON-3:** `Not now` / top-bar Skip write no program; with `focus === 'nutrition'` the program step is hidden and a stale slot is dropped; the finish writes settings + routines + program in one `putMany`; `ProgramOnboardingStep` is lazy through `onboardingHost.tsx` (bundle +0.93 KB claim, total 190.42 KB verified). The coordinator-approved edits (`stepList.ts`, `finish.ts`, `OnboardingPage.tsx`, `pages.test.tsx`, `onboarding-flow.spec.ts`, `TrainHubPage.tsx`, `ExerciseDetailView.tsx`) do what the note says and no more.
- **Accessibility / layout:** axe runs inside the new E2E specs (programs, routines, onboarding every step), 320 px reflow on `/train` and `/train/programs/new?template=531`; all pass on desktop-chromium. Screenshots at 390 and 1440 were not reviewed (the author's `.shots/` is not in this worktree): **unverified**.
- **Numbers-light:** the program, routine and Up next screens I read show loads, reps and dates only, no energy or body-weight figures (not driven in a browser with the setting on: **unverified**).
- **Test quality:** the unit and integration suites assert concrete values (loads, indexes, boundaries) rather than just "does not throw"; the gaps are the ones in issues 1 and 2 (no test for the Skip-Units path, none for a repeated start the same day).
