# SEGCTRL-RO — Stop ResizeObserver Loops at the 7 Risky `SegmentedControl` Sites

## Outcome

- Branch `Kav1n/segctrl-ro`, based on `refs/coord/batch18` (`587fd104`).
- Code commit `699bf396` (`fix(ui)`), test commit `7932b766` (`test(e2e)`), plus this note commit.
- Wrapped all 7 risky `SegmentedControl` call sites from `docs/notes/FIX-RO-LOOP-review.md` Item 5 in a one-row
  `<div className="flex flex-col">`, matching FIX-RO-LOOP (`4695222b`). Every control now observes a dedicated
  54 px wrapper (`children.length === 1`) instead of a multi-child page, section, or card column.
- Fixed both review nits from `FIX-RO-LOOP-review.md`: wrapped the 122-char JSX comment at `NutritionDetail.tsx:69`
  to under 120 chars, and replaced `.closest('.flex.flex-col.gap-5')` in `e2e/progress-nutrition.spec.ts` with the
  shared `expectSegmentedControlIsolatedFromColumn` helper in `e2e/support/segmentedRo.ts`.
- Added deterministic E2E regression tests (`e2e/segmented-ro.spec.ts`) covering all 7 sites. All 7 failed
  (`21 / 21`) on `587fd104` across `desktop-chromium`, `iphone-webkit`, and `desktop-webkit` with
  `ResizeObserver loop completed with undelivered notifications.`, and all 7 passed (`21 / 21`) after the fix.
- Full-page before/after pixel comparison via `sharp` across all 8 routes and 3 viewport/theme matrix entries
  (24 pairs) showed zero layout or visual change (`20 / 24` exact `0` differing pixels; 2 single-bit `maxCh=1`
  antialiasing pairs; 2 `Compare` button disabled-to-enabled icon color transition pairs; `0` diffs in any
  `SegmentedControl` or page layout).
- All static checks, Vitest (`19` files, `229` tests), bundle check (`15.78 KB` headroom), E2E suites, and
  `git merge-tree --write-tree` checks against `origin/Kav1n/fix-onboarding-footer` and `origin/Kav1n/test-as177`
  passed cleanly.

## Files Changed

- `apps/web/src/features/progress/exercise/ExerciseDetail.tsx`: wrap `Chart metric` `SegmentedControl` in
  `<div className="flex flex-col">`.
- `apps/web/src/features/body/photos/PhotosPage.tsx`: wrap `Pose` `SegmentedControl` in
  `<div className="flex flex-col">`.
- `apps/web/src/features/body/photos/ComparePanel.tsx`: wrap `Compare layout` `SegmentedControl` in
  `<div className="flex flex-col">`.
- `apps/web/src/features/nutrition/library/foods/FoodFields.tsx`: wrap `Entry mode` `SegmentedControl` in
  `<div className="flex flex-col">`.
- `apps/web/src/features/nutrition/settings/DiarySettingsSection.tsx`: wrap `Diary view` `SegmentedControl` in
  `<div className="flex flex-col">`.
- `apps/web/src/features/training/settings/TrainingSettingsSection.tsx`: wrap `Effort tracking mode`
  `SegmentedControl` in `<div className="flex flex-col">`.
- `apps/web/src/features/nutrition/add/AddFoodPage.tsx`: wrap `MineTab` `Show` `SegmentedControl` in
  `<div className="flex flex-col">`.
- `apps/web/src/features/progress/nutrition/NutritionDetail.tsx`: wrap the 122-char FIX-RO-LOOP JSX comment to
  <= 120 chars (Nit 1).
- `e2e/support/segmentedRo.ts`: new shared helper (`probeSegmentedControlParent` and
  `expectSegmentedControlIsolatedFromColumn`) resolving the layout parent past `display: contents`.
- `e2e/segmented-ro.spec.ts`: new regression spec with one test per route covering all 7 sites.
- `e2e/progress-nutrition.spec.ts`: switch the FIX-RO-LOOP test to `expectSegmentedControlIsolatedFromColumn`
  (Nit 2).
- `docs/notes/SEGCTRL-RO.md`: this note.

## Item 1 — Probe Results per Site (`587fd104` vs Fix, Desktop `1440 x 900`)

| Site (`apps/web/src/...`)                           | Control label          | Observed parent before (`587fd104`)  | Children / Height before | Observed parent after (`699bf396`) | Children / Height after | Loop error on `587fd104`? |
| --------------------------------------------------- | ---------------------- | ------------------------------------ | ------------------------ | ---------------------------------- | ----------------------- | ------------------------- |
| `progress/exercise/ExerciseDetail.tsx:352`          | `Chart metric`         | `div.flex.flex-col.gap-3`            | `2` / `507.09 px`        | `div.flex.flex-col`                | `1` / `54 px`           | **Yes** (`3/3` browsers)  |
| `body/photos/PhotosPage.tsx:181`                    | `Pose`                 | `div.flex.flex-col.gap-4.p-4.lg:p-6` | `3` / `511.73 px`        | `div.flex.flex-col`                | `1` / `54 px`           | **Yes** (`3/3` browsers)  |
| `body/photos/ComparePanel.tsx:95`                   | `Compare layout`       | `section.flex.flex-col.gap-4`        | `4` / `983.66 px`        | `div.flex.flex-col`                | `1` / `54 px`           | **Yes** (`3/3` browsers)  |
| `nutrition/library/foods/FoodFields.tsx:159`        | `Entry mode`           | `div.flex.flex-col.gap-3`            | `2` / `247 px`           | `div.flex.flex-col`                | `1` / `54 px`           | **Yes** (`3/3` browsers)  |
| `nutrition/settings/DiarySettingsSection.tsx:253`   | `Diary view`           | `section.flex.flex-col.gap-3`        | `3` / `147 px`           | `div.flex.flex-col`                | `1` / `54 px`           | **Yes** (`3/3` browsers)  |
| `training/settings/TrainingSettingsSection.tsx:103` | `Effort tracking mode` | `div.flex.flex-col.gap-2`            | `2` / `83 px`            | `div.flex.flex-col`                | `1` / `54 px`           | **Yes** (`3/3` browsers)  |
| `nutrition/add/AddFoodPage.tsx:513`                 | `Show`                 | `div.flex.flex-col.gap-3`            | `3` / `241.19 px`        | `div.flex.flex-col`                | `1` / `54 px`           | **Yes** (`3/3` browsers)  |
| `progress/nutrition/NutritionDetail.tsx:71` (ref)   | `Days shown`           | `div.flex.flex-col` (FIX-RO-LOOP)    | `1` / `54 px`            | `div.flex.flex-col`                | `1` / `54 px`           | No (already fixed)        |

## Item 4 — Fail-Before vs Pass-After Regression Table

- **Determinism:** Every test is 100% deterministic, not timing-dependent. `probeSegmentedControlParent` resolves
  the control's layout parent using the exact `display: contents` skip from `RadioGroup.tsx:248-254`, walks up from
  that parent to the first ancestor with `children.length > 1`, appends `watched` (`10 px`, depth `d+1`) and
  `grower` (`0 px`), and grows `grower` to `2 px` synchronously inside `watched`'s `ResizeObserver` callback.
  Whenever the control observes a multi-child parent (before the fix, or after any refactor that removes the
  wrapper or places siblings inside a nested wrapper), the parent's depth `d` is not strictly deeper than the
  shallowest delivered target `d`, so every spec-compliant browser fires
  `ResizeObserver loop completed with undelivered notifications.` unconditionally.

| Test (`e2e/segmented-ro.spec.ts` / `progress-nutrition.spec.ts`) | `587fd104` (Chromium / iPhone WK / Desktop WK) | Fix `7932b766` (Chromium / iPhone WK / Desktop WK) |
| ---------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| `ExerciseDetail` (`Chart metric`)                                | FAIL / FAIL / FAIL (RO loop error)             | PASS / PASS / PASS                                 |
| `PhotosPage` (`Pose`)                                            | FAIL / FAIL / FAIL (RO loop error)             | PASS / PASS / PASS                                 |
| `ComparePanel` (`Compare layout`)                                | FAIL / FAIL / FAIL (RO loop error)             | PASS / PASS / PASS                                 |
| `FoodFields` (`Entry mode`)                                      | FAIL / FAIL / FAIL (RO loop error)             | PASS / PASS / PASS                                 |
| `DiarySettingsSection` (`Diary view`)                            | FAIL / FAIL / FAIL (RO loop error)             | PASS / PASS / PASS                                 |
| `TrainingSettingsSection` (`Effort tracking mode`)               | FAIL / FAIL / FAIL (RO loop error)             | PASS / PASS / PASS                                 |
| `AddFoodPage (Mine)` (`Show`)                                    | FAIL / FAIL / FAIL (RO loop error)             | PASS / PASS / PASS                                 |
| `NutritionDetail` (`Days shown`, updated Nit 2 test)             | PASS / PASS / PASS                             | PASS / PASS / PASS                                 |

## Item 5 — Full-Page Pixel Comparison (`sharp`, `587fd104` vs `699bf396`)

| Route                       | `iphone-webkit` `390x844` light     | `iphone-webkit` `390x844` dark      | `desktop-chromium` `1440x900` light          |
| --------------------------- | ----------------------------------- | ----------------------------------- | -------------------------------------------- |
| `/progress/exercise/:id`    | `0 / 5,665,140` (`1170x4842`)       | `0 / 6,226,740` (`1170x5322`)       | `0 / 1,550,880` (`1440x1077`)                |
| `/body/photos`              | `696 / 2,962,440` (`1170x2532`) (1) | `0 / 2,962,440` (`1170x2532`)       | `30 / 1,296,000` (`1440x900`, `maxCh=1`) (2) |
| `/body/photos?compare=true` | `0 / 4,103,190` (`1170x3507`)       | `696 / 4,103,190` (`1170x3507`) (1) | `0 / 2,338,560` (`1440x1624`)                |
| `/food/library/foods/new`   | `0 / 8,090,550` (`1170x6915`)       | `0 / 8,090,550` (`1170x6915`)       | `0 / 2,439,360` (`1440x1694`)                |
| `/settings/diary`           | `0 / 8,283,600` (`1170x7080`)       | `0 / 8,283,600` (`1170x7080`)       | `4 / 2,698,560` (`1440x1874`, `maxCh=1`) (2) |
| `/settings/training`        | `0 / 4,461,210` (`1170x3813`)       | `0 / 4,461,210` (`1170x3813`)       | `0 / 1,476,000` (`1440x1025`)                |
| `/food/:day/add?tab=mine`   | `0 / 2,962,440` (`1170x2532`)       | `0 / 2,962,440` (`1170x2532`)       | `0 / 1,933,920` (`1440x1343`) (3)            |
| `/progress/nutrition`       | `0 / 10,084,230` (`1170x8619`)      | `0 / 10,179,000` (`1170x8700`)      | `0 / 2,892,960` (`1440x2009`)                |

- **(1) `photos` light and `photos-compare` dark (`696` px, `bbox=(103,238)-(142,277)`):** Visually verified via
  crop to be strictly the `13 x 13` CSS px `Columns2` icon inside the header `Compare` button transitioning from
  disabled gray to enabled foreground color as `usePhotos()` flipped `canCompare` from `false` to `true`. Zero
  differing pixels anywhere in `SegmentedControl` or page layout.
- **(2) `photos` desktop (`30` px) and `settings-diary` desktop (`4` px):** `maxCh = 1` (single-bit 1/255 channel
  antialiasing variance, imperceptible and zero layout shift).
- **(3) `add-food-mine` desktop:** Initial capture fired while the background `Food` diary behind the right drawer
  was still showing `LoadingSkeleton` (`1440x900` vs `1440x1343`). Re-capturing after waiting for `Breakfast` and
  `Local only` to settle yielded `0 / 1,933,920` (`maxCh=0`).

## Decisions and Why

- **Call-site one-row wrapper (`<div className="flex flex-col">`) over an internal `SegmentedControl` wrapper:**
  Putting a wrapper inside `SegmentedControl` would make that wrapper the flex item inside horizontal toolbar rows
  (`ChartContainer`, `VolumeDetail`, `DiaryPage`, `MacroSummary`, `AddFoodPage` quick mode), shrink-wrapping it to
  the control's current width and breaking `evaluateLayout`'s ability to detect room to return from `stack` to
  `row`. Wrapping only the 7 column call sites keeps `RadioGroup.tsx` and all 15 already-safe one-row call sites
  untouched, preserves flex-item stretching identically (verified by `sharp` pixel diff), and isolates every
  observed parent to 54 px.
- **Class-name-free layout-parent probe (`e2e/support/segmentedRo.ts`):** Walking up from the resolved layout
  parent to the first multi-child ancestor avoids coupling tests to `.flex.flex-col.gap-5` and catches both
  wrapper removal and nested shared wrappers.
- **Linux WebKit photo seeding (`e2e/segmented-ro.spec.ts`):** Playwright Linux/Windows WebKit cannot store `Blob`
  values in IndexedDB (`UnknownError`). Storing `ArrayBuffer` payloads and wrapping `URL.createObjectURL` in the
  test page lets both `PhotosPage` and `ComparePanel` run deterministically on all three projects without skipping
  WebKit.

## Commands and Results (Host Load at Start)

| Command                                                                                      | Load at start     | Result                               |
| -------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------ |
| `nice -n 10 npm run build` (`587fd104` baseline)                                             | `35.14`           | `rc=0` (`2.70 s`)                    |
| `e2e/segmented-ro.spec.ts` on `587fd104` (3 projects, `--workers=1 --retries=0`)             | `38.34` / `29.18` | `21/21` failed with RO loop error    |
| `e2e/progress-nutrition.spec.ts -g "does not watch"` on `587fd104` (3 projects)              | `38.34`           | `3 passed` (`17.3 s`)                |
| `nice -n 10 npm run build` (fix) & `npm run check:bundle`                                    | `32.11`           | `rc=0`; `PASS` (`15.78 KB` headroom) |
| Before/after 24 full-page screenshots + `sharp` pixel diff                                   | `29.18` / `32.11` | `20/24` exact `0`; 4 explained above |
| `npx prettier --check` on all 11 changed code/test files                                     | `29.16`           | Clean (`rc=0`)                       |
| `nice -n 10 npm run typecheck`                                                               | `29.16`           | `rc=0`                               |
| `LINT_BASE=587fd104 nice -n 10 npm run lint:changed`                                         | `25.35`           | `rc=0` (`11` changed files)          |
| `nice -n 10 npx vitest run` (`progress/nutrition`, `progress/exercise`, `body/photos`, `nutrition/library/foods`, `nutrition/settings`, `training/settings`, `nutrition/add`; `--maxWorkers=2`) | `30.75` | `19` files, `229 passed` (`42.81 s`) |
| `nice -n 10 dbus-run-session -- npx playwright test e2e/segmented-ro.spec.ts` (3 proj)       | `30.24`           | `21 passed` (`49.3 s`)               |
| `nice -n 10 dbus-run-session -- npx playwright test e2e/progress-nutrition.spec.ts` (3 proj) | `27.69`           | `42 passed` (`2.4 m`)                |
| `nice -n 10 dbus-run-session -- npx playwright test e2e/a11y/axe.spec.ts -g ...` (2 proj)    | `31.71`           | `13 passed, 3 skipped` (`5.9 m`)     |
| `nice -n 10 dbus-run-session -- npx playwright test e2e/theme.spec.ts -g ...` (2 proj)       | `23.40`           | `13 passed, 1 skipped` (`3.1 m`)     |
| `git merge-tree --write-tree` vs `origin/Kav1n/fix-onboarding-footer` (`d02b198c`)           | `23.40`           | `CLEAN` (`8783e132...`)              |
| `git merge-tree --write-tree` vs `origin/Kav1n/test-as177` (`a70514de`)                      | `23.40`           | `CLEAN` (`0b4d1c86...`)              |

## Open Issues and Follow-Ups

- **`apps/web/src/ui/ChartContainer.tsx:238` (report only):** The chart host `ResizeObserver` calls
  `instance.setSize({ width: nextWidth, height })` synchronously. Height is fixed (`220 px`) and no loop error
  reproduced in `FIX-RO-LOOP` or here, but deferring `setSize` to `requestAnimationFrame` and skipping when
  `nextWidth === instance.width` remains a clean optional hardening pass.
- **`apps/web/src/ui/Dialog.tsx:156` (report only):** The modal scroll-body `ResizeObserver` watches both `node`
  and its direct children, calling React state `setBodyScrolls` (async). No loop error reproduced across all
  dialog axe/theme runs; only risky if a future child inside a dialog runs a synchronous size-mutating
  `ResizeObserver`.
- **Host load note:** All E2E runs above ran while batch 18 CI v2 held load at `23–38` (above 12), so they are
  report-only under the server CPU rules; the deterministic mechanism tests do not depend on host load.

## Fix Round (Review `50734900` on `origin/Kav1n/segctrl-ro-review`)

- Commits on `Kav1n/segctrl-ro`: `750b19e3` (`refactor(ui)`), `5a3ab643` (`test(e2e)`), plus this note commit.

### Findings Fixed

- **Minor 1 (`SegmentedControlRow`):**
  - Added `SegmentedControlRow` and `SegmentedControlRowProps` in `apps/web/src/ui/RadioGroup.tsx` (automatically
    re-exported from `apps/web/src/ui/index.ts` via `export * from './RadioGroup'`). It renders
    `<div className="flex flex-col">{children}</div>` with a JSDoc explaining why (FIX-RO-LOOP, SEGCTRL-RO).
  - Added a JSDoc warning on `SegmentedControl` (`RadioGroup.tsx:289-298`) stating that its layout parent must not
    be a column that grows with the page, pointing at `SegmentedControlRow`, and explaining why the wrapper stays
    at column call sites instead of inside `SegmentedControl` itself.
  - Replaced `<div className="flex flex-col">` with `<SegmentedControlRow>` at all 8 sites (`NutritionDetail.tsx`,
    removing its long inline comment, plus `ExerciseDetail.tsx`, `PhotosPage.tsx`, `ComparePanel.tsx`,
    `FoodFields.tsx`, `DiarySettingsSection.tsx`, `TrainingSettingsSection.tsx`, and `AddFoodPage.tsx`).
  - Added a unit test in `apps/web/src/ui/components.test.tsx` verifying `SegmentedControlRow` (imported via
    `./index`) renders a one-child `div.flex.flex-col` that `SegmentedControl`'s `ResizeObserver` observes instead
    of an outer column.
- **Nit 1 (`e2e/support/segmentedRo.ts:163-167`):** Added an assertion message naming `ariaLabel` and
  `result.layoutParentClass` on the child-count check.
- **Nit 2 (`e2e/support/segmentedRo.ts:158-171`):** Moved `watchedIsLayoutParent` and `layoutParentChildCount`
  assertions before `result.errors`, and changed the error-list message to say "on this page".
- **Nit 3 (`e2e/segmented-ro.spec.ts:41-48`):** Inspected PNG magic bytes (`0x89 0x50 0x4E 0x47`) in the Linux
  WebKit `URL.createObjectURL` wrapper so PNG buffers get `image/png` and JPEGs get `image/jpeg`.
- **Nit 4 (`docs/notes/SEGCTRL-RO.md`):** Listed all 7 Vitest folders in the initial commands table above.

### Same-DOM and Pixel Comparison (`d6af4722` vs `750b19e3`, `sharp`)

- At every one of the 8 sites on both `iphone-webkit` (`390x844` light) and `desktop-chromium` (`1440x900` light),
  the control's resolved layout parent remained `{"tag":"div","cls":"flex flex-col","children":1}` (`16 / 16`).
- Full-page decoded RGBA comparison via `sharp` (same seeded data, settled pages): **0 / 64,299,870 differing
  pixels across all 16 pairs (`16 / 16` exact zero, `maxCh = 0`).**

| Route                       | `iphone-webkit` `390x844` light | `desktop-chromium` `1440x900` light |
| --------------------------- | ------------------------------- | ----------------------------------- |
| `/progress/exercise/:id`    | `0 / 5,665,140` (`1170x4842`)   | `0 / 1,550,880` (`1440x1077`)       |
| `/body/photos`              | `0 / 2,962,440` (`1170x2532`)   | `0 / 1,296,000` (`1440x900`)        |
| `/body/photos?compare=true` | `0 / 4,103,190` (`1170x3507`)   | `0 / 2,338,560` (`1440x1624`)       |
| `/food/library/foods/new`   | `0 / 8,090,550` (`1170x6915`)   | `0 / 2,439,360` (`1440x1694`)       |
| `/settings/diary`           | `0 / 8,283,600` (`1170x7080`)   | `0 / 2,698,560` (`1440x1874`)       |
| `/settings/training`        | `0 / 4,461,210` (`1170x3813`)   | `0 / 1,476,000` (`1440x1025`)       |
| `/food/:day/add?tab=mine`   | `0 / 2,962,440` (`1170x2532`)   | `0 / 1,933,920` (`1440x1343`)       |
| `/progress/nutrition`       | `0 / 10,084,230` (`1170x8619`)  | `0 / 2,892,960` (`1440x2009`)       |

### Checks Completed Before Batch 18 Gate Pause (`08:47:49 UTC`)

| Check                                                                       | Load at start | Result                                |
| --------------------------------------------------------------------------- | ------------- | ------------------------------------- |
| `nice -n 10 npm run build` (`d6af4722` baseline)                            | `11.71`       | `rc=0` (`1.30 s`)                     |
| 16 baseline shots + DOM check on `d6af4722`                                 | `10.78`       | `16/16` `div.flex.flex-col` (1 child) |
| `npx prettier --check` on all 13 changed files                              | `13.29`       | Clean (`rc=0`) (1)                    |
| `nice -n 10 npm run build` (fix-round tip) & `npm run check:bundle`         | `13.29`       | `rc=0`; `PASS` (`15.77 KB` headroom)  |
| 16 after shots + DOM check + `sharp` pixel diff                             | `13.29`       | `16/16` `0` diff px (`0 / 64,299,870`) |
| `git merge-tree --write-tree` vs `origin/Kav1n/fix-askai-shift` (`803d3e99`) | static        | `CLEAN` (`984d9515...`)               |
| `git merge-tree --write-tree` vs `origin/Kav1n/fix-onboarding-footer` (`9fad3199`) | static  | `CLEAN` (`c8e79126...`)               |
| `git merge-tree --write-tree` vs `origin/Kav1n/test-as177` (`cd1d2ba1`)     | static        | `CLEAN` (`dc8a2dc4...`)               |
| `git merge-tree --write-tree` vs `origin/Kav1n/sync-import-fail` (`496eec7e`) | static      | `CLEAN` (`714b0c2d...`)               |

- (1) `apps/web/src/ui/components.test.tsx` received a 5-line strict-TS/no-cast polish after the pre-pause Prettier
  run (hand-checked for Prettier style; Prettier/lint/typecheck deferred per pause below).

### Checks Deferred by Batch 18 Counted-Gate Pause (`msg_8410cfaba34a`, `08:47:49 UTC`)

- Stopped the in-flight scratch mutation check immediately upon receiving the pause status (after restoring
  `ExerciseDetail.tsx` and `apps/web/dist` cleanly from backup) and did not start further CPU/browser runs. The
  following checks remain for the coordinator to schedule once the gate finishes:
  - Scratch mutation check: temporarily unwrap `SegmentedControlRow` at one site (e.g. `ExerciseDetail.tsx`) and
    confirm `e2e/segmented-ro.spec.ts` fails, then restore.
  - `npm run typecheck`
  - `LINT_BASE=587fd104 npm run lint:changed` (plus `npx prettier --check` on `components.test.tsx` and this note)
  - `npx vitest run apps/web/src/features/progress/nutrition apps/web/src/features/progress/exercise
    apps/web/src/features/body/photos apps/web/src/features/nutrition/library/foods
    apps/web/src/features/nutrition/settings apps/web/src/features/training/settings
    apps/web/src/features/nutrition/add apps/web/src/ui --maxWorkers=2`
  - `nice -n 10 dbus-run-session -- npx playwright test e2e/segmented-ro.spec.ts --workers=1` (3 projects)
  - `nice -n 10 dbus-run-session -- npx playwright test e2e/progress-nutrition.spec.ts --workers=1` (3 projects)

### Open Issues

- None beyond the paused verification checks listed above and the pre-existing report-only `ChartContainer.tsx:238`
  / `Dialog.tsx:156` follow-ups.

## Fix round 2

Addressed Major 1 from the fix-round re-check (`docs/notes/SEGCTRL-RO-review.md`, `fa37058e`):

- **Major 1 (`apps/web/src/ui/components.test.tsx`):** Deleted the unused `constructor(cb: ResizeObserverCallback) {
  void cb; }` from `CaptureRO` (previously lines `1306-1308`), which failed
  `@typescript-eslint/no-meaningless-void-operator`. `CaptureRO` still type-checks as `typeof ResizeObserver` and the
  `SegmentedControlRow` unit test still passes.
- **New Nit 1 (`e2e/support/segmentedRo.ts:163-167`):** Left unchanged (report only, per coordinator instruction).

### Checks (Fix round 2)

| Check | Start (UTC) | Load at start | Result |
| --- | --- | --- | --- |
| `npx eslint apps/web/src/ui/components.test.tsx` | `09:24:10Z` | `43.12` | Pass (exit 0) |
| `LINT_BASE=587fd104 npm run lint:changed` | `09:24:29Z` | `41.09` | Pass (exit 0, 13 files) |
| `npm run typecheck` | `09:24:48Z` | `45.97` | Pass (exit 0) |
| `npx prettier --check apps/web/src/ui/components.test.tsx` | `09:25:12Z` | `45.70` | Pass (exit 0) |
| `nice -n 10 npx vitest run apps/web/src/ui/components.test.tsx --maxWorkers=2` | `09:25:13Z` | `45.70` | 1 file, 28/28 passed |
