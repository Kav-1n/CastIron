# B5b — Barcode scan, Open Food Facts, custom foods, recipes, saved meals

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover).
- Model: claude-sonnet-5-5-high (reviewer: gemini-4-neon-high).
- Worktree: new child of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes (`npm run data:ensure`). Worktrees don't share `node_modules`.
- Depends on B5a (and through it U1, B4a, B1, B1b, B1c and B2), all merged into your base.
- Area: `apps/web/src/features/nutrition/` (`scan/`, `library/`, `off/`, plus the small additive edits to B5a's files
  named below) and `apps/web/src/workers/barcode.worker.ts`.

## Goal
Complete Castiron's nutrition area: free camera and manual barcode scanning backed by a three-tier lookup (local →
static USDA Branded UPC shards → consented Open Food Facts), remote label-plausibility checks with one-tap `"Fix → save
as my food"`, explicit Open Food Facts branded name search, and the offline Food Library for custom foods, cooked-weight
recipes and saved meals. Nothing is paywalled, no Open Food Facts request leaves the device without consent, and every
screen obeys WB-1 and WB-2.

## Read
- `docs/design/screens/food.md` Routes 3–7 in full (scan, OFF name search, custom foods, recipes, saved meals; note the
  updated item caps in Deliverables 8–9 below), `screens/today.md` (`Scan barcode` quick action), `ia.md` §§1.1–1.3 and
  §4, `components.md` §§4.4 and 4.9, and `content.md` §§1–4.
- PRD §6.2 TD-2 (`Scan barcode`), §6.3 NU-2 and NU-8, §6.4 FD-2–FD-7 and FD-9, §6.12 PL-1 and PL-6, §6.13 WB-1 and
  WB-2.
- ARCHITECTURE §2.1, §3.1 (`barcode.worker`, `search.worker`), §3.3 (`/food` routes), §4.1, §4.7–4.9 (`customFoods`,
  `recipes`, `savedMeals`, `diaryEntries`, `settings.privacy.offLookups`), §5.1–5.2 (`foodCache`), §8.2, §11.3, §11.5,
  §12 (`zxing_reader.wasm`, UPC shard cache), §13 (CSP and privacy), §16, §19 #8.
- `docs/adr/0001-delivery-platform.md` §4, `0005-auth-and-e2e-encryption.md` §7 (CSP: never load OFF images),
  `0006-data-sources-and-licensing.md` §§3 and 5 (tiers, plausibility, 6 s throttle, ODbL attribution).
- `docs/KNOWN_ISSUES.md` K4 and K5; `docs/research/data-and-libs.md` Executive summary, §1.2 and §4.
- Core and web APIs you call (`docs/notes/B1.md`, `B1b.md`, `B1c.md`, `B2.md`, `B4a.md`, `B5a.md`):
  - `@castiron/core/nutrition`: `normalizeGtin`, `expandUpcE`, `computeGtinCheckDigit`, `isValidGtinCheckDigit`,
    `shardKey`, `UPC_SHARD_COUNT`, `BARCODE_FORMATS` (`gtin.ts`), `foodLabelPlausibility` (`validate.ts`),
    `recipeTotals` (`recipes.ts`), `resolveQuantity`, `scaleNutrients`, `snapshotTotals` (`totals.ts`);
  - `@castiron/core/text`: `parseDecimal`, `decimalSeparatorFor`, `normalizeSearchText`;
  - `@castiron/core/schema`: `CustomFood`, `Recipe`, `SavedMeal`, `RECIPE_INGREDIENTS_MAX` (50),
    `SAVED_MEAL_ITEMS_MAX` (30), `PORTIONS_MAX` (20), `PORTION_LABEL_MAX` (100), `NAME_MAX` (200), `NOTE_MAX` (2,000),
    `MAX_RECORD_BYTES` (40,960), `UpcShardFile`, `DATA_ATTRIBUTIONS`, `normalizeText`;
  - `@castiron/core/sync`: `canonicalByteLength`, `stamp`;
  - `apps/web/src/db/index.ts` (B4a's `foodCache` helpers, catalog manifest/status, reads/writes) and B5a's
    `features/nutrition/`.

## Deliverables
All paths under `apps/web/src/` unless stated.

1. **Routes** (`features/nutrition/routes.tsx`, additive to B5a's tree; FD-3, FD-5–FD-7, PL-6, ARCHITECTURE §3.3):
   - `/food/$day/scan` (`?section=<uuid>`, `screens/food.md` Route 4): invalid `$day` renders not-found; full-screen
     (`100dvh`, bottom tab bar hidden per `ia.md` §1.1) below `1024 px`, and a `560 px` `ModalDialog` over `/food/$day`
     on desktop (returning focus to the `[Scan]` trigger on close).
   - `/food/library` redirects (`replace: true`) to `/food/library/foods`.
   - `/food/library/foods[/$id]` (`screens/food.md` Route 5), `/food/library/recipes[/$id]` (Route 6),
     `/food/library/meals[/$id]` (Route 7), with `?q=&archived=1`: `$id === 'new'` opens the creator, a live UUID opens
     its editor, and an unknown or tombstoned UUID renders not-found.

2. **Barcode decode worker & GTIN normalization** (`workers/barcode.worker.ts`, `features/nutrition/scan/client.ts`,
   `packages/core/src/nutrition/barcode.ts`; FD-3, ARCH §3.1, §11.3, §12, §19 #8):
   - Import `wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'` (hashed and precached by Workbox's `wasm` glob)
     and call `prepareZXingModule({ overrides: { locateFile: (p, prefix) => (p.endsWith('.wasm') ? wasmUrl : prefix + p) } })`
     from `zxing-wasm/reader` so no CDN request violates CSP. Expose a `comlink` worker API accepting a transferred
     `ImageBitmap` (with an `ImageData` fallback for jsdom tests), reading `ImageData`, calling
     `readBarcodes(imageData, { formats: ['EAN13', 'UPCA', 'UPCE', 'EAN8', 'ITF14'], tryHarder: true, maxNumberOfSymbols: 1 })`,
     and closing `bitmap.close()` in `finally`.
   - In `packages/core/src/nutrition/barcode.ts` (exported from `nutrition/index.ts`), build on B2's `gtin.ts`:
     - Map zxing formats: `EAN13 → 'ean_13'`, `UPCA → 'upc_a'`, `UPCE → 'upc_e'`, `EAN8 → 'ean_8'`, `ITF14 → 'gtin_14'`,
       then call `normalizeGtin(rawText, mappedFormat)`.
     - Without `format` (manual entry or custom-food barcode field): strip non-digits, reject empty/all-zero strings;
       for **8-digit** codes starting with `0` or `1`, try `expandUpcE(digits)` (padded to 14 digits) **before**
       `normalizeGtin(digits, 'ean_8')` so ambiguous US UPC-E codes match B2's shards; for **11-digit** codes (UPC-A
       missing check digit), recover via `computeGtinCheckDigit(digits)` → `'00' + digits + check`; for 12/13/14-digit
       codes, call `normalizeGtin(digits)`.
     - Export `isRestrictedCirculationGtin(gtin14)`: returns `true` for B2's dropped GS1 prefixes
       `/^(?:00[245]|02[0-9])/` (UPC-A NS 2 random-weight, NS 4 in-store, NS 5 coupons; EAN-13 `20–29` variable-measure)
       plus RCN-8 `/^000000[02]/` and coupon `/^09[89]/` (`Decision (drafter):` include RCN-8 and `98–99` coupons next
       to B2's prefixes so store stickers and coupons get the dedicated message below).

3. **Scanner camera UI & lifecycle** (`features/nutrition/scan/`, `screens/food.md` Route 4, FD-3, ADR-0001 §4,
   `data-and-libs.md` §4):
   - Request `{ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }`
     on `<video playsInline autoPlay muted>`. Apply `{ advanced: [{ focusMode: 'continuous' }] }` in `try/catch` only
     when `track.getCapabilities?.().focusMode` includes `'continuous'`; show `"Hold 15–20 cm away"` for iPhone Pro
     macro distance (note real-iPhone focus and standalone permission persistence as unverified until K5).
   - Gate `[🔦 Torch]` `ToggleButton` (`44×44 px`, `aria-label="Toggle flashlight"`) on `capabilities.torch === true`;
     apply `{ advanced: [{ torch }] }` alone, never combined with zoom. Enumerate `videoinput` devices after permission
     for `[↻ Camera]` (iPhone, ≥ 2 cameras) and camera `Select` (desktop).
   - Crop frames to the centered horizontal reticle (~70% × 35%) at 10–15 fps with at most one worker call in flight.
   - Stop all `MediaStreamTrack`s on unmount, close, scan hit, and `visibilitychange → hidden`; show `"Resume camera"`
     on return if tracks ended. When camera access is denied or missing, show D1's calm explanation and focus the manual
     barcode field (`inputMode="numeric"`). Invalid check digits show `"That barcode's digits don't match — check the
     number and try again."`

4. **Three-tier lookup & Open Food Facts product fetch** (`features/nutrition/scan/lookup.ts`, `features/nutrition/off/`,
   FD-3, FD-4, ADR-0006 §§3 and 5, ARCH §8.2, §11.3, §13, K4):
   - **Tier 1 — Local (< 300 ms, offline):** check live non-archived `customFoods` via `barcode` index (`gtin14`) →
     `Custom`; else `foodCache` by `gtin` via B4a's helper (touching `lastUsedAt`) → stored provenance.
   - **Restricted-circulation short-circuit:** after a Tier 1 miss, if `isRestrictedCirculationGtin(gtin14)` is `true`,
     skip Tiers 2–3 and show calm copy (`Decision (drafter)`): `"Store or variable-weight barcode — in-store deli,
     produce, and coupon codes aren't shared across databases. Create a custom food for your store, or search by name."`
     with **`Create custom food`** (prefills `barcode` for non-coupon codes) and **`Search foods`**.
   - **Tier 2 — Static USDA Branded UPC shards:** fetch `${upc.baseUrl}${shardKey(gtin14)}.json` from B4a's manifest.
     All 1,000 shards exist in production (and fixtures ship 3 under `shardCount: 1000`), so HTTP `404` is a **clean
     miss**, never an error; proceed to Tier 3. Parse `200` JSON with `UpcShardFile`; on `items[gtin14]` hit, map to
     `upc:${gtin14}` (`source: 'usdaBranded'`), build household/serving portion, run `foodLabelPlausibility`, write to
     `foodCache`, and open B5a's Serving Selector Sheet (noting `"Discontinued product — check the package label"` when
     `discontinued` is `true`).
   - **Tier 3 — Open Food Facts (`settings.privacy.offLookups`, K4):**
     - **Consent:** never request `openfoodfacts.org` unless `offLookups === 'allow'` or the user picks **`Look up
       once`** / **`Always allow`** (writes `offLookups: 'allow'`) in D1's consent `ModalDialog` (`screens/food.md`
       Route 4 #2, including **`Create custom food`** with zero network). When `'deny'`, skip silently to Not Found with
       a link to `/settings/privacy`.
     - **Fetch & K4:** `GET https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,brands,nutriments,serving_size,serving_quantity,nutrition_data_per`
       as a CORS-simple request (no custom `User-Agent` header; 8 s `AbortSignal.timeout`; never load OFF images).
       Record the live K4 check in `docs/notes/B5b.md`.
     - **Mapping:** Zod-validate; resolve per-100 g/ml `energyKcal` (`energy-kcal_100g`, else `energy-kj_100g / 4.184`,
       else `4P + 4C + 9F` **only** when protein, carbs and fat are all finite `≥ 0`); convert g-based OFF minerals/sodium
       (`sodium_100g` or `salt_100g * 0.4`) to `mg` after checking `*_unit`; keep optional `polyolsG`; omit unreported
       nutrients (never `0`); drop items without usable `energyKcal`; clamp text via `normalizeText`. Cache in
       `foodCache` (`off:<digits>`) and show `DATA_ATTRIBUTIONS`'s ODbL line (`"Product data from Open Food Facts,
       available under the Open Database License (ODbL)"`).
   - Follow `screens/food.md` Route 4 #4 and #6 for not-found and offline states, politely announce `"Found <name>"`,
     and move focus to the Serving Sheet heading.

5. **Validation badges & `"Fix → save as my food"`** (FD-4, NU-2, `screens/food.md` Routes 2–4, ARCH §4.9,
   `content.md` §1):
   - Flag `checkLabel = true` on Tier 2 and Tier 3 foods when `foodLabelPlausibility` flags them **or** `energyKcal >
     902` per 100 g (`Decision (drafter):` catches ×100 container-scaled upstream errors). Persist
     `diaryEntries.flags.checkLabel` when logged (`flags.estimated` stays as chosen by the user).
   - In B5a's Serving Selector Sheet and Diary Entry Edit Sheet, show `Banner` (`variant="warning"`, `role="status"`):
     `"Check the label — calories and macros don't quite match"` + **`Fix → save as my food`**, which opens
     `/food/library/foods/new` prefilled via router state. `Decision (drafter):` when opened from an existing
     `diaryEntries` row, saving writes the new `customFoods` record and updates that entry's `g:nutrition` snapshot and
     `flags` (`foodKey: 'custom:<id>'`, `source: 'custom'`, `flags.checkLabel: false`) in one `putMany` with Undo.

6. **Branded name search on Open Food Facts** (`features/nutrition/off/search.ts`, FD-9, `screens/food.md` Route 3 #1,
   ADR-0006 §3, ARCH §8.2 and §13, `content.md` §4.2):
   - Explicit submit button at the bottom of `/food/$day/add?tab=search`: **`Search Open Food Facts for '<q>'`** (never
     as-you-type). Uses Deliverable 4's consent gate, enforces a client throttle of **≤ 1 request per 6,000 ms**, calls
     `https://search.openfoodfacts.org/search?q=…&page_size=20&fields=…`, badges `checkLabel` items, shows the ODbL
     attribution footer, announces the result count via polite live region (`"<n> Open Food Facts matches"`), uses
     `content.md` §1/§4.2 offline and failure copy, and caches selected/logged items in `foodCache`.

7. **Custom foods library & editor** (`features/nutrition/library/foods/`, FD-5, WB-1, WB-2, `screens/food.md` Route 5,
   ARCH §4.7–4.9, `content.md` §§2.1, 3.3, 4.2):
   - Writes `customFoods` (`name`, `brand`, `barcode`, `per`, `portions`, `category`, `notes`, `archived`, plus optional
     `gPerMl`). Toggle **`Per serving (label)`** (default: normalizes entered serving to `per: { amount: 100, unit:
     'g'|'ml', nutrients }` and saves `portions[0]` as default, up to `PORTIONS_MAX` = 20 unique labels) vs **`Per 100 g
     / 100 ml`**. Every numeric input uses `parseDecimal` / `decimalSeparatorFor(locale)` and pre-fills with
     `useGrouping: false`, wired to `FieldError` via `aria-describedby`.
   - Optional **Density (`g/ml`)** field (`gPerMl: number > 0 | null`): enables `ml` / `fl oz` servings on `g`-basis
     custom foods (and `g` / `oz` on `ml`-basis foods) in B5a's serving picker (`Decision (drafter):` persist `gPerMl`
     on `customFoods` when set and add a pure cross-unit helper in `packages/core/src/nutrition/` if B5a didn't).
   - `customFoods.category` defaults to `''`; `barcode` validates via Deliverable 2 with an inline `[Scan]` trigger and
     duplicate-barcode notice. Blank optional nutrients stay absent; require energy or ≥ 1 macro (`4P + 4C + 9F`
     labelled `"Calculated from macros"`). In **Numbers-light (WB-2, `content.md` §3.3)**, hide the energy input and
     previews and derive `energyKcal` from macros. Archive (`archived: true`) with Undo; `ReadOnlyGuard` (`content.md`
     §4.2) wraps `v > known` records.

8. **Recipes with cooked weight** (`features/nutrition/library/recipes/`, FD-6, WB-1, WB-2, `screens/food.md` Route 6,
   ARCH §4.1, §4.7–4.9, `content.md` §§2.1, 3.3, 4.2):
   - Writes `recipes` (`name`, `servings > 0`, `cookedWeightG: number > 0 | null`, `ingredients: SnapshotItem[]`,
     `notes`, `archived`). Ingredients reorder with accessible Move up / Move down buttons (never drag-only) and add via
     B5a's search & Serving Selector (excluding `meal:*` and self `recipe:<id>`), with D1's banner `"Editing updates
     future logs only — past diary entries stay unchanged."`
   - Live preview via core `recipeTotals` (energy hidden in WB-2, `content.md` §3.3). Logging snapshot: when
     `cookedWeightG !== null`, use `per: { amount: 100, unit: 'g', nutrients: per100CookedGrams }` and `portions: [{
     label: '1 serving', amount: cookedWeightG / servings }]` so both servings (`unit: 'portion'`) and grams (`g`/`oz`)
     resolve offline via `resolveQuantity`; otherwise `per: { amount: 1, unit: 'serving', nutrients: perServing }`.
   - **Size guards (`RECIPE_INGREDIENTS_MAX = 50`, `MAX_RECORD_BYTES = 40,960`):** `food.md`'s "100" is outdated —
     enforce **50** ingredients and check `canonicalByteLength` of the stamped candidate before every growing edit and
     Save. Disable and show `"A recipe holds up to 50 ingredients. Split larger dishes into sub-recipes."` or `"This
     recipe is over the 40 KB sync limit. Shorten the notes or split it into two sub-recipes."` Never fail `put` on
     size.

9. **Saved meals library, editor & 1-tap logging** (`features/nutrition/library/meals/`, FD-7, NU-8, WB-1, WB-2,
   `screens/food.md` Route 7, ARCH §4.1, §4.7–4.9, `content.md` §§2.1, 3.3, 4.2):
   - Writes `savedMeals` (`name`, `sectionHint: Uuid | null`, `items: SnapshotItem[]` with Move up / Move down reorder,
     `archived`).
   - **Size guards (`SAVED_MEAL_ITEMS_MAX = 30`, `MAX_RECORD_BYTES = 40,960`):** `food.md`'s "50" is outdated — enforce
     **30** items and `canonicalByteLength <= 40,960` before every growing edit and Save, disabling with `"A saved meal
     holds up to 30 items."` or `"This saved meal is over the 40 KB sync limit. Split it into two smaller meals."`
   - **1-tap logging (`[Log meal now]` and `+` on `meal:<id>`):** writes individual `diaryEntries` (`day`, `loggedAt`,
     `sectionId`, `group: { id: crypto.randomUUID(), label: meal.name }`, `flags`) in one `putMany` with one Undo and a
     polite announcement (`"Logged <meal.name>"`). `ReadOnlyGuard` (`v > known`) keeps `[Log meal now]` active if items
     parse.

10. **Library shell, B5a hooks & contributions** (`features/nutrition/library/`, `index.ts`, PL-6, TD-2):
    - Shared `Foods | Recipes | Meals` `Tabs` (`SplitPane` on desktop, list → editor on iPhone).
    - Contribute `Scan barcode` quick action (`to: '/food/<today>/scan'`, TD-2) and command-palette entries; wire B5a's
      `[Scan]`, `[Create custom food]` / `[+ New]`, FD-9 footer, FD-4 fix button, FD-7 `meal:<id>` log, and ensure
      `workers/search.worker.ts` skips `archived: true` items and updates incrementally on `foodCache` changes.

## Tests
Everything in `_feature-common.md`, plus:
- **Unit (Vitest):** `barcode.ts` zxing format map, 8-digit `0`/`1` UPC-E preference (`07342646` → `00073420000066`),
  11-digit recovery (`07203671581` → `00072036715814`), check-digit/zero rejection, `isRestrictedCirculationGtin`; OFF
  mapper (`sodium_100g` g → mg, 3-macro fallback rule, absent unknowns), `> 902 kcal` + `foodLabelPlausibility` flag,
  6 s throttle; label → per-100 math, `gPerMl` conversions, cooked-weight recipe snapshots, and 50-item / 30-item /
  40,960-byte guards.
- **Integration (Vitest + `fake-indexeddb` + Testing Library):** Tier 1 > Tier 2 > Tier 3 lookup order; `foodCache`
  offline hit (0 `fetch`es); Tier 2 `404` clean miss; restricted-circulation calm card (0 `fetch`es); `offLookups`
  `'ask'`/`'deny'` privacy enforcement; `"Fix → save as my food"` atomic entry update + Undo; WB-2 Numbers-light zero
  energy leakage across scan, OFF and library editors.
- **E2E (Playwright at `390×844` and `1440×900`, Chromium + both WebKit projects):** `FD-3` shard hit, 404 → consent
  dialog → prefilled custom food (0 OFF requests before consent), and consented OFF hit cached offline; `FD-4` check
  label → fix as custom food; `FD-5` custom food with `gPerMl` logged in `ml` + archive Undo; `FD-6` cooked-weight
  recipe logged in `g`, edited without changing past diary totals, + 50-item guard; `FD-7` 1-tap saved meal log + Undo;
  `FD-9` explicit OFF name search with ODbL attribution; **axe** clean in light/dark on `/food/$day/scan` and all three
  `/food/library/*` editors, keyboard paths, and `320 px` reflow.

## Allowed paths
- `apps/web/src/features/nutrition/**` (owns `scan/`, `library/`, `off/`; additive hooks in B5a's `routes.tsx`,
  `index.ts`, add-food/diary triggers, Serving Selector Sheet and Entry Edit Sheet).
- `apps/web/src/workers/barcode.worker.ts` (+ test) and additive `archived`/`foodCache` handling in
  `apps/web/src/workers/search.worker.ts` (+ test).
- New files in `packages/core/src/nutrition/` with tests, and their export lines in
  `packages/core/src/nutrition/index.ts`.
- `e2e/nutrition-*.spec.ts` (new files) and `e2e/fixtures/nutrition/**`.
- The shared files listed in `docs/task-specs/_feature-common.md` — follow `docs/task-specs/_feature-common.md` in full.
