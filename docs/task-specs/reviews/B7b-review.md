# B7b-review — Independent review of task B7b (progress: Strength Score, exercise history, volume, trends)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: B7b (`docs/task-specs/B7b.md`), author **claude-sonnet-5-5**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b7b-progress` (branch `Kav1n/b7b-progress`).
- Output: `docs/notes/B7b-review.md`, committed alone as `docs(notes): B7b review`.
- Extra reading: PRD §6.5 TG-2, §6.8 PR-1–PR-7, §6.12 PL-6; `docs/design/screens/progress.md` Routes 1–5,
  `screens/today.md` and `screens/body.md` Route 1; ARCHITECTURE §6 and §16; `docs/KNOWN_ISSUES.md` K6, K7, K15;
  `docs/notes/B4a.md` (D6), `docs/notes/B6a.md` (D13 `toScoredSets`) and `docs/notes/B7a.md` (`useWeightTrend`,
  `useNumbersLight`); core `strength-score.ts` (`strengthLevel`).

## Focus items (in addition to the common checks)
1. **Core stays read-only.** `git diff Kav1n/feat-fitness-nutrition-app...HEAD -- packages/core` is empty, and
   `features/progress/` re-implements no band, DOTS, decay or threshold maths. `strengthHistory` calls B6a's
   `toScoredSets(sets, ctx)` with `ctx.exercises` from `catalogExercises` plus `customExercises`, `ctx.prefs` from
   `exercisePrefs`, and `ctx.bodyweightKgOn` from the same filtered trend as the weekly `bodyweightKg`: with a
   mid-week weigh-in, per-set and per-week body weight must agree.
2. **Levels.** Below 5/5 the score reads "<overall> · Building · <n>/5 groups" with no level, and adding a fifth group
   never lowers `overall`. At 5/5 the label comes from core `strengthLevel`: a score of 50 shows "Beginner", and
   199/200, 299/300, 399/400 and 499/500 switch exactly at the core bands (Beginner 0–199 … Elite 500–600). No
   "Starter" or other invented level appears anywhere (grep `copy.ts`). A missing weigh-in links to `/body`; missing
   or `'neither'` `equationSex` links to `/targets`; 0 scored lifts lists the 7 anchors.
3. **Weekly history.** Each week ends the day before the next `settings.training.weekStart` (try Monday and Sunday;
   the last point is today). Only sets with `weekEnd − 180 < day ≤ weekEnd` count: a set exactly 180 days old drops
   out and a future-dated set never leaks in. Weeks before the first weigh-in are `null`, drawn as gaps with "No
   weigh-in yet"; `excludeFromTrend: true` weigh-ins and tombstones are ignored.
4. **Five-year budget.** Run the ≈ 260-week, 50,000-set fixture and report the time against ARCHITECTURE §16's
   idle-compute budget. Read the code: one pass with a sliding 180-day window, not a full rescan per week.
5. **Catalog refresh.** Compute before the catalog loads (0 scored groups), then load the fixture catalog with no set
   write: both caches recompute through B4a D6's `tableVersions.catalogExercises` bump. `inputTables` match the spec
   exactly (7 tables for `strengthHistory`, 5 for `weeklyVolume`), both `*_CALC_VERSION` constants are exported, and
   changing `weekStart` or a freshness reset recomputes `weeklyVolume`.
6. **Volume buckets (B7b.md:115–117).** Secondary muscles count 0.5 set; warm-ups and RIR > 4 count 0. The map
   shades `--muscle-0..4` for `0`, `0 < x ≤ 5.5`, `5.5 < x ≤ 10`, `10 < x ≤ 20` and `> 20` sets, with no gaps: 0.5
   and 5.5 are `--muscle-1`, 6 and 10 are `--muscle-2`, 10.5 and 20 are `--muscle-3`, and 20.5 is `--muscle-4`. Only
   above 20 shows the neutral "More volume, diminishing returns", never red. The 6–20 band is marked; map and 17-row
   table cross-highlight on selection and keyboard focus; say what an unaligned `?week=` does.
7. **Freshness reset.** Recovery % is computed at read time: advance the clock 24, 48 and 72 h with no DB write and
   the values change. **Reset to 100%** (44×44 px) checks `MUSCLE_SLUG_RE`, writes `settings` through `db/` `put`,
   announces "Reset <muscle> to 100% fresh" and Undo writes back the exact previous map. Seed 64 keys: a key not in
   `MUSCLES` is evicted before any known muscle, otherwise the oldest timestamp. The note records K15.
8. **Exercise history.** `/progress/exercise/$id` resolves `fx:…` and `custom:…`; unknown or tombstoned ids are
   not-found. Only completed workouts count; Best e1RM rounds to 0.5 kg / 1 lb with "est."; `loadAtReps` covers 1–12;
   `time` and `distanceTime` exercises get their own cards; one session shows "Log 2 sessions to plot a trend line".
   The only B6a edit is the link in `ExerciseHistoryPanel`; the exercise-detail route file is untouched.
9. **Nutrition trends.** `?range=` is 7, 30 or 90 (default 30); fewer than 3 logged days shows D1's empty state;
   over-target uses `--nutrition-over`. The 11 micronutrients always say "Based on {knownDays} of {daysLogged} logged
   days", never count missing as 0 and cope with `goal === null`. Adaptive Expenditure comes from
   `adaptiveExpenditure.ts` calling core `adaptiveTdee` (or B7c's `useTdee` if B7c merged first), shows
   `estimate ± sd` with U+00B1, and no `'tdee'` derived key is registered (grep).
10. **Numbers-light.** Read through B7a1's `useNumbersLight()`. `/progress/nutrition` drops the Daily Calories chart,
    the Energy average card and Adaptive Expenditure, and keeps Macro Split, macros, fiber, water, micronutrients and
    days logged. The Body trends card is hidden on `/progress`; the DOTS breakdown says "Normalised by your body
    weight" instead of a figure.
11. **Body trends and Overview.** Body trends use B7a's `useWeightTrend()`, sign `weeklyWeightRate` with U+2212 and
    show no weight projection of any kind. The Today card is `progress-summary` with `order: 50`; the 12-week calendar
    has a summary and a data table. Make one Overview card throw: its `ErrorState` offers Retry and `/diagnostics`
    while the other cards still render.
