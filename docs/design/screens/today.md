# Screen Specs — Today & More (`/`, `/today`, `/more`)

**Owner:** U1 (Shell, Today assembly via `contributions.todayCards`, Quick Actions via `contributions.quickActions`,
More hub); card bodies contributed by B5 (Nutrition & Water), B6 (Training), B7a1 (Low-intake & setup prompts), B7a2
(Weight trend), B7b (Weekly summary), B7c (Check-in due), B8 (Install guide, 90-day Recovery-kit check).
**Stories:** ON-1, ON-4, TD-1, TD-2, TD-3, TD-4, NU-4, NU-5, PG-3, TG-3, TG-7, AC-6, PL-1, PL-2, PL-6, PL-9, PR-6, WB-1, WB-2, WB-5.

---

## Route 1: `/` (Root Redirect)

- **Purpose:** Deterministically routes the user on launch without flicker (ARCH §3.2).
- **Behaviour:** Reads `settings.onboardingCompletedAt` and checks if any synced store has records:
  - If `onboardingCompletedAt === null` AND synced stores are empty → replace-navigate to `/welcome`.
  - Otherwise → replace-navigate to `/today`.
- **States:** Loading shows a minimal `--surface-canvas` frame (under 100 ms); no flash of wrong screen.

---

## Route 2: `/today` (Today Hub)

### Purpose
The calm daily starting point combining training and nutrition at a glance, with **1-tap quick actions** and live-updating feature cards assembled via the contributions registry (`ARCH §3.4`).

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐ ← --safe-top
│ Today · Sun, 6 Dec     [Synced ✓]   │ ← 52px header + SyncBadge
├─────────────────────────────────────┤
│ [iOS Install Banner - dismissible]  │ ← Only in iOS Safari tab (ON-4)
├─────────────────────────────────────┤
│ Quick actions (horizontal/2×3 grid) │
│ [Log food] [Scan] [Quick add]       │ ← 44–52px tactile buttons (TD-2)
│ [+250 ml] [Start workout] [Weight]  │ ← Switches to [Resume workout] when active
├─────────────────────────────────────┤
│ ┌─ Weekly check-in due ───────────┐ │ ← Conditional highlight card (TG-3)
│ │ Your Sunday check-in is ready.  │ │
│ │ Adaptive TDEE: 2,725 ± 85 kcal  │ │
│ │ [Review check-in]               │ │
│ └─────────────────────────────────┘ │
│ ┌─ Nutrition ────────── [Diary ›] ┐ │ ← Contributed by B5 (TD-1)
│ │  ( 640 )   Protein 142 / 165 g  │ │   Tap ring toggles Remaining/Consumed
│ │ kcal left  Carbs   198 / 245 g  │ │   (Hidden in Numbers-light; protein
│ │            Fat      54 /  68 g  │ │    & water remain)
│ │  Water: 1,500 / 2,500 ml [+250] │ │
│ └─────────────────────────────────┘ │
│ ┌─ Today's workout ──── [Train ›] ┐ │ ← Contributed by B6 (PG-3)
│ │ Upper A · Upper/Lower 4-day     │ │   (Shows "Workout in progress" +
│ │ 5 exercises · ~45 min           │ │    [Resume workout] when active —
│ │ [ Start workout ]  [Skip today] │ │    never offers a second start)
│ └─────────────────────────────────┘ │
│ ┌─ Weight trend ──────── [Body ›] ┐ │ ← Contributed by B7a2 (Hidden WB-2)
│ │ 78.4 kg trend · −0.35 kg/wk     │ │
│ │  ·  . ───╮___   (30-day spark)  │ │
│ │ Latest: 78.2 kg (today 07:15)   │ │
│ └─────────────────────────────────┘ │
├─────────────────────────────────────┤
│ [ActiveWorkoutBar / RestTimer]      │ ← Only when workout active
├─────────────────────────────────────┤
│ [Today] [Food] [Train] [Prog] [More]│ ← 56px + --safe-bottom
└─────────────────────────────────────┘
```

### Layout — Desktop (`≥ 1200 px`, `--bp-rail` / `rail:`, optimised for `1440×900`)
From `1200 px` (`--breakpoint-rail: 75rem`), Today switches from a single column to a 2-region grid (`minmax(0, 1fr)` main column + `336 px` right `<aside>` rail). Placement comes from `features/today/layout.ts` (`body.weightTrend` and `progress-summary` in the rail; notices, Nutrition, Water, and Today's workout in the main column), keeping DOM order equal to visual order. Below `1200 px` all cards stack in one column. The sticky `PageHeader` keeps the full `h1` title visible down to `320 px` without truncation and pins `Customize` to the right so sync-label changes never shift its position. Quick actions render as a single compact toolbar row on desktop and a 2/3-column grid of `≥ 44 px` targets on phone.

```text
┌──────────────┬──────────────────────────────────────────────────────┐
│ [C] Castiron │ Today · Sunday, December 6   [Synced ✓]  [Customize] │
│ [+ Add  ⌘K]  ├──────────────────────────────────────────────────────┤
│              │ Quick Actions: [Log food] [Scan] [Quick add] [+250]  │
│ ▎ Today      │                [Start workout] [Log weight]          │
│   Food       ├─────────────────────────────────┬────────────────────┤
│   Train      │ ┌─ Weekly check-in due ───────┐ │ <aside> Trends     │
│   Progress   │ │ Adaptive TDEE ready         │ │ ┌─ Weight trend ─┐ │
│   Body       │ │ [Review check-in]           │ │ │ 81.4 kg        │ │
│ ──────────── │ └─────────────────────────────┘ │ │ 30-day spark   │ │
│   Targets    │ ┌─ Nutrition ─────── [Diary] ─┐ │ │ [Show table]   │ │
│   Food Lib   │ │ Energy ring + Macros        │ │ │ [Log weigh-in] │ │
│   Settings   │ │ 2 foods logged  [Log food]  │ │ └────────────────┘ │
│   Account    │ └─────────────────────────────┘ │ ┌─ Progress ─────┐ │
│   Data       │ ┌─ Water ─────────────────────┐ │ │ Strength score │ │
│   About      │ │ 1,500 / 2,500 ml [+250 ml]  │ │ │ This week bars │ │
│              │ └─────────────────────────────┘ │ │ (MiniBarChart) │ │
│ [Synced 2m]  │ ┌─ Today's workout ─ [Train] ─┐ │ │ [Show table]   │ │
│ [?] [Diag]   │ │ UP NEXT · Upper A           │ │ │ [Open Progress]│ │
└──────────────┴─│ [Start Upper A] [Skip day]  │─┴──────────────────┴─┘
                 └─────────────────────────────┘
```

### Card assembly order (`contributions.todayCards`)
1. `10` — **Actionable notices** (only when triggered): Low-intake gentle check-in (WB-5), Weekly check-in due (TG-3), Maintenance break suggestion (TG-7), 90-day Recovery-kit verification prompt (AC-6).
2. `20` — **Nutrition & Water card** (B5).
3. `30` — **Today's Workout card** (B6).
4. `40` — **Weight Trend sparkline card** (B7a2; automatically omitted when
   `settings.wellbeing.numbersLight === true`).
5. `50` — **Weekly Summary / Strength snapshot card** (B7b).
- **Card customisation storage (TD-1 Should):** The `"Customize"` sheet lets users show, hide, and reorder contributed cards using accessible Move Up / Move Down buttons. Card order and hidden state are stored **device-locally** in `localStorage['castiron.today.cards']` (`{ order: string[], hidden: string[] }`) through `apps/web/src/lib/storage.ts` — never synced and no schema change required.
- **Notice tier (U1f):** Cards with `order` below 20 (the actionable notices above) always come first, sorted by `order`, whatever the saved order says. In the Customize sheet a notice row keeps its show/hide switch, with the description `"Appears at the top when needed"`, but has no Move Up / Move Down buttons, so notices can be hidden but not moved.
- **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):**
  - **Nutrition card:** Energy ring and all kcal/kJ figures are omitted and replaced by the **Protein** progress bar (`--macro-protein`), alongside Carbs, Fat, and Water.
  - **Weekly check-in card (TG-3):** Hidden while Numbers-light is on (weekly adaptive check-ins pause).
  - **Low-intake safety check-in card (WB-5):** **Not paused** — keeps running while Numbers-light is on using its number-free copy (`"Your food log has been lower than our general minimum for two weeks…"` with `"Support resources"` and `"Dismiss"` snoozing for 14 days via `localStorage['castiron.lowIntake.snoozedUntil']`).
  - **Weight trend card:** Hidden completely (no body-weight numbers or sparkline).
  - **Quick actions:** `Log weight` remains available so users can log quietly if desired, saving with a value-free `"Weigh-in saved"` toast.
  - **Workout card:** Unchanged (weights lifted remain visible; no calorie burn estimates).

### States
- **First run (post-onboarding, zero logs):**
  - **Standard mode:** Nutrition card shows `0 / 2,200 kcal` with calm prompt `"Log your first meal to start tracking today"`; Workout card shows **`Start workout`** for the chosen routine (if program accepted in ON-3) or `"Choose a program or start an empty workout"`; Weight card shows `"Log your first weigh-in to start your trend line"`.
  - **Numbers-light mode (WB-2):** Nutrition card replaces `0 / 2,200 kcal` with the **Protein** bar (`"Protein 0 / 165 g"`) and the calm prompt `"Log your first meal to start tracking today"`; Weight trend card is hidden.
- **Empty (onboarding skipped, targets off):**
  - **Standard mode:** Nutrition card shows consumed totals only (`"0 kcal logged today"`) plus a calm inline link `"Set nutrition targets"` → `/targets`.
  - **Numbers-light mode (WB-2):** Nutrition card shows **`"0 g protein logged today"`** (never invents a target) plus the calm inline link `"Set nutrition targets"` → `/targets`.
- **Loading & CLS (`A5`):** Every lazy Today card reserves its final height per breakpoint before loading (and boot-predicted notice slots reserve notice height before first paint) so cold-load CLS stays under `0.05` at `390×844` and `1440×900` across default, numbers-light, notice-due, and empty states.
- **TD-4 Today charts:**
  - **Weight trend (`body.weightTrend`):** Shows the trailing 30-day trend as a fixed-size inline SVG `<Sparkline>` (`role="img"`, neutral `lib/format.ts` summary) with a disclosed native `<table>` (`PR-6`). Hidden in Numbers-light (`WB-2`); fewer than two points shows text only.
  - **Progress (`progress-summary`):** Shows this week's completed working sets per day (warm-ups excluded, following `weekStart`) via `@/ui/MiniBarChart` with `"No workout"` on empty past days, `null` (`"Upcoming"`) on future days, non-colour cues for today (outline + `"Today"` label), plain-English summary, and disclosed native `<table>`.
- **Offline:** Renders identically from Dexie with zero blocking banners. `SyncBadge` shows `"Offline"` (if signed in) or `"Local only"`.
- **Syncing:** `SyncBadge` shows `"Syncing…"` with gentle spinner; cards update reactively via `useLiveQuery` without scroll jump.
- **Error:** Individual cards wrap in a local error boundary so one card failure shows `"Couldn't load this card · Retry"` without crashing Today.
- **Read-only (`v > known`):** If `targets` or today's `workouts` record has a newer schema version, that card shows the compact `"Update Castiron to edit this"` banner and disables mutating buttons.
- **Long content:** Long workout names truncate to 2 lines (`line-clamp-2`); macro bars wrap cleanly at 320 px / 200% zoom with label above value.

### Real copy & interactions
- **Tap `+250 ml` (NU-5):** Immediately increments water total via Dexie write (< 100 ms) and triggers an UndoToast (`"+250 ml water added · Undo"`, ≥ 8 s default / 5 s floor or persistent when `castiron.toast.persist` is on).
- **Tap `Quick add` (NU-4):** Opens Quick Add sheet directly over Today (`Energy` in user's unit, `Protein`, `Carbs`, `Fat`, optional `Label`, `Section` defaulted by current time of day; at least one numeric field required; in Numbers-light `Energy` is hidden and `Protein` is auto-focused) → submit in 2 interactions.
- **Tap `Log food`:** Navigates to `/food/<today>/add?tab=recent` (recent food logged in 2–3 taps total).
- **Tap `Start workout` / `Resume workout`:** If no workout is active, immediately creates an active workout from today's scheduled routine and opens `/train/workout/$id` (1 tap; 2 taps if readiness check-in TR-10 is enabled). Whenever a workout is already `active`, both the Quick Action and Today's Workout card switch to **`Resume workout`** (navigating straight to the active `/train/workout/$id`) and never offer starting a second workout.
- **Tap `Log weight`:** Opens compact Weigh-in sheet (`Weight` input with unit toggle + optional note + `Save`).
- **Tap Energy ring:** Toggles `settings.diary.showRemaining` between `"640 kcal left"` and `"1,560 / 2,200 kcal"`.
- **iOS Safari non-standalone Install Card (ON-4):** Title `"Add Castiron to your Home Screen"`, copy `"Installing keeps your data safe from Safari's 7-day cleanup and enables full-screen workouts. Tap Share, then Add to Home Screen."`, actions `"How to install"` (expands 2-step graphic) and `"Not now"` (hides the card for 30 days; copy and steps in `content.md` §3.2).

### Accessibility
- **Focus order:** Header (`h1 "Today"`) → SyncBadge → Optional banner → Quick Actions group (`role="group" aria-label="Quick actions"`) → Cards in visual order → Floating workout bar → Bottom nav.
- **Announcements:** Water add announces `"Added 250 milliliters of water. Total 1,750 of 2,500 milliliters."` (polite); Remaining/Consumed toggle announces `"Showing calories consumed"`.
- **Labels:** Weight sparkline SVG has `role="img"` and full text summary right beside it (`"Trend weight 78.4 kilograms, down 0.35 kilograms per week"`).

---

## Route 3: `/more` (iPhone More Hub)

### Purpose
Provides clean mobile access to secondary destinations without overcrowding the 5-tab bar (PRD PL-6, ARCH §3.3). **`/more` always renders the More hub at every viewport width (no redirect):** single-column grouped lists on `< 1024 px`, and a 2-column grouped card grid on desktop `≥ 1024 px` alongside the sidebar.

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ More                   [Synced ✓]   │
├─────────────────────────────────────┤
│ TRACKING & LIBRARY                  │
│ ┌─────────────────────────────────┐ │
│ │ Body & Weight   78.4 kg trend › │ │ → /body
│ │ Progress Photos On device only› │ │ → /body/photos
│ │ Targets & Goals Adaptive · 2200›│ │ → /targets
│ │ Weekly Check-in Due today     › │ │ → /check-in
│ ├─────────────────────────────────┤ │
│ │ Custom Foods        14 items  › │ │ → /food/library/foods
│ │ Recipes              6 items  › │ │ → /food/library/recipes
│ │ Saved Meals          4 items  › │ │ → /food/library/meals
│ └─────────────────────────────────┘ │
│ ACCOUNT & DATA                      │
│ ┌─────────────────────────────────┐ │
│ │ Account & Sync  Local only    › │ │ → /account
│ │ Export & Import JSON, CSV, ZIP› │ │ → /data
│ └─────────────────────────────────┘ │
│ APP                                 │
│ ┌─────────────────────────────────┐ │
│ │ Settings        Units, diary… › │ │ → /settings
│ │ About & Licences    v1.0.0    › │ │ → /about
│ │ Diagnostics     Storage, logs › │ │ → /diagnostics
│ └─────────────────────────────────┘ │
├─────────────────────────────────────┤
│ [Today] [Food] [Train] [Prog][*More]│
└─────────────────────────────────────┘
```

### States & Accessibility
- **Numbers-light mode (WB-2):** Body row hides `"78.4 kg trend"` (shows `"Measurements & notes"`); Targets row hides kcal figure (shows `"Numbers-light on"`).
- **Offline / Syncing / Error:** Always loads instantly from Dexie; subtitles update live.
- **Read-only / Long content:** Every row is `min-h-[52px]` with flexible subtitle wrapping at 200% zoom.
- **Accessibility:** Grouped lists use `<section aria-labelledby>` with semantic `<nav>` links; chevron icons are `aria-hidden="true"`.
