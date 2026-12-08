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

## Re-review 1

VERDICT: FIX NEEDED

All 12 original issues are fixed (11 FIXED, issue 9 and 11 resolved by ruling). One new minor issue (13) is open: a second finish of the same workout is not guarded, and the probe shows it falsely advances a GZCLP stage. The fix is a few lines plus a test. Counts: 0 blocker, 0 major, 1 minor (13), 3 nit (14, 15, 16).

Reviewed at merge `1be1877` (my branch + `Kav1n/b6b1-programs` at `1f8c77d`; the merge was clean, `package-lock.json` unchanged, so no `npm ci`).

### Checks run (worktree `b6b1-review`, port 4945, no full CI, no heavy queue)

| Check | Result |
|---|---|
| `npm run format:check` | exit 0 |
| `LINT_BASE=2fc94e0 npm run lint:changed` (223 files, wider than the author's 42 because the merge brings integration in) | exit 0 |
| `npm run typecheck` (web, core, data, node, sw) | exit 0 |
| `npx vitest run apps/web/src/features/training apps/web/src/features/onboarding` (repo root) | 11 files, **154 / 154** passed (includes `training-fixround.test.tsx`, logger tests, `b6b1-unit` 18, `b6b1-integration` 15, onboarding `pages.test.tsx`) |
| `b6b1-unit.test.ts` + `b6b1-integration.test.tsx` from `apps/web` (issue 12) | 2 files, **33 / 33** passed (was ENOENT in the first review) |
| `npm run build` + `npm run check:bundle` | PASS, **194.90 KB** gzip (561.21 KB raw, 5.10 KB headroom). Matches the author: +0.06 KB over the post-merge 194.84 KB, under the +0.3 KB cap |
| desktop-chromium, one file per run: `training-programs` 6/6, `training-routines` 2/2, `onboarding-flow` 9/9, `training-logger` 5/5 (Previous column / finish / PG-6) | all pass |
| iphone-webkit, one file per run: `training-programs` 6/6, `onboarding-flow` 9/9 | all pass (no timeouts, so no K24 rerun needed) |
| My probes (`/tmp/b6rr/probe`, plus a temporary Vitest probe file, deleted; `git status` clean) | see below |

Probe results:
- `resolve531MainLiftForDay` / `resolveGzclpTierForDay` over days 0-4 with 4 routines: 5/3/1 days give squat, bench, deadlift, ohp; GZCLP days give (T1 squat, T2 bench), (T1 ohp, T2 deadlift), (T1 bench, T2 squat), (T1 deadlift, T2 ohp). These match `templates.ts` (GZCLP Day 1..4 and 5/3/1 Squat/Bench/Deadlift/OHP). Rows, dumbbell bench and a null `programDayIndex` return `null` (no prescription, no advance). Day 4 wraps to day 0.
- `resolveUpNext` (Mon 2026-12-07, weekdays Mon/Wed/Fri): none done -> Mon index 3; completed today for this program -> Wed index 4, `completedToday: true`, `Up next · Wed`; discarded, active, other program, deleted and yesterday's workout do not count. Rotation (cursor 2) keeps cursor 2 with `completedToday: true`.
- `buildRotationAdvanceSchemeState`: `programDayIndex` 3 -> cursor 4; `null` -> cursor+1 (3); `programDayIndex` 2 with cursor already 3 -> 3 (idempotent).
- Double `advanceProgramOnWorkoutFinish` on one finished GZCLP Day 0 workout (5x5 at the T1 squat load 60 kg): first call 60 -> 65 kg stage 0; **second call with the same workout: stage 0 -> 1** (see issue 13).

### The 12 original issues

| # | Sev | Status | Evidence |
|---|---|---|---|
| 1 | major | **FIXED** | Onboarding: `finish.ts` passes `slot.commit(value, { units: draft.units })`; `slots.ts` adds `OnboardingCommitContext`; `programs/onboarding.ts` uses `context?.units?.mass ?? settings.units.mass`. `pages.test.tsx` "en-US lb draft skipping Units + 5/3/1" reads the stored `programs.schemeState` and asserts lb TMs `185 / 135 / 225 / 95`. The E2E "en-US run that skips Units" passes on both projects. Editor: `ProgramDetailPage.tsx` `convertSchemeLoad` (`toKg`/`kgToLb` + `roundUnitLoad`) for the drafts and GZCLP `baseLoad`; `parse531Scheme` / `parseGzclpScheme` save `roundUnitLoad(value, massUnit)` with `unit: massUnit`. Integration test: kg-stored program shows `185 lb`, edits to `190`, saves `190 lb`. Unit switch: `syncKey` now ends in `:${massUnit}`, so the draft re-initializes from the stored record in the new unit. It resets the whole form (same as the existing `existing.hlc` re-sync), so a half-typed value is replaced, not mixed between units. Acceptable. |
| 2 | major | **FIXED** | `schedule.ts:208-301` `resolveUpNext(..., completedWorkouts?)` and `completedToday` (needs `status === 'completed'`, `!deleted`, same `programId`, `day === today`). Weekdays moves to the next unskipped scheduled weekday; rotation keeps the cursor and relies on the advance. Wired in `HubUpNextSection`, `HubDesktopActiveProgramSection` (now takes `ctx`), `TrainingTodayCard.tsx:67-70` (`useCompletedWorkouts`, live), and `startOrResumeScheduledWorkout` (`listAll('workouts')`, so Start does not re-offer the finished day). My probe confirms the discarded, active, deleted, other-program and previous-day cases. E2E "finishing today weekday program workout advances Up next" passes on both projects. The Today card and quick action wiring has no test of its own (nit 15). |
| 3 | minor | **FIXED** | `WorkoutLoggerPage.tsx:571-592`: `finishWorkout` in its own try (return on error), then `setFinishedSnapshot` + `setSummaryOpen(true)`, then the advance in a separate try with an error toast ("Workout saved, but program progress could not update…"). Integration test forces a rejection: summary opens and the toast shows. `buildRotationAdvanceSchemeState(program, day, completedDayIndex?)` uses `programDayIndex + 1`, cursor+1 only when null (probe). No retry path: for rotation the next finish self-heals; for 531/GZCLP a lost advance is lost, but a failure on the second write after a successful first write to the same IndexedDB is very unlikely. Harmless enough. |
| 4 | minor | **FIXED** | `schemes.ts:50-94` `resolve531MainLiftForDay` / `resolveGzclpTierForDay` (tables verified against the templates, see probe). `engine.ts` and `actions.ts:520-600` use them; 531 advance filters sets by matched slot keys; GZCLP uses a `matchedTiers` set (a duplicated exercise cannot advance a tier twice). Unit test (reordered Day 0, Adapt-for-gym without T1 Squat) and integration test (T2 Bench advances +2.5 kg, T1 Squat and T1 Bench untouched) pass. Limit: the tables assume the template routine order (nit 14). |
| 5 | minor | **FIXED** | Toast catches present: `TrainHubProgramSections.tsx` `handleSkipDay` (hub), `handleStart` + `StartRoutineSheet onError` (desktop routines), `TrainingTodayCard.tsx:175-179` `handleSkipDay`, `index.ts` `training.startWorkout` quick action (`pushToast` from `@/ui/Toast`). Read in code; only the `handleFinish` toast has a test (nit 15). |
| 6 | minor | **FIXED** | `copy.ts:300-303` `onboardingDefault531Note` / `onboardingDefaultGzclpNote`; rendered in `ProgramOnboardingStep.tsx` on the recommended card and the other-template rows for 531 / GZCLP. Integration test asserts both render. The note's copy list now includes both strings. |
| 7 | nit | **FIXED** | `copy.ts:51-68` `formatLoadDelta` uses `formatMeasureMass` / `formatMass` from `@/lib/format`. Test: de-DE `All sets hit target — +2,5 kg, aim for 8` passes; `SuggestionBanner` passes `locale` through. |
| 8 | nit | **FIXED** | `grep "No history yet"` finds nothing in `apps/web/src` and only the fix-round line in the note; the copy list line is replaced by `Suggested from your training history` (= `PROGRESSION_FALLBACK_HISTORY_COPY`). |
| 9 | nit | **RESOLVED (ruling)** | No code change by ruling; the note's follow-ups carry the L1 user-guide line (Week 4 deload uses the raised TM). |
| 10 | nit | **FIXED** | `TrainHubPage.tsx:79` counts `p.endedDay === null`; integration test expects `0 programs` after the last program is ended. |
| 11 | process | **RESOLVED (ruling)** | Coordinator's K35, accepted for v1; the note still documents the merge-unit behaviour. |
| 12 | nit | **FIXED** | Both fixture tests resolve the path from `import.meta.dirname`; 33/33 pass from `apps/web`, and from the repo root as part of the 154. |

### Merge check (`5ae9631`)

`git show --remerge-diff 5ae9631` shows one conflict in `ExerciseSlotCard.tsx`, resolved by dropping the markers and B6b-1's duplicate `sortedStored` block while keeping both sides. In the merged file: `sortedStored` (line 274, hoisted), `rpeBackoffLoad` (280, used at 316), the progression prefill, and B6a fix round 3's `reservedPrevIndexByOrder` / `reservedCountByKind` (338-346, used at 420-450) all survive; there are no conflict markers and no duplicate declarations. `training-fixround.test.tsx` and the logger Vitest files pass in the 154, and `e2e/training-logger.spec.ts` (the only logger spec) passes 5/5 on desktop-chromium. Merge is correct.

### B6b-2 seam check (`git diff bbb69cb..1f8c77d`, app code)

- `EXTRA_HUB_SECTIONS` / `hub/sections.ts`: unchanged. `TrainHubSectionDescriptor.Component` already takes `{ ctx }`, so `HubDesktopActiveProgramSection` gaining a required `ctx` prop is compatible with the registry. B6b-2 only breaks if it renders that component directly (it should not).
- `progression/copy.ts`: `formatSuggestionReason` signature unchanged (same options, optional `locale`). `PROGRAM_COPY` gained `onboardingDefault531Note` and `onboardingDefaultGzclpNote` (additive). Output for same-unit deltas is unchanged apart from locale-correct separators.
- `programs/actions.ts`: `startWorkoutFromRoutine`, `advanceProgramOnWorkoutFinish(workout, sets)` keep their signatures; `startOrResumeScheduledWorkout` signature unchanged (now reads all workouts internally).
- `program.schemeState` shape: unchanged (`kind`, `rotationCursor`, `skippedDays`, `531`/`gzclp` state, `hiddenGymNotices`). `rotationCursor` is now set from `programDayIndex + 1`; B6b-2 code that writes the cursor should do the same. `programToPutInput` unchanged.
- Gained optional parameters or fields: `resolveUpNext(..., completedWorkouts?)` and `UpNextResolution.completedToday`; `buildRotationAdvanceSchemeState(..., completedDayIndex?)`; `OnboardingStepSlot.commit(value, context?)`. All optional, so existing callers still compile.
- New exports: `resolve531MainLiftForDay`, `resolveGzclpTierForDay`, `DAY_531_MAIN_LIFTS`, `DAY_GZCLP_TIERS`.
- `ComputeSlotTargetInput.slotIndex` is still required and still passed (`actions.ts:242`) but the engine no longer reads it (nit 16).
- B6b-2 must adapt nothing to compile. Two behaviours to know: Up next on a weekdays program now moves past a day completed today, and 531/GZCLP prescriptions depend on `programDayIndex` being set (a manual start without a program day index gets no scheme prescription).

### New issues

**13. [minor] Finish is not re-entrant: a second finish of the same workout advances the program twice.** `logger/WorkoutLoggerPage.tsx:571-592` (`handleFinish`) has no in-flight guard, and `programs/actions.ts:497-600` (`advanceProgramOnWorkoutFinish`) has no idempotence check. The Finish button (line ~1238) calls `void handleFinish()` and only disappears after the live query shows `completed`, so a double tap or key repeat inside that window runs it twice with the same stale `workout`. Evidence (temporary Vitest probe, deleted): one GZCLP Day 0 workout, 5x5 at the T1 squat load (60 kg); first call 60 -> 65 kg, stage 0; second call with the same workout and sets: stage 0 -> 1 (the sets are judged against the already-raised load, so it counts as a failed session). A 5/3/1 Week 3 repeat after the cycle rolled over would credit a lift to the next cycle. Not introduced by this round, but the re-review brief listed "a second finish cannot advance twice" and it is not true. Suggested fix: a `finishingRef` (or `useRef` boolean) at the top of `handleFinish`, released in a `finally` when the finish fails; add one test that fires `handleFinish` twice and asserts one advance. If a guard in the action is preferred, skip when the stored workout is already `completed` before the call.

**14. [nit] The day-keyed tier tables assume the template routine order, and rotation can regress on an out-of-order finish.** `schemes.ts:50-94`: `resolve*ForDay` map `programDayIndex % routineIds.length` to a fixed lift per day. If a user reorders `routineIds` (the program editor has Move up / Move down) or adds a fifth routine to a 5/3/1 or GZCLP program (probe: 5 routines, day 4 -> `null` for 5/3/1), the prescription and the advance silently stop for the mismatched days; nothing is corrupted. Also, `buildRotationAdvanceSchemeState` sets `programDayIndex + 1`, so finishing an older day after a newer one moves the cursor back (e.g. cursor 5, finishing index 1 gives 2). Both are narrow. Suggested: note both in the user guide, or only move the cursor forward (`Math.max(cursor, dayIndex + 1)`) for rotation.

**15. [nit] Test and note gaps for new branches.** (a) No test drives the Today card or the `training.startWorkout` quick action with a completed workout today (the unit test covers `resolveUpNext`, the E2E covers `/train`). (b) The new toast catches in `TrainHubProgramSections.tsx`, `TrainingTodayCard.tsx` and `index.ts` have no test; only the `handleFinish` toast does. (c) The new error strings (`Workout saved, but program progress could not update…`, `Could not skip day.`, `Could not start workout.`) are inline in components, not in `progression/copy.ts`, and not in the note's "Copy for `content.md`". (d) The note's older "Verification & CI" section still quotes the pre-fix test counts (14/14, 13/13, 18/18); the Fix round 1 section has the right ones.

**16. [nit] `ComputeSlotTargetInput.slotIndex` is now dead.** `progression/engine.ts:229` still requires it and `actions.ts:242` still passes it, but nothing reads it after fix 4. Make it optional or remove it when B6b-2 next touches the engine; no behaviour impact.

## Re-review 2

VERDICT: PASS

Issue 13 (minor) is fixed and issues 14-16 (nit) are resolved as ruled. I found no blocker, major or minor issue. One new nit (17) is open, in the "Finish other" path. Reviewed at merge `0619104` (my branch + `Kav1n/b6b1-programs` at `c1bc18c`; the merge was clean, `package-lock.json` unchanged).

### Checks run (worktree `b6b1-review`, port 4945, no full CI, no heavy queue)

| Check | Result |
|---|---|
| prettier on the code files of `1f8c77d..c1bc18c` plus `docs/notes/B6b-1.md` | exit 0 |
| `npm run lint:changed` (43 files, same as the author) | exit 0 |
| `npm run typecheck` (web, core, data, node, sw) | exit 0 |
| `npx vitest run apps/web/src/features/training apps/web/src/features/onboarding` (repo root) | 11 files, **156 / 156** passed (author's claim confirmed; `b6b1-integration` is now 17) |
| `npm run build` + `npm run check:bundle` | PASS, **194.94 KB** gzip (561.37 KB raw, 5.06 KB headroom); at or under the 195.10 KB cap, matches the author |
| desktop-chromium, one file per run: `training-programs` 6/6, `training-logger` 5/5 | pass |
| iphone-webkit: `training-programs` 6/6 | pass (no timeouts, no K24 rerun) |
| Probe, temporary Vitest file (deleted, `git status` clean), 3 tests | pass (details below) |
| Mutation check on the new tests (temporary edit, restored with `git checkout`) | see issue 15 |

Probe results (issue 13, data layer):
- `finishWorkout` on workout A and `finishActiveWorkout` on an identical workout B, with `syncState.identity` set: both stored rows have the same keys (`hlc`, `fieldHlc`, `updatedAt`, `v` and the rest), both are `completed` with the same `endedAt`, and both outbox rows are `rev: 2`. The helper goes through the same `put` and `runStamped` path, so the HLC stamp and the outbox entry are the same as before.
- Calling `finishActiveWorkout` again on the completed row returns `finishedNow: false`. The workout record, its outbox row and the `meta.clock` row are byte-identical before and after, so nothing was written. A missing id returns `{ workout: null, finishedNow: false }`. A `discarded` row is not finished.
- My Re-review 1 GZCLP probe, re-run: three concurrent `finishActiveWorkout` calls, each followed by `advanceProgramOnWorkoutFinish` only when `finishedNow`, give exactly one `finishedNow`, T1 squat 60 -> 65 kg once, stage 0 (it was 0 -> 1 before). A second workout seeded and written in the same tick keeps all of its rows (5 sets), so no write is dropped.
- Transaction scope: `finishActiveWorkout` opens `rw` over `['workouts','outbox','meta','syncState']` (`actions.ts:283`). `put` opens the same set (`txStores(['workouts'])`, `db/write.ts:114`), so the nested call joins the outer transaction. Nothing outside the set is touched inside it (rest timer and dismissed-order cleanup run after commit), so there is no deadlock path and no write is lost.

### Issues 13-16

| # | Sev | Status | Evidence |
|---|---|---|---|
| 13 | minor | **FIXED** | `WorkoutLoggerPage.tsx:577-605`: `handleFinish` checks and sets `finishingWorkoutIdRef` on its first two statements, then sets the `finishingWorkoutId` state. Finish uses `isDisabled={finishing}` (line 1266), never `isPending`. The ref is released only when `finishActiveWorkout` rejects (lines 585-586), then `handleWriteError`. The advance runs only when `result.finishedNow` (line 595). The helper is additive (`actions.ts:272-283`) and re-reads the row inside the transaction; the signatures of `finishWorkout`, `advanceProgramOnWorkoutFinish`, `startWorkoutFromRoutine`, `startOrResumeScheduledWorkout` and `startEmptyWorkout` are unchanged (`git diff 1f8c77d..c1bc18c` on both `actions.ts` files has no removed line, only the two new exports). Tests: `b6b1-integration.test.tsx:1182` (a rejected finish re-enables Finish; the retry disables it while in flight; 60 -> 65 kg once, stage 0, `endedAt` written once; a second call on the completed row gives `finishedNow: false` and an unchanged `endedAt`; two concurrent calls give one `finishedNow`). My probe above reproduces the same results. "Finish other" (`WorkoutLoggerPage.tsx:853-875`) finishes through the helper and advances once with that workout's own stored sets (`listByIndex('sets','workoutId',{equals: other.id})`), only when `finishedNow`, with the `programProgressUpdateFailed` toast on an advance failure; the test shows the other workout `completed` and a rotation cursor of 1. See issue 17 for the gaps left there. The guard stays latched after a successful finish; no code path reopens a finished workout (no "reopen" in `features/training`), so it cannot get stuck. |
| 14 | nit | **FIXED (by ruling)** | No code change. The note's "Follow-ups for user guide" has the line on rotation continuing after the day you last finished and on 5/3/1 and GZCLP prescriptions following the template day order, and "Polish follow-ups" has "lock day order and count for scheme programs, or key tier tables by template day" (`docs/notes/B6b-1.md` lines 173-176). |
| 15 | nit | **FIXED** | (a, b) The new test at `b6b1-integration.test.tsx:1352` covers: the Today card with today's workout already completed (no "done" routine as Up next), the Today-card skip rejection, the hub skip rejection with a non-Error (`Could not skip day.`), the hub desktop Start rejection, the `training.startWorkout` quick action, and its non-Error rejection (`Could not start workout.`). Mutation: I replaced the `couldNotStartWorkout` fallback in `training/index.ts`'s catch with a literal; this test failed (1 failed, 16 passed), and the file was restored. (c) `grep -rn "Could not start workout\|Could not skip day\|Workout saved, but program progress" apps/web/src/features/training` outside tests finds only `progression/copy.ts:316-319`. The `PROGRAM_COPY` import is present in `TrainingTodayCard`, `TrainHubProgramSections`, `RoutinesPage`, `RoutineDetailPage`, `WorkoutLoggerPage`, and `index.ts` (dynamic import inside the catch, so `copy.ts` stays out of the initial route). The note's "Copy for content.md" lists all three strings (line 165). (d) The old section is retitled "Verification & CI (initial round, before fix rounds 1-2)" and the fix-round sections carry their own current counts (156/156, 194.94 KB), which match my runs. |
| 16 | nit | **FIXED (by ruling)** | `ComputeSlotTargetInput.slotIndex` is unchanged; the note's polish list has "make optional, then remove" (`docs/notes/B6b-1.md:176`). |

### Seam check for B6b-2 (`Kav1n/b6b2-readiness` at `5dc4515`)

- The exported signatures of `finishWorkout`, `advanceProgramOnWorkoutFinish`, `startWorkoutFromRoutine`, `startOrResumeScheduledWorkout` and `startEmptyWorkout` are unchanged. New exports are additive: `finishActiveWorkout`, `FinishActiveWorkoutResult`, `PROGRAM_COPY.programProgressUpdateFailed`, `couldNotSkipDay`, `couldNotStartWorkout`.
- `git merge-tree --write-tree HEAD Kav1n/b6b2-readiness` reports one conflict, in `WorkoutLoggerPage.tsx`, and it is the import block only (`import { PROGRAM_COPY } from '../progression/copy'` against B6b-2's `import { DELOAD_COPY } from '../progression/copy'` plus `applyDeloadToWorkoutSlots`, `LoggerDeloadBanner`, `ShareSummaryButton`). `actions.ts`, `TrainHubProgramSections.tsx`, `TrainingTodayCard.tsx` and `copy.ts` auto-merge.
- When B6b-2 resolves it, keep:
  - both imports: `import { DELOAD_COPY, PROGRAM_COPY } from '../progression/copy'`, plus B6b-2's three imports;
  - the `listByIndex` import;
  - `finishingWorkoutIdRef` and `finishingWorkoutId`, `handleFinish` as it is (the guard first, `finishActiveWorkout`, advance only on `finishedNow`);
  - `isDisabled={finishing}` on Finish. Do not move it to `isPending` (K33). If `ShareSummaryButton` sits next to Finish it must not call `finishWorkout` or advance the program again;
  - the "Finish other" path (`finishActiveWorkout` + one advance with that workout's sets);
  - the `PROGRAM_COPY` use in both toasts.
- B6b-2's empty-workout error toasts in `TrainHubProgramSections.tsx` and `TrainingTodayCard.tsx` should use the same `PROGRAM_COPY.couldNotStartWorkout` fallback; they auto-merge, so check that no second inline copy survives.

### New issues

**17. [nit] "Finish other" has no catch around the finish write, and its tests are thin.** `logger/WorkoutLoggerPage.tsx:854-874`: the loop calls `await finishActiveWorkout(other.id)` outside any try/catch, inside `void (async () => …)()`. If that write rejects, the rejection is unhandled, the user sees no toast, the loop stops (remaining other workouts stay active) and the "Finished other workout" success toast is skipped. This is the same behaviour as before the fix (the old call was `finishWorkout(other)`, also uncaught), so it is not a regression, and "Discard other" (lines 883-888) has the same gap. The test at `b6b1-integration.test.tsx:1182` covers the happy path only, on a rotation program, whose advance ignores the sets: it does not show that the other workout's own sets are used, that an already-completed other workout does not advance, or that a failed finish/advance toasts. Evidence: code read (the only try/catch in that block wraps the advance). Suggested fix: wrap the per-workout body in try/catch with `handleWriteError` or an error toast, show the success toast only when nothing failed, and add one test for a rejected finish plus one with a GZCLP "other" workout. Can ship as a follow-up.
