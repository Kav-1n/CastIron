# B3b-review — Independent review of task B3b (Node nightly backups)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items. B3b is server work with no UI, so the author's bar is `_build-common.md` (not
`_feature-common.md`) and read item 2 becomes the extra reading below. Common item 3 becomes focus items 2–4 (run
the server and the command for real), item 9 becomes focus item 3 (no half-written copy), and items 4–8
(architecture rules, words, accessibility, visuals, offline and bundle) do not apply: B3b changes no web code
(`npm run ci` still checks the bundle). In the output, instead of the `ui/`, core and design items, give your view
on every deviation from the spec that the note proposes.

- Task: B3b (`docs/task-specs/B3b.md`), author **gemini-4-neon**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b3b-node-backups` (branch
  `Kav1n/b3b-node-backups`).
- Output: `docs/notes/B3b-review.md`, committed alone as `docs(notes): B3b review`.
- Extra reading: `docs/notes/B3.md` F13 (line 244), F14 (245) and m4 (332); ADR-0004 item 11
  (`docs/adr/0004-backend-and-hosting.md` lines 87–91); `docs/task-specs/L1.md` 77–81 and 114–117; and the files
  as they were before B3b, for example `git show Kav1n/feat-fitness-nutrition-app:apps/server/src/node.ts`.
- Local only. Scratch databases, backup folders and probe scripts go in the OS temp dir. You may run
  `npm run dev:secrets`; if that creates `apps/server/.dev.vars`, delete it when you finish. Never put a secret,
  or the contents of `.dev.vars`, in the review.

## Focus items (in addition to the common checks)
1. **Every decision against the code.** Check decisions 1–13 one by one, with file:line: the exported names and
   types; the order of `planBackups`' results and its exact problem text; the copy and temporary names and both
   patterns; the seven stages of `runBackup` (an empty private file made with `wx` before `VACUUM INTO`,
   `quick_check` before the rename, the temporary file removed on failure); `failureFrom`; `parseBackupReply`;
   the schedule defaults; the log events and their fields. A difference needs a reason in the note, or it is an
   issue.
2. **Run it for real,** with `.dev.vars` from `npm run dev:secrets` and `DB_PATH` and `BACKUP_DIR` set to a
   temporary folder:
   - `npm start -w @castiron/server` logs `backups_scheduled`, then `backup_done` about 70 s after start; every
     table in the copy has the same row count as in the database;
   - `npm run backup -w @castiron/server` exits 0 while the server runs, and 2 when given an argument;
   - `npm run dev -w @castiron/server` (watch mode) also makes its first copy and logs no `backup_failed`: under
     `--watch` the worker's parent also receives `{ "watch:import": [...] }` messages, which must be ignored;
   - `BACKUP_KEEP=0` and `DB_PATH=:memory:` log `backups_off`; `BACKUP_KEEP=seven`, and a `BACKUP_DIR` equal to
     the database's folder, stop the server at startup with a `ConfigError` that names the setting, not the value.
3. **No half-written copy, and retention.** A copy gets its final name only after `quick_check` passed. A killed
   run leaves only a `.tmp` file (kill `npm run backup` during the copy of a large database, or create a file
   that matches `BACKUP_TEMP_PATTERN`); the next run deletes it once its mtime is over an hour old (set it back to
   check) and leaves a newer one alone. With decoys in the folder (other `castiron-*` names, a folder named like a
   copy, unrelated files, a future-dated copy), pruning keeps exactly the newest `BACKUP_KEEP` copies by the date
   in their names and touches nothing else.
4. **Failure paths.** A missing database (stage `open`, errcode 14, no file created), a `BACKUP_DIR` under an
   existing file (stage `mkdir`), a worker that throws or exits early, and a tick during a run
   (`backup_skipped`) each log one event, never crash the server, and leave the next run scheduled. Name the test
   that proves each one.
5. **Nothing private in logs.** `backup_failed` and `backup_config_invalid` carry only decision 10's fields: no
   error message, stack, path, environment value or secret. Read every log call in the new files and in
   `node.ts`, and check that the log test filters to the failure entries before `expectNoSecretsInLogs`.
6. **The Cloudflare Worker is untouched.** `src/worker.ts`, `wrangler.jsonc` and `tsconfig.worker.json` are
   unchanged; `npm run typecheck -w @castiron/server` (it also checks `tsconfig.worker.json`) is clean;
   `git grep -n "node:" -- apps/server/src/config.ts` finds nothing. `backup.ts` imports only `node:` modules,
   plus `import type` from `../config.ts` and `../log.ts` (no inline `import { type … }`), and
   `backup-worker.ts` imports only `node:worker_threads` and `./backup.ts`.
7. **Off the main thread.** Each run uses its own `worker_threads` worker with its own read-only connection. The
   non-blocking test can fail: replace the body of `runBackupInWorker` with
   `return Promise.resolve(runBackup(job));` and the test must fail (then restore).
8. **Timers and shutdown.** Both timers are `unref()`ed; `shutdown()` in `node.ts` calls `stop()` first; the
   fake-timer tests check the exact delays (60 000 ms, then 24 hours) and that nothing runs after `stop()`.
9. **Privacy of the copies.** On Windows the 0700 and 0600 modes can't be observed: mark them **unverified**, and
   read the POSIX-only test to confirm it asserts both. The note says what a copy contains (decision 11) and how
   to protect the folder.
10. **Restore drill.** Follow the note's restore steps with a real copy: stop the server, point `DB_PATH` at a copy
    of the backup, start. No `migrations_applied` is logged, `/api/health` answers 200 and the row counts match.
    Check the note's warning about stale `-wal` and `-shm` files (optional: stop the server with
    `Stop-Process -Force` right after a write so its `-wal` stays, copy a backup over the database file, start,
    and report what happens).
11. **Tamper tests:** at least two of your own beyond the note's, each reverted. For example: write `VACUUM INTO`
    straight to the final name; keep `keep` copies instead of `keep - 1`; sort retention by mtime; drop one
    `unref()`; add `error.message` to `backup_failed`; remove the worker's `'error'` listener. The matching test
    must fail each time; report any change that no test catches as an issue.
12. **Note and hand-off.** The note's **For A1x and L1** section covers every bullet of deliverable 3 (settings,
    names, schedule, command and exit codes, restore, one server per folder, what a copy contains, E2E, the two
    ADR-0004 corrections), and the hand-off names `npm run backup -w @castiron/server` for L1. Check each claim in
    that section against the code: A1x and L1 copy it into the operator docs.
13. **Scope.** `git diff --stat Kav1n/feat-fitness-nutrition-app...HEAD` touches only B3b's allowed paths: no new
    dependency, no lockfile change, and nothing under `apps/web/**`, `packages/**`, `e2e/**`, `docs/adr/**` or
    `docs/ARCHITECTURE.md`.
