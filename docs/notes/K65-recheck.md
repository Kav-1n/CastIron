VERDICT: PASS WITH NITS (0 blocking, 0 major, 0 minor, 4 nit)

# K65 Re-Check & Cross-Family Pass (Gemini)

Task `task_21314cc433a3`. Reviewed `Kav1n/k65-search-ready` at `2b722082cfeb70edbdf0a9138788c2f8742a006a` (full diff
`9f73821...2b72208`, 10 files) on review branch `Kav1n/k65-recheck`. No app or test files were modified on the branch;
all break-and-revert edits were reverted before committing.

## 1. Fix round 1 verification (`m-1`, `n-1`, `n-3`)

- **m-1 (`apps/web/src/features/nutrition/search/client.ts:148-161`):** Verified. `refresh(tables)` wraps
  `remote.refresh(tables)` with `Promise.resolve(remote.refresh(tables)).catch(() => undefined)` inside `guarded(...)`.
  When the worker rejects a catalog re-read (e.g. `DatabaseClosedError` after a lost IndexedDB connection), `work`
  resolves to `undefined`, so `guarded` does not catch and `failed` stays `false`, allowing subsequent searches to keep
  using the in-memory index. When the worker actually dies (`error` event), `current.failure` still wins the
  `Promise.race` inside `guarded` (`client.ts:109-111`), setting `failed = true` (pinned by the second `m-1` unit test
  at `client.test.ts:168-175`).
  - **Break-and-revert proof:** Reverting `refresh` to plain `guarded((remote) => remote.refresh(tables), undefined)`
    made `client.test.ts` fail (`1 failed | 9 passed (10)`):
    `is not marked failed when a re-read the worker rejects, and the next search still answers (K65 m-1)` failed at
    `client.test.ts:162` (`expected true to be false`). Restoring `client.ts` returned `client.test.ts` to `10/10` pass.
- **n-1 (`apps/web/src/features/nutrition/search/client.ts:162-168`):** Verified. `dispose()` calls `refreshing.clear()`
  before closing `connection` and clearing `readyPromise`, so a subsequent connection created after `dispose()` (e.g.
  via `setSearchClientForTests`) does not block on an unsettled refresh promise from the terminated worker. JSDoc on
  `search` (`client.ts:38-39`) and `matchLines` (`client.ts:42`) also documents the wait duration.
  - **Break-and-revert proof:** Removing `refreshing.clear()` from `dispose()` made `client.test.ts` fail
    (`1 failed | 9 passed (10)`):
    `does not make a later connection wait for a refresh the closed worker never settled (K65 n-1)` failed at
    `client.test.ts:193` (`expected null to be 'oats'` after 1000 ms). Restoring `client.ts` returned `10/10` pass.
- **n-3 (`apps/web/src/features/nutrition/add/RowSearch.test.tsx:85-107`):** Verified — **yes, it catches removing or
  misordering the gate in `RowSearch.tsx`.** Removing `useCatalogSearchGate` / `prepare` from `RowSearch.tsx` prevents
  the `useEffect` from re-running when `useCatalogStatus` flips `loading -> ready` with the same `query`, so
  `findByRole('button', { name: CANDIDATE })` times out with `"No match found for 'chicken'"` still rendered. Even if
  `prepare` stayed in the effect dependency list while `prepare(client)` were omitted or moved after `client.search()`,
  `indexed` would remain `false` and `expect(calls).toEqual(['search chicken', 'refresh', 'search chicken'])` would fail.
  - **Break-and-revert proof:** Removing `useCatalogSearchGate` and `prepare` from `RowSearch.tsx` made
    `RowSearch.test.tsx` fail (`1 failed (1)` at `RowSearch.test.tsx:102`, DOM still showing
    `No match found for 'chicken'`). Restoring `RowSearch.tsx` returned `1/1` pass.

## 2. Full K65 diff review (`9f73821...2b72208`)

- **`useCatalogSearchGate` (`apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:1-38`) and callers
  (`AddFoodPage.tsx:246-296`, `RowSearch.tsx:46-77`, `ItemPicker.tsx:77-109`):**
  - All three live-search effects include `prepare` in their dependency arrays (`[trimmed, prepare]`, `[query, prepare]`,
    `[text, excluded, prepare]`), skip work when the trimmed query is empty (preserving `searchedUnder.current` until an
    actual query runs), and call `prepare(client)` immediately before `client.search(...)`.
  - First search skips `client.refresh` because `engine.init()` (`search.worker.ts:348-362`) already reads every table
    including `catalogFoods`; subsequent searches under the same release also skip `refresh`.
  - `MultiAddPanel.tsx:90` (`resolveLines` → `matchLines`) is correctly left as a one-shot action that still benefits
    from `client.ts`'s `refreshesDone()` wait without overwriting user edits.
  - Limitation noted as **r-1** below: `searchedUnder` is a component-local `useRef`, so unmounting and remounting a
    search component right after the shared worker initialized under an empty catalog can still race with the worker's
    background `BroadcastChannel` refresh.
- **Promise-ordered waits in `client.ts` (`client.ts:86-90`, `124-161`):**
  - `refresh(tables)` adds its `guarded(...)` promise to `refreshing` synchronously before returning and deletes it in
    `.finally()`. `search` and `matchLines` await `client.ready()` and then loop `while (refreshing.size > 0) await
    Promise.all([...refreshing])`, which handles overlapping refreshes deterministically without timers or polling.
  - Because `prepare(client)` only calls `refresh` after at least one search already triggered `client.ready()`, Comlink
    FIFO delivery guarantees `engine.init()` sets `this.initialized` before `engine.refresh` runs, so `refresh` awaits
    `this.initialized` and then calls `syncCatalog()`.
- **Stale-query cancellation (`client.ts:125-136`):**
  - `sequence` increments before awaiting `ready()` and `refreshesDone()`, and `token !== sequence` is checked both
    immediately after `refreshesDone()` (avoiding sending a superseded query to the worker) and again after
    `remote.search(...)` resolves. All three UI callers guard state updates with `if (!live || result === null) return;`.
- **Unmount and `dispose()` races:**
  - Unmounting any of the three UI screens clears its debounce timer and sets `live = false`, preventing state updates
    or `announcePolite` calls after unmount.
  - `dispose()` clears `refreshing` so new connections do not hang on dead refreshes (`n-1`). A tiny edge case remains
    for a caller *already* suspended in `refreshesDone()` before `dispose()` is called (**r-3**, test-hook-only).
- **iOS background resume with lost IndexedDB connection:**
  - Because `m-1` catches rejections from `remote.refresh(tables)` inside `guarded`, a `DatabaseClosedError` / WebKit
    lost-IDB error during `syncCatalog()` no longer sets `failed = true` or shows "Search isn't available right now";
    searches continue serving from the in-memory MiniSearch index.
  - One subtle edge case remains (**r-2**): if that lost-IDB rejection happens on the exact `loading -> ready`
    transition, `searchedUnder.current` was already advanced to the new release, so the screen will not retry
    `client.refresh(['catalogFoods'])` on later searches in that mount even after Dexie auto-reopens.
- **Console errors:** None introduced. `guarded` never rejects, `refresh` swallows worker rejections inside `guarded`,
  and `void client.refresh(...)` / `void client.search(...).then(...)` cannot produce unhandled promise rejections.
- **User-visible changes:** Intended fix — a query entered while `"Food database is loading"` stays in the box and
  automatically updates from `"No local matches"` to real results once loading completes, announcing the new count once
  via `announcePolite`. Initial-route JS bundle is unchanged at `185.38 KB` gzip.

## 3. Findings

| ID | Severity | File:line | Finding and fix |
| --- | --- | --- | --- |
| r-1 | nit | `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:26-34` | `searchedUnder` is stored in a component-local `useRef`. If an earlier search initialized the shared worker while the catalog was loading, and the user unmounts/switches tabs and remounts `SearchTab`, `RowSearch`, or `ItemPicker` during the worker's asynchronous `castiron-data` `syncCatalog()` window (0.2–1.3 s on 13.6k rows), `last` is `undefined`, no `client.refresh` is awaited, and the query can stick on empty results. **Fix:** track the last catalog key per `SearchClient` (e.g. a `WeakMap<SearchClient, string | null>`) instead of a component-local ref. |
| r-2 | nit | `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:28-32`, `apps/web/src/features/nutrition/search/client.ts:148-161` | On iOS background resume, if `syncCatalog()` rejects due to a transient lost IndexedDB connection on the exact `loading -> ready` transition, `m-1` keeps the client alive (`failed === false`), but `searchedUnder.current` has already advanced to the new release so later searches in the same mount never retry `refresh(['catalogFoods'])`. **Fix:** resolve `refresh()` to `boolean` (whether the worker re-read succeeded) or revert `searchedUnder.current` when a refresh fails, so the next search retries once Dexie auto-reopens. |
| r-3 | nit | `apps/web/src/features/nutrition/search/client.ts:88-90`, `162-168` | `dispose()` clears `refreshing` so subsequent `search()`/`matchLines()` calls do not wait on a hung refresh, but any call *already* awaiting `Promise.all([...refreshing])` when `dispose()` runs stays parked if the terminated worker's promise never settles. Low impact (`dispose()` is only called from `setSearchClientForTests`). **Fix:** race `Promise.all([...refreshing])` against a per-connection `disposed` signal resolved inside `dispose()`. |
| r-4 | nit | `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:17,37`, `apps/web/src/features/nutrition/add/AddFoodPage.tsx:246-248`, `apps/web/src/features/nutrition/library/ItemPicker.tsx:77-109` | Carried follow-ups noted in `docs/notes/K65.md:195-198`: `CatalogSearchGate.key` is unused by all callers, `SearchTab` subscribes to `useCatalogStatus()` twice (two `meta.catalog` live queries), and `ItemPicker`'s catalog-ready gate has no dedicated unit test. **Fix:** drop `key` from the return type, accept an optional `CatalogStatusValue` argument so `SearchTab` reuses its query, and add one `ItemPicker` render test mirroring `RowSearch.test.tsx`. |

## 4. Commands and results

All commands ran on `Kav1n/k65-recheck` (`2b72208`) with Node 26.14.0 (`E2E_PORT=4970`, E2E against one production
build under `nice -n 10`, `--workers=1 --retries=0 --trace=off`).

| Command | Result |
| --- | --- |
| Break-and-revert `m-1`: revert `refresh` in `client.ts` → `vitest run client.test.ts` | **FAIL as expected** (`1 failed \| 9 passed`: `client.test.ts:162` `expected true to be false`); restored → `10/10` pass |
| Break-and-revert `n-1`: remove `refreshing.clear()` in `client.ts` → `vitest run client.test.ts` | **FAIL as expected** (`1 failed \| 9 passed`: `client.test.ts:193` `expected null to be 'oats'`); restored → `10/10` pass |
| Break-and-revert `n-3`: remove `useCatalogSearchGate`/`prepare` in `RowSearch.tsx` → `vitest run RowSearch.test.tsx` | **FAIL as expected** (`1 failed`: `RowSearch.test.tsx:102` candidate button never shown); restored → `1/1` pass |
| `npx prettier --check` (all 10 changed files) | **PASS** (`All matched files use Prettier code style!`) |
| `npm run typecheck` | **PASS** (exit 0 across all workspaces + `e2e`) |
| `LINT_BASE=9f738211d6fe05464ac970d562204597f1ba1ea7 npm run lint:changed` | **PASS** (9 changed files linted, 0 errors/warnings) |
| `npx vitest run --maxWorkers=2 .../client.test.ts .../RowSearch.test.tsx .../AddFoodPage.test.tsx` | **PASS** (`3` files, `36/36` tests: `client` 10, `RowSearch` 1, `AddFoodPage` 25) |
| `npm run build` | **PASS** (exit 0) |
| `npm run check:bundle` | **PASS** — initial-route JS **`185.38 KB` gzip** (`14.62 KB` headroom under 200 KB; matches expected `185.38 KB`); preload lists `0.08 KB`; shell-shared acyclic (`1` chunk) |
| `nice -n 10 timeout 300 npx playwright test e2e/food-search-catalog-ready.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | **PASS** (`1 passed`, `6.3s`; test `2.6s`) |
| `nice -n 10 timeout 300 npx playwright test e2e/food-search-catalog-ready.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | **PASS** (`1 passed`, `9.0s`; test `5.4s`) |
| `nice -n 10 timeout 300 npx playwright test e2e/nutrition-ask-ai.spec.ts:795 --project=desktop-webkit --workers=1 --retries=0 --trace=off` | **PASS** (`1 passed`, `1 skipped` [390×844 variant by design], `17.7s`; test `12.0s`) |
