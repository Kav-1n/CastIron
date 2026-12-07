# Screen Specs — Food & Nutrition (`/food/*`)

**Owner:** B5 (Nutrition).
**Stories:** NU-1 through NU-8, FD-1 through FD-11, WB-1, WB-2.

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
5. **Quick (`tab=quick`):** Two modes via segmented toggle, plus the **`Ask AI`** entry (FD-11) at the end of the
   same row:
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
   - **Ask AI entry (FD-11):** An **`Ask AI`** button (accessible name `"Ask AI about a meal photo"`) sits at the end of
     the `Quick Add | Multi-Add` toggle row, on iPhone and in the desktop pane. It opens
     `/food/$day/ask-ai?section=<id>` (Route 8) with the current section. Route 8's `Describe instead` comes back here
     with Multi-Add selected (router state `{ quickMode: 'multi' }`, no URL param) and focus in the Multi-Add text box.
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

### Search Params & `returnTo` Round Trip
- **Search params:** Optional `?section=<uuid>&returnTo=<path>`, validated with Zod. `returnTo` uses B5a's single
  shared validator `safeReturnTo` (`features/nutrition/returnTo.ts`): valid only when a string `≤ 512` characters
  starting with `/food/` with no `//`, no `\`, and no whitespace or control characters. Callers build `returnTo`
  through the router's `search` object or `encodeURIComponent` (never raw path concatenation) and read it once from
  Zod-validated search without calling `decodeURIComponent` again; an invalid `returnTo` is ignored and falls back to
  opening the serving selector.
- **Custom-food `[Scan]` round trip (Route 5):** Tapping inline `[Scan]` on the custom-food barcode field keeps the
  unsaved form draft in an in-memory module map keyed by route path (restored on return, dropped on Save or Cancel,
  never persisted) and navigates to `/food/<today>/scan` with `returnTo` set to the current form URL (preserving
  `fixEntryId` and the form's outer `returnTo`, dropping the outer `returnTo` first if the URL would exceed 512
  characters). After decoding or entering a valid product GTIN, the scanner sets `barcode=<gtin14>` on `new
  URL(returnTo, location.origin).searchParams` and calls `navigate({ href })` instead of opening the serving selector;
  a `'notProduct'` or `'variableMeasure'` code shows its calm card with **`Back to form`** as the sole action,
  returning to `returnTo` without `barcode`.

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

---

## Route 8: `/food/$day/ask-ai` (Ask your AI, FD-11)

### Purpose
Log a meal from a photo through the assistant the user already has (ChatGPT, Claude or Gemini; free plans work),
without Castiron calling any AI service ([ADR-0008](../../adr/0008-ask-your-ai.md)). Castiron prepares the photo and a
prompt, the user sends both to their assistant and pastes the answer back, and nothing is saved until the user has
checked every row. The AI only names foods and estimates amounts; energy and nutrients come from Castiron's food
database.
- **URL params:** `?section=<id>`, validated like Route 3; a missing or unknown id falls back to Route 3's default
  section.
- **Entry:** Route 3 → Quick tab → `Ask AI`. **Back** (`‹`) returns to `/food/$day/add?section=<id>&tab=quick`.
- **Desktop:** Embedded in the right-hand split pane of `/food/$day`, like Route 3 (and directly routable).
- **Copy:** every string is in [`content.md`](../content.md) §5; the quoted strings below come from there.
- **One page, no saved state:** all steps sit on one page, so pasting still works if iOS reloads Castiron while the
  user is in the AI app. The photo is then gone, by design.

### Layout — iPhone (`390×844`, share flow, photo ready)
```text
┌─────────────────────────────────────┐
│ [‹] Ask your AI                     │ ← h1; Back returns to Add Food → Quick
│     Lunch · Today                   │
├─────────────────────────────────────┤
│ Get a food list from ChatGPT,       │
│ Claude or Gemini, then check it     │
│ here.                               │
│                                     │
│ (1) Photo                           │
│ ┌───────┐ Photo ready. Location     │
│ │ thumb │ data removed.             │
│ └───────┘ [Change photo] [Remove]   │
│                                     │
│ (2) Ask your AI                     │
│ [    Copy prompt & share photo    ] │ ← Primary, full width (share flow only)
│ [Copy prompt]          [Save photo] │
│ Pick ChatGPT, Claude or Gemini,     │
│ then paste the prompt there.        │
│ If your AI app isn't listed, tap    │
│ Save Image, then attach the photo   │
│ in the app.                         │
│ Open: ChatGPT ↗  Claude ↗  Gemini ↗ │ ← Plain links, new tab, no query string
│ [See the prompt ▾]                  │ ← Disclosure: the exact prompt, read-only
│                                     │
│ (3) Paste the answer                │
│ Your AI's answer                    │
│ ┌─────────────────────────────────┐ │
│ │                                 │ │ ← Textarea, 6 rows, no maxlength
│ └─────────────────────────────────┘ │
│ [Paste]                [Find foods] │
│                                     │
│ Rather type it? [Describe instead]  │ ← Opens Multi-Add (FD-8)
└─────────────────────────────────────┘
```

Review, below the steps after `Find foods` (same page):
```text
┌─────────────────────────────────────┐
│ Check the foods (4)                 │ ← h2; focus lands here after Find foods
│ ┌─────────────────────────────────┐ │ ← Banner, shown in every mode
│ │ AI photo estimates are often    │ │
│ │ off by about a third. Check the │ │
│ │ grams before you add them.      │ │
│ └─────────────────────────────────┘ │
│ Rice, white, cooked  [AI estimate]  │
│ [120] [g ▾]    156 kcal  [Remove]   │ ← kcal hidden in numbers-light (WB-2)
│ Chicken breast, grilled             │
│ [AI estimate]                       │
│ [150] [g ▾]    248 kcal  [Remove]   │
│ Olive oil            [AI estimate]  │
│ [10] [ml ▾]     80 kcal  [Remove]   │
│ chili crisp          [AI estimate]  │
│ No match found for 'chili crisp'    │ ← Unmatched row: B5a's row state
│ [Search again]       [Create food]  │
│ Skipped 1 line.                     │
│ [Show skipped lines]                │ ← Disclosure: each line + reason, plain text
├─────────────────────────────────────┤
│ [           Add all (3)           ] │ ← Sticky; counts matched rows only
└─────────────────────────────────────┘
```

### Layout — Desktop (`1440×900`, copy flow)
```text
┌────────────────────────────────────┐
│ [‹] Ask your AI     Lunch · Today  │ ← Right-hand pane of /food/$day, same width as Add Food
├────────────────────────────────────┤
│ (1) Photo                          │
│ [thumb] Photo ready. Location data │
│         removed.                   │
│         [Change photo] [Remove]    │
│                                    │
│ (2) Copy the photo                 │
│ [Copy photo]  Paste it into a new  │ ← ClipboardItem image/png
│               chat: ChatGPT ↗      │
│               Claude ↗  Gemini ↗   │
│ [Save photo]  [Share photo]        │ ← Share photo only when canShare({ files }) passes
│                                    │
│ (3) Copy the prompt                │
│ [Copy prompt] Paste it with the    │
│               photo, then send.    │
│ [See the prompt ▾]                 │
│                                    │
│ (4) Paste the answer               │
│ Your AI's answer                   │
│ ┌────────────────────────────────┐ │
│ │                                │ │
│ └────────────────────────────────┘ │
│ [Paste]        [Find foods ⌘/Ctrl↵]│ ← Cmd/Ctrl+Enter in the textarea = Find foods
│ [Describe instead]                 │
└────────────────────────────────────┘
```
- The diary column stays visible on the left (Route 2 desktop layout). The review list appears in the pane under the
  last step, with `Add all (n)` sticky at the pane's bottom edge.
- The step numbers are visible badges; each step is a `section` with an `h2` whose accessible name includes the step
  ("Step 2 of 4: Copy the photo").

### Choosing the ask step
Castiron picks the ask step from what the browser can do, never from its name. It checks when the page opens and
again when a photo is ready (`canShare` is called with the real file):
- **Share flow** (iPhone Safari tab and home-screen app): `matchMedia('(pointer: coarse)')` matches and
  `navigator.canShare({ files: [photo] })` returns `true`. Steps: 1 Photo, 2 Ask your AI, 3 Paste the answer.
  - `Copy prompt & share photo` starts `navigator.clipboard.writeText(prompt)` without awaiting it, then calls
    `navigator.share({ files: [photo] })` in the same tap. Copy first, share second: `share()` uses up the tap
    (transient activation), and the clipboard write needs it too (ADR-0008 §8).
  - `Copy prompt` and `Save photo` stay visible as separate buttons, so every part also works as its own tap.
- **Copy-photo flow** (desktop Chrome, Edge and Safari; Firefox 127+): not the share flow, and `window.ClipboardItem`
  and `navigator.clipboard.write` exist. Steps: 1 Photo, 2 Copy the photo, 3 Copy the prompt, 4 Paste the answer
  (desktop layout above).
  - `Copy photo` writes one `ClipboardItem` of `image/png`, made from the re-encoded photo's pixels. The item gets a
    `Promise<Blob>` so the write starts inside the tap, which Safari requires.
  - `Share photo` appears next to `Save photo` only when `canShare({ files })` passes (Chrome and Edge on Windows,
    and on macOS since Chrome 128; Safari on macOS).
- **Basic flow** (anything else, for example Firefox before 127): steps 1 Photo, 2 Ask your AI, 3 Paste the answer,
  where step 2 has `Copy prompt`, `Save photo`, the save-and-attach hint and the three links.
- **In every flow:** the three links (`ChatGPT`, `Claude`, `Gemini`) go to `https://chatgpt.com`, `https://claude.ai`
  and `https://gemini.google.com` with `target="_blank"` and `rel="noopener noreferrer"`, and never carry a query
  string: a prefilled prompt could be sent before the photo is attached. `See the prompt` (a disclosure next to
  `Copy prompt`) shows the exact prompt read-only and selectable, so the user can see what is sent and copy it by
  hand if the clipboard fails. `Describe instead` is always on the page.
- **Before a photo is ready:** step 1's `Choose photo` is the primary button. Step 2 shows the text `Choose a photo
  first.` in place of the buttons that need the photo (`Copy prompt & share photo`, `Copy photo`, `Share photo`,
  `Save photo`); `Copy prompt`, `See the prompt` and the links work without a photo. The paste step always works, so
  an answer can be pasted after iOS has reloaded Castiron.

### States
- **First use on this device (notice):** before anything else, a modal dialog shows the privacy notice
  ([`content.md`](../content.md) §5.3). `Continue` saves `castiron.askAi.noticeSeen = 'true'` (a registered device
  key) and closes it; `Not now` and Escape go back to Route 3's Quick tab without saving anything. The page behind
  the dialog is inert. On later visits the dialog doesn't appear.
- **No photo yet:** step 1 shows `Choose photo` (primary), which opens the file picker (`accept="image/*"`, no
  `capture`, so iOS offers Photo Library, Take Photo and Choose File). Step 2 shows `Choose a photo first.` instead
  of the photo buttons.
- **Preparing:** the photo button reads `Preparing photo…` and is busy (`aria-disabled`, keeps focus) while
  Castiron decodes, rotates, scales and re-encodes the photo in memory (usually well under a second).
- **Photo ready:** a thumbnail (`blob:` URL, alt `Your meal photo`), the status `Photo ready. Location data removed.`,
  and `Change photo` (same button, new label) plus `Remove`. `Remove` drops the photo and revokes the URL, and the
  button goes back to `Choose photo`. Choosing another photo replaces the first one.
- **Photo can't be opened** (for example a HEIC photo in a desktop browser, a damaged file or not an image): the
  message `Castiron couldn't open this photo. Choose a JPEG or PNG, or describe the meal instead.` appears under the
  button, which reads `Choose another`, with `Describe instead` next to the message. No partial photo is kept.
- **Share sheet:** if the user closes it without choosing an app (`AbortError`), the share adds no message and no
  announcement (the copy's own `Prompt copied.` still shows). Any other failure shows `Couldn't open the share
  sheet. Save the photo instead, then attach it in your AI app.` and the fallback buttons stay where they are.
- **Copying:** success shows the status `Prompt copied.` or `Photo copied.` next to the button for 4 s. A failed
  prompt copy shows `Couldn't copy the prompt. Try again, or copy it from See the prompt.`; a failed photo copy
  shows `Couldn't copy the photo. Save it instead, then attach it in the chat.` Failures stay until the next action.
- **Save photo:** downloads the re-encoded photo as `castiron-meal.jpg` (an `<a download>` that reuses the
  thumbnail's object URL, so it is revoked with the thumbnail). No status: the browser shows its own download prompt.
- **Paste button:** `navigator.clipboard.readText()` puts the text in the box (replacing what was there) and runs
  `Find foods` at once. When reading is blocked or unsupported (`NotAllowedError`, no API, Safari's paste callout
  dismissed), focus moves to the box and a quiet hint says how to paste by hand (iPhone: `Touch and hold in the box,
  then tap Paste.`; otherwise: `Click in the box and press Ctrl+V (⌘V on a Mac).`). An empty clipboard shows
  `Your clipboard is empty. Copy the answer in your AI app first.`
- **Answer problems** (shown under the box as a `FieldError`; focus moves to the box; nothing below changes):
  - empty: `There's no answer to read yet. Paste your AI's answer into the box.`
  - over 10,000 characters (`tooLong`): `That answer is over 10,000 characters. Copy just the food list and paste it
    again.`
  - no usable line (`noFoods`): `No foods with grams or ml found in this answer. Ask your AI to answer in the
    format from the prompt, or describe the meal instead.`, with `Describe instead` next to it.
  - over 50 foods (`tooManyItems`): `That answer lists more than 50 foods. Paste up to 50 at a time.`
- **Review:** appears under the steps after `Find foods` (layout above): heading `Check the foods ({n})`, the banner,
  then B5a's Multi-Add review rows, each with the `AI estimate` chip. Rows that didn't match show B5a's
  `No match found for '{query}'` with `Search again` and `Create food`. Lines that look like foods but have no grams
  or ml, or can't be read, are counted (`Skipped 1 line.` / `Skipped {n} lines.`), and `Show skipped lines` lists
  each one as plain text with its reason (`No grams or ml` or `Couldn't read this line`). Headings, totals and chat
  around the list are dropped without comment. `Add all ({n})` counts only rows that are ready to save and is
  disabled at 0. Running `Find foods` again replaces the whole review.
- **Saving:** `Add all ({n})` saves every ready row in one write (B5a's Multi-Add save, one Undo), with
  `flags.estimated: true` and one shared `group` labelled `AI estimate` (ADR-0008 §6), then returns to the diary
  (`/food/$day`; on desktop the pane closes) and shows B5a's Undo toast. A failed write keeps the review and shows
  B5a's save error.
- **Offline:** the whole page works offline; only the assistants need a connection, inside their own apps. Castiron
  makes no network request on this page (searching Open Food Facts from a review row follows Route 3's consent
  rules).
- **After iOS reloads Castiron** while the user is in the AI app: the page opens again from the URL; the photo is
  gone (memory only, by design) and step 1 is back to `Choose photo`, but pasting and the review work as usual.
- **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** the review shows no energy (`kcal`/`kJ`) on
  any row or total, as in Multi-Add; macros stay. Nothing else on the page shows energy. The banner and the chips are
  about grams and stay in both modes.
- **Long content:** long food names wrap to two lines; the review holds up to 50 rows and scrolls with `Add all ({n})`
  sticky; the skipped list wraps each line and never scrolls sideways at 320 px.
- **Leaving the page** (Back, another tab, closing the app) discards the photo, revokes its object URL and drops the
  pasted answer. Nothing from this page is stored except the saved entries and the notice key.

### Accessibility
- **Focus order (share flow):** Back → `Choose photo`/`Change photo` → `Remove` → `Copy prompt & share photo` →
  `Copy prompt` → `Save photo` → `ChatGPT` → `Claude` → `Gemini` → `See the prompt` → answer box → `Paste` →
  `Find foods` → `Describe instead` → review (heading, rows in B5a's order, `Show skipped lines`) → `Add all ({n})`.
- **Focus order (copy-photo flow):** Back → photo buttons → `Copy photo` → the three links → `Save photo` →
  `Share photo` (when shown) → `Copy prompt` → `See the prompt` → answer box → `Paste` → `Find foods` →
  `Describe instead` → review.
- **Focus moves:** on arrival, focus goes to the `h1` (the usual route rule), or to the notice dialog's `Continue`
  when the notice shows; after `Continue` it goes to the `h1`. `Not now` and Back return to Route 3 with focus on its
  `Ask AI` button. After `Find foods`, focus moves to the review heading `Check the foods ({n})` (`tabindex="-1"`).
  After an answer problem, it moves to the answer box. The photo button keeps focus while it changes label
  (`Choose photo` → `Preparing photo…` → `Change photo`); after `Remove`, focus goes to that same button.
- **Keyboard:** every control is a native button, link or text box reached with Tab. The photo picker opens from a
  real button (React Aria `FileTrigger`). In the answer box, Enter adds a new line and Cmd/Ctrl+Enter runs
  `Find foods`. Escape closes the notice like `Not now`. The page adds no single-key shortcuts of its own (the
  `/food` ones in [`ia.md`](../ia.md) §5 still apply outside text boxes).
- **Screen readers:** each step is a `section` named by its `h2`; the visible number badge is `aria-hidden`, and the
  heading carries visually hidden text so it reads "Step 2 of 4: Copy the photo" (or "Step 2 of 3: Ask your AI").
  Statuses (`Preparing photo…`, `Photo ready. Location data removed.`, `Photo removed.`, `Prompt copied.`,
  `Photo copied.`) go through U1's polite live-region helper; share and copy failures use the assertive one. A closed
  share sheet announces nothing. Answer problems are `FieldError`s tied to the box with `aria-describedby`.
- **Names:** the thumbnail's alt text is `Your meal photo`; each assistant link reads "ChatGPT, opens in a new tab"
  (visually hidden suffix, the `↗` icon is `aria-hidden`); `Ask AI` on Route 3 is named `Ask AI about a meal photo`.
- **Review:** the banner is a `role="note"` directly after the heading, so it is read before the rows. Each row's
  accessible name includes the chip text ("Rice, white, cooked, 120 grams, AI estimate"); the chip is never the only
  cue (text, not colour). `Show skipped lines` is a disclosure button with `aria-expanded`.
- **Touch and layout:** every button and link is at least 44 × 44 px, including the three links in the `Open:` row.
  The page reflows at 320 px and at 200% zoom with no sideways scrolling. With `prefers-reduced-motion: reduce`, the
  jump to the review scrolls without animation.
