# PERF-K96d — catalog-only changes no longer re-read the history

## Outcome

The logger now shares the exercise list and limits inspector reads to the selected exercise, its workouts and
indexed body metrics. Today reuses unchanged history rows during the 60-second cache window. A cold cache or an
expired entry still requires a read, including when a persisted derived result avoided the initial computation.
The loader verifies counts once after a bundle write. The temporary trace and its four hooks were removed in
`ded667c9`. K96 remains open pending a counted run on a quiet host.

## Review fix round (2026-12-22)

[Review findings and measurements](PERF-K96d-review.md) apply to the earlier tip. Commit `7983a00c` addresses
all five findings. The review measured a median 30.5 ms for the first iPhone WebKit count check and zero count
requests on the next start. Those results predate this round and do not close K96.

- Diagnostics waits for an in-flight startup load and requests verification through `catalogStatus.ts`,
  `catalogWorker.ts`, `catalog.worker.ts` and the in-process fallback. `catalog.ts` checks both stores on manual
  reload. A test verifies the counts, removes 200 of 600 foods, observes no count reads on ordinary startup and
  confirms that a concurrent manual request repairs the store. Worker request, handler and fallback tests cover
  the production path.
- `catalogExerciseList.ts` raises an initial failure during render so the boundary can recover. A failed refresh
  keeps the mounted list and logs a sanitized error code. Tests cover remount and the next catalog version.
- `account.ts` clears versioned reads after the wipe commits and before closing the database for deletion.
  `versionedRead.ts` cancels eviction timers on replacement, failure and reset so their closures release the rows.
  Tests check cache size and timer cancellation for both removal paths. The comment and proposed §6 text explain
  why purging tombstones needs no version bump.
- Reapplied each review mutation separately to `7983a00c`, ran its targeted test in `catalogExerciseList.test.tsx`
  and restored the source with `git checkout -- <file>`. Each failed once as intended. N2 allowed an older read
  to overwrite the newer exercise. N3 exposed the cached array, so popping an item emptied the next result.
  N4 tagged a snapshot with a later version and returned one row instead of two after an intervening write.

The manifest already used fixtures. Typecheck and changed lint against `587fd104` passed after correcting five
test callback style errors. The queued build, bundle and chunk checks passed with 15.66 KB gzip headroom
(0.03 KB less than before), Today lazy chunks 5/6, depth 3/4 and zero cycles.

The first five-folder Vitest run passed 1,162 tests and missed the History Program button. Workout rows can
appear before the independent programs query supplies the filter. Commit `39429629` waits for that button in
`hub-history-q3f3d.test.tsx`. The full rerun from the root with `--maxWorkers=2` passed 1,163/1,163 in 114 files
(db, training, Today, progress and settings/diagnostics). Changed-file Prettier, typecheck and lint all passed.
Queued single-spec Playwright runs on port 4967 used one worker and no retries. The logger passed 17 desktop
Chromium tests (7 skipped) and 21 iPhone WebKit tests (3 skipped). Food-search catalog readiness passed once
on each project. No UI, budget or tracked sample data changed.

## Map: what re-runs on each catalog-only change (f5995e97)

Sources: the PERF-K96c fix-round probe traces (an IndexedDB transaction tracer in the page and the catalog, search and
crypto workers; desktop-chromium 1x, full catalog, two-year profile, logger open), read with a script that lists the
page's read-only transactions after each catalog worker event, plus the code for Today (the probe runs on the logger).
"Hold" is how long the read-only transaction was open. Several reads of the same store that start together share one
request through Dexie's query cache (the trace shows one with requests and the others with none), so the real hold
is the one read's.

### Logger page

| Change | What re-runs | Reads | Hold | Why it subscribes |
|---|---|---|---|---|
| `catalogFoods` commits | nothing catalog-related | — | — | no page query reads `catalogFoods` |
| `catalogExercises` commit | `useAllExercises` (`data.ts`), `useSubstitutionLookup` (`gyms.ts`), `useAnchorExercises` (Strength anchors) | whole `catalogExercises` (`listCatalogExercises`) | one read of ~84 ms (4 queries, one request) | each read the store inside `useLiveQuery`, so any commit to it re-runs them |
| `catalogExercises` commit | `useExercise(id)` (`data.ts`) | one `get` | 1–3 ms | a point read inside `useLiveQuery`; its key is in the commit |
| `meta.catalog` swap | `useCatalogStatus` (5 mounts) | `meta.catalog` | 12–36 ms | live query on `meta.catalog` |
| swap | the three catalog lists above, again | whole `catalogExercises` | 13–24 ms | `[catalogStatus.status]` is a dependency, so the swap re-creates the queries |
| swap | `useDerived` freshness checks | `derived`, `meta` | 5–29 ms | live query on `meta.tableVersions`, which the swap bumps |
| swap | `exerciseStats:<id>` recompute (the inspector's `useExerciseStats(id)` → `readExerciseStats`) | whole `workouts`, whole `catalogExercises`, whole `customExercises`, `sets` and `bodyMetrics` by index | 5 stores in parallel, ~197 ms | `EXERCISE_STATS_INPUTS` includes `catalogExercises`, whose version the swap bumps |
| catalog status change | the same as the swap (the status is derived from `meta.catalog`) | — | — | — |

A tick's `sets` read waited 75 ms behind the commit's catalog read and 132 ms behind the swap's stats recompute.
Short `diaryEntries` reads (~3 ms, "callListener") recur on the logger; they are not catalog-related.

### Today

| Change | What re-runs | Reads | Why it subscribes |
|---|---|---|---|
| `catalogFoods`, `catalogExercises` commits | nothing | — | no Today query reads the catalog stores directly |
| swap | `useStrengthHistory`, `useWeeklyVolume` (progress `TodayCard`) | whole `sets`, `workouts`, `bodyMetrics`, `exercisePrefs`, `customExercises` and `catalogExercises` (each value) | their inputs include `catalogExercises` (loads, anchors and muscles come from the catalog) |
| swap | `useCatalogStatus`, `useDerived` freshness checks | `meta`, `derived` | as on the logger |
| — | not catalog-dependent: `TrainingTodayCard` (`useCompletedWorkouts`, `useReadinessStart`), nutrition card (`nutritionDaily`: `diaryEntries`, `dayStatus`, `waterLogs`) | — | — |

On the two-year profile the history tables are the long part (tens of thousands of sets), so each value's recompute
held IndexedDB for about as long as the logger's stats recompute or longer.

### The broadcast

The `castiron-data` `{type: 'tables'}` message is consumed only by the search worker (`subscribeData`). Page live
queries react through Dexie's cross-context change observation (`x-storagemutated-1`), not through the broadcast.

## Fix and why

Three small changes, one per kind of re-read in the map:

1. **The catalog list follows the catalog version, not the store** (`db/catalogExerciseList.ts`, new).
   `useCatalogExercises()` runs a live query on `meta.catalog` only and fetches the list in an effect keyed on
   `catalogVersionKey(meta)` (source, release, hashes, `loadedAt`; not `countsVerified`). One module-level read per
   (database, version) is shared by every caller, and a failed read is not kept. Before the first load
   (`meta.catalog` absent) the store is read once per mount. `useAllExercises`, `useSubstitutionLookup` and
   `useAnchorExercises` use it. Effect: zero reads on the `catalogExercises` and `catalogFoods` commits, and one read
   for all three after the swap (it was four queries on each commit and four more on the swap). The rows only change
   when the loader swaps `meta.catalog` (it writes them first and swaps last, §3.2), so screens still get the new
   catalog without a reload, and the previous rows stay on screen until the new read lands.
2. **The logger's per-exercise stats read only that exercise** (`features/training/stats.ts`). `readExerciseStats(id)`
   already read the sets by index; it now reads that exercise's catalog row (`getCatalogExercise`) or custom row
   (`getRecord`) and the workouts of its sets (`getRecords`, `bulkGet`) instead of the whole catalog, the whole
   `customExercises` and the whole `workouts`. The swap still recomputes it (its inputs keep `catalogExercises`), but
   the recompute is index and key reads only. Its result equals `readAllExerciseStats()[id]` (tested for a catalog and
   a custom exercise).
3. **Today's history reads are kept per table version** (`db/versionedRead.ts`, new; `features/progress/derived.ts`).
   `listAllVersioned(table)` reads `meta.tableVersions[table]` first, then returns the rows kept for that (database,
   version) or reads and keeps them for `VERSIONED_READ_TTL_MS` (60 s). `readStrengthHistory` and `readWeeklyVolume`
   read their history tables through it and the catalog through `listCatalogExercisesShared` (the read of item 1).
   The swap's recompute then joins the new catalog with the kept history rows in memory (this is the in-memory join),
   so it reads no history table on a cache hit. Changes to live rows bump the table version in the same transaction
   (local writes, import, sync and account wipe). Housekeeping purges tombstones without a bump because
   `listAll` already excludes them. The version is read before the rows,
   so rows can only be newer than their version, never older. A wipe that deletes the database also opens a new
   handle, and the key includes the handle.

**Options weighed:**

| Option | Chosen? | Cost or why not |
|---|---|---|
| A shared catalog read | yes, but only together with item 1 | alone it saves nothing: Dexie's query cache already let the four live queries share one request; the hold came from re-running at all |
| An in-memory join | yes (item 3) | memory: one copy of each history table for up to 60 s after a compute (about the size of the rows the compute already held while it ran); a second module cache to reason about |
| Derived values that depend on the catalog version | partly: item 1 keys on `catalogVersionKey`; items 2 and 3 keep `catalogExercises` as an input | dropping `catalogExercises` from the derived inputs would show wrong loads, anchors and muscles after a release; skipping computes until the catalog is ready changes first-boot UI; a fingerprint of the used catalog fields still changes from empty to full on first boot |
| A narrower broadcast | no | the page does not listen to the broadcast; only the search worker does, and it must re-index after a catalog load |

**Not converted** (they are not mounted on the logger or Today; follow-ups below): `workoutSummaries.ts` (History),
`useRecentPrs.ts` (Overview), `readinessTrend.ts` and the full `readAllExerciseStats` map still re-read whole tables
when the swap bumps `catalogExercises`. `useExercise(id)` keeps its live point read (1–3 ms).

## Part 2: counts on the first start after a load only

Committed separately (`perf(db): …`). `meta.catalog` gains an optional `countsVerified` flag (`db/meta.ts`), and
`db/catalog.ts`:

- `storedCounts` returns `null` (no reads) when the stored `meta.catalog.countsVerified` is true; `changedBundles`
  then compares hashes only.
- When a start finds nothing changed on the same release and the counts were read (so all matched), it writes
  `{ ...current, countsVerified: true }` to `meta.catalog` before logging `unchanged`. That is the first start after a
  load that wrote a bundle; later starts skip the two `count()` reads.
- A mismatch on that start still reloads the bundle with reason `count`, as in PERF-K96c, and that load's swap leaves
  the flag out.
- Every load that writes a bundle leaves the flag out of the new `meta.catalog`, so the next start counts again. A
  load that writes no bundle (only the release changed) sets it: its counts were read and matched on this start, or
  were verified before.
- The flag is not part of `catalogVersionKey`, and the write bumps no table version, so it re-reads no catalog list
  and recomputes no derived value.

**Durability.** The flag uses a default-durability transaction on `meta` alone. The test observes no durability
override. That transaction gives no portable guarantee that earlier relaxed catalog writes have reached disk.
The flag records counts observed on a later start. If a crash loses a chunk before verification, the next start
can detect the mismatch. If storage loses rows while retaining the flag, the Diagnostics reload action or a changed bundle can repair the missing rows. The catalog is downloadable and contains no user history.

**iPhone WebKit timing.** Neither start was timed because the deleted probe supplied the IndexedDB trace.
PERF-K96c reported 41–55 ms for the old check. Unit tests verify two count requests on the first unchanged start
after a load and zero on the second.

## Files changed

Part 1 (`47ffee57`, `perf(db): …`; tests in `9eac2d05`, `test(db): …`):

- `apps/web/src/db/catalogExerciseList.ts` (new): `catalogVersionKey`, `readCatalogExerciseList`,
  `listCatalogExercisesShared`, `useCatalogExercises`, `resetCatalogExerciseList` (tests only, not exported).
- `apps/web/src/db/versionedRead.ts` (new): `listAllVersioned`, `VERSIONED_READ_TTL_MS`, `resetVersionedReads`
  (account wipe, database deletion and tests). It sits in `db/`, not `db/read/`, because it imports `meta.ts`, which `db/read/*` may not
  (ARCHITECTURE §2.1 lint rule: workers import `db/read`).
- `apps/web/src/db/index.ts`: exports the new functions.
- `apps/web/src/features/training/data.ts` (`useAllExercises`), `features/training/gyms.ts`
  (`useSubstitutionLookup`), `features/progress/strength/anchorExercises.ts`: use `useCatalogExercises()`.
- `apps/web/src/features/training/stats.ts`: `readExerciseStats(id)` reads that exercise's rows only.
- `apps/web/src/features/progress/derived.ts`: `readStrengthHistory`, `readWeeklyVolume` read through
  `listAllVersioned` and `listCatalogExercisesShared`.
- `apps/web/src/features/training/training-ui.test.tsx` waits for the Dumbbell Bench Press button within the
  named gym suggestions region. Its heading can appear one IndexedDB read before the exercise list. Scoping the
  query and click prevents a matching search result elsewhere in the sheet from satisfying the test.

Part 2 (`b66a62a9`, `perf(db): …`, with its test): `apps/web/src/db/catalog.ts`, `apps/web/src/db/meta.ts`
(`CatalogMeta.countsVerified?: boolean`), `apps/web/src/db/catalog.counts.test.ts` (new).

Outside the brief's folders (`0c75d460`, `perf(db): …`): `apps/web/vite.config.ts`, the `today-shared` manual
chunk group gains `db/catalogExerciseList.ts` and `db/versionedRead.ts`. Without them the two new modules became
their own chunks with import cycles through `today-shared`, and `npm run perf:chunks` failed (K100: 2 cycles, 7/6
lazy chunks for Today). No budget changed. This note: `docs/notes/PERF-K96d.md`.

## Tests and mutations

New tests (all pass; 35 tests in the 5 touched files, 1150/1150 in the brief's Vitest scope):

- `db/catalogExerciseList.test.tsx` (8): the version key ignores `countsVerified`; one shared read per (database,
  version), none kept on failure; `useCatalogExercises` makes no read on commits to `catalogExercises` or
  `catalogFoods` or on the counts flag and one read on a swap; first load after mount; `listAllVersioned` keeps a
  read per version, reads again after a write, keeps it across a catalog swap, forgets it after the TTL, after a
  failure and for another database.
- `features/training/catalog-reads.k96d.test.tsx` (5): `useAllExercises` re-reads nothing on catalog commits and
  shows the new row after the swap; two screens share one read; custom exercises and their edits still show; a
  pre-load mount reads once; `readExerciseStats` makes no whole-table read of `catalogExercises`,
  `customExercises`, `workouts` or `sets` and equals `readAllExerciseStats()[id]` for a catalog and a custom id.
- `features/progress/derived.k96d.test.ts` (4): after a release that changes the bench row, the Strength Score and
  weekly volume show the new catalog with no history `toArray`; a user write reads the history again; one catalog
  read serves both values after the swap.
- `db/catalog.counts.test.ts` (5): counts on the first start after a load, none on later starts; a writing load
  clears the flag; a count mismatch still reloads (reason `count`) and verifies on the next start; a release-only
  change verifies; the flag write is one read-write `['meta']` transaction with durability `undefined` and changes
  neither `catalogVersionKey` nor the table versions.

**Fail on f5995e97** (consumer files, or `catalog.ts`/`meta.ts`, swapped back to f5995e97 with the new modules kept
so the tests compile):

| Run | Result |
|---|---|
| Part 1 base (data.ts, gyms.ts, anchorExercises.ts, stats.ts, progress/derived.ts at f5995e97) | 6 failed / 17: the no-re-read and shared-read hook tests, the stats test, the 3 derived catalog-swap tests. The custom-exercise, pre-load and user-write tests pass on base, as regression guards should |
| Part 2 base (catalog.ts, meta.ts at f5995e97) | 5 failed / 5 |

**Mutations** (each applied to the tip, run, restored from a saved copy; none committed):

| Mutation | Killed by |
|---|---|
| M1 `useCatalogExercises` also subscribes to the `catalogExercises` store | 3 tests (hook no-re-read, shared read, store commits) |
| M2 `listAllVersioned` ignores the table version | 2 tests (re-read after a write, in `db` and in progress) |
| M3 `listAllVersioned` never keeps a read | 4 tests |
| M4 `catalogVersionKey` keys on the source only | 6 tests |
| M5 `storedCounts` ignores `countsVerified` | 1 test (later starts skip the counts) |
| M6 every load sets `countsVerified` | 5 tests |
| M7 the unchanged path never records the match | 4 tests |

## Measurements

First-boot set persistence was not measured on either project. The per-tick probe depends on the deleted
`zz-k96c.perf.ts` and `zzK96cTrace.ts` files. No probe runs or host load samples were taken. For context,
[PERF-K96c](PERF-K96c.md) recorded desktop Chromium ticks 6 and 7 at 108.9 and 152.5 ms. The read-count tests
do not establish a latency improvement.

## Commands and results

### Completion checks on 2026-12-21

After trace removal, Prettier, typecheck, changed lint against `587fd104`, and the four Vitest directories below
passed (113 files, 1,150 tests). The tightened gym test also passed in a separate 13-test training UI run.
The queued production build, bundle check and chunk inventory passed. Headroom was 15.69 KB gzip, up 0.01 KB
from the recorded fix-round result. All ten queued single-spec runs matched the pass and skip counts below
(70 passed, 14 project skips). The iPhone logger summary was truncated, so that spec ran separately again
with 21 passes and 3 skips. The seven merge simulations below were clean. The remaining K96c references
in app and E2E sources are historical comments and test descriptions. No trace code remains.

### Earlier runs

Earlier worker results on 2026-12-21 after the outage (the Dec 10 runs before 13:45 UTC were lost with `/tmp`). Load is the 1-minute
average at the start of each run; the server was shared with the other project throughout.

| Command | Result | Load |
|---|---|---|
| `npx prettier --check` on every changed file | clean | — |
| `npm run typecheck` | exit 0 | 15.2 |
| `LINT_BASE=587fd104 npm run lint:changed` (20 files) | clean (first run flagged `db/read/versioned.ts` importing `../meta.ts`; moved to `db/versionedRead.ts`) | 15.2 |
| `npx vitest run apps/web/src/db apps/web/src/features/training apps/web/src/features/today apps/web/src/features/progress --maxWorkers=2` | 113 files, 1150/1150 passed | 15.2 |
| `npm run build` | exit 0 | 14.5 |
| `npm run check:bundle` | PASS, 15.69 KB headroom (f5995e97: 15.68 KB, so +0.01 KB) | — |
| `npm run perf:chunks` | exit 0: 11 initial chunks (budget 13); Today-cards lazy 5/6, depth 3/4, cycles 0 (it failed before the `vite.config.ts` group change: 2 cycles, 7/6) | — |
| `training-logger.spec.ts` desktop-chromium | 17 passed, 7 skipped (1.6 min) | 12.1 |
| `training-logger.spec.ts` iphone-webkit | 21 passed, 3 skipped (2.8 min) | 16.8 |
| `training-library-gyms.spec.ts` desktop-chromium | 6 passed | 23.2 |
| `training-library-gyms.spec.ts` iphone-webkit | 5 passed, 1 skipped | 19.0 |
| `progress-exercise.spec.ts` desktop-chromium | 8 passed | 19.4 |
| `progress-exercise.spec.ts` iphone-webkit | 5 passed, 3 skipped | 17.6 |
| `nutrition-today.spec.ts` desktop-chromium | 3 passed | 19.1 |
| `nutrition-today.spec.ts` iphone-webkit | 3 passed | 17.8 |
| `food-search-catalog-ready.spec.ts` desktop-chromium | 1 passed | 17.3 |
| `food-search-catalog-ready.spec.ts` iphone-webkit | 1 passed | 16.3 |

Specs ran one at a time as `nice -n 10 timeout 900 dbus-run-session -- npx playwright test e2e/<spec> --project=<p>
--workers=1 --retries=0` on the sample-data build (`E2E_PORT=4945`). The skips are the specs' own project skips.

`git merge-tree --write-tree HEAD <ref>` (at `0c75d460`): clean, no conflicts, against `refs/coord/batch18`
(587fd104), `refs/coord/batch19` (c665230f), `origin/Kav1n/clock-parse` (df08b630), `origin/Kav1n/pal-note`
(f2f850a0), `origin/Kav1n/catalog-notice` (2a956c02), `origin/Kav1n/wipe-xtab` (a367fbbc) and
`origin/Kav1n/test-fd9-type` (51ce6acc).

## Open issues and follow-ups

- Not converted (not mounted on the logger or Today): `workoutSummaries.ts` (History), `useRecentPrs.ts` (Overview),
  `readinessTrend.ts` and the full `readAllExerciseStats` map still re-read whole tables when the swap bumps
  `catalogExercises`. The same `listAllVersioned` change applies to them if their pages show the stall.
- `listAllVersioned` keeps up to one copy of each history table it serves for 60 s after a compute. On the two-year
  profile that is about the memory the compute already held while it ran.
- Git warns that `gc.log` in the shared repository's `worktrees/ch1-review` blocks automatic cleanup and that there
  are many unreachable loose objects; not touched (repository maintenance is the coordinator's).

## ARCHITECTURE text for the coordinator

**§3.2 Catalog load**, the count clause amended (replaces the PERF-K96c wording given in the brief; the rest of the
bullet as it stands):

> … bulk-puts in transactions of 400 (`foods`) or 2,000 (`exercises`, one transaction at current size) with relaxed
> durability for catalog-only writes, reads stored keys in pages to delete rows missing from the new bundle, and swaps
> `meta.catalog` last with default durability. On the first start after a load that wrote a bundle, the loader also
> reads each stored bundle's row count, and a bundle reloads when its count differs from the manifest's; once every
> count matches, `meta.catalog.countsVerified` records it (default durability) and later starts skip the counts until
> the next load that writes a bundle, whose swap leaves the flag out. Diagnostics always checks the counts on manual reload.

**§6 Derived data and caches**, a new bullet after the `useDerived` bullet:

> - A catalog load bumps `catalogExercises` in `meta.tableVersions`, so every value with that input recomputes once
>   with no user write. Computes that join the history with the catalog read their whole history tables through
>   `listAllVersioned(table)` (`db/versionedRead.ts`), which keeps a table's rows for 60 s keyed by (database handle,
>   the table's version, read before the rows): that recompute joins the new catalog with the kept rows in memory, and
>   a change to live rows bumps the version and makes the next compute read again. Purging tombstones leaves the
>   version unchanged because the live list already excludes them. Wipes and database deletion clear the cache.
>   Per-exercise
>   values read only that exercise's rows by index and key (`readExerciseStats(id)`: sets by
>   `[exerciseId+completedAt]`, its catalog or custom row, the workouts of its sets by id).

**§11 Data pipeline** (or §3.2, after the catalog-load bullet), a new bullet on how screens read the catalog:

> - **Reading the catalog on screens:** the exercise list is read once per catalog version and shared
>   (`db/catalogExerciseList.ts`). `useCatalogExercises()` follows `meta.catalog` (source, release, hashes and
>   `loadedAt` form the version; `countsVerified` does not) and never subscribes to the catalog stores, so the loader's
>   chunk commits re-run no screen query; after the swap one read serves every screen (`useAllExercises`, the
>   substitution lookup, the Strength anchors) and derived computes (`listCatalogExercisesShared`). Point lookups
>   (`useExercise(id)`) stay live queries on their key.
