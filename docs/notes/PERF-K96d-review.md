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

## Part B: speed measurement

Not run yet: waiting for the coordinator to confirm a quiet server.
