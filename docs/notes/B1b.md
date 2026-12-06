# B1b hand-off

Implemented the versioned domain functions in `packages/core/src/{nutrition,training,body,text}` and exported them through their existing subpaths. Each calculation family starts at `CALC_VERSION = 1`. Persist the nutrition version as `checkIns.inputs.ruleVersion` and use the pertinent family version when writing a derived cache. The functions use shared calendar, nutrient, and measurement contracts. They take no dependencies on synchronized table schemas.

## Calculations and verification

| Functions | Science section | Test vectors | Status |
| --- | --- | --- | --- |
| `bmr`, `formulaTdee`, `ageInYears`, kcal/kJ | §§1, 13 | 1,375 / 2,132 kcal metric, 1,815 / 1,856 kcal imperial, neither, life-stage additions, unit round trips | Implemented estimate |
| `tissueEnergyDensity`, `adaptiveTdee`, `clampWeeklyChange` | §2 | Densities 5,554 / 6,832 / 7,478 / 8,128, days 7, 14 and 21 (2,725 ± 124), sparse data, long history, bounds and weekly clamp | Implemented estimate |
| `energyGoal`, `validateManualEnergy`, `trainingDayShift`, `trainingDayMacros` | §§3, 13 and TG-6 | 2,277 kcal at −0.45 kg/week, age, BMI, life stage, floor and acknowledgement, weekly conservation | Implemented |
| `macroTargets` | §4 | 180 g protein, 76 g fat, 218 g carbs, 32 g fiber, all presets, lean mass and custom floors | Implemented estimate |
| `micronutrientReferences` | §5 | Age bands, reference units, smoking, pregnancy and lactation, DGA 10 g per meal | Implemented |
| `waterTargetMl`, `netMetKcal`, `movementKcal`, `exerciseBudget` | §§6–7 | Beverage defaults and overrides, 196 kcal lifting, 295 kcal walking, PAL/add-back exclusivity | Implemented estimates. The stride factor remains unverified |
| `resolveQuantity`, `snapshotTotals`, `dayTotals`, `recipeTotals`, `nutritionTrend` | ARCH §§4.8–4.9 and PRD PR-4 / FD-6 | Mass/volume conversion, known zero, inherited and future nutrient keys, cooked yield, matched intake/target averages | Implemented |
| `labelPlausibility`, `foodLabelPlausibility`, `quickAddEntry` | §4 and ADR-0006 / PRD NU-4 | Tolerance boundary, alcohol, polyols, per-mass ceilings, kcal and kJ form entry, derived macro energy, and typed errors/warnings | Implemented |
| `dayCompleteness`, `completeIntakeDays`, `proposeCheckIn`, `decideCheckIn`, `isCheckInDue` | §2 and ARCH §§4.9, 6 | Manual overrides, exact 50% boundary, versioned accept/keep, initial formula, hold and clamped proposals | Implemented with completeness estimate |
| `continuousDeficitStart`, `maintenanceBreakDue`, `lowIntakeCheckIn` | §§3, 13 | 6/12-week break timing, intervening maintenance, 14 consecutive 7-day averages | Implemented |
| `bodyComposition`, `bmi`, `estimateBodyFatPct`, `weightTrend`, `weeklyWeightRate`, `isWeightOutlier` | §§1–2 | Mean daily weighs, skipped outliers, elapsed-day EWMA, Deurenberg bounds | Implemented estimates |
| `e1rm`, `bodyweightLoadKg`, `effortLoadFraction`, `repsInReserve` | §8 | 116.7 kg Epley, 123.3 kg RTS at RPE 8 and RIR 2, table endpoints, singles, ≥13 reps omitted, monotonicity | Implemented estimates. Table through 15.5 effective reps verified |
| `dotsPolynomial`, `dotsScore`, `anchorScore`, `strengthScore`, `strengthDecay`, `strengthLevel` | §9 | Male P(60/80/100), female P(60), DOTS 413.73, 333 bench, 352 squat, variation and decay cases | Implemented estimates |
| `progression`, `exerciseStalled`, `rpeBackoff`, `deloadSignals`, `deloadPrescription` | §§10, 13 | Double, linear, RPE, load cap, pain pause, reset after misses, readiness and other fatigue signals | Implemented estimates |
| `weeklyVolume`, `muscleFreshness`, `restSeconds`, `exerciseStats`, `workoutStats`, `workoutPrs` | §§8, 11 and PRD TR-9 / PR-2 | Secondary 0.5, freshness 0/49/74/86%, training age, rest overrides, PRs and workout summaries | Implemented with freshness estimate |
| `warmupSets`, `roundLoadDownOnTie`, `plateLoad` | §12 | 140 kg warm-ups, all four plate examples, bounded greedy counterexample, collars, kg/lb, nearest vs brute force | Implemented |

Primary sources checked were the chart image attached to Tuchscherer's RTS article, the federal 2025–2030 Dietary Guidelines, and the National Academies DRI tables for life stage and age 18. Only numbers and formulas were used. No chart image, copyrighted prose, or dataset was added. [RTS article](https://store.reactivetrainingsystems.com/blogs/advanced-concepts/customizing-your-rpe-chart), [RTS chart](https://cdn.shopify.com/s/files/1/0494/1617/5776/files/E1RM-TABLE-1024x322.png?v=1713381342), [DGA, p. 4](https://cdn.realfood.gov/DGA.pdf#page=5), [National Academies DRI tables](https://www.ncbi.nlm.nih.gov/books/NBK545442/).

## Record mapping for B5, B6 and B7

| Record | Mapping |
| --- | --- |
| `diaryEntries`, `savedMeals` | Supply the snapshot fields structurally. When editing, resolve `qty/unit/portionLabel/portions/per`, compute `totals`, and persist the ARCH snapshot atomically. For historical days and meal snapshots pass each entry's stored `totals` to `dayTotals`. |
| `recipes` | Pass `ingredients`, `servings`, and `cookedWeightG` directly to `recipeTotals`. Use its per-serving/per-100-gram output to build a current snapshot. Keep old diary snapshots as logged. |
| `dayStatus`, daily diary totals, `waterLogs` | Join one live status per calendar day with `entryCount` and owned `energyKcal` from `dayTotals`. Unknown energy maps to null. Sum water in mL with `toMl`. Map results to `IntakeDay` for completeness, TDEE, and wellbeing. |
| `bodyMetrics` | Map weight records to `{day, weightKg: toKg(measure), excludeFromTrend}`. Keep individual measurements for raw dots. Map the most recent applicable body-fat measure to `bodyFatPct` and retain canonical cm for circumference displays. |
| `settings.profile`, `targets` | Use `ageInYears(birthYearMonth,today)`. Supply weight and latest trend weight separately. Map goal weight through `toKg`, forward `lifeStage`, PAL, mode, exercise policy, macros and acknowledgement. Custom macro split uses `{ proteinGPerKg, fatPct }` (carbs as remainder) and water override is mL. An omitted override asks for the profile default and an explicit null disables it. |
| `checkIns` | Select the last applicable live record using ARCH's `(effectiveFrom, hlc, id)` ordering and pass its published TDEE, targets and previously recorded trend weight to `proposeCheckIn`. Pass `goalChange` for an explicit revision. Append `decideCheckIn`'s record with normal repository metadata. Keeping current preserves both the active targets and the baseline and records the decision day. Feed ordered rows to `continuousDeficitStart` for maintenance suggestions. |
| `workouts`, `sets` | Join by workout ID and exercise key and pass only completed sets. Map `weight` through `toKg`; use `bodyweightLoadKg` for assisted or weighted bodyweight exercises. Join catalog muscle roles and the curated anchor map. Double the per-hand dumbbell-bench load for that anchor. Supply workout day and set completion time independently. For `workoutPrs` pass history preceding the workout. |
| `routines`, `programs`, `exercisePrefs` | Map rep bounds, effort, progression rule and increment to `ProgressionInput`. Build chronological exercise exposures from completed workouts and planned set count/rep minimum. Include `isDeload` to start a fresh series. Apply persistent pause status from preferences. Pass elapsed weeks and normalized matched-lift summaries and readiness to `deloadSignals`. Pass slot/rest preference/settings values to `restSeconds` in their named fields. B6 owns program schedule and template instantiation. |
| `settings.equipment` | Pass the selected bar, pair counts and per-collar weight as stored to `plateLoad`, with the requested load in its display unit. Convert to canonical kg for warm-ups or progression. Supply actual available dumbbells or step size. |
| Quick add input | Build a `source: quick` snapshot with parsed `label` and `totals`, and use null for `foodKey/per/resolvedQty/portionLabel`, `qty: 1`, a serving unit and empty portions. Parsed energy preserves its entered unit for the editor. |

## Decisions and spec differences

- TDEE uses the ARCH prior-28-logged-days auto-completeness rule with seven eligible days before applying the heuristic. A logged day has at least one entry and known finite energy. Manual incomplete days are skipped as reference days, manual complete days override auto classification, and unknown energy remains unavailable for adaptation. Historical automatic flags do not affect the baseline median, which avoids recursive classification. Same-day eligible weighs are averaged so multiple measurements do not inflate OLS confidence. Warm-up remaining days assume a complete intake day and weigh-in each day. When an independent prior window is sparse, the formula is the prior. Older windows use the available current profile and composition assumptions because no historical profile series exists.
- The science TDEE fixture's script holds composition at the supplied 90 kg while displaying a declining EWMA. The tested calculation uses that 90 kg input. Production callers supply current trend weight to refresh composition. The model stores full precision and tests round only the displayed values.
- Science §2 caps the change in published expenditure and TG-3 caps the proposal. Both are applied for comparable adaptive updates. Formula targets start during adaptive warm-up. Once adaptive targets are established, sparse logging holds them. Explicit goal/mode changes bypass weekly smoothing and safety floors still apply. TG-7 uses consecutive prescribed deficits, not inferred eating behavior. WB-5 requires complete daily observations for each window, preventing missing intake from triggering the prompt.
- The 2,277 kcal macro example allocates grams before comparing rounded calories. The sum of the displayed grams is 2,276 kcal. Automatic targets preserve the applicable floor after rounding. A custom `{ proteinGPerKg, fatPct }` split (`CUSTOM_MACRO_LIMITS`: 0.8–4 g/kg and 20–80% fat, with carbs as the remainder) stays subject to the whole-body 0.8 g/kg protein floor and 20% fat floor. TG-6 moves a share of the weekly budget using whole carb grams, bounded by available rest-day carbs and the energy floor.
- Science §13 mentions server validation of goals and acknowledgements. ARCH keeps these payloads encrypted from the server. Domain guards implement the rule for the client-side target write path and B7 can reuse them when accepting a check-in.
- Neither averages the equation constants and the Deurenberg sex coefficient and uses the specified 1,350 kcal floor. Sex-specific DRIs with no neither population reference return a null goal. DOTS also requires a selected equation. Life-stage DRIs use National Academies values. DGA's confirmed 10 g added-sugar provision is per meal. The daily 10% reference is the earlier population guidance in science §5.
- Mass/volume cross-conversion requires an explicitly saved portion because there is no snapshot density field. The `serving` unit on a gram or mL basis resolves only through an explicitly named serving portion. Use `portion` for other portion labels. ADR-0006 defines the ±25% deviation relative to macro-derived energy. Unknown macros prevent that test, and optional forward-key `polyolsG` widens the plausible energy interval.
- Rated submaximal singles use the RTS table. Unrated or maximal singles use the logged load. The official table covers up to 15.5 effective reps for the allowed inputs. Science's additional 16-rep entry is unverified and unnecessary for 1–12 actual reps at RPE 6.5–10. Comparison equations in science §§1, 8 and 9 such as Cunningham and IPF GL are outside the selected app formulas.
- Best-in-window scores are monotone when adding sets or swapping within existing group coverage at a fixed date and trend weight. Aging, changing normalization weight, and adding a newly scored lower-valued muscle group can change the overall score under §9's weighting formula. The same-window score retains the strongest historical equivalent, including when a new set uses more load and fewer reps. Curated catalog mappings exclude unscored exercises. The explicitly seeded lat pulldown is eligible.
- Linear resets use three misses as in the scheme pseudocode. Double and RPE use two misses. The shared three-exposure e1RM stall rule remains independent. Low readiness is 1–2 on the five-point scale. Working-set progression excludes warm-ups and drop sets, so accessory drop work does not block a planned working-set progression. Unknown RIR counts as hard for weekly volume.
- Plate search minimizes plate count for a given achievable load and prefers heavier denominations on ties. A tie between loads picks the lighter load. Inventory units are normalized to the target unit for the search. Warm-up and progression prescription rounding uses equipment increments and the §12 downward ties.

## Verification and follow-ups

Setup was `npm ci` in the worker worktree. Added Vitest unit vectors and fast-check properties for unit round trips, finite results, monotone e1RM and optimal bounded plate search. `npx vitest run --project core` passed 200 tests. The complete `npm run ci` gate returned exit 0 and core line coverage was 99.79% (946/948). A first run encountered a temporary conflict on the scaffold's fixed Playwright port. The rerun passed once the port was free.

```text
Test Files  16 passed (16)
Tests       244 passed (244)
Lines       99.72% (1096/1099) [workspace]
27 passed (21.6s) [Playwright]
4 moderate severity vulnerabilities [npm audit --audit-level=high, exit 0]
```

The existing PWA dependency chain still reports four moderate audit findings in glob/minimatch. The gate passed at its configured high severity threshold.

## Fix round 1

Merged the integration branch at merge commit `b452c8e`, including per-checkout Playwright ports and the amended Strength Score weighting. The changes below supersede the initial decisions on sparse WB-5 data, coverage-weighted scores, and goal-change smoothing. Nutrition and training calculation versions are now 2. Body remains at version 1.

| Issue | Change | File under `packages/core/src` | Test |
| --- | --- | --- | --- |
| 1 | Restart stalls after any load change or deload, preserve steady rep climbs and linear progression | `training/progression.ts` | PG-4 restarts stalls after a load increase across double and linear schemes, and never resets a steady rep climb |
| 2 | Suspend adaptive TDEE during pregnancy and lactation, publish formula with the increment, and floor targets at it | `nutrition/tdee.ts`, `nutrition/checkin.ts` | TG-2/WB-4 suspends gestational and postpartum adaptation and keeps the formula minimum |
| 3 | Return a typed unsafe decision when current rules prohibit keeping targets. Successful weekly keeps use kind adaptive | `nutrition/checkin.ts` | TG-3/TG-5 refuses unsafe keep-current decisions and keeps TDEE smoothing on goal changes |
| 4 | WB-5 uses a minimum of four logged days per seven-day window, excludes manual incomplete days, and checks 14 consecutive qualifying windows | `nutrition/checkin.ts` | WB-5 detects a sudden logged drop and tolerates a missing log each week |
| 5 | Weight all five groups, with zeros for uncovered groups. Expose coverage, scored flags, completion, and a comparison helper | `training/strength-score.ts` | PR-1 never lowers scores when adding or swapping catalog exercises and names new groups |
| 6 | Prior adaptive TDEE retains its publication cap on goal changes. A life-stage suspension publishes its formula immediately | `nutrition/checkin.ts` | TG-3/TG-5 refuses unsafe keep-current decisions and keeps TDEE smoothing on goal changes |
| 7 | Report capped with the proposed equipment load and percentage jump | `training/progression.ts` | PG-4 handles double and linear progression, capped physical jumps and paused lifts |
| 8 | Quantize to a 0.05 target-unit grid with bounded states. Return actual plate weights and use the closest retained candidate if capped | `training/plates.ts` | TR-6 bounds mixed-unit plate states and completes a 500 kg search, plus brute-force inventory property |
| 9 | Validate manual energy as a hard rule and expose typed macro-energy, protein, and fat warnings | `nutrition/checkin.ts` | TG-5 validates manual targets with typed macro warnings and independent hard energy rules |
| 10 | First weekly check-in uses the initial effective day as the schedule anchor | `nutrition/checkin.ts` | TG-3 catches up a missed first scheduled weekday |
| 11 | Coordinator owns the ARCH §2.1 amendment for nutrition → body and text → schema/common. Optional shared lint change skipped to keep this fix in scope | No code change | Existing lint gate |
| 12 | Add fast-check coverage for conserving rounded weekly energy and carbs across schedules | `nutrition/targets.test.ts` | TG-6 conserves weekly energy and macros after rounding across schedules |
| 13 | Automatically classify zero logged kcal as incomplete unless manually confirmed | `nutrition/completeness.ts` | NU-6 only considers a zero-energy logged day complete when manually confirmed |
| 14 | Accept food-calorie aliases, grouping/decimal commas and optional long macro suffixes. Return a zero-energy warning with macros | `text/quick-add.ts` | NU-4 accepts food-calorie aliases and comma amounts and warns for macros with zero energy |
| 15 | Clamp logged RPE below 6.5 (RIR above 3.5) to the lowest verified RTS row for e1RM. Unrated sets use Epley | `training/e1rm.ts` | PR-2 stays monotone in logged RIR including beyond the RTS range |
| 16 | Treat abductors and adductors as medium for freshness | `training/volume.ts` | PR-3 recovers abductors and adductors at the medium rate |
| 17 | Document whole-gram macro rounding as the basis of published target energy | `nutrition/macros.ts` | TG-1 computes all presets and rounds after allocating energy |

For B7c, surface `adaptiveSuspended: 'lifeStage'` from the proposal. Postpartum weight loss would inflate an adaptive estimate. Keep-current decisions now have an explicit status. Append only the `ok` record, use the unsafe reasons for feedback, and pass the initial check-in's effective date as `targetsStartDay`. For B6, use `coverage.scored` and `coverage.total` for the building label and `compareStrengthScores` for the overall delta and newly scored groups.

The mixed 10-pair 500 kg plate search retained 5,285 states and completed in 14.50–42.78 ms across four local Node runs. The test allows up to 250 ms on CI. The bounded grid can coalesce distinct mixed-unit configurations into one state, so the reported nearest candidate is an estimate for mixed inventory.

## Fix round 2

Merged integration at `3c90238`. The integration branch's tracked review is byte-identical to the untracked review that was backed up before the merge. The changes below supersede the earlier one-line Quick Add grammar and first-check-in rules. Nutrition calculation version is now 3.

| Item | Change | File under `packages/core/src` | Test |
| --- | --- | --- | --- |
| A1 | Replace free-text Quick Add with the NU-4 form helper. Derive energy when blank, preserve absent nutrients, and return typed errors and warnings | `text/quick-add.ts` | NU-4 builds form entries and derives energy when only macros are given, preserves entered energy and flags only macros that exceed it, and rejects empty, non-finite, negative and overlong form values |
| A2 | Parse numeric fields with locale disambiguation, strict grouping, and optional negative input | `text/decimal.ts` | Parses locale-sensitive decimals and validated digit grouping, and rejects malformed grouping, decimals, and signs without rereading |
| A3 | Read the locale decimal marker from Intl | `text/decimal.ts` | Round-trips hundredths through en-US, de-DE and fr-FR formatting |
| A4 | Parse FD-8 text to query and quantity rows or line-specific errors, including dictation, fractions, aliases, and limits | `text/food-lines.ts` | FD-8 PRD example and dictation, fraction, unit, error/limit, and arbitrary-string property tests |
| A5 | Cover the original form and numeric regressions and use fast-check for the locale round trip | `text/quick-add.test.ts`, `text/decimal.test.ts`, `text/food-lines.test.ts` | NU-4 form vectors, numerical round trips, and positive finite FD-8 quantities |
| A6 | Export all four APIs. Share the existing energy constants through core/units and preserve their nutrition exports | `text/index.ts`, `units/units.ts`, `nutrition/macros.ts`, `nutrition/validate.ts` | Tests import the APIs from the text subpath index. Lint and core typecheck exercise the boundary |
| B1 | Clamp expenditure only in unsuspended adaptive mode. Static and manual mode publish the full formula | `nutrition/checkin.ts` | TG-4 publishes the unclamped formula on static and manual switches |
| B2 | Return the life-stage formula minimum on a manual target shortfall | `nutrition/checkin.ts` | WB-4 returns the formula minimum for a pregnancy manual target below it |
| B3 | Keep the proposal's TDEE if no prior point exists, preserving the deficit start | `nutrition/checkin.ts` | TG-3 records the goal on accept and keep, and preserves deficit history without a prior TDEE |
| B4 | Preserve non-ok proposals. Use unsafe for an actual keep-current refusal, with belowMinimum as the floor reason | `nutrition/checkin.ts` | TG-3/TG-5 refuses unsafe keep-current decisions and keeps TDEE smoothing on goal changes, plus TG-3 passthrough in the history test |
| B5 | Document the 0.05 grid and mixed-inventory estimate. Standard single-unit results are exact when the search completes | `training/plates.ts` | Existing TR-6 exact, brute-force, and mixed search bound tests |
| B6 | Schedule the first check-in on the first chosen weekday at least seven days after targets start. A missed date remains due | `nutrition/checkin.ts` | TG-3 waits a week before the first scheduled weekday and catches up after it |
| B7 | Document the explicit life-stage suspension flag for B7c | `nutrition/checkin.ts` | Existing TG-2/WB-4 suspension test verifies the field and formula source |
| B8 | Include the current goal on successful accepted and kept records | `nutrition/checkin.ts` | TG-3 records the goal on accept and keep, and preserves deficit history without a prior TDEE |

**B5a** should pre-fill editable numeric fields with `Intl.NumberFormat(locale, { useGrouping: false })` and parse each numeric form field with `parseDecimal(value, { decimalSeparator: decimalSeparatorFor(locale) })`. Treat `empty` as null for optional fields and `invalid` as a field error. Pass form values to `quickAddEntry` and save the returned `totals`. Numbers-light passes `energy: null`. Explicit zero with positive macros meets both warning conditions, so the UI can prioritize the zero-energy warning. Use `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })` only for FD-8 and match successful row queries through the search worker; rows can come back as `invalidQuantity` (or `missingFood`), and dictation sentence splits count toward `FOOD_LINES_MAX` (50 rows, 51 gives `tooManyItems`). Keep item errors attached to their original `source` for the review list.

**B7c** should pass the initial effective date as `targetsStartDay` and omit `lastDecisionDay` until the first actual weekly decision. A Monday start can first be due the following Monday. A Tuesday start skips the immediate Monday and is first due the Monday after that. Read `adaptiveSuspended` to explain why an adaptive-mode proposal uses the formula. The check-in `kind` describes the decision record. `decideCheckIn` passes through non-ok proposals, and only successful decisions include the fields for a new record, including `goal`. Manual life-stage shortfalls include `minimumKcal`, whereas `{ status: 'lifeStage' }` can also arrive without `minimumKcal` (from `energyGoal`, for example `pregnancyT2` with a manual 1,700 kcal target and goal `'lose'`), so B7c must handle both shapes. Postpartum weight loss would inflate an adaptive estimate.

B7 should integrate data joins and derived cache invalidation. B6 should connect the curated mapping to real exercise IDs and round to actual gym equipment. The stride factor is unverified and the training/energy estimates retain the product labels specified in the PRD. No new dependencies were installed.
