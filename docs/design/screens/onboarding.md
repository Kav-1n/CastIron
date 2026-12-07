# Screen Specs — Onboarding (`/welcome`, `/onboarding/$step`)

**Owner:** B7a1 (Onboarding; `program` step slot filled by B6b-1).
**Stories:** ON-1, ON-2, ON-3, ON-4, TG-1, TG-5, WB-3, WB-6.

---

## Route 1: `/welcome` (First-Run Privacy Promise)

### Purpose
Lets a new user start immediately **without creating an account** (ON-1), explains Castiron's local-first privacy stance in plain language, offers Sign In for returning multi-device users, and surfaces iOS Home Screen installation guidance when opened in Safari (ON-4).

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐ ← --safe-top (no bottom tab bar)
│                                     │
│              [ C ]                  │ ← Castiron mark (56px)
│            Castiron                 │ ← --text-3xl bold
│   Strength training and nutrition,  │
│   calm and yours.                   │
│                                     │
│  ┌───────────────────────────────┐  │
│  │ • Works offline, no account   │  │ ← 3 concrete facts, zero hype
│  │ • Free forever, zero ads      │  │
│  │ • Optional E2E encrypted sync │  │
│  └───────────────────────────────┘  │
│                                     │
│  ┌─ iOS Safari tip (ON-4) ───────┐  │ ← Shown only in iOS browser tab
│  │ Add to Home Screen to keep    │  │
│  │ your data safe from Safari's  │  │
│  │ 7-day cleanup.                │  │
│  │ [How to install]              │  │
│  └───────────────────────────────┘  │
│                                     │
│  [        Get started        ]      │ ← Primary lg button (50px)
│  [ I already have an account ]      │ ← Secondary button → /account/signin
│                                     │
│  Skip setup and go straight to app  │ ← Ghost link → /today (targets off)
└─────────────────────────────────────┘ ← --safe-bottom
```

### Layout — Desktop (`1440×900`)
Centered card (`max-w-[520px]`) on `--surface-canvas` with identical hierarchy, plus optional desktop browser `"Install Castiron"` button when `beforeinstallprompt` is supported (ON-4).

### States
- **First run:** Default view above.
- **Offline:** Works 100% offline (`"I already have an account"` still opens `/account/signin`, which notes offline status cleanly).
- **Loading / Error:** Instant render; no network dependency.
- **Long content / 200% zoom:** Vertically scrollable with generous spacing so CTAs never clip off-screen.

### Accessibility
- Focus order: `h1 "Castiron"` → Install tip (if shown) → `Get started` → `I already have an account` → `Skip setup`.

---

## Route 2: `/onboarding/$step` (6-Step Setup Under 2 Minutes)

**Steps:** `units` → `focus` → `profile` → `goal` → `program` → `summary`.
**Global rules across every step (ON-2):**
- Top bar: `[‹ Back]` (steps 2–6), step progress indicator (`"Step 2 of 6"` + slim linear bar with `role="progressbar"`), and **`Skip`** button (`44×44 px`) on EVERY step.
- Zero paywalls, zero legal walls, zero account prompts.
- Skipping `profile` or `goal` leaves targets in `"off"` mode with a friendly prompt on Today to finish later.

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
```text
┌─────────────────────────────────────┐    Desktop (1440×900):
│ [‹]    Step 3 of 6          [Skip]  │    Centered card max-w-[560px],
│ ████████████░░░░░░░░░░░░            │    same header & sticky footer,
├─────────────────────────────────────┤    Enter advances to Next step.
│ About you                           │
│ Used only on your device to         │
│ estimate starting energy targets.   │
│                                     │
│ Equation sex (for BMR formula) [?]  │
│ [ Female ]  [ Male ]  [ Neither ]   │
│                                     │
│ Birth month & year                  │
│ [ Month ▾ ]   [ YYYY ]              │
│                                     │
│ Height                Weight        │
│ [ 178  cm ]           [ 78.5  kg ]  │
│                                     │
│ Typical daily activity (PAL)        │
│ ○ Mostly seated (desk, <5k steps)   │
│ ● Lightly active (5–7.5k / 1–3× wk) │
│ ○ Active (7.5–10k / 3–5× wk)        │
│ ○ Very active (>10k + daily train)  │
│ ○ Extremely active (physical + hard)│
├─────────────────────────────────────┤
│ [            Continue            ]  │ ← Sticky footer + --safe-bottom
└─────────────────────────────────────┘
```

### Step-by-Step Specification

1. **`/onboarding/units` — Units**
   - `Weight & body`: `Metric (kg, cm, ml)` | `Imperial (lb, ft/in, fl oz)`.
   - `Energy`: `Calories (kcal)` | `Kilojoules (kJ)`.
   - Live preview line: `"Example: 80 kg · 178 cm · 2,200 kcal · 250 ml"`.

2. **`/onboarding/focus` — Focus**
   - Multi-choice cards (single selection):
     - **Training & nutrition** (default — full experience)
     - **Strength training** (focuses onboarding on program; targets optional)
     - **Nutrition tracking** (skips `/onboarding/program` unless user wants it)
   - Subtle checkbox at bottom: `"Turn on Numbers-light mode (hide calories and weight)"` (WB-2).
   - **Persistence note:** The `focus` selection is **not persisted** as a schema field; it only seeds `targets.mode` (`Strength training` sets `mode: 'off'`), seeds the initial device-local Today card order (`localStorage['castiron.today.cards']`), and determines which subsequent onboarding steps display.

3. **`/onboarding/profile` — Profile (ON-2, WB-3)**
   - **Equation sex:** `Female` | `Male` | `Neither` — inline explanation: `"Used strictly for the Mifflin-St Jeor metabolic equation (not gender identity). Choosing Neither averages both equation constants."`
   - **Birth year + month:** Determines age for BMR and under-18 safety check (WB-3).
     - **If age < 13:** Calm blocking notice (`"Castiron is designed for people aged 13 and older."`).
     - **If age 13–17 (WB-3):** Shows calm info banner (`"Because you're under 18, weight-loss and weight-gain targets are turned off. You'll still get full strength training and maintenance tracking."`) and automatically skips deficit/rate controls on the Goal step.
   - **Height & Current weight:** Valid range checks (`science.md` §1: height 120–230 cm, weight 30–300 kg). Values outside range do not hard-block; they show an inline confirmation prompt (`"245 cm is outside the typical formula range. Confirm this value?"` + checkbox/confirm).
   - **Activity level:** Exact 5 IOM/FAO PAL radio cards from `science.md` §1 (`Mostly seated 1.40` through `Extremely active 2.20`) with behaviour descriptions.

4. **`/onboarding/goal` — Nutrition Goal (ON-2, TG-5, WB-3)**
   - Hidden/simplified to `"Maintain / Just track"` if under 18 or Numbers-light mode is on.
   - Goal radio cards: `Lose weight`, `Maintain`, `Gain weight`, `Just track (no calorie target)`.
   - For `Lose` or `Gain`: **Weekly rate slider/segmented selector** bounded to safe caps (`Lose`: 0.25–1.0 %BW/wk, default `0.5%`; `Gain`: 0.1–0.5 %BW/wk, default `0.25%`) showing live translated `kg/wk` or `lb/wk` and estimated daily kcal.
   - Optional `Goal weight` (enforces `≥ BMI 18.5`, explaining calmly if lower).
   - Macro preset selector: `Balanced`, `High protein` (recommended for lifters), `Low carb`, `Keto`.

5. **`/onboarding/program` — Starter Program Suggestion (ON-3, Should)**
   - Quick 3-row selector:
     - `Experience`: `New to lifting` | `Intermediate` | `Experienced`
     - `Days per week`: `3` | `4` | `6`
     - `Equipment` (PG-8): `Full gym` | `Home gym` | `Dumbbells & bench` | `Bodyweight`, starting on `Full gym`, plus a **`Customize equipment`** disclosure with the equipment checklist (`Barbell`, `EZ bar`, `Dumbbells`, `Kettlebells`, `Cable`, `Machines`, `Smith machine`, `Bands`, `Other equipment`, `Rack`, `Bench`, `Pull-up bar`, `Dip bars`, with the note `"Bodyweight exercises always count."`). When the ticks match no preset, no preset is selected.
   - Live recommended template card (maps to PG-2: Full Body 3d, Upper/Lower 4d, PPL 6d, GZCLP, or 5/3/1) showing routine names and weekly schedule, with the other templates listed below it. Days decide first: `3` → Full Body and `6` → PPL at every level; at `4`, `New to lifting` → GZCLP, `Intermediate` → Upper/Lower and `Experienced` → 5/3/1. When the equipment rules that template out, Upper/Lower is recommended if it is offered, else Full Body.
   - **Fitted to the equipment (PG-8):** every card shows a fit line for the chosen equipment (`"Fits Home gym"`, `"4 swaps for Dumbbells & bench"`, `"6 swaps for Bodyweight · 2 left out"`), and the recommended card lists each swap (`Barbell Bench Press → Dumbbell Bench Press`) and anything left out (`"Left out — nothing similar fits Bodyweight: Standing Barbell Shoulder Press, Dumbbell Lateral Raise"`) before anything is saved. 5/3/1 and GZCLP are disabled without a barbell, rack and bench (for example `"Needs a barbell and a rack"` at `Dumbbells & bench`); a template that would keep fewer than half of any day's exercises is disabled with `"Not enough exercises for Bodyweight"`. Full Body is never disabled.
   - Footer actions: **`Use this program`** (creates the fitted routines + active program) and **`Not now`** (no program). Both keep the equipment choice for the gym profile: the default `Gym` profile takes the preset's name (for example `Home gym`) or keeps its name for custom ticks. The top-bar `Skip` keeps nothing from this step. Choices are saved with the summary (step 6).

6. **`/onboarding/summary` — Targets Summary & Disclaimer (ON-2, TG-1, WB-2, WB-6)**
   - Shows calculated starting targets clearly labelled **`Initial estimate (±15%)`**:
     - Daily Energy (`2,140 kcal`, adaptive TDEE note: `"After 14 days of logging, Castiron will calibrate this to your real expenditure."`)
     - Protein (`165 g`), Carbs (`218 g`), Fat (`68 g`), Fiber (`30 g`), Water (`2,500 ml`)
     - Selected starter program (if accepted)
   - **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** When Numbers-light was ticked on `/onboarding/focus`, omits the kcal figure and instead shows the **Protein target** prominently alongside the calm line **`Energy target set (hidden)`**, plus Carbs, Fat, Fiber, and Water.
   - If profile/goal was skipped: `"Targets are off for now — you can set them anytime in Targets."`
   - Prominent calm **Medical disclaimer card (WB-6):** `"Not medical advice. Targets and scores are general wellness estimates, not clinical guidance…"`
   - Primary CTA: **`Start using Castiron`** → writes `settings`, `targets`, initial `checkIns` (if targets set), `onboardingCompletedAt`, and navigates to `/today`.

### States & Accessibility
- **Offline / Error / Loading / Read-only:** 100% local; zero network waits; field validation errors tie directly to inputs via `FieldError` (`aria-describedby`).
- **Focus management:** Moving to a new step shifts focus to the step's `<h1>` heading and announces `"Step 3 of 6: About you"`.
