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
| `features/training/components/look.ts` (new) | Shared class recipes: `CAPS_LABEL`, `PAGE_TITLE`, `CARD`, `BAND`, `INTERACTIVE`, `ROW`, `ROW_LIST`, `ROW_META`, `CHIP`, `ICON_ACTION`, `TIP` |
| `logger/ExerciseSlotCard.tsx` | B1: banded header, wrapping name, caps micro-header, single-row footer (Add set, then Warm-ups and Plates), focused card with an accent border plus a 2 px inset outline (a thickness cue, not colour alone) |
| `logger/SetRow.tsx`, `logger/setRow.css` | B2: sunken 44 px cells with a control border; completed row with a 3 px success bar, soft fill and raised cells; reflow stages 0–3 unchanged |
| `logger/WorkoutKpiStrip.tsx` (new), `logger/workoutKpis.ts` (new), `logger/WorkoutKpiStrip.test.tsx` (new) | B4: sticky Duration, Volume and Sets strip; volume through the same helper as the finish summary; duration tick isolated in `ElapsedValue` |
| `logger/WorkoutNameField.tsx` (new) | The header name as an auto-growing textarea that wraps (never truncates), active and completed; the re-fit after a resize waits one animation frame, which stops WebKit's "ResizeObserver loop" page error |
| `logger/WorkoutLoggerPage.tsx` | Header and strip layout, tighter vertical rhythm for B3; the header actions may shrink and wrap, so with 200% text the share label wraps instead of widening the page; the wake-lock status is a small sun glyph with sr-only text and a tooltip (the words wrapped the subtitle on iPhone and cost a set row); P2a Issue 1 |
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
wrapped the date line under the name onto a second line, making the sticky header 14 px taller. The status is now a
12 px sun glyph with the same words for screen readers and as a tooltip, so a real iPhone gets the 6 rows too.

Targets and type stay at the rules (44 px cells, the caps scale). A 7th row needs one of these; both are product calls,
so I left them out:
1. Hide A's "Active session controls" aside on the logger route at 390 px while no rest timer runs (as P2a already does
   on desktop). This is Part A's file.
2. Fold the rest row into the exercise band (a deviation from B1, which puts it under the band).

## Bundle
`npm run check:bundle`: initial route **183.00 KB gzip (raw 542.97 KB), against the merged base `c706f2d` at
183.00 KB gzip (raw 542.97 KB): +0.00**. PASS (cap +0.3). The base was measured from a clean `git archive` build of
`c706f2d`; the earlier base `b1eeb3a` was also 183.00.

Lazy chunks, gzip KB:

| Chunk | Base `c706f2d` | Part B |
|---|---|---|
| WorkoutLoggerPage JS | 34.10 | 35.73 |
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

## Screenshots
`.shots/UI-refresh/B/after/` (not committed), with `before/` from BASE and `contact-sheet.png`. Light and dark at
390×844 and 1440×900 for: logger, logger scrolled, train hub, routines, routine detail, programs, program detail,
history, plate calculator, add exercise, finish summary; plus forced colours and 320 px for the logger and a long-name
logger.

## Open issues and follow-ups
- **Rows above the fold:** 6 against a target of 7 (Chromium and WebKit); the two options above need a product call.
- **Finish summary muscle map at 200% text:** its figures overflow the sheet in this branch; UI-muscles fixes that with its container query, so my 200% test hides the map. Remove that line in B8 once UI-muscles is in.
- **index CSS +0.68 KB** (not counted by `check:bundle`).
- **Exercise detail at 200% text:** the back link overlaps the title at 390 and 320 px; fixed with the detail restyle
  after UI-muscles.
- **B5 exercise library and detail, B6 glyph discs:** wait for UI-glyphs, UI-muscles and Kavin's OK.
- **B8:** after Part A merges, move HistoryPage onto `Card` with three header buttons, remove the FinishSummarySheet
  `max-h-[calc(90dvh-11rem)]` workaround, adopt `PageHeader`, swap the literal values in `look.ts` for A's tokens,
  and retake the shots.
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
