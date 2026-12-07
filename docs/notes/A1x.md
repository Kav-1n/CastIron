# A1x — Architecture amendment pass (hand-off note)

## Outcome
Completed the docs-only architecture amendment pass (`A1x`) on branch `Kav1n/a1x-arch-amend` (branched from `04beb0b`
after `B4a` and the Ask-your-AI docs merged):
- Amended `docs/ARCHITECTURE.md` across §§2–19 without renumbering sections (adding `§4.11 Record and protocol size
  limits`) and appended `§20 Changelog` with 32 source-cited rows.
- Appended dated `## Amendments` sections (leaving all prior ADR text untouched) to `docs/adr/0002-frontend-stack.md`,
  `docs/adr/0003-local-first-data-and-sync.md`, `docs/adr/0004-backend-and-hosting.md`,
  `docs/adr/0005-auth-and-e2e-encryption.md` and `docs/adr/0007-sync-refinements.md`.
- Applied Section E and item B.11 updates in `docs/PRD.md` and `docs/design/{README,ia}.md` plus
  `docs/design/screens/{account-settings-data,body,food,onboarding,progress,today,train}.md`.
- Recorded **1 remaining open question** (2 resolved in fix round 1), **0 open code/doc mismatches** (all 6 resolved
  in fix round 1), and **8 downstream spec gaps** (all 8 resolved in fix round 1) below.

## Files changed
- `docs/ARCHITECTURE.md`
- `docs/PRD.md`
- `docs/adr/0002-frontend-stack.md`
- `docs/adr/0003-local-first-data-and-sync.md`
- `docs/adr/0004-backend-and-hosting.md`
- `docs/adr/0005-auth-and-e2e-encryption.md`
- `docs/adr/0007-sync-refinements.md`
- `docs/design/README.md`
- `docs/design/ia.md`
- `docs/design/screens/account-settings-data.md`
- `docs/design/screens/body.md`
- `docs/design/screens/food.md`
- `docs/design/screens/onboarding.md`
- `docs/design/screens/progress.md`
- `docs/design/screens/today.md`
- `docs/design/screens/train.md`
- `docs/notes/A1x.md`

## Verification run
Per `docs/task-specs/A1x.md:7`, no `npm install`, `npm ci` or code changes were run. Verified via Python check script:
- `git diff --name-only` / `git status --porcelain`: only paths allowed by `docs/task-specs/A1x.md:376-379` modified;
  ADRs `0002`, `0003`, `0004`, `0005` and `0007` have `+N/-0` append-only diffs.
- Formatting: LF (`\n`) line endings only (`0` `\r` bytes), `0` trailing spaces across all modified files, prose lines
  wrapped within ~115–120 columns (tables, diagrams and code blocks excepted), and citations spot-checked against
  `HEAD`.

## Item-by-item map (`docs/task-specs/A1x.md`)

| Item | Section(s) / file(s) updated | Exact source(s) |
|---|---|---|
| A.1 | `ARCHITECTURE.md` §4.4, §20; `adr/0007` Amendments | `packages/core/src/schema/{groups,envelope}.ts`, `packages/core/src/schema/tables/{diaryEntries,waterLogs,bodyMetrics,workouts,exercisePrefs}.ts`, `docs/notes/B1-review.md` issue 2 (`922bb8e`) |
| A.2 | `ARCHITECTURE.md` §2, §4.7, §20; `adr/0007` Amendments | `packages/core/src/schema/registry.ts:108-127`, `packages/core/src/sync/upcast.ts`, `docs/notes/B1-review.md` issue 3 & line 380 (`922bb8e`) |
| A.3 | `ARCHITECTURE.md` §4.3, §4.5, §4.6, §4.10, §20; `adr/0007` Amendments | `packages/core/src/sync/hlc.ts:9,29-40,96-100`, `packages/core/src/sync/{stamp,merge,upcast,logical-keys}.ts`, `docs/notes/A1v.md` issue 4.1, `docs/notes/B1.md:74` (`dc0998e`) |
| A.4 | `ARCHITECTURE.md` §4.9, §20 | `packages/core/src/schema/tables/{checkIns,workouts,routines,slots,settings,customFoods,targets,exercisePrefs}.ts`, `packages/core/src/nutrition/macros.ts:30-33`, `packages/core/src/nutrition/targets-schema.contract.test.ts`, `docs/notes/B1.md` fix 3 (`922bb8e`) & follow-up 1 (`8c77f76`), `docs/notes/B1c.md` (`6b86f1e`), `docs/KNOWN_ISSUES.md` K15 |
| A.5 | `ARCHITECTURE.md` §4.1, §4.9, §4.11, §7.3, §7.4, §8.2, §20 | `packages/core/src/schema/common.ts:131-148,339-341`, `packages/core/src/schema/tables/{slots,workouts,routines,programs,recipes,savedMeals,customFoods,settings}.ts`, `packages/core/src/sync/protocol.ts:40-47,201`, `docs/notes/B1.md` fix 3 S1–S3 (`922bb8e`), `docs/task-specs/B4b.md` follow-up 10 |
| A.6 | `ARCHITECTURE.md` §4.8, §20 (resolved: code truth, mismatch #1) | `packages/core/src/units/units.ts:18-21`, `packages/core/src/nutrition/totals.ts:12-30`, `packages/core/src/text/quick-add.ts`, `docs/notes/A1v.md` issue 8, `docs/notes/B1b.md`, `docs/notes/B2.md` fix 1 (`83ed609`) |
| A.7 | `ARCHITECTURE.md` §4.8, §20 | `packages/core/src/schema/common.ts:562-586`, `docs/notes/B1d.md` (`729f6b2`) |
| A.8 | `ARCHITECTURE.md` §4.9, §4.11, §20 | `packages/core/src/schema/tables/settings.ts:45-47,236`, `packages/core/src/schema/tables/workouts.ts:19-25`, `packages/core/src/training/gym-fit.ts`, `docs/notes/B1d.md:136-139` (`729f6b2`), `docs/task-specs/B6b-1.md`, `docs/KNOWN_ISSUES.md` K27 |
| B.1 | `ARCHITECTURE.md` §2, §2.1, §17, §20; `adr/0002` Amendments | `packages/core/src/schema/zod.ts:1-8`, `packages/core/package.json:26`, `apps/web/src/lib/log.ts:39-46`, `eslint.config.js:44-47,329-516`, `docs/notes/A1v.md` issues 6.1–6.3, `docs/notes/B1.md` fix 3 (`922bb8e`), `docs/notes/B4a.md` D13 & phase 2 (`25902f5`) |
| B.2 | `ARCHITECTURE.md` §3.2, §20 | `apps/web/src/db/catalog.ts`, `docs/notes/A1v.md` issue 14.2, `docs/CHECKPOINTS.md` 06:54, `docs/notes/B4a.md` phase 2 (`25902f5`) |
| B.3 | `ARCHITECTURE.md` §3.3, §20 | `docs/design/ia.md`, `apps/web/src/app/contributions.ts:5-14`, `docs/notes/U1.md` (`3667dcc`), `docs/task-specs/{B5a,B6a,B6b-2,B7a1,B8}.md` |
| B.4 | `ARCHITECTURE.md` §5, §5.1, §10, §18, §20 | `docs/task-specs/B4a.md`, `docs/task-specs/B4b.md:22-27`, `docs/notes/B4a.md` |
| B.5 | `ARCHITECTURE.md` §5.2, §20 | `apps/web/src/db/write.ts`, `docs/task-specs/B4a.md` deliverable 3, `docs/notes/B4a.md` & review fix 1 #3 (`94dd3e5`) |
| B.6 | `ARCHITECTURE.md` §6, §20 | `apps/web/src/db/{derived,nutritionDaily}.ts`, `docs/notes/B4a.md` review fix 1 #1 (`94dd3e5`), `docs/notes/S2-review.md` issue 4, `docs/task-specs/{B5a,B6a,B6b-2,B7a1,B7a2,B7b,B7c}.md` |
| B.7 | `ARCHITECTURE.md` §3.4, §20 | `apps/web/src/app/contributions.ts:62-68`, `docs/notes/U1.md` fix round 1 (`aae4ea9`) |
| B.8 | `ARCHITECTURE.md` §2.1, §20 (mismatch #5 resolved in `60e69ef`) | `eslint.config.js:385-579`, `docs/notes/B4a.md` review fix 1 #4 (`94dd3e5`, `60e69ef`), `docs/notes/B4a-review.md` issue 4, `docs/task-specs/B2b.md` |
| B.9 | `ARCHITECTURE.md` §2.2, §20 | `docs/notes/B1d.md` (`729f6b2`), `docs/task-specs/B2b.md`, `docs/task-specs/B5c.md:148-156`, `docs/task-specs/B6a.md`, `docs/task-specs/B6b-1.md` |
| B.10 | `ARCHITECTURE.md` §3.3, §3.4, §5.5, §8.1, §9.6, §12, §20 (mismatch #3 resolved) | `docs/notes/S1.md:179-183` follow-up 9 (`80b4a6f`), `apps/web/src/app/contributions.ts:105-113`, `packages/core/src/sync/protocol.ts:201-223`, `apps/server/src/rate-limit.ts:16`, `docs/CHECKPOINTS.md:603-604` |
| B.11 | `ARCHITECTURE.md` §2.2, §3.3, §6, §18, §20; `design/README.md`, `design/ia.md`, `design/screens/{onboarding,body,progress,today}.md` (mismatch #4 resolved in `b39b028`) | `docs/notes/S1.md` issue 11 (`80b4a6f`), `docs/task-specs/{B7a1,B7a2,B7b,B7c}.md` |
| B.12 | `ARCHITECTURE.md` §5.5, §20 | `apps/web/src/db/transfer.ts`, `docs/notes/B4a.md` "Review fixes (round 1)" #2 (`94dd3e5`), `docs/notes/B4a-review.md` issue 2 & re-review 1 (`382d181`) |
| C.1 | `ARCHITECTURE.md` §7.4, §8.1, §8.2, §9.1, §9.3–§9.6, §9.8, §20 | `packages/core/src/sync/protocol.ts:30-223`, `apps/server/src/{app,pipeline,spa,config,rate-limit,client-ip}.ts`, `apps/server/src/sync/{push,pull}.ts`, `apps/server/src/routes/account.ts`, `apps/server/wrangler.jsonc:29-30`, `docs/notes/B3.md` (`20deef3`, `317e82d`), `docs/task-specs/B4b.md` follow-up 6, `docs/KNOWN_ISSUES.md` K12 |
| C.2 | `ARCHITECTURE.md` §5.1, §5.3, §7.2–§7.4, §8.2, §20 | `apps/server/src/sync/{push,pull}.ts`, `docs/notes/A1v.md` issue 11, `docs/notes/B3.md` F1–F5, `docs/task-specs/B4b.md` deliverables 3–5 & follow-ups 1–10 |
| C.3 | `ARCHITECTURE.md` §7.1, §7.5, §20; `adr/0003` Amendments | `docs/notes/A1v.md` issue 14.1, `docs/CHECKPOINTS.md` 06:54, `docs/task-specs/B4b.md` deliverable 3 & follow-up 7 |
| C.4 | `ARCHITECTURE.md` §9.1, §10, §13, §20; `adr/0005` Amendments; `design/screens/account-settings-data.md` | `packages/core/src/sync/protocol.ts:171-190`, `apps/server/src/pipeline.ts:157-170`, `docs/notes/B2-review.md:206`, `docs/notes/B3.md:285-288`, `docs/task-specs/B4b.md:28-37`, `docs/KNOWN_ISSUES.md` K14 |
| C.5 | `ARCHITECTURE.md` §17, §20 | `docs/notes/A1v.md` issue 14.3, `docs/CHECKPOINTS.md` 06:54, `apps/web/src/db/foodCache.ts` (`clearFoodCache`), `docs/task-specs/B8.md` |
| C.6 | `adr/0004` Amendments; `ARCHITECTURE.md` §9.8, §15 | `apps/server/wrangler.jsonc:31-32`, `apps/server/src/sync/pull.ts:25-42,104-112`, `apps/server/src/config.ts:53`, `package.json:18-20`, `apps/server/migrations/0001_init.sql:8,39`, `docs/task-specs/B3b.md` decisions 2–12 (`0150ea3`) |
| D.1 | `ARCHITECTURE.md` §11.1–§11.5, §20 | `packages/core/src/schema/catalog.ts`, `packages/core/src/nutrition/gtin.ts`, `tools/data/src/check-dist.ts`, `docs/notes/B2.md` fixes 1–3 (`83ed609`, `ede20e1`, `d9936c0`, merged `c30a714`), `docs/task-specs/B5b-1.md` |
| D.2 | `ARCHITECTURE.md` §3.1, §12, §20 | `apps/web/package.json:30`, `apps/web/public/_headers:34-39`, `apps/web/src/{sw,db/dataRoutes}.ts`, `docs/notes/A1v.md` issue 13, `docs/notes/S2-review.md` issue 25, `docs/notes/B4a.md` phase 2, `docs/notes/B4a-review.md` |
| D.3 | `ARCHITECTURE.md` §15, §20 (mismatch #6 resolved in `b39b028`) | `tools/data/src/check-dist.ts`, `apps/server/wrangler.jsonc:10-17`, `docs/notes/B2.md` fix 2 (`ede20e1`), `docs/task-specs/B3b.md` decisions 5 & 11 (`0150ea3`) |
| D.4 | `ARCHITECTURE.md` §5.5, §20 | `docs/task-specs/B8.md` (`fflate` / `ZipPassThrough` STORE zip) |
| D.5 | `ARCHITECTURE.md` §13, §20 | `apps/web/public/_headers:5,19-20`, `apps/web/index.html:14`, `packages/core/src/schema/zod.ts`, `e2e/support/test.ts`, `apps/server/test/routing.ts`, `docs/notes/B1.md` fix 3 (`922bb8e`), `docs/notes/U1.md` (`97f8485`), `docs/notes/B3.md` fix 3 (`317e82d`), `docs/PRD.md` AC-4 |
| D.6 | `ARCHITECTURE.md` §18, §20 | `docs/TASKS.md:30-86` |
| D.7 | `ARCHITECTURE.md` §14, §20 | `e2e/support/test.ts`, `docs/task-specs/U1f.md` (`17e98ab`), `docs/task-specs/{Q1,Q2,Q4}.md` (`5123cb8`) |
| D.8 | `ARCHITECTURE.md` §12, §20 | `docs/notes/S1-review.md` issue 14, `docs/task-specs/U1f.md` (`17e98ab`), `docs/design/components.md` §4.6, `docs/task-specs/B8.md` |
| D.9 | `ARCHITECTURE.md` §16, §20 | `docs/PRD.md` §9 & FD-1, `docs/adr/0002-frontend-stack.md` §4, `docs/task-specs/Q4.md` (`5123cb8`) |
| D.10 | `ARCHITECTURE.md` §11.1, §11.4, §20 (resolved: `B2c` records final `B2b` counts after `B2b` merges) | `docs/task-specs/B2b.md`, `docs/CHECKPOINTS.md:595-596` (`8386343`) |
| E.1 | `design/screens/food.md` Route 4; `ARCHITECTURE.md` §3.3 | `docs/task-specs/B5a.md:46-52`, `docs/task-specs/B5b-1.md:48-66`, `docs/task-specs/B5b-2.md:68-77` |
| E.2 | `PRD.md` PG-5; `design/screens/train.md` lines 18 & 71; `design/README.md` PG-5 | `docs/task-specs/B6b-2.md:52-81` |
| E.3 | `design/screens/account-settings-data.md` §3.1 | `docs/notes/B2-review.md:206`, `docs/task-specs/B4b.md:33-37` |
| E.4 | `adr/0002` Amendments | `docs/task-specs/D2.md`, `docs/notes/D2.md` (`6d13007`), `e2e/support/test.ts:12,135` (`c760e94`, `ce06003`) |
| E.5 | `PRD.md` §10 #2 | `e2e/support/test.ts:12,135`, `docs/notes/U1.md` (`c760e94`, `ce06003`) |
| E.6 | `design/README.md` §3 | `docs/PRD.md` §9 & ON-2, `docs/task-specs/Q4.md` |
| E.7 | `ARCHITECTURE.md` §2, §2.2, §3.3, §13, §19, §20 | `docs/adr/0008-ask-your-ai.md` §§2–8, `docs/task-specs/B5c.md` |

## B3 wire and server divergences recorded (`A1x.md` C.1)
Where `docs/notes/B3.md` (as reviewed and merged at `20deef3` / `317e82d`) diverged from v1 `ARCHITECTURE.md`, `B3.md`
governs:
1. **Dense positional `?1..?N` binds** across `apps/server` (D1 lacks named `:param` binds; `node-sqlite.ts` enforces
   dense `?1..?N` numbering and rejects `?0`).
2. **`push_batches.result` `applied` parsing** (`parseStored` in `sync/push.ts`) accepts either a JSON array or a
   JSON-encoded string from `json_group_array`, and `request_hash` hashes canonical `{batchId, dekGen, changes}`.
3. **Atomic `dek_gen` and `sessionValid(now)` SQL guards** on every push, pull and account mutation batch; after a
   failed push guard, the server re-checks the user and session at a fresh `now` and returns **`401` before `409
   stale_key`** (fix round 3 #2).
4. **Blob-header vs body `dekGen` error code:** a malformed 5-byte blob header or a blob header whose `dekGen` differs
   from `body.dekGen` returns **`400 bad_request`** (`apps/server/src/sync/push.ts:289-293`), whereas
   `body.dekGen !== users.dek_gen` returns **`409 stale_key`** (`apps/server/src/sync/push.ts:235,258`; v1 ARCH
   §8.1/§8.2 grouped both under `409`).
5. **Custom `originCheck` replacing Hono `csrf()`:** Hono 4.13's `csrf()` allows `application/json` requests without
   checking `Origin`, so `apps/server/src/pipeline.ts:157-170` enforces `Origin === ORIGIN` (or `Sec-Fetch-Site:
   same-origin` when `Origin` is absent) on every non-`GET`/`HEAD` `/api/*` request (`OPTIONS` included), plus Node
   `hostCheck` (`apps/server/src/pipeline.ts:81-106`, F12).
6. **Two-layer error precedence** (`apps/server/src/app.ts:92`, `apps/server/src/pipeline.ts`): pipeline (`404`
   route/method, bare `/api` → JSON `404` → Node `hostCheck` `403` → `426` protocol gate → `bodyRules`: `400` media
   type from headers before reading the stream, then `413` 1 MiB body cap → `403` `originCheck`) followed by handler
   (`401` before `readJson` → `400` JSON/schema/blob header → `413` `pushLimitError` → `422` → `409` → `507` → `200`
   conflicts; clients treat `401` as session expiry wherever it appears and never rely on `401`/`403`/`413`
   precedence). There is no `415` status code, and every `/api` response carries `Cache-Control: no-store`.
7. **Username lockouts (`rate-limit.ts`):** `15 min × 2^(k−1)` capped at **1 h** (not 24 h), counting unknown
   usernames identically on `login` and `recover/start` (A2) and counting authenticated `authKey` checks on
   `passphrase`, `recovery-kit` and `DELETE /api/account` (A3).
8. **Pull bounds, watermark and full resync (`sync/pull.ts`):** `LIMIT 501` metadata CTE before joining blobs, capped
   at `500` rows and `2 MiB` (`LIMITS.pullPageBytes`); response adds `dekGen` and `minValidSeq`; `mode=full` bypasses
   `min_valid_seq`; `410 gone` carries `reason: 'purged' | 'cursorAhead'`; final-page `nextSeq = max(lastSeq ?? since,
   users.seq)` (F1, F5).
9. **Push conflict-blob cap (`sync/push.ts`):** conflict blobs are capped at `2 MiB`, switching remaining conflicts to
   `{id, status: 'conflict', refetch: true}` (F2); replays re-read current conflict rows.
10. **Account reset & delete (`routes/account.ts`):** reset increments `seq = seq + 1` and sets `min_valid_seq = seq +
    1` (F1); delete uses `DELETE FROM users WHERE id = ?1 … RETURNING id` in a guarded batch.
11. **KDF, device names, client version & secrets:** `V1_KDF` pinned (`m=65536, t=3, p=1, v=19`), `DeviceName` 1–100
    code points with no control chars, `MIN_CLIENT_VERSION` = `0.1.0`, `PEPPER`/`WRAP_KEY` as 43-char unpadded
    base64url, and `TRUSTED_PROXIES` replacing retired `TRUST_PROXY` (F7).
12. **Static routing parity (`apps/server/src/spa.ts`, `apps/server/wrangler.jsonc:31-32`):** `"not_found_handling":
    "none"` and `"run_worker_first": ["/api", "/api/*"]`; shared `spa.ts` returns plain `no-store` `400` on bad
    percent-escapes or NUL, `307` on `…/index.html`, and plain `no-store` `404` on missing `/data` shards or `/assets`
    chunks (accepted Workers `307` vs Node `200` on encoded existing asset paths, K12).

## Open questions (1)
1. **App repository licence (`docs/PRD.md:56` vs `package.json:7`):** `docs/PRD.md:56` (§3) and `ARCHITECTURE.md` §13
   describe Castiron as open source, whereas root `package.json:7` has `"license": "UNLICENSED"` and no root `LICENSE`
   file exists yet (`docs/STATUS.md:98` and `docs/task-specs/L1.md:101-103` hold this for a user decision before `L1`).

### Open questions resolved in fix round 1
- **Former open question 1 (Item D.10 — `B2b` `needs` counts):** **resolved: B2c records B2b's final counts in
  sections 2.1, 11.1 and 11.4 after B2b merges** (`docs/task-specs/B2c.md`, commit `8386343`;
  `docs/CHECKPOINTS.md:595-596`). No `ARCHITECTURE.md` edit in this round.
- **Former open question 2 (`POST /api/sync/push` `400`/`413` before in-batch `401`):** **resolved** — accepted as
  built (`docs/CHECKPOINTS.md:597-599`). Added `"Clients treat 401 as session expiry wherever it appears and never rely
  on 401, 403 or 413 precedence."` to `ARCHITECTURE.md` §8.1 and §9.3.

## Code/doc mismatches (all 6 resolved in fix round 1)
1. **Missing `G_PER_OZ` export (`A.6`) — resolved: code truth:** `packages/core/src/nutrition/totals.ts:27` computes
   `'oz'` → `'g'` inline via `lbToKg(qty / 16) * 1000` (`28.349523125` g), and `ARCHITECTURE.md` §4.8 names no
   `G_PER_OZ` export (`docs/CHECKPOINTS.md:601-602`).
2. **`parseRecord` rejects `v < current` rather than calling `upcast` (`A.2`) — resolved: code truth:**
   `packages/core/src/schema/registry.ts:115-122` returns `RecordParseError(table, 'outdated', [])` when
   `v < def.version` and runs `applyDefaults` on current-version records, while callers upcast first via
   `core/sync/upcast.ts` (`ARCHITECTURE.md` §4.7 and §20; `docs/CHECKPOINTS.md:602-603`).
3. **`__APP_VERSION__` not yet wired in Vite or `main.tsx` (`B.10`) — resolved:** updated `ARCHITECTURE.md` §5.5, §15
   and §20 to state that `B4b` reads the version `boot()` already receives (`apps/web/src/main.tsx:9,28`) and `B8`
   switches to `__APP_VERSION__` (`docs/task-specs/B8.md:141-143`, `docs/CHECKPOINTS.md:603-604`).
4. **Stale `B7a` comment in `apps/web/src/app/contributions.ts:10` (`B.11`) — resolved:** updated to `B7a1` by the
   coordinator in `b39b028`.
5. **Minor web ESLint layer-rule gaps in `eslint.config.js` (`B.8`) — resolved:** fixed in the `B4a` follow-up commit
   `60e69ef` (`docs/CHECKPOINTS.md:605`).
6. **`apps/server/wrangler.jsonc` deploy comment missing `npm run data:check-dist` (`D.3`) — resolved:** added in
   `apps/server/wrangler.jsonc:15-16` by the coordinator in `b39b028`.

## Gaps found in `B4b.md` and other task specs (all 8 resolved in fix round 1)
1. **`docs/task-specs/B4b.md` & `docs/task-specs/B8.md` — Boot wire-up of the sync engine and `setForeignRetry` —
   resolved:** settled in `docs/CHECKPOINTS.md:607-608`: `B4b` adds an optional `startSync` hook in
   `apps/web/src/app/boot.ts` and registers `setForeignRetry` (`apps/web/src/db/housekeeping.ts`) when the engine
   starts. Recorded in `ARCHITECTURE.md` §3.2, §5.4 and §20.
2. **`docs/task-specs/B4b.md` — `__APP_VERSION__` Allowed-paths gap — resolved:** `B4b` reads the version `boot()`
   already receives, and `B8` defines `__APP_VERSION__` (`docs/task-specs/B8.md:141-143`, `docs/CHECKPOINTS.md:608`).
3. **`docs/task-specs/B4b.md:96-103` (follow-up 6) — Pipeline order of `originCheck` (`403`) vs streaming `413` —
   resolved:** sent to `B4b`; clients never rely on `401`/`403`/`413` precedence (`docs/CHECKPOINTS.md:608-609`).
4. **`docs/task-specs/B4b.md:50-56` (deliverable 5) — Local state cleared on Account Reset — resolved:** sent to
   `B4b`; account reset clears `pendingBatch`, `recordSeq`, `cursor` (`0`) and `foreign` before `enqueueAllSynced()`,
   matching `ARCHITECTURE.md` §5.3 (`docs/CHECKPOINTS.md:608-609`).
5. **`docs/task-specs/B5a.md:91`, `docs/task-specs/B5b-2.md:66-67` & `packages/core/src/nutrition/totals.ts:12-30` —
   Custom-food `gPerMl` `ml ↔ g` conversion and snapshot gap — resolved:** sent to `B5a` (`B5a`'s serving math handles
   `gPerMl` and confirms offline `ml` snapshot re-editing; `docs/CHECKPOINTS.md:609-610`).
6. **`docs/task-specs/B6a.md:234-235` vs `docs/task-specs/A1x.md:114` — `exerciseStats` `inputTables` — resolved:**
   fixed in `docs/task-specs/B6a.md` item 15 (`b39b028`, `docs/CHECKPOINTS.md:610-611`).
7. **`docs/task-specs/B5c.md:608` — `diaryEntries.ts` doc comment on `flags.estimated` — resolved:** already tracked as
   a `B5c` proposal (`docs/task-specs/B5c.md:607-609`, `docs/CHECKPOINTS.md:611`).
8. **`docs/task-specs/Q1.md:11` — Stale `B7a` task ID in `Depends on` — resolved:** updated to `B7a1, B7a2` in
   `docs/task-specs/Q1.md` (`b39b028`, `docs/CHECKPOINTS.md:612`).

## Fix round 1 (`docs/notes/A1x-review.md` `f53eb8d`)
Applied all 14 review issues and the coordinator's answers (`docs/CHECKPOINTS.md:594-612`):
- **Issue 1 (major):** `ARCHITECTURE.md` §8.2 `GET /api/health` lists only the 4 `limits` keys returned on the wire
  (`maxChanges`, `maxBodyBytes`, `maxBlobBytes`, `pullLimit`) and notes `maxBlobChars` and `pullPageBytes` are `LIMITS`
  constants in `packages/core/src/sync/protocol.ts` imported by clients (§4.11).
- **Issue 2 (major):** `ARCHITECTURE.md` §5.5 and §20 list the exact `ImportErrorCode` union (`'tooLarge'`,
  `'notJson'`, `'notExport'`, `'unsupportedVersion'`, `'badTables'`) and label `IMPORT_KEY_TOO_LARGE` as the per-record
  `ImportFailure.message` constant.
- **Issues 3, 4, 5 (minor):** Added explicit task owners where not yet built: `"B6a adds worstCaseWorkoutBytes"` (§4.11,
  §20), `"B4b reads the version boot() already receives; B8 switches to __APP_VERSION__"` (§5.5, §15, §20), and `"B8
  adds useUpdateDeferral"` (§3.4, §12, §20).
- **Issues 6, 7, 8, 12, 13, 14 (minor/nit):** Updated source line citations across `ARCHITECTURE.md` (§4.5, §9.1, §10,
  §20) and `docs/adr/0005-auth-and-e2e-encryption.md` Amendments after re-checking current files on `f53eb8d`
  (`package.json:18-20,32`, `apps/server/wrangler.jsonc:10-17,31-32`, `apps/web/src/app/contributions.ts:105-113`,
  `docs/task-specs/B5b-1.md:48` & `docs/design/screens/food.md:193-207`, `packages/core/src/sync/protocol.ts:171-190`,
  `docs/notes/B2.md:66,295,327`, `packages/core/src/sync/stamp.ts:148-169`).
- **Issue 9 (minor):** Updated `ARCHITECTURE.md` §14 E2E row to `"axe on every primary screen and open dialog"`.
- **Issues 10 & 11 (minor/nit) + Coordinator answers:** Marked resolved mismatches, open questions and spec gaps in
  this note (leaving only the repository licence question open; `B2c` owns the post-`B2b` `ARCHITECTURE.md` counts),
  recorded `app/boot.ts` `startSync` + `setForeignRetry` in §3.2/§5.4 and the client `401` precedence rule in
  §8.1/§9.3, changed the note's verification line to `"citations spot-checked"`, and rewrapped every prose line within
  120 columns.
