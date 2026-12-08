# HV-2 — Training: rest-timer control on the card and in the routine editor, estimated routine duration

## Outcome
Completed both deliverables from Kavin's Hevy picks #3 (`TR-14`) and #6 (`PG-9`) with zero schema changes and **+0.00 KB** added to the initial-route bundle (`185.01 KB` gzip before and after):

1. **Shared rest-timer control (`TR-14`):** Added `RestPresetControl` (`components/RestPresetControl.tsx`) with a >= 44x44 px trigger button (`Rest 2:00` or `Rest off`, timer icon, accessible name including visible text + exercise name per WCAG 2.5.3) opening a React Aria single-selection menu (`Off`, `1:00`, `1:30`, `2:00`, `3:00`, `Custom…`, `Use default (m:ss)`), plus a custom popover `Dialog` with U1 `NumberField` (0–3600 s, step 15, Save / Cancel). Wired it directly under the header of `ExerciseSlotCard` (with the `•••` → `Rest timer duration` menu item opening the same control and a short `Runs after round` note on non-last superset slots) and in `RoutineEditorView` (replacing the bare `Rest override (seconds, 0 = default)` field so routines can now store `0` = Off and `null` = Use default).
2. **Estimated routine duration (`PG-9`):** Added pure `estimateRoutineDurationSec` and `createRoutineRestResolver` in `routines/estimate.ts`, displaying `about N min` (via `formatDuration(sec, 'summary')`) on each routine card in `RoutinesPage`, in the `RoutineDetailPage` header, and in `VolumePreviewPanel` labelled `Estimated time`, updating live while editing and hidden when a routine has no planned sets.
3. **Copy:** Centralized all new user-visible strings in `routines/copy.ts` and listed them under `Copy for content.md` below.

## Files changed

### New files
- `apps/web/src/features/training/routines/copy.ts` — Centralized HV-2 user-visible strings (`REST_PRESET_SECONDS`, `REST_CONTROL_COPY`, `ROUTINE_ESTIMATE_COPY`).
- `apps/web/src/features/training/routines/estimate.ts` — Pure `estimateRoutineDurationSec` and `createRoutineRestResolver`.
- `apps/web/src/features/training/routines/estimate.test.ts` — 10 unit tests covering every estimator rule, rounding boundary, superset uneven set counts, warm-up cap, Off = 0, and rest resolution precedence.
- `apps/web/src/features/training/components/RestPresetControl.tsx` — Shared rest-timer trigger, React Aria preset menu (`selectionMode="single"`), and custom seconds popover dialog.
- `apps/web/src/features/training/components/RestPresetControl.test.tsx` — 5 unit/component tests covering presets, Off, Use default, Custom bounds/step/Cancel, `aria-checked`, keyboard navigation, Escape, and disabled/variant states.
- `apps/web/src/features/training/routines/hv2-integration.test.tsx` — 3 integration tests (`fake-indexeddb` + Testing Library) for logger rest persistence/timer behavior, routine editor Off (0) / Use default (null) persistence + workout start, and live/persisted routine duration estimates.
- `e2e/training-rest-estimate.spec.ts` — 3 Playwright E2E tests covering `[TR-14]` and `[PG-9]`, keyboard interaction, 44x44 px target check, and `expectNoAxeViolations` with the menu open on both `desktop-chromium` (1440x900) and `iphone-webkit` (390x844).
- `docs/notes/HV-2.md` — This hand-off note.

### Small edits to existing files
- `apps/web/src/features/training/logger/ExerciseSlotCard.tsx`:
  - Added visible `<RestPresetControl variant="row">` directly under the card header, showing effective rest and writing through `onUpdateSlotMeta({ restSec })`.
  - Changed the `•••` menu item `Rest timer duration` (`id: 'rest'`) to open the shared `RestPresetControl` menu instead of a second inline editor; removed the old inline rest editor and unused `NumberField` import.
  - Computed `evaluateSupersetStep(workout.exercises, slot.key)` to show `Runs after round` on non-last superset slots without changing the TR-5 superset rest rule.
- `apps/web/src/features/training/routines/RoutineEditorView.tsx`:
  - Replaced `Rest override (seconds, 0 = default)` `NumberField` with `<RestPresetControl variant="field" fieldLabel="Rest timer">` storing `0` for Off and `null` for Use default.
  - Added `useExercisePrefsMap()` and live `estimatedDurationSec`, passing it to `VolumePreviewPanel` and notifying optional `onEstimateChange` so `RoutineDetailPage`'s header updates live while editing.
- `apps/web/src/features/training/routines/VolumePreviewPanel.tsx`:
  - Added optional `estimatedDurationSec?: number | null` prop and rendered the `Estimated time` / `about N min` bar above the muscle volume list when non-null and > 0 (hidden otherwise).
- `apps/web/src/features/training/routines/RoutinesPage.tsx`:
  - Added `useSettings()` and `useExercisePrefsMap()` once at page level (zero new IndexedDB reads per card) and rendered ` · about N min` in each routine card's meta line after the exercise count when non-null.
- `apps/web/src/features/training/routines/RoutineDetailPage.tsx`:
  - Added `useSettings()`, `useAllExercises()`, and `useExercisePrefsMap()` and rendered `about N min` in the sticky header (updating live via `RoutineEditorView`'s `onEstimateChange` and hidden when null).
- `apps/web/src/features/training/training-logger.test.tsx`:
  - Updated lines 596–601 where the existing logger integration test clicked `•••` → `Rest timer duration` → `Save rest` to instead select `2:00` from the shared `RestPresetControl` menu.

## Commands and tests run

All commands run on Linux build server (`Node v26.14.0`, `E2E_PORT=4967`), following AGENTS.md server CPU rules:

| Command | Result |
|---|---|
| `npx prettier --check <13 changed/new files>` | PASS (all matched files use Prettier code style) |
| `npm run lint:changed` | PASS (13 files linted, 0 errors, 0 warnings) |
| `npm run typecheck` | PASS (core, server, web, data, root, e2e all clean) |
| `npx vitest run apps/web/src/features/training/routines/estimate.test.ts apps/web/src/features/training/components/RestPresetControl.test.tsx apps/web/src/features/training/routines/hv2-integration.test.tsx` | PASS (3 files, 18 tests passed) |
| `npx vitest run apps/web/src/features/training/training-logger.test.tsx apps/web/src/features/training/programs/b6b1-integration.test.tsx` | PASS (2 files, 24 tests passed) |
| `npm run build && npm run check:bundle` | PASS (`185.01 KB` gzip, 14.99 KB headroom) |
| `timeout 900 npx playwright test e2e/training-rest-estimate.spec.ts --project=desktop-chromium --workers=1` | PASS (3/3 passed in 17.2s) |
| `nice -n 10 timeout 1200 npx playwright test e2e/training-rest-estimate.spec.ts --project=iphone-webkit --workers=1` | PASS (3/3 passed in 27.3s) |
| `timeout 900 npx playwright test e2e/training-routines.spec.ts --project=desktop-chromium --workers=1` | PASS (2/2 passed in 19.8s) |
| `timeout 900 npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1` | PASS (5/5 passed in 25.1s) |

## Bundle before and after

- **Before (`1f4c559`):** `536.37 KB` raw / **`185.01 KB` gzip** (`14.99 KB` headroom under 200 KB budget).
- **After (HV-2):** `536.37 KB` raw / **`185.01 KB` gzip** (**`+0.00 KB` delta**, within the `0.05 KB` HV-2 cap; all new code loads exclusively inside lazy training chunks).

## Story → test table

| Story | Test file | Test name |
|---|---|---|
| `TR-14` | `apps/web/src/features/training/components/RestPresetControl.test.tsx` | `shows the effective default duration on the trigger and marks Use default as selected` |
| `TR-14` | `apps/web/src/features/training/components/RestPresetControl.test.tsx` | `shows "Rest off" when value is 0 and marks Off as selected` |
| `TR-14` | `apps/web/src/features/training/components/RestPresetControl.test.tsx` | `writes the expected value for Off, every preset, and Use default` |
| `TR-14` | `apps/web/src/features/training/components/RestPresetControl.test.tsx` | `supports Custom… with 15 s step, 0–3600 bounds, Save, and Cancel` |
| `TR-14` | `apps/web/src/features/training/components/RestPresetControl.test.tsx` | `supports keyboard navigation, Escape to close, and renders field label or superset note` |
| `TR-14` | `apps/web/src/features/training/routines/hv2-integration.test.tsx` | `[TR-14] logger card writes restSec, starts matching rest timer on next completed set, keeps running timer, and starts none for Off` |
| `TR-14` | `apps/web/src/features/training/routines/hv2-integration.test.tsx` | `[TR-14] routine editor saves Off as 0 and Use default as null, and starting the routine preserves 0` |
| `TR-14` | `apps/web/src/features/training/training-logger.test.tsx` | `[TR-3] [TR-4] [TR-5] [TR-6] [TR-8] [PG-6] full active logger flow…` (card options → `Rest timer duration` → `2:00`) |
| `TR-14` | `e2e/training-rest-estimate.spec.ts` | `[TR-14] logger rest row shows default, updates to 1:30 and starts 1:30 timer, Off starts no timer, keyboard & axe pass` |
| `TR-14` | `e2e/training-rest-estimate.spec.ts` | `[TR-14] routine editor sets Off, saves, starts workout and shows Rest off on logger card` |
| `PG-9` | `apps/web/src/features/training/routines/estimate.test.ts` | 10 unit tests (`returns null when…`, `5-minute minimum`, `plain sets`, `durationSec`, `warm-up rest cap`, `Off = 0`, `60 s setup per slot`, `rounding boundaries`, `superset uneven rounds`, `slot/pref/class-default precedence`) |
| `PG-9` | `apps/web/src/features/training/routines/hv2-integration.test.tsx` | `[PG-9] routine card, detail header, and volume preview show estimated duration and update live on edit` |
| `PG-9` | `e2e/training-rest-estimate.spec.ts` | `[PG-9] seeded routine shows estimated duration on card and header and updates after adding a set` |

## Decisions and why
- **WCAG 2.5.3 Label in Name on `RestPresetControl` trigger:** Formatted the accessible name as `"Rest 2:00, Barbell Bench Press"` / `"Rest off, Barbell Bench Press"` so it starts with the visible trigger label while still naming the exercise when several cards are on screen.
- **Controlled popover transition for `Custom…` and `•••` → `Rest timer duration`:** Deferred opening the custom popover / preset menu with `window.setTimeout(..., 0)` after the previous React Aria `Menu` closes so the closing menu's focus restoration never fights the opening overlay; explicitly restore focus to the trigger button when the custom dialog closes.
- **Setup time for empty slots:** Counted the 60 s per-slot setup for slots with at least one planned set so an empty slot with 0 planned sets does not add phantom setup time (matches `exercises.length * 60` for all normal routines with sets).
- **Live header estimate on `RoutineDetailPage`:** Added an optional `onEstimateChange` callback on `RoutineEditorView` so `RoutineDetailPage`'s sticky header updates immediately as sets or rest timers are edited (before clicking Save), while still rendering the saved routine's estimate immediately on initial mount.
- **Estimated time rendered above empty-volume check in `VolumePreviewPanel`:** Ensures routines that contain only warm-up sets or exercises without mapped muscles still show `Estimated time` whenever `estimatedDurationSec` is non-null.

## Public exports added
None. All new modules are internal to the lazy-loaded Training feature (`apps/web/src/features/training/`).

## `ui/` candidates, core proposals and design deviations
- **`ui/` candidate:** `RestPresetControl` is training-specific (rest presets and fallback resolution), so it belongs in `features/training/components/`. No new `ui/` primitive needed.
- **Core proposal:** `estimateRoutineDurationSec` lives in `apps/web/src/features/training/routines/estimate.ts` per HV-2 allowed paths (`packages/core` not allowed). If future surfaces outside Training (or a worker/CLI) need routine duration estimates, it can be moved cleanly to `packages/core/src/training/estimate.ts` with zero behavioral changes.
- **Design deviations:** None. Placement and accent styling of the logger rest row match the Graphite Grid reference (`design-directions/logger.html`) using today's tokens.

## Copy for `content.md`
All new HV-2 user-visible strings live in `apps/web/src/features/training/routines/copy.ts`:

| Key | Copy | Where |
|---|---|---|
| `REST_CONTROL_COPY.fieldLabel` | `"Rest timer"` | Routine editor field label |
| `REST_CONTROL_COPY.triggerOff` | `"Rest off"` | Logger row & routine editor trigger when 0 s |
| `REST_CONTROL_COPY.triggerDuration` | `"Rest {m:ss}"` | Logger row & routine editor trigger when > 0 s |
| `REST_CONTROL_COPY.triggerOffAria` | `"Rest off, {exercise}"` | Trigger accessible name when Off |
| `REST_CONTROL_COPY.triggerDurationAria` | `"Rest {m:ss}, {exercise}"` | Trigger accessible name when > 0 s |
| `REST_CONTROL_COPY.menuAriaLabel` | `"Rest timer for {exercise}"` | Preset menu accessible label |
| `REST_CONTROL_COPY.optionOff` | `"Off"` | Preset menu item (writes `0`) |
| `REST_PRESET_SECONDS` | `"1:00"`, `"1:30"`, `"2:00"`, `"3:00"` | Preset menu items (60, 90, 120, 180 s) |
| `REST_CONTROL_COPY.optionCustom` | `"Custom…"` | Preset menu item opening seconds dialog |
| `REST_CONTROL_COPY.optionUseDefault` | `"Use default ({m:ss})"` / `"Use default (off)"` | Preset menu item (writes `null`) |
| `REST_CONTROL_COPY.customDialogAria` | `"Custom rest timer for {exercise}"` | Custom dialog accessible label |
| `REST_CONTROL_COPY.customFieldLabel` | `"Rest timer (seconds)"` | Custom `NumberField` label |
| `REST_CONTROL_COPY.customOffHint` | `"Off"` | Helper preview in custom dialog when value is 0 |
| `REST_CONTROL_COPY.customSave` | `"Save"` | Custom dialog primary button |
| `REST_CONTROL_COPY.customCancel` | `"Cancel"` | Custom dialog secondary button |
| `REST_CONTROL_COPY.supersetAfterRoundNote` | `"Runs after round"` | Logger rest row note on non-last superset slots |
| `ROUTINE_ESTIMATE_COPY.label` | `"Estimated time"` | Label inside `VolumePreviewPanel` |
| `ROUTINE_ESTIMATE_COPY.aboutDuration` | `"about {summary}"` (e.g. `"about 45 min"`, `"about 1 h 20 min"`) | Routine card meta line, routine detail header, and `VolumePreviewPanel` |

## Screenshots (`.shots/HV-2/`, gitignored)
Captured against the production build at `390×844` and `1440×900` and visually inspected:
- `.shots/HV-2/logger-rest-row-390x844.png`, `.shots/HV-2/logger-rest-row-1440x900.png` — Logger exercise card with visible rest row and non-last superset `Runs after round` note.
- `.shots/HV-2/logger-rest-menu-390x844.png`, `.shots/HV-2/logger-rest-menu-1440x900.png` — Logger card with the rest preset menu open and active choice marked.
- `.shots/HV-2/routines-list-estimate-390x844.png`, `.shots/HV-2/routines-list-estimate-1440x900.png` — Routine cards showing `about N min` in the meta line (and desktop split pane with `Estimated time`).
- `.shots/HV-2/routine-detail-header-estimate-390x844.png`, `.shots/HV-2/routine-detail-header-estimate-1440x900.png` — Routine detail header and `VolumePreviewPanel` with `Estimated time`.
- `.shots/HV-2/routine-editor-rest-control-390x844.png`, `.shots/HV-2/routine-editor-rest-control-1440x900.png` — Routine editor `Rest timer` control inline in the slot form.

## Open issues & recommended follow-ups
- **Open issues:** None.
- **Follow-ups:**
  - When `B8` merges into `Kav1n/feat-fitness-nutrition-app`, merge `origin/Kav1n/feat-fitness-nutrition-app` into this branch and re-run targeted checks + bundle measurement as requested.
  - Copy strings from `Copy for content.md` above into `docs/design/content.md` during coordinator doc sync.
  - Real-iPhone touch/VoiceOver verification of `RestPresetControl` menu & custom popover can be included in the K5 real-iPhone checklist.
