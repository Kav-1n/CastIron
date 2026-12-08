# UI-refresh — Graphite Grid restyle of components and layouts, plus the Today charts (TD-4)

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover). `AGENTS.md` and this spec win where they differ from those two files.
- Two parts that run in parallel and never edit the same file (see Split and ownership):
  - **Part A** (shell, navigation, Today, shared `ui/`): gemini-4-neon-high; reviewer claude-opus-5-5-high.
  - **Part B** (training screens, routines, history, share card): claude-opus-5-5-high; reviewer gemini-4-neon-high.
- Worktrees, branches and ports (the coordinator fills these in): A `ui-refresh-a` on `Kav1n/ui-refresh-a`, port
  {PORT_A}; B `ui-refresh-b` on `Kav1n/ui-refresh-b`, port {PORT_B}. Both branch from the local integration branch
  `Kav1n/feat-fitness-nutrition-app` once UI-theme, P2a and P2b are merged ({BASE}). Commit on your branch and push it.
- Environment: the Linux build server. Use the bash lines in `AGENTS.md` (Environment, Linux build server), not the
  PowerShell lines in `_build-common.md`; follow the server CPU rules and the kill rule there. Setup: `npm ci`, then
  `npm run data:ensure`.
- Dependencies: UI-theme merged (both parts; the tokens and Figtree). UI-glyphs merged (A9 and B6 only; Kavin
  approves the Lucide-outline redraw first, after about 12:00 UTC on 2026-12-08). CH-1 merged (A8 only). Every other
  deliverable starts at once; the dependent ones come last in each part.
- Source: Kavin's decisions of 2026-12-08: light and dark themes with System, Light and Dark (02:35 UTC); Figtree
  (02:45); direction 2, Graphite Grid, with Castiron's lavender (03:37); "well made and thought through, not generic
  or AI-looking" (04:13); the Today charts "in the summary strip", about 0.6 KB on the first screen (04:24); the glyph
  redraw in "Lucide outline style" (05:36); the muscle map moves to UI-muscles (05:38). PRD PL-9, TD-1, TD-4, PR-6
  and the charts rule in §9; ADR-0002 amendment of 2026-12-08.
- Merge order: A merges first, then B (after merging A in and doing B8). A8, A9 and B6 may follow as small commits,
  each reviewed alone, when CH-1 or UI-glyphs land late. Not in this task: the muscle map (UI-muscles; never edit
  `features/training/components/MuscleMap.tsx`), app icons and the BrandMark, new features.

## Goal
Turn the colour tokens UI-theme shipped into the Graphite Grid look Kavin picked: framed, gridded surfaces, a
banded exercise card with a glyph disc, framed 44 px number cells, more set rows on one iPhone screen, a sticky KPI
strip in the logger, a desktop Today with a toolbar and a right rail, a recessed sidebar, and the two small Today
charts of TD-4. In Kavin's hand-off words: "Keep the cool grey light theme, the deep blue-black dark theme, the
framed 44 px number cells and the extra set rows." ADR-0002 sets the rule that "Lavender is not the only identifying
feature: layout and typography carry the look." The result must feel designed, not generic. It must work in light,
dark, increased contrast and forced colours, from 320 px to wide desktop, with no new colours outside `tokens.css`.

## Read
- `docs/notes/UI-directions.md`: Direction 2 (Graphite Grid), "Implementation Hour Estimates" and "Lavender
  revision". `docs/adr/0002-frontend-stack.md`, the 2026-12-08 amendment. `docs/PRD.md` TD-1 to TD-4, PR-6 and §9
  (Charts).
- The look (read-only; W=`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt`):
  - `$W/ui-directions/.shots/directions/graphite-lavender/{today,logger,diary,desktop}-{light,dark}.png` and
    `contact-sheet.png`. The overview is `$W/ui-directions/.shots/directions/index.html`; the baseline is `before/`.
  - The mock markup and CSS: `git show origin/Kav1n/ui-directions:design-directions/logger.html` (also
    `desktop.html` and `mock-shared.css`) and `.../apps/web/public/design-directions/graphite-lavender.css`. Take
    measurements from it. Never copy its colours: use the tokens.
  - UI-theme shots: `$W/ui-directions/.shots/UI-theme/` and `$W/ui-theme-review/.shots/UI-theme-review/`.
    `docs/design/mockups/` holds the older dark mockups (the layout ideas only).
- `docs/task-specs/UI-theme.md` and `docs/notes/UI-theme.md` (the follow-ups for this task);
  `docs/notes/UI-theme-review.md` (the CLS section; on `origin/Kav1n/ui-theme-review` until it merges).
  `docs/design/tokens.md`, `components.md`, `ia.md`, `screens/today.md`, `screens/train.md` (the logger).
- Part B also reads `docs/task-specs/UI-glyphs.md` (wiring) and `docs/task-specs/CH-1.md` (`sessionTotals`). Part A
  also reads `CH-1.md` deliverables 1 and 2 (`MiniBarChart`).
- Code: `apps/web/src/ui/` (Card, ListGroup, Dialog and Sheet, Button, Tabs, inputs), `apps/web/src/app/Shell.tsx`,
  `app/router.tsx`, `app/styles.css` (`.set-row-grid`), `features/today/TodayPage.tsx`,
  `features/training/logger/` (WorkoutLoggerPage, ExerciseSlotCard, SetRow and `setRow.css`, FinishSummarySheet),
  `scripts/check-bundle.ts`.

## The look, concretely
Every value comes from a token in `apps/web/src/ui/tokens.css` (UI-theme). No hex, `rgb()`, `white` or `black` in
components.
- **Surfaces:** the canvas is `--surface-canvas`. Cards are `--surface-raised` with a 1 px `--border-subtle`,
  `--radius-md` (10 px) and at most a hairline shadow. Recessed areas (header bands, the sidebar, empty cells) are
  `--surface-sunken`. Selected items are `--surface-selected`.
- **Lines:** a hairline is 1 px `--border-subtle`, used only where the grid carries no information. Control
  boundaries that users must see (inputs, number cells, toggles) use `--border-control` (3:1 with neighbours).
- **Type:** Figtree. Titles are 700 with `--tracking-tight`. Section and KPI labels are 0.6875rem (a new
  `--text-2xs`), uppercase, 700, letter-spacing 0.06em (a new `--tracking-caps`), `--text-tertiary`. Numbers are
  `tabular-nums`. The base size stays 1rem, and iOS Dynamic Type keeps working.
- **Rhythm:** a 4 px grid (`--space-*`). Phone cards have 12 px padding and desktop cards 18–20 px. List rows are at
  least 52 px. Every target is at least 44×44.
- **Accent:** lavender (`--accent*`) only for the primary action, the active navigation item, focus and the
  selection. Teal and blue keep their meanings: energy and the Strength tier; protein and info.
- **States:** hover is `--surface-interactive-hover`, pressed is `-pressed`, and focus is a 2 px `--focus-ring`
  outline with a 2 px offset. Disabled is `--text-disabled`, never opacity alone. Every state stays visible in forced
  colours (system colours, no backgrounds carrying meaning).

## Deliverables
"Restyle, don't rename": keep roles, accessible names, heading levels, `data-testid`s, `data-ui` hooks and URLs, so
the other part's tests keep passing. Rename only if your own specs cover every use, and say so in your note.

### Part A — shell, navigation, Today, shared `ui/`
1. **A1 Shared components.** Restyle `ui/` to the look above; the public APIs stay backward compatible.
   - `Card`: the header wraps (title first, then up to three header buttons on a second line) instead of truncating.
     The title never clips at 320 px (B7c-review: the StateCards warm-up title, scrollWidth 370 > 324 at 390). Add
     an optional banded header (`--surface-sunken` with a hairline under it). The `highlight` variant becomes a 3 px
     accent bar on the left edge with a forced-colours equivalent.
   - `Sheet`: the inner Dialog gets `min-h-0`, so long content scrolls inside the sheet (B6b-2 note, line 119).
   - Button, inputs, `Tabs`, `Switch`, `ListGroup` and `ListRowContent`: 8 px radius on buttons, 52 px rows, and the
     states above.
   - *AC:* `ui/components.test.tsx` covers the wrapping header with three buttons and the long title. No component
     shows `text-overflow` on a title at 320 px. Contrast holds in all four token states.
2. **A2 Page header.** A new `ui/PageHeader.tsx` (title, optional subtitle, optional back link, up to two actions)
   that wraps rather than truncates. Part A adopts it in the Today, Body, Targets, nutrition Library and Account
   headers (header lines only; after CH-1 also Diary and `progress/chrome.tsx`). Part B adopts it in B8. *AC:* one
   `h1` per page, unchanged text and level; the back link is a 44×44 target with an accessible name.
3. **A3 Shell and navigation** (`app/Shell.tsx`).
   - Desktop: a recessed 248 px sidebar (`--sidebar-w`). The active item has a 3 px accent bar plus a weight change,
     so it does not rely on colour alone. Keep the "Sidebar navigation", "Primary navigation" and "Secondary
     navigation" landmarks.
   - Phone: a 56 px tab bar (`--tabbar-h`) above the safe area. The active tab has the accent icon and label plus an
     indicator shape. In forced colours the active tab keeps a visible label backplate (K26).
   - The "Active session controls" aside and `ActiveWorkoutBar`, restyled to match.
   - *AC:* every `e2e/shell.spec.ts` and `smoke.spec.ts` check passes unchanged; K26 is fixed and has a test.
4. **A4 Today header and toolbar** (`features/today/TodayPage.tsx`; strings move to a new `features/today/copy.ts`).
   - The h1 shows the full title at 320, 360, 390 and 430 px with every sync label, and the Customize button does not
     move when the sync label changes (b8-fix-round3). Drop `truncate` and use the A2 header.
   - Quick actions: on desktop, one row of compact toolbar buttons; on phone a 2- or 3-column grid of 44 px or taller
     buttons. Each remains one tap (TD-2).
   - From 1200 px, the cards sit in a main column plus a right rail of about 336 px, rendered as an `<aside>` with a
     heading. Placement comes from a Today-owned map by card id in a new `features/today/layout.ts` (rail:
     `body.weightTrend` and `progress-summary`), so feature `index.ts` files do not change. Below 1200 px everything
     is one column. DOM order equals visual order. Customize (hide and reorder) still works in both regions.
   - *AC:* `TodayPage.test.tsx` covers the rail map and the copy module; tab order follows the visual order.
5. **A5 No layout shift on Today.** Every lazy Today card reserves its final height before it loads.
   - Replace `fallback={null}` in `body/TodayCardEntry.tsx`, `progress/TodayCardEntry.tsx` and `app/router.tsx`.
   - Size the skeletons in `training/hosts.tsx` (`TrainingTodayCardHost` only) and the Today fallbacks in
     `nutrition/lazy.tsx` to the cards' real heights, per breakpoint.
   - Notices (order 5 and 10) must not push content down after the first paint.
   - *AC:* CLS under 0.05 at 390×844 and 1440×900 (median of 5 cold loads, Chromium, `layout-shift` entries without
     recent input) in four states: default, numbers-light, a notice due, and empty. Today it is 0.129 at 390 (UI-theme
     review). A new Chromium-only guard in `e2e/ui-refresh-today.spec.ts` fails above 0.05.
6. **A6 Today cards.** Restyle nutrition and water (`features/nutrition/today/`), the workout card
   (`features/training/today/`), weight trend, progress and the notices (`features/settings/today/`,
   `features/account/today/`, `features/targets/TodayCards.tsx`) with the A1 Card. Keep them calm: one figure per
   card leads, with labels in the caps style. *AC:* the existing Today tests pass; numbers-light still hides numbers.
7. **A7 TD-4 sparkline** (needs no CH-1). Move the body `Sparkline` out of `MeasurementsPanel.tsx` into
   `features/body/Sparkline.tsx` (MeasurementsPanel changes only its import). Show about 30 days of trend weight in
   `TodayWeightCard`.
   - Inline SVG with a fixed size and `role="img"`. The accessible name is a text summary (for example "Trend 81.4 kg,
     down 0.6 kg in 30 days", built with `lib/format.ts`). A native data table sits behind a disclosure (PR-6).
   - Hidden in numbers-light mode (WB-2). Fewer than two points shows the existing empty text, not a flat line.
   - *AC:* unit tests for the summary, the table, numbers-light and the empty case.
8. **A8 TD-4 training bars** (after CH-1). In `progress/TodayCard.tsx` (`progress-summary`, the "Strength & sets"
   rail card), show this week's training as one bar per day with CH-1's `@/ui/MiniBarChart` (imported by file; do not
   edit it).
   - The week starts on the `weekStart` setting. The value is completed working sets per day, warm-ups excluded, from
     the same source as `useWeeklyVolume`.
   - A past day without a workout is an empty slot labelled "No workout"; future days are `null`. Today's bar has a
     non-colour cue (an outline or a label).
   - A summary such as "9 sets over 3 days this week", and the table view MiniBarChart provides.
   - *AC:* unit tests for week boundaries (including DST and `weekStart`), warm-up exclusion and the empty week.
9. **A9 Glyph discs on Today** (optional, after UI-glyphs). Today's workout card may show 32 px
   `ExerciseGlyphBadge`s for the first exercises of the planned routine, decorative (`aria-hidden`), with no height
   change (A5).

### Part B — training screens, routines, history, share card
1. **B1 Exercise card** (`logger/ExerciseSlotCard.tsx`).
   - A banded header (`--surface-sunken`, hairline under it, 10×12 px padding) with the grip, a 40 px disc slot
     (empty until B6; reserve no space before then), the name (about 15.5 px, 700, wraps; never truncates), the
     subtitle (for example "Chest · Barbell", tertiary) and the ••• menu.
   - Then the rest row (`RestPresetControl variant="row"`) and notes with 12 px inline padding, and a micro-header
     row (Set, Previous, kg, Reps, ✓) in the caps style.
   - The footer: a full-width bordered Add set button (8 px radius), then Warm-ups and Plates.
   - The focused card keeps an accent border plus a non-colour cue.
2. **B2 Framed number cells** (`logger/SetRow.tsx`, `logger/setRow.css`).
   - Cells are `--surface-sunken`, 44 px tall, `--radius-sm`, with a 1 px `--border-control` boundary (3:1; the
     mock's subtle border fails). Focus uses the focus ring.
   - A completed row gets a 3 px `--status-success` left bar plus `--status-success-soft`; its cells turn raised.
     The forced-colours rule in `tokens.css` (`[data-ui='set-row'][data-completed]`) is A's file: ask A if it must
     change.
   - Keep the container-query reflow stages 0–3 with 0 px overflow (`docs/design/tools/setrow-reflow.mjs`).
   - *AC:* `e2e/training-setrow-reflow.spec.ts` passes; every cell and the ✓ button is 44×44 or larger.
3. **B3 More set rows** (layout density). At 390×844, with a two-exercise workout, at least one more set row is
   visible above the fold than on {BASE}; the target is two. Measure before and after, and record both in the note.
   Do not get there by shrinking targets or type below the rules.
4. **B4 KPI strip** (a new `logger/WorkoutKpiStrip.tsx`).
   - Under the logger header: a sticky strip with Duration, Volume and Sets in a `--radius-lg` frame with dividers.
     Labels are in the caps style; values are 1.0625rem, 700, `tabular-nums`.
   - Volume uses the same helper as the finish summary (CH-1's `training/sessionTotals.ts` when merged, else
     `workoutStats`), so the two figures are equal.
   - The duration tick lives inside the component (no page re-render each second) and is not a live region.
   - The header's workout name never collapses: at 390 px a long name wraps to two lines or scrolls inside its input,
     including on completed workouts (HV-1-review nit 8; `screens/train.md:163`).
   - *AC:* unit tests for the equality with the finish summary and the isolated tick; the strip and header stay
     usable at 320 px and 200% zoom.
5. **B5 Other training screens.** Restyle the Train hub, routines (list, detail, editor), programs, history, the
   exercise library and detail, the AddExerciseSheet, FinishSummarySheet and the plate calculator with the A1
   components and the look. Do not touch the exercise muscle map.
6. **B6 Glyph discs** (after UI-glyphs merges and Kavin approves the redraw). Use `ExerciseGlyphBadge` from
   `features/training/components/MovementGlyph.tsx`: 40 px in the logger card, 32 px in the routine editor and detail,
   the AddExerciseSheet, programs and history rows. Decorative (`aria-hidden`); the exercise name stays the
   accessible name.
7. **B7 Share-card palette** (`share/renderShareCard.ts`). The card follows the active theme through the `:root`
   tokens. Fix the stale "dark-theme tokens" comment, and test the render in both themes (contrast of the text it
   draws, 4.5:1). A fixed palette is an open question for Kavin; it would need a token from Part A.
8. **B8 After A merges.**
   - Move `history/HistoryPage.tsx` back onto `Card` with three header buttons (HV-1 note line 160, HV-1-review line
     193).
   - Remove the FinishSummarySheet `max-h-[calc(90dvh-11rem)]` workaround now that Sheet has `min-h-0`.
   - Adopt `PageHeader` in the training pages, then retake every B screenshot.

### Routed follow-ups
| Follow-up | Evidence | Deliverable |
|---|---|---|
| Card header wraps three buttons | `docs/notes/HV-1.md:160`, `docs/notes/HV-1-review.md:193` | A1 |
| HistoryPage back onto Card | `HistoryPage.tsx:324-329`, the HV-1 notes | B8 |
| Card title truncation | `docs/notes/B7c-review.md:118` | A1 |
| Sheet `min-h-0` | `docs/notes/B6b-2.md:119`, `docs/notes/B6b-2-review.md:81` | A1, B8 |
| Today title must not truncate | `docs/notes/server-handoff/server/b8-fix-round3.txt` | A4 |
| Long exercise and workout names in the logger | `docs/notes/HV-1-review.md:76`, `screens/train.md:163` | B1, B4 |
| Today CLS of about 0.11–0.13 | UI-theme review (CLS), UI-theme note line 153 | A5 |
| Share-card palette | UI-theme note lines 91 and 151 | B7 |

## Split and ownership
| File or folder | Owner | Note |
|---|---|---|
| `apps/web/src/ui/**` (also `tokens.css`, `components.test.tsx`) | A | B asks A for changes; never edits |
| `apps/web/src/app/**` (Shell, router, `styles.css` with `.set-row-grid`) | A | B asks for `.set-row-grid` changes |
| `features/today/**`, the Today cards in nutrition, settings, account, targets, body, progress | A | see paths |
| `features/training/today/**` and `features/training/hosts.tsx` | A | hosts: the Today fallback only |
| `features/nutrition/lazy.tsx`, `features/body/MeasurementsPanel.tsx` | A | the Today fallbacks; one import |
| `features/training/components/ActiveWorkoutBar.tsx`, `ActiveWorkoutSlot.tsx` | A | shell chrome |
| the rest of `features/training/**`, including `index.ts` and `copy.ts` | B | |
| `docs/design/tokens.*`, `components.md`, `ia.md`, `screens/today.md`, `tools/contrast.mjs` | A | |
| `docs/design/screens/train.md` | B | |

Both parts start from {BASE}. A merges first. B then merges the integration branch in, does B8, reruns its checks
and shots, and merges second. If CH-1 is not merged when A is otherwise ready, A merges without A8 and delivers it
as a follow-up commit. A9 and B6 wait for UI-glyphs and Kavin's approval of the redraw. A new colour token is a last
resort: only Part A adds it, in all four states plus forced colours, with the contrast checks extended. Shape, type
and spacing tokens (`--text-2xs`, `--tracking-caps`, `--sidebar-w` 248 px) are A's to add early; B uses them after
A1 is pushed, or uses the literal values until then and swaps them in B8.

## Rules
- TypeScript strict; no `any`, no `@ts-ignore`. Import `@/ui/X` by file (keep the barrel lean).
- WCAG 2.2 AA in light, dark, both increased-contrast modes and forced colours: text 4.5:1; UI parts, chart marks and
  focus rings 3:1. Information never relies on colour alone.
- Targets are at least 44×44. Content reflows at 320 px without horizontal scrolling (the set-row stages are the
  only planned reflow) and works at 200% zoom. Motion uses `motion-safe:` only and respects reduced motion.
- Responsive from 390×844 through 1440×900 and wider (check 1920×1080). Safe areas hold on iPhone.
- Today CLS stays under 0.05 at 390 and 1440 (A5).
- The strict CSP stays (`style-src 'self'`): no inline `<style>` or style strings. A React `style` prop for a computed
  size is fine.
- Copy in copy modules (`features/today/copy.ts`, `features/training/copy.ts`); numbers via `lib/format.ts`;
  numbers-light respected everywhere.
- Bundle (initial route, `npm run check:bundle` against {BASE}; measure the base first): Part A at most +0.3 KB, plus
  about 0.6 KB for TD-4, so at most +0.9 KB in total. Part B at most +0.3 KB (expected about 0; training is lazy).
  Report lazy chunk sizes for the logger and Today cards before and after.
- No new dependencies.

## Tests
- **Part A unit:** `ui/components.test.tsx`, `app/Shell.test.tsx`, `features/today/TodayPage.test.tsx`,
  `CustomizeTodaySheet.test.tsx`, `todayCardsStorage.test.ts`, `features/body/TodayCard.test.tsx`,
  `WeightTrendCard.test.tsx`, `features/progress/TodayCard.test.tsx`; new tests for `PageHeader`, `Sparkline` and
  the week bars. If a Today card's locator changes, also `training-ui.test.tsx` and `training-logger.test.tsx`
  (they render TrainingTodayCard): ask B first, because those files are B's.
- **Part A E2E:** `shell.spec.ts`, `smoke.spec.ts`, `theme.spec.ts`, `nutrition-today.spec.ts`,
  `body-weight.spec.ts`, `progress-overview.spec.ts`; also run `checkin-states.spec.ts`,
  `wellbeing-wellbeing.spec.ts` and `onboarding-flow.spec.ts` (they pass through Today and the shell). New
  `e2e/ui-refresh-today.spec.ts`: the CLS guard, the rail at 1440 and one column at 390, the full title, axe on
  Today in both themes.
- **Part B unit:** `training-logger.test.tsx`, `training-ui.test.tsx`, `training-fixround.test.tsx`,
  `logger/hv1-integration.test.tsx`, `routines/hv2-integration.test.tsx`, `share/share.test.ts`,
  `components/RestPresetControl.test.tsx`, `history/hv1-dst.test.tsx`, `programs/b6b1-integration.test.tsx`,
  `progression/b6b2-integration.test.tsx`; new tests for `WorkoutKpiStrip`.
- **Part B E2E:** `training-logger`, `training-setrow-reflow`, `training-repeat-times`, `training-rest-estimate`,
  `training-share`, `training-deload`, `training-routines`, `training-programs`, `training-library-gyms`,
  `progress-exercise`, and after UI-glyphs `training-glyphs`. New `e2e/ui-refresh-training.spec.ts`: the KPI strip
  (sticky, values, 320 px), a long workout and exercise name at 390, the rows-above-the-fold count, axe on the logger
  and a routine in both themes.
- **Axe** in light and dark on every changed screen (`expectNoAxeViolations`), and one forced-colours pass each for
  Today and the logger.
- **Screenshots** in `.shots/UI-refresh/A/` and `.shots/UI-refresh/B/`. Light and dark at 390×844 and 1440×900 for
  every changed screen, plus forced colours and 320 px for Today and the logger. Add a `contact-sheet.png` per part.
  They go to Kavin through the coordinator before the merge; his OK is a merge gate.
- **Server rules:** while building, run `npx prettier --check` on changed files, `npm run lint:changed`,
  `npm run typecheck`, and the Vitest files you touch. Run `npm run build` once, then `npm run check:bundle`. Run one
  spec file per Playwright run with `--workers=1` under `timeout`, on desktop-chromium. Use iphone-webkit, under
  `nice -n 10`, only for the sticky header and strip, safe areas and the tab bar. No full CI, E2E or coverage runs
  (heavy runs only through `scripts/heavy.sh`, and only if the coordinator asks); the coordinator's batch CI is the
  gate.

## Allowed paths
- **Part A:** `apps/web/src/ui/**`; `apps/web/src/app/**`; `apps/web/src/features/today/**`;
  `features/nutrition/today/**` and the Today fallbacks in `features/nutrition/lazy.tsx`;
  `features/training/today/**`, the `TrainingTodayCardHost` block in `features/training/hosts.tsx`,
  `features/training/components/ActiveWorkoutBar.tsx` and `ActiveWorkoutSlot.tsx`;
  `features/settings/today/**`, `features/account/today/**`, `features/targets/TodayCards.tsx`;
  `features/body/TodayWeightCard.tsx`, `TodayCardEntry.tsx`, `Sparkline.tsx` (new) and its test, and the import line
  in `MeasurementsPanel.tsx`; `features/progress/TodayCard.tsx`, `TodayCardEntry.tsx`, a new `features/progress/today/`
  and the tests; the header lines of `features/body/BodyPage.tsx`, `features/targets/TargetsPage.tsx`,
  `features/nutrition/library/LibraryPage.tsx`, `features/account/AccountPage.tsx`, and after CH-1
  `features/nutrition/diary/DiaryPage.tsx` and `features/progress/chrome.tsx`; the E2E specs listed under Part A and
  `e2e/ui-refresh-today.spec.ts` (new); `docs/design/tokens.css`, `tokens.md`, `components.md`, `ia.md`,
  `screens/today.md`, `tools/contrast.mjs`; `docs/notes/UI-refresh-A.md`.
- **Part B:** `apps/web/src/features/training/**` except what Part A owns above (`today/`, `hosts.tsx`,
  `ActiveWorkoutBar.tsx`, `ActiveWorkoutSlot.tsx`) and `features/training/components/MuscleMap.tsx`; the
  `training-*.spec.ts` files, `progress-exercise.spec.ts` and `e2e/ui-refresh-training.spec.ts` (new);
  `docs/design/screens/train.md`, `docs/design/tools/setrow-reflow.mjs`; `docs/notes/UI-refresh-B.md`.
- Not allowed (both): `packages/core`, `db/`, `sync/`, `lib/` (except reading), `sw.ts`, `apps/server` and the CSP
  headers, root configs and thread caps, `package.json`, the coordinator-owned docs, and the other part's files. If
  you need a change in one of them, stop and ask the coordinator.

## Done
Your part's deliverables are built (the dependent ones, or a note that they wait for CH-1 or UI-glyphs). The
targeted checks pass, the bundle is within the rule, and the screenshots and contact sheet are in your
`.shots/UI-refresh/<part>/`. Your note `docs/notes/UI-refresh-<A|B>.md` is committed and pushed. It covers the
outcome, files changed, commands run with results, the CLS medians (A) or the rows-above-the-fold counts (B), the
bundle before and after, any token added with its ratios, decisions, open issues and follow-ups. Then send
worker_done with the commit hash, the checks and the bundle figure.
