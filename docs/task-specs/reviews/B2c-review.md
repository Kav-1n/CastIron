# B2c-review — Independent review of task B2c (bodyweight substitutes and catalog fixes)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **{AUTHOR}**; you are a different model family on
purpose. Today is {DATE}. B2c adds equipment-free substitutes to the substitution chains, reclassifies bar and dip-bar
exercises as bodyweight and applies small catalog fixes. A user training at home with no equipment will be told to
do these exercises, so check them as a careful coach would: is each one safe, correct and written in Castiron's own
words? Check the data itself, not just the code.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b2c-bodyweight` (branch
  `Kav1n/b2c-bodyweight`). The author has finished and is idle.
- Base commit (the parent branch when the task started): `{BASE}`. The change under review is
  `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`.
- `node_modules` is installed. Start every shell with `. .\scripts\env.ps1` from the worktree root. Windows
  PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools. Python 3.12 (`python`) is
  available for independent checks.
- The pinned downloads should be in `tools/data/.cache/` (the exercise source is
  `free-exercise-db-1932bd844ae8.json`). Do **not** download them; if they are missing, stop and ask the coordinator.
- The author saved the base build's exercises bundle outside the repo; the note gives its path and SHA-256.
- Other worktrees may run Playwright at the same time. If `npm run ci` fails only because its port is in use, wait
  a few minutes and run it again, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/B2c-review.md`. Do not edit source, data, curation files, tests or
  configs, and do not commit, stash, reset, checkout or switch branches. The author applies the fixes.
- Two exceptions: `npm run data:build` rewrites the committed `tools/data/reports/*.json`, and `npm run data:fixtures`
  rewrites `tools/data/fixtures/`. After you record any difference, you may run
  `git restore tools/data/reports tools/data/fixtures` (and only those paths).
- `apps/web/public/data/` is gitignored. When you finish, delete it so the next build regenerates it from fixtures.
- Scratch scripts and outputs go in the OS temp dir (for example `$env:TEMP\b2c-review\`), not in the repo.
- You may open public web pages that need no login to check the cited sources. No logins, no network services that
  need accounts, no deploys.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md`, the task spec `docs/task-specs/B2c.md` (the contract) and the
   author's note `docs/notes/B2c.md`.
2. `docs/task-specs/B2b.md` and `docs/notes/B2b.md` (the preview and fallback tables B2c starts from, and the
   follow-ups B2c closes); `docs/task-specs/B1d.md` (presets, `fitsGym`, the chains, `substituteFor`,
   `rankSubstitutes`, `unreachableChainMembers`) and the merged `packages/core/src/training/substitution.ts`.
3. `docs/PRD.md` §6.7 PG-8; `docs/ARCHITECTURE.md` §2.1, §11.1 and §11.4 at `{BASE}` and at `HEAD`;
   `docs/research/science.md` §10–§11 (increments and rest classes); `docs/DATA_LICENSES.md` §3.
4. The diff. Read every changed file, tests included.

## Severity guide
- **Blocker:** a new exercise that is unsafe for a beginner training alone (test 2 of Deliverable 1), or that needs
  something the gym lacks (built `needs` other than `[]`, or furniture or door hardware that can move): the app would
  tell a user with no equipment to do it. Also a build that is not reproducible.
- **Major:**
  - instructions copied or closely paraphrased from a source (a run of 8 or more words shared with a cited source,
    or its sentences reworded one by one);
  - a filled cell whose pick fails any of Deliverable 1's five tests;
  - a reclassified exercise that needs more than body weight plus its `needs` (several, or one in a chain or
    template, is a **blocker**);
  - any catalog change that does not trace to Deliverable 1, 2 or 3;
  - a changed preview cell that was not `–`;
  - a heuristic match outside Deliverable 2's list that the note does not justify;
  - a false reason for a cell that stays empty.
- **Minor:** a count that differs from the spec without an explanation in the note; a safe, genuine substitute the
  author missed; a source that supports less than the note claims; an uncommon alias.
- **Nit:** wording and style.

## Do
1. Run `$env:E2E_PORT = 4935; npm run ci` once and record the result (tail of the output). If it fails, say exactly
   where.
2. **Deliverables.** Check every item of Deliverables 1–6: present, complete, behaving as specified. List anything
   missing.
3. **Full build and determinism.** Run `npm run data:build` from the cache, then `npm run data:fixtures`.
   - Every output filename, SHA-256 and count must match the committed reports, and the regenerated fixtures must be
     byte-identical to the committed ones (`git status --short tools/data`). Any difference means the build is not
     reproducible: a **blocker**. Then restore (Hard rules).
   - Keep the built exercises bundle (the file `apps/web/public/data/manifest.json` names) for the checks below.
4. **Catalog diff.**
   - Compute the SHA-256 of the base bundle the note names. It must equal the output SHA-256 in
     `git show {BASE}:tools/data/reports/exercises.json`.
   - Run the author's diff script (pasted in the note; save it in the temp dir) on the base bundle and your build.
     Its output must equal the note's.
   - Write your own Python diff by id over every field (including `needs`, `aliases` and `instructions`); it must
     agree with the author's. Every added, removed or changed id and field must trace to Deliverable 1, 2 or 3.
   - If the base bundle is missing or its hash differs, compare your build with
     `git show {BASE}:tools/data/fixtures/exercises.json` for the fixture ids, mark the full diff **unverified** and
     tell the coordinator.
5. **Each new exercise** (the `fx:cs-*` rows added to `additions.csv`):
   - **Safe:** judge test 2 yourself and check what at least two of the cited sources say about safety. A doorframe
     row, if added, must load the frame only, never the door, a handle, a towel or furniture, and its instructions
     must say how to check the frame and how to grip it.
   - **Same job:** judge test 1 at the level of the schema's `MUSCLES` enum and the movement patterns, against the
     head or the chain member the note names. Finer differences (a seated calf raise biases the soleus, a standing
     one the gastrocnemius) are coordinator notes, not issues, unless the note claims more.
   - **Accurate:** `equipment` `bodyweight` and built `needs` `[]`; `loadType`, `trackingMode`, `restClass`, the
     increments and `bodyweightFraction` equal what `inferDefaults` gives (run it with a scratch Node script in the
     temp dir, since `tools/data` runs `.ts` directly, or reason from the code); `level` no harder than every head it
     serves and at most `intermediate`; `anchor` and `kx` empty; `unilateral`, `mechanic`, `force` and the muscles
     right per the sources and valid per the enums.
   - **Original:** open at least two cited sources per exercise and copy their text into the temp dir. A short Python
     check must find no run of 8 or more words shared with the instructions; quote the longest shared run. Check for
     sentence-by-sentence paraphrase too. Mark any source you could not open **unverified**.
   - **Names:** the name is the common one, and no alias equals another exercise's name or alias (script over your
     built bundle).
   - The instructions give 0 unresolved audit hits and fire no `NEEDS_RULES` rule.
6. **Cells that stay `–`.** Judge each reason in the note. Look for a candidate the author missed (r/bodyweightfitness
   wiki, ACE, ExRx, NSCA), including upstream `fx:Kneeling_Arm_Drill` for `fx:Side_Lateral_Raise`. Safety first: an
   empty cell is an honest result; an unsafe substitute is not.
7. **Chains and preview.**
   - Each new member sits at the end of the chain of every head whose empty cell it fills, after every member that
     needs a pull-up bar or dip bars, and in no other chain. The order of existing members is unchanged.
   - `git diff {BASE}...HEAD -- packages/core/src/training` changes only `SUBSTITUTION_CHAINS` entries, their doc
     comment and the two allowed tests, and the doc comment is still true.
   - Recompute all 22 × 5 cells with a scratch Node script in the temp dir that calls `substituteFor` on your built
     bundle. Your table must equal the report's `substitutionPreview`, the pinned test in
     `tools/data/src/substitution-report.test.ts` and the note's table. Compare it with B2b's table: only `–` cells
     may change, and each new pick has reason `chain` or is a `fallback` pick reported under Deliverable 2. Judge
     tests 1, 2 and 4 yourself for each `fallback` pick.
8. **Reclassification.**
   - Re-derive the list with your own script from the base bundle and the upstream source: every `other` exercise
     whose `needs` contain `pullUpBar` or `dipBars`, plus every `other` exercise whose upstream instructions mention a
     pull-up or chin-up bar, parallel bars or dip bars. Compare it with the note's list and exclusions.
   - Read each candidate's full upstream instructions. Reclassified ids must be done with body weight alone on that
     bar; excluded ids (weights, rings, straps, a machine) must stay `other`. Read `fx:Rocky_Pull-Ups_Pulldowns` to
     the end.
   - Each reclassified id keeps its `needs`. Pull-up, chin-up and dip forms get the tracking fields of `fx:Pullups`
     and `fx:Chin-Up` (`loadType` `bodyweight`, `trackingMode` `weightReps`, fraction `1`); muscle-ups keep
     `none`/`reps` and `fx:One_Handed_Hang` keeps `time`, unless the note justifies a change.
   - The `fallback` tables before and after match the note, and the reclassification explains the difference.
9. **Heuristic.** In the temp dir, run the new constant over `Pull-Ups`, `Pullups`, `Chin-Ups`, `Chins`, `Dips`, the
   singular forms, and the names of `fx:Bench_Dips`, `fx:Gorilla_Chin_Crunch` and `fx:Chin_To_Chest_Stretch` (the
   last three must not match). Then run it over every `bodyweight` exercise name in your build and list the matches:
   each must be in Deliverable 2's list, have matched before B2c, or have an `exercises.csv` row that sets its
   values. The constant is named, exported and documented as a heuristic, and `exercises.ts` changes nothing else.
10. **Overrides.** `fx:Snatch_Balance` has `needs` `['rack']` with a `needs.csv` reason; `fx:Chair_Squat` became
    `smith` only if its instructions or images show a Smith machine (else the note says why not); the EZ-bar pair is
    `ezBar` with only `equipment` changed; `fx:Gorilla_Chin_Crunch` keeps its tracking fields and has `pullUpBar`.
    None of them is a chain or template member.
11. **Fixtures and guards.**
    - `select.json` holds every template and chain id, the new members included, and at most 160 ids; any other
      added id is listed in the note with its reason.
    - The fixtures folder totals under 1,000,000 B (record the number), and every fixture exercise equals its
      full-build record byte for byte.
    - 0 unresolved instruction-audit hits, 0 missing template or chain ids, 0 unreachable chain members.
    - Every other pinned number the change moved is updated, and the note lists each old → new.
12. **ARCHITECTURE.** `git diff {BASE}...HEAD -- docs/ARCHITECTURE.md` touches only §2.1, §11.1 and §11.4, does not
    repeat what A1x already says, and every changed sentence matches the merged code (the import list, the
    `select.json` rules, the guards, `canonicalPrettierJson`, the report sections, `needs` and B2c's rules).
13. **Rules and scope.** `git diff --stat {BASE}...HEAD` touches only the Allowed paths. No schema, enum or
    `APPARATUS` change and no new dependency; `package.json` and `package-lock.json` are unchanged. No `Date`,
    randomness or I/O in transforms, and lookups use a `Map` or `Object.hasOwn`. Test titles carry `[PG-8]`, and
    tests never read `.cache` or the network.
14. **Commits.** Five commits in the spec's order, each typechecking. For commits 1–3, say what else a revert would
    need (regenerated reports and fixtures, the pinned preview, counts), so the coordinator knows the cost of
    striking each part.
15. **Repo hygiene and licences.** No committed file is over 1 MB. No raw dataset, `.cache` or `public/data` is
    committed. `docs/DATA_LICENSES.md` is unchanged, or changed only where a line became untrue, and its `fx:cs-*`
    entry covers the new rows. No image or video paths reach the output.
16. **Integration readiness.** Run `git merge-tree --write-tree HEAD Kav1n/feat-fitness-nutrition-app` (read-only)
    and list conflicts.
17. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran (put the script's
    essential lines in the review).

## Output: `docs/notes/B2c-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- The `npm run ci` result and the reproducibility result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- Your counts next to the spec's and the author's: catalog and additions counts, `select.json` ids, fixture bytes,
  apparatus counts, the fallback tables, audit hits and the changed preview cells.
- One table row per new exercise: safe, same job, accurate, original, sources checked (yes / no / unverified).
- Notes for the coordinator that are not B2c fixes (catalog gaps, follow-ups, ARCH items).
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 90–120 minutes (the full build alone takes a while). Then report with `worker_done`: the verdict, issue
counts by severity, and the top 3 issues in one line each.
