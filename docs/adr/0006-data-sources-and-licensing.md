# ADR-0006: Food and exercise data sources, lookup tiers and licensing

- Status: Accepted (2026-12-06)
- Inputs: `docs/research/data-and-libs.md` (R7) §1–4; `docs/research/myfitnesspal.md` (R2) §database accuracy;
  `docs/research/competitors.md` (R3) patterns; ADR-0004 (free-tier limits), ADR-0005 (CSP, privacy)

## Context
- Food logging lives or dies on search quality and barcode coverage.
- MyFitnessPal's crowd database is large but error-prone (R2), and it paywalled barcode scanning in 2022.
- We need free data with licences we can honour, it must work offline, and it must fit the free hosting limits
  (ADR-0004: no 450k-row D1 imports).
- Open data available (R7):
  - **USDA FoodData Central** — CC0; generic and branded foods.
  - **Open Food Facts** — database ODbL, items DbCL, images CC BY-SA. Rate limits: 15 product reads/min/IP and
    10 searches/min/IP, and search-as-you-type is forbidden.
  - **free-exercise-db** — Unlicense; 880 exercises.

## Decision

### 1. Bundled generic foods (offline, CC0)
- USDA **Foundation + SR Legacy + FNDDS**, de-duplicated (prefer Foundation > SR > FNDDS on normalized-name
  collisions). That is about 13.6k foods.
- Shipped as a content-hashed static file `/data/foods-generic.<hash>.json` (~460 KB Brotli). The service worker
  precaches it and the app loads it into Dexie.
- Nutrients are stored **per 100 g** (or per 100 ml with `basis: "ml"`):
  - energy, protein, carbs, fat, fiber, sugars, sodium, saturated fat, trans fat, cholesterol, potassium, calcium,
    iron, vitamin D, vitamin C;
  - plus `portions: [label, grams][]`. Drop USDA `RACC` and `undetermined` portions.
- Energy fallback chain: nutrient `1008` → `2047` → `2048` → `1062 / 4.184` → `4P + 4C + 9F` (R7 §1.4).
- Names: keep the USDA name and add **search aliases** (e.g. "chicken breast, cooked") for the most common ~500
  foods. The aliases are hand-curated in `tools/data/aliases.csv`, and we release them as CC0.

### 2. Food search (client)
- MiniSearch 7.2 runs in `search.worker.ts` over bundled generics + custom foods + recipes + saved meals + cached
  remote items.
- Field boosts: `name` 3, `aliases` 2, `brand` 1.5, `category` 0.5. Fuzzy 0.2 + prefix.
- `boostDocument`:
  - by source: Foundation/SR 1.5×, FNDDS 1.2×, branded 1.0×;
  - by personal use: up to **+3×** from recency/frequency (from local diary history).
- Results show a **provenance pill**: `USDA`, `USDA Branded`, `Open Food Facts`, `Custom`, `Recipe`.

### 3. Barcode lookup tiers
Scanning uses `barcode-detector` + self-hosted `zxing_reader.wasm` in `barcode.worker.ts` (formats: `ean_13`,
`upc_a`, `upc_e`, `ean_8`; cropped region of interest; torch/lens toggles; manual entry fallback). Codes are
normalized to **GTIN-14**: UPC-E is expanded to UPC-A, then zero-padded, and the check digit is validated.

| Tier | Source | Privacy | Notes |
|---|---|---|---|
| 1 | Local: user's custom foods with a barcode, then `foodCache` (earlier remote hits) | Nothing leaves the device | Instant, offline |
| 2 | **Static USDA Branded UPC shards** on our own origin (CC0) | The server only learns which shard (1 of 1,000, ~450 items each) | ~450k US products, no rate limits, no D1 writes |
| 3 | **Open Food Facts** product API, live | OFF sees the barcode and the IP | Asked on first use: "Look up on Open Food Facts?" with "Always allow" (Settings toggle). Global coverage |

- **Tier 2 build** (`tools/data`):
  - Input: the USDA Branded download (pinned URL + SHA-256).
  - Keep the latest record per GTIN, then write `/data/upc/<release>/<ddd>.json`. The shard key `ddd` is the three
    digits before the check digit of the GTIN-14.
  - Each shard maps `gtin14 → compact food`, with:
    - nutrients per 100 g/ml;
    - `servingSize` + unit;
    - household serving text;
    - brand;
    - name;
    - a discontinued flag.
  - Shards are **not** precached. They are runtime-cached (cache-first, versioned, LRU 200 entries).
- **Tier 3 transport:**
  - First choice: client-direct `GET https://world.openfoodfacts.org/api/v2/product/{code}.json?fields=…`, with
    minimal fields.
  - If Safari's `fetch` is refused (CORS, or the User-Agent requirement, K4), fall back to a thin Worker proxy
    `GET /api/off/product/:code`. It forwards with an app User-Agent, caches nothing, and is rate-limited per user.
  - B5 decides between the two from a real test and records it.
- **Branded name search** goes to OFF Search-a-licious **only on explicit submit**, never as-you-type. It is
  throttled client-side to ≤ 1 request / 6 s and uses the same consent as tier 3. A static branded-name token index
  over the USDA Branded data is a post-MVP option.
- **Validation of every remote/branded item:**
  - energy must be within ±25% of `4P + 4C + 9F`, allowing for alcohol and polyols;
  - each macro ≤ 100 g per 100 g;
  - sodium ≤ 10 g per 100 g.

  Failing items get a "Check the label" badge and a one-tap "Fix → save as custom food".
- **Diary entries snapshot the nutrients** of what was logged (ARCHITECTURE). History never changes when a dataset
  updates, and synced entries don't depend on another device's caches.

### 4. Exercises
- **free-exercise-db metadata only** (Unlicense; 880 exercises), curated in `tools/data`:
  - normalize equipment (`null` → `body only`);
  - add missing modern lifts and machines;
  - add the fields our algorithms need (R5 §8–11): movement pattern, unilateral flag, default increment,
    bodyweight fraction, strength-score conversion coefficient `k_x`, and muscle group mapping (17 muscles → 8
    groups; secondary muscles count 0.5).
- Shipped as `/data/exercises.<hash>.json` (~105 KB Brotli) and precached.
- **No exercise photos or videos in the MVP.** The free-exercise-db photos have unverified provenance.
- Instead: programmatic **muscle-map SVGs**. The body outline must be our own drawing or MIT/CC0/CC BY-licensed,
  recorded in DATA_LICENSES.
- Text instructions are rewritten or edited for clarity.
- CC BY-SA media (wger/Everkinetic) are a possible post-MVP add-on, with per-item attribution.

### 5. Licensing and repository rules
- **`docs/DATA_LICENSES.md`** (created by B2) is the register of every dataset, wordlist and asset: source URL,
  version/date, licence, required attribution text, where it is used, and whether it is redistributed.
- An in-app **Settings → About → Data sources & licences** page shows the required attributions:
  - USDA FDC citation;
  - "Product data from Open Food Facts, available under the Open Database License (ODbL)";
  - free-exercise-db;
  - EFF wordlist (CC BY 3.0 US);
  - SecLists (MIT);
  - generated open-source package notices.
- **ODbL:** we never redistribute an OFF-derived database. OFF items live only in each user's private local cache
  and in their own diary snapshots. Our bundles stay pure CC0/Unlicense.
- **Repository:** no generated bundle or raw download over 1 MB is committed.
  - `tools/data` downloads into a gitignored `.cache/` (pinned URL + SHA-256) and writes bundles into the web build.
  - A small committed fixture set (~200 generic foods, a few UPC shards, ~60 exercises) powers tests and lets
    development run without downloads.
- **Never used:** ExerciseDB, MyFitnessPal/Nutritionix/Edamam/FatSecret data or APIs, scraped data, AI-estimated
  nutrition. OpenNutrition is excluded from bundles (ODbL share-alike).
- **Post-MVP regional packs:** Canadian Nutrient File (OGL-Canada), UK CoFID (OGL v3), AUSNUT (CC BY 3.0 AU).

## Consequences
- Search is excellent offline for whole foods and personal staples.
- US barcodes are covered without rate limits, and the rest of the world through OFF.
- Branded *name* search depends on OFF and the network in the MVP. Personal history and recipes cover repeat use.
- The deploy pipeline must run the data ETL (about 450 MB of downloads, cached) before uploading assets. Fresh clones
  run on fixtures until `npm run data:build`.

## Alternatives
- **Branded FTS5 in D1:** the import exceeds the 100k writes/day limit and adds CPU per query.
- **USDA FDC API client-side:** needs an API key; `DEMO_KEY` allows only 50/day.
- **Bundling OFF:** 1M+ US items is far too large, and ODbL share-alike would apply to our bundle.
- **SQLite-WASM FTS on the client:** fragile on iOS (OPFS, COOP/COEP); MiniSearch is enough at about 15k documents.
- **Exercise photos from free-exercise-db:** provenance unclear, and ~84 MB.

## Verification
| Owner | Check |
|---|---|
| B2 | ETL is reproducible (same inputs give byte-identical bundles); energy fallback tested; GTIN normalization tests (UPC-E expansion, check digits); shard size and count report; DATA_LICENSES.md complete. |
| B5 | OFF client-direct vs proxy decision from a real request (K4); validation badges; search p95 < 50 ms on fixtures and on the full bundle. |
| Q2 | No third-party requests without consent (Playwright request log); CSP matches. |
