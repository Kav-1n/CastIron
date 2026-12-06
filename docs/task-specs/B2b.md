# B2b — Data pipeline: apparatus tags and substitution checks

Common rules: `docs/task-specs/_build-common.md` (read it first).
- Model: gemini-4-carbon-high (reviewer: claude-opus-5-5-high).
- Worktree: your own child worktree of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules` or the gitignored
  dataset cache. Copy the whole `tools/data/.cache/` folder (about 485 MB) from a worktree whose copy has the files,
  such as B2's `C:\Users\kav1n\orca\workspaces\fitnessAppAttempt\b2-data-pipeline` (on 2026-12-06 the integration
  worktree's copy was empty): regenerating the fixtures reads every built bundle, so `npm run data:build` needs
  every dataset, not only free-exercise-db. The build checks each file against its SHA-256 in
  `tools/data/sources.json`; a missing file downloads from a public URL with no login.
- Depends on: **B1d and B2, both merged** into the integration branch. Don't start before both are.
- Area: `tools/data` and the catalog schema. PRD stories: **PG-8**, ON-3, TR-8.

## Goal
B1d gave core gym profiles and exercise substitution, tested on a synthetic catalog. B2b makes them work on the real
900-exercise catalog:
- **`needs` tags.** Every catalog exercise lists the fixed kit it needs beyond its equipment (`rack`, `bench`,
  `pullUpBar`, `dipBars`), from documented rules plus a reviewed override file. `fitsGym` reads them: a dumbbell
  bench press needs a bench, a barbell back squat needs a rack.
- **Data fixes that substitution depends on.** A few equipment values and a plural gap in the movement-pattern rules
  put exercises in the wrong place today. The assisted pull-up machine is tagged bodyweight, so it would "fit" every
  gym; dumbbell step-ups are tagged as squats (Deliverables 5–6).
- **Build guards.** The build fails if an exercise id named in a substitution chain or a program template is missing
  from the catalog, or if a chain member can never be picked.
- **Fixtures.** The CI fixture catalog holds every chain and template exercise, so fixture builds can instantiate
  every template at every gym preset.
- **Reports** that show the result: counts per apparatus, what each template exercise becomes at each preset, and the
  weakest automatic picks, so the heuristics can be tuned on evidence.

## Read
- `docs/task-specs/B1d.md`, then the merged `packages/core/src/training/gym-fit.ts` and `substitution.ts`
  (`APPARATUS`, `SubstitutionCandidate`, `fitsGym`, `GYM_PRESETS`, `gymFromPreset`, `rankSubstitutes`,
  `SUBSTITUTE_MIN_SCORE`, `TEMPLATE_EXERCISE_IDS`, `SUBSTITUTION_CHAINS`, `substituteFor`, `missingChainIds`,
  `unreachableChainMembers`).
- `docs/PRD.md` §6.7 PG-8.
- `docs/ARCHITECTURE.md` §11.1 (build and fixtures), §11.4 (`CatalogExercise`), §2.1 (which core subpaths
  `tools/data` may import; see Rules), §4.8 (exercise enums).
- `docs/task-specs/B2.md` and `docs/notes/B2.md`: the exercise build, curation files, reports and fixtures.
- `docs/research/science.md` §10–§11: increments and rest classes (Deliverable 6 changes some).
- Code: `tools/data/src/exercises.ts` (`mapEquipment`, `inferDefaults`, `transformExercisesCatalog` and the curation
  CSV loaders), `tools/data/src/fixtures.ts` (`FixtureSelection`, `MAX_FIXTURES_TOTAL_BYTES`),
  `tools/data/fixtures/select.json`, `tools/data/src/pipeline.test.ts`, `tools/data/curation/exercises.csv` and
  `additions.csv`, `packages/core/src/schema/catalog.ts`.

Function names, not line numbers: B2 was still in review when this spec was written (2026-12-06, B2 at `bcc187f`
plus fix round 3). Every count below comes from a read-only rebuild of that catalog (880 upstream exercises + 20
additions = 900). If the merged B2 gives other numbers, explain each difference in your note; don't force a number.

## Deliverables

### 1. `needs` in the catalog schema
- `catalogExerciseShape` gains `needs: z.array(Apparatus).default([])` (`Apparatus` is B1d's enum in `common.ts`).
  The default keeps older bundles and fixtures valid: a missing `needs` means `[]`.
- `checkCatalogExercise` adds one rule: `needs` has no duplicates and is in `APPARATUS` order (the build writes
  canonical order, so the bundle hash is stable).
- The exercises file `format` stays `1`: the field is additive, and older readers ignore it (`z.looseObject`).
- `catalog.test.ts`: a record without `needs` parses to `[]`; a duplicate, an out-of-order list and an unknown
  apparatus (`sled`) fail.
- A new `packages/core/src/training/substitution-catalog.test.ts`: a `CatalogExercise` is assignable to B1d's
  `SubstitutionCandidate` (a typed assignment or `expectTypeOf`), and `fitsGym`, `rankSubstitutes` and
  `substituteFor` accept parsed catalog exercises (a small inline sample). It lives in `training/` because
  `core/training` may import `core/schema`, not the other way round (ARCH §2.1).

### 2. Apparatus rules (`tools/data/src/needs.ts`)
A pure, deterministic `inferNeeds(exercise)` and an exported `NEEDS_RULES` table: one entry per rule with its id,
apparatus, test and a one-line reason. Doc comment: the rules are heuristics over upstream names (free-exercise-db
has no bench or rack equipment value, so a bench press is just `barbell`); `needs.csv` corrects them.
- It runs on the final exercise: after `exercises.csv` and `additions.csv`, and after the Deliverable 5–6 fixes.
- **Text** the rules match: the lowercase display name, `" | "`, then the lowercase upstream id without `fx:`, with
  `_` replaced by a space. The id keeps words the curated display name may drop: `fx:Barbell_Squat` ("Barbell Back
  Squat") → `"barbell back squat | barbell squat"`. Additions (`fx:cs-…`) add nothing after the separator.
- **Result:** the union of the apparatus of every matching rule, in `APPARATUS` order. A `needs.csv` row replaces
  the result for its exercise (Deliverable 3).
- Machines carry their own seat and rack, so machine exercises get no apparatus from the rules. A Smith machine
  has its own bar track (no rack), but presses in it need a separate bench (rules B2, B3).

The rules. `FREE` = `barbell`, `ezBar`, `dumbbell`, `kettlebell`; "pattern" is `movementPattern`; regexes are
JavaScript, tested against the lowercase text:
- **B1 bench:** `\bbench\b`; equipment not `machine`; pattern not `conditioning` or `mobility`.
- **B2 bench:** `\b(incline|decline)\b`; equipment in `FREE`, `cable`, `smith` or `band`; and not
  `\b(push[- ]?ups?|pushups?)\b` (push-ups use any raised surface).
- **B3 bench:** pattern `horizontalPush`; equipment in `FREE` or `smith`; and not
  `\b(floor|standing|push[- ]?ups?|pushups?|squeeze|svend)\b`.
- **B4 bench:** `\b(seated|lying|prone|supine)\b`; equipment in `FREE`; and not `\b(floor|ball|on the ground)\b`.
- **B5 bench:** `\b(hip thrusts?|bulgarian|rear[- ]foot[- ]elevated|preacher|spider curls?|pullovers?)\b`;
  equipment not `machine`.
- **B6 bench:** `\bdecline\b`; pattern `core` (decline sit-ups and crunches).
- **K1 rack:** equipment `barbell`; pattern `squat` or `lunge`; and not
  `\b(hack|jefferson|sissy|thruster|from the floor)\b`.
- **K2 rack:** equipment `barbell`; pattern `horizontalPush` or `\b(bench press|floor press|board press)\b`; and not
  `\bpullovers?\b`.
- **K3 rack:** equipment `barbell`; pattern `verticalPush`; and
  `\b(military|overhead press|shoulder press|press behind|behind the neck|behind neck|push press|bradford|jerk)\b`.
- **K4 rack:** equipment `barbell`; and
  `\b(good morning|rack pulls?|pin presse?s?|off pins|standing barbell calf|standing calf|rocking standing calf)\b`.
- **K5 rack:** equipment `bodyweight`; `\binverted rows?\b` (a bar set low in a rack).
- **P1 pullUpBar:** equipment `bodyweight`, `other` or `band`; pattern `verticalPull`, `horizontalPull`,
  `isolationUpper` or `core`; `\b(pull[- ]?ups?|pullups?|chin[- ]?ups?|chins?|muscle[- ]?ups?)\b`; and not
  `\b(machine|chin to chest)\b`.
- **P2 pullUpBar:** equipment `bodyweight` or `other`; `\bhanging\b`.
- **D1 dipBars:** equipment `bodyweight` or `other`; `\bdips?\b`; and not `\b(bench|machine|ring|rings|jerk|squat)\b`.
- **D2 dipBars:** `\bparallel bars?\b`.

Expected on the B2 catalog with Deliverables 3, 5 and 6 applied:

| Apparatus | Exercises |
|---|---|
| `rack` | 76 |
| `bench` | 136 |
| `pullUpBar` | 18 |
| `dipBars` | 4 |
| none | 686 of 900 |

Rule hits: B1 45, B2 38, B3 34, B4 37, B5 15, B6 3, K1 35, K2 19, K3 11, K4 9, K5 1, P1 15, P2 2, D1 3, D2 2.
On B2's catalog as it is (no fixes, no `needs.csv`) the same rules give rack 73, bench 124, pullUpBar 17,
dipBars 4: the pattern fixes move presses into `horizontalPush`, where B3 and K2 see them.

### 3. Overrides (`tools/data/curation/needs.csv`)
- Header `id,needs,reason`. `id` uses the same form as `exercises.csv` (without `fx:`; additions as `cs-<slug>`).
  `needs` is a `|`-separated list of `APPARATUS` values, empty for "needs nothing". `reason` is required: the setup,
  in a few words, with no commas.
- A row **replaces** the rule result for its exercise and marks it as reviewed for the instruction audit
  (Deliverable 4).
- The build fails on an unknown id, an unknown or repeated apparatus, a duplicate id or an empty reason. Write lists
  in `APPARATUS` order; the loader canonicalizes them anyway.
- Seed rows, checked against the upstream instructions on 2026-12-06. Keep them unless the merged data contradicts
  one; then say which and why:

```csv
id,needs,reason
Seated_Good_Mornings,rack|bench,Bar taken from a rack; seated on a box or bench inside it
Floor_Press,rack,Bar set low in a rack; you lie on the floor
Floor_Press_with_Chains,rack,Bar set low in a rack; you lie on the floor
Board_Press,rack|bench,Bench press from the rack with a board on the chest
JM_Press,rack|bench,Lying on a bench; bar taken from the rack
Pin_Presses,rack|bench,Bench press from the rack's safety pins
Close-Grip_Dumbbell_Press,bench,Lying on a flat bench
Close-Grip_EZ-Bar_Press,bench,Lying on a flat bench
Cable_Lying_Triceps_Extension,bench,Lying on a flat bench at a low pulley
Cable_Seated_Crunch,bench,Seated on a bench facing away from a high pulley
Seated_Cable_Shoulder_Press,bench,Seated on a bench between two pulleys
EZ-Bar_Skullcrusher,bench,Lying on a flat bench
Band_Skull_Crusher,bench,Lying on a flat bench
Smith_Machine_Overhead_Shoulder_Press,bench,Seated on a bench placed in the Smith machine
cs-copenhagen-plank,bench,Top leg rests on a bench
Body_Tricep_Press,rack,Leaning on a bar set in a rack at chest height
Bodyweight_Mid_Row,pullUpBar,Rows from a hang on a pull-up bar
Decline_Push-Up,,Feet on any box or step
Incline_Push-Up,,Hands on any sturdy raised surface
Concentration_Curls,,Any seat works
One-Arm_Dumbbell_Row,,Brace on any sturdy support or your knee
Dumbbell_Shoulder_Press,,Can be done standing
Spider_Crawl,,A floor exercise
```

  With the Deliverable 6 fixes, 10 of these rows change the rule result and 13 confirm it (`Board_Press`,
  `Close-Grip_Dumbbell_Press`, `Close-Grip_EZ-Bar_Press`, `Concentration_Curls`, `Decline_Push-Up`,
  `Dumbbell_Shoulder_Press`, `Floor_Press`, `Floor_Press_with_Chains`, `Incline_Push-Up`, `JM_Press`,
  `One-Arm_Dumbbell_Row`, `Pin_Presses`, `Spider_Crawl`). Keep the confirming rows: they are reviewed decisions, and
  they protect template and chain exercises from later rule changes.

### 4. Instruction audit
Names miss setups that only the instructions mention ("Set up a box in a power rack"). For every exercise except
`mobility`, the build lowercases and joins the instructions and looks for these keywords:

| Apparatus | Keyword regex |
|---|---|
| `rack` | `\b(squat rack\|power rack\|rack\|squat stands?\|uprights\|j-hooks\|safet(y\|ies) (pins\|bars))\b` |
| `bench` | `\bbench\b` |
| `pullUpBar` | `\b(pull-?up bar\|chin-?up bar\|chinning bar\|overhead bar\|hang from\|hanging from)\b` |
| `dipBars` | `\b(dip bars?\|dipping bars?\|parallel bars?\|dip station\|dip handles?)\b` |

(`\|` is the table's escape for `|`.) Before the rack test, delete these phrases, where "rack" is not the apparatus:
`rack position`, `racked position`, `front rack`, `racking`, `racked`, `machine rack`, `rack of the machine`,
`calf rack`, `dumbbell rack`, `weight rack`, `from the rack of dumbbells` (whole words).

A hit is **unresolved** when its apparatus is not in the exercise's `needs` and the exercise has no `needs.csv` row.
Expected on the B2 catalog, with the seed rows and Deliverables 5–6: **84 unresolved hits on 81 exercises** (rack 32,
bench 48, pullUpBar 4, dipBars 0). Triage every one with a `needs.csv` row:
- add the apparatus when the setup depends on it: a bar taken from a rack, lying or sitting on a bench, hanging from
  a bar;
- confirm the result without it when a common substitute works (a step, a chair, the floor, a door frame), or when
  the kit belongs to a machine or Smith machine ("uprights", "safety bars", a machine's own seat or rack). A separate
  bench placed in a Smith machine or a cable station is a bench;
- the reason says which case it is.

After triage the build reports **0 unresolved hits** and fails on any unresolved hit, so a later upstream update
can't skip the review. The build report lists the hits per apparatus and which rows changed the rule result versus
confirmed it.

### 5. Equipment fixes
`fitsGym` trusts `equipment`, so these values decide what fits where:

| Exercise | Now | Fix | Why |
|---|---|---|---|
| `fx:cs-assisted-pull-up-machine` | `bodyweight` | `machine` | Bodyweight is always available, so today it fits every gym, and it heads the lat pulldown chain |
| `fx:cs-assisted-dip-machine` | `bodyweight` | `machine` | The same |
| `fx:Band_Assisted_Pull-Up` | `other` | `band` | The band is the equipment; rule P1 adds the pull-up bar |
| `fx:Seated_Band_Hamstring_Curl` | `other` | `band` | The band is the equipment (leg curl chain) |
| `fx:Knee_Hip_Raise_On_Parallel_Bars` | `other` | `bodyweight` | Bodyweight on dip bars; rule D2 adds `dipBars` (hanging leg raise chain) |

- The two additions change in `additions.csv`. Keep their `loadType` `bodyweight` and `trackingMode` `weightReps`
  (the user logs them as today). Check that no catalog refinement rejects `machine` with that load type.
- The three upstream exercises get partial `exercises.csv` rows (the id and `equipment`; empty cells keep the inferred
  values). Their `loadType` `none` and `trackingMode` `reps` stay, like `fx:Hanging_Leg_Raise` and
  `fx:Squats_-_With_Bands`.
- Out of scope, for your note as a follow-up: about ten more `other` exercises are really bodyweight on a bar or dip
  bars (`fx:Muscle_Up`, `fx:One_Arm_Chin-Up`, `fx:Parallel_Bar_Dip`, `fx:Gironda_Sternum_Chins`…). They fit only a
  gym that ticks "Other equipment". List them.

### 6. Movement-pattern fixes
`rankSubstitutes` groups exercises by `movementPattern`. B2's `inferDefaults` name regexes match singular words only
(`step-up`, `row`, `dip`, `swing`…), so plural upstream names fall through to the muscle fallbacks:
`fx:Dumbbell_Step_Ups` is a squat, `fx:Bench_Dips` a horizontal pull, `fx:Pull_Through` a squat. Presses whose
primary muscle is the triceps fall through to the final fallback, which makes every remaining compound upper-body
move a `horizontalPull`. Three parts. **The coordinator may strike any of them, so commit each part separately.**

**(a) Plural-tolerant name regexes** in `inferDefaults`, same order and same rule structure:

```text
lunge           \b(lunges?|split squats?|step-ups?|step ups?)\b
squat           \b(squats?|leg press(es)?|thrusters?)\b
hinge           \b(deadlifts?|good mornings?|hip thrusts?|(glute|hip) bridges?|hyperextensions?|pull-throughs?
                |pull throughs?|swings?|cleans?|snatch(es)?)\b          (one regex; wrapped here)
verticalPull    \b(pulldowns?|pull-ups?|pullups?|chin-ups?|chins?)\b
horizontalPull  \brows?\b
verticalPush    \b(shoulder press(es)?|military press(es)?|overhead press(es)?|push press(es)?|arnold|jerks?
                |handstand)\b                                            (one regex; wrapped here)
horizontalPush  \b(bench press(es)?|push-ups?|pushups?|dips?|chest press(es)?)\b
```

**(b) Final fallback:** a compound move with force `push` becomes `horizontalPush`; everything else is unchanged
(compound → `horizontalPull`, isolation → `isolationUpper`).

(a) and (b) together change exactly these 23 exercises (simulated with an exact replica of `inferDefaults`: 0
mismatches against B2's output over all 880 upstream exercises):

| Change | Exercises |
|---|---|
| `squat` → `lunge` | `fx:Barbell_Step_Ups`, `fx:Dumbbell_Step_Ups` |
| `horizontalPull` → `horizontalPush` | `fx:Bench_Dips`, `fx:Ring_Dips`, `fx:Board_Press`, `fx:Close-Grip_Dumbbell_Press`, `fx:Close-Grip_EZ-Bar_Press`, `fx:Decline_Close-Grip_Bench_To_Skull_Crusher`, `fx:Dumbbell_Floor_Press`, `fx:Floor_Press`, `fx:Floor_Press_with_Chains`, `fx:JM_Press`, `fx:One_Arm_Floor_Press`, `fx:Pin_Presses`, `fx:Push-Ups_-_Close_Triceps_Position` |
| `squat` → `hinge` | `fx:Cable_Deadlifts`, `fx:One-Arm_Kettlebell_Swings`, `fx:Pull_Through`, `fx:Physioball_Hip_Bridge` |
| `horizontalPull` → `hinge` | `fx:Seated_Good_Mornings` |
| `horizontalPull` → `verticalPull` | `fx:Mixed_Grip_Chin` |
| `verticalPush` → `horizontalPull` | `fx:Cable_Rope_Rear-Delt_Rows` |
| `isolationUpper` → `hinge` | `fx:Hyperextensions_Back_Extensions` |

`inferDefaults` derives `restClass` and the default increment from the pattern, so these may change too. That is
intended; list every changed field.

**(c) Twelve `exercises.csv` pattern overrides** for upstream exercises the rules can't place:

| Exercise | Now | Override | Why |
|---|---|---|---|
| `fx:Glute_Ham_Raise` | `squat` | `isolationLower` | Knee flexion, a leg curl pattern |
| `fx:Natural_Glute_Ham_Raise` | `squat` | `isolationLower` | The same |
| `fx:Back_Flyes_-_With_Bands` | `verticalPush` | `isolationUpper` | A rear-delt fly |
| `fx:Bent-Arm_Barbell_Pullover` | `verticalPull` | `isolationUpper` | Pullovers are single-joint shoulder extension; as presses or pulls they would rank as bench press or pulldown substitutes |
| `fx:Bent-Arm_Dumbbell_Pullover` | `horizontalPush` | `isolationUpper` | The same |
| `fx:Straight-Arm_Dumbbell_Pullover` | `horizontalPush` | `isolationUpper` | The same |
| `fx:Wide-Grip_Decline_Barbell_Pullover` | `horizontalPush` | `isolationUpper` | The same |
| `fx:Front_Raise_And_Pullover` | `horizontalPush` | `isolationUpper` | The same |
| `fx:High_Cable_Curls` | `horizontalPull` | `isolationUpper` | A curl |
| `fx:Calf_Press_On_The_Leg_Press_Machine` | `squat` | `isolationLower` | A calf raise ("leg press" in the name) |
| `fx:Flutter_Kicks` | `squat` | `core` | An ab exercise |
| `fx:Wide_Stance_Stiff_Legs` | `squat` | `hinge` | A stiff-legged deadlift |

`exercises.csv` cells replace values after inference, so a pattern override doesn't re-derive the rest class or the
increment. Each row also sets the `restClass` and increments `inferDefaults` gives for the new pattern.

**Expected `byMovementPattern`** (the build report gains this breakdown):

| Pattern | B2 now | After (a)+(b) | After (c) |
|---|---|---|---|
| carry | 7 | 7 | 7 |
| conditioning | 77 | 77 | 77 |
| core | 82 | 82 | 83 |
| hinge | 76 | 82 | 83 |
| horizontalPull | 59 | 45 | 44 |
| horizontalPush | 73 | 86 | 82 |
| isolationLower | 32 | 32 | 35 |
| isolationUpper | 184 | 183 | 190 |
| lunge | 15 | 17 | 17 |
| mobility | 126 | 126 | 126 |
| squat | 81 | 75 | 70 |
| verticalPull | 28 | 29 | 28 |
| verticalPush | 60 | 59 | 58 |

Leave `isWeightedDipOrPullup` alone (it has the same plural gap and decides load types); list the ids it misses in
your note as a follow-up.

### 7. Chain and template guards
B1d tested its chains on a synthetic catalog; this build checks them against the real one. In `buildExercises`,
after the fixes and `needs`:
- import `SUBSTITUTION_CHAINS`, `TEMPLATE_EXERCISE_IDS`, `missingChainIds` and `unreachableChainMembers` from
  `@castiron/core/training` (see Rules for the import note);
- fail when a template id, a chain head or a chain member is missing from the built catalog, or when a chain
  member can never be picked (its equipment and `needs` cover all of its head's, so whenever it fits, the head
  fits too). Check `TEMPLATE_EXERCISE_IDS` explicitly as well as the chains. The message lists every offending id,
  so one run shows them all;
- `buildFixtures` fails the same way when `select.json` lacks a chain or template id (Deliverable 8).

Expected on the B2 catalog: 108 distinct ids, 0 missing, 0 unreachable. If the merged catalog fails the guard, stop
and report the ids to the coordinator. The chains are B1d's data: don't edit them here, and don't weaken the check.

### 8. Fixtures
- Add to `select.json` every chain and template id it lacks (71 of the 108 on 2026-12-06; list them in your note),
  so a fixture build can fit every template to every preset. Keep the existing ids and B2's coverage checks.
- Raise the `exerciseIds` maximum in `FixtureSelection` from 90 to 160.
- The fixtures folder stays under `MAX_FIXTURES_TOTAL_BYTES` (1,000,000 B). Estimate: B2's fixtures total
  804,720 B with 68 exercises at about 908 B each, so 139 exercises give about 870 KB. Record the real total. If it
  doesn't fit, stop and report; don't drop chain or template ids.
- Only `fixtures/exercises.json` and `select.json` change. The foods, UPC, words and blocklist fixtures stay byte
  for byte the same (the builds are deterministic); check with `git diff --stat`.
- The fixture-subset property (every fixture item equals its full-build item, byte for byte) still holds, now with
  `needs`.

### 9. Reports
`tools/data/reports/exercises.json` gains these keys (sorted like the rest of the report). Put the computations in
a pure module, `tools/data/src/substitution-report.ts`, so tests can run them on the fixture catalog:
- `breakdown.byNeeds` (exercises per apparatus, plus `none`) and `breakdown.byMovementPattern` (Deliverable 6).
- `needsAudit`: hits per rule; unresolved instruction hits per apparatus (0 after triage); and the `needs.csv` ids
  split into `changed` (the row differs from the rule result) and `confirmed`.
- `substitutionPreview`: for each id in `TEMPLATE_EXERCISE_IDS` and each of five gyms, `"fits"`, the substitute
  `{ id, reason }`, or `null`. The gyms are `gymFromPreset` for the four presets, plus the bodyweight preset with
  `extras: ['pullUpBar']` (any id and name). Use B1d's `fitsGym` and `substituteFor` over the whole catalog, with
  no custom exercises and an empty `avoid`.
- `fallback`: per gym, over every catalog exercise that doesn't fit it: how many there are; how many
  `substituteFor` answers per reason (`chain`, `samePattern`, `sharedPrimary`) and how many are `null`; a histogram
  of the automatic (non-chain) picks' scores in 10-point buckets (`"30"` holds 30–39.99, `"100"` exactly 100); and
  the 20 lowest automatic picks (`from`, `to`, `score`). The score is the pick's `rankSubstitutes` score, with the
  arguments `substituteFor` uses.

Expected preview on the B2 catalog with Deliverables 1–6 (ids without the `fx:` prefix; `=` fits; `–` is `null`).
Every exercise fits the full gym. Every substitute below comes from a chain (reason `chain`). Five chain members
are in the audit list (`Cable_Shoulder_Press`, `Barbell_Rear_Delt_Row`, `Knee_Hip_Raise_On_Parallel_Bars`,
`Reverse_Flyes`, `Seated_Band_Hamstring_Curl`); either triage outcome leaves this table unchanged.

| Template exercise | Home gym | Dumbbells & bench | Bodyweight | Bodyweight + pull-up bar |
|---|---|---|---|---|
| `Barbell_Squat` | = | `Dumbbell_Squat` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Barbell_Bench_Press_-_Medium_Grip` | = | `Dumbbell_Bench_Press` | `Pushups` | `Pushups` |
| `Barbell_Deadlift` | = | `cs-dumbbell-romanian-deadlift` | `Single_Leg_Glute_Bridge` | `Single_Leg_Glute_Bridge` |
| `Barbell_Shoulder_Press` | = | `Dumbbell_Shoulder_Press` | – | – |
| `Bent_Over_Barbell_Row` | = | `Bent_Over_Two-Dumbbell_Row` | – | `Chin-Up` |
| `Romanian_Deadlift` | = | `cs-dumbbell-romanian-deadlift` | `Single_Leg_Glute_Bridge` | `Single_Leg_Glute_Bridge` |
| `Front_Barbell_Squat` | = | `Dumbbell_Squat` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Barbell_Incline_Bench_Press_-_Medium_Grip` | = | `Incline_Dumbbell_Press` | `Decline_Push-Up` | `Decline_Push-Up` |
| `Close-Grip_Front_Lat_Pulldown` | `Pullups` | `One-Arm_Dumbbell_Row` | – | `Pullups` |
| `Pullups` | = | `One-Arm_Dumbbell_Row` | – | = |
| `Seated_Cable_Rows` | `Bent_Over_Barbell_Row` | `One-Arm_Dumbbell_Row` | – | `Chin-Up` |
| `Dumbbell_Bench_Press` | = | = | `Pushups` | `Pushups` |
| `Dumbbell_Shoulder_Press` | = | = | – | – |
| `Leg_Press` | `Barbell_Squat` | `Dumbbell_Squat` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Lying_Leg_Curls` | `Seated_Band_Hamstring_Curl` | `Stiff-Legged_Dumbbell_Deadlift` | `Single_Leg_Glute_Bridge` | `Single_Leg_Glute_Bridge` |
| `Leg_Extensions` | `Split_Squat_with_Dumbbells` | `Split_Squat_with_Dumbbells` | `Bodyweight_Squat` | `Bodyweight_Squat` |
| `Side_Lateral_Raise` | = | = | – | – |
| `Face_Pull` | `Band_Pull_Apart` | `Reverse_Flyes` | – | – |
| `Barbell_Curl` | = | `Dumbbell_Bicep_Curl` | – | `Chin-Up` |
| `EZ-Bar_Skullcrusher` | `Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head` | `Lying_Dumbbell_Tricep_Extension` | `Push-Ups_-_Close_Triceps_Position` | `Push-Ups_-_Close_Triceps_Position` |
| `Seated_Calf_Raise` | `Barbell_Seated_Calf_Raise` | `Dumbbell_Seated_One-Leg_Calf_Raise` | – | – |
| `Hanging_Leg_Raise` | = | `Flat_Bench_Lying_Leg_Raise` | `Reverse_Crunch` | = |

The ten `–` cells in the bodyweight column are real catalog gaps (no beginner bodyweight overhead press, curl,
lateral raise, rear-delt or calf exercise, and no pulling without a bar). B6b-1 leaves those slots out and lists
them; list the gaps as a follow-up.

Expected `fallback` on the same catalog (computed with the chains, `SUBSTITUTE_MIN_SCORE` and the level guard):

| Gym | Not fitting | `chain` | `samePattern` | `sharedPrimary` | `null` |
|---|---|---|---|---|---|
| Full gym | 0 | 0 | 0 | 0 | 0 |
| Home gym | 387 | 8 | 357 | 19 | 3 |
| Dumbbells & bench | 591 | 19 | 518 | 18 | 36 |
| Bodyweight | 726 | 12 | 332 | 89 | 293 |
| Bodyweight + pull-up bar | 718 | 15 | 360 | 104 | 239 |

| Automatic picks per score bucket | 30 | 40 | 50 | 60 | 70 | 80 | 90 | 100 |
|---|---|---|---|---|---|---|---|---|
| Home gym | 3 | 5 | 3 | 19 | 51 | 70 | 167 | 58 |
| Dumbbells & bench | 16 | 22 | 14 | 18 | 57 | 123 | 235 | 51 |
| Bodyweight | 4 | 5 | 18 | 28 | 70 | 124 | 126 | 46 |
| Bodyweight + pull-up bar | 5 | 6 | 19 | 39 | 79 | 130 | 140 | 46 |

The lowest automatic pick is 30.62 (`fx:Power_Stairs` → `fx:Dumbbell_Squat`, dumbbells & bench). Triage moves
these numbers a little (an added bench makes a bodyweight exercise stop fitting the bodyweight gyms); explain the
differences in your note. They are evidence for tuning `SUBSTITUTE_WEIGHTS` and `SUBSTITUTE_MIN_SCORE` later, not
targets.

**Pinned preview test.** `tools/data/src/substitution-report.test.ts` loads `tools/data/fixtures/exercises.json`
and asserts that `substitutionPreview` equals the table above. The fixture catalog gives the same preview as the
full one: it holds every chain and template id, a chain walk reads only chain members, and a `null` can't turn into
a pick in a subset. If the merged data gives a different preview, explain each difference in your note before you
change the expected table.

## Rules
- **Pure and deterministic.** `inferNeeds`, the audit, the fixes and the report helpers take data and return new
  data: no `Date`, randomness or I/O, and inputs are never mutated. Two builds from the same inputs give the same
  bytes.
- Look up `needs.csv` rows, overrides and chains with a `Map` or `Object.hasOwn`, never with `in` or plain indexing
  (an id such as `fx:constructor` matches `EXERCISE_ID_RE`).
- **Heuristics are named, exported constants** whose doc comments say "heuristic" and why: `NEEDS_RULES`, the audit
  keyword table and the phrases deleted before the rack test (for example `AUDIT_KEYWORDS` and `NOT_A_RACK`), and
  the pattern regexes.
- **Imports.** `tools/data` now also imports `@castiron/core/training` (chains, presets, `fitsGym`,
  `substituteFor`, `rankSubstitutes`). ARCH §2.1 lists only `/schema`, `/nutrition`, `/text` and `/units` for
  `tools/data`; say so in your note so the coordinator records it. ESLint has no rule against it (`eslint.config.js`
  checked on 2026-12-06), so no config change is needed; if lint disagrees, report it instead of editing the config.
- **Ownership.** `packages/core/src/training/**` is B1d's: add only the new test file. If a chain, constant or
  function needs a change, propose it in your note.
- **Commits**, one each: the schema change; the rules, `needs.csv` and the audit; Deliverable 5; each part of
  Deliverable 6; the guards and fixtures; the reports. The coordinator may strike Deliverable 5 or one part of 6 by
  reverting its commit.

## Checks to do and record in `docs/notes/B2b.md`
- **Counts.** Every expected number in this spec next to yours (rule hits, apparatus counts, audit hits, the
  pattern table, the fallback tables, fixture bytes), with a reason for each difference.
- **Field diff.** For every exercise Deliverables 5 and 6 change, every field that changed, old → new
  (`equipment`, `movementPattern`, `restClass`, increments, `needs`). Generate it with a script, not by hand.
- **Triage.** Each audit hit: exercise, keyword, decision (added or confirmed), reason; summarize by case.
- **Spot check.** Read the upstream instructions of 40 exercises picked at random (seeded; give the seed) and
  compare them with their `needs`. List the disagreements and what you did about each.
- **Preview.** The preview and fallback tables from your build, and each difference from this spec.
- **Follow-ups.** The `other` exercises that are really bodyweight on a bar or dip bars (Deliverable 5); the ids
  `isWeightedDipOrPullup` misses (Deliverable 6); the bodyweight catalog gaps; any rule or override you would add
  but left out.

## Tests
Offline, from committed fixtures and small inline samples only; never from `.cache/`. Titles carry `[PG-8]`.
- **Rules.** Each `NEEDS_RULES` entry with one exercise that matches and one that doesn't, including each exclusion
  (a push-up for B2 and B3, `ball` for B4, `hack` for K1, `chin to chest` for P1, `ring` for D1). The match text
  (display name, separator, id words; nothing after the separator for additions); the union in `APPARATUS` order.
- **`needs.csv`.** A row replaces the rule result, including an empty list. An unknown id, an unknown apparatus, a
  repeated apparatus, a duplicate id and an empty reason each fail with a message that names the row.
- **Audit.** A resolved hit; an unresolved hit, which fails the build; a hit covered by a `needs.csv` row; a
  `mobility` exercise skipped; each `NOT_A_RACK` phrase deleted before the rack test.
- **Fixes.** The Deliverable 5 rows and the Deliverable 6 regexes on small sample records: each plural form, the new
  push fallback, and a pattern override with its `restClass` and increments.
- **Guards.** The chain check fails on a synthetic catalog that lacks one chain member, and on one that lacks one
  template id, and on a synthetic unreachable member; `buildFixtures` fails when `select.json` lacks a chain id.
- **Schema.** The Deliverable 1 cases; every fixture exercise parses and has canonical `needs`.
- **Reports.** The pinned preview test (Deliverable 9). The fallback helper on a small synthetic sample: bucket
  edges (29.99, 30, 99.99, 100), the lowest picks in ascending order, reason counts that add up to the non-fitting
  total.
- B2's tests keep passing, including determinism (build the fixtures twice and compare bytes) and the
  fixture-subset property.
- Coverage: no threshold applies to `tools/data` today; aim for ≥ 90 % lines in `needs.ts` and
  `substitution-report.ts`, and report the numbers.

## Acceptance
- `npm run ci` is green at your final commit on a clean clone without network access to the datasets.
- `npm run data:build` and `npm run data:fixtures` complete locally from the copied cache. The updated reports,
  fixtures and curation files are committed; `apps/web/public/data/` is not.
- 0 unresolved audit hits, 0 missing or unreachable chain ids, and fixtures under 1 MB.
- No committed file is larger than 1 MB.
- `docs/notes/B2b.md` is committed.

## Hand-off
Follow `_build-common.md`. Your note contains the checks above, plus:
- the `needs.csv` rows you added, grouped by triage case;
- the 71 ids you added to `select.json`;
- ARCH additions for the coordinator: §11.4 `needs` on `CatalogExercise` (default `[]`, rules plus `needs.csv`,
  format stays 1); §11.1 the fixtures hold every chain and template id (`exerciseIds` up to 160), and the build
  fails on a missing or unreachable chain id or an unresolved audit hit; §2.1 `tools/data` imports
  `@castiron/core/training`;
- anything in this spec you changed or could not do, and why.

## Allowed paths
- `tools/data/**`: `src/` (new `needs.ts`, `substitution-report.ts` and their tests; changes to `exercises.ts`,
  `fixtures.ts` and `pipeline.test.ts`), `curation/` (new `needs.csv`; rows in `exercises.csv` and
  `additions.csv`), `fixtures/` (`select.json` and the regenerated files) and `reports/`.
- `packages/core/src/schema/catalog.ts` and its test.
- The new `packages/core/src/training/substitution-catalog.test.ts` (a test only).
- `docs/notes/B2b.md`.
