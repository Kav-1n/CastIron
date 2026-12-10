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
- `docs/notes/PERF-K99.md` (this note)

Shared files: none. `vite.config.ts`, the service worker, `scripts/check-bundle.ts`, the e2e specs and the existing
catalog tests are untouched.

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
