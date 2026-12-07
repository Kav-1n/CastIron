# B6a — Training: exercise library, logger, rest timer, history

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first).
- Model: gemini-4-neon-high (fallback: claude-sonnet-5-5-high).
- Worktree: your own child worktree; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes. Worktrees don't share `node_modules`.
- Depends on U1, B4a, B1b, B1d and B2, all merged into your base. B2b (the catalog's `needs`) may land before or
  after you: a catalog exercise without `needs` means `[]`.
- Area: `apps/web/src/features/training/`. **B6b** extends the same area later with routines, programs, progression,
  readiness, deloads and the share card. Keep `features/training/routines/` and `features/training/programs/` free
  for it.

## Goal
Build Castiron's strength-training core: an offline exercise library with custom exercises, the single-scroll logger
where completing a prefilled set is one tap, a rest timer that survives reloads, supersets, warm-ups and plate math,
bodyweight and cardio modes, editing, history, and the finish summary with PRs and the Strength Score change. It must
beat Caliber and Strong on speed and calm: nothing paywalled, no keyboard needed on iPhone, nothing lost on a
force-quit.

## Read
- `docs/design/screens/train.md` in full (the hub, logger, history and exercises are yours; routines and programs are
  B6b's), `screens/today.md` (the training card and quick actions), design `README.md` §3 (speed targets), and
  `components.md` for the components you build (SetCompleteSwitch, WorkoutNumberPad, RestTimerBar, MuscleMapSVG, and
  ActiveWorkoutBar from §4.6, which U1 deferred to you: it is the shell-slot bar of deliverable 6, built in
  `features/training/components/` as a `ui/` candidate).
- **SetRow reflow is normative in two places:** `components.md` §4.5 and the stage 1–3 CSS inside
  `docs/design/tools/setrow-reflow.mjs`, a Playwright model that renders the documented grid (not your component)
  in four container widths across root font scales 0.875×–3×. The mockup shows stage 0 only. Port stages 0–3 into
  SetRow, and declare `container-type: inline-size` on the `.set-list` container, because the rem container queries
  need it (D1 final review).
- PRD §6.6 TR-1–TR-9, §6.7 PG-6 (the pain flag) and PG-8 (gym profiles, the "Fits \<gym\>" chip, swap suggestions
  and the Gyms & equipment settings; fitting programs to a gym is B6b's, like the rest of §6.7), §6.13 WB-1 and
  WB-2, §7.
- PG-8 design: `screens/train.md` "Gyms and equipment fit (PG-8)", `screens/account-settings-data.md` (the Gyms &
  equipment section) and `content.md` §6, whose strings you use verbatim.
- ARCHITECTURE §3.3 (the `/train` routes), §3.6 (timers, wake lock, feedback), §4.8 (exercise types, `Measure`),
  §4.9 (training tables, `settings.training`, `settings.restDefaults`, `settings.equipment`; `settings.gyms` is in
  `docs/task-specs/B1d.md` until ARCHITECTURE adds it), §4.10 (the `exercisePrefs` logical key), §6
  (`exerciseStats`; the Previous column is computed on demand), §11.4 (catalog exercises; `needs` is in
  `docs/task-specs/B2b.md`), §16 (budgets), §19 #10 (switch haptics).
- `docs/research/science.md` §§8, 9, 11, 12, 13 (e1RM and effort, Strength Score, rest, warm-ups and plates, safety).
- Core you call. Read `docs/notes/B1b.md` in full, especially "Record mapping for B5, B6 and B7":
  - B1b's `training/`: `e1rm`, `bodyweightLoadKg`, `repsInReserve`, `strengthScore` and its helpers, `restSeconds`,
    `exerciseStats`, `workoutStats`, `workoutPrs`, `warmupSets`, `roundLoadDownOnTie`, `plateLoad`;
  - B1b's `body/`: `weightTrend`;
  - B2's `text/normalize.ts` and `schema/catalog.ts`;
  - B4a's `db/index.ts`, including the `meta` accessors for `restTimer`, the catalog status hook and its note on the
    boot's rest-timer restore hook;
  - B1d's additions (read `docs/notes/B1d.md`): in `schema/`, `GymProfile`, `GymSettings`, `GYMS_MAX`,
    `GYM_NAME_MAX`, `DEFAULT_GYM_ID`, `GYM_EQUIPMENT` and `APPARATUS`; in `training/gym-fit.ts`, `activeGym`,
    `fitsGym`, `missingFor`, `GYM_PRESET_IDS`, `GYM_PRESETS`, `gymFromPreset`, `presetOf`, `canonicalGym`,
    `rankSubstitutes`, `customExerciseCandidate` and `SubstitutionCandidate`; in `training/substitution.ts`,
    `SUBSTITUTE_MIN_SCORE`.

## Deliverables
All paths under `apps/web/src/` unless stated.

1. **Routes** (`features/training/routes.tsx`), paths exactly as ARCHITECTURE §3.3:
   - `/train`: the hub (deliverable 2);
   - `/train/workout/$id`: the logger for an active workout, or a past workout in view and edit mode. An unknown or
     deleted id renders the not-found page;
   - `/train/history`;
   - `/train/exercises` and `/train/exercises/$id`: `new` opens the custom exercise editor, a custom exercise's id
     opens it for editing, and a catalog id opens its detail.
   - Build the route tree so B6b can add `/train/routines[/$id]` and `/train/programs[/$id]` with small, additive
     edits. Say how in your note. Never link to a route that doesn't exist yet.
2. **Train hub (`/train`)**, as D1 specifies, minus B6b's parts:
   - "Start empty workout" in 1 tap: it creates the workout and opens the logger;
   - when a workout is active, "Workout in progress · \<name\> (\<elapsed\>)" with Resume instead;
   - quick-access tiles for Exercises and History, with counts;
   - recent workouts (5) with duration, working sets and PR count;
   - a new user's empty state that looks intentional.
   - Compose the hub from an ordered list of sections in `features/training/hub/sections.ts`, so B6b can add Up next,
     Routines, Programs, "Choose a starter program" and the deload banner without rewriting it.
3. **Exercise library (TR-1).**
   - Data: `catalogExercises` plus live `customExercises`, through the `db/` hooks. `useExercise(id)` and
     `exerciseName(id)` resolve both catalog (`fx:…`) and custom ids. An archived custom exercise keeps its name with
     an "Archived" badge; an id that is not loaded yet shows a skeleton, then "Exercise not found".
   - Search: instant, on the main thread. Build a MiniSearch index (already installed) lazily inside this route's
     chunk over name and aliases, tokenized with B2's `normalize`; prefix and fuzzy matching (one edit). Filters:
     muscle (primary or secondary), equipment, custom only, and "Fits \<gym\>" (deliverable 21). p95 under 50 ms on
     the full catalog. Export `searchExercises(query, filters)` for the add-exercise sheet, which also lists recent
     exercises first.
   - Detail: MuscleMap, equipment and load type in plain words (D1), numbered instructions, the
     `ExerciseHistoryPanel` (deliverable 16) and exercise preferences.
   - Exercise preferences: rest timer, load increment, default bar, Resume progression (only when paused), notes.
     Write them with `upsertByKey` on `exercisePrefs` (logical key `exerciseId`, §4.10).
   - While the catalog is loading, show D1's notice; custom exercises stay usable.
4. **Custom exercises (TR-2).**
   - D1's editor fields, validated with B1's schema (names ≤ 200 characters).
   - Archive instead of delete (`archived: true`) with Undo. Archived exercises leave search and pickers, but past
     workouts still show their names.
   - D1's calm note that custom exercises are not in the v1 Strength Score.
5. **Logger (TR-3).**
   - **Start.** `put` a `workouts` record: `status: 'active'`, `day` (the local day from `lib/dates.ts`),
     `startedAt`, an editable default name from D1's content guide, `bodyweight` (deliverable 9). This device keeps
     one active workout: Start offers Resume when one exists.
   - **Exercise cards** as D1 shows them: a set badge with its kind (warm-up, working, drop, failure; tap to change),
     Previous, weight, reps, effort per `settings.training.effort` (RIR, RPE or hidden), and the ✓
     `SetCompleteSwitch` (`<input type="checkbox" switch>`).
   - **Planned rows are computed, never stored** (§4.9). A set record is created with `put` on its first edit or
     completion. Its `order` is the midpoint between its neighbours.
   - **Previous** (computed on demand, §6): for row n of a kind, the n-th set of that kind in the most recent
     `completed` workout that contains the exercise, read through the `[exerciseId+completedAt]` index. Tapping
     Previous copies it into the row.
   - **Prefill seam** `features/training/logger/prefill.ts`: one exported function that returns the planned rows of an
     exercise slot (count, kind, weight, reps, effort). In B6a it repeats the last session's working sets, or offers 3
     empty rows when there is no history. B6b replaces its body with routine targets and progression suggestions, so
     keep its input and output types small, documented and tested.
   - **1-tap completion.** ✓ on a prefilled row writes the set with its prefilled values and `completedAt`. It is
     persisted within 100 ms and survives a reload or force-quit. Unchecking clears `completedAt`.
   - Add set copies the previous row. Deleting a set has Undo (`remove` → `restore`).
   - **Input.** On a coarse pointer, tapping weight, reps or effort opens the docked `WorkoutNumberPad` (no OS
     keyboard): digits and decimal, ± the exercise's increment (`exercisePrefs.increment`, else the catalog's
     `defaultIncrement` in the user's unit), D1's unit switch, a plates shortcut, and "Done & ✓". On desktop, type in
     the cells (typed numbers follow the numeric-input rule in `_feature-common.md` §7; steppers elsewhere, such as
     the rest defaults, use `NumberField` with `formatOptions={{ useGrouping: false }}`); Tab and Enter move between
     them.
   - **Units.** Weights are stored as entered (`Measure`) and converted only with `core/units`.
   - **States** per D1: loading skeletons, read-only records (`v` newer than this app knows, §4.7), long workouts with
     a sticky header. If a write fails (for example a full quota), show an assertive banner with links to `/data` and
     `/diagnostics`, and never drop the user's input silently.
6. **Rest timer (TR-4)**, exactly as ARCHITECTURE §3.6:
   - State lives in `meta.restTimer` through B4a's accessors. Remaining time is `endsAt − Date.now()`, rendered once a
     second.
   - **Restore.** The shell slot reads `meta.restTimer` when it mounts, so a reload resumes the countdown. Use B4a's
     boot hook (see its note) for anything that must run earlier. Clear a timer whose workout is no longer active.
   - Auto-start on ✓ when `settings.training.autoStartRest` is on. The duration comes from core `restSeconds`, passing
     its named fields: the slot's `restSec`, then `exercisePrefs.restSec`, then
     `settings.restDefaults[restClass]` of the catalog or custom exercise.
   - −15 s, +15 s and Skip rewrite `endsAt`. v1 has no pause (D1 shows none), so `pausedRemainingSec` stays null.
   - **On completion:**
     - a short Web Audio tone when `settings.training.sound` is on, from an `AudioContext` created or resumed inside
       the ✓ tap's handler (no audio asset);
     - switch haptics when `settings.training.haptics` is on, behind feature detection. Whether a script-driven
       switch toggle gives haptics needs a real iPhone (§19 #10, KNOWN_ISSUES K5): record that in your note;
     - always a visible banner.
   - Announce only at start, at 10 s left and at completion (§16, D1).
   - The copy says alerts work while the app is open; background alerts wait for B9.
   - **Shell slot:** the floating active-workout bar (name, elapsed time, rest countdown and its controls), visible on
     every screen during a workout, above the iPhone tabs. Tapping it returns to the logger. While U1f's
     `useUpdateWaiting()` (`lib/updateStatus.ts`) is true, its subtext reads "Update installs after your workout"
     (components.md §4.6; B8 defers the update itself).
7. **Supersets (TR-5).**
   - Group and ungroup exercises (`supersetGroup`), with D1's badge.
   - A round is set n of each exercise in the group. Completing a set starts no rest until the last exercise of the
     round; then the rest is `restSeconds` of that last exercise.
   - After ✓, focus moves to the next row of the round (keyboard and VoiceOver).
8. **Warm-ups and plates (TR-6).**
   - **Warm-ups** inserts core `warmupSets` for the first working set's load, using `settings.equipment` and the
     exercise's bar (`exercisePrefs.barId`, else the first bar). They become `warmup` set records above the working
     sets, written in **one** `putMany` with **one** Undo. Warm-ups never count toward hard-set volume or PRs.
   - **Plate sheet** for load types that use plates (§4.8): `plateLoad` per side with the selected bar, the plate
     pairs and the collars; a stacked-plate drawing plus text ("Per side: 25 + 5 + 1.25 kg"); and the nearest
     achievable lower and upper loads when the inventory can't make the target. Tapping one sets the row's weight.
9. **Bodyweight and cardio (TR-7).**
   - At workout start, copy the latest trend weight into `workouts.bodyweight`. Compute it with core `weightTrend`
     over the live `bodyMetrics` weight records, read through the `db/` hooks. Don't import `features/body`: B7a owns
     the `weightTrend` cache and runs in parallel with you. Show the date of the weight used. If there is no weigh-in,
     ask for today's bodyweight inline the first time a bodyweight exercise is added, and store it only in
     `workouts.bodyweight`.
   - `bodyweight` load type: "BW + added" or "BW − assist" (a negative weight means assistance). Its load for stats is
     `bodyweightLoadKg` with the exercise's `bodyweightFraction`.
   - The `reps`, `time`, `distanceTime` and `weightTime` tracking modes swap the columns as D1 shows: duration (m:ss)
     and distance in the user's unit. An inline stopwatch fills the duration.
10. **Editing (TR-8) and the pain flag (PG-6).**
    - The exercise `•••` menu per D1:
      - reorder with Move up / Move down buttons plus a drag handle;
      - Replace, which opens the swap sheet of deliverable 21 and keeps the logged sets: update the slot's and its
        sets' `exerciseId` in one `putMany`;
      - Group into superset;
      - rest timer duration (the slot's `restSec`);
      - add a note;
      - Remove exercise: the slot and its sets in one write, with Undo.
    - Workout name and notes.
    - **Pain flag**, from a set badge or the exercise menu:
      - set `pain: true` on the set;
      - pause progression with `upsertByKey` on `exercisePrefs`: `{progressionPaused: true, pausedReason: 'pain'}`;
      - show D1's calm banner with the safety wording of science §13 and the content guide.
      - "Resume progression" in exercise preferences clears the pause: `{progressionPaused: false, pausedReason:
        null}` (the schema rejects a reason without a pause).
    - Past workouts open on the same route in view and edit mode; edits persist immediately.
    - **Delete** a completed workout (from history or its page): `remove` the workout and all its sets, with Undo.
    - **Discard** an active workout: set `status: 'discarded'` and `endedAt`, keeping its sets, with Undo back to
      `active`. A discarded workout never appears in history, stats, Previous or PRs.
    - **Two active workouts** (two devices, §4.9): D1's banner with Finish other / Discard other.
    - Every training query joins sets to their workout and counts only sets of `completed` workouts, plus the open
      workout in the logger. Sets whose workout is missing, deleted or discarded are ignored.
11. **Finish summary (TR-9).**
    - Finish sets `status: 'completed'` and `endedAt`, clears `meta.restTimer` and releases the wake lock.
    - The summary, as D1 shows it:
      - duration, working sets and volume in the user's unit;
      - PRs from core `workoutPrs` against the history before this workout (e1RM, rep and volume badges);
      - the muscles worked, on the MuscleMap;
      - Strength Score before → after, computed on demand through deliverable 13. If the profile lacks what the score
        needs (equation sex, bodyweight), say so calmly and link to `/targets`, where B7a keeps the profile fields.
        Unscored groups count as 0 (PRD PR-1, science §9 item 6), so the score never drops for training more. Name
        groups scored for the first time ("Arms now counts toward your score") from core's change helper, and while
        coverage is below 5/5 show the overall as "Building · n/5 groups" with no level label.
    - "Save as new routine": `features/training/logger/saveAsRoutine.ts` writes a `routines` record from the workout
      (exercises, set count, rep range from what was done, rest, superset groups, progression rule `double`). B6b adds
      "Update routine template" and the share card. A routine holds at most `ROUTINE_EXERCISES_MAX` (30) slots: for a
      longer workout, disable the action and say why.
    - An active workout resumes after an app restart: the hub and Today show Resume, and the rest timer is restored.
      A workout started on another device appears after sync: Today, the Train hub and the ActiveWorkoutBar show it
      with Resume. The rest timer is device-local and doesn't carry over. `useActiveWorkout()` returns the most
      recently started (`startedAt`) workout with `status: 'active'`, whichever device started it. Unit test: write
      an active workout with B4a's `putMerged('workouts', record)` (as B4b's pull does) and assert that the bar and
      Today show Resume. Q1 tests the two-device path end to end.
12. **Wake lock.** While a workout is active and `settings.training.wakeLock` is on, hold
    `navigator.wakeLock.request('screen')`. Re-acquire it on `visibilitychange → visible` and release it on finish or
    discard. Feature-detect, and do nothing where it is unsupported.
13. **Strength Score mapping (`features/training/strength.ts`).** The one place that maps records to core's
    Strength Score inputs, following B1b's Record mapping:
    - completed working sets of completed workouts only;
    - `toKg` for weights, and `bodyweightLoadKg` for bodyweight exercises;
    - the catalog's `anchor` and `kx`, and the per-hand dumbbell-bench doubling;
    - `settings.profile.equationSex` and the trend bodyweight.
    - Custom exercises and exercises without an anchor are not scored.
    - Export it: B7b's `strengthHistory` must use the same mapping. Export it as a pure, non-React function (S2
      review), because B7b calls it inside a derived-cache compute:
      `toScoredSets(sets: readonly SetRecord[], ctx: { exercises: ReadonlyMap<ExerciseId, ExerciseInfo>; prefs:
      ReadonlyMap<ExerciseId, ExercisePref>; bodyweightKgOn: (day: Day) => number | null }): ScoredSet[]`, where
      `ExerciseInfo` carries `anchor`, `kx`, `bodyweightFraction` and the equipment. Name the exact types in your note.
14. **MuscleMap (`features/training/components/MuscleMap.tsx`).**
    - An original SVG (no copied artwork) with front and back views that covers every `Muscle` of §4.8.
    - Two modes: primary and secondary highlighting, and a 0–1 heat level per muscle for B7b's heatmap.
    - Token colours only. It stays readable in forced colours and without colour vision: use a pattern or outline,
      never colour alone.
    - A text alternative that lists the muscles.
15. **Derived data.** `exerciseStats` (§6) through `getDerived` / `useDerived`, computed by core `exerciseStats` from
    `sets` and `workouts`, with an exported `calcVersion`. Per exercise: best e1RM, PRs (weight, reps at a weight,
    e1RM, volume), last session. Its `inputTables` also include `customExercises` and `catalogExercises`: B4a bumps
    the catalog stores' table versions after a catalog load, so the cache recomputes once the catalog arrives. They
    include `bodyMetrics` too (ARCHITECTURE §6, A1x): a bodyweight set in a workout whose `bodyweight` is null uses
    the trend weight on that workout's date, so a new weigh-in can change its stats. With no weigh-in at all, that
    set's load-based stats (e1RM, weight PRs, volume) are skipped.
16. **`ExerciseHistoryPanel`.** The last 3 sessions, PRs and best e1RM from `exerciseStats`. It appears in the desktop
    logger's inspector (D1) and on the exercise detail. B7b later links it to `/progress/exercise/$id`.
17. **Contributions.**
    - Today card "training": when a workout is active, "Workout in progress · \<name\> (\<elapsed\>)" with Resume;
      otherwise Start empty workout and the last workout's summary. B6b turns it into Up next.
    - Quick action Start workout: 1 tap; it resumes the active workout if there is one.
    - Shell slot: the active-workout bar with the rest timer (deliverable 6).
    - Commands scoped to `/train` (U1's command scopes): `a` (add exercise), `r` (skip rest), `p` (plates for the
      focused exercise), Mod+Enter (complete the focused set).
    - Settings sections `training` (effort, auto-start rest, rest defaults, wake lock, haptics, sound) and `equipment`
      (titled "Gyms & equipment": the gym profiles of deliverable 21, then bars, plates and pairs, collars,
      dumbbells), as D1 specifies. B6b adds the readiness toggle
      (`settings.training.readinessPrompt`) to `training`.
18. **Exports for other features** (in `features/training/index.ts`), each with its return type documented:
    `useExerciseStats`, `getExerciseStats`, `useExercise`, `exerciseName`, `searchExercises`, `MuscleMap`,
    `ExerciseHistoryPanel`, `useActiveWorkout()` (B8 uses it so an app update never reloads during a workout), the
    Strength Score mapping `toScoredSets` of deliverable 13, `worstCaseWorkoutBytes` of deliverable 20, and
    `useGyms`, `writeGyms`, `prepareGyms`, `useSubstitutionLookup`, `getSubstitutionLookup`, `GymSwitcher` and
    `GymEquipmentChecklist` of deliverable 21.
19. **Core.** If you need a pure function that B1b didn't write, add it as a new file in
    `packages/core/src/training/` with tests.
20. **Record size guards** (KNOWN_ISSUES K17). A workout record holds at most `WORKOUT_EXERCISES_MAX` (40) slots,
    slot notes of at most `SLOT_NOTE_MAX` (500) characters, workout notes of at most `NOTE_MAX` (2,000), and its
    canonical JSON must stay within `MAX_RECORD_BYTES` (40,960). Before every write that grows a workout or a routine
    (add or replace an exercise, add a note, group a superset, save as routine), build the would-be record and check
    it with B1's schema and `canonicalByteLength`. If it would not fit, disable the action and explain why in D1's
    voice (`content.md`); D1 has no copy for this yet, so add yours to your note. A write must never fail on size.
    Show a character counter on slot notes near the limit. New workouts have `programId` and `programDayIndex`
    both null (the schema requires both or neither) and `gymAdapt` null (B1d; only B6b-1's `Adapt for <gym>`
    sets it).
    - "Save as new routine" checks the worst case of the workout it will later start: every slot carrying a
      32-character suggestion reason, a header with `programDayIndex` 100,000, and a `gymAdapt` holding
      `ROUTINE_EXERCISES_MAX` (30) keys. Put that check in one exported function,
      `worstCaseWorkoutBytes(routineDraft)` in `features/training/index.ts`, so B6b's routine editor reuses it and
      only one implementation exists (S2 review).
21. **Gym profiles and equipment fit (PG-8).** Design: `screens/train.md` "Gyms and equipment fit (PG-8)",
    `screens/account-settings-data.md` and `content.md` §6.
    - **State:** `useGyms()` returns `{ gyms, active }`, where `active` is `activeGym(settings.gyms)` (total: a
      settings record without `gyms` reads the default profile). `prepareGyms(next): GymSettings` is pure: it
      applies `canonicalGym` to every profile, validates the result with `GymSettings` and throws if it is invalid.
      `writeGyms(next)` puts `prepareGyms(next)` as the `gyms` field over the current settings record (one merge
      unit; `docs/task-specs/B1d.md`). It is the only writer of `settings.gyms` outside onboarding, where B6b-1's
      step slot returns `{ gyms: prepareGyms(next) }` from `settingsPatch` (B7a1 deliverable 3). B6b uses all three.
    - **Lookup:** `getSubstitutionLookup(): Promise<ReadonlyMap<string, SubstitutionCandidate>>` builds the map of
      the loaded catalog plus the live, non-archived custom exercises (`customExerciseCandidate`) outside React
      (B6b-1's onboarding `commit` uses it); `useSubstitutionLookup()` returns the same map, rebuilt only when that
      data changes.
    - **`GymSwitcher`:** a button reading "Training at: \<gym\>" that opens the list of gyms (a React Aria menu,
      complete by keyboard and screen reader); picking one writes `activeId` through `writeGyms`. It renders only
      with 2 or more gyms: on the hub and in the add-exercise sheet's header. B6b adds it to Up next and Today.
    - **"Fits \<gym\>" chip:** a text `ToggleButton` (`aria-pressed`) styled like the library's filter chips. When
      on, it keeps only exercises that pass `fitsGym(exercise, active)` (a `searchExercises` filter). It starts on in
      the add-exercise sheet during a workout (remembered in memory for that workout) and off in the library. Rows
      the gym can't do show their "Needs …" line from `missingFor` (for example "Needs a bench"); custom exercises
      fit by their equipment.
    - **Swap sheet** (Replace, deliverable 10): "Suggested for \<gym\>" lists
      `rankSubstitutes(target, lookup.values(), active, { limit: 8, minScore: SUBSTITUTE_MIN_SCORE, exclude })`,
      where `exclude` holds the exercise ids of the workout's other slots, each row with its reason label ("Same
      movement" for `samePattern`, "Same main muscles" for `sharedPrimary`). Search follows, with the chip on.
      "Show all equipment" reruns the list with `includeUnavailable: true`, and rows that don't fit show their
      "Needs …" line. With no suggestions, show `content.md` §6's empty state.
    - **Settings > Gyms & equipment** (the section slug stays `equipment`): the gyms, each with its name, its preset
      label (`presetOf`) or else the labels of its ticked items, and an "Active" badge on the active one. Every
      change goes through `writeGyms`.
      - **Add gym** asks for a preset and creates `gymFromPreset(preset, { id, name })` with a new UUID and the
        preset's label as its name. With `GYMS_MAX` gyms it is disabled and says "You can keep up to 5 gyms."
      - Each gym can be renamed (trimmed, 1–`GYM_NAME_MAX` characters), edited with `GymEquipmentChecklist` (every
        `GYM_EQUIPMENT` and `APPARATUS` item with its `content.md` §6 label, the note "Bodyweight exercises always
        count." and **Start from a preset**), made active (**Set as active**) or deleted (**Delete gym**, with
        Undo). The last gym can't be deleted; deleting the active gym makes the first remaining one active, and
        Undo restores both.
      - Export `GymEquipmentChecklist` as a controlled component (`value` and `onChange` of a `GymLike`) for B6b's
        onboarding step.
      - The bars, plates, collars and dumbbells editor stays below the gyms and serves every gym in v1.
    - All of it works offline with no account.

## Tests
Everything in `_feature-common.md`, plus:
- **Speed target (D1):** complete a prefilled set with exactly 1 tap. Assert the set is in IndexedDB within 100 ms of
  the tap (poll the database from `page.evaluate`) and is still there after `page.reload()`.
- **Rest timer:** starts on ✓ with the duration from the chain in deliverable 6; −15 s, +15 s and Skip work; the
  remaining time survives a reload.
- **Superset:** no rest after the first exercise of a round; the last exercise's rest after the last one.
- Warm-ups insert as one Undo. The plate sheet for a load the inventory makes exactly, and for one it can't.
- Replace keeps the logged sets. Remove exercise, delete workout and discard workout each undo cleanly.
- The finish summary shows a PR for a set that beats the seeded history, and the Strength Score change for a seeded
  profile.
- **Exercise search:** p95 under 50 ms over at least 200 mixed queries on the full catalog (Chromium); a typo within
  one edit matches; aliases match.
- **Unit tests:** the prefill seam; the Previous mapping; the rest-duration chain; the superset rest rule; the
  Strength Score mapping (dumbbell doubling, bodyweight load, unscored custom exercises); the `exerciseStats` compute
  ignoring warm-ups, discarded and deleted workouts and orphan sets.
- **Wake lock:** a unit test with a mocked `navigator.wakeLock` (acquire, re-acquire on visible, release on finish).
- **Size guards:** adding the 41st exercise is disabled with the explanation; a slot note stops at 500 characters;
  a workout padded close to `MAX_RECORD_BYTES` disables the next growing action and writes nothing; save as routine
  is disabled for a 31-slot workout.
- **SetRow:** a Playwright test that renders the real SetRow in the tool's four container widths (722, 332, 306 and
  280 px) at root font scales 0.875× to 3× (at least every 0.125×) and asserts zero horizontal overflow of every row
  and cell.
- **Gyms (PG-8):** the chip starts on in the add-exercise sheet and off in the library; the lookup leaves out
  archived custom exercises; the swap sheet calls `rankSubstitutes` with `limit: 8`, `SUBSTITUTE_MIN_SCORE` and the
  workout's other exercise ids; "Show all equipment" adds rows that don't fit, with their "Needs …" line. Settings:
  add from a preset, rename (trimmed; empty is rejected), a checklist edit stores canonical order, the last gym
  can't be deleted, deleting the active gym activates the first remaining one and Undo restores both, a sixth gym
  is disabled, and a settings record without `gyms` reads the default profile. `prepareGyms` returns canonical
  profiles and throws on an invalid set (six gyms, an unknown `activeId`).
- **E2E (PG-8):** with a "Dumbbells & bench" gym active, Replace on Barbell Bench Press lists Dumbbell Bench Press
  under "Suggested for Dumbbells & bench" and no barbell exercise until "Show all equipment" is on.

## Allowed paths
- `apps/web/src/features/training/**`, except `routines/` and `programs/`.
- New files in `packages/core/src/training/` with their tests, and their export lines in that folder's `index.ts`.
- The shared files listed in `_feature-common.md`.
