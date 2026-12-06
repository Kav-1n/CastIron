# B1c — Text parser hardening (decimal input, FD-8 multi-add, quick add)

| Field | Value |
|---|---|
| Task | B1c (follow-up to B1b) |
| Author model | Gemini 4 Carbon High (Antigravity) |
| Reviewer | Claude Opus 5.5 High, the B1b re-reviewer (different model family) |
| Worktree / branch | `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b1b-domain-math`, branch `Kav1n/b1b-domain-math` (shared with the finished B1b author and reviewer; you are the only writer) |
| Source of the issues | `docs/notes/B1b-review.md`, section "Re-review (fix round 2)", new issues 1 to 11 |
| Time box | 2 to 3 hours |

## Why

B1b passed review and is merged into `Kav1n/feat-fitness-nutrition-app` (b80124d). The reviewer found 5 minor issues and
6 nits in the new text parsers. B5a (food logging UI) will call these parsers on every Quick Add form and every Multi-Add
paste or dictation, so they must handle real phone input before B5a starts. Read the reviewer's section first: it has
exact reproductions.

## Scope

Allowed files:
- `packages/core/src/text/decimal.ts`, `food-lines.ts`, `quick-add.ts`, `index.ts` and their `*.test.ts` files
  (new test files inside `packages/core/src/text/` are fine);
- `docs/notes/B1b.md` (only the corrections listed in part D);
- `docs/notes/B1c.md` (new, your hand-off note).

Do not change any other file. Do not change exported names or result shapes except where this spec says so. Keep zero
new dependencies. Follow AGENTS.md (TypeScript strict, tests, no placeholders).

## Step 0

`git merge Kav1n/feat-fitness-nutrition-app` (head b80124d or later) into `Kav1n/b1b-domain-math`. This should be a fast
forward. Then `. .\scripts\env.ps1; npm ci` only if `node_modules` is missing or stale.

## Part A — `decimal.ts`

A1. **`decimalSeparatorFor` never throws.** Trim the tag. Treat an empty tag as `undefined` (runtime default locale).
Cut the tag at the first `.` or `@` (POSIX and iOS forms such as `de_DE.UTF-8`, `de_DE@euro`,
`en_US@calendar=japanese`) and replace `_` with `-`. If `Intl` still throws, fall back to the runtime default, then to
`'.'`. Vectors: `en_US` → `.`, `de_DE` → `,`, `de_DE.UTF-8` → `,`, `''` → the runtime default, `xx_YY` and `!!` →
no throw.

A2. **Apostrophe grouping (de-CH, it-CH, fr-CH and similar).** Accept U+0027 `'` and U+2019 `’` as grouping characters
with the same three-digit group rule as the other grouping characters. An apostrophe is never a decimal mark.
Vectors (under both separators): `1'000.11` → 1000.11, `1’000.11` → 1000.11, `1'000'000` → 1000000, `1'000,5` → 1000.5,
`1'00` → invalid, `'1000` → invalid, `1000'` → invalid.

A3. **Indian (lakh) grouping.** Accept an integer part whose first group has 1 or 2 digits, followed by one or more
groups of exactly 2 digits, then a final group of exactly 3 digits, all separated by `,` (as en-IN and hi-IN format
them). No other reading of such a string is valid, so accept it under both separators.
Vectors: `1,00,000.27` → 100000.27, `1,00,000` → 100000, `12,34,567` → 1234567, `10,00,000` → 1000000,
`1,00,00,000` → 10000000, `1,0,000` → invalid, `1,00,00` → invalid, `100,00,000` → invalid.

A4. **One grouping kind per number.** The kinds are: space-like (U+0020, U+00A0, U+202F, U+2009, which may mix with
each other), `.`, `,`, and apostrophe-like (U+0027, U+2019, which may mix with each other). If the integer part needs
two different kinds, return `invalid`. If a lone non-locale separator is followed by exactly 3 digits and the integer
part before it is itself grouped, the reading is ambiguous: return `invalid`. Vectors: `1.200 000,5` → invalid;
`1 000.000` → 1000 with `.` and invalid with `,`; `1 234,5` → 1234.5 (both); `1.234.567,89` → 1234567.89 (both);
`1 234.567,89` → invalid. Every A2 vector from B1b fix round 2 must still pass unchanged (the existing tests cover them).

A5. **Range.** Return `invalid` when the integer part, after removing grouping, is greater than
`Number.MAX_SAFE_INTEGER`, and when the trimmed input is longer than 64 characters. Vectors: `9007199254740991` → ok,
`9007199254740992` → invalid, `99999999999999999999` → invalid.

A6. **No negative zero.** `parseDecimal('-0', { allowNegative: true })` and `'-0,0'` return `0` (`Object.is(v, 0)`).

A7. **Tests.** Extend the fast-check round trip (integer cents on [0, 1e6)) to these locales, formatting with grouping
on and with `useGrouping: false`, and parsing with `decimalSeparatorFor(locale)`: en-US, en-GB, de-DE, fr-FR, es-ES,
it-IT, pt-BR, nl-NL, sv-SE, pl-PL, de-CH, it-CH, fr-CH, en-IN, hi-IN, ja-JP. Add `-u-nu-latn` where a locale's default
digits are not Latin (Arabic-Indic and other digit sets stay `invalid`, never misread; keep that test). Every value must
round-trip exactly. If a locale cannot round-trip, stop and explain why in the note rather than special-casing it.

## Part B — `food-lines.ts` (FD-8 multi-add)

B1. **Conjunctions inside food names (half and half).** Split at `and`, `plus` or `&` only when the text after it starts
with a quantity followed by non-empty food text (after removing any unit and a leading `of`), and the text before it has
food text beyond a bare quantity and unit. A quantity whose remaining text starts with a conjunction is not a quantity:
use the whole source as the query with `amount: null`. Vectors:
- `2 tbsp half and half` → portion tbsp 2, query `half and half`;
- `half and half` → amount null, query `half and half`;
- `coffee with half & half` → amount null, query `coffee with half & half`;
- `rice and half an avocado` → `rice` (amount null) and count 0.5 `avocado`;
- every B1b split vector still passes: `rice and 2 eggs`, `fish and chips and 2 beers`, and the no-split cases
  `salt and pepper`, `bread & butter`, `peanut butter and jelly sandwich`, `one and a half cups rice`.

B2. **Percentages belong to the food.** A number followed by optional spaces and `%` is not a quantity. Vectors:
`0% greek yogurt` → amount null, query `0% greek yogurt`; `2% milk` → amount null, query `2% milk`; `2 % milk` → amount
null, query `2 % milk`; `1 cup 2% milk` → portion cup 1, query `2% milk`; `200 g 0% greek yogurt` → 200 g, query
`0% greek yogurt`.

B3. **Sentence punctuation from dictation and typing.** iOS dictation inserts periods at pauses. Treat `.`, `!`, `?` or
`…` followed by whitespace or the end of the text as an item separator, except:
- inside a number (`1.5`, `1,5`);
- right after a unit token (`2 tsp. sugar`, `12 oz. steak`, `1 lb. beef`, `8 fl. oz juice`);
- right after a short abbreviation from a fixed list: at least `dr, mr, mrs, ms, st, mt, jr, sr, vs, approx, no, pkg,
  pc, pcs, lg, med, sm, fl` (case-insensitive, whole word).
Strip trailing sentence punctuation from every query. Vectors:
- `200 g chicken breast. 150 g rice. 1 banana.` → 3 rows: 200 g `chicken breast`, 150 g `rice`, count 1 `banana`;
- `2 eggs.` → count 2 `eggs`;
- `Two eggs. Toast with butter.` → count 2 `eggs`, then amount null `Toast with butter`;
- `2 tsp. sugar` → portion tsp 2, `sugar`;
- `1 can Dr. Pepper` → portion can 1, query `Dr. Pepper`;
- `1.5 kg potatoes. 2 eggs` → 1500 g `potatoes`, count 2 `eggs`;
- `200 g rice!` → 200 g `rice`.
Splitting must count toward `FOOD_LINES_MAX` like other separators.

B4. **Misread quantities become visible errors.**
- Accept `fl\.?\s*oz\.?` and `fl\.?\s*ounces?` as fluid ounces (`8 fl. oz juice` → 8 floz `juice`).
- A number written directly against letters (`200g`, `1.5kg`, `2tbsp`) is a quantity only when the letters are a unit
  token. Otherwise the whole source is the query with `amount: null` (`7up` → query `7up`).
- If the text left after the quantity and unit starts with a digit, `-`, `−` or `/`, return `invalidQuantity` (the row
  stays editable). Vectors: `1 200 g rice`, `2-3 eggs`, `1/2/3 eggs` → `invalidQuantity`.
- Compound imperial weight: `<n> lb <m> oz` (with optional periods, singular or plural) is one measure in oz.
  `1 lb 2 oz steak` → 18 oz `steak`; `2 lbs. 4 oz. ground beef` → 36 oz `ground beef`.
- Number words: add thirteen to nineteen, the tens twenty to ninety, compounds (`twenty-five`, `twenty five`), and
  `<one..nine> hundred` optionally followed by `and` and 1 to 99 (`two hundred grams chicken` → 200 g `chicken`;
  `one hundred and fifty g rice` → 150 g `rice`, not split at `and`). Add `dozen`: `a dozen eggs` → count 12,
  `2 dozen eggs` → count 24, `half a dozen eggs` → count 6.
- English only. Matching stays case-insensitive and whole-word.

B5. **Robustness.** Keep the existing fast-check property (never throws; every quantity is finite and above 0). Add a
2,000-character adversarial timing test for the new rules (sentence punctuation, many `and`/`&`, many `%`, long number
words): the worst case must stay under 50 ms in CI. No regular expression may backtrack catastrophically. Output stays
deterministic.

## Part C — `quick-add.ts`

C1. **Negative zero.** Treat `-0` like `0` in energy and every macro: the stored values are `+0`.

C2. **Tolerance epsilon.** The `macrosExceedEnergy` test must not fire at exactly +25 % because of float error.
Compare with a small tolerance (for example `macroKcal - energyKcal > energyKcal * LABEL_ENERGY_TOLERANCE + 1e-9`).
Vectors: 418.4 kJ with 31.25 g protein → no warning; 100 kcal with 125.01 kcal of macros → warning (unchanged).

## Part D — docs

- `docs/notes/B1b.md`: fix the table row that still lists `parseQuickAdd`. In the B7c section, add that
  `{status: 'lifeStage'}` can arrive without `minimumKcal` (from `energyGoal`, for example pregnancyT2 with a manual
  1,700 kcal target and goal `lose`), so B7c must handle both shapes. In the B5a section, add that editable numeric
  fields are pre-filled with `Intl.NumberFormat(locale, { useGrouping: false })`.
- Add a short module header comment to `text/index.ts`, `decimal.ts`, `food-lines.ts` and `quick-add.ts`: what the
  module does, who calls it, and the rules that are deliberately not supported.
- `docs/notes/B1c.md`: outcome, files changed, a table of every item above (item, change, test names), commands run with
  results, decisions (and why), open issues, and follow-ups.

## Done means

- All vectors above are tests and pass, and every existing test still passes.
- `. .\scripts\env.ps1; npm run ci` exits 0 in this worktree. If the Playwright port collides with another checkout,
  wait and rerun; do not change config.
- `packages/core/src/text` keeps 100 % line coverage and at least 94 % branch coverage.
- Work is committed on `Kav1n/b1b-domain-math` with clear messages (`fix(core): …`, `test(core): …`,
  `docs(notes): …`). Do not commit anything under `data/`, `.cache/` or `apps/web/public/data/`.
- You send `worker_done` with the outcome, the final commit, the CI result and anything left open.
