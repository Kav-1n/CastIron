# FIX-RO-LOOP Review (`4695222b`)

## Verdict

- **Verdict:** `PASS WITH NITS` (`0 blocking, 0 major, 0 minor, 2 nit`)
- **Target:** `origin/Kav1n/fix-ro-loop` at `4695222b` (fix commit `66148661`, note `4695222b`, base `ffac5161`).
- **Recommendation:** Ready to join batch 18 CI v2 as-is. Track the ranked audit items below as a batch 19 follow-up.

## Findings

- **Nit 1 (`apps/web/src/features/progress/nutrition/NutritionDetail.tsx:69`):** JSX comment line is 122 characters
  (2 over 120). `docs/notes/FIX-RO-LOOP.md` itself has zero lines over 120 chars (`e2e/progress-nutrition.spec.ts:182`
  is a 122-char `test(...)` signature formatted by Prettier). Non-blocking; wrap if touched later.
- **Nit 2 (`e2e/progress-nutrition.spec.ts:202-205`):** The regression test finds the page column via
  `.closest<HTMLElement>('.flex.flex-col.gap-5')`. Removing the wrapper reliably fails with the loop error and renaming
  `gap-5` fails loudly (`['page column not found']`), but a future refactor that wrapped `<SegmentedControl>` and
  `<DerivedGate>` together inside a new inner `flex-col` div _within_ `.flex.flex-col.gap-5` would resize the outer div
  without resizing the control's immediate layout parent. Appending to the control's resolved layout parent (skipping
  `display: contents`) would catch that case too. Non-blocking.

## Item 1 — Scope

- `git diff --stat ffac5161..4695222b`: 3 files (`+199 / -9`):
  - `apps/web/src/features/progress/nutrition/NutritionDetail.tsx` (`+14 / -9`)
  - `e2e/progress-nutrition.spec.ts` (`+63`)
  - `docs/notes/FIX-RO-LOOP.md` (`+122`, new)
- No console/CSP guard loosening, no raised timeouts/retries/worker caps, no `playwright.config.ts` or app-wide edits.
- `docs/notes/FIX-RO-LOOP.md` prose lines over 120 chars: `0` (Prettier clean).

## Item 2 — Mechanism and Probe Verification

- In `apps/web/src/ui/RadioGroup.tsx:248-254, 390-393`, `SegmentedControl` wraps `<ToggleButtonGroup>` in
  `<div className="contents">`, resolves `layoutParent` past `display: contents`, and observes **both** `layoutParent`
  and `group` with a single `ResizeObserver(evaluateLayout)`. `evaluateLayout` reads geometry (`clientWidth`,
  `getComputedStyle`, `Range.getClientRects`), updates React state `setLayout(next)` only when `next !== prev`, and
  schedules an `rAF` recheck.
- Because `layoutParent` is observed, whenever `layoutParent` is the entire page column and grows during a frame's
  `ResizeObserver` delivery pass (depth `d`), the column's new observation cannot be delivered at depth `> d`, so
  WebKit surfaces `ResizeObserver loop completed with undelivered notifications.` as a `pageerror`.
- **RO spy probe on `/progress/nutrition` (same seeded data, before `ffac5161` vs after `4695222b`):**
  - `iphone-webkit` 390x844 light:
    - Before (`ffac5161`): observed parent `div.flex.flex-col.gap-5` (depth 11, `348.3 px` -> `2630.39 px`),
      radiogroup `data-layout="row"`, box `{x:16, y:139, w:358, h:54}`.
    - After (`4695222b`): observed parent `div.flex.flex-col` (depth 12, `54 px` initial and settled), radiogroup
      `data-layout="row"`, box `{x:16, y:139, w:358, h:54}`.
  - `iphone-webkit` 320x568 light:
    - Before (`ffac5161`): observed parent `div.flex.flex-col.gap-5` (depth 11, `340.3 px` -> `2891.39 px`),
      radiogroup `data-layout="row"`, box `{x:16, y:139, w:288, h:54}`.
    - After (`4695222b`): observed parent `div.flex.flex-col` (depth 12, `54 px`), radiogroup `data-layout="row"`, box
      `{x:16, y:139, w:288, h:54}`.
  - `desktop-chromium` 1440x900 light:
    - Before (`ffac5161`): observed parent `div.flex.flex-col.gap-5` (depth 11, `364.3 px` -> `1793.98 px`),
      radiogroup `data-layout="row"`, box `{x:272, y:159, w:1144, h:54}`.
    - After (`4695222b`): observed parent `div.flex.flex-col` (depth 12, `54 px`), radiogroup `data-layout="row"`, box
      `{x:272, y:159, w:1144, h:54}`.

## Item 3 — New E2E Regression Test and Repeat Loop

- **Before (`ffac5161` app build + new `e2e/progress-nutrition.spec.ts`, `--workers=1 --retries=0`, load `20.27`):**
  - `iphone-webkit`: **FAILED** (`rc=1`) with `loopErrors = ["ResizeObserver loop completed with undelivered
notifications."]` and console guard `pageerror` with the same message.
  - `desktop-chromium`: **FAILED** (`rc=1`) with `loopErrors = ["ResizeObserver loop completed with undelivered
notifications."]`.
  - `desktop-webkit`: **FAILED** (`rc=1`) with `loopErrors` and console guard `pageerror` with the same message.
- **After (`4695222b` build):** **PASSED** on `desktop-chromium`, `iphone-webkit`, and `desktop-webkit` (both in Item 6
  single-spec runs and in the repeat loop).
- **Determinism:** Fully deterministic, not timing-dependent. Appending `watched` (depth `d+1`) and `grower` to
  `column` (depth `d`) guarantees `column` (if observed) and `watched` deliver in the same pass; growing `grower` by
  `2 px` inside `watched`'s callback makes `column` active again at depth `d` (not `> d`), triggering the spec's
  undelivered-notification error unconditionally on every engine.
- **Future regression protection:** Putting `<SegmentedControl>` directly back in `.flex.flex-col.gap-5` fails
  deterministically; renaming `gap-5` fails loudly with `['page column not found']` (see Nit 2 for the nested-wrapper
  edge case).
- **Shared-queue repeat loop (`heavy.sh`, `--repeat-each=5 --workers=1 --output=test-results-roreview`):**
  - `e2e/progress-nutrition.spec.ts` (14 tests) + `e2e/theme.spec.ts:965` (2 tests) on `iphone-webkit` +
    `desktop-webkit` = **160 passed, 0 failed** (`10.3 m`, 06:37:12–06:47:30 UTC; host load `17.25` at start, `25.78`
    at end; report only under > 12 load rule).

## Item 4 — Pixel Comparison (`sharp`, Full-Page Screenshots)

- Same seeded dataset (`FULL_PROFILE` + `diaryDays(12, FOOD)`), `reducedMotion: 'reduce'`, `document.fonts.ready` + 2
  rAFs, before (`ffac5161`) vs after (`4695222b`), decoded RGBA comparison via `sharp`:

| Shot pair                         | Dimensions    | Differing pixels | Max channel diff |
| --------------------------------- | ------------- | ---------------- | ---------------- |
| `iphone-webkit` 390x844 light     | `1170 x 8619` | `0 / 10,084,230` | `0`              |
| `iphone-webkit` 390x844 dark      | `1170 x 8700` | `0 / 10,179,000` | `0`              |
| `iphone-webkit` 320x568 light     | `960 x 9402`  | `0 / 9,025,920`  | `0`              |
| `desktop-chromium` 1440x900 light | `1440 x 2009` | `0 / 2,892,960`  | `0`              |

- Zero pixel differences across all 4 pairs (`0 / 32,182,110` pixels). No visible change; no `.shots/fix-ro-loop/`
  diffs saved.

## Item 5 — Audit of All `SegmentedControl` and `ResizeObserver` Sites (Report Only, Batch 19)

### Ranked Risky `SegmentedControl` Call Sites (WebKit `axe`/`theme` Routes First)

- Audited all 22 production `<SegmentedControl>` call sites (excluding `*.test.tsx`). Sites watching a multi-row or
  async-growing column are ranked first, prioritizing routes visited by `e2e/a11y/axe.spec.ts` and `e2e/theme.spec.ts`:

| Rank | Site (`apps/web/src/...`)                                    | Route                     | Observed parent                                   | Tall / grows?                    | WebKit E2E (`axe`/`theme`)                     |
| ---- | ------------------------------------------------------------ | ------------------------- | ------------------------------------------------- | -------------------------------- | ---------------------------------------------- |
| 1    | `features/progress/exercise/ExerciseDetail.tsx:352`          | `/progress/exercise/:id`  | `div.flex.flex-col.gap-3` with `<ChartContainer>` | **Yes** (async uPlot mount)      | **Yes** (`axe:151,303`)                        |
| 2    | `features/body/photos/PhotosPage.tsx:181`                    | `/body/photos`            | `div.flex.flex-col.gap-4.p-4` (whole page)        | **Yes** (async liveQuery + grid) | **Yes** (`axe:167,318`)                        |
| 3    | `features/nutrition/library/foods/FoodFields.tsx:159`        | `/food/library/foods/*`   | `div.flex.flex-col.gap-3` with field grid         | Moderate (toggles / errors)      | **Yes** (`axe:94,253`)                         |
| 4    | `features/nutrition/settings/DiarySettingsSection.tsx:253`   | `/settings/diary`         | `section.flex.flex-col.gap-3` (+ heading, Switch) | Low (short static section)       | **Yes** (`axe:176`, `theme:557`)               |
| 5    | `features/training/settings/TrainingSettingsSection.tsx:103` | `/settings/training`      | `div.flex.flex-col.gap-2` (+ `<p>` in Card)       | Low (short static card)          | **Yes** (`axe:177`)                            |
| 6    | `features/nutrition/add/AddFoodPage.tsx:513`                 | `/food/:day/add?tab=mine` | `div.flex.flex-col.gap-3` with `<RowList>`        | **Yes** (async skeleton -> list) | Route in `axe`/`theme` (`tab=mine` not opened) |
| 7    | `features/body/photos/ComparePanel.tsx:95`                   | `/body/photos` (Compare)  | `section.flex.flex-col.gap-4` with `<img>`s       | **Yes** (async photo decode)     | Route in `axe` (Compare off by default)        |

### Safe / One-Row `SegmentedControl` Call Sites (15 Sites, Including This Fix)

| Site (`apps/web/src/...`)                                                       | Route                      | Observed parent                                | Tall / grows? | WebKit E2E         |
| ------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------- | ------------- | ------------------ |
| `features/progress/nutrition/NutritionDetail.tsx:71`                            | `/progress/nutrition`      | `div.flex.flex-col` (1-row wrapper, **fixed**) | No            | `axe`, `theme:965` |
| `features/progress/volume/VolumeDetail.tsx:141`                                 | `/progress/volume`         | `div.flex.flex-wrap...` (1-row toolbar)        | No            | `axe`, `theme:965` |
| `ui/ChartContainer.tsx:279`                                                     | `/progress*`, `/body`      | `div.flex.flex-wrap...` (1-row chart header)   | No            | `axe`, `theme`     |
| `features/nutrition/diary/DiaryPage.tsx:427`                                    | `/food/:day`               | `div.flex.flex-wrap...` (1-row toolbar)        | No            | `axe`, `theme`     |
| `features/nutrition/components/MacroSummary.tsx:151`                            | `/food/:day`               | `div.flex.w-full` (`:205`, 1-row wrapper)      | No            | `axe`, `theme`     |
| `features/nutrition/add/AddFoodPage.tsx:1078`                                   | `/food/:day/add?tab=quick` | `div.flex.flex-wrap` (`data-quick-mode-row`)   | No            | `axe`, `theme`     |
| `features/settings/sections/GeneralSettingsSection.tsx:186`                     | `/settings/general`        | `div.flex.flex-col.gap-1.5` (+ 1 short `<p>`)  | No            | `axe`, `theme`     |
| `features/settings/sections/GeneralSettingsSection.tsx:209,226,243,260,280` (5) | `/settings/general`        | `div.flex.flex-col.gap-1.5` (label + control)  | No            | `axe`, `theme`     |
| `features/training/programs/ProgramDetailPage.tsx:735`                          | `/train/programs/*`        | `div.flex.flex-col.gap-2` (label + control)    | No            | `axe`              |
| `features/training/programs/ProgramOnboardingStep.tsx:153,166` (2)              | `/onboarding/program`      | `div.flex.flex-col.gap-1.5` (label + control)  | No            | `axe`              |

### All Other Production `ResizeObserver` Sites (12 Sites Besides `RadioGroup.tsx:391`)

| Site (`apps/web/src/...`)                           | Observed element                                | Watches parent / column?                 | Callback write                                | Risk / notes                                                                            |
| --------------------------------------------------- | ----------------------------------------------- | ---------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `ui/Dialog.tsx:156`                                 | Scroll body `node` + direct children            | **Yes** (modal scroll column + children) | `setBodyScrolls` (async React state)          | Medium-low; WebKit `axe`/`theme` open dialogs; safe unless a child RO mutates size sync |
| `features/training/logger/stickyFit.ts:39`          | Nearest `<header>` (`closest('header')`)        | Parent header (not tall page column)     | Sync `header.dataset.stickyFit`               | Low; CSS toggles `position: sticky`, does not alter header height                       |
| `ui/ChartContainer.tsx:234`                         | Fixed-height chart host (`container`)           | No (220 px host)                         | Sync `instance.setSize({ width, height })`    | Low; fixed height, ruled out in FIX-RO-LOOP.md; optional rAF defer                      |
| `app/Shell.tsx:657`                                 | Fixed `<aside>` (floating controls)             | No                                       | `main.style` `--floating-room` / padding      | Safe; `<main>` padding does not resize fixed `<aside>`                                  |
| `features/progress/chrome.tsx:159`                  | Horizontal `<ul ref={listRef}>` + active `<a>`  | No (1-row nav)                           | `list.scrollLeft` only                        | Safe                                                                                    |
| `features/targets/TargetsEditor.tsx:242`            | Sticky mobile summary bar (`el`)                | No                                       | `setMobileSummarySticky` + `scrollPaddingTop` | Safe                                                                                    |
| `features/training/logger/WorkoutNameField.tsx:66`  | `<textarea>` itself (`el`)                      | No                                       | `rAF`-deferred `fitToContent(el)`             | Safe (fixed in `dd2e633`)                                                               |
| `features/training/logger/WorkoutNumberPad.tsx:116` | Fixed keypad (`hideBtnRef`)                     | No                                       | `onHeightChange` (React state)                | Safe                                                                                    |
| `ui/MiniBarChart.tsx:175`                           | Chart container `el`                            | No                                       | `setState` (`width`, `rootFontPx`)            | Safe                                                                                    |
| `ui/MiniBarChart.tsx:472`                           | Table scroll wrapper `el` + `firstElementChild` | No (only when `showTable`)               | `setTableOverflows` (React state)             | Safe                                                                                    |
| `ui/PageHeader.tsx:257`                             | `<header>` itself (`el`)                        | No                                       | `setPinned` (React state)                     | Safe                                                                                    |
| `ui/Tabs.tsx:156`                                   | `[role="tablist"]` + `[role="tab"]`s            | No (1-row tablist)                       | `rAF`-deferred `scrollLeft`                   | Safe                                                                                    |

- **Batch 19 recommendation:** Wrap the top risky `SegmentedControl` call sites (`ExerciseDetail.tsx:352`,
  `PhotosPage.tsx:181`, `AddFoodPage.tsx:513`, `ComparePanel.tsx:95`, `FoodFields.tsx:159`) in the same
  `<div className="flex flex-col">` pattern (or add a dedicated test helper), and consider deferring `uPlot.setSize` in
  `ChartContainer.tsx:238` to `rAF` with a width-changed guard.

## Item 6, 7 & 8 — Single Specs, Static Checks, and Merge Fit

- **Item 6 (single specs on one build of `4695222b`, all 3 projects: `desktop-chromium`, `iphone-webkit`,
  `desktop-webkit`, `--workers=1`):**
  - `e2e/progress-nutrition.spec.ts`: **42 passed** (`2.0 m`, start load `25.48`).
  - `e2e/progress-overview.spec.ts`: **42 passed** (`2.5 m`, start load `20.48`).
  - `e2e/theme.spec.ts:965`: **6 passed** (`1.1 m`, start load `8.96`, counted).
- **Item 7 (static + unit):**
  - `npm run typecheck`: `rc=0`.
  - `LINT_BASE=ffac5161 npm run lint:changed`: `rc=0` (2 files).
  - `npx prettier --check` on `NutritionDetail.tsx`, `e2e/progress-nutrition.spec.ts`, and `docs/notes/FIX-RO-LOOP.md`:
    all clean.
  - `npx vitest run apps/web/src/features/progress/nutrition --maxWorkers=2`: **3 test files, 50 passed (50)**.
- **Item 8 (merge fit — `git merge-tree --write-tree 4695222b`):**
  - `origin/Kav1n/test-races` (`5c0a533b`): **CLEAN** (`ecac5a6116a06a8c02b0a58e2ba1e1e4ff01881e`).
  - `origin/Kav1n/perf-harness` (`1f306c1c`): **CLEAN** (`8ec66c4dec347eda8b1b624b7d12bd2e7ad237d8`).
  - `origin/Kav1n/perf-k99` (`171356e6`): **CLEAN** (`2286fb3dba012f9cb0f588a81b6d7eb89eed8bbd`).
  - `origin/Kav1n/perf-k100` (`3e10e2ca`): **CLEAN** (`47b244cf474f86ac0c7f5f4b63c477f30ec13085`).

## Commands Run

| Command                                                                                                                                                                                         | Load at start | Result                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------- |
| `df -h /home` & `nice -n 10 npm ci`                                                                                                                                                             | `20.78`       | `16G` -> `15G` free; `rc=0` (`28 s`)              |
| `git merge-tree --write-tree 4695222b` vs 4 batch 18 branches                                                                                                                                   | `20.78`       | `4/4 CLEAN`                                       |
| `git checkout ffac5161 -- ...NutritionDetail.tsx && nice -n 10 npm run build`                                                                                                                   | `20.78`       | `rc=0` (`2.1 s`)                                  |
| New E2E (`-g "does not watch the page column"`) on `ffac5161` (3 projects)                                                                                                                      | `20.27`       | Failed `3/3` with RO loop error                   |
| RO probe + 4 before-shots (`e2e/_ro-review-probe.spec.ts`) on `ffac5161`                                                                                                                        | `20.27`       | Observed `div.flex.flex-col.gap-5`; 4 PNGs        |
| `git checkout HEAD -- ...NutritionDetail.tsx && nice -n 10 npm run build`                                                                                                                       | `20.27`       | `rc=0`                                            |
| RO probe + 4 after-shots + `sharp` pixel diff on `4695222b`                                                                                                                                     | `20.27`       | Observed `div.flex.flex-col` (54 px); `0` diff px |
| `npm run typecheck`, `lint:changed`, `prettier --check`, `vitest` (`nutrition`)                                                                                                                 | `26.76`       | All `rc=0`; `3` files, `50` tests passed          |
| `heavy.sh ... playwright test e2e/progress-nutrition.spec.ts e2e/theme.spec.ts:965 --project=iphone-webkit --project=desktop-webkit --repeat-each=5 --workers=1 --output=test-results-roreview` | `17.25`       | `160 passed, 0 failed` (`10.3 m`)                 |
| `nice -n 10 dbus-run-session -- npx playwright test e2e/progress-nutrition.spec.ts` (3 proj)                                                                                                    | `25.48`       | `42 passed` (`2.0 m`)                             |
| `nice -n 10 dbus-run-session -- npx playwright test e2e/progress-overview.spec.ts` (3 proj)                                                                                                     | `20.48`       | `42 passed` (`2.5 m`)                             |
| `nice -n 10 dbus-run-session -- npx playwright test e2e/theme.spec.ts:965` (3 proj)                                                                                                             | `8.96`        | `6 passed` (`1.1 m`, counted)                     |
