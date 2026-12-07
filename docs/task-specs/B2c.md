# B2c — Data pipeline: bodyweight substitutes and catalog fixes

Common rules: `docs/task-specs/_build-common.md` (read it first).
- Model: set by the coordinator at dispatch (`docs/MODEL_ROUTING.md`); the reviewer is from another model family.
- Worktree: your own child worktree of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules` or the gitignored
  dataset cache: copy the whole `tools/data/.cache/` folder (about 485 MB) from a worktree whose copy has the files,
  such as B2b's `b2b-apparatus` or B2's `b2-data-pipeline`, both in
  `C:\Users\kav1n\orca\workspaces\fitnessAppAttempt\`. Copying only reads them; never write to another worktree.
  The build checks each file against its SHA-256 in `tools/data/sources.json`.
- Depends on: **B2b, B1d and B2 merged** into the integration branch, and **A1x merged** (it amends
  `docs/ARCHITECTURE.md`, which Deliverable 5 edits). Don't start before all four are. B6b-1 (the plan maker) reads
  the substitution preview this task changes, so B2c should merge before B6b-1 starts.
- Area: `tools/data`, `SUBSTITUTION_CHAINS` and three ARCH sections. PRD story: **PG-8** (B2b's ON-3 and TR-8 links
  still apply).

## Goal
B2b made gym profiles and substitution work on the real catalog. Its preview (22 template exercises × 5 gyms,
`substitutionPreview` in `tools/data/reports/exercises.json`) still has **15 empty cells (`–`, `null`) across 10
template exercises**, all at the `bodyweight` and `bodyweightPullUpBar` gyms. B2b's note says "10 cells"; it counts
the exercises. An empty cell means the plan maker leaves that slot out of the routine. B2c:
- **Fills each gap that has a genuine, safe, common substitute** with a new Castiron exercise (`fx:cs-*` addition)
  placed in `SUBSTITUTION_CHAINS`, and writes down why every remaining gap stays empty.
- **Reclassifies** `equipment: 'other'` exercises done with body weight alone on a pull-up bar or dip bars as
  `bodyweight` (their `needs` stay), so they fit a bodyweight gym that has that bar.
- **Applies B2b's small follow-up fixes:** one missing rack, three equipment values, one tracking check.
- Regenerates fixtures and reports, keeps every B2b guard green, and brings `docs/ARCHITECTURE.md` up to date with
  B2b and B2c.

## Read
- `docs/task-specs/B2b.md`, `docs/notes/B2b.md` (the preview and fallback tables; "Follow-Ups & Coordinator Notes"
  §1–§2) and `docs/notes/B2b-review.md` with any B2b fix notes.
- `docs/task-specs/B1d.md`, then the merged `packages/core/src/training/substitution.ts` (`SUBSTITUTION_CHAINS` and
  its doc comment on chain order, `substituteFor`, `SUBSTITUTE_LEVEL_ORDER`, `missingChainIds`,
  `unreachableChainMembers`) and `gym-fit.ts` (`fitsGym`, `GYM_PRESETS`, `gymFromPreset`).
- `packages/core/src/schema/common.ts` (`APPARATUS`, `EQUIPMENT`, `MOVEMENT_PATTERNS`, `REST_CLASSES`, `LOAD_TYPES`,
  `TRACKING_MODES`, `MUSCLES`) and `catalog.ts` (`EXERCISE_LEVELS`, the `needs` rule).
- `tools/data/src/exercises.ts` (`inferDefaults` with its inline `isWeightedDipOrPullup` test, the additions and
  curation loaders), `needs.ts` (`NEEDS_RULES`, the instruction audit), `fixtures.ts` (`MAX_FIXTURES_TOTAL_BYTES`,
  the `select.json` schema), `substitution-report.ts` and the pinned preview in `substitution-report.test.ts`.
- Curation files in `tools/data/curation/`: `additions.csv` (columns in Deliverable 1), `exercises.csv` (partial
  rows: an empty cell keeps the inferred value) and `needs.csv` (`id,needs,reason`; ids without `fx:`, apparatus
  joined by `|`, a non-empty reason).
- `docs/PRD.md` §6.7 PG-8; `docs/research/science.md` §10 (progression and increments) and §11 (volume, recovery
  and rest); `docs/DATA_LICENSES.md` §3 (free-exercise-db and the `fx:cs-*` additions).
- `docs/ARCHITECTURE.md` §2.1, §11.1 and §11.4 at your base (after A1x).
- `docs/task-specs/B6b-1.md`, "Coverage and requirements": how the plan maker uses the preview.

Function names, not line numbers. The facts below were checked on 2026-12-06 in B2b's worktree before B2b merged.
If the merged code differs, follow the merged code and explain each difference in your note.

## Deliverables

### 1. Bodyweight substitutes for the empty cells
"Both" means the `bodyweight` and `bodyweightPullUpBar` columns of the preview.

| Template exercise (chain head) | Level · pattern · primary | Empty at | Candidates to judge |
|---|---|---|---|
| `fx:Barbell_Shoulder_Press` | intermediate · verticalPush · shoulders | both | pike push-up |
| `fx:Dumbbell_Shoulder_Press` | intermediate · verticalPush · shoulders | both | pike push-up |
| `fx:Side_Lateral_Raise` | beginner · isolationUpper · shoulders | both | none known (below) |
| `fx:Face_Pull` | intermediate · horizontalPull · shoulders | both | prone Y-T-W raise |
| `fx:Seated_Calf_Raise` | beginner · isolationLower · calves | both | single-leg standing calf raise |
| `fx:Bent_Over_Barbell_Row` | beginner · horizontalPull · middle-back | `bodyweight` | a row without a bar |
| `fx:Seated_Cable_Rows` | beginner · horizontalPull · middle-back | `bodyweight` | a row without a bar |
| `fx:Pullups` | beginner · verticalPull · lats | `bodyweight` | a row without a bar |
| `fx:Close-Grip_Front_Lat_Pulldown` | beginner · verticalPull · lats | `bodyweight` | a row without a bar |
| `fx:Barbell_Curl` | beginner · isolationUpper · biceps | `bodyweight` | a row without a bar, or none |

A candidate fills a cell only if it passes **all five tests**:
1. **Same job.** It shares the head's primary muscle and movement pattern, or it does the job an existing member of
   that chain already does. Name the member: `fx:Chin-Up` in the row and curl chains; `fx:One-Arm_Dumbbell_Row` and
   `fx:Inverted_Row` in the pull-up chain; `fx:Band_Pull_Apart` and `fx:Reverse_Flyes` in the face-pull chain; the
   standing calf raises in the seated calf raise chain.
2. **Safe at home, alone.** A beginner can do it unsupervised: no spotter, no fall from height or onto the head, no
   joint load beyond what the head exercise puts there. It must not depend on furniture or door hardware that can
   tip, slide, swing or break (tables, chairs, a towel over a door handle): the app cannot check them.
3. **Common and documented.** At least two reputable sources describe it (r/bodyweightfitness wiki, ACE exercise
   library, NSCA, ExRx, a peer-reviewed paper). Give each URL, the access date and what it supports (form, target
   muscles, level, safety). Mark anything you could not open as unverified.
4. **Not harder than the head** by `SUBSTITUTE_LEVEL_ORDER`, and at most `intermediate`. The chain walk in
   `substituteFor` has no level guard (only the ranked fallback has one), so this test carries the guard into the
   chains.
5. **Needs nothing the gym lacks:** `equipment: 'bodyweight'` and `needs: []`. `APPARATUS` (`rack`, `bench`,
   `pullUpBar`, `dipBars`) is fixed: don't add a value. A household fixture outside it is acceptable only if
   virtually every home has one and it cannot move (a wall, the floor, a door frame, a stair step), and the
   instructions say how to use it safely. Justify each such fixture in your note, or reject the candidate.

Candidates:
- **Pike push-up** (vertical push; shoulders, triceps). Expected to fill the four shoulder-press cells.
- **Single-leg standing calf raise.** A seated raise biases the soleus, but the chain already accepts standing
  raises (`fx:Standing_Dumbbell_Calf_Raise`, `fx:Standing_Barbell_Calf_Raise`), so a standing bodyweight raise does
  the same job. Flat floor or a stair edge, one hand on a wall; `unilateral: true`.
- **Prone Y-T-W raise** (rear delts, middle and lower traps). It does the job of `fx:Band_Pull_Apart` and
  `fx:Reverse_Flyes`. If you add one combined entry, its instructions define what one rep is.
- **Side lateral raise.** `Decision (drafter):` expect this one to stay empty. The drafter knows no equipment-free
  lateral-deltoid isolation that passes test 1, and a pike push-up is a vertical press. Upstream
  `fx:Kneeling_Arm_Drill` lists `shoulders` as its primary muscle: read it before you rule it in or out.
- **The five pulling cells at `bodyweight` (no bar).** Judge a doorframe row, a towel row and an under-table row,
  plus any other candidate you find, safety first. `Decision (drafter):` the drafter expects under-table rows and
  towel rows on a door to fail test 2, and prone floor "pulldowns" or self-resisted towel pulls to fail test 1
  (too little load for the back), which leaves the doorframe row as the one candidate worth judging; the decision
  is yours. For `fx:Barbell_Curl` a row can qualify only through test 1's precedent (`fx:Chin-Up` already ends that
  chain). If nothing passes, the five cells stay empty.

Every cell that stays empty gets a one-line reason in your note. The plan maker lists left-out slots, so an empty
cell is an honest result; an unsafe or wrong substitute is not.

**Additions.** Each accepted exercise is one new row in `tools/data/curation/additions.csv`, with id `fx:cs-<slug>`.
Columns: `slug, name, aliases, equipment, loadType, trackingMode, movementPattern, primaryMuscles,
secondaryMuscles, unilateral, anchor, kx, restClass, defaultIncrementKg, defaultIncrementLb, bodyweightFraction,
level, mechanic, force, instructions`.
- Slugs (`Decision (drafter):`): `pike-push-up`, `single-leg-calf-raise`, `prone-y-t-w-raise` and, if accepted,
  `doorframe-row`. The loader validates them.
- `equipment` is `bodyweight` and the built `needs` must be `[]`. If a `NEEDS_RULES` rule fires on a name or the
  instructions, reword; a `needs.csv` row that adds an apparatus would fail test 5.
- `loadType`, `trackingMode`, `restClass`, `defaultIncrementKg`, `defaultIncrementLb` and `bodyweightFraction` take
  the values `inferDefaults` gives an upstream exercise with the same name, equipment, mechanic, force and primary
  muscles. On 2026-12-06 that was `none` and `reps` with increments `0`, and a fraction of `0.65` for names that
  contain "push-up" (so the pike push-up gets `0.65`), else `0`; bodyweight `none`/`reps` exercises such as
  `fx:Pushups` and `fx:Single_Leg_Glute_Bridge` had `restClass` `highRep`. Check the merged code; any other value
  needs a cited reason.
- `anchor` and `kx` stay empty (no Strength Score anchor). `level`, `mechanic`, `force`, `unilateral` and the
  muscles come from your sources, within test 4 and the `MUSCLES` enum.
- `aliases`: common names, lower case, joined by `|`; none may equal another exercise's name or alias (check it with
  a script).
- `instructions`: **original text written for Castiron**, in the style of the existing additions: one to three
  sentences covering the setup, the movement and one safety cue. Never copy or closely paraphrase a source, and put
  no URL or source name in the text. They must pass the instruction audit with 0 unresolved hits.

**Chains.**
- Append each new exercise to the end of the chain of every head whose empty cell it fills, after every member that
  needs a pull-up bar or dip bars, so no non-empty pick in B2b's preview changes. `Decision (drafter):` add it to no
  other chain; this keeps the diff reviewable.
- Update the `SUBSTITUTION_CHAINS` doc comment only where its text stops being true (it says `fx:Chin-Up` ends both
  row chains).
- Don't change `substituteFor`, `rankSubstitutes`, `fitsGym`, `SUBSTITUTE_MIN_SCORE`, `SUBSTITUTE_LEVEL_ORDER`,
  `TEMPLATE_EXERCISE_IDS` or the order of existing members.
- `substituteFor` must pick each new member with reason `chain` at the cells it fills. `missingChainIds` and
  `unreachableChainMembers` stay empty.

### 2. Bar and dip-bar exercises: `other` → `bodyweight`
Candidates from B2b's note and a scan of the upstream `other` exercises on 2026-12-06:
- On a pull-up bar: `fx:Bodyweight_Mid_Row`, `fx:Gironda_Sternum_Chins`, `fx:Kipping_Muscle_Up`,
  `fx:Mixed_Grip_Chin`, `fx:Muscle_Up`, `fx:One_Arm_Chin-Up`, `fx:One_Handed_Hang` (`mobility`),
  `fx:Rocky_Pull-Ups_Pulldowns`, `fx:Side_To_Side_Chins`.
- On dip bars: `fx:Parallel_Bar_Dip`.
- Excluded: `fx:Weighted_Pull_Ups` (dip belt), `fx:Weighted_Bench_Dip` (plates), `fx:Ring_Dips` (rings),
  `fx:Suspended_Row` and `fx:Inverted_Row_with_Straps` (straps).
- Already done: `fx:Dips_-_Chest_Version` (`exercises.csv`, B2); `fx:Band_Assisted_Pull-Up` (`band`) and
  `fx:Knee_Hip_Raise_On_Parallel_Bars` (B2b).

Do:
- Re-derive the list with a script from your base build: every exercise with `equipment` `other` whose `needs`
  contain `pullUpBar` or `dipBars`, plus every `other` exercise whose upstream instructions mention a pull-up or
  chin-up bar, parallel bars or dip bars. Read each one's full upstream instructions. Reclassify only exercises done
  with body weight alone on that bar. Exclude weighted variants (dip belt, plates, vest), rings, straps and anything
  the instructions say needs more; read `fx:Rocky_Pull-Ups_Pulldowns` to the end, since its name says "pulldowns".
- Each reclassified id gets a partial `exercises.csv` row (the id and `equipment` `bodyweight`; empty cells keep
  the inferred values), as in B2b's Deliverable 5. Its `needs` stay as B2b set them; check them after the change.
- **Tracking fields.** In `inferDefaults`, a `bodyweight` exercise whose name matches the inline
  `isWeightedDipOrPullup` regex (`pull-up|pullup|chin-up|dip`, singular only, `bench dip` excluded) gets `loadType`
  `bodyweight`, `trackingMode` `weightReps` and `bodyweightFraction` `1`; any other gets `none` and `reps`. After
  reclassification, `fx:One_Arm_Chin-Up` and `fx:Parallel_Bar_Dip` would get the first set, while
  `fx:Gironda_Sternum_Chins`, `fx:Side_To_Side_Chins`, `fx:Mixed_Grip_Chin` and `fx:Rocky_Pull-Ups_Pulldowns` would
  get `none`/`reps`, unlike `fx:Pullups` and `fx:Chin-Up`. `Decision (drafter):` fix it in the heuristic. Move the
  regex into a named, exported constant whose doc comment says "heuristic" and why. It also matches plural forms
  and bare `chin`/`chins` (`pull-ups`, `pullups`, `chin-ups`, `chins`, `dips`), keeps the `bench dip` exclusion and
  adds a `crunch` exclusion (Deliverable 3). Muscle-ups keep `none`/`reps` and `fx:One_Handed_Hang` keeps `time`
  unless you justify a change.
- Two traps (checked on 2026-12-06): bare `chin` also matches `fx:Chin_To_Chest_Stretch` (no upstream
  equipment, so `bodyweight`; a static stretch), which must keep `none`/`reps`, for example through a `stretch`
  exclusion; and the `bench dip` exclusion has no trailing `\b`, which is what keeps `fx:Bench_Dips` out, so keep
  it that way.
- The catalog diff must show that the heuristic changes no exercise outside this deliverable's list
  (`fx:Pullups` and `fx:Dips_-_Triceps_Version` keep their `exercises.csv` values). Justify or exclude any other.
- Record the `fallback` tables (non-fitting totals and reason counts per gym) before and after. A reclassified
  exercise may become the ranked-fallback pick (reason `fallback`) of a preview cell that was `–`; this can happen
  only at `bodyweightPullUpBar`, where the bar exercises start to fit. Report each such pick and judge it with tests
  1, 2 and 4 of Deliverable 1; if it fails, tell the coordinator in your note instead of changing the ranking code.

### 3. Small fixes from B2b's follow-ups
Check each against the full upstream instructions and the schema enums:
- `fx:Snatch_Balance`: `needs` `[]` → `['rack']`, as a `needs.csv` row with a reason. The instructions start with
  "the bar racked across the back of the shoulders", and a back-rack start comes from a rack, as for a back squat.
- `fx:Chair_Squat`: `equipment` `machine` → `smith`, only if the full instructions (or the upstream images)
  confirm a Smith machine; otherwise leave it and say why. Its `needs.csv` row (`Bar hooks belong to the machine`)
  stays valid either way.
- `fx:Decline_EZ_Bar_Triceps_Extension` and `fx:Close-Grip_EZ_Bar_Curl`: `equipment` `barbell` → `ezBar` (the
  instructions name an EZ bar). `inferDefaults` maps `ezBar` to `loadType` `barbell`, so expect only `equipment` to
  change; keep their `needs`.
- `fx:Gorilla_Chin_Crunch` (`core`, `none`, `reps`, fraction `0`): `Decision (drafter):` keep its tracking fields;
  it is a core exercise whose load is rarely added. Confirm its `needs` include `pullUpBar`, and that the
  Deliverable 2 heuristic excludes it.
- Equipment fixes are partial `exercises.csv` rows. Confirm that none of these exercises is a chain or template
  member (none was on 2026-12-06).

### 4. Fixtures, reports and guards
- Add each new chain member to `tools/data/fixtures/select.json` (`exerciseIds`: 139 today, maximum 160) in the
  same commit as its chain entry. Add no other id unless a test needs it, and list any you add.
- Run `npm run data:build`, then `npm run data:fixtures`, then both again: the second run must leave
  `git status --short tools/data` clean.
- Fixtures stay under `MAX_FIXTURES_TOTAL_BYTES` (1,000,000 B; 899,485 B after B2b, about 1.1 KB per fixture
  exercise).
- Update the pinned preview in `substitution-report.test.ts`: only cells that were `–` may change. Update every
  other pinned number your change moves (catalog and additions counts, fixture exercise count, apparatus counts,
  fallback numbers) and list each old → new in your note.
- B2b's guards stay green: 0 unresolved instruction-audit hits, 0 missing template or chain ids, 0 unreachable chain
  members.
- Commit the regenerated `tools/data/reports/*.json` and `tools/data/fixtures/`, never `apps/web/public/data/`.

### 5. `docs/ARCHITECTURE.md`
This is an exception to `_build-common.md`, which keeps workers out of ARCHITECTURE: the coordinator assigns these
edits to B2c. Re-read the three sections at your base (A1x has amended ARCH) and change only:
- **§2.1 Import rules:** `tools/data` may also import `@castiron/core/training` (`SUBSTITUTION_CHAINS`,
  `TEMPLATE_EXERCISE_IDS`, `missingChainIds`, `unreachableChainMembers`, `fitsGym`, `gymFromPreset`,
  `rankSubstitutes`, `substituteFor`).
- **§11.1 Scripts and rules:** `select.json` holds every template and chain id (`exerciseIds` up to 160);
  `data:exercises` and `data:fixtures` fail on a missing template or chain id, an unreachable chain member or an
  unresolved instruction-audit hit; reports and fixtures are written as Prettier-formatted JSON
  (`canonicalPrettierJson`); the report has `substitutionPreview` and `fallback` sections.
- **§11.4 Exercises:** `needs: Apparatus[]` on `CatalogExercise` (default `[]` when absent, no duplicates, canonical
  `APPARATUS` order, from `NEEDS_RULES` plus `curation/needs.csv`; bundle `format` stays 1). B2c's rules: an
  exercise done with body weight alone on a pull-up bar or dip bars is `bodyweight` plus `needs`; the
  weighted-bodyweight name heuristic; bodyweight substitutes are `fx:cs-*` additions.
- If A1x already says some of this, don't repeat it. If ARCH text disagrees with the merged code outside these
  sections, report it in your note instead of editing.

### 6. Hand-off note `docs/notes/B2c.md`
Follow `_build-common.md`, plus:
- **Catalog diff.** Before your first change, build at your base and save the built exercises bundle (the file
  `apps/web/public/data/manifest.json` names) outside the repo, for example `$env:TEMP\b2c\base-exercises.json`.
  Record its path and SHA-256; the hash must equal the output SHA-256 in your base's
  `tools/data/reports/exercises.json`. Keep the file for the reviewer. After your last change, build again. A script
  kept outside the repo (paste it in the note) compares the two bundles by id and prints the added ids with all
  fields, the removed ids (expect none) and, for each changed id, every changed field old → new. Paste its output.
  Every line must trace to Deliverable 1, 2 or 3.
- **Preview.** The new 22 × 5 table with each changed cell marked, and the reason for each cell that stays `–`.
- **Sources.** For each new exercise and each rejected candidate: the sources (publisher, URL, access date), what
  each supports, and a sentence confirming that the instructions are your own wording.
- **Counts**, old → new: catalog and additions counts, `select.json` ids, fixture bytes, apparatus counts, fallback
  totals and reason counts per gym, audit hits.
- **Reclassification.** Every id with before and after `equipment`, `needs`, `loadType`, `trackingMode`,
  `bodyweightFraction`, `restClass` and increments; every excluded id with its reason.
- **Decisions:** each `Decision (drafter)` you kept or changed and why; the ARCH text you changed; open issues and
  follow-ups.

## Rules
- **Pure and deterministic,** as in B2b: no `Date`, randomness or I/O in transforms, inputs never mutated, and two
  builds from the same inputs give the same bytes.
- Look up rows, overrides and chains with a `Map` or `Object.hasOwn`, never with `in` or plain indexing.
- **Heuristics are named, exported constants** whose doc comments say "heuristic" and why.
- **Safety over coverage.** If you are unsure that a movement is safe for a beginner training alone, leave the cell
  empty and say why.
- The schema, `APPARATUS` and the enums don't change. No new dependency.
- **Ownership.** `packages/core/src/training/**` is B1d's. For B2c the coordinator allows edits to the
  `SUBSTITUTION_CHAINS` entries and doc comment and to the two tests under Allowed paths, nothing else there.
- **Commits**, one each, in this order, so the coordinator can strike a part by reverting its commit:
  1. `feat(data): add bodyweight substitutes to the catalog and chains`: the `additions.csv` rows, the chain
     entries, the `select.json` ids and their tests.
  2. `fix(data): reclassify bar and dip-bar exercises as bodyweight`: the `exercises.csv` rows, the heuristic
     constant and their tests.
  3. `fix(data): apply B2b follow-up overrides`: the Deliverable 3 rows and their tests.
  4. `chore(data): regenerate fixtures and reports`: the regenerated files, the pinned preview and counts.
  5. `docs: update ARCHITECTURE for B2b and B2c and add the B2c note`.

  Every commit typechecks; `npm run ci` is green at the final commit.

## Tests
Offline, from committed fixtures, committed curation files and small inline samples only; never from `.cache/`.
Titles carry `[PG-8]`.
- **Filled cells:** `substituteFor` returns each new member with reason `chain` at every cell it fills (the pinned
  preview covers this; add one direct case per new member).
- **Empty cells:** `substituteFor` returns `null` for each cell that stays empty.
- **Additions:** each parses, has `equipment` `bodyweight` and `needs` `[]`, a level no harder than every head it
  serves, and the declared pattern and muscles.
- **Heuristic:** each plural form and bare `chin`/`chins` matches, the singular forms still match, the names of
  `fx:Bench_Dips`, `fx:Gorilla_Chin_Crunch` and `fx:Chin_To_Chest_Stretch` don't, and equipment other than
  `bodyweight` is unaffected.
- **Reclassification:** a partial row turns `other` into `bodyweight`; the exercise fits a bodyweight gym with its
  apparatus and not one without it.
- **Overrides:** the committed rows give `needs: ['rack']` for `fx:Snatch_Balance`, `ezBar` for the EZ-bar pair,
  and `smith` for `fx:Chair_Squat` if you changed it.
- B2's and B2b's tests keep passing, including the guards, determinism (build the fixtures twice and compare bytes)
  and the fixture-subset property.

## Acceptance
- `$env:E2E_PORT = 4930; npm run ci` is green at your final commit on a clean clone without network access to the
  datasets.
- `npm run data:build` and `npm run data:fixtures` complete from the copied cache, and a rerun gives zero diff.
- The preview changes only in cells that were `–`; each filled cell is a new member picked with reason `chain` (or a
  `fallback` pick reported under Deliverable 2); each remaining `–` has a reason in the note.
- 0 unresolved audit hits, 0 missing or unreachable chain or template ids, fixtures under 1,000,000 B, and no
  committed file larger than 1 MB.
- `docs/notes/B2c.md` is committed.

## Hand-off
Follow `_build-common.md`; your note holds Deliverable 6 and anything in this spec you changed or could not do, and
why.

## Allowed paths
- `tools/data/curation/`: new rows in `additions.csv`; rows in `exercises.csv` and `needs.csv`.
- `tools/data/src/exercises.ts` (the weighted-bodyweight heuristic only) and the tests `pipeline.test.ts`,
  `needs.test.ts` and `substitution-report.test.ts`.
- `tools/data/fixtures/` (`select.json` and the regenerated files) and `tools/data/reports/` (regenerated).
- `packages/core/src/training/substitution.ts` (`SUBSTITUTION_CHAINS` entries and doc comment only),
  `substitution.test.ts` and `substitution-catalog.test.ts`.
- `docs/ARCHITECTURE.md` §2.1, §11.1 and §11.4 only.
- `docs/DATA_LICENSES.md` only if a line becomes untrue. Its §3 table row and curation line already cover every
  `fx:cs-*` addition (CC0 1.0 / The Unlicense), so expect no change.
- `docs/notes/B2c.md`.

Forbidden: `apps/**`, `packages/core/src/schema/**`, any other `packages/**` file, ADRs, `docs/PRD.md`,
coordinator-owned docs, UI, `package.json` and `package-lock.json`.
