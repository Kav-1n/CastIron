VERDICT: PASS

# B1c-review — Independent review of B1c (text parser hardening) and C1 (custom macro split)

- Reviewer: Claude (cross-family). Author: Gemini (gemini-4-carbon high). Date: 2026-12-06.
- Branch `Kav1n/b1b-domain-math`. Range `ea3407c..6b86f1e`: 412d745 (B1c code), 4151a48 (B1c tests),
  adb3354 (notes), 6b86f1e (C1).
- Contracts: `docs/task-specs/B1c.md` and the coordinator's C1 brief (vectors a–g, bases, limits, null cases,
  `lowFat` removal, `CUSTOM_MACRO_LIMITS`).

## `npm run ci` result

`. .\scripts\env.ps1; npm run ci` exited **0**. The run covered format, lint, typecheck, coverage, build, e2e and
audit.

- **Vitest:** 18 files and **277/277** tests passed. All-files coverage: 98.06% statements, 93.63% branches,
  99.65% functions, 99.64% lines.
- **`packages/core/src/text` coverage:** 100% statements, 99.3% branches, 100% functions, 100% lines.
  - `decimal.ts`: 98.5% branches (line 95).
  - `quick-add.ts`: 97.77% branches (line 55).
  - `food-lines.ts`: 100% on all four.
- **`nutrition/macros.ts` coverage:** 100% lines and 94.59% branches. Uncovered statements are at 97, 101 and 139–142.
- **Playwright:** 27/27 passed.
- **Audit:** `npm audit --audit-level=high` passed. It still reports 4 moderate advisories (glob GHSA-c6wh-w8c3-cv3g).
  These existed before this range, which does not change `package.json` or `package-lock.json`.

The author's claims (277 tests, 100% lines and 99.3% branches in text, 27 E2E tests) match.

## Counts by severity

| Blocker | Major | Minor | Nit |
|---|---|---|---|
| 0 | 0 | 3 | 8 |

## Issues

### 1. minor — unit-word dot protection fires without a quantity, so dictated items merge
- **Where:** `packages/core/src/text/food-lines.ts:475` (`isProtectedDot`), with `UNIT_DOT_WORDS` at line 178.
- **What is wrong:** spec B3 says to protect a period only "right after a unit token" (`2 tsp.`, `12 oz.`).
  - Line 474 handles the attached form (`12oz.`).
  - Line 475 also protects any unit or portion word that follows a space or starts the segment, even when no
    quantity comes before it. So a food name that *ends* in a unit or portion word never splits at a dictation
    period.
  - The next item is then silently merged into the search query. It never becomes a row error, so the user sees
    one bad match instead of two items.
- **Evidence:** scratch script `c_food.mts`, run against HEAD 6b86f1e.

  | Input | Result |
  |---|---|
  | `1 protein bar. 2 eggs` | 1 item, count 1, query `protein bar. 2 eggs` |
  | `1 granola bar. 1 banana.` | 1 item |
  | `a pizza slice. 1 apple` | 1 item |
  | `2 garlic cloves. 1 onion` | 1 item |
  | `1 cheese stick. 1 apple` | 1 item |
  | `Water bottle. 1 banana` | 1 item |
  | `coffee, large. 2 eggs` | second row `large. 2 eggs` |

- **Suggested fix:** protect a unit word only when a quantity directly precedes it: a number or number word
  (`a`, `an`, `one`…, `half`), optionally followed by `fl`. Keep the ABBREVIATIONS branch (`Mr.`, `St.`, `approx.`)
  as it is.
  - Add regression vectors for `1 protein bar. 2 eggs` and `2 garlic cloves. 1 onion` (2 items each).
  - Keep `2 tsp. sugar` and `12 oz. steak` as 1 item each.

### 2. minor — B5a guidance does not say to pass the locale separator to `parseFoodLines`
- **Where:** `docs/notes/B1b.md:120` and `docs/notes/B1c.md:78`.
- **What is wrong:** both notes tell B5a to call `parseDecimal(…, { decimalSeparator: decimalSeparatorFor(locale) })`
  for form fields, but they never say that `parseFoodLines` needs the same option. Without it, a de-DE user's
  decimal comma is read as a thousands separator.
- **Evidence:** run at HEAD:
  - `parseFoodLines('1,500 kg potatoes')` returns `{ kind: 'measure', unit: 'g', quantity: 1500000 }`.
  - The same input with `{ decimalSeparator: ',' }` returns `quantity: 1500`.
- **The guidance also omits:**
  - the new `invalidQuantity` row cases (`0 lb 4 oz`, out-of-range values);
  - that sentence splits count toward `FOOD_LINES_MAX` (50 rows; 51 returns `tooManyItems`).
- **Suggested fix:** add one sentence to both notes: "Call
  `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })`; rows can come back as `invalidQuantity`,
  and dictation sentence splits count toward the 50-row limit."

### 3. minor — B7a/B7c are not told that a valid custom split can make a check-in `invalid`
- **Where:** `docs/notes/B1c.md:95-100`, `packages/core/src/nutrition/checkin.ts:290`.
- **What is wrong:** a custom split can pass the schema bounds and still not fit the energy after a weekly
  check-in lowers it.
  - In that case `macroTargets` returns null (energy-budget overflow, by design per the brief), and `proposeCheckIn`
    returns `{ status: 'invalid' }`.
  - That is the same status the UI gets for missing or corrupt data. B1c.md:100 lists "energy-budget overflow
    `null`" as preserved, but it does not say this now reaches users through ordinary settings.
- **Evidence:** at 100 kg, 180 cm (BMI 30.9, so the basis is the 81 kg reference weight), `{ proteinGPerKg: 3,
  fatPct: 50 }` returns null at 1,800 kcal.
  - Protein: 243 g × 4 = 972 kcal.
  - Fat: 900 kcal.
  - Total: 1,872 kcal > 1,800.
  - A 200k-case brute force against an independent reference had 0 mismatches, and about 25% of random in-bounds
    inputs were null.
- **Suggested fix:** documentation only; do not reopen the null contract.
  - Tell B7a and B7c that when `input.macros.preset === 'custom'` and the proposal is `invalid`, the UI should say
    the split no longer fits the new calorie target and offer to edit the split.
  - Optionally, B7a can warn at entry time using the same arithmetic: `proteinGPerKg × basis × 4 + E × fatPct / 100`
    must be ≤ E.

### Nits
4. `packages/core/src/nutrition/macros.ts:20`: `MACRO_RULE.fatWarning: 0.15` is dead now that `lowFat` is gone.
   Delete it, or keep it with a comment. `docs/research/science.md:183` ("warn below 15%") is now only relevant to
   manual targets via `fatBelowMinimum`.
5. `packages/core/src/nutrition/targets.test.ts:509`: property 4g computes the expectation from
   `out.proteinBasisKg`, so it cannot catch a wrong basis choice. Vectors b and c (lines 319, 344, 363) cover that,
   and mutations #2 and #3 below were killed, so this is a nit.
6. `macros.ts:31-34`: `CUSTOM_MACRO_LIMITS` is only `as const`, not `Object.freeze`d. A JS caller could mutate the
   shared bounds at runtime. Freeze it (deep freeze the two inner objects).
7. `food-lines.ts:450`: `/[.!?…]+$/u` backtracks quadratically on long runs of dots. Worst case is about 8.5 ms for
   `'.'×1999 + 'x'`. That is within the bound because `NOTE_MAX` caps input at 2,000. A reverse scan would make it
   linear.
8. Abbreviation periods stay in queries: `1 med. apple` gives query `med. apple`, and the same happens with `lg.`
   and `pcs.`. Search tokenisation will most likely absorb this; optionally strip a trailing period from known
   abbreviations in the query.
9. `docs/notes/B1b.md` lines 36 and 48 were edited for C1, which is outside the B1c Part D list. The edits are
   correct and needed (they describe the new custom shape). I flag this only for scope bookkeeping.
10. B1's `packages/core/src/schema/tables/targets.ts` (b1-core-schemas working copy; read only, not part of this
    range) documents `proteinGPerKg` as "g per kg of body weight". Core multiplies by the protein basis (lean mass
    or the BMI-25 reference weight). B1 should reword the comment to "per kg of protein basis (see
    core/nutrition/macros)".
11. "peanut butter and a jelly sandwich" splits into two items at "and a". This follows spec B4 (an article after
    "and" starts a new item) and is listed only for awareness.

## Missing deliverables

None. Every B1c Step 0, Part A–D and "Done means" item is present, and every C1 brief item is present.

## Mutation spot checks (14 run, 14 killed)

Each mutation was applied alone. I ran the relevant Vitest file, then restored the original bytes. `git status` was
clean afterwards.

| # | Mutation | File | Result |
|---|---|---|---|
| 0 | custom protein min `<` → `<=` (limit boundary) | macros.ts | killed (2 failed) |
| 1 | custom fat max `>` → `>=` (limit boundary) | macros.ts | killed |
| 2 | custom protein uses body weight instead of the basis | macros.ts | killed |
| 3 | custom basis ignores only the BMI-25 reference | macros.ts | killed |
| 4 | `CUSTOM_MACRO_LIMITS.fatPct.min` 20 → 15 | macros.ts | killed |
| 5 | locale-separator rule dropped (decimal separator rule) | decimal.ts | killed |
| 6 | apostrophe grouping removed | decimal.ts | killed (2 failed, including the A7 round-trip) |
| 7 | lakh grouping removed | decimal.ts | killed (2 failed) |
| 8 | `-0` → `+0` normalisation removed | decimal.ts | killed |
| 9 | `MAX_SAFE_INTEGER` check removed | decimal.ts | killed |
| 10 | unit-dot protection removed | food-lines.ts | killed (3 failed) |
| 11 | percentage guard removed | food-lines.ts | killed |
| 12 | conjunction-start guard removed | food-lines.ts | killed |
| 13 | quick-add float epsilon removed | quick-add.ts | killed |

## C1 vectors, re-derived by hand

Base case: 80 kg, 180 cm (BMI 24.7), balanced versus custom `{ 2.25, 30 }` at 2,276 kcal.

| Vector | Hand computation | Code |
|---|---|---|
| a. custom equals balanced | Protein 2.25 × 80 = 180 g (720 kcal). Fat 0.30 × 2276 / 9 = 75.9, rounded to 76 g. Carbs (2276 − 720 − 682.8) / 4 = 218.3, rounded to 218 g. | 180 / 76 / 218, identical to balanced |
| b. lean mass mode | 90 kg at 20% body fat gives 72 kg lean. 2.5 × 72 = 180 g. | basis 72, protein 180 |
| c. BMI ≥ 30, no body fat | Reference weight 25 × 1.8² = 81 kg. 2 × 81 = 162 g. | basis 81, protein 162 |
| c2. BMI exactly 30 | Reference weight is used (inclusive `>=`). | ✓ |
| c3. BMI ≥ 30 with body fat, lean mode off | Body weight is the basis. | ✓ |
| d. inclusive limits | 0.8, 4, 20 and 80 are accepted. | ✓ |
| d. just outside the limits | 0.79, 4.01, 19.9, 80.1, and ±1e-12 past each bound return null. | ✓ |
| e. bad or missing split | NaN, ±Infinity, missing, `null` or `undefined` custom with preset `custom` returns null. | ✓ |
| f. protein independent of energy | At 2,000 and 2,600 kcal, protein stays 162 g; only fat and carbs move. | ✓ |
| g. property | 200k independent brute-force cases. | 0 mismatches |

- **`lowFat`:** removed from the `macroTargets` result and from `proposeCheckIn(...).inputs.macroDetails`.
  `targets.test.ts` asserts `'lowFat' in x === false`. A repo search finds `lowFat` only in notes and that
  assertion.
- **Check-in forwarding:** `checkin.ts` forwards `custom` unchanged through the `...input.macros` spread. The check-in
  vectors in the C1 test exercise this path.

## Schema bounds comparison (read only)

In the b1-core-schemas working copy, `packages/core/src/schema/tables/targets.ts:33-35` has
`proteinGPerKg: z.number().min(0.8).max(4)` and `fatPct: z.number().min(20).max(80)`.

- Both are inclusive and match `CUSTOM_MACRO_LIMITS` exactly.
- **Caveat:** B1's committed HEAD `6b2f2ec` still has `fatPct` 0–100. The 20–80 bounds exist only uncommitted in
  B1's working copy (and its arbitraries), so the post-merge contract test (B1c.md:98) must run against B1's final
  commit.

## Checked and fine

- **Scope and import rules:**
  - Changed files are only those B1c and C1 allow: four text modules and their tests, `text/index.ts`, `macros.ts`,
    `targets.test.ts`, `B1b.md` and `B1c.md`.
  - `packages/core/src/schema` is untouched, and no dependencies were added.
  - Step 0: `ea3407c` is an ancestor of the integration branch.
- **Part A, decimal.ts:**
  - **A1–A6:** every spec vector re-derived and passing.
    - Locale tags are trimmed and normalised (`en_US`, `de_DE.UTF-8`, `@euro`, `''`, `C`, `POSIX`, garbage, a
      300-character tag), and `decimalSeparatorFor` never throws.
    - Apostrophe and U+2019 grouping work; Indian lakh grouping works; mixed grouping kinds are rejected.
    - The ambiguous grouped integer `1,500` is read with the locale separator.
    - The 64-character cap and the BigInt `MAX_SAFE_INTEGER` check work, non-Latin digits are rejected, and `-0`
      becomes `+0`.
  - **A7 round trip:** the test really iterates 17 locales (including `ar-EG-u-nu-latn`), grouped and ungrouped,
    via `decimalSeparatorFor`.
    - My own sweep covered 83 locales × 4,020 values with `maximumFractionDigits: 2`, grouped and ungrouped.
    - It had 0 failures and 0 own-locale misreads.
- **Part B, food-lines.ts:**
  - **B1–B5:** all spec vectors pass, plus the B1b regressions: sentence and dictation splitting, title and unit
    periods, percentages kept with the name, conjunctions inside names, compound `lb oz`, attached units, and
    brand names.
  - **Limits:** `FOOD_LINES_MAX` allows 50 rows and returns `tooManyItems` at 51 for `, `, `. `, ` and ` and `\n`
    separators. 2,000 characters is accepted and 2,001 returns `tooLong`.
  - **Timing:** the 2,000-character bound holds. Worst steady state is about 8.5 ms (nit 7), others are under
    6 ms, and fuzz p99 is 1.1 ms.
  - **Output:** deterministic, and every quantity is positive and finite.
- **Part C, quick-add.ts:**
  - `-0` normalises to `+0` for kcal, kJ, every macro and derived energy.
  - The +25% warning has no false positives at exactly +25% (199,991 kJ cases and 20,000 kcal cases) and no misses
    at +0.01 kcal. Example: 418.4 kJ with 31.25 g protein gives no warning.
  - 30/40/15 g derives 415 kcal. `noValue` and `invalidAmount` work.
- **Part D, docs:**
  - All 4 text modules have header comments.
  - The B1b.md `quickAddEntry` row is fixed.
  - The B5a `useGrouping: false` note and the B7c note on both `lifeStage` shapes are present.
- **C1 math:** see the table above. The B7c guidance in B1c.md:79 and 95–100 covers the new `custom` shape, the
  exported limits and the `lowFat` removal. Issue 3 is the one gap.

## Unverified

- The B1 schema bounds were read from an uncommitted working copy that another worker is editing. The final
  committed B1 values are **unverified** (see the caveat above).
- Timing figures come from one Windows machine running Node 26. I did not measure on iOS Safari or JavaScriptCore;
  that is **unverified**, but the bound is linear except for nit 7.
