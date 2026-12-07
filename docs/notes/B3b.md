# B3b — Nightly backups for the Node self-host entry

Branch `Kav1n/b3b-node-backups`, branched from `Kav1n/feat-fitness-nutrition-app` at `0150ea3`. Commits:
- `fd58a8c` `feat(server): nightly SQLite backups and on-demand CLI for Node entry`
- `806842e` `test(server): unit, worker, schedule and CLI tests for Node backups`
- `docs(notes): B3b hand-off note` (this commit)

## Outcome
The Node self-host entry (`apps/server/src/node.ts`) now runs automatic SQLite `VACUUM INTO` backups off the main thread in a dedicated `node:worker_threads` worker, keeps the newest `BACKUP_KEEP` copies by UTC date name, logs structured events without paths or secrets, never crashes on backup failure, and provides an on-demand CLI (`npm run backup -w @castiron/server`). The Cloudflare Worker (`src/worker.ts`, `wrangler.jsonc`, `tsconfig.worker.json`) is completely untouched and `src/config.ts` has zero `node:` imports.

## Files changed
- **`apps/server/src/config.ts`**: added `BackupSettings` and `loadBackupSettings(env)` outside `Config` / `loadConfig`, validating `BACKUP_DIR` (trimmed) and `BACKUP_KEEP` (integer ≥ 0, default 7) with `ConfigError` messages naming only the variable.
- **`apps/server/src/jobs/backup.ts`** (new): `nodeDbPath`, `planBackups`, `backupFileName`, `BACKUP_FILE_PATTERN`, `BACKUP_TEMP_PATTERN`, `BackupFailedError`, `failureFrom`, `runBackup` (7 stages: `mkdir`, stale-temp sweep, `open`, `copy`, `verify`, `rename`, `prune`), `parseBackupReply`, `runBackupInWorker`, and `startBackups`. Imports only `node:` built-ins plus `import type` from `../config.ts` and `../log.ts`.
- **`apps/server/src/jobs/backup-worker.ts`** (new): imports only `node:worker_threads` and `./backup.ts`; runs `runBackup(workerData)` and posts one `BackupReply`.
- **`apps/server/src/node.ts`**: switched `dbPath` to `nodeDbPath(process.env)`, validates `loadBackupSettings` + `planBackups` in the startup `try` block, starts `startBackups` (or logs `backups_off`) after migrations, calls `backups?.stop()` first in `shutdown()`, and documents `BACKUP_DIR` and `BACKUP_KEEP` in the header comment.
- **`apps/server/scripts/backup.ts`** (new) & **`apps/server/package.json`**: added `"backup": "node --env-file-if-exists=.dev.vars scripts/backup.ts"`, exporting `BACKUP_USAGE` and `runBackupCli(env, log, argv = [])` with exit codes 0 / 1 / 2.
- **`apps/server/.dev.vars.example`**: documented `BACKUP_DIR` and `BACKUP_KEEP` under the "Node entry only" block.
- **Tests**:
  - `apps/server/src/config.test.ts`: added `loadBackupSettings` coverage and verified `loadConfig` ignores `BACKUP_KEEP`.
  - `apps/server/src/jobs/backup.test.ts` (new): 23 tests (22 run on Windows, 1 POSIX-only `0700`/`0600` test skipped on Windows) covering UTC naming under extreme `TZ`, `planBackups` (including Windows case-insensitivity), faithful row copy across all tables including `d1_migrations`, same-day overwrite, `open`/`mkdir`/`rename` failures without path leaks, retention by name vs reversed mtimes + decoys + future-dated copy + stale/fresh `.tmp` sweep, worker execution/throw/early-exit/`parseBackupReply`, 20 MB non-blocking check, fake-timer schedule + `unref()` `hasRef()` check + failure redaction + overlap skip + `stop()`.
  - `apps/server/src/backup-cli.test.ts` (new): 7 tests covering in-process exit codes 0/1/2 and a real child-process run without `PEPPER`/`WRAP_KEY` against a database with an open uncommitted `BEGIN IMMEDIATE` transaction.

## Decisions and deviations
All 13 binding decisions in `docs/task-specs/B3b.md` were implemented as specified with zero deviations from the spec:
- `nodeDbPath` lives in `src/jobs/backup.ts` so `src/config.ts` stays free of `node:` imports.
- Copies are named `castiron-YYYYMMDD.sqlite` by UTC date rather than ADR-0004 line 89's `backup-YYYYMMDD.sqlite` (per coordinator decision, 2026-12-06; A1x amends the ADR).
- `BACKUP_DIR` equal to the database's own folder is rejected at startup (`ConfigError`) and in the CLI (`backup_config_invalid`, exit 1); case-insensitive on `win32` and `darwin`.
- Temporary files (`castiron-YYYYMMDD-<pid>-<8 hex>.tmp`) are created empty with `{ mode: 0o600, flag: 'wx' }`, populated via `VACUUM INTO ?`, `chmodSync(..., 0o600)`ed, verified via `PRAGMA quick_check` on a read-only handle, and atomically renamed into place; stale temp files older than 1 hour are swept on the next run. No `icacls` step is run on Windows (unlike B3 F13).
- POSIX permission bits (`0700` dir, `0600` file) are **unverified** at runtime on this Windows 11 host; the POSIX-only assertion in `src/jobs/backup.test.ts` (`it.skipIf(process.platform === 'win32')`) verifies both on Linux/macOS.

## Tamper checks (all reverted)
1. **`VACUUM INTO` straight to `finalPath`**: failed `replaces the same-day copy on a second run with the same now` with `BackupFailedError: Backup failed at stage copy` (SQLite refuses `VACUUM INTO` an existing database). Reverted.
2. **Retention keeping `keep` copies instead of `keep - 1`**: failed `prunes by date in name (never mtime)...` (`expected 2 to be 3` on `deleted`). Reverted.
3. **Dropping `interval.unref()`**: failed `runs after 60 s and then every 24 h, unrefs both timers, and stops cleanly` (`expected true to be false` on `hasRef()`). Reverted.
4. **Adding `error.message` to `backup_failed`**: failed `logs safe backup_failed keys on rejection and synchronous throw, then runs again` (extra `"message"` key detected). Reverted.
5. **Removing the worker `'error'` listener**: failed `rejects cleanly when the worker throws or exits before replying` (assertion got `WorkerExit` instead of `Error`, plus Vitest caught an unhandled `Uncaught Exception: Error: boom in worker`). Reverted.
6. **Replacing `runBackupInWorker` body with `return Promise.resolve(runBackup(job))`**: failed `keeps the main thread responsive while backing up a ~20 MB database` (`expected 0 to be greater than 10`). Reverted.

## Manual checks
Run on Windows 11 (Node 26.14.0) with `PORT=4991`, temporary `.dev.vars` from `npm run dev:secrets` (deleted afterwards), and scratch paths in the OS temp dir (cleaned up afterwards):

- **`BACKUP_KEEP=0` (`npm start -w @castiron/server`)**: logged `{"level":"info","event":"backups_off","reason":"keep_0"}`.
- **`DB_PATH=:memory:` (`npm start -w @castiron/server`)**: logged `{"level":"info","event":"backups_off","reason":"no_file"}`.
- **Invalid startup config**: `BACKUP_KEEP=seven` exited 1 with `BACKUP_KEEP must be an integer ≥ 0` (no value echoed); `BACKUP_DIR` equal to the database folder exited 1 with `BACKUP_DIR must not be the database's own folder; use a subfolder (the default is "backups")`.
- **`npm run backup -w @castiron/server -- --extra`**: exited 2 and printed `Usage: npm run backup -w @castiron/server (settings come from DB_PATH, BACKUP_DIR and BACKUP_KEEP)` to stderr.
- **Live server (`npm start -w @castiron/server`) + on-demand backup + scheduled 70 s backup**:
  - Registered `manual_user` via `POST /api/auth/register` (HTTP 200).
  - Ran `npm run backup -w @castiron/server` while the server was running: exited 0 and logged `{"level":"info","event":"backup_done","file":"castiron-20261206.sqlite","bytes":94208,"ms":109,"deleted":0}`.
  - Server's own scheduled backup fired at 61.1 s and logged `{"level":"info","event":"backup_done","file":"castiron-20261206.sqlite","bytes":94208,"ms":79,"deleted":0}` with zero errors.
- **Watch mode (`npm run dev -w @castiron/server`)**: logged `backups_scheduled` and after 61.2 s logged `{"level":"info","event":"backup_done","file":"castiron-20261206.sqlite","bytes":94208,"ms":134,"deleted":0}` with zero `backup_failed` (ignoring Node `--watch` IPC messages).
- **Restore drill**: stopped the server, copied `castiron-20261206.sqlite` to a new path, started `npm start -w @castiron/server` with `DB_PATH` pointing at the copy:
  - Logged `backups_scheduled` and **no** `migrations_applied`.
  - `GET /api/health` returned `200 {"ok":true,"version":"0.1.0","protocol":1,"minClientVersion":"0.1.0",...}`.
  - Table row counts matched identically between source and restored DB: `{"d1_migrations":1,"push_batches":0,"rate_limits":1,"records":0,"recovery_tokens":0,"sessions":1,"sqlite_sequence":1,"users":1}`.

## For A1x and L1

### Settings, defaults and rules
- **`BACKUP_DIR`** (Node entry only; ignored by the Cloudflare Worker): folder where copies are written.
  - Default: a `backups` subfolder next to the database file (`join(dirname(resolve(DB_PATH)), 'backups')`, i.e. `apps/server/data/backups` when `DB_PATH` is unset).
  - A relative `DB_PATH` or `BACKUP_DIR` resolves from the process working directory, so run the server and `npm run backup` from the same directory (both `npm -w` scripts run in `apps/server`) or use absolute paths.
  - Must **not** be the database's own folder (checked case-insensitively on Windows and macOS). Setting it to the database folder fails startup with a `ConfigError` (`BACKUP_DIR must not be the database's own folder; use a subfolder (the default is "backups")`) and exits 1 in the on-demand command.
- **`BACKUP_KEEP`** (Node entry only; ignored by the Cloudflare Worker): number of daily copies to retain.
  - Default: `7`. Blank or whitespace means the default.
  - Must be an integer `≥ 0` (invalid values fail startup with `ConfigError` naming only `BACKUP_KEEP`, never the value).
  - `0` disables backups (`backups_off` with `reason: 'keep_0'`).
  - Backups are also always disabled when `DB_PATH` is `':memory:'` or `''` (`backups_off` with `reason: 'no_file'`).

### Copy names, temporary files and retention
- Completed copies are named **`castiron-YYYYMMDD.sqlite`** using the **UTC date** at the start of the run (never local time), matched by `/^castiron-(\d{8})\.sqlite$/`.
- While a backup runs, `VACUUM INTO` writes to a temporary file in `BACKUP_DIR` named **`castiron-YYYYMMDD-<pid>-<8 hex>.tmp`** and SQLite may also create a sibling rollback journal **`castiron-YYYYMMDD-<pid>-<8 hex>.tmp-journal`** (both matched by `/^castiron-\d{8}-\d+-[0-9a-f]{8}\.tmp(-journal)?$/`). The temporary file is created empty with mode `0600` (`wx`), and only after `PRAGMA quick_check` returns a single `ok` row is it atomically renamed to `castiron-YYYYMMDD.sqlite`. On failure, both `.tmp` and `.tmp-journal` are removed.
- Stale temporary files and orphan `-journal` files matching `/^castiron-\d{8}-\d+-[0-9a-f]{8}\.tmp(-journal)?$/` whose mtime is **more than 1 hour old** (left behind by a crash or hard kill mid-copy) are swept best-effort at the start of the next backup run; newer temporary and journal files are left untouched.
- Retention deletes the oldest copies beyond `BACKUP_KEEP`, ordered strictly by the **date in the filename** (`YYYYMMDD`), never by mtime (so a copy dated in the future counts as the newest). Unrelated files, non-matching `castiron-*` files, directories, and temporary files are never pruned.

### Schedule
- The Node server schedules the first backup **60 seconds** (`60_000` ms) after startup (after migrations complete), and then every **24 hours** (`86_400_000` ms).
- Restarting the server or reloading under `--watch` resets the clock (first backup again ~60 s after start).
- Running a second backup on the same UTC day atomically replaces that day's `castiron-YYYYMMDD.sqlite` copy.
- Overlapping ticks while a previous run is still unsettled are skipped (`warn` `backup_skipped` `{ reason: 'running' }`). Failures log `backup_failed` (stage/name/code/errcode/errstr only, never paths or secrets) and never crash the server.

### On-demand command
- Command: **`npm run backup -w @castiron/server`** (`-w apps/server` also works). Under systemd/production with an env file outside `apps/server`, run as the server's OS user with the server's env file:
  `node --env-file=<the server's env file> apps/server/scripts/backup.ts`
- Reads only `DB_PATH`, `BACKUP_DIR`, and `BACKUP_KEEP` (requires no `PEPPER`, `WRAP_KEY`, or `ORIGIN`).
- **Exit codes:**
  - `0`: backup succeeded and a `PRAGMA quick_check`-verified copy is in `BACKUP_DIR` (`info` `backup_done`).
  - `1`: backups are disabled (`warn` `backups_off`), settings are invalid (`error` `backup_config_invalid`), or the backup failed (`error` `backup_failed`).
  - `2`: any CLI argument was passed; prints usage to stderr before reading settings and writes nothing.
- **Safe while the server runs:** opens the database read-only (`timeout: 5000`) and copies a consistent snapshot of committed WAL rows without waiting on uncommitted writers.
- **With the server stopped:** opening a WAL-mode database can still create `-wal` and `-shm` files alongside the database, so the OS user running the command needs write access to the database's folder even when the server is stopped.

### Restore procedure (stale-WAL warning)
1. **Stop the server.** Never copy a backup over the database file of a running server.
2. **Preferred:** copy the chosen `castiron-YYYYMMDD.sqlite` to a new file path and point `DB_PATH` at it.
3. **In-place alternative:** if overwriting the existing database file, **delete the old `<db>-wal` and `<db>-shm` files first** before copying the backup into place. A backup produced by `VACUUM INTO` is in `delete` journal mode; if a stale `-wal` file from the previous database remains next to it, SQLite will attempt to apply those old WAL frames onto the restored copy on startup, corrupting or reverting it.
4. **Start the server.** `createNodeSqliteDb` switches the restored database back from `delete` to `WAL` journal mode; because `d1_migrations` is copied intact, no `migrations_applied` event is logged. Verify `/api/health` returns `200`.

### Operational constraints
- **One server per `BACKUP_DIR`**: two servers writing to the same `BACKUP_DIR` would overwrite each other's `castiron-YYYYMMDD.sqlite` copies and prune each other's history.
- **WAL growth during long copies**: while the read-only `VACUUM INTO` snapshot is open, SQLite cannot checkpoint WAL frames written after the snapshot started, so the `-wal` file grows temporarily until the copy finishes.

### Privacy and permissions (decision 11)
- **What a backup copy contains:** a backup is a full copy of the SQLite database. While workout/nutrition records (`records.blob`) are end-to-end encrypted ciphertext, the database also contains **plaintext usernames** (`users.username`), **plaintext device names** (`sessions.device_name`), server-side auth/recovery hashes (`auth_hash`, `recovery_hash`), wrapped DEKs (`wrapped_dek_pw`, `wrapped_dek_rec`), session token hashes, rate-limit keys, and row metadata/sizes.
- **How to protect copies:** on POSIX, `BACKUP_DIR` is created `0700` and each copy is created `0600` from its first byte (`wx`, then `chmodSync(0o600)`). The `0700` and `0600` modes were not verified on Windows and must be checked on a POSIX host during L1. Under systemd, set `UMask=0077` in the service unit and keep `BACKUP_DIR` owned by the dedicated service user. On Windows, Node ignores POSIX mode bits and files inherit the parent folder's ACL (no `icacls` step is run), so operators must restrict the ACL on `BACKUP_DIR` itself.

### E2E and `.gitignore`
- E2E runs with `DB_PATH=:memory:` (`playwright.config.ts`), so Playwright runs never create backup files.
- `.gitignore` ignores `*.sqlite*` and `castiron-*.tmp*` everywhere, plus everything under `apps/server/data/`. Operators and developers putting custom `BACKUP_DIR` paths elsewhere should still keep them outside the repo.

### ADR-0004 item 11 & ARCHITECTURE §15 corrections (for A1x)
1. **Copy filename (ADR-0004 line 89):** ADR-0004 says `VACUUM INTO 'backup-YYYYMMDD.sqlite'`. As built (coordinator decision 2026-12-06), copies are named **`castiron-YYYYMMDD.sqlite`** by UTC date.
2. **"Backups contain only ciphertext" (ADR-0004 line 91 and ARCHITECTURE §15):** this statement is **inaccurate** — copies contain the entire SQLite database, which includes plaintext `users.username` and `sessions.device_name` alongside ciphertext blobs, auth hashes, and wrapped keys (see *Privacy and permissions* above).

## Open issues & follow-ups
- **POSIX `0700`/`0600` modes not verified on Windows:** the `0700` folder mode and `0600` file mode were not verified on Windows and must be checked on a POSIX host during L1 (covered by `it.skipIf(process.platform === 'win32')` in `apps/server/src/jobs/backup.test.ts`).
- **A1x** to update ADR-0004 item 11 and ARCHITECTURE §15 with the two corrections above.
- **L1** to document `BACKUP_DIR`, `BACKUP_KEEP`, `npm run backup -w @castiron/server`, restore steps (including the stale `-wal`/`-shm` warning), relative-path behaviour, and privacy guidance in `docs/self-hosting.md`, and verify the `0700`/`0600` modes on a POSIX host.

## Commands and results
- `git grep -n "node:" -- apps/server/src/config.ts`: exit 1 (no matches).
- `src/worker.ts`, `wrangler.jsonc`, `tsconfig.worker.json`: unchanged (`git diff --stat Kav1n/feat-fitness-nutrition-app...HEAD`).
- `$env:E2E_PORT = '4990'; npm run ci`: **exit 0** (duration 9m 3s).
  - `format:check` (`prettier --check .`): clean.
  - `lint` (`eslint . --max-warnings 0`): clean.
  - `typecheck` (includes `apps/server/tsconfig.worker.json`): clean.
  - `test:coverage`: **69 passed (69)** test files; **1743 passed | 1 skipped (1744)** tests (the 1 skipped is the POSIX-only `0700`/`0600` mode check on Windows).
    - `apps/server/src/jobs/backup.ts` coverage: **93.71% Stmts | 88.39% Branch | 100% Funcs | 96.34% Lines**. (`backup-worker.ts` executes inside a `worker_threads` thread, which V8 parent-process coverage does not instrument.)
    - Overall coverage: 95.01% Stmts, 87.78% Branches, 93.56% Funcs, 96.25% Lines.
  - `build` & `check:bundle`: PASS (123.96 KB gzip, 76.04 KB headroom under 200 KB budget).
  - `e2e` (Playwright, `E2E_PORT=4990`): **75 passed, 0 skipped** (2.5m).
  - `audit` (`npm audit --audit-level=high`): exit 0 (0 high/critical; 4 pre-existing moderate in `workbox-build` → `glob`/`minimatch`).

Tail of `npm run ci`:
```text
  ok 74 [desktop-webkit] › e2e\smoke.spec.ts:114:3 › smoke › ignores OS light color scheme and stores no castiron.theme key (6.0s)
  ok 75 [desktop-webkit] › e2e\smoke.spec.ts:132:3 › smoke › registers a service worker that controls the page (5.8s)
  ok 66 [desktop-webkit] › e2e\shell.spec.ts:427:3 › app shell (PL-6, PL-7, TD-3) › axe clean with Keyboard Shortcuts overlay open (dark) (19.5s)
  ok 73 [desktop-webkit] › e2e\smoke.spec.ts:107:3 › smoke › has no axe violations (dark) (13.4s)

  75 passed (2.5m)

> castiron@0.1.0 audit
> npm audit --audit-level=high
...
4 moderate severity vulnerabilities
```

## Review fixes

Addressed all findings from `docs/notes/B3b-review.md` (commit `a4e3cab`) on `Kav1n/b3b-node-backups`:
- **`43488c7`** `Merge branch 'Kav1n/feat-fitness-nutrition-app' into Kav1n/b3b-node-backups` (clean merge of integration `0315872`; `npm ls workbox-expiration idb` exited 0 without rerunning `npm ci`).
- **`e82a5f8`** `fix(server): sweep and remove orphan .tmp-journal files and add quick_check verify hook`:
  - **Issue 1 (orphan journal):** widened `BACKUP_TEMP_PATTERN` to `/^castiron-\d{8}-\d+-[0-9a-f]{8}\.tmp(-journal)?$/` so the >1 h stale sweep deletes both `.tmp` and `.tmp-journal` files, and updated `runBackup`'s failure cleanup to remove both `tmp` and `${tmp}-journal` with `{ force: true }`. Spec correction: the B3b spec's claim that a killed run leaves only a `.tmp` file was wrong — SQLite also leaves a rollback `-journal` file (`*.tmp-journal`) when hard-killed mid-`VACUUM INTO`.
  - **Issue 2 (`quick_check` guard seam):** added an internal optional `hooks?: BackupHooks` (`beforeVerify`) parameter on `runBackup` (not a config setting; production callers pass nothing and behaviour is unchanged).
  - **Issue 4 (relative paths):** added a comment line to the Node block of `apps/server/.dev.vars.example` and a sentence in *For A1x and L1* explaining that relative `DB_PATH` and `BACKUP_DIR` resolve from the process working directory (both `npm -w` scripts run in `apps/server`), so run both from the same directory or use absolute paths.
  - **Issue 5 (`.gitignore`):** added `castiron-*.tmp*` to the root `.gitignore`.
- **`9f4be5e`** `test(server): cover orphan .tmp-journal cleanup and non-ok quick_check verification`:
  - **Issue 1 tests:** extended the retention test with stale and fresh `.tmp-journal` decoys (stale swept, fresh kept) and added `removes both .tmp and .tmp-journal when a backup fails`.
  - **Issue 2 test & tamper check:** added `fails at stage verify on non-ok quick_check, removes .tmp, preserves older copies, and logs backup_failed` using `beforeVerify` to append an unreferenced page and bump the SQLite header page count so real `PRAGMA quick_check` returns a non-`ok` row without throwing. Asserts stage `verify`, exact `BackupFailure` fields (`code: null, errcode: null, errstr: null`), no `.tmp` or `.tmp-journal` left, older copies unchanged, and a path-free `backup_failed` log entry with `stage: 'verify'`. Tamper check: removing `throw new Error('quick_check failed')` caused the new test to fail (`AssertionError: expected undefined to be an instance of BackupFailedError`); restored and verified green.
- **Issue 3 (POSIX `0700`/`0600` modes):** no code change; documented above that `0700` and `0600` modes were not verified on Windows and must be checked on a POSIX host during L1.
- **`docs(notes): B3b review fixes`** (this commit).

### Review-fix CI verification (`E2E_PORT=4990`)
- **`npm run ci`:** exited 1 under heavy host CPU load on a single unrelated web load flake (`apps/web/src/app/commands.test.tsx > runs Mod+K normally while a g chord is pending and cancels the chord`, 1047 ms `findByRole` timeout); `format:check` EXIT 0, `lint` EXIT 0, `typecheck` EXIT 0, `test:coverage` 98/99 files passed (2185 passed, 1 skipped; all B3b server tests passed).
- **Flaking file rerun alone:** `npx vitest run apps/web/src/app/commands.test.tsx` → **EXIT 0** (14/14 passed in 6.25 s).
- **`apps/server/src/jobs/backup.ts` coverage** (`npx vitest run --coverage --coverage.include="apps/server/src/jobs/backup.ts" apps/server/src/jobs/backup.test.ts apps/server/src/backup-cli.test.ts`): **EXIT 0** (31 passed, 1 skipped) — **94.35% Stmts | 89.28% Branch | 100% Funcs | 96.98% Lines** (uncovered lines: 112, 264, 322, 345–346).
- **Skipped CI stages run one by one:**
  - `npm run build`: **EXIT 0**.
  - `npm run check:bundle`: **EXIT 0** (191.94 KB gzip, 8.06 KB headroom).
  - `npm run e2e` (`E2E_PORT=4990`): **EXIT 0** (118 passed, 2 skipped, 3.5 m).
  - `npm run audit`: **EXIT 0** (0 high/critical; 4 pre-existing moderate in `workbox-build` → `glob`/`minimatch`).
