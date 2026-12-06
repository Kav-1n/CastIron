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

---

## Re-review 1 (fix round 1)

VERDICT: PASS

- Scope: fix commits bdb420c, ba51d76 and 855d26f, read as `git diff 7fd4b46 855d26f`, against the coordinator's fix brief
  (`b1c-fix1.txt`). Reviewer: Claude (cross-family). Date: 2026-12-06.
- `npm run ci` exited **0**.
  - Vitest: 18 files and **279/279** tests passed. Playwright: **27/27** passed.
  - Coverage: `packages/core/src/text` 99.71% statements, 98.73% branches, 100% functions, 100% lines.
    `food-lines.ts` misses only the `if (!p) return false` statements at 494–496. `macros.ts` is at 100% lines and
    95.45% branches.
  - `npm audit --audit-level=high` passed; the same 4 moderate glob advisories as before remain.
- Scope check: `git diff --stat 7fd4b46 855d26f` shows only allowed files: `food-lines.ts`, `food-lines.test.ts`,
  `macros.ts`, `targets.test.ts`, `B1b.md` and `B1c.md`. `packages/core/src/schema` and the task specs are untouched,
  and existing tests only gained lines (no existing food-lines expectation was edited).

### Counts by severity

| Blocker | Major | Minor | Nit |
|---|---|---|---|
| 0 | 0 | 1 | 2 |

### Brief items

| Item | Status | Evidence |
|---|---|---|
| 1. Unit-word period protected only after a quantity | **Resolved** | `food-lines.ts:270-283` (`QUANTITY_END_WORDS`, `VULGAR_SET`), `food-lines.ts:487-512` (`isPrecededByQuantity`), `food-lines.ts:523-524`. New test `[FD-8] protects unit/portion periods only when directly preceded by a quantity` (`food-lines.test.ts:223`). I ran the vectors on the old tree (7fd4b46) and on HEAD: all 7 merge vectors were one row before and are split correctly now. All 5 keep-together vectors are unchanged. |
| 2. `customSplitMinimumKcal` | **Resolved** | `macros.ts:176-207`; shared helpers `resolveProteinBasisKg` (`macros.ts:55-72`) and `isValidCustomSplit` (`macros.ts:74-86`) are now used by both functions. Barrel export via `nutrition/index.ts:5` (`export * from './macros.ts'`) and package entry `./nutrition`. Test `[TG-1] finds the exact minimum whole-kcal energy for a custom macro split` (`targets.test.ts:540`). Details below. |
| 3. B5a, B7a and B7c guidance | **Resolved**, with one gap (issue 1) | `B1b.md:120` and `B1c.md:78` now cover `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })`, `invalidQuantity`/`missingFood` rows, and `FOOD_LINES_MAX` (I re-checked that 50 rows are accepted and 51 return `tooManyItems` for `. `, `, `, ` and `, `\n` and `! `). `B1c.md:99` covers B7c and B7a. |
| 4. Nits 4–7 | **Resolved** | See below. |

**Item 4, in detail:**
- **Nit 4:** `git grep fatWarning 855d26f` finds only notes, the checkpoint log and the new assertion
  `expect('fatWarning' in MACRO_RULE).toBe(false)` (`targets.test.ts:314`). Nothing in the code reads it.
- **Nit 5:** property 4g now computes the expected basis and protein floor from weight, height, body fat and
  `leanMassMode` (`targets.test.ts:517-531`), independently of `out.proteinBasisKg`.
- **Nit 6:** `CUSTOM_MACRO_LIMITS` is frozen at all three levels (`macros.ts:30-33`), and three `Object.isFrozen`
  assertions check it. The literal type is kept: the test assigns it to a variable typed
  `{ readonly min: 0.8; readonly max: 4 }` (and the same for fat), and `typecheck` passes.
- **Nit 7:** the reverse character-code scan (`food-lines.ts:461-473`) is linear. My 2,000-character adversarial set
  now has a worst case of **0.54 ms** (8.5 ms before; `'.'×1999+'x'` is no longer the worst input). The test suite
  includes `'.'.repeat(1999) + 'x'` under the 50 ms bound.

### Item 1: my adversarial vectors (script `r1_food.mts`, comparing old and new; 0 failures)

- **Protected (still one item) after a quantity:**
  - number words: `a cup. milk`, `an ounce. cheese`, `one cup. rice`, `One cup. rice`, `half cup. oats`, `half a cup. oats`, `one and a half cups. rice`, `twenty g.`, `twenty-five g.`, `two hundred g.`
  - fractions: `1/2 cup.`, `1 1/2 cups.`, `1 / 2 cup.`, `½ tsp.`, `1½ tsp.`, `1 ½ tsp.`
  - fluid ounces: `8 fl. oz.`, `8 fl oz.`, `8fl. oz.`
  - de-DE decimals: `1,5 oz. Milch`, `1,5 l. Milch. 2 Eier` (split after Milch), `0,25 kg. Quark`; also `1.5 oz.`
  - attached: `12oz. steak. 2 eggs`, `200g. rice`
  - compound weight: `2 lbs. 4 oz. ground beef` (36 oz)
- **Now split, with no quantity before the unit word:** `pizza slice. apple`, `protein bar. 2 eggs`, `v2 bar. 1 egg`,
  `7up can. 1 egg`, `2% bar. 1 egg`, `Kale-tofu bowl, small. 2 eggs`, `Mr. Big bar. 1 egg`, `Dr. Pepper can. 1 egg`,
  `Иван bar. 1 egg`, `café bar. 1 egg`, and a 100-character name before `bar.`. `St. Louis ribs. 2 eggs` is unchanged.
- **Ranges** (`2-3 slices.`) count as preceded by a quantity, as intended.
- **The skipped optional split is documented** at `B1c.md` "Skipped optional behavior", with the
  `2 lbs. 4 oz. ground beef` reason. The residual behaviour is identical to before the fix:
  - `1 cup. 2 eggs`, `2 slices. 1 apple` and `Two cups. 1 egg` give a visible `invalidQuantity` row.
  - `Have a bar. 2 eggs` still merges silently into one null-amount row, because `a` counts as a quantity.
  - This is acceptable within the brief. The silent case needs the leading `a`, and the user still sees the merged
    row in the review list.
- I re-ran my B1c script `c_food.mts`: every earlier vector gives the same result. The one "FAIL" is my own wrong
  expectation from the first review.

### Item 2: `customSplitMinimumKcal`

**Hand derivation of the review vector** (100 kg, 180 cm, no body fat, `{ proteinGPerKg: 3, fatPct: 50 }`):
- BMI = 100 / 1.8² = 30.86 ≥ 30, so the basis is the reference weight 25 × 1.8² = 81 kg (`macros.ts:65-70`).
- Protein = max(ceil(0.8 × 100), round(3 × 81)) = max(80, 243) = 243 g, which is 972 kcal.
- Fat at energy e is e × 0.5 / 9 = e / 18. The fat floor ceil(0.2e / 9) never binds at 50%, so fat
  = round(e / 18) g.
- `macroTargets` rejects when 972 + 9 × round(e / 18) > e + 4.5 (`macros.ts:145`).
- Walking the values:
  - e = 1,934: round(107.44) = 107 g, so 1,935 ≤ 1,938.5. Accepted.
  - e = 1,935 to 1,939: round(e / 18) = 108 g, so 1,944 > e + 4.5. **Rejected.** This hole is why the answer is not
    1,934.
  - e = 1,940 to 1,943: 108 g, so 1,944 ≤ e + 4.5. Accepted.
  - e ≥ 1,944: 9 × round(e / 18) ≤ e / 2 + 4.5, so the total is ≤ 972 + e / 2 + 4.5 ≤ e + 4.5. Accepted for every
    larger e.
- So **E = 1,940** is correct under the contract. The code agrees: 1,800 and 1,935–1,939 are null, 1,934 and 1,940+
  are accepted, and at 1,940 the result is 243 g protein, 108 g fat, 0 g carbs, 1,944 kcal published.

**Why the method is exact:**
- **Upper bracket** `eUpper = ceil((4P + 9) / (1 − f))`. Every e ≥ eUpper is accepted:
  - 9 × fatG ≤ max(0.2e + 8, f·e + 4.5).
  - With f ≥ 0.2, e(1 − f) ≥ 4P + 9 implies both 0.8e ≥ 4P + 3.5 and e(1 − f) ≥ 4P.
- **Lower bracket** `eLower = floor((4P − 9) / (1 − f))`. Every e < eLower is rejected, because
  9 × round(e·f / 9) ≥ e·f − 4.5.
- **Walk:** it goes down from eUpper and stops at the first null, so it returns exactly the smallest E with every
  integer in [E, ∞) accepted.
- **Agreement with `macroTargets`:** the answer is always confirmed by calls to `macroTargets`. The basis and split
  validation are shared code. Only the protein gram line (`macros.ts:189-193`) is a copy used to place the brackets
  (nit 3).
- **Walk length:** at most about 18 / (1 − f) ≤ 90 calls.

**My brute force** (`r1_macros.mts`):
- 2,500 random valid inputs:
  - 25% placed at BMI 30 ± {0, 1e-9, 0.1%, 1%}, including 180 cm / 97.2 kg;
  - lean-mass mode on and off, with body fat null or 0.5–75%;
  - 30% of cases with protein at exactly 0.8 or 4, and 30% with fat at exactly 20 or 80;
  - tiny bodies (1–30 kg, heights 50–120 cm) and huge ones (250–600 kg, up to 250 cm).
- The reference is an independent downward scan from 20,000, extended to 60,000 when 20,000 itself is rejected.
- Result: **0 mismatches**. Answers ranged from 9 to 21,511 kcal.
- **Null cases** all return null: weight 0, −1, NaN or ∞; height 0 or NaN; body fat −1 or NaN; presets balanced and
  keto; custom missing or `null`; protein 0.7999999 or −∞; fat 80.000001; weight 1e16.
- **Same answer as `macroTargets`:** body fat 100 and 0, lean mode with no body fat, and an `energyKcal` key passed by
  a JS caller (it is overwritten) all give the same answer as the brute-force reference.
- **Run time:** mean **0.005 ms** per call. The maximum was 0.18 ms over 2,500 random cases and 0.24 ms over 2,000
  fat-80% cases, which have the longest walk. That is far under the 5 ms per-keystroke budget for B7a.

### Mutation spot checks (10 run, 9 killed, 1 equivalent)

Each mutation was applied alone and restored afterwards; `git status` was clean.

| # | Mutation | Result |
|---|---|---|
| 0 | Protein floor dropped from the bracket estimate | killed (`[TG-1] finds the exact minimum…`) |
| 1 | Backward walk removed (returns eUpper) | killed |
| 2 | Walk skips holes (`continue` instead of `break`) | killed |
| 3 | Lower bracket raised by 40 | killed |
| 4 | `CUSTOM_MACRO_LIMITS.fatPct` not frozen | killed |
| 5 | Quantity check always true (old behaviour) | killed (new FD-8 test) |
| 6 | Number word `a` removed | killed |
| 7 | `fl` skipping removed | killed |
| 8 | Vulgar-fraction branch removed | killed |
| 9 | Reverse scan ignores `…` | survived, but **equivalent**: `…` never protects a period, so `splitSentences` already removes it. Twelve probe inputs gave identical output with and without the mutation. No action needed. |

### Issues

#### 1. minor — the B7c guidance compares against an energy that `proposeCheckIn` does not return, and misses the weekly-cap case
- **Where:** `docs/notes/B1c.md:99`, `packages/core/src/nutrition/checkin.ts:277-290`.
- **What is wrong:** the guidance tells B7c to compare "the proposed energy" with `customSplitMinimumKcal`. There are
  two problems:
  1. **The energy isn't available.** When the custom split fails, `proposeCheckIn` returns a bare
     `{ status: 'invalid' }` (`checkin.ts:290`). B7c would have to re-derive the clamped `energyKcal` from
     `checkin.ts:277-280` itself.
  2. **The comparison can be wrong.** `proposeCheckIn` calls `macroTargets(macroInput, minimumKcal, maximumKcal)`
     with the weekly adaptive cap as `maximumKcal`. When the cap clamps the energy just above the split minimum, the
     rounded protein-plus-fat energy can exceed the cap. Then `maxCarbs < 0` (`macros.ts:151-155`) and the proposal is
     `invalid` even though the energy is at or above `customSplitMinimumKcal`. B7c would then show no explanation.
- **Evidence** (`r1_max.mts`), using the review vector with `customSplitMinimumKcal = 1940`:
  - `macroTargets({ ...rv, energyKcal: 1940 })` is accepted.
  - With `maximumKcal` 1,940, 1,941 or 1,942 (and `energyKcal` equal to that cap), the result is **null**, because the
    published energy would be 1,944.
  - At 1,944 with cap 1,944 it is accepted.
- **Expected fix** (docs only, within this branch's allowed files): reword the B7c sentence in `B1c.md:99` as follows.
  - "With `preset: 'custom'`, treat `{ status: 'invalid' }` as 'the split no longer fits' whenever
    `customSplitMinimumKcal(...)` (called with the same trend weight, height, body fat and split) is non-null.
    Show that minimum as the lowest calorie target the split supports, and offer to edit the split."
  - This drops the comparison with an energy the UI doesn't have.
  - Optional coordinator follow-up, outside this brief because `checkin.ts` was not an allowed file: return
    `{ status: 'invalid', reason: 'customSplit', energyKcal, minimumKcal }` from `checkin.ts:290`.

#### 2. nit — the contract above 20,000 kcal is not documented or tested
- **Where:** `macros.ts:176-179`, `targets.test.ts` property (weight ≤ 180 kg).
- **What happens:** the function returns the true threshold even when it is above 20,000. For example,
  600 kg / 250 cm with `{ 4, 80 }` gives 12,495, and three of my random huge-body cases gave values up to 21,511.
  Under the brief's wording ("every integer from E up to 20,000") that case is vacuous.
- **Assessment:** returning the real minimum is the more useful behaviour. But the JSDoc doesn't say so, and the
  property's generator never produces a minimum above about 14,400. If it did, the test's brute force, which starts
  from 20,000 and is initialised to 20,000, would report a false failure.
- **Fix:** add to the JSDoc "can exceed 20,000 for very large bodies; every integer energy ≥ the result is accepted",
  and either cap the property generator explicitly or extend its scan.

#### 3. nit — the bracket estimate copies the protein gram formula
- **Where:** `macros.ts:189-193` duplicates `macros.ts:129-131`.
- **Risk:** correctness still rests on the `macroTargets` calls. A future drift in the copy would still give a wrong
  answer: too-high protein raises `eLower` and stops the walk early, and too-low protein makes `macroTargets(eUpper)`
  null so the function returns null.
- **Fix:** move the protein gram computation into a shared helper used by both functions. Mutation #0 shows the
  current tests would catch the floor being dropped, so this is low priority.

### Checked and fine
- Every required vector in brief item 1, plus about 60 of my own. Every "Done means" item for the fix round: a CI pass
  and the `B1c.md` "Fix round 1" table. Its file:line references match HEAD to within a line or two.
- The `customSplitMinimumKcal` tests:
  - the review vector reports 1,940 (above 1,800) and its derivation is written in a comment;
  - a second hand vector (90 kg, `{ 2, 30 }`, minimum 1,022);
  - null cases for preset, split and body inputs;
  - a fast-check property against a brute-force scan over 1–20,000.
- The doc text for B5a in `B1b.md:120` and `B1c.md:78` is accurate. I checked it against `parseFoodLines`' real output
  for the `,` separator (`1,500 kg` gives 1,500 g), the `invalidQuantity` rows, and the 50/51-row limit.

### Unverified
- I did not run a full end-to-end `proposeCheckIn` scenario that hits the weekly-cap case in issue 1. The evidence is
  `macroTargets` called with the same arguments that `checkin.ts:289` passes. Whether a real history can produce a cap
  within 4 kcal above the split minimum is **unverified**; it is plausible but rare.
