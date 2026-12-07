# Castiron Design System & Screen Specifications (D1)

Castiron is a free, private, offline-first strength training and nutrition PWA for **iPhone (390×844, Home Screen standalone)** and **Desktop (1440×900, keyboard-first split panes)**.

This folder (`docs/design/`) is the single visual and interaction source of truth for UI implementation tasks:
- **U1 (Shell & Components):** [`tokens.css`](./tokens.css), [`tokens.md`](./tokens.md), [`ia.md`](./ia.md), [`components.md`](./components.md), [`screens/today.md`](./screens/today.md)
- **B5 (Nutrition):** [`screens/food.md`](./screens/food.md), [`content.md`](./content.md)
- **B6 (Training):** [`screens/train.md`](./screens/train.md), [`content.md`](./content.md)
- **B7a1 (Onboarding, Targets, Wellbeing):** [`screens/onboarding.md`](./screens/onboarding.md),
  [`screens/progress.md`](./screens/progress.md) (`/targets`), [`content.md`](./content.md)
- **B7a2 (Body & Photos):** [`screens/body.md`](./screens/body.md) (`/body`, `/body/photos`),
  [`content.md`](./content.md)
- **B7b (Progress) & B7c (Weekly Check-in):** [`screens/progress.md`](./screens/progress.md),
  [`screens/body.md`](./screens/body.md) (`/check-in`), [`content.md`](./content.md)
- **B8 (Account, Settings, Data, Diagnostics):** [`screens/account-settings-data.md`](./screens/account-settings-data.md), [`content.md`](./content.md)

---

## 1. Design principles

1. **Thumb-fast in the gym, keyboard-fast at a desk.** Logging a planned set takes 1 tap without opening the OS keyboard; logging a recent food takes ≤ 3 taps from Today. On desktop, split panes eliminate modal detours and every primary flow has a single-key shortcut.
2. **Calm, neutral, and honest with numbers.** Never use red alarms, guilt streaks, or moralising labels for food or weight. Show uncertainty (± ranges, `"Estimate"` badges), provenance pills (`USDA`, `OFF`, `Custom`), and "why this number" math behind every score and target.
3. **Zero ads, zero paywalls, zero dark patterns.** Every utility is free and immediate—no locked icons, no trial banners, no quiz-to-paywall onboarding walls, and no account required before logging.
4. **Offline is the normal state, not an error.** Screens never block on a spinner waiting for a server. Local IndexedDB writes render immediately (< 100 ms); network banners appear only when the user invokes an online-only action (account, sync, or consented Open Food Facts lookup).
5. **Accessible from the first pixel.** Dark-only palette with soft lavender accent (`#b8a6f8`) meeting WCAG 2.2 AA in the default dark theme and AAA text in increased-contrast mode; 44×44 px minimum touch targets; iOS Dynamic Type via `-apple-system-body`; colour is never the sole indicator; every chart pairs with a plain-English summary and a data-table view.
6. **One unified mental model across training and nutrition.** Body weight trends, training-day macro shifts, recovery heatmaps, and daily intake live side-by-side without brittle third-party bridges or exercise-calorie double-counting.

---

## 2. What we do better (research pain points → Castiron design)

| # | Competitor pain point (research source) | Castiron design decision |
|---|---|---|
| 1 | **Two-app split & brittle Health sync** — Caliber has no food diary; MFP's strength logger records 0 kcal with no sets/progression (`caliber.md` §6 #3; `myfitnesspal.md` §6 #5; `competitors.md` §4 #1) | Unified Today hub, shared body-weight trend, training-day macro shift (TG-6), and first-class Food + Train tabs in one local-first app. |
| 2 | **Paywalling basics ("loyalty tax")** — MFP/Lose It! paywall barcode scanning, gram macros, Quick Add macros, and CSV export; Caliber paywalls custom exercises, supersets, plate math, and Strength Score (`caliber.md` §6 #1; `myfitnesspal.md` §6 #1; `competitors.md` §4 #2) | Zero subscription tiers or lock icons. Barcode scanner, exact gram macros, Quick Add P/C/F, unlimited custom exercises/routines, supersets, plate math, Strength Score, adaptive TDEE, and CSV/JSON export ship free. |
| 3 | **Per-exercise back-and-forth & manual rest timer** — Caliber forces tapping into each exercise and tapping `Complete`, with manual rest timers (`caliber.md` §3 Flow 3, §6 #7) | Single-scroll workout logger with inline `Previous`, prefilled progression values, 1-tap `<input type="checkbox" switch>` completion (Taptic tick), and auto-start per-exercise rest timer floating across all screens. |
| 4 | **Cramped custom numpad / OS keyboard covering set rows** — Caliber's custom numpad drew complaints and iOS keyboards obscure sticky bars (`caliber.md` §6 #7; `platform.md` §2 & §6 #4) | Large-target inline numeric stepper sheet (44–56 px keys, `−2.5/+2.5` & plate math trigger, `kg/lb` switch) adjusts weight/reps without summoning the OS keyboard; `visualViewport` tracking keeps inputs clear whenever the OS keyboard opens. |
| 5 | **Polluted crowdsourced food DB & missing grams** — MFP duplicates, broken macro math, cup-only entries (`myfitnesspal.md` §6 #2; `competitors.md` §4 #4) | Offline USDA Foundation/SR Legacy ranked first, clear provenance pills (`USDA`, `USDA Branded`, `Open Food Facts`, `Custom`, `Recipe`), grams/ml always available, and automatic `"Check the label"` warning badge + 1-tap `"Fix → save as my food"` when `4P+4C+9F` disagrees by > 25%. |
| 6 | **MFP `servings = total grams` recipe hack** — Recipes lack a final cooked-weight field (`myfitnesspal.md` §3 Flow 6, §7 #5; `competitors.md` §3 #4) | Native optional **"Final cooked weight (g)"** field on recipes so users log either by servings (`1.5 servings`) or exact weighed portion (`185 g`), snapshotting nutrients at log time so edits never corrupt history. |
| 7 | **Exercise-calorie eat-back trap & static targets** — MFP auto-inflates budgets with noisy cardio/wearable burn and never adapts TDEE (`myfitnesspal.md` §6 #5 & #8; `competitors.md` §4 #3 & #8) | Adaptive TDEE from EWMA trend weight + complete intake days with calm weekly check-ins; exercise burn is informational in adaptive mode (and static mode defaults to "PAL includes exercise"). |
| 8 | **Volatile Strength Score & Sunday-3am delay** — Caliber's score drops when increasing weight with fewer reps or swapping lifts, and updates once a week (`caliber.md` §2 Deep-dive, §6 #4) | DOTS-normalised 180-day decayed e1RM recomputed immediately after every workout; progression bumps and swaps never lower the score; dedicated explanation page exposes method, thresholds, and `"Estimate"` labels. |
| 9 | **No desktop parity** — Caliber, Strong, MacroFactor, Fitbod, Carbon, and Alpha Progression lack consumer desktop web loggers; MFP web is dated (`caliber.md` §6 #2; `myfitnesspal.md` §6 #7; `competitors.md` §4 #5) | True desktop layout at ≥ 1024 px with persistent sidebar, split panes (Diary + Add Food, Logger + Exercise History, Program Editor + Preview, Settings Index + Section), and full keyboard shortcuts (`?`). |
| 10 | **Offline gym-basement failures & forced logouts** — Cloud-dependent apps drop sets or stall offline (`caliber.md` §6 #7; `myfitnesspal.md` §6 #6; `competitors.md` §4 #7) | Local-first Dexie IndexedDB writes persist within 100 ms; offline mode is invisible until a network-only action is tapped; active workouts and rest timers survive restarts. |
| 11 | **Survey-fatigue onboarding & dark-pattern paywalls** — MFP's ~60-screen quiz + privacy wall + full-screen trial paywall (`myfitnesspal.md` §3 Flow 1; `competitors.md` §1 Yazio/Cal AI) | Immediate local start ("Get started", no account required), ≤ 6 skippable setup steps under 2 minutes, transparent privacy promise, and zero upsells. |
| 12 | **Guilt-inducing red alarms, raw scale noise & ad clutter** — Red over-budget bars, raw noisy weight graphs, ad banners, and cross-app trackers (`myfitnesspal.md` §4, §6 #3–#4; `competitors.md` §3 #5, §4 #6) | Zero ads/trackers, E2E encrypted sync, neutral slate over-target bars, EWMA trend weight above muted raw dots, and a full **Numbers-light mode** (WB-2) hiding calories and weight. |

---

## 3. Speed targets & verified tap paths

| Target | Required speed | Exact path on iPhone (390×844) | Desktop (1440×900) equivalent |
|---|---|---|---|
| **Log a planned set** | **1 tap** (adjust weight/reps without OS keyboard) | On `/train/workout/$id`, tap the set row's `✓` switch (`<input type="checkbox" switch>`). **1 tap.** To adjust weight or reps first: tap the weight/reps cell → tap `−2.5` / `+2.5` or keypad digit on the inline numeric stepper tray → tap `Done & ✓` (zero OS keyboard). | Press `Space` / `Enter` on focused set `✓`, or adjust weight/reps inline and press `Cmd/Ctrl + Enter` to complete the focused set. |
| **Log a recent food from Today** | **≤ 3 taps** | 1. Tap **Log food** quick action on `/today` (opens `/food/$day/add?tab=recent`, smart recents listed immediately). 2. Tap the recent food's **`+` quick-log button** on the row (logs default/last-used serving to current time-appropriate section) — **2 taps!** Or tap the row (2) → confirm/adjust serving → tap **Add** (3) — **3 taps.** | Click **Log food** on Today (or `Cmd/Ctrl + K` → Log food) → click `+` on recent row (or `Enter` to open serving panel, `Enter` to add). On `/food`, press `n` to focus Add Food search directly. |
| **Quick add (NU-4)** | **≤ 2 interactions** | From `/food/$day` or `/today`: 1. Tap **Quick add** quick action (opens Quick Add sheet with Energy auto-focused; in Numbers-light Energy is hidden and Protein is auto-focused). 2. Type energy (or any macro) and tap **Add** (or `Mod+Enter`). **2 interactions.** | Press `q` → type energy (or any macro) → press `Add` / `Cmd/Ctrl + Enter`. **2 interactions.** |
| **Start today's programmed workout from Today** | **≤ 2 taps** | On `/today`, Today's Workout card shows the scheduled routine (e.g., *"Upper A · Upper/Lower 4-day"*) with a primary **Start workout** button (switching to **Resume workout** if a workout is already active): 1. Tap **Start workout** (opens `/train/workout/$id` — **1 tap!** If optional Readiness check-in TR-10 is enabled, tap rating 1–5 or Skip → logger — **2 taps.**) | Click **Start workout** quick action or Today card button (or press `g` `w` then activate **Start workout**, or `Cmd/Ctrl + K` → Start workout). **1–2 interactions.** |

Time targets: PRD §9 (interactions < 100 ms, LCP < 2.0 s) and ON-2 (setup under 2 minutes); Q4 measures them.

---

## 4. PRD story → screen coverage table

Every **Must (M)** and **Should (S)** story from `docs/PRD.md` §6 is mapped below to its route(s), screen specification file, and implementing task.

### 4.1 Onboarding and profile (ON)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| ON-1 | M | Start without an account | `/`, `/welcome` | [`screens/onboarding.md`](./screens/onboarding.md) | U1, B7a1 |
| ON-2 | M | Set up in < 2 min (units, focus, profile, goal, summary; Skip all) | `/onboarding/$step` | [`screens/onboarding.md`](./screens/onboarding.md) | B7a1 |
| ON-3 | S | Program suggestion from experience/days/equipment | `/onboarding/program` | [`screens/onboarding.md`](./screens/onboarding.md) | B7a1, B6b-1 |
| ON-4 | M | iOS Add to Home Screen & desktop install guidance | `/welcome`, `/today`, `/settings/app` | [`screens/onboarding.md`](./screens/onboarding.md), [`screens/today.md`](./screens/today.md), [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B7a1, B8 |

### 4.2 Today (TD)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| TD-1 | M | Remaining/consumed kcal & macros, water, workout, weight sparkline, check-in card | `/today` | [`screens/today.md`](./screens/today.md) | U1, B5, B6, B7a1, B7a2, B7b, B7c |
| TD-2 | M | 1-tap quick actions (food, scan, quick add, water, workout, weight) | `/today` (+ global add sheet) | [`screens/today.md`](./screens/today.md), [`ia.md`](./ia.md) | U1 |
| TD-3 | M | Sync status visible in shell | Shell header / sidebar | [`ia.md`](./ia.md), [`components.md`](./components.md) | U1, B4b |

### 4.3 Food diary (NU)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| NU-1 | M | Day view: configurable meal sections + chronological timeline toggle | `/food`, `/food/$day` | [`screens/food.md`](./screens/food.md) | B5 |
| NU-2 | M | Entry editing (amount/unit/time/section/delete) + ≥ 5 s Undo toast | `/food/$day` (edit sheet) | [`screens/food.md`](./screens/food.md) | B5 |
| NU-3 | M | Copy yesterday (day or section) & Copy to… | `/food/$day` | [`screens/food.md`](./screens/food.md) | B5 |
| NU-4 | M | Quick add energy and/or P/C/F + optional label | `/food/$day/add?tab=quick`, Quick Add sheet | [`screens/food.md`](./screens/food.md), [`screens/today.md`](./screens/today.md) | B5 |
| NU-5 | M | Water tap-to-add presets, daily total vs target, undo | `/food/$day`, `/today` | [`screens/food.md`](./screens/food.md), [`screens/today.md`](./screens/today.md) | B5 |
| NU-6 | M | Day complete/incomplete flag + auto-flag `< 50%` median | `/food/$day` | [`screens/food.md`](./screens/food.md) | B5 |
| NU-7 | M | Micronutrient drawer vs references + `"data incomplete"` note | `/food/$day` (drawer) | [`screens/food.md`](./screens/food.md) | B5 |
| NU-8 | S | Multi-select entries for copy/move/delete/save-as-meal | `/food/$day` | [`screens/food.md`](./screens/food.md) | B5 |

### 4.4 Food data: search, barcode, custom foods, recipes, meals (FD)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| FD-1 | M | Offline search (USDA + custom + recipes + meals + cached), provenance pills | `/food/$day/add` | [`screens/food.md`](./screens/food.md) | B5 |
| FD-2 | M | Serving selection (g/ml/oz/portions/servings), live nutrient preview, 1-tap log | `/food/$day/add` (detail panel/sheet) | [`screens/food.md`](./screens/food.md) | B5 |
| FD-3 | M | Barcode scan (camera, torch, manual entry, 3-tier lookup, OFF consent) | `/food/$day/scan` | [`screens/food.md`](./screens/food.md) | B5 |
| FD-4 | M | Validation badges (`"Check the label"` + `"Fix → save as my food"`) | `/food/$day/scan`, `/food/$day/add` | [`screens/food.md`](./screens/food.md) | B5 |
| FD-5 | M | Custom foods (label layout or per 100 g/ml, portions, barcode) | `/food/library/foods`, `/food/library/foods/$id` | [`screens/food.md`](./screens/food.md) | B5 |
| FD-6 | M | Recipes (ingredients, servings, optional final cooked weight g) | `/food/library/recipes`, `/food/library/recipes/$id` | [`screens/food.md`](./screens/food.md) | B5 |
| FD-7 | M | Saved meals (save selected entries, 1-tap log as individual entries) | `/food/library/meals`, `/food/library/meals/$id` | [`screens/food.md`](./screens/food.md) | B5 |
| FD-8 | S | Natural-text multi-add (editable parsed rows → Add all) | `/food/$day/add?tab=quick` (or Multi-add tab) | [`screens/food.md`](./screens/food.md) | B5 |
| FD-9 | S | Branded name search on Open Food Facts (explicit submit, consented) | `/food/$day/add?tab=search` | [`screens/food.md`](./screens/food.md) | B5 |
| FD-10 | S | Smart recents weighted by time of day | `/food/$day/add?tab=recent` | [`screens/food.md`](./screens/food.md) | B5 |

### 4.5 Targets and adaptive expenditure (TG)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| TG-1 | M | Formula targets (Mifflin/Katch × PAL, presets, fiber, water) | `/targets`, `/onboarding/summary` | [`screens/progress.md`](./screens/progress.md), [`screens/onboarding.md`](./screens/onboarding.md) | B7a1 |
| TG-2 | M | Adaptive TDEE ± SD after warm-up (or `"log N more days"`) | `/check-in`, `/targets`, `/progress/nutrition` | [`screens/body.md`](./screens/body.md), [`screens/progress.md`](./screens/progress.md) | B7c, B7b |
| TG-3 | M | Weekly check-in (Accept or Keep current; preserves past days) | `/check-in`, `/today` (card) | [`screens/body.md`](./screens/body.md), [`screens/today.md`](./screens/today.md) | B7c |
| TG-4 | M | Target modes (adaptive / static / manual / off) | `/targets` | [`screens/progress.md`](./screens/progress.md) | B7a1 |
| TG-5 | M | Safety limits (floors, rate caps, BMI ≥ 18.5, BMR warning, ack) | `/targets`, `/onboarding/goal` | [`screens/progress.md`](./screens/progress.md), [`screens/onboarding.md`](./screens/onboarding.md) | B7a1 |
| TG-6 | S | Training-day calorie shift (default 10%, mostly carbs) | `/targets` | [`screens/progress.md`](./screens/progress.md) | B7a1 |
| TG-7 | S | Maintenance break suggestion after 12 weeks continuous deficit | `/check-in`, `/today` (card) | [`screens/body.md`](./screens/body.md), [`screens/today.md`](./screens/today.md) | B7c |

### 4.6 Training: library and logger (TR)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| TR-1 | M | Exercise library (~880 offline, filters, muscle-map SVG, instructions, history) | `/train/exercises`, `/train/exercises/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| TR-2 | M | Custom exercises (free, unlimited, tracking modes, muscles, unilateral) | `/train/exercises/new`, `/train/exercises/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| TR-3 | M | Single-scroll logger (inline Previous, set types, RIR/RPE, 1-tap ✓, undo) | `/train/workout/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| TR-4 | M | Auto rest timer (−15s/+15s/skip, sound + switch haptics, wake lock) | `/train/workout/$id` + shell floating bar | [`screens/train.md`](./screens/train.md), [`ia.md`](./ia.md) | B6, U1 |
| TR-5 | M | Supersets/circuits (rest after last exercise of round) | `/train/workout/$id`, `/train/routines/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| TR-6 | M | 1-tap warm-up sets, bounded-knapsack plate calculator, kg/lb toggle | `/train/workout/$id` (sheets) | [`screens/train.md`](./screens/train.md) | B6 |
| TR-7 | M | Bodyweight system load & cardio time/distance modes | `/train/workout/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| TR-8 | M | Reorder, replace (keeps sets), notes, edit past workouts | `/train/workout/$id`, `/train/history` | [`screens/train.md`](./screens/train.md) | B6 |
| TR-9 | M | Finish summary (duration, sets, volume, PRs, Strength Score delta, save routine) | `/train/workout/$id` (finish state) | [`screens/train.md`](./screens/train.md) | B6 |
| TR-10 | S | Readiness check-in (1–5) at workout start | `/train`, `/train/workout/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| TR-11 | S | Share card (generated workout summary image via Web Share) | `/train/workout/$id` (finish state) | [`screens/train.md`](./screens/train.md) | B6 |

### 4.7 Routines, programs and progression (PG)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| PG-1 | M | Routines (rep ranges, target RIR/RPE, rest, supersets, progression rule) | `/train/routines`, `/train/routines/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| PG-2 | M | 5 Templates (PPL 6d, Upper/Lower 4d, Full Body 3d, 5/3/1, GZCLP) | `/train/programs`, `/train/programs/new` | [`screens/train.md`](./screens/train.md) | B6 |
| PG-3 | M | Program schedule (weekdays or rotation), next workout on Today, skip without penalty | `/train`, `/train/programs/$id`, `/today` | [`screens/train.md`](./screens/train.md), [`screens/today.md`](./screens/today.md) | B6 |
| PG-4 | M | Progression suggestions prefilled with 1-line reason, +10% cap, overridable | `/train/workout/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| PG-5 | M | Deloads (scheduled every N weeks + fatigue prompt; sets −50%, load −10%) | `/train/programs/$id`, `/train`, `/train/workout/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| PG-6 | M | Pain flag on set/exercise pauses progression until cleared | `/train/workout/$id`, `/train/exercises/$id` | [`screens/train.md`](./screens/train.md) | B6 |
| PG-7 | S | Routine folders | `/train/routines` | [`screens/train.md`](./screens/train.md) | B6 |

### 4.8 Progress (PR)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| PR-1 | M | Strength Score 0–600 overall & 5 groups, coverage, chart, explanation & thresholds | `/progress`, `/progress/strength` | [`screens/progress.md`](./screens/progress.md) | B7b |
| PR-2 | M | PRs & exercise history (e1RM, best weight/reps, best volume, charts, table) | `/progress/exercise/$id`, `/train/exercises/$id` | [`screens/progress.md`](./screens/progress.md), [`screens/train.md`](./screens/train.md) | B7b, B6 |
| PR-3 | M | Weekly volume per muscle (10-set target, 6–20 band), muscle-map heatmap, freshness | `/progress/volume` | [`screens/progress.md`](./screens/progress.md) | B7b |
| PR-4 | M | Nutrition trends (7/30/90-day averages vs targets, days logged) | `/progress/nutrition` | [`screens/progress.md`](./screens/progress.md) | B7b |
| PR-5 | M | Body trends (weight raw dots + EWMA trend + weekly rate, measurements) | `/body`, `/progress` | [`screens/body.md`](./screens/body.md), [`screens/progress.md`](./screens/progress.md) | B7a2, B7b |
| PR-6 | M | Accessible charts (text summary + data-table toggle on every chart) | All chart screens | [`components.md`](./components.md), [`screens/progress.md`](./screens/progress.md), [`screens/body.md`](./screens/body.md) | U1, B7a2, B7b |
| PR-7 | S | Micronutrient averages; calendar heatmap of training days | `/progress/nutrition`, `/progress` | [`screens/progress.md`](./screens/progress.md) | B7b |

### 4.9 Body (BD)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| BD-1 | M | Weigh-ins (multiple/day, outlier prompt, EWMA trend) | `/body`, `/today` (quick log sheet) | [`screens/body.md`](./screens/body.md), [`screens/today.md`](./screens/today.md) | B7a2 |
| BD-2 | M | Measurements (body fat %, waist, hips, chest, neck, arm, thigh, calf) | `/body` | [`screens/body.md`](./screens/body.md) | B7a2 |
| BD-3 | M | Local-only progress photos (pose tags, side-by-side compare, never synced) | `/body/photos` | [`screens/body.md`](./screens/body.md) | B7a2 |

### 4.10 Account, sync and security (AC)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| AC-1 | M | Create account (username + ≥ 15-char or 6-word passphrase + mandatory kit confirm) | `/account`, `/account/signup` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |
| AC-2 | M | Sign in on another device (merge local default or use account data) | `/account/signin` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |
| AC-3 | M | Automatic & on-demand sync, field-level conflict merge without prompts | Shell SyncBadge, `/account`, `/diagnostics` | [`ia.md`](./ia.md), [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B4b, B8 |
| AC-4 | M | Manage: change passphrase, rotate kit, sessions, recover, reset, delete, sign out | `/account/$flow` (`passphrase`, `kit`, `sessions`, `recover`, `reset`, `delete`, `signout`) | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |
| AC-5 | M | Plain-language security copy (server visibility, unrecoverability warning) | `/account`, `/account/signup`, `/about` | [`screens/account-settings-data.md`](./screens/account-settings-data.md), [`content.md`](./content.md) | B8 |
| AC-6 | S | Recovery-kit check prompt every 90 days | `/today` (gentle banner/card), `/account/kit` | [`screens/today.md`](./screens/today.md), [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |

### 4.11 Data portability (DP)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| DP-1 | M | Export JSON, CSV (sets, diary, body), photos ZIP (offline, no account) | `/data` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |
| DP-2 | M | Import Castiron JSON (idempotent merge by id) | `/data` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |
| DP-3 | S | Import Hevy & Strong workout CSVs (exercise-mapping review step) | `/data` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |

### 4.12 Platform (PL)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| PL-1 | M | Offline-first caching; offline banner only when network is needed | Shell + all screens | [`ia.md`](./ia.md), [`components.md`](./components.md) | B4a, U1 |
| PL-2 | M | Prompt-mode `"Update ready"` toast; never reloads during active workout | Shell + ActiveWorkoutBar | [`ia.md`](./ia.md), [`components.md`](./components.md) | U1, B8 |
| PL-3 | M | Request persistent storage; show usage in Settings | `/settings/storage` (or `/settings/app`), `/diagnostics` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B4a, B8 |
| PL-4 | M | Diagnostics page (versions, storage, sync, errors, Copy report, 6 actions) | `/diagnostics` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |
| PL-5 | M | About & licences page (USDA, OFF ODbL, free-exercise-db, EFF, SecLists, OSS) | `/about`, `/about/licenses` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |
| PL-6 | M | Responsive iPhone bottom nav + Desktop sidebar & split panes + safe areas | Shell, `/more`, all split-pane screens | [`ia.md`](./ia.md), all `screens/*.md` | U1, B5–B8 |
| PL-7 | S | Desktop keyboard shortcuts + `?` help overlay | Shell + KeyboardShortcutsDialog | [`ia.md`](./ia.md), [`components.md`](./components.md) | U1 |
| PL-8 | M | Full Settings (units, diary, targets, training, equipment, wellbeing, OFF) | `/settings`, `/settings/$section` | [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B8 |

### 4.13 Wellbeing and safety (WB)
| Story | Pri | Summary | Route(s) | Screen spec | Task |
|---|---|---|---|---|---|
| WB-1 | M | Neutral language & colours (no good/bad foods, no red over-budget, no streaks) | All nutrition/body/today screens | [`content.md`](./content.md), [`tokens.md`](./tokens.md) | All |
| WB-2 | M | Numbers-light mode (hides calories & weight; keeps habits, protein, training) | `/settings/wellbeing`, `/today`, `/food/$day`, `/body`, `/progress` | [`screens/today.md`](./screens/today.md), [`screens/food.md`](./screens/food.md), [`screens/account-settings-data.md`](./screens/account-settings-data.md) | B5, B7a1, B7a2, B7b, B7c, B8 |
| WB-3 | M | Minors (< 18): no deficits, BMI goals, or loss/gain rates | `/onboarding/profile`, `/onboarding/goal`, `/targets` | [`screens/onboarding.md`](./screens/onboarding.md), [`screens/progress.md`](./screens/progress.md) | B7a1, B7a2, B7c |
| WB-4 | M | Pregnancy/lactation mode (disables deficits, IOM increments) | `/settings/wellbeing`, `/targets` | [`screens/account-settings-data.md`](./screens/account-settings-data.md), [`screens/progress.md`](./screens/progress.md) | B7a1, B7c, B8 |
| WB-5 | M | Low-intake gentle check-in (7-day avg < floor for 14 days → support resources) | `/today` (card), `/check-in` | [`screens/today.md`](./screens/today.md), [`screens/body.md`](./screens/body.md), [`content.md`](./content.md) | B7a1, B7c |
| WB-6 | M | Disclaimers (`"Not medical advice"` + clinician guidance notes) | `/onboarding/summary`, `/targets`, `/about` | [`screens/onboarding.md`](./screens/onboarding.md), [`screens/progress.md`](./screens/progress.md), [`content.md`](./content.md) | B7a1, B8 |

**Coverage check:** 83/83 PRD Must and Should stories mapped.
