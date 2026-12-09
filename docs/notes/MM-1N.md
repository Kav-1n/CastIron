# MM-1N — Muscle-map follow-ups (F1, F2, N1, N2, comment) & batch-15b axe check

## Outcome

All five MM-1N follow-ups are complete on branch `Kav1n/mm-1n` (branched from `refs/coord/batch15b`,
`8a02a8b`), and the batch-15b `axe.spec.ts:286` regression was diagnosed and fixed on separate branch
`Kav1n/b15b-axe286` (`85114dd`):

- **F1 (minor — wrapping legend jump on Try again):** Moved `<ChunkCardBoundary>` inside
  `[data-muscle-map-stage]` (`container-type: inline-size`) in `MuscleMap.tsx`, wrapping only the
  `role="img"` / `role="group"` figure stage (`MUSCLE_MAP_STAGE_MIN_HEIGHT = calc(SVG + 1.5rem)`).
  The legend now stays mounted outside the swapped boundary in both failed and loaded states, while
  `"Try again"` remains outside `role="img"` as a real 44 px button. Every measured shift drops to
  `0.00 px` at 100% and 200% text on Chromium and WebKit. The legend stayed in the same eager
  `MuscleMap` module (`MuscleMapLegend.css` already eager); initial-route bundle stayed `187.76 KB`
  gzip (`12.24 KB` headroom).
- **F2 (nit — lines over 120 chars):** Wrapped/shortened all 7 lines over 120 characters in
  `docs/notes/FIX-K85-K86.md` (`0` lines over 120 remain).
- **N1 (nit — per-theme ramp minimums in table):** Updated `docs/design/tools/contrast.mjs` to print
  per-theme minimums when they differ (`1.5:1 (D 1.38, DHC 1.43)`) and regenerated lines 111–114 of
  `docs/design/tokens.md` from script output. No token values changed; `tokens.contrast.test.ts`
  passed unchanged (`8/8`).
- **N2 (nit — calendar SVG selector):** Scoped `e2e/muscle-colours.spec.ts:303` to the calendar SVG
  sibling of `[data-testid="calendar-summary"]` without editing `CalendarCard.tsx` or depending on PR
  rows.
- **VolumePreviewPanel comment:** Reworded `VolumePreviewPanel.tsx:6` per `MM-1.md:149` (comment
  only).

## Batch-15b step 1b check (`Kav1n/b15b-axe286`, `85114dd`)

- **Reproduced on `8a02a8b`:** `e2e/a11y/axe.spec.ts -g "not-found routes"` on `desktop-chromium`
  failed on run 1 in `21.4s` (load `37.77`) with `page-has-heading-one`, while the post-failure
  snapshot showed `<h1>Exercise</h1>` on `/train/exercises/fx:unknown_q4_exercise`.
- **Root cause (unrelated to K85 `showTitle`):** `SettingsSectionRouteComponent` in
  `apps/web/src/app/router.tsx` read `useLocation().pathname` instead of the matched route's
  `$section` param. While leaving `/settings/unknown-section` (`<NotFound />`, `<h1>Page not found</h1>`)
  for `/train/exercises/fx:unknown_q4_exercise`, `location.pathname` updated before the lazy route
  committed, dropping `sectionSlug` and briefly flashing the `/settings` index (`<h1>Settings</h1>`).
  `navigateSpaAndWaitForHeading` exited on that bogus `h1` change after `38 ms`, so axe ran right as
  TanStack Router swapped to `RoutePending` (which has no `<h1>`).
- **Fix & verification (`Kav1n/b15b-axe286` at `85114dd`, pushed):** Switched
  `SettingsSectionRouteComponent` to `useParams({ strict: false })`. Verified with Prettier,
  `typecheck`, `LINT_BASE=8a02a8b npm run lint:changed`, `Shell.test.tsx` (`16/16`), `npm run build`,
  `check:bundle` (`187.75 KB` gzip), and `axe.spec.ts -g "not-found routes"` passing `2/2` on
  `desktop-chromium` (`37.7s` at load `29.03`, `40.3s` at load `28.71`).

## Files changed (on `Kav1n/mm-1n`)

- `apps/web/src/features/training/components/MuscleMap.tsx` — stage-only `ChunkCardBoundary` with
  `MUSCLE_MAP_STAGE_MIN_HEIGHT`; legend stays mounted outside boundary; `role="img"` / `role="group"`
  kept on the loaded figure stage.
- `apps/web/src/features/training/components/MuscleMap.test.tsx` — updated `[MM-1N F1]` unit test to
  pin `MUSCLE_MAP_STAGE_MIN_HEIGHT` and assert legend sits outside stage & `role="img"`.
- `apps/web/src/features/training/components/MuscleMap.retry.test.tsx` — asserted legend stays
  mounted during failure and `"Try again"` is outside `role="img"`.
- `apps/web/src/features/training/routines/VolumePreviewPanel.tsx` — line 6 comment only.
- `docs/design/tools/contrast.mjs` — print per-theme minimums (`D`, `DHC`) when different from `min`.
- `docs/design/tokens.md` — regenerated rows 111–114 from `contrast.mjs` output.
- `docs/notes/FIX-K85-K86.md` — wrapped the 7 lines over 120 chars (wrapping only).
- `e2e/chunk-unload.spec.ts` — tightened `[K57-M1]` to `<= 0.5 px` on stage height + sibling offset;
  added `[MM-1N F1]` Deadlift (100% & 200% text) and routine heat (200% text) `<= 0.5 px` checks.
- `e2e/muscle-colours.spec.ts` — scoped `/progress` calendar SVG lookup to `[data-testid="calendar-summary"]`'s
  card container.
- `docs/notes/MM-1N.md` — this hand-off note.

## Measured shifts (F1 — sibling below map on Try again)

Measured on `desktop-chromium` (and verified `0.00 px` on `iphone-webkit` for Deadlift 390 100%/200%
and routine 390 100%/200%):

| Surface | 390, 100% | 1440, 100% | 390, 200% | 1440, 200% |
| --- | ---: | ---: | ---: | ---: |
| Routine editor, heat (before `8a02a8b`) | `0.00` | `0.00` | `+44.00` | `+44.00` |
| Routine editor, heat (after `MM-1N`) | `0.00` | `0.00` | `0.00` | `0.00` |
| Exercise detail, Bench Press (before `8a02a8b`) | `0.00` | `0.00` | `+54.00` | `0.00` |
| Exercise detail, Bench Press (after `MM-1N`) | `0.00` | `0.00` | `0.00` | `0.00` |
| Exercise detail, Deadlift 8 sec. (before `8a02a8b`) | `+48.00` | `0.00` | `+234.00` | `+96.00` |
| Exercise detail, Deadlift 8 sec. (after `MM-1N`) | `0.00` | `0.00` | `0.00` | `0.00` |

## Fail-before proofs (on `8a02a8b` production build)

- `playwright test e2e/chunk-unload.spec.ts -g "MM-1N F1"` (`desktop-chromium`, load `45.10 → 48.30`)
  — **2 failed**:
  - Barbell Deadlift (100% text): `Expected: <= 0.5, Received: 48`
  - Routine editor heat (200% text): `Expected: <= 0.5, Received: 44`
- `playwright test e2e/a11y/axe.spec.ts -g "not-found routes"` (`desktop-chromium`, load `37.77`) —
  **1 failed** (`page-has-heading-one` at `21.4s`, fixed on `Kav1n/b15b-axe286` `85114dd`).

## Visual evidence

Index: `.shots/MM-1N/index.html` (gitignored, preserved in worktree).

- Side-by-side composites in `.shots/MM-1N/compare/`: `deadlift-390-100.png` (light & dark),
  `deadlift-390-200.png` (light & dark), `routine-390-200.png` (light), `loaded-1440.png` (Deadlift &
  routine loaded figures at 1440×900, visually identical before and after).

## Commands & results (on tip)

| Command | Load (1m) | Result |
| --- | --- | --- |
| `npx prettier --check` (9 changed files) | `81.66` | PASS |
| Added lines `> 120` chars (`git diff 8a02a8b`) | `81.66` | PASS (`0` lines) |
| `npm run typecheck` | `81.66` | PASS |
| `LINT_BASE=8a02a8b npm run lint:changed` | `81.66` | PASS (7 files, 0 errors) |
| Vitest (`MuscleMap*.test.tsx`, `tokens.contrast.test.ts`) | `81.66` | PASS (`4/4` files, `17/17` tests) |
| `node docs/design/tools/contrast.mjs` | `81.66` | PASS (`532/532` checks) |
| `npm run build` + `npm run check:bundle` | `81.66` | PASS (`187.76 KB` / `200 KB` gzip) |
| `chunk-unload.spec.ts` (desktop-chromium) | `62.58` | PASS (`5 passed, 0 failed, 1 skipped`, `1.0m`) |
| `chunk-unload.spec.ts` (iphone-webkit) | `68.24` | PASS (`6 passed, 0 failed, 0 skipped`, `1.6m`) |
| `chunk-unload.spec.ts -g "MM-1N F1"` (chromium) | `78.09` | PASS (`2 passed, 0 failed, 0 skipped`, `25.0s`) |
| `chunk-unload.spec.ts -g "MM-1N F1"` (webkit) | `78.47` | PASS (`2 passed, 0 failed, 0 skipped`, `36.6s`) |
| `muscle-colours.spec.ts` (desktop-chromium) | `80.29` | PASS (`3 passed, 0 failed, 0 skipped`, `56.9s`) |
| `muscle-map.spec.ts` (desktop-chromium) | `80.41` | PASS (`3 passed, 0 failed, 0 skipped`, `21.8s`) |
| `training-glyphs.spec.ts` (desktop-chromium) | `74.05` | PASS (`4 passed, 0 failed, 0 skipped`, `36.3s`) |
| `training-routines.spec.ts` (desktop-chromium) | `69.43` | PASS (`6 passed, 0 failed, 0 skipped`, `1.2m`) |
| `a11y/axe.spec.ts` (#1–#17, desktop-chromium) | `75.83` | `15 passed, 2 failed` (known `:71`, `:210` timeouts) |
| `a11y/axe.spec.ts` (#18–#24, desktop-chromium) | `71.13` | `6 passed, 0 failed, 1 skipped` (`Q4-BUG-1` fixme) |

(`a11y/axe.spec.ts` hit the 900 s shell timeout on `#18` during the first pass under load `75.83`;
the remaining 7 tests `#18–#24` were run separately and all 6 active tests passed. The only 2 failures
in `axe.spec.ts` are the known `8a02a8b` Food library timeouts at `:71` and `:210`, fixed on
`Kav1n/q4-fix2`.)

## Decisions & rationale

- **Keeping `<figcaption>` inside `<figure>` with `MUSCLE_MAP_STAGE_MIN_HEIGHT`:** Moving the legend
  outside `ChunkCardBoundary` removes all wrapping/multi-row drift while keeping `<figure><svg />
  <figcaption>Front</figcaption></figure>` semantics intact and avoiding orphan "Front"/"Back" labels
  under the failure card. `"Front"`/`"Back"` never wrap even at 320 px / 200% text, so
  `calc(SVG + 1.5rem)` (`0.375rem` gap + `1.125rem` caption) matches the loaded stage to `0.00 px` at
  100% and 200% text and leaves ample room for the 200% failure message + 44 px button.
- **Applying 200% text on load in `chunk-unload.spec.ts`:** Mutating `html.style.fontSize = '200%'`
  after mount leaves WebKit's `--text-sm` (`0.875rem`) `:root` custom property stale on
  `[data-muscle-legend]` until `Try again` forces a subtree relayout. Setting `200%` in
  `DOMContentLoaded` via `addInitScript` matches real browser 200% zoom cleanly in both engines.

## Open issues / cleanup

None. `test-results/` and `playwright-report/` were removed; `.shots/` folders and branches were
preserved.
