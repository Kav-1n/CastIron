VERDICT: PASS

# B3b review (nightly SQLite backups for the Node self-host entry)

Reviewer: independent worker. Branch `Kav1n/b3b-node-backups`, HEAD `cdbbfbe`, base `0150ea3`. Author commits: `fd58a8c` (feat), `806842e` (tests), `cdbbfbe` (note). Checked against `docs/task-specs/B3b.md`, `docs/task-specs/reviews/B3b-review.md`, `_feature-review-common.md`, the author's note and the coordinator's dispatch brief.

No blocker and no major issue. Two minor issues, three nits. The work is shippable as is. The minor issues are cheap follow-ups.

## `npm run ci` result

I could not get one uninterrupted green `npm run ci` run. The machine was at about 100 % CPU, and every run failed on a load timeout in a test B3b does not touch. Each of those tests passes alone.

| Run | Result |
|---|---|
| Run 1 (my own probes were running at the same time) | EXIT 1. `format:check`, `lint` and `typecheck` passed. `apps/server/src/worker-routing.test.ts` "a missing UPC shard (cors): 404" timed out at 30 s in Miniflare. There were also 3 vitest "Failed to start forks worker" timeouts in `apps/web`. 65 of 66 files and 1710 tests passed. |
| Run 2 (`E2E_PORT=4995`, nothing else running from me) | EXIT 1, after 13 m 54 s. `format:check`, `lint` and `typecheck` passed. The same worker-routing test timed out at 30 s. There were also vitest fork-start timeouts. 66 of 67 files and 1722 tests passed, 1 skipped. |
| Remaining stages run one by one | `test:coverage`: EXIT 1 because `tools/data/src/pipeline.test.ts` "R1 …" hit its 5 s timeout. 68 of 69 files and 1742 tests passed, 1 skipped. `build`: EXIT 0. `check:bundle`: PASS, 76.04 KB gzip headroom under the 200 KB budget. `e2e`: EXIT 1, 74 passed, 1 failed. The failure was `[iphone-webkit] e2e/shell.spec.ts:352` "respects prefers-reduced-motion…", a `page.goto` 30 s timeout. `audit` (`npm audit --audit-level=high`): EXIT 0, 4 moderate findings below the gate. |
| Each failure rerun alone | `worker-routing.test.ts`: 28 of 28 pass in 8 s. `tools/data/src/pipeline.test.ts`: 18 of 18 pass. `e2e/shell.spec.ts`: 48 of 48 pass in 4.6 min. |

- Cause: CPU load. B3b changes no web, worker or data code, and none of these tests touch it.
- Please confirm with one full `npm run ci` on a quiet machine.
- B3b server tests: `apps/server/src/jobs/backup.test.ts` has 23 tests, 1 skipped. `apps/server/src/backup-cli.test.ts` has 7 `it` blocks, all passing in the full-run logs. `config.test.ts` additions pass.
- The skipped test is the POSIX 0700/0600 mode test, `it.skipIf(process.platform === 'win32')` at `backup.test.ts:358`. It cannot run on this Windows machine.
- Coverage (server jobs plus config run alone): `backup.ts` 93.14 % statements, 87.5 % branches, 100 % functions, 96.34 % lines. `jobs/` folder 93.56 % lines. `config.ts` 100 % lines. Uncovered lines are 55, 313 and 336-337 in `backup.ts`, plus the POSIX-only chmod paths.

## Issues (most severe first)

### 1. Minor: a hard kill leaves an orphan `.tmp-journal` file that is never cleaned

- Where: `apps/server/src/jobs/backup.ts:21` (`BACKUP_TEMP_PATTERN`), `sweepStaleTemps` at `:159-170`, failure cleanup in `runBackup` at about `:187-239`.
- What is wrong: after a SIGKILL during `VACUUM INTO`, SQLite leaves `castiron-YYYYMMDD-<pid>-<8hex>.tmp` and a 512 B `…tmp-journal`. The pattern matches only `.tmp`, so the sweep never deletes the journal, and the failure-path `rmSync(tmp)` removes only `tmp`. Each crashed run leaks one small file. The spec says a killed run leaves only a `.tmp`, so this is a spec gap, not only a code gap.
- Evidence: I hard-killed a worker mid-copy of a 176 MB database. The folder listing after aging was `castiron-20261207-11472-7cb5c212.tmp-journal` plus `castiron-20261207.sqlite`. The `.tmp` itself was swept.
- Impact: low. 512 B per crash, no effect on retention (it matches no copy name).
- Fix: widen the pattern to `\.tmp(-journal)?$` so the sweep removes both, or `rmSync(tmp + '-journal', { force: true })` next to the `rmSync(tmp)`. Add one test with a stale `.tmp-journal` decoy.

### 2. Minor: no test for a `quick_check` failure, so the guard can be deleted silently

- Where: `backup.ts:218-223`.
- Evidence (my tamper M3): replacing `throw new Error('quick_check failed');` with `void 0;` leaves all 23 + 8 tests green. Only the `rename` failure path is tested for "no temp file left". There is no test that a failed verify leaves no `.tmp` and keeps older copies.
- Fix: a test that points the check at a database whose `quick_check` returns non-`ok`, for example by stubbing the check connection or using a deliberately corrupted copy. Assert stage `verify`, no `.tmp`, and older copies unchanged.

### 3. Nit: the 0600 file mode is not covered on the platform CI runs on

- Where: `backup.ts:213` (`chmodSync(tmp, 0o600)`), the test at `backup.test.ts:358` is skipped on Windows.
- Evidence (my tamper M4): removing the `chmodSync` leaves every test green here. The `0700` folder mode and the `0600` file mode are **unverified** on this machine.
- Fix: none needed in code. Run the skipped test once on a POSIX machine, or say in the L1 notes that the check happens on the Pi or Mac.

### 4. Nit: docs do not say relative paths resolve from the working directory

- The note and `.dev.vars.example` do not warn that a relative `DB_PATH` or `BACKUP_DIR` resolves from the current directory of the process. The `npm run backup` command must run from the same directory as the server, or it opens a different database. This also applies to restore steps.
- Fix: one sentence in the note's "For A1x and L1" section, or use absolute paths in the L1 examples.

### 5. Nit: `.tmp` and `.tmp-journal` files outside `apps/server/data/` are not gitignored

- `apps/server/data/` ignores everything under it, and `*.sqlite*` ignores finished copies elsewhere. A killed run with `BACKUP_DIR` elsewhere leaves a `.tmp` that `git status` shows. The author's note already says this for `.tmp`. With issue 1 fixed it affects only a crash window.
- Fix: optional, add `castiron-*.tmp*` to `.gitignore`.

## Missing deliverables

None. All 11 changed files are inside the allowed paths. Nothing in `worker.ts`, `wrangler.jsonc`, `tsconfig.worker.json`, the lockfile, web, packages, e2e, ADRs or `ARCHITECTURE.md` changed.

## Deviations proposed by the note

The note proposes none. I agree: the code matches decisions 1 to 13 and the dispatch brief.

## Decisions 1-13 and brief: checked in code and by running

- Names, file pattern, the 7 stages, `failureFrom`, `parseBackupReply`, exit codes, usage string, `package.json` script, log events and fields all match the spec. `backup_failed` logs only `stage`, `name`, `code`, `errcode`. It never logs the message, paths or secrets.
- Schedule defaults 60 000 ms first run and 86 400 000 ms interval. Both timers are `unref()`ed (`backup.ts:438`, `:441`). `shutdown()` in `node.ts` calls `backups?.stop()` first.
- `backup.ts` imports only `node:` modules plus `import type` from `../config.ts` and `../log.ts`. `git grep node: apps/server/src/config.ts` returns nothing, so the Worker bundle is unaffected.
- Settings: `BACKUP_KEEP=0` logs `backups_off keep_0`. `DB_PATH=:memory:` logs `backups_off no_file`. `BACKUP_KEEP=seven` exits 1 with "BACKUP_KEEP must be an integer ≥ 0" and does not echo the value. `BACKUP_DIR` equal to the database folder (also upper-case and trailing-backslash variants) exits 1 with the SAME_DIR text and creates no database.

## Checked and fine (run for real)

Scratch data was in the OS temp dir and is deleted. Secrets were passed as environment variables. No `.dev.vars` was created.

- **Server first backup:** `npm start -w @castiron/server` with `PORT=4996` logged `migrations_applied`, then `backups_scheduled`. `backup_done` came about 60 s after start with `bytes` 94208 and no errors. `/api/health` returned 200 during the run.
- **Command while the server runs:** `npm run backup -w @castiron/server` exited 0 with `backup_done`. With an extra argument it exited 2 and printed the usage to stderr.
- **Watch mode:** `npm run dev` logged `backups_scheduled`, then `backup_done` (1662 ms). No `backup_failed`, no stderr.
- **Row counts:** the server's database and its copy had identical per-table counts. The database held only the migrations row, so this proves the copy mechanism, not user data.
- **Restore drill:** the copy restored to a new path. No `migrations_applied` was logged on start, health returned 200 and counts matched.
- **Stale-WAL warning in the note is correct:** after hard-killing a writer, a copy placed over the database with the old `-wal` kept showed 5 rows instead of the backup's 2, and `quick_check` still said `ok`. The restore steps (delete `-wal` and `-shm`) are needed.
- **Retention:** pruning keeps exactly `keep-1` older copies plus the new one, ordered by date in the name. A future-dated copy counts as newest. A folder named like a copy survives, as do `.bak`, `notes.txt` and a fresh `.tmp`. `.tmp` files 61 min and 2 h old are swept. (Two of my decoys collided with a real copy name on case-insensitive Windows. That was my probe, not a bug.)
- **Failures:** a missing database gives stage `open`, errcode 14, no file created. `BACKUP_DIR` under a file gives stage `mkdir` (`ENOTDIR`). A non-database file gives stage `copy` with errcode 26 and nothing left behind. An empty-file source succeeds. A bad worker script gives stage `worker` (`MODULE_NOT_FOUND`). A malformed `ok:true` reply followed by exit 0 gives `WorkerExit` with code `'0'`.
- **Size and speed:** a 184 MB database copied in about 3.5 s in the worker thread. The test "keeps the main thread responsive while backing up a ~20 MB database" passes.
- **Tamper tests** (source reverted with `git checkout` after each, `git status` clean):

| # | Mutation | Result |
|---|---|---|
| M1 | Retention sort reversed (keeps the oldest) | caught: "prunes by date in name…" and "treats a future-dated copy as the newest…" |
| M2 | Remove the stale-temp sweep call | caught: "prunes by date in name, sweeps only stale temp files…" |
| M3 | Remove the `quick_check` throw | **not caught** (issue 2) |
| M4 | Remove `chmodSync(tmp, 0o600)` | **not caught here**, test skipped on Windows (issue 3) |
| M5 | Remove `first.unref()` | caught: "runs after 60 s and then every 24 h, unrefs both timers…" |
| M6 | Remove the worker `error` listener | caught: "rejects cleanly when the worker throws or exits before replying" |
| M7 | Run the backup in-thread instead of in the worker | caught by two tests: the bad-worker test and "keeps the main thread responsive…" |
| M8 | Add the SQLite message to `backup_failed` | caught: "logs safe backup_failed keys on rejection…" |
| M9 | Remove `interval.unref()` | caught: same schedule test as M5 |

- **Gitignore and scope:** `apps/server/data/` ignores everything under it, `*.sqlite*` ignores copies elsewhere.

## Unverified

- POSIX modes `0700` for the folder and `0600` for each copy (no POSIX machine here).
- User data in the copy (the test database held no users). The mechanism is `VACUUM INTO`, which copies all tables, and the per-table counts matched.
- One uninterrupted green `npm run ci` (see the CI section).

## Suggested follow-ups (all small)

1. Fix issue 1 (journal sweep) with a test. This is the only code change I would make.
2. Add the `quick_check` failure test (issue 2).
3. Add the relative-path sentence to the note and L1 (issue 4).
4. Run the skipped POSIX mode test once on a Mac or Linux box.
