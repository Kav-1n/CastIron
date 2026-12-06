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
| `labelPlausibility`, `foodLabelPlausibility`, `parseQuickAdd` | §4 and ADR-0006 / PRD NU-4 | Tolerance boundary, alcohol, polyols, per-mass ceilings, kcal and kJ entry, typed errors and arbitrary text | Implemented |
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
| `settings.profile`, `targets` | Use `ageInYears(birthYearMonth,today)`. Supply weight and latest trend weight separately. Map goal weight through `toKg`, forward `lifeStage`, PAL, mode, exercise policy, macros and acknowledgement. Custom macro split uses kcal percentages and water override is mL. An omitted override asks for the profile default and an explicit null disables it. |
| `checkIns` | Select the last applicable live record using ARCH's `(effectiveFrom, hlc, id)` ordering and pass its published TDEE, targets and previously recorded trend weight to `proposeCheckIn`. Pass `goalChange` for an explicit revision. Append `decideCheckIn`'s record with normal repository metadata. Keeping current preserves both the active targets and the baseline and records the decision day. Feed ordered rows to `continuousDeficitStart` for maintenance suggestions. |
| `workouts`, `sets` | Join by workout ID and exercise key and pass only completed sets. Map `weight` through `toKg`; use `bodyweightLoadKg` for assisted or weighted bodyweight exercises. Join catalog muscle roles and the curated anchor map. Double the per-hand dumbbell-bench load for that anchor. Supply workout day and set completion time independently. For `workoutPrs` pass history preceding the workout. |
| `routines`, `programs`, `exercisePrefs` | Map rep bounds, effort, progression rule and increment to `ProgressionInput`. Build chronological exercise exposures from completed workouts and planned set count/rep minimum. Include `isDeload` to start a fresh series. Apply persistent pause status from preferences. Pass elapsed weeks and normalized matched-lift summaries and readiness to `deloadSignals`. Pass slot/rest preference/settings values to `restSeconds` in their named fields. B6 owns program schedule and template instantiation. |
| `settings.equipment` | Pass the selected bar, pair counts and per-collar weight as stored to `plateLoad`, with the requested load in its display unit. Convert to canonical kg for warm-ups or progression. Supply actual available dumbbells or step size. |
| Quick add input | Build a `source: quick` snapshot with parsed `label` and `totals`, and use null for `foodKey/per/resolvedQty/portionLabel`, `qty: 1`, a serving unit and empty portions. Parsed energy preserves its entered unit for the editor. |

## Decisions and spec differences

- TDEE uses the ARCH prior-28-logged-days auto-completeness rule with seven eligible days before applying the heuristic. A logged day has at least one entry and known finite energy. Manual incomplete days are skipped as reference days, manual complete days override auto classification, and unknown energy remains unavailable for adaptation. Historical automatic flags do not affect the baseline median, which avoids recursive classification. Same-day eligible weighs are averaged so multiple measurements do not inflate OLS confidence. Warm-up remaining days assume a complete intake day and weigh-in each day. When an independent prior window is sparse, the formula is the prior. Older windows use the available current profile and composition assumptions because no historical profile series exists.
- The science TDEE fixture's script holds composition at the supplied 90 kg while displaying a declining EWMA. The tested calculation uses that 90 kg input. Production callers supply current trend weight to refresh composition. The model stores full precision and tests round only the displayed values.
- Science §2 caps the change in published expenditure and TG-3 caps the proposal. Both are applied for comparable adaptive updates. Formula targets start during adaptive warm-up. Once adaptive targets are established, sparse logging holds them. Explicit goal/mode changes bypass weekly smoothing and safety floors still apply. TG-7 uses consecutive prescribed deficits, not inferred eating behavior. WB-5 requires complete daily observations for each window, preventing missing intake from triggering the prompt.
- The 2,277 kcal macro example allocates grams before comparing rounded calories. The sum of the displayed grams is 2,276 kcal. Automatic targets preserve the applicable floor after rounding. A custom percentage split stays subject to the protein and fat floors. TG-6 moves a share of the weekly budget using whole carb grams, bounded by available rest-day carbs and the energy floor.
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

B7 should integrate data joins and derived cache invalidation. B6 should connect the curated mapping to real exercise IDs and round to actual gym equipment. The stride factor is unverified and the training/energy estimates retain the product labels specified in the PRD. No new dependencies were installed.
