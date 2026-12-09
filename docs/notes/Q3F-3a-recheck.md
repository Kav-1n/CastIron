# Q3F-3a re-check — fix round verification (review F1–F6)

- **Verdict:** `PASS WITH NITS`
- **Counts:** **0 blocking, 0 major, 0 minor, 1 nit** (deferred F5 only; ready to merge into Batch 15)
- **Reviewed branch / commit:** `Kav1n/q3f-3a-logger` at `b6d6905a215f8e5c33d882d8fd745e5072c0dc9a` (3 commits on `7b31e64`: `382e708` F3/F4/F6, `5edc7ae` F1/F2, `b6d6905` hand-off note)
- **Previous review:** `Kav1n/q3f-3a-review` at `f7d57ef` (`docs/notes/Q3F-3a-review.md`, `FAIL` 1/0/2/3)
- **Re-check branch:** `Kav1n/q3f-3a-recheck`
- **Author / Reviewer:** Claude Opus (author) / Gemini (reviewer)
- **Date:** 2026-12-09

## Summary

Every blocking, minor, and resolved nit finding from the initial review (F1, F2, F3, F4, F6) is fixed cleanly, stays strictly within Q3F-3a's existing file scope, respects Kavin's UI rule (keeps 1-tap Finish, back links, and key action placements), passes break-and-revert, passes all static/unit/bundle checks (`185.67 KB` gzip, unchanged), and passes every required E2E suite on both `desktop-chromium` and `iphone-webkit` (`e2e/charts.spec.ts` 19/19, `e2e/training-logger.spec.ts` 15/15 chromium and 13/13 webkit, `e2e/ui-refresh-training.spec.ts` 24/24 webkit). Only the pre-existing nit **F5** (short-workout desktop finish-summary skeleton height) remains deferred as an acceptable post-release follow-up.

## Step 1 — State & scope check

- Working tree clean on `Kav1n/q3f-3a-recheck` branched at `b6d6905a215f8e5c33d882d8fd745e5072c0dc9a` (`HEAD === origin/Kav1n/q3f-3a-logger`).
- Disk space: 16 GB free on `/` (75% used; ≥ 10 GB).
- `git diff --name-only 7b31e64..b6d6905` shows exactly **6 files**:
  1. `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx`
  2. `apps/web/src/features/training/logger/setRow.css`
  3. `apps/web/src/features/training/logger/workoutNameField.css`
  4. `docs/notes/Q3F-3a.md`
  5. `e2e/charts.spec.ts`
  6. `e2e/training-logger.spec.ts`
- `comm -23` confirms all 6 are a strict subset of Q3F-3a's original file list (`c34b9f5...7b31e64`). Zero config, console-guard, coordinator-doc, `ui/`, or package changes.

## Remaining findings

### F5 (carried over, deferred) — `nit` — `apps/web/src/features/training/logger/FinishSummarySheet.tsx:370-374`

- **Issue:** The `!computed` placeholder uses `className="min-h-[100dvh] w-full"` inside `Sheet`'s `max-h-[90dvh]` scrollable body. For workouts whose rendered summary exceeds `90dvh`, CLS is `0.0000` at both 1440 and 390 px. For a very short workout (empty or 1 set with no PRs/comparison) on a tall desktop viewport (1440×900), the sheet opens at `90dvh` and shrinks once `computed` resolves.
- **Why it matters:** Minor visual settle only on empty/1-set desktop workouts during the brief async summary computation; zero impact on realistic multi-exercise workouts or mobile viewports.
- **Suggested fix:** Acceptable to defer until after release; as a post-release follow-up, share a modest `min-h` between skeleton and loaded summary body on desktop and measure with a 1-set workout at 1440×900.

## Soundness answers (2a–2f)

### 2a. F1 — `e2e/charts.spec.ts:218`

- **Exclusive core metrics match:** Confirmed. A grep of `<dd` / `role="definition"` across `apps/web/src/features/training/logger/FinishSummarySheet.tsx` and its rendered children shows only **three** `<dd>` elements inside the finish sheet: Duration (`:384`), Working sets (`:390`), and Volume (`:396`). Neither Personal records (`<li>` / `<span>`, `:524`), Strength Score, nor `SessionComparison` renders a `<dd>`.
- **Cannot false-pass on PR badge:** Because the `"Set vol 600 kg"` PR badge renders `<span className="whitespace-nowrap">600 kg</span>` (not `role="definition"`), `sheet.getByRole('definition').filter({ hasText: /^600\skg$/ })` can **only** match the core metrics Volume `<dd>` and would fail if Volume showed any other number while the badge showed `600 kg`.
- **Repeated `e2e/` grep:** `grep -rnE "getByText\([^)]*(kg|lb)" e2e/` confirms zero other exact-text or anchored-regex mass locators in `e2e/` can match the split PR badge twice.

### 2b. F2 — `e2e/training-logger.spec.ts:732-809`

- **Direct one-tap proof:** The new test `[TR-9] Q3-3-4 Finish stays one tap once every working set is logged` does **not** call `finishWorkout()`. It clicks `page.getByRole('button', { name: 'Finish', exact: true })` once (`:804`), awaits `page.getByRole('dialog', { name: 'Workout complete' })` (`:805`), and asserts `expect(page.getByRole('alertdialog')).toHaveCount(0)` (`:808`). Any finish guard opening causes the test to fail (confirmed by break-and-revert).
- **Seed validity & future default-row safety:** Seeding 3 stored working sets at `order: 1000, 2000, 3000` (`:763-780`) aligns with `DEFAULT_EMPTY_PREFILL_ROWS = 3` (`prefill.ts:57,136`), so `ExerciseSlotCard.tsx:418` (`storedOrders.has(entry.order)`) hides all 3 empty placeholders and renders a genuine 3-set workout (initially unchecked, then ticked via UI checkboxes at `:790-800`). If a later change adds a 4th default prefill row, line `:801` (`await expect(page.getByRole('checkbox', { name: /^Complete Set/ })).toHaveCount(0)`) fails immediately rather than silently passing.

### 2c. F3 — `apps/web/src/features/training/logger/setRow.css:354-357`

- **Stage 1 & Stage 3 untouched:** `git show 382e708 -- apps/web/src/features/training/logger/setRow.css` adds only `.set-row-prev-text { white-space: normal; }` inside Stage 2 (`@container set-list (max-width: 16.75rem)`). Stage 1 (`<= 20.25rem`, `:308-310`) and Stage 3 (`<= 13.75rem`, `:422-424`) are unchanged.
- **Row height & layout isolation:** In Stage 2 (`setRow.css:334-379`), row 1 holds Set / Weight / Reps / Check (`min-height: 44px` each) and row 2 holds `.set-row-prev` (`grid-column: 1 / span 2`) beside `.set-row-rir` (`grid-column: 3 / -1`). Measured at 530 px / 200% text (`listWidth: 448px`, `14rem`): when `10.25km · 1:05:30` wraps onto two lines, `.set-row-prev` grows vertically (`height: 64px`, `rowHeight: 122px`) with `scrollW: 220 <= clientW: 220` (`clipped: false`), while both RIR (`rirInside: true`) and the checkbox (`chkInside: true`) stay cleanly inside the row and row 1 keeps its ≥ 44 px target height.

### 2d. F4 — `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:281,762,772,1628-1630,1904`

- **`e.target` is always the Finish `<button>`:** Verified directly in the installed `node_modules/react-aria/dist/private/interactions/usePress.mjs:86,155,258`: `PressEvent` sets `this.target = originalEvent.currentTarget` (or `state.target` captured from `e.currentTarget` on keydown/pointerdown), which is always the `<button>` element `usePress` is bound to — never the inner `<Check>` `<svg>` or text node, across mouse, touch, keyboard, and virtual presses.
- **Focus return verified:** Keep training focus return is covered by `e2e/training-logger.spec.ts:713` (passed on both `desktop-chromium` and `iphone-webkit`), and Escape focus return was explicitly verified on both `desktop-chromium` and `iphone-webkit` during this re-check.

### 2e. F6 — `apps/web/src/features/training/logger/workoutNameField.css:25-31`

- Confirmed with `page.emulateMedia({ forcedColors: 'active' })` on the `long` profile at 390×844 (`.shots/Q3F-3a-recheck/f6-forced-colors-390.png`): computed styles on `.workout-name::after` report `content: "…"`, `backgroundColor: rgb(0, 0, 0)` (`Canvas`), `backgroundImage: none`, `paddingLeft: 4.5px` (`0.25em`). Visually, `"…"` sits cleanly on a solid `Canvas` backing with zero transparent overlap over line 2's text. (Cosmetic note: the `Canvas` backing sits 1 px across the bottom hairline border of the clamped textarea box, which does not impair legibility.)

### 2f. F5 — Deferred short-workout skeleton height

- **May wait until after release:** Confirmed reasonable. All realistic multi-exercise workouts (including the seeded Upper A profile) exceed `90dvh` and hold `0.0000` CLS at both 1440 and 390 px. The only case where `min-h-[100dvh]` shrinks on resolution is an empty or 1-set workout with no PRs or comparison on a tall desktop viewport, which is a minor visual settle with no functional or accessibility impact.

## Break-and-revert tallies

Each fix was undone individually, verified to fail, then restored and verified to pass (leaving the tree at `b6d6905` with empty `git diff` and a clean production rebuild):

| Item | Undone change | Verification run (`desktop-chromium`) | Broken result | Restored result | Detail |
|---|---|---|---|---|---|
| **F1** | `e2e/charts.spec.ts:218`: restored `getByText('600 kg', { exact: true })` | `e2e/charts.spec.ts --grep "hides session comparison"` | **2 failed, 0 passed (2)** (load 36.22) | **2 passed, 0 failed (2)** (load 37.14) | Strict-mode violation: resolved to `<dd>600 kg</dd>` + `<span class="whitespace-nowrap">600 kg</span>` |
| **F2** | `WorkoutLoggerPage.tsx:771`: `done < total` → `done <= total` (rebuilt) | `e2e/training-logger.spec.ts --grep "one tap"` | **1 failed, 0 passed (1)** (load 40.62) | **1 passed, 0 failed (1)** (load 37.65) | `Workout complete` dialog not found (guard opened instead) |
| **F3** | `setRow.css:354-357`: removed Stage 2 `.set-row-prev-text { white-space: normal; }` (rebuilt) | Stage 2 capture at 530 px / 200% (`10.25km · 1:05:30`) | **Clipped** (`scrollW 240 > clientW 220`, `height 32px`, load 29.17) | **0 clipped** (`scrollW 220 == clientW 220`, wrapped to `64px`, `rirInside: true`, `chkInside: true`, load 29.72) | Verified visually in `.shots/Q3F-3a-recheck/f3-before__530-200.png` vs `f3-after__530-200.png` and `.shots/Q3F-3a-fix/pair__f3-stage2__530-200.jpg` |

## Pictures checked

- **Author's fix capture:** `.shots/Q3F-3a-fix/pair__f3-stage2__530-200.jpg` — clearly shows `10.25km · 1:05:3` clipped before (left) and cleanly wrapped to `10.25km ·` / `1:05:30` after (right) with RIR and check column undisturbed.
- **Reviewer's captures (`.shots/Q3F-3a-recheck/`):**
  - `f3-before__530-200.png` & `f3-after__530-200.png`: Stage 2 break-and-revert captures at 530 px / 200% text (paired with DOM scrollWidth/clientWidth metrics confirming 240 → 220 px).
  - `logger-390-200-dark.png`, `logger-390-200-light.png`, `logger-320-200-dark.png`, `logger-320-200-light.png`: Logger at 390 px and 320 px with 200% text in both dark and light themes — `0` px horizontal overflow across all four, unbroken KPI values (`24:03`–`24:07`, `1,312.5 kg`, `3 / 14`), visible back link and Finish button.
  - `f6-forced-colors-390.png`: Forced-colors active at 390 px on `long` profile — `"Upper body volume / block with superse ..."` shows `"…"` on a solid black `Canvas` backing with no text overlap.
- Compared against prior review crops in `.shots/Q3F-3a-review/` (`before_lat_390.png`, `after_lat_390.png`, `after_text200_rows_390.png`, `after_text200_rows_320.png`) — no regressions.

## Commands and results

Environment prefix for every bash session:
`source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4963`

| Command | Load before (1m / 5m / 15m) | Result |
|---|---|---|
| `df -h / /home` | 55.01 / 63.61 / 61.39 | 16 GB free (75% used; ≥ 10 GB) |
| `git fetch origin && git switch -c Kav1n/q3f-3a-recheck b6d6905a215f8e5c33d882d8fd745e5072c0dc9a` | 55.01 / 63.61 / 61.39 | Exit 0 (`HEAD === origin/Kav1n/q3f-3a-logger`) |
| `npm run build` | — | Exit 0 (web 3.29s, SW 116ms, 326 precache entries) |
| `npx prettier --check` (5 changed code & test files) | — | Exit 0 (all matched files clean) |
| Line-length check (`> 120` chars) on 5 changed files | — | 0 new lines > 120 chars in `7b31e64..b6d6905` (pre-existing Tailwind `className`s / test names only) |
| `npm run typecheck` | — | Exit 0 (all workspaces + root + `e2e/tsconfig.json`) |
| `npx tsc -p e2e/tsconfig.json --noEmit` | — | Exit 0 |
| `LINT_BASE=7b31e64017d4c507204f1328061682a0aec788f7 npm run lint:changed` | — | Exit 0 (clean) |
| `cd apps/web && npx vitest run --maxWorkers=2 src/features/training/logger` | 50.09 / 60.38 / 60.42 | Exit 0 (**5 files passed, 17 tests passed**, 13.53s) |
| `npm run check:bundle` | — | Exit 0 (`TOTAL raw 550.93 KB \| gzip 185.67 KB`, PASS, 14.33 KB headroom) |
| `timeout 600 nice -n 10 npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | 56.94 / 60.73 / 60.55 | Exit 0 (**15 passed, 1 skipped**, 2.7m; K40 CLS `0.0000` / `0.0000`; 1-tap persistence 48.3 ms) |
| `timeout 900 nice -n 10 npx playwright test e2e/training-logger.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | 56.82 / 60.72 / 60.70 | Exit 0 (**13 passed, 3 skipped**, 6.6m; 1-tap persistence 75.0 ms) |
| `timeout 600 nice -n 10 npx playwright test e2e/charts.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | 47.50 / 54.16 / 57.68 | Exit 0 (**19 passed**, 2.9m) |
| `timeout 1200 nice -n 10 npx playwright test e2e/ui-refresh-training.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | 49.68 / 52.78 / 56.55 | Exit 0 (**24 passed, 3 skipped**, 9.1m) |
| F1 break-and-revert (`e2e/charts.spec.ts --grep "hides session comparison"`, `desktop-chromium`) | 36.22 / 37.14 | Broken: exit 1 (2 failed, strict mode); Restored: exit 0 (2 passed) |
| F2 break-and-revert (`e2e/training-logger.spec.ts --grep "one tap"`, `desktop-chromium`) | 40.62 / 37.65 | Broken: exit 1 (1 failed); Restored: exit 0 (1 passed) |
| F3 break-and-revert + captures (`530 px / 200%`, `390/320 px 200% dark & light`, `F6 forced-colors`, `F4 Escape` on chromium & iphone-webkit) | 29.17 / 29.72 / 24.06 / 26.19 | F3 broken: clipped (`240 > 220`); F3 restored: 0 clipped (`220 == 220`); 390/320 200% light & dark: 0 overflow; F6 forced-colors: `Canvas` backing confirmed; F4 Escape focus return: passed on both `desktop-chromium` and `iphone-webkit` |
| Cleanup (`rm -f e2e/_recheck-shots.spec.ts && rm -rf test-results`) | — | Exit 0 (clean tree at `b6d6905`, no `/tmp` copies created) |
