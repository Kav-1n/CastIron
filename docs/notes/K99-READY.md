# K99-READY — Hand-off Note

## Outcome
- **Status:** Complete on branch `Kav1n/k99-ready` (branched from `refs/coord/batch18` at `587fd104`).
- **Summary:** Gave the catalog worker's startup ready timer (`READY_TIMEOUT_MS`, 30 s) the same page-suspension late
  check (`Date.now() - due > WATCHDOG_LATE_MS`, 10 s) as its load watchdog, and applied the matching suspension check
  (`READY_LATE_MS = 10_000`) to the crypto worker's ready timer in `apps/web/src/sync/crypto-client.ts`. On an
  unsuspended page, both workers still drop on schedule with identical error/log shapes (`{ reason: 'timeout', phase:
  'ready' }` and `CryptoWorkerError('readyTimeout')`).

## Files Changed
- `apps/web/src/db/catalogWorker.ts` — unified the ready and load timers into `armTimer(waitMs, phase)` reusing
  `WATCHDOG_LATE_MS` (`10_000`); updated header and `WATCHDOG_LATE_MS` doc comments.
- `apps/web/src/db/catalogWorker.test.ts` — added two unit tests covering a late ready timer re-arm on page suspension
  (resolving once `ready` + `done` arrive) and a worker that still never posts `ready` after re-arm (failing after one
  fresh `READY_TIMEOUT_MS` window with terminate-before-settle ordering and `{ reason: 'timeout', phase: 'ready' }`).
- `apps/web/src/sync/crypto-client.ts` — exported `READY_LATE_MS = 10_000` and replaced the raw ready `setTimeout` with
  `armReadyTimer()`, re-arming a fresh `READY_TIMEOUT_MS` window when `Date.now() - due > READY_LATE_MS`; updated the
  header comment.
- `apps/web/src/sync/crypto-client.test.ts` — added two matching unit tests using fake `Date` + timers for suspended
  ready re-arm and post-re-arm `readyTimeout`.
- `docs/notes/K99-READY.md` — this hand-off note.

No timeout constants (`READY_TIMEOUT_MS`, `WATCHDOG_MS`, `HEARTBEAT_MS`), perf budgets, or Playwright configs were
changed.

## Decisions Made (and Why)
1. **Reuse `WATCHDOG_LATE_MS` and unify `armTimer` in `catalogWorker.ts`:** `WATCHDOG_LATE_MS` (`10_000`) is already
   exported and models the same physical condition (page suspension stalling a `setTimeout` past due). Unifying the
   ready and load timers into `armTimer(waitMs, phase)` keeps the contract in one place, preserves all existing exports,
   and slightly trims the lazy `catalogWorker` chunk raw size (−20 B).
2. **Apply the same check to `apps/web/src/sync/crypto-client.ts`:** `getCrypto()` is not only called by the background
   sync engine (`apps/web/src/sync/engine.ts:156`, which retries with backoff); it is also called directly by
   user-interactive account flows (`apps/web/src/sync/account.ts:125`: sign-up, sign-in, passphrase, recovery key). A
   30 s phone lock during cold crypto-worker startup would reject an interactive account action with `readyTimeout` and
   emit spurious `engine.runFailed` warnings. Because `crypto-client.ts` lives in the lazy sync chunk (`transport`), the
   initial-route JS cost is 0 B. Existing `crypto-client.test.ts` tests that do not fake `Date` continue to pass cleanly
   because unfaked `Date.now() - due` is negative (`<= READY_LATE_MS`).

## Tests & Mutation Checks
All fail-before and mutation edits were run in temporary swaps and cleanly restored afterward.

### Fail-before against `587fd104`
- **`catalogWorker.ts` (`587fd104` verbatim):** 2 failed, 20 passed (22):
  - `gives a fresh ready window when the ready timer fires late, because the page was suspended (K99-READY)`
  - `drops a worker that still never posts ready after a late ready re-arm, after a fresh READY_TIMEOUT_MS window (K99-READY)`
- **`crypto-client.ts` (`587fd104` + `READY_LATE_MS` export only so the test imports resolve):** 2 failed, 12 passed
  (14):
  - `gives a fresh ready window when the ready timer fires late, because the page was suspended (K99-READY)`
  - `drops a worker that still never posts ready after a late ready re-arm, after a fresh READY_TIMEOUT_MS window (K99-READY)`

### Mutations on tip
1. **`catalogWorker.ts` — drop the late check on `phase === 'ready'`:** 2 failed, 20 passed (22) — both new K99-READY
   tests failed (`expected null to be 'pending'`).
2. **`catalogWorker.ts` — flip `>` to `<`:** 7 failed, 15 passed (22) — all ready/watchdog on-time timeout tests (stuck
   re-arming) and all late suspension tests (dropped immediately) failed, including both new K99-READY tests.
3. **`crypto-client.ts` — drop the late check (`if (false)`):** 2 failed, 12 passed (14) — both new K99-READY tests
   failed (`expected false to be true`).
4. **`crypto-client.ts` — flip `>` to `<`:** 3 failed, 11 passed (14) — `drops a worker that never posts its ready
   message` plus both new K99-READY tests failed.

## Commands & Results

| Command | Result | Start load (1m) |
| --- | --- | --- |
| `npx prettier --check` (4 edited code/test files) | PASS | 16.34 |
| `nice -n 10 npm run typecheck` | PASS | 16.34 |
| `LINT_BASE=587fd104 nice -n 10 npm run lint:changed` | PASS (4 files) | 16.34 |
| `nice -n 10 npx vitest run apps/web/src/db apps/web/src/sync --maxWorkers=2` | PASS — 49 files, 798 tests | 16.34 |
| `nice -n 10 npm run build` + `npm run check:bundle` | PASS — 184.22 KB gzip, 15.78 KB headroom | 24.35 |
| `e2e/db-sw.spec.ts --project=desktop-chromium --workers=1 --retries=0` | PASS — 2 passed (6.6s) | 19.49 |
| `e2e/food-search-catalog-ready.spec.ts --project=desktop-chromium --workers=1 --retries=0` | PASS — 1 passed (4.3s) | 19.32 |
| `e2e/db-sw.spec.ts --project=iphone-webkit --workers=1 --retries=0` | PASS — 2 passed (6.1s) | 19.61 |
| `e2e/food-search-catalog-ready.spec.ts --project=iphone-webkit --workers=1 --retries=0` | PASS — 1 passed (5.3s) | 22.12 |

All Playwright runs used `nice -n 10 timeout 900 dbus-run-session -- npx playwright test ...` on `E2E_PORT=4966` against
the production build.

## Bundle Headroom & Delta vs `587fd104`
- **Base (`587fd104`):** initial route JS `564.50 KB` raw / `184.23 KB` gzip (`15.77 KB` headroom).
- **Tip (`Kav1n/k99-ready`):** initial route JS `564.50 KB` raw / `184.22 KB` gzip (`15.78 KB` headroom).
- **Initial-route delta:** `0.00 KB` raw / `−0.01 KB` gzip (`+0.01 KB` headroom; chunk-hash variance only — neither
  edited module is in the initial route graph).
- **Lazy chunks:** `catalogWorker-*.js` `2.09 kB` → `2.07 kB` raw (`0.96 kB` → `0.97 kB` gzip); `transport-*.js` (lazy
  sync chunk containing `crypto-client.ts`) `6,749 B` → `6,831 B` raw (`+82 B` raw).

## Merge Fit (`git merge-tree --write-tree`)
All seven target refs merge cleanly with zero conflicts:

| Target ref | SHA | Result |
| --- | --- | --- |
| `refs/coord/batch19` | `c665230f` | CLEAN (`352dc4a4a8`) |
| `origin/Kav1n/perf-k96c` | `f5995e97` | CLEAN (`03299c5d3f`) |
| `origin/Kav1n/clock-parse` | `df08b630` | CLEAN (`b1f351d42e`) |
| `origin/Kav1n/pal-note` | `f2f850a0` | CLEAN (`f00aa363ba`) |
| `origin/Kav1n/catalog-notice` | `2a956c02` | CLEAN (`01e0b68fc1`) |
| `origin/Kav1n/wipe-xtab` | `a367fbbc` | CLEAN (`fb74e4d4a4`) |
| `origin/Kav1n/test-fd9-type` | `51ce6acc` | CLEAN (`bf754ef18a`) |

## Open Issues & Follow-ups
- None.
