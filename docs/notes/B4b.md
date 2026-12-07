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
| `6b7003a` | docs(notes): B4b hand-off (first round) |
| `c9e8107` | docs(notes): B4b review (reviewer) |
| `adb607d` | Merge of the integration branch before the fix round |

Fix round (review `docs/notes/B4b-review.md`, FIX NEEDED), on top of `adb607d`, oldest first:

| SHA | Commit |
|---|---|
| `047ea9f` | fix(sync): username passphrase rule on recovery, change and reset; canonical base64url; keys db closes on versionchange |
| `10ead2e` | fix(sync): strict 426/410 bodies, 403 forbidden copy, error codes checked with status, one 429 delay, LIMITS.maxChanges |
| `77cb457` | fix(sync): stopSync clears pause and status; deletion broadcasts a stop; lifecycle stops on versionchange |
| `ad2ed0a` | fix(sync): cross-table id checks in and before the apply transaction; dedupe after push conflicts |
| `493e554` | test(sync): reference server keeps minValidSeq <= seq and B3's push error precedence |
| `c07c0d6` | test(sync): fast-check simulation of the §7.7 invariants; branch tests |
| `3be6aa3` | test(sync): keepalive E2E fix; FNV-1a client IPs; wider signed-out chunk check |
| `2fd7ed5` | test(sync): prettier formatting of two tests from 047ea9f |
| `0588a48` | fix(sync): boot stub `start.ts`, lazy lifecycle, `statusShare.ts`, by-file status imports (no INEFFECTIVE_DYNAMIC_IMPORT) |
| `0bd0e82` | test(sync): poll for the engine chunk request in the sign-out E2E |
| `cef9796` | Merge of integration at 62b9778 (B4c); `boot.ts` conflict resolved as instructed |
| `8aec84f` | Merge of integration at aab01eb (B4c follow-ups), clean |
| `55f2c74` | fix(sync): React-free status store; boot state out of `start.ts` |
| `440d307` | fix(sync): one shared module (`shared.ts`) for the status store, client version and boot state |
| (last) | docs(notes): this fix-round update |

## Files changed
- **Crypto and keys.**
  - `apps/web/src/workers/crypto.worker.ts` and its test.
  - `apps/web/src/sync/crypto-client.ts` and its test.
  - `apps/web/src/db/keys.ts` and its test.
- **Sync** (`apps/web/src/sync/`):
  - `transport.ts`, `engine.ts`, `pull.ts`, `push.ts`, `apply.ts`, `merge.ts`, `lifecycle.ts`;
  - `state.ts`, `status.ts`, `account.ts`, `index.ts`;
  - fix round: `start.ts` (the boot stub), `statusShare.ts` (cross-tab status) and `shared.ts` (status store, client version and boot state; it replaces the first round's `version.ts`, renamed with its test to `shared.test.ts`);
  - tests: a `*.test.ts` file for every module above except `push.ts` and `statusShare.ts`. `push.ts` is tested through `apply.test.ts` (push-conflict outbox and dedupe), `scenarios.test.ts` and `simulation.test.ts`; `statusShare.ts` through `status.test.ts` and `engine.test.ts`;
  - `scenarios.test.ts` and `simulation.test.ts` (fast-check, fix round);
  - `test/referenceServer.ts` (with `test/referenceServer.test.ts`, fix round) and `test/harness.ts`.
- **Test-only E2E entry.** `apps/web/src/sync/testing/e2eSync.ts` and its test.
- **Boot.** `apps/web/src/app/boot.ts`, `boot.test.ts`, and one property (`startSync`) in `apps/web/src/main.tsx`.
- **Coverage.** In the root `vitest.config.ts`, the sync threshold `'apps/web/src/sync/**': { lines: 90, branches: 85 }`.
- **E2E.**
  - `e2e/sync.spec.ts`, `e2e/support/sync-harness.ts` and `e2e/support/client-ip.ts` (all new).
  - `TRUSTED_PROXIES: '127.0.0.1,::1'` added to the webServer env in `playwright.config.ts`.
- **Not touched:** `package.json` and the lockfile (no new dependency).

## Fix round: the 13 review issues
| # | Issue | Commit | What changed | Tests |
|---|---|---|---|---|
| 1 | fast-check simulation, branch tests, mutation check | `c07c0d6`, `493e554` | `simulation.test.ts`: seeded fast-check runs over 2 to 4 `fake-indexeddb` devices with clock skew, crashes between persist and send, and lost and duplicated responses; checks the §7.7 invariants (convergence, no lost write, empty outboxes, `recordSeq` never lowered). Seed `SYNC_SIM_SEED` (default 20261207), runs `SYNC_SIM_RUNS` (default 100); about 12 s alone. | 'converges with no lost write under skew, crashes, lost and duplicated responses'; 'engine and push branches' (pull pages via nextSeq, pre-send holds, interrupted full resync, 'keeps an outbox row edited while its push is in flight…'); 'replays and stops' (replayed ok/conflict, 507, 426, push-round cap); `dedupeTable` |
| 2 | cross-table id check | `ad2ed0a` | Record ids are resolved through `recordSeq`, then the outbox, then the synced tables, before and again inside the apply transaction; a server row whose id this device holds in another table is quarantined, never applied. | 'table checks' (4 tests); 'quarantines a server row whose id this device holds in another table, never applying it' |
| 3 | `containsUsername` | `047ea9f` | The username rule now applies on recovery, change and reset, not only on create. | 'refuses a new passphrase that contains the username on change, reset and recovery' |
| 4 | stop and multi-tab deletion | `77cb457`, `047ea9f` | `stopSync` clears a pause and resets the status; a deleting tab posts `deleting` first and never strands the pause; the lifecycle (and the keys db) close on `versionchange`; a later sign-in or create in the same tab starts sync again. | 'clears a pause and resets the status on stop…'; 'tells the other tabs to stop before deleting the database'; 'stops for good when another tab announces it is deleting the database'; 'stops when another tab deletes the database (versionchange)'; 'starts sync again when this tab signs in after removing data'; 'closes for good when another connection deletes the database' |
| 5 | keepalive E2E flake | `3be6aa3` | The keepalive test leaves right after a failed push, so no pull is in flight (WebKit reports a cancelled fetch as an access-control error). | `e2e/sync.spec.ts` keepalive test, `--repeat-each 3` (below) |
| 6 | reference server | `493e554` | Keeps `minValidSeq <= seq` (a reset gets its own seq) and B3's push error precedence. | 'minValidSeq stays at or below seq' (3); 'push error precedence' (6) |
| 7 | 429 | `10ead2e` | One jitter draw sets both the wait and the timer, and a timer that fires 1 ms early still retries. | 'computes the 429 delay once…'; 'still retries after a 429 when the retry timer fires 1 ms early' |
| 8 | 403 | `10ead2e`, `77cb457` | A 403 `forbidden` shows the forbidden copy without a retry loop; error codes are read together with the status. | 'shows the forbidden copy for a 403 forbidden, without a retry loop'; 'reads a forbidden code at another status as a server error' |
| 9 | dedupe after push conflicts | `ad2ed0a` | Logical keys are deduped after a push conflict stores the server row. | 'dedupes logical keys after a push conflict stores the server row' |
| 10 | entry chunk / INEFFECTIVE_DYNAMIC_IMPORT | `0588a48`, `55f2c74`, `440d307` | Boot stub `start.ts` reads the identity row and lazy-loads `lifecycle.ts` only for an identity or an account notice; cross-tab status in `statusShare.ts`; `stopSync`/`syncNow` lazy wrappers; by-file `@/sync/status` imports in Shell and MoreHub; static `startSync` import in `main.tsx`. After B4c: a React-free store and one `shared.ts` module. No INEFFECTIVE warning. Numbers in "Initial-route bundle". | `start.test.ts` (11); `shared.test.ts` (boot state, 3); E2E test 1 |
| 11 | `fromBase64url` | `047ea9f` | Rejects non-canonical trailing bits. | 'rejects non-canonical trailing bits, so each byte string has exactly one encoding' |
| 12 | client-ip | `3be6aa3` | Per-test addresses come from an FNV-1a hash of project, worker, test, repeat, retry and slot. | every E2E sync test |
| 13 | transport | `10ead2e` | Strict 426/410 bodies with token reasons, `LIMITS.maxChanges`. | 'reads 410 reason and minValidSeq…'; 'rejects a 410 without minValidSeq or with another code, and a 426 without minClientVersion'; 'gives no reason on statuses other than 410' |

**Mutation check.** Changing `row?.rev === change.rev` to `row !== undefined` in `push.ts` `applyResults` fails exactly
two tests: the scenario 'keeps an outbox row edited while its push is in flight, and delivers the edit next' and the
simulation (seed 20261207). Removing the issue 9 dedupe fails its test. Both mutations were reverted.

## Polish round (re-review 1 nits, on top of `8ce9824`)
1. **Cursor past a purged tombstone** (`e8a1fd1`). New test in `scenarios.test.ts` under '410 gone': 'moves the cursor to nextSeq past a purged tombstone, so the next pull is not 410'.
   - Device a pushes one live row (seq 1) and one tombstone (seq 2); the test asserts both seqs on the server. Then `server.purgeTombstones('lifter', 2)`.
   - Fresh device b (no local rows) signs in and runs `sync(b)`. `getCursor(b.db)` is 2, not 1.
   - A second `sync(b)` ends with a 200 pull, and no pull in the test is a 410.
   - **Mutation:** with `pull.ts:212` changed to `await setCursor(db, page.changes.at(-1)?.seq ?? since)`, `scenarios.test.ts` fails exactly this test (1 failed, 61 passed). Reverted; `git diff -- apps/web/src/sync/pull.ts` is empty.
2. **403 mapping in this note** (this commit). The stale "A 403 maps to `server`" under "Decisions and deviations" → "Error mapping" now gives the current mapping:
   - 403 `forbidden` maps to `forbidden` in `account.ts`, and to `STATUS_COPY.forbidden` in the engine.
   - 403 `signup_closed` maps to `signupClosed` in `account.ts`.
   - Any other 403 code maps to `server` in `account.ts`, and to `STATUS_COPY.badRequest` in the engine.

**Checks** (after `. .\scripts\env.ps1`):
- `npm run format:check`, `npm run lint` and `npm run typecheck` exit 0.
- `npx vitest run apps/web/src/sync --maxWorkers=2`: 17 files, 234 passed, exit 0.
- Before each commit, `git grep --cached -n -I -P '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]' -- '*.ts' '*.tsx' '*.md'` printed nothing.

## Commands and results
Fix round (HEAD after `440d307`, `$env:E2E_PORT = '4910'`, vitest with `--maxWorkers=2`):

- **Full CI on HEAD `440d307`** (the `npm run ci` steps in order with a resumable script, including the new `npm run test:scripts`):
  - format:check, lint, typecheck, test:scripts (8 pass, 0 fail), build and audit exit 0 (audit: 4 moderate advisories from integration's lockfile, which B4b doesn't change; below the audit level).
  - Unit tests with coverage: 122 files, 2513 passed and 1 skipped (2514), 0 failures. All thresholds pass. All files 96.27 statements / 89.37 branches / 95.77 functions / 97.5 lines; `apps/web/src/sync` 96.35 / 91.55 / 96.02 / 98.71 (threshold lines 90, branches 85). The simulation took 31.3 s in this run (about 12 s alone).
  - check:bundle: `TOTAL raw 505.64 KB | gzip 166.75 KB`, `PASS: Within 200 KB gzip budget (33.25 KB headroom).`
  - E2E (`npm run e2e`): 134 passed, 3 skipped, 1 failed. Every `e2e/sync.spec.ts` test passed in all three projects. The failure is in a spec B4b doesn't touch, the known WebKit catalog pageerror (K24 load): `[desktop-webkit] e2e/shell.spec.ts:329` "has no horizontal overflow at 320 px and 720 px (200% zoom reflow) on /today, /more, and /settings": `pageerror: Fetch API cannot load http://localhost:4910/data/foods-generic.93c38237a5f6.json due to access control checks.`
  - Rerun as K24 says (`npx playwright test e2e/shell.spec.ts --project=desktop-webkit --project=iphone-webkit --workers=1`): 34 passed, 0 failed.
- **`npx playwright test e2e/sync.spec.ts --repeat-each 3`** (on the `440d307` build): 42 passed, 3 skipped (the Chromium keepalive skips, by design), 0 failed, 0 flaky. A first attempt hung: after 44 of 45 tests had started, the last Playwright worker sat for 30 minutes with no browser process under it and reported nothing. I killed it and reran the whole command, which gave the clean result above.
- **Focused checks after each step:** `npx tsc -p apps/web --noEmit` exit 0; eslint on `apps/web/src/sync`, `apps/web/src/app` and `main.tsx` exit 0; `npx vitest run apps/web/src/sync apps/web/src/app apps/web/src/db/import-rules.test.ts --maxWorkers=2`: 24 files, 426 passed.
- **Build:** no INEFFECTIVE_DYNAMIC_IMPORT warning.

First round:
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
First round (before B4c):

| | Initial route gzip |
|---|---|
| Before (this branch at 04beb0b, before B4b) | 191.83 KB (index 191.48 + runtime 0.35) |
| Integration after U1f (U1f note) | 191.94 KB |
| After B4b, before the 74d0181 merge | 197.75 KB (index 197.31 + runtime 0.44), 2.25 KB headroom |
| After B4b with integration at 74d0181 (`npm run check:bundle` in CI) | 194.24 KB, 5.76 KB headroom |

Fix round (review issue 10):

| | Initial route gzip |
|---|---|
| Before the fix round (my measurement of the review's tree) | 194.33 KB (review: 194.24) |
| After `0588a48` (boot stub, lazy lifecycle), integration before B4c | 192.77 KB, no INEFFECTIVE_DYNAMIC_IMPORT warning |
| Base for that: integration before B4c, built (adb607d^2) | 191.61 KB (the review states 191.83) |
| After merging B4c (`8aec84f`), before `55f2c74` | 167.88 KB |
| **Base now: integration at aab01eb (B4c and follow-ups)** | **165.31 KB** |
| **Final, HEAD (`npm run build; npm run check:bundle`)** | **166.75 KB: `PASS: Within 200 KB gzip budget (33.25 KB headroom).`** |

check:bundle names no `node_modules/zod/` or `packages/core/src/schema/tables/` module in an initial-route chunk.

**What B4b adds to the initial route now: +1.44 KB gzip over the base.** B4c made Rolldown split the initial route by
reachability, so every module the entry shares with a lazy chunk gets a chunk of its own. Compared module by module
with the base build:

| Part | gzip | In scope? |
|---|---|---|
| `shared-*.js`: `sync/shared.ts` (status store, client version, boot state), shared by the entry and the lazy lifecycle and engine | 0.47 KB | yes; one chunk on purpose (`55f2c74` removed a `react` chunk of 2.94 KB and a `start` chunk; `440d307` folded `statusStore` and `version` into one) |
| `index` chunk: `start.ts` (1.07 KB rendered), `lib/broadcast.ts` (+0.78 KB rendered: `subscribeSync` is now used by entry code), the `boot.ts` sync step and the `main.tsx` option | +0.28 KB | yes; the boot step itself |
| `open` chunk: `packages/core/src/sync/hlc.ts` +1.19 KB rendered. The module is already in the initial route (db code uses `parseHlc`), so the HLC functions the lazy engine uses (`recv`, `compareHlc`, `maxHlc`, ...) are kept in it | +0.46 KB | no: `packages/core` is off-limits, and splitting `hlc.ts` there is the only fix |
| `preload-helper-*.js` split out of `commands` (0.86 KB new, `commands` -0.65 KB): the lazy lifecycle's `import('./engine.ts')` uses Vite's preload helper too, so the helper is now shared with a lazy chunk | +0.21 KB | partly: avoiding it needs either `vite.config.ts` (off-limits) or moving the engine import out of the lifecycle, which couples the lifecycle to the boot stub having run, so I left it |
| `Shell` | +0.01 KB | |

Without the `hlc.ts` growth that B4b can't fix in its scope, B4b adds about 0.98 KB.

**What stays out of the initial route.**
- **Lazy chunks.**
  - `lifecycle-*.js` (with `state.ts` and `db/keys.ts`) and `statusShare-*.js`: loaded only for an identity row or an account notice.
  - The engine chunk: `engine-*.js`. It holds transport, pull/push/apply, merge and comlink.
  - The crypto worker: `crypto.worker-*.js`, about 255 KB, with hash-wasm.
- **Account code.** No production code calls the account API yet, so it is tree-shaken. It becomes a lazy `account-*.js` chunk once B8's screens import it.
- **Signed-out boot.** A signed-out boot requests none of these chunks or the worker. E2E test 1 checks this.
- **B8 caveat.** The account wrappers and `normalizeRecoveryKey` in `@/sync` are tree-shaken while unused. If B8's lazy routes import them from the barrel, they are still lazy wrappers, but `normalizeRecoveryKey` brings `db/keys.ts` into whatever chunk imports it; a route that is in the initial route would pull it in.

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
   - `X-Castiron-Client` comes from the `appVersion` that `boot()` already receives. `startSync` calls `setClientVersion(appVersion)` (`sync/shared.ts` since the fix round; `sync/version.ts` before).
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
- The lazy boundary is inside `sync/` (fix round): the eager boot stub `start.ts` reads the identity row itself; with a row, or on an account notice, it dynamically imports `lifecycle.ts`, which imports the engine and the crypto client only for a signed-in identity with a stored key.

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
1. **Signed-out boot.** A signed-out visit never requests `engine-*`, `account-*`, `crypto.worker-*`, `lifecycle-*` (or `state-*`, `keys-*`, `statusShare-*` if the bundler ever splits them out).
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
- **Property simulation with fast-check** (fix round, replaces the first version's claim). `fast-check` was already a dev dependency. `simulation.test.ts` runs replayable seeded simulations over 2 to 4 `fake-indexeddb` devices with clock skew, crashes between persist and send, and lost and duplicated responses, and checks the §7.7 invariants. Before the fix round there was no such simulation: `scenarios.test.ts` held hand-written scenarios only.
- **U1 status exports kept.** `sync/status.ts` keeps the existing U1 status exports (`useSyncStatus`, etc.) that the Shell, MoreHub and Today import, and adds the engine's richer state behind them.
- **Extra worker methods** beyond the §10 table: `checkRecoveryKit`, `release` and `pendingCount`. They are internal plumbing and hold no raw key material.
- **Two engine fixes** found by the scenario tests (`ee2da3b`):
  - a 429 `Retry-After` is now respected on a rerun too;
  - the clock-skew warning is sticky: once set, `clockWarning` in `engine.ts` stays true for the life of the engine instance (no later pull clears it; a new engine, after a restart or reload, starts without it).
- **Lenient responses.**
  - An unknown 410 reason is treated like any other `gone`: a session check, then a full resync. It is not an error.
  - A non-JSON 5xx is treated as offline.
- **Merge choice.** A device with no identity and no local data merges silently; there is no Merge prompt.
- **Error mapping.**
  - `invalidKdf` maps to `credentials` in `signIn` and to `server` everywhere else.
  - A 403 is read by its code, together with the status:
    - 403 `forbidden` maps to `forbidden` in `account.ts`. In the engine it shows `STATUS_COPY.forbidden` (`needsAttention`, no retry loop).
    - 403 `signup_closed` maps to `signupClosed` in `account.ts`.
    - Any other 403 code maps to `server` in `account.ts`, and to `STATUS_COPY.badRequest` in the engine. A `forbidden` code at a status other than 403 also maps to `server` in `account.ts`, and to `STATUS_COPY.badRequest` in the engine.

## Open issues and follow-ups
- **Integration moved after my merge.** This branch has integration up to `aab01eb`. Integration is now at `4cb7fa3` (B7a1 merged). `git merge-tree` shows one conflict, in `vitest.config.ts`: both sides add coverage thresholds after the `apps/web/src/db/**` line. Keep all three lines (`apps/web/src/sync/**` from B4b; `features/onboarding/**` and `features/targets/**` from B7a1). I didn't merge it, because it would have invalidated the CI run above.
- **Initial-route cost left (fix round, issue 10):** the `hlc.ts` growth (+0.46 KB, `packages/core`) and the `preload-helper` split (+0.21 KB, `vite.config.ts` or an engine loader outside the lifecycle). Details in "Initial-route bundle". K32 (chunk fragmentation) covers the general cost of small shared chunks.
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
