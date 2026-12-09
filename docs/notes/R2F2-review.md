VERDICT: PASS WITH NITS (0 blocking, 0 major, 0 minor, 4 nit)

# R2F2 re-check: bounded gate refresh, ordered catalog syncs and the load-aware barcode bound

Task `task_3e8519f3ec41`. Reviewer: Claude (other model family than the author, Gemini/Neon). Reviewed
`Kav1n/r2f2-refresh-bound` at `a14b3a05cec448c3faf5311cccb451a41fc31cd7` (3 commits on `d09bed8`: code `29838fa`,
tests `2ee62e0`, note `a14b3a0`; diff `d09bed8...a14b3a0`) on branch `Kav1n/r2f2-review`. Author's note:
`docs/notes/R2F2.md`. No app, test, e2e or config file was changed on this branch; the only commit is this note. The
break-and-revert edits and the temporary probe test were reverted or deleted, and `git diff` was empty at `a14b3a0`
before this note was written.

## Summary

R2F2 fixes R2F's minor-1. When the gate's own `client.refresh(['catalogFoods'])` read hangs, the client now resolves
`false` at 4 s without setting `failed`. The gate then reverts its key, the waiting search answers from the in-memory
index, and the next search retries. I checked the full path with the real client, the real gate and the real worker
API (probes Q1 and Q3). The generation counter fixes nit-1 in both directions (author's test and probe Q4), and nit-3
is done. All checks and the three E2E runs pass, and the three break-and-revert proofs fail when undone and pass when
restored. I found no blocking, major or minor problems. The four nits:

- While a read keeps hanging, every search waits the full 4 s again and starts one more hung read.
- The note's "no second 4 s wait" relies on the worker's timer firing before the client's, which the in-process
  tests guarantee and Comlink does not.
- `dispose()` can leave an in-flight refresh promise unsettled.
- The barcode bound only applies its strict 50 ms limit on a quiet host, and its switch is documented only in
  R2F2.md.

None of these needs another fix round.

## Scope (step 2)

`git diff --stat d09bed8...a14b3a0`: 8 files, 396 insertions, 17 deletions. The changed files are
`features/nutrition/search/client.ts`, `client.test.ts`, `useCatalogSearchGate.ts`, `useCatalogSearchGate.test.tsx`,
`workers/search.worker.ts`, `search.worker.test.ts`, `barcode.worker.test.ts` and `docs/notes/R2F2.md` (new).
Nothing else changed: no e2e, config, package or coordinator doc file.

## Findings

### nit-1. While the read keeps hanging, every search pays the full 4 s again and leaves one more hung read

- **Where:** `useCatalogSearchGate.ts:51-56` (a `false` result reverts the key to `last`, so the next `prepare` sees
  `last !== key` and refreshes again), `client.ts:159` and `:179-210` (each such refresh goes into `refreshing`, and
  the search waits up to `REFRESH_WAIT_MS` for it), and `search.worker.ts:425-437` / `:410-422` (each retry starts a
  new `listCatalogFoods()` read; on timeout it is evicted from the set, but the read itself stays pending).
- **Why it matters:** if IndexedDB stays wedged (the case minor-1 is about), each search typed afterwards answers
  after 4.0 s from the old index, not only the first one. Probe Q1: three searches in a row answered at exactly 4,000
  ms each, and three hung reads were started. Nothing loops on its own and no tracked set grows: `refreshing`, the
  client timers and `pendingCatalogSyncs` all ended empty, with no timers left. So the cost is bounded by how often
  the user searches, but each search costs 4 s plus one more read queued behind the wedged one. This is far better
  than R2F, where the tab hung for good, and it needs a persistent hang, so it is a nit.
- **Suggested fix:** let only the first search after a hang pay the wait. One option: the worker remembers a
  timed-out catalog sync that is still unsettled, and while one exists `boundCatalogRefresh` rejects a new catalog
  refresh at once instead of starting another read. The late read still applies when it settles (nit-1 ordering
  keeps that safe), and the reverted key makes the next search refresh once more. Another option: back off in the
  client, for example by not adding a catalog refresh to `refreshing` while an earlier one for the same table timed
  out less than N seconds ago.

### nit-2. "No second 4 s wait" depends on which of two equal 4 s timers fires first

- **Where:** `client.ts:191-199` (client timer, `REFRESH_WAIT_MS = 4_000`), `search.worker.ts:410-422` (worker timer,
  `CATALOG_SYNC_WAIT_MS = 4_000`), `search.worker.ts:380-403` (a search that reaches the worker before the eviction
  takes a snapshot of the hung sync and waits its own 4 s, as in R2F nit-2). The claim is made in `R2F2.md:25-26` and
  `:94-96`, and in the JSDoc of `boundCatalogRefresh` (`search.worker.ts:405-409`).
- **Why it matters:** in the in-process tests, `remote.refresh()` runs, and so starts the worker timer, before the
  client creates its own timer, so the worker evicts first. Through Comlink the order flips. The client starts its
  timer when it posts the message, and the worker starts its timer only when it handles the message, so the client
  resolves `false` first. The search it releases can then reach the worker before the worker's timer fires. This
  happens when the refresh message waited longer in the worker's queue than the search message does, for example
  because the worker was busy with an earlier search or apply. Probe Q2, with the refresh delivered 5 ms late and the
  search 1 ms late: the first search answered at 8,001 ms. Probe Q2b, with the same 1 ms delay both ways: 4,001 ms.
  The worst case stays bounded (about 8 s, the R2F nit-2 figure that R2F2.md accepts), but the note's guarantee does
  not hold in general.
- **Suggested fix:** make the client's bound a backstop, not an equal: for example worker 4 s and client 4.5 s (or
  worker 3.5 s and client 4 s), so the worker rejects and evicts before the client gives up. Alternatively, reword the
  note and the JSDoc to "usually".

### nit-3. `dispose()` clears a pending refresh timer without settling its promise

- **Where:** `client.ts:216-217` clears the timers in `refreshTimers`, but the `timeout` promise from `:191-198` is
  then never resolved.
- **Why it matters:** if the worker RPC also never answers (a terminated worker), a `client.refresh()` in flight at
  `dispose()` never settles, so the gate's `.then` never runs. Probe Q5: `undefined` after 12 s of fake time. This
  matches the documented limit ("calls parked inside a remote RPC are not woken"; `dispose()` is test-only), so it is
  a nit.
- **Suggested fix:** keep each timeout's `resolve` next to its timer and call `resolve(false)` in `dispose()`.

### nit-4. The barcode bound is strict only on a quiet host, and its switch is documented only in R2F2.md

- **Where:** `barcode.worker.test.ts:11-54` (copy of the `e2e/support/perf-budget.ts` rule) and `:125-133` (use).
  The switch is `E2E_PERF_MODE`, parsed at `:17-24`, and it is documented for this test only in `R2F2.md:14` and
  `:47-50`. `docs/notes/K54.md:11` and the K54 row of `docs/KNOWN_ISSUES.md:58` document the variable for the e2e
  budgets only.
- **Why it matters:** see 3c. On this server the load is about 6 per core, so CI always checks against the 250 ms
  sanity bound, and a slowdown from about 5 ms to 200 ms would pass. The 50 ms check runs only on a quiet host or with
  `E2E_PERF_MODE=strict`. On Windows, `os.loadavg()` returns zeros, so auto mode is always strict and the K54-style
  flake can come back on a busy Windows laptop (`E2E_PERF_MODE=relaxed` is the way out). The rule is also a second
  copy of `perf-budget.ts` that can drift from it.
- **Suggested fix:** add a header comment in the test that names `E2E_PERF_MODE` and points to K54, and list the
  test in the K54 note when the coordinator next touches it. Optionally, move the mode and load rule into a small
  shared module that both `e2e/support/perf-budget.ts` and the unit test import.

## Answers to 3a-3d

### 3a. minor-1: recovery, retry bounds, late answers, timers

- **Does the gate recover?** Yes.
  - On timeout, `client.refresh` resolves `false` (`client.ts:191-199`) and `failed` stays `false`. The guard at
    `useCatalogSearchGate.ts:53-55` then reverts the key to `last`.
  - The search parked in `refreshesDone()` (`client.ts:111-121`, `:159`) wakes, because the settled refresh leaves
    `refreshing` (`:203-209`). It answers from the current index, so `SearchTab` leaves the skeleton.
  - The next `prepare` sees `last !== key` and refreshes again (`:51-52`). The author's gate test
    (`useCatalogSearchGate.test.tsx:299-354`) pins this, and probe Q3 shows it with the real worker API: after the
    late success, the next search makes exactly one more refresh and finds the new food.
- **What bounds the retries?**
  - Retries happen only per search: one `prepare` per search effect, one refresh per `prepare`, and no timer loop
    (probe Q1: three searches, three reads).
  - No tracked list grows. `refreshing` and `refreshTimers` lose each entry on settle (`client.ts:192-194`,
    `:203-209`), and `pendingCatalogSyncs` evicts on timeout (`search.worker.ts:415`). Probe Q1 ended with
    `pendingCatalogSyncs.size === 0` and `vi.getTimerCount() === 0`.
  - What does grow is the number of hung reads: one per search while the hang lasts, each holding its own small
    closures and its `catalogSyncByRun` entry (WeakMap, kept alive by the hung `run`). See nit-1.
- **Late worker answer after the client gave up:**
  - It is handled safely. The client's `work` maps both outcomes to booleans (`client.ts:187-190`), so a late
    rejection or success only settles a promise that lost the race, and nothing reads that result.
  - A late successful read still applies in the worker when no newer sync has applied (`search.worker.ts:486-493`).
    Probe Q3 found the new release's food right after the late read settled.
  - A late rejected read applies nothing and raises no unhandled rejection: Vitest fails a run on unhandled
    rejections, and Q3 passed. `client.failed` stayed `false`.
  - The key stays reverted, so the next search re-reads once more, which costs one redundant read.
- **Timers:**
  - Client: cleared on settle by `settled.finally` (`client.ts:203-207`) and on timeout by the timer itself (`:193`).
    `dispose()` clears them (`:216-217`, but see nit-3).
  - Worker: `boundCatalogRefresh` clears its timer in `finally` (`search.worker.ts:419-421`) on both paths.
  - Rejections: the rejecting `timeout` promise is always inside `Promise.race`, so it is handled. The race result
    goes back to the caller (Comlink, or `work`'s `() => false`).
  - The author's three new tests and probes Q1 and Q3 end with zero timers.

### 3b. nit-1: generation ordering

- **The newest sync wins even when it settles first:** `gen` is taken when `syncCatalog` starts, after
  `runRefresh` has awaited `initialized` (`search.worker.ts:439-445`, `:487`). The newest sync sets
  `catalogSyncApplied = gen`, and an older one that settles later fails `gen < catalogSyncApplied` and is dropped
  (`:490`). The author's test (`search.worker.test.ts:661-695`) pins this.
- **The newest sync fails or times out:** an older successful read still applies, because the failed newest read
  never set `catalogSyncApplied` (probe Q4: the newest read rejects, the older read settles later with the new rows,
  and `banana` is found). If the newest read hangs, an older read that settles applies as well. The index is then as
  fresh as that older snapshot until the next refresh. For a gate refresh the reverted key gives that retry on the
  next search; for a `castiron-data` refresh, it comes with the next data message.
- Ordering follows read start, which matches IndexedDB snapshot order, because a later readonly transaction sees
  every write committed before it.

### 3c. The barcode bound

- **On an idle machine:** yes. At a load of at most 1.5 per core, auto mode is strict and keeps the original 50 ms
  (`barcode.worker.test.ts:39-50`). Above that it allows 250 ms (5 x). The load is the larger of the 1-minute load
  before and after the decode, divided by `availableParallelism()` (`:26-29`, `:39`, `:125-130`). The failure
  message names the time, the limit, the mode and the load per core (`:131-133`).
- **The switches:** `E2E_PERF_MODE=strict` always applies 50 ms, `E2E_PERF_MODE=relaxed` always applies 250 ms, and
  unset or `auto` uses the load rule. Any other value throws (`:17-24`). This is the same variable and the same rule
  as K54's `e2e/support/perf-budget.ts` (`docs/notes/K54.md:11`). For this test it is documented only in
  `R2F2.md:14` and `:47-50` (nit-4).
- **Windows:** `os.loadavg()` returns `[0, 0, 0]`, so the load per core is 0 and auto mode is always strict (50 ms),
  however busy the laptop is. That is the old behaviour, so the flake can return there; `E2E_PERF_MODE=relaxed` works
  around it. On this server (about 6 per core) auto mode is always relaxed.

### 3d. Break-and-revert

I repeated the author's three proofs, one at a time. Each break was a one-place edit of `a14b3a0`, run with
`npx vitest run --maxWorkers=2 --testTimeout=5000 <test files of the edited module>` and then restored with
`git checkout -- <file>`. The script ran under `heavy.sh timeout 1200` from 01:00:38 to 01:01:13 UTC. Before the
breaks, the baseline passed: client + gate 19/19 and worker 25/25. After the script, `git status` was empty and HEAD
was `a14b3a0`.

| Break | Edit | Result on the break | Restored |
| --- | --- | --- | --- |
| minor-1a: client bound removed | `client.ts:199` `return Promise.race([work, timeout])` -> `return work` | **caught**, 2 failed / 17 passed: both P2 tests time out (`client.test.ts:223`, `useCatalogSearchGate.test.tsx:299`), because the hung refresh never settles | 19/19 |
| minor-1b: worker bound removed | `search.worker.ts:641` -> `return run` | **caught**, 1 failed / 24 passed: `search.worker.test.ts:626` (bounds exposed `api.refresh`) times out | 25/25 |
| nit-1: generation guard removed | `search.worker.ts:490` deleted | **caught**, 1 failed / 24 passed: `search.worker.test.ts:694` "expected +0 to be 1" (the late older snapshot wiped `banana`) | 25/25 |

Tally: **3 of 3 breaks caught**, and every restored run passed. These match the author's table (2 failed / 17 passed,
1 failed, 1 failed / 24 passed). Each test fails for the reason it names. The two minor-1 tests fail by timing out
rather than at an assertion, because the awaited promise is the one the removed bound would have settled. A clearer
failure would assert `refreshResult` before awaiting, but the timeout is an unambiguous signal, so this is not a
finding.

## Probe tests (temporary, deleted)

`apps/web/src/workers/zz-r2f2.probe.test.tsx` combined the helper header of `search.worker.test.ts` (lines 1-190)
with six tests that drive the real `createSearchClient`, the real `useCatalogSearchGateFor` (via `renderHook`) and the
real `createSearchApi(new FoodSearchEngine(...))`, with fake timers. Some tests delayed the RPCs to simulate
`postMessage` latency. It ran with `nice -n 10 npx vitest run --maxWorkers=2` (load 56.77) and was then deleted; the
source is kept outside the repo. **6/6 passed**, which confirms:

- **Q1:** with the read hung for good, three searches after the loading -> ready edge answered at 4,000, 4,000 and
  4,000 ms with the right hit. 3 hung reads, `failed` false, `pendingCatalogSyncs` empty, 0 timers (3a, nit-1).
- **Q2 / Q2b:** with the refresh delivered 5 ms late and the search 1 ms late, the first search answered at 8,001
  ms. With 1 ms both ways it answered at 4,001 ms (nit-2).
- **Q3:**
  - The search answered at 4,000 ms with the old index.
  - The held read then settled with a newer release, and `banana` was found.
  - The next search made exactly one more refresh.
  - A second held read rejecting late left `failed` false, caused no unhandled rejection and left 0 timers (3a).
- **Q4:** the newest read rejected and the older read settled later: the older rows applied (3b).
- **Q5:** `dispose()` while a raw `refresh` RPC hangs: the `client.refresh` promise was still unsettled after 12 s
  (nit-3).

## Commands and results

Every bash session ran `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false;
export NPM_CONFIG_AUDIT=false; export E2E_PORT=4970`.

| Command | Result |
| --- | --- |
| `git switch -c Kav1n/r2f2-review a14b3a05cec448c3faf5311cccb451a41fc31cd7` | HEAD `a14b3a0`, tree clean |
| `git diff --stat d09bed8...a14b3a0` | 8 files, 396+/17-, only the files listed in the brief |
| `nice -n 10 npm run build` (load 56.76) | PASS |
| `npx prettier --check` (8 changed files) | PASS, "All matched files use Prettier code style!" |
| `npm run typecheck` | PASS (exit 0) |
| `LINT_BASE=d09bed8 npm run lint:changed` | PASS, 7 changed files, exit 0 |
| `nice -n 10 npx vitest run --maxWorkers=2 src/features/nutrition/search src/workers` (in `apps/web`, load 55.12) | PASS, 7 files, 90/90 (search.worker 25, crypto.worker 24, gate 7, crypto.security 6, client 12, barcode 9, perf 7); barcode passed in auto (relaxed) mode at this load |
| `npm run check:bundle` | PASS, 14.35 KB headroom under 200 KB (185.65 KB initial route, matches R2F2.md) |
| Probe tests Q1-Q5 | 6/6 passed (behaviour confirmed) |
| `heavy.sh timeout 1200 bash r2f2-break-revert.sh` (01:00:38-01:01:13 UTC) | 3 of 3 breaks caught, every file restored, tree at `a14b3a0` |

E2E: each spec ran alone with `nice -n 10 timeout 900 npx playwright test <spec> --project=<p> --workers=1
--retries=0 --trace=off` against the one production build.

| Spec | Project | Result | Load average before -> after |
| --- | --- | --- | --- |
| `e2e/food-search-catalog-ready.spec.ts` | desktop-chromium | **1 passed** (13.2 s) | 56.05 54.77 51.87 -> 58.60 55.42 52.14 |
| `e2e/food-search-catalog-ready.spec.ts` | iphone-webkit | **1 passed** (14.2 s) | 58.60 55.42 52.14 -> 55.37 54.91 52.05 |
| `e2e/nutrition-search.spec.ts` | desktop-chromium | **6 passed** (32.4 s) | 55.37 54.91 52.05 -> 50.66 53.80 51.78 |

The load came from other projects' runs on the server. The `test-results/` folder these runs created was deleted;
`playwright-report/` is git-ignored and was overwritten.
