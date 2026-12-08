# UI-refresh-spec — hand-off note

## Outcome
Wrote the task spec for the Graphite Grid restyle and the matching review file. Docs only; no app code changed.

## Files
- `docs/task-specs/UI-refresh.md` (new): goal and decision trail, the look in token terms, Part A deliverables
  A1–A9, Part B deliverables B1–B8, the routed follow-ups table, split and ownership, rules, tests, allowed paths,
  done.
- `docs/task-specs/reviews/UI-refresh-review.md` (new): one file, a section per part, probes and output format.
- `docs/notes/UI-refresh-spec.md` (this note).

## Commands run
All read-only: `git show` and `git diff` on `origin/Kav1n/ui-theme` (`c8c6831`), `origin/Kav1n/ui-glyphs`
(`cb31848`), `origin/Kav1n/ui-directions`, `origin/Kav1n/ui-theme-review` and `Kav1n/ch1-charts` (`d0e3fa3`, no
commits yet); `git grep -n -i "UI-refresh"` over `docs/`; `grep`, `sed` and `ls` over `apps/web/src` and `e2e/`.
Format checks on the three files: no line over 120 characters, no tab or CR. No build, no Playwright run.

## Decisions (and why)
- **Split.** A: shell, navigation, Today (all Today cards, including `features/training/today/`), shared `ui/`,
  `app/`, the design tokens docs and TD-4. B: the rest of `features/training/` (logger, routines, programs, history,
  exercises, share). `ui/` and `app/` have one owner (A), so the parts never edit the same file. B asks A for
  `ui/`, `tokens.css` or `.set-row-grid` changes. `hosts.tsx`, `ActiveWorkoutBar.tsx` and `ActiveWorkoutSlot.tsx`
  go to A because they are Today or shell chrome.
- **Rail placement by a Today-owned map** (`features/today/layout.ts`, keyed by card id), so no feature `index.ts`
  or the contribution type changes.
- **"Restyle, don't rename":** roles, names, heading levels, test ids and URLs stay, so each part's restyle keeps the
  other part's tests green.
- **Merge order:** A first, then B merges A in and does B8 (HistoryPage on Card, the FinishSummarySheet workaround
  removed, PageHeader in training pages). A8 (CH-1), A9 and B6 (UI-glyphs) are last in each part and may be
  follow-up commits.
- **TD-4 placement:** the sparkline in `TodayWeightCard` (needs no CH-1) and the week bars in the progress Today card,
  both in the desktop rail. This matches the Graphite Grid desktop shot (Body weight, Strength & sets). Kavin said
  "in the summary strip", so the placement is an open question below.
- **Number-cell border:** `--border-control`, not the mock's `--border-subtle`, because the cell boundary needs 3:1.
- **Base:** the integration branch after UI-theme, P2a and P2b, because P2b edits `ui/Button`, `ui/Dialog`,
  `app/router.tsx` and `TodayPage`, which Part A restyles.

## Open questions (Kavin and the coordinator)
1. Share card: follow the theme (spec default) or always one fixed palette?
2. Regenerate the app icons and BrandMark on `#0e1116`: in this task or later? The spec leaves them out.
3. Card `highlight` variant: lavender accent bar (spec default) or keep the blue info bar?
4. TD-4 bars: completed sets per day (spec default) or volume? In the rail progress card or a Today summary strip?
5. "This week": the `weekStart` setting (spec default) or the last 7 days?
6. Base both parts after UI-theme, P2a and P2b?
7. Worktree names and ports for A and B (the spec suggests `ui-refresh-a` and `ui-refresh-b`).
8. Should the coordinator merge A's shared `ui/` changes early so B can use them before A is done?
9. Rail breakpoint at 1200 px?
10. Today's glyph discs (A9): wanted, or drop them?

## Unverified
- UI-glyphs' final API after the Lucide-outline redraw; the spec uses `ExerciseGlyphBadge` from `cb31848`.
- CH-1's `MiniBarChart` props and `training/sessionTotals.ts` come from `docs/task-specs/CH-1.md`; neither is built.
- Today's CLS was not re-measured (the spec cites 0.129 and 0.11 from the UI-theme review, about 0.14 from the
  UI-theme note).
- UI-theme phase B is not merged, and P2b's changes to `Dialog` and `Button` are not known yet.
- The set-row count above the fold at 390×844 on the base was not measured; B3 asks the author to measure it.
- The TD-4 size of about 0.6 KB is the coordinator's estimate (`reply-charts-0425.txt`), not measured.
