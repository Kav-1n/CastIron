# A1x — Architecture amendment pass

Common rules: `docs/task-specs/_build-common.md`. Read it, but these differences override it:
- Model: gemini-4-carbon-high (fallback: claude-opus-5-5-high). A reviewer from a different model family verifies it.
- Worktree: a new child of `Kav1n/feat-fitness-nutrition-app`, created **after B2, U1, S1 and S2 are merged** (B1 and
  B3 already are). Commit on your branch.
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
  `B2.md`, `B2-review.md`, `B3.md`, `B3-review.md` (every round), `U1.md`, `U1-review.md`, `S1.md`, `S2.md` and
  `S2-review.md` (its "A1x" rows and issues 25–26).
- Merged code, to confirm names and values: `packages/core/src/schema/**`, `packages/core/src/nutrition/macros.ts`,
  `packages/core/src/text/**`, `apps/server/src/**`, `tools/data/**`, and `apps/web/src/**` as far as merged.
- Specs that consume ARCH: `docs/task-specs/U1.md`, `B4a.md`, `B4b.md`, `B5a.md`, `B6a.md`, `B5b-1.md`, `B5b-2.md`,
  `B6b-1.md`, `B6b-2.md`, `B7a.md`, `B7b.md`, `B7c.md` and `B8.md`.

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
   general, privacy and storage (B8); diary (B5a); training and equipment (B6a); wellbeing (B7a).
4. **§5.1 and §10.** B4b owns `db/keys.ts`.
5. **§5.2.** `putMerged(table, record, {enqueue}?)`, as `docs/task-specs/B4a.md` deliverable 3 states it.
6. **§6 derived caches.**
   - Owners: `nutritionDaily` is B4a's (read by B5a, B7a, B7b and B7c); `exerciseStats` is B6a's (read by B7b);
     `tdee` is B7c's.
   - Inputs: `exerciseStats` reads sets, workouts, bodyMetrics, customExercises and catalogExercises; `weeklyVolume`
     adds settings and catalogExercises; `strengthHistory` adds catalogExercises (S2 review issue 4).
   - Other owners as the committed feature specs assign them.
7. **§3.4 contributions.** A `settingsSections` entry is `{id, title, description?, Component}` with no `order`: the
   Settings host orders sections by their index in `SETTINGS_SECTION_IDS`, and an id outside that list throws in dev
   and test and is skipped with a console warning in production (U1 fix round 1).

### C. Sync, server and crypto (§7–§10, ADR-0003, ADR-0005, ADR-0007)
1. **§8–§9: every wire-contract change and divergence recorded in `docs/notes/B3.md`** (fix round 1, addendum A1–A7,
   fix rounds 2 and 3, and its "Precedence: pipeline order and handler order" section) and its reviews. This includes
   at least:
   - positional binds, the `push_batches.result` serialization and the atomic `dek_gen` guard;
   - the custom CSRF check that replaces `hono/csrf`;
   - lockouts: 15 min × 2^(k−1), capped at 1 h, and unknown usernames count too; plus the A3 lockout scope;
   - full resync with `mode=full` and `minValidSeq`;
   - the error precedence in two layers (B3.md "Precedence: pipeline order and handler order"; B4b.md follow-up
     6). The pipeline, before any handler, runs the 426 client-version gate, the `originCheck` CSRF rule (403
     `forbidden`), the media-type check (400) and the 1 MiB body cap (413, before JSON parsing). Then the handler
     runs authorization (401, before `readJson`), JSON and shape (400), count and blob limits (413), the stored-batch
     hash (422), stale key (409), quota (507) and conflicts. There is no 415 code. Take the exact order of 426, 403
     and 400 inside the pipeline from `apps/server/src/pipeline.ts`;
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
     `docs/design/screens/account-settings-data.md:71` to `copper lantern marrow orbit velvet cedar`, because the
     EFF list has 4 hyphenated words (B2-review.md:206).
   - The KDF parameters and the recovery kit as built.
   - The trade-offs B3 recorded: A3, and a recovery start racing a passphrase change.
5. **§17 Diagnostics, "Clear caches"** (A1v 14.3).
   - It never deletes the Workbox precache while the service worker controls the page.
   - Define what it clears: runtime caches and `foodCache`.
   - The precache changes only through a service-worker update, or an unregister followed by a reload.

### D. Data pipeline and delivery (§11, §12, §15, §18)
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
   (zxing-wasm 3.1.8; S2 review issue 25).
3. **§15.** `npm run data:check-dist` (B2 fix round 2) is the deploy guard: the manifest's `source` is `full`, its
   `shardCount` is 1000, every file it names is present and nothing else is left in `apps/web/public/data/`. Every
   deploy path runs it first, and L1's deploy guide documents it. Add `MIN_CLIENT_VERSION` against the package
   version.
4. **§5.5 export.** The zip uses `fflate`, or a STORE zip for photos (B8).
5. **§13 CSP as built** (`apps/web/public/_headers`: `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`, no
   `unsafe-inline` or `unsafe-eval`).
   - Zod 4 probes `new Function("")` when it builds an object schema unless `jitless` is set, so core sets it once in
     `core/schema/zod.ts` (B1 fix round 3).
   - React Aria's `usePress` injects an inline `<style>` unless a node with id `react-aria-pressable-style` exists:
     `index.html` carries that `<meta>` sentinel and the rule lives in `styles.css` (U1; see `docs/notes/U1.md`).
   - The Playwright `trackCspViolations` check must report zero violations on every route; feature specs keep it.
   - Caching rules in `_headers`: `/` gets the shell's `Cache-Control: no-cache` like `/index.html`, so the Worker
     and the Node entry agree on it (coordinator, after B3 re-review 3; `test/routing.ts` case "the root /").
6. **§18 task graph.**
   - B4a depends on B1, B1b, B2 and U1.
   - B7a reads `nutritionDaily` from B4a.
   - B8 also depends on B6a, for `useActiveWorkout`.
   - Add the tasks that now exist (B1c, U1, S1/S2 drafts, A1x, Q1–Q4, and B5b and B6b split into B5b-1/B5b-2 and
     B6b-1/B6b-2 as in `docs/TASKS.md`) without changing the existing rows' meaning.

### E. PRD and design docs (decisions already recorded in specs)
1. **`returnTo`.** `docs/design/screens/food.md` Route 4: add the optional `returnTo` search parameter, its rule and
   the custom-food `[Scan]` round trip, as `docs/task-specs/B5b-1.md` deliverable 1 and `B5b-2.md` deliverable 2
   state them (one validator: B5a's `safeReturnTo`, B5a.md deliverable 1).
2. **Deload trigger and copy.** `docs/PRD.md` PG-5 ("suggested on stall or fatigue") and
   `docs/design/screens/train.md` lines 18 and 71 ("stall/fatigue signals on 2 lifts"): a deload is suggested when
   the program's cadence is due or when at least 2 of core's 3 fatigue signals fire over the last 14 days; stalls only
   drive the per-exercise reset. Use the copy in `docs/task-specs/B6b-2.md` deliverable 2 ("Banner copy").
3. **Passphrase example.** The `docs/design/screens/account-settings-data.md:71` change in item C.4.
4. **Dark only (user decision, 2026-12-06; `docs/task-specs/D2.md`).** Append a dated amendment to ADR-0002: the
   styling row (line 66, "Light/dark via `prefers-color-scheme` plus a manual override (`data-theme`)") is replaced by
   one dark theme with no theme setting, no `castiron.theme` key and no `theme-init.js`; increased contrast comes from
   `prefers-contrast: more` plus the `[data-contrast='more']` mirror, and forced colours are kept. The axe line (line
   93, "in light and dark") becomes "on every primary screen". Do not rewrite the decision text.

## Rules
- Keep ARCH's voice and structure. Prefer exact names and values over prose.
- Add a "Changelog" section at the end of ARCH. One row per change: section, what changed, source (note, review item,
  checkpoint or commit).
- ADRs: never rewrite the decision text. Append an "Amendments" section with the date, the change and its source.
- If merged code contradicts a recorded decision, do not change either: put it under "Code/doc mismatches" in your
  note with file and line.

## Output
- `docs/ARCHITECTURE.md`, and the amendment sections of `docs/adr/0002-*.md` (item E.4), `docs/adr/0003-*.md`,
  `docs/adr/0005-*.md` and `docs/adr/0007-*.md`.
- The section E edits in `docs/PRD.md` and `docs/design/**`.
- `docs/notes/A1x.md`:
  - one row per item above, giving the section changed and the source;
  - open questions;
  - code/doc mismatches;
  - gaps found in B4b.md or other specs.
- Commit as `docs(arch): review amendments (A1x)` and report with `worker_done`: one or two sentences, the commit
  hash, and the counts of open questions and mismatches.

## Allowed paths
`docs/ARCHITECTURE.md`, `docs/adr/0002-*.md` (amendment section only), `docs/adr/0003-*.md`, `docs/adr/0005-*.md`,
`docs/adr/0007-*.md`, `docs/notes/A1x.md`; for section E only, `docs/PRD.md` and `docs/design/**`.
