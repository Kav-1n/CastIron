# SEGCTRL-RO review: one-row wrappers for the 7 risky `SegmentedControl` call sites

**Verdict: PASS WITH NITS** (0 blocking, 0 major, 1 minor, 4 nits).

- Reviewed `origin/Kav1n/segctrl-ro` at `d6af4722` (fix `699bf396`, tests `7932b766`, note `d6af4722`) against base
  `587fd104` (`refs/coord/batch18`).
- Reviewer: claude-opus worker, 2026-12-10 07:48–08:40 UTC, in the `ui-directions` worktree, port 4966, on fixture
  builds. No `heavy.sh` runs; every Playwright run was one spec file, `nice -n 10 dbus-run-session`, `--workers=1`.
- Host load was 13–50 during every browser run (the other project's work), so all timings are report only.
- The minor finding is maintainability (no comment or name on the 7 wrappers). Nothing blocks the merge.

## Summary

The fix is in scope and changes no pixels. On a build of the `587fd104` app code with the new test files, all 7 new
tests fail with `ResizeObserver loop completed with undelivered notifications.` on desktop-chromium and iphone-webkit;
on `d6af4722` all 7 pass on desktop-chromium, iphone-webkit and desktop-webkit. Removing two wrappers and putting a
sibling into a third makes those 3 tests fail (plus `Compare layout`, which lives in the unwrapped `Pose` column)
while the other 3 pass, and the helper fails loudly when its control is missing.
All 24 full-page shot pairs (8 routes × 3 viewports) are pixel-identical, and two resize probes record the same
layout sequence and the same rects before and after. The WebKit photo seeding is test-only, scoped to one page and
correct: Linux WebKit really cannot store a `Blob` in IndexedDB here. Typecheck, lint, prettier and Vitest are clean,
and the branch merges cleanly with `fix-onboarding-footer` and `test-as177`.

## Checklist results

### 1. Scope: pass

- `git diff --stat 587fd104 d6af4722` lists 12 files: the 7 call sites, `NutritionDetail.tsx` (comment rewrap only),
  `e2e/progress-nutrition.spec.ts` (+1/−41), `e2e/segmented-ro.spec.ts` (+206, new), `e2e/support/segmentedRo.ts`
  (+165, new) and `docs/notes/SEGCTRL-RO.md` (+155). All are on the allowed list.
- No guard, `allowedConsoleErrors`, timeout, retry, worker-cap or `playwright.config.ts` change.
- Wrapper sites (each is `<div className="flex flex-col">` around the control, nothing else changed):

| Site (`apps/web/src/...`)                                    | Control                |
| ------------------------------------------------------------ | ---------------------- |
| `features/progress/exercise/ExerciseDetail.tsx:352`          | `Chart metric`         |
| `features/body/photos/PhotosPage.tsx:181`                    | `Pose`                 |
| `features/body/photos/ComparePanel.tsx:95`                   | `Compare layout`       |
| `features/nutrition/library/foods/FoodFields.tsx:159`        | `Entry mode`           |
| `features/nutrition/settings/DiarySettingsSection.tsx:253`   | `Diary view`           |
| `features/training/settings/TrainingSettingsSection.tsx:103` | `Effort tracking mode` |
| `features/nutrition/add/AddFoodPage.tsx:513`                 | `Show` (Mine tab)      |

- These are exactly the 7 ranked sites in `FIX-RO-LOOP-review.md` Item 5 (ranks 1–7), at the same lines.
- No added line in the app or e2e diff is longer than 120 characters. The note's prose lines are all at most 120
  characters (only table rows are longer).

### 2. Tests are real: pass

**Helper matches the app.** `e2e/support/segmentedRo.ts:56-61` resolves the layout parent exactly like
`resolveLayoutParent` in `apps/web/src/ui/RadioGroup.tsx:248-254`: if the raw parent has the `contents` class or
computed `display: contents`, it uses the grandparent. `SegmentedControl` renders `<div className="contents">` around
the group and observes the layout parent and the group, so the helper inspects the element the app really observes.
It then walks up to the first ancestor with more than one child (`:77-80`), appends a 10 px watched node and a
grower, grows the grower by 2 px inside a ResizeObserver callback, and collects `window` `error` events
(`:104-131`). `expectSegmentedControlIsolatedFromColumn` (`:152-164`) asserts found, no errors,
`watchedIsLayoutParent === false` and `layoutParentChildCount === 1`.

**Mutations** (scratch only, built and run, then restored with `git checkout HEAD -- apps/web/src`):

| Mutation                                                              | desktop-chromium   | iphone-webkit      |
| --------------------------------------------------------------------- | ------------------ | ------------------ |
| None (`587fd104` app code, new tests)                                 | 7 failed           | 7 failed           |
| (a) wrapper removed at `PhotosPage.tsx:181` and `AddFoodPage.tsx:513` | 4 failed, 3 passed | 4 failed, 3 passed |
| (b) `<span aria-hidden="true" />` added inside the Diary view wrapper | (same build as a)  | (same build as a)  |
| None (`d6af4722`)                                                     | 7 passed           | 7 passed           |

- The 4 failures in the mutation build are `Pose`, `Show`, `Diary view` and `Compare layout`, each with
  `ResizeObserver loop errors for "<label>"` and the RO loop message (iphone-webkit also trips the page-error guard).
- `Compare layout` fails because its compare section sits inside the page column that the unwrapped `Pose` control
  now observes again: growing the section grows that column during the RO pass. The loop is real, but the message
  names the control under test, not the control that loops (nit 2).
- `Chart metric`, `Entry mode` and `Effort tracking mode` still pass, so the tests are site-specific.
- **Missing control:** a scratch test calling `expectSegmentedControlIsolatedFromColumn(page, 'No such control')` on
  `/settings/training` fails with `SegmentedControl "No such control" should be present` (desktop-webkit and
  iphone-webkit). Each spec test also checks `toBeVisible()` on the radiogroup first.

### 3. WebKit photo seeding: pass

- `e2e/segmented-ro.spec.ts:27-106` applies only when `browserName === 'webkit'` on Linux or Windows (`:33-34`). It
  stores `ArrayBuffer` payloads and installs a `page.addInitScript` wrapper (`:37-45`) that turns an `ArrayBuffer`
  passed to `URL.createObjectURL` into a `Blob` and passes everything else through.
- **Test-only and scoped:** `addInitScript` is per page and every test gets a fresh context, so it cannot leak into
  other tests or specs. No `e2e/support` file or fixture is changed.
- **Does not change the code under test:** the app reads stored photos only through
  `URL.createObjectURL(item.blob)` (`apps/web/src/features/body/photos/store.ts:88`). `ComparePanel.tsx`,
  `PhotosPage.tsx` and `PhotoViewer.tsx` only hand the record on. The wrapper converts at that single read point, and
  the layout and ResizeObserver path is untouched. On Chromium the real `Blob` path runs.
- **The claim is right.** A scratch probe that writes to a temporary IndexedDB logged
  `SEGRO_BLOB {"blob":"error : ","buffer":"ok"}` on desktop-webkit and on iphone-webkit: `put` of a `Blob` fails and
  `put` of an `ArrayBuffer` works. `e2e/body-photos.spec.ts:141-150` documents the same `UnknownError` ("Error
  preparing Blob/File data to be stored in object store").
- **Simpler existing approach:** `body-photos.spec.ts` simply skips those tests on Linux and Windows WebKit
  (`skipWithoutBlobStorage`, `:147`). That would be simpler, but it would drop WebKit coverage of exactly the engine
  where the RO loop error surfaces as a `pageerror`, so the author's choice is the better one here.
- Nit 3: the wrapper labels every buffer `image/jpeg` (`:41`) although `after` is a PNG. Browsers sniff image bytes,
  so it renders correctly.

### 4. Fail before, pass after: pass

| Build                                | desktop-chromium | iphone-webkit | desktop-webkit |
| ------------------------------------ | ---------------- | ------------- | -------------- |
| `587fd104` app code + new test files | 7 failed         | 7 failed      | not run        |
| `d6af4722`                           | 7 passed         | 7 passed      | 7 passed       |

Every failure on the base build is the RO loop error (`ResizeObserver loop errors for "<label>"`).

### 5. No visible change: pass

Full-page shots of the 8 routes on builds of `587fd104` and `d6af4722`, with the same seeded data: a full profile on
every route, bench sessions for the exercise chart, 2 front photos for the photos routes and 12 diary days for
`/progress/nutrition`. Light theme, `reducedMotion: 'reduce'`. Each shot waited for network idle, fonts, images,
4 frames and 700 ms, plus a route-specific signal (Compare enabled, chart canvas, `11 of 29 days logged`). Decoded
RGBA compared with `sharp`:

| Route                       | iphone-webkit 390×844        | iphone-webkit 320×568      | desktop-chromium 1440×900   |
| --------------------------- | ---------------------------- | -------------------------- | --------------------------- |
| `/progress/exercise/:id`    | `0 / 5,665,140` (1170×4842)  | `0 / 5,215,680` (960×5433) | `0 / 1,550,880` (1440×1077) |
| `/body/photos`              | `0 / 2,962,440` (1170×2532)  | `0 / 2,309,760` (960×2406) | `0 / 1,296,000` (1440×900)  |
| `/body/photos` (Compare on) | `0 / 4,103,190` (1170×3507)  | `0 / 3,844,800` (960×4005) | `0 / 2,338,560` (1440×1624) |
| `/food/library/foods/new`   | `0 / 8,090,550` (1170×6915)  | `0 / 6,698,880` (960×6978) | `0 / 2,439,360` (1440×1694) |
| `/settings/diary`           | `0 / 8,283,600` (1170×7080)  | `0 / 7,977,600` (960×8310) | `0 / 2,698,560` (1440×1874) |
| `/settings/training`        | `0 / 4,461,210` (1170×3813)  | `0 / 3,781,440` (960×3939) | `0 / 1,476,000` (1440×1025) |
| `/food/:day/add?tab=mine`   | `0 / 2,962,440` (1170×2532)  | `0 / 2,234,880` (960×2328) | `0 / 1,296,000` (1440×900)  |
| `/progress/nutrition`       | `0 / 10,084,230` (1170×8619) | `0 / 9,025,920` (960×9402) | `0 / 2,892,960` (1440×2009) |

- 24 of 24 pairs are identical (`maxCh = 0`), so no shots were saved under `.shots/segctrl-ro-review/diffs/`.
- The `data-layout` of each route's control is the same before and after in all 24 pairs: `row` everywhere except
  at 320×568, where `Pose` is `stack` and `Show` is `two-col` on both builds.
- Limit: the Mine tab was shot with no saved foods (empty state), as the new `Show` test also seeds. That does not
  weaken the test, because the helper grows the column itself; list growth with real foods is exercised by the
  route specs below (`nutrition-add`, `journeys/recipes-meals`).
- This also confirms the note's explanation of its own 696 px photos diffs (the Compare button captured before it
  enabled): with the page settled, the pairs are identical.

**Resize probe** (viewport widths 390 → 340 → 300 → 270 → 240 → 210 → 240 → 270 → 300 → 340 → 390 → 1440 → 390,
recording `data-layout`, the group rect and every item rect at each step):

| Control                 | Sequence (iphone-webkit and desktop-chromium)                              | Before vs after |
| ----------------------- | -------------------------------------------------------------------------- | --------------- |
| add-food Mine `Show`    | row, row, two-col ×7 (300 down to 210 and back to 300), row, row, row, row | byte-identical  |
| exercise `Chart metric` | row ×4, stack, stack, stack, row ×6                                        | byte-identical  |

Both controls return to one row on the way back up, at the same width and with the same rects as on `587fd104`. The
4-option `Show` control drops to its two-column layout (it never needs a full stack at 210 px).

### 6. Single specs on one build of `d6af4722`: pass

| Spec                                   | Project          | Start (UTC) | Load at start | Result                     |
| -------------------------------------- | ---------------- | ----------- | ------------- | -------------------------- |
| `e2e/segmented-ro.spec.ts`             | desktop-chromium | 07:57:07    | `14.94`       | 7 passed (8.8s)            |
| `e2e/segmented-ro.spec.ts`             | iphone-webkit    | 07:57:18    | `13.57`       | 7 passed (20.5s)           |
| `e2e/segmented-ro.spec.ts`             | desktop-webkit   | 07:57:40    | `20.05`       | 7 passed (23.2s)           |
| `e2e/progress-nutrition.spec.ts`       | desktop-chromium | 08:00:23    | `28.58`       | 14 passed (42.7s)          |
| `e2e/progress-nutrition.spec.ts`       | iphone-webkit    | 08:01:07    | `36.31`       | 14 passed (1.1m)           |
| `e2e/progress-nutrition.spec.ts`       | desktop-webkit   | 08:02:17    | `41.52`       | 14 passed (59.1s)          |
| `e2e/body-photos.spec.ts`              | desktop-chromium | 08:03:35    | `37.40`       | 15 passed (1.2m)           |
| `e2e/body-photos.spec.ts`              | desktop-webkit   | 08:04:49    | `43.11`       | 9 skipped 6 passed (42.2s) |
| `e2e/progress-exercise.spec.ts`        | desktop-chromium | 08:05:34    | `49.12`       | 8 passed (35.1s)           |
| `e2e/progress-exercise.spec.ts`        | desktop-webkit   | 08:06:12    | `49.68`       | 3 skipped 5 passed (40.5s) |
| `e2e/nutrition-library.spec.ts`        | desktop-chromium | 08:06:55    | `48.73`       | 12 passed (1.6m)           |
| `e2e/nutrition-library.spec.ts`        | desktop-webkit   | 08:08:34    | `47.18`       | 5 skipped 7 passed (1.3m)  |
| `e2e/nutrition-library-layout.spec.ts` | desktop-chromium | 08:09:56    | `41.82`       | 12 passed (1.6m)           |
| `e2e/nutrition-library-layout.spec.ts` | desktop-webkit   | 08:11:34    | `40.75`       | 5 skipped 7 passed (1.4m)  |
| `e2e/nutrition-add.spec.ts`            | desktop-chromium | 08:12:59    | `45.60`       | 6 passed (27.5s)           |
| `e2e/nutrition-add.spec.ts`            | desktop-webkit   | 08:13:29    | `46.97`       | 6 passed (34.9s)           |
| `e2e/nutrition-wellbeing.spec.ts`      | desktop-chromium | 08:14:06    | `44.03`       | 4 passed (26.1s)           |
| `e2e/nutrition-wellbeing.spec.ts`      | desktop-webkit   | 08:14:35    | `39.99`       | 2 skipped 2 passed (21.8s) |
| `e2e/training-deload.spec.ts`          | desktop-chromium | 08:15:00    | `42.44`       | 4 passed (31.0s)           |
| `e2e/training-deload.spec.ts`          | desktop-webkit   | 08:15:33    | `37.61`       | 4 passed (32.8s)           |
| `e2e/journeys/recipes-meals.spec.ts`   | desktop-chromium | 08:16:08    | `36.75`       | 1 passed (17.8s)           |
| `e2e/journeys/recipes-meals.spec.ts`   | desktop-webkit   | 08:16:27    | `31.46`       | 1 passed (25.7s)           |
| `e2e/a11y/axe.spec.ts`                 | desktop-chromium | 08:16:55    | `30.53`       | 26 passed (9.3m)           |
| `e2e/a11y/axe.spec.ts`                 | desktop-webkit   | 08:26:12    | `18.49`       | 8 skipped 18 passed (9.1m) |

- The route specs were chosen with `grep` for the 8 changed routes and controls; `axe.spec.ts` visits all of them.
- These specs are unchanged on this branch, so every desktop-webkit skip is an existing one (for example
  `skipWithoutBlobStorage` in `body-photos.spec.ts`). No failure, flake or retry in any run.

### 7. Static checks: pass

- `npm run typecheck`: exit 0.
- `LINT_BASE=587fd104 npm run lint:changed`: exit 0, 11 changed files linted (scratch specs removed first).
- `npx prettier --check` on the 11 changed code and test files: all clean (`docs/` is in `.prettierignore`).
- Vitest for the 7 touched feature folders, `--maxWorkers=2`: 33 files, 356 tests passed. The note reports 19 files
  and 229 tests for the "7 touched feature folders"; the folder list it used is not given (nit 4).

### 8. Maintainability: minor 1

- None of the 7 new wrappers says why it exists (for example `PhotosPage.tsx:181`, `AddFoodPage.tsx:513`). Only the
  `NutritionDetail.tsx:67-71` wrapper carries the FIX-RO-LOOP comment. A later tidy-up that "removes a pointless
  div" would bring the loop back; the new spec would catch it for these 7 sites, but not for a new call site.
- `SegmentedControl` itself (`apps/web/src/ui/RadioGroup.tsx:289`) has no doc comment saying that its layout parent
  must not be a column that grows.
- **Recommendation (report only, nothing changed):** add a small named wrapper in `apps/web/src/ui/`, for example
  `SegmentedControlRow` (`<div className="flex flex-col">{children}</div>` with a doc comment pointing at
  FIX-RO-LOOP and SEGCTRL-RO), use it at the 8 sites, and add a doc line on `SegmentedControl`. A one-line comment per
  site is the smaller alternative. Do not move the wrapper into `SegmentedControl` itself: in `flex-wrap` toolbars
  (for example `VolumeDetail.tsx:141`, `ChartContainer.tsx:279`) a block wrapper would shrink to content and change
  the width the control measures.

### 9. Merge fit: pass

| Merge                                                          | Result             |
| -------------------------------------------------------------- | ------------------ |
| `d6af4722` + `origin/Kav1n/fix-onboarding-footer` (`d02b198c`) | clean (`aef31536`) |
| `d6af4722` + `origin/Kav1n/test-as177` (`a70514de`)            | clean (`3e6d32f4`) |
| `origin/Kav1n/sync-import-fail`                                | not on origin      |

- `fix-onboarding-footer` changes only onboarding files since its base `ffac5161`; `test-as177` changes
  `e2e/account-safety.spec.ts` and its note. Neither touches a file in this diff.
- The local branch `Kav1n/sync-import-fail` points at `587fd104`, so it adds nothing yet.
- The tree hashes differ from the note's because the note's runs predate its own commit `d6af4722`.

## Findings

**Minor 1: the 7 wrappers are anonymous.** See section 8 for evidence and the recommendation.

**Nit 1: the child-count assertion has no message.** `e2e/support/segmentedRo.ts:163`
`expect(result.layoutParentChildCount).toBe(1)` fails as a bare `Expected 1, Received 2`. A message naming the
control and `layoutParentClass` would make mutation (b)-style regressions easier to read.

**Nit 2: errors are page-wide, the label is per control.** `segmentedRo.ts:104-108` listens for every `window` error.
In mutation (a) the `Compare layout` test failed with `ResizeObserver loop errors for "Compare layout"` although the
loop came from the unwrapped `Pose` control. Asserting `watchedIsLayoutParent` and the child count before the error
list, or saying "on this page" in the message, would point at the right site.

**Nit 3: `image/jpeg` for a PNG buffer.** `e2e/segmented-ro.spec.ts:41`. Harmless; see section 3.

**Nit 4: Vitest count not reproducible from the note.** `docs/notes/SEGCTRL-RO.md:136` gives 19 files and 229 tests
for "7 touched feature folders" without the paths. This review's 7 folders give 33 files and 356 tests, all passing.

## Commands

All commands ran in `ui-directions` with the bash prefix from `AGENTS.md` and `E2E_PORT=4966`. Load is the 1-minute
average at start.

| Command                                                                 | Build    | Start (UTC) | Load    | Result                            |
| ----------------------------------------------------------------------- | -------- | ----------- | ------- | --------------------------------- |
| `git checkout 587fd104 -- apps/web/src` then `nice -n 10 npm run build` | 587fd104 | 07:50:54    | `49.65` | exit 0                            |
| `e2e/segmented-ro.spec.ts` on desktop-chromium, `--retries=0`           | 587fd104 | 07:52:17    | `29.88` | exit 1, 7 failed                  |
| `e2e/segmented-ro.spec.ts` on iphone-webkit, `--retries=0`              | 587fd104 | 07:52:47    | `30.55` | exit 1, 7 failed                  |
| `e2e/zz-segro-shots.spec.ts` on iphone-webkit, `--retries=0`            | 587fd104 | 07:53:24    | `34.10` | exit 0, 10 passed (1.3m)          |
| `e2e/zz-segro-shots.spec.ts` on desktop-chromium, `--retries=0`         | 587fd104 | 07:54:44    | `21.61` | exit 0, 10 passed (35.3s)         |
| `e2e/zz-segro-misc.spec.ts` on desktop-webkit, `--retries=0`            | 587fd104 | 07:55:21    | `16.63` | exit 1, 1 failed 1 passed (6.3s)  |
| mutations (a)+(b), then `nice -n 10 npm run build`                      | mutation | 07:55:45    | `15.15` | exit 0                            |
| `e2e/segmented-ro.spec.ts` on desktop-chromium, `--retries=0`           | mutation | 07:56:00    | `13.22` | exit 1, 4 failed 3 passed (16.2s) |
| `e2e/segmented-ro.spec.ts` on iphone-webkit, `--retries=0`              | mutation | 07:56:18    | `16.04` | exit 1, 4 failed 3 passed (21.2s) |
| `git checkout HEAD -- apps/web/src` then `nice -n 10 npm run build`     | d6af4722 | 07:56:49    | `16.14` | exit 0                            |
| `e2e/zz-segro-shots.spec.ts` on iphone-webkit, `--retries=0`            | d6af4722 | 07:58:05    | `25.98` | exit 0, 10 passed (1.5m)          |
| `e2e/zz-segro-shots.spec.ts` on desktop-chromium, `--retries=0`         | d6af4722 | 07:59:37    | `26.37` | exit 0, 10 passed (43.9s)         |
| `e2e/zz-segro-misc.spec.ts` on iphone-webkit, `--retries=0`             | d6af4722 | 08:03:18    | `40.06` | exit 1, 1 failed 1 passed (8.6s)  |
| `npx prettier --check` (11 changed code and test files)                 | —        | 07:57:10    | `14.23` | all clean                         |
| `nice -n 10 npm run typecheck`                                          | —        | 07:57:14    | `13.57` | exit 0                            |
| `nice -n 10 npx vitest run <7 feature folders> --maxWorkers=2`          | —        | 07:57:45    | `19.88` | 33 files, 356 passed              |
| `LINT_BASE=587fd104 nice -n 10 npm run lint:changed`                    | —        | 08:03:44    | `39.40` | exit 0, 11 files                  |
| `git merge-tree --write-tree` (3 targets, section 9)                    | —        | 07:53       | `30`    | 2 clean, 1 not on origin          |
| `node pix.js` (sharp, 24 pairs) and `cmp` of resize JSON                | —        | 08:03       | `40`    | 24 × 0 px; JSON identical         |

Scratch files (`e2e/zz-segro-shots.spec.ts`, `e2e/zz-segro-misc.spec.ts`, the mutation edits) were removed or
restored before the static checks and are not committed. Shots and resize JSON are under `.shots/segctrl-ro-review/`
(gitignored).

## Fix round re-check

**Verdict: FAIL** (0 blocking, 1 major, 0 minor, 1 nit). The one major finding fails the CI lint step and has a
one-line fix; every other check passes.

- Re-checked `origin/Kav1n/segctrl-ro` at `2fa3e1b2` (`750b19e3` refactor, `5a3ab643` tests, `2fa3e1b2` note)
  against the first review's `d6af4722` and base `587fd104`. The review branch merges it as `e3ce1270`.
- Reviewer: Antigravity (Orca task `task_db05b5ef97e3`), 2026-12-10 09:08–09:20 UTC, `ui-directions`, port 4966.
  No `heavy.sh` runs. Every Playwright run was one spec file and one project, `nice -n 10 dbus-run-session`,
  `--workers=1`. Load was 13–36 during browser runs, so all timings are report only.

### Findings

**Major 1 (new): the new unit test fails `npm run lint`.** `apps/web/src/ui/components.test.tsx:1307`
`void cb;` in the `CaptureRO` constructor raises `@typescript-eslint/no-meaningless-void-operator` ("void operator
is useless here; it should only discard a call's return value"). `LINT_BASE=587fd104 npm run lint:changed` exits 1
(13 files, 1 error), and so does `npx eslint apps/web/src/ui/components.test.tsx`. `npm run ci` runs
`npm run lint` (`eslint . --max-warnings 0`, `package.json:47`, `:53`), so the batch 19 gate would stop there. The
line came with `750b19e3`. The author's note says lint was deferred by the gate pause, and this is the check that
would have caught it.

- **Fix, verified in scratch and restored:** delete the constructor (`:1306-1308`). `CaptureRO` still type-checks as
  `typeof ResizeObserver`. With that change `eslint` exits 0 on the file, `npm run typecheck` exits 0, prettier is
  clean, and the `SegmentedControlRow` unit test passes.

**Nit 1 (new): the child-count assertion cannot be the failing one.** `e2e/support/segmentedRo.ts:163-167`. When
the layout parent has more than one child, the walk at `:77-80` stops at the layout parent itself, so
`watchedIsLayoutParent` is `true` (`:99`) and `:158-162` always fails first. A sibling injected into the `Diary view`
wrapper fails with `SegmentedControl "Diary view" should not observe the multi-child column directly
(layoutParent="flex flex-col")`. The new child-count message only appears when `:158-162` is removed in scratch (see
Nit 1 below). The message that does show names the control and the wrapper class, so the original nit is resolved
in practice. Report only: the redundant check can stay as a guard, or be dropped.

| First-review finding | Status | Evidence |
| --- | --- | --- |
| Minor 1, anonymous wrappers | Fixed | See "Minor 1" below |
| Nit 1, child-count message | Fixed (but see new Nit 1) | Message quoted below |
| Nit 2, page-wide errors named per control | Fixed | Structural assertions now run first (`segmentedRo.ts:158-167`); error message says "on this page" (`:170`) |
| Nit 3, `image/jpeg` for a PNG | Fixed | `segmented-ro.spec.ts:42-48` checks the PNG magic bytes; photo tests pass on both WebKit projects |
| Nit 4, Vitest folders not listed | Fixed | `SEGCTRL-RO.md:136` lists the 7 folders; my run of them matches (see Commands) |

### Minor 1: fixed

- `SegmentedControlRow` (`apps/web/src/ui/RadioGroup.tsx:530-532`) returns exactly
  `<div className="flex flex-col">{children}</div>`. `apps/web/src/ui/index.ts:13` has `export * from './RadioGroup'`,
  so `@/ui` exports it, and the unit test imports it through `./index`.
- JSDoc on `SegmentedControlRow` (`:521-529`) and on `SegmentedControl` (`:289-298`) name the WebKit error, the cause
  (the ResizeObserver watches the layout parent, which must not be a growing column) and FIX-RO-LOOP / SEGCTRL-RO.
  The `SegmentedControl` doc also says why the wrapper is not built in (`flex-wrap` toolbars). A later tidy-up
  would understand both.
- All 8 sites use it: `NutritionDetail.tsx:67`, `ExerciseDetail.tsx:352`, `PhotosPage.tsx:181`, `ComparePanel.tsx:95`,
  `FoodFields.tsx:159`, `DiarySettingsSection.tsx:253`, `TrainingSettingsSection.tsx:103`, `AddFoodPage.tsx:513`.
  Of the 22 `<SegmentedControl` uses in `apps/web/src`, none has a bare `<div className="flex flex-col">` as its
  direct parent. The other parents are `flex-wrap` rows, labelled `gap-1.5` field groups, `ChartContainer` and
  `MacroSummary`, none on the FIX-RO-LOOP ranked list.
- The unit test (`components.test.tsx:1302-1347`) is real. Scratch mutations of `SegmentedControlRow`, each restored
  with `git checkout`:

| Mutation of `SegmentedControlRow` | Result |
| --- | --- |
| None | 1 passed |
| Render a fragment `<>{children}</>` | Fails at `:1340`: `expected 'flex flex-col gap-5' to be 'flex flex-col'` |
| Add `<span aria-hidden="true" />` after `children` | Fails at `:1341`: `to have a length of 1 but got 2` |
| Class `flex flex-col gap-0` | Fails at `:1340`: `expected 'flex flex-col gap-0' to be 'flex flex-col'` |

### Nit 1: forcing the child-count check to fail

On the tip build (desktop-chromium), a scratch spec seeded `/settings/diary` and appended a `<span>` into the
`Diary view` wrapper before calling `expectSegmentedControlIsolatedFromColumn`:

- Real helper: fails at `:158-162` with `SegmentedControl "Diary view" should not observe the multi-child column
  directly (layoutParent="flex flex-col")`.
- Helper with `:158-162` removed in scratch: fails at `:163-167` with `SegmentedControl "Diary view" layoutParent
  ("flex flex-col") should wrap only the control`, `Expected: 1`, `Received: 2`. Restored with `git checkout`.

### The author's deferred checks

- **Mutation:** `ExerciseDetail.tsx:352`/`:359` `<SegmentedControlRow>` → `<>` and rebuilt. `segmented-ro.spec.ts`
  then fails only `ExerciseDetail: Chart metric` (`:115`) and passes the other 6 on iphone-webkit, desktop-webkit and
  desktop-chromium. The message is `SegmentedControl "Chart metric" should not observe the multi-child column
  directly (layoutParent="flex flex-col gap-3")`. On both WebKit projects the console guard also reports
  `Unexpected console errors or page errors` (the real RO loop). Restored, rebuilt, and iphone-webkit passed 7/7.
- **Static:** `npm run typecheck` exits 0. `npx prettier --check` on all 14 files in `587fd104..2fa3e1b2` is
  clean (`docs/` is in `.prettierignore`). `lint:changed` fails: Major 1.
- **Vitest**, the author's 8 folders with `--maxWorkers=2`: 32 files, 325 tests passed.
- **Specs** on one build of the tip: all pass (table below).

### Same layout

On the tip build at desktop-chromium 1440×900, a scratch spec read each control's layout parent (skipping the
`contents` div). For all 8 controls (`Chart metric`, `Pose`, `Compare layout`, `Entry mode`, `Diary view`,
`Effort tracking mode`, `Show`, `Days shown`) it is `div`, class exactly `flex flex-col`, 1 child, raw parent
`contents`. The outer columns are the same `flex flex-col gap-*` columns as before. This matches the author's
`16/16` DOM result, so no pixel comparison was needed.

### Merge fit

`git merge-tree --write-tree 2fa3e1b2 <ref>`:

| Ref | Tip | Result |
| --- | --- | --- |
| `refs/coord/batch18` | `587fd104` | clean, no shared files |
| `origin/Kav1n/fix-askai-shift` | `803d3e99` | clean; both change `AddFoodPage.tsx` (other hunks), merged file keeps `SegmentedControlRow` at `:514` |
| `origin/Kav1n/fix-onboarding-footer` | `9fad3199` | clean, no shared files |
| `origin/Kav1n/test-as177` | `cd1d2ba1` | clean, no shared files |
| `origin/Kav1n/sync-import-fail` | `3a14d96d` | clean, no shared files (newer than the note's `496eec7e`) |
| `origin/Kav1n/fix-search-stale` | — | not on origin |

### Scope

- `git diff --stat d6af4722 2fa3e1b2` lists 13 files: the 8 sites, `RadioGroup.tsx`, `components.test.tsx`,
  `e2e/segmented-ro.spec.ts`, `e2e/support/segmentedRo.ts` and the note. All are allowed. No console guard,
  `allowedConsoleErrors`, timeout, retry, worker cap or `playwright.config.ts` change.
- No added code line is over 120 characters, and the note's prose lines are all at most 120 characters. Only its
  table rows are longer.

### Commands (fix round re-check)

Bash prefix from `AGENTS.md`, `E2E_PORT=4966`. Load is the 1-minute average at start.

| Command | Start (UTC) | Load | Result |
| --- | --- | --- | --- |
| `git switch Kav1n/segctrl-ro-review`; `git merge --no-edit origin/Kav1n/segctrl-ro` | 09:08 | `9.25` | `e3ce1270`, clean |
| `nice -n 10 npm run build` (tip) | 09:08:18 | `10.43` | exit 0 |
| `segmented-ro.spec.ts` desktop-chromium | 09:08:39 | `12.92` | 7 passed (10.3s) |
| `segmented-ro.spec.ts` iphone-webkit | 09:08:51 | `14.29` | 7 passed (18.0s) |
| `segmented-ro.spec.ts` desktop-webkit | 09:09:10 | `18.91` | 7 passed (19.5s) |
| `progress-nutrition.spec.ts` desktop-chromium | 09:09:31 | `19.15` | 14 passed (32.4s) |
| `progress-nutrition.spec.ts` iphone-webkit | 09:10:05 | `23.01` | 14 passed (1.0m) |
| `progress-nutrition.spec.ts` desktop-webkit | 09:11:07 | `29.74` | 14 passed (57.9s) |
| `vitest run components.test.tsx -t "SegmentedControlRow renders"`, tip + 3 mutations | 09:08:50 | `14.29` | 1 passed; 3 × 1 failed |
| `nice -n 10 npx vitest run <8 folders> --maxWorkers=2` | 09:10:16 | `22.44` | 32 files, 325 passed |
| `nice -n 10 npx vitest run <7 folders> --maxWorkers=2` (nit 4) | 09:17:43 | `28.19` | 19 files, 229 passed (= note) |
| Scratch DOM spec, desktop-chromium 1440×900 | 09:12:13 | `33.96` | 8 passed, 8 × `div.flex flex-col`, 1 child |
| Scratch nit 1 spec, real helper / helper without `:158-162` | 09:12:26, 09:12:38 | `32.73`, `29.00` | 1 failed each, messages above |
| Mutation `ExerciseDetail.tsx` unwrap, `npm run build` | 09:12:59 | `26.54` | exit 0 |
| `segmented-ro.spec.ts` on mutation: iphone-webkit / desktop-webkit / desktop-chromium | 09:13:03 | `26.98`/`29.93`/`31.30` | 1 failed 6 passed each (`Chart metric`) |
| Restore, `npm run build`; `segmented-ro.spec.ts` iphone-webkit | 09:14:18, 09:14:32 | `36.08`, `35.39` | exit 0; 7 passed (22.7s) |
| `nice -n 10 npm run typecheck` | 09:14:56 | `38.41` | exit 0 |
| `LINT_BASE=587fd104 nice -n 10 npm run lint:changed` | 09:15:40 | `32.09` | exit 1, 13 files, 1 error (Major 1) |
| `npx prettier --check` (14 files of `587fd104..2fa3e1b2`) | 09:16:09 | `28.15` | clean |
| `npx eslint apps/web/src/ui/components.test.tsx` | 09:16:24 | `27.70` | exit 1, same error |
| Scratch fix (constructor removed): eslint, typecheck, prettier, unit test | 09:16:48 | `27.25` | 0; 0; clean; 1 passed (restored) |
| `git merge-tree --write-tree`, 5 refs | 09:10 | — | 5 clean, 1 ref missing |

Scratch specs (`e2e/zz-segro-dom.spec.ts`, `e2e/zz-segro-nit1.spec.ts`) and every mutation were removed or restored
before the static checks. Playwright output went to `/tmp/sr-tr-*`, which has since been deleted.

### Recommended follow-ups

1. Required: delete the `CaptureRO` constructor at `components.test.tsx:1306-1308` (Major 1), then run
   `LINT_BASE=587fd104 npm run lint:changed` and the `SegmentedControlRow` unit test. No other re-check is needed.
2. Optional: drop or keep the redundant child-count assertion in `segmentedRo.ts:163-167` (new Nit 1).
