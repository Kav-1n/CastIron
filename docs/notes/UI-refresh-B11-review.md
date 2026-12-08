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
