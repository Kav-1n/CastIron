# B4b-review — Independent review of task B4b (sync engine, crypto worker, account logic)

You are an **independent reviewer** on Castiron, an offline-first strength + nutrition PWA with end-to-end-encrypted
sync. B4b is a build task, so `_feature-review-common.md` does not apply: the author worked to
`docs/task-specs/_build-common.md`, and this file holds every step. A lost write or a leaked key cannot be undone
after release, so review this as the code that guards every user's data.

- Task: B4b (`docs/task-specs/B4b.md`), author **claude-opus-5-5**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b4b-sync-client` (branch `Kav1n/b4b-sync-client`).
- Output: `docs/notes/B4b-review.md`, committed alone as `docs(notes): B4b review`.
- Extra reading: the author's note `docs/notes/B4b.md`; ARCHITECTURE §5.3, §7, §8, §9.3–9.5, §10, §13, §14 (sync
  rows) and §19 #3, #5; ADR-0005 (§2 keys, §6 record format) and ADR-0007; `docs/notes/B3.md` (fix rounds 1–3,
  "Contract notes for B4b") and `docs/notes/B4a.md`; `packages/core/src/sync/protocol.ts` and the server code to
  match (`apps/server/src/pipeline.ts`, `routes/sync.ts`, `sync/pull.ts`, `sync/push.ts`, `rate-limit.ts`).

## How to run the review
- The change is `git diff Kav1n/feat-fitness-nutrition-app...HEAD` plus its `git log`; read every changed file,
  tests included. Start each shell with `. .\scripts\env.ps1` (PowerShell 5.1: no `&&`/`||`; use `;` and
  `$LASTEXITCODE`). Run `npm run ci` once and keep the tail; if the E2E port is taken, set `$env:E2E_PORT = 4950`.
- **Read-only** except the review note: no stash, reset, checkout or branch switch; scratch files go in the OS temp
  dir; local servers only, never `wrangler login`, `deploy` or `--remote`.
- Check every deliverable 1–7 and test bullet of B4b.md, and the allowed paths: no `apps/server/**` or
  `packages/core/**` edit, no new dependency without a reason (`comlink` and `hash-wasm` are already in
  `apps/web`), and the `sync/**` threshold (lines 90, branches 85) is the only `vitest.config.ts` change and is met.
- Output: first line `VERDICT: PASS` or `VERDICT: FIX NEEDED`; the `npm run ci` result; numbered issues, most
  severe first, each with **severity** (blocker / major / minor / nit), **file:line**, **what is wrong**,
  **evidence** (a failing input, quoted line or script) and **suggested fix**; your view on the author's
  proposals; "Checked and fine"; anything **unverified**. Time box 60–90 minutes, then `worker_done` with the
  verdict, issue counts by severity, the top 3 issues and the review's commit hash.

## Focus items (in addition to the steps above)
1. **Error precedence: the two layers of B4b.md:85–90.** Pipeline first: 426 below `MIN_CLIENT_VERSION`, then a bad
   media type (400) and a body over 1 MiB (413), both before any JSON parsing. Then the handler: 401
   (`requireSession` runs before `readJson`) → JSON/schema 400 → count/blob 413 → 422 `batch_id_reused` → 409
   `stale_key` → 507 → conflicts inside the 200. An unauthenticated push with a malformed or 201-change body
   therefore gets 401 → `signedOut`, and the reference server must model both layers. Map by status **and**
   `error.code`: 403 and 409 each carry two codes.
2. **Cursor = `nextSeq`, verbatim (B4b.md:96–99).** On the last page `sync/pull.ts` returns `max(last seq or since,
   users.seq)`, so `nextSeq` can exceed every returned seq, even on an empty page (B3 F1; ARCHITECTURE §8.2 is
   stale). The cursor is the page's `nextSeq`, written in its apply transaction, never the largest returned `seq`,
   and the reference server uses the same rule. Replay B3's fixture (seqs 1–501 live, tombstone 502 purged): the
   full resync ends at cursor 502 and the next incremental pull is a 200, not 410 `purged`, so there is no loop.
3. **Transport.** Every request but `GET /api/health` sends `X-Castiron-Protocol: 1` and `X-Castiron-Client` with the
   app version (≥ 0.1.0; say where the value comes from). Push bodies carry no `rev` or other extra key (core's
   schemas are strict). Every response is Zod-parsed, errors included (`GoneErrorResponse`,
   `UpdateRequiredResponse`), and a parse failure becomes a typed result, never an uncaught throw. No body, token,
   key or username reaches a log, diagnostic, URL or `localStorage`.
4. **Pull pages (§7.2).** Decryption ends before the page's single apply transaction (no crypto-worker `await` inside
   a Dexie transaction). A page whose `dekGen` differs from `identity.dekGen` applies nothing → `needsAttention`.
   `recordSeq[id] ≥ seq` is skipped; undecryptable, unknown-table or invalid rows go to `foreign`; the decrypted
   record beats the wire `deleted` flag. The outbox rule compares `canonicalJson(merged)` with the **parsed**
   remote: two devices pulling a record that lacks only a defaulted field add no outbox row. The reference server
   pages like `sync/pull.ts` (500 rows or 2 MiB of blob text, at least one row), so the tests cross pages.
5. **Full resync and 410.** `syncState.fullResync` is set before page 1 and cleared in the transaction of the
   unseen-record pass; every page sends `mode=full`. Kill a run mid-resync: the next one restarts at 0 in full
   mode, hard-deletes unseen tombstones and re-enqueues unseen live records with `recordSeq = 0`. 410 `purged`,
   `cursorAhead` and an unknown reason (logged) first call `GET /api/auth/session`: a changed `dekGen` →
   `needsAttention`, otherwise a full resync.
6. **Push results (§7.3).** `ok` sets `recordSeq[id] = max(stored, seq)` and deletes the outbox row only if `rev` is
   unchanged (edit the record mid-push: the row survives). Conflict `current` rows, replayed ones too, are decrypted
   outside the transaction and applied as current state. `current: null` sets `recordSeq = 0` and keeps the row.
   `{refetch: true}` keeps row and `recordSeq`, is not an error, and makes the run pull before the next round
   (at most 5 rounds in all).
7. **Batches and 413 (B4b.md:100–106).** `pendingBatch = {batchId, userId, dekGen, changes}` is persisted before the
   POST, and a crash in between resends the same `batchId`. A `userId` or `dekGen` mismatch, an account transition
   or a 410 full resync drops it, and the rebuild gets a new `batchId`. A batch holds 1–200 changes with unique ids
   (an empty batch or a repeated id is a 400) in ≈ 900 KiB of body, skipping newer-`v` records; 422 rebuilds with a
   new `batchId`. Core `pushLimitError` runs before every send (grep it; no copied limits). A record whose blob
   alone is over the limit (try 65,536 and 65,537 decoded bytes, i.e. 87,382 and 87,383 characters) is held as too
   large: never sent or retried, shown in sync status and Diagnostics, while the rest still sync. A server 413 on a
   multi-record batch halves it, down to one record; a 413 on one record marks it too large. Say what a later edit
   of a held record does. The reference server's 413 must match `pushLimitError`.
8. **§7.4 with fake timers.** Network errors and 5xx keep `pendingBatch` and retry from 2 s doubling to 5 min, each
   delay within ±20 %. 429 waits at least `Retry-After`, even above 5 min (try 900; say what a missing header
   does). 401 → `signedOut` with the outbox kept; 426 → `updateRequired` with no further request; 507 →
   `needsAttention` ("Your sync storage is full") while pulls go on.
9. **Leader, triggers, leaving the page.** With two tabs only the `castiron-sync` holder sends requests (count them);
   closing it hands over without a reload; both tabs show the same `useSyncStatus()`, `pending` = outbox count. Ten
   quick writes start one run about 2 s after the last; the 5-minute timer runs only while visible; runs never
   overlap. `pagehide` resends an existing `pendingBatch` with `keepalive` only up to 60 KiB (try 61,440 and
   61,441 bytes) and never builds one; `visibilitychange` → hidden does the same, or starts one push round when
   there is no batch and the outbox has rows.
10. **Keys and the worker (ARCH §10, ADR-0005 §2).** Argon2id `memorySize 65536`, `iterations 3`, `parallelism 1`,
    `hashLength 32` on the NFKC passphrase, with the prelogin `kdf` parsed by core `Kdf`; HKDF-SHA-256, empty salt,
    the four `castiron/…/v1` info strings. The stored DEK is non-extractable (`exportKey` throws), handles expire
    at 10 minutes, `forget()` drops all material and owned buffers are `fill(0)`ed. Recovery key: say what `U`, 29
    or 31 symbols do. `checkPassphrase`: try 14/15 and 128/129 characters after NFKC and a mixed-case blocklist
    entry (the list is lowercased, ARCH §11.1). `generatePassphrase` rejection-samples 7,776 words and joins 6 with
    single spaces (B4b.md:33–37; ARCH §10's hyphens are stale: `drop-down`, `felt-tip`, `t-shirt` and `yo-yo` already
    contain one). A generated passphrase typed back at login derives the same key, the same words joined with
    hyphens derive a different one, and nothing rewrites separators after NFKC.
11. **Record encryption (ADR-0005 §6, B4b.md:140–147).** Blob `0x01 ‖ dekGen (uint32 BE) ‖ iv12 ‖ ciphertext+tag`,
    plaintext `{"t": <table>, "r": <record>}`, a fresh random IV each time. The AAD is exactly
    `castiron:rec:v1|<userId>|<recordId>|<dekGen>`, with no table in it. A swapped id, user or `dekGen`, or a flipped
    byte, fails closed (`foreign` on pull). So does a valid blob whose decrypted `t` is not the expected table (a
    known `workouts` id whose blob says `diaryEntries`): the same path as an AEAD failure, proven by a test.
12. **Account transitions (§5.3).** One test per row; prompts are callbacks or parameters (grep `confirm(`). Merge:
    remote singletons replace local ones and drop their outbox rows; local `checkIns` are hard-deleted when the
    account has `targets`. Sign out keeping data: later writes still enqueue and the next same-user sign-in pushes
    them. Remove data: database and every `castiron.*` key gone, a new `nodeId` at the next start. Create account
    enqueues tombstones younger than 90 days (try 89 and 91). Passphrase change and kit rotation only re-wrap the
    DEK; recovery always issues a new kit. After a reset, a second device gets 401, then the changed-`dekGen` choice.
13. **Tests that prove the invariants.** Property tests run 2–4 `fake-indexeddb` devices from a replayable seed,
    with ±3-day clock skew (ARCH §14), and each fault (crash between persist and send, duplicate delivery, dropped
    response) really occurs: count them. Break one rule locally (drop the `rev` check on `ok`), confirm a test
    fails, restore it (`git diff` empty). `e2e/sync.spec.ts`: all projects share one `:memory:` server and
    `IP_LIMIT` allows 10 auth requests per 60 s per IP; count the spec's and run it three times (no 429, no
    `username_taken`). §19 #3 numbers are recorded for Chromium and WebKit; iPhone results and §19 #5 on a real
    iPhone are **unverified**.
