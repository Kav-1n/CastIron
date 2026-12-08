# UI-refresh Part A — Follow-up 1 (`A-f1`)

- **Branch:** `Kav1n/ui-refresh-a-f1` (branched from local `Kav1n/ui-refresh-a-merge` at `708c6ae`; `Kav1n/ui-refresh-a`
  left untouched at `0dd16f4`)
- **Date:** 2026-12-08

## Outcome

All five required items (`N12`, `N13`, `N11`, `N14`, and Batch 11's `e2e/charts.spec.ts:532` forced-colors theme race)
are implemented and verified. Initial-route JS gzip dropped from `184.76 KB` to **`184.70 KB`** (`0.15 KB` under the
`184.85 KB` cap, `0.08 KB` preload list, acyclic `shell-shared`).

## Per-item summary

| Item | Outcome | Where (`file:line`) |
| --- | --- | --- |
| N12 (minor) | Fixed (first fix: drop premature chunk-rejection release; CLS `0.3306 -> 0.0401`) | `apps/web/src/lib/quietLazy.ts:29-33,105-133`, `apps/web/src/features/today/TodayPage.tsx:54-57`, `apps/web/src/features/today/TodayPage.test.tsx:549-605` |
| N13 (minor) | Fixed (`await screen.findByRole('heading', { level: 1 })` before `waitFor`; verified via break-and-revert) | `apps/web/src/features/today/TodayPage.test.tsx:625-637` |
| N11 (nit) | Fixed (exported `FIRST_CHECK_IN_MIN_DAYS` in core, `KIT_CHECK_INTERVAL_MS` in `account/index.ts`, added equality test & narrowed header claim) | `packages/core/src/nutrition/checkin.ts:36`, `apps/web/src/features/account/index.ts:28`, `apps/web/src/features/today/noticeHints.ts:10-27`, `apps/web/src/features/today/noticeHints.test.ts:253-260` |
| N14 (nit) | Fixed (unified on `e2e/support/perf-budget.ts` `startLoadSample`/`parsePerfMode`/`effectivePerfMode`; `test.skip` when every cell is skipped) | `e2e/ui-refresh-today.spec.ts:5,199,264-370` |
| Batch 11 race (test only) | Fixed (`applyMismatchedForcedColors` sets `castiron.theme` + `dataset.theme`, waits 2 frames, asserts `data-theme`; all 3 loops) | `e2e/charts.spec.ts:677-755` |

## Files changed

- `apps/web/src/lib/quietLazy.ts` — removed `errorListeners` / immediate chunk-rejection release from `retryableLazy`
  (N12); kept `LazySlotReleaseContext` and `useReleaseTodayNotice` for null-rendering notice cards.
- `apps/web/src/features/today/TodayPage.tsx` — updated `NoticeSlot` doc comment to match N12.
- `apps/web/src/features/today/TodayPage.test.tsx` — updated chunk-failure test to wrap in a card error boundary and
  assert reserve holds through `CHUNK_FAILURE_GRACE_MS` until the error card mounts (N12); added
  `await screen.findByRole('heading', { level: 1 })` before `waitFor` in the `CheckInDueCard` null-path test (N13).
- `packages/core/src/nutrition/checkin.ts` — exported `FIRST_CHECK_IN_MIN_DAYS = 7` without changing behaviour (N11).
- `apps/web/src/features/account/index.ts` — re-exported `KIT_CHECK_INTERVAL_MS` from `./kitCheck` (tree-shaken out of
  the initial route, verified by `check:bundle`) (N11).
- `apps/web/src/features/today/noticeHints.ts` — exported copied rule constants (`ROLLING_DAYS`, `MIN_LOGGED_DAYS`,
  `CONSECUTIVE_DAYS`, `FIRST_CHECK_IN_MIN_DAYS`, `KIT_CHECK_INTERVAL_MS`, `GOAL_FLOORS`) and reworded header comment so
  it claims only what `noticeHints.test.ts` enforces (N11).
- `apps/web/src/features/today/noticeHints.test.ts` — added constant-equality test against `@castiron/core/nutrition`
  and `@/features/account` (N11).
- `e2e/ui-refresh-today.spec.ts` — removed duplicate perf-mode/load helpers and imported `effectivePerfMode`,
  `parsePerfMode`, `startLoadSample` from `./support/perf-budget`; added `test.skip` when every cell in a guarded matrix
  is skipped (N14).
- `e2e/charts.spec.ts` — added `applyMismatchedForcedColors` helper writing `localStorage['castiron.theme']` alongside
  `documentElement.dataset.theme` and verifying `data-theme` sticks across animation frames in all three loops (`NU-9`,
  `PR-8`, `TR-15`).
- `docs/notes/UI-refresh-A-f1.md` — this hand-off note.

## N12 before/after chunk-failure CLS timeline (`390×844`, `CheckInDueCard-*.js` aborted)

Used the reviewer's first fix (drop premature rejection release from `retryableLazy`) rather than firing listeners at
grace expiry: in production (`apps/web/src/app/router.tsx:50-52`), `CardErrorBoundary` always mounts its ~165 px error
card inside the `NoticeSlot` when `CHUNK_FAILURE_GRACE_MS` ends, and `NoticeSlot`'s `MutationObserver` already releases
the 150 px reserve in the same commit. Dropping the rejection path also trims `-0.06 KB` gzip from `shell-shared`.

- **Before (`708c6ae`):** total CLS **`0.3306`** (`errorCardVisible: true`):
  - `t = 476 ms`: **`0.1193`** — reserve collapsed on chunk rejection (`Nutrition y445->283`, `Water y740->578`).
  - `t = 1063 ms`: `0.0073` — `Water y578->567`, `Today's workout y740->718`.
  - `t = 1098 ms`: `0.0021` — `Today's workout y733->743`.
  - `t = 1225 ms`: **`0.0699`** — `Water y567->764`, `Today's workout y718->0`.
  - `t = 1971 ms`: **`0.1320`** — `CardErrorBoundary` mounted error card after `1500 ms` grace (`Nutrition y281->460`).
- **After (this branch):** total CLS **`0.0401`** (`h1: 323 ms`, `reserveOn: 323 ms`, `errorCard: 1848 ms`,
  `reserveOff: 1860 ms`, `errorCardVisible: true`):
  - `t = 341 ms`: `0.0001` — header/action settle.
  - `t = 615 ms`: `0.0014` — `Water y740->729`.
  - `t = 759 ms`: `0.0297` — `Water y729->0` (standard `Nutrition` content settle).
  - `t = 1849 ms`: **`0.0089`** — error card replaced the 150 px reserve cleanly (`Nutrition y443->460`, 17 px delta).

## Break-and-revert and race proofs

1. **N13 (`CheckInDueCard` null-path test, `TodayPage.test.tsx:625-637`):**
   - **Broken (`release?.()` removed in `apps/web/src/lib/quietLazy.ts:39`):**
     `Test Files 1 failed (1)` / `Tests 2 failed | 11 passed (13)` — both `releases notice reservation immediately when
     a hinted card settles on rendering null (N7)` (`TodayPage.test.tsx:546`) and `releases checkin.due reservation via
     CheckInDueCard null path when no check-in is due (N7, N13)` (`TodayPage.test.tsx:632`) failed with
     `AssertionError: expected <div …(1)></div> to be null`.
   - **Restored:** `Test Files 1 passed (1)` / `Tests 13 passed (13)` (`CheckInDueCard` null path passed in `495ms`).
2. **Batch 11 forced-colors theme race (`e2e/charts.spec.ts:532`):**
   - **Unfixed + late `colorScheme` toggle probe:** failed deterministically with Batch 11's exact error:
     `Error: NU-9 cues app=light forced=dark` ->
     `["incomplete border vs fill ratio=1.90 border=rgb(255, 255, 255) fill=rgb(47, 212, 165)"]`.
     Standalone DOM probe also confirmed `dataTheme: null, storedTheme: null` (deleted by `onMediaChange` while on
     `'system'`) vs `dataTheme: "light", storedTheme: "light"` once `castiron.theme` is set.
   - **Fixed (`applyMismatchedForcedColors`) + same late `colorScheme` toggle probe:** `1 passed (13.8s)`.
   - **Shipped `e2e/charts.spec.ts` (probe removed, run alone):** `19 passed (2.9m)`.

## Commands and results

- `npm run format:check` — PASS (`All matched files use Prettier code style!`).
- `npm run typecheck` — PASS (all workspaces + root + e2e).
- `LINT_BASE=708c6ae npm run lint:changed` — PASS (0 errors, 0 warnings).
- Vitest (`--maxWorkers=2`): `TodayPage.test.tsx`, `quietLazy.test.tsx`, `noticeHints.test.ts`,
  `packages/core/src/nutrition/checkin-golden.test.ts`, `targets.test.ts`, `snapshots.test.ts` —
  **`Test Files 6 passed (6)` / `Tests 93 passed (93)`**.
- `npm run build && npm run check:bundle` — PASS:
  - Initial-route JS gzip: **`184.70 KB`** (`548.86 KB` raw; `-0.06 KB` vs `708c6ae`'s `184.76 KB`; `0.15 KB` under
    the `184.85 KB` cap; `15.30 KB` under the `200 KB` budget).
  - Initial-route preload-dependency lists: **`0.08 KB` gzip** (budget `1.00 KB`).
  - `shell-shared` static import graph: **acyclic (1 chunk, `33.85 KB` gzip)**.
- Playwright (each spec alone, `--workers=1`, `nice -n 10`, `timeout`, `E2E_PORT=4970`, `E2E_PERF_MODE` unset):
  - `e2e/charts.spec.ts` (`desktop-chromium`) — **`19 passed (2.9m)`**.
  - `e2e/db-perf.spec.ts` (`desktop-chromium`) — **`1 passed (20.7s)`** (all 5 queries within 50 ms budget anyway).
  - `e2e/nutrition-search-perf.spec.ts` (`desktop-chromium`) — **`2 passed (11.8s)`** (`8.7 ms` and `0.5 ms` p95).
  - `e2e/training-library-gyms.spec.ts` (`desktop-chromium`) — **`5 passed (1.2m)`** (`40.0 ms` search p95).
  - `e2e/training-logger.spec.ts` (`desktop-chromium`) — **`5 passed (46.0s)`** (`25.7 ms` 1-tap persistence).
  - `e2e/ui-refresh-today.spec.ts` (`desktop-chromium`) — **`9 passed, 1 failed (16.0m)`** at load ~44–55 (`load/core`
    `5.22–6.84`): 0/120 fallbacks; all 12 unthrottled medians `0.0070–0.0314` and all 6 `r2slow` medians `0.0048–0.0314`
    passed; on 1/30 CPU-4× runs (`390x844:low-intake` run 5, `load/core` `5.59`), `useNutritionDaily` took `6.6 s`
    under ~22× combined slowdown so the 6 s last-resort safety timer released at `8903 ms` (`0.2065`) before the card
    mounted at `9718 ms` (`0.2211`, total `0.4278`; median remained `0.0086`).
  - Standalone rerun of `e2e/ui-refresh-today.spec.ts:574` (`[A5-throttled]`, `desktop-chromium`, load `38.77–44.90`,
    `load/core` `4.84–5.13`) — **`1 passed (3.3m)`** (0/30 fallbacks; medians `390`: `0.0202`, `0.0314`, `0.0086`;
    `1440`: `0.0097`, `0.0089`, `0.0079`; max single run `0.0317`).
  - `e2e/ui-refresh-today.spec.ts` (`iphone-webkit`) — **`7 passed, 3 skipped (3.6m)`**.

## Decisions and deviations

- Chose the reviewer's first fix for N12 (drop premature chunk-rejection release) over grace-end listener firing because
  `CardErrorBoundary` always mounts inside `NoticeSlot` when `CHUNK_FAILURE_GRACE_MS` ends, letting `MutationObserver`
  release the reserve in one step (`0.0401` CLS) while removing 33 lines from `shell-shared`.
- Chose `test.skip` with an explicit reason for N14 when every cell is skipped in relaxed/auto mode so overloaded-host
  runs never pass falsely while strict mode still fails loudly on any fallback.
- Kept `e2e/support/perf-budget.ts` unchanged because its `startLoadSample().stop()` is already idempotent and fits
  `ui-refresh-today.spec.ts` directly with zero risk to the other four specs.
- No deviations from accepted ADRs or `docs/ARCHITECTURE.md`.

## Open issues / follow-ups

- Under extreme host oversubscription (`load/core > 5.5` stacked on 4× CDP CPU throttling), a single `low-intake` cold
  load can exceed the 6 s `NoticeSlot` safety timer before `useNutritionDaily` settles (seen on 1/60 runs across the two
  `[A5-throttled]` runs). Left unchanged per scope; no real device sees 22× slowdown.
