# ADR-0003: Local-first data (Dexie) and a custom sync protocol

- Status: Accepted (2026-12-06)
- Inputs: `docs/research/sync-backend.md` §1–2, §7 (R6)

## Context
- People log sets in gym basements with no signal and meals on planes, so the app must work fully offline.
- Data has to sync between an iPhone and desktops.
- The server must not be able to read user data (ADR-0005). That means no server-side merging or querying of payloads.
- Hosting must be free and open-source-friendly: D1/SQLite, with no Postgres.
- The data belongs to one user and is almost append-only: sets and diary entries are written once and rarely edited.
- No packaged sync engine meets every constraint (R6 §1).

## Decision
1. **Dexie 4 over IndexedDB is the record of truth on each device.**
   - The UI reads through `liveQuery` / `useLiveQuery` and never calls the network to get user data.
   - The app is fully usable with **no account** (local-only mode).
   - Turning sync on later uploads everything.
2. **Every synced record has the same envelope:**

   | Field | Meaning |
   |---|---|
   | `id` | UUIDv4 from `crypto.randomUUID()` |
   | `v` | Payload schema version (integer) |
   | `fieldHlc` | `Record<fieldName, HLC>` |
   | `hlc` | The highest value in `fieldHlc` |
   | `deleted` | Boolean, merged like any other field |
   | `updatedAt` | ms; for display only, never used for ordering |

   Domain fields sit next to the envelope fields. Use v4, not v7, because v7 leaks creation time (R6 §5).
3. **Only user-authored records are synced.**
   - Synced: diary entries, custom foods, recipes, saved meals, water, body metrics, targets, settings, workouts, sets, routines, programs, custom exercises. The final list goes in `docs/ARCHITECTURE.md`.
   - **Never synced** (each device recomputes or re-downloads): derived data (PRs, strength-score history, TDEE estimates, aggregates), caches (remote food lookups, bundled database indexes) and sync bookkeeping.
4. **Prefer append-only event records.** Water is one record per log tap, and each weigh-in is its own record. True singletons (`settings`, `targets`) use fixed well-known ids defined in the schema, so two devices converge on one record instead of creating two.
5. **HLC:**
   - String form: `<13-digit ms>-<4-hex counter>-<16-hex nodeId>`. Compare lexicographically.
   - `nodeId` is random per install.
   - A device ignores (and logs) any remote HLC more than 24 h ahead of its own clock, and advances its clock when it receives one.
   - HLCs decide merges only. They are **never** used as cursors.
6. **Outbox.** Each local write marks `(table, id)` in an `outbox` table inside the same Dexie transaction. A push reads the row's *current* state, so several edits collapse into one change. An outbox entry is removed only after the server acknowledges it.
7. **Server ordering.** The server gives every accepted change a per-user, monotonic `seq`.
   - Gaps are allowed; values never go back.
   - Pull: `since=<seq>`, in pages of 500.
   - Push: per-record compare-and-swap on `baseSeq`, where `0` means "new record".
   - On a CAS miss, the server returns the current row. The client merges it with the pure function `merge(local, remote)` and re-pushes.
   - `merge` works field by field: the higher `fieldHlc[f]` wins. The nodeId inside the HLC breaks ties, so the order is total.
8. **Deletes.** A tombstone is a record with `deleted: true` and minimal fields.
   - An edit with a newer HLC resurrects the record. A newer delete wins over older edits.
   - The server purges tombstones after **90 days** and records `min_valid_seq`. A client whose cursor is older than that gets `410 Gone`, does a full resync, then re-pushes its unacknowledged local rows.
9. **Idempotency.** Each push has a `batchId`. The server keeps `(user, batchId) → response` for 7 days. Re-applying the same `(id, hlc)` does nothing.
10. **Schema evolution.**
    - Payloads carry `v`. Clients upcast lazily on read and write back at the newest `v`.
    - Clients **preserve unknown fields**, so an older client never deletes data written by a newer one.
    - The server answers `426` with `minClientVersion` when the *protocol* breaks. The PWA then prompts for an update.
    - The server never migrates payloads.
11. **Multi-tab.** Each device has one sync leader, chosen with `navigator.locks.request('sync', {ifAvailable: true})`. The other tabs signal "dirty" over `BroadcastChannel`.
12. **Sync triggers.** iOS has no Background Sync, so the app syncs on:
    - app start, `visibilitychange→visible`, `focus` and `online`;
    - 2 s after a local write (debounced);
    - every 60 s while visible;
    - `pagehide`, using `fetch(…, {keepalive: true})`.

    It also calls `navigator.storage.persist()` and prompts the user to install to the Home Screen and turn on sync. The UI always shows sync state and the last-synced time.
13. **Local data is not encrypted by the app.** We rely on OS device encryption, because encrypting locally would block indexed queries. Payloads are encrypted before they leave the device (ADR-0005). The **table name travels inside the ciphertext**, so the server only sees `(userId, id, seq, deleted, size, received-at)`.

## Consequences
- We own about 1–2k lines of sync code, so it must be the most heavily tested part of the codebase.
- No server-side features can run over user data. That is acceptable, because every feature is client-side.
- Derived data costs some CPU on each device and saves sync volume and conflicts.
- Concurrent edits to *different* fields of the same record both survive. For concurrent edits to the *same* field, the last writer by HLC wins.

## Alternatives
- **Evolu** (MIT, E2E, HLC/LWW): the **fallback** if the custom protocol slips.
- **Dexie Cloud:** its server is closed source.
- **RxDB:** safe encryption and good storage are paid.
- **PowerSync, Electric, Zero, Supabase:** need Postgres, have no E2E, and Zero has no offline writes.
- **Automerge/Yjs:** document CRDTs are too much for a record store, and history grows without bound.
- **PocketBase:** not local-first.

## Verification
| Owner | Check |
|---|---|
| B1/B4 | Property-based tests with fast-check. Random edit, delete and offline histories on N simulated devices against an in-memory server must (a) converge to the same state, (b) lose no acknowledged write, and (c) stay unchanged when batches are replayed. |
| B4 | Spike: Dexie `liveQuery` refreshes across tabs. |
| B3 | Spike: D1 `batch()` is atomic, and each statement's `meta.changes` is reported (see ADR-0004). |
| Q1 | E2E test: offline logging on WebKit (iPhone viewport), then reconnect, then a second context sees the data. |

## Amendments

### 2026-12-06 — Sync triggers and cadence (§12, lines 57–62; A1x)
- **§12 Sync triggers:** The sync leader runs on start-up, a debounced local write (2 s), `online`,
  `visibilitychange` → `visible`, every **5 minutes** while visible (replacing 60 s and dropping separate `focus`),
  sign-in and manual `"Sync now"`. On leaving the page (`pagehide` and `visibilitychange` → `hidden`), it makes a
  best-effort push (`keepalive` resend of a `pendingBatch` ≤ 60 KiB, or one immediate push round on
  `visibilitychange` → `hidden` when no `pendingBatch` exists and the outbox has rows) (`docs/ARCHITECTURE.md` §7.1
  and §7.5; `docs/notes/A1v.md` issue 14.1; `docs/CHECKPOINTS.md` 06:54; `docs/task-specs/B4b.md` deliverable 3 and
  follow-up 7). See also ADR-0007 for earlier amendments to §5, §8 and §11.
