# SYNC-IMPORT-FAIL review: account and lifecycle chunk load failures

**Verdict: PASS WITH NITS** (0 blocking, 0 major, 1 minor, 2 nits).

- Reviewed `origin/Kav1n/sync-import-fail` at `496eec7e` (`31a08e88`, `0ae1374a`, `496eec7e`) against base `587fd104`
  (`refs/coord/batch18`).
- Reviewer: antigravity worker in `ui-refresh-b` (port `4959`), 2026-12-10, on `Kav1n/sync-import-fail-review`.
- No blocking or major issues. The fix is small, well-tested, preserves initial-route weight, passes all E2E and
  static checks, and merges cleanly with every active branch.

## Summary

`apps/web/src/sync/index.ts` now turns dynamic-import failures of `account.ts` into `{ ok: false, error: 'offline' |
'server' }` for all 13 `AccountResult` wrappers (via `withAccount`) and `{ ok: true }` for `checkPassphrase`, while
logging only `errorCode(err)` (`account.loadFailed` / `lifecycle.loadFailed`) and caching no rejected promise.
`PassphraseField.tsx` catches `generatePassphrase()` rejections so the button returns to idle cleanly. The new spec
`e2e/sync-import-fail.spec.ts` fails on `587fd104` and passes on `496eec7e` across `desktop-chromium`,
`iphone-webkit`, and `desktop-webkit`, proving both the immediate error message and that a second tap on the same page
fetches `account-*.js` again and signs in with no stale error. `account-safety.spec.ts` and `account-flows.spec.ts`
both pass cleanly on all three projects.

## Checklist results

### 1. Scope: pass

- `git diff --stat 587fd104..496eec7e` lists only the 5 allowed files: `apps/web/src/sync/index.ts`,
  `apps/web/src/sync/index.test.ts`, `apps/web/src/features/account/flows/PassphraseField.tsx`,
  `e2e/sync-import-fail.spec.ts`, and `docs/notes/SYNC-IMPORT-FAIL.md`.
- No changes to `e2e/support/*`, `playwright.config.ts`, timeouts, retries, worker caps, or existing specs'
  `allowedConsoleErrors`. The new `e2e/sync-import-fail.spec.ts:29-33` sets a single narrow `allowedConsoleErrors`
  pattern strictly for Chromium's `net::ERR_INTERNET_DISCONNECTED` resource error on the deliberately aborted
  `/assets/account-*.js` request (it allows no `pageerror` or module-import failure).
- All prose lines in `docs/notes/SYNC-IMPORT-FAIL.md` are at most 120 characters (`awk` check returned 0 lines > 120).

### 2. `withAccount` catches only import failures: pass (nit 1)

- `apps/web/src/sync/index.ts:90-101` wraps only `await account()` in `try/catch`; `return run(mod)` executes outside
  it. `checkPassphrase` (`:133-141`) follows the same split.
- Verified with a throwaway Vitest probe (`zz-review-probe.test.ts`, deleted after run): with `account.ts` loading
  normally, `signIn` rejecting (`RangeError('boom-async')`), `deleteAccount` throwing synchronously
  (`Error('boom-sync')`), and `checkPassphrase` rejecting (`RangeError('check-boom')`) all reject unchanged with zero
  `log` calls.

### 3. `offline` vs `server` from `navigator.onLine`: pass

- `apps/web/src/sync/index.ts:97-98` checks `typeof navigator !== 'undefined' && !navigator.onLine`, returning
  `offline` when offline and `server` otherwise.
- `accountFailureCopy` (`apps/web/src/features/account/errors.ts:201-202, 235-236`) maps `offline` to existing
  `OFFLINE_ACTION_COPY` (`"You're offline. This action needs a connection—your local logs still work normally."`) and
  `server` to existing `ERROR_COPY_TABLE.server_error` (`"The sync server had a problem. Your data is safe on this
  device; try again later."`). Callers show the banner immediately and reset `busy` in `finally`, restoring the button.

### 4. Retry on Chromium and WebKit: pass

- `account()` (`:78-83`) and `lifecycle()` (`:62-67`) call `import(...)` directly on every call and keep no promise.
- Verified live by `e2e/sync-import-fail.spec.ts` on `desktop-chromium`, `iphone-webkit`, and `desktop-webkit`:
  `chunkLoads` increments `1 -> 2` on the second Sign in tap on the same page (confirming WebKit really fetches
  `account-*.js` again under Playwright's route abort), `SERVER_COPY` clears (`toHaveCount(0)`), and sync reaches
  `Synced`. The author's note accurately records the real-Safari module-map caveat (`whatwg/html#6768`, WebKit 319492).

### 5. `checkPassphrase` `{ ok: true }` fallback cannot let a weak passphrase through: pass

Traced every operation that accepts a new passphrase in `apps/web/src/sync/account.ts` and
`apps/web/src/workers/crypto.worker.ts`:

- `createAccount` (`account.ts:357`) -> `prepareSignup` (`crypto.worker.ts:662-663`, `checkPassphrase` -> `weak()`).
- `recover` (`account.ts:513`) -> `completeRecovery` (`crypto.worker.ts:738-739`, `checkPassphraseRules` -> `weak()`).
- `changePassphrase` (`account.ts:584`) -> `preparePassphraseChange` (`crypto.worker.ts:772-773`,
  `checkPassphraseRules` -> `weak()`).
- `resetAccount` (`account.ts:634`) -> `prepareReset` (`crypto.worker.ts:795-796`, `checkPassphraseRules` -> `weak()`).

No path skips the worker check, and all four operations require `account.ts` to load first (failing as `offline` or
`server` if the chunk is unavailable). The author's claim holds completely.

### 6. `syncNow` / `stopSync` rejection and open-issue judgement: pass with minor 1

- **Keeping `syncNow` and `stopSync` rejecting is the right choice.** `DiagnosticsPage.tsx:363-369` awaits `syncNow()`
  in a `try/catch` and prints `"Sync requested."` on resolve vs `"Couldn't run sync right now."` on reject. Resolving
  on load failure would falsely tell the user sync was requested.
- **"Practically unreachable" is slightly overstated (minor 1).** In a normal signed-in boot `start.ts:73-81` loads
  `lifecycle.ts`, and signing in during the session loads it statically via `account.ts:25`. However, if a signed-in
  tab boots while offline or on a dropped connection (or after a deploy invalidates the chunk hash while offline),
  `start.ts:46-56` catches `lifecycle.loadFailed` and backs off via `retryLoadLater`. Until a retry succeeds, tapping
  `Sync now` on `AccountPage.tsx:184-192,267` or `ManageFlows.tsx:981` still raises an unhandled rejection.
- **Catching silently at those two call sites would be better** (matching `PassphraseField.tsx:59-60`, no new copy,
  keeping `syncNow` rejecting for `DiagnosticsPage` and skipping `setSummaryTick` on failure in `AccountPage`).

### 7. Logging privacy: pass

- `logLoadFailure` (`apps/web/src/sync/index.ts:52-54`) logs `('error', 'sync', code, { error: errorCode(err) })`.
- `errorCode(err)` (`apps/web/src/lib/log.ts:129-136`) reads only `err.name` validated against `CODE_RE`
  (`/^[A-Za-z0-9_.:-]{1,64}$/`), never `err.message`, URL, stack, passphrase, or user data. Confirmed by Vitest probe
  with a message containing a URL and passphrase (`hunter2`): only `{ error: 'Error' }` was logged.

### 8. `@/sync` export audit

Every runtime export in `apps/web/src/sync/index.ts`:

| Export | Lazy module | On import failure | Callers and handling |
| --- | --- | --- | --- |
| `DEFAULT_SYNC_STATUS`, `SYNC_ATTENTION_CODES`, `SYNC_STATES`, `getSyncStatus`, `resetSyncStatusForTests`, `setSyncStatus`, `subscribeSyncStatus`, `useSyncStatus` | None (static `./status.ts`) | N/A | Shell, Today, Account, Diagnostics |
| `startSync` | `./lifecycle.ts` (inside `start.ts`) | Resolves (logs `lifecycle.loadFailed`, schedules `retryLoadLater`) | `main.tsx:17` |
| `normalizeRecoveryKey` | None (static `../db/keys.ts`) | N/A | `AuthFlows.tsx:439`, `ManageFlows.tsx`, `RecoveryKitStep.tsx:10` |
| `createAccount` | `./account.ts` | Resolves `AccountFailure` (`offline`/`server`) | `AuthFlows.tsx:179` (`!res.ok` -> `accountFailureCopy`) |
| `signIn` | `./account.ts` | Resolves `AccountFailure` | `AuthFlows.tsx:304` (`!res.ok` -> `accountFailureCopy`) |
| `signOut` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:845` (`!res.ok` -> `accountFailureCopy`) |
| `recover` | `./account.ts` | Resolves `AccountFailure` | `AuthFlows.tsx:467` (`!res.ok` -> `accountFailureCopy`) |
| `verifyRecoveryKit` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:178` (`!res.ok` -> `accountFailureCopy`) |
| `changePassphrase` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:65` (`!res.ok` -> `accountFailureCopy`) |
| `rotateRecoveryKit` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:203` (`!res.ok` -> `accountFailureCopy`) |
| `resetAccount` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:565` (`!res.ok` -> `accountFailureCopy`) |
| `deleteAccount` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:679` (`!res.ok` -> `accountFailureCopy`) |
| `checkAccountPassphrase` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:663` (`!res.ok` -> `accountFailureCopy`) |
| `listSessions` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:335,348` (`!res.ok` -> `accountFailureCopy`) |
| `revokeSession` | `./account.ts` | Resolves `AccountFailure` | `ManageFlows.tsx:370` (`!res.ok` -> `accountFailureCopy`) |
| `fetchAccountSummary` | `./account.ts` | Resolves `AccountFailure` | `AccountPage.tsx:164` (`if (res.ok)` -> omits meter, no throw) |
| `checkPassphrase` | `./account.ts` | Resolves `{ ok: true }` | `PassphraseField.tsx:42-45` (omits live hint) |
| `generatePassphrase` | `./account.ts` | Rejects (with handler) | `PassphraseField.tsx:56-60` (catches silently, restores button) |
| `benchmarkKdf` | `./account.ts` | Rejects (with handler) | `DiagnosticsPage.tsx:461-466` (catches, shows error text) |
| `syncNow` | `./lifecycle.ts` | Rejects (mixed) | `DiagnosticsPage.tsx:364-368` catches; `AccountPage.tsx:184-192` and `ManageFlows.tsx:981` have no handler (minor 1) |
| `stopSync` | `./lifecycle.ts` | Rejects (no app caller) | No app caller imports from `@/sync` (`account.ts:25,316` imports `./lifecycle.ts` directly) |

### 9. Fail-before / pass-after and mutation: pass

| Build | Spec | Project | Start (UTC) | Start load | Result |
| --- | --- | --- | --- | --- | --- |
| `587fd104` | `e2e/sync-import-fail.spec.ts` | `desktop-chromium` | `08:27:58Z` | `20.34` | Failed: no server message; `pageerror: TypeError: Failed to fetch dynamically imported module` |
| `587fd104` | `e2e/sync-import-fail.spec.ts` | `iphone-webkit` | `08:28:20Z` | `21.97` | Failed: no server message; `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.` |
| `587fd104` | `e2e/sync-import-fail.spec.ts` | `desktop-webkit` | `08:28:43Z` | `21.67` | Failed: no server message; `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.` |
| `496eec7e` | `e2e/sync-import-fail.spec.ts` | `desktop-chromium` | `08:20:47Z` | `12.86` | 1 passed (`9.6s`) |
| `496eec7e` | `e2e/sync-import-fail.spec.ts` | `iphone-webkit` | `08:20:57Z` | `12.34` | 1 passed (`12.4s`) |
| `496eec7e` | `e2e/sync-import-fail.spec.ts` | `desktop-webkit` | `08:21:11Z` | `12.92` | 1 passed (`12.7s`) |

**Mutation check:** replacing `withAccount((mod) => mod.signIn(...args))` in `apps/web/src/sync/index.ts:105` with
`async (...args) => (await account()).signIn(...args)` immediately failed 3 tests in `apps/web/src/sync/index.test.ts`
(`resolves every account result as a server failure and logs the load`, `says offline when the browser is offline`,
`imports again on the next call instead of keeping the failure`). File was restored via `git checkout`.

### 10. Existing account specs on `496eec7e`: pass

All 6 runs passed on the first attempt (no `587fd104` fallback run needed):

| Spec | Project | Start (UTC) | Start load | Result | Wall time |
| --- | --- | --- | --- | --- | --- |
| `e2e/account-safety.spec.ts` | `desktop-chromium` | `08:21:33Z` | `12.62` | 4/4 passed | `39.4s` |
| `e2e/account-safety.spec.ts` | `iphone-webkit` | `08:22:14Z` | `14.64` | 4/4 passed | `49.4s` |
| `e2e/account-safety.spec.ts` | `desktop-webkit` | `08:23:05Z` | `19.24` | 4/4 passed | `46.1s` |
| `e2e/account-flows.spec.ts` | `desktop-chromium` | `08:24:05Z` | `19.00` | 7/7 passed | `55.6s` |
| `e2e/account-flows.spec.ts` | `iphone-webkit` | `08:25:02Z` | `17.89` | 7/7 passed | `1.3m` |
| `e2e/account-flows.spec.ts` | `desktop-webkit` | `08:26:23Z` | `18.97` | 7/7 passed | `1.3m` |

Neither of the author's two `iphone-webkit` `Q3-1s-6` load flakes (K42 worker access-control on teardown — fixed
separately on `Kav1n/test-as177` — and axe hover contrast on a mid-transition button) can stem from this change,
which only runs on lazy `import()` rejection and `generatePassphrase` error handling.

### 11. Sheet and UI check: pass

Inspected `.shots/SYNC-IMPORT-sheet/index.html`, `sheet.png`, and the captures in `img/`:

- All 10 referenced images exist, are non-empty, and render cleanly in `sheet.png`.
- Before (`587fd104`) and After (`496eec7e`) shots match the actual behaviour of both builds: before shows idle Sign in
  and Create account forms with no feedback; after shows the existing danger banner `"The sync server had a problem.
  Your data is safe on this device; try again later."` above the card with the button back to idle.
- Captions match the images (including noting the fixed tab bar drawn mid-page in the 390 full-page Create account
  capture).
- Kavin's UI rule holds: no copy, step-order, or tap-count changes; `< Account` back links kept; key actions stay in
  place; submit taps show an immediate response.

### 12. Generate 6-word passphrase current state: acceptable interim state

Catching the rejection in `PassphraseField.tsx:59-60` removes the unhandled promise rejection and restores the button
immediately so the user can retry or type a passphrase manually. Leaving out a new error sentence until the
coordinator/owner approves copy is acceptable.

### 13 & 14. Static checks and merge fit: pass

- `npm run typecheck`: pass
- `LINT_BASE=587fd104 npm run lint:changed`: pass (4 changed files)
- `npx prettier --check`: pass (5 changed files)
- `npx vitest run apps/web/src/sync apps/web/src/features/account --maxWorkers=2`: pass (23 files, 349 tests)
- `npm run build`: pass (`496eec7e`)
- `npm run check:bundle`: pass (`15.78 KB` headroom under 200 KB gzip budget)
- `npm run perf:chunks`: pass (11/13 initial JS chunks, 195 lazy JS chunks, 1 WASM, Today-cards depth 3/4, 0 cycles)
- `git merge-tree --write-tree 496eec7e <ref>`:
  - `refs/coord/batch18` (`587fd104`): clean, exit 0 (`007b61e5`)
  - `origin/Kav1n/test-as177` (`cd1d2ba1`): clean, exit 0 (`7a981984`)
  - `origin/Kav1n/segctrl-ro` (`d6af4722`): clean, exit 0 (`3e70bc9a`)
  - `origin/Kav1n/fix-onboarding-footer` (`9fad3199`): clean, exit 0 (`2fffe0b7`)
  - `origin/Kav1n/fix-askai-shift` (`bc964cd2`): clean, exit 0 (`32e27740`)

## Findings

### Minor

1. **Two `syncNow()` callers still have no rejection handler** (`apps/web/src/features/account/AccountPage.tsx:184-192`
   and `apps/web/src/features/account/flows/ManageFlows.tsx:981`). Keeping `syncNow` rejecting is right for
   `DiagnosticsPage.tsx:364-368`, and normal signed-in sessions already loaded `lifecycle.ts` at boot. However, if a
   signed-in tab boots while offline and `start.ts:46-56` backs off via `retryLoadLater`, tapping `Sync now` before
   the retry succeeds still raises an unhandled rejection. Catching silently at those two call sites (mirroring
   `PassphraseField.tsx:59-60`, and skipping `setSummaryTick` on failure in `AccountPage`) closes both sites with no
   new copy.

### Nits

1. **No unit test for operation-level throws after a successful import** (`apps/web/src/sync/index.test.ts`). The code
   in `apps/web/src/sync/index.ts:90-101,133-141` is right (verified by probe), and adding one short test locks that
   guarantee against future edits to `withAccount`.
2. **Pre-existing omission in forwarding test** (`apps/web/src/sync/index.test.ts:40-62`). `forwards every account
   operation` omits `checkAccountPassphrase` (it is covered under the load-failure test at `:129`).

## Commands

| # | Command | Start (UTC) | Load at start | Result |
| --- | --- | --- | --- | --- |
| 1 | `awk` line-length check on `docs/notes/SYNC-IMPORT-FAIL.md` | `08:18:40Z` | `13.62` | 0 lines > 120 |
| 2 | `npx prettier --check` (5 changed files) | `08:18:40Z` | `13.62` | Pass |
| 3 | `LINT_BASE=587fd104 npm run lint:changed` | `08:18:40Z` | `13.62` | Pass (4 files) |
| 4 | `git merge-tree --write-tree 496eec7e` (5 target refs) | `08:18:40Z` | `13.62` | All 5 clean (exit 0) |
| 5 | `npm run typecheck` | `08:18:48Z` | `13.33` | Pass |
| 6 | `npx vitest run apps/web/src/sync apps/web/src/features/account --maxWorkers=2` | `08:19:07Z` | `13.90` | 23 files, 349 passed |
| 7 | Throwaway Vitest probe (`withAccount` op throw + log privacy) | `08:20:16Z` | `14.86` | Verified; deleted |
| 8 | Mutation test (drop `withAccount` from `signIn`, `index.test.ts`) | `08:20:19Z` | `14.86` | Caught by 3 tests; restored |
| 9 | `nice -n 10 npm run build` (`496eec7e`) | `08:20:31Z` | `13.16` | Pass |
| 10 | `npm run check:bundle` | `08:20:35Z` | `13.16` | PASS (15.78 KB headroom) |
| 11 | `npm run perf:chunks` | `08:20:37Z` | `12.43` | Pass (11/13 initial chunks) |
| 12 | `e2e/sync-import-fail.spec.ts` (`496eec7e`, all 3 projects) | `08:20:47Z` | `12.86` / `12.34` / `12.92` | 1/1 passed on all 3 |
| 13 | `e2e/account-safety.spec.ts` (`496eec7e`, all 3 projects) | `08:21:33Z` | `12.62` / `14.64` / `19.24` | 4/4 passed on all 3 |
| 14 | `e2e/account-flows.spec.ts` (`496eec7e`, all 3 projects) | `08:24:05Z` | `19.00` / `17.89` / `18.97` | 7/7 passed on all 3 |
| 15 | `nice -n 10 npm run build` (`587fd104` temporary checkout) | `08:27:55Z` | `20.34` | Pass |
| 16 | `e2e/sync-import-fail.spec.ts` (`587fd104`, all 3 projects) | `08:27:58Z` | `20.34` / `21.97` / `21.67` | Failed on all 3 (as expected) |
| 17 | Restore `496eec7e` + `nice -n 10 npm run build` | `08:29:06Z` | `21.30` | Pass; tree clean |

All Playwright commands ran under `nice -n 10 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1
--reporter=line` with `E2E_PORT=4959` and no `heavy.sh`. `test-results/` and `playwright-report/` were deleted after
each batch.
