VERDICT: FIX NEEDED

Reviewed `Kav1n/b4a-data-layer` at `25902f5` (`git diff Kav1n/feat-fitness-nutrition-app...HEAD`, 76 files, +11,989 / −21 lines) against `docs/task-specs/B4a.md`, the coordinator's Phase 2 / Phase 3 briefs and addenda, `docs/ARCHITECTURE.md` (§2.1, §3.2, §3.5, §4, §5, §6, §7.2, §11, §12, §16, §17, §19 #6/#7/#9), ADR-0001/0003/0006/0007, and `docs/notes/{B1,B1b,B2,B4a}.md`.

Summary of findings: **0 blockers, 3 major, 2 minor, 3 nits**. The overall architecture, transaction hygiene, test quality, and coverage are very strong, and `npm run ci` is green; the three major issues are targeted edge-case bugs in `nutritionDaily` lookback consistency, `importData` error/dedupe boundaries, and `putMerged` outbox handling for newer-version records.

---

## `npm run ci` result

Ran `. .\scripts\env.ps1; $env:E2E_PORT = 4950; npm run ci` on `25902f5` → **PASS (`exit 0`, 7m18s)**:

```text
prettier --check .               All matched files use Prettier code style!
eslint . --max-warnings 0        clean (exit 0)
typecheck                        server, web (app + node + sw), core, data, root, e2e — clean (exit 0)
vitest run --coverage            Test Files  91 passed (91) | Tests  1980 passed (1980)
  All files                      95.98% stmts | 88.56% branch | 95.08% funcs | 97.06% lines
  apps/web/src/db                99.64% stmts | 95.72% branch | 99.62% funcs | 100.00% lines  (gate: 90/85)
  apps/web/src/db/derived        100.0% stmts | 90.69% branch | 100.0% funcs | 100.00% lines
  apps/web/src/db/read           100.0% stmts | 100.0% branch | 100.0% funcs | 100.00% lines
  apps/web/src/lib               96.83% stmts | 88.93% branch | 98.66% funcs | 98.19% lines
  apps/web/src/app/boot.ts       98.27% stmts | 92.00% branch | 100.0% funcs | 100.00% lines
build                            data:ensure + vite build + injectManifest sw (28 precache entries, 1114.67 KiB)
check:bundle                     index 190.93 KB + rolldown-runtime 0.35 KB = 191.28 KB gzip (budget 200.00 KB, 8.72 KB headroom)
playwright test                  97 passed, 2 skipped (db-perf on desktop-webkit & iphone-webkit by spec) (2.0m)
npm audit --audit-level=high     4 moderate (pre-existing workbox-build -> glob -> minimatch), 0 high/critical (exit 0)
```

---

## Issues

### 1. [major] `apps/web/src/db/derived/nutritionDaily.ts:42,220-226` — 60-calendar-day `HISTORY_LOOKBACK_DAYS` cutoff disagrees with B1b's 28-logged-day `dayCompleteness` rule and makes `completeness` depend on `from`

- **What is wrong:** ARCHITECTURE §4.9 and B1b's `dayCompleteness` (`packages/core/src/nutrition/completeness.ts:4,23-30`) classify automatic day completeness against the median energy of the **previous 28 logged days** (`item.day < day.day && item.complete !== false && isLoggedDay(item)`, `.slice(0, 28)`), with no calendar-day cutoff. `readNutritionDaily(from, to)` instead queries `diaryEntries` and `dayStatus` only over `[addDays(from, -60), to]`.
  1. Whenever a user's 28 prior logged days span more than 60 calendar days before `from` (e.g., logging 2–3 days/week where 28 logged days span 65–98+ calendar days, or returning from an absence), `readNutritionDaily` drops older logged days, altering the baseline median or dropping below `COMPLETENESS.minHistoryDays` (`7`) so a partial snack day is misclassified as `'complete'`.
  2. Because `getNutritionDaily(from, to)` caches per `(from, to)`, **the exact same day gets different `completeness.auto` and `completeness.effective` values depending on the caller's `from` date**: Today/Diary (1-day) and WB-5 (7-day) see `'complete'`, while Progress PR-4 / TDEE (90-day) sees `'incomplete'`.
- **Evidence:** Executed against `getNutritionDaily` on `fake-indexeddb`:
  ```ts
  // 8 logged days of 2400 kcal on 2026-09-20..2026-09-27 (70–77 days before 2026-12-06),
  // then a single 400 kcal snack on 2026-12-06 (< 0.5 * 2400 = 1200 -> incomplete).
  dayCompleteness({ day: '2026-12-06', energyKcal: 400, entryCount: 1 }, history); // => 'incomplete'
  const [single] = await getNutritionDaily('2026-12-06', '2026-12-06', db);
  const ninety   = await getNutritionDaily('2026-09-08', '2026-12-06', db);
  // single.completeness.auto === 'complete'
  // ninety.find(d => d.day === '2026-12-06').completeness.auto === 'incomplete'
  ```
- **Suggested fix:** Keep one indexed query per input table while ensuring at least 28 eligible prior logged days before `from` are included — e.g., read `db.diaryEntries.where('day').belowOrEqual(to).toArray()` and `db.dayStatus.where('day').belowOrEqual(to).toArray()` inside `readNutritionDaily` (it feeds `derived` at idle), or walk `where('day').belowOrEqual(to).reverse()` stopping once `from` is passed and 28 distinct prior logged days (`complete !== false`, `energyKcal > 0`) have been collected.

---

### 2. [major] `apps/web/src/db/transfer.ts:261-273,276-280,337,381-386` (and `apps/web/src/db/write.ts:385`) — `importData` rejects with an uncaught exception in two bad-input paths despite its `"Never throws for bad input"` contract

- **What is wrong:** `importData(input)` documents (`transfer.ts:276`): *"Imports an export file (the text, or an already parsed value). Never throws for bad input: the report says what happened."* Two reachable input paths throw uncaught errors out of `importData` instead:
  1. **Logical-key dedupe size overflow on valid JSON text (`transfer.ts:266`):** If a JSON file contains two individually valid `dayStatus` or `exercisePrefs` records for the same logical key that are each `≤ 40,960` bytes (for example, carrying distinct unknown fields from a newer client) whose merged winner exceeds `MAX_RECORD_BYTES`, step 1 commits both records to IndexedDB, and step 2 (`dedupeTable`) calls `putMergedMany(table, winners, { enqueue: true }, db)` with default `onInvalid: 'throw'`. `putMergedMany` throws `RecordTooLargeError`, aborting `dedupeTable`, logging `transfer/import.failed`, **rejecting `importData`**, and leaving **two un-deduped live rows for the same logical key** in IndexedDB.
  2. **Non-JSON values in unknown keys of parsed-object inputs (`transfer.ts:337`, `write.ts:385`):** `importData` explicitly accepts an already-parsed object (used by `e2eSeed.ts:importFile`). Because `parseRecord` uses `z.looseObject(...)`, unknown keys carrying `undefined`, `NaN`, `Infinity`, `Date`, etc. pass `parseRecord` untouched, and `canonicalByteLength(parsed.record)` at `transfer.ts:337` (as well as `canonicalJson` in `write.ts:385` even with `onInvalid: 'skip'`) throws `CanonicalJsonError`, which is caught by `transfer.ts:381` as a storage failure and rethrown.
- **Evidence:** Executed against `importData` on `fake-indexeddb`:
  ```ts
  // (a) Pure JSON string: two valid dayStatus rows for '2026-12-06' (25,434 B and 25,435 B):
  await importData(JSON.stringify({ format: 'castiron-export', version: 1, ..., tables: { dayStatus: [ds1, ds2] } }), db);
  // Rejects with: RecordTooLargeError: dayStatus: record is 50488 bytes; the limit is 40960
  // Leaves 2 live rows for '2026-12-06' in db.dayStatus.

  // (b) Parsed object with unknown key x_undef: undefined:
  await importData({ format: 'castiron-export', version: 1, ..., tables: { waterLogs: [{ ...valid, x_undef: undefined }] } }, db);
  // Rejects with: CanonicalJsonError: Not canonical JSON at $.x_undef: a undefined is not a JSON value
  ```
- **Suggested fix:**
  1. Catch `CanonicalJsonError` around `canonicalByteLength(parsed.record)` in `transfer.ts:337` (and around `canonicalJson` in `write.ts:385` when `options.onInvalid === 'skip'`) and record the failure via `fail(table, index, record, err)` / `invalid.push(...)`.
  2. For logical-key tables in `importData`, check before committing (or fold in memory against stored live rows for those keys) that `dedupeLogicalKeys` winners stay within `MAX_RECORD_BYTES`, rejecting the offending incoming record(s) into `failed` rather than throwing after partial commit.

---

### 3. [major] `apps/web/src/db/write.ts:303,386,401` — `putMerged` / `putMergedMany` with `enqueue: true` skips outbox queueing and the `MAX_RECORD_BYTES` guard when `parsed.newer` is true

- **What is wrong:** ARCHITECTURE §4.7 specifies for a record from a newer client (`v > TABLES[table].version`): *"the record is **not pushed**: **its outbox row waits until the app updates**."* ARCHITECTURE §7.3 Push step 2 matches this (*"build a batch from outbox rows in `queuedAt` order... Records with a `v` newer than this client are skipped (§4.7)"*), and `enqueueAllSynced` in `apps/web/src/db/account.ts:56` *does* enqueue `v > current` records. In `write.ts`, however, lines `386` and `401` gate both the size guard and outbox queueing on `!parsed.newer`:
  ```ts
  if (options.enqueue === true && !parsed.newer) { /* MAX_RECORD_BYTES check */ }
  ...
  if (options.enqueue === true && !parsed.newer) state.enqueue.set(parsed.record.id, table);
  ```
  1. When a signed-in user imports a JSON export containing a valid `v: 2` record (`importData` passes `enqueue: true`), `putMergedMany` writes the row locally (`imported: 1`) **without creating an outbox row**. Even after the user updates Castiron to v2, that imported record will never be pushed to the server.
  2. Passing a `v: 2` record (or merging a stored `v: 1` row with an incoming `v: 2` row) into `putMerged` / `putMergedMany` with `enqueue: true` bypasses `MAX_RECORD_BYTES`, storing records `> 40,960` bytes that will fail push once upgraded.
- **Evidence:** Executed on `fake-indexeddb` with `syncState.identity` signed in:
  ```ts
  const rep = await importData(JSON.stringify(exportWithV2WaterLog), db);
  // rep.imported === 1, but await db.outbox.count() === 0
  // Calling enqueueAllSynced({}, db) immediately afterwards queues 1 row (inconsistent).
  // Calling putMergedMany('waterLogs', [v2RecordOf42370Bytes], { enqueue: true }, db)
  // succeeds with { changed: 1, invalid: [] } despite 42,370 > 40,960.
  ```
- **Suggested fix:** Remove `&& !parsed.newer` at `apps/web/src/db/write.ts:386` and `401` (and update the comment at line `303` plus `write.test.ts:336-346`): `enqueue: true` should enforce `MAX_RECORD_BYTES` and upsert the `outbox` row so it waits in `outbox` until the app updates while B4b's push skips `v > current` per §7.3.

---

### 4. [minor] `eslint.config.js:350-413` — Incomplete `no-restricted-imports` coverage for ARCHITECTURE §2.1 web rows (`ui/`, `db/`, `sync/`, and feature access to `db`/`sync` internals & `workers/`)

- **What is wrong:** Deliverable 13 (`B4a.md:149`) asks to *"Add the web rows of §2.1 to the root `eslint.config.js` as `no-restricted-imports` overrides"*. `eslint.config.js` enforces the `dexie` rule, `lib/`, `workers/`, `db/read/`, `features → other feature internals`, and `features → app/` (`contributions.ts` types-only), **but leaves the remaining §2.1 web rows (and §5's `db/index.ts` entry rule) unenforced**:
  - `apps/web/src/ui/**` can import `@/db`, `@/sync`, `@/features/*`, `@/app/*`, and `@/workers/*` (§2.1 allows only `lib`, `core/*`, `react-aria-components`, `lucide-react`, `uplot`).
  - `apps/web/src/db/**` can import `@/ui`, `@/sync`, `@/features/*`, `@/app/*`, and `@/workers/*` (§2.1 allows only `lib`, `core/*`, `dexie`, `dexie-react-hooks`).
  - `apps/web/src/sync/**` can import `@/ui`, `@/features/*`, and `@/app/*` (§2.1 allows only `db`, `lib`, `core/*`).
  - `apps/web/src/features/**` can import `db` internals (`@/db/write`), `sync` internals (`@/sync/status`), and `@/workers/*` (§2.1 & §5 allow only `ui`, `db` public entry, `lib`, `core/*`, `sync/index.ts`, and another feature's `index.ts`).
- **Evidence:** Verified via `ESLint.lintText` against `eslint.config.js` (0 errors reported on any of the following):
  ```text
  apps/web/src/ui/probe.tsx:       import { put } from '@/db';                      => ALLOWED
  apps/web/src/ui/probe.tsx:       import { router } from '@/app/router';           => ALLOWED
  apps/web/src/db/probe.ts:        import { Button } from '@/ui/Button';            => ALLOWED
  apps/web/src/db/probe.ts:        import { x } from '@/sync';                      => ALLOWED
  apps/web/src/sync/probe.ts:      import { Button } from '@/ui/Button';            => ALLOWED
  apps/web/src/features/x/probe.ts: import { put } from '@/db/write';               => ALLOWED
  apps/web/src/features/x/probe.ts: import { s } from '@/sync/status';              => ALLOWED
  apps/web/src/features/x/probe.ts: import { w } from '@/workers/search.worker';    => ALLOWED
  ```
- **Suggested fix:** Add layer `extraPatterns` blocks in `eslint.config.js` for `ui/**`, `db/**`, `sync/**`, and `features/**` (restricting `@/db/...` and `@/sync/...` subpaths to their public barrels and banning `@/workers`), and add matching cases to `apps/web/src/db/import-rules.test.ts`.

---

### 5. [minor] `apps/web/src/db/account.ts:101-117` — `wipeSyncedStores` leaves `foreign` rows behind

- **What is wrong:** `wipeSyncedStores` implements the data wipe for ARCHITECTURE §5.3 *"Sign in, choose Use the account's data"* and *"Different user, or `dekGen` changed ... discard it"*. It clears all 16 `SYNCED_TABLES` plus `outbox`, `recordSeq`, `derived` (and `photos` when `keepPhotos: false`), **but does not clear `foreign`**. Any unreadable pulled rows (`ForeignRow`) from the previous user or old `dekGen` remain in `db.foreign`: on the next app-version bump, housekeeping's `retryForeignIfNewVersion` will attempt to decrypt them under the new user's / new generation's DEK (failing permanently on AAD mismatch) and `/diagnostics` will report stale `foreign` counts.
- **Evidence:** Putting a `ForeignRow` in `db.foreign` and calling `await wipeSyncedStores({ keepPhotos: false }, db)` leaves `await db.foreign.count() === 1` while `outbox` and `recordSeq` are `0`.
- **Suggested fix:** Include `'foreign'` in `const local: LocalStoreName[] = ['outbox', 'recordSeq', 'derived', 'foreign']` in `apps/web/src/db/account.ts:105` and assert `expect(await db.foreign.count()).toBe(0)` in `store-lifecycle.test.ts`.

---

### 6. [nit] `e2e/support/seed.ts:5-20,120-139`, `apps/web/src/db/testing/e2eSeed.ts:1-11,76-81`, and `apps/web/src/db/meta.ts:18` — Missing outbox documentation on `seedRecords` and minor `CatalogMeta` doc drift

- **What is wrong:**
  1. Q1 relies on `seedRecords` (`e2e/support/seed.ts`), and its specification requires the doc comment to state whether `seedRecords` enqueues outbox rows. Neither `e2e/support/seed.ts` nor `apps/web/src/db/testing/e2eSeed.ts` mentions `outbox` in its doc comments (at runtime, `importData` passes `enqueue: true`, so in a fresh signed-out context `syncState.identity` is absent and **0** outbox rows are written, whereas if `syncState.identity` is already present in IndexedDB, outbox rows **are** enqueued).
  2. `apps/web/src/db/meta.ts:18` documents `CatalogMeta.hashes` as *"Bundle name (`foods`, `exercises`, `words`, `blocklist`) → its SHA-256"*, whereas `catalog.ts:49,227` only stores `foods` and `exercises` there.
- **Evidence:** Direct inspection of `e2e/support/seed.ts:5-20,120-139`, `apps/web/src/db/testing/e2eSeed.ts:1-11,76-81`, and `apps/web/src/db/meta.ts:18`.
- **Suggested fix:** Document the `outbox` / `syncState.identity` behavior on `seedRecords` in `e2e/support/seed.ts` (and `e2eSeed.ts`), and update `meta.ts:18` to say `foods` and `exercises`.

---

### 7. [nit] `apps/web/src/lib/log.ts:7-9,39,70-84` — `DATA_STRING_RE` and doc comment overstate protection against single-token usernames, notes, or keys

- **What is wrong:** Every `log()` call in B4a itself passes strictly numbers, booleans, error class names (`errorCode`), and fixed short codes. However, `log.ts:8` states *"a careless caller can't leak food names, notes or usernames"*, while `DATA_STRING_RE = /^[A-Za-z0-9_.:/+-]{1,80}$/` permits any space-free string up to 80 characters — which matches every valid Castiron username (`[a-z0-9._-]{3,32}`), single-word food names/notes (`"Oatmeal"`, `"sick"`), 30-char Crockford recovery keys, base64url tokens/salts, and IPv4/IPv6 addresses.
- **Evidence:** `sanitizeLogData({ username: 'lifter_42', note: 'sick', ip: '192.168.1.1' })` returns all three unredacted.
- **Suggested fix:** Denylist sensitive `data` keys in `sanitizeLogData` (e.g., `username`, `passphrase`, `recoveryKey`, `token`, `cookie`, `salt`, `authKey`, `ip`, `name`, `note`, `brand`, `query`, `text`, `message`, `stack` → `REDACTED`) and clarify the doc comment in `lib/log.ts` that `DATA_STRING_RE` only blocks multi-word/free-form prose, not single-token identifiers.

---

### 8. [nit] `apps/web/vite.config.ts:72` — Duplicate precache manifest entries for `manifest.webmanifest` and `icons/*.png`

- **What is wrong:** `VitePWA` automatically injects `manifest.webmanifest` and its three `manifest.icons` (`icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png`) into `self.__WB_MANIFEST`, and `injectManifest.globPatterns` (`['**/*.{js,css,html,svg,png,webmanifest,woff2,wasm}', 'data/*.json']`) matches those four files a second time. Workbox deduplicates identical `{url, revision}` pairs at install time so runtime behavior is unaffected, but `dist/sw.js` carries 28 entries for 24 unique files.
- **Evidence:** Inspected `apps/web/dist/sw.js`: `manifest.webmanifest`, `icons/icon-192.png`, `icons/icon-512.png`, and `icons/icon-maskable-512.png` each appear twice in `precacheAndRoute([...])` with identical MD5 revisions.
- **Suggested fix:** Set `includeManifestIcons: false` in `VitePWA({ ... })` (and omit `webmanifest` from `globPatterns`, or keep one source) so each precached file is listed once.

---

## Missing deliverables & views on author's proposals

### Missing deliverables
- **None.** Every deliverable 1–14 of `B4a.md`, every Phase 2 and Phase 3 addition (`main.tsx` boot wiring + `DbEventBanner`, `setDiagnosticsLogger`, boot settings Zod check, parallel `fillBootSnapshot`, `DEVICE_KEYS`-driven `deleteDatabase`, `catalog.ts` + `reloadCatalog` + `useCatalogStatus`, `db/read/catalog.ts`, `foodCache.ts` + `clearFoodCache`, SW data caching, `lib/index.ts`, E2E seed helper, and core `sideEffects`), and every listed Vitest / property / Playwright test is present.

### Views on proposals and follow-ups in `docs/notes/B4a.md`
1. **ARCHITECTURE §12 service-worker IndexedDB wording fix (author's Phase 2 proposal):** **Endorse.** ARCHITECTURE §12 simultaneously requires `ExpirationPlugin({ maxEntries: 200 })` and says *"The service worker never opens IndexedDB."* In `workbox-expiration@7.4.1`, `ExpirationPlugin` stores per-URL timestamps in its own `workbox-expiration` IndexedDB database (`idb`), while never touching Castiron's `castiron` database. Updating §12 to *"The service worker never opens the app's `castiron` database (Workbox's `ExpirationPlugin` keeps its own `workbox-expiration` metadata store)"* resolves the contradiction accurately without weakening the isolation invariant. (Note for B8: `/diagnostics` "Clear caches" should either delete `upc-*` via `caches.delete`—which `ExpirationPlugin` tolerates—or also delete `workbox-expiration` if resetting cache metadata.)
2. **`packages/core/package.json` `"sideEffects": ["./src/schema/zod.ts"]` + guard test proposal:** **Endorse.** Keeping `./src/schema/zod.ts` in `sideEffects` is mandatory so Rolldown retains `z.config({ jitless: true })` under our `script-src 'self' 'wasm-unsafe-eval'` CSP while still tree-shaking unused core modules. Adding a small unit test in `packages/core` asserting that `package.json#sideEffects` includes `./src/schema/zod.ts` (and scanning `packages/core/src` for unexpected top-level stateful calls) is a worthwhile safeguard.
3. **`DbEventBanner` placement (`db/DbEventBanner.tsx` → `app/`):** **Agree (optional for B8).** Placing it in `db/` cleanly respected U1's ownership of `app/**` and imports nothing from `ui/`; B8 or U1 can relocate it later if desired, or leave it where it is.
4. **Initial-route bundle headroom (`191.28 / 200.00 KB` gzip, `8.72 KB` remaining):** **Strongly agree.** Feature tasks B5–B8 must keep all screens behind `lazyRouteComponent` and keep feature `index.ts` contribution objects lightweight so the initial `/` / `/today` chunk stays under 200 KB gzip.
5. **Follow-ups (`words`/`blocklist` not in IndexedDB; `FoodCacheFood` OFF schema; main-thread `CatalogFoodsFile` Zod parse):**
   - `words` and `blocklist`: **Confirmed aligned with ARCHITECTURE §5.1 and §10** (neither has a Dexie store in §5.1, and §10 specifies `crypto.worker` reads `/data/words.*.json` and `/data/blocklist.*.json` from the SW precache).
   - `FoodCacheFood`: **Agree** — B5 should define a Zod schema for mapped Open Food Facts items and narrow `FoodCacheFood`.
   - Main-thread Zod parse of the full 13.4k-food bundle (~6.5 MiB JSON) at idle: **Agree to watch in Q4**; `catalog.ts` already parses before chunked writes and yields via `idle()` between 2,000-row transactions, but moving `JSON.parse` + `CatalogFoodsFile.safeParse` to a worker is a clean optimization if Q4 measures main-thread jank.

---

## Checked and fine

- **Schema vs ARCHITECTURE §5.1 (`apps/web/src/db/schema.ts`):** Compared all **16 synced stores** (`diaryEntries`, `customFoods`, `recipes`, `savedMeals`, `waterLogs`, `dayStatus`, `bodyMetrics`, `checkIns`, `targets`, `settings`, `workouts`, `sets`, `routines`, `programs`, `customExercises`, `exercisePrefs`) and all **12 local-only stores** (`outbox`, `recordSeq`, `syncState`, `keys`, `meta`, `catalogFoods`, `catalogExercises`, `foodCache`, `photos`, `derived`, `foreign`, `diagnostics`) store-by-store and index-by-index against §5.1. **Zero store or index differences.** `SYNCED_TABLES` derives directly from B1's `TABLE_NAMES` with `satisfies Record<TableName, string>`.
- **Write path & HLC monotonicity (`apps/web/src/db/write.ts`, `meta.ts`):**
  - Every write runs one `'rw'` transaction over `[...tables, 'outbox', 'meta', 'syncState']` with **zero non-IndexedDB `await`s** inside any transaction across the entire `db/` layer.
  - Ran an independent two-connection `fake-indexeddb` probe (`createDb('probe-two-conn')` × 2) interleaving 60 concurrent `put` and `upsertByKey` writes across both connections plus sequential `remove` → `restore` → `put` writes under a backwards-stepping `Date.now()`: **60/60 unique HLCs**, `meta.clock` matched the max HLC, and sequential stamps remained strictly monotonic under clock regression.
  - Schema validation failures throw `WriteValidationError` and abort the transaction leaving records, `outbox`, and `meta` byte-for-byte unchanged, with zero `BroadcastChannel` posts.
  - `outbox` `rev` increments by 1 while preserving `queuedAt`; `tableVersions` bumps once per touched table per transaction; `afterCommit` walks `tx.parent` to the root transaction's `complete` event; no `outbox` row or `dirty` message is emitted without `syncState.identity`.
  - `putMerged` canonically compares `stored` vs `parsed.record` (`canonicalJson`) and performs zero writes, clock updates, version bumps, outbox writes, or broadcasts when equal (both with and without `enqueue: true`), and advances `meta.clock` via `recv` (ignoring >24h future HLCs while returning `future: true`).
  - `remove` → `restore` preserves all tombstone fields and increments `outbox.rev` so in-flight delete pushes cannot strand resurrected records; `requestPersistenceOnce()` runs after commit on the first stamped write, persists `true` / `false` / `null`, and degrades cleanly when `navigator.storage.persist` is absent or rejects.
- **Catalog loader & concurrent two-tab behavior (`apps/web/src/db/catalog.ts`, `catalogStatus.ts`):**
  - Dynamically imported (`catalog-*.js` chunk, 3.61 KB gzip) so B2's bundle schemas stay off the initial route.
  - Fetches `/data/manifest.json`, compares SHA-256 hashes against `meta.catalog`, fetches only changed bundles, verifies SHA-256 + `CatalogFoodsFile` / `CatalogExercisesFile` + `entry.count` **before** any IndexedDB write, writes in 2,000-row transactions with idle pauses, deletes absent keys in 2,000-key transactions only after all puts succeed and before swapping `meta.catalog`, and swaps `meta.catalog` + `bumpLocalStores` last in one `'rw'` `meta` transaction (recomputing catalog-dependent `getDerived` entries without a user write).
  - **When two tabs load at the same time:** Under `navigator.locks` (`castiron-catalog`, exclusive), Tab B waits while Tab A validates, writes, and swaps `meta.catalog`; once released, Tab B fetches `manifest.json`, reads the updated `meta.catalog`, sees `changed.length === 0 && sameRelease`, fetches zero bundles, logs `catalog/unchanged`, and resolves `'unchanged'`. Without `navigator.locks`, both tabs run idempotent `bulkPut`/`bulkDelete`/`setMeta` (bumping `tableVersions` twice without corrupting data).
- **Export, import & CSV (`apps/web/src/db/transfer.ts`):**
  - `exportData` produces `{ format: 'castiron-export', version: 1, exportedAt, app: { version }, tables }` from one `'r'` transaction across `SYNCED_TABLES`, preserving envelopes, excluding tombstones, and omitting `syncState`, `keys`, and all local stores.
  - `importData` imports in batches of 500 with `mergeStored: true`, never mints new stamps, enforces `MAX_RECORD_BYTES` (`40,960` B) and cross-table / local-table ID uniqueness, guards against `__proto__` / `constructor` / `prototype` keys via `Map` + `Object.hasOwn`, and is strictly idempotent on re-import (`imported: 0`, `tableVersions`, `outbox`, and `meta.clock` unchanged).
  - `exportCsv` (`sets.csv`, `diary.csv`, `body.csv`) writes UTF-8 BOM + CRLF, converts to user display units (`kg`/`lb`, `cm`/`in`, `kcal`/`kj`), leaves missing nutrients empty (never `0`), excludes tombstones and sets of deleted workouts, quotes per RFC 4180, and prefixes strings starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`.
- **Derived infrastructure & day targets (`apps/web/src/db/derived.ts`, `targets.ts`):**
  - `getDerived` captures `meta.tableVersions` *before* `compute` runs (concurrent writes leave the cached row conservatively stale, never falsely fresh) and coalesces concurrent identical computes; `useDerived` implements SWR (renders matching-`calcVersion` value immediately, recomputes via `runWhenIdle`).
  - `getDayTargets` / `getTargetsRange` select the last live check-in with `effectiveFrom <= day` ordered by `(effectiveFrom, hlc, id)`, return `null` when `targets.mode === 'off'` or before the first check-in, apply B1b's `trainingDayMacros` shift only on `weekdays` programs within `startDay..endedDay` (never `rotation`) while conserving `7 × base.energyKcal` across any 7 consecutive days, and execute 1 read transaction with 1 query per input table (`checkIns`, `programs`, `targets`, `settings`).
- **Housekeeping, `foodCache`, & S1 local helpers (`housekeeping.ts`, `foodCache.ts`, `photos.ts`, `diagnostics.ts`, `account.ts`, `bootSnapshot.ts`):**
  - Tombstone purge respects the 90-day boundary (89d kept, 91d purged), skips rows present in `outbox`, removes `recordSeq` rows, and avoids bumping `tableVersions`.
  - Every `foodCache` mutation (`putFoodCache` including LRU eviction at 5,000, `touchFoodCache`, `deleteFoodCache`, `clearFoodCache`, and housekeeping `trimFoodCache`) bumps `meta.tableVersions.foodCache` and posts `{ type: 'tables', tables: ['foodCache'] }` on `castiron-data` (and does nothing on no-op calls).
  - `putPhoto`, `listPhotos` / `usePhotos` (newest `takenAt` first, `from`/`to`/`pose` filters), `getPhoto`, `deletePhoto` → `restorePhoto`, `photoCount`, `StorageFullError` on `QuotaExceededError`, `readDiagnostics` / `clearDiagnostics` (500-row ring, `Dexie.ignoreTransaction`), `retryForeign()` (`false` when unregistered), `deleteDatabase()` (removes every key in `DEVICE_KEYS` via `removeStorage` and resets nodeId/snapshot), and `getBootSnapshot()` (synchronous, ignores `settings`, counts tombstones, parallel per-store `limit(1)` key reads) all behave as specified without touching `outbox` or `meta.clock`.
- **Service worker (`apps/web/src/sw.ts`, `vite.config.ts`, `db/dataRoutes.ts`, `e2e/db-sw.spec.ts`):**
  - Verified `apps/web/dist/sw.js` after `npm run build`: precaches `data/manifest.json` and all four hashed bundles (`foods-generic`, `exercises`, `words`, `blocklist`), contains **0** `data/upc/` entries, has `maximumFileSizeToCacheInBytes: 8 MiB`, injects `"2026-10-29"` with **0** leftover `__UPC_RELEASE__` tokens, caches UPC shards `CacheFirst` in `upc-2026-10-29` (`maxEntries: 200`), deletes only other `upc-*` caches on `activate`, denies `/api` and `/data` in `NavigationRoute`, leaves `/api/*` and cross-origin OFF requests untouched, and preserves B0's `SKIP_WAITING` prompt-mode listener.
- **E2E seed helper (`apps/web/src/db/testing/e2eSeed.ts`, `e2e/support/seed.ts`, `e2e/db-seed.spec.ts`):**
  - Verified `apps/web/dist` (1,026 files) and `dist/sw.js`: **0 files** matching `seed` / `__e2e` / `e2eSeed`, **0 string hits** for `e2eSeed` / `castironSeed` / `/__e2e/` in any emitted JS asset or SW bundle, and absent from the precache list (on a deployed site `/__e2e/seed.html` only hits the SPA NotFound route with no seed script). `seedRecords` stamps deterministically (`e2e5eed000000001`), runs `importData()` (schema-validated, `tableVersions` bumped, `tables` message posted), throws on any rejected record, and passes in all 3 Playwright projects.
- **CSP guard & `packages/core/package.json` `sideEffects` (`e2e/db-csp.spec.ts`):**
  - Locally tested both negative cases (restoring byte-for-byte afterwards, `git status` clean):
    1. Setting `"sideEffects": false` in `packages/core/package.json` → `vite build` dropped `src/schema/zod.ts` and `e2e/db-csp.spec.ts` **failed** (`securitypolicyviolation events detected`).
    2. Removing `z.config({ jitless: true })` from `packages/core/src/schema/zod.ts` → `e2e/db-csp.spec.ts` **failed** (`securitypolicyviolation events detected`).
    3. Restoring `"sideEffects": ["./src/schema/zod.ts"]` and `z.config({ jitless: true })` → `e2e/db-csp.spec.ts` **passed** and `npm run check:bundle` **passed** at `191.28 KB` gzip.
- **Lint rules (`eslint.config.js`, `db/import-rules.test.ts`):**
  - Confirmed `feature → dexie`, `worker → db/write`, `feature → value from app/contributions`, and `lib → db/` all fire, while `worker` imports of `comlink`, `minisearch`, `hash-wasm`, `zxing-wasm`, `?url` assets, `lib/**`, `db/read/**`, `db/keys.ts`, and `@castiron/core/*` all pass. (Note: raw CLI `npx eslint --stdin` requires `project: false` when probing synthetic paths outside `tsconfig.json`, as `db/import-rules.test.ts` rightly configures.)
- **Query budget (`db/testing/seed.ts`, `e2e/db-perf.spec.ts`) & Scope:**
  - Deterministic `mulberry32` heavy seed (~14,978 diary entries, 20,064 sets); 40 real-browser IndexedDB queries per round in Chromium, all 5 budgeted queries well under p95 < 50 ms (paged 100-set `setsOfExerciseByDate` per coordinator decision, with `setsOfExerciseAllTime` reported as unbudgeted reference).
  - Scope clean: only allowed B4a + Phase 2 + Phase 3 paths modified; `db/keys.ts` untouched; only `workbox-expiration@7.4.1` added to `apps/web/package.json`; only `"sideEffects"` changed in `packages/core/package.json`.

---

## Unverified

- **Real iPhone hardware / iOS Home Screen standalone mode (§19 #6, #7, #9):** Cross-tab `liveQuery` refresh, `navigator.locks` serialization in iOS standalone Web Apps, `navigator.storage.persist()` return value, and the 7-day ITP eviction exemption on physical iOS 18.4+ hardware cannot be tested on this Windows 11 environment (Playwright `desktop-webkit` and `iphone-webkit` pass; real-device verification remains in the Phase 4 checklist).
- **Full-USDA-bundle catalog parse latency on mobile hardware:** CI runs on the offline fixture bundle (200 foods, 68 exercises); main-thread `CatalogFoodsFile` validation time on the full 13,390-food bundle on an iPhone is **unverified** until Q4.


---

## Re-review 1

VERDICT: PASS

Reviewed `b75dba0..94dd3e5` on `Kav1n/b4a-data-layer` (merge `3a8582f` + 8 fix/test/note commits across 21 files, +988 / −79 lines after the merge) against `docs/notes/B4a-review.md`, the coordinator's fix brief (`b4a-fix1.txt`), `docs/notes/B4a.md` ("Review fixes (round 1)"), and `docs/ARCHITECTURE.md` (§2.1, §4.7, §4.9, §4.10, §5, §6, §7.2, §7.3, §12, §17). Read all 21 changed files in full and re-ran every original repro plus new adversarial probes independently.

Summary: **7 of 8 items FIXED, 1 item PARTLY FIXED (#4 ESLint); 0 blockers, 0 major, 1 minor, 1 nit.** Every runtime data-layer invariant, all three Round-0 major bugs, the integration merge, and scope boundaries are clean and ready to merge; the two remaining findings are small follow-ups (non-normal-form / worker-test import-rule edge cases in `eslint.config.js` and 3 uncovered defensive/corrupt-row `catch` lines in `transfer.ts` / `write.ts`).

### `npm run ci` totals (`$env:E2E_PORT = '4950'`)

Ran `. .\scripts\env.ps1; $env:E2E_PORT = '4950'; npm run ci` twice under heavy parallel worktree load on this machine, rerunning each load-timed-out test standalone per spec:

- **Run 1 (`CI EXIT: 1` at `test:coverage`):** `format:check`, `lint`, and `typecheck` passed (`exit 0`). In `vitest run --coverage`, 91 files / 2,038 tests passed, while 2 Vitest fork workers (`apps/web/src/app/Shell.test.tsx` and `apps/web/src/db/transfer.test.ts`) hit `[vitest-pool-runner]: Timeout waiting for worker to respond` under CPU contention, leaving partial coverage (`86.97%` lines / `75.92%` branches on `apps/web/src/db/**`).
  - **Standalone rerun of the 2 files:** `npx vitest run apps/web/src/app/Shell.test.tsx apps/web/src/db/transfer.test.ts` → **PASS (`exit 0`, 2 files, 67 tests, 17.87s)**.
- **Run 2 (`CI EXIT: 1` at `e2e`):**
  - `prettier --check .`: **PASS (`exit 0`)**
  - `eslint . --max-warnings 0`: **PASS (`exit 0`)**
  - `typecheck` (server, web app/node/sw, core, data, root, e2e): **PASS (`exit 0`)**
  - `vitest run --coverage`: **PASS (`exit 0`)** — **93 test files passed (93), 2,105 tests passed (2,105)**
    - All files: `96.17%` stmts | `88.92%` branches | `95.35%` funcs | `97.18%` lines
    - `apps/web/src/db` (summary row): `99.27%` stmts | **`94.57%` branches** | `100.00%` funcs | **`99.71%` lines** (gate: `90` lines / `85` branches)
    - `apps/web/src/db/derived`: `100.00%` stmts | `93.44%` branches | `100.00%` funcs | `100.00%` lines
    - `apps/web/src/db/read`: `100.00%` stmts | `100.00%` branches | `100.00%` funcs | `100.00%` lines
    - `apps/web/src/db/testing`: `98.79%` stmts | `82.81%` branches | `100.00%` funcs | `99.33%` lines
    - `apps/web/src/lib`: `96.88%` stmts | `89.11%` branches | `98.68%` funcs | `98.21%` lines (`log.ts`: `96.49%` lines / `91.37%` branches)
    - `apps/web/src/app/boot.ts`: `98.36%` stmts | `86.20%` branches | `100.00%` funcs | `100.00%` lines
  - `build`: **PASS (`exit 0`)** — `dist/sw.js` emitted with **24 precache entries, 24 unique URLs, 0 duplicates**
  - `check:bundle`: **PASS (`exit 0`)** — `index` `191.48 KB` + `rolldown-runtime` `0.35 KB` = **`191.83 KB` gzip** (budget `200.00 KB`, `8.17 KB` headroom)
  - `playwright test`: **94 passed, 2 skipped** (`db-perf` on WebKit projects by design), **3 failed** on `desktop-webkit` timeouts under machine load (`e2e/db-csp.spec.ts`, `e2e/db-liveupdate.spec.ts`, `e2e/db-locks.spec.ts`; all 3 passed on `desktop-chromium` and `iphone-webkit`).
  - **Standalone rerun of the 3 `desktop-webkit` specs + `npm run audit`:** `npx playwright test e2e/db-csp.spec.ts e2e/db-liveupdate.spec.ts e2e/db-locks.spec.ts --project=desktop-webkit` → **PASS (`exit 0`, 3/3 passed in 29.8s — effective E2E total: 97 passed, 2 skipped)**; `npm run audit` → **PASS (`exit 0`, 4 pre-existing moderate advisories in `workbox-build → glob → minimatch`, 0 high/critical)**.

### Item-by-item verification

| Item | Status | Evidence |
| ---: | --- | --- |
| **Step 0** (integration merge) | **FIXED** | `3a8582f` merges `Kav1n/feat-fitness-nutrition-app` (`729f6b2`) with `--no-ff` (`Merge: b75dba0 729f6b2`); verified `git merge-tree --write-tree b75dba0 729f6b2` equals `git rev-parse 3a8582f^{tree}` (`5c1a2e41…`, nothing lost from either parent). `49bba12` adds `gymAdapt: null` to `apps/web/src/db/testing/seed.ts:327` (the only B4a schema-validated workout builder); settings defaults come from core `SETTINGS_DEFAULTS` in `apps/web/src/db/read/settings.ts:25`, `apps/web/src/db/testing/seed.ts:161`, and `e2e/db-csp.spec.ts:76` with zero hand-written copies. |
| **1** [major] `nutritionDaily` lookback | **FIXED** | `HISTORY_LOOKBACK_DAYS` is removed and `calcVersion` bumped to `CALC_VERSION * 1000 + 2` (`apps/web/src/db/derived/nutritionDaily.ts:45`). `readNutritionDaily` (`lines 234-269`) runs one `'r'` transaction and one indexed query per input table (`dayStatus` `<= to`, `waterLogs` `between(from, to)`, `diaryEntries.where('day').belowOrEqual(to).reverse().until(...)`), stopping after `COMPLETENESS.historyDays` (28) eligible whole days before `from` using `@castiron/core/nutrition`'s `isLoggedDay`, `dayTotals`, and `dayCompleteness`. Verified `nutritionDaily.test.ts:271-316` (60-run `fast-check` property over sparse gaps up to 120d, zero-kcal days, `complete: true/false/null`, tombstones, and random ranges) compares against both `getNutritionDaily(d, d)` and core `dayCompleteness` over the full history. Re-ran the original repro plus a 30-day null-energy quick-add intermediate-days probe: 1-day, 90-day, and core all return `'incomplete'`. |
| **2** [major] `importData` bad-input rejections | **FIXED** | `oversizedKeyRecords` (`apps/web/src/db/transfer.ts:302-380`) folds incoming logical-key batches against stored rows in memory before writing, failing records whose `dedupeLogicalKeys` winner exceeds `MAX_RECORD_BYTES` with `IMPORT_KEY_TOO_LARGE` while leaving stored rows untouched; `dedupeTable` (`lines 388-407`) also passes `onInvalid: 'skip'`. `transfer.ts:468-484` and `write.ts:398-405` catch `CanonicalJsonError` (and deep-nesting `RangeError`), reporting bad records instead of rejecting. Verified the 60-run `fc.anything()` property (`transfer.test.ts:642-689`) and re-ran both original repros plus a 501-row cross-batch `dayStatus` probe, an `exercisePrefs` stored-row overflow probe, and 11 non-JSON kinds (`undefined`, `NaN`, `Infinity`, `Date`, function, `BigInt`, `Symbol`, sparse array, symbol-keyed object, `Map`, cycle): all resolved with `ok: true` and 1 live row per logical key. |
| **3** [major] `putMerged` newer-`v` outbox & size guard | **FIXED** | Removed `&& !parsed.newer` at `apps/web/src/db/write.ts:407` and `422`, updated JSDoc at `lines 303-305`, and added tests in `write.test.ts:336-370` and `transfer.test.ts:256-266`. Re-ran both original repros: signed-in `importData` of a `v: 2` record creates 1 outbox row (`rev: 1`, matching `enqueueAllSynced`); a 42,370 B `v: 2` record with `enqueue: true` throws `RecordTooLargeError` (or populates `invalid` with `onInvalid: 'skip'`) and writes nothing, while a pull (`enqueue` omitted) stores it with 0 outbox rows. |
| **4** [minor] ESLint §2.1 & §5 web rules | **PARTLY FIXED** | `eslint.config.js:109-151,408-476` adds `UI_RULES`, `DB_RULES`, `SYNC_RULES`, `SYNC_TYPE_RULES`, `FEATURE_LAYER_RULES`, and `FEATURE_TYPE_RULES`, keeps `DB_RULES` on `db/read/**/*.test.{ts,tsx}`, and adds 111 cases in `apps/web/src/db/import-rules.test.ts`. Re-ran all 8 original probes (all 8 now banned) and 5 `import type` / mixed type+value probes (all behaved as expected), and `npm run lint` is clean. However, adversarial `lintText` probes found two remaining holes: `features/**` omits `WEB_NORMAL_FORM` (and root-level `../` bans), and `workers/**/*.test.{ts,tsx}` omits worker layer bans — see **New Issue 1** below. |
| **5** [minor] `wipeSyncedStores` clears `foreign` | **FIXED** | `apps/web/src/db/account.ts:105` includes `'foreign'` in `local`, and `store-lifecycle.test.ts:258-266,290` seeds a `ForeignRow` and asserts `db.foreign.count() === 0` for both `keepPhotos: true` and `false`. Re-ran original repro: `foreign` count after wipe is `0`. |
| **6** [nit] `seedRecords` & `CatalogMeta.hashes` docs | **FIXED** | `e2e/support/seed.ts:21-22` and `apps/web/src/db/testing/e2eSeed.ts:10-11` document that `importData` runs with `enqueue: true`, creating outbox rows only when `syncState.identity` exists (none in a fresh signed-out context). `apps/web/src/db/meta.ts:18` documents `CatalogMeta.hashes` as `foods` and `exercises`. |
| **7** [nit] `sanitizeLogData` sensitive keys + `boot.ts` adapter | **FIXED** | `apps/web/src/lib/log.ts:7-12,48-82,117` exports `SENSITIVE_LOG_KEYS` (27 keys matched case-insensitively across all value types → `'[redacted]'`) and clarifies `DATA_STRING_RE`'s doc comment; `log.test.ts:72-92` tests the original repro and all 27 keys across value types and casing. Re-ran `sanitizeLogData({ username: 'lifter_42', note: 'sick', ip: '192.168.1.1' })` → all three `'[redacted]'`. **Judgement on `boot.ts:111-114,144-148` deviation:** **Approve.** Adapting U1 `ErrorBoundary`'s `{ name: error.name }` to `{ error: name }` inside `boot.ts` respected scope (`ErrorBoundary.tsx` is U1-owned), keeps `name` redacted for food/routine/user names, and aligns React boundary logs with every other `{ error: errorCode(err) }` line. Checked all `log()` calls across `apps/web/src` plus `B4b.md` and `B8.md`: `SENSITIVE_LOG_KEYS` does **not** redact error class names (`error`), codes (`code`, `reason`, `status`, `result`), table/store/bundle names (`table`, `tables`, `bundle`, `kind`, `key`, `release`, `source`), counts (`records`, `rows`, `queued`, `imported`, `unchanged`, `failed`, `deduped`, `validated`, `purged`, `deleted`), or durations (`ms`). |
| **8** [nit] `dist/sw.js` duplicate precache entries | **FIXED** | `apps/web/vite.config.ts:51,75` sets `includeManifestIcons: false` and removes `webmanifest` from `globPatterns` (keeping the plugin-injected `manifest.webmanifest`). Inspected `apps/web/dist/sw.js` after `npm run build`: **24 entries, 24 unique URLs, 0 duplicates** (`index.html`, `manifest.webmanifest`, `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png`, `apple-touch-icon.png`, `favicon.svg`, `data/manifest.json`, all 4 hashed bundles, and all 12 JS/CSS chunks; 0 `data/upc/` entries). |

### Coverage & scope audit

- **Scope:** Clean. All 21 files in `3a8582f..HEAD` are within B4a's allowed paths and the fix brief (`apps/web/src/db/**` excluding `db/keys.ts`, `apps/web/src/app/boot{.ts,.test.ts}`, `apps/web/src/lib/log{.ts,.test.ts}`, `apps/web/vite.config.ts`, `e2e/support/seed.ts`, `eslint.config.js`, `docs/notes/B4a.md`). Zero edits to `docs/ARCHITECTURE.md`, other task specs, `packages/core/**`, `apps/server/**`, or `ErrorBoundary.tsx`.
- **Uncovered lines and branches in `apps/web/src/db/**` (`99.71%` lines / `94.57%` branches vs `100.00%` / `95.72%` in Round 0):**
  - **New code — needs tests (see New Issue 2):**
    - `apps/web/src/db/write.ts:348` (uncovered line): `storedJson` `catch { return null; }` when an existing stored row holds a non-JSON value.
    - `apps/web/src/db/transfer.ts:288,291,366,372` (lines `291` and `372` uncovered; `if` branches at `288` and `366` uncovered): `oversizedKeyRecords` error paths when two `dayStatus`/`exercisePrefs` records sharing an `id` merge over `MAX_RECORD_BYTES` (`288, 366`), when `foldIncoming` catches a `v: 0` upcast failure on the same `id` (`291`), or when `fits` catches an upcast/canonical failure from a corrupt stored row on the same logical key (`372`).
  - **New code — defensive branches (no test needed):**
    - `transfer.ts:272,319,322,342,349,355,483` (`stringField` / `place` null-key guards, empty `keys` ternary when `idsInOtherTables` filtered every row, `parsed.ok ? parsed.record : group.winner` fallback, `err instanceof Error` fallback) and `write.ts:385,401` (`err instanceof Error` fallbacks; plus `boot.ts:113,146` `name === undefined` / `data === undefined` in `boundaryData`).
  - **Pre-existing uncovered branches (unchanged from Round 0, no test needed):**
    - `account.ts:74` (`if (count > 0)` else when signed-in stores are empty); `catalog.ts:91,187,270` (`!parsed.success` meta guard, `options.db ?? getDb()`, `typeof navigator === 'undefined'`); `derived.ts:152,156` (empty `inputsKey`, unmounted `active` guard); `diagnostics.ts:77,94` (`queue.length > DIAGNOSTICS_MAX`, `sinkDb === db`); `housekeeping.ts:58,184` (`hlc === undefined`, `typeof navigator === 'undefined'`); `targets.ts:57,59,68,70,127` (comparator sign/tie branches, `deltaKcal === 0`); `transfer.ts:599,675-676,787-788` (`-0` guard, CSV comparator tie branches); `write.ts:263-264,447` (`byWinOrder` tie branches, `typeof navigator === 'undefined'`); `derived/nutritionDaily.ts:117,146` (`statusByDay` equal-HLC tie-break, `totals[key] ?? null`); `testing/e2e.ts:65` and `testing/seed.ts:129,136,145,176,179,262-263,273,336,343,348` (test-only helpers).

---

### New issues

#### 1. [minor] `eslint.config.js:91-95,134-140,453-476` — `features/**` omits `WEB_NORMAL_FORM` (and root-level relative bans), and `workers/**/*.test.{ts,tsx}` drops worker layer bans

- **What is wrong:**
  1. Every other web layer (`LIB_RULES`, `workerRules`, `DB_READ_RULES`, and `layerBans` for `ui/`, `db/`, and `sync/`) includes `WEB_NORMAL_FORM`, **except `features/**`**. Because `featureEscapeDepth` (`^(\.\./){N,}`) only matches leading `../` and `FEATURE_LAYER_RULES` / `NO_APP_FROM_FEATURES` only match normalized `@/...` prefixes, non-normal-form imports inside any feature file bypass all four rules. In addition, files directly at `apps/web/src/features/*.{ts,tsx}` (or deeper than 6 subfolders) match only `${WEB_SRC}/features/**/*.{ts,tsx}` (`featureEscapeDepth: null`), which has no `../` ban on `app`, `workers`, or `db`/`sync` subpaths.
  2. Line `446` comments *"Tests of the read helpers and workers may seed data through the write path (their folder's layer bans stay)"*, and `db/read/**/*.test.{ts,tsx}` (`line 450`) passes `extraPatterns: DB_RULES`. However, `workers/**/*.test.{ts,tsx}` (`line 454`) calls bare `webImportRules()` with `extraPatterns: []`, allowing worker tests to import `ui`, `sync`, `features`, and `app`.
- **Evidence:** Verified via `ESLint.lintText` against `eslint.config.js` (0 errors reported on all 10 probes):
  ```text
  apps/web/src/features/nutrition/Diary.tsx:  import { put } from './../../db/write.ts';     => ALLOWED
  apps/web/src/features/nutrition/Diary.tsx:  import { put } from '@/lib/../db/write';       => ALLOWED
  apps/web/src/features/nutrition/Diary.tsx:  import { boot } from '@/lib/../app/boot';      => ALLOWED
  apps/web/src/features/nutrition/Diary.tsx:  import { s } from './../training/secret.ts';   => ALLOWED
  apps/web/src/features/probe.ts:             import { put } from '../db/write.ts';          => ALLOWED
  apps/web/src/features/probe.ts:             import { router } from '../app/router.ts';     => ALLOWED
  apps/web/src/workers/search.worker.test.ts: import { Button } from '@/ui/Button';          => ALLOWED
  apps/web/src/workers/search.worker.test.ts: import { router } from '@/app/router';         => ALLOWED
  apps/web/src/workers/search.worker.test.ts: import { s } from '@/sync';                    => ALLOWED
  apps/web/src/workers/search.worker.test.ts: import { f } from '@/features/nutrition';      => ALLOWED
  ```
- **Proposed fix:**
  1. In `eslint.config.js:134-140`, include `WEB_NORMAL_FORM` and relative root/deep fallback bans in `FEATURE_LAYER_RULES`:
     ```js
     const FEATURE_LAYER_RULES = [
       {
         regex: '^(@|(\\.\\./)+)(db|sync)/',
         message:
           'Features import db and sync only through their public entries ("@/db", "@/sync"), never their internals (ARCHITECTURE §2.1, §5).',
       },
       {
         regex: '^(\\.\\./)+app(/|$)',
         message:
           'Features must not import from src/app, except types from "@/app/contributions" (ARCHITECTURE §2.1, §3.4).',
       },
       WEB_NORMAL_FORM,
     ];
     ```
  2. In `eslint.config.js:453-456`, pass worker layer bans (`ui`, `sync`, `features`, `app`) to `workers/**/*.test.{ts,tsx}`:
     ```js
     {
       files: [`${WEB_SRC}/workers/**/*.test.{ts,tsx}`],
       rules: {
         'no-restricted-imports': webImportRules({
           extraPatterns: layerBans(
             ['ui', 'sync', 'features', 'app'],
             'Worker tests may import db to seed test data, never ui, sync, features or app (ARCHITECTURE §2.1).',
           ),
         }),
       },
     },
     ```
  3. Add matching cases to `apps/web/src/db/import-rules.test.ts`.

---

#### 2. [nit] `apps/web/src/db/transfer.ts:288,291,366,372` and `apps/web/src/db/write.ts:348` — Uncovered error-handling paths in the new Issue 2 merge/canonical guards

- **What is wrong:** All 3 uncovered lines in `apps/web/src/db/**` (`transfer.ts:291,372`, `write.ts:348`) and the uncovered `if` branches at `transfer.ts:288,366` sit in Round-1's new error-handling helpers:
  - `write.ts:348` (`storedJson` `catch { return null; }`): untested when an existing stored row in IndexedDB holds a non-JSON value and `putMerged` / `putMergedMany` overwrites it.
  - `transfer.ts:288,291,366,372` (`foldIncoming` and `oversizedKeyRecords`): `transfer.test.ts` tests `v: 0` upcast failures on `waterLogs` (`line 401`) and distinct-`id` logical-key overflows on `dayStatus` (`line 534`), so `oversizedKeyRecords` never sees (a) two `dayStatus` records with the **same `id`** whose merge exceeds `MAX_RECORD_BYTES` (`lines 288, 366`), (b) a stored `v: 0` `dayStatus` row with the **same `id`** (`line 291`), or (c) a stored `v: 0` `dayStatus` row on the **same `day`** with a different `id` (`line 372`).
- **Evidence:** Vitest v8 coverage report (`Uncovered Line #s`: `transfer.ts` `291,372`, `write.ts` `348`, plus `coverage/apps/web/src/db/transfer.ts.html` lines `288, 366`).
- **Proposed fix:**
  - In `apps/web/src/db/write.test.ts` (`describe('putMerged')`), seed `{ ...remoteRecord(water({}, id)), x_bad: Number.NaN }` via `db.waterLogs.put(...)` and assert `await putMerged('waterLogs', remoteRecord(water({ day: '2026-12-05' }, id)))` resolves `{ changed: true, future: false }`.
  - In `apps/web/src/db/transfer.test.ts` (`describe('importData never rejects for bad input')`), add one test on `dayStatus` covering: (1) two incoming `dayStatus` rows sharing an `id` whose merged size exceeds `MAX_RECORD_BYTES`, and (2) importing two `dayStatus` rows when `db.dayStatus` holds a corrupt `v: 0` row matching the first incoming `id` and the second incoming `day` — asserting `importData` resolves with `ok: true` and reports all three failures.
