# UI-refresh Part B: training screens, routines, history, share card

Branch `Kav1n/ui-refresh-b`, from BASE `db8d182`. Merged the integration branch twice: at `b1eeb3a` (P2b `3845971`,
K37 and K38) as merge commit `a31c03c`, and at `c706f2d` (CH-1 `106bc43`) as merge commit `f363448`. The lockfile did
not change either time; `npm run data:ensure` ran clean. The one conflict (the finish summary's Volume cell) keeps
the Part B markup with CH-1's `computed.currentTotals.volumeKg`.

**Part A's A1/A2 (`952d6b4`) is not merged.** The spec allows it, but its token changes are small (`--text-2xs`,
`--tracking-caps`, the sidebar width, forced-colour outlines), A's review has not happened, and B8 retakes every shot
after A merges into integration. Leaving it out keeps this review diff to `features/training/**` and the B files.
`look.ts` keeps literal values until B8 swaps them for A's tokens.

## Outcome
- **Done:** B1 exercise card, B2 framed number cells, B3 more set rows, B4 KPI strip, B5 for the hub, routines (list,
  detail, editor, volume preview), programs (list, detail, hub sections, start-routine sheet), history,
  AddExerciseSheet, FinishSummarySheet and the plate calculator, and B7 share-card palette.
- **Also done:** the P2b handover items (deload midnight-follow test, nit 7 comment) and the four P2a review nits
  (Issues 1, 2, 4 and 5).
- **Waiting:** B5 for the exercise library and detail (after UI-glyphs and UI-muscles merge), B6 glyph discs (after
  UI-glyphs and Kavin's OK), and B8 (after Part A merges). The strip already uses CH-1's `sessionTotals.ts`.

## Files changed (against the merged base `c706f2d`)
| File | Change |
|---|---|
| `features/training/components/look.ts` (new) | Shared class recipes: `CAPS_TYPE`, `CAPS_LABEL`, `PAGE_TITLE`, `CARD`, `BAND`, `INTERACTIVE`, `ROW`, `ROW_LIST`, `ROW_META`, `CHIP`, `TIP` (fix round 1: `ICON_ACTION` replaced by `IconAction`) |
| `features/training/components/IconAction.tsx` (new, fix round 1) | A 44×44 `IconButton` with a muted icon and a React Aria `Tooltip` label (hover, keyboard focus, Escape) |
| `logger/ExerciseSlotCard.tsx` | B1: banded header, wrapping name, caps micro-header, single-row footer (Add set, then Warm-ups and Plates), focused card with an accent border plus a 2 px inset outline (a thickness cue, not colour alone) |
| `logger/SetRow.tsx`, `logger/setRow.css` | B2: sunken 44 px cells with a control border; completed row with a 3 px success bar, soft fill and raised cells; reflow stages 0–3 unchanged |
| `logger/WorkoutKpiStrip.tsx` (new), `logger/workoutKpis.ts` (new), `logger/WorkoutKpiStrip.test.tsx` (new) | B4: sticky Duration, Volume and Sets strip; volume through the same helper as the finish summary; duration tick isolated in `ElapsedValue` |
| `logger/WorkoutNameField.tsx` (new) | The header name as an auto-growing textarea that wraps (never truncates), active and completed; the re-fit after a resize waits one animation frame, which stops WebKit's "ResizeObserver loop" page error |
| `logger/WorkoutLoggerPage.tsx` | Header and strip layout, tighter vertical rhythm for B3; the header actions may shrink and wrap, so with 200% text the share label wraps instead of widening the page; the wake-lock status is the visible words "Screen awake" after "Today" (fix round 1; it was a sun glyph); P2a Issue 1 |
| `logger/copy.ts` | Copy for the strip, the name field and the wake-lock status |
| `logger/FinishSummarySheet.tsx` | Hairline metrics cells that wrap (three across normally, stacked with 200% text; a fixed three-column grid clipped the caps labels), the Strength Score hint breaks a long word only when it cannot fit, caps labels, raised PR and Strength sections, success-coloured PR badges; the scroll region and `max-h` workaround untouched (B8) |
| `logger/AddExerciseSheet.tsx`, `logger/PlateCalculatorSheet.tsx` | B5 restyle (AddExerciseSheet re-run through Prettier) |
| `logger/WorkoutTimesDialog.tsx` | P2b nit 7: header comment updated |
| `hub/TrainHubPage.tsx`, `programs/TrainHubProgramSections.tsx` | B5 hub |
| `routines/RoutinesPage.tsx`, `RoutineDetailPage.tsx`, `RoutineEditorView.tsx`, `VolumePreviewPanel.tsx` | B5 routines |
| `programs/ProgramsPage.tsx`, `ProgramDetailPage.tsx`, `StartRoutineSheet.tsx` | B5 programs |
| `history/HistoryPage.tsx` | B5 ledger rows with a selected inset bar |
| `share/renderShareCard.ts`, `share/share.test.ts` | B7: the card follows the active theme; stale comment fixed; contrast tests in both themes |
| `share/ShareSummaryButton.tsx` | P2a Issue 2 |
| `progression/b6b2-integration.test.tsx` | P2b midnight-follow test; TR-11 rerender test now uses a real write (new `hlc`) |
| `progression/deload.test.ts` | P2a Issue 4 |
| `index.ts` | P2a Issue 5 (header comment only) |
| `e2e/ui-refresh-training.spec.ts` (new) | Logger and training-screen checks (table below) |
| `docs/design/screens/train.md` | New section "Graphite Grid restyle (UI-refresh Part B, 2026-12-08)" |
| `docs/design/tools/setrow-reflow.mjs` | Cell sizes matched to B2 |

No file outside the Part B allowed paths changed. `hosts.tsx`, `MuscleMap.tsx`, `muscle-map/`, `VolumeDetail.tsx`,
the glyph files, `ui/**`, `app/**` and `tokens.css` are untouched.

## Rows above the fold (B3)
Measured by `e2e/ui-refresh-training.spec.ts` "[TR-3] two-exercise workout at 390x844 …": set rows whose box is
fully above the first sticky or fixed element in the lower half of the viewport (the tab bar or A's "Active session
controls" aside), after that aside renders and the network is idle.

| | Rows above the fold |
|---|---|
| BASE `db8d182` | 5 |
| Part B, desktop-chromium | **6** (+1; the target was +2) |
| Part B, iphone-webkit | **6** |

WebKit first showed 5: it holds the screen wake lock (Chromium in the test does not), and the words " · Wake lock on"
wrapped the date line under the name onto a second line, making the sticky header 14 px taller. Fix round 1 shows
"Today · Screen awake" in words on one line, and the test now holds the lock in both projects, so both count 6 rows
with the status showing (details under "Fix round 1").

Targets and type stay at the rules (44 px cells, the caps scale). A 7th row needs one of these; both are product calls,
so I left them out:
1. Hide A's "Active session controls" aside on the logger route at 390 px while no rest timer runs (as P2a already does
   on desktop). This is Part A's file.
2. Fold the rest row into the exercise band (a deviation from B1, which puts it under the band).

## Bundle
Fix round 1 moves this to **183.04 KB (+0.04)**; see "Fix round 1" for the figures and the reason. Round 1 figures:
`npm run check:bundle`: initial route **183.00 KB gzip (raw 542.97 KB), against the merged base `c706f2d` at
183.00 KB gzip (raw 542.97 KB): +0.00**. PASS (cap +0.3). The base was measured from a clean `git archive` build of
`c706f2d`; the earlier base `b1eeb3a` was also 183.00.

Lazy chunks, gzip KB:

| Chunk | Base `c706f2d` | Part B |
|---|---|---|
| WorkoutLoggerPage JS | 34.10 | 35.73 (stale: the reviewer measured 35.99; fix round 1: 35.82) |
| WorkoutLoggerPage CSS | 0.94 | 1.05 |
| TrainHubPage | 4.81 | 5.01 |
| HistoryPage | 3.80 | 3.95 |
| RoutinesPage | 4.14 | 4.25 |
| RoutineDetailPage | 1.95 | 1.98 |
| RoutineEditorView | 6.31 | 6.40 |
| ProgramsPage | 2.42 | 2.46 |
| ProgramDetailPage | 5.39 | 5.48 |
| StartRoutineSheet | 1.45 | 1.45 |
| index CSS (shared Tailwind sheet) | 14.64 | 15.32 |

The logger chunk grew by 1.63 KB (the KPI strip, the name field and the card markup). The shared `index` CSS grew by
0.68 KB because the restyle uses new utility classes. `check:bundle` counts JS only, so neither is in the figure above;
I report them so the coordinator can weigh them. The Today cards are Part A's.

## Commands and results
Every command ran from the repo root after the bash environment line in `AGENTS.md`, with `E2E_PORT=4959`.

| Command | Result |
|---|---|
| `npx prettier --write` / `--check` on the changed files | clean |
| `npm run typecheck` | pass |
| `npm run lint:changed` | 0 problems |
| `npx vitest run` on 12 training test files (KPI strip, hv1-integration, share, b6b2-integration, deload, hv2-integration, estimate, b6b1-integration, b6b1-unit, hv1-dst, hv1-unit, RestPresetControl) | 119 passed (after the TR-11 fix below) |
| `npx vitest run` on training-core, training-fixround, training-logger, training-ui | 65 passed |
| After merging CH-1: `npx vitest run` on WorkoutKpiStrip, SessionComparison, sessionComparison, sessionTotals, hv1-integration, b6b2-integration, training-logger, training-ui | 55 passed |
| `npm run build`, then `npm run check:bundle` (before and after the CH-1 merge) | PASS, 183.00 KB both times |
| The same after the last fixes | PASS, 183.00 KB (raw 542.97). A first try with lucide `Sun` gave 183.16: `Sun` is in the initial Shell chunk, and sharing it split a new `sun` chunk there; `SunMedium` keeps it at 183.00 |
| `npx playwright test <spec> --project=desktop-chromium --workers=1`, one spec per run, before the CH-1 merge | ui-refresh-training 10, training-deload 4, training-library-gyms 5, training-logger 5, training-programs 6, training-repeat-times 4, training-rest-estimate 3, training-routines 2, training-setrow-reflow 1, training-share 1, progress-exercise 5: all passed |
| The same after the CH-1 merge, on a fresh build, for the specs it touches | ui-refresh-training 10 (rows above the fold 6), training-logger 5, training-share 1, charts 18 (run without editing; TR-15 on the finish summary): all passed |
| `nice -n 10 npx playwright test e2e/ui-refresh-training.spec.ts --project=iphone-webkit --workers=1 -g "TR-9\|reflow at 320\|rows above the fold\|completed workout keeps\|finish summary and the page"` | First run: 3 failures (rows 5; `mouse.wheel` is unsupported in mobile WebKit; a "ResizeObserver loop" page error at 320 px with 200% text). After the fixes (wake-lock glyph, script scroll in the spec, rAF re-fit in `WorkoutNameField`): 5 passed, rows 6 |
| Final round on a fresh build, desktop-chromium, one spec per run | ui-refresh-training 11 (rows 6), training-logger 5, training-share 1, training-repeat-times 4: all passed |
| Final round `npx vitest run`: training-logger, training-ui, logger/hv1-integration, WorkoutKpiStrip (from `apps/web`); progression/b6b2-integration, share/share (from the repo root) | 29 + 22 passed |
| `SHOT_SET=after npx playwright test -c .shots/UI-refresh/B/tools/shots.config.ts` (plus `SHOT_FORCED`, `SHOT_320`, `SHOT_LONG`) | 49 `after/` shots plus 320 px logger-scrolled and finish summary, 6 `after-long/` shots, and `contact-sheet.png`; logger and finish summary retaken after the last fixes |

## Stories and tests
| Story | Test |
|---|---|
| B1 card, long names wrap | `ui-refresh-training.spec.ts` "[TR-3] the header and strip reflow at 320 px and with 200% text; names wrap instead of truncating" |
| B2 cells, completed bar, forced colours | `training-setrow-reflow.spec.ts`; `ui-refresh-training.spec.ts` "[TR-3] the logger passes axe in forced colours, and the done rows keep a visible bar" |
| B3 rows above the fold | `ui-refresh-training.spec.ts` "[TR-3] two-exercise workout at 390x844 …" (logs the count) |
| B4 strip values, sticky, 320 px | `WorkoutKpiStrip.test.tsx` (volume equals the finish summary; the tick re-renders only `ElapsedValue`; not a live region); `ui-refresh-training.spec.ts` "[TR-9] …" |
| Finish summary and the page behind it at 200% text (UI-muscles re-review nit) | `ui-refresh-training.spec.ts` "[TR-3] the finish summary and the page behind it reflow with 200% text at 390 and 320 px": no box past the viewport, no text wider than its box, no horizontal scroll in the sheet, no page overflow (the muscle map is hidden for this check; UI-muscles sizes it). Before the fix: page +86 px at 390 (the share label), sheet scroll 3 px and clipped caps labels at 320 |
| B4 completed name readable | `ui-refresh-training.spec.ts` "[TR-3] a completed workout keeps its full name readable at 390 px" |
| Logger axe | `ui-refresh-training.spec.ts` "[TR-3] the logger passes axe in light / dark" |
| B5 axe on hub, routines, routine detail, programs, program detail, history | `ui-refresh-training.spec.ts` "[TR-6] … pass axe in light / dark at 390 and 1440 px" |
| B5 routine actions keep names and 44 px; no overflow at 320 | `ui-refresh-training.spec.ts` "[TR-6] routine card actions …" |
| B7 share card in both themes, 4.5:1 | `share/share.test.ts` |
| P2b midnight follow | `b6b2-integration.test.tsx` "[PG-5] useDeloadBannerState follows the local day across midnight on its own" |

## Decisions
- **Sets in the strip** show completed working sets over planned working sets ("4 / 12", spoken "4 of 12 working
  sets done"). **Volume** comes from CH-1's `computeSessionTotals` (`training/sessionTotals.ts`), the helper the
  finish summary uses since CH-1, and the set count from core `workoutStats` over CH-1's `toWorkoutHistorySets`
  (`logger/workoutKpis.ts`). The KPI test renders both and expects equal figures; with no weighted working set both
  show `—`.
- **The strip stays inside `<header>`:** TR-13 reads the header text, so the strip is part of it.
- **`ElapsedValue` is keyed on `startedAt`** so the purity lint holds and an edited start time restarts the tick.
- **The workout name is a textarea** that grows to its content, so a long name wraps on active and completed workouts
  (HV-1-review nit 8).
- **Single-row card footer** (Add set, then Warm-ups and Plates): a wrapping footer cost a set row at 390 px.
- **The done bar hangs 4 px into the `px-2` wrapper** (negative margin on the row), so `.set-list` keeps no padding and
  the reflow model is unchanged.
- **Colour use:** accent only for the primary action, navigation, focus and selection. The program fit line and PR
  badges use the success colour (good news). The AddExerciseSheet reason chip moved from accent to graphite (`CHIP`),
  because it is information, not an action.
- **History** is a ledger list; the selected row has an inset bar plus the selected state (not colour alone). It stays
  off `Card` until B8. `data-ui="card"` stays on the row link (`training-repeat-times.spec.ts` uses it).
- **Routine card actions** are icon buttons with the same accessible names as before (Duplicate, Folder,
  Archive/Unarchive), 44×44.
- **The share card follows the active theme** (coordinator decision of 2026-12-08); a fixed palette is a follow-up if
  Kavin asks.
- **DeloadBanner** keeps A's `ui/Banner`; I changed no markup there, so the midnight follow at `DeloadBanner.tsx:37`
  and `deload.ts:538-539` is untouched.
- **The MuscleMap** in the finish summary and the routine volume preview keeps its props and no `overflow: hidden`
  wrapper.
- **E2E seeds** restart set orders per exercise (`1000 × (i % 4 + 1)`), as the logger expects.

## P2b handover
- **Midnight follow test** (P2b review minor 1): `[PG-5]` in `b6b2-integration.test.tsx` seeds a completed workout 6
  days before 2026-06-10 with real timers, then fakes only `Date`, `setTimeout` and `clearTimeout` (with
  `shouldAdvanceTime`) at 23:59 local, renders `useDeloadBannerState()`, expects weeks since deload 0, advances
  2 minutes and expects 1. **Break proof:** replacing `useCurrentDay()` with `todayDay()` at `deload.ts:538` makes it
  fail ("Expected element to have text content"); reverted, no diff in `deload.ts`.
- **Nit 7:** the `WorkoutTimesDialog.tsx` header comment now says K33 is fixed (ui/Button handles `isPending`
  locally) and that `isDisabled` stays because it also covers the invalid-input case.

## P2a review nits
1. `WorkoutLoggerPage.tsx` `handleFinishOthers` and `handleDiscardOthers` clear `writeError` when nothing failed and
   name the workout with `other.name.trim() || LOGGER_COPY.unnamedWorkout`.
2. `ShareSummaryButton.tsx` `prepareKey` keys the workout and sets on `hlc` and includes `loadType` in the exercise
   key; the comment says why. The TR-11 rerender test bumped only `updatedAt` by hand; it now makes a real write with
   `put` (new `hlc`) and still expects exactly one re-render.
4. `deload.test.ts`: the rest test has a second kept (left-out) slot with `restSec: null` and expects `null`.
5. `index.ts`: the header comment now says only `writeGyms` and `instantiateProgramTemplate` import dynamically, and
   that `searchExercises`, `getExerciseStats`, `exerciseName` and `getSubstitutionLookup` are plain re-exports. No
   export changed.

Left as asked: Issue 3 (ActiveWorkoutBar, Part A's) and the optional Undo transaction in `ExerciseSlotCard`.

## Fix round 1
Answers the review `docs/notes/UI-refresh-B-review.md` (branch `Kav1n/ui-refresh-b-review`, verdict FIX NEEDED, 9
issues). First merged the integration branch at `dbb8740` as `248fd1c`: no conflicts, `dbb8740` touched no training
file, the lockfile did not change, `npm run data:ensure` ran clean.

Every check below was **broken and reverted**: the fix was undone in the source, the app rebuilt, the named test run on
`desktop-chromium`, then the source restored and rebuilt. The failure each break produced is in the last column.

| # | Issue | Fix | Guard | Break → failure |
|---|---|---|---|---|
| 1 | Wake-lock status was a 12 px sun glyph with a `title` | The header line reads "Today · Screen awake": the relative day word for today's workout (else the date heading) plus the status in visible words, the same idea as the Settings switch "Screen wake lock". `SunMedium` removed; copy `LOGGER_COPY.wakeLockOn` | Rows test holds the lock in both projects (a `navigator.wakeLock` stub) and polls `headerShowsText('Screen awake')`: every box from the text up to the header must be at least 40 px wide, so sr-only text or a tooltip fails | Status back in `sr-only` → `Expected: true, Received: false` (10 s poll timeout) |
| 2 | KPI Duration lost its accent colour (`text-fg` in `VALUE` won by stylesheet order) | `VALUE` has no colour; Duration adds `text-accent-text`, Volume and Sets `text-fg`; labels use `CAPS_LABEL` | New test, light and dark: the three `dd` colours equal the resolved `[--accent-text, --text-primary, --text-primary]` | `text-fg` back in `VALUE` → Duration `rgb(20, 24, 31)` instead of `rgb(84, 59, 168)` (light), `rgb(241, 244, 248)` instead of `rgb(202, 188, 252)` (dark) |
| 3 | `px-0`, `text-fg-muted`, `rounded-[8px]` passed to `ui/Button` were dropped by the cascade | Routine icon actions are `IconAction` (plain `IconButton`, the colour on the icon); the `rounded-[8px]` overrides on Button (RoutinesPage Start, ProgramsPage) are gone; the Edit link uses `--radius-md` like Button; ExerciseSlotCard Add set passes only `flex-[1_1_7rem]` | New test: Duplicate, Folder and Archive have `0px` padding on all sides and an svg colour equal to the resolved `--text-secondary` | Old ghost `Button` with `px-0 rounded-[8px] text-fg-muted` → padding `[0px, 12px, 0px, 12px]` |
| 4 | A name longer than two lines showed line-3 ascenders in the bottom padding | Past two lines `WorkoutNameField` sets `data-clamped`: the padding becomes margin and the box is exactly two lines plus borders (`clientHeight` 47 px at 390: two 23.4 px lines, rounded) | The 320 px reflow test: the clamped field has `0px` top and bottom padding, `clientHeight − 2 × line-height` in [0, 1.5), and scrolls inside itself | Padding swap removed → padding `[5px, 5px]` (with item 5 also broken) instead of `[0px, 0px]` |
| 5 | Name field 36 px tall | `min-h-[44px]`, `py-[9px]` | New test: the field is at least 44 px tall at 390 and 320 | `min-h-[36px] py-[5px]` → `nameHeight: false` at 390 |
| 6 | Tooltip had no forced-colours edge and no Escape; phone showed the selection ring | `IconAction` uses React Aria `TooltipTrigger`/`Tooltip` (opens on hover after 300 ms and on keyboard focus, closes on Escape, `aria-describedby`); `TIP` adds `forced-colors:border forced-colors:border-[CanvasText]`; the selected card's accent border and outline are `lg:` only | Icon test: Tab to Duplicate shows the tooltip, Escape removes it and keeps focus, forced colours give a `1px` border; the first card has no accent border and no outline at 390, both at 1440 | Selection classes without `lg:` → `outline: "solid"` at 390 instead of `"none"` |
| 7 | `kg` and Finish wrapped to a second row at 320 for short names | Name group basis `flex-[1_1_7.5rem]` | New test: at 320 the Finish and unit buttons start above the name field's bottom edge | `flex-[1_1_10rem]` → `finishOnNameRow: false, unitOnNameRow: false` |
| 8 | Caps literals outside `look.ts`; stale logger chunk figure | `CAPS_TYPE` in `look.ts` (size, weight, case, tracking); `CAPS_LABEL` and `CHIP` build on it; the KPI strip uses `CAPS_LABEL`; the ProgramsPage "Active" badge uses `CAPS_TYPE`; `setRow.css` points to it; the figures are updated below | Lint, typecheck, unit tests, shots (no visual change intended) | — (no behaviour) |
| 9 | 200% text check could read the layout before WebKit settled | The 200% header check and the finish-sheet check are `expect.poll` over the whole report | Both pass on both projects | Not a deterministic break. For the record, removing `flex-wrap` from the header actions row still passes both checks: the 7.5rem name basis and the wrapping parent already reflow it, so that `flex-wrap` is belt and braces |

**B8 swap checklist** (literal values to replace with Part A's tokens): `CAPS_TYPE` in `components/look.ts`, and the
`.set-list-header` font size and letter spacing in `logger/setRow.css`. `docs/design/screens/train.md` lists the same.

**className sweep.** A script listed every top-level `className` passed to a `ui/` component in the training files
changed against integration. After the fixes no remaining one conflicts with the component's own utilities
(`LoadingSkeleton` size, `TextField` flex sizing, Button `flex-[1_1_7rem]`). One conflict predates Part B and is not
in my diff: `RoutinesPage` passes `lg:grid-cols-[340px_minmax(0,1fr)]` to `SplitPane variant="sidebar-detail"`, which
sets its own `lg:grid-cols-[260px_minmax(0,1fr)]`; which one wins depends on stylesheet order. Fixing it needs a
`ui/SplitPane` prop (Part A), so it is a follow-up for B8.

**Measurements** (wake lock held, identical on Chromium and WebKit):
- 390×844, "Upper A": the name field is 44 px; header bottom 119 px; set rows end at 290, 338, 386, 434, 668, 716 px;
  the fold (Part A's session controls) is at 718 px. **6 rows, with only 2 px to spare**: any extra header height costs
  the 6th row. The header line "Today · Screen awake" is one line (14.4 px).
- 320 px: `kg` and Finish stay on the name row; the header line wraps to two lines (28.8 px).
- 390, the long test name ("Heavy upper body day with paused bench and accessory supersets"): clamped to two lines, padding 0, margin 9 px, `clientHeight` 47 px; header bottom 142 px.

**Bundle.** `npm run check:bundle`: **183.04 KB gzip (raw 543.13 KB)**, +0.04 over the 183.00 base, within the
+0.3 cap. The Tooltip code itself is in the lazy RoutinesPage chunk. The initial `Button` chunk grew 139 raw bytes
because it now exports five internal React Aria bindings it already contained (focus-visible and `FocusableProvider`
helpers) for the lazy chunk's Tooltip to import. I kept React Aria's Tooltip over a hand-made CSS tip: it gives Escape,
hover delay, focus, `aria-describedby` and edge-aware placement at 200% text, which the review asked for (SC 1.4.13),
and the routines route stays lazy as the review allowed.

| Chunk (Vite gzip KB) | Base `c706f2d` | Round 1 | Fix round 1 |
|---|---|---|---|
| WorkoutLoggerPage JS | 34.10 | 35.99 (reviewer's build) | 35.82 |
| WorkoutLoggerPage CSS | 0.94 | 1.05 | 1.05 |
| RoutinesPage | 4.14 | 4.25 | 6.13 (React Aria Tooltip) |
| ProgramsPage | 2.42 | 2.46 | 2.43 |
| look | — | — | 0.45 |
| index CSS | 14.64 | 15.32 | 15.41 |

**Pre-existing WebKit failure, not Part B's.** On `iphone-webkit`, "[TR-3] the logger passes axe in forced colours"
fails on a colour-contrast violation in Part A's tab bar: the current Train link (`a[aria-current=page]`) is white on
`#3484e4`, 3.77:1, WebKit's forced-colours Highlight/HighlightText pair. It fails the same way on `248fd1c` (the
integration merge before any fix round 1 code; checked by stashing, rebuilding and running). The file is in `app/`,
which I may not edit; it belongs to Part A or B8.

**Commands and results** (fix code, `desktop-chromium` unless named):
| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `LINT_BASE=dbb8740 npm run lint:changed`; `npx eslint e2e/ui-refresh-training.spec.ts` | PASS (32 files); PASS |
| Vitest: training-logger, training-ui, training-fixround, `logger/`, `routines/`, `programs/`, `progression/b6b2-integration`, `share/` | 13 files, 130 tests PASS |
| `npm run build`, `npm run check:bundle` | PASS, 183.04 KB |
| `e2e/ui-refresh-training.spec.ts`, desktop-chromium | 15 passed |
| `e2e/ui-refresh-training.spec.ts`, iphone-webkit (`nice -n 10`) | 14 passed, 1 failed: the pre-existing forced-colours tab-bar contrast above |
| `e2e/training-logger.spec.ts`, `training-routines.spec.ts`, `training-programs.spec.ts` | 5, 2 and 6 passed |

## Screenshots
`.shots/UI-refresh/B/after/` (not committed), with `before/` from BASE and `contact-sheet.png`. Light and dark at
390×844 and 1440×900 for: logger, logger scrolled, train hub, routines, routine detail, programs, program detail,
history, plate calculator, add exercise, finish summary; plus forced colours and 320 px for the logger and a long-name
logger.

Fix round 1 retook the logger (390, 1440 and 320 px, light, dark and forced colours), the long-name logger and the
routines list, with the wake lock held, and rebuilt `contact-sheet.png`:
- `after/logger-390x844-light.png`: "Today · Screen awake" under the name, Duration in the accent colour.
- `after/logger-320x700-light.png`: `kg` and Finish on the name row; the header line wraps.
- `after-long/logger-390x844-dark.png` (and `-light`): the long name clamped to two clean lines.
- `after/routines-390x844-light.png`: no selection ring on the phone; muted icon actions.

## Open issues and follow-ups
- **Rows above the fold:** resolved in B8: 7 rows (see "B8", item 11).
- **Muscle map at 200% text:** resolved in B10. UI-muscles is merged, both test workarounds are gone, and the finish
  sheet and the volume preview read 0 px overflow at 320 and 390 px with 200% text (see "B10").
- **index CSS +0.77 KB** after fix round 1 (not counted by `check:bundle`).
- **Exercise detail at 200% text (7c):** resolved in B11; the back link is icon-only beside the wrapped title.
- **B5 exercise library and detail, B6 glyph discs:** done in B11 (see "B11").
- **Programs title at 320 px:** breaks inside the word in Part A's `PageHeader` (see "B10", Open issues); the fix is
  in Part A's file.
- **B8, B9, B10, B11:** done (see those sections).
- **SessionComparison** (CH-1, in the finish summary) keeps its own look for now; restyling around it (props, text
  summary and table view unchanged) fits with B8.

## Commits
On `Kav1n/ui-refresh-b`, pushed to `origin/Kav1n/ui-refresh-b`:
- `704786b` B1–B4, B7 and most of B5.
- `a31c03c` merge of the integration branch at `b1eeb3a`.
- `4773149` finish summary grid, E2E checks, the P2b items, the P2a nits, `train.md`.
- `f363448` merge of the integration branch at `c706f2d` (CH-1).
- `aa0b2d8` KPI strip volume through CH-1's `computeSessionTotals`.
- `dd2e633` WebKit header row, ResizeObserver loop, finish summary at 200% text.
- `2dc25b9` and the commit after it: this note.
- `248fd1c` merge of the integration branch at `dbb8740` (fix round 1).
- `967edf8` fix round 1 code; `be9d5f7` and `bb2ec04` fix round 1 tests; `ff37988` and the commit after it: this section.
- `49c2712` merge of the integration branch at `dc0ab2d`; `6d23473` merge of Part A at `ed559cd` (B8).
- `6130a64` B8 code; `ee5bad4` B8 tests; the commit after it: the "B8" section.
- `bb7bfe6` merge of Part A's final at `708c6ae`; `5aeab3b` drops the muscle-map workarounds; the commit after it: the
  "B10" section.

On `Kav1n/ui-refresh-b11` (pushed to `origin/Kav1n/ui-refresh-b11`):
- `63b1bbe` merge of `origin/Kav1n/ui-glyphs` at `e4b9761`.
- `031d268` B5 code; `c341984` B6 code; `31c0c05` and `07f97ac` B11 tests; the commit after it: the "B11" section.
- B11 polish: `79f8cf4` M1 fix; `c15b5ed` M1 test; the commit after it: the "B11 polish (M1, M2)" sub-section.

## B8
Task: round B8 of the UI-refresh spec, after Part A's `ed559cd`. File:line refer to the B8 commit `ee5bad4` unless
named.

**Merges.** No conflicts in either; the lockfile did not change, so no `npm ci`; `npm run data:ensure` ran clean.
- `49c2712`: the integration branch at `dc0ab2d`. That is `523ffed` (K42, Q2), the commit the coordinator named, plus
  the docs-only L1-checklist commits on top of it; no training file changed.
- `6d23473`: `origin/Kav1n/ui-refresh-a` at `ed559cd`.

### Items
| # | Item | Outcome |
|---|---|---|
| 1 | className sweep against `ed559cd` | The sweep script lists every top-level `className` passed to a `ui/` component in the training files. No Button or IconButton carries `rounded-[8px]` any more; the remaining `rounded-[8px]` are on `Link`s drawn as buttons (ProgramsPage, TrainHubProgramSections, TrainHubPage, HistoryPage), which are not Buttons and keep their literals. The only conflict left was RoutinesPage's grid override on `SplitPane`, fixed by item 6. `LoadingSkeleton` sizes, `TextField` flex sizing and Button `flex-1` / `flex-[1_1_7rem]` do not clash with the components' own utilities |
| 2 | Caps tokens | `CAPS_TYPE` uses `text-[length:var(--text-2xs)]` and `tracking-[var(--tracking-caps)]` (`components/look.ts:15`); `.set-list-header` uses `var(--text-2xs)` and `var(--tracking-caps)` (`logger/setRow.css:40`, `:44`). No `0.6875rem` or `0.06em` literal is left in training; the KPI strip and ProgramsPage already used `CAPS_LABEL` / `CAPS_TYPE`. `PAGE_TITLE` is gone (PageHeader draws the titles) |
| 3 | HistoryPage on `Card` | The preview is `<Card title=… headerAction={Edit workout, Repeat workout, Delete}>` (`history/HistoryPage.tsx:327`); Card's header wraps (`flex-wrap`, `max-w-full`), so the three actions wrap under the title in the 420 px inspector. The mirror comment and the hand-made `section` are gone; the accessible name still comes from the `h2`. The inspector shows only from `lg`; at 320 px the list has no truncation (route test, item 10) |
| 4 | Finish sheet height workaround | `max-h-[calc(90dvh-11rem)] overflow-y-auto pr-1` removed; the summary is a plain `flex flex-col gap-4` (`logger/FinishSummarySheet.tsx:370`) and Part A's Sheet body is the only scroller. New test (`e2e/ui-refresh-training.spec.ts:485`) at 390×844, 320×700 and 1440×900, each at 100% and 200% text: at most one vertical scroller, Save as new routine scrolls fully into view, Done is fully in view, and the body scrolls to its end. Passes on both projects |
| 5 | PageHeader | Sticky `PageHeader` on the hub (`hub/TrainHubPage.tsx:291`, the section nav in `actions`), routines (`routines/RoutinesPage.tsx:507`), routine detail (`routines/RoutineDetailPage.tsx:135`, the estimate as subtitle), programs (`programs/ProgramsPage.tsx:89`, GymSwitcher and Custom program in `actions`), program detail (`programs/ProgramDetailPage.tsx:848`) and history (`history/HistoryPage.tsx:442`). Back links are icon-only 44×44 with the old names ("Train", "Routines", "Programs", "Back to Train"). The editor toolbar groups wrap (`routines/RoutineEditorView.tsx:586`, `:623`). **The logger header stays custom:** it holds the two-line name field, unit and Finish on one row with the KPI strip under them inside the sticky `header` (TR-13 reads the timer from it); PageHeader's title row plus an actions row would add height and cost the 7th set row (the margin is 23 px, item 11) |
| 6 | Routines list width | `SplitPane listWidth="340px"` (`routines/RoutinesPage.tsx:536`), no grid override. Measured 340 px at 1440 (new test `:854`) |
| 7 | Forced-colours axe on Chromium only | `if (browserName === 'chromium') await expectNoAxeViolations(page)` (`e2e/ui-refresh-training.spec.ts:619`), as `theme.spec.ts:444`; the done-row bar assertions run on every project. This also retires the pre-existing WebKit tab-bar contrast failure from fix round 1 (WebKit's Highlight pair is not a real forced-colours palette) |
| 8 | Volume preview rows at 200% | The `li` wraps (`flex-wrap gap-x-3 gap-y-1`), the counts group is `ml-auto min-w-0 flex-wrap justify-end` without `shrink-0`, and the bar is a fixed `w-[56px] shrink-0` (`routines/VolumePreviewPanel.tsx:115`, `:118`, `:121`). At 200% text the counts drop under the muscle name |
| 9 | Starter-program link in forced colours | `data-ui="control"` on the link (`programs/TrainHubProgramSections.tsx:313`), so forced colours paint it ButtonFace/ButtonText with a ButtonText border, like a Button. The two other accent-button links got the same: Edit workout (`history/HistoryPage.tsx:334`) and the logger's not-found Back to Train (`logger/WorkoutLoggerPage.tsx:489`, which also moves to the 8 px button radius). New test (`:763`): /train with no program, light and dark forced colours, 390 and 1440 px, axe clean on desktop-chromium (skipped on WebKit like item 7) |
| 10 | Overflow audit | Table below; new test `:785` visits the 7 routes at 320×568 and 390×844 with 200% text |
| 11 | Rows above the fold | **7** on desktop-chromium and iphone-webkit; assertion now `>= 7` (`:278`); details below |

### Overflow at 200% text (page overflow, px)
Measured by the route test on desktop-chromium and iphone-webkit (same numbers on both). "Map" is how far the
MuscleMap's own figure reaches past the viewport; no other box passes it.

| Route | 320 px | 390 px | Cause |
|---|---|---|---|
| /train | 0 | 0 | — |
| /train/routines | 0 | 0 | — |
| /train/routines/$id | 56 | 21 | Map only: the "Back" `figure` of `[data-ui="muscle-map"]` in VolumePreviewPanel (192 px wide at 200%) |
| /train/programs | 0 | 0 | — |
| /train/programs/$id | 56 | 21 | Map only: same figure, same VolumePreviewPanel |
| /train/history | 0 | 0 | — |
| /train/workout/$id (completed) | 0 | 0 | — |
| /train/workout/$id (active) | 0 | 0 | Covered by the header and strip reflow test (`:355`) |

The test fails if any box outside the map reaches past the viewport, or if page overflow is larger than the map's own
reach; each map reach is recorded as a `muscle-map-overflow` annotation. The map's card (the volume preview
`section`) is 296 px wide at 320 px and 366 px at 390 px, with no `overflow: hidden` anywhere above the map. UI-muscles'
container query sizes the figures; once it is merged both pages should read 0, and the test can drop the allowance.

### Rows above the fold (390×844, two exercises, wake lock held)
Part A hides the floating active-workout bar on the logger route, so the "Active session controls" aside is empty
(the test now expects it hidden) and the fold is the top of the tab bar, 787 px.

| Project | Header bottom | Row bottoms (px) | Rows | Margin under the 7th |
|---|---|---|---|---|
| desktop-chromium | 119 | 290, 338, 386, 434, 668, 716, **764**, 812 | 7 | 23 px |
| iphone-webkit | 119 | 287, 335, 383, 431, 662, 710, **758**, 806 | 7 | 29 px |

An 8th row would need 25 px more (Chromium). The long-name logger (two-line clamped name, header 142 px) ends its 7th
row at 787 px, exactly on the fold, on both projects; the test uses the short name, as before.

### Bundle
`npm run check:bundle`: **184.47 KB gzip** initial route (raw 548.20 KB), preload lists 0.08 KB. Within the 184.60 cap
and under the expected ~184.50. PageHeader and Card were already in the initial chunk (Today); the training pages are
lazy.

### Checks
| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint:changed` (111 files since the integration branch) | PASS, 0 problems |
| `npx prettier --check` on the changed files | PASS |
| Vitest: training-ui, training-logger, training-fixround, `logger/hv1-integration`, `history/hv1-dst`, `routines/hv2-integration`, `programs/b6b1-integration`, `progression/b6b2-integration`, `logger/WorkoutKpiStrip`, `share/share` | 10 files, 97 tests PASS |
| `npm run build`, `npm run check:bundle` | PASS, 184.47 KB |
| `e2e/ui-refresh-training.spec.ts`, desktop-chromium | 20 passed (3.1 min) |
| `e2e/ui-refresh-training.spec.ts`, iphone-webkit (`nice -n 10`) | 18 passed, 2 skipped (the /train forced-colours axe tests, Chromium only) (6.0 min) |
| `e2e/training-logger.spec.ts` | 5 passed |
| `e2e/training-routines.spec.ts` | 2 passed |
| `e2e/training-programs.spec.ts` | 6 passed |
| `e2e/training-setrow-reflow.spec.ts` | 1 passed |
| `e2e/training-share.spec.ts` | 1 passed |

The first desktop-chromium run of `ui-refresh-training` had 2 failures, both from my own test changes, not flakes:
the rows test still waited for the session-controls aside to be visible (Part A now hides it on the logger), and
the new route test failed on the map-only overflow above before it allowed the map's reach. After the fixes both
passed alone, then the whole spec passed on both projects.

### Screenshots
All retaken on the B8 tip (6130a64 code), in `.shots/UI-refresh/B/` (not committed; the tools are in `tools/`).
- `after/`: 132 files. 11 pages (train-hub, routines, routine-detail, programs, program-detail, history, logger,
  logger-scrolled, plates, add-exercise, finish-summary) at 390x844, 1440x900 and 320x700, each in light, dark,
  forced-light and forced-dark. All three shot runs passed (6/6 each).
- `after-long/`: 6 files, the logger with long exercise names at the three sizes, light and dark.
- `contact-sheet.png`: rebuilt from the new set.

Notable shots:
- `history-1440x900-light.png`: the preview is on `Card`, with Edit, Repeat (disabled while a workout is open) and
  Delete, and the "Resume workout" link styled as a control.
- `finish-summary-320x700-light.png`: the sheet fits 320 with no horizontal scroll; the KPI tiles wrap their labels,
  and "Share summary card" and Done share the footer.
- `routine-detail-390x844-light.png`: PageHeader, the wrapped toolbar and the volume preview rows with the 56 px bar.
- `train-hub-390x844-forced-dark.png`: forced colours keep the tiles, links and tab bar readable, with the active tab
  in Highlight.
- `logger-390x844-light.png` and `after-long/logger-390x844-light.png`: 7 set rows above the tab bar.

### For the coordinator
- Nothing needs Part A. UI-muscles' merge will turn the two map-only overflows to 0; then the finish-sheet test's map
  hiding and the route test's map allowance can go.

## B9
Task: round B9, re-review 2 of B8 (issues 12 and 13). No merges in this round (Part A's round 2 is under re-review)
and no new screenshots (B10 retakes them). File:line refer to the B9 commit.

### Items
| # | Item | Outcome |
|---|---|---|
| 1 | Issue 12: workout row dates wrap | The hub's recent rows (`hub/TrainHubPage.tsx:205-210`) and the history rows (`history/HistoryPage.tsx:256-270`) have a wrapping header: `flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5`. The name is `min-w-0 flex-[1_1_5rem] truncate`, so it keeps truncating on one line and the date moves under it only when 5rem of name and the date do not fit. The date is `min-w-0` instead of `shrink-0`, and in History the pill-and-date group is `flex min-w-0 flex-wrap` (`:260`), so a date wider than the row wraps itself. The 5rem basis scales with root text, so at 100% text nothing wraps: the rows keep their 67 px (hub) and 87 px (history) height at 320 and 390 px, with the date beside the name (measured, and asserted at 390 px by the new test) |
| 1b | Other `formatDayHeading` uses | Part B: `components/ExerciseHistoryPanel.tsx:153`, `history/HistoryPage.tsx:372` (inspector), `logger/WorkoutLoggerPage.tsx:1462` (header line) and `logger/WorkoutTimesDialog.tsx:200` (Sheet description) are plain wrapping text with no `shrink-0` or `nowrap`, so they need no change. Not Part B, same check, no change needed: `training/today/TrainingTodayCard.tsx:304` (a wrapping paragraph). The nutrition uses and `ui/DateStrip.tsx:113` are outside training and were not checked for this pattern |
| 2 | Test | `e2e/ui-refresh-training.spec.ts:854` (desktop-chromium). It seeds a completed workout from yesterday (local noon) and one from today. Then, at 320×568 and 390×844 with 200% root text, on /train and /train/history it checks that the document's scrollWidth is at most its clientWidth (polled), and that every row's date is inside its row and not clipped (`scrollWidth <= clientWidth`). At 390 px and 100% text it also checks that each date shares the name's line |
| 2b | Break-and-revert | With both row headers back to B8 (no wrap, `shrink-0`) and a fresh build, the test failed at its first check: `Error: /train page overflow at 320 px, 200% text … Expected: 0 Received: 41` (`ui-refresh-training.spec.ts:954`). After restoring the fix and rebuilding, it passes |
| 3 | Issue 13: logger back link | `logger/WorkoutLoggerPage.tsx:1474` uses PageHeader's BACK recipe: `rounded-[var(--radius-sm)] text-fg-muted motion-safe:transition-colors hover:bg-surface-interactive-hover hover:text-fg`, with the 44×44 size, `-ml-2` and the accessible names unchanged. PageHeader is not edited |

### Overflow at 200% text, before and after (desktop-chromium)
"Page" is the document's scrollWidth minus clientWidth. "Date past row" is how far the "Yesterday · Mon, Dec 7" box reaches past its row. In History that part is cut off by the ul's `overflow-clip`, so the page reads 0 but the text is hidden.

| Route, width | Before: page | Before: date past row | After: page | After: date past row |
|---|---|---|---|---|
| /train, 320 | 41 | 82 | 0 | none (8 px inside) |
| /train, 390 | 0 | 12 | 0 | none (8 px inside) |
| /train/history, 320 | 0 | 82 (81 cut by the clip) | 0 | none (24 px inside) |
| /train/history, 390 | 0 | 12 (11 cut by the clip) | 0 | none (24 px inside) |

"Today · Tue, Dec 8" also overflowed by 15 px at 320 before; after the fix it fits. After the fix the dates sit under the names, and no date is clipped inside itself.

### Bundle
`npm run check:bundle`: **184.46 KB gzip** initial route (raw 548.20 KB), preload lists 0.08 KB. That is within the 184.60 cap; the training pages are lazy.

### Checks
| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `LINT_BASE=99f9e82 npm run lint:changed` (4 files) | PASS |
| `npm run format:check` | PASS |
| Vitest: training-ui, training-logger, training-fixround, `history/hv1-dst` | 4 files, 43 tests PASS |
| `npm run build`, `npm run check:bundle` | PASS, 184.46 KB |
| `e2e/ui-refresh-training.spec.ts`, desktop-chromium, `--workers=1` | 21 passed (3.3 min) |
| `e2e/training-logger.spec.ts`, desktop-chromium, `--workers=1` | 5 passed (42 s) |

No unit test file changed; the Vitest files run are the ones that render the hub, the history list and the logger.

## B10
Task: round B10, Part B on top of Part A's final (staged on `Kav1n/ui-refresh-a-merge`). File:line refer to the B10
commits.

### Merge
- `bb7bfe6`: `Kav1n/ui-refresh-a-merge` at `708c6ae` (merge `90431e6` = integration `0ec773f` + A's final `0dd16f4`,
  plus A's review note), merged into B9 (`b67e72a`). It brings A's fix rounds 2 and 3, UI-muscles (`f252d48`), K52,
  K54 and docs.
- **No conflicts.** `git show --remerge-diff bb7bfe6` is empty, so there are no hand edits in the merge. A's and
  UI-muscles' files came in unchanged, and no Part B file needed a change. The lockfile did not change, so no `npm ci`
  was needed; `npm run data:ensure` ran clean.
- Right after the merge: `npm run typecheck` PASS. `LINT_BASE=708c6ae npm run lint:changed` PASS (32 files, 0
  problems, once my temporary measuring spec was out of `e2e/`).

### Muscle-map workarounds removed (`5aeab3b`, `e2e/ui-refresh-training.spec.ts`)
1. **Finish sheet** (`:419`): the check no longer hides `section[aria-label="Muscles worked"]`. It now waits for the
   lazy map (`:432`) and measures the real map with the rest of the sheet: no sheet scroll, no clipped text, no box
   outside the viewport and no page overflow (`:476`), at 390×844 and 320×568 with 200% text.
2. **Route reflow** (`:783`): the map allowance and its `muscle-map-overflow` annotation are gone. On routine and
   program detail the test waits for the map to be visible (`:798`). It then requires `{ page: 0, boxes: 0 }`
   (`:831`), counting the map's boxes like any other.

No Part B container needed a change: UI-muscles' container query keeps the figures inside the card.

Overflow in px (page scrollWidth minus clientWidth; "map" is the map's own reach past the viewport), measured on
desktop-chromium. "Before" is B8's measurement with the pre-UI-muscles map.

| Screen | Width | 100% before | 100% after | 200% before | 200% after | Map card width after (100% / 200%) |
|---|---|---|---|---|---|---|
| Routine detail | 320 | 0 | 0 | 56 (map) | 0 | 296 / 272 |
| Routine detail | 390 | 0 | 0 | 21 (map) | 0 | 366 / 342 |
| Program detail | 320 | 0 | 0 | 56 (map) | 0 | 296 / 272 |
| Program detail | 390 | 0 | 0 | 21 (map) | 0 | 366 / 342 |
| Finish sheet | 320 | 0 | 0 | not measured (map hidden) | 0 (sheet scroll 0) | 278 / 238 |
| Finish sheet | 390 | 0 | 0 | not measured (map hidden) | 0 (sheet scroll 0) | 348 / 308 |

The map's card is at least 254 px at a 320 px viewport with 100% text (296 and 278 px). In the finish sheet at 200%
text it is 238 px, because Part A's Sheet padding scales with the root text. The map fits there with no overflow, so
I left it, and I note it for the reviewer.

### Bundle
`npm run check:bundle`: **184.82 KB gzip** initial route (raw 549.21 KB), preload lists 0.08 KB. Part A's final
measures 184.76 KB, so B adds **0.06 KB** over A's final. That is within A's 184.85 KB cap, so **the cap is not
raised**. Lazy chunks do not count.

### Checks
| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `LINT_BASE=708c6ae npm run lint:changed` | `lint:changed: linting 32 changed file(s) (since 708c6ae).` PASS, 0 problems |
| `npm run format:check` | `All matched files use Prettier code style!` |
| Vitest: training-ui, training-logger, training-fixround, `history/hv1-dst` (no file had a conflict) | `Test Files 4 passed (4)`, `Tests 43 passed (43)` |
| `npm run build`, `npm run check:bundle` | PASS, 184.82 KB |
| `e2e/ui-refresh-training.spec.ts`, desktop-chromium | `21 passed (4.0m)` |
| `e2e/ui-refresh-training.spec.ts`, iphone-webkit (`nice -n 10`) | `1 failed, 3 skipped, 17 passed (9.2m)`: "pass axe in dark at 390 and 1440 px" hit the 120 s test timeout inside `AxeBuilder.analyze` (load average 40-60 on 8 cores at the time). Rerun alone: `1 passed (1.5m)`. The 3 skips are the Chromium-only tests |
| `e2e/training-logger.spec.ts`, desktop-chromium | `5 passed (55.5s)` |
| `e2e/muscle-map.spec.ts`, desktop-chromium | `3 passed (14.8s)` |
| `e2e/ui-refresh-today.spec.ts`, desktop-chromium (A's smoke) | `1 failed, 9 passed (16.6m)`: `[A5-throttled]` had one outlier run out of five (`390x844:low-intake` CLS 0.4278, the others 0.0086) under the same load. Rerun alone: `1 passed (3.7m)`. Part B does not touch Today |

All runs used one spec file each, `--workers=1`, under `timeout`, on port 4959, against one production build.

### Screenshots
All shots are in `.shots/UI-refresh/B/` (not committed), retaken on the merged tree:

- `after/`: 132 files. The 11 pages (train hub, routines, routine detail, programs, program detail, history,
  logger, logger scrolled, plates, add exercise, finish summary) at 390×844, 1440×900 and 320×700, each in light,
  dark, forced-light and forced-dark.
- `after-long/`: 6 files, the logger with a long workout name at the three sizes, light and dark.
- `contact-sheet.png`: rebuilt. `before/` is unchanged.

I looked at every shot. Part A's sidebar, header, tab bar, cards and active-workout bar sit cleanly around Part B's
screens in all four schemes, and the real map shows in full in the finish sheet and the volume previews. The most
useful shots for Kavin:

- `finish-summary-390x844-light.png` and `finish-summary-320x700-light.png`: the finish sheet with the real map (at
  320 the map is below the fold, in the sheet's own scroll).
- `routine-detail-320x700-light.png`: the volume preview map at 320 px.
- `program-detail-1440x900-light.png`: the weekly volume map beside the program settings.
- `train-hub-1440x900-light.png`: Part A's shell around the train hub.
- `history-1440x900-light.png`: history cards in Part A's shell.
- `logger-390x844-light.png`: seven set rows above the fold.
- `train-hub-390x844-forced-dark.png`: forced colours.

One issue seen: on `programs-320x700-*` the title breaks inside the word ("Progra / ms"). Part A's `PageHeader` gives
the title block `flex-1` (basis 0) with `overflow-wrap: anywhere`, so the "Custom program" action never wraps to its
own row and the title shrinks instead. The fix belongs in `ui/PageHeader.tsx` (Part A); see Open issues.

### Open issues
- **Exercise detail at 200% text:** the back link still overlaps the title at 390 and 320 px; it stays for B5 or Q3.
- **B5 exercise library and detail, B6 glyph discs:** not started; they wait for UI-glyphs (round 4) and Kavin's OK.
- **Finish sheet map card at 320 px with 200% text:** 238 px, under the 254 px guideline, because Part A's Sheet
  padding scales with text size. There is no overflow and the map is readable; the decision is for the reviewer or
  Part A.
- **Programs title at 320 px:** "Programs" breaks inside the word next to the "Custom program" action, because Part
  A's `PageHeader` title block has `flex-1` (basis 0) with `overflow-wrap: anywhere`. A title block with an auto basis
  (or a min width of its longest word) in `ui/PageHeader.tsx` would wrap the action to its own row instead. This is
  Part A's file, so I did not change it.
- **Load-sensitive tests:** under load average 40-60, the WebKit axe loop (12 axe runs in 120 s) and A's throttled CLS
  test each failed once and passed alone. After B10, the axe test at `e2e/ui-refresh-training.spec.ts:637` gets 240 s on
  WebKit and keeps 120 s elsewhere, as K54 did, because K58 lets each of its 12 scans wait up to 2 s for animations
  (ruling 7d). The dark run on desktop-webkit passed alone at load average 38-40 (`1 passed (1.3m)`), and
  format:check and lint:changed passed.

## B11
Task: the last Part B items, B5 (exercise library and detail restyle) and B6 (glyph discs), on branch
`Kav1n/ui-refresh-b11`. It starts from `0799dfe` (B10 plus the axe timeout) and merges `origin/Kav1n/ui-glyphs` at
`e4b9761` (`63b1bbe`, no conflicts, lockfile unchanged). File:line refer to the B11 commits.

### Items
1. **B5, exercise library** (`exercises/ExercisesPage.tsx`): Part A's `PageHeader` (sticky) replaces the custom header.
   The back link keeps the accessible name "Back to Train" (icon-only, 44×44), and "Custom exercise" is the header
   action. The Muscle and Equipment selects sit in a rem-based auto-fit grid
   (`minmax(min(9.5rem, 100%), 1fr)`): two columns on a 390 px phone (one before), one column at 320 px or with 200%
   text. The results count uses `tabular-nums`, and rows hover with `surface-interactive-hover`. The 40 px badge in
   each row is unchanged.
2. **B5, exercise detail** (`exercises/ExerciseDetailPage.tsx`, `ExerciseDetailView.tsx`): `PageHeader` with an
   icon-only back link named "Back to Exercises" (it was a visible "Exercises" text link). The title wraps beside the
   link, which **fixes review issue 7c**: at 200% text the link overlapped the title at 390 and 320 px. In the view,
   the name heading wraps (`wrap-anywhere`, tight tracking), and the four setup facts are sunken tiles in an auto-fit
   grid (`minmax(min(8.5rem, 100%), 1fr)`). **The muscle map is untouched** (same props, no clip around it), and the
   56 px badge is unchanged. Header copy is in `EXERCISE_LIBRARY_COPY` (`features/training/copy.ts`).
   `CustomExerciseEditor` shows on `/train/exercises/new` under the new header; I did not restyle the editor itself.
3. **B6, logger card band** (`logger/ExerciseSlotCard.tsx`): a 40 px `ExerciseGlyphBadge` between the grip and the
   name. It has `-my-[3px]`, so it takes 34 px of layout height inside the band's 10 px padding. The name block is
   35 px, so **the band stays 56 px** and no set row moves. While the exercise record loads, an empty disc of the same
   size holds the slot, so the name does not shift.
4. **B6, 32 px discs**: routine editor and routine detail slot headers (`routines/RoutineEditorView.tsx`, which both
   pages render), both lists in `logger/AddExerciseSheet.tsx` (substitutes and search results), and the exercise rows
   of the History workout detail (`history/HistoryPage.tsx`, the desktop preview pane).
   - **Phone view of a History workout:** on a phone a History row opens the completed workout in the read-only logger,
     so its rows are logger cards and show the band's 40 px disc. I did not add a separate 32 px size there, so
     the logger looks the same either way.
   - All discs are decorative (`aria-hidden`, no tab stop). The exercise name stays the accessible name of each row,
     button and heading.
5. **No discs on Programs or Program detail.** No row there stands for one exercise (rows are programs, weeks and
   routines), and a disc for a routine's first exercise would mislabel the routine (coordinator ruling, msg_b924ddd2d97b).

### Rows above the fold and band heights (390×844, two exercises, wake lock held)
| | Band height | Name block | Disc | 7th row bottom (fold 787) | Rows above the fold |
|---|---|---|---|---|---|
| Before, "Upper A" | 56 | 35 | none | 763.6 | 7 |
| After, "Upper A" | 56 | 35 | 40 | 763.6 | 7 |
| Before, 62-character name | 56 | 35 | none | 786.6 | 7 |
| After, 62-character name | 56 | 35 | 40 | 786.6 | 7 |

The figures are the same on desktop-chromium and iphone-webkit. `[TR-3]` (`e2e/ui-refresh-training.spec.ts:256`)
reads 7 on both.

### Overflow (page scrollWidth minus clientWidth, px; sheets also count their own scrollers), desktop-chromium
| Screen | 320 / 100% | 320 / 200% | 390 / 100% | 390 / 200% |
|---|---|---|---|---|
| Exercise library | 0 | 0 | 0 | 0 |
| Exercise detail | 0 | 0 | 0 | 0 |
| Routine detail | 0 | 0 | 0 | 0 |
| History | 0 | 0 | 0 | 0 |
| Logger (completed) | 0 | 0 | 0 | 0 |
| Add exercise sheet (active logger) | 0 | 0 | 0 | 0 |

The library first measured 16 px at 320 px with 200% text: a plain `minmax(9.5rem, 1fr)` grid track is 304 px there,
wider than the 288 px column. Clamping it with `min(…, 100%)` fixed that, and the detail's tiles use the same clamp.

### Bundle
`npm run check:bundle`: **184.82 KB gzip** initial route, the same as B10 (+0.00 KB). Lazy chunks (raw / gzip -9
bytes, before = `0799dfe`, after = `07f97ac`):

| Chunk | Before | After |
|---|---|---|
| WorkoutLoggerPage | 117160 / 35450 | 117413 / 35519 |
| ExercisesPage | 6766 / 2551 | 6420 / 2495 |
| ExerciseDetailPage | 2006 / 1030 | 1439 / 792 |
| ExerciseDetailView | 13709 / 4403 | 13516 / 4539 |
| HistoryPage | 9945 / 3799 | 10138 / 3864 |
| RoutineEditorView | 19624 / 6412 | 19715 / 6457 |
| MovementGlyph (new, from UI-glyphs, shared by the lazy pages) | none | 9735 / 2836 |

The other training chunks (RoutineDetailPage, RoutinesPage, ProgramsPage, ProgramDetailPage, ExercisePage,
ExerciseHistoryPanel) are within a few bytes of before. No lazy import was added or changed.

### Tests added (`e2e/ui-refresh-training.spec.ts`, describe "exercise library, detail and glyph discs (B11)")
- `:978` `[TR-3]` each logger card band has a 40×40 disc that is `aria-hidden`, holds no focusable element, and
  leaves the band 56 px tall. The card heading is still named "Barbell Bench Press".
- `:1013` `[TR-6]` at 320 and 390 px with 200% text, on the library and the detail: page overflow 0, back link and
  title overlap 0 px², and the back link is at least 44×44. It also checks that a link named "Back to Exercises"
  exists.
- `:1067` `[TR-6]` the library and the detail pass axe in light and dark at 390 and 1440 px.
- **Break and revert:** I removed `className="-my-[3px]"` from the logger disc and rebuilt. `:978` failed with
  `- "band": 56, + "band": 61`. I restored the margins, rebuilt, and it passed (`1 passed (4.8s)`).

### Checks
| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `LINT_BASE=0799dfe npm run lint:changed` | `linting 17 changed file(s)` PASS, 0 problems |
| `npx prettier --check` on the changed files | PASS |
| Vitest: training-ui, training-logger, training-fixround, `logger/hv1-integration`, `routines/hv2-integration`, `programs/b6b1-integration`, `history/hv1-dst`, MovementGlyph (unit and integration) | `Tests 1 failed, 175 passed (176)`. The failure was `[PG-1] [PG-7]` in `b6b1-integration`, hitting its 30 s timeout at load average 43. Rerun alone: `3 passed` |
| `npm run build`, `npm run check:bundle` | PASS, 184.82 KB |
| desktop-chromium, one spec per run: ui-refresh-training, training-glyphs, training-logger, training-library-gyms, training-routines, training-programs, progress-exercise, muscle-map, training-setrow-reflow | 25, 4, 5, 5, 2, 6, 5, 3, 1 passed; 0 failed |
| iphone-webkit: ui-refresh-training `-g "B11\|two-exercise workout\|header and strip reflow\|name field"` | `1 failed, 6 passed`: the new `:1013` logged K36's "Importing a module script failed" (a lazy import cut off by the next `goto`). It now waits for network idle before the check (`07f97ac`): `1 passed (30.9s)` on iphone-webkit and `1 passed (21.5s)` on desktop-chromium |

All runs used one spec file each, `--workers=1`, under `timeout` and `nice -n 10`, on port 4959, against one
production build.

### Screenshots
Taken with `.shots/UI-refresh/B11/tools/train.shots.ts` (desktop-chromium, seeded data, wake lock held) on a local
scratch tree: this branch merged with the batch 12 candidate (`e6d27c0`) and `origin/Kav1n/k60-pageheader`
(`55affc4`), so the shots show the headers as they will land. That tree builds at 184.76 KB and passes
ui-refresh-training (25 passed). The scratch tree is not pushed. Everything is under `.shots/UI-refresh/B11/`:
- `after/` (48 files): exercises, exercise-detail, logger, routine-detail, routine-editor, add-exercise, programs,
  program-detail and history at 390×844 and 1440×900 in light and dark.
- History workout detail at 390×844: `after/history-detail-390x844-light.png` and `-dark.png` (coordinator's
  request). On a phone this is the read-only logger, so each exercise card shows the 40 px band disc.
- 200% text at 320×700: `after/{logger,exercises,exercise-detail}-320x700-text200-{light,dark}.png`. The detail's
  back link sits beside the wrapped title (7c).
- Forced colours: `after/logger-{390x844,1440x900}-forced-{light,dark}.png`.
- `before/` (3 files, `0799dfe`): exercises, exercise-detail and logger at 390×844 light.
- `contact-sheet.png` (built by `tools/contact.mjs`): before and after side by side, with the 200% text, forced
  colour and dark History detail shots in the last row.
- Programs and Program detail are there to show they have no discs (Items, 5). In `routine-detail-390x844-*` the
  volume preview map was still loading when the shot was taken; the 1440 shots show it drawn.

### Decisions
- No discs on Programs or Program detail (see Items, 5).
- The phone History workout view is the read-only logger, so it shows the 40 px band disc rather than 32 px (see
  Items, 4).
- No badge size changed on the library (40) or the detail (56).
- The detail's back link is icon-only with the name "Back to Exercises", like History's "Back to Train". No test used
  the old "Exercises" link name.

### Open issues
- `CustomExerciseEditor` keeps its own look under the new header; a token pass fits a later polish round.
- **Disc against the sunken band:** the badge draws `bg-surface-sunken`, the same colour as the logger and History
  bands, so the disc is set off only by its `border-line` ring. Passing a different background through `className`
  would conflict with the badge's own utility, and `MovementGlyph.tsx` is not mine to edit. If Kavin wants more
  contrast, UI-glyphs could add a surface prop.

### B11 polish (M1, M2)
The B11 review (`docs/notes/UI-refresh-B11-review.md` at `2dc3fe1` on `Kav1n/ui-refresh-b-review`) found 0 blocking,
0 major, 2 minor and 2 nits. This round fixes the two minor items on `Kav1n/ui-refresh-b11`, with new commits on top of
`e5b8e42`. N1 (disc fill on the sunken band) and N2 (inline detail labels, routine-editor wrap at 390 px) are left as
they are, as asked.

**M1, logger card name at 320×700 with 200% text** (`logger/ExerciseSlotCard.tsx`, `79f8cf4`)
- The band is a size container (`@container`), and the 40 px disc and its loading placeholder carry
  `@max-[8rem]:hidden`. Below an 8rem band the decorative disc steps aside and the name gets the full width. The
  disc is `aria-hidden`, so hiding it changes nothing for assistive technology. No change to `MovementGlyph.tsx`.
- **Threshold from measurements.** The band's content width at 200% text (`desktop-chromium` and `iphone-webkit`
  give the same figures):

  | Viewport | Band content width | Before: words split | After: disc |
  |---|---|---|---|
  | 320 px | 222 px = 6.94rem | Barbell, Bench, Press | hidden |
  | 340 px | 242 px = 7.56rem | Barbell | hidden |
  | 360 px | 262 px = 8.19rem | none | shown |
  | 375 px | 277 px = 8.66rem | none | shown |
  | 390 px | 292 px = 9.13rem | none | shown |
  | 430 px | 332 px = 10.38rem | none | shown |

  At 100% text the band is 16.88rem at 320 px and 21.25rem at 390 px, so the disc always shows there. The review
  suggested about 10rem; that would have hidden the disc at 390 px with 200% text (9.13rem), which the task keeps, so
  I chose 8rem, between the last width that splits a word (7.56rem) and the first that does not (8.19rem).
- **320×700, 200% text, before (`e5b8e42`) and after** (first card "Barbell Bench Press"; the second card,
  "Barbell Back Squat", in brackets). Same on Chromium and WebKit:

  | | h2 width | Lines | Words split | Band height | Disc |
  |---|---|---|---|---|---|
  | Before | 74 px | 6 (5) | Barbell, Bench, Press (Barbell, Squat) | 354.5 px (317.3) | 40 px |
  | After | 130 px | 3 (3) | none (none) | 214.2 px (214.2) | hidden |

  The after figures match the pre-glyph base `0799dfe` the reviewer measured (130 px, 3 lines, 214 px). At 340 px
  with 200% text the name went from 94 px, 4 lines, "Barbell" split, 251.3 px band, to 150 px, 3 lines, no split,
  214.2 px.
- **Phone History view:** a completed workout opens in the same read-only logger card, and gives the same figures
  (measured with a completed workout at every width above).
- **390×844, wake lock held, unchanged on Chromium and WebKit:** bands 56 px, name block 35 px, disc 40 px. "Upper A":
  7th row bottom 763.6 px, fold 787, **7 rows, 23.4 px margin**. 62-character name: 786.6 px, **7 rows, 0.4 px
  margin**.
- **Overflow:** page overflow 0 px on the active logger and the phone History workout at 320, 340, 360, 375, 390 and
  430 px with 100% and 200% text (Chromium and WebKit).

**New test** (`e2e/ui-refresh-training.spec.ts:1014`, `c15b5ed`), run for the active logger and for a completed
(History) workout: at 390×844 with 100% text the card disc is visible; at 320×700 with 200% text no word of either
card title has client rects on more than one line, the disc measures 0 px and the page does not overflow; at 390 px
with 200% text the disc is visible again; back at 100% text it returns at 320 px. Cards are counted only when on
screen (the desktop History pane is in the DOM but `display: none` on a phone).
- **Break and revert:** I put `ExerciseSlotCard.tsx` back to `e5b8e42` and rebuilt. Both tests failed, as expected:
  `Error: active logger card at 320 px, 200% text` with `broken: ["Barbell", "Bench", "Press"], disc: 40` and
  `broken: ["Barbell", "Squat"], disc: 40`, and the same for the completed workout (`2 failed`). With the fix
  restored and rebuilt: `2 passed`.

**M2, routine-detail shots captured the map skeleton** (`.shots/UI-refresh/B11/tools/train.shots.ts`, not committed)
- `shot()` now waits, before every screenshot, until no `[data-muscle-map-placeholder]` is in the page and every
  `[data-ui="muscle-map"]` holds its drawn `svg.muscle-map-svg`. Exercise detail, routine detail and program detail
  also wait for `main [data-ui="muscle-map"] svg.muscle-map-svg` after navigation.
- History workout detail now opens by going to the row's link rather than clicking it; with 200% text and forced
  colours the click sat under the sticky header and the run hung.
- I retook the whole pack rather than a subset, so every shot comes from the same build and has passed the map
  guard. The scratch tree is this branch at `c15b5ed` merged with the batch 12 candidate (`e6d27c0`) and
  `origin/Kav1n/k60-pageheader` (`55affc4`); it builds at 184.77 KB and is not pushed. `after/` now holds 50 files:
  - every page at 390×844 and 1440×900 in light and dark (38 files), including
    `history-detail-390x844-{light,dark}`; `routine-detail-390x844-{light,dark}` now show the drawn volume map;
  - 200% text at 320×700: `{logger,history-detail,exercises,exercise-detail}-320x700-text200-{light,dark}`. In
    `logger-320x700-text200-*` the first card reads "Barbell / Bench / Press" on whole words with no disc;
  - forced colours: `logger-{390x844,1440x900}-forced-{light,dark}`;
  - `contact-sheet.png` rebuilt from these, with `logger-320x700-text200-dark` added to the last row.

  I looked at every map shot on the contact sheet and at the 390 logger, History detail and 320 logger shots one by
  one; no skeleton is left.
- Pre-existing, not part of this round: at 320×700 with 200% text the KPI strip's duration ("27:05") breaks inside
  the number. It was the same on `e5b8e42`.

**Bundle:** `npm run check:bundle` on this branch: **184.82 KB gzip**, +0.00 KB over `e5b8e42` (the change is two
class names and the container rule in the CSS, which `check:bundle` does not count). On the merged shots tree:
184.77 KB.

**Checks**
| Check | Result |
|---|---|
| `npx prettier --check` on the changed files | PASS |
| `npm run typecheck` | PASS (0 errors) |
| `LINT_BASE=e5b8e42 npm run lint:changed` | `linting 2 changed file(s)` PASS |
| Vitest: training-logger, `logger/hv1-integration`, training-fixround, `history/hv1-dst`, `routines/hv2-integration` | `Test Files 5 passed (5)`, `Tests 39 passed (39)` |
| `npm run build`, `npm run check:bundle` | PASS, 184.82 KB |
| `e2e/ui-refresh-training.spec.ts`, desktop-chromium | `27 passed (4.5m)` |
| `e2e/training-glyphs.spec.ts`, desktop-chromium | `4 passed (25.3s)` |
| iphone-webkit (`nice -n 10`, `--trace=off`): `-g "card name breaks only\|40 px disc\|two-exercise workout"` | `4 passed (26.1s)`, `rows-above-fold: 7` |
| Break and revert of `ExerciseSlotCard.tsx` (desktop-chromium) | `2 failed` without the fix, `2 passed` with it |

All Playwright runs used one spec file each, `--workers=1`, under `timeout` and `nice -n 10`, on port 4959, against
one production build. The measurement specs were temporary and are not committed.

**Commits:** `79f8cf4` M1 fix; `c15b5ed` M1 test; the commit after it: this sub-section. All three are pushed to `origin/Kav1n/ui-refresh-b11`.
