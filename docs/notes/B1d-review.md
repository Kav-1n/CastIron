VERDICT: PASS

# B1d review (gym profiles, exercise substitution, `workouts.gymAdapt`)

Reviewer: independent worker, task_9ad39174204e. Branch `Kav1n/b1d-gym-fit`, HEAD e43e103, BASE d4ca7ff.
Reviewed commits: 9965880 (gym profiles, gym-fit helpers, substitution), fa6cdd1 (workouts.gymAdapt), e43e103 (note).
Spec: `docs/task-specs/reviews/B1d-review.md`, `docs/task-specs/B1d.md`, plus the gymAdapt addendum text.
Nothing was changed except this file. Scratch scripts lived in the OS temp dir, outside the repo.

## CI

`$env:E2E_PORT = 4960; npm run ci` -> **exit 0** (first run, no port collision).

- format:check, lint, typecheck (all workspaces incl. `@castiron/web`): pass.
- test:coverage: 67 files / 1707 tests pass. Overall lines 96.34 %.
- `packages/core/src/training/gym-fit.ts`: 100 % statements / branches / functions / lines.
- `packages/core/src/training/substitution.ts`: 100 % statements / branches / functions / lines.
- build + check:bundle: initial route 123.96 KB gzip (budget 200 KB).
- e2e: 75 passed. audit (`--audit-level=high`): passes; 4 moderate (minimatch via workbox-build), pre-existing.

## Issues (most severe first)

No blockers and no majors.

1. **minor** `packages/core/src/training/gym-fit.ts:461-468` (`bodyweightRepTarget`) differs from the spec formula
   `clamp(slotMin ?? 8, 8, 15)` and the author note says "Deviations: None".
   It adds `Math.round` (8.5 -> 9, 14.6 -> 15) and maps every non-finite input (NaN, +/-Infinity) to the default 8;
   the spec formula gives Infinity -> 15. Only NaN -> 8 is covered by a test.
   Fix: either match the spec literally, or keep the rounding and record it as a deviation in `docs/notes/B1d.md`
   plus a test for Infinity and a fractional value. Impact is tiny (rep targets are integers in practice).
2. **nit** `gym-fit.ts:269-274` `activeGym` is total for `null`/`undefined`/empty list as specified, but throws a
   TypeError for `{ activeId }` with no `list`. The type forbids it; `gyms?.list?.` would make it total.
3. **nit** `gymFromPreset` throws `RangeError` for an unknown preset id. Reasonable, but not in the spec; mention it in
   the doc comment.
4. **nit** The doc comments for `COMPOUND_MOVEMENT_PATTERNS` and the load-type groups say "tuned by hand on the v1
   catalog" (copied from the spec). They are heuristics; the exports are named and labelled as estimates, so fine.
5. **nit** Property generators: muscles come from `shuffledSubarray(MUSCLES, {1..2})` over about 17 muscles, so
   shared-primary hits are rare; `substituteFor`/`fitRoutineToGym` properties use `fx:Rand_*` ids, so curated chains are
   only exercised by unit tests. The stamp realistic-size test fills `gymAdapt` with keys that are not real slot keys
   (irrelevant for size). None of this affects the result; a higher shared-muscle rate would strengthen the properties.
6. **nit** `packages/core/src/sync/merge.test.ts:528` has a test-local `ROUTINE_1 = '...0301'` equal to
   `DEFAULT_GYM_ID`. Harmless (different tables), only worth knowing when grepping.

## Missing deliverables

None found. All files, exports and signatures in `docs/task-specs/B1d.md` are present, plus the addendum
(`GymAdapt` schema, `workouts.gymAdapt` field, size-doc update, tests, note section 6).

## Addendum check (`workouts.gymAdapt`)

- Schema: `gymId` required; `swapped` and `leftOut` each at most 15 entries (30 total = `ROUTINE_EXERCISES_MAX`);
  overlap between swapped keys and leftOut rejected; missing `gymId` rejected. Checked with a script:
  15+15 ok, 16+15 rejected, 31+0 rejected, 30+0 ok, overlap rejected.
- Additive diff: `workouts.ts` +43/-3. The three removed lines are exactly the `WORKOUT_EXERCISES_MAX` doc-comment
  lines the addendum told the author to update. `common.ts` +35/-0, `settings.ts` +57/-0, `index.ts` +2.
- Size numbers, verified against what the test measures:
  - `stamp.test.ts` builds a workout with a full `gymAdapt` (15 swapped + 15 left-out keys + `gymId`) and asserts
    `20_548` bytes for the A1v section 7 realistic workout and `[20, 11, 6, 4]` max planned sets for 12/20/30/40 slots.
    CI passes, so both numbers match the test. The delta from 19,237 B (+1,311 B) is plausible (about 1,262 B of JSON
    plus one `fieldHlc` entry).
  - The `WORKOUT_EXERCISES_MAX` doc comment says "full gymAdapt (30 keys) ... about 20.5 kB ... 20, 11, 6 and 4": consistent.
- **K17** in `docs/KNOWN_ISSUES.md` ("40 slots with 2 planned sets fit, and so do 20 slots with 11 each; 20 x 20 does
  not") **still matches**. 11 is now the exact maximum for 20 slots; 40 x 2 still fits (40 slots fit 4). K17 does not
  claim 12 fits. Optional: reword to "at most 11".

## Checked and fine

- Independent re-implementation of `rankSubstitutes` over 400 random rounds (tiers, weights, load groups, rounding,
  order, duplicate ids, `exclude`, `minScore`, `limit` incl. 0/-1/NaN/2.7/Infinity/0.5, `includeUnavailable`, null gym):
  0 mismatches; shuffle invariance holds. Spec example bench barbell vs dumbbell = 95. Isolation without shared primary
  excluded; conditioning candidate only when the target is conditioning; custom exercises get shared-primary only.
- `SUBSTITUTION_CHAINS` (22 heads, order, members) and `TEMPLATE_EXERCISE_IDS` (22, order) parsed from the spec text
  and compared: exact match; id regex ok, no self-members, no duplicates, all frozen.
- Schema: gym profile / settings rules (0/1/5/6 profiles, duplicate ids, missing activeId, duplicate equipment or
  apparatus, bodyweight in equipment, name length 0/40/41, unknown keys kept). `applyDefaults('settings', ...)` returns a
  fresh default copy (not the frozen constant); mutating it does not touch `SETTINGS_DEFAULTS`.
- `DEFAULT_GYM_ID` collides with no production fixed id (0001/0002, 0101-0104, 0201).
- Purity: no `Date`, `Math.random`, `localeCompare` or `Intl` in the new modules; `Object.hasOwn` guards the lookup
  tables; imports limited to schema and `progression.ts`; no catalog import.
- Tests carry the `[PG-8]`, `[TR-8]`, `[ON-3]` rule ids and include property tests for rank invariants, `fitsGym`
  monotonicity / `missingFor` agreement, `canonicalGym` idempotence, `substituteFor`, and `fitRoutineToGym` partition.
- No code outside core reads `gyms` / `gymAdapt`.

## Unverified

- Whether every id in `SUBSTITUTION_CHAINS` / `TEMPLATE_EXERCISE_IDS` exists in the real v1 catalog:
  `apps/web/public/data` is not generated in this worktree. Defer to B2b / the catalog build.

## Coordinator follow-ups (not B1d issues)

- apps/web: CI typecheck passes in this worktree and no apps/web code here builds full workout records. Seed or
  fixture helpers that build full workout records on other branches (B4a data layer) will fail typecheck once
  `gymAdapt` is required in the parsed type; they need `gymAdapt: null` (the author already flagged this).
- Propagate the new size numbers (20,548 B; 20/11/6/4) to ARCHITECTURE and A1x docs, and the three ARCHITECTURE
  additions listed in `docs/notes/B1d.md`.
- Consider a KNOWN_ISSUES entry that `gyms` is one merge unit (whole-field last-writer-wins).
