# Component Inventory (`apps/web/src/ui/`)

All interactive primitives are built on **React Aria Components (`react-aria-components` 1.23)** styled with Tailwind CSS 4 utility classes referencing [`tokens.css`](./tokens.css), with icons from `lucide-react` (18–20 px stroke 1.75) and dense time-series charts via `uplot` 1.6 (ADR-0002).

### Universal rules across all components
- **Touch targets:** Every interactive control has a minimum hit area of `44×44 px` (`--target-min`). Compact visual pills expand hit space with invisible padding or `::after` hit slop. *Reflow exception (CH-1, 2026-12-08):* in dense 7-column day strips such as the diary week strip (`NU-9`), each day link keeps the full `44×44 px` hit area at `390×844` (100% text), and below `390 px` (down to `320 px`) or at `200%` text size it shrinks horizontally with its `minmax(0, 1fr)` column while staying at least `44 px` tall and never under `24 px` wide (WCAG 2.5.8 AA), avoiding sideways scrolling.
- **Focus visibility:** One consistent focus style everywhere — `outline: 2px solid var(--focus-ring); outline-offset: 2px;` (uses React Aria `data-focus-visible`), including `TextField`, `NumberField`, `Select`, and `SetCompleteSwitch` (with `2px solid Highlight` in forced colours). Never suppress `outline` or drop to a border-only focus indicator.
- **Reduced motion:** All transitions use `motion-safe:` utilities and `--duration-*` tokens that collapse to `0.01ms` under `prefers-reduced-motion: reduce`.
- **Disabled state:** Use React Aria `isDisabled` (`data-disabled`) styled consistently with semantic tokens (`color: var(--text-disabled); background-color: var(--surface-sunken); border-color: var(--border-subtle); cursor: not-allowed;`) rather than dimming whole components with `opacity`. Opacity reduction (`0.6`) is reserved strictly for decorative icons inside disabled buttons. Per WCAG 2.2 SC 1.4.3, disabled controls are exempt from minimum contrast requirements.
- **Loading state:** Inline 16 px CSS spinner (static icon under reduced motion) + `aria-busy="true"`; button retains its width to prevent layout shift.

---

## 1. Buttons & Actions

### 1.1 `Button`
- **Anatomy:** Optional leading icon + label + optional trailing icon or spinner.
- **Variants:**
  - `primary`: `--accent` fill, `--text-on-accent` text. Max 1 per view/sheet.
  - `secondary`: `--surface-interactive` fill, `1px solid var(--border-control)`, `--text-primary` text.
  - `ghost`: transparent fill, `--text-primary` (or `--accent-text` for link-like actions).
  - `danger`: `--status-danger` fill, `--text-on-status` text (strictly destructive actions: delete account/record).
  - `soft`: `--accent-soft` fill, `--accent-text` text (for secondary emphasis like `+ Add set`).
- **Sizes:** `sm` (height 44 px hit, 36 px visual pill on desktop ≥ 1024 px only; full 44 px on touch), `md` (default, 44 px height, `1rem` text), `lg` (50 px height, onboarding/primary workout CTA).
- **States:** `default`, `hover` (`--accent-hover` / `--surface-interactive-hover`), `pressed` (`data-pressed`: `--accent-pressed` / `--surface-interactive-pressed`, `scale(0.985)`), `focus` (`2px` `--focus-ring`, `2px` offset), `disabled` (`data-disabled`), `loading` (replaces leading icon with `motion-safe:` spinner, `isPending` sets `data-pending`, `aria-busy`, `aria-disabled`, blocks repeat clicks, and announces via a polite `role="status"` live region kept mounted and empty in the DOM before the first press), `error` (not applicable directly; form errors surface near submit).
- **Shape:** `--radius-sm` (8 px).
- **React Aria primitive:** `Button` (`isPending` supported in RAC 1.x).
- **Keyboard & SR:** `Enter`/`Space` activates; `aria-busy` when pending; never put links in `<button>` (use React Aria `Link` or TanStack `Link` styled identically).
- **Touch target:** `min-h-[44px] min-w-[44px]`.

### 1.2 `IconButton` & `ToggleButton`
- **Anatomy:** Single `lucide-react` icon (20 px) centered in a square/circle container; `ToggleButton` adds active `--accent-soft` fill + `--accent-text` + `1px solid var(--accent)`.
- **Variants:** `ghost`, `secondary`, `tinted`.
- **States:** `default`, `hover`, `pressed`, `selected` (`data-selected`), `focus`, `disabled`, `loading`, `error` (n/a).
- **React Aria primitive:** `Button` (for `IconButton`) / `ToggleButton` (for binary toggles like torch, timeline view, pain flag).
- **Keyboard & SR:** Mandatory `aria-label` (never icon-only without accessible name); `aria-pressed` managed automatically by `ToggleButton`; desktop hover/focus tooltip shows label + shortcut.
- **Touch target:** `44×44 px` minimum.

---

## 2. Form Inputs & Numeric Controls

### 2.1 `TextField` & `TextArea`
- **Anatomy:** Visible `<Label>` (always above input, never placeholder-only) + optional description + input container (optional leading icon, `<Input>`/`<TextArea>`, optional clear `IconButton` or trailing suffix) + inline `<FieldError>`.
- **Variants:** `default`, `search` (rounded `--radius-full` or `--radius-md` with leading `Search` icon + trailing clear button), `password` (with show/hide `ToggleButton`, `aria-label="Show passphrase"`), `multiline` (`TextArea`, auto-grow up to 6 rows).
- **States:** `default` (`--surface-raised`, `1px solid var(--border-control)`), `hover` (`--border-strong`), `pressed` (n/a), `focus` (unified `outline: 3px solid var(--focus-ring); outline-offset: 2px;`), `disabled` (`--surface-sunken`, `--text-disabled`, `--border-subtle`), `loading` (trailing spinner for search/prelogin), `error` (`2px solid var(--status-danger)`, error icon + `--status-danger-text` message below).
- **React Aria primitive:** `TextField`, `Label`, `Input` / `TextArea`, `Text slot="description"`, `FieldError` (or `SearchField` for search bars).
- **Keyboard & SR:** `FieldError` automatically wired via `aria-describedby` and `aria-invalid="true"`; `SearchField` clears on `Escape`. Font size is always `≥ 1rem` (16 px) to prevent iOS Safari zoom.
- **Touch target:** Input height `44–48 px`; clear/toggle buttons inside are `44×44 px`.

### 2.2 `NumberField` & `Stepper`
- **Anatomy:** Label + `[ − ]` decrement button + centered tabular `<Input inputMode="decimal">` + optional unit suffix (`g`, `kg`, `ml`, `kcal`) + `[ + ]` increment button + optional quick-chip row (`+0.5`, `+1`, `+2.5`).
- **Variants:** `inline` (compact stepper for servings/reps), `full` (form field with label & description).
- **States:** `default`, `hover`, `pressed`, `focus`, `disabled`, `loading` (n/a), `error` (out-of-range validation message or confirmation warning).
- **React Aria primitive:** `NumberField`, `Group`, `Button slot="decrement"`, `Input`, `Button slot="increment"`, `Label`, `FieldError`.
- **Keyboard & SR:** `ArrowUp`/`ArrowDown` step by increment; `PageUp`/`PageDown` step by 10×; `Home`/`End` jump to min/max; `aria-valuenow`/`aria-valuetext` announced with unit.
- **Touch target:** Decrement and increment buttons are each `44×44 px`; input is `min-h-[44px]`.

### 2.3 `WorkoutNumberPad` (No-OS-keyboard numeric sheet for TR-3)
- **Purpose:** Lets lifters adjust weight, reps, or RIR/RPE one-handed in the gym **without triggering the iOS software keyboard**.
- **Anatomy:**
  - Top bar: active cell summary (`"Barbell Bench Press · Set 2 · Weight"`), quick unit toggle (`kg | lb` pill, TR-6), Plate Math shortcut icon (when barbell), and `Hide` button.
  - Quick-nudge strip: 4 buttons tailored to field:
    - Weight: `−5`, `−2.5` (or exercise `defaultIncrement`), `+2.5`, `+5`
    - Reps: `−2`, `−1`, `+1`, `+2`
    - RIR/RPE: direct chips `0`, `1`, `2`, `3`, `4+` (or `6`–`10` in 0.5 steps for RPE)
  - 3×4 large keypad grid: `1–9`, `.` (weight only) / `±` (bodyweight assistance), `0`, `⌫`, plus right-column primary actions `Next field` (Weight → Reps → RIR) and `Done & ✓` (saves and completes the set in one tap!).
- **States:** `default`, `hover`, `pressed` (instant 75 ms surface darken), `focus`, `disabled` (e.g. `.` disabled for integer reps), `loading` (n/a), `error` (inline shake-free notice if negative on non-bodyweight lift).
- **Primitive & focus management:** **Hand-rolled bottom-docked tray with `role="group"`** (`aria-label="Set value keypad"`), **not** a React Aria `Popover` (RAC `Popover` anchors beside a trigger rather than docking to the viewport edge). On open, focus moves into the tray (first logical control / close); `Tab` order stays scoped within the active set row and tray; `Escape` or `Done` closes the tray and returns focus to the originating weight/reps cell. The logger container adds dynamic bottom padding equal to the tray height and scrolls the active set row into view so it always stays visible above the tray. On desktop `≥ 1024 px`, direct keyboard typing in set cells is default and this tray is optional.
- **Keyboard & SR:** Full physical keyboard support (digits, Backspace, Tab, Enter); each key has explicit label (`aria-label="Add 2.5 kg"`, `"Backspace"`).
- **Touch target:** Keypad buttons `≥ 52 px` tall, full column width; nudge chips `≥ 44 px` tall.

### 2.4 `Select` & `ComboBox`
- **Anatomy:** Label + trigger button displaying selected value + `ChevronDown` icon → popover `ListBox` with `ListBoxItem` rows (check icon on selected).
- **Variants:** `Select` (serving units, meal sections, progression rule, weekday, life stage), `ComboBox` (muscle/equipment filter, exercise search picker).
- **States:** `default`, `hover`, `pressed`, `focus`, `disabled`, `loading` (skeleton rows in popover), `error` (`--status-danger` border + `FieldError`).
- **React Aria primitive:** `Select` / `ComboBox`, `Button`, `SelectValue`, `Popover`, `ListBox`, `ListBoxItem`.
- **Keyboard & SR:** Typeahead search, `ArrowUp`/`ArrowDown`, `Enter`/`Space` select, `Escape` closes and restores focus to trigger.
- **Touch target:** Trigger `min-h-[44px]`; every `ListBoxItem` `min-h-[44px]`.

### 2.5 `Switch` & `Checkbox` (including iOS Taptic Set Switch)
- **Anatomy:**
  - Standard `Switch`: 48×28 px pill track + 22 px thumb inside a 44 px tall label row.
  - Standard `Checkbox`: 22×22 px rounded box (`--radius-xs`) inside a 44×44 px hit area + label.
  - **iOS Taptic Set-Complete Switch (`SetCompleteSwitch`):** Per ADR-0001 §4 and ARCH §3.6, uses **one unambiguous structure**:
    - A `<label class="relative inline-flex h-[44px] w-[44px] items-center justify-center ...">` styled as the `✓` box (with the visual check glyph marked `<span aria-hidden="true">✓</span>` so screen readers never read `"check mark"`).
    - Inside it, a native `<input type="checkbox" switch>` **absolutely positioned** over the full `44×44 px` hit area (`position: absolute; inset: 0; width: 44px; height: 44px; opacity: 0; margin: 0; cursor: pointer;`).
    - Focus ring is drawn on the `<label>` via `label:has(input:focus-visible)` using the unified `outline: 3px solid var(--focus-ring); outline-offset: 2px;`.
    - Accessible name comes solely from `aria-label` on the `<input>` (e.g., `aria-label="Complete set 2, 80 kg by 8 reps"`).
    - Announces as `"switch"` where the HTML `switch` attribute is supported (iOS/Safari 18+) and as `"checkbox"` elsewhere — both are acceptable.
    - **Unverified:** whether tapping the overlaid `<input type="checkbox" switch>` / `<label>` fires iOS Taptic feedback reliably in standalone mode remains **unverified** (ARCH §19 #10; B6 verifies on a real iPhone).
- **States:** `default`, `hover`, `pressed`, `selected` (`--status-success` for set complete, `--accent` for settings switches), `focus`, `disabled`, `loading` (n/a), `error` (red border + `FieldError` for required acknowledgements like below-floor consent).
- **React Aria primitive:** `Switch` and `Checkbox` for all standard forms; native `<input type="checkbox" switch>` + `<label>` specifically for `SetCompleteSwitch` (with `aria-label="Complete set 2, 80 kg by 8 reps"`).
- **Keyboard & SR:** `Space` toggles; announces checked/unchecked state clearly.
- **Touch target:** `44×44 px` minimum.

---

## 3. Navigation, Layout & Overlays

### 3.1 `Tabs` & `SegmentedControl`
- **Anatomy:**
  - `Tabs`: horizontal `TabList` with bottom accent indicator bar (`3px` `--accent`) + `TabPanel` (used on Add Food: `Search · Recent · Frequent · Mine · Quick`, Progress sub-views, Food Library).
  - `SegmentedControl`: pill-track `--surface-sunken` container with sliding/selected `--surface-raised` segment (used for Diary `Sections | Timeline`, `Remaining | Consumed`, chart ranges `7D | 30D | 90D | All`, `Metric | Imperial`).
- **States:** `default`, `hover`, `pressed`, `selected` (`--text-primary` semibold + indicator/raised pill), `focus`, `disabled`, `loading` (n/a), `error` (n/a).
- **React Aria primitive:** `Tabs`, `TabList`, `Tab`, `TabPanel`; `ToggleButtonGroup` (`selectionMode="single"`, `disallowEmptySelection`) for `SegmentedControl`.
- **Keyboard & SR:** `ArrowLeft`/`ArrowRight` (and `ArrowUp`/`ArrowDown`, `Home`/`End`) move focus **and immediately select** across both `Tabs` and `SegmentedControl` (APG radio pattern); `role="tablist"` / `role="radiogroup"`. `SegmentedControl` accepts either `aria-label` or `aria-labelledby`.
- **Touch target:** Every tab/segment `min-h-[44px]`. On 390 px screens, > 4 tabs horizontally scroll with visible fade cues (never squish labels below readable size).

### 3.2 `Card`, `PageHeader` & `TodayCard`
- **`Card` anatomy (Graphite Grid):** `--surface-raised` container, `1px solid var(--border-subtle)`, `--radius-md` (10 px), `--shadow-sm`, `p-3 lg:p-5` (12 px phone / 20 px desktop). Header wraps cleanly (`flex-wrap`, `[overflow-wrap:anywhere]`, never `truncate`): title (`h2`/`h3`, `font-bold tracking-[var(--tracking-tight)]`) comes first, and up to three header action buttons wrap beneath on narrow viewports with zero title clipping at 320 px. Optional `headerVariant="banded"` renders a recessed `--surface-sunken` header band separated by a 1 px `--border-subtle` hairline.
- **`Card` variants:** `default` (static), `interactive` (entire card is a link/button with hover border `--border-strong`), `compact` (summary tiles), `highlight` (`3px` lavender `--accent` left bar with `data-highlight="true"`, switching to `3px solid Highlight` in forced colours, used for active workouts, install/kit-check notices, and progression callouts).
- **`ListGroup` & `ListRowContent`:** Section headings use the caps micro-label style (`--text-2xs`, `700`, uppercase, `--tracking-caps`, `--text-tertiary`); list rows are `min-h-[52px]` with `tabular-nums`.
- **`PageHeader` (`ui/PageHeader.tsx`):** Wrapping screen header rendering the page's single `<h1>` (`font-bold tracking-[var(--tracking-tight)]`, never truncated), optional subtitle, optional 44×44 back link with accessible name, up to two actions (`actionsLayout: 'inline' | 'stacked-mobile'`), optional `below` slot, and optional `sticky` header bar.
- **States:** `default`, `hover` (interactive only), `pressed` (interactive only), `focus`, `disabled`, `loading` (skeleton shimmer/pulse respecting reduced motion), `error` (inline retry state inside card).
- **React Aria primitive:** `<section aria-labelledby={titleId}>` for static cards; `Link` or `Button` wrapper for interactive cards (never nest buttons inside clickable cards — use stretched-link pattern or explicit header action).
- **Keyboard & SR:** Clear heading hierarchy (`h1` in `PageHeader`, `h2` per Today card); `TodayCard` conforms to `ARCH §3.4` registry `{ id, order, Component }`.
- **Touch target:** Header actions & back links `≥ 44×44 px`.

### 3.3 `Sheet` (Bottom Sheet / Desktop Side Drawer) & `ModalDialog`
- **Anatomy:** Dimmed `--backdrop-scrim` + container (`--surface-overlay`, `--shadow-lg`). Inner `<Dialog>` and scroll container both carry `min-h-0` so long content scrolls inside the sheet/modal without overflowing the viewport.
  - **Mobile (`< 768 px`):** Bottom sheet (`--radius-lg` top corners, top drag handle decorative, sticky header with title + `44×44 px` Close button, scrollable body, sticky footer padded by `--safe-bottom`).
  - **Desktop (`≥ 768 px`):** Centered modal (`max-w-[520px]`, `--radius-lg`) or right-hand drawer (`w-[440px]`, full height) for editors like Food Serving or Plate Calculator.
- **Variants:** `sheet`, `modal`, `alert` (`AlertDialog`, `role="alertdialog"`, non-dismissable by scrim click for destructive actions like Delete Account, Reset Account, Discard Workout).
- **States:** `default` (open), `loading` (disabled primary CTA + spinner while Argon2id/API runs), `error` (inline error banner inside dialog body).
- **React Aria primitive:** `ModalOverlay`, `Modal`, `Dialog`, `Heading slot="title"`.
- **Keyboard & SR:** Automatic focus trap, inert background, `Escape` closes (except during non-cancellable commit), focus returns to triggering control on close.
- **Touch target:** Close & footer buttons `≥ 44 px` tall.

### 3.4 `Toast` & `UndoToast`
- **Anatomy:** High-contrast floating pill/card (`--surface-overlay`, `1px solid var(--border-strong)`, `--shadow-md`, `z-index: var(--z-toast)`) with status icon, concise 1-line message (`"Entry deleted"`), optional action button (`Undo`, `Restart`), and dismiss `×` button.
- **Variants:** `neutral`, `success`, `undo` (default auto-dismiss **≥ 8 seconds** with a hard floor of **5 seconds** per PRD NU-2; timer pauses on pointer hover AND while focus is inside the toast; a device-local setting **"Keep undo messages until I dismiss them"** stored in `localStorage['castiron.toast.persist']` via `apps/web/src/lib/storage.ts` — hook in U1, toggle rendered in Settings → General by B8 — disables auto-dismiss entirely for touch and screen-reader users per WCAG 2.2.1), `update` (`"Update ready"` + `Restart`, persistent until acted on or dismissed, suppressed during active workout).
- **States:** `default`, `hover` (pauses auto-dismiss), `focus` (pauses auto-dismiss while focus is inside the toast), `pressed`, `loading` (n/a), `error` (assertive toast for failed write).
- **React Aria primitive:** Custom lightweight queue backed by `aria-live="polite"` (or `assertive` for errors) + React Aria `Button` for Undo/Close (avoids extra bundle weight; keeps initial JS ≤ 200 KB).
- **Keyboard & SR:** Never steals focus on appear. On desktop, `Cmd/Ctrl + Z` invokes the visible Undo toast action **except** when focus is inside a **text-entry control** (a `<textarea>`, a `[contenteditable]` element, or an `<input>` that accepts typed text: `text`, `search`, `email`, `url`, `tel`, `password`, `number`, or any `<input>` with `inputMode="decimal"` or `"numeric"`), where native text undo runs instead; anywhere else — including a checkbox/switch such as `SetCompleteSwitch` — `Cmd/Ctrl + Z` runs the visible Undo. `Escape` dismisses the toast.
- **Touch target:** Action and dismiss buttons `44×44 px`.

### 3.5 `Banner`
- **Anatomy:** Inline full-width alert card (`--radius-md`, `1px solid var(--border-subtle)`, `3px` left semantic border + `-soft` background + icon + text + optional 1–2 action buttons + optional dismiss).
- **Variants:** `info` (iOS Install guide, warm-up progress), `warning` (offline when network action requested, `"Check the label"`, below-BMR caution), `danger` (sync `needsAttention` error), `readonly` (`"Update Castiron to edit this"` for records with newer schema `v`, ARCH §4.7), `wellbeing` (calm neutral `--surface-sunken` for 14-day low-intake check-in WB-5).
- **States:** `default`, `hover`/`focus` on actions, `disabled`, `loading` (e.g. retrying sync).
- **React Aria primitive:** `<div role="status">` (polite) or `<div role="alert">` (urgent errors) with React Aria `Button`/`Link`.
- **Touch target:** Buttons `≥ 44×44 px`.

---

## 4. Domain Components (Castiron-Specific)

### 4.1 `SyncBadge` (TD-3, ARCH §7.6)
- **Anatomy:** Compact clickable pill showing state icon (16 px) + short label. **[`content.md`](./content.md) §4.1 is the single source of truth for all 8 state labels and expanded copy** — never duplicate or diverge from those strings here.
- **Visual mapping (`useSyncStatus().state`):**
  - `localOnly`: `HardDrive` icon, `--text-secondary`
  - `upToDate`: `CloudCheck` icon, `--status-success-text`
  - `syncing`: `RefreshCw` icon (rotates unless reduced motion), `--status-info-text`
  - `offline`: `CloudOff` icon, `--text-secondary`
  - `retrying`: `RefreshCw` icon, `--status-warning-text`
  - `signedOut`: `LogIn` icon, `--status-warning-text`
  - `needsAttention`: `AlertTriangle` icon, `--status-danger-text`
  - `updateRequired`: `ArrowUpCircle` icon, `--status-warning-text`
- **States:** `default`, `hover`, `pressed`, `focus`, `disabled` (n/a), `loading` (`syncing`), `error` (`needsAttention`).
- **React Aria primitive:** `Button` + `Popover` (shows last sync time, pending outbox count, `"Sync now"` button, and link to `/account` or `/diagnostics`).
- **Keyboard & SR:** `aria-live="polite"` region announces transitions using the exact short label and expanded detail from [`content.md`](./content.md) §4.1 (for example, `"Synced — All changes encrypted and backed up."` or `"Offline · 2 saved — Changes are saved on this device and will sync when you're back online."`); errors announce politely unless user-triggered.
- **Touch target:** `min-h-[44px] min-w-[44px]`.

### 4.2 `DateStrip` & `DayPicker` (NU-1)
- **Anatomy:** `[ ‹ ]` Previous day button + centered current day button (`"Today · Sun, 6 Dec"` with `Calendar` icon, opens month popover) + `[ › ]` Next day button + conditional `"Today"` jump pill when viewing another date. Touch-swipe left/right on the strip changes day by ±1.
- **States:** `default`, `hover`, `pressed`, `focus`, `disabled` (future dates allowed for planning food/workouts, so never blocked), `loading`, `error`.
- **React Aria primitive:** `Button` controls + `DialogTrigger` → `Popover` → React Aria `Calendar` (`CalendarGrid`, `CalendarCell`).
- **Keyboard & SR:** `[` / `]` switch days globally; inside `Calendar`, full arrow-key grid navigation; day change announces `"Viewing Saturday, December 5"` via polite live region.
- **Touch target:** Prev/Next buttons `44×44 px`; Calendar cells `44×44 px`.

### 4.3 `MacroSummary` (TD-1, NU-1, WB-1, WB-2)
- **Anatomy:**
  - **Hard non-colour label rule:** Every macro bar, energy ring segment, and totals line **always** displays its explicit text label (`Protein` / `P`, `Carbs` / `C`, `Fat` / `F`, `Fiber`, or the user's energy unit `kcal` / `kJ`) alongside the colour token so colour is never the sole signal.
  - **Standard mode:**
    - Left/Top: **Energy ring** (hand-rolled SVG marked `data-ui="energy-ring"` with `.ring-track` and `.ring-fill`, `88px` diameter, `8px` stroke, `--macro-energy` fill, switching to `--nutrition-over` neutral slate when intake > target) with center tabular figure (`640` + `"kcal left"` or `"1,560 / 2,200 kcal"` — tapping toggles Remaining ↔ Consumed per TD-1).
    - Right/Below: 3 horizontal progress bars (`data-ui="progress-track"` / `data-ui="progress-fill"`) for **Protein** (`--macro-protein`), **Carbs** (`--macro-carbs`), and **Fat** (`--macro-fat`), each showing its text label + `142 / 165 g` + `23 g left` (or `+12 g above` in `--nutrition-over-text`).
  - **Numbers-light mode (WB-2):** Follows [`content.md`](./content.md) §3.3 — omits the Energy ring and all energy figures; replaces the energy hero with the **Protein** bar (`--macro-protein`), alongside Carbs/Fat/Water bars and meal count.
  - **Targets Off mode (TG-4):** Shows consumed totals cleanly with no target bars or remaining subtractions (`"1,840 kcal · 148 g P · 190 g C · 56 g F"`, or macros-only in Numbers-light).
- **States:** `default`, `hover` (on Remaining/Consumed toggle), `pressed`, `focus`, `disabled`, `loading` (skeleton bar), `error` (n/a).
- **React Aria primitive:** `ToggleButton` for Remaining/Consumed switch; **React Aria `Meter` (or `ProgressBar`)** for each macro/energy bar with `value={Math.min(consumed, target)}` and `maxValue={target}` so `aria-valuenow` **never exceeds `aria-valuemax`**. When over target, the bar renders full in calm `--nutrition-over` slate while visible text states the real totals (`"2,300 / 2,100 kcal · Over by 200 kcal"`, hidden in Numbers-light).
- **Keyboard & SR:** Single summary `aria-label` on the energy ring (`"Calories: 1,560 of 2,200 kilocalories consumed, 640 remaining"`, or `"2,300 of 2,100 kilocalories consumed, over by 200 kilocalories"`).
- **Touch target:** Toggle button `min-h-[44px]`.

### 4.4 `FoodRow` & `ProvenancePill` (FD-1, FD-4, NU-1, NU-8)
- **Anatomy:**
  - Optional leading selection `Checkbox` (multi-select mode NU-8).
  - Main area (2 lines max): Line 1 = Food name (`--text-base`, medium) + inline `ProvenancePill` (`USDA`, `Branded`, `OFF`, `Custom`, `Recipe`, `Meal`) + optional `"Check the label"` warning pill (`--status-warning-soft` + `AlertTriangle` 12 px, FD-4). Line 2 = Brand (if any) · serving (`"150 g · 1 breast"`) · macro snippet (`"P 46 · C 0 · F 5"`).
  - Right column: Energy (`"248 kcal"`, hidden in Numbers-light mode) + optional **`+` 1-tap quick-log `IconButton`** (in Search/Recent/Frequent lists — enables ≤ 2–3 tap logging!).
- **States:** `default`, `hover` (`--surface-interactive`), `pressed`, `focus`, `selected` (`--surface-selected`), `disabled`, `loading` (row skeleton), `error` (read-only lock icon if newer schema `v`).
- **React Aria primitive:** `ListBoxItem` or `GridListItem` (in search/recents) / interactive list row with React Aria `Button` for quick-log `+` and `Checkbox` for multi-select.
- **Keyboard & SR:** Row click opens serving/edit sheet; separate `+` button has `aria-label="Quick add Chicken breast, 150 grams"`; provenance pill expands full source name for SR (`aria-label="Source: USDA Foundation"`).
- **Touch target:** Row `min-h-[56px]`; quick-log `+` button `44×44 px`.

### 4.5 `SetRow` (TR-3, TR-5, TR-6, TR-7, PG-6)
- **Anatomy:** Horizontal grid row inside an exercise card's set list (`container-type: inline-size; container-name: set-list;` on the list; `data-ui="set-row"`, `data-completed="true|false"` for forced-colors support). Every stage uses **one single set of column minimums and one gap (`0.25rem`)**:
  - **Col 1 (`44px` fixed):** Set badge button (`W` warm-up, `1..N` working, `D` drop, `F` failure; plus small pain dot if `pain: true`) — tap opens set-type & pain popover (PG-6).
  - **Col 2 (`minmax(3.25rem, 1fr)` in Stage 0):** `Previous` (`"100×10"` or `"—"` in `--text-tertiary`, `--text-sm`). Tap copies Previous into this row if empty.
  - **Col 3 (`minmax(3.5rem, 1fr)`):** Weight cell button (or inline input on desktop) showing prefilled load (`"102.5"` in `--text-secondary` when unedited suggestion, `--text-primary` once edited/completed). Tap opens `WorkoutNumberPad` on mobile.
  - **Col 4 (`minmax(3rem, 1fr)`):** Reps (or Time/Distance per `TrackingMode`, TR-7) cell.
  - **Col 5 (optional, `minmax(2.75rem, 1fr)`):** RIR or RPE cell (shown only when `settings.training.effort !== 'off'`).
  - **Col 6 (`44px` fixed):** `SetCompleteSwitch` (native `<input type="checkbox" switch>` overlaid at `44×44 px` per §2.5).
- **Container widths & single-source reflow arithmetic (WCAG 1.4.10):**
  - **Real set-list container widths** (confirmed against `docs/design/mockups/workout-logger.html`):
    - **iPhone `390 px`:** `390 − 32` (`16 px × 2` content padding) `− 24` (`12 px × 2` card padding) `− 2` (`1 px × 2` card borders) = **`332 px`**.
    - **Narrow `320 px` (`< 360 px` tightened padding):** `320 − 24` (`12 px × 2` content padding) `− 14` (`7 px × 2` card padding) `− 2` (`1 px × 2` card borders) = **`280 px`**.
    - **Desktop `1440 px` logger pane:** `1440 − 240` (sidebar) `− 420` (inspector) `− 32 − 26` = **`722 px`** (`306 px` at `1024 px` desktop split).
  - **Threshold formula:** Each stage engages before the layout it replaces can overflow, even at iOS xSmall (`14 px` root = `0.875×`): `threshold = (replaced rem total) + (fixed px parts / 14)`, rounded up to the next `0.25rem`.
  - **At `390 px` 1× (`16 px` root):** Stage 0 needs `88 px + 13.75rem (220 px) = 308 px ≤ 332 px` (**24 px to spare**), and `332 / 16 = 20.75rem > 20.25rem`, so the full 6-column row displays cleanly at default iPhone text size.

  | Stage | Columns on primary line | Sum of column minimums | Gaps (`0.25rem` each) | Total (`px + rem`) | Container-query threshold | Engage at `332 px` | Engage at `280 px` |
  |---|---|---|---|---|---|---:|---:|
  | **0** (default) | Set, Prev, Weight, Reps, RIR, ✓ | `88 px + 12.5rem` (`3.25 + 3.5 + 3 + 2.75`) | `5 × 0.25 = 1.25rem` | `88 px + 13.75rem` (`308 px` @ 1×) | `> 20.25rem` | `0.875×` (default) | — |
  | **1** (`Prev` → sub-line) | Set, Weight, Reps, RIR, ✓ | `88 px + 9.25rem` (`3.5 + 3 + 2.75`) | `4 × 0.25 = 1.00rem` | `88 px + 10.25rem` (`252 px` @ 1×) | `≤ 20.25rem` (`13.75 + 88/14 = 20.04`) | `1.025×` | `0.875×` (default) |
  | **2** (`Prev` + `RIR` → sub-line) | Set, Weight, Reps, ✓ | `88 px + 6.50rem` (`3.5 + 3`) | `3 × 0.25 = 0.75rem` | `88 px + 7.25rem` (`204 px` @ 1×) | `≤ 16.75rem` (`10.25 + 88/14 = 16.54`) | `1.240×` | `1.045×` |
  | **3** (wrapping) | `display: flex; flex-wrap: wrap` (never overflows sideways) | `min(col, 100%)` | `0.25rem` | Wraps across lines | `≤ 13.75rem` (`7.25 + 88/14 = 13.54`) | `1.510×` | `1.275×` |

  - Verified with `node docs/design/tools/setrow-reflow.mjs` across `722 / 332 / 306 / 280 px` from `0.875×` to `3.0×` (`0.005` steps): **0 px overflow** on every row, cell, and page. Real iPhone Dynamic Type response to `rem` container queries remains **unverified** until K5.
- **States:** `default` (planned/prefilled), `completed` (`--status-success-soft` row tint, solid `--status-success` ✓, forced-colors `Highlight`), `active-editing` (unified `3px` `--focus-ring` with `2px` offset on active cell), `hover`, `pressed`, `focus`, `disabled` (read-only newer schema `v`), `loading` (n/a — optimistic local write < 100 ms), `error` (inline validation tint on invalid negative/NaN).
- **React Aria primitive:** Set badge uses `MenuTrigger` + `Menu`; Weight/Reps/RIR cells use `Button` (mobile tray trigger) or `Input` (desktop); completion uses `SetCompleteSwitch` (§2.5). Swipe-left (mobile) or row menu deletes set with UndoToast.
- **Keyboard & SR:** Logical tab order: Set Type → Weight → Reps → [RIR/RPE] → Complete Set. `Cmd/Ctrl + Enter` inside Weight/Reps/RIR completes the focused set directly. While focus is on `SetCompleteSwitch` (a native `<input type="checkbox" switch>`), single-key shortcuts and `g`-chords are suppressed per [`ia.md`](./ia.md) §5, while `Cmd/Ctrl + Z` still runs the visible Undo toast (because a checkbox is not a text-entry control). Each cell announces context (`"Set 2 weight in kilograms, suggested 82.5"`).
- **Touch target:** Row height `min-h-[48px]`; every interactive column `≥ 44 px` tall and wide.

### 4.6 `ActiveWorkoutBar` & `RestTimerBar` (TR-4, ARCH §3.4 & §3.6)
- **Anatomy:** Unified floating bar (`height: 56px`, `--surface-overlay`, `1px solid var(--border-strong)`, `--shadow-md`, `3px` top progress track in `--accent` while rest timer runs):
  - **Workout only (off logger):** Accent pulsing dot (static under reduced motion) + workout title + elapsed timer (`"Upper A · 28:14"`) + `"Return"` button.
  - **Rest timer running (on logger):** Countdown (`"1:45"`, `--text-xl`, bold tabular) + `"−15s"`, `"+15s"`, `"Skip"` buttons + muted note `"Alerts stay on while app is open"`.
  - **Rest timer running (off logger):** Left tap target (`"Upper A"`) + right compact countdown (`"1:45"`) + `"+15s"` + `"Skip"`.
  - **Update waiting during workout:** Subtext swaps to `"Update installs after your workout"`.
- **States:** `default`, `running`, `paused` (shows `Resume`), `completed` (brief 3 s `"Rest complete"` success banner + Web Audio chime + switch haptic), `hover`, `pressed`, `focus`.
- **React Aria primitive:** `<aside aria-label="Active workout and rest timer">` with React Aria `Button` controls and a dedicated `aria-live="polite"` announcer that fires ONLY on **start**, **10 seconds remaining**, and **done** (never every second, per ARCH §16).
- **Touch target:** Every button `≥ 44×44 px`.

### 4.7 `ChartContainer` (PR-6, ARCH §16, ADR-0002)
- **Anatomy:**
  - Header: Chart title + optional `"Estimate"` badge + time-range `SegmentedControl` (`7D | 30D | 90D | 1Y | All`).
  - Plain-English **Text Summary** directly above or below the plot (e.g., `"30-day average: 2,185 kcal/day (target 2,200 kcal). 26 of 30 days logged."`).
  - Plot canvas (`uPlot` 1.6 for dense time-series ≥ 14 points; lightweight hand-rolled SVG for 7-day bars, rings, and sparklines; marked `data-ui="chart-canvas"`) with interactive hover/touch crosshair readout bar (never floating tooltips that obscure fingers on mobile).
  - **Hard non-colour rule:** No series may ever rely on colour alone. Every plotted series must pair its token colour with a distinct stroke dash pattern or point marker shape (per [`tokens.md`](./tokens.md) §2), plus the plain-English text summary and data-table view.
  - Legend showing matching line dash pattern + marker shape + colour swatch.
  - Footer control: **`Show data table`** `ToggleButton` (`Table` icon) that swaps or expands an accessible React Aria `Table` of exact date/value rows.
- **States:** `default`, `empty` (calm illustration-free message explaining what data unlocks the chart, e.g., `"Log 2 weigh-ins to see your weight trend"`), `loading` (fixed-height skeleton to avoid CLS), `error` (fallback to data table), `focus` (keyboard-accessible table toggle & range selector).
- **React Aria primitive:** `ToggleButtonGroup` (range), `ToggleButton` (table toggle), `Table` / `TableHeader` / `Column` / `TableBody` / `Row` / `Cell` for the data table.
- **Keyboard & SR:** Canvas has `role="img"` and `aria-label` pointing to the text summary; keyboard users can switch ranges and inspect every datum via the data table.
- **Theme & contrast updates:** `ChartContainer` observes `data-theme` and `data-contrast` changes on `<html>` (`MutationObserver`) and `matchMedia('(prefers-color-scheme: dark)')` / `matchMedia('(prefers-contrast: more)')` changes, re-reading CSS custom properties and redrawing the uPlot canvas automatically while cleaning up observers/listeners on unmount.
- **Touch target:** Range segments and table toggle `≥ 44 px` tall.

### 4.8 `MuscleMapSVG` (TR-1, PR-3, ADR-0006 §4)
- **Anatomy:** Recognised front + back anatomical male body SVG derived from `react-native-body-highlighter` v3.2.0 (MIT, `Copyright (c) 2022 ELABBASSI Hicham`, recorded in `docs/DATA_LICENSES.md` and `DATA_ATTRIBUTIONS`), vendored into a lazy chunk (`muscle-map/bodyArt.ts` + `muscle-map/MuscleMapCanvas.tsx`, zero external images, zero initial-route impact, container-sized loading placeholder for CLS = 0). Maps all 17 `free-exercise-db` muscles: upstream `obliques` is combined into `abdominals`; `upper-back` splits into `lats` (latissimus dorsi plus its functional partner teres major, `left[1], left[2], right[2], right[1]`) and `middle-back` (infraspinatus and teres minor region only, `left[0], right[0]`, as the art has no separate rhomboid or mid-trapezius region); and `gluteal` splits into `abductors` (gluteus medius, `left[0], right[0]`) and `glutes` (gluteus maximus, `left[1], right[1]`). Regions with no catalog muscle (`head`, `hair`, `hands`, `feet`, `knees`, `ankles`, `tibialis`) render as unhighlighted neutral grey body base (`--muscle-body`, equal to `--muscle-0`) framed by `--muscle-stroke`.
- **Responsive sizing (WCAG 1.4.4):** The figure row uses `container-type: inline-size` with explicit `min(21rem, width-derived)` figure geometry (`min-width: 0`, `max-width: 100%`) shared with the placeholder so desktop figures reach ≥ 300 px tall at 1440+ while shrinking cleanly with zero horizontal overflow at 320 px and 200% text size.
- **Modes:**
  - **Exercise detail, Logger panel & Finish summary (TR-1, TR-9):** Highlights `primaryMuscles` in warm red (`--muscle-primary`) and `secondaryMuscles` in lighter amber/yellow (`--muscle-secondary`) on a neutral grey body (`--muscle-body`) with solid fills (no hatching or SVG patterns; primary ≥ 3:1 and secondary ≥ 2:1 against body, ≥ 4.5:1 / ≥ 3:1 in HC, primary vs secondary ≥ 1.5:1) paired with a visible colour-key legend below.
  - **Volume / Freshness heatmap (PR-3) & Routine preview:** Shades each muscle across the 5-step warm `--muscle-0..4` ramp (neutral grey → yellow/amber → orange → red in all four themes, darker = more volume in Light and brighter = more volume in Dark) by weekly hard sets, session preview sets, or estimated freshness %; renders a compact built-in `No sets … More sets` colour key unless `showLegend={false}` (as in `VolumeDetail`, which supplies its own set-range / freshness legend). Tapping a muscle highlights its row in the accompanying muscle breakdown table.
- **Forced colours (`@media (forced-colors: active)`):** Uses OS system colours only (no `ButtonFace`, no hatching/patterns) plus shape/stroke-weight cues; legend swatch forced-colour rules live in eagerly imported `MuscleMapLegend.css` so colour keys never flash empty boxes before the lazy canvas chunk arrives:
  - Roles: idle `Canvas` with thin `0.75px CanvasText`; primary solid `Highlight` fill with `1.5px CanvasText`; secondary `Canvas` fill with bold `2.5px Highlight` outline (matched on legend swatches).
  - Heat tiers 0–4: tier 0 hollow `Canvas` + `0.75px CanvasText`; tier 1 hollow `Canvas` + `2.25px Highlight`; tier 2 filled `GrayText` + `1px CanvasText`; tier 3 filled `LinkText` + `1.5px CanvasText`; tier 4 filled `Highlight` + `2.5px CanvasText` (mirrored on both built-in heat key and `VolumeDetail` legend swatches with `forced-color-adjust: none`).
- **States:** `default`, `hover`/`focus`/`selected` (two-tone selection halo: `4.75px var(--surface-raised)` under-stroke + `2.5px var(--text-primary)` top ring, or `5px Canvas` + `2.5px CanvasText` in forced colours, clearing ≥ 5.19:1 on every heat tier and role across all themes), `empty` (unhighlighted base or all `--muscle-0`).
- **Keyboard & SR:** Interactive muscle regions are focusable `role="button"` targets with `Enter`/`Space` activation and visible two-tone focus rings when standalone (outer container uses `role="group"`), or pointer shortcuts paired with the keyboard-accessible muscle table when wrapped in `aria-hidden="true"` (as in `VolumeDetail`). Always paired with a full text list/table so colour/SVG is never the sole cue.
- **Touch target:** Table rows below are `≥ 44 px` tall for reliable touch selection of small muscles like forearms/calves.

### 4.9 `EmptyState`, `LoadingSkeleton`, `ErrorState` & `ReadOnlyGuard`
- **EmptyState:** Concise heading (`"No workouts logged yet"`), 1-sentence calm explanation, and 1 primary CTA (`"Start a workout"`). No cartoon illustrations or guilt copy.
- **LoadingSkeleton:** Neutral `--surface-sunken` rounded blocks matching final layout height to keep CLS = 0. Static under `prefers-reduced-motion: reduce`.
- **ErrorState:** Clear plain-language cause + `"Try again"` button + subtle `"Open diagnostics"` link for unexpected storage/worker errors.
- **ReadOnlyGuard (ARCH §4.7):** Wraps any synced record whose schema version `v` exceeds this client's known version. Renders a top `Banner` (`variant="readonly"`): `"Update Castiron to edit this — this item was saved by a newer version of Castiron."` with a `"Check for update"` button, and sets all edit inputs to `isReadOnly` / `isDisabled`.

### 4.10 `KeyboardShortcutsDialog` (PL-7, WCAG 2.1.4)
- **Anatomy:** Centered `ModalDialog` opened by `?` or sidebar footer button.
  - **Top control (WCAG 2.1.4):** A React Aria `Switch` labelled **"Keyboard shortcuts"** (default on, stored device-locally in `localStorage['castiron.shortcuts.enabled']` via `apps/web/src/lib/storage.ts`, synchronized with Settings → General) with helper text: `"Turn off single-key and g-chord shortcuts. Modifier shortcuts (Cmd/Ctrl+K, Cmd/Ctrl+Enter, Cmd/Ctrl+Z) and Escape stay active."`
  - **Shortcut list:** Grouped table showing **Global** commands plus the **current route scope** (`/food` or `/train`) rendered with styled `<kbd>` badges (`--surface-sunken`, `1px solid var(--border-control)`, `--font-mono`), showing `⌘` on macOS and `Ctrl` on Windows.
- **React Aria primitive:** `ModalOverlay`, `Modal`, `Dialog`, `Switch`.
- **Keyboard & SR:** Opens on `?` (when single-key shortcuts are enabled and focus is outside any `<input>`, `<textarea>`, `<select>`, or `[contenteditable]` element), closes on `Escape` or `?` again; focus trapped inside dialog.

---

## 5. Forced-colors `data-ui` contract & device-local storage keys

### 5.1 `data-ui` contract (verified against `tokens.css` by `contrast.mjs`)
Every component below must attach its `data-ui` attribute (and listed child classes) so the `@media (forced-colors: active)` rules in [`tokens.css`](./tokens.css) style borders, selected states, progress indicators, and charts reliably in Windows High Contrast:

| Component | Attribute / hook | Child / state hooks | Forced-colors rule |
|---|---|---|---|
| `Button`, `IconButton`, `ToggleButton`, `Select` trigger, `NumberField` steppers | `data-ui="control"` | Native `button`/`input`/`select` also matched | `1px solid ButtonText` border |
| `Card`, `TodayCard` | `data-ui="card"` | `data-highlight="true"` | `1px solid CanvasText` border (+ `border-left: 3px solid Highlight` when highlighted) |
| `Sheet` | `data-ui="sheet"` | — | `1px solid CanvasText` border |
| `ModalDialog`, `AlertDialog`, `KeyboardShortcutsDialog` | `data-ui="dialog"` | — | `1px solid CanvasText` border |
| `Toast`, `UndoToast` | `data-ui="toast"` | — | `1px solid CanvasText` border |
| `Banner` | `data-ui="banner"` | — | `1px solid CanvasText` border |
| `SegmentedControl` option | `data-ui="segmented-item"` | `aria-pressed="true"` | `Highlight` / `HighlightText` fill & text |
| `Switch` track | `data-ui="switch"` | `data-selected` | `Highlight` / `HighlightText` when on |
| `SetRow` | `data-ui="set-row"` | `data-completed="true\|false"` | `Highlight` / `HighlightText` when completed |
| `MacroSummary` / `Meter` / `ProgressBar` track | `data-ui="progress-track"` | Also matches `[role="progressbar"]`, `[role="meter"]` | `1px solid ButtonText` border |
| `MacroSummary` / `Meter` / `ProgressBar` fill | `data-ui="progress-fill"` | — | `Highlight` fill & border |
| `MacroSummary` Energy Ring SVG | `data-ui="energy-ring"` | `.ring-track`, `.ring-fill` | `.ring-track` `stroke: ButtonText`; `.ring-fill` `stroke: Highlight` |
| `ChartContainer` uPlot / SVG plot | `data-ui="chart-canvas"` | — | `forced-color-adjust: none` (paired with text summary + table) |
| `MuscleMapSVG` | `data-ui="muscle-map"` | — | `forced-color-adjust: none` (paired with muscle table) |

### 5.2 Device-local `localStorage` keys (via `apps/web/src/lib/storage.ts`, never synced)
| Key | Values | Owner |
|---|---|---|
| `castiron.today.cards` | `{ order: string[], hidden: string[] }` | U1 Today Customize sheet |
| `castiron.shortcuts.enabled` | `'true' \| 'false'` (default `'true'`) | U1 `KeyboardShortcutsDialog`, B8 Settings `general` (WCAG 2.1.4) |
| `castiron.toast.persist` | `'true' \| 'false'` (default `'false'`) | U1 Toast provider, B8 Settings `general` (WCAG 2.2.1) |
| `castiron.lowIntake.snoozedUntil` | Local calendar date `'YYYY-MM-DD'` (14-day snooze) | B7a1 WB-5 low-intake check-in Dismiss action |
| `castiron.targetsSetup.dismissed` | `'true'` once dismissed (unset = not dismissed) | B7a1 Today card `targets.setup` ("Finish setting up targets") |
| `castiron.install.dismissedUntil` | Local calendar date `'YYYY-MM-DD'` | B7a1 `lib/install.ts` (`dismissInstall(days)`), shared with B8's Today card `settings.install` ("Not now", 30 days) |
| `castiron.kitCheck.snoozedUntil` | Local calendar date `'YYYY-MM-DD'` (14-day snooze) | B8 AC-6 recovery-kit check, "Remind me later" on `/account` and Today card `account.kitCheck` |
| `castiron.askAi.noticeSeen` | `'true' \| 'false'` (default `'false'`) | B5c Ask-your-AI privacy notice (`Continue` sets `'true'`) |
| `castiron.theme` | `'system' \| 'light' \| 'dark'` (default `'system'`) | UI-theme `/theme-init.js`, `src/lib/theme.ts`, and Settings `general` Appearance control (PRD PL-9) |

Every key above is registered in `DEVICE_KEYS` (`apps/web/src/lib/storage.ts`); "Remove all data from this device"
removes every registered key. A task that adds a key appends it to `DEVICE_KEYS` and to this table.
