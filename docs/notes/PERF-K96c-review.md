# PERF-K96c review — first set saves while the catalog loads

**Verdict: PASS WITH NITS** (0 blocking, 0 major, 2 minor, 2 nits)

Reviewed `origin/Kav1n/perf-k96c` at `46e80652` (`e0755215`, `01001a6e`, `46e80652`) against base `587fd104` on branch
`Kav1n/perf-k96c-review`. Ready to join batch 20 for the counted perf run on a quiet machine.

## Findings

### Minor

1. **M1 — Crash-ordering risk between relaxed chunks and `meta.catalog` swap (`apps/web/src/db/schema.ts:230-242`,
   `apps/web/src/db/catalog.ts:207-212, 263-266`)**
   - **Evidence:** The W3C IndexedDB 3.0 spec defines `durability` per transaction and does not mandate a
     cross-transaction flush barrier between earlier `"relaxed"` chunk writes and a later `"default"` `meta.catalog`
     commit. In Chromium
     121+ and Safari/WebKit, `"default"` itself is relaxed/OS-buffered, and Chromium's LevelDB backend rotates `.log`
     files and compacts SSTables during large bulk writes. If an OS crash or power loss persists `meta.catalog` while
     losing a relaxed chunk, `changedBundles()` (`catalog.ts:207-212`) checks only `current?.hashes[name] !==
     manifest[name].sha256` and permanently skips reloading on every next boot until a new data release ships; users
     would silently miss a slice of USDA foods from local search.
   - **Suggested follow-up (do not build here):** In `changedBundles()` / `loadUnlocked()`, compare
     `await db.table(STORE_OF[name]).count()` against `manifest[name].count` (already in `manifest.json`) and treat a
     count mismatch as changed so the next boot heals automatically; optionally pass explicit `durability: 'strict'`
     on the single `meta.catalog` swap transaction.

2. **M2 — Delete-pass key paging and boundary-key mutations survive (`apps/web/src/db/catalog.chunks.test.ts:85-100`)**
   - **Evidence:** Mutation (e) (reverting `catalog.ts:189-199` to a single `table.toCollection().primaryKeys()` read)
     and mutation (f) (changing `.above(after)` to `.aboveOrEqual(after)` at `catalog.ts:193`) both passed all 5 tests.
     Because the test only checks the final keys and `food.deletes` (`[4]`), and none of its dropped keys
     (`usda:100006`, `usda:100299`, `usda:100519`, `usda:100599`) sit on a 200-key page boundary (`usda:100199`,
     `usda:100398`), it neither fails on `587fd104` nor catches a regression back to a single 86–110 ms key read.
   - **Suggested follow-up:** Spy on `primaryKeys` / readonly `catalogFoods` transactions in the delete-pass test to
     assert `>= 3` key-page reads (each `<= 200` keys) and include a page-boundary key (e.g. `usda:100199`) in
     `dropped` so `.aboveOrEqual` duplicates `absent` and fails.

### Nits

1. **N1 — Mixed-scope transaction invariant untested (`apps/web/src/db/catalog.chunks.test.ts:153-170`)**
   - **Evidence:** Mutation (c) (`stores.every` → `stores.some` at `schema.ts:238`) passed all 5 tests because no test
     opens a mixed-scope read-write transaction (e.g. `['catalogFoods', 'meta']`). No production transaction mixes
     catalog and non-catalog stores today, so this is defense-in-depth.
   - **Suggested follow-up:** Add one assertion in `catalog.chunks.test.ts` that
     `db.transaction('rw', ['catalogFoods', 'meta'], () => undefined)` keeps default durability.

2. **N2 — Proposed `docs/ARCHITECTURE.md` §3.2 wording precision (`docs/notes/PERF-K96c.md:268-269`)**
   - **Evidence:** `docs/ARCHITECTURE.md:237` still says "bulk-puts in transactions of 2,000". The note proposes "foods
     400 and exercises in one transaction, with relaxed durability for catalog writes". In code,
     `CATALOG_CHUNK_SIZE.exercises` is `2000` (one transaction at the current 903-row count, not hardcoded to one
     transaction forever), and the delete pass now reads keys in pages while the `meta.catalog` swap keeps default
     durability.
   - **Suggested wording for §3.2:** "bulk-puts in transactions of 400 (`foods`) or 2,000 (`exercises`, one transaction
     at current size) with relaxed durability for catalog-only writes, reads stored keys in pages to delete rows missing
     from the new bundle, and swaps `meta.catalog` last with default durability".

## 1. Scope

`git diff --stat 587fd104 origin/Kav1n/perf-k96c` shows 6 files (`570+ / 12-`):

- `apps/web/src/db/schema.ts` (+30/-1), `apps/web/src/db/catalog.ts` (+40/-6), `apps/web/src/db/housekeeping.ts` (+6/-2)
- `apps/web/src/db/catalog.chunks.test.ts` (new, 171 lines) and `apps/web/src/db/housekeeping.pages.test.ts` (new, 53
  lines)
- `docs/notes/PERF-K96c.md` (new, 273 lines)

Zero files outside the task, zero schema/Dexie version changes, zero existing tests edited or loosened, and zero changes
to `scripts/perf/*`, Playwright configs, perf budgets, timers, or run counts.

## 2. Dexie 4.4.7 API and middleware stack check

Verified directly against `node_modules/dexie` (`4.4.7`):

- **Signature:** `node_modules/dexie/dist/dexie.d.ts:714` defines
  `DBCore.transaction(stores: string[], mode: "readonly" | "readwrite", options?: DbCoreTransactionOptions):
  DBCoreTransaction`, where `DbCoreTransactionOptions` (`dexie.d.ts:564-566`) is
  `{ durability: ChromeTransactionDurability }`.
- **Default `options`:** `Dexie` constructor (`dexie.mjs:5859-5862`) leaves `_options.chromeTransactionDurability`
  `undefined`; `_createTransaction` (`dexie.mjs:5957-5959`) forwards it into `new this.Transaction(...)`
  (`dexie.mjs:3146, 3159`), and `Transaction._lock` (`dexie.mjs:3024-3030`) calls
  `this.db.core.transaction(this.storeNames, this.mode, { durability: this.chromeTransactionDurability })` (i.e.,
  `{ durability: undefined }`, which WebIDL defaults to `"default"`).
- **Middleware ordering and pass-through:** `Dexie.prototype.use` (`dexie.mjs:6031-6043`) defaults omitted `level` to
  `10` (`:6039`), sorts ascending by `level` (`:6042`), and `createMiddlewareStack` (`dexie.mjs:3664-3669`) folds
  left-to-right onto `createDBCore` (`dexie.mjs:3649-3651`, where `transaction: db.transaction.bind(db)`). From
  innermost to outermost: `createDBCore` → `cacheExistingValuesMiddleware` (`level: -1`, `:5100-5102`) →
  `observabilityMiddleware` (`level: 0`, `:5155-5166`) → `cacheMiddleware` (`level: 0`, `:5626-5633`) →
  `virtualIndexMiddleware` (`level: 1`, `:4882-4886`) → `hooksMiddleware` (`level: 2`, `:4929-4932`) →
  `relaxedCatalogWrites` (`level: 10`).
- **Store names & live queries:** `this.storeNames` are validated Dexie store names from `_dbSchema` (Castiron uses no
  `yProps` virtual tables), so `stores` are always real object store names. Because `relaxedCatalogWrites` spreads
  `...down` and wraps only `transaction`, `observabilityMiddleware.table().mutate()` and `cacheMiddleware` still run
  normally, forwarding `{ ...options, durability: 'relaxed' }` straight to `idbdb.transaction`. Live queries, the search
  worker, and derived caches still observe catalog commits and the post-swap `meta.tableVersions` / `castiron-data`
  broadcast.

## 3. Scope of relaxed writes and `createDb` callers

- **`createDb` callers in production code:**
  - `apps/web/src/db/open.ts:71` (`getDb()` — main thread, `db/catalog.worker.ts:109` via `catalog.ts:215`, and
    `workers/search.worker.ts` read helpers)
  - `apps/web/src/db/keys.ts:19` (`createKeysDb()` — `workers/crypto.worker.ts:578`, touches only `keys`)
- **All read-write transactions touching `catalogFoods` or `catalogExercises` in `apps/web/src`:**
  - `apps/web/src/db/catalog.ts:183` (`bulkPut` chunks) — **relaxed** (intended)
  - `apps/web/src/db/catalog.ts:202` (`bulkDelete` chunks) — **relaxed** (intended)
  - None elsewhere: `catalog.ts:263` (`meta` swap), `transfer.ts:816-820` (`'r'` read-only), `account.ts:108`
    (`wipeSyncedStores`, does not include catalog stores), `write.ts`, `photos.ts`, `foodCache.ts`, `housekeeping.ts`,
    `sync/*`, `features/training/*`, and sign-out/wipe paths all keep default durability.
- **User data:** Zero user data is stored in `catalogFoods` or `catalogExercises` (user items live in `customFoods`,
  `customExercises`, `exercisePrefs`, `foodCache`).

## 4. Durability and crash analysis (sources)

- **W3C IndexedDB 3.0 spec** (`https://w3c.github.io/IndexedDB/#dom-idbtransactiondurability`): `"relaxed"` allows
  completing once written to OS buffers without flushing to disk; `"strict"` requires flushing before `complete`;
  `"default"` uses the UA/bucket default. The spec does not guarantee crash-ordering across separate transactions.
- **Chromium:** Chrome 121 changed `"default"` to `"relaxed"` for standard buckets
  (`https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed`). Under LevelDB, `sync = true`
  (`fsync`) flushes the active `.log` WAL sequentially, whereas `sync = false` relies on OS page cache; cross-file
  ordering across `.log` rotations and SSTable compactions under abrupt power loss is not formally guaranteed
  (unverified at power-cut level). Note: in our real-browser probe, Chromium reported `tx.durability === "default"` for
  non-catalog writes and `"relaxed"` for catalog writes; why the author's server observed a ~26 ms commit delta between
  `"default"` and `"relaxed"` on Playwright Chromium is likely tied to Playwright Chromium's storage/bucket sync
  behavior (not verified at Chromium source/kernel level).
- **WebKit (Safari / iOS Safari):** Backed by SQLite (`SQLiteIDBBackingStore`). SQLite WAL appends sequentially, but
  WebKit's exact `PRAGMA synchronous` mapping for `"default"` vs `"relaxed"` under abrupt power loss is unverified at
  OS-crash level.
- **Impact & guard:** Graded **Minor (M1)** above.

## 5. Chunking, key paging, and tombstone purge

- **`CATALOG_CHUNK_SIZE` & override (`catalog.ts:40-43, 241`):** `{ foods: 400, exercises: 2000 }`; `options.chunkSize`
  clamps to `>= 1` and overrides both bundles.
- **Key-page loop (`catalog.ts:188-204`):** `keyPage = chunkSize * 8`. Verified boundaries: empty store (`last ===
  undefined` breaks on pass 1), exact single page (pass 2 `.above(last)` returns `[]` and breaks), one page + 1 (pass 2
  `page.length === 1 < keyPage` breaks), drops across every page (deletes run only in `:200-203` after full scan under
  `CATALOG_LOCK`, so no key is read twice or skipped and nothing deletes before all puts complete).
- **Purge (`housekeeping.ts:84, 129-152`):** `PURGE_PAGE_SIZE = 50` uses the same `.above(from)` cursor; `after =
  last.id` advances monotonically even when all 50 rows in a page are deleted. `runHousekeeping` is the final idle step
  in `apps/web/src/app/boot.ts:257`; nothing in boot, UI, or sign-out awaits it (only unit tests do).

## 6. Mutation testing and 7. Fail-before verification

All 7 mutations and the `587fd104` fail-before run were executed on temporary working-tree edits and restored cleanly
(`git diff HEAD` empty afterwards):

| Check | Result (`catalog.chunks.test.ts` + `housekeeping.pages.test.ts`) | Caught? / Assessment |
| --- | --- | --- |
| (a) Drop `db.use(relaxedCatalogWrites)` | 1 failed (`catalog.chunks.test.ts:165`), 4 passed | Caught |
| (b) Relax every `readwrite` transaction | 1 failed (`catalog.chunks.test.ts:169`), 4 passed | Caught |
| (c) Relax when any store is catalog (`stores.some`) | 5 passed | Survived — **N1** (defense-in-depth; no mixed-scope tx today) |
| (d) Foods chunk back to `2000` | 2 failed (`catalog.chunks.test.ts:72, :164`), 3 passed | Caught |
| (e) Delete pass back to single `primaryKeys()` | 5 passed | Survived — **M2** (no page-count spy; reverts 86–110 ms fix) |
| (f) `above(after)` → `aboveOrEqual(after)` | 5 passed | Survived — **M2** (no dropped key on 200-key boundary) |
| (g) `PURGE_PAGE_SIZE` back to `250` | 1 failed (`housekeeping.pages.test.ts:29`), 4 passed | Caught (`readPages >= 12` at `:50` also guards it) |
| Fail-before on `587fd104` app code | 3 failed (`chunks:72`, `chunks:164`, `pages:29`), 2 passed | Matches author's note (`3/5` fail) |

## 8. Real-browser durability probe (temporary scratch spec, deleted after run)

Wrapped `IDBDatabase.prototype.transaction` in both the page (`page.addInitScript`) and the built catalog worker
(`page.route('**/assets/catalog.worker-*.js')` prepending a prelude that forwards via `BroadcastChannel`), logging
`passedDurability` (`options?.durability`) and `tx.durability` from `/train/workout/<id>` load through first-boot
catalog load and one set save on the production build of `46e80652`:

- **`desktop-chromium`** (load `44.54`, `128` txs: `113` `readonly`, `15` `readwrite`):
  - `catalog-worker` `["catalogFoods"]` (`readwrite`): passed `"relaxed"`, `tx.durability = "relaxed"`
  - `catalog-worker` `["catalogExercises"]` (`readwrite`): passed `"relaxed"`, `tx.durability = "relaxed"`
  - `catalog-worker` `["meta"]` (`readwrite`, swap): passed `null`, `tx.durability = "default"`
  - `window` `["meta","outbox","sets","syncState"]` (`readwrite`, set save): passed `null`, `tx.durability = "default"`
  - All remaining 11 `readwrite` txs (`meta`, `diagnostics`, `derived`, `foodCache+meta`, `meta+workouts`): `"default"`
- **`iphone-webkit`** (load `47.19`, `129` txs: `113` `readonly`, `16` `readwrite`):
  - `catalog-worker` `["catalogFoods"]` (`readwrite`): passed `"relaxed"`, `tx.durability = "relaxed"`
  - `catalog-worker` `["catalogExercises"]` (`readwrite`): passed `"relaxed"`, `tx.durability = "relaxed"`
  - `catalog-worker` `["meta"]` (`readwrite`, swap): passed `null`, `tx.durability = "default"`
  - `window` `["meta","outbox","sets","syncState"]` (`readwrite`, set save): passed `null`, `tx.durability = "default"`
  - All remaining 12 `readwrite` txs: `"default"`

## 9, 10 & 11. Static checks, bundle delta, regression E2E, and merge fit

- **Bundle delta:** `npm run check:bundle` PASS with **`15.69 KB` headroom** under `200 KB` gzip (matching the author's
  `15.69 KB` against `587fd104`'s `15.78 KB`, delta `+0.09 KB` gz for the middleware in the entry chunk).
- **Merge fit (`git merge-tree --write-tree 46e80652 <ref>`):** **CLEAN** (0 conflicts) against all 6 refs:
  `refs/coord/batch19` (`225e1b91`), `origin/Kav1n/clock-parse` (`bfe62f82`), `origin/Kav1n/pal-note` (`07fa1bf5`),
  `origin/Kav1n/catalog-notice` (`e8d62b96`), `origin/Kav1n/wipe-xtab` (`612e39ac`), and `origin/Kav1n/test-fd9-type`
  (`5239d2be`).

| Command | Load (1m) | Result |
| --- | --- | --- |
| `npx prettier --check <5 changed source files>` | 66.61 | PASS |
| `npm run typecheck` | 66.61 | PASS |
| `LINT_BASE=587fd104 npm run lint:changed` | 66.61 | PASS (5 files, 0 issues) |
| `npx vitest run apps/web/src/db --maxWorkers=2` | 66.61 | PASS (33 files, 492/492 tests) |
| `nice -n 10 npm run build` (`46e80652`, fixture data) | 75.54 | PASS (`4319` modules) |
| `nice -n 10 npm run check:bundle` | 75.54 | PASS (`15.69 KB` headroom; delta `-0.09 KB`) |
| `nice -n 10 npm run perf:chunks` | 75.54 | PASS (`11` initial, `195` lazy, `1` WASM; 196 entries) |
| Scratch durability probe `--project=desktop-chromium` | 44.54 | PASS (7.0s; scratch spec deleted) |
| Scratch durability probe `--project=iphone-webkit` | 47.19 | PASS (7.6s; scratch spec deleted) |
| `e2e/food-search-catalog-ready.spec.ts` (`desktop-chromium`) | 40.70 | PASS (`1 passed`, 4.7s) |
| `e2e/food-search-catalog-ready.spec.ts` (`iphone-webkit`) | 40.49 | PASS (`1 passed`, 5.2s) |
| `e2e/db-sw.spec.ts` (`desktop-chromium`) | 38.13 | PASS (`2 passed`, 7.7s) |
| `e2e/db-sw.spec.ts` (`iphone-webkit`) | 37.69 | PASS (`2 passed`, 8.3s) |
| `e2e/nutrition-search.spec.ts` (`desktop-chromium`) | 38.63 | PASS (`6 passed`, 30.9s) |
| `e2e/nutrition-search.spec.ts` (`iphone-webkit`) | 40.84 | PASS (`3 passed, 3 skipped`, 24.0s) |
| `e2e/nutrition-scan.spec.ts` (`desktop-chromium`) | 45.34 | PASS (`16 passed`, 50.5s) |
| `e2e/nutrition-scan.spec.ts` (`iphone-webkit`) | 43.33 | PASS (`15 passed, 1 skipped`, 54.9s) |
| `e2e/training-logger.spec.ts` (`desktop-chromium`) | 40.00 | PASS (`17 passed, 7 skipped`, 1.7m; 1-tap `29.8 ms`) |
| `e2e/training-logger.spec.ts` (`iphone-webkit`) | 27.18 | PASS (`21 passed, 3 skipped`, 2.8m; 1-tap `48.0 ms`) |

All Playwright runs used `nice -n 10 timeout 600 dbus-run-session -- npx playwright test <spec> --project=<p>
--workers=1 --retries=0 --trace=off` with `E2E_PORT=4964`. Note: server load was 37–47 during most browser runs while
both `heavy.sh` slots (including `ci-batch-b` full CI) and a 4-job line remained busy; every single spec passed on the
first run.

---

## Fix round re-check (`origin/Kav1n/perf-k96c` at `f5995e97`)

**Verdict: PASS** (0 blocking, 0 major, 0 minor, 0 nits)

Re-checked `origin/Kav1n/perf-k96c` (`f5995e97`: `08d8e7d7`, `090644d1`, `f5995e97`), merged into
`Kav1n/perf-k96c-review`, against `46e80652`. All four findings (M1, M2, N1, N2) and the stale comment are closed with
zero new findings; ready to join batch 20.

### 1. Scope

`git diff --stat 46e80652..f5995e97` touches only 5 files (`266+ / 20-`):

- `apps/web/src/db/catalog.ts` (+40/-8)
- `apps/web/src/db/schema.ts` (+3/-2, doc comment only)
- `apps/web/src/db/catalog.chunks.test.ts` (+90/-3, 4 → 8 tests)
- `apps/web/src/db/housekeeping.paged.test.ts` (+1/-1, comment only)
- `docs/notes/PERF-K96c.md` (+130/-8)

Zero changes to perf budgets, timers, run counts, `scripts/perf/*`, or Playwright configs. The `meta.catalog` swap keeps
default durability (no `durability: 'strict'`, matching the brief's reasoning).

### 2. Status of M1, M2, N1, N2, and stale comment

- **M1 (CLOSED) — Count check under lock & catalog invariants (`apps/web/src/db/catalog.ts:208-264, 302-309`):**
  - `storedCounts(db, manifest, current)` runs inside `loadUnlocked()` (`catalog.ts:256`), strictly under
    `locks.request(CATALOG_LOCK, run)` (`catalog.ts:337`). It returns `{}` immediately when `current === null` (no
    `meta.catalog` → zero count reads on first boot, `:225`), and reads `db.table(STORE_OF[name]).count()` only for
    bundles whose SHA-256 already matches (`:227-228`).
  - `changedBundles()` (`:234-245`) stays pure, checks `counts[name] !== manifest[name].count` (both fewer and extra
    rows), and reloads only the mismatched bundle.
  - `catalog/updated` (`:302-309`) adds `foodsReason` / `exercisesReason` (`'hash'` or `'count'`) for reloaded bundles
    only, carrying zero row data.
  - **Single-writer & unique-key invariants verified:** outside tests, only `catalog.ts:184, 203` writes to
    `catalogFoods` or `catalogExercises` (custom foods/exercises live in `customFoods` / `customExercises`; all other
    production callers in `apps/web/src/` are read-only). At build time `tools/data/src/manifest.ts:70-75, 118, 123`
    validates both bundles with `CatalogFoodsFile.parse` / `CatalogExercisesFile.parse` and writes `parsed.count` into
    `manifest.json`. Both schemas (`packages/core/src/schema/catalog.ts:127-145, 325-343`) enforce
    `bundle.count === rows.length` and strict ascending key order `prev < curr` (ruling out duplicate keys), and
    `catalog.ts:169` re-checks `parsed.rows.length !== entry.count`. A healthy store therefore cannot loop-reload on
    every boot.
- **M2 (CLOSED) — Key-page spy and boundary key (`apps/web/src/db/catalog.chunks.test.ts:71-88, 109-127`):**
  - `dropped` now includes `usda:100199` (last key of the first 200-key page), and `recordFoodKeyReads()` spies on
    `primaryKeys` and asserts `keyReads.length >= 3`, `Math.max(...keyReads) <= 200`, and total keys read `=== 600`.
    Mutations (e) and (f) both fail now (see table below).
- **N1 (CLOSED) — Mixed-scope durability (`apps/web/src/db/catalog.chunks.test.ts:250-257`):**
  - Added `keeps the default for a write transaction that mixes a catalog store with another store` covering
    `['catalogFoods', 'meta']`. Mutation (c) fails now.
- **N2 & stale comment (CLOSED):**
  - `apps/web/src/db/housekeeping.paged.test.ts:13` updates only the stale comment (`PURGE_PAGE_SIZE`, 50 today) with no
    code change.
  - `docs/notes/PERF-K96c.md:387-391` matches the N2 wording verbatim plus the count-check clause.

### 3. Fail-before and mutation results

Executed on temporary working-tree edits against `catalog.chunks.test.ts` and `catalog.test.ts` (`--maxWorkers=2`, load
`27.20`) and restored cleanly with `git checkout --`:

| Check | Result (`catalog.chunks.test.ts` + `catalog.test.ts`) | Caught? |
| --- | --- | --- |
| Fail-before (`46e80652` `catalog.ts`) | 3 failed (lost-chunk, extra-rows, hash-reason), 26 passed | Expected |
| M1-mut1: drop count check in `changedBundles` | 2 failed (lost-chunk, extra-rows) | Caught |
| M1-mut2: compare with `<` only | 1 failed (extra-rows) | Caught |
| M1-mut3: read counts outside Web Lock | 2/2 test files passed | Survived (note below) |
| M2-mut(e): single `primaryKeys()` read | 1 failed (`expected 1 to be greater than or equal to 3`) | Caught |
| M2-mut(f): `.above(after)` → `.aboveOrEqual(after)` | 1 failed (`expected 603 to be 600`) | Caught |
| N1-mut(c): `stores.every` → `stores.some` | 1 failed (mixed-scope test saw `durability: 'relaxed'`) | Caught |

Note on M1-mut3: `loadUnlocked` is private and only called inside `locks.request(CATALOG_LOCK, run)` (`catalog.ts:337`),
so reading counts outside the lock required artificially refactoring `runCatalogLoad` to duplicate `getMeta` before the
lock. No test explicitly asserts `table.count()` runs inside the lock callback, but the code structure already enforces
it; not graded as a finding.

### 4. Normal second boot, full-catalog count timings, and PERF-K96d assessment

Built `f5995e97` with the full catalog (`npm run data:build`: `13,390` foods, `903` exercises, `source: "full"`) and ran
an uncommitted scratch probe (`e2e/.tmp-k96c-boot2.spec.ts`, deleted right after running) with `serviceWorkers: 'block'`
and a `page.route('**/assets/catalog.worker-*.js')` prelude wrapping `IDBObjectStore.prototype.count`,
`IDBDatabase.prototype.transaction`, and `self.postMessage` (zero app code edits). Each browser ran Boot 1 (`/`) plus 6
reloads (Boots 2–7):

- **`desktop-chromium` (load `4.03`, `5.6s`):** Boot 1 logged `catalog/updated` (`foods: 13390`, `exercises: 903`,
  `foodsReason: "hash"`, `exercisesReason: "hash"`, `ms: 1438`) with 0 `count()` calls. All 6 reloads returned
  `'unchanged'`, logged `catalog/unchanged`, emitted 0 `catalog/updated` logs, ran 0 catalog `readwrite` transactions,
  and counted `13390` / `903`.
- **`iphone-webkit` (load `6.92`, `6.4s`):** Boot 1 logged `catalog/updated` (`foods: 13390`, `exercises: 903`,
  `foodsReason: "hash"`, `exercisesReason: "hash"`, `ms: 1817`) with 0 `count()` calls. All 6 reloads returned
  `'unchanged'`, logged `catalog/unchanged`, emitted 0 `catalog/updated` logs, ran 0 catalog `readwrite` transactions,
  and counted `13390` / `903`.

| Project | Author `storedCounts()` (6 boots, load ~15) | Reviewer `storedCounts()` (6 boots) | Reviewer `catalogFoods` / `catalogExercises` |
| --- | --- | --- | --- |
| `desktop-chromium` | `1.4, 1.6, 1.8, 1.4, 1.9, 1.7 ms` (`1.0–1.5` / `0.3–0.4`) | `1.2, 1.5, 1.5, 1.0, 1.3, 1.6 ms` (load `4.03`) | `0.6–1.0 ms` / `0.1–0.4 ms` |
| `iphone-webkit` | `42, 44, 41, 55, 50, 46 ms` (`35–48` / `4–6`) | `39, 51, 36, 24, 26, 30 ms` (load `6.92`) | `21–43 ms` / `2–4 ms` |

- **Does the boot cost matter?** Negligible on Chromium (`1–2 ms`). On WebKit (`24–55 ms`, once per app start at idle
  after the manifest fetch), a set ticked in that exact ~30–50 ms window could queue behind `catalogFoods.count()` due
  to WebKit's serialized origin IndexedDB scheduling, which is small and acceptable for batch 20 while PERF-K96d is
  planned.
- **PERF-K96d first-boot-only proposal (`CatalogMeta` flag):** **Sound**, with three guardrails for implementation:
  1. Treat missing/false `countsVerified` on existing `CatalogMeta` rows as unverified so upgrades verify once with no
     Dexie schema version bump.
  2. When setting `countsVerified: true` on an `'unchanged'` boot, write only `meta.catalog` without bumping
     `meta.tableVersions` or posting `castiron-data` (so live queries do not re-run), and check whether any unit test in
     `catalog.test.ts` asserts zero writes on `'unchanged'`.
  3. Note the narrow same-OS-boot rapid-reload window: reloading within seconds of first boot (before OS page-cache
     writeback flushes relaxed chunks to disk) will observe the in-memory count and flip `countsVerified: true`, so a
     power loss right after that reload would skip Boot 3's check unless flipping waits for a small `loadedAt` age floor
     (or the narrow window is explicitly accepted).

### 5. Static checks, bundle delta, regression E2E, and merge fit

- **Bundle delta:** `npm run check:bundle` PASS with **`15.69 KB` headroom** (`184.31 KB` / `200 KB` gzip; delta
  **`0.00 KB`** vs `46e80652`'s `15.69 KB`, because `catalog.ts` stays lazy-loaded outside the initial route).
- **Merge fit (`git merge-tree --write-tree f5995e97 <ref>`):** **CLEAN** (0 conflicts) against all 7 refs:
  `refs/coord/batch18` (`587fd104`), `refs/coord/batch19` (`c665230f`), `origin/Kav1n/clock-parse` (`df08b630`),
  `origin/Kav1n/pal-note` (`f2f850a0`), `origin/Kav1n/catalog-notice` (`2a956c02`), `origin/Kav1n/wipe-xtab`
  (`a367fbbc`), and `origin/Kav1n/test-fd9-type` (`51ce6acc`).

| Command | Load (1m) | Result |
| --- | --- | --- |
| `npx prettier --check <4 changed source files + note>` | 15.83 | PASS |
| `npm run typecheck` | 15.83 | PASS |
| `LINT_BASE=587fd104 npm run lint:changed` | 15.83 | PASS (6 files, 0 issues) |
| `npx vitest run apps/web/src/db --maxWorkers=2` | 15.83 | PASS (33 files, 496/496 tests) |
| Fail-before (`46e80652`) + 6 mutation runs | 27.20 | PASS (see mutation table; restored clean) |
| `nice -n 10 npm run data:build` + full-catalog `npm run build` | 14.70 / 29.67 | PASS (`13,390` foods, `903` exercises, `4319` modules) |
| Scratch boot2/count probe (`desktop-chromium`, full catalog) | 4.03 | PASS (`1 passed`, 5.6s; scratch deleted) |
| Scratch boot2/count probe (`iphone-webkit`, full catalog) | 6.92 | PASS (`1 passed`, 6.4s; scratch deleted) |
| `rm -rf apps/web/public/data && nice -n 10 npm run build` (fixtures) | 9.24 | PASS (`4319` modules; manifest `fixtures`) |
| `npm run check:bundle` | 11.62 | PASS (`15.69 KB` headroom; delta `0.00 KB`) |
| `npm run perf:chunks` | 12.37 | PASS (`196` entries inventoried) |
| `e2e/food-search-catalog-ready.spec.ts` (`desktop-chromium`) | 12.37 | PASS (`1 passed`, 5.2s) |
| `e2e/food-search-catalog-ready.spec.ts` (`iphone-webkit`) | 12.66 | PASS (`1 passed`, 4.8s) |
| `e2e/db-sw.spec.ts` (`desktop-chromium`) | 12.85 | PASS (`2 passed`, 7.0s) |
| `e2e/db-sw.spec.ts` (`iphone-webkit`) | 15.03 | PASS (`2 passed`, 6.1s) |
| `e2e/nutrition-search.spec.ts` (`desktop-chromium`) | 14.55 | PASS (`6 passed`, 21.7s) |
| `e2e/training-logger.spec.ts` (`desktop-chromium`) | 15.80 | PASS (`17 passed, 7 skipped`, 1.7m; 1-tap `39.2 ms`) |
| `e2e/training-logger.spec.ts` (`iphone-webkit`) | 17.72 | PASS (`21 passed, 3 skipped`, 2.6m; 1-tap `22.0 ms`) |

All Playwright runs used `nice -n 10 timeout 900 dbus-run-session -- npx playwright test <spec> --project=<p>
--workers=1 --retries=0 --trace=off` with `E2E_PORT=4964`. Fixture data (`source: "fixtures"`) restored before bundle
checks, single-spec runs, and hand-off.

## Claude confirmation, 2026-12-21 (`f5995e97`)

**Verdict: PASS** (0 blocking, 0 major, 0 minor, 0 nits). I agree with the Antigravity PASS above.

I read `git diff 46e80652..f5995e97` and formed my own view of M1, M2, N1 and N2 before reading the re-check.

- **M1 closed.** `storedCounts()` (`catalog.ts:208-228`) is called only from `loadUnlocked()` (`:256`), which runs
  under `locks.request(CATALOG_LOCK, run)`. It returns `{}` when `meta.catalog` is null, and counts only bundles whose
  hash already matches. `changedBundles()` stays pure and uses `!==`, so fewer and extra rows both reload only that
  bundle. The `catalog/updated` log carries `foodsReason` / `exercisesReason` (`'hash'` or `'count'`), no row data.
  The `meta.catalog` swap has no `durability: 'strict'`. Duplicate keys and foreign writers cannot make the count
  drift: the re-check's references (`CatalogFoodsFile` / `CatalogExercisesFile` enforce `count === rows.length` and
  strictly ascending keys; `catalog.ts:169` re-checks the count; the loader is the only writer of the two stores) are
  consistent with the diff. I did not re-audit every writer in the repo.
- **M2, N1 closed.** The boundary key and the page assertion are in `catalog.chunks.test.ts`; I did not rerun
  mutations (c), (e) and (f) myself, so I rely on the Antigravity table for them (see below).
- **N2 and stale comment closed.** `housekeeping.paged.test.ts:13` is a comment-only change. The note's ARCHITECTURE
  §3.2 proposal (`PERF-K96c.md:387-391`) is the N2 wording plus a count-check clause.
- **Scope.** 5 files: `catalog.ts`, `schema.ts` (doc comment), two db tests, the note. No perf, script or config change.

### Mutations I ran (`catalog.chunks.test.ts` + `catalog.test.ts`, 29 tests, restored with `git checkout --`)

| Change | Result |
| --- | --- |
| `f5995e97` as is | 29 passed |
| `46e80652` `catalog.ts` (fail-before) | 3 failed: lost chunk, extra rows, hash reason |
| Drop the count check | 2 failed: lost chunk, extra rows |
| Compare with `<` only | 1 failed: extra rows |
| Compare with `>` only | 1 failed: lost chunk |

Reading the counts outside the lock: not mutated. `loadUnlocked` is private and only reached through the lock, so
this needs a refactor rather than a one-line mutation; the structure already enforces it (agree with the earlier note).

### Results I relied on without rerunning

Second boot on both browsers (zero reloads after boot 1, `catalog/unchanged`, counts 13390 / 903), count-read timings,
bundle delta (15.69 KB headroom, 0.00 KB), `perf:chunks`, and the 7 single-spec runs are recorded in the section
above, with load shown per run. I ran no browser spec, build, or perf script, to leave the browser queue to the batch
19 gate. Timings: Chromium 1.0-1.9 ms, WebKit 24-55 ms per start (author and Antigravity agree). Not a boot problem; a
set ticked inside that WebKit window could wait briefly.

**PERF-K96d first-boot-only flag: sound.** A `countsVerified` flag defaults to unverified on existing rows, so there is
no schema bump. Two points to keep: write only `meta.catalog` when setting it (no `tableVersions` bump, no
`castiron-data` post), and verify after a short age so a power loss right after the first reload cannot slip past.
Cost: a loss after the verifying boot is no longer detected until the next data release.

### Merge fit

`git merge-tree --write-tree f5995e97` against `refs/coord/batch18`, `refs/coord/batch19` and the `origin/Kav1n/`
tips of `clock-parse`, `pal-note`, `catalog-notice`, `wipe-xtab`, `test-fd9-type`: all 7 clean.

### Commands (load average at start)

| Command | Load | Result |
| --- | --- | --- |
| `npm run typecheck` | 4.3 | PASS |
| `LINT_BASE=587fd104 npm run lint:changed` | 4.3 | PASS (6 files) |
| `npx prettier --check` on the 5 changed files | 4.3 | PASS |
| `npx vitest run apps/web/src/db --maxWorkers=2` | 4.4 | PASS (33 files, 496/496) |
| Fail-before and 3 mutation runs (table above) | 4.8 | as tabled |
| `git merge-tree --write-tree` x7 | 5.2 | 7 clean |
