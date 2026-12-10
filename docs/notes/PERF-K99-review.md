# PERF-K99 review

- Branch: `Kav1n/perf-k99` at `e547482` (base `892636f`, batch 17 merged).
- Reviewer: Gemini (review branch `Kav1n/perf-k99-review`).
- **Verdict: FAIL** (`0 blocking / 1 major / 2 minor / 3 nit`).
- Summary: the off-main-thread catalog load works cleanly on both Chromium and WebKit, passes every security, SW,
  bundle-budget and E2E check, merges cleanly with all three batch 18 sibling branches, and eliminates the catalog's
  main-thread long tasks (counted full-catalog Lighthouse A-cold TBT 4,322.8 -> 332.0 ms, B-cold TBT 686.3 -> 0.0 ms,
  no slow-4G Today-card regression). One major gap blocks landing as-is: `catalogWorker.ts` has no ready handshake or
  bounded wait, so a silent worker-start/script-abort failure (K34) or scope mismatch permanently wedges
  `loadCatalog()`, Diagnostics `reloadCatalog()`, and `boot.ts`'s `startSync()` and `housekeeping` idle steps.

## Findings

### Major (1)

- **M1 — No ready handshake or bounded wait in worker client** (`apps/web/src/db/catalogWorker.ts:60-109`,
  `apps/web/src/db/catalog.worker.ts:60-83`).
  - **Evidence:** `runCatalogLoadInWorker()` resolves only on `done`, `error`, or `messageerror` with no startup
    handshake or timeout. If the worker script fetch is aborted silently without an `error` event (the exact WebKit
    failure fixed in `KNOWN_ISSUES` K34 for `crypto-client.ts`), if `isDedicatedWorkerScope()` returns `false` in some
    engine, if the worker dies silently (e.g. iOS WebKit OOM kill on 13,390-row parse), or if
    `handleCatalogWorkerMessage` rejects unexpectedly (unhandled worker rejections do not fire `Worker` `error`), the
    promise never settles.
  - **Blast radius:** `catalogStatus.ts:70-85` leaves `inflight` non-null and `loadState.running === true` forever with
    no fallback; Diagnostics "Reload data bundles" (`reloadCatalog()`) joins the stuck `inflight` promise and cannot
    retry; `useCatalogStatus()` stays `'loading'`; and `app/boot.ts:76-90, 252-260` awaits idle steps sequentially
    (`catalog` -> `sync` -> `housekeeping`), so `startSync()` and `housekeeping` never run for the life of the tab.
  - **Comparison with old in-process path:** in-process `loadCatalog()` had no worker-start/IPC boundary; a failed
    chunk `import('./catalog.ts')` rejected into `loadCatalog`'s `.catch()` (`catalogStatus.ts:74-78`), resetting
    `inflight` and letting `boot.ts` proceed to `startSync()` and `housekeeping`. Pre-existing hangs inside `fetch`,
    `navigator.locks.request`, or IDB were identical, but the worker adds a K34-proven silent-hang class.
  - **Suggested fix:** match `crypto.worker.ts:873-880` and `crypto-client.ts:39-43, 78-111`:
    1. In `catalog.worker.ts`, check `typeof WorkerGlobalScope === 'function'` and
       `globalThis instanceof WorkerGlobalScope` (no reliance on `importScripts`), post `{ type: 'ready' }` right
       after attaching the `message` listener, and attach `.catch()` to `handleCatalogWorkerMessage` to post an
       error/fallback reply.
    2. In `catalogWorker.ts`, start a bounded `READY_TIMEOUT_MS` (e.g. 15–30 s, cleared on `{ type: 'ready' }`) so a
       slow full-catalog download on slow 4G is never false-timed-out, plus a generous post-ready watchdog (e.g. 120 s)
       so a silent mid-load worker death terminates the worker (releasing the Web Lock), logs `catalog/worker.failed`
       with `reason: 'timeout'`, and resolves `null` for clean in-process fallback. Add unit tests for both timeouts.

### Minor (2)

- **m1 — Worker-scope environment failures collapse into final `'failed'` without fallback**
  (`apps/web/src/db/catalog.worker.ts:46-58`, `apps/web/src/db/catalogStatus.ts:92-101`).
  - **Evidence:** `catalog.ts` catches missing/restricted worker APIs (`indexedDB`, `crypto.subtle`,
    `navigator.locks.request`) as `reason: 'lock'` (`catalog.ts:275`), `reason: 'unexpected'` (`catalog.ts:265`), or
    `reason: 'write'` (`catalog.ts:216`) and returns `'failed'`. Because `catalogStatus.ts:97` treats every `'failed'`
    as final, a worker-scope-only API failure never falls back to the main thread even though `boot()` already proved
    IndexedDB works on the main thread. Data/network failures (`fetch`, `manifest.*`, `bundle.*`, `QuotaExceededError`)
    should stay final so they are not run and logged twice.
  - **Suggested fix:** check worker prerequisites (`typeof indexedDB !== 'undefined'` and
    `typeof crypto?.subtle?.digest === 'function'`) in `catalog.worker.ts` before calling `runCatalogLoad`, posting a
    distinct `{ type: 'unavailable' }` reply that `catalogWorker.ts` logs as `catalog/worker.failed` and maps to `null`
    (fallback), while keeping genuine data/network `'failed'` results final.

- **m2 — Worker path does not gate on `BroadcastChannel`** (`apps/web/src/db/catalogWorker.ts:63`).
  - **Evidence:** `runCatalogLoadInWorker()` checks only `typeof Worker !== 'function'`. Both page live queries
    (`dexie.mjs:6495` `x-storagemutated-1`) and search-worker invalidation (`lib/broadcast.ts:46` `castiron-data`) rely
    on `BroadcastChannel`. In an environment with `Worker` but no `BroadcastChannel`, `useCatalogStatus()`'s
    `useLiveQuery(..., [])` (`catalogStatus.ts:128`) would never re-run after the worker writes, staying `'loading'`
    until remount or another local `meta` write (and mounted `useDerived` hooks would stay stale). All target browsers
    (iOS Safari 18.4+, evergreen desktop) support `BroadcastChannel`, and Dexie's bfcache `pageshow` handler
    (`dexie.mjs:6523-6530`) fires `propagateLocally({ all })`, so impact is limited to non-standard environments.
  - **Suggested fix:** return `null` (in-process fallback) when
    `factory === undefined && (typeof Worker !== 'function' || typeof BroadcastChannel !== 'function')`.

### Nits (3)

- **n1 — Silent fallback when dynamic `import('./catalogWorker.ts')` fails** (`apps/web/src/db/catalogStatus.ts:94-96`).
  - `.catch(() => null)` records no `catalog/worker.failed` line, unlike `start`/`post`/`error`/`message`.
  - **Suggested fix:** log `log('warn', 'catalog', 'worker.failed', { reason: 'import', error: errorCode(err) })`.
- **n2 — Loose `entry.data` check in `isLogEntry`** (`apps/web/src/db/catalogWorker.ts:41`).
  - `typeof entry.data === 'object'` accepts arrays (harmless because `log()` runs `sanitizeLogData()` which returns
    `null` for arrays).
  - **Suggested fix:** require `entry.data === null || (typeof entry.data === 'object' && !Array.isArray(entry.data))`.
- **n3 — Cross-bundle validation-order test gap and `afterEach` log cleanup** (`apps/web/src/db/catalog.test.ts:335`,
  `apps/web/src/db/catalog.worker.test.ts:51,89`).
  - Both pre-existing `catalog.test.ts:335` and new `catalog.worker.test.ts:89` only corrupt `foods` (the first bundle
    in `CATALOG_BUNDLES`), so Break Check 2 (writing `foods` before validating `exercises`) still passed all 26 tests.
    Also `catalog.worker.test.ts` sets a global log sink without calling `resetLog()` in `afterEach`.
  - **Suggested fix:** add a test with valid `foods` + invalid `exercises` asserting 0 foods written; call `resetLog()`
    in `catalog.worker.test.ts`'s `afterEach`.

## Specific review questions

- **Timeout / ready handshake:** covered in **M1** above. Yes: `loadCatalog()` stays `running: true` forever on a
  silent worker death/abort/scope mismatch, blocking `reloadCatalog()`, `startSync()`, and `housekeeping`. A ready
  handshake with bounded startup timeout (matching `crypto-client.ts` / K34) plus a generous post-ready watchdog is
  needed.
- **Proof the worker path runs on `desktop-chromium` and `iphone-webkit` (not fallback):** verified with a Playwright
  probe against the production build on `E2E_PORT=4945`:
  - `desktop-chromium`: `page.on('worker')` observed `http://localhost:4945/assets/catalog.worker-CjEfpYsz.js`;
    fallback chunk `assets/catalog-BWkjgIP0.js` (`db/catalog.ts`) was never requested; diagnostics had one
    `catalog/updated` (`validated: 2, foods: 200, exercises: 142, deleted: 0`) and zero `catalog/worker.failed`;
    `meta.tableVersions` = `{ catalogFoods: 1, catalogExercises: 1 }`; 0 page/console errors.
  - `iphone-webkit`: `page.on('worker')` observed `http://localhost:4945/assets/catalog.worker-CjEfpYsz.js`;
    fallback chunk `assets/catalog-BWkjgIP0.js` was never requested; diagnostics had one `catalog/updated`
    (`validated: 2, foods: 200, exercises: 142, deleted: 0`) and zero `catalog/worker.failed`; 0 page/console errors.
- **Worker-scope `'failed'` vs data `'failed'`:** covered in **m1** above.
- **Lost `meta.catalog` or `meta.tableVersions` bumps?** Audited every non-test `setMeta`, `bumpTableVersions`,
  `bumpLocalStores`, and `db.meta.*` site across `apps/web/src/`:
  - `meta.catalog` is written only in `db/catalog.ts:236` inside `db.transaction('rw', 'meta', ...)` under the
    `castiron-catalog` Web Lock.
  - `meta.tableVersions` is written only by `bumpTableVersions()` (`db/meta.ts:96-104`), always inside a read-write
    IndexedDB transaction that includes `'meta'`: `db/catalog.ts:235`, `db/write.ts:115,159`, `sync/pull.ts:51,128,186`
    (`APPLY_LOCAL_STORES` includes `'meta'`), `sync/merge.ts:24,34`, `db/account.ts:108-115`, `db/housekeeping.ts:155`,
    and `db/foodCache.ts:48,73,86,97`.
  - No page code caches `meta.catalog` or `meta.tableVersions` in memory and writes it back outside a transaction;
    IndexedDB serializes overlapping `rw` transactions on `meta` across worker and page connections, so worker bumps
    cannot be lost.
- **Does the idle worker chunk delay Today cards on slow 4G (K98)?** No. Counted full-catalog `perf:today-cards`
  medians (`desktop-chromium`, 3 runs/case):
  - Case A (4x CPU, slow 4G): before (`892636f`, load 8.22->25.81) title `h1` **6,998.8 ms** (FCP/LCP 7,012 ms),
    `firstCard` **18,006.7 ms**, `allCards` **19,010.5 ms** (`nutrition` 18,524.4, `water` 18,006.7, `training`
    18,081.1, `weightTrend` 19,010.5, `progress` 18,879.5); after (`e547482`, load 3.77->5.07) title `h1` **6,904.1 ms**
    (FCP/LCP 6,912 ms), `firstCard` **18,254.6 ms**, `allCards` **18,553.0 ms** (`nutrition` 18,417.4, `water` 18,254.6,
    `training` 18,309.9, `weightTrend` 18,553.0, `progress` 18,417.5).
  - Case B (1x CPU, slow 4G): before title `h1` **6,527.8 ms** (FCP/LCP 6,548 ms), `firstCard` **17,457.0 ms**,
    `allCards` **18,399.3 ms** (`nutrition` 17,692.0, `water` 17,457.0, `training` 17,475.9, `weightTrend` 18,282.9,
    `progress` 18,399.3); after title `h1` **6,411.9 ms** (FCP/LCP 6,424 ms), `firstCard` **17,228.4 ms**, `allCards`
    **18,107.7 ms** (`nutrition` 17,542.8, `water` 17,228.4, `training` 17,234.5, `weightTrend` 18,107.7, `progress`
    18,100.7).
- **ARCHITECTURE §2.1 proposal:** agree. Keeping `db/catalog.worker.ts` in `db/` (like
  `features/settings/data/parse.worker.ts` lives in its owning feature) preserves the strict ESLint write-path ban on
  `workers/` without special cases. At landing, amend both §2.1 (`web/db` row: note `db/catalog.worker.ts` and its lazy
  client `db/catalogWorker.ts`) and §3.1 Threads table (add `catalog.worker`) so the runtime diagram/table stay
  accurate.

## Scope, correctness, security and shipping

- **Step 1 (scope):** `git diff --stat 892636f..e547482` touches 7 files (`catalog.worker.ts`, `catalogWorker.ts`,
  `catalogStatus.ts`, their 3 new test files, and `docs/notes/PERF-K99.md`, +827/-2). Lockfile unchanged; zero edits to
  existing tests, `e2e/perf/*`, `scripts/perf/*`, budgets, or timers.
- **Step 2 (correctness):**
  - Web Lock: origin-wide `castiron-catalog` lock serializes two tabs and worker/page loads; within one tab,
    `catalogWorker.ts:78-79` terminates the worker before resolving `null`, and `catalogStatus.ts:71` joins concurrent
    calls via `inflight`, so worker and fallback never overlap.
  - Failure rules: validation runs before writes; write errors stop before deletes and keep `meta.catalog` untouched;
    tab close terminates the worker and releases the Web Lock; `deleteDatabase()` (`db/account.ts:139`) triggers
    `versionchange` in `db/open.ts:59-65` inside the worker, closing its IDB handle so deletion is not blocked.
  - Live updates & caches: Dexie's `x-storagemutated-1` BroadcastChannel refreshes `useCatalogStatus()` and
    `useDerived()` hooks with catalog inputs; `bumpLocalStores` still posts `{ type: 'tables', tables }` on
    `castiron-data` after commit for `search.worker.ts`; bfcache `pageshow` triggers `propagateLocally({ all })`.
  - Meta swap order and side effects (`bumpLocalStores`, search worker refresh, derived caches, log relay) match the
    in-process path.
- **Step 3 (security & shipping):**
  - CSP: `worker-src 'self'` and `script-src 'self' 'wasm-unsafe-eval'` unchanged; built `catalog.worker-CjEfpYsz.js`
    retains Zod `jitless` (`z.config({ jitless: true })`). `e2e/db-csp.spec.ts` passes on Chromium and WebKit.
  - Service worker: `dist/sw.js` precaches both `assets/catalog.worker-CjEfpYsz.js` (209 KiB raw, 63,374 B gzip) and
    `assets/catalogWorker-3JJRWUXy.js` (1.4 KiB raw). `e2e/db-sw.spec.ts` and `e2e/about-diagnostics.spec.ts` (including
    `[PL-4]` offline reload after precache and cache clear) pass on Chromium and WebKit.
  - Bundle budget: `npm run check:bundle` PASS, initial route 193.28 KB gzip, **6.72 KB headroom** (batch 17: 6.80 KB,
    delta +0.08 KB gzip).

## Break checks (all reverted; `git diff HEAD` empty)

- **Break 1 (invisible worker writes):** patched `BroadcastChannel.prototype.postMessage = () => {}` during
  `runCatalogLoad` in `catalog.worker.ts`. `catalog.worker.test.ts` failed 2/6 (exit 1):
  - `broadcasts its writes on Dexie's storage-mutated channel...`:
    `expected [] to include 'idb://castiron/catalogFoods/'`.
  - `posts castiron-data for the catalog stores after the swap...`:
    `expected [] to deep equally contain { type: 'tables', tables: ['catalogFoods', 'catalogExercises'] }`.
- **Break 2 (write before validating all changed bundles):** moved `writeBundle` inside the fetch loop in `catalog.ts`.
  `catalog.test.ts` (20) + `catalog.worker.test.ts` (6) all passed (exit 0) — logged as **n3**.
- **Break 2b (write before `parseBundle` validation):** put a dummy row into `catalogFoods` before `parseBundle` in
  `catalog.ts`. `catalog.worker.test.ts` failed 2/6 (exit 1), including `posts done failed and writes nothing for an
  invalid bundle` (`expected 1 to be +0` at line 92).
- **Break 3a (custom — break `isDedicatedWorkerScope()` -> `false`):** all 21 tests in `catalog.worker.test.ts`,
  `catalogWorker.test.ts`, and `catalogStatus.worker.test.ts` still passed (exit 0), confirming unit tests do not cover
  the scope guard or a non-replying worker (**M1**).
- **Break 3b (custom — fall back to in-process on worker `'failed'`):** changed `catalogStatus.ts:97` to skip returning
  `'failed'`. `catalogStatus.worker.test.ts` failed 1/6 (exit 1): `does not run a failed worker load again in-process`
  (`expected undefined to be 'failed'`).

## Performance (Step 6, full catalog unless noted)

### Lighthouse `perf:lcp` (full catalog, 5 runs/case, medians, both COUNTED at load <= 12)

| Case | Before `892636f` (load 6.09->9.29, peak 9.29) | After `e547482` (load 11.84->3.38, peak 11.84) |
|---|---|---|
| A-cold LCP / TBT | 979.47 ms (p95 1,030.77) / 4,322.8 ms | 977.96 ms (p95 996.79) / **332.0 ms** (-92.3%) |
| A-warm LCP / TBT | 515.37 ms (p95 609.12) / 258.51 ms | 519.12 ms (p95 594.64) / 195.08 ms |
| B-cold LCP / TBT | 923.33 ms (p95 926.08) / 686.3 ms | 921.95 ms (p95 924.28) / **0.0 ms** (-100%) |
| B-warm LCP / TBT | 158.40 ms (p95 191.40) / 0.0 ms | 146.14 ms (p95 167.47) / 0.0 ms |

### Lighthouse long tasks over 50 ms with attribution (full catalog, single cold run each, counted)

- **Before `892636f` A-cold** (load 8.79->8.73, LCP 993 ms, TBT 5,689 ms, 18 tasks; `open-*.js` bootup 5,489 ms):
  - `Unattributable` 1,281 ms (@4,208); `/assets/open-BFKlGTVl.js` 687 (@7,541), 674 (@6,127), 632 (@5,495), 623
    (@2,429), 577 (@6,964), 550 (@3,052), 453 (@8,228), 304 (@8,681), 67 (@3,786); `/assets/index-ldcSIZtv.js` 223
    (@3,923), 184 (@3,602), 70 (@3,853), 62 (@4,146); `Unattributable` 163 (@6,801), 145 (@773), 85 (@604), 68 (@705).
- **After `e547482` A-cold** (load 3.35->3.65, LCP 972 ms, TBT 338 ms, 8 tasks; `open-*.js` bootup 734 ms):
  - `/assets/index-DtttnKSc.js` 185 ms (@3,222), 160 (@3,508), 63 (@3,668), 51 (@3,457); `Unattributable` 176 (@5,339),
    67 (@602); `/assets/open-BFKlGTVl.js` 53 (@3,757), 50 (@3,407). Zero catalog-ingestion long tasks remain.
- **Before `892636f` B-cold** (load 8.73->7.79, LCP 924 ms, TBT 605 ms, 9 tasks; `open-*.js` bootup 989 ms):
  - `Unattributable` 281 ms (@3,476); `/assets/open-BFKlGTVl.js` 145 (@2,430), 120 (@2,669), 113 (@2,984), 101 (@2,883),
    94 (@2,575), 94 (@2,789), 57 (@3,097), 50 (@3,154).
- **After `e547482` B-cold** (load 3.65->3.92, LCP 924 ms, TBT 0 ms, **0 tasks**; `open-*.js` bootup 211 ms).

### `perf:interactions` (fixture build, `desktop-chromium`, report only — load > 12)

- 1x CPU (load 23.74): `tickSet (UI)` p95 40.0 ms (PASS), `tickSet (IDB persist)` p95 108.3 ms (p50 46.9 ms, OVER at
  load 23.74), `logRecentFood` p95 56.0 ms (PASS), `switchTabs` p95 64.0 ms (PASS), `openAddFood` p95 88.0 ms (PASS),
  `openNumberPad` p95 48.0 ms (PASS). 2/2 passed.
- 4x CPU (informational, load 22.55): `tickSet (UI)` 64.0, `tickSet (IDB persist)` 186.7, `logRecentFood` 144.0,
  `switchTabs` 144.0, `openAddFood` 208.0, `openNumberPad` 120.0 ms.

## Merge fit (Step 8)

- `git merge-tree --write-tree e547482 origin/Kav1n/perf-k100` (`ed0563ec`): **CLEAN** (`8d7b8f49`).
- `git merge-tree --write-tree e547482 origin/Kav1n/test-races` (`5c0a533b`): **CLEAN** (`9035f6f1`).
- `git merge-tree --write-tree e547482 origin/Kav1n/perf-harness` (`1f306c1c`): **CLEAN** (`cd0b4652`).

## Commands run

| Command | Result | Load at start |
|---|---|---:|
| `git diff --stat 892636f..e547482` + added lines > 120 chars check | 7 files, 0 lines > 120 | 20.78 |
| `npx vitest run apps/web/src/db --maxWorkers=2` | 31 files, 469 passed | 20.78 |
| `npm run typecheck` + `npx tsc -p e2e/tsconfig.json --noEmit` | exit 0 | 20.78 |
| `LINT_BASE=892636f npm run lint:changed` | 6 files, exit 0 | 20.78 |
| `npx prettier --check` on the 7 changed files | clean | 20.78 |
| `npm run build` (fixtures) + `npm run check:bundle` | PASS (6.72 KB headroom) | 21.37 |
| Break checks 1, 2, 2b, 3a, 3b (reverted; `git diff HEAD` empty) | exit 1, 0, 1, 0, 1 | 18.73 |
| Worker proof probe (`desktop-chromium` + `iphone-webkit`, `dbus-run-session`) | worker spawned, no fallback | 18.08 |
| `e2e/db-csp.spec.ts` (`desktop-chromium` / `iphone-webkit`, `--workers=1`) | 1 / 1 passed | 22.17 / 23.04 |
| `e2e/db-sw.spec.ts` (`desktop-chromium` / `iphone-webkit`, `--workers=1`) | 2 / 2 passed | 23.35 / 22.36 |
| `e2e/about-diagnostics.spec.ts` (`desktop-chromium` / `iphone-webkit`, `--workers=1`) | 5 / 5 passed | 21.68 / 22.26 |
| `e2e/food-search-catalog-ready.spec.ts` (`desktop-chromium` / `iphone-webkit`) | 1 / 1 passed | 30.96 / 34.00 |
| `e2e/db-liveupdate.spec.ts` (`desktop-chromium` / `iphone-webkit`) | 1 / 1 passed | 36.72 / 36.02 |
| `e2e/nutrition-search.spec.ts` (`chromium` / `iphone-webkit`) | 6 passed / 3 passed + 3 skipped | 35.15 / 32.05 |
| `heavy.sh` full-catalog after `perf:lcp` (5 runs/case) | PASS, counted | 11.84 |
| `heavy.sh` full-catalog after long-tasks attribution (A/B cold) | counted | 3.35 / 3.65 |
| `heavy.sh` full-catalog after `perf:today-cards -- --project=desktop-chromium` | 1 passed, counted | 3.77 |
| `heavy.sh` full-catalog before `perf:lcp` (5 runs/case) | PASS, counted | 6.09 |
| `heavy.sh` full-catalog before long-tasks attribution (A/B cold) | counted | 8.79 / 8.73 |
| `heavy.sh` full-catalog before `perf:today-cards -- --project=desktop-chromium` | 1 passed (started counted) | 8.22 |
| `heavy.sh` fixture after `perf:interactions -- --project=desktop-chromium` | 2 passed (report only) | 23.74 |
| `git merge-tree --write-tree e547482` vs `perf-k100`, `test-races`, `perf-harness` | all 3 clean | - |


## Re-check

- Fix tip: `Kav1n/perf-k99` at `7c5ece8` (diff `e547482..7c5ece8`, merged into `Kav1n/perf-k99-review`).
- **Verdict: PASS** (`0 blocking / 0 major / 0 minor / 0 nit`).
- Summary: all six review findings (`M1`, `m1`, `m2`, `n1`, `n2`, `n3`) are cleanly resolved with thorough unit tests
  (+18 tests in `apps/web/src/db`), zero edits to `catalog.ts` or any shared/perf/config file, and live-browser proof
  on both `desktop-chromium` and `iphone-webkit` covering normal worker execution, 30 s ready-timeout fallback, 60 s
  watchdog termination freeing a held Web Lock for the fallback, and a 65 s Web Lock wait surviving the watchdog.

### Scope (Step 1)

- `git diff --stat e547482..7c5ece8` touches 8 files: `catalog.worker.ts`, `catalogWorker.ts`, `catalogStatus.ts`,
  `catalog.test.ts`, `catalog.worker.test.ts`, `catalogWorker.test.ts`, `catalogStatus.worker.test.ts`, and
  `docs/notes/PERF-K99.md` (+750/-61).
- Zero files outside `apps/web/src/db` and `docs/notes/PERF-K99.md`; `catalog.ts` is unchanged (no perf rerun needed);
  no existing test was loosened (`catalog.test.ts` adds only the new n3 test at lines 343-353).

### Status of previous findings (Step 2)

- **M1 — RESOLVED** (`catalog.worker.ts:46,102-117,122-138`; `catalogWorker.ts:37-51,130-200`):
  - Worker scope guard uses `typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope`
    (matching `crypto.worker.ts`), attaches the `message` listener with `.catch()` posting `{ type: 'error', error }`,
    and posts `{ type: 'ready' }` synchronously. `setInterval` posts `{ type: 'heartbeat' }` every `HEARTBEAT_MS`
    (5,000 ms) during a load and clears it in `finally`.
  - Client arms `READY_TIMEOUT_MS` (30,000 ms) before `postMessage({ type: 'load' })`, ignores pre-`ready` heartbeats
    and log lines for the ready timer, switches to `WATCHDOG_MS` (60,000 ms) on `ready`, re-arms on every post-`ready`
    `heartbeat` or `log`, and on timeout logs `catalog/worker.failed` (`reason: 'timeout'`, `phase: 'ready' | 'load'`),
    calls `clearTimer()`, `worker.terminate()`, and resolves `null` for in-process fallback.
- **m1 — RESOLVED** (`catalog.worker.ts:73-84,97-101`; `catalogWorker.ts:178-183`):
  - `missingWorkerApis()` checks `indexedDB`, `crypto.subtle.digest`, and `navigator.locks.request` before any fetch or
    write, posting `{ type: 'unavailable', missing }` (joined with `+`). Client logs `reason: 'unavailable'` and
    resolves `null` (fallback); network/data errors still post `{ type: 'done', result: 'failed' }` and remain final.
- **m2 — RESOLVED** (`catalogWorker.ts:105-107,119`):
  - `workerPathAvailable()` checks both `typeof Worker === 'function'` and `typeof BroadcastChannel === 'function'`,
    resolving `null` before creating a worker when either is absent.
- **n1 — RESOLVED** (`catalogStatus.ts:98-101`):
  - Failed dynamic `import('./catalogWorker.ts')` logs `catalog/worker.failed` with `{ reason: 'import', error }`.
- **n2 — RESOLVED** (`catalogWorker.ts:69`):
  - `isLogEntry` rejects arrays via `!Array.isArray(entry.data)`.
- **n3 — RESOLVED** (`catalog.test.ts:343-353`; `catalog.worker.test.ts:75`; `catalogStatus.worker.test.ts:14`):
  - Added valid-foods + invalid-exercises test asserting 0 foods written; added `resetLog()` in `afterEach`.

### Edge-case audit (Step 2)

- **Late `done`/`heartbeat`/`log` after timeout:** safe. `finish()` checks `if (settled) return; settled = true;
  clearTimer(); worker.terminate(); resolve(result);` (`catalogWorker.ts:137-143`), and the `message` listener exits
  immediately when `settled` is true (`catalogWorker.ts:160`). A dropped worker cannot resolve twice, re-arm the
  timer, or log after timeout.
- **Numbers on a slow phone over slow 4G (~8 MB raw JSON, ~1.2 MB gzip / ~625 KB Brotli):** fit well.
  - `READY_TIMEOUT_MS = 30_000` covers fetching the 63.4 KB gzip worker chunk (~1 s on slow 4G, ~2.5 s on harsh 3G;
    precached warm) plus top-level module eval before any IDB or bundle fetch. (Note: the ready timer has no
    suspension check, so locking a phone for >30 s immediately on cold launch falls back to in-process on unlock —
    safe, no data loss.)
  - `HEARTBEAT_MS = 5_000` + `WATCHDOG_MS = 60_000`: async fetches, SHA-256 digests, and Web Lock waits keep heartbeats
    flowing every 5 s; the longest synchronous worker step (JSON parse + Zod validation of 13,390 foods) is ~1.3 s at
    4x CPU (~46x below 60 s), and `yieldToEventLoop` (`setTimeout(0)`) yields between 2,000-row `bulkPut` chunks.
- **Does `terminate()` free the Web Lock before the fallback asks for it in both engines?** Yes. `worker.terminate()`
  runs synchronously before `resolve(null)`, and the fallback then awaits `import('./catalog.ts')` before requesting
  `navigator.locks.request('castiron-catalog', run)` (which queues behind any still-tearing-down lock until agent
  termination releases it). Proven empirically in Break 3b on both `desktop-chromium` and `iphone-webkit`: a worker
  holding `castiron-catalog` forever and silenced past 60 s was terminated, and the fallback immediately acquired the
  lock and completed `catalog/updated` in 122 ms (Chromium) and 217 ms (WebKit).
- **Second tab while the first loads:** Tab B's worker waits inside `navigator.locks.request('castiron-catalog', ...)`
  while posting heartbeats every 5 s (never dropped by the watchdog); Tab B sees `status: 'loading'` (first install) or
  old release (upgrade), receives Tab A's `x-storagemutated-1` broadcast when Tab A swaps `meta.catalog`, and once Tab
  A releases the lock Tab B acquires it, sees matching hashes, logs `catalog/unchanged`, and terminates without
  fetching bundles.
- **Late-watchdog re-arm (`WATCHDOG_LATE_MS = 10_000`, `catalogWorker.ts:153`):**
  - If a tab is suspended/frozen, the overdue timer wakes >10 s late and grants one fresh 60 s window instead of
    killing a live paused worker.
  - In a hidden, throttled tab: Chromium's 1-minute intensive timer alignment lands on-boundary on the second 60 s tick
    (`Date.now() - due ≈ 0 <= 10_000`), dropping a dead worker; iOS WebKit suspends background tabs outright. Even on a
    hypothetical engine throttling hidden timers to >70 s without suspending, returning to the tab lifts throttling so
    the next 60 s tick fires on time and drops the dead worker within <=60 s — a dead worker cannot escape the drop
    once the tab is visible again.

### Break checks (Step 3; all reverted, `git diff HEAD` empty, clean hash `Bv6MjlaB` restored)

- **3a — Worker never posts `ready`:**
  - Unit break (disabled `READY_TIMEOUT_MS` in `catalogWorker.ts`): `catalogWorker.test.ts` failed 3/20 (exit 1):
    `drops a worker that never posts ready, after READY_TIMEOUT_MS`, `does not let heartbeats or log lines before ready
    stand in for ready`, and `never lets the fallback run beside a live worker` (20 s timeout).
  - Real-browser check (forced worker scope guard false, real 30 s `READY_TIMEOUT_MS`):
    - `desktop-chromium`: 31,051 ms, `catalog/worker.failed { reason: 'timeout', phase: 'ready' }`, requested
      `catalog-BWkjgIP0.js`, then `catalog/updated` (200 foods, 142 exercises, 115 ms), 0 errors.
    - `iphone-webkit`: 31,674 ms, `catalog/worker.failed { reason: 'timeout', phase: 'ready' }`, requested
      `catalog-BWkjgIP0.js`, then `catalog/updated` (200 foods, 142 exercises, 294 ms), 0 errors.
- **3b — Worker posts `ready`, then goes silent mid-load (holding `castiron-catalog` Web Lock):**
  - Unit break (disabled `armWatchdog` timer in `catalogWorker.ts`): `catalogWorker.test.ts` failed 2/20 (exit 1):
    `drops a worker that goes silent after ready, after WATCHDOG_MS` and `never lets the fallback run beside a live
    worker` (20 s timeout).
  - Real-browser check (worker posted `ready`, held `navigator.locks.request('castiron-catalog', ...)` forever with no
    heartbeats, real 60 s `WATCHDOG_MS`):
    - `desktop-chromium`: 61,473 ms, `catalog/worker.failed { reason: 'timeout', phase: 'load' }`, `terminate()` freed
      the lock, requested `catalog-BWkjgIP0.js`, fallback completed `catalog/updated` (200 foods, 142 exercises, 122
      ms), 0 errors.
    - `iphone-webkit`: 61,980 ms, `catalog/worker.failed { reason: 'timeout', phase: 'load' }`, `terminate()` freed
      the lock, requested `catalog-BWkjgIP0.js`, fallback completed `catalog/updated` (200 foods, 142 exercises, 217
      ms), 0 errors.
- **3c — Stop heartbeat messages:**
  - Removed `post({ type: 'heartbeat' })` in `catalog.worker.ts`: `catalog.worker.test.ts` failed 1/11 (exit 1):
    `posts heartbeats while a slow load runs, and none after its result` (`expected 0 to be greater than or equal to
    2` at line 219).
- **3d — Web Lock wait longer than `WATCHDOG_MS` is not killed (unmodified build, 65 s hold > 60 s watchdog):**
  - Throwaway probe (in scratch dir, not committed): Page A held `navigator.locks.request('castiron-catalog', ...)` for
    65,000 ms while Page B loaded `/today`.
  - `desktop-chromium`: worker spawned at 455 ms, `logsBeforeRelease: []`, `foodsBeforeRelease: 0`, Page A released at
    65,496 ms, Page B finished at 65,917 ms (+421 ms) with `catalog/updated` only, `loaderChunkRequested: false`, 0
    `catalog/worker.failed`, 200 foods, 142 exercises.
  - `iphone-webkit`: worker spawned at 672 ms, `logsBeforeRelease: []`, `foodsBeforeRelease: 0`, Page A released at
    65,798 ms, Page B finished at 66,238 ms (+440 ms) with `catalog/updated` only, `loaderChunkRequested: false`, 0
    `catalog/worker.failed`, 200 foods, 142 exercises.

### Real-browser worker proof & merge fit (Steps 4, 7)

- **Step 4 worker proof (unmodified fixture build):**
  - `desktop-chromium`: 767 ms, `page.on('worker')` saw `/assets/catalog.worker-Bv6MjlaB.js`, `loaderChunkRequested:
    false`, diagnostics had `catalog/updated` only (no `catalog/worker.failed`), 200 foods, 142 exercises, 0 errors.
  - `iphone-webkit`: 1,237 ms, `page.on('worker')` saw `/assets/catalog.worker-Bv6MjlaB.js`, `loaderChunkRequested:
    false`, diagnostics had `catalog/updated` only (no `catalog/worker.failed`), 200 foods, 142 exercises, 0 errors.
- **Step 7 merge fit (`git merge-tree --write-tree 7c5ece8`):**
  - `origin/Kav1n/perf-k100` (`ed0563ec`): **CLEAN** (`ed28cf35`).
  - `origin/Kav1n/test-races` (`5c0a533b`): **CLEAN** (`22347078`).
  - `origin/Kav1n/perf-harness` (`1f306c1c`): **CLEAN** (`5966dbfe`).

### Re-check commands

| Command | Result | Load at start |
|---|---|---:|
| `git diff --stat e547482..7c5ece8` + added lines > 120 chars check | 8 files, 0 lines > 120 | 6.92 |
| `git merge-tree --write-tree 7c5ece8` vs `perf-k100`, `test-races`, `perf-harness` | all 3 clean | 6.92 |
| `npx vitest run apps/web/src/db --maxWorkers=2` | 31 files, 487 passed | 6.92 |
| `npm run typecheck` + `npx tsc -p e2e/tsconfig.json --noEmit` | exit 0 | 6.92 |
| `LINT_BASE=892636f npm run lint:changed` | 7 files, exit 0 | 6.92 |
| `npx prettier --check` on the 8 changed files | clean | 6.92 |
| `npm run build` (fixtures) + `npm run check:bundle` | PASS (6.71 KB headroom) | 6.92 |
| Step 4 worker proof (`desktop-chromium` + `iphone-webkit`, `dbus-run-session`) | worker ran, no fallback | 3.56 |
| Step 3d 65 s Web Lock wait (`desktop-chromium` + `iphone-webkit`) | waited, finished, 0 fails | 3.56 |
| `e2e/db-csp.spec.ts` (`desktop-chromium` / `iphone-webkit`, `--workers=1`) | 1 / 1 passed | 8.44 / 8.32 |
| `e2e/db-sw.spec.ts` (`desktop-chromium` / `iphone-webkit`, `--workers=1`) | 2 / 2 passed | 8.89 / 8.42 |
| `e2e/about-diagnostics.spec.ts` (`desktop-chromium` / `iphone-webkit`) | 5 / 5 passed | 8.23 / 8.28 |
| `e2e/food-search-catalog-ready.spec.ts` (`desktop-chromium` / `iphone-webkit`) | 1 / 1 passed | 10.18 / 10.64 |
| `e2e/db-liveupdate.spec.ts` (`desktop-chromium` / `iphone-webkit`) | 1 / 1 passed | 12.39 / 12.39 |
| Unit break checks 3a, 3b, 3c (reverted; `git diff HEAD` empty) | exit 1 (3/20, 2/20, 1/11) | 13.93 |
| Browser break 3a (no `ready`, 30 s) + 3b (held lock, 60 s), both engines | fallback ok, reverted | 19.95 / 17.52 |


## CI fix round re-check

- Fix tip: `Kav1n/perf-k99` at `171356e` (diff `7c5ece8..171356e`, merged into `Kav1n/perf-k99-review`).
- **Verdict: PASS** (`0 blocking / 0 major / 0 minor / 0 nit`).
- Summary: the four batch 18 CI v1 WebKit failures (FD-3 on iphone-webkit and desktop-webkit, `smoke.spec.ts:129` on
  iphone-webkit, FD-4 `nutrition-library-layout.spec.ts:258` on desktop-webkit) are cleanly fixed in e2e code only,
  with zero app-code changes, verified by probes, break checks, all 4 specs across all 3 projects, a 30/30 `heavy.sh`
  repeat loop, static checks, and clean `git merge-tree` against all three sibling batch 18 branches.

### Scope and static checks (Checks 1, 7, 8)

- `git diff --stat 7c5ece8..171356e` touches 4 files (+219/-4), all allowed by the author's brief:
  `e2e/nutrition-scan.spec.ts`, `e2e/support/test.ts`, `e2e/console-guard.spec.ts`, and `docs/notes/PERF-K99.md`.
- Zero app-code edits, no `playwright.config.ts` change, no raised timeouts/retries/worker caps, no weakened existing
  assertions, and the default `allowedConsoleErrors` remains `[]` (`e2e/support/test.ts:106`).
- Prose lines in `docs/notes/PERF-K99.md` are all <= 120 characters (only three markdown table rows exceed 120 chars).
- Static checks: `npm run typecheck`, `npx tsc -p e2e/tsconfig.json --noEmit`, `LINT_BASE=7c5ece8 npm run lint:changed`
  (3 files), and `npx prettier --check` on all 4 changed files all passed.
- Merge fit (`git merge-tree --write-tree 171356e`):
  - `origin/Kav1n/test-races` (`5c0a533b`): **CLEAN** (`030a91c2`).
  - `origin/Kav1n/perf-harness` (`1f306c1c`): **CLEAN** (`74f18ca6`).
  - `origin/Kav1n/perf-k100` (`3e10e2ca`): **CLEAN** (`d62b3543`).

### FD-3 interception and audit (Checks 2, 4)

- **FD-3 fix (`e2e/nutrition-scan.spec.ts:253-288`):** keeps the page `window.fetch` patch (so the scan's own manifest
  read rejects without a request), adds `context.route('**/data/manifest.json', ...)` aborting with
  `internetdisconnected` (with file-level `serviceWorkers: 'block'` at line 30), and waits for
  `workerManifestAborts > 0` before triggering lookup. Preserves the test's full intent: "You're offline", Try again
  button visible, zero `off-consent` dialog, and `off.all() === 0`.
- **Independent probe (with `context.route`):** on `desktop-chromium`, `iphone-webkit`, and `desktop-webkit`, the
  route intercepted the worker's manifest fetch (`routeHits: 1`, `manifestResponses: []`), diagnostics logged
  `catalog/failed { reason: 'fetch' }` with `metaStored: false`, `foods: 0`, and zero console/page errors.
- **Break check (FD-3, page `window.fetch` patch only, without `context.route`):** on all three projects, the worker
  bypassed the page patch (`manifestResponses: [200]`), logged `catalog/updated`, and stored `meta.catalog` and 200
  foods — reproducing the exact bypass mechanism from CI traces `fd3-v1/` and `fd3-dw-v1/`. Reverted.
- **Audit of `e2e/` fetch patches and `/data/` routes:** grepped `e2e/` for `window.fetch`, `globalThis.fetch`,
  `self.fetch`, and `.route(`. Agree with the author's audit:
  - Only remaining `window.fetch` patch is `e2e/sync.spec.ts:295` (`markKeepaliveFetches`, marks `keepalive: true`
    `/api` fetches; the catalog worker never calls `/api` or uses `keepalive`).
  - Only remaining `/data/` route is `e2e/food-search-catalog-ready.spec.ts:30` (`**/data/foods-generic.*.json`,
    `serviceWorkers: 'block'`); the test awaits `bundleRequested` before proceeding, and only the catalog worker
    fetches that bundle, so passing confirms interception.
  - All other `.route(` calls target `/api/*`, `/assets/*.js`, Open Food Facts, seed helpers, or external origins.

### Console guard, traces, and real worker failure probe (Check 3)

- **Pattern review (`e2e/support/test.ts:37-38,133-136`):** `WEBKIT_CANCELLED_CATALOG_WORKER` is WebKit-only
  (`browserName === 'webkit'`), `pageerror:` form only, same-origin `localhost` or `127.0.0.1` on any port,
  `/assets/catalog.worker-[\w-]+\.js` only, exact wording, and anchored at both ends (`^...$`).
- **Trace judgment (`smoke129-v1/trace.zip` and `fd4-dw-v1/trace.zip`):** both CI traces recorded the exact same
  `pageError` (`pageerror: Cannot load http: /localhost:4926/assets/catalog.worker-Bv6MjlaB.js due to access control
  checks.`, stack inside `catalogWorker-*.js` right after `goto`) with no `console.error` form. The author's
  explanation (WebKit K24 navigation-cancelled `new Worker()` artefact) matches both traces, and the pattern is as
  narrow as possible.
- **Guard break checks (both reverted; `git diff HEAD` empty):**
  - **Widen asset regex to `[\w.-]+\.js`:** `e2e/console-guard.spec.ts` on `desktop-chromium` failed 1/11 (exit 1):
    `the built-in WebKit allowance for the catalog worker matches only its cancelled script load` (`search.worker-*.js`,
    `app.js`, and `catalog-BWkjgIP0.js` wrongly allowed).
  - **Apply `WEBKIT_CANCELLED_CATALOG_WORKER` on Chromium:** `e2e/console-guard.spec.ts` on `desktop-chromium` failed
    1/11 (exit 1): `allows a cancelled catalog worker script page error in WebKit only` (`Expected to fail, but
    passed`).
- **Real worker failure probe (all 3 projects, `serviceWorkers: 'block'`):**
  - **Routed 404 on `**/assets/catalog.worker-*.js`:** WebKit (`iphone-webkit` and `desktop-webkit`) logged
    `console.error: Failed to load resource: the server responded with a status of 404 (Not Found)`; Chromium logged
    nothing. `matchesPattern: false` on all 3 projects; all 3 logged `catalog/worker.failed { reason: 'error' }` and
    completed `catalog/updated` (200 foods, 142 exercises) via the in-process fallback.
  - **Throwing script (`throw new Error("castiron-worker-boom")`):** all 3 projects logged no console/page error
    (`preventDefault()` in `catalogWorker.ts`), `matchesPattern: false`, and completed `catalog/updated` (200 foods,
    142 exercises) via the in-process fallback. Matches the author's probe.

### CI fix round re-check commands

| Command | Result | Load at start |
|---|---|---:|
| `npm run typecheck` + `npx tsc -p e2e/tsconfig.json --noEmit` | exit 0 | 21.41 |
| `LINT_BASE=7c5ece8 npm run lint:changed` + `prettier --check` (4 files) | 3 linted, clean | 21.41 |
| `git merge-tree --write-tree 171356e` vs `test-races`, `perf-harness`, `perf-k100` | all 3 clean | 21.41 |
| `npm run build` (fixtures) | `"source": "fixtures"` | 21.41 |
| Probes 2a (FD-3 route), 2b (FD-3 break), 3c (404 & throw) on all 3 projects | all matched expected | 18.80 |
| Guard break checks 3a (widen asset) & 3b (allow on Chromium), reverted | exit 1 / exit 1 | 18.80 |
| `e2e/console-guard.spec.ts` (chromium / iphone-wk / desktop-wk) | 11 / 11 / 11 passed | 25.17 / 25.99 / 26.23 |
| `e2e/smoke.spec.ts` (chromium / iphone-wk / desktop-wk) | 9 / 9 / 9 passed | 23.80 / 22.64 / 23.04 |
| `e2e/nutrition-scan.spec.ts` (chromium / iphone-wk / desktop-wk) | 16 / 15+1s / 15+1s | 25.03 / 25.66 / 28.03 |
| `e2e/nutrition-library-layout.spec.ts` (chr / iphone-wk / desktop-wk) | 12 / 7+5s / 7+5s | 29.92 / 19.85 / 24.91 |
| `heavy.sh` `--repeat-each=5` (FD-3, smoke `:129`, FD-4; both WebKits) | 30/30 passed (1.6 m) | 15.70 (end 19.74) |
