# PERF-K99: catalog ingestion off the main thread

## Outcome

Done. The whole catalog load now runs in a module worker. That covers the fetches, the SHA-256 digests, the JSON
parse, the bundle validation, the chunked writes, the delete pass, the `meta` swap and the `castiron-data` message.
The main thread only starts the worker and takes its result. On a cold full-catalog load at 4x CPU, the catalog work
put about 3,440 ms of long tasks on the main thread before (9 tasks; the longest 1,309 ms); after, it puts
none there: no catalog fetch, digest, parse or catalog-store write runs on the page any more.

Headline (Lighthouse mobile profile at 4x CPU, full catalog, 3 runs a case, all at high server load, so report
only): the cold first load (case A-cold) went from TBT medians of 10,847 and 5,977 ms to 806 and 450 ms, and its 8 to
12 long tasks of 290 to 1,517 ms in `open-*.js` are gone. LCP did not get worse (1,116 and 998 ms before; 1,060 and
989 ms after).

Fix round (after the review): the worker now posts `ready`, sends heartbeats, and is dropped (terminated, then the
in-process fallback) after 30 s without `ready` or 60 s of silence. A worker scope without IndexedDB, SubtleCrypto
or Web Locks and a page without `BroadcastChannel` also fall back. See "Fix round" at the end.

Branch `Kav1n/perf-k99` starts at 892636f. Origin later moved to be343c4; that change is docs only, so 892636f is
both LINT_BASE and "before".

## Where the main-thread time went (step 1, profile)

How it was measured:

- A throwaway Playwright probe (`e2e/k99probe/`, deleted before the commits) loaded `/today` cold on the 892636f
  full-catalog build. It ran at 4x CPU over CDP, with service workers blocked.
- It wrapped `JSON.parse`, `TextDecoder.decode` (inputs of 100 KB or more), `SubtleCrypto.digest`, `fetch` of
  `/data/`, and the `IDBObjectStore` write and read calls. It recorded long tasks with a `PerformanceObserver` and
  waited until `meta.catalog` existed.
- Run: desktop-chromium, 22:24 UTC, load 14.9 at the start (report only).

Long tasks of the catalog load, before (4x CPU, ms):

| Start | Task | JSON parse | Digest | Decode | IDB put | Rest |
|---:|---:|---:|---:|---:|---:|---:|
| 1,508 | 1,309 | 167 | 41 | 21 | - | 1,080 |
| 2,907 | 359 | 9 | 8 | 14 | 244 (foods) | 84 |
| 3,336 | 306 | - | - | - | 305 (foods) | 1 |
| 3,730 | 296 | - | - | - | 290 (foods) | 7 |
| 4,118 | 285 | - | - | - | 284 (foods) | 1 |
| 4,459 | 275 | - | - | - | 270 (foods) | 5 |
| 4,803 | 264 | - | - | - | 259 (foods) | 5 |
| 5,127 | 139 | - | - | - | 129 (foods) | 10 |
| 5,364 | 207 | - | - | - | 154 (exercises) | 53 |

- The 1,309 ms task holds the fetch callbacks, the digests, both parses and the Zod validation of 13,390 foods and the
  exercises. Zod is the "rest": about 1,080 ms.
- Each foods `bulkPut` of 2,000 rows costs 260 to 305 ms. Structured cloning the rows into IndexedDB happens on the
  calling thread, so chunking alone cannot get a chunk under 50 ms at 4x without chunks of about 300 rows.
- On a first load the delete pass was cheap (`getAllKeys` of `catalogFoods` 0.1 ms) and the `meta` swap took about
  2 ms.
- The probe also saw 5 earlier long tasks (209, 55, 128, 70 and 95 ms) before the catalog load started. They are boot
  and first render, not the catalog, and are unchanged by this task.

## Design and why

- `apps/web/src/db/catalog.worker.ts` (new). On `{ type: 'load' }` it registers a log sink that relays each log line
  to the page as `{ type: 'log', entry }`, runs the unchanged `runCatalogLoad` with a `setTimeout(0)` pause between
  chunks (nothing paints in a worker, so no idle wait), and posts `{ type: 'done', result }`. It ignores any other
  message. The listener is installed only in a dedicated worker scope; `handleCatalogWorkerMessage` runs in-process
  for tests.
- `apps/web/src/db/catalogWorker.ts` (new, lazy). `runCatalogLoadInWorker()` starts the worker
  (`new Worker(new URL('./catalog.worker.ts', import.meta.url), { type: 'module', name: 'castiron-catalog' })`),
  posts the request, re-logs every relayed line through `log()`, resolves with the result and terminates the worker.
  It resolves null when there is no `Worker`, the worker cannot be created, the request cannot be posted, or the worker
  fails (`error`, `messageerror`) before its result. Replies are validated; malformed ones are ignored.
- `apps/web/src/db/catalogStatus.ts`. A default `loadCatalog()` (no options, which is how `main.tsx` and Diagnostics
  call it) tries the worker first. A null result or a failed client import falls back to the in-process loader, as
  before. A `failed` result from the worker is final and is not run again in-process. A load with options (the tests)
  runs in-process as before. The fallback after a worker crash is safe: a load is idempotent and runs under the lock.
- `catalog.ts` is unchanged. It already takes the `castiron-catalog` Web Lock, which workers have (Chromium, Safari
  15.4+), so a worker load and an in-process load in another tab still never overlap.

Why the result does not change:

- Same rows and the same `meta.catalog` and `meta.tableVersions` bumps: the worker runs the same `runCatalogLoad` on
  the same database (`castiron`). Dexie in the worker opens it with the same schema module, so there is no version or
  schema change.
- How the page learns of the writes: Dexie 4.4.7 relays every committed transaction's changed parts on its
  `BroadcastChannel('x-storagemutated-1')` (`dexie.mjs`, the `createBC` block). The page's Dexie receives them and
  signals its live queries, exactly as for a write in another tab. `useCatalogStatus` (`meta.catalog`) and
  `useDerived` (`meta.tableVersions`) therefore refresh. A test fails if that signal stops (below).
- The same `castiron-data` message: `bumpLocalStores` posts `{ type: 'tables', tables }` after the `meta` commit, from
  the worker. A BroadcastChannel delivers to every other context, so the search worker (the only `subscribeData` user)
  still gets it. Before, the page posted it and the page itself never received it either, since a channel does not
  deliver to its own context.
- Same failure rules: validation still runs before any write; an interrupted worker leaves the same state an
  interrupted in-process load would; the previous catalog stays usable.
- Logs: `catalog/updated`, `catalog/unchanged` and `catalog/failed` reach the page's diagnostics log through the
  relay, so `e2e/db-csp.spec.ts` (which reads `catalog/updated` with `validated >= 1`) still passes. A worker start
  failure adds `catalog/worker.failed` with `reason` `start`, `post`, `error` or `message` before the fallback.
- No visible UI change.

Placement (ARCHITECTURE §2.1): the worker file is in `db/`, not `workers/`. The `workers/` layer rule says a worker
never imports the db write path, and ESLint enforces it. The catalog loader writes only the local catalog stores and
`meta`, never a synced table, the outbox or the HLC clock, so running it in another thread changes no ordering the
sync engine relies on, and `meta` read-modify-writes stay inside IndexedDB transactions, which serialize across
connections. Keeping the worker in `db/` keeps the rule intact for `workers/`. **Proposal:** amend the §2.1 table
with "`db/catalog.worker.ts` runs `db/`'s own catalog loader in a worker"; I did not edit ARCHITECTURE.md.

Checks of the platform pieces:

- CSP: `public/_headers` has `worker-src 'self'` and `script-src 'self' 'wasm-unsafe-eval'`. The worker is a
  same-origin chunk and Zod runs `jitless`, so no change is needed. `e2e/db-csp.spec.ts` passes on both projects.
- Service worker: the precache glob already covers `**/*.js`, so `assets/catalog.worker-*.js` is in the `dist/sw.js`
  precache list without a config change. `e2e/db-sw.spec.ts` passes on both projects.
- Vite emits the worker as one self-contained chunk (the default `iife` worker format; no `import()` inside):
  213.4 KB raw, 63.4 KB gzip. It loads only when a load starts.
- check:bundle: 6.73 KB headroom (PASS). The initial `catalogStatus` chunk grew by 75 B gzip (652 → 727 B) for the
  worker-first dispatch; the client (`catalogWorker-*.js`, 0.7 KB gzip) and the worker are lazy.

## Files changed

- `apps/web/src/db/catalog.worker.ts` (new)
- `apps/web/src/db/catalogWorker.ts` (new)
- `apps/web/src/db/catalogStatus.ts`
- `apps/web/src/db/catalog.worker.test.ts` (new)
- `apps/web/src/db/catalogWorker.test.ts` (new)
- `apps/web/src/db/catalogStatus.worker.test.ts` (new)
- `apps/web/src/db/catalog.test.ts` (fix round: one test, n3)
- `docs/notes/PERF-K99.md` (this note)

Shared files: none. `vite.config.ts`, the service worker, `scripts/check-bundle.ts`, the e2e specs and the existing
catalog tests are untouched (the fix round adds one test to `catalog.test.ts`).

## Tests

- `catalog.worker.test.ts` (6): a load posts its log lines then one `done`; `unchanged` on the second load; `failed`
  and nothing written for an invalid bundle; non-load messages are ignored; **the signal test**: it listens on
  `x-storagemutated-1` and fails unless the worker's load broadcasts changes for `catalogFoods`, `catalogExercises`
  and `meta` (the page's live queries depend on exactly this); and the `castiron-data` `tables` message for both
  catalog stores.
- `catalogWorker.test.ts` (9), with a fake `Worker`: result and terminate; log relay; malformed and late messages
  ignored; null on `error`, `messageerror`, a throwing factory, a throwing `postMessage`, and no `Worker`.
- `catalogStatus.worker.test.ts` (6), with both modules mocked: worker first; no second run after a worker `failed`;
  fallback on null and on a client import failure; options run in-process; a second call joins the running load.
- Existing catalog tests are unchanged and pass: `catalog.test.ts` (20), `catalogStatus.test.tsx` (6) and
  `catalogStatus.chunk.test.ts` (1). The chunk test still sees reason `chunk`, because jsdom has no `Worker`, so the
  load falls back to the (mocked, failing) loader import.

## Before and after numbers

### Main-thread profile (step 1 probe, 4x CPU, desktop-chromium, cold, full catalog)

| | Before (892636f, load 14.9) | After (load 44.1) |
|---|---|---|
| Catalog long tasks | 9 tasks, about 3,440 ms (1,309, 359, 306, 296, 285, 275, 264, 139, 207) | none |
| Catalog fetches, digests, parses on the page | 3 fetches, 2 digests (49 ms), parses 177 ms | none |
| Catalog-store writes on the page | foods 1,780 ms, exercises 154 ms | none (`meta.catalog` written by the worker) |
| Other long tasks (boot, first render) | 209, 55, 128, 70, 95 | 217, 195, 138, 50 |

### Lighthouse, full catalog (`/today`, 3 runs a case, medians; ms)

Case A is the Lighthouse mobile profile (simulated slow 4G, 4x CPU); case B is the iPhone 15 Pro profile (slow 4G,
1x CPU). Cold is a fresh profile, so the catalog loads during the run; warm is a seeded profile with the service
worker installed.

| Case | Before 1 (load 40.3) | Before 2 (load 29.0) | After 1 (load 42.1) | After 2 (load 12.4) |
|---|---|---|---|---|
| A-cold LCP / TBT | 1,116 / 10,847 | 998 / 5,977 | 1,060 / 806 | 989 / 450 |
| A-warm LCP / TBT | 756 / 796 | 684 / 401 | 1,335 / 1,846 | 483 / 184 |
| B-cold LCP / TBT | 933 / 1,190 (2 runs) | 952 / 1,457 | 982 / 156 | 924 / 0 |
| B-warm LCP / TBT | 204 / 14 | 204 / 3 | 316 / 76 | 161 / 0 |

Long tasks over 50 ms by script (Lighthouse `long-tasks` audit, per run):

- A-cold before 1 (load 40.3): 20 listed per run (the cap), totals 10,052 to 13,093 ms. 8 to 12 of them are in
  `open-*.js` (the catalog loader and Dexie), 290 to 1,517 ms each, plus one Unattributable task of 1,489 to
  2,142 ms (likely the structured-clone and IndexedDB work). Before 2 (load 29.0) shows the same pattern: 18 to 20
  tasks a run, totals 7,018 to 9,237 ms.
- A-cold after: 8 to 12 tasks a run, totals 847 to 1,835 ms. The largest are `index-*.js` boot tasks (up to 303 ms)
  and Unattributable (up to 382 ms); the `open-*.js` tasks left are 61 to 122 ms.
- B-cold before: 11 to 13 tasks a run, 1,696 to 2,255 ms; 8 in `open-*.js` (83 to 270 ms) and one Unattributable
  of about 400 to 430 ms. After: 4 tasks a run (357 to 377 ms total) at load 42, and none at load 12.
- A-warm and B-warm load no catalog, so they show the load noise: after 1 ran at load 42 and is worse than before 1;
  after 2 at load 12 is the best of the four.

### `perf:interactions`, fixture build, desktop-chromium (p95, ms)

| Interaction | Before 1x (load 38.6) | After 1x (load 19.4) | Before 4x (load 29.6) | After 4x (load 23.3) |
|---|---:|---:|---:|---:|
| tickSet (UI) | 48 | 40 | 48 | 88 |
| tickSet (IDB persist) | 132.1 | 87.4 | 177.1 | 334.6 |
| logRecentFood | 64 | 56 | 160 | 136 |
| switchTabs | 120 | 64 | 160 | 136 |
| openAddFood | 128 | 72 | 248 | 216 |
| openNumberPad | 40 | 88 | 152 | 128 |

Both runs passed (2 tests each). The fixture catalog is tiny, so these runs check that nothing got worse rather than
measure this change; the differences track the server load (the 4x pass is informational, as in the spec).

## Commands

All from the repo root with Node 26.14.0.

Every bash session first ran the AGENTS.md environment line. Loads are the 1-minute load average on the shared
16-thread server; every perf run started above 12, so every perf number here is report only.

| Command | Result | Load at start |
|---|---|---:|
| `npx vitest run apps/web/src/db apps/web/src/workers --maxWorkers=2` (before the move) | 35 files, 533 passed | - |
| `npx vitest run` on the 6 catalog test files (after the move) | 6 files, 48 passed (rerun after the fix) | - |
| `npm run typecheck` (workspaces, root, e2e) | exit 0 (after the fix below) | - |
| `npx tsc -p e2e/tsconfig.json --noEmit` | exit 0 | - |
| `LINT_BASE=892636f npm run lint:changed` | 6 files, exit 0 | - |
| `npx prettier --check` on the changed files | clean | - |
| added lines over 120 characters (`git diff 892636f` + awk) | none | - |
| `npm run build` (full catalog) then `npm run check:bundle` | PASS, 6.73 KB headroom | - |
| 5 single E2E specs x 2 projects (list below) | all passed | 20 to 34 |
| profile probe, before / after (throwaway, 4x CPU) | done | 14.9 / 44.1 |
| `heavy.sh` Lighthouse before 1 / before 2 | done | 40.3 / 29.0 |
| `heavy.sh` Lighthouse after 1 / after 2 | done | 42.1 / 12.4 |
| `heavy.sh` `npm run perf:interactions -- --project=desktop-chromium`, before / after | 2 passed each | 38.6 / 19.4 |

The first full `npm run typecheck` failed on `catalogWorker.test.ts` (a constructor parameter property is not
allowed under `erasableSyntaxOnly`); the fake worker now assigns the field in the constructor body.

Single E2E specs, each run alone with `nice -n 10 ... --workers=1` on the after full-catalog build, on
`desktop-chromium` and `iphone-webkit`: `food-search-catalog-ready` (1 + 1 passed), `db-csp` (1 + 1), `db-liveupdate`
(1 + 1), `nutrition-search` (6 passed; 3 passed + 3 skipped by the spec's existing viewport skips) and `db-sw`
(2 + 2). `food-search-catalog-ready` routes `/data/` with `page.route`; the worker's fetches are intercepted as
well on both projects.

How the before and after builds were served: the server (`apps/server` `node.ts`) honours `STATIC_DIR`, so each side
was a frozen copy of `apps/web/dist` (892636f and this branch, full catalog and fixtures) served by the unchanged
Playwright web server. Lighthouse ran through a throwaway copy of `scripts/perf/lcp.ts` with `LH_RUNS=3` that also
recorded the `long-tasks` and `bootup-time` audits; it was deleted before the commit. The committed perf scripts,
configs and budgets are unchanged.

## Open issues

- Every perf run started above load 12 (the queue was long tonight), so all perf numbers are report only. The
  direction is clear in every run (the catalog's long tasks are gone), but the absolute values move with load.
- Lighthouse ran 3 runs a case instead of 5 to keep the queue slots short, and its `long-tasks` audit lists at most
  20 tasks, so the before A-cold task lists are cut off (TBT still counts every task).
- Before 1, B-cold run 2 returned an empty result (LCP and TBT 0); the medians above leave it out.
- ARCHITECTURE §2.1: proposal above to name `db/catalog.worker.ts` in the layer table. Not edited by me.
- The remaining cold-load long tasks are boot and first render (`index-*.js`, up to about 300 ms at 4x) and are
  outside this task. A follow-up could look at them separately.
- The fixture-build `perf:interactions` numbers do not exercise the full catalog (fixtures are tiny), so they only
  show that nothing got worse; the two runs started at different loads (38.6 and 19.4).

## Fix round (review of e547482: 1 major, 2 minor, 3 nits)

Source: `docs/notes/PERF-K99-review.md` on `Kav1n/perf-k99-review` (b3262ee), verdict FAIL. Every finding is fixed
below. `catalog.ts` is unchanged, so the load itself and the perf numbers above still hold; no perf reruns.

### The protocol after the fix

Worker to page: `ready` (once, right after the listener is attached), `heartbeat` (every 5 s while a load runs),
`log`, `done` (the result), `unavailable` (with the missing APIs) and `error` (the handler threw). The page posts one
`load`. The client handles them like this:

| Event | Client action | `catalog/worker.failed` data |
|---|---|---|
| no `ready` within `READY_TIMEOUT_MS` (30 s) | terminate, null | `reason: timeout, phase: ready` |
| `ready` | arm the watchdog | - |
| `heartbeat` or `log` after `ready` | re-arm the watchdog (a `log` is also relayed) | - |
| `heartbeat` or `log` before `ready` | no effect on the ready timeout | - |
| watchdog fires: `WATCHDOG_MS` (60 s) of silence | terminate, null | `reason: timeout, phase: load` |
| watchdog fires more than 10 s late (page suspended) | re-arm instead | - |
| `done` | terminate, resolve the result | - |
| `unavailable` | terminate, null | `reason: unavailable, missing: <APIs joined with +>` |
| `error` reply | terminate, null | `reason: crashed, error: <errorCode>` |
| `error` / `messageerror` event | terminate, null | `reason: error` / `reason: message` |
| client chunk import fails | null (in `catalogStatus.ts`) | `reason: import, error: <errorCode>` |

Every null comes after `terminate()` (the `finish()` order: clear the timer, terminate, resolve), so the in-process
fallback never runs beside a live worker: terminating ends the worker's transactions and frees its Web Lock.
`catalogStatus.ts` then runs the in-process load. A `done` with `failed` (a data or network failure) stays final.

### M1: ready handshake and bounded waits

Change:

- `catalog.worker.ts`: the install guard checks the scope class (`globalThis instanceof WorkerGlobalScope`), like
  `crypto.worker.ts`, not `importScripts` (a module worker may lack it). It attaches the listener, then posts
  `ready`. The listener's `.catch` turns a handler rejection into `{ type: 'error', error }`. While a load runs, a
  `setInterval` posts a heartbeat every `HEARTBEAT_MS` (5 s); it is cleared in `finally`.
- `catalogWorker.ts`: the ready timeout, then the watchdog, as in the table, modelled on `sync/crypto-client.ts`
  (K34).

The numbers and why:

- `READY_TIMEOUT_MS = 30_000`, the same as `crypto-client.ts`. Before `ready` the worker only has to fetch its chunk
  (63 KB gzip, usually in the service worker's precache) and compile it; 30 s covers a cold start on a slow phone on a
  slow network. In the browser proof below, `ready` came within about a second.
- `HEARTBEAT_MS = 5_000`. The beat comes from a timer in the worker, so it keeps going while the load waits on the
  network (a slow download of the 6.8 MB foods bundle) or on the `castiron-catalog` Web Lock (another tab's load).
  Those waits, however long, never trip the watchdog.
- `WATCHDOG_MS = 60_000`. Beats pause only during one synchronous step in the worker. The longest is parsing and
  validating the foods bundle, about 1.3 s at 4x CPU (the step 1 profile above). 60 s is twelve missed beats, far
  beyond that step on a slow phone. Only a worker that stopped answering (killed, wedged in a loop) is dropped.
- `WATCHDOG_LATE_MS = 10_000`. A watchdog that fires more than 10 s after it was due means the page itself was
  suspended (background tab, locked phone), and the worker with it. Dropping the worker then would kill a live load,
  so the watchdog starts a fresh 60 s window instead.
- Strict `ready`: heartbeats and log lines re-arm the watchdog only after `ready`. A worker cannot send them before
  `ready` (the listener and the `ready` post run in the same task), so anything before it cannot prove the protocol
  works.

Evidence (unit tests, `catalogWorker.test.ts`, fake timers; each asserts `terminate` before the promise settles):

- no `ready`: pending at 29,999 ms, null and terminated at 30,000 ms, `phase: ready`;
- heartbeats and log lines every 5 s with no `ready`: still dropped at 30 s;
- `ready` then silence: pending at 59,999 ms after `ready`, null at 60,000 ms, `phase: load`;
- a slow load: `ready`, then heartbeats every 5 s for 10 minutes, never terminated, then `done` resolves `updated`
  with no log line;
- log lines every 59 s keep the worker alive too;
- a late watchdog (clock moved 130 s while timers were frozen) re-arms instead of dropping;
- the fallback never runs beside a live worker: for the ready timeout, the watchdog, an `error` event and an
  `unavailable` reply, the order is `terminate` then settled, and a later `done` from the dropped worker changes
  nothing;
- `catalog.worker.test.ts`: heartbeats while a slow fetch is pending and none after `done`; a throw out of the load
  (a getter that throws) becomes an `error` reply.

The review's Break 3a (scope guard forced false) is exactly the "never posts ready" case. It cannot run in jsdom (no
worker scope), so the browser proof below covers it.

### m1: worker-scope failures are not final

Change: `missingWorkerApis(scope)` lists the missing APIs among `indexedDB`, `crypto.subtle.digest` (reported as
`crypto.subtle`) and `navigator.locks`, joined with `+` (the diagnostics sanitizer drops commas). The handler posts
`{ type: 'unavailable', missing }` before any fetch or write, and the client logs `reason: unavailable` and resolves
null, so the page runs the load in-process.

Web Locks is required on purpose. `catalog.ts` runs unlocked where `navigator.locks` is missing, which is safe in a
page that has no locks at all. A worker without locks next to a page with them could overlap another tab's locked
load, so it hands the load back to the page instead.

Evidence: `catalog.worker.test.ts` checks the missing list for each API and for all three; a scope missing each one
posts `unavailable` and writes no catalog row; a network failure (fetch rejects) still posts `done` with `failed`.
`catalogWorker.test.ts` checks the `unavailable` and `error` replies (log line, null, terminate first).

### m2: no BroadcastChannel means in-process

Change: the default path needs both `Worker` and `BroadcastChannel`; without the second it resolves null before
creating a worker, because the page would never hear the worker's writes (Dexie's `x-storagemutated-1` signal and
`castiron-data` both use it).

Evidence: `catalogWorker.test.ts` stubs `Worker` with a spy constructor and `BroadcastChannel` as undefined: null,
no worker created, nothing logged. A second test with both present creates exactly one worker with
`{ type: 'module', name: 'castiron-catalog' }`.

### Nits

- n1: a failed `import('./catalogWorker.ts')` now logs `catalog/worker.failed` with `reason: import` and the error
  code before the in-process fallback. Test: `catalogStatus.worker.test.ts`.
- n2: `isLogEntry` rejects an array `data`. Test: `parseCatalogWorkerReply` cases in `catalogWorker.test.ts`.
- n3: new `catalog.test.ts` test "writes no foods when the foods bundle is valid but the exercises bundle is not"
  (one exercise with a numeric `name`): 0 food rows and no `meta.catalog`. Under the review's Break 2 (`writeBundle`
  moved into the fetch loop of `catalog.ts`, emulated as a throwaway edit) `catalog.test.ts` plus
  `catalog.worker.test.ts` gave 2 failed, 30 passed: the new test failed with "expected 3 to be +0", and "keeps the
  previous catalog when a chunk write fails" failed because the emulation threw a different error code. `catalog.ts`
  was restored with `git checkout` and is unchanged against 892636f. `resetLog()` now runs in `afterEach` in
  `catalog.worker.test.ts` and `catalogStatus.worker.test.ts`.

### Real-browser proof

A throwaway probe (`e2e/k99fx/`, its own config and spec, service workers blocked, deleted before the commits) loaded
`/today` on the fixture build, recorded `page.on('worker')` and every `/assets/catalog*` request, and polled the
diagnostics store (the raw IndexedDB reader from `db-csp.spec.ts`) until `catalog/updated`. The in-process loader
chunk was found by content (the `catalog-*.js` chunk holding the lock name), because the read helpers
(`read/catalog.ts`) also build to a `catalog-*.js` chunk that the page loads on every path.

| Mode | Project | Result | Time to `catalog/updated` | Catalog log lines | Loader chunk requested | Load |
|---|---|---|---:|---|---|---:|
| worker | desktop-chromium | passed | 808 ms | `updated` only | no | 3.1 |
| worker | iphone-webkit | passed | 1,278 ms | `updated` only | no | 3.8 |
| no `ready` | desktop-chromium | passed | 30,660 ms | `worker.failed {timeout, ready}`, `updated` | yes | 3.2 |
| no `ready` | iphone-webkit | passed | 30,912 ms | `worker.failed {timeout, ready}`, `updated` | yes | 3.1 |

- Worker mode: one worker, `/assets/catalog.worker-Bv6MjlaB.js`, on both projects; no `worker.failed`; the loader
  chunk `catalog-BWkjgIP0.js` was never requested, so the load ran in the worker.
- No-`ready` mode: a throwaway edit made the install guard always false (the worker loads but never installs or posts
  `ready`, the review's Break 3a), then a rebuild. The client dropped the worker at 30 s, logged
  `timeout`/`ready`, requested the loader chunk and the in-process load wrote the catalog (200 foods, 142
  exercises), about 0.7 to 0.9 s after the timeout. The edit was reverted (`git diff` of `catalog.worker.ts` shows
  only the fix), and the final build has the same worker chunk hash (`Bv6MjlaB`) as the worker-mode run.

### Fix-round commands

All from the repo root, Node 26.14.0, after the AGENTS.md environment line. Load is the 1-minute average at the start.

| Command | Result | Load |
|---|---|---:|
| `npx vitest run apps/web/src/db --maxWorkers=2` | 31 files, 487 passed | 2.9 |
| `npx vitest run` on the 6 catalog files (final code) | 6 files, 66 passed | 4.7 |
| Break 2 emulation, `catalog.test.ts` + `catalog.worker.test.ts` | 2 failed, 30 passed (expected) | about 5.7 |
| `npm run typecheck` | exit 0 | 4.7 |
| `LINT_BASE=892636f npm run lint:changed` | 7 files, exit 0 | 4.7 |
| `npx prettier --check` on the changed files | clean | - |
| added lines over 120 characters (`git diff 892636f` + awk) | none | - |
| `npm run build` (fixtures) then `npm run check:bundle` | PASS, 6.70 KB headroom | 2.5 |
| browser proof, 4 probe runs (table above) | 4 passed | 3.1 to 3.8 |

Each E2E spec ran alone: `nice -n 10 timeout 900 dbus-run-session -- npx playwright test e2e/<spec> --project=<p>
--workers=1 --retries=0 --trace=off`.

| Single E2E spec (final build) | desktop-chromium / iphone-webkit | Load |
|---|---|---:|
| `db-csp.spec.ts` | 1 passed / 1 passed | 2.5 / 5.1 |
| `db-sw.spec.ts` | 2 passed / 2 passed | 3.5 / 6.4 |
| `about-diagnostics.spec.ts` | 5 passed / 5 passed | 3.6 / 6.6 |
| `food-search-catalog-ready.spec.ts` | 1 passed / 1 passed | 5.0 / 9.1 |
| `db-liveupdate.spec.ts` | 1 passed / 1 passed | 5.1 / 8.7 |

The first `lint:changed` failed on the m2 tests (`no-extraneous-class` and an unsafe constructor return in stubbed
`Worker` classes); the stubs are now plain constructor functions.

Bundle: 6.70 KB headroom, down from 6.72 KB at e547482; the initial `catalogStatus` chunk gained the `import` log
line. The client and the worker stay lazy.

Shared files: none. ARCHITECTURE §2.1 is still a proposal for the coordinator (above).

## CI fix round (batch 18 CI v1, `refs/coord/batch18` = bf267bad)

Outcome: the four failures that are mine (FD-3 on iphone-webkit and desktop-webkit, `smoke.spec.ts:129` on
iphone-webkit, FD-4 `nutrition-library-layout.spec.ts:258` on desktop-webkit) came from tests and the guard not
accounting for the catalog worker; no app bug was found and no app code changed. Branch base 892636f (the docs-only
be343c4 and later bases have the same app code); fix commits 64a0403b and a comment follow-up on top of 7c5ece8d.

Files changed: `e2e/nutrition-scan.spec.ts` (FD-3 test), `e2e/support/test.ts` (one new WebKit pattern, wired into
the guard next to K24), `e2e/console-guard.spec.ts` (two self-tests), this note. `smoke.spec.ts` is unchanged.

### FD-3 (`nutrition-scan.spec.ts:253`): the worker read the manifest unpatched

Root cause, from the CI trace (`1-trace.network`): the catalog worker script loaded, about 134 ms later
`/data/manifest.json` answered 200 to the worker, then the bundles and `upc/2026-10-29/200.json` (200). The test's
init script patches only the page's `window.fetch`, so the worker stored the catalog meta. The scan's manifest read
then failed (`NO_CONNECTION`), `lookup.ts` fell back to `storedUpcBaseUrl()`, the shard missed and the Open Food
Facts consent dialog opened instead of "You're offline". The desktop-webkit failure is the same: worker manifest 200
about 88 ms after the worker script, `upc/2026-10-29/200.json` 200 right after Enter, consent dialog in the snapshot.

Fix (test only): the page patch stays, and a `context.route('**/data/manifest.json')` aborts with
`internetdisconnected`, which reaches the worker's request (service workers are blocked in this file). The test waits
until the route has aborted at least once before it looks up the code, so the order is settled: the catalog load
can no longer store a catalog first. The intent is unchanged: no consent dialog, no OFF request, "You're offline"
with Try again.

Proof (throwaway probe, deleted): on `/today` with service workers blocked and the same route, on desktop-chromium,
iphone-webkit and desktop-webkit (load 11.7 / 12.2 / 12.0) the route was hit exactly once (the worker is the only
manifest reader there), the catalog diagnostics logged `failed {reason: fetch}` and no `updated`, and there were no
console errors or page errors on any engine. So no allowance was added for this test. `request.frame()` did not
throw for the worker's request, so the probe could not tell frame from worker that way; the single hit plus the
`failed` line are the evidence.

### `smoke.spec.ts:129` (iphone-webkit): a cancelled worker script load

Root cause, from the CI trace: the test visits `/today` twice (light, then dark). The second `goto` started 520 ms
after the first; 37 ms later WebKit reported `Cannot load http://localhost:4926/assets/catalog.worker-Bv6MjlaB.js due
to access control checks.` as a JavaScript error (Playwright: `pageError`, name `Cannot load http`, stack at the
`new Worker()` call in `catalogWorker-DzdQ0rQH.js`). The first page's worker script request is not in the network log.
FD-4 on desktop-webkit failed on the same line with the same stack: `goto /food/library/meals/new` started, the old
page's loader chunk answered 16 ms later, the page error came 29 ms after the `goto`, and again the old page's worker
script request is not in the network log. In the same FD-4 trace an earlier worker script load that was recorded and
then "Load request cancelled" produced no error, which matches the local probes below. So the message comes from a
`new Worker()` call made after the navigation started, not from cancelling a load in flight, and it can hit any spec
that navigates soon after a page load; hence a guard-wide WebKit pattern, not a per-test change.
The client handles the failure: its `error` listener calls `preventDefault()` and falls back. This is the K24
artefact (a navigation cancels a same-origin load and WebKit words it as an access-control failure) for a worker
script instead of a `/data/` fetch.

Fix: `WEBKIT_CANCELLED_CATALOG_WORKER` in `e2e/support/test.ts`, WebKit only, page-error form only, localhost or
127.0.0.1 on any port, `/assets/catalog.worker-<hash>.js`, that exact wording, anchored at both ends. The defaults,
K24, `REVOKED_401` and `OFFLINE_FETCH` are unchanged. `console-guard.spec.ts` checks that the CI string and a
127.0.0.1 string match, and that another worker, another asset, the loader chunk, another origin, the "Fetch API
cannot load" wording, other endings, the console form and the 404 line do not. A live test throws the CI shape as a
page error: allowed on WebKit, and `test.fail()` on Chromium proves the guard still fails it there.

Local reproduction: not reproduced. 210 swept navigations on WebKit never produced the worker-script message:

| Probe | Runs | Project, load | Result |
|---|---:|---|---|
| B2: smoke-like double visit, swept waits | 30 | iphone-webkit, 11.5 | no worker message; once the K24 manifest form |
| C2: navigate 0 to 27 ms after the worker script request | 40 + 40 | iphone-webkit 15.7, desktop-webkit 23.9 | 25 cancelled loads, nothing logged |
| D: navigate 0 to 54 ms after the loader chunk request | 40 | iphone-webkit, 13.8 | 6 cancelled loads, nothing; 4 times the K24 manifest form |
| E: hold the old page's loader chunk until the next document responds, +0 to 27 ms | 30 + 30 | both WebKit, 20.4 | WebKit cancelled every held chunk, nothing |

D shows the same kind of artefact from the worker side: when the navigation cancels the worker's manifest fetch,
WebKit logs `console.error: Fetch API cannot load http://localhost:4945/data/manifest.json due to access control
checks.`, which the existing K24 pattern already allows. B2, C2 and D ran with service workers allowed, as smoke
does; A and C with them blocked, and those never logged anything. In CI the old page ran `new Worker()` in the few
milliseconds after the navigation started and before WebKit cancelled its loads; E tried to force that by holding
the loader chunk, but WebKit cancels a pending chunk as soon as the navigation starts, so the window needs CI-level
timing that the sweeps did not hit. This is the best explanation I have, not a proven one.

A worker that really fails does not match the pattern (probe C, service workers blocked, all 3 projects): a 404
script logs `console.error: Failed to load resource: the server responded with a status of 404 (Not Found)` on WebKit
and nothing on Chromium; a throwing script logs nothing. In both cases the app logged `worker.failed {reason: error}`
and then `updated` from the in-process fallback, so the fallback works. No way to tell the two apart was needed.

App-side option: none proposed. The client already calls `preventDefault()` on the worker's `error` event and falls
back; WebKit logs the line anyway, and at `new Worker()` time the page cannot know that a navigation has started.

### Audit: page-only patches and `/data/` routes the worker could bypass

- Page-only fetch patches: `nutrition-scan.spec.ts` FD-3 (fixed above) and `sync.spec.ts:295`
  (`markKeepaliveFetches`, marks keepalive `/api` fetches; the worker never calls `/api`). Not a bypass.
- `page.route` on `/data/`: only `food-search-catalog-ready.spec.ts:30` (`**/data/foods-generic.*.json`, service
  workers blocked). It can only pass if the route sees the worker's bundle request, since only the worker fetches it
  and the test awaits that request; it passed on all three projects below.
- Other `page.route`/`context.route` users target `/api`, `/assets` chunks or Open Food Facts hosts, or are
  context-wide (`support/network.ts:59`, external origins only). Not affected.
- `context.setOffline(true)` users (account-safety, nutrition-ask-ai, chunk-recover, nutrition-scan:165,
  journeys/offline, journeys/barcode-scan, sync:281, about-diagnostics, account-flows, nutrition-off, visual) are
  context-wide, not page-only patches. Whether `setOffline` covers dedicated workers on every engine was not probed.

### CI fix round commands

All from the repo root after the AGENTS.md environment line, port 4945, on the fixture build of 7c5ece8d (the fix
touches tests only). Load is the 1-minute average at the start.

| Command | Result | Load |
|---|---|---:|
| `npm run typecheck` | exit 0 | about 19 |
| `LINT_BASE=7c5ece8d npm run lint:changed` | 3 files, exit 0 | about 19 |
| `npx prettier --check` on the changed files | clean | - |

| Single E2E spec | desktop-chromium | iphone-webkit | desktop-webkit | Load |
|---|---|---|---|---:|
| `console-guard.spec.ts` | 11 passed | 11 passed | 11 passed | 18.7 to 21.1 |
| `nutrition-scan.spec.ts` | 16 passed | 15 passed, 1 skipped | 15 passed, 1 skipped | 18.9 to 21.3 |
| `smoke.spec.ts` | 9 passed | 9 passed | 9 passed | 16.2 to 19.7 |
| `food-search-catalog-ready.spec.ts` | 1 passed | 1 passed | 1 passed | 15.8 to 20.2 |
| `nutrition-library-layout.spec.ts` (FD-4) | - | - | 7 passed, 5 skipped | 29.9 |

The skipped tests are the Chromium-only screenshot and, in the layout spec, the phone widths that iphone-webkit
already covers. The layout spec ran on port 4947 while the desktop-webkit loop waited in the queue. Each spec ran
alone: `nice -n 10 timeout 900 dbus-run-session -- npx playwright test e2e/<spec> --project=<p> --workers=1
--retries=0 --trace=off`.

Repeat loops through `heavy.sh`: `timeout 2400 dbus-run-session -- npx playwright test e2e/nutrition-scan.spec.ts:253
e2e/smoke.spec.ts:129 --project=<p> --repeat-each=10 --workers=1 --retries=0 --trace=off`.

| Loop (FD-3 and smoke `:129`, 10 each) | Result | Load at start |
|---|---|---:|
| iphone-webkit | 20 passed (1.0 min) | 44.7 |
| desktop-webkit | 20 passed (38 s) | 12.6 |

Both loops started above load 12, so they are report-only by the brief; the line was long and I did not wait for a
quieter slot.

Merge-tree of the final tip: clean against `origin/Kav1n/test-races` (5c0a533b), `origin/Kav1n/perf-harness`
(1f306c1c), `origin/Kav1n/perf-k100` (3e10e2ca) and `origin/Kav1n/feat-fitness-nutrition-app` (ffac5161).

Open issues: the worker-script message was not reproduced locally, so the allowance rests on the CI trace and the
K24 precedent. If it shows up for another worker or asset, the guard will still fail, by design.
