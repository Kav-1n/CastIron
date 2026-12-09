# Q3F-1s Fix Round 2 Check — `Kav1n/q3f-1s-account` (`4f69f40`)

## Verdict

**PASS WITH NITS** — **0 blocking, 0 major, 0 minor, 2 nit**.

Ready for Batch 15 merge. Both prior minors and both targeted nits from `Q3F-1s-recheck` are resolved cleanly with deterministic tests, zero conflicts against `origin/Kav1n/q3f-1-shell`, green static/unit/E2E suites across Chromium and iPhone WebKit, and clean mobile screenshots in both themes.

- **Reviewed tip:** `origin/Kav1n/q3f-1s-account` at `4f69f40ff9921ed9e9572f335bac12b57d5b120e` (4 commits on `8898d6e78651af5deb3f760d9ad07eb9999039c9`: `9e7e5a5` `fix(sync)`, `0c24df3` `fix(account)`, `ce7f21e` `test(e2e)`, `4f69f40` `docs(notes)`).
- **Changed files (`8898d6e..4f69f40`):** 6 files exact (`apps/web/src/sync/engine.ts`, `apps/web/src/sync/engine.backlog.test.ts`, `apps/web/src/features/account/flows/ManageFlows.tsx`, `apps/web/src/features/account/flows/ManageFlows.test.tsx`, `e2e/account-safety.spec.ts`, `docs/notes/Q3F-1s.md`). `apps/web/src/sync/merge.ts` was not touched.
- **Navigation check:** All account and sign-out flows keep or reduce taps, preserve `< Back to Account`, and keep key actions visible and reachable; no regressions.

---

## Findings

### Nit 1 — Unreachable `firstSyncPending` safety net resets `attempt = 0` before `scheduleRetry()` (`apps/web/src/sync/engine.ts:474-484`)
- **Severity:** Nit
- **Details:** `attempt = 0; clearRetry();` executes at lines 474–475 *before* the `if (await getFlag(db, STATE.firstSyncPending))` guard at line 476. As a result, `scheduleRetry()` at line 482 always computes `backoffDelay(0)` (~2 s, `1600–2400 ms` with jitter) instead of exponential backoff (`2 s → 5 min`) as described in the inline comment (`engine.ts:479`) and `docs/notes/Q3F-1s.md:277-278`.
- **Verification:** Confirmed via an uncommitted Vitest probe (`random: () => 0.5`, spying on `setTimeout` and setting `firstSyncPending = true` inside `outbox.orderBy` after `pull()`): consecutive hits scheduled `[2000, 2000]` ms instead of `[2000, 4000]` ms.
- **Why Nit (not Minor):** Unreachable in normal production. `applySignIn` for `plan.kind === 'merge'` (`apps/web/src/features/account/account.ts:292`) is the sole production writer of `firstSyncPending = true` and runs under `pauseSync()`; while the flag is set, `runOnce` forces `mode = 'full'` (`engine.ts:402-403`), and every successful `pull()` clears the flag (`merge.ts:48` or `engine.ts:388`).
- **Suggested fix:** Move `attempt = 0; clearRetry();` (lines 474–475) below the `if (await getFlag(db, STATE.firstSyncPending))` block (right before line 485).

### Nit 2 — `run()` catch calls `scheduleRetry()` before `active()` check (`apps/web/src/sync/engine.ts:541-546`)
- **Severity:** Nit (pre-existing minor edge case)
- **Details:** When `runOnce` throws after `stop()` or sign-out, `publishRetrying()` (`engine.ts:558`) properly returns early on `if (!active()) return;`, so no stale status is published. However, `scheduleRetry()` at line 543 runs unconditionally before that check, leaving one harmless no-op timer (whose callback hits `if (!active()) return` inside `run()`).
- **Suggested fix:** Guard `if (active()) scheduleRetry();` at line 543.

*(Carried-over follow-ups already noted in `docs/notes/Q3F-1s.md` remain unchanged: moving `finishMerge` into `merge.ts` when convenient, UI-kit `Banner.tsx` (Nit 5), and `Dialog.tsx` safe-area insets (Nit 6).)*

---

## Soundness Review (2a–2f)

### 2a. Minor 1 — 410 during pending Merge (`apps/web/src/sync/engine.ts:360-390`)
- `pull()` reads `merging = await getFlag(db, STATE.firstSyncPending)` once (`engine.ts:366`).
- On HTTP 410, after the `session()` / `dekGen` check and `clearPendingBatch`, it runs `pullAll(deps, identity, { full: true, replaceSingletons: merging })` (`engine.ts:375`). Verified in `apps/web/src/sync/pull.ts:196-216` that `full: true` and `replaceSingletons: true` compose cleanly (full pull starts from `since: 0`, resets cursor, and applies the server-wins singleton rule).
- When `second.ok && merging`, `finishMerge(db)` (`engine.ts:385-390`) runs the exact same steps, order, options, and log event as `completeMerge` (`apps/web/src/sync/merge.ts:43-51`):
  1. `dropLocalCheckIns({ db })`
  2. `enqueueAllSynced({ withoutRecordSeq: true, now: now() }, db)`
  3. `setFlag(db, STATE.firstSyncPending, false)`
  4. `log('info', 'sync', 'merge.done', { dropped, queued, resync: true })`
  Nothing is missing.
- **60 s fake-time probe (`12 × CONTINUE_DELAY_MS`, uncommitted and deleted after run):** After a Merge whose incremental pull returns `410 purged`, advancing fake time by 60 s produced `{"pulls":2,"pushes":1,"state":"upToDate","onServer":true}` — leaves `"Syncing…"` immediately to `upToDate`, pushes the local record to the server in 1 push, and performs 0 extra pulls or pushes over 60 s.

### 2b. Healthy Merge and plain 410 paths
- **Healthy Merge:** `completeMerge` succeeds (`first.ok === true`) and returns at `engine.ts:368` — 1 pull + 1 push, no extra full resync (covered by `engine.backlog.test.ts:320-333`).
- **Plain 410 (`merging === false`):** `pullAll(deps, identity, { full: true, replaceSingletons: false })` runs and `if (second.ok && merging)` at `engine.ts:380` is skipped, so `finishMerge` does not run and nothing extra is enqueued beyond normal `unseenPass` for records with `recordSeq > 0`.

### 2c. Safety net at `apps/web/src/sync/engine.ts:474-484`
- Confirmed `attempt = 0; clearRetry();` runs right before the `firstSyncPending` check, pinning `scheduleRetry()` to `backoffDelay(0)` (~2 s) rather than `2 s → 5 min`.
- Confirmed unreachable in normal production (`account.ts:292` runs under `pauseSync()`; `runOnce` forces `mode = 'full'` while set; every successful `pull()` clears the flag). Logged as **Nit 1** above.

### 2d. `run()` `catch` + `publishRetrying()` (`apps/web/src/sync/engine.ts:541-546, 557-569`)
- `publishRetrying()` guards `if (!active()) return;` (`engine.ts:558`), so throwing after `stop()` or sign-out publishes nothing (verified via uncommitted Vitest probe: `stateAfterThrowOnStopped: "localOnly"`).
- Failures inside `publish()` are caught and logged as `engine.statusFailed` (`engine.ts:566-568`).
- The next successful run clears `retrying` and publishes `upToDate` (`engine.ts:500-505`, covered by `engine.backlog.test.ts:367-389`).
- Pre-existing unguarded `scheduleRetry()` at line 543 logged as **Nit 2** above.

### 2e. Minor 2 — `e2e/account-safety.spec.ts:184-254`
- Routes `/api/sync/push` to HTTP `400 bad_request`, asserts the queued pending count (`1 change hasn't synced yet and will be lost.`) and `needsAttention` status copy (`Castiron sent something the server couldn't read. Try again; if it keeps happening, copy a report from Diagnostics.`), runs axe, unroutes, clicks `"Sync now"`, and verifies `"Everything else is backed up to your account."`.
- Still tests everything it is meant to verify. The 500 retry path and `"Couldn't reach the sync server. Try again in a moment."` copy remain covered 10 lines later in the same test (`e2e/account-safety.spec.ts:229-252`, routing `/api/sync/pull` to 500) and by unit test `[fix-2]` (`ManageFlows.test.tsx:249-253`).
- Zero race remains between `unroute` and `click`: HTTP 400 (`engine.ts:318-335`) schedules no retry or continuation timer, and waiting for the `bad_request` status copy proves the 400 failure settled before `unroute`.

### 2f. Nit 3 — Offline 0-pending copy (`apps/web/src/features/account/flows/ManageFlows.tsx:954-960`)
- `"Castiron can't confirm everything on this device is backed up while you're offline."` renders strictly when `pending === 0 && !syncing && syncStatus.state === 'offline'`. All other branches preserve their exact copy.
- Matches app voice (`errors.ts:27,30`, `SyncBadge.tsx:74`, `STATUS_COPY.badRequest` using `"Castiron"`), uses `"this device"`, and avoids repeating `"You're offline"` back-to-back with the muted line directly beneath it (`"You're offline. Reconnect to sync before removing data."`).

---

## Step 3 — Break-and-Revert Verification

| Target reverted to `8898d6e` | Test file run | Reverted result | Restored (`4f69f40`) result |
| --- | --- | --- | --- |
| `apps/web/src/sync/engine.ts` | `apps/web/src/sync/engine.backlog.test.ts` | **12 passed, 2 failed** (410-during-Merge test + throw-publishes-retrying test) | **14 passed, 0 failed** |
| `apps/web/src/features/account/flows/ManageFlows.tsx` | `apps/web/src/features/account/flows/ManageFlows.test.tsx` | **8 passed, 1 failed** (`[fix-2]` offline 0-pending copy) | **9 passed, 0 failed** |

---

## Step 6 — Merge Probe

- `git merge-tree --write-tree origin/Kav1n/q3f-1-shell origin/Kav1n/q3f-1s-account`: **exit 0** (clean merge, tree `350c7b3c4fb7db577a5ea3b980b68fe371e8150f`, 0 conflicts).

---

## Step 7 — Visual Inspection (`iphone-webkit`, 390×844)

All 4 screenshots saved in `.shots/Q3F-1s-check2/` and visually inspected:
- `signout-remove-offline-390-dark.png` & `signout-remove-offline-390-light.png`: Crisp layout and contrast in both themes; bold `"Castiron can't confirm everything on this device is backed up while you're offline."`, muted `"You're offline. Reconnect to sync before removing data."`, `"Sync now"` hidden (`syncBtn: 0`), background offline banner visible, no overflow or clipping.
- `signout-remove-queued-390-dark.png` & `signout-remove-queued-390-light.png`: Crisp layout and contrast in both themes; bold `"1 change hasn't synced yet and will be lost."`, muted `"Castiron sent something the server couldn't read. Try again; if it keeps happening, copy a report from Diagnostics."`, enabled `"Sync now"` button (`syncBtn: 1`), clean `Cancel` and `Sign out & remove data` actions.

---

## Commands, Results & Load Averages

| Step / Command | Result | Load average (1m / 5m / 15m) |
| --- | --- | --- |
| Preflight `df -h /` & `git status` | 17G free (74% used), clean tree at `4f69f40` | `35.66 / 32.87 / 34.16` |
| `nice -n 10 npm run build` | PASS (`vite build` 1.60s, `sw.js` 95ms) | `32.68 / 32.33 / 33.97` |
| Break-and-revert: `engine.ts` (`8898d6e` → `4f69f40`) | 12 passed / 2 failed → 14/14 passed | `43.64 / 33.97 / 34.07` |
| Break-and-revert: `ManageFlows.tsx` (`8898d6e` → `4f69f40`) | 8 passed / 1 failed → 9/9 passed | `43.10 / 34.98 / 34.41` |
| `npx prettier --check` (5 changed code/test files) | PASS | `49.41 / 37.26 / 35.19` |
| Added lines > 120 chars (`8898d6e..4f69f40`) | 0 code/test lines (4 markdown table rows in `docs/notes/Q3F-1s.md`) | `49.41 / 37.26 / 35.19` |
| `nice -n 10 npm run typecheck` | PASS | `47.69 / 37.11 / 35.15` |
| `LINT_BASE=8898d6e78651af5deb3f760d9ad07eb9999039c9 nice -n 10 npm run lint:changed` | PASS (5 files) | `52.02 / 39.01 / 35.83` |
| `npm run check:bundle` | PASS: Within 200 KB gzip budget (14.36 KB headroom; -0.01 KB vs author's 14.37 KB / 0.00 KB vs recheck's 14.36 KB) | `52.02 / 39.01 / 35.83` |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/sync src/features/account)` | PASS: 21 files, 328/328 tests (66.52s) | `52.02 / 39.01 / 35.83` |
| `e2e/account-safety.spec.ts --project=desktop-chromium` | PASS: 4 passed (39.3s) | `41.65 / 39.47 / 36.33` |
| `e2e/account-safety.spec.ts --project=iphone-webkit` | PASS: 4 passed (49.6s) | `32.17 / 37.06 / 35.68` |
| `e2e/account-flows.spec.ts --project=desktop-chromium` | PASS: 6 passed (52.1s) | `26.96 / 34.65 / 34.94` |
| `e2e/sync.spec.ts --project=desktop-chromium` | PASS: 4 passed, 1 skipped (23.7s) | `21.10 / 31.34 / 33.77` |
| `git merge-tree --write-tree origin/Kav1n/q3f-1-shell origin/Kav1n/q3f-1s-account` | PASS: exit 0, 0 conflicts | `21.10 / 31.34 / 33.77` |
| Screenshot capture (`iphone-webkit`, 4 PNGs in `.shots/Q3F-1s-check2/`) | PASS (14s) | `24.29 / 30.44 / 33.30` |
