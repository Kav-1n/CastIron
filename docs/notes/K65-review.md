# K65 review: Add Food search asks again when the food database becomes ready

Task `task_c8fe6f62cbf7`. Reviewed `Kav1n/k65-search-ready` at `6c2e1d8`: three commits on `9f73821` (8e34b11 fix,
16e8752 tests, 6c2e1d8 note). Review branch `Kav1n/k65-review`, made from `6c2e1d8`. No author code was changed.

VERDICT: PASS WITH NITS

**Counts:** 0 blocking, 0 major, 1 minor, 5 nit.

The fix does what it says:

- **The order is certain.** A search waits on the refresh promises, with no timers or polling.
- **Stale queries are still dropped.** A newer query issued during a refresh wins, and the older one resolves to `null`.
- **The bug is proven.** The new spec fails with the page gate undone and passes with the fix on all three projects.
- **The client ordering is guarded.** The new `client.test.ts` case fails when either wait is dropped.
- **No bundle cost.** The initial route is 185.38 KB gzip, unchanged from `9f73821`.

The minor finding is a one-line hardening of `client.refresh` and need not block the merge. Each nit is a follow-up.

## Findings

### Minor

**m-1. A failed catalog re-read now turns search off for the rest of the session.**

Where: `apps/web/src/features/nutrition/search/client.ts:145-152`, through `guarded` at `client.ts:101-111`.

- `guarded` sets the sticky `failed = true` on any rejection, not only when the worker crashes. Before K65,
  `client.refresh` had no caller at all; the `grep` below shows `useCatalogSearchGate.ts:32` is its only caller now.
- `engine.refresh` → `syncCatalog` rejects when `listCatalogFoods()` fails (`search.worker.ts:413-416`; unlike
  `syncCached`, it does not catch). On iOS this can happen when the IndexedDB connection is lost after the app has been
  in the background.
- The worker's own refresh path swallows the same error (`search.worker.ts:586`, `.catch(() => undefined)`). The
  explicit path instead marks the whole client failed. From then on every search returns the empty fallback and the
  page shows the "search unavailable" banner, although the in-memory index is fine.
- **Evidence (probe, deleted):** with a fake API whose `refresh` rejects (`DatabaseClosedError`), `await
client.refresh(['catalogFoods'])` and then `client.search('oats')` printed `K65FAIL failed=true total=0`.
- **Fix:** keep crash detection but ignore a rejected re-read inside `refresh`:
  `guarded((remote) => Promise.resolve(remote.refresh(tables)).catch(() => undefined), undefined)`. A dead worker
  still trips `current.failure` in the race. Add one client test: a rejecting `refresh` leaves `failed === false` and
  the next search reaches the worker.

### Nits

**n-1. A refresh that never settles holds every later search, with no failure shown** (`client.ts:85-87`, `125`,
`136`).

- `refreshesDone()` has no bound. In production `current.failure` rejects on the worker's `error` event, so a crashed
  worker does release the wait (`guarded` resolves, `failed` is set, the banner shows).
- It waits forever only when a refresh hangs without an error event. Two cases:
  - an IndexedDB read in the worker that never calls back (an old WebKit failure mode);
  - `dispose()` while a refresh is in flight. `dispose` is only reached from `setSearchClientForTests`; it releases
    the Comlink proxy and terminates the worker without settling the call, the dead promise stays in `refreshing`, and
    the next connection's searches wait on it.
- What the user would see: the last results, or an empty area under the box. No banner, no announcement.
- Before K65, a search went straight to the worker and answered from memory even while a re-read hung.
- **Evidence (probe, deleted):** a `refresh` that never resolves and has no `failure` printed
  `K65HANG settledAfter200ms=false` for a following `search`.
- Likelihood is low: it needs a catalog change after a search, plus a hung read.
- **Suggestion:** clear `refreshing` in `dispose()`. Optionally say in the JSDoc that a query waits for as long as the
  refresh takes.

**n-2. The hook's `key` is unused, and it opens a second `meta.catalog` live query on the Add Food page.**

Where: `useCatalogSearchGate.ts:17`, `:37`; `AddFoodPage.tsx:246-248`.

- All three callers destructure only `prepare` (`AddFoodPage.tsx:248`, `RowSearch.tsx:46`, `ItemPicker.tsx:77`). The
  effects depend on `prepare`, whose identity follows `key`.
- `SearchTab` already calls `useCatalogStatus()` on line 246, so the hook subscribes a second `useLiveQuery` on the
  same row.
- **Suggestion:** drop `key` from `CatalogSearchGate`, keep the identity behaviour in the JSDoc, and optionally let the
  hook take an already-read status.

**n-3. The RowSearch and ItemPicker gates have no test.** Undoing both (`prepare(client)` removed, dependency
restored) left `ItemsSection.test.tsx`, `MultiAddPanel.createFood.test.tsx` and `AddFoodPage.test.tsx` green: 3 files,
39 tests passed. The code is the same three lines as the page, which is tested.

- **Suggestion:** one `RowSearch` render test modelled on the page test. Use a mocked `useCatalogStatus` going
  loading → ready, a client whose index fills on `refresh`, and assert the call order
  `search, refresh, search` and that the candidate list appears.

**n-4. The open item in the note: an extra re-read on mount, silent to a screen reader.**

- **How it happens:** on a device with the catalog stored, `useCatalogStatus()` is `loading` until its live query
  answers (`catalogStatusOf(undefined, …)`, `db/catalogStatus.ts:90-99`, `:104`).
- **How likely:** low. The extra round needs all three of:
  - the live query is slower than the 120 ms debounce (`AddFoodPage.tsx:77`). Otherwise the key flips first, the
    effect re-runs, and the first `prepare` sees `last === undefined`, so there is no refresh;
  - a query is present at mount (`?q=`);
  - the first search answered before the flip. With a cold worker the first search is still waiting on `ready()`, is
    superseded, and resolves `null`. That case costs one extra re-read and gives one announcement.
- **What a screen-reader user hears:** one announcement. Both answers come from the same stored catalog, so both are
  `foundText(n)` with the same `n`. The live region renders `{live.polite}` as plain text (`ui/Toast.tsx:370-371`, no
  `key`), so setting the same string again changes no DOM text and screen readers do not speak it a second time. The
  results do not visibly change either.
- **What it costs:** one full `catalogFoods` re-read in the worker (see Cost) once per mount in that case. Wasted but
  harmless.
- **Fix:** there is no clean one inside the task's files. The hook cannot tell "not answered yet" from "no catalog"
  without `db/` exposing it. The right fix is the one in the note: `useCatalogStatus` reports "unresolved" while
  `catalog === undefined`, and the gate treats that as "no key yet". It need not block.

**n-5. A one-shot `matchLines` can still answer from the old index during the worker's own re-read.**

Where: `MultiAddPanel.tsx:88-98`, `client.ts:134-141`.

- The client waits only for refreshes it issued itself. `resolveLines` never calls `prepare`, so it waits only if
  `SearchTab`, `RowSearch` or `ItemPicker` happened to start one.
- A Multi-add or Ask AI "Review" pressed within the worker's message-driven re-read after the catalog commits gets
  "no match" rows. That window is about 0.2–1.3 s on the full catalog; see Cost. The rows then stay until edited.
- The author's reason for not re-running `resolveLines` is sound: it is a one-shot user action, re-running would
  overwrite the user's row edits, and an edited row is matched again.
- **Follow-up that would close every caller at once:** keep a promise for the worker's own in-flight syncs and let the
  exposed `search` / `matchLines` in `createSearchApi` (`search.worker.ts:559-567`) await it. `engine.search` stays
  synchronous for the tests. The client-side set would then only be needed for explicit refreshes.

## Answers to the brief

### 1. Correctness

**The order is certain.**

- `search` and `matchLines` run `await client.ready(); await refreshesDone();` before calling the worker
  (`client.ts:124-125`, `135-136`).
- `refreshesDone` loops `while (refreshing.size > 0) await Promise.all([...refreshing])`, so a refresh added while it
  waits is waited for too.
- The loop cannot spin. Each refresh's `finally` (which deletes it) is attached in `refresh()`, before the
  `Promise.all` reaction, so the delete runs first.
- `prepare` calls `client.refresh` synchronously before `client.search` in the same timer callback
  (`AddFoodPage.tsx:271-274`), so the refresh is already in the set when the search checks it.
- There are no sleeps or polling.

**Stale queries are still dropped.** The token is checked after the wait (`client.ts:126`) and again after the worker
answers (`:132`). Probe, with a refresh pending: `search('olive')` then `search('olive oil')`, then the refresh is
released. It printed `K65STALE older=null newer=olive oil`.

**Can it wait forever?** Not on a production path that signals an error:

- a worker crash rejects `failure`, so `guarded` resolves;
- a rejected re-read resolves too, but marks the client failed (m-1).

It hangs only for a refresh that never settles without an error, as described in n-1. The user then sees stale
results or nothing, with no banner.

### 2. The double announcement on mount

See n-4. It is unlikely, the screen reader speaks once, and it costs one extra re-read. There is no cheap fix inside
the task's files. It does not block.

### 3. Callers

`grep -rn "\.search(\|matchLines(\|getSearchClient\|\.refresh(" apps/web/src` (excluding tests) lists these callers of
the food search client:

| Caller | Covered? |
| --- | --- |
| `AddFoodPage.tsx:271-274` `SearchTab.search` | gated |
| `RowSearch.tsx:55-57` `search` | gated |
| `ItemPicker.tsx:86-88` `search` | gated |
| `MultiAddPanel.tsx:90` `resolveLines` → `matchLines` (Multi-add and Ask AI review) | waits only for client-issued refreshes (n-5) |
| `usage.ts:60` `setUsage` | not a query |

The training searches (`AddExerciseSheet.tsx:103`, `ExercisesPage.tsx:81`, `training/search.ts`) use the exercise
MiniSearch index, not this client. `OffSearch` is a network search. No other caller has the gap. The MultiAddPanel
reason is sound; n-5 suggests a worker-side follow-up.

### 4. Cost of the second re-read

The worker re-reads `catalogFoods` on its own `castiron-data` message. With K65, if a search ran during loading,
`prepare` adds an explicit re-read about 120–150 ms later (after the debounce), and the search waits for it.

Measured:

| Part | Setup | Time |
| --- | --- | --- |
| apply, unchanged rows | `FoodSearchEngine` on 13,600 synthetic rows (`PERF_CATALOG_SIZE`), in-memory source, Node on this server (vitest probe, deleted) | initial build 668 ms; `refresh(['catalogFoods'])` 11.9–34.0 ms (7 runs); two concurrent refreshes 54.7 ms |
| IndexedDB read | `getAll()` of 13,600 catalog-shaped rows in the real browser (Playwright probe, deleted, `nice -n 10` on the shared server) | desktop-chromium 868–1331 ms; iphone-webkit (WebKit engine) 197–459 ms; 5 runs each |

On an iPhone the extra cost is roughly one more WebKit read of 0.2–0.5 s, plus about 20–30 ms of apply.

- It runs in the worker, so the main thread is not blocked.
- It happens once per first load or new release, and only when a query was typed while the catalog loaded.
- During that time the screen shows the earlier empty answer, without the banner. Before K65 that answer stayed
  forever.

It does not matter for battery or responsiveness. With the shipped 200-row fixture catalog it is a few milliseconds.

### 5. Tests: break and revert

All edits were restored with `git checkout --`. The E2E runs were on desktop-chromium, each against its own
`npm run build`; the fixed build was rebuilt at the end.

| Break | Unit | E2E `food-search-catalog-ready.spec.ts` |
| --- | --- | --- |
| (a) Page gate undone: `prepare(client)` removed and the deps back to `[trimmed]` in `AddFoodPage.tsx` | `AddFoodPage.test.tsx`: **1 failed**, 24 passed (the K65 test) | **FAIL**: the result list was never visible ("element(s) not found") |
| (b) Client ordering undone: both `await refreshesDone()` lines removed from `client.ts` | `client.test.ts` K65 case: **1 failed** (`expected ['search','matchLines'] to deeply equal []`); `AddFoodPage.test.tsx` passes (it mocks the client) | **passes** (4.3 s) |
| (c) RowSearch and ItemPicker gates undone | 3 files, 39 tests all pass (n-3) | not run |

The E2E does not catch (b), and cannot be expected to. With the 200-row fixture, the worker's own message-driven
re-read finishes inside the page's 120 ms debounce, so the second search finds a fresh index either way. The unit test
covers the ordering, and it fails when either wait is dropped, since it checks both calls. No further test is needed
for (b).

### 6. Code quality

- TypeScript strict, typecheck and lint are clean. The names (`useCatalogSearchGate`, `prepare`, `refreshesDone`,
  `searchedUnder`) and comments are clear and accurate. The `guarded never rejects` comment is true.
- **Hook API:** `key` is returned but unused (n-2).
- **React rules:** the effect deps are complete (`[trimmed, prepare]`, `[query, prepare]`,
  `[text, excluded, prepare]`). `prepare` writes a ref only inside a timer callback, never during render.
- **StrictMode:** the mount, cleanup, mount cycle clears the first timer, so `prepare` runs once per debounced search
  and the ref survives the double mount.
- `refresh` is no longer `async` but still returns `Promise<void>`, which matches the interface.

## Commands and results

Every session first ran the AGENTS.md environment line, with `E2E_PORT=4956`. Each command ran once, under
`nice -n 10`, with `--workers=1` and `--trace=off`, at `6c2e1d8`.

| Command | Result |
| --- | --- |
| `npx prettier --check` (the 9 changed files) | all formatted |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=9f738211d6fe05464ac970d562204597f1ba1ea7 npm run lint:changed` | 8 files, exit 0 |
| `npx vitest run` on `client.test.ts` and the `AddFoodPage*.test.tsx` files (`AddFoodPage.test.tsx`, `.library`, `.offChunk`) | 4 files, 39 tests passed |
| `npx vitest run` on `ItemsSection.test.tsx` and `MultiAddPanel.createFood.test.tsx` (no `RowSearch` or `ItemPicker` test file exists) | 2 files, 14 tests passed |
| `npm run build` | OK |
| `npm run check:bundle` | PASS; initial route **185.38 KB gzip**, same as `9f73821` (+0.00); preload lists 0.08 KB |
| `playwright test e2e/food-search-catalog-ready.spec.ts --project=desktop-chromium` | 1 passed (7.1 s) |
| same, `--project=desktop-webkit` | 1 passed (4.0 s) |
| same, `--project=iphone-webkit` | 1 passed (4.9 s) |
| `playwright test e2e/nutrition-ask-ai.spec.ts:795 --project=desktop-webkit` | 1 passed, 1 skipped (the 390 variant, by design) (13.7 s) |
| `playwright test e2e/nutrition-library.spec.ts -g FD-6 --project=desktop-chromium` (recipe item picker) | 2 passed (19.9 s) |
| `playwright test e2e/nutrition-add.spec.ts -g FD-8 --project=desktop-chromium` (multi-add) | 1 passed (6.7 s) |

The probe files were three: `zz-k65-cost.probe.test.ts`, `zz-k65-client.probe.test.ts` and `e2e/zz-k65-idb.spec.ts`.
They printed the `K65COST`, `K65FAIL`, `K65STALE`, `K65HANG` and `K65IDB` lines quoted above, and all were deleted.
Logs are in `/tmp/k65/` (`static.log`, `breaks.log`, `break-*-e2e.log`, `break-*-unit.log`).
