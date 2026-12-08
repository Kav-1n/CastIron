VERDICT: PASS

# UI-refresh B11 review (`e5b8e42`, tested on `92d554d` / `refs/coord/b11-on-b13`)

Independent review of Part B's final round B11 (`origin/Kav1n/ui-refresh-b11` at `e5b8e42`, covering commits
`031d268`, `c341984`, `31c0c05`, `07f97ac`, `e5b8e42` over glyph merge `63b1bbe`), verified on the coordinator's
batch-13 candidate merge `92d554da71e353a9b7046ed74b05a6b2f8e04a13` (`9f73821` + `e5b8e42`).

## Issue counts

- **Blocking:** 0
- **Major:** 0
- **Minor:** 2 (M1: logger card name mid-word breaks at `320×700 / 200%` text; M2: `routine-detail-390x844-*` shots
  captured loading skeleton)
- **Nit:** 2 (N1: disc `bg-surface-sunken` fill matches logger/History band; N2: four pre-existing inline detail-fact
  labels + 4-line routine-editor slot name at 390 px)

## Checklist summary (items 1–9)

1. **B3 fold & band height — PASS:** Measured on both `desktop-chromium` and `iphone-webkit` (`nice -n 10`) at
   `390×844` with wake lock held (`foldY = 787.0 px`):
   - `"Upper A"`: `bandHeight = 56 px`, `discSize = 40 px`, `row7Bottom = 763.6 px`, **`7` rows**, **`23.4 px` margin**
     (identical to `0799dfe` before B11; the `-my-[3px]` margins add `0.0 px` to the band).
   - 62-character name: `bandHeight = 56 px`, `discSize = 40 px`, `row7Bottom = 786.6 px`, **`7` rows**, **`0.4 px`
     margin** on both Chromium and WebKit (identical to `0799dfe`).
2. **Overflow, 44×44 targets, and 7c fix — PASS:** `0 px` horizontal overflow at `320` and `390 px` in `100%` and
   `200%` text across Exercise library, Exercise detail, Routine detail, History, Logger, and `AddExerciseSheet`. On
   `/train/exercises` and `/train/exercises/$id` at `320` and `390 px` with `200%` text, back-link targets are
   `>= 44×44` and back-link/title overlap is `0 px²` (open issue 7c fixed).
3. **Glyph discs — PASS:** Probed across every screen on `92d554d`:
   - Logger card band: `40×40`, `aria-hidden="true"`, `focusable: false`, heading accessible name stays
     `"Barbell Bench Press"`, glyphs match (`horizontalPush`, `squat`).
   - Routine editor & Routine detail (`RoutineEditorView.tsx:779`): `32×32`, `aria-hidden="true"`, `focusable: false`.
   - `AddExerciseSheet` (both substitutes `:165` and search results `:234`): `32×32`, `aria-hidden="true"`,
     `focusable: false`.
   - Desktop History preview pane (`HistoryPage.tsx:418`, `1440×900`): `32×32`, `aria-hidden="true"`,
     `focusable: false`, glyphs `horizontalPush` & `squat`.
   - Exercise library (`40×40`) and Exercise detail (`56×56`): unchanged and verified (`training-glyphs.spec.ts` `4/4`).
   - Programs (`/train/programs`) and Program detail (`/train/programs/$id`): **`0` discs** (per option A ruling).
4. **Axe in light & dark — PASS:** All changed screens pass axe in light and dark at `390` and `1440 px` (covered by
   `ui-refresh-training.spec.ts` 25/25 and `training-glyphs.spec.ts` 4/4).
5. **Exercise detail `MuscleMap` — PASS:** `ExerciseDetailView.tsx` passes the exact same `MuscleMap` props with no
   clip wrapper; probed at `320/100%`, `320/200%`, `390/100%`, and `390/200%`: `{ ov: 0, svgs: 2, insideCard: true }`
   in every case, and `e2e/muscle-map.spec.ts` passes `3/3`.
6. **Bundle & lazy chunks — PASS:**
   - Initial route (`npm run check:bundle` on `92d554d`): **`185.38 KB` gzip** (`raw 550.28 KB`), **`+0.00 KB`** over
     `9f73821`'s `185.38 KB` (budget `<= +0.30 KB`; `14.62 KB` headroom under 200 KB); preload lists `0.08 KB`.
   - Lazy chunks (raw / `gzip -9` bytes, matching B11 note within ~10 bytes):
     - `WorkoutLoggerPage`: `117380 / 35509` (note: `117413 / 35519`)
     - `ExercisesPage`: `6430 / 2501` (note: `6420 / 2495`)
     - `ExerciseDetailPage`: `1439 / 793` (note: `1439 / 792`)
     - `ExerciseDetailView`: `13526 / 4546` (note: `13516 / 4539`)
     - `HistoryPage`: `10138 / 3862` (note: `10138 / 3864`)
     - `RoutineEditorView`: `19715 / 6451` (note: `19715 / 6457`)
     - `MovementGlyph`: `9735 / 2836` (note: `9735 / 2836`)
7. **Do-not-edit list & lazy-import rule — PASS:** `git show --remerge-diff --format="" 63b1bbe` is empty.
   `git diff --stat 63b1bbe e5b8e42` touches 10 files, all inside `apps/web/src/features/training/`,
   `docs/notes/UI-refresh-B.md`, and `e2e/ui-refresh-training.spec.ts`. Zero edits to glyph drawings,
   `MovementGlyph.tsx`, `MuscleMap.tsx`/`muscle-map/**`, `apps/web/src/ui/**`, `apps/web/src/app/**`,
   `ActiveWorkoutBar.tsx`, `ActiveWorkoutSlot.tsx`, `package.json`, root configs, or `e2e/training-glyphs.spec.ts`.
   Zero new or changed `lazy()` or dynamic `import()` calls.
8. **Screenshots (`.shots/UI-refresh/B11/`) — Mostly ready (see M2):** Coverage matches the brief (`48` files in
   `after/`, `3` in `before/`, `contact-sheet.png`, all light/dark 390 & 1440, 320/200%, forced colours, History phone
   detail, Programs/Program detail with 0 discs) and reflects the running code cleanly — except
   `after/routine-detail-390x844-{light,dark}.png`, which captured the grey `MuscleMap` loading skeleton (M2).
9. **Copy & code quality — PASS (see N2):** New header copy lives in `EXERCISE_LIBRARY_COPY` (`copy.ts:211-220`), zero
   new inline styles, zero dead code, and the new E2E tests catch real regressions (verified by break-and-revert).

## Coordinator items (a–d)

- **a. Desktop History preview pane uses 32 px discs — Confirmed:** Probed on `/train/history` at `1440×900`
  (`HistoryPage.tsx:418`): both exercise rows (`Barbell Bench Press`, `Barbell Back Squat`) render `32×32`
  `aria-hidden="true"` discs with zero focusable children, matching `after/history-1440x900-light.png`.
- **b. `logger-320x700-text200-light.png` card name breaking mid-word — Real B11 regression (Minor M1):**
  - Captured side-by-side shots at `320×700` / `200%` text on `0799dfe`
    (`.shots/UI-refresh/B11-review/logger-320x700-text200-before-0799dfe.png`) vs `92d554d`
    (`.shots/UI-refresh/B11-review/logger-320x700-text200-after.png`):
    - Before B11 (`0799dfe`): `h2Width = 130 px`, `lineCount = 3` (`"Barbell / Bench / Press"`), `brokenWords = []`,
      `bandHeight = 214 px`.
    - After B11 (`92d554d`): `h2Width = 74 px` (`-56 px` lost to the `40 px` disc + `16 px` `gap-2` at 200%),
      `lineCount = 6` (`"Barb / ell / Benc / h / Pres / s"`), `brokenWords = ["Barbell", "Bench", "Press"]`,
      `bandHeight = 355 px` (`+141 px`).
    - At `320/100%` (`h2Width = 139 px`) and `390/200%` (`h2Width = 144 px`), `brokenWords = []`.
  - **Rating & recommendation:** Minor (only hits `320 px` combined with `200%` text; `320/100%` and `390/200%` stay
    clean), but visibly degrades readability and adds `141 px` of vertical bloat. Because the disc is decorative, it
    **should step aside** via a `rem` container query on the logger band (`ExerciseSlotCard.tsx:931`): at `320/200%`
    the band is `~8.5rem` wide vs `~10.7rem` at `390/200%` and `~18.5rem` at `320/100%`, so `@container` on the band
    with `hidden @[10rem]:inline-flex` on `<ExerciseGlyphBadge>` and its placeholder hides the disc only when narrow at
    `200%` text and restores whole-word titles.
- **c. `07f97ac` (`waitForLoadState('networkidle')`) — Confirmed safe:** The test's own back-to-back `page.goto()`
  cancelled an in-flight lazy chunk download in WebKit (not an app bug). `07f97ac` added no `allowedConsoleErrors`
  pattern; `e2e/support/test.ts` still allows only `WEBKIT_CANCELLED_DATA_FETCH` (`/data/*.json`), so any real K36
  module-import error still fails the console guard.
- **d. Disc `bg-surface-sunken` against sunken logger band — Nit (N1):** Inspected `after/logger-390x844-light.png`,
  `-dark.png`, `-forced-light.png`, and `-forced-dark.png`. In forced colours, the `CanvasText` ring and silhouette look
  sharp. In light and dark, `bg-surface-sunken` blends into the band so only the `1 px` `border-line` ring frames it —
  clean and legible, slightly quieter than the raised white disc in `graphite-lavender/logger-light.png`. Not a B11
  defect (`MovementGlyph.tsx` is outside B11's scope); optional UI-glyphs `surface` prop if Kavin wants stronger
  separation.

## Findings

### M1. Logger card name breaks every word mid-word at `320×700` with `200%` text (minor)
- **Location:** `apps/web/src/features/training/logger/ExerciseSlotCard.tsx:931,941-948`
- **Evidence:** `.shots/UI-refresh/B11-review/logger-320x700-text200-before-0799dfe.png` (`h2Width: 130 px`, `3` lines,
  `brokenWords: []`, `bandHeight: 214 px`) vs `.shots/UI-refresh/B11-review/logger-320x700-text200-after.png`
  (`h2Width: 74 px`, `6` lines, `brokenWords: ["Barbell", "Bench", "Press"]`, `bandHeight: 355 px`).
- **Suggested fix:** Mark the logger card band `@container` and hide the decorative disc below `10rem`
  (`hidden @[10rem]:inline-flex`) so it stays visible at `320/100%`, `390/100%`, and `390/200%` while stepping aside at
  `320/200%`.

### M2. `routine-detail-390x844-{light,dark}.png` captured the `MuscleMap` loading skeleton (minor)
- **Location:** `.shots/UI-refresh/B11/after/routine-detail-390x844-{light,dark}.png` and `contact-sheet.png`
- **Evidence:** Direct inspection shows two grey skeleton boxes instead of the drawn Front/Back figures.
- **Suggested fix:** Wait for `main [data-ui="muscle-map"] svg` in `tools/train.shots.ts`, retake those two shots, and
  rebuild `contact-sheet.png` before sending the pack to Kavin.

### N1. Logger/History band disc uses `bg-surface-sunken` on a sunken band (nit)
- **Location:** `apps/web/src/features/training/logger/ExerciseSlotCard.tsx:942`, `history/HistoryPage.tsx:418`
- **Evidence:** `after/logger-390x844-{light,dark,forced-light,forced-dark}.png` — crisp in forced colours, subtle ring
  only in light/dark. Optional UI-glyphs `surface` prop follow-up if Kavin prefers a raised disc.

### N2. Four pre-existing inline labels in `ExerciseDetailView.tsx` & 4-line routine-editor slot name at 390 px (nit)
- **Location:** `apps/web/src/features/training/exercises/ExerciseDetailView.tsx:139-142`,
  `apps/web/src/features/training/routines/RoutineEditorView.tsx:779`
- **Evidence:** `'Equipment'`, `'Load type'`, `'Tracking'`, `'Rest class'` remain inline; in
  `after/routine-editor-390x844-light.png` the `32 px` disc plus 4 action buttons wraps `"1. Barbell Bench Press"` to 4
  narrow lines (whole words, `0 px` overflow).

## Break-and-revert check (on detached `92d554d`)

Replaced `<ExerciseGlyphBadge exercise={exercise} size={40} className="-my-[3px]" />` in
`apps/web/src/features/training/logger/ExerciseSlotCard.tsx` with `null`, ran `npm run build`, and ran
`e2e/ui-refresh-training.spec.ts -g "40 px disc"` on `desktop-chromium`:

- **Failed as expected (`BREAK_EXIT=1`):** `e2e/ui-refresh-training.spec.ts:985` — `expect(locator).toBeVisible()
  failed` on `locator('main section').filter({ has: locator('h2') }).first().getByTestId('exercise-glyph-badge')`
  (`element(s) not found`).
- Restored via `git checkout -- apps/web/src/features/training/logger/ExerciseSlotCard.tsx` and verified `git status
  --short` empty.

## Checks run (on `92d554d`, `E2E_PORT=4964`)

| Check | Result |
|---|---|
| `npx prettier --check` (B11 changed files) | `All matched files use Prettier code style!` |
| `npm run typecheck` | PASS |
| `LINT_BASE=9f73821 npm run lint:changed` | `lint:changed: linting 9 changed file(s) (since 9f73821).` PASS |
| Vitest (9 suites, `--maxWorkers=2`) | `Test Files 9 passed (9)`, `Tests 99 passed (99)` |
| `npm run build` then `npm run check:bundle` | `TOTAL raw 550.28 KB \| gzip 185.38 KB` (`+0.00 KB` vs `9f73821`) |
| `e2e/ui-refresh-training.spec.ts` (`desktop-chromium`) | `25 passed (2.9m)` (`rows-above-fold: 7`) |
| `e2e/training-glyphs.spec.ts` (`desktop-chromium`) | `4 passed (21.4s)` |
| `e2e/training-logger.spec.ts` (`desktop-chromium`) | `5 passed (25.5s)` (`30.5 ms` 1-tap persistence) |
| `e2e/training-library-gyms.spec.ts` (`desktop-chromium`) | `5 passed (34.8s)` (`28.4 ms` search p95) |
| `e2e/training-routines.spec.ts` (`desktop-chromium`) | `2 passed (22.5s)` |
| `e2e/training-programs.spec.ts` (`desktop-chromium`) | `6 passed (36.2s)` |
| `e2e/progress-exercise.spec.ts` (`desktop-chromium`) | `5 passed (24.8s)` |
| `e2e/muscle-map.spec.ts` (`desktop-chromium`) | `3 passed (11.2s)` |
| `e2e/page-header.spec.ts` (`desktop-chromium`) | `1 passed (5.8s)` |
| `ui-refresh-training.spec.ts` (`iphone-webkit`, `nice -n 10`, TR-3/B11) | `5 passed (42.4s)` (`rows: 7`) |
| `b11-probes.spec.ts` (Chromium & WebKit) | PASS (band `56 px`, `7` rows, discs, `0799dfe` diff) |


## Re-check: B11 polish (`12685fa`)

VERDICT: PASS

Re-check of B11 polish (`origin/Kav1n/ui-refresh-b11` at `12685fa90d1011aa8625f69446cb153571027be1`: `79f8cf4` fix,
`c15b5ed` test, `12685fa` note), merged cleanly into `Kav1n/ui-refresh-b-review` (`package-lock.json` unchanged,
`data:ensure` clean). Both B11 review minors (**M1** and **M2**) are **fixed** with zero regressions.

### Issue counts (Re-check)

- **Blocking:** 0
- **Major:** 0
- **Minor:** 0 (M1 and M2 resolved)
- **Nit:** 0 new (N1 and N2 left as-is per coordinator instructions)

### Answers to checks (1–7)

1. **Smallest fix & `8rem` threshold soundness (`e5b8e42..12685fa`):** Yes — `79f8cf4` adds only `@container` on the
   band (`ExerciseSlotCard.tsx:932`) and `@max-[8rem]:hidden` on `<ExerciseGlyphBadge>` (`:950`) and its loading
   placeholder (`:955`), with zero changes to `MovementGlyph.tsx` or any other component. Probed `320×700` across
   `100%`, `150%`, and `200%` text on both active and completed (History) cards:
   - `320 / 100%`: band content `270 px` (`16.88rem > 8rem`), disc `40 px`, `h2W = 139 px`, `broken: []`, `overflow: 0`.
   - `320 / 150%`: band content `246 px` (`10.25rem > 8rem`), disc `40 px`, `h2W = 114 px`, `broken: []`, `overflow: 0`
     (verified visually in `.shots/UI-refresh/B11-recheck/logger-320-150-light.png`).
   - `320 / 200%`: band content `222 px` (`6.94rem < 8rem`), disc `0 px` (hidden), `h2W = 130 px`, `broken: []`,
     `overflow: 0`.
   The `8rem` threshold is sound at `100%`, `150%`, and `200%` text, keeping the disc at `390/200%` (`9.13rem`) and
   hiding it only below `8rem` where words would otherwise split.
2. **Break-and-revert (`79f8cf4` undone) & TR-6 on Chromium and WebKit:**
   - Undoing `79f8cf4` (`git checkout e5b8e42 -- apps/web/src/features/training/logger/ExerciseSlotCard.tsx`) and
     rebuilding failed BOTH TR-6 cases (`e2e/ui-refresh-training.spec.ts:1014`, `2 failed`): active logger and
     completed History cards both reported `broken: ["Barbell", "Bench", "Press"], disc: 40` and
     `broken: ["Barbell", "Squat"], disc: 40`.
   - Restoring `ExerciseSlotCard.tsx` and rebuilding passed both (`2 passed (8.1s)` on `desktop-chromium`), and the
     full TR-3 / 40 px disc / TR-6 subset passed on `iphone-webkit` (`4 passed (24.6s)` under `nice -n 10`).
3. **`390×844` at `100%` text fold & margins:** Unchanged on both `desktop-chromium` and `iphone-webkit` (`foldY =
   787.0 px`, `bandHeight = 56 px`, `discSize = 40 px`):
   - Short `"Upper A"`: `row7Bottom = 763.6 px`, **`7` rows**, **`23.4 px` margin** (Chromium and WebKit).
   - 62-character name: `row7Bottom = 786.6 px`, **`7` rows**, **`0.4 px` margin** (Chromium and WebKit).
4. **`320 px` with `200%` text (logger & History cards):** `0 px` horizontal overflow and `broken: []` on both active
   logger and completed (History) cards; verified in TR-6 on Chromium and WebKit and in `recheck-probes.spec.ts`.
5. **`container-type: inline-size` (`@container`) side effects:** Probed `ExerciseSlotCard` at `390×844` and
   `1440×900` in light and dark (`active` and `completed`): `containerType: "inline-size"`, `bandH: 56 px`,
   `discW: 40 px`, `overflow: 0 px` across every combination. `ActionMenu` inside the band renders its React Aria
   `Popover` via portal outside the band, so layout/stacking containment introduces no clipping or overlap; layout
   matches `e5b8e42` everywhere except the intended `< 8rem` disc step-aside.
6. **Retaken screenshots (`.shots/UI-refresh/B11/`):** Inspected `after/routine-detail-390x844-light.png`,
   `after/routine-detail-390x844-dark.png`, `after/logger-320x700-text200-light.png`,
   `after/logger-320x700-text200-dark.png`, `after/history-detail-320x700-text200-light.png`, and `contact-sheet.png`.
   Both `routine-detail-390x844-*` shots now render the drawn Front/Back `MuscleMap` cleanly (zero loading skeletons),
   `logger-320x700-text200-*` shows whole-word `"Barbell / Bench / Press"` with the disc stepped aside, and no other
   shot on the contact sheet regressed. Ready for Kavin.
7. **KPI duration break at `320 px / 200%` text (Q3 tracking):** Confirmed **pre-existing** on `0799dfe` (already
   visible as `"25:0 / 2"` in `.shots/UI-refresh/B11-review/logger-320x700-text200-before-0799dfe.png`) and identical on
   `9f73821` (`git diff 0799dfe 9f73821 -- apps/web/src/features/training/logger/WorkoutKpiStrip.tsx` is empty).
   - **Location for Q3 list:** `apps/web/src/features/training/logger/WorkoutKpiStrip.tsx:31,35,68-70` — below `18rem`,
     `ITEM` (`:31`) places `<dt>DURATION</dt>` and `<dd>` in a non-wrapping `flex-row justify-between gap-3`, while
     `VALUE` (`:35`) has `[overflow-wrap:anywhere]`, splitting `"27:06"` into `"27:0 / 6"` at `320/200%`.

### Commands and results (Re-check)

| Command | Result |
|---|---|
| `npx prettier --check` (both touched files) | `All matched files use Prettier code style!` |
| `npm run typecheck` | PASS |
| `LINT_BASE=9f738211d6fe05464ac970d562204597f1ba1ea7 npm run lint:changed` | `linting 16 changed file(s)` PASS |
| `npm run build` then `npm run check:bundle` | `TOTAL raw 549.21 KB \| gzip 184.81 KB` (`<= 184.82 KB` B11) |
| `ui-refresh-training.spec.ts` (`desktop-chromium`, 5 specs) | `5 passed (20.4s)` (`rows-above-fold: 7`) |
| `ui-refresh-training.spec.ts` (`iphone-webkit`, `nice -n 10`, 4 specs) | `4 passed (24.6s)` (`rows-above-fold: 7`) |
| `recheck-probes.spec.ts` (Chromium & WebKit) | Fold `7` (`23.4`/`0.4 px`), `320` 100/150/200%, `@container` ok |
| Break-and-revert (`79f8cf4` undone -> TR-6 Chromium) | FAIL (`2 failed`, `disc: 40`); restored -> `2 passed (8.1s)` |
