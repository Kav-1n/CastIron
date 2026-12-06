# R6 — Sync, backend hosting, auth & privacy

Facts checked on 2026-12-06 against GitHub/npm APIs and primary docs unless they are marked **(unverified)**.

## Executive summary
- **We confirm the lean:** Dexie.js + a small custom push/pull protocol + Hono + SQLite (D1 when hosted, Node/Docker + Litestream when self-hosted). No packaged engine has all four of our must-haves: an OSS server, free, offline on iOS, and E2E.
  - **Zero** can't write offline.
  - **Dexie Cloud's** server is closed source.
  - **RxDB** charges for IndexedDB storage and safe encryption ($99+/mo).
  - **PowerSync** (Apache-2.0 since 2026-11-03), **Electric** and **Supabase** need Postgres and have no E2E.
  - **Triplit** is dormant.
  - **Evolu** (MIT, E2E by default) is the fallback.
- **Protocol:**
  - Client-generated UUIDs and an HLC per record.
  - A per-user `seq` assigned by the server is the only cursor.
  - Pushes are idempotent compare-and-swap. Conflicts are merged per field on the client, inside the encrypted payload.
  - Deletes are tombstones, purged after 90 days.
  - One tab syncs, chosen by Web Locks.
  - iOS has **no Background Sync**, so we sync on open, focus and visibility changes.
- **Hosting:** one **Cloudflare Worker** (free, no card) serves the PWA and API from one origin, backed by D1. Limits: 100k req/day, 10 ms CPU, 100k rows written/day, 500 MB per DB. Self-hosters run the same code on Node. Avoid Render and Koyeb (ephemeral disks), Vercel (non-commercial only) and Fly (no free tier).
- **Auth:**
  - Local-only use needs no account.
  - Sync accounts use username + password, hashed with Argon2id **on the client**, plus a recovery kit. This fits the 10 ms CPU limit, and the server never sees the password.
  - Passkeys come later.
  - No email at launch. No Sign in with Apple ($99/yr).
  - Sessions use a `__Host-` httpOnly cookie.
- **E2E is feasible and cheap:**
  - A random AES-256-GCM key per account, wrapped by keys derived from the password and from the recovery key.
  - **Recommend on by default.**
  - Main risk: losing both the password and the recovery kit loses the cloud copy. Local copies and encrypted export reduce it.

## 1. Local-first sync options

| Option | License (SPDX) | Self-host server | Free hosted tier | Offline on iOS Safari | Maturity (latest, ★) | Client size (gzip) | Conflict model | Works with E2E | Complexity for us |
|---|---|---|---|---|---|---|---|---|---|
| **Custom: Dexie + HTTP** | Apache-2.0 (Dexie), MIT (Hono) | Yes (we write it) | CF Workers/D1 | Yes (IndexedDB) | Dexie 4.4.7, 2026-10-19, 14.7k★ | 30 KB + ~5 KB | Our choice (LWW per record/field) | **Yes, full control** | Medium: ~1–2k lines we own |
| Dexie Cloud | Client Apache-2.0; **server proprietary** | Paid on-prem (€3,495 / €7,995 with source) | 3 prod users, 100 MB ([pricing](https://dexie.org/cloud/pricing)) | Yes | addon 4.4.16 | 72 KB | Server-side, per-property merge | No (server reads data) | Low, but locks us in |
| RxDB | Apache-2.0 core; premium plugins proprietary | Yes (any backend) | n/a | Free tier uses Dexie storage | 17.6.0, 2026-10-05, 23.5k★ | 49 KB | Checkpoint replication, master wins + handler | Free plugin is crypto-js AES-CBC/MD5 (weak); WebCrypto GCM is **premium** ($99–239/mo, [premium](https://rxdb.info/premium/)) | Medium; 13-collection cap on free tier |
| PowerSync | Apache-2.0 (changed from FSL-1.1-ALv2 on 2026-11-03, LICENSE commit #878) | Yes, needs Postgres/Mongo/MySQL + bucket storage | Cloud free tier (limits **unverified**) | Yes (wa-sqlite) | service v1.31.0, 2026-12-04, 410★ | 15 KB + SQLite wasm | Server-authoritative, writes via our API | Hard (server rules read rows) | High (Postgres + service) |
| ElectricSQL | Apache-2.0 | Yes (Elixir + Postgres) | Electric Cloud reportedly wound down after the Databricks/Neon deal (Aug 2026, **news**) | Read path only; writes via our API ([writes guide](https://electric-sql.com/docs/guides/writes)) | client 1.5.28, 10.4k★ | 17 KB | Read sync; we build writes | No | High |
| Zero (Rocicorp) | Apache-2.0 | Yes (Postgres) | — | **No offline writes** ([docs](https://zero.rocicorp.dev/docs/offline)) | 1.12.0, 2026-12-04, 3.5k★ | 116 KB | Server-authoritative | No | **Disqualified** |
| Replicache | npm license is a terms URL, not SPDX; site says "open-sourced, no longer charge" | Yes (our push/pull endpoints) | — | Yes | 15.3.0, 2026-05-22; maintenance mode | 34 KB | Server rebase of mutators | Possible | Medium; future is dead-ended |
| Triplit | AGPL-3.0-only | Yes | Shut down (founder joined Supabase, Oct 2025) | Yes | client 1.0.50, 2025-07-31; dormant | 68 KB | Per-attribute LWW | No | Risky (abandoned) |
| Jazz | MIT | Yes | Jazz Cloud (limits **unverified**) | Yes | 2.0.0-beta.7, 2026-12-01 (complete rewrite), 272★ | 197 KB | CRDT (CoValues) | Yes (built in) | High; beta churn |
| **Evolu** | MIT | Yes (relay) | Free relay (limits **unverified**) | Yes (SQLite wasm/OPFS) | @evolu/common 8.30.0, 2026-11-21, 1.9k★ | 117 KB | Per-cell LWW with HLC (Actual-style) | **E2E by default** | Low–medium; opinionated schema and key model |
| InstantDB | Apache-2.0 | Yes (Clojure + Postgres) | Generous cloud free tier (**unverified**) | Offline cache/queue (**unverified**) | core 1.0.67, 2026-09, 10.6k★ | 44 KB | Server-authoritative triples | No | Medium; cloud-centric |
| Automerge / Yjs | MIT / MIT | Yes (sync servers) | — | Yes | Automerge 3.5.0 (6.8k★); Yjs 13.6.33, v14 rc (23.1k★) | 1.6 MB wasm / 28 KB | Full CRDT documents | Yes (encrypt updates) | Overkill for a record store; history grows without bound |
| PocketBase realtime | MIT | Yes (one Go binary) | PocketHost is now paid | **No offline** (SSE subscriptions only) | v0.40.6, 2026-10-23, pre-1.0; GitHub repo archived/moved | 11 KB | Server-authoritative | No | Low, but not local-first |
| Supabase | Apache-2.0 (supabase-js MIT) | Yes (heavy Docker stack) | 2 projects, 500 MB, pauses after 7 days idle | **No offline** without an add-on (PowerSync etc.) | supabase-js 2.120.0, 115.9k★ | 57 KB | Server-authoritative | No | High to self-host |

Sizes are bundlephobia min+gzip of the main client package.

**Recommendation:** build our own sync on **Dexie + Hono**.
- Our data is single-user and almost append-only: sets and diary entries are written once and rarely edited. That makes the hard parts of sync engines unnecessary: multi-user permissions, partial replication and live queries over the server.
- A custom protocol is the only way to get all of these together: OSS server, D1 on the free tier, E2E, and no Postgres.
- **Evolu** is the fallback if the custom protocol slips. It is MIT, E2E, HLC/LWW, self-hostable, and has the same conceptual model.
- Do not adopt the stale `dexie-syncable` / `dexie-observable` (4.0.1-beta.13, 2023).

## 2. Sync protocol design notes

**Prior art.** Each system below contributes one element of our design:

| System | What we take from it |
|---|---|
| [Linear](https://linear.app/blog/scaling-the-linear-sync-engine) ([reverse-engineered](https://github.com/wzhudev/reverse-linear-sync-engine)) | Server-assigned increasing sync IDs; a client transaction queue |
| [Figma](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/) | Server-authoritative LWW per property |
| [Actual Budget CRDT](https://github.com/actualbudget/actual/tree/master/packages/crdt) ([example app](https://github.com/jlongster/crdt-example-app)) | HLC-stamped per-field messages and a Merkle trie |
| [WatermelonDB](https://watermelondb.dev/docs/Sync/Backend) | `pull(lastPulledAt, schemaVersion)` returning `{changes, timestamp}` from a consistent snapshot; a transactional push that aborts if a record changed since the last pull |
| [RxDB](https://rxdb.info/replication.html) | Checkpoint pull; push with `assumedMasterState`, where the server returns conflicts |

**Design decisions:**

| Topic | Decision |
|---|---|
| **Record identity** | UUIDv7 ([RFC 9562](https://www.rfc-editor.org/rfc/rfc9562)), generated on the client. It sorts by time, which keeps B-tree locality. **Privacy caveat:** it leaks creation time, so use UUIDv4 for record IDs when E2E is on (see Open questions). |
| **Clock** | [HLC](https://cse.buffalo.edu/tech-reports/2014-04.pdf) as a sortable string `<ms-since-epoch, 13 digits>-<counter, 4 hex>-<nodeId, 16 hex>`. A device ignores a remote HLC more than 24 h ahead of its wall clock and logs it, and it advances its own clock on receive. HLCs only decide merges. **The cursor is never a timestamp.** |
| **Server cursor** | Each accepted change gets `seq` (per-user `INTEGER` from a counter row updated in the same D1 batch/transaction). `pull?since=<seq>&limit=500` returns `{changes, nextSeq, hasMore}`. Because `seq` is assigned at commit, there is none of the "snapshot consistency" trouble WatermelonDB warns about with timestamps. |
| **Server row** | `(user_id, table, id, rev/seq, hlc, deleted, schema_v, payload BLOB, updated_at)`. The payload is ciphertext under E2E. The server never parses it. |
| **Conflicts** | **Per-record CAS + client-side per-field merge.** Push sends `{id, baseSeq, hlc, payload}`. If the server row's `seq ≠ baseSeq`, the server rejects that item and returns the current row. The client decrypts it and merges field by field, keeping the higher HLC per field from an `_fieldHlc` map stored *inside* the payload, then re-pushes. Per-record LWW alone would lose concurrent edits to different fields, for example notes edited on desktop while reps are edited on the phone. A per-field server would rule out E2E. |
| **Deletes** | Tombstones (`deleted=1`, payload NULL, HLC kept). Delete wins over an older-HLC edit, and an edit with a newer HLC resurrects the record. **Compaction:** purge tombstones older than 90 days. The server records `min_valid_seq`, and a client whose cursor is older gets `410 Gone`, which triggers a full resync (re-download, then re-push local rows that were never acknowledged). |
| **Batching** | Push ≤500 changes or ≤1 MB per request (the D1 row limit is 2 MB). Pull pages of 500. The initial sync of a year of data (~5k records) takes about 10 requests. |
| **Idempotency** | Each push carries `batchId` (UUID). The server keeps `(user_id, batchId)` for 7 days and replays the stored response. Re-applying the same `(id, hlc)` is a no-op anyway. The client outbox (a Dexie table) is cleared only after it receives an acknowledgement. |
| **Schema migrations** | Every payload has `v`. The client migrates on read (lazy upcast) and writes back at the newest `v`. It **preserves unknown fields** so an older client doesn't wipe a newer client's data. The server returns `426` + `minClientVersion` when the protocol breaks, and the PWA prompts a service-worker update. The server never migrates payloads, which is required under E2E. |
| **Multi-tab** | One sync leader chosen by `navigator.locks.request('sync', {ifAvailable:true})`. Web Locks and `BroadcastChannel` both shipped in Safari 15.4 (MDN BCD). Followers post "dirty" over BroadcastChannel. Whether Dexie `liveQuery` refreshes UI across tabs is **unverified** for our setup; confirm in a spike. |
| **iOS PWA constraints** | `SyncManager`/Background Sync is **not implemented in WebKit** ([bug 182565](https://bugs.webkit.org/show_bug.cgi?id=182565)), and there is no periodic sync. Sync triggers: app start, `visibilitychange→visible`, `focus`, `online`, 2 s debounce after a local write, and every 60 s while visible. Flush with `fetch(..., {keepalive:true})` on `pagehide`. Call `navigator.storage.persist()` (Safari 15.2+). WebKit grants it heuristically, e.g. to Home Screen web apps ([WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)), and Home Screen apps are exempt from Safari's 7-day eviction of script-writable storage. **Prompt users to install to the Home Screen and to turn on sync** as their backup. |
| **Real-time "poke"** | Not needed for one user on a few devices. Later option: SSE or a Durable Object WebSocket that just says "pull now". |

## 3. Free hosting (as of 2026-12-06)

| Provider | What it gives us free | Persistence | Card | Fit |
|---|---|---|---|---|
| **Cloudflare Workers + static assets + D1** | Workers: 100k req/day, **10 ms CPU/req**, 128 MB. Assets: 20k files ≤25 MiB each ([limits](https://developers.cloudflare.com/workers/platform/limits/)). D1: 5M rows read/day, 100k rows written/day, 5 GB total, **500 MB per DB**, 10 DBs, 7-day Time Travel ([D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [pricing](https://developers.cloudflare.com/d1/platform/pricing/)). SQLite-backed Durable Objects are also free (5 GB, 1 GB per DO). | Durable, managed | No | **Best** |
| Cloudflare Pages | Static hosting with unlimited bandwidth; Workers static assets now covers the same need | — | No | OK for static only |
| GitHub Pages | 1 GB, ~100 GB/mo soft limit; static; not for SaaS, and "shouldn't be used for sensitive transactions like sending passwords" ([docs](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)) | — | No | Mirror/demo only |
| Netlify | Accounts created since 2025-09-04 are on credit plans: Free = 300 credits/mo, hard cap | Functions only | No | Static fallback |
| Vercel Hobby | Free; **personal, non-commercial use only** (fair-use terms) | — | No | Avoid |
| Deno Deploy | ~1M req/mo, KV 1 GiB **(unverified)** | Deno KV | No? | Possible alternative |
| Fly.io | No free tier for new accounts; small trial credit | Volumes | Yes | Avoid |
| Render | Free web service sleeps after 15 min, **no persistent disk**. Free Postgres: 1 GB, expires after 30 days, no backups ([docs](https://render.com/docs/free)) | Ephemeral | No | Avoid for SQLite |
| Koyeb | One instance (512 MB, 0.1 vCPU), **no volumes**, scales to zero | Ephemeral | Yes (**unverified**) | Avoid |
| Railway | $0 plan with $5 usage/mo, sleeps when idle, 0.5 GB volume ([plans](https://docs.railway.com/pricing/plans)) | Small volume | No | Dev only |
| Oracle Cloud Always Free | Arm VM (up to 4 OCPU / 24 GB historically); idle instances get reclaimed **(unverified)** | Real disk | **Yes** | Self-host option for power users |
| PocketHost | No free tier any more (~$9.99/instance/mo, **unverified**) | — | Yes | n/a |
| Supabase Free | 2 projects, 500 MB, pauses after 7 days idle, no backups | Postgres | No | Not needed |
| Turso Free | ~5 GB, 500M reads/mo, 10M writes/mo **(unverified, JS-rendered page)** | libSQL | No | Alternative DB if we leave D1 |

**Free-tier capacity estimate** (assumptions to validate):
- Requests: ~40 sync calls per active user per day → **~2,500 DAU** under 100k req/day.
- Writes: ~30 records/day × ~2 rows each with indexes → **~1,500 DAU** under 100k D1 rows written/day.
- Storage: ~1–5 MB per user-year in a single 500 MB DB → 100–500 user-years. Shard by user across the 10 DBs, or use a Durable Object per user, before that limit.

**CPU risk.** 10 ms CPU rules out server-side Argon2id/bcrypt. workerd also caps PBKDF2 iterations (`checkPbkdfLimits`; a cap of 100k is from a secondary source). Our auth design (§4) avoids slow hashing on the server.

**Recommendation:**
- **Hosted:** one Worker on our own domain serving PWA assets + `/api/*` (Hono) + D1.
- **Self-hosted:** the same Hono app on `@hono/node-server` + `better-sqlite3`/`node:sqlite` in Docker, backed up by Litestream.
- Keep the data layer behind a small repository interface so the D1 and SQLite drivers are swappable.
- Workers Paid ($5/mo) is the scaling path. That conflicts with the "no paid" rule, so it needs user approval.

## 4. Auth options

| Option | Free? | iOS Home Screen PWA | Privacy | Verdict |
|---|---|---|---|---|
| Email + password | Needs email for resets. Resend: 3,000/mo, 100/day; Brevo: 300/day with branding (both secondary sources, no card). Cloudflare Email on Free sends only to verified addresses. | Yes | Collects PII; deliverability work | Later, optional |
| **Username + password + recovery kit** | Yes, no third party | Yes | Minimal PII | **MVP** |
| Passkeys / WebAuthn ([SimpleWebAuthn](https://simplewebauthn.dev/) MIT, server 14.1.0) | Yes | WebAuthn iOS 13.3+, passkeys iOS 16; works in Home Screen apps (secondary sources; **test on device**). PRF with iCloud Keychain on iOS 18+ (secondary). | Excellent | **v1.1** add-on |
| Magic links | Needs email | Clunky: the link opens Safari, not the standalone app | PII | No |
| OAuth (Google/GitHub) | Free | Redirect flow in standalone mode is awkward | Third-party tracking | No |
| Sign in with Apple | **Needs the $99/yr Apple Developer Program** | — | Good | No (paid) |

**Login flow** (client-side KDF, as in Bitwarden):
1. `POST /auth/prelogin {username}` → `{salt, kdfParams}`. For unknown usernames, return a deterministic fake salt `HMAC(pepper, username)` so the endpoint can't be used to enumerate accounts.
2. The client computes `master = Argon2id(password, salt)` in a Web Worker, then derives `authKey = HKDF(master, "auth")` and `kek = HKDF(master, "enc")`.
3. The server stores `HMAC-SHA256(pepper, authKey)` and compares in constant time. A fast hash is safe here because `authKey` is high-entropy. An attacker with a DB dump must still run Argon2id per guess, and also needs the pepper, which lives in Worker secrets.

**Password policy** follows [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html): minimum 15 characters when it is the only factor (we accept passphrases), allow ≥64, no composition rules, check against a breached/common list. The common list ships with the client; we don't call HIBP, to avoid a third-party call.

**Sessions:**
- Same origin (the Worker serves both PWA and API), so use a cookie `__Host-sid` that is `HttpOnly; Secure; SameSite=Strict; Path=/`.
- The token is 256 random bits, stored SHA-256-hashed with device name, created and last-used time.
- 60-day sliding expiry. Devices can be listed and revoked, and a password change revokes all sessions.
- Avoid tokens in localStorage, which XSS can read. A Bearer token is only for the self-host case where the API is on a different origin.

**CSRF:** SameSite=Strict + Hono's [`csrf()` middleware](https://hono.dev/docs/middleware/builtin/csrf) (checks `Origin`/`Sec-Fetch-Site`) + JSON-only bodies.

**Rate limiting:**
- Per IP and per username on `/auth/*`: e.g. 10/min, then exponential backoff, with a lockout notice that is not permanent.
- On Workers, use the Rate Limiting binding or a WAF rule (whether these are available on the free plan is **unverified**). Fallback: counters in D1 or a Durable Object.
- On Node: `hono-rate-limiter`.

## 5. End-to-end encryption feasibility

**Models to copy:**

| System | Design |
|---|---|
| Bitwarden ([whitepaper](https://bitwarden.com/help/bitwarden-security-white-paper/), [KDFs](https://bitwarden.com/help/kdf-algorithms/)) | Master key from PBKDF2-SHA256 600k or Argon2id (defaults 32 MiB, t=6, p=4; Argon2id is the default for accounts created after 2026). Master password hash = PBKDF2(masterKey, password, 1) sent to the server, which re-hashes it (100k more iterations). The master key is HKDF-stretched to unwrap a random user symmetric key. |
| Standard Notes ([protocol 004](https://github.com/standardnotes/app/blob/main/packages/snjs/specification.md)) | Argon2id root key → random items keys → XChaCha20-Poly1305 per item |
| Actual Budget | Optional E2E with a separate password. Data is unrecoverable if the password is lost and no local copy exists. |

**KDF choice:**
- WebCrypto has PBKDF2 but **no Argon2 in Safari**; the WICG "modern algorithms" proposal is not shipped. Argon2id therefore means WASM: [hash-wasm](https://github.com/Daninet/hash-wasm) (MIT, tree-shakeable) or [libsodium](https://doc.libsodium.org/password_hashing/default_phf) (ISC).
- OWASP minimums ([Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)): Argon2id m=19 MiB, t=2, p=1; PBKDF2-HMAC-SHA256 ≥600,000.

**Local benchmark** (Node 26.14, i7-1355U, single thread, hash-wasm 4.13.0):

| KDF and parameters | Time |
|---|---|
| Argon2id 19 MiB / t2 | 36 ms |
| Argon2id 32 MiB / t6 / p4 | 142 ms |
| Argon2id 64 MiB / t3 | 148 ms |
| PBKDF2 600k | 81 ms |

An iPhone is probably 1.5–3× slower **(unverified)**. **Proposed: Argon2id 64 MiB, t=3, p=1** (~0.3–0.5 s on a phone), stored per user in `kdfParams` so it can be upgraded later. Fallback: PBKDF2 600k if WASM memory is a problem on older iPhones.

**Key hierarchy:**
- `DEK` = random 256-bit AES-GCM key. It is never sent in plaintext.
- `wrappedDEK_pw = AES-GCM(kek, DEK)`.
- `wrappedDEK_recovery = AES-GCM(HKDF(recoveryKey), DEK)`, where `recoveryKey` is 128+ random bits shown as a printable / QR "recovery kit".
- Later, `wrappedDEK_passkey` via the WebAuthn PRF extension (iOS 18+).
- Each record is `AES-256-GCM(DEK, iv=random 96-bit, aad=userId|table|id|v)`. The AAD stops the server from swapping ciphertexts between records.
- With random IVs and a few thousand records per year, we stay far below the per-key limit NIST SP 800-38D sets for random 96-bit IVs (2³² messages).
- On each device the DEK is imported as a **non-extractable** CryptoKey and kept in IndexedDB, so XSS can use it but cannot steal it.

**Account flows:**
- **Password change:** derive a new KEK, re-wrap the DEK, and rotate the auth hash and salt. No record is re-encrypted.
- **Forgotten password:** recovery key → unwrap DEK → set a new password.
- **Both lost:** a still-signed-in device can set a new password because it holds the DEK. Otherwise cloud data is lost (the account can be reset, which wipes it). The local copy on any device remains readable.
- **Key compromise:** rotate the DEK and re-encrypt everything. That takes seconds at our volumes.

**Metadata the server still sees:**
- Username, IPs, and device/session timestamps.
- Table names, record counts, sizes and write times. These reveal, for example, when you work out or log meals. We can reduce this by padding and by using one generic table name.
- Record IDs: UUIDv7 leaks creation time, so prefer v4 under E2E.
- **Not** visible: foods, weights, notes, body measurements.

**Risks:**
- Permanent data loss. Mitigations: a mandatory recovery-kit step, plus periodic "verify your recovery key" and encrypted export.
- No server-side features over user data, such as analytics or server push based on content. Keep all features client-side; they are anyway, since we are local-first.
- XSS can read decrypted data in the page, so CSP (§6) is part of the E2E design.
- The server ships the JS, so a malicious deploy could exfiltrate keys. This is inherent to web E2E, and Bitwarden and Standard Notes web vaults share it. Mitigations: open source, reproducible builds, and SRI later.

**Default or optional:**
- **Recommend E2E ON by default for synced accounts.** The data is health data, and the extra cost is only client CPU at login.
- It also turns a server breach (the MyFitnessPal 2018 scenario) into a leak of usernames and ciphertext only.
- Offer no "off" switch at first. That keeps a single code path and avoids the Actual-style two-password experience.

## 6. Security baseline

- **OWASP [ASVS 5.0.0](https://github.com/OWASP/ASVS)** (2025-05-30): target **Level 2** for these chapters:

| Area | What we must do |
|---|---|
| Authentication | Password policy, brute-force limits, credential storage |
| Session management | Rotate session on login, revoke, idle/absolute timeouts |
| Authorization | Every query scoped by `user_id` from the session, never from the request body (prevents IDOR) |
| Validation | Zod schemas on every API body, size limits |
| Cryptography | Only WebCrypto AES-GCM/HKDF + vetted Argon2; no custom primitives |
| Security logging | Auth events with no payloads or PII; no request-body logging |
| Configuration | Security headers, dependency audit (`npm audit`, Renovate/Dependabot) |

- **CSP / headers** (served by the Worker):
  - CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`.
  - `wasm-unsafe-eval` is needed for Argon2/SQLite WASM and is supported in Safari 16+ **(verify)**.
  - Also send `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a restrictive `Permissions-Policy` (allow `camera=(self)` for barcode scanning).
  - No third-party scripts, analytics or fonts from CDNs.
- **Secrets:** pepper and any keys go in `wrangler secret` / Docker secrets. `.dev.vars` and `.env` are gitignored. Commit only an `.env.example`.
- **Backups:**
  - D1 [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) gives 7 days on Free (30 on Paid).
  - Add a weekly cron-triggered export to R2 or to an admin download. R2's free tier is 10 GB **(unverified)**. The backups are ciphertext.
  - Self-host: [Litestream](https://litestream.io/) (Apache-2.0, v0.5.19, 2026-12-02) streaming to S3-compatible storage or a local disk.
  - Because the data is local-first, every device is also a partial backup.
- **GDPR-style rights:**
  - **Export:** client-side decrypt → JSON (full fidelity) + CSV (diary, workouts, weights). It also works offline and without an account.
  - **Delete account:** hard-delete all rows, tombstones, sessions and wrapped keys immediately. Time Travel copies age out within 7 days; document that in the privacy policy.
  - **Minimise data:** no email, no analytics, and IP addresses are not stored beyond rate-limit windows.

## 7. Recommendation

```mermaid
flowchart LR
  subgraph Device["iPhone / desktop PWA"]
    UI[React UI] --> DX[(Dexie / IndexedDB)]
    DX --> OB[Outbox + sync leader<br/>Web Locks]
    OB --> CR[Crypto worker<br/>Argon2id, AES-GCM]
  end
  CR -- "HTTPS, __Host- cookie, ciphertext" --> W
  subgraph CF["Cloudflare Worker (same origin)"]
    W[Hono API /api/*] --> D1[(D1 SQLite)]
    W --> AS[Static PWA assets]
  end
  W -. "self-host: Node + SQLite + Litestream" .- SH[(Docker)]
```

**The concrete stack:**

| Layer | Choice |
|---|---|
| Client storage | Dexie 4 |
| Sync | Custom protocol of ~1–2k lines: outbox, push CAS, pull by `seq`, HLC per-field merge |
| Key derivation | Argon2id via hash-wasm in a Web Worker |
| Record encryption | WebCrypto AES-GCM |
| Server | Hono with a storage adapter (D1 / better-sqlite3) |
| Hosting | One Cloudflare Worker + D1 on the free plan, on a custom domain |
| Self-hosting | Docker image + Litestream |
| Auth | Username + password + recovery kit; passkeys + PRF later |
| E2E | On by default |

**Top risks and mitigations:**

| Risk | Mitigation |
|---|---|
| Custom sync bugs (lost or duplicated writes) | Small protocol and a pure merge function. Property-based tests (fast-check) over random multi-device histories. Idempotent pushes. Server CAS. Keep a client "unsynced" indicator. |
| Users lose their password and recovery key | Mandatory recovery-kit step at signup; local data still readable; encrypted export; clear warnings. |
| Free-tier limits (100k writes/day, 500 MB/DB, 10 ms CPU) | Client-side KDF; batch writes; few indexes; shard users across D1 DBs or move to a DO per user; monitor via the dashboard; Workers Paid needs user approval. |
| iOS evicts storage or offers no background sync | `persist()`, Home Screen install prompt, sync on open/visibility, show "last synced" time. |
| Argon2id too slow or memory-hungry on old iPhones | Measure in a spike; per-user `kdfParams`; fall back to PBKDF2 600k. |
| Vendor lock-in to Cloudflare | Hono + an adapter keeps Node/SQLite parity, and CI runs tests against both drivers. |
| XSS or a malicious build defeats E2E | Strict CSP, no third-party JS, non-extractable keys, dependency pinning and audit. |

## Open questions
1. **E2E default:** on by default with no opt-out (recommended), or optional?
2. **Identifier:** username-only (recommended) or an optional email for account recovery? Email means picking a free provider and collecting PII.
3. **Record IDs under E2E:** UUIDv4 (hides creation time) or UUIDv7 (better index locality)?
4. **Domain:** we need a custom domain for the same-origin Worker and `__Host-` cookies. The `*.workers.dev` URL works for testing. Does the user own or want one? A domain costs money.
5. **Cloudflare account:** creating it and deploying require the user's login and approval (AGENTS.md safety rules).
6. **Tombstone retention:** is 90 days acceptable? Devices offline longer would do a full resync.
7. **Minimum iOS version:** 16.4 (passkeys, `wasm-unsafe-eval`, push) is proposed. PRF unlock needs iOS 18.
8. **Spikes needed:**
   - Argon2id timing and memory on a real iPhone.
   - Passkeys and PRF inside an installed Home Screen app.
   - Dexie `liveQuery` across tabs.
   - D1 batch/transaction semantics for `seq` allocation.
9. **D1 layout:** one shared D1 database (simple, recommended for MVP) or a SQLite Durable Object per user (isolation, 1 GB each, no 500 MB/DB ceiling)?
10. **Scaling:** if usage outgrows the free tier, is the $5/mo Workers Paid plan acceptable, or must we cap sign-ups?
