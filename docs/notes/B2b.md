# B2b — Data Pipeline: Apparatus Tags and Substitution Checks

## Outcome

Done (`docs/task-specs/B2b.md`, PRD PG-8, ON-3, TR-8). Every catalog exercise now carries canonical `needs` apparatus tags (`rack`, `bench`, `pullUpBar`, `dipBars`), equipment and movement-pattern misclassifications affecting substitution are fixed in dedicated revertible commits, build-time guards enforce zero unresolved instruction hits and zero missing or unreachable chain/template IDs, committed fixtures cover all 108 template and chain exercises (`139` exercises, `899,485` B total < 1 MB), and `tools/data/reports/exercises.json` records apparatus breakdowns, audit counts, the 22×5 substitution preview, and automatic fallback diagnostics.

- **Line coverage of new pure modules** (`npx vitest run tools/data/src/needs.test.ts tools/data/src/substitution-report.test.ts --coverage --coverage.include="tools/data/src/{needs,substitution-report}.ts"`):
  - `tools/data/src/needs.ts`: **100% lines** (`99.41%` statements, `94.23%` branches, `97.43%` functions)
  - `tools/data/src/substitution-report.ts`: **100% lines** (`100%` statements, `81.39%` branches, `100%` functions)

---

## Commit Split & Revert Cost Analysis

Base commit on `Kav1n/feat-fitness-nutrition-app`: `729f6b2`. Branch: `Kav1n/b2b-apparatus`.

| # | Commit | Deliverable | Summary | Cost if reverted by coordinator |
|---|---|---|---|---|
| 1 | `bec9517` | D1 | `feat(core): add needs apparatus list to CatalogExercise schema` | Core schema prerequisite for all B2b commits |
| 2 | `765583e` | D2–D4 | `feat(data): add apparatus inference rules, instruction audit, and needs.csv` | Core apparatus inference & audit |
| 3 | `c5e2540` | D5 | `feat(data): fix equipment values for assisted machines, band pulls, and parallel-bar raises` | Striking D5 makes `fx:cs-assisted-pull-up-machine` (`bodyweight`) fit every gym again, changing `Close-Grip_Front_Lat_Pulldown` at Home gym, Dumbbells & bench, Bodyweight, and Bodyweight + pull-up bar, and `Pullups` at Dumbbells & bench and Bodyweight, to `cs-assisted-pull-up-machine`; `Lying_Leg_Curls` at Home gym changes from `Seated_Band_Hamstring_Curl` to `Stiff-Legged_Dumbbell_Deadlift`. Requires regenerating fixtures and reports and updating the pinned preview in `substitution-report.test.ts`. (`needs.csv` still passes with 0 unresolved hits.) |
| 4 | `0e46210` | D6a | `feat(data): make movement-pattern name regexes plural-tolerant` | Striking D6a reverts 12 plural/variant-named exercises (`Barbell_Step_Ups`, `Dumbbell_Step_Ups`, `Bench_Dips`, `Ring_Dips`, `Cable_Deadlifts`, `One-Arm_Kettlebell_Swings`, `Pull_Through`, `Physioball_Hip_Bridge`, `Seated_Good_Mornings`, `Mixed_Grip_Chin`, `Cable_Rope_Rear-Delt_Rows`, `Hyperextensions_Back_Extensions`) to muscle/compound fallbacks. `needs.csv` still passes with 0 unresolved hits; requires regenerating fixtures (`Bench_Dips`, `One-Arm_Kettlebell_Swings`, `Pull_Through` are in `select.json`) and reports. Pinned preview is unchanged. |
| 5 | `c04c055` | D6b | `feat(data): classify compound upper-body push fallback as horizontalPush` | Striking D6b reverts 11 triceps-primary compound presses (`Board_Press`, `Close-Grip_Dumbbell_Press`, `Close-Grip_EZ-Bar_Press`, `Decline_Close-Grip_Bench_To_Skull_Crusher`, `Dumbbell_Floor_Press`, `Floor_Press`, `Floor_Press_with_Chains`, `JM_Press`, `One_Arm_Floor_Press`, `Pin_Presses`, `Push-Ups_-_Close_Triceps_Position`) from `horizontalPush` to `horizontalPull`. Because `Decline_Close-Grip_Bench_To_Skull_Crusher` and the seed rows are pinned in `needs.csv`, `needs.csv` still passes with 0 unresolved hits; requires regenerating fixtures (`Push-Ups_-_Close_Triceps_Position` is in `select.json`) and reports. Pinned preview is unchanged. |
| 6 | `a00de22` | D6c | `feat(data): add movement-pattern curation overrides for pullovers and misclassified lifts` | Striking D6c removes the 12 pattern/restClass/increment rows in `curation/exercises.csv` (`Wide-Grip_Decline_Barbell_Pullover` regains `rack` from rule K2). `needs.csv` still passes with 0 unresolved hits; requires regenerating fixtures (`Back_Flyes_-_With_Bands` is in `select.json`) and reports. Pinned preview is unchanged. |
| 7 | `b5310e7` | D7–D8 | `feat(data): add substitution chain guards and expand exercise fixtures` | Build guards, Prettier-compatible fixture/report JSON writer, `select.json` (`139` exercises), `fixtures/exercises.json`, `reports/fixtures.json` |
| 8 | `efa26eb` | D9 | `feat(data): add substitution preview and fallback diagnostics to exercises report` | `substitution-report.ts`, `substitution-report.test.ts`, `reports/exercises.json`, `reports/manifest.json` |
| 9 | `f015121` | Hand-off | `docs(notes): add B2b hand-off note` | Documentation only (`docs/notes/B2b.md`) |

---

## Files Changed

- `packages/core/src/schema/catalog.ts` & `packages/core/src/schema/catalog.test.ts`: Added `needs: z.array(Apparatus).default([])` to `catalogExerciseShape` (`format` remains `1`) and canonical deduplicated `APPARATUS`-order check in `checkCatalogExercise`.
- `packages/core/src/training/substitution-catalog.test.ts`: Added compile-time (`expectTypeOf<CatalogExercise>().toExtend<SubstitutionCandidate>()` + typed function) and runtime compatibility tests for `fitsGym`, `rankSubstitutes`, and `substituteFor` on parsed `CatalogExercise` records. (`packages/core/src/training/**` is otherwise untouched.)
- `tools/data/src/needs.ts` & `tools/data/src/needs.test.ts`: Pure `NEEDS_RULES` (15 rules), `inferNeeds`, `needsMatchText`, `NOT_A_RACK`, `AUDIT_KEYWORDS`, `parseNeedsCsv` (`Map`-backed), `applyNeedsAndAudit`, and `assertNoUnresolvedInstructionHits`, plus `[PG-8]` offline unit tests for D2–D8.
- `tools/data/curation/needs.csv`: `115` reviewed rows (`23` seed rows verbatim + `81` curated-instruction audit rows + `1` pre-D6b safety confirmation row `Decline_Close-Grip_Bench_To_Skull_Crusher` + `10` rows covering raw upstream-instruction hits masked by shortened `exercises.csv` instructions, including `Dumbbell_Flyes` → `bench`).
- `tools/data/curation/additions.csv` & `tools/data/curation/exercises.csv`: D5 equipment fixes (`2` in `additions.csv`, `3` partial rows in `exercises.csv`) and D6c movement-pattern overrides (`12` rows in `exercises.csv` with derived `restClass` and `defaultIncrement`).
- `tools/data/src/exercises.ts`: Exported `PATTERN_NAME_REGEXES` (D6a), compound push fallback (D6b), `needs.csv` + instruction audit integration, `assertValidSubstitutionCatalog` guard inside `buildExercises` (D7), and `exercises.json` report fields (D9).
- `tools/data/src/lib/deterministic.ts` & `tools/data/src/fixtures.ts`: Added `canonicalPrettierJson` so `writeReportFile` and `buildFixtures` emit Prettier-formatted JSON directly (zero diff on untouched `foods.json`, `words.json`, `blocklist.json`, `upc/*.json`, and `reports/{foods,upc,words,blocklist}.json`, and `npm run format:check` passes immediately after `data:build` + `data:fixtures` without invalidating `totalFixturesBytes`), raised `FixtureSelection.exerciseIds` max from `90` to `160`, and added `select.json` chain/template guards in `buildFixtures`.
- `tools/data/src/substitution-report.ts`, `tools/data/src/substitution-report.test.ts`, & `tools/data/src/index.ts`: Pure breakdown, preview, and fallback report helpers and `[PG-8]` pinned preview + bucket-edge tests.
- `tools/data/fixtures/{select.json,exercises.json}` & `tools/data/reports/{exercises,fixtures,manifest}.json`: Regenerated deterministic fixtures and reports (`package-lock.json` is unchanged; no file > 1 MB).

---

## Counts Comparison (Spec Expected vs B2b Build)

### 1. Rule Hits (`NEEDS_RULES`)

| Rule | Apparatus | B2 Raw (no fixes) | Spec Expected (after D5–D6) | B2b Build | Diff & Reason |
|---|---|---:|---:|---:|---|
| `B1` | `bench` | 45 | 45 | **45** | Exact match |
| `B2` | `bench` | 38 | 38 | **38** | Exact match |
| `B3` | `bench` | 32 | 34 | **34** | Exact match |
| `B4` | `bench` | 37 | 37 | **37** | Exact match |
| `B5` | `bench` | 15 | 15 | **15** | Exact match |
| `B6` | `bench` | 3 | 3 | **3** | Exact match |
| `K1` | `rack` | 36 | 35 | **35** | Exact match |
| `K2` | `rack` | 16 | 19 | **19** | Exact match |
| `K3` | `rack` | 11 | 11 | **11** | Exact match |
| `K4` | `rack` | 9 | 9 | **9** | Exact match |
| `K5` | `rack` | 1 | 1 | **1** | Exact match |
| `P1` | `pullUpBar` | 15 | 15 | **15** | Exact match |
| `P2` | `pullUpBar` | 2 | 2 | **2** | Exact match |
| `D1` | `dipBars` | 3 | 3 | **3** | Exact match |
| `D2` | `dipBars` | 2 | 2 | **2** | Exact match |

### 2. Apparatus Counts (`breakdown.byNeeds`)

| Apparatus | B2 Raw (spec / ours) | With D3 Seed + D5–D6 (spec / ours) | Final Post-Triage (`reports/exercises.json`) | Reason for Post-Triage Change from Seed-Only |
|---|---|---|---|---|
| `rack` | 73 / **73** | 76 / **76** | **81** | `+5` from instruction-audit triage: `Barbell_Incline_Shoulder_Raise`, `Decline_EZ_Bar_Triceps_Extension`, `Reverse_Band_Deadlift`, `Reverse_Band_Sumo_Deadlift`, `Single-Leg_High_Box_Squat` |
| `bench` | 124 / **124** | 136 / **136** | **165** | `+29` (`+28` from curated-instruction audit triage: `Anti-Gravity_Press`, `Bradford_Rocky_Presses`, `Cable_Wrist_Curl`, `Chain_Handle_Extension`, `Chain_Press`, `Dumbbell_Tricep_Extension_-Pronated_Grip`, `External_Rotation`, `Flutter_Kicks`, `Kneeling_Cable_Triceps_Extension`, `Lying_Close-Grip_Bar_Curl_On_High_Pulley`, `Lying_Face_Down_Plate_Neck_Resistance`, `Lying_Face_Up_Plate_Neck_Resistance`, `Middle_Back_Shrug`, `One_Arm_Pronated_Dumbbell_Triceps_Extension`, `One_Arm_Supinated_Dumbbell_Triceps_Extension`, `One_Leg_Barbell_Squat`, `Press_Sit-Up`, `Reverse_Flyes`, `Reverse_Flyes_With_External_Rotation`, `Seated_Band_Hamstring_Curl`, `Seated_Head_Harness_Neck_Resistance`, `Seated_Leg_Tucks`, `Seated_Two-Arm_Palms-Up_Low-Pulley_Wrist_Curl`, `Smith_Machine_Hip_Raise`, `Smith_Single-Leg_Split_Squat`, `Tate_Press`, `Weighted_Sit-Ups_-_With_Bands`, `Weighted_Squat`; `+1` from upstream-instruction audit: `Dumbbell_Flyes` "Flat Dumbbell Chest Fly", whose rewritten `exercises.csv` instructions omitted "flat bench") |
| `pullUpBar` | 17 / **17** | 18 / **18** | **19** | `+1` from instruction-audit triage: `Wind_Sprints` ("Hang from a pull-up bar") |
| `dipBars` | 4 / **4** | 4 / **4** | **4** | Unchanged |
| `none` | 697 / **697** | 686 / **686** | **655** | `-31` exercises that had `needs: []` under seed-only gained `rack` (`3`: `Reverse_Band_Deadlift`, `Reverse_Band_Sumo_Deadlift`, `Single-Leg_High_Box_Squat`), `bench` (`27`: the `29` above minus `Bradford_Rocky_Presses` and `One_Leg_Barbell_Squat`, which already had `rack`), or `pullUpBar` (`1`: `Wind_Sprints`) |

### 3. Instruction Audit & Override Counts (`needsAudit`)

- **Seed rows only (Deliverable 3, before Deliverable 4 triage):**
  - All 23 seed rows of Deliverable 3 are preserved verbatim in `tools/data/curation/needs.csv` (zero changes to any seed row).
  - `changed`: **10** vs spec **10** (exact match: `Band_Skull_Crusher`, `Body_Tricep_Press`, `Bodyweight_Mid_Row`, `Cable_Lying_Triceps_Extension`, `Cable_Seated_Crunch`, `EZ-Bar_Skullcrusher`, `Seated_Cable_Shoulder_Press`, `Seated_Good_Mornings`, `Smith_Machine_Overhead_Shoulder_Press`, `cs-copenhagen-plank`).
  - `confirmed`: **13** vs spec **13** (exact match: `Board_Press`, `Close-Grip_Dumbbell_Press`, `Close-Grip_EZ-Bar_Press`, `Concentration_Curls`, `Decline_Push-Up`, `Dumbbell_Shoulder_Press`, `Floor_Press`, `Floor_Press_with_Chains`, `Incline_Push-Up`, `JM_Press`, `One-Arm_Dumbbell_Row`, `Pin_Presses`, `Spider_Crawl`).
  - **Pre-triage unresolved hits on built `CatalogExercise.instructions`:** **84 hits on 81 exercises** (`rack: 32, bench: 48, pullUpBar: 4, dipBars: 0`) — **exact match** with spec (`84` on `81`: `rack 32, bench 48, pullUpBar 4, dipBars 0`).
  - **Pre-triage unresolved hits on raw upstream `free-exercise-db` instructions:** **94 hits on 91 exercises** (`rack: 37, bench: 53, pullUpBar: 4, dipBars: 0`) — the same 84 hits plus 10 curated exercises whose `curation/exercises.csv` instruction rewrites omitted apparatus words (`Arnold_Dumbbell_Press`, `Barbell_Shoulder_Press`, `Cable_Seated_Lateral_Raise`, `Dumbbell_Flyes`, `Hack_Squat`, `Leg_Press`, `Lying_Leg_Curls`, `Smith_Machine_Bench_Press`, `Smith_Machine_Incline_Bench_Press`, `Smith_Machine_Squat`). All 10 were reviewed and added to `needs.csv` (`Dumbbell_Flyes` needed `bench`; the other 9 confirmed their rule results), and `applyNeedsAndAudit` / `assertNoUnresolvedInstructionHits` audit **both** curated and upstream text so a curated instruction rewrite can never mask an upstream hit.
- **After triage (`tools/data/reports/exercises.json`):**
  - `unresolvedInstructionHits` (curated text): **`{ bench: 0, dipBars: 0, pullUpBar: 0, rack: 0 }`** (**0** total).
  - `unresolvedUpstreamInstructionHits` (upstream text): **`{ bench: 0, dipBars: 0, pullUpBar: 0, rack: 0 }`** (**0** total).
  - `needs.csv` rows: **115** total (`45` `changed`, `70` `confirmed`).

### 4. Movement-Pattern Breakdown (`breakdown.byMovementPattern`)

| Pattern | Spec B2 Now | Ours B2 Baseline | Spec After (a)+(b) | Ours After (a)+(b) | Spec After (c) | Ours Final (`reports/exercises.json`) | Diff |
|---|---:|---:|---:|---:|---:|---:|---|
| `carry` | 7 | 7 | 7 | 7 | 7 | **7** | 0 |
| `conditioning` | 77 | 77 | 77 | 77 | 77 | **77** | 0 |
| `core` | 82 | 82 | 82 | 82 | 83 | **83** | 0 |
| `hinge` | 76 | 76 | 82 | 82 | 83 | **83** | 0 |
| `horizontalPull` | 59 | 59 | 45 | 45 | 44 | **44** | 0 |
| `horizontalPush` | 73 | 73 | 86 | 86 | 82 | **82** | 0 |
| `isolationLower` | 32 | 32 | 32 | 32 | 35 | **35** | 0 |
| `isolationUpper` | 184 | 184 | 183 | 183 | 190 | **190** | 0 |
| `lunge` | 15 | 15 | 17 | 17 | 17 | **17** | 0 |
| `mobility` | 126 | 126 | 126 | 126 | 126 | **126** | 0 |
| `squat` | 81 | 81 | 75 | 75 | 70 | **70** | 0 |
| `verticalPull` | 28 | 28 | 29 | 29 | 28 | **28** | 0 |
| `verticalPush` | 60 | 60 | 59 | 59 | 58 | **58** | 0 |

### 5. Chain Guards & Fixture Totals

| Metric | Spec Expected | B2b Build | Notes |
|---|---:|---:|---|
| Distinct chain + template IDs | 108 | **108** | Exact match |
| Missing chain or template IDs | 0 | **0** | Exact match |
| Unreachable chain members | 0 | **0** | Exact match |
| Missing IDs added to `select.json` | 71 (68 → 139) | **71** (68 → **139**) | Exact match |
| `tools/data/fixtures/` total bytes | ~870 KB (< 1,000,000 B) | **899,485 B** | 100,515 B below 1 MB cap; only `exercises.json` and `select.json` changed |

---

## Scripted Full Field Diff (B2 Baseline vs B2b Catalog)

Generated by script across all 900 exercises and all fields (`equipment`, `movementPattern`, `restClass`, `defaultIncrement`, `needs`, and every remaining `CatalogExercise` field). Aside from the new additive `needs` field (`absent` in B2 → `Apparatus[]` in B2b) on every exercise, **exactly 40 exercises** changed (`5` in D5 + `23` in D6a/D6b + `12` in D6c), with zero changes to any other exercise or field:

| Exercise ID | Source | Changed Fields (`old` → `new`) | `needs` (`B2` → `B2b`; rule effect of D5/D6) |
|---|---|---|---|
| `fx:cs-assisted-dip-machine` | D5 | `equipment`: `bodyweight` → `machine` | `absent` → `[]` (D2 left `[]`; machine station replaces `dipBars`) |
| `fx:cs-assisted-pull-up-machine` | D5 | `equipment`: `bodyweight` → `machine` | `absent` → `[]` (P1 only matches `bodyweight`/`other`) |
| `fx:Band_Assisted_Pull-Up` | D5 | `equipment`: `other` → `band` | `absent` → `['pullUpBar']` (P1 matches pull-up after `equipment`: `other` → `band`) |
| `fx:Seated_Band_Hamstring_Curl` | D5 | `equipment`: `other` → `band` | `absent` → `['bench']` (`inferNeeds` `[]`; `bench` added in triage) |
| `fx:Knee_Hip_Raise_On_Parallel_Bars` | D5 | `equipment`: `other` → `bodyweight` | `absent` → `['dipBars']` (D2 matches `"parallel bars"`, confirmed in triage) |
| `fx:Barbell_Step_Ups` | D6a | `movementPattern`: `squat` → `lunge`; `restClass`: `heavyCompound` → `compound` | `absent` → `['rack']` (K1 gives `rack`; `needs.csv` row confirms it) |
| `fx:Dumbbell_Step_Ups` | D6a | `movementPattern`: `squat` → `lunge` | `absent` → `[]` |
| `fx:Bench_Dips` | D6a | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['bench']` (B1) |
| `fx:Ring_Dips` | D6a | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `[]` (D1 excludes `"ring"`) |
| `fx:Cable_Deadlifts` | D6a | `movementPattern`: `squat` → `hinge` | `absent` → `[]` (confirmed in triage) |
| `fx:One-Arm_Kettlebell_Swings` | D6a | `movementPattern`: `squat` → `hinge` | `absent` → `[]` |
| `fx:Pull_Through` | D6a | `movementPattern`: `squat` → `hinge` | `absent` → `[]` |
| `fx:Physioball_Hip_Bridge` | D6a | `movementPattern`: `squat` → `hinge` | `absent` → `[]` |
| `fx:Seated_Good_Mornings` | D6a | `movementPattern`: `horizontalPull` → `hinge` | `absent` → `['rack', 'bench']` (K4 gives `['rack']`; seed row adds `bench`) |
| `fx:Mixed_Grip_Chin` | D6a | `movementPattern`: `horizontalPull` → `verticalPull` | `absent` → `['pullUpBar']` (P1) |
| `fx:Cable_Rope_Rear-Delt_Rows` | D6a | `movementPattern`: `verticalPush` → `horizontalPull` | `absent` → `[]` |
| `fx:Hyperextensions_Back_Extensions` | D6a | `movementPattern`: `isolationUpper` → `hinge` | `absent` → `[]` (confirmed in triage) |
| `fx:Board_Press` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['rack', 'bench']` (`[]` → `['rack', 'bench']` via K2+B3, confirmed by seed) |
| `fx:Close-Grip_Dumbbell_Press` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['bench']` (`[]` → `['bench']` via B3, confirmed by seed) |
| `fx:Close-Grip_EZ-Bar_Press` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['bench']` (`[]` → `['bench']` via B3, confirmed by seed) |
| `fx:Decline_Close-Grip_Bench_To_Skull_Crusher` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['rack', 'bench']` (`['bench']` → `['rack', 'bench']` via K2+B1/B2/B3) |
| `fx:Dumbbell_Floor_Press` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `[]` (B3 excludes `"floor"`) |
| `fx:Floor_Press` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['rack']` (`[]` → `['rack']` via K2; B3 excludes `"floor"`; confirmed by seed) |
| `fx:Floor_Press_with_Chains` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['rack']` (`[]` → `['rack']` via K2; B3 excludes `"floor"`; confirmed by seed) |
| `fx:JM_Press` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['rack', 'bench']` (`[]` → `['rack', 'bench']` via K2+B3, confirmed by seed) |
| `fx:One_Arm_Floor_Press` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['rack']` (`[]` → `['rack']` via K2; B3 excludes `"floor"`; confirmed in triage) |
| `fx:Pin_Presses` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `['rack', 'bench']` (`[]` → `['rack', 'bench']` via K2+B3, confirmed by seed) |
| `fx:Push-Ups_-_Close_Triceps_Position` | D6b | `movementPattern`: `horizontalPull` → `horizontalPush` | `absent` → `[]` (`equipment: 'bodyweight'`, not `FREE`) |
| `fx:Back_Flyes_-_With_Bands` | D6c | `movementPattern`: `verticalPush` → `isolationUpper` | `absent` → `[]` (confirmed in triage) |
| `fx:Bent-Arm_Barbell_Pullover` | D6c | `movementPattern`: `verticalPull` → `isolationUpper`; `restClass`: `compound` → `isolation`; `defaultIncrement`: `{kg: 2.5, lb: 5}` → `{kg: 1.25, lb: 2.5}` | `absent` → `['bench']` (B5) |
| `fx:Bent-Arm_Dumbbell_Pullover` | D6c | `movementPattern`: `horizontalPush` → `isolationUpper`; `restClass`: `compound` → `isolation`; `defaultIncrement`: `{kg: 2.5, lb: 5}` → `{kg: 1.25, lb: 2.5}` | `absent` → `['bench']` (B3+B5 → B5, stays `['bench']`) |
| `fx:Calf_Press_On_The_Leg_Press_Machine` | D6c | `movementPattern`: `squat` → `isolationLower`; `restClass`: `compound` → `isolation` | `absent` → `[]` (confirmed in triage) |
| `fx:Flutter_Kicks` | D6c | `movementPattern`: `squat` → `core`; `restClass`: `highRep` → `isolation` | `absent` → `['bench']` (`inferNeeds` `[]`; `bench` added in triage) |
| `fx:Front_Raise_And_Pullover` | D6c | `movementPattern`: `horizontalPush` → `isolationUpper`; `restClass`: `heavyCompound` → `isolation`; `defaultIncrement`: `{kg: 2.5, lb: 5}` → `{kg: 1.25, lb: 2.5}` | `absent` → `['bench']` (B5; `"pullover"` excluded from K2) |
| `fx:Glute_Ham_Raise` | D6c | `movementPattern`: `squat` → `isolationLower`; `restClass`: `compound` → `isolation` | `absent` → `[]` |
| `fx:High_Cable_Curls` | D6c | `movementPattern`: `horizontalPull` → `isolationUpper`; `restClass`: `compound` → `isolation`; `defaultIncrement`: `{kg: 2.5, lb: 5}` → `{kg: 1.25, lb: 2.5}` | `absent` → `[]` |
| `fx:Natural_Glute_Ham_Raise` | D6c | `movementPattern`: `squat` → `isolationLower` | `absent` → `[]` (confirmed in triage) |
| `fx:Straight-Arm_Dumbbell_Pullover` | D6c | `movementPattern`: `horizontalPush` → `isolationUpper`; `restClass`: `compound` → `isolation`; `defaultIncrement`: `{kg: 2.5, lb: 5}` → `{kg: 1.25, lb: 2.5}` | `absent` → `['bench']` (B3+B5 → B5, stays `['bench']`) |
| `fx:Wide-Grip_Decline_Barbell_Pullover` | D6c | `movementPattern`: `horizontalPush` → `isolationUpper`; `restClass`: `heavyCompound` → `isolation`; `defaultIncrement`: `{kg: 2.5, lb: 5}` → `{kg: 1.25, lb: 2.5}` | `absent` → `['bench']` (`['rack', 'bench']` → `['bench']` when D6c drops `horizontalPush` K2) |
| `fx:Wide_Stance_Stiff_Legs` | D6c | `movementPattern`: `squat` → `hinge` | `absent` → `[]` |

---

## Instruction Audit Triage (`tools/data/curation/needs.csv`)

### Summary by Triage Case (92 Added Rows Beyond the 23 Seed Rows = 115 Total)

1. **Added apparatus — setup depends on it (`35` exercises: `5` `rack`, `29` `bench`, `1` `pullUpBar`):**
   - **Bar taken from or suspended in a rack (`5`):**
     - `Barbell_Incline_Shoulder_Raise` (`rack` hit → `rack|bench`, added `rack`: Lying on an incline bench; bar taken from a rack)
     - `Decline_EZ_Bar_Triceps_Extension` (`rack` hit → `rack|bench`, added `rack`: Lying on a decline bench; bar taken from a rack)
     - `Reverse_Band_Deadlift` (`power rack` hit → `rack`, added `rack`: Bands suspend the barbell from the top of a power rack)
     - `Reverse_Band_Sumo_Deadlift` (`power rack` hit → `rack`, added `rack`: Bands suspend the barbell from the top of a power rack)
     - `Single-Leg_High_Box_Squat` (`rack` hit → `rack`, added `rack`: Box set inside a rack with a band or rope hung overhead for support)
   - **Lying, prone, or seated on a bench — including a separate bench placed at a cable station or Smith machine (`29`):**
     - `Anti-Gravity_Press` (`bench` hit → `bench`: Lying chest-down on an incline bench)
     - `Bradford_Rocky_Presses` (`bench` hit → `rack|bench`: Seated on a bench; bar taken from a rack)
     - `Cable_Wrist_Curl` (`bench` hit → `bench`: Seated on a bench placed in front of a low pulley)
     - `Chain_Handle_Extension` (`bench` hit → `bench`: Lying on a flat bench)
     - `Chain_Press` (`bench` hit → `bench`: Lying on a flat bench)
     - `Dumbbell_Flyes` (`bench` upstream hit → `bench`: Lying on a flat bench; shortened `exercises.csv` instructions omitted "flat bench")
     - `Dumbbell_Tricep_Extension_-Pronated_Grip` (`bench` hit → `bench`: Lying on a flat bench)
     - `External_Rotation` (`bench` hit → `bench`: Lying sideways on a flat bench)
     - `Flutter_Kicks` (`bench` hit → `bench`: Lying prone with hips at the edge of a flat bench)
     - `Kneeling_Cable_Triceps_Extension` (`bench` hit → `bench`: Kneeling with upper arms braced on a bench at a high pulley)
     - `Lying_Close-Grip_Bar_Curl_On_High_Pulley` (`bench` hit → `bench`: Lying on a flat bench placed at a high pulley)
     - `Lying_Face_Down_Plate_Neck_Resistance` (`bench` hit → `bench`: Lying prone on a flat bench with head off the edge)
     - `Lying_Face_Up_Plate_Neck_Resistance` (`bench` hit → `bench`: Lying supine on a flat bench with head off the edge)
     - `Middle_Back_Shrug` (`bench` hit → `bench`: Lying chest-down on an incline bench)
     - `One_Arm_Pronated_Dumbbell_Triceps_Extension` (`bench` hit → `bench`: Lying on a flat bench)
     - `One_Arm_Supinated_Dumbbell_Triceps_Extension` (`bench` hit → `bench`: Lying on a flat bench)
     - `One_Leg_Barbell_Squat` (`bench` hit → `rack|bench`: Barbell rear-foot-elevated split squat with rear foot on a bench)
     - `Press_Sit-Up` (`bench` hit → `bench`: Performed lying on an abdominal or decline bench)
     - `Reverse_Flyes` (`bench` hit → `bench`: Lying chest-down on an incline bench)
     - `Reverse_Flyes_With_External_Rotation` (`bench` hit → `bench`: Lying chest-down on an incline bench)
     - `Seated_Band_Hamstring_Curl` (`bench` hit → `bench`: Seated on a bench facing a low band anchor)
     - `Seated_Head_Harness_Neck_Resistance` (`bench` hit → `bench`: Seated at the end of a flat bench)
     - `Seated_Leg_Tucks` (`bench` hit → `bench`: Seated crosswise on a bench leaning back 45 degrees with legs below hip level)
     - `Seated_Two-Arm_Palms-Up_Low-Pulley_Wrist_Curl` (`bench` hit → `bench`: Seated on a bench placed in front of a low pulley)
     - `Smith_Machine_Hip_Raise` (`rack` + `bench` hits → `bench`: Lying on a bench placed in the Smith machine; bar hooks belong to the Smith machine)
     - `Smith_Single-Leg_Split_Squat` (`rack` + `bench` hits → `bench`: Rear foot rests on a bench behind the Smith machine; bar hooks belong to the Smith machine)
     - `Tate_Press` (`bench` hit → `bench`: Lying on a flat bench)
     - `Weighted_Sit-Ups_-_With_Bands` (`bench` hit → `bench`: Performed on a decline bench with bands anchored to its base)
     - `Weighted_Squat` (`bench` hit → `bench`: Belt squat standing across flat benches so the weight hangs below)
   - **Hanging from a pull-up bar (`1`):**
     - `Wind_Sprints` (`hang from` hit → `pullUpBar`: Hanging knee sprints from a pull-up bar)

2. **Confirmed rule result — kit belongs to a machine, Smith machine, cable tower, or dedicated station (`23` exercises: `13` machine/cable + `10` Smith):**
   - **Machine / cable built-in uprights, safety bars, bar catches, or pads (`13`):**
     - `Cable_Deadlifts` (`uprights` hit → ``: Uprights belong to the cable crossover station)
     - `Cable_Shoulder_Press` (`uprights` hit → ``: Standing press; uprights belong to the cable crossover station)
     - `Calf_Press_On_The_Leg_Press_Machine` (`safety bars` hit → ``: Safety bars belong to the leg press machine)
     - `Chair_Squat` (`rack` hit → ``: Bar hooks belong to the machine)
     - `Hack_Squat` (`safety bars` upstream hit → ``: Safety bars belong to the hack squat machine)
     - `Hyperextensions_Back_Extensions` (`bench` hit → ``: Uses a dedicated hyperextension station rather than a flat or adjustable bench)
     - `Knee_Hip_Raise_On_Parallel_Bars` (`bench` hit → `dipBars`: Performed on parallel dip bars or captain's chair rather than a flat bench)
     - `Leg_Press` (`safety bars` upstream hit → ``: Safety bars belong to the leg press machine)
     - `Low_Cable_Triceps_Extension` (`bench` hit → ``: Uses the built-in seat bench of a seated cable row station)
     - `Lying_Leg_Curls` (`bench` upstream hit → ``: Pad belongs to the leg curl machine)
     - `Lying_T-Bar_Row` (`rack` hit → ``: Bar catch belongs to the T-bar row machine)
     - `Narrow_Stance_Hack_Squats` (`safety bars` hit → ``: Safety bars belong to the hack squat machine)
     - `Narrow_Stance_Leg_Press` (`safety bars` hit → ``: Safety bars belong to the leg press machine)
   - **Smith machine built-in bar track / hooks (`10`):**
     - `Decline_Smith_Press` (`rack` hit → `bench`: Lying on a bench in the Smith machine; bar hooks belong to the Smith machine)
     - `Smith_Incline_Shoulder_Raise` (`rack` hit → `bench`: Lying on an incline bench in the Smith machine; bar hooks belong to the Smith machine)
     - `Smith_Machine_Behind_the_Back_Shrug` (`rack` hit → ``: Bar hooks belong to the Smith machine)
     - `Smith_Machine_Bench_Press` (`rack` upstream hit → `bench`: Lying on a bench in the Smith machine; bar hooks belong to the Smith machine)
     - `Smith_Machine_Close-Grip_Bench_Press` (`rack` hit → `bench`: Lying on a bench in the Smith machine; bar hooks belong to the Smith machine)
     - `Smith_Machine_Decline_Press` (`rack` hit → `bench`: Lying on a decline bench in the Smith machine; bar hooks belong to the Smith machine)
     - `Smith_Machine_Incline_Bench_Press` (`rack` upstream hit → `bench`: Lying on an incline bench in the Smith machine; bar hooks belong to the Smith machine)
     - `Smith_Machine_One-Arm_Upright_Row` (`rack` hit → ``: Bar hooks belong to the Smith machine)
     - `Smith_Machine_Pistol_Squat` (`rack` hit → ``: Bar hooks belong to the Smith machine)
     - `Smith_Machine_Squat` (`rack` upstream hit → ``: Bar hooks belong to the Smith machine)

3. **Confirmed rule result — common substitute works (step, box, floor, chair, doorframe, standing option) or non-apparatus wording (`34` exercises: `27` common substitute + `6` non-apparatus wording + `1` pre-D6b guard):**
   - **Standing, floor, box/step, chair, doorframe, or band/strap anchor works (`27`):**
     - `Arnold_Dumbbell_Press` (`bench` upstream hit → ``: Can be done standing)
     - `Back_Flyes_-_With_Bands` (`squat rack` hit → ``: Any sturdy post or door anchor works; squat rack is only an example)
     - `Barbell_Shoulder_Press` (`bench` upstream hit → `rack`: Standing overhead press; bar taken from a rack)
     - `Barbell_Step_Ups` (`bench` hit → `rack`: Bar taken from a rack; any sturdy box or step platform works)
     - `Bench_Jump` (`bench` hit → ``: Any plyo box or step works; conditioning jump)
     - `Bench_Sprint` (`bench` hit → ``: Any sturdy box or step works)
     - `Cable_Internal_Rotation` (`bench` hit → ``: Seated on the floor at a low pulley; bench is optional)
     - `Cable_Seated_Lateral_Raise` (`bench` upstream hit → ``: Curated as a standing low-pulley lateral raise)
     - `Crunches` (`bench` hit → ``: Floor exercise; feet on the ground works without a bench)
     - `Deadlift_with_Bands` (`rack` hit → ``: Pulled from the floor; bands can loop under feet or around dumbbells)
     - `Dumbbell_One-Arm_Shoulder_Press` (`bench` hit → ``: Can be done standing)
     - `Dumbbell_One-Arm_Triceps_Extension` (`bench` hit → ``: Can be done standing)
     - `Full_Range-Of-Motion_Lat_Pulldown` (`bench` hit → ``: Can be done standing at high pulleys; bench is optional)
     - `Hip_Lift_with_Band` (`rack` hit → ``: Floor glute bridge; band can anchor to heavy weights besides a rack)
     - `Inverted_Row_with_Straps` (`rack` + `hanging from` hits → ``: Suspension straps can anchor to a door or overhead support; hanging refers to the straps)
     - `Leg_Lift` (`squat rack` hit → ``: Any chair or wall works for balance)
     - `Natural_Glute_Ham_Raise` (`bench` hit → ``: Upstream uses a pulldown pad or preacher bench; a partner or any ankle anchor works (Nordic curl))
     - `One-Arm_Side_Laterals` (`bench` hit → ``: Any sturdy post or doorframe works for balance)
     - `Push-Ups_With_Feet_Elevated` (`bench` hit → ``: Feet can rest on any sturdy box or step)
     - `Speed_Band_Overhead_Triceps` (`bench` hit → ``: Can be done standing on the band without a bench)
     - `Standing_Palm-In_One-Arm_Dumbbell_Press` (`bench` hit → ``: Standing press; any sturdy post or wall works for balance)
     - `Standing_Palms-Up_Barbell_Behind_The_Back_Wrist_Curl` (`squat rack` hit → ``: Bar can be picked up from and lowered to the floor)
     - `Step-up_with_Knee_Raise` (`bench` hit → ``: Any sturdy box or step works)
     - `Suspended_Push-Up` (`rack` hit → ``: Suspension straps can anchor to a door or other overhead point)
     - `Suspended_Reverse_Crunch` (`rack` hit → ``: Suspension straps can anchor to a door or other sturdy support)
     - `Weighted_Crunches` (`bench` hit → ``: Floor exercise; feet on the ground works without a bench)
     - `Weighted_Sissy_Squat` (`squat rack` hit → ``: Holds a plate at the chest; any doorframe or sturdy post works for one-hand balance)
   - **Non-apparatus wording — verb "rack", movement analogy, or limb/ball hang (`6`):**
     - `Barbell_Rear_Delt_Row` (`bench` hit → ``: Standing bent-over row; bench press is only a movement comparison)
     - `Bent_Over_Low-Pulley_Side_Lateral` (`hanging from` hit → ``: Standing at a low pulley; hanging refers to your arm from the shoulder)
     - `Clean_and_Press` (`rack` hit → ``: Pulled from the floor; rack is the verb for catching on the shoulders)
     - `One_Arm_Floor_Press` (`bench` hit → `rack`: Performed lying on the floor; bench press is only a position comparison)
     - `Power_Clean` (`rack` hit → ``: Pulled from the floor; rack is the verb for catching on the shoulders)
     - `Weighted_Ball_Side_Bend` (`hanging from` hit → ``: Performed on a stability ball; hanging refers to legs over the ball)
   - **Pre-D6b revert-safety confirmation (`1`):**
     - `Decline_Close-Grip_Bench_To_Skull_Crusher` (`rack|bench`: Lying on a decline bench; bar taken from a rack — confirms K2+B1/B2 and keeps Commit 2–4 / D6b-reverted builds at 0 unresolved hits)

---

## Seeded 40-Exercise Spot Check (`seed = 20261206`)

Sampled 40 exercises across the sorted 900-exercise catalog with Python `random.Random(20261206).sample(catalog, 40)` and compared each exercise's upstream instructions against its final `needs`:

- **Result:** **40 / 40 agree** with their final `needs` tags.
- **Disagreements before Deliverable 4 triage (`2`):**
  1. `fx:Anti-Gravity_Press` (`barbell`, `verticalPush`): heuristic rules inferred `[]`, whereas upstream instructions state *"Lay on the bench face down. With a pronated grip, pick the barbell up from the floor."* Resolved via `needs.csv` (`Anti-Gravity_Press,bench,Lying chest-down on an incline bench`).
  2. `fx:Seated_Head_Harness_Neck_Resistance` (`other`, `isolationUpper`): heuristic rules inferred `[]` (rule B4 applies only to `FREE` equipment), whereas upstream instructions state *"sit at the end of the flat bench"*. Resolved via `needs.csv` (`Seated_Head_Harness_Neck_Resistance,bench,Seated at the end of a flat bench`).
- **Remaining 38 sampled exercises (all agreed):**
  `fx:Rocky_Pull-Ups_Pulldowns` (`['pullUpBar']`), `fx:Weighted_Bench_Dip` (`['bench']`), `fx:Bench_Jump` (`[]`), `fx:Standing_Long_Jump` (`[]`), `fx:Floor_Press` (`['rack']`), `fx:Side_Jackknife` (`[]`), `fx:cs-copenhagen-plank` (`['bench']`), `fx:Hip_Circles_prone` (`[]`), `fx:Power_Snatch_from_Blocks` (`[]`, uses pulling blocks/boxes), `fx:Tricep_Dumbbell_Kickback` (`[]`, standing bent-over kickback), `fx:cs-dumbbell-romanian-deadlift` (`[]`), `fx:Internal_Rotation_with_Band` (`[]`), `fx:Kneeling_Arm_Drill` (`[]`), `fx:Standing_Biceps_Cable_Curl` (`[]`), `fx:Dynamic_Back_Stretch` (`[]`), `fx:Machine_Triceps_Extension` (`[]`), `fx:Two-Arm_Kettlebell_Jerk` (`[]`), `fx:Hang_Clean` (`[]`), `fx:Barbell_Shrug_Behind_The_Back` (`[]`), `fx:Narrow_Stance_Hack_Squats` (`[]`), `fx:One_Arm_Against_Wall` (`[]`), `fx:Seated_Palms-Down_Barbell_Wrist_Curl` (`['bench']`), `fx:Hip_Lift_with_Band` (`[]`), `fx:Zottman_Preacher_Curl` (`['bench']`), `fx:Seated_Hamstring_and_Calf_Stretch` (`[]`), `fx:Seated_Overhead_Stretch` (`[]`), `fx:Chest_Push_multiple_response` (`[]`), `fx:Squat_with_Plate_Movers` (`['rack']`), `fx:Latissimus_Dorsi-SMR` (`[]`), `fx:Spinal_Stretch` (`[]`), `fx:Sumo_Deadlift` (`[]`), `fx:One_Half_Locust` (`[]`), `fx:Weighted_Crunches` (`[]`), `fx:Speed_Band_Overhead_Triceps` (`[]`), `fx:Smith_Incline_Shoulder_Raise` (`['bench']`), `fx:Hang_Snatch` (`[]`), `fx:Landmine_Linear_Jammer` (`[]`), `fx:Dips_-_Chest_Version` (`['dipBars']`).

---

## Substitution Preview & Fallback Diagnostics (`tools/data/reports/exercises.json`)

### 1. Substitution Preview (`22` Template Exercises × `5` Gyms)

**Zero differences** from the spec's expected preview table across all 110 cells (`=` fits; `–` is `null`; every non-`null` substitute has `reason: "chain"`). Every template exercise fits `fullGym`.

| Template Exercise | Home Gym | Dumbbells & Bench | Bodyweight | Bodyweight + Pull-Up Bar |
|---|---|---|---|---|
| `Barbell_Squat` | `=` | `Dumbbell_Squat` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Barbell_Bench_Press_-_Medium_Grip` | `=` | `Dumbbell_Bench_Press` | `Pushups` | `Pushups` |
| `Barbell_Deadlift` | `=` | `cs-dumbbell-romanian-deadlift` | `Single_Leg_Glute_Bridge` | `Single_Leg_Glute_Bridge` |
| `Barbell_Shoulder_Press` | `=` | `Dumbbell_Shoulder_Press` | `–` | `–` |
| `Bent_Over_Barbell_Row` | `=` | `Bent_Over_Two-Dumbbell_Row` | `–` | `Chin-Up` |
| `Romanian_Deadlift` | `=` | `cs-dumbbell-romanian-deadlift` | `Single_Leg_Glute_Bridge` | `Single_Leg_Glute_Bridge` |
| `Front_Barbell_Squat` | `=` | `Dumbbell_Squat` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Barbell_Incline_Bench_Press_-_Medium_Grip` | `=` | `Incline_Dumbbell_Press` | `Decline_Push-Up` | `Decline_Push-Up` |
| `Close-Grip_Front_Lat_Pulldown` | `Pullups` | `One-Arm_Dumbbell_Row` | `–` | `Pullups` |
| `Pullups` | `=` | `One-Arm_Dumbbell_Row` | `–` | `=` |
| `Seated_Cable_Rows` | `Bent_Over_Barbell_Row` | `One-Arm_Dumbbell_Row` | `–` | `Chin-Up` |
| `Dumbbell_Bench_Press` | `=` | `=` | `Pushups` | `Pushups` |
| `Dumbbell_Shoulder_Press` | `=` | `=` | `–` | `–` |
| `Leg_Press` | `Barbell_Squat` | `Dumbbell_Squat` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Lying_Leg_Curls` | `Seated_Band_Hamstring_Curl` | `Stiff-Legged_Dumbbell_Deadlift` | `Single_Leg_Glute_Bridge` | `Single_Leg_Glute_Bridge` |
| `Leg_Extensions` | `Split_Squat_with_Dumbbells` | `Split_Squat_with_Dumbbells` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Side_Lateral_Raise` | `=` | `=` | `–` | `–` |
| `Face_Pull` | `Band_Pull_Apart` | `Reverse_Flyes` | `–` | `–` |
| `Barbell_Curl` | `=` | `Dumbbell_Bicep_Curl` | `–` | `Chin-Up` |
| `EZ-Bar_Skullcrusher` | `Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head` | `Lying_Dumbbell_Tricep_Extension` | `Push-Ups_-_Close_Triceps_Position` | `Push-Ups_-_Close_Triceps_Position` |
| `Seated_Calf_Raise` | `Barbell_Seated_Calf_Raise` | `Dumbbell_Seated_One-Leg_Calf_Raise` | `–` | `–` |
| `Hanging_Leg_Raise` | `=` | `Flat_Bench_Lying_Leg_Raise` | `Reverse_Crunch` | `=` |

### 2. Fallback Reason Counts & Score Buckets (Spec Pre-Triage vs B2b Post-Triage)

| Gym | Not Fitting (Spec → Ours) | `chain` (Spec → Ours) | `samePattern` (Spec → Ours) | `sharedPrimary` (Spec → Ours) | `null` (Spec → Ours) |
|---|---|---|---|---|---|
| Full gym | 0 → **0** | 0 → **0** | 0 → **0** | 0 → **0** | 0 → **0** |
| Home gym | 387 → **387** | 8 → **8** | 357 → **357** | 19 → **19** | 3 → **3** |
| Dumbbells & bench | 591 → **592** | 19 → **19** | 518 → **519** | 18 → **18** | 36 → **36** |
| Bodyweight | 726 → **729** | 12 → **12** | 332 → **334** | 89 → **90** | 293 → **293** |
| Bodyweight + pull-up bar | 718 → **720** | 15 → **15** | 360 → **361** | 104 → **105** | 239 → **239** |

| Automatic Picks per Score Bucket | `30` | `40` | `50` | `60` | `70` | `80` | `90` | `100` |
|---|---|---|---|---|---|---|---|---|
| Home gym (Spec → Ours) | 3 → **3** | 5 → **5** | 3 → **3** | 19 → **19** | 51 → **51** | 70 → **70** | 167 → **167** | 58 → **58** |
| Dumbbells & bench (Spec → Ours) | 16 → **16** | 22 → **22** | 14 → **14** | 18 → **18** | 57 → **57** | 123 → **123** | 235 → **235** | 51 → **52** |
| Bodyweight (Spec → Ours) | 4 → **4** | 5 → **6** | 18 → **17** | 28 → **28** | 70 → **70** | 124 → **124** | 126 → **127** | 46 → **48** |
| Bodyweight + pull-up bar (Spec → Ours) | 5 → **5** | 6 → **7** | 19 → **18** | 39 → **39** | 79 → **79** | 130 → **130** | 140 → **141** | 46 → **47** |

- **Exact reason for every difference from the spec's pre-triage fallback numbers:**
  1. `Full gym` and `Home gym` (`barbell`, `dumbbell`, `band`, `rack`, `bench`, `pullUpBar`) match **every single number** identically.
  2. `Dumbbells & bench` (`+1` `notFitting`, `+1` `samePattern`, `+1` in bucket `100`): `fx:Wind_Sprints` (`bodyweight`) gained `needs: ['pullUpBar']` in triage, so it no longer fits `dumbbellsBench` and maps to a `100`-score `samePattern` core exercise. (`fx:Dumbbell_Flyes` gained `bench`, which `dumbbellsBench` has, so its fit there is unchanged.)
  3. `Bodyweight` (`+3` `notFitting`: `+2` `samePattern`, `+1` `sharedPrimary`) and `Bodyweight + pull-up bar` (`+2` `notFitting`: `+1` `samePattern`, `+1` `sharedPrimary`): triage added `bench` to `fx:Flutter_Kicks` and `fx:Seated_Leg_Tucks` (both `bodyweight`, so neither fits either bodyweight gym) and `pullUpBar` to `fx:Wind_Sprints` (stops fitting `bodyweight`, still fits `bodyweightPullUpBar`). Also, because `fx:Flutter_Kicks` no longer fits the bodyweight gyms, `fx:cs-bulgarian-split-squat`'s top automatic substitute in bodyweight gyms shifts by 1 bucket (`50` → `40` via `fx:Step-up_with_Knee_Raise` / `fx:Glute_Kickback`).
  4. Lowest automatic pick: `fx:Power_Stairs` → `fx:Dumbbell_Squat` at `dumbbellsBench` has raw score `30.625`, which `rankSubstitutes`'s `Math.round(rawScore * 100) / 100` rounds half-up to **`30.63`** (Python's round-half-to-even `round(30.625, 2)` prints `30.62` in the spec prose).

---

## The 71 Exercise IDs Added to `tools/data/fixtures/select.json`

`fx:Alternating_Floor_Press`, `fx:Ball_Leg_Curl`, `fx:Band_Assisted_Pull-Up`, `fx:Band_Good_Morning`, `fx:Band_Pull_Apart`, `fx:Band_Skull_Crusher`, `fx:Barbell_Rear_Delt_Row`, `fx:Barbell_Seated_Calf_Raise`, `fx:Bench_Dips`, `fx:Bench_Press_-_With_Bands`, `fx:Bodyweight_Squat`, `fx:Bodyweight_Walking_Lunge`, `fx:Cable_Chest_Press`, `fx:Cable_Reverse_Crunch`, `fx:Cable_Shoulder_Press`, `fx:Calf_Raises_-_With_Bands`, `fx:Dead_Bug`, `fx:Decline_Push-Up`, `fx:Dumbbell_Seated_One-Leg_Calf_Raise`, `fx:Dumbbell_Squat`, `fx:Flat_Bench_Lying_Leg_Raise`, `fx:Front_Squats_With_Two_Kettlebells`, `fx:Incline_Cable_Chest_Press`, `fx:Inverted_Row`, `fx:Kettlebell_One-Legged_Deadlift`, `fx:Kettlebell_Overhead_Triceps_Extension`, `fx:Knee_Hip_Raise_On_Parallel_Bars`, `fx:Lateral_Raise_-_With_Bands`, `fx:Leverage_High_Row`, `fx:Leverage_Incline_Chest_Press`, `fx:Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head`, `fx:Lying_Dumbbell_Tricep_Extension`, `fx:Machine_Bench_Press`, `fx:Machine_Bicep_Curl`, `fx:Machine_Shoulder_Military_Press`, `fx:Machine_Triceps_Extension`, `fx:One-Arm_Kettlebell_Row`, `fx:Pull_Through`, `fx:Push-Ups_-_Close_Triceps_Position`, `fx:Reverse_Crunch`, `fx:Reverse_Flyes`, `fx:Reverse_Machine_Flyes`, `fx:Seated_Band_Hamstring_Curl`, `fx:Shoulder_Press_-_With_Bands`, `fx:Single_Leg_Glute_Bridge`, `fx:Smith_Machine_Bent_Over_Row`, `fx:Smith_Machine_Calf_Raise`, `fx:Smith_Machine_Incline_Bench_Press`, `fx:Smith_Machine_Overhead_Shoulder_Press`, `fx:Smith_Machine_Squat`, `fx:Smith_Machine_Stiff-Legged_Deadlift`, `fx:Split_Squat_with_Dumbbells`, `fx:Squats_-_With_Bands`, `fx:Standing_Barbell_Calf_Raise`, `fx:Standing_Biceps_Cable_Curl`, `fx:Standing_Dumbbell_Calf_Raise`, `fx:Standing_Dumbbell_Triceps_Extension`, `fx:Standing_Overhead_Barbell_Triceps_Extension`, `fx:Stiff-Legged_Dumbbell_Deadlift`, `fx:Suspended_Row`, `fx:Triceps_Pushdown_-_Rope_Attachment`, `fx:Two-Arm_Kettlebell_Military_Press`, `fx:Two-Arm_Kettlebell_Row`, `fx:Wide-Grip_Lat_Pulldown`, `fx:cs-assisted-pull-up-machine`, `fx:cs-bulgarian-split-squat`, `fx:cs-chest-supported-machine-row`, `fx:cs-dumbbell-romanian-deadlift`, `fx:cs-machine-lateral-raise`, `fx:cs-overhead-cable-triceps-extension`, `fx:cs-pendlay-row`.

---

## Decisions Made, Spec Deviations & Open Issues

- **Prettier-formatted output in `writeReportFile` and `buildFixtures` (`canonicalPrettierJson`):** `JSON.stringify(..., null, 2)` wrote short numeric/string arrays one element per line, whereas committed `tools/data/fixtures/*.json` and `tools/data/reports/*.json` are checked by `npm run format:check` (`prettier --check .`, `printWidth: 100`, LF). Running a manual Prettier pass *after* `data:fixtures` would invalidate `reports/fixtures.json`'s `totalFixturesBytes` assertion in `pipeline.test.ts:1681`. Adding `canonicalPrettierJson` in `tools/data/src/lib/deterministic.ts` and calling it in `writeReportFile` and `buildFixtures` before measuring bytes keeps `data:build` and `data:fixtures` 100% reproducible, leaves non-exercise fixtures (`foods.json`, `words.json`, `blocklist.json`, `upc/*.json`) with zero diff, and passes `npm run format:check` directly.
- **Auditing and guarding both curated and raw upstream instruction hits:** B2's `exercises.csv` rewrote instructions on 24 exercises, dropping `"flat bench"` from `Dumbbell_Flyes` ("Flat Dumbbell Chest Fly") and machine/rack phrases from 9 other curated lifts. `applyNeedsAndAudit` and `assertNoUnresolvedInstructionHits` audit **both** `CatalogExercise.instructions` (curated, reported under `needsAudit.unresolvedInstructionHits`: `84` pre-triage hits on `81` exercises → `0` post-triage) and raw `free-exercise-db` instructions (reported under `needsAudit.unresolvedUpstreamInstructionHits`: `94` pre-triage hits on `91` exercises → `0` post-triage), so a future curated rewrite cannot hide an upstream apparatus mention.
- **Spec deviations / items not done:** None. Every deliverable (1–9) and every acceptance check was completed as specified without touching any ADR or `packages/core/src/training/**` implementation file.
- **Open issues:** None blocking B2b; out-of-scope catalog items are listed under Follow-Ups below.

---

## Follow-Ups & Coordinator Notes

### 1. Out-of-Scope Data Follow-Ups
- **Deliverable 5 (`equipment: 'other'` exercises that are really bodyweight / dip-belt on a bar, parallel bars, or bench):**
  - On a pull-up bar (`needs: ['pullUpBar']`): `fx:Bodyweight_Mid_Row`, `fx:Gironda_Sternum_Chins`, `fx:Kipping_Muscle_Up`, `fx:Mixed_Grip_Chin`, `fx:Muscle_Up`, `fx:One_Arm_Chin-Up`, `fx:One_Handed_Hang` (`mobility`), `fx:Rocky_Pull-Ups_Pulldowns`, `fx:Side_To_Side_Chins`, `fx:Weighted_Pull_Ups`.
  - On parallel dip bars (`needs: ['dipBars']`): `fx:Parallel_Bar_Dip`.
  - On rings or benches (`equipment: 'other'`): `fx:Ring_Dips` (gymnastic rings), `fx:Weighted_Bench_Dip` (`needs: ['bench']`).
  - Today these only fit a gym that ticks `"Other equipment"`.
- **Deliverable 6 (`isWeightedDipOrPullup` plural gap in `exercises.ts`):**
  - `isWeightedDipOrPullup` matches singular `/\b(pull-up|pullup|chin-up|dip)\b/i` only (left untouched per spec). On upstream `bodyweight` exercises, it misses:
    - `fx:Pullups` and `fx:Dips_-_Triceps_Version` (both already overridden to `loadType: 'bodyweight'`, `trackingMode: 'weightReps'` in `curation/exercises.csv`);
    - `fx:Gorilla_Chin_Crunch` ("Gorilla Chin/Crunch", which stays `loadType: 'none'`, `trackingMode: 'reps'`, `bodyweightFraction: 0`).
- **Bodyweight catalog gaps (`10` `–` cells in the preview table):**
  - `Barbell_Shoulder_Press` & `Dumbbell_Shoulder_Press` (`bodyweight` and `bodyweightPullUpBar`): no beginner/intermediate bodyweight vertical push (`fx:Handstand_Push-Ups` is `expert`, filtered out by `substituteFor`'s level guard; adding a `pike-push-up` Castiron addition at `beginner`/`intermediate` would fill all 4 cells).
  - `Side_Lateral_Raise` (`bodyweight` and `bodyweightPullUpBar`): no bodyweight lateral-deltoid isolation exercise.
  - `Face_Pull` (`bodyweight` and `bodyweightPullUpBar`): no bodyweight rear-delt / external-rotation exercise without equipment (e.g. prone Y-T-W raises).
  - `Seated_Calf_Raise` (`bodyweight` and `bodyweightPullUpBar`): no bodyweight standing single-leg calf raise in `free-exercise-db` (`cs-bodyweight-calf-raise` would fill both cells).
  - `Bent_Over_Barbell_Row`, `Close-Grip_Front_Lat_Pulldown`, `Pullups`, `Seated_Cable_Rows`, `Barbell_Curl` (`bodyweight` without pull-up bar): no equipment-free pulling movement when `pullUpBar` is absent (`Bodyweight + pull-up bar` fills all 5 via `Pullups` / `Chin-Up`).
- **Additional overrides/cleanup left out to stay strictly in scope:**
  - `fx:Snatch_Balance` (`barbell`, `hinge`, `needs: []`): instructions say *"the bar racked across the back of the shoulders"* (`"racked"` is stripped by `NOT_A_RACK`), so heavy snatch balances would benefit from `needs: ['rack']`.
  - `fx:Chair_Squat`: upstream `free-exercise-db` tags this Smith-machine squat as `"machine"` rather than `"smith"`.
  - `fx:Decline_EZ_Bar_Triceps_Extension` & `fx:Close-Grip_EZ_Bar_Curl`: upstream tags them `"barbell"` rather than `"e-z curl bar"`.
  - In `fallback`, `mobility` exercises that don't fit a gym (e.g. `fx:IT_Band_and_Glute_Stretch`) can receive another `mobility` substitute because `rankSubstitutes` allows `samePattern` when `sharesPrimary` is true even on `mobility`, while blocking `mobility` in `sharedPrimary`. Worth noting if `substituteFor` is ever called on `mobility` slots.

### 2. `docs/ARCHITECTURE.md` Updates for Coordinator
- **§2.1 Import rules:** Add `@castiron/core/training` to `tools/data`'s allowed imports (`SUBSTITUTION_CHAINS`, `TEMPLATE_EXERCISE_IDS`, `missingChainIds`, `unreachableChainMembers`, `fitsGym`, `gymFromPreset`, `rankSubstitutes`, `substituteFor`). ESLint passes with zero changes (`eslint.config.js` already permits workspace imports in `tools/`).
- **§11.1 Data pipeline & fixtures:** Note that `tools/data/fixtures/select.json` (`exerciseIds` max raised from `90` to `160`; currently `139`) holds every template and substitution-chain exercise ID, that `data:exercises` and `data:fixtures` fail on any missing template/chain ID, unreachable chain member, or unresolved instruction audit hit, and that `writeReportFile` and `buildFixtures` format JSON via Prettier (`canonicalPrettierJson`) so regenerated fixtures and reports pass `npm run format:check` without a separate formatting pass.
- **§11.4 `CatalogExercise`:** Add `needs: Apparatus[]` (default `[]` when absent on older bundles, deduplicated in canonical `APPARATUS` order; inferred by `NEEDS_RULES` + `tools/data/curation/needs.csv`; bundle `format` remains `1`).

---

## Commands, Reproducibility & CI Output

- **`npm run data:build` + `npm run data:fixtures` (from copied `tools/data/.cache/`, zero network requests):**
  - Built `/data/exercises.6f6fe7558daa.json` (`900` items, SHA-256 `6f6fe7558daa3c470d445e3520f79ffc221d7ecf9c0a9628f471853ba63558b9`, `105,046` B Brotli), `/data/foods-generic.9ae73419584f.json` (`13,390` items), `1,000` UPC shards (release `2026-10-29`), `/data/words.0d2a94f482ab.json` (`7,776` items), and `/data/blocklist.bfb79ac4b853.json` (`15,914` items).
  - `data:fixtures` wrote `899,485` B total (`foods: 200`, `exercises: 139`, `blocklist: 1000`, `words: 7776`, `upcShards: { 956: 234, 959: 209, 967: 227 }`), with zero diff against committed `tools/data/fixtures` and `tools/data/reports` on rerun.
- **`git merge-tree --write-tree HEAD Kav1n/feat-fitness-nutrition-app`:** exited `0` (clean merge, 0 conflicts).
- **Full `npm run ci` (`$env:E2E_PORT = '4985'; npm run ci`) — exit code `0`:**

```text
 Test Files  70 passed (70)
      Tests  1727 passed (1727)

=============================== Coverage summary ===============================
Statements   : 95.16% ( 5292/5561 )
Branches     : 87.76% ( 3954/4505 )
Functions    : 93.48% ( 1047/1120 )
Lines        : 96.38% ( 4697/4873 )
================================================================================

Initial route JS bundle check (budget: 200.00 KB gzip):
  assets/index-BcraHDZc.js                   raw 390.54 KB | gzip 123.61 KB
  assets/rolldown-runtime-Dl_DZoUm.js        raw   0.58 KB | gzip   0.35 KB
  TOTAL                                      raw 391.12 KB | gzip 123.96 KB
PASS: Within 200 KB gzip budget (76.04 KB headroom).

Running 75 tests using 6 workers
  ...
  75 passed (1.8m)

> castiron@0.1.0 audit
> npm audit --audit-level=high
4 moderate severity vulnerabilities (0 high, 0 critical — exit code 0)
```

---

## Review Fixes (`docs/notes/B2b-review.md`, `2d9f98a`)

| Review Issue | Severity | Resolution & Commit(s) |
|---|---|---|
| **1. Merge semantic conflict (`apps/web/src/db/test/helpers.ts:129`)** | Major | Merged `Kav1n/feat-fitness-nutrition-app` (`b39b028`, containing B4a + B4a follow-up + U1f) in `b687b2e`, ran `npm ci`, added `needs: []` to `catalogExercise()` in `4a8e328`, and verified `npm run typecheck` passes across all workspaces. |
| **2. `Natural_Glute_Ham_Raise` reason in `curation/needs.csv:68`** | Minor | Kept `needs` empty and updated the reason in `5ccca77` to `"Upstream uses a pulldown pad or preacher bench; a partner or any ankle anchor works (Nordic curl)"` so it reflects the upstream setup and why no bench apparatus is required. |
| **3. `Snatch_Balance` (`barbell`) missing `rack`** | Minor | **Deferred to `B2c`** per coordinator instruction (`docs/task-specs/B2c.md` §3 already owns the `Snatch_Balance` row alongside the other small catalog fixes). Final apparatus counts stay `rack: 81, bench: 165, pullUpBar: 19, dipBars: 4, none: 655`, and the `22×5` substitution preview and all 5 fallback tables are unchanged. |
| **4. Audit guard over upstream text (`needs.ts` / `exercises.ts`)** | Minor | Updated `applyNeedsAndAudit` and `assertNoUnresolvedInstructionHits` in `fccbf76` to audit **both** curated `CatalogExercise.instructions` and raw upstream `free-exercise-db` instructions. Kept `needsAudit.unresolvedInstructionHits` on curated text (`84` pre-triage hits on `81` exercises: `rack: 32, bench: 48, pullUpBar: 4, dipBars: 0` → `0` post-triage), added `needsAudit.unresolvedUpstreamInstructionHits` on upstream text (`94` pre-triage hits on `91` exercises: `rack: 37, bench: 53, pullUpBar: 4, dipBars: 0` → `0` post-triage) in `tools/data/reports/exercises.json`, documented the choice in `needs.ts` and above, and added a `[PG-8]` test in `needs.test.ts` where an upstream-only hit hidden by a curated rewrite fails the build without a `needs.csv` row. |
| **5. `parseNeedsCsv` accepted `fx:`-prefixed ids (`needs.ts:438`)** | Nit | Updated `parseNeedsCsv` in `5ccca77` to reject any `fx:`-prefixed id with a row-numbered error, with `[PG-8]` tests in `needs.test.ts`. |
| **6. Three rule attributions in field-diff prose (`B2b.md`)** | Nit | Fixed in this commit: `fx:Band_Assisted_Pull-Up` credits `P1` (not `P2`); `fx:Barbell_Step_Ups` credits `K1` with `needs.csv` confirmation (replacing `"K1 → K3"`); `fx:Seated_Good_Mornings` credits `K4` (not `K5`). |

- **Post-fix final counts (`tools/data/reports/exercises.json`):**
  - `breakdown.byNeeds`: `rack: 81`, `bench: 165`, `pullUpBar: 19`, `dipBars: 4`, `none: 655` (unchanged; `/data/exercises.6f6fe7558daa.json` SHA-256 `6f6fe7558daa3c470d445e3520f79ffc221d7ecf9c0a9628f471853ba63558b9` and `tools/data/fixtures/exercises.json` unchanged).
  - `needsAudit`: `changed: 45`, `confirmed: 70` (`115` rows), `unresolvedInstructionHits: { bench: 0, dipBars: 0, pullUpBar: 0, rack: 0 }` (pre-triage `84` on `81`), `unresolvedUpstreamInstructionHits: { bench: 0, dipBars: 0, pullUpBar: 0, rack: 0 }` (pre-triage `94` on `91`).
  - `substitutionPreview` & `fallback`: **0 changes** across all 110 preview cells and all 5 fallback gym tables.
