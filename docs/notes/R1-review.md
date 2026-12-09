VERDICT: FAIL (0 blocking, 1 major, 2 minor, 3 nit)

# R1 Review: Reliability Follow-Ups (Gemini)

Reviewed branch `Kav1n/r1-reliability` at tip `d160985866141a2b21401384d510b6dd3ab2cb28` (10 commits on base `9e90642`,
author Claude Opus, author note `docs/notes/R1-reliability.md`) on review branch `Kav1n/r1-review`. No app or test code
was modified; temporary break-and-revert edits were reverted cleanly (`git diff` empty) and `test-results/` outputs
were removed before committing this note.

**Summary:** Both production fixes (`quietChunk` single online re-import in `7f56eee`, and `ErrorRelay` post-commit
lazy swap in `5a680a0`), `ChunkCardBoundary` error-code logging (`00cd370`), and all Part B test hardenings are sound
and verified by break-and-revert, unit tests, static checks, and single-spec E2E runs. The verdict is **FAIL** because
the new `e2e/chunk-recover.spec.ts` failed 1 of 5 repeats (`9 passed, 1 failed`) in the `--repeat-each=5` verification
run on `desktop-chromium`: its network-drop test's `allowedConsoleErrors` regex omits bundled `.woff2` font assets cut
by `context.setOffline(true)` during `/today` startup (**M-1**). Fixing that regex is a one-line change.

## Scope check (Step 2)

- `git diff --stat 9e90642...d160985` shows exactly 18 files (`+763 / -58`):
  - App code (2): `apps/web/src/lib/quietLazy.ts`, `apps/web/src/features/training/components/ChunkCardBoundary.tsx`.
  - Test harness & unit tests (9): `apps/web/src/test/chunkGuard.tsx`, `apps/web/src/lib/quietLazy.test.tsx`,
    `apps/web/src/features/nutrition/lazyChunk.test.tsx`, `apps/web/src/features/nutrition/add/AddFoodPage.offChunk.test.tsx`,
    `apps/web/src/features/today/TodayPage.test.tsx`, `apps/web/src/features/training/components/ActiveWorkoutBar.test.tsx`,
    `apps/web/src/features/training/components/ActiveWorkoutSlot.chunk.test.tsx`,
    `apps/web/src/features/training/components/MuscleMap.retry.test.tsx`,
    `apps/web/src/features/training/hosts.chunk.test.tsx`.
  - E2E specs (6): `e2e/chunk-recover.spec.ts` (new), `e2e/sync.spec.ts`, `e2e/signout-multitab.spec.ts`,
    `e2e/nutrition-diary.spec.ts`, `e2e/training-logger.spec.ts`, `e2e/journeys/offline.spec.ts`.
  - Author note (1): `docs/notes/R1-reliability.md`.
- Confirmed zero changes to `playwright.config.ts`, `e2e/support/test.ts`, the console guard, ESLint/TypeScript/Vite
  configs, `package.json`/`package-lock.json`, or coordinator-owned docs (`STATUS.md`, `TASKS.md`, `CHECKPOINTS.md`,
  `MODEL_ROUTING.md`, `KNOWN_ISSUES.md`).
- Confirmed no existing `allowedConsoleErrors` list was widened (`git diff 9e90642...d160985 -- 'e2e/*.spec.ts'
  'e2e/**/*.spec.ts' | grep allowedConsoleErrors` matches only the two new lists in `e2e/chunk-recover.spec.ts:30,60`).

## Findings

### Blocking

None.

### Major

- **M-1 (`e2e/chunk-recover.spec.ts:59-63`, Major):** The network-drop test's `allowedConsoleErrors` pattern only allows
  `/assets/[\w-]+\.(?:js|css):` while the test triggers a real `context.setOffline(true)` (`:83`) during initial `/today`
  load. In our `--repeat-each=5` run on `desktop-chromium` (`heavy.sh`), repeat 2 failed teardown in the console guard
  with:
  `console.error: Failed to load resource: net::ERR_INTERNET_DISCONNECTED (http://localhost:4956/assets/figtree-latin-wght-normal-D_ZTVpCC.woff2:0)`.
  The app imports `@fontsource-variable/figtree` in `apps/web/src/main.tsx:17`, which emits
  `assets/figtree-latin-wght-normal-*.woff2` and `assets/figtree-latin-ext-wght-normal-*.woff2`. (Also, if `boot.ts`'s
  idle `loadCatalog` starts during the 1 s drop, `/data/manifest.json` can log the same `Failed to load resource:` line,
  as noted in `e2e/sync.spec.ts:27-32`.)
  - **Why it matters:** With `retries: 0` in CI, cutting an in-flight font fetch turns `chunk-recover.spec.ts` into a
    recurring CI flake even though every card recovered cleanly (`10/10` on the recovery assertions).
  - **Suggested fix:** Widen the resource extension in `e2e/chunk-recover.spec.ts:61` to
    `/^console\.error: Failed to load resource: [^(]*\(https?:\/\/[^/]+\/(?:assets\/[\w-]+\.(?:js|css|woff2)|data\/manifest\.json):/`
    (keeping the strict `Failed to load resource:` prefix so JS/module errors still fail).

### Minor

- **m-1 (`apps/web/src/lib/quietLazy.ts:160-195`, `apps/web/src/main.tsx:26`, Minor):** Every real failure of a
  `retryableLazy` chunk now logs **two** identical `console.error(error)` lines in production (and development) instead
  of one. `main.tsx:26` calls `createRoot(container)` without `onCaughtError`, so React 19 uses `defaultOnCaughtError`
  (`node_modules/react-dom/cjs/react-dom-client.production.js:6185-6237`), which calls `console.error(error)` for every
  error boundary that commits a capture update. Because `ChunkBoundary` now commits `<ErrorRelay>` before rethrowing to
  the host boundary, both `ChunkBoundary` and the host boundary trigger `defaultOnCaughtError`. Verified directly in
  Chromium during the `7f56eee` break-and-revert run (each failing `retryableLazy` Today card emitted 2
  `TypeError: Failed to fetch dynamically imported module` lines, while Progress's non-`retryableLazy` `TodayCardEntry`
  emitted 1). `RelayedChunkError` is never logged (see 3b).
  - **Why it matters:** Existing E2E `allowedConsoleErrors` regexes filter line-by-line so tests still pass, and K44
    auto-recovery never reaches `ChunkBoundary` (0 errors); however, real failures double-log in production DevTools and
    any future `onCaughtError` telemetry or count-based assertion will observe two catches per chunk failure.
  - **Suggested fix:** Pass an `onCaughtError` option to `createRoot` in `apps/web/src/main.tsx:26` that skips logging
    when `errorInfo.errorBoundary` is `ChunkBoundary` (e.g., marked with a symbol) and delegates all other caught errors
    to `console.error`.
- **m-2 (`apps/web/src/lib/quietLazy.ts:149, 164, 193`, Minor):** `ChunkBoundary.render()` reads the shared mutable
  closure variable `current` directly (`:193`). If two instances of the same `retryableLazy` are mounted concurrently in
  different priority lanes (e.g., one urgent and one in a transition/deferred subtree) or separate roots, and instance A
  commits `ErrorRelay` (swapping `current = create()` at `:164`) before instance B renders its rejection, instance B
  will render `this.state.error === null` against the newly swapped `current` and initiate another full import cycle
  instead of failing alongside A. (When both are in the same render/lane, both enter `getDerivedStateFromError` before
  either `componentDidMount` runs, and `current === this.props.failed` prevents a double swap.)
  - **Why it matters:** Low risk today because no caller mounts two instances of the same `retryableLazy` across split
    priority lanes, but `retryableLazy` is a general library primitive.
  - **Suggested fix:** Snapshot `private readonly lazy = current;` on each `ChunkBoundary` instance and render
    `createElement(this.lazy, this.props.props)` (with `failed: this.lazy`), so a mounted boundary sticks to the lazy
    instance it started with while remounts ("Try again" / `resetKey`) pick up the swapped `current`.

### Nit

- **n-1 (`apps/web/src/test/chunkGuard.tsx:147-148`, Nit):** Stale comment after `5a680a0`:
  `// Let the lazy component swap in its fresh lazy() (a 0 ms timeout), as it does before a real "Try again".` followed
  by `await advance(10);`.
  - **Why it matters:** `5a680a0` removed the 0 ms timer; `ErrorRelay.componentDidMount` now swaps synchronously before
    the host boundary renders. The stale comment can mislead future maintainers.
  - **Suggested fix:** Remove the obsolete comment and `await advance(10);` (or update it if any non-`retryableLazy`
    caller still needs a tick).
- **n-2 (`e2e/chunk-recover.spec.ts:84-86`, Nit):** `setTimeout(() => { void context.setOffline(false); }, 1_000)` is
  never cleared if the test aborts early and has no `.catch(() => undefined)`.
  - **Why it matters:** An early failure within 1 s of the first chunk request can leave the timer firing against a
    closed `BrowserContext`, producing a noisy unhandled rejection in the worker.
  - **Suggested fix:** Store the timer handle, clear it in `try { ... } finally { clearTimeout(timer); }`, and attach
    `.catch(() => undefined)` to `context.setOffline(false)`.
- **n-3 (`docs/notes/R1-reliability.md:37-39, 252`, `e2e/chunk-recover.spec.ts:70-72`, Nit):** Describes
  `whatwg/html#6768` as an "open spec question" and says to track until `#6768` is resolved in WebKit.
  - **Why it matters:** Minor citation staleness: WHATWG HTML PR `#10327` ("Don't cache HTTP errors in the module map")
    resolved `#6768` in the specification (merged July 2026) and shipped in Chromium (Chrome 156); the remaining gap is
    WebKit's implementation (WebKit bug `319492`, alongside Firefox bug `2055211`).
  - **Suggested fix:** Reference WHATWG HTML PR `#10327` and WebKit bug `319492` in the follow-up ticket.

## Soundness answers (Step 3)

### 3a. `quietChunk` (`apps/web/src/lib/quietLazy.ts:56-117`)

- **Exactly one automatic retry per load:** Yes. `quietChunk(load)` returns `() => attempt(false)` (`:95-116`). On first
  rejection, after `CHUNK_FAILURE_GRACE_MS` (1,500 ms), if `!leaving && !retried && online()`, it calls
  `attempt(true).then(resolve, reject)` (`:108-110`). On a second rejection, `retried` is `true`, so after its own
  1,500 ms grace it always calls `reject(failure.error)` (unless `leaving`, in which case it holds). No path calls
  `attempt` a third time.
- **Complete caller inventory and ~3 s skeleton impact:**
  - *Route-level lazies:* Standard TanStack Router routes use `guardLazyRouteComponent`
    (`apps/web/src/app/routeChunkGuard.ts:55-76`), **not** `quietChunk`. Route-level callers that *do* use `quietChunk` /
    `retryableLazy` are:
    1. `apps/web/src/app/router.tsx:28` (`LazySettingsHost` via `retryableLazy`) — shows 420 px skeleton for ~3 s on an
       online hard failure; acceptable.
    2. `apps/web/src/features/progress/lazyPages.tsx:33-46` (`OverviewPage`, `StrengthPage`, `ExercisePage`,
       `VolumePage`, `NutritionPage` via direct `quietChunk` + `lazyPage` with `Suspense fallback={null}`) — blank for
       ~3 s on an online hard failure before route error screen; acceptable (note as a pre-existing observation outside
       R1's scope: `lazyPages.tsx:15-23` swaps `Inner = make()` inside `load().catch()`, pre-commit, unlike
       `retryableLazy`).
  - *Direct `quietChunk` non-route callers:*
    3. `apps/web/src/app/Shell.tsx:121,139` (`LazySidebarSyncBadge`, `LazyUpdateDeferralHost`) — unobtrusive sidebar
       pill / invisible host; acceptable.
    4. `apps/web/src/app/UpdateDeferralHost.tsx:66` (`LazyUpdateDeferralProbe`) — invisible probe delaying SW update
       toast by ~3 s if chunk fails online; acceptable.
    5. `apps/web/src/features/today/TodayPage.tsx:142` (`LazyTodaySyncBadge`) — compact header status badge; acceptable.
    6. `apps/web/src/features/progress/TodayCardEntry.tsx:8` + `apps/web/src/features/progress/lazyPages.tsx:48`
       (`TodayCard` two-level lazy: if either level fails online, ~3 s skeleton; if level 1 recovers after 1.5 s and
       level 2 hard-fails online, ~4.5 s bounded); acceptable.
  - *`retryableLazy` callers (27 remaining call sites):*
    - Today cards/notices (`features/nutrition/lazy.tsx:10,11`, `features/training/hosts.tsx:35`,
      `features/body/TodayCardEntry.tsx:6`, `features/targets/lazyParts.tsx:4,7`,
      `features/targets/checkin/lazyParts.tsx:4`, `features/settings/hosts.tsx:26`, `features/account/hosts.tsx:7`):
      show height-reserved skeletons (~3 s only on hard online failure, ~1.5 s offline); acceptable.
    - Settings sections (`features/nutrition/lazy.tsx:12`, `features/settings/hosts.tsx:8,14,20`,
      `features/training/hosts.tsx:39,45`, `features/targets/lazyParts.tsx:10`): 4-line skeleton; acceptable.
    - Embedded widgets & onboarding (`features/nutrition/add/AddFoodPage.tsx:73` `OffSearch`,
      `features/training/hosts.tsx:51,55,61,65` `MuscleMap`/`ExerciseHistoryPanel`/`GymSwitcher`/`GymEquipmentChecklist`,
      `features/training/components/MuscleMap.tsx:55` `MuscleMapCanvas`,
      `features/training/programs/onboardingHost.tsx:9` `ProgramOnboardingStep`, `features/targets/index.ts:101`
      `ProfileFields`): acceptable.
    - Shell/interactive overlays (`features/today/TodayPage.tsx:37` `CustomizeTodaySheet`, `app/commands.tsx:31`
      `CommandOverlays`, `ui/SyncBadge.tsx:16` `SyncBadgePopover`,
      `features/training/progression/useReadinessStart.tsx:17` `ReadinessPromptSheet`,
      `features/training/hosts.tsx:31` `ActiveWorkoutSlot` silent,
      `features/training/components/ActiveWorkoutSlot.tsx:19` `ActiveWorkoutBar`): ~3 s wait on hard online failure is
      slightly more noticeable on user-triggered overlays (`CustomizeTodaySheet`, `CommandOverlays`, `SyncBadgePopover`),
      but still bounded and only occurs when online and the asset is genuinely unfetchable.
- **`pagehide` / `pageshow` during the retry's grace:** Handled properly. In `quietLazy.ts:95-115`, `attempt(true)`
  registers its own `setTimeout` that checks the shared `leaving` flag (`:103`). If `pagehide` fires during the retry's
  grace, `leaving` is `true` and `attempt(true)`'s `{ reject, error }` is added to `held` (`:104`). On
  `pageshow` with `event.persisted === true` (`:75-82`), `leaving` resets to `false` and `held` is drained by calling
  `failure.reject(failure.error)`, which rejects `attempt(true)` and settles the outer `attempt(false)` promise via
  `.then(resolve, reject)` (`:109`). Covered by `quietLazy.test.tsx:215-234`. Note also: a failure held during the
  *first* grace rejects directly on `pageshow persisted` without auto-retrying, avoiding silent retry storms on bfcache
  restore.
- **Wrong `navigator.onLine` in either direction:**
  - *False positive (`onLine === true` while actually offline, e.g., captive portal, router-down LAN, or iOS PWA radio
    lag):* Costs exactly one extra doomed `import()` attempt and +1.5 s grace (~3 s total plus any network timeout on the
    second request) before surfacing "Try again". Strictly bounded; cannot loop.
  - *False negative (`onLine === false` while actually online, e.g., iOS Home Screen app waking with stale `false`):*
    Skips the automatic retry and rejects after one 1.5 s grace (pre-R1 behavior). User sees "Try again" (or silent
    route-change reset); clicking "Try again" works regardless of `navigator.onLine` because `retryableLazy` still swaps
    `current`.

### 3b. `ErrorRelay` and `ChunkBoundary` (`apps/web/src/lib/quietLazy.ts:120-200`)

- **First failure in concurrent vs. synchronous render:**
  - *Concurrent render:* `current` rejects -> `ChunkBoundary.getDerivedStateFromError(err)` returns
    `{ error: err, failed: current, relayed: false }` (`:185`) without mutating `current`. React 19 retries rendering the
    root synchronously from committed state (`RootErrored`); because `current` has not been swapped, the synchronous
    re-render hits the same rejected `React.lazy`, re-enters `ChunkBoundary.getDerivedStateFromError`, and commits
    `<ErrorRelay error={err} failed={current} />` (`:192`). Only then does `ErrorRelay.componentDidMount` (`:163-166`)
    swap `current = create()` and call `this.setState({ relay: true })`. React flushes that SyncLane update
    synchronously inside `commitRoot` -> `flushSpawnedWork` (`react-dom-client.production.js:12971,13054`), `ErrorRelay`
    throws `new RelayedChunkError(err)` (`:169`), `ChunkBoundary.getDerivedStateFromError` catches it and returns
    `{ error: err, relayed: true }` (`:184`), `ChunkBoundary.render()` immediately throws `err` (`:191`), and the host
    error boundary catches `err` and commits its error UI.
  - *Synchronous render:* Same sequence without the concurrent retry pass: commits `ErrorRelay` -> `componentDidMount`
    swaps `current` and sets `relay: true` -> synchronous flush throws `RelayedChunkError` -> `ChunkBoundary` rethrows
    `err` -> host boundary commits.
- **React `StrictMode` double mount (`apps/web/src/main.tsx:60`):** Verified empirically under `NODE_ENV=development`
  with `<StrictMode>`: `ErrorRelay.componentDidMount` runs twice; on the first call `current === this.props.failed` is
  true and swaps `current = create()` (`swaps: 1`); on the second call `current === this.props.failed` is false (no
  second swap), and `this.setState({ relay: true })` is idempotent. Result: `loads: 1` (single lazy), `swaps: 1`, host
  boundary receives original `TypeError`.
- **Host boundary "Try again" and K57 M2 `resetKey`:** Both `CardErrorBoundary` (`ErrorBoundary.tsx:106-108`),
  `ChunkCardBoundary` "Try again" (`ChunkCardBoundary.tsx:96-98`), and `ChunkCardBoundary` `silent` + `resetKey`
  (`ChunkCardBoundary.tsx:64-68`) unmount `ChunkBoundary` while `failed: true`, and remount a fresh `ChunkBoundary`
  (`state = { error: null, failed: null, relayed: false }`) on retry or pathname change. Because `ErrorRelay` already
  swapped `current = create()` before the host boundary ever rendered, the remounted `ChunkBoundary` renders the fresh
  `Lazy` and performs a real new import.
- **Two mounted instances of the same `retryableLazy`:**
  - *Same render/priority lane:* Both instances catch the rejection of `lazy1` before either commits `ErrorRelay`.
    Instance A's `componentDidMount` swaps `current` from `lazy1` to `lazy2`; instance B's `componentDidMount` sees
    `current !== this.props.failed` (`lazy2 !== lazy1`) and leaves `current` alone. Neither strands the other; "Try
    again" on either mounts `lazy2`.
  - *Different priority lanes / separate roots:* See **m-2** above — if instance A commits `ErrorRelay` before instance
    B renders its rejection, B reads the swapped `current` (`lazy2`) on render (`:193`) and starts an unintended extra
    import cycle instead of failing.
- **Unmount during the relay:**
  - *Unmount before `ErrorRelay` commits* (e.g., navigation during a discarded concurrent render): `componentDidMount`
    never runs, so `current` stays on the rejected `React.lazy`. A subsequent mount later will throw the cached
    rejection once (triggering `ErrorRelay` and swapping `current`) rather than retrying immediately on mount; clicking
    "Try again" then recovers. (Intentional trade-off of post-commit swapping; pre-R1 already had the same behavior if
    unmounted before rejection.)
  - *Unmount after `ErrorRelay.componentDidMount` runs, before relay render:* `current` has already been swapped to a
    fresh `lazy()`, React 19 safely drops the `setState` on the unmounted component with no warning, and `RelayedChunkError`
    is never thrown.
- **Success after the swap:** Fresh `ChunkBoundary` renders `createElement(current, this.props.props)` (`:193`), the
  new `React.lazy` resolves, and the loaded component renders normally with `ChunkBoundary` remaining at
  `{ error: null, failed: null, relayed: false }`.
- **Can `RelayedChunkError` reach the host boundary, a log, or the console?** **No.** `RelayedChunkError` is
  module-private (`:120`), thrown only by `ErrorRelay` (a direct child of `ChunkBoundary`, `:192`), and immediately
  caught by `ChunkBoundary.getDerivedStateFromError` (`:184`). Because `ChunkBoundary.render()` immediately rethrows the
  unwrapped `error` (`:191`) in the same render pass, React unwinds past `ChunkBoundary` without committing the
  `RelayedChunkError` update, discarding its `logCaughtError` callback. Verified in React 19 production and development
  probes and in Chromium E2E output: `hostCaught`, `onCaughtError`, `onUncaughtError`, `onRecoverableError`, and
  `console.error` never receive `RelayedChunkError`.
- **`main.tsx` `createRoot` options and console impact:** `apps/web/src/main.tsx:26` calls `createRoot(container)` with
  no `onCaughtError`, `onUncaughtError`, or `onRecoverableError` options. React 19's `defaultOnCaughtError` calls
  `console.error(error)` (`react-dom-client.production.js:6185-6237`). Because `ChunkBoundary` now commits `ErrorRelay`
  before relaying, production emits **2** `console.error(error)` lines instead of 1 per real chunk failure (see **m-1**).
  It does **not** break the E2E console guard (which matches patterns per line, and recovery paths never reach
  `ChunkBoundary`).
- **Flash or layout shift from `ErrorRelay` returning `null`:** **No visible flash or painted layout shift.** Verified
  in `react-dom-client.production.js:12971,13054` and via `MutationObserver` in a React 19 production probe:
  `ErrorRelay.componentDidMount` runs inside `flushLayoutEffects()` during `commitRoot`, schedules a SyncLane state
  update, and `flushSpawnedWork()` immediately calls `flushSyncWorkAcrossRoots_impl(0, false)` synchronously before
  `commitRoot` returns to the browser. The DOM transitions from `Skeleton` -> `null` -> `Try again` within a single JS
  turn before browser paint (and before `MutationObserver` microtasks fire).

### 3c. `e2e/sync.spec.ts` and WebKit module map (`e2e/sync.spec.ts:240-283`)

- **Bounded wait and loud failure:** Yes. `goOnline` (`:275-280`) polls `open.size` to `0` with `{ timeout: 30_000,
  message: 'app chunks still downloading' }` and no `.catch` swallowing the error; hitting 30 s fails the test loudly.
  `trackChunkDownloads(page)` is installed in `goOffline` (`:261`, called at `:410-411` before the `:416-417` `openToday`
  navigations), tracking all `/assets/*.js` requests via `request` / `requestfinished` / `requestfailed` in a per-`Page`
  `WeakMap`.
- **Does the spec still prove convergence after a real reconnect?** Yes. `goOffline` still aborts `**/api/**`, both
  devices still record offline writes and assert `outbox === 1` (`:418-419`), and `goOnline` still performs the real
  `context.setOffline(true)` -> `context.setOffline(false)` toggle (`:281-282`) to fire a real `online` event before
  asserting `outbox === 0`, `[a1, a2, b1, b2]` on both devices, and field-for-field `waterLogs` equality (`:422-434`).
- **WebKit module-map claim (`whatwg/html#6768`):** The technical behavior matches what WebKit currently does in
  Playwright 1.65.2: WebKit retries a failed top-level dynamic `import()` URL, but keeps failed static-dependency fetches
  in the document's module map until reload, whereas Chromium recovers fully. The spec citation is slightly dated:
  `whatwg/html#6768` ("Failed dynamic import should not always be cached") was resolved in the HTML standard by PR
  `#10327` ("Don't cache HTTP errors in the module map", merged July 2026) and shipped in Chromium (Chrome 156); the
  remaining engine gap is tracked under WebKit bug `319492` (see **n-3**).
- **Soundness of proposed follow-up (`docs/notes/R1-reliability.md:249-253`):**
  - *Offering a manual "Reload" button next to "Try again"* when a retry fails again with a module error while online:
    **Sound** — safe (user-controlled, preserves unsaved work until chosen) and solves both WebKit dependency poisoning
    and stale-deploy missing chunks.
  - *Auto-reloading once when no unsaved work exists:* **Use caution / avoid.** Proving "no unsaved work" across every
    form/sheet is brittle, WebKit's generic `Importing a module script failed.` cannot be distinguished from a captive
    portal where `navigator.onLine` is falsely `true`, and without a strict `sessionStorage` one-shot guard with TTL it
    risks a reload loop. Prefer the explicit "Reload page" button.

### 3d. `e2e/chunk-recover.spec.ts`

- **Allowed errors (`:30-32`, `:60-62`):**
  - Test 1 (`:31`): `/^console\.error: Failed to load resource: [^(]*\(https?:\/\/[^/]+\/assets\/NutritionCard-[\w-]+\.js:/`
    — matches only the aborted `NutritionCard` resource line; never matches JS/module errors. Clean.
  - Test 2 (`:61`): `/^console\.error: Failed to load resource: [^(]*\(https?:\/\/[^/]+\/assets\/[\w-]+\.(?:js|css):/`
    — tight against JS/module errors, but **too narrow for its own `context.setOffline(true)`**, which also cuts
    `/assets/figtree-latin-wght-normal-*.woff2` and failed 1 of 5 repeats in our run (see **M-1**).
- **Fails on old code for the right reason:** Yes. With `7f56eee` undone in `quietLazy.ts`, both tests failed `2/2` on
  `desktop-chromium` because `nutrition-card` never rendered (error card shown instead) AND the console guard caught the
  unallowed `TypeError: Failed to fetch dynamically imported module` lines (2 lines in test 1; 23 lines across Today's
  cards in test 2).
- **WebKit skip (`:70-76`):** Justified and clearly commented (citing module-map caching of cut shared dependencies in
  WebKit, while test 1 still exercises WebKit's recoverable cut-card-chunk path).

### 3e. Part B test hardenings

- **K67 nits (`e2e/signout-multitab.spec.ts`):**
  - `n-1` (`:120-122`): `open.onupgradeneeded = () => { open.transaction?.abort(); };` prevents creating an empty v1 DB on
    a read; no assertion weakened.
  - `n-2` (`:31, 152-175, 193-200`): `recordDirty` + `lastDirtySince` measures `DEBOUNCE_MS` from the actual
    `BroadcastChannel('castiron-sync')` `{ type: 'dirty' }` broadcast rather than pre-click `confirmedAt`. Tightens setup
    synchronization without touching `signOutWhileWatching`'s `outboxCount === 0` or `expect(requests).toEqual([])`.
  - `n-3` (`:323-328`): `try/finally { leader.stop(); }` ensures cleanup on throw. Clean.
- **K64 (`apps/web/src/features/training/components/ActiveWorkoutBar.test.tsx:81, 159-199`):** Capturing only
  `setTimeout(fn, 4000)` and waiting via `waitFor` for the passive effect to register it removes the real-clock race
  under server load while still asserting the exact 4,000 ms auto-dismiss registration and dismissal effect. Minor
  pre-existing caveat (unchanged from the prior spy): `clearTimeout` is not intercepted, so a hypothetical bug that
  prematurely cleared the timer would not invalidate `dismissTimers`. `vi.restoreAllMocks()` in `afterEach` prevents
  mock leaks. Clean.
- **Q1 R3-N1 (`e2e/journeys/offline.spec.ts:25, 223`):** `browserName === 'webkit' ? 5_000 : 0` keeps the exact 5 s wait
  on WebKit (**zero WebKit coverage dropped**). On Chromium it skips only the swallowed 5 s wait-for-new `/sw.js` poll
  while still draining any in-flight `/sw.js` request (`drainTimeoutMs = 5_000`) and still running the teardown console
  guard. Clean.
- **K66 (`e2e/nutrition-diary.spec.ts:177-180`):** Waiting for `macro-summary` and `diary-week-strip` before clicking
  the entry removes the click-during-hydration flake in NU-2 (whose goal is testing delete + Undo + `Control+z`).
  **Does it hide K66's layout shift?** Yes — in NU-2 specifically, the test will no longer trip on the skeleton-to-summary
  shift (`DiaryPage.tsx:346-379`, tracked under `K40`/`K66`). Because a probabilistic Playwright click race was never a
  reliable CLS gate, this test hardening is acceptable **only** as long as K66/K40 remains tracked as an app fix and
  guarded by direct CLS measurement (Q3/Q4).
- **K59 (`e2e/training-logger.spec.ts:386-387`):** Asserting `Warm-up set options` is visible before clicking `Undo`
  strictly strengthens the test so `toHaveCount(0)` cannot pass vacuously. Clean.

## Break-and-revert tallies (Step 4)

| Step | Change undone (code only, tests kept) | Command | Result |
| --- | --- | --- | --- |
| 4a-1 | Undo `7f56eee` on `apps/web/src/lib/quietLazy.ts` | `npx vitest run --maxWorkers=2 apps/web/src/lib/quietLazy.test.tsx` | **5 failed, 3 passed (8)** (the 5 K44 re-import tests failed: expected `Loaded body` or `load` called 2 times, got 1) |
| 4a-2 | Undo `7f56eee` + `npm run build` | `nice -n 10 timeout 300 npx playwright test e2e/chunk-recover.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off --reporter=list` (load `47.94` -> `50.76`) | **2 failed, 0 passed (2)** (both timed out on `nutrition-card` + unexpected `Failed to fetch dynamically imported module` console errors: 2 in test 1, 23 in test 2) |
| 4a-3 | Restore `d160985` | `npx vitest run --maxWorkers=2 apps/web/src/lib/quietLazy.test.tsx` | **8 passed, 0 failed (8)** |
| 4b-1 | Undo `5a680a0` on `apps/web/src/lib/quietLazy.ts` | `npx vitest run --maxWorkers=2 apps/web/src/lib/quietLazy.test.tsx` | **1 failed, 7 passed (8)** (`"shows the error card without another import even when timers run inside the failing render (R1)"` stuck on `<p>Loading card</p>`, no `"Try again"`) |
| 4b-2 | Restore `d160985` (`git diff` empty) | `npx vitest run --maxWorkers=2 apps/web/src/lib/quietLazy.test.tsx` | **8 passed, 0 failed (8)** |
| 4b-3 | Rebuild `d160985` + `chunk-recover` | `npm run build` + `e2e/chunk-recover.spec.ts` (`desktop-chromium`, see Step 6) | **2 passed, 0 failed (2)** |

## Verification commands and results (Steps 1, 5, 6)

All commands ran on `Kav1n/r1-review` at `d160985` with `node v26.14.0`, `E2E_PORT=4956`, `CI=`.

### Build, static checks, unit tests, and bundle budget

| Command | Result |
| --- | --- |
| `npm run build` (initial + post-restore) | **PASS** (initial `4.55s`, post-restore `2.96s`; `dist/assets/index-BNVpJKpH.js`, `dist/sw.js` 326 precache entries) |
| `npx prettier --check <17 changed code/test files>` | **PASS** (`All matched files use Prettier code style!`) |
| `npm run typecheck` | **PASS** (exit 0 across server, web, core, data, root, `e2e/tsconfig.json`) |
| `LINT_BASE=9e90642 npm run lint:changed` | **PASS** (`linting 17 changed file(s) (since 9e90642)`, 0 errors/warnings) |
| `npm run check:bundle` | **PASS** (`TOTAL raw 551.26 KB \| gzip 185.82 KB`, budget `200.00 KB`, headroom `14.18 KB`; preload lists `0.08 KB`, shell-shared acyclic) |
| `npx vitest run --maxWorkers=2 <8 changed unit test files>` | **PASS** (`8 passed (8)` files, `45 passed (45)` tests, `30.07s`) |

### E2E runs (`nice -n 10`, `--workers=1 --retries=0 --trace=off`)

| Spec | Project | Load average (before) | Result |
| --- | --- | --- | --- |
| `e2e/chunk-recover.spec.ts` | `desktop-chromium` | `49.82, 49.99, 45.48` | **2 passed** (`17.1s`) |
| `e2e/chunk-recover.spec.ts` | `iphone-webkit` | `48.66, 49.71, 45.48` | **1 passed, 1 skipped** (`14.6s`) |
| `e2e/sync.spec.ts` | `iphone-webkit` | `45.28, 48.87, 45.29` | **5 passed** (`3.0m`) |
| `e2e/nutrition-today.spec.ts` | `desktop-chromium` | `47.67, 48.10, 45.60` | **3 passed** (`27.9s`) |
| `e2e/chunk-unload.spec.ts` | `desktop-chromium` | `44.85, 47.36, 45.46` | **3 passed, 1 skipped** (`56.1s`) |
| `e2e/signout-multitab.spec.ts` | `desktop-chromium` | `53.07, 48.69, 46.02` | **3 passed** (`45.6s`) |
| `e2e/nutrition-diary.spec.ts` | `desktop-chromium` | `55.20, 50.14, 46.68` | **6 passed** (`1.1m`) |
| `e2e/training-logger.spec.ts` | `desktop-chromium` | `53.12, 50.68, 47.14` | **5 passed** (`54.1s`) |
| `e2e/journeys/offline.spec.ts` | `desktop-chromium` | `52.81, 50.84, 47.40` | **1 passed** (`41.8s`) |
| `heavy.sh`: `e2e/chunk-recover.spec.ts --repeat-each=5` | `desktop-chromium` | `60.21, 53.00, 48.30` (queued ticket 218; ran slot 1 at `00:42:40 UTC`) | **9 passed, 1 failed** (`1.5m`) — repeat 2 failed teardown on `figtree-latin-wght-normal-D_ZTVpCC.woff2:0` (**M-1**) |

`rm -rf test-results` run after verification; working tree clean before committing `docs/notes/R1-review.md`.
