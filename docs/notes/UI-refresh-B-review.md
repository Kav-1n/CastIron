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


## Re-review 1

VERDICT: PASS

Re-review of Part B fix round 1 (`origin/Kav1n/ui-refresh-b` at `e162ece`, merged cleanly into
`Kav1n/ui-refresh-b-review`, covering commits `967edf8`, `be9d5f7`, `bb2ec04`, `ff37988`, `e162ece` over `248fd1c`;
integration merge `248fd1c` at `dbb8740` touched no training files and resolved cleanly). All 9 round-1 issues are
**fixed**, `IconAction` meets the full accessibility and bundle bar, rows above the fold remain **6** with **2.4 px**
margin on Chromium and WebKit (wake lock held and off), and the retaken screenshots are ready for Kavin's early look.
One new Minor (the `iphone-webkit` forced-colours test skip in `e2e/ui-refresh-training.spec.ts:549`) is logged to be
fixed in B8 before Part B merges; per coordinator guidance it does not block PASS.

### Round-1 issue status (9 of 9 fixed)

1. **Issue 1 (major) — Fixed:** `WorkoutLoggerPage.tsx:203-205,1492-1495`, `copy.ts:15` show visible
   `"Today · Screen awake"` (14.4 px single line at 390 px; `SunMedium` removed). `headerShowsText('Screen awake')`
   passes on Chromium & WebKit; break-and-revert confirmed.
2. **Issue 2 (major) — Fixed:** `WorkoutKpiStrip.tsx:33,70,87,96` drops `text-fg` from `VALUE`; Duration uses
   `text-accent-text`, Volume/Sets `text-fg`. Verified `rgb(84, 59, 168)` (light) and `rgb(202, 188, 252)` (dark),
   visible in retaken shots; break-and-revert confirmed.
3. **Issue 3 (minor) — Fixed:** `IconAction.tsx`, `RoutinesPage.tsx:407,420-467`, `ExerciseSlotCard.tsx:1174`,
   `ProgramsPage.tsx:236` use plain `IconButton` (`0px` padding, `<svg>` colour `--text-secondary`) and drop
   ineffective `rounded-[8px]` overrides from `ui/Button`.
4. **Issue 4 (minor) — Fixed:** `WorkoutNameField.tsx:25-39,98` sets `data-clamped` past two lines to swap `py-[9px]`
   for `my-[9px] py-0` (`clientHeight` 47 px = two 23.4 px lines, `0px` vertical padding). E2E and retaken
   `after-long/logger-390x844-light.png` show zero line-3 bleed.
5. **Issue 5 (minor) — Fixed:** `WorkoutNameField.tsx:98` raises `min-h-[44px] py-[9px]` (44 px on 1-line names at
   390 and 320 px); verified in E2E, `after/logger-390x844-forced-light.png`, and break-and-revert.
6. **Issue 6 (minor) — Fixed:** `IconAction.tsx`, `look.ts:56-57`, `RoutinesPage.tsx:389-391` use React Aria
   `TooltipTrigger`/`Tooltip` (Escape dismissal + `1px` `CanvasText` forced-colours border) and scope `RoutinesPage`'s
   selection border/outline to `lg:` (`outline: "none"` at 390, `"solid"` at 1440).
7. **Issue 7 (nit) — Fixed:** `WorkoutLoggerPage.tsx:1460` sets `flex-[1_1_7.5rem]`, keeping `kg` and `Finish` on the
   name row at 320 px; verified in E2E and retaken `after/logger-320x700-light.png`.
8. **Issue 8 (nit) — Fixed:** `look.ts:16-19,49`, `WorkoutKpiStrip.tsx:69,86,95`, `ProgramsPage.tsx:131`,
   `setRow.css:24-28`, `train.md:288-290` share `CAPS_TYPE`, document the 2-place B8 swap checklist, and update the
   chunk table in `UI-refresh-B.md`.
9. **Issue 9 (nit) — Fixed:** `e2e/ui-refresh-training.spec.ts` polls both 200% text checks with `expect.poll`; passed
   cleanly on first run on Chromium and `iphone-webkit`.

### Break-and-revert spot checks (3 of 3 verified)

Each source file was edited to revert the fix, rebuilt (`npm run build`), verified to fail the named test on
`desktop-chromium`, restored via `git checkout -- <file>`, and rebuilt cleanly (`git status` clean):
1. **Issue 2 (`WorkoutKpiStrip.tsx`):** Re-adding `text-fg` to `VALUE` failed `[TR-9] the KPI strip draws Duration in
   the accent text colour` in light (`rgb(20, 24, 31)` vs `rgb(84, 59, 168)`) and dark (`rgb(241, 244, 248)` vs
   `rgb(202, 188, 252)`).
2. **Issue 1 (`WorkoutLoggerPage.tsx`):** Moving `LOGGER_COPY.wakeLockOn` back inside `.sr-only` failed `[TR-3] ...
   with the wake-lock status in words` (`headerShowsText('Screen awake')`: `Expected: true, Received: false`).
3. **Issue 5 (`WorkoutNameField.tsx`):** Reverting to `min-h-[36px] py-[5px]` failed `[TR-3] ... 44 px target`
   (`nameHeight: false`).

### New issues

### 10. Forced-colours axe test fails on `iphone-webkit` due to WebKit's emulated Highlight/HighlightText pair
- **Severity:** minor (fix in B8 before Part B merges; does not block PASS)
- **Location:** `e2e/ui-refresh-training.spec.ts:549-571`
- **What is wrong:** `[TR-3] the logger passes axe in forced colours, and the done rows keep a visible bar` runs
  `expectNoAxeViolations` on `iphone-webkit`, where WebKit's emulated forced-colours Highlight/HighlightText pair
  (`#ffffff` on `#3484e4`, 3.77:1) fails `color-contrast` on the tab bar's active Train link (`a[aria-current="page"]`).
  Forced colours is a Windows mode; `e2e/theme.spec.ts:444` and Part A's Today forced-colours test skip non-Chromium
  browsers.
- **Evidence:** Confirmed on `iphone-webkit` (`nice -n 10`) that `serious:color-contrast` on
  `.right-0 > .text-accent-text[href$="train"][aria-current="page"] > span` (`#ffffff` on `#3484e4`, 3.77:1) is the
  **only** axe violation in that test; zero violations in Part B's logger.
- **Suggested fix:** Add `test.skip(browserName !== 'chromium', 'Chromium emulates Windows forced-colors mode')` at the
  top of the test (matching `e2e/theme.spec.ts:444`), or skip only `expectNoAxeViolations` on non-Chromium while
  keeping the done-row bar assertion on every project (stating why).

### New code check: `IconAction` (`apps/web/src/features/training/components/IconAction.tsx`)

- **Accessible name:** `IconButton` carries `aria-label={label}` independently of the tooltip (verified before tooltip
  opens).
- **Hover, focus, Escape, forced colours:** Opens on hover (300 ms delay, once pointer modality is active) and on
  keyboard focus (`Tab`), closes on `Escape` for both hovered and focused states without trapping focus, and renders a
  `1px` `CanvasText` border under `forced-colors: active`.
- **Viewport bounds (320 px & 200% text):** Probed `Duplicate`, `Folder`, and `Archive` at `320/100%`, `320/200%`, and
  `390/200%`; every tooltip stayed inside `[0, vw]` (e.g. rightmost `Archive` at `320/200%`: `[190.5, 307.5]` within
  `320 px`; `390/200%`: `[260.5, 377.5]` with `0 px` page overflow).
- **Touch (`iphone-webkit`):** Tapping `Folder` opens the `"Move to folder"` dialog directly; tapping `Duplicate`
  duplicates the routine and announces `"Duplicated as Upper A (copy)"` via Undo toast. Nothing a user needs lives only
  in the tooltip.

### Checks run (Re-review 1)

| Check | Result |
|---|---|
| `npm run data:ensure` | PASS |
| `npm run typecheck` | PASS |
| `LINT_BASE=dbb8740 npm run lint:changed` | PASS (32 files, 0 problems) |
| `npx prettier --check $(git diff --name-only 248fd1c..e162ece)` | PASS |
| `npx vitest run` (7 touched training test files) | PASS (7 files, 73/73 tests) |
| `npm run build` then `npm run check:bundle` | PASS (183.04 KB gzip, +0.04 KB vs 183.00 base) |
| `e2e/ui-refresh-training.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (15/15; `rows-above-fold: 6`) |
| `e2e/training-logger.spec.ts` (`desktop-chromium`) | PASS (5/5) |
| `e2e/training-routines.spec.ts` (`desktop-chromium`) | PASS (2/2) |
| `e2e/training-programs.spec.ts` (`desktop-chromium`) | PASS (6/6) |
| `e2e/training-setrow-reflow.spec.ts` (`desktop-chromium`) | PASS (1/1) |
| `e2e/ui-refresh-training.spec.ts` (`iphone-webkit`, 8 tests) | 7/8 PASS (`rows: 6`); 1 fail: Issue 10 |
| Custom probes (`rereview1-probes.spec.ts`) | PASS on Chromium & WebKit (fold margins, `IconAction`, `SplitPane`) |

### Bundle (`e162ece` vs `c706f2d` base)

- **Initial route JS (`npm run check:bundle`):** **183.04 KB gzip (raw 543.13 KB)**, **+0.04 KB** over the 183.00 KB
  base (cap +0.3 KB; PASS, 16.96 KB headroom).
- **`chunk-modules.json` check (`apps/web/node_modules/.vite/chunk-modules.json`):** Confirmed all Tooltip modules
  (`useTooltipTriggerState.mjs`, `useTooltip.mjs`, `useTooltipTrigger.mjs`, `Tooltip.mjs`, `IconAction.tsx`) stay
  exclusively in the lazy `assets/RoutinesPage-C0LLGpQO.js` chunk (`6.13 kB` Vite gzip). `assets/Button-BqTw0U9s.js`
  contains zero Tooltip modules (`hasTooltip: false`), adding 139 raw bytes only for re-exported focus bindings.
- **Other chunks (Vite gzip kB):** `WorkoutLoggerPage` JS `35.82 kB` (CSS `1.05 kB`), `ProgramsPage` `2.43 kB`, `look`
  `0.45 kB`, shared `index` CSS `15.41 kB` (+0.77 kB vs `c706f2d`).

### Rows above the fold and margin (390×844)

Measured at `390×844` on the seeded two-exercise workout above the floating session controls (`foldY = 718.0 px`):

| Browser | Wake lock | Subtitle text (height) | Header bottom | 6th row bottom | Rows | Margin |
|---|---|---|---:|---:|---:|---:|
| `desktop-chromium` | Held | `Today · Screen awake` (14.4 px) | 119.1 px | 715.6 px | **6** | **2.4 px** |
| `desktop-chromium` | Off | `Today` (14.4 px) | 119.1 px | 715.6 px | **6** | **2.4 px** |
| `iphone-webkit` | Held | `Today · Screen awake` (14.4 px) | 119.1 px | 715.6 px | **6** | **2.4 px** |
| `iphone-webkit` | Off | `Today` (14.4 px) | 119.1 px | 715.6 px | **6** | **2.4 px** |

Six rows meets B3 (7th row comes from Part A hiding `ActiveWorkoutBar` on the logger route, re-measured in B8).

### Notes (pre-existing, not Part B issues)

- **`RoutinesPage` `SplitPane` width at 1440 px:** `SplitPane` renders both `lg:grid-cols-[260px_minmax(0,1fr)]` and
  `lg:grid-cols-[340px_minmax(0,1fr)]`; today **`340 px` wins** (`gridTemplateColumns: "340px 788px"`, measured
  `firstPaneWidth: 340 px`). Tracked as a Part A / B8 follow-up.

### Screenshots for Kavin

**Ready for Kavin's early look.** Inspected the retaken shots in `.shots/UI-refresh/B/` (`after/logger-390x844-light`,
`-dark`, `-forced-light`, `after/logger-320x700-light`, `after/logger-1440x900-dark`, `after-long/logger-390x844-light`,
`after/routines-390x844-light`, `after/routines-1440x900-light`, and `contact-sheet.png`) against the Graphite Grid
target look: Duration is lavender in light and dark, `"Today · Screen awake"` reads clearly on one line, the 44 px name
field aligns with adjacent controls and clamps cleanly to two lines without line-3 ascender bleed, `kg`/`Finish` stay
on the name row at 320 px, and phone Routines has muted icon actions with no false selection ring.


### Re-review 1 addendum (320 px / 200% text overflow audit)

VERDICT: PASS (unchanged; 1 additional Minor logged for B8)

Follow-up audit of the `43 px` page overflow observed on `/train/routines` at `320 px / 200%` text in
`rereview1-probes.spec.ts`, extended across all 7 training routes at `320 px / 200%` (`overflow-320-200.spec.ts`) plus
`390 px / 200%`, `320 px / 100%`, and `640 px / 100%` (`check-390-200.spec.ts`).

#### Results across training screens at `320 px / 200%` text

| Route | `320/200%` overflow | `390/200%` overflow | Overflowing element(s) & ownership |
|---|---:|---:|---|
| `/train` (Train hub) | **0 px** | 0 px | None |
| `/train/workout/$id` (Logger) | **0 px** | 0 px | None |
| `/train/history` (History) | **0 px** | 0 px | None |
| `/train/routines` | **43 px** | 0 px | Pre-existing header `div` (`RoutinesPage.tsx:516-525`; B8 `PageHeader`) |
| `/train/programs` | **59 px** | 0 px | Pre-existing header `div` (`ProgramsPage.tsx:89-98`; B8 `PageHeader`) |
| `/train/routines/$id` | **75 px** | 21 px | Pre-existing header/toolbar/map + `VolumePreviewPanel` (Issue 11) |
| `/train/programs/$id` | **136 px** | 66 px | Part B `VolumePreviewPanel` (Issue 11) + pre-existing `MuscleMap` |

#### Culprit breakdown & ownership

1. **`/train/routines` (`43 px` at `320/200%`, `0 px` at `390/200%` and `320/100%`) — pre-existing (fixed in B8):**
   - **Element:** `<div className="flex items-center gap-2">` (`w: 331 px`, `left: 32`, `right: 363`) and child
     `<h1 className={PAGE_TITLE}>Routines</h1>` (`w: 172 px`, `left: 191`, `right: 363`) inside `<header>` at
     `apps/web/src/features/training/routines/RoutinesPage.tsx:516-525`.
   - **Comparison with `dbb8740`:** Identical `<div className="flex items-center gap-2">` (missing `flex-wrap` and
     `min-w-0`) holding `<Link>Train</Link>` + `<h1>Routines</h1>` existed on `dbb8740:526-537`; Part B only changed
     `h1` weight from `font-semibold` to `font-bold` via `PAGE_TITLE`. `IconAction` tooltips add **0 px**
     (`pageOverflow === baseOverflow === 43` with `Duplicate`, `Folder`, or `Archive` open or closed).
   - **Part A fix:** `origin/Kav1n/ui-refresh-a:apps/web/src/ui/PageHeader.tsx` uses an icon-only 44×44 back link by
     default (`showLabel` defaults to `false`) with `min-w-0 flex-1` and `[overflow-wrap:anywhere]` on `<h1>`, which
     resolves this when B8 adopts `PageHeader` (keep `showLabel` false in B8 so the back link stays compact).
2. **`/train/programs` (`59 px` at `320/200%`, `0 px` at `390/200%` and `320/100%`) — pre-existing (fixed in B8):**
   - **Element:** `<div className="flex items-center gap-2">` (`w: 347 px`, `left: 32`, `right: 379`) and child
     `<h1 className={PAGE_TITLE}>Programs</h1>` (`w: 188 px`, `right: 379`) at
     `apps/web/src/features/training/programs/ProgramsPage.tsx:89-98`; identical on `dbb8740:89-98`.
3. **`/train/routines/$id` (`75 px` at `320/200%`) — pre-existing + Issue 11:**
   - **Pre-existing header:** `RoutineDetailPage.tsx:148-150` (`ABOUT 5 MIN`, `w: 154.5 px`, `right: 394.5`) inside a
     non-wrapping `<header className="... flex items-center gap-2">` (`dbb8740:136-152`; replaced by `PageHeader` in
     B8).
   - **Pre-existing toolbar:** `RoutineEditorView.tsx:586` (`<div className="flex items-center gap-2">`, `w: 369 px`,
     `right: 393`, `Resume workout` + `Hide volume preview`; identical on `dbb8740:585`, untouched by Part B).
   - **Pre-existing `MuscleMap`:** `figure`/`svg` (`w: 192 px`, `right: 376`), owned by `UI-muscles`.
   - **Part B regression:** `VolumePreviewPanel` muscle row (`right: 353`; Issue 11 below).

#### New issue

### 11. `VolumePreviewPanel` muscle rows overflow horizontally at 200% text on phone widths (Part B regression)
- **Severity:** minor (fix in B8 before Part B merges; `320/100%` and `640/100%` have 0 px overflow, so WCAG 1.4.4 /
  1.4.10 pass and verdict stays PASS)
- **Location:** `apps/web/src/features/training/routines/VolumePreviewPanel.tsx:114-129`
- **What is wrong:** Part B added `shrink-0` to the right-side `<span>`, a `rem`-scaled `w-14` (`3.5rem` = 112 px at
  200%) share bar, and `min-w-[4.5rem]` (144 px at 200%) on the set count inside a non-wrapping `<li>`. At 200% text
  (`1rem = 32 px`), the right-side span is `272 px` wide in session mode (`Routine detail`) and `375 px` wide in weekly
  mode (`Program detail`, with `"Below 6"`), overflowing the page even at `390 px / 200%`.
- **Evidence:** On `Program detail`: `pageOv = 136 px` (`right: 456`) at `320/200%` and `pageOv = 66 px`
  (`vppScrollOv = 123 px`) at `390/200%`. On `Routine detail`: `right: 353` at `320/200%` and `pageOv = 21 px`
  (`vppScrollOv = 20 px`) at `390/200%`. (`0 px` at `320/100%` and `640/100%` on both routes.) `git diff
  dbb8740...e162ece -- apps/web/src/features/training/routines/VolumePreviewPanel.tsx` confirms `shrink-0`, `w-14`, and
  `min-w-[4.5rem]` were added in Part B.
- **Suggested fix:** Add `flex-wrap` to the `<li>` (`VolumePreviewPanel.tsx:114`), drop `shrink-0` (or add `flex-wrap`
  on the right-side `<span>`), and give the decorative share bar a fixed pixel width (e.g. `w-[56px]`) or hide it when
  the row wraps so set counts and band labels never overflow at `390/200%` or `320/200%`.

#### Probe update

Updated `.shots/UI-refresh-B-review/rereview1-probes.spec.ts` to assert `baseOverflow === 0` at `320/100%` and
`390/200%`, document the pre-existing `43 px` `RoutinesPage` header overflow at `320/200%`, and assert that opening
each `IconAction` tooltip adds `0 px` (`bounds.pageOverflow === baseOverflow`) at all tested sizes; re-ran and passed.


## Re-review 2 (B8)

VERDICT: PASS

Independent review of Part B's B8 alignment round (`origin/Kav1n/ui-refresh-b` at `99f9e82`, merged cleanly into
`Kav1n/ui-refresh-b-review` over integration `dc0ab2d` [`49c2712`] and Part A fix round 1 `ed559cd` [`6d23473`]).
All 11 B8 items are **verified** (Issues 10 and 11 fixed and confirmed by break-and-revert), `check:bundle` is
**184.47 KB** gzip (within the 184.60 KB ceiling and 200 KB budget), rows above the fold are **7** with **23.4 px**
margin on Chromium and **29.4 px / 23.4 px** on WebKit (wake lock held / off), routine-detail and program-detail
overflow at 320/200% and 390/200% comes exclusively from the current `MuscleMap` Back figure under a narrow map-only
test allowance, and the retaken screenshots are **ready for Kavin as Part B's final pictures**. One new Minor
(Issue 12: `"Yesterday"` / `"Today"` date heading in `CAPS_LABEL` at `320 px / 200%` text; `0 px` at `320/100%` and
`390/200%`) and one Nit (Issue 13: logger back-link colour/radius token alignment) are logged below; neither blocks
PASS.

### B8 item status (11 of 11 verified)

1. **Clean merges & ownership — Verified:** `git show --remerge-diff --format="" 49c2712 6d23473` is empty (zero hand
   edits in either merge). `git diff --stat 6d23473 99f9e82` lists 16 files, all inside Part B's allowed paths
   (`apps/web/src/features/training/...`, `docs/design/screens/train.md`, `docs/notes/UI-refresh-B.md`,
   `e2e/ui-refresh-training.spec.ts`); zero edits to `ui/`, `app/`, Today, `ActiveWorkoutBar`, `ActiveWorkoutSlot`,
   `MuscleMap.tsx`, or movement glyphs.
2. **Caps tokens (`--text-2xs`, `--tracking-caps`) — Verified:** `look.ts` swaps `CAPS_TYPE` to `var(--text-2xs)` and
   `var(--tracking-caps)` and drops unused `PAGE_TITLE`; `setRow.css` swaps `.set-list-header` to the same two tokens.
   `git grep` confirms zero remaining `0.6875rem`, `0.06em`, or `PAGE_TITLE` literals in
   `apps/web/src/features/training/`.
3. **`HistoryPage` preview pane back on `Card` — Verified:** `HistoryPage.tsx` uses `<Card title={...}
   headerAction={...}>` with `Edit workout` (`data-ui="control"`), `Repeat workout`, and `Delete`; the mirror
   `<section>` and comment are gone. Confirmed visually in `after/history-1440x900-light.png` and
   `after/history-1440x900-forced-dark.png`.
4. **`FinishSummarySheet` single scroller — Verified:** `FinishSummarySheet.tsx:370` removes the nested
   `max-h-[calc(90dvh-11rem)] overflow-y-auto pr-1` container so Part A's `Sheet` is the sole vertical scroller and
   `Save as new routine` + `Done` stay reachable at 390×844, 320×700, and 1440×900 in 100% and 200% text. E2E passes
   on Chromium and WebKit; break-and-revert confirmed.
5. **`PageHeader` adoption & logger custom header — Verified (see Nit 13):**
   - Adopted on all six non-logger routes (`TrainHubPage`, `RoutinesPage`, `RoutineDetailPage`, `ProgramsPage`,
     `ProgramDetailPage`, `HistoryPage`); `RoutineEditorView` toolbar groups (`:586`, `:623`) gained `min-w-0
     flex-wrap`. Probed on all six routes: `<header>` sits inside `<main>`, `<h1>` never truncates, and every sub-page
     back link is `44×44` icon-only (`text: ""`) with its accessible name intact (`Train`, `Routines`, `Programs`,
     `Back to Train`).
   - **Logger custom header (`WorkoutLoggerPage.tsx:1468-1548`):** Keeps its own sticky header (`119.1 px` tall with
     `WorkoutKpiStrip`) so 7 set rows stay above the fold. Back control is `44×44` icon-only with
     `aria-label="Back to Train"` / `"Back to History"`. Its raised surface (`bg-surface-raised`), bottom hairline, and
     spacing match the Graphite Lavender logger target (`graphite-lavender/logger-light.png`). Minor token drift vs
     `PageHeader`: back link uses `text-accent-text rounded-[var(--radius-md)] hover:bg-surface-interactive` rather
     than `PageHeader`'s `text-fg-muted rounded-[var(--radius-sm)] hover:bg-surface-interactive-hover hover:text-fg`
     (logged as Nit 13).
6. **`RoutinesPage` list width (`SplitPane listWidth="340px"`) — Verified:** `RoutinesPage.tsx:536` passes
   `listWidth="340px"` and drops the conflicting `className` override. Measured `340 px` (`gridTemplateColumns:
   "340px 780px"`) at 1440 px; E2E passes on Chromium and WebKit; break-and-revert confirmed.
7. **Issue 10 fixed (forced-colours axe skip on non-Chromium) — Verified:** `e2e/ui-refresh-training.spec.ts:557-570`
   gates `expectNoAxeViolations` on `browserName === 'chromium'` while keeping the done-row bar check on every project,
   and skips the two `/train` forced-colours hub axe tests on non-Chromium (`:767`). Passed on Chromium and
   `iphone-webkit`.
8. **Issue 11 fixed (`VolumePreviewPanel` rows at 200% text) — Verified:** `VolumePreviewPanel.tsx:113-136` wraps
   rows (`flex-wrap gap-x-3 gap-y-1`) and uses a fixed `w-[56px] shrink-0` bar. Probed `0 px` non-map overflow on both
   routine detail and program detail at 320/200% and 390/200%; break-and-revert confirmed.
9. **Accent links in forced colours (`data-ui="control"`) — Verified:** Added on `TrainHubProgramSections.tsx:313`
   ("Choose a starter program"), `HistoryPage.tsx:334` ("Edit workout"), and `WorkoutLoggerPage.tsx:489` ("Back to
   Train", with `rounded-[8px]`). Verified in `after/history-1440x900-forced-dark.png` (ButtonFace/ButtonText border)
   and the two forced-colours hub axe tests on Chromium.
10. **Narrow map-only overflow allowance (`e2e/ui-refresh-training.spec.ts:806-846`) — Verified:** Walks every
    descendant of `<main>` (including `PageHeader`), separates `[data-ui="muscle-map"]` (`map`) from non-map boxes
    (`boxes`), and asserts `{ boxes: 0, beyondMap: 0 }`. Confirmed narrow by break-and-revert #1 (`boxes: 25` failed
    even while `beyondMap === 0` because 25 px < 56 px map overflow) and by `b8-probes.spec.ts` (56 px / 21 px comes
    exclusively from the current `MuscleMap` Back `<figure>`/`<svg>`; confirmed `origin/Kav1n/ui-muscles`
    `muscle-map/layout.ts` sizes figures via `100cqi` container queries).
11. **Rows above the fold raised to `>= 7` — Verified:** `e2e/ui-refresh-training.spec.ts` asserts `>= 7` and
    `Active session controls` hidden. Probed 7 rows with 23.4 px (Chromium) and 29.4 px / 23.4 px (WebKit) margin.

### Break-and-revert spot checks (3 of 3 verified)

Each source file was temporarily reverted, rebuilt (`npm run build`), verified to fail the named test on
`desktop-chromium`, restored via `git checkout -- <file>`, and rebuilt cleanly (`git status --short` empty):
1. **`VolumePreviewPanel.tsx` (+ narrow map allowance):** Restoring `shrink-0` and `w-14` without `flex-wrap` failed
   `[TR-6] every training route reflows at 320 and 390 px with 200% text` on Routine detail at 320/200% with
   `{ beyondMap: 0, boxes: 25 }` (expected `{ boxes: 0, beyondMap: 0 }`).
2. **`FinishSummarySheet.tsx`:** Re-adding `max-h-[calc(90dvh-11rem)] overflow-y-auto pr-1` failed
   `[TR-3] the finish summary scrolls in the sheet body only: Save and Done stay reachable` at `390×844 100%` with
   `nested vertical scrollers: Expected <= 1, Received 2`.
3. **`RoutinesPage.tsx`:** Removing `listWidth="340px"` failed `[TR-6] the routines list column is 340 px wide at
   1440 px` (`Expected: 340, Received: 0` because `--split-list-w` was unset).

### New issues (0 blocker, 0 major, 1 minor, 1 nit)

### 12. `"Yesterday"` / `"Today"` date in `CAPS_LABEL` overflows `/train` (and clips `/train/history`) at 320/200%
- **Severity:** minor (does not block PASS: `320/100%` and `390/200%` have `0 px` overflow; only triggers at
  `320 px / 200%` text when a recent completed workout is from Today or Yesterday)
- **Location:** `apps/web/src/features/training/hub/TrainHubPage.tsx:202-206` and
  `apps/web/src/features/training/history/HistoryPage.tsx:253-265`
- **What is wrong:** Part B changed the workout row date (`formatDayHeading(workout.day)`) to `CAPS_LABEL` (uppercase,
  bold, `--tracking-caps`) while keeping a non-wrapping `flex items-baseline justify-between gap-2` and `shrink-0` on
  the date container. Older dates (`"TUE, DEC 1"`) fit at `320/200%`, so the demo seed in
  `e2e/ui-refresh-training.spec.ts` passed, but a workout logged yesterday (`"YESTERDAY · MON, DEC 7"`) exceeds the
  card width at `320/200%`.
- **Evidence:** Probed in `b8-probes.spec.ts` with a completed workout from `Date.now() - 24 h`:
  - `/train` at `320/200%`: `pageOverflow: 41 px`, offender `<span class="shrink-0 ...">Yesterday · Mon, Dec 7</span>`
    (`0 px` at `390/200%`).
  - `/train/history` at `320/200%`: `pageOverflow: 0 px` only because `<ul className="... overflow-clip">`
    (`HistoryPage.tsx:216`) clips the right `49 px` of `"Yesterday · Mon, Dec 7"` off (`0 px` at `390/200%`).
- **Suggested fix:** Add `flex-wrap gap-x-2 gap-y-0.5` to the row header `<div>` at `TrainHubPage.tsx:202` and
  `HistoryPage.tsx:253`, and replace `shrink-0` with `min-w-0` on the date `<span>`/`<div>` so long relative day labels
  wrap cleanly beneath the workout name at `320/200%`.

### 13. Logger custom header back-link colour and radius drift slightly from `PageHeader`
- **Severity:** nit
- **Location:** `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:1474`
  (vs `apps/web/src/ui/PageHeader.tsx:40`)
- **What is wrong:** `PageHeader` styles its 44×44 back link with `rounded-[var(--radius-sm)] text-fg-muted
  hover:bg-surface-interactive-hover hover:text-fg`, whereas the logger custom header uses
  `rounded-[var(--radius-md)] text-accent-text hover:bg-surface-interactive`.
- **Evidence:** Direct code comparison and visual inspection of `after/logger-1440x900-light.png` vs
  `after/history-1440x900-light.png`. Back target is `44×44` with `aria-label="Back to Train"` and matches the target
  screen's white header surface.
- **Suggested fix:** Align the logger back link's colour, hover, and radius classes with `PageHeader`'s `BACK` recipe
  in a future polish pass if desired.

### Checks run (Re-review 2 / B8)

| Check | Result |
|---|---|
| `npm run data:ensure` | PASS |
| `npm run typecheck` | PASS |
| `LINT_BASE=6d23473 npm run lint:changed` | PASS (13 files, 0 problems) |
| `npx prettier --check $(git diff --name-only 6d23473 99f9e82)` | PASS |
| Vitest (10 touched training test files, `--maxWorkers=2`) | PASS (10 files, 97/97 tests) |
| `npm run build` then `npm run check:bundle` | PASS (184.47 KB gzip, <= 184.60 KB) |
| `e2e/ui-refresh-training.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (20/20; `rows-above-fold: 7`) |
| `e2e/training-logger.spec.ts` (`desktop-chromium`) | PASS (5/5) |
| `e2e/training-routines.spec.ts` (`desktop-chromium`) | PASS (2/2) |
| `e2e/training-programs.spec.ts` (`desktop-chromium`) | PASS (6/6) |
| `e2e/training-setrow-reflow.spec.ts` (`desktop-chromium`) | PASS (1/1) |
| `e2e/training-share.spec.ts` (`desktop-chromium`) | PASS (1/1) |
| `e2e/ui-refresh-training.spec.ts` (`iphone-webkit`, `nice -n 10`) | PASS (18/18 run, 2 skipped; note below) |
| Custom probes (`b8-probes.spec.ts`) on Chromium & WebKit | PASS (fold margins, 340 px split, overflow, `PageHeader`) |

*WebKit timing note:* On the first full `iphone-webkit` run (server load ~49 under `nice -n 10`), tests 1–12 and 15–16
passed while the two 12-screen axe tests (13 and 14) reached scan 12 (`History at 1440 px`) at their 120 s timeout and
the 480 s outer timeout ended before test 19. Re-running tests 19–20 (1.1 m) and 13–14 (2.8 m, ~85 s each) sequentially
on `iphone-webkit` passed 100% with zero axe violations.

### Bundle (`99f9e82`)

- **Initial route JS (`npm run check:bundle`):** **184.47 KB gzip** (raw `548.20 KB`), matching the author's report and
  within both the `184.60 KB` ceiling and the `200.00 KB` budget (`15.53 KB` headroom).
- **Preload lists:** `0.08 KB` gzip (budget `1.00 KB`); lazy CSS preloads: 2 (`WorkoutLoggerPage`, `uPlot`);
  `shell-shared` acyclic (1 chunk).

### Overflow table at 200% text (`b8-probes.spec.ts`, `desktop-chromium`)

| Route | `320/200%` page | `320` non-map | `390/200%` page | `390` non-map | Source / notes |
|---|---:|---:|---:|---:|---|
| `/train` (Yesterday) | **41 px** | **41 px** | 0 px | 0 px | `Yesterday` span (Issue 12); 0 px on older dates |
| `/train/routines` | 0 px | 0 px | 0 px | 0 px | Clean (`PageHeader` inside `<main>`) |
| `/train/routines/$id` | **56 px** | **0 px** | **21 px** | **0 px** | `MuscleMap` Back figure only (`UI-muscles`) |
| `/train/programs` | 0 px | 0 px | 0 px | 0 px | Clean (`PageHeader` inside `<main>`) |
| `/train/programs/$id` | **56 px** | **0 px** | **21 px** | **0 px** | `MuscleMap` Back figure only (`UI-muscles`) |
| `/train/history` (Yesterday) | 0 px | 0 px | 0 px | 0 px | `overflow-clip` clips 49 px of date (Issue 12) |

### Rows above the fold and margin (`390×844`)

Measured on the seeded two-exercise workout with `Active session controls` confirmed hidden (`foldY = 787.0 px`,
`headerBottom = 119.1 px`, logger back control `44×44` with `aria-label="Back to Train"`):

| Browser | Wake lock | 7th row bottom | Rows | Margin |
|---|---|---:|---:|---:|
| `desktop-chromium` | Held | 763.6 px | **7** | **23.4 px** |
| `desktop-chromium` | Off | 763.6 px | **7** | **23.4 px** |
| `iphone-webkit` | Held | 757.6 px | **7** | **29.4 px** |
| `iphone-webkit` | Off | 763.6 px | **7** | **23.4 px** |

### Screenshots for Kavin

**Ready for Kavin as Part B's final pictures.** Inspected the freshly retaken shots in `.shots/UI-refresh/B/`
(`after/` 132 files, `after-long/` 6 files, `contact-sheet.png`, all timestamped after B8) against
`ui-directions/.shots/directions/graphite-lavender/`:
- `after/logger-390x844-light.png`, `-dark.png`, `-forced-dark.png`, `after/logger-1440x900-light.png`, and
  `after-long/logger-390x844-light.png` show 7 full set rows above the tab bar with no redundant active-workout bar,
  crisp lavender Duration KPI, `"Today · Screen awake"` subtitle, clean 2-line long-name wrap, and clear forced-colours
  `Highlight` done bars.
- `after/history-1440x900-light.png` and `-forced-dark.png` show the sticky `PageHeader`, `Card` inspector preview, and
  `Edit workout` rendered in ButtonFace/ButtonText under forced colours.
- `after/routines-1440x900-light.png`, `after/routine-detail-390x844-light.png`, `after/programs-1440x900-light.png`,
  `after/program-detail-390x844-light.png`, `after/train-hub-390x844-light.png`, `-forced-dark.png`,
  `after/train-hub-1440x900-light.png`, `after/finish-summary-320x700-light.png`, and `contact-sheet.png` all reflect
  Part A + B8 cleanly with cohesive Graphite Lavender visual hierarchy.


## Re-review 3 (B9 and B10)

VERDICT: PASS

Independent review of Part B's rounds B9 (`e161cef`, `b67e72a`) and B10 (`bb7bfe6`, `5aeab3b`, `9649d37`), merged
cleanly into `Kav1n/ui-refresh-b-review` over `3b2b29b` (with `package-lock.json` unchanged and `data:ensure` clean).
Re-review 2 issues 12 and 13 are **fixed**, both muscle-map E2E workarounds are **removed**, all tested screens have
**0 px** overflow at 320 and 390 px in 100% and 200% text with the real `MuscleMap` visible (confirmed by a
break-and-revert check), bundle is **184.82 KB** gzip (within Part A's 184.85 KB cap), rows above the fold stay **7**
on Chromium and WebKit, and the retaken screenshots are **ready for Kavin as Part B's final pictures**.

### Issue counts (Re-review 3)

- **Blocker:** 0
- **Major:** 0
- **Minor:** 0
- **Nit:** 0

### Item status and evidence

1. **B9 Issue 12 (workout row dates wrap on `/train` and `/train/history`) — Done:** `TrainHubPage.tsx:205-210` and
   `HistoryPage.tsx:256-270` wrap the row header (`flex-wrap gap-x-2 gap-y-0.5`), give the workout name
   `min-w-0 flex-[1_1_5rem] truncate`, and swap `shrink-0` for `min-w-0` (plus `flex-wrap` on History's pill/date
   group). New E2E test at `e2e/ui-refresh-training.spec.ts:854` passes on Chromium. Independent probe
   `b9b10-probes.spec.ts` at `320×568` with 200% text seeding Today and Yesterday workouts measured:
   - `/train`: `pageOverflow: 0`, both `"Today · Tue, Dec 8"` and `"Yesterday · Mon, Dec 7"` `inside: true`,
     `rightMarginPx: 8`, `clipped: false`.
   - `/train/history`: `pageOverflow: 0`, both dates `inside: true`, `rightMarginPx: 24`, `clipped: false`.
2. **B9 Nit 13 (logger back link uses `PageHeader`'s recipe) — Done:** `WorkoutLoggerPage.tsx:1474` adopts
   `rounded-[var(--radius-sm)] text-fg-muted motion-safe:transition-colors hover:bg-surface-interactive-hover
   hover:text-fg`. Probed at `390×844`: `44×44`, `color: rgb(74, 83, 96)`, `borderRadius: 6px`,
   `aria-label="Back to Train"`, visibly muted in retaken `after/logger-390x844-light.png` and `-1440x900-light.png`.
3. **B10 muscle-map workarounds removed (`5aeab3b`) — Done:** Confirmed in `git diff bb7bfe6 9649d37 --
   e2e/ui-refresh-training.spec.ts`:
   - Finish sheet (`:432,450`): no longer hides `section[aria-label="Muscles worked"]`; waits for
     `sheet.locator('[data-ui="muscle-map"]')` to attach and measures the real map with the sheet.
   - Route reflow (`:798,831`): drops the map allowance and `muscle-map-overflow` annotation; waits for
     `main [data-ui="muscle-map"]` to be visible on Routine detail and Program detail and asserts
     `{ page: 0, boxes: 0 }`.
4. **Merge cleanliness & ownership — Done:** `git show --remerge-diff --format="" bb7bfe6` is empty (zero hand edits).
   B9 (`99f9e82..b67e72a`, 5 files: `HistoryPage.tsx`, `TrainHubPage.tsx`, `WorkoutLoggerPage.tsx`,
   `docs/notes/UI-refresh-B.md`, `e2e/ui-refresh-training.spec.ts`) and B10 (`bb7bfe6..9649d37`, 2 files:
   `docs/notes/UI-refresh-B.md`, `e2e/ui-refresh-training.spec.ts`) contain zero edits to `apps/web/src/ui/**`,
   `apps/web/src/app/**`, Today files, `ActiveWorkoutBar`, `ActiveWorkoutSlot`, muscle-map component files, or movement
   glyph files.

### Break-and-revert check (B10 stricter route reflow test)

Wrapped `<MuscleMap mode="heat" heat={intensities} />` in
`apps/web/src/features/training/routines/VolumePreviewPanel.tsx` (`:96`) in `<div className="w-[360px]">`, ran
`npm run build`, and executed `e2e/ui-refresh-training.spec.ts -g "every training route reflows"` on
`desktop-chromium` (`--workers=1`). Result:

- **Failed as expected (`BREAK_EXIT=1`):**
  `Error: Routine detail at 320 px, 200% text` — `Expected: { boxes: 0, page: 0 }`, `Received: { boxes: 89, page: 89 }`
  (`e2e/ui-refresh-training.spec.ts:831`). (Note: the route reflow check reports the route label, viewport width, and
  pixel counts rather than the offending DOM tag; the finish-sheet reflow check reports tag + text.)
- Restored via `git checkout -- apps/web/src/features/training/routines/VolumePreviewPanel.tsx`, rebuilt cleanly, and
  verified `git status --short` is empty.

### Overflow table (`b9b10-probes.spec.ts`, `desktop-chromium`, real `MuscleMap` visible)

| Screen | Viewport | `100%` page / boxes | `200%` page / boxes | Map width (`100%` / `200%`) |
|---|---|---:|---:|---|
| Routine detail | `320×700` | `0 / 0 px` | `0 / 0 px` | `270 / 222 px` |
| Routine detail | `390×844` | `0 / 0 px` | `0 / 0 px` | `340 / 292 px` |
| Program detail | `320×700` | `0 / 0 px` | `0 / 0 px` | `270 / 222 px` |
| Program detail | `390×844` | `0 / 0 px` | `0 / 0 px` | `340 / 292 px` |
| Finish sheet | `320×568` | `0 / 0 px` | `0 / 0 px` | `278 / 238 px` (SVGs `129 / 110 px`) |
| Finish sheet | `390×844` | `0 / 0 px` | `0 / 0 px` | `348 / 308 px` (SVGs `162 / 143 px`) |

### Bundle (`9649d37`)

- `npm run check:bundle`: **184.82 KB gzip** initial route (`raw 549.21 KB`), preload lists `0.08 KB` gzip, 3 lazy CSS
  preloads (`MuscleMapCanvas`, `WorkoutLoggerPage`, `uPlot`), `shell-shared` acyclic (1 chunk). Within Part A's
  `184.85 KB` cap and `200.00 KB` budget (`15.18 KB` headroom).

### Rows above the fold at `390×844` (two exercises, Part A's final shell)

Measured via `b9b10-probes.spec.ts` (`headerBottom = 119.1 px`, `foldY = 787.0 px`):

| Browser | Wake lock | 7th row bottom | Rows | Margin |
|---|---|---:|---:|---:|
| `desktop-chromium` | Held | `763.6 px` | **7** | **23.4 px** |
| `desktop-chromium` | Off | `763.6 px` | **7** | **23.4 px** |
| `iphone-webkit` (`nice -n 10`) | Held | `763.6 px` | **7** | **23.4 px** |
| `iphone-webkit` (`nice -n 10`) | Off | `757.6 px` | **7** | **29.4 px** |

### Rulings on open issues (7a–7d)

- **7a. `"Programs"` breaking mid-word at 320 px — Does not block B (distinct from K56; flag for Q3/PageHeader):**
  - **Cause confirmed:** Part A's `apps/web/src/ui/PageHeader.tsx:66` sets `flex-1` (`flex: 1 1 0%`) + `min-w-0` on the
    title group beside `actions` inside a `flex-wrap` row (`:64`), paired with `[overflow-wrap:anywhere]` on `<h1>`
    (`:89`). Because `flex-basis` is `0%`, `flex-wrap` refuses to wrap `+ Custom program` until the action itself plus
    the back link exceeds the row width, crushing `"Programs"` into the leftover sliver.
  - **Probed text sizes at `320×700`:**
    - `100%`: 2 lines (`"Progra / ms"`, `h1Width: 71 px`, `actionsWrapped: false`).
    - `125%`: **8 vertical single-letter lines** (`"P/r/o/g/r/a/m/s"`, `h1Width: 21 px`, `actionsWrapped: false`).
    - `150%`: **8 vertical single-letter lines** (`"P/r/o/g/r/a/m/s"`, `h1Width: 0 px`, `actionsWrapped: false`, header
      ~335 px tall).
    - `200%`: **1 line** (`"Programs"`, `h1Width: 188 px`, `actionsWrapped: true` — fixes itself once the action wraps).
  - **Same root cause as K56? No.** K56's `"Measurements"` (`Card.tsx:66`) has no `flex-1` (`flex-basis: auto`), so
    `Card` wraps its action cleanly at `100%–150%` and only breaks mid-word at `320/200%` when the 12-letter word
    exceeds the full card width.
  - **Ruling:** Does not block Part B (owned by Part A's `ui/PageHeader.tsx`), and does not need to block A's merge if
    deferred to Q3 — **however**, because it degrades `100%–150%` default/moderate text (including an 8-line vertical
    title at `125%–150%`), do not treat it as a 200%-only K56 symptom; log its `100%–150%` `PageHeader.tsx:66`
    `flex-1` cause explicitly (or land a 1-line `flex-[1_1_auto]` / `min-w-[min-content]` follow-up in Q3).
- **7b. Finish sheet's 238 px map card at `320 px / 200%` text — Readable; does not block B:**
  - Probed `mapWidth: 238 px`, two SVG figures at `110 px` wide each, `0 px` overflow, and inspected
    `b10-finish-map-320-200.png` alongside `after/finish-summary-390x844-light.png` and `-dark.png`. Both silhouettes
    and muscle fills stay crisp and legible (slightly wider than routine/program detail's `222 px` inner map at
    `320/200%`). The 238 px width comes solely from Part A's `Sheet` `px-4` padding scaling with root text.
- **7c. Exercise-detail back link overlapping title at 200% text — Does not block B; no worse than before:**
  - `apps/web/src/features/training/exercises/ExerciseDetailPage.tsx` has only its original commit `0ec4ffc` (untouched
    by Part A or Part B). Stays for B5 or Q3.
- **7d. WebKit dark axe 120 s timeout — Does not block B; moderate batch risk at load >= 45:**
  - **Cause is both load and test budget:** `e2e/ui-refresh-training.spec.ts:639` runs 12 full axe scans inside a single
    `test()` with `test.setTimeout(120_000)` — half of K54's `240_000` WebKit timeout on `e2e/theme.spec.ts` for the
    same server load. At load ~35 here it passed on the first run (`18 passed, 3 skipped` in `6.8m`); at load 45–60
    (seen in B10 and Re-review 2 at load 49) it hits 120 s on the 12th scan. Raising its WebKit timeout to `240_000`
    (matching K54) in a small follow-up would eliminate the batch flake risk.

### Screenshots for Kavin

**Ready for Kavin as Part B's final pictures.** Inspected the retaken set in `.shots/UI-refresh/B/` (`after/` 132
files, `after-long/` 6 files, `contact-sheet.png`) against `ui-directions/.shots/directions/graphite-lavender/` across
all four schemes (`light`, `dark`, `forced-light`, `forced-dark`): Part A's final sidebar, `PageHeader`, tab bar,
`Card`, `Sheet`, and `ActiveWorkoutBar` frame Part B cleanly, B9's muted logger back chevron aligns with `PageHeader`,
and the real anatomical `MuscleMap` renders crisply in the finish summary, volume previews, and logger inspector.

**Recommended 8 picks for Kavin** (under `.shots/UI-refresh/B/after/`):
1. `logger-390x844-light.png` — phone logger: 7 full set rows above the fold, lavender Duration KPI, `"Today · Screen
   awake"`, muted back chevron, clean Part A tab bar.
2. `logger-390x844-dark.png` — dark phone logger: Graphite Lavender contrast, emerald done rows, readable KPI strip.
3. `logger-1440x900-light.png` — desktop logger in Part A's sidebar shell with exercise history inspector and real map.
4. `finish-summary-390x844-light.png` — Part A `Sheet` single-scroller finish summary with real anatomical muscle map.
5. `routines-1440x900-light.png` — 340 px `SplitPane` routine list, muted `IconAction` buttons, real volume preview map.
6. `program-detail-1440x900-light.png` — weekly schedule & real muscle volume map beside program settings.
7. `history-1440x900-light.png` — sticky `PageHeader`, month ledger with lavender selection bar, Part A `Card` preview.
8. `train-hub-390x844-forced-dark.png` — forced-colours accessibility on phone (`ButtonFace`/`ButtonText` controls,
   crisp borders, active tab highlight).

### Commands and results (Re-review 3)

| Command | Result |
|---|---|
| `npm run data:ensure` | `[data:ensure] manifest present` |
| `npm run typecheck` | PASS (all workspaces + root + e2e) |
| `LINT_BASE=708c6ae npm run lint:changed` | `lint:changed: linting 32 changed file(s) (since 708c6ae).` PASS |
| `npm run format:check` | `All matched files use Prettier code style!` |
| `npx vitest run` (4 training files, `--maxWorkers=2`) | `Test Files 4 passed (4)`, `Tests 43 passed (43)` |
| `npm run build` then `npm run check:bundle` | `TOTAL raw 549.21 KB \| gzip 184.82 KB` — `PASS` (`<= 184.85 KB`) |
| `e2e/ui-refresh-training.spec.ts` (`desktop-chromium`, `--workers=1`) | `21 passed (2.9m)` (`rows-above-fold: 7`) |
| `e2e/training-logger.spec.ts` (`desktop-chromium`, `--workers=1`) | `5 passed (33.7s)` (1-tap persistence `31.1 ms`) |
| `e2e/muscle-map.spec.ts` (`desktop-chromium`, `--workers=1`) | `3 passed (11.1s)` |
| `e2e/ui-refresh-training.spec.ts` (`iphone-webkit`, `nice -n 10`) | `3 skipped`, `18 passed (6.8m)` (load ~35) |
| `b9b10-probes.spec.ts` (Chromium & WebKit) | `3 passed (18.2s)` Chromium; `2 passed, 1 skipped (15.4s)` WebKit |
