# B1d — Core: gym profiles and exercise substitution

Common rules: `docs/task-specs/_build-common.md` (read it first).
- Model: gemini-4-neon-high (reviewer: claude-sonnet-5-5-high).
- Worktree: your own child worktree of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules`.
- Depends on: nothing beyond the integration branch (B1 and B1b are merged). Can start now. You need no catalog
  file: the tests use a small synthetic catalog.
- Area: `packages/core` only. PRD stories: **PG-8** (new), ON-3, TR-8.

## Goal
The user approved (2026-12-06) a plan maker that builds and adapts workouts from what their gym has:
- gym profiles: presets (Full gym, Home gym, Dumbbells & bench, Bodyweight) plus ticking single items;
- program templates that swap in the closest exercise the gym supports;
- swap suggestions limited to the user's equipment.

B1d writes the pure, deterministic core of that. Nothing re-implements it in the UI:
- **B6b-1** fits templates to the gym when a program is created, adapts one session, adapts a whole program;
- **B6a** builds Settings > Gyms & equipment, the "Fits \<gym\>" chips and the swap sheet's "Suggested for \<gym\>";
- **B2b** tags catalog exercises with the apparatus they need and fails the data build if a chain id is missing.

## Read
- `docs/PRD.md` §6.7 PG-8 (the acceptance criteria you implement), §6.1 ON-3, §6.6 TR-1, TR-2, TR-8.
- `docs/ARCHITECTURE.md`:
  - §2.1–2.2: imports and ownership (`core/training` may import `core/schema` and `core/units` only);
  - §4.7: an additive change is a new field with a default, no `v` bump; repositories apply defaults on read;
  - §4.8: the exercise enums; §4.9: `settings`; §11.4: `CatalogExercise` (B2b adds `needs`).
- `docs/research/science.md` §10 (progression: increments "per gym profile" at line 395, bodyweight "+1 rep up to
  12–15" at line 403, double progression 3×8–12 at line 409) and §11 (rest classes).
- Code:
  - `packages/core/src/schema/common.ts`: `EQUIPMENT`, `LOAD_TYPES`, `MOVEMENT_PATTERNS`, `MUSCLES`,
    `EXERCISE_ID_RE`;
  - `schema/tables/settings.ts`: `EquipmentProfile`, `settingsShape`, `SETTINGS_DEFAULTS`, `DEFAULT_BAR_ID`, and the
    `freshnessResets` field as the model of a top-level field added later;
  - `schema/tables/customExercises.ts`, `schema/tables/slots.ts` (`PlannedSet`), `schema/define.ts` (`checkUnique`,
    `deepFreeze`), `training/progression.ts` (`PROGRESSION_RULE.bodyweightRepMax`);
  - `testing/arbitraries.ts` (`settingsArb`) and `schema/tables/tables.test.ts` (the accept/reject rule table).
- The real catalog shape, read-only: `schema/catalog.ts` (B2, merged at `c30a714`). **Don't import it**; your
  candidate type below is structural, and B2b adds the type test that a catalog exercise is assignable to it.

## Deliverables

### 1. Enums (`schema/common.ts`, additive)
- `APPARATUS = ['rack', 'bench', 'pullUpBar', 'dipBars'] as const`, with the `Apparatus` Zod enum and type. Doc
  comment: fixed kit an exercise needs beyond its equipment. `rack` is a squat or power rack, stands or safety pins
  (barbell lifts taken from a rack); `bench` is a flat or adjustable bench; `pullUpBar` is a bar to hang from;
  `dipBars` are parallel bars.
- `GYM_EQUIPMENT`: the `EQUIPMENT` members except `bodyweight`, in `EQUIPMENT` order (`barbell`, `ezBar`, `dumbbell`,
  `kettlebell`, `cable`, `machine`, `smith`, `band`, `other`), with the `GymEquipment` Zod enum and type.
  Bodyweight is always available, so a gym never lists it.
- Doc comment on both: they are stored as enum arrays in `settings.gyms`, so adding a member is a **breaking** change
  for `settings` (older clients can't validate a record that holds it): bump `v` and add an upcaster (§4.7). A new
  `APPARATUS` member is also a catalog `format` bump (B2b). Adding an `EQUIPMENT` member already needs a
  `customExercises` bump.

### 2. Gym profiles (`schema/tables/settings.ts`, additive)
- Constants, each with a one-line doc comment like the file's others:
  - `GYMS_MAX = 5`;
  - `GYM_NAME_MAX = 40`;
  - `DEFAULT_GYM_ID = '00000000-0000-4000-8000-000000000301'` (the next fixed-id block after `DEFAULT_BAR_ID`).
- `GymProfile`, a `z.looseObject`:

  | Field | Type and rule |
  |---|---|
  | `id` | `Uuid` |
  | `name` | `Name.min(1).max(GYM_NAME_MAX)` (the UI trims; same rule style as `Bar.name`) |
  | `equipment` | `GymEquipment[]`, unique, at most `GYM_EQUIPMENT.length` |
  | `apparatus` | `Apparatus[]`, unique, at most `APPARATUS.length` |

  Uniqueness through `checkUnique` in a `superRefine`, like `EquipmentProfile`.
- `GymSettings`, a `z.looseObject`: `activeId: Uuid`, `list: GymProfile[]` with 1..`GYMS_MAX` entries. Refinements:
  ids unique (`checkUnique`, `'gym id'`); `activeId` is the id of a profile in `list` (issue at `['activeId']`).
- `settingsShape.gyms: GymSettings`, appended after `freshnessResets` (order isn't semantic; appending keeps diffs
  small). Doc comment: where the user trains (PRD PG-8); a top-level field, so it is **one merge unit**: two devices
  editing gyms at the same time keep only the edit with the larger HLC (§4.6). The load inventory for plate math
  stays in `equipment`; per-gym load inventories are a follow-up, not v1.
- `SETTINGS_DEFAULTS.gyms`: `{ activeId: DEFAULT_GYM_ID, list: [{ id: DEFAULT_GYM_ID, name: 'Gym', equipment: every
  GYM_EQUIPMENT member, apparatus: every APPARATUS member }] }`, both arrays in canonical order. It must keep
  `as const satisfies SettingsFields` compiling.
- Reads: a settings record written before this change has no `gyms`. `applyDefaults('settings', record)` must
  return the default above (§4.7). Test it. Nothing else in the codebase reads `gyms` yet; check with a search.
- Update `testing/arbitraries.ts` `settingsArb` so generated records carry valid `gyms` values (1–5 profiles, any
  subset of each enum, `activeId` picked from the list), and update any test that lists the settings fields
  (`schema.test.ts`, `sync/stamp.test.ts`, `tables.test.ts`) so they still pass and cover `gyms`.

### 3. `training/gym-fit.ts`
Structural input types, so catalog exercises, custom exercises and test fixtures all fit without importing tables:
- `GymLike = { readonly equipment: readonly GymEquipment[]; readonly apparatus: readonly Apparatus[] }`. A
  `GymProfile` is one.
- `SubstitutionCandidate`: `id`, `name`, `equipment: Equipment`, `loadType: LoadType`,
  `movementPattern: MovementPattern | null`, `primaryMuscles: readonly Muscle[]`,
  `secondaryMuscles: readonly Muscle[]`, `unilateral: boolean`, and optional `mechanic`, `force`, `level`
  (`string | null`) and `needs` (`readonly Apparatus[]`). A missing `needs` means `[]` (older bundles, custom
  exercises). All fields readonly.
- `customExerciseCandidate(id, record)`: a candidate for a `customExercises` record: id `custom:<id>`,
  `primaryMuscles`/`secondaryMuscles` from `record.muscles`, `movementPattern`, `mechanic`, `force` and `level`
  null, `needs` `[]`.

Functions and constants:
- **`fitsGym(exercise, gym)`**, where `exercise` has `equipment` and an optional `needs`:
  - `gym === null` → `true` (no gym filter, "Show all equipment");
  - `equipment === 'bodyweight'` passes the equipment check (always available); any other value must be ticked in
    `gym.equipment`, including `other` ("Other equipment");
  - every member of `needs` must be in `gym.apparatus`.
- **`missingFor(exercise, gym)`** → `{ equipment: GymEquipment[]; apparatus: Apparatus[] }`: what the gym lacks, in
  canonical order. Both empty exactly when `fitsGym` is true. The UI uses it for "Needs a bench".
- **`activeGym(gyms)`**: total. The profile whose id is `activeId`; else `list[0]`; else (null, undefined or an
  empty list from a corrupt record) the default profile from `SETTINGS_DEFAULTS`.
- **Presets** (UI shortcuts that fill the checklist; never stored):
  - `GYM_PRESET_IDS = ['fullGym', 'homeGym', 'dumbbellsBench', 'bodyweight'] as const`;
  - `GYM_PRESETS`, deep-frozen, each `{ equipment, apparatus, offered }`:

    | Preset | `equipment` | `apparatus` | `offered` (optional ticks) |
    |---|---|---|---|
    | `fullGym` | every `GYM_EQUIPMENT` member | every `APPARATUS` member | none |
    | `homeGym` | `barbell`, `dumbbell`, `band` | `rack`, `bench`, `pullUpBar` | none |
    | `dumbbellsBench` | `dumbbell` | `bench` | none |
    | `bodyweight` | none | none | `pullUpBar` |

  - `gymFromPreset(presetId, { id, name, extras = [] })` → a `GymProfile`-shaped object: the preset's lists plus the
    `extras` that are in its `offered` list (others ignored), deduplicated, in canonical order;
  - `presetOf(gym)` → the preset whose lists equal the gym's (for `bodyweight`, apparatus may be any subset of
    `offered`), or `null`.
- **`canonicalGym(gym)`**: a copy with both lists deduplicated and in `GYM_EQUIPMENT` / `APPARATUS` order, unknown
  keys kept. Every helper writes canonical order, so equal gyms have equal canonical JSON (merge ties compare it).
- **`BARBELL_PROGRAM_REQUIREMENT = { equipment: ['barbell'], apparatus: ['rack', 'bench'] }`** and
  `meetsRequirement(gym, requirement)`. B6b-1 offers 5/3/1 and GZCLP only when the active gym meets it.
- **`rankSubstitutes(target, candidates, gym, options?)`** → `SubstituteSuggestion[]`, where
  `SubstituteSuggestion = { id, fits, score, reason: 'samePattern' | 'sharedPrimary' }` and `options` is
  `{ limit = 10, includeUnavailable = false, exclude = [], minScore = 0 }`. `candidates` and `exclude` accept any
  iterable (an array, a `Set`, `Map.values()`). The caller passes the candidates, so it can leave out archived
  custom exercises.
  1. **Skip** the target's own id, ids in `exclude`, a repeated id (keep the first), and, unless
     `includeUnavailable`, candidates that don't fit the gym (`gym === null`: everything fits). `fits` is reported
     either way.
  2. **Tier.** `samePattern`: both patterns non-null and equal, and either the pattern is a compound one (`squat`,
     `hinge`, `lunge`, `horizontalPush`, `verticalPush`, `horizontalPull`, `verticalPull`, `carry`) or the two share
     a primary muscle. The isolation, `core`, `conditioning` and `mobility` patterns group unrelated moves (a curl
     and a lateral raise are both `isolationUpper`), so they need the shared muscle too. `sharedPrimary`: not
     `samePattern`, at least one shared primary muscle, and the candidate's pattern is not `conditioning` or
     `mobility` unless it equals the target's. Anything else is not a substitute.
  3. **Score** 0–100 from the exported `SUBSTITUTE_WEIGHTS` (doc comment: an estimate, tuned by hand on the v1
     catalog; B2b reports how it behaves on the real one):

     | Part | Points |
     |---|---|
     | Primary muscles, Jaccard overlap | × 40 |
     | Secondary muscles, Jaccard overlap (both empty counts as 1) | × 15 |
     | `mechanic` equal and non-null | 15 |
     | `unilateral` equal | 10 |
     | `force` equal and non-null | 10 |
     | `loadType` equal / same group / other | 10 / 5 / 0 |

     Load-type groups: free weights `barbell`, `dumbbell`; machines `stack`, `plateLoaded`; body `bodyweight`,
     `none`. Round the sum to 2 decimals (`Math.round(sum * 100) / 100`). Then drop results below `minScore`.
  4. **Order:** tier (`samePattern` first), score descending, `name` ascending, `id` ascending. Compare strings by
     UTF-16 code units (`<`), never `localeCompare`, so every device gives the same order. `fits` doesn't affect
     the order.
  5. **Limit:** an integer ≥ 1 returns at most that many; a fraction is floored; `Infinity` returns all; below 1
     or `NaN` returns `[]`.
- **`bodyweightRepTarget(slotMin)`** → `{ min, max }`: `min = clamp(slotMin ?? 8, 8, 15)`, `max = 15`. Named
  constants with doc comments: the ceiling is `PROGRESSION_RULE.bodyweightRepMax` (science.md §10 line 403, "+1 rep
  up to 12–15, then +2.5 kg"); the floor 8 is the bottom of the default double-progression range (§10 line 409,
  3×8–12). B6b-1 uses it when a weighted slot becomes a reps-only bodyweight exercise.

### 4. `training/substitution.ts`
- **`TEMPLATE_EXERCISE_IDS`**, frozen, the 22 exercises B6b-1's five templates use, in this order:
  `fx:Barbell_Squat`, `fx:Barbell_Bench_Press_-_Medium_Grip`, `fx:Barbell_Deadlift`, `fx:Barbell_Shoulder_Press`,
  `fx:Bent_Over_Barbell_Row`, `fx:Romanian_Deadlift`, `fx:Front_Barbell_Squat`,
  `fx:Barbell_Incline_Bench_Press_-_Medium_Grip`, `fx:Close-Grip_Front_Lat_Pulldown`, `fx:Pullups`,
  `fx:Seated_Cable_Rows`, `fx:Dumbbell_Bench_Press`, `fx:Dumbbell_Shoulder_Press`, `fx:Leg_Press`,
  `fx:Lying_Leg_Curls`, `fx:Leg_Extensions`, `fx:Side_Lateral_Raise`, `fx:Face_Pull`, `fx:Barbell_Curl`,
  `fx:EZ-Bar_Skullcrusher`, `fx:Seated_Calf_Raise`, `fx:Hanging_Leg_Raise`.
  B6b-1 tests that its templates use exactly this set; B2b fails the data build if one is missing from the catalog.
- **`SUBSTITUTION_CHAINS`**, deep-frozen `Readonly<Record<string, readonly string[]>>`: one chain per template
  exercise, closest first. The ids below exist in the B2 catalog (checked against the full 900-exercise build on
  2026-12-06). Copy them exactly; the head is the key and is not part of its own chain:
  - `fx:Barbell_Squat`: `fx:Smith_Machine_Squat`, `fx:Hack_Squat`, `fx:Leg_Press`, `fx:Goblet_Squat`,
    `fx:Dumbbell_Squat`, `fx:Split_Squat_with_Dumbbells`, `fx:Squats_-_With_Bands`, `fx:Bodyweight_Squat`,
    `fx:Bodyweight_Walking_Lunge`
  - `fx:Front_Barbell_Squat`: `fx:Smith_Machine_Squat`, `fx:Hack_Squat`, `fx:Leg_Press`, `fx:Goblet_Squat`,
    `fx:Front_Squats_With_Two_Kettlebells`, `fx:Dumbbell_Squat`, `fx:Squats_-_With_Bands`, `fx:Bodyweight_Squat`
  - `fx:Barbell_Bench_Press_-_Medium_Grip`: `fx:Smith_Machine_Bench_Press`, `fx:Dumbbell_Bench_Press`,
    `fx:Machine_Bench_Press`, `fx:Cable_Chest_Press`, `fx:Bench_Press_-_With_Bands`, `fx:Alternating_Floor_Press`,
    `fx:Dips_-_Chest_Version`, `fx:Pushups`
  - `fx:Barbell_Incline_Bench_Press_-_Medium_Grip`: `fx:Smith_Machine_Incline_Bench_Press`,
    `fx:Incline_Dumbbell_Press`, `fx:Leverage_Incline_Chest_Press`, `fx:Incline_Cable_Chest_Press`,
    `fx:Bench_Press_-_With_Bands`, `fx:Decline_Push-Up`, `fx:Pushups`
  - `fx:Dumbbell_Bench_Press`: `fx:Barbell_Bench_Press_-_Medium_Grip`, `fx:Smith_Machine_Bench_Press`,
    `fx:Machine_Bench_Press`, `fx:Cable_Chest_Press`, `fx:Bench_Press_-_With_Bands`, `fx:Alternating_Floor_Press`,
    `fx:Dips_-_Chest_Version`, `fx:Pushups`
  - `fx:Barbell_Deadlift`: `fx:Smith_Machine_Stiff-Legged_Deadlift`, `fx:cs-dumbbell-romanian-deadlift`,
    `fx:Stiff-Legged_Dumbbell_Deadlift`, `fx:Kettlebell_One-Legged_Deadlift`, `fx:Pull_Through`,
    `fx:Band_Good_Morning`, `fx:Single_Leg_Glute_Bridge`
  - `fx:Romanian_Deadlift`: the same chain as `fx:Barbell_Deadlift`
  - `fx:Barbell_Shoulder_Press`: `fx:Smith_Machine_Overhead_Shoulder_Press`, `fx:Machine_Shoulder_Military_Press`,
    `fx:Dumbbell_Shoulder_Press`, `fx:Two-Arm_Kettlebell_Military_Press`, `fx:Cable_Shoulder_Press`,
    `fx:Shoulder_Press_-_With_Bands`
  - `fx:Dumbbell_Shoulder_Press`: `fx:Two-Arm_Kettlebell_Military_Press`, `fx:Machine_Shoulder_Military_Press`,
    `fx:Smith_Machine_Overhead_Shoulder_Press`, `fx:Barbell_Shoulder_Press`, `fx:Cable_Shoulder_Press`,
    `fx:Shoulder_Press_-_With_Bands`
  - `fx:Bent_Over_Barbell_Row`: `fx:Smith_Machine_Bent_Over_Row`, `fx:Seated_Cable_Rows`,
    `fx:cs-chest-supported-machine-row`, `fx:Bent_Over_Two-Dumbbell_Row`, `fx:One-Arm_Dumbbell_Row`,
    `fx:Two-Arm_Kettlebell_Row`, `fx:Inverted_Row`, `fx:Suspended_Row`, `fx:Chin-Up`
  - `fx:Seated_Cable_Rows`: `fx:cs-chest-supported-machine-row`, `fx:Leverage_High_Row`, `fx:Bent_Over_Barbell_Row`,
    `fx:cs-pendlay-row`, `fx:One-Arm_Dumbbell_Row`, `fx:Bent_Over_Two-Dumbbell_Row`, `fx:One-Arm_Kettlebell_Row`,
    `fx:Inverted_Row`, `fx:Suspended_Row`, `fx:Chin-Up`
  - `fx:Close-Grip_Front_Lat_Pulldown`: `fx:cs-assisted-pull-up-machine`, `fx:Pullups`, `fx:Chin-Up`,
    `fx:Band_Assisted_Pull-Up`, `fx:One-Arm_Dumbbell_Row`
  - `fx:Pullups`: `fx:cs-assisted-pull-up-machine`, `fx:Wide-Grip_Lat_Pulldown`, `fx:Close-Grip_Front_Lat_Pulldown`,
    `fx:One-Arm_Dumbbell_Row`, `fx:Inverted_Row`
  - `fx:Leg_Press`: `fx:Smith_Machine_Squat`, `fx:Barbell_Squat`, `fx:Goblet_Squat`, `fx:Dumbbell_Squat`,
    `fx:cs-bulgarian-split-squat`, `fx:Split_Squat_with_Dumbbells`, `fx:Dumbbell_Lunges`, `fx:Squats_-_With_Bands`,
    `fx:Bodyweight_Squat`, `fx:Bodyweight_Walking_Lunge`
  - `fx:Lying_Leg_Curls`: `fx:Seated_Band_Hamstring_Curl`, `fx:Ball_Leg_Curl`, `fx:Stiff-Legged_Dumbbell_Deadlift`,
    `fx:cs-dumbbell-romanian-deadlift`, `fx:Kettlebell_One-Legged_Deadlift`, `fx:Romanian_Deadlift`,
    `fx:Single_Leg_Glute_Bridge`
  - `fx:Leg_Extensions`: `fx:Split_Squat_with_Dumbbells`, `fx:Goblet_Squat`, `fx:cs-bulgarian-split-squat`,
    `fx:Squats_-_With_Bands`, `fx:Bodyweight_Squat`, `fx:Bodyweight_Walking_Lunge`
  - `fx:Side_Lateral_Raise`: `fx:Cable_Seated_Lateral_Raise`, `fx:cs-machine-lateral-raise`,
    `fx:Lateral_Raise_-_With_Bands`
  - `fx:Face_Pull`: `fx:Reverse_Machine_Flyes`, `fx:Band_Pull_Apart`, `fx:Reverse_Flyes`, `fx:Barbell_Rear_Delt_Row`
  - `fx:Barbell_Curl`: `fx:EZ-Bar_Curl`, `fx:Dumbbell_Bicep_Curl`, `fx:Hammer_Curls`,
    `fx:Standing_Biceps_Cable_Curl`, `fx:Machine_Bicep_Curl`, `fx:Chin-Up`
  - `fx:EZ-Bar_Skullcrusher`: `fx:Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head`,
    `fx:Standing_Overhead_Barbell_Triceps_Extension`, `fx:Lying_Dumbbell_Tricep_Extension`,
    `fx:Standing_Dumbbell_Triceps_Extension`, `fx:cs-overhead-cable-triceps-extension`,
    `fx:Triceps_Pushdown_-_Rope_Attachment`, `fx:Machine_Triceps_Extension`,
    `fx:Kettlebell_Overhead_Triceps_Extension`, `fx:Band_Skull_Crusher`, `fx:Dips_-_Triceps_Version`,
    `fx:Bench_Dips`, `fx:Push-Ups_-_Close_Triceps_Position`
  - `fx:Seated_Calf_Raise`: `fx:Barbell_Seated_Calf_Raise`, `fx:Dumbbell_Seated_One-Leg_Calf_Raise`,
    `fx:Smith_Machine_Calf_Raise`, `fx:Standing_Dumbbell_Calf_Raise`, `fx:Calf_Raises_-_With_Bands`,
    `fx:Standing_Barbell_Calf_Raise`
  - `fx:Hanging_Leg_Raise`: `fx:Knee_Hip_Raise_On_Parallel_Bars`, `fx:Cable_Reverse_Crunch`,
    `fx:Flat_Bench_Lying_Leg_Raise`, `fx:Reverse_Crunch`, `fx:Dead_Bug`

  How the chains were built (keep it in the doc comment): same movement first, then the variant that needs the
  least extra kit (Smith, machine, cable), then dumbbell and kettlebell, then band, then bodyweight. An exercise's
  requirement set is its `equipment` (empty for `bodyweight`) plus its `needs`; `fitsGym` is true exactly when the
  gym has the whole set. A member whose requirement set contains the head's can never be picked (whenever it fits,
  the head fits too), so such members are left out. That is why the front squat is not in the back squat's chain:
  both need a barbell and a rack. `Chin-Up` ends both row chains, so a bodyweight gym with a pull-up bar still
  trains its back.
- **`SUBSTITUTE_MIN_SCORE = 30`**: the lowest `rankSubstitutes` score `substituteFor` accepts when no chain member
  fits, and the `minScore` B6a passes for "Suggested for \<gym\>". Doc comment: an estimate tuned on the v1 catalog,
  where scores below 30 were mostly unrelated moves (for example a clean scored 0 against a glute bridge).
- **`SUBSTITUTE_LEVEL_ORDER = { beginner: 0, intermediate: 1, expert: 2 }`**.
- **`substituteFor(exerciseId, gym, lookup, { avoid } = {})`** → `{ id, reason: 'chain' | 'samePattern' |
  'sharedPrimary' } | null`. `lookup` is a `ReadonlyMap<string, SubstitutionCandidate>` (the catalog plus the
  user's active custom exercises); `avoid` is an iterable of ids. It never returns `exerciseId` itself and never
  checks whether `exerciseId` fits (callers ask only for exercises that don't).
  1. Walk the exercise's chain in order (look it up with `Object.hasOwn`). Skip members that are missing from
     `lookup` (an older bundle), don't fit, or are in `avoid`. The first one left wins, with reason `chain`.
  2. Else, if `lookup` has the exercise: the first `rankSubstitutes(target, lookup.values(), gym, { limit: Infinity,
     exclude: avoid, minScore: SUBSTITUTE_MIN_SCORE })` result that is not harder than the target (skip it when
     both levels are known and its `SUBSTITUTE_LEVEL_ORDER` is higher), with that result's reason.
  3. Else `null`.
- **`fitRoutineToGym(slots, gym, lookup)`**, where `slots` is `readonly { exerciseId: string }[]` (routine slots or
  plain test data) → `{ replacements: { slotIndex, from, to, reason }[]; unfit: number[] }`:
  - `gym === null` → nothing to do;
  - a slot whose exercise isn't in `lookup` is left alone (it is neither replaced nor unfit);
  - `avoid` starts as the exercise ids of the slots that fit, so a substitute never duplicates an exercise the
    routine keeps; each chosen substitute joins `avoid`;
  - non-fitting slots are handled in index order. The same exercise in two slots gets the same substitute (memo by
    exercise id). No substitute → the slot index goes in `unfit`;
  - both lists come back sorted by slot index. The function never edits its input.
- **`missingChainIds(chains, has)`** → the sorted, unique ids (heads and members) for which `has(id)` is false, and
  **`unreachableChainMembers(chains, lookup)`** → `{ head, member }[]` for members whose requirement set contains
  the head's (a pair with an id missing from `lookup` is skipped; `missingChainIds` reports it). B2b's data build
  fails when either is non-empty.

### 5. Also
- Export lines for the two new files in `training/index.ts`. `schema/index.ts` already re-exports `common.ts` and
  `tables/settings.ts`.
- The training `CALC_VERSION` (`training/version.ts`) does not change: nothing cached depends on these functions.
  Say so in your note.

### 6. `workouts.gymAdapt` (coordinator addendum, 2026-12-06, additive)
B6b-1's `Adapt for <gym>` swaps exercises in one session (keeping slot keys) and leaves out slots the gym can't do.
B6b-2's `Update routine template` must keep those swaps out of the routine, so the workout records them. In
`schema/tables/workouts.ts`:
- Import `ROUTINE_EXERCISES_MAX` from `./routines.ts` (no cycle). Export `GymAdapt` (schema and type):
  `z.looseObject({ gymId: Uuid, swappedKeys: z.array(Uuid).max(ROUTINE_EXERCISES_MAX), leftOutKeys:
  z.array(Uuid).max(ROUTINE_EXERCISES_MAX) })` with a `superRefine`: `checkUnique` on each array (`'slot key'`); an
  issue at `['leftOutKeys', i]` for a key that is also in `swappedKeys`; an issue at `['leftOutKeys']` when the two
  lengths add up to more than `ROUTINE_EXERCISES_MAX`.
- Doc comment: `gymId` is the gym profile the session was fitted to; `swappedKeys` are the workout slot keys whose
  exercise the fit replaced; `leftOutKeys` are the routine slot keys it left out; null when the session was not
  adapted. Its own merge unit; never checked against `exercises`, because the user can still edit the session.
- Append `gymAdapt: GymAdapt.nullable()` to `workoutShape` and `gymAdapt: null` to the table `defaults` (§4.7
  additive field: no version bump, no write group, no migration).
- Tests: valid and null values parse; a stored workout without it reads null through `parseRecord`; a key twice in
  one array or in both arrays fails; 31 keys in total fail and 30 pass; a non-uuid key or `gymId` fails. Every
  full-workout fixture, helper and arbitrary carries it. The realistic-size test in `stamp.test.ts` fills it with 30
  keys; recompute the numbers in the `WORKOUT_EXERCISES_MAX` doc comment if they move.

## Rules
- **Pure and deterministic.** No `Date`, randomness, I/O or globals. Inputs are never mutated; results are new
  objects; exported constants are deep-frozen (`deepFreeze`). Scores are always finite.
- Look up `SUBSTITUTION_CHAINS`, `SUBSTITUTE_LEVEL_ORDER` and `GYM_PRESETS` with `Object.hasOwn`, never with `in` or
  plain indexing (an id such as `fx:constructor` matches `EXERCISE_ID_RE`).
- **Heuristics are named, exported constants** whose doc comments say "estimate" and cite their source:
  `SUBSTITUTE_WEIGHTS`, the load-type groups, the compound-pattern list, `SUBSTITUTE_MIN_SCORE`, the bodyweight rep
  floor and ceiling (science.md §10).
- **Imports.** `training/` imports only `../schema/…` and `../units/…` (ARCH §2.1; ESLint enforces it). Don't import
  `schema/catalog.ts`.
- **Ownership.** `schema/common.ts`, `schema/tables/settings.ts` and `schema/tables/workouts.ts` belong to B1 (ARCH
  §2.2). Your edits there are additive: new lines only, no renames or reformatting of existing lines. List them in
  your note so the coordinator can record the exception.
- Scale: `rankSubstitutes` sorts once (O(n log n)). A test with 2,000 synthetic candidates must finish quickly; don't
  assert timings.

## Tests
- **Synthetic catalog.** Build about 25 candidates in a test helper (a barbell and a dumbbell bench press, a Smith
  squat, a goblet squat, a bodyweight squat, curls, lateral raises, a conditioning move, a mobility drill, a custom
  exercise with no pattern, two exercises with the same name, an expert move…). Don't copy real catalog data.
- **Settings.** Rows in the `tables.test.ts` accept/reject table: the default parses; 1 and 5 profiles pass, 0 and
  6 fail; duplicate gym ids; `activeId` not in the list; a duplicate equipment or apparatus item; `bodyweight` in
  `equipment`; an unknown apparatus (`sled`); names of 0, 40 and 41 characters; unknown keys in a profile survive.
  `applyDefaults` on a record without `gyms` returns the default; `activeGym` falls back as specified.
- **Presets.** `presetOf(gymFromPreset(p, …))` is `p` for every preset; bodyweight with and without the pull-up bar;
  extras outside `offered` are ignored; output is canonical.
- **`fitsGym` and `missingFor`.** A truth table: a bodyweight exercise fits an empty gym; `other` needs its tick;
  `needs` must be a subset of `apparatus`; a missing `needs` is `[]`; `null` gym fits everything. `missingFor` is
  empty exactly when `fitsGym` is true.
- **`rankSubstitutes`.**
  - Tiers, including an isolation move without a shared primary muscle (excluded) and conditioning and mobility
    candidates (excluded unless the target has the same pattern).
  - One score computed by hand in the test: a barbell bench press against a dumbbell bench press with the same
    muscles, mechanic, force and laterality scores 40 + 15 + 15 + 10 + 10 + 5 = **95**. Plus a rounding case (a
    primary Jaccard of 1/3 gives 13.33 of the 40).
  - Ties by name, then id, in code-unit order (`'Zercher'` sorts before `'ab'`).
  - `limit` of 0, −1, `NaN`, 2.7 and `Infinity`; `includeUnavailable` (non-fitting results present with
    `fits: false`); `exclude`; a duplicated id; `minScore`; a custom candidate lands in `sharedPrimary` only.
- **`substituteFor`.** Chain order; skipping missing, non-fitting and avoided members; the ranked fallback with its
  minimum score and level guard; `null` when nothing qualifies.
- **`fitRoutineToGym`.** The memo (one exercise in two slots); a substitute never duplicates a kept exercise; `unfit`;
  `null` gym; an id missing from `lookup` is left alone; the input is unchanged.
- **Chain constants.** Every id matches `EXERCISE_ID_RE` and starts with `fx:`; no duplicates inside a chain; no
  head in its own chain; the keys equal `TEMPLATE_EXERCISE_IDS` as a set; everything is frozen. `missingChainIds`
  and `unreachableChainMembers` on small synthetic chains. (Real-catalog membership is B2b's check.)
- **`bodyweightRepTarget`:** `null` → 8–15, 5 → 8–15, 10 → 10–15, 20 → 15–15.
- **Property tests** (fast-check) over random candidates (random equipment, `needs`, patterns, muscles, levels and
  names, unicode included) and random gyms:
  - without `includeUnavailable`, every result fits the gym;
  - never the target, never an excluded id, ids unique;
  - the same output for any order of the candidates (generate unique ids: with a repeated id the first one wins,
    so order matters by design); sorted by the order rule; scores finite, in 0–100, at most 2 decimals;
  - a non-null `substituteFor` result fits, is not in `avoid` and is not the input;
  - `fitRoutineToGym`: every `to` fits; replaced, unfit, fitting and unknown slots partition the slots; no `to`
    equals a kept exercise; a gym with everything changes nothing;
  - `fitsGym` is monotone: ticking more items never makes a fitting exercise stop fitting;
  - `canonicalGym` is idempotent, and gyms with equal sets give equal canonical JSON.
- Test titles carry the PRD story id: `[PG-8]`, `[TR-8]`, `[ON-3]`.
- Coverage: core stays ≥ 90 % lines; `gym-fit.ts` and `substitution.ts` ≥ 95 % lines and branches.

## Acceptance
- `npm run ci` is green at your final commit.
- Every function and constant in Deliverables exists with the specified signature and behaviour.
- `docs/notes/B1d.md` (see Hand-off) is committed.

## Hand-off
Follow `_build-common.md`. Your note also contains:
- a table: **export → spec section → tests**;
- the input mapping: `CatalogExercise` (B2, plus B2b's `needs`) → `SubstitutionCandidate` field by field, a
  `customExercises` record → `customExerciseCandidate`, `GymProfile` → `GymLike`;
- the additive lines you added to B1's `common.ts`, `settings.ts` and `workouts.ts` (the ownership exception);
- ARCH additions for the coordinator: the `APPARATUS` and `GymEquipment` enums (§4.8), the `settings.gyms` row and
  the workouts `gymAdapt` field (§4.9), any moved `WORKOUT_EXERCISES_MAX` size numbers, the ownership note (§2.2);
- a KNOWN_ISSUES proposal: `gyms` is one merge unit, so concurrent gym edits on two devices keep only one;
- anything in this spec you changed or could not do, and why.

## Allowed paths
- `packages/core/**`. Expected files: `schema/common.ts`, `schema/tables/settings.ts` and
  `schema/tables/workouts.ts` (additive), `training/gym-fit.ts`, `training/substitution.ts` and their tests,
  `training/index.ts` (export lines), `testing/arbitraries.ts` (`settingsArb`, the workout arbitrary), and the
  existing schema/sync tests and fixtures that list settings or workout fields.
- `docs/notes/B1d.md`.
