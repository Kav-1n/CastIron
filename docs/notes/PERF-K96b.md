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
- **Trade-off (fixed in round 2, at the end of this note):** at 1x on desktop-chromium the paged compute now
  overlaps ticks 1 to 6, which take 115 to 175 ms instead of 80 to 96 ms. tickSet persist p95 at 1x rose from about
  84 ms to 122 to 174 ms, over the 100 ms budget. Before, these ticks escaped only because the single long read
  happened to end before the first tap.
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

1. **1x early-tick contention** (above): fixed in round 2 (below) by the per-exercise read.
2. **The load-time single-request [sets] read** (#36 before, #33 after, about 0.95 s at 4x) is not identified. It
   is not `listAll` and not the perf harness. It can still delay tick 1 at 4x.

## Round 2 — per-exercise stats for the logger

### Outcome

- **The fix:** `useExerciseStats(exerciseId)` now computes only that exercise's stats, through the new
  `readExerciseStats(exerciseId, db)`, cached under its own derived key `exerciseStats:<id>`. It reads the exercise's
  sets through the `[exerciseId+completedAt]` index (one short range, an unfinished set has no key), plus the same
  small tables as before (workouts, catalog, custom exercises, weigh-ins), and runs the same
  `computeAllExerciseStats` on them. The callers that pass an id are the logger's inspector and history sheet
  (`ExerciseHistoryPanel`), the exercise detail view and Progress's `ExerciseDetail`. `useExerciseStats()` with no id
  (StrengthDetail) and `getExerciseStats` keep the full map and the paged read from round 1.
- **The result is the same:** the computation groups by exercise, so one exercise's entry does not depend on the other
  exercises' sets, and `readExerciseStats` sorts the sets by id, the order `listAll` returns. A test compares it with
  the full map's entry on seeded data.
- **The staleness check is unchanged:** the per-exercise value uses the same input tables and `calcVersion` in
  getDerived, which records the table versions before it reads. Any write to `sets` leaves it stale.
- **Result:** desktop-chromium 1x tickSet persist p95 is back under budget (67.7 and 93.7 ms in two counted runs, was
  110.9 to 174 ms), and the 4x worst tick is 0.19 to 0.21 s (round 1: 0.25 to 0.52 s, 1485709: 2.1 to 2.3 s).
- **History display:** the inspector's value is stored about 1.3 s after start at 1x (before: about 2.4 s), so it
  shows earlier, not later. The first view of an exercise that has no stored per-exercise value computes it (a short
  index read). Switching the logger's focused exercise no longer finds it in the one full map; each exercise is
  computed once and then cached. No visible change otherwise; no schema, Dexie, perf spec, config, budget or timer
  change.
- Fix 2 (useDerived, round 1) and its tests are kept. The housekeeping test nit is fixed (below).

### Tried in round 2 and dropped: writes first (variant a)

- A small `lib/writeActivity.ts` counted running local writes (`runStamped`, `upsertByKey`), and `listAllPaged` waited
  before each page until no write had run for 150 ms, capped at 2 s per scan.
- desktop-chromium run 1, 1x (load 3.21): 116.7, 105.8, 95.9, 63.3, 30.3, 31.8, 33.9, 28.9, 41.8, 69.5, 30.6, 30.5,
  34.2, 82.8, 70.7, 69.8, 110.9, 16.9, 17.4, 17. p95 110.9. UI p95 24. 4x (load 4.44): p95 185.4, max 188.8.
- desktop-chromium run 2, 1x (load 6.26): 173.1, 90.2, 129.7, 99.9, 72.3, 41, 31.8, 33.5, 38.2, 93, 44.3, 55, 99.7,
  87.5, 76.6, 115.8, 31.1, 17.4, 19.6, 18. p95 129.7. UI p95 24. 4x (load 7.92): p95 240, max 275.8.
- Probe at 1x (load 5.45): the spec's gap between ticks (about 185 ms) is longer than the settle, so pages still ran
  between ticks; after the 2 s cap the rest of the scan and the 130 to 190 ms synchronous compute landed on ticks 13
  to 17, and the value was stored at 4.9 s. Housekeeping's purge also scans diaryEntries, waterLogs and then sets in
  pages during ticks 1 to 15 (baseline contention). Over budget at 1x; dropped and removed, since the logger no
  longer runs the full read.

### Perf (round 2 build, `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=<p>`)

- desktop-chromium run 1:
  - 1x (load 6.79): 71.2, 63.3, 67.7, 50.8, 33, 32.4, 33.1, 33.3, 31, 37, 31.2, 30.4, 30.9, 33.8, 37.4, 25.6, 16.2,
    17.4, 16.6, 18. **p95 67.7**, max 71.2. UI p95 40.
  - 4x (load 6.09): 191.2, 63.5, 122.4, 107.8, 124.8, 117.6, 105.5, 65.6, 78.3, 89.2, 77.8, 66.8, 71.2, 82.2, 76.5,
    76.4, 85.3, 61.5, 114.8, 86.9. p95 124.8, **max 191.2**. UI p95 40.
- desktop-chromium run 2:
  - 1x (load 6.97): 94.3, 74.9, 93.2, 93.7, 38.6, 55.1, 48.9, 34.4, 35.3, 48.3, 30.8, 41.3, 36.3, 31.1, 49.1, 35.3,
    37.6, 19.2, 18.4, 18.2. **p95 93.7**, max 94.3. UI p95 32.
  - 4x (load 7.51): 213.9, 61.3, 50.3, 103.4, 128.3, 122.4, 163.5, 132.7, 112.2, 104.9, 113, 58.7, 66.8, 62.4, 60.3,
    64.2, 61.3, 64.6, 58.4, 72.6. p95 163.5, **max 213.9**. UI p95 40.
  - Ticks 1 to 4 of run 2 (93 to 94 ms) are close to 1485709's early ticks (81 to 96 ms), which come from
    housekeeping's paged purge and the load-time [sets] read, not from the stats.
- iphone-webkit (load 6.11): 48, 35, 23, 17, 24, 22, 17, 17, 16, 16, 16, 13, 12, 13, 19, 14, 17, 15, 16, 15.
  **p95 35** (round 1: 45; 1485709: 27). UI p95 100 (round 1: 105).
- desktop-webkit:
  - run 1 (load 11.41 at start, 16.65 at the end): 46, 23, 25, 20, 28, 16, 15, 13, 17, 23, 17, 20, 15, 14, 22, 12, 17,
    17, 16, 12. **p95 28** (round 1: 21; 1485709: 32). UI p95 186, max 324.
  - run 2, **report only** (load 15.98): persist p95 28, max 67. UI p95 168.
  - Run 1 is the counted run (it started under load 12). Its p95 of 28 ms is within budget and better than
    1485709's 32 ms, but above round 1's 21 ms, which ran at load 5.27. A repeat at low load was not possible: the
    load stayed between 14 and 28 from 16:54 to 17:15 UTC, with both queue slots taken by the other project. Its UI
    p95 (186 and 168 ms, round 1: 104 ms) was measured under this load too; the logger's per-exercise read is
    smaller than round 1's paged full read, so nothing in this change adds main-thread work there. Repeat
    desktop-webkit at low load before relying on it.
- All runs passed (exit 0).

### Probes (round 2 build, desktop-chromium; timing only, both above load 12)

- 1x (load 18.85): page visible at 1135 ms, the inspector's derived value stored at 1280 to 1302 ms (1485709: the
  compute ended at 2427 ms). Ticks 1 to 5 persisted in 78 to 92 ms; their read-write transactions took 60 to 72 ms
  while housekeeping's paged purge ran (132 read-only [sets] pages from 683 to 4757 ms). From tick 7 on they took
  6 to 17 ms.
- 4x (load 15.32): visible at 2533 ms, the derived value stored at 4326 ms. Tick 1 persisted in 448 ms: its write
  (#77, 3037 to 3400 ms) waited behind #36, the load-time single-request read-only [sets] transaction (1830 to
  3379 ms, 1549 ms under this load).

### Item 4: the load-time single-request [sets] read

- Not identified (time-boxed). It is still there in the round 2 build (#36 above). Its stack is Dexie-internal (a
  table call's own transaction, not `db.transaction`), so the probe cannot name the caller. Not `listAll` (round 1)
  and not the perf harness (the harness's own reads show as `check`). It delays tick 1 at 4x only.

### Housekeeping test nit (K96 review nit 1)

- `housekeeping.paged.test.ts`: the queued id is now a page-1 row (`expired[3]`, `expired[4]`), so the test covers the
  outbox check for a row the purge has already scanned.
- Break check: with `&& queued[i] === undefined` removed from housekeeping.ts:107, "keeps a candidate restored or
  queued in the outbox between the scan and the delete" fails (expected 1199 to be 1198); the other test passes.
  Restored; `git diff apps/web/src/db/housekeeping.ts` is empty, and both tests pass.

### Files changed in round 2

- `apps/web/src/features/training/stats.ts`: `readExerciseStats`, `exerciseStatsKey`; useExerciseStats calls
  useDerived with the per-exercise key and read when it gets an id.
- `apps/web/src/features/training/stats.k96b.test.ts`: 2 new tests (equal to the full map's entry for two exercises
  with warm-ups, a tombstone, an unfinished set, an active workout and ids out of index order; null for an exercise
  without history and for `__proto__`; reads through `[exerciseId+completedAt]` and never calls the table's
  `toArray`).
- `apps/web/src/db/housekeeping.paged.test.ts`: the nit above.

### Commands and results (round 2)

- `npm run build` once (16:47), then every perf run and probe on that build.
- `npm run typecheck`: exit 0 (load about 18).
- `LINT_BASE=1485709 npm run lint:changed`: 8 files, exit 0.
- `npx prettier --check` on the changed source and test files: all pass. Added lines over 120 characters: 0.
- `npm run check:bundle`: PASS, 6.79 KB headroom (round 1: 6.80 KB).
- `npx vitest run apps/web/src/db apps/web/src/features/training --maxWorkers=2` (repo root, load 18.6): 71 files,
  827 tests passed (825 plus the 2 new).
- `npx vitest run apps/web/src/db/housekeeping.paged.test.ts`: 2 passed; 1 failed with the outbox check removed
  (above).

### Open issues (round 2)

1. The load-time single-request [sets] read (item 4) is still unnamed; it can delay tick 1 at 4x.
2. StrengthDetail still computes the full map from all sets (paged since round 1). It is not on the logger.
3. The derived table keeps one small row per exercise viewed. Nothing prunes them; each is recomputed when stale.
4. desktop-webkit has one counted run (start load 11.41, rising to 16.65); repeat it at low load.

## Round 3 (review fixes)

Review: `docs/notes/PERF-K96b-review.md` (bb3ff7c): 0 blocking, 1 major (M-1), 1 minor (m-1).

### M-1: useDerived when the key changes while mounted

- **Finding:** round 2 made the logger's inspector call useDerived with a per-exercise key, but the hook's flags
  (`computedOnce`, `awaitingValue`) were per mount. After a key change, useLiveQuery also returns the previous key's
  state until the new read lands. So focusing a second exercise while the first one's compute ran could leave the
  inspector on "Loading exercise history", show the old exercise's value under the new key, or mark the new key
  failed from the old key's late failure.
- **Fix (`apps/web/src/db/derived.ts`):**
  - `readState` returns the key it read. A live state whose key is not the current key counts as loading
    (`state = live?.key === key ? live : undefined`), so no render shows the old key's value or marks the new key
    fresh.
  - `computedOnce` became `computedKeys`, a Set of the keys whose compute started during this mount. The K68 rule
    (with `revalidateOnWrite: false`, at most one compute per key per mount once it has a value) now holds per key:
    A, then B, then back to A does not recompute A if A already has its value.
  - `awaitingValue` became `awaitingKey`, the key whose compute has no stored value yet. Round 2's rule (writes that
    land while that compute runs do not start another one) is kept for that key only; a key change clears it, so
    the old key's compute never holds back the new key's.
  - A late failure calls `setFailed` with its own signature. The signature contains the key, so the old key's
    failure never shows as the new key's error and never changes `awaitingKey` for the new key.
- **Tests (`apps/web/src/db/derived.k96b.test.tsx`, new describe "useDerived when the key changes while mounted"),
  all with `revalidateOnWrite: false` and a rerender to a new key:**
  1. Switch while A's compute runs: B ends `{ value: 101, status: 'fresh' }`; computes `[A, B]`.
  2. B has a stale stored row: after A is fresh, the switch recomputes B; computes `[A, B]`.
  3. No render under B shows A's value; B's fresh renders show B's value.
  4. A fails after the switch: B is fresh before A's failure, stays fresh, never shows `error`; computes `[A, B]`.
- **Fail-before:** with 0f89fbe's `derived.ts` and the new tests, 4 failed and 3 passed:
  1. `expected { value: undefined, …(2) } to deeply equal { value: 101, status: 'fresh', …(1) }`
  2. `expected [ 'k96b-sw2-a' ] to deeply equal [ 'k96b-sw2-a', 'k96b-sw2-b' ]`
  3. `expected true to be false`
  4. `expected { value: undefined, …(2) } to deeply equal { value: +0, status: 'fresh', …(1) }`

  With the fix: `derived.k96b.test.tsx` 7 and `derived.test.ts` 16, all passed.

### m-1: the stats test depends on the id sort

- **Finding:** the round 2 test passed with the id sort at `stats.ts:287` removed.
- **Fix (`apps/web/src/features/training/stats.k96b.test.ts`):** each completed workout gets one more bench set with
  the same `order` as another set, a later `completedAt` and a lower id. Sessions keep sets of equal `order` in input
  order, so `readExerciseStats` matches the full map's entry only when its input is in id order.
- **Shown:** with the sort line deleted, 1 failed (`expected {…(8)} to deeply equal {…(8)}`) and 2 passed. Restored;
  `git diff apps/web/src/features/training/stats.ts` is empty and all 3 pass.

### Probe: focus switch in the desktop logger (round 3 build, not committed)

- desktop-chromium, viewport 1440x900, load 8.27 (counted). Heavy profile plus an active workout with two exercises
  (Barbell Bench Press, Barbell Back Squat). The probe clicked the second exercise's card as soon as both cards
  rendered (800 ms after start, before the first history showed), then the first card 6 s later, then the second
  again. It sampled the inspector's title and panel every 40 ms.
- Before the switch (800 ms): "Barbell Bench Press — history", panel not yet showing loading or history.
- After focusing the second exercise: "Barbell Back Squat — history" at 835 ms, loading at 983 ms, history (Personal
  records) at 1275 ms, and still history at 6802 ms.
- After going back to the first: "Barbell Bench Press — history", loading at 6865 ms, history at 7045 ms, still
  history at 12861 ms.
- Second again: loading at 12921 ms, history at 12963 ms, still history at 15885 ms.
- It never stayed on "Loading exercise history". The short loading after each switch is the live read of the new
  key's stored row (40 to 180 ms).

### Perf (round 3 build, `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=desktop-chromium`)

- Run 1 (heavy.sh start load 6.97): the 1x test failed in `logRecentFood` (a toast `waitFor` timed out at
  `interactions.perf.ts:440`, after the tick loop), the flake seen in PERF-K96 on the before build too. It wrote no
  1x JSON. 4x (load 8.41): 349.3, 207.1, 352, 165.4, 128.2, 181, 162.7, 105.5, 157, 91, 75.8, 104.1, 80.2, 93.8, 83,
  86.6, 85.5, 76.1, 72.5, 121.5. p95 349.3, **max 352**. UI p95 56.
- Run 2 (heavy.sh start load 6.98), both passed:
  - 1x (load 6.66): 40.6, 109.6, 61.2, 64.3, 61.4, 49.4, 46.8, 29.6, 26.9, 30.4, 30, 33.1, 29.2, 35.3, 30.9, 28.8,
    32.3, 16.8, 15.9, 17.1. **p95 64.3** (round 2: 67.7 and 93.7), max 109.6. UI p95 40.
  - 4x (load 6.4): 245.9, 131.1, 325.1, 100, 132.9, 101.2, 93.1, 90.4, 63.7, 110, 69.5, 64.8, 63.5, 70.5, 59.6,
    79.5, 62.4, 67.5, 62.9, 62.3. p95 245.9, **max 325.1** (round 2: 191.2 and 213.9). UI p95 24.
- Same-day check on round 2's code (0f89fbe's `derived.ts`, built and run right after; **report only**, heavy.sh
  start load 13.98, harness 14.08 at 1x and 14.87 at 4x): 1x p95 84.6, max 98.6. 4x: 256.2, 346.6, 161.9, then
  82.3 to 181.8; p95 256.2, **max 346.6**. Round 2's code gave the same 4x worst ticks (0.33 to 0.35 s) as round 3's
  today, so the higher 4x worst is today's machine, not this change. For a single key the hook runs the same path as
  in round 2: the key check and the per-key Set only differ when the key changes.
- Round 3's runs 1 and 2 started under load 12 and count; the round 2 check did not. Each code ran on its own
  build; `apps/web/dist` was removed afterwards.

### Files changed in round 3

- `apps/web/src/db/derived.ts`: per-key state in useDerived (above).
- `apps/web/src/db/derived.k96b.test.tsx`: the 4 key-switch tests.
- `apps/web/src/features/training/stats.k96b.test.ts`: the equal-order set that makes the test need the id sort.

### Commands and results (round 3)

- `npx vitest run apps/web/src/db apps/web/src/features/training --maxWorkers=2` (repo root, load 6.2): 71 files,
  831 tests passed (827 plus the 4 new).
- `npm run typecheck`: exit 0 (load about 6.6).
- `LINT_BASE=1485709 npm run lint:changed`: 8 files, exit 0.
- `npx prettier --check` on the 3 changed files: all pass. Added lines over 120 characters: 0.
- `npm run build` once (17:51), then `npm run check:bundle`: PASS, 6.80 KB headroom (round 2: 6.79 KB).
- `npx playwright test e2e/training-logger.spec.ts --workers=1 --retries=0 --trace=off` alone, under `nice -n 10`:
  desktop-chromium 17 passed, 7 skipped (load 3.0); iphone-webkit 21 passed, 3 skipped (load 4.3).
- Perf: as above.

### Open issues (round 3)

1. The 4x worst tick is ticks 1 to 3, which wait behind load-time work (housekeeping's paged purge and the unnamed
   single-request [sets] read, round 2 open issue 1).
   Today they took 0.25 to 0.35 s on both round 2's and round 3's code (round 2's own runs: 0.19 to 0.21 s).
2. Round 2 open issues 2 to 4 stand.
