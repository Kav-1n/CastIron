VERDICT: FIX NEEDED

# B2b review — `needs` apparatus tags, equipment/pattern fixes, substitution checks

- Reviewer: Claude Opus (independent), 2026-12-06. Branch `Kav1n/b2b-apparatus`, HEAD `f015121`, BASE `729f6b2`.
- Spec: `docs/task-specs/reviews/B2b-review.md`, checked against `docs/task-specs/B2b.md` and the coordinator's
  dispatch brief (`b2b-dispatch.txt`).
- All scratch work lived in `%LOCALAPPDATA%\Temp\b2b-review\` (base/head/merged trees from `git archive`, Python
  checks). Nothing in the repo was edited except this file.

**Bottom line.** The B2b work itself is correct and of high quality: my independent Python re-implementations
reproduce every `needs` tag, every count, the instruction audit, the field diff, the 22 × 5 preview and all five
fallback tables exactly, and the 58-exercise spot check found no exercise that fits a gym that cannot do it. The
verdict is **FIX NEEDED** only because of issue 1: merged into the integration branch, B2b's required `needs` on
the `CatalogExercise` output type breaks `npm run typecheck` in a B4a test helper. It is a one-line fix that can be
made in the merge commit; nothing else must change before merge.

## CI, coverage, reproducibility

| Check | Result |
|---|---|
| `npm run ci` (E2E_PORT=4960), run 1 | format, lint, typecheck **pass**; `test:coverage` 1725/1727 pass, 2 fail: `apps/server/src/worker-routing.test.ts` "a missing UPC shard (cors): 404" (30 s timeout) and `apps/web/src/app/commands.test.tsx` "runs Mod+K normally while a g chord is pending…" (`findByRole` timeout). Rerun of those two files alone: 40/40 pass. |
| `npm run ci`, run 2 | format, lint, typecheck **pass**; `test:coverage` 1715/1716 pass, 1 fail: `worker-routing.test.ts` again, plus `[vitest-pool]: Failed to start forks worker` (one file never started, hence 1716 not 1727). |
| Interpretation | Both failures are load flakiness (CPU at ~100 % with several worktrees running CI) in server/web files B2b does not touch; every `tools/data` and `packages/core` test passed in both runs. CI stopped at `test:coverage`, so `build` and the Playwright e2e stage did **not** run: **unverified** (B2b changes no web code). |
| Coverage, `tools/data/src/needs.ts` | 99.35 % stmts, 94.07 % branches, 97.14 % funcs, **100 % lines** (`vitest run tools/data --coverage.enabled --coverage.include=<the two files>`, 35/35 tests pass; separate run because CI stopped before printing its table). |
| Coverage, `tools/data/src/substitution-report.ts` | 100 % stmts, 81.39 % branches, 100 % funcs, **100 % lines** (same run). |
| Reproducibility | `buildExercises` on a clean `git archive` of HEAD (cached free-exercise-db `1932bd844ae8`) → `exercises.6f6fe7558daa.json`, 900 exercises; its `reports/exercises.json` is byte-identical to the committed one, and my preview/fallback recompute from it equals its `substitutionPreview` and `fallback` keys. Every fixture exercise (139) equals its full-build record. A full `npm run data:build` (foods + UPC + exercises) in the archive tree was still in the UPC stage after 25 min on the loaded machine and was stopped, so the foods/UPC side and a from-scratch `data:fixtures` byte comparison are **unverified** (B2b does not touch foods). |

## Issues (most severe first)

### 1. major — merge semantic conflict: web typecheck fails after merging into the integration branch
- **File:line:** `apps/web/src/db/test/helpers.ts:129` on `Kav1n/feat-fitness-nutrition-app` (`399f6c2`, = B4a `d4db8bc` + docs).
- **What:** B2b makes `needs` optional on input but **required** on the `CatalogExercise` output type
  (`packages/core/src/schema/catalog.ts:236`, `z.array(Apparatus).default([])`). B4a's test helper
  `catalogExercise()` returns a `CatalogExerciseRow` (the output type) built as an object literal without `needs`.
- **Evidence:** `git merge-tree --write-tree HEAD Kav1n/feat-fitness-nutrition-app` is textually clean
  (tree `148c9726c280…`). In a temp tree of that merge, `npm run typecheck` fails with exactly one error:
  `apps/web/src/db/test/helpers.ts(129,3): error TS2322: … Property 'needs' is optional in type … but required in
  type …`. All other tsconfigs (web node/sw, server, root, e2e) pass. At runtime nothing breaks:
  `vitest run apps/web/src/db apps/web/src/catalog --maxWorkers=1` in the merged tree → 22 files, 392 tests pass
  (the loader parses through the schema, which defaults `needs`). `e2e/support/seed.ts` has no exercise data.
  `git grep` on the integration branch found no other code that builds `CatalogExercise` literals.
- **Fix:** add `needs: []` to the object returned by `catalogExercise()` in `apps/web/src/db/test/helpers.ts`
  (in the merge commit, or by rebasing B2b on the integration branch and adding it there). Re-run
  `npm run typecheck` after the merge.

### 2. minor — `Natural_Glute_Ham_Raise` reason misstates the source
- **File:line:** `tools/data/curation/needs.csv:68`.
- **What:** row confirms `needs` empty with "ankles anchor under a partner or padded roller rather than a flat
  bench". The upstream instructions say "Using the leg pad of a lat pulldown machine or a preacher bench…".
- **Evidence:** cached free-exercise-db `Natural_Glute_Ham_Raise.instructions[0]`. Equipment is `bodyweight`, so
  it fits the bodyweight presets. Doing it as a partner-anchored Nordic curl is a legitimate decision (and it is
  not in a template or chain, preview unchanged), but the reason should name the case honestly.
- **Fix:** reword the reason ("upstream uses a pulldown pad or preacher bench; a partner or any ankle anchor works
  (Nordic curl)"), or tag `bench` if the team prefers to follow the source.

### 3. minor — `Snatch_Balance` (barbell) has no `rack`
- **File:line:** no `needs.csv` row; built record `needs: []`.
- **What:** instructions start "the bar racked across the back of the shoulders"; the bar normally comes out of a
  rack. None of K1–K5 matches the name and the audit keywords do not fire on "racked across".
- **Evidence:** built bundle record + cached upstream instructions. No preset effect (every preset with a barbell
  also has a rack), so only custom gyms with a barbell and no rack would see it.
- **Fix:** add `Snatch_Balance,rack,Bar starts on the back; taken from a rack` to `needs.csv`.

### 4. minor — the build's audit guard reads curated text only; 10 upstream hits are covered by hand
- **File:line:** `tools/data/src/needs.ts` `applyNeedsAndAudit` (≈497) / `assertNoUnresolvedInstructionHits` (590).
- **What:** the spec defines the audit over the **upstream** instructions. The build runs it on the curated
  instructions (after `exercises.csv` rewrites). Over upstream text I count **94 hits on 91 exercises**
  (bench 53, rack 37, pullUpBar 4); over curated text **84 on 81** (bench 48, rack 32, pullUpBar 4), which is the
  spec's expected number. The 10 upstream-only hits (e.g. `Arnold_Dumbbell_Press`, `Barbell_Shoulder_Press`,
  `Cable_Seated_Lateral_Raise`, `Dumbbell_Flyes`, `Hack_Squat`, `Leg_Press`, …) all have `needs.csv` rows today,
  so the output is right, but a future curated rewrite could hide a new upstream hit from the guard.
- **Fix (follow-up):** run the audit on upstream instructions too (or on both), or document in `needs.ts` that the
  audit deliberately uses curated text and why the spec's 84 matches that.

### 5. nit — `parseNeedsCsv` accepts both `Id` and `fx:Id`
- **File:line:** `tools/data/src/needs.ts:438`.
- **What:** the CSV format is bare upstream ids, but an `fx:` prefix is silently stripped. Duplicates across the
  two spellings are still caught (the key is the full id) and `fx:constructor` is handled (test at
  `needs.test.ts:583–629`), so this is only format looseness.
- **Fix:** reject the prefix with a row-numbered error, or document it as accepted.

### 6. nit — three rule attributions in the author's note are wrong
- **File:line:** `docs/notes/B2b.md:127`, `:130`, `:138`.
- **What:** `Band_Assisted_Pull-Up` gets `pullUpBar` from **P1** (name matches the pull-up pattern), not P2
  ("assisted pull"); `Barbell_Step_Ups` "K1 → K3" does not describe anything (the rack comes from one rule; the row
  confirms it); `Seated_Good_Mornings` gets `rack` from **K4**, not K5. My rule-hit table matches the author's
  totals, so only the prose is off.
- **Fix:** correct the three cells.

## Missing deliverables
None. Schema + core test, 15 rules + `needs.csv` + audit, D5 (5 equipment fixes), D6 (a)(b)(c), guards in
`buildExercises` and `buildFixtures`, fixtures (`select.json` + 71 ids, max 160), `substitution-report.ts` and the
report keys, the note with field diff, preview and ARCH flag are all present.

## My counts vs the spec's and the author's

All "mine" numbers come from independent Python (`check_needs.py`, `preview.py`, `fielddiff.py`) run on the
bundle I built from a clean archive of HEAD; no pipeline code was reused except the build itself.

**Apparatus counts** (exercises carrying each apparatus; 900 total)

| | rack | bench | pullUpBar | dipBars | none |
|---|---|---|---|---|---|
| Spec (rules only, before `needs.csv` changes) | 76 | 136 | 18 | 4 | 686 |
| Mine, seed rows only | 76 | 136 | 18 | 4 | 686 |
| Mine, the 15 rules alone (no rows) | 74 | 129 | 17 | 4 | 695 |
| Mine, final bundle | **81** | **165** | **19** | **4** | **655** |
| Author (`reports/exercises.json` / note) | 81 | 165 | 19 | 4 | 655 |

**Rule hits** (mine = author = spec): B1 45, B2 38, B3 34, B4 37, B5 15, B6 3, K1 35, K2 19, K3 11, K4 9, K5 1,
P1 15, P2 2, D1 3, D2 2. Exercises without a `needs.csv` row whose bundle `needs` differs from my rules: **0**.
`needs.csv`: 115 rows (45 change the rule result, 70 confirm it; 58 of those confirm a result *without* an
apparatus the audit or name suggested). All 23 Deliverable 3 seed rows are present with the spec's values.

**Instruction audit** (`mobility` skipped, `NOT_A_RACK` phrases deleted first)

| | hits | exercises | rack | bench | pullUpBar | dipBars | without a row |
|---|---|---|---|---|---|---|---|
| Spec | 84 | 81 | 32 | 48 | 4 | 0 | — |
| Mine, curated instructions (what the build audits) | 84 | 81 | 32 | 48 | 4 | 0 | 0 |
| Mine, upstream instructions (what the spec text says) | 94 | 91 | 37 | 53 | 4 | 0 | 0 |
| Author | 84 | 81 | 32 | 48 | 4 | 0 | 0 |

See issue 4 for the 10-hit gap. The build fails on an unresolved hit (`needs.test.ts:663` "[PG-8] … fails build on
unresolved hits").

**`byMovementPattern`** (mine = author = spec's "After (c)" column)

| carry | conditioning | core | hinge | horizontalPull | horizontalPush | isolationLower | isolationUpper | lunge | mobility | squat | verticalPull | verticalPush |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 7 | 77 | 83 | 83 | 44 | 82 | 35 | 190 | 17 | 126 | 70 | 28 | 58 |

**Field diff, base `729f6b2` vs HEAD** (every exercise, every field, base bundle built from a `git archive` of
BASE): exactly **40** exercises change a field other than `needs`, matching the author's table: `movementPattern`
35, `equipment` 5, `restClass` 10, `defaultIncrement` 6. The five equipment changes are exactly Deliverable 5:
`Band_Assisted_Pull-Up` other→band, `Seated_Band_Hamstring_Curl` other→band, `Knee_Hip_Raise_On_Parallel_Bars`
other→bodyweight (+`dipBars` row), `cs-assisted-pull-up-machine` and `cs-assisted-dip-machine` bodyweight→machine.
The pattern changes are exactly the 23 ids of D6 (a)+(b) and the 12 overrides of D6 (c); every `restClass` and
increment change is the one `inferDefaults` gives for the new pattern. No other field changes. No refinement
rejects `machine` with load type `bodyweight`.

**Substitution preview** (22 templates × 5 presets = 110 cells): my chain walk equals `substitutionPreview` in `reports/exercises.json`,
the pinned test and the spec table cell for cell (**0 differences**). 108 distinct chain/template ids, 0 missing,
0 unreachable members.

**Fallback tables** (my Python re-implementation of B1d's `rankSubstitutes` / `SUBSTITUTE_MIN_SCORE` and level
guard, not a call into the TS):

| Preset | non-fitting | chain | samePattern | sharedPrimary | none (`–`) | mine = author |
|---|---|---|---|---|---|---|
| home | 387 | 8 | 357 | 19 | 3 | yes |
| dumbbells & bench | 592 | 19 | 519 | 18 | 36 | yes |
| bodyweight | 729 | 12 | 334 | 90 | 293 | yes |
| bodyweight + bar | 720 | 15 | 361 | 105 | 239 | yes |
| full gym | 0 | 0 | 0 | 0 | 0 | yes |

Reason counts add up to each total; histogram buckets are identical and on the spec's edges; the 20 lowest picks
are ascending (lowest `Power_Stairs → Dumbbell_Squat`, raw 30.625, reported 30.63 by JS rounding — the author's
explanation is right). With the seed rows only, my recompute reproduces the spec's fallback numbers exactly; the
remaining differences come from three triage rows and the author explains them correctly (note lines 343–344):
`Wind_Sprints` +`pullUpBar` (dumbbells & bench +1, bodyweight), `Flutter_Kicks` and `Seated_Leg_Tucks` +`bench`
(bodyweight presets).

**Fixtures:** `select.json` +71 ids, 0 removed; `exerciseIds` max 160 (`fixtures.ts:53`); 139 fixture exercises,
each equal to its full-build record; folder total **899,485 B** (< 1,000,000). Only `fixtures/exercises.json` and
`select.json` changed under `tools/data/fixtures`.

## Spot check (seed `random.Random(7031)`, 58 exercises)
Random sample per apparatus (rack 9, bench 10, pullUpBar 6, dipBars 4, none 12) plus targeted ids: the five D5
fixes, the band pulls, `Hyperextensions`, `Ring_Dips`, `Glute_Ham_Raise`, `Inverted_Row_with_Straps`,
`Lying_T-Bar_Row`, `Weighted_Squat`, `Deadlift_with_Bands`, palms-up wrist curls, `Reverse_Flyes`,
`Landmine_180s`, `Chair_Squat`, `Suspended_Push-Up`, `Weighted_Sissy_Squat`, `Leg_Lift`, `Bench_Jump`,
`Bench_Sprint`, `Push-Ups_With_Feet_Elevated`, `Step-up_with_Knee_Raise`, `Crunches`. I read each one's upstream
instructions (cached free-exercise-db `1932bd844ae8`) against its `needs` and `equipment`. All correct except
issues 2 and 3. The late D5 fixes are right: the assisted machines are `machine` (they no longer fit bodyweight
gyms), the band pulls are `band`, the parallel-bar raise is `bodyweight` + `dipBars`. The **images** were not
fetched or viewed: **unverified** (the instructions were unambiguous for every sampled exercise).

## Revert cost per strikeable commit
Each commit carries its own code/curation and tests, so `git revert` is clean, but every one also needs a data
regeneration (`npm run data:exercises`, `data:fixtures`, `reports/*`), which the last commit (`efa26eb`) did once
for all of them.
- **D5 `c5e2540`:** regenerate reports/fixtures; the pinned preview changes (the assisted pull-up machine and
  `Band_Assisted_Pull-Up` are in pull-up chains, `Seated_Band_Hamstring_Curl` and the parallel-bar raise in
  chains too), and the bodyweight presets would again pick an assisted **machine** — a regression, so do not strike.
  `needs.csv` rows 57 and 81 keep working without it.
- **D6a `0e46210` / D6b `c04c055` / D6c `a00de22`:** regenerate reports/fixtures and the `byMovementPattern`
  expectation; chain picks do not depend on patterns, but the fallback tables (pattern-weighted scores) and the
  pinned fallback numbers change. D6c overrides live only in `exercises.csv`. Several rules are gated on pattern, so re-check
  the rule-hit table and `needs` counts after a revert (I did not simulate the reverts).

## Notes for the coordinator (not B2b fixes)
- **Merge:** apply issue 1's one-liner in the merge commit; then run `npm run typecheck` and the web db tests.
- **ARCH §2.1:** `tools/data` now imports `@castiron/core/training` (`SUBSTITUTION_CHAINS`,
  `TEMPLATE_EXERCISE_IDS`, `missingChainIds`, `unreachableChainMembers`, `fitsGym`, `gymFromPreset`,
  `rankSubstitutes`, `substituteFor`). Lint passes; the author flags it in `docs/notes/B2b.md:388–389`. Add it to
  the allowed imports.
- **Catalog gap (follow-up):** bar/dip bodyweight exercises with upstream equipment `other`
  (`Parallel_Bar_Dip` `other` + `dipBars`, `Rocky_Pull-Ups_Pulldowns` `other` + `pullUpBar`) do not fit the
  bodyweight + bar preset although they need nothing but the bar. They hide doable exercises; no preview change.
  A future equipment pass could move such exercises to `bodyweight`.
- **CI flakiness under load:** `apps/server/src/worker-routing.test.ts` (30 s timeout) and
  `apps/web/src/app/commands.test.tsx` failed under ~100 % CPU and pass alone; worth a timeout review.
- Spec text says the audit runs over upstream instructions, but its expected numbers are curated-text numbers
  (issue 4).

## Checked and fine
- Rules: my re-implementation of the 15 rules (match text from the raw upstream id/name, regexes, exclusions,
  union in `APPARATUS` order) agrees with the bundle on every exercise without a row.
- `needs.csv`: header `id,needs,reason`, reasons required and comma-free, `APPARATUS` order, no duplicate ids; the
  loader names the row for unknown id, unknown/repeated apparatus, duplicate id and empty reason (read in
  `needs.ts:390–483` and the tests); `fx:constructor` is safe (`needs.test.ts:583–629`); lookups use `Map` /
  `Object.hasOwn`.
- Read the reasons and instructions for a dozen confirm-without rows (e.g. `Bench_Jump`, `Bench_Sprint`,
  `Push-Ups_With_Feet_Elevated`, `Step-up_with_Knee_Raise`, `Crunches`, `Leg_Lift`, `Chair_Squat` (the bar belongs
  to the machine), `Suspended_Push-Up` (door anchor), `Weighted_Sissy_Squat`) and the adds in the spot check: each
  decision follows the spec's triage cases and its reason names the case (except issue 2).
- Schema: `needs: z.array(Apparatus).default([])` with the duplicate/canonical-order refinement, `format` still
  `z.literal(1)`, `catalog.test.ts` cases present, a bundle without `needs` parses.
  `substitution-catalog.test.ts` assigns catalog records to `SubstitutionCandidate`, so a drifting field fails
  typecheck. `git diff 729f6b2...HEAD -- packages/core/src/training` adds only that test.
- Guards: `assertValidSubstitutionCatalog` runs inside `buildExercises`, checks `TEMPLATE_EXERCISE_IDS`
  explicitly and lists every missing template id, missing chain id and unreachable `head -> member`
  (`exercises.ts:636–665`); tests cover each case (`needs.test.ts:1206–1231`). `buildFixtures` fails when
  `select.json` lacks a chain or template id (`needs.test.ts:1235`). B2's fixture coverage checks are intact.
- Purity: no `Date`, randomness or I/O in `needs.ts` / `substitution-report.ts`; inputs not mutated; heuristics are
  named exported constants (`NEEDS_RULES`, `AUDIT_KEYWORDS`, `NOT_A_RACK`, the pattern regexes) documented as
  heuristics. The report is deterministic and its keys sort like the rest.
- Hygiene: no committed file > 1 MB; no `.cache`, raw dataset or `public/data` tracked; `package-lock.json` and
  `docs/DATA_LICENSES.md` unchanged; tests never read `.cache` or the network (`git grep` on test files); no image
  or video paths in the output.
- Commits: one per spec part (schema; rules + `needs.csv` + audit; D5; D6a; D6b; D6c; guards + fixtures; reports;
  note). Intermediate commits carry stale reports by design (reports regenerated once in `efa26eb`).
- Integration: `git merge-tree` against `Kav1n/feat-fitness-nutrition-app` is clean; the only semantic conflict
  is issue 1.

## Unverified
- Exercise images (not fetched).
- Full `npm run data:build` (foods/UPC) and a from-scratch `data:fixtures` byte comparison (exercises side
  verified as above).
- `npm run ci` green end to end: both runs stopped at `test:coverage` on load-flaky server/web tests, so the
  `build` and Playwright e2e stages did not run on this branch.
- `–` cells were confirmed with my Python port of `rankSubstitutes`, not by calling the TS through Node; the port
  reproduces every fallback number of the author's report exactly, which I take as equivalent.
