VERDICT: FIX NEEDED

# B1b review: core domain math

- Reviewer: independent reviewer from a different model family. Author: codex gpt-6.2-sol. Date: 2026-12-06.
- Change reviewed: `git diff 205cc25...HEAD`, one commit `190dbbe feat(core): add versioned fitness domain calculations` (37 files, +3869/−4). I read every changed source and test file.
- Every formula and worked example in science.md reproduces exactly. The problems are in the **decision logic around** the formulas: progression, the safety paths of the check-in, WB-5, and the Strength Score.
- I proved every issue below with scripts that I ran. They live in `%TEMP%\b1b-rev\` (`vectors.ts`, `issues.ts`), outside the repo, and import the core modules by absolute path with Node 26 type stripping.

## `npm run ci` result

**Green. Exit 0 in about 56 s on the first run, with no port-4310 conflict.**
- Vitest: 16 test files passed. Coverage: lines 99.72% (1096/1099), statements 98.03%, branches 92.59%, functions 99.6%.
- Playwright: 27 passed (21.0 s).
- `npm audit --audit-level=high`: exit 0. There are 4 moderate advisories (glob/minimatch via workbox-build / vite-plugin-pwa). They predate this task.
- Expected noise: stderr "unhandled error boom" from the server's app.test, and a Vite warning that `inlineDynamicImports` is deprecated.

## Issues (most severe first)

Counts: **0 blocker, 5 major, 7 minor, 5 nit.**

### 1. MAJOR: double progression resets the lift after almost every load increase (false stall)
- **File:** `packages/core/src/training/progression.ts:158-165`, together with `exerciseStalled` at `:92-101`.
- **What is wrong:**
  - The stall window starts after the last load *decrease* or deload (`boundary`, line 158-160). It does not restart after a load *increase*.
  - `exerciseStalled` then compares the best e1RM of the last two exposures against the first exposure in the window.
  - After a double-progression increase, reps fall from repMax to repMin. The Epley e1RM therefore falls (100×12 → 140; 102.5×8 → 129.8; 102.5×9 → 133.3).
  - The third session looks like "no 1% gain over 3 exposures" and triggers a −10% reset. The user is actually progressing exactly as prescribed.
  - This hits the default progression rule (PRD PG-4) for nearly every user at nearly every load step.
- **Evidence** (`issues.ts`, default rule: double, 8–12 reps, 2.5 kg):
  ```
  P1 100x12x3            -> {"loadKg":102.5,"reps":[8,8,8],"reason":"increaseLoad"}
  P2 +102.5x8            -> {"loadKg":102.5,"reps":[9,9,9],"reason":"increaseReps"}
  P3 +102.5x9            -> {"loadKg":92.5,"reps":[8,8,8],"reason":"reset"}     <- expected increaseReps
  P3 with RIR 1 logged   -> same reset
  6–10 range, 60x10 -> 62.5x6 -> 62.5x7  -> {"loadKg":55,...,"reason":"reset"}
  ```
- **Test gap:** the tests check `exerciseStalled` only with flat or rising loads (`training.test.ts:431-433`). No test covers a sequence of three exposures where the load has just been increased.
- **Suggested fix:**
  - Start the stall window at the last load *change* in either direction (or at a deload).
  - Alternatively, judge a stall only across exposures at the same prescribed load, or require that the three exposures were not inside an ongoing rep climb.
  - Add the P1→P3 sequence as a regression test.
  - Also check that linear progression still works. It does today (`P3 linear 5x5` → 107.5 increaseLoad), so do not break it.

### 2. MAJOR (safety): adaptive TDEE in pregnancy reads gestational weight gain as surplus and prescribes a deficit against intake
- **Files:**
  - `packages/core/src/nutrition/tdee.ts:186`: `observedKcal = meanIntakeKcal − ρ·slope`, with no life-stage handling.
  - `packages/core/src/nutrition/checkin.ts:150-163`: adaptive mode runs for every life stage.
  - `checkin.ts:213-214`: `minimumKcal = max(floor, tdee)`, where `tdee` is the biased adaptive value.
- **What is wrong:**
  - Expected gestational gain (fetus, placenta, fluid, blood volume) is not stored energy at ρ ≈ 7,000 kcal/kg. The estimator still subtracts it from intake.
  - The pregnancy "no deficit" guard is relative to that biased-low estimate. The resulting "maintain" target can therefore sit well below both the user's current intake and the formula TDEE with the +340/+452 kcal increment.
  - This contradicts science §13 and the PRD's "no deficit in pregnancy/lactation".
- **Evidence** (`issues.ts`): female, 30 y, 165 cm, pregnancyT2, goal maintain, 28 days, intake 2,400 kcal/day, weight rising 0.065 kg/day (a typical T2 gain):
  ```
  adaptive: target 1974 kcal, tdee 1971 (adaptive), formula 2464, minimumKcal 1971
  static:   target 2466 kcal
  ```
  The app would tell a pregnant user eating 2,400 kcal and gaining at a normal rate to eat about 1,970 kcal.
- **Suggested fix:**
  - When `lifeStage !== 'none'`, either disable adaptive mode (use the formula with the increment, and say so in the UI), or floor both the published TDEE and `minimumKcal` at `formulaTdee(..., lifeStage)`.
  - Add a regression test with rising weight in pregnancy.
  - Lactation goes the other way: postpartum loss inflates the estimate. That is safe but inaccurate, so mention it in the user-facing copy.

### 3. MAJOR (safety): `decideCheckIn('keepCurrent')` republishes targets that are now unsafe
- **File:** `packages/core/src/nutrition/checkin.ts:336-346`.
- **What is wrong:**
  - "Keep current" copies `inputs.previousTargets` into a new decision with no re-check. It skips the energy floor, the below-floor acknowledgement, the life-stage minimum, the under-18 rule, and any rule that changed since the targets were set.
  - The decision even carries `kind: 'goalChange'`.
  - The core API therefore offers a one-tap path around the safety rules.
- **Evidence** (`issues.ts`):
  ```
  pregnancyT2 + goal maintain + goalChange, previous deficit targets 1300 kcal:
    proposed 2466, minimumKcal 2464, keepCurrent -> 1300 kcal, kind "goalChange"
  lifeStage none, previous targets 900 kcal (below the 1200 floor, no ack):
    proposed 1796, keepCurrent -> 900 kcal
  ```
- **Suggested fix:**
  - In `decideCheckIn`, refuse `keepCurrent` (return null, or a typed `{ status: 'unsafe' }`) when `previousTargets.energyKcal < inputs.minimumKcal`.
  - Also refuse it when the floor is breached without `belowFloorAck`, or when the life stage is not `none` and the old target is below the life-stage minimum.
  - Add tests for both cases above.

### 4. MAJOR (safety, WB-5): the low-intake check-in misses the users it exists for
- **Files:**
  - `packages/core/src/nutrition/checkin.ts:66-84`: requires 20 consecutive *complete* days, and any missing day returns false.
  - `completeness.ts:41`: a day below 50% of the median of the previous 28 days is auto-classified as incomplete.
- **What is wrong:**
  - Science §13 (line 513) and PRD WB-5 say "7-day average **logged** intake below the floor for 14 days".
  - The implementation uses auto-*complete* days only. A sudden drop in intake, the most concerning pattern, is classified as "incomplete" and ignored until the 28-day median catches up.
  - A single unlogged day anywhere in the 20-day span suppresses the prompt entirely.
- **Evidence** (`issues.ts`, floor 1200):
  ```
  steady 900 kcal from day 1                      -> fires day 20      (OK)
  28 days at 2000 then 900 kcal/day from day 29   -> fires day 62      (34 days after the drop)
  900 kcal/day with one unlogged day per week     -> never fires (60 days checked)
  ```
- **Suggested fix:**
  - For WB-5, use every *logged* day with energy (`isLoggedDay`), honouring only an explicit user `complete:false`. Ignore the automatic median rule.
  - Compute each 7-day average over the logged days in that window (for example, require at least 4 of 7), instead of failing on the first gap.
  - Add the two failing cases above as tests.

### 5. MAJOR (product decision needed): the overall Strength Score drops when the user trains a new group
- **File:** `packages/core/src/training/strength-score.ts:150-157`. The overall score is a weighted mean over *covered* groups only.
- **What is wrong:**
  - Per-anchor and per-group scores are rolling maxima. Load progression and swaps inside an already-covered group never lower them, and the existing test proves that.
  - The overall score, however, falls whenever a newly scored group is weaker than the current mean. That happens to almost everyone the first time they log a curl, row or press.
  - TR-9's "Strength Score change" and the history chart would show a drop for doing *more* training.
  - Swapping onto a variation that maps to an uncovered group behaves the same way. Example: a light DB bench for someone with only squat data.
  - PRD PR-1's AC ("swapping exercises never lowers the score") and science §9 line 341 do not carve out this case.
  - The author disclosed it in `docs/notes/B1b.md:53`, but nothing in the API lets the UI explain it. The result has no "coverage changed" flag and no previous coverage.
  - Decay and bodyweight gain also lower the score. Those are intended and documented in science, which is acceptable.
- **Evidence** (`issues.ts`, male, 90 kg):
  ```
  squat 150 kg only                    -> overall 351.6
  + first curl 25 kg                   -> overall 300.2   (legs 351.6, arms 128.7)
  squat only -> + DB bench 30x10 (kx 0.8) -> 351.6 -> 276.2
  ```
- **Suggested fix.** The coordinator must choose one:
  - (a) Make the overall score monotone: divide by the full weight sum, counting uncovered groups as 0, and show coverage "2/5". Honest, but early scores look low.
  - (b) Keep the §9 formula, amend PR-1/science §9 to say "within the groups already scored", and return `coverage` *and* a `newGroups` list. TR-9 and the explanation page can then say "Your score now includes Arms".
  - Either way, add a fast-check property for the chosen promise.

### 6. MINOR: `goalChange` also skips the weekly TDEE publication clamp
- **File:** `packages/core/src/nutrition/checkin.ts:175-178`.
- **What is wrong:** `goalChange` should let *targets* reset immediately. It also removes the ±max(100, 5%) smoothing on the published *TDEE*, so any goal or mode toggle publishes an unsmoothed estimate.
- **Evidence:** previous adaptive TDEE 2000. `goalChange=false` → TDEE 2100, target 2098. `goalChange=true` → TDEE 2577, target 2578.
- **Suggested fix:** clamp the TDEE whenever `previousTdee` is adaptive, whatever the value of `goalChange`. Only the target clamp should depend on `goalChange`.

### 7. MINOR: the +10% cap silently stalls light loads forever, with reason `repeat`
- **File:** `packages/core/src/training/progression.ts:103-114` and `:197-211`. The behaviour is locked in by `training.test.ts:388-397`.
- **What is wrong:**
  - With an empty 20 kg bar and 2.5 kg steps, any 10 kg dumbbell, or available dumbbells [10, 12.5, 15], every next step is above +10%.
  - The user who hits repMax gets `loadKg` unchanged, reps capped at repMax, and `reason: 'repeat'`, forever. Beginners on light dumbbells are the most affected.
  - The PRD allows a user override, but the user gets no signal that an override is needed.
- **Evidence:**
  ```
  20 kg x 12 (incr 2.5)          -> {"loadKg":20,"reps":[12,12,12],"reason":"repeat"}
  10 kg x 12, available 12.5/15  -> {"loadKg":10,...,"reason":"repeat"}
  ```
- **Suggested fix:** return a distinct `reason: 'capped'` with the blocked next load, so the UI can offer "Ready for 12.5 kg? (+25%)". Or allow the smallest available step above the cap when the user has been at repMax for two or more exposures.

### 8. MINOR: plate search can block the main thread for seconds with mixed kg and lb inventories
- **File:** `packages/core/src/training/plates.ts:65-89`. The subset DP is keyed by nano-unit ticks.
- **What is wrong:** kg and lb plates share no common grid, so nearly every subset sum is a distinct key and the state count explodes. This runs synchronously on every plate-calculator render.
- **Evidence** (`vectors.ts` / `issues.ts`, timed with `performance.now()` on this machine):
  - kg + lb standard sets, 2 pairs each, 300 kg: **178 ms**.
  - 4 pairs each, 203.7 kg: **410 ms**.
  - 10 pairs each, 500 kg: **21,038 ms**.
  - kg only, 20 pairs each, 400 kg: 5 ms.
- **Suggested fix:**
  - Cap the number of states.
  - Or quantise to the finest plate in the target unit (for example 0.05 kg) and prune states beyond the bound.
  - Or fall back to a bounded branch-and-bound search when units are mixed.
  - Add a performance guard test, for example under 50 ms for mixed 10-pair inventories.

### 9. MINOR: manual targets are not checked for macro/energy consistency
- **File:** `packages/core/src/nutrition/checkin.ts:216-225`.
- **What is wrong:** manual mode validates only `energyKcal` (floor, ack, life-stage minimum). The macros can contradict the energy completely.
- **Evidence:** manual 1,600 kcal with 0/0/0 g → `ok`. Manual 1,600 kcal with 500 g protein, 200 g fat and 500 g carbs (5,800 kcal) → `ok`.
- **Related:** `macroTargets` and `validateManualEnergy` default `minimumKcal` to 0 (`macros.ts:45`, `goals.ts:102`). Only `proposeCheckIn` applies the floor. That is fine if documented.
- **Suggested fix:** reject manual targets, or return a warning, when 4P + 4C + 9F differs from energy by more than 25% (reuse `LABEL_ENERGY_TOLERANCE`), and enforce the protein and fat floors. Document that `proposeCheckIn` is the only safe entry point.

### 10. MINOR: `isCheckInDue` misses the first check-in if the scheduled weekday is skipped
- **File:** `packages/core/src/nutrition/checkin.ts:24-25`.
- **What is wrong:** with `lastDecisionDay == null`, the check-in is due only on the exact weekday. Opening the app a day later shows nothing for a week.
- **Evidence:** `isCheckInDue({ today: '2026-01-06', weekday: <weekday of 2026-01-05>, lastDecisionDay: null })` → `false`.
- **Suggested fix:** take the target start day or the first data day as the anchor (for example `createdDay`), and use the same `diffDays > daysSinceScheduled` rule.

### 11. MINOR: imports conflict with ARCH §2.1
- **Files:**
  - `nutrition/{energy,goals,macros,tdee,checkin}.ts:1-2` import `../body/composition.ts` and `../body/trend.ts`.
  - `text/quick-add.ts:1` imports `../schema/common.ts`.
- **What is wrong:**
  - ARCH §2.1 (line 122) allows `core/nutrition` to import only `zod`, `core/schema` and `core/units`.
  - ARCH line 123 allows `core/text` to import only `zod` and `core/units`.
  - ESLint (`CORE_IMPORT_RULES`) does not enforce this, so CI is green.
  - The B1b spec itself expects nutrition to use body composition (spec line 106), so this is a document conflict rather than author error. The author's note does not list it among the disagreements.
- **Suggested fix:** amend ARCH §2.1 to allow `nutrition → body` and `text → schema/common` (type and helper imports). Optionally add matching `no-restricted-imports` rules so the table is enforced.

### 12. MINOR: test gaps for the behaviours above
- **What is missing:**
  - No test covers progression after a load increase (issue 1).
  - No adaptive test runs with a life stage other than `none` (issue 2).
  - No `keepCurrent` test runs against a now-unsafe target (issue 3).
  - WB-5 is tested only with a steady pattern (issue 4).
  - No property test covers the PR-1 monotonicity AC (issue 5) or the TG-6 weekly total.
- **Existing property tests (4 `fc.assert` in total):** e1RM monotonicity, plate optimality/inventory, the no-NaN/round-trip test in `targets.test.ts:490`, and quick-add Unicode. These meet the spec's minimum and are meaningful (the plate property checks against a brute-force enumeration).

### 13. NIT: during the first 7 logged days every logged day counts as complete, including 0-kcal days
- **File:** `completeness.ts:36`.
- **What is wrong:** a day with entries summing to 0 kcal (for example black coffee only) is "complete" and feeds the TDEE window.
- **Suggested fix:** treat `energyKcal === 0` as incomplete unless the user confirmed it.

### 14. NIT: quick-add grammar gaps
- **File:** `text/quick-add.ts`.
- **Evidence:**
  - `"1,200 kcal"` and `"12,5 g protein"` → `missingEnergy` (no thousands separator or decimal comma).
  - `"450 cal"` → label `"cal"`.
  - `"0 kcal 30p"` is accepted as 0 kcal with 30 g protein (macros contradict energy).
- **Suggested fix:** accept `cal`/`Cal`, strip thousands separators and accept a decimal comma by locale, and warn when energy is 0 but macros are present.

### 15. NIT: e1RM jumps at the RPE 6.5 boundary
- **File:** `e1rm.ts:60-66`.
- **What is wrong:** a set at RPE 6 / RIR 4 falls back to Epley, which gives a lower estimate than the same set at RPE 6.5. The estimate is therefore non-monotone in RIR at that point.
- This follows science §8 literally. Consider clamping RPE < 6.5 to the table at 6.5 or ignoring RPE there, and document the choice.

### 16. NIT: `abductors` and `adductors` are classed as large muscles for τ
- **File:** `volume.ts:33-34`.
- **What is wrong:** science §11 lists quads, hamstrings, glutes and back as large.
- **Suggested fix:** move these two to medium or small, or cite the source for the choice.

### 17. NIT: macro rounding publishes energy 1 kcal off the goal
- **What happens:** for the §4 worked example, `macroTargets` returns `energyKcal: 2276`, the sum of rounded macros, while the goal is 2,277. Floors and caps are honoured after rounding (`macros.ts:114-120`), so this is safe.
- **Suggested fix:** state in the UI copy that targets are rounded to whole grams.

## Missing deliverables

None. Every module in spec §Deliverables is present:
- nutrition: energy, tdee, goals, macros, check-in, completeness, exercise energy, totals, micros, recipes, validate, water, trends;
- training: e1RM, strength score, progression/deload, volume/freshness, warm-ups, plates, stats, rest;
- body: trend, composition;
- text: quick-add;
- a `CALC_VERSION` per family, and export-only `index.ts` edits.

The author's note has the function → § → vectors → status table, the record → input mapping, and the disagreements section. The one disagreement it lacks is issue 11.

## Checked and fine

**Reference numbers, recomputed independently (`vectors.ts`):**

| Quantity | Reference | Core | Match |
|---|---|---|---|
| Mifflin, male 90 kg / 180 cm / 30 y | 1,880 | 1,880 | yes |
| Mifflin, female 60 kg / 165 cm / 30 y | 1,320.25 | 1,320.25 | yes |
| Katch–McArdle, 80 kg at 15% body fat | 1,838.8 | 1,838.8 | yes |
| Hall/Forbes ρ at fat mass 5, 15, 21.6, 30, 50 kg | 4,291.6 / 6,319.0 / 6,962.9 / 7,478.1 / 8,128.1 | identical | yes |
| Deurenberg body fat, BMI 27.78, 30 y | 24.03% | 24.03% | yes |
| 21-day TDEE (own OLS + Kalman script; science table data, day 10 flagged) | n = 17, slope −0.473 kg/wk, mean 2,238, obs 2,708, w 0.92, **2,724.7 ± 123.6** | **2,724.7 ± 123.6** | yes (science: 2,725 ± 124, true 2,726) |
| TDEE day 14 | 2,806 ± 223 | 2,805.6 ± 222.8 | yes |
| TDEE day 7 | hold at prior 2,914 | hold at 2,914 | yes |
| Goal at −0.5%/wk (2,725 − 0.45·6,965/7) | 2,277.25 → 2,277 | 2,277 | yes |
| Macros at 2,277 kcal, balanced, deficit | 180 / 76 / 218 / 32 g | 180 / 76 / 218 / 32 g | yes |
| DOTS 600 kg at 80 kg (own polynomial) | 413.7279 | 413.7279 | yes |
| DOTS polynomials P(80), P(60), P(100), female P(60) | 725.114 / 592.387 / 812.327 / 451.041 | identical | yes |
| Epley 100 × 5 | 116.67 | 116.67 | yes |
| RTS 100 × 5 @ RPE 8 (100/0.811) | 123.30 | 123.30 | yes |
| Warm-ups for 140 kg × 5 | 20×10, 55×5, 85×3, 112.5×2 | identical | yes |
| Plates 140 kg | 25+25+10 | 25+25+10 | yes |
| Plates 112.5 kg | 25+20+1.25 | 25+20+1.25 | yes |
| Plates 315 lb | 45×3 | 45×3 | yes |
| Plates 185 lb | 45+25 | 45+25 | yes |
| Greedy counterexample {25×1, 20×2} → 100 kg | 20+20 | 20+20 | yes |
| Freshness, 10 hard quad sets, 0 / 24 / 48 / 72 h (own exp(−t/36) formula) | 0 / 48.7 / 73.6 / 86.5 | identical | yes (shown as 49 / 74 / 86) |
| Anchor score, bench 105 kg at 90 kg | 332.7 → 333 | 332.7 | yes |
| Anchor score, squat 150 kg at 90 kg | 351.6 → 352 | 351.6 | yes |

**Safety rules that hold through the core API:**
- **Floors 1200/1500/1350:** automatic targets never go below them, because `energyGoal` floors the result and `macroTargets` honours `minimumKcal` after rounding.
- **Manual targets below the floor** return `ackRequired` unless acknowledged.
- **Manual targets in pregnancy or lactation** below the TDEE return `invalid`, even with an ack. Checked: lactation1 at 1,700 and pregnancyT2 at 1,000 with ack both returned `invalid`.
- **Under 18:** blocked in `bmr`, `energyGoal` and `proposeCheckIn` (`adultTargetsOnly`).
- **`lose` in pregnancy or lactation** returns `lifeStage`.
- **Goal BMI** ≥ 18.5 is enforced, and so is no loss at BMI ≤ 18.5.
- **Loss cap** of 1%/1 kg per week and **gain cap** of 0.5% are enforced.
- **Weekly clamp** of ±max(100, 5%) on TDEE and targets applies in adaptive mode without `goalChange`. The `goalChange` exception is issue 6.
- **TG-6** (by reading plus the existing tests): `trainingDayShift` and `trainingDayMacros` preserve the weekly total and keep rest days at or above the floor.
- **Custom macro split** enforces the protein 0.8 g/kg and fat 20% floors, and rejects splits that do not add up to 100% or do not fit the energy.
- The exceptions are issues 2, 3, 4, 6 and 9.

**Edge cases:**
- `bmr` returns null for NaN, Infinity, negative or zero weight, and for body fat of −1 or NaN. Body fat 100% gives `needsConfirmation: true`.
- Huge inputs stay finite and are flagged.
- `dotsScore` returns null for NaN, negative values or 0 bodyweight, and clamps extreme bodyweight.
- `strengthScore` with no sets gives `overall: null, coverage 0`. Future-dated sets are ignored.
- `plateLoad` returns null for a NaN target. A target below the bar gives the bar with `exact: false`.
- `macroTargets` returns null for energy 0 or NaN.
- `clampWeeklyChange` returns null for negative input.
- Round trips: kg→lb→kg error ≤ 1.2e-10 at 1e6 kg, 0 elsewhere. kcal→kJ→kcal error is 0.
- `ageInYears('2000-02', …)` gives 26 on 2026-02-28, 25 on 2026-01-31 and 24 on leap day 2024-02-29. It returns null for month 13 and for a future birth.
- DST cannot matter: every day-based function works on `YYYY-MM-DD` strings with UTC day arithmetic (`diffDays`, `weekdayOf`).
- Check-in ordering ties: `continuousDeficitStart` documents that callers must pass HLC/id order. Acceptable.

**Rules:**
- **Purity:** no DOM, Dexie, Node APIs or `Date.now()`. `today`/`now` are always passed in.
- **No NaN or Infinity returned:** null or a typed status instead.
- **`Nutrients` lookups** use `Object.hasOwn`. `dayTotals` keeps absent distinct from 0 and counts missing values.
- **Allowed paths:** all 37 files are inside the spec's allowed paths. The `index.ts` changes are export lines only. No schema or sync files were touched.
- **Heuristics:** they are named, exported constants with "estimate"/"heuristic" doc comments citing a science.md section. `STANDARD_PLATES` and `KCAL_PER_GRAM` have no comment, but they are conventions, not heuristics.
- **Sources:** no copyrighted prose or chart images. RTS values are a numeric table with its source cited.

**Tests:**
- Vectors are independent constants from science.md, not snapshots of the code's own output. No `toMatchSnapshot` or inline snapshots are used.
- Titles carry `[STORY-ID]`.
- Negative cases are present for most functions.

## Unverified

- **The DGA 2025 per-meal 10 g added-sugar constant** (`micros.ts:5`, URL `https://cdn.realfood.gov/DGA.pdf#page=5`). I had no network access to confirm the document or the page. Treat it as **unverified** until someone checks it.
- **The RTS table source URL** in `e1rm.ts:13`. The values match science.md, but I did not open the URL.
- **Performance numbers** (issue 8) were measured on this machine only. iPhone Safari is likely slower.


## Re-review (fix round 1)

Reviewed 2026-12-06. The change under review is fix commit `ba6dd0d`, after merge commit `b452c8e` (`git diff b452c8e..ba6dd0d`: 16 files, +726/−132). I did not reopen the coordinator decisions on the Strength Score, pregnancy/lactation, keepCurrent and NU-4.

**VERDICT: PASS**

All 5 majors are fixed. Of the 17 original issues:
- 15 are resolved.
- 1 is partly resolved (#14, quick add).
- 1 is deferred to the coordinator by design (#11, ARCH amendment, not a code issue).

There are 7 new issues: 0 blockers, 0 majors, 2 minor, 5 nits. Each can go to a follow-up task or to B7c/B5a.

### `npm run ci` result

`npm run ci` (format, lint, typecheck, test:coverage, build, e2e, audit) **passed with exit 0** on the first run. There was no port collision.
- **Vitest:** 16 files, 258 tests passed. Core files: targets 20, training 19, quick-add 3, and others.
- **Coverage:** all files 97.57 % statements, 92.52 % branches, 99.62 % functions, 99.57 % lines.
- **Playwright:** 27/27 passed.
- **Audit:** the same 4 moderate advisories as before, all through workbox-build → glob → minimatch. None are new.

**Independent scripts** (not committed):
- `round2.ts` and `round2b.ts` exercise every fix and the edge cases below.
- `vectors.ts` was rerun. Every round-1 reference number is unchanged:
  - Mifflin 1880 / 1320.25.
  - TDEE day 21 2,724.7 ± 123.6, day 14 2,805.6 ± 222.8, day 7 hold 2,914.
  - Goal 2,277; macros 180/76/218/32.
  - DOTS 413.73; Epley 116.67; RTS 123.30.
  - Warm-ups 20/55/85/112.5.
  - Plates 140/112.5/315 lb/185 lb/greedy: all exact.
  - Freshness 48.7/73.6/86.5.
  - Anchors 332.7 / 351.6.

### Original issues

| # | Original issue | Status | Evidence |
|---|---|---|---|
| 1 | MAJOR: double progression false stall after a load increase | **Resolved** | Load increases no longer trigger a false reset:<br>• 100×12 → 102.5×8 → 102.5×9 gives `increaseReps` 10.<br>• 60×10 → 62.5×6 → 62.5×7 gives `increaseReps` 8.<br>• Linear 5×5 at 100/102.5/105 gives 107.5.<br>• A rep climb at the same load (8,9,10, also with a dropped set) gives `increaseReps`.<br>Genuine stalls still reset to 90 kg:<br>• flat 10/10/10 ×3;<br>• 30/29/30 reps;<br>• below repMin ×3;<br>• linear fails ×3.<br>New PG-4 example test plus a fast-check property. |
| 2 | MAJOR: adaptive TDEE in pregnancy prescribes a deficit | **Resolved** | In adaptive mode with gestational gain:<br>• pregnancyT2: 2,466 kcal, with `adaptiveSuspended: 'lifeStage'` and TDEE source `formula` (2,463.9).<br>• lactation0to6: 2,454 kcal, same.<br>`minimumKcal` is floored at the life-stage formula. `goal: 'lose'` in pregnancy returns status `lifeStage`. |
| 3 | MAJOR: keepCurrent republishes unsafe targets | **Resolved** | Unsafe keeps are refused with typed reasons:<br>• 1,300 kcal kept in pregnancy or lactation → `unsafe [belowMinimum, lifeStage]`.<br>• 900 kcal without ack → `[belowMinimum, ackRequired]`.<br>• 1,100 with ack → `[belowMinimum]`.<br>• Static mode → `[adaptiveOnly]`.<br>Safe keeps are written correctly:<br>• 1,900 → kind `adaptive`, previous TDEE, `inputs.decision: 'keepCurrent'`.<br>• A safe pregnancy keep (2,600) stores the formula TDEE. |
| 4 | MAJOR: WB-5 misses its users | **Resolved** | The prompt fires when intake drops or stays low:<br>• 2,000 → 900 from day 29: fires day 47, the earliest possible (14 windows, each with ≤ 1 pre-drop day).<br>• Steady 900: day 17.<br>• One gap per week: day 18.<br>• Three gaps per week: day 20.<br>• 1,199 steady: day 17.<br>It stays silent at or above the floor, or when days are marked incomplete:<br>• 1,200 steady: never.<br>• 2,000 steady: never.<br>• `complete:false`: never. |
| 5 | MAJOR: overall Strength Score drops on a new group | **Resolved** | Now follows the coordinator's monotone formula:<br>• Squat only gives 140.66. Adding a first curl gives 156.10: delta +15.44, `newGroups: ['arms']`, coverage 2/5, `level` null.<br>• My 2,000-case random property (adding a set; random anchors, kx, days, bodyweight, sex): 0 decreases, 0 wrongly named new groups, 0 levels before 5/5.<br>• An empty list gives overall 0. |
| 6 | MINOR: goalChange skipped the TDEE clamp | **Resolved** | With previous adaptive 2,000 and an observed 2,600, the published TDEE is 2,100 for both `goalChange` false and true. See new issue 1 for a side effect on mode switches. |
| 7 | MINOR: +10 % cap stalls light loads silently | **Resolved** | Each case returns `reason: 'capped'` with the blocked load and jump:<br>• 20 kg bar → 22.5 / 12.5 %.<br>• 10 kg + 2 → 12 / 20 %.<br>• 10 kg with available [10, 12.5, 15] → 12.5 / 25 %. |
| 8 | MINOR: mixed kg/lb plate search blocks for seconds | **Resolved** | Search time is now milliseconds (states capped at 12,000):<br>• Mixed 10 pairs, 500 kg: 9.6–25 ms (was 21,038 ms), 5,285 states, not capped.<br>• Mixed 20 pairs, 1,000 lb: 29 ms, 10,533 states.<br>• Mixed 2 pairs: under 12 ms over 384 targets.<br>Pure-unit answers are still exact. The 0.05 grid costs some accuracy in mixed inventories (new issue 5). |
| 9 | MINOR: manual macros not checked against energy | **Resolved** | Each case returns `ok` with typed warnings:<br>• 1,600 kcal with 0/0/0 g → `[macroEnergyMismatch, proteinBelowMinimum, fatBelowMinimum]`.<br>• 1,600 kcal with 5,800-kcal macros → `[macroEnergyMismatch]`.<br>Hard rules still apply: 1,000 without ack → `ackRequired`. `validateManualTargets` is exported, and the module doc names the safe entry points. |
| 10 | MINOR: first check-in missed when the weekday is skipped | **Resolved** | Start Mon 01-05:<br>• today 01-12 → due;<br>• 01-13 → due (catch-up);<br>• 01-11 → not due;<br>• start day → not due;<br>• decision made today → not due.<br>The signature now requires `targetsStartDay`, noted for B7c. Typecheck passes because no app code calls it yet. |
| 11 | MINOR: imports conflict with ARCH §2.1 | **Deferred (coordinator)** | No code change, by agreement. The coordinator owns the ARCH amendment for nutrition → body and text → schema/common. Lint is unchanged. |
| 12 | MINOR: test gaps | **Resolved** | New tests:<br>• PG-4: after a load increase, plus a fast-check rep climb property.<br>• TG-2/WB-4: life-stage suspension.<br>• TG-3/TG-5: unsafe keepCurrent, plus smoothing on goal change.<br>• WB-5: sudden drop, plus a weekly gap.<br>• PR-1: fast-check add/swap monotonicity.<br>• TG-6: fast-check weekly conservation.<br>• PR-2: RIR monotonicity.<br>• TR-6: plate bound, 250 ms.<br>• PR-3: adductors. |
| 13 | NIT: 0-kcal days count as complete | **Resolved** | `dayCompleteness` treats `energyKcal === 0` as incomplete unless `complete === true`. For WB-5, 0-kcal logged days still count as logged, which is correct for a low-intake prompt. |
| 14 | NIT: quick-add grammar gaps | **Partly** | Fixed:<br>• `450 cal` / `450 Cal` → 450 kcal, empty label.<br>• `1,200 kcal` → 1,200.<br>• `1,200 kcal 12,5 g protein` → 1,200 kcal / 12.5 g protein.<br>• `100kcal 1,5f` → 1.5 g fat.<br>• `0 kcal 30p` → `warning: 'zeroEnergyWithMacros'`.<br>Still wrong (silent misparses):<br>• `30 g protein` / `12,5 g protein` → **30 / 12.5 kcal** with label `"g protein"`. `quick-add.test.ts` asserts this result.<br>• `1 200 kcal` (space grouping) → 1 kcal, label `"200 kcal"`.<br>• `1.200 kcal` → 1.2, while `1,200` → 1,200.<br>• `0,250 kcal` → 250.<br>Under amended NU-4 (energy and/or P/C/F), a macros-only line should parse as macros with energy left blank for B5a to derive, or be rejected. `30p` already returns `missingEnergy`, which is acceptable. It should never become kcal. |
| 15 | NIT: e1RM jump at RPE 6.5 | **Resolved** | Logged RPE below 6.5 is clamped to the 6.5 row:<br>• 100×5 at RPE 5 / 6 / 6.5 → 129.20 each; RPE 7 → 127.23; RPE 8 → 123.30; RPE 10 → 115.87.<br>• RIR 0 → 5 is monotone non-decreasing (115.87 → 129.20, flat from RIR 3.5).<br>Unrated sets still use Epley (116.67). New fast-check test. |
| 16 | NIT: abductors/adductors classed as large | **Resolved** | Moved to medium in `volume.ts`, with a PR-3 test. |
| 17 | NIT: rounded macros publish energy 1 kcal off | **Resolved** | The doc comment in `macros.ts` states that published energy is the sum of whole-gram macros. The behaviour is unchanged and safe (2,276 vs goal 2,277). |

### New issues

1. **MINOR: an explicit switch from adaptive to static mode publishes a clamped, mislabelled TDEE for one week.**
   - **File:** `checkin.ts:198-209`.
   - **What is wrong:** the clamp applies whenever `previousTdee.source === 'adaptive'`, even after the user leaves adaptive mode.
   - **Evidence:**
     - Previous adaptive TDEE 1,700, then a switch to static (`goalChange: true`). The formula gives 2,123.9, but the published TDEE and targets are **1,800**.
     - The record stores `source: 'formula'` with 1,800, a number that is not the formula value.
     - Next week the previous source is `formula`, so the clamp no longer applies and the targets jump to 2,124.
   - **Suggested fix:** clamp only while the new estimate is adaptive or `mode === 'adaptive'`. Alternatively, record a distinct source or flag for the clamped value.
2. **MINOR: manual targets below the life-stage minimum return an untyped `invalid`.**
   - **File:** `goals.ts:103-105`, via `validateManualTargets`.
   - **Evidence:** pregnancyT2 with manual 1,700 kcal and ack → `invalid`, the same status as NaN input. The UI cannot explain that the minimum is the pregnancy formula (2,464). `decideCheckIn` already uses a `lifeStage` reason for the same rule.
   - **Suggested fix:** return `{ status: 'lifeStage', minimumKcal }`, or a similar typed status.
3. **NIT: a safe keepCurrent with no `previousTdee` stores `tdee: null`.**
   - **File:** `checkin.ts:431`.
   - **What is wrong:** `continuousDeficitStart` treats a null-TDEE record as "not in deficit" (line 78). That resets the maintenance-break clock while the user keeps deficit targets.
   - This only happens if the caller omits `previousTdee`.
   - **Suggested fix:** fall back to the proposal's `tdee`.
4. **NIT: `decideCheckIn` reasons are worded loosely.**
   - Any non-ok proposal (`hold`, `tracking`, `needsGoalWeight` …) comes back as `status: 'unsafe'`. For example, `tracking` → `unsafe ['tracking']`.
   - In keepCurrent, `ackRequired` always appears together with `belowMinimum`, because the automatic floor is hard: 1,100 with ack is still unsafe. The reason suggests that acknowledging would help, and it would not.
   - **Suggested fix:** return a non-ok passthrough status for non-ok proposals, and drop `ackRequired` from the keep reasons. Alternatively, document the behaviour for B7c.
5. **NIT: mixed-unit plate results are an estimate, but the doc comment still says "Closest load".**
   - **What is wrong:** with the 0.05-unit grid, different configurations that round to the same key are merged.
   - **Evidence against a brute-force enumeration of exact sums:**
     - kg + lb standard sets, 1 pair each: 410/487 targets are not optimal. Worst loss 0.108 kg (153.2 → 153.091; best is 153.199).
     - 2 pairs each: 356/384 targets, worst 0.136 kg.
     - kg-only inventories, and kg inventories with lb 2.5/1.25 microplates: 0 losses.
   - The losses are below real plate tolerances, and the author's note documents the limitation. `exact`, `below` and `above` inherit it.
   - **Suggested fix:** update the doc comment. Optionally keep the closest actual load per key.
6. **NIT: the first check-in can fall due 1 day after targets start.**
   - **Evidence:** targets start Tue 01-06 with a Monday weekday → due Mon 01-12. A Sunday start would be due the next day.
   - This is harmless, because an adaptive proposal will hold or use the formula. A product call is needed on whether the first check-in should wait for at least 7 days.
7. **NIT: during a life-stage suspension, adaptive-mode proposals carry kind `static` (or `initial`).**
   - **Evidence:** a pregnancyT2 proposal has kind `static`, so accepting it writes `static` while the mode is adaptive.
   - This is acceptable with `adaptiveSuspended` present. B7c should read `adaptiveSuspended`, not `kind`.

### Notes for downstream tasks (no action needed in B1b)

These are signature changes that later tasks must follow. Typecheck passes; no app code calls these yet.
- `strengthScore().overall` is now always a number (no longer null when there are no sets), and `coverage` is now `{scored, total}`.
- `decideCheckIn` returns a union that includes `unsafe`.
- `isCheckInDue` requires `targetsStartDay`.
- `progression` can return `reason: 'capped'`.
- `plateLoad` adds `stateCount` and `searchCapped`.
- `parseQuickAdd` may return `warning`.

### Unverified

- Timing comes from this machine only (Node 26, Windows). The CI limit of 250 ms leaves enough headroom.
- I did not re-derive the TG-6 weekly-conservation property by hand. I only confirmed that it runs and passes in CI.
