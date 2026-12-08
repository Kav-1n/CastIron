VERDICT: PASS WITH NITS (0 blocking, 0 major, 0 minor, 3 nit)

# K67 Review: `e2e/signout-multitab.spec.ts` Leader-Idle Set-Up Fix (Gemini)

Task `task_0e2ceeff8051`. Reviewed `Kav1n/k67-signout-test` at `9086317` (fix commit `bdde86f`, author note
`docs/notes/K67.md`, base `40e5c47f1b139652b4a91f089e91f27e4326ff76`) on review branch `Kav1n/k67-review`. No app or
test code was modified on this branch; all temporary forced-probe files and outputs were deleted before committing.

## Scope check (Step 2)

- `git diff --stat 40e5c47f1b139652b4a91f089e91f27e4326ff76...9086317` contains only two files:
  `e2e/signout-multitab.spec.ts` (`+116/-2`) and `docs/notes/K67.md` (`+160`). Zero app code, `playwright.config.ts`,
  `e2e/support/*`, or console-guard changes.
- Recording and final assertion vs `40e5c47`: `recordSync(other)` (`e2e/signout-multitab.spec.ts:256-264`, `:305`) still
  captures every `/api/sync/` request from `other` starting immediately before the `Sign out` click through the 1.5 s
  held logout, both `goOnline(other)` dispatches, and the 1 s trailing wait, and `expect(requests).toEqual([])`
  (`:313`) is unchanged and not narrowed. `signOutWhileWatching` adds an extra precondition
  `expect(await outboxCount(other)).toBe(0)` (`:304`) right before recording starts.

## Findings

### Blocking

None.

### Major

None.

### Minor

None.

### Nit

- **n-1 (`e2e/signout-multitab.spec.ts:116-120`):** `outboxCount` opens `'castiron'` via `indexedDB.open('castiron')`
  without an `onupgradeneeded` guard. In this spec's call sites `'castiron'` already exists (created during
  `createAccount`), so it never triggers an upgrade here; however, if `outboxCount` were ever called before `boot()`
  created the database or copied into a shared helper, `onupgradeneeded` would silently create an empty v1 `'castiron'`
  database with no `outbox` store before throwing `NotFoundError`. **Fix:** add
  `open.onupgradeneeded = () => { open.transaction?.abort(); };` so a missing database rejects without creating an empty
  v1 database.
- **n-2 (`e2e/signout-multitab.spec.ts:69-70`, `156-161`):** `confirmedAt` is stamped before clicking `Confirm recovery
  kit`, slightly ahead of when `markRecoveryKitChecked()` actually writes `settings` and posts `{type: 'dirty'}`
  (`AuthFlows.tsx:145`, `write.ts:166`). Because `engine.ts` only clears `debounceTimer` on a newer `dirty` or
  `resign()` (`engine.ts:470,537`), a hypothetical delayed non-debounce pull (e.g., a severely delayed start-up or retry
  pull) landing in the small window between `confirmedAt + DEBOUNCE_MS` and `dirtyAt + DEBOUNCE_MS` could satisfy
  `debouncedPull` while `debounceTimer` is still armed (low risk in this flow; see 3a). **Fix:** if ever tightened
  (test code only), listen on a test-installed `BroadcastChannel('castiron-sync')` in `addInitScript` to record the
  exact `dirtyAt` timestamp when `{type: 'dirty'}` is posted, and compare `r.at >= dirtyAt + DEBOUNCE_MS`.
- **n-3 (`e2e/signout-multitab.spec.ts:282-285`):** `leader.stop()` runs after `await waitForLeaderIdle(...)` without a
  `try { ... } finally { leader.stop(); }` wrapper. Low impact because Playwright closes the page on failure, but a
  `finally` block keeps listener cleanup unconditional.

## Soundness answers (Step 3)

### 3a. Non-debounce triggers while `debounceTimer` is still armed

- Confirmed in `apps/web/src/sync/engine.ts`: `debounceTimer` is cleared only in `onDirty()` (`:470`) and `resign()`
  (`:537`). Neither `run()` (`:422-460`) nor `runOnce()` (`:341-415`) clears it.
- Therefore, if another trigger started a `run('full')` whose `GET /api/sync/pull` was seen at
  `>= confirmedAt + DEBOUNCE_MS` (and whose push drained `settings`) *before* `debounceTimer` fired, all four
  `waitForLeaderIdle` conditions (`debouncedPull`, `pushed`, `inFlight: 0`, `outbox: 0`) could become true while
  `debounceTimer` was still armed.
- Triggers that can fire in `twoTabs` before `newPage()`:
  - **Interval (`startInterval`, `engine.ts:478-483`, `INTERVAL_MS = 5 min`):** cannot fire ~2 s after signup.
  - **`online` (`onOnline`, `:500-502`):** not dispatched until `signOutWhileWatching`, after `waitForLeaderIdle`.
  - **`visibilitychange` (`onVisibility`, `:503-511`):** `first` is the only tab during `createAccount` +
    `waitForLeaderIdle` (`newPage()` is at `:287`, after the wait). Opening `second` hides `first`, triggering
    `leaving()` (`:490-498`), which is a no-op because `cache.current` is cleared on push completion and
    `outbox.count()` is `0`.
  - **Start-up (`becomeLeader`, `:530`) and backoff retry (`scheduleRetry`, `:451`, `BACKOFF_BASE_MS = 2 s ± 20%`):**
    only triggers theoretically reachable in that window. In practice `becomeLeader`'s pull finishes ~430–540 ms *before*
    `Confirm recovery kit` is clicked (every run in Step 4a/4b), and a retry requires a failed request (which would also
    fail the console guard on 4xx/5xx/network error).
- **Risk rating:** **Low.**
- **Cheap stronger signal (test code only):** attach a `BroadcastChannel('castiron-sync')` listener via `addInitScript`
  (since `broadcast.ts:56,84` uses distinct sender and subscriber `BroadcastChannel` instances in the same tab, a test
  subscriber receives the tab's own `{type: 'dirty'}` broadcast) to record the exact `dirtyAt` timestamp when
  `markRecoveryKitChecked()` finishes committing, and check `r.at >= dirtyAt + DEBOUNCE_MS` (closing the gap between
  pre-click `confirmedAt` and timer arming).

### 3b. Clock skew / event-delivery lag between `confirmedAt` and `r.at`

- Both `confirmedAt` (`:69`) and `r.at` (`:92`) use Node's `Date.now()`, and Playwright dispatches `page.on('request')`
  asynchronously after the browser initiates the request.
- A pull sent *before* the click could only be stamped `>= confirmedAt + 2000` if the protocol pipe or Node event loop
  stalled delivery of that earlier `request` event for `>= 2,000 ms` (in practice `>= 2,430 ms`, since the start-up pull
  occurs ~430–540 ms before `confirmedAt`) while `confirmedAt = Date.now()` somehow ran ahead of it.
- Before line 69 executes, `createAccount` awaits `Save your recovery kit`, reads 6 group spans, reads the prompt text,
  and fills two inputs — multiple ordered CDP/WebKit round-trips that drain earlier `request` events before
  `confirmedAt` is captured. Practically **no**, a pre-click pull cannot be stamped at `confirmedAt + 2000` or later.

### 3c. Post-wait writes to synced tables or `dirty` broadcasts

- Verified across `syncLock`, `openToday(second)`, `openAccount(second)`, `openSignOut(second)`, `delayLogout`, and
  `outboxCount`: **none** writes a synced table or posts `{type: 'dirty'}`:
  - `syncLock` (`:232-239`): `navigator.locks.query()` (read-only).
  - `openToday(second)` (`boot.ts`, `housekeeping.ts`, `TodayPage`): writes only local non-synced stores (`meta`,
    `catalogFoods`/`catalogExercises` via `bumpLocalStores` → `castiron-data`, `derived` cache, `diagnostics`), never
    `db/write.ts` (`put`/`remove`) and never `postSync({ type: 'dirty' })`; `startSync` queues behind `first` on
    `castiron-sync` (`pending: 1`).
  - `openAccount`, `openSignOut`: read-only mounts; `grep` across `apps/web/src/features/today/` and
    `apps/web/src/features/account/` confirms the only synced write is `kitCheck.ts:55` (`markRecoveryKitChecked`),
    triggered solely by recovery-kit confirmation/verification clicks.
  - `delayLogout`: installs a Playwright route only; `outboxCount`: readonly IDB transaction.
- `signOutWhileWatching` (`:304`) also asserts `expect(await outboxCount(other)).toBe(0)` right before `recordSync`,
  failing fast if a future code change ever adds a write in between.

### 3d. `outboxCount` opening `castiron` without a version

- **Empty database creation:** `indexedDB.open('castiron')` with no version opens the existing DB at its current
  version, or creates an empty v1 DB if missing. In this spec it is only called after `createAccount` has booted and
  migrated `'castiron'`, so it cannot create an empty DB here — though adding `open.onupgradeneeded = () => {
  open.transaction?.abort(); };` is a clean guard (n-1).
- **Blocking an upgrade / delete:** versionless `open` does not trigger a version change; `db.close()` runs inside
  `count.onsuccess`, `count.onerror`, and `catch` (`:125,129,133`), completing before `signOut` starts (when test 1
  deletes the DB). Because `onversionchange` is not attached, a concurrent external delete during the sub-ms count would
  wait only until `count` finishes.
- **Connection leaks:** every exit path after `onsuccess` (`count.onsuccess`, `count.onerror`, synchronous `catch`)
  calls `db.close()`. No connection is left open. Note also that because `expect.poll` does not retry a throwing
  callback, any open/count error fails the test immediately with the rejected error rather than masking it as `0`.

### 3e. Resilience to app changes and local `DEBOUNCE_MS` copy

- **Debounce value changes:** if `engine.ts` increases `DEBOUNCE_MS` (e.g. to `5_000`), `waitForLeaderIdle` still waits
  until that pull fires and passes. If `engine.ts` decreases `DEBOUNCE_MS` below `2_000`, `debouncedPull` stays `false`
  and `waitForLeaderIdle` **fails loudly** after 30 s with `'the leading tab finishes the sync after the confirmation'`
  (`{ debouncedPull: false, pushed: true, inFlight: 0, outbox: 0 }`).
- **Confirmation no longer writes `settings`:** neither `debouncedPull` nor `pushed` becomes `true`, so
  `waitForLeaderIdle` **fails loudly** after 30 s (`{ debouncedPull: false, pushed: false, inFlight: 0, outbox: 0 }`).
- **A run that pulls after its push:** if the run pushes *first* and then pulls (no pre-push pull), `debouncedPull`
  waits for the pull and `inFlight` waits for it to finish. If the run pulls, pushes, and then asynchronously starts a
  *second* pull after the push completes (as `runOnce` only does today on a `refetch` conflict, `:371-378`),
  `waitForLeaderIdle` catches it if already in flight when polled, but could return during the few ms between push
  completion and the second pull starting (already documented in `docs/notes/K67.md:157-160`).
- **Local `DEBOUNCE_MS` copy:** acceptable. While `eslint.config.js:643-645` does not explicitly ban `e2e/` from
  importing `apps/web/src/`, `e2e/tsconfig.json` has no `@/` path aliases and `apps/web/src/sync/engine.ts` transitively
  imports browser/Dexie/worker modules that break `tsc -p e2e/tsconfig.json` and Node test loading. No spec in `e2e/`
  statically imports `apps/web/src` (only esbuild-bundled browser fixtures).

## Forced-probe break-and-revert (Step 4)

Both runs executed sequentially through `/home/kav1nraavii/orca/shared/heavy.sh timeout 900 ...` against the branch
production build (`E2E_PORT=4970`, `K52_TARGETS=1950,2000,2050`, `--project=desktop-chromium --workers=1 --repeat-each=6
--retries=0 --trace=off --reporter=list`). Times are ms relative to `confirmAt`.

### 4a. Old set-up (`e2e/zz-k52-force.spec.ts:254`, untracked, deleted)

- **Result:** **3 failed, 3 passed** (`45.4s`).
- **Load average:** `21.05 21.75 22.71` (start) → `17.30 20.72 22.32` (end).

| Run | Target | Rec | Click | Steal | `firstSync` | `recorded` | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1950 | 1955 | 1957 | 1993 | `-465 pull` | `[]` | PASS (stole before debounce) |
| 2 | 2000 | 2009 | 2010 | 2055 | `-432 pull`, `2044 pull` | `['GET /api/sync/pull?since=0']` | **FAIL** |
| 3 | 2050 | 2056 | 2057 | 2114 | `-496 pull`, `2034 pull`, `2056 push` | `[]` | PASS (push before rec) |
| 4 | 1950 | 1955 | 1957 | 2001 | `-541 pull` | `[]` | PASS (stole before debounce) |
| 5 | 2000 | 2006 | 2008 | 2057 | `-455 pull`, `2039 pull` | `['GET /api/sync/pull?since=0']` | **FAIL** |
| 6 | 2050 | 2057 | 2060 | 2124 | `-431 pull`, `2045 pull`, `2076 push` | `['POST /api/sync/push']` | **FAIL** |

### 4b. Fixed set-up (`e2e/zz-k52-force-fixed.spec.ts`, untracked, deleted)

- **Result:** **6 passed, 0 failed** (`55.1s`). In every run, recording started 1.49–1.79 s after the leader's push and
  `recorded` was `[]`.
- **Load average:** `17.30 20.72 22.32` (start) → `11.40 18.60 21.51` (end).

| Run | Target | Idle | Rec | Click | Steal | `firstSync` | `recorded` | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1950 | 3000 | 3771 | 3772 | 3823 | `-450 pull`, `2043 pull`, `2056 push` | `[]` | PASS |
| 2 | 2000 | 3031 | 3844 | 3845 | 3891 | `-479 pull`, `2042 pull`, `2057 push` | `[]` | PASS |
| 3 | 2050 | 3001 | 3846 | 3848 | 3893 | `-437 pull`, `2038 pull`, `2048 push` | `[]` | PASS |
| 4 | 1950 | 3059 | 3753 | 3754 | 3801 | `-511 pull`, `2044 pull`, `2061 push` | `[]` | PASS |
| 5 | 2000 | 2999 | 3685 | 3686 | 3748 | `-464 pull`, `2046 pull`, `2070 push` | `[]` | PASS |
| 6 | 2050 | 2989 | 3560 | 3562 | 3609 | `-489 pull`, `2040 pull`, `2049 push` | `[]` | PASS |

## Branch runs (Step 5)

All three ran against the branch production build (`npm run build`), `E2E_PORT=4970`, `--workers=1 --retries=0
--trace=off`, after deleting the untracked probe files and their outputs (`git status --short` clean).

| Project | Command | Result | Load average (start → end) |
| --- | --- | --- | --- |
| `desktop-chromium` | `timeout 300 npx playwright test e2e/signout-multitab.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | **3 passed** (`27.7s`) | `10.05 17.95 21.25` → `10.03 17.21 20.90` |
| `iphone-webkit` | `nice -n 10 timeout 300 npx playwright test e2e/signout-multitab.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | **3 passed** (`39.8s`) | `10.03 17.21 20.90` → `20.29 18.87 21.30` |
| `desktop-webkit` | `nice -n 10 timeout 300 npx playwright test e2e/signout-multitab.spec.ts --project=desktop-webkit --workers=1 --retries=0 --trace=off` | **3 passed** (`39.3s`) | `20.29 18.87 21.30` → `18.95 18.83 21.19` |

## Static checks (Step 6)

| Command | Result |
| --- | --- |
| `npx prettier --check e2e/signout-multitab.spec.ts` | **PASS** (`All matched files use Prettier code style!`) |
| `npm run typecheck` | **PASS** (exit 0 across all workspaces + `e2e/tsconfig.json`) |
| `LINT_BASE=40e5c47f1b139652b4a91f089e91f27e4326ff76 npm run lint:changed` | **PASS** (1 changed file, 0 errors/warnings) |
