# Q3F-3c Fix Round 2 Check (`3557d98`)

- **Branch reviewed:** `origin/Kav1n/q3f-3c-progress` at `3557d980abdf74928c2e421a04dd062bb08bf132` (5 commits on `2bbb5168ebb72a096468d6974155bf191114d9b1`)
- **Review branch:** `Kav1n/q3f-3c-fix2-check` (worktree `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs-review`, port `4961`)
- **Verdict:** **PASS**
- **Counts:** `0 blocking`, `0 major`, `0 minor`, `0 nit` *(batch-16 deferred nits `r3` and `r5` remain tracked in `docs/notes/Q3F-3c.md` Follow-ups and are out of scope for this round)*

---

## 1. Scope & Hygiene

`git diff --stat 2bbb5168ebb72a096468d6974155bf191114d9b1 3557d980abdf74928c2e421a04dd062bb08bf132` lists 10 files (`431 insertions(+), 57 deletions(-)`), all strictly inside scope:
- `apps/web/src/features/progress/chrome.tsx`
- `apps/web/src/features/progress/copy.ts`
- `apps/web/src/features/progress/nutrition/trendData.ts` & `trendData.test.ts`
- `apps/web/src/features/progress/nutrition/NutritionDetail.tsx` & `NutritionDetail.test.tsx`
- `apps/web/src/features/progress/overview/NutritionCard.tsx` & `OverviewPage.test.tsx`
- `e2e/progress-overview.spec.ts`
- `docs/notes/Q3F-3c.md`

Nothing else was touched. Prettier passes on all 10 files, 0 added lines exceed 120 characters, `npm run typecheck` passes, `LINT_BASE=2bbb5168ebb72a096468d6974155bf191114d9b1 npm run lint:changed` passes (9 code/test files), `npm run check:bundle` passes at **185.63 KB gzip** (`14.37 KB` headroom), and Vitest passes (`25 files, 216/216 tests`).

---

## 2. Findings

None (`0 blocking`, `0 major`, `0 minor`, `0 nit`).

*(Diagnostic note from Step 6 batch-15 check, unrelated to Q3F-3c: `e2e/muscle-colours.spec.ts:327` fails on `refs/coord/batch15-candidate` (`2b4a3d2`) at step 5 — `WorkoutLogger` Finish summary — because clicking `Finish` with 34 undone sets opens the `"Finish with 34 sets undone?"` confirmation `alertdialog` instead of immediately opening the `[role="dialog"]` summary sheet. All Progress and Calendar checks in `muscle-colours.spec.ts`, including step 2c on the auto-merged `CalendarCard.tsx`, pass.)*

---

## 3. Soundness Answers (2a–2d)

### 2a. r1 — Shared `trendWindow` rule (`trendData.ts:93-108`, `NutritionCard.tsx:38-80`, `NutritionDetail.tsx:109-173`)
- **Single source of truth:** `grep` across `apps/web/src/features/progress/` confirms `trendWindow(days, today, windowDays)` (`apps/web/src/features/progress/nutrition/trendData.ts:93-108`) is the only place checking `d.completeness.manual !== true`. Both `NutritionDetail.tsx:109` and `NutritionCard.tsx:38` call it.
- **Measured live results across all cases (`desktop-chromium`):**
  1. **Seeded Q3 profile:**
     - Overview card: `"6 of 6 days logged · protein 161 g per day"` + `"Today counts once you mark its diary complete."`
     - `/progress/nutrition?range=7`: `"6 of 6 days logged"`, `Protein 161 g`, `Energy 1,951 kcal`, leave-out line directly below.
     - `/progress/nutrition?range=30`: `"29 of 29 days logged"`, `Protein 161 g`, `Energy 1,952 kcal`, leave-out line directly below.
  2. **6 full days (`2,000 kcal`, `120 g` protein) + 1 unfinished light today (`600 kcal`, `30 g` protein):**
     - **Unfinished today:** Overview card reads `"6 of 6 days logged · protein 120 g per day"` + `"Today counts once you mark its diary complete."`; `/progress/nutrition?range=7` reads `"6 of 6 days logged"`, `2,000 kcal`, `120 g` protein; `/progress/nutrition?range=30` reads `"6 of 29 days logged"`, `2,000 kcal`, `120 g` protein.
     - **After marking today complete (`dayStatus.complete = true`):** Overview card reads `"7 of 7 days logged · protein 107 g per day"` (`overview-nutrition-today` count = `0`); `/progress/nutrition?range=7` reads `"7 of 7 days logged"`, `1,800 kcal`, `107 g` protein (`nutrition-today-left-out` count = `0`); `/progress/nutrition?range=30` reads `"7 of 30 days logged"`, `1,800 kcal`, `107 g` protein. Complete agreement on 7D and 30D.
  3. **2 finished days + 1 unfinished today:**
     - Overview card: `"Log at least 3 days of food to see nutrition trends"` + `"Today counts once you mark its diary complete."`
     - `/progress/nutrition`: `"Not enough food logged yet"` with `"Today counts once you mark its diary complete."` (`nutrition-today-counts`) above `"Open the food diary"`.
  4. **2 finished days + no food today:**
     - Overview card: `"Log at least 3 days of food to see nutrition trends"`, `overview-nutrition-today` count = `0`.
     - `/progress/nutrition`: `"Not enough food logged yet"`, `nutrition-today-counts` count = `0`.

### 2b. r4 — Leave-out line placement & empty-state hint (`NutritionDetail.tsx:128-137, 166-173`)
- Verified via DOM inspection (`nutrition-days-logged.nextElementSibling.dataset.testid === "nutrition-today-left-out"`) and unit test (`NutritionDetail.test.tsx:152-159`): the leave-out line sits directly under `"N of M days logged"`.
- Verified live and in unit tests: `nutrition-today-counts` (`"Today counts once you mark its diary complete."`) renders in the `EmptyState` when and only when `todayLeftOut === true`, and disappears when today has no entries or is marked complete.

### 2c. r2 — Keyboard Tab / Shift+Tab, late resize, pointer click, console cleanliness (`chrome.tsx:96-174`)
- **390 px, 100% text — Tab forward & Shift+Tab back (all gaps >= 2 px except WebKit subpixel `1.8 px` on last item `Targets`, within `0.5 px` tolerance; all rings whole):**
  - `desktop-chromium` forward: Overview (`leftGap: 2, rightGap: 276`), Strength Score (`90, 151`), Volume & Freshness (`48, 161`), Nutrition (`205, 77`), Targets (`289, 2`). Back: Nutrition (`205, 77`), Volume & Freshness (`48, 161`), Strength Score (`2, 239`), Overview (`2, 276`).
  - `iphone-webkit` forward: Overview (`2, 275.9`), Strength Score (`90.1, 151.8`), Volume & Freshness (`49.2, 161.8`), Nutrition (`204.2, 76.8`), Targets (`289.2, 1.8`). Back: Nutrition (`204.2, 76.8`), Volume & Freshness (`49.2, 161.8`), Strength Score (`2.1, 239.8`), Overview (`2, 275.9`).
- **390 px, 200% text — Tab forward & Shift+Tab back (all gaps >= 3.7 px on both engines):**
  - `desktop-chromium` forward: Overview (`4, 161`), Strength Score (`4, 89`), Volume & Freshness (`4, 28`), Nutrition (`16, 154`), Targets (`188, 4`). Back: Nutrition (`16, 154`), Volume & Freshness (`4, 28`), Strength Score (`4, 89`), Overview (`4, 161`).
  - `iphone-webkit` forward: Overview (`4, 161.8`), Strength Score (`4.2, 89.5`), Volume & Freshness (`4.5, 27.7`), Nutrition (`18.3, 153.6`), Targets (`188.4, 3.7`). Back: Nutrition (`18.3, 153.6`), Volume & Freshness (`4.5, 27.7`), Strength Score (`4.2, 89.5`), Overview (`4, 161.8`).
- **Late resize while Strength Score has focus (`200% → 100% → 200%`, then `390 → 320 px`):**
  - `desktop-chromium`: `after100` (`leftGap: 2, rightGap: 239`), `afterBack200` (`4, 89`), `after320` (`4, 19`).
  - `iphone-webkit`: `after100` (`2.1, 239.8`), `afterBack200` (`4.2, 89.5`), `after320` (`4.2, 19.5`).
- **Pointer click on half-hidden link (`Volume & Freshness` on `/progress` at 390 px 100%):**
  - `revealFocused` skips non-`:focus-visible` pointer focus (`chrome.tsx:122-128`), so clicking the visible half of `Volume & Freshness` does not jump the target away, navigates to `/progress/volume`, and reveals the newly active tab whole (`desktop-chromium`: `leftGap: 48, rightGap: 161`; `iphone-webkit`: `49.2, 161.8`).
- **Console/page errors:** `[]` on both `desktop-chromium` and `iphone-webkit` (no `ResizeObserver loop` or other errors).

### 2d. New test quality
- All new unit tests (`trendData.test.ts:50-87`, `NutritionDetail.test.tsx:138-159`, `OverviewPage.test.tsx`) and the new E2E test (`e2e/progress-overview.spec.ts:309-363`) assert observable behaviour (computed window spans, rendered copy/DOM sibling order, focus bounding boxes + 2 px ring), use `expect.poll` and locator waits with zero fixed sleeps, and fail when the corresponding fixes are reverted (Step 3).

---

## 4. Break-and-Revert Tallies (Step 3)

Both checks ran once each, leaving the working tree clean at `3557d98` (`git diff` = `0` bytes) and rebuilt afterwards:

1. **r2 (`chrome.tsx` reverted to `2bbb516`, rebuilt):**
   - Break (`iphone-webkit`, `--grep "reached with Tab"`, loadavg `15.27`): **FAIL** (`11.5s`) at `e2e/progress-overview.spec.ts:360` — `Volume & Freshness at 390 px, 100% text`: expected `"whole"`, received `"link 228.2..379.2 in row 14.0..376.0"`.
   - Restore (`git diff` 0 bytes, rebuilt, loadavg `15.48`): **PASS** (`4.0s`, `1 passed`).
2. **r1 (`NutritionCard.tsx` reverted to `2bbb516`):**
   - Break Vitest (`OverviewPage.test.tsx`, loadavg `17.75`): **FAIL** (`3 failed | 16 passed (19)`, `50.88s`).
   - Break E2E (`desktop-chromium`, `--grep "the overview cards"`, rebuilt, loadavg `16.10`): **FAIL** (`2 failed`) — both viewports expected `"6 of 6 days logged"` and received `"7 of ..."`.
   - Restore (`git diff` 0 bytes, rebuilt): Vitest **PASS** (`19/19 passed`, `8.03s`); E2E **PASS** (`2 passed`, `13.1s`, loadavg `15.17`).

---

## 5. Batch-15 Fit (Step 6)

- Created temporary local branch `tmp/batch15-q3f3c-fit` from `refs/coord/batch15-candidate` (`2b4a3d2fb4544fd56fa576d12577a73262d4abb3`).
- `git merge --no-ff origin/Kav1n/q3f-3c-progress`: **0 conflicts** (`Auto-merging apps/web/src/features/progress/overview/CalendarCard.tsx`; verified merged `CalendarCard.tsx:133-173` keeps both Q3F-3c's weekday/first-week labels and MM-1's `--calendar-day-active`/`--calendar-day-empty` tokens cleanly).
- `npm run build`: **PASS**.
- E2E on merged build:
  - `e2e/progress-overview.spec.ts` (`desktop-chromium`, loadavg `33.71`): **PASS** (`13/13`, `54.6s`).
  - `e2e/progress-nutrition.spec.ts` (`desktop-chromium`, loadavg `29.65`): **PASS** (`13/13`, `32.7s`).
  - `e2e/muscle-colours.spec.ts` (`desktop-chromium`, loadavg `30.74`): `1 passed, 2 failed` (`1.1m`) — test 3 (`320 px 200%` colour keys) passed; tests 1–2 (light/dark) passed steps 1, 2, 2b, **2c (Progress overview calendar)**, 3, and 4, and failed only at step 5 (`e2e/muscle-colours.spec.ts:327`, `WorkoutLogger` Finish summary) because clicking `Finish` with 34 undone sets opens the `"Finish with 34 sets undone?"` confirmation `alertdialog` already present in `2b4a3d2` (unrelated to Q3F-3c).
  - `e2e/progress-overview.spec.ts` (`iphone-webkit`, loadavg `24.91`): **PASS** (`13/13`, `55.5s`).
- Deleted `tmp/batch15-q3f3c-fit` and switched back to `Kav1n/q3f-3c-fix2-check` (`3557d98`).

---

## 6. Pictures Comparison (Step 7)

- **Author PNGs inspected** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs/.shots/Q3F-3c-fix2/`, all 12 PNGs read):
  - Every `before__`/`after__` pair matches the note's claims with nothing broken: 6+1 overview card shifts from `"7 of 7 · 107 g"` to `"6 of 6 · 120 g"` + `"Today counts…"`; 6+1 7D nutrition moves the leave-out line directly under `"6 of 6 days logged"`; 2+1 overview card shifts from `"3 of 7 · 90 g"` to the empty copy + `"Today counts…"`; 2+1 nutrition empty state adds `"Today counts…"` above `"Open the food diary"`; Tab-focused `"Strength Score"` shifts from clipped `"Strength S"` to wholly visible with its 2 px lavender ring; Tab-focused `"Targets"` remains whole in both.
- **Independent review captures** (`.shots/Q3F-3c-fix2-check/`, 6 PNGs):
  - `overview-nutrition-6plus1__{light,dark}__390.png` & `nutrition-6plus1-7d__{light,dark}__390.png`: clear contrast in both light and dark, exact `"6 of 6 days logged"` / `120 g` agreement, leave-out line directly below days-logged.
  - `nav-focus-strength__200pct-light__390.png` (`iphone-webkit`): Tab-focused `"Strength Score"` and its full 2 px lavender ring sit cleanly inside the row at 200% text.
  - `overview__loaded-light__1440.png` (`desktop-chromium`): 3-column summary row (`Strength Score`, `Weekly volume`, `Nutrition, last 7 days` showing `"6 of 6 days logged · protein 161 g per day"` + `"Today counts…"`), full-width `Body trends`, `Readiness & volume`, and `Last 12 weeks` calendar + 5 PRs.

---

## 7. Commands Run

| Command | Load avg (1m) | Result |
|---|---:|---|
| `npm run build` (initial at `3557d98`) | — | PASS (`2.22s`, SW `83ms`, 326 precache entries) |
| `npx prettier --check <10 changed files>` | — | PASS |
| Added lines > 120 chars check (10 changed files) | — | PASS (0 lines > 120 chars) |
| `set -o pipefail; npm run typecheck` | — | PASS (all workspaces + `e2e/tsconfig.json`) |
| `LINT_BASE=2bbb5168ebb72a096468d6974155bf191114d9b1 npm run lint:changed` | — | PASS (9 changed code/test files, 0 errors/warnings) |
| `npm run check:bundle` | — | PASS (`raw 550.72 KB \| gzip 185.63 KB`, `14.37 KB` headroom) |
| `cd apps/web && nice -n 10 timeout 300 npx vitest run --maxWorkers=2 src/features/progress` | `18.97` | PASS (`25 files, 216/216 tests`, `33.58s`) |
| Scratch 2a/2b/2c probe + captures (`desktop-chromium` + Case 2 rerun) | `14.58` / `20.67` | PASS (all assertions passed; scratch deleted) |
| Scratch 2c probe + capture (`iphone-webkit`) | `18.64` | PASS (`1 passed`, `12.4s`; scratch deleted) |
| Break-and-revert r2 (`progress-overview`, `iphone-webkit`, reverted → restored) | `15.27` / `15.48` | Break: FAIL (`link 228.2..379.2 in row 14.0..376.0`); Restore: `1 passed (4.0s)` |
| Break-and-revert r1 (`OverviewPage.test.tsx` + `progress-overview`, reverted → restored) | `17.75` / `16.10` / `15.17` | Break: Vitest `3 failed \| 16 passed`, E2E `2 failed`; Restore: Vitest `19/19`, E2E `2/2` |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-overview.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `14.41` | PASS (`13 passed`, `52.2s`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-overview.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `20.88` | PASS (`13 passed`, `3.4m`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-nutrition.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `53.40` | PASS (`13 passed`, `39.3s`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-nutrition.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `41.51` | PASS (`13 passed`, `1.1m`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-exercise.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `42.73` | PASS (`7 passed`, `26.7s`) |
| Batch-15 merge (`2b4a3d2` + `3557d98`): `progress-overview` (`desktop-chromium`) | `33.71` | PASS (`13 passed`, `54.6s`) |
| Batch-15 merge: `progress-nutrition` (`desktop-chromium`) | `29.65` | PASS (`13 passed`, `32.7s`) |
| Batch-15 merge: `muscle-colours` (`desktop-chromium`) | `30.74` | `1 passed, 2 failed` (all Progress/Calendar checks pass; fails only on unrelated `2b4a3d2` Finish confirmation `alertdialog` at step 5) |
| Batch-15 merge: `progress-overview` (`iphone-webkit`) | `24.91` | PASS (`13 passed`, `55.5s`) |

---

## 8. Cleanup & Tree State

- Deleted `tmp/batch15-q3f3c-fit`, `test-results/`, and temporary scratch Playwright scripts.
- Kept `.shots/Q3F-3c-fix2-check/` and all existing `.shots/` folders and branches.
- No app or test files modified; commit contains only `docs/notes/Q3F-3c-fix2-check.md` on `Kav1n/q3f-3c-fix2-check`.
