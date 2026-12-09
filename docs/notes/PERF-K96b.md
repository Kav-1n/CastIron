# PERF-K96b — no tick save waits behind a full read of `sets`

Branch `Kav1n/perf-k96b`, from `Kav1n/perf-k96` at 1485709. Worker: claude-opus-5-5.

## Outcome

- The caller was the **workout logger's inspector**, `ExerciseHistoryPanel`. On mount, useExerciseStats computes the
  `exerciseStats` derived value through useDerived. readAllExerciseStats then calls `listAll('sets')`: one read-only
  transaction over all 20,064 sets.
  - That transaction took 1.3 to 1.7 s at 4x and 0.4 s on iphone-webkit.
  - A tick's read-write transaction over [sets, outbox, meta, syncState] had to wait behind it.
- **Fix 1 (the cause):** readAllExerciseStats now reads `sets` with the new `listAllPaged`.
  - It reads 500 rows at a time by primary key, each page in its own short read-only transaction. A queued save
    runs between two pages.
  - For the same data it returns the same rows in the same order as `listAll`.
- **Fix 2 (a real bug found on the way):** with `revalidateOnWrite: false`, useDerived used to schedule another full
  compute for every write that landed while the mount's first compute was still running with no stored value. The
  4x probe caught one such extra run starting. It no longer does that.
- **Result:** no tick waits behind the inspector's full read any more. The 4x worst tick fell from 2.1 to 2.3 s to
  0.25 to 0.52 s.
- **Trade-off (open):** at 1x on desktop-chromium the paged compute now overlaps ticks 1 to 6, which take 115 to
  175 ms instead of 80 to 96 ms. tickSet persist p95 at 1x rose from about 84 ms to 122 to 174 ms, over the 100 ms
  budget. Before, these ticks escaped only because the single long read happened to end before the first tap.
- Nothing visible changed. There is no schema or Dexie change, and no change to perf specs, configs, budgets or
  timers. housekeeping.ts is untouched.

## The caller, per probe (instrumented 1485709 build)

- The panel is rendered at WorkoutLoggerPage.tsx:1573 with `revalidateOnWrite={!isActive}`, inside
  `<div className="hidden lg:block">` (line 1716). So it is mounted, and computes, even on iPhone.
- **desktop-chromium 4x** (probe load 6.9):
  - The compute ran from 3277 to 4997 ms. `listAll('sets')` ran from 3280 to 4614 ms, as transaction #115
    (read-only [sets], 3280 to 5014 ms, 1,734 ms).
  - Tick 3 (tap at 3538 ms, persist 1,682 ms) waited behind it. Its write #125 started at 5012 ms.
  - A second schedule and idle run of the same compute started at 3344 and 3461 ms (fix 2). Its readState found the
    row fresh after 5067 ms, so this time there was no second full read.
  - Tick 1 (181 ms) overlapped #36, a 990 ms read-only [sets] transaction during load (1543 to 2533 ms). It is not
    a `listAll` call, and the probe keeps only Dexie-internal stacks, so its source is not identified (open issue).
- **desktop-chromium 1x:** the compute ran from 956 to 2427 ms (`listAll('sets')` 1,340 ms). It ended before tick 1
  at 2507 ms, so no tick was slow.
- **iphone-webkit 1x:** tick 1 (477 ms) waited behind #89, read-only [sets] from 1368 to 1896 ms
  (`listAll('sets')` 398 ms), from the hidden inspector.
- **After-probe** (plain probe on the after build, desktop-chromium 1x, load 9.1): ticks 1 to 4 took 136 to 173 ms.
  They overlapped many short read-only [sets] pages, and the tick's own read-write transaction took 100 to 120 ms
  instead of about 30 ms. So the remaining cost is contention with the running compute, not a wait behind one long
  transaction.
- The after-probe at 4x still shows a load-time single-request read-only [sets] transaction, #33 (1381 to 2332 ms,
  950 ms), the same one as #36 above. Tick 1's write (#71, created at 2245 ms) finished at 2349 ms, just after it.

## Files changed

- `apps/web/src/db/read/records.ts`: `LIST_PAGE_SIZE = 500` and `listAllPaged(table, db, pageSize)`. It reads by
  primary key in pages (`orderBy(':id')`, then `where(':id').above(last)`, with `.limit`), each in Dexie's own
  read-only transaction, and filters tombstones like `listAll`. Its comment says it is not a snapshot and is only
  for callers that record table versions first (`getDerived`).
- `apps/web/src/db/index.ts`: exports `listAllPaged`.
- `apps/web/src/features/training/stats.ts`: readAllExerciseStats reads `sets` with `listAllPaged`.
- `apps/web/src/db/derived.ts` (useDerived): a new `awaitingValue` ref, set when an idle run starts with no stored
  value and `revalidateOnWrite` is false, and cleared once a value arrives. While it is set, a write no longer
  schedules another compute. If that first compute fails, the hook clears the ref and shows the failure even after
  a newer write signature, so it never waits forever.
- Tests: `apps/web/src/db/derived.k96b.test.tsx` (3), `apps/web/src/db/read/records.paged.test.ts` (4),
  `apps/web/src/features/training/stats.k96b.test.ts` (1).

## Tests

- `derived.k96b.test.tsx`:
  - `k96b-ticks`: writes that land during the mount's first compute start no second full read. It **fails on
    1485709** (2 runs, expected 1) and passes here.
  - `k96b-fresh`: with writes during the compute, the hook still ends with a fresh, correct value.
  - `k96b-retry`: after a failed first compute, the hook retries even though writes landed while it ran.
- `records.paged.test.ts`:
  - equal to `listAll` for several page sizes, with tombstones;
  - an empty table;
  - **a write queued during the scan finishes before the scan does** (the write between pages);
  - **getDerived stores a value read across a write as stale**, and the next read is fresh with the new set.
  - Mutation check: wrapping the scan in one transaction makes two of these tests fail.
- `stats.k96b.test.ts`: readAllExerciseStats never calls `toArray()` on the whole `sets` table. It **fails on
  1485709's stats.ts** and passes here.

## Perf (`scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=<p>`)

Persist is `tickSetPersistIdb` in ms, ticks 1 to 20 in order. "Report only" means the run started above load 12.

### Before (1485709)

- desktop-chromium run 1, **report only**:
  - 1x (load 25.9): 82.1, 83.1, 119.5, 41.1, 26.5, 35.2, 42.5, 52.5, 33.1, 40.6, 39.9, 38.8, 30.9, 39.6, 30, 49.1,
    22, 26.6, 19.5, 18.2. p95 83.1. UI p95 32.
  - 4x (load 20.1): 192.7, 77, 2245.1, 169.2, 139.7, 128.9, 157.9, 101.2, 78.1, 87.2, 102.3, 107.1, 74.4, 100.8,
    102.5, 95.7, 101.2, 87.2, 133.4, 103.9. p95 192.7, max 2245.1.
- desktop-chromium run 2:
  - 1x (load 9.39): 96.2, 81.2, 81.8, 83.8, 55.2, 36.8, 29.2, 33.9, 34.8, 32.3, 43.8, 31.9, 34.2, 33.2, 34.5, 46.9,
    18.4, 16.6, 19, 16.4. p95 83.8. UI 48, 32, 40, 32, twelve of 24, then 40, 40, 40, 40.
  - 4x (load 8.58): 220.8, 95.7, 2109.6, 141.2, 116.4, 116.3, 131.6, 88.5, 103.9, 85.8, 82.4, 84.4, 93.9, 91.7,
    82.8, 81.7, 88.8, 98, 92.9, 78.9. p95 220.8, max 2109.6.
  - The run reported 1 failed, 1 passed and exited 1, from a Playwright ENOENT on trace artifacts at
    browserContext.close. A second perf run in the same worktree caused it (both write test-results/q4-playwright).
    Both JSON files were written.
- desktop-chromium rerun of the 1485709 build, **report only**: 1x (load 22.25) p95 126.5, max 126.6. 4x
  (load 24.9) p95 330.5, max 2329.5 (tick 3).
- iphone-webkit (load 5.21): 38, 27, 14, 20, 23, 13, 11, 11, 11, 8, 10, 10, 12, 13, 11, 11, 17, 19, 12, 12. p95 27.
  UI p95 104.
- desktop-webkit (load 9.4): 32, 34, 18, 18, 15, 12, 13, 12, 13, 18, 11, 9, 11, 10, 14, 10, 11, 12, 11, 11. p95 32.
  UI p95 104.

### After (this branch, page size 500)

- desktop-chromium run 1:
  - 1x (load 3.73): 148.9, 116.7, 127.8, 133, 122.9, 50.3, 28.8, 33.3, 30.4, 31.4, 40.4, 29.6, 30.8, 33.9, 29.8,
    31.7, 31.5, 8.9, 16.3, 15.5. p95 133 (over budget). UI p95 32.
  - 4x (load 8.12 at start, 23 at the end): 259.3, 114.9, 289.3, 293.7, 330.1, 249.7, 154.1, 130.1, 113.9, 143.4,
    113.7, 99.5, 126.4, 100.6, 96.7, 106.4, 106.7, 147.2, 118.3, 94. p95 293.7, max 330.1.
- desktop-chromium run 2, **report only**:
  - 1x (load 16.84): 173.7, 174.6, 137, 166.1, 160.1, 148.4, 58.1, 32.9, 37.7, 42.9, 40.6, 31, 34.7, 43.1, 32.5,
    42.3, 34.8, 33.9, 18.7, 18.3. p95 173.7. UI p95 40.
  - 4x (load 13.37): 169.7, 216.2, 194.1, 192.3, 226.9, 519.9, 119.6, 144, 99.7, 92.5, 72.7, 54.5, 64.4, 59.9, 66,
    66.8, 69.2, 70.7, 60.2, 64.6. p95 226.9, max 519.9. UI p95 40.
- iphone-webkit (load 6.93): 65, 45, 29, 18, 17, 18, 33, 16, 16, 10, 13, 12, 11, 11, 13, 13, 10, 15, 14, 10. p95 45.
  UI p95 105.
- desktop-webkit (load 5.27): 45, 16, 16, 21, 11, 17, 16, 13, 10, 10, 11, 11, 10, 9, 14, 11, 9, 13, 10, 10. p95 21.
  UI p95 104.
- No logRecentFood toast failure occurred in any run.

### Variants tried and dropped

- **Page size 100** (load 19.7, report only): 1x p95 161, max 168.6. 4x p95 259.7, max 588.4. No better than 500.
- **An idle wait between pages** (`idle({ timeout: 16 })` from lib/idle.ts), two desktop-chromium runs:
  - run 1, 1x (load 8.42): 123.1, 115.7, 119.3, 122.3, 114.4, 94.1, 105.2, 49.4, then 17.6 to 43.7. p95 122.3.
    4x (load 8.31): p95 221.7, max 271; ticks 1 to 10 at 151 to 271.
  - run 2, 1x (load 7.2): 154, 131.9, 151.1, 104, 133.8, 84.6, 106.8, 85, 119.4, then 22.3 to 43.4. p95 151.1.
    4x (load 8.26): p95 227.2, max 249.1; ticks 1 to 10 at 75 to 249.
  - The compute only spreads over more ticks, and Safari's 50 ms timer fallback would add about 2 s before the
    history shows. Dropped.
- **Page size 2000**, one desktop-chromium run, **report only** (load rose from 11.6 to 30 during the run):
  - 1x (load 11.56): 562.5, 544.2, 123.8, 109.6, 97.2, 128.7, 77.6, 57.8, 73, 51.5, 66.4, 43.8, 39.4, 43.7, 53.2,
    37.4, 47, 20.1, 17.9, 29.6. p95 544.2.
  - 4x (load 28.61): p95 694.8, max 747.4.
  - A larger page makes a tick wait behind a longer read. Dropped.

## Decisions

- **Paging rather than gating the hidden inspector below lg.** Gating alone does not fix desktop, where the
  inspector is visible. On iPhone the hidden panel's compute also fills the stored value that the mobile history
  sheet reads, so gating it would make that sheet load slower, which is a visible change.
- **Not deferring the compute until the workout ends.** The inspector would show no history during an active
  workout, which is a visible change.
- **The staleness check stays correct.** getDerived records the table versions before it reads, so a write that
  lands between pages leaves the stored value stale and the next read recomputes. A test covers this.
- **Page size 500**, from the experiments above.

## Commands and results

- `npm run typecheck`: exit 0 (load about 8.7).
- `LINT_BASE=1485709 npm run lint:changed`: 7 files, exit 0.
- `npx prettier --check` on the changed files: all pass.
- Added lines over 120 characters: 0.
- `npm run check:bundle`: PASS, 6.80 KB headroom before and after.
- `npx vitest run apps/web/src/db apps/web/src/features/training --maxWorkers=2` (repo root, load 11.3): 71 files,
  825 tests passed.
- The 3 new test files on the final code: 3 files, 8 tests passed.

## Open issues and follow-ups

1. **1x early-tick contention** (above): tickSet persist p95 at 1x is over the 100 ms budget on desktop-chromium
   while the inspector's paged compute runs. Options for a follow-up: compute exercise stats incrementally (per
   exercise, through the `[exerciseId+completedAt]` index) instead of from all sets; or move the compute off the
   main thread. Both are larger than this task.
2. **The load-time single-request [sets] read** (#36 before, #33 after, about 0.95 s at 4x) is not identified. It
   is not `listAll` and not the perf harness. It can still delay tick 1 at 4x.
3. The K96 review fix round is still pending on `Kav1n/perf-k96`.
