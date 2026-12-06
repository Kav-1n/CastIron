# A1x — Architecture amendment pass

Common rules: `docs/task-specs/_build-common.md`. Read it, but these differences override it:
- Model: gemini-4-carbon-high (fallback: claude-opus-5-5-high). A reviewer from a different model family verifies it.
- Worktree: a new child of `Kav1n/feat-fitness-nutrition-app`, created **after B4a is merged and the Ask-your-AI docs
  (ADR-0008, B5c) are committed** (B1, B1b, B1c, B1d, B2, B3, U1, D2, S1 and S2 already are). Commit on your branch.
- Docs only. Do not run `npm install`/`npm ci`; no code changes.

## Goal
`docs/ARCHITECTURE.md` (ARCH) is the build contract for B4a–B8 and the QA tasks. Since v1, the A1v review, three
build tasks (B1, B2, B3), the domain-math tasks (B1b, B1c) and coordinator decisions changed many contracts, but most
changes live only in code, notes and checkpoints. Bring ARCH and the ADR amendment sections up to date so every later
task builds against one true contract.

**Record; do not decide.** Every change you make must come from a source listed below (a merged note, a review, a
checkpoint decision, the merged code). If two sources disagree and no decision settles it, do not pick: list it under
"Open questions" in your note.

## Read
- ARCH in full; ADRs `0003`, `0005` and `0007` in full; the rest of `docs/adr/` as needed.
- `docs/notes/A1v.md` (issues 1–14) and its triage in `docs/CHECKPOINTS.md` (06:54 entry). Read every CHECKPOINTS entry
  from 06:16 on, and `docs/KNOWN_ISSUES.md`.
- Notes and reviews: `docs/notes/B1.md`, `B1-review.md`, `B1b.md`, `B1b-review.md`, `B1c.md`, `B1c-review.md`,
  `B1d.md`, `B1d-review.md`, `B2.md`, `B2-review.md`, `B3.md`, `B3-review.md` (every round), `B4a.md`, `B4a-review.md`
  (every round), `U1.md`, `U1-review.md`, `D2.md`, `D2-review.md`, `S1.md`, `S1-review.md`, `S2.md` and
  `S2-review.md` (its "A1x" rows and issues 25–26).
- Merged code, to confirm names and values: `packages/core/src/schema/**`, `packages/core/src/nutrition/macros.ts`,
  `packages/core/src/training/gym-fit.ts`, `packages/core/src/training/substitution.ts`, `packages/core/src/text/**`,
  `apps/server/src/**`, `tools/data/**`, and `apps/web/src/**` as far as merged.
- Specs that consume ARCH: `docs/task-specs/U1.md`, `U1f.md`, `B1d.md`, `B2b.md`, `B3b.md`, `B4a.md`, `B4b.md`,
  `B5a.md`, `B5c.md`, `B6a.md`, `B5b-1.md`, `B5b-2.md`, `B6b-1.md`, `B6b-2.md`, `B7a1.md`, `B7a2.md`, `B7b.md`,
  `B7c.md` and `B8.md`; and `docs/adr/0008-ask-your-ai.md`.

## Items
Each item must end up in ARCH (or an ADR amendment) in the section named. Keep the section numbers; add subsections
rather than renumbering, because other docs cite them.

### A. Data model (§4)
1. **§4.4 write groups.** List every table's groups as `WRITE_GROUPS` defines them (`g:metric`, `g:source`, `g:pause`
   and any others). Group keys use the `g:` prefix, and `fieldHlc` keys are limited to merge units (B1 review
   issue 2). Changing a table's write groups needs a `v` bump and a `fieldHlc` upcaster.
2. **§4.7 schema evolution.** The additive rule covers only new top-level ungrouped fields, each its own merge unit;
   anything else bumps `v` with an upcaster. `parseRecord` upcasts first, then applies defaults.
3. **§4.5–§4.6 stamping.** `updatedAt = prev ? max(now, prev.updatedAt) : now`. The constant is `HLC_MAX_MS`. `table`
   is the first parameter of `stamp`, `merge`, `upcast` and `dedupeLogicalKeys`.
4. **§4.9 fields.**
   - `checkIns.goal`.
   - `workouts.exercises[].target.sets` is a `PlannedSet[]` snapshot, and `PlannedSet` may carry `distance`.
   - `settings.freshnessResets` (slug keys, at most 64) and `settings.training.readinessPrompt` (default `false`).
   - `customFoods.category` defaults to `''`. `customFoods.gPerMl` is a finite number > 0 and at most `G_PER_ML_MAX`
     (5), or null (default null), and is allowed with either basis (B1 follow-up 1; the catalog allows it only on ml
     foods).
   - `targets.macros.custom` is `{proteinGPerKg, fatPct}` with bounds 0.8–4 and 20–80. These are
     `CUSTOM_MACRO_LIMITS` in `core/nutrition/macros.ts`, the B1 schema uses the same bounds, and a contract test
     compares them. The presets no longer include `lowFat`.
   - The `exercisePrefs` pause group.
   - `Suggestion.reason` is one code of at most 32 characters (`SUGGESTION_REASON_MAX`, `[a-z][A-Za-z0-9]*`).
     Unknown codes are valid.
5. **New limits subsection in §4.** One table with the constant, its value and the module that exports it:
   - `MAX_RECORD_BYTES` 40,960; `WORKOUT_EXERCISES_MAX` 40; `ROUTINE_EXERCISES_MAX` 30; `PLANNED_SETS_MAX` 20;
   - `RECIPE_INGREDIENTS_MAX` 50; `SAVED_MEAL_ITEMS_MAX` 30; `SUGGESTION_REASON_MAX` 32;
   - slot notes 500; notes 2,000; names 200;
   - `programDayIndex` at most 100,000, and `programId` and `programDayIndex` are both null or both set;
   - device names 1–100 characters;
   - `LIMITS.maxChanges` 200 and `LIMITS.maxBlobBytes` 65,536 (`LIMITS.maxBlobChars` 87,382 base64url characters),
     with the client's 413 handling in B4b.md follow-up 10. Fix §8.2 (ARCHITECTURE.md:752-753), which still says
     records stay "under 48 KiB": `MAX_RECORD_BYTES` is 40,960 plaintext bytes.

   Take the final names, values and exporting modules from `docs/notes/B1.md` (fix round 3 section, size bounds S1–S3)
   as merged. Replace the old caps still in ARCH §4.9 (recipes ≤ 100, saved meals ≤ 50).

   State the rule for features: before every write that grows a record, check the schema and `canonicalByteLength`;
   disable the action and explain why; never fail a write on size.
6. **§4.8 units and energy.**
   - `G_PER_OZ` and the `(unit, per.unit)` conversion rules as built (A1v issue 8).
   - Where `KCAL_PER_GRAM` (4/4/9) lives.
   - The 4P + 4C + 9F fallback applies only when all three macros are present. NU-4 Quick Add marks a derived energy.
7. **§4.8 gym enums (B1d).** `APPARATUS` is `rack`, `bench`, `pullUpBar`, `dipBars`; `GYM_EQUIPMENT` is `EQUIPMENT`
   without `bodyweight`, which is always available. Adding a value later needs a settings `v` bump, and for
   `APPARATUS` also a catalog `format` bump. Take the exact names from `packages/core/src/schema/common.ts`.
8. **§4.9 gym profiles (B1d; plan maker PG-8).**
   - `settings.gyms` is `{activeId, list}`: 1–`GYMS_MAX` (5) profiles with unique ids, and `activeId` is in the list.
     A `GymProfile` is `{id, name, equipment, apparatus}`: name 1–`GYM_NAME_MAX` (40) characters, unique values in
     both lists. All of `gyms` is one merge unit, added without a `v` bump. The default is one profile "Gym" with
     everything (`DEFAULT_GYM_ID` `00000000-0000-4000-8000-000000000301`). The presets (`GYM_PRESETS`,
     `GYM_PRESET_IDS`: `fullGym`, `homeGym`, `dumbbellsBench`, `bodyweight`) are UI data and are never stored.
     `settings.equipment` stays shared in v1; concurrent edits behave as KNOWN_ISSUES K27 says.
   - `workouts.gymAdapt` is `{gymId, swappedKeys, leftOutKeys} | null` (default null) and is its own merge unit; the
     two key lists are unique and disjoint, and together hold at most `ROUTINE_EXERCISES_MAX` keys.
   - `programs.schemeState.hiddenGymNotices: Uuid[]`, as `docs/task-specs/B6b-1.md` adds it.
   - In the A.5 limits table: `GYMS_MAX` 5, `GYM_NAME_MAX` 40, and the workout size bound as B1d measured it
     (20,548 B, about 20.5 kB, at 40 exercises; at most 20/11/6/4 planned sets for 12/20/30/40 slots; see
     `docs/notes/B1d.md` and the `WORKOUT_EXERCISES_MAX` doc comment).

### B. Web app and data layer (§2, §3, §5, §6)
1. **§2 and §2.1.** `features/<area>` includes `targets`. Add the `core/text` module and its import rules: it may
   import `core/schema/common.ts` and `core/units` (A1v issue 6.1). Add the `lib/log.ts` sink rule (A1v 6.2), and the
   allowed external packages per folder as actually used (A1v 6.3). Zod is imported only through
   `core/schema/zod.ts`, which sets `z.config({ jitless: true })` and re-exports `z`; ESLint bans direct `zod` imports
   in `packages/core/src` and `apps/` (B1 fix round 3; reason in D.5). The worker rule as amended in B4a D13:
   `apps/web/src/workers/**` may import installed npm packages (`comlink`, `minisearch`, `hash-wasm`, `zxing-wasm`) and
   `?url` assets, plus `lib/**`, `db/read/**`, `db/keys.ts` and `@castiron/core/*`.
2. **§3.2 catalog loader** (A1v 14.2):
   - only `catalogFoods` and `catalogExercises` are Dexie stores;
   - the word list and blocklist are fetched through the manifest by B4b's `db/keys.ts`;
   - the loader deletes rows missing from a new bundle before the `meta.catalog` swap.
3. **§3.3 routes.** Match `docs/design/ia.md`. U1 owns the `/settings` and `/settings/$section` host. Settings slugs:
   general, privacy and storage (B8); diary (B5a); training and equipment (B6a); wellbeing (B7a1).
4. **§5.1 and §10.** B4b owns `db/keys.ts`.
5. **§5.2.** `putMerged(table, record, {enqueue}?)`, as `docs/task-specs/B4a.md` deliverable 3 states it.
6. **§6 derived caches.**
   - Owners: `nutritionDaily` is B4a's (read by B5a, B7a1, B7b and B7c); `exerciseStats` is B6a's (read by B7b);
     `tdee` is B7c's.
   - Inputs: `exerciseStats` reads sets, workouts, bodyMetrics, customExercises and catalogExercises; `weeklyVolume`
     adds settings and catalogExercises; `strengthHistory` adds catalogExercises (S2 review issue 4).
   - Other owners as the committed feature specs assign them.
7. **§3.4 contributions.** A `settingsSections` entry is `{id, title, description?, Component}` with no `order`: the
   Settings host orders sections by their index in `SETTINGS_SECTION_IDS`, and an id outside that list throws in dev
   and test and is skipped with a console warning in production (U1 fix round 1).
8. **§2.1 rows added since v1.**
   - `tools/data` may also import `@castiron/core/training` (B2b's substitution check).
   - The web rows as `eslint.config.js` enforces them after B4a review fix round 1: features import `db` and `sync`
     only through `db/index.ts` and `sync/index.ts`; features and `sync/` import `workers/*` only as `import type`
     and start workers with `new Worker(new URL(…, import.meta.url))`; `ui/` imports nothing from `db`, `sync`,
     `features`, `app` or `workers`; `db/` imports nothing from `ui`, `sync`, `features`, `app` or `workers`.
9. **§2.2 ownership.** B1d: `training/gym-fit.ts` and `training/substitution.ts`, plus its additive lines in
   `schema/common.ts`, `schema/settings.ts` and `schema/workouts.ts`. B2b: `needs` in `schema/catalog.ts`,
   `substitution-catalog.test.ts` and `tools/data/**`. B5c: `text/assistant-reply.ts` (E.7). In the web app, B6a owns
   the gym state, its Settings section, the gym chip, the swap sheet, `GymSwitcher` and `GymEquipmentChecklist`;
   B6b-1 owns `programs/adapt.ts`, the start sheet, the program notice and the ON-3 equipment row.
10. **S1 follow-up 9** (`docs/notes/S1.md:179–183`):
    - §3.3: `/targets` and `/check-in` move from "progress (B7)" to "targets (B7a1, B7c)".
    - §3.4: add the row `useUpdateDeferral` | `() => string | null` | "one `<UpdateDeferralProbe>` per hook in
      `Shell.tsx`".
    - §12: add "(through `useUpdateDeferral`; the persistent toast is suppressed while a workout is active)".
    - §9.6: the lockout cap is 1 h, not 24 h (ARCHITECTURE.md line 914).
    - §8.2: a device name is 1–100 code points with no control characters (not 64).
    - §5.5: the app version comes from `__APP_VERSION__`.
11. **B7a split (S1 issue 11).** Rename B7a to B7a1 or B7a2 in ARCH, the PRD story owners and the design screen
    specs. B7a1 owns onboarding, targets, wellbeing, `lib/install.ts` and the low-intake notice; B7a2 owns
    `features/body` and `core/body/navy.ts`.
12. **§5.5 import, as B4a built it after review fix round 1** (`docs/notes/B4a.md`, "Review fixes (round 1)"): a
    bad record writes nothing and is listed in the report while the rest of the file imports; `importData` never
    throws for bad input; logical keys never end with two live rows; a record from a newer client is size-checked and
    its outbox row waits until the app updates (§4.7). Copy the final behaviour from the note and code; do not
    restate it from this list if they differ.

### C. Sync, server and crypto (§7–§10, ADR-0003, ADR-0004, ADR-0005, ADR-0007)
1. **§8–§9: every wire-contract change and divergence recorded in `docs/notes/B3.md`** (fix round 1, addendum A1–A7,
   fix rounds 2 and 3, and its "Precedence: pipeline order and handler order" section) and its reviews. This includes
   at least:
   - positional binds, the `push_batches.result` serialization and the atomic `dek_gen` guard;
   - the custom CSRF check that replaces `hono/csrf`;
   - lockouts: 15 min × 2^(k−1), capped at 1 h, and unknown usernames count too; plus the A3 lockout scope;
   - full resync with `mode=full` and `minValidSeq`;
   - the error precedence in two layers (B3.md "Precedence: pipeline order and handler order"; B4b.md follow-up
     6). After the 404 matcher and, when enabled, the Host check (403), the pipeline runs before any handler, in
     this order (`apps/server/src/app.ts:92`, `pipeline.ts`): the 426 client-version gate; the media-type check
     (400); the 1 MiB body cap (413, judged by `Content-Length` here, or while the handler streams the body); then
     the `originCheck` CSRF rule (403 `forbidden`). Then the handler runs authorization (401, before `readJson`),
     JSON and shape (400), count and blob limits (413), the stored-batch hash (422), stale key (409), quota (507) and
     conflicts. There is no 415 code;
   - pull limits of 2 MiB and 500 rows;
   - Argon2id m=65536, t=3, p=1;
   - device names of 1–100 characters;
   - account deletion with `DELETE … RETURNING`;
   - asset routing: a missing shard is a 404, never HTML 200, and the bare `/api` root returns a JSON 404;
   - static routing parity (fix rounds 2 and 3): the Worker and the Node entry share `spa.ts` and route by the same
     decoded, dot-segment-free `staticPath`; a malformed escape or a NUL is a plain `no-store` 400; an existing
     `…/index.html` redirects with 307 to its directory. The one accepted difference: an encoded name for an existing
     file (`/%64ata/manifest.json`) is a 307 to the canonical path on Workers and served directly on Node
     (`docs/KNOWN_ISSUES.md` K12);
   - the push guard: after a failed guard, the user and the session are re-checked at a fresh `now`, and 401 comes
     before 409 `stale_key` (fix round 3 #2);
   - client IP on Node (B3 F7): in ARCHITECTURE.md:915–916, the Node part becomes "On Node it is the socket address,
     unless that peer is listed in `TRUSTED_PROXIES` (exact IPs, comma-separated); then `X-Forwarded-For` is walked
     right to left past the trusted proxies. The server refuses to start if the retired `TRUST_PROXY` is set."
     ARCHITECTURE.md:940: `TRUST_PROXY` → `TRUSTED_PROXIES` (unset: trust no proxy);
   - `MIN_CLIENT_VERSION` 0.1.0.

   Where B3.md (as reviewed) and ARCH disagree, B3.md wins unless a checkpoint decision says otherwise. List each
   change in your note.
2. **§7 (A1v issue 11) and the B3 follow-ups for B4b.**
   - `pendingBatch` carries `userId` and `dekGen`. It is cleared on account transitions (sign-out, account switch,
     reset, 410 full resync) and whenever they no longer match.
   - `recordSeq` takes the maximum on replay, and replayed conflicts carry the current rows.
   - The pull cursor is each page's `nextSeq`, stored verbatim; on the last page it can be greater than every
     returned `seq` (B3.md F1, `apps/server/src/sync/pull.ts`). ARCHITECTURE.md:748 (§8.2) is stale here: it says
     "`nextSeq` is the last returned seq, or `since` when empty".
   - Also: conflict refetch, `gone` with a reason, `mode=full` on every page, the persisted full-resync flag and
     `cursorAhead`.

   Compare with `B4b.md`, and list any gap for the coordinator.
3. **Sync triggers** (A1v 14.1).
   - In ARCH §7.1: start-up, a debounced local write, `online`, becoming visible, every 5 min while visible, and a
     best-effort push on `visibilitychange` → hidden.
   - Append a dated amendment to ADR-0003 §12.
4. **ADR-0005 and §10.**
   - The passphrase separator is a single space.
   - Update ARCHITECTURE.md:951 ("joined with hyphens" → "joined with single spaces") and the example at
     `docs/design/screens/account-settings-data.md:75` to `copper lantern marrow orbit velvet cedar`, because the
     EFF list has 4 hyphenated words (B2-review.md:206).
   - The KDF parameters and the recovery kit as built.
   - The trade-offs B3 recorded: A3, and a recovery start racing a passphrase change.
   - §5 CSRF (ADR-0005:97, "Hono `csrf()`"): amend it. The server's own `originCheck` (`apps/server/src/pipeline.ts`)
     requires, on every non-GET/HEAD `/api/*` request, `Origin` equal to `ORIGIN`, or `Sec-Fetch-Site: same-origin`
     when `Origin` is absent. Hono's `csrf()` is not used because it lets JSON through. In ARCHITECTURE.md:768,
     replace "Hono `csrf()`" with "the server's own `originCheck`, not Hono `csrf()`".
5. **§17 Diagnostics, "Clear caches"** (A1v 14.3).
   - It never deletes the Workbox precache while the service worker controls the page.
   - Define what it clears: runtime caches and `foodCache`.
   - The precache changes only through a service-worker update, or an unregister followed by a reload.
6. **ADR-0004 amendment.** Append a dated Amendments section; do not rewrite the decision text:
   - lines 23–24: `apps/server/wrangler.jsonc:29-30` has `"run_worker_first": ["/api", "/api/*"]` and
     `"not_found_handling": "none"`; the Worker serves the SPA through `spa.ts` (C.1);
   - line 60: pull is bounded by 2 MiB and 500 rows (C.1), not `LIMIT 501`;
   - item 9 (line 82): `PEPPER` and `WRAP_KEY` are 32 bytes as unpadded base64url, 43 characters
     (`apps/server/src/config.ts:53`), not "base64";
   - item 10 (line 85): `npm run dev:node` → `npm run dev:server` (`npm run dev` also starts Vite);
   - item 11 (lines 87–91): Node backups are automated by B3b (coordinator decision, 2026-12-06): a nightly
     `VACUUM INTO` copy in `BACKUP_DIR` (default: a `backups` folder next to the database file), keeping
     `BACKUP_KEEP` copies (default 7; `0` turns backups off), run off the main thread. Litestream stays optional.
     Copies are named `castiron-YYYYMMDD.sqlite` by UTC date (line 89 says `backup-YYYYMMDD.sqlite`). Line 91,
     "Backups contain only ciphertext", is wrong: a copy also holds plaintext usernames and device names
     (`apps/server/migrations/0001_init.sql` lines 8 and 39), auth hashes and wrapped keys, so the operator must
     keep the folder private (`docs/task-specs/B3b.md` decisions 5 and 11, and `docs/notes/B3b.md` once B3b merges).

### D. Data pipeline and delivery (§11–§16, §18)
1. **§11: the B2 decisions.**
   - The energy fallback applies only when all three macros are present.
   - The plausibility drops happen in the ETL; copy the rules from B2.md.
   - `UPC_SHARD_COUNT` is the literal 1000 in every build, and all shards are written, so a 404 for a shard is a clean
     miss.
   - Ambiguous 8-digit codes are read as UPC-E, and 11-digit codes are recovered.
   - Restricted-circulation codes are dropped. Core `restrictedCirculationClass(gtin14)` in
     `packages/core/src/nutrition/gtin.ts` (`'restricted_regional' | 'restricted_company' | 'reserved' | null`) is
     the one GS1 classifier: the ETL drops those codes, and B5b-1's `scanCodeClass` builds on it (a scanned
     restricted code gets a calm card and never fetches). UPC number system 9 is a normal product code.
   - Plausibility bounds per 100 g (coordinator decision, B2 fix round 2): energy ≤ 950 kcal; protein,
     carbohydrate, fat, sugars and fibre each ≤ 105 g; P + C + F ≤ 115 g; sodium ≤ 40,000 mg; ×1.5 for foods per
     100 ml; energy is never clamped. Rows are validated before dedupe. B5b-1's `shouldCheckLabel` uses the same
     energy ceiling (950 kcal per 100 g, 1,425 per 100 ml).
   - The manifest has a `source` field.
   - `gPerMl`.
   - `DATA_ATTRIBUTIONS` with `licenseUrl` and `notice`.
   - Staging is crash-safe: it lives under `tools/data/.cache/staging/`, an interrupted build recovers from it, and
     `apps/web/public/data.*/` is gitignored.
2. **§12.** `workbox-expiration` is a dependency. Add the `/data/*` caching rules (A1v issue 13): `Cache-Control` for
   hashed bundles and for the manifest. Replace the deprecated `setZXingModuleOverrides` with `prepareZXingModule`
   (zxing-wasm 3.1.8; S2 review issue 25). Record the `/data` service-worker caching as B4a built it
   (`docs/notes/B4a.md`, phase 2): the precached manifest and bundles, the `upc-<release>` cache and its expiry, and
   the cleanup on `activate`. Replace "The service worker never opens IndexedDB" with "The service worker never opens
   the app's `castiron` database (Workbox's `ExpirationPlugin` keeps its own `workbox-expiration` metadata store)"
   (B4a proposal, endorsed in `docs/notes/B4a-review.md`).
3. **§15.** `npm run data:check-dist` (B2 fix round 2) is the deploy guard: the manifest's `source` is `full`, its
   `shardCount` is 1000, every file it names is present and nothing else is left in `apps/web/public/data/`. Every
   deploy path runs it first, and L1's deploy guide documents it. Add `MIN_CLIENT_VERSION` against the package
   version.
   - First deploy, ARCHITECTURE.md:1176 → "3. Add `ORIGIN` to `vars` in `wrangler.jsonc` (the server refuses to
     start without it), run `npm run data:check-dist` and `wrangler d1 migrations apply castiron --remote`, then
     `wrangler deploy`." (`apps/server/wrangler.jsonc:10-15`.)
   - Self-hosting, ARCHITECTURE.md:1179: "replicated by Litestream" → "backed up as below".
   - Backups, ARCHITECTURE.md:1180–1181 → "**Backups:** Workers: D1 Time Travel plus a documented
     `wrangler d1 export`. Node: a nightly `VACUUM INTO` copy, 7 kept by default (B3b; `BACKUP_DIR`, `BACKUP_KEEP`),
     or Litestream if the operator prefers. Records stay ciphertext, but a backup also holds plaintext usernames,
     device names, auth hashes and wrapped keys, so keep backup files private. Each user also has their own JSON
     export." (Coordinator decision, 2026-12-06; the ADR-0004 side is item C.6; the privacy wording is B3b
     decision 11.)
4. **§5.5 export.** The zip uses `fflate`, or a STORE zip for photos (B8).
5. **§13 CSP as built** (`apps/web/public/_headers`: `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`, no
   `unsafe-inline` or `unsafe-eval`).
   - Zod 4 probes `new Function("")` when it builds an object schema unless `jitless` is set, so core sets it once in
     `core/schema/zod.ts` (B1 fix round 3).
   - React Aria's `usePress` injects an inline `<style>` unless a node with id `react-aria-pressable-style` exists:
     `index.html` carries that `<meta>` sentinel and the rule lives in `styles.css` (U1; see `docs/notes/U1.md`).
   - The Playwright `cspGuard` fixture (`e2e/support/test.ts`) must report zero violations on every route; feature
     specs keep it.
   - Caching rules in `_headers`: `/` gets the shell's `Cache-Control: no-cache` like `/index.html`, so the Worker
     and the Node entry agree on it (coordinator, after B3 re-review 3; `test/routing.ts` case "the root /").
   - Also in §13: ARCHITECTURE.md:1130, "Lost or stolen device": `(AC-6)` → `(AC-4)`. AC-4 lists and revokes
     sessions; AC-6 is the 90-day recovery-kit check.
6. **§18 task graph.**
   - B4a depends on B1, B1b, B2 and U1.
   - B7a1 reads `nutritionDaily` from B4a.
   - B8 also depends on B6a, for `useActiveWorkout`.
   - Add the tasks that now exist (B1c, B1d, B2b, B3b, U1, U1f, D2, S1/S2 drafts, A1x, Q1–Q4, B5c, B7a split into
     B7a1/B7a2, and B5b and B6b split into B5b-1/B5b-2 and B6b-1/B6b-2 as in `docs/TASKS.md`) without changing the
     existing rows' meaning.
7. **§14 Testing** (table columns: layer | owner | what). ARCHITECTURE.md:1107 says "Q2 verifies each one (§14)",
   but the table has no Q2 or Q4 row.
   - E2E row (ARCHITECTURE.md:1153): replace ", and a global hook that fails a test on any console error or
     `securitypolicyviolation`" with "; U1's auto fixture `cspGuard` (`e2e/support/test.ts`, extended by U1f) fails
     any test on a CSP violation, a `console.error` or an uncaught page error unless the test declares that error;
     Q1's `e2e/support/journey.ts` adds journey checks" (coordinator decision, 2026-12-06).
   - New row: Security | Q2 | Every §13 control and ADR-0005 checked against OWASP ASVS 5.0 L2: `*.security.test.ts`
     next to the code, `e2e/security/`, `docs/security/Q2-report.md` with a first-deploy checklist.
   - New row: Performance and accessibility | Q4 | §16 budgets (`perf:*`, `e2e/perf/`), the axe sweep, keyboard and
     reflow specs in `e2e/a11y/`, `docs/qa/Q4-report.md`, `docs/qa/iphone-checklist.md`.
8. **§12, updates during a workout** (S1 review issue 14). In ARCHITECTURE.md:1101–1102, replace "During an active
   workout the toast becomes 'Update installs after your workout' in the workout bar." with "During an active
   workout the shell suppresses the update toast (B8's `useUpdateDeferral`, §3.4), `applyUpdate()` does nothing, and
   the ActiveWorkoutBar subtext reads 'Update installs after your workout' (`useUpdateWaiting()` from U1f's
   `lib/updateStatus.ts`, components.md §4.6)." Keep "Nothing reloads until the workout ends."
9. **§16 budgets as Q4 measures them** (table columns: budget | measured by | owner; sources: PRD §9 and FD-1,
   ADR-0002, `docs/task-specs/Q4.md`). Replace the rows at ARCHITECTURE.md:1189–1191 with the first three rows below,
   and add the last two:
   - LCP < 2.0 s | Lighthouse on `/today`, production build: default mobile profile and the iPhone 15 Pro
     descriptor (4G), cold and warm | Q4
   - Food search p95 < 50 ms per keystroke | Full-bundle benchmark: desktop-chromium in CI with fixtures;
     desktop-chromium and iphone-webkit for release (PRD FD-1) | B5a, Q4
   - Today and diary queries p95 < 50 ms | Seeded heavy profile (2 years, ~15k diary entries, 20k sets):
     `e2e/db-perf.spec.ts` on desktop-chromium; all three projects for release | B4a (helpers), Q4
   - Interactions p95 < 100 ms | Input to the frame that shows the result: tick a set, log a recent food, switch
     tabs, open Add Food, open the number pad (`perf:interactions`) | Q4 measures; a miss goes to the screen's
     feature task
   - Startup, no budget | Report-only (coordinator decision, 2026-12-06): median and p95 for cold and warm start
     (navigation start to Today showing data) on desktop-chromium and iphone-webkit; a finding with an owner task
     if warm-start p95 exceeds 1 s | Q4
10. **§11.1 and §11.4, catalog `needs` (B2b; plan maker PG-8).** Take these from `docs/task-specs/B2b.md`, and
    from the merged code and `docs/notes/B2b.md` if B2b has merged: each catalog exercise has
    `needs: Apparatus[]` in canonical order (default `[]`), and the catalog `format` stays 1; the committed fixtures
    hold every exercise id a substitution chain or program template names; the data build fails on a missing or
    unreachable id, a fixture that lacks one, or an unresolved audit hit; the build writes a substitution report.

### E. PRD and design docs (decisions already recorded in specs)
1. **`returnTo`.** `docs/design/screens/food.md` Route 4: add the optional `returnTo` search parameter, its rule and
   the custom-food `[Scan]` round trip, as `docs/task-specs/B5b-1.md` deliverable 1 and `B5b-2.md` deliverable 2
   state them (one validator: B5a's `safeReturnTo`, B5a.md deliverable 1).
2. **Deload trigger and copy.** `docs/PRD.md` PG-5 ("suggested on stall or fatigue") and
   `docs/design/screens/train.md` lines 18 and 71 ("stall/fatigue signals on 2 lifts"): a deload is suggested when
   the program's cadence is due or when at least 2 of core's 3 fatigue signals fire over the last 14 days; stalls only
   drive the per-exercise reset. Use the copy in `docs/task-specs/B6b-2.md` deliverable 2 ("Banner copy").
3. **Passphrase example.** The `docs/design/screens/account-settings-data.md:75` change in item C.4.
4. **Dark only (user decision, 2026-12-06; `docs/task-specs/D2.md`).** Append a dated amendment to ADR-0002: the
   styling row (line 66, "Light/dark via `prefers-color-scheme` plus a manual override (`data-theme`)") is replaced by
   one dark theme with no theme setting, no `castiron.theme` key and no `theme-init.js`; increased contrast comes from
   `prefers-contrast: more` plus the `[data-contrast='more']` mirror, and forced colours are kept. The axe line (line
   93, "in light and dark") becomes "on every primary screen". Do not rewrite the decision text.
5. **Axe gate.** `docs/PRD.md` §10 #2 (lines 340–341): replace "axe (no serious or critical issues on primary screens,
   in the dark theme)" with "axe (no violations of any impact, WCAG 2.2 A/AA tags plus best-practice, on every primary
   screen and open dialog)", as `e2e/support/test.ts` enforces. The app is dark only (E.4).
6. **Time targets.** Add one line to `docs/design/README.md` §3, which lists only tap counts: "Time targets: PRD §9
   (interactions < 100 ms, LCP < 2.0 s) and ON-2 (setup under 2 minutes); Q4 measures them."
7. **Ask your AI (FD-11, ADR-0008, `docs/task-specs/B5c.md`).**
   - §3.3: add the route row `/food/$day/ask-ai` | Ask your AI: photo, prompt, paste, review (`?section=`) |
     nutrition (B5c) | FD-11, ADR-0008.
   - §2 and §2.2: `packages/core/src/text/assistant-reply.ts` (`extractAssistantFoodLines`, `ASK_AI_PROMPT`,
     `ASK_AI_PROMPT_VERSION` = 1, `ASK_AI_REPLY_MAX` = 10,000), pure and exported from `@castiron/core/text`.
   - §13 privacy: the photo is re-encoded on the device (EXIF and GPS dropped), held in memory only, and never
     stored, synced or uploaded; the flow makes no network request; the pasted answer is untrusted plain text and is
     dropped after saving; only the diary entries and the device key `castiron.askAi.noticeSeen` persist. CSP and
     `Permissions-Policy` are unchanged, and the assistant links open with `target="_blank" rel="noopener
     noreferrer"` and no query string.
   - §19 open claims: the UNVERIFIED rows of the ADR-0008 §8 table.

## Rules
- Keep ARCH's voice and structure. Prefer exact names and values over prose.
- Add a "Changelog" section at the end of ARCH. One row per change: section, what changed, source (note, review item,
  checkpoint or commit).
- ADRs: never rewrite the decision text. Append an "Amendments" section with the date, the change and its source.
- If merged code contradicts a recorded decision, do not change either: put it under "Code/doc mismatches" in your
  note with file and line.

## Output
- `docs/ARCHITECTURE.md`, and the amendment sections of `docs/adr/0002-*.md` (item E.4), `docs/adr/0003-*.md`,
  `docs/adr/0004-*.md` (item C.6), `docs/adr/0005-*.md` and `docs/adr/0007-*.md`.
- The section E and item B.11 edits in `docs/PRD.md` and `docs/design/**`.
- `docs/notes/A1x.md`:
  - one row per item above, giving the section changed and the source;
  - open questions;
  - code/doc mismatches;
  - gaps found in B4b.md or other specs.
- Commit as `docs(arch): review amendments (A1x)` and report with `worker_done`: one or two sentences, the commit
  hash, and the counts of open questions and mismatches.

## Allowed paths
`docs/ARCHITECTURE.md`, `docs/adr/0002-*.md` and `docs/adr/0004-*.md` (amendment sections only), `docs/adr/0003-*.md`,
`docs/adr/0005-*.md`, `docs/adr/0007-*.md`, `docs/notes/A1x.md`; for section E and item B.11 only, `docs/PRD.md` and
`docs/design/**`.
