VERDICT: FIX NEEDED

Independent review of UI-refresh Part B round 1 (`Kav1n/ui-refresh-b-review` at `8d47788` vs merged base `c706f2d`,
34 changed files). Scope, ownership, tokens (zero colour literals), architecture rules, forced-colours handling on set
rows, share-card theme contrast, and automated checks are clean, and the Graphite Grid restyle looks sharp overall.
Four real defects hold sign-off and the screenshots for Kavin: a Tailwind CSS v4 utility-order conflict that prevents
the KPI strip's Duration value from rendering in lavender (`--accent-text`), a wake-lock indicator whose only sighted
explanation is an HTML `title` tooltip unreachable on iPhone/touch and keyboard, Tailwind v4 overrides silently
dropping `px-0`/`text-fg-muted`/`rounded-[8px]` on `ui/Button`, and line-3 ascender bleed inside `WorkoutNameField`.

## Checks run

All commands ran from `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/p2b-polish` on Node 26.14.0 with
`E2E_PORT=4964`.

| Check | Result |
|---|---|
| `npm run data:ensure` | PASS (manifest present) |
| `npm run typecheck` | PASS (all workspaces, root, and `e2e/`) |
| `npm run lint:changed` | PASS (31 files, 0 problems) |
| `npx prettier --check $(git diff --name-only c706f2d...HEAD)` | PASS (all matched files clean) |
| `node docs/design/tools/contrast.mjs` | PASS (468 contrast + CVD checks) |
| `npx vitest run` (12 Part B test files) | PASS (12 files, 119/119 tests) |
| `npm run build` then `npm run check:bundle` | PASS (183.00 KB gzip, +0.00 KB vs BASE `c706f2d`) |
| `setrow-reflow.mjs` (HEAD & BASE `c706f2d`) | Exit 1 on BOTH (4 px cell, 0 row/page; Linux DejaVu — no reg.) |
| `e2e/ui-refresh-training.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (11/11; `rows-above-fold: 6`) |
| `e2e/ui-refresh-training.spec.ts` (`iphone-webkit`, 5 tests) | 4/5 first run (59 px); PASS solo (`rows: 6`; Issue 9) |
| `e2e/training-setrow-reflow.spec.ts` (`desktop-chromium`) | PASS (1/1) |
| `e2e/training-logger.spec.ts` (`desktop-chromium`) | PASS (5/5) |
| `e2e/training-share.spec.ts` (`desktop-chromium`) | PASS (1/1) |
| `e2e/training-routines.spec.ts` (`desktop-chromium`) | PASS (2/2) |
| `e2e/training-programs.spec.ts` (`desktop-chromium`) | PASS (6/6) |
| `e2e/training-repeat-times.spec.ts` (`desktop-chromium`) | PASS (4/4) |
| `e2e/training-deload.spec.ts` (`desktop-chromium`) | PASS (4/4) |
| `e2e/training-rest-estimate.spec.ts` (`desktop-chromium`) | PASS (3/3) |
| `e2e/charts.spec.ts -g "TR-15"` (`desktop-chromium`) | PASS (5/5) |
| `e2e/db-csp.spec.ts` (`desktop-chromium`) | PASS (1/1) |
| Custom review probes (`.shots/UI-refresh-B-review/`) | Chromium & WebKit (colours, targets, 80-ch, wake lock, HC) |

## Bundle (BASE `c706f2d` vs HEAD `8d47788`)

Measured from a clean temporary worktree `/tmp/ui-refresh-b-base` at `c706f2d` (removed after measurement).

| Metric | BASE `c706f2d` | HEAD `8d47788` | Delta |
|---|---:|---:|---:|
| Initial-route JS (`check:bundle`) | 183.00 KB (542.97 raw) | 183.00 KB (542.97 raw) | **+0.00 KB** (PASS; cap +0.3) |
| Shared `index-*.css` (Vite / zlib) | 14.64 kB / 14.10 KiB | 15.35 kB / 14.78 KiB | **+0.71 kB** (+0.68 KiB) |
| `WorkoutLoggerPage-*.js` (Vite/zlib) | 34.10 kB / 33.06 KiB | 35.99 kB / 34.92 KiB | **+1.89 kB** (+1.86 KiB) |
| `WorkoutLoggerPage-*.css` (Vite/zlib) | 0.94 kB / 0.92 KiB | 1.05 kB / 1.02 KiB | **+0.11 kB** (+0.10 KiB) |

Note: `UI-refresh-B.md` reports `WorkoutLoggerPage` at 35.73 KB (+1.63 KB) and `index.css` at 15.32 KB (+0.68 KB); the
small upward drift in `WorkoutLoggerPage` (+0.26 KB) is consistent with commit `dd2e633` (`SunMedium` and
`WorkoutNameField` rAF) landing after the table was compiled. `check:bundle` counts initial JS only, so both CSS and
lazy JS deltas are reported here for the coordinator.

## Rows above the fold (B3, 390×844, two-exercise workout)

Measured with the same seeded two-exercise workout (4 working sets each) above the floating "Active session controls"
aside (`fold = 718 px`).

| Commit / browser | Rows above fold | Header height | Fold Y | Delta vs BASE `c706f2d` |
|---|---:|---:|---:|---|
| Author's BASE `db8d182` (reported in note) | 5 | — | — | — |
| BASE `c706f2d`, `desktop-chromium` (measured) | 5 | 71 px | 718 px | baseline |
| BASE `c706f2d`, `iphone-webkit` (measured) | 4 | 89 px | 718 px | baseline (wake lock wrapped subtitle) |
| HEAD `8d47788`, `desktop-chromium` (measured) | **6** | — | — | **+1** (meets B3 >= +1) |
| HEAD `8d47788`, `iphone-webkit` (measured) | **6** | — | — | **+2** vs `c706f2d` (+1 vs `db8d182`) |

Target and type check for B3: every set cell, set badge, `✓` switch, rest button, `•••` button, and footer button is
>= 44×44 px with zero overlapping hit targets (`overlaps: []` across 61 controls at 390×844). Exercise card titles
moved from `--text-lg` (18 px) to `0.96875rem` (15.5 px), which B1 explicitly specifies ("about 15.5 px, 700").
`WorkoutNameField` is 36 px tall on a 1-line name, identical to BASE `c706f2d`'s `<input>` (`nameInputH: 36`), so no
target shrank to reach 6 rows (see Issue 5 for the pre-existing <44 px height).

## Issues

### 1. Wake-lock status uses a bare 12 px sun glyph whose only sighted label is an unreachable `title` tooltip
- **Severity:** major
- **Location:** `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:421-430`
- **What is wrong:** To stop `" · Wake lock on"` from wrapping the header subtitle on iPhone, the text was moved into
  `.sr-only` and a native HTML `title` attribute on a non-focusable `<span>`, leaving only a 12×12 px `SunMedium` icon
  next to the date (`"Today · Tue, Dec 8 · ☀️"`). Screen readers still hear `"Wake lock on"`, but native `title`
  tooltips never appear on iOS/touch devices (the primary platform where wake lock is active) and cannot be reached by
  keyboard (`tabIndex: -1`). A bare sun glyph next to a date reads as weather or light theme rather than screen wake
  lock, so sighted iPhone and keyboard users have no way to learn what it means.
- **Evidence:** Probe `WAKE_LOCK[iphone-webkit]`: `{"found":true,"title":"Wake lock on","tabIndex":-1,"srText":"Wake
  lock on","visibleText":"·","svgSize":{"w":12,"h":12}}`; screenshot `.shots/UI-refresh-B-review/probe-ex80-320.png`.
- **Suggested fix:** Use a short visible label that does not wrap the subtitle (e.g. `" · Awake"`), or restore
  `" · Wake lock on"` once Part A hides `ActiveWorkoutBar` on the logger route at 390 px (freeing ~64 px). If a compact
  glyph is kept, make it a 44×44 focusable/tappable disclosure button rather than a bare `<span>` with `title`.

### 2. KPI strip Duration renders in primary text colour instead of lavender due to Tailwind v4 cascade order
- **Severity:** major
- **Location:** `apps/web/src/features/training/logger/WorkoutKpiStrip.tsx:35,70`
- **What is wrong:** `VALUE` includes `text-fg`, and Duration renders `className={`${VALUE} text-accent-text`}`. In
  Tailwind CSS v4, cascade precedence follows generated stylesheet order rather than class-list order; `text-fg`
  appears after `text-accent-text` in `index.css` and overrides it. Duration therefore paints in `--text-primary`
  (`#14181f` light / `#f1f4f8` dark) instead of `--accent-text` (`#543ba8` / `#cabcfc`), matching neither the code's
  intent nor the Graphite Grid target screenshots (`graphite-lavender/logger-{light,dark}.png`).
- **Evidence:** Probe `KPI_COLORS[desktop-chromium/light]`: `durationColor: "rgb(20, 24, 31)"` (same as `volumeColor`;
  `--accent-text` is `#543ba8`), `dark`: `durationColor: "rgb(241, 244, 248)"` (same as `volumeColor`; `--accent-text`
  is `#cabcfc`); identical on `iphone-webkit`. Visibly black/white in the author's
  `after/logger-390x844-{light,dark}.png`.
- **Suggested fix:** Remove `text-fg` from `VALUE` and pass `text-accent-text` on Duration and `text-fg` on Volume and
  Sets.

### 3. Tailwind v4 cascade silently drops `px-0`, `text-fg-muted`, and `rounded-[8px]` overrides passed to `ui/Button`
- **Severity:** minor
- **Location:** `apps/web/src/features/training/components/look.ts:49`; `logger/ExerciseSlotCard.tsx:1174`;
  `programs/ProgramsPage.tsx:237`; `routines/RoutinesPage.tsx:418,450,466,480`
- **What is wrong:** `ui/Button` applies `rounded-[var(--radius-md)]` (10 px), `px-3` (12 px), and `text-fg`. Passing
  conflicting utilities via `className` loses in Tailwind v4's CSS order:
  - On `RoutinesPage`, the three `ICON_ACTION` buttons (`Duplicate`, `Folder`, `Archive`/`Unarchive`) compute
    `padding: 0 12px` instead of `0`, `color: rgb(20, 24, 31)` (`--text-primary`) instead of `--text-secondary`, and
    `border-radius: 10px` instead of `8px`.
  - On `ExerciseSlotCard` (`Add set`, specified as 8 px radius in B1), `ProgramsPage` (`Preview & start`), and
    `RoutinesPage` (`Start`), `rounded-[8px]` computes to `10px`.
- **Evidence:** `ROUTINE_TIP_320`: `btnPadding: "12px / 12px"`, `btnColor: "rgb(20, 24, 31)"` (vs `--text-secondary`
  `#4a5360`); `PROBE3_CHECK`: `addSetRadius: "10px"`; visible in `.shots/UI-refresh-B-review/probe-routine-tip-320.png`.
- **Suggested fix:** Use `IconButton` from `@/ui/Button` (which omits `px-3`) for the routine card icon actions and put
  `text-fg-muted` on the icon `<svg>` (or wrap with `group-hover:text-fg`). For `rounded-[8px]` on `ui/Button`, either
  drop the no-op override until A1 updates `ui/Button` to 8 px in B8, or use Tailwind's `!rounded-[8px]` if 8 px is
  desired before B8.

### 4. `WorkoutNameField` clips line-3 ascenders inside its bottom padding when a long name exceeds two lines
- **Severity:** minor
- **Location:** `apps/web/src/features/training/logger/WorkoutNameField.tsx:26,81`
- **What is wrong:** `fitToContent` caps height to `lineHeight * 2 + padding + borders` while the `<textarea>` has
  `py-[5px]`. When a 60+ character name wraps onto a third line, the top ~5 px of line 3's ascenders bleed into the
  bottom padding inside the scroll viewport and are sliced mid-glyph just under line 2.
- **Evidence:** Visible in the author's `after-long/logger-390x844-light.png` directly below `"day with paused"` (top
  pixels of `"b"`, `"h"`, `"d"` peeking out); confirmed by `NAME_FIELD_390`: `clientHeight: 57, scrollHeight: 104,
  lineHeight: "23.4px", paddingTop: "5px", paddingBottom: "5px"`.
- **Suggested fix:** Move vertical spacing from inner `py-[5px]` to outer `my-[5px] py-0` (or keep inner padding 0 when
  clamped to `MAX_LINES`) so the scroll viewport terminates cleanly at the bottom of line 2.

### 5. `WorkoutNameField` renders at 36 px tall for single-line workout names (below the 44×44 target rule)
- **Severity:** minor
- **Location:** `apps/web/src/features/training/logger/WorkoutNameField.tsx:81`
- **What is wrong:** `min-h-[36px]` preserves BASE `c706f2d`'s 36 px `<input>` height (so nothing shrank for B3), but
  this is a new interactive component whose 1-line hit target (36 px) sits 8 px below Castiron's 44×44 px rule.
- **Evidence:** `PROBE3_CHECK`: `shortNameHeight: 36` on `"Upper A"`; visibly shorter than the adjacent 44 px back link
  in `after/logger-390x844-forced-light.png`.
- **Suggested fix:** Increase `min-h-[36px]` to `min-h-[44px]` (verifying 6 rows remain above the fold at 390×844, or
  once Part A hides `ActiveWorkoutBar` on the logger route).

### 6. `RoutinesPage` `TIP` lacks forced-colours border and Escape dismissal; phone shows selection ring
- **Severity:** minor
- **Location:** `apps/web/src/features/training/components/look.ts:52-53`; `routines/RoutinesPage.tsx:378,450-496`
- **What is wrong:** (a) `TIP` uses `bg-fg text-surface-raised` with no border, so under `forced-colors: active` it
  renders with no visible boundary over the card content behind it; it is also `pointer-events-none` and cannot be
  dismissed with `Escape` (WCAG 2.2 SC 1.4.13). (b) On `RoutinesPage.tsx:378`, `isSelected` applies `border-accent
  outline-1 outline-accent` at all widths, drawing a selection ring around the first routine card on phone (`390 px`)
  where no desktop inspector pane exists (`HistoryPage.tsx:250` properly gates selection with `lg:`).
- **Evidence:** `look.ts:52-53`; `RoutinesPage.tsx:378`; author's `after/routines-390x844-light.png` (`Lower A` card
  shows the purple selection border on phone).
- **Suggested fix:** Add `forced-colors:border forced-colors:border-[CanvasText]` to `TIP` (or use a React Aria
  `TooltipTrigger`/`Tooltip` for SC 1.4.13), and prefix `RoutinesPage`'s selected border/outline with `lg:`.

### 7. Logger header wraps `kg` and `Finish` onto a second row at 320 px even for short titles
- **Severity:** nit
- **Location:** `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:1460`
- **What is wrong:** `flex-[1_1_10rem]` (160 px basis) on the back+name group plus `kg` and `Finish` (~145 px) exceeds
  the 296 px inner width at 320 px, forcing `kg` and `Finish` onto a left-aligned second line even for `"Upper A"`,
  adding ~48 px to the sticky header.
- **Evidence:** Author's `after/logger-320x700-light.png`.
- **Suggested fix:** Lower the basis (e.g. `flex-[1_1_7.5rem]`) so short titles stay on one row at 320 px while long
  names and 200% text still wrap cleanly.

### 8. Caps-label literals appear outside `look.ts`, and hand-off logger chunk figure is slightly stale
- **Severity:** nit
- **Location:** `logger/WorkoutKpiStrip.tsx:33`, `logger/setRow.css:37,41`, `programs/ProgramsPage.tsx:131`,
  `components/look.ts:7`, `docs/design/screens/train.md:288-289`, `docs/notes/UI-refresh-B.md:81,93`
- **What is wrong:** `look.ts:7` and `train.md:288-289` state B8 swaps `--text-2xs` and `--tracking-caps` in `look.ts`
  only, but `WorkoutKpiStrip.tsx:33`, `setRow.css:37,41`, and `ProgramsPage.tsx:131` also hard-code `0.6875rem` and
  `0.06em`. Also `UI-refresh-B.md` lists `WorkoutLoggerPage` JS as 35.73 KB (+1.63 KB) vs the current HEAD build of
  35.99 kB Vite gzip (+1.89 kB).
- **Evidence:** Diff scan and fresh `npm run build` on `c706f2d` and `8d47788`.
- **Suggested fix:** Reuse `CAPS_LABEL` in `WorkoutKpiStrip.tsx` and `ProgramsPage.tsx`, note `setRow.css` in the B8
  swap checklist, and update the logger chunk figure in the hand-off note.

### 9. `e2e/ui-refresh-training.spec.ts` can flake on `iphone-webkit` right after viewport + 200% font resize
- **Severity:** nit
- **Location:** `e2e/ui-refresh-training.spec.ts:286-293`
- **What is wrong:** On our first `iphone-webkit` run, `[TR-3] the header and strip reflow at 320 px and with 200%
  text` failed at line 293 (`page overflow at 390 px, 200% text: Expected 0, Received 59`). A solo rerun passed, and our
  probe with a short settle delay measured `0 px` on `iphone-webkit`. The test resizes `320 -> 390`, sets
  `fontSize = '200%'`, and reads `scrollWidth` immediately before `WorkoutNameField`'s rAF `ResizeObserver` and WebKit's
  container-query reflow settle.
- **Evidence:** First `iphone-webkit` run log vs solo rerun (PASS) and `OV200_390[iphone-webkit]: pageOverflow 0`.
- **Suggested fix:** Wait one animation frame (or `expect.poll`) after mutating viewport and `fontSize` before calling
  `overflowReport(page)`.

## Not yet delivered (planned)

Per the round 1 staged hand-in plan (not counted as issues):
- **B5 exercise library and exercise detail** (and the shared `ExerciseHistoryPanel` rendered in the desktop logger
  inspector at `WorkoutLoggerPage.tsx:1429`): waits for `UI-glyphs` and `UI-muscles`.
- **B6 glyph discs** (`ExerciseGlyphBadge` 40 px in logger, 32 px elsewhere): waits for `UI-glyphs` and Kavin's OK.
- **B8 after Part A merges:** `HistoryPage` back onto `Card` with wrapping header buttons, removing
  `FinishSummarySheet`'s `max-h-[calc(90dvh-11rem)]` workaround, adopting `PageHeader`, swapping literal sizes for A's
  tokens, and retaking all B screenshots.
- **Exercise-detail back link at 200% text:** deferred to the detail restyle after `UI-muscles`.
- **Finish-summary muscle map at 200% text:** hidden in the E2E check until `UI-muscles` lands its container query.

## Deviations, literal sizes, and `ui/` candidates

- **Single-row card footer (`ExerciseSlotCard.tsx:1166-1197`):** Spec B1 describes a "full-width bordered Add set
  button (8 px radius), then Warm-ups and Plates." Putting `Add set` (`flex-[1_1_7rem]`) on one row with `Warm-ups` and
  `Plates` is a sensible, documented deviation that saves a set row at 390 px (wrapping onto a second row when narrow).
- **Literal sizes awaiting B8 / Part A tokens (acceptable in round 1):**
  - `0.6875rem` + `0.06em` (`--text-2xs` / `--tracking-caps`): `look.ts:12,43`, `WorkoutKpiStrip.tsx:33`,
    `setRow.css:37,41`, `ProgramsPage.tsx:131`.
  - `0.96875rem` (15.5 px, B1 spec): `ExerciseSlotCard.tsx:948`, `RoutineEditorView.tsx:778`.
  - `1.0625rem` (17 px, B4 spec): `WorkoutKpiStrip.tsx:35`, `PlateCalculatorSheet.tsx:262`, `VolumePreviewPanel.tsx:79`.
  - `rounded-[8px]` (awaiting A1 button radius): `look.ts:49`, `ExerciseSlotCard.tsx:1174`, `HistoryPage.tsx:345`,
    `TrainHubPage.tsx:181,299,305,311,317,323`, `ProgramDetailPage.tsx:850`, `ProgramsPage.tsx:154,237,287`,
    `TrainHubProgramSections.tsx:313,407,485`, `RoutinesPage.tsx:418,434`.
- **`ui/` candidates:** `look.ts` recipes (`CAPS_LABEL`, `BAND`, `ROW`, `ROW_LIST`, `CHIP`) and `WorkoutNameField`
  (auto-growing single-line-semantic textarea) are good candidates to evaluate after Part A's `Card` and `PageHeader`
  land.

## Checked and fine

- **Scope & ownership:** All 34 changed files are strictly inside Part B's Allowed paths. `features/training/today/`,
  `hosts.tsx`, `ActiveWorkoutBar.tsx`, `ActiveWorkoutSlot.tsx`, `MuscleMap.tsx`, `movementGlyphs.ts`,
  `MovementGlyph.tsx`, `ui/`, `app/`, `tokens.css`, `db/`, `lib/`, `packages/core`, and `package.json` are untouched.
- **Colour tokens & contrast:** Zero hex, `rgb()`, `hsl()`, `white`, or `black` literals in any changed component.
  Measured `--border-control` contrast against `--surface-raised` (card) is **4.06:1** light / **4.68:1** dark /
  **9.87:1** light HC / **11.37:1** dark HC (and **3.46:1** / **4.92:1** against `--surface-sunken`), all >= 3:1;
  `--text-tertiary` on `--surface-sunken` is **4.89:1** light / **6.20:1** dark (>= 4.5:1).
- **B1 Exercise card & locators:** Banded header, subtitle (`Chest · Barbell`), rest row, caps micro-header, and
  focused card non-colour thickness cue (`borderWidth: 1px` + `outline: 2px solid`, confirmed in forced colours) work.
  An 80-character exercise name wraps cleanly at 320 px (`h2ScrollW === h2ClientW === 202`, 0 px page overflow, no
  ellipsis; `.shots/UI-refresh-B-review/probe-ex80-320.png`). All existing training E2E locators and specs pass
  unchanged.
- **B2 Number cells & forced colours:** Sunken cells with `--border-control`, completed row 3 px `--status-success` bar
  and wash with raised cells, and UI-theme's R2 forced-colours cascade fix (`@media (forced-colors: none)` guard in
  `setRow.css`, completed row omitted from `forced-color-adjust: none`) all hold. `training-setrow-reflow.spec.ts`
  passes with 0 px overflow across all 4 container widths and 0.875×–3.0× font scales.
- **B4 KPI strip:** Sticky on both `desktop-chromium` and `iphone-webkit`; volume and working-set count use CH-1's
  `computeSessionTotals` and match `FinishSummarySheet` (verified by unit tests and E2E); duration tick is isolated to
  `ElapsedValue` (`TICK_MUTATIONS` confirmed only `characterData` on `DD:kpi-strip` in the logger, no live region).
  60-character workout names wrap cleanly on both active and completed workouts at 390 px.
- **B5 Other screens:** Hub quick-access grid, recent workouts, routines, routine detail/editor/volume preview (muscle
  share bars hidden in forced colours: `["none","none","none"]`), programs, program detail, history ledger (selected
  row gets `2px solid Highlight` outline at 1440 px in forced colours), AddExerciseSheet, FinishSummarySheet, and
  PlateCalculatorSheet all match the Graphite Grid look and pass axe in light, dark, and increased-contrast modes.
- **B7 Share card:** Follows active `:root` theme; stale "dark-theme tokens" comment fixed; `share.test.ts` verifies
  every drawn text/background pair >= 4.5:1 in both light and dark; `training-share.spec.ts` passes.
- **Accessibility, CSP, offline, numbers-light, wide desktop:** Axe passes in light, dark, increased contrast (light &
  dark), and forced colours; `e2e/db-csp.spec.ts` passes (the only inline `style` prop is the computed bar width in
  `VolumePreviewPanel.tsx:124`); typing `a` in `WorkoutNameField` does not fire the Add exercise shortcut; `Escape`
  closes `PlateCalculatorSheet` and restores focus to `Plates`; `prefers-reduced-motion: reduce` collapses transitions
  to `0.01ms`; `1920×1080` has 0 px overflow on every training route; numbers-light with `lb` units shows lifting volume
  with no kcal/kJ or body-weight leak; offline set completion persists across reload.
- **P2b handover & P2a nits:** Midnight-follow test in `b6b2-integration.test.tsx`, `WorkoutTimesDialog.tsx` K33
  comment, `WorkoutLoggerPage.tsx` `handleFinishOthers`/`handleDiscardOthers`, `ShareSummaryButton.tsx` `hlc` +
  `loadType` key, `deload.test.ts` left-out `restSec: null` case, and `index.ts` comment are all verified and clean.
- **F1 pitfalls checked:** One write per user action (`WorkoutNameField` commits on blur/Enter), heading order (axe
  clean on all primary screens + sheets), numbers-light, busy buttons (`isDisabled`), no `dexie` or `@/ui` barrel
  imports, no `any`/`@ts-ignore`.

## Unverified

- Real iPhone hardware (iOS Safari standalone safe areas, Dynamic Type scaling on `rem` container queries, real screen
  wake lock, hardware touch feel).
- VoiceOver screen-reader output on iOS/macOS.
- `desktop-webkit` full E2E pass (left to coordinator's batch CI per server CPU rules).

## Screenshots for Kavin

**Not ready yet.** The coverage and layout of `.shots/UI-refresh/B/` (`after/`, `after-long/`, `before/`,
`contact-sheet.png`) are thorough, well-structured, and easy to inspect, but `after/logger-*`, `after-long/logger-*`,
and `after/routines-*` shots visibly reflect Issues 1–4 and 6 (black/white Duration KPI instead of lavender, clipped
line-3 ascenders in the long workout name, un-muted routine icon buttons, and the selection border on mobile Routines).
Fix those issues and retake the affected shots before sending to Kavin.
