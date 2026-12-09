# Information Architecture & Navigation

Defines the navigation shell, route mapping, split-pane rules, global add flow, floating-bar coexistence, and desktop keyboard shortcuts for U1 and B5–B8.

---

## 1. Navigation model

### 1.1 iPhone & Tablet (`< 1024 px`)
- **Persistent 5-tab bottom bar** (`min-height: 56px + var(--safe-bottom)`, `z-index: var(--z-nav)`): uses a `flex` container (`overflow-x-auto`) with `min-w-[max(20%,44px)] flex-1 shrink-0 whitespace-nowrap` tabs and a `3px` top active indicator bar + bold label (non-colour cue). At 100% text all 5 tabs fill the bar evenly; at 200% text on 390/320 px labels never collide or clip and every tab retains its accessible name and `≥ 44×44 px` hit target.

| Order | Tab label | Icon (`lucide-react`) | Root route | Owns |
|---|---|---|---|---|
| 1 | **Today** | `Sun` / `LayoutDashboard` | `/today` | Daily summary cards, 1-tap quick actions, due check-in |
| 2 | **Food** | `Utensils` | `/food` → `/food/$day` | Food diary, add food, barcode scan, water, micronutrients |
| 3 | **Train** | `Dumbbell` | `/train` | Next workout, active logger, routines, programs, exercises, history |
| 4 | **Progress** | `TrendingUp` | `/progress` | Strength Score, exercise PRs, volume/freshness, nutrition trends, targets |
| 5 | **More** | `Menu` | `/more` | Body & photos, Food Library, Targets & Check-in, Settings, Account, Data, About, Diagnostics |

- **When the bottom tab bar hides:**
  1. On `/welcome` and `/onboarding/$step` (immersive setup).
  2. On `/food/$day/scan` (full-screen camera scanner).
  3. Not on `/train/workout/$id`: the tab bar **stays**, also while the workout is `active` (NAV-B P7). The workout's
     sticky header has a minimize control that names where the user came from ("Today", accessible name
     "Minimize workout, back to Today"); it goes back there while the workout stays active in the floating bar.
     While the docked number pad is open the tab bar sits under it and is inert (not focusable, not tappable).
  4. On iOS when a text input opens the software keyboard (`--keyboard-inset > 100px`) so the keyboard never pushes the tab bar into mid-screen.
- **Top header bar on mobile:** Compact `52px + var(--safe-top)` bar with screen title (left), context action(s) + compact **SyncBadge** (right). Child routes show a `44×44 px` Back button on the left.

### 1.2 What lives under **More** (`/more`) on iPhone
Grouped in calm, scannable lists with concise status subtitles:
1. **Tracking & Library**
   - **Body & Weight** (`/body`) — subtitle: latest EWMA trend (hidden in Numbers-light mode)
   - **Progress Photos** (`/body/photos`) — subtitle: `"On this device only"`
   - **Targets & Check-in** (`/targets`, plus direct link to `/check-in` when due) — subtitle: current mode & kcal/protein target
   - **Food Library** — direct rows for **Custom Foods** (`/food/library/foods`), **Recipes** (`/food/library/recipes`), and **Saved Meals** (`/food/library/meals`)
2. **Account & Data**
   - **Account & Sync** (`/account`) — subtitle: current `SyncBadge` text (e.g., `"Local only"` or `"Synced 2m ago"`)
   - **Export & Import** (`/data`) — subtitle: `"JSON, CSV & photos"`
3. **App**
   - **Settings** (`/settings`) — units, diary, training, equipment, wellbeing
   - **About & Licences** (`/about`) — app version & data attributions
   - **Diagnostics** (`/diagnostics`) — storage, sync queue, logs

### 1.3 Desktop (`≥ 1024 px`, optimised for `1440×900`)
- **Persistent left sidebar** (`width: 248px` / `--sidebar-w`, full viewport height, recessed `--surface-sunken` background with `1px solid var(--border-subtle)` right border; active item has a `3px` `--accent` left bar, `--surface-selected` fill, and bold weight so it never relies on colour alone):
  - **Header:** Castiron mark (`24px`) + `"Castiron"` wordmark + global **`+ Add`** primary button (`⌘K` / `n`).
  - **Primary nav:** `Today` (`/today`), `Food` (`/food`), `Train` (`/train`), `Progress` (`/progress`), `Body` (`/body`).
  - **Secondary nav (divider):** `Targets` (`/targets`), `Food Library` (`/food/library/foods`), `Settings` (`/settings`), `Account` (`/account`), `Data` (`/data`), `About` (`/about`).
  - **Footer (pinned bottom):** Full **SyncBadge** button (opens `/account` or triggers sync), Keyboard Shortcuts button (`?`), and Diagnostics link (`/diagnostics`, subtle).
- **Split-pane architecture (`≥ 1024 px`):** Instead of pushing users away from context into full-page modals, primary work screens use a **2-pane layout** (`1fr` primary + `420px` sticky secondary pane, separated by `1px solid var(--border-subtle)`):

| Screen | Primary pane (left, flexible) | Secondary pane (right, `420px`) |
|---|---|---|
| **Food Diary** (`/food/$day`) | Day header, macro summary, meal sections / timeline, water | Always-ready **Add Food** panel (Search, Recent, Frequent, Quick Add, Multi-Add) — selecting a food previews serving inline and logs straight into the left diary without leaving the page |
| **Active / Past Workout** (`/train/workout/$id`) | Single-scroll exercise & set logger | **Exercise Inspector** for the currently focused exercise: muscle-map SVG, form instructions, recent sessions & PRs, plate calculator, and notes |
| **Routine / Program Editor** (`/train/routines/$id`, `/train/programs/$id`) | Exercise list, progression rules, schedule editor | Live **Schedule & Weekly Volume Preview** (muscle-group hard-set summary & calendar/rotation preview) |
| **Exercise / Food Libraries** (`/train/exercises`, `/food/library/*`) | Searchable, filterable list | Selected item detail or inline editor |
| **Settings** (`/settings`, `/settings/$section`) | Section list (`260px`) | Active section form |

---

## 2. Complete route map (ARCH §3.3)

Every route from `docs/ARCHITECTURE.md` §3.3 maps to its shell region, lazy feature chunk, and screen spec:

| Route | Mobile home | Desktop home | Layout mode | Screen spec |
|---|---|---|---|---|
| `/` | Redirect | Redirect | Redirects to `/welcome` (first run) or `/today` | [`screens/today.md`](./screens/today.md) |
| `/welcome` | Full screen | Centered card | No chrome | [`screens/onboarding.md`](./screens/onboarding.md) |
| `/onboarding/$step` | Full screen | Centered stepper | No chrome (`units`, `focus`, `profile`, `goal`, `program`, `summary`) | [`screens/onboarding.md`](./screens/onboarding.md) |
| `/today` | Tab 1 (Today) | Sidebar → Today | Single col (`< 1200 px`) / Main column + `336 px` right `<aside>` rail (`≥ 1200 px`, `--bp-rail`) | [`screens/today.md`](./screens/today.md) |
| `/food` | Redirect | Redirect | Redirects to `/food/<today YYYY-MM-DD>` | [`screens/food.md`](./screens/food.md) |
| `/food/$day` | Tab 2 (Food) | Sidebar → Food | Single col (phone) / Split pane w/ Add Food (desktop) | [`screens/food.md`](./screens/food.md) |
| `/food/$day/add` | Sub-route of Food | Split pane or focused sheet | Tabs: `search`, `recent`, `frequent`, `mine`, `quick` | [`screens/food.md`](./screens/food.md) |
| `/food/$day/scan` | Full-screen camera | Modal camera dialog | Camera + manual barcode input | [`screens/food.md`](./screens/food.md) |
| `/food/$day/ask-ai` | Sub-route of Food (Add Food → Quick → Ask AI) | Split pane (replaces Add Food) | One page: photo, ask your AI, paste, review (`?section=`; FD-11, ADR-0008) | [`screens/food.md`](./screens/food.md) |
| `/food/library/foods[/$id]` | More → Food Library | Sidebar → Food Library | List + editor (`$id = new` creates) | [`screens/food.md`](./screens/food.md) |
| `/food/library/recipes[/$id]` | More → Food Library | Sidebar → Food Library | List + recipe builder w/ cooked weight | [`screens/food.md`](./screens/food.md) |
| `/food/library/meals[/$id]` | More → Food Library | Sidebar → Food Library | List + saved meal editor | [`screens/food.md`](./screens/food.md) |
| `/train` | Tab 3 (Train) | Sidebar → Train | Hub: next workout, start, recent, links | [`screens/train.md`](./screens/train.md) |
| `/train/workout/$id` | Active full screen / past sub-route | Split pane w/ Inspector | Active logger or past workout view/edit | [`screens/train.md`](./screens/train.md) |
| `/train/history` | Sub-route of Train | Train sub-nav | Chronological list + search/filters | [`screens/train.md`](./screens/train.md) |
| `/train/routines[/$id]` | Sub-route of Train | Train sub-nav | List (w/ folders) + editor split pane | [`screens/train.md`](./screens/train.md) |
| `/train/programs[/$id]` | Sub-route of Train | Train sub-nav | Active program, 5 templates, schedule editor | [`screens/train.md`](./screens/train.md) |
| `/train/exercises[/$id]` | Sub-route of Train | Train sub-nav | Split-pane library + muscle map + custom editor | [`screens/train.md`](./screens/train.md) |
| `/progress` | Tab 4 (Progress) | Sidebar → Progress | Overview grid (Strength, Volume, Nutrition, Body) | [`screens/progress.md`](./screens/progress.md) |
| `/progress/strength` | Sub-route of Progress | Progress sub-nav | Strength Score detail, 5 groups, chart, method | [`screens/progress.md`](./screens/progress.md) |
| `/progress/exercise/$id` | Sub-route of Progress / Train | Progress sub-nav | e1RM/top set/volume charts, PRs, session table | [`screens/progress.md`](./screens/progress.md) |
| `/progress/volume` | Sub-route of Progress | Progress sub-nav | Muscle-map heatmap, weekly hard sets, freshness | [`screens/progress.md`](./screens/progress.md) |
| `/progress/nutrition` | Sub-route of Progress | Progress sub-nav | 7/30/90-day averages, micronutrient averages | [`screens/progress.md`](./screens/progress.md) |
| `/targets` | More / Progress | Sidebar → Targets | Target modes, goals, floors, macro presets | [`screens/progress.md`](./screens/progress.md) |
| `/check-in` | Today card / More | Today card / Targets | Weekly check-in review (Accept / Keep current) | [`screens/body.md`](./screens/body.md) |
| `/body` | More → Body | Sidebar → Body | Weigh-ins, EWMA trend chart, measurements | [`screens/body.md`](./screens/body.md) |
| `/body/photos` | More → Body → Photos | Body sub-nav | Device-only photos grid + side-by-side compare | [`screens/body.md`](./screens/body.md) |
| `/more` | Tab 5 (More) | Sidebar / direct link | Always renders the More hub (never redirects; 2-col cards on desktop) | [`screens/today.md`](./screens/today.md) |
| `/settings[/$section]` | More → Settings | Sidebar → Settings | Master-detail settings registry | [`screens/account-settings-data.md`](./screens/account-settings-data.md) |
| `/account` | More → Account | Sidebar → Account | Status, privacy copy, manage links | [`screens/account-settings-data.md`](./screens/account-settings-data.md) |
| `/account/$flow` | Sub-route of Account | Focused card in main | `signup`, `signin`, `recover`, `passphrase`, `kit`, `sessions`, `reset`, `delete`, `signout` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) |
| `/data` | More → Export & Import | Sidebar → Data | JSON/CSV/ZIP export + Castiron/Hevy/Strong import | [`screens/account-settings-data.md`](./screens/account-settings-data.md) |
| `/about` & `/about/licenses` | More → About | Sidebar → About | Version, privacy, all ADR-0006 attributions | [`screens/account-settings-data.md`](./screens/account-settings-data.md) |
| `/diagnostics` | More → Diagnostics | Sidebar footer | System diagnostics + 6 actions | [`screens/account-settings-data.md`](./screens/account-settings-data.md) |
| `*` (unknown) | Full content | Full content | Accessible 404 with link back to `/today` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) |

---

## 3. Global "Add" flow (TD-2)

Users must reach every logging action with minimal friction from anywhere:

1. **On Today (`/today`):** A prominent 6-button **Quick Actions** strip directly below the daily header gives **1-tap** access to:
   - **Log food** → `/food/<today>/add?tab=recent`
   - **Scan barcode** → `/food/<today>/scan`
   - **Quick add** → opens Quick Add sheet (energy and/or P/C/F + optional label; hides energy field in Numbers-light)
   - **+ Water** → adds default preset (`+250 ml` or `+8 fl oz`) in **1 tap** with Undo toast; long-press / overflow opens custom amount
   - **Start workout** (switches to **Resume workout** whenever a workout is already active — never offers a second start) → starts today's planned workout (or opens `/train` picker if none scheduled; opens active `/train/workout/$id` when resuming)
   - **Log weight** → opens Weigh-in sheet (still reachable in Numbers-light mode; confirmation omits value per [`content.md`](./content.md) §3.3)
2. **Global `+` Add & Command Palette trigger:**
   - **Desktop sidebar:** `+ Add` button at top of sidebar (also `⌘K` / `Ctrl+K` **Command Palette**) lists every quick and global action (Log food, Scan barcode, Quick add, + Water, Start/Resume workout, Finish workout when active, Log weight) with single-key shortcut hints.
   - **Mobile Food Diary (`/food/$day`):** Sticky section `+ Add` buttons plus header Scan and Quick Add buttons keep logging 1 tap away without covering list rows with a floating FAB that blocks the last food row.
3. **Contributions registry (`ARCH §3.4`):** U1 renders quick actions from `contributions.quickActions`
   (`{id, label, icon, to | run, shortcut}`) so B5, B6, and B7a2 register their own actions cleanly.

---

## 4. Floating bars, banners & iOS keyboard coexistence

On a 390×844 iPhone screen, vertical space is precious. Never stack 3–4 independent floating bars at the bottom. Castiron enforces a **strict single-slot floating stack**:

```text
┌─────────────────────────────────────────┐
│  Top Safe Area (--safe-top)             │
│  App Header (52px) + SyncBadge          │
├─────────────────────────────────────────┤
│  [Optional Top Banner — max 1 visible]  │  ← Priority: Offline (when needed) >
│  (inline flow, pushes content down)     │    Sync needsAttention > iOS Install
├─────────────────────────────────────────┤
│                                         │
│           Scrollable Content            │
│   (bottom padding dynamically matches   │
│    visible bottom chrome + 16px)        │
│                                         │
├─────────────────────────────────────────┤
│  [Toast slot — above floating bar]      │  ← Undo toast / Update ready toast
├─────────────────────────────────────────┤
│  [Unified Active Workout + Rest Bar]    │  ← Height 56px (single merged bar!)
├─────────────────────────────────────────┤
│  Bottom Tab Bar (56px + --safe-bottom)  │  ← Hidden in active logger & keyboard
└─────────────────────────────────────────┘
```

### Coexistence rules
1. **Active workout bar + Rest timer = ONE unified floating bar (`--z-floating`):**
   - **When outside `/train/workout/$id` and a workout is active:** A single `56px` bar sits directly above the bottom tab bar (mobile) or docked bottom-right above the content edge (desktop, `380px` wide).
   - **If no rest timer is running:** Shows workout name + elapsed clock (`Upper A · 24:12`) + `Resume` tap target.
   - **If a rest timer IS running:** The same bar splits into left (`Upper A` tap to return) and right (`Rest 1:42` + `−15s` `+15s` `Skip` compact 44 px buttons), with a 3 px progress fill along its top edge. It never spawns a second bar.
   - **Inside `/train/workout/$id`:** The bottom tab bar is hidden, so the Rest Timer bar anchors cleanly to the bottom safe area (`padding-bottom: max(12px, var(--safe-bottom))`).
2. **Update-ready toast (`PL-2`, `ARCH §12`):**
   - **Normally:** Appears in the toast slot (`"Update ready"` + `Restart` + `Dismiss`).
   - **During an active workout:** Suppresses the toast and appends a subtle non-reloading status pill inside the workout header/bar: `"Update installs after your workout"`. Never reloads automatically while a workout is `active`.
3. **Top banners (max 1 at a time, priority order):**
   1. `updateRequired` / `needsAttention` sync alert (actionable: opens `/account` or reloads)
   2. Offline banner — **only** shown if the user just triggered a network action (e.g., OFF lookup, sign-in, Sync now) while offline, dismissible
   3. iOS Safari non-standalone Install banner (dismissible per session)
4. **iOS software keyboard (`window.visualViewport`):**
   - Whenever `--keyboard-inset > 100px`:
     - Hide the mobile Bottom Tab Bar so it never floats mid-viewport.
     - Keep the unified Rest Timer bar docked `bottom: var(--keyboard-inset)` ONLY on `/train/workout/$id`; on non-workout forms (like Food Search), collapse the workout bar to a `32px` top header pill so typing space stays generous.
     - Scroll the focused field into view with `scroll-margin-bottom: 88px`.
5. **Bottom Sheets (`--z-sheet`):** Sit above the tab bar and workout bar; dismiss via swipe-down handle, scrim tap, `Escape`, or explicit close button.

---

## 5. Keyboard shortcuts (PRD PL-7, WCAG 2.1.4)

### Accessibility & scope rules
- **WCAG 2.1.4 Character Key Shortcuts (Level A):** A device-local **Keyboard shortcuts** switch (`localStorage['castiron.shortcuts.enabled']` via `apps/web/src/lib/storage.ts`, default **on**) disables every single-character shortcut and `g`-chord so speech-input and voice-dictation users never trigger actions accidentally. Modifier shortcuts (`Cmd/Ctrl+K`, `Cmd/Ctrl+Enter`, `Cmd/Ctrl+Z`) and `Escape` keep working when the switch is off. The switch is exposed in two places:
  1. At the top of `KeyboardShortcutsDialog` opened with `?` (`components.md`, owned by U1).
  2. In **Settings → General** (`screens/account-settings-data.md`, rendered by B8).
- **Viewport & hint visibility:** Keyboard commands are active at **any viewport width** (U1 does not gate execution by width — hardware keyboards on iPad/iPhone work too). Inline `<kbd>` shortcut hints may be shown only at `≥ 1024 px` to keep mobile layouts calm.
- **Scoped commands (U1 registry):** Each command registers a `scope` (`'global'`, `'/food'`, or `'/train'`). A scoped command fires only while the current route path starts with its scope. There is **no `/` (slash) shortcut** and **no `n` shortcut outside `/food`** in v1.
- **`g`-chord & key-matching rules:**
  - Pressing `g` opens a **1,500 ms** pending chord window; the next key within 1,500 ms completes the chord (`g t`, `g f`, `g w`, `g p`, `g b`, `g s`).
  - Any key that is not a valid chord second key, `Escape`, focus entering any `<input>`, `<textarea>`, `<select>`, or `[contenteditable]` element, or the 1,500 ms timeout cancels the pending chord. **The key that cancels a pending chord because it is not a valid second key is consumed — it does not fire its own single-key shortcut.**
  - While a chord is pending, single-key shortcuts do **not** fire, so `g` then `w` always opens Train (never adds water via `w`) and `g` then `t` always opens Today (never triggers `/food`'s `t` jump-to-today).
  - Single-character shortcuts and `g`-chords **never fire while `Ctrl`, `Meta` (`Cmd`), or `Alt` (`Option`) is held** (those combinations belong to the browser, OS, or modifier shortcuts).
  - Ignore auto-repeat (`event.repeat`) and IME composition (`event.isComposing`).
  - Match on `event.key`: letters are case-insensitive (Shift and Caps Lock do not matter); symbols match the produced character (so `?` matches `event.key === '?'`, regardless of the physical key layout).
- **Input scope & `Mod+Z` text-entry rule (matches `U1.md` §7):**
  - **Single-character shortcuts and `g`-chords never fire while focus is inside ANY `<input>` element** (every type — `text`, `search`, `number`, `checkbox`, `radio`, `range`, `date`, `color`, `file`, including `SetCompleteSwitch`), a `<textarea>`, a `<select>`, or a `[contenteditable]` element.
  - **`Escape`, `Cmd/Ctrl + K`, and `Cmd/Ctrl + Enter`** keep working inside inputs (`Cmd/Ctrl + Enter` completes the focused set directly from a weight or reps field).
  - **`Cmd/Ctrl + Z` uses the narrower text-entry control definition:** a **text-entry control** is a `<textarea>`, a `[contenteditable]` element, or an `<input>` that takes typed text (`text`, `search`, `email`, `url`, `tel`, `password`, `number`, or any `<input>` with `inputMode="decimal"` or `inputMode="numeric"`). `Cmd/Ctrl + Z` is **never intercepted inside a text-entry control**, so the field's native text undo runs; anywhere else — including non-text inputs such as `SetCompleteSwitch` (`<input type="checkbox" switch>`) — `Cmd/Ctrl + Z` runs the visible Undo toast.
- **Device-local preference keys referenced by the shell:** `castiron.today.cards`, `castiron.shortcuts.enabled`, `castiron.toast.persist`, and `castiron.lowIntake.snoozedUntil` (all via `apps/web/src/lib/storage.ts`, never synced; full table in [`components.md`](./components.md) §5.2).

### Command map (canonical for U1, B5a, B6a)

| Scope | Shortcut | Action | Disabled by 2.1.4 switch? |
|---|---|---|---|
| **Global** | `?` | Open Keyboard Shortcuts dialog (shows global + current scope commands and the 2.1.4 switch) | Yes |
| **Global** | `Cmd/Ctrl + K` | Open Command Palette (lists every action including Start/Resume workout, Log weight, and Finish workout; never just focuses a page search) | No (modifier) |
| **Global** | `g` then `t` | Go to **Today** (`/today`) | Yes |
| **Global** | `g` then `f` | Go to **Food** (`/food`) | Yes |
| **Global** | `g` then `w` | Go to **Train** (`/train`) | Yes |
| **Global** | `g` then `p` | Go to **Progress** (`/progress`) | Yes |
| **Global** | `g` then `b` | Go to **Body** (`/body`) | Yes |
| **Global** | `g` then `s` | Go to **Settings** (`/settings`) | Yes |
| **Global** | `q` | Open Quick Add sheet (energy and/or macros) | Yes |
| **Global** | `w` | Add default water preset (`+250 ml` / `+8 fl oz`) with Undo toast | Yes |
| **Global** | `Escape` | Close open sheet, dialog, popover, or command palette | No |
| **Global** | `Cmd/Ctrl + Z` | Trigger visible Undo toast everywhere outside a text-entry control (including on checkboxes/switches); inside a text-entry control, defers to native text undo | No (modifier) |
| **`/food`** | `[` | Previous day | Yes |
| **`/food`** | `]` | Next day | Yes |
| **`/food`** | `t` | Jump to Today | Yes |
| **`/food`** | `m` | Toggle Sections / Timeline view | Yes |
| **`/food`** | `c` | Open Copy Yesterday dialog | Yes |
| **`/food`** | `u` | Open Micronutrient drawer | Yes |
| **`/food`** | `n` | Focus the Add Food search input | Yes |
| **`/train`** (active logger) | `a` | Add exercise to workout | Yes |
| **`/train`** (active logger) | `r` | Skip active rest timer | Yes |
| **`/train`** (active logger) | `p` | Open Plate Calculator for focused exercise | Yes |
| **`/train`** (active logger) | `Cmd/Ctrl + Enter` | Complete the focused set (works from weight/reps inputs; finishing a workout always uses the Finish button + confirmation or the Command Palette) | No (modifier) |
