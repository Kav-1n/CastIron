VERDICT: FIX NEEDED

# B1 Independent Review — Core Schemas and Sync Primitives

- **Branch reviewed:** `Kav1n/b1-core-schemas` at `bba08a1` (merge base `ae55259` on `Kav1n/feat-fitness-nutrition-app`, 45 changed files, +6,978 / −5; 25 non-merge commits since `205cc25` across original build + fix rounds 1 & 2).
- **Author model:** `claude-opus-5-5-high`. **Reviewer:** independent model family (Gemini). **Date:** 2026-12-06.
- **Summary of findings:** **1 blocker, 3 major, 5 minor, 1 nit** (10 issues total). No deliverables are missing and `npm run ci` is green, but four correctness/integration issues (1 blocker, 3 major) must be fixed before B4a/B4b/B7 build on this API. Every bug claim below was empirically reproduced with runnable Vitest / ESLint probes that were deleted afterwards.

---

## `npm run ci` result

**Green (`EXIT 0`) on the first run** in 3m18s (no port-4310 collision; `E2E_PORT` override was not needed):
- **Prettier (`format:check`):** clean.
- **ESLint (`lint`):** 0 errors, 0 warnings (`--max-warnings 0`).
- **Typecheck:** `@castiron/server`, `@castiron/web`, `@castiron/core`, `@castiron/data`, root `tsconfig.json`, and `e2e/tsconfig.json` all clean.
- **Vitest + v8 coverage (`test:coverage`):** 26 test files, **603 passed** (32.17s).
  - All files: `98.24%` stmts, `93.22%` branches, `99.72%` funcs, `99.65%` lines.
  - `packages/core/src/schema`: `99.66%` stmts, `98.75%` branches, `100%` funcs, `99.62%` lines (`schema/tables/*`: `100%` across all metrics).
  - `packages/core/src/sync`: `99.62%` stmts, **`95.43%` branches** (gate ≥ 90%), `100%` funcs, **`100%` lines** (gate ≥ 90%).
- **Build (`apps/web` + SW):** clean (`precache 13 entries, 341.28 KiB`).
- **Playwright E2E (`e2e`):** **27 passed** (22.1s) across `desktop-chromium`, `iphone-webkit`, and `desktop-webkit`.
- **`npm audit --audit-level=high`:** exit 0 (4 pre-existing moderate advisories in `vite-plugin-pwa → workbox-build → glob → minimatch`).

```text
 Test Files  26 passed (26)
      Tests  603 passed (603)
All files          |   98.24 |    93.22 |   99.72 |   99.65 |
 ...ore/src/schema |   99.66 |    98.75 |     100 |   99.62 |
 .../schema/tables |     100 |      100 |     100 |     100 |
 .../core/src/sync |   99.62 |    95.43 |     100 |     100 |
...
  27 passed (22.1s)
4 moderate severity vulnerabilities
EXIT 0
```

---

## Issues (most severe first)

### 1. `CustomMacros` in `targets.ts` is incompatible with B1b's merged `macroTargets` / `proposeCheckIn`
- **Severity:** **blocker**
- **Location:** `packages/core/src/schema/tables/targets.ts:32-55` (vs `packages/core/src/nutrition/macros.ts:41-43,85-94` and `packages/core/src/nutrition/checkin.ts:118,274-284`)
- **What is wrong:**
  - `ARCHITECTURE.md` §4.9 (line 449) writes `macros {preset, custom, leanMassMode}` without spelling out the keys inside `custom`.
  - B1 defined `CustomMacros` in `targets.ts:32-35` as `{ proteinGPerKg: z.number().min(0.8).max(4), fatPct: z.number().min(0).max(100) }`.
  - B1b (already reviewed and merged into this branch at `c91ddb1`) defined `MacroInput['custom']` in `nutrition/macros.ts:42` as `{ proteinPct: number; carbsPct: number; fatPct: number } | null` summing to 100 (`Math.abs(proteinPct + carbsPct + fatPct - 100) <= 1e-6`), and `proposeCheckIn` (`checkin.ts:118,274-282`) forwards `input.macros` straight to `macroTargets`.
  - Any `targets` record with `preset: 'custom'` that passes `Targets` schema validation fails TypeScript compilation when passed to `proposeCheckIn` / `macroTargets` and returns `null` (`{ status: 'invalid' }`) at runtime; conversely, `{ proteinPct: 30, carbsPct: 40, fatPct: 30 }` fails `Targets.safeParse`.
  - In addition, `{ proteinGPerKg: 4, fatPct: 100 }` in `targets.ts` has no energy-budget invariant: for a 100 kg user on a 1,500 kcal target, protein (1,600 kcal) + fat (1,500 kcal) = 3,100 kcal > 1,500 kcal, leaving −400 g of carbs.
- **Evidence** (verified in Vitest probe):
  ```ts
  // Passes TargetsFields.safeParse, but macroTargets(...) returns null:
  TABLES.targets.fields.safeParse({
    ...TARGETS_DEFAULTS,
    macros: { preset: 'custom', custom: { proteinGPerKg: 2, fatPct: 30 }, leanMassMode: false },
  }).success; // => true
  macroTargets({ ..., preset: 'custom', custom: { proteinGPerKg: 2, fatPct: 30 } as never }); // => null

  // Satisfies macroTargets(...), but TargetsFields.safeParse rejects it:
  TABLES.targets.fields.safeParse({
    ...TARGETS_DEFAULTS,
    macros: { preset: 'custom', custom: { proteinPct: 30, carbsPct: 40, fatPct: 30 }, leanMassMode: false },
  }).success; // => false
  ```
- **Suggested fix:**
  - Align `CustomMacros` in `packages/core/src/schema/tables/targets.ts` (plus `customMacrosArb` in `testing/arbitraries.ts:304-307` and `tables.test.ts:290-326`) with B1b's merged contract:
    ```ts
    export const CustomMacros = z
      .looseObject({
        proteinPct: z.number().min(0).max(100),
        carbsPct: z.number().min(0).max(100),
        fatPct: z.number().min(0).max(100),
      })
      .superRefine((c, ctx) => {
        if (Math.abs(c.proteinPct + c.carbsPct + c.fatPct - 100) > 1e-6) {
          ctx.addIssue({ code: 'custom', path: ['carbsPct'], message: 'Macro percentages must sum to 100' });
        }
      });
    ```
  - (If the coordinator instead prefers `proteinGPerKg + fatPct`, B1b's `macros.ts` and `checkin.ts` must be updated in a coordinated follow-up; changing `targets.ts` avoids touching the already-reviewed B1b math.)

---

### 2. Unconstrained `fieldHlc` keys allow Zod-valid records whose `merge()` fails `parseRecord`, splits write groups, and violates idempotence and `merge(a, stamp(a)) = stamp(a)`
- **Severity:** **major**
- **Location:** `packages/core/src/schema/envelope.ts:50,86-111`, `packages/core/src/schema/define.ts:53-86`, `packages/core/src/sync/merge.ts:55-60,97-116`, `packages/core/src/sync/stamp.ts:140`
- **What is wrong:**
  - **(a) Non-`deleted` envelope keys (`id`, `v`, `fieldHlc`, `hlc`, `updatedAt`) and malformed colon keys (`a:b`, `g:`) in `fieldHlc`:** `FieldHlc` (`envelope.ts:50`) is `z.record(z.string().min(1).max(UNIT_NAME_MAX), Hlc)`, and `checkEnvelope` (`envelope.ts:87`) validates `!isFieldName(key)` only on `Object.keys(envelope)`, never on `Object.keys(envelope.fieldHlc)`. If valid record `a` carries `fieldHlc: { deleted: H1, 'g:placement': H1, amount: H1, id: H99 }, hlc: H99` (`parseRecord` returns `ok: true`) and valid record `b` has `hlc: H2 < H99`:
    1. `unitNames` (`merge.ts:58`) filters out `id` (`!isEnvelopeKey(unit)`), so `merged.fieldHlc` has max `H2`, while `merge.ts:115` sets `merged.hlc = maxHlc(ua.hlc, ub.hlc) = H99` (falsifying line 114's comment). **`parseRecord('waterLogs', merged)` fails** (`hlc must equal the largest fieldHlc value`), quarantining pulled records into `foreign` (§7.2) or aborting `putMerged` (§5.2).
    2. **Idempotence fails** on valid records: `merge('waterLogs', a, a)` strips `fieldHlc.id` and fails `parseRecord`.
    3. **`merge(a, stamp(a, …)) = stamp(a, …)` fails:** `stamp.ts:140` copies `{ ...p.fieldHlc }` (retaining `fieldHlc.id`), whereas `merge` strips it.
  - **(b) Grouped member field names in `fieldHlc` split write groups during `merge()`:** Neither `withEnvelope` / `defineTable` nor `unitNames` (`merge.ts:57-59`) rejects or ignores a raw grouped field name (such as `'measure'` on `bodyMetrics`, `'status'` on `workouts`, or `'totals'`/`'unit'` on `diaryEntries`) inside `fieldHlc`. Because `'measure'` sorts after `'g:metric'` in `merge.ts:97` (`units.sort()`) and `unitKeys('bodyMetrics', 'measure')` returns `['measure']`, `merge` first applies `g:metric` from one side and then **overwrites `measure` alone** from the other side — breaking the cross-field invariant inside `g:metric`!
- **Evidence** (both reproduced in Vitest probe):
  ```ts
  // (a) Envelope key in fieldHlc:
  const a = { id: ID, v: 1, deleted: false, day: '2026-12-06', loggedAt: 1,
    amount: { value: 250, unit: 'ml' },
    fieldHlc: { deleted: h(1), 'g:placement': h(1), amount: h(1), id: h(99) }, hlc: h(99), updatedAt: 10 };
  const b = { ...a, loggedAt: 2, fieldHlc: { deleted: h(2), 'g:placement': h(2), amount: h(2) }, hlc: h(2) };
  parseRecord('waterLogs', a).ok;                          // => true
  parseRecord('waterLogs', b).ok;                          // => true
  parseRecord('waterLogs', merge('waterLogs', a, b)).ok;   // => false! (hlc !== maxFieldHlc)
  canonicalJson(merge('waterLogs', a, a)) === canonicalJson(a); // => false!
  canonicalJson(merge('waterLogs', a, stamp('waterLogs', a, next, h(5), NODE_A, 30).record))
    === canonicalJson(stamp('waterLogs', a, next, h(5), NODE_A, 30).record); // => false!

  // (b) Grouped field name 'measure' in bodyMetrics.fieldHlc splits g:metric:
  // a: kind='weight', measure=80 kg, fieldHlc={ ..., 'g:metric': h(1), measure: h(99) }, hlc=h(99) -> parseRecord ok: true
  // b: kind='waist',  measure=80 cm, fieldHlc={ ..., 'g:metric': h(50) },                hlc=h(50) -> parseRecord ok: true
  const m = merge('bodyMetrics', a, b);
  // => m.kind === 'waist', m.measure === { value: 80, unit: 'kg' } ("waist in kg"!)
  parseRecord('bodyMetrics', m).ok; // => false! ("A waist is measured in cm or in")
  ```
- **Suggested fix:**
  1. In `checkEnvelope` (`envelope.ts:86-111`), validate every key `k` of `envelope.fieldHlc`: reject `k !== DELETED_UNIT && isEnvelopeKey(k)` and require `isFieldName(k) || isGroupName(k)` (rejecting `id`, `hlc`, `v`, `a:b`, `g:`, `g:a:b` for all versions, `newer: true` included).
  2. In `defineTable` / `withEnvelope` (for records at `v === def.version`), reject any `fieldHlc` key `k` where `isGroupName(k) ? !Object.hasOwn(writeGroups, k) : mergeUnitOf(table, k) !== k` so a grouped member field name like `'measure'` or `'status'` can never appear in `fieldHlc`.
  3. Defensively in `merge.ts` (`unitNames`, line 57, and `hlc`, line 115) and `stamp.ts` (line 140): filter `fieldHlc` keys to valid merge units (`k === DELETED_UNIT || (!isEnvelopeKey(k) && (isGroupName(k) ? groupFields(table, k) !== null || record.v > TABLES[table].version : mergeUnitOf(table, k) === k))`), and set `hlc: maxFieldHlc(fieldHlc) ?? maxHlc(ua.hlc, ub.hlc)`.

---

### 3. `parseRecord` does not apply `defaults` before validating `def.record`, quarantining all records that predate an additive field (§4.7)
- **Severity:** **major**
- **Location:** `packages/core/src/schema/registry.ts:107-124`
- **What is wrong:**
  - Per `ARCHITECTURE.md` §4.7, an additive field with a default in `TABLES[table].defaults` does **not** bump `v` (`v` stays `1`), while every field in `<tableShape>` is required (no `.optional()`, §4.1).
  - On Pull (`§7.2`, and the author's own pull snippet in `docs/notes/B1.md:306`) and Import (`§5.5`), every incoming record is passed to `parseRecord(table, incoming)`, and any `{ ok: false }` result is quarantined into `foreign` or rejected.
  - `parseRecord` (`registry.ts:119`) runs `def.record.safeParse(value)` on the raw `value` without calling `applyDefaults(table, value)`. Consequently, **every `v: 1` record written before an additive field existed fails `parseRecord` with `kind: 'invalid'`** when pulled from a peer on an older build or imported from a backup!
  - (`stamp.test.ts:483-488` tested `parseRecord('settings', onA)` only *after* `editUnits` had already spread `applyDefaults`, missing `parseRecord` on `predating(fresh, 'freshnessResets')` itself.)
- **Evidence** (reproduced in Vitest probe using `stamp.test.ts`'s exact `predating(fresh, 'freshnessResets')` fixture):
  ```ts
  const { freshnessResets: _, ...withoutField } = fresh;
  const { freshnessResets: __, ...fieldHlc } = fresh.fieldHlc;
  const oldRemote = { ...withoutField, fieldHlc, hlc: maxFieldHlc(fieldHlc) ?? fresh.hlc };
  parseRecord('settings', oldRemote);
  // => { ok: false, error: RecordParseError("settings: invalid record: freshnessResets: Invalid input: expected record, received undefined") }
  ```
- **Suggested fix:**
  - In `parseRecord` (`registry.ts:118-123`), apply table defaults once `envelope.data.v === def.version`:
    ```ts
    const defaulted = applyDefaults(table, value as Record<string, unknown>);
    const parsed = schema.safeParse(defaulted);
    ```
  - Because `applyDefaults` copies missing top-level defaults without adding `fieldHlc` entries, A1v #4.3's unstamped-default merge rule is completely preserved (`unitHlc` remains `undefined`, so any explicit write on another device still wins), and `result.record` is sound with respect to TypeScript's `TableRecord<T>` type.
  - Document in `docs/notes/B1.md` ("How B4a calls this" pull snippet, line 306) that B4b's §7.2 outbox-cleanup check compares `canonicalJson(merged) === canonicalJson(parsed.record)` (the defaulted remote record) so pulling a pre-additive-field record does not spuriously enqueue an outbox push.

---

### 4. `hlcArb` generates `HLC_MAX_MS` (`9999999999999-ffff-…`), violating A1v #4.2 and making `stamp.test.ts` (and B4a/B4b consumers) a flaky `HlcError` overflow trap
- **Severity:** **major**
- **Location:** `packages/core/src/testing/arbitraries.ts:70-76`, `packages/core/src/sync/stamp.test.ts:61,90`
- **What is wrong:**
  - `A1v.md` #4.2 explicitly required `testing/arbitraries.ts` to bound `ms < MAX_HLC_MS` so `succ` and `tick` always have headroom.
  - `hlcArb` (`arbitraries.ts:72`) instead generates `fc.integer({ min: 0, max: 9_999_999_999_999 })` (`HLC_MAX_MS`) and `counter` up to `0xffff`.
  - In `hlc.test.ts:199`, the author added `fc.pre(!h.startsWith(`${String(HLC_MAX_MS)}-ffff`))` to avoid crashing `succ`, **but `stamp.test.ts:61` and `:90` pass `hlcArb` directly as `clock`** alongside `now` from `epochMsArb` (`<= 4_102_444_800_000 < HLC_MAX_MS`), and `@castiron/core/testing` exports `hlcArb` for B4a and B4b. Whenever `fast-check`'s boundary bias samples `(HLC_MAX_MS, 0xffff)` for `clock`, `tick(clock, now)` throws `HlcError: HLC overflow: ms would pass the 13-digit maximum`.
- **Evidence** (reproduced in Vitest probe):
  ```ts
  // fast-check's boundary bias actually samples ms === HLC_MAX_MS:
  fc.sample(hlcArb, { numRuns: 500, seed: 42 }).some((s) => parseHlc(s).ms === HLC_MAX_MS); // => true

  const maxClock = formatHlc({ ms: HLC_MAX_MS, counter: 0xffff, nodeId: NODE_A });
  stamp('waterLogs', null, { id: ID, day: '2026-12-06', loggedAt: 1, amount: { value: 250, unit: 'ml' } },
    maxClock, NODE_B, 1_765_000_000_000);
  // => throws HlcError: HLC overflow: ms would pass the 13-digit maximum
  ```
- **Suggested fix:**
  - Change `hlcArb` in `packages/core/src/testing/arbitraries.ts:72` to `fc.integer({ min: 0, max: HLC_MAX_MS - 1 })` (leaving 65,537 increments of headroom for `succ` and multi-step `tick` sequences while still exercising 13-digit timestamps and `0xffff` counter carries into `HLC_MAX_MS`), and remove the `fc.pre` guard in `hlc.test.ts:199`.

---

### 5. `settings.freshnessResets` uses closed `z.partialRecord(Muscle, EpochMs)`, rejecting unknown future muscle keys
- **Severity:** **minor**
- **Location:** `packages/core/src/schema/tables/settings.ts:160`
- **What is wrong:**
  - For `Nutrients` (`common.ts:299`) and `NutrientName` in `settings.diary.microsShown` (`common.ts:293`), the schemas deliberately validate keys by pattern (`NUTRIENT_KEY_RE`) rather than `z.enum(NUTRIENT_KEYS)` so keys introduced by a newer client survive round-trips (§4.1).
  - `freshnessResets: z.partialRecord(Muscle, EpochMs)` rejects any key outside v1's 17 `MUSCLES` (`tables.test.ts:504`). If a later client adds a muscle slug without bumping `settings.v`, an older v1 client will reject the entire `settings` singleton on pull and quarantine it into `foreign`. (Verified in probe: `z.partialRecord` in Zod 4.6.7 *does* reject `{ chest: undefined }`, so `undefined` values cannot reach `canonicalJson`.)
- **Suggested fix:**
  - Either validate `freshnessResets` with `z.record(z.string().regex(/^[a-z][a-z-]{0,31}$/), EpochMs)` (matching `Nutrients`'s forward-compatible key pattern) or document in `settings.ts` and `ARCHITECTURE.md` §4.7 that adding a member to `MUSCLES` requires bumping `v` on `settings` and `customExercises`.

---

### 6. `eslint.config.js` `coreImportRules` relative-path regexes are bypassed by `./../` and `../../src/`
- **Severity:** **minor**
- **Location:** `eslint.config.js:58-85,108,130-144`
- **What is wrong:**
  - `escape = '(\\.\\./)+'` in `coreImportRules` (`eslint.config.js:108`) assumes every cross-module relative import starts directly with `../` and immediately names the target module. Imports starting with `./../` or climbing through `../../src/` do not match `^(\.\./)+(forbidden)` or `^(\.\./)+schema/...`.
  - Also, `CORE_IMPORT_RULES` (`eslint.config.js:58-85`) does not ban `fast-check`, so a `.ts` file in `packages/core/` outside the 7 `CORE_MODULE_RULES` subdirectories could import `fast-check`.
- **Evidence** (verified with a temporary real file `packages/core/src/text/zz-probe-bypass.ts`, deleted after run):
  ```ts
  import { parseRecord } from './../schema/registry.ts';
  import { tick } from '../../src/sync/hlc.ts';
  export const bypass = [parseRecord, tick];
  // `npx eslint packages/core/src/text/zz-probe-bypass.ts` -> EXIT 0 (0 errors, 0 warnings)!
  ```
- **Suggested fix:**
  - Add a pattern to `coreImportRules` banning non-canonical relative paths (`^\./\.\.` and `(^|/)(packages/core/)?src/`), block escaping above `packages/core/src` (`(^|/)tools/`), and add `'fast-check'` to `CORE_IMPORT_RULES.paths` (the test/`testing/` block at lines 251–260 already overrides `no-restricted-imports` to allow `fast-check`).

---

### 7. Missing intra-group `superRefine` checks on `exercisePrefs` (`g:pause`) and `workouts` (`g:source`), plus `programDayIndex <= 1000` cap
- **Severity:** **minor**
- **Location:** `packages/core/src/schema/tables/exercisePrefs.ts:15-34`, `packages/core/src/schema/tables/workouts.ts:52-55,70-78`, `packages/core/src/testing/arbitraries.ts:441-442,534-535`
- **What is wrong:**
  - Fix round 2 added write groups `exercisePrefs` `g:pause: ['progressionPaused', 'pausedReason']` and `workouts` `g:source: ['routineId', 'programId', 'programDayIndex']` per A1v #5, and `merge.test.ts:347` is titled *"never unpaused with a reason"*, yet neither table schema enforces the intra-group rule (`!progressionPaused && pausedReason !== null` on `exercisePrefs`; `programId === null && programDayIndex !== null` on `workouts`), and `arbitraries.ts` generates both nonsensical combinations. Since each pair sits inside a single merge unit, enforcing these rules in `superRefine` is completely merge-safe.
  - `workouts.programDayIndex` (`workouts.ts:55`) is capped at `.max(1000)`, which a user logging daily workouts on one long-running program hits in 2.74 years.
- **Suggested fix:**
  - Add `superRefine` on `exercisePrefs` rejecting `!pref.progressionPaused && pref.pausedReason !== null` and on `workouts` rejecting `(workout.programId === null) !== (workout.programDayIndex === null)` (or `workout.programId === null && workout.programDayIndex !== null`), update `exercisePrefArb` and `workoutArb`, and raise `programDayIndex` max to `100_000` (or `z.int().min(0)`).

---

### 8. `dedupeLogicalKeys` inspects keys and `hlc` before upcasting, and does not guard against duplicate `id`s in input
- **Severity:** **minor**
- **Location:** `packages/core/src/sync/logical-keys.ts:40-66`
- **What is wrong:**
  - Unlike `stamp` (`stamp.ts:114`) and `merge` (`merge.ts:95-96`), `dedupeLogicalKeys` checks `Object.hasOwn(record, keyField)`, sorts `byWinOrder`, and compares `canonicalJson(winner) !== canonicalJson(first)` *before* upcasting (`merge` on line 58 upcasts `winner` and `loser` partway through). Once a logical-key table bumps `v` in a future release and Dexie holds lazily un-upcast records (§4.7), `byWinOrder` and `changed` compare pre-upcast records against post-upcast records.
  - If a caller passes an array containing two entries with the same `id` (e.g. during an un-deduplicated import buffer), `rest` includes `winner.id`, instructing the caller to delete the winner itself.
- **Suggested fix:**
  - Fold duplicate `id`s via `merge` (or `Map` by `id`) at entry, and run `upcast(table, record)` on records with `record.v <= def.version` before reading `keyField`, sorting `byWinOrder`, and computing `changed`.

---

### 9. Property-test arbitraries never collide on unknown fields (`P < 1.3 × 10⁻⁸`), never test partial `fieldHlc` or `v > 1`, and `hlc.test.ts` omits `succ` overflow
- **Severity:** **minor**
- **Location:** `packages/core/src/testing/arbitraries.ts:575-579,616-633`, `packages/core/src/sync/hlc.test.ts:187-208`
- **What is wrong:**
  - **Arbitrary collision rates measured across `arbitraries.ts`:**
    - Same `id`: **100%** via `sameIdRecordsArb`.
    - Overlapping known units: **100%**.
    - Tombstones (`deleted: true`): **50%** per record (`25%` live/dead conflict per pair).
    - Equal unit HLCs (`nearHlcArb` has `4 ms × 3 counters × 3 nodeIds = 36` values): **`2.78%` (`1/36`) per unit**, i.e. **`8.1%` (`U=3`) to `30.7%` (`U=13`) per pair** (`~3–12` ties per 40-run table suite); same `(ms, counter)` with different `nodeId`: **`5.56%` (`1/18`) per unit**.
    - Backwards wall clock in `merge(a, stamp(a, …))` (`merge.test.ts:64-86`): `now < a.updatedAt` in **`~50%`** of runs; `now < parseHlc(a.hlc).ms` in **`~43%`** of runs; **far-future unit HLC (`> clock + 24 h`): `0%`** in the property test (only 1 unit test in `stamp.test.ts:145`).
    - **Colliding unknown fields (`x_*`): `< 1.3 × 10⁻⁸` (`~0%`)!** `unknownFieldsArb` draws keys from `fc.stringMatching(/^[a-z]{1,6}$/)` (`321,272,406` keys), so two records in `merge.test.ts` never share an unknown key in 40 runs.
    - **Missing `fieldHlc` entries** on present fields: **`0%`** in `recordArb`.
    - **`v > 1` raw merges:** **`0%`** in `recordArb`.
  - Also, `hlc.test.ts` tests `tick` overflow at `9999999999999-ffff-…` (`line 98`) but omits `expect(() => succ('${HLC_MAX_MS}-ffff-...', NODE)).toThrow(HlcError)`.
- **Suggested fix:**
  - Draw `unknownFieldsArb` keys with `fc.oneof(fc.constantFrom('x_a', 'x_b', 'x_c'), fc.stringMatching(/^[a-z]{1,6}$/).map((s) => `x_${s}`))` so unknown fields genuinely collide in `merge` properties, add a property covering partial `fieldHlc` / `v > 1` / far-future causal stamps, and add the `succ` overflow test in `hlc.test.ts`.

---

### 10. Minor API note / naming discrepancies (`TableDef.singletonId` in `docs/notes/B1.md`, `HLC_MAX_MS` vs `MAX_HLC_MS`)
- **Severity:** **nit**
- **Location:** `docs/notes/B1.md:147`, `packages/core/src/sync/hlc.ts:9,26`
- **What is wrong:**
  - `docs/notes/B1.md:147` states `TableDef` has `singletonId`, whereas `define.ts:12-36` has `fieldNames` and no `singletonId` (singleton ids live in `SINGLETON_TABLES` in `registry.ts`). B4a uses `docs/notes/B1.md` as its hand-off reference.
  - `hlc.ts:9` names the ceiling constant `HLC_MAX_MS` (A1v #4.2 wrote `MAX_HLC_MS`) and throws `HlcError` for both malformed inputs and counter overflow without a `.reason` property.
- **Suggested fix:**
  - Replace `and singletonId` with `and fieldNames` in `docs/notes/B1.md:147`, and either export `MAX_HLC_MS = HLC_MAX_MS` (or use `HLC_MAX_MS` when updating `ARCHITECTURE.md` §4.3) and optionally add `readonly reason: 'malformed' | 'overflow'` on `HlcError`.

---

## Missing deliverables

**None.** All 14 deliverables in `docs/task-specs/B1.md` are present under allowed paths (`git diff --stat` shows 0 edits outside B1's allowed files; `sync/protocol.ts`, `schema/catalog.ts`, `nutrition/`, `training/`, `body/`, `text/`, and coordinator-owned docs are untouched).

---

## Write groups and `superRefine` audit (Do 7)

`WRITE_GROUPS` matches the A1v #5 table (`g:` prefixed):
- `diaryEntries`: `'g:placement': ['day', 'loggedAt', 'sectionId']`, `'g:nutrition': ['foodKey', 'source', 'name', 'brand', 'qty', 'unit', 'portionLabel', 'per', 'resolvedQty', 'portions', 'totals']`
- `waterLogs`: `'g:placement': ['day', 'loggedAt']`
- `bodyMetrics`: `'g:placement': ['day', 'loggedAt']`, `'g:metric': ['kind', 'measure']`
- `workouts`: `'g:placement': ['day', 'startedAt']`, `'g:lifecycle': ['status', 'endedAt']`, `'g:source': ['routineId', 'programId', 'programDayIndex']`
- `exercisePrefs`: `'g:pause': ['progressionPaused', 'pausedReason']`
- All other 11 tables: `{}`

Every refinement in `packages/core/src/schema/` and the merge unit(s) it reads:

| File:line | Schema / helper | Fields read | Merge unit(s) read | Merge-safe? |
|---|---|---|---|---|
| `common.ts:76` | `Day.refine(isDay)` | scalar `Day` | 1 unit | Yes |
| `common.ts:122` | `YearMonth.refine(...)` | scalar `YearMonth` | 1 unit | Yes |
| `common.ts:420` | `checkNutritionSnapshot` (`diaryEntries`, `SnapshotItem`) | `source`, `foodKey`, `per`, `resolvedQty`, `portions`, `unit`, `portionLabel` | `g:nutrition` (in `diaryEntries`); `ingredients` (`recipes`); `items` (`savedMeals`) — always 1 unit | Yes (once Issue 2b is fixed) |
| `envelope.ts:114,125` | `checkEnvelope` | top-level keys, `fieldHlc`, `hlc` | Envelope | **No until Issue 2a is fixed** (`fieldHlc` envelope keys break `hlc === maxFieldHlc`) |
| `customFoods.ts:38,40` | `checkCustomFood` | `portions[].label` | `portions` (1 unit) | Yes |
| `recipes.ts:30,32` | `checkRecipe` | `ingredients[].id` | `ingredients` (1 unit) | Yes |
| `savedMeals.ts:27,29` | `checkSavedMeal` | `items[].id` | `items` (1 unit) | Yes |
| `bodyMetrics.ts:43` | `BodyMeasure` | `measure.{unit,value}` | `g:metric` (1 unit) | Yes |
| `bodyMetrics.ts:76,78` | `checkBodyMetric` | `kind`, `measure.unit` | `g:metric` (1 unit) | **No until Issue 2b is fixed** (`fieldHlc.measure` splits `g:metric`) |
| `targets.ts:46` | `MacroSettings` | `macros.{preset,custom}` | `macros` (1 unit) | Yes |
| `targets.ts:84` | `checkSingletonId` | `id` | Envelope `id` (`merge` requires equal `id`) | Yes |
| `settings.ts:87` | `DiaryPrefs` | `diary.{sections,microsShown}` | `diary` (1 unit) | Yes |
| `settings.ts:137` | `EquipmentProfile` | `equipment.bars` | `equipment` (1 unit) | Yes |
| `settings.ts:166` | `checkSingletonId` | `id` | Envelope `id` | Yes |
| `slots.ts:49` | `RepRange` | `reps.{min,max}` | `exercises` (1 unit) | Yes |
| `workouts.ts:82,84` | `checkWorkout` | `exercises[].key`; `status`, `endedAt` | `exercises` (1 unit); `g:lifecycle` (1 unit) | Yes (once Issue 2b is fixed) |
| `routines.ts:50,52` | `checkRoutine` | `exercises[].key` | `exercises` (1 unit) | Yes |
| `programs.ts:20` | `WeekdaySchedule` | `schedule.days` | `schedule` (1 unit) | Yes |
| `customExercises.ts:28` | `MuscleTargets` | `muscles.{primary,secondary}` | `muscles` (1 unit) | Yes |

---

## Schemas vs `ARCHITECTURE.md` §4.9 (Do 8)

Checked all 16 tables field by field:
- `z.looseObject` is used on every object schema at every nesting depth (including `measure`, `Portion`, `NutrientBasis`, `NutritionSnapshot`, `SnapshotItem` via `.extend()`, `DailyTargets`, `DiaryEntryGroup`, `CustomFoodBasis`, `TdeeEstimate`, `CheckInInputs`, `CustomMacros`, `MacroSettings`, `Profile`, `UnitPrefs`, `DiarySection`, `DiaryPrefs`, `TrainingPrefs`, `RestDefaults`, `Bar`, `PlateStock`, `EquipmentProfile`, `PlannedSet`, `RepRange`, `Suggestion`, `WorkoutExercise`, `Progression`, `RoutineExercise`, `WeekdaySchedule`, `RotationSchedule`, `MuscleTargets`). Probe confirmed nested unknown keys survive `safeParse` round-trips, including inside `SnapshotItem` and `ProgramSchedule`'s `z.discriminatedUnion`.
- No optional keys exist anywhere except `Nutrients` (and `settings.freshnessResets`, which uses `z.partialRecord` — verified in probe to reject `{ chest: undefined }` and require absent keys).
- Singleton IDs (`settings`, `targets`), logical keys (`dayStatus.day`, `exercisePrefs.exerciseId`), and `version: 1` match §4.1, §4.9, and §4.10.

Every disagreement between the schemas and literal `ARCHITECTURE.md` §4.4 / §4.9 text:
1. **`targets.macros.custom` (`targets.ts:32`):** §4.9 leaves `custom` untyped; B1 wrote `{ proteinGPerKg, fatPct }` while B1b wrote `{ proteinPct, carbsPct, fatPct }`. **B1b is right (already merged) — fix `targets.ts` (Issue 1).**
2. **`checkIns.goal: Goal` (`checkIns.ts:37`):** absent in §4.9; added per A1v #7 for `TG-7`. **Schema is right — update §4.9.**
3. **`workouts.exercises[].target.sets: PlannedSet[]` (`workouts.ts:40`):** §4.9 wrote `target: {sets, suggestion}` ambiguously; schema snapshots `PlannedSet[]` (`<= 20`) per A1v #7. **Schema is right — update §4.9.**
4. **`PlannedSet.distance: Measure(m|km|mi, > 0) | null` (`slots.ts:64`):** omitted in §4.9 `routines.exercises[].sets`; added per A1v #7 for `distanceTime` exercises. **Schema is right — update §4.9.**
5. **`settings.freshnessResets` (`settings.ts:160`):** absent in §4.9; added as a top-level field (default `{}`) per coordinator decision for `PR-3`. **Schema placement is right (subject to Issue 5) — update §4.9.**
6. **`settings.training.readinessPrompt: boolean` (`settings.ts:102`):** absent in §4.9; added (default `false`) per D1 / `TR-10`. **Schema is right — update §4.9.**
7. **`WRITE_GROUPS` (`groups.ts`):** `g:` prefix on all groups plus `bodyMetrics` `g:metric`, `workouts` `g:source`, and `exercisePrefs` `g:pause` per A1v #5. **Schema is right — update §4.4.**
8. **`customFoods.category: Name` (`customFoods.ts:24`):** non-null `''` when empty (whereas `CatalogFood.category` in §11.2 is `string | null`). **Schema is right** (follows §4.1's `''` convention for user-authored text fields).

---

## Record sizes and bounds recommendation (Do 12)

Measured exact canonical UTF-8 byte sizes of stamped records (envelope included; limit `MAX_RECORD_BYTES = 40,960`) across all array-heavy tables:

### 1. `workouts` (with proposal (a): `Suggestion.reason` as a code `1..32` chars) & `routines`

| Scenario | `12 × 6` | `20 × 6` | `30 × 6` | `40 × 0` | `40 × 20` | Max sets/slot (`@12 / @20 / @30 / @40` slots) |
|---|---:|---:|---:|---:|---:|---|
| `workouts`, 200-char notes, **200-char `Note` reason** (current) | 17,653 B | — | — | 26,589 B | 124,949 B | `20 / 11 / — / 2` |
| `workouts`, 200-char notes, **12-char code (`"increaseLoad"`)** | **15,397 B** | 24,869 B | 36,709 B | 19,069 B | 117,429 B | **`20 / 12 / 7 / 4`** |
| `workouts`, 200-char notes, **32-char code (max)** | **15,637 B** | 25,269 B | 37,309 B | 19,869 B | 118,229 B | **`20 / 12 / 6 / 4`** |
| `workouts`, 40-char notes (typical cue), 12-char code | **13,317 B** | 21,509 B | 31,749 B | 12,509 B | 110,869 B | **`20 / 13 / 8 / 5`** |
| `workouts`, 0-char notes, 12-char code | **12,797 B** | 20,669 B | 30,509 B | 10,869 B | 109,229 B | **`20 / 14 / 8 / 6`** |
| `workouts`, **2,000-char notes (`NOTE_MAX`)**, 32-char code | **39,037 B** | 63,069 B | 93,109 B | 93,669 B | 192,029 B | **`7 / none / none / none`** |
| `routines` (`ROUTINE_EXERCISES_MAX = 30`), 40-char notes | 12,590 B | — | 30,608 B | — | 82,268 B (`30×20`) | `@20 = 14`, `@30 = 8` |
| `routines` (`ROUTINE_EXERCISES_MAX = 30`), 200-char notes | 14,670 B | — | **35,568 B** | — | 87,228 B (`30×20`) | `@20 = 12`, **`@30 = 7`** |
| `routines` (`ROUTINE_EXERCISES_MAX = 30`), 2,000-char notes | 38,070 B | — | 91,368 B | — | 143,028 B (`30×20`) | `@20 = none`, `@30 = none` |

**Key finding on routine → workout snapshot overhead (rule (c)):**
- At `30 slots` with 200-char notes, `routines` fits **7 planned sets/slot** (`39,258 B <= 40,960 B`), whereas the `workouts` snapshot instantiated from it with 32-char `Suggestion.reason` codes fits only **6 planned sets/slot** (`30 × 6 = 37,309 B`; `30 × 7 = 40,999 B > 40,960 B`)!
- A `Workout` adds `~350 B` of workout header/envelope fields plus `~47 B` per slot when `suggestion` is populated (`~1,750 B` total at 30 slots). So rule (c)'s routine-editor check **must measure a synthetic worst-case `Workout` snapshot (with non-null 32-char `suggestion` on every slot)**, not just the `Routine` record itself.

### 2. Other array-heavy tables (`recipes`, `savedMeals`, `programs`, `settings`, `customFoods`)

| Table & profile | 15 items | Max items that fit `40,960 B` | Size at schema array max | Can a normal user hit `40,960 B`? |
|---|---:|---|---|---|
| `recipes` (`max 100`) — USDA typical (17 nutrients, 4 portions, 200-char notes) | 17,478 B | **36 / 100** | 111,913 B (`@100`) | **Yes** — complex recipes (curries, mole, ramen, baking + spice blends) reach 20–30 USDA items |
| `recipes` (`max 100`) — USDA rich (17 nutrients, 10 portions, 200-char notes) | 22,173 B | **28 / 100** | 143,213 B (`@100`) | **Yes** — 29 USDA items with 10 portions throws `RecordTooLargeError` |
| `recipes` (`max 100`) — USDA max (17 nutrients, 20 portions, 2,000-char notes) | 31,923 B | **19 / 100** | 198,013 B (`@100`) | **Yes** — 20 items throws |
| `recipes` (`max 100`) — Light branded/custom (8 nutrients, 2 portions) | 10,898 B | **59 / 100** | 68,613 B (`@100`) | Unlikely |
| `savedMeals` (`max 50`) — USDA typical / rich / max portions | — | **36 / 28 / 20** (of 50) | 56,065 / 71,715 / 98,215 B (`@50`) | Rare (meals are usually 3–12 items), but schema `50` overflows at 21–37 USDA items |
| `programs` (`max 14` `routineIds` by UUID + `schemeState`) | — | `14 × 10` slots in `schemeState` = `14,467 B`; `14 × 30` = `40,488 B` | Fits unless `schemeState` stores > 420 verbose slot objects | No under normal templates |
| `settings` (all 7 arrays maxed simultaneously: 12 sections, 40 micros, 8 presets, 20 bars, 30 plates, 100 dumbbells, 17 resets) | — | Fits all maximums | **10,763 B** (26% of limit) | **Never** |
| `customFoods` (20 max-100-char portions, 17 nutrients, 2,000-char notes) | — | Fits all maximums | **6,114 B** (15% of limit) | **Never** |

### Recommendations on (a), (b), (c) and array bounds
1. **Adopt (a), (b), and (c) for training, plus cap slot `notes` at `500` chars:**
   - **(a) Yes:** Change `Suggestion.reason` in `workouts.ts:24` from `Note` (`2,000`) to `z.string().min(1).max(32)` (`SUGGESTION_REASON_MAX = 32`). That saves up to ~79 KB at 40 slots, doubles 40-slot capacity with 200-char notes from 2 to **4 sets/slot**, and fits all `12 × 20` sets comfortably.
   - **Cap per-slot `notes` (`RoutineExercise.notes` and `WorkoutExercise.notes`) at `SLOT_NOTE_MAX = 500`** (keeping top-level `workouts.notes` and `routines.notes` at `NOTE_MAX = 2,000`). Twenty 2,000-char slot notes alone exceed `40,960 B` before adding a single set; 500 chars is plenty for exercise cues.
   - **(b) Keep `WORKOUT_EXERCISES_MAX = 40`, `ROUTINE_EXERCISES_MAX = 30`, `PLANNED_SETS_MAX = 20`** as schema upper bounds.
   - **(c) Enforce pre-write byte check in B6a**, and have the routine editor validate against a worst-case workout snapshot (`canonicalByteLength` with workout header fields + 32-char `suggestion` per slot ≤ `MAX_RECORD_BYTES`).
2. **Tighten `recipes` and `savedMeals` bounds AND apply rule (c) in B5:**
   - Lower `RECIPE_INGREDIENTS_MAX` from `100` → **`50`** (100 is unattainable even for light USDA items; 20–36 typical USDA items fit) and `SAVED_MEAL_ITEMS_MAX` from `50` → **`30`**.
   - In **B5**, apply the same rule (c) pre-check in the recipe and saved-meal editors (showing remaining capacity / disabling "Add ingredient" before `RecordTooLargeError`), and when snapshotting a food into `recipes.ingredients` or `savedMeals.items`, consider trimming unused household `portions` (or capping at the selected portion + top 5) if size exceeds 30 KB, since each USDA `SnapshotItem` pays `~750 B` for dual `per.nutrients` + `totals` plus `~45 B` per portion.

---

## Integration preview (`git merge-tree`, Do 13)

1. **`git merge-tree --write-tree HEAD Kav1n/b1b-domain-math` → `EXIT 0` (clean merge, 0 conflicts).**
   - `units/units.ts` (`KCAL_PER_GRAM`, `LABEL_ENERGY_TOLERANCE`) imports nothing; `text/decimal.ts` imports nothing; `text/food-lines.ts` imports `../schema/common.ts` and `./decimal.ts`; `text/quick-add.ts` imports `../schema/common.ts` and `../units/units.ts`.
   - **Lint compatibility:** Zero ESLint violations under B1's `eslint.config.js` (`core/text` allows `units` and `schema/common.ts`). Only the semantic `CustomMacros` mismatch in Issue 1 needs resolution.
2. **`git merge-tree --write-tree HEAD Kav1n/b2-data-pipeline` → `EXIT 1` (3 expected `index.ts` export conflicts; `vitest.config.ts` auto-merged cleanly).**
   - **Conflicts (all trivial `export *` additions per ARCH §2.2):**
     - `packages/core/src/schema/index.ts`: B1's 21 `export *` lines vs B2's `export * from './catalog.ts'`. Verified **zero duplicate export names** (`catalog.ts` prefixed `CATALOG_GTIN14_RE` / `CatalogGtin14`, avoiding B1's `GTIN14_RE` / `Gtin14` in `common.ts`).
     - `packages/core/src/nutrition/index.ts`: B1b's exports on `HEAD` vs B2's `export * from './gtin.ts'` (`gtin.ts` also exports `GTIN14_RE`, which is under `@castiron/core/nutrition`, separate from `@castiron/core/schema`).
     - `packages/core/src/text/index.ts`: B1b's `export * from './quick-add.ts'` vs B2's `export * from './normalize.ts'`.
   - **Auto-merged:** `vitest.config.ts` cleanly combined B2's `'tools/data'` project entry with B1's `'packages/core/src/testing/**'` exclusion and `'packages/core/src/sync/**': { branches: 90 }` threshold.
   - **Lint compatibility:** Verified every import across B2's `packages/core/src/{schema/catalog,nutrition/gtin,text/normalize}.ts` and `tools/data/src/**/*.ts` — zero violations against B1's ESLint rules.

---

## Verdict on the author's "ARCHITECTURE §4 contradictions and gaps" & caveat (Do 6 & Do 14)

### Additive-default caveat (Do 6)
- **Agree, and the rule in `ARCHITECTURE.md` §4.7 must be even stricter than the author's note:**
  - Not only are nested objects (like `settings.training`) a single merge unit whose HLC already exists in `prev`, **existing write groups** (like `g:nutrition`, `g:placement`, `g:lifecycle`, `g:source`, `g:pause`) *also* already have `fieldHlc['g:...']` in `prev`! In `stamp.ts:149` (`unitHlc(p, unit) === undefined ? applyDefaults(table, p) : p`), adding a new field with a default into an existing write group sees `unitHlc !== undefined`, compares against raw `p` (lacking the field), and **over-stamps the entire write group** on any unrelated edit. Furthermore, `applyDefaults` is shallow (top-level keys only), so adding a required nested field without bumping `v` causes old records to fail `parseRecord` outright.
  - **Recommended ARCH §4.7 text:** *"After v1 ships, additive changes without a `v` bump are allowed **only as new top-level ungrouped fields** (each its own merge unit, with a default in `TABLES[table].defaults`). Adding a field inside a nested object or inside an existing write group requires a `v` bump and an upcaster."*

### Author's 9 ARCH §4 contradictions and gaps (`docs/notes/B1.md:319-343`)
1. **Gap 1 (`table` first parameter on `stamp`, `merge`, `upcast`, `dedupeLogicalKeys`):** **Agree.** Records do not carry their table name; proposed signature update in §4.5, §4.6, and §4.10 is right.
2. **Gap 2 (upcasters listed in `schema/` in §2 vs `sync/upcast.ts` in §4.7):** **Agree.** Keeping `upcast.ts` in `core/sync` and removing `"upcasters"` from the `schema/` line in §2 is right (`schema/` stays pure declarative types/schemas).
3. **Gap 3 (`bodyMetrics` `g:metric: ['kind', 'measure']`):** **Agree** (resolved in fix round 1; matches A1v #5).
4. **Gap 4 (`g:` prefix on write groups + colon ban on top-level field names):** **Agree** (resolved in fix round 1; extend the colon/unit-name check to `fieldHlc` keys per Issue 2 above).
5. **Gap 5 (changing write groups requires a `v` bump and an upcaster rewriting `fieldHlc`):** **Agree.** Proposed sentence for §4.4 is exact and necessary.
6. **Gap 6 (array maximums table):** **Agree** with documenting the constants in §4.9, adjusted per the Do 12 recommendations above (`Suggestion.reason <= 32`, slot `notes <= 500`, `RECIPE_INGREDIENTS_MAX = 50`, `SAVED_MEAL_ITEMS_MAX = 30`, `programDayIndex <= 100_000`).
7. **Gap 7 (`updatedAt = prev ? Math.max(now, prev.updatedAt) : now`):** **Agree** (matches A1v #4.1; note `prev ? Math.max(...) : now` for `prev === null`).
8. **Gap 8 (reworded ESLint Node-builtin message regarding Web Crypto global):** **Agree.** Accurate and clearer.
9. **Gap 9 (`parseRecord` doesn't upcast; callers run `upcast` first):** **Agree** with keeping `upcast` in `sync/` and documenting `upcast` → `parseRecord` in §4.7 / §5.2 / §7.2 — *provided* `parseRecord` calls `applyDefaults` for `v === def.version` (Issue 3 above).

---

## Checked and fine

- **HLC (`sync/hlc.ts`):** `parseHlc`, `formatHlc`, `compareHlc`, `maxHlc`, `initialClock`, `withNodeId`, `tick`, `recv`, and `succ` all match §4.3 and ADR-0007. 4-hex counter carries into `ms + 1` at `0xffff`; monotonic under arbitrary backwards `now` jumps; `recv` flags `remote.ms > now + 86_400_000` as `future: true` without advancing the clock, and preserves local `nodeId` when adopting valid remote `(ms, counter)`; every output matches `HLC_RE`; `tick` and `recv` reject negative, fractional, `NaN`, and `> HLC_MAX_MS` `now` values with `HlcError`.
- **Canonical JSON & UTF-8 byte length (`sync/canonical.ts`):** Recursive UTF-16 code-unit key sort (`<`/`>`), no whitespace, shortest round-trip numbers, `-0` → `'0'`, own `__proto__` preserved, DAG shared references allowed while cycles throw `CanonicalJsonError` with exact JSONPath (`$.a[1]`, `$["a-b"]`), and non-plain objects (`Date`, `Map`), `undefined`, functions, `symbol`s, `bigint`s, non-finite numbers, symbol keys, and sparse arrays all throw `CanonicalJsonError`. Verified `utf8ByteLength` against `new TextEncoder().encode(...).byteLength` across 500 random UTF-16 code-unit sequences packed with lone high/low surrogates (`0xd800..0xdfff`): 100% agreement on both raw strings and `canonicalJson` output.
- **Stamp (`sync/stamp.ts`):** Single `tick` per write; unchanged units keep their `fieldHlc`; causal stamp `max(t, succ(prev.fieldHlc[unit], nodeId))` beats +30-day future-dated units without advancing the returned device clock; non-delete writes set `deleted: false` and stamp `deleted` even when no fields changed (enabling restore/undo and resurrection); deletes `{ id, deleted: true }` keep all fields and stamp only `deleted`; `prev.v > def.version` throws `StampError('newerRecord')`; `MAX_RECORD_BYTES` (`40,960`) is enforced on the full stamped record (envelope included) at exact boundary `40,960` vs `40,961`, throwing `RecordTooLargeError` with `table`, `bytes`, and `limit`; top-level untouched additive defaults stay unstamped (`applyDefaults(table, p)`).
- **Merge (`sync/merge.ts`) & `__proto__` safety:** Upcasts first, throws `MergeIdMismatchError` when `a.id !== b.id`, merges `v > def.version` raw while preserving unknown fields, breaks equal-HLC ties deterministically by larger canonical JSON, and uses `Object.defineProperty` (`setOwn`) so `__proto__` keys never pollute `Object.prototype`. Verified in our forced-conflict fast-check probe across all 16 tables (colliding `x_alpha`/`x_beta` unknown fields, 2-value HLC pools forcing ~25% ties, missing `fieldHlc` entries, `v = 2`, backwards `now`, and +30-day future HLCs). Also verified Zod 4.6.7's `z.looseObject` does not prototype-pollute when parsing `JSON.parse('{"__proto__":{"polluted":true},...}')`.
- **Upcasters (`sync/upcast.ts`):** Empty frozen chains for all 16 tables in v1; multi-step `n → n + 1` chain transforms fields and `fieldHlc` together via `renameField`, preserves `id`/`deleted`/`updatedAt`, recomputes `hlc`, never mutates input, never stamps, leaves `v >= target` untouched, and throws `UpcastError` when a step is missing.
- **ESLint (`eslint.config.js`) & Vitest (`vitest.config.ts`):** Standard relative imports (`../<module>/...`) and bare package imports enforce §2.1 plus the exact two A1v #6 edges (`core/text` → `schema/common.ts` only, blocking `schema/index.ts`, `schema/registry.ts`, and `schema/tables/*`; `core/nutrition` → `core/body`), keep B0's rules intact, block `fast-check` and `testing/` across the 7 core modules, and enforce `packages/core/src/sync/**` ≥ 90% branch coverage while excluding `packages/core/src/testing/**`. (Note for B4a: when B4a adds web import rules, also block `@castiron/core/testing` in non-test `apps/web/src` files.)
- **Unverified:** Nothing within B1's scope remained unverified (stdin ESLint behaviour noted by the author was bypassed by testing real temporary files on disk).


---

## Re-review 1

**VERDICT: PASS**

- **Reviewed:** `Kav1n/b1-core-schemas` at `922bb8e` (whole B1 diff `git diff 4c4071e 922bb8e`: 51 files, +8,366 / −9; fix round 3 range `bba08a1..922bb8e`: 7 non-merge commits plus integration merges `6b2f2ec` and `e660fe0`).
- **Inputs checked:** `b1-fix3.txt` (items 1–10, B1c nit 10, size bounds S1–S3), `b1-jitless.txt` (`schema/zod.ts` + ESLint `zod` ban), and all 10 issues from the initial review above.
- **Counts:** **0 blocker, 0 major, 0 minor, 1 nit** (non-blocking comment nit). All 10 original issues, S1–S3, and the Zod `jitless` CSP handoff are **resolved**.

### `npm run ci` result

**Green (`EXIT 0`)** in 2m42s:
- **Prettier & ESLint (`--max-warnings 0`):** clean.
- **Typecheck:** all workspaces (`server`, `web`, `core`, `data`), root `tsconfig.json`, and `e2e/tsconfig.json` clean.
- **Vitest + v8 coverage:** **32 test files, 777 passed** (27.12s).
  - All files: `98.5%` stmts, `94.15%` branches, `99.74%` funcs, **`99.7%` lines**.
  - `packages/core/src/schema`: `99.37%` stmts, `98.37%` branches, `100%` funcs, **`99.64%` lines** (`schema/tables/*` and `schema/zod.ts`: `100%` across all metrics).
  - `packages/core/src/sync`: `99.64%` stmts, **`95.14%` branches** (gate ≥ 90%), `100%` funcs, **`100%` lines**.
- **Build & Playwright E2E:** clean build + **27 passed** (33.6s) across `desktop-chromium`, `iphone-webkit`, and `desktop-webkit`.
- **`npm audit --audit-level=high`:** exit 0 (same 4 pre-existing moderate advisories).

### Resolution of fix-brief items & original issues

| Item / Issue | Status | Evidence |
|---|---|---|
| **1 / Issue 1 (Blocker):** `CustomMacros` ↔ `macroTargets` contract + B1c nit 10 | **Resolved** | Coordinator kept `{ proteinGPerKg: 0.8..4, fatPct: 20..80 }` (`targets.ts:28-39`, comment updated to "per kg of protein basis", `arbitraries.ts:309-312`, `tables.test.ts`), matching C1's `CUSTOM_MACRO_LIMITS` in `nutrition/macros.ts:31-34,53,81-94`. `nutrition/targets-schema.contract.test.ts` (12 tests) proves compile-time assignability (`asMacroInput` with no cast), two-way `MacroPreset` type equality, `minValue`/`maxValue === CUSTOM_MACRO_LIMITS`, and boundary accept (`0.8, 4, 20, 80`, including `4` + `80`) and reject (`0.79, 4.01, 19.9, 80.1`) at `6000 kcal, 60 kg, 175 cm`. |
| **2 / Issue 2 (Major):** `fieldHlc` key validation & `merge` `hlc` | **Resolved** | `isUnitName` + `checkEnvelope` (`envelope.ts:86-90,108-116`) reject non-`deleted` envelope keys (`id`, `v`, `fieldHlc`, `hlc`, `updatedAt`) and malformed colon keys (`a:b`, `g:`, `g:a:b`) in every version (`registry.test.ts:178-186`). `defineTable` (`define.ts:86-106`) rejects unknown `g:*` groups and grouped member field names on current-version records while keeping unknown plain field names allowed (`registry.test.ts:188-221`). `honoursUnit` (`merge.ts:63-74,129`, `stamp.ts:129,141,185-191`) filters non-unit keys on `v <= def.version` and sets `hlc = maxFieldHlc(fieldHlc) ?? maxHlc(ua.hlc, ub.hlc)`. Both review reproductions `(a)` and `(b)` plus 16 per-table dirty-key properties pass (`merge.test.ts:218-356`). |
| **3 / Issue 3 (Major):** `parseRecord` applies `defaults` | **Resolved** | `parseRecord` (`registry.ts:122`) runs `schema.safeParse(applyDefaults(table, value as object))` when `v === def.version`, leaving `fieldHlc` unstamped. Tested directly on `predating(fresh, 'freshnessResets')` (`stamp.test.ts:501-515`) and `workouts` (`registry.test.ts:223-247`). `docs/notes/B1.md:310-313` documents comparing `canonicalJson(merged)` against `canonicalJson(parsed.record)`. |
| **4 / Issue 4 (Major):** `hlcArb` headroom & `HlcError.reason` | **Resolved** | `hlcArb` (`arbitraries.ts:77`) bounds `ms` to `0 .. HLC_MAX_MS - 1`; `fc.pre` is removed (`hlc.test.ts:232-236`); `HlcError` (`hlc.ts:29-40`) carries `readonly reason: 'malformed' \| 'overflow'` on every throw (`hlc.test.ts:239-246`). |
| **5 / Issue 5 (Minor):** `freshnessResets` forward-compatible keys | **Resolved** | `settings.ts:37-39,166-170` validates keys against `MUSCLE_SLUG_RE = /^[a-z][a-z-]{0,31}$/` with `FRESHNESS_RESETS_MAX = 64` and documents the `customExercises` vs `settings` `v`-bump rule (`tables.test.ts`, `arbitraries.ts:395-399`). |
| **6 / Issue 6 (Minor):** ESLint relative-path bypasses & `fast-check` | **Resolved** | `eslint.config.js:80,152-165,202-213` bans `./..`, `/./`, `//`, `dir/..`, paths through `src/` or `packages/`, climbing past `packages/core/src` (`depth + 2`), and puts `fast-check` in `CORE_IMPORT_RULES.paths`. Node globals block (`line 359`) is untouched for U1. Proven in-memory with 45 cases in `testing/import-rules.test.ts` (0 temp files). |
| **7 / Issue 7 (Minor):** Intra-group `superRefine` (`g:pause`, `g:source`) & `programDayIndex` | **Resolved** | `exercisePrefs.ts:35-46` rejects `!progressionPaused && pausedReason !== null`; `workouts.ts:25,79,103-109` sets `PROGRAM_DAY_INDEX_MAX = 100_000` and enforces `(programId === null) === (programDayIndex === null)`; `arbitraries.ts:442-473,554-570` and `tables.test.ts` updated. |
| **8 / Issue 8 (Minor):** `dedupeLogicalKeys` duplicate-id fold & pre-upcast | **Resolved** | `logical-keys.ts:52-88` upcasts every record first, folds duplicate `id`s via `merge` (`stored: null` so folded winners report `changed: true`), and groups/orders on post-upcast records so `winner.id` never appears in `losers` (`logical-keys.test.ts:155-275`). |
| **9 / Issue 9 (Minor):** Arbitraries collisions, partial `fieldHlc`, `v > 1`, `succ` overflow | **Resolved** | `arbitraries.ts:608-628,645-708` adds the `x_a`/`x_b`/`x_c` collision pool, `farFutureHlcArb`, `partialFieldHlc`, `strayUnits`, and `v`, tested across all 16 tables (`merge.test.ts:358-441`) plus `succ` overflow (`hlc.test.ts:239-246`). |
| **10 / Issue 10 (Nit):** `TableDef.fieldNames` in `B1.md` | **Resolved** | `docs/notes/B1.md:147` now lists `fieldNames` instead of `singletonId`. |
| **S1–S3:** Size bounds & measured workout sizes | **Resolved** | `workouts.ts:18-21,32-42` (`SUGGESTION_REASON_MAX = 32`, `/^[a-z][A-Za-z0-9]{0,31}$/`, updated size doc comment), `slots.ts:40-43` (`SLOT_NOTE_MAX = 500`, `SlotNote` on `RoutineExercise` and `WorkoutExercise`; top-level `notes` remain `Note` = `2,000`), `recipes.ts:11` (`RECIPE_INGREDIENTS_MAX = 50`), `savedMeals.ts:11` (`SAVED_MEAL_ITEMS_MAX = 30`), and `stamp.test.ts:373-397` (`12 × 6` with 500-char slot notes = `19,237 B <= 40,960 B`; 200-char slot notes fit `[20, 12, 6, 4]` sets at `[12, 20, 30, 40]` slots). |
| **Jitless (U1 CSP):** `schema/zod.ts` & ESLint `zod` ban | **Resolved** | `packages/core/src/schema/zod.ts` calls `z.config({ jitless: true })` and is the **sole** direct `'zod'` import in the entire repo (`Select-String` across `packages`, `apps`, `tools` found only `packages/core/src/schema/zod.ts:14`). `schema/index.ts:1` re-exports `./zod.ts` first. Verified via `zod.test.ts`, `zod-csp.test.ts`, `import-rules.test.ts` (15 Zod cases), and independent probes below. |

### Independent verification probes run (deleted before commit)

1. **Fast-check merge, stamp, `fieldHlc`, and `dedupeLogicalKeys` idempotence probe:**
   - Across all 16 tables (`partialFieldHlc: true`, `strayUnits: true`, mixed `nearHlcArb` / `hlcArb` / `farFutureHlcArb`): verified commutativity, associativity, idempotence, `merge(a, stamp(a, …)) = stamp(a, …)` under backwards `now` and far-future HLCs, `parseRecord(table, merged).ok === true`, `isMergeUnit(table, k) === true` for every `merged.fieldHlc` key, and `merged.hlc === maxFieldHlc(merged.fieldHlc)`.
   - Across `dayStatus` and `exercisePrefs` (80 runs each with duplicate `id`s, partial `fieldHlc`, and shared keys): simulated applying `dedupeLogicalKeys` outputs (`winner` write + `stamp` deletes of `losers`) to a store and confirmed a second `dedupeLogicalKeys` call returns `[]` (idempotent).
2. **Jitless `Function`-construction & negative-control probe:**
   - Installed a `globalThis.Function` counting `Proxy` in a fresh worker before importing a leaf module (`schema/tables/workouts.ts`) first (rather than the barrel), confirmed `z.config().jitless === true`, parsed valid generated records for all 16 tables, and confirmed **`0` `Function` constructions**.
   - Temporarily removed `z.config({ jitless: true });` from `packages/core/src/schema/zod.ts`: `zod-csp.test.ts` failed (`AssertionError: expected 5 to be +0`), `zod.test.ts` failed (`expected undefined to be true`), and the leaf-module probe failed. Restored `schema/zod.ts` byte-for-byte (`git diff` empty) and confirmed immediate green.
   - Verified with real CLI `npx eslint` on temporary files in `packages/core/src/sync/`, `apps/web/src/`, and `apps/server/src/` that `import { z } from 'zod'` fails with `no-restricted-imports` (`EXIT 1`).
3. **Scope check (`git diff --stat 4c4071e 922bb8e`):**
   - Only B1's allowed paths plus `packages/core/src/nutrition/targets-schema.contract.test.ts`, `packages/core/src/schema/zod.ts` (and `./zod.ts` imports in `schema/`), `eslint.config.js`, `vitest.config.ts`, `packages/core/package.json`, and `docs/notes/B1.md` changed.

### Remaining issues

1. **NIT (non-blocking): stale numbers in two field JSDoc comments.**
   - **Location:** `packages/core/src/schema/tables/recipes.ts:19` and `packages/core/src/schema/tables/savedMeals.ts:15`
   - **Evidence:** `RECIPE_INGREDIENTS_MAX` (`recipes.ts:11`) and `SAVED_MEAL_ITEMS_MAX` (`savedMeals.ts:11`) and their top-of-file JSDocs are `50` and `30`, while the property comments on `recipeShape.ingredients` (`/** Up to 100 snapshots… */`) and `savedMealShape.items` (`/** Up to 50 snapshots… */`) still cite the old numbers.
   - **Expected fix:** Optional cleanup later (change `100` → `50` and `50` → `30` in those two comments); no functional or type impact.
