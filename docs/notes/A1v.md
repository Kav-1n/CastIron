VERDICT: FIX NEEDED

## Summary

Reviewed `docs/ARCHITECTURE.md` (1,298 lines) against ADRs 0001–0007, `docs/PRD.md`, `docs/research/{sync-backend,platform,data-and-libs,science}.md`, `packages/core/src/schema/common.ts`, `packages/core/src/units/units.ts`, the merged B0 scaffold, and the wave-1/wave-2 task specs. Also empirically tested the §9.3 SQL and middleware assumptions in memory against the repo's installed `node:sqlite` (Node 26.14.0 / SQLite 3.54.1), local `workerd` D1 (`wrangler@4.171.0` `getPlatformProxy({ persist: false })`), and `hono@4.13.23`.

Found **14 issues**: **6 blockers**, **6 major**, **2 minor**. All 6 blockers affect running wave-1 tasks (`B1`, `B1b`, `B3`).

## Affects wave 1

- **B1** (`packages/core/src/{schema,sync}`): **#4** (blocker), **#5** (blocker), **#6** (blocker), **#7** (major), **#8** (major — `G_PER_OZ` / snapshot unit note)
- **B1b** (`packages/core/src/{nutrition,training,body,text}`): **#6** (blocker), **#7** (major), **#8** (major)
- **B2** (`tools/data`, `catalog.ts`, `gtin.ts`, `normalize.ts`): **#8** (major), **#13** (minor)
- **B3** (`apps/server`, `protocol.ts`, `username.ts`): **#1** (blocker), **#2** (blocker), **#3** (blocker), **#9** (major), **#10** (major), **#13** (minor)
- **D1** (`docs/design/`): **#7** (major — per-muscle freshness reset UI on `/progress/volume`, settings section slugs, `target.sets` display)

_(Wave 2/3 tasks affected: **U1** → #12; **B4a** → #6, #7, #12, #13, #14; **B4b** → #3, #10, #11, #14; **B5–B8** → #7, #8, #12, #13, #14.)_

---

## Issues (most severe first; wave-1 issues first within each tier)

### 1. §9.3 Push SQL fails on `node:sqlite` (`:name` params), diverges between `node:sqlite` and D1 on `push_batches.result`, and has a `dek_gen` race with account reset
- **Severity:** blocker (affects **B3**)
- **Location:** §9.3, lines 850–892 (and §9.2, line 825)
- **Evidence:**
  1. **Named parameters (`:u`, `:meta`, `:n`, …) throw on `node:sqlite` and are unsupported by D1:** ADR-0004 §2 (line 38) and `apps/server/src/db/types.ts` define `Statement { sql: string; params?: unknown[] }`, bound positionally via `prepared.bind(...params)` (`d1.ts` line 29) and `prepared.all(...params)` (`node-sqlite.ts` line 34). Cloudflare D1 documents support only for anonymous `?` and ordered `?NNN` placeholders, not `:name` ([Cloudflare D1 Prepared Statements](https://developers.cloudflare.com/d1/sql-api/prepared-statements/)). Tested on Node 26.14 (`node:sqlite`, SQLite 3.54.1): `db.prepare('SELECT :u AS a, :n AS b, :u AS c').get('u1', 3)` throws `ERR_SQLITE_ERROR: column index out of range`. Ordered parameters (`?1`, `?2`, …) allow parameter reuse and run identically on both `node:sqlite` and `workerd` D1.
  2. **Driver divergence in `push_batches.result` (`applied` serialized as a string on `node:sqlite` vs an array on `workerd` D1):** §9.2 line 825 specifies `-- JSON {hi, n, applied: [[id, seq], ...]}`. Tested empirically on both drivers: in SQLite 3.54.1 (`node:sqlite`), the scalar subquery `(SELECT json_group_array(json_array(r.id, r.seq)) FROM records r ...)` strips SQLite's internal JSON subtype across the subquery boundary, so `json_object(...)` double-escapes `applied` as a **JSON string** (`{"hi":13,"n":3.0,"applied":"[[\"A\",11],[\"C\",13]]"}`), whereas `workerd` D1's older SQLite build emits a **JSON array** (`{"hi":13,"n":3.0,"applied":[["A",11],["C",13]]}`). Wrapping the scalar subquery in `json((SELECT ...))` and casting `n` with `CAST(?4 AS INTEGER)` produces byte-identical `{"hi":13,"n":3,"applied":[["A",11],["C",13]]}` (and `"applied":[]` when all changes conflict) on both `node:sqlite` and `workerd` D1.
  3. **TOCTOU race between step 2 (`dekGen` check) and concurrent `POST /api/account/reset`:** Step 2 (line 847) checks `users.dek_gen` *before* `db.batch()`. If another device runs `/api/account/reset` (§9.5: wipes `records`, increments `dek_gen` to 2, sets `min_valid_seq`) before `db.batch()` acquires the write lock, `S0`, `S1..Sn`, and `Last` filter only `WHERE id = :u`. Any new record (`baseSeq = 0`) in the stale `dekGen = 1` push is inserted into the freshly reset `dekGen = 2` account above `min_valid_seq`, poisoning `bytes_used` and landing in `foreign` on every `dekGen = 2` device. Guarding `S0`, `S1..Sn`, and `Last` with `dek_gen = ?` makes `stale_key` atomic inside the batch.
- **Proposed replacement text** (replace §9.3 lines 850–892):
  ````markdown
  **One `db.batch()`** (a single transaction; it counts as one D1 query). All statements use ordered positional
  parameters (`?1`, `?2`, …) so they run identically on `node:sqlite` and D1. `meta` is a JSON array string of
  `[id, baseSeq, size]`, one per change, and `n` (`1 ≤ n ≤ 200`) is the change count:

  ```sql
  -- S0: params [n, metaJson, userId, now, dekGen]
  -- Reserve n sequence numbers and account for the bytes of the changes that will apply
  UPDATE users SET
    seq = seq + ?1,
    bytes_used = bytes_used + COALESCE((
      SELECT SUM(json_extract(c.value, '$[2]') - COALESCE(r.size, 0))
      FROM json_each(?2) c
      LEFT JOIN records r ON r.user_id = ?3 AND r.id = json_extract(c.value, '$[0]')
      WHERE (json_extract(c.value, '$[1]') = 0 AND r.id IS NULL)
         OR (json_extract(c.value, '$[1]') > 0 AND r.seq = json_extract(c.value, '$[1]'))
    ), 0),
    updated_at = ?4
  WHERE id = ?3 AND dek_gen = ?5
  RETURNING seq;

  -- S1..Sn: params [userId, id, k, deletedInt, blob, size, now, baseSeq, dekGen]
  -- Change i (0-based) gets seq = hi - k with k = n - 1 - i; applies only if baseSeq and dekGen still match
  INSERT INTO records (user_id, id, seq, deleted, blob, size, updated_at)
  SELECT ?1, ?2, (SELECT seq FROM users WHERE id = ?1) - ?3, ?4, ?5, ?6, ?7
  WHERE (?8 = 0 OR EXISTS (SELECT 1 FROM records WHERE user_id = ?1 AND id = ?2 AND seq = ?8))
    AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND dek_gen = ?9)
  ON CONFLICT (user_id, id) DO UPDATE SET
    seq = excluded.seq, deleted = excluded.deleted, blob = excluded.blob,
    size = excluded.size, updated_at = excluded.updated_at
  WHERE records.seq = ?8;

  -- Last: params [userId, batchId, requestHash, n, now, dekGen]
  -- Record the outcome for idempotent replays (`json(...)` preserves the array subtype across the subquery on SQLite 3.54+)
  INSERT INTO push_batches (user_id, batch_id, request_hash, result, created_at)
  SELECT ?1, ?2, ?3,
    json_object('hi', u.seq, 'n', CAST(?4 AS INTEGER), 'applied',
      json((SELECT json_group_array(json_array(r.id, r.seq)) FROM records r
       WHERE r.user_id = ?1 AND r.seq > u.seq - ?4 AND r.seq <= u.seq))),
    ?5
  FROM users u WHERE u.id = ?1 AND u.dek_gen = ?6;
  ```

  **After the batch:** if `S0` updated 0 rows (`changes === 0`), a concurrent reset or deletion happened: re-read the
  user row and return 409 `stale_key` (if `dek_gen` changed) or 401 `unauthorized` (if the user was deleted). Otherwise,
  changes listed in `applied` are `ok` with their seq. The rest are conflicts: read their current rows with
  `SELECT id, seq, deleted, blob FROM records WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))`; a missing
  row is `current: null`. Skipped seqs leave gaps, which are harmless. If the final `push_batches` insert hits its
  primary key (the same batch arrived twice at once), the whole batch rolls back and the server answers as a replay
  (step 1). A change with `baseSeq = 0` for an existing record never applies, because no row has seq 0.
  ````

---

### 2. §9.1 specifies Hono's `csrf()`, which skips `application/json` requests completely (plus E2E dynamic `ORIGIN` and `smoke.spec.ts` 426 vs 404)
- **Severity:** blocker (affects **B3**)
- **Location:** §9.1, lines 766–768 (and §13, line 1127)
- **Evidence:**
  1. Verified in `node_modules/hono/dist/middleware/csrf/index.js` (`hono@4.13.23`, lines 11 and 97; [Hono CSRF docs](https://hono.dev/docs/middleware/builtin/csrf)): `hono/csrf` checks `isCsrfContentTypeRe = /^\b(application\/x-www-form-urlencoded|multipart\/form-data|text\/(?:plain|ping))\b/i` and **does nothing** when `Content-Type` is `application/json`. Because §9.1 step 2 enforces `Content-Type: application/json` on requests with a body, `hono/csrf` never inspects `Origin` or `Sec-Fetch-Site` on any JSON `POST` or `DELETE` request, so cross-origin/bad-origin JSON requests never get `403 forbidden` (§8.1 line 714), failing B3's required Origin/CSRF rejection test (`B3.md` line 130). Even on bodyless `POST /api/auth/logout` (where `Content-Type` defaults to `"text/plain"` inside `hono/csrf`), `hono/csrf` throws plain-text `Response("Forbidden", { status: 403 })` instead of `{error: {code: 'forbidden', message}}`.
  2. **Two B0 integration traps for B3's `npm run ci`:**
     - `playwright.config.ts` (lines 15–19) computes a per-worktree dynamic port (`const PORT = e2ePort(); const baseURL = 'http://localhost:' + PORT`), not a fixed port `4310`. When B3 adds `ORIGIN` to `playwright.config.ts` `webServer.env`, it must pass `ORIGIN: baseURL` (not `'http://localhost:4310'`).
     - `e2e/smoke.spec.ts` line 83 runs `expect((await request.get('/api/does-not-exist')).status()).toBe(404)` with no `X-Castiron-Protocol` header. Once §9.1's protocol gate runs first on `/api/*`, that request returns `426` unless `smoke.spec.ts` line 83 sends the protocol headers (note `B3.md` line 161 currently restricts B3 to *"the health assertions only"* in `smoke.spec.ts` — expand B3's allowance to line 83 as well).
- **Proposed replacement text** (replace §9.1 step 3, lines 766–768):
  ```markdown
  3. For `/api/*`, in order: protocol gate (§8.1, skipped for health) → body limit 1 MiB and `Content-Type:
     application/json` on requests with a body (`Content-Length > 0` or `Transfer-Encoding` present) → custom
     Origin/Fetch-Metadata middleware on every non-`GET`/`HEAD`/`OPTIONS` request regardless of `Content-Type` (allow
     when `Origin === ORIGIN`, or when `Origin` is absent and `Sec-Fetch-Site === 'same-origin'`; otherwise return 403
     `forbidden` — do **not** use `hono/csrf`, which skips `application/json`) → session loader → rate limits → route
     handler with Zod validation.
  ```

---

### 3. `GET /api/sync/pull` `nextSeq` and `/api/account/reset` `min_valid_seq` cause an infinite `410 Gone` full-resync loop
- **Severity:** blocker (affects **B3**, and **B4b**)
- **Location:** §8.2 lines 744 and 748, §9.4 lines 895–899, §9.5 lines 902–904 (also contradicts ADR-0005 §4 line 81)
- **Evidence:**
  1. **Infinite `410` loop after tombstone purge (§9.7):** Suppose a user has live records at `seq = 10, 20` and a deleted record at `seq = 50`. After 90 days, the daily job (§9.7 line 922) purges the tombstone at `seq = 50` and raises `users.min_valid_seq` to `50`. Now a new device signs in (or an existing device receives `410` and runs §7.4's **Full resync** from `cursor = 0`). `GET /api/sync/pull?since=0` passes `0 < since < min_valid_seq` (§9.4 line 895) and returns records `10` and `20`, `hasMore: false`, and `nextSeq: 20` (§8.2 line 748: *"`nextSeq` is the last returned seq, or `since` when empty"*). The client sets `cursor = 20` (§7.2 line 637). On the very next sync trigger, the client calls `GET /api/sync/pull?since=20`. Because `0 < 20 < 50` (`min_valid_seq`), the server returns **`410 Gone`**, triggering *another* full resync from `0` → `cursor = 20` → `410 Gone` on every sync run forever until a new record is pushed.
  2. **Contradiction & invariant inversion on `/api/account/reset`:** ADR-0005 §4 (line 81) says `min_valid_seq = seq` (buggy: a device already at `cursor = seq` has `since == min_valid_seq`, so `since < min_valid_seq` is false and it never gets `410`), whereas ARCH §8.2 (line 744) and §9.5 (line 903) say `min_valid_seq = seq + 1` without advancing `users.seq` (leaving `users.seq < users.min_valid_seq`). Advancing **both** (`SET seq = seq + 1, min_valid_seq = seq + 1` — in SQLite, all `SET` expressions evaluate against the pre-update row, so both become `old_seq + 1`) invalidates every pre-reset cursor `1..old_seq` while keeping `users.seq == users.min_valid_seq`.
  3. Reading `users (seq, min_valid_seq)` and the `records` page inside **one `db.batch()`** in `pull` gives a single consistent snapshot (still 1 D1 query) and lets `pull` return `nextSeq = Math.max(since, users.seq)` whenever `hasMore` is `false`.
- **Proposed replacement text:**
  - In **§8.2** (lines 744 and 748):
    ```markdown
    | `POST /api/account/reset` | session | `{confirm: 'RESET <username>', salt, kdf, authKey, wrappedDekPw, recoveryAuthKey, wrappedDekRec}` (all new material) → `{dekGen}`. Wipes records, sets `seq = seq + 1` and `min_valid_seq = seq + 1` (both become `old_seq + 1`, amending ADR-0005 §4), increments `dek_gen`, revokes the other sessions (§9.5) |
    ```
    ```markdown
    | `GET /api/sync/pull?since=<seq>` | session | → `{changes: [{id, seq, deleted, blob}], nextSeq, hasMore}`. At most 500 rows and 2 MiB of blob text per page, but always at least one row if any exist. `nextSeq` is the last returned row's `seq` when `hasMore` is true, and `max(since, users.seq)` when `hasMore` is false |
    ```
  - In **§9.4** (replace lines 895–897):
    ```markdown
    - In one `db.batch()` (consistent snapshot, 1 D1 query), run `SELECT seq, min_valid_seq FROM users WHERE id = ?1`
      and `SELECT id, seq, deleted, blob FROM records WHERE user_id = ?1 AND seq > ?2 ORDER BY seq LIMIT 501`.
    - If `0 < since < users.min_valid_seq`, return 410 with `minValidSeq`. A pull from 0 is always valid.
    - Return rows until 500 rows or 2 MiB of blob text (always at least one row if any exist); `hasMore` is true if any
      fetched row was held back. Set `nextSeq` to the last returned row's `seq` when `hasMore` is true, otherwise
      `Math.max(since, users.seq)` so a full resync from 0 advances the cursor past `min_valid_seq`.
    ```
  - In **§9.5** (lines 902–903): replace `min_valid_seq = seq + 1` with `seq = seq + 1, min_valid_seq = seq + 1`.

---

### 4. `stamp()` violates `merge(a, stamp(a, …)) = stamp(a, …)` when clocks step back, can overflow 13-digit HLCs, and over-stamps additive defaults
- **Severity:** blocker (affects **B1**)
- **Location:** §4.3 lines 327–331, §4.5 lines 349–359, §4.6 lines 366–370, §4.7 lines 373–374
- **Evidence:**
  1. **Algebraic counterexample to `merge(a, stamp(a, …)) = stamp(a, …)`:** §4.6 (line 370) and §14 (line 1147) require B1 to prove `merge(a, stamp(a, …)) = stamp(a, …)` with `fast-check`, including clocks that go backwards. Suppose `a.updatedAt = 2000` (from NTP adjustment or a peer 1 s ahead) and local `now = 1000`. §4.5 step 5 (line 359) sets `s.updatedAt = now = 1000`, while §4.6 step 3 (line 366) sets `merge(a, s).updatedAt = max(2000, 1000) = 2000 ≠ 1000 = s.updatedAt`. `fast-check` will fail immediately, and in §7.2/§7.3 `merged !== s` causes spurious outbox re-queues. Fix: `updatedAt = prev ? Math.max(now, prev.updatedAt) : now`.
  2. **13-digit HLC ceiling overflow:** `common.ts` line 135 defines `HLC_RE = /^\d{13}-[0-9a-f]{4}-[0-9a-f]{16}$/`. When `fast-check` shrinks/tests valid boundary HLCs (`9999999999999-ffff-…`) or `now > 9_999_999_999_999`, `tick` or `succ` carries `ms + 1` to `10000000000000` (14 digits), breaking both `HLC_RE` (aborting §5.2 writes) and lexicographic ordering (`"1000..." < "9999..."`). Fix: cap/validate `ms ≤ MAX_HLC_MS` (`9_999_999_999_999`, year 2286) in `tick`/`succ`, throwing a typed `HlcOverflowError` if `(MAX_HLC_MS, 0xffff)` carries, and bound `ms < MAX_HLC_MS` in `testing/arbitraries.ts`.
  3. **Additive-field default clobbering (§4.7 + §4.5):** §4.7 (line 373) states additive fields use `applyDefaults(table, record)` on read without bumping `v`. When an older v1.0 record in Dexie lacks `newField` (`undefined`) and the UI saves an edit to an unrelated field (`{ ...applyDefaults(prev), note: 'x' }`, where `newField` has its default `null`), comparing `next` against raw `prev` sees `undefined !== null` and stamps `fieldHlc.newField = t`. That fresh HLC on an untouched default will overwrite a real value set earlier (`t_earlier < t`) on another offline device. Comparing `next` against `applyDefaults(table, prev)` (while keeping `prev.fieldHlc` unchanged) leaves untouched defaults unstamped so any explicit remote HLC wins in `merge`.
- **Proposed replacement text:**
  - In **§4.3** (after line 331):
    ```markdown
    `MAX_HLC_MS` is `9_999_999_999_999` (the largest 13-digit millisecond value, year 2286). `tick` clamps `now` to
    `[0, MAX_HLC_MS]`; if `tick` or `succ` carries past `(MAX_HLC_MS, 0xffff)`, throw `HlcOverflowError`. Test
    arbitraries generate `ms` below `MAX_HLC_MS` so `succ` always has room.
    ```
  - In **§4.5** (replace steps 2 and 5, lines 352–359):
    ```markdown
    2. Let `base = prev ? applyDefaults(table, prev) : null`. Every merge unit whose canonical value differs from `base`
       (every unit when `prev` is null) gets `fieldHlc[unit] = max(t, succ(prev.fieldHlc[unit], nodeId))`; a missing
       previous HLC gives `t`. Unchanged units keep `prev.fieldHlc[unit]` (if any). This **causal stamp** guarantees a
       local edit beats the value it replaced, even when that value carries a future-dated HLC (ADR-0007), while
       untouched additive defaults stay unstamped.
    ...
    5. `hlc = max(fieldHlc)`, `updatedAt = prev ? Math.max(now, prev.updatedAt) : now`, `v` = the table's current
       version.
    ```

---

### 5. Missing `WRITE_GROUPS` and cross-unit `superRefine` rule allow `merge(a, b)` to construct Zod-invalid records
- **Severity:** blocker (affects **B1**)
- **Location:** §4.4 lines 338–347, §4.9 lines 441, 448, 467, 488
- **Evidence:**
  `merge(a, b)` (§4.6) selects each merge unit independently, and Pull (§7.2 step 3) Zod-parses the merged result (quarantining invalid records into `foreign`). Any cross-field `superRefine` invariant (`B1.md` line 54) that spans **two different merge units** can be violated by merging two valid records:
  - **`bodyMetrics`** (§4.9 line 441): `kind` (`weight|bodyFat|waist|…`) and `measure` (`kg|lb|percent|cm|in`) are separate merge units in §4.4. Merging `kind: 'weight'` from `a` with `measure: { value: 80, unit: 'cm' }` from `b` produces an invalid `weight`-in-`cm` record.
  - **`exercisePrefs`** (§4.9 line 488): `progressionPaused` and `pausedReason` (`pain|manual|null`) are separate units; toggling pause states across offline devices can merge to `progressionPaused: true, pausedReason: null` or `false` with `'pain'`.
  - **`workouts`** (§4.9 line 467): `routineId`, `programId`, and `programDayIndex` belong to one logical origin; splitting them can merge `programId: null` with a non-null `programDayIndex`.
  - **`targets`** (§4.9 line 448): `mode` and `manual` are separate units; switching `mode` to `'off'` and back to `'manual'` on Device 1 (leaving `manual` unchanged at `hlc = 100`) while Device 2 cleared `manual: null` at `hlc = 200` merges to `mode: 'manual', manual: null`.
- **Proposed replacement text** (replace the `WRITE_GROUPS` table and add the invariant in §4.4, lines 338–347):
  ```markdown
  - `WRITE_GROUPS` in `core/schema/groups.ts` bind fields that must change together. **Rule:** a table schema may never
    enforce a cross-field `superRefine` across two different merge units, because per-unit `merge` can take one unit
    from each side. (In `targets`, `manual: null` with `mode: 'manual'` is valid in the schema and treated by the UI/math
    as "manual targets not yet entered", or else bind `mode` and `manual`.)

  | Table | Group | Fields |
  |---|---|---|
  | `diaryEntries` | `placement` | `day`, `loggedAt`, `sectionId` |
  | `diaryEntries` | `nutrition` | `foodKey`, `source`, `name`, `brand`, `qty`, `unit`, `portionLabel`, `per`, `resolvedQty`, `portions`, `totals` |
  | `waterLogs` | `placement` | `day`, `loggedAt` |
  | `bodyMetrics` | `placement` | `day`, `loggedAt` |
  | `bodyMetrics` | `measurement` | `kind`, `measure` |
  | `workouts` | `placement` | `day`, `startedAt` |
  | `workouts` | `lifecycle` | `status`, `endedAt` |
  | `workouts` | `source` | `routineId`, `programId`, `programDayIndex` |
  | `exercisePrefs` | `pause` | `progressionPaused`, `pausedReason` |
  ```

---

### 6. §2.1 import rules block `core/text` from importing `core/schema/common.ts` (breaking `B1` + `B1b` merge) and omit allowed external packages and the `lib/log.ts` sink rule
- **Severity:** blocker (affects **B1**, **B1b**, and **B4a**)
- **Location:** §2.1 lines 115–135, §17 lines 1205–1206
- **Evidence:**
  1. **`B1` + `B1b` wave-1 lint collision:** `B1b.md` line 45 tells B1b: *"Read `packages/core/src/schema/common.ts` and `packages/core/src/units/units.ts`. Use them; don't duplicate them."* `core/text/quick-add.ts` needs `Nutrients`, `NAME_MAX`, and `normalizeText` from `core/schema/common.ts`. Meanwhile `B1.md` line 96 instructs B1 to enforce §2.1 in `eslint.config.js`, where line 122 states `core/text | zod, core/units` (forbidding `core/schema`). Merging `B1` and `B1b` will fail `npm run lint`.
  2. **`lib/log.ts` vs `db/` (§2.1 line 124 vs §17 line 1205):** §17 says `lib/log.ts` *"writes to the `diagnostics` ring (500 rows)"* (a Dexie store in `db/`), while §2.1 line 124 allows `web/lib` to import only `core/*` (and `db/` imports `lib/`). Fix in ARCH §17 (matching `B4a.md` line 82): `lib/log.ts` pushes to a registered sink (`setLogSink`) wired by `db/diagnostics.ts` at startup.
  3. **External packages in §2.1 web rows (lines 124–130):** Read literally ("`only`"), lines 127–129 forbid `dexie` in `web/sync` (contradicting line 134), `minisearch`/`hash-wasm`/`barcode-detector`/`zxing-wasm`/`comlink` in `web/workers`, `react`/`@tanstack/react-router`/`lucide-react`/`date-fns`/`comlink`/`fflate` in `web/features/*`, and type-only `app/contributions.ts` imports (`U1.md` line 50).
- **Proposed replacement text** (replace §2.1 lines 115–135 and §17 line 1205):
  ```markdown
  ### 2.1 Import rules
  Enforced with ESLint `no-restricted-imports` overrides: B1 adds the core rules and B4a adds the web rules. For
  `apps/web`, the table constrains **internal** workspace/folder imports (installed npm packages other than `dexie` are
  allowed where needed; only `db/` and `sync/` may import `dexie`).

  | Module | May import |
  |---|---|
  | `core/units` | nothing |
  | `core/schema` | `zod`, `core/units` |
  | `core/sync` | `zod`, `core/schema`, `core/units` |
  | `core/nutrition`, `core/training`, `core/body` | `zod`, `core/schema`, `core/units` |
  | `core/text` | `zod`, `core/schema/common.ts`, `core/units` |
  | `web/lib` | `core/*` |
  | `web/ui` | `lib`, `core/*` (`react-aria-components`, `lucide-react`, `uplot`) |
  | `web/db` | `lib`, `core/*`, `dexie`, `dexie-react-hooks` |
  | `web/sync` | `db`, `lib`, `core/*`, `dexie`, `comlink` |
  | `web/workers` | `lib`, `core/*`, `db/read/*`, `db/keys.ts` (never the write path; plus worker libs `minisearch`, `hash-wasm`, `barcode-detector`, `zxing-wasm`, `comlink`) |
  | `web/features/<a>` | `ui`, `db`, `lib`, `core/*`, `sync/index.ts`, another feature's `index.ts`, and `import type` from `app/contributions.ts` only |
  | `web/app` | anything in `apps/web/src` |
  | `apps/server` | `hono`, `@hono/node-server`, `zod`, `@castiron/core/sync` (`protocol` only), `@castiron/core/text` (`username` only) |
  | `tools/data` | `zod`, `@castiron/core/schema` (`catalog`, `common`), `@castiron/core/nutrition` (`gtin`), `@castiron/core/text` (`normalize`), `@castiron/core/units` |
  ```
  And in **§17** (line 1205):
  ```markdown
  - `lib/log.ts` exports `log(level, area, code, data?)` and `setLogSink(fn)`. `db/diagnostics.ts` registers the Dexie
    ring sink (500 rows) at boot so `lib/` never imports `db/`; in development it also logs to the console.
  ```

---

### 7. Missing fields and ambiguous shapes in §4.9 & §6 block PRD Must/Should stories (`PR-3`, `TG-7`, `TR-3`, `TR-2`)
- **Severity:** major (affects **B1**, **B1b**, **D1**, and **B4a**, **B6**, **B7**)
- **Location:** §4.9 lines 443–483, §6 lines 602–606
- **Evidence:**
  1. **No storage for `PR-3` (Must) per-muscle freshness reset:** PRD `PR-3` (line 216) and `science.md` §11 (line 470) require *"a muscle-map heatmap of volume and estimated freshness (labelled estimate; reset per muscle)"*. Neither `settings.training` (§4.9 line 458), `exercisePrefs` (keyed by `exerciseId`, not `Muscle`), nor `meta` (§5.1 line 533) stores per-muscle reset timestamps, and `weeklyVolume` (§6 line 606) omits `settings` from its inputs (needed for both `weekStart` and freshness resets).
  2. **Missing `goal` on `checkIns` for `TG-7` (Should):** PRD `TG-7` (line 167) and `B1b.md` (line 73) require suggesting a maintenance break *"after 12 weeks of continuous deficit"*. `targets.goal` holds only the current goal, and `checkIns` (§4.9 lines 443–446) has no `goal` field, leaving history buried in untyped `inputs`.
  3. **Ambiguous `workouts.exercises[].target.sets` (§4.9 line 469):** Written as `target: {sets, suggestion: ...}` without stating whether `sets` is `number` or the planned set array. Because §4.9 line 474 states *"untouched planned sets are never stored"* in `sets`, `target.sets` must be the array of planned set prescriptions (same item type as `routines.exercises[].sets`, up to 20) so `TR-3` can render untouched planned warm-up/working/drop rows offline even if the routine is later edited.
  4. **Missing `distance` in `routines.exercises[].sets` (§4.9 lines 477–478):** `TrackingMode` has `distanceTime` and `sets` has `distance: Measure | null` (line 473), whereas `routines.exercises[].sets` lists `reps`, `load`, `rir`, `durationSec` without `distance: Measure | null`.
  5. **Incomplete `inputTables` in §6 Derived Data (lines 602, 605–606):** `exerciseStats` omits `bodyMetrics` and `customExercises` (bodyweight exercise e1RM uses trend weight and `bodyweightFraction`, PRD `TR-7`); `weeklyVolume` omits `settings` (`weekStart`, `muscleFreshnessResetAt`). Also `catalogFoods`/`catalogExercises` updates (§3.2) must bump `meta.tableVersions` (`catalogFoods`, `catalogExercises`) and appear in `strengthHistory`/`weeklyVolume`/`exerciseStats` inputs so catalog updates invalidate derived caches.
- **Proposed replacement text:**
  - In **§4.9**:
    - `checkIns` (line 443): add `goal` (`lose|maintain|gain|track`) next to `kind`.
    - `settings.training` (line 458): `{effort: rir|rpe|off, autoStartRest, wakeLock, haptics, sound, weekStart: 0|1, muscleFreshnessResetAt: Record<Muscle, EpochMs | null>}` (default all `null`, or `z.record(Muscle, EpochMs)`).
    - `workouts` (line 469): specify `target: {sets: PlannedSet[] (≤ 20, same item shape as routines.exercises[].sets), suggestion: {load: Measure|null, reps: number|null, reason: string}|null}`.
    - `routines` (lines 477–478): `sets` holds up to 20 of `{kind, reps: {min, max}|null, load: Measure|null, rir: number|null, durationSec: number|null, distance: Measure|null}`.
  - In **§6** (lines 602, 605–606):
    - `exerciseStats` inputs: `sets, workouts, bodyMetrics, customExercises, catalogExercises`
    - `strengthHistory` inputs: `sets, workouts, settings, bodyMetrics, exercisePrefs, catalogExercises`
    - `weeklyVolume` inputs: `sets, workouts, settings, customExercises, catalogExercises`

---

### 8. `CatalogFood` and `UpcFood` (§11.2–11.3) lack `common.ts` length/positivity bounds, and §4.8 / `units.ts` omit `G_PER_OZ` and `(unit, per.unit)` conversion rules
- **Severity:** major (affects **B2**, **B1b**, **B1**, and **B5**)
- **Location:** §4.8 lines 390–403, §11.2 lines 1024–1032, §11.3 lines 1045–1052
- **Evidence:**
  1. `NutritionSnapshot` in `packages/core/src/schema/common.ts` (lines 112, 314, 342–354) enforces `name: Name` (`≤ 200` chars), `brand: Name.nullable()` (`≤ 200` chars), `Portion.label` (`1..100` chars), `Portion.amount > 0`, and `portions.length ≤ 20`. USDA FDC descriptions, Branded `brand_owner`, and household serving strings occasionally exceed 200 / 100 chars, and Branded rows sometimes report `serving_size = 0`. In §11.2–11.3, `CatalogFood` and `UpcFood` use unbounded `string` and `servingSize: number | null`. Any catalog or UPC item exceeding those bounds passes `B2` validation and then **throws a Zod error in `db/write.ts` when a user logs it to `diaryEntries`**.
  2. `ServingUnit` in `common.ts` (line 304) includes `'oz'`, and `B1b.md` line 60 requires `totals.ts` to resolve `g/oz/ml/floz/serving/portion → per.unit`, yet `packages/core/src/units/units.ts` has no `G_PER_OZ` constant (`KG_PER_LB * 1000 / 16 = 28.349523125`) and §4.8 does not state which `ServingUnit` values are valid for each `BasisUnit`.
- **Proposed replacement text:**
  - In **§4.8** (after line 403):
    ```markdown
    Unit resolution into `per.unit`: when `per.unit` is `'g'`, allowed `unit` values are `'g'`, `'oz'`
    (`1 oz = 28.349523125 g = KG_PER_LB * 1000 / 16`), and `'portion'`; when `per.unit` is `'ml'`, `'ml'`, `'floz'`,
    and `'portion'`; when `per.unit` is `'serving'`, `'serving'` and `'portion'`. When `unit` is `'portion'`,
    `portionLabel` must match an entry in `portions`.
    ```
  - In **§11.2** (after line 1022) and **§11.3** (after line 1041):
    ```markdown
    - All strings are NFC-normalized, whitespace-trimmed, and clamped to `common.ts` bounds (`name` and `brand` ≤ 200
      chars via `Name`, `category` ≤ 100 chars, `portions` ≤ 20 items of `Portion` with `label` 1–100 chars and
      `amount > 0`, `household` 1–100 chars or null, `servingSize > 0` or null — non-positive serving sizes become
      `servingSize: null, servingUnit: null`) so every catalog and shard item can be copied into a `NutritionSnapshot`
      without failing validation.
    ```

---

### 9. `rate_limits` DDL (§9.2) cannot represent doubling lockouts + `Retry-After` (§9.6), and §8.2 / §9.3 / §9.6 leave auth-lockout enumeration and push-validation edge cases underspecified
- **Severity:** major (affects **B3**)
- **Location:** §8.2 lines 734–753, §9.2 lines 835–840, §9.3 lines 847–848, §9.6 lines 909–918
- **Evidence:**
  1. **`rate_limits` missing `blocked_until`:** §9.2 defines `rate_limits (key TEXT, window_start INTEGER, count INTEGER, PRIMARY KEY (key, window_start))`, and `B3.md` line 65 requires `0001_init.sql` *"exactly per §9.2"*. §9.6 (lines 913–914) requires `user:<hmac>` (10 failures / 15 min) plus `lock:<hmac>` where each lockout within 24 h doubles the wait (`15 min, 30 min, …` up to `24 h`), and §8.1 (line 723) requires `Retry-After` in seconds on `429`. Without a `blocked_until INTEGER NOT NULL DEFAULT 0` column on `rate_limits`, once the 15-minute `user:<hmac>` window rolls over, the server has nowhere clean (that survives §9.7's `window_start < now - 86_400_000` cleanup) to store when a 30-min..24-h lockout expires.
  2. **Username enumeration via lockout:** §9.6 must state explicitly that failed `login` and `recover/start` requests increment `user:<hmac>` / `lock:<hmac>` **even when the username does not exist** (keyed on `HMAC(PEPPER, normalizedUsername)`); locking out only existing rows would let 11 failed logins distinguish existing (`429`) from non-existent (`401`) accounts. Failed `authKey` checks on `/api/account/passphrase`, `/api/account/recovery-kit`, and `DELETE /api/account` should also count against `user:<hmac>`.
  3. **Push & wire validation edge cases (§8.2, §9.3):**
     - `changes` in `POST /api/sync/push` needs `1 ≤ changes.length ≤ 200` (`0` changes → `400 bad_request`; `> 200` → `413 payload_too_large`).
     - `deviceName` in `register`, `login`, and `recover/finish` needs a bound (`1..100` chars, NFC-normalized and trimmed).
     - §8.2 line 752 says *"its first bytes must be `0x01` and the account's `dekGen`, otherwise `stale_key`"*. A truncated blob (`< 33` decoded bytes = 1 version + 4 `dekGen` + 12 IV + 16 GCM tag), unknown version (`bytes[0] !== 0x01`), or header `dekGen !== body.dekGen` is a malformed request (`400 bad_request`); reserve `409 stale_key` for `body.dekGen !== user.dek_gen` so the client doesn't misdiagnose a bad payload as an account reset (§7.4 line 666).
     - §9.3 line 848 (*"If `bytes_used` already exceeds `QUOTA_BYTES` and the batch adds bytes, return 507"*): clarify that "adds bytes" means the net byte delta against existing `records` rows (`S0`'s `SUM(c.size - COALESCE(r.size, 0)) > 0`), queried before the batch only when `user.bytes_used >= QUOTA_BYTES`, so edits that shrink records still go through.
     - §9.2 line 824 (`request_hash`): since `B3` cannot import `B1`'s `canonical.ts` (§2.1), specify that `request_hash` is `SHA-256` of `JSON.stringify({ batchId, dekGen, changes: changes.map(({ id, baseSeq, deleted, blob }) => ({ id, baseSeq, deleted, blob })) })`.
- **Proposed replacement text:**
  - In **§9.2** (lines 835–840):
    ```sql
    CREATE TABLE rate_limits (
      key TEXT NOT NULL,                   -- e.g. 'ip:' || HMAC(PEPPER, ip); never a raw IP or username
      window_start INTEGER NOT NULL,
      count INTEGER NOT NULL,
      blocked_until INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (key, window_start)
    );
    ```
  - In **§8.2** (lines 751–753):
    ```markdown
    Push rules: `1 ≤ changes.length ≤ 200` (`0` is `bad_request`; `> 200` is `payload_too_large`), and ids must be
    unique within a batch. `deviceName` on auth routes is 1–100 characters (NFC, trimmed). A blob is 44–87,382
    base64url characters (33–65,536 decoded bytes; `> 65,536` is `payload_too_large`). Its first byte must be `0x01` and
    its uint32 BE `dekGen` must equal the request body's `dekGen` (otherwise `bad_request`); `body.dekGen` must equal
    the account's `dek_gen` (otherwise 409 `stale_key`).
    ```
  - In **§9.6** (lines 913–915):
    ```markdown
    - `user:<hmac>`: 10 failed logins, recovery-start attempts, or authenticated `authKey` checks (`passphrase`,
      `recovery-kit`, `DELETE /account`) per 15 min, keyed on `HMAC(PEPPER, normalizedUsername)` **whether or not the
      user row exists** (preventing enumeration). Each lockout within a 24 h `lock:<hmac>` window sets `blocked_until`
      to `now + 15 min × 2^(strikes - 1)` (capped at 24 h) and returns 429 with `Retry-After = ceil((blocked_until - now) / 1000)`.
    ```

---

### 10. `MIN_CLIENT_VERSION = '1.0.0'` (§9.8) vs root `package.json` `"version": "0.0.0"` (§15) rejects every web-app API call with `426 update_required`
- **Severity:** major (affects **B3**, and **B4b**)
- **Location:** §8.1 lines 704–706, §9.8 line 939, §15 lines 1166–1167
- **Evidence:**
  Root `package.json` (line 3) and `apps/web/package.json` (line 3) have `"version": "0.0.0"`, and `e2e/smoke.spec.ts` (line 90) asserts `/api/health` returns `version: '0.0.0'`. Per §15 (line 1166), Vite sets `__APP_VERSION__` from root `package.json`, so the client sends `X-Castiron-Client: 0.0.0`. Because `'0.0.0' < '1.0.0'`, §8.1's protocol gate returns `426 update_required` on every `/api/*` call from the app in dev and E2E.
- **Proposed replacement text** (in §9.8 line 939, or bump workspace `package.json` versions to `1.0.0` at merge):
  ```markdown
  | `MIN_CLIENT_VERSION` | `MIN_CLIENT_VERSION` constant in `core/sync/protocol.ts` (`0.0.0` while `package.json` is `0.0.0`, raised to `1.0.0` when `package.json` bumps to `1.0.0`) | Raised only by breaking schema or protocol changes (§4.7), never by an ordinary deploy. The variable can raise it, never lower it |
  ```

---

### 11. Uncleared `syncState.pendingBatch` across account transitions and 410 resync can inject User A's ciphertexts into User B's account; `recordSeq` can regress on replay
- **Severity:** major (affects **B4b**)
- **Location:** §5.3 lines 560–570, §7.3 lines 643–656, §7.4 lines 673–675
- **Evidence:**
  1. **Cross-account ciphertext injection & wiped-data resend:** Suppose User A (`dekGen = 1`) edits offline, builds `pendingBatch` (`dekGen = 1`, encrypted with User A's DEK), and the request fails on the network, leaving `pendingBatch` stored in `syncState`. User A chooses **"Sign out, keep data"** (§5.3 line 568), and User B (also `dekGen = 1`) signs in and chooses either **"Use the account's data"** (line 565: wipes synced stores and outbox, **not** `pendingBatch`, `recordSeq`, or `cursor`!) or **"Different user… Merge"** (line 567: clears `recordSeq` and `cursor`, **not** `pendingBatch`!). On the next sync run, Push step 1 (§7.3 line 643: *"If `syncState.pendingBatch` exists, resend it unchanged"*) pushes User A's `pendingBatch` into User B's account. Because both accounts have `dekGen = 1`, the server accepts User A's blobs; every device of User B then fails AES-GCM decryption (wrong DEK and wrong `userId` in AAD) and quarantines them in `foreign`. Similarly, in same-user **Merge** (line 562), an old `pendingBatch` can re-push local singletons/`checkIns` that Merge just dropped; and in **410 Full resync** (§7.4 line 673), `pendingBatch` holds stale `baseSeq`s and hard-deleted tombstones. §5.3 also omits a row for **"Reset account on this device"** (§9.5 line 904).
  2. **`recordSeq` regression on `pendingBatch` replay:** A sync run pulls first, then pushes (§7.1 line 621). If `pendingBatch` committed `id = X` at `seq = 11` before a dropped response, and another device subsequently updated `X` to `seq = 14`, Pull (§7.2) sets `recordSeq[X] = 14`; Push step 1 then replays `pendingBatch`, gets the cached `{id: X, status: 'ok', seq: 11}`, and §7.3 line 651 (`set recordSeq[id] = seq`) overwrites `recordSeq[X]` backwards from `14` to `11`.
- **Proposed replacement text:**
  - In **§5.3** (lines 560–570), add:
    ```markdown
    Every transition except "Sign in again as the same user with the same `dekGen`" clears `syncState.pendingBatch`.
    "Use the account's data" also clears `recordSeq` and `cursor`. "Merge" clears `pendingBatch` and drops outbox rows
    for replaced singletons and hard-deleted `checkIns`. **Reset account on this device:** clear `pendingBatch`,
    `recordSeq` and `cursor`, update `identity.dekGen`, enqueue every live record and tombstone younger than 90 days,
    and push.
    ```
  - In **§7.3** (lines 643, 647, and 651):
    ```markdown
    1. If `syncState.pendingBatch` exists and its `userId` and `dekGen` match `syncState.identity`, resend it unchanged
       (same `batchId`); otherwise drop it.
    2. ... persist `pendingBatch = {userId, batchId, dekGen, changes: [{id, baseSeq, deleted, blob, rev}]}` before sending.
    ...
    5. Apply the results in one transaction, then clear `pendingBatch` in it:
       - `ok`: set `recordSeq[id] = Math.max(recordSeq[id] ?? 0, seq)`; delete the outbox row if its `rev` still equals
         the pushed `rev`.
    ```
  - In **§7.4** (**Full resync**, line 673): prepend *"Clear `pendingBatch`, set the cursor to 0 and pull everything…"*.

---

### 12. Wave-2/3 parallel collisions & contract mismatches (`§6` `nutritionDaily`/`exerciseStats` shared across parallel `B5`/`B6`/`B7`, `§5.2` `putMerged` outbox rule, `fflate`, and `U1`/`B4a` drift)
- **Severity:** major (affects **U1**, **B4a**, **B4b**, **B5–B8**)
- **Location:** §2 line 91, §3.3 line 232, §5.2 lines 546–555, §5.5 line 587, §6 lines 600–606, §12 line 1093, §18 lines 1232–1238
- **Evidence:**
  1. **Wave-3 parallel data dependency (`B7` vs `B5` & `B6`):** §6 (lines 600 and 602) assigns `nutritionDaily` to owner `B5` (consumer `B7`) and `exerciseStats` to owner `B6` (consumer `B7`), while `B4a.md` line 64 tells `B4a` not to write §6 compute functions, and §18 runs `B5`, `B6`, and `B7` **in parallel** (`B7` does not depend on `B5` or `B6`). In `B7`'s worktree, neither `nutritionDaily` nor `exerciseStats` exists, so `B7` will either stall or duplicate them with conflicting cache shapes/versions. Because `B4a` already depends on `B1, B2, B1b` (`B4a.md` line 7), putting the shared `nutritionDaily` and `exerciseStats` derived helpers in `apps/web/src/db/` (`B4a`) decouples `B5`, `B6`, and `B7` completely.
  2. **`putMerged` outbox rule in §5.2 (lines 546–555):** §5.2 describes a single 5-step flow ending with *"5. If `syncState.identity` exists, upsert the outbox row: `rev` + 1"*. If `putMerged` unconditionally bumps `outbox.rev`, Pull (§7.2) and Push conflict resolution (§7.3 line 653, which requires *"rev is unchanged"* to clear the outbox) enter an infinite push loop, and importing the same export twice while signed in (§5.5 line 585: *"Importing the same file twice changes nothing"*) mutates `outbox` and `tableVersions`.
  3. **Uninstalled packages in §12 and §5.5:** `apps/web/package.json` lacks `workbox-expiration` (§12 line 1093 `ExpirationPlugin`; already authorized in `B4a.md` line 135 — mirror in ARCH §12) and lacks `fflate` (§5.5 line 587; authorize `B8` to add `fflate` or write a small uncompressed STORE ZIP writer since JPEG/WebP photos are already compressed).
  4. **ARCH vs `U1.md` / `B4a.md` alignment:** Update ARCH §2 (line 91) to include `targets` in `src/features/<area>/`, §3.3 (line 232) to note `U1` owns the `/settings` + `/settings/$section` host while features contribute sections, §10/§5.1 to note `B4b` owns `db/keys.ts`, and §18 (line 1233) to list `B1b` in `B4a`'s dependencies.
- **Proposed replacement text:**
  - In **§5.2** (after line 555):
    ```markdown
    `putMerged(table, record, { enqueue }?)` validates with Zod, skips stamping, advances `meta.clock` via `recv`, and
    writes and bumps `meta.tableVersions[table]` **only** when `record` canonically differs from the stored row. When
    `enqueue` is true (import and logical-key dedupe, **never** pull or push-conflict apply, which manage `outbox`
    directly) and `syncState.identity` exists, it upserts `outbox` only if the stored row changed.
    ```
  - In **§6** (lines 600 and 602): change Owner of `nutritionDaily` and `exerciseStats` from `B5 (B7)` / `B6 (B7)` to `B4a (B5, B7)` / `B4a (B6, B7)` (using `B1b`'s pure math in `packages/core`), and in **§18** line 1233 set `B4a` `Depends on` to `B1, B1b, B2`.

---

### 13. Tier-2 fixture UPC shard `404` behaviour and missing `Cache-Control` rules for `/data/*` static bundles
- **Severity:** minor (affects **B2**, **B3**, **B4a**, **B5**)
- **Location:** §11.1 lines 1005–1008, §11.3 lines 1038–1043, §12 lines 1092–1094 (plus `apps/web/public/_headers` and `apps/server/src/static.ts`)
- **Evidence:**
  1. Fixture builds (§11.1 line 1006) generate only 3 of the 1,000 UPC shards while `manifest.json` (§11.5 line 1080) declares `shardCount: 1000`. On a fixture build, looking up any barcode outside those 3 shards fetches `/data/upc/<release>/<ddd>.json` and receives HTTP `404` (both `static.ts` and Workers Static Assets return `404` for `.json` non-navigation requests). §11.3 should state that full `data:upc` writes all 1,000 shard files (`items: {}` if empty) while Tier-2 barcode lookup treats HTTP `404` as a clean shard miss (advancing to Tier 3 / "Create food").
  2. ADR-0004 §8 (line 80) expects content-hashed/versioned data bundles to be immutable-cached, yet `apps/web/public/_headers` and `apps/server/src/static.ts` currently apply `immutable` only to `/assets/*` (giving `/data/*` `no-cache` on Node and no `Cache-Control` header on Workers).
- **Proposed replacement text** (append to §12 line 1094):
  ```markdown
  - **HTTP caching (`/data/*`):** `/data/manifest.json` uses `Cache-Control: no-cache`; `/data/upc/*` and hashed
    `/data/*.*.json` bundles use `Cache-Control: public, max-age=31536000, immutable` in `public/_headers` and
    `apps/server/src/static.ts` (B3/B4a). In `data:upc`, full builds emit all 1,000 shard files; on fixture builds
    (3 shards), Tier-2 barcode lookup treats a `404` shard response as a clean miss.
  ```

---

### 14. Sync trigger contradiction with ADR-0003 §12 (and iOS `visibilitychange → hidden` flush), §3.2 catalog-loader scope, and §17 Diagnostics "Clear caches"
- **Severity:** minor (affects **B4a**, **B4b**, **B8**)
- **Location:** §3.2 lines 192–195, §7.1 lines 622–623, §7.5 lines 677–680, §17 line 1214
- **Evidence:**
  1. **ADR-0003 §12 contradiction & iOS background flush:** ADR-0003 §12 (lines 58–61) specifies syncing on `focus` and *"every 60 s while visible"*, whereas ARCH §7.1 (line 622) says *"every 5 minutes while visible"* and drops `focus` (ADR-0007 did not amend §12). Five minutes is much safer for the 100k/day Workers Free request cap; note in §7.1 that it amends ADR-0003 §12. Also on iOS Home Screen PWAs ([WebKit Page Lifecycle](https://webkit.org/blog/14403/updates-to-storage-policy/), `platform.md` §2), switching apps or locking the screen fires `visibilitychange` (`hidden`), **not** `pagehide`: flushing on `visibilitychange → hidden` as well as `pagehide` in §7.5 (sending an existing ≤60 KiB `pendingBatch` with `keepalive: true`, or cancelling the 2 s write debounce and starting a push immediately) prevents stranding the last logged set when locking the phone.
  2. **Catalog loader scope (§3.2 line 192):** IndexedDB (§5.1) has `catalogFoods` and `catalogExercises` only — `words` and `blocklist` have no Dexie stores and are fetched from the SW precache on demand by `crypto.worker.ts` (via `manifest.json`). Also, `bulkPut` alone leaves orphan rows in `catalogFoods`/`catalogExercises` if a new dataset release drops or re-keys an item; delete keys absent from the incoming bundle before swapping `meta.catalog`.
  3. **Diagnostics "Clear caches" (§17 line 1214):** Deleting Workbox's `workbox-precache-*` cache while the active SW still controls the page causes `NavigationRoute(createHandlerBoundToURL('/index.html'))` to fail on the next navigation. Restrict "Clear caches" to runtime caches (`upc-*`), or unregister the SW and reload when online.
- **Proposed replacement text:**
  - In **§3.2** (lines 192–195): clarify *"fetch changed `foods` and `exercises` bundles, validate them, bulk-put in chunks of 2,000, delete keys absent from the new bundle, bump `meta.tableVersions`, and swap `meta.catalog` last (`words` and `blocklist` stay in the SW precache and are read on demand by `crypto.worker`)."*
  - In **§7.1 / §7.5** (lines 622, 677): note that the 5-minute visible interval amends ADR-0003 §12, include `focus`, and run §7.5's `keepalive` / immediate debounce flush on both `visibilitychange → hidden` and `pagehide`.
  - In **§17** (line 1214): change `Clear caches (service worker caches only)` to `Clear runtime caches (UPC shard caches; never deletes the active Workbox precache without unregistering the SW)`.

---

## Checked and fine

1. **§9.3 Push SQL hand-walkthrough (3-change batch with 1 conflict) & empirical verification (§19 #1, #2):**
   - Walked by hand and executed on both `node:sqlite` (SQLite 3.54.1) and real `workerd` D1 (`wrangler` `getPlatformProxy`): initial user `(seq=10, bytes_used=1000)`, records `A(seq=5, size=400)` and `B(seq=8, size=600)`, pushing `[A(base=5, size=450), B(base=6, size=500), C(base=0, size=300)]`:
     - `S0` reserves `hi = 13` (`RETURNING seq` works inside `d1.batch()` and `node:sqlite` `batch()`), computes byte delta `(450 - 400) + 0 + (300 - 0) = +350` → `bytes_used = 1350` (exact match to `450 + 600 + 300`).
     - `S1` (`k=2`, `seq = 13 - 2 = 11`): updates `A`, `changes = 1`.
     - `S2` (`k=1`, `seq = 12`): `base=6 ≠ 8`, `SELECT` yields 0 rows, `B` untouched at `seq=8`, `changes = 0` (gap at `seq=12` is harmless). Also verified `base=0` when `C` already exists: `S0` excludes `C` (`r.id IS NULL` is false), and `ON CONFLICT DO UPDATE WHERE records.seq = 0` updates 0 rows because assigned `seq ≥ 1`.
     - `S3` (`k=0`, `seq = 13`): inserts `C`, `changes = 1`.
     - `Last` (with Issue #1's `json(...)` fix): writes `{"hi":13,"n":3,"applied":[["A",11],["C",13]]}`.
     - Tested a 202-statement `d1.batch()` (`n = 200` changes + `S0` + `Last`): succeeds in one D1 batch (counts as 1 query against D1's 50-queries/invocation limit; max 9 bound params per statement vs D1's 100-param limit, [D1 Limits](https://developers.cloudflare.com/d1/platform/limits/)).
     - Tested duplicate `(user_id, batch_id)` primary-key collision on `Last`: `d1.batch()` and `node:sqlite` both roll back `S0..Sn` atomically (`seq` and `bytes_used` unchanged), proving **ARCH §19 #1 and #2**.
2. **HLC, causal stamping, merge lattice laws, tombstones, restore, and logical-key dedupe (§4.2–4.10, ADR-0007):**
   - `<13d ms>-<4h counter>-<16h nodeId>` is order-preserving under UTF-16 code-unit string comparison.
   - `recv` advances the device clock only when `remote > clock` and `remote.ms ≤ now + 24 h`, while still merging far-future records so all devices converge.
   - `succ(prev.fieldHlc[u], nodeId)` strictly exceeds `prev.fieldHlc[u]` even when `prev` came from a fast clock (`counter + 1`, or `ms + 1, counter = 0` on `0xffff` carry).
   - With Issues #4 and #5 applied, per-unit `(fieldHlc[u] ?? "", canonicalJson(val))` forms a strict total order over distinct canonical unit values, making `merge` commutative, associative, and idempotent, and `merge(a, stamp(a, …)) = stamp(a, …)`.
   - Non-delete writes stamp `deleted: false`; deletes stamp only `deleted: true` while keeping fields; `restore` is a non-delete write with no field changes. Resurrection and undo preserve all fields.
   - Logical-key dedupe (`dayStatus`, `exercisePrefs`) picking max `(hlc, id)` and absorbing loser units via `merge` before tombstoning losers is deterministic and order-independent.
3. **Sync engine invariants (§7.1–7.7):**
   - Web Lock `castiron-sync` (awaited without `ifAvailable`) gives automatic tab failover (ADR-0007 §6).
   - Outbox `rev` guard prevents deleting an outbox entry when the user edited the record again while a push was in flight (§7.7 Invariant 1).
   - Cursor advances inside the same Dexie transaction that applies the pulled page (§7.7 Invariant 5).
   - `MAX_RECORD_BYTES = 40,960` keeps plaintext `{"t":…,"r":…}` (~41 KB) well below 48 KiB and ciphertext (`+33` bytes overhead) well below the 64 KiB (`87,382` base64url chars) wire limit.
4. **Crypto & zero-knowledge auth (§10, §13, ADR-0005):**
   - Argon2id (`m = 65536 KiB, t = 3, p = 1, 32 B`) → HKDF-SHA-256 domain separation (`castiron/auth/v1`, `castiron/kek/v1`, `castiron/recovery-auth/v1`, `castiron/recovery-kek/v1`) cleanly separates server authentication material from client KEKs.
   - 30 Crockford base32 symbols = 150 bits of entropy; 6-word EFF passphrase = ~77.5 bits.
   - Server `WRAP_KEY` AES-GCM layer with AAD `userId|pw` and `userId|rec` prevents offline passphrase guessing from a leaked D1 dump without Worker secrets, and prevents swapping wrapped DEKs across users.
   - Record AES-256-GCM AAD `castiron:rec:v1|<userId>|<recordId>|<dekGen>` prevents cross-user, cross-record, and cross-generation blob swapping.
   - Verified in Node 26.14 that non-extractable WebCrypto AES-GCM `CryptoKey` objects pass `structuredClone` (for IndexedDB / `fake-indexeddb`).
5. **Security, privacy, cookies, and PSL (§13, §19 #4):**
   - Confirmed `workers.dev` is in the PRIVATE section of the Public Suffix List ([public_suffix_list.dat](https://publicsuffix.org/list/public_suffix_list.dat)): `<account-a>.workers.dev` and `<account-b>.workers.dev` have distinct eTLD+1 registrable domains (`SameSite=Strict` isolates across Cloudflare accounts), and `__Host-sid` (host-only, `Secure`, `Path=/`, no `Domain`) plus `Origin === ORIGIN` / `Sec-Fetch-Site === 'same-origin'` isolates `castiron.<account>.workers.dev` even from sibling workers on the same `<account>.workers.dev` subdomain (**§19 #4 verified**).
   - Strict CSP (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; …`), no third-party requests without explicit Open Food Facts consent, no OFF images loaded, deterministic fake salt `HMAC(PEPPER, "salt|" + username)[0..16]` on `prelogin`, and hashed keys in `rate_limits`.
6. **Feasibility, data sizes, and budgets (§11, §12, §16, §19 #11):**
   - Cloudflare Workers Static Assets Free allows **20,000 files** and **25 MiB per file** ([Workers Platform Limits](https://developers.cloudflare.com/workers/platform/limits/)). Castiron ships ~1,025 static files (shell + 5 bundles + 1,000 UPC shards at ~100 KB raw each, `foods-generic` ~3.1 MB raw / ~460 KB Brotli), fitting comfortably (**§19 #11 verified**).
   - Initial JS budget (≤ 200 KB gzip): React 19 (~45 KB) + TanStack Router (~16 KB) + Dexie (~30 KB) + Zod (~16 KB) + shell/sync/React Aria subset (~35–55 KB) ≈ 140–165 KB gzip, feasible provided `U1` keeps `uPlot` and heavy React Aria overlays lazy/tree-shaken out of the entry chunk.
   - MiniSearch in `search.worker.ts` over ~13.6k generic foods (~3–5 MB RAM) easily meets p95 < 50 ms.
   - `common.ts` and `units.ts` match §4.1 and §4.8 conventions (`UUID_RE`, `SINGLETON_IDS`, `Day` calendar math, `HLC_RE`, `NUTRIENT_KEYS`, `NutritionSnapshot`, exercise enums, exact `KG_PER_LB` / `CM_PER_IN` / `ML_PER_US_FL_OZ` / `KJ_PER_KCAL` / `M_PER_MI`, `roundToStep`).

---

## Unverified (requires physical iPhone, live external APIs, or the 450 MB dataset run)

- **§19 #3 (unverified):** Argon2id (`64 MiB, t = 3, p = 1`) wall-clock time and WASM memory ceiling inside an iOS Home Screen PWA on the user's physical iPhone (target < 1.5 s; checked in `B4b` / K5).
- **§19 #5 (unverified on device):** Exact iOS standalone Home Screen `pagehide` vs `visibilitychange` timing and 64 KiB `fetch(..., { keepalive: true })` behaviour on physical iOS hardware (`B4b`).
- **§19 #6, #7, #9 (unverified on device):** Cross-tab `Dexie.liveQuery` auto-refresh without `BroadcastChannel`, `navigator.locks` in iOS standalone mode, and iOS `navigator.storage.persist()` grant heuristic (`B4a` tests Chromium + Playwright WebKit locally; physical iPhone in K5).
- **§19 #8 (unverified):** Self-hosted `zxing_reader.wasm` camera stream lifecycle, standalone camera permission persistence on iOS, and whether iOS Safari allows direct CORS `fetch` to `world.openfoodfacts.org` without a custom `User-Agent` header (`B5`).
- **§19 #10, #12 (unverified):** Whether programmatic `.click()` or `<label>` activation triggers iOS 18+ `<input type="checkbox" switch>` Taptic feedback (`B6`), and VAPID Web Push background rest-timer delivery on iOS (`B9`).
- **Dataset-specific checks delegated to `B2` / `B1b` (unverified here, no network downloads run):** Exact USDA `2026-10-29` `nutrient.csv` IDs (`B2`), whether every `free-exercise-db` ID at the pinned commit matches `EXERCISE_ID_RE` in `common.ts` (`B2`), and primary-source confirmation of the DGA 2025–2030 added-sugar figure and RTS RPE chart (`B1b`, §19 #13).
