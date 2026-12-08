# K52 Review — Multi-Tab Sign-Out & Account Sync Lock Hold

- **Reviewed branch / commit:** `Kav1n/k52-multitab-signout` at `4b197c7` (`1653600` fix, `a8d8e29` E2E, `4b197c7`
  note), base `359136c`
- **Review branch:** `Kav1n/k52-review`
- **Verdict (initial review at `4b197c7`):** **FIX NEEDED**
- **Issue counts (initial):** `0` Critical, `0` High, `1` Medium (blocking), `1` Low, `1` Info
- **Verdict (Re-check 1 at `c626ccc`):** **PASS** (`0` open issues; all 3 items resolved)

---

## 1. Verdict Summary

The steal-based `castiron-sync` hold design in `lock.ts`, `lifecycle.ts`, `account.ts`, and `engine.ts` is clean,
well-factored (zero initial-bundle growth: `182.99 KB` gzip), and passes all 286 `sync/` Vitest unit tests and all 6 E2E
spec runs (`signout-multitab` 3/3 on `desktop-chromium`, `desktop-webkit`, and `iphone-webkit`, plus `account-flows`,
`signout-inflight`, and `sync` on `desktop-chromium`). Every `pauseSync()` path in `account.ts` terminates in
`resumeSync()` or `releaseSyncHold()`.

One blocking race in `engine.ts` (`requestLock`'s grant callback when `stop()` — or `stop()` followed by `start()` —
runs between the LockManager granting the lock and the queued grant callback executing) needs a 1-line guard plus unit
tests before merge:

1. **Medium (Blocking) — `apps/web/src/sync/engine.ts:587-592`:** When `stop()` runs after the LockManager granted the
   lock and before the queued grant callback runs, `controller.abort()` does not release an already-granted Web Lock,
   `releaseLock` is still `null` during `stop()`, and the callback then returns a never-resolving `Promise`, leaking
   `castiron-sync` until the tab closes. If `start()` also ran again on the same `Engine` before that first callback
   ran, the engine leads under Lock #1 while `abort` points to `controller2`, so a subsequent steal fails
   `abort === controller` (`engine.ts:597`) and skips `stepDown()` completely.
2. **Low — `apps/web/src/sync/lifecycle.ts:264-270`:** `pauseSync()` increments `paused` synchronously and enqueues
   `holdSyncLock()` on `chain`, whereas `resumeSync()` decrements `paused` and calls `releaseSyncHold()` synchronously;
   an unawaited `pauseSync(); resumeSync();` pair steals `castiron-sync` after `releaseSyncHold()` already ran.
3. **Info — `docs/notes/K52.md:202-209,221`:** Verified `apps/web/src/workers/crypto.worker.ts:582,629-634,815-839`: the
   crypto worker never caches the active DEK in memory (it loads `dek` from IndexedDB on every `encryptBatch` and
   `decryptBatch`), so the note's unverified stale-key concern does not occur; also note `halt()` does not release
   `castiron-sync`.

---

## 2. Issues (Most Severe First)

### Issue 1 (Medium — Blocking): `requestLock()` callback leaks lock or skips `stepDown` if aborted before running

- **Location:** `apps/web/src/sync/engine.ts:587-592` (interacting with `stop()` at `:613-624`, `becomeLeader()` at
  `:516-517`, and `resumeSync()` at `apps/web/src/sync/lifecycle.ts:280-281`)
- **Spec & code evidence:**
  - Per W3C Web Locks API `§6.2 LockManager.request()` (`https://w3c.github.io/web-locks/#dom-lockmanager-request`),
    `#signal-to-abort-the-request`, and `§7.2 Process the lock request queue`
    (`https://w3c.github.io/web-locks/#algorithm-process-request-queue`), `signal` aborts a request **only while it is
    still in the lock request queue**. Once the parallel lock task queue grants the request, removes it from `queue`,
    places the lock in the `held lock set`, and queues a task on the Web Locks task source to invoke `callback(lock)`,
    calling `controller.abort()` in JS has no effect on the granted lock; only the settlement of `callback`'s returned
    promise releases it (unless broken by another `steal`).
  - `becomeLeader()` (`engine.ts:517`) already guards `if (!started) return;`, acknowledging that `stop()` can run
    before the grant callback executes. However, `requestLock()` (`engine.ts:587-592`) still runs:
    ```ts
    locks.request(SYNC_LOCK, { signal: controller.signal }, () => {
      granted = true;
      becomeLeader();
      return new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
    })
    ```
  - **Failure mode A — permanent `castiron-sync` leak across tabs:** When `stop()` runs after the LockManager granted
    the request and before `callback` runs (`releaseLock` is still `null` at `engine.ts:618`), `becomeLeader()` returns
    early (`!started`), and `callback` returns an unresolved `Promise` whose resolver is stored on a stopped (and in
    `stopEngine()` at `engine.ts:658-661`, discarded) `Engine` instance. `castiron-sync` stays held until that tab
    closes (or another `steal` preempts it). K52 directly exposes this window in multi-tab `resetAccount`, `signOut`
    (keep data), and `deleteAccount` (keep local copy): `resumeSync()` (`lifecycle.ts:280-281`) posts
    `{ type: 'status', status: 'account' }` over `BroadcastChannel` on line 280 and calls `releaseSyncHold()` on line
    281, putting LockManager grant delivery to Tab B's re-queued `Engine #1` (`stepDown` at `engine.ts:573`) in a direct
    cross-IPC race with `BroadcastChannel` calling `stopLoadedEngine()` (`lifecycle.ts:126,139`) in Tab B. On
    `resetAccount`, if `Engine #1` leaks the lock, neither Tab A nor Tab B's `Engine #2` can ever lead or upload the
    reset data until Tab B closes.
  - **Failure mode B — `stepDown()` skipped on steal after `start() -> stop() -> start()`:** If `start()`, `stop()`, and
    `start()` run on the same `Engine` before Callback #1 executes, `started` is `true` again and `abort` is
    `controller2`. Callback #1 calls `becomeLeader()` on Lock #1 while `abort === controller2`. When another tab steals
    `castiron-sync`, Lock #1's `.catch` (`engine.ts:597`) checks `if (granted && abort === controller1)` — which is
    `false`! `stepDown()` never runs, `isLeader()` remains `true` without holding the lock, and the engine continues
    syncing during the other tab's sign-out.
  - **Empirical reproduction (Node 26 against `apps/web/src/sync/test/locks.ts` `createFakeLocks()`):**
    - `engA.start(); await engA.stop();` followed by `otherA.start()` → `locks.held() = 1`, `otherA.isLeader() = false`
      (`castiron-sync` leaked permanently).
    - `engC.start(); void engC.stop(); engC.start();` followed by `locks.request('castiron-sync', { steal: true }, ...)`
      → `engC.isLeader() = true`, `engC.steppedDown() = 0` (`stepDown` completely skipped on steal).
- **Suggested fix:** Add a 1-line check at the top of `requestLock()`'s callback (`apps/web/src/sync/engine.ts:588`) and
  add unit tests for both cases in `apps/web/src/sync/engine.test.ts`:
  ```ts
  locks
    .request(SYNC_LOCK, { signal: controller.signal }, () => {
      if (controller.signal.aborted || abort !== controller) return Promise.resolve();
      granted = true;
      becomeLeader();
      return new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
    })
  ```

### Issue 2 (Low): Unawaited `pauseSync()` + `resumeSync()` steals `castiron-sync` after `releaseSyncHold()` already ran

- **Location:** `apps/web/src/sync/lifecycle.ts:264-270` and `:277-283`
- **Evidence:** `pauseSync()` increments `paused += 1` synchronously and enqueues
  `async () => { await holdSyncLock(); await stopLoadedEngine(); }` onto `chain`, whereas `resumeSync()` decrements
  `paused` and calls `if (paused === 0) releaseSyncHold()` **synchronously** (not on `chain`). Every caller in
  `account.ts` currently `await`s `pauseSync()` before entering `try / finally { await resumeSync(); }`, so no
  `account.ts` path hits this today. However, `pauseSync()` and `resumeSync()` are exported lifecycle primitives:
  calling `void pauseSync(); void resumeSync();` without awaiting `pauseSync()` calls `releaseSyncHold()` while
  `releaseHold` is still `null`, and the queued `holdSyncLock()` then runs when `paused === 0` and steals
  `castiron-sync` permanently.
- **Suggested fix:** Guard `if (paused === 0) return;` at the start of `pauseSync()`'s `enqueue` callback
  (`apps/web/src/sync/lifecycle.ts:267`, matching `evaluateNow()`'s `if (paused > 0 || closed) return;` at `:117`).

### Issue 3 (Info): `K52.md` open issue 1 & proposed `KNOWN_ISSUES` row overstate the `resetAccount` crypto-worker risk

- **Location:** `docs/notes/K52.md:202-209` and `:220-222`
- **Evidence:** Checked `apps/web/src/workers/crypto.worker.ts:582,629-634,815-839` and `apps/web/src/db/keys.ts:64-68`
  (detailed in §6 below): the crypto worker **never** caches the active DEK in memory (`pending` only holds short-lived
  ceremony handles). Every `encryptBatch` and `decryptBatch` loads `dek` from IndexedDB (`loadDek`) and checks
  `userId` (plus `dekGen` on `encryptBatch`). Thus another tab leading briefly after `resetAccount` cannot use a stale
  key. Also note that calling `halt()` (`engine.ts:199-202`) on a `userId:dekGen` mismatch would keep `castiron-sync`
  held until `lifecycle` stops the engine; if a guard is ever added, it should release the lock rather than only setting
  `halted = true`.
- **Suggested fix:** Update `docs/notes/K52.md` (or the coordinator's `docs/KNOWN_ISSUES.md` entry when merging) to
  remove the `"whether its crypto worker still holds the old key was not checked"` caveat and format status with
  `**fixed**` matching `K51`.

---

## 3. Check-by-Check Verification

### Check 1 — Web Locks `steal` Semantics & `engine.ts` `requestLock` / `stepDown`

- **Specification citations:**
  - W3C Web Locks API Editor's Draft (`https://w3c.github.io/web-locks/`):
    - `§6.2 The request() method` (`#dom-lockmanager-request`):
      - Step 8–10: `options.steal === true` combined with `options.ifAvailable === true`,
        `options.mode !== "exclusive"`, or `options.signal` present rejects immediately with a `"NotSupportedError"`
        `DOMException`.
      - Step 12: `options.signal` registers `#signal-to-abort-the-request`, which removes a queued request from `queue`
        and rejects its request promise with `signal`'s abort reason, having no effect once the request has been popped
        from `queue` and granted.
    - `§7.2 Request a lock` (`#algorithm-request-lock`) & `Process the lock request queue`
      (`#algorithm-process-request-queue`):
      - When `steal` is `true`, every held lock with matching `name` is removed from the `held lock set` and its
        `released` promise is rejected with an `"AbortError"` `DOMException` (which rejects the previous holder's
        `LockManager.request()` promise while its JS `callback` keeps running; when that callback's returned promise
        later settles, it does not affect the new holder).
      - The `steal` request is **prepended** to the front of `queue` (rather than appended), jumping ahead of all
        queued waiters, and is granted immediately.
- **Verification against K52:**
  - `steal` and `signal` are never combined: `lifecycle.ts:219` passes `{ steal: true }` (default `"exclusive"`, no
    `signal`, no `ifAvailable`), `engine.ts:587` passes `{ signal: controller.signal }` (no `steal`), and
    `test/locks.ts:77-79` enforces the `NotSupportedError` rule in tests.
  - When a running leader's lock is stolen after its callback has run (`granted === true`), `request()` rejects with
    `AbortError`, `.catch` (`engine.ts:594-598`) checks `granted && abort === controller`, and `stepDown()`
    (`engine.ts:566-574`) clears `releaseLock` and `abort`, calls `resign()`, logs `engine.stolen`, awaits
    `quiesceRun()` (aborting any request in flight and clearing `cache.current`), and re-queues via
    `if (started && !lockRequested()) requestLock();`.
  - If `stop()` runs *while* `stepDown()` is awaiting `quiesceRun()`, `stop()` sets `started = false`, so line 573 does
    not re-queue (`engine.test.ts:547-563`). If `stop()` + `start()` both run during `quiesceRun()`, `start()` sets
    `abort = controller2`, so `!lockRequested()` (`abort !== null`) is `false` and line 573 does not double-queue.
  - **Gap found:** When `stop()` (or `stop()` + `start()`) runs *between* the LockManager granting `requestLock()` and
    the queued grant callback executing, `requestLock()` lacks the abort/controller guard (**Issue 1** above).

### Check 2 — Exhaustive `pauseSync` Path Table (`apps/web/src/sync/account.ts`)

`paused<T>(mutate)` (`account.ts:144-151`) awaits `pauseSync()` (`lifecycle.ts:264-270`, which never rejects) and wraps
`mutate()` in `try { return await mutate(); } finally { await resumeSync(); }`. When `paused` reaches `0`,
`resumeSync()` (`lifecycle.ts:277-283`) calls `releaseSyncHold()` (`:281`). Every path in `account.ts` that enters
`pauseSync()` is accounted for below:

| Operation & path | Entry (`file:line`) | Outcome / exit (`file:line`) | How `castiron-sync` hold is released |
|---|---|---|---|
| `createAccount` — pre-pause guards / `prepareSignup` / `register` fail | `account.ts:352-363` | Returns failure before `:365` | Never paused (`pauseSync` not called) |
| `createAccount` — `commitSignup` fails | `account.ts:365` (`paused`) | Returns `fromCrypto` (`:367`) | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `createAccount` — success or unexpected DB/worker throw | `account.ts:365` (`paused`) | Returns `ok` (`:376`) or throws (`:366-374`) | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `signIn` — pre-pause guards / `prelogin` / `deriveLogin` / `login` / `cancel` | `account.ts:397-416` | Returns before `:417` | Never paused (`pauseSync` not called) |
| `signIn` — `completeLogin` fails (calls `transport.logout()`) | `account.ts:417` (`paused`) | Returns `fromCrypto` (`:421`) | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `signIn` — success or unexpected `applySignIn`/worker throw | `account.ts:417` (`paused`) | Returns `ok` (`:425`) or throws (`:418-423`) | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `signOut({ removeData: false })` — `logout` `200`/`401`/offline/error, keep data | `account.ts:451` (`pauseSync`) | Returns `ok` (`:474`) with `resume = true` | `signOut` `finally` (`:478`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `signOut({ removeData: false })` — unexpected throw in `clearKeys`/`forget`/DB tx | `account.ts:451` (`pauseSync`) | Throws (`:466-472`) with `resume = true` | `signOut` `finally` (`:478`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `signOut({ removeData: true })` — DB deleted cleanly | `account.ts:451` (`pauseSync`) | `removeAllData()` (`:460`), `resume = false` (`:462`), returns `ok` (`:464`) | `removeAllData()` calls `releaseSyncHold()` directly after `deleteDatabase()` (`account.ts:319-320`) |
| `signOut({ removeData: true })` — `removeAllData()` / `deleteDatabase()` throws | `account.ts:451` (`pauseSync`) | Throws at `:319` before `:320` and before `resume = false` (`:462`) | `stopSync()` (`:316`) reset `paused = 0`; `signOut` `finally` (`:478`) sees `resume === true` → `resumeSync()` → `paused === 0` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `recover` — pre-pause guards / `recoverStart` / `completeRecovery` / `cancel` / `recoverFinish` fail | `account.ts:498-527` | Returns before `:529` | Never paused (`pauseSync` not called) |
| `recover` — `commitRecovery` fails, success, or unexpected throw | `account.ts:529` (`paused`) | Returns `fromCrypto` (`:531`), `ok` (`:540`), or throws | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `resetAccount` — pre-pause `notSignedIn` / `confirmMismatch` | `account.ts:629-632` | Returns before `:633` | Never paused (`pauseSync` not called) |
| `resetAccount` — `prepareReset` fails or `commitReset` fails | `account.ts:633` (`paused`) | Returns `fromCrypto` (`:635`, `:643`) | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `resetAccount` — `transport.reset` fails (non-`401` or `401` via nested `expireLocalSession`) | `account.ts:633` (`paused`) + nested `:229` on `401` | Returns `fromSessionRoute` (`:639`); inner `finally` (`:149`) decrements `paused` `2 → 1` (keeps hold) | Outer `paused` `finally` (`:149`) decrements `paused` `1 → 0` → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `resetAccount` — success or unexpected DB/`enqueueAllSynced`/worker throw | `account.ts:633` (`paused`) | Returns `ok` (`:652`) or throws (`:634-650`) | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `deleteAccount` — pre-pause `notSignedIn` / `accountKeys` (incl. `401`) / `prepareKitRotation` fail | `account.ts:670-676` | Returns before `:677` (on `:673` `401`, `expireLocalSession` `:229` pauses & releases via `:149`) | Never paused at `:677` (or released by `expireLocalSession`'s `paused` `finally` at `:149`) |
| `deleteAccount` — `transport.deleteAccount` fails (non-`401` or `401` via nested `expireLocalSession`) | `account.ts:677` (`pauseSync`) + nested `:229` on `401` | Returns `fromSessionRoute` (`:681`) with `removed = false`; inner `finally` keeps hold (`paused = 1`) | `deleteAccount` `finally` (`:693`) sees `!removed` → `resumeSync()` (`1 → 0`) → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `deleteAccount({ keepLocalCopy: true })` — success or unexpected throw | `account.ts:677` (`pauseSync`) | Returns `ok` (`:690`) or throws (`:683-684`) with `removed = false` | `deleteAccount` `finally` (`:693`) sees `!removed` → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `deleteAccount({ keepLocalCopy: false })` — DB deleted cleanly | `account.ts:677` (`pauseSync`) | `removeAllData()` (`:686`), `removed = true` (`:687`), returns `ok` (`:690`) | `removeAllData()` calls `releaseSyncHold()` directly after `deleteDatabase()` (`account.ts:319-320`) |
| `deleteAccount({ keepLocalCopy: false })` — `removeAllData()` / `deleteDatabase()` throws | `account.ts:677` (`pauseSync`) | Throws at `:319` before `:320` and before `removed = true` (`:687`) | `stopSync()` (`:316`) reset `paused = 0`; `deleteAccount` `finally` (`:693`) sees `!removed` → `resumeSync()` → `paused === 0` → `releaseSyncHold()` (`lifecycle.ts:281`) |
| `changePassphrase`, `rotateRecoveryKit`, `listSessions`, `revokeSession`, `fetchAccountSummary` on `401` | `account.ts:229` (`expireLocalSession` `paused`) | Signs out locally (`:230-232`) or throws | `paused` `finally` (`:149`) → `resumeSync()` → `releaseSyncHold()` (`lifecycle.ts:281`) |

### Check 3 — Multi-Tab & Environment Races

1. **Account operation in the leader tab itself (own steal):** Web Locks are per-origin, not per-tab re-entrant. In
   `pauseSync()` (`lifecycle.ts:266-269`), `holdSyncLock()` steals `castiron-sync` from this tab's own engine *before*
   `stopLoadedEngine()` runs. Both `stepDown()` and `stop()` use ref-counted `transport.quiesce()` (`transport.ts:262`),
   and `stop()` sets `started = false` (`engine.ts:615`), preventing `stepDown()` (`:573`) from re-queuing. Verified by
   `account.test.ts:674-686` and `e2e/signout-multitab.spec.ts:203-221`.
2. **Two tabs running account operations at once (steal of a steal, `lifecycle.holdLost`):** The second tab's
   `{ steal: true }` breaks the first tab's hold, rejecting the first tab's `locks.request` with `AbortError`. The first
   tab's `.catch` (`lifecycle.ts:223-228`) logs `lifecycle.holdLost`, clears `releaseHold` only if
   `releaseHold === release`, and leaves `paused > 0` so local evaluations remain paused. As documented in
   `docs/notes/K52.md:210-213`, if the second tab finishes and releases its hold while the first tab is still mutating,
   the first tab's tail is no longer lock-protected (acceptable and logged for simultaneous account flows). Verified by
   `lifecycle.test.ts:305-326`.
3. **A follower queued behind the steal:** Per `#algorithm-request-lock`, `steal: true` breaks only the *held* lock and
   prepends the steal to the front of `queue`; queued follower requests stay in `queue` without rejecting and cannot be
   granted until `held` settles (`engine.test.ts:565-591`, `account.test.ts:674-686`). Note: when the hold ends right
   next to `postSync({ type: 'status', status: 'account' })`, the queued follower's grant vs `stopLoadedEngine()` race
   hits **Issue 1** until `engine.ts:588` is guarded.
4. **The tab holding the hold closing:** Per W3C Web Locks `§5 Agent integration`, closing or crashing the holding tab
   automatically releases its held lock and runs `Process the lock request queue`, waking the next queued tab. If the
   tab closed mid-`signOut` between `clearKeys(db)` (`account.ts:466`) and `setIdentity(..., signedIn: false)` (`:471`),
   the next leader hits `noKey` (or `401` because `logout` already ran at `:457`) and `engine.ts:245-255` transitions
   `identity.signedIn` to `false`.
5. **No Web Locks (`locks === null`):** `defaultLocks()` (`lock.ts:19-22`) returns `null` when `navigator.locks` is
   absent; `holdSyncLock()` resolves immediately (`lifecycle.ts:211`) and `engine.start()` calls `becomeLeader()`
   directly (`engine.ts:606-609`). Verified by `lifecycle.test.ts:328-337` and existing jsdom suites.
6. **Next leader re-reads `identity` before any request:** `becomeLeader()` (`engine.ts:530`) triggers `run('full')` →
   `runOnce('full')` (`engine.ts:341-347`), which reads `await getIdentity(db)` and calls `halt(); return;` whenever
   `identity?.signedIn !== true` — before `publish('syncing')` and before any `transport` call (`pull`, `push`, or
   `session`). `leaving()` (`:490-498`) and `retryForeign()` (`:638-643`) likewise check `identity?.signedIn === true`
   before any request, and `quiesceRun()` cleared `cache.current = null` (`:559`) so `sendKeepalive` sends nothing.

### Check 4 — Break-and-Revert Proofs (Author Files Restored Byte-for-Byte)

1. **Break 1 — `holdSyncLock` made a no-op (`apps/web/src/sync/lifecycle.ts:208` early `Promise.resolve()`):**
   - Rebuilt (`npm run build`) and ran `e2e/signout-multitab.spec.ts` (`--project=desktop-chromium --workers=1`):
   - **Failed `3/3` (exit `1`)** at `e2e/signout-multitab.spec.ts:199` (`expect(requests).toEqual([])`), with the other
     tab sending sync requests in all three tests:
     ```text
     1) removing data in the leading tab: the waiting tab sends nothing
        Received: ["GET /api/sync/pull?since=0", "POST /api/sync/push", "GET /api/sync/pull?since=0"]
     2) keeping data in the leading tab: the waiting tab sends nothing
        Received: ["GET /api/sync/pull?since=0", "POST /api/sync/push", "GET /api/sync/pull?since=0"]
     3) signing out in a waiting tab: the leading tab steps down and sends nothing
        Received: ["GET /api/sync/pull?since=0", "POST /api/sync/push", "GET /api/sync/pull?since=0"]
     ```
   - Reverted `lifecycle.ts` and verified SHA-256 `fc1594bc825b6a4c8ab62883ecff4f0ea57b0c61c6d7ad23945eb44e8b5921bf`
     matched `4b197c7` before and after.
2. **Break 2 — `stepDown` call dropped in `requestLock`'s `.catch` (`apps/web/src/sync/engine.ts:597`):**
   - Ran `npx vitest run apps/web/src/sync/engine.test.ts -t "a stolen lock" --maxWorkers=1`:
   - **Failed `4/4` (exit `1`)**:
     ```text
     FAIL a stolen lock (K52) > steps down at once, sends nothing while the lock is held elsewhere...
       AssertionError: expected true to be false (src/sync/engine.test.ts:485:31)
     FAIL a stolen lock (K52) > cancels the run in flight when the lock is stolen
       TestTimeoutError: Test timed out in 20000ms (src/sync/engine.test.ts:508:3)
     FAIL a stolen lock (K52) > does not queue again when stopped while stepping down
       AssertionError: expected false to be true (src/sync/engine.test.ts:555:73)
     FAIL a stolen lock (K52) > hands the lock to a queued tab only after the hold is released
       AssertionError: expected true to be false (src/sync/engine.test.ts:578:30)
     ```
   - Reverted `engine.ts` and verified SHA-256 `15716998b3e383d660c3379fd97b01f42579321f991827fc16b84c48ecd2673b`
     matched `4b197c7` before and after.
   - Rebuilt production `dist/` and reran both `engine.test.ts -t "a stolen lock"` (`4/4` passed) and
     `e2e/signout-multitab.spec.ts --project=desktop-chromium` (`3/3` passed, `24.1s`). `git diff 4b197c7` on author
     files is empty.

### Check 5 — Commands & Test Results (`E2E_PORT=4962`)

| Command | Result |
|---|---|
| `CHOKIDAR_USEPOLLING=1 timeout 300 npx vitest run apps/web/src/sync --maxWorkers=2` | **PASS** — `17/17` files, `286/286` tests (`94.40s`) |
| `timeout 180 npm run typecheck` | **PASS** — all workspaces, root, and `e2e/tsconfig.json` |
| `LINT_BASE=359136c timeout 120 npm run lint:changed` | **PASS** — `9` changed files, `0` errors/warnings |
| `npx prettier --check` (9 changed files) | **PASS** — all formatted |
| `timeout 300 npm run build` | **PASS** |
| `timeout 60 npm run check:bundle` | **PASS** — initial route `542.97 KB` raw / `182.99 KB` gzip (limit `183.10 KB`) |
| `timeout 480 npx playwright test e2e/signout-multitab.spec.ts --project=desktop-chromium --workers=1` | **PASS** — `3/3` passed (`26.2s`, 0 reruns) |
| `nice -n 10 timeout 480 npx playwright test e2e/signout-multitab.spec.ts --project=desktop-webkit --workers=1` | **PASS** — `3/3` passed (`1.9m`, 0 reruns) |
| `nice -n 10 timeout 480 npx playwright test e2e/signout-multitab.spec.ts --project=iphone-webkit --workers=1` | **PASS** — `3/3` passed (`1.6m`, 0 reruns) |
| `timeout 480 npx playwright test e2e/account-flows.spec.ts --project=desktop-chromium --workers=1` | **PASS** — `6/6` passed (`1.6m`, incl. `AC-4` `:403`, 0 reruns) |
| `timeout 480 npx playwright test e2e/signout-inflight.spec.ts --project=desktop-chromium --workers=1` | **PASS** — `3/3` passed (`26.1s`, 0 reruns) |
| `timeout 480 npx playwright test e2e/sync.spec.ts --project=desktop-chromium --workers=1` | **PASS** — `4/4` passed, `1` skipped (`30.5s`, 0 reruns) |

### Check 6 — `resetAccount` Crypto-Worker Residual & Proposed `KNOWN_ISSUES` Row

- **How bad is the `resetAccount` residual?** Benign for key material (once **Issue 1** is fixed):
  - `apps/web/src/workers/crypto.worker.ts:582,629-634,815-839` holds only short-lived setup/login/recovery/reset
    handles in `pending`; it **never** caches the active `CryptoKey` in memory. Every `encryptBatch` (`:815-826`) and
    `decryptBatch` (`:829-839`) calls `storedDek(userId, dekGen)` (`:629-634`) → `loadDek(getDb())`
    (`apps/web/src/db/keys.ts:64-68`), reading the current `dek` row fresh from IndexedDB and verifying `userId` (and
    `dekGen` on `encryptBatch`).
  - Because `resetAccount` (`account.ts:642-650`) commits the new `dekGen` key, clears `recordSeq`/`foreign`/cursor and
    `pendingBatch`, writes the new `identity` (`dekGen`), and enqueues synced rows *before* `resumeSync()` releases
    `castiron-sync`, another tab leading before handling the `account` BroadcastChannel notice reads the new `identity`
    and encrypts with the new `dekGen` key. At worst, its `evaluateSync()` stops and restarts its engine milliseconds
    later (`lifecycle.ts:138-141`), aborting that first idempotent `batchId` push so the restarted engine resends it
    (and clearing any sticky `clockWarning` from the prior engine instance).
- **Is the proposed follow-up ("halt the engine on a `userId:dekGen` mismatch") right?** Not as a plain `halt()`:
  `halt()` (`engine.ts:199-202`) sets `halted = true` **without releasing `castiron-sync`** (`releaseLock` remains
  unresolved), which would keep `castiron-sync` blocked until `lifecycle` calls `stopLoadedEngine()` (and forever in
  standalone `createEngine` usage). Since no stale-key hazard exists, no engine run-path change is required; if an
  optional guard is ever added to avoid one aborted push, it should resign and release `releaseLock` rather than
  calling `halt()`.
- **Proposed `KNOWN_ISSUES` row (`docs/notes/K52.md:220-222`):** Accurate on cause and mechanism, except (a) update the
  commit SHA after fixing Issue 1, (b) use bold `**fixed**` in the status column to match recent rows (`K51`), and
  (c) drop the `"Open (unverified): ... whether its crypto worker still holds the old key was not checked"` clause now
  that `crypto.worker.ts:629-634` is verified stateless across runs.

---

## Re-check 1 (`c626ccc`: `bac644b` fix & tests, `c626ccc` note)

- **Reviewed range:** `4b197c7..c626ccc` (5 files changed, `+122 / -12`)
- **Verdict:** **PASS** (`0` open issues; all 3 review items resolved)

### Item-by-Item Verification

1. **Item 1 (`apps/web/src/sync/engine.ts:588-591` & `engine.test.ts:595-640`) — RESOLVED (reasoning confirmed):**
   - `requestLock()`'s grant callback begins with `if (abort !== controller) return Promise.resolve();` (`:591`),
     omitting `controller.signal.aborted ||`.
   - Checked **every** declaration, assignment, and use of `abort` in `engine.ts`:
     - `:159` `let abort: AbortController | null = null;` (initial state).
     - `:568` `abort = null;` inside `stepDown()`, synchronously before `await quiesceRun()`. `stepDown()` is called
       only from `.catch` at `:601` (`if (granted && abort === controller) void stepDown()`), where `granted` becomes
       `true` only at `:592` after `:591` has already passed for that `controller`, and `:601`'s `abort === controller`
       prevents an older `controller0` from entering `stepDown()` once a newer `controller` is assigned.
     - `:584` `abort = controller;` inside `requestLock()`, where `controller` is local to that call.
     - `:620-621` `abort?.abort(); abort = null;` inside `stop()` — the **only** place in the codebase that aborts a
       lock `AbortController`, and it sets `abort = null` synchronously on the next line (even if a synchronous abort
       listener invoked `start()`, `:584` would set `abort = controller2`, still leaving `abort !== controller`).
   - Therefore `controller.signal.aborted === true` strictly implies `abort !== controller` across all paths, while
     `abort !== controller` also catches a superseded un-aborted controller. The author's simplification is sound.
   - **Break-and-revert:** Removed `engine.ts:588-591` and ran `vitest run` on `apps/web/src/sync/engine.test.ts`
     (`-t "a stolen lock" --maxWorkers=1`) → **failed `2/6` (exit `1`)** at `engine.test.ts:605:26`
     (`expected 1 to be null`, mode A lock leak) and `engine.test.ts:629:31` (`expected true to be false`, mode B still
     leader after steal). Restored `engine.ts` (SHA-256
     `db577e1d5738bc9500f84e721e6100d0ec6eb16b0ffea9ba6b71b4b4f2a8eeef` matched before and after) → **passed `6/6`**.

2. **Item 2 (`apps/web/src/sync/lifecycle.ts:267-268` & `lifecycle.test.ts:339-347`) — RESOLVED:**
   - `pauseSync()`'s queued step now guards `if (paused === 0) return;` (`:268`) before `holdSyncLock()` and
     `stopLoadedEngine()`, matching `evaluateNow()` (`:117`). An unawaited `pauseSync()` paired with `resumeSync()`
     decrements `paused` back to `0` synchronously and skips taking an unreleasable lock when the queued step runs.
   - **Break-and-revert:** Removed `lifecycle.ts:267-268` and ran
     `vitest run apps/web/src/sync/lifecycle.test.ts -t "the sync lock during an account operation" --maxWorkers=1` →
     **failed `1/6` (exit `1`)** at `lifecycle.test.ts:344:49` (`expected [ …(2) ] to deeply equal []`). Restored
     `lifecycle.ts` (SHA-256 `466274b208141661ccc0ff1d15baf956682086e7679378b1c834fc0c1505787a` matched before and
     after) → **passed `6/6`**.

3. **Item 3 (`docs/notes/K52.md:200-272`) — RESOLVED (with GFM table-row line-length note):**
   - Open issue 1 and the `userId:dekGen` halt follow-up were removed (`:254-272`), and Fix round 1 (`:200-253`)
     documents `crypto.worker.ts:629-634,815-839` and `db/keys.ts:64-68` accurately.
   - The proposed `KNOWN_ISSUES` row (`:267`) uses `**fixed** 2026-12-08 by task K52` (`1653600`) and `Review fix round`
     (`bac644b`), and accurately states why `resetAccount` cannot use a stale key.
   - Line-length check on `docs/notes/K52.md`: **all prose lines are ≤ 120 characters** (0 CR, 0 TAB). Four pipe-table
     rows exceed 120 characters (`:132`, `:243`, `:250`, and `:267` at `1,388` chars), because `:267` is a literal
     paste-ready GFM pipe-table row for `docs/KNOWN_ISSUES.md` (where every entry is a single-line pipe row, e.g. `K50`
     `420` chars, `K51` `607` chars, `K34` `> 1,100` chars, since GFM table cells cannot wrap across raw newlines).

### Re-check 1 Targeted Commands & Results (`E2E_PORT=4962`)

| Command | Result |
|---|---|
| `CHOKIDAR_USEPOLLING=1 timeout 300 npx vitest run apps/web/src/sync --maxWorkers=2` | **PASS** — `17/17` files, `289/289` tests (`52.39s`) |
| `timeout 180 npm run typecheck` | **PASS** — all workspaces, root, and `e2e/tsconfig.json` |
| `LINT_BASE=4b197c7 timeout 120 npm run lint:changed` | **PASS** — `4` changed files, `0` errors/warnings |
| `npx prettier --check` (changed code files in `4b197c7..c626ccc`) | **PASS** — all formatted |
| `timeout 300 npm run build` & `timeout 60 npm run check:bundle` | **PASS** — `542.97 KB` raw / `182.99 KB` gzip (limit `183.10 KB`) |
| `timeout 360 npx playwright test e2e/signout-multitab.spec.ts --project=desktop-chromium --workers=1` | **PASS** — `3/3` passed (`29.1s`) |
