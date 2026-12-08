VERDICT: FIX NEEDED

# HV-1 review (Repeat workout, Save as new routine on a past workout, Edit times)

Reviewer: independent (Orca worker, task_0d8cc690fa9c). Reviewed `git diff 1ad27a2...HEAD` (HV-1 on top of the HV-2 merge) and
`git log 1f4c559..7f37363`, on branch `Kav1n/hv1-review` at `1caaa5d`. Contract: `docs/task-specs/HV-1.md`.

`npm run ci`: **skipped by the coordinator's ruling** (the coordinator's batch CI on the merged result is the gate). I ran the
targeted checks listed under "Checked and fine" instead.

## Summary

The feature is correct and well built: every probe on the repeated record, the guards, readiness, Edit times (three time
zones, DST, Undo) and layout passed. **One existing E2E spec now fails because of HV-1** (issue 1), which is why the verdict is
FIX NEEDED. The fix is one line in a spec file the author's scope did not allow, so the coordinator must approve it. There is
also one minor product defect (DST-ambiguous hour) and a few minors/nits.

## Issues (most severe first)

### 1. MAJOR: `e2e/training-logger.spec.ts` `[TR-9]` fails on the merged branch (HV-1 broke an existing E2E)
- Where: `e2e/training-logger.spec.ts:602` (`page.getByRole('button', { name: /Save as new routine/i }).click()`), caused by the new
  past-workout actions row in `logger/WorkoutLoggerPage.tsx`.
- What: after Finish, the "Workout complete" dialog opens over the logger page, which is now a completed workout and since HV-1
  shows its own `Save as new routine` (and `Repeat workout`) buttons. The spec's locator now matches two buttons (the page's
  and the summary dialog's `Routine actions` one) and Playwright fails with a strict-mode violation.
- Evidence: `npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1`: 4 passed, **1 failed**
  (`[TR-9]`). Rerun alone with `-g "TR-9"`: failed again, same error (so not load). The error context shows both buttons in the
  tree, one under the logger content and one inside `dialog "Workout complete"`, region `Routine actions`. The author never ran
  this spec (its note lists only its own spec) and did not touch it. Other related specs pass (list below), so this is the only
  one I found; a full E2E run was not allowed, so the coordinator's batch CI may show more of the same kind.
- Suggested fix: scope the locator in the existing spec to the dialog, e.g.
  `page.getByRole('dialog', { name: 'Workout complete' }).getByRole('button', { name: /Save as new routine/i })` (same for the
  `Routine saved` assertion on the next line). The spec is outside HV-1's allowed paths, so the coordinator should either
  allow this one-line edit in HV-1 or make it at merge. (An alternative, hiding the page behind the dialog from the accessibility
  tree, belongs to the shared modal and is out of scope.)
- WebKit not run for this spec (same locator, same result expected).

### 2. MINOR: ambiguous fall-back hour: Edit times shows a wrong duration and an unchanged Save moves the start by 1 hour
- Where: `history/workoutTimes.ts` `localDateTimeToEpochMs` (~156-165) and `resolveCompletedWorkoutTimes` (~239, ~269) rebuild epochs
  with `new Date(y, m-1, d, hh, mm)`, which picks the first occurrence of an ambiguous local time. The prefill in
  `logger/WorkoutTimesDialog.tsx` (~55-78, ~96-111) uses `formatLocalTimeInput` of the real epoch.
- Evidence (probe, `TZ America/Los_Angeles`): a workout that ran 01:30-02:10 PST on 2026-11-01 (the second 01:30, 09:30Z-10:10Z,
  40 min) opens with prefill 01:30 / 02:10 and Duration "**1 h 40 min**" (wrong; it was 40 min). Pressing Save with **no edits**
  writes `startedAt` -3 600 000 ms (end unchanged). Asia/Kolkata and Europe/Berlin: the same workout shows 40 min and an
  unchanged Save moves nothing. Other DST cases are right: 2026-11-01 01:00-03:00 = "3 h", 2026-03-08 01:30-03:30 = "1 h",
  night-crossing cases 1 h.
- Impact: only a workout logged in the one repeated hour, once a year, in DST zones. Rare, so minor.
- Suggested fix: if the draft date/time strings equal the prefilled strings, reuse the original epoch(s) instead of rebuilding
  them; add a unit test with a fixed `TZ`.

### 3. MINOR (test gap): no HV-1 test pins `restSec` 0 (Off) vs `null` (Use default)
- The HV-2 review found no test pins 0 vs null on these paths; **HV-1 adds none**. The HV-1 unit, integration and E2E tests use
  `restSec` 150/120/90/180/60/null only.
- Behaviour is right (probe, below): 0 stays 0 and null stays null through Repeat and through Save as new routine on a past
  workout (routine `restSec` `[0, null, 45, 0]`). Suggested: one assertion in `history/hv1-unit.test.ts` for `buildRepeatedWorkout`
  and one in `logger/hv1-integration.test.tsx` for the saved routine, with a 0 slot and a null slot.

### 4. MINOR: author's E2E runs only in UTC and has no negative-path coverage
- `e2e/training-repeat-times.spec.ts` (3/3 on chromium and iphone-webkit, both pass for me) does not cover time zones/DST, readiness
  cancel, double activation, two tabs, read-only records, size failure. The Vitest tests cover some of these (19/19, also pass under
  `TZ=America/Los_Angeles` and `Asia/Kolkata`); my probes cover the rest and found no defect. Nice-to-have: one `timezoneId`
  test for the midnight case.

### 5. NIT: `HistoryPage.tsx` replaces `ui/Card` with a hand-rolled `<section data-ui="card">`
- `history/HistoryPage.tsx:326` copies Card's classes so the three-button header can wrap. It works (1024 and 1440 screenshots fine)
  but a future Card restyle will not reach the preview card. Prefer extending the shared `Card` in a later task, or leave a comment.

### 6. NIT: the "workout already active" check is not atomic across tabs
- `history/repeat.ts:146-161` lists active workouts, then puts. Same pattern as the existing `startEmptyWorkout`. My two-tab
  simultaneous Repeat gave exactly one active workout; a true race is theoretical. No change needed; note for the sync design.

### 7. NIT: an active workout's start can only be edited on the workout's own day
- Spec-literal (`Start time` only, `day` unchanged), but you cannot move an active workout's start to an earlier calendar day.
  Fine for v1.

### 8. NIT (pre-existing, not HV-1): long workout names squeeze the logger header
- On a completed workout at 390 px, a long name collapses to "U…" and the subtitle wraps into a narrow column
  (screenshot in /tmp/hv1-probe). HV-1 did not change the header, so this is not a finding against it.

## Missing deliverables
None. Repeat (both entry points), Save as new routine on a past workout, Edit times (completed and active), Undo, guard text and
link, read-only handling, copy in `history/copy.ts` with the content list in the author's note, unit/integration/E2E tests,
note, no schema change and no core change.

## Probes (built app, `dist/` from this HEAD, desktop-chromium, `--workers=1`; scripts in the gitignored `.shots/probe/`)
1. **Repeated record (IndexedDB), pass:** new id and all slot keys unique; name copied; `routineId`/`programId`/`programDayIndex`
   null, `isDeload` false, notes `''`, `gymAdapt` null, `endedAt` null, `suggestion` null; `supersetGroup`/`restSec`/notes copied in
   order; warm-ups kept; deleted and uncompleted sets skipped; order kept; RIR = 10 - RPE (1.5 for RPE 8.5) with explicit RIR
   winning; distance 0 -> null (2.5 kept); 22 sets capped at 20; a slot without completed sets keeps its source `target.sets`;
   `restSec` 0 stays 0 and null stays null (Repeat and Save as new routine; note: Save as routine drops warm-ups, which is existing
   B6a behaviour).
2. **Guards, pass:** with a workout active, Repeat is disabled at both entry points, the text "Finish or discard the workout in
   progress first." and the `Resume workout` link (href to the active id) show, and the logger button has `aria-describedby` to the
   text. Fast double click in history, Enter twice in the logger, and Repeat in two tabs at once each give exactly one active
   workout. Read-only (`v: 99`) records hide Repeat, Save as new routine and Edit times (logger) and Repeat (history). A
   30 slots x 20 sets workout shows the error toast "This workout has reached the sync size limit. Shorten a note or remove an
   exercise to keep going.", writes nothing, and the button is enabled again. Save as new routine stays enabled while a workout is
   active (correct; it writes a routine, not a workout).
3. **Readiness, pass:** with the check-in on, the prompt "How ready do you feel?" comes first, labelled with the source name;
   Escape/close starts nothing and focus returns to the Repeat button; double click on a radio gives one active workout.
4. **Edit times, pass** in America/Los_Angeles, Asia/Kolkata (en-IN) and Europe/Berlin (de-DE): local prefill, live Duration,
   end before start gives the next day plus the "Ends the next day" hint, end equal to start gives "The end must be after the
   start." tied by `aria-describedby`, `aria-invalid`, Save disabled; Save writes `day` = local start date and epochs equal to
   the browser-local epochs (23:59 -> 00:30 next day), set `completedAt` unchanged, field HLCs changed only for `g:placement` (+
   `g:lifecycle` for a completed workout; `deleted` is stamped by every put in `db/write.ts`), focus returns to the "Edit times"
   button, Undo restores day/start/end exactly (re-run with a scoped selector; the first run's failure was the probe matching the
   visually hidden live region too). Active workout: only `Start time`, future start shows the error and disables Save, saved
   start equals the expected epoch, `endedAt` stays null, `day` unchanged. The Undo toast is `variant: 'undo'`, 8 s default with a
   5 s floor in `ui/Toast.tsx`. (My active-workout Undo click timed out only because my probe's slow readout locator outlasted the
   toast under load average 24; the author's E2E exercises that Undo and passes.) Epochs come from local parts, never UTC strings.
5. **Layout/a11y (probe):** at 320x640, 390x844 and 1440x900 the logger past-workout actions and the dialog have no horizontal
   overflow; every Edit times / Repeat / Save as new routine / Cancel / Save / Close / input is 44 px high or more (and 44 px wide or
   more); history preview at 1024 and 1440 wraps the three header buttons cleanly (screenshots viewed); axe clean with the dialog
   open at those sizes.

## Checked and fine
- `prettier --check` on changed files; `npm run lint:changed` (11 files); `npm run typecheck` (exit 0).
- `npx vitest run apps/web/src/features/training`: 14 files, 163 tests pass, including HV-1's 13 unit and 6 integration tests;
  those 19 also pass with `TZ=America/Los_Angeles` and `TZ=Asia/Kolkata`.
- `npm run build` then `npm run check:bundle`: **185.01 KB gzip** (headroom 14.99 KB), HV-1 adds +0.00 KB (limit +0.05).
- `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD`: clean; the integration branch is still at 1ad27a2.
- `e2e/training-repeat-times.spec.ts` 3/3 on desktop-chromium **and** on iphone-webkit (under `nice -n 10`), run by me on the
  merged branch.
- Neighbouring specs on desktop-chromium, one per run: training-rest-estimate 3/3, training-routines 2/2, training-deload 4/4,
  training-share 1/1, training-setrow-reflow 1/1, training-programs 6/6, progress-exercise 5/5, training-library-gyms 5/5;
  training-logger 4/5 (issue 1).
- Scope: changed files are `actions.ts` (additive re-export), `history/{HistoryPage,copy,repeat,workoutTimes,hv1-unit.test}`,
  `logger/{WorkoutLoggerPage,WorkoutTimesDialog,hv1-integration.test,saveAsRoutine}`, the author's note and its E2E spec; all in the
  allowed paths. No edits to `ExerciseSlotCard`, `routines/`, `components/`, `ui/`, `app/`, `db/` or core; no schema change.
  `saveAsRoutine.ts` changes only the distance mapping. The HV-2 seam (bottom actions row vs the rest-timer control) merged clean and
  both HV-2 specs pass.
- UI/core/design deviations: the author claims none; I found none besides the Card fork (issue 5). No hard-coded colours in the
  new code; all strings live in `history/copy.ts`; buttons use `isDisabled` while running (K33).

## Not verified
- Real iPhone: the native date/time wheel pickers and the keyboard on a device (WebKit emulation only).
- Full CI and the full E2E suite (skipped by ruling); `iphone-webkit` for specs other than HV-1's.
- Locales other than en-US, en-IN and de-DE.

---

# Re-review 1

VERDICT: PASS (0 blocker, 0 major, 0 minor, 1 nit; all five items of the first review are fixed)

Reviewed HV-1 as it will land: `Kav1n/hv1-review` with `origin/Kav1n/hv1-repeat-times` (2e03b08) merged `--no-ff` (7a5f8be, clean), then the local
integration branch `Kav1n/feat-fitness-nutrition-app` (01cc794) merged `--no-ff` (a0c0daf, clean; docs only). Full CI skipped by the coordinator's
ruling; the batch CI is the gate.

## The five items

1. **Issue 1 (was MAJOR), fixed.** `e2e/training-logger.spec.ts` `[TR-9]` now takes
   `const finishDialog = page.getByRole('dialog', { name: 'Workout complete' })` and scopes "Save as new routine", "Routine saved" and "Done" to it (+4/-3
   lines, nothing else changed). `training-logger.spec.ts` is **5/5** on desktop-chromium (was 4/5). I searched every `e2e/*.spec.ts` for "Save as new
   routine", "Repeat workout", "Edit times", "Resume workout", "Finish or discard", "Routine saved" and "Edit workout": the only hits outside
   `training-repeat-times.spec.ts` are the two `[TR-9]` lines. I also searched substring-style role names (Playwright matches names as case-insensitive
   substrings): `Save routine`, `Routine updated`, `Add exercise`, `Resume progression`, `Edit exercise` and `Edit split` do not match HV-1's buttons ("Save
   routine" is not a substring of "Save as new routine"). No other double match found. Related specs I ran in the first review still apply
   (rest-estimate rerun below).
2. **Issue 2 (was MINOR), fixed.** `workoutTimes.ts`: `resolveCompletedWorkoutTimes` and `resolveActiveWorkoutTimes` take `originalStartedAt` /
   `originalEndedAt` (the dialog passes `workout.startedAt` / `workout.endedAt` at the live preview and at Save). A field whose draft date and `HH:MM`
   equal the prefill strings of its original epoch keeps that epoch; otherwise it is rebuilt from local parts as before. An edited end that lands in the
   second occurrence of the ambiguous hour (start kept there, end later in the same hour) is placed in the second occurrence so `end > start`; other
   edits in the hour take the first occurrence, as the code comment says. `start == end` (minutes) now short-circuits with the original-or-rebuilt start.
   `WorkoutLoggerPage.tsx` (+9): in the times handler, if day, start and (for a completed workout) end are all unchanged it returns `true` before
   `updateWorkout`, so an unchanged Save writes nothing and shows no Undo toast. `WorkoutTimesDialog.tsx` (+6): only passes the original epochs into the
   three resolver calls. Both changes are right and minimal. Note an unchanged Save still writes when the stored `day` differs from the local date of
   `startedAt` (normalising it; spec-literal).
   - **Built-app probe (desktop-chromium, `timezoneId America/Los_Angeles`, 2026-11-01 01:30 to 02:10 PST = 09:30Z to 10:10Z):** prefill 01:30 / 02:10,
     Duration "40 min" (was "1 h 40 min"). Unchanged Save: `startedAt` 1793525400000 -> 1793525400000, `endedAt` 1793527800000 -> 1793527800000, `day`
     unchanged, `hlc` and every `fieldHlc` identical, no toast. End-only edit to 02:25: live Duration "55 min", `startedAt` unchanged
     (1793525400000, `g:placement` identical), `endedAt` = 1793528700000 = 10:25Z as expected. Regression re-probe on the new build (LA): prefill,
     next-day "31 min", equal times message via `aria-describedby`, saved epochs equal the browser-local epochs, `day` = local start date, set
     `completedAt` unchanged, field HLCs `g:placement`/`g:lifecycle` (+ `deleted`), Undo restores day/start/end exactly, 01:00-03:00 on 2026-11-01 = "3 h",
     01:30-03:30 on 2026-03-08 = "1 h", night-crossing cases 1 h. Probes in the gitignored `.shots/probe/` (`p6-dst.spec.ts`, `p4-undo.spec.ts`),
     logs in `/tmp/hv1-probe/p6.log`, `/tmp/hv1-probe/p4.log`.
   - **`history/hv1-dst.test.tsx` read:** `beforeAll` sets `process.env.TZ = 'America/Los_Angeles'`, `afterAll` restores (deletes it if it was unset);
     test 1 covers the 40 min Duration, the unchanged Save (start, end, day, `hlc` equal to the stored one) and the end-only edit (start epoch kept,
     `g:placement` unchanged, `endedAt` 10:25Z); test 2 covers 01:00-03:00 on 2026-11-01 = 3 h, 01:30-03:30 on 2026-03-08 = 1 h and the active-start
     keep. It passes in the default zone, under `TZ=America/Los_Angeles` and under `TZ=Asia/Kolkata`.
   - **Mutation check:** I forced `keepOriginalStart` and `keepOriginalEnd` to `false` in `workoutTimes.ts` (local edit, reverted with `git checkout`, file
     identical to the backup afterwards, `git status` clean). Result: both tests in `hv1-dst.test.tsx` failed (`startedAt` 1793521800000 instead of
     1793525400000 after the unchanged Save; the active-start `toEqual` failed the same way). So the tests do fail without the fix.
3. **Issue 3 (was MINOR), fixed.** `hv1-unit.test.ts`: the cardio slot now has `restSec: 0` and the test asserts `rowSlot?.restSec` is `0` after
   `buildRepeatedWorkout`; the slot without completed sets has `restSec: null` and asserts `toBeNull()`. `hv1-integration.test.tsx`: the past workout has a
   `restSec: 0` slot and a `restSec: null` slot (each with a completed set), and after Save as new routine it asserts
   `routines[0]?.exercises.map((s) => s.restSec)` equals `[0, null]`. One slot of each kind, both paths.
4. **Issue 4 (was MINOR), fixed.** `e2e/training-repeat-times.spec.ts` has a new describe with `test.use({ timezoneId: 'America/Los_Angeles' })`: it seeds a
   workout at 18:00 PST, edits to 2026-12-02 23:40 -> 00:30, sees the "Ends the next day" hint and "50 min", saves, reads IndexedDB and expects `day`
   `2026-12-02` (the local date; the UTC date would be 12-03), `startedAt` 2026-12-03T07:40Z and `endedAt` 08:30Z, then checks the history card shows "Wed, Dec 2" and
   "50 min". 4/4 on desktop-chromium and 4/4 on iphone-webkit.
5. **Issue 5 (was NIT), fixed.** `HistoryPage.tsx` has a three-line comment above `previewPane`: it mirrors `ui/Card` (`data-ui="card"`) because Card's header does
   not yet wrap three buttons, and says to switch back once Card supports a wrapping header (UI-refresh). Right.

## Targeted checks on the merged result

| Check | Result |
|---|---|
| `npx prettier --check` on the 13 changed non-doc files | pass |
| `npm run lint:changed` | pass (13 files) |
| `npm run typecheck` | exit 0 |
| Vitest `hv1-unit.test.ts`, `hv1-dst.test.tsx`, `hv1-integration.test.tsx`, normal zone | 3 files, 21 tests pass |
| the same, `TZ=America/Los_Angeles` / `TZ=Asia/Kolkata` | 21/21 / 21/21 |
| Vitest `apps/web/src/features/training` | 15 files, 165 tests pass |
| `npm run build`, `npm run check:bundle` | pass; initial route **185.01 KB gzip** (headroom 14.99 KB). The author measured 185.00; the merged result is 185.01, the same as the integration base, so HV-1 adds +0.00 KB (limit +0.05) |
| Playwright `training-logger.spec.ts`, desktop-chromium | 5/5 |
| Playwright `training-repeat-times.spec.ts`, desktop-chromium | 4/4 |
| Playwright `training-repeat-times.spec.ts`, iphone-webkit (`nice -n 10`) | 4/4, no timeout |
| Playwright `training-rest-estimate.spec.ts`, desktop-chromium | 3/3 |
| Full CI | skipped by the coordinator's ruling |

## Remaining finding

1. **NIT: `hv1-dst.test.tsx` duration assertions are substring matches.** `toHaveTextContent('40 min')` and `('55 min')` also pass for "1 h 40 min" and
   "1 h 55 min", so the live-Duration part of test 1 would not by itself catch the original bug (it is caught by the epoch assertions right after, as the
   mutation check showed). Use an exact match, e.g. `toHaveTextContent(/^40 min$/)`. Not blocking.

## Not verified
- Real iPhone native date/time wheels; full CI and the full E2E suite (skipped by ruling); locales other than en-US, en-IN, de-DE.
