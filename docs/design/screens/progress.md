# Screen Specs — Progress & Targets (`/progress/*`, `/targets`)

**Owner:** B7b (Progress: `/progress*`), B7a1 (Targets: `/targets`).
**Stories:** PR-1 through PR-7, TG-1, TG-4, TG-5, TG-6, WB-1, WB-2, WB-3, WB-4, WB-6.

---

## Route 1: `/progress` (Progress Overview)

### Purpose
Unified analytics dashboard linking Strength Score, Weekly Volume & Freshness, Nutrition Trends, Body Trends, and optional training-day calendar heatmap (PR-1–PR-7).

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ Progress               [Synced ✓]   │
├─────────────────────────────────────┤
│ ┌─ Strength Score ─────── [Detail ›]│ ← PR-1 (shows "Building · 4/5 groups"
│ │ 282 · Building · 4/5 groups [Est.]│   with no level label until 5/5 scored;
│ │ Legs, Back, Chest, Shoulders      │   once 5/5: e.g. "352 · Intermediate")
│ └─────────────────────────────────┘ │
│ ┌─ Weekly volume ──────── [Detail ›]│ ← PR-3
│ │ 68 hard sets · 4 muscles in 6–20  │
│ │ Target band · [View muscle map]   │
│ └─────────────────────────────────┘ │
│ ┌─ Nutrition (7-day avg) ─ [Detail ›]│ ← PR-4 (Numbers-light hides kcal)
│ │ 2,165 kcal/day (target 2,200)     │
│ │ Protein 162 g · 6 of 7 days logged│
│ └─────────────────────────────────┘ │
│ ┌─ Body weight trend ──── [Body ›]  │ ← PR-5 (Hidden in Numbers-light)
│ │ 78.4 kg trend · −0.35 kg/wk       │
│ └─────────────────────────────────┘ │
│ ┌─ Training calendar (PR-7 Should) ┐│
│ │ 12-week heatmap · 44 sessions     │
│ │ [Show data table]                 │
│ └─────────────────────────────────┘ │
├─────────────────────────────────────┤
│ [Today][Food][Train][*Prog][More]   │
└─────────────────────────────────────┘
```

### Layout — Desktop (`1440×900`)
Persistent sidebar + Progress sub-navigation tabs (`Overview | Strength Score | Volume & Freshness | Nutrition | Targets`) over a 2-column responsive grid showing the 4 summary cards plus the 12-week training calendar heatmap & recent PR list.

### States & Accessibility
- **First run / Empty:** Each card cleanly states what unlocks it (`"Log a barbell or dumbbell anchor lift to compute your Strength Score"`), never showing bogus zeroes or broken charts.
- **Loading:** While `useDerived` computes or revalidates (`ARCH §6`), displays fixed-height `LoadingSkeleton` cards matching each chart/tile so layout never shifts (`CLS = 0`).
- **Error:** If a derived computation or Dexie read fails, renders an inline `ErrorState` card (`"Couldn't calculate this summary"` + **`Retry`** button + link to `/diagnostics`) — never a blank chart or silent empty canvas.
- **Offline / Syncing:** Computed 100% locally; live-updates smoothly after sync without resetting scroll position.
- **Read-only (`v > known`) / Long content:** Read-only derived views always render; long PR lists scroll cleanly. Every mini-chart has a plain-English summary and data-table access (PR-6).
- **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** Hides the Body weight trend card and omits kcal figures from the Nutrition summary card (showing Protein average and days logged instead); Strength Score, Volume, and Training calendar remain unchanged.

---

## Route 2: `/progress/strength` (Strength Score Detail & Explanation)

### Purpose
Transparent, non-volatile relative Strength Score (0–600 overall + 5 groups: Legs, Back, Chest, Shoulders, Arms), coverage badge, history chart, and full method/thresholds explanation labelled as estimates (PR-1, `science.md` §9).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **iPhone:** Single column:
  1. Hero Score card: overall score (`--text-3xl`), badge `Estimate`, and coverage:
     - **While `< 5` groups have scored data (amended PR-1):** shows **`Building · n/5 groups`** with **no level label** (e.g., `282 · Building · 4/5 groups`; unscored groups count as `0` in the overall so training a new group for the first time always raises — never lowers — the overall score).
     - **Once all `5/5` groups are scored:** shows the level pill (e.g., `352 · Intermediate (300–399)`).
     - Plain-language reassurance: `"Recomputed after every workout. Moving up in weight, swapping lifts, or training a new group never lowers your score."`
  2. **History Chart (`ChartContainer`):** uPlot line (`--chart-1`, range `3M | 6M | 1Y | All`), text summary, **`Show data table`** toggle.
  3. **Muscle Group Breakdown (5 rows):** `Legs 388`, `Back 364`, `Chest 342`, `Shoulders 314`, `Arms — (Log a curl variation to score)`. Tapping a group expands the contributing anchor lift, its best decayed e1RM, and bodyweight DOTS factor.
  4. **How Strength Score works (collapsible/dedicated section):** Explains DOTS bodyweight normalisation, 180-day decay window, `k_x` exercise conversion factors, and the full 0–600 level threshold table (`Beginner 0–199`, `Novice 200–299`, `Intermediate 300–399`, `Advanced 400–499`, `Elite 500–600`, the labels core `strengthLevel()` returns), explicitly marked **`Heuristic estimates`**.
- **Desktop (`1440×900`):** Left column (`1fr`) holds Hero + History Chart + Method/Thresholds; right column (`420px`) holds the 5 Group Breakdown cards with direct links to each contributing exercise's `/progress/exercise/$id`.

### States & Accessibility
- **Missing body weight:** Shows inline prompt `"Add a weigh-in in Body so Castiron can calculate your bodyweight-relative DOTS score"` + link to `/body`.
- **No eligible lifts yet:** Empty state listing example anchor lifts (`Back Squat`, `Bench Press`, `Deadlift`, `Overhead Press`, `Pull-Up`, `Barbell Row`, `Barbell Curl`).
- **Loading:** Fixed-height skeleton for hero score, chart canvas, and 5 group rows while `strengthHistory` computes.
- **Error:** Inline error card (`"Couldn't compute Strength Score"` + **`Retry`** button) — never renders a blank uPlot canvas.
- **Offline / Syncing / Read-only / Long content:** 100% local derived data; long history charts always pair with text summary + data table.
- **Numbers-light mode (WB-2):** Displays Strength Score and anchor e1RMs normally while omitting the user's raw body-weight value from the DOTS explanation breakdown (`"Normalised by your body weight"` instead of printing the kg/lb number).

---

## Route 3: `/progress/exercise/$id` (Exercise History & PRs)

### Purpose
Deep performance history for one exercise: PR cards, selectable uPlot trend charts (`e1RM`, `Top set weight`, `Session volume`), and complete session table (PR-2).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **iPhone:**
  - Header: `[‹]` Exercise name (`"Barbell Bench Press"`) + `[Info]` link to `/train/exercises/$id`.
  - **PR Strip (3 compact cards):** `Best e1RM: 106.5 kg (est.)`, `Heaviest set: 92.5 kg × 4`, `Best volume: 2,400 kg` + expandable `Best weight by rep count (1–12 reps)`.
  - **Chart (`ChartContainer`):** Metric toggle (`e1RM | Top set | Volume`) + range (`3M | 6M | 1Y | All`) + uPlot canvas + text summary (`"e1RM rose from 98.0 kg to 106.5 kg (+8.5 kg) over 14 sessions"`) + `Show data table` toggle. Footnote: `"e1RM uses the RTS RPE table when RPE/RIR is logged, otherwise Epley (sets ≤ 12 reps)."`
  - **Session History List:** Reverse-chronological cards (`Sun, Dec 6 · 82.5×8, 82.5×8, 82.5×8 · e1RM 104.5 kg`). Tap opens `/train/workout/$workoutId`.
- **Desktop (`1440×900`):** Top PR row (4 cards across), left `1fr` Chart, right `420px` scrollable Session History table.
- **States:**
  - **Empty / single session:** `"Complete a set of Barbell Bench Press to see PRs and charts"` (1 session shows point + `"Log 2 sessions to plot a trend line"`).
  - **Loading:** Fixed-height skeletons for PR strip, chart canvas, and session rows while `exerciseStats` computes.
  - **Error:** Inline error card (`"Couldn't load exercise history"` + **`Retry`**) — never a blank chart.
  - **Offline / Syncing / Read-only / Long content:** 100% local; long session tables paginate/scroll smoothly; Numbers-light does not alter exercise weights or PRs.

---

## Route 4: `/progress/volume` (Weekly Volume, Muscle Heatmap & Freshness)

### Purpose
Displays weekly hard sets per muscle (direct = 1, secondary = 0.5, warm-ups excluded) against the 10-set target and 6–20 effective band, plus the anatomical muscle-map heatmap and estimated recovery freshness with per-muscle reset (PR-3, `science.md` §11).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **Mode toggle:** `[ Weekly volume | Freshness (est.) ]` + week selector (`This week` / previous weeks).
- **iPhone:**
  - `MuscleMapSVG` (front + back) with intensity legend (`0`, `1–5`, `6–10`, `11–20`, `20+ sets` OR `0%`–`100% fresh`).
  - Calm note under Freshness mode: `"Estimated recovery — exponential decay model based on recent hard sets. Reset any muscle that feels ready."`
  - Accessible **Muscle Breakdown Table** (all 17 muscles, sorted by active volume or grouped): e.g. `Chest · 11.5 sets · In 6–20 band` (with horizontal bar showing 6–20 shaded band; > 20 sets shows neutral note `"More volume, diminishing returns"` — never red!). In Freshness mode, each row shows `Quads · 49% fresh (est.)` + **`Reset to 100%`** button (`44×44 px`).
- **Desktop (`1440×900`):** Split pane — left `420px` sticky `MuscleMapSVG` + legend + mode toggle; right `1fr` sortable Muscle Breakdown Table.
- **States & Accessibility:**
  - **Empty:** `"Complete working sets this week to see volume by muscle"`.
  - **Loading:** Skeleton silhouette + 6 table row skeletons while `weeklyVolume` computes.
  - **Error:** Inline error card (`"Couldn't calculate weekly volume"` + **`Retry`**) — never an empty/broken SVG.
  - **Offline / Syncing / Read-only / Long content:** 100% local; selecting a muscle in the table highlights it on the SVG and vice versa; screen readers navigate the complete table cleanly.

---

## Route 5: `/progress/nutrition` (Nutrition & Micronutrient Trends)

### Purpose
7 / 30 / 90-day averages of calories and macros against targets, days logged count, adaptive TDEE trend (when active), and optional micronutrient averages (PR-4, PR-7, TG-2).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **Range toggle:** `[ 7 days | 30 days | 90 days ]` (`SegmentedControl`).
- **Summary strip:** `"26 of 30 days logged (24 complete)"` + average cards for Energy (hidden in Numbers-light), Protein, Carbs, Fat, Fiber, Water — each comparing average to target in calm neutral tone (`"2,165 vs 2,200 kcal target"`).
- **Charts (`ChartContainer`):**
  1. **Daily Calories vs Target** (hidden in Numbers-light): daily bars (`--chart-1`) + dashed target line (`--chart-2`), text summary, `Show data table`.
  2. **Macro Split Over Time:** stacked or multi-line Protein / Carbs / Fat (`--macro-protein`, `--macro-carbs`, `--macro-fat` with distinct dash styles) + `Show data table`.
  3. **Adaptive Expenditure (TG-2):** Shows current TDEE estimate (`2,725 ± 85 kcal/day`) or warm-up progress (`"Log 5 more complete days and 3 more weigh-ins to unlock adaptive expenditure"`).
- **Micronutrient Averages (PR-7, collapsible/tab):** 7/30/90-day average per micronutrient vs reference value, explicitly noting `"Based on N entries with reported values"`.
- **Desktop (`1440×900`):** 2-column chart grid with full-width micronutrient table below.
- **States & Accessibility:**
  - **Empty:** `"Log at least 3 days of food to see nutrition trends"`.
  - **Loading:** Fixed-height chart skeletons while `nutritionDaily` / `tdee` compute.
  - **Error:** Inline error card (`"Couldn't load nutrition trends"` + **`Retry`**) — never a blank chart.
  - **Offline / Syncing / Read-only / Long content:** 100% local; every chart carries text summary + data table.
  - **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** Omits the Daily Calories chart, energy averages, and adaptive TDEE expenditure card; keeps the Macro Split chart (Protein/Carbs/Fat), Fiber/Water averages, Micronutrient averages, and days-logged count visible.

---

## Route 6: `/targets` (Nutrition Targets & Adaptive Settings)

### Purpose
Configure target mode (`Adaptive`, `Static`, `Manual`, `Off`), goal & rate, macro presets, safety limits/floors, check-in weekday, training-day shift, and water target (TG-1, TG-4, TG-5, TG-6, WB-3, WB-4, WB-6).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **iPhone:** Single-column structured form with live sticky **"Current / Proposed Targets"** summary card at top.
- **Desktop (`1440×900`):** Split pane — left `1fr` Target Controls; right `420px` sticky **Live Target Preview & "Why these numbers" Math Card** + Medical Disclaimer (WB-6).

### Controls & Safety Rules
1. **Mode (`SegmentedControl` / Radio cards, TG-4):**
   - **Adaptive (default once profile complete):** Auto-calibrates weekly from weigh-ins & complete days; notes `"Exercise calories are informational only."`
   - **Static (formula):** Mifflin-St Jeor (or Katch-McArdle when BF% known) × PAL; exposes radio choice `"PAL includes exercise (default)"` vs `"Low PAL + 50% of logged exercise"`.
   - **Manual:** Direct `NumberField` inputs for kcal, Protein (g), Carbs (g), Fat (g), Fiber (g).
   - **Off:** Tracking only — hides remaining/target bars across Today and Diary.
2. **Goal & Rate (Adaptive/Static):** `Lose | Maintain | Gain`, rate slider/chips (capped per `science.md` §3), optional `Goal weight` (enforces `≥ BMI 18.5`).
   - **Under-18 guard (WB-3):** Disables Lose/Gain/rate controls with calm explanation.
   - **Pregnancy/lactation guard (WB-4):** Disables deficits and shows active IOM increment badge (`+340 kcal · Trimester 2`).
   - **Floor & BMR safety (TG-5):** Enforces the user's floor from `GOAL_RULE.floors` (`1,200 kcal` female, `1,350 kcal` neither, `1,500 kcal` male, converted to `kJ` when energy unit is `kJ`); shows amber caution below BMR; entering a manual target below floor displays the single-floor acknowledgement copy from [`content.md`](../content.md) §3.2 (naming only the user's own floor in their energy unit) with explicit checkbox `"I understand and want to use this target"`.
3. **Macros:** Preset picker (`Balanced`, `High protein`, `Low carb`, `Keto`, `Custom`), `Lean-mass protein option` toggle (when BF% logged).
4. **Training-day calorie shift (TG-6, Should):** Toggle + percentage selector (default `10%`, mostly carbs shifted onto scheduled program training days while preserving the weekly total).
5. **Weekly check-in weekday:** `Sun`–`Sat` selector + link to `/check-in`.
6. **Water target:** Auto default or custom `ml`/`fl oz`.
7. **Disclaimer (WB-6):** Persistent `"Not medical advice…"` card with clinician guidance notes.
8. **Save action:** Saving creates a new append-only `checkIns` record effective today (`effectiveFrom = today`), preserving all historical days' targets (TG-3).

### States & Accessibility
- **Incomplete profile:** Banner `"Complete your profile (height, age, activity) to enable Adaptive or Static targets"` + inline quick-edit fields.
- **Loading / Error:** Loads synchronously from Dexie `targets` + latest `checkIns`; write failures show inline error banner with `"Retry"`.
- **Offline / Read-only (`v > known`):** Works 100% offline; if `targets` singleton has newer `v`, renders read-only with `"Update Castiron to edit this"`.
- **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** Hides energy (`kcal`/`kJ`) target inputs, energy preview figures, and Goal Weight; shows Protein, Carbs, Fat, Fiber, and Water targets plus the calm notice: `"Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume."`
