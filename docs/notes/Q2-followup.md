# Q2-followup — Verifier Re-check Follow-up (`R-1`, `R-2`, `R-4`, `R-6`, `self-hosting.md`)

- **Task:** `Q2-followup` (`task_54e84863838b` / `ctx_7851864879bb`)
- **Base commit:** `359136c` (`main`)
- **Branch:** `Kav1n/q2-followup`
- **Code commits:** `b795c9c` (`fix(server)`), `0c040cb` (`test(server)`), followed by the `docs:` commit on this branch

## 1. Outcome

Resolved the four remaining verifier re-check items (`R-1`, `R-2`, `R-4`, `R-6` from `docs/notes/Q2-verify.md` §9) and
landed the deferred `0600` + `db_mode_unchanged` operator guidance in `docs/self-hosting.md`:

1. **`R-1` (`apps/server/src/db/node-sqlite.ts`, `apps/server/src/db/node-sqlite.test.ts`):** `ensurePrivateDbMode`
   catches `EPERM` and `EACCES` from `chmod` on `[path, path + '-wal', path + '-shm']`, emits a single structured
   warning (`{ level: 'warn', event: 'db_mode_unchanged', mode: '0644', code: 'EPERM' | 'EACCES' }`) via the server's
   `Logger` with no file path, and continues starting. `openSync(path, 'a', 0o600)` failures and non-`EPERM`/`EACCES`
   `chmod` failures (such as `EIO`) still throw.
2. **`docs/self-hosting.md` (`0600` + `db_mode_unchanged`):** Updated §6 (`systemd` unit & file modes) to state that on
   Linux and macOS the server creates `castiron.sqlite` with mode `0600` and tightens existing database files to `0600`
   on start-up regardless of umask, while `UMask=0077` and the `0700` folder remain defence in depth; added that when
   the server user does not own the database file, it starts, logs `db_mode_unchanged` and leaves the mode as it is, so
   `castiron` should own the data folder and its files. Also aligned §3 `TRUSTED_PROXIES` wording with IPv4 or IPv6
   `/64`.
3. **`R-2` (`docs/security/Q2-report.md`):** Restored the three citations dropped during `Q2-fix` table compression,
   verified against `359136c`:
   - `SEC-10`: `apps/web/src/features/nutrition/components/FoodRow.tsx:66-75`,
     `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-10]`), and code reading of `FoodRow.tsx:66` &
     `ExercisesPage.tsx:244`.
   - `SEC-14`: lockout ladder `15 m → 30 m → 1 h`, `IP parsing` after `TRUSTED_PROXIES`, and `10` per clock minute
     (updated consistently in §3 `SEC-14`, §5.6, and §6 `Q2V-1`).
   - `SEC-28`: `apps/server/src/misconfigured.ts:9-16` alongside `apps/server/src/db/node-sqlite.ts:21-81`.
4. **`R-4` (`apps/server/src/client-ip.test.ts`):** Pinned `Date` to `2026-12-08T12:00:00.000Z` with
   `vi.useFakeTimers({ toFake: ['Date'] })` around both the Node and Worker `/64` 11-request bursts and restored real
   timers in `finally`, eliminating the 1-in-60,000 `:00` clock-minute straddle flake without freezing microtasks or I/O
   timers.
5. **`R-6` (`docs/deploy-cloudflare.md`):** Updated §4.2 (row 1) and §4.3.7 to state that the auth rate limit is `10`
   requests per fixed clock minute per IPv4 address or IPv6 `/64` (instead of `"per-address"` / `"per address"`), and
   updated the `apps/server/src/rate-limit.ts` citation from `43-55` to `120-132` alongside `25-26`.

## 2. Files Changed

- `apps/server/src/db/node-sqlite.ts:1-81` — Added `NodeSqliteOptions` (`log`, `chmod`), `readOctalMode`, and single
  `db_mode_unchanged` warning handling on `EPERM`/`EACCES` in `ensurePrivateDbMode`.
- `apps/server/src/db/node-sqlite.test.ts:165-249` — Added POSIX tests for `EPERM` (across main DB + `-wal`, single log
  without path), `EACCES` (default `consoleLogger` JSON line without path), fatal `EIO` on `chmod`, and fatal `openSync`
  on an unwritable `0400` file.
- `apps/server/src/client-ip.test.ts:2,190-353` — Wrapped the Node + Worker `/64` rate-limit burst test in
  `vi.useFakeTimers({ toFake: ['Date'] })` pinned to `2026-12-08T12:00:00.000Z` with `vi.useRealTimers()` in `finally`.
- `docs/self-hosting.md:114-116,231-236` — Added POSIX `0600` + `db_mode_unchanged` ownership sentences in §6 and IPv4
  or IPv6 `/64` rate-limit wording in §3.
- `docs/security/Q2-report.md:90,94,108,187,240,290-293` — Restored `R-2` citations on `SEC-10`, `SEC-14`, and `SEC-28`,
  aligned `"10 per clock minute"`, and updated `node-sqlite.ts` line references in §7 item 4.
- `docs/deploy-cloudflare.md:533,679-681,723-724` — Updated auth rate-limit copy to `"per IPv4 address or IPv6 /64"` and
  pointed `rate-limit.ts` citation at `25-26` and `120-132`.
- `docs/notes/Q2-followup.md:1-93` — This hand-off note.

## 3. Commands & Tests Run

1. **Formatting & lint (`LINT_BASE=359136c`):**
   - `npx prettier --check` on `node-sqlite.ts`, `node-sqlite.test.ts`, and `client-ip.test.ts` → **PASS** (exit 0).
   - `LINT_BASE=359136c npm run lint:changed` → **PASS** (exit 0, 0 errors/warnings).
2. **Typecheck:**
   - `npm run typecheck` → **PASS** (all workspaces, root, and `e2e/tsconfig.json`, exit 0).
3. **Unit & security test suites (`--maxWorkers=2`, `CHOKIDAR_USEPOLLING=1`):**
   - `npx vitest run` on `apps/server/src/db/node-sqlite.test.ts`, `apps/server/src/client-ip.test.ts`, and all 8
     `*.security.test.ts` files (`--maxWorkers=2`) → **PASS: 10/10 files, 107/107 tests passed** (`node-sqlite.test.ts`
     `8/8`, `client-ip.test.ts` `37/37`, plus all 8 `*.security.test.ts` suites `62/62`).
4. **Break-and-revert proof for Item 1 (`R-1`):**
   - Temporarily disabled `if (code === 'EPERM' || code === 'EACCES')` (`if (false)`) in
     `apps/server/src/db/node-sqlite.ts` and ran `npx vitest run apps/server/src/db/node-sqlite.test.ts --maxWorkers=1`
     → **FAIL as expected** (exit 1, `Error: EPERM: chmod failed` at `ensurePrivateDbMode`).
   - Restored `apps/server/src/db/node-sqlite.ts` byte-for-byte (`sha256`
     `76b08926bd8108e795724bb1dcc10170645fa42180036b7a2254abc18ae07f72` before and after) and re-ran
     `node-sqlite.test.ts` → **PASS (`8/8`)**.
5. **Doc hygiene:**
   - Verified zero `\r` (CR), zero `\t` (TAB) in all changed hunks and `docs/notes/Q2-followup.md`, and all prose lines
     at most 120 characters.

## 4. Decisions Made

- **Optional `NodeSqliteOptions` seam (`{ log, chmod }`) defaulting to `consoleLogger` and `chmodSync`:** Node 26 ESM
  `node:fs` exports are non-configurable (`vi.spyOn(fs, 'chmodSync')` throws), and `apps/server/src/node.ts` calls
  `createNodeSqliteDb(config.dbPath)` with one argument and was outside our allowed file boundary. Defaulting `log` to
  `consoleLogger` (`apps/server/src/log.ts`) and `chmod` to `chmodSync` gives production callers structured single-line
  JSON logging automatically while letting unit tests inject `chmod` errors (`EPERM`, `EACCES`, `EIO`) cleanly.
- **Single warning without file path:** When both the main DB and `-wal`/`-shm` hit `EPERM` or `EACCES`,
  `ensurePrivateDbMode` records the first failure and emits one `db_mode_unchanged` event (`mode` in 4-digit octal such
  as `'0644'` plus `code`) with no path field, matching `SEC-18` log-minimization rules.

## 5. Open Issues & Follow-ups

- **Open issues:** None (`0` open security findings).
- **Recommended follow-ups:** None.
