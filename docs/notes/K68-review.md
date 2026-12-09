# K68 review — ticked set IndexedDB commit fix

- **Verdict:** `PASS WITH NITS`
- **Counts:** 0 blocking, 0 major, 3 minor, 2 nit
- **Reviewed branch / commit:** `Kav1n/k68-tick-commit` at `db08b1c9f418584adac6cb0c7d7c47c7c7a71f36` (base `74b230ee7c58015b10e770bc704bab47a45ddb74`)
- **Review branch:** `Kav1n/k68-review`
- **Author / Reviewer:** Claude Opus (author) / Gemini (reviewer)
- **Date:** 2026-12-08

## Summary

The fix cleanly eliminates both whole-table `sets` reads that previously re-ran on every set tick in the active workout logger (`useDeloadBannerState`'s live `listAll('sets')` and `ExerciseHistoryPanel`'s `useExerciseStats` idle recompute). Scope matches the 9 expected files with no E2E, config, coordinator-doc, or package changes. The deload logic preserves identical evaluation semantics, Dexie live-query subscriptions are sound for both liveness and isolation, `useDerived`'s `revalidateOnWrite: false` option is safe across all mount/update/error/StrictMode paths for `useExerciseStats`, break-and-revert confirms the 3 expected failures on the old code, and all static, unit, bundle (185.63 KB gzip, +14.37 KB headroom), and targeted E2E checks pass.

## Scope check

`git diff --stat 74b230ee7c58015b10e770bc704bab47a45ddb74...db08b1c9f418584adac6cb0c7d7c47c7c7a71f36` shows exactly 9 files (584 insertions, 36 deletions):

- `apps/web/src/db/derived.ts`
- `apps/web/src/db/derived.test.tsx`
- `apps/web/src/db/index.ts`
- `apps/web/src/features/training/components/ExerciseHistoryPanel.tsx`
- `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx`
- `apps/web/src/features/training/progression/deload.ts`
- `apps/web/src/features/training/progression/deload-reads.test.tsx`
- `apps/web/src/features/training/stats.ts`
- `docs/notes/K68.md`

Confirmed: zero changes to `e2e/`, config files, coordinator-owned docs, or `package.json`/lockfiles.

## Findings

### F1 — `minor` — `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:1433`

- **Issue:** `<ExerciseHistoryPanel exerciseId={focusedExercise.id} revalidateOnWrite={false} />` disables revalidation unconditionally, including when `WorkoutLoggerPage` is opened on a **completed** workout (`!isActive`, lines 206–207, 1226, 1473, 1532).
- **Why it matters:** `WorkoutLoggerPage` is also the editor for past completed workouts navigated to from `/train/history`. When `!isActive && !readOnly`, editing weights/reps, ticking/unticking sets, or adding/deleting sets modifies a completed workout and therefore *does* change `exerciseStats` (PRs and "Last 3 sessions") shown right next to the sets in the desktop inspector. With `revalidateOnWrite={false}` unconditional, those edits leave the adjacent history panel stale until the user navigates away and remounts the page.
- **Suggested fix:** Pass `revalidateOnWrite={!isActive}` at `WorkoutLoggerPage.tsx:1433`. Active workouts (`isActive === true`) keep zero recomputes per tick, while edits to completed history workouts refresh the inspector normally.

### F2 — `minor` — `apps/web/src/features/training/progression/deload-reads.test.tsx:120-185`

- **Issue:** `deload-reads.test.tsx` only compares the windowed hook against `evaluateDeloadSignals` over `listAll('sets')` on one simple seed (`daysAgo: 30, 10, 1` plus an active workout, which yields `suggest: false`), and omits key equivalence and positive-liveness cases:
  1. Window boundary days (`daysAgo = 0`, `daysAgo = 13` included; `daysAgo = 14` and future `daysAgo = -1` excluded from both `equals` reads and signals).
  2. A completed deload workout in the middle of the 14-day window (pre-deload workouts inside 14 days excluded from `equals` reads; post-deload workouts included and matching `evaluateDeloadSignals` over all sets).
  3. Tombstones: a deleted set inside an eligible workout, a deleted completed workout inside the window (not queried), and a deleted deload workout (does not reset fatigue tracking).
  4. A day rollover that shifts a `daysAgo = 13` workout out of the window (verifying re-query of only remaining eligible workouts, equivalence with `evaluateDeloadSignals`, and no flash back to `loading`).
  5. Positive liveness: editing or deleting a set of an eligible workout re-runs the windowed query and updates `state.signals` (currently only negative liveness on an active-workout tick is tested).
- **Why it matters:** While `deload.test.ts` covers parts of pure `buildFatigueSessions` and `b6b2-integration.test.tsx:1309-1359` covers a midnight `weeksSinceDeload` rollover without sets, no test verifies the new windowed live-query path across these boundaries and mutations.
- **Suggested fix:** Add cases to `deload-reads.test.tsx` covering boundary days (0 / 13 / 14 / -1), a mid-window completed deload, tombstoned sets/workouts (including a deleted deload), a window-changing day rollover with no `loading` flash, and an edit/removal of an eligible workout's set updating signals.

### F3 — `minor` — `apps/web/src/db/derived.ts:149,167-183`

- **Issue:** `computedOnce` is a plain boolean `useRef(false)` that never resets if `key` changes while `useDerived` stays mounted.
- **Why it matters:** `useDerived` is a shared public `@/db` hook that already has dynamic-key callers (`apps/web/src/db/derived/nutritionDaily.ts:299`, `apps/web/src/features/targets/checkin/tdee-cache.ts:62`). `useExerciseStats` uses the constant key `'exerciseStats'` (`stats.ts:49,288`) and is unaffected today, but any future caller using `revalidateOnWrite: false` with a dynamic `key` would skip the initial compute when `key` changes to another key that already has a stale cached row in `db.derived`.
- **Suggested fix:** Track the computed key (`const computedKeyRef = useRef<string | null>(null)`), setting `computedKeyRef.current = key` on fresh/idle-start and checking `computedKeyRef.current === key` in the guard at `derived.ts:174`.

### F4 — `nit` — `apps/web/src/db/derived.test.tsx:224-270`

- **Issue:** The `useDerived with revalidateOnWrite: false (K68)` test block does not test: (a) mount with an already-fresh cached value followed by a write (`derived.ts:168-171`), (b) an input write landing *before* the idle callback fires (`derived.ts:147-148,178`), or (c) a `calcVersion` change or `clearDerived` while mounted (`derived.ts:165,174`).
- **Why it matters:** Those branches are explicitly implemented and commented in `derived.ts` to avoid permanently stale or stuck-`computing` states; unit tests would lock them in against future refactors.
- **Suggested fix:** Add short tests for those three transitions in `apps/web/src/db/derived.test.tsx`.

### F5 — `nit` — `apps/web/src/features/training/progression/deload.ts:611-612`

- **Issue:** `isDeloadBannerVisible(evaluated.signals, today, dismissedUntil)` evaluates `dismissedUntil` against the live `today` while `evaluated` is derived from `windowSets.today` (`deload.ts:596-603`).
- **Why it matters:** For the few milliseconds on a midnight rollover while `listSetsOfWorkouts` is in flight for the new day, a snooze expiring on the new `today` is checked against yesterday's `evaluated.signals`, which could briefly show the banner before the new day's snapshot resolves.
- **Suggested fix:** Pass `windowSets.today` (available whenever `evaluated !== null`) to `isDeloadBannerVisible` so visibility and signals always come from the same snapshot.

## Soundness audit (3a–3f)

### 3a. Same banner result

- **Confirmed sound.** `evaluateDeloadSignals` (`apps/web/src/features/training/progression/deload.ts:282-291`) passes `input` to `buildFatigueSessions(input)` (line 287), calls `computeWeeksSinceDeload(input.completedWorkouts, input.today)` (line 288 — uses all `completedWorkouts`, never `allSets`), and feeds `(sessions, weeksSinceDeload, input.deloadEveryWeeks)` into core `deloadSignals` (`packages/core/src/training/progression.ts:283-340`).
- Inside `buildFatigueSessions` (`deload.ts:136-246`), `allSets` is iterated only at lines 144–150, where `if (!eligibleIds.has(s.workoutId)) continue` (line 146) immediately discards every set outside `selectFatigueWorkouts(completedWorkouts, today)`. Each workout's sets are then totally ordered by `(slotOrder, order, completedAt ?? 0, id.localeCompare)` (lines 160–169), so flattened read order from `listSetsOfWorkouts` cannot affect lift selection, fallback `lastSet`, or floating-point aggregation order.
- Neither scheduled deloads (`computeWeeksSinceDeload`, `deload.ts:253-276`, fed full `windowSets.completedWorkouts` at line 597) nor any e1RM/RPE/readiness signal in `deloadSignals` (`progression.ts:283-340`) inspects sets outside the 14-day fatigue window; `exerciseStalled` (`progression.ts:92-100`) is not called by `evaluateDeloadSignals`.
- `selectFatigueWorkouts` (`deload.ts:76-98`) is a verbatim extraction of the old inline filter in `buildFatigueSessions` (diff of `74b230e...db08b1c`): identical `latestCompletedDeload` scan via `compareWorkoutOrder` (day, startedAt, id), identical `!w.deleted && w.status === 'completed' && !w.isDeload`, identical `compareWorkoutOrder(w, latestCompletedDeload) > 0`, identical `0 <= diffDays(w.day, today) < PROGRESSION_RULE.fatigueDays` (`14`, `progression.ts:17`), and identical `.sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))`.

### 3b. Tombstones and reads

- **Confirmed sound.** Both `listAll('sets')` (`apps/web/src/db/read/records.ts:139-144`) and `listByIndex('sets', 'workoutId', { equals: id })` (`records.ts:85-98` -> `collect`, lines 50–63) run `toArray()` with no Dexie `.filter()`/`limit` and pass the result through the same `live('sets', rows)` helper (`records.ts:42-48`), which drops `record.deleted` tombstones and applies `applyDefaults('sets', record)`.
- `workoutId` is a plain single-field index on `sets` (`apps/web/src/db/schema.ts:35`), and `workoutId: Uuid` is required in the `sets` schema (`packages/core/src/schema/tables/sets.ts:12`).
- Local deletes (`remove` in `apps/web/src/db/write.ts:184-187,232-239`) write tombstones preserving their fields (including `workoutId`), and sync pulls (`apps/web/src/sync/apply.ts:212`, `apps/web/src/sync/pull.ts:71` -> `putMerged`/`putMergedMany` in `write.ts:307-429`) validate/parse records and call `tbl.put(parsed.record)` into the same `sets` store, updating the `workoutId` index identically. Any hypothetical future-version row lacking `workoutId` would not have matched `eligibleIds.has(s.workoutId)` under `listAll` either.

### 3c. Liveness (Dexie 4.4.7 / `dexie-react-hooks` 4.4.0)

Verified against `node_modules/dexie/dist/dexie.mjs` (`observabilityMiddleware`, `trackAffectedIndexes`) and `node_modules/dexie-react-hooks/dist/dexie-react-hooks.mjs` (`useObservable`, `useLiveQuery`):

- **Set of an eligible workout written, edited, or deleted (sync pull or history edit):** `listSetsOfWorkouts` (`deload.ts:107-114`) initiates all `listByIndex('sets', 'workoutId', { equals: id })` queries inside `Promise.all` within the same Dexie `PSD.subscr` scope. Each query subscribes to `sets/workoutId` at point key `id` and `sets/` at every returned primary key (including tombstones, since `live()` filters in JS after `toArray()`).
  - *New set written* (`put` or `putMergedMany`): `trackAffectedIndexes` adds `record.workoutId` to `sets/workoutId` -> intersects subscribed `id` -> re-runs.
  - *Existing set edited or deleted (tombstoned via `put` or hard-deleted)*: `mutate` adds `record.id` to `sets/` (`pkRangeSet`) -> intersects subscribed primary keys -> re-runs.
  - *Tombstoned set restored*: its primary key was already returned by `toArray()` before `live()` filtered it, and `sets/workoutId` is also added when not in transaction cache -> re-runs.
- **Workout completed, deleted, or marked deload:** `useCompletedWorkouts()` (`apps/web/src/features/training/data.ts:210-216`) uses `useByIndex('workouts', 'status', { equals: 'completed' })` (`apps/web/src/db/hooks.ts:74-87`), which observes `workouts/status = 'completed'` and all completed workouts' primary keys. Completing an active workout adds `'completed'` to `workouts/status`; deleting or marking a completed workout `isDeload` mutates its primary key in `workouts/`. All three emit a new `completedWorkouts` array reference, changing `windowSets`'s `[completedWorkouts, today]` deps (`deload.ts:576`) and re-running the window read.
- **Day rollover:** `useCurrentDay()` (`deload.ts:565`) updates `today`, changing `[completedWorkouts, today]` deps and re-running `windowSets`.
- **Tick of active workout does NOT re-run:** Ticking a set writes only to `sets` (plus `meta`/`outbox`/`syncState`), with the active set's primary key and the active workout's `workoutId`. Neither intersects any completed workout's `id` in `sets/workoutId` nor any completed workout's set primary keys in `sets/`. `useCompletedWorkouts` observes `workouts`, not `sets`, so `[completedWorkouts, today]` does not change.
- **Snapshot consistency & no flash to loading:** `useObservable` (`dexie-react-hooks.mjs`) keeps `monitor.current.result` across `deps` changes once `monitor.current.hasResult` is true. While a new window read is in flight, `windowSets` retains `{ completedWorkouts, today, sets }` from the previous snapshot, so `loading` (`deload.ts:587-591`) never reverts to `true` and `evaluateDeloadSignals` (`deload.ts:596-603`) never mixes new `completedWorkouts`/`today` with old `sets`. (See minor/nit F5 regarding `today` in `isDeloadBannerVisible` at line 612.)
- **Parallel index read bound:** Bounded by the 14-day fatigue window (`PROGRESSION_RULE.fatigueDays = 14`, `deload.ts:95`) and reset by any completed deload. Real-world users have ~6–14 (at most ~28) workouts in 14 days regardless of multi-year history size; there is no hard cap on workouts within 14 days in synthetic/imported data, which is acceptable for realistic usage.

### 3d. `revalidateOnWrite: false` (`apps/web/src/db/derived.ts`)

Walking `computedOnce` (`derived.ts:149,167-188`) through every case:

- **Mount with a fresh value:** Initial render has `state === undefined` (`loading`, `sig === null`, effect returns early). When `useLiveQuery` resolves with a fresh row, `fresh === true` sets `computedOnce.current = true` (`derived.ts:168-171`) and returns `{ value, status: 'fresh', stale: false }`. Subsequent writes flip `fresh` to `false` while `hasValue === true` and `computedOnce.current === true`, hitting the guard at line 174 (`return`) and rendering `{ value, status: 'stale', stale: true }` without recomputing.
- **Mount with a stale value:** `fresh === false`, `hasValue === true`, `computedOnce.current === false` -> does not return at line 174 -> schedules `runWhenIdle`. When idle runs, sets `computedOnce.current = true` (line 178) and runs `getDerived` once -> transitions to `'fresh'`. Later writes stay `'stale'`.
- **Mount with no value (or `clearDerived` while mounted):** `hasValue === false` -> renders `{ value: undefined, status: 'computing', stale: true }`, bypasses line 174 even if `computedOnce.current` is already `true`, runs `getDerived`, and transitions to `'fresh'`. Cannot get stuck in `'computing'`.
- **Write before the idle callback runs:** Because `computedOnce.current = true` is set *inside* the `runWhenIdle` callback (line 178) rather than when scheduling, a write before idle changes `sig`, runs effect cleanup (`active = false; cancel()`, lines 184–187), and re-runs the effect with `computedOnce.current === false`, rescheduling once. If a write lands *during* an in-flight `getDerived` after idle started, `hasValue === true` suppresses a duplicate compute while the in-flight `getDerived` finishes writing; if `hasValue === false`, it schedules a follow-up that is cancelled if the first compute lands first.
- **`calcVersion` change (stored row from older version, or prop changing while mounted):** `hasValue` is `state?.row?.calcVersion === calcVersion` (`derived.ts:165`), so an older-version row has `hasValue === false`, is never shown (`derived.ts:192`), bypasses the line 174 guard, computes the new version, and updates to `'fresh'`.
- **Failed compute:** `computedOnce.current` is set when idle starts, `getDerived` rejects, and `if (active) setFailed(sig)` transitions to `{ value, status: 'error', stale: true }` (neither `'loading'` nor `'computing'`; `ExerciseHistoryPanel.tsx:82-100` renders either the last cached value or the empty-sessions message). On a subsequent write (`sig` changes): if `hasValue === true`, line 174 suppresses retry loops and keeps showing the cached value (`'stale'`); if `hasValue === false`, line 174 allows retry on the next write so the panel can recover.
- **React StrictMode double effects:** `runWhenIdle` (`apps/web/src/lib/idle.ts:15-32`) is always asynchronous (`requestIdleCallback` or `setTimeout`), so StrictMode's synchronous mount -> cleanup -> remount always calls `cancel()` before the callback can set `computedOnce.current = true`. A fresh mount sets `computedOnce.current = true` idempotently.
- **`exerciseId` change while mounted:** `useExerciseStats` (`apps/web/src/features/training/stats.ts:278-309`) caches the full `ExerciseStatsMap` under the constant key `'exerciseStats'` and narrows `state.value[exerciseId] ?? null` inside `useMemo(..., [exerciseId, state])` (lines 295–308). Switching `focusedExercise` in `WorkoutLoggerPage` (`WorkoutLoggerPage.tsx:1433`) immediately shows the newly focused exercise's stats (or empty state) and never retains another exercise's stats.
- **Dynamic `key` caveat (F3):** `computedOnce` is not keyed by `key`, which does not affect `useExerciseStats` (constant key) but is a minor gap in `useDerived` for future dynamic-key callers.

### 3e. `exerciseStats` independence & stale UI

- **Independent of active workout sets:** Confirmed in `apps/web/src/features/training/stats.ts:103-122`. `computeAllExerciseStats` builds `completedWorkouts` with `!w.deleted && w.status === 'completed'` (lines 104–108) and skips every set where `completedWorkouts.get(set.workoutId) === undefined` (lines 118–119). Active workouts' sets are completely ignored.
- **When the logger panel can show stale stats:**
  1. *Editing a completed workout in `WorkoutLoggerPage` (`!isActive`)* — **unexpected / minor finding F1** (`WorkoutLoggerPage.tsx:1433`); fixable with `revalidateOnWrite={!isActive}`.
  2. *Sync pull during an active workout* updating a past completed workout, its sets, custom/catalog exercises, or body-weight metrics — acceptable trade-off (rare mid-workout, refreshes on next mount).
  3. *Editing past history / body weight / custom exercises in another tab* while the active logger stays mounted — acceptable trade-off (refreshes on next mount).
  4. *Finishing another active workout via the "Finish other active workout(s)" banner* (`WorkoutLoggerPage.tsx:506,1051-1061`) while remaining on the current active logger — rare edge case, acceptable.
- **No persistent refresh indicator on `'stale'`:** Confirmed in `apps/web/src/features/training/components/ExerciseHistoryPanel.tsx:80-100`. The panel only renders `<LoadingSkeleton />` for `status === 'loading' || status === 'computing'` (line 82). Neither `statsState.stale` nor `status === 'stale'` is read or rendered anywhere in `ExerciseHistoryPanel.tsx`, so staying `'stale'` for the duration of a workout shows no spinner, badge, or refresh indicator.

### 3f. Tests

See **F2** and **F4** above. `deload-reads.test.tsx` proves the core K68 regression (zero `sets.toArray()` calls, exact `workoutId` `equals` reads for two recent workouts, no re-run on active set tick, and matching `evaluateDeloadSignals` on that seed), and `derived.test.tsx` proves `revalidateOnWrite: false` skips post-mount writes while computing once on stale/empty mount. However, `deload-reads.test.tsx` is missing equivalence/liveness cases for window boundary days (0 / 13 / 14 / -1), a mid-window completed deload, tombstoned sets and workouts (including a deleted deload), a window-changing day rollover, and positive liveness when an eligible workout's set is edited/deleted; `derived.test.tsx` is missing mount-fresh, write-before-idle, and `calcVersion`-change-while-mounted tests.

## Break-and-revert tallies

Reverted each file individually to `74b230ee7c58015b10e770bc704bab47a45ddb74`, ran its test file, then restored to `db08b1c9f418584adac6cb0c7d7c47c7c7a71f36` and re-ran:

| Reverted file | Test file | Broken result | Restored result | Failure detail |
|---|---|---|---|---|
| `apps/web/src/features/training/progression/deload.ts` | `deload-reads.test.tsx` | **2 failed, 0 passed (2)** | **2 passed, 0 failed (2)** | Both tests failed `expect(reads.toArray).not.toHaveBeenCalled()` (`toArray` called 1 time at lines 130 and 181). |
| `apps/web/src/db/derived.ts` | `derived.test.tsx` | **1 failed, 15 passed (16)** | **16 passed, 0 failed (16)** | `computes once per mount, then keeps the stale value through later input writes` failed at line 243 (`expected 2 to be 1`). |

- **Total failing on old code:** **3 tests** (matches `docs/notes/K68.md`).
- **Tree after restore:** `git diff --stat` empty (exact match to `db08b1c9f418584adac6cb0c7d7c47c7c7a71f36`).

## Commands and results

Environment prefix for every bash command:
`source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4945`

| Command | Result |
|---|---|
| `git switch -c Kav1n/k68-review db08b1c9f418584adac6cb0c7d7c47c7c7a71f36` | Exit 0 (`HEAD` = `db08b1c9f418584adac6cb0c7d7c47c7c7a71f36`) |
| `git diff --stat 74b230ee7c58015b10e770bc704bab47a45ddb74...db08b1c9f418584adac6cb0c7d7c47c7c7a71f36` | Exit 0 (9 files changed, 584+, 36-) |
| `npm run build` | Exit 0 (web built in 2.56s, SW built in 74ms, 326 precache entries) |
| Break-and-revert `deload.ts` (`npx vitest run --maxWorkers=2 apps/web/src/features/training/progression/deload-reads.test.tsx`) | Broken: exit 1 (2 failed / 2); Restored: exit 0 (2 passed / 2) |
| Break-and-revert `derived.ts` (`npx vitest run --maxWorkers=2 apps/web/src/db/derived.test.tsx`) | Broken: exit 1 (1 failed, 15 passed / 16); Restored: exit 0 (16 passed / 16) |
| `npx prettier --check` on the 8 changed source files | Exit 0 (all matched files use Prettier code style) |
| `npm run typecheck` | Exit 0 (all workspaces + root + `e2e/tsconfig.json`) |
| `LINT_BASE=74b230ee7c58015b10e770bc704bab47a45ddb74 npm run lint:changed` | Exit 0 (linted 8 changed files) |
| `npm run check:bundle` | Exit 0 (`TOTAL raw 550.72 KB \| gzip 185.63 KB`, PASS within 200.00 KB gzip budget, 14.37 KB headroom) |
| `npx vitest run --maxWorkers=2 src/db/derived src/features/training/progression src/features/training/logger src/features/training/components src/features/training/stats src/features/training/training-logger.test.tsx src/features/training/training-ui.test.tsx` | Exit 0 (22 test files passed, 223 tests passed, 58.18s) |
| `timeout 300 nice -n 10 npx playwright test e2e/training-deload.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | Exit 0 (4 passed, 50.7s; loadavg before: `44.08 33.11 25.36`) |
| `timeout 300 nice -n 10 npx playwright test e2e/training-deload.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | Exit 0 (4 passed, 1.4m; loadavg before: `44.79 35.73 26.81`) |
| `timeout 300 nice -n 10 npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | Exit 0 (5 passed, 43.5s; 1-tap persistence measured 20.0 ms; loadavg before: `42.31 37.37 28.27`) |
| `timeout 300 nice -n 10 npx playwright test e2e/journeys/programs-progression.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | Exit 0 (1 passed, 33.6s; loadavg before: `40.90 37.71 28.91`) |
| `rm -rf test-results` | Exit 0 (clean working tree) |
