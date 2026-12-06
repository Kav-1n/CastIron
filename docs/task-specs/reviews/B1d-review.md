# B1d-review — Independent review of task B1d (core: gym profiles and exercise substitution)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **gemini-4-neon**; you are a different model family
on purpose. Today is 2026-12-06. These functions decide which exercise a user is told to do when their gym lacks the
planned one, so check the behaviour, not just the code.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b1d-gym-fit` (branch
  `Kav1n/b1d-gym-fit`). The author has finished and is idle.
- Base commit (the parent branch when the task started): `{BASE}`. The change under review is
  `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`.
- `node_modules` is already installed. Start every shell with `. .\scripts\env.ps1` from the worktree root.
  Windows PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools. Python 3.12
  (`python`) is available for independent checks.
- Other worktrees may run Playwright at the same time. If `npm run ci` fails only because its port is in use, wait
  a few minutes and run it again, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/B1d-review.md`. Do **not** edit source, tests or configs, and do not
  commit, stash, reset, checkout or switch branches. The author applies the fixes.
- No logins, no network services that need accounts, no deploys. Never print or copy secrets.
- Scratch scripts go in the OS temp dir, not in the repo.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md` (the quality bar the author had to meet).
2. The task spec `docs/task-specs/B1d.md` (the contract) and the author's note `docs/notes/B1d.md`.
3. `docs/PRD.md` §6.7 PG-8, §6.1 ON-3, §6.6 TR-8; `docs/ARCHITECTURE.md` §2.1–2.2, §4.4, §4.6–4.9;
   `docs/research/science.md` §10 (lines 395–412).
4. The diff. Read every changed file, tests included.

## Do
1. Run `npm run ci` once and record the result (tail of the output). If it fails, say exactly where. Record the
   coverage of `training/gym-fit.ts` and `training/substitution.ts` (the spec asks for ≥ 95 % lines and branches).
2. **Deliverables.** Check every item in the spec: present, complete, with the specified signature and behaviour.
   List anything missing.
3. **Scoring and tiers, independently.** Write your own short re-implementation of the spec's rules (tiers,
   `SUBSTITUTE_WEIGHTS`, load-type groups, rounding, order) in a scratch script, generate a few hundred random
   synthetic candidates, and compare its output with `rankSubstitutes` (run the core function with `node` or a
   throwaway Vitest file in the temp dir). Hand-check the spec's example (barbell vs dumbbell bench = 95), an
   isolation pair without a shared primary muscle (excluded), a conditioning candidate (excluded unless the target
   is conditioning) and a custom exercise (tier `sharedPrimary` only).
4. **Order and determinism.** Ties sort by name, then id, in UTF-16 code-unit order (no `localeCompare`, no
   `Intl`); shuffling the candidates never changes the output; `limit` handles 0, −1, `NaN`, 2.7 and `Infinity`.
5. **Settings field.**
   - The edits to B1's `common.ts` and `settings.ts` are additive: the diff changes no existing line.
   - `GymProfile` and `GymSettings` enforce every rule (1–5 profiles, unique ids, `activeId` in the list, unique
     items, no `bodyweight` in `equipment`, names 1–40) and keep unknown keys.
   - A settings record without `gyms` reads as the default through `applyDefaults`; the default parses; stamping
     and merging treat `gyms` as one merge unit like other top-level fields (look at the stamp/merge tests).
   - `DEFAULT_GYM_ID` collides with no other fixed id in `packages/core`.
   - `settingsArb` now generates valid `gyms` values, and property tests that use it still exercise the rest.
   - **`workouts.gymAdapt` (spec §6, coordinator addendum):** additive in `workouts.ts`; `gymAdapt: null` in
     `defaults` with no version bump or write group; a stored workout without it reads null; duplicates within or
     across the two arrays, more than 30 keys in total and non-uuid values fail; the realistic-size test fills it,
     and the `WORKOUT_EXERCISES_MAX` doc comment's numbers still match what the test measures.
6. **Chains.** Compare `SUBSTITUTION_CHAINS` and `TEMPLATE_EXERCISE_IDS` with the spec's lists entry by entry
   (script it). Every id matches `EXERCISE_ID_RE`; no head is in its own chain; no duplicates. If the B2 worktree
   (`C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b2-data-pipeline/apps/web/public/data/`) holds the full
   catalog (about 900 exercises, not the 68-exercise fixture bundle), check read-only that every id exists;
   otherwise mark it **unverified** (B2b checks it in its build).
7. **`substituteFor` and `fitRoutineToGym`.** Try: a chain member missing from `lookup`; every member unfit; an
   `avoid` set that blocks the first choice; ids such as `fx:constructor` and `fx:toString`; the ranked fallback
   below `SUBSTITUTE_MIN_SCORE` and above the target's level (both skipped); unknown levels (no guard); one exercise
   in two slots (same substitute); a substitute equal to a kept exercise (never); an empty slot list; a `null` gym.
   The input must be unchanged afterwards.
8. **Test quality.** Tests that would fail if a rule were wrong (not snapshots of the code's own output); property
   generators that really produce non-fitting candidates, shared muscles, equal names and ties; test titles with
   `[PG-8]`/`[TR-8]`/`[ON-3]`; every heuristic named, exported and labelled as an estimate with its source.
9. **Rules.** Purity (no `Date`, randomness, DOM, Dexie or Node APIs); `Object.hasOwn` for constant lookups;
   frozen constants; `training/` imports only `schema/` and `units/` and never `schema/catalog.ts`; no edits
   outside `packages/core/**` and the note.
10. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran.

## Output: `docs/notes/B1d-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- `npm run ci` result and the coverage of the two new files.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 45–75 minutes. Then report with `worker_done`: the verdict, issue counts by severity, and the top 3 issues
in one line each.
