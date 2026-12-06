# Review template (coordinator copies this to `docs/task-specs/reviews/<ID>-review.md` and fills the {placeholders})

# {ID}-review — Independent code review of task {ID}

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **{AUTHOR}**; you are a different model family on
purpose. Today is 2026-12-06.

## Where you are
- You run in the author's worktree: `{WORKTREE}` (branch `{BRANCH}`). The author has finished and is idle.
- Base commit (the parent branch when the task started): `{BASE}`. The change under review is
  `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`.
- `node_modules` is already installed. Start every shell with `. .\scripts\env.ps1` from the worktree root.
  Windows PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools.

## Hard rules
- **Read-only** except one file: `docs/notes/{ID}-review.md`. Do **not** edit source, tests or configs, and do not
  commit, stash, reset, checkout or switch branches. The author applies the fixes.
- No logins, no network services that need accounts, no deploys. Never print or copy secrets.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md` (the quality bar the author had to meet).
2. The task spec `docs/task-specs/{ID}.md` (the contract) and the author's note `docs/notes/{ID}.md`.
3. The ARCHITECTURE/ADR/PRD sections the spec names. Accepted ADRs are binding.
4. The diff. Read every changed file, tests included.

## Do
1. Run `npm run ci` once and record the result (tail of the output). If it fails, say exactly where.
2. Check every deliverable in the spec: present, complete, and behaving as specified. List anything missing.
3. Hunt for real defects, highest value first:
   - correctness bugs and unhandled edge cases (empty, null, max sizes, unicode, time zones/DST, clock skew,
     concurrency, partial failure, replay);
   - security and privacy (input validation, injection, auth/session handling, secrets, timing leaks, data
     leaving the device unencrypted, logs containing user data);
   - violations of the ARCHITECTURE import rules (§2.1) and ownership (§2.2), and edits outside the spec's allowed
     paths;
   - test quality: tests that cannot fail, property tests with weak generators, missing negative cases, coverage
     gaps on risky branches;
   - API/version misuse: verify library calls against the installed package (`node_modules/...`) or official docs;
   - for UI: WCAG 2.2 AA, keyboard/screen-reader use, 44 px targets, 390 px to 1440 px, dark theme, reduced motion;
   - for data: licences and attribution recorded, no file over 1 MB committed, no raw datasets committed.
4. {FOCUS}
5. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran (put scratch scripts
   under the OS temp dir, not in the repo).

## Output: `docs/notes/{ID}-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- `npm run ci` result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 45–75 minutes. Then report with `worker_done`: the verdict, issue counts by severity, and the top 3 issues
in one line each.
