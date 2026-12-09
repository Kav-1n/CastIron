# B16-SYNC: sync nits, sign-out intent, recovery-kit link, single chunk-error log

- **Branch:** `Kav1n/b16-sync`, base `8a02a8b` (`refs/coord/batch15b`). Worker: Claude Opus.
- **Sources:** Q3F-1s-check2 (Nit 1, Nit 2, finishMerge), Q3F-1 review m-4 (recheck m-1), Q4 review Q4-BUG-2, R1 review
  m-1 / K72.
- **Outcome:** all six items done (a to f). Every behaviour change has a test that fails on the base code and passes on
  the fix; item c is a move with no behaviour change, covered by the existing tests unchanged.

## Commits

Branch `Kav1n/b16-sync`, from `refs/coord/batch15b` (`8a02a8b`):

| SHA       | Commit                                                                                                      | Items   |
| --------- | ----------------------------------------------------------------------------------------------------------- | ------- |
| `cfc958e` | fix(sync): back off exponentially while a Merge stays pending; no retry after stop; move finishMerge to merge.ts | a, b, c |
| `75fd108` | fix(account): mark sign-out intent only after a sign-out succeeds; recovery-kit link gets a 44 px target    | d, e    |
| `4ada894` | fix(app): log a failed lazy chunk once through onCaughtError (K72)                                          | f       |
| `c28875e` | test(e2e): Q4-BUG-2 reflow test runs and passes; drop its exclusion                                         | e       |

This note is the `docs(notes)` commit on top.

## Per item: change and proof

"Base" is the code at `8a02a8b`. For each fail-before proof I saved the fixed file, put the base version back with
`git show 8a02a8b:<path> > <path>`, ran the new tests, restored the fixed file and checked it with `cmp`.

| Item | Change | Proof (base → fix) |
|---|---|---|
| **a. Nit 1** (exponential backoff while a Merge stays pending) | `sync/engine.ts` `runOnce`: `attempt = 0; clearRetry();` now runs only after the `firstSyncPending` check, so a run that ends with the flag set again backs off from the current attempt instead of from zero. | New unit `engine.test.ts` › "backs off exponentially while every run ends with the Merge flag set again (nit 1)": a fetch wrapper sets the flag after the push of the first two runs (the second run gets a new record when its pull answers, since the first run's record is on the server and the Merge queues nothing). With `random` 0.5 the backoff timers are **base `[2000, 2000]` → fix `[2000, 4000]`**; the third run ends `upToDate` with the flag false. |
| **b. Nit 2** (no retry timer after stop) | `engine.ts` `run()` catch: `if (active()) scheduleRetry();` (`publishRetrying` already checked `active()`). | New unit › "leaves no retry timer when a run throws after stop() (nit 2)": the crypto factory calls `engine.stop()` and throws. **Base: `vi.getTimerCount()` 1 → fix 0.** |
| **c. finishMerge moved** | `finishMerge(db, now, details = {})` now lives in `sync/merge.ts`. `completeMerge` calls it after its pull (log `merge.done {dropped, queued}`); the engine's 410 path imports it and calls `finishMerge(db, now(), { resync: true })` (log `merge.done {dropped, queued, resync: true}`, as before). `engine.ts` no longer imports `enqueueAllSynced`, `dropLocalCheckIns` or `setFlag`. | No behaviour change. The existing `merge.test.ts`, `engine.test.ts` and `engine.backlog.test.ts` tests pass unchanged (the 410 resync tests cover the engine path, the Merge tests cover `completeMerge`), so no new test was needed. |
| **d. m-4** (sign-out intent timing) | `flows/ManageFlows.tsx` `SignOutFlow`: `markSignOutIntent()` runs only after `signOut({ removeData: false })` returns ok, before the toast and the navigation to `/account`. A remove-all sign-out sets no mark: it leaves no account, which `/account` shows as local-only and clears the mark for anyway. `flows/AccountFlowPage.tsx`: the mark-on-open effect and its cleanup are gone; instead, any account flow page clears the mark once the identity is signed in, which is where sign-in, sign-up and recover end before they move on (`AccountPage` still clears it when it renders signed in, as before). `signOutIntent.ts`: doc comments only. | New units in `AccountPage.states.test.tsx`: "a 401 while the sign-out flow is open keeps the session-ended warning on /account"; "opening and leaving the sign-out flow without signing out leaves no mark"; "signing in again on an account flow page drops the mark of an earlier sign-out". **Base: 3 fail, 7 pass → fix: 10/10.** The existing "after a sign-out the user chose, shows calm news…" test (the chosen sign-out keeps the calm copy) and "leaving the sign-out flow still signed in drops the mark…" pass unchanged on both. |
| **e. Q4-BUG-2** (recovery-kit link target) | `AccountPage.tsx`: the "Forgot passphrase? Use recovery kit" `Link` gains `inline-flex min-h-[44px] items-center`; nothing else in the file changed. The class is split over two string lines to stay under 120 characters. `e2e/a11y/reflow.spec.ts`: the Q4-BUG-2 `test.fixme` is now a passing `test` (height and width ≥ 44), and the 390×844 sweep no longer filters the link out. | Box measured by the picture probe: **base 230×17 px → fix 230×44 px** at 390×844 (light and dark); at 320×568 with 200% text the link is one 238×126 px block instead of three inline line boxes, with no horizontal overflow. E2E results below. |
| **f. K72** (double chunk-error log) | New `apps/web/src/lib/caughtErrors.ts`: `CHUNK_BOUNDARY_MARK` (a symbol), `isMarkedChunkBoundary` and `onCaughtError(error, errorInfo)`, which returns without logging when `errorInfo.errorBoundary` is an instance of a marked class and otherwise calls `console.error(error)`, as React's `defaultOnCaughtError` does. `quietLazy.ts`: marker only, `static readonly [CHUNK_BOUNDARY_MARK] = true` on `ChunkBoundary` (plus its import). `main.tsx`: `createRoot(container, { onCaughtError })`. | New unit `lib/caughtErrors.test.tsx` (5 tests), including a failing `retryableLazy` card in a host boundary rendered with and without the handler. **Base `quietLazy.ts` (no marker): "logs the chunk error once" fails with 2 logs → fix: 5/5.** Browser probe (below): **2 → 1**. |

### Console counts (K72 browser proof)

A throwaway probe (`e2e/zz-b16-probe.spec.ts`, not committed and deleted) aborted `**/assets/NutritionCard-*.js` with
`internetdisconnected`, opened `/today` with service workers blocked, waited for "Try again" plus 2 s, and listed every
`console.error`. Desktop Chromium, production builds.

| Build | `TypeError: Failed to fetch dynamically imported module …NutritionCard-….js` | `Failed to load resource: net::ERR_INTERNET_DISCONNECTED` (browser) |
|---|---|---|
| Base (batch15b build, before any change in `main.tsx` or `quietLazy.ts`) | **2** | 2 |
| Fix | **1** | 2 |

The two "Failed to load resource" lines are the browser's own, for the aborted fetch and the one automatic re-import
(K44); React does not log them.

### Whether the sign-out mark can go

No. The engine still records no sign-out reason: a chosen sign-out and a 401 both leave the identity with
`signedIn: false`, and `lifecycle.ts` publishes `signedOut` for both (no `reason` field in `SyncIdentity`, the sync
state or the status). Keep the mark until the identity stores why it was signed out.

## Pictures

`.shots/B16-SYNC/index.html`: before and after side by side, `/account` signed out at 390×844 light and dark and at
320×568 with 200% text, the link box outlined in magenta (an injected style; the page ran with `bypassCSP`). The before
pictures were taken on the batch15b build before any `AccountPage.tsx` change was built. The folder also holds the
measured boxes and the console lists as JSON.

## Checks

Load is the 1-minute load average from `uptime` (8 cores, shared server).

| Command | Result | Load |
|---|---|---|
| `npx prettier --check` (13 changed and new files) | clean | ~25 |
| Added lines over 120 characters | none | n/a |
| `npm run typecheck` | clean | 27 |
| `LINT_BASE=8a02a8b npm run lint:changed` (14 files) | clean (a first run found one `await-thenable` in the new nit 2 test; fixed) | 27 |
| `npx vitest run apps/web/src/sync apps/web/src/features/account apps/web/src/lib/caughtErrors.test.tsx apps/web/src/lib/quietLazy.test.tsx --maxWorkers=2` | 24 files, 354 tests passed | 30 → 42 |
| `npm run build` | ok | 41 |
| `npm run check:bundle` | PASS, within the 200 KB gzip budget (12.05 KB headroom) | 41 |

E2E, one spec file per run, `nice -n 10 timeout 1500 npx playwright test e2e/<spec>.spec.ts --project=<p> --workers=1
--retries=0 --trace=off --reporter=line`, `E2E_PORT=4945`, on the fix build:

| Spec                      | Project          | Passed | Failed | Skipped | Load at start → end |
| ------------------------- | ---------------- | -----: | -----: | ------: | ------------------- |
| `account-flows.spec.ts`   | desktop-chromium |      7 |      0 |       0 | 48.8 → 37.5         |
| `account-safety.spec.ts`  | desktop-chromium |      4 |      0 |       0 | 37.5 → 40.2         |
| `a11y/reflow.spec.ts`     | desktop-chromium |      6 |      0 |       2 | 40.2 → 40.3         |
| `chunk-unload.spec.ts`    | desktop-chromium |      3 |      0 |       1 | 40.3 → 42.1         |
| `nutrition-today.spec.ts` | desktop-chromium |      3 |      0 |       0 | 42.1 → 48.2         |
| `sync.spec.ts`            | desktop-chromium |      4 |      0 |       1 | 48.2 → 52.3         |
| `account-flows.spec.ts`   | iphone-webkit    |      7 |      0 |       0 | 52.3 → 53.5         |
| `a11y/reflow.spec.ts`     | iphone-webkit    |      6 |      0 |       2 | 53.5 → 41.4         |

The Q4-BUG-2 test now runs and passes in both projects. The two reflow skips are the existing `test.fixme` tests for
Q4-BUG-4 and K56, which are not part of this task. The chunk-unload skip is the WebKit-only unload race on Chromium,
and the sync skip is the WebKit-only keepalive test on Chromium. Every run passed on its first try, so nothing was
rerun.

`test-results/` was deleted after the runs.

## Files changed

- `apps/web/src/sync/engine.ts`, `apps/web/src/sync/merge.ts`, `apps/web/src/sync/engine.test.ts`
- `apps/web/src/features/account/flows/ManageFlows.tsx`, `flows/AccountFlowPage.tsx`, `signOutIntent.ts`,
  `AccountPage.states.test.tsx`
- `apps/web/src/features/account/AccountPage.tsx` (the recovery-kit `Link` class only)
- `apps/web/src/main.tsx`, `apps/web/src/lib/quietLazy.ts` (marker only), new `apps/web/src/lib/caughtErrors.ts` and
  `caughtErrors.test.tsx`
- `e2e/a11y/reflow.spec.ts` (the Q4-BUG-2 test and its exclusion only)
- `docs/notes/B16-SYNC.md`

No account E2E spec needed a change: the only one that checks the intent (`account-flows`, "You're signed out" after a
chosen sign-out) follows a successful sign-out, which still marks it before `/account` renders.

## Decisions

- **Clear on sign-in, sign-up and recover in `AccountFlowPage`, not `AuthFlows.tsx`.** `AuthFlows.tsx` is outside this
  task's files. All three flows end signed in while their flow page is still open, so one effect there (clear when the
  identity is signed in) covers them, and also covers a sign-up that leaves from its recovery-kit step without visiting
  `/account`.
- **No mark for a remove-all sign-out.** `/account` clears the mark when no account is left, so setting it would only
  be undone.
- **The marker symbol lives in `caughtErrors.ts`**, not `quietLazy.ts`: `main.tsx` imports the handler, and taking the
  symbol from `quietLazy.ts` would pull the lazy-loading code (now in the `shell-shared` chunk) into the entry chunk.
  `quietLazy.ts` imports the symbol.
- **The handler skips every error a `ChunkBoundary` catches**, not only chunk errors: `ChunkBoundary` always hands the
  error on to the host boundary, which logs it once, so a crash inside a lazy card is still logged exactly once.

## Open issues and follow-ups

- The sign-out mark stays until the engine records the sign-out reason (above). The cross-tab stale-mark path from the
  Q3F-1 review (sign in again in another tab, then a 401 in this tab before it shows `/account` or an account flow page
  signed in) remains; `sessionStorage` is per tab.

## Fix round (review at `389295e`: PASS WITH NITS, 0 blocking, 0 major, 1 minor, 2 nit)

All three findings are fixed on `Kav1n/b16-sync`, with no merge and no rebase. The fix-round commits are listed in the
final report to the coordinator.

### Finding 1 (minor): no retry or continue timer after stop() or resign()

- **Change:** `scheduleRetry()` and `scheduleContinue()` in `engine.ts` now start with `if (!active()) return;`. Every
  caller that comes back from an await (`fail()` after `publish()`, `runOnce()` after `db.outbox.count()`, `publish()`
  or `getFlag()`) now arms nothing once the engine has stopped or resigned. A skipped retry does not count as an attempt.
- **engine.ts:536 simplified:** `run()`'s catch is back to a plain `scheduleRetry();`. Its `if (active())` guard is now
  redundant, because the guard sits inside `scheduleRetry()`. The nit 2 test still covers this path.
- **Test:** "arms no retry when stop() lands while a failure awaits its status write (fix round, finding 1)" in
  `engine.test.ts`.
  - The pull answers 500.
  - A spy on `db.outbox.count` calls `engine.stop()` once that response has been served. That is inside `fail()`'s
    `publish()`, after the request and before `scheduleRetry()`.
  - After the stop settles, `vi.getTimerCount()` is 0. Advancing fake timers by `2 × BACKOFF_MAX_MS` starts no pull.
- **Fail before:** with `engine.ts` from `2d593ca` the test fails with "expected 1 to be +0" (`vi.getTimerCount()`).
  It passes after the fix.
- **Not covered by its own test:** the continue path. Reaching it needs a backlog at the round cap. It goes through
  the same guard, in the same two lines.

### Finding 2 (nit): the component stack in development

- **Change:** in `caughtErrors.ts`, a development build with a non-empty `errorInfo.componentStack` logs
  `console.error(error, '\nThe above error was caught by an error boundary at:' + stack)`. That is still one call per
  caught error.
- **Production is unchanged:** it logs exactly `console.error(error)`. `import.meta.env.DEV` is false there, so the
  branch is removed from the bundle; `check:bundle` headroom is unchanged at 12.05 KB.
- **Tests:** two new tests in `caughtErrors.test.tsx` set the flag with `vi.stubEnv('DEV', true | false)` and undo it
  with `vi.unstubAllEnvs()`.
  - Development: one call, with the error first and the stack second.
  - Production: the calls are exactly `[[error]]`.
- **Fail before:** with `caughtErrors.ts` from `2d593ca`, the development test fails because there is no second
  argument. The production test passes both before and after.

### Finding 3 (nit): a remove-all sign-out sets no mark

- **Test:** a new test in `AccountPage.states.test.tsx`, "B16-SYNC fix round (finding 3): a sign-out that removes all
  data never sets the sign-out mark".
  - It runs the real flow: "Remove all data from this device", then Sign out, then "Sign out & remove data", with
    `signOut` mocked to delete the database.
  - It asserts that `signOut` got `{ removeData: true }`.
  - It asserts that `Storage.prototype.setItem` was never called with `castiron.signOutIntent`, and that the key is
    unset at the end. The first check watches the writes, because `/account` would clear a mark anyway once no account
    is left.
- **No code change:** the behaviour was already right.
- **Break proof:** with `markSignOutIntent();` added before `if (removeData)` in `ManageFlows.tsx`, the test fails with
  "expected [ [ 'castiron.signOutIntent', '1' ] ] to deeply equal []". The file was restored afterwards and does not
  appear in `git diff`.

### Fix-round checks

| Command                                                                                     | Result                                                          | Load (1 min) |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -----------: |
| `vitest run src/sync/engine.test.ts -t "finding 1"` on the old `engine.ts`                  | 1 failed (expected 1 to be +0)                                  |         35.4 |
| `vitest run` caughtErrors and AccountPage.states, with old `caughtErrors.ts` and broken flow | 2 failed, 16 passed (the two new tests)                         |         27.6 |
| `vitest run` engine, caughtErrors and AccountPage.states (`--maxWorkers=2`)                 | 3 files, 45 passed                                              |         29.4 |
| `npx prettier --check` on the 5 changed files                                               | clean (after `--write` on `caughtErrors.test.tsx`)              |         26.2 |
| Added lines over 120 characters                                                             | none (the longest is exactly 120)                               |            — |
| `npm run typecheck`                                                                         | pass                                                            |         26.2 |
| `LINT_BASE=8a02a8b npm run lint:changed`                                                    | pass (13 files)                                                 |         27.2 |
| `vitest run --maxWorkers=2 src/sync src/features/account caughtErrors quietLazy`            | 24 files, 358 passed                                            |  28.3 → 36.6 |
| `npm run build`                                                                             | pass                                                            |         36.6 |
| `npm run check:bundle`                                                                      | PASS, 12.05 KB headroom                                         |         37.8 |
| `e2e/sync.spec.ts`, desktop-chromium, `--workers=1`, `nice -n 10`                           | 4 passed, 0 failed, 1 skipped (the WebKit-only keepalive test)  |  37.4 → 38.3 |
| `e2e/account-flows.spec.ts`, desktop-chromium, `--workers=1`, `nice -n 10`                  | 7 passed, 0 failed, 0 skipped                                   |  38.3 → 51.8 |

`test-results/` was deleted after the runs.

## Test fix (batch 16 trial)

**Cause.** In the batch 16 trial merge, run at load 35, `engine.test.ts` "backs off exponentially while every run
ends with the Merge flag set again (nit 1)" failed inside `until()`. The message was "hits 1, syncing, timers [2000]:
expected false to be true", which means the retry had not reached its push yet. `until()` gave up after 50
`settle()` calls (1,000 `setImmediate` turns). WebCrypto and fake-indexeddb finish in no fixed number of turns, so a
turn count is no time bound: under load the chain needs more turns than that.

**Change (test only, `engine.test.ts`).**

- `until()` now keeps settling until `done()` holds or 10 s of real time pass (`UNTIL_MS`, read from
  `performance.now()`, which is not in the `toFake` list). It then asserts with the trace, as before.
- It still advances no fake timers, so the backoff delays the test checks stay exact. `vi.waitFor` is not used,
  because it advances fake timers.
- All five `until()` waits in this describe use it (`:458`, `:464`, `:469`, `:490`, `:516` after the change).
- No other fixed-turn wait that B16-SYNC added needs this:
  - The one `settle()` at the end of the "finding 1" test comes before a check that no pull happens. That checks an
    absence, and there is no condition to wait for.
  - The new `caughtErrors` and `AccountPage.states` tests use `findBy*` and `vi.waitFor`, which are already bounded
    by time.

**Proofs.** All Vitest runs use `--maxWorkers=2`; the load is the 1-minute average.

- Mutation: `attempt = 0` before the Merge-flag backoff in `engine.ts` (the behaviour before nit 1). The nit 1 test
  fails with `expected [ 2000, 2000 ] to deeply equal [ 2000, 4000 ]` (load 12.6).
- After `git checkout -- engine.ts`, `git diff` on `engine.ts` is empty and the file passes, 27 of 27 (load 12.8).
- Probe: each request in the nit 1 test spends 300 ms of real time over `setImmediate` turns.
  - With the old `until()`, it fails with `hits 0, syncing, timers []`, at the first wait (load 13.3).
  - With the new `until()`, it passes (load 13.3).
- `heavy.sh` loop, `engine.test.ts` 10 times in a row: 10 of 10 passed, 27 tests each, 2.0–2.7 s per run
  (load 11.6–13.9).
- `vitest run apps/web/src/sync/`: 18 files, 307 passed (load 12.6).
- `npx prettier --check` on `engine.test.ts`: clean. Added lines over 120 characters: none.
- `npm run typecheck`: pass (load 12.3). `LINT_BASE=8a02a8b npm run lint:changed`: pass, 13 files (load 14.3).

The probe was a scratch edit and is not committed. The server was quiet during these runs (load 12 to 14 against 35
in the trial), so the 10-run loop alone does not reproduce the trial's load. The probe stands in for it: it slows
every request by a fixed amount of real time. Under that slowdown the old turn-count bound runs out before the sync
chain finishes, as in the trial (where it ran out at the second wait), and the new time bound passes.
