# Open Data Sources & Client Libraries (R7)

_Verified 2026-12-06 against npm, Node 26.14.0 LTS, USDA FDC `2026-10-29`, Open Food Facts API/dumps, `yuhonas/free-exercise-db`, and `wger.de` API v2._

## Executive summary

- **Food data:** Bundle **USDA FoodData Central** (CC0 1.0) generic datasets — Foundation (424), SR Legacy (7,793), and FNDDS (~5,432) = **~13.6k generic foods**, measuring **~3.1 MB raw / ~460 KB Brotli** trimmed to macros, 13 micros, and household portions. Resolve barcodes at runtime via **Open Food Facts API v2/v3** (direct client fetch so the **15 req/min/IP** limit applies per user) plus an optional server-side SQLite FTS5 index of USDA Branded Foods (~450k items, CC0) to avoid ODbL share-alike on our core DB.
- **Offline food search:** Use **MiniSearch (`7.2.0`, MIT)** in a Web Worker for ~13.6k–25k bundled generic + user foods (~3–5 MB RAM, <120 ms build, prefix/fuzzy search, custom `boostDocument` favoring generic foods and recency). Skip client SQLite-WASM/OPFS for food search due to iOS Safari OPFS/COOP-COEP complexity.
- **Exercise data:** Ship **`yuhonas/free-exercise-db`** (The Unlicense; **880 exercises**, **105 KB Brotli** JSON) as our canonical catalog. Do not bundle its ~84 MB JPGs (unclear provenance); render programmatic anatomical muscle-map SVGs offline (<30 KB) and optionally link **wger/Everkinetic** (`CC BY-SA 4.0`) media later. Never use ExerciseDB (proprietary).
- **Barcode scanning (iOS PWA):** Native `BarcodeDetector` is **not enabled by default on iOS Safari**. Use **`barcode-detector` (`3.2.5`, MIT) ponyfill** + self-hosted **`zxing-wasm` (`3.1.8`, MIT)** (`zxing_reader.wasm`: **924 KB raw / 315 KB Brotli**, Service Worker precached).
- **Stack & Node 26:** Core stack supports React 19.3, Vite 8.4, and Node 26.14.0 LTS. **`better-sqlite3@13.2.0`** now uses **N-API** with bundled prebuilds (zero C++ compile on Node 26); Node 26's built-in `node:sqlite` is unflagged, but `drizzle-orm` `./node-sqlite` requires `1.0.0-rc.6` (absent from stable `0.45.4`).
- **Charts for mobile:** Use **uPlot (`1.6.32`, MIT, ~25 KB gz)** for 1k–5k point time series at 60 fps on iPhone (paired with accessible summary/table fallbacks) and hand-rolled SVGs or **visx (`4.0.0`)** for small breakdowns. Avoid Recharts >500 points on mobile.

---

## 1. Food Data

### 1.1 USDA FoodData Central (FDC)

- **Downloads:** [fdc.nal.usda.gov/download-datasets](https://fdc.nal.usda.gov/download-datasets) (`https://fdc.nal.usda.gov/fdc-datasets/<file>`).
- **License:** **CC0 1.0 Universal (Public Domain)**; commercial use permitted without share-alike; citation requested ([API Guide](https://fdc.nal.usda.gov/api-guide)).
- **API & rate limits:** REST API (`https://api.nal.usda.gov/fdc/v1/foods/search`, `/food/{fdcId}`) via [api.data.gov](https://api.data.gov/signup/).
  - **`DEMO_KEY`:** **30 req/hr and 50 req/day per IP** (testing only; returns HTTP `429`).
  - **Free registered key:** **1,000 req/hr per IP** (1-hour block if exceeded; higher quota available on request).

| Dataset | Latest release | Count | Zipped JSON | Zipped CSV | Role |
|---|---|---:|---:|---:|---|
| **Foundation Foods** | `2026-10-29` | **424** (exact) | **0.66 MB** | **1.08 MB** | Lab-analyzed whole foods; bundle offline |
| **SR Legacy** | `2018-04` (frozen) | **7,793** | **12.83 MB** | **5.79 MB** | Generic staples + portions; bundle offline |
| **Survey (FNDDS 2021–2023)** | `2024-10-31` | **~5,432** | **3.66 MB** | **3.17 MB** | Prepared/mixed dishes; bundle offline |
| **Branded Foods** | `2026-10-29` | **~435k–455k+** | **186.86 MB** | **431.02 MB** | US UPC/GTIN items; optional server FTS5 |
| **Full Combined CSV** | `2026-10-29` | All types | — | **462.25 MB** | Single-archive ETL input |

### 1.2 Open Food Facts (OFF)

- **Endpoints (v2 vs v3)** ([OFF API Docs](https://openfoodfacts.github.io/openfoodfacts-server/api/), verified 2026-12-06):
  - **Product by barcode:** `GET https://world.openfoodfacts.org/api/v2/product/{barcode}.json?fields=...` or `/api/v3/product/{barcode}` (v3 adds structured errors + `tags_sources` in v3.6+). Always pass `fields=` to shrink payloads ~90%.
  - **Search:** Structured `GET /api/v2/search` (**absent in v3**); full-text `/cgi/search.pl` is legacy (OFF recommends **Search-a-licious**, `https://search.openfoodfacts.org/search`).
  - **Writes/images:** `POST /api/v3/product/{barcode}`, `/api/v3.3/product/{barcode}/images` (auth required).
- **Rate limits (verified 2026-12-06):**
  - **Read product (`GET /api/v*/product`):** **15 req/min/IP** (reduced from historical 100 req/min).
  - **Search (`GET /api/v*/search`, `/cgi/search.pl`):** **10 req/min/IP** — **search-as-you-type forbidden** (IP ban).
  - **Writes:** No hard per-IP cap; global limits return HTTP `503` (queue + exponential backoff with jitter).
  - Direct client-to-OFF requests count **per user** rather than sharing a server IP.
- **Required `User-Agent`:** `AppName/Version (contact@domain.tld)`; missing/generic agents risk blocking.
- **Licensing** ([OFF Terms](https://world.openfoodfacts.org/terms-of-use)): **ODbL 1.0** for the database (redistributing an *Adapted Database* triggers **Share-Alike** + prominent UI attribution), **DbCL 1.0** for individual factual contents, and **CC BY-SA 3.0** for product photos.
  - *Compliance:* Keep our bundled offline DB strictly **CC0 (USDA)**. Fetch OFF live on barcode misses, cache individual items only in the user's private local IndexedDB, attribute OFF in-app, and never merge OFF into a redistributed proprietary DB without ODbL release.
- **Dumps (HTTP HEAD verified 2026-12-06):** `openfoodfacts-products.jsonl.gz` **12.94 GB** (>43 GB raw), `en.openfoodfacts.org.products.csv.gz` **1.44 GB** (~9 GB raw), Parquet ([Hugging Face `openfoodfacts/product-database`](https://huggingface.co/datasets/openfoodfacts/product-database)) **~7.75 GB**.
- **US coverage & quality caveats:** 3–4M global items, **~1M+ US-tagged** (includes historical USDA Branded imports + crowdsourcing). Frequent gaps: missing nutrients, OCR unit mistakes (`5000 g` sodium), messy `serving_size` strings, stale reformulations, recycled UPCs. Enforce sanity checks (macro calories `4P+4C+9F` within ±25% of kcal, macros ≤100 g/100 g, flag anomalies).

### 1.3 Other Open Food Sources

| Source | Scope | License (verified 2026-12-06) | Notes |
|---|---|---|---|
| **Canadian Nutrient File (CNF)** | ~5,690 foods ([Health Canada](https://food-nutrition.canada.ca/cnf-fce/)) | **Open Government Licence – Canada** (attribution) | Optional CA pack; bilingual |
| **UK CoFID** | ~2,880 foods ([GOV.UK](https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid)) | **UK Open Government Licence v3.0** (attribution) | Optional UK pack |
| **AUSNUT 2023 / AFCD** | ~3,740+ foods ([FSANZ](https://www.foodstandards.gov.au/science-data/monitoringnutrients/afcd)) | **CC BY 3.0 AU** (attribution) | Optional AU pack |
| **OpenNutrition** | ~300k+ merged ([opennutrition.app](https://www.opennutrition.app)) | **ODbL 1.0 + modified DbCL** | Inherits ODbL share-alike — skip for core CC0 bundle |

### 1.4 Recommendation: Bundle, Runtime & Normalization

1. **Offline bundle (versioned static JSON cached by Service Worker → Dexie):** Deduplicate **USDA Foundation (424) + SR Legacy (7,793) + FNDDS (~5,432)** → **~13,000–13,600 CC0 generic foods**. Measured on `2026-10-29` Foundation JSON with compact schema (`id`, `name`, `category`, kcal + 13 core macros/micros, `portions[]`): **236 B/food raw, 49 B gzip, 36 B Brotli** → **~3.1 MB raw / ~630 KB gzip / ~460 KB Brotli** for all 13.6k generics.
2. **Runtime branded/barcode lookup:** Tier 1 = offline Dexie + MiniSearch (user history + bundled generics). Tier 2 = optional sync-server **SQLite FTS5 + UPC index** built from USDA Branded Foods (~450k US UPCs, CC0, ~60–90 MB indexed DB, zero rate limits). Tier 3 = live **OFF `/api/v2/product/{barcode}`** fallback cached privately in Dexie.
3. **Normalization:**
   - Store all nutrients **per 100 g** (plus `densityGPerMl` for liquids); compute serving values dynamically (`per100g * grams / 100`).
   - Store `portions: Array<{ label, grams, isDefault? }>` alongside `100 g` / `1 g` / `1 oz (28.35 g)`. Strip USDA `measureUnit.name === 'RACC'` and `'undetermined'` rows (verified present in Foundation JSON).
   - **Critical USDA Energy ID gotcha (verified on 2026-10-29 Foundation):** Of 424 foods, only **95** have standard Energy (`1008`), **279** use `2047` (*Atwater General*), **200** use `2048` (*Atwater Specific*), and **50** have none. Fallback chain: `1008` → `2047` → `2048` → `1062 (kJ) / 4.184` → `4P+4C+9F`. Core IDs: Protein `1003`, Fat `1004`, Carbs `1005`, Fiber `1079`, Sugars `2000` (fallback `1063`), Sodium `1093`, Sat Fat `1258`, Trans `1257`, Cholesterol `1253`, Potassium `1092`, Calcium `1087`, Iron `1089`, Vit D `1114` (µg), Vit C `1162`.

---

## 2. Offline Food Search on the Client

Comparing client engines for **10k–400k foods on iPhone Safari** (strict WebKit memory ceilings):

| Library (npm 2026-12-06) | License | Index | 15k items | 100k–400k items | Typo tolerance | Custom ranking | iPhone Safari |
|---|---|---|---|---|---|---|---|
| **MiniSearch `7.2.0`** | MIT | In-memory radix tree | **3–5 MB RAM**, ~50–120 ms build (~30 ms hydrate) | 40–150 MB RAM (**too heavy**) | Levenshtein (`fuzzy: 0.2`) + prefix | First-class (`boost`, `boostDocument`) | **Excellent** (≤30k, Worker) |
| **FlexSearch `0.8.212`** | Apache-2.0 | Bit/context inverted | **2–4 MB RAM**, ~30–80 ms build | 30–100 MB RAM (risky at 400k) | Phonetic/encoder; weaker edit distance | Manual post-scoring | Good; quirky API |
| **Orama `3.1.18`** | Apache-2.0 | Modular TS inverted | 5–10 MB RAM, ~100–250 ms build | 60–200 MB RAM (**too heavy**) | Edit distance + stemming | Good (`boost`, custom sort) | Good ≤30k; higher RAM |
| **Fuse.js `7.5.0`** | Apache-2.0 | Linear scan (Bitap) | 0 ms build, **50–250 ms/query** | Unusable | Strong Bitap fuzzy | Manual re-rank | <2k items only |
| **SQLite-WASM `3.54.1-build1` / `wa-sqlite` `1.0.0`** | Apache-2.0 / MIT | Disk B-tree + **FTS5** (OPFS) | Overkill (~1 MB WASM) | **400k+ in <20 MB RAM** | Prefix/trigram only (no native Levenshtein) | SQL `bm25()` + `ORDER BY` | **Fragile:** Dedicated Worker required; classic OPFS needs COOP/COEP (`SAHPoolVFS` single-tab only); eviction risk |

**Recommendation:** Run **MiniSearch (`7.2.0`)** in a **Dedicated Web Worker** over the ~13.6k USDA generics + user history/custom foods (hydrating a pre-built serialized index cached in Dexie). Rank with field weights (`name: 3.0`, `synonyms: 2.0`, `brand: 1.5`, `category: 0.5`) and `boostDocument`: `1.5×` USDA Foundation/SR Legacy, `1.2×` FNDDS, `1.0×` branded, plus up to **`+3.0×` user recency/frequency boost** so staples and repeat foods beat noisy branded results. Keep the 450k USDA Branded index server-side in SQLite FTS5. Reuse MiniSearch for the ~880-item exercise catalog (<1 ms queries).

---

## 3. Exercise Data

| Source | Count (verified 2026-12-06) | Fields | Media | License | Verdict |
|---|---|---|---|---|---|
| **`yuhonas/free-exercise-db`** ([GitHub](https://github.com/yuhonas/free-exercise-db)) | **880** (exact) | `id`, `name`, `force`, `level`, `mechanic`, `equipment`, `primaryMuscles`, `secondaryMuscles`, `instructions[]`, `category`, `images[]` | **1,746 JPGs** (~49 KB avg → **~84 MB**); JSON **985 KB raw / 165 KB gz / 105 KB Brotli** | **The Unlicense** (Public Domain) — *see photo caveat* | **Primary text/metadata catalog** |
| **`wger`** ([wger.de](https://wger.de), [API v2](https://wger.de/api/v2/exerciseinfo/)) | **979** (exact) | `name`, HTML `description`, `category`, `muscles`, `muscles_secondary`, `equipment`, `license`, `license_author` | **402 images** + **178 videos** (mostly `CC BY-SA 4.0`, per-item license) | Code **AGPL-3.0**; Data/media mostly **CC BY-SA 4.0** | Optional curated media (requires attribution + Share-Alike) |
| **`wrkout/exercises.json`** ([GitHub](https://github.com/wrkout/exercises.json)) | ~873 | Upstream of `free-exercise-db` | Same 2-frame JPGs | **The Unlicense** | Superseded by `free-exercise-db` |
| **Everkinetic** ([GitHub](https://github.com/everkinetic/data)) | ~200+ | Name, muscles, steps | Flat anatomical illustrations (used in wger) | **CC BY-SA 4.0** | Clean diagrams if CC BY-SA attribution acceptable |
| **ExerciseDB** (RapidAPI) | ~1,300–11,000+ | Name, target, equipment, `gifUrl` | Animated GIFs | **Proprietary / commercial** (mirrors are unauthorized scrapes) | **DO NOT USE** |

**Media licensing & recommendation:** Although `free-exercise-db` carries The Unlicense, its upstream `wrkout/exercises.json` photos have **unverified provenance** (widely suspected legacy third-party scrapes) and weigh ~84 MB. **Ship `free-exercise-db` JSON text/metadata (105 KB Brotli)**, curated and expanded for missing modern lifts, and render **programmatic anatomical muscle-map SVGs** (highlighting `primaryMuscles` at 100% and `secondaryMuscles` at 40% — <30 KB, zero license risk, dark-mode native, 100% offline). Optionally lazy-load CC BY-SA 4.0 wger/Everkinetic diagrams post-MVP with per-exercise attribution.

**Muscle & equipment mapping (verified exact vocabularies):**
- **17 muscles:** `abdominals`, `abductors`, `adductors`, `biceps`, `calves`, `chest`, `forearms`, `glutes`, `hamstrings`, `lats`, `lower back`, `middle back`, `neck`, `quadriceps`, `shoulders`, `traps`, `triceps`. Roll up to 8 Caliber-style groups (`Chest`, `Back`, `Shoulders`, `Arms`, `Quads`, `Posterior Chain`, `Calves`, `Core`) with `1.0` set credit for primary and `0.5` for secondary muscles.
- **12 equipment values (+ `null`):** `barbell`, `dumbbell`, `cable`, `machine`, `body only`, `kettlebells`, `bands`, `e-z curl bar`, `exercise ball`, `foam roll`, `medicine ball`, `other` (audit `null` → `body only`).

---

## 4. Barcode Scanning in iOS Safari / Home Screen PWAs

**Critical platform fact ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector), verified 2026-12-06):** Native `window.BarcodeDetector` is **NOT enabled by default on iOS Safari / WebKit** (experimental flag only). Client-side decoding is mandatory.

| Library (npm 2026-12-06) | License | EAN-13 / UPC-A / UPC-E / EAN-8 | Speed on iPhone | Bundle / WASM size | Maintenance |
|---|---|---|---|---|---|
| **`barcode-detector` `3.2.5`** + **`zxing-wasm` `3.1.8`** ([GitHub](https://github.com/Sec-ant/barcode-detector)) | MIT | **Full** (+ QR/GS1) | **Fast** (C++ `zxing-cpp` WASM; ~15–40 ms/frame) | ~5 KB JS + `zxing_reader.wasm` **924 KB raw / 403 KB gz / 315 KB Brotli** | **Active** (2026-11-24) |
| **`@ericblade/quagga2` `1.14.1`** | MIT | **Full 1D** | Good (~30–70 ms/frame); needs multi-frame consensus | ~50–65 KB gz | **Active** (2026-11-29) |
| **`@zxing/browser` `0.2.1`** | MIT | Full | **Slow** (pure JS, heavy GC) | ~90–120 KB gz | **Mostly dormant** |
| **`html5-qrcode` `2.3.8`** | Apache-2.0 | Full (legacy ZXing-JS) | Moderate (pure JS) | ~100+ KB gz | **Unmaintained** (last release **2023-04-15**) |
| **Paid benchmarks:** **STRICH** (€99–€249/mo), **Dynamsoft** (~$1.5k+/yr), **Scandit** (custom enterprise) | Commercial | Best damaged/glare 1D | Fastest (~5–15 ms, ML) | 1–3 MB WASM | Commercial — **out of scope** |

**iOS Safari PWA camera tips:**
1. **Constraints:** `{ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }` with `<video playsinline autoplay muted>`.
2. **Macro/focus trap on iPhone Pro:** `getUserMedia` often locks to the wide lens without switching to macro (<10 cm blurs). Show a *"Hold 15–20 cm away"* cue, expose a rear-lens toggle if `enumerateDevices()` lists multiple back cameras, and set `focusMode: 'continuous'` only when supported by `track.getCapabilities()`.
3. **Torch:** Gate UI on `track.getCapabilities().torch === true`; toggle via `track.applyConstraints({ advanced: [{ torch }] })` — on iOS, avoid combining zoom and torch in one constraint call (re-apply torch after zoom changes).
4. **Speed & lifecycle:** Crop to a center horizontal ROI (70% × 35%) before decoding (~3× faster), restrict formats to `['ean_13', 'upc_a', 'upc_e', 'ean_8']`, self-host `zxing_reader.wasm` via `prepareZXingModule({ overrides: { locateFile } })` + Workbox precache, stop tracks on close/`visibilitychange`, and include a 1-tap manual UPC entry fallback.

**Recommendation:** **`barcode-detector/ponyfill` (`3.2.5`) + self-hosted `zxing_reader.wasm` (`3.1.8`, 315 KB Brotli)** on a 10–15 fps cropped-ROI loop.

---

## 5. Stack Versions & Node 26 Compatibility

Verified via `npm view` on **2026-12-06** under **Node `v26.14.0` LTS** (ABI `147`, `npm 11.21.3`):

| Package | Version | Modified | License | Notes |
|---|---:|---|---|---|
| `react` / `react-dom` | **19.3.1** | 2026-12-04 | MIT | React 19 stable |
| `vite` / `@vitejs/plugin-react` | **8.4.1** / **6.3.1** | 2026-12-02 | MIT | Rolldown + Oxc; Node `>=22.12` |
| `typescript` | **7.0.2** | 2026-12-05 | Apache-2.0 | Verify ESLint plugin compat in B0 |
| `tailwindcss` / `@tailwindcss/vite` | **4.3.5** | 2026-12-04 | MIT | Peer supports `vite ^8` |
| `vite-plugin-pwa` / `workbox-window` | **2.0.0** / **7.4.1** | 2026-10-03 | MIT | Peer supports `vite ^8` |
| `dexie` / `dexie-react-hooks` | **4.4.7** / **4.4.0** | 2026-10-23 | Apache-2.0 | Local-first IndexedDB + `useLiveQuery` |
| `@tanstack/react-router` / `react-router` | **1.171.0** / **8.5.3** | 2026-12-05 | MIT | Prefer TanStack Router for typed PWA |
| `@tanstack/react-query` / `zustand` / `zod` | **5.108.5** / **5.1.0** / **4.6.7** | 2026-12-05 | MIT | Zod v4 |
| `hono` / `@hono/node-server` | **4.13.23** / **2.1.11** | 2026-11-26 | MIT | Portable Node + CF Workers server |
| `drizzle-orm` / `drizzle-kit` | **0.45.4** (`rc`: `1.0.0-rc.6`) / **0.31.11** | 2026-11-20 | Apache-2.0 / MIT | `./node-sqlite` only in `1.0.0-rc.6` |
| `better-sqlite3` | **13.2.0** | 2026-11-14 | MIT | **v13+ uses N-API** w/ bundled prebuilds |
| `vitest` / `@testing-library/react` | **5.1.2** / **16.3.3** | 2026-11-30 | MIT | Vitest engines lists `>=26.0.0` |
| `@playwright/test` | **1.65.2** | 2026-12-06 | Apache-2.0 | Chromium + WebKit iPhone |
| `eslint` / `prettier` | **10.16.0** / **3.10.2** | 2026-11-27 | MIT | ESLint 10 flat config |
| `recharts` / `uplot` / `echarts` | **3.11.3** / **1.6.32** / **6.1.0** | 2026-11-29 | MIT / MIT / Apache-2.0 | See Section 6 |
| `motion` (`framer-motion`) | **15.0.1** | 2026-12-04 | MIT | Prefer `motion` (1 MB vs 10.5 MB unpacked) |
| `radix-ui` / `@radix-ui/react-dialog` | **1.8.2** / **1.3.2** | 2026-12-04 | MIT | React 19 peer support |
| `react-aria-components` | **1.23.0** | 2026-12-02 | Apache-2.0 | Best WCAG/touch primitives |
| `lucide-react` / `date-fns` | **1.88.0** / **4.4.0** | 2026-12-05 | ISC / MIT | `date-fns` v4 adds first-class timezones |
| `ulid` / `uuid` / `uuidv7` | **3.0.2** / **14.0.3** / **1.2.1** | 2026-10-10 | MIT / MIT / Apache-2.0 | **`uuid@14.0.3`** includes RFC 9562 **`v7`** |
| `@simplewebauthn/server` / `browser` | **14.1.0** / **14.0.0** | 2026-11-06 | MIT | Passkeys / Face ID; Node `>=22` |

**Node 26 compatibility (`v26.14.0`):**
- **`better-sqlite3@13.2.0`:** Migrated in v13.0.0 to **N-API (`node-addon-api`)** with prebuilt binaries bundled in the npm tarball (27 MB unpacked) — **works on Node 26 ABI `147` without `node-gyp` or C++ build tools**.
- **Built-in `node:sqlite`:** Verified unflagged on Node `26.14.0` (`DatabaseSync`, `Database`, `StatementSync`, `Session`, `backup`). However, stable `drizzle-orm@0.45.4` lacks `./node-sqlite` (present in `1.0.0-rc.6`). Use `better-sqlite3@13.2.0` with Drizzle `0.45.4` (or Cloudflare D1 via `./d1`), or adopt `node:sqlite` once Drizzle 1.0 reaches GA.

---

## 6. Charts for Mobile

| Library | Renderer | Gzipped | 1k–5k pts on iPhone | Mobile touch UX | Accessibility (WCAG 2.2 AA) |
|---|---|---|---|---|---|
| **uPlot `1.6.32`** (MIT) | Canvas | **~22–28 KB** | **60 fps** (sub-ms) | Instant scrub; pan/zoom via ~50 LOC plugin | **Poor natively** — pair w/ sr-only summary + table toggle |
| **visx `4.0.0`** (MIT) | SVG | **~15–45 KB** | Moderate 1k, slow 5k w/o LTTB | Full custom pointer/touch hooks | **Excellent** (direct SVG/ARIA) |
| **Chart.js `4.6.2`** (MIT) | Canvas | **~45–65 KB** | Good ≤2k (LTTB decimation for 5k) | Smooth touch tooltips; zoom via plugin | Basic (manual ARIA fallback) |
| **ECharts `6.1.0`** (Apache-2.0) | Canvas/SVG | **~150–300 KB** (custom ~90 KB) | **Excellent** (built-in LTTB) | **Best built-in** (`dataZoom`, pinch) | Built-in `aria.enabled` + decals |
| **Recharts `3.11.3`** (MIT) | SVG (React) | **~100–150 KB** | **Poor >1k** (DOM bloat) | Laggy touch scrub on dense data | Moderate–Good |

**Recommendation:** Use **uPlot (`1.6.32`)** wrapped with `ResizeObserver`, an above-chart touch-scrub readout (never hidden by the thumb), and a WCAG 2.2 AA summary/table toggle for multi-year weight, e1RM, and calorie trends. Use **hand-rolled responsive SVGs** (or modular **`@visx/*`**) for 7-day bars, macro rings, and muscle-volume charts.

---

## Open questions

1. **Client-direct OFF `User-Agent` in Safari:** Browsers forbid setting `User-Agent` in `fetch()`. Verify in B3/B5 whether `world.openfoodfacts.org/api/v2/product/{barcode}` accepts Safari client `fetch()` directly or requires a rate-limited sync-server proxy (mindful of ODbL if cached publicly).
2. **Server-hosted USDA Branded FTS5 index:** Decide in ADR-0006 whether MVP hosts the ~60–90 MB CC0 USDA Branded SQLite index (~450k US UPCs) on our sync server or relies on OFF + USDA FDC API (`1,000 req/hr`) first.
3. **Exercise visuals for MVP:** Confirm shipping **programmatic anatomical muscle-map SVGs only** in MVP (zero license risk, <30 KB, offline) and deferring CC BY-SA 4.0 Everkinetic/wger diagrams.
4. **SQLite driver in ADR-0004:** Choose between Cloudflare Workers + D1 (`drizzle-orm/d1`), Node 26 + `better-sqlite3@13.2.0` (N-API, stable Drizzle `0.45.4`), or Node 26 + `node:sqlite` (`drizzle-orm@1.0.0-rc.6` / raw SQL).
5. **TypeScript `7.0.2` toolchain:** Verify `typescript-eslint` and Vite 8 compatibility with TS 7 during B0; pin TS 5.9/6.x only if an ESLint plugin lags.
