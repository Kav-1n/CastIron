# Q2-fix — Hand-off Note (Security Fix Round: Q2-1..Q2-3, Q2V-1, Q2V-2, SQLite `0600`, Tests & §8 Checklist)

## Outcome

Completed the `Q2-fix` security remediation round on `Kav1n/q2-fix` branched from integration commit `a6c50bf`:
1. Resolved all five security and privacy findings from `Q2` and `Q2-verify` (`Q2-1`, `Q2-2`, `Q2-3`, `Q2V-1`, `Q2V-2`)
   and enforced POSIX `0600` file permissions on `castiron.sqlite` (and its `-wal`/`-shm` sidecars) in `node-sqlite.ts`
   (`1ab2b48`).
2. Removed every `it.fails` and `test.fixme` marker across the security suites, split `eslint.security.test.ts` into one
   test per ban, exercised `DiagnosticsPage`'s `collectDiagnosticsSnapshot` in unit tests and `Copy report` clipboard
   capture in E2E, added `/account/sessions` 100-char unbroken device-name reflow checks at `390 px`, `320 px`, and
   `200%` text, added Node + Worker IPv6 `/64`, `upc-*` cache wipe, and `umask 0002` `0600` mode unit tests, and pinned
   `headers-config.security.test.ts` to literal `ADR-0005` §7 strings (`69dbff8`).
3. Updated `docs/security/Q2-report.md` (including all nine §8 First-Deploy Checklist corrections and the
   `deploy-cloudflare.md` §4 operator reference), `docs/notes/Q2.md`, `docs/adr/0005-auth-and-e2e-encryption.md`, and
   `docs/ARCHITECTURE.md`, rewrapping prose to ≤ 120 characters.

**Updated security posture:**
- **Control counts (41 total):** `37 PASS`, `0 FAIL`, `0 PARTIAL`, `3 NOT TESTABLE LOCALLY` (`SEC-36`..`SEC-38`),
  `1 NOT TESTED` (`SEC-39`, unbuilt `B9`).
- **Open findings:** `0 Critical`, `0 High`, `0 Medium`, `0 Low`, `0 Info` (all 5 findings — 4 Low, 1 Info — FIXED).

---

## Fixes Implemented (`file:line`)

| Item | Files & Lines | Summary |
|---|---|---|
| **1. `Q2-1` (`SEC-11`)** | `eslint.config.js:357-402,424,447,453-464`, `apps/web/src/db/eslint.security.test.ts:1-108` | Enabled `'no-eval': 'error'` on all JS and TS files and added `no-restricted-syntax` (`DOM_SINK_BANS`) across `apps/**/*.{ts,tsx}` and `packages/**/*.{ts,tsx}` banning `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML` assignment, `insertAdjacentHTML`, and `document.write`/`document.writeln`. Verified no later ESLint block overrides `no-eval` or `no-restricted-syntax`. Only two jsdom setup test files needed exemption from `innerHTML` assignment (named explicitly at `eslint.config.js:462`: `apps/web/src/lib/theme.test.ts` and `apps/web/src/ui/focusRestore.test.ts`; all other sink bans remain active on them). Split `eslint.security.test.ts` into 6 passing tests (one per ban, covering both `apps/web` and `packages/core`). |
| **2. `Q2-2` (`SEC-35`)** | `apps/web/src/features/settings/diagnostics/report.ts:21,95-108,219`, `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx:40,118-215,263-266`, `apps/web/src/features/settings/diagnostics/diagnostics.security.test.ts:14,119-181`, `e2e/security/sw-and-signout.spec.ts:325-374`, `docs/ARCHITECTURE.md:1565-1566` | Added shared helper `truncateClockNodeId()` in `report.ts:100-108` cutting the trailing node segment of HLC strings (`<13-digit ms>-<4-hex counter>-<nodeId>`) to its first 4 lowercase hex digits. Used in both exported `collectDiagnosticsSnapshot()` (`DiagnosticsPage.tsx:210`) and `buildDiagnosticsReport()` (`report.ts:219`). Unmarked both unit and E2E tests, exercising `collectDiagnosticsSnapshot()` in unit tests and `navigator.clipboard.writeText` `Copy report` JSON in E2E. |
| **3. `Q2-3` (`SEC-10`)** | `apps/web/src/features/body/BodyPage.tsx:107`, `apps/web/src/features/body/WeighInHistory.tsx:52-54,121-128`, `apps/web/src/features/account/flows/ManageFlows.tsx:378-382`, `e2e/security/xss-and-text.spec.ts:284-386` | Added `min-w-0` on `BodyPage.tsx:107` (kept away from `<header>` for clean merge with `UI-refresh A`) and `WeighInHistory.tsx:52-53,121` with `max-w-[min(28rem,60vw)] [overflow-wrap:anywhere]` on the weigh-in note (`WeighInHistory.tsx:125`), plus `min-w-0 max-w-full [overflow-wrap:anywhere]` on `session.deviceName` (`ManageFlows.tsx:378-381`). Removed `test.fixme` and verified both `/body` (400-char unbroken note) and `/account/sessions` (100-char unbroken device name) at `390 px`, `320 px`, `720 px` (`200%` zoom), and `200%` root text. |
| **4. `Q2V-1` (Low, `SEC-14`)** | `apps/server/src/rate-limit.ts:39-125`, `apps/server/src/client-ip.test.ts:132-343`, `docs/ARCHITECTURE.md:1174-1175,1466`, `docs/adr/0005-auth-and-e2e-encryption.md:198-200` | Added pure Web-standard `rateLimitIpBucket()` in `rate-limit.ts:52-112` (no `node:*` imports, shared by both Worker and Node entries): keys IPv4 and IPv4-mapped IPv6 (`::ffff:a.b.c.d`) per full IPv4 address, keys IPv6 (compressed `::`, bracketed, mixed-case, `%zone`) by `/64` prefix (`h0:h1:h2:h3::/64`), and falls back to `raw` on invalid input. Tested unit cases and full Node + Worker `429` enforcement in `client-ip.test.ts`. |
| **5. `Q2V-2` (Info, `SEC-15`)** | `apps/web/src/db/account.ts:11,120-147`, `apps/web/src/db/store-lifecycle.test.ts:341-383`, `e2e/security/sw-and-signout.spec.ts:148-197`, `docs/ARCHITECTURE.md:750` | Added `deleteUpcCaches()` in `db/account.ts:120-129` called from `deleteDatabase()`: deletes every Cache Storage bucket starting with `upc-`, preserves Workbox's precache, and swallows missing or rejecting `caches` APIs. Tested in `store-lifecycle.test.ts` and browser `sw-and-signout.spec.ts`. |
| **6. SQLite `0600` file mode** | `apps/server/src/db/node-sqlite.ts:1,19-41`, `apps/server/src/db/node-sqlite.test.ts:103-162` | Added `ensurePrivateDbMode(path)` in `node-sqlite.ts:19-32`: on POSIX (`process.platform !== 'win32'`) and non-`:memory:` paths, creates missing DB files with `openSync(path, 'a', 0o600)` before `new DatabaseSync(path)` and `chmodSync`s existing DB, `-wal`, and `-shm` files to `0600`. Tested under `process.umask(0o002)` in `node-sqlite.test.ts`. |
| **7. Report & docs** | `docs/security/Q2-report.md`, `docs/notes/Q2.md`, `docs/adr/0005-auth-and-e2e-encryption.md:192-203`, `docs/ARCHITECTURE.md:750,1174-1175,1462-1466,1565-1566` | Applied all 8 `Q2-verify.md` §6 corrections plus the 9th correction from `msg_4062221169d8` (`-H "X-Castiron-Protocol: 1" -H "X-Castiron-Client: 0.1.0"` on the §8 item 7 cross-origin `curl` because `protocolGate` runs before `originCheck`), linked `docs/deploy-cloudflare.md` §4 as the operator copy, fixed §7.3 line citations (`ADR-0005` §4 lines `60–62`, `ARCHITECTURE.md` `1564` & `1462`), cited `RecoveryKitStep.tsx:125-130` in `SEC-40`, added the tab-close residual in §7.2 item 6, added `Q2V-1` and `Q2V-2` marked FIXED with `1ab2b48`/`69dbff8`, added dated `2026-12-08` amendments to `ADR-0005`, and rewrapped prose to ≤ 120 chars. |
| **8. Test strength (nit 6)** | `apps/server/src/headers-config.security.test.ts:18,31-64,227,399,406` | Replaced `SECURITY_HEADERS` and `securityHeadersFor` expected-value imports with independent literal `ADR_0005_HTTPS_HEADERS` and `ADR_0005_HTTP_LOOPBACK_HEADERS` maps copied from `ADR-0005` §7. |

---

## Sentence for `docs/self-hosting.md` (for L1)

Per the dispatch brief, `docs/self-hosting.md` was not edited here because the L1 author owns it. Add this sentence to
the database permissions / systemd section of `docs/self-hosting.md`:

> On Linux and macOS, the server creates `castiron.sqlite` with mode `0600` (owner read/write only, which SQLite copies
> onto `-wal` and `-shm`) and tightens any existing database file to `0600` on startup regardless of the process umask;
> keep `UMask=0077` in the systemd unit as defence in depth for directories and logs.

---

## Break-and-Revert Proofs

All three break-and-revert proofs were executed before committing; `git diff | sha256sum` matched byte-for-byte before
and after (`3d2a231b2faed37b2f515104872a9f76c4f61a4481440e544ada6b2dbe03bd35`):

1. **Fix 1 (`Q2-1` — `dangerouslySetInnerHTML` line in app source):** Appended a probe JSX element with
   `dangerouslySetInnerHTML` to `apps/web/src/features/body/BodyPage.tsx` and ran `npx eslint
   apps/web/src/features/body/BodyPage.tsx` → exited `1` with `192:42 error Never use dangerouslySetInnerHTML: render
   untrusted text as plain React nodes (ARCHITECTURE §13) no-restricted-syntax`. Reverted cleanly.
2. **Fix 4 (`Q2V-1` — keying `ipRateLimit` by full address):** Replaced `rateLimitIpBucket(services.clientIp(c))` with
   `services.clientIp(c)` in `apps/server/src/rate-limit.ts` and ran `npx vitest run apps/server/src/client-ip.test.ts
   -t "enforces the shared /64" --maxWorkers=1` → exited `1` (`AssertionError: expected 200 to be 429` at
   `src/client-ip.test.ts:235:36`). Reverted cleanly.
3. **Fix 6 (SQLite `0600` mode — omitting `ensurePrivateDbMode`):** Commented out `ensurePrivateDbMode(path)` in
   `apps/server/src/db/node-sqlite.ts` and ran `npx vitest run apps/server/src/db/node-sqlite.test.ts -t "0600"
   --maxWorkers=1` → exited `1` (`AssertionError: expected 420 to be 384`, i.e., `0o644` instead of `0o600` under
   `umask 0002`, at `src/db/node-sqlite.test.ts:117:52`). Reverted cleanly.

---

## Commands & Tests Run

1. **Formatting, lint & typecheck:**
   - `npx prettier --check` on all 22 changed/added files → **0 issues**.
   - `LINT_BASE=a6c50bf npm run lint:changed` → **0 errors, 0 warnings**.
   - `npx eslint` on `apps/web/src/lib/theme.test.ts`, `apps/web/src/ui/focusRestore.test.ts`, and
     `apps/web/src/features/nutrition/diary/WeekStrip.test.tsx` → **0 errors**.
   - `npm run typecheck` → **0 errors** across all workspaces, root, and `e2e/tsconfig.json`.
2. **Targeted unit tests (`--maxWorkers=2`, `CHOKIDAR_USEPOLLING=1`):**
   - All 8 `*.security.test.ts` files (`api`, `headers-config`, `crypto`, `sync`, `eslint`, `transfer`, `csv-import`,
     `diagnostics`) → **8/8 files passed, 62/62 tests passed** (`0` `it.fails`).
   - All touched & boundary unit suites (`client-ip.test.ts`, `node-sqlite.test.ts`, `routes/auth.test.ts`,
     `store-lifecycle.test.ts`, `db/import-rules.test.ts`, `packages/core/src/testing/import-rules.test.ts`,
     `settings-screens.test.tsx`, `BodyPage.test.tsx`, `account.test.tsx`) + the 8 security suites → **17/17 files
     passed, 454/454 tests passed**.
3. **Production build & initial-route bundle budget:**
   - `npm run build && npm run check:bundle` → **PASS: `182.99 KB` gzip** (`+0.00 KB` vs `182.99 KB` baseline; budget
     `200.00 KB`, `17.01 KB` headroom).
4. **Targeted E2E suites against production build (`E2E_PORT=4962`, one spec file per run under `timeout`):**
   - `e2e/security/xss-and-text.spec.ts` on `desktop-chromium` (`--workers=1`) → **2 passed, 0 skipped** (`25.9s`).
   - `e2e/security/sw-and-signout.spec.ts` on `desktop-chromium` (`--workers=1`) → **4 passed, 0 skipped** (`34.2s`).
   - `e2e/body-weight.spec.ts` on `desktop-chromium` (`--workers=2`) → **20 passed** (`1.0m`).
   - `e2e/account-flows.spec.ts` on `desktop-chromium` (`--workers=2`) → **6 passed** (`59.7s`).
   - `e2e/security/sw-and-signout.spec.ts` on `iphone-webkit` (`nice -n 10`, `--workers=1`) → **4 passed, 0 skipped**
     (`1.4m`).

---

## Decisions Made & Open Issues

- **Web-standard IPv6 `/64` parser in `rate-limit.ts`:** Kept `node:net` confined to Node-only `client-ip.ts` and
  implemented `rateLimitIpBucket()` in `rate-limit.ts` using strict dotted-quad validation plus WHATWG
  `new URL('http://[…]')` IPv6 canonicalization so both the Cloudflare Worker entry and the Node entry enforce identical
  `/64` buckets.
- **`BodyPage.tsx` merge isolation with `UI-refresh A`:** Restricted `BodyPage.tsx` to a 1-token `min-w-0` addition at
  line 107 (46 lines away from `<header>`), leaving `BodyPage`'s sticky `<header>` untouched for `UI-refresh A`.
- **Open security issues:** **None** (`0` open findings across Critical, High, Medium, Low, and Info). Hosted Cloudflare
  and physical iPhone checks remain tracked in `docs/security/Q2-report.md` §8 and `docs/deploy-cloudflare.md` §4.
