# B1c hand-off — Text parser hardening

## Outcome

Hardened `@castiron/core/text` (`decimal.ts`, `food-lines.ts`, `quick-add.ts`, and `index.ts`) to resolve all 11 re-review items from `docs/notes/B1b-review.md` ("Re-review (fix round 2)", issues 1–11) ahead of B5a food logging. Exported symbol names and return shapes are unchanged, zero dependencies were added, `packages/core/src/text` achieves 100% line/statement/function coverage and 99.3% branch coverage, and `npm run ci` passes with exit code 0.

## Files changed

- `packages/core/src/text/decimal.ts` — POSIX/iOS locale tag normalization and fallback in `decimalSeparatorFor`; apostrophe and Indian lakh grouping; single-grouping-kind and grouped-integer non-locale ambiguity checks; 64-char and `Number.MAX_SAFE_INTEGER` bounds; `+0` normalization; module header comment.
- `packages/core/src/text/decimal.test.ts` — unit vectors for A1–A6 and fast-check hundredths round-trip across 17 locale configurations with and without grouping (A7).
- `packages/core/src/text/food-lines.ts` — conjunction splitting guards (`half and half`); percentage food-name preservation (`0%`, `2 %`); dictation sentence punctuation splitting with unit/abbreviation exceptions and trailing punctuation stripping; `fl. oz` / `fl. ounces`, attached unit-only digits (`7up`), misread remainder errors (`1 200 g`, `2-3`, `1/2/3`), compound `<n> lb <m> oz`, extended English number words (13–99, hundreds, `dozen`); module header comment.
- `packages/core/src/text/food-lines.test.ts` — unit vectors for B1–B4, fast-check arbitrary binary-string property, and 2,000-character adversarial latency/determinism test (<50 ms) for B5.
- `packages/core/src/text/quick-add.ts` — `+0` normalization on energy and macros; `1e-9` float-tolerance epsilon on `macrosExceedEnergy`; module header comment.
- `packages/core/src/text/quick-add.test.ts` — negative-zero (`-0` kcal/kJ/macros) and kJ +25% float boundary tests (C1–C2).
- `packages/core/src/text/index.ts` — module header comment.
- `docs/notes/B1b.md` — replaced stale `parseQuickAdd` table entry with `quickAddEntry`, documented `{ useGrouping: false }` numeric pre-fill for B5a, and documented both `{ status: 'lifeStage' }` shapes (with and without `minimumKcal`) for B7c.
- `docs/notes/B1c.md` — this hand-off note.

## Item-by-item summary

| Item | Change | Test names |
| --- | --- | --- |
| A1 | Trim locale tag, cut at first `.` or `@`, map `_` to `-`, treat empty as `undefined`, and fall back to runtime default then `'.'` on `Intl` errors so `decimalSeparatorFor` never throws | `normalizes POSIX/iOS locale tags and never throws in decimalSeparatorFor` |
| A2 | Accept U+0027 `'` and U+2019 `’` as 3-digit grouping characters (never as decimal marks) | `parses locale-sensitive decimals, apostrophe grouping, and Indian lakh grouping`; `rejects malformed grouping, mixed grouping kinds, unsafe integers, non-Latin digits, and bad signs` |
| A3 | Accept Indian lakh grouping (`^[1-9]\d?(?:,\d{2})+,\d{3}$`) under both decimal separators | `parses locale-sensitive decimals, apostrophe grouping, and Indian lakh grouping`; `rejects malformed grouping, mixed grouping kinds, unsafe integers, non-Latin digits, and bad signs` |
| A4 | Enforce one grouping kind per integer part (space-like, `.`, `,`, or apostrophe-like) and reject a lone non-locale separator followed by 3 digits when the preceding integer part is already grouped (`1 000.000` with `,`) | `parses locale-sensitive decimals, apostrophe grouping, and Indian lakh grouping`; `rejects malformed grouping, mixed grouping kinds, unsafe integers, non-Latin digits, and bad signs` |
| A5 | Reject trimmed inputs over 64 characters and integer parts exceeding `Number.MAX_SAFE_INTEGER` via `BigInt` comparison | `parses locale-sensitive decimals, apostrophe grouping, and Indian lakh grouping`; `rejects malformed grouping, mixed grouping kinds, unsafe integers, non-Latin digits, and bad signs` |
| A6 | Normalize `-0` (including `-0,0`, `−0.00`, `-.0`) to `+0` (`Object.is(v, 0)`) | `normalizes negative zero to +0` |
| A7 | Fast-check round-trip over `[0, 99_999_999]` cents with grouping on and `useGrouping: false` across `en-US`, `en-GB`, `de-DE`, `fr-FR`, `es-ES`, `it-IT`, `pt-BR`, `nl-NL`, `sv-SE`, `pl-PL`, `de-CH`, `it-CH`, `fr-CH`, `en-IN`, `hi-IN`, `ja-JP`, and `ar-EG` (`-u-nu-latn`), while keeping non-Latin digit scripts `invalid` | `round-trips hundredths across target locales with and without grouping`; `rejects malformed grouping, mixed grouping kinds, unsafe integers, non-Latin digits, and bad signs` |
| B1 | Split at `and`/`plus`/`&` only when preceded by food text beyond a bare quantity+unit and followed by a quantity plus non-empty food text; treat quantities whose remainder starts with a conjunction (`half and half`) as plain food text (`amount: null`) | `[FD-8] preserves conjunctions inside food names while splitting real item lists` |
| B2 | Reject numbers followed by `\s*%` as quantities so leading percentages (`0% greek yogurt`, `2 % milk`) stay in the query and post-unit percentages (`1 cup 2% milk`) do not trigger misread-quantity errors | `[FD-8] keeps percentages attached to the food name` |
| B3 | Split on `.`, `!`, `?`, `…` before whitespace or end-of-segment except `.` after unit tokens or fixed abbreviations (`dr, mr, mrs, ms, st, mt, jr, sr, vs, approx, no, pkg, pc, pcs, lg, med, sm, fl`), strip trailing sentence punctuation from queries, and count resulting rows toward `FOOD_LINES_MAX` | `[FD-8] splits dictation sentence punctuation while preserving unit and title periods` |
| B4 | Accept `fl. oz` / `fl. ounces`; treat digits directly before non-unit letters as queries (`7up`); return `invalidQuantity` when post-quantity/unit text starts with a non-percentage/non-brand digit, `-`, `−`, or `/`; combine `<n> lb <m> oz` into `oz`; support English words 13–99, `<a\|one..nine> hundred [and 1..99]`, and `dozen` | `[FD-8] accepts vulgar, mixed, slash, extended number words, and dozen quantities`; `[FD-8] converts measures, compound lb/oz, attached units, and preserves brand names`; `[FD-8] reports line errors and document limits without losing the source` |
| B5 | Keep binary-string fast-check property and add 2,000-character adversarial latency (<50 ms) and determinism suite covering punctuation, conjunctions, percentages, and long number words | `[FD-8] never throws on arbitrary strings and emits only positive finite quantities`; `[FD-8] stays deterministic and under 50 ms on 2,000-character adversarial inputs` |
| C1 | Normalize `-0` to `+0` on entered/derived energy and every macro in `quickAddEntry` | `[NU-4] normalizes negative zero to +0 in energy and every macro` |
| C2 | Add `1e-9` tolerance epsilon to `macrosExceedEnergy` so exact +25% entries converted from kJ (`418.4 kJ` with `31.25 g` protein) do not warn | `[NU-4] preserves entered energy and flags only macros that exceed +25% beyond float epsilon` |
| D | Update `docs/notes/B1b.md` (`quickAddEntry` row, B5a `useGrouping: false`, B7c `{ status: 'lifeStage' }` shapes), add module header comments to all 4 `core/src/text` modules, and write `docs/notes/B1c.md` | Verified by `npm run ci` (format, lint, typecheck, coverage, build, e2e, audit) |

## Decisions made

1. **Updated B1b's `'1,20,000'` negative test vector to `'1,0,000'` / `'100,00,000'`.** In B1b fix round 2 (before Indian lakh grouping existed), `decimal.test.ts` and `food-lines.test.ts` listed `'1,20,000'` as `invalid`. Under A3 and A7 (`en-IN` / `hi-IN` round-trip), `'1,20,000'` is valid Indian lakh formatting for `120000` (1 digit + 2 digits + 3 digits). Moved `'1,20,000'` to the valid suite (`120000`) and replaced the negative cases with A3's malformed lakh vectors (`'1,0,000'`, `'1,00,00'`, `'100,00,000'`).
2. **Exact integer range check with `BigInt`.** Comparing `BigInt(digits) > BigInt(Number.MAX_SAFE_INTEGER)` after validating ASCII digits and the 64-character trimmed cap avoids IEEE-754 rounding near $2^{53}$ (`9007199254740991` passes; `9007199254740992` fails).
3. **Percentage and brand-token exemptions in B4's remainder check.** B4 flags remainders starting with a digit, `-`, `−`, or `/` as `invalidQuantity` (`1 200 g rice`, `2-3 eggs`, `1/2/3 eggs`), while B2 and B4 require `1 cup 2% milk`, `200 g 0% greek yogurt`, and `1 can 7up` to succeed. `isMisreadRemainder` therefore exempts leading percentages (`^\d+(?:[.,]\d+)?\s*%`) and digits attached directly to non-unit letters (`7up`), while still catching `1 200g rice` (where `g` is a unit token).
4. **Abbreviation protection applies only to single `.`, not `!`, `?`, `…`, or `...`.** Unit tokens and title/size abbreviations only take a single period (`tsp.`, `oz.`, `Dr.`); exclamation marks, question marks, and ellipses always act as sentence separators.
5. **Token-by-token English number-word parser.** Implemented `underHundredAtStart` and `wordQuantityAtStart` with anchored linear token steps rather than nested alternation regexes, guaranteeing zero backtracking and near-100% branch coverage.

## Commands and test results

- `git merge Kav1n/feat-fitness-nutrition-app` — fast-forward `6d8f942..ea3407c`.
- `. .\scripts\env.ps1; npx vitest run packages/core/src/text` — 3 files, 18 tests passed (`quick-add` 4, `decimal` 5, `food-lines` 9).
- `. .\scripts\env.ps1; npm run ci` — **exit 0** (`format:check`, `lint`, `typecheck`, `test:coverage`, `build`, `e2e`, `audit`).

```text
 Test Files  18 passed (18)
      Tests  276 passed (276)

=============================== Coverage summary ===============================
Statements   : 98.06% ( 1622/1654 )
Branches     : 93.64% ( 1694/1809 )
Functions    : 99.65% ( 293/294 )
Lines        : 99.64% ( 1418/1423 )
================================================================================
 .../core/src/text |     100 |     99.3 |     100 |     100 |
  decimal.ts       |     100 |     98.5 |     100 |     100 | 95
  food-lines.ts    |     100 |      100 |     100 |     100 |
  index.ts         |       0 |        0 |       0 |       0 |
  quick-add.ts     |     100 |    97.77 |     100 |     100 | 55

PWA v2.0.0 — built in 608ms (precache 13 entries, 341.28 KiB)
Playwright: 27 passed (19.9s)
npm audit --audit-level=high: exit 0 (4 pre-existing moderate advisories in glob/minimatch)
```

## Open issues and follow-ups

- **Open issues:** None in `core/text` or `core/nutrition`. The 4 pre-existing moderate `npm audit` advisories in `workbox-build → glob → minimatch` remain unchanged (`npm audit --audit-level=high` exits 0).
- **Follow-ups:**
  - **B5a:** Pre-fill editable numeric inputs with `Intl.NumberFormat(locale, { useGrouping: false })`, parse form fields via `parseDecimal(raw, { decimalSeparator: decimalSeparatorFor(locale) })`, and call `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })` for FD-8 multi-add. Rows can come back as `invalidQuantity` (or `missingFood`) and stay editable in the review list; dictation sentence splits count toward `FOOD_LINES_MAX` (50 rows, 51 returns `tooManyItems`).
  - **B7c:** Handle both `{ status: 'lifeStage', minimumKcal }` (from manual shortfall checks) and `{ status: 'lifeStage' }` without `minimumKcal` (from `energyGoal` when `goal === 'lose'` during pregnancy/lactation), and see the `macroTargets` custom-split, `lowFat` removal, and `customSplitMinimumKcal` notes below.
  - **Coordinator / B1:** ARCHITECTURE §2.1 import table amendment (`core/text → schema/common`, `core/nutrition → body`), already tracked from B1b review issue 11.

## C1 — Custom macro split (`{ proteinGPerKg, fatPct }`)

### Outcome

Aligned `MacroInput.custom` in `packages/core/src/nutrition/macros.ts` with B1's `targets` schema (`{ proteinGPerKg, fatPct }`, per `science.md` §4 and `PRD.md` §4) so protein stays anchored to body/basis mass across calorie adjustments and carbs take the remaining energy.

### Files changed

- `packages/core/src/nutrition/macros.ts` — exported `CUSTOM_MACRO_LIMITS = { proteinGPerKg: { min: 0.8, max: 4 }, fatPct: { min: 20, max: 80 } } as const`; changed `MacroInput.custom` to `{ proteinGPerKg: number; fatPct: number } | null`; computed custom protein as `proteinGPerKg * proteinBasisKg` (with `proteinRate = proteinGPerKg`) and fat as `energyKcal * fatPct / 100 / 9`; removed `lowFat` from `macroTargets` return object. (`checkin.ts` required no edit because `CheckInInput['macros']` derives via `Pick<MacroInput, 'preset' | 'custom' | 'leanMassMode'>` and forwards `custom` directly.)
- `packages/core/src/nutrition/targets.test.ts` — updated preset suite and added `[TG-1] computes custom protein g/kg and fat % splits across basis modes, bounds, and check-ins` covering hand-computed vectors 4a–4f and the `fast-check` property 4g.
- `docs/notes/B1b.md` — updated custom macro split descriptions in the record-mapping table and decisions list.
- `docs/notes/B1c.md` — added this C1 section.

### Result-shape and API notes for B7a / B7c (and post-merge B1 contract test)

- **`MacroInput.custom`** is now `{ proteinGPerKg: number; fatPct: number } | null` (optional), matching `targets.macros.custom` in B1.
- **`CUSTOM_MACRO_LIMITS`** (`{ proteinGPerKg: { min: 0.8, max: 4 }, fatPct: { min: 20, max: 80 } }`, deeply `Object.freeze`d with literal numeric bounds) is exported from `@castiron/core/nutrition` (`macros.ts` / `nutrition/index.ts`) for UI bounds and schema contract testing once B1 merges.
- **`customSplitMinimumKcal(input)` and `CheckInInvalid`** are exported from `@castiron/core/nutrition` (`macros.ts` / `checkin.ts` / `nutrition/index.ts`). When `preset === 'custom'` and the clamped check-in energy is at or above `customSplitMinimumKcal`, `proposeCheckIn` passes `maximumKcal + 4.5` to `macroTargets` so whole-gram macro rounding never rejects a fitting split (floors are never relaxed); when the clamped energy is below that minimum, `proposeCheckIn` returns `{ status: 'invalid', reason: 'customSplit', energyKcal, minimumKcal }`. On `invalid` with `reason: 'customSplit'`, **B7c** shows `minimumKcal` as the lowest calorie target the split supports and offers to edit the split; **B7a** uses `customSplitMinimumKcal` to warn while the user edits a custom split. Other invalid proposals carry `reason: 'manualTargets' | 'macroOverflow' | 'inputs'`.
- **`lowFat` removed from `macroTargets(...)` return shape** (including `proposeCheckIn(...).inputs.macroDetails`), and dead `MACRO_RULE.fatWarning` is removed: because `fatPct >= 20` is enforced on custom splits and all presets meet or exceed the 20% fat floor, `lowFat` (<15% fat) was unreachable. Only `lowCarbs` remains on the macro details object. (Manual targets continue to use `validateManualTargets` warnings, including `fatBelowMinimum`.)
- **Preserved behaviors:** `proteinBasisKg` selection (lean mass when `leanMassMode && bodyFatPct != null`; BMI-25 reference weight when `BMI >= 30` without body fat; else body weight), whole-body RDA `proteinFloorG` (`ceil(0.8 * weightKg)`), `fatFloorG` (`ceil(0.2 * energyKcal / 9)`), energy-budget overflow `null`, whole-gram rounding, and all non-custom presets are unchanged.

### C1 verification

- `. .\scripts\env.ps1; npm run ci` — **exit 0** (277 Vitest tests across 18 files, 27/27 Playwright E2E tests, `macros.ts` at 100% line coverage).

## Fix round 1

Merged `Kav1n/feat-fitness-nutrition-app` at `7fd4b46` (which includes `4c4071e` and `docs/notes/B1c-review.md` at `0a659df`) and resolved review issues 1–3 and nits 4–7.

| Item | Change | Location (`file:line`) | Test |
| --- | --- | --- | --- |
| Issue 1 | Protect periods after detached unit/portion words only when directly preceded by a quantity (digits, slash/vulgar fraction, or number word, optionally with `fl` / `fl.` in between), keeping attached (`12oz.`) and `ABBREVIATIONS` (`Mr.`, `med.`) behavior unchanged | `packages/core/src/text/food-lines.ts:269-281,487-525` | `[FD-8] protects unit/portion periods only when directly preceded by a quantity` (`packages/core/src/text/food-lines.test.ts:223-290`) |
| Issue 2 | Document `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })`, `invalidQuantity` review rows, and `FOOD_LINES_MAX` (50 rows, 51 → `tooManyItems`) for dictation sentence splits | `docs/notes/B1b.md:120`, `docs/notes/B1c.md:78` | Verified by `npm run ci` (`format:check`) |
| Issue 3 | Export `customSplitMinimumKcal` (analytic bracket plus exact backward `macroTargets` search) through `macros.ts` and `nutrition/index.ts`, and document B7a/B7c handling when energy drops below the split minimum | `packages/core/src/nutrition/macros.ts:55-86,180-207`, `docs/notes/B1c.md:99` | `[TG-1] finds the exact minimum whole-kcal energy for a custom macro split` (`packages/core/src/nutrition/targets.test.ts:540-688`) |
| Nit 4 | Delete unused `MACRO_RULE.fatWarning` (`0.15`) after confirming zero callers across the repo | `packages/core/src/nutrition/macros.ts:7-24` | `[TG-1] computes custom protein g/kg and fat % splits across basis modes, bounds, and check-ins` (`packages/core/src/nutrition/targets.test.ts:313`) |
| Nit 5 | Compute expected `proteinBasisKg` and `proteinFloorG` independently from `weightKg`, `heightCm`, `bodyFatPct`, and `leanMassMode` in property 4g | `packages/core/src/nutrition/targets.test.ts:517-531` | `[TG-1] computes custom protein g/kg and fat % splits across basis modes, bounds, and check-ins` |
| Nit 6 | Deeply `Object.freeze` `CUSTOM_MACRO_LIMITS` (outer and both inner objects) while preserving literal numeric types | `packages/core/src/nutrition/macros.ts:30-33` | `[TG-1] computes custom protein g/kg and fat % splits across basis modes, bounds, and check-ins` (`packages/core/src/nutrition/targets.test.ts:301-312`) |
| Nit 7 | Replace `/[.!?…]+$/u` in `stripSentencePunctuation` with a linear reverse character-code scan and add `'.'.repeat(1999) + 'x'` to the 2,000-char timing suite | `packages/core/src/text/food-lines.ts:461-473` | `[FD-8] stays deterministic and under 50 ms on 2,000-character adversarial inputs` (`packages/core/src/text/food-lines.test.ts:500`) |

### Skipped optional behavior

- Skipped the optional split in Issue 1 when a protected unit period is immediately followed by a plain quantity (`"1 cup. 2 eggs"` as 2 items), because B4's compound imperial weight rule (`"2 lbs. 4 oz. ground beef"` → 36 oz `ground beef`) requires a plain quantity (`4`) immediately after a protected unit period (`lbs.`) to remain in the same item.

### Fix round 1 verification

- `. .\scripts\env.ps1; npm run ci` — **exit 0** (18 Vitest files / 279 tests, 27/27 Playwright E2E tests, `packages/core/src/text` at 100% lines and >98% branches, `macros.ts` at 100% lines).

## Fix round 2

Merged `Kav1n/feat-fitness-nutrition-app` at `aa63a1b` (fast-forward including B1 schemas, B3 server, and `docs/notes/B1c-review.md` Re-review 1) and ran `npm ci` after the lockfile update. Resolved Re-review 1's minor issue 1 and nits 2–3.

| Item | Change | Location (`file:line`) | Test |
| --- | --- | --- | --- |
| Issue 1 | Allow up to `+4.5` kcal (`KCAL_PER_GRAM.fatG / 2`) rounding tolerance above `maximumKcal` for `preset: 'custom'` when clamped energy `E >= customSplitMinimumKcal` (never relaxing `minimumKcal`), return `{ status: 'invalid', reason: 'customSplit', energyKcal, minimumKcal }` when `E < customSplitMinimumKcal`, give all other invalid paths typed reasons (`'manualTargets'`, `'macroOverflow'`, `'inputs'`), and export `CheckInInvalidReason`, `CheckInInvalid`, and `CheckInProposal` | `packages/core/src/nutrition/checkin.ts:139-201,219-221,238-240,254,269-271,282-295,318-361,469-470,483` | `[TG-3] allows custom splits within the 4.5 kcal cap tolerance, reports customSplit minimum on shortfall, and preserves non-custom presets` (`packages/core/src/nutrition/targets.test.ts:1210-1365`) |
| Doc 2 | Reword B7c guidance to handle `{ status: 'invalid', reason: 'customSplit', energyKcal, minimumKcal }` directly without re-deriving energy | `docs/notes/B1c.md:99` | Verified by `npm run ci` (`format:check`) |
| Nit 2 | Document in `customSplitMinimumKcal` JSDoc that the threshold can exceed 20,000 kcal for very large bodies and that every integer energy at or above it is accepted; add a 300 kg (`23,993` kcal) vector and extend the brute-force property scan to 60,000 when 20,000 is rejected | `packages/core/src/nutrition/macros.ts:184-188`, `packages/core/src/nutrition/targets.test.ts:650-711` | `[TG-1] finds the exact minimum whole-kcal energy for a custom macro split` |
| Nit 3 | Extract `computeProteinGrams` helper shared by `macroTargets` and `customSplitMinimumKcal` | `packages/core/src/nutrition/macros.ts:88-96,139,198-202` | `[TG-1] finds the exact minimum whole-kcal energy for a custom macro split` and `targets-schema.contract.test.ts` |
| Timeout | Add explicit `45_000` ms per-test timeout (third `it` argument; ~10× its ~3.5–4.5 s coverage duration and ≥30 s) to `[TG-1] finds the exact minimum whole-kcal energy for a custom macro split`; audited all other owned test suites (`targets.test.ts`, `snapshots.test.ts`, `decimal.test.ts`, `food-lines.test.ts`, `quick-add.test.ts`) and confirmed every other test runs in under 0.6 s | `packages/core/src/nutrition/targets.test.ts:544-711` | `[TG-1] finds the exact minimum whole-kcal energy for a custom macro split` |

### Fix round 2 verification

- `. .\scripts\env.ps1; npm run ci` — **exit 0** (48 Vitest files / 1,426 tests, 27/27 Playwright E2E tests, overall 99.44% lines / 94.28% branches, `packages/core/src/nutrition` at 98.78% lines / 100% functions with `macros.ts` at 100% lines and `checkin.ts` at 95.77% lines).
