# Screen Specs — Food & Nutrition (`/food/*`)

**Owner:** B5 (Nutrition).
**Stories:** NU-1 through NU-8, FD-1 through FD-10, WB-1, WB-2.

---

## Route 1: `/food` (Redirect)
Redirects immediately to `/food/<today YYYY-MM-DD>` using the user's local calendar date (ARCH §4.1).

---

## Route 2: `/food/$day` (Food Diary Day View)

### Purpose
Fast, calm daily food log supporting both **configurable meal sections** and a **chronological 24-hour timeline** (NU-1), with inline water tracking, day completeness, micronutrient inspection, Copy Yesterday, and multi-select bulk actions.

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ Food   [Scan] [Quick] [•••]         │ ← 44px icon/action buttons
├─────────────────────────────────────┤
│ [ ‹ ]  Today · Sun, 6 Dec     [ › ] │ ← DateStrip (swipeable)
├─────────────────────────────────────┤
│ ┌─ Daily totals ──────────────────┐ │ ← MacroSummary (tap toggles rem/cons)
│ │ ( 640 )  Protein 142 / 165 g    │ │   Neutral slate when over target
│ │ kcal left Carbs  198 / 245 g    │ │   (Numbers-light hides energy ring)
│ │          Fat      54 /  68 g    │ │
│ │ [Micronutrients ▾] [Day complete]│ │ ← NU-7 drawer & NU-6 completeness
│ └─────────────────────────────────┘ │
│ View: [ Sections | Timeline ]       │ ← SegmentedControl (?mode=)
│                                     │
│ Breakfast · 520 kcal   [+ Add] [••] │ ← Section header ([••] Copy yesterday)
│ ┌─────────────────────────────────┐ │
│ │ Rolled oats, cooked       USDA  │ │
│ │ 250 g · P 6 · C 30 · F 3   178  │ │ ← Tap row → Edit Entry sheet (NU-2)
│ ├─────────────────────────────────┤ │
│ │ Greek yogurt, 0%          USDA  │ │
│ │ 200 g · P 20 · C 7 · F 0   118  │ │
│ └─────────────────────────────────┘ │
│                                     │
│ Lunch · 680 kcal       [+ Add] [••] │
│ ┌─────────────────────────────────┐ │
│ │ Chicken breast, grilled   USDA  │ │
│ │ 180 g · P 56 · C 0 · F 6   297  │ │
│ └─────────────────────────────────┘ │
│                                     │
│ Dinner · 0 kcal        [+ Add] [••] │
│   No entries yet · [Copy yesterday] │
│                                     │
│ ┌─ Water · 1,500 / 2,500 ml ──────┐ │ ← NU-5 Water card
│ │ [+250 ml] [+500 ml] [Custom]    │ │
│ └─────────────────────────────────┘ │
├─────────────────────────────────────┤
│ [Today][*Food][Train][Prog][More]   │
└─────────────────────────────────────┘
```

### Layout — Desktop (`1440×900` Split Pane)
```text
┌──────────┬──────────────────────────────────┬──────────────────────────┐
│ Sidebar  │ Food · [ ‹ ] Today, Dec 6 [ › ]  │ Add Food to: [Lunch ▾]   │
│          │ [Sections | Timeline] [Copy yest]│ [🔍 Search foods…   (/)] │
│          │ [Select] [Micronutrients] [Scan] │ [Recent|Freq|Mine|Quick] │
│          ├──────────────────────────────────┤ ──────────────────────── │
│          │ MacroSummary (Energy + P/C/F)    │ Smart recents (12:30 pm) │
│          │ Day status: [Complete ✓]         │ Chicken breast  USDA [+] │
│          ├──────────────────────────────────┤ 180 g · 297 kcal         │
│          │ Breakfast · 520 kcal      [+Add] │ Brown rice      USDA [+] │
│          │  • Rolled oats … 178 kcal        │ 150 g · 168 kcal         │
│          │  • Greek yogurt … 118 kcal       │ Greek yogurt    USDA [+] │
│          │ Lunch · 680 kcal          [+Add] │ 200 g · 118 kcal         │
│          │  • Chicken breast … 297 kcal     │ ──────────────────────── │
│          │ Dinner · 0 kcal           [+Add] │ [Create custom food]     │
│          │ Water: 1,500 / 2,500 ml [+250ml] │ [Scan barcode]           │
└──────────┴──────────────────────────────────┴──────────────────────────┘
```

### Key Sub-surfaces on `/food/$day`
- **Entry Edit Sheet (NU-2):** Tapping any diary row opens a `Sheet` showing Food name + `ProvenancePill`, editable `Quantity` + `Unit` (`g`, `oz`, `ml`, `fl oz`, food portions — recomputes live offline from entry's `NutritionSnapshot`), `Time`, `Section`, optional `Note`, and `Delete entry` (triggers 5 s `UndoToast`). If `flags.checkLabel` is true, displays `"Check the label"` warning + `"Fix → save as my food"` (FD-4).
- **Micronutrient Drawer (NU-7):** Collapsible drawer/sheet showing **11 nutrients** (`Fiber`, `Sugars`, `Added sugars`, `Sodium`, `Saturated fat`, `Cholesterol`, `Potassium`, `Calcium`, `Iron`, `Vitamin C`, `Vitamin D`) against reference values (`science.md` §5). Any nutrient missing from one or more logged entries displays a subtle badge: `"Data incomplete (2 of 6 entries missing)"`.
- **Day Completeness Control (NU-6):** Pill button showing `"Day complete"`, `"Marked incomplete"`, or auto-flagged `"Looks incomplete · Confirm?"` (when intake < 50% of 28-day median). One tap toggles status; tooltip explains `"Used by Adaptive TDEE so partial days don't skew your expenditure estimate."`
- **Copy Yesterday / Copy To (NU-3):** Overflow `•••` on day header or section header offers `"Copy yesterday's Breakfast"`, `"Copy all of yesterday"`, or `"Copy to another day…"`.
- **Multi-select Bulk Bar (NU-8):** Tapping `"Select"` enters multi-select mode with checkboxes on each entry and a sticky bottom bar: `"3 selected · [Copy to…] [Move] [Save as meal] [Delete]"`.

### States
- **Empty / First run:** Each section shows a lightweight inline `"Add food"` + `"Copy yesterday"` (only if yesterday has entries). Zero clutter.
- **Loading:** Skeleton macro card + 4 row skeletons.
- **Offline:** Full diary, search, custom foods, recipes, water, and edits work identically offline.
- **Error:** Write errors show assertive toast (`"Couldn't save entry. Try again."`).
- **Syncing:** Live-updates silently via `useLiveQuery`.
- **Read-only (`v > known`):** Affected diary entry displays a lock badge; tapping opens read-only detail with `"Update Castiron to edit this"` banner.
- **Long content:** Long product names wrap up to 2 lines; large diaries virtualize smoothly above 100 entries.
- **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** Omits energy from every diary row, meal-section header total, daily total, and remaining display (no placeholder dashes or blurred text). The `MacroSummary` energy ring is replaced by the **Protein** bar (`--macro-protein`), and section/day totals show macros only (e.g., `"Breakfast · P 26 g · C 37 g · F 3 g"`). Micronutrients and water stay visible.

### Accessibility
- Focus order: DateStrip → MacroSummary → View toggle → Sections (`h2`) & rows → Water card.
- Timeline mode announces entries chronologically with timestamps (`"12:15 PM, Chicken breast, 180 grams, 297 kilocalories"`).
- Deleting an entry restores focus to the next row (or section header) and announces `"Deleted Chicken breast. Press Undo to restore."`

---

## Route 3: `/food/$day/add` (Add Food, Search, Quick Add & Multi-Add)

### Purpose
Sub-50 ms offline food search (FD-1), time-of-day smart recents (FD-10), serving selection (FD-2), Quick Add (NU-4), Natural-text multi-add (FD-8), and consented Open Food Facts branded name search (FD-9).
- **URL params:** `?section=<id>&q=<query>&tab=search|recent|frequent|mine|quick`.
- **Desktop:** Embedded in the right-hand split pane of `/food/$day` (and also directly routable for deep links).

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ [‹] Add to Lunch           [Scan ⊞] │
├─────────────────────────────────────┤
│ [🔍 Search foods, recipes, meals  ×]│ ← Auto-focused when tab=search
│ [Search][*Recent][Freq][Mine][Quick]│ ← Scrollable Tabs (44px tall)
├─────────────────────────────────────┤
│ Usual around 12:30 PM               │ ← Smart recents (FD-10)
│ ┌─────────────────────────────────┐ │
│ │ Chicken breast, grilled    USDA │ │
│ │ 180 g · 297 kcal · P 56     [+] │ │ ← Tap [+] logs in 1 tap!
│ ├─────────────────────────────────┤ │
│ │ Jasmine rice, cooked       USDA │ │
│ │ 150 g · 195 kcal · C 43     [+] │ │
│ ├─────────────────────────────────┤ │
│ │ Olive oil                  USDA │ │
│ │ 1 tbsp (14 g) · 119 kcal    [+] │ │
│ └─────────────────────────────────┘ │
│                                     │
│ [Can't find it? Search Open Food    │ ← Shown on Search tab after query
│  Facts or Create custom food]       │   (explicit submit only, FD-9)
└─────────────────────────────────────┘
```

### Tabs & Interactions
1. **Search (`tab=search`):** Instant offline MiniSearch over USDA generics + custom foods + recipes + saved meals + cached remote foods (`p95 < 50 ms`). Each row shows `ProvenancePill` (`USDA`, `USDA Branded`, `Open Food Facts`, `Custom`, `Recipe`, `Meal`), default serving, kcal, and a **`+` quick-log button**. At the bottom of results (never auto-triggered as-you-type per ADR-0006), an explicit button **`"Search Open Food Facts for '…'"`** triggers FD-9 (asking first-use consent if `offLookups === 'ask'`; throttled ≤ 1 req / 6 s).
2. **Recent (`tab=recent`, default when opened from Today):** Smart recents ranked by time-of-day proximity (FD-10) + recent frequency, with 1-tap `+` quick-log.
3. **Frequent (`tab=frequent`):** Most logged items over the past 90 days.
4. **Mine (`tab=mine`):** Filter chips (`All · Custom foods · Recipes · Saved meals`) + `"+ New"` shortcut.
5. **Quick (`tab=quick`):** Two modes via segmented toggle:
   - **Quick Add (NU-4):**
     - **Fields in order:** `Energy` (labelled for the user's energy unit per [`content.md`](../content.md) §2: `"Calories (kcal)"` or `"Energy (kJ)"`), `Protein (g)`, `Carbs (g)`, `Fat (g)`, `Label` (optional, max 200 characters, e.g. `"Cafeteria lunch"`), `Section`. Each numeric field is optional on its own; **at least one of the four is required**.
     - **Focus & Numbers-light mode:** In standard mode, `Energy` is auto-focused; the energy-only path stays **2 interactions** (type energy → tap **`Add`** or press `Cmd/Ctrl + Enter`). In **Numbers-light mode (WB-2)**, the `Energy` field is **not rendered at all (hidden, not optional)**, `Protein` is auto-focused, no energy figure or preview appears anywhere, and derived energy (`4P + 4C + 9F`) is still stored in the snapshot.
     - **Decimal input:** All number fields use `inputMode="decimal"` and accept both `12.5` and `12,5` (parsed via core `parseDecimal` with `decimalSeparatorFor(locale)`).
     - **Derived energy marker (standard mode):** When `Energy` is left blank and at least one macro is filled, a live helper under `Energy` reads `"About 415 kcal from macros"` (`4P + 4C + 9F`, formatted per `content.md` §2). Once logged, the diary row displays its energy paired with the visible text marker **`from macros`** (screen-reader name `"415 kilocalories, energy estimated from macros"` — never a colour-only cue).
     - **Non-blocking warnings (standard mode only; inline under `Energy`, `aria-live="polite"`, `Add` stays enabled; matches `packages/core/src/text/quick-add.ts`):**
       - `zeroEnergyWithMacros` (fires when entered energy is `0` and macro energy `4P + 4C + 9F > 0`): `"Energy is 0, while the macros add up to about {derived}. Double-check or add as typed."`
       - `macrosExceedEnergy` (fires when macro energy minus entered energy — with `kJ` converted to `kcal` — exceeds `LABEL_ENERGY_TOLERANCE` = `0.25` × entered energy in `packages/core/src/units/units.ts`, i.e., macros add up to more than 25% above entered energy): `"These macros add up to about {derived}, which is more than 25% above the {entered} you entered. Double-check or add as typed."`
       - **Precedence:** Because core returns both warnings when entered energy is `0` and macros are present, the UI displays **only `zeroEnergyWithMacros`** in that case (never both stacked).
     - **Blocking errors (inline `FieldError` + focus moves to first invalid field):**
       - `noValue`: Standard: `"Enter energy or at least one macro."` · Numbers-light: `"Enter at least one macro (protein, carbs, or fat)."`
       - `invalidAmount` (value is negative or not a finite number): `"Enter a number of 0 or more (for example, {localeExample})."` (e.g., `12.5` or `12,5`).
       - `labelTooLong`: `"Keep the label under 200 characters."`
   - **Multi-Add text (FD-8, backed by `packages/core/src/text/food-lines.ts` `parseFoodLines`):**
     - Multi-line input (works cleanly with iOS dictation) with short helper beneath it: `"Enter one food per line or separate foods with commas — for example: 200 g chicken breast, 1 1/2 cups cooked rice, 2 large eggs."`
     - **Splitting rules (`food-lines.ts`):** splits items on **new lines** (`\r`, `\n`), **semicolons** (`;`), **commas not between two digits** (so numeric commas like `1,250` or `12,5` stay intact), and the conjunctions **`and`**, **`plus`**, and **`&`** when followed by a quantity (while preserving `"one and a half"` as a single quantity).
     - **B1c extension (in progress):** extends `parseFoodLines` so sentence periods from dictation split items, `"half and half"` stays one food, and a number followed by `%` is kept as part of the food name (`"2% milk"`), not parsed as a quantity.
     - **Pre-parse blocking errors:**
       - `tooLong` (> 2,000 characters): `"That text is over 2,000 characters. Split it into two smaller lists and add them one at a time."`
       - `tooManyItems` (> 50 foods): `"You can parse up to 50 foods at once. Split the list into smaller batches."`
     - **Review list & per-row states:** Deterministic `Parse` produces editable matched rows with quantity/unit and food-swap controls above **`Add all (n)`**.
       - `missingFood` (no food named on a line): `"Add a food name for this line, or remove it."`
       - `invalidQuantity` (amount is `0` or unreadable): `"Amount must be greater than 0 (for example, 150 g or 1.5 cups)."`
       - Rows with `missingFood` or `invalidQuantity` remain editable inline and are **excluded from the `Add all (n)` count** until fixed or removed.
       - **No search match row state:** Shows `"No match found for '{query}'"` with two inline actions: **`Search again`** (opens food search picker for that row) and **`Create food`** (opens custom food editor with the name prefilled).
6. **Serving Selector Sheet (FD-2):** Tapping any food row (instead of `+`) opens the Serving panel: `Quantity` `NumberField` + quick fraction chips (`0.5`, `1`, `1.5`, `2`) + `Unit` `Select` (`g`, `oz`, `ml`, `fl oz`, food portions, or `servings`/`grams` for cooked-weight recipes), live Energy + P/C/F + key micros preview, `Section` picker, `"Check the label"` warning + `"Fix → save as my food"` if flagged (FD-4), and primary **`Add to Lunch`** button.

### States
- **First run (catalog still loading on very first launch, ARCH §3.2):** Shows calm progress note `"Food database is loading… You can still quick add or create custom foods."`
- **Empty search result:** `"No local matches for '…'"` + actions `"Search Open Food Facts"` (if online) and `"Create custom food"`.
- **Offline:** Local search works completely; `"Search Open Food Facts"` shows `"Offline — connect to search Open Food Facts"` disabled state.
- **Loading (OFF explicit submit):** Spinner on the OFF button + `"Searching Open Food Facts…"`.
- **Error (OFF timeout/rate limit):** `"Couldn't reach Open Food Facts. Try again in a moment or create a custom food."`
- **Read-only / Long content:** Food names wrap cleanly; unit dropdown scrolls smoothly.
- **Numbers-light mode (WB-2):** Omits energy (`kcal`/`kJ`) from all search/recent/frequent/mine result rows and from the Serving Selector live nutrient preview; Protein, Carbs, Fat, Fiber, and provenance pills remain visible.

### Accessibility
- Search results announce count via polite live region (`"12 local foods found"`).
- Quick-log `+` button is a sibling focus stop with full accessible name (`"Log 180 grams Chicken breast, grilled to Lunch"`).

---

## Route 4: `/food/$day/scan` (Barcode Scanner)

### Purpose
Free, instant, privacy-respecting barcode scanner (FD-3, FD-4) with 3-tier lookup (`Local → USDA Branded shards → Consented Open Food Facts`).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **iPhone:** Full-screen camera viewfinder (`100dvh`), dark scrim around a centered horizontal barcode crop reticle, top floating overlay bar (`[✕ Close]`, `"Scan barcode"`, `[🔦 Torch]` where supported, `[↻ Camera]` lens switch), bottom dark tray with **`[Enter barcode manually]`** button and live status line (`"Point camera at a barcode"`).
- **Desktop (`1440×900`):** Centered `560px` modal dialog containing the 16:9 webcam viewfinder (if camera available), camera selector dropdown, and inline manual barcode field directly underneath (`inputMode="numeric"`, `Enter` submits).

### Lookup Flow & States
1. **Tier 1 (Local) / Tier 2 (USDA Branded shard):** Resolves silently (< 300 ms cached/local) and immediately slides up the **Serving Selector Sheet** with the matched food and its provenance pill (`Custom`, `USDA Branded`).
2. **Tier 3 (Open Food Facts consent dialog, FD-3):** If not found in Tiers 1–2 and `settings.privacy.offLookups === 'ask'`, pauses scanning and shows a calm `ModalDialog`:
   - Title: `"Look up on Open Food Facts?"`
   - Body: `"Barcode 0041220576197 wasn't found in your local foods or the bundled USDA database. Castiron can check Open Food Facts—this sends the barcode and your IP address to openfoodfacts.org."`
   - Actions: **`Look up once`** · **`Always allow`** (updates setting) · **`Create custom food`** (prefills barcode, zero network request!).
3. **Validation flag (FD-4):** If a remote item fails macro math (±25% check, ADR-0006), the Serving sheet opens with a top warning banner: `"Check the label — calories and macros don't quite match"` + **`Fix → save as my food`** button.
4. **Not found (all tiers):** Shows `"Barcode 0041220576197 wasn't found"` + primary **`Create custom food`** (barcode prefilled) + **`Scan again`**.
5. **Camera denied / unavailable:** Replaces viewfinder with calm explanation (`"Camera access is off. Enable camera access in Safari/browser settings, or enter the barcode below."`) and focuses the manual barcode field.
6. **Offline:** Tiers 1 and cached Tier 2 shards work offline; uncached shard or OFF shows `"You're offline — couldn't check remote databases. Create a custom food instead?"` with barcode prefilled.
7. **Lifecycle (ADR-0001):** Camera tracks immediately stop on `visibilitychange → hidden` and unmount; returning shows a `"Resume camera"` tap if stream was released by iOS.
8. **Numbers-light mode (WB-2):** The Serving Selector Sheet opened after a scan omits energy preview figures while keeping macros, serving size, provenance pill, and `"Check the label"` alerts visible.

### Accessibility
- Successful scan plays optional subtle chime/tick, stops decoding loop, moves focus into the Serving sheet heading, and announces `"Found Greek Yogurt, Chobani"`.

---

## Route 5: `/food/library/foods[/$id]` (Custom Foods)

### Purpose
Create and manage custom foods (FD-5) using either a **Nutrition Facts label layout** (per serving) or **per 100 g / 100 ml** layout, with optional portions and barcode.

### Layout
- **iPhone (`390×844`):** Library tab bar (`Foods | Recipes | Meals`), search field, `"+ New custom food"` button, list of custom foods (archived toggle). Tapping a food or `new` opens the full-screen editor with sticky header (`[‹]` `"New custom food"` `[Save]`).
- **Desktop (`1440×900`):** Split pane — left `380px` searchable list of Custom Foods + top `Foods | Recipes | Meals` tabs; right pane renders the active editor form.

### Editor Form & States
- **Fields:** `Name` (required), `Brand` (optional), `Barcode` (optional, with inline `[Scan]` button), `Entry mode` (`Per serving (label)` | `Per 100 g / ml`), `Serving size` + unit (`g`/`ml`) + `Household label` (e.g. `"1 scoop"`), `Calories` (auto-derived from `4P+4C+9F` if left blank, clearly labelled `"Calculated from macros"`), `Fat`, `Saturated fat`, `Trans fat`, `Cholesterol`, `Sodium`, `Carbs`, `Fiber`, `Sugars`, `Added sugars`, `Protein`, collapsible `Vitamins & Minerals` (`Vitamin D`, `Calcium`, `Iron`, `Potassium`, `Vitamin C`), `Additional portions` (up to 20), `Notes`, `Archive` action.
- **States:**
  - **Empty:** `"No custom foods yet. Create one for homemade staples or local brands."` + `"+ New custom food"`.
  - **Loading:** List row skeletons while reading Dexie; form disables Save with inline spinner during write.
  - **Error:** Inline `FieldError` (`"Enter calories or at least one macro"`) or storage failure toast with `"Try again"`.
  - **Offline / Syncing:** Works 100% offline; live-updates silently via `useLiveQuery`.
  - **Read-only (`v > known`):** Renders top `"Update Castiron to edit this"` banner and sets all inputs read-only.
  - **Long content:** Long names/notes wrap cleanly; portions list scrolls vertically with add/remove controls ≥ 44 px.
  - **Numbers-light mode (WB-2):** Omits the calculated energy preview; macro inputs and previews remain visible (energy may be left blank and is derived internally as `4P + 4C + 9F`).

---

## Route 6: `/food/library/recipes[/$id]` (Recipes with Cooked Weight)

### Purpose
Build multi-ingredient recipes with optional **Final cooked weight (g)** (FD-6) so users can weigh a finished dish and log exact grams or servings without past diary entries changing when edited.

### Layout & Editor
- **iPhone (`390×844`):** List → full-screen Recipe Editor (`Name`, `Servings`, optional **`Final cooked weight (g)`** with helper `"Weigh the finished dish to log by grams instead of guessing fractions"`, `Ingredients` list with `[+ Add ingredient]` opening inline food search, live per-serving & per-100 g cooked nutrition card, `Notes`, `[Save recipe]` & `[Save & log]`).
- **Desktop (`1440×900`):** Split pane — left Recipe list (or Recipe Editor); right live Nutrition preview + inline Ingredient search panel.
- **States:**
  - **Empty:** `"No recipes yet. Build a recipe once and log it by servings or cooked grams."` + `"+ New recipe"`.
  - **Loading:** Skeleton rows in list; live totals recalculate synchronously without flicker.
  - **Error:** Record size guard (`MAX_RECORD_BYTES` 40 KB / > 50 ingredients (`RECIPE_INGREDIENTS_MAX`) shows `"This recipe is too large; split it into two"` per ARCH §4.1); invalid servings/weight shows inline `FieldError`.
  - **Offline / Syncing:** 100% offline; edit banner reminds `"Editing updates future logs only—past diary entries stay unchanged."`
  - **Read-only (`v > known`):** Top `"Update Castiron to edit this"` banner disables edits.
  - **Long content:** Recipes with 30–50 ingredients scroll smoothly with sticky header and totals footer.
  - **Numbers-light mode (WB-2):** Per-serving and per-100 g cooked previews omit energy figures and display Protein, Carbs, Fat, and Fiber only.

---

## Route 7: `/food/library/meals[/$id]` (Saved Meals)

### Purpose
Group recurring food combinations (e.g., `"Post-workout shake"`) for 1-tap logging as individual editable diary entries (FD-7).

### Layout & Interactions
- **iPhone & Desktop:** Follows the exact same Library list + split-pane editor pattern as Recipes.
- **Fields:** `Meal name`, `Default section hint` (optional), `Items` list (up to 30 items, `SAVED_MEAL_ITEMS_MAX`; `[+ Add food]`), live total nutrition preview, **`[Log meal now]`** (1-tap logs all items into today's diary with group link & Undo toast) and `[Save]`.
- **Also reachable from:** Food Diary multi-select bar → `"Save as meal"`.
- **States:**
  - **Empty:** `"Save a group of foods you often eat together for 1-tap logging."` + `"+ New saved meal"`.
  - **Loading:** List row skeletons while reading Dexie; logging button shows pending state if needed.
  - **Error:** Rejects > 30 items or > 40 KB with inline banner (`"Saved meals hold up to 30 items"`).
  - **Offline / Syncing:** 100% offline.
  - **Read-only (`v > known`):** `"Update Castiron to edit this"` banner disables edits while preserving `[Log meal now]` if readable.
  - **Long content:** Long item lists scroll smoothly with sticky `[Save]` and `[Log meal now]` footer.
  - **Numbers-light mode (WB-2):** Meal list rows and editor preview omit energy totals and show item count + macros only.
