VERDICT: PASS WITH NITS (0 blocking, 0 major, 1 minor, 3 nit)

# R2F re-check: bounded worker catalog wait and R2 review nits

Task `task_aa04507af377`. Reviewer: Claude (other model family than the author, Gemini/Neon). Reviewed
`Kav1n/r2f-catalog-wait` at `28c4f27290b8133ef4ae104c5acb8c3448fd32d6` (3 commits on `6e7c2ea`: code `4823bd2`, tests
`018f643`, notes `28c4f27`; diff `6e7c2ea...28c4f27`) on branch `Kav1n/r2f-review`. Author's note: `docs/notes/R2F.md`.
No app, test, e2e or config file was changed on this branch; the only commit is this note. Break-and-revert edits and
the temporary probe test were reverted or deleted, and `git diff` was empty at `28c4f27` before this note was written.

## Summary

R2F does what its note says. The worker-side wait is now bounded (4 s), its timer is always cleared, it never rejects,
and evicting the timed-out syncs stops later queries from stalling again; nit-1, nit-3 and nit-5 are done, and the
reasons for leaving nit-2 and nit-4 hold. All checks and the three E2E runs pass, and the new tests fail on the old code
for the right reason. The one minor finding is that the bound covers only half of the hang from R2's minor-1: when the
hung catalog re-read is the gate's own `client.refresh(['catalogFoods'])` (the loading -> ready edge), the main-thread
`refreshesDone()` wait in `client.ts` is still unbounded, so `SearchTab` stays on the skeleton exactly as before
(probe P2). The nits are a stale-snapshot overwrite when a hung read settles late (pre-existing, now documented as
intended), a per-query deadline that can make a query wait up to 4 s after the hang was already evicted, and a widened
parameter type that is not explained in the code.

## Scope (step 2)

`git diff --stat 6e7c2ea...28c4f27`: 7 files, 324 insertions, 17 deletions: `features/nutrition/search/client.ts`,
`useCatalogSearchGate.ts`, `useCatalogSearchGate.test.tsx`, `workers/search.worker.ts`, `workers/search.worker.test.ts`,
`docs/notes/R2.md`, `docs/notes/R2F.md` (new). Nothing else: no e2e, config, coordinator doc or package change.

## Findings

### minor-1. The gate's own catalog re-read can still hang `client.search` forever

- **Where:** `apps/web/src/features/nutrition/search/client.ts:104-114` (`refreshesDone()` waits for every entry in
  `refreshing`, bounded only by `dispose()`), `:152` and `:163` (`search` / `matchLines` await it before posting),
  `:177-190` (the gate's `refresh` puts the RPC promise in `refreshing`), with `apps/web/src/workers/search.worker.ts:402-413`
  (the exposed `refresh` returns `run`, which never settles when `listCatalogFoods()` hangs; the 4 s bound applies
  only to `waitForCatalogSync` at `:376-399`, not to the `refresh` RPC). Gate call:
  `useCatalogSearchGate.ts:51`.
- **Why it matters:** R2's minor-1 asked for a bound on a catalog re-read that never settles. On the loading -> ready
  edge, the gate calls `client.refresh(['catalogFoods'])` right before the search; if that read hangs, the RPC never
  answers, the client keeps the promise in `refreshing`, and every later `search` and `matchLines` in the tab parks in
  `refreshesDone()` on the main thread before it reaches the worker. The worker-side timeout never gets a chance to
  help. `client.failed` stays `false`, so `SearchTab` shows the loading skeleton with no "search unavailable" banner
  (`AddFoodPage.tsx:353-356`). Probe P2 (below) shows it: with the gate refresh hung, `client.search` is still pending
  after 20 s of fake time, while a query that meets only a `castiron-data` hang answers after 4 s. A hang triggered only
  by a `castiron-data` message (the case R2F's test covers) is fixed. Likelihood is low (the loading -> ready edge plus a
  hung IndexedDB read, for example a catalog load that resumes and commits after an iOS background resume); this is
  the same severity as R2's minor-1 and not a regression. Not reproduced on a device.
- **Suggested fix:** bound the refresh itself, not only the query wait. Either race the exposed worker `refresh` for
  `catalogFoods` against `CATALOG_SYNC_WAIT_MS` and reject on timeout (the client then resolves `false` without setting
  `failed`, the gate reverts its key and the next search retries), or race `Promise.all([...refreshing])` in
  `refreshesDone()` against the same limit. Keep K65's guarantee in mind: on a slow (not hung) read longer than the
  limit, the first answer would come from the old index; the gate's revert-and-retry on `false` covers the next search,
  and a follow-up could re-run the search when the late refresh finally succeeds.

### nit-1. A hung re-read that settles late can put an older catalog snapshot back

- **Where:** `apps/web/src/workers/search.worker.ts:462-465` (`syncCatalog` applies whatever its read returns, with no
  ordering check), documented as intended at `:371-375` ("if a slow read finishes later its `apply` still updates the
  index").
- **Why it matters:** with two re-reads in flight where the first hangs (its IndexedDB snapshot is the older one) and a
  newer release commits and is applied by the second, a late settle of the first replaces the newer rows with the older
  ones. Nothing re-reads afterwards (the gate already recorded the new release), so the index lacks the new release's
  foods until the next catalog change or a reload. Probe P1 shows it (`banana` found after the newer read, gone after
  the late older read settles). This is pre-existing (K65 and R2 apply out of order the same way; eviction does not
  change who applies), and it needs a hung read that later recovers across a release change, so it is rare.
- **Suggested fix:** number catalog syncs: `const gen = ++this.catalogSyncStarted;` before the read, and after it
  `if (gen < this.catalogSyncApplied) return; this.catalogSyncApplied = gen;` before `apply`. Then a late older read is
  dropped and the comment can say so.

### nit-2. A query that starts during the hang waits its own full 4 s, even after the hang was evicted

- **Where:** `apps/web/src/workers/search.worker.ts:376-399` (each call snapshots `current` and creates its own
  deadline; eviction by an earlier call does not wake later calls that already hold the hung promise).
- **Why it matters:** a search typed 3 s into a hang is answered at 7 s, not at 4 s (probe P3: still pending 3,999 ms
  after the first query's eviction, answered at its own 4,000 ms). The client drops superseded searches, so the user
  sees at most one 4 s wait per query typed during the window; the worst case is just under 8 s after the hang began.
  Acceptable, but the note's "subsequent queries do not stall another 4 s" holds only for queries that start after the
  eviction.
- **Suggested fix:** optional. Keep one shared deadline per batch of pending syncs (for example a promise stored next
  to the set and resolved by the first timeout), so every waiter wakes at the same time.

### nit-3. The widened parameter type of `useCatalogSearchGateFor` is not explained in the code

- **Where:** `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:34-36`
  (`Omit<CatalogStatusValue, 'resolved'> & { readonly resolved?: boolean }`).
- **Why it matters:** the type exists to keep `catalog.resolved === false` legal under
  `@typescript-eslint/no-unnecessary-boolean-literal-compare` and to accept test mocks without `resolved`; R2F.md says
  so, but the code does not, and a caller that omits `resolved` is silently treated as resolved. Harmless today (the
  only callers pass `useCatalogStatus()`), only a readability point.
- **Suggested fix:** a one-line comment on the parameter, or keep `CatalogStatusValue` and write `!catalog.resolved`
  once every mock sets the field.

### Observation (not a finding)

`src/workers/barcode.worker.test.ts` "reads a blank frame quickly and without throwing" failed once in the step 4 run
(load average about 46; the test asserts under 50 ms, `barcode.worker.test.ts:80-82`) and passed 9/9 when re-run alone.
R2F does not touch it; it is a timing assertion that is sensitive to server load.

## Answers to 3a-3c

### 3a. The bounded wait

- **Older snapshot over a newer one:** yes, it can (nit-1, probe P1): a timed-out, evicted re-read that settles late
  applies its older rows over the newer ones at `search.worker.ts:462-465`. Eviction only removes the promise from
  `pendingCatalogSyncs` (`:392`); it does not cancel or order the apply. Pre-existing, rare, and simple to guard.
- **A query after a timeout:** answers at once from the current in-memory index (`:390-393` returns, then `engine.search`
  / `engine.matchLines` at `:612-620`); pinned by R2F's test (`search.worker.test.ts:614-616`, "the next query answers
  immediately"). Queries that started during the window still wait their own limit (nit-2).
- **Gate state afterwards:** for a hang that came from `castiron-data` only, the gate's own refresh settled normally,
  so its key is right and nothing needs to recover; if the read later succeeds it applies (subject to nit-1). The
  timed-out promise is gone from the worker set, so there are no stuck waiters there. For a hang in the gate's own
  refresh, the client never sees the RPC settle, so the key is never reverted and the client's `refreshing` set keeps
  the promise: the client does not recover (minor-1). `CatalogStatusValue.status` comes from `meta.catalog` and the
  loader, not from the worker, so the banner and status are unaffected either way.
- **Is 4 s right for an iPhone resume?** Reasonable: about 3x the slowest measured full catalog read (0.2-1.3 s,
  `docs/notes/K65-review.md` / R2F.md decisions), and below the point where a user gives up. Not measured on a real
  iPhone (the WebKit project here runs on the server), so mark it unverified; a slow read longer than 4 s degrades only
  `matchLines` and `castiron-data`-only cases to the old index, because a gate refresh is still awaited on the main
  thread (the other side of minor-1).
- **Timer always cleared, no unhandled rejection:** yes. `clearTimeout(timer)` runs in `finally` (`:396-398`) on both
  the done and the timeout paths; the early return at `:377` creates no timer. `deadline` only resolves; the raced
  `Promise.all(current)` holds promises made with `.catch(() => undefined)` (`:406`), so it never rejects. Probe P3
  ends with `vi.getTimerCount() === 0`. The losing `Promise.all(...).then` reaction stays attached to a hung promise
  only for calls made before the eviction, so nothing grows after it.

### 3b. The new tests

Both new tests fail on the old code for the right reason and pass on `28c4f27` (tallies below). The minor-1 test fails
at `search.worker.test.ts:609` because the search has not answered at the 4 s mark, which is the behaviour the fix
adds; removing only the eviction (`:392`) is caught too, at the "next query answers immediately" step. Probe 3 fails at
`useCatalogSearchGate.test.tsx:285` with 3 refreshes instead of 2 when the compare in the revert is dropped, which is
the guard R2's review found untested; probe 1 fails when the revert is removed entirely. R2F's minor-1 test exercises
a `castiron-data`-style refresh started directly on the engine, so it does not cover the gate path in minor-1.

### 3c. nit-1, nit-3, nit-5 done; nit-2 and nit-4 reasons

- **nit-1 (done):** both comments now say the signal wakes only calls in the refresh wait, not calls in `ready()` or a
  remote RPC, and that `dispose()` is test-only (`client.ts:88-90`, `:193-195`). Accurate.
- **nit-3 (done):** `catalog.resolved === false` (`useCatalogSearchGate.ts:39`); the misleading clause is gone. The
  parameter type was widened to satisfy a lint rule (nit-3 above).
- **nit-5 (done):** probes 1 and 3 are now tests (`useCatalogSearchGate.test.tsx:164-241`, `:243-298`), both with real
  break-and-revert power; `docs/notes/R2.md:3-4` says the ID R2 was reused; the citation is now `:64-66`, which matches
  `useCatalogSearchGate.ts:63-66`; the `matchLines` sentence (`R2.md:94-96`) now says the wait covers only messages
  that reached the worker first.
- **nit-2 (left):** the reason holds. The retained closures are only created by searches issued while a gate refresh is
  in flight (a once-per-release edge), so the growth is a handful of closures per tab. R2F.md's wording ("the shared
  client is only disposed in tests") is the cause of the retention rather than a reason it is harmless, but the
  conclusion (negligible) is right.
- **nit-4 (left):** the reason holds: it needs two gated screens open with disagreeing live queries during the same
  render, and costs at most extra idempotent re-reads, never a missed one (R2 probe 2).

## Break-and-revert (step 4)

Each break was a one-place edit of `28c4f27`, run with
`npx vitest run --maxWorkers=2 <the test file of the edited module>`, then restored with `git checkout -- <file>`.
The script ran under `heavy.sh timeout 1200` from 00:13:22 to 00:15:43 UTC. After the script, `git diff` was empty at
`28c4f27`, and a separate run of the two files passed 29/29 (23 worker, 6 gate).

| Break | Where | Result on the break |
| --- | --- | --- |
| minor-1: the deadline never fires (replaced by a promise that never settles, as at `6e7c2ea`) | `search.worker.ts:376-399` | **caught**: R2F's minor-1 test fails at `search.worker.test.ts:609` ("expected false to be true": the search has not answered at 4 s) |
| minor-1b: eviction removed (timer fires, nothing leaves the set) | `search.worker.ts:392` | **caught**: the same test fails at the "next query answers immediately" step |
| probe 3: the compare in the gate's revert dropped (always revert) | `useCatalogSearchGate.ts:63-66` | **caught**: `useCatalogSearchGate.test.tsx:285` "expected 2 times, got 3" |
| probe 1: the revert removed entirely | `useCatalogSearchGate.ts:63-66` | **caught**: 3 tests fail (K65 r-2 test at `:123`, probe 1 at `:232`, probe 3), "expected 2 times, got 1" |

Tally: **4 of 4 breaks caught**, every one for the reason the test names.

## Probe tests (temporary, deleted)

`apps/web/src/workers/zz-r2f.probe.test.ts`: the helper header of `search.worker.test.ts` (lines 1-190) plus three
tests, run with `npx vitest run --maxWorkers=2`, then deleted (source kept outside the repo). **3/3 passed**, which
confirms:

- **P1:** a hung re-read is evicted by a 10 ms wait; a newer release (`Banana`) commits and a second re-read applies it
  (`banana` total 1); the hung read then settles with its older snapshot and `banana` total becomes 0 (nit-1).
- **P2:** `createSearchClient` over `createSearchApi(engine)` with a hanging `listCatalogFoods`: after
  `client.refresh(['catalogFoods'])` (what the gate does), `client.search` is still pending after
  `5 x CATALOG_SYNC_WAIT_MS` of fake time; a direct worker-API search that meets only the hung sync answers after
  `CATALOG_SYNC_WAIT_MS` (minor-1).
- **P3:** a search started 3 s into a hang is still pending 3,999 ms after the first search's eviction and answers at
  its own 4 s; no timers are left (nit-2, 3a timers).

## Commands and results

Every bash session ran `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false;
export NPM_CONFIG_AUDIT=false; export E2E_PORT=4970`.

| Command | Result |
| --- | --- |
| `git switch -c Kav1n/r2f-review 28c4f27290b8133ef4ae104c5acb8c3448fd32d6` | HEAD `28c4f27`, tree clean |
| `git diff --stat 6e7c2ea...28c4f27` | 7 files, 324+/17-, only the files listed in the brief |
| `nice -n 10 npm run build` | PASS |
| `npx prettier --check` (7 changed files) | PASS, "All matched files use Prettier code style!" |
| `npm run typecheck` | PASS (exit 0) |
| `LINT_BASE=6e7c2ea npm run lint:changed` | PASS, 5 changed source files, exit 0 |
| `nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/features/nutrition/search apps/web/src/workers` (load 45.97) | 85/86, 6 of 7 files: the one failure is `barcode.worker.test.ts` "reads a blank frame quickly" (50 ms timing assertion, not touched by R2F); every search and search-worker test passed |
| `nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/workers/barcode.worker.test.ts` (load 43.81) | PASS 9/9 |
| `npm run check:bundle` | PASS, 14.35 KB headroom under 200 KB (185.65 KB initial route, matches R2F.md) |
| Probe tests P1-P3 | 3/3 passed (behaviour confirmed) |
| `heavy.sh timeout 1200 bash r2f-break-revert.sh` | 4 of 4 breaks caught, every file restored |
| `nice -n 10 npx vitest run --maxWorkers=2 useCatalogSearchGate.test.tsx search.worker.test.ts` (after restore, load 51.89) | PASS 29/29 (6 + 23) |

E2E (each spec alone, `nice -n 10 timeout 900 npx playwright test <spec> --project=<p> --workers=1 --retries=0
--trace=off`, against the one production build):

| Spec | Project | Result | Load average before -> after |
| --- | --- | --- | --- |
| `e2e/food-search-catalog-ready.spec.ts` | desktop-chromium | **1 passed** (9.6 s) | 46.36 49.37 41.68 -> 46.20 49.24 41.72 |
| `e2e/food-search-catalog-ready.spec.ts` | iphone-webkit | **1 passed** (8.7 s) | 46.20 49.24 41.72 -> 43.95 48.60 41.63 |
| `e2e/nutrition-search.spec.ts` | desktop-chromium | **6 passed** (1.0 m) | 43.95 48.60 41.63 -> 50.98 49.55 42.42 |

The load came from other projects' runs on the server. The `test-results/` folder these runs created was deleted;
`playwright-report/` is git-ignored and was overwritten.
