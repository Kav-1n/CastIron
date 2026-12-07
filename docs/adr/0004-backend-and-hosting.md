# ADR-0004: Backend — Hono on one Cloudflare Worker + D1; Node + SQLite for self-hosting

- Status: Accepted (2026-12-06)
- Inputs: `docs/research/sync-backend.md` (R6) §3, §6–7; `docs/research/data-and-libs.md` (R7) §5; ADR-0003,
  ADR-0005; [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) (checked 2026-12-06)

## Context
- The server stores only opaque ciphertext rows (ADR-0003/0005). It authenticates, orders, stores and serves.
  It never merges or queries payloads.
- Hosting must be free with no card. Cloudflare Workers Free gives:
  - Workers: 100k requests/day, **10 ms CPU per request**.
  - D1: 100k rows written/day, 5M rows read/day, 500 MB per database, 7-day Time Travel; **50 queries per
    invocation**, where a `db.batch()` counts as **one** query; 100 bound parameters per statement; 2 MB per value;
    100 KB per statement.
  - Static asset requests are served without running the Worker.
- Self-hosting must also work: one Node process + one SQLite file. There's no Docker on the dev machine (K3), so plain
  Node is the tested path.

## Decision
1. **One Hono 4 app** in `apps/server`, with two thin entry points sharing the same routes and middleware:
   - `src/worker.ts`: Cloudflare Workers with a D1 binding and **Workers Static Assets** for the PWA build
     (`apps/web/dist`) and data bundles. Config:
     - `run_worker_first = ["/api/*"]`
     - `not_found_handling = "single-page-application"`
   - `src/node.ts`: `@hono/node-server` + `node:sqlite` (`DatabaseSync`), serving the same static directory. If
     `node:sqlite` falls short, use `better-sqlite3` 13 (N-API prebuilds work on Node 26).
2. **Storage is a tiny async adapter, not an ORM:**
   ```ts
   interface Db {
     all<T>(sql: string, params?: unknown[]): Promise<T[]>;
     first<T>(sql: string, params?: unknown[]): Promise<T | null>;
     run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
     batch(stmts: { sql: string; params?: unknown[] }[]): Promise<{ changes: number; rows: unknown[] }[]>;
   }
   ```
   - D1: `batch` uses `db.batch()`, which is atomic.
   - Node: `batch` runs inside `BEGIN IMMEDIATE … COMMIT`.
   - All SQL lives in `src/db/queries.ts` and uses positional `?` parameters. Only SQL that runs on both D1 and
     current SQLite is allowed (upsert, `RETURNING`, JSON1 functions).
   - One shared conformance test suite runs against both adapters. D1 is tested through Miniflare/`wrangler dev`
     locally.
3. **Migrations:** numbered files `apps/server/migrations/NNNN_name.sql`.
   - Workers: applied with `wrangler d1 migrations apply`.
   - Node: applied by our own runner at startup. It records applied migrations in the same `d1_migrations` table
     format, so a database can move between the two.
   - Migrations are forward-only.
4. **Push uses SQL-level CAS (ADR-0003 §7)**, so correctness never depends on a read-then-write race:
   1. Validate the body with Zod. Limits: ≤ 200 changes, ≤ 1 MiB body, each ciphertext ≤ 64 KiB.
   2. Run **one `batch`** with these statements in order:
      - `UPDATE users SET seq = seq + :n WHERE id = :uid`
      - one conditional upsert per change, using
        `seq = (SELECT seq FROM users WHERE id=:uid) - :k`. It applies only when the stored seq still equals
        `baseSeq` (or the row is absent and `baseSeq = 0`).
      - an `INSERT` into `push_batches` that records the per-change outcome for idempotency
   3. Per-statement `changes` (0 or 1) tells which changes applied. Unapplied changes are conflicts. A follow-up read
      returns their current rows for the client to merge.
   - Seq gaps from conflicts are allowed.
   - Batches are serialized (D1 has a single writer; Node uses `BEGIN IMMEDIATE`), so every seq in a committed batch
     is greater than every seq committed before it. That is the property pull relies on.
5. **Pull:** `SELECT id, seq, deleted, blob FROM records WHERE user_id=? AND seq>? ORDER BY seq LIMIT 501`. The 501st
   row only sets `hasMore`. Return `410` if `since < min_valid_seq`.
6. **Quotas, sized for the free tier:**

   | Limit | Value |
   |---|---|
   | Sign-ups | Capped by `MAX_USERS` (default 500). We cap rather than pay |
   | Storage per user | Soft quota 50 MiB, recomputed by the daily job |
   | Request rate | Per-user limit on `/api/sync/*` (e.g. 120/min) |

   **Progress photos are not synced** in the MVP: they stay on the device and in exports.
7. **Daily scheduled job** (Workers Cron Trigger; `setInterval` on Node):
   - purge tombstones older than 90 days and advance `min_valid_seq`;
   - delete `push_batches` older than 7 days, expired sessions and stale rate-limit rows;
   - recompute storage usage.
8. **Headers and caching:**
   - Hono middleware sets security headers on `/api/*` (list in ADR-0005). Static assets get them from a `_headers`
     file; B3 verifies Workers Static Assets honours it, or else switches to `run_worker_first` for HTML.
   - Hashed assets: `Cache-Control: public, max-age=31536000, immutable`.
   - `index.html`, `sw.js` and `manifest.webmanifest`: `no-cache`.
   - Data bundles are content-hashed or versioned by directory (ADR-0006).
9. **Secrets and config:**
   - `PEPPER` and `WRAP_KEY` (32 random bytes each, base64) are set with `wrangler secret put`, or in a gitignored env
     file on Node. `.dev.vars.example` documents them.
   - `MAX_USERS`, `ALLOW_SIGNUP`, `ENVIRONMENT=development|production`.
10. **Local development needs no Cloudflare login:** `wrangler dev` (local D1 via Miniflare) or `npm run dev:node`.
    The Vite dev server proxies `/api` to it. **Deploying** needs the user's Cloudflare login and explicit OK.
11. **Backups:**
    - Workers: D1 Time Travel (7 days on Free) plus a documented `wrangler d1 export` command.
    - Node: a nightly `VACUUM INTO 'backup-YYYYMMDD.sqlite'` keeping the last 7, with Litestream documented as
      optional.
    - Backups contain only ciphertext. Every device is also a full local copy.
12. **Later (task B9, after the core): rest-timer Web Push.**
    - Endpoints `POST /api/timers` and `DELETE /api/timers/:id`.
    - Workers fire them with a SQLite-backed Durable Object alarm; Node uses a timer table + `setTimeout`.
    - The VAPID keys are server secrets. The push payload is a fixed generic "Rest over" message, so the server learns
      no training data beyond the timer time.

## Consequences
- Workers and Node share all code. The only differences are the entry file, the `Db` adapter and static-file
  serving.
- No ORM keeps the CAS SQL explicit and reviewable. We write our own ~10 migrations.
- One D1 database (500 MB) holds about 100–500 user-years (R6 §3). Before that limit we shard users across
  databases or move to a Durable Object per user. That would be a new ADR.

## Alternatives
- **Drizzle ORM:** its `node:sqlite` driver exists only in 1.0 RC, and an ORM adds little over ~6 tables.
- **Durable Object per user:** better isolation and no 500 MB ceiling, but more moving parts. Revisit at scale.
- **Turso/libSQL, Deno Deploy, Supabase, PocketBase, Fly/Render/Railway:** limits, sleep, cost or no E2E fit (R6 §3).
- **Server FTS over branded foods in D1:** importing ~450k rows breaks the 100k writes/day budget. ADR-0006 uses
  static shards instead.

## Verification
| Owner | Check |
|---|---|
| B3 | Spike: D1 `batch()` is atomic and reports per-statement `meta.changes` for the conditional upsert (0/1). Same on Node. |
| B3 | Adapter conformance + protocol tests run on both drivers, including concurrent pushes from two simulated devices. |
| B3 | `wrangler dev` runs with no login; `_headers` applied on static assets (or fallback chosen). |
| B3 | CPU budget: a 200-change push and a 500-row pull each stay well under 10 ms of CPU locally. Record the timing method. |
| Q2 | Security review of every route: authorization by session `user_id` only, Zod on every body, limits enforced. |

## Amendments

### 2026-12-06 — Static routing, pull bounds, secret encoding, dev script and Node backups (A1x)
- **§1 Worker config and SPA routing (lines 23–24):** `apps/server/wrangler.jsonc:29-30` sets
  `"not_found_handling": "none"` and `"run_worker_first": ["/api", "/api/*"]`. Existing static files are served by
  Workers Static Assets with `apps/web/public/_headers`; asset misses run the Worker, which shares
  `apps/server/src/spa.ts` with the Node entry so navigations outside `/api`, `/data` and `/assets` get the SPA shell
  while missing shards or hashed chunks return plain `no-store` `404` (`docs/notes/B3.md` fix rounds 2–3, commit
  `317e82d`).
- **§5 Pull bounds (line 60):** Pull (`apps/server/src/sync/pull.ts:25-42,104-112`) is bounded by both
  `LIMITS.pullLimit` (`500` rows, probing `501` metadata rows before joining blobs) and `LIMITS.pullPageBytes`
  (`2,097,152` bytes of blob text, always returning at least 1 row when any match), not `LIMIT 501` over blobs alone.
  Full resync passes `mode=full` on every page; `since > users.seq` returns `410` (`reason: 'cursorAhead'`), and on
  the final page `nextSeq = max(lastSeq ?? since, users.seq)` (`docs/notes/B3.md` F1 and F5).
- **§9 Secret encoding (line 82):** `PEPPER` and `WRAP_KEY` are 32 random bytes encoded as **unpadded base64url** (43
  characters), validated at startup (`apps/server/src/config.ts:45-57`), not padded standard base64.
- **§10 Local dev script (line 85):** `npm run dev:node` is renamed to `npm run dev:server` (`package.json:20`), and
  `npm run dev` (`package.json:18`) starts Vite and `dev:server` together.
- **§11 Backups (lines 87–91):** Node backups are automated by B3b (coordinator decision, 2026-12-06;
  `docs/task-specs/B3b.md` decisions 2–12, commit `0150ea3`, and `docs/notes/B3b.md` once B3b merges): a nightly
  `VACUUM INTO` copy in `BACKUP_DIR` (default: a `backups` folder next to the database file), keeping `BACKUP_KEEP`
  copies (default `7`; `0` turns backups off), run off the main thread, plus `npm run backup -w @castiron/server`.
  Litestream stays optional. Copies are named `castiron-YYYYMMDD.sqlite` by UTC date (replacing line 89's
  `backup-YYYYMMDD.sqlite`). Line 91 (`"Backups contain only ciphertext"`) is wrong: a database copy also holds
  plaintext `users.username` and `sessions.device_name` (`apps/server/migrations/0001_init.sql:8,39`), auth hashes and
  server-wrapped keys, so the operator must keep the backup folder private (`docs/task-specs/B3b.md` decisions 5 and
  11).
