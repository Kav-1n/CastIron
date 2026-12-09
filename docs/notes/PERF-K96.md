# PERF-K96: a ticked set never waits behind housekeeping's tombstone purge

## Outcome

Done. On the heavy profile (20,064 sets), the first ticks after the logger opened waited 0.6 to 1.1 s at 1x to
persist. The cause was `purgeTombstones`: for each synced table, it held one read-write transaction over
`[table, outbox, recordSeq]` while it filtered every row. A tick's write covers `sets, outbox, meta, syncState`, so it
queued behind the purge of every table, not only `sets`. The purge now reads each table read-only, 250 rows a page by
primary key, and yields between pages. It deletes each page's candidates in a short read-write transaction that checks
each one again.

Persist p95 at 1x, counted runs only:

- desktop-chromium: 697.4 ms before, 66.5 and 66.4 ms after.
- iphone-webkit: 28 ms after. The only "before" run is report only and gave 621 ms.
- desktop-webkit: 31 ms after. The only "before" run is report only and gave 589 ms.

All three projects meet the target of p95 under 100 ms. One counted 1x Chromium run still had a single 1,072 ms tick,
and 4x Chromium still has a 2.2 s tick. The cause is a different, read-only transaction; see "Open issues".

## Transaction timeline and cause (step 1)

How it was measured:

- A throwaway Playwright probe (`e2e/k96probe/`, deleted before the commits; not committed) seeded the heavy profile
  the way `interactions.perf.ts` does.
- It wrapped `IDBDatabase.prototype.transaction` and the request methods of `IDBObjectStore` and `IDBIndex`.
- For every transaction from page load to the 20th tick, it logged the mode, the scope, `t0` (opened), first request
  success, `t1` (complete or abort) and the connection. `c1` is the app; `c2` is the harness-style persist poll.
- It ran on the baseline build of 883c5d3.

Baseline, desktop-chromium 1x (load 10.4). Ticks 1 and 3 were slow (710 and 1,036 ms); every other tick was 16 to 38 ms.

- #29, read-write `[diaryEntries, outbox, recordSeq]`, 500 → 2,710 ms (2,210 ms): the purge's filter scan of
  diaryEntries.
- #94, tick 1's read-write `[sets, outbox, meta, syncState]`, opened at 2,020 ms: its first request ran at 2,713 ms,
  just after #29 completed, so the tick waited 693 ms.
- #99 to #123, the purge of customFoods, recipes, savedMeals, waterLogs (111 ms), dayStatus, bodyMetrics, checkIns,
  targets, settings and workouts: 2,710 → 2,966 ms.
- #124, read-write `[sets, outbox, recordSeq]`, 2,966 → 4,041 ms (1,075 ms): the purge of sets.
- #129, tick 3's write, opened at 4,042 ms once #124 completed. The persist poll #126 (opened at 2,996) waited
  1,047 ms behind #124.
- Unrelated stores also stalled while a scan ran: a diagnostics write (#73) waited 1,965 ms, and the logger's mount
  reads (#79 to #83) took 1,130 ms each. The filter's cursor callback runs on the main thread for every row.

Baseline, iphone-webkit 1x (load 9.25). The same pattern: ticks 1 and 2 were slow (644 and 686 ms); ticks 3 to 20 were
12 to 20 ms.

- #96, the purge of diaryEntries, 1,749 → 2,453 ms (704 ms). Tick 1's write #107, opened at 1,825 ms, first ran at
  2,454 ms.
- #129, the purge of sets, 2,688 → 3,384 ms (696 ms). Tick 2's poll #130 and its write waited until 3,384 ms.

Other long transactions checked and ruled out as the cause of a slow tick:

- `loadCatalog` (read-write `catalogExercises`, 248 to 271 ms, 142 requests) is not in the tick's scope.
- trimFoodCache, sweepDismissedOrders, setMeta and checkSettings were all short (under 20 ms).
- The logger's mount reads ended before the first tick.

After the fix (same probe, build of this branch):

- desktop-chromium 1x (load 12.04): no transaction over `sets`, `outbox` or `meta` waited behind housekeeping. Tick
  persist max was 91 ms (ticks 1 to 3 were 91, 79 and 84 ms; the rest 18 to 68 ms).
- iphone-webkit 1x (load 10.26): tick persist max was 39 ms.
- The seed has no expired tombstones, so no delete transaction ran. Each page read is a short read-only transaction.

## Files changed

- `apps/web/src/db/housekeeping.ts`: `purgeTombstones` is rewritten. The new helpers are `expiredTombstone`,
  `PURGE_PAGE_SIZE` (exported, 250), `yieldToEventLoop` and `deleteExpired`. The rest of the file is unchanged.
- `apps/web/src/db/housekeeping.paged.test.ts` (new): two tests. The existing `housekeeping.test.ts` is unchanged.
- `docs/notes/PERF-K96.md` (this note).

No UI change, so there are no pictures.

## Before and after (step a)

How to read these results:

- Each line gives the persist samples (`tickSetPersistIdb.samplesMs`), then the UI samples (`tickSet.samplesMs`).
- "Load" is the harness's `loadStart.load1m`, taken from the JSON. heavy.sh also printed the load when the slot
  started; where the two differ across 12, both are given. Any run whose start was above 12 is report only.
- The "before" builds use 883c5d3; the "after" builds use this branch.
- The before Chromium 1x of the first loop failed in `logRecentFood` (a toast `waitFor` timed out at
  `interactions.perf.ts:440`, after the tick loop). That run started at load 10.3 while another project's E2E held the
  other slot. It wrote no 1x JSON, so it was rerun: "before, run 2".

desktop-chromium 1x:

- Before, run 2 (load 10.96; heavy.sh 11.56), counted. Persist p50 17.1, p95 697.4, max 1,051.9.
  - Persist: 697.4, 20.1, 1051.9, 16.6, 17.5, 19.3, 15.8, 17.1, 17.2, 16.2, 16.1, 16.4, 18.4, 16.1, 18.4, 14.2,
    11.2, 16.8, 17.5, 30.3.
  - UI: 24 ×14, 16, 16, 16, 40, 40, 40 (p95 40).
- After, run 1 (load 9.51; heavy.sh 9.08), counted. Persist p50 41.1, p95 66.5, max 71.1.
  - Persist: 65.7, 71.1, 66.4, 66.5, 52.1, 30.7, 41.1, 38.8, 40.4, 43.2, 44.8, 41.3, 49.2, 39.8, 41.3, 34, 16,
    18.9, 17.9, 21.
  - UI: 16, 40, 16, 24, 40, 24, 16, 24, 32, 24, 24, 24, 32, 24, 24, 24, 16, 24, 40, 24 (p95 40).
- After, run 2 (load 11.03; heavy.sh 11.82), counted. Persist p50 30, p95 66.4, max 1,072.
  - Persist: 17.8, 1072, 64.4, 64.3, 66.4, 51, 34, 30.2, 28.4, 29.2, 30.9, 28, 29.1, 32.9, 30, 55.1, 17.5, 16.4,
    16.8, 19.3.
  - UI: 16, 40, then 24 ×14, 32, 24, 24, 24 (p95 32).
  - Tick 2 is the read-only full-table read described under "Open issues", not the purge.

desktop-chromium 4x:

- Before, run 1 (load 12.61), report only. Persist p50 79.4, p95 410.4, max 5,042.1.
  - Persist: 410.4, 102.4, 5042.1, 192.2, 160.7, 127.8, 71, 65.9, 68.8, 68.9, 70.6, 80.5, 79.4, 153.1, 79, 81.7,
    71.6, 65.7, 76, 83.2.
  - UI: p95 64.
- Before, run 2 (load 9.05), counted. Persist p50 81.1, p95 1,493, max 2,055.5.
  - Persist: 179.2, 110.4, 2055.5, 1493, 78.3, 89.8, 84.5, 81.1, 75.2, 82.1, 82.2, 73, 78.2, 85.7, 72.6, 63.7, 72,
    73.9, 94.5, 56.9.
  - UI: 48, 40, 40, 24, 16, 32, 24, 56, 48, 40, 40, 32, 40, 48, 32, 24, 24, 24, 32, 32 (p95 48).
- After, run 1 (load 12.68), report only. Persist p50 86.4, p95 215.3, max 2,079.
  - Persist: 215.3, 102, 2079, 140.4, 152.6, 107.3, 106.1, 93.4, 49.5, 61.3, 89.4, 75.2, 62, 77.5, 67.6, 72.9,
    115.8, 63.3, 74, 86.4.
  - UI: p95 32.
- After, run 2 (load 9.02), counted. Persist p50 106, p95 220.9, max 2,251.6.
  - Persist: 220.9, 2251.6, 181.1, 145.2, 198.2, 186.1, 138.4, 80.3, 106, 78.5, 96, 113.8, 84.6, 118.2, 91, 105.1,
    106.1, 101.2, 88.3, 65.6.
  - UI: 96, 48, 32, 32, 24, 48, 24, 40, 24, 24, 32, 24, 32, 24, 32, 24, 32, 24, 16, 32 (p95 48).
  - The p95 fell from 1,493 to 220.9 ms. The one tick over 1 s is the open issue below.

iphone-webkit 1x:

- Before (load 11.4; heavy.sh 12.84), report only. Persist p50 16, p95 621, max 669.
  - Persist: 621, 669, 18, 15, 15, 17, 18, 17, 13, 15, 17, 15, 18, 15, 19, 15, 14, 16, 17, 13.
  - UI: 878, 858, 90, 81, 74, 73, 90, 89, 57, 70, 112, 74, 90, 58, 69, 74, 73, 96, 83, 74 (p95 858).
  - The probe's counted baseline (load 9.25) showed the same pattern: ticks 1 and 2 at 644 and 686 ms.
- After, run 1 (load 14.09; heavy.sh 9.05), report only. Persist p50 19, p95 43, max 640.
  - Persist: 640, 43, 37, 30, 24, 28, 39, 19, 19, 19, 16, 16, 16, 30, 17, 18, 16, 24, 17, 17.
  - UI: p95 143, max 994.
- After, run 2 (load 8.96; heavy.sh 9.33), counted. Persist p50 17, p95 28, max 55.
  - Persist: 55, 28, 21, 19, 22, 19, 19, 15, 18, 14, 14, 17, 18, 14, 17, 18, 11, 15, 14, 17.
  - UI: 129, 111, 80, 92, 72, 103, 77, 89, 76, 58, 90, 83, 89, 73, 70, 104, 74, 89, 58, 77 (p95 111).

desktop-webkit 1x:

- Before (load 11.89; heavy.sh 13.30), report only. Persist p50 16, p95 589, max 1,099.
  - Persist: 1099, 589, 18, 17, 18, 15, 15, 13, 18, 16, 11, 19, 17, 12, 13, 22, 16, 12, 13, 17.
  - UI: 1565, 842, 106, 104, 100, 124, 92, 107, 108, 107, 89, 106, 109, 94, 94, 103, 93, 94, 103, 115 (p95 842).
- After (load 9.49; heavy.sh 10.88), counted. Persist p50 15, p95 31, max 46.
  - Persist: 46, 31, 14, 16, 15, 10, 16, 12, 9, 9, 12, 15, 13, 13, 19, 21, 17, 19, 14, 15.
  - UI: 145, 108, 92, 102, 90, 79, 94, 90, 82, 85, 90, 91, 100, 92, 133, 118, 108, 101, 97, 96 (p95 133).

The WebKit UI samples for ticks 1 and 2 also fell: on iphone-webkit from 878 and 858 ms to 129 and 111 ms, and on
desktop-webkit from 1,565 and 842 ms to 145 and 108 ms. The old filter scan ran its per-row callback on the main
thread and so blocked rendering too. (The WebKit tickSet budget
itself is K97's subject.)

## Tests and commands (steps b and c)

- Fail on the old code, pass on the new (step b). The new test was run against `git show
  883c5d3:apps/web/src/db/housekeeping.ts`, copied in place for the run and then restored:
  - Command: `npx vitest run src/db/housekeeping --maxWorkers=2`.
  - On the old code: "lets a write to the same table land before the purge has finished scanning it" failed with
    `AssertionError: expected 1200 to be less than 1200`, because the old purge deleted every expired tombstone
    before the write could start. "Tests 1 failed | 16 passed (17)".
  - On the new code: "Tests 17 passed (17)". The 15 existing housekeeping tests are unchanged and pass.
- `npx vitest run apps/web/src/db apps/web/src/app/boot --maxWorkers=2` from the repo root: "Test Files 27 passed (27)",
  "Tests 455 passed (455)".
  - A run from `apps/web` fails `eslint.security.test.ts` and `import-rules.test.ts`, which resolve paths from the repo
    root ("apps/web/apps/web/src/main.tsx"). That is how those tests work, not a regression; from the root they pass.
- `npm run typecheck`: pass.
- `LINT_BASE=origin/Kav1n/feat-fitness-nutrition-app npm run lint:changed`: pass.
- `npm run check:bundle`: PASS, 6.79 KB headroom on the 883c5d3 build and 6.80 KB on this branch.
- `npx prettier --check` on the two changed source files and this note: pass.
- No added line is over 120 characters (checked with Python `len`).
- Perf (step a): `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=<p>`, as listed above. There was
  one `npm run build` per side, and no data:build or strict-run.sh.

## Decisions

- **Page by primary key, read-only.** Each page is
  `orderBy(':id').limit(250)`, then `where(':id').above(lastId).limit(250)`, in its own `'r'` transaction over that
  table only. A read-only page does not include `outbox`, so a tick's write never waits for more than one page read.
  Paging by key rather than by offset keeps each page an index seek, and rows deleted between pages cannot shift it.
- **Page size 250.** The 20,064 sets take 81 pages. In the probes after the fix, no tick waited behind a page read,
  and the cost of a transaction per page is small next to the rows it reads.
- **Yield with `setTimeout(0)` between pages.** This lets queued transactions (a tick, the persist poll) start and
  lets the browser render. A microtask would not let IndexedDB's queue move.
- **Check again before deleting.** `deleteExpired` opens read-write `[table, outbox, recordSeq]` for one page's
  candidates only. It bulk-reads the rows and their outbox rows, keeps any row that is no longer an expired tombstone
  (restored or edited since the scan) or that now has an outbox row, and then bulk-deletes the rest and their
  `recordSeq` rows.
- **Behaviour kept as it was.** Housekeeping's return value, its once-a-day rule, its lock, the 90-day TTL and the
  rule that queued records are never purged are all unchanged. No transaction outside the purge changed.
- **No schema or Dexie version change.** A proposal only: an index on `deleted` (or `[deleted+id]`) per synced table
  would let the scan read only tombstones instead of every row. That is a schema change, so it is not done here.
- **The new test file.** The new tests sit in `housekeeping.paged.test.ts` so that `housekeeping.test.ts` stays
  byte-for-byte unchanged. Test 1 uses `waterLogs` (any synced table shows the same scope conflict) with 1,200 expired
  tombstones across 5 pages, 30 recent tombstones and 20 live rows. It also checks the `recordSeq` cleanup across
  pages.

## Open issues and follow-ups

- **A read-only full read of `sets` can still delay a tick** (proposed follow-up, PERF-K96b).
  - In the 4x probe after the fix (load 22.8, so report only), tick 3 waited 2.28 s behind #116: a read-only `[sets]`
    transaction with one request, opened right after tick 2's write. Its first result took 1.43 s and it completed
    after 2.36 s.
  - That is a `listAll('sets')` (`getAll` of all 20,064 rows): IndexedDB holds a later read-write transaction until
    an overlapping earlier read-only one finishes.
  - The likely callers are the derived-cache recomputes that read every set after a set changes:
    - `readWorkoutSummaries` (training/history/workoutSummaries.ts:194);
    - `readStrengthHistory` and `readWeeklyVolume` (progress/derived.ts:47 and :60);
    - training/stats.ts:218;
    - useRecentPrs.ts:21.
  - The same read is the most likely cause of the single 1,072 ms tick in the second counted 1x Chromium run.
  - The minified stack does not name the caller; a probe with a source-mapped build would.
  - Fix idea: read these inputs in short read-only pages too (as here), or update the derived values incrementally
    from the changed sets. Paging a read inside a `liveQuery` loses Dexie's zone after a `setTimeout`, so the paged
    reader belongs only on the non-live recompute paths. The fix also has to keep the derived cache's staleness check
    correct when a write lands between pages.
  - Not done here: it touches feature code outside this task's scope, and the 1x target is met without it.
- **The baseline Chromium 1x run failed in `logRecentFood`** (a toast `waitFor` timed out) while another project's E2E
  run held the other heavy slot. The rerun passed. If it happens again, it is a harness flake to look at in the perf
  spec, which this task may not edit.
- **The "before" WebKit runs are report only** because heavy.sh started them above load 12, although the harness's own
  `loadStart` was 11.4 and 11.89. The counted probe baseline on iphone-webkit (load 9.25) agrees with them.
- The probe and all test-results were deleted. Nothing was left under /tmp.
