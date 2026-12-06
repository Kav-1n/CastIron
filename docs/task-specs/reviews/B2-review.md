# B2-review — Independent review of task B2 (data pipeline: foods, UPC shards, exercises, words, blocklist)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **gemini-4-carbon**; you are a different model family
on purpose. Today is 2026-12-06. Every food a user logs and every exercise they train comes from these bundles, and
the blocklist protects their passphrase, so check the data itself, not just the code.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b2-data-pipeline` (branch
  `Kav1n/b2-data-pipeline`). The author has finished and is idle.
- Base commit: `205cc25`. The change under review is `git diff 205cc25...HEAD` plus `git log 205cc25..HEAD`
  (head `2617df6`).
- `node_modules` is installed. Start every shell with `. .\scripts\env.ps1` from the worktree root. Windows
  PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools. Python 3.12 (`python`) is
  available for independent checks (`zipfile`, `csv`, `hashlib`, `unicodedata`).
- The pinned downloads are already cached in `tools/data/.cache/` (about 475 MB: the 4 USDA zips, free-exercise-db,
  the EFF list and 3 SecLists files). Do **not** download them again.
- Other worktrees may run Playwright at the same time. This branch uses the fixed port 4310. If `npm run ci` fails only
  because the port is in use, wait a few minutes and run it again, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/B2-review.md`. Do not edit source, data, tests or configs, and do not
  commit, stash, reset, checkout or switch branches. The author applies the fixes.
- One exception: `npm run data:build` rewrites the committed `tools/data/reports/*.json`. After you record any
  difference, you may run `git restore tools/data/reports` (and only that path).
- `apps/web/public/data/` is gitignored. When you finish, delete it so the next build regenerates it from fixtures.
- Scratch scripts and outputs go in the OS temp dir, not in the repo.
- You may read public web pages (licences, Cloudflare limits, zxing-wasm docs). Nothing that needs a login.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md`, the task spec `docs/task-specs/B2.md` and the author's note
   `docs/notes/B2.md`.
2. `docs/ARCHITECTURE.md` §11 (all), §2.1–2.2, §3.2, §4.1 (text rules), §4.8, §12, §14 (Data pipeline row), §15,
   §19 #11; `docs/adr/0006-data-sources-and-licensing.md`; `docs/research/data-and-libs.md` §1–§4;
   `docs/research/science.md` §9–§11; `packages/core/src/schema/common.ts`.
3. The coordinator's open decisions from the architecture review, which this branch must meet:
   - **A1v #8** (`docs/notes/A1v.md` on the integration branch: `git show Kav1n/feat-fitness-nutrition-app:docs/notes/A1v.md`):
     every catalog and UPC item must copy into a `NutritionSnapshot` (`common.ts`) without failing validation. Strings
     are NFC-normalized, trimmed and within the `common.ts` bounds (`name`/`brand` ≤ 200 via `Name`, `category` ≤ 100,
     ≤ 20 portions with `label` 1–100 characters and `amount > 0`, `household` 1–100 characters or null,
     `servingSize > 0` or null; a non-positive serving size becomes `servingSize: null, servingUnit: null`). The
     `catalog.ts` schemas enforce the same bounds.
   - **A1v #13 and the B3 addendum:** `manifest.upc.shardCount` is the key-space size and is always `1000`, in the
     full build and the fixture build alike. Full `data:upc` writes all 1,000 shard files (`items: {}` when empty).
     A fixture build ships only its 3 shards, and the client treats a 404 shard as a clean miss.
     `/data/manifest.json` is served `no-cache`; every other `/data/` path is immutable.
4. The diff. Read every changed file, tests included.

## Do
1. Run `npm run ci` once and record the result (tail of the output). If it fails, say exactly where.
2. **Deliverables.** Check every item in the spec: present, complete, behaving as specified. List anything missing.
3. **Full build, determinism and memory.** Run `node tools/data/src/build.ts` (or `npm run data:build`) once from
   the cache.
   - Record the wall time and the peak memory. One way: `$p = Start-Process node -ArgumentList 'tools/data/src/build.ts' -PassThru -NoNewWindow`,
     then poll `$p.Refresh(); $p.PeakWorkingSet64` until `$p.HasExited`.
   - Compare every output filename, SHA-256 and count with the committed reports. Any difference means the build is
     not reproducible: a **blocker**. Then `git restore tools/data/reports`.
   - Read the code paths for whole-file reads of large inputs (`readFile` or arrays holding a whole CSV) and for
     per-row state that grows with the 2,010,212 Branded rows.
   - Check `sources.json` SHA-256 values against `Get-FileHash` of the cached files, and that a mismatch fails.
4. **Data correctness, independently.** Write your own Python checks against the cached zips. Do not reuse the
   pipeline's code.
   - **Nutrient mapping.** Confirm the ids and fallbacks of §11.2, the FNDDS `nutrient_nbr` quirk and the claim that
     the `id` and `nutrient_nbr` keyspaces don't overlap. Recompute at least 10 foods end to end and compare with the
     full output: Foundation, SR Legacy, FNDDS, an `ml`-basis food, an energy-from-2047 food, a 4P+4C+9F food, a
     vitamin D IU food, one with sugars 1063 and one with fat 1085. Check kJ ÷ 4.184, IU ÷ 40, the 3-decimal
     rounding, and that an unreported nutrient is absent, never 0.
   - **`ml` basis.** Check the density direction (per 100 ml = per 100 g × g/ml) and the portion amounts in ml.
   - **Portions.** Labels as USDA writes them, at most 20, USDA order, `RACC`/`undetermined` dropped, amounts in
     basis units.
   - **Deduplication.** Print 20 of the 276 `duplicate_normalized_name` drops with the item that won. Are they true
     duplicates, or distinct foods that the normalization merges? Is the author's extra rule (newest Foundation
     `fdcId` wins inside a dataset) sound?
   - **Aliases.** Do the 102 alias rows point at the food a user means (for example, raw vs cooked chicken breast)?
     Does any alias collide across foods?
   - **UPC.**
     - Latest record per GTIN by `available_date`, then the highest `fdcId`.
     - The title-case rule on real names: brands with apostrophes, acronyms (BBQ, USDA), units (OZ, ML), Mc/Mac.
     - `basis: 'ml'` for volume serving units; the serving and household fields; `discontinued`.
   - **The 47,077 `invalid_gtin` drops.** Break them down by digit length and by reason. In particular, count the
     11-digit (and shorter) codes that pass the check digit after left-padding to 14. These are usually UPC-A codes
     whose leading zero was stripped, and users will scan them. Estimate how many real products are lost, and say
     whether `normalizeGtin` should pad them.
   - **Restricted-circulation and coupon prefixes.** How many GTINs in the data start with GS1 prefixes 020–029,
     040–049, 200–299 or 05/99? What does `normalizeGtin` do with a scanned in-store variable-weight code?
   - **Shards.** Explain the item-count skew (max 2,527 vs median 361). Confirm the `slice(10, 13)` key of
     ADR-0006 §3, and that all 1,000 files exist in the full build.
5. **`gtin.ts`.**
   - UPC-E expansion for every last digit 0–9, number systems 0 and 1.
   - Check digits for GTIN-8/12/13/14.
   - An 8-digit code with no format: EAN-8 first, then UPC-E (§11.3).
   - Spaces and hyphens; more than 14 digits; all zeros.
   - Do `BARCODE_FORMATS` names match what zxing-wasm reports? B5a will pass them through. Cite the zxing-wasm docs.
6. **`normalize.ts`.**
   - Check the rule against §11.2 and B2.md, and the idempotence property.
   - Try German ß/ẞ, Turkish İ/ı, Æ/Ø/Ł/Œ, curly vs straight apostrophes, `2% milk`, `1.5`, `7-up`, CJK, Japanese
     dakuten (が → か?), Devanagari vowel signs (category Mc/Mn) and Hangul.
   - Which of these merge distinct words or drop whole scripts? Severity depends on whether it hurts the English
     USDA data or only user-entered names.
7. **`catalog.ts` vs §11.2–11.5.** Check field by field:
   - `z.looseObject`; the `format` literal;
   - sorted keys and arrays; `count` equals the array length;
   - `anchor`/`kx` both null or both set;
   - the bounds from A1v #8;
   - non-negative finite nutrients;
   - manifest `url`/`sha256` patterns; `shardCount` (see Read 3).
   - **Note:** the author made `shardCount` 1..1000 so the fixture manifest says 3. That contradicts A1v #13: report
     it, with the fix.
8. **Exercises.**
   - Every anchor and its common variants. `kx` seeds match science.md §9 (for example DB bench → bench 0.80).
   - Increments match §10 and rest classes match §11. Machines have no anchor.
   - Every exercise has at least one primary muscle. No image or video paths in the output (ADR-0006 §4).
   - `fx:cs-` additions don't collide with upstream ids.
   - Cross-check the anchors and `kx` meaning with B1b's merged Strength Score code (read only:
     `git show Kav1n/feat-fitness-nutrition-app:packages/core/src/training/strength.ts` and its siblings). Names and
     semantics must agree.
9. **Words and blocklist.**
   - Words: 7,776 unique, in list order. The list contains 4 hyphenated words (`drop-down`, `felt-tip`, `t-shirt`,
     `yo-yo`). Check ARCH §10's passphrase format and say whether these break splitting or display. If so, it is a
     note for the coordinator, not necessarily a B2 fix.
   - Blocklist: entries of ≥ 15 characters after NFKC + lowercase, deduplicated after normalization, sorted in UTF-16
     code-unit order (what a `<` binary search needs), ≤ 200 KB Brotli. Which SecLists files feed it, and is each
     file's provenance stated?
10. **Licences and attribution (ADR-0006 §5).**
    - **MIT** requires the copyright notice *and the permission notice* in all copies or substantial portions. We
      commit a 1,000-entry subset and ship 15,914 entries. Does `docs/DATA_LICENSES.md` carry the full MIT text with
      the SecLists copyright line? Does the shipped app carry it (About or a shipped licence file)?
    - **CC BY 3.0 US** for the EFF list: title, author, source, licence name and URL, and whether it was modified.
    - **Unlicense:** no requirement, but confirm the instructions are rewritten as stated.
    - **USDA CC0:** the FDC citation.
    - **Open Food Facts:** runtime only, with consent, nothing bundled.
    - `DATA_ATTRIBUTIONS` matches `DATA_LICENSES.md` word for word where the spec says so.
11. **Build hook and §15.**
    - `data:ensure` is a no-op when `manifest.json` exists, and every build writes the manifest **last**, so a crash
      can't leave a manifest pointing at partial outputs.
    - The deploy path in §15 runs `data:build` before the web build, so production never ships fixtures. Report it if
      §15 or the scripts make that easy to get wrong.
12. **Repo hygiene.**
    - No committed file is over 1 MB and no raw dataset is committed (`git ls-files` with sizes).
    - `.cache` and `public/data` are gitignored. `package-lock.json` is unchanged.
    - The `tools/data` Vitest project runs in CI. `tools/data` is type-checked and linted, not silently excluded.
    - Tests never touch `.cache` or the network.
13. **Integration readiness.**
    - Run `git merge-tree --write-tree HEAD Kav1n/feat-fitness-nutrition-app` (read-only) and list conflicts. The
      integration branch now has B1b's `core/{nutrition,training,body,text}`.
    - Check that `core/text/normalize.ts` and `core/nutrition/gtin.ts` imports obey the ARCH §2.1 rules.
14. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran (put the script's
    essential lines in the review).

## Output: `docs/notes/B2-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- The `npm run ci` result, and the full-build time, peak memory and reproducibility result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- Notes for the coordinator that are not B2 fixes (for example ARCH §10 and hyphenated words).
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 90–120 minutes (the full build alone takes a while). Then report with `worker_done`: the verdict, issue
counts by severity, and the top 3 issues in one line each.
