# B4b — Sync engine, crypto worker, account logic

Common rules: `docs/task-specs/_build-common.md` (read it first).
- Model: claude-opus-5-5-high (fallback: codex high).
- Worktree: your own child worktree; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules`.
- Depends on B4a (web data layer) and B3 (server + `core/sync/protocol.ts`), both merged into your base.

## Goal
Implement ARCHITECTURE §7 (sync engine), §10 (crypto worker) and the account transitions of §5.3 in `apps/web`, so
that a signed-in user's data converges across iPhone and desktop with end-to-end encryption, no acknowledged write is
ever lost, and every failure mode in §7.4 is handled. B8 builds the account screens on top of your API; keep the API
UI-free.

## Read
- `docs/ARCHITECTURE.md`: **§7, §10 and §5.3, all of them (your spec)**; §4.5–4.7 and §4.10 (stamp, merge,
  upcasters, logical keys: B1's code), §5.2 (B4a's write path and `putMerged`), §8 (wire protocol), §9.3–9.5 (what
  the server does with your requests), §13 (security), §14 (the sync rows), §19 #3 and #5.
- `docs/adr/0003-*.md`, `0005-*.md` (binding: keys, info strings, record encryption), `0007-*.md`.
- The code you build on: `packages/core/src/sync/**` (B1 primitives, B3 `protocol.ts`), `apps/web/src/db/**`
  (B4a), `apps/web/src/sync/status.ts` (U1, if merged), `apps/server/src/**` (read only, to match behaviour), and
  `docs/notes/B1.md`, `B3.md`, `B4a.md`.
- `docs/research/sync-backend.md` Executive summary (why this design).

## Deliverables
All under `apps/web/src/` unless stated.

1. **`workers/crypto.worker.ts` + `sync/crypto-client.ts` (comlink): every function in the §10 table**, with the
   exact Argon2id parameters (hash-wasm), HKDF info strings, recovery-key format and normalization, DEK wrapping, the
   10-minute `handle` expiry, and `forget()`. Raw key material never leaves the worker; the DEK is stored
   non-extractable through **`db/keys.ts`** (you own it). Word list and blocklist come from B2's `/data/words.*.json`
   and `/data/blocklist.*.json` via the data manifest. Also export `benchmarkKdf()` (runs the real Argon2id once and
   returns milliseconds) so B8 can expose it in Diagnostics for §19 #3.
2. **`sync/transport.ts`.** Typed client for every §8 endpoint using B3's protocol schemas: parse every response with
   Zod, map HTTP statuses and error codes to typed results, send the client version header the server checks (426),
   honour `Retry-After`. Same-origin `fetch` with credentials; never log bodies.
3. **`sync/engine.ts`: §7.1–7.5 exactly.** Leader election with the Web Lock `castiron-sync` held for the tab's
   lifetime (plus an in-memory mutex), the triggers (start-up, debounced local write, `online`, visible, every 5 min
   while visible, sign-in, Sync now), pull (decrypt outside transactions, one apply transaction per page, `foreign`
   for unreadable rows, outbox reconciliation, cursor in the same transaction, logical-key dedupe), push (persist
   `pendingBatch` before sending, 200 changes / ~900 KiB, skip newer-`v` records, conflict handling, ≤ 5 rounds),
   the §7.4 table row by row, full resync, and the `pagehide` keepalive resend (≤ 60 KiB). Register B4a's
   `setForeignRetry` so housekeeping can retry `foreign` rows after an app update.
4. **`sync/status.ts` + `useSyncStatus()`: §7.6.** Take over U1's status store (or create it if U1 has not merged):
   the leader persists `syncState.status` and broadcasts it; every tab shows the same state; `pending` is the outbox
   count.
5. **`sync/account.ts`: the §5.3 transitions as an API for B8.** Create account (keys, registration, store
   `identity`, enqueue every synced record including tombstones younger than 90 days, push), sign in with the three
   choices (Merge / Use the account's data / resume as the same user and `dekGen`), the different-user or changed-
   `dekGen` case, sign out keeping data, sign out removing data, recovery with the kit, passphrase change, kit
   rotation, account reset, account deletion, session list and revoke (whatever §8/§9.5 define). Each operation
   returns a typed result the UI can render; prompts ("keep local photos?", "merge or discard?") are callbacks or
   explicit parameters, never `window.confirm`.
6. **`sync/index.ts`** exports the public API (status hook, Sync now, account operations, engine start/stop) and
   nothing else.
7. **Coverage:** add `'apps/web/src/sync/**': {lines: 90, branches: 85}` to the root `vitest.config.ts` thresholds.

## Tests
- **Crypto:** known-answer tests for HKDF and AES-GCM wrap/unwrap; recovery-key normalization table (spaces,
  hyphens, `I`/`L`/`O`, lowercase); passphrase checks (length after NFKC, blocklist, contains username, repeated
  character); a wrong passphrase or tampered blob fails closed; keys are non-extractable; `forget()` drops material;
  expired handles are rejected. One test runs the real Argon2id parameters.
- **Engine against an in-memory reference server** that implements §9.3–9.4 semantics (seqs, base check, batch
  replay by `batchId`, conflicts with `current`, tombstone purge, quotas): property tests with 2–4 simulated devices
  (separate `fake-indexeddb` databases), random interleavings of writes, pulls, pushes, crashes between "persist
  `pendingBatch`" and "send", duplicate deliveries and dropped responses. Assert the **§7.7 invariants**: no
  acknowledged write lost, convergence (canonical JSON equal), idempotency, monotonic clock, atomic cursor.
- **Every §7.4 row** has a test (401, 409 `stale_key`, 410, 413 including the single-oversized-change case, 422,
  426, 429 with `Retry-After`, 5xx/network backoff with jitter bounds, 507).
- **Account transitions:** one test per §5.3 row, including Merge with remote singletons and the `checkIns` rule.
- **Integration with the real server:** a Playwright spec (`e2e/sync.spec.ts`, Chromium + WebKit) with two browser
  contexts on the local server: sign up on A, sign in on B with Merge, edit on both while one is offline, reconnect,
  and see identical data; then sign out with "remove data" and confirm the database is gone. If the e2e server
  needs config (signups allowed, test pepper), use B3's `playwright.config.ts` webServer env.
- **§19 #5:** verify in Playwright WebKit that a `keepalive` fetch with a ≤ 60 KiB body is sent on `pagehide`; real
  iPhone Home Screen behaviour is **unverified** here, so say so. **§19 #3:** run `benchmarkKdf()` in Chromium and
  WebKit on this machine and record the numbers; the iPhone measurement waits for the user.

## Security checklist (Q2 will audit it)
No secrets in logs, diagnostics, URLs or `localStorage`; constant-time comparison is the server's job but never
leak which of username/passphrase was wrong in UI copy; the passphrase and recovery key are cleared from memory as
soon as the worker returns (`fill(0)` on buffers you own); encryption binds the record id, table and `userId` as
ADR-0005 specifies (AAD), so blobs cannot be swapped between records.

## Allowed paths
- `apps/web/src/sync/**`, `apps/web/src/workers/crypto.worker.ts` (+ tests), `apps/web/src/db/keys.ts` (+ test).
- Root `vitest.config.ts`: the sync threshold only.
- `e2e/sync*.spec.ts` (new files) and, if needed, the `webServer` env in the root `playwright.config.ts`.
- `apps/web/package.json` + `package-lock.json` only if a dependency is truly needed (justify it).
- `docs/notes/B4b.md`.

Nothing else. In particular, not `apps/server/**` or `packages/core/**` (report needed changes in your note; the
coordinator routes them), and not the account screens (B8).
