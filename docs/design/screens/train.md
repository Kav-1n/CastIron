# Screen Specs — Training (`/train/*`)

**Owner:** B6 (Training).
**Stories:** TR-1 through TR-11, PG-1 through PG-8.

---

## Route 1: `/train` (Training Hub)

### Purpose
Shows the next scheduled workout from the active program (PG-3), lets the user start it or an empty workout in 1 tap, lists recent sessions, and links to Routines, Programs, Exercises, and History.

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ Train                  [Synced ✓]   │
├─────────────────────────────────────┤
│ [Deload suggested banner - optional]│ ← Shown when scheduled or ≥2 fatigue signals fire (PG-5)
├─────────────────────────────────────┤
│ ┌─ Up next · Upper/Lower 4-day ───┐ │
│ │ Upper A                         │ │
│ │ Bench Press · Barbell Row ·     │ │
│ │ OHP · Lat Pulldown · Curls      │ │
│ │ [  Start Upper A  ] [Skip day]  │ │ ← 1 tap starts logger (PG-3)
│ └─────────────────────────────────┘ │
│ [ + Start empty workout ]           │ ← Secondary full-width button
├─────────────────────────────────────┤
│ Quick access (2×2 grid)             │
│ [Routines (4)]  [Programs (1)]      │
│ [Exercises]     [History (42)]      │
├─────────────────────────────────────┤
│ Recent workouts          [See all ›]│
│ ┌─────────────────────────────────┐ │
│ │ Lower A · Fri, Dec 4            │ │
│ │ 48 min · 18 sets · 1 PR         │ │ → /train/workout/$id
│ ├─────────────────────────────────┤ │
│ │ Upper B · Wed, Dec 2            │ │
│ │ 52 min · 20 sets                │ │
│ └─────────────────────────────────┘ │
├─────────────────────────────────────┤
│ [Today][Food][*Train][Prog][More]   │
└─────────────────────────────────────┘
```

### Layout — Desktop (`1440×900`)
```text
┌──────────┬──────────────────────────────────────────────────────────┐
│ Sidebar  │ Train   [Start empty workout] [+ New routine]            │
│          │ Sub-nav: [*Overview] [Routines] [Programs] [Exercises]   │
│          │          [History]                                       │
│          ├────────────────────────────┬─────────────────────────────┤
│          │ ┌─ Up next ──────────────┐ │ ┌─ Recent workouts ───────┐ │
│          │ │ Upper A · Upper/Lower  │ │ │ Lower A · Fri · 48m 1PR │ │
│          │ │ 5 exercises · Week 3   │ │ │ Upper B · Wed · 52m     │ │
│          │ │ [Start Upper A] [Skip] │ │ │ Lower B · Mon · 50m 2PR │ │
│          │ └────────────────────────┘ │ │ [View full history ›]   │ │
│          │ ┌─ My Routines ──────────┐ │ └─────────────────────────┘ │
│          │ │ Upper A    [Start]     │ │ ┌─ Active Program ────────┐ │
│          │ │ Lower A    [Start]     │ │ │ Upper/Lower 4-day       │ │
│          │ │ Upper B    [Start]     │ │ │ Mon/Tue/Thu/Fri · Wk 3  │ │
│          │ │ Lower B    [Start]     │ │ │ Deload: every 5 weeks   │ │
│          │ └────────────────────────┘ │ └─────────────────────────┘ │
└──────────┴────────────────────────────┴─────────────────────────────┘
```

### States & Interactions
- **First run / No program:** `"Up next"` card becomes `"Start lifting"` with two clear buttons: **`Choose a starter program`** (`/train/programs`) and **`Start empty workout`**.
- **Active workout already running:** Top card turns into `"Workout in progress · Upper A (24:12)"` with primary **`Resume workout`** button.
- **Skip today (PG-3):** Advances rotation or marks today skipped without guilt (`"Skipped Upper A for today — you can start it any time."` + Undo toast).
- **Readiness check-in (TR-10, optional setting):** Lightweight 1-tap row (`1 Very low` … `5 Great` + `Skip`) inside a quick start sheet or at top of the logger; feeds deload fatigue signals (PG-5).
- **Deload prompt (PG-5):** Calm info banner when the program's cadence is due (`weeksSinceDeload >= deloadEveryWeeks`)
  or when at least 2 of core's 3 fatigue signals fire over the last 14 days (stalls only drive the per-exercise
  reset). When 2 or more fatigue signals fire: `"Deload suggested — {signals} over the last 2 weeks. Start a deload
  week (−50% sets, −10% load)?"`, joining fired signal phrases with `, ` and a final ` and ` (`decliningLifts` →
  `"{n} lifts trending down"`, `avgMatchedRpeChange` → `"the same weights feeling harder"`, `lowReadinessSessions` →
  `"{n} low-readiness sessions"`). When scheduled only: `"Deload week due — your program plans one every {N} weeks.
  Start a deload week (−50% sets, −10% load)?"` Actions: `[Start deload]` and `[Not this week]`.
- **Gym switcher (PG-8, 2+ gyms):** With two or more gym profiles, the Up next card shows a compact `"Training at: Home gym"` menu button (Today's workout card has the same one); picking a gym makes it active, and the start sheet and equipment notice below then check that gym. Hidden when the user has one gym.
- **Start sheet (PG-8):** **`Start Upper A`** opens the logger at once when the active gym has everything the routine needs, so the 1-tap start stays 1 tap. Otherwise a `Sheet` titled `"2 exercises don't fit Home gym"` lists each one with its `"Needs …"` line and offers **`Adapt for Home gym`** (primary, with the helper `"Swaps in the closest exercises for this workout only. Your routine stays the same."`) and **`Start as planned`**. Exercises with nothing similar at the gym are left out of the adapted workout and listed. With 2+ gyms the gym switcher sits at the top of the sheet, and picking a gym that has everything starts the workout at once.
- **Equipment notice (PG-8):** When the active program has exercises the active gym can't do, a calm `info` `Banner` under Up next reads `"3 exercises in Upper/Lower 4-day don't fit Home gym."` with **`Adapt program`** (writes the swaps into the program's routines in one save, then an `UndoToast` `"Adapted Upper/Lower 4-day for Home gym: 3 swaps"` + `Undo`) and **`Not now`** (hides the notice for this gym), plus a `See changes` disclosure that lists each swap (`Close-Grip Lat Pulldown → Pull-Up · Closest match`) and anything left out without saving. With 2+ gyms it adds `"This changes Upper/Lower 4-day at every gym. To adapt one workout only, start it and choose Adapt for Home gym."` Not shown when everything fits.

---

## Route 2: `/train/workout/$id` (Active Logger & Past Workout View/Edit)

### Purpose
Castiron's signature single-scroll strength logger (TR-3 through TR-11, PG-4, PG-6). Designed for **1-tap set completion**, zero-keyboard load/rep editing on iPhone, automatic rest timer, wake lock, and crash-proof < 100 ms local persistence.

### Layout — iPhone (`390×844`, Active Status)
```text
┌─────────────────────────────────────┐ ← --safe-top
│ [‹] Upper A · 24:18  [kg|lb] [Finish]│ ← Sticky header (wake lock active)
├─────────────────────────────────────┤
│ [Note: Active workout conflict bar] │ ← Only if 2 active workouts synced
├─────────────────────────────────────┤
│ ┌─ Barbell Bench Press ────── [•••] ┐ │ ← [•••]: Warm-ups, Plates, Swap,
│ │ 💡 All sets hit 10 → +2.5 kg      │ │   Superset, Pain flag, Notes, Hist
│ │ SET  PREV     KG     REPS  RIR  ✓ │ │
│ │ [W]  60×8    [ 60 ] [ 8 ]  —  [✓] │ │ ← Completed row (--status-success-soft)
│ │ [1]  80×10   [82.5] [ 8 ] [2] [✓] │ │ ← Completed
│ │ [2]  80×10   [82.5] [ 8 ] [2] [ ] │ │ ← 1-tap switch completes prefill!
│ │ [3]  80×10   [82.5] [ 8 ] [ ] [ ] │ │
│ │ [+ Add set]   [Warm-ups] [Plates] │ │
│ └───────────────────────────────────┘ │
│                                       │
│ ┌─ SS A · Barbell Row ─────── [•••] ┐ │ ← Superset badge (TR-5)
│ │ SET  PREV     KG     REPS  RIR  ✓ │ │   Rest triggers after last exercise
│ │ [1]  70×10   [ 70 ] [10 ] [2] [ ] │ │   in superset round
│ └───────────────────────────────────┘ │
│                                       │
│ [ + Add exercise ]   [Discard workout]│
├───────────────────────────────────────┤
│ Rest 1:42  [−15s] [+15s] [Skip]       │ ← RestTimerBar (56px + --safe-bottom)
│ ██████████░░░░░ Alerts while app open │   (or WorkoutNumberPad when editing)
└───────────────────────────────────────┘
```
- **Responsive & Dynamic Type reflow:** The set list uses `container-type: inline-size; container-name: set-list;` with the four-stage `rem` container-query rules (`> 20.25rem` → `≤ 20.25rem` → `≤ 16.75rem` → `≤ 13.75rem` flex-wrap) defined in [`components.md`](../components.md) §4.5 (single source of truth for column minimums, container widths `332 px` at `390 px` and `280 px` at `320 px`, and stage engage scales; verified to 0 px overflow across `0.875×`–`3.0×`). Real-iPhone Dynamic Type response to `rem` container queries remains **unverified** until K5.

### Layout — Desktop (`1440×900` Split Pane)
```text
┌──────────┬───────────────────────────────────┬──────────────────────────┐
│ Sidebar  │ [‹] Upper A · 24:18  [kg|lb]      │ Barbell Bench Press      │
│          │ [Wake lock on] [Readiness 4/5]    │ [History] [Plates] [Info]│
│          │                        [Finish]   ├──────────────────────────┤
│          ├───────────────────────────────────┤ Last 3 sessions:         │
│          │ Barbell Bench Press        [•••]  │ • Nov 29: 80×10, 10, 10  │
│          │ 💡 All sets hit 10 → +2.5 kg      │ • Nov 22: 80×9, 9, 8     │
│          │ SET  PREV    KG    REPS RIR   ✓   │ • Nov 15: 77.5×10,10,10  │
│          │ [W]  60×8   60     8     —   [✓]  │                          │
│          │ [1]  80×10  82.5   8     2   [✓]  │ PRs: e1RM 106.5 kg (est) │
│          │ [2]  80×10  82.5   8     2   [ ]  │ Best 8RM: 82.5 kg        │
│          │ [3]  80×10  82.5   8     —   [ ]  │                          │
│          │ [+ Add set] [Warm-ups] [Plates]   │ [MuscleMapSVG: Chest]    │
│          │                                   │ Notes: Grip ring finger  │
│          │ [ + Add exercise (a) ]            │                          │
│          ├───────────────────────────────────┤                          │
│          │ Rest 1:42 [−15s] [+15s] [Skip r]  │                          │
└──────────┴───────────────────────────────────┴──────────────────────────┘
```

### Key Sub-surfaces & Flows
- **1-Tap Set Logging & No-Keyboard Editing (Speed Target):**
  - Planned rows prefill from the progression suggestion (PG-4) or last session's sets.
  - Tapping the `✓` `SetCompleteSwitch` (`<input type="checkbox" switch>`) saves the set to Dexie within 100 ms, fires iOS Taptic tick + optional subtle sound, highlights the row in `--status-success-soft`, and auto-starts the exercise's rest timer (TR-4; for supersets, only after the last exercise of the round, TR-5).
  - Tapping a Weight, Reps, or RIR cell on mobile opens the docked **`WorkoutNumberPad`** (no OS keyboard!) with `−2.5 / +2.5`, `kg/lb` switch, Plate Math shortcut, and **`Done & ✓`**.
- **Warm-up Generator (TR-6):** 1-tap `Warm-ups` inserts calculated warm-up sets (`science.md` §12, e.g., `20×10, 55×5, 85×3, 112.5×2`) above working sets with type `W` (excluded from hard-set volume and PRs).
- **Plate Calculator Sheet (TR-6):** Shows selected bar (from `settings.equipment.bars`, per-exercise `exercisePrefs.barId`), collar weight, exact per-side plate breakdown (visual stacked plate diagram + text `"Per side: 25 + 5 + 1.25 kg"`), and nearest achievable lower/upper loads if exact inventory can't hit target.
- **Pain Flag (PG-6):** Tapping a set badge (`[1]`) or exercise `•••` → `"Flag pain / discomfort"` marks `pain: true` (calm warning icon) and pauses automatic progression for that exercise (`exercisePrefs.progressionPaused = true, pausedReason = 'pain'`) with a banner `"Progression paused for Bench Press · Resume when ready"`.
- **Bodyweight & Cardio Modes (TR-7):**
  - `bodyweight` load type shows `BW (+added)` or `BW (−assist)` using latest trend weight for system load; negative numbers allowed cleanly.
  - `time`, `distanceTime`, `weightTime` modes swap columns to `Duration (m:ss)` and `Distance (km/mi)` with an inline stopwatch button.
- **Edit Flow (TR-8):** Exercise `•••` menu provides `Reorder exercises` (move up/down accessible buttons + drag handle), `Replace exercise` (preserves logged sets; opens the swap sheet, `"Suggested for Home gym"`, described in Gyms and equipment fit below), `Group into superset`, `Rest timer duration`, `Add note`, `Remove exercise` (Undo toast). Past workouts open on the same route in view/edit mode (`Save changes` / immediate local persist).
- **Finish Summary (TR-9, TR-11, PR-1):** Tapping **`Finish`** opens the Workout Summary view/sheet: duration, total working sets, total volume (`kg`/`lb`), **PRs hit** (e1RM/rep/volume badges), **Strength Score change** (recomputed immediately; names any newly scored muscle groups when building toward 5/5 coverage per amended PR-1), optional `"Save as new routine"` or `"Update routine template"`, and **`Share summary card`** (TR-11, generates clean high-contrast PNG on `<canvas>` with zero third-party deps and opens Web Share / download).
- **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** Changes nothing in training (weights lifted, sets, reps, RIR/RPE, PRs, volume, and Strength Score remain fully visible) **except** hiding body-weight figures (such as bodyweight-exercise load notes displaying the user's trend body weight) and hiding any estimated exercise energy burn if shown.
- **Dual-Active-Workout Conflict (ARCH §4.9):** If two `active` workouts arrive via sync from two devices, a top warning banner lists the other active workout with **`Finish other`** and **`Discard other`** buttons.

### States
- **Empty workout:** Shows `"+ Add exercise"` prominent primary CTA + quick chips for recent exercises.
- **Loading:** Exercise card skeletons.
- **Offline / Syncing:** 100% offline; every set completion persists to Dexie within 100 ms and survives force-quit/reload.
- **Error:** Unlikely locally; if IndexedDB quota fails, assertive banner with link to `/data` export & `/diagnostics`.
- **Read-only (`v > known`):** Top `"Update Castiron to edit this"` banner disables all set/exercise edits.
- **Long content:** Long exercise names wrap cleanly; workouts with 15+ exercises scroll smoothly without losing the sticky header or rest bar.

### Accessibility
- Focus order follows single-scroll top-to-bottom; desktop inspector is a separate `<aside aria-label="Exercise details">` landmark.
- Rest timer announces ONLY on start (`"Rest timer started for 2 minutes"`), 10 seconds left (`"10 seconds remaining"`), and completion (`"Rest complete"`), never every second (ARCH §16).

---

## Route 3: `/train/history` (Workout History)

### Purpose
Browse, search, filter, and reopen past completed workouts (TR-8).

### Layout
- **iPhone (`390×844`):** Sticky search/filter bar (search by workout or exercise name, filter by program/date), grouped month headers (`December 2026`), workout cards (`Upper A · Sun, Dec 6 · 48 min · 18 sets · 1 PR` + top 3 exercises snippet). Tap opens `/train/workout/$id`.
- **Desktop (`1440×900`):** Split pane — left searchable workout list; right live preview of the selected workout with `"Edit workout"` button.
- **States:**
  - **Empty:** `"Your completed workouts will appear here."` + `"Start workout"`.
  - **Loading:** Month header + 4 workout card skeletons.
  - **Error:** Inline error banner (`"Couldn't load workout history"`) with `"Retry"` button.
  - **Offline / Syncing:** Full local access offline; live-updates via `useLiveQuery`.
  - **Read-only (`v > known`):** Read-only lock pill on newer-schema workouts; opening shows `"Update Castiron to edit this"`.
  - **Long content:** Long history paginates/virtualizes smoothly past 500+ workouts without scroll lag.

---

## Route 4: `/train/routines[/$id]` (Routines & Routine Editor)

### Purpose
Create, organise (with optional folders, PG-7), and edit unlimited free workout routines (PG-1).

### Layout
- **iPhone (`390×844`):** Folder filter chips (`All`, user folders, `+ Folder`), routine cards with `[Start]` and `[Edit]` actions, `"+ New routine"` button. Routine Editor (`$id` or `new`): `Name`, `Folder`, `Notes`, reorderable exercise cards showing target sets (`3 × 8–12 · RIR 2`), rest duration, superset badge, and **Progression rule picker** (`Double progression` [default], `Linear`, `RIR/RPE-based`, `None` + load increment).
- **Desktop (`1440×900`):** Split pane — **left pane (`340px`)** holds the folder filter chips, `"+ New routine"` button, and scrollable **Routine list**; **right pane (`1fr`)** renders the selected Routine Editor with a tabbed/collapsible **Session Volume & Muscle Preview** drawer/panel at the top or side so users can switch routines without losing list context.
- **States:**
  - **Empty:** `"Save workouts you repeat as routines."` + `"+ New routine"` / `"Browse program templates"`.
  - **Loading:** Routine list skeletons; editor loads synchronously from Dexie.
  - **Error:** Inline validation errors (`"Routine name is required"`, max 30 exercises / 20 sets guard) and write-failure toast with `"Retry"`.
  - **Offline / Syncing:** 100% offline; unsaved-changes confirmation guard on navigation.
  - **Read-only (`v > known`):** `"Update Castiron to edit this"` banner disables edits while allowing `"Start workout"` if readable.
  - **Long content:** Routines with 15–30 exercises scroll cleanly with sticky save header.

---

## Route 5: `/train/programs[/$id]` (Programs & Templates)

### Purpose
Choose from 5 evidence-based templates (PG-2: PPL 6d, Upper/Lower 4d, Full Body 3d, 5/3/1, GZCLP) or build a custom multi-day schedule (weekdays or rotation, PG-3) with optional scheduled deloads (PG-5).

### Layout
- **iPhone (`390×844`):** Active program card at top (shows schedule, current week, next workout, `"Edit"` / `"End program"`, plus **`Adapt program`** when some of its exercises don't fit the active gym, PG-8), followed by `"Starter templates"` cards (each shows days/wk, split summary, progression style, a fit line for the active gym such as `"Fits Home gym"`, `"4 swaps for Home gym"` or `"6 swaps for Bodyweight · 2 left out"`, and `"Preview & start"`, whose preview lists each swap and anything left out; a template the gym can't run is disabled with its reason, such as `"Needs a barbell and a rack"` or `"Not enough exercises for Bodyweight"`). Editor (`$id` or `new?template=`): `Program name`, ordered routines list, `Schedule type` (`Weekdays` Mon–Sun toggles OR `Rotation` sequential), `Scheduled deload` (`Off` or `Every 4 / 5 / 6 weeks`), template-specific inputs (e.g. 5/3/1 Training Maxes or GZCLP starting weights).
- **Desktop (`1440×900`):** Split pane — left Program & Schedule Editor; right **Weekly Schedule & Muscle Volume Preview** (shows weekly hard sets per muscle against the 6–20 band so users see balance before starting!).
- **States:**
  - **Empty:** `"Pick a template or link your routines into a schedule."`
  - **Loading:** Active program + template card skeletons.
  - **Error:** Inline validation (`"Select at least one weekday"`, positive Training Max validation for 5/3/1) + storage error toast with `"Retry"`.
  - **Offline / Syncing:** 100% offline; templates instantiate locally in one write transaction.
  - **Read-only (`v > known`):** `"Update Castiron to edit this"` banner on newer-schema programs.
  - **Long content:** Multi-day schedules (6-day PPL) wrap day pills cleanly at 320 px / 200% zoom.

---

## Route 6: `/train/exercises[/$id]` (Exercise Library & Custom Exercises)

### Purpose
Search and filter ~880 offline exercises (TR-1), inspect muscle maps, instructions, personal history/PRs, and create unlimited free custom exercises (TR-2).

### Layout
- **iPhone (`390×844`):** Search bar (`name` & `aliases`, main-thread instant search) + filter chips (`Muscle`, `Equipment`, `Custom only`) plus a `Fits Home gym` toggle chip (PG-8: off in the library, on by default in a workout's `+ Add exercise` sheet, whose header also shows the gym switcher with 2+ gyms), list rows showing exercise name, primary muscle, equipment pill, `"Custom"` badge and, for exercises the active gym can't do, a `"Needs a bench"`-style line. Tapping opens Detail (`/train/exercises/$id`) with `MuscleMapSVG`, `Equipment` & `Load type` (`Barbell · total including bar` or `Dumbbell · per hand`), numbered instructions, personal `History & PRs` link (`/progress/exercise/$id`), and `Exercise preferences` (`Rest timer`, `Load increment`, `Default bar`, `Resume progression` if pain-paused, `Notes`).
- **Custom Exercise Editor (`/train/exercises/new`):** `Name`, `Aliases`, `Equipment`, `Load type`, `Tracking mode` (`Weight × reps`, `Reps`, `Time`, `Distance + time`, `Weight × time`), `Primary muscles`, `Secondary muscles`, `Unilateral` switch, `Default increment`, `Bodyweight fraction` (when bodyweight), `Rest class`, plus calm note: `"Custom exercises track full PRs and history; v1 Strength Score uses standard catalog anchors."`
- **Desktop (`1440×900`):** Split pane — left searchable/filterable exercise list + `"+ Custom exercise"`; right selected Exercise Detail or Custom Editor.
- **States:**
  - **First run:** If catalog hasn't finished initial load, shows `"Exercise library is loading…"` with skeleton rows.
  - **Empty filter:** `"No exercises match these filters · Clear filters"` + `"+ Create custom exercise"`.
  - **Loading:** Skeleton list rows while Dexie opens; main-thread search responds synchronously once loaded.
  - **Error:** Inline validation on custom exercise editor (`"Name and at least one primary muscle are required"`) or storage error toast with `"Retry"`.
  - **Offline / Syncing:** 100% offline.
  - **Read-only (`v > known`):** `"Update Castiron to edit this"` banner on newer-schema custom exercises.
  - **Long content:** Long instruction checklists and alias lists wrap cleanly; exercise list virtualizes smoothly across ~880+ items.

---

## Gyms and equipment fit (PG-8)

### Purpose
Keeps plans doable with the equipment the user has. The user keeps up to 5 gym profiles (a preset plus equipment ticks, edited in Settings → `Gyms & equipment`, see [`account-settings-data.md`](./account-settings-data.md)), and one of them is active. New programs swap in the closest exercise the active gym supports, swap suggestions show only exercises it can do, and one workout or a whole program adapts to another gym in one tap. All copy is in [`content.md`](../content.md) §6; the examples here use a gym named `Home gym`.

### Flows
- **Default:** one profile named `"Gym"` with every item ticked, so nothing is filtered, flagged or swapped until the user picks equipment in onboarding (ON-3) or Settings.
- **Gym switcher (2+ gyms):** `"Training at: Home gym"` menu button on Up next, Today's workout card, the start sheet and the `+ Add exercise` sheet header. Picking a gym makes it active everywhere (the choice syncs with settings). Hidden with one gym.
- **Start sheet:** see Route 1 States. Shown only when the active gym can't do every exercise in the routine; `Adapt for Home gym` changes this workout only (the routine and program stay as written), and exercises with nothing similar at the gym are left out of it and listed.
- **Equipment notice:** see Route 1 States. The program page (Route 5) offers the same **`Adapt program`** even after `Not now`. Adapting writes the program's routines once, and `Undo` restores them in one write.
- **Templates:** template cards (Route 5) and the onboarding program step show the fit line and preview the swaps before anything is saved; the new program's routines already hold the substitutes, so no notice follows.
- **Swap sheet (Route 2 `Replace exercise`):** `"Suggested for Home gym"` lists up to 8 exercises the gym can do, closest first, each with a reason label (`"Same movement"` or `"Same main muscles"`); search follows with the `Fits Home gym` chip on; **`Show all equipment`** adds exercises the gym can't do, each with its `"Needs …"` line.
- **`Fits Home gym` chip (Route 6):** off by default in the library, on by default in a workout's add-exercise sheet (kept for that workout).
- **"Needs …" lines:** built from the missing items, such as `"Needs a bench"` or `"Needs a barbell and a rack"`. Bodyweight exercises always count as available.

### States
- **Offline / Syncing:** 100% offline; gym profiles sync with the rest of settings, and adapting needs no network.
- **Long content:** gym names (up to 40 characters) wrap in the switcher button, its menu and Settings rather than truncating; the start sheet scrolls with its two buttons in the sticky footer.

### Accessibility
- The `Fits Home gym` chip is a `ToggleButton` (`aria-pressed`) whose label includes the gym name.
- The gym switcher is a React Aria `MenuTrigger` + `Menu`, fully usable by keyboard and screen reader; the active gym is marked as selected.
- The start sheet follows [`components.md`](../components.md) §3.3 (focus trap, `Escape` closes, focus returns to the `Start` button); `Adapt for Home gym` comes first in the footer.
- The `UndoToast` after `Adapt program` is announced politely and never steals focus (`components.md` §3.4).

## Graphite Grid restyle (UI-refresh Part B, 2026-12-08)

This section describes the training screens after the Graphite Grid restyle. Where it differs from the layouts above,
this section wins. Roles, accessible names, heading levels, test ids, `data-ui` hooks and URLs did not change.

### Shared recipes (`features/training/components/look.ts`)
- `CAPS_LABEL`: section and KPI labels, `--text-2xs`, weight 700, uppercase, `--tracking-caps`, tertiary text.
- `CARD`: raised surface, 1 px subtle border, `--radius-md`, no shadow.
- `BAND`: a sunken card header with a hairline under it (used by the logger exercise card and the routine slots).
- `ROW` and `ROW_LIST`: hairline-divided lists whose rows are at least 52 px tall with 12 px inline padding.
- `INTERACTIVE`: hover and pressed surfaces; focus is the app-wide 3 px ring; colour transitions run only under
  `motion-safe:`.
- `TIP`: the look of the label on an icon-only `IconButton` (44×44, `aria-label`). React Aria's `TooltipTrigger` and
  `Tooltip` draw it on hover and keyboard focus and close it on Escape; forced colours add a CanvasText border.
- `CHIP`: a small caps tag (equipment, substitution reason) with a hairline border on a sunken surface.
- Accent is used only for the primary action, navigation, focus and selection. Success colour marks good news (gym
  fit, PRs); warning colour marks problems.
- The caps size and tracking come from Part A's `--text-2xs` and `--tracking-caps` tokens, in two places: `CAPS_TYPE`
  in `look.ts` (which `CAPS_LABEL`, `CHIP`, the KPI strip labels and the programs "Active" badge use) and the
  `.set-list-header` rule in `logger/setRow.css`, which is plain CSS and names the same two tokens.
- **Page headers.** The hub, routines, routine detail, programs, program detail and history pages use Part A's sticky
  `PageHeader`. Sub-pages have an icon-only 44×44 back link whose accessible name is unchanged ("Train", "Routines",
  "Programs", "Back to Train"); the hub carries its section links in the header's actions.
  - The logger keeps its own header: it holds the two-line name field, unit and Finish on one row with the KPI strip
    under them, and `PageHeader`'s title row plus actions row would cost a set row above the fold.
- **Accent links.** A `Link` drawn as an accent button ("Choose a starter program", "Edit workout", "Back to Train")
  carries `data-ui="control"`, so forced colours paint it in ButtonFace and ButtonText like a `Button`.

### Logger (`/train/workout/$id`)
- **Header.** Back, the workout name, unit and Finish sit on one row.
  - The name is a two-line textarea (`WorkoutNameField`). It wraps instead of truncating and scrolls inside itself
    after two lines. The `h1` is `sr-only`.
- **KPI strip** (`WorkoutKpiStrip`, `role="group"` "Workout totals"). It shows Duration, Volume and Sets
  (done / planned), with caps labels and tabular values.
  - It sits inside the sticky `<header>`, because TR-13 reads the elapsed time from the header text.
  - It is not a live region. A visually hidden sentence ("2 of 8 working sets done") gives the sets total in words.
  - Volume comes from `computeSessionTotals` (`training/sessionTotals.ts`), the same helper as the finish summary,
    so the two figures are always equal.
- **Exercise card.** One banded card per exercise. The sunken band holds the grip, the name (it wraps), the
  subtitle and the options; the set rows go below it.
  - The footer is one row: a bordered Add set that takes the free width, then Warm-ups and Plates.
- **Set rows.** Done rows get a 3 px success bar on the inline start edge.
  - The bar hangs 4 px into the list's `px-2` padding, so the row keeps its full width and nothing reflows.
  - In forced colours the bar uses the system `Highlight` colour.
  - Do not pad `.set-list`, and do not extend rows to the right.
- **Phone fold.** At 390×844 with two exercises, 7 set rows are fully visible above the fold; the base showed 5. Part
  A hides the floating active-workout bar on the logger route, so the fold is the top of the "Active session
  controls" bar.

### Hub (`/train`)
- **Quick access** is a single card grid (2 columns on phones, 4 from `sm`) with hairline gaps. Each tile has an icon
  in a 36 px sunken square, a label and a tabular count.
- **Recent workouts** are rows with a bold name, a caps date and tabular meta.
- **Up next card:** the routine name is bold, the exercise preview is tertiary, and the week number is a caps label.
- **Desktop "My Routines"** rows are 52 px tall with a 44 px name link.

### Routines (`/train/routines[/$id]`)
- **Routine cards** have a bold name, tabular meta and a tertiary snippet.
  - Selection draws an accent border and outline.
  - Under a hairline, the card shows Start (primary) and Edit, then Duplicate, Folder and Archive (or Unarchive) as
    44×44 icon buttons. Their accessible names are unchanged, and each has a hover and focus label.
- **List column.** At `lg` and up the routine list is 340 px wide (`SplitPane listWidth`).
- **Routine detail.** The title wraps instead of truncating, and the duration estimate is the header's tabular
  subtitle.
- **Editor toolbar.** Start or Resume workout and the volume preview toggle wrap onto a second line when the row is
  narrow.
- **Editor slots** are banded sections: the number (tertiary, tabular), then the exercise name, with "Planned sets" as
  a caps label.
- **Volume preview.**
  - The estimate block is sunken.
  - Each muscle row has a 56 px graphite share bar. The bar is decorative and hidden in forced colours.
  - At 200% text a row wraps: the bar, count and band drop under the muscle name, right-aligned.
  - The MuscleMap props are unchanged, and nothing around the map clips it.

### Programs (`/train/programs[/$id]`)
- **List.**
  - "Starter templates" and "Other programs" are caps headings (same `h2` ids).
  - The Active pill is a caps tag.
  - The gym fit line uses success colour (it used accent before).
  - Past programs are one row list.
- **Detail.**
  - The title wraps.
  - Field group labels ("Schedule type", "Training days") are caps labels.
  - Program routine rows are 52 px with `--radius-sm`; the index number is tertiary.

### History (`/train/history`)
- **Ledger.** Each month gets a caps heading and one card holding a row list.
  - Rows are links that keep `data-ui="card"`. Each shows a bold name, a caps date and tabular meta.
  - On desktop the selected row has a selected surface and a 3 px accent inset bar on the inline start edge. In forced
    colours it gets a `Highlight` outline.
- **Preview pane.** A `Card` (Part A) whose header holds the title and Edit workout, Repeat workout and Delete.
  - The title wraps, and the header buttons wrap under it in the 420 px inspector.
  - Each exercise block has a sunken band header.
  - Set lines are tabular, with a tertiary index column.

### Sheets
- **Add exercise.** The exercise list is a card row list with semibold names and caps chips. The substitution reason
  is a graphite chip; it was an accent pill.
- **Finish summary.**
  - The metrics are one hairline grid of three cells with caps labels and tabular values.
  - The section headings are caps labels.
  - PR badges use success colour.
  - The sheet body is the only scroller; the summary has no height cap of its own, so Save as new routine is
    reachable and Done stays in the footer at every size.
- **Plate calculator.** The result block is sunken with `--radius-md`. The per-side line is bold and tabular, and the
  helper text is tertiary.

### Share card
The share card follows the active theme. Its contrast is tested in both themes (`share/share.test.ts`).
