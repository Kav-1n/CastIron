# B3b — Nightly backups for the Node self-host entry

Common rules: `docs/task-specs/_build-common.md` (read it first; do not repeat what it covers).
- Model: gemini-4-neon-high (reviewer: claude-sonnet-5-5-high).
- Worktree: new child of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules`.
- Depends on B3 (merged). Server only, so it runs in parallel with the web tasks. Don't touch `apps/web/**`,
  `packages/**`, `e2e/**`, `docs/ARCHITECTURE.md`, `docs/adr/**` or other task specs: A1x and L1 write the operator
  docs from your note.
- Line numbers are from integration `d504160`; they shift, so the function and variable names are what count.
- Probed with Node 26.14.0, @types/node 26.6.11 and Vitest 5.1.2 on Windows 11. The behaviour this spec states as
  fact was tested then; re-check what you rely on.

## Goal
Self-hosters on the Node entry (`apps/server/src/node.ts`) get automatic SQLite backups with no extra tools
(coordinator decision, 2026-12-06): a nightly `VACUUM INTO` copy made off the main thread, the newest
`BACKUP_KEEP` copies kept, failures logged without secrets and never fatal, and
`npm run backup -w @castiron/server` for a copy on demand, which L1 uses to document and test a restore. The
Cloudflare Worker is unaffected; D1 Time Travel covers it (ADR-0004 item 11).

## Read
- `docs/notes/B3.md`: F13 (line 244, the `icacls` step you don't copy), F14 (245: errors name settings, never
  values) and m4 (332: create the temp file empty and private, then rename it into place).
- ADR-0004 item 11 (`docs/adr/0004-backend-and-hosting.md` lines 87–91) and `docs/task-specs/L1.md` 77–81 and
  114–117 (what L1 does with your settings and command). Where ADR-0004 or ARCHITECTURE §15 differ from this spec,
  follow this spec; A1x rewrites both from your note.
- In `apps/server/`: `src/node.ts`, `src/config.ts` (+ test), `src/log.ts`, `src/db/node-sqlite.ts`,
  `src/jobs/daily.ts` (+ test), `src/test/harness.ts`, `src/test/backends.ts`, `scripts/dev-secrets.ts`
  (+ `src/dev-secrets.test.ts`) and `.dev.vars.example`.

## Decisions (binding)
1. **Node only.** `src/worker.ts`, `wrangler.jsonc` and `tsconfig.worker.json` don't change, and `src/config.ts`
   gets no `node:` import, because the Worker imports it too (`src/worker.ts` line 4).
2. **Settings,** in `config.ts` but outside `Config` (`loadConfig` ignores them, so the Worker never reads them):
   - `export interface BackupSettings { readonly dir: string | undefined; readonly keep: number }`;
   - `export function loadBackupSettings(env: Env): BackupSettings` reads `str(env, 'BACKUP_DIR')` and
     `int(env, 'BACKUP_KEEP', 7, 0, problems)` (blank means the default) and throws a `ConfigError` whose problems
     name settings, never values;
   - `node.ts` calls it in its `try` block (lines 38–47) after `parseTrustedProxies`, which also reports only its
     own problems.
3. **Plan.** `planBackups(dbPath: string, settings: BackupSettings): BackupPlan` returns, in this order:
   - `{ kind: 'off'; reason: 'no_file' }` for a `dbPath` of `':memory:'` or `''`;
   - `{ kind: 'off'; reason: 'keep_0' }` for keep 0;
   - `{ kind: 'invalid'; problem: string }` when `dir` is the database's own folder (compared case-insensitively
     on win32 and darwin), with the problem
     `BACKUP_DIR must not be the database's own folder; use a subfolder (the default is "backups")`, so pruning can
     never reach the database or its `-wal` and `-shm` files. `node.ts` throws `new ConfigError([plan.problem])` in
     the same `try` block;
   - otherwise `{ kind: 'on'; dir: string; keep: number }`.

   `dir` is `resolve(settings.dir)` (from the current directory, like a relative `DB_PATH`) or, when that is unset,
   `join(dirname(resolve(dbPath)), 'backups')`.
4. **One default path.** `backup.ts` exports
   `nodeDbPath(env: Readonly<Record<string, string | undefined>>): string`, which returns
   `env['DB_PATH'] ?? resolve(import.meta.dirname, '../../data/castiron.sqlite')`, today's default file. `node.ts`
   line 33 becomes `const dbPath = nodeDbPath(process.env);` and the command uses it too.
5. **Names.** Copies are `castiron-YYYYMMDD.sqlite`, from `backupFileName(now: number): string` with the UTC date
   of the run's start (never the local date), matched by `BACKUP_FILE_PATTERN`, `/^castiron-(\d{8})\.sqlite$/`.
   Temporary files sit in the same folder, so the rename is atomic: `castiron-YYYYMMDD-<pid>-<8 hex>.tmp`
   (`process.pid`, `randomBytes(4).toString('hex')`), matched by `BACKUP_TEMP_PATTERN`,
   `/^castiron-\d{8}-\d+-[0-9a-f]{8}\.tmp$/`. A second run on the same UTC day replaces that day's copy.
6. **`runBackup(job: BackupJob): BackupResult` is the one code path.** It is synchronous; the worker and the
   command call it. `BackupJob` is `{ dbPath, dir, keep, now }`; `BackupResult` is `{ file, bytes, ms, deleted }`
   (the copy's name, not its path; its size; whole milliseconds; copies pruned). The steps, each a `BackupStage`:
   1. `mkdir`: `mkdirSync(dir, { recursive: true, mode: 0o700 })`.
   2. Sweep, ignoring errors: delete `BACKUP_TEMP_PATTERN` files whose mtime is over 1 hour before `now` (left by a
      crash or by a shutdown in the middle of a copy).
   3. `open`: `new DatabaseSync(dbPath, { readOnly: true, timeout: 5000 })`. Such a connection copies while the
      server writes (WAL), sees only committed rows and doesn't wait for another process's open `BEGIN IMMEDIATE`.
      A missing source throws here with errcode 14 and nothing is created.
   4. `copy`: `writeFileSync(tmp, '', { mode: 0o600, flag: 'wx' })`, so the copy is private from its first byte
      (`VACUUM INTO` accepts an empty file but refuses an existing database); then `VACUUM INTO ?` with `tmp`;
      close the source in a `finally`; then `chmodSync(tmp, 0o600)`.
   5. `verify`: open `tmp` read-only; `PRAGMA quick_check` must return exactly one row, `ok`; close it in a
      `finally`.
   6. `rename`: `renameSync(tmp, join(dir, backupFileName(now)))`, which replaces a file on Windows too.
   7. `prune`: decision 7.
   - A failure throws a `BackupFailedError`; from `open` to `rename` it first runs `rmSync(tmp, { force: true })`.
     Its message is `Backup failed at stage <stage>`, never the original message (which can hold a path) or a
     stack.
   - `BackupFailedError extends Error` has `readonly failure: BackupFailure`, which is
     `{ stage, name, code, errcode, errstr }`: the original error's `name` (`'unknown'` for a value that isn't an
     `Error`, as in `daily()`), and `code`, `errcode` and `errstr` only when they are a string, a number and a
     string, else `null`. `node:sqlite` errors carry `{ code: 'ERR_SQLITE_ERROR', errcode, errstr }`, but
     @types/node doesn't declare the last two, so read them as `unknown`.
   - `BackupStage` is `'mkdir' | 'open' | 'copy' | 'verify' | 'rename' | 'prune' | 'worker' | 'unknown'`.
     `failureFrom(stage: BackupStage, error: unknown): BackupFailure` returns a `BackupFailedError`'s own failure
     unchanged and builds one with `stage` for anything else.
7. **Retention.** List `dir` with `readdirSync(dir, { withFileTypes: true })`. The candidates are regular files
   whose names match `BACKUP_FILE_PATTERN`, except the copy just written. Sort them by name, newest date first,
   keep the first `keep - 1` and delete the rest with `rmSync(path, { force: true })`. The order comes from the
   date in the name, never from mtime, so a copy dated in the future counts as the newest. Other names, folders
   and temporary files are never touched. A prune error fails the run at stage `prune`, but the new copy stays.
8. **Off the main thread.** `runBackupInWorker(job: BackupJob, script?: URL): Promise<BackupResult>` starts
   `new Worker(script, { workerData: job })` for each run. `script` defaults to
   `new URL('./backup-worker.ts', import.meta.url)`; it exists so tests can run a worker that throws or exits.
   - `src/jobs/backup-worker.ts` imports only `node:worker_threads` and `./backup.ts`. It calls `runBackup` with
     `workerData` and posts one `BackupReply`: `{ type: 'castiron-backup', ok: true, result }` or
     `{ type: 'castiron-backup', ok: false, failure }`, where `failure` is `failureFrom('worker', error)`.
   - `parseBackupReply(message: unknown): BackupReply | null` checks every field; other messages are ignored.
     Workers inherit `execArgv`, so under `npm run dev` (`--watch`) the parent also receives messages such as
     `{ "watch:import": [...] }`.
   - The promise settles exactly once. It resolves on an `ok: true` reply. It rejects with a `BackupFailedError`
     on an `ok: false` reply, on the worker's `'error'` event (stage `worker`; without a listener that event
     crashes the server) and on `'exit'` before any reply (stage `worker`, name `WorkerExit`, `code` the exit
     code as a string).
   - `backup.ts` imports only `node:` modules, plus `import type` from `../config.ts` and `../log.ts`. Never write
     `import { type … }`: under `verbatimModuleSyntax` it still loads the module, and the worker would load
     `@castiron/core` (about 135 ms) for nothing.
9. **Schedule.** `startBackups(options: BackupScheduleOptions): { stop(): void }`, with the options
   `{ dbPath, dir, keep, log, run?, now?, firstDelayMs?, intervalMs? }`; the optional ones default to
   `runBackupInWorker`, `Date.now`, `60_000` and `86_400_000`. Each run gets `{ dbPath, dir, keep, now: now() }`.
   - Same shape as `daily()` in `node.ts` (lines 84–98): the first run `firstDelayMs` after the call, then one
     every `intervalMs`. Use the global `setTimeout` and `setInterval` (Vitest's fake timers replace the globals)
     and `unref()` both, so backups never keep the process alive.
   - Log `backups_scheduled` when called. A tick while the previous run hasn't settled logs `backup_skipped` and
     starts nothing. A resolved run logs `backup_done`. A rejected run, or a `run` that throws synchronously, logs
     `backup_failed` with the fields of `failureFrom('unknown', error)`; nothing escapes the timer callback.
     `stop()` clears both timers.
   - In `node.ts`, after the migrations (lines 51–54): when the plan is on, call `startBackups` with
     `consoleLogger`; when it is off, log `backups_off` with the reason. `shutdown()` calls `stop()` first. A copy
     cut off by the shutdown leaves a temporary file, which a later run sweeps (decision 6, step 2).
10. **Log events,** through the `Logger` type with `LogField` values only. Never log an error message, a stack, an
    environment value or a secret, and never a path in a failure:
    - `info` `backups_scheduled` `{ dir, keep }` (a folder is not a secret; line 79 prints `staticDir` too);
    - `info` `backups_off` `{ reason }` (the command logs it as `warn`);
    - `info` `backup_done` `{ file, bytes, ms, deleted }`;
    - `warn` `backup_skipped` `{ reason: 'running' }`;
    - `error` `backup_failed` `{ stage, name, code, errcode, errstr }`;
    - `error` `backup_config_invalid` `{ problems }` (the command only; the problems joined with `'; '`).
11. **Privacy.** A copy holds everything the database holds: ciphertext, but also plaintext usernames and device
    names (`migrations/0001_init.sql` lines 8 and 39), auth hashes and wrapped keys. So the folder is created 0700
    and each copy is 0600 from its first byte. Windows ignores these modes and the files inherit the folder's
    ACL; don't add an `icacls` step (unlike B3 F13). The note tells operators to protect the folder.
12. **On-demand command,** `apps/server/scripts/backup.ts`.
    - `apps/server/package.json` gets `"backup": "node --env-file-if-exists=.dev.vars scripts/backup.ts"`. The
      documented form is `npm run backup -w @castiron/server` (`-w apps/server` works too).
    - It exports `BACKUP_USAGE` and `runBackupCli(env, log, argv = []): number`, where `env` is
      `Readonly<Record<string, string | undefined>>`, `log` a `Logger` and `argv` a `readonly string[]`. Its
      main guard is the one in `scripts/dev-secrets.ts` (line 94) and sets
      `process.exitCode = runBackupCli(process.env, consoleLogger, process.argv.slice(2))`.
    - It reads only `DB_PATH`, `BACKUP_DIR` and `BACKUP_KEEP` (through `nodeDbPath`, `loadBackupSettings` and
      `planBackups`), never calls `loadConfig`, needs no secrets, and calls `runBackup` in its own process. It is
      safe while the server runs (decision 6, step 3).
    - Exit codes: 0 after `backup_done`; 1 when backups are off (`warn` `backups_off`), a setting is invalid
      (`backup_config_invalid`) or the run fails (`backup_failed`); 2 for any argument, after
      `console.error(BACKUP_USAGE)` and before reading any setting. `BACKUP_USAGE` is
      `Usage: npm run backup -w @castiron/server (settings come from DB_PATH, BACKUP_DIR and BACKUP_KEEP)`.
13. **Docs in code.** Add both settings to the "Node entry only" block of `.dev.vars.example` (lines 23–31, in
    its format: explanation lines, then `# NAME=value`) and to the settings comment in `node.ts` (lines 19–30):
    - `BACKUP_DIR`: default a `backups` folder next to the database; never the database's own folder; a relative
      path resolves from the current directory; copies are named `castiron-YYYYMMDD.sqlite` by UTC date;
    - `BACKUP_KEEP`: default 7; `0` turns backups off; always off with `DB_PATH=:memory:`;
      `npm run backup -w @castiron/server` makes a copy now.

## Deliverables
1. In `apps/server/`: `src/config.ts` (decision 2); `src/jobs/backup.ts` (decisions 3–9, with a doc comment on
   every export); `src/jobs/backup-worker.ts` (decision 8); `src/node.ts` (decisions 3, 4, 9 and 13);
   `scripts/backup.ts` and the `backup` script in `package.json` (decision 12); `.dev.vars.example` (decision 13).
2. The tests below.
3. `docs/notes/B3b.md`: the usual note, plus a section **For A1x and L1** that the operator docs are built from:
   - both settings, their defaults and rules; the names of copies and temporary files, and that temporary files
     are swept after 1 hour;
   - the schedule: about 1 minute after start, then every 24 hours (a restart or a `--watch` reload starts the
     clock again); a second run on the same UTC day replaces that day's copy;
   - the command and its exit codes. It is safe while the server runs. Run it as the server's OS user with the
     server's settings, for example `node --env-file=<the server's env file> apps/server/scripts/backup.ts`.
     With the server stopped it can create the database's `-wal` and `-shm` files, so it needs write access to
     the database's folder;
   - restore: stop the server; copy a backup to a new path and point `DB_PATH` at it (or copy it over the old
     file after deleting that file's `-wal` and `-shm` files, which SQLite would otherwise apply to the copy);
     start the server, which switches the copy from `delete` to WAL journal mode. Never copy over the database
     of a running server;
   - one server per `BACKUP_DIR`; the WAL file grows while a long copy runs;
   - what a copy contains (decision 11) and how to protect it: folder permissions, and `UMask=0077` under
     systemd;
   - E2E runs with `DB_PATH=:memory:` (`playwright.config.ts` line 59), so it makes no backups; `.gitignore`
     ignores `*.sqlite*` everywhere, but `.tmp` files only inside `apps/server/data/`;
   - for the coordinator: ADR-0004 line 89 names copies `backup-YYYYMMDD.sqlite` (built: `castiron-…`), and its
     line 91 "Backups contain only ciphertext" (also in the ARCHITECTURE row that A1x writes) is wrong (decision
     11).

## Allowed paths
In `apps/server/`: `src/node.ts`, `src/config.ts` and `src/config.test.ts`; the new files `src/jobs/backup.ts`,
`src/jobs/backup-worker.ts`, `src/jobs/backup.test.ts`, `scripts/backup.ts` and `src/backup-cli.test.ts`; the
`backup` script line in `package.json`; and `.dev.vars.example`. Also `docs/notes/B3b.md`. No new dependencies.

## Tests and verification
Tests make their files under `mkdtempSync(join(tmpdir(), 'castiron-b3b-'))`, close every database before
`afterEach` deletes the folder, and never touch `apps/server/data/`.
- `src/config.test.ts`: the defaults are `{ dir: undefined, keep: 7 }`; values are trimmed; `0` is valid; blank
  means the default; `-1`, `1.5`, `seven` and `1e3` each throw a `ConfigError` that names `BACKUP_KEEP` but not
  the value; `loadConfig` still accepts `base` (line 9) with `BACKUP_KEEP: 'seven'` added.
- `src/jobs/backup.test.ts`:
  - `backupFileName` returns `castiron-20261206.sqlite` at 02:00Z and at 22:00Z on 2026-12-06 with `TZ` stubbed
    to `Pacific/Pago_Pago` and to `Pacific/Kiritimati` (`vi.stubEnv`, then `vi.unstubAllEnvs`).
  - Same rows: a file database (`createNodeSqliteDb`, then `await migrate(db, loadMigrations(MIGRATIONS_DIR))`)
    filled through `makeHarness`, `signedIn` for alice and bob, and `pushChange` (copy it from `daily.test.ts`
    lines 7–14). After `runBackup`, every `type='table'` table, `d1_migrations` included, holds the same rows in
    both files (compare sorted JSON); `users` and `records` aren't empty; `quick_check` returns `ok`; `file` and
    `bytes` match the file on disk.
  - A second run with the same `now` replaces the copy: one file, which holds a row added in between.
  - Failures: a folder named like today's copy fails at stage `rename` and leaves no temporary file; a missing
    source fails at stage `open` with `ERR_SQLITE_ERROR` and errcode 14, creates no database and leaves `dir`
    empty; in both, `JSON.stringify(error.failure)` contains no path.
  - Retention, with `now: Date.now()`: five older copies whose mtimes (set with `utimesSync`) run opposite to the
    dates in their names, plus decoys (`castiron-manual.sqlite`, `castiron-2026120.sqlite`, `notes.txt`, a folder
    named `castiron-20261101.sqlite`, and two files matching `BACKUP_TEMP_PATTERN`, one new and one 2 hours
    old). Keep 3 leaves the new copy and the 2 newest by name; keep 1 leaves only the new copy; `deleted` counts
    the removals; every decoy survives except the old temporary file. A copy dated in the future counts as the
    newest.
  - `planBackups`: off for `':memory:'`, `''` and keep 0; the default folder; a relative `dir` resolved from
    `process.cwd()`; invalid for the database's own folder, for that folder with a trailing separator and, on
    win32 only (`it.runIf`), for that folder in another letter case.
  - Worker: `runBackupInWorker` resolves for a real database and rejects at stage `open` with errcode 14 for a
    missing one. With a `script` (an `.mjs` file in the test folder) that throws, it rejects at stage `worker`
    with name `Error`; with one that calls `process.exit(3)` before replying, it rejects with name `WorkerExit`
    and code `'3'`; the test process survives both. `parseBackupReply` returns `null` for
    `{ "watch:import": [] }`, `null`, a string, a wrong `type` and a malformed `result`.
  - Not blocking: with a source of about 20 MB (a recursive CTE inserting `randomblob(4096)` rows), a
    self-rescheduling `setImmediate` counter on the main thread advances more than 10 times while
    `runBackupInWorker` runs.
  - Schedule, with fake timers, an injected `run` and `vi.advanceTimersByTimeAsync`: no run at 59,999 ms; a run
    at 60,000 ms that receives `{ dbPath, dir, keep, now }`; the next one 24 hours later. A rejected run (its
    error message contains `dbPath` and `dir`) and a synchronous throw each log `backup_failed` with exactly the
    keys `level`, `event`, `stage`, `name`, `code`, `errcode` and `errstr`; those entries (filter them first:
    `backups_scheduled` logs `dir`) pass `expectNoSecretsInLogs` (`harness.ts` line 260) with `[dbPath, dir]`;
    the next run still happens. A tick during an unsettled run logs `backup_skipped`. Nothing runs after
    `stop()`. Spies on `setTimeout` and `setInterval`, set after `vi.useFakeTimers()`, show that both timers
    return `false` from `hasRef()`.
  - POSIX only (`it.skipIf(process.platform === 'win32')`): the folder is 0700 and the copy is 0600.
- `src/backup-cli.test.ts` (it imports `../scripts/backup.ts`):
  - in process: keep 0 exits 1 with `warn` `backups_off`; `:memory:` exits 1; `seven` exits 1 with
    `backup_config_invalid` and never logs "seven"; the database's own folder exits 1; a missing database exits
    1 at stage `open`; success exits 0 and writes the copy; any argument exits 2, prints `BACKUP_USAGE` with
    `console.error`, logs nothing and writes nothing;
  - a real process: `spawnSync(process.execPath, ['scripts/backup.ts'], { cwd, env })` with `cwd` set to
    `apps/server`, `PEPPER` and `WRAP_KEY` removed from `env` and test values for the three settings, while
    another connection holds an uncommitted `BEGIN IMMEDIATE` with extra rows: exit 0, and the copy holds only
    the committed rows.
- Manual checks, with their output in the note (`.dev.vars` from `npm run dev:secrets`; `DB_PATH` and
  `BACKUP_DIR` set for the session to a temporary folder): `npm start -w @castiron/server` logs `backup_done`
  about 70 s after start; `BACKUP_KEEP=0` and `DB_PATH=:memory:` each log `backups_off`;
  `npm run backup -w @castiron/server` exits 0 while the server runs; `npm run dev -w @castiron/server` also
  makes its first backup; a restore drill (stop, restore a copy to a new path, start) logs no
  `migrations_applied`, `/api/health` answers 200, and the `users` and `d1_migrations` counts match.
- Tamper checks (revert each): `VACUUM INTO` straight to the final name fails the same-`now` rerun test; keeping
  `keep` copies instead of `keep - 1` fails retention; removing one `unref()` fails the timer test; adding
  `error.message` to `backup_failed` fails the log-keys test; removing the worker's `'error'` listener fails the
  throwing-worker test.
- `src/worker.ts`, `wrangler.jsonc` and `tsconfig.worker.json` are unchanged;
  `git grep -n "node:" -- apps/server/src/config.ts` finds nothing; `npm run ci` exits 0.

## Done when
Every deliverable and test above is in; `npm run ci` exits 0; the note records the manual and tamper checks with
their output and has the **For A1x and L1** section; and the tree is clean after your commits.

## Hand-off
Send `worker_done` with the commit SHAs and the CI totals, plus:
- for L1: `npm run backup -w @castiron/server` makes a copy on demand (exit 0 means a verified copy is in
  `BACKUP_DIR`), and the restore steps are in the note's **For A1x and L1** section;
- for A1x: the two ADR-0004 item 11 corrections (the copy names, and "only ciphertext").
