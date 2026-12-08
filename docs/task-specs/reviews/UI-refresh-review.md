# UI-refresh-review — Independent review of the UI refresh (Part A and Part B)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items, and wins where the two differ. Review only your part's section.

- **Part A** (shell, navigation, Today, shared `ui/`, TD-4): reviewer **claude-opus-5-5-high**, author
  **gemini-4-neon-high**.
- **Part B** (training screens, routines, history, share card): reviewer **gemini-4-neon-high**, author
  **claude-opus-5-5-high**.
- You are a different model family from the author on purpose. Task: `docs/task-specs/UI-refresh.md`.

## Where you are
- The author's worktree `{WORKTREE}` (branch `{BRANCH}`); the author has finished and is idle. Base commit: `{BASE}`.
  Review `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`, instead of the integration branch the common file
  names. The coordinator fills in the placeholders and your E2E port `{PORT}` at dispatch.
- Environment: the Linux build server. Use the bash lines in `AGENTS.md` (Environment, Linux build server) and
  `export E2E_PORT={PORT}`, not the PowerShell lines in the common file.

## Hard rules
- **Read-only** except `docs/notes/UI-refresh-A-review.md` or `docs/notes/UI-refresh-B-review.md`, committed alone as
  `docs(notes): UI-refresh <A|B> review`. No source, test or config edits; no stash, reset, checkout or branch
  switch. Probe scripts and screenshots go in `.shots/UI-refresh-<A|B>-review/` (gitignored).
- Server rules (`AGENTS.md`): no full `npm run ci`, E2E or coverage run; the coordinator's batch CI is the gate. Run
  `npm run typecheck`, `npm run lint:changed`, the Vitest files the diff touches, `npm run build` once, then
  `npm run check:bundle`, and single spec files with `--workers=1` under `timeout`, on desktop-chromium; iphone-webkit
  under `nice -n 10` only for the sticky header and strip, safe areas and the tab bar.
- Kill only processes you started (check `/proc/<pid>/cwd`); never `pkill`, `killall` or `fuser -k`.

## Read (besides the common list)
- `docs/task-specs/UI-refresh.md`: "The look, concretely", your part's deliverables, Split and ownership, Rules,
  Tests and Allowed paths. The author's note `docs/notes/UI-refresh-<A|B>.md` and `.shots/UI-refresh/<A|B>/`.
- The target look: `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/`
  (`graphite-lavender/` and `before/`). Compare the author's shots with them side by side.
- `docs/adr/0002-frontend-stack.md` (the 2026-12-08 amendment), `docs/design/tokens.md`, `apps/web/src/ui/tokens.css`.

## Do: Part A (focus items, in addition to the common checks)
1. **Scope and ownership.** `git diff --stat {BASE}...HEAD` touches only Part A's Allowed paths. `hosts.tsx` changes
   only in the `TrainingTodayCardHost` block and `nutrition/lazy.tsx` only in the Today fallbacks;
   `MeasurementsPanel.tsx` only loses the moved `Sparkline` and gains its import. Any file of Part B's,
   `MuscleMap.tsx` or a file UI-muscles added, the glyph drawings (`movementGlyphs.ts`, `MovementGlyph.tsx`),
   `package.json`, `db/`, `lib/` or a CSP header in the diff is a **blocker**.
2. **Tokens (A1).** No hex, `rgb()`, `hsl()`, `white` or `black` in changed components (grep the diff). Any new token
   exists in all four states plus forced colours, and `tokens.contrast.test.ts` and `docs/design/tools/contrast.mjs`
   cover it. `docs/design/tokens.css` and `tokens.md` match.
3. **Card, Sheet, PageHeader (A1, A2).** A Card with a long title and three header buttons wraps at 320 and 390 px
   with no ellipsis (`scrollWidth <= clientWidth` on the title); the B7c StateCards warm-up title is whole. A long
   Sheet body scrolls inside the sheet (`min-h-0`). Existing Card props still work (grep every `variant="highlight"`
   use). One `h1` per page with the same text.
4. **Shell (A3).** The sidebar and tab bar keep their landmark names; the active item has a non-colour cue; the
   forced-colours tab label stays readable: UI-theme fixed K26, and its forced-colours test in `e2e/theme.spec.ts`
   must still pass. The tab bar clears the home indicator on iphone-webkit.
5. **Today (A4).** The full title at 320, 360, 390 and 430 px with each sync label; Customize does not move when the
   label changes. At 1440 the rail is an `<aside>` with a heading holding weight trend and progress; at 1199 and below,
   one column. The switch uses the named breakpoint (`--breakpoint-rail: 75rem` in the `@theme inline` block of
   `app/styles.css`, mirrored as `--bp-rail: 1200px` in `tokens.css` and `tokens.md`), not a raw `1200px` value.
   DOM order equals visual order (tab through). Customize hides and reorders cards in both regions.
   Strings are in `features/today/copy.ts`.
6. **CLS (A5).** Measure it yourself: 5 cold loads each at 390×844 and 1440×900 in the four states of the spec,
   Chromium `PerformanceObserver` on `layout-shift` without recent input. Report the medians; any median at 0.05 or
   above is **major**. The guard in `e2e/ui-refresh-today.spec.ts` fails if a skeleton height is set to 0.
7. **TD-4 (A7, A8).** The sparkline has a text summary, a data table and no numbers in numbers-light; fewer than two
   points shows text. The bars count completed working sets without warm-ups, follow `weekStart`, show "No workout"
   for an empty past day and `null` for future days, and mark today without colour. `MiniBarChart` is imported by file
   and unchanged, and stays out of the initial route (read `chunk-modules.json`); report the first-screen transfer of
   Today at 390 and 1440 with and without the chunk. Check DST weeks in the tests.
8. **Glyphs on Today (A9, if present).** Decorative, 32 px, no height change.

## Do: Part B (focus items, in addition to the common checks)
1. **Scope and ownership.** Only Part B's Allowed paths. `features/training/today/`, `hosts.tsx`,
   `ActiveWorkoutBar.tsx`, `ActiveWorkoutSlot.tsx`, `MuscleMap.tsx`, `ui/`, `app/` or `tokens.css` in the diff is a
   **blocker** (B asks A for those).
2. **Exercise card (B1).** The banded header, the disc slot, the wrapping name with an 80-character exercise name at
   320 px, the subtitle, the rest row, the micro-header and the full-width Add set. The focused card has a non-colour
   cue. Roles, names and `data-testid`s match `{BASE}` (diff the locators the training specs use).
3. **Number cells (B2).** Cells are `--surface-sunken` with a `--border-control` boundary; measure 3:1 against the
   card in light and dark. The completed row has the success bar and wash, and is distinct in forced colours; UI-theme's
   R2 fix (the completed set row is not on the `forced-color-adjust: none` list) is kept. Run
   `e2e/training-setrow-reflow.spec.ts` and `node docs/design/tools/setrow-reflow.mjs` (0 px overflow at every stage).
   Every cell and ✓ is 44×44 or larger.
4. **Rows above the fold (B3).** Count the visible set rows at 390×844 on `{BASE}` and on `HEAD` with the same seeded
   two-exercise workout. Fewer than one extra row is **major**; check no target or type got smaller to get there.
   For `{BASE}`, if `df -h /` shows more than 12 GB free, make a temporary worktree outside the repo:
   `git worktree add --detach /tmp/ui-refresh-b-base {BASE}`, then `npm ci`, `npm run data:ensure`, `npm run build`
   and the probe on `{PORT}`, then `git worktree remove --force /tmp/ui-refresh-b-base`. This is the only exception
   to read-only; with less free disk, count on the author's `before` shots and say so.
5. **KPI strip and header (B4).** Sticky on desktop-chromium and iphone-webkit. Volume equals the finish summary's
   figure on the same workout. The tick does not re-render the page (React Profiler or a render counter) and is not
   announced. A 60-character workout name at 390 px never collapses to an ellipsis, also on a completed workout.
6. **Other screens (B5).** Hub, routines, programs, history, exercises, AddExerciseSheet, FinishSummarySheet and the
   plate calculator use the A1 components and the look; no colour outside tokens; the muscle map and the glyph
   drawings are untouched.
7. **Glyphs (B6, if present).** `ExerciseGlyphBadge` at 40 px in the logger and 32 px elsewhere, `aria-hidden`, the
   exercise name stays the accessible name; `e2e/training-glyphs.spec.ts` passes.
8. **Share card (B7).** It follows the active theme (coordinator decision, 2026-12-08). The stale comment is fixed;
   tests render both themes; drawn text has 4.5:1.
9. **After A (B8).** HistoryPage uses `Card` again with three wrapping header buttons; the FinishSummarySheet
   workaround is gone and the sheet still scrolls; training pages use `PageHeader`; the shots were retaken after the
   merge of A.

## Probes (both parts, every changed screen)
- Light, dark, both increased-contrast modes and forced colours (`page.emulateMedia({ forcedColors: 'active' })`).
- 320 px reflow without horizontal scroll; 200% zoom (1440 at `deviceScaleFactor` 1 with the root font at 200%, or a
  640 px viewport); 390×844, 1440×900 and 1920×1080.
- Keyboard only: tab order, visible 2 px focus ring with 3:1, no trap; Escape closes sheets and restores focus.
- Screen-reader names: every icon button, glyph (hidden), chart (summary) and landmark; heading levels unchanged.
- Reduced motion: no transitions outside `motion-safe:`.
- Axe in light and dark (`expectNoAxeViolations`).
- Bundle: `npm run check:bundle` against `{BASE}`; A at most +0.9 KB in total (+0.3 KB without TD-4), B at most
  +0.3 KB.
- CSP: no inline `<style>` or style strings (`e2e/db-csp.spec.ts` passes).

## Output: `docs/notes/UI-refresh-<A|B>-review.md`
- First line `VERDICT: PASS` or `VERDICT: FIX NEEDED`. Then the checks you ran with results, the initial-route gzip
  on `{BASE}` and `HEAD`, and the CLS medians (A) or the rows-above-the-fold counts (B).
- Numbered issues, most severe first, each with **severity** (blocker / major / minor / nit), **file:line**, **what
  is wrong**, **evidence** (a shot path or a measurement) and **suggested fix**. Then the rest of the common Output
  list: missing deliverables, deviations from the look or the spec, "Checked and fine", and **unverified** items
  (a real iPhone, WebKit CLS (no Layout Instability API), VoiceOver).
- Say whether the shots are ready to go to Kavin. Time box: 60–90 minutes. The `worker_done` report: as the common
  file says.
