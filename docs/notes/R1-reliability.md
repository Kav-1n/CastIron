# R1: reliability follow-ups

Branch `Kav1n/r1-reliability`, base `9e90642`. Worker: Claude Opus. This note is named `R1-reliability.md`
because `docs/notes/R1.md` already holds the R1 Caliber research note.

## Outcome

- **Part A (K44):** a lazy chunk whose download is cut by a passing network drop is imported once more by itself
  when the unload grace ends and the browser says it is online. The card renders with no error boundary and no
  console error. While the browser is offline at the end of the grace, the failure counts at once. A real failure
  still shows "Try again" after the one automatic retry. In WebKit this fixes cuts of a card's own chunk, but not
  cuts of a shared dependency (see Open issues). `sync.spec.ts` therefore no longer toggles the network while a
  chunk is downloading.
- **Part B:** the K67 nits n-1, n-2 and n-3 are done. K64 is deterministic (20/20 in a loop). Q1 R3-N1, K66 and K59
  are done.
- **Part C:** `ChunkCardBoundary.componentDidCatch` logs `{ widget, error: errorCode(error) }`.
- **Found in verification:** `retryableLazy` could keep re-importing a failed chunk every grace period and never
  show "Try again" (NU-1 on Chromium, 2 of 10 runs under load). This was older code, not K44's. The failed
  lazy is now swapped only after the failure has committed (see "Second fix").
- Bundle: 185.82 KB gzip, up 0.19 KB from 185.63 KB (budget 200 KB).

## Part A: K44, a chunk cut by a network drop

### Cause

Batch 14 failed at `sync.spec.ts:330` on iphone-webkit with
`TypeError: Importing a module script failed. (index-*.js:7)` on device B. `goOnline()` toggles
`context.setOffline(true)` and then back to force a reconnect. When that toggle happens while device B is still
downloading a lazy card chunk, the download fails. `quietChunk` (from K57) only held failures while the page was
unloading. Otherwise it rejected when the grace ended, so the card showed its error card and the console guard saw
the error.

A diagnostic probe found a second, WebKit-only cause. Going offline cuts the cards' own chunks and also their
shared dependencies (`Card-*`, `status`, `nutritionDaily`, `common` and others). After the device is back online,
WebKit re-requests a root chunk on a new `import()`. It never requests a failed dependency again: WebKit keeps a
failed module fetch in its module map for the life of the document. A card whose dependency was cut fails again,
and only a reload helps. Chromium fetches failed modules again and recovers fully. This is the open spec question
[whatwg/html#6768](https://github.com/whatwg/html/issues/6768) ("Failed dynamic import should not always be
cached").

### Change and why

- `apps/web/src/lib/quietLazy.ts`: `quietChunk` now runs `attempt(retried)`. After a failure it waits the grace as
  before. Then:
  - if the page is leaving, it holds the failure. This is unchanged.
  - if this was the first attempt and `navigator.onLine` is true, it imports once more and settles with that
    result.
  - otherwise it rejects, and the card shows its error and "Try again".

  `retryableLazy` and the K57 M2 `resetKey` are unchanged, so "Try again" and a route change still retry. The
  ESLint ban on a plain `lazy` stays.
- **Offline decision (b).** If `navigator.onLine` is false when the grace ends, the failure counts at once, with no
  retry. Reasons:
  - The skeleton is bounded.
  - A chunk that is not cached cannot load offline anyway.
  - "Try again" and the route-change reset heal it once the device is back online.

  `page.route` aborts leave `onLine` true. So the existing blocked-chunk tests get one retry, which is blocked too,
  and then the error card. Time to error for a chunk that stays blocked is now two graces plus the retry, about
  3 s, instead of one grace.
- **Part C** is in `ChunkCardBoundary.tsx`. `errorCode` keeps the log free of messages and URLs, as in the other
  `log` calls.
- **`e2e/sync.spec.ts`.** The task allowed this change if the app fix cannot cover the case. `goOffline()` starts
  tracking in-flight `/assets/*.js` requests. `goOnline()` waits (up to 30 s) until none is in flight before it
  toggles. The doc comment explains the WebKit module map. The reconnect still happens, and what the test checks
  is unchanged.
- **Unit tests:**
  - `quietLazy.test.tsx` covers four cases. A cut download is re-imported, with no boundary, no `console.error`,
    and two loads. The retry fails and the failure surfaces after its own grace, with no third import. Offline
    rejects after one grace with one load. A `pagehide` during the retry grace holds the failure, and
    `pageshow persisted` then rejects it.
  - `lazyChunk.test.tsx` covers the re-imported module and the offline case.
  - `chunkGuard.tsx` (`expectSurfacedAfterGrace`) now checks for no boundary after the first grace and the
    boundary after the second, with 2 import failures.
  - `TodayPage.test.tsx` and `AddFoodPage.offChunk.test.tsx` now expect the extra grace and the extra load.
- **New `e2e/chunk-recover.spec.ts`** (service workers blocked, allowed errors limited to the resource lines the
  cut produces):
  - "a card chunk cut" aborts every NutritionCard chunk request for 1 s after the first. It expects the card,
    no "Try again", and at least 2 requests.
  - "the network drops and comes back" sets the context offline for 1 s at the first NutritionCard request. It
    expects the card, then no "Try again" now and again 3.5 s later, after any failed re-import would have
    surfaced. It is skipped on WebKit, with a comment, because of the module-map limit.

  The existing chunk E2E (chunk-unload, muscle-map, nutrition-today NU-1, shell B8) still test the error card; see
  Runs.

### Probe tallies (break and revert)

The old code is `quietLazy.ts` from `9e90642` (build `index-D7M9dul5.js`). The fixed builds are
`index-DE6MclqH.js`, then `index-CExqMNgS.js` after the lint fix in `online()`.

| Check                                        | Old code                                             | Fixed                                 |
| -------------------------------------------- | ---------------------------------------------------- | ------------------------------------- |
| chunk-recover, Chromium, repeat 5 (heavy.sh) | **10/10 fail** (both tests, 5 each; Try again shown) | 10/10 pass (round 1), see Runs        |
| chunk-recover "cut", WebKit, single          | pass (does not reproduce, see below)                 | pass                                  |
| Probe B, 1 s offline toggle, Chromium        | fail (6 x Try again)                                 | pass (card, no Try again, 2 requests) |
| Probe B, 1 s offline toggle, WebKit          | fail with the K44 signature                          | fail (dependency cut, module map)     |
| Probe A, abort only the first request        | pass on both (timing dependent)                      | pass on both                          |

On old code in WebKit, the "cut" test passes because WebKit often sends the request that the import waits for
after the 1 s window (its first request is a modulepreload or an early prefetch). So the break-and-revert signal
for the app fix comes from Chromium. For WebKit, the K44 signature reproduces with the offline toggle on both old
and fixed code. That is why the sync.spec guard exists. The probe spec was a scratch file and is not committed.

### Second fix: a failed lazy is swapped only after its error commits

- **Found by:** the fixed-build E2E batch. `nutrition-today.spec.ts:83` (NU-1, chunk blocked, expects
  "Try again") failed once on desktop-chromium at load 23 to 28. It then failed 2 of 10 in a repeat
  (`--repeat-each=10`, heavy.sh, load about 35).
- **What the traces show:** the NutritionCard chunk was requested every 1.5 s, ten times in 15 s, and the card
  stayed on its skeleton.
- **Cause:** `retryableLazy`'s `ChunkBoundary.getDerivedStateFromError` swapped the failed `React.lazy` for a
  fresh one on a 0 ms timer. When a concurrent render throws, React 19 renders the whole root again,
  synchronously, from its committed state. `react-dom-client`'s `RootErrored` path logs "There was an error
  during concurrent rendering but React was able to recover by instead synchronously rendering the entire
  root". Under load the concurrent render yields, so the timer can fire before that synchronous re-render. The
  re-render then mounts `ChunkBoundary` fresh with the new lazy and imports again instead of committing the
  error. With K44's single re-import, every cycle is one import, one grace, one re-import and one grace, then it
  starts over: a request every 1.5 s. The race predates R1, because the timer swap came from UI-refresh A / K57.
  It may explain the earlier gate failures of `nutrition-today.spec.ts:83` on desktop-webkit recorded under K24
  (unverified).
- **Change:** `ChunkBoundary` now commits the failure first. It renders a small `ErrorRelay` class component.
  That component's `componentDidMount` swaps the lazy, if it is still the failed one, and sets state. Its next
  render throws a `RelayedChunkError`, which `ChunkBoundary` catches and rethrows to the host's error boundary as
  the original error. Nothing is swapped before a commit, so React's synchronous re-render sees the same
  rejected lazy and shows the error. "Try again" remounts the subtree with the fresh lazy, as before. A class
  component is used because `react-hooks/set-state-in-effect` forbids the same with `useLayoutEffect`.
- **Unit test** (`quietLazy.test.tsx`, "shows the error card without another import even when timers run
  inside the failing render"): any 0 ms timer set from inside `getDerivedStateFromError` runs at once, which
  reproduces the yield. On the old `retryableLazy` it fails: no "Try again", the card stays on its skeleton.
  With the fix it passes: "Try again" shows, after 2 loads.

## Part B: test hardenings

### K67 nits in `e2e/signout-multitab.spec.ts`

- **n-1:** `outboxCount` aborts the version-change transaction in `onupgradeneeded`, so reading a tab's outbox
  never creates an empty database.
- **n-2:** the debounced-pull check now measures from the dirty signal, not from the push. `recordDirty(page)`
  is an init script on http(s) documents. It listens on `BroadcastChannel('castiron-sync')` and stores the
  times of dirty messages in `sessionStorage`, and `lastDirtySince(page, since)` reads them. The pull must start
  at least `DEBOUNCE_MS` after the dirty message. The push is still checked against the confirmed time.
- **n-3:** `twoTabs` installs `recordDirty` and then `trackSync`. `createAccount` and `waitForLeaderIdle` run in
  `try/finally` with `leader.stop()`, so a failure does not leave the tracker running.

### K64: `ActiveWorkoutBar.test.tsx` dismiss test

- **Cause:** on a loaded server, the real 4 s auto-dismiss could fire while the test was still checking the
  "Rest complete" banner.
- **Change:** a `setTimeout` spy captures the 4,000 ms handler instead of scheduling it, and every other timer
  runs for real. The test fires the captured handler in `act()`. `restoreAllMocks` runs in `afterEach`.

  The first version read the captured list right after `findByText('Rest complete')`. It failed 3 of the first 14
  loop runs, because the auto-dismiss is registered by a passive effect that React can flush after the banner text
  is in the DOM. The test now waits for the handler with `waitFor`.
- **Loop through heavy.sh:** **20/20 pass**, load 20 to 31.

### Q1 R3-N1: `e2e/journeys/offline.spec.ts:220`

The final service-worker drain waits 5 s only on WebKit (`browserName === 'webkit' ? 5_000 : 0`). Chromium does not
need it.

### K66: `e2e/nutrition-diary.spec.ts` NU-2

After `openDiary`, the test waits for `macro-summary` and `diary-week-strip` before it taps. This is a test-only
change.

### K59: `e2e/training-logger.spec.ts`

Before Undo, the test asserts that the warm-up rows exist (`Warm-up set options` button visible).

## Runs (fixed build, load from `uptime`)

All runs use `--workers=1 --retries=0` through `heavy.sh`, one Playwright run per spec and project.

**Round 1** (K44 fix and Part B/C, build `index-CExqMNgS.js`, 23:15 to 23:30 UTC):

| Spec                     | Project          | Result                  | Load (start..end) |
| ------------------------ | ---------------- | ----------------------- | ----------------- |
| sync                     | iphone-webkit    | 5 passed                | 15.4..15.6        |
| sync                     | desktop-chromium | 4 passed, 1 skipped     | 15.6..13.8        |
| chunk-unload             | iphone-webkit    | 4 passed                | 13.8..9.3         |
| chunk-unload             | desktop-chromium | 3 passed, 1 skipped     | 9.3..8.4          |
| muscle-map               | iphone-webkit    | 3 passed                | 8.4..8.4          |
| muscle-map               | desktop-chromium | 3 passed                | 8.4..8.6          |
| signout-multitab         | desktop-chromium | 3 passed                | 8.6..10.7         |
| signout-multitab         | iphone-webkit    | 3 passed                | 10.7..15.6        |
| signout-multitab         | desktop-webkit   | 3 passed                | 15.6..13.0        |
| journeys/offline         | desktop-chromium | 1 passed                | 13.0..14.7        |
| journeys/offline         | iphone-webkit    | 1 passed                | 14.7..19.1        |
| journeys/offline         | desktop-webkit   | 1 passed                | 19.1..19.2        |
| nutrition-diary          | desktop-chromium | 6 passed                | 19.2..20.3        |
| training-logger          | desktop-chromium | 5 passed                | 20.3..23.4        |
| nutrition-today          | desktop-chromium | **1 failed** (`:83`), 2 passed | 23.4..28.5  |
| shell                    | desktop-chromium | 20 passed               | 28.5..31.2        |
| nutrition-today          | iphone-webkit    | 3 passed                | 31.2..30.8        |
| shell                    | iphone-webkit    | 20 passed (4.6 min)     | 30.8..45.2        |
| chunk-recover, repeat 5  | desktop-chromium | 10/10 passed            | 45.2..41.8        |
| chunk-recover, repeat 5  | iphone-webkit    | 5 passed, 5 skipped     | 41.8..40.6        |

The `nutrition-today:83` failure led to the second fix. On that build it passed alone twice (load about 40) and
failed 2 of 10 in a repeat run (load about 35).

**Round 2** (second fix, build `index-lXuJbua3.js`):

(23:47 to 00:01 UTC; failure traces kept, none produced)

| Spec                     | Project          | Result                  | Load (start..end) |
| ------------------------ | ---------------- | ----------------------- | ----------------- |
| nutrition-today, repeat 10 | desktop-chromium | **30/30 passed** (`:83` 10/10) | 24.6..22.9 |
| nutrition-today          | iphone-webkit    | 3 passed                | 22.9..26.5        |
| chunk-recover, repeat 5  | desktop-chromium | 10/10 passed            | 26.5..22.4        |
| chunk-recover, repeat 5  | iphone-webkit    | 5 passed, 5 skipped     | 22.4..29.6        |
| chunk-unload             | desktop-chromium | 3 passed, 1 skipped     | 29.6..31.6        |
| chunk-unload             | iphone-webkit    | 4 passed                | 31.6..36.4        |
| muscle-map               | desktop-chromium | 3 passed                | 36.4..37.2        |
| muscle-map               | iphone-webkit    | 3 passed                | 37.2..37.2        |
| sync                     | iphone-webkit    | 5 passed                | 37.2..39.0        |
| shell                    | desktop-chromium | 20 passed               | 39.0..57.3        |

The Part B specs (signout-multitab, journeys/offline, nutrition-diary, training-logger) do not use
`retryableLazy` paths that changed in round 2, so they were not run again. The full CI runs at the merge gate.

## Checks

- `npm run typecheck`: pass.
- `LINT_BASE=9e90642 npm run lint:changed`: 17 files, pass. Two earlier runs flagged problems, both fixed:
  `navigator.onLine !== false` (now `navigator.onLine`), and `setState` in a layout effect (now a class
  component).
- `npx prettier --check` on all changed files: pass.
- Unit tests of every file that tests `quietLazy`, `retryableLazy` or the chunk guard, plus `TodayPage`, `Shell`
  and `ActiveWorkoutBar` (13 files, `vitest run --maxWorkers=1`): 69/69 pass, load about 26.
- `npm run check:bundle`: PASS, 185.82 KB gzip (14.18 KB headroom), delta +0.19 KB (185.69 KB after the K44
  change alone).

## Decisions

- One automatic re-import, only when online at the end of the grace. Offline fails at once (see Part A).
- The `retryableLazy` race was fixed here rather than reported, because it breaks (c): a chunk that stays
  blocked was imported without end, and "Try again" never appeared.
- `sync.spec.ts` waits for in-flight chunks before the reconnect toggle, because no app code can recover from a
  WebKit dependency cut short of a reload.
- chunk-recover's network-drop test is skipped on WebKit for the same reason. Its chunk-cut test runs everywhere.
- Coordinator-owned files, `playwright.config.ts`, `e2e/support/test.ts`, the console guard and existing
  allowed-error lists are untouched.

## Open issues and follow-ups

- **WebKit module-map poisoning:** in Safari, a network drop that cuts a shared dependency chunk leaves those cards
  failed until a reload. "Try again" cannot recover them either, because WebKit returns the cached failure. Follow-up:
  when a retry fails with the same module error after the device is back online, offer "Reload" next to
  "Try again" (or reload once automatically when no unsaved work exists). Track until whatwg/html#6768 is resolved
  in WebKit.
- Time to error for a chunk that stays blocked grew from one grace to about two graces (about 3 s). Specs that wait
  for an error card should use the default expect timeouts, not grace-based sleeps.
