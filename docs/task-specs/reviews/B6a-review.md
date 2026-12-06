# B6a-review — Independent review of task B6a (exercise library, logger, rest timer, history)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: B6a (`docs/task-specs/B6a.md`), author **gemini-4-neon**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b6a-training` (branch `Kav1n/b6a-training`).
- Output: `docs/notes/B6a-review.md`, committed alone as `docs(notes): B6a review`.
- Extra reading: PRD §6.6 TR-1–TR-9, §6.7 PG-6, §6.13 WB-1, WB-2, §7; `docs/design/screens/train.md` and
  `screens/today.md`; `components.md` §4.5 (SetRow) and the components B6a builds; ARCHITECTURE §3.6 (timers, wake
  lock, feedback), §4.8–§4.10, §6, §11.4, §19 #10; `docs/research/science.md` §§8, 9, 11, 12, 13;
  `docs/notes/B1b.md` ("Record mapping for B5, B6 and B7"); `docs/notes/B4a.md`.

## Focus items (in addition to the common checks)
1. **Nothing lost.** ✓ on a prefilled row writes the set with `completedAt` within 100 ms and it survives a reload
   (re-run the speed-target E2E and read how it measures). Edit a set, then reload at once. Fill the quota or make a
   write throw: the assertive banner appears and the typed input is still there.
2. **Planned rows and order.** Planned rows are computed, never stored; a set record appears on first edit or
   completion. `order` is the midpoint of its neighbours: insert repeatedly between the same two rows (60+ times) and
   say what happens when the floating-point midpoint stops being strictly between them.
3. **Previous and stats.** Row n of a kind maps to the n-th set of that kind in the most recent completed workout with
   the exercise, through `[exerciseId+completedAt]`. Discarded, deleted and active workouts, orphan sets and warm-ups
   never feed Previous, `exerciseStats`, PRs, volume or the Strength Score.
4. **Rest timer (§3.6).** `meta.restTimer` through B4a's accessors; remaining = `endsAt − Date.now()`; restored after
   a reload; cleared when its workout is no longer active; the duration chain slot `restSec` → `exercisePrefs.restSec`
   → `settings.restDefaults[restClass]` via core `restSeconds`; −15 s, +15 s and Skip rewrite `endsAt`; announcements
   only at start, 10 s left and completion; the `AudioContext` is created or resumed inside the ✓ handler; the copy
   says alerts work only while the app is open. Change the system clock or sleep the tab and say what the user sees.
5. **Supersets (TR-5).** No rest until the last exercise of a round, then that exercise's rest; focus moves to the
   next row of the round for keyboard and VoiceOver users.
6. **Warm-ups and plates (TR-6).** Warm-ups from core `warmupSets` with the right bar, written in one `putMany` with
   one Undo, excluded from hard-set volume and PRs. The plate sheet: per-side breakdown, collars, the drawing plus
   text, and the nearest lower and upper achievable loads when the inventory can't make the target; check kg and lb
   inventories and a bar heavier than the target.
7. **Bodyweight and cardio (TR-7).** The trend weight copied at start comes from core `weightTrend` over live weight
   records (no import of `features/body`), with its date shown; the inline bodyweight prompt stores only
   `workouts.bodyweight`; "BW − assist" stores a negative weight and stats use `bodyweightLoadKg` with the
   exercise's fraction; the time, distance-time and weight-time modes parse and show m:ss and distances in the
   user's unit.
8. **Editing (TR-8, PG-6).** Replace keeps the logged sets (slot and sets updated in one `putMany`); Remove exercise,
   Delete workout (workout and all sets) and Discard (status `discarded`, sets kept, Undo back to `active`) each undo
   exactly; the two-active-workouts banner; the pain flag sets `pain: true`, pauses progression with
   `{progressionPaused: true, pausedReason: 'pain'}`, shows the calm safety wording, and Resume writes
   `{progressionPaused: false, pausedReason: null}`.
9. **Finish summary (TR-9).** Finish sets `completed` and `endedAt`, clears the rest timer and releases the wake lock;
   PRs only against history before this workout; the Strength Score before → after never drops for training more
   (unscored groups count as 0), names newly scored groups, shows "Building · n/5 groups" below full coverage, and
   handles a missing equation sex or bodyweight calmly with a link to `/targets`.
10. **Strength Score mapping (`strength.ts`).** Completed working sets of completed workouts only; `toKg`;
    `bodyweightLoadKg`; catalog `anchor` and `kx`; the per-hand dumbbell-bench doubling; custom and anchorless
    exercises unscored. Recompute one seeded profile by hand from B1b's formulas and compare.
11. **Size guards (K17).** The 41st exercise, a 501-character slot note, a 2,001-character workout note, a workout
    padded close to `MAX_RECORD_BYTES` and save-as-routine for 31 slots are all disabled before any write, with the
    explanation shown; no write ever fails on size; new workouts have `programId` and `programDayIndex` both null.
12. **SetRow reflow.** Stages 0–3 ported from `components.md` §4.5 and `docs/design/tools/setrow-reflow.mjs`;
    `container-type: inline-size` on `.set-list`; the Playwright test covers the four container widths at every
    0.125× from 0.875× to 3× and fails when a cell overflows (say how you checked that it can fail).
13. **Input and units.** On a coarse pointer, weight, reps and effort open the `WorkoutNumberPad` (no OS keyboard)
    with ± the right increment, the unit switch, the plates shortcut and "Done & ✓"; on desktop, typing with Tab and
    Enter. Weights are stored as entered (`Measure`) and converted only with `core/units`; switching units never
    rounds stored values.
14. **MuscleMap.** Original front and back SVG covering every `Muscle` of §4.8; primary/secondary and 0–1 heat
    modes; never colour alone (patterns or outlines); readable in forced colours; a text alternative listing the
    muscles.
15. **Wake lock and the active workout.** Acquired only while a workout is active and the setting is on, re-acquired
    on `visibilitychange → visible`, released on finish or discard, a no-op where unsupported; one active workout
    per device (Start offers Resume); the Today card, quick action and floating bar resume it after a restart;
    `useActiveWorkout()` is exported for B8.
16. **Search and bundle.** Exercise search p95 under 50 ms on the full catalog (re-run it), typos within one edit
    and aliases match, archived custom exercises leave search and pickers but keep their names in past workouts;
    MiniSearch and the exercise index load only in the training route chunk, not the initial JS.
17. **Exports for B6b and B7b, and the active-workout bar.** `toScoredSets(sets, ctx)` is pure, and the Strength
    Score path uses it (no second mapping). `worstCaseWorkoutBytes(routineDraft)` really is the worst case (a
    32-character reason on every slot and `programDayIndex` 100,000; compare it with a padded record) and "Save as new
    routine" uses it. `exerciseStats` recomputes after a custom exercise edit and after a catalog load (its inputs
    include customExercises and catalogExercises). ActiveWorkoutBar with RestTimerBar (`components.md` §4.6) is
    reachable by keyboard and VoiceOver, never covers content at 390 px or at 200 % zoom, and leaves when the workout
    finishes or is discarded.
