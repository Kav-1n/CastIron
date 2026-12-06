VERDICT: FIX NEEDED

# B2-review — Independent review of B2 (data pipeline)

- **Reviewer:** independent (different model family from the author, gemini-4-carbon), 2026-12-06.
- **Reviewed:** `git diff 205cc25...2617df6` on `Kav1n/b2-data-pipeline` (3 commits, 52 files). Every changed file was
  read, tests included. The data was checked with my own Python and Node scripts against the pinned zips in
  `tools/data/.cache/`. None of the pipeline's code was reused. Scratch work: `%LOCALAPPDATA%\Temp\b2rev\`, outside the repo.
- **Repo state after the review:** no edits except this file. `tools/data/reports/` did not change. `apps/web/public/data/` was deleted.

## Summary of results

| Check | Result |
|---|---|
| `npm run ci` | **PASS** (exit 0, 210 s): Vitest 15 files / 258 tests passed; Playwright 27 passed (19.8 s). The stderr line `unhandled error boom` is an expected `app.test` case. Port 4310 was free; no rerun needed. |
| Full `data:build` from cache | **PASS**: 420 s wall time (7 min 0 s), **peak working set 1,156 MB** (polled every 0.5 s through `PeakWorkingSet64`). |
| Reproducibility | **PASS.** Afterwards `git status` was clean: all 7 committed reports came out byte-identical, so every bundle filename, SHA-256, count and size total matches. A second standalone `data:upc` run (409 s, exit 0) produced SHA-256-identical files for all 1,000 shards, and `reports/upc.json` was unchanged. |
| `sources.json` SHA-256 and bytes vs `Get-FileHash` of the 9 cached files | **PASS**, all 9 match. A mismatch throws (`lib/sources.ts:94-99`). |
| Generic foods, recomputed independently (all 13,428) | 13,415 match exactly. The other 13 are 0-kcal `ml` beverages where my script could not infer density (my artifact, not a bug). **However, 43 foods get their energy from partial macros: issue 1.** |
| UPC shards, recomputed independently | 1,000 files, 429,420 items. Shard key, latest-record rule, `discontinued`, schema bounds and nutrient mapping all match. Issues 1, 4, 6, 7. |
| Blocklist, words, exercises | Pass, with minor issues (8, 9). |

## Issues (most severe first)

### 1. BLOCKER — The `4P + 4C + 9F` fallback runs on partial macros and ships wildly wrong calories (generic foods and UPC)
- **Where:** `tools/data/src/lib/nutrients.ts:174-176`
  (`else if (protein !== undefined || carbs !== undefined || fat !== undefined)`, missing macros counted as 0).
- **What is wrong:** when a record has no energy row, any one macro is enough to produce a calorie value. Missing
  macros count as 0, so the result is far too low. ARCH §11.2 says to "drop items without usable energy"; a
  protein-only sum is not usable energy. The client's ±25% plausibility rule can't catch it, because the energy
  is derived from those same macros and so always agrees with them.
- **Evidence, generic foods** (43 foods use `4p_4c_9f`; checked from the raw Foundation `food_nutrient.csv`):
  - `fdc:2758986` "Mayonnaise, Regular" → **5.0 kcal/100 g**. Foundation reports protein, plus fatty acids of
    ≈70 g, but no 1004 or 1085, and no energy. Real value ≈680.
  - `fdc:2758987` "Salad dressing, Italian dressing, commercial, regular" → **2.25 kcal**. It **won the
    `duplicate_normalized_name` dedupe against SR `fdc:171019` (240 kcal)**, so the correct record is dropped.
  - `fdc:2758981` "Edamame, frozen, prepared" → 47.6 kcal. It beat SR `fdc:168411` (121 kcal) and **is the target of
    the `edamame` alias**.
  - `fdc:2727581` "Blackberries, raw" → 6.1 kcal (real ≈43). It **is the target of the `blackberries` alias**.
  - Watermelon `2747675` 3.5 kcal. Pawpaw, spaghetti squash, rutabaga, tomatillos, napa cabbage, leeks, scallions
    and shallots: each 3–6 kcal. Prune juice 1.7, pomegranate juice 0, tart cherry juice 0.6.
  - The 17 "Beans, Dry, … (0% moisture)" foods (`747430`–`747446`) → 95–117 kcal from protein and fat only (starch
    ≈35 g ignored). Real value ≈340.
  - Oils (fat only: 836–851 kcal) and butter (733–740) come out about right, because their missing macros really are ≈0.
- **Evidence, UPC:** 3,483 items use `4p_4c_9f`. In **1,437** of them at least one macro is missing (raw Branded
  `food_nutrient.csv`: P+F only 894, P only 354, C+P 74, C+F 58, F only 43, C only 14). Examples:
  - Ritz Crisp & Thin Salt & Vinegar `07622210410054`: 166.4 kcal (real ≈470).
  - Cadbury Eclairs `07622210400079`: 169.8.
  - Armando pasta `00748023700124`: 16.1.
  - Hang Hing dried squid `04897013960034`: 21.5.
  - Spanish lentils `00753246100057`: 240.
  - Martinelli's sparkling apple juice: 1.36.
- **Fix:**
  - Allow the macro fallback only when protein, carbs (1005/1050) **and** fat (1004/1085) are all present.
    Otherwise drop the item as `missing_energy`. That drop happens before dedupe, so the SR/FNDDS duplicate survives.
  - Optional, to keep pure fats: also accept a record with fat ≥ 80 g/100 g, or a mass-balance rule where
    water + protein + fat + carbs + ash ≥ 95 g.
  - Add regression tests: the mayonnaise case is dropped; the Italian-dressing dedupe keeps `fdc:171019`.
  - Re-check the `blackberries` and `edamame` aliases after the rebuild.
  - Update the fallback counts in `docs/notes/B2.md` and the reports.

### 2. MAJOR — `manifest.upc.shardCount` is the shard-file count, not the fixed key space of 1000 (A1v #13 / B3 addendum)
- **Where:** `packages/core/src/schema/catalog.ts:395` (`shardCount: z.int().min(1).max(1000)`) and
  `tools/data/src/manifest.ts:132` (`shardCount: shardFiles.length`).
- **Evidence:** the fixture build (the one CI and `data:ensure` produce) writes `"shardCount": 3` to
  `apps/web/public/data/manifest.json`. The full build writes 1000 only because all 1,000 files exist.
- **Fix:** use `z.literal(1000)` in `catalog.ts`, and write the constant 1000 in `manifest.ts` (export something like
  `UPC_SHARD_COUNT = 1000` next to `shardKey` in `gtin.ts`). Add a test that the fixture manifest says 1000. Clients
  must still treat a 404 shard as a clean miss (B5).

### 3. MAJOR — Builds are not crash-safe, and a stale manifest can point at deleted bundles (seen during this review)
- **Where:**
  - `tools/data/src/lib/deterministic.ts:111-121` removes the previous `<name>.*.json` before writing the new bundle.
  - `tools/data/src/upc.ts:402` does `rm(upcRoot)` before writing any shards.
  - The manifest is written last (`build.ts:41`).
  - `tools/data/src/ensure.ts:86` treats "`manifest.json` exists" as "data is complete".
- **Evidence:** at 07:19 during the full build, `public/data/manifest.json` was still the 06:25 fixture manifest. It
  referenced `/data/foods-generic.8085b4cb2770.json`, which had already been deleted, and declared 3 shards, while
  the UPC folder had been wiped and was being rewritten. Had the build crashed or been interrupted then (it takes
  7 minutes and 1.2 GB), `npm run build` → `data:ensure` would have seen the manifest and shipped a broken data set:
  a 404 on the foods bundle, so generic food search does not work.
- **Related problem:** after any fixture build (CI writes one into `public/data/`), `npm run build` silently ships the
  ~200-food fixture set. Nothing in the manifest says it is a fixture build.
- **Fix:**
  - Delete `manifest.json` first in `build.ts` and `ensure.ts`, or better, build into `public/data.tmp-<pid>/` and
    rename it over `public/data/` at the end.
  - Make `data:ensure` check that every URL in the manifest exists, and rebuild if one is missing.
  - Add a `fixture: true` field (or `source: 'fixtures'`) to the manifest so that §15's deploy step or a B4 guard can
    refuse to deploy fixtures.

### 4. MAJOR — Ambiguous 8-digit codes are stored under their EAN-8 reading; in this US data set they are UPC-E
- **Where:** `packages/core/src/nutrition/gtin.ts:109-123` (EAN-8 is tried first when no format is given). The USDA
  CSV has no format column, so `upc.ts` always takes this path.
- **Evidence:** Branded has 9,310 rows with 8-digit codes (7,669 start with `0`):
  - 5,021 are valid as UPC-E only, 1,774 as EAN-8 only, and **2,473 as both**. All 2,473 are keyed under the EAN-8
    reading. The UPC-E reading checks out against the manufacturer prefixes:
    - Daisy Brand `07342646` expands to `073420000066`; Daisy's company prefix is `073420`.
    - Kikkoman `04139645` expands to `041390000065`; Kikkoman's prefix is `041390`.
  - Some 0-prefixed codes are keyed only under the EAN-8 reading; the UPC-E-expanded key is absent from the shards
    (Northern Connection `06618421`, Daisy `07342646`, Nestlé `02881805` and others).
  - GS1 reserves GTIN-8 numbers starting with `0` or `2` for restricted circulation (RCN-8), so a 0-prefixed
    8-digit code in a US retail data set is almost always UPC-E.
  - A phone scan reports `upc_e`, B5 expands it to UPC-A, and the lookup misses this product.
- **Fix:** in `upc.ts` (the USDA import), try UPC-E first for 8-digit codes that start with `0` or `1`, or key such
  codes under **both** readings. Keep EAN-8 first for interactive use when the scanner reports `ean_8`. Add a test
  using `07342646`.

### 5. MINOR — The `catalog.ts`/`foods.ts` `category` bound is 200, but A1v #8 says ≤ 100
- **Where:** `packages/core/src/schema/catalog.ts:69` (`category: … .max(NAME_MAX)`) and `tools/data/src/foods.ts:290`
  (truncates to `NAME_MAX`).
- **Evidence:** A1v #8 requires `category` ≤ 100, matching `common.ts`. The real data is fine (longest category is 48
  characters), so only the schema is out of line.
- **Fix:** use a 100-character bound (or the `common.ts` constant, if it exists) in both places, and add a schema test.

### 6. MINOR — Branded text formatting produces visibly wrong names (66,941 household strings affected)
- **Where:** `tools/data/src/upc.ts:53-144` (`formatBrandedText`, `LOWERCASE_MINOR_WORDS`, `LOWERCASE_UNITS` at line 75).
- **Evidence:** counts from the 429,420 shipped items:
  - Household text keeps the raw UN/CEFACT unit codes, title-cased: **"12 Oza", "1 Onz" in 66,941 items**. `ONZ` is
    an ounce and `OZA` a US fluid ounce; users will read these as garbage. The raw USDA `household_serving_fulltext` already
    carries the codes (`ONZ` in 266,167 rows, `OZA` in 95,878, e.g. "8 OZA", "2.75 ONZ"), so the ETL must map them.
  - HTML entities are passed through undecoded in 100 names, e.g. "Good &#38; Gather &#8482;" and `&amp;`.
  - "Grade a" in 392 names ("Grade a Whole Milk") and "Vitamin a" in 27 ("Vitamin a & D 1% Lowfat Milk"). The
    minor-word rule lowercases a single-letter "A" in the middle of a name.
  - `'S` after an apostrophe: "M&m'S", "N!ck'S", "1'S, 2'S and 3'S" in 389 names and 841 brands.
  - Acronyms: "Iga", "Bbq", "Ny" in 87 names and 764 brands; "Mcdougall's", "Mcdonnells" in 64 brands.
  - `l` (litre) is listed in the doc comment but is missing from `LOWERCASE_UNITS`.
- **Fix:**
  - Map `ONZ` → `oz` and `OZA` → `fl oz` (plus `GRM` → `g` and `MLT` → `ml` if they appear in household text)
    before title-casing.
  - Never lowercase a single-letter word that ends the phrase or is followed by `&`/`and`; simplest is to drop `a` from
    the minor-word set.
  - Keep the letter after an apostrophe lowercase.
  - Leave all-caps tokens of ≤ 3 letters as they are when the source string is mixed case. Otherwise add a small
    acronym list (IGA, BBQ, NY, USA, KFC).
  - Handle `Mc`/`Mac` capitalization.
  - Decode HTML entities (numeric and the common named ones) before formatting, then NFC-normalize again.
  - Add tests for each case.

### 7. MINOR — 45,067 Branded rows with 11-digit codes are dropped. Many are UPC-A codes with the check digit missing.
- **Where:** `packages/core/src/nutrition/gtin.ts` (only lengths 8/12/13/14 are accepted). The drops are counted in
  `reports/upc.json` as `invalid_gtin`: 47,077 in total, 45,067 of them 11-digit codes (9,762 distinct).
- **Evidence:**
  - Appending the computed check digit turns **12,140** of these rows into a GTIN that already exists in the data set
    **for the same brand owner**. For example, Harris Teeter `07203671581` becomes `00072036715814`, which exists.
  - Left-padding with a zero gives a valid check digit for only 5,242 rows (≈1 in 10, the rate expected by chance).
  - So most 11-digit codes are UPC-A codes with the check digit stripped, mainly store brands. The rows with no
    12-digit twin are products that can't be reached by scan today.
- **Fix:** optional for v1. For USDA import only, treat an 11-digit code as UPC-A without its check digit (append the
  computed digit). Keep the record only if that GTIN is not already present, or let it go through the normal
  latest-record rule. Report a new `recovered_gtin_11` count. Manual entry stays strict.

### 8. MINOR — Placeholder instructions on 4 exercises
- **Where:** `tools/data/src/exercises.ts:357-362`
  (`Perform ${exerciseName} through a controlled range of motion with braced posture.`).
- **Evidence:** `fx:Iron_Cross`, `fx:One-Arm_Kettlebell_Swings`, `fx:Side_Bridge` and `fx:Side_Jackknife` ship only
  this sentence. It is wrong for an isometric hold (Side Bridge) and breaks the "no placeholder content in shipped
  UI" rule (AGENTS.md #6).
- **Fix:** write real two- or three-line instructions for these 4 in `curation/exercises.csv`. Make the build fail
  (instead of filling in text) when an exercise has no instructions.

### 9. MINOR — Licence notices: MIT needs the copyright and permission notice; the CC BY string has no licence link
- **Where:** `docs/DATA_LICENSES.md` §5 and the attribution list, and `DATA_ATTRIBUTIONS` in `catalog.ts`.
- **Evidence:**
  - The MIT licence requires "the above copyright notice and this permission notice" in all copies or substantial
    portions. The shipped blocklist is derived from SecLists, but neither the register nor the About string carries
    the copyright line or the licence text.
  - CC BY 3.0 US §4(b) asks for the licence URI. The EFF string names the licence but has no URL.
- **Fix:**
  - Add the full SecLists `LICENSE` text (copyright line plus permission notice) to `DATA_LICENSES.md`, and make
    About show it (or link to it).
  - Add licence URLs to the CC BY and ODbL attribution entries, for example a `url` field on `DataAttribution`.
- Reviewer's reading of the licences, not legal advice. Confirm the exact copyright line against SecLists'
  `LICENSE` at the pinned commit (**unverified** here: not in the cache).

### 10. NIT
- **`normalize.ts`:**
  - Removing combining marks also changes non-Latin script: が→か, कि→क, नमस्ते→नमसत, ไก่→ไก. That merges distinct
    words. Limit mark-stripping to Latin, Greek and Cyrillic, or strip only after NFD for those scripts.
  - `ı` (dotless i) is not folded.
  - "2% milk" → "2 milk" and "1.5" → "1 5": decimals become two tokens.
  - Search over the all-ASCII USDA data is unaffected. User-entered text in non-Latin scripts is.
- **`gtin.ts`:**
  - Restricted-circulation and coupon prefixes are accepted. The shards hold 701 UPC-A NS2 random-weight items, 712
    NS4/NS5 in-store or coupon items, and 69 EAN 20–29 items. These can collide with store-specific codes.
  - Consider dropping NS2/NS4 and GTIN-13 `20–29` from the UPC shards, or flagging them.
- **`BARCODE_FORMATS`:** the values (`ean_13`, `upc_a`, `upc_e`, `ean_8`, `gtin_14`) follow the W3C BarcodeDetector
  names. zxing-wasm 3.1.8 (installed) reports `EAN13`/`UPCA`/`UPCE`/`EAN8`/`ITF14`, so B5 needs a mapping table.
  `gtin_14` corresponds to zxing `ITF14` and BarcodeDetector `itf`.
- **`upc.ts`:**
  - The `branded_food.csv` columns are positional (`row[1]`, `[2]`, `[4]`, `[7]`, `[8]`, `[9]`, `[14]`, `[16]`) with
    no header check. They match the 2026-10-29 header today. Assert the header names so that a future release fails
    loudly.
  - Serving unit `GM` (344 rows) is not treated as grams.
  - `MG`/`IU`/`MC` serving units (11k rows) fall back to a null serving with `g` basis. Whether Branded nutrients are
    per 100 g for those rows is **unverified**.
- **`foods.ts`:**
  - `scaleNutrients` rescales values that were already rounded to 3 decimals for `ml` foods (double rounding: at most
    ±0.0005 × density).
  - With `ml` basis, the 4 Foundation oils can only be logged by volume unless the client offers a g↔ml conversion.
    Check this with the units design (**unverified**).
- **Plumbing:**
  - `lib/sources.ts` sets no fetch timeout and never compares downloaded `bytes` (the SHA-256 check covers integrity).
  - `zip.ts:139`: an entry with `compressedSize === 0` asks for `createReadStream({start, end: start-1})`.
  - No CRC-32 check (mitigated by the SHA-256 check).
  - `csv.ts` builds each field one character at a time (fine at 7 minutes per full build).
- **Words:** the EFF list contains 4 hyphenated words (`drop-down`, `felt-tip`, `t-shirt`, `yo-yo`). If passphrases
  are joined with `-`, the word boundaries become ambiguous; the entropy is unchanged. Join with a space or another
  separator in B4.
- **Blocklist:** keeps mojibake (`в—џв—џ…`, 10 entries) and hashcat `$hex[…]` lines. Both are harmless.

## Missing deliverables
- None. Every item in `docs/task-specs/B2.md` §1–§8 is present:
  - schemas plus `DATA_ATTRIBUTIONS`, GTIN, normalize;
  - `sources.json`, the streaming ZIP/CSV readers, all six scripts plus `build`/`fixtures`/`ensure`;
  - curation CSVs and aliases;
  - committed reports and fixtures (794,879 B, a strict subset);
  - `DATA_LICENSES.md`, the note, and the checks recorded in the note.
- Issues 1–4 are correctness gaps in delivered items, not missing items.

## Notes for the coordinator
- **Data quality outside B2's scope (the spec says "no plausibility filter in ETL"):**
  - 925 UPC items exceed 902 kcal/100 g. Examples: Kozy Shack rice pudding 28,000 kcal/100 g, Glucerna 2,500. These
    are per-container or unit errors in the USDA source.
  - 494 items exceed 40,000 mg sodium/100 g (Almond Poppy Muffins 341,176 mg).
  - 1,591 items have a single gram nutrient above 100 g/100 g.
  - The client's ±25% rule does **not** catch values scaled by ×100, because energy and macros are scaled together
    (Kozy Shack: 4P+4C+9F = 28,500 vs 28,000).
  - Recommend hard physical bounds in B5's import/plausibility step: kcal ≤ 902/100 g, P+C+F ≤ 100 g/100 g, sodium
    ≤ 40 g/100 g. Alternatively, amend ARCH §11.2 so the ETL drops these.
- **`/data/*` cache headers (A1v #13, part 2):** neither this branch nor the integration branch has `/data/` rules in
  `apps/web/public/_headers`. That file is outside B2's allowed paths, and the B3 addendum assigns it there. Track it
  under B3.
- **Integration:** `git merge-tree --write-tree HEAD Kav1n/feat-fitness-nutrition-app` reports 2 conflicts, both trivial
  barrel files: `packages/core/src/nutrition/index.ts` (adds `gtin.ts`) and `packages/core/src/text/index.ts` (adds
  `normalize.ts`). Resolve by keeping both sets of `export *` lines. No exported names collide with B1b's.
- **Scale:** the full build fits comfortably in 7 minutes and 1.2 GB on this machine. Per-row state is one entry per
  unique GTIN (≈432k), not per Branded row (2.01M).
- **Licences:** confirm the SecLists copyright wording for issue 9.

## Checked and fine
- **Nutrient ids (§11.2):**
  - All 24 mapped ids exist in each release's `nutrient.csv`, with the expected names and units.
  - FNDDS `food_nutrient.nutrient_id` holds `nutrient_nbr` values only (353,015 rows). Foundation and SR use `id`.
  - The `id` and `nutrient_nbr` keyspaces do not overlap (Foundation 477 ids, 465 nbrs; the note says 466, a trivial
    difference).
  - Fallback order 1008 → 2047 → 2048 → 1062 ÷ 4.184 → macros is implemented as specified, apart from issue 1.
- **Generic foods, end to end** (independent recompute of all 13,428; examples checked by hand):
  - Hummus `321358`, also the sugars 1063 example.
  - Salt `746775`, energy from 2047.
  - SR Pillsbury biscuits `167512`.
  - FNDDS Milk, NFS `2705384`, `ml` basis: density 30.5 g / 29.5735 ml = 1.0313, so 52 kcal per 100 g becomes
    53.629 kcal per 100 ml, and the 1 cup portion of 244 g becomes 236.588 ml.
  - Beans `747430`, 4P4C9F (wrong only because of issue 1).
  - Canola oil `748278`, fat 1085, `ml` basis.
  - 3-decimal rounding throughout.
  - An unreported nutrient is absent, never 0.
- **Energy fallback counts** in the generic foods match the report: 1008 = 13,116, 2047 = 269, 4P4C9F = 43.
- **IU ÷ 40:** no generic food carries vitamin D only in IU. Real UPC data confirms it: Almond Poppy Muffins, 24 IU →
  0.6 µg.
- **kJ ÷ 4.184:** 4 UPC items use 1062. The conversion is correct by code and unit test.
- **`ml` basis:**
  - Density direction is correct: per 100 ml = per 100 g × g/ml. Portion amounts are given in ml.
  - 300 `ml` foods, mostly beverages, plus oils, syrups, buttermilk, coconut cream and shakes.
  - Branded `ml` items use the label basis directly (per 100 ml), as USDA publishes them.
- **Portions:**
  - USDA wording kept (for example "2 tablespoon"), at most 20 per food, in USDA order.
  - `RACC` and "undetermined" removed. Amounts are in basis units. 621 foods have no portions.
  - Labels are deduplicated case-insensitively. This is not in the spec, but harmless.
- **Dedupe:**
  - The drop counts match the report: missing_energy 9, invalid 10, duplicates 276.
  - I looked at all 276 pairs: 247 have identical raw names, and the rest differ only in case or punctuation. All
    are true duplicates. By dataset (dropped → kept): SR→Foundation 98, FNDDS→SR 87, Foundation→Foundation 67,
    FNDDS→Foundation 23, SR→SR 1.
  - The author's extra rule (inside one dataset, the newest Foundation `fdcId` wins) is sound: newer Foundation
    records supersede older ones with near-identical values.
  - The only bad winners are the issue 1 cases.
- **Aliases:** all 102 rows reviewed. Every target is sensible except `blackberries` and `edamame` (issue 1).
- **UPC:**
  - Column indexes match the 2026-10-29 header.
  - The latest `(available_date, fdcId)` rule matches my recompute for every GTIN outside the UPC-E cases. The 770
    and 185 differences against my simpler normalizer are exactly the UPC-E expansions that my first script left out.
  - `discontinued` matches for all 429,420 items (2,011 are true).
  - Shard key `gtin14.slice(10, 13)` holds for every item.
  - Shard sizes: min 206, median 361, p95 830, max 2,527 items. Max is 984,678 B raw and 131,934 B Brotli, far
    inside the Workers Static Assets per-file limit (per the author's cited docs; not re-fetched).
  - 1,000 shard files written. None is empty in the real data (min 206 items), so the `items: {}` path is only
    exercised by tests.
  - `duplicate_gtin_older` is counted in both branches.
  - Names ≤ 200 characters. No `servingSize ≤ 0`. Household text ≤ 100 characters or null.
  - One entry is held per unique GTIN, not per row.
- **GTIN** (independent Node checks):
  - UPC-E expansion matches a reference implementation for every last digit 0–9 and number systems 0 and 1.
  - Check digits are validated. Spaces and hyphens are stripped. Codes over 14 digits, all-zero codes and format
    mismatches are rejected.
  - `normalizeSearchText` passed 200,000 random idempotence cases with 0 failures.
- **A1v #8 bounds** on real outputs:
  - Names and brands NFC, trimmed, ≤ 200 characters. The generic foods are all ASCII.
  - Category ≤ 48 characters. Portion labels 1–100 characters. Portion amounts > 0. ≤ 20 portions per food.
  - So every item copies into a `NutritionSnapshot`. The only gap is the schema-side bound in issue 5.
- **Blocklist:**
  - 15,914 entries, sorted, unique, NFKC and lowercased, lengths 15–128, no leading or trailing whitespace, no
    U+FEFF or U+FFFD.
  - My independent rebuild gives exactly the same set, minus the 137 single-repeated-character strings the author
    drops on purpose (ADR-0005 already rejects those).
  - Brotli size 114,926 B, within the 200 KB cap.
  - No EFF word appears in the blocklist.
- **Words:** 7,776 entries, in exactly the EFF list order, unique.
- **Exercises:**
  - 900 exercises: 880 upstream plus 20 `fx:cs-*`, no duplicate ids.
  - Every exercise has at least one primary muscle. No `images` field.
  - 51 anchored exercises, with `kx` matching science.md §9. Lat pulldown → pull-up 0.90 is listed there explicitly.
  - Rewritten instructions on the 75 overrides plus the additions. The rest are upstream text under the Unlicense,
    as §4 of the spec allows.
- **Repo hygiene:**
  - No committed file over 1 MB (the largest is `package-lock.json` at 408 KB, unchanged).
  - No raw data committed. `.gitignore` covers `tools/data/.cache/` and `apps/web/public/data/`.
  - Root `package.json` changes are limited to the `data:*` scripts and the build hook.
  - `package-lock.json` is unchanged (no new dependency).
  - `tools/data` is an npm workspace (`tools/*`) with its own `typecheck` script, so the root `typecheck` covers
    it; ESLint covers `tools/**/*.ts`. Nit: its `package.json` description still says "Skeleton only".
  - Tests use committed fixtures and inline CSVs only: no `.cache`, no network.
- **Licences:**
  - USDA CC0, free-exercise-db Unlicense, EFF CC BY 3.0 US and SecLists MIT are recorded with pinned commits and
    SHA-256 values.
  - The `DATA_ATTRIBUTIONS` strings match `DATA_LICENSES.md` word for word.
  - No Open Food Facts data is bundled.


---

## Re-review 1

VERDICT (re-review 1): FIX NEEDED

**Counts:** 0 blocker, 2 major (R1, R2), 3 minor (R3–R5), 9 nits (R6).
- R1 is a small code fix.
- R2 needs a coordinator decision: the author implemented the coordinator's plausibility rule exactly, but the rule's
  bounds are too tight for FDA-rounded labels.
- The original blocker and every other original issue are resolved.

### Range and method
- **Reviewed:** `git log --first-parent 2617df6..83ed609` (merge `2336c45` of the integration branch, then `2cf6250`,
  `1f9e20e`, `83ed609`). The B2-only changes are `git diff 2336c45 83ed609`; the integration files from the merge were
  not reviewed.
- **Inputs:** the fix brief (`b2-fix1.txt`, whose coordinator decisions override my original suggestions) and the
  "Fix round 1" section of `docs/notes/B2.md`.
- **Method:** every changed file was read. The data was recomputed from the pinned zips in `tools/data/.cache/` with my
  own Python scripts (none of the pipeline's code reused), and `normalize.ts` was fuzzed with a Node script.
- Scratch work lives in `%LOCALAPPDATA%\Temp\b2rev2\`, outside the repo.

### Results

| Check | Result |
|---|---|
| `npm run ci` at `83ed609` | **PASS**: exit 0, 123.7 s. Vitest 22 files / 325 tests passed. Coverage (all files): 98.03 % statements, 92.38 % branches, 99.66 % functions, 99.58 % lines. Playwright 27 passed (21.3 s). `npm audit`: 4 moderate (glob/minimatch via workbox-build), which passes at `--audit-level=high`. The stderr line `unhandled error boom` is an expected test case. |
| Scope | **PASS.** `git diff --name-only 2336c45 83ed609` touches only `docs/DATA_LICENSES.md`, `docs/notes/B2.md`, `packages/core/src/{nutrition/gtin*,schema/catalog*,text/normalize*}` and `tools/data/{aliases.csv,curation/exercises.csv,fixtures/*,package.json,reports/*,src/*}`. No coordinator-owned file changed. `git ls-files apps/web/public tools/data/.cache` lists 0 files. |
| Fixture build (`data:ensure` in CI) | **PASS**: manifest `source: "fixtures"`, `shardCount: 1000`, 1,005 files, 1,000 shards. Counts: foods 200, exercises 68, words 7,776, blocklist 1,000. |
| Full `data:build`, 3 runs | **PASS.** Build A: 312.9 s, peak working set 1,270 MB. Build B: 346.9 s, 1,388 MB. Build C (recovery after the crash test, machine busy): 613 s, 1,021 MB. Each produced 1,005 files with `source: "full"` and `shardCount: 1000`. Counts: foods 13,390, UPC items 429,385, exercises 900, words 7,776, blocklist 15,914. |
| Reproducibility | **PASS.** A, B and C differ in 0 of 1,005 file hashes. The 7 reports are byte-identical across runs, and `git diff tools/data/reports` is empty, so they equal the committed reports. |
| Crash test (killed at 77 s, after the foods stage; `Stop-Process -Force`) | **Published data intact:** `public/data` was hash-identical to build B and the manifest was unchanged. **But an orphan staging directory was left and then published: R1.** |
| Delete-a-shard test (removed `upc/2026-10-29/000.json` from the full build, then ran `data:ensure`) | It detected the gap, as the brief asks. It then **silently replaced the whole full data set with fixtures**: `source: "fixtures"`, foods 200 (R6g). |
| Generic foods, independent recompute | **PASS: 13,390 kept, 0 mismatches.** Energy sources match the report: Foundation 1008 101, Foundation 2047 269, SR 7,698, FNDDS 5,322. Drops match: missing_energy 69, invalid 10, dedupe 254, implausible 0. 0 `4p_4c_9f` foods. 0 energy changes for the same fdc vs `2617df6`. |
| UPC, independent recompute | **PASS** with two small edge differences. My count is 429,383 vs the author's 429,385; the extra 2 come from the author's lenient digit stripping (R6c). Otherwise 0 items only in mine and 0 fdc mismatches. 5 energy values differ by 0.001 (half-rounding float edges, e.g. 334.722 vs 334.723). Restricted 2,314 (exact match). Energy sources: 1008 427,346, `4p_4c_9f` 2,033 (all with P, C and F present), 1062 4. Implausible 3,793 (exact match). |

### Status of the brief's items and the original issues

| # | Item | Status |
|---|---|---|
| 1 | BLOCKER: partial-macro fallback | **Resolved.** The fallback now requires P, C and F all present (`nutrients.ts`). There are 0 generic `4p_4c_9f` foods, and all 2,033 UPC fallbacks have all three macros (e.g. Birds Eye `00014500505538` 37.48 kcal). 43 former partial-macro generic foods are now dropped as missing_energy. The SR equivalents win instead: edamame `168411` 121, Italian dressing `171019` 240, canola `172336` 884, blackberries `173946` 43, mayo `2710204` 680. The alias orphan check throws (tested with `2758986`). The 3 retargets are correct (olive → `171413`, blackberries → `173946`, edamame → `168411`). All 102 aliases resolve. |
| 2 | MAJOR: shardCount | **Resolved.** `z.literal(1000)`; both builds write all 1,000 shard files; tested. |
| 3 | MAJOR: crash safety | **Mostly resolved.** The swap protects the published data (verified by the crash test, and covered by the injected-failure test). The manifest has `source`. `data:ensure` checks every URL plus 1,000 shards. Standalone scripts no longer delete live outputs first. **Remaining: orphan staging directories are published (R1).** |
| 4 | MAJOR: UPC-E first | **Resolved.** `07342646` → `00073420000066` (Daisy Sour Cream, 176.67 kcal); the old `00000007342646` key is gone. 1,552 GTINs are preferred as UPC-E (7,496 rows) and 1,108 as EAN-8. Tests cover both. |
| 5 | category ≤ 100 | **Resolved.** Schema tests at 100 and 101. The longest category in the data is 48 characters. |
| 6 | Branded text formatting | **Resolved for all-caps sources.** Verified: `CAP'N CRUNCH` → "Cap'n Crunch", `NUT'N BETTER` → "Nut'n Better", `DAT'L DO-IT` → "Dat'l Do-It", `MOLLY&YOU` → "Molly&You"; `Y&Y`, A&W, McDougall's, Grade A, IGA and BBQ are kept. What remains is mixed-case upstream text, as the author reports (129 names with `'S`, 20 with "Bbq", "Iga, Inc.", 3 "MCDONALDS"), plus small leftovers (R6e). |
| 7 | 11-digit recovery | **Resolved.** 6,734 GTINs recovered (44,894 rows). Shadowing is correct: Harris Teeter `00072036715814` keeps the exact-code fdc 2139173 even though newer recovered rows exist. |
| 8 | Exercise instructions | **Resolved.** Real instructions for the 4 exercises. The build throws on empty instructions (tested). |
| 9 | Licences | **Resolved.** `licenseUrl` is on all 5 entries (https). The SecLists MIT copyright line and permission notice are in `DATA_LICENSES.md` and in `notice`. A test checks every field against the doc. Nit R6h. |
| N | `normalize.ts` | **Resolved.** 200,000-case fuzz: 0 idempotence failures, 0 token-stability failures, all outputs NFC. が, ガ, कि, ไก่ and 한국어 are preserved; ı → i; "1.5" stays one token. Й → и (Cyrillic breve stripped), as the brief allows. |
| N | Restricted circulation | **Resolved** in the ETL (2,314 dropped, exact match). The B5a hand-off is incomplete: R5. |
| N | Header assert, GM unit | **Resolved** (header names asserted and tested; GM → g). |
| N | Single rounding and `gPerMl` | **Resolved.** `gPerMl` is on all 296 ml-basis foods and on 0 g-basis foods. Rounding nit: R6d. |
| N | Fetch timeout, byte check, zip size 0, package description | **Resolved** (all tested). |
| N | CRC-32, csv speed, blocklist mojibake, word separator | **Skipped by coordinator decision.** Agreed. |
| N | `BARCODE_FORMATS` ↔ zxing mapping | Not in the brief; B5 owns it. |
| N | IU/MG/MC serving units | Unchanged: 5,428 kept UPC items use a g basis. Whether those rows are really per 100 g is still **unverified**. |
| P | Plausibility rule | **Implemented exactly as briefed** (`nutrients.ts:117-128`; bounds ×1.5 for ml; applied to scaled values). Edge tests are present. 0 generic foods and 3,793 UPC items are dropped, matching my recompute. **The bounds themselves are the problem: R2.** |

### New issues (most severe first)

#### R1. MAJOR — Interrupted builds leave staging/backup directories inside `apps/web/public/`, and Vite publishes them
- **Where:** `tools/data/src/lib/deterministic.ts:131-170` (`withStagedOutputDir`) and `.gitignore:50`.
- **What is wrong:**
  - Staging uses siblings `apps/web/public/data.staging-<nonce>` and `data.old-<nonce>`. Nothing cleans them up
    after a kill, power loss or OOM: the `catch` at line 146 only runs for JS exceptions.
  - `.gitignore` covers only `apps/web/public/data/`, so the orphans show as untracked in `git status` and could be
    committed by accident.
  - Everything in `public/` is copied to `dist/` by Vite. The `source === 'full'` deploy guard reads only the
    manifest, so it would not stop the orphans from deploying.
- **Evidence:**
  - After the crash test, `apps/web/public/data.staging-42932-1796566613803-1/` remained (2 files, 6.78 MB: a foods
    bundle and `.staged-reports/foods.json`).
  - `npm run build -w @castiron/web` copied it into `apps/web/dist/`.
  - Neither `data:ensure` ("manifest present") nor a successful full rebuild removed it.
  - A kill during the UPC stage would leave about 180 MB.
  - A crash between the two renames (lines 153 and 156) leaves `data.old-<nonce>` orphaned with no `data/`.
    `data:ensure` then rebuilds from fixtures, and the full data set inside `data.old-*` is never restored.
- **Expected fix (pick one):**
  - Stage outside `public/`, e.g. `tools/data/.cache/staging/` (same volume, already gitignored).
  - Or keep the siblings and, at the start of `withStagedOutputDir`, delete stale `<base>.staging-*`. If `<base>` is
    missing and a `<base>.old-*` exists, restore it.
- **Also:** add `apps/web/public/data.*/` to `.gitignore`, and add a test that a leftover staging directory is
  removed by the next run.
- The brief recommended staging "next to public/data", so the author followed it. What is missing is the cleanup.

#### R2. MAJOR (coordinator decision) — The plausibility bounds drop about 1,190 real UPC foods whose labels are FDA-rounded
- **Where:** `tools/data/src/lib/nutrients.ts:117-128`. These are the coordinator's bounds, implemented as briefed;
  my original review suggested P+C+F ≤ 100, which would be even tighter.
- **What is wrong:** Branded values are per-serving label values scaled to 100 g. FDA rounding (calories to 5 or 10
  kcal, macros to 0.5 or 1 g) on a small serving can push them past the hard physical limits:
  - **Energy:** 443 items are dropped for energy alone, and 340 of them sit between 902 and 950 kcal. They are
    shortenings, olive/coconut/canola oils, ghee and Crisco with 100 g fat. A 14 g serving declared as 130 kcal
    scales to 929.
  - **P+C+F:** 1,400 items are dropped for P+C+F alone, and 537 of them have a sum ≤ 110. These are real foods:
    croutons 107.15, honey roasted peanuts 106.06, cacao powder 108.33, cashews 107.14, Publix yogurt 106.67, cotton
    candy 105.26.
  - **Fat:** 3 items are dropped for fat alone (e.g. flaxseed oil 882 kcal, extra virgin olive oil 889 kcal).
- **Evidence:** with energy ≤ 950, P+C+F ≤ 115 and any single macro ≤ 105 (×1.5 for ml), 1,193 of the 3,793 drops
  would be kept: 807 P+C+F-only, 340 energy-only, 34 carbs-only, 7 carbs plus P+C+F, 3 fat-only, 2 energy plus
  P+C+F.
  - The gross errors are still dropped: the 28,000-kcal Kozy Shack item, sodium 1,550,000 mg, and similar.
  - Oils and shortenings are exactly the foods users log often.
- **Expected fix (coordinator to choose):**
  - Serving-aware tolerance: energy ≤ 902 + 10 × 100 / servingSize_g, and each macro or the sum gets +1 g × 100 /
    servingSize_g.
  - Or fixed bounds: energy ≤ 950, P+C+F ≤ 115, single macro ≤ 105.
  - Either way, consider clamping the shipped energy to 900 for oils so the client's ±25 % check stays meaningful.
  - Generic foods are unaffected (0 drops either way).

#### R3. MINOR — 3,104 GTINs are dropped although an older row for the same GTIN has valid data
- **Where:** `tools/data/src/upc.ts:575` onwards.
  - Pass 1 keeps only the latest `(available_date, fdcId)` per GTIN.
  - Energy resolution and plausibility happen later, in Pass 3 (from line 707).
  - Generic foods drop invalid records before deduping; UPC does it the other way round.
- **Evidence:** 2,737 of these GTINs are lost to missing_energy and 367 to implausible. Example: `00036800113367`:
  the newest row, fdc 2238442, has no energy, while the older fdc 2008740 is complete and plausible.
- **Expected fix:** keep a short ordered candidate list per GTIN (or a second pass over the losers), then pick the
  newest candidate that resolves energy and passes plausibility. Keep "exact beats recovered" from item 7. Report
  the count.
- It is minor because the newest record is a defensible choice, and the GTIN is absent rather than wrong.

#### R4. MINOR — Stream-of-consciousness comments left in `upc.ts`, and a household-mapping count with unclear meaning
- **Where:** `tools/data/src/upc.ts:665-670` ("Actually let's count…", "Wait: …", "Wait: in Pass 1 some rows get
  replaced later…").
- **What is wrong:** the reported `household_unit_mappings` counts are taken from Pass 1 rows that were the winner
  at that moment. They are neither raw-row counts (ONZ appears in 266,167 rows) nor final-item counts.
- **Expected fix:** replace the comments with one sentence, and count either raw rows or final items, saying which
  in the report key.

#### R5. MINOR — The B5a hand-off for restricted-circulation codes cannot be implemented as written
- **Where:** `docs/notes/B2.md:229`; `isRestrictedCirculationGtin14` is in `tools/data/src/upc.ts:352`.
- **What is wrong:**
  - The helper lives in the ETL tool, not in `@castiron/core`, so B5a cannot import it. B5a would have to copy the
    rule.
  - The note calls `005…` (and the dropped `05x` GS1 US range) "store-specific random-weight or coupon" codes.
    According to the GS1 General Specifications as summarised in search results, 040–049 are restricted circulation
    within a company and 020–029 are restricted geographically (variable measure), but 050–059 are "GS1 US reserved
    for future use" (historically coupons). The drop is fine, but a "store-specific" message is wrong for 05x.
    This is my reading of secondary sources and **unverified** against the primary GS1 PDF.
- **Expected fix:**
  - Move `isRestrictedCirculationGtin14` (with its tests) to `packages/core/src/nutrition/gtin.ts`, returning the
    class (`variable_measure` | `in_store` | `coupon_or_reserved`). The ETL then imports it.
  - Correct the B2.md wording.

#### R6. NITs
- **a.** `build.ts:90-96` writes the reports into `tools/data/reports/` before the directory swap. If the swap fails,
  the committed reports describe data that was never published. Flush them after the swap.
- **b.** Standalone `data:foods` with a changed hash removes `manifest.json` (by design). The next
  `npm run build -w @castiron/web` then rebuilds from fixtures, so a standalone script leaves the dev data on
  fixtures. Document it in B2.md, or have the standalone scripts rewrite the manifest.
- **c.** GTIN parsing strips non-digits leniently. Raw `'0441154.3042'` becomes `00044115430420`, and
  `'6005207001298>'` is accepted. That is 2 items; reject any code containing anything other than digits and spaces.
- **d.** `gPerMl` is rounded to 3 decimals, but the nutrients are scaled with the unrounded density. In 265 items,
  `value × gPerMl` is off by up to 0.03 %. Examples: Milk NFS `2705384` stores 53.629 vs 52 × 1.031 = 53.612; maple
  syrup stores 360 vs 359.91.
- **e.** Formatting leftovers:
  - 28 names keep "ONZ" or "OZA", because the unit mapping runs on household strings only.
  - A unit followed by a period is not lowercased: '0.8 OZ.' → "0.8 Oz." (201 household strings).
  - '41.22 G' → "41.22 G" (27 household strings).
- **f.** `docs/notes/B2.md:127` still says shardCount "allows 1..1000 (… 3 in offline fixture)". It is now
  `z.literal(1000)`.
- **g.** `data:ensure` handles an incomplete full data set by replacing it with fixtures (seen in the
  delete-a-shard test). That follows the brief, and the deploy guard would catch it. But a dev who loses one shard
  silently loses a 5-minute full build. Print a warning when the replaced manifest said `source: "full"`.
- **h.** `DataAttribution.notice` is optional in the type. The brief says it is required for MIT entries; add a Zod
  refine (`license === 'MIT'` ⇒ `notice` present). Also **unverified**: whether the SecLists LICENSE at the pinned
  commit begins with a title line "MIT License" that the notice omits. The copyright line and permission text
  match.
- **i.** 1,666 kept rows are EAN-8 codes with prefix 0 or 2 (restricted-circulation numbers in EAN-8). Consider
  dropping them like the GTIN-13 `20–29` codes.

### Hand-offs and coordinator actions
- **Deploy guard:** per the brief, the coordinator adds `manifest.source === 'full'` to the deploy steps. B2.md does
  not mention it. After R1, the guard should also refuse a `dist/` that contains `data.staging-*` or `data.old-*`.
- **B5a:** needs the core helper and the corrected prefix wording (R5). It still owns treating a 404 shard as a
  clean miss and the barcode-format mapping.
- **R2** needs a coordinator decision on the bounds before the author changes them.

### Checked and fine (fix round)
- All 7 reports are regenerated and reproducible, and their counts match the B2.md "Fix round 1" claims: 13,390
  generic foods, 0 partial-macro fallbacks, 0 generic implausible drops, 3 retargeted aliases, `gPerMl` on 296 items;
  429,385 UPC items, 2,314 restricted, 3,793 implausible, UPC-E 1,552, recovered 6,734.
- Fixtures stay small (≤ 1 MB, tested) and generate 1,000 shards at build time; no empty shards are committed.
- `pipeline.test.ts` covers mayo, Italian dressing and protein-only UPC, the alias orphan throw, 07342646, 96385074,
  Harris Teeter, restricted drops, header asserts, every formatting rule, zip size 0, byte and timeout checks,
  the exercise instructions and the empty-instructions throw, 1,000 fixture shards, crash injection, and fixture size.
- No new dependencies; `package-lock.json` is unchanged by B2.
- **Repo state after this re-review:** no edits except this file. The generated `apps/web/public/data/`, the orphan
  staging directory and its copy in `apps/web/dist/` were deleted. `tools/data/reports/` is unchanged.

## Re-review 2 (fix round 2)

VERDICT (re-review 2): PASS

**Counts:** 0 blocker, 0 major, 2 minor (S1, S2), 4 nits (S3–S6), 1 info (S7).
- Every item in the fix brief is resolved, apart from R6i, which the coordinator chose to skip.
- S1 and S2 are small. Both come with exact code below, so the coordinator can apply them without another review
  round. Neither one can ship fixture data, because S1 fails closed at the deploy guard and S2 needs a manual
  command. They should still be fixed before the guard is relied on in deploy scripts.

### Range and method
- **Reviewed:** `git log --first-parent 3b09a9d..ede20e1`: merge `30aaced` of the integration branch, then `b8cbfe5`
  (core), `3571228` (data) and `ede20e1` (docs). The B2-only diff is `git diff 30aaced ede20e1`. The
  vitest/playwright config changes in the range come from the merge only.
- **Inputs:** the fix brief `b2-fix2.txt` (its coordinator decisions override my earlier suggestions), the "Fix round
  2" section of `docs/notes/B2.md`, and the B5b-1 spec on `Kav1n/feat-fitness-nutrition-app`.
- **Method:**
  - I read every changed file.
  - I ran two full builds, a crash test, a guard mutation test and an interrupted-swap test.
  - I recomputed UPC and generic foods from the pinned zips with my own Python scripts.
- Scratch work lives in `%LOCALAPPDATA%\Temp\b2rev2\`, outside the repo.

### Results

| Check | Result |
|---|---|
| `npm run ci` (first run, at `ede20e1`) | Exit 1 after 303 s, from one E2E flake (S7). Format, lint, typecheck and build passed. Vitest: 53 files, 1,507 tests passed. Coverage: 98.56 % statements, 93.91 % branches, 99.36 % functions, 99.53 % lines. Playwright: 26 passed and 1 failed. The failure was `[iphone-webkit] smoke.spec.ts:128 axe violations (dark)`: `page.goto: Test timeout of 30000ms exceeded`. That spec does not touch B2 code. The audit step did not run because the E2E step failed first. |
| `npm run ci` (re-run after cleanup) | **PASS**: exit 0 after 278 s. Format, lint, typecheck and build passed. Vitest: 53 files, 1,507 tests passed. Coverage: 98.56 % statements, 93.91 % branches, 99.36 % functions, 99.53 % lines. Playwright: 27 of 27 passed (27.2 s), including the WebKit spec that timed out in the first run. `npm audit`: 4 moderate, which passes at `--audit-level=high`. Afterwards `git status` was clean and the staging root was empty. |
| Scope | **PASS.** `git diff --name-only 30aaced ede20e1` lists 31 files, all inside the brief's allowed paths: `.gitignore` (1 line, `apps/web/public/data.*/` at :51), `docs/DATA_LICENSES.md`, `docs/notes/B2.md`, root `package.json` (`data:check-dist` at :32), `packages/core/src/{nutrition/gtin*,schema/catalog*}`, and `tools/data/{fixtures,reports,src,package.json}`. `package-lock.json` is unchanged and there are no new dependencies. `git grep "from 'zod'" -- apps packages` lists only `packages/core/src/schema/zod.ts:14`. `git ls-files apps/web/public tools/data/.cache` lists only icons, `_headers` and the favicon. |
| Full `data:build`, 2 runs | **PASS.** Build A: 401.8 s, peak working set 1,450 MB. Build B: 505.1 s, 1,721 MB. Both are under the 2 GB budget. Each produced 1,005 files with `source: "full"`. UPC items: 433,627. Generic foods: 13,390. |
| Reproducibility | **PASS.** A and B differ in 0 of 1,005 file hashes. All 7 reports are byte-identical between runs and to the committed reports (`git diff tools/data/reports` is empty). `tools/data/.cache/staging/` was empty after each build. |
| UPC, independent recompute | **PASS: exact match.** 2,010,212 rows. Pre-dedupe drops: `invalid_gtin` 1,970; `restricted_circulation` 2,314 (regional 954, company 1,249, reserved 111); `invalid_gtin_chars` 100 (e.g. `'0-41190-06938-5'`, `'NIELSENUK0002'`, `'84279810254X'`). 437,465 unique GTINs. Final drops: implausible 2,288, missing_energy 1,550. Rescued from older rows: 3,047. Kept: 433,627. Energy sources: 1008 431,564, `4p_4c_9f` 2,059, 1062 4. Comparison: 0 items only in mine, 0 only in the shards, 0 fdc mismatches. 5 energy values differ by 0.001, the same half-rounding float edge as last round. |
| Plausibility bounds (R2) | **PASS.** Maximum shipped energy is 940 kcal for g basis (≤ 950) and 1,333 for ml basis (≤ 1,425). Shipped energy equals the raw `round3` value, so nothing is clamped. Kept near the bounds: Simple Truth Ghee `2756170` 928.571, Crisco `2756879` 916.667, sesame oil `2673970` 929, extra virgin olive oil `2267702` fat 103.7, croutons `1943086` P+C+F 107.15, butter powder `2096462` 110, iodized salt `696370` Na 39,333, oil spray (ml) `2182109` 1,000 kcal. Dropped: milk chocolate `2096112` 958, mustard powder `1853537` 1,000, sucralose `2404667` carbs 200, sea salt `2010197` Na 42,143, garlic salt `2380290` Na 92,500, a shake (ml) `1837877` 4,375 kcal. |
| Generic foods, recompute | **PASS.** 13,390 kept. Drops: dedupe 254, missing_energy 69, invalid 10. All 296 ml-basis foods have `gPerMl`, and 0 fail the single-rounding check (R6d). Example: Milk NFS `2705384` stores 53.612 = round3(52 × 1.031); last round it stored 53.629. My split of energy sources (1008 13,359, 2047 285) uses different bucketing from the report's (13,121 / 269) and is **not reconciled**. The kept set matches. |
| Crash test (killed `data:build` at 78 s, during the UPC stage) | **PASS.** `public/data` was untouched: 1,005 files, 0 hash differences from build B, manifest unchanged. `apps/web/public/` contained only `data/` and `icons/`, and `git status` was clean. One `data-b675dc70ca21-staging-…` directory (2 files, 6.8 MB) was left in `tools/data/.cache/staging/`, outside `public` and gitignored. The no-op `data:ensure` did not remove it (S5). |
| Deploy guard (`data:check-dist`) | **PASS for every mutation tested.** With full data, `npm run build` then `data:check-dist` exited 0 (`source=full, foods=13390, exercises=900, upcShards=1000`). Each of these exited 1 with a clear message: a missing shard, a missing foods bundle, `dist/data.staging-123`, a nested `data/upc/data.old-9`, `data/.staged-reports`, a missing manifest, a corrupt manifest, `source="fixtures"` (both a hand-edited manifest and a real fixture `npm run build`), and a missing `dist`. **Bypass found: S2.** |
| Interrupted-swap recovery via `data:ensure` | **FAIL: S1.** Setup: moved the full `public/data` to `tools/data/.cache/staging/data-b675dc70ca21-backup-…`, and added legacy `public/data.staging-x/` and `public/data.old-x/`. `npm run data:ensure` removed both legacy directories and consumed the backup. The result was **fixture data** (`source: "fixtures"`), and the R6g warning did not print. |
| R6b standalone refresh | **PASS.** On a complete fixture set, `npm run data:words` rewrote `manifest.json` (valid, new words URL) and kept `source: "fixtures"`. It also overwrote `tools/data/reports/manifest.json` with fixture counts (S3). I restored it with `git restore`. |

### Disposition of the fix brief

| Item | Status | Evidence |
|---|---|---|
| Step 0 (merge integration branch) | **Done** | Merge `30aaced`. Lockfile unchanged. Only `packages/core/src/schema/zod.ts:14` imports `zod`. CI typecheck and Vitest pass on the merged tree. |
| R1 (staging outside `public`) | **Resolved, with a recovery gap (S1)** | `tools/data/src/lib/deterministic.ts:192-309`. Staging and backups live under `tools/data/.cache/staging/<slug>-*`. Legacy sibling clean-up is at :204-234 and staging-root recovery at :236-268. The two-rename swap is at :284-306, and EXDEV goes through `renameSameVolume`. `.gitignore:51` adds `apps/web/public/data.*/`. The crash test left nothing in `public` or `dist`. |
| R2 (bounds, no clamping) | **Resolved** | `tools/data/src/lib/nutrients.ts:116-174`: energy 950; single macro, sugars and fiber 105; `round3(P+C+F)` 115; sodium 40,000; ×1.5 for ml; no clamp. Edge tests are at `tools/data/src/pipeline.test.ts:491-511` (950 / 950.001, 105.001, 115 / 115.001, 40,000 / 40,000.001, ml 1,425 / 1,425.001). Recompute: 2,288 implausible, exact match. |
| Deploy guard | **Resolved, with a bypass (S2)** | `tools/data/src/check-dist.ts:43-117`, root `package.json:32`, tests at `pipeline.test.ts:1175-1187`, documented in `B2.md:280-288`. Mutation results are in the table above. |
| R3 (rescue from older rows) | **Resolved** | `tools/data/src/upc.ts:894-932` (`olderCandidates`, `rescuedFromOlderRow`). 3,047 rescued, matching my recompute. `00036800113367` now ships fdc 2008740, the newest complete row. Harris Teeter `00072036715814` still ships the exact-code fdc 2139173. Test at `pipeline.test.ts:564`ff. |
| R4 (comments, household count) | **Resolved** | No "Actually"/"Wait" comments remain in `tools/data/src`. The report key is now `shippedHouseholdUnitMappings` (`upc.ts:584,787`) and counts final items. The test asserts ONZ 1 / OZA 1. |
| R5 (core helper) | **Resolved** | `packages/core/src/nutrition/gtin.ts:158-193`. `restrictedCirculationClass(gtin14): RestrictedCirculationClass \| null` returns `restricted_regional` (`002…`/`02…`), `restricted_company` (`004…`) or `reserved` (`005…`), and throws `RangeError` on input that is not 14 digits (:184). It is exported through `nutrition/index.ts:15`. The signature matches the B5b-1 spec (its `scanCodeClass` maps regional → variableMeasure and company → storeItem). The ETL copy is gone; `upc.ts:26,399-432` imports the core helper. Tests at `gtin.test.ts` and `pipeline.test.ts:612-615`. GS1 prefix meanings (020–029 regional, 040–049 company, 050–059 GS1 US reserved) were **verified via search summaries only; the cited page was not fetched directly**. |
| R6a (reports after swap) | **Resolved** | `tools/data/src/build.ts:37-117`. Reports are staged in `.staged-reports`, buffered and removed before the swap (:104-111), then written after it (:117). |
| R6b (standalone manifest) | **Resolved** | `tools/data/src/manifest.ts:185-204` (`refreshStandaloneManifest`). The words, blocklist and exercises scripts call it and keep the previous source (verified with `data:words`). `writeHashedBundle` (`deterministic.ts:345-357`) deletes the manifest only when the hash changes. Nit S3. |
| R6c (strict GTIN characters) | **Resolved** | `upc.ts:366-386`: `invalid_gtin_chars` allows digits and whitespace only. 100 drops, matching my recompute. Test at `pipeline.test.ts:564`ff. |
| R6d (single rounding) | **Resolved** | `tools/data/src/foods.ts:449-458` rounds `gPerMl` first and then scales by it. 0 mismatches across 296 foods. |
| R6e (ONZ/OZA in names, unit casing) | **Resolved** | `upc.ts:141-142,216-234`. No ONZ, OZA, GRM or MLT codes remain in shipped names or households. 93 households still show "Oz."/" G", and all 93 come from mixed-case raw text (0 from all-caps sources). |
| R6f (B2.md shardCount wording) | **Resolved** | `docs/notes/B2.md:127` now says `z.literal(1000)` and describes `CatalogManifest.source`. |
| R6g (ensure warning) | **Resolved for the brief's case** | `tools/data/src/ensure.ts:180-185` warns when it replaces a `source: "full"` manifest. It does not fire in the interrupted-swap case (S1). |
| R6h (MIT notice refine) | **Resolved** | `packages/core/src/schema/catalog.ts:477-481` requires `notice` when the license is MIT. `SECLISTS_MIT_NOTICE` (:488) now starts with the "MIT License" title line. |
| R6i (EAN-8 0/2 prefixes) | **Skipped by coordinator decision; agreed** | Recorded at `B2.md:278` and `:314`. 1,108 EAN-8 items kept. |

### New issues (most severe first)

#### S1. MINOR — `data:ensure` replaces an interrupted full-data swap with fixtures instead of restoring it
- **Where:** `tools/data/src/ensure.ts:173-187` and `tools/data/src/lib/deterministic.ts:204-268`.
- **What is wrong:**
  - Suppose `data:build` (or a standalone script) is killed between its two renames. Then `public/data` is missing,
    and the full set sits in `<slug>-backup-*` (or in a legacy `data.old-*`).
  - `npm run build` and `npm run dev` run `data:ensure` first. `isDataOutputComplete` returns false, and
    `previousSource` is null, so no warning prints. `buildDataFromFixtures` then runs `withStagedOutputDir`, whose
    step 2 restores the backup into `public/data`. Step 3 swaps the fixture build over it and deletes the restored
    full set.
  - The window is small: only the gap between two renames.
- **Evidence:** the interrupted-swap test in the results table. Afterwards, `apps/web/public/data/manifest.json` had
  `source: "fixtures"`, the staging root was empty, and the ensure output was
  `[data:ensure] built offline data bundles from fixtures`, with no warning.
- **Expected fix:** split steps 1–2 into an exported helper, and run it from `ensure` only when the target is
  missing. Gating on a missing target keeps a dev-server `ensure` from deleting the staging directory of a
  concurrent `data:build` in normal use.
  1. In `tools/data/src/lib/deterministic.ts`, add the following above `withStagedOutputDir`. Its body is lines
     204–268 moved verbatim:

     ```ts
     /**
      * Steps 1–2 of `withStagedOutputDir`: removes legacy `<base>.staging-*` siblings and stale
      * `<slug>-staging-*` directories, and restores the newest `<base>.old-*` / `<slug>-backup-*` when
      * `outDir` is missing. Exported so `ensureDataBundles` can restore an interrupted swap before it
      * judges completeness.
      */
     export async function recoverStagedOutputDir(
       outDir: string,
       options: StagedOutputOptions = {},
     ): Promise<void> {
       const resolvedOut = path.resolve(outDir);
       const parentDir = path.dirname(resolvedOut);
       const baseName = path.basename(resolvedOut);
       const stagingRoot = path.resolve(options.stagingRoot ?? STAGING_DIR);
       const renameImpl = options.renameImpl ?? rename;
       const slug = stagingSlugForTarget(resolvedOut);

       // (current lines 204–268, unchanged: "// 1. Recover / clean legacy sibling layout" through the end
       // of the "// 2. Recover / clean current layout" block)
     }
     ```

  2. In `withStagedOutputDir`, delete `const baseName = path.basename(resolvedOut);` (line 199), and replace lines
     204–268 with:

     ```ts
       // 1–2. Recover / clean legacy siblings and stale staging/backup directories
       await recoverStagedOutputDir(resolvedOut, options);
     ```

  3. In `tools/data/src/ensure.ts`, add `recoverStagedOutputDir,` to the `./lib/deterministic.ts` import
     (alphabetically after `readManifestSourceIfPresent,`). Then replace lines 173–176:

     ```ts
       const outDir = options.outDir ?? PUBLIC_DATA_DIR;
       const manifestPath = path.join(outDir, 'manifest.json');

       if (!options.force && (await isDataOutputComplete(outDir))) {
     ```

     with:

     ```ts
       const outDir = options.outDir ?? PUBLIC_DATA_DIR;
       const manifestPath = path.join(outDir, 'manifest.json');

       // Restore an interrupted swap (backup present, target missing) before judging completeness, so a
       // full data set is never overwritten with fixtures (B2 re-review 2, S1).
       if (!existsSync(outDir)) {
         await recoverStagedOutputDir(outDir, options.stagingOptions);
       }

       if (!options.force && (await isDataOutputComplete(outDir))) {
     ```

     `recoverStagedOutputDir` still creates `stagingRoot` (moved line 237), and `withStagedOutputDir` still uses
     `parentDir`, `stagingRoot`, `renameImpl` and `slug` in step 3.
  4. Add a test to `tools/data/src/pipeline.test.ts`. Use the file's existing temp-dir helpers for `outDir` and
     `stagingRoot`, and add any missing imports (`rename`, `readFile`, `writeFile`, `existsSync`,
     `stagingSlugForTarget`, `readManifestSourceIfPresent`):

     ```ts
     it('data:ensure restores an interrupted swap instead of replacing it with fixtures (S1)', async () => {
       await buildDataFromFixtures({ outDir, stagingOptions: { stagingRoot } });
       const manifestPath = path.join(outDir, 'manifest.json');
       const m = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;
       await writeFile(manifestPath, JSON.stringify({ ...m, source: 'full' }));
       const backup = path.join(
         stagingRoot,
         `${stagingSlugForTarget(outDir)}-backup-0000000000000-1-000001`,
       );
       await rename(outDir, backup);

       const res = await ensureDataBundles({ outDir, stagingOptions: { stagingRoot } });

       expect(res.builtFromFixtures).toBe(false);
       expect(await readManifestSourceIfPresent(outDir)).toBe('full');
       expect(existsSync(backup)).toBe(false);
     });
     ```

#### S2. MINOR — `npm run data:manifest` relabels a fixture data set as `source: "full"`, so the deploy guard passes a fixture build
- **Where:** `tools/data/src/manifest.ts:206-211`. The CLI calls `buildManifest()`, whose default is
  `source: 'full'` (:68). `check-dist.ts:76` trusts `manifest.source` alone.
- **Evidence:** on a fixture `public/data`, I ran `npm run data:manifest`. It printed
  `wrote manifest.json (source=full, foods=200, exercises=68, upcShards=1000)` and changed
  `tools/data/reports/manifest.json` (9 insertions, 9 deletions). Then `npm run build -w @castiron/web` and
  `npm run data:check-dist` gave `OK: source=full, foods=200, exercises=68, upcShards=1000`, exit 0. Afterwards I ran
  `git restore tools/data/reports`.
- **Expected fix:** preserve the existing source. When there is no manifest, default to `fixtures`, so the guard
  fails closed. Write reports only for full data. Replace `manifest.ts:206-211`:

  ```ts
  if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
    const manifest = await buildManifest();
    console.log(
      `[data:manifest] wrote manifest.json (source=${manifest.source}, foods=${manifest.foods.count}, exercises=${manifest.exercises.count}, upcShards=${manifest.upc.shardCount})`,
    );
  }
  ```

  with:

  ```ts
  /**
   * `data:manifest` CLI: rewrites `manifest.json` for `outDir`, preserving its existing `source` (or
   * `"fixtures"` when there is no readable manifest, so `data:check-dist` fails closed). Reports are
   * written only for full data sets (B2 re-review 2, S2).
   */
  export async function rebuildManifestPreservingSource(
    outDir: string = PUBLIC_DATA_DIR,
    reportsDir: string = REPORTS_DIR,
  ): Promise<CatalogManifest> {
    const source: ManifestSource = (await readManifestSourceIfPresent(outDir)) ?? 'fixtures';
    return buildManifest({ outDir, reportsDir: source === 'full' ? reportsDir : null, source });
  }

  if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
    const manifest = await rebuildManifestPreservingSource();
    console.log(
      `[data:manifest] wrote manifest.json (source=${manifest.source}, foods=${manifest.foods.count}, exercises=${manifest.exercises.count}, upcShards=${manifest.upc.shardCount})`,
    );
  }
  ```

  Test:

  ```ts
  it('data:manifest keeps source "fixtures" and writes no report for fixture data (S2)', async () => {
    await buildDataFromFixtures({ outDir, stagingOptions: { stagingRoot } });
    const manifest = await rebuildManifestPreservingSource(outDir, reportsDir);
    expect(manifest.source).toBe('fixtures');
    expect(existsSync(path.join(reportsDir, 'manifest.json'))).toBe(false);
  });
  ```

#### S3. NIT — Standalone scripts overwrite `tools/data/reports/manifest.json` with fixture counts
- **Where:** `tools/data/src/manifest.ts:199-203` (`refreshStandaloneManifest` passes `reportsDir` regardless of
  source). Line 198 also falls back to `'full'` when no manifest exists.
- **Evidence:** `npm run data:words` on a fixture set changed `tools/data/reports/manifest.json` (10 insertions,
  10 deletions).
- **Expected fix:** replace `manifest.ts:198-203`:

  ```ts
    const source: ManifestSource = existingSource ?? options.preferredSource ?? 'full';
    return buildManifest({
      outDir: options.outDir,
      reportsDir: options.reportsDir,
      source,
    });
  ```

  with:

  ```ts
    const source: ManifestSource = existingSource ?? options.preferredSource ?? 'fixtures';
    return buildManifest({
      outDir: options.outDir,
      reportsDir: source === 'full' ? options.reportsDir : null,
      source,
    });
  ```

  Also update the doc comment at `manifest.ts:182`: replace
  `` `outDir`, preserving the previous `manifest.source` (`"full"` or `"fixtures"`). When sibling `` with
  `` `outDir`, preserving the previous `manifest.source` (`"full"` or `"fixtures"`; `"fixtures"` if none, and reports are written only for `"full"`). When sibling ``.

#### S4. NIT — Concurrent data commands on the same target delete each other's staging directory
- **Where:** `deterministic.ts:250-252`. Every staged run deletes all `<slug>-staging-*` directories at start,
  including one that a concurrent run is still writing.
- **Expected fix (docs only):** in `docs/notes/B2.md`, insert this paragraph after line 288 ("The coordinator wires
  `npm run data:check-dist` into the production deploy pipeline."), separated by a blank line:

  > Run only one `data:*` command at a time. Every staged run deletes stale `<slug>-staging-*` directories in
  > `tools/data/.cache/staging/` when it starts, including one that a concurrent run is still writing, and an
  > interrupted swap is restored by the next `data:build`, standalone script or `data:ensure` (when
  > `apps/web/public/data/` is missing).

  Drop the last clause ("and an interrupted swap … is missing)") if S1 is not applied.

#### S5. NIT — A complete-data `data:ensure` leaves stale staging directories
- **Where:** `ensure.ts:176-178` returns before any clean-up. The crash test's 6.8 MB
  `data-b675dc70ca21-staging-…` stayed until the next build. It is gitignored and outside `public`, so this is
  harmless.
- **Expected fix:** none required. The paragraph in S4 documents when clean-up happens.

#### S6. NIT — The B2.md hand-off names B5a; the consumer is B5b-1
- **Where and exact replacements in `docs/notes/B2.md`:**
  - Line 229: `**Hand-off for B5a (barcode scanner UX):**` → `**Hand-off for B5b-1 (barcode scanner UX):**`.
  - Line 229: `so B5a can call` → `so B5b-1 can call`.
  - Line 269: `rewrote the B5a hand-off above` → `rewrote the B5b-1 hand-off above`.
  - Line 317: `**B5a (barcode lookup & scanner):**` → `**B5b-1 (barcode lookup & scanner):**`.

#### S7. INFO — WebKit E2E timeout in the first CI run
- `[iphone-webkit] smoke.spec.ts:128 axe violations (dark)` hit the 30 s `page.goto` timeout once. B2 changes
  nothing that test loads, apart from the fixture data that every other spec also uses. The re-run passed 27 of 27, so this was a timing flake, not a B2 regression. No action needed.

### Hand-offs and coordinator actions
- **Apply S1 and S2** (exact code above), then run `npm run ci`. Neither needs another review round. S3, S4 and S6
  are text-only and can go in the same commit.
- **Deploy:** run `npm run data:build`, `npm run build` and `npm run data:check-dist`, in that order. Until S2 lands,
  do not run `npm run data:manifest` in deploy scripts.
- **B5b-1:** `restrictedCirculationClass` matches the spec's signature. It throws `RangeError` on input that is not
  14 digits, so call it only with the output of `normalizeGtin`.

### Repo state after this re-review
- I edited only this file.
- I deleted the generated `apps/web/public/data/`, the legacy test directories and the staging leftovers.
  `tools/data/reports/` is unchanged (restored twice with `git restore` after S2/S3).
- `apps/web/dist/` (gitignored) holds the last CI build.
