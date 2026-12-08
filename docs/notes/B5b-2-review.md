VERDICT: FIX NEEDED

# B5b-2 Review — Food library (custom foods, recipes, saved meals, Check-the-label fix)

- **Reviewer:** Gemini 4 Neon (High) (independent; author: `claude-sonnet-5-5-high`)
- **Branch / HEAD:** `Kav1n/b5b2-library` at `612d241` (diff `5afbc45...612d241`, 52 files changed; 0 files in `packages/core`)
- **Base:** `5afbc45` (branch cut at `bebb9a5`, merged integration twice: `d3699b7`, `cc5aaef`)
- **Summary counts:** **0 blocker, 3 major, 4 minor, 1 nit**

---

## Verification & gate results

**Why full CI was skipped (coordinator ruling, 2026-12-07 22:55):** `git diff --stat 6336bb9..612d241` confirms `612d241` edits only `docs/notes/B5b-2.md` (+22/−1 lines). The author's final gate ran on `6336bb9`, which has identical app and test code to HEAD `612d241`. Per the server ruling, I ran the targeted gate outside `heavy.sh` (Node `v26.14.0`, `E2E_PORT=4962`, Vitest `--maxWorkers=2`, Playwright `--workers=2` / `--workers=1` for WebKit) plus dedicated Playwright review probes in `/tmp/b5b2-review/`.

| Check | Command | Result |
|---|---|---|
| Lint (changed) | `npm run lint:changed` (51 changed files) | **PASS** (exit 0, 0 warnings) |
| Typecheck | `npm run typecheck` (all workspaces + root + `e2e`) | **PASS** (exit 0) |
| Data fixtures | `npm run data:ensure` | **PASS** (`manifest.json` present) |
| Unit & component tests | `npx vitest run apps/web/src/features/nutrition apps/web/src/workers/search.worker.test.ts --maxWorkers=2` | **PASS** — **33 files, 380 passed** (32.35 s) |
| Production build | `npm run build` | **PASS** (precache 159 entries, 2386.70 KiB) |
| Bundle check | `npm run check:bundle` | **PASS** — **186.28 KB gzip** (**13.72 KB headroom** under 200 KB; matches author's Final gate `13.72 KB` and within the coordinator-approved +2.18 KB allowance vs `5afbc45`'s 15.91 KB headroom, ±0.01 KB rounding). Grep of initial chunks confirms `saveFoodFixingEntry`, `fitsRecord`, `validateFood`, `LIBRARY_COPY` are absent from initial chunks. |
| Library E2E (stories) | `npx playwright test e2e/nutrition-library.spec.ts --project=desktop-chromium --workers=2` | **PASS** — **10 passed** (29.5 s) |
| Library E2E (layout/axe/WB-2/320px) | `npx playwright test e2e/nutrition-library-layout.spec.ts --project=desktop-chromium --workers=2` | **PASS** — **11 passed** (34.1 s) |
| Cross-check: `nutrition-add` (WebKit) | `nice -n 10 npx playwright test e2e/nutrition-add.spec.ts --project=desktop-webkit --workers=1` | **PASS** — **2 passed** (11.4 s, including `:55 [FD-8]` in 4.5 s) |
| Cross-check: `shell` (Chromium) | `npx playwright test e2e/shell.spec.ts --project=desktop-chromium --workers=2` | **PASS** — **17 passed** (22.9 s, including `:133`, `:178`, and Command Palette keyboard reachability across all 6 new library commands) |
| Review probes | `/tmp/b5b2-review/b5b2-review-probe{,2,3}.spec.ts` on `desktop-chromium` | Exercised all 13 focus items; reproduced Issues 1, 3, 4, 5, 6 below |

### Assessment of the author's 4 WebKit failures
- **`e2e/nutrition-add.spec.ts:55 [FD-8]` (desktop-webkit):** Passed in 4.5 s when rerun alone (`desktop-webkit`, `--workers=1`). Code inspection of `apps/web/src/features/nutrition/add/MultiAddPanel.tsx:186, 212-225` confirms `Create food` renders only when `line.text === line.resolvedText && line.snapshot === null`. When `:55` fills `'100 g spinach'` into Line 2, `line.text !== line.resolvedText` unmounts `Create food` before `Tab` is pressed, so B5b-2 cannot cause `:55` to fail (K24 load timeout).
- **`e2e/shell.spec.ts:178` (iphone-webkit) and `:133` (both WebKit):** B5b-2 adds 6 static `scope: 'global'` commands with no keyboard shortcuts (`library/contributions.ts:7-23`). None matches `:178`'s `'Go to Settings'` query, and `shell.spec.ts` passed 17/17 on `desktop-chromium`. Not caused by B5b-2 (K24 / K24-shell).

---

## Numbered issues

### 1. [major] Inline `[Scan]` on an existing custom food loses the food's ID and redirects to `/food/library/foods/new`

- **File:** `apps/web/src/features/nutrition/library/foods/FoodEditor.tsx:45, 96-114, 157-165`
- **What is wrong:** `FoodEditor.tsx` hardcodes `DRAFT_KEY = '/food/library/foods/new'` (line 45) and builds `onScan`'s return URL with `libraryHref('foods', 'new', own)` (lines 161, 163), even when the user is editing an existing custom food (`/food/library/foods/<uuid>`, `stored !== null`). Furthermore, `FoodForm`'s `useState` initializer runs `if (stored) return draftFromFood(stored, ctx);` (line 97) before `recallDraft(...)` and `useEffect` only drops the draft when `stored === null` (line 113). Pressing `[Scan]` while editing an existing food therefore sends the scanner `returnTo=/food/library/foods/new`, turning an edit into a new-food creation (creating a duplicate food on Save instead of updating the existing record), and even if returned to `/<uuid>`, unsaved edits and the scanned `?barcode=` would be ignored. This breaks Deliverable 2 (`B5b-2.md:71-77`: `returnTo` is the current form URL; draft keyed by route path; restore draft then apply `?barcode=`).
- **Evidence:** Playwright probe P2 opened an existing seeded custom food at `/food/library/foods/358c4efa-ba74-42e0-8eed-b63f7a7c9de6` and clicked `Scan a barcode`:
  ```text
  PROBE P2 SCAN EXISTING FOOD: {
    foodId: '358c4efa-ba74-42e0-8eed-b63f7a7c9de6',
    returnTo3: '/food/library/foods/new'
  }
  ```
- **Suggested fix:** Derive `const routeId = stored?.id ?? 'new';` and `const draftKey = \`/food/library/foods/${routeId}\`;`. In `onScan`, remember under `draftKey` and build `back` with `libraryHref('foods', routeId, own)` (keeping `q` / `archived` for existing foods or `fixEntryId` / `returnTo` for `new`). In the `useState` initializer, check `recallDraft(draftKey)` first (applying `search.barcode` on return) before falling back to `stored ? draftFromFood(stored, ctx) : ...`, and drop `draftKey` in `useEffect`, `submit`, and `cancel`. Add a component test covering `[Scan]` on both `new` and an existing custom food.

### 2. [major] Editor sticky header crushes the `h2` title to 2 characters (`"Ne / w.."`) at 320 px reflow

- **File:** `apps/web/src/features/nutrition/library/EditorShell.tsx:31-47`
- **What is wrong:** On mobile, the sticky header puts `< Back`, the `h2` title (`break-words line-clamp-2`), and the primary action (`Save recipe` / `Save`) in a single non-wrapping flex row (`flex items-center gap-2`). At 320 px viewport width (WCAG 1.4.10 Reflow / 200% zoom), `< Back` and `Save recipe` take up nearly the whole row, crushing `"New recipe"` into `"Ne / w.."` (~2 characters wide), `"New custom food"` into `"New / custo..."`, and `"New saved meal"` into `"New / saved..."`.
- **Evidence:** Directly visible in the author's own screenshots:
  - `.shots/B5b-2/reflow-new-recipes-320x640-desktop-chromium.png` — title reads `"Ne"` / `"w.."`
  - `.shots/B5b-2/reflow-new-foods-320x640-desktop-chromium.png` — title reads `"New"` / `"custo..."`
  - `.shots/B5b-2/reflow-new-meals-320x640-desktop-chromium.png` — title reads `"New"` / `"saved..."`
- **Suggested fix:** Make the header `flex-wrap` below `sm` (or `< 400 px`) so `< Back` and `Save` sit on row 1 (`justify-between`) and the `h2` wraps onto a full-width row below (`max-[380px]:order-3 max-[380px]:basis-full`), or render `< Back` as a compact 44×44 `IconButton` on narrow screens so the title is always readable in full.

### 3. [major] Recipe 40 KB size guard probes hardcoded `servings: 1, cookedWeightG: null` (letting a >40,960 B recipe fail `put`) and `ItemsSection` suppresses the 40 KB copy when at the item cap

- **File:** `apps/web/src/features/nutrition/library/recipes/RecipeEditor.tsx:83-94`; `apps/web/src/features/nutrition/library/ItemsSection.tsx:112-116`
- **What is wrong:** Two defects undermine Deliverable 3's size guard (`B5b-2.md:114-117`: check `canonicalByteLength` of the stamped candidate before every growing edit and Save; never fail `put` on size):
  1. `RecipeEditor.tsx:88-89` passes hardcoded `servings: 1` (1 byte) and `cookedWeightG: null` (4 bytes) to `fitsRecord` instead of the parsed values from the draft (e.g., `servings: 12.5` is 4 bytes and `cookedWeightG: 1250.5` is 6 bytes, adding 5 bytes to the stamped record). Near the 40,960-byte boundary, `fits` returns `true`, `Save recipe` stays enabled, and submitting throws `RecordTooLargeError` in `put` (failing with `"Couldn't save. Try again."`).
  2. When a recipe has 50 ingredients (valid) and notes push it over 40,960 bytes — or a saved meal has 30 items and exceeds 40 KB — `Save` is disabled (`!fits`), but `ItemsSection.tsx:114` renders `{full ? fullText : tooLargeText}`, hiding the 40 KB message completely. The user sees only `"A recipe holds up to 50 ingredients..."` and gets no explanation for why `Save` is disabled.
- **Evidence:** Reproduced both in Playwright probe P8:
  - Seeded `edgeRecipe` at 40,957 bytes (`servings: 1, cookedWeightG: null`), typed `Servings = 12.5` and `Final cooked weight = 1250.5` (40,962 bytes):
    ```text
    PROBE P8 EDGE 40963 BYTES SAVE ENABLED (BUG CHECK): true
    PROBE P8 EDGE 40963 BYTES: PUT FAILED WITH RecordTooLargeError!
    ```
  - Seeded `fiftyRecipe` (50 ingredients, 39,290 bytes) and filled `Notes` with 2,000 `'z'` characters (~41,290 bytes): `Save recipe` became disabled, while:
    ```text
    PROBE P8 50-ING AND >40KB: {
      fiftyLimitText: 'A recipe holds up to 50 ingredients. Split larger dishes into sub-recipes.',
      has40kbCopy: 0
    }
    ```
- **Suggested fix:** In `RecipeEditor.tsx`, pass the parsed `servings` and `cookedWeightG` (falling back to `1` / `null` only when unparseable) into `fitsRecord` (and also verify `result.fields` when valid). Always display `LIBRARY_COPY.recipeTooLarge` / `LIBRARY_COPY.mealTooLarge` whenever `!fits` (e.g., in an alert paragraph above the actions like `FoodEditor.tsx:243-247`, or render both `fullText` and `tooLargeText` in `ItemsSection.tsx`).

### 4. [minor] Browser Back/Forward on the library list clobbers `?q=` back to the previous typed search query

- **File:** `apps/web/src/features/nutrition/library/LibraryPage.tsx:45-59`
- **What is wrong:** `LibraryPage` reads `search.q ?? ''` only as the initial value of `useState`, and runs a 300 ms debounced `useEffect` calling `navigate({ href: ..., replace: true })` whenever `query !== (search.q ?? '')`. It never syncs `search.q` back into `query` when the URL changes via browser Back/Forward while `LibraryPage` stays mounted. Pressing Back restores the old `?q=` for 300 ms, and then the effect immediately overwrites the URL back to the newer `query` — breaking `_feature-common.md` §5 ("The selected day, tab and filters live in the URL, so reload and back/forward keep them").
- **Evidence:** Reproduced in Playwright probe P7: opened `/food/library/recipes?q=NoCook`, opened a recipe (pushing history), typed `'LoopA'` in the search box (waiting 450 ms for `?q=LoopA`), then called `page.goBack()`. After 500 ms:
  ```text
  PROBE P7 SPA BACK ?q=: {
    spaBackUrl: 'http://localhost:4962/food/library/recipes?q=LoopA',
    spaBackBox: 'LoopA'
  }
  ```
- **Suggested fix:** Sync `query` when `search.q` changes externally (matching B5a's `AddFoodPage` fix in `docs/notes/B5a.md:228`), tracking the last URL `q` so Back/Forward updates the search input instead of fighting the URL.

### 5. [minor] "Fix → save as my food" from Diary and Add Food drops the barcode (and Diary drops `gPerMl`) for `upc:` / `off:` foods

- **File:** `apps/web/src/features/nutrition/diary/DiaryPage.tsx:184-206`; `apps/web/src/features/nutrition/add/AddFoodPage.tsx:76-86`
- **What is wrong:** Neither `DiaryPage.tsx` (`checkLabelSlots`) nor `AddFoodPage.tsx` (the `ServingPicker` banner) passes `barcode` in `FixSource` when the flagged food's `foodKey` is `upc:<gtin14>` or `off:<gtin14>`. In addition, `DiaryPage.tsx` omits `gPerMl` even though `snapshotDensity(entry)` recovers it for cross-unit diary entries. When the user fixes a flagged barcode food from the Diary or from Add Food search, the Barcode field opens empty; saving stores `barcode: null`, so scanning that product again will miss Tier 1 and surface the broken remote label again.
- **Evidence:** Reproduced in Playwright probe P9: seeded `foodCache` with `key: 'off:04006381333931'` (900 kcal, 2P/5C/1F), opened it in Add Food search, clicked `Fix → save as my food`:
  ```text
  PROBE P9 PICKER CHECK-LABEL FIX: {
    fixUrl: 'http://localhost:4962/food/library/foods/new?returnTo=%2Ffood%2F2026-12-07%2Fadd%3Fq%3DZorblat%2BBogus%2BBar%26tab%3Dsearch',
    barcodeVal: ''
  }
  ```
- **Suggested fix:** Extract the GTIN-14 when `foodKey` starts with `'upc:'` or `'off:'` (e.g., `barcodeFromKey(foodKey)`) and pass it as `source.barcode` in both `DiaryPage.tsx` and `AddFoodPage.tsx`, and pass `gPerMl: snapshotDensity(entry)` in `DiaryPage.tsx`.

### 6. [minor] In `Per serving (label)` mode, `Add portion` allows adding a 20th additional row (21 total portions)

- **File:** `apps/web/src/features/nutrition/library/foods/FoodFields.tsx:332, 342`
- **What is wrong:** In `Per serving (label)` mode, the serving size occupies `portions[0]` (`foodForm.ts:354`), leaving room for at most `PORTIONS_MAX - 1` (19) additional portions. `FoodFields.tsx:332` disables `Add portion` only at `draft.portions.length >= PORTIONS_MAX` (20), so the user can add a 20th additional row (21 total) and only gets an error on Save.
- **Evidence:** Playwright probe P3 in `Per serving (label)` mode clicked `Add portion` 20 times before it disabled (`PROBE P3 SERVING MODE ADDITIONAL PORTIONS CLICKABLE: 20`). `validateFood` still rejects the 21st on Save, so no invalid record is written.
- **Suggested fix:** Set `const maxExtra = per100 ? PORTIONS_MAX : PORTIONS_MAX - 1;` and use `maxExtra` on lines 332 and 342.

### 7. [minor] Test gaps: `[FD-5]` E2E does not exercise `gPerMl` conversion, missing `[WB-2]` story prefix, and untested `[Scan]` round-trip & entry-point seams

- **File:** `e2e/nutrition-library.spec.ts:131-161`; `e2e/nutrition-library-layout.spec.ts:191`; `apps/web/src/features/nutrition/library/**`
- **What is wrong:**
  1. In `e2e/nutrition-library.spec.ts:131-161`, `[FD-5]` creates `'Zorblat syrup'` with `unit: 'ml'` and `gPerMl: 1.4`, then logs `20 ml` — as its own comment on line 159 notes, `gPerMl` is never used in an `ml`-to-`ml` log. Testing `unit: 'g'` with `gPerMl` logged in `ml` (Focus item 3 / `B5b-2.md` Tests) is missing from the E2E (verified manually in probe P3: `100 ml` of `unit: 'g'`, `gPerMl: 1.5`, 200 kcal/100 g → `150 g`, `300 kcal`).
  2. `e2e/nutrition-library-layout.spec.ts:191` tests WB-2 Numbers-light without the `[WB-2]` prefix required by `_feature-common.md` ("Each test title starts with its story id in brackets").
  3. The `[Scan]` draft round-trip has no component or E2E test (`draftStore.test.ts` only tests the raw Map), which allowed Issue 1 to slip through.
  4. As acknowledged in the author's follow-up #4, `DiaryPage` Check-the-label slots, `AddFoodPage` picker banner, `MineTab` links, and `MultiAddPanel` `Create food` lack component tests, and `ItemPicker` has no component test. The missing tests for the `[Scan]` round-trip and `AddFoodPage` picker banner matter most for this task's requirements (and would have caught Issues 1 and 5).
- **Suggested fix:** Update `[FD-5]` E2E to create a `g`-basis food with `gPerMl` and log it in `ml`; prefix the layout spec's Numbers-light test with `[WB-2]`; add component tests for `FoodEditor` `[Scan]` round-trip (new, Fix flow, and existing food), `AddFoodPage` picker banner, `MineTab` links, and `MultiAddPanel` `Create food`.

### 8. [nit] Minor hygiene: duplicated cap constants, raw GTIN-14 display on edit, `Number.isFinite` in `keepSearch`

- **File:** `apps/web/src/features/nutrition/library/recipes/RecipeEditor.tsx:37, 289`; `apps/web/src/features/nutrition/library/meals/MealEditor.tsx:35, 239`; `apps/web/src/features/nutrition/library/foods/foodForm.ts:144`; `apps/web/src/features/nutrition/library/routes.tsx:49`
- **What is wrong:** `RecipeEditor.tsx:37` (`RECIPE_INGREDIENTS_LIMIT = 50`) and `MealEditor.tsx:35` (`MEAL_ITEMS_LIMIT = 30`) duplicate core's `RECIPE_INGREDIENTS_MAX` / `SAVED_MEAL_ITEMS_MAX` (which `recipeForm.ts` and `mealForm.ts` already import). `draftFromFood` (`foodForm.ts:144`) displays the raw 14-digit `food.barcode` (`00036000291452`) whereas `draftFromPrefill` and scan-return format it with `barcodeText(...)` (`036000291452`). `keepSearch` (`routes.tsx:49`) checks `typeof value === 'number'` without `Number.isFinite(value)` (harmless for URL JSON, but inconsistent with `search.ts:19`). `RecipeEditor.tsx:289` and `MealEditor.tsx:239` call `LIBRARY_COPY.restoredFood` (text `"Restored <name>"` is fine, just misnamed).
- **Suggested fix:** Import `RECIPE_INGREDIENTS_MAX` and `SAVED_MEAL_ITEMS_MAX`, use `barcodeText(food.barcode)` in `draftFromFood`, and guard `Number.isFinite(value)` in `keepSearch`.

---

## Deliverables & story-to-test check

| Deliverable | Status | Evidence / Notes |
|---|---|---|
| 1. Library routes & shell (`/food/library` redirect, `/foods`, `/recipes`, `/meals`, `[/$id]`, plain search parsers, Tabs, `FoodRow`) | **Partly done** | `routes.tsx:56-95`, `search.ts:39-57`, `LibraryPage.tsx:39-172`, `LibraryList.tsx:98-233`. Redirect uses `replace: true`; unknown/tombstoned UUIDs show `NotFoundPanel`; desktop uses a 380 px CSS grid (see Deviations below). **Gaps:** Issue 2 (320 px title crushed), Issue 4 (Back/Forward clobbers `?q=`). |
| 2. Custom foods editor & `"Fix → save as my food"` seam | **Partly done** | `FoodEditor.tsx`, `FoodFields.tsx`, `foodForm.ts`, `barcode.ts`, `draftStore.ts`, `prefill.ts`, `CheckLabelFix.tsx`, `data.ts:101-167`, `DiaryPage.tsx:184-206`, `AddFoodPage.tsx:736-753`, `EntryEditSheet.tsx:373-433`. Label mode default, `gPerMl` from `G_PER_ML_MAX`, `gtin.ts` rules, atomic `putMany` + Undo all verified. **Gaps:** Issue 1 (`[Scan]` on existing food), Issue 5 (dropped `barcode` on Diary/Picker fix), Issue 6 (serving-mode 20th extra portion). |
| 3. Recipes with cooked weight & size guards | **Partly done** | `RecipeEditor.tsx`, `recipeForm.ts`, `ItemsSection.tsx`, `ItemList.tsx`, `ItemPicker.tsx`, `data.ts:173-199`. Cooked-weight `recipeLoggable` math, keyboard reorder + focus follow, `editNote` banner, `meal:*` & self exclusion verified. **Gaps:** Issue 3 (`servings: 1, cookedWeightG: null` in `fitsWith`; 40 KB copy hidden at 50 ingredients). |
| 4. Saved meals library, editor & 1-tap logging | **Done** (with Issue 3 caveat at 30 items + >40 KB) | `MealEditor.tsx`, `mealForm.ts`, `LibraryList.tsx:134-164`, `data.ts:208-224`. Fresh `group.id` per log, `label: meal.name`, 1 `putMany` + 1 Undo, polite `"Logged <meal.name>"`, `ReadOnlyGuard` keeps `[Log meal now]` active, removed `sectionHint` handled gracefully via `effectiveHint`. |
| 5. `tab=mine`, Multi-Add `Create food`, `search.worker` archived filter & contributions | **Done** | `AddFoodPage.tsx:480-548`, `MultiAddPanel.tsx:212-225`, `index.ts:256-272`, `contributions.ts:1-23`, `search.worker.test.ts:394-433`. Verified `search.worker.ts:420,427,436` already filtered `!row.archived` on init and incremental `refresh`. |
| Tests & story → test table | **Partly done** | `docs/notes/B5b-2.md:50-58` matches real test files (`FD-4`–`FD-7` E2E + unit/component tests all exist and pass). **Gaps:** Issue 7 (`[FD-5]` E2E skips cross-unit `gPerMl`, missing `[WB-2]` prefix, missing `[Scan]` round-trip & seam component tests). |

---

## B5b-1 seam comparison (`prefill.ts` ↔ `library/foods/prefill.ts`)

Compared `git show Kav1n/b5b1-scan:apps/web/src/features/nutrition/scan/prefill.ts` and `ScanPage.tsx:79-84` (`hrefWithBarcode`) against `apps/web/src/features/nutrition/library/foods/prefill.ts` and `search.ts`:

| Field / Param | B5b-1 writes (`scan/prefill.ts` & `ScanPage.tsx`) | B5b-2 reads (`library/foods/prefill.ts` & `search.ts`) | Verdict |
|---|---|---|---|
| `name` | `string` | Trimmed, capped to `NAME_MAX` (200) | **Match** |
| `brand` | `string \| null` | Trimmed, capped to `NAME_MAX`, empty → `null` | **Match** |
| `barcode` | `string \| null` (GTIN-14) | `parseBarcode` → GTIN-14 → `barcodeText` | **Match** |
| `per.amount`, `per.unit` | `{ amount: 100, unit: 'g' \| 'ml' }` (for UPC/OFF) | Accepts `unit === 'g' \| 'ml'`, finite `amount > 0`, scales to 100 | **Match** (note: `'serving'` is dropped because `CustomFood` only allows `'g' \| 'ml'`, and B5b-1 only produces `'g' \| 'ml'`) |
| `per.nutrients` | `LoggableFood['per']['nutrients']` | Keeps finite `0 <= x <= 1_000_000`; maps `energyKcal`, all 10 `MAIN_KEYS`, all 5 `MORE_KEYS`; converts kcal → kJ when user uses kJ | **Match** |
| `portions` | `Array<{ label, amount }>` | Up to `PORTIONS_MAX` (20), non-empty label ≤ 100, finite `amount > 0` | **Match** |
| `gPerMl` | `number \| null` | Finite `> 0` → formatted decimal, else `null` | **Match** |
| `?barcode=` | 14-digit GTIN-14 (omitted when null) | `parseFoodsSearch`: `/^\d{1,32}$/u` → `parseBarcode` → `barcodeText` | **Match** |
| `?returnTo=` | `encodeURIComponent(returnTo)`; `hrefWithBarcode` preserves query params and sets `barcode` | `parseReturnTo` (B5a's `safeReturnTo`, never double-decoded) | **Match** (for `foods/new`; broken on existing foods per Issue 1) |
| `HistoryState` declaration | `prefillCustomFood?: PrefillCustomFood` | `prefillCustomFood?: unknown` | **Known merge conflict** (not a finding; coordinator settles at merge) |

No field written by B5b-1 is rejected, dropped, or misread by `readPrefill`.

---

## Views on author's declared differences, `ui/` candidates, and follow-ups

- **Routes via `contributions.routes` (leaving `FOOD_ROUTES` unused):** Good — keeps `features/nutrition/routes.tsx` untouched for parallel B5b-1/B5c as instructed.
- **Recipe/meal preview uses `totalsLine` instead of `MacroSummary`:** Good — `MacroSummary` is a daily-target progress card; recipes and meals have no targets, and `totalsLine` formats energy/macros/fiber with full Numbers-light support.
- **`editNote` banner shown only for stored items:** Good — irrelevant when creating a brand-new record.
- **Added optional `banner` prop to `EntryEditSheet` (4 lines):** Good — minimal, additive, cleanly places the warning banner above the form while using `extraActions` for the Fix button.
- **Both `EntryBadgeNotes` and `CheckLabelNotice` shown in `EntryEditSheet`:** Acceptable (slightly repetitive copy on 390 px, but harmless and keeps B5a's badge system untouched).
- **Split `search.ts` lazy from `routes.tsx`:** Good — keeps eager bundle lean while `LibraryRoute` always parses `useSearch({ strict: false })` through `parseFoodsSearch` before any component sees it.
- **Picker result buttons derive accessible name from content (no `aria-label`):** Good — avoids axe `label-content-name-mismatch`.
- **Editor title wraps (`break-words line-clamp-2`) at 390 px:** Good at 390 px, but breaks down at 320 px (Issue 2).
- **Desktop 380 px CSS grid instead of `ui/SplitPane` (not listed in author's note):** Sensible workaround because `ui/SplitPane` only supports `260px` left (`sidebar-detail`) or `420px` right (`main-inspector`), neither matching Route 5's `380px` left list. Worth recording as a `ui/SplitPane` follow-up (e.g., an optional width/variant) rather than editing `ui/` here.
- **`ui/` candidates (`EditorShell`, `ItemList`, `ItemPicker`):** Reasonable candidates if another feature needs an ordered item-list editor; keeping them local to `library/` is right for now.
- **Author's follow-up #4 (missing component tests):** The `[Scan]` round-trip and `AddFoodPage` picker banner gaps are meaningful for B5b-2 (see Issue 7).

---

## Checked and fine

- **Focus 1 (Routes & `returnTo`):** `/food/library` redirects with `replace: true` (Back from `/food/library/foods` returns to `/today`). `new`, live UUID, unknown UUID, and tombstoned (`deleted: true`) UUID all work on all three tabs. Hand-edited params (`archived=2`, non-UUID `fixEntryId`, `?q=1234`, `?q=%00`, 300-char strings) are safely dropped/capped. `returnTo` of 512 chars succeeds; 513 chars, `https://…`, `/settings`, `//evil.example`, `/food/\evil`, and `/food/a b` are all dropped to `/food/library/foods`. Grep confirms zero calls to `decodeURIComponent` in `library/` or modified files.
- **Focus 2 (Label basis):** `Per serving (label)` is default, normalizes 30 g / 120 kcal to 400 kcal per 100 g with `portions[0]` saved; `Per 100 g / ml` mode conversion is lossless (`round4`). Blank optional nutrients stay absent (0 stays 0); energy or ≥ 1 macro required; blank energy computes `4P + 4C + 9F` via core `macroEnergyKcal` labelled `"Calculated from macros"`; duplicate portion labels are refused case-insensitively.
- **Focus 3 (`gPerMl`):** `5` accepted, `5.01`/`0`/`-1` refused inline via `FieldError`, blank stores `null` for both `g` and `ml`, `1,03` and `1,5` work in `de-DE`. Limit imported from core `G_PER_ML_MAX` (grep confirmed no local `5` constant); `packages/core` has 0 diff; probe P3 verified logging 100 ml of a `unit: 'g'`, `gPerMl: 1.5`, 200 kcal/100 g custom food resolves to `resolvedQty: 150` g and `300 kcal`.
- **Focus 4 (Barcode):** Follows core `gtin.ts` (`07342646` reads UPC-E first → `00073420000066`, 11-digit recovers check digit, all-zeros and bad check digits refused). Duplicate barcode on another active custom food shows a calm non-blocking info banner (does not block Save); archived custom foods do not trigger it.
- **Focus 5 (`[Scan]` round trip on `new` & Fix flow):** On `/food/library/foods/new` (both plain and Fix flow with `fixEntryId` + `returnTo=/food/<day>`), `[Scan]` keeps the draft purely in memory (`localStorage` and `sessionStorage` untouched), passes the encoded form URL (dropping the outer `returnTo` if > 512 chars), and preserves `fixEntryId` and the single-decoded inner `/food/<day>` on return; draft is dropped on Save and Cancel. (Existing foods are broken — Issue 1.)
- **Focus 6 (Size caps):** `fitsRecord` uses `stamp` (`canonicalByteLength <= 40,960`, allowing exactly 40,960 and refusing 40,961). Recipe 50-ingredient cap, recipe <50 >40 KB (via 2,000-char notes), saved meal 30-item cap, and custom-food `MAX_RECORD_BYTES` guard all disable Save/Add and leave IndexedDB unchanged (except the two Recipe/ItemsSection gaps in Issue 3).
- **Focus 7 (Fix → save as my food):** Atomic single `putMany` writes the new `customFoods` record and updates the `diaryEntries` snapshot (`foodKey: 'custom:<id>'`, `source: 'custom'`, totals scaled to entry quantity, other `flags` preserved, `checkLabel: false`); single Undo restores both and day totals follow. Precedence: `prefillCustomFood` wins over `?barcode=` / `?name=` (which only fill empty fields). Missing, deleted, or read-only `fixEntryId` saves the food cleanly without throwing.
- **Focus 8 (Recipes):** Ingredient picker excludes `meal:*` and self (`recipe:<id>`). **Indirect loop (A in B, then B in A):** safe by design — ingredients are stored as frozen `SnapshotItem` copies, so adding A to B and B to A creates no runtime cycle or recursion. Keyboard Move up / Move down reorders items, announces politely, and moves focus to the moved item's button (verified in browser: moving item 2 up to index 0 moves focus to `Move M2 down` because `Move up` is disabled). `editNote` banner shows for stored recipes; `cookedWeightG: 500` / `servings: 4` logs 1 serving (`125 g`, `200 kcal`) and `150 g` (`240 kcal`) matching `recipeTotals`; `cookedWeightG: null` logs `per: { amount: 1, unit: 'serving' }`; `0` servings or `0` cooked weight are refused.
- **Focus 9 (Saved meals):** `[Log meal now]` and `+` on `meal:<id>` write all items in one `putMany` with a fresh `group.id` per log (`label: meal.name`), one Undo removes all entries, polite live region announces `"Logged <meal.name>"`. **Removed `sectionHint`:** `effectiveHint` returns `null` (no error), falling back to the current time-of-day section (`sectionAt`) or `null` in timeline mode.
- **Focus 10 (Archive & search):** Archive + Undo works on all three types; archived rows appear only with `?archived=1` and cannot be logged. `search.worker.ts` skips `archived: true` on init and drops/re-adds on `tables` messages across open tabs without reload; `search.worker.ts` has 0 diff (already implemented in B5a), with 2 new regression tests in `search.worker.test.ts`.
- **Focus 11 (Numbers-light):** Zero energy values, units, or energy inputs across all three tabs, editors, previews, and missing-nutrient notes. **Editing an existing food with label energy while Numbers-light is on:** verified in probe P5 that renaming keeps the stored label energy (`450 kcal`), while editing any macro (`proteinG: 10 → 20`) replaces it with macro-derived energy (`80 kcal`).
- **Focus 12 (`ReadOnlyGuard`):** Verified in probe P4 with seeded `v: 2` custom food, recipe, and saved meal: `"Update Castiron to edit this"` banner appears, Save is disabled, Archive is hidden, and buttons inside `<fieldset disabled>` (`Add portion`, `Scan`, `Add ingredient`) are genuinely disabled (cannot be triggered by click); on a `v: 2` saved meal, `[Log meal now]` remains enabled and logs all items.
- **Focus 13 (Shared files & scope):** `features/nutrition/index.ts` changes only `routes` and `commands` (no `quickActions` or `moreLinks`); `features/nutrition/routes.tsx` and `tab=search` are untouched; all additive B5a edits are minimal and listed in `docs/notes/B5b-2.md`; `e2e/nutrition-library-records.ts` helper is cleanly scoped and documented. Multi-add `Create food` opens `/food/library/foods/new?name=…` with the name prefilled.
- **Architecture, copy & F1 pitfalls checked and fine:** No `dexie` or storage calls in `library/`; all math via `@castiron/core/nutrition` and `@castiron/core/units`; `lib/format.ts` and `numbers.ts` (`parseDecimal` / `formatInputNumber`) used everywhere; WB-1 calm wording throughout `copy.ts`; no hard-coded colours or font stacks; axe clean on all lists, editors, and open pickers at 390×844 and 1440×900; heading hierarchy `h1` → `h2` → `h3` intact; `LibraryBoundary` recovers from read errors with Try again; `isDisabled` (not `isPending`) used on Save/Archive/navigation buttons (K33); side effects (toast/navigation/draft drop) run only after write resolves; single write per user action; offline editing/saving works; zero console-guard allowances.

---

## Unverified

- **Real-iPhone Safari & Home Screen PWA** (K4, K5, K19, K30): VoiceOver, iOS virtual decimal keypad, standalone safe-area inset rendering, and real camera barcode scanning.
- **Live end-to-end B5b-1 + B5b-2 integration** on a merged branch (B5b-1 is on its own branch; simulated via `history.state.prefillCustomFood` and URL params, and statically cross-checked against `Kav1n/b5b1-scan`).
- **Full WebKit runs of `e2e/nutrition-library*.spec.ts`** on my side (skipped per the coordinator's 2026-12-07 22:55 ruling because the author's final gate on `6336bb9` passed both specs in all 3 projects).
- **Midnight / DST local-day boundary transitions** during an open library session (relies on B5a's `useCurrentDay()`).

---

## Re-review 1

VERDICT: PASS

- **Reviewer:** Gemini 4 Neon (High) (independent; Fix round 1 author: `claude-sonnet-5-5`)
- **Branch / HEAD reviewed:** `Kav1n/b5b2-library` at `1423d68` (diff `7e7f1b2..1423d68`: 28 files, +1,528/−75)
- **Integration merge-tree check:** `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` → clean (`e2a4f45804bdb92391d58febbe4a3fed9efe0a1b`, no conflicts with merged B7c/B6a)
- **Summary counts (Re-review 1):** **0 blocker, 0 major, 0 minor, 0 nit** — all 8 issues from the first review are **FIXED**.

### Issue-by-issue resolution

| # | Original sev | Status | Evidence |
|---|---|---|---|
| 1 | major | **FIXED** | `apps/web/src/features/nutrition/library/foods/FoodEditor.tsx:45-46, 96-119, 162-178, 211, 217`. Draft is keyed by `/food/library/foods/${stored?.id ?? 'new'}`. `onScan` returns to `libraryHref('foods', stored.id, { q, archived })` for stored foods and `libraryHref('foods', 'new', { fixEntryId, returnTo })` (dropping `returnTo` past `RETURN_TO_MAX`) for `new`. `useState` recalls kept draft first and applies valid `?barcode=`; without a kept draft, stored foods use `fillEmpty(draftFromFood(stored, ctx), { barcode })`. `dropDraft` runs in `useEffect` (StrictMode-safe single recall) plus `submit` and `cancel`. Re-verified with rebuilt probe P2 (`/tmp/b5b2-rr/probe.spec.ts`): editing a stored food, scanning, returning via SPA navigation kept the edit + barcode and `Save` updated the same IndexedDB record (`count === 1`, same `id`); Fix flow, `> 512` `returnTo` drop, Cancel, and reload all passed. Verified `FoodEditor.scan.test.tsx` (12 tests) fails 5/5 existing-food tests when `FoodEditor.tsx` is reverted to `7e7f1b2`. |
| 2 | major | **FIXED** | `apps/web/src/features/nutrition/library/EditorShell.tsx:31-55`; `e2e/nutrition-library-layout.spec.ts:255-397`. Sticky `<header>` wraps below `min-[26rem]` (416 px) so Back (105×44 px) and Save (78×44 px; Save recipe 139×44 px) sit on row 1 and `h2` (`break-words line-clamp-2`) takes a full-width row below with no word broken mid-word. DOM reading order remains `BUTTON` (Back), `H2` (title), `BUTTON` (Save); desktop `lg` (`1440×900`) keeps Back hidden and title + Save on one row (`h2Right: 1268.8 <= saveLeft: 1276.8`). Extended `[FD-4]` reflow test passes on `desktop-chromium` and `iphone-webkit`, and **fails** when `7e7f1b2`'s `EditorShell.tsx` is swapped in (`New custom food at 320 px: at most two lines — Expected: <= 2, Received: 3`). Author's `.shots/B5b-2-fix/` (6 PNGs) and reviewer's `.shots/B5b-2-rr/` (6 desktop-chromium 320/390 PNGs + `recipes-390-iphone-webkit.png`) all visually inspected and match the design system and `docs/design/screens/food.md` Routes 5–7. |
| 3 | major | **FIXED** | `apps/web/src/features/nutrition/library/recipes/recipeForm.ts:74-89, 115`; `RecipeEditor.tsx:84-90, 109`; `meals/mealForm.ts:45-53, 63`; `MealEditor.tsx:83-89, 108`; `ItemsSection.tsx:58-60, 112-121`. Both Save and `fitsWith` build their candidate through `recipeRecordFields` / `mealRecordFields` (`fitsWith` uses parsed `servings` and `cookedWeightG` when valid, stand-ins `1`/`null` only when unparseable). `ItemsSection` renders `fullText` and `tooLargeText` independently. Re-verified with rebuilt probe P8: edge recipe just under 40,960 B disables Save and shows `recipeTooLarge` once `Servings = 12.5` and `Final cooked weight = 1250.5` are typed; 50-ingredient recipe > 40 KB and 30-item meal > 40 KB both display both limit texts simultaneously with Save disabled. Covered by `EditorSize.test.tsx` (4) and `ItemsSection.test.tsx` (+2). |
| 4 | minor | **FIXED** | `apps/web/src/features/nutrition/library/LibraryPage.tsx:47-75`. Tracks `{ text, written, seen }` matching B5a's `AddFoodPage` pattern so an external `?q=` (Back, Forward, link) updates the input without rewriting the URL. Re-verified with rebuilt probe P7: after typing `LoopA` and pressing Back, URL stays `/food/library/recipes?q=NoCook` and search box shows `NoCook` after 500 ms; Forward restores `?q=LoopA` and `LoopA`. Covered by `LibraryPage.history.test.tsx` (4). |
| 5 | minor | **FIXED** | `apps/web/src/features/nutrition/library/foods/barcode.ts:45-51`; `diary/DiaryPage.tsx:7, 29, 131, 134`; `add/AddFoodPage.tsx:56, 745`. `barcodeFromFoodKey` uses `FOOD_KEY_PREFIX.usdaBranded` and `FOOD_KEY_PREFIX.off` (no string literals) with core `normalizeGtin` (bad `off:` check digits and other prefixes return `null`). `DiaryPage.tsx` and `AddFoodPage.tsx` add only the `barcode` (and `gPerMl: snapshotDensity(entry)` in `DiaryPage.tsx`) fields to `FixSource`. Re-verified with rebuilt probe P9: Diary fix pre-fills `barcode = '4006381333931'` and `gPerMl = '1.5'`; Add Food picker fix pre-fills `barcode = '4006381333931'`. Verified `DiaryPage.checkLabel.test.tsx` (4) and `AddFoodPage.library.test.tsx` (4) fail 4/4 barcode tests when `DiaryPage.tsx` and `AddFoodPage.tsx` are reverted to `7e7f1b2`. |
| 6 | minor | **FIXED** | `apps/web/src/features/nutrition/library/foods/FoodFields.tsx:109, 334, 344-350`; `copy.ts:98`. `atPortionLimit` uses `PORTIONS_MAX - 1` (19) in `Per serving (label)` mode with `LIBRARY_COPY.portionsMaxWithServing` and `PORTIONS_MAX` (20) in `Per 100 g / ml` mode with `LIBRARY_COPY.portionsMax`. Re-verified with rebuilt probe P3 and `FoodEditor.scan.test.tsx:249-271`. |
| 7 | minor | **FIXED** | `e2e/nutrition-library.spec.ts:182-205` adds `[FD-5]` logging 100 ml of a `unit: 'g'`, `gPerMl: 1.5`, 200 kcal/100 g food and asserting `300 kcal` and `P 15 g` (150 g resolved); `e2e/nutrition-library-layout.spec.ts:191` prefixes `[WB-2]`. New component test files added in separate conflict-free files: `add/AddFoodPage.library.test.tsx` (4), `add/MultiAddPanel.createFood.test.tsx` (2), `diary/DiaryPage.checkLabel.test.tsx` (4), `library/EditorSize.test.tsx` (4), `library/LibraryPage.history.test.tsx` (4), `library/foods/FoodEditor.scan.test.tsx` (12), plus `library/testRecords.ts`. Mutation spot-checks confirmed tests fail on reverted `EditorShell.tsx`, `FoodEditor.tsx`, `DiaryPage.tsx`, and `AddFoodPage.tsx`. |
| 8 | nit | **FIXED** | `RecipeEditor.tsx:10, 206` imports `RECIPE_INGREDIENTS_MAX`; `MealEditor.tsx:7, 186` imports `SAVED_MEAL_ITEMS_MAX`; `foodForm.ts:144` uses `barcodeText(food.barcode)` in `draftFromFood`; `routes.tsx:50` checks `Number.isFinite(value)` in `keepSearch`; `LIBRARY_COPY.restoredItem` replaces `restoredFood` everywhere (`copy.ts:104`, `FoodEditor.tsx:272`, `RecipeEditor.tsx:285`, `MealEditor.tsx:236`, `docs/notes/B5b-2.md:261`; grep confirms 0 remaining occurrences in `apps/` and `e2e/`). |

### New issues

None.

### Scope, coverage & bundle audit

- **Scope:** Full branch diff (`git diff --name-status Kav1n/feat-fitness-nutrition-app...HEAD`) stays strictly within `docs/task-specs/B5b-2.md` Allowed paths plus the new component test files, `e2e/nutrition-library-records.ts`, and `docs/notes/B5b-2*.md`. Zero edits to `ui/`, `app/`, `lib/`, `db/`, `sync/`, `packages/core`, `features/nutrition/routes.tsx`, `package.json`, lockfile, or root configs. `HistoryState.prefillCustomFood` in `library/CheckLabelFix.tsx:18` remains `unknown` for coordinator merge resolution. Zero console-guard allowances added.
- **Coverage assessment (read-by-branch, no queue coverage run):** Every new file and branch in `1423d68` has direct unit/component or E2E coverage (39 Vitest files / 416 tests, up from 33 / 380, plus 2 new E2E tests). `features/nutrition` stays well above the 80% line threshold.
- **Bundle (fresh build after `rm -rf apps/web/dist`):** `TOTAL raw 540.32 KB | gzip 186.28 KB` — `PASS: Within 200 KB gzip budget (13.72 KB headroom).` (+0.00 KB vs `612d241`). Static scan of all 45 initial-route chunks in `apps/web/dist/` confirmed zero occurrences of Zod, schema/tables modules, `barcodeFromFoodKey`, `recipeRecordFields`, `mealRecordFields`, `LIBRARY_COPY`, `saveFoodFixingEntry`, or `fitsRecord`.
- **Visual check:** Inspected all 6 screenshots in `.shots/B5b-2-fix/` and captured 7 fresh screenshots in `.shots/B5b-2-rr/` (`foods`, `recipes`, `meals` at 320 and 390 px in `desktop-chromium`, plus `recipes-390-iphone-webkit.png` in `iphone-webkit`). All headers, spacing, typography, dark-surface tokens, and 44×44+ targets match the design system and `docs/design/screens/food.md` Routes 5–7 with zero clipped text or horizontal overflow.

### Check results

**Why full CI was skipped (coordinator ruling, 2026-12-07 23:50):** Fix rounds and re-reviews run targeted checks outside `heavy.sh` (the shared queue holds ~3–4 hours of runs); the coordinator's pre-merge full CI on the merged integration branch runs every spec in all three projects and enforces coverage thresholds. All checks below ran on `1423d68` (Node `v26.14.0`, `E2E_PORT=4963`).

| Check | Command | Result |
|---|---|---|
| Format | `npm run format:check` | **PASS** (exit 0) |
| Lint (changed) | `npm run lint:changed` (58 changed files) | **PASS** (exit 0, 0 warnings) |
| Typecheck | `npm run typecheck` (all 4 workspaces + root + `e2e`) | **PASS** (exit 0) |
| Unit & component tests | `npx vitest run apps/web/src/features/nutrition apps/web/src/workers/search.worker.test.ts` | **PASS** — **39 files, 416 passed** (44.80 s) |
| Data fixtures | `npm run data:ensure` | **PASS** |
| Clean build + bundle | `rm -rf apps/web/dist && npm run build && npm run check:bundle` | **PASS** — **186.28 KB gzip** (**13.72 KB headroom**; precache 159 entries, 2387.91 KiB) |
| E2E `nutrition-library` (Chromium) | `timeout 300 npx playwright test e2e/nutrition-library.spec.ts --project=desktop-chromium` | **PASS** — **12 passed** (40.0 s) |
| E2E `nutrition-library-layout` (Chromium) | `timeout 300 npx playwright test e2e/nutrition-library-layout.spec.ts --project=desktop-chromium` | **PASS** — **12 passed** (50.0 s) |
| E2E `nutrition-diary` (Chromium) | `timeout 300 npx playwright test e2e/nutrition-diary.spec.ts --project=desktop-chromium` | **PASS** — **6 passed** (21.5 s) |
| E2E `nutrition-add` (Chromium) | `timeout 300 npx playwright test e2e/nutrition-add.spec.ts --project=desktop-chromium` | **PASS** — **2 passed** (8.9 s) |
| E2E `nutrition-library-layout` (iPhone WebKit) | `nice -n 10 timeout 300 npx playwright test e2e/nutrition-library-layout.spec.ts --project=iphone-webkit --workers=1` | **PASS** — **7 passed**, 5 skipped by design (1.3 m) |
| Independent probes + screenshots | `/tmp/b5b2-rr/probe.spec.ts` (Chromium) & `/tmp/b5b2-rr/webkit-shot.spec.ts` (`iphone-webkit`) | **PASS** — P2, Issue 2 (320/390/1440), P8 (edge + 50-ing + 30-item >40 KB), P7 (Back/Forward), P9 (Diary + Add Food), P3 (19/20 portions), plus 7 screenshots in `.shots/B5b-2-rr/` |
| Mutation / revert checks | Swapped `7e7f1b2`'s `EditorShell.tsx`, `FoodEditor.tsx`, `DiaryPage.tsx`, `AddFoodPage.tsx` (then restored with `git checkout --` and rebuilt) | **PASS** — `[FD-4]` reflow failed (`3` lines vs `<= 2`), `FoodEditor.scan.test.tsx` failed 5/5 existing-food tests, `DiaryPage.checkLabel.test.tsx` + `AddFoodPage.library.test.tsx` failed 4/4 barcode tests |

