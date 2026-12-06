# B1b-review — Independent review of task B1b (core domain math)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **codex gpt-6.2-sol**; you are a different model
family on purpose. Today is 2026-12-06.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b1b-domain-math` (branch
  `Kav1n/b1b-domain-math`). The author has finished and is idle.
- Base commit (the parent branch when the task started): `205cc25`. The change under review is
  `git diff 205cc25...HEAD` plus `git log 205cc25..HEAD`.
- `node_modules` is already installed. Start every shell with `. .\scripts\env.ps1` from the worktree root.
  Windows PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools.
- Other worktrees may run Playwright at the same time. If `npm run ci` fails only because port 4310 is in use, wait
  a few minutes and run it again, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/B1b-review.md`. Do **not** edit source, tests or configs, and do not
  commit, stash, reset, checkout or switch branches. The author applies the fixes.
- No logins, no network services that need accounts, no deploys. Never print or copy secrets.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md` (the quality bar the author had to meet).
2. The task spec `docs/task-specs/B1b.md` (the contract) and the author's note `docs/notes/B1b.md`.
3. `docs/research/science.md` in full (the formulas and worked examples are the reference), PRD §6.5 (TG), §6.6–6.8
   (TR, PG, PR), §6.13 (WB), and ARCHITECTURE §2.1–2.2, §4.8–4.9, §6.
4. The diff. Read every changed file, tests included.

## Do
1. Run `npm run ci` once and record the result (tail of the output). If it fails, say exactly where.
2. Check every deliverable in the spec: present, complete, and behaving as specified. List anything missing.
3. **Recompute the reference numbers independently** with your own short scripts (OS temp dir), and compare with the
   tests: Mifflin–St Jeor and Katch–McArdle BMR, tissue energy densities, the 21-day adaptive-TDEE vector (2,725 ±
   124 against a true 2,726), 2,277 kcal at −0.45 kg/week, macros 180 / 76 / 218 / 32 g, DOTS 413.73, Epley 116.7 kg
   and RTS 123.3 kg at RPE 8, warm-ups for 140 kg, all four plate examples, freshness 49 / 74 / 86 %.
4. **Safety rules cannot be bypassed through the core API:** energy floors and the below-floor acknowledgement, no
   deficit under 18 or in pregnancy/lactation, the weekly change clamp (±max(100 kcal, 5%)), WB-5's low-intake rule,
   TG-6's weekly total. Try manual, custom-macro and goal-change paths.
5. **Strength Score.** PRD PR-1 and science §9 promise the score cannot drop from progression or exercise swaps. The
   author's note says ageing, a different normalization weight, or a newly scored lower group can change it. Decide
   whether the implementation keeps the PRD promise and whether the exceptions are acceptable and explained to users;
   test it with your own fast-check property if needed.
6. **Edge cases:** zero, negative, NaN and Infinity inputs; empty arrays; a single data point; very large values;
   kg/lb and kcal/kJ round trips; day boundaries and DST in day-based functions; leap years in `ageInYears`; ties in
   check-in ordering.
7. **Test quality:** tests that would fail if a formula were wrong (not snapshots of the code's own output), property
   tests with meaningful generators, negative cases, and every heuristic named and labelled as an estimate.
8. **Rules:** purity (no DOM, Dexie or Node APIs); imports only as ARCHITECTURE §2.1 allows; edits only in the files
   §2.2 gives B1b (export lines in the subpath `index.ts` files are fine); no copyrighted prose or chart images; every
   source cited.
9. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran.

## Output: `docs/notes/B1b-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- `npm run ci` result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 45–75 minutes. Then report with `worker_done`: the verdict, issue counts by severity, and the top 3 issues
in one line each.
