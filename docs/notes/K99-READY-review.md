# K99-READY review

- Reviewer: Antigravity (Orca task `task_68a64b7f48a0`, dispatch `ctx_804543fe1414`), 2026-12-10, 13:03–13:45 UTC.
  Paused for the batch 19 gate from 13:08 to 13:31, with reading only during the pause.
- Under review: `Kav1n/k99-ready` at 1df2f851 (a9440473, 2e23cd8a, b08598e1, 1df2f851), compared with batch 18
  `587fd104`. Worktree ui-refresh-a, branch `Kav1n/k99-ready-review`, `E2E_PORT=4971`.

**Verdict: PASS WITH NITS (0 blocking / 0 major / 0 minor / 2 nits).** The ready timers of both workers now have the
watchdog's late check. Behaviour on a page that was not suspended is the same as before. In a real browser, the
lid-close probe drops the worker on 587fd104 and keeps it on 1df2f851, in both engines. Every check passes, and the
branch merges cleanly into batch 20.

## Summary

| # | Check | Result |
|---|---|---|
| 1 | Scope, constants, unchanged paths, no stray timers | OK |
| 2 | Clock choice: suspension, wall-clock changes, hidden tabs | OK, no real risk (analysis below) |
| 3 | Crypto decision, second constant, header comments | OK |
| 4 | Tests, fail-before, mutations | OK; `>=` at the threshold survives (nit 1) |
| 5 | prettier, typecheck, lint:changed, Vitest db + sync | clean; 49 files, 798 passed |
| 6 | Real-browser probe (`page.clock.fastForward`) | tip keeps the worker; 587fd104 drops it (both engines) |
| 7 | Build, bundle, 4 specs × 2 projects | all pass; initial route unchanged |
| 8 | Merge fit (7 refs) | rc 0, no shared files |

## Findings

### Nit 1: the threshold is not pinned by a test

Changing `>` to `>=` in `catalogWorker.ts:154` (mutant C2) or in `crypto-client.ts:116` (mutant K2) fails no test.
No test fires a timer exactly `WATCHDOG_LATE_MS` / `READY_LATE_MS` late. Also, the two on-time crypto tests
(`crypto-client.test.ts:151` and `:163`) fake only `setTimeout` and `clearTimeout`. So the on-time branch reads the
real `Date.now()`, about 30 s before `due`, never a lateness near 0. The difference is 1 ms of lateness and harmless
in practice. A boundary test would pin it: a lateness of exactly 10 000 ms drops the worker, and 10 001 ms re-arms
it. This could go in a later test task.

### Nit 2: two prose lines in the author's note are over 120 characters

`docs/notes/K99-READY.md:46` and `:50` are 126 characters each (the full test names). Wrapping them, or shortening
them to "the two K99-READY tests", would fix it.

### Observations (no count)

- The merge-tree ids in the author's note (`352dc4a4a8` for batch19, …) differ from mine (`1791c93bfe`, …). Both
  report rc 0. The ids probably differ because the author ran the merge before committing the note. That does not
  affect the result.
- Bundle: I measured the same initial route on both builds, 564.50 KB raw / 184.23 KB gzip / 15.77 KB headroom. The
  author reported +0.01 KB of headroom and called it chunk-hash variance; my delta is 0.00. The lazy chunks match
  the note: `catalogWorker` 2 096 → 2 072 B and `transport` 6 749 → 6 831 B (+82 B).

## Check 1: scope and unchanged paths — OK

`git diff --stat 587fd104..1df2f851` touches only `catalogWorker.ts` (+12/−10), `catalogWorker.test.ts` (+34),
`crypto-client.ts` (+21/−8), `crypto-client.test.ts` (+32) and the note. `READY_TIMEOUT_MS` (30 000),
`WATCHDOG_MS` (60 000) and `WATCHDOG_LATE_MS` (10 000) are unchanged. `HEARTBEAT_MS`, budgets and configs are
untouched.

Paths before and after, catalog worker (`catalogWorker.ts:131-203`):

| Path | 587fd104 | 1df2f851 |
|---|---|---|
| ready timer, on time | `fail({reason:'timeout', phase:'ready'})` | the same (`:155` with `phase` = `'ready'`) |
| ready timer, > 10 s late | the same fail | fresh 30 s ready window (`:154`) |
| `ready` message | `armWatchdog()` (clears the ready timer) | the same: `armTimer(WATCHDOG_MS,'load')` clears it first |
| heartbeat / log after ready | re-arm the watchdog | the same |
| heartbeat / log before ready | ignored by the timer | the same (`:171`, `:174`) |
| watchdog, on time / late | fail `phase:'load'` / fresh window | the same (one function now) |
| `done`, `unavailable`, `error` reply, `error`, `messageerror`, post failure | `finish`/`fail` | unchanged |

- Log lines: the same `worker.failed` codes and data in every case.
- Nothing can re-arm after settling. `finish()` clears the timer (`:141`) before `terminate()`. A timer that has
  already fired has nothing left to clear. Its callback runs only if the timer was still live, so it never runs
  after `finish`.
- At most one timer exists at a time, because `armTimer` always calls `clearTimer()` first (`:151`). Mutant C4,
  which removes that clear, fails 4 tests.

Crypto worker (`crypto-client.ts:84-124`):

- An on-time ready timer still calls `stop('readyTimeout')`.
- The `ready` message clears the timer (`:87`). So do `stop()` (`:101`) and therefore `terminateCrypto()`, `error`
  and `messageerror`.
- `armReadyTimer` runs only at start and from its own callback. Its `clearTimeout` therefore never meets a live
  handle, so mutant K4, which removes it, is equivalent and survives. Keeping the clear is defensive and costs
  nothing.
- After `stop()` the timer is cleared, so no callback can re-arm a stopped worker.
- The in-flight race (`gone`) and the stale-client rejection are unchanged.

## Check 2: the clock — `Date.now()` is the right one

- **Suspended iPhone page.** iOS suspends the WebContent process of a page that is in the background or locked.
  WebKit's DOM timers run on WTF `MonotonicTime`, which on Darwin is `mach_absolute_time()`. That clock does not
  advance while the device sleeps. I took this from secondary summaries of WTF and Apple's documentation and did not
  re-read `Source/WTF/wtf/MonotonicTime.h` here. After a lock, two outcomes are possible:
  - If the process was suspended while the device stayed awake, the overdue timer fires as soon as the page resumes.
  - If the device slept, the timer fires after its remaining monotonic time.

  In both cases `Date.now()`, the wall clock, includes the whole lock, so `Date.now() - due` is at least the time
  spent asleep or suspended, and the timer re-arms. A monotonic clock such as `performance.now()` would miss the
  sleep in the second case. Whether the HR-Time monotonic clock ticks during sleep varies by platform
  (https://w3c.github.io/hr-time/). So the wall clock is the one clock that counts suspension on both engines, as
  the batch 18 watchdog already assumed.
- **Wall-clock change.**
  - A forward step of more than 10 s during a window gives one extra fresh window. A dead worker is then dropped up
    to 30 s later; that is bounded and harmless.
  - A backward step makes `Date.now() - due` more negative. The timer itself runs on monotonic time and fires on
    schedule, so the worker is dropped on time, exactly as before.
  - A main-thread task that blocks for more than 10 s also re-arms. That is benign: the worker gets more time, never
    less.
- **Hidden desktop tab (Chrome).** Sources: https://developer.chrome.com/blog/timer-throttling-in-chrome-88 and
  https://developer.chrome.com/blog/background_tabs.
  - Standard throttling aligns timers in a hidden page to 1 s, which never reaches the 10 s margin.
  - Intensive wake-up throttling aligns timers to 1 minute. It needs a page hidden for 5 minutes (shortened for
    loaded pages in later Chrome versions), silent for 30 s, and a timer **chain count ≥ 5**.
  - Under 1-minute alignment, a 30 s ready timer would fire about 30 s late at every wake-up and re-arm each time.
    So the PERF-K99 review's on-boundary argument for the 60 s watchdog does not carry over to the 30 s ready
    window.
  - That only happens once the chain reaches 5, though. Each ready timer starts a fresh chain: the catalog worker
    starts from an idle callback and `import().then`, and the account flows start from user events. I did not check
    every engine call site of `getCrypto()`. Only a late re-arm extends the chain, so a dead worker reaches that
    state only after several real stalls of more than 10 s (a frozen tab) while hidden.
  - Once the tab is visible, throttling stops. The pending timer fires, re-arms at most once, and then drops the
    worker within one 30 s window.
- **What waits on a dead worker in a hidden tab.**
  - The catalog load is a background job: food search shows "loading" until the drop and the in-process fallback.
  - The sync engine's run waits in a hidden tab, where nothing user-facing needs it, and fails into its backoff
    after the tab is visible again.
  - The account flows that reach `getCrypto` through `account.ts:125` are user-driven on a visible page, so their
    timers are not throttled.

  **Judgement: no real risk.** Before this change, the same rare case dropped the worker while the tab was hidden;
  now it drops it within about 30 s of the tab becoming visible.

## Check 3: the crypto decision — sound

- `getCrypto()` serves the account flows through `account.ts:125` (sign-up, sign-in, passphrase, recovery key) as
  well as the engine (`engine.ts:156`).
- Without the check, locking the phone for more than 30 s during a cold start would reject a sign-in with
  `readyTimeout` and log a spurious `engine.runFailed`. With it, a healthy worker survives, and a truly dead one is
  dropped one window later. The engine's backoff retry still covers that case.
- A separate `READY_LATE_MS` follows the existing pattern: each file already has its own `READY_TIMEOUT_MS`. It also
  keeps the lazy `transport` chunk from importing `db/catalogWorker.ts`. A shared `lib/` constant would be tidier,
  but it is not needed.
- Both header comments match the code: `catalogWorker.ts:16` and `:48-52`, and `crypto-client.ts:6-10` and `:45-49`.

## Check 4: tests — faithful; one gap (nit 1)

- **How the tests simulate suspension.** `vi.setSystemTime` moves `Date` without firing timers
  (https://vitest.dev/api/vi.html#vi-setsystemtime: with fake timers it "simulates a user changing the system clock
  … however, it will not fire any timers"). The tests then advance the timers by one window, so the overdue timer
  fires late. That matches the first iPhone case in check 2. The second case (the timer fires later, but `Date`
  includes the sleep) gives the same `Date.now() - due` and needs no separate test.
- **The brief's third case**, an on-time ready timer with no `ready` that still fails with `phase: 'ready'`, is
  covered by tests that already existed at 587fd104:
  - `drops a worker that never posts ready, after READY_TIMEOUT_MS` (`catalogWorker.test.ts:248`);
  - `does not let heartbeats or log lines before ready stand in for ready` (`:262`);
  - `drops a worker that never posts its ready message` (`crypto-client.test.ts:150`).
- **Mutations.** I applied each to the tip source, ran the test file with `--maxWorkers=1`, and restored the file
  with `git checkout`. None was committed. C0 and K0 are the 587fd104 source; K0 also has `READY_LATE_MS` appended
  so that the test imports resolve.

| Mutant | Change | Failed | Caught by |
|---|---|---|---|
| C0 | `catalogWorker.ts` at 587fd104 | 2/22 | both new K99-READY tests |
| C1 | re-arm keeps the remaining time (`max(1, due + waitMs − now)`) instead of a fresh window | 1/22 | `drops a worker that still never posts ready after a late ready re-arm…` |
| C2 | `>=` for `>` | 0/22 | **survives** (nit 1) |
| C3a | late check only in the load phase | 2/22 | both new K99-READY tests |
| C3b | late check only in the ready phase | 1/22 | `gives a fresh window when the watchdog fires late…` |
| C4 | no `clearTimer()` before re-arming | 4/22 | `drops a worker that goes silent after ready…`, `never drops a slow load…`, `counts log lines…`, watchdog late test |
| C5 | late re-arm switches the phase to `'load'` | 1/22 | `drops a worker that still never posts ready after a late ready re-arm…` |
| K0 | `crypto-client.ts` at 587fd104 | 2/14 | both new K99-READY tests |
| K1 | re-arm keeps the remaining time instead of a fresh window | 1/14 | `drops a worker that still never posts ready after a late ready re-arm…` |
| K2 | `>=` for `>` | 0/14 | **survives** (nit 1) |
| K3 | no late check | 2/14 | both new K99-READY tests |
| K4 | no `clearTimeout` before re-arming | 0/14 | survives; equivalent mutant (no live handle can exist, see check 1) |

## Check 6: real-browser probe — the fix works in both engines

The scratch spec `e2e/zz-k99-ready-probe.spec.ts` was deleted after the runs. Its steps:

1. `serviceWorkers: 'block'`; `page.clock.install()` before `goto('/today')`.
2. Hold `**/assets/catalog.worker-*.js` with a route.
3. Once the worker script has been requested, call `page.clock.fastForward(50_000)`. Playwright describes this as
   "equivalent to user closing the laptop lid for a while and reopening it later"
   (https://playwright.dev/docs/api/class-clock#clock-fast-forward). 50 s covers the 30 s window plus the 10 s margin.
4. Wait 1.5 s, read the `catalog` lines from the diagnostics store, then release the script and wait for
   `catalog/updated`.

| Build | Project | Clock jump | Lines at release | Final lines | Result |
|---|---|---|---|---|---|
| 1df2f851 | desktop-chromium | 50 003 ms | none | `updated` (200 foods, 142 exercises) | worker kept, no `worker.failed` |
| 1df2f851 | iphone-webkit | 50 011 ms | none | `updated` | worker kept, no `worker.failed` |
| 587fd104 | desktop-chromium | 50 013 ms | `worker.failed {timeout, ready}`, `updated` | same | worker dropped, in-process fallback |
| 587fd104 | iphone-webkit | 50 032 ms | `worker.failed {timeout, ready}`, `updated` | same | worker dropped, in-process fallback |

On 587fd104 the fallback had already finished before the script was released. That is the main-thread parse the
finding describes. The route ran once in every run, so the hold worked in WebKit too. I rebuilt the tip after the
587fd104 probe (13:40:53).

## Check 7: build, bundle and specs

- `npm run build` on the tip: rc 0. `npm run check:bundle`: PASS, 564.50 KB raw / 184.23 KB gzip, 15.77 KB headroom.
- On 587fd104 the numbers are identical, so the initial-route delta is 0.00 KB. Neither edited module is in the
  initial route.
- Lazy chunks: `catalogWorker-*.js` 2 096 → 2 072 B; `transport-*.js` 6 749 → 6 831 B.

| Spec | desktop-chromium | iphone-webkit |
|---|---|---|
| `e2e/db-sw.spec.ts` | 2 passed | 2 passed |
| `e2e/food-search-catalog-ready.spec.ts` | 1 passed | 1 passed |
| `e2e/account-flows.spec.ts` | 7 passed | 7 passed |
| `e2e/journeys/account-sync.spec.ts` | 1 passed | 1 passed |

## Check 8: merge fit

`git merge-tree --write-tree --name-only 1df2f851 <ref>` after `git fetch origin`. Shared files come from `comm` of
each side's diff from the merge base.

| Ref | Tip | rc | Shared files |
|---|---|---|---|
| refs/coord/batch19 | c665230f | 0 | none |
| origin/Kav1n/perf-k96c | f5995e97 | 0 | none |
| origin/Kav1n/clock-parse | df08b630 | 0 | none |
| origin/Kav1n/pal-note | f2f850a0 | 0 | none |
| origin/Kav1n/catalog-notice | 2a956c02 | 0 | none |
| origin/Kav1n/wipe-xtab | a367fbbc | 0 | none |
| origin/Kav1n/test-fd9-type | 51ce6acc | 0 | none |

## Commands

| Start (UTC) | Load | Command | Result |
|---|---|---|---|
| 13:07 | — | `git merge-tree` × 7 (read-only, during the pause) | rc 0, no shared files |
| 13:32:04 | 15.53 | `npx prettier --check` (4 files), `nice -n 10 npm run typecheck`, `LINT_BASE=587fd104 npm run lint:changed` | clean, rc 0, rc 0 (4 files) |
| 13:33:01 | 13.73 | `nice -n 10 npx vitest run apps/web/src/db apps/web/src/sync --maxWorkers=2` | 49 files, 798 passed |
| 13:34:26 | 24.85 | 12 mutants, `npx vitest run <file> --maxWorkers=1` each | table above |
| 13:35:14 | 24.70 | `nice -n 10 npm run build` (tip), `npm run check:bundle` | rc 0, 15.77 KB headroom |
| 13:35:35 | 24.50 | probe, tip, desktop-chromium | 1 passed |
| 13:35:48 | 23.61 | probe, tip, iphone-webkit | 1 passed |
| 13:35:56 | 24.04 | `db-sw.spec.ts`, desktop-chromium | 2 passed |
| 13:36:06 | 25.54 | `food-search-catalog-ready.spec.ts`, desktop-chromium | 1 passed |
| 13:36:14 | 26.36 | `account-flows.spec.ts`, desktop-chromium | 7 passed |
| 13:37:22 | 29.30 | `journeys/account-sync.spec.ts`, desktop-chromium | 1 passed |
| 13:37:52 | 30.18 | `db-sw.spec.ts`, iphone-webkit | 2 passed |
| 13:38:01 | 29.90 | `food-search-catalog-ready.spec.ts`, iphone-webkit | 1 passed |
| 13:38:07 | 29.75 | `account-flows.spec.ts`, iphone-webkit | 7 passed |
| 13:39:33 | 30.89 | `journeys/account-sync.spec.ts`, iphone-webkit | 1 passed |
| 13:40:26 | 32.10 | `nice -n 10 npm run build` (587fd104 sources), `npm run check:bundle` | rc 0, 15.77 KB headroom |
| 13:40:32 | 31.30 | probe, 587fd104, desktop-chromium | `worker.failed` + fallback (expected) |
| 13:40:39 | 29.22 | probe, 587fd104, iphone-webkit | `worker.failed` + fallback (expected) |
| 13:40:53 | 28.83 | `nice -n 10 npm run build` (tip restored) | rc 0 |

- Every Playwright run: `nice -n 10 timeout 900 dbus-run-session -- npx playwright test <spec> --project=<p>
  --workers=1 --retries=0 --trace=off`, with output in `/tmp` (deleted).
- Logs: `.shots/k99-ready-review/` (ignored by git).
- After the runs, the 587fd104 sources were restored with `git checkout`, and the probe spec and `playwright-report`
  were deleted.
- No `heavy.sh` run was needed.

## Follow-ups

- Optional: boundary tests for the late margin in both files (nit 1).
- Optional: wrap `docs/notes/K99-READY.md:46` and `:50` if the note is edited again (nit 2).
