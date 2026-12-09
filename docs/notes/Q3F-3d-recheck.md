# Q3F-3d Re-check — Fix Round Verification

- **Branch reviewed:** `Kav1n/q3f-3d-hub` (re-check branch `Kav1n/q3f-3d-recheck`)
- **Base commit (initial review tip):** `03a4deeb2ec25edcf6000aabc5557a96c9601f70`
- **Fix-round tip:** `91aabba842ea9bcdca1279df647f5510ae0f8bf1` (commits `4d4a1cb`, `5222f25`, `cd8bd2d`, `536466a`, `1c0a8e6`, `91aabba`)
- **Date:** 2026-12-09
- **Verdict:** **FAIL**
- **Counts:** `1 blocking, 0 major, 0 minor, 2 nit`

## Summary

Every substantive UI, accessibility, K68, and layout finding from the initial Q3F-3d review (`M-1`, `m-1`–`m-4`, `n-2`, `n-3`) is fixed cleanly, both break-and-revert checks fail on `03a4dee` and pass on `91aabba`, all 3 batch-15 merges (`q3f-1-shell`, `q3f-3b-routines`, `q3f-3a-logger`) are conflict-free with `TR-6` and `training-hub-layout` passing on Chromium and WebKit, and bundle/lint/Vitest/E2E checks pass. However, **`npm run typecheck` fails in `@castiron/web` with `TS2769`** at `apps/web/src/features/training/hub-history-q3f3d.test.tsx:270` (`exact: true` is not a valid Testing Library `ByRoleOptions` property), which blocks CI until that one-line test fix lands.

## Findings

### Blocking

1. **`B-1` — `npm run typecheck` fails with `TS2769` in `hub-history-q3f3d.test.tsx`**
   - **Location:** `apps/web/src/features/training/hub-history-q3f3d.test.tsx:270`
   - **Severity:** Blocking
   - **Why it matters:** `screen.getByRole('button', { name: 'Resume workout', exact: true })` passes Playwright's `exact` option to React Testing Library's `ByRoleOptions`, which has no `exact` property (`error TS2769: Object literal may only specify known properties, and 'exact' does not exist in type 'ByRoleOptions'`). `npm run typecheck` exits with code 1 in `@castiron/web`, blocking CI and batch-15 merge.
   - **Suggested fix:** Remove `exact: true` or use an anchored regex: `const resume = screen.getByRole('button', { name: /^Resume workout$/ });`.

### Nit

2. **`n-1` — Hand-off note misstates `640 px` tile layout as four in a row**
   - **Location:** `docs/notes/Q3F-3d.md:320,463`
   - **Severity:** Nit
   - **Why it matters:** At `640 px` with `p-4` (`32 px`), the tile container is `608 px = 38rem < 44rem`, so `@[44rem]:grid-cols-4` activates at `768 px` (`46rem`), not `640 px`. Both our DOM measurement (`TILES_100[640]: { cols: 2, tileW: 303, containerW: 608 }`) and the author's `.shots/Q3F-3d-fix/after/train__loaded-light__640.png` show `2×2` at `640 px` (which looks clean and keeps every label/meta on one line).
   - **Suggested fix:** Update lines 320 and 463 of `docs/notes/Q3F-3d.md` to say `640 px` is `2×2` (`38rem`) and `768 px` is four in a row (`46rem`).

3. **`n-2` — Desktop `lg:pr-[calc(380px+2.25rem)]` duplicates `Shell.tsx`'s `380px` floating bar width**
   - **Location:** `apps/web/src/features/training/exercises/CustomExerciseEditor.tsx:554` (mirrors `apps/web/src/app/Shell.tsx:604`)
   - **Severity:** Nit
   - **Why it matters:** Safe today against `Shell.tsx:604` (`lg:w-[380px]`, `lg:right-6`), with `12 px` clearance at `1024`/`1280 px` and `48 px` at `1440 px` on `/train/exercises/new`. Still hard-coded (already tracked by the author as a `--floating-w` token follow-up), and inside the narrower `760 px` edit column (`ExerciseDetailPage.tsx:55`), `416 px` of right padding causes `Archive exercise` + `Cancel` + `Save changes` to wrap onto two rows (still clear of the bar).
   - **Suggested fix:** Keep the author's `--floating-w` CSS token follow-up so `Shell.tsx:604` and `CustomExerciseEditor.tsx:554` cannot drift.

## Step 1 — Scope check (`03a4dee..91aabba`)

`git diff --stat 03a4dee 91aabba` lists **exactly the 10 expected files** (`+958 / -86`):

1. `apps/web/src/features/training/exercises/CustomExerciseEditor.tsx`
2. `apps/web/src/features/training/exercises/CustomExerciseEditor.test.tsx`
3. `apps/web/src/features/training/history/HistoryPage.tsx`
4. `apps/web/src/features/training/history/copy.ts`
5. `apps/web/src/features/training/history/workoutSummaries.ts`
6. `apps/web/src/features/training/hub/TrainHubPage.tsx`
7. `apps/web/src/features/training/hub-history-q3f3d.test.tsx`
8. `e2e/journeys/account-sync.spec.ts`
9. `e2e/training-hub-layout.spec.ts`
10. `docs/notes/Q3F-3d.md`

Zero changes to `ui/*`, `Shell.tsx`, `ActiveWorkoutBar.tsx`, `WorkoutLoggerPage.tsx`, `playwright.config.ts`, coordinator-owned docs, or any probe/log files.

## Step 2 — Review items (`2a`–`2g`)

- **2a (`M-1` container-query tiles & 2-column desktop hub):** Verified in `apps/web/src/features/training/hub/TrainHubPage.tsx:132-158` (`@container`, `grid-cols-1 @[18rem]:grid-cols-2 @[44rem]:grid-cols-4`, and `flex-wrap` with `flex-[1_1_6rem]`).
  - Measured in Chromium at 100% text (every label and meta confirmed 1 line, zero clipping/overflow by `e2e/training-hub-layout.spec.ts` on Chromium and WebKit):
    - `320 px`: `2 cols`, `147 px` tile (`containerW 296 px`)
    - `390 px`: `2 cols`, `182 px` tile (`containerW 366 px`)
    - `640 px`: `2 cols`, `303 px` tile (`containerW 608 px = 38rem`; see `n-1`)
    - `768 px`: `4 cols`, `183 px` tile (`containerW 736 px = 46rem`)
    - `1024 px`: `2 cols`, `177 px` tile (`containerW 356 px`)
    - `1440 px`: `2 cols`, `281 px` tile (`containerW 564 px`)
    - `1920 px`: `2 cols`, `281 px` tile (`containerW 564 px`)
  - At 200% text (`320` and `390 px`): drops to 1 column (`< 18rem`), zero clipping, zero overlap, zero mid-word splits (`training-hub-layout.spec.ts` passes on Chromium and WebKit).
  - *Is a two-column hub at `1024–1920 px` a good use of space?* Yes: because `--shell-max-w` caps the app shell at `1440 px`, the left hub column is `356–564 px` (`22–35rem`). A `2×2` tile block gives generous `177–281 px` tiles with single-line metas and balances visually alongside `Up next`, `My Routines`, and `Recent workouts` in the right column.
- **2b (`m-3` `Resume workout`):** Verified at `apps/web/src/features/training/hub/TrainHubPage.tsx:59-72`. `<Button variant="primary" size="lg">Resume workout</Button>` wired to `ctx.onResume(active.id)` is the first focusable control in the highlight card, sits ahead of `<GymSwitcher />` and ahead of the library tiles in Tab order, removes the `"Open it from the workout bar…"` text, and opens `/train/workout/${active.id}` (verified in `hub-history-q3f3d.test.tsx:270-292`, modulo `B-1` `exact: true` type error).
- **2c (Bar room):** Verified at `apps/web/src/features/training/hub/TrainHubPage.tsx:301`: `lg:pb-[calc(var(--workout-bar-h)+1rem)]` applies from `1024 px` only, while phones rely on Q3F-1's `--floating-room` (confirmed in Step 4).
- **2d (`m-1` editor actions, 380 px safety & WCAG 2.2 SC 2.4.11):**
  - *Phones with workout active:* `CustomExerciseEditor.tsx:264,554` uses `lg:sticky` only when `workoutActive` is true, so `Cancel` and `Create exercise` simply end the form and never ride under the bar mid-scroll (`training-hub-layout.spec.ts` passes on Chromium and WebKit).
  - *Desktop clearance (`1024`, `1280`, `1440 px`):* `lg:pr-[calc(380px+2.25rem)]` (`416 px`) matches `Shell.tsx:604` (`lg:w-[380px]`, `lg:right-6` = `24 px`) + `12 px` gap. Measured on `/train/exercises/new`:
    - `1024 px`: `barLeft 620`, `createRight 608`, **`gapToBar = 12 px`**, `wrappedTwoRows: false`
    - `1280 px`: `barLeft 876`, `createRight 864`, **`gapToBar = 12 px`**, `wrappedTwoRows: false`
    - `1440 px`: `barLeft 1036`, `createRight 988`, **`gapToBar = 48 px`**, `wrappedTwoRows: false`
    - Safe against `Shell.tsx:604`'s fixed `lg:w-[380px]` (see `n-2` for `--floating-w` token follow-up).
  - *WCAG 2.2 SC 2.4.11 (no workout active):* Tabbed through all 45 controls (text/select fields + all 34 muscle chips) on `/train/exercises/new` at `390×844` (WebKit) and `1440×900` (Chromium): **0 form fields or muscle chips were covered** by the sticky action bar (`SC2411_PHONE_NO_WORKOUT: []`; 0 chips overlapped on desktop). Note that `apps/web/src/` has no `scroll-padding-bottom`, so downward Tab relies on browser scroll-into-view defaults; adding `scroll-padding-bottom` on sticky-footer pages remains a sensible general polish for Shift+Tab / 200% zoom.
- **2e (`m-2` History):**
  - *Match count:* `HistoryPage.tsx:590-592` mounts one persistent `<p role="status" className="sr-only">{matchStatus}</p>` directly under `<PageHeader>`, outside the list/SplitPane; the visible count at `:265-270` has `aria-hidden="true"` so screen readers hear each update once (`"1 workout"`, `"0 workouts"`, empty without filters).
  - *Clear filters focus:* `clearFilters()` (`HistoryPage.tsx:91`) focuses `searchFieldRef.current?.querySelector('input')` from both `Clear filters` buttons (`:271,305`).
  - *URL month & program labels:* `programSelectOptions` / `monthSelectOptions` (`HistoryPage.tsx:149-176`) synthesize real labels (`"January 2025"` in date order, existing program name, `"No program"`, or `HISTORY_COPY.unknownProgram` `"Unknown program"`) and display the selects whenever a filter is set — never `"Select an option"`.
  - *Search field never remounts on no-match:* Verified at `HistoryPage.tsx:597-605`: `(completed?.length ?? 0) > 0` keeps `<SplitPane>` mounted with `secondary={previewPane ? ... : null}` instead of unmounting `<SplitPane>` when `previewPane` becomes `null`, keeping `<SearchInput>` mounted and focused across zero-match typing.
- **2f (`m-4` PR counts after delete & Undo + K68):** `workoutSummaries.ts:234-245` exports `refreshWorkoutSummaries()` calling `getDerived(...)`; `HistoryPage.tsx:211,219` invokes it after `deleteWorkoutAndSets` and inside its Undo callback. Confirmed zero `listAll('sets')` or full `sets` scans in `HistoryPage.tsx` (preview reads via `listByIndex('sets', 'workoutId', ...)` at `:196`).
- **2g (`n-2` & `n-3`):** `e2e/journeys/account-sync.spec.ts:233` selects `getByRole('button', { name: 'Resume', exact: true })` (passed 1/1). `CustomExerciseEditor.tsx:259,266-277` increments `errorSeq` via `fail(message)` on every invalid/failed submit (`:303,307,321,331,353,370`), so `useEffect([errorMessage, errorSeq])` scrolls `errorRef` into view on every invalid submit even when `errorMessage` repeats.

## Step 3 — Break-and-revert table

Each source file was reverted to `03a4dee` with the fix-round tests kept, verified failing, then restored to `91aabba` and verified passing (`git diff` empty at `91aabba842ea9bcdca1279df647f5510ae0f8bf1`).

| Reverted file | Test suite | Broken result (loadavg) | Restored result (loadavg) |
|---|---|---|---|
| `hub/TrainHubPage.tsx` (`03a4dee`, rebuilt) | `e2e/training-hub-layout.spec.ts` (`desktop-chromium`) | **2 failed / 4 passed (6)** — tiles 100% failed at 320 px (`Exercises`, `History` 1+2 lines); tiles 200% failed at 320 px (4 clipped) (`36.56`) | **6/6 passed** (`17.0s`, `45.98`) |
| `exercises/CustomExerciseEditor.tsx` (`03a4dee`) | `exercises/CustomExerciseEditor.test.tsx` (Vitest) | **2 failed / 5 passed (7)** — `[Q3F-3d m-1]` and `[Q3F-3d n-3]` (`scrollIntoView` called 1 vs 2) (`47.31`) | **7/7 passed** (`7.01s`, `46.58`) |

## Step 4 — Batch-15 merge check (`tmp/q3f3d-rc-b15`, deleted after check)

Merged cleanly (zero conflicts) onto `91aabba`: `origin/Kav1n/q3f-1-shell` (`3d17c4b`), `origin/Kav1n/q3f-3b-routines` (`f76b772`), and `origin/Kav1n/q3f-3a-logger` (`b6d6905`), then built and tested before switching back to `Kav1n/q3f-3d-recheck`, deleting `tmp/q3f3d-rc-b15`, and rebuilding `91aabba`.

- **Batch E2E results:**
  - `e2e/ui-refresh-training.spec.ts -g "TR-6"` (`desktop-chromium`): **14/14 passed** (`2.3m`, loadavg `40.22`)
  - `e2e/ui-refresh-training.spec.ts -g "TR-6"` (`iphone-webkit`): **11 passed, 3 skipped** (`4.5m`, loadavg `39.57`)
  - `e2e/training-hub-layout.spec.ts` (`desktop-chromium`): **6/6 passed** (`20.8s`, loadavg `65.63`)
  - `e2e/training-hub-layout.spec.ts` (`iphone-webkit`): **4 passed, 2 skipped** (`21.8s`, loadavg `64.14`)
- **Phone 390 px active-workout gap measurements (`iphone-webkit`, light theme):**

| Page & text scale | Our measured gap (author's) | `floatingRoom` / `mainPb` | `barTop` / target bottom |
|---|---|---|---|
| `/train` 100% | last Recent row **`48.8 px`** (`49 px`); Recent card **`35.8 px`** (`36 px`) | `62px` / `150px` | `718` / `669.2` (`682.2`) |
| `/train` 200% | last Recent row **`73.4 px`** (`73 px`); Recent card **`48.4 px`** (`48 px`) | `78px` / `166px` | `702` / `628.6` (`653.6`) |
| `/train/exercises/new` 100% (first scroll `t=0` & `t=100ms`) | **`-9.6 px`** (`-10 px`, under bar) | **`62px` / `88px`** | `718` / `727.6` |
| `/train/exercises/new` 100% (after `t=600ms` / settle) | **`+52.4 px`** (`52 px`) | `62px` / `150px` | `718` / `665.6` |
| `/train/exercises/new` 200% (first scroll `t=0` & `t=100ms`) | **`-25.6 px`** (under bar) | `0px` / `88px` | `702` / `727.6` |
| `/train/exercises/new` 200% (`t=600ms` → settle) | `+2.3 px` → **`+80.3 px`** (`80 px`) | `78px` / `88px` → `166px` | `702` / `699.7` → `621.7` |

- **Confirmation & root cause in `Shell.tsx`:**
  1. **36–80 px band — CONFIRMED.** `Shell.tsx:591` applies `pb-[calc(var(--tabbar-h)+var(--safe-bottom)+32px+var(--floating-room,0px))]` while `Shell.tsx:604` positions the floating bar at `bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+8px)]`, leaving `32px - 8px = 24px` of extra shell whitespace plus each page's own bottom padding (`12–28px` at 100%, `24–56px` at 200%).
  2. **First-visit editor `-9.6 px` (100%) / `-25.6 px` (200%) overlap — CONFIRMED AND REFINED.** It is caused by *both* `Shell.tsx:552-566`'s `ResizeObserver` updating `--floating-room` asynchronously after `ActiveWorkoutBar` mounts, *and* WebKit delaying propagation of `main.style.setProperty('--floating-room', '62px')` (`Shell.tsx:557`) into `main`'s own `padding-bottom: calc(... + var(--floating-room, 0px))` (`Shell.tsx:591`) for ~100–600 ms (`mainPb` stayed `88px` even while `floatingRoom` already read `62px` at `t=0` and `t=100ms`, updating to `150px` once a style flush / timer tick occurred by `t=600ms`).
  3. **Should either block batch 15?** **No.** The `36–80 px` band is harmless extra breathing room (nothing clipped), and the first-visit WebKit recalc window lasts `< 1 s` (already cleared before a human user finishes scrolling a 2,000+ px form) and lives in Q3F-1's `Shell.tsx`, not Q3F-3d. Both are clean post-batch-15 Q3F-1 polish items.

## Step 6 — Pictures checked (`.shots/Q3F-3d-fix/`)

Inspected `after/train__loaded-light__640.png`, `after/train__loaded-light__1920.png`, `after/train__active-top-light__390.png`, `after/train-history__unknown-month-light__390.png`, `after/train-exercises-new__active-text200-mid-light__390.png`, `b15/clearance.txt`, and `b15/{train__active-bottom-text100-light,train-exercises-new__active-bottom-text100-light,train-exercises-new__active-bottom-text100-dark,train-exercises-new__active-bottom-text200-light,train-exercises-new__active-text100-bottom-light}__390.png`. All match the author's claims (`Resume workout` leading the card, `"January 2025"` in Month select, single-line 2×2 tiles at 1440/1920, non-sticky editor footer clear at mid-scroll and full scroll in b15) except `docs/notes/Q3F-3d.md:320,463` claiming `640 px` shows four tiles in a row when `after/train__loaded-light__640.png` actually shows `2×2` (`n-1`).

## Step 5 — Commands run on `91aabba`

| Command | Loadavg (before) | Result | Notes |
|---|---|---|---|
| `nice -n 10 npm run build` | `27.87 18.22 9.60` | **PASS** | 4,300 modules, `dist/sw.js` (`1.95s` + `109ms`) |
| `npx prettier --check <10 changed files>` | `58.30 57.65 40.32` | **PASS** | All 10 files formatted |
| Added lines `> 120` chars (`03a4dee..91aabba`, code/tests) | — | **7 lines** | 4 Tailwind `className` lines (`CustomExerciseEditor.tsx:554` 289 chars, `TrainHubPage.tsx:135,141,145` 124/182/128 chars), 2 test titles (`CustomExerciseEditor.test.tsx:156` 128 chars, `e2e/training-hub-layout.spec.ts:306` 127 chars), 1 annotation string (`e2e/training-hub-layout.spec.ts:347` 127 chars) — matches repo Prettier/Tailwind convention |
| `nice -n 10 npm run typecheck` | `58.30 57.65 40.32` | **FAIL (exit 1)** | **`B-1`**: `apps/web/src/features/training/hub-history-q3f3d.test.tsx:270:73` `TS2769` (`exact` not in `ByRoleOptions`); `@castiron/server`, `@castiron/core`, `@castiron/data` passed |
| `npx tsc -p tsconfig.json && npx tsc -p e2e/tsconfig.json` | `46.86 54.96 40.77` | **PASS** | Root + `e2e` clean |
| `LINT_BASE=e338b67552da9c5afdbf7e0c22d371d478a41486 nice -n 10 npm run lint:changed` | `46.86 54.96 40.77` | **PASS** | 32 changed files, 0 errors/warnings |
| `npm run check:bundle` | `46.86 54.96 40.77` | **PASS** | `185.78 KB` gzip / `200.00 KB` (`14.22 KB` headroom) |
| `(cd apps/web && timeout 360 nice -n 10 npx vitest run --maxWorkers=2 src/features/training)` | `43.12 53.41 40.64` | **36/38 files PASS (342/343)** | Only pre-existing cwd-relative `b6b2-integration.test.tsx` & `share.test.ts` failed (`124.23s`) |
| `timeout 180 nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/features/training/progression/b6b2-integration.test.tsx apps/web/src/features/training/share/share.test.ts` (repo root) | `48.38 51.81 41.66` | **PASS (22/22)** | `11.12s` — all 38/38 training test files green |
| `e2e/training-library-gyms.spec.ts --project=desktop-chromium` | `43.31 50.35 41.44` | **PASS (6/6)** | `41.2s` (search p95 `38.6 ms`) |
| `e2e/journeys/account-sync.spec.ts --project=desktop-chromium` | `37.95 47.74 41.12` | **PASS (1/1)** | `28.0s` |
| `e2e/journeys/training-session.spec.ts --project=desktop-chromium` | `32.97 45.50 40.62` | **PASS (2/2)** | `26.0s` |
| `e2e/training-hub-layout.spec.ts --project=desktop-chromium` | `32.79 43.65 40.22` | **PASS (6/6)** | `14.8s` |
| `e2e/training-hub-layout.spec.ts --project=iphone-webkit` | `34.55 43.27 40.19` | **PASS (4 passed, 2 skipped)** | `16.2s` |
