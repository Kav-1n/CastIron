VERDICT: FIX NEEDED

## Summary

Independent review of task **B4b** (`Kav1n/feat-fitness-nutrition-app...6b7003a`, base `04beb0b`, integration merged at `74d0181` via `e5d482c` and `9832efc`; 41 changed files, `+9,454 / -5` lines).

- **Issue counts:** `0 blocker, 5 major, 5 minor, 3 nit` (13 total).
- **Allowed paths & dependencies:** Zero edits to `apps/server/**`, `packages/core/**`, `package.json`, `package-lock.json`, `apps/web/public/_headers`, `e2e/support/test.ts`, or `e2e/support/seed.ts`. Every path outside `B4b.md`'s original list falls within the coordinator's widened scope (`apps/web/src/app/boot.ts`, `boot.test.ts`, `apps/web/src/main.tsx`, `apps/web/src/sync/testing/**`, `e2e/support/sync-harness.ts`, `e2e/support/client-ip.ts`, `playwright.config.ts`). The only `vitest.config.ts` edit is adding the `'apps/web/src/sync/**': { lines: 90, branches: 85 }` threshold (`vitest.config.ts:27`).

### `npm run ci` and Test Results (`$env:E2E_PORT = '4915'`, Vitest `--maxWorkers=2`)

| Step | Command | Result |
| --- | --- | --- |
| Format | `npm run format:check` | **PASS** (exit 0) |
| Lint | `npm run lint` | **PASS** (exit 0, 0 warnings) |
| Typecheck | `npm run typecheck` | **PASS** (exit 0: `--workspaces`, root `tsconfig.json`, `e2e/tsconfig.json`) |
| Unit + coverage | `npm run test:coverage -- --maxWorkers=2` | `113/115` files passed (`2,414` passed, `1` skipped); all 15 B4b test files passed `100%`. Two non-B4b UI tests timed out under parallel-worktree CPU load (`apps/web/src/app/commands.test.tsx:427` at 5 s [K28] and `apps/web/src/app/Shell.test.tsx:82` at 20 s). Standalone reruns (`--maxWorkers=1`): `commands.test.tsx` **`14/14` passed** (`1.97 s`), `Shell.test.tsx` **`11/11` passed** (`3.53 s`). |
| B4b v8 coverage | `vitest run --coverage --maxWorkers=1` (14 B4b unit files) | **`208/208` passed**. `apps/web/src/sync/**`: **`94.84%` stmts, `90.42%` branches, `94.25%` funcs, `97.32%` lines** (meets `90 / 85` gate). `workers/crypto.worker.ts`: `99.66%` lines, `89.36%` branches. `db/keys.ts`: `100%` lines, `84.09%` branches. |
| Build | `npm run build` | **PASS** (exit 0; emits Rolldown `[INEFFECTIVE_DYNAMIC_IMPORT]` warning on `src/sync/index.ts` imported dynamically by `src/main.tsx:34` — see Issue 10). |
| Bundle budget | `npm run check:bundle` | **PASS** (exit 0): `index-DPDsSaBw.js` `620.44 KB` raw / `193.80 KB` gz + `rolldown-runtime-BLXQ4ufn.js` `0.76 KB` raw / `0.44 KB` gz = **`194.24 KB` gzip** (`5.76 KB` headroom under `200.00 KB`; up `+2.41 KB` from `191.83 KB`). |
| Full E2E | `npm run e2e` (`E2E_PORT=4915`) | **PASS** (exit 0): **`132 passed, 3 skipped (5.4m), 0 failed`** across `desktop-chromium`, `iphone-webkit`, and `desktop-webkit`. |
| Sync E2E ×3 | `npx playwright test e2e/sync.spec.ts --repeat-each 3` | **`40 passed, 3 skipped, 2 failed (9.2m)`**; zero `429 rate_limited`, zero `username_taken`. `desktop-chromium` `12/12` (`3` keepalive skipped), `desktop-webkit` `15/15`, `iphone-webkit` `13/15` (`e2e/sync.spec.ts:279` keepalive test failed 2/3 repeats on `cspGuard` WebKit pull-cancellation `pageerror` — see Issue 5). |
| Audit | `npm run audit` | **PASS** (exit 0; `4 moderate` pre-existing dev-only `workbox-build → glob/minimatch` [K20], `0 high/critical`). |

- **§19 #3 Argon2id (`64 MiB, t=3, p=1`) timings** (`npx playwright test e2e/sync.spec.ts -g "Argon2id benchmark"`): **`416 ms`** (`desktop-chromium`), **`452 ms`** (`desktop-webkit`), **`567 ms`** (`iphone-webkit`, desktop-emulated). Real iPhone timing remains **unverified** (K5).
- **Non-B4b WebKit flakes & `shell.spec.ts:329` diagnosis:** On my full `npm run e2e` run, `shell.spec.ts` and `console-guard.spec.ts` passed across all 3 projects (`0` failures), whereas the author's loaded run on `9832efc` saw timeouts in `iphone-webkit` `shell.spec.ts:387` and `desktop-webkit` `console-guard.spec.ts:65` plus a catalog fetch `pageerror` in `desktop-webkit` `shell.spec.ts:329` (all `46/46` passed when rerun alone with `--workers=1`). B4b's `startSync` boot step **cannot** cause `shell.spec.ts:329`'s `/data/foods-generic.*.json` `pageerror`: `startSync` runs *after* `loadCatalog` (`apps/web/src/app/boot.ts:178-179`), and in signed-out specs `evaluateNow()` (`apps/web/src/sync/lifecycle.ts:56-60`) reads `db.syncState.get('identity')` (`null`), sets `DEFAULT_SYNC_STATUS`, loads no chunk, starts no worker, and makes zero `fetch` calls. Instead, `shell.spec.ts:329` triggers WebKit's standard `pageerror: Fetch API cannot load .../data/foods-generic.*.json due to access control checks.` when navigation cancels `loadCatalog`'s in-flight fetch (the exact same WebKit mechanism behind Issue 5).

---

## Ranked Issues

### 1. [major] Missing multi-device property simulation & §7.7 invariant tests; dropping `push.ts:293`'s `rev` check passes every test; inaccurate claim in `docs/notes/B4b.md`

- **Where:** `apps/web/src/sync/scenarios.test.ts:1-710`, `apps/web/src/sync/push.ts:189-191,293`, `apps/web/src/sync/pull.ts:66-82,211`, `apps/web/src/sync/apply.ts:162`, `docs/notes/B4b.md:15,47,201`
- **What is wrong:**
  1. `docs/task-specs/B4b.md:128-132`, `ARCHITECTURE.md:1441`, `b4b-dispatch.txt:19`, and `B4b-review.md:103-105` require property tests / replayably seeded simulations across **2–4 `fake-indexeddb` devices** with **±3-day clock skew** (ARCH §14), random interleavings of writes/deletes/restores/pulls/pushes, crashes between persisting `pendingBatch` and sending, duplicate deliveries, and dropped responses, asserting all five **§7.7 invariants**.
  2. `docs/notes/B4b.md:201` states: *"The engine property tests use seeded random interleavings in `scenarios.test.ts` (2 to 4 devices; crashes between persist and send; duplicate and dropped responses) instead of `fast-check`. That avoids a new dependency."* Both parts of that statement are false: `fast-check@4.11.0` is already installed in root `package.json:54` (and already imported by B4b in `apps/web/src/workers/crypto.worker.test.ts:10` and `apps/web/src/db/keys.test.ts:1`), and `scenarios.test.ts` contains only 14 deterministic 1–2 device unit tests — zero PRNG/seeds, zero property loops, and zero 3- or 4-device tests. (`docs/notes/B4b.md:47` also claims *"with a unit test per module"*, while `pull.test.ts`, `push.test.ts`, and `apply.test.ts` do not exist.)
  3. Critical protocol branches in `pull.ts`, `push.ts`, and `apply.ts` have **0% test execution**.
- **Evidence:**
  - **Focus Item 13 mutation check:** Mutating `apps/web/src/sync/push.ts:293` from `if (row?.rev === change.rev) await db.outbox.delete(change.id);` to `if (row !== undefined) await db.outbox.delete(change.id);` (which silently deletes an outbox row edited mid-push, violating §7.3 and §7.7 invariant 1) and running `npx vitest run --project web src/sync/scenarios.test.ts src/sync/engine.test.ts --maxWorkers=1` **passed `55/55` tests (exit 0)** (restored immediately; `git diff` empty).
  - **v8 coverage gaps in `apps/web/src/sync/`:** `pull.ts:66-82` (`dedupeTable` on logical-key tables `dayStatus` / `exercisePrefs`: **0% covered**), `pull.ts:211` (multi-page pull cursor advance `since = page.nextSeq`: **0% covered**), `push.ts:189-191` (pre-send `pushLimitError` holding a record as `tooLarge` in `buildBatch`: **0% covered** — `scenarios.test.ts:299` sets `maxBlobChars: 300` on `referenceServer` only, testing server-side `413` rather than pre-send `pushLimitError`), and `apply.ts:162` (enqueuing merged winner to `outbox` when `merged !== remote` on pull: **0% covered**).
  - **Additional untested spec branches:** mid-full-resync interruption restarting at `since=0` in `mode=full`, unknown `410` `reason` handling in `engine.ts`, two devices pulling a record missing a defaulted field without adding an `outbox` row, wire `deleted` vs decrypted `record.deleted` precedence, replayed `ok` older than a prior pull (`stored.seq > outcome.seq`), replayed conflict `current` rows, `507` continuing pulls on subsequent runs, `426` making no further requests on subsequent triggers, and the 5-round push cap (`MAX_PUSH_ROUNDS = 5`).
- **Suggested fix:** Add a `fast-check` (or replayably seeded PRNG) simulation in `scenarios.test.ts` driving 2–4 `fake-indexeddb` devices with ±3-day clock skew and asserting nonzero fault counts for persist-before-send crashes, duplicate deliveries, and dropped responses alongside all five §7.7 invariants; add direct tests for mid-push `rev` mutation (so dropping `row?.rev === change.rev` fails) and for every uncovered branch listed above; update `docs/notes/B4b.md:47,201`.

---

### 2. [major] `expectedTables` inspects only `recordSeq` and `outbox`, omitting `SYNCED_TABLES`: cross-table ID swap bypass and silent local record loss during Merge

- **Where:** `apps/web/src/sync/apply.ts:51-66,139-151`, `apps/web/src/sync/pull.ts:156-168,174-201`
- **What is wrong:** `B4b.md:162-164` and `B4b-review.md` Focus Item 11 require checking after decrypt that `t` matches *"the table the client already holds or pushed that id in"* (since table `t` is inside the encrypted payload rather than the AAD), failing closed (`foreign` `'decrypt'`) on mismatch. `expectedTables(db, ids)` (`apply.ts:51-66`) checks only `db.recordSeq.bulkGet(ids)` and `db.outbox.bulkGet(ids)` — it never checks `SYNCED_TABLES`, and it runs outside the apply transaction. Any record created or imported while local-only before `signIn(..., Merge)` — and any record on a device after `forgetServerState()` clears `recordSeq` during an `accountReset` or `differentAccount` Merge (`account.ts:274-275`) — has neither a `recordSeq` row nor an `outbox` row when `completeMerge` runs `pullAll(db)` (`account.ts:288`).
- **Evidence:** Reproduced against the real `pullAll` + `signIn` Merge path:
  1. Device B creates a local workout with `id = sharedId` in `db.workouts` while signed out (`recordSeq` and `outbox` are both empty).
  2. Server holds a valid encrypted blob for `id = sharedId` whose plaintext says `{"t":"waterLogs","r":{...}}` (`seq = 1`).
  3. Device B signs in with `{ merge: true }`. `expectedTables(db, [sharedId])` returns `undefined`, so `decryptForApply` (`pull.ts:156`) accepts `t = 'waterLogs'`, `applyServerRow` writes `sharedId` into `db.waterLogs` (`db.workouts` still holds `sharedId`, violating cross-table primary-key uniqueness) and sets `db.recordSeq[sharedId] = { id: sharedId, table: 'waterLogs', seq: 1 }`.
  4. `completeMerge` then calls `enqueueAllSynced(db, { withoutRecordSeq: true })` (`apps/web/src/db/account.ts:61-62`), which checks `known.has(record.id)` by ID alone (`recordSeq` has `sharedId`) and skips `db.workouts[sharedId]`. The local workout is never pushed and is silently stranded local-only forever.
- **Suggested fix:** In `expectedTables(db, ids)`, for any ID unresolved by `recordSeq` and `outbox`, scan `SYNCED_TABLES` by primary key (`syncedTable(db, table).where(':id').anyOf(unresolved).primaryKeys()`). Inside `applyServerRow`'s Dexie transaction (which already locks `...syncedStores(db), db.outbox, db.recordSeq, db.foreign`), re-verify that `row.id` does not exist in `recordSeq`, `outbox`, or any `SYNCED_TABLES` store other than `decrypted.table`; if it does, quarantine the row to `db.foreign` with `reason: 'decrypt'`.

---

### 3. [major] ADR-0005 §1 passphrase `containsUsername` check is bypassed in `changePassphrase`, `recover`, and `resetAccount`

- **Where:** `apps/web/src/workers/crypto.worker.ts:736,769,791`, `apps/web/src/sync/account.ts:473-507,544-576,593-623`
- **What is wrong:** ADR-0005 §1 (`docs/adr/0005-auth-and-e2e-encryption.md:23-24`) and `ARCHITECTURE.md` §10 (`line 1184`) require rejecting passphrases that contain the normalized username (`reason: 'containsUsername'`). `prepareSignup` passes `username` to `checkPassphraseRules(passphrase, username, ...)` (`crypto.worker.ts:661`), but `completeRecovery` (`:736`), `preparePassphraseChange` (`:769`), and `prepareReset` (`:791`) hardcode `null` as the username argument, and `account.ts` does not call `checkPassphrase(newPassphrase, username)` despite holding `name` in `recover` (`account.ts:477`) and `identity.username` in `changePassphrase` (`:550`) and `resetAccount` (`:599`).
- **Evidence:** Tested against `createAccount`, `changePassphrase`, `resetAccount`, and `recover` for username `'lifter_01'` and passphrase `'my lifter_01 secret phrase'` (26 chars, not on blocklist):
  - `createAccount('lifter_01', 'my lifter_01 secret phrase')` → `{ ok: false, error: 'weakPassphrase', reason: 'containsUsername' }`
  - `changePassphrase(oldPass, 'my lifter_01 secret phrase')` → `{ ok: true }`
  - `resetAccount('my lifter_01 secret phrase')` → `{ ok: true }`
  - `recover('lifter_01', kit, 'my lifter_01 secret phrase')` → `{ ok: true }`
- **Suggested fix:** Pass `username` into `completeRecovery`, `preparePassphraseChange`, and `prepareReset` in `crypto.worker.ts` (or run `checkPassphraseRules(newPassphrase, username, ...)` first before any KDF/unwrap work) and update `account.ts` callers + `account.test.ts` / `crypto.worker.test.ts`.

---

### 4. [major] `signOut({ removeData: true })` and `deleteAccount({ keepLocalCopy: false })` leak `paused > 0` in `lifecycle.ts` and leave sibling tabs' engine/crypto worker open across database deletion

- **Where:** `apps/web/src/sync/account.ts:296-300,423-427,636-653`, `apps/web/src/sync/lifecycle.ts:36,53-54,107-124`, `apps/web/src/db/keys.ts:18-20`
- **What is wrong:**
  1. **Single-tab `paused` leak:** `signOut({ removeData: true })` (`account.ts:423-427`) calls `await pauseSync()` (`paused` increments `0 → 1`), then `await removeAllData()`, and returns without calling `resumeSync()` (and without `try/finally` if `removeAllData()` throws). `deleteAccount({ keepLocalCopy: false })` (`account.ts:652`) similarly skips `resumeSync()` when `removed === true`. Because `stopSync()` (`lifecycle.ts:107-111`) neither resets `paused = 0` nor resets `SyncStatus`, `paused` stays `1` for the rest of the page lifetime. When B8 navigates via TanStack Router (`/welcome`) instead of `window.location.reload()`, any subsequent `createAccount` or `signIn` in that tab calls `resumeSync()` (`paused` `1 → 1` if balanced only against its own `pauseSync()`, still `> 0`!), so `evaluateNow()` returns early at `if (paused > 0) return;` (`lifecycle.ts:54`) and **sync never starts**.
  2. **Multi-tab `versionchange` hazard:** `removeAllData()` (`account.ts:296-300`) posts no `castiron-sync` message before/after `deleteDatabase()`, `lifecycle.ts` does not subscribe to `onDbEvent` (`db/open.ts` `versionchange`), and `createKeysDb()` (`db/keys.ts:18-20`) inside `crypto.worker.ts` attaches no `db.on('versionchange', ...)` handler. In a second open tab: (a) if the crypto worker has opened `castiron` (`keys` store), an open worker connection without `close({ disableAutoOpen: true })` can block `deleteDatabase()` (`blocked` event) or auto-reopen and recreate an empty `castiron` DB if an operation races; and (b) a sibling leader tab hits `DatabaseClosedError` inside `engine.ts:375-377`, logs `runFailed`, and loops on backoff retries (`scheduleRetry()`).
- **Evidence:** Reproduced in a unit probe with `setLifecycleForTests`: `createAccount` (`startEngine` count = `1`) → `signOut({ removeData: true })` → `createAccount` + `evaluateSync()` leaves `startEngine` count at **`1`** (`paused` stuck at `1`; second account never starts syncing).
- **Suggested fix:**
  1. In `stopSync()` (`lifecycle.ts:107`), reset `paused = 0` and `setSyncStatus(DEFAULT_SYNC_STATUS)`; wrap `signOut({ removeData: true })` in `try/finally` so a failed `removeAllData()` never strands `paused > 0`; broadcast `{ type: 'status', status: 'account' }` (or a dedicated stop notice) so sibling tabs stop their engine and terminate their crypto worker *before* `deleteDatabase()`.
  2. Subscribe to `onDbEvent` in `lifecycle.ts` so `'versionchange'` calls `stopSync()` and terminates any active crypto worker client.
  3. In `createKeysDb` (`db/keys.ts:18-20`), register `db.on('versionchange', () => { db.close({ disableAutoOpen: true }); return false; })`.

---

### 5. [major] `e2e/sync.spec.ts:279` keepalive test flakes (2/3 failures on `iphone-webkit` under `--repeat-each 3`) due to unguarded WebKit navigation-cancelled pull `pageerror`

- **Where:** `e2e/sync.spec.ts:29-31,279-335`
- **What is wrong:** In `leaving the page resends the pending batch with keepalive (§19 #5)` (`e2e/sync.spec.ts:279`), the route handler aborts the initial non-keepalive `POST /api/sync/push` (`:302`), which puts the engine into a ~2 s backoff retry. When that retry starts its `GET /api/sync/pull?since=1` right as `await page.goto('/today')` navigates away (`:323`), WebKit cancels the in-flight pull fetch and emits an uncaught rejection surfaced by Playwright as `pageerror: Fetch API cannot load http://localhost:4915/api/sync/pull?since=1 due to access control checks.`. The spec's `OFFLINE_FETCH` allowlist (`:29-31`) matches only `/^console\.error: Failed to load resource:/`, so `cspGuard` fails the test.
- **Evidence:** Running `npx playwright test e2e/sync.spec.ts --repeat-each 3` (`E2E_PORT=4915`) failed **2 of 3** `iphone-webkit` runs of `e2e/sync.spec.ts:279` at `e2e/support/test.ts:111` with:
  `Unexpected console/page errors: pageerror: Fetch API cannot load http://localhost:4915/api/sync/pull?since=1 due to access control checks.`
- **Suggested fix:** In the keepalive test, either delay/coordinate `GET /api/sync/pull` during the pre-navigation window so no pull fetch is mid-flight at `page.goto('/today')`, or add a keepalive-test-scoped `allowedConsoleErrors` regex `/^pageerror: Fetch API cannot load https?:\/\/[^/]+\/api\/sync\/(?:pull|push)\b.* due to access control checks\.$/` (documenting WebKit's navigation-abort `TypeError` message).

---

### 6. [minor] `referenceServer.ts` breaks `minValidSeq <= seq` on `purgeTombstones` and `reset`, and omits B3's two-layer pipeline precedence & blob header checks

- **Where:** `apps/web/src/sync/test/referenceServer.ts:103-107,219-237,369,415-416,477,538-545`
- **What is wrong:**
  1. **Broken `minValidSeq` on purge and reset (Focus Item 2):** `purgeTombstones(username, upTo)` (`:538-545`) sets `user.minValidSeq = Math.max(user.minValidSeq, upTo + 1)`, and `reset` (`:415-416`) sets `user.minValidSeq = user.seq + 1` without incrementing `user.seq += 1` (unlike `apps/server/src/routes/account.ts:183` and `apps/server/src/jobs/daily.ts:52`, which sets `min_valid_seq = MAX(purged seq)` so `minValidSeq <= seq` always holds).
  2. **Missing two-layer pipeline precedence (Focus Item 1):** `fetchFn` (`:477`) parses JSON before checking `426` (`X-Castiron-Client`), `Content-Type` `400`, `1 MiB` body `413` (`maxBodyBytes` runs inside `push()` at `:220` *after* `401` instead of in the pipeline before `401`), or `requireSession` (`401`). Thus an unauthenticated push with malformed JSON returns `400` instead of `401`, and a `> 1 MiB` unauthenticated push returns `401` instead of `413`.
  3. **Blob framing mismatch:** `push()` (`:232-237`) omits checking `bytes[0] === 0x01` and checks `blobDekGen !== body.dekGen` *after* batch replay returning `409 stale_key` instead of `apps/server/src/sync/push.ts:62-76`, which checks `0x01` + `blobDekGen === body.dekGen` *before* `413`/`422`/`409`, returning `400 bad_request`.
- **Evidence:** Replaying Focus Item 2's B3 fixture on `createReferenceServer()` (`501` live rows `seqs 1–501`, tombstone at `seq = 502`, then `server.purgeTombstones('lifter', 502)`): full resync ends at `cursor = 502` (`nextSeq = max(501, user.seq=502) = 502`), and the very next incremental pull `GET /api/sync/pull?since=502` returns **`410 purged`** (`since 502 < minValidSeq 503` while `mode !== 'full'`), causing an **infinite 410 resync loop** on the reference server!
- **Suggested fix:** In `purgeTombstones`, advance `user.minValidSeq` to `Math.max(user.minValidSeq, maxActuallyPurgedSeq)` (never `upTo + 1`); in `reset`, increment `user.seq += 1` and set `user.minValidSeq = user.seq`; in `fetchFn`, mirror `apps/server/src/pipeline.ts` (`426` → `Content-Type 400` → `maxBodyBytes 413` → `401` → JSON/Zod/`0x01`/`body.dekGen` `400` → `pushLimitError 413` → `422` → `409` → `507`), and add a unit test replaying B3's `501 live + purged 502` fixture.

---

### 7. [minor] `engine.ts` permanently drops its `429` retry timer if `setTimeout` fires `1 ms` early

- **Where:** `apps/web/src/sync/engine.ts:164-172,241-246,361-363`
- **What is wrong:** On `429 rate_limited`, `engine.ts:241-245` sets `rateLimitedUntil = now() + delay` and schedules `setTimeout(..., delay)`. When that callback runs (`:168-171`), it sets `retryTimer = null` and calls `void run('full')`. Inside `run()` (`:363`), `if (now() < rateLimitedUntil) return;` exits early **without** rescheduling `retryTimer`. Because `Date.now()` vs `setTimeout` on Windows/browsers routinely fires `1–15 ms` before `Date.now() >= start + delay` (and `backoffDelay` is also sampled twice at `:243` and `:166` with independent random jitter when `Retry-After` is absent!), the engine becomes stranded in `'retrying'` with `retryTimer === null` until a manual user trigger occurs.
- **Evidence:** Reproduced with `createEngine` on `429` + `Retry-After: 900`: firing the scheduled timer at `t = 899,999 ms` (`1 ms` early) cleared `retryTimer` and exited at `:363`; advancing `now` to `t = 1,000,000 ms` triggered **0** follow-up requests.
- **Suggested fix:** Compute `delay` once in `applyOutcome` (`429`), pass it directly to `scheduleRetry(delay)`, and in `run()` (`:363`), when `now() < rateLimitedUntil`, ensure `if (retryTimer === null && active()) scheduleRetry(rateLimitedUntil - now());` before returning.

---

### 8. [minor] `403 forbidden` is collapsed into `'server'` in `account.ts` and `STATUS_COPY.badRequest` in `engine.ts`

- **Where:** `apps/web/src/sync/account.ts:43-76,157-177`, `apps/web/src/sync/engine.ts:50-61,234-264`
- **What is wrong:** Focus Item 1 notes *"Map by status and `error.code`: 403 and 409 each carry two codes."* While `403 csrf_failed` is retried once with a fresh `/api/auth/csrf` token (`transport.ts:231-237`), `403 forbidden` (bad `Origin` / `Sec-Fetch-Site`) has dedicated user-facing copy in `docs/design/content.md:191` and `docs/task-specs/B8.md:106-107` (*"The server blocked this request for security. Reload Castiron and try again."*). Mapping `403 forbidden` to `'server'` (`account.ts:176`) makes it indistinguishable from `500 server_error`, and `engine.ts:263` falls through to `STATUS_COPY.badRequest` (*"Sync paused due to a client error."*). Separately, `engine.ts:238-254` checks `status` without checking `error.code` on `426`, `429`, and `507`.
- **Suggested fix:** Add `'forbidden'` to `AccountErrorCode` (`account.ts:43`) and `STATUS_COPY.forbidden` in `engine.ts:50`, map `status === 403 && code === 'forbidden'` to it in both places, and check both `status` and `code` in `engine.ts:238-254`.

---

### 9. [minor] Push-conflict `current` apply tracks touched `tables` in `push.ts` but never calls `dedupeTable`

- **Where:** `apps/web/src/sync/push.ts:60,283,310,317`, `apps/web/src/sync/engine.ts:319-334`
- **What is wrong:** When a push returns `{ status: 'conflict', current: { seq, deleted: false, blob } }`, `applyResults` (`push.ts:310`) applies the decrypted server row via `applyServerRow` and records `tables.add(res.table)` on `PushRoundResult.tables` (`push.ts:60,317`), yet neither `push.ts` nor `engine.ts:319-334` ever reads `result.tables` or calls `dedupeTable(db, table)` for `LOGICAL_KEY_TABLES` (`dayStatus`, `exercisePrefs`), unlike `pullAll` (`pull.ts:214-216`).
- **Suggested fix:** Export `dedupeLogicalTables(db, tables)` from `pull.ts` (or `apply.ts`) and run it at the end of `pushRound` whenever `tables.size > 0` before returning.

---

### 10. [minor] Entry-chunk hoisting (`+2.41 KB` gzip now, `+0.55–0.90 KB` more at B8) and `[INEFFECTIVE_DYNAMIC_IMPORT]` warning in `main.tsx:34`

- **Where:** `apps/web/src/main.tsx:34`, `apps/web/src/sync/index.ts:4-6,39-73`, `apps/web/src/sync/lifecycle.ts:10-19`, `apps/web/src/sync/state.ts:1-172`, `apps/web/src/db/keys.ts:1-158`
- **What is wrong:** `sync/index.ts:4-6` claims *"Only this file, `status.ts` and `lifecycle.ts` are in the initial bundle"*, and `main.tsx:34` dynamically imports `@/sync` (`import('@/sync').then((sync) => sync.startSync(appVersion))`). Because `Shell.tsx`, `MoreHub.tsx`, and `TodayPage.tsx` statically import `useSyncStatus` from `@/sync`, Rolldown emits `[INEFFECTIVE_DYNAMIC_IMPORT]` and hoists `@/sync` plus everything `lifecycle.ts` imports (`state.ts`, `db/keys.ts`, `version.ts`) into `index-DPDsSaBw.js`. Worse, once B8's lazy routes import `createAccount`, `normalizeRecoveryKey`, etc. from `@/sync`, Rolldown will retain all 15 wrapper functions in `sync/index.ts:41-73` and the rest of `db/keys.ts` (`CROCKFORD`, `normalizeRecoveryKey`, `putWrappedDek`, `loadDek`) inside the entry chunk.
- **Evidence:** Sourcemap build (`npx vite build --sourcemap true`) + `index-DPDsSaBw.js` symbol audit (see **Bundle Analysis** below for full breakdown).
- **Suggested fix:** See **Bundle Analysis** below (`~1.4–1.6 KB` immediate gzip savings + avoiding `~0.55–0.90 KB` post-B8 hoisting, plus eliminating the build warning).

---

### 11. [nit] `fromBase64url` (`apps/web/src/db/keys.ts:139-157`) accepts non-canonical non-zero trailing bits

- **Where:** `apps/web/src/db/keys.ts:139-157`
- **What is wrong:** When `input.length % 4` is `2` or `3`, `fromBase64url` discards remaining `bits` (`2` or `4` bits) without checking that the unused low bits of `value` are `0`. Thus two distinct strings (`'Zg'` and `'Zh'`) decode to the same `Uint8Array([102])`, whereas `@castiron/core/sync`'s `isBase64url('Zh')` (`packages/core/src/sync/protocol.ts:127`) rejects `'Zh'`.
- **Evidence:** `fromBase64url('Zh')` returns `Uint8Array([102])` while `isBase64url('Zh')` returns `false`.
- **Suggested fix:** Before `return out;` (`db/keys.ts:156`), add `if ((value & ((1 << bits) - 1)) !== 0) throw new TypeError('Non-canonical base64url');`.

---

### 12. [nit] `e2e/support/client-ip.ts:18-25` ignores `project` and `testId` and collides when `workerIndex >= 12` or `counter >= 64`

- **Where:** `e2e/support/client-ip.ts:18-25`
- **What is wrong:** `B4b.md:151` specifies an RFC 5737 `X-Forwarded-For` address *"derived from project, `workerIndex` and `testId`"*. `clientIpFixture` instead computes `(testInfo.workerIndex * 64 + counter) % 762` (`counter += 4`), ignoring `project` and `testId`. Across 3 projects / retries (`workerIndex` grows past `11` whenever a worker restarts on failure or `--workers > 11`), `workerIndex = 12` (`12 * 64 = 768 ≡ 6 mod 762`) collides with `workerIndex = 0`, and worker `0`'s 17th `clientIp` fixture (`counter = 64`) collides with worker `1`'s 1st (`1 * 64 + 0 = 64`).
- **Suggested fix:** Hash `${testInfo.project.name}:${testInfo.workerIndex}:${testInfo.testId}:${testInfo.repeatEachIndex}:${testInfo.retry}:${slot}` (FNV-1a 32-bit mod `762`) into the three RFC 5737 `/24` blocks.

---

### 13. [nit] `transport.ts` omits `UpdateRequiredResponse` / `GoneErrorResponse` required-field validation and drops unknown `410` `reason` strings before logging; `engine.ts:48` copies `LIMITS.maxChanges`

- **Where:** `apps/web/src/sync/transport.ts:95-101,180-195`, `apps/web/src/sync/engine.ts:48,281`
- **What is wrong:**
  1. Focus Item 3 requires parsing error responses with `@castiron/core/sync`'s `GoneErrorResponse` and `UpdateRequiredResponse`. `transport.ts:180-195` parses only `ErrorEnvelope` (`{ error: { code, message } }`), so a `426` missing `minClientVersion` is still accepted as `update_required` and a `410` missing `minValidSeq` defaults `minValidSeq` to `0`. Moreover, an unknown `410` `reason` is coerced to `'unknown'` in `transport.ts:99`, preventing `engine.ts:218` (`log('warn', 'sync', 'pull.gone', { reason: res.reason })`) from logging the server's reason code (`B4b.md:84`).
  2. `engine.ts:48` defines `const BATCH_LIMIT = 200;` (`:281`) instead of importing `LIMITS.maxChanges` from `@castiron/core/sync` (`push.ts:28` already uses `LIMITS.maxChanges`).
- **Suggested fix:** Validate `426` against `UpdateRequiredResponse` and `410` against `GoneErrorResponse.omit({ reason: true })` while preserving safe token-shaped `reason` strings (`/^[a-z0-9_-]{1,32}$/i`, falling back to `'unknown'`), and replace `BATCH_LIMIT` in `engine.ts` with `LIMITS.maxChanges`.

---

## Bundle Analysis (`191.83 KB` → `194.24 KB` gzip; budget `200.00 KB`)

Inspected `apps/web/dist/assets/index-DPDsSaBw.js` (`620.44 KB` raw / `193.80 KB` gz) and a parallel sourcemap build (`npx vite build --sourcemap true`):

### Sync, crypto, and account modules currently in the entry chunk (`index-DPDsSaBw.js`)

| Module | Minified bytes | Standalone gzip | Symbols retained in `index-DPDsSaBw.js` | Needed on signed-out boot? |
| --- | ---: | ---: | --- | --- |
| `apps/web/src/sync/state.ts` | `2,221 B` | `~761 B` | `StoredIdentitySchema`, `PendingBatchSchema`, `HeldTooLargeSchema`, `getIdentity`, `getCursor`, `setCursor`, `getFullResync`, `setFullResync`, `getPendingBatch`, `setPendingBatch`, `getHeldTooLarge`, `setHeldTooLarge`, `getLastSyncAt`, `setLastSyncAt` | **Only** a lightweight `db.syncState.get('identity')` read (not batch/cursor/held-record schemas & helpers) |
| `apps/web/src/sync/status.ts` | `1,274 B` | `~669 B` | `DEFAULT_SYNC_STATUS`, `useSyncStatus`, `getSyncStatus`, `setSyncStatus`, `subscribeSyncStatus`, `refreshSyncStatus`, `publishSyncStatus` | `useSyncStatus` store (`~450 B` min) is needed by `Shell`/`MoreHub`/`TodayPage`; `refreshSyncStatus` & `publishSyncStatus` are only needed when signed in |
| `apps/web/src/db/keys.ts` | `931 B` | `~508 B` | `DEK_ID`, `hasDek`, `clearKeys`, `toBase64url`, `fromBase64url`, `B64URL_INDEX` (`clearKeys` is also pulled via `db/account.ts`) | **No** when `identity === null` (99%+ of local-only boots); remaining `keys.ts` exports (`CROCKFORD`, `normalizeRecoveryKey`, `putWrappedDek`, `loadDek`) will also hoist into `index-*.js` once B8 imports `normalizeRecoveryKey` from `@/sync` |
| `apps/web/src/sync/lifecycle.ts` | `843 B` | `~522 B` | `startSync`, `stopSync`, `pauseSync`, `resumeSync`, `syncNow`, `evaluateSync` | Only the tiny signed-out check (`identity === null` → `DEFAULT_SYNC_STATUS`) |
| `apps/web/src/sync/version.ts` | `276 B` | `~195 B` | `setClientVersion`, `getClientVersion`, `awaitClientVersion` (note: sourcemap VLQ attributes Rolldown's shared `__vitePreload` helper to adjacent `version.ts`) | Only storing `appVersion` string (1 line) |
| `apps/web/src/sync/index.ts` | `~0 B` now (`~1.2 KB` min at B8) | `~0 B` now (`~0.55 KB` gz at B8) | Re-exports; its 15 `createAccount`…`benchmarkKdf` wrappers are tree-shaken today ONLY because B8 hasn't imported them yet | **No** — B8 account screens are lazy routes |

- **Confirmed absent from entry chunk:** `engine-CCv4j_n6.js` (`39.21 KB` raw / `14.48 KB` gz: `engine.ts`, `pull.ts`, `push.ts`, `apply.ts`, `merge.ts`, `transport.ts`, `crypto-client.ts`), `crypto.worker-CN8p7nV4.js` (`254.78 KB` raw: `crypto.worker.ts`, `hash-wasm`, `comlink`, `eff_large_wordlist.txt`, `common-passwords.txt`), and `account.ts` (tree-shaken until B8 imports it).

### Concrete moves behind dynamic imports & expected savings

1. **Split signed-out fast path from signed-in lifecycle + `state.ts` + `db/keys.ts` (`~1.1–1.3 KB` gzip saved immediately):** In `lifecycle.ts`, read `const row = await db.syncState.get('identity'); if (row === undefined) { setSyncStatus(DEFAULT_SYNC_STATUS); return; }` directly, and dynamically `import('./engine.ts')` (moving `state.ts`, `hasDek` from `db/keys.ts`, `refreshSyncStatus`/`publishSyncStatus`, and `version.ts` consumer logic into the lazy engine/account chunk). Also dynamically import `clearKeys` inside `db/account.ts`'s `forgetAccount` (only called during account transitions, never on signed-out boot) so `db/keys.ts` (`toBase64url`, `fromBase64url`, `B64URL_INDEX`) leaves the entry chunk completely.
2. **Move account API & `normalizeRecoveryKey` off the `@/sync` barrel imported by `Shell.tsx`, or import `@/sync/status` by file in `Shell`/`MoreHub`/`TodayPage` (`~0.25–0.30 KB` gzip saved now + prevents `~0.55–0.90 KB` gzip regression when B8 lands):** Importing `useSyncStatus` by file (`@/sync/status`, matching the `@/db/...` by-file rule from `74d0181`) lets `main.tsx:34`'s `import('@/sync')` (or static `import { startSync } from '@/sync/lifecycle'`) work without Rolldown's `[INEFFECTIVE_DYNAMIC_IMPORT]` warning and keeps all 15 account wrappers + `normalizeRecoveryKey` out of the entry chunk when B8 wires `/account/*`.
- **Total expected entry-chunk reduction:** **`~1.4–1.6 KB` gzip immediately** (bringing initial route from `194.24 KB` down to `~192.7 KB` gzip) plus **`~0.55–0.90 KB` gzip prevented** when B8 merges.

---

## Widened-Scope Review

1. **Boot wiring (`apps/web/src/app/boot.ts`, `boot.test.ts`, `apps/web/src/main.tsx`):**
   - **Order (ARCH §3.2):** `restTimer` → `catalog` → `sync` → `housekeeping` (`boot.ts:169-180`), verified by `boot.test.ts:242-275`.
   - **Failure isolation & non-blocking:** `runIdleSteps` catches errors per step, logs `boot/sync.failed` with `errorCode(err)`, and still runs `housekeeping` (`boot.ts:78-82`, tested in `boot.test.ts:277-302`). `startSync` resolves as soon as `evaluateNow()` finishes reading `identity` / calling `loaded.startEngine()` (requesting the Web Lock asynchronously without awaiting `run()`), verified in `lifecycle.test.ts:70-96`.
   - **By-file `@/db` imports:** Preserved in both `boot.ts:19-24` and `main.tsx:9-10`. (Fix `main.tsx:34`'s `@/sync` barrel interaction per Issue 10.)
   - **Signed-out network & chunk isolation:** Verified in Playwright (`e2e/sync.spec.ts:52-79`) and against built assets (`dist/assets/`): a signed-out boot makes zero `/api/*` requests and zero requests for `engine-*.js`, `account-*.js`, or `crypto.worker-*.js`.
2. **Test-only sync harness (`apps/web/src/sync/testing/**`, `e2e/support/sync-harness.ts`):**
   - **Import & build isolation:** Grepped repo-wide and across `apps/web/dist/**` + `apps/web/dist/sw.js` (`26` precache entries): zero references outside `e2e/support/sync-harness.ts` and `apps/web/src/sync/testing/e2eSync*.ts`; `0` hits for `castironSync`, `e2eSync`, `sync/testing`, or `referenceServer` in `dist/` or `sw.js`.
   - **Real worker & untouched CSP:** `e2e/support/sync-harness.ts:55-80` bundles the real `apps/web/src/workers/crypto.worker.ts` (and `e2eSync.ts` entry) on the fly with `esbuild` (`format: 'esm'`) and serves them on same-origin `/__e2e__/sync/*` via Playwright `context.route`, matching `script-src 'self'; worker-src 'self'`. `apps/web/public/_headers` and `apps/server` CSP headers are untouched (`git diff` empty).
   - **Scope discipline:** `e2eSync.ts` exposes only `createAccount`, `signIn` (`{ merge: true }`), `signOut` (`{ removeData: true }`), and `benchmarkKdf`; all workout/water edits, reload persistence, multi-tab status, offline queue, and keepalive sync run through the real app UI and real `engine-*.js`.
3. **`TRUSTED_PROXIES` (`playwright.config.ts:62`) and `e2e/support/client-ip.ts`:**
   - `TRUSTED_PROXIES: '127.0.0.1,::1'` appears **only** in `playwright.config.ts:62`'s `webServer.env`. `apps/server/src/config.ts` and `apps/server/src/client-ip.ts` are untouched: when `TRUSTED_PROXIES` is unset in production, `parseTrustedProxies(undefined)` returns an empty `Set`, trusting no `X-Forwarded-For` header.
   - **Auth request counts vs `IP_LIMIT` (`10 / 60 s / IP`):** Across `e2e/sync.spec.ts`'s 5 tests, auth requests (`/api/auth/prelogin|register|login|recover|logout`) per test are: test 1 = `0`, test 2 = `1` (`register`), test 3 = `0`, test 4 = `1` on `ip(0)` (`register`) + `2` on `ip(1)` (`prelogin` + `login`), test 5 = `1` (`register`) — at most `2` auth requests per IP (`<= 10`). See Issue 12 nit to hash `project` and `testId` in `client-ip.ts`.

---

## Security Checklist & Focus-Item Boundary Verification

Every item in `B4b.md`'s Security checklist and `B4b-review.md`'s Focus Items was verified independently by code inspection and live probes:

- **Keys & worker (`crypto.worker.ts`, `db/keys.ts`):**
  - Argon2id uses `memorySize: 65536`, `iterations: 3`, `parallelism: 1`, `hashLength: 32` on `passphrase.normalize('NFKC')` (`crypto.worker.ts:39,264-279`); prelogin `kdf` is parsed by `@castiron/core/sync` `Kdf` (`account.ts:378`) and also hardened in `assertValidKdf` (`crypto.worker.ts:251-262`).
  - HKDF-SHA-256 uses empty salt `new Uint8Array(0)` and exact info strings `castiron/auth/v1`, `castiron/kek/v1`, `castiron/verify/v1`, `castiron/recovery-kek/v1` (`crypto.worker.ts:44-49,286-309`).
  - Stored DEK is imported with `extractable: false` (`crypto.worker.ts:321`); verified `crypto.subtle.exportKey('raw', entry.key)` throws `InvalidAccessError`.
  - Session handles expire at `HANDLE_TTL_MS = 600_000` (`10 min`, `crypto.worker.ts:41,164-171`), `forget()` clears `handles` and `activeDek` and zeroizes `raw` buffers (`:192-199,645-647`), and Argon2/HKDF/unwrap/plaintext buffers are `.fill(0)`ed in `finally` blocks (`:296-308,337,373,530,683,701,722,761,784,812`).
  - **Passphrase rules & generator:** Probed `14` NFKC code points → `tooShort`, `15` → `ok`, `128` → `ok`, `129` → `tooLong`, mixed-case `'Password1234567'` (lowercased hit in `common-passwords.txt`) → `common`. `generatePassphrase` (`crypto.worker.ts:212-227`) rejection-samples `7,776` EFF words (`limit = Math.floor(65536 / 7776) * 7776 = 62,208`, zero modulo bias) and joins 6 words with `' '` (including hyphenated words `drop-down`, `felt-tip`, `t-shirt`, `yo-yo`); verified space-joined words derive the identical key at login while hyphen-joining the same 6 words derives a distinct key (`containsUsername` gap in `recover`/`changePassphrase`/`resetAccount` reported as Issue 3).
  - **Recovery key boundaries:** Probed `'U'` (excluded Crockford char), `29` symbols, and `31` symbols: `normalizeRecoveryKey` (`db/keys.ts:62-84`) returns `null` for all three, `checkRecoveryKit` / `startRecovery` returns `invalidRecoveryKey` → mapped to `'wrongKey'` with **zero** network requests (`account.test.ts:415-426` + live probe).
- **Record encryption & AAD (`crypto.worker.ts:447-557`):**
  - Wire blob is `0x01 ‖ dekGen (uint32 BE) ‖ iv (12 random bytes) ‖ AES-256-GCM(ciphertext + 16-byte tag)` over UTF-8 `{"t":<table>,"r":<record>}`.
  - AAD is `castiron:rec:v1|${userId}|${recordId}|${String(dekGen)}` (no table in AAD). Swapped `id`, `userId`, `dekGen`, or flipped byte fails closed to `foreign` (`reason: 'decrypt'`). Known-ID table mismatch in `recordSeq`/`outbox` fails closed (`scenarios.test.ts:251-277`), **except** when the local record exists only in `SYNCED_TABLES` with no `recordSeq`/`outbox` row (reported as Issue 2).
- **Transport, headers, limits, retries, & leaving the page:**
  - **Where `X-Castiron-Client` comes from:** `apps/web/package.json` `"version": "0.1.0"` → `apps/web/src/main.tsx:12,32` → `boot()` → `startSync(appVersion)` → `setClientVersion(appVersion)` (`apps/web/src/sync/version.ts:22`) → `transport.ts:137` sends `X-Castiron-Protocol: '1'` and `X-Castiron-Client: '0.1.0'` on every `/api/*` request (`health` is never called by sync).
  - **Held `tooLarge` boundary & later edit:** Probed `buildBatch` (`push.ts:136-214`) at `65,536` decoded bytes (`87,382` base64url chars = `LIMITS.maxBlobChars`) → accepted and sent; `65,537` decoded bytes (`87,383` chars) → caught by `@castiron/core/sync` `pushLimitError` before `POST`, stored in `syncState.heldTooLarge` (`{ id, table, rev }`), logged as `push.recordTooLarge` (code + byte count + table only), surfaced as `state: 'needsAttention'` while sibling outbox rows still push. **What a later edit does:** editing (or soft-deleting) the held record increments `outbox[id].rev` (`db/write.ts`), so on the next push round `hold.rev === row.rev` (`push.ts:146`) is `false`; the stale hold entry is pruned (`push.ts:207`) and the smaller edited record encrypts and pushes normally.
  - **`429` missing `Retry-After`:** `parseRetryAfter(null)` (`transport.ts:46`) returns `null`, `wait = 0` (`engine.ts:242`), so `engine.ts:243` falls back to normal exponential backoff (`2 s` doubling up to `5 min`, `±20%` jitter). With `Retry-After: 900`, `delay = max(900_000, backoff) = 900,000 ms` (`15 min`, honoring values `> 5 min`; early-timer edge case in Issue 7).
  - **`keepalive` boundary:** Probed `flushKeepalive` (`push.ts:352-393`) with a serialized body of `61,440` UTF-8 bytes (`60 KiB`) → calls `fetch(..., { keepalive: true })` and returns `true`; `61,441` bytes → makes **zero** `fetch` calls and returns `false`. `pagehide` never builds a new batch (`engine.ts:421`); `visibilitychange` → `hidden` flushes an existing `pendingBatch` (`<= 60 KiB`) or runs one push round if `pendingBatch === null` and `outbox.count() > 0` (`engine.ts:404-417`).
  - **Create-account tombstones & `confirm(`:** Probed `createAccount` with tombstones deleted `89` days ago and `91` days ago (`TOMBSTONE_MAX_AGE_MS = 90 days`, `db/account.ts:26`): the `89`-day tombstone is enqueued and pushed, while the `91`-day tombstone is excluded. Grepped `confirm(` across `apps/web/src/sync/**` and `apps/web/src/db/**`: **0 matches** (all prompts are typed `SignInChoices` / options).
  - **Secrets & uniform login errors:** Verified `prelogin` 404/invalid KDF, `login` 401, and post-login unwrap failure all return `{ ok: false, error: 'credentials' }` (`account.test.ts:199-243`); verified no passphrase, key, token, recovery kit, username, or record body reaches `lib/log.ts`, `db.diagnostics`, URLs, or `localStorage`.

---

## Ruling on Author's Deviations & Proposals (`docs/notes/B4b.md:200-226`)

1. **"No `fast-check`" (`B4b.md:201`):** **Reject — must change.** `fast-check` is already installed in `package.json:54` (no new dependency), and `scenarios.test.ts` does not actually contain seeded random 2–4 device interleaving tests (Issue 1).
2. **"U1 status exports kept" (`B4b.md:202`):** **Accept** keeping U1's `useSyncStatus` / status exports for compatibility, with Issue 10's bundle split so leader-only helpers and account wrappers do not bloat `index-*.js`.
3. **"Extra worker methods (`checkRecoveryKit`, `release`, `pendingCount`)" (`B4b.md:203`):** **Accept.** All three are internal to `sync/` (not exported from `@/sync`) and expose zero key bytes (`checkRecoveryKit` avoids consuming the single-use login handle when verifying a kit).
4. **"Two engine fixes (`ee2da3b`): 429 rerun & sticky `clockWarning`" (`B4b.md:204-206`):** **Accept sticky `clockWarning`** (though fix `B4b.md:206`'s wording: `clockWarning` in `engine.ts:141,346` stays `true` for the lifetime of the engine instance rather than clearing on a later pull, which is safe and non-nagging); **fix `429` early-timer stall** (Issue 7).
5. **"Lenient responses: unknown 410 reason & non-JSON 5xx" (`B4b.md:207-209`):** **Accept non-JSON 5xx → `offline`** (ARCHITECTURE §7.4 allows `offline` or `retrying` with the same 2 s → 5 min backoff and retained `pendingBatch`). **Accept unknown 410 reason → session check + full resync**, with Issue 13's nit fix so `transport.ts` preserves bounded unknown reason codes for `pull.gone` logging and validates `minValidSeq` / `minClientVersion`.
6. **"Merge choice: silent merge when `identity === null` and no local data" (`B4b.md:210`):** **Accept.** Matches ADR-0005 §1 and `B8.md:79` (nothing local to overwrite or upload).
7. **"Error mapping: `invalidKdf` → `credentials` in `signIn` / `server` elsewhere; `403` → `server`" (`B4b.md:211-213`):** **Accept `invalidKdf` mapping** (prevents oracle differentiation on login while flagging broken server KDF elsewhere). **Change `403 forbidden` mapping** to a distinct `'forbidden'` code and copy instead of `'server'` / `badRequest` (Issue 8).
8. **B8 & A1x follow-ups (`B4b.md:216-225`):** Agree with tracking stale doc notes (`ARCHITECTURE.md:951` hyphenated passphrases, `§8.2` `nextSeq`, `TRUSTED_PROXIES` naming) for A1x and removing `sync/testing/` + `e2e/support/sync-harness.ts` once B8's real account UI drives `e2e/sync.spec.ts`.

---

## Checked and Fine

- **Pull cursor & transaction discipline (`pull.ts`, `apply.ts`):** Decryption finishes outside Dexie transactions (`pull.ts:156,174-201`); `setCursor(db, page.nextSeq)` runs inside the page's single apply transaction (`pull.ts:183`); `recordSeq[id] >= row.seq` skips stale/replayed rows (`apply.ts:104`); `page.dekGen !== identity.dekGen` aborts before writing and sets `needsAttention` (`pull.ts:149-151`); wire `deleted` is overridden by decrypted `r.deleted` (`apply.ts:109-125`); `canonicalJson(merged) !== decrypted.remoteCanonical` avoids spurious outbox rows when a pulled record only lacked a Zod-defaulted field (`apply.ts:158-163`).
- **Full resync & 410 (`pull.ts:127-268`, `engine.ts:216-232`):** `fullResync` flag is persisted before page 1, every page passes `mode=full`, and the unseen-record pass (`reconcileUnseen`) clears `fullResync` atomically in the same transaction that hard-deletes unseen local tombstones (`record.deleted === true`) and re-enqueues unseen live records with `recordSeq = 0`. `410` checks `/api/auth/session` first and halts with `needsAttention` if `dekGen` changed.
- **Push batches & 413 halving (`push.ts`):** `pendingBatch = { batchId, userId, dekGen, changes }` is persisted before `POST` (`push.ts:211`) and resent verbatim across crashes/retries (`scenarios.test.ts:148-193`); dropped on `userId`/`dekGen` mismatch, account transitions, `410` full resync, or `422 batch_id_reused`; capped at `200` unique IDs and `900 KiB` skipping future-schema records (`record.v > CURRENT_SCHEMA_VERSION`); server `413` halves multi-record batches down to 1 and holds a single-record `413` as `tooLarge`.
- **Web Locks leader election & triggers (`engine.ts:432-557`):** Exclusive `navigator.locks.request('castiron-sync', ...)` ensures only the leader tab makes network requests, closing the leader hands over without reload (`e2e/sync.spec.ts:171-220`), both tabs share `useSyncStatus()` via `BroadcastChannel('castiron-sync')` + persisted `syncState`, 10 rapid writes coalesce into a single 2 s debounced run (`engine.test.ts:271-294`), the 5-minute interval runs only while `visibilityState === 'visible'`, and runs never overlap.
- **Account transitions (`account.ts`, `db/account.ts`):** Merge replaces local singletons (`settings`, `profile`, `targets`), drops their outbox rows, and hard-deletes local `checkIns` when remote `targets` exist (`account.test.ts:289-340`); sign-out keeping data preserves outbox queueing for subsequent same-user sign-in; passphrase change and kit rotation only re-wrap the existing DEK (`dekGen` unchanged); recovery always rotates the recovery kit; reset increments `dekGen`, revokes other sessions (`401`), and triggers the `accountReset` choice on Device B (`account.test.ts:512-565`).

---

## Unverified

1. **Real iPhone Argon2id (`64 MiB, t=3, p=1`) wall-clock & memory ceiling (ARCHITECTURE §19 #3, K5):** Desktop Chromium (`416 ms`), desktop WebKit (`452 ms`), and emulated `iphone-webkit` (`567 ms`) were measured on Windows; real iPhone hardware timing (`<= 1.2 s` target / `2.0 s` ceiling) requires physical device testing in Q4.
2. **Real iPhone Home Screen standalone PWA `fetch(..., { keepalive: true })` on `pagehide` / app-switcher swipe-away (ARCHITECTURE §19 #5, K5):** Verified in desktop/emulated WebKit (`e2e/sync.spec.ts:279`); Chromium skipped due to Playwright route interception limitation on unloading documents; physical iOS standalone WebKit verification remains for Q4.
3. **Real iPhone standalone PWA `navigator.locks` behavior across background/suspend (ARCHITECTURE §19 #7, K5):** Exercised across two Playwright `iphone-webkit` pages, not on physical iOS hardware.


---

## Re-review 1

VERDICT: PASS

Re-reviewed `c9e8107..0d875cd` on branch `Kav1n/b4b-sync` (13 author commits + 3 integration merges up to `aab01eb`).

- **Original 13 issues:** **13 FIXED, 0 PARTLY FIXED, 0 NOT FIXED**.
- **New issues:** **`0 blocker, 0 major, 0 minor, 2 nit`** (optional non-blocking follow-ups below).

### Item-by-Item Disposition (`c9e8107` → `0d875cd`)

| # | Original Issue | Status | Evidence (`file:line`, tests & independent repros/mutations) |
| --- | --- | --- | --- |
| 1 | [major] Multi-device property simulation, §7.7 invariants, `push.ts` mutation & uncovered branches | **FIXED** | `apps/web/src/sync/simulation.test.ts:1-354` runs `fast-check` (`SEED = 20261207`, `NUM_RUNS = 100`, overrideable via `SYNC_SIM_SEED`/`SYNC_SIM_RUNS`) over 2–4 `fake-indexeddb` devices with `±3` days of clock skew (`:93-98`), asserting all five §7.7 invariants (`:208-215,221-235,299-322`) and nonzero counts on all 6 fault counters (`crash`, `drop`, `dup`, `editMidPush`, `cutPull`, `skewOver24h` at `:53-60,350-352`). Every previously uncovered branch now has direct tests in `pull.test.ts:26-56` (`dedupeTable`), `apply.test.ts:124-175` (outbox merge, defaulted-field pull, wire vs decrypted `deleted`), and `scenarios.test.ts:849-1119` (mid-push `rev` edit, multi-page `nextSeq`, pre-send `pushLimitError` hold, interrupted full resync, unknown `410` reason, replayed `ok` & `conflict`, `507` continue, `426` halt, `MAX_PUSH_ROUNDS = 5`). False claims in `docs/notes/B4b.md:69,277` corrected. **Mutation checks:** mutating `push.ts:297` (`row?.rev === change.rev` → `row !== undefined`) failed both `simulation.test.ts` (`758 ms`) and `scenarios.test.ts:850` (`72 ms`); mutating `pull.ts:151` (dropping `getFlag(db, STATE.fullResync)`) failed `scenarios.test.ts:910` (`87 ms`); mutating `apply.ts:200` (skipping in-tx `heldTables`) failed `apply.test.ts:82,94`; mutating `apply.ts:219` (comparing raw `decrypted.record` instead of `read.remote`) failed `apply.test.ts:137` and `scenarios.test.ts:963`. |
| 2 | [major] Cross-table ID swap bypass in `expectedTables` & missing in-transaction check | **FIXED** | `apps/web/src/sync/apply.ts:61-90` (`expectedTables`) resolves remaining IDs across `SYNCED_TABLES` by primary key, and `heldTables` + `applyServerRow` (`apply.ts:100-125,199-204`, called inside the apply transaction at `pull.ts:191-194,264-267` and `push.ts:284-287`) quarantines any cross-table collision to `db.foreign` with `error: 'decrypt'`. Verified by `apply.test.ts:57-101`, `scenarios.test.ts:315-335`, and an independent Merge + race probe confirming `b.db.waterLogs.get(sharedId)` stays `undefined`, `b.db.bodyMetrics.get(sharedId)` is preserved, and `b.db.foreign.get(sharedId)` records `{ error: 'decrypt' }`. |
| 3 | [major] `containsUsername` bypassed in `changePassphrase`, `recover`, `resetAccount` | **FIXED** | `apps/web/src/workers/crypto.worker.ts:733,737,768,771,792,794` enforces `checkPassphraseRules(newPassphrase, username, ...)` in `completeRecovery`, `preparePassphraseChange`, and `prepareReset`, with `account.ts:493,568,614` passing the normalized username. Verified by `crypto.worker.test.ts:505-511,570-571,637-641`, `account.test.ts:516-533`, and our original `'lifter_01'` / `'my lifter_01 secret phrase'` probe across all four flows. |
| 4 | [major] `signOut({ removeData: true })` / `deleteAccount` `paused` leak & multi-tab `versionchange` | **FIXED** | `apps/web/src/sync/lifecycle.ts:165-176` resets `paused = 0` and `DEFAULT_SYNC_STATUS` in `stopSync()` (`try/finally`), `account.ts:308-313,437-445,657-674` broadcasts `DELETING_STATUS` before `deleteDatabase()` and resumes on failed deletes, `start.ts:62-67` and `lifecycle.ts:115-141` permanently stop sync on `DELETING_STATUS` or `onDbEvent('versionchange')`, and `apps/web/src/db/keys.ts:22-25` registers `db.on('versionchange', () => { db.close({ disableAutoOpen: true }); return false; })`. Verified by `lifecycle.test.ts:157-201`, `start.test.ts:108-124`, `account.test.ts:378-408,650-657`, `keys.test.ts:196-206`, and an independent probe covering `bootStartSync` → `createAccount` → mocked `Dexie.delete` failure (engine restarts cleanly) → `signOut({ removeData: true })` → second `createAccount` in the same tab (`startEngine` called again) + worker `createKeysDb` `versionchange` closure. |
| 5 | [major] `e2e/sync.spec.ts` keepalive WebKit `pageerror` flake | **FIXED** | `e2e/sync.spec.ts:308-317,336-343` deterministically awaits `pushFailed` right as an ordinary push aborts and immediately calls `page.goto('/today')` inside the retry backoff window so no `/api/sync/pull` request is in flight at navigation, requiring **zero** console-guard allowances. Verified with `npx playwright test e2e/sync.spec.ts --repeat-each 3` (`E2E_PORT=4915`): **`42 passed, 3 skipped, 0 failed` (`3.7m`)** across `desktop-chromium`, `iphone-webkit` (`15/15`), and `desktop-webkit` (`15/15`). |
| 6 | [minor] `referenceServer.ts` `minValidSeq <= seq` & two-layer push precedence | **FIXED** | `apps/web/src/sync/test/referenceServer.ts:133-139,251-271,297-315,454-455,591-603` sets `minValidSeq` to `max(minValidSeq, maxPurgedSeq)` on `purgeTombstones`, increments `user.seq += 1` with `user.minValidSeq = user.seq` on `reset`, enforces `426` → `Content-Type 400` → `maxBodyBytes 413` → `401` → JSON/schema/blob-header (`0x01` + `body.dekGen`) `400` → `pushLimitError 413` → `422` → `409` → `507`. Verified in `referenceServer.test.ts:75-168` and an independent engine-level replay of B3's `501 live + purged 502` fixture (see Nit R1-1). |
| 7 | [minor] `engine.ts` `429` early-timer stall & double jitter sample | **FIXED** | `apps/web/src/sync/engine.ts:167-174,243-248,367-380` samples `backoffDelay` once per `429` and reschedules `retryTimer` for `Math.max(1, rateLimitedUntil - now())` when `now() < rateLimitedUntil && retryTimer === null`. Verified by `engine.test.ts:258-311` and our independent `Retry-After: 900` `t = 899,999 ms` → `+1 ms` probe. |
| 8 | [minor] `403 forbidden` collapsed into `'server'` / `badRequest`; missing `code` checks | **FIXED** | `apps/web/src/sync/account.ts:57,174-175` maps `status === 403 && code === 'forbidden'` to `'forbidden'`, and `apps/web/src/sync/engine.ts:62,240-267` checks both `status` and `code` on `426`/`429`/`507`/`403` and shows `STATUS_COPY.forbidden` without a retry loop. Verified in `account.test.ts:488-514` and `scenarios.test.ts:596-597,618-648` (see doc Nit R1-2). |
| 9 | [minor] Push-conflict `current` apply skipped `dedupeTable` | **FIXED** | `apps/web/src/sync/push.ts:351-353` calls `await dedupeTables(db, result.tables)` whenever a push round's conflict resolution wrote server rows. Verified in `scenarios.test.ts:247-288` and our independent `dayStatus` conflict probe. |
| 10 | [minor] Entry-chunk hoisting & `[INEFFECTIVE_DYNAMIC_IMPORT]` build warning | **FIXED** | `main.tsx:14` statically imports `startSync` from `@/sync` (zero build warnings); `Shell.tsx:20` and `MoreHub.tsx:15` import `useSyncStatus` from `@/sync/status` while `TodayPage.tsx:5` stays on `@/sync`; `sync/start.ts` reads `db.syncState.get('identity')` directly and lazy-loads `lifecycle.ts` (`state.ts`, `db/keys.ts`, `statusShare.ts`) only when an identity row or cross-tab event arrives; `sync/shared.ts` holds the React-free store, client version, and boot listeners in one `0.47 KB` gzip shared chunk. Fresh `check:bundle`: **`166.75 KB` gzip** (`+1.44 KB` over B4c base `165.31 KB`, `+0.98 KB` excluding core `hlc.ts` `+0.46 KB`; details below). |
| 11 | [nit] `fromBase64url` accepted non-canonical trailing bits | **FIXED** | `apps/web/src/db/keys.ts:164` (`if (value !== 0) throw new TypeError('Non-canonical base64url');`). Verified by `keys.test.ts:177-193` (exact vectors `'Zh'`/`'Zm9'` + `fast-check` bit-flip property) and our independent probe. |
| 12 | [nit] `e2e/support/client-ip.ts` ignored `project` and `testId` | **FIXED** | `e2e/support/client-ip.ts:18-38` hashes `${project.name}:${workerIndex}:${testId}:${repeatEachIndex}:${retry}:${slot}` with 32-bit FNV-1a mod `762` across the three RFC 5737 `/24` ranges. Verified in our independent collision probe and `e2e/sync.spec.ts --repeat-each 3` (`0` `429`s). |
| 13 | [nit] `transport.ts` strict `426`/`410` validation, bounded `410` reason, `LIMITS.maxChanges` | **FIXED** | `apps/web/src/sync/transport.ts:101-118,197-213` validates `426` against `UpdateRequiredResponse` and `410` against `GoneErrorResponse.omit({ reason: true })`, preserving `/^[a-z0-9_-]{1,32}$/iu` reason tokens (`'unknown'` otherwise) for `pull.gone` logging; `engine.ts:15,321` uses `LIMITS.maxChanges` (`0` `BATCH_LIMIT` references remain). Verified in `transport.test.ts:372-448` and `scenarios.test.ts:937-961`. |

### Bundle, Integration Merges, Scope & Coverage Checks

- **Fresh bundle measurement (`apps/web/dist` deleted before `npm run build && npm run check:bundle`):**
  - `npm run build`: **exit 0**, **zero** `[INEFFECTIVE_DYNAMIC_IMPORT]` warnings.
  - `npm run check:bundle`: **exit 0** — **`TOTAL raw 505.64 KB | gzip 166.75 KB`**, **`PASS: Within 200 KB gzip budget (33.25 KB headroom).`** B4c's forbidden-module guard passed with **0** `node_modules/zod/` or `packages/core/src/schema/tables/` modules in any of the 14 initial-route chunks.
  - **B4b modules remaining in the initial route** (from `apps/web/node_modules/.vite/chunk-modules.json`): `apps/web/src/sync/start.ts` (`1,073 B` rendered in `assets/index-VheakG2Z.js`), `apps/web/src/sync/status.ts` (`162 B` rendered in `assets/Shell-3y34C3tc.js`), and `apps/web/src/sync/shared.ts` (`2,005 B` rendered in `assets/shared-epGxCXBJ.js`, `0.88 KB` raw / `0.47 KB` gzip). `lifecycle.ts` (`lifecycle-BvrBAmfM.js`), `state.ts` + `db/keys.ts` + `statusShare.ts` (`statusShare-yFfHTxJO.js`), `engine.ts` + `pull.ts` + `push.ts` + `apply.ts` + `merge.ts` + `transport.ts` + `crypto-client.ts` (`engine-D6RvC40T.js`), and `crypto.worker-BmvO5H1F.js` are all lazy. A throwaway build importing `{ createAccount, normalizeRecoveryKey }` from `@/sync` inside a lazy route (`MoreHub.tsx`, reverted immediately) confirmed `db/keys.ts` splits into a lazy `assets/keys-*.js` chunk (`0.64 KB` gzip) outside the initial route while adding only `+0.37 KB` gzip (`166.75 → 167.12 KB`) for the lazy wrapper.
- **Integration merges & `git merge-tree`:**
  - `adb607d` (merging `22444e2`), `cef9796` (merging B4c `62b9778`), and `8aec84f` (merging B4c follow-ups `aab01eb`) are each clean dedicated merge commits with nothing lost from either parent.
  - `apps/web/src/app/boot.ts` preserves B4c's Zod-free boot path (`SINGLETON_IDS` from `@castiron/core/schema/base`, lazy `parseRecord` in idle `checkSettings`, lazy `runHousekeeping`) plus `startSync` in exact ARCHITECTURE §3.2 idle order: `restTimer` → `settings` → `catalog` → `sync` → `housekeeping` (`boot.ts:175-198`, verified in `boot.test.ts:122-166`). `apps/web/src/main.tsx` keeps B4c's by-file `@/db` imports.
  - `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` (against current integration `4cb7fa3`) auto-merges `apps/web/src/main.tsx` cleanly and conflicts **only** in `vitest.config.ts` (adjacent coverage threshold entries from B4b and B7a1, resolved at merge by keeping all lines).
- **Scope & coverage:**
  - Zero edits in `packages/core/**`, `apps/server/**`, `eslint.config.js`, `package.json`, `package-lock.json`, `TodayPage.tsx`, or coordinator-owned `docs/*.md`; outside B4b's original and widened paths, only the two approved import lines in `Shell.tsx:20` and `MoreHub.tsx:15` changed.
  - `apps/web/src/sync` v8 coverage improved from `97.32%` lines / `90.42%` branches to **`98.71%` lines / `91.55%` branches** (`96.35%` stmts, `96.02%` funcs; threshold `90 / 85`).

### CI Totals (`$env:E2E_PORT = '4915'`, Vitest `--maxWorkers=2`, fresh `apps/web/dist`)

| Step | Command | Result |
| --- | --- | --- |
| Format | `npm run format:check` | **PASS** (exit 0) |
| Lint | `npm run lint` | **PASS** (exit 0, 0 warnings) |
| Typecheck | `npm run typecheck` | **PASS** (exit 0: `--workspaces`, root `tsconfig.json`, `e2e/tsconfig.json`) |
| Unit + coverage | `npm run test:coverage -- --maxWorkers=2` | **PASS** (exit 0): **`122/122` files passed**, **`2,513` passed, `1` skipped (`2,514`)**, `0` failures. All files: `96.31%` stmts / `89.40%` branches / `95.77%` funcs / `97.52%` lines. `apps/web/src/sync`: **`96.35%` stmts / `91.55%` branches / `96.02%` funcs / `98.71%` lines**. |
| Scripts | `npm run test:scripts` | **PASS** (exit 0: `8/8` passed) |
| Build | `npm run build` (after deleting `apps/web/dist`) | **PASS** (exit 0, zero warnings on client chunks; SW precache `42` entries, zero `e2eSync`/`castironSync` hits) |
| Bundle | `npm run check:bundle` | **PASS** (exit 0): **`505.64 KB` raw / `166.75 KB` gzip** (`33.25 KB` headroom under `200.00 KB` budget; 0 forbidden Zod/table-schema modules) |
| Full E2E | `npm run e2e` (`E2E_PORT=4915`) | `133 passed, 3 skipped, 2 failed (3.9m)`. **`e2e/sync.spec.ts` passed `12/12` (`3` skipped) across all 3 projects.** Both failures were the known non-B4b K24 WebKit issues (`[iphone-webkit] db-liveupdate.spec.ts:45` catalog post-count race and `[iphone-webkit] shell.spec.ts:253` cancelled `/data/foods-generic.*.json` fetch `pageerror`, both passing on `desktop-webkit` in the same run). Standalone `--workers=1` rerun of `db-liveupdate.spec.ts` + `shell.spec.ts` passed `32/36` (`[iphone-webkit] db-liveupdate.spec.ts:45` passed; `desktop-webkit` hit the same catalog post-count race, `shell.spec.ts:253` hit the same catalog fetch `pageerror`, and `[iphone-webkit] shell.spec.ts:121` timed out at 10 s on Escape under parallel machine load, having passed in the full run). |
| Sync E2E ×3 | `npx playwright test e2e/sync.spec.ts --repeat-each 3` | **PASS** (exit 0): **`42 passed, 3 skipped, 0 failed (3.7m)`** across all 3 projects (`0` flaky, `0` `429`, `0` `username_taken`). |
| Audit | `npm run audit` | **PASS** (exit 0; `4 moderate` pre-existing dev-only `workbox-build → glob/minimatch` [K20], `0 high/critical`) |

### New Issues (`0 blocker, 0 major, 0 minor, 2 nit`)

1. **[nit] Add an engine/pull test where `page.nextSeq > last change.seq` without a same-run push**
   - **Where:** `apps/web/src/sync/pull.ts:212`, `apps/web/src/sync/scenarios.test.ts:339-365`, `apps/web/src/sync/test/referenceServer.test.ts:76-95`
   - **What is wrong:** `pull.ts:212` (`await setCursor(db, page.nextSeq)`) is implemented properly (verified by our independent engine probe on B3's `501 live + purged 502` fixture), but B3's `501 live + purged 502` test in `referenceServer.test.ts:76-95` calls `rawClient.pull` directly, and `scenarios.test.ts:339-365` re-pushes `w1` in the same run. Mutating `pull.ts:212` to `await setCursor(db, page.changes.at(-1)?.seq ?? since)` therefore still passes all `61` tests in `scenarios.test.ts`.
   - **Proposed fix:** In `pull.test.ts` or `scenarios.test.ts`, add a short test that pushes 1 live row (`seq = 1`) and 1 tombstone (`seq = 2`), calls `server.purgeTombstones('lifter', 2)`, signs in a fresh device `b` with no local rows, runs `await sync(b)` (full resync → `getCursor(b.db)` must be `2`, not `1`), and runs `await sync(b)` a second time asserting `statusesOf(server, PULL)` ends with `200` (not `410`).

2. **[nit] Stale `403` bullet in `docs/notes/B4b.md:289`**
   - **Where:** `docs/notes/B4b.md:289`
   - **What is wrong:** Under `## Decisions and deviations` → `Error mapping`, line `289` still reads `- A 403 maps to server.` from round 1, whereas `account.ts:174-175`, `engine.ts:266`, and `docs/notes/B4b.md:90` now map `403 forbidden` to `'forbidden'` / `STATUS_COPY.forbidden` (and `403 signup_closed` to `'signupClosed'` in `account.ts:172-173`).
   - **Proposed fix:** Replace line `289` of `docs/notes/B4b.md` with `- A 403 forbidden maps to forbidden (and STATUS_COPY.forbidden in the engine), 403 signup_closed maps to signupClosed in account.ts, and any mismatched 403 code maps to server / badRequest.`
