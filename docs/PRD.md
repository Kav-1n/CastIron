# Castiron — Product Requirements (PRD)

- Status: **v1.0 (MVP) scope — accepted by coordinator, 2026-12-06**
- Inputs: `docs/research/` R1–R7, ADR-0001…0006, decisions in `docs/CHECKPOINTS.md` (03:20 entry).
- Algorithms: `docs/research/science.md` (cited as §n). Architecture: `docs/ARCHITECTURE.md`.

## Executive summary
- **Castiron** is a free, ad-free, private training + nutrition app for **iPhone and desktop** (one installable PWA,
  ADR-0001), with end-to-end-encrypted sync between devices (ADR-0005). Android is out of scope.
- It combines **Caliber's** strength-first training (fast logging, Strength Score, progression) with
  **MyFitnessPal's** food diary (search, barcode, quick repeat logging), and fixes what users hate about both:
  paywalls on basics, a missing food diary (Caliber), weak strength tracking and polluted data (MFP), no desktop
  parity, offline data loss, ads and privacy risks.
- Differentiators: one app for both halves; **free barcode scanning** and a **provenance-ranked** food database;
  **adaptive expenditure** (MacroFactor-class, free and deterministic); **auto-progression** with optional RIR/RPE;
  a Strength Score that **never drops** because you progressed or swapped an exercise; **desktop split-pane** views;
  **local-first** logging that never loses a set; **open export/import**.
- No paid APIs, no AI services, no telemetry. "Smart" features are transparent deterministic math (science.md).
- MVP = the **Must** items below. **Should** items ship in v1.0 if they pass the quality bar without delaying Musts.

## 1. Vision and principles
**Vision:** the one app a lifter who also cares about food needs — fast in the gym, calm in the kitchen, honest with
numbers, and owned by the user.

| Principle | What it means in practice |
|---|---|
| **Two taps to log** | Repeating a set or a usual food takes ≤ 2 taps from the active screen, with no network wait. |
| **Offline is normal** | Every feature except remote food lookups and sync works with no connection. Nothing is lost. |
| **Honest numbers** | Show sources (provenance pills), uncertainty ("estimate", ± ranges), and the math behind every target and score. |
| **Calm, not guilt** | Neutral colours, no "bad food", no shame streaks, no rapid-loss celebration (science §13). |
| **Your data is yours** | No ads, no trackers, E2E-encrypted sync, full export/import, accounts optional. |
| **Desktop is first-class** | Planning, recipes, programs and analysis are better on a big screen with a keyboard. |

## 2. Users
| Persona | Needs | Today they use |
|---|---|---|
| **P1 "Lifter who tracks macros"** (primary) — trains 3–6×/week, wants to gain strength and manage body composition | Fast set logging, progression guidance, protein/calorie targets that adapt, one app instead of two | Hevy/Strong/Caliber + MFP/MacroFactor, bridged by Apple Health |
| **P2 "MFP refugee"** — logs food daily, tired of paywalls/ads, lifts casually | Free barcode, fast repeat logging, accurate data, simple training log | MyFitnessPal free, Lose It!, Cronometer |
| **P3 "Planner"** — builds programs and recipes on a laptop, reviews trends weekly | Desktop parity, charts, keyboard flow, export | Spreadsheets, Hevy web, Cronometer web |

Users must be **13+**. Under-18s get training and maintenance-energy features only (science §13).

## 3. Differentiators
| Area | Caliber | MyFitnessPal | Best other | **Castiron** |
|---|---|---|---|---|
| Food diary | None | Core, but ads/paywalls | MacroFactor (paid) | Full diary, free, provenance-ranked data |
| Barcode | — | Paywalled since 2022 | Cronometer (free) | Free; local → USDA shards → Open Food Facts (consented) |
| Strength logging | Good, per-exercise back-and-forth | Weak (0 kcal, no progression) | Hevy/Strong | Single-scroll logger, inline Previous, 1-tap repeat |
| Progression | Manual | None | Alpha/Liftosaur (paid/complex) | Double / linear / RIR-based presets, deload prompts |
| Plans & equipment | Wizard asks for your equipment (free); swaps and custom exercises need Plus | — | Fitbod (paid), Alpha Progression (plans need Pro): gym equipment profiles | Up to 5 gym profiles; templates and swaps fit your gym; one-tap adapt with Undo; free |
| Strength Score | Paywalled, volatile weekly drops | — | — | Free, DOTS-normalized, never drops from progress/swaps, explained |
| Expenditure | — | Static | MacroFactor ($72+/yr) | Adaptive TDEE, weekly check-in, free |
| Desktop | Coach portal only | Weak web | Hevy/Cronometer web | Full PWA parity + split panes |
| Offline | Bugs reported | Cloud-dependent | Strong | Local-first; sync later |
| Privacy | Standard | 2018 breach, ads | — | E2E encryption, no ads/trackers/telemetry |
| Price | $72/yr for key features | $80–100/yr | — | Free, open source |

## 4. Platforms and constraints
- **iPhone:** iOS/iPadOS **18.4+**, Safari and Home Screen web app (standalone). **Desktop:** current and previous
  Chrome and Edge (installable), Safari 18.4+ on macOS (installable via "Add to Dock"), current Firefox (in-browser).
- Viewports 390×844 through 1440+ (and up to 2560 without stretching line lengths).
- Hosting: one free Cloudflare Worker + D1, or self-hosted Node + SQLite (ADR-0004). No paid services.
- English UI; metric or imperial; kcal or kJ; dates/numbers via `Intl`.

## 5. Scope at a glance
Priority: **M** = Must (MVP), **S** = Should (v1.0 if ready), **L** = Later (not in v1.0).

| Area | M | S | L |
|---|---|---|---|
| Onboarding & profile | Local-first start, units, profile, goal, targets summary, disclaimers | Program suggestion from experience/days/equipment, fitted to your gym | Import-first onboarding |
| Today | Remaining kcal/macros, quick actions, today's workout, weight trend, check-in card, sync status | Customisable cards | Widgets |
| Food diary | Sections + timeline toggle, edit/move/copy/delete + undo, Copy Yesterday, quick add, water, day complete flag, micronutrient drawer | Multi-select bulk actions, day notes | Fasting timer, meal planner |
| Food data | Offline USDA search, provenance pills, servings, custom foods, recipes with cooked weight, saved meals, barcode tiers, validation badges, OFF consent | Natural-text multi-add, OFF branded name search, smart time-of-day recents, Ask your AI (photo through the user's own assistant) | Label OCR, URL recipe import, regional packs |
| Targets | Formula targets, adaptive TDEE + weekly check-in, macro presets, floors/caps, manual mode, "off" mode | Training-day calorie shift, maintenance-break suggestions | Custom micronutrient targets per nutrient |
| Training | Exercise library + custom exercises, single-scroll logger, set types, RIR/RPE optional, auto rest timer + wake lock, supersets, warm-ups, plate math, kg/lb, bodyweight & cardio tracking modes | Readiness check-in, share card | Video demos, Watch, Live Activities |
| Programs | Routines, templates (PPL, Upper/Lower, Full Body, 5/3/1, GZCLP), schedules, progression presets, deload prompts, pain flag, gym profiles with equipment-aware templates and swaps | Routine folders | Custom rule editor |
| Progress | Strength Score (overall + groups) with explanation, PRs, exercise history charts, weekly volume vs target, recovery heatmap (estimate), nutrition trends, weight trend | Micronutrient averages, calendar heatmap | Age-normalised score, percentiles |
| Body | Weigh-ins, EWMA trend, measurements, local progress photos + compare | Body-fat entry assists | Photo sync |
| Account & sync | Optional account, E2E sync, recovery kit, sessions list, change passphrase, recover, reset, delete, sign-out options | Periodic recovery-kit check | Passkeys (v1.1), email recovery |
| Portability | JSON export/import, CSV export (sets, diary, body) | Hevy/Strong CSV import | MFP/Cronometer import, MCP/BYO-AI |
| Platform | Install guide, offline, update toast, storage persistence, diagnostics, About & licences, responsive split panes | Desktop keyboard shortcuts | Rest-timer Web Push (B9), desktop wrapper (L2) |
| Wellbeing | Neutral language/colours, numbers-light mode, minors rules, pregnancy/lactation mode, low-intake check-in | — | — |

## 6. Requirements and user stories
Story IDs are referenced by tasks and E2E tests. Each story's acceptance criteria (AC) are testable.

### 6.1 Onboarding and profile (ON)
- **ON-1 (M) Start without an account.** As a new user I can use the app immediately. *AC:* first launch shows a
  welcome screen with the privacy promise and "Get started"; no account prompt blocks use; data is stored locally.
- **ON-2 (M) Set up in under 2 minutes.** Steps: units → focus (training / nutrition / both) → profile (equation sex
  with explanation and a "neither" option, birth year + month, height, current weight, activity level from science §1
  PAL table) → nutrition goal (lose / maintain / gain + rate per §3, or "just track") → summary of targets with
  "Not medical advice". *AC:* every step has "Skip"; skipping profile leaves targets off with a prompt to finish;
  values outside §1 valid ranges ask for confirmation; under-18 hides lose/gain and rates.
- **ON-3 (S) Program suggestion.** Experience, days/week and equipment suggest a template (§6.7). *AC:* accepting
  creates the program and its routines, fitted to the chosen equipment (PG-8); "Not now" skips the program but
  keeps the equipment choice; 5/3/1 and GZCLP are offered only with a barbell, rack and bench.
- **ON-4 (M) Install guidance.** *AC:* on iOS Safari (not standalone) a dismissible card explains Share → Add to Home
  Screen and why (permanent storage); desktop shows the browser install action where supported.

### 6.2 Today (TD)
- **TD-1 (M)** Today shows calories and protein/carbs/fat **remaining or consumed** (user choice) against targets,
  water, today's planned workout (from the active program) or "Start workout", weight trend sparkline, and the
  weekly check-in card when due. *AC:* updates live as entries change; neutral colours when over target.
- **TD-2 (M) Quick actions:** log food (search), scan barcode, quick add, add water, start workout, log weight.
  *AC:* each reachable in 1 tap from Today on iPhone and via keyboard on desktop.
- **TD-3 (M) Sync status** (local only / synced at time / syncing / offline / needs attention) visible in the shell.
- **TD-4 (S) Today charts** (Kavin, 2026-12-08; built with the UI refresh): the weight-trend sparkline of TD-1 and
  this week's training as one bar per day, both small inline SVG. *AC:* the sparkline is hidden in numbers-light mode
  (WB-2); each has a text summary and a data table (PR-6).

### 6.3 Food diary (NU)
- **NU-1 (M) Day view.** Date navigation (previous/next, date picker, swipe on touch), entries grouped by
  configurable meal sections (default Breakfast 05:00, Lunch 11:00, Dinner 16:00, Snacks 20:00; editable names/
  times/count) **or** a chronological timeline (toggle). Totals per section and day; targets and remaining.
- **NU-2 (M) Entry editing.** Tap an entry to change amount/unit, time, section, or delete. Deletes and moves have
  **Undo** (toast, ≥ 5 s). *AC:* edits recompute from the entry's nutrient snapshot without network.
- **NU-3 (M) Copy.** "Copy yesterday" (whole day or one section) and "Copy to…" for selected entries. *AC:* copies
  create new entries with the same snapshots at the target day/section.
- **NU-4 (M) Quick add** energy and/or protein/carbs/fat, with an optional label. *AC:* at least one value is
  required; blank energy is derived as 4P + 4C + 9F and marked as derived; in numbers-light mode (WB-2) the energy is
  stored but never shown.
- **NU-5 (M) Water.** Tap-to-add presets (default 250 ml / 8 fl oz, editable), daily total vs target (§6), undo.
- **NU-6 (M) Day completeness.** A day can be marked complete/incomplete; days with intake < 50% of the median are
  auto-flagged "looks incomplete" with a one-tap confirm (§2). *AC:* the flag feeds adaptive TDEE.
- **NU-7 (M) Micronutrient drawer.** Expand a day (or entry) to see fiber, sugars, added sugars, sodium, saturated
  fat, cholesterol, potassium, calcium, iron, vitamins C and D vs reference values (§5), with "data incomplete"
  shown when some entries lack a nutrient.
- **NU-8 (S) Multi-select** entries for copy/move/delete/save-as-meal.
- **NU-9 (S) Week strip** (Kavin, 2026-12-08): the diary shows the last 7 days of energy against the target, ending at
  the day in view; each bar opens its day. *AC:* a day over its target keeps the neutral colour (WB-1); in
  numbers-light mode the strip shows protein against its target instead (WB-2); a text summary and a data table
  (PR-6).

### 6.4 Food data: search, barcode, custom foods, recipes, meals (FD)
- **FD-1 (M) Offline search.** One field searches bundled USDA foods + my custom foods + recipes + saved meals +
  previously fetched items, ranked by personal frequency/recency, then source (ADR-0006 §2). *AC:* p95 < 50 ms per
  keystroke on iPhone 15 Pro emulation; works offline; each result shows a provenance pill and kcal per default
  serving; empty query shows recent and frequent foods.
- **FD-2 (M) Serving selection.** Choose quantity and unit (g, ml where applicable, oz, the food's portions,
  servings for recipes); live nutrient preview; log to the current day/section in one tap.
- **FD-3 (M) Barcode scanning.** Camera scan on iPhone (standalone) and desktop webcams; torch toggle where
  available; manual code entry. Lookup tiers: local → USDA Branded shards → Open Food Facts (first-use consent with
  "Always allow"; Settings toggle). *AC:* a cached or local hit shows in < 300 ms; not-found offers "Create food" with
  the barcode prefilled; no Open Food Facts request is made without consent.
- **FD-4 (M) Validation badges.** Remote/branded items failing ADR-0006 checks show "Check the label" with
  "Fix → save as my food".
- **FD-5 (M) Custom foods.** Enter per serving (label layout: serving size, calories, fat, saturated, trans,
  cholesterol, sodium, carbs, fiber, sugars, added sugars, protein, vitamin D, calcium, iron, potassium) or per
  100 g/ml; portions; optional barcode. *AC:* energy required or derived from macros; stored per 100 g/ml.
- **FD-6 (M) Recipes.** Ingredients from search with amounts, number of servings, optional **final cooked weight**;
  per-serving and per-100 g cooked nutrition; log by servings or by grams. *AC:* editing a recipe never changes past
  diary entries.
- **FD-7 (M) Saved meals.** Save selected entries as a meal; log a meal in one tap (creates individual entries).
- **FD-8 (S) Natural-text multi-add.** "200g chicken breast, 150 g cooked rice, 1 banana" → parsed rows with best
  matches, editable, then "Add all". Works with iOS dictation. Parser in `core/text`, deterministic.
- **FD-9 (S) Branded name search** on Open Food Facts on explicit submit only (consent; ≤ 1 request/6 s).
- **FD-10 (S) Smart recents** weighted by time of day (foods usually logged around now rank first).
- **FD-11 (S) Ask your AI.** Log a meal from a photo with the assistant the user already uses (ChatGPT, Claude or
  Gemini; free plans work), with no AI service, API key or account connection in Castiron (ADR-0008). Add Food → Ask
  AI: take or pick a photo; "Copy prompt & share photo" copies a fixed prompt and opens the share sheet; the user
  pastes the prompt in their AI app and pastes the reply back. The AI only names foods and estimates grams (ml for
  drinks); energy and nutrients always come from Castiron's food database. *AC:* the photo is re-encoded on the
  device (no EXIF/GPS, long edge ≤ 2,048 px), kept in memory only, and never stored, synced or uploaded; Castiron
  makes no network request in the flow; a privacy notice shows before first use on each device; desktop gets a
  copy-photo flow, and Copy prompt, Save photo and Describe instead (FD-8) remain as fallbacks; a pasted reply
  (≤ 10,000 characters; code block, list or table) becomes FD-8's review rows with skipped lines counted; every row
  shows an "AI estimate" chip under a banner that photo portions are often off by about a third; nothing is saved
  until "Add all", and saved entries are marked as estimates; numbers-light (WB-2) holds.

### 6.5 Targets and adaptive expenditure (TG)
- **TG-1 (M) Formula targets.** BMR (Mifflin; Katch-McArdle when body fat % known) × PAL; goal delta from rate (§3);
  macros by preset (balanced / high-protein / low-carb / keto / custom; §4); fiber 14 g/1,000 kcal; water target.
  *AC:* matches science.md worked examples exactly (unit tests).
- **TG-2 (M) Adaptive TDEE.** Daily estimate with ± range from weigh-ins and complete intake days (§2), shown after
  warm-up (≥ 14 days, ≥ 8 weigh-ins, ≥ 70% complete days), otherwise "log N more days". *AC:* the 21-day test vector
  gives 2,725 ± 1 kcal.
- **TG-3 (M) Weekly check-in** on a chosen weekday: trend change, average intake, expenditure estimate, proposed
  targets (change clamped to ±max(100 kcal, 5%)); **Accept** or **Keep current**. *AC:* accepted targets apply from
  that day and past days keep the targets that applied then.
- **TG-4 (M) Modes:** adaptive (default once profile complete), static (formula; "PAL includes exercise" by default
  or "low PAL + 50% of logged exercise"), manual (user-set kcal/macros), off (tracking only). Exercise calories are
  informational in adaptive mode.
- **TG-5 (M) Safety limits:** floors 1,200 (female equation) / 1,500 (male) / 1,350 (neither) kcal; rate caps;
  goal weight ≥ BMI 18.5; warning below BMR; going below a floor needs explicit acknowledgement; no deficits for
  under-18s or in pregnancy/lactation mode (§3, §13).
- **TG-6 (S) Training-day shift:** optionally move a share of weekly calories (default 10%, mostly carbs) to scheduled
  training days, keeping the weekly total.
- **TG-7 (S) Maintenance break** suggestion after 12 weeks of continuous deficit (§3).

### 6.6 Training: library and logger (TR)
- **TR-1 (M) Exercise library.** ~880 curated exercises (ADR-0006 §4) searchable offline by name/alias, filterable by
  muscle and equipment; detail shows muscles (muscle-map SVG), equipment, instructions, my history and PRs.
- **TR-2 (M) Custom exercises** (free, unlimited): name, equipment/load type, tracking mode (weight × reps, reps,
  time, distance + time, weight × time), primary/secondary muscles, unilateral flag.
- **TR-3 (M) Single-scroll logger.** Start an empty workout or a routine/program day. Each exercise shows set rows:
  set # and type (warm-up / working / drop / failure), **Previous** (same exercise, last session), weight, reps,
  optional RIR or RPE (setting), ✓. Rows are prefilled from the progression suggestion or last session, so
  **completing a prefilled set is 1 tap**. *AC:* a completed set is persisted locally within 100 ms and survives a
  force-quit; adding a set copies the previous one; delete has Undo.
- **TR-4 (M) Rest timer** auto-starts on ✓ with per-exercise defaults (§11: 3:00 heavy compound, 2:00 compound,
  1:30 isolation, 1:00 high-rep), −15 s/+15 s/skip, visible on every screen during a workout; sound + Taptic-style
  feedback where supported; **screen wake lock** during an active workout (setting, on by default).
- **TR-5 (M) Supersets/circuits:** group exercises; rest starts after the last exercise of a round.
- **TR-6 (M) Warm-ups and plates.** One-tap warm-up sets (§12) and a plate calculator using my bar/plates inventory
  (bounded-knapsack, §12). kg/lb shown per my setting; values are stored as entered (§12 units).
- **TR-7 (M) Bodyweight and cardio.** Bodyweight exercises use my latest trend weight for system load; time/distance
  modes record duration/distance.
- **TR-8 (M) Edit flow.** Reorder, replace (keeps sets), add notes per exercise/workout, edit past workouts.
  *AC:* Replace suggests up to 8 similar exercises that fit the active gym (PG-8), and "Show all equipment" lists
  the rest.
- **TR-9 (M) Finish summary.** Duration, sets, volume, PRs hit, Strength Score change; option to save as routine.
  An active workout resumes after app restart and is visible on other devices after sync.
- **TR-10 (S) Readiness check-in** (1–5) at start; feeds deload signals (§10).
- **TR-11 (S) Share card:** a generated image of the workout summary shared via the system share sheet.
- **TR-12 (M) Repeat a past workout** (Kavin, 2026-12-08): from a completed workout, start a new one with the same
  exercises, order, superset groups, rest and slot notes, and its logged sets (warm-ups included) as the plan; the
  readiness check-in applies; not while another workout is active. A past workout can also be saved as a routine.
- **TR-13 (M) Edit workout times** (Kavin, 2026-12-08): change a completed workout's date, start and end time, or an
  active workout's start time. Times can't be in the future, an end before the start falls on the next day, and
  the change can be undone.
- **TR-14 (M) Rest control on every exercise** (Kavin, 2026-12-08): each exercise card in the logger and in the
  routine editor shows its rest ("Rest 2:00", "Rest off") with presets Off, 1:00, 1:30, 2:00, 3:00, a custom value
  and the default.
- **TR-15 (S) Session comparison** (Kavin, 2026-12-08): the finish summary compares this session's volume and duration
  with the last five completed sessions of the same routine (the same routine id, else the same name) as small bars.
  *AC:* hidden when there is no earlier session; neutral wording and colours (WB-1); a text summary and a data table
  (PR-6).

### 6.7 Routines, programs and progression (PG)
- **PG-1 (M) Routines:** exercises, sets with rep ranges, target RIR/RPE, rest, superset groups, per-exercise
  progression rule (double — default; linear; RIR/RPE-based; none). Unlimited and free.
- **PG-2 (M) Templates:** Push/Pull/Legs (6 d), Upper/Lower (4 d), Full Body (3 d), 5/3/1 (4 d, with its own wave
  scheme), GZCLP (4 d, with its own stage scheme). Instantiating creates editable routines + a program.
- **PG-3 (M) Program schedule:** by weekday or rotation; Today shows the next workout; skipping is allowed without
  penalty.
- **PG-4 (M) Progression suggestions** prefilled in the logger with a one-line reason ("All sets hit 12 → +2.5 kg,
  aim for 8"), per §10; automatic jumps capped at +10%; the user can always override.
- **PG-5 (M) Deloads:** scheduled every N weeks (default off; 4–6 configurable) and suggested when the program's
  cadence is due or when at least 2 of core's 3 fatigue signals fire over the last 14 days (§10; stalls only drive
  the per-exercise reset); deload prescription sets −50%, load −10%.
- **PG-6 (M) Pain flag** on a set/exercise pauses progression for that exercise until cleared (§13).
- **PG-7 (S) Routine folders.**
- **PG-8 (M) Gym profiles & equipment-aware plans.** As a lifter who trains in more than one place, I save up to 5
  gyms (a name, equipment and fixed kit: rack, bench, pull-up bar, dip bars) from presets (Full gym, Home gym,
  Dumbbells & bench, Bodyweight) or by ticking items, and pick one as active. *AC:* bodyweight exercises always
  count as available; a template instantiated for a gym swaps in the closest exercise the gym supports and lists any
  it leaves out; during a workout, Replace and the add-exercise sheet show exercises that fit the active gym by
  default; starting a routine the gym can't do as planned offers a one-session adaptation that leaves the routine
  unchanged; a whole program can be adapted in one write with Undo; all of it works offline, free, without an
  account.
- **PG-9 (S) Estimated routine duration** (Kavin, 2026-12-08): routine cards, the routine header and the editor show
  "about 45 min", computed from the planned sets, rest and supersets (45 s per untimed set, 60 s setup per
  exercise, rounded to 5 minutes).

### 6.8 Progress (PR)
- **PR-1 (M) Strength Score** 0–600 overall and per group (Legs, Back, Chest, Shoulders, Arms) with level labels,
  coverage ("4/5 groups"), history chart, and an explanation page showing the method and all thresholds, labelled
  as estimates (§9). Recomputed after every workout. *AC:* adding load with fewer reps, swapping exercises, or
  training a group for the first time never lowers any group score or the overall score (a group with no scored data
  counts as 0 in the overall); until all five groups are scored the overall shows "Building · n/5 groups" with no
  level label, and the finish summary names newly scored groups; worked examples in §9 pass as unit tests.
- **PR-2 (M) PRs and exercise history:** e1RM (RTS table when RPE/RIR logged, else Epley; ≤ 12 reps; §8), best weight
  per rep count, best volume; charts of e1RM/top set/volume; session table.
- **PR-3 (M) Weekly volume** per muscle (hard sets, secondary = 0.5; §11) against the 10-set target and 6–20 band,
  plus a **muscle-map heatmap** of volume and estimated freshness (labelled estimate; reset per muscle).
- **PR-4 (M) Nutrition trends:** 7/30/90-day averages of calories and macros vs targets, days logged.
- **PR-5 (M) Body trends:** weight (raw dots + EWMA trend, weekly rate), measurements.
- **PR-6 (M) Accessible charts:** every chart has a text summary and a data-table view.
- **PR-7 (S) Micronutrient averages; calendar heatmap of training days.**
- **PR-8 (S) Readiness trend** (Kavin, 2026-12-08): the last 14 readiness check-ins (1–5) next to the volume of each
  of those sessions. *AC:* shown while the readiness check-in is on or any check-in exists; a text summary and a data
  table (PR-6).

### 6.9 Body (BD)
- **BD-1 (M) Weigh-ins** (any time; multiple per day allowed) with outlier prompt (§2) and the EWMA trend.
- **BD-2 (M) Measurements:** body fat %, waist, hips, chest, neck, arm, thigh, calf.
- **BD-3 (M) Progress photos** stored **on this device only** (not synced; included in exports), with pose tags and
  side-by-side compare.

### 6.10 Account, sync and security (AC)
Implements ADR-0003/0005; flows listed in ADR-0005 §4.
- **AC-1 (M) Create account** (username + passphrase ≥ 15 chars or generated 6-word passphrase) from Settings; the
  **recovery kit** step (copy/download/print + confirm two groups) is mandatory; existing local data uploads.
- **AC-2 (M) Sign in on another device;** choose to merge this device's local data (default) or discard it.
- **AC-3 (M) Sync** automatically (ADR-0003 §12) and on demand; conflicts resolve per field without prompts.
  *AC:* two devices editing offline converge after reconnect with no lost acknowledged writes (E2E + property tests).
- **AC-4 (M) Manage:** change passphrase, regenerate recovery kit, list/revoke sessions, recover with kit (rotates
  the kit), reset account from a signed-in device, delete account, sign out (keep or remove local data).
- **AC-5 (M) Plain-language security copy:** what the server can and cannot see; that losing both passphrase and
  kit with no signed-in device loses the cloud copy.
- **AC-6 (S) Recovery-kit check** prompt every 90 days.

### 6.11 Data portability (DP)
- **DP-1 (M) Export** all data as JSON (versioned schema) and CSV (one row per set; one row per diary entry;
  body metrics), plus photos as a separate archive. Works offline and without an account.
- **DP-2 (M) Import** a Castiron JSON export (merges by id; idempotent).
- **DP-3 (S) Import** Hevy and Strong workout CSVs (exercise-name mapping with a review step for unmatched names).

### 6.12 Platform (PL)
- **PL-1 (M) Offline:** shell, food database, exercise library and scanner are cached on first load; an offline
  banner appears only when an action needs the network.
- **PL-2 (M) Updates:** "Update ready" toast; never reloads during an active workout; applies on next launch.
- **PL-3 (M) Storage:** request persistent storage; show usage in Settings.
- **PL-4 (M) Diagnostics drawer** (ADR-0001 §9): versions, storage, sync state, recent errors, "Copy report". No
  telemetry is ever sent.
- **PL-5 (M) About & licences** page with all required attributions (ADR-0006 §5).
- **PL-6 (M) Responsive layouts:** iPhone bottom navigation; desktop sidebar with split panes (e.g. diary + search,
  logger + exercise history, program editor + preview); safe areas respected in standalone mode.
- **PL-7 (S) Desktop keyboard shortcuts** (search, new entry, next/previous day, help overlay `?`).
- **PL-8 (M) Settings:** appearance (PL-9), units, energy unit, diary sections/mode, targets mode, RIR/RPE display,
  rest defaults, gyms & equipment (gym profiles; bars, plates, dumbbells), wake lock, Open Food Facts lookups,
  numbers-light, pregnancy/lactation, account, export/import, diagnostics, about.
- **PL-9 (M) Appearance:** light and dark themes. The default follows the device (`prefers-color-scheme`), and
  Settings offers System, Light and Dark, stored on each device and not synced. Increased contrast and forced colours
  work in both themes, and every text and control meets WCAG 2.2 AA in both. The theme applies before the first paint
  with no flash and no inline script (strict CSP), and charts redraw when it changes. The look is Graphite Grid with a
  lavender accent: a cool grey light theme and a deep blue-black dark theme, lavender for actions (`#6046b8` light,
  `#b8a6f8` dark), teal for Energy and the Strength tier, blue for protein and info, the Figtree typeface served from
  the app itself (SIL OFL 1.1), framed 44 px number cells, and about 14 movement-pattern glyphs drawn for Castiron on
  exercise cards and lists. Lavender is not the only identifying feature; layout and typography carry the look.
  *(Added 2026-12-08 by Kavin's decisions, replacing the dark-only look of 2026-12-06: light and dark at 02:35 UTC,
  Figtree at 02:45, Graphite Grid with lavender and the glyphs at 03:37. See ADR-0002's 2026-12-08 amendment and
  `docs/notes/UI-directions.md`; built in `UI-theme`, `UI-glyphs` and `UI-refresh`.)*

### 6.13 Wellbeing and safety (WB)
- **WB-1 (M)** Language and visuals per science §13: no good/bad foods, no "earn/burn", no red over-budget alarms,
  no failure streaks, no weight projections; weight shown as a trend.
- **WB-2 (M) Numbers-light mode** hides every energy value (intake, targets, remaining, expenditure, burn) and every
  body-weight value (weigh-ins, trend, charts, goal weight); habits, macros, micronutrients and training remain.
  Energy rings and bars give way to the protein bar. Weigh-ins can still be logged, without echoing the value. Weekly
  adaptive check-ins (TG-3) pause while it is on, with a calm note, and resume when it is turned off. *(Amended
  2026-12-06 after the D1 design review: the pause and the Quick add rule in NU-4 were previously unstated.)*
- **WB-3 (M) Minors:** age from birth year/month; under 18 → no deficits, BMI goals or rates.
- **WB-4 (M) Pregnancy/lactation mode** disables deficits and applies IOM increments (§13).
- **WB-5 (M) Low-intake check-in:** 7-day average below the floor for 14 days → gentle message with support resources
  (list verified before release, K6) instead of praise.
- **WB-6 (M) Disclaimers:** "Not medical advice" at onboarding and next to targets; clinician guidance notes (§13).

## 7. Proposed information architecture (D1 refines)
- **iPhone:** bottom tabs **Today · Food · Train · Progress · More**; a prominent add action on Today and Food; the
  active-workout bar and rest timer float above the tabs.
- **Desktop (≥ 1024 px):** left sidebar with the same sections + Settings; content uses split panes; diary and
  logger keep search/history panes open; keyboard focus order follows reading order.
- Deep links: `/today`, `/food/:date?`, `/train`, `/train/workout/:id`, `/train/routines`, `/train/programs`,
  `/progress`, `/progress/exercise/:id`, `/body`, `/settings/*` (route list finalised in ARCHITECTURE/D1).

## 8. Algorithms (normative references)
| Feature | Source | Notes |
|---|---|---|
| BMR, PAL | science §1 | Mifflin default; Katch when BF% known; "neither" averages constants |
| Adaptive TDEE | §2 | Constants as listed; test vector 2,725 kcal |
| Goals, floors | §3, §13 | Defaults: −0.5 %BW/wk loss, +0.25 gain |
| Macros, fiber | §4 | Protein first, fat %, carbs remainder |
| Micronutrient references | §5 | Display only |
| Water | §6 | Default target per §6 |
| Exercise energy | §7 | Informational in adaptive mode |
| e1RM | §8 | RTS table (verify source, K6) else Epley; r ≤ 12 |
| Strength Score | §9 | DOTS; heuristic thresholds labelled estimates (K7) |
| Progression, deload | §10 | Double/linear/RPE; +10% cap |
| Volume, rest, freshness | §11 | Secondary 0.5; freshness labelled estimate |
| Warm-ups, plates, units | §12 | Store as entered; knapsack plates |

## 9. Non-functional requirements
| Area | Requirement |
|---|---|
| Performance | ADR-0002 §4: initial JS ≤ 200 KB gzip; LCP < 2.0 s (iPhone 15 Pro emulation, 4G); search p95 < 50 ms; interactions respond < 100 ms |
| Reliability | No acknowledged write is ever lost; completed sets persist locally within 100 ms; sync converges (property tests) |
| Offline | All Musts work offline except account actions, sync and remote food lookups |
| Privacy | No third-party requests except consented Open Food Facts lookups; no analytics or telemetry; server sees only ciphertext metadata (ADR-0005) |
| Security | ADR-0005 baseline (ASVS 5.0 L2), strict CSP, `npm audit` clean of high/critical |
| Accessibility | WCAG 2.2 AA; VoiceOver + keyboard complete; 44×44 px targets; respects iOS text size (`-apple-system-body` where supported) and 200% zoom; reduced motion |
| Charts | Kavin, 2026-12-08: a chart only where it genuinely helps (a trend, progress, a distribution or a comparison). It loads with its screen (uPlot only in lazy chunks; small strips as inline SVG) within the bundle budget and has a text summary and a data table (PR-6). Every v1.1 feature spec names its chart or says why none helps |
| Compatibility | §4 platforms; Playwright Chromium + WebKit (iPhone 15 Pro) green |
| Data | Exports versioned; imports idempotent; schema evolution preserves unknown fields (ADR-0003 §10) |

## 10. MVP release criteria (definition of done)
1. Every **Must** story has passing automated tests (unit/component/E2E as appropriate), mapped by story ID.
2. `npm run ci` green: lint, typecheck, unit + coverage gates, build, Playwright Chromium + WebKit, axe (no violations
   of any impact, WCAG 2.2 A/AA tags plus best-practice, on every primary screen and open dialog), no CSP violations,
   audit clean.
3. Budgets in §9 measured and recorded (Q4).
4. Security review (Q2) has no open high/critical findings.
5. Data licences register and in-app attributions complete; K6 primary-source checks done or the affected values
   labelled.
6. Install, self-host and deploy docs written (L1). Real-iPhone checklist (K5) run by the user before calling it
   production-ready on iOS.
7. Deployment to a public origin only after the user's explicit OK.

## 11. Non-goals (v1.0)
Android; native iOS/macOS apps; Apple Watch; Apple Health/Google Fit integration; paid tiers, ads or affiliate
links; in-app AI food recognition, chatbots, or AI-account connectors and sign-ins (photo logging goes through the
user's own assistant instead: FD-11, ADR-0008); social feeds, followers, leaderboards; coaching marketplace; meal
planning; crowd-sourced shared food database; syncing progress photos.

## 12. Later roadmap (post-MVP candidates)
Passkeys + PRF unlock (v1.1) · rest-timer Web Push (B9) · nutrition-label OCR · Apple Health export via Shortcuts
(local file, preserves E2E) · local MCP / BYO-AI export · MFP and Cronometer importers · regional food packs (CNF,
CoFID, AUSNUT) · CC BY-SA exercise media · custom progression rules · fasting timer · encrypted backup files ·
age-normalised Strength Score and percentile calibration (OpenPowerlifting) · optional desktop wrapper (L2).

Hevy features Kavin picked for v1.1 (2026-12-08, `docs/research/hevy-features.md`): superset pairing; PR badges on set
rows and a session-volume record; previous values from the routine or from any workout; per-set notes and left/right
entry; a month and year calendar without streaks; body-measurement charts; muscle distribution; monthly and yearly
reports; exercise how-to images drawn for the app; a set list and chart on the exercise library page; a local
read-only export for an AI assistant; strength percentiles from static data. Not picked for v1.1, so they stay later
candidates: pinned exercise notes on the logger cards (1), the lock-screen rest alert through Web Push (B9, 5) and the
Apple Health export through Shortcuts (17).

## 13. Open items that need the user (asked together, later)
- Cloudflare account login and explicit OK to deploy; confirm the permanent origin (`castiron.<account>.workers.dev`
  or an owned domain) before real data is stored (ADR-0001 §7).
- Decided by Kavin (2026-12-08): the app is licensed AGPL-3.0-only; the address is
  `castiron.<his-account>.workers.dev`; a private workers.dev preview comes first for testing on his iPhone. The
  preview and the real deploy each need his explicit OK at the time, and he types his Cloudflare login himself.
- Dev HTTPS choice for testing on a real iPhone (ADR-0001 §8) and running the real-iPhone checklist (K5).
