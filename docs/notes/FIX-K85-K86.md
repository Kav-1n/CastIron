# FIX-K85-K86 — Split-pane exercise title (K85) & muscle map failure reserved height (K86)

## Outcome

Fixed both batch-15 CI regressions on branch `Kav1n/fix-k85-k86` (branched from
`refs/coord/batch15b-wip`, `b12cf60`):

1. **K85 (split-pane exercise name):** Restored the `h2` exercise name in the `>= 1024 px`
   exercise-library split pane via an optional `showTitle?: boolean` prop (default `false`) on
   `ExerciseDetailView`, passed only from `ExercisesPage.tsx:300`. Standalone `/train/exercises/$id`
   remains title-free in its hero (`h1` only in the page header, preserving Q3-3-18).
2. **K86 (muscle map failure card height):** Replaced the static `MUSCLE_MAP_FAILED_MIN_HEIGHT`
   constant in `MuscleMap.tsx` with `muscleMapReservedMinHeight(props)` wrapped in a
   `container-type: inline-size` stage (`MUSCLE_MAP_STAGE_STYLE`), matching the figure SVG +
   caption + optional legend height in both `heat` and `roles` modes (`0.00 px` shift at both
   `390×844` and `1440×900`).

Both E2E assertions were restored in `e2e/training-glyphs.spec.ts` and `e2e/chunk-unload.spec.ts`,
proved failing on `b12cf60`, and verified passing on tip across all required Chromium and WebKit
checks.

## Files changed

- `apps/web/src/features/training/exercises/ExercisesPage.tsx` — line 300 only (`showTitle` prop on
  `<ExerciseDetailView>`). Header untouched (NAV-C boundary).
- `apps/web/src/features/training/exercises/ExerciseDetailView.tsx` — props and hero only
  (`showTitle?: boolean`, `HERO_TITLE_CLASS`, conditional `<h2>`). Sections below untouched (NAV-D
  boundary). `ExerciseDetailPage.tsx` untouched (NAV-B boundary).
- `apps/web/src/features/training/components/MuscleMap.tsx` — exported
  `muscleMapReservedMinHeight(props)` and wrapped `<ChunkCardBoundary>` in
  `<div style={MUSCLE_MAP_STAGE_STYLE}>`.
- `apps/web/src/features/training/components/MovementGlyph.integration.test.tsx` — kept the
  title-free detail hero test and added a `[TR-1][K85]` split-pane `showTitle` `h2` test.
- `apps/web/src/features/training/components/MuscleMap.test.tsx` — added `[K86]` unit coverage for
  `muscleMapReservedMinHeight` across `heat`, `roles` (0/1/2 rows), and `showLegend={false}`.
- `e2e/training-glyphs.spec.ts` — replaced the K85 annotation with `expect(page.getByRole('heading',
  { level: 2, name, exact: true })).toBeVisible()` at `>= 1024 px`.
- `e2e/chunk-unload.spec.ts` — replaced the K86 annotation with same-viewport `<= 8 px` assertions
  at both `1440×900` and `390×844` plus a 2-rAF `waitForLayout` helper for WebKit container-query
  settling after viewport/media changes.
- `docs/notes/FIX-K85-K86.md` — this hand-off note.

`playwright.config.ts`, `e2e/support/**`, and coordinator-owned docs were not touched.

## Measured heights (K86)

Measured on `desktop-chromium` against the production build (`b12cf60` before vs tip after):

| Mode & surface | Viewport | Before fail (px) | Before fig (px) | Before delta | After fail (px) | After fig (px) | After delta |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `heat` (`VolumePreviewPanel`) | `390×844` | `358.00` | `361.89` | `+3.89` | `361.89` | `361.89` | `0.00` |
| `heat` (`VolumePreviewPanel`) | `1440×900` | `358.00` | `373.81` | `+15.81` | `373.81` | `373.81` | `0.00` |
| `roles` (`ExerciseDetailView`, 2 rows) | `390×844` | `358.00` | `384.56` | `+26.56` | `384.56` | `384.56` | `0.00` |
| `roles` (`ExerciseDetailView`, 2 rows) | `1440×900` | `358.00` | `420.00` | `+62.00` | `420.00` | `420.00` | `0.00` |

`iphone-webkit` verified on `/train/routines/:id` (`heat`) and `/train/exercises/:id` (`roles`):
`361.890625 px` vs `361.890625 px` at `390×844` (`0.00 px`), `373.8125 px` vs `373.8125 px` at
`1440×900` (`0.00 px`), and `384.5625 px` / `420.00 px` in `roles` (`0.00 px`).

**200% text scaling:** Because `extraRem` (`1.5rem` figure caption + `1.875rem` heat key or
`0.75 + rows * 1.3125 + (rows - 1) * 0.375 rem` roles rows) and the `21rem` SVG cap are expressed
in `rem`, the reserved `minHeight` scales proportionally with root font size; `e2e/muscle-colours.spec.ts`
confirms zero horizontal scroll and zero overlap at `320 px` with 200% text.

## Fail-before proofs on `b12cf60`

Running the restored checks against the `b12cf60` production build (before the app fixes):

- **K85:** `npx playwright test e2e/training-glyphs.spec.ts -g "project's own size" --project=desktop-chromium --workers=1 --retries=0 --trace=off`
  (load `74.96 → 73.68`) — **FAIL**: `getByRole('heading', { name: '90/90 Hamstring', exact: true, level: 2 })` not found.
- **K86 (Chromium):** `npx playwright test e2e/chunk-unload.spec.ts -g "K57-M1" --project=desktop-chromium --workers=1 --retries=0 --trace=off`
  (load `73.58 → 78.30`) — **FAIL**: `Expected: <= 8, Received: 15.8125`.
- **K86 (WebKit):** `npx playwright test e2e/chunk-unload.spec.ts -g "K57-M1" --project=iphone-webkit --workers=1 --retries=0 --trace=off`
  (load `80.15 → 78.18`) — **FAIL**: `Expected: <= 8, Received: 15.8125`.

## Visual evidence

Index: `.shots/FIX-K85-K86/index.html` (gitignored, preserved in worktree).

- Side-by-side composites: `.shots/FIX-K85-K86/compare/exercise-library-1440.png`,
  `.shots/FIX-K85-K86/compare/routine-recovery-390.png`
- Before (`b12cf60`) & after (tip): `exercise-library-1440-light.png`,
  `exercise-library-1440-dark.png`, `routine-failure-390-light.png`,
  `routine-restored-390-light.png`

## Commands & results (on tip)

| Command | Load avg (1m) | Result |
| --- | --- | --- |
| `npx prettier --check` (7 changed files) | `35.54` | PASS |
| Added lines `> 120` chars (`git diff b12cf60`) | `35.54` | PASS (`0` lines) |
| `npm run typecheck` | `35.54` | PASS |
| `LINT_BASE=b12cf60 npm run lint:changed` | `35.54` | PASS (7 files, 0 errors/warnings) |
| `npx vitest run --maxWorkers=2` (4 touched test files) | `35.54` | PASS (`4 passed (4)`, `13 passed (13)`) |
| `npm run build` | `70.09 → 68.26` | PASS |
| `npm run check:bundle` | `35.54 → 32.96` | PASS (`187.76 KB` / `200 KB` gzip, `12.24 KB` headroom) |
| `e2e/training-glyphs.spec.ts` (`desktop-chromium`) | `64.33 → 60.16` | PASS (`4 passed, 0 failed, 0 skipped`, `30.3s`) |
| `e2e/training-glyphs.spec.ts` (`iphone-webkit`) | `58.79 → 57.92` | PASS (`3 passed, 0 failed, 1 skipped`, `25.4s`) |
| `e2e/chunk-unload.spec.ts` (`iphone-webkit`) | `45.38 → 47.65` | PASS (`4 passed, 0 failed, 0 skipped`, `53.9s`) |
| `e2e/chunk-unload.spec.ts` (`desktop-chromium`) | `45.02 → 37.25` | PASS (`3 passed, 0 failed, 1 skipped`, `30.3s`) |
| `e2e/muscle-colours.spec.ts` (`desktop-chromium`) | `33.75` | PASS (`3 passed, 0 failed, 0 skipped`, `25.6s`) |
| `e2e/training-library-gyms.spec.ts` (`desktop-chromium`) | `34.22 → 29.57` | PASS (`6 passed, 0 failed, 0 skipped`, `30.7s`) |
| `e2e/training-routines.spec.ts` (`desktop-chromium`) | `27.49` | PASS (`6 passed, 0 failed, 0 skipped`, `40.9s`) |
| `e2e/muscle-map.spec.ts` (`desktop-chromium`) | `32.33 → 36.22` | PASS (`3 passed, 0 failed, 0 skipped`, `12.8s`) |

(The 1 skip in `training-glyphs` on `iphone-webkit` is the desktop-only split-pane check; the 1
skip in `chunk-unload` on `desktop-chromium` is `[K57]`, which explicitly skips Chromium for a
WebKit-only unload race.)

## Decisions & rationale

- **Why `MUSCLE_MAP_STAGE_STYLE` wraps `ChunkCardBoundary`:** Previously `ChunkCardBoundary` had no
  `container-type: inline-size` ancestor, so `100cqi` inside `minHeight` resolved to the viewport
  width (`390` or `1440`) and always clamped at `21rem = 336 px` (`358 px` total). Inside
  `VolumePreviewPanel`, the real figure stage is `340 px` wide at `390×844` (`svgH = 307.89 px`)
  and `353 px` wide inside the `420 px` inspector pane at `1440×900` (`svgH = 319.81 px`), plus the
  MM-1 heat colour key (`+1.875rem`). Adding the outer container-query wrapper makes the failure
  card resolve `100cqi` identically to the rendered stage.
- **Why `e2e/chunk-unload.spec.ts` checks same-viewport heights with `waitForLayout`:** The prior
  test compared `cardHeight` at `390×844` against `figureHeight` at `1440×900`, where the real
  figure legitimately grows by `11.92 px` (`361.89 → 373.81 px`). Comparing `cardHeight1440` vs
  `figureHeight` at `1440×900` and `cardHeight` vs `figureHeight390` at `390×844` enforces
  `<= 8 px` at both viewports. Waiting two animation frames after `setViewportSize` +
  `emulateMedia(forcedColors)` prevents WebKit (where `shot()` is a no-op) from reading a transient
  pre-relayout `390 px` box before container-query units settle on the next frame.

## Open issues / follow-ups

None. `test-results/` and `playwright-report/` were removed after verification.
