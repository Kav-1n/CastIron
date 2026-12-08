VERDICT: FIX NEEDED

# B5b-1 Review — Barcode scan, Open Food Facts lookup and name search

- **Branch / commit reviewed:** `Kav1n/b5b1-scan` at `a3ffa1d` (base `b594681`, `git diff b594681...HEAD`, 48 files, +6,670 / −14 lines).
- **Reviewer:** Independent review (Gemini 4 Neon, High).
- **Date:** 2026-12-07.

## Verification runs (full CI skipped by coordinator ruling)

The full `npm run ci` gate was **skipped by coordinator ruling** (8 runs queued in `heavy.sh`, ~2 h wait; the author's gate on `4ce70dc` ran the same app code, and the coordinator runs full CI on the merged result). The following checks were run outside the queue at `a3ffa1d` with `E2E_PORT=4958`:

| Check | Result |
|---|---|
| `npm run format:check` | Pass |
| `npm run lint:changed` | Pass |
| `npm run typecheck` | Pass |
| Vitest (11 B5b-1 unit/component files + `AddFoodPage.test.tsx`) | **12 files, 148 passed** (0 failed) |
| `npm run build` + `npm run check:bundle` | Pass: **185.30 KB gzip** of 200.00 KB (14.70 KB headroom; +1.21 KB over integration `184.09 KB`, under the +1.5 KB cap) |
| `e2e/nutrition-scan.spec.ts` (`desktop-chromium`, `--workers=1`) | **15 passed** (43.5 s) |
| `e2e/nutrition-scan-camera.spec.ts` (`desktop-chromium`, `--workers=1`, after deleting `$TMPDIR/castiron-b5b1-fake-camera/ean13.y4m`) | **1 passed** (3.1 s; `.y4m` regenerated, 1,382,461 bytes) |
| `e2e/nutrition-off.spec.ts` (`desktop-chromium`, `--workers=1`) | **7 passed** (27.5 s) |
| `e2e/nutrition-scan.spec.ts` (`iphone-webkit`, `nice -n 10 --workers=1`) | **14 passed, 1 skipped** (1.1 m; Chromium-only shot test skipped) |
| `e2e/nutrition-scan-camera.spec.ts` (`iphone-webkit`, `nice -n 10 --workers=1`) | **1 skipped** (Chromium-only fake camera) |
| Live Open Food Facts API shape check (`curl`, 3 requests total) | **1 blocker found** (`search.openfoodfacts.org` returns `brands: string[]`, rejected by `OffProduct`) |
| Reviewer Playwright probes (temp dir, `desktop-chromium`, Focus 1–12 + edge cases) | Proved guard failure, offline manifest bug, `OffSearch` retry UI bug, `OffSearch` chunk crash, plus confirmed keyboard/focus/nested-Esc, 320 px reflow, mobile axe, reverse/double throttle, Tier 1 store-code custom food, Numbers-light, `Fix` prefill state, offline `foodCache` hit (< 300 ms + `lastUsedAt`), `returnTo` round trip, `de-DE`/`kJ`/discontinued |

---

## Issues (most severe first)

### 1. [blocker] Live Open Food Facts name search drops every branded hit (`brands` is `string[]`, not `string`)
- **Where:** `apps/web/src/features/nutrition/off/schema.ts:13`, `apps/web/src/features/nutrition/off/api.ts:146-150`, `apps/web/src/features/nutrition/off/map.ts:78-82`, `e2e/fixtures/nutrition/off/search-oats.json:6,23`
- **What is wrong:** `OffProduct` validates `brands` as `z.string().nullish()`. Against the live `search.openfoodfacts.org/search` API (Search-a-licious), `brands` is returned as a JSON array of taxonomy tags (e.g. `["xx:happy-happy"]`, `["xx:Nordic"]`, `["xx:Mooville"]`), whereas `world.openfoodfacts.org/api/v2/product/<code>.json` returns a comma-separated string (`"Ferrero, Nutella"`). Because `searchOffProducts` skips every hit where `OffProduct.safeParse(hit)` fails (`api.ts:147-148`), **every branded hit returned by live `search.openfoodfacts.org` is silently dropped**, breaking FD-9 in production.
- **Evidence:** Live `curl -A "Castiron review (shape check)"` against `https://search.openfoodfacts.org/search?q=oats&page_size=2&fields=code,product_name,brands,nutriments,serving_size,serving_quantity,nutrition_data_per` and `q=milk&page_size=5` returned `brands: ["xx:happy-happy"]`, `["xx:Nordic"]`, `["xx:Chef Kim"]`, `["xx:dollar-general"]`, `["xx:Mooville"]` (5 of 5 branded hits had `brands` as `string[]`). Passing the two live `oats` hits through `OffProduct.safeParse` in Node failed both with:
  ```json
  [{ "expected": "string", "code": "invalid_type", "path": ["brands"], "message": "Invalid input: expected string, received array" }]
  ```
  The composed fixture `e2e/fixtures/nutrition/off/search-oats.json` used string `"brands": "Example Bakery"` and therefore masked the mismatch.
- **Suggested fix:**
  1. In `off/schema.ts` and `off/map.ts` (`OffProductData`), accept `brands: z.union([z.string(), z.array(z.string())]).nullish()`.
  2. In `firstBrand()` (`off/map.ts:78-82`), when given an array, pick the first non-empty string, strip any leading two-letter taxonomy prefix (`/^[a-z]{2}:/i`, e.g. `xx:Nordic` → `Nordic`), and clean/clamp it.
  3. Update `e2e/fixtures/nutrition/off/search-oats.json` to use the live `brands: ["xx:…"]` array shape and add unit tests in `map.test.ts` and `api.test.ts` covering both the product string shape and the search array shape.

### 2. [major] `mapOffProduct` ignores `nutrition_data_per: "100ml"`, mapping liquid foods as grams (`100 g`)
- **Where:** `apps/web/src/features/nutrition/off/map.ts:175-176`
- **What is wrong:** `OFF_FIELDS` explicitly requests `nutrition_data_per` (`api.ts:17`) and `OffProduct` validates it (`schema.ts:17`), but `mapOffProduct` never reads `product.nutrition_data_per` — it sets `basis` solely from `LIQUID_RE.test(servingText)`. Any liquid product with `nutrition_data_per: "100ml"` and no `serving_size` (or a household serving like `"1 glass"`) is mapped with `basis: 'g'`.
- **Evidence:** In the author's own fixture `e2e/fixtures/nutrition/off/search-oats.json:21-31` (`"Oat drink, barista"`, `"nutrition_data_per": "100ml"`, no `serving_size`), `mapOffProduct` returned `basis: 'g'`. This is directly visible in `.shots/B5b-1/off-search-results-1440x900-desktop-chromium.png` (bottom right: `Oat drink, barista · 100 g · 59 kcal`) and our probe P5 (`Log 100 grams Oat drink, barista to Snacks`).
- **Suggested fix:** Set `basis` to `'ml'` when `product.nutrition_data_per?.trim().toLowerCase() === '100ml' || LIQUID_RE.test(servingText)` (otherwise `'g'`), and add a unit test in `map.test.ts` for `nutrition_data_per: '100ml'` with no `serving_size`.

### 3. [major] Offline scan when `/data/manifest.json` cannot be fetched opens the Open Food Facts consent dialog instead of the offline card
- **Where:** `apps/web/src/features/nutrition/scan/lookup.ts:153-182`
- **What is wrong:** `upcBaseUrl` catches all fetch exceptions (including network `TypeError` when offline before precache or with service workers unavailable) and returns `null`. `lookupShard` then returns `'miss'` instead of `'offline'`. `runLookup` falls through to Tier 3 and, under the default `offLookups: 'ask'`, pops up `"Look up on Open Food Facts?"` while offline (or shows `"Open Food Facts lookups are off"` under `'deny'`), rather than Route 4 #6's `"You're offline — couldn't check remote databases. Create a custom food instead?"`.
- **Evidence:** Reviewer probe P8 aborted `/data/manifest.json` with default `offLookups: 'ask'` and scanned `3017620422003`; output: `OFFLINE_MANIFEST_BUG: {"consentShown":true,"cardText":null}`.
- **Suggested fix:** Distinguish a fetch network error (`TypeError`) in `upcBaseUrl` (return `'offline'`) from a non-OK/malformed manifest (`null` → `'miss'`), so `lookupShard` returns `'offline'` when offline. Optionally fall back to `meta.catalog?.release` (`/data/upc/${release}/`) so previously cached UPC shards still resolve offline if the manifest fetch fails. Add a unit test in `lookup.test.ts` where `/data/manifest.json` rejects with `TypeError` under `offGate: 'ask'`.

### 4. [major] `OffSearchChunk` has no local `ErrorBoundary`, so a failed lazy chunk load crashes the entire Add Food page
- **Where:** `apps/web/src/features/nutrition/add/AddFoodPage.tsx:368-371`
- **What is wrong:** `<OffSearchChunk>` (a `retryableLazy` import of `../off/OffSearch`) is wrapped only in `<Suspense fallback={null}>`, with no local error boundary. If loading the `OffSearch` chunk fails (e.g., offline before precache or transient network failure), the error bubbles up to `DiaryErrorBoundary` and tears down the entire Add Food screen — breaking offline local food search. (`docs/notes/B5b-1.md:65-66` states it uses `retryableLazy` "which is why the failed chunk shows `Try again`", but there is no boundary around `OffSearchChunk` to catch it or render `Try again`.)
- **Evidence:** Reviewer probe M2 aborted `**/assets/OffSearch-*.js` and typed `oats` into `Search foods`. After `CHUNK_FAILURE_GRACE_MS` (1.5 s), `OFF_CHUNK_FAIL: {"searchboxStillVisible":false}` — the entire Add Food pane was replaced by the diary error state.
- **Suggested fix:** Wrap `<OffSearchChunk>` in a small local error boundary inside `SearchTab` (or a tiny helper in `off/`) that keeps local search visible and renders a calm offline/failure message with a `Try again` button that retries the chunk. Add a test covering a failed `OffSearchChunk` load and recovery.

### 5. [minor] `OffSearch` keeps the stale failure card and an enabled `Try again` button visible while retrying, and duplicates the offline message
- **Where:** `apps/web/src/features/nutrition/off/OffSearch.tsx:174-205, 235-257`
- **What is wrong:** `start()` does not clear `outcome`. When a user clicks `Try again` after a 503 failure (especially inside the 6 s throttle window), `"Searching again in a moment"` renders above the still-visible `"Couldn't reach Open Food Facts…"` block with an enabled `Try again` button. Separately, if a request fails with `TypeError` (`shown.kind === 'offline'`) while `!online`, both line 235 and line 245 render `OFF_SEARCH_OFFLINE` at the same time.
- **Evidence:** Reviewer probe M1 returned 503, then clicked `Try again` within the 6 s window: `RETRY_DURING_WAIT: {"waitingVisible":true,"failedStillVisible":true,"retryStillEnabled":true}`.
- **Suggested fix:** Clear `outcome` (or suppress `shown`) when `searching` is true, disable `Try again` while `searching`, and collapse the two offline checks into one (`!online || shown?.kind === 'offline'`).

### 6. [minor] `off/map.ts` duplicates core conversion constant and reimplements `normalizeText` / schema constants
- **Where:** `apps/web/src/features/nutrition/off/map.ts:38-44, 70-75, 89`
- **What is wrong:** `map.ts` defines an inline `const KCAL_PER_KJ = 4.184` (note the inverted name: 4.184 is kJ per kcal) and computes `kj / KCAL_PER_KJ` instead of calling `kjToKcal` from `@castiron/core/units` (`_feature-common.md` Pitfalls: "unit conversions from `@castiron/core/units`; never a second aggregation or an inline conversion constant"). It also reimplements `normalizeText` and duplicates `NAME_MAX = 200` and `PORTION_LABEL_MAX = 100` rather than importing them from `@castiron/core/schema` (`B5b-1.md:159`, focus item 8). Because `off/map.ts` is lazy, importing from core adds 0 bytes to the initial route.
- **Suggested fix:** Import `kjToKcal` from `@castiron/core/units` and `normalizeText`, `NAME_MAX`, `PORTION_LABEL_MAX` from `@castiron/core/schema`.

### 7. [minor] Camera-denied state leaves an empty black viewfinder box; `'notProduct'` card includes `Scan again` without documenting or testing the difference
- **Where:** `apps/web/src/features/nutrition/scan/ScanPage.tsx:410-456`; `apps/web/src/features/nutrition/scan/cards.tsx:141-150`
- **What is wrong:**
  1. When `camera.status === 'denied'`, `ScanPage` renders a large blank dark `<video>` container (`min-h-[240px] flex-1` / `lg:aspect-[4/3]`) with `"Camera access is off…"` below it, rather than replacing the viewfinder with the explanation as `docs/design/screens/food.md` Route 4 #5 specifies (unlike `unavailable` and `paused`, which render their card inside the viewfinder container). Visible in `.shots/B5b-1/scanner-390x844-desktop-chromium.png` and `scanner-1440x900-desktop-chromium.png`. (Also `lg:aspect-[4/3]` vs `food.md`'s 16:9 desktop viewfinder.)
  2. `B5b-1.md:130-131` and focus item 6 say `'notProduct'` offers **`Search foods` only** (no `Create custom food`). `cards.tsx:146` renders `actions={[again, search]}` (`Scan again` + `Search foods`). Keeping `Scan again` is sensible for the copy `"Scan the barcode on the package, or search by name"`, so either note it as a small design deviation or remove `again`; either way, add an assertion in `ScanPage.test.tsx` and `nutrition-scan.spec.ts:185` proving `Create custom food` is not shown.
- **Suggested fix:** Render the `camera.status === 'denied'` explanation inside (or in place of) the viewfinder container so no dead black box appears, and add a test asserting `'notProduct'` omits `Create custom food`.

### 8. [minor] E2E test gaps: wrong role for mobile tab bar, missing `unstubbed` assertions, and undocumented `MODAL_AXE` on phone
- **Where:** `e2e/nutrition-scan.spec.ts:31, 63, 70, 262-302`, `e2e/nutrition-off.spec.ts:55, 98-127, 155-165`, `e2e/nutrition-scan-camera.spec.ts:96`
- **What is wrong:**
  1. `e2e/nutrition-scan.spec.ts:273` asserts `expect(page.getByRole('tablist')).toHaveCount(0)` to prove the mobile tab bar is hidden, but `MobileTabBar` (`apps/web/src/app/Shell.tsx:303`) is `<nav aria-label="Bottom navigation">` (`role="navigation"`), not `role="tablist"`. That assertion would pass even if the tab bar were visible. (Probe P2 confirmed `getByRole('navigation', { name: 'Bottom navigation' })` IS absent on `/food/$day/scan`.)
  2. Several tests (`nutrition-off.spec.ts:98, 114, 155`; `nutrition-scan.spec.ts:262, 283`) omit `expect(off.unstubbed).toEqual([])`. In `nutrition-off.spec.ts:155`, which sits inside the `allowedConsoleErrors: [/openfoodfacts\.org/]` describe block, an unstubbed OFF request would neither trip the console guard nor fail an `unstubbed` assertion.
  3. `MODAL_AXE` (`disableRules: ['landmark-one-main', 'page-has-heading-one']`) lacks the justification comment required by `_feature-common.md:181` at all three spec sites, and `nutrition-scan.spec.ts:63, 70, 294` applies it on phone (`390×844`) even when no modal dialog is open (Probe P2 confirmed phone scanner & result pass axe with no disabled rules).
- **Suggested fix:** Check `page.getByRole('navigation', { name: 'Bottom navigation' })` at `nutrition-scan.spec.ts:273`; assert `expect(off.unstubbed).toEqual([])` in every OFF-stubbed test (or check it in an `afterEach`); add a brief comment explaining React Aria's portal `aria-hidden` on `MODAL_AXE` and run full axe without `MODAL_AXE` on mobile non-modal views.

### 9. [nit] `SCAN_UNAVAILABLE_TITLE` hardcodes `<h2>` instead of `headingLevel`
- **Where:** `apps/web/src/features/nutrition/scan/ScanPage.tsx:427`
- **What is wrong:** On desktop (`ModalDialog` title is `<h2>`), `"Scanner unavailable"` renders `<h2>` rather than `headingLevel` (`<h3>`), unlike `ResultSheet` and `LookupCard`.
- **Suggested fix:** Render `headingLevel === 2 ? 'h2' : 'h3'`.

### 10. [nit] Copy housekeeping and explicit `?tab=search` on `Search foods`
- **Where:** `apps/web/src/features/nutrition/scan/copy.ts:53`, `apps/web/src/features/nutrition/off/consent.ts:12`, `apps/web/src/features/nutrition/scan/ScanPage.tsx:304`
- **What is wrong:** `OFF_LOOKING_TEXT` (`copy.ts:53`) is exported and listed in `docs/notes/B5b-1.md:163`, but never rendered anywhere. Conversely, `OFF_SETTING_FAILED_MESSAGE` lives in `off/consent.ts:12` instead of `scan/copy.ts` and is omitted from `docs/notes/B5b-1.md` `"Copy for content.md"`. Also `searchFoods` (`ScanPage.tsx:304`) navigates to `/food/${day}/add` without `?tab=search` (`B5b-1.md:129`; currently harmless because `tab` defaults to `'search'`).
- **Suggested fix:** Move `OFF_SETTING_FAILED_MESSAGE` to `scan/copy.ts` (and list it in the note), remove or use `OFF_LOOKING_TEXT`, and pass `tab=search` in `searchFoods`.

### 11. [nit] `Try again` after a `"Look up once"` failure re-opens the consent dialog
- **Where:** `apps/web/src/features/nutrition/scan/ScanPage.tsx:307-310`, `apps/web/src/features/nutrition/off/OffSearch.tsx:253`
- **What is wrong:** When `offLookups === 'ask'` and the user picks **Look up once**, if the request fails (503) and the user clicks **Try again**, both `ScanPage.retry()` and `OffSearch`'s `Try again` re-run `offGate('ask')` and prompt for consent a second time. (Acceptable if "Look up once" is intentionally per-attempt, otherwise mildly repetitive.)

### 12. [nit] Stale path comment in `e2e/fixtures/nutrition/ean13-y4m.ts:10`
- **Where:** `e2e/fixtures/nutrition/ean13-y4m.ts:10`
- **What is wrong:** The doc comment still mentions `test-results/`, whereas `e2e/nutrition-scan-camera.spec.ts:28` writes the `.y4m` to `join(tmpdir(), 'castiron-b5b1-fake-camera', 'ean13.y4m')`.

---

## Deliverables check

| # | Deliverable | Status | Evidence |
|---|---|---|---|
| 1 | Scan route (`/food/$day/scan`, plain parser, mobile full-screen / desktop 560 px modal, `returnTo` round trip & `safeReturnTo`) | **Done** | `routes.tsx:122-145`, `ScanPage.tsx:79-84, 215-228, 532-578`, `routes.test.ts:62-95`, `ScanPage.test.tsx:359-437`, Probe P1/P2/P7 |
| 2 | Barcode decode worker (`zxing-wasm`), `barcode.ts` helpers, `scanCodeClass`, `shouldCheckLabel` | **Done** | `workers/barcode.worker.ts`, `scan/client.ts`, `packages/core/src/nutrition/barcode.ts`, `barcode.test.ts` (20 tests), `barcode.worker.test.ts` (8 tests) |
| 3 | Scanner camera UI & lifecycle | **Partly done** (minor #7) | `scan/useCamera.ts`, `ScanPage.tsx:326-456`, `camera.test.ts` (12 tests); denied camera leaves empty viewfinder box |
| 4 | Three-tier lookup & Open Food Facts product fetch | **Partly done** (major #2, #3; minor #6) | `scan/lookup.ts`, `off/api.ts`, `off/map.ts`, `off/consent.ts`, `scan/cards.tsx`; `nutrition_data_per: "100ml"` ignored; offline manifest failure opens consent dialog |
| 5 | `checkLabel` flag & seam to B5b-2 (`Fix → save as my food` + `prefillCustomFood`) | **Done** | `scan/ResultSheet.tsx:69-86, 111`, `scan/CheckLabelBanner.tsx`, `scan/prefill.ts`, `AddFoodPage.tsx:149-185`, Probe P5 |
| 6 | Branded name search on Open Food Facts, shared 6 s throttle & `Scan barcode` quick action | **Partly done** (blocker #1, major #4, minor #5) | `off/OffSearch.tsx`, `off/limiter.ts`, `scan/contributions.ts`, `features/nutrition/index.ts:50`; live OFF search hits dropped due to `brands: string[]`; missing error boundary on `OffSearchChunk` |
| Tests | Unit, integration, E2E, fake camera, no live OFF host | **Partly done** (minor #8) | 12 Vitest files (148 tests) + 3 Playwright specs pass; `tablist` role bug, missing `unstubbed` checks, missing `MODAL_AXE` comment |

### Review of author's note proposals, declared differences, and console-guard allowance
- **`ui/` candidates / core proposals / design deviations:** Author listed none. Agree no new `ui/` or core proposals are needed (except documenting `'notProduct'`'s `Scan again` button if kept).
- **Declared differences ("Spec versus code"):**
  - `todayDay()` instead of `today()`: **Fine** (`lib/dates.ts` exports `todayDay`, matching `index.ts:46`).
  - `off/OffSearch.tsx` lazy component instead of `off/search.ts`: **Good design**, once wrapped in a local error boundary (Issue #4).
  - Extra helper files (`scan/focusBack.ts`, `scan/eagerCopy.ts`, `off/consent.ts`, `off/extra.ts`): **Justified and clean** (`eagerCopy.ts` keeps scanner copy out of the initial bundle; `extra.ts` is type-only).
  - Composed OFF fixtures (not recorded): **Caused Issue #1** (`search-oats.json` used `brands: string` instead of live `brands: string[]`). Updating `search-oats.json` to the live shape fixes this.
  - `.y4m` in `<tmp>/castiron-b5b1-fake-camera/ean13.y4m` instead of `test-results/fixtures/`: **Justified** (Playwright clears `test-results/` after worker module load). Verified deletion + regeneration cleanly, and `git ls-files` has zero `.y4m` or B5b-1 binaries.
- **Console-guard allowance:** `allowedConsoleErrors: [/openfoodfacts\.org/]` in `e2e/nutrition-scan.spec.ts:352` ("Open Food Facts failures") and `e2e/nutrition-off.spec.ts:134` ("failures and the shared throttle") is **appropriately narrow** (host-scoped, describe-scoped, with clear reason comments), provided every test inside those blocks asserts `expect(off.unstubbed).toEqual([])` (Issue #8).

---

## Checked and fine

- **Focus 1 (Keyboard & layout):** Keyboard-only path from `tab=search` → `[Scan]` → manual field → Enter → serving picker works without a mouse; desktop dialog is ≤ 560 px and returns focus to `[Scan]` on both `Escape` and `✕`; pressing `Escape` on the nested desktop `ConsentDialog` closes only `ConsentDialog` (revealing the Not Found card) without dismissing the scanner; shortcuts (`?`, `g t`) do not fire while typing in `Barcode number`; mobile (`390×844` and `320×568`) is full-screen with no bottom navigation (`Shell.tsx:77`), 44×44 px targets (`Close` 44×44, `Look up` 105×44), zero horizontal overflow at 320 px across scanner, consent, card, and serving picker, and passes axe cleanly without `MODAL_AXE`. Invalid `$day` (`/food/not-a-day/scan`) renders Page not found.
- **Focus 2 (No live OFF host):** Both OFF hosts are stubbed via `context.route` in `e2e/fixtures/nutrition/off.ts` with 404, 503, junk JSON, and `route.abort('failed')`. Removing the search stub in a temp-dir copy of the spec caused the test to fail immediately on both `unstubbed` and the console guard.
- **Focus 3 (Consent & fetch privacy):** Under `offLookups: 'ask'`, 0 requests fire before a choice and 0 after **Create custom food**; **Look up once** makes no `put('settings', ...)` write; **Always allow** writes `offLookups: 'allow'` once; under `'deny'`, 0 requests fire and the silent Not Found card links to `/settings/privacy`. Name search uses the same gate. Requests use `method: 'GET'`, `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `cache: 'no-store'`, 8 s `AbortSignal.timeout`, no custom headers/`User-Agent`, exact `OFF_FIELDS` list, `code = gtin14.slice(1)` for leading `0`, and zero image fields/loads.
- **Focus 4 (Shared 6,000 ms throttle):** Product and search share `getOffLimiter()` (`OFF_MIN_INTERVAL_MS = 6000`). Verified with `page.clock` in both directions: product (0 s) → search (1 s) waits and fires at 6 s; search (0 s) → product (1 s) waits with `"Searching again in a moment"` and fires at 6 s; two searches in one window (`milk` at 1 s, `yogurt` at 2 s) abort/supersede `milk` and fire only `yogurt` at 6 s (`["oats", "yogurt"]`), while product lookups are never superseded (`limiter.test.ts:71-79`).
- **Focus 5 (`scanCodeClass` & manual entry):** Calls B2's `restrictedCirculationClass` directly with no copied prefix list. RCN-8 is `'storeItem'` only when `format === 'ean_8'`; `00012306` is UPC-E and `null`; `009…` is `null`; `/^09[89]/` is `'notProduct'`. Manual entry converts `07342646` → `00073420000066`, `07203671581` → `00072036715814`, rejects empty and all-zero input, and shows `"That barcode's digits don't match — check the number and try again."` on bad check digits.
- **Focus 6 (Calm cards):** Store, variable-measure, and coupon codes make 0 fetches (no shard, no OFF) and show no consent dialog; `'variableMeasure'` omits `barcode` from **Create custom food** while `'storeItem'` keeps it; a live non-archived custom food with a store code wins in Tier 1 (`Custom` pill, 0 fetches), while an archived one is skipped (Probe P4).
- **Focus 7 (`checkLabel`):** `shouldCheckLabel` is false at 950 kcal/100 g and 1,425/100 ml, true at 951 and 1,426, delegates to `foodLabelPlausibility` (`validate.ts` has zero diff), and leaves ~900 kcal/100 g oils unflagged while flagging ×100-scaled errors. Logged Tier 2/3 items persist `flags.checkLabel`; the warning `Banner` stays visible in Numbers-light; **Fix → save as my food** sets `?barcode=`, encoded `returnTo`, and `history.state.prefillCustomFood` (Probe P5).
- **Focus 8 (OFF nutrient mapping):** `off/map.ts` never reads `*_unit` or `*_value` (verified by grep); kJ fallback, 4P+4C+9F 3-macro fallback, missing-macro drop, `sodium_100g: 0.4` with `sodium_unit: "mg"` → 400 mg, `salt_100g: 1` → 400 mg, `potassium_100g: 0.35` → 350 mg, `polyolsG` preserved, unreported nutrients omitted (never `0`), junk JSON shows failure copy (Probe P6), and the ODbL attribution line displays on product and search results.
- **Focus 9 (Tiers & offline):** Live non-archived custom foods win; `foodCache` hit touches `lastUsedAt` and resolved in 120 ms (< 300 ms) offline with 0 fetches across UPC-A (`036000291452`) and EAN-13 (`0036000291452`) of one product (Probe P6); shard 404 moves to Tier 3; `discontinued` shows `"Discontinued product — check the package label"` (Probe M3); a hit announces `"Found <name>, <brand>"` politely and focuses the serving picker heading.
- **Focus 10 (Camera lifecycle):** `prepareZXingModule` rejection caches once (`BarcodeDecoder.init`), shows `"Scanner unavailable"` with manual input focused, and never retries in a loop; tracks stop on close, unmount, hit (`nutrition-scan-camera.spec.ts`), and `visibilitychange → hidden` with `"Resume camera"` on return (`camera.test.ts`); at most one worker decode in flight (`client.ts:141-153`); `bitmap.close()` in `finally` (`barcode.worker.ts:124`); torch gated on `capabilities.torch === true` and applied alone (`useCamera.ts:221`); `focusMode: 'continuous'` gated on `capabilities.focusMode?.includes('continuous')`.
- **Focus 11 (Fake camera fixture):** Deleting `$TMPDIR/castiron-b5b1-fake-camera/ean13.y4m` and rerunning `e2e/nutrition-scan-camera.spec.ts` regenerated it cleanly before Chromium launched and passed in 3.1 s; launch order is recorded in `docs/notes/B5b-1.md:75-83`; `git ls-files` lists no `.y4m` or B5b-1 binaries.
- **Focus 12 (`returnTo` round trip & validation):** Tested exact B5b-2 round trip (`/food/library/foods/new?fixEntryId=<uuid>&returnTo=%2Ffood%2F<day>&barcode=00073420000066` + `07203671581`) → landed on `/food/library/foods/new?fixEntryId=<uuid>&returnTo=%2Ffood%2F<day>&barcode=00072036715814` (Probe P7); 512-char `/food/…` returns while 513-char and all invalid forms (`//evil.example`, `https://evil.example`, `/food/\evil`, space, newline) are ignored via B5a's `safeReturnTo` / `parseScanFoodSearch` with no second `decodeURIComponent`; all link builders use `encodeURIComponent`.
- **Focus 13 & scope:** Only allowed paths and shared files touched (`index.ts` adds only `scanQuickAction`; `routes.tsx` and `AddFoodPage.tsx` edits are additive and listed in the note; `tab=mine`, `ServingPicker`, `EntryEditSheet`, `search.worker.ts`, `validate.ts`, `package.json`, `vitest.config.ts` untouched). No `dexie`, direct `zod`, or `@/ui` barrel imports; no hard-coded colours or unguarded animations; no scanner/OFF/zxing code leaked into initial route chunks (`185.30 KB` gzip, +1.21 KB).
- **Correctness, wellbeing & F1 pitfalls checked:** Numbers-light hides all energy figures and units across scan results, `OffSearch` results, and `aria-label`s (Probe P5); `de-DE` locale decimal comma (`1,5`) and `kJ` unit format accurately (Probe M3); WB-1 copy is calm with zero forbidden words; `logEntries` writes in one `putMany` with 8 s Undo; busy buttons that navigate/close use `isDisabled` (K33); plain search param parser returns every owned key (`routes.tsx:128-131`, `ScanPage.tsx:571`).

---

## Unverified

- **Full `npm run ci` gate:** Skipped on this review by coordinator ruling (to be run on the merged result).
- **Real-iPhone checks (K4, K5):** iOS Safari camera permission persistence in standalone mode, continuous autofocus / 15–20 cm macro distance, `OffscreenCanvas` inside an iOS dedicated worker, live Open Food Facts CORS from iPhone Safari, and VoiceOver announcements require a real iPhone.

---

## Re-review 1

VERDICT: PASS

- **Branch / commit re-reviewed:** `Kav1n/b5b1-scan` at `cb7fd60` (fix round 1 commits `3f93f8f`, `f712ae2`, `ba1ef3a`, `c939213`, `1524539`, `c5064e4`, `6d549b7`, `cb7fd60`; `git diff ce27d0a..cb7fd60`, 22 files changed, +870 / −107 lines).
- **Merge check:** `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` exited `0` (`5dda916c8ce1aeccc0c64dd65e213ac0110e0f66`) — zero conflicts with integration (which now includes B7c and B6a).
- **Reviewer:** Independent re-review (Gemini 4 Neon, High).
- **Date:** 2026-12-08.
- **Outcome:** All **12 of 12** issues from Review 1 are **FIXED** and verified by unit tests, E2E specs, fresh bundle check, live OFF shape checks, and independent Playwright probes against the production build. **0 blockers, 0 major, 0 minor, 3 non-blocking nits.**

### Issue-by-issue verification

| # | Original issue | Status | Evidence |
|---|---|---|---|
| 1 | [blocker] Live OFF search `brands` is `string[]`, dropping every branded hit | **FIXED** | `off/schema.ts:14` accepts `z.union([z.string(), z.array(z.string())]).nullish()`; `off/map.ts:21, 77-94` (`firstBrand`) handles comma-separated strings and tag arrays, skips empty/prefix-only entries, strips `/^[a-z]{2,3}(?:-[a-z]{2,4})?:/i` without altering capitalisation. `e2e/fixtures/nutrition/off/search-oats.json:6, 23, 36` uses array tags; product fixtures keep strings. Tests: `map.test.ts:124-140`, `api.test.ts:170-214`, `nutrition-off.spec.ts:86-87`. **Independent probes:** Live `curl` (2 requests, > 10 s apart, `Castiron dev (re-review shape check)`) confirmed all 7 `OFF_FIELDS` on both endpoints match `OffProduct` and `docs/notes/B5b-1.md:113-128`. Playwright Probe R1 verified `["xx:Nordic"]`, `["en:Example Bakery", "fr:Other"]`, and `["", "  ", "xx:", "en-gb:Empty First Co"]` all kept and stripped cleanly (`Nordic`, `Example Bakery`, `Empty First Co`), while garbage `brands: 12345` was rejected by `OffProduct.safeParse` without hiding valid hits. |
| 2 | [major] `mapOffProduct` ignored `nutrition_data_per: "100ml"` | **FIXED** | `off/map.ts:186-193` (`basisOf`) maps `'100ml'` → `'ml'`, `'100g'` → `'g'`, falling back to `LIQUID_RE` only when missing or other (e.g. `'serving'`). Tests: `map.test.ts:142-180`, `nutrition-off.spec.ts:89-91`. **Independent probes (R1/R2):** `Oat drink, barista` (`100ml`, no `serving_size`) rendered `100 ml · 59 kcal` (`.shots/B5b-1-rr/off-search-ml-1440x900.png`); `Empty First Drink` (`100ml`, `1 glass` / `200`) mapped to `ml` basis (`serving · 90 kcal`); `Cola classic` (`100g`, `1 portion (330 ml)` / `330`) stayed `g` (see product-decision note below). |
| 3 | [major] Offline `/data/manifest.json` opened OFF consent dialog | **FIXED** | `scan/lookup.ts:153-200` (`readManifest`, `storedUpcBaseUrl`, `upcBaseUrl`) distinguishes fetch `TypeError` (`NO_CONNECTION` → `'offline'`) from non-OK/malformed/foreign manifests (`null` → `'miss'`), clears `baseUrlPromise = null` on any failure so failed reads are never remembered, and falls back to `meta.catalog?.release` matching `/^[\w.-]+$/` (`/data/upc/${release}/`). Tests: `lookup.test.ts:231-306`, `nutrition-scan.spec.ts:253-275`. **Independent probe (R3):** Real browser `context.route('**/data/manifest.json', route => route.abort('failed'))` under default `offLookups: 'ask'` showed `"You're offline"`, 0 consent dialogs, 0 OFF requests (`.shots/B5b-1-rr/offline-manifest-1440x900.png`); unrouting and clicking `Try again` recovered immediately to the consent dialog; with `meta.catalog.release` (`2026-10-29`) stored, aborting `/data/manifest.json` still resolved USDA shard 956 (`Cookies N' Cream Deluxe Ice Cream`). |
| 4 | [major] `OffSearchChunk` had no local `ErrorBoundary`, crashing Add Food | **FIXED** | `off/OffSearchBoundary.tsx:1-48` wraps `<Suspense fallback={null}><OffSearchChunk ... /></Suspense>` in `add/AddFoodPage.tsx:46, 373-377`. `retryableLazy` (`lazyChunk.ts:76-104`) swaps in a fresh `React.lazy` on failure so `Try again` genuinely re-imports. Test: `add/AddFoodPage.offChunk.test.tsx:1-133`; `docs/notes/B5b-1.md:65-68` updated. **Independent probe (R4):** Aborting `**/assets/OffSearch-*.js` against the production build kept local `Search results` and `Search foods` intact and rendered `off-search-unavailable` + `Try again` (`.shots/B5b-1-rr/off-chunk-fallback-1440x900.png`); unblocking and clicking `Try again` genuinely loaded the chunk, rendered `"Search Open Food Facts for 'oats'"`, and opened the consent dialog on click. |
| 5 | [minor] `OffSearch` kept stale failure card / enabled `Try again` while retrying, and duplicated offline line | **FIXED** | `off/OffSearch.tsx:227-230, 238, 244-261` hides `shown` while `searching`, disables both the main search button and `Try again` while searching, and collapses the two offline checks into one `offlineShown = !online || shown?.kind === 'offline'`. Tests: `OffSearch.test.tsx:259-324`. **Independent probe (R5):** 503 followed by `Try again` inside the 6 s throttle window showed `"Searching again in a moment"`, 0 failure cards, 0 `Try again` buttons, and a disabled search button before resolving cleanly. |
| 6 | [minor] `off/map.ts` duplicated `KCAL_PER_KJ`, `normalizeText`, `NAME_MAX`, `PORTION_LABEL_MAX` | **FIXED** | `off/map.ts:13-14, 71, 89, 101, 173, 197` imports `kjToKcal` from `@castiron/core/units` and `NAME_MAX`, `normalizeText`, `PORTION_LABEL_MAX` from `@castiron/core/schema`. Grep confirmed no eager module imports `off/map.ts`, `off/schema.ts`, or `zod`; fresh build bundle is unchanged at `185.30 KB` gzip. |
| 7 | [minor] Camera-denied empty box, desktop ratio, and `'notProduct'` card | **FIXED** | `scan/ScanPage.tsx:361-362, 419, 444-450` places `SCAN_CAMERA_OFF_TEXT` inside the viewfinder container (matching `unavailable` and `paused`) and uses 16:9 (`lg:aspect-video`) on desktop. `scan/cards.tsx:141-150` keeps `Scan again` + `Search foods` with no `Create custom food`, recorded as a design difference in `docs/notes/B5b-1.md:246`. Tests: `ScanPage.test.tsx:369-375, 389-402`, `nutrition-scan.spec.ts:219-221`. **Independent probe (R6):** Confirmed `SCAN_CAMERA_OFF_TEXT` inside the viewfinder at 390×844 and 1440×900 (`.shots/B5b-1-rr/camera-denied-*.png`) and desktop viewfinder dimensions `518 × 291.375` (ratio `1.778` = 16:9). |
| 8 | [minor] E2E gaps (`tablist`, `unstubbed`, `MODAL_AXE`) | **FIXED** | `nutrition-scan.spec.ts:331` asserts `getByRole('navigation', { name: 'Bottom navigation' })` count 0. `stubOff` + `test.afterEach` asserts `unstubbed` is `[]` in every test of `nutrition-scan.spec.ts:49-61` and `nutrition-off.spec.ts:34-43` (including inside both `allowedConsoleErrors` describes), and `nutrition-scan-camera.spec.ts:108`. `MODAL_AXE` has justification comments at all 3 sites (`nutrition-scan.spec.ts:34-38`, `nutrition-off.spec.ts:26-30`, `nutrition-scan-camera.spec.ts:96-97`). `expectScannerAxeClean` (`nutrition-scan.spec.ts:41-45`) runs full axe with no disabled rules on non-modal phone views. |
| 9 | [nit] `SCAN_UNAVAILABLE_TITLE` hardcoded `<h2>` | **FIXED** | `scan/ScanPage.tsx:330-331, 436` renders `headingLevel === 2 ? 'h2' : 'h3'` (`<h2>` on phone, `<h3>` on desktop). Test: `ScanPage.test.tsx:377-387`. |
| 10 | [nit] Copy housekeeping and `?tab=search` on `Search foods` | **FIXED** | `OFF_LOOKING_TEXT` removed (0 occurrences in code); `OFF_SETTING_FAILED_MESSAGE` moved to `scan/copy.ts:60` (imported at `off/consent.ts:9`) and listed with `OFF_SEARCH_UNAVAILABLE_TEXT` in `docs/notes/B5b-1.md:188-189`; `searchFoods` (`scan/ScanPage.tsx:303-308`) sets `tab=search`. Test: `ScanPage.test.tsx:397-401`. |
| 11 | [nit] One-time consent covering retries of same lookup | **FIXED** | `scan/ScanPage.tsx:124, 293, 314-315, 323` and `off/OffSearch.tsx:167, 223-226, 309` remember the `Look up once` code/query in a ref so `Try again` skips re-asking for that same lookup, while a new code/query or `Scan again` asks again. Tests: `ScanPage.test.tsx:404-422`, `OffSearch.test.tsx:326-348`. **Independent probes (R5/R6):** Verified both flows end to end in Chromium. |
| 12 | [nit] Stale `test-results/` path comment in `ean13-y4m.ts:10` | **FIXED** | `e2e/fixtures/nutrition/ean13-y4m.ts:10-11` now names `tmpdir()/castiron-b5b1-fake-camera/ean13.y4m`. |

### Assessment of specific re-review questions

- **Issue 2 follow-up — liquids labelled `nutrition_data_per: "100g"` with an `ml` serving (e.g. live cola / oat drink):**
  In Probe R2 we stubbed `Cola classic` with `nutrition_data_per: "100g"`, `serving_size: "1 portion (330 ml)"`, `serving_quantity: 330`, `energy-kcal_100g: 42`, `carbohydrates_100g: 10.6`, opened its Serving Picker (`.shots/B5b-1-rr/cola-100g-ml-serving-1440x900.png`), and logged it. The picker offered units `["g", "oz", "serving", "1 portion (330 ml)"]` and defaulted to `1 serving` → **`139 kcal · P 0 g · C 35 g · F 0 g`**, logging to the diary as `Cola classic · serving · 139 kcal` — numerically right for a 330 ml can and clearly labelled. Switching away from `serving` offers `g`/`oz` rather than `ml` (since `basis` is `'g'` and `gPerMl` is `null`), which is faithful to what OFF actually declares (`*_100g` per 100 g). Overriding `"100g"` to `"ml"` from the serving text would silently miscalculate denser liquids (syrups, oils, condensed milk). **Assessment: not a bug in B5b-1** — a product decision for the coordinator (recommended: keep trusting `nutrition_data_per`).
- **`e2e/nutrition-off.spec.ts:125` and `:182` on `iphone-webkit`:**
  Both passed on our `iphone-webkit` run (`--workers=2`, `nice -n 10`: `:125` in `6.7 s`, `:182` in `2.9 s`). Reading both tests shows **no missing `await` and no fixed wait**, so the author's CI failures were primarily shared-server load timeouts — **however**, there is a mild load-sensitive layout-shift window plus tighter timeouts (recorded as Nit 1 below): `openSearch(page, 'oats')` (`:45-49`) does not wait for the local search results (`Search results` list) to replace `<LoadingSkeleton lines={3} />` above the OFF button before `:132` and `:187` click `"Search Open Food Facts for 'oats'"`. Under heavy WebKit load when the search worker lags behind the 4.8 KB `OffSearch` chunk, local results arriving mid-tap can shift the button downward during React Aria's press handling. Also `:133-136` uses the default 10 s expect timeout (vs `20_000` at `:117` and `:188`), and the second `describe` (`:157`, containing `:182`) omits `test.setTimeout(90_000)`.
- **Scope and `add/AddFoodPage.offChunk.test.tsx`:**
  All 51 changed files against `Kav1n/feat-fitness-nutrition-app` stay strictly within B5b-1's Allowed paths and documented additive seams (`AddFoodPage.tsx` adds 3 lines for `<OffSearchBoundary>`, `routes.tsx`, `index.ts`, `packages/core/src/nutrition/barcode*` + `index.ts`, `workers/barcode.worker*`, `e2e/nutrition-scan*`, `e2e/nutrition-off*`, `e2e/fixtures/nutrition/**`, `docs/notes/B5b-1*`). Nothing in `ui/`, `app/`, `lib/`, `db/`, `sync/`, `sw.ts`, `package.json`, lockfile, or root configs was touched. Placing the boundary integration test in **`apps/web/src/features/nutrition/add/AddFoodPage.offChunk.test.tsx` is reasonable**: it tests the real `AddFoodPage` + `OffSearchChunk` + `OffSearchBoundary` integration using a top-level `vi.mock('../off/OffSearch', ...)` without touching B5a's shared `AddFoodPage.test.tsx` (avoiding merge conflicts with parallel B5b-2/B5c) and mirrors `db/catalogStatus.chunk.test.ts`.
- **Visual check (`.shots/B5b-1-rr/`):**
  All captured screenshots were inspected and match the design system tokens and `docs/design/screens/food.md`:
  - `.shots/B5b-1-rr/camera-denied-390x844.png`: Full-screen mobile scanner; camera-denied copy centered inside the sunken viewfinder container; manual barcode input focused below with visible focus ring and primary `Look up` button (matches `food.md` Route 4 #5).
  - `.shots/B5b-1-rr/camera-denied-1440x900.png`: Centered 560 px desktop `ModalDialog` with 16:9 viewfinder containing the camera-denied copy and focused manual field underneath (matches `food.md` Route 4 desktop & #5).
  - `.shots/B5b-1-rr/off-search-ml-1440x900.png`: Add Food split pane showing local results above, explicit OFF button, stripped brands (`Nordic`, `Example Bakery`), and `Oat drink, barista · 100 ml · 59 kcal` (matches `food.md` Route 3 #1).
  - `.shots/B5b-1-rr/offline-manifest-1440x900.png`: Raised calm `NoticeCard` with Route 4 #6 offline copy (`Create custom food`, `Try again`, `Scan again`), no consent dialog.
  - `.shots/B5b-1-rr/off-chunk-fallback-1440x900.png`: Local search box (`oats`) and all 3 local USDA results intact above the calm `OFF_SEARCH_UNAVAILABLE_TEXT` status line and `Try again` button.
  - `.shots/B5b-1-rr/cola-100g-ml-serving-1440x900.png`: Serving picker for `100g` + `1 portion (330 ml)` cola showing `1 serving` → `139 kcal · P 0 g · C 35 g · F 0 g` with ODbL attribution.

### New issues (non-blocking)

1. **[nit] `e2e/nutrition-off.spec.ts:125-139, 157-192` — load-sensitive layout-shift window and tighter timeouts on `iphone-webkit`:**
   - **What:** `openSearch(page, 'oats')` returns before the local search results replace `<LoadingSkeleton lines={3} />` above the OFF button, which can shift the button mid-tap under heavy WebKit load; `:133-136` also relies on the 10 s default expect timeout and the second `describe` (`:157`) omits `test.setTimeout(90_000)`.
   - **Exact fix:** In `openSearch(page, q)` (when `q !== ''`), wait for local search to settle (`await expect(page.getByRole('list', { name: 'Search results' }).or(page.getByText(/No local matches/))).toBeVisible({ timeout: 20_000 });`), pass `{ timeout: 20_000 }` on `:133-135`, and add `test.beforeEach(() => { test.setTimeout(90_000); });` to the `:157` `describe` block.
2. **[nit] `apps/web/src/features/nutrition/scan/lookup.ts:171` — manifest `baseUrl` guard allows protocol-relative `'//…/'`:**
   - **What:** `typeof base === 'string' && base.startsWith('/') && base.endsWith('/')` accepts `'//evil.example/'` if a same-origin manifest were ever tampered with.
   - **Exact fix:** Change line 171 to `return typeof base === 'string' && base.startsWith('/') && !base.startsWith('//') && base.endsWith('/') ? base : null;`.
3. **[nit] `docs/notes/B5b-1.md:136` — stale `Design deviations: none.` line:**
   - **What:** Line 136 still says `Design deviations: none.`, while line 246 (Fix round 1 table) records keeping `Scan again` on the `notProduct` card as a design difference from `food.md`.
   - **Exact fix:** Update line 136 to cross-reference the recorded `notProduct` `Scan again` difference on line 246.

### Verification runs (re-review 1)

Full `npm run ci` was **skipped by coordinator rulings (2026-12-07 22:55 and 23:50)**: the author's full queued CI ran on the same app code (`6d549b7`, passing format, lint, typecheck, Vitest coverage `95.51%` lines, `test:scripts` 13/13, and `check:bundle` `185.30 KB`), `package.json`/lockfile are unchanged, and the coordinator runs full CI on the merged result as the pre-merge gate. All targeted checks below ran outside the queue at `cb7fd60` with `E2E_PORT=4959`:

| Check | Result |
|---|---|
| `npm run data:ensure` | Pass (`apps/web/public/data/manifest.json` present) |
| `npm run format:check` | Pass |
| `npm run lint:changed` | Pass |
| `npm run typecheck` | Pass |
| `npx vitest run apps/web/src/features/nutrition/scan apps/web/src/features/nutrition/off apps/web/src/features/nutrition/add` | **11 files, 146 passed** (0 failed, 12.88 s) |
| `rm -rf apps/web/dist && npm run build && npm run check:bundle` | **Pass:** `TOTAL raw 537.87 KB \| gzip 185.30 KB` — `PASS: Within 200 KB gzip budget (14.70 KB headroom).` (+1.21 KB over integration `184.09 KB`; +0.00 KB vs `a3ffa1d`) |
| `e2e/nutrition-off.spec.ts` (`desktop-chromium`, `--workers=1`) | **7 passed** (36.9 s) |
| `e2e/nutrition-scan.spec.ts` (`desktop-chromium`, `--workers=1`) | **16 passed** (1.1 m) |
| `e2e/nutrition-scan-camera.spec.ts` (`desktop-chromium`, `--workers=1`) | **1 passed** (6.0 s) |
| `e2e/nutrition-scan.spec.ts` (`iphone-webkit`, `nice -n 10`, 2 workers) | **15 passed, 1 skipped** (39.1 s; Chromium-only shot test skipped) |
| `e2e/nutrition-off.spec.ts` (`iphone-webkit`, `nice -n 10`, 2 workers) | **7 passed** (30.9 s; `:125` 6.7 s, `:182` 2.9 s — 0 failures) |
| Live OFF API shape check (`curl`, 2 requests, > 10 s apart) | Confirmed live `brands` array (search), `brands` string (product), and all 7 `OFF_FIELDS` shapes |
| Independent Playwright probes R1–R6 (`/tmp/b5b1-rr-probes/`, `desktop-chromium`, `--workers=1`) | **5 passed** (28.9 s) + 6 screenshots in `.shots/B5b-1-rr/` |

