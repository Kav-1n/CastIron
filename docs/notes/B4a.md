# B4a hand-off

Phase 1 of three is done (staging override, coordinator 2026-12-06). This phase delivers the Dexie database, the repository write path, the read helpers, local-only stores, derived caches, effective targets, housekeeping, export/import/CSV, the account wipe, the boot snapshot, `boot()` and the `lib/{log,broadcast,idle}` modules, with their tests. Catalog loading, foodCache helpers and service-worker data caching need B2 (phase 2). `main.tsx`, the diagnostics wiring and the e2e specs need U1 (phase 3).

## Progress

| Deliverable | State |
| --- | --- |
| 1 Schema and open (`db/schema.ts`, `db/open.ts`): every store and index in ARCHITECTURE §5.1, including `foodCache`, plus blocked/versionchange handling | Done |
| 2 Meta, clock and table versions (`db/meta.ts`): monotonic `meta.clock` across connections, `afterCommit` hooks | Done |
| 3 Repository writes (`db/write.ts`): `put`, `upsertByKey`, `remove`, `restore`, `applyRemote`, `retryForeign`, outbox append, quota handling | Done |
| 4 Read helpers (`db/read/records.ts`, `db/read/settings.ts`, `db/read/foods.ts`) | Done, except the catalog helpers (phase 2) |
| 5 Hooks (`db/hooks.ts`): `useDbEvent`, `useRecord`, `useSettings`, `useTargets`, live queries | Done, except the catalog status hook (phase 2) |
| 6 Catalog loader (`db/catalog.ts`, `reloadCatalog`) | **Phase 2** |
| 7 Local-only stores: photos, diagnostics, foodCache store | Done; foodCache helpers and its `food` type are phase 2 |
| 8 Derived caches (`db/derived.ts`, `db/derived/nutritionDaily.ts`) | Done |
| 9 Effective targets (`db/targets.ts`) | Done |
| 10 Housekeeping (`db/housekeeping.ts`) | Done |
| 12 Service worker data caching (`sw.ts`, `vite.config.ts`, route matcher, build check) | **Phase 2** |
| 13 Export, import, CSV, account wipe (`db/transfer.ts`, `db/account.ts`) | Done |
| 14 Heavy-profile seed (`db/testing/seed.ts`) | Seed done; `e2e/db-perf.spec.ts` is **phase 3** |
| `lib/log.ts`, `lib/broadcast.ts`, `lib/idle.ts` | Done |
| `app/boot.ts` with the catalog step injected | Done; `main.tsx` and `setDiagnosticsLogger` wiring are **phase 3** |
| `e2e/db-csp.spec.ts`, §19 #6 and #7 | **Phase 3** |

Left for phase 2 (after B2 lands in the integration branch): `db/catalog.ts` and `reloadCatalog` against B2's schemas and fixture bundles; the catalog status hook and `db/read` catalog helpers; foodCache put/get-by-key/get-by-GTIN/touch with the real row type replacing the placeholder catalog types in `db/schema.ts`; deliverable 12 (precache `data/*.json`, UPC CacheFirst with `workbox-expiration@7.4.1`, `__UPC_RELEASE__`, old `upc-*` cleanup, navigation denylist, route-matcher test, build-manifest check); their tests.

Left for phase 3 (after U1 lands): the minimal `main.tsx` change (await `boot()`, blocked and reload banners), `setDiagnosticsLogger` → `log` in `boot()`, `e2e/db-csp.spec.ts` on `e2e/support/test.ts`, §19 #6 (cross-page liveQuery, Chromium + WebKit), §19 #7 (WebKit `navigator.locks`), `e2e/db-perf.spec.ts`.

## Files changed

- `apps/web/src/db/**` (new except `index.ts`): `schema.ts`, `open.ts`, `meta.ts`, `write.ts`, `read/{records,settings,foods}.ts`, `photos.ts`, `diagnostics.ts`, `targets.ts`, `derived.ts`, `derived/nutritionDaily.ts`, `bootSnapshot.ts`, `hooks.ts`, `housekeeping.ts`, `transfer.ts`, `account.ts`, `testing/seed.ts`, `test/helpers.ts`, `index.ts`, and tests (`store-lifecycle`, `write`, `properties`, `local-stores`, `hooks`, `derived`, `derived/nutritionDaily`, `targets`, `housekeeping`, `transfer`, `read/records`, `import-rules`, `testing/seed`).
- `apps/web/src/lib/{log,broadcast,idle}.ts` with tests; export lines in `lib/index.ts`.
- `apps/web/src/app/boot.ts` and `boot.test.ts`.
- `eslint.config.js`: web import rules only.
- `vitest.config.ts`: `src/db/**` threshold (lines 90, branches 85).

`db/keys.ts` (B4b), `main.tsx`, `sw.ts`, `vite.config.ts` and `package.json` are untouched in this phase.

## Commands and results

- `npx vitest run --project web --coverage --coverage.include="src/**"`: 268/268 pass. `src/db/**`: lines 99.73%, branches 95.08% (threshold 90/85).
- `npx tsc -p apps/web/tsconfig.json --noEmit`: clean. `npx eslint apps/web/src eslint.config.js vitest.config.ts --max-warnings 0`: clean.
- `npm run ci` (with `E2E_PORT=4900`): **passes** (exit 0). All 66 test files pass, coverage over all files is lines 99.52% and branches 94.2%, the 27 existing Playwright tests pass, and `npm audit` reports 4 moderate advisories, which is below the CI audit level. The first full run failed for one reason only: the seeded round-trip test in `transfer.test.ts` hit the default 5 s timeout under full-suite load (alone it takes about 1 s). The tests that seed a heavy profile now have an explicit 30 s timeout.

## Decisions

- **Import rules (lint).** Workers may import only `lib/**`, `db/read/**` and `db/keys`, plus `@castiron/core` and npm packages. `db/read/**` may import only its siblings, `../schema`, `../open`, `lib`, core and dexie. Read and worker test files are exempt. App files are restricted only by the dexie and feature-internals rules. `db/import-rules.test.ts` probes each rule through ESLint `lintText`; it warms ESLint up in `beforeAll` because the first typed lint is slow.
- **Hooks.** `useDbEvent` uses `useSyncExternalStore`. `useSettings` starts from the boot snapshot so the first render has real settings; `useTargets` starts from the defaults until its live query resolves.
- **Derived caches.** Input versions are read before compute, so a write during compute leaves the entry conservatively stale. Concurrent requests for one key share one in-flight compute. A value with another `calcVersion` is never shown. `nutritionDaily` uses `calcVersion = CALC_VERSION × 1000 + 1`, a 60-day history lookback and a maximum range of 3700 days.
- **Targets.** Ties break by `effectiveFrom`, then `hlc`, then `id` (programs: `startDay`, `hlc`, `id`, descending). `TARGETS_RANGE_MAX_DAYS` is 3700. No training-day shift for rotation schedules or when B1b's `trainingDayMacros` declines.
- **API shape.** `exportData`, `boot` and housekeeping take an explicit `appVersion`. `remove(table, id)` returns a `{ table, id }` ref and `restore(table, id)` undoes it (a no-op on a live record). `putMany` writes several records in one transaction. `fillBootSnapshot` and `registerDiagnosticsSink` are exported for `boot()` and phase 3 wiring.
- **Housekeeping.** Tombstone purge does not bump table versions (purged rows were already invisible). `lastAppVersion` is written only after `retryForeign` has run. The boot snapshot stops at the first hit per store (one `limit(1)` read each). The rest timer is restored through a boot option. Idle steps run restTimer → catalog → housekeeping; each failure logs `<code>.failed` and the next step still runs.
- **Types.** `ForeignRow` stores the raw pulled blob as `Uint8Array` with the parse error and app version, so B4b can retry it after an upgrade. `db/schema.ts` has placeholder catalog and foodCache row types until B2's schemas land (phase 2 replaces them).
- **CSV.** Only string cells get the formula-injection prefix. Files start with a BOM and use CRLF. Distance keeps its stored unit. Sets of deleted workouts are excluded. An empty cell means unknown. Sets are ordered by day, `startedAt`, workout id, slot index (unknown last), `exerciseKey`, order, id. A catalog row without a name falls back to its readable id; a deleted custom exercise falls back to its id.
- **Import.** Imports are partial: valid records merge, invalid ones are reported. Unknown tables are skipped and reported (names truncated to 64 characters). Only file version 1 is accepted. The report lists at most 1000 failures but counts all of them; each message is at most 200 characters (up to three `path: message` issues). Dedupe runs only on tables that changed. Importing the same file twice changes nothing (no outbox rows, no clock change). A stored row that cannot be merged (no upcaster) is reported and left alone.
- **Import guards (coordinator addendum, S1 review issue 16).** Import merges without stamping, so `stamp()`'s size check never runs and core `parseRecord` checks only the schema. Three more checks therefore reject a record, report it as failed, and leave both the stores and the outbox untouched:
  - its canonical JSON (after parsing, i.e. what would be stored) is over `MAX_RECORD_BYTES` (40,960 bytes, `canonicalByteLength`). The message is core's `RecordTooLargeError` message;
  - its id appears in more than one table of the file. Every record with a string id counts, valid or not, and every copy is rejected, because the file does not say which table is right (`IMPORT_ID_IN_FILE_TABLES`);
  - its id already exists, live or tombstoned, in a different synced table on this device (`IMPORT_ID_IN_LOCAL_TABLE`). This is checked with primary-key reads (`where(':id').anyOf(ids).primaryKeys()`) over the other synced tables, once per batch of 500 and right before that batch's write. The check and the write are separate transactions. Another tab could only race them with a newly generated id, and a new id never equals an imported one.
  - The same id in the same table still merges, as before.
  - Defence in depth: `putMergedMany` with `enqueue: true` (import and dedupe) also refuses a record whose merged result is over the limit (`RecordTooLargeError`, skipped or thrown per `onInvalid`), because a merge can grow a record. Without `enqueue` (sync pull) it still stores the record, because the server has already accepted it.
  - Tests: one at 40,960 bytes and one at 40,961 bytes; one id in two tables of a file; ids that exist in another local table (live and tombstoned); a same-table merge; and putMergedMany's enqueue guard.
- **`usePhotos({from?, to?, pose?})` (coordinator addendum, S1 review proposal 1).** This lives in `db/hooks.ts` and is exported from `db/index.ts`. It wraps `listPhotos` in `useLiveQuery`, so it has the same filters and newest-first order. It returns `undefined` while loading and re-renders after `putPhoto`, `deletePhoto` and `restorePhoto`. The filters are compared by value. Tests: one update after each of the three writes, and one re-run when a filter changes. The boot snapshot keeps the name and shape the spec gives it: `getBootSnapshot(): {settings, hasSyncedRecords}`.
- **Account wipe.** `wipeSyncedStores` keeps `meta`, `syncState`, `keys`, catalog stores, `foodCache` and `diagnostics`.
- **Seed.** The heavy-profile seed uses the default diary section ids so its rows look like real data.

## §19 #9 (storage persistence on iOS)

`navigator.storage.persist()` is requested once per session after the first stamped write, unless `meta.storagePersisted` is already true; `false` is stored as `false` and a missing API as `null`, and the app behaves the same either way. WebKit exempts Home Screen web apps from the 7-day script-writable storage cap ([WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/), [MDN `persist()`](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist)). Behaviour on a real iPhone is **unverified**.

## Open issues

- **ESLint `--fix` vs tsc.** `@typescript-eslint/no-unnecessary-type-assertion` with `--fix` removed casts in test files that `tsc -p apps/web/tsconfig.json` needs (settings partials passed to `put`, `initialProps`, `.id` on spreads). I fixed them with annotations or `as unknown as X`, which satisfy both. Likely cause: ESLint's project service resolves some test files with different compiler options; **not verified**. Do not run `eslint --fix` on web tests blindly.
- **Load-sensitive timeouts.** Under the full `npm run ci` load, a seeded web test exceeded 5 s (fixed with an explicit 30 s timeout). The core `targets.test.ts` [TG-1] test has also timed out under load in earlier runs; it is not mine.
- Placeholder catalog types in `db/schema.ts` until phase 2.

## Recommended follow-ups

- Consider a global `testTimeout` for the web project, or `isolate: false`; vitest reports about 16 s of spawn overhead per CI run.
