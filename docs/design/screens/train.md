# Screen Specs — Training (`/train/*`)

**Owner:** B6 (Training).
**Stories:** TR-1 through TR-11, PG-1 through PG-7.

---

## Route 1: `/train` (Training Hub)

### Purpose
Shows the next scheduled workout from the active program (PG-3), lets the user start it or an empty workout in 1 tap, lists recent sessions, and links to Routines, Programs, Exercises, and History.

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ Train                  [Synced ✓]   │
├─────────────────────────────────────┤
│ [Deload suggested banner - optional]│ ← Shown on stall/fatigue (PG-5)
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
- **Deload prompt (PG-5):** Calm info banner when scheduled or fatigue/stall triggered: `"Deload suggested — you've hit stall/fatigue signals on 2 lifts. Start a deload week (−50% sets, −10% load)?"` with `[Start deload]` and `[Not this week]`.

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
- **Responsive & Dynamic Type reflow (`container-type: inline-size; container-name: set-list;` on the set list):**
  - **Padding & container width:** Matches the mockup — at `390 px` viewport, outer page padding is `16 px` each side (`32 px`) and exercise-card padding is `12 px` each side (`24 px`), giving a `334 px` (`20.875rem` at 1×) set-list container. Below `360 px` (e.g., `320 px` viewport), outer padding tightens to `12 px` each side (`24 px`) and card padding to `8 px` each side (`16 px`), giving `280 px` (`17.5rem` at 1×).
  - **Fixed vs. scaling columns:** Set badge (`44 px`) and `SetCompleteSwitch` (`44 px`) stay fixed at `44 px` touch targets (`88 px` total); `Previous` (`min 4.0rem`), `Weight` (`min 3.875rem` / `4.5ch`), `Reps` (`min 3.125rem` / `3.5ch`), and `RIR` (`min 2.75rem`) scale with `rem`.
  - **6-column arithmetic (default `> 20.5rem`):** `88 px + 5×5 px gaps + (4.0 + 3.875 + 3.125 + 2.75)rem = 113 px + 13.75rem`. At `390 px` 1× (`16 px/rem`), `113 + 220 = 333 px ≤ 334 px` (fits cleanly on one line; `Previous` would clip around ~`1.23×` without reflow).
  - **Stage 1 (`@container set-list (max-width: 20.5rem)`):** Triggers well before `1.23×` at `390 px` (at ~`1.02×`) and at all viewports `< 384 px`, moving `Previous` onto a sub-line beneath the set number (`Prev 80×10`). At `320 px` 1× with RIR on: `44 + 44 + 4×4 gaps + 9.375rem (150 px) = 254 px ≤ 280 px`.
  - **Stage 2 (`@container set-list (max-width: 15.5rem)`):** Moves `RIR` onto the sub-line beside `Previous`, leaving `Set + Weight + Reps + ✓` (`100 px + 6.625rem = 312 px ≤ 334 px` at `200%` zoom on `390 px`).
  - **Stage 3 (beyond ~2× text scale, `@container set-list (max-width: 11.5rem)`):** Wraps into a 2-row flex-wrap layout so the row **never scrolls sideways** at any Dynamic Type size.
  - **Unverified on device:** whether `rem` container queries respond automatically to iOS Dynamic Type scaling is tracked under Unverified for the real-iPhone checklist (K5).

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
- **Edit Flow (TR-8):** Exercise `•••` menu provides `Reorder exercises` (move up/down accessible buttons + drag handle), `Replace exercise` (preserves logged sets), `Group into superset`, `Rest timer duration`, `Add note`, `Remove exercise` (Undo toast). Past workouts open on the same route in view/edit mode (`Save changes` / immediate local persist).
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
- **iPhone (`390×844`):** Active program card at top (shows schedule, current week, next workout, `"Edit"` / `"End program"`), followed by `"Starter templates"` cards (each shows days/wk, split summary, progression style, `"Preview & start"`). Editor (`$id` or `new?template=`): `Program name`, ordered routines list, `Schedule type` (`Weekdays` Mon–Sun toggles OR `Rotation` sequential), `Scheduled deload` (`Off` or `Every 4 / 5 / 6 weeks`), template-specific inputs (e.g. 5/3/1 Training Maxes or GZCLP starting weights).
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
- **iPhone (`390×844`):** Search bar (`name` & `aliases`, main-thread instant search) + filter chips (`Muscle`, `Equipment`, `Custom only`), list rows showing exercise name, primary muscle, equipment pill, and `"Custom"` badge. Tapping opens Detail (`/train/exercises/$id`) with `MuscleMapSVG`, `Equipment` & `Load type` (`Barbell · total including bar` or `Dumbbell · per hand`), numbered instructions, personal `History & PRs` link (`/progress/exercise/$id`), and `Exercise preferences` (`Rest timer`, `Load increment`, `Default bar`, `Resume progression` if pain-paused, `Notes`).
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
