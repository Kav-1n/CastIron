# Q3F-1s re-check — verification of the fix round (`8898d6e`)

- **Reviewed branch / tip:** `Kav1n/q3f-1s-account` at `8898d6e78651af5deb3f760d9ad07eb9999039c9` (4 commits on `b66655eaba082f86c8e851141aaba4cbad6ff623`: `ee15eb0`, `e6496df`, `981abc7`, `8898d6e`).
- **Previous review:** `docs/notes/Q3F-1s-review.md` on `Kav1n/q3f-1s-review` (`ad1cfd1`, FAIL 0/1/3/4).
- **Re-check branch:** `Kav1n/q3f-1s-recheck` (code unchanged; only this note committed).
- **Author:** Claude Opus (`docs/notes/Q3F-1s.md` "Fix round"). **Reviewer:** Gemini 4 Neon.

## Verdict

**PASS WITH NITS** — **0 blocking, 0 major, 2 minor, 2 nit** (ready for Batch 15 merge)

Every major, minor, and in-scope nit finding from the first review (Items 1–4, Nit 7, Nit 8) is properly fixed and verified by break-and-revert, static checks, 325 unit tests, 10/10 E2E runs across Chromium and WebKit, a clean throwaway merge with `origin/Kav1n/q3f-1-shell` (`3d17c4b`), and dark/light `iphone-webkit` captures. Two minor hardening items remain (an unbounded 5 s continuation loop only if a pathological server returns 410 on incremental pulls forever while answering 200 on `full: true`, and a rare high-load test timing race in `e2e/account-safety.spec.ts:220-221`) plus two small nits; none block Batch 15.

---

## Step 1 — State & scope verification

- Working tree started clean; `HEAD` matched `origin/Kav1n/q3f-1s-account` (`8898d6e78651af5deb3f760d9ad07eb9999039c9`).
- `git diff --stat b66655e 8898d6e` lists **exact 9 files** named in `docs/notes/Q3F-1s.md`:
  - `apps/web/src/features/account/account.test.tsx` (line 669 button label only)
  - `apps/web/src/features/account/flows/ManageFlows.tsx`, `ManageFlows.test.tsx`
  - `apps/web/src/sync/engine.ts`, `engine.backlog.test.ts`
  - `e2e/account-flows.spec.ts`, `e2e/account-safety.spec.ts`, `e2e/visual/q3-1s-signed-in.visual.ts`
  - `docs/notes/Q3F-1s.md`
- Navigation rule check (Kavin): tap counts are preserved or reduced (inline `"Sync now"` inside the remove-data dialog still saves backing out to `/account`; hiding `"Sync now"` when offline/signedOut/updateRequired removes dead taps), all `< Back to Account` links remain intact, and `"Delete account"` fits cleanly inside its confirm button at 320×568 / 200% text.

---

## Findings

### Minor (2)

1. **Unbounded 5 s continuation loop at `engine.ts:465-471` if a pathological server answers 410 on incremental pulls forever while answering 200 on `full: true`**
   - **Location:** `apps/web/src/sync/engine.ts:463-471` (with `pull()` at `engine.ts:357-379`).
   - **Severity:** Minor (requires a misbehaving server returning 410 on the fresh cursor it just issued via `full: true`; a healthy server clears `firstSyncPending` on the first retry, and a server returning 410 on *every* pull including `full: true` hits `engine.ts:376` → `fail()` → exponential backoff).
   - **Why it matters:** When `completeMerge` receives 410 (`first`), `pull()` runs `pullAll(deps, identity, { full: true })` (`second`, line 373), which succeeds without clearing `STATE.firstSyncPending`. Then line 463 resets `attempt = 0`, line 465 sees `firstSyncPending` still `true`, publishes `state: 'syncing'`, and calls `scheduleContinue()` (fixed 5 s). If that 410-then-200 pattern repeats, the loop never terminates or backs off, sends `≥24` sync req/min (and `>120` req/min once an account has `≥10` pull pages, colliding with `SYNC_RATE_PER_MIN`), and leaves `/account` on `"Syncing…"` indefinitely.
   - **Suggested fix:** Bound the 410-merge continuation to at most 1 fixed-delay retry (e.g., track `mergeRetries` reset on flag clear, or if `requested === 'continue'` and `firstSyncPending` is still set, publish `retrying` and call `scheduleRetry()` with exponential backoff instead of `attempt = 0; scheduleContinue()`). Better yet, have `pull()`'s 410 full-resync path finish the merge directly when `firstSyncPending` is set (replace singletons, `dropLocalCheckIns`, `enqueueAllSynced`, clear `firstSyncPending`) so no extra continuation round is needed.

2. **`e2e/account-safety.spec.ts:220-221` can time out under load if the engine's auto-retry drains the outbox between `page.unroute` and clicking `"Sync now"`**
   - **Location:** `e2e/account-safety.spec.ts:185-221`.
   - **Severity:** Minor (test-only timing race; observed once on the merged tree at load 67.40 with a 240 s timeout at line 221, passed in 19.6 s on rerun at load 57.14).
   - **Why it matters:** Routing `/api/sync/push` to HTTP 500 puts the engine in `retrying` with an active `retryTimer`. Once line 220 calls `await page.unroute(/\/api\/sync\/push/)`, an imminent or in-flight retry can push the queued record before line 221 executes, transitioning `SignOutFlow` to `backedUp = true` and unmounting the `"Sync now"` button so `dialog.getByRole('button', { name: 'Sync now' }).click()` hangs until the 240 s test timeout.
   - **Suggested fix:** Gate the route with a boolean flag flipped immediately before/via clicking `"Sync now"`, or return 507 `quota_exceeded` during setup (no background retry loop) or allow `Sync now` click only while visible before asserting `"Everything else is backed up to your account."`.

### Nit (2)

3. **Slightly conservative copy in `SignOutFlow` when `offline` with `pending === 0`**
   - **Location:** `apps/web/src/features/account/flows/ManageFlows.tsx:957`.
   - **Severity:** Nit.
   - **Why it matters:** If a user previously synced (`upToDate`), made no new changes (`pending === 0`), and later goes offline before opening the remove-data dialog, line 957 shows `"The last sync didn't finish, so recent changes on this device may not be backed up."` paired with `"You're offline. Reconnect to sync before removing data."`. Failing closed toward caution is safe, though `"You're offline, so Castiron can't confirm everything is backed up."` would be slightly more accurate when `state === 'offline'`.
   - **Suggested fix:** Optionally branch `syncStatus.state === 'offline'` in the `pending === 0` main line in a future copy pass.

4. **Pre-existing `run()` `catch` block backs off on repeated `completeMerge` throws without publishing `retrying`**
   - **Location:** `apps/web/src/sync/engine.ts:528-531`.
   - **Severity:** Nit (pre-existing behavior surfaced by 2c).
   - **Why it matters:** If `completeMerge` (or any `runOnce` step) throws an uncaught exception repeatedly, `run()` logs `engine.runFailed` and backs off exponentially (`2 s → 5 min`), bounding request rate, but never publishes `retrying` over the `syncing` status published at line 394 — so `/account` stays on `"Syncing…"` between 5-minute retries.
   - **Suggested fix:** Publish `{ state: 'retrying', lastSyncAt: getSyncStatus().lastSyncAt, message: null, attentionCode: null }` inside the `catch` block (guarded by `active()`).

*(Carried-over UI-kit follow-ups from the first review — Nit 5 `Banner.tsx` narrow-width word breaks and Nit 6 `Dialog.tsx` `ModalOverlay` safe-area insets — remain tracked in `docs/notes/Q3F-1s.md` and are not re-counted here.)*

---

## Step 2 — Soundness answers (2a–2f)

### 2a. Item 1 (major) — `"Everything else is backed up"` and full state matrix (`ManageFlows.tsx:803-832, 944-981`)
`backedUp` is `pending === 0 && syncStatus.state === 'upToDate'` (`ManageFlows.tsx:826`). Walking every `SyncState`:

| Sync state | `pending === 0` | `pending >= 1` (e.g. `2`) | `Sync now` button |
|---|---|---|---|
| Before first sync (`localOnly` default) | Main: `"The last sync didn't finish, so recent changes on this device may not be backed up."`<br>Status: `"Sync is off on this device, so these changes exist only here."` | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: `"Sync is off on this device, so these changes exist only here."` | Hidden |
| `signedOut` | Main: `"The last sync didn't finish…"`<br>Status: `"Sync is off on this device, so these changes exist only here."` | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: `"Sync is off on this device, so these changes exist only here."` | Hidden |
| `syncing` | Main: `"Sync hasn't finished yet, so recent changes on this device may not be backed up."`<br>Status: *(none)* | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: *(none)* | Shown, disabled (`"Syncing…"`) |
| `upToDate` | Main: `"Everything else is backed up to your account."`<br>Status: *(none)* | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: *(none)* | Hidden (`0`) / Shown, enabled (`>=1`) |
| `offline` | Main: `"The last sync didn't finish…"`<br>Status: `"You're offline. Reconnect to sync before removing data."` | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: `"You're offline. Reconnect to sync before removing data."` | Hidden |
| `retrying` | Main: `"The last sync didn't finish…"`<br>Status: `"Couldn't reach the sync server. Try again in a moment."` | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: `"Couldn't reach the sync server. Try again in a moment."` | Shown, enabled |
| `needsAttention` | Main: `"The last sync didn't finish…"`<br>Status: `syncStatus.message` (fallback `"Sync needs attention. Check the account page for details."`) | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: `syncStatus.message` (fallback `"Sync needs attention…"`) | Shown, enabled |
| `updateRequired` | Main: `"The last sync didn't finish…"`<br>Status: `"Update the app to sync before removing data."` | Main: `"2 changes haven't synced yet and will be lost."`<br>Status: `"Update the app to sync before removing data."` | Hidden |

- **No state is left with no message.** Every state renders a main line (`signout-pending`), and every non-`upToDate`/non-`syncing` state renders a `role="status"` reason (`signout-sync-status`).
- **Truthfulness:** `"Everything else is backed up to your account."` appears **only** when `pending === 0 && state === 'upToDate'`. Every other message is truthful (with Nit #3 on the conservative `offline` + `0`-pending phrasing).

### 2b. Engine `runOnce` and `STATE.firstSyncPending` (`engine.ts:389-392`)
- **Cleared on Merge completion:** `completeMerge` (`apps/web/src/sync/merge.ts:43-50`) calls `setFlag(deps.db, STATE.firstSyncPending, false)` at line 48 right after `enqueueAllSynced`.
- **Cleared on non-Merge transitions:**
  - Fresh sign-up (`account.ts:371`): `setFlag(db, STATE.firstSyncPending, false)`.
  - Replace sign-in (`account.ts:293`): `setFlag(db, STATE.firstSyncPending, false)`.
  - Reset account (`account.ts:647`): `setFlag(db, STATE.firstSyncPending, false)`.
  - Delete account keeping local copy (`account.ts:301`): `bulkDelete(Object.values(STATE))`.
  - Sign-out removing data (`account.ts:319`): deletes the entire IndexedDB.
- **Sign-out keeping local data (`account.ts:468-472`, `state.ts:169-171`):** `clearTransitionState` intentionally preserves `firstSyncPending`. While signed out the engine is stopped; if the user signs back into the same account (`plan.kind === 'resume'`), an unfinished Merge still runs `completeMerge` on resume, whereas signing into a different/reset account or choosing Replace overwrites the flag in `applySignIn`.
- **Can it stay set for a user who never merges?** No: fresh sign-up and Replace explicitly set it to `false`, and an empty-device sign-in (`account.ts:264`) runs `completeMerge` once on its first pull and clears it to `false`. (Also note that focus and 5-minute interval triggers already request `run('full')` at `engine.ts:563, 599`; only `pushOnce` and `continue` are upgraded to `'full'` while `firstSyncPending` is set.)

### 2c. Engine 410 path (`engine.ts:357-379, 463-471`)
- **Server answers 410 on every pull (both incremental and `full: true`):** **Bounded.** `pull()` (`engine.ts:374-377`) returns `{ ok: false, kind: 'invalid', status: 410 }` when `second` (`full: true`) also returns 410 → `runOnce` calls `fail()` (`engine.ts:400`) → `engine.ts:274-276` publishes `retrying` and calls `scheduleRetry()` (exponential backoff 2 s → 5 min).
- **Server answers 410 on incremental pulls forever while answering 200 on `full: true`:** **Unbounded (Minor #1).** Each 5 s continuation runs `completeMerge` (410) → `transport.session()` (200) → `pullAll(..., { full: true })` (200, does not clear `firstSyncPending`) → empty push loop → `engine.ts:463` resets `attempt = 0` → `engine.ts:465-470` publishes `syncing` and calls `scheduleContinue()` (fixed 5 s).
  - **Rate vs 120/min (`SYNC_RATE_PER_MIN`):** 12 cycles/min × `(1 incremental pull + N full-pull pages)` sync requests (+ 12 `/api/account/session` calls) = **24 sync req/min** for a 1-page account, **72 req/min** for 5 pages, and **132 req/min** (exceeding 120/min until 429 interrupts it) for ≥10 pages.
  - **UI state:** `/account` stays on **`Syncing…` forever**.
- **`completeMerge` throws every time:** **Rate-bounded, UI stuck on `Syncing…` (Nit #4).** `run()`'s `catch` (`engine.ts:528-531`) calls `scheduleRetry()` (exponential backoff 2 s → 5 min, ~0.2 req/min steady state), but never publishes `retrying` over line 394's `syncing`.
- **Repro unit test (kept in note only, not committed):**
  ```ts
  it('repro: repeated 410 incremental + 200 full pull loops every 5s with syncing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await setFlag(device.db, STATE.firstSyncPending, true);
    server.intercept((req) =>
      req.path === '/api/sync/pull' && !req.query.get('full')
        ? errorResponse('gone', { reason: 'purged' })
        : null,
    );
    const engine = engineFor(device);
    engine.start();
    await settle();
    // Each 5 s tick repeats 410 + session + full pull without backoff; state stays 'syncing'.
    for (let i = 0; i < 4; i += 1) {
      await vi.advanceTimersByTimeAsync(CONTINUE_DELAY_MS);
      await settle();
    }
    expect(getSyncStatus().state).toBe('syncing');
    expect(requests('/api/sync/pull')).toBeGreaterThanOrEqual(10); // 2 pulls * 5 cycles, unbounded
    await engine.stop();
  });
  ```
- **Rating & bound:** Rated **Minor** (healthy server never loops because `full: true` advances the cursor). Suggested bound: after 1 continuation with `firstSyncPending` still set, transition to `retrying` + `scheduleRetry()` (or complete the merge inside `pull()`'s 410 full-resync branch).

### 2d. `deferRerunToContinuation` (`engine.ts:211-236, 517-535`)
- **Latency on tapping `Sync now`:**
  - During an in-flight capped run (`running !== null`): `requestSync()` sets `rerun = 'full'` and awaits `running`; when `runOnce` hits the 5-round cap and sets `continueTimer`, `deferRerunToContinuation()` (`line 532`) records `continueFull = true` and clears `rerun = null`, so the full run starts after **`CONTINUE_DELAY_MS` (5 s)** (plus remaining time of the in-flight burst).
  - During the 5 s pause (`running === null`, `continueTimer !== null`): `requestSync()` calls `run('full')` immediately (`runOnce` clears `continueTimer` and `continueFull` at line 388).
- **Does the button show it is waiting?** Yes: `runOnce` publishes `state: 'syncing'` (`engine.ts:458`), so `SyncBadge` shows `Syncing (N)…` (spinning), `SignOutFlow`'s button shows disabled `"Syncing…"` (`ManageFlows.tsx:972, 977`), and Q3F-1's `AccountPage` disables `"Sync now"` while `state === 'syncing'`.
- **Sign-out, sign-out during sync, and second tab:** `resign()` calls `clearContinue()` (`engine.ts:639`), which clears `continueTimer` **and** resets `continueFull = false`. Sign-out during sync aborts the request in flight via `quiesceRun()`, exits `runOnce` before `scheduleContinue()`, and exits `run()` because `active()` is `false`. A follower tab posts `{ type: 'dirty' }` (`engine.ts:733`); if a capped run is in flight when the 2 s debounce fires, `deferRerunToContinuation()` makes the continuation pull + push; if the pause is already ticking, `onDirty` returns early (`engine.ts:555`) so the write rides on the continuation; on lock steal `stepDown()` calls `resign()` → `clearContinue()`.

### 2e. Items 2–4 and Nit 8 (`ManageFlows.tsx`)
- **Status line & `role="status"` announcements (`ManageFlows.tsx:803-819, 959-967`):** Copy is clear and calm across all 6 non-`upToDate`/non-`syncing` states. React preserves the `<p role="status">` DOM node and text across unrelated re-renders, so screen readers announce it once on mount / text change rather than on every render.
- **When `Sync now` shows (`ManageFlows.tsx:827-831, 968-979`):** Shown iff `!backedUp && canSync` (`syncing` [disabled `"Syncing…"`], `retrying`, `needsAttention`, or `upToDate` with `pending > 0`); hidden when `offline`, `updateRequired`, `signedOut`, or `localOnly`.
- **`"Delete account"` at 320×568 / 200% text (`ManageFlows.tsx:773`):** Fits cleanly on two lines inside the danger button (`txt [101, 219]` inside `btn [73, 247]`, `bottom: 515 <= 568`, `height: 98 >= 44`), verified visually on `iphone-webkit` in dark and light themes and programmatically by `expectLabelsInsideButtons`.
- **Reset field error (`ManageFlows.tsx:508, 547, 558, 593-603`):** Empty submit sets `passphraseError = 'Choose a new passphrase for your reset account.'` on `<PassphraseField errorMessage={...} />` (`aria-invalid="true"`, linked via `aria-describedby`), cleared immediately on typing in `onChange`. Verified by `[nit-8]` in `ManageFlows.test.tsx:256-270`.

### 2f. `Q3F_SHOTS_DIR` and `bypassCSP` (`e2e/account-safety.spec.ts:58-73`)
Confirmed: `const SHOTS_DIR = process.env['Q3F_SHOTS_DIR'] ?? '';` and `test.use(SHOTS_DIR ? { bypassCSP: true } : {});`. Without `Q3F_SHOTS_DIR`, `bypassCSP` is NOT set (CSP remains enforced under `cspGuard`), and `shot()` returns immediately at line 63 without taking screenshots or mutating `emulateMedia`.

---

## Step 3 — Break-and-revert tallies

Tree restored cleanly to `8898d6e` (`git diff` empty) and rebuilt after each swap.

| Check | Swapped-in `b66655e` file | Tally on `b66655e` | Tally on `8898d6e` | Load |
|---|---|---|---|---|
| `ee15eb0`: `vitest run src/sync/engine.backlog.test.ts` | `apps/web/src/sync/engine.ts` | **9 passed, 2 failed** (deferred rerun `expected 6 to be 5`; Merge push-only test) | **11/11 passed** | 8.18 |
| `e6496df`: `vitest run src/features/account/flows/ManageFlows.test.tsx` | `apps/web/src/features/account/flows/ManageFlows.tsx` | **4 passed, 5 failed** (`[fix-1]`, `[fix-2]`, `[nit-8]`, and 2 delete tests clicking `"Delete account"`) | **9/9 passed** | 25.96 |
| `e6496df`: `playwright test e2e/account-safety.spec.ts --project=desktop-chromium` | `apps/web/src/features/account/flows/ManageFlows.tsx` (rebuilt) | **2 passed, 2 failed** (test 2 missing offline `role="status"`; test 4 label spill `"Delete permanently" text 67-254 vs button 73-247`) | **4/4 passed** (37.4s) | 14.24 / 26.57 |

---

## Step 6 — Throwaway merge (`8898d6e` + `origin/Kav1n/q3f-1-shell` `3d17c4b`)

- **Conflicts:** **None.** Auto-merged `apps/web/src/features/account/account.test.tsx` and `e2e/account-flows.spec.ts` cleanly via `ort`.
- **Unit tests:** `account.test.tsx` + `ManageFlows.test.tsx` → **2 files, 19/19 passed** (load 63.84).
- **Build:** PASS (`vite build` 3.16s, `sw.js` 92ms, load 66.65).
- **`e2e/account-safety.spec.ts` (`iphone-webkit`):**
  - Run 1 (load 67.40): **3 passed, 1 failed** — test 2 (`[Q3-1s-6]`) timed out at 240 s on line 221 (`dialog.getByRole('button', { name: 'Sync now' }).click()`) because the auto-retry drained the outbox after `page.unroute` before the click (Minor #2; unrelated to Q3F-1).
  - Run 2 (test 2 alone, `-g "Q3-1s-6"`, load 57.14): **1/1 passed** in 19.6 s.
- **Cleanup:** Switched back to `Kav1n/q3f-1s-recheck`, deleted `tmp/q3f1s-b15` (never pushed), rebuilt `8898d6e`.

---

## Step 7 — Pictures inspected & captured

### Author PNGs inspected (`.shots/Q3F-1s-fix/after/`, dark & light, `iphone-webkit`)
- `signout-remove-pending-390-{dark,light}.png`: bold `"1 change hasn't synced yet and will be lost."`, muted status `"Couldn't reach the sync server. Try again in a moment."`, `"Sync now"` button cleanly spaced.
- `signout-remove-uptodate-390-{dark,light}.png`: `"Everything else is backed up to your account."`, no status line, no `Sync now`.
- `signout-remove-failed-390-{dark,light}.png`: bold `"The last sync didn't finish, so recent changes on this device may not be backed up."`, retrying status line, enabled `"Sync now"`.
- `delete-confirm-320-text200-{dark,light}.png`: `"Delete account"` wraps cleanly onto two lines well inside the red button borders; title scrolls cleanly above footer.

### Reviewer captures saved in `.shots/Q3F-1s-recheck/` (`iphone-webkit`, dark & light, all inspected)
- `signout-remove-offline-390-{dark,light}.png`: displays `"The last sync didn't finish, so recent changes on this device may not be backed up."`, status `"You're offline. Reconnect to sync before removing data."`, and hides `"Sync now"` (`syncBtnCount: 0`). Background offline banner also visible cleanly.
- `delete-confirm-320-text200-{dark,light}.png`: `"Delete account"` fits well inside button (`txt [101, 219]` vs `btn [73, 247]`, `bottom: 515 <= 568`, `height: 98 >= 44`); `Cancel` fits (`txt [113, 214]` vs `btn [80, 247]`, `height: 50 >= 44`).

---

## Commands, results, and load averages

All Playwright runs used `E2E_PORT=4945`, `nice -n 10`, `--workers=1 --retries=0 --trace=off`. `test-results/` and temporary `/tmp` scripts were deleted; `.shots/` folders and branches preserved.

| Command | Result | Load (1m / 5m / 15m) |
|---|---|---|
| `df -h /` | 17G free (73% used) | 15.69 / 9.99 / 4.35 |
| `nice -n 10 npm run build` (`8898d6e`) | PASS (2.14s) | 15.22 / 10.17 / 4.50 |
| Break-and-revert `ee15eb0`: `vitest run src/sync/engine.backlog.test.ts` (`b66655e` → `8898d6e`) | 9 passed, 2 failed → **11/11 passed** | 8.18 / 9.03 / 4.80 |
| Break-and-revert `e6496df`: `vitest run src/features/account/flows/ManageFlows.test.tsx` (`b66655e` → `8898d6e`) | 4 passed, 5 failed → **9/9 passed** | 25.96 / 14.26 / 7.04 |
| Break-and-revert `e6496df`: `playwright test e2e/account-safety.spec.ts --project=desktop-chromium` (`b66655e` → `8898d6e`) | 2 passed, 2 failed → **4/4 passed** (37.4s) | 14.24 → 26.57 |
| `npx prettier --check <9 changed files>` | PASS | 18.91 / 14.84 / 7.78 |
| Added lines > 120 chars (`b66655e..8898d6e`) | **0 code lines** (17 markdown table rows in `docs/notes/Q3F-1s.md`) | — |
| `nice -n 10 npm run typecheck` | PASS | 18.91 / 14.84 / 7.78 |
| `LINT_BASE=b66655eaba082f86c8e851141aaba4cbad6ff623 nice -n 10 npm run lint:changed` | PASS (8 files) | 19.74 / 15.35 / 8.14 |
| `npm run check:bundle` | PASS (14.36 KB headroom under 200 KB gzip budget) | 20.32 / 15.54 / 8.24 |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/sync src/features/account)` | PASS (21 files, 325/325 tests, 55.07s) | 20.32 / 15.54 / 8.24 |
| `playwright test e2e/account-safety.spec.ts --project=desktop-chromium` | 4 passed (37.4s) | 26.57 / 14.79 / 7.29 |
| `playwright test e2e/account-safety.spec.ts --project=iphone-webkit` | 4 passed (56.1s) | 27.79 / 18.54 / 9.79 |
| `playwright test e2e/sync.spec.ts --project=desktop-chromium` | 4 passed, 1 skipped (24.1s) | 38.10 / 23.90 / 12.27 |
| `playwright test e2e/sync.spec.ts --project=iphone-webkit` | 5 passed (55.6s) | 40.99 / 25.98 / 13.39 |
| `playwright test e2e/account-flows.spec.ts --project=desktop-chromium` | 6 passed (55.2s) | 46.11 / 30.59 / 15.84 |
| `playwright test e2e/account-flows.spec.ts --project=iphone-webkit` | 6 passed (1.6m) | 40.37 / 31.77 / 17.24 |
| `playwright test e2e/signout-inflight.spec.ts --project=desktop-chromium` | 3 passed (16.6s) | 43.70 / 35.20 / 20.01 |
| `playwright test e2e/signout-inflight.spec.ts --project=iphone-webkit` | 3 passed (47.3s) | 39.57 / 35.22 / 20.58 |
| `playwright test e2e/signout-multitab.spec.ts --project=desktop-chromium` | 3 passed (25.3s) | 54.51 / 39.86 / 23.00 |
| `playwright test e2e/signout-multitab.spec.ts --project=iphone-webkit` | 3 passed (55.3s) | 59.22 / 42.66 / 24.56 |
| Throwaway merge (`8898d6e` + `3d17c4b`): `vitest run account.test.tsx ManageFlows.test.tsx` | 2 files, 19/19 passed | 63.84 / 48.14 / 27.90 |
| Throwaway merge: `playwright test e2e/account-safety.spec.ts --project=iphone-webkit` (run 1) | 3 passed, 1 failed (test 2 timeout 240s at line 221) | 67.40 / 50.30 / 29.16 |
| Throwaway merge: `playwright test e2e/account-safety.spec.ts -g "Q3-1s-6" --project=iphone-webkit` (run 2) | 1 passed (19.6s) | 57.14 / 57.42 / 40.53 |
| Reviewer `iphone-webkit` captures (`.shots/Q3F-1s-recheck/`, 4 PNGs) | PASS (19s) | 59.02 / 57.53 / 39.42 |
