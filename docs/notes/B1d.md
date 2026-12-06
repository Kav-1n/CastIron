# B1d — Hand-off note (Core: gym profiles, exercise substitution & `workouts.gymAdapt`)

## Outcome
Completed all B1d deliverables and the coordinator addendum (`workouts.gymAdapt`) on branch `Kav1n/b1d-gym-fit`:
- Added `APPARATUS` and `GYM_EQUIPMENT` enums (strictly additive) to `packages/core/src/schema/common.ts`.
- Added `GYMS_MAX`, `GYM_NAME_MAX`, `DEFAULT_GYM_ID`, `GymProfile`, `GymSettings`, `settingsShape.gyms`, and `SETTINGS_DEFAULTS.gyms` (strictly additive) to `packages/core/src/schema/tables/settings.ts`.
- Implemented `packages/core/src/training/gym-fit.ts` and `packages/core/src/training/substitution.ts`, re-exported from `packages/core/src/training/index.ts`, with **100% lines and 100% branches** coverage on both modules.
- Implemented the coordinator addendum (`workouts.gymAdapt`, `GymAdapt`) in its own commit, updating all core workout fixtures, arbitraries, tests, and `WORKOUT_EXERCISES_MAX` size numbers.
- Full `npm run ci` passes with 0 errors and 0 warnings.

Commits (base `d4ca7ff`):
1. `9965880` — `feat(core): add gym profiles, gym-fit helpers and exercise substitution`
2. `fa6cdd1` — `feat(core): add workouts.gymAdapt marker field for adapted sessions`
3. _(this commit)_ — `docs(notes): add B1d hand-off note`

## Files changed
- `packages/core/src/schema/common.ts` (additive: +35 / -0 lines)
- `packages/core/src/schema/tables/settings.ts` (additive: +57 / -0 lines)
- `packages/core/src/schema/tables/workouts.ts` (addendum: `GymAdapt`, `workoutShape.gymAdapt`, `defaults.gymAdapt`, updated `WORKOUT_EXERCISES_MAX` doc comment)
- `packages/core/src/training/gym-fit.ts` (new)
- `packages/core/src/training/substitution.ts` (new)
- `packages/core/src/training/index.ts` (added 2 export lines)
- `packages/core/src/training/gym-fit.test.ts` (new: 20 unit + property tests)
- `packages/core/src/training/substitution.test.ts` (new: 10 unit + property tests)
- `packages/core/src/testing/arbitraries.ts` (added `gyms` to `settingsArb` and `gymAdapt` to `workoutArb`)
- `packages/core/src/schema/schema.test.ts` (added `mergeUnitOf` assertions for `settings.gyms` and `workouts.gymAdapt`)
- `packages/core/src/schema/registry.test.ts` (added `gymAdapt: null` checks for `parseRecord` and `applyDefaults`)
- `packages/core/src/schema/tables/tables.test.ts` (added accept/reject rules and unknown-key/default tests for `settings.gyms` and `workouts.gymAdapt`)
- `packages/core/src/sync/stamp.test.ts` (added `settings.gyms` pre-gyms default/merge tests; filled full `gymAdapt` in realistic workout size tests and updated size assertions)
- `packages/core/src/sync/merge.test.ts` (added `gymAdapt: null` to `workout` fixture)
- `docs/notes/B1d.md` (this note)

## Commands and tests run
- `. .\scripts\env.ps1; npm ci` — exited 0.
- Python chain-verification script comparing every entry of `TEMPLATE_EXERCISE_IDS` (22) and `SUBSTITUTION_CHAINS` (22) against `docs/task-specs/B1d.md`: exact match, 0 mismatches. (The B2 full catalog directory was not present in the sibling `b2-data-pipeline` worktree; real-catalog membership is verified by B2b.)
- `. .\scripts\env.ps1; npm run ci` — exited 0:
  - `format:check`: passed (`All matched files use Prettier code style!`)
  - `lint`: passed (`eslint . --max-warnings 0`)
  - `typecheck`: passed across `@castiron/server`, `@castiron/web`, `@castiron/core`, `@castiron/data`, root, and `e2e`
  - `test:coverage`: **67 test files passed, 1,707 tests passed** (0 failed)
    - Overall: Statements 95.11% (5279/5550), Branches 87.73% (3949/4501), Functions 93.48% (1047/1120), Lines 96.34% (4686/4864)
    - `packages/core/src/training/gym-fit.ts`: **100% Stmts, 100% Branches, 100% Funcs, 100% Lines**
    - `packages/core/src/training/substitution.ts`: **100% Stmts, 100% Branches, 100% Funcs, 100% Lines**
    - `packages/core/src/schema/common.ts`: **100% Stmts, 100% Branches, 100% Funcs, 100% Lines**
    - `packages/core/src/schema/tables/settings.ts`: **100% Stmts, 100% Branches, 100% Funcs, 100% Lines**
    - `packages/core/src/schema/tables/workouts.ts`: **100% Stmts, 100% Branches, 100% Funcs, 100% Lines**
  - `build` & `check:bundle`: **123.96 KB gzip** of 200.00 KB budget (76.04 KB headroom)
  - `e2e`: **75 passed** (0 failed)
  - `audit` (`--audit-level=high`): exited 0 (4 pre-existing moderate advisories in `glob`/`minimatch` via `vite-plugin-pwa`)

Tail of `npm run ci`:
```text
  ok 73 [desktop-webkit] › e2e\smoke.spec.ts:107:3 › smoke › has no axe violations (dark) (6.9s)

  75 passed (2.0m)

> castiron@0.1.0 audit
> npm audit --audit-level=high
...
4 moderate severity vulnerabilities
```

## Export → Spec section → Tests

| Export | Module | Spec section | Tests |
|---|---|---|---|
| `APPARATUS`, `Apparatus` | `schema/common.ts` | B1d §1 | `tables.test.ts` (known vs `sled`, uniqueness), `gym-fit.test.ts` |
| `GYM_EQUIPMENT`, `GymEquipment` | `schema/common.ts` | B1d §1 | `tables.test.ts` (`bodyweight` rejected, uniqueness), `gym-fit.test.ts` |
| `GYMS_MAX`, `GYM_NAME_MAX`, `DEFAULT_GYM_ID` | `schema/tables/settings.ts` | B1d §2 | `tables.test.ts`, `gym-fit.test.ts` (`activeGym`) |
| `GymProfile`, `GymSettings` | `schema/tables/settings.ts` | B1d §2 | `tables.test.ts` (10 rule rows + unknown keys + defaults), `schema.test.ts`, `stamp.test.ts`, `registry.test.ts` |
| `GymAdapt` | `schema/tables/workouts.ts` | Coordinator addendum | `tables.test.ts` (7 rule rows + path/message/unknown-key/default), `schema.test.ts`, `registry.test.ts`, `stamp.test.ts`, `merge.test.ts` |
| `GymLike`, `ExerciseRequirement`, `SubstitutionCandidate`, `CustomExerciseLike`, `MissingKit`, `GymPresetId`, `GymPreset`, `GymFromPresetOptions`, `LoadTypeGroup`, `SubstituteReason`, `SubstituteSuggestion`, `RankSubstitutesOptions` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts`, `substitution.test.ts`, `typecheck` |
| `customExerciseCandidate` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (mapping, immutability, `sharedPrimary` tier) |
| `fitsGym` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (truth table + monotonicity property) |
| `missingFor` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (truth table + canonical order + agreement with `fitsGym`) |
| `activeGym` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (`activeId`, `list[0]`, `[]`/`null`/`undefined`, fresh copy) |
| `GYM_PRESET_IDS`, `GYM_PRESETS`, `gymFromPreset`, `presetOf` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (round-trip, `bodyweight` ± `pullUpBar`, extras filtering, canonical output, `Object.hasOwn` guard) |
| `canonicalGym` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (dedupe, canonical order, unknown keys, idempotence & canonical JSON property) |
| `BARBELL_PROGRAM_REQUIREMENT`, `meetsRequirement` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (presets, partial kit, `null` gym) |
| `COMPOUND_MOVEMENT_PATTERNS`, `SUBSTITUTE_WEIGHTS`, `SUBSTITUTE_LOAD_TYPE_GROUPS`, `rankSubstitutes` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (tiers, hand-computed 95, rounding 28.33, ties `'Zercher'` < `'ab'`, limits, `includeUnavailable`, `exclude`, duplicates, 2,000-item scale, property invariants) |
| `BODYWEIGHT_REP_MIN`, `BODYWEIGHT_REP_MAX`, `bodyweightRepTarget` | `training/gym-fit.ts` | B1d §3 | `gym-fit.test.ts` (`null`, `undefined`, `5`, `10`, `20`, `NaN`) |
| `TEMPLATE_EXERCISE_IDS`, `SUBSTITUTION_CHAINS` | `training/substitution.ts` | B1d §4 | `substitution.test.ts` (22 ids, `EXERCISE_ID_RE`, `fx:` prefix, no self/duplicates, frozen, deadlift/RDL parity) |
| `SUBSTITUTE_MIN_SCORE`, `SUBSTITUTE_LEVEL_ORDER` | `training/substitution.ts` | B1d §4 | `substitution.test.ts` (min score 30 rejection, level guard, prototype keys) |
| `substituteFor` | `training/substitution.ts` | B1d §4 | `substitution.test.ts` (chain order, missing/unfit/avoid skips, ranked fallback, level guard, prototype keys, property) |
| `fitRoutineToGym` | `training/substitution.ts` | B1d §4 | `substitution.test.ts` (memo, avoid kept, unfit, unknown left alone, `null`/empty, immutability, partition property) |
| `missingChainIds`, `unreachableChainMembers` | `training/substitution.ts` | B1d §4 | `substitution.test.ts` (sorted unique missing ids, requirement-set containment incl. bodyweight & omitted `needs`) |

## Input mapping

### `CatalogExercise` (B2 `schema/catalog.ts`, plus B2b's `needs`) → `SubstitutionCandidate`
`training/` never imports `schema/catalog.ts`. `CatalogExercise` is structurally assignable to `SubstitutionCandidate` field by field:

| `SubstitutionCandidate` field | `CatalogExercise` field | Notes |
|---|---|---|
| `id: string` | `id: CatalogExerciseId` | `fx:<slug>` |
| `name: string` | `name: string` | Display name |
| `equipment: Equipment` | `equipment: Equipment` | Identical enum |
| `loadType: LoadType` | `loadType: LoadType` | Identical enum |
| `movementPattern: MovementPattern \| null` | `movementPattern: MovementPattern` | Non-null subtype |
| `primaryMuscles: readonly Muscle[]` | `primaryMuscles: Muscle[]` | Mutable array assignable to readonly |
| `secondaryMuscles: readonly Muscle[]` | `secondaryMuscles: Muscle[]` | Mutable array assignable to readonly |
| `unilateral: boolean` | `unilateral: boolean` | Identical |
| `mechanic?: string \| null \| undefined` | `mechanic: ExerciseMechanic \| null` | Subtype of `string \| null` |
| `force?: string \| null \| undefined` | `force: ExerciseForce \| null` | Subtype of `string \| null` |
| `level?: string \| null \| undefined` | `level: ExerciseLevel` | Subtype of `string` |
| `needs?: readonly Apparatus[] \| undefined` | _(B2b adds `needs: Apparatus[]`)_ | Absent on pre-B2b bundles → treated as `[]` |

### `customExercises` record → `customExerciseCandidate(id, record)`
| `SubstitutionCandidate` field | Value from `(id, record)` |
|---|---|
| `id` | `` `custom:${id}` `` |
| `name` | `record.name` |
| `equipment` | `record.equipment` |
| `loadType` | `record.loadType` |
| `movementPattern` | `null` |
| `primaryMuscles` | `[...record.muscles.primary]` (fresh copy) |
| `secondaryMuscles` | `[...record.muscles.secondary]` (fresh copy) |
| `unilateral` | `record.unilateral` |
| `mechanic`, `force`, `level` | `null` |
| `needs` | `[]` |

### `GymProfile` → `GymLike`
`GymProfile` has `{ id: Uuid, name: string, equipment: GymEquipment[], apparatus: Apparatus[] }`, which is directly assignable to `GymLike` (`{ readonly equipment: readonly GymEquipment[]; readonly apparatus: readonly Apparatus[] }`).

## Ownership exception: additive lines in B1 files
Per ARCH §2.2, `schema/common.ts`, `schema/tables/settings.ts`, and `schema/tables/workouts.ts` belong to B1.
- `packages/core/src/schema/common.ts` (+35 / -0 lines, lines 553–587): appended `APPARATUS`, `Apparatus`, `GYM_EQUIPMENT`, `GymEquipment` with breaking-change doc comments. Zero existing lines touched.
- `packages/core/src/schema/tables/settings.ts` (+57 / -0 lines): inserted 4 import lines (`APPARATUS`, `Apparatus`, `GYM_EQUIPMENT`, `GymEquipment`), `GYMS_MAX`, `GYM_NAME_MAX`, `GymProfile`, `GymSettings`, `settingsShape.gyms`, `DEFAULT_GYM_ID`, and `SETTINGS_DEFAULTS.gyms`. Zero existing lines touched.
- `packages/core/src/schema/tables/workouts.ts` (coordinator addendum, commit `fa6cdd1`): added `ROUTINE_EXERCISES_MAX` import, `GymAdapt`, `workoutShape.gymAdapt`, `defaults.gymAdapt: null`, and updated the `WORKOUT_EXERCISES_MAX` doc comment with the recomputed realistic sizes.

## Coordinator addendum: `workouts.gymAdapt`
Implemented in commit `fa6cdd1`:
- Added `GymAdapt` (`z.looseObject({ gymId: Uuid, swappedKeys: z.array(Uuid).max(ROUTINE_EXERCISES_MAX), leftOutKeys: z.array(Uuid).max(ROUTINE_EXERCISES_MAX) })`) with `superRefine` checking unique `swappedKeys`, unique `leftOutKeys`, disjointness (`['leftOutKeys', index]`, `'A slot key is either swapped or left out, not both'`), and combined cap `swappedKeys.length + leftOutKeys.length <= ROUTINE_EXERCISES_MAX` (`['leftOutKeys']`).
- Appended `gymAdapt: GymAdapt.nullable()` to `workoutShape` and `gymAdapt: null` to `workouts.defaults` (additive field, no `v` bump, its own merge unit).
- Updated `workoutArb` in `testing/arbitraries.ts`, `merge.test.ts`, `schema.test.ts`, `registry.test.ts`, `tables.test.ts`, and `stamp.test.ts`.
- **Recomputed realistic workout sizes (A1v §7)** with `gymAdapt` filled to `ROUTINE_EXERCISES_MAX` (15 `swappedKeys` + 15 `leftOutKeys` + `gymId`, adding 1,311 bytes):
  - 12 slots × 6 planned sets with 500-character slot notes: **19,237 B (~19.2 kB) → 20,548 B (~20.5 kB)** (still well within `MAX_RECORD_BYTES` = 40,960 B).
  - With 200-character slot notes, max planned sets per slot for 12, 20, 30 and 40 slots: **`[20, 12, 6, 4]` → `[20, 11, 6, 4]`** (20 slots moved from 12 to 11; 12, 30 and 40 slots unchanged).
  - Updated `WORKOUT_EXERCISES_MAX` doc comment in `packages/core/src/schema/tables/workouts.ts` and assertions in `packages/core/src/sync/stamp.test.ts`.

## Decisions
- **`training/version.ts` `CALC_VERSION` unchanged (remains `2`):** no derived Dexie cache depends on `gym-fit.ts` or `substitution.ts`.
- **`rankSubstitutes` tier simplification:** when `sharesPrimary` is true and `candidate.movementPattern === target.movementPattern` (non-null), the candidate always enters `samePattern`, so the `sharedPrimary` branch simplifies cleanly to `sharesPrimary && candidate.movementPattern !== 'conditioning' && candidate.movementPattern !== 'mobility'` with identical semantics and zero dead branches.
- **`unreachableChainMembers` via `fitsGym`:** constructing each member's minimal gym (`equipment: bodyweight ? [] : [equipment]`, `apparatus: needs ?? []`) and checking `fitsGym(head, memberMinimalGym)` is mathematically equivalent to `req(head) ⊆ req(member)` and shares the single source of truth for kit fitting.
- **`Object.hasOwn` everywhere:** used for `GYM_PRESETS`, `SUBSTITUTE_LOAD_TYPE_GROUPS`, `SUBSTITUTION_CHAINS`, and `SUBSTITUTE_LEVEL_ORDER`, avoiding prototype-chain keys (`constructor`, `toString`, `__proto__`).

## Proposed ARCH additions (for coordinator / A1x)
1. **§4.8 Shared value types (`core/schema/common.ts`):**
   - `Apparatus`: `rack`, `bench`, `pullUpBar`, `dipBars` (fixed kit beyond equipment; breaking change for `settings` and catalog `format` to extend).
   - `GymEquipment`: `EQUIPMENT` without `bodyweight` (`barbell`, `ezBar`, `dumbbell`, `kettlebell`, `cable`, `machine`, `smith`, `band`, `other`; breaking change for `settings` to extend).
2. **§4.9 Synced tables:**
   - `settings`: add `gyms` `{activeId: Uuid, list: GymProfile[]}` (1–5 profiles; each `{id, name (1–40), equipment: GymEquipment[], apparatus: Apparatus[]}`; top-level merge unit; default is one profile `'Gym'` with `DEFAULT_GYM_ID` and all equipment/apparatus).
   - `workouts`: add `gymAdapt` `{gymId: Uuid, swappedKeys: Uuid[], leftOutKeys: Uuid[]} | null` (top-level merge unit, default `null`, total keys ≤ `ROUTINE_EXERCISES_MAX`, disjoint & unique). Carry the updated A1v §7 size numbers (`20.5 kB`; `20, 11, 6, 4` planned sets for 12, 20, 30, 40 slots).
3. **§2.2 Code ownership:** note B1d owns `training/gym-fit.ts` and `training/substitution.ts` and made additive edits to `schema/common.ts`, `schema/tables/settings.ts`, and `schema/tables/workouts.ts`.

## Proposed KNOWN_ISSUES entry
- **`settings.gyms` is one merge unit:** two devices editing gym profiles concurrently keep only the edit with the larger HLC (§4.6), rather than merging individual profiles. Acceptable for v1 (at most 5 profiles, rarely edited concurrently); per-profile merge or per-gym plate inventories remain post-v1 follow-ups.

## Deviations, open issues and follow-ups
- **Deviations from spec:** Two small additions to the `bodyweightRepTarget` formula (`clamp(slotMin ?? 8, 8, 15)`), both approved by the coordinator during review fix round 1:
  1. `slotMin` is rounded to the nearest whole rep (`Math.round`), because rep targets are integers (`RepRange` uses `z.int()`).
  2. `NaN` reads as the default `BODYWEIGHT_REP_MIN` (`8`), while `+Infinity` clamps to `15` and `-Infinity` clamps to `8`.
- **Open issues:** None. Real-catalog verification of `TEMPLATE_EXERCISE_IDS` and `SUBSTITUTION_CHAINS` (via `missingChainIds` and `unreachableChainMembers`) is deferred to B2b by design, as the full 900-exercise bundle is built there.
- **Recommended follow-ups:**
  - **B2b:** add `needs` to `CatalogExercise`, add compile-time assignability test `CatalogExercise → SubstitutionCandidate`, and fail the data build if `missingChainIds` or `unreachableChainMembers` is non-empty.
  - **B4a merge:** add `gymAdapt: null` to any B4a seed helpers in `apps/web` that construct full workout records (per coordinator addendum).
  - **B6a / B6b-1 / B6b-2:** consume `gym-fit.ts`, `substitution.ts`, `settings.gyms`, and `workouts.gymAdapt` directly from `@castiron/core`.

## Review fixes
Addressed the three coordinator-selected items from `docs/notes/B1d-review.md` (`04631b4`) in commit `b85a202` (`fix(core): B1d review fixes - bodyweightRepTarget infinities, total activeGym, gymFromPreset doc`):
1. **Issue 1 (`bodyweightRepTarget`):** kept `Math.round` and `NaN` → `8`, fixed infinities to clamp (`+Infinity` → `15–15`, `-Infinity` → `8–15`), updated doc comment, and added tests for `Infinity`, `-Infinity`, `NaN`, `8.5`, `14.4`, and `14.6` alongside `null`, `undefined`, `5`, `10`, and `20`.
2. **Issue 2 (`activeGym`):** made `activeGym` total for corrupt objects missing `list` using `gyms?.list?.find(...)` and `gyms?.list?.[0]`, and added a test passing `{ activeId: 'x' }` cast through `unknown`.
3. **Issue 3 (`gymFromPreset`):** documented in its JSDoc that it throws `RangeError` for an unknown preset id (already covered by `gym-fit.test.ts`).

**CI result (`$env:E2E_PORT = 4970; npm run ci`):** `CI EXIT: 0` — `format:check`, `lint`, `typecheck`, `test:coverage` (67 files, 1,707 tests passed; 100% lines & 100% branches on `gym-fit.ts` and `substitution.ts`; overall 96.34% lines), `build`, `check:bundle` (123.96 KB gzip / 200 KB), `e2e` (75 passed), `audit` (0 high/critical).
