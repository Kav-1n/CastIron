# B4b — Sync engine, crypto worker and account logic: hand-off note

## Outcome
B4b is done on branch `Kav1n/b4b-sync`. It delivers:

- **Crypto worker.** The crypto worker with its comlink client, and the non-extractable stored DEK (`db/keys.ts`).
- **Transport.** A typed transport for every §8 endpoint.
- **Engine.**
  - pull, push and apply; the merge flow; the §7.4 failure table;
  - keepalive and visibility resends;
  - the lifecycle: start, stop, triggers and the foreign retry.
- **Account API.** One function per §5.3 transition.
- **Boot step.** An idle `startSync` step at boot.
- **Tests.**
  - Unit and scenario tests run against an in-memory reference server with 2 to 4 simulated devices.
  - A Playwright spec runs against the real server, in Chromium and WebKit.
  - It uses a test-only account harness.

No change to `apps/server/**` or `packages/core/**` was needed.

Commits (first parent, oldest first):

| SHA | Commit |
|---|---|
| `a97e5a3` | feat(crypto): crypto worker, stored DEK and recovery-key format |
| `6191dda` | feat(sync): typed transport for every /api endpoint |
| `805e2f2` | feat(sync): engine, pull/push/apply, merge flow, lifecycle, account API and boot sync step |
| `e5d482c` | Merge of the integration branch at b39b028 (U1f console guard) |
| `ee2da3b` | fix(sync): respect 429 back-off on reruns and keep the clock warning sticky |
| `aa4a442` | test(sync): engine, lifecycle, account, scenario and client tests with a multi-device harness |
| `80fe3db` | test(sync): status, state and merge unit tests; sync coverage threshold |
| `4f53762` | test(sync): test-only e2e harness entry (account steps and KDF benchmark) |
| `8fc98de` | test(e2e): sync spec against the real server, harness, per-test client IPs, TRUSTED_PROXIES |
| `f1ed1d8` | test(sync): satisfy lint (one documented in-process worker import, no needless assertions) |
| `9832efc` | Merge of the integration branch at 74d0181 (shared bundle fix; by-file db imports kept in boot.ts and main.tsx) |
| (last) | docs(notes): B4b hand-off (this note) |

## Files changed
- **Crypto and keys.**
  - `apps/web/src/workers/crypto.worker.ts` and its test.
  - `apps/web/src/sync/crypto-client.ts` and its test.
  - `apps/web/src/db/keys.ts` and its test.
- **Sync** (`apps/web/src/sync/`):
  - `transport.ts`, `engine.ts`, `pull.ts`, `push.ts`, `apply.ts`, `merge.ts`, `lifecycle.ts`;
  - `state.ts`, `status.ts`, `version.ts`, `account.ts`, `index.ts`;
  - a test for each;
  - `scenarios.test.ts`;
  - `test/referenceServer.ts` and `test/harness.ts`.
- **Test-only E2E entry.** `apps/web/src/sync/testing/e2eSync.ts` and its test.
- **Boot.** `apps/web/src/app/boot.ts`, `boot.test.ts`, and one property (`startSync`) in `apps/web/src/main.tsx`.
- **Coverage.** In the root `vitest.config.ts`, the sync threshold `'apps/web/src/sync/**': { lines: 90, branches: 85 }`.
- **E2E.**
  - `e2e/sync.spec.ts`, `e2e/support/sync-harness.ts` and `e2e/support/client-ip.ts` (all new).
  - `TRUSTED_PROXIES: '127.0.0.1,::1'` added to the webServer env in `playwright.config.ts`.
- **Not touched:** `package.json` and the lockfile (no new dependency).

## Commands and results
Every command ran after `. .\scripts\env.ps1`, with `$env:E2E_PORT = '4910'`.

- **CI on the merged tree (9832efc).** Server restarts kept cutting runs off, and the machine sat at 99–100% CPU with other worktrees' CI. So I ran the `npm run ci` steps in the same order with a resumable script, and vitest used `--maxWorkers=2` as the coordinator advised. Results:
  - format:check, lint, typecheck, build and audit exit 0.
  - Unit tests with coverage: 115 files, 2416 passed and 1 skipped (2417), with 0 failures. All coverage thresholds pass.
  - check:bundle: 194.24 KB gzip, which passes the 200 KB budget.
  - E2E (`npm run e2e`): 129 passed, 3 skipped and 3 failed. Every `e2e/sync.spec.ts` test passed in all three projects (the 3 skips are the Chromium keepalive skips).
  - The 3 failures are WebKit tests in specs B4b doesn't touch (K24 load):
    - `[iphone-webkit] e2e/shell.spec.ts:387` "axe clean on /settings/unknown-section (dark)": `page.goto: Test timeout of 90000ms exceeded`.
    - `[desktop-webkit] e2e/console-guard.spec.ts:65` "fails on an injected inline script blocked by CSP even with [/.*/]": `page.goto: Test timeout of 30000ms exceeded`.
    - `[desktop-webkit] e2e/shell.spec.ts:329` "has no horizontal overflow at 320 px and 720 px": pageerror `Fetch API cannot load …/data/foods-generic.93c38237a5f6.json due to access control checks`.
  - Rerun of those two files with one worker, as the coordinator asked (`npx playwright test e2e/shell.spec.ts e2e/console-guard.spec.ts --project=desktop-webkit --project=iphone-webkit --workers=1`): 46 passed, 0 failed.
  - Earlier full runs on the same tree also hit load timeouts in files outside B4b (`apps/server/src/worker-routing.test.ts`, `apps/server/src/routes/sync.test.ts` pull paging, `CustomizeTodaySheet.test.tsx`, `Shell.test.tsx`) and "Failed to start forks worker" errors. Every one of those files passes when run alone.
- **Sync coverage** (`apps/web/src/sync`): 94.84 statements, 90.42 branches, 94.25 functions, 97.32 lines (thresholds: lines 90, branches 85). All files (after the 74d0181 merge): 96.07 / 89.24 / 95.52 / 97.3.
- **`npx playwright test e2e/sync.spec.ts --repeat-each 3`:**
  - All passed in desktop-chromium, desktop-webkit and iphone-webkit: 42 passed and 3 skipped, with 0 failures and 0 flaky.
  - The keepalive test is skipped in Chromium by design (see below).
- **Static checks:**
  - `npx tsc -p apps/web/tsconfig.json --noEmit` exits 0, and so does `npx tsc -p e2e/tsconfig.json --noEmit`.
  - eslint and prettier are clean on every changed file.
- **Bundle contents:**
  - `castironSync`, `e2eSync` and `sync/testing` are absent from `dist` (grep).
  - No file outside `e2e/` imports `sync/testing/`.

### Initial-route bundle (budget 200 KB gzip)
| | Initial route gzip |
|---|---|
| Before (this branch at 04beb0b, before B4b) | 191.83 KB (index 191.48 + runtime 0.35) |
| Integration after U1f (U1f note) | 191.94 KB |
| After B4b, before the 74d0181 merge | 197.75 KB (index 197.31 + runtime 0.44), 2.25 KB headroom |
| After B4b with integration at 74d0181 (`npm run check:bundle` in CI) | 194.24 KB, 5.76 KB headroom |

**What B4b adds to the initial chunk.** Only the small eager part of sync, measured raw from the sourcemap:

| Module | Raw size |
|---|---|
| `state.ts` | about 2.2 KB |
| `status.ts` | about 1.3 KB |
| `lifecycle.ts` (identity check and start trigger) | about 0.8 KB |
| `version.ts` | about 0.3 KB |
| `db/keys.ts` | about 0.9 KB |

That is about 5.5 KB raw. The rest of the growth since 191.83 came with the integration merge, mainly B4a's write path and U1f.

**What stays out of the initial chunk.**
- **Lazy chunks.**
  - The engine chunk: `engine-*.js`, about 29 KB raw / 11 KB gzip. It holds transport, pull/push/apply, merge and comlink.
  - The crypto worker: `crypto.worker-*.js`, about 255 KB, with hash-wasm.
- **Account code.** No production code calls the account API yet, so it is tree-shaken. It becomes a lazy `account-*.js` chunk once B8's screens import it.
- **Signed-out boot.** A signed-out boot requests neither the engine chunk nor the worker. E2E test 1 checks this.

## Coordinator items (msg_eee8bea0de9f) and the boot answers
1. **Integration merge.**
   - Merged `Kav1n/feat-fitness-nutrition-app` at b39b028, as `e5d482c`, keeping both sides in the barrels.
   - The lockfile was unchanged, so no `npm ci` was needed.
   - Every sync spec imports `test` from `e2e/support/test.ts` and runs under U1f's console guard.
   - Device B in the two-device test is a context I create myself, so it gets its own `watchConsoleErrors` and an explicit assertion.
   - The one allowance is `OFFLINE_FETCH`, in `e2e/sync.spec.ts` only. It covers just two tests (the two-device test and the keepalive test).
   - It matches only `console.error: Failed to load resource: …` lines whose URL is under `/api/`, with one of three browser messages:
     - `net::ERR_INTERNET_DISCONNECTED` (Chromium), from `route.abort('internetdisconnected')`;
     - `The Internet connection appears to be offline.` (WebKit), from the same abort;
     - `WebKit encountered an internal error`. WebKit logs this for an API request that is in flight when the test toggles `context.setOffline(true)` → `false` to fire a real `online` event.
   - All three are the deliberate outage. A comment in the spec says so.
2. **Foreign retry.** B4a's `setForeignRetry` is registered when the engine starts. It sits in the lifecycle's start path, which the boot `startSync` hook runs. It is registered in every tab, because the retry is a local IndexedDB job.
3. **Client version.**
   - `X-Castiron-Client` comes from the `appVersion` that `boot()` already receives. `startSync` calls `setClientVersion(appVersion)` (`sync/version.ts`).
   - `vite.config.ts` and `vite-env.d.ts` are untouched.
   - The E2E harness reads the same `apps/web/package.json` field.
4. **Error precedence.** No code depends on the order of 401, 403 and 413:
   - A 401 means the session expired wherever it appears: in pull, in push (including after a 400 or 413), and in account calls.
   - A 413 on a single change runs a session check before the record is held. So does every other 4xx in the engine's `fail()`.
   - The account `fromTransport` maps a 401 by its status, not by its position.
   - Tests: `account.test.ts` (a 401 read as expiry whenever it comes, a 403 as a refusal) and `scenarios.test.ts` (a 413 with an expired session holds nothing and signs out; a 400 before an expired session signs out).
5. **Account reset.**
   - Before `enqueueAllSynced()`, the reset clears `pendingBatch`, `recordSeq` and `foreign`, and sets `cursor` back to 0 (`forgetServerState` plus `clearTransitionState`).
   - `wipeSyncedStores` is not used for a reset.
   - `account.test.ts` checks that none of them is left behind.

**Boot.**
- `startSync` is an optional `BootOptions` hook, omitted in tests. It runs as an idle step after the catalog and before housekeeping.
- It resolves as soon as the engine has started, or has decided not to start because there is no `syncIdentity`. It never waits for a sync run.
- A failure is logged as `boot/sync.failed` and does not stop the next step.
- The lazy boundary is inside `sync/`: an eager identity check, then a dynamic import of the engine and the crypto client.

## E2E: what runs and how (test-only harness)
**What the harness is.**
- `e2e/support/sync-harness.ts` is **test-only**. It stands in for B8's account and Diagnostics screens until they exist.
- It bundles `apps/web/src/sync/testing/e2eSync.ts` on demand with Vite (lib mode, ES format) and builds the crypto worker from the real `workers/crypto.worker.ts`. ES format is needed because an IIFE build breaks `new URL(..., import.meta.url)` for the worker under Vite 8.
- It serves the bundle through `page.route('**/__e2e/**')` on a routed same-origin page, `/__e2e/sync.html`. Paths it doesn't know fall back, so `seed.ts` routes keep working.
- The app's CSP and the production build are unchanged.

**What it can do.** It offers only these steps, all through the public `@/sync` API:
- create account;
- sign in answering Merge (and keeping photos);
- sign out removing data;
- the Argon2id benchmark.

**How the steps are isolated.**
- Each step stops the harness page's own engine copy before it returns.
- Steps run on the routed page before or between app navigations, never alongside an open app page.
- Every data edit and every sync happens in the real app, through its boot-started engine.

**Seeding records.** Records are written with B4a's `seedRecords`, which uses `importData`, the same path as a user import. There is no data-entry screen yet.

**Rate limits.**
- `TRUSTED_PROXIES: '127.0.0.1,::1'` is set in the webServer env.
- `e2e/support/client-ip.ts` gives each test its own `X-Forwarded-For`: an RFC 5737 address chosen by `workerIndex` and a per-test counter. B's context uses the next slot.
- The rate limit itself is unchanged.

**Tests in `e2e/sync.spec.ts`** (Chromium, desktop WebKit, iPhone WebKit):
1. **Signed-out boot.** A signed-out visit never requests `engine-*`, `account-*` or `crypto.worker-*`.
2. **Sign out removing data.**
   - Seed, create the account, open the app, and wait until it is synced. The engine chunk was requested.
   - Sign out removing data: the server session is revoked, and `castiron` is gone from `indexedDB.databases()`.
   - The app reopens empty.
3. **Argon2id benchmark (§19 #3).** One run of the real parameters in the browser's crypto worker, on this machine.
   These are the first single run, then three repeated runs (6 parallel workers):

   | Browser | First run | Repeated runs |
   |---|---|---|
   | desktop-chromium | 517 ms | 473–587 ms |
   | desktop-webkit | 703 ms | 478–739 ms |
   | iphone-webkit (emulated) | 799 ms | 564–871 ms |

   The real iPhone measurement still waits for the user's device (B8 Diagnostics).
4. **Two devices converge.**
   - A creates the account and pushes.
   - B seeds its own data, signs in with Merge, pulls A's data and pushes its own. A picks up B's data on its next start.
   - Both go offline (API routes aborted) and each records something.
   - On reconnect (a real `online` event), both hold the same 4 records, field for field, with empty outboxes.
5. **Keepalive on leaving (§19 #5), WebKit only.**
   - Ordinary pushes are aborted, so the engine keeps its persisted batch.
   - An init script marks fetches made with `keepalive: true` with a test header, which the route strips before forwarding.
   - Leaving the page (a real navigation, so a real `pagehide`/`visibilitychange`) sends the batch with keepalive. Its body is at most 60 KiB, and the server answers 200.
   - Then the outbox clears.
   - Skipped in Chromium: there, Playwright's page routes never saw the request the leaving document sent (observed), so the assertion can't be made.
   - Real iPhone Home Screen behaviour is **unverified**.

**Timeouts.**
- Sync waits are 90 s and test timeouts are 240 to 480 s.
- In repeated runs with 6 parallel workers on this machine, a cold WebKit boot sometimes took 30 s before its first pull. The 30 s waits I first used flaked under that load. The traces showed only slowness, no lost or stuck sync.

## Decisions and deviations
- **No fast-check.** The engine property tests use seeded random interleavings in `scenarios.test.ts` (2 to 4 devices; crashes between persist and send; duplicate and dropped responses) instead of `fast-check`. That avoids a new dependency.
- **U1 status exports kept.** `sync/status.ts` keeps the existing U1 status exports (`useSyncStatus`, etc.) that the Shell, MoreHub and Today import, and adds the engine's richer state behind them.
- **Extra worker methods** beyond the §10 table: `checkRecoveryKit`, `release` and `pendingCount`. They are internal plumbing and hold no raw key material.
- **Two engine fixes** found by the scenario tests (`ee2da3b`):
  - a 429 `Retry-After` is now respected on a rerun too;
  - the clock-skew warning stays until a later pull clears it.
- **Lenient responses.**
  - An unknown 410 reason is treated like any other `gone`: a session check, then a full resync. It is not an error.
  - A non-JSON 5xx is treated as offline.
- **Merge choice.** A device with no identity and no local data merges silently; there is no Merge prompt.
- **Error mapping.**
  - `invalidKdf` maps to `credentials` in `signIn` and to `server` everywhere else.
  - A 403 maps to `server`.

## Open issues and follow-ups
- **B8:**
  - Wire the account screens to the `@/sync` account API. This will create the lazy `account-*` chunk.
  - Expose `benchmarkKdf()` in Diagnostics.
  - Switch the client version to `__APP_VERSION__` if desired.
  - Replace the E2E harness steps with real UI steps, then delete `apps/web/src/sync/testing/` and `e2e/support/sync-harness.ts`.
- **Stale docs (A1x):**
  - ARCHITECTURE.md:951 and `docs/design/screens/account-settings-data.md:75` still describe hyphen-joined passphrases; the generator uses single spaces.
  - ARCHITECTURE §8.2 `nextSeq` wording (the cursor follows the last page's `nextSeq` even above every returned `seq`).
  - §9.8 details.
  - `TRUST_PROXY`, where the server reads `TRUSTED_PROXIES`.
- **Unverified on this machine** (no device): §19 #3 (real iPhone Argon2id time) and §19 #5 (keepalive on a real iPhone Home Screen app).
- **Server or core:** nothing needed.
- **WebKit shell flakes (K24 recurrence, not in B4b files).** Several full CI runs on this branch failed with one or two WebKit tests in `e2e/shell.spec.ts` (each time a different test). The failure was a `page.goto` or an actionability wait that stalled for 70–90 s, or once a WebKit pageerror "Fetch API cannot load /data/foods-generic… due to access control checks" for the catalog fetch cancelled by a fast navigation. They are not caused by the sync start:
  - They also happen with no sync spec running: `shell.spec.ts` alone, desktop-webkit, `--repeat-each 5` gave 79 passed and 1 failed (a 73 s stall waiting for the sync button to be stable). The three non-sync specs alone gave 95 passed and 1 failed (the catalog pageerror).
  - In those tests the app is signed out, so the sync step only reads the identity row and stops. It loads no chunk and posts no cross-tab message (only the leader broadcasts), and it runs after the catalog step.
  - The machine was running other agents' CI at the same time. One unit run also failed `apps/server/src/worker-routing.test.ts` ("a missing UPC shard (cors): 404") at its 30 s timeout. That test passes alone (28/28).
  - In one run the stalled iphone-webkit shell tests overlapped the iphone-webkit sync tests (two-device test, 1.7 min), so the sync spec's load may raise the rate. Suggested follow-up (off-limits here): run WebKit shell checks with fewer workers, or give `goto` waits more time.
