# B4a — Web data layer, catalog loader, service worker

Common rules: `docs/task-specs/_build-common.md` (read it first).
- Model: claude-opus-5-5-high (fallback: gemini-4-carbon-high).
- Worktree: your own child worktree; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules`.
- Depends on B1 (schemas + sync primitives), B2 (catalog schemas + data bundles), B1b (domain math, used only by
  the day-targets helper) and U1 (shell, `app/ErrorBoundary.tsx`, `e2e/shell.spec.ts`), all merged into your base.

## Goal
Implement ARCHITECTURE §5 (local database), §6 (derived data and caches) and §12 (service worker) in `apps/web`,
plus the data parts of startup (§3.2) and diagnostics logging (§17). Every feature task (B5–B8) and the sync engine
(B4b) builds on this layer, so its public API must be small, typed, documented in code, and proven by tests.

## Read
- `docs/ARCHITECTURE.md`:
  - §2 (module boundaries, **§2.1 import rules**: you add the web rules), §3.1–3.2 (threads, startup), §3.5 (state),
    §3.6 (the `meta.restTimer` shape only);
  - **§5, §6 and §12, all of them. They are your spec;**
  - §4 (what B1 built: envelope, groups, `stamp`, `merge`, logical keys, `applyDefaults`, upcasters), §7.2 (the pull
    apply step, only to know what `putMerged` and `foreign` are for), §11 (catalog bundles and the data manifest),
    §16 (the query budget), §17 (diagnostics), §19 #6, #7, #9.
- `docs/adr/0001-*.md`, `0003-*.md`, `0006-data-sources-and-licensing.md`, `0007-*.md` (binding).
- The code you build on: `packages/core/src/schema/**`, `packages/core/src/sync/**` (B1), `schema/catalog.ts` (B2),
  `apps/web/src/{main.tsx,sw.ts,app/pwa.ts}` and `apps/web/vite.config.ts` (B0), `apps/web/src/app/**` and
  `apps/web/src/app/README.md` (U1), and `docs/notes/B1.md`, `B2.md`, `U1.md`.

## Deliverables
All under `apps/web/src/` unless stated.

1. **`db/schema.ts`: Dexie version 1 exactly as §5.1** (synced stores and local-only stores, indexes as listed). One
   declaration imported by every context that opens Dexie. Typed tables (use B1's record types). Export the store
   name lists (`SYNCED_TABLES`, `LOCAL_STORES`) derived from B1's registry so nothing is duplicated by hand.
2. **`db/open.ts`: opening and upgrades.** `openDb()` with `blocked` and `versionchange` handling per §3.2: emit
   typed events the shell can show ("Close other Castiron windows to finish updating.", reload banner), never reload
   by itself. Ensure `meta.nodeId` and `meta.clock` exist (format per §4.5).
3. **`db/write.ts`: the write path, exactly §5.2.** `put`, `remove`, `restore`, `putMany`, `upsertByKey`,
   `putMerged`. One read-write transaction per call over the touched tables + `outbox`, `meta`, `syncState`; no
   non-IndexedDB `await` inside. Zod failure aborts with nothing written. `putMerged` stores without stamping and
   advances `meta.clock` with B1's receive rule so later local stamps sort after merged ones. Its signature is
   `putMerged(table, record, {enqueue}?)` (A1v issue 12): it writes, bumps `meta.tableVersions[table]` and posts
   the `tables` message **only when `record` canonically differs from the stored row** (`canonicalJson`).
   `enqueue: true` is for import and logical-key dedupe only; it then upserts the outbox (when `syncState.identity`
   exists) only if the stored row changed. Pull and push-conflict apply (B4b) never pass `enqueue`, because they
   manage the outbox themselves; otherwise a pull would re-push what it just received. After commit, post
   `{type: 'dirty'}` on `castiron-sync` (only when `syncState.identity` exists) and `{type: 'tables', tables}` on
   `castiron-data`. `remove` returns what `restore` needs for Undo. Call `navigator.storage.persist()` once after
   the first meaningful write and store the result in `meta.storagePersisted` (§3.2; handle `false` and absence).
4. **Repositories and hooks (`db/index.ts` is the only public entry):**
   - generic typed reads that filter tombstones: by id, by index/range, by day; `useLiveQuery`-based hooks for them;
   - `useSettings()` / `useTargets()` with defaults applied at read time (§3.5, §4.7);
   - `meta` accessors (typed keys of §5.1, including `restTimer` for B6);
   - `foodCache` helpers (put, get by key/GTIN, touch `lastUsedAt`, LRU 5,000). Every `foodCache` write bumps
     `meta.tableVersions.foodCache` and posts `{type: 'tables', tables: ['foodCache']}` on `castiron-data`, like the
     write path, so B5a's search worker updates its index incrementally (S2 review);
   - **local-only stores** (S1): photo helpers `putPhoto(photo)`, `listPhotos({from?, to?, pose?})` (newest first),
     `getPhoto(id)`, `deletePhoto(id)` returning what `restorePhoto(snapshot)` needs for Undo, and `photoCount()`
     for B7a and B8; diagnostics helpers `readDiagnostics({limit, level?, area?})` (newest first) and
     `clearDiagnostics()` for B8. These stores never sync (ADR-0004): no stamps, no outbox rows and no `meta.clock`
     change. A `QuotaExceededError` aborts the transaction with nothing written and reaches the caller as a typed
     error, so B7a can show its storage-full copy;
   - `db/read/*`: read-only helpers the search worker may import (catalog foods, custom foods, recipes, saved meals,
     food cache), never importing the write path (§2.1);
   - catalog status hook (`loading | ready | error` + release) so search can show "Food database is loading";
   - **day targets** (`db/targets.ts`): `getDayTargets(day)` / `useDayTargets(day)` return the targets that apply to
     `day`, and `getTargetsRange(from, to)` returns them for a range in one query (not one query per day). Rules:
     - the base is the last live check-in with `effectiveFrom ≤ day`, ordered by `(effectiveFrom, hlc, id)` (§4.9);
     - return `null` when `targets.mode` is `off` or no check-in applies;
     - TG-6: when `targets.trainingDayShift.enabled` and the active program has a `weekdays` schedule that covers
       `day` (on or after `startDay`, and not after `endedDay`), apply B1b's training-day shift from
       `core/nutrition/goals.ts`. The weekly total stays the same. A `rotation` schedule gets no shift;
     - result shape: `{targets, base, checkIn, shift: {applied, deltaKcal}}`.
     Every feature task (B5–B7) uses these helpers and never re-derives targets from `checkIns`.
   Feature-specific queries belong to `features/<area>/data.ts` later; give them the building blocks, not screens.
5. **`db/derived.ts`: §6 infrastructure.** `getDerived(key, inputTables, calcVersion, compute)` and a
   stale-while-revalidate `useDerived(...)` (renders the stored value at once; recomputes at idle with
   `requestIdleCallback` and a `setTimeout` fallback when `calcVersion` or an input table's `meta.tableVersions`
   changed). The compute functions for the keys in the §6 table belong to B5–B7, **except `nutritionDaily`**, which
   you write (deliverable 5a), because B5a, B7a, B7b and B7c all read it and B5a and B7a run in parallel.
   5a. **`db/derived/nutritionDaily.ts`** (coordinator decision on A1v issue 12):
   - Inputs: `diaryEntries`, `dayStatus`, `waterLogs`. Exported `calcVersion`.
   - Value per day: energy, protein, carbs, fat, fiber; every micronutrient as `{sum, known, unknown}` (entries
     with the nutrient recorded vs not; missing is never treated as 0); entry count; water total in ml; and the
     completeness state: B1b's automatic `completeness.ts` result plus the manual `dayStatus` override, reported
     separately so the UI can say which applies.
   - The math comes from B1b's `nutrition/` (snapshot scaling and nutrient sums; see "Record mapping for B5, B6
     and B7" in `docs/notes/B1b.md`). Tombstoned rows never count.
   - `getNutritionDaily(from, to)` and `useNutritionDaily(from, to)` in `db/index.ts`, returning one value per day
     in the range (days with no data included, flagged empty) with one indexed query per input table per range,
     never one per day. Document the return type in code: B5a, B7a (the WB-5 low-intake card), B7b and B7c
     depend on it.
6. **`db/catalog.ts`: catalog loader (§3.2, §11).** Fetch `/data/manifest.json`; if hashes differ from
   `meta.catalog`, fetch only the changed bundles, validate with B2's `core/schema/catalog.ts` schemas, bulk-put in
   transactions of 2,000, and swap `meta.catalog` last. A failed or invalid bundle leaves the previous catalog fully
   usable and logs a diagnostic. Runs at idle; the UI stays usable meanwhile.
   - A new release can drop records (B2's ETL drops implausible foods). After a changed bundle is fully validated and
     written, delete the rows of that catalog table whose keys are absent from the new bundle, still before the
     `meta.catalog` swap. An interrupted load may leave extra rows until the next load, but never a missing one.
     Diary entries hold snapshots, so they never depend on a catalog row.
   - In the transaction that swaps `meta.catalog`, bump `meta.tableVersions` for every catalog store the load
     changed (for example `catalogFoods`, `catalogExercises`), then post `{type: 'tables', tables}` on
     `castiron-data`. Derived caches with a catalog input (`exerciseStats`, `weeklyVolume`, `strengthHistory`) and
     the search worker then recompute after a first-launch or post-import catalog load without waiting for a user
     write (S2 review issue 4).
   - Export `reloadCatalog()` for B8's Diagnostics ("Reload data bundles"): it runs the same load now and resolves
     with `'unchanged' | 'updated' | 'failed'`.
7. **`db/housekeeping.ts`: §5.4.** Daily, at idle, in one tab under the Web Lock `castiron-housekeeping` (fall back
   to running unlocked if `navigator.locks` is missing, and log it). Tombstone purge (> 90 days, no outbox row, drop
   `recordSeq`), `foodCache` trim, `diagnostics` trim, `foreign` retry after an app-version change through a callback
   B4b registers (`setForeignRetry(fn)`; no-op until then), `meta.housekeepingAt`. Also export `retryForeign()`,
   which runs that callback now for B8's Diagnostics and resolves `false` when none is registered.
8. **`db/transfer.ts`: export and import, §5.5.** JSON export (format exactly as §5.5, envelopes included, tombstones
   excluded, filename `castiron-export-YYYY-MM-DD.json`), import (Zod-validate every record, `merge` by id in
   transactions of 500, no new stamps, outbox when signed in, logical-key dedupe; **importing the same file twice
   changes nothing**; a bad file reports which records failed and imports nothing it cannot validate), CSV exports
   `sets.csv`, `diary.csv`, `body.csv` (ISO dates, the user's display units, RFC 4180 quoting, formula-injection
   safe: prefix cells starting with `= + - @` or tab/CR with `'`). Photos ZIP is B8; do not build it.
9. **Account data helpers for B4b (§5.3):** enqueue every synced record (tombstones younger than 90 days included),
   clear the outbox, wipe the synced stores (option to keep photos), delete the whole database plus every registered
   `castiron.*` device key. Data operations only; the flows and prompts belong to B4b/B8.
10. **`lib/log.ts`, `lib/broadcast.ts`, `lib/idle.ts`.** `log(level, area, code, data?)` per §17 with a sink that
    `db/diagnostics.ts` registers at boot (so `lib/` never imports `db/`, §2.1); `data` holds only numbers, codes and
    ids. Typed `BroadcastChannel` helpers for `castiron-sync` and `castiron-data`. Idle scheduling helper.
11. **`app/boot.ts` + the call in `main.tsx`.** `boot()` runs the §3.2 data steps (open, ensure meta, read settings)
    before the first render and schedules the idle steps (catalog, housekeeping, rest-timer restore hook for B6). Add
    only the minimal `main.tsx` change to await it and to render the blocked/reload banners from deliverable 2
    (U1 owns the shell; keep your `main.tsx` diff small so the merge is trivial).
    - Wire U1's `setDiagnosticsLogger()` (`app/ErrorBoundary.tsx`) to `lib/log.ts` in `boot()`, so render errors
      caught by `ErrorBoundary` and `CardErrorBoundary` reach diagnostics as codes, never as user content.
    - **Boot snapshot** (S1): before the first render, `boot()` fills a synchronous
      `getBootSnapshot(): {settings, hasSyncedRecords}`, exported from `db/index.ts`. `settings` is the settings row
      with defaults applied (what `useSettings()` returns at that moment). `hasSyncedRecords` is true when any synced
      store other than `settings` holds a row; tombstones count, because they mean the device was used. `settings` is
      excluded because onboarding writes units there before it finishes. Use one cheap keyed read per store
      (`limit(1)`) inside the §16 boot budget. It is a boot-time value for U1's synchronous `initialRouteRedirect`
      (B7a's first-run rule), not a live one.
    - **CSP:** U1's shared Playwright fixture (`e2e/support/test.ts`) fails any test during which the page reports a
      `securitypolicyviolation`. Keep every test green once the data layer loads core schemas, in every realm you
      add (main thread, SW). B1 sets Zod's `jitless` in `packages/core/src/schema/zod.ts`; import `z` only through
      `@castiron/core/schema`, never from `zod`. You own the guard test: `e2e/db-csp.spec.ts` (every project, using
      `e2e/support/test.ts`) loads `/today` on the production build, waits until boot has parsed settings with Zod
      and the catalog load has validated a bundle, and passes with no violation.
12. **Service worker, §12 exactly.** Precache adds `data/*.json`; `globIgnores: ['data/upc/**']`;
    `maximumFileSizeToCacheInBytes` 8 MiB; UPC shards `CacheFirst` in `upc-<release>` with
    `ExpirationPlugin({maxEntries: 200})`; `__UPC_RELEASE__` injected at build from `public/data/manifest.json`
    (verify how vite-plugin-pwa 2.0.0 `injectManifest` passes `define` to the SW build); `activate` deletes other
    `upc-*` caches; navigation denylist `/api/` and `/data/`; `/api/*` and cross-origin requests untouched. The SW
    never opens IndexedDB. Keep B0's prompt-mode update messages working (B8 owns the update UX).
13. **Lint and coverage.** Add the web rows of §2.1 to the root `eslint.config.js` as `no-restricted-imports`
    overrides:
    - only `db/` and `sync/` import `dexie`, and features never import it directly;
    - in `apps/web/src/workers/**`, imports from `apps/web/src/**` are limited to `lib/**`, `db/read/**` and
      `db/keys.ts`, plus `@castiron/core/*`. Installed npm packages (such as `comlink`, `minisearch`, `hash-wasm` and
      `zxing-wasm`) and `?url` asset imports are allowed, because B5a's and B5b's workers need them (S2 review);
    - features may import **types only** from `app/contributions.ts` and nothing else from `app/`, using
      `@typescript-eslint/no-restricted-imports` with `allowTypeImports`.

    Add `'apps/web/src/db/**': {lines: 90, branches: 85}` to the root `vitest.config.ts` thresholds.
14. **Seed + query budget (§16).** `db/testing/seed.ts`: a deterministic heavy profile (2 years: ~15k diary entries,
    ~20k sets, body metrics, workouts) that Q4 will reuse. A Playwright test (`e2e/db-perf.spec.ts`, Chromium) that
    seeds it in a real browser and asserts p95 < 50 ms for: diary entries of one day, sets of one workout, last 7
    days of diary entries, latest body metric, sets of one exercise in date order via `[exerciseId+completedAt]`.

## Tests (Vitest with `fake-indexeddb`, plus Playwright where stated)
- Write path: stamps are monotonic per node; outbox `rev` increments and keeps `queuedAt`; `tableVersions` bump once
  per transaction; a Zod failure writes nothing (records, outbox, meta all unchanged); no outbox rows without
  identity; `putMerged` never stamps and advances the clock; Undo restores exactly. `putMerged` with a record that
  canonically equals the stored row writes nothing, bumps no table version, posts nothing and enqueues nothing,
  with and without `enqueue`.
- Property tests (fast-check, B1's `@castiron/core/testing` arbitraries): random op sequences keep the invariants
  above; export → import into an empty DB reproduces every live record; import twice is a no-op.
- Catalog loader: unchanged hashes fetch nothing; one changed bundle fetches one; invalid bundle keeps the old one;
  `meta.catalog` is written last (interrupt mid-load and check); a load that changes `catalogExercises` bumps its
  table version and posts `tables`, so a `getDerived` entry with `catalogExercises` in its inputs recomputes with no
  other write.
- Housekeeping: purge boundaries (89 vs 91 days; with and without outbox rows), LRU trim order, lock fallback.
- Derived: hit, miss, stale by `calcVersion`, stale by table version, SWR renders stored value first.
- `nutritionDaily`: totals from scaled snapshots; micronutrient known/unknown counts (an entry without a nutrient
  never adds 0 as if known); tombstoned entries and water logs excluded; the manual `dayStatus` override reported
  next to the automatic state; empty days in a range; the range read uses one query per input table.
- Catalog loader: a key absent from the new bundle is deleted after the bundle is written and before the
  `meta.catalog` swap; an injected failure mid-bundle deletes nothing.
- Day targets: tie order by `hlc` then `id`; tombstoned check-ins ignored; `mode: off` → `null`; no check-in →
  `null`; the shift applies only on scheduled weekdays inside the program's dates, and a week's total equals seven
  unshifted days; `getTargetsRange` equals the per-day results.
- CSV: quoting, unicode, formula-injection prefixing, display units.
- S1 helpers: photo put, list (filters and order), get, and delete then restore round trip, plus `photoCount`;
  diagnostics read with filters and clear; local-only writes create no outbox row and leave `meta.clock` unchanged;
  `getBootSnapshot()` is filled before the first render, ignores the `settings` row and counts a tombstone;
  `reloadCatalog()` results; `retryForeign()` with and without a registered callback.
- SW: a unit test of the route matching (UPC, navigation denylist, `/api` untouched) and a build check that the
  precache manifest contains `data/*.json` but no `data/upc/**`.
- **§19 #6:** Playwright, two pages of the same origin (Chromium and WebKit): a write in page A refreshes a
  `liveQuery` in page B without the `castiron-data` channel; if it does not, wire the channel fallback and say so.
- **§19 #7:** Playwright WebKit: `navigator.locks` works and serializes two pages. Real iPhone standalone mode is
  **unverified** here; say so in your note.
- **§19 #9:** document (with primary-source URLs) iOS `persist()`, quota and the Home Screen exemption from the
  7-day wipe, and make sure the app behaves when `persist()` is `false` or missing.

## Allowed paths
- `apps/web/src/db/**` (not `db/keys.ts`, which is B4b's), `apps/web/src/lib/{log,broadcast,idle}.ts` and their
  tests, the export lines in `apps/web/src/lib/index.ts`.
- `apps/web/src/app/boot.ts` (+ test) and the minimal `boot()`/banner change in `apps/web/src/main.tsx`.
- `apps/web/src/sw.ts`, `apps/web/vite.config.ts` (VitePWA options and SW defines only), `apps/web/tsconfig.sw.json`
  if needed.
- `apps/web/package.json` + `package-lock.json`: `workbox-expiration@7.4.1` only (same version as the other workbox
  packages; justify anything else in your note before adding it).
- Root `eslint.config.js` (web import rules only) and root `vitest.config.ts` (the db threshold only).
- `e2e/db-*.spec.ts` (new files only).
- `docs/notes/B4a.md`.

Nothing else. In particular, not `app/` files other than `boot.ts`, `ui/`, `features/`, `sync/`, `workers/`, or
`packages/core` (propose core changes in your note).

## Amendment (coordinator, 2026-12-06, phase 2)
- **E2E seeding helper** (QA gap check). `apps/web/src/db/testing/e2eSeed.ts` is built by Vite into an IIFE and
  served on a routed same-origin page, `/__e2e/seed.html`, the way `e2e/db-perf.spec.ts` serves its page. It runs
  `importData()` on an export file passed in by the test and returns the `ImportReport`. `e2e/support/seed.ts`
  exports `seedRecords(page, records)`: it wraps the records in an export file with valid, deterministic stamps,
  imports it in a fresh context before the first app navigation, and throws if any record is rejected.
  `e2e/db-seed.spec.ts` proves it in all three projects. Nothing reaches the app bundle and the app CSP is unchanged.
- `packages/core/package.json`: `"sideEffects": false` only, after confirming that no core module relies on a
  module-level side effect; record the initial-route size before and after. The 200 KB budget does not change.
- Allowed paths gain `e2e/support/seed.ts` and that one `packages/core/package.json` change.
