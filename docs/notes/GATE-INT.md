# GATE-INT — Fix `e2e/perf/interactions.perf.ts` final-gate failure

## Outcome

Fixed `e2e/perf/interactions.perf.ts` (test-only) on branch `Kav1n/gate-int` (branched from
`origin/Kav1n/feat-fitness-nutrition-app` at `2474b84`). All three projects (`desktop-chromium`
1x + 4x CPU, `iphone-webkit`, and `desktop-webkit`) now pass cleanly through `scripts/heavy.sh`,
and all static checks (`prettier`, `typecheck`, `lint:changed`, line-length <= 120 chars) pass.

## Root Cause (Two Faults in Phase 2 `logRecentFood`)

1. **Wrong locator matched the diary's empty-section button on desktop split-pane.**
   On desktop (`/food/<today>/add?tab=recent`), the diary `<main>` precedes the Add Food
   `<aside>` (`complementary`) in DOM order. Batch 15b (`3f53eda`) added
   `aria-label="Log food to <section>"` to empty diary sections (`EntryList.tsx:344`). The
   unscoped locator `page.getByRole('button', { name: /^Log .+ to /i }).first()` matched
   `button "Log food to Lunch"` inside `region "Lunch"` instead of a recent-food `+` button.
   - Final-gate trace (`actions.txt:58-61`, `error-context.md:156-234`): clicking `.first()`
     activated `button "Log food to Lunch" [active]`, switching the Add Food panel to
     `heading "Add to Lunch"` with `tab "Search" [selected]`, logging nothing, and timing out
     after 5000 ms waiting for `[data-ui="toast"]`.
   - Local reproduction on unchanged `2474b84` (`desktop-chromium` 1x, load `2.12`) hit the exact
     same timeout at `interactions.perf.ts:396:53` with `button "Log food to Lunch" [active]` in
     `error-context.md`.

2. **Leftover undo toast could satisfy subsequent iterations (`1..19`).**
   Logging a food emits an 8 s undo toast (`Toast.tsx`, up to 3 stacked on desktop). The original
   loop never dismissed toasts between runs and only checked `[data-ui="toast"]` visibility, so
   run `0`'s toast immediately satisfied `waitFor({ state: 'visible' })` on runs `1..19` (cutting
   WebKit timing short to 2 rAFs and hiding failed logs).

## Files Changed

- `e2e/perf/interactions.perf.ts` (+56 / -14):
  - Added `countDiaryEntriesForDay(page, day)` reading non-deleted rows via IndexedDB
    `diaryEntries` index `day`.
  - **Phase 2 (`logRecentFood`):** asserted `tab "Recent"` inside `tablist "Ways to add food"`
    has `aria-selected="true"`; scoped `plusBtn` to
    `tabpanel "Recent"` -> `list "Recent foods"` -> `button /^Log .+ to /i` `.first()`.
  - Cleared any pre-existing toasts and asserted `0` toasts before the 20-run loop; after each
    run's `probe.finish()` (outside the timed window), asserted toast text matches
    `/^Added .+ to /i`, clicked `Dismiss notification`, and asserted `0` visible toasts before
    the next iteration. After the loop, asserted today's IndexedDB `diaryEntries` count grew by
    `RUNS` (`20`).
  - **Phase 3 (`switchTabs`):** scoped `navTrain` / `navToday` to visible app navigation
    `getByRole('navigation', { name: /^(Primary|Bottom) navigation$/ })`.
  - **Phase 4 (`openAddFood`):** reused `addFoodTabs` and asserted `expect(addFoodTabs).toBeHidden`
    after returning to `/today` (outside the timed window) so a stale tablist cannot satisfy run
    `i + 1`.
  - **Phase 5 (`openNumberPad`):** scoped `hideKeypad` inside `keypad`
    (`role="group", name="Set value keypad"`).
- `docs/notes/GATE-INT.md`: this hand-off note.

All invariants kept unchanged: `BUDGET_P95_MS = 100`, `RUNS = 20`, `IDB_POLL_INTERVAL_MS = 5`,
`createTimingProbe` and its timing method, all existing timeouts (none raised), test titles, JSON
output fields, and verdict logic.

## Audit of Other Phases & 4x CPU Test

- **Phase 1 (`tickSet` + IDB persist):** Locator is scoped to `[data-ui="set-row"]` `.first()`
  checkbox (1 per row). Loop alternates `wantChecked = i % 2 === 0` and verifies both DOM toggle
  and 2nd-connection IDB `completedAt` flip on each run; no leftover match possible. Clean.
- **Phase 2 (`logRecentFood`):** Unscoped `/^Log .+ to /i` matched diary `"Log food to Lunch"`,
  and 8 s undo toasts stayed visible across runs `1..19`. Fixed via tab/panel/list scoping,
  pre- and post-run toast verification + dismissal to 0, and IndexedDB `+20` entry count check.
- **Phase 3 (`switchTabs`):** `page.locator('nav')` could match secondary/breadcrumb navs.
  Tightened to visible `Primary|Bottom navigation`. Loop alternates `Today <-> Train` checking
  `h1` flip; no leftover match possible.
- **Phase 4 (`openAddFood`):** `main` button `/^Log food$/i` is unique (`NutritionCard` CTA).
  Return step checked `h1` `/Today/i` without verifying `addFoodTabs` unmounted; added
  `expect(addFoodTabs).toBeHidden` outside the timed window.
- **Phase 5 (`openNumberPad`):** Locator is scoped to `[data-ui="set-row"]` `.first()`
  `/weight/i` button. Loop clicks `Hide keypad` and waits for `keypad` `hidden` between runs;
  tightened `hideKeypad` scoping inside `keypad`.
- **4x CPU Chromium test:** Calls `runInteractionSuite` directly under CDP 4x throttle, so it
  inherits all Phase 1–5 fixes and guards. Verified via the `desktop-chromium` run.

## Verification & Proof

All runs executed on `apps/web/dist` built with fixture manifest (`npm run build`, exit 0). Perf
numbers below are from the fixture build and are **report-only** (not a strict dataset run).

### (a) Fail-before (unchanged spec on `2474b84`)

- Command:
  `nice -n 10 timeout 360 npx playwright test -c e2e/perf/playwright.perf.config.ts`
  `e2e/perf/interactions.perf.ts -g "at 1x CPU" --project=desktop-chromium --workers=1 --retries=0`
  `--trace=off --reporter=list`
- Load before: `2.12` -> **FAILED** (`EXIT=1`, 17.6 s) at `interactions.perf.ts:396:53`:
  `TimeoutError: locator.waitFor: Timeout 5000ms exceeded. waiting for locator('[data-ui="toast"]').first()`
- Captured `error-context.md` confirmed `button "Log food to Lunch" [active]` inside
  `region "Lunch"` and `heading "Add to Lunch"` / `tab "Search" [selected]`.

### (b) Break check (pointing `plusBtn` at diary button with new guards active)

- Temporarily replaced `plusBtn` with `page.getByRole('button', { name: /^Log food to /i }).first()`
  and ran 1x `desktop-chromium` (load `1.52`).
- Result: **FAILED** (`EXIT=1`, 15.6 s) at line 437 (`TimeoutError` waiting for `[data-ui="toast"]`
  with 0 pre-existing toasts and no diary entry added). Restored `plusBtn` immediately after.

### (c) Pass-after (all 3 projects via `scripts/heavy.sh`)

All commands run with `E2E_PORT=4964`:

1. `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=desktop-chromium`
   - Load before: `2.17` -> **2 passed** (`1x` in 31.6 s, `4x` in 1.5 m; total 2.1 m, `EXIT=0`).
2. `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=iphone-webkit`
   - Load before: `3.43` -> **1 passed, 1 skipped** (55.6 s, `EXIT=0`).
3. `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=desktop-webkit`
   - Load before: `7.57` -> **1 passed, 1 skipped** (1.3 m, `EXIT=0`).

Per-project metrics in ms (`p50 / p95`, fixture build, report-only):

| Metric | Chromium 1x (`2.14`) | Chromium 4x (`2.96`) | iPhone WebKit (`3.21`) | Desktop WebKit (`6.41`) |
| --- | --- | --- | --- | --- |
| `tickSet` (UI) | 24.0 / 32.0 | 16.0 / 40.0 | 75.0 / 829.0 | 103.0 / 856.0 |
| `tickSet` (IDB) | 16.7 / 1135.9 | 46.5 / 198.2 | 14.0 / 541.0 | 15.0 / 573.0 |
| `logRecentFood` | 40.0 / 56.0 | 104.0 / 128.0 | 132.0 / 150.0 | 332.0 / 371.0 |
| `switchTabs` | 40.0 / 40.0 | 96.0 / 112.0 | 217.0 / 258.0 | 238.0 / 283.0 |
| `openAddFood` | 56.0 / 56.0 | 144.0 / 160.0 | 168.0 / 195.0 | 355.0 / 551.0 |
| `openNumberPad` | 32.0 / 32.0 | 104.0 / 120.0 | 109.0 / 157.0 | 96.0 / 137.0 |

### (d) Static checks

- `npx prettier --check e2e/perf/interactions.perf.ts`: passed (exit 0).
- `npm run typecheck`: passed across all workspaces + root + `e2e/tsconfig.json` (exit 0).
- `LINT_BASE=origin/Kav1n/feat-fitness-nutrition-app npm run lint:changed`: passed on 1 changed
  file (exit 0).
- Added lines > 120 chars across `git diff origin/Kav1n/feat-fitness-nutrition-app` and
  `docs/notes/GATE-INT.md`: `0`.

## Open Issues / Observations

- `tickSet (IDB persist)` still shows occasional tail spikes (p95 1135.9 ms on Chromium 1x,
  541–573 ms on WebKit) and WebKit `logRecentFood` now reflects real write+toast time
  (p95 150 ms iPhone / 371 ms desktop WebKit) instead of the previous masked leftover-toast
  short-circuit. Per task scope, no app code was modified; strict perf evaluation runs separately
  against the full-dataset build in a quiet window.
