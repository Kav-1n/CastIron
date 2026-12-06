# Task R6 — Sync, backend hosting, auth & privacy research

Read `AGENTS.md`, then `docs/task-specs/_research-common.md`, and follow both exactly.
You share the coordinator's worktree: do NOT commit/stash/reset/switch branches. Edit only:
`docs/research/sync-backend.md` (deliverable) and `docs/notes/R6.md` (note).

## Context & constraints (hard)
- App: fitness + nutrition tracker, **local-first** (must work fully offline on iPhone and desktop), data synced
  between a user's devices. Likely a PWA (React/TypeScript, IndexedDB) — see `docs/research/platform.md` if it exists.
- **Free and open-source only**; must be self-hostable; ideally also deployable to a free hosted tier. No paid APIs.
- Privacy is a top-3 priority (MyFitnessPal had a 150M-account breach in 2018). Health data is sensitive.
- Single-user data (no multi-user collaboration needed), a few thousand records per user per year
  (food entries, sets, weights), plus a large read-only food/exercise reference DB that is NOT user data.
- Coordinator's current lean (validate or challenge with evidence): Dexie.js on the client + a small custom sync
  protocol (per-record last-writer-wins with hybrid logical clocks, push/pull with server cursors, tombstones) over
  HTTPS to a Hono (TypeScript) server on SQLite, deployable both as Node/Docker and on Cloudflare Workers + D1;
  optional end-to-end encryption of record payloads.

## Required sections (after the Executive summary)
1. **Local-first sync options** compared: custom (Dexie + HTTP push/pull), Dexie Cloud, RxDB (+ which plugins are
   free vs premium), PowerSync (license!), ElectricSQL, Zero (Rocicorp), Replicache, Triplit, Jazz, Evolu, InstantDB,
   Automerge / Yjs, PocketBase realtime, Supabase. Criteria table: license (exact SPDX), self-hostable, free hosted
   tier, offline on iOS Safari, maturity/activity (last release date, stars), bundle size, conflict model,
   E2E-encryption compatible, complexity for a small team. Recommendation with reasoning.
2. **Sync protocol design notes** for the recommended approach: record identity (UUIDv7/ULID), HLC timestamps,
   per-field vs per-record LWW, deletes/tombstones and compaction, server cursors, batching, idempotency, schema
   migrations across app versions, clock skew, multi-tab coordination in browsers (Web Locks / BroadcastChannel),
   iOS PWA constraints (no Background Sync → sync on open/focus/visibility). Cite prior art (e.g. Linear, Figma,
   Actual Budget's CRDT sync, WatermelonDB sync protocol, RxDB replication protocol).
3. **Free hosting** for the sync API + static PWA, with current (2026) limits and data persistence: Cloudflare
   Workers/Pages/D1 (requests/day, D1 storage & row reads/writes), GitHub Pages, Netlify, Vercel (hobby terms),
   Deno Deploy, Fly.io, Render, Koyeb, Railway, Oracle Cloud Always Free, PocketHost, Supabase free (pause policy),
   Turso. Table + recommendation. Note which need a credit card.
4. **Auth options** without paid services: email/password (needs email delivery for resets → free options?),
   username + password + recovery codes, passkeys/WebAuthn (support in iOS Home Screen web apps; SimpleWebAuthn),
   magic links, OAuth (Sign in with Apple requires paid dev account?). Session handling (httpOnly cookies vs
   tokens for a PWA on a different origin), CSRF, rate limiting. Recommendation.
5. **End-to-end encryption feasibility** — zero-knowledge model like Bitwarden/Standard Notes: key derivation
   (PBKDF2 in WebCrypto vs Argon2id via WASM — performance on iPhone), wrapping a random data key, AES-GCM per
   record, recovery keys, password change, what metadata stays visible to the server, risks (lost password = lost
   data), and whether E2E should be default or optional for this app. Cite authoritative guidance (OWASP, NIST SP
   800-63B, libsodium/age docs, Bitwarden security whitepaper).
6. **Security baseline** for the backend: OWASP ASVS items most relevant, CSP for the PWA, secrets handling,
   backups (Litestream for SQLite? D1 time travel), GDPR-style data export/delete.
7. **Recommendation** — concrete architecture with the top risks and mitigations.
8. `## Open questions`.
