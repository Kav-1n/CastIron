# SYNC-LOAD: sync stopped after a connection drop while its code loaded; two unsteady tests

Branch `Kav1n/sync-load` from `0b6204cf`. Commits: `b28bda9d` (app), `32e0718b` (sync test), `a670af90` (FD-9 test); fix round 1 is listed below.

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
- `importDepsFirst` (`sync/shared.ts`) preloads (`modulepreload`) a sync chunk and everything it imports, all at once.
  Only when all have arrived does it `import()` them, level by level, leaves first. A failed preload leaves nothing
  behind, so the retry works.
- `syncChunkDeps` (`vite.config.ts`) fills in the lists at build time, leaving out initial-route chunks, for the
  lifecycle, engine and account chunks. `check:bundle` fails if a placeholder is left or a list is missing.
- While the engine has failed to load, the persisted status is not restored: the status reads "Retrying sync" (or
  "Offline"). After three failures and at least 10 s, with the browser online, it shows "Sync could not load. Close
  Castiron and open it again." and keeps it until the engine loads. Then the persisted status returns once. Retries go on.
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

## Fix round 1 (review `Kav1n/sync-load-review`)

| Finding | Fix | Commit |
|---|---|---|
| 1. The message flapped with "Synced" | no restore while the engine has failed; unit test records every change over 4 retries with a seeded row and notices from another tab | `a4a9419c` |
| 3. Message too early | third failure and 10 s | `1744cb1a` |
| 2. First sync 160 ms slower | preload all at once, then import | `b9fa9730`, test `45ec5e42` |
| 4. Fix could stop working silently | `check:bundle` check; placeholder pattern takes capitals, digits, hyphens | `d9031c3a` |

A long outage makes two announcements, not one: "Retrying sync" when the first load fails (the badge must leave
"Synced" at once) and later the message. Neither repeats.

With the plugin turned off, `check:bundle` fails with 7 lines (`check-bundle-plugin-off.log`).

A probe on all three projects (`probe-preload.log`): a failed preload can be retried, preloading a chunk whose
dependency is cut does not poison it, and an already loaded file still fires `load`.

**A test the fix broke:** `account-flows` ACCOUNT-SHIFT held the `lifecycle` chunk with a route. WebKit can answer the
preload from its memory cache with no routed request (3 of 33 held loads; base 0 of 32), so the hold was skipped and
the test failed once in the gate. A fresh page per size did not help. It now holds the preload link itself; with an
added 3 s pause the hold still stood on all three projects, and it passed 16 of 16 on iPhone WebKit.

### Speed
Signed-in start, service worker blocked, delay added by a proxy inside the test so the server's cache headers apply.
"Cache off" routes every request, as the review did. Median of 7 starts; the table gives the median of 3 alternating
rounds, base `0b6204cf` to this branch, in ms (`speed.log`, `zz-speed.spec.ts`).

| Browser | Cache | Delay | First sync | App start |
|---|---|---|---|---|
| Chromium | warm | 0 | 341 → 346 | +0 |
| Chromium | warm | 150 | 859 → 850 | -2 |
| Chromium | off | 0 | 495 → 474 | +3 |
| Chromium | off | 150 | 2787 → 2166 | -15 |
| iPhone WebKit | warm | 0 | 474 → 491 | +0 |
| iPhone WebKit | warm | 150 | 908 → 940 | -18 |
| iPhone WebKit | off | 0 | 763 → 632 | +17 |
| iPhone WebKit | off | 150 | 3079 → 2288 | -266 (bimodal in both builds) |

Every case is within 50 ms of base. Each sync file was downloaded once during sign-up with an empty cache.

## Figures
| | Base `0b6204cf` | This branch |
|---|---|---|
| Initial route, gzip | 186.08 KB | 186.34 KB (**+0.26 KB**, budget 0.3) |

The room left under the 0.3 KB budget is small.

## Checks
On `45ec5e42`, one fresh build; browser runs with `--retries=0`.

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint`, `test:scripts` | pass |
| All unit tests (`--maxWorkers=2`) | 360 files, 5290 passed, 3 skipped |
| `build`, `check:bundle`, `perf:chunks` | pass |
| Sync specs and journeys, account, sign-out, security wipe/CSP, chunk, service-worker specs, `nutrition-off`, three projects | 185 passed, 4 skipped |
| Forced test, 3 per project | 9 of 9 |
| "two devices converge", iPhone WebKit, alone, on `bf3bfa2c` (comments only since `45ec5e42`) | 40 of 40 |

The first run of this gate (`gate-*-first*`) had two failures: ACCOUNT-SHIFT (above) and one unit test in
`StrengthDetail.test.tsx`, untouched by this branch, which passed 11 of 11 alone and in the second full run.

The FD-9 test was last run 40 times before this round (40 of 40); it does not touch sync code. The full browser suite
was not run.

## Unproven and left open
- No real iPhone or real flaky network: the drop is a Playwright route abort in Playwright's WebKit.
- A chunk the engine shares with the screens (`schema-zod`, for example) can still be left failed by a screen's own
  static import. The screen shows its error too; sync then shows the message above, and a reload fixes it. No test forces
  this against the real build (the message has unit tests).
- A tab whose engine cannot load keeps its own "Retrying" or message even while another tab syncs.
- If the **lifecycle** chunk fails that way there is no message (`start.ts` is in the initial route; not added).
- The account chunk uses the same loader; no browser test cuts it.
- Speed was measured on a loopback server with an added delay, not on a real network or iPhone.
- Elsewhere in the app, lazy screens have the same WebKit rule (K36, K57). Not touched.

## Logs
`.shots/sync-load/` (ignored): `probe-*`, `forced-base*`, `forced-fix*`, `converge40*`, `fd9-*`, `gate-*`, and this round's in `fix1/`. Keep until a
different worker has checked them.
