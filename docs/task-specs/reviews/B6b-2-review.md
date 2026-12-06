# B6b-2-review — Independent review of task B6b-2 (readiness, deloads, routine template update, share card)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: B6b-2 (`docs/task-specs/B6b-2.md`), author **gemini-4-neon**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b6b2-readiness` (branch `Kav1n/b6b2-readiness`).
- Output: `docs/notes/B6b-2-review.md`, committed alone as `docs(notes): B6b-2 review`.
- Extra reading: PRD §6.6 TR-9–TR-11, §6.7 PG-5; `docs/design/screens/train.md` Routes 1–2 and
  `screens/account-settings-data.md` Route 1 §3; ARCHITECTURE §4.9, §6, §13; `docs/research/science.md` §10;
  `docs/notes/B6a.md` (D17, D20, Finish summary) and `docs/notes/B6b-1.md` (reason copy, `schemeState`); core
  `deloadSignals`, `deloadPrescription` and `PROGRESSION_RULE` in `packages/core/src/training/progression.ts`.

## Focus items (in addition to the common checks)
1. **Readiness switch.** "Readiness check-in at workout start" sits in B6a's `training` settings section, writes
   `settings.training.readinessPrompt` and defaults to `false`. Off: workouts start in 1 tap with `readiness: null`.
   On: the prompt shows `1 Very low` … `5 Great` plus **Skip**, each target at least 44×44 px (measure at 390 px).
2. **Two taps.** With the prompt on, start today's scheduled workout from Today and count: one rating tap must start
   the workout (2 taps in all) and store that number; **Skip** stores `null`. Use the keyboard only and say what Esc
   does (cancel the start, or skip).
3. **Deload signals (B6b-2.md:52–66).** Read how `deload.ts` builds core `FatigueSession`s: completed workouts from
   the last 14 days, `daysAgo = diffDays(workout.day, today)`, `readiness`, and one lift per `exerciseId` per workout
   (two slots of one lift give one entry) from its completed non-warm-up set with the highest `e1rm`, else its last
   such set with `e1rmKg: null`; `rpe` falls back to `10 - rir`, then `null`; an exercise with no completed working
   set has no entry. Core's signals are `decliningLifts` (2+ lifts whose last e1RM is at least 5 % below their
   first), `avgMatchedRpeChange` (+1 or more at the same exercise and load) and `lowReadinessSessions` (3+ with
   readiness 1–2). With no cadence due, two signals show the banner and one does not. Nothing feeds stalls in
   (`exerciseStalled` drives only B6b-1's `'reset'`).
4. **Scheduled cadence.** `weeksSinceDeload` is `Math.floor(diffDays(from, today) / 7)` from the latest completed
   `isDeload: true` workout, else from the first completed workout, and `0` with none (B6b-2.md:64–66). With
   `deloadEveryWeeks: 4` and no deload yet, the banner appears 28 days after the first workout, not on day 27, and
   the value is never `NaN` (a non-finite value switches the cadence off in core). A completed `isDeload: true`
   workout resets the count; an in-progress or discarded one does not.
5. **Not this week.** It writes `deloadDismissedUntil = addDays(today, 7)` into the active program's `schemeState`,
   keeping the other keys (`trainingMaxes`, `skippedDays`, `rotationCursor`). Move the clock: hidden on day 6, back on
   day 7. With no active program the dismissal lives in memory only (a reload brings the banner back) and no
   `localStorage` key is added. The note records the merge-unit caveat for KNOWN_ISSUES.
6. **Banner.** D1's calm info `Banner` (`role="status"`, `train.md:71`) appears at the top of `/train` through
   `hub/sections.ts` and in the logger start header, names the trigger (scheduled cadence vs fatigue signals) and
   offers **Start deload** and **Not this week**. A scheduled-only and a fatigue-only trigger read differently; the
   `train.md:71` example still says "stall/fatigue signals on 2 lifts", so say what copy shipped.
7. **Start deload (B6b-2.md:75–86).** The workout gets `isDeload: true`; each slot, duplicates included, goes through
   `deloadPrescription` on its own: 4 working sets → 2, 3 → 2 (core rounds 1.5 up), 1 → 1, with warm-ups kept and only
   the first working sets kept. A slot whose working load is above 0 kg gets −10 % via `roundLoadDownOnTie` on the
   kept sets and the suggestion and keeps `rir`; a bodyweight or assisted slot keeps its loads and gets RIR +3 capped
   at 10 (`rir: 8` → 10), or only fewer sets when `rir` is `null`; a slot with no working set is unchanged. Each
   changed slot's suggestion has `reason: 'deload'` and shows B6b-1's "Deload week — lighter target to recover: …".
8. **Deloads never advance.** Finish a deload workout on a 5/3/1 and a GZCLP program: `schemeState` cycle, Training
   Maxes and stages are unchanged, and the deload session does not advance the next normal suggestion. Then say
   whether the banner returns the next day while the older fatigue signals still fall in the 14-day window.
9. **Who sees Update routine template.** It shows next to "Save as new routine" only when `workout.routineId` is a
   live, non-archived routine with `v <= known`. Check an ad-hoc, an archived, a tombstoned and a `v: 2` routine: no
   button.
10. **What the update writes (B6b-2.md:92–100).** Workout slots are handled in order. A slot with at least one
    completed working set copies `key`, `exerciseId`, `supersetGroup`, `restSec` and `notes`, with `sets` built as
    B6a's `saveAsRoutine` builds them (warm-ups and unchecked sets left out). A slot without one is skipped and does
    not count toward the caps (31 slots with one empty can still update). The k-th slot of an `exerciseId` keeps the
    k-th old slot's `progression`, counting skipped slots (skip the first of two bench slots: the second still gets
    the old second slot's rule); a new exercise or extra slot gets `{rule: 'double', increment: null}`.
11. **Update guards and Undo.** Finish a workout with 31 exercises that each have a completed working set, one with
    21 working sets, and one whose snapshot passes 40,960 bytes by `worstCaseWorkoutBytes`: the button is disabled
    with a D1-voice reason, and nothing is written. Undo restores the previous routine field for field.
12. **Share card contents.** The `1080×1350` PNG shows the name, local date, duration, up to 8 exercises with set
    count and best set in the user's units, total working sets and the PR count labelled "PRs", all via `fillText`
    with "…" truncation (try 200-character names and 9 exercises). Notes, body weight, kcal and readiness never
    appear, in Numbers-light too: a bodyweight exercise's best set must not reveal body weight; say what it shows.
13. **Share card delivery.** No network request and no new npm dependency; font
    `600 48px system-ui, -apple-system, "Segoe UI", sans-serif`; colours come from the dark tokens via
    `getComputedStyle`, with no hard-coded colour in `share/`. With `canShare` stubbed `true`, `navigator.share`
    gets one PNG file; stubbed `false`, the download is `castiron-workout-<day>.png` and `revokeObjectURL` runs
    after the click. Say what a cancelled share does.
