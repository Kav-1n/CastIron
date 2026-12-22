# PERF-K96d review

Reviewed `f5995e97..2167b52a` on `Kav1n/perf-k96d-review`. No product code or existing test was changed.

## Verdict

**PASS WITH NITS**: 0 blocking, 0 major, 2 minor, 3 nits.

## Findings

1. **Minor: "Reload data bundles" no longer repairs missing catalog rows.** `apps/web/src/db/catalog.ts:232`.
   `reloadCatalog()` (Diagnostics, `DiagnosticsPage.tsx:390`) runs the same load as an app start, so once
   `countsVerified` is true it reads no counts. Scenario: the counts were verified, rows are later lost (a relaxed chunk
   that never reached disk), the user presses the button: it says "Data bundles reloaded.", the result is `unchanged`
   and the rows stay missing until a bundle's hash changes. At f5995e97 every load counted, so the button repaired it.
   Confirmed with a throwaway test: 600 foods, verify, delete 200, load: `unchanged`, 400 rows. Suggested fix: the
   manual reload forces the count check.
2. **Minor: a failed catalog-list read is silent.** `apps/web/src/db/catalogExerciseList.ts:75-79`. The old
   `useLiveQuery` threw a failed read to the error boundary; `useCatalogExercises` swallows it, logs nothing and does
   not retry while mounted. Scenario: the first read rejects (IndexedDB error): the exercise library and logger stay
   in their loading state until a remount or the next catalog version.
3. **Nit: three behaviours have no test** (the mutations N2, N3 and N4 below survived): the `active` guard that drops
   a superseded read, the array copy in `listAllVersioned`, and reading the version before the rows. The code is right
   in all three.
4. **Nit: history stays in memory after a wipe.** `apps/web/src/db/versionedRead.ts:31`. `wipeSyncedStores` and
   `deleteDatabase` do not clear `kept`, so rows of the wiped account stay referenced for up to 60 s. They are never
   served (new version or new database handle).
5. **Nit: "every write bumps the version" is not true.** `versionedRead.ts:9-10` (and the author's note). The
   tombstone purge (`housekeeping.ts:97-118`) deletes rows without a bump. Harmless, because `listAll` drops
   tombstones, but do not copy the sentence into ARCHITECTURE unqualified.

## Review answers

- **Staleness.** A data release, a source change and a count repair all write a new `loadedAt`, so the list key
  changes. Before the first load the store is read once per mount and again at the swap. A second tab follows through
  the live query on `meta.catalog` and the versions stored in `meta`. A wipe keeps the catalog and bumps every synced
  table. No screen was found that keeps old catalog data, apart from the failed read (finding 2).
- **`listAllVersioned` write paths.** Read: `write.ts` (local writes and `putMergedMany`, which import uses),
  `sync/pull.ts` (apply and the unseen pass), `sync/push.ts` (conflict apply), `sync/merge.ts`, `sync/account.ts` with
  `db/account.ts` (wipe, delete database) and `housekeeping.ts`. Each change to a live row bumps the table version in
  its transaction; the exception is finding 5. Callers get a new array; the records are shared, and no current caller
  mutates them.
- **`countsVerified`.** Every load that writes a bundle builds `meta.catalog` without it; a mismatch on the first
  start still reloads.
- **`readExerciseStats(id)`.** Same inputs as before for that exercise: deleted workouts and deleted custom rows are
  still dropped, defaults still applied.
- **Gym test.** Stricter than before: it waits for the button inside the named region instead of accepting any match
  on the sheet.
- **Trace and budgets.** No `zzK96c` or `installK96c` in code at 2167b52a; no change under `e2e/` or `scripts/`, and
  no budget changed. `vite.config.ts` only adds the two new modules to the `today-shared` group.

## Mutations (mine)

Each applied alone, run over six related test files (56 tests), restored with `git checkout -- <file>`.

| Mutation | Result |
|---|---|
| N1 `catalogVersionKey` drops `loadedAt` | killed (3 failed) |
| N2 `useCatalogExercises` applies a superseded read (no `active` guard) | **survived** |
| N3 `listAllVersioned` returns the kept array, not a copy | **survived** |
| N4 `listAllVersioned` takes the version after reading the rows | **survived** |
| N5 `listAllVersioned` ignores the database handle | killed (1) |
| N6 a failed shared catalog read is kept | killed (1) |
| N7 `readExerciseStats` reads only the first workout | killed (1) |

## Part A checks

| Command | Result |
|---|---|
| `npx prettier --check` on the changed files | clean |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=587fd104 npm run lint:changed` | exit 0, 21 files |
| `npx vitest run apps/web/src/{db,features/training,features/today,features/progress} --maxWorkers=2` (repo root) | 113 files, 1150/1150 |
| `npm run build` (heavy.sh, sample data) | exit 0 |
| `npm run check:bundle` | PASS, 15.69 KB headroom |
| `npm run perf:chunks` | exit 0, Today cards 5/6 lazy, depth 3/4, 0 cycles |
| `training-logger.spec.ts` desktop-chromium / iphone-webkit | 17 passed, 7 skipped / 21 passed, 3 skipped |
| `progress-exercise.spec.ts` desktop-chromium / iphone-webkit | 8 passed / 5 passed, 3 skipped |
| `nutrition-today.spec.ts` desktop-chromium / iphone-webkit | 3 passed / 3 passed |

E2E specs ran one at a time through heavy.sh with `--workers=1 --retries=0` under `dbus-run-session`.

## Merge check (`git merge-tree --write-tree 2167b52a <branch>`, nothing resolved)

| Branch (`Kav1n/`) | Tip | Result |
|---|---|---|
| feat-fitness-nutrition-app | 90f587f0 | clean |
| wipe-epoch | e2f9985b | clean |
| perf-chunks | 7f436280 | **conflict** in `apps/web/vite.config.ts` |
| perf-k96c-review | ef531896 | clean |
| clock-parse | df08b630 | clean |
| pal-note | f2f850a0 | clean |
| catalog-notice | 2a956c02 | clean |
| wipe-xtab | a367fbbc | clean |
| test-fd9-type | 51ce6acc | clean |
| k99-ready | 1df2f851 | clean |

Whoever resolves the `perf-chunks` conflict must keep `catalogExerciseList` and `versionedRead` in the chunk group
that holds the other `db/` modules, then rerun `npm run perf:chunks`.

## Part B: speed measurement, before against after

2026-12-22, 00:01 to about 00:33 UTC, on the 4-CPU server, after the coordinator paused the other worker.

### Result

- **desktop-chromium:** set saves over 100 ms went from 3 of 192 to 0 of 197. The median of each run's worst save went
  from 99.7 to 72 ms. The median save did not change (about 25 ms).
- **iphone-webkit:** 2 of 151 before and 2 of 150 after. The two slow saves after are 465 and 1,249 ms **before** the
  catalog swap, while the rows are being written, which this change does not target. From 100 ms before to 1,000 ms
  after the swap the worst save per run had a median of 88 ms before and 24.5 ms after (maximum 118 against 38).
- **Noise:** the ranges of the per-run worst save overlap on both browsers. An exact permutation test on the six per-run
  values gives p = 0.12 (chromium, worst save), 0.22 (chromium, swap window), 0.54 (webkit, worst save) and 0.054
  (webkit, swap window). The direction matches the fix, but six runs per side do not establish it.
- **Count check:** the second start after a load makes no count reads after the change (6 of 6 runs on each browser).
  Before it spent a median 41.5 ms (27 to 48) on iphone-webkit and 1.2 ms on desktop-chromium. The first start still
  reads them: median 25 ms before and 30.5 ms after on webkit (ranges overlap), 1.8 ms on chromium on both.

### Method

- Before = f5995e97, after = 2167b52a. One `npm run build` of each, after `npm run data:build` from the cached
  sources: manifest source `full`, 13,390 foods, 903 exercises, identical bundle hashes in both. Each run served its
  saved build through `STATIC_DIR`. `countsVerified` appears only in the after build, and at run time `meta.catalog`
  had it only in after runs.
- Probe: the c93ea14f probe without its IndexedDB trace (kept as `.shots/perf-k96d-review/zz-k96d-review.perf.ts`,
  SHA-256 `a0266862…dd13e0`, one file for both versions; not committed). Fresh browser profile per run, two-year heavy
  profile (20,065 sets), no catalog stored before the first boot. The first navigation is the logger; it ticks one set
  on and off, polling a second IndexedDB connection every 5 ms, for at least 20 ticks and until 4 s after the catalog
  swap. Then two reloads for the two starts after the load.
- The count check is timed by a small wrapper around `IDBObjectStore.count`, prepended to the served catalog worker
  script for the two reloads only. The first boot is uninstrumented. The value is first count request to last result.
- The seed helper is bundled from the checked-out tree (2167b52a) for both versions; the diff does not touch it.
- Runs alternate before, after. Each went through heavy.sh alone and waited for a 1-minute load below 0.5 (recorded
  per run below). One validation run per version and browser came first and is not counted. All 24 counted runs
  passed; none was discarded or repeated.
- "Swap" below is `meta.catalog.loadedAt`; a tick's offset is its click time minus that. All times are ms.

### Every run

#### desktop-chromium

| Run | Load | Ticks | Median tick | Worst tick | Ticks > 100 ms (ms at offset from swap) | Count check, 1st start | Count check, 2nd start |
|---|---|---|---|---|---|---|---|
| before 1 | 0.46 | 31 | 25.1 | 106.2 | 106.2 at -6 | 5.5 | 0.9 |
| after 1 | 0.47 | 33 | 24.9 | 74.7 | none | 1.3 | 0 |
| before 2 | 0.48 | 33 | 24.8 | 115.7 | 115.7 at +298 | 1.8 | 1.4 |
| after 2 | 0.49 | 32 | 24.8 | 86.3 | none | 2.6 | 0 |
| before 3 | 0.49 | 31 | 25.2 | 51.2 | none | 1.9 | 1.1 |
| after 3 | 0.47 | 33 | 25.1 | 77.1 | none | 1.7 | 0 |
| before 4 | 0.47 | 31 | 25.4 | 107 | 107 at +427 | 1.3 | 1.2 |
| after 4 | 0.48 | 32 | 25.6 | 69.2 | none | 2.5 | 0 |
| before 5 | 0.46 | 34 | 25.2 | 93.2 | none | 1.8 | 2.2 |
| after 5 | 0.49 | 32 | 24.1 | 43.4 | none | 1 | 0 |
| before 6 | 0.45 | 32 | 23.5 | 56.7 | none | 1.2 | 1.2 |
| after 6 | 0.48 | 35 | 24.3 | 42.9 | none | 1.9 | 0 |

Each cell is median / worst / range.

| Measure | Before | After |
|---|---|---|
| Worst tick per run | 99.7 / 115.7 / 51.2–115.7 | 72 / 86.3 / 42.9–86.3 |
| Median tick per run | 25.1 / 25.4 / 23.5–25.4 | 24.8 / 25.6 / 24.1–25.6 |
| Worst tick per run, -100 to +1000 ms around the swap | 99.7 / 115.7 / 27–115.7 | 72 / 86.3 / 24.8–86.3 |
| Tick to painted checkbox, worst per run | 126.8 / 132.9 / 67.4–132.9 | 86.1 / 103.3 / 59.9–103.3 |
| Count check, 1st start after a load | 1.8 / 5.5 / 1.2–5.5 | 1.8 / 2.6 / 1–2.6 |
| Count check, 2nd start after a load | 1.2 / 2.2 / 0.9–2.2 | 0 / 0 / 0–0 |
| Set saves over 100 ms | 3 of 192 | 0 of 197 |
| Paints over 100 ms | 5 | 1 |
| All ticks, median | 24.9 | 24.7 |

#### iphone-webkit

| Run | Load | Ticks | Median tick | Worst tick | Ticks > 100 ms (ms at offset from swap) | Count check, 1st start | Count check, 2nd start |
|---|---|---|---|---|---|---|---|
| before 1 | 0.46 | 25 | 11 | 56 | none | 32 | 35 |
| after 1 | 0.46 | 25 | 13 | 58 | none | 24 | 0 |
| before 2 | 0.46 | 25 | 12 | 118 | 118 at -68 | 25 | 27 |
| after 2 | 0.49 | 25 | 12 | 53 | none | 25 | 0 |
| before 3 | 0.47 | 25 | 11 | 52 | none | 24 | 46 |
| after 3 | 0.47 | 25 | 12 | 56 | none | 40 | 0 |
| before 4 | 0.47 | 26 | 12 | 83 | none | 24 | 48 |
| after 4 | 0.48 | 25 | 13 | 112 | 112 at -465 | 25 | 0 |
| before 5 | 0.46 | 25 | 13 | 114 | 114 at -12 | 36 | 42 |
| after 5 | 0.48 | 25 | 13 | 127 | 127 at -1249 | 36 | 0 |
| before 6 | 0.49 | 25 | 13 | 93 | none | 25 | 41 |
| after 6 | 0.49 | 25 | 13 | 42 | none | 43 | 0 |

Each cell is median / worst / range.

| Measure | Before | After |
|---|---|---|
| Worst tick per run | 88 / 118 / 52–118 | 57 / 127 / 42–127 |
| Median tick per run | 12 / 13 / 11–13 | 13 / 13 / 12–13 |
| Worst tick per run, -100 to +1000 ms around the swap | 88 / 118 / 18–118 | 24.5 / 38 / 18–38 |
| Tick to painted checkbox, worst per run | 170 / 263 / 100–263 | 93 / 162 / 83–162 |
| Count check, 1st start after a load | 25 / 36 / 24–36 | 30.5 / 43 / 24–43 |
| Count check, 2nd start after a load | 41.5 / 48 / 27–48 | 0 / 0 / 0–0 |
| Set saves over 100 ms | 2 of 151 | 2 of 150 |
| Paints over 100 ms | 8 | 4 |
| All ticks, median | 12 | 13 |

### Can this count as the K96 "quiet" run?

**No.** The server was quiet, and by the K96 measure (p95 of the first 20 saves) every run on both browsers is under
100 ms: per run 42.7 to 98.6 before and 38.5 to 60 after on chromium, 36 to 76 before and 40 to 68 after on webkit. But:

- it used this review probe, not `npm run perf:interactions`;
- desktop-webkit and the 4x CPU case were not run;
- it measured branch builds, not the merged gate build;
- Linux WebKit is not an iPhone.

The baseline also passes that p95 here, so this run does not show that the change is what meets the budget. K96 is
left open.

Raw results, logs, load records and both builds are in the git-ignored `.shots/perf-k96d-review/`.

## Re-check 1

2026-12-22. Reviewed `8139c8d2..a5e0633a` (`7983a00c`, `39429629`, `a5e0633a`). No product code or test was changed.
No speed measurement.

### Verdict

**PASS WITH NITS**: 0 blocking, 0 major, 0 minor, 3 nits. All five findings are fixed; finding 4 has the small
remainder in nit 2.

| Finding | State |
|---|---|
| 1 manual reload does not repair | fixed |
| 2 failed list read is silent | fixed |
| 3 untested behaviour (N2, N3, N4) | fixed, all three now killed |
| 4 history kept after a wipe | fixed in the wiping tab |
| 5 "every write bumps the version" | fixed (`versionedRead.ts:12-13` and the author's note) |

### New nits

1. **A manual repair that fails is forgotten.** `apps/web/src/db/catalog.ts:233-250`. The reload finds the missing
   rows, the bundle fetch fails, and `countsVerified` stays true, so later ordinary starts do not count. Throwaway
   test: 600 foods, verify, delete 200, reload with the foods fetch failing: `failed`, flag `true`, next start
   `unchanged`, 400 rows. Another press (or a changed bundle) repairs it. `DiagnosticsPage.tsx:390` also says "Data
   bundles reloaded." on `failed`, which is older than this branch. Possible fix: clear the flag on a mismatch before
   fetching.
2. **Other open tabs keep history until the timer.** `resetVersionedReads` runs only in the tab that wipes or deletes.
   Another tab keeps its rows for up to 60 s. They are not served: after a wipe the version differs, and after a
   deletion its connection is closed (`open.ts`, `versionchange`), so the version read fails first.
3. **Two timer cancels have no test.** Removing `clearTimeout` on replacement (`versionedRead.ts:50`) or on a failed
   read (`:60`) passes all tests. Only memory retention would change; `forget` checks the entry's identity.

### Cases checked

- **Manual reload during a running load:** it waits, then runs its own counting load. `loadCatalog` and two reloads
  started together gave `unchanged`, `updated`, `unchanged` and 600 rows, with no loop. A load in another tab holds
  the Web Lock, so the reload runs after it.
- **Manual reload offline:** with every fetch failing it returns `failed` and changes nothing. In the installed app
  the service worker precaches the manifest and the food and exercise bundles (`sw.ts`), so a repair can work
  offline; that path was read, not run.
- **Ordinary start:** no count reads once verified (the author's test, and `verifyCounts` is sent only by
  `reloadCatalog`).
- **Failed first read:** it throws to the boundary; a remount reads again, because a failed read is not kept. No loop:
  no boundary resets by itself. A new catalog version does not reach an errored component; the user needs "Try again"
  or a remount. The route boundary does not reset on navigation, which is older than this branch.
- **Failed later read:** mounted rows stay and `exercises.read.failed` is logged; a new version reads again. A sheet
  that mounts while the current version's read is failing can still throw, as the old `useLiveQuery` did. If the only
  earlier read was the empty pre-load one, the empty list stays until the next version or mount.
- **Read in flight during a wipe:** throwaway test: the entry is dropped at commit, the waiting caller gets its rows,
  nothing is kept afterwards and the next call returns the wiped table.

### History filter wait (`39429629`)

A real timing fix, not a weaker check: `findByRole` still fails if the Program button never appears, and no assertion
changed. The button comes from the `programs` query, which is independent of the rows the test waited for. With the
old line, the test run alone failed 8 of 8 on this tip, and 8 of 8 with `data.ts`, `gyms.ts` and `stats.ts` put back
to f5995e97, so the race predates the branch. The branch changes no file under `history/`; History's only changed
input is `useAllExercises`, which now reads `meta.catalog` and then the list once, where the old hook could read the
whole list twice (on mount and when the status became ready). From the code, no added flicker and no meaningful
slowdown; History was not timed.

### Mutations

Run over seven test files (71 tests), each restored with `git checkout -- <file>`.

| Mutation | Result |
|---|---|
| N2 superseded read applied | killed |
| N3 kept array returned without a copy | killed |
| N4 version taken after the rows | killed |
| R1 throw on a failure even with rows mounted | killed |
| R2 manual reload joins the running load | killed |
| R3 replaced entry's timer not cancelled | **survived** (nit 3) |
| R4 reset leaves the timers | killed (2) |
| R5 failed read's timer not cancelled | **survived** (nit 3) |

### Checks

| Command | Result |
|---|---|
| Prettier on the changed files | clean |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=587fd104 npm run lint:changed` | exit 0, 29 files |
| Vitest, repo root: db, training, today, progress, settings/diagnostics, `--maxWorkers=2` | 114 files, 1163/1163 |
| `npm run build` (heavy.sh) | exit 0 |
| `npm run check:bundle` | PASS, 15.66 KB headroom |
| `npm run perf:chunks` | exit 0, Today cards 5/6 lazy, depth 3/4, 0 cycles |
| `training-logger.spec.ts` desktop-chromium (heavy.sh) | 17 passed, 7 skipped |
| `training-logger.spec.ts` iphone-webkit (heavy.sh) | 21 passed, 3 skipped |

### Merge check (`git merge-tree --write-tree a5e0633a <branch>`, nothing resolved)

| Branch (`Kav1n/`) | Tip | Result |
|---|---|---|
| feat-fitness-nutrition-app | 90f587f0 | clean |
| perf-chunks-review | 5ff5e27a | **conflict** in `apps/web/vite.config.ts` |
| wipe-epoch-review | 66d1d43e | clean |
