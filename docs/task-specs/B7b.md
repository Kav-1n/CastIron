# B7b — Progress: Strength Score, exercise history, volume, freshness, nutrition & body trends

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover).
- Model: claude-sonnet-5-5-high (reviewer: gemini-4-neon-high).
- Worktree: new child of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes (`npm run data:ensure`). Worktrees don't share `node_modules`.
- Depends on B5a, B6a, B7a1 and B7a2 (and through them U1, B4a, B1, B1b and B2), all merged into your base.
- Area: `apps/web/src/features/progress/` (plus one link wire-up in B6a's `ExerciseHistoryPanel` / exercise detail).

## Goal
Build Castiron's unified analytics screens: the monotone Strength Score (0–600 overall and five muscle groups, weekly
history, and heuristic threshold tables), per-exercise PRs and trend charts, weekly hard-set volume with an anatomical
heatmap and estimated muscle freshness (with per-muscle reset), 7/30/90-day nutrition and micronutrient trends, the
Progress body-trends summary, and the 12-week training calendar. Every chart pairs series with non-colour cues, a
plain-English summary and a data-table toggle, and every screen honours WB-1 and WB-2 Numbers-light.

## Read
- `docs/design/screens/progress.md` Routes 1–5 in full (`/targets` belongs to B7a1; link to it, don't rebuild it),
  `screens/today.md` (slot `50` Weekly Summary / Strength snapshot card), `screens/body.md` Route 1, `components.md`
  §§4.7, 4.8 and 5.1 (`ChartContainer`, `MuscleMapSVG`, `data-ui` hooks), `tokens.md` §2 (series 1–6 strokes/markers
  and `--muscle-0..4`), and `content.md` §§1–3 (rounding, `±`/`−`, WB-1, WB-2 Numbers-light).
- PRD §6.5 TG-2 (Adaptive TDEE card on `/progress/nutrition`), §6.8 PR-1–PR-7, §6.12 PL-6, §6.13 WB-1 and WB-2.
- ARCHITECTURE §2.1, §3.3 (`/progress` routes), §4.8–4.9 (`sets`, `workouts`, `bodyMetrics`, `settings.freshnessResets`,
  `settings.training.weekStart`), §6 (derived caches: you own `strengthHistory` and `weeklyVolume`, and read
  `nutritionDaily`, `exerciseStats` and `weightTrend`), §16.
- `docs/KNOWN_ISSUES.md` K6, K7, K15, K18; `docs/research/science.md` §§2, 5, 8, 9, 11 and 13.
- Core and feature APIs you call (`docs/notes/B1.md`, `B1b.md`, `B4a.md`, `B6a.md`, `B7a1.md`, `B7a2.md`):
  - `@castiron/core/training`: `strengthScore`, `anchorScore`, `dotsPolynomial`, `strengthDecay`, `strengthLevel`,
    `STRENGTH_RULE`, `STRENGTH_THRESHOLDS`, `DOTS`, `ANCHOR_VARIATIONS` (`strength-score.ts`), `weeklyVolume`,
    `muscleFreshness`, `VOLUME_RULE` (`volume.ts`), `e1rm`, `E1RM_RULE` (`e1rm.ts`), `CALC_VERSION`;
  - `@castiron/core/nutrition`: `nutritionTrend`, `NUTRITION_TREND_DAYS` (`trends.ts`), `micronutrientReferences`,
    `DAILY_REFERENCE_FRACTION` (`micros.ts`), `bmr`, `formulaTdee`, `ageInYears` (`energy.ts`), `adaptiveTdee`
    (`tdee.ts`);
  - `@castiron/core/body`: `weightTrend`, `weeklyWeightRate` (`trend.ts`);
  - `@castiron/core/schema`: `MUSCLES`, `ANCHORS`, `NUTRIENT_KEYS`, `FRESHNESS_RESETS_MAX` (64), `MUSCLE_SLUG_RE`,
    `SINGLETON_IDS`, `addDays`, `diffDays`, `weekdayOf`, `toKg`, `toCm`;
  - `apps/web/src/db/index.ts` (B4a: `getDerived`, `useDerived`, `getNutritionDaily`, `useNutritionDaily`,
    `getTargetsRange`, `useSettings`, `useTargets`, `put`);
  - `apps/web/src/features/training/index.ts` (B6a: `toScoredSets`, `useExerciseStats`, `getExerciseStats`,
    `useExercise`, `exerciseName`, `MuscleMap`);
  - `apps/web/src/features/body/index.ts` (B7a2: `useWeightTrend(): { points, latest, weeklyRateKg } | undefined` for
    React reads; `points` is core `weightTrend`'s result). Non-React computes (the `strengthHistory` derived cache and
    `adaptiveExpenditure.ts`) read `bodyMetrics` rows of `kind: 'weight'` through `db/`. They drop rows with
    `excludeFromTrend: true` and tombstones exactly as B7a2 does, then call core `weightTrend`. Read Numbers-light
    with B7a1's `useNumbersLight()` from `features/targets/index.ts`.

## Deliverables
All paths under `apps/web/src/` unless stated.

1. **Routes & sub-navigation** (`features/progress/routes.tsx`; PR-1–PR-7, PL-6, `screens/progress.md` Routes 1–5,
   ARCHITECTURE §3.3):
   - `/progress` (Overview; desktop sub-nav `Tabs` `Overview | Strength Score | Volume & Freshness | Nutrition |
     Targets`, linking `Targets` to B7a1's `/targets`);
   - `/progress/strength` (`?range=3m|6m|1y|all`, default `'6m'`);
   - `/progress/exercise/$id` (`?metric=e1rm|topSet|volume&range=3m|6m|1y|all`; resolves `fx:…` and `custom:…` via
     B6a's `useExercise`, not-found on unknown/tombstoned ID);
   - `/progress/volume` (`?mode=volume|freshness&week=<YYYY-MM-DD>`, aligned to `settings.training.weekStart`);
   - `/progress/nutrition` (`?range=7|30|90`, default `30`).

2. **Derived caches owned by B7b** (`features/progress/derived.ts`, ARCHITECTURE §6):
   - **`strengthHistory` (`getDerived` / `useDerived`):**
     `inputTables: ['sets', 'workouts', 'settings', 'bodyMetrics', 'exercisePrefs', 'customExercises', 'catalogExercises']`,
     exported `STRENGTH_HISTORY_CALC_VERSION`. **Never re-implement Strength Score mapping:** call B6a's exported pure
     `toScoredSets(sets, ctx)` from `features/training/index.ts` (`B6a.md` D13), then evaluate core `strengthScore`
     using `settings.profile.equationSex`. For each week ending on the day before the next
     `settings.training.weekStart` (the last point is `today`), pass only sets with `day ≤ weekEnd` and
     `day > weekEnd − 180` (the decay window), `today: weekEnd`, and `bodyweightKg` set to the trend weight on or
     before `weekEnd` (from `bodyMetrics` `kind: 'weight'` with `excludeFromTrend: true` and tombstones dropped). When
     there is none, the week's point is `null`, drawn as a gap, and the table shows `"No weigh-in yet"`. Compute in one
     pass with a sliding 180-day window, so 5 years of history (≈ 260 weeks, 50,000 sets) stays inside ARCHITECTURE
     §16's idle-compute budget. Build `ctx.exercises` from `catalogExercises` plus `customExercises`, and `ctx.prefs`
     from `exercisePrefs`. Build `ctx.bodyweightKgOn` from the same filtered trend as the weekly `bodyweightKg` (the
     trend on or before the day, else `null`), so per-set and per-week bodyweight agree.
   - **`weeklyVolume` (`getDerived` / `useDerived`):**
     `inputTables: ['sets', 'workouts', 'customExercises', 'catalogExercises', 'settings']` (includes `'settings'` for
     `weekStart` and `freshnessResets`, and `'catalogExercises'` for muscle shares; B4a D6 bumps
     `meta.tableVersions.catalogExercises` and posts `tables` when the catalog loads, so both caches recompute
     automatically), exported `WEEKLY_VOLUME_CALC_VERSION`. Cache weekly hard-set totals per `Muscle` via core
     `weeklyVolume`, 12-week daily workout counts (for PR-7), `firstWorkoutAtMs`, and the trailing 14-day `MuscleSet[]`
     slice. Evaluate core `muscleFreshness(recentMuscleSets, { muscle, nowMs: Date.now(), trainingAgeWeeks, resetAtMs:
     settings.freshnessResets[muscle] })` at read time so recovery % updates as hours pass even without a DB write.

3. **Strength Score detail & explanation (`/progress/strength` & Overview card, PR-1, PR-6, WB-2, `screens/progress.md`
   Routes 1–2, ARCH §4.8, §6, §16, `content.md` §§1, 2.1, 3.3, K7):**
   - While `coverage.scored < 5` (`!complete`), show `<round(overall)> · Building · <scored>/5 groups` with **no level
     label** (`level === null`), counting unscored groups as `0` so training a new group never lowers `overall`. At
     `5/5`, show `<round(overall)> · <Level>` where `<Level>` is the label for core `strengthLevel(overall)`
     (`beginner` → `"Beginner"`, `novice` → `"Novice"`, `intermediate` → `"Intermediate"`, `advanced` → `"Advanced"`,
     `elite` → `"Elite"`). Never compute bands in the UI. The explanation table lists core's bands: Beginner 0–199,
     Novice 200–299, Intermediate 300–399, Advanced 400–499, Elite 500–600.
   - Missing weigh-in links calmly to `/body`; missing or `'neither'` `equationSex` explains that DOTS polynomials
     require a male or female curve and links to `/targets`; 0 scored lifts lists the 7 catalog anchors.
   - Render `strengthHistory` in `ChartContainer` (`data-ui="chart-canvas"`, `--chart-1` solid + circle markers, summary
     + `Show data table` toggle), the 5-group breakdown (`Legs`, `Back`, `Chest`, `Shoulders`, `Arms`) linking
     contributing lifts (via `useExerciseStats`) to `/progress/exercise/$id`, and the DOTS / 180-day decay / `kx` /
     `STRENGTH_THRESHOLDS` explanation badged **`Heuristic estimates`**. When `useNumbersLight()` is on (WB-2,
     `content.md` §3.3), omit the raw body-weight figure from the DOTS breakdown (`"Normalised by your body weight"`).

4. **Exercise history & PRs (`/progress/exercise/$id` + B6a wire-up, PR-2, PR-6, `screens/progress.md` Route 3, ARCH
   §5.1, §6, §16, `content.md` §2.1):**
   - Read PRs from B6a's `useExerciseStats` and sets via `[exerciseId+completedAt]` (`completed` workouts only): `Best
     e1RM` (`0.5 kg` / `1 lb`, `"est."`), `Heaviest set`, `Best set volume`, and expandable `loadAtReps` (`1–12` reps;
     duration/distance cards for `time` / `distanceTime` exercises).
   - `ChartContainer` for `e1RM | Top set | Volume` (`"Log 2 sessions to plot a trend line"` at 1 session) + RTS/Epley
     footnote + reverse-chronological session `Table` linking to `/train/workout/$workoutId` + `[Info]` link to
     `/train/exercises/$id`. Wire B6a's `ExerciseHistoryPanel` and `/train/exercises/$id` link to
     `/progress/exercise/$id` (`B6a.md` §16).

5. **Weekly volume, muscle heatmap & freshness (`/progress/volume`, PR-3, WB-1, `screens/progress.md` Route 4, ARCH
   §4.8–4.9, §6, §16, `components.md` §4.8, `content.md` §§1 and 3.1, K15):**
   - Toggle `Weekly volume | Freshness (est.)` + `?week=` stepper (`SplitPane` on desktop: sticky `MuscleMap` + legend
     left, 17-muscle React Aria `Table` right, cross-highlighted on selection and keyboard focus).
   - Volume mode shades `--muscle-0..4` (`0`, `0 < x ≤ 5.5`, `5.5 < x ≤ 10`, `10 < x ≤ 20`, `> 20` sets), marks the
     `6–20` target band, and shows neutral `"More volume, diminishing returns"` above 20 (never red, `content.md`
     §3.1). The ranges are contiguous and half-open, so a fractional total such as 0.5 sets always lands in a bucket.
   - Freshness mode shows D1's estimate banner, `0–100% fresh (est.)`, and a `44×44 px` **`Reset to 100%`** button per
     muscle that checks `MUSCLE_SLUG_RE`, caps `settings.freshnessResets` at `FRESHNESS_RESETS_MAX` (`64`; if full,
     evict the oldest key that is not in `MUSCLES`, otherwise the oldest timestamp), writes `settings`
     (`SINGLETON_IDS.settings`) via `db/` `put`, announces `"Reset <muscle> to 100% fresh"`, and offers Undo (writing
     back the exact previous map; note K15 in `docs/notes/B7b.md`: concurrent resets on two devices can lose one).

6. **Nutrition & micronutrient trends (`/progress/nutrition`, PR-4, PR-6, PR-7, TG-2, WB-1, WB-2, `screens/progress.md`
   Route 5, ARCH §5.1, §6, §16, `tokens.md` §2, `content.md` §§2.1, 3.1, 3.3):**
   - Query `useNutritionDaily(from, to)` and `getTargetsRange(from, to)` for `7 | 30 | 90` days and compute stats via
     core `nutritionTrend` (`< 3` logged days shows D1's empty state; above-target uses neutral `--nutrition-over`).
   - Charts (`ChartContainer`): (1) **Daily Calories vs Target** (`--chart-1` vs dashed `--chart-2`), (2) **Macro Split
     Over Time** (`--macro-protein` solid circle, `--macro-carbs` dashed square, `--macro-fat` dotted triangle —
     `tokens.md` §2), and (3) **Adaptive Expenditure (TG-2)** computed by a pure, uncached function
     `features/progress/nutrition/adaptiveExpenditure.ts` that calls core `adaptiveTdee` with the inputs of ARCHITECTURE
     §6's `tdee` row (`nutritionDaily`, trend weight with `excludeFromTrend` honoured, `checkIns`, `targets`,
     `settings`), showing `estimate ± sd` (`±` U+00B1), warm-up progress, or the pregnancy/lactation formula note. It
     registers no `'tdee'` derived key, because B7c owns it. If B7c has merged when you start, read `useTdee` from
     `features/targets/index.ts` instead of writing this function.
   - **Micronutrient averages (PR-7 Should):** 11 label nutrients vs core `micronutrientReferences` (graceful when
     `goal === null`), always reporting `"Based on {knownDays} of {daysLogged} logged days"` (missing never = `0`).
   - **Numbers-light (`useNumbersLight()`, WB-2, `content.md` §3.3):** omit the Daily Calories chart, Energy average
     card, and Adaptive Expenditure card; keep Macro Split, macros/fiber/water, micronutrients and days logged.

7. **Overview, body trends, 12-week calendar & Today card** (`features/progress/overview/`, `index.ts`; TD-1, PR-5–PR-7,
   WB-1, WB-2, `screens/progress.md` Route 1, `screens/today.md` Route 2, ARCH §3.4, §4.9, §16, `content.md` §§2.1,
   3.1, 3.3):
   - On `/progress`, assemble Strength Score, Weekly Volume, Nutrition (7d), **Body trends** (`PR-5`: raw dots
     `--chart-6` + EWMA trend `--chart-1` from the `points` of B7a2's `useWeightTrend()`
     (`{ points, latest, weeklyRateKg } | undefined`) & `bodyMetrics`, signed `weeklyWeightRate` with
     U+2212 `−`, latest non-weight measurement, data table, link to `/body` — **zero weight projections** per WB-1, and
     **card hidden** when `useNumbersLight()` is on per `screens/progress.md` Route 1), and the **12-week training
     calendar** (`PR-7` Should: SVG grid + summary + data table, plus recent PRs on desktop).
   - Contribute Today card `id: 'progress-summary'`, `order: 50` (`screens/today.md`), command-palette links, and
     per-card `ErrorState` boundaries (`Retry` + `/diagnostics`).

## Tests
Everything in `_feature-common.md`, plus:
- **Unit (Vitest):** `strengthHistory` delegates to B6a's `toScoredSets`, enforces `< 5/5` `"Building · n/5 groups"` (no
  level) → `5/5` `Beginner..Elite` (asserting a `5/5` score of `50` shows `"Beginner"`), monotonicity across load
  bumps/swaps/first-time groups, `excludeFromTrend: true` weigh-ins excluded, `null` gap weeks with `"No weigh-in yet"`
  before the first weigh-in, no future-set leakage (`day ≤ weekEnd`), and a 5-year sliding-window fixture (≈ 260 weeks,
  50,000 sets) staying within ARCHITECTURE §16's idle-compute budget; `weeklyVolume` includes `'settings'` and
  `'catalogExercises'` in `inputTables`, counts secondary = `0.5` (excluding warm-ups & `RIR > 4`), decays freshness at
  `24/48/72 h` without DB writes, honours `freshnessResets`, evicts non-`MUSCLES` keys before known muscles at 64 keys,
  and restores the exact prior map on Undo; `adaptiveExpenditure.ts` matches `adaptiveTdee` without registering `'tdee'`;
  `nutritionTrend` paired targets, non-zero missing micros, and projection-free `weeklyWeightRate`.
- **Integration (Vitest + `fake-indexeddb` + Testing Library):** compute before catalog load returns 0 scored groups and
  recomputes via `getDerived` after the fixture catalog loads with no set write; every `ChartContainer` renders a
  summary and keyboard data-table toggle (`PR-6`); **WB-2 Numbers-light** (`useNumbersLight()`) removes every
  `kcal`/`kJ` and body-weight value/card/chart across `/progress`, `/progress/strength` and `/progress/nutrition` while
  preserving macros, micros, volume and Strength Score.
- **E2E (Playwright at `390×844` and `1440×900`, Chromium + both WebKit projects):** `PR-1` `4/5` Building → `5/5`
  level, history table & heuristic thresholds; `PR-2` `ExerciseHistoryPanel` → `/progress/exercise/$id` metric/range
  switches & workout link; `PR-3` fractional weekly volume + freshness reset with Undo; `PR-4 PR-7 TG-2` 7/30/90-day
  nutrition, Adaptive Expenditure, micronutrient trends, 12-week calendar table, and WB-2 toggle; `PR-5 PR-6` body trend
  summary + table → `/body`; keyboard paths and `320 px` reflow on all five `/progress*` routes.

## Allowed paths
- `apps/web/src/features/progress/**` (including `features/progress/copy.ts`).
- Additive link wire-up in B6a's `ExerciseHistoryPanel` component file only. It already appears on the exercise detail
  (`B6a.md:215-216`), so the link covers `/train/exercises/$id`. Do not edit the exercise-detail route file.
- No edits in `packages/core`. Every core function this spec names exists. If a pure helper is missing, propose it in
  `docs/notes/B7b.md` and stop and ask the coordinator.
- `e2e/progress-*.spec.ts` (new files) and `e2e/fixtures/progress/**`.
- Keep every new user-visible string in `features/progress/copy.ts` and list them in `docs/notes/B7b.md` under
  `"Copy for content.md"` so A1x can fold them in.
- The shared files listed in `docs/task-specs/_feature-common.md` — follow `docs/task-specs/_feature-common.md` in full.
