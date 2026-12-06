# B2b-review — Independent review of task B2b (data pipeline: apparatus tags and substitution checks)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **gemini-4-carbon**; you are a different model family
on purpose. Today is 2026-12-06. The `needs` tags decide which exercises a user is told they can do at their gym, and
the substitution preview shows what the program templates become at home or with no equipment. Check the data
itself, not just the code.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b2b-apparatus` (branch
  `Kav1n/b2b-apparatus`). The author has finished and is idle.
- Base commit (the parent branch when the task started): `{BASE}`. The change under review is
  `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`.
- `node_modules` is installed. Start every shell with `. .\scripts\env.ps1` from the worktree root. Windows
  PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools. Python 3.12 (`python`) is
  available for independent checks.
- The pinned downloads are already in `tools/data/.cache/` (about 485 MB, copied from B2's worktree; the exercise
  source is `free-exercise-db-1932bd844ae8.json`). Do **not** download them again.
- Other worktrees may run Playwright at the same time. If `npm run ci` fails only because its port is in use, wait
  a few minutes and run it again, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/B2b-review.md`. Do not edit source, data, curation files, tests or
  configs, and do not commit, stash, reset, checkout or switch branches. The author applies the fixes.
- Two exceptions: `npm run data:build` rewrites the committed `tools/data/reports/*.json`, and `npm run data:fixtures`
  rewrites `tools/data/fixtures/`. After you record any difference, you may run
  `git restore tools/data/reports tools/data/fixtures` (and only those paths).
- `apps/web/public/data/` is gitignored. When you finish, delete it so the next build regenerates it from fixtures.
- Scratch scripts and outputs go in the OS temp dir, not in the repo.
- No logins, no network services that need accounts, no deploys.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md`, the task spec `docs/task-specs/B2b.md` (the contract; its
   expected numbers come from a read-only rebuild of B2's catalog) and the author's note `docs/notes/B2b.md`.
2. `docs/task-specs/B1d.md` (presets, `fitsGym`, the chains, `substituteFor`, `unreachableChainMembers`) and the
   merged `packages/core/src/training/gym-fit.ts` and `substitution.ts`.
3. `docs/PRD.md` §6.7 PG-8; `docs/ARCHITECTURE.md` §11.1, §11.4, §2.1–2.2, §4.8; `docs/research/science.md` §10–§11
   (increments and rest classes); `docs/task-specs/B2.md` and `docs/notes/B2.md` (the exercise build, curation files,
   reports and fixtures).
4. The diff. Read every changed file, tests included.

## Severity guide for data findings
- A `needs` or `equipment` value that makes an exercise **fit a gym that can't do it** (a lying press without
  `bench`, a back squat without `rack`, a machine tagged bodyweight) is **major**: the app tells a user to do
  something they can't. Several of them, or one in a template or chain exercise, is a **blocker**.
- An extra apparatus that hides a doable exercise is **minor**, unless it changes the substitution preview.
- A count that differs from the spec without an explanation in the note is **minor**; an unexplained difference in
  the preview is **major**.

## Do
1. Run `npm run ci` once and record the result (tail of the output). If it fails, say exactly where. Record the line
   coverage of `tools/data/src/needs.ts` and `tools/data/src/substitution-report.ts` (the spec aims for ≥ 90 %).
2. **Deliverables.** Check every item of Deliverables 1–9: present, complete, behaving as specified. List anything
   missing.
3. **Full build and determinism.** Run `npm run data:build` once from the cache, then `npm run data:fixtures`.
   - Every output filename, SHA-256 and count must match the committed reports, and the regenerated fixtures must be
     byte-identical to the committed ones (`git status --short tools/data`). Any difference means the build is not
     reproducible: a **blocker**. Then restore (Hard rules).
   - Keep the built exercises bundle (the file `apps/web/public/data/manifest.json` names) for the checks below.
4. **`needs`, independently.** Write your own Python re-implementation of the 15 rules of Deliverable 2 (the match
   text, the regexes, the exclusions, the union in `APPARATUS` order) and run it on the built bundle. Do not reuse
   the pipeline's code.
   - Every exercise without a `needs.csv` row must get your result. List each disagreement.
   - Rule hits and apparatus counts against the spec's tables (rack 76, bench 136, pullUpBar 18, dipBars 4, none
     686; B1 45 … D2 2), after the `needs.csv` changes. The author's note must explain every difference.
   - The seed rows of Deliverable 3 are all present with the spec's values, or the note says which changed and why.
5. **Instruction audit.** Re-implement the keyword table and the phrases deleted before the rack test, over the
   upstream instructions in the cached free-exercise-db file (skip `mobility`).
   - Count the hits as they were before triage (the spec expects 84 on 81 exercises: rack 32, bench 48, pullUpBar 4,
     dipBars 0). Confirm that every hit now has a `needs.csv` row, and that the build fails when one is missing (a
     test, or the audit function run on a copy of the data in the temp dir).
   - Read the instructions for every row that confirms a result **without** the apparatus, and for at least 20 rows
     that add it. Is each decision right by the spec's triage cases (a bar taken from a rack, lying or sitting on a
     bench, hanging from a bar; a step, chair, floor or door frame works; kit that belongs to a machine or a Smith
     machine)? Does the reason say which case it is?
   - `needs.csv` format: the header, required reasons with no commas, `APPARATUS` order, no duplicate ids. The
     loader's failures (unknown id, unknown or repeated apparatus, duplicate id, empty reason) each name the row.
   - **Spot check:** your own seeded sample of 40 exercises, with a different seed from the author's (give yours).
     Read each one's instructions and compare them with its `needs`.
6. **Equipment and pattern fixes.** The spec lists every expected change: 5 equipment fixes (Deliverable 5), 23
   exercises from parts (a) and (b) of Deliverable 6, 12 overrides in part (c), and the `byMovementPattern` table.
   - Build a full field diff between B2's catalog and this branch's, by script: every exercise, every field. One way
     that stays read-only on the repo: `git archive --format=zip -o $env:TEMP\b2b-base.zip {BASE}`, expand it in the
     temp dir, link `node_modules` and `tools/data/.cache` into it (`New-Item -ItemType Junction`), run
     `npm run data:exercises` there, and compare the two exercises bundles in Python. If that fails, say why, compare
     against the spec's tables only, and mark the full diff **unverified**.
   - Exactly the listed exercises change `equipment` or `movementPattern`. Each pattern override also sets the
     `restClass` and increments `inferDefaults` gives for the new pattern. The derived `restClass` and increment
     changes from parts (a) and (b) agree with science.md §10–§11. Nothing else changes except the new `needs`.
   - No catalog refinement rejects `machine` with load type `bodyweight` (the two assisted machines).
   - Compare your diff with the author's field diff in the note.
7. **Chain and template guards.** Independently (Python, from the bundle and the chains in the merged
   `substitution.ts`): all 108 distinct chain and template ids exist, and no chain member is unreachable (its
   requirement set, i.e. its equipment (none for `bodyweight`) plus its `needs`, contains its head's). Confirm that
   the guard runs inside `buildExercises`, checks `TEMPLATE_EXERCISE_IDS` explicitly and lists every offending id.
   The chains and the check are B1d's and unchanged:
   `git diff {BASE}...HEAD -- packages/core/src/training` adds only `substitution-catalog.test.ts`.
8. **Fixtures.**
   - `select.json` gained every missing chain and template id (the spec expects 71; the note lists them), and the
     `exerciseIds` maximum is 160.
   - The fixtures folder totals under 1,000,000 B (record the number).
   - Only `fixtures/exercises.json` and `select.json` changed (`git diff --stat {BASE}...HEAD -- tools/data/fixtures`).
   - Every fixture exercise equals its full-build record byte for byte (compare with your built bundle), and B2's
     coverage checks are intact.
   - `buildFixtures` fails when `select.json` lacks a chain id.
9. **Reports.**
   - `substitution-report.ts` is pure and deterministic, and the build report gains exactly the keys of
     Deliverable 9, sorted like the rest.
   - Recompute the substitution preview yourself: walk each chain in order and take the first member that fits.
     For the `–` cells, call `rankSubstitutes` through a scratch Node script in the temp dir (Node runs `.ts`
     directly, as `tools/data` does) and confirm that no candidate reaches `SUBSTITUTE_MIN_SCORE` within the level
     guard. Do all 22 × 5 cells, or at least 30 including every `–` cell and every chain pick. Your table must equal
     the report and the pinned test, and those must equal the spec's table unless the note explains each difference.
   - `fallback`: the reason counts add up to each gym's non-fitting total; the histogram buckets follow the spec's
     edges; the 20 lowest picks are in ascending order. Compare every number with the spec's tables and read the
     author's explanation of the differences (triage moves them a little; a large change needs a reason).
10. **Schema and core.**
    - `needs: z.array(Apparatus).default([])`, the duplicate and canonical-order rule, `format` still `1`, and the
      `catalog.test.ts` cases. A bundle without `needs` still parses.
    - `substitution-catalog.test.ts` would fail type-checking if a catalog field stopped matching
      `SubstitutionCandidate`. Reason about it from the types; you may confirm it in the temp dir.
11. **Rules.**
    - No `Date`, randomness or I/O in the new pure modules; inputs never mutated.
    - `Map` or `Object.hasOwn` for row, override and chain lookups. Try an `fx:constructor` row against the
      `needs.csv` loader in the temp dir.
    - The heuristics are named, exported constants documented as heuristics: `NEEDS_RULES`, the audit keywords, the
      phrases deleted before the rack test, the pattern regexes.
    - The `@castiron/core/training` import passes lint, and the note flags it for ARCH §2.1.
12. **Commits.** One commit each for the schema; the rules, `needs.csv` and the audit; Deliverable 5; each part of
    Deliverable 6; the guards and fixtures; the reports. For Deliverable 5 and each part of 6, say what else a revert
    would need (regenerated reports and fixtures, the pinned preview, `needs.csv` rows that rely on it), so the
    coordinator knows the cost of striking it.
13. **Repo hygiene and licences.** No committed file is over 1 MB. No raw dataset, `.cache` or `public/data` is
    committed. `package-lock.json` is unchanged. Tests never read `.cache` or the network. `docs/DATA_LICENSES.md`
    and the free-exercise-db attribution are unchanged, and no image or video paths reach the output.
14. **Integration readiness.** Run `git merge-tree --write-tree HEAD Kav1n/feat-fitness-nutrition-app` (read-only)
    and list conflicts.
15. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran (put the script's
    essential lines in the review).

## Output: `docs/notes/B2b-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- The `npm run ci` result, the coverage of the two new modules, and the reproducibility result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- Your counts next to the spec's and the author's: apparatus counts, rule hits, audit hits, the pattern table, the
  preview differences, the fallback tables, fixture bytes.
- Notes for the coordinator that are not B2b fixes (catalog gaps, follow-ups, ARCH items).
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 90–120 minutes (the full build alone takes a while). Then report with `worker_done`: the verdict, issue
counts by severity, and the top 3 issues in one line each.
