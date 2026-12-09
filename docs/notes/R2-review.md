VERDICT: PASS WITH NITS (0 blocking, 0 major, 1 minor, 5 nit)

# R2 review: K65 follow-ups for the nutrition search gate and the search worker

Task `task_a7c313c84af4`. Reviewer: Claude (other model family than the author, Gemini/Neon). Reviewed
`Kav1n/r2-search-gate` at `5ddac4348ec6f42b755fc71f88a2cea58973aa2e` (diff `74b230e...5ddac43`) on branch
`Kav1n/r2-review`. Sources: `docs/notes/K65.md:195-198`, `docs/notes/K65-review.md:63-114`,
`docs/notes/K65-recheck.md:87-90`, `docs/notes/R2.md`. No app, test, e2e or config file was changed on this branch;
the only commit is this note. Break-and-revert edits and the temporary probe test were reverted or deleted, and
`git diff` was empty at `5ddac43` before this note was written.

## Summary

All six items are implemented as the note describes, and K65's guarantee holds: `e2e/food-search-catalog-ready.spec.ts`
passes on desktop-chromium and iphone-webkit, and the unit tests for the gate, the client, the worker, `RowSearch` and
the new `ItemPicker` test pass. The compare-and-revert in the gate is sound under overlapping transitions and under
concurrent mounts sharing the client (checked with six extra probe tests, below). The one minor finding is that the
new worker-side wait (`n-5`) has no bound: a catalog re-read that never settles now blocks every search and
`matchLines` in the worker, where before they answered from the index in memory. The nits are a residual hang in the
test-only `dispose()` path, a small retained-closure growth in `refreshesDone()`, an unneeded `Object.is`, redundant
refreshes when two mounts' live queries disagree for one render, and note accuracy.

## Scope (step 2)

`git diff --stat 74b230ee7c58015b10e770bc704bab47a45ddb74...5ddac43`: 19 files, 716 insertions, 64 deletions:
`db/catalogStatus.ts` (+test), `features/nutrition/search/useCatalogSearchGate.ts` (+test, new),
`features/nutrition/search/client.ts` (+test), `workers/search.worker.ts` (+test), `features/nutrition/add/AddFoodPage.tsx`,
the mock updates in `AddFoodPage.test.tsx`, `AddFoodPage.library.test.tsx`, `AddFoodPage.offChunk.test.tsx`,
`MultiAddPanel.createFood.test.tsx`, `RowSearch.test.tsx`, `ask-ai/test/support.tsx`,
`checkLabel.integration.test.tsx`, `usage.test.ts`, the new `library/ItemPicker.test.tsx`, and `docs/notes/R2.md`.
Confirmed: no `e2e/`, `playwright.config.ts`, `e2e/support/test.ts`, console guard, coordinator doc, `package.json` or
`package-lock.json` change.

## Findings

### minor-1. The worker-side catalog wait (`n-5`) is unbounded

- **Where:** `apps/web/src/workers/search.worker.ts:370-374` (`waitForCatalogSync` loops until the set is empty),
  `:377-389` (every `catalogFoods` refresh, including each `castiron-data` message from `:615-617`, is tracked),
  `:588-595` (exposed `search` / `matchLines` await it with no timeout).
- **Why it matters:** before R2 a worker query answered at once from the index in memory, even if a background re-read
  was stuck. Now, if `listCatalogFoods()` never settles (an IndexedDB request that hangs after an iOS background resume
  is a known WebKit failure class; a rejection is fine, it is caught at `:381`), every later `search` and `matchLines`
  in that worker hangs for the life of the tab. The UI does not degrade: `SearchTab` keeps the loading skeleton
  (`AddFoodPage.tsx:353-356`) because `client.failed` stays `false`, so no "search unavailable" banner appears;
  Multi-add and Ask AI Review wait forever in `resolveLines` (`MultiAddPanel.tsx:88-90`). The client-side
  `refreshesDone()` wait had the same shape before R2 but only for the gate's own refresh; R2 extends it to every
  `castiron-data` catalog message. Not reproduced on a device (no hang injected in a browser); the unit-level behaviour
  is clear from the code.
- **Suggested fix:** bound the wait, for example race `Promise.all([...pendingCatalogSyncs])` against a 3-5 s timer in
  `waitForCatalogSync` (clear the timer when the syncs settle) and answer from the current index on timeout; the gate
  already re-asks on the next search.

### nit-1. `r-3` wakes only calls parked in `refreshesDone()`

- **Where:** `apps/web/src/features/nutrition/search/client.ts:150` and `:161` (`await client.ready()` before the
  signal is consulted), `:131-132` (the remote call itself is raced only against `current.failure`).
- **Why it matters:** a `search` or `matchLines` that is waiting in `ready()` (worker `init`) or inside the remote call
  when `dispose()` runs still never settles: `worker.terminate()` fires no `error` event, so `current.failure` never
  rejects. Probe test 5 below confirms it (the search is still pending 200 ms after `dispose()`). The note's sentence
  "calls already awaiting a stuck worker's refresh settle immediately" is accurate; the broader claim that `dispose()`
  wakes parked calls is not. Impact is test-only: `dispose()` is called only by `setSearchClientForTests`
  (`client.ts:213-216`).
- **Suggested fix:** race the work in `guarded` (and the `ready()` await) against the captured `disposed` signal too,
  or narrow the JSDoc at `client.ts:88-89` and `:192-193` to the refresh wait.

### nit-2. `refreshesDone()` leaves one reaction on the long-lived `disposed` promise per wait

- **Where:** `apps/web/src/features/nutrition/search/client.ts:104-109`.
- **Why it matters:** each loop iteration with a refresh in flight attaches `signal.then(...)` to `disposed`, which in
  production is never resolved (the shared client is never disposed), so those small closures are retained for the
  tab's life. Growth is tiny (only searches issued while a gate refresh is in flight, the only `client.refresh` caller)
  but unbounded in principle.
- **Suggested fix:** resolve a per-call promise from a listener set that `dispose()` drains and the call removes when
  it finishes, or skip the race when `refreshing` is empty (already the case) and accept it with a comment.

### nit-3. `Object.is(catalog.resolved, false)` is equivalent to `catalog.resolved === false`

- **Where:** `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:35-36`.
- **Why it matters:** `Object.is` differs from `===` only for `NaN` and `±0`; for a boolean (or an `undefined` from a
  legacy mock that omits the field) both give the same answer, so the comment's reason does not hold and readers may
  look for a subtlety that is not there. `resolved` is a required field (`db/catalogStatus.ts:30-31`), and every mock in
  the diff sets it. A plain `!catalog.resolved` would also be correct for typed callers, but would turn an untyped
  mock without the field into "unresolved", so `=== false` is the right plain form.
- **Suggested fix:** `catalog.resolved === false` and drop the clause about legacy mocks.

### nit-4. Two mounts whose live queries disagree for one render refresh redundantly

- **Where:** `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:45-53` with each mount's own
  `meta.catalog` live query (`AddFoodPage.tsx:246`, `RowSearch.tsx:46`, `ItemPicker.tsx:77`).
- **Why it matters:** the shared `WeakMap` stores one key per client, so a mount still rendering the old status flips the
  key back: probe test 2 shows three 13.6k-row re-reads (`null -> r1`, `r1 -> null`, `null -> r1`) for one
  `loading -> ready` transition when mount B searches once before its live query catches up. It is never a missed
  refresh (any mismatch triggers one), only extra work, and needs two gated screens open at once with a search in the
  same window. A related harmless case: after `dispose()` and reconnect, the stale entry for that client can cause one
  redundant refresh, because the new worker's `init` already read the current catalog.
- **Suggested fix:** optional. Only refresh when the new key is a ready release (ignore a ready -> loading flip-back for
  a client that already synced a release), or feed all gated screens from one catalog-status context.

### nit-5. Note accuracy and test gaps

- `docs/notes/R2.md:90-92` says one-shot `matchLines` callers "therefore wait for the worker's `castiron-data` catalog
  re-read". They wait only if the message has reached the worker before the query; a `matchLines` posted between the
  commit and the worker hearing `castiron-data` still answers from the old index. `n-5` narrows the window rather than
  closing it.
- The caller table cites `useCatalogSearchGate.ts:60`; the call is at `:61-62`.
- `docs/notes/R2.md` was the Phase 1 MyFitnessPal research hand-off; the new note is prepended and the old text kept at
  `:161-178`. Nothing is lost, but a `docs/notes/R2-search-gate.md` (or a heading that says the task ID was reused)
  would keep the two tasks apart.
- No unit test covers two mounts sharing one client or overlapping transitions; probes 1-3 below show both are
  correct today. Removing the `searchedUnderByClient.get(client) === key` guard at `useCatalogSearchGate.ts:49`
  leaves all branch tests green (break-and-revert row r-2b); probe 3 catches it. Add probes 1 and 3 to
  `useCatalogSearchGate.test.tsx` as regression tests.

## Answers to 3a-3f

### 3a. `r-1`: module-level `WeakMap<SearchClient, string | null>`

- Map and update: `useCatalogSearchGate.ts:31`, `:45-46`. The revert happens in the `.then` at `:48-52`.
- **Can one mount record the key while that refresh fails or is superseded, so another mount skips a refresh it needs?**
  Mount A records `r1` and starts the refresh; mount B under `r1` sees `last === key` and skips, but its search still
  waits for A's refresh through `refreshesDone()` (`client.ts:151`, `:185-188`), so it does not overtake it. If the
  refresh fails, the revert to `null` runs in the microtask after the refresh settles, before any later search (searches
  start from a debounce timer, a macrotask), and B's next search refreshes again (probe 1: refresh count 1 -> 2 after
  the failure, 2 -> 2 after success). B's in-flight search answers from the old index, exactly like A's own; neither
  re-asks until the next search. That matches the `r-2` contract ("the next search retries") and is the single-mount
  behaviour, not a regression. Supersession is covered in 3b.
- **Client replaced:** `setSearchClientForTests` installs a new object, which has no entry (`last === undefined`, no
  refresh), and its `init` reads the current catalog, which is correct; the old entry is garbage-collected with the old
  client. `dispose()` on the same object keeps its entry while the next connection rebuilds from scratch, which at worst
  causes one redundant refresh (nit-4), never a missed one.

### 3b. `r-2`: `refresh()` resolves `Promise<boolean>`; compare-and-revert

- `client.ts:176-183`: a worker rejection becomes `false` inside the `run` callback, so `guarded` (`:127-137`) does not
  catch it and `failed` stays `false` (m-1, `docs/notes/K65-recheck.md:9-20`). A dead worker still loses the race to
  `current.failure`, sets `failed = true` and resolves `false`. Pinned by `client.test.ts` "is not marked failed when a
  re-read the worker rejects" and `useCatalogSearchGate.test.tsx:115`.
- **Overlap:** the revert writes `last` only if the map still holds this transition's `key` (`:49`). A superseded
  failure (map already moved on) is ignored; the latest failure reverts (probe 3: R1 `null -> r1` fails after R2
  `r1 -> r2` started: no revert, no extra refresh; R2 fails: revert, next search refreshes). The revert always moves the
  map away from the failed key, so it can only cause an extra refresh, never skip one; the ABA case (`r1 -> null -> r1`)
  reverts to the last value written, which is the key the index last synced for, so skipping there is correct.
- **Failed for good:** `connect()` returns `null` when `failed` (`:116`), so `refresh` resolves `false` at once without
  touching a worker; the gate reverts and the next search calls `refresh` once more. That is one no-op call per search,
  not a storm (probe 4: five searches, five `refresh` calls, factory called once). `SearchTab` shows the
  "search unavailable" banner in that state (`AddFoodPage.tsx:279-281`, `:347`).

### 3c. `r-3`: per-connection `disposed` signal

- `client.ts:90-113`, `:191-199`. `dispose()` resolves the current signal and installs a fresh one (`resetDisposed`).
  `refreshesDone()` captures the signal at entry (`:104`).
- **Call started after `dispose()` before the next connection:** it captures the fresh signal and its `ready()`
  reconnects (`connect()`, `:115-125`), so it neither uses a stale signal nor hangs; a later `dispose()` wakes it
  (probe 6). **Call on the new connection:** same fresh signal; correct.
- **Timers and listeners:** no timers are created. Each wait iteration leaves one reaction on `disposed` until the next
  `dispose()` (nit-2). A call parked in `ready()` or in the remote call at `dispose()` still hangs (nit-1, probe 5).
- **UI:** `search()` returning `null` is the existing "superseded" value; `SearchTab` ignores it (`AddFoodPage.tsx:276-277`)
  and keeps its current view, as do `RowSearch` and `ItemPicker`, so no "no match" row and no toast. `matchLines()`
  returning all `null` would render every line as unmatched in Multi-add (`MultiAddPanel.tsx:92-96`), the same as the
  existing failed-worker fallback (`client.ts:165`); since `dispose()` is reachable only from tests, no user can hit it.

### 3d. `n-4`: `resolved` on `CatalogStatusValue`

- `catalogStatus.ts:30-31`, `:96-106`: `resolved` is `false` only while `useLiveQuery` returns `undefined`.
- **Caller table re-checked** (`git grep useCatalogStatus\|catalogStatusOf` outside tests): `AddFoodPage.tsx:246`,
  `useCatalogSearchGate.ts:62` (used by `RowSearch.tsx:46` and `ItemPicker.tsx:77`), `usage.ts:154`,
  `anchorExercises.ts:16`, `training/data.ts:276,304`, `ExercisesPage.tsx:59`, `gyms.ts:85`, `AddExerciseSheet.tsx:67`,
  `WorkoutLoggerPage.tsx:186`; `catalogStatusOf` is called only by `useCatalogStatus` (`catalogStatus.ts:112`) and
  tests. All non-gate callers read `.status` only, which is unchanged. The table is complete; one line number is off
  (nit-5).
- **unresolved -> loading -> ready:** unresolved records nothing (`:44`); `loading` records `null` with no refresh
  (`last === undefined`); `ready` sees `null -> r1` and refreshes once. No miss, no extra. **unresolved -> ready:**
  `undefined -> r1`, no refresh, which is right because the catalog was already stored when the worker's `init` read it
  (`useCatalogSearchGate.test.tsx:132-156`). A remount whose client already holds `null` from a loading-time search goes
  unresolved -> ready and still refreshes once (`null -> r1`), so `r-1` and `n-4` compose correctly.
- **`Object.is`:** not needed; `=== false` is equivalent (nit-3).

### 3e. `n-5`: `pendingCatalogSyncs` and `waitForCatalogSync()`

- `search.worker.ts:364-401`, `:584-598`. A rejected sync cannot block or reject the wait: the tracked promise is
  `run.catch(() => undefined)` (`:381`) and is removed in `finally` (`:383-385`); pinned by the test "does not reject exposed
  queries when an in-flight catalog refresh fails". **A sync that never settles blocks forever** (minor-1). `init` is
  not tracked, so a hung `init` only blocks as before (the client already waits on `ready()`).
- **During the 0.2-1.3 s re-read:** typed searches now wait for it instead of answering from the old index. The UI shows
  the loading skeleton for a new query (`AddFoodPage.tsx:353-356`), or keeps the previous answer for the same query
  until the fresh one arrives, which is sensible. The catalog loader posts one `castiron-data` message after commit
  (`db/catalog.ts:15`), so the wait is one re-read (two concurrent ones when the gate also refreshes), not one per chunk.
- **Double wait:** the client's `refreshesDone()` (`client.ts:151`, `:162`) waits for the gate's refresh before posting;
  the worker then waits for any catalog syncs, which include that same refresh. Both waits are FIFO on the same
  promises, so answers keep their order, and the client's token check (`:152`, `:158`) still drops superseded searches
  before and after the worker call. Keeping both is correct: the client-side wait saves posting a query that will be
  superseded, and orders explicit non-catalog refreshes.

### 3f. `r-4`: one live query in `SearchTab`; `ItemPicker.test.tsx`

- `AddFoodPage.tsx:246-248`: `SearchTab` calls `useCatalogStatus()` once and passes it to `useCatalogSearchGateFor`;
  `git grep` finds no other `useCatalogStatus` or `useCatalogSearchGate` in `AddFoodPage.tsx`. `RowSearch` and
  `ItemPicker` keep their own subscription through `useCatalogSearchGate()` (one each), as intended.
- `ItemPicker.test.tsx:87-112` renders the picker with a `loading` status, types `chicken`, sees the "no results" copy,
  switches the mocked status to `ready` and re-renders with nothing typed, then asserts the candidate button and the call
  order `['search chicken', 'refresh', 'search chicken']`. The fake's index fills only through `refresh`, so it really
  exercises `loading -> ready`.

## Break-and-revert (step 4)

One script (`break-revert.sh`, kept outside the repo) ran under
`/home/kav1nraavii/orca/shared/heavy.sh timeout 1200` (queued 23:09:50, ran 23:32:04-23:33:16 UTC). Each case edits
one file, runs the named test file with `npx vitest run --maxWorkers=2`, restores the file with `git checkout`, and runs
it again. The restored counts were confirmed by one more run of the three files at `5ddac43` (`37/37`: 4 + 11 + 22).

| Fix undone | Test file | Broken | Restored |
| --- | --- | --- | --- |
| `r-1`: per-mount `useRef(new WeakMap())` instead of the module map | `useCatalogSearchGate.test.tsx` | **FAIL** 1 failed / 3 passed: "remembers the last catalog key per SearchClient across unmount and remount (K65 r-1)", `expected "vi.fn()" to be called 1 times, but got 0 times` | 4/4 pass |
| `r-2`: revert disabled (`&& Math.random() > 2`) | `useCatalogSearchGate.test.tsx` | **FAIL** 1 failed / 3 passed: "retries catalog refresh on the next search ... (K65 r-2)", `expected ... 2 times, but got 1 times` | 4/4 pass |
| `r-2b`: compare dropped (revert on any `false`) | `useCatalogSearchGate.test.tsx` | **passes 4/4** (no test covers overlap); against probe 3: **FAIL** 1 failed / 5 passed, `expected ... 2 times, but got 3 times` | 4/4 pass; probe 6/6 |
| `n-4`: `resolved` ignored | `useCatalogSearchGate.test.tsx` | **FAIL** 1 failed / 3 passed: "treats unresolved catalog status as no key yet ... (K65 n-4)", `expected "vi.fn()" to not be called at all, but actually been called 1 times` | 4/4 pass |
| `n-5`: both `await engine.waitForCatalogSync()` removed | `search.worker.test.ts` | **FAIL** 1 failed / 21 passed: "waits for an in-flight worker catalog refresh before answering exposed search and matchLines (K65 n-5)", `expected true to be false` | 22/22 pass |
| `r-3`: `resetDisposed()` removed from `dispose()` | `client.test.ts` (`--testTimeout=2000`) | **FAIL** 1 failed / 10 passed: "wakes calls already parked on an unsettled refresh when dispose() runs ... (K65 r-3)" (timeout) | 11/11 pass |

Tally: 5 of 5 fixes named in the note are caught by their test when undone and pass when restored, matching the
note's table. The `r-2` compare-and-revert guard is not caught by the branch's tests (r-2b), only by probe 3 (nit-5).
After the runs `git status` showed only this untracked note and `git diff` was empty at `5ddac43`.

## Probe tests (temporary, deleted)

`apps/web/src/features/nutrition/search/zz-r2review.probe.test.tsx` (copied in, run, deleted; source kept outside the
repo): `npx vitest run --maxWorkers=2 <probe>`: **6/6 passed**, which confirms the behaviour described above:

1. two concurrent mounts sharing one client: B relies on A's in-flight refresh; after it fails, B's next search
   refreshes (1 -> 2); after success, no more;
2. two mounts with disagreeing live queries: three refreshes for one transition (nit-4);
3. overlapping transitions: superseded failure ignored, latest failure reverted;
4. worker failed for good: five searches give five no-op `refresh` calls, one factory call;
5. a search parked in `ready()` at `dispose()` is still pending 200 ms later (nit-1);
6. a call after `dispose()` reconnects with the fresh signal and the next `dispose()` wakes it (`null`).

## Commands and results

Every bash session ran `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false;
export NPM_CONFIG_AUDIT=false; export E2E_PORT=4970`.

| Command | Result |
| --- | --- |
| `git switch -c Kav1n/r2-review 5ddac4348ec6f42b755fc71f88a2cea58973aa2e` | HEAD `5ddac43`, tree clean |
| `git diff --stat 74b230e...5ddac43` | 19 files, 716+/64-; no e2e, config, coordinator-doc or package change |
| `nice -n 10 npm run build` | PASS |
| `npx prettier --check` (18 changed source files) | PASS, "All matched files use Prettier code style!" |
| `npm run typecheck` | PASS (exit 0) |
| `LINT_BASE=74b230ee7c58015b10e770bc704bab47a45ddb74 npm run lint:changed` | PASS, 18 files, exit 0 |
| `nice -n 10 npx vitest run --maxWorkers=2` on `db/catalogStatus`, `nutrition/{search,add,library,ask-ai}`, `nutrition/usage.test.ts`, `workers/search.worker.test.ts`, `nutrition/checkLabel.integration.test.tsx` | PASS, **436/436** tests (60 s; load 11.62 at start) |
| `npm run check:bundle` | PASS, 14.35 KB headroom under 200 KB, i.e. **185.65 KB** initial route (matches the note) |
| Probe tests (above) | 6/6 passed |
| `heavy.sh timeout 1200 bash break-revert.sh` | see break-and-revert table (5/5 caught; r-2b not caught by branch tests) |
| r-2b against the probe file (one run) | 1 failed / 5 passed (probe 3), restored |
| `npx vitest run --maxWorkers=2` on the gate, client and worker tests at `5ddac43` | 37/37 |

E2E (each spec alone, `nice -n 10 timeout ... npx playwright test <spec> --project=<p> --workers=1 --retries=0
--trace=off`, against the one production build):

| Spec | Project | Result | Load average before -> after |
| --- | --- | --- | --- |
| `e2e/food-search-catalog-ready.spec.ts` | desktop-chromium | **1 passed** (3.5 s) | 19.07 15.35 18.57 -> 18.66 15.32 18.54 |
| `e2e/food-search-catalog-ready.spec.ts` | iphone-webkit | **1 passed** (5.1 s) | 18.77 15.40 18.55 -> 19.17 15.60 18.58 |
| `e2e/nutrition-search.spec.ts` | desktop-chromium | **6 passed** (23.7 s) | 19.17 15.60 18.58 -> 20.32 16.19 18.70 |
| `e2e/nutrition-ask-ai.spec.ts` | desktop-chromium | **17 passed** (1.4 m) | 20.37 16.27 18.71 -> 31.83 20.74 20.06 |

The load came from other projects' runs on the server. The `test-results/` folder these runs created was deleted;
`playwright-report/` already existed (git-ignored) and was overwritten by the runs.
