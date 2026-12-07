# Feature review — common part (B5a, B5b-1, B5b-2, B5c, B6a, B6b-1, B6b-2, B7a1, B7a2, B7b, B7c, B8)

Your task file (`docs/task-specs/reviews/<ID>-review.md`) names the task, the worktree, the author and the focus
items. This file is everything every feature review shares. Your task file wins where the two differ.

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). You are a different model family from the author on purpose.
Today is 2026-12-06. Review as the user who will rely on this app every day, and as the engineer who will maintain it.

## Where you are
- You run in the author's worktree (your task file gives the path and branch). The author has finished and is idle.
- The change under review is `git diff Kav1n/feat-fitness-nutrition-app...HEAD` (three dots: from the merge base)
  plus `git log Kav1n/feat-fitness-nutrition-app..HEAD`.
- `node_modules` is installed. Start every shell with `. .\scripts\env.ps1` from the worktree root. Windows
  PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools.
- Other worktrees run Playwright at the same time. If `npm run ci` reports the E2E port in use, set your own first
  (`$env:E2E_PORT = 4950; npm run ci`).
- Build the fixture data bundles as `docs/notes/B2.md` describes if the app or E2E needs them.

## Hard rules
- **Read-only** except one file: `docs/notes/<ID>-review.md`. Do not edit source, tests or configs, and do not stash,
  reset, checkout or switch branches. When the review is written, commit **only that file** as
  `docs(notes): <ID> review`.
- Probe scripts, probe specs and screenshots go in the OS temp dir (or the gitignored `.shots/`), never in tracked
  paths. To run a probe Playwright spec, put it under the OS temp dir and pass its path to `npx playwright test`
  with `--config` pointing at the repo config, or drive Chromium from a short Node script.
- No logins, no deploys, no network services that need accounts.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md`, `docs/task-specs/_feature-common.md` (the bar the author had
   to meet), the task spec `docs/task-specs/<ID>.md` (the contract) and the author's note `docs/notes/<ID>.md`.
2. The PRD stories, ARCHITECTURE sections and `docs/design/` screen specs the task spec names, plus
   `docs/design/content.md` (voice, WB-1 words, the Numbers-light rule) and `docs/design/components.md`.
3. The diff. Read every changed file, tests included.

## Do (every feature review)
1. Run `npm run ci` once and record the tail of the output. If it fails, say exactly where.
2. **Deliverables.** Check every numbered deliverable and every listed test of the task spec: done, partly done or
   missing, with file:line evidence. Check the note's story → test table against the real tests.
3. **Correctness.** Run the app (`npm run dev` or the built preview) and use every flow in scope, including the edge
   cases: empty data, a long day or a long history, maximum sizes (the record caps and `MAX_RECORD_BYTES`), unicode
   and very long names, a different locale's decimal separator (`de-DE`), kg/lb and kcal/kJ, time zones and the
   local-day boundary (a write just before and after midnight), DST change days, and two tabs open at once.
4. **Architecture rules (`_feature-common.md`).** Data only through the `db/` API and hooks (no `dexie`), targets
   only through B4a's day-targets helper, math only from core (look for formulas re-implemented in components or
   hooks), derived keys through `getDerived`/`useDerived` with an exported `calcVersion`, other features only
   through their `index.ts`, plugging in only through `contributions`, the day/tab/filters in the URL (reload and
   back/forward keep them), and the URL rules of §5: every search param goes through a plain parser (not Zod) that
   returns every key the route owns, and pages read the parsed value; open hand-edited URLs (an over-long string, an
   unknown enum value, `?q=1234`) to confirm. Eager code follows the Bundle rules (§6).
5. **Words and numbers.** Every string against `content.md`. WB-1: no good/bad foods, no "earn/burn", no red
   over-target alarms, no failure streaks, no weight projections. **Numbers-light:** turn it on and confirm every
   energy and body-weight value disappears from every screen in scope (lists, charts, toasts, announcements,
   `aria-label`s, exports shown on screen), while habits, macros, micronutrients and training stay. Units and
   numbers only through `lib/format.ts`. No placeholder or lorem text.
6. **Accessibility (WCAG 2.2 AA).** Run axe yourself on each primary screen at 390×844 and 1440×900.
   Keyboard-only through every flow (focus order, visible focus, focus to the heading on route change and back
   to the trigger when a sheet or dialog closes), screen-reader names and live-region announcements, 44×44 px
   targets, 320 px and 200 % zoom reflow without horizontal scrolling, `prefers-reduced-motion`, and the feature's
   keyboard shortcuts (they must not fire while typing in a text field).
7. **Visual check.** Look at the author's screenshots in `.shots/<ID>/` and take your own of anything they skipped.
   Compare with the screen spec: layout at both sizes, empty and long states, clipped or overlapping
   text, hard-coded colours or sizes instead of tokens.
8. **Offline and performance.** Everything in scope works with the network off. The initial route JS stays within
   200 KB gzip (`npm run build` then `npm run check:bundle`); screens are lazy routes. Any §16 budget the task spec
   names is measured honestly (real browser, enough samples, not only warm caches).
9. **Undo and data safety.** Every delete and move offers Undo for at least 5 s and restores exactly; multi-record
   operations are one `putMany` with one Undo; no write path can leave a half-written state.
10. **Tests.** Tests that cannot fail, snapshots that assert nothing, E2E that skip WebKit, missing negative and
    numbers-light cases, Must stories without an E2E test, and coverage below the area threshold.
11. **Scope.** Only the task's allowed paths plus the shared files of `_feature-common.md` changed. List any other
    file touched and whether it was justified in the note.
12. **F1 pitfalls.** Check every item of "Pitfalls from the F1 reviews" in `_feature-common.md` that applies to the
    task, and say in "Checked and fine" which ones you checked.
13. Where you claim a bug, prove it: a failing input, a quoted line, a screenshot path, or a short script you ran
    (put its essential lines in the review).

## Output: `docs/notes/<ID>-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- `npm run ci` result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**, **what
  is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any), and your view on each `ui/` candidate, core proposal and design deviation in the
  author's note.
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified** (real-iPhone behaviour always is).

Time box: 60–90 minutes. Then report with `worker_done`: the verdict, issue counts by severity, the top 3 issues in
one line each, and the commit hash of the review.
