# SYNC-LOAD: sync stopped after a connection drop while its code loaded; two unsteady tests

Branch `Kav1n/sync-load` from `0b6204cf`. Commits: `b28bda9d` (app), `32e0718b` (sync test), `a670af90` (FD-9 test).

## 1. App fault

### Cause (reproduced)
A probe on the base build failed one chunk, restored the network, and imported again:

| What failed | Chromium | WebKit (iPhone and desktop) |
|---|---|---|
| the chunk named by `import()` | fetched again | fetched again |
| a chunk it imports **statically** | fetched again | **stays failed for the page's life**, also with `?query` |
| a `fetch` or `modulepreload` link first | no lasting effect | no lasting effect |

So when the engine chunk arrived and the connection dropped before `transport`, `statusShare` and so on did, the
existing retries (`retryLoadLater`) could never succeed on WebKit.

### Who can meet it
- **First visit, before the service worker controls the page:** yes. Sync chunks come from the network then. Signing up
  or in on a new browser or a newly installed app is such a visit. Control came 1.6 to 1.9 s after load on loopback; the
  precache is about 4.9 MB, so it takes longer on a real network.
- **A page the worker controls:** no. Offline, the engine imported from the precache on all three projects.
- **Right after an update, and the installed app after its first launch:** no, by the design of prompt-mode updates (the
  new worker precaches everything before it takes over). Reasoned from `sw.ts`, not tested.

### Fix
- `importDepsFirst` (`sync/shared.ts`) imports a sync chunk's static dependencies with one `import()` each, leaves first,
  files of one level in parallel, then the chunk. A failure is then always of a chunk named by `import()`.
- `syncChunkDeps` (`vite.config.ts`) fills in the lists at build time, leaving out initial-route chunks. It covers the
  lifecycle, engine and account chunks.
- If the engine fails to load a second time while the browser says it is online, the status shows "Sync could not load.
  Close Castiron and open it again." Retries go on.
- No change to the sync protocol, encryption or data format.

### Forced test
`sync.spec.ts`, "the engine loads after the connection drops on its code, without a reload": it cuts `transport` and
`logical-keys`, restores the connection without a reload, and checks that the outbox drains and that a new second device
receives exactly the two records. On the `0b6204cf` build it fails on iPhone WebKit and desktop WebKit (outbox stays 1
after 90 s) and passes on Chromium, which refetches (`forced-base.log`).

## 2. `sync.spec.ts` "two devices converge" (test fault)
- Both engines now finish loading before the offline/online toggle (`engineLoaded`).
- After sign-up and sign-in the test waits for the push and for no API request in flight before `page.goto`
  (`settleSync`). That this was the cancelled push is inferred: the offline phase's route aborts are worded differently,
  and the gate's traces no longer exist.

## 3. `nutrition-off.spec.ts` FD-9 (test fault)
The note's suspicion was right. The new Add Food page counts the catalog as loading until its `meta.catalog` live query
answers. An answer after the 120 ms search debounce discards the first search and re-runs it on a timer the paused clock
never fires. Holding the `meta` store until after `runFor(1000)` reproduced it on the first try on all three projects:
results missing (Chromium) and the banner stuck (WebKit). Not an app fault: with a running clock the search re-runs
120 ms later. The test now waits for the banner to go before typing, stepping the clock while it waits (the answer needs
a tick). My first version, without the steps, failed every time.

## Figures
| | Base `0b6204cf` | This branch |
|---|---|---|
| Initial route, gzip | 186.08 KB | 186.23 KB (**+0.15 KB**, budget 0.3) |

App start: the sync step runs at idle after first render (`app/boot.ts`), and the initial route grows only by the 0.15 KB.
No start-time measurement was run.

## Checks
On `a670af90`, one fresh build; browser runs with `--retries=0` (the config's default).

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| `test:scripts` | pass |
| All unit tests (`--maxWorkers=2`) | 360 files, 5289 passed, 3 skipped |
| `build`, `check:bundle`, `perf:chunks` | pass, 13.77 KB gzip headroom |
| Sync specs and journeys, account, sign-out, security wipe/CSP, chunk, service-worker specs, `nutrition-off`, three projects | 185 passed, 4 skipped |
| Forced test, 3 per project | 9 of 9 |
| "two devices converge", iPhone WebKit, alone | 40 of 40 |
| FD-9 throttle test, iPhone WebKit, alone | 40 of 40 |

The full browser suite was not run.

## Unproven and left open
- No real iPhone or real flaky network: the drop is a Playwright route abort in Playwright's WebKit.
- A chunk the engine shares with the screens (`schema-zod`, for example) can still be left failed by a screen's own
  static import. The screen shows its error too; sync then shows the message above, and a reload fixes it. No test forces
  this against the real build (the message has a unit test).
- If the **lifecycle** chunk fails that way there is no message (`start.ts` is in the initial route; not added).
- The account chunk uses the same loader; no browser test cuts it.
- How long a signed-in start takes to begin syncing was not measured; the levels should cost about the same round trips
  as the browser's own discovery.
- Elsewhere in the app, lazy screens have the same WebKit rule (K36, K57). Not touched.

## Logs
`.shots/sync-load/` (ignored): `probe-*`, `forced-base*`, `forced-fix*`, `converge40*`, `fd9-*`, `gate-*`. Keep until a
different worker has checked them.
