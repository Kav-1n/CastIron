# PERF-K96 Review

- **Reviewed branch:** `origin/Kav1n/perf-k96` at `1485709` (3 commits on `883c5d3`, 3 files)
- **Review branch:** `Kav1n/perf-k96-review` (review note only; zero app or test edits)
- **Reviewer:** Antigravity (`gemini-4-neon`)
- **Date:** 2026-12-09
- **Verdict:** **PASS WITH NITS** (ready for full CI and Batch 17 gate)
- **Counts:** 0 blocking, 0 major, 0 minor, 2 nits

## Findings

1. **[nit] `apps/web/src/db/housekeeping.paged.test.ts:94,110`** — In Test 2 (`keeps a candidate restored or queued in
   the outbox between the scan and the delete`), `queuedId` is `expired[600]` (page 3: `b-00500..b-00749`), while the
   spy inserts the outbox row right before page 1's `deleteExpired` (`b-00000..b-00249`). Today this still exercises
   `deleteExpired`'s outbox check (confirmed by Break #2 failing `1199 !== 1198`) because the read-only scan does not
   read `outbox`; however, if a future refactor skipped queued rows during the scan, `expired[600]` would no longer
   test a same-page race *between scan and delete*.
   - *Suggested fix:* Use a page-1 id for `queuedId` (e.g. `expired[4]`) — or keep both `expired[4]` and `expired[600]`
     — so both races happen strictly between page 1's scan and page 1's delete.
2. **[nit] `apps/web/src/db/housekeeping.ts:83-87` (steady-state yield trade-off)** — `yieldToEventLoop` uses
   `setTimeout(resolve, 0)`, so ~160+ purge pages run back-to-back across ticks 1–15 on Chromium (1x persist p50 rises
   from ~17 ms to 30–41 ms; 4x from 81 ms to 106–114 ms; ticks 16–20 drop back to 12–22 ms once the purge finishes).
   - *Judgment:* `PURGE_PAGE_SIZE = 250` with `setTimeout(0)` is a sound choice for a once-a-day boot-idle task
     (`apps/web/src/app/boot.ts:254-260`): it clears `< 100 ms` 1x p95 on all three engines (`66–73 ms` Chromium,
     `28–38 ms` iPhone WebKit, `31 ms` desktop WebKit), finishes in ~3 s before a short mobile session closes, and
     avoids WebKit `requestIdleCallback` quirks. No change is needed for Batch 17; if 4x p50 contention ever matters
     later, a 16–32 ms (one-frame) yield would halve tick contention while still completing in ~6–8 s.

## Scope & static checks (`883c5d3..1485709`)

- **Scope:** 3 commits (`17984a8`, `e074d77`, `1485709`), 3 files (`+409 / -17`):
  `apps/web/src/db/housekeeping.ts`, `apps/web/src/db/housekeeping.paged.test.ts` (new), `docs/notes/PERF-K96.md`.
- **Untouched:** `apps/web/src/db/housekeeping.test.ts` (byte-for-byte unchanged), `e2e/perf/*`, `scripts/perf/*`,
  Playwright configs, perf budgets, timers, Dexie schema/version, and UI.
- **Merge fit:** `git merge-tree --write-tree 1485709 origin/Kav1n/perf-measure` exited `0` (clean merge, 0 conflicts).

## Correctness, Dexie internals, sync safety, and PERF-K96b

- **Primary keys & paging (`apps/web/src/db/schema.ts:22-40`):** Every one of the 16 synced tables in
  `SYNCED_STORE_INDEXES` uses plain string primary key `id` (no compound, auto-increment, or renamed keys).
  `orderBy(':id').limit(250)` followed by `where(':id').above(last.id).limit(250)` (`open = true`) neither repeats nor
  skips keys even when page 1 deletes rows or table size is an exact multiple of 250 (next query returns `[]`, breaks).
- **Dexie `4.4.7` `Promise.all` & rollback (`housekeeping.ts:99-113`):** Verified in
  `node_modules/dexie/dist/dexie.mjs:590,1016-1025,1101-1115`: `patchGlobalPromise` is `true`, so inside a
  `db.transaction` PSD zone Dexie patches `Promise.all` to `DexiePromise.all`. Both `table.bulkGet` and
  `db.outbox.bulkGet` stay on Dexie's promise chain inside the active transaction (no early commit). Both
  `table.bulkDelete(doomed)` and `db.recordSeq.bulkDelete(doomed)` run inside the same `'rw'`
  `[name, 'outbox', 'recordSeq']` transaction, so any failure aborts and rolls back both atomically.
- **Mid-run error, lock & `meta.housekeepingAt` (`housekeeping.ts:252-312`):** `meta.housekeepingAt` is written only at
  line 273 after `purgeTombstones` and all steps succeed. `HOUSEKEEPING_LOCK` is held across the full `await runSteps`
  (never released early during yields); on a mid-purge throw, `locks.request` rejects and releases the Web Lock,
  `runHousekeeping` catches, logs `housekeeping/failed`, and returns `{ status: 'failed' }`. Because deletes per page
  are idempotent and `meta.housekeepingAt` stays unchanged, the next boot/day run finishes the remaining work cleanly.
- **Sync safety (`apps/web/src/sync/{apply,pull,push,merge,account}.ts`):** `deleteExpired` locks
  `[name, 'outbox', 'recordSeq']` in `'rw'` and re-checks both `expiredTombstone(row, cutoff)` and
  `queued[i] === undefined`. Every sync write (`write.ts`, `pull.ts:186`, `push.ts:278`) runs in `'rw'` over those same
  stores, so IndexedDB serializes them strictly. A tombstone in `outbox` (including an in-flight push, whose outbox row
  stays until `push.ts:297`), a locally restored row, or a live/merged update applied by `pullAll` cannot be purged,
  and no `recordSeq` row is orphaned or deleted for a kept record.
- **New tests (`housekeeping.paged.test.ts`):** Test 1 genuinely proves a write lands *while the purge is still paging*
  (`put('waterLogs', ...)` scheduled when the first `waterLogs` tx opens completes with `saved.deletedSoFar < 1200`,
  then verifies all 1,200 expired tombstones + `recordSeq` rows are gone while 30 recent tombstones and 20 live rows
  remain). Test 2 covers both restored and outbox-queued rows (see nit 1).
- **Interaction with PERF-K96b:** `purgeTombstones` does not bump `tableVersions` and never triggers `listAll('sets')`.
  It does not worsen PERF-K96b structurally; at most, read-only `sets` pages share disk/IPC bandwidth if
  `listAll('sets')` fires during the ~3 s boot-idle purge window.

## Break checks (all reverted; `git diff HEAD` empty after each)

- **Break 1 (old single `'rw'` walk from `883c5d3`):**
  - `npx vitest run --maxWorkers=2 apps/web/src/db/housekeeping.paged.test.ts apps/web/src/db/housekeeping.test.ts`
    (load `6.66`): **1 failed | 16 passed (17)** — Test 1 failed: `AssertionError: expected 1200 to be less than 1200`.
- **Break 2 (removed `&& queued[i] === undefined` in `deleteExpired`):**
  - `npx vitest run --maxWorkers=2 apps/web/src/db/housekeeping.paged.test.ts` (load `6.37`):
    **1 failed | 1 passed (2)** — Test 2 failed: `AssertionError: expected 1199 to be 1198`.
- **Break 3 (removed `expiredTombstone(row, cutoff)` re-check in `deleteExpired`):**
  - `npx vitest run --maxWorkers=2 apps/web/src/db/housekeeping.paged.test.ts` (load `6.37`):
    **1 failed | 1 passed (2)** — Test 2 failed: `AssertionError: expected 1199 to be 1198`.
- **Clean re-run after revert (`git diff HEAD` = 0 lines, load `6.58`):** **2 files, 17 passed (17)**.

## Perf comparison (`scripts/heavy.sh`, `npm run perf:interactions`)

- **`iphone-webkit` 1x (COUNTED, `loadStart = 9.33`, `loadEnd = 8.90`):**
  - **Review:** persist `p50 = 17.0 ms`, **`p95 = 38.0 ms`**, `max = 47.0 ms` (PASS `< 100 ms`); UI `p95 = 111.0 ms`.
    - `samplesMs`: `47, 38, 23, 23, 21, 19, 16, 19, 21, 17, 14, 18, 13, 15, 15, 15, 14, 16, 17, 15`.
  - **Author counted (`load 8.96`):** persist `p50 = 17`, `p95 = 28`, `max = 55` (before: `p95 = 621`, `max = 669`).
- **`desktop-chromium` 1x (report only, `loadStart = 14.9`, `loadEnd = 16.61`):**
  - **Review:** persist `p50 = 40.7 ms`, **`p95 = 73.4 ms`**, `max = 1420.8 ms` (PASS `< 100 ms`); UI `p95 = 24.0 ms`.
    - `samplesMs`: `1420.8, 73.4, 59.4, 51.5, 34.5, 40, 48.6, 40.7, 41.8, 50.7, 38.2, 49.8, 37.4, 42.1, 50.2, 11.9,
      30.3, 16.7, 15, 21.7` (tick 1 = PERF-K96b; ticks 16–20 drop to `11.9–30.3 ms` once purge ends).
  - **Author counted (`load 9.51 / 11.03`):** persist `p50 = 41.1 / 30`, `p95 = 66.5 / 66.4`, `max = 71.1 / 1072`
    (before: `p95 = 697.4`, `max = 1051.9`).
- **`desktop-chromium` 4x (report only, `loadStart = 16.0`, `loadEnd = 29.04`):**
  - **Review:** persist `p50 = 114.0 ms`, `p95 = 229.3 ms`, `max = 2477.4 ms`; UI `p95 = 48.0 ms`.
    - `samplesMs`: `229.3, 67.1, 2477.4, 146.1, 137.9, 176.3, 180.9, 190, 123.6, 95.7, 110.6, 98.7, 95.9, 114, 89.8,
      110.8, 149.7, 122.7, 103.6, 95.4`.
  - **Author counted (`load 9.02`):** persist `p50 = 106`, `p95 = 220.9`, `max = 2251.6` (before: `p95 = 1493`).

## Commands run

- `df -h /` — `23G` free (`61G` total, `39G` used, `64%`).
- `nice -n 10 npm ci` (load `12.65 -> 10.34`) — **PASS** (`688 packages`, `18s`).
- Break checks 1–3 + clean re-run (load `6.66 -> 6.58`) — **PASS** (all 3 breaks failed as expected; clean `17/17`).
- `npx vitest run --maxWorkers=2 apps/web/src/db apps/web/src/sync` (load `6.45 -> 8.12`) — **44 files, 744 passed**
  (`62.11s`).
- `npm run typecheck` (load `8.12`) — **PASS** (`exit 0`).
- `LINT_BASE=883c5d3 npm run lint:changed` (load `11.38`) — **PASS** (`exit 0`).
- `npx prettier --check` on the 3 changed files (load `13.44`) — **PASS**.
- Python added-line length check (`883c5d3..1485709`) — **0 lines over 120 chars**.
- `git merge-tree --write-tree 1485709 origin/Kav1n/perf-measure` — **PASS** (`exit 0`, 0 conflicts).
- `nice -n 10 npm run build` + `npm run check:bundle` (load `13.44 -> 14.77`) — **PASS** (`193.20 / 200 KB` gzip,
  `6.80 KB` headroom).
- `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=desktop-chromium` (pre-queue `20.47`, `loadStart`
  `14.9` / `16.0`, report only) — **2 passed** (`2.7m`, no `logRecentFood` flake).
- `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=iphone-webkit` (pre-queue `27.52`, `loadStart`
  `9.33`, counted) — **1 passed, 1 skipped** (`57.9s`).
