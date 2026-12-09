# R2F: Bound Worker Catalog Sync Wait & Close R2 Review Nits

Task `task_f0c945a8e2fa`, branch `Kav1n/r2f-catalog-wait`, from `6e7c2eadd82c761ee3e4036ad81e5f1d6a523938` (`R2` plus
`docs/notes/R2-review.md`).

## Outcome

Done. Bounded the search worker's `waitForCatalogSync()` to **`4_000 ms`** (`CATALOG_SYNC_WAIT_MS`) with timer cleanup
and hung-sync eviction so a stuck IndexedDB read falls back to the in-memory index instead of blocking queries for the
life of the tab (`minor-1`), and closed `nit-1`, `nit-3`, and `nit-5`. Initial-route JS bundle: **`185.65 KB` gzip**
(`+0.00 KB` vs `6e7c2ea`; `14.35 KB` headroom under the 200 KB budget). No file under
`apps/web/src/features/nutrition/` outside `search/` was touched.

## Changes

1. **`minor-1` (`apps/web/src/workers/search.worker.ts:43-44,369-400`, `search.worker.test.ts:4-10,575-624`):**
   - Added `CATALOG_SYNC_WAIT_MS = 4_000` and bounded `FoodSearchEngine.waitForCatalogSync(timeoutMs = CATALOG_SYNC_WAIT_MS)`
     with one shared `setTimeout` deadline across the wait loop (`clearTimeout` in `finally`).
   - On timeout, timed-out entries in the current snapshot are removed from `pendingCatalogSyncs` and the call returns
     so exposed `search` and `matchLines` answer from the in-memory index; subsequent queries do not stall another 4 s
     per keystroke, and if a slow read finishes later its `apply()` still updates the index (while the gate already
     retries on the next search).
   - Added a fake-timer unit test in `search.worker.test.ts` with a `listCatalogFoods` that never settles: verifies
     both `api.search` and `api.matchLines` stay pending at `CATALOG_SYNC_WAIT_MS - 1`, resolve from memory at
     `CATALOG_SYNC_WAIT_MS`, and a subsequent search resolves immediately.
2. **`nit-1` (`apps/web/src/features/nutrition/search/client.ts:88-90,192-195`):**
   - Narrowed both comments to state explicitly that `dispose()` wakes only calls parked in the refresh wait
     (`refreshesDone()`), not calls inside `ready()` or an in-flight remote RPC (`dispose()` is test-only).
3. **`nit-3` (`apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:34-43`):**
   - Replaced `Object.is(catalog.resolved, false)` with plain `catalog.resolved === false` and dropped the legacy-mocks
     comment clause. Widened `useCatalogSearchGateFor`'s parameter type to
     `Omit<CatalogStatusValue, 'resolved'> & { readonly resolved?: boolean }` so strict ESLint
     (`@typescript-eslint/no-unnecessary-boolean-literal-compare`) passes without touching test files outside `search/`.
4. **`nit-5` (`apps/web/src/features/nutrition/search/useCatalogSearchGate.test.tsx:164-298`, `docs/notes/R2.md:3-6,77,92-97`):**
   - Added review probes 1 (two concurrent mounts sharing one client; retry after failed refresh) and 3 (overlapping
     transitions verifying the `searchedUnderByClient.get(client) === key` compare-and-revert guard) as permanent
     regression tests in `useCatalogSearchGate.test.tsx`.
   - Updated `docs/notes/R2.md` with a note that task ID `R2` was reused (preserving the Phase 1 MyFitnessPal hand-off
     below), fixed the `useCatalogSearchGate.ts` line citation (`:64-66`), and narrowed the `matchLines` sentence to
     note that worker-side waiting covers `castiron-data` catalog re-reads that have already reached the worker.

### Left as-is (per brief)

- **`nit-2` (`client.ts:104-109`):** Left unchanged because the shared client is only disposed in tests, `refreshesDone()`
  skips the race whenever `refreshing` is empty, and closures are only attached on searches issued during an active gate
  refresh (negligible in practice).
- **`nit-4` (`useCatalogSearchGate.ts:45-53`):** Left unchanged because two gated search screens with disagreeing live
  queries open simultaneously is rare and at worst triggers an extra idempotent re-read, never a missed refresh.

## Files changed

- `apps/web/src/workers/search.worker.ts`
- `apps/web/src/workers/search.worker.test.ts`
- `apps/web/src/features/nutrition/search/client.ts`
- `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts`
- `apps/web/src/features/nutrition/search/useCatalogSearchGate.test.tsx`
- `docs/notes/R2.md`
- `docs/notes/R2F.md` (new)

## Break-and-revert proofs

| Fix undone | Test file | Broken | Restored |
| --- | --- | --- | --- |
| `minor-1`: remove timeout limit from `waitForCatalogSync()` | `search.worker.test.ts` | **FAIL** (`1 failed \| 22 passed`: `search.worker.test.ts:609` `expected false to be true`) | `23/23` pass |
| `nit-5` probe 3: drop `&& searchedUnderByClient.get(client) === key` guard | `useCatalogSearchGate.test.tsx` | **FAIL** (`1 failed \| 5 passed`: `useCatalogSearchGate.test.tsx:285` `expected "vi.fn()" to be called 2 times, but got 3 times`) | `6/6` pass |

## Commands and results

| Command | Result | Load average (start → end) |
| --- | --- | --- |
| `npx prettier --check` (all 6 modified files + `docs/notes/R2F.md`) | **PASS** | — |
| `npm run typecheck` | **PASS** (exit 0) | — |
| `LINT_BASE=6e7c2eadd82c761ee3e4036ad81e5f1d6a523938 npm run lint:changed` | **PASS** (0 errors, 0 warnings) | — |
| `npx vitest run --maxWorkers=2` on `search.worker.test.ts`, `client.test.ts`, `useCatalogSearchGate.test.tsx`, `AddFoodPage.test.tsx`, `RowSearch.test.tsx`, `ItemPicker.test.tsx` | **PASS** (`6` files, `67/67` tests) | — |
| `nice -n 10 npm run build` | **PASS** | — |
| `npm run check:bundle` | **PASS** — initial-route JS **`185.65 KB` gzip** (`+0.00 KB`, `14.35 KB` headroom under 200 KB); preload lists `0.08 KB`; shell-shared acyclic | — |
| `nice -n 10 timeout 300 npx playwright test e2e/food-search-catalog-ready.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | **1 passed** (`11.6s`) | `53.22 40.54 33.55` → `53.34 41.23 33.89` |
| `nice -n 10 timeout 300 npx playwright test e2e/food-search-catalog-ready.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | **1 passed** (`22.9s`) | `53.34 41.23 33.89` → `54.95 42.71 34.61` |
| `nice -n 10 timeout 300 npx playwright test e2e/nutrition-search.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | **6 passed** (`1.1m`) | `54.95 42.71 34.61` → `57.60 46.00 36.35` |

## Decisions

- **4 s wait limit (`CATALOG_SYNC_WAIT_MS = 4_000`) with hung-sync eviction:** 4 s sits comfortably above the measured
  0.2–1.3 s full 13.6k-row IndexedDB catalog read on iPhone WebKit / Chromium while bounding recovery from a hung iOS
  IndexedDB read; evicting the timed-out promise snapshot prevents every subsequent keystroke from stalling another 4 s.
- **Parameter widening on `useCatalogSearchGateFor`:** keeps `CatalogStatusValue.resolved` strictly `boolean` for app
  code while letting `catalog.resolved === false` pass `@typescript-eslint/no-unnecessary-boolean-literal-compare` and
  staying out of test files under `features/nutrition/add/` while Q3F-2 works there.
