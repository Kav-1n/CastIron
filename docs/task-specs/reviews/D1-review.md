# D1-review — Independent review of task D1 (design system, IA, screen specs)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **gemini-4-neon**; you are a different model family
on purpose. Today is 2026-12-06.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/d1-design` (branch
  `Kav1n/d1-design`). The author has finished and is idle.
- Base commit (the parent branch when the task started): `205cc25`. The change under review is
  `git diff 205cc25...HEAD` plus `git log 205cc25..HEAD`.
- `node_modules` is already installed. Start every shell with `. .\scripts\env.ps1` from the worktree root.
  Windows PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools.
- Other worktrees may run Playwright at the same time. If `npm run ci` fails only because port 4310 is in use, wait
  a few minutes and run it again, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/D1-review.md`. Do **not** edit source, tests, docs or configs, and do
  not commit, stash, reset, checkout or switch branches. The author applies the fixes.
- No logins, no network services that need accounts, no deploys. Never print or copy secrets.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md` (the quality bar the author had to meet).
2. The task spec `docs/task-specs/D1.md` (the contract) and the author's note `docs/notes/D1.md`.
3. `docs/PRD.md` (all of §1, §5, §6, §7, §9), `docs/ARCHITECTURE.md` §3.3–3.6, §7.6, §12, §16, and the ADRs D1.md
   names. Accepted ADRs are binding.
4. The diff: every file under `docs/design/`, and the mockups.

## Do
1. Run `node docs/design/tools/contrast.mjs` and `npm run ci` once each and record the results (tail of the output).
2. Check every deliverable in `D1.md`: present, complete, and specific enough that a builder (U1, B5–B8) can implement
   it without guessing. List anything missing.
3. **Accessibility (WCAG 2.2 AA).**
   - Check the contrast checker's math (relative luminance, any alpha compositing) against WCAG's definition.
   - Independently compute at least 12 pairs from `tokens.css` yourself, including: focus ring on both surfaces,
     `--border-control` on surfaces, muted text on raised surfaces, status colours, chart series in both themes,
     disabled states, and the high-contrast themes.
   - Focus visibility, 44 × 44 px targets, reduced motion, Dynamic Type and reflow at 320 px / 200% zoom, forced
     colours, screen-reader names for icon-only buttons, and the `<input type="checkbox" switch>` overlay pattern
     (is the native control still reachable and announced correctly?).
4. **Coverage.** Verify the README's story → screen table against the PRD story list yourself. Every ARCH §3.3 route
   must have a screen spec. For each screen, check it defines the states a builder needs: empty, loading, loaded,
   long content, error, offline, numbers-light (WB-2), and the 390 × 844 and 1440 × 900 layouts.
5. **Speed targets.** Walk each tap path in README §3 through the screen specs and confirm the counts are achievable
   as specified (log a planned set in 1 tap, a recent food in ≤ 3 taps from Today, today's workout in ≤ 2 taps,
   quick add).
6. **Consistency.**
   - Routes and search params match ARCH §3.3; the registry fields match §3.4; rest-timer behaviour matches §3.6;
     the 8 sync states and labels match §7.6; update behaviour matches §12 and PRD PL-2.
   - WB-1 wording everywhere: no good/bad foods, no "earn/burn", no red over-target alarms, no failure streaks, no
     weight projections. Grep `content.md` and every screen file.
   - Anything that contradicts the PRD or an ADR, or quietly adds scope.
7. **Buildability.**
   - Component names and props in `components.md` exist in the installed `react-aria-components` 1.23 (check
     `node_modules/react-aria-components`).
   - `tokens.css` works with Tailwind 4 `@theme inline`, and needs no inline styles or third-party fonts (CSP,
     ADR-0005).
   - The mockups are not wired into the app build and make no third-party requests.
8. Where you claim a problem, prove it: quote the line, give the computed ratio, or show a short script you ran (put
   scratch scripts under the OS temp dir, not in the repo).

## Output: `docs/notes/D1-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- `npm run ci` and contrast-checker results.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 45–75 minutes. Then report with `worker_done`: the verdict, issue counts by severity, and the top 3 issues
in one line each.
