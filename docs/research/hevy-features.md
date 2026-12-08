# Hevy Features Shortlist & Fit Assessment for Castiron

_Research date: 2026-12-08. Owner decision brief comparing [Hevy](https://www.hevyapp.com/) against Castiron's codebase (`Kav1n/feat-fitness-nutrition-app` at `17c08bc` plus in-flight `B6b-2` and `B8`), [PRD](../PRD.md), [ARCHITECTURE](../ARCHITECTURE.md), [ADRs](../adr/README.md), [competitors.md](competitors.md), [platform.md](platform.md), and [data-and-libs.md](data-and-libs.md)._

---

## Executive summary

**Headline finding:** Castiron already implements—or is merging in `B6b-2` and `B8`—the majority of Hevy's core logging, routine-building, progression, and CSV-portability feature set (set types, RIR/RPE, inline `Previous`, auto rest timer, supersets, warm-ups, plate calculator, timed/distance sets, unlimited custom exercises, routine folders, 1RM/history charts, workout summary + share card, and Hevy/Strong CSV import), **and** already goes further than Hevy on auto-progression, gym equipment profiles, all-time free analytics, and integrated nutrition.

Out of **29 Hevy capabilities audited** below:
- **10 are already present** (or shipping in in-flight `B6b-2` / `B8`).
- **10 are partial** (core exists, with specific Hevy UX/analytics enhancements missing).
- **9 are missing** (4 good fits or PWA workarounds; 5 poor fits / out-of-scope native, peer-server, or cloud-API capabilities).

### Shortlist table

Hours are **worker-hours (`build / review`)**, grounded in Castiron's existing feature modules and strict TypeScript/Vitest/Playwright/axe test gates.

| # | Hevy feature | Castiron today | Fit | Hours (`build / review`) | Wait for v1.1? | Target |
|---|---|---|---|---:|---|---|
| 1 | Pinned per-exercise notes inline on logger cards | Partial | Good | `3 / 1.5` | **No** | **Before deploy** |
| 2 | Copy / repeat a past workout | Missing | Good | `4 / 2` | **No** | **Before deploy** |
| 3 | Inline per-exercise rest-timer pill & quick presets | Partial | Good | `3 / 1.5` | **No** | **Before deploy** |
| 4 | Edit workout start/end time & duration | Partial | Good | `3 / 1.5` | **No** | **Before deploy** |
| 5 | Background rest-timer lock-screen alert (`B9` Web Push vs. Live Activity) | Missing | Good (PWA workaround) | `8 / 4` | **Optional** | Before deploy (if VAPID ready) or v1.1 |
| 6 | Routine estimated duration | Missing | Good | `2 / 1` | Yes | **v1.1** |
| 7 | Superset routine-editor picker, visual brackets & smooth-scroll toggle | Partial | Good | `4 / 2` | Yes | **v1.1** |
| 8 | Live in-logger set PR badges & session-volume PR | Partial | Good | `6 / 3` | Yes | **v1.1** |
| 9 | "Same Routine" vs. "Any Workout" Previous-values toggle | Partial | Good | `4 / 2` | Yes | **v1.1** |
| 10 | Set-level notes & unilateral Left/Right (`L`/`R`) UI | Partial | Good | `4 / 2` | Yes | **v1.1** |
| 11 | Browsable monthly/yearly training calendar (no streaks) | Partial | Good (calendar) / Poor (streaks) | `6 / 3` | Yes | **v1.1** |
| 12 | Full body-measurement charts (beyond sparklines) | Partial | Good | `5 / 2.5` | Yes | **v1.1** |
| 13 | Multi-week (`30d / 3m / all`) muscle distribution charts | Partial | Good | `5 / 2.5` | Yes | **v1.1** |
| 14 | Monthly & Yearly training + nutrition reports | Missing | Good (WB-1/WB-2 safe) | `8 / 4` | Yes | **v1.1** |
| 15 | Exercise how-to media (self-hosted CC BY-SA or custom SVGs) | Missing | Partial (needs self-hosting + attribution) | `12 / 4` – `14 / 6` | Yes | **v1.1** |
| 16 | Exercise detail inline set breakdown & embedded chart on `/train/exercises` | Present (minor gap) | Good | `3 / 1.5` | Yes | v1.1+ |
| 17 | Apple Health export/bridge via iOS Shortcuts | Missing | Poor native / Good Shortcut workaround | `6 / 3` | Yes | v1.1+ (PRD §12) |
| 18 | Local read-only MCP / BYO-AI workout export (vs. Hevy cloud API/GPT) | Missing | Poor cloud API / Good local MCP | `8 / 4` | Yes | v1.1+ (PRD §12) |
| 19 | Strength Level peer percentiles (vs. OpenPowerlifting static dataset) | Present (local) / Missing (percentiles) | Poor live server / Good static dataset | `10 / 4` | Yes | v1.1+ (PRD §12) |
| 20 | Set types (Warm-up, Working, Drop, Failure) | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 21 | RPE / RIR effort tracking | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 22 | Plate calculator | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 23 | Warm-up set generator | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 24 | Timed & distance exercises (with stopwatch) | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 25 | Custom exercises (unlimited, free) | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 26 | Routine folders | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 27 | Guided program generator with auto-progression ("Hevy Trainer") | Present | Good | `0 / 0` | No (done) | Already in v1.0 |
| 28 | Hevy / Strong CSV import (& CSV/JSON export) | Present (`B8` in flight) | Good | `0 / 0` | No (done in `B8`) | Already in v1.0 |
| 29 | Native Apple Watch app, iOS Live Activities, Home Screen Widgets, Strava sync | Missing | **Poor** (PWA / E2EE / $0 bounds) | — | No | Out of scope (PRD §11) |

### Recommendation

1. **Add before the first deploy — 4 low-risk, zero-migration UX wins: `19.5 worker-hours` (`13 h build / 6.5 h review`):**
   - **#1 Pinned per-exercise notes inline on logger cards** (`3 / 1.5` h) — fixes a real mobile blind spot (`exercisePrefs.notes` is already stored and shown in the desktop inspector, but invisible on iPhone).
   - **#2 Copy / repeat a past workout** (`4 / 2` h) — lets ad-hoc lifters replay a past session from History in 2 taps without saving a routine first.
   - **#3 Inline per-exercise rest-timer pill & quick presets** (`3 / 1.5` h) — brings rest-duration control (`Off, 60s, 90s, 2m, 3m`) out of the `...` overflow menu onto the exercise card and routine editor.
   - **#4 Edit workout start/end time & duration** (`3 / 1.5` h) — rescues session stats when a user forgets to tap Finish after leaving the gym.
   - _Note on initial bundle budget:_ All 4 live strictly inside lazy-loaded training routes (`/train/*`), adding **0 KB** to the 200 KB initial route budget (`STATUS.md` shows `183.55 KB` gzip at `4fd5201`).
   - _Optional pre-deploy decision (`#5`):_ If Kavin wants locked-iPhone rest-timer alerts at launch rather than keeping `"Keep screen open for rest alerts"`, pull in already-specced **`B9` Web Push rest timer** (`8 / 4` h = `12 h`, bringing pre-deploy total to **`31.5 worker-hours`: `21 h build / 10.5 h review`**). Note that `B9` requires generating and configuring VAPID keys on the sync server before deploy.

2. **Defer to v1.1 (`82–86 worker-hours` for core v1.1 items #6–#15, or `121.5–125.5 h` including all PRD §12 later items #16–#19; `+12 h` if `B9` is deferred):**
   - **Training polish & analytics (`30 h`: `20 h build / 10 h review`):** #6 Routine estimated duration (`3 h`), #7 Superset picker/brackets/smooth-scroll toggle (`6 h`), #8 Live set-row PR badges & session-volume PR (`9 h`), #9 "Same Routine" vs. "Any Workout" Previous mode (`6 h`), #10 Set-level notes & `L`/`R` unilateral UI (`6 h`).
   - **Progress, Body & Reports (`36 h`: `24 h build / 12 h review`):** #11 Browsable monthly/yearly calendar (`9 h`, no shame streaks), #12 Full body-measurement charts (`7.5 h`), #13 Multi-week muscle distribution charts (`7.5 h`), #14 Monthly & Yearly combined training+nutrition reports (`12 h`).
   - **Media (`16–20 h`):** #15 Self-hosted custom movement-pattern SVGs (`12 / 4` h = `16 h`) or curated CC BY-SA wger/Everkinetic subset (`14 / 6` h = `20 h`).
   - **PRD §12 later / low-priority (`39.5 h`):** #16 Exercise detail inline sets (`4.5 h`), #17 Shortcuts Apple Health export (`9 h`), #18 Local read-only MCP (`12 h`), #19 Static OpenPowerlifting percentiles (`14 h`).

---

## Candidate-by-candidate evaluation

### 1. Pinned per-exercise notes inline on logger cards
- **Hevy feature:** Persistent per-exercise "Pinned Notes" (seat pin, grip cues, stance width) configured once and surfaced automatically at the top of that exercise's card in every routine and live workout.
- **Castiron today:** **Partial.** `packages/core/src/schema/tables/exercisePrefs.ts` (`exercisePrefs.notes`) already stores persistent notes per `exerciseId`, editable on `/train/exercises` (`apps/web/src/features/training/exercises/ExerciseDetailView.tsx`). However, `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx` renders `focusedPref?.notes` **only** in the desktop `inspectorPane` (`line 1193`), leaving it invisible on iPhone (`390×844`) where `ExerciseSlotCard.tsx` shows only session-local `slot.notes`.
- **Fit:** **Good.** Fulfills PRD §1 ("Two taps to log", "Desktop is first-class") and §4 (iPhone + desktop parity) with zero schema changes and zero third-party requests.
- **Hours (`build / review`):** `3 / 1.5` h (surface `pref?.notes` on `ExerciseSlotCard.tsx` with a 1-tap inline edit saving to `upsertByKey('exercisePrefs', ...)`; update unit & Playwright logger tests).
- **Wait for v1.1?** **No.** High gym-floor value on iPhone and zero migration risk; fits cleanly before first deploy.
- **Sources:** Hevy Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08; search summary noting persistent pinned notes); Screenrove `hevy-routine-sets` (`"Add pinned note"`, captured 2026-10-22).

### 2. Copy / repeat a past workout
- **Hevy feature:** Tap `...` on any completed workout in history → **Copy Workout** to launch a new active session pre-populated with that day's exercises, weights, reps, and notes without creating a routine.
- **Castiron today:** **Missing.** `apps/web/src/features/training/history/HistoryPage.tsx` only offers `Edit workout` and `Delete`; `apps/web/src/features/training/actions.ts` provides `startEmptyWorkout` and `startOrResumeWorkout`, and `programs/actions.ts` provides `startWorkoutFromRoutine`, with no helper to clone a past workout into a new active session.
- **Fit:** **Good.** Matches PRD §1 ("Two taps to log") and §6.6 TR-3/TR-8. Runs 100% offline in Dexie, respects `MAX_RECORD_BYTES` / `checkWorkoutSize`, and honours `settings.training.readinessPrompt` (`B6b-2`).
- **Hours (`build / review`):** `4 / 2` h (`cloneWorkoutAsActive` in `actions.ts`, `"Repeat workout"` action in `HistoryPage.tsx` and completed `WorkoutLoggerPage.tsx` + `"Save as routine"` on completed workouts, tests).
- **Wait for v1.1?** **No.** Eliminates tedious re-entry for unscheduled/ad-hoc workouts before launch.
- **Sources:** Hevy App Store listing ([id1458862350](https://apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350)) and Hevy Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08; exact article URL unverified via web search summary).

### 3. Inline per-exercise rest-timer pill & quick presets
- **Hevy feature:** Prominent per-exercise `Rest Timer` selector (`Off`, `5s`–`5m`) visible right inside each exercise card in both routine building and active workout logging.
- **Castiron today:** **Partial.** Castiron already supports per-slot `restSec`, per-exercise `exercisePrefs.restSec`, and class defaults (`settings.restDefaults` in `packages/core/src/schema/tables/settings.ts`), plus `restTimer.ts:resolveRestDurationSec` and `ActiveWorkoutBar.tsx` (`−15s / +15s / Skip`). However, `ExerciseSlotCard.tsx` hides the rest override inside the `...` action menu (`id: 'rest'`), and `RoutineEditorView.tsx` shows a bare `0 = default` number field (`line 840`) with no quick presets (`Off, 60s, 90s, 2m, 3m`).
- **Fit:** **Good.** Directly improves PRD §1 ("Two taps to log") and TR-4 without touching `meta.restTimer` or schema.
- **Hours (`build / review`):** `3 / 1.5` h (visible `"Rest: 2:00"` pill/chip on `ExerciseSlotCard.tsx` header + quick-preset buttons inside the inline rest editor of `ExerciseSlotCard.tsx` and `RoutineEditorView.tsx`, maintaining `44×44 px` touch targets per PRD §9).
- **Wait for v1.1?** **No.** Small UI improvement that makes Castiron's already-rich rest engine discoverable in the gym.
- **Sources:** Screenrove `hevy-routine-sets` (`Rest Timer: Off` dropdown on each exercise card, captured 2026-10-22); Hevy Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08).

### 4. Edit workout start/end time & duration
- **Hevy feature:** Edit a workout's start time, end time, or total duration directly on an active or completed workout (fixing sessions where you forgot to tap Finish).
- **Castiron today:** **Partial.** `WorkoutLoggerPage.tsx` edits workout `name`, `day` (indirectly on history), `notes`, and sets (`TR-8`), and shows elapsed/summary duration (`lines 682-686, 1244`), **but provides no UI to adjust `startedAt` or `endedAt`**.
- **Fit:** **Good.** Supports PRD §6.6 TR-8 ("edit past workouts") and §1 ("Honest numbers"). Pure client write respecting `workoutShape` invariants (`endedAt >= startedAt`, `endedAt === null` when active).
- **Hours (`build / review`):** `3 / 1.5` h (time/duration popover in `WorkoutLoggerPage.tsx` header + validation helper in `actions.ts`, keeping `iPhone` `type="time"` / duration inputs accessible per WCAG 2.2 AA).
- **Wait for v1.1?** **No.** Prevents permanently skewed workout duration stats from forgotten active timers.
- **Sources:** Hevy App Store listing ([id1458862350](https://apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350)) and Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08).

### 5. Background rest-timer lock-screen alert (`B9` Web Push vs. iOS Live Activities)
- **Hevy feature:** Native iOS **Live Activities / Dynamic Island** countdown + background lock-screen timer notifications when the phone is locked or in another app.
- **Castiron today:** **Missing.** `ActiveWorkoutBar.tsx:226` displays `TRAINING_COPY.restAlertsOpenOnly` when resting because iOS Safari suspends JS timers and Web Audio within ~5–30 s after screen lock (`docs/research/platform.md` §2). `B9` (`Web Push for the rest timer`, PRD §5 `Should`, §12) is `todo` on `docs/TASKS.md`.
- **Fit:** **Poor for Live Activities** (no web API in iOS PWAs, PRD §4, §11); **Good with stated workaround (`B9` Web Push)** — iOS 16.4+ Home Screen web apps support standard W3C VAPID Web Push at $0 without an Apple Developer account (`platform.md` §2), scheduled via Castiron's existing Cloudflare Worker / Node server (`POST /api/timers/schedule`, cancellable on Skip/Finish). Caveats: only fires when online, requires user notification permission and installed Home Screen mode on iOS, and needs VAPID key setup at deploy.
- **Hours (`build / review`):** `8 / 4` h (server push endpoint + VAPID config + Service Worker `push` listener + `TrainingSettingsSection.tsx` permission opt-in + Playwright mocks).
- **Wait for v1.1?** **Optional.** Already planned as `B9` (`Should`); safe to defer to v1.1 if keeping first deploy free of VAPID key setup, or include before deploy if lock-screen rest alerts are a must-have.
- **Sources:** Hevy Help Center (`How to Use Hevy's Live Activity on iOS and Android`, via [help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08); `docs/research/platform.md` §2.

### 6. Routine estimated duration
- **Hevy feature:** Displays an estimated duration (e.g., `Estimated Duration: 4m` or `50m`) on routine detail pages alongside exercise and set counts.
- **Castiron today:** **Missing.** `apps/web/src/features/training/routines/VolumePreviewPanel.tsx` and `RoutineDetailPage.tsx` / `RoutinesPage.tsx` show exercises and weighted muscle sets, with no time estimate.
- **Fit:** **Good.** Fits PRD §1 ("Honest numbers" — label clearly as `est.`, computed deterministically from planned sets × ~45 s work + per-slot `restSec` / `settings.restDefaults`). Zero bundle or server cost.
- **Hours (`build / review`):** `2 / 1` h (`estimateRoutineDurationSec` in `routines/data.ts`, rendered in `VolumePreviewPanel.tsx` and `RoutinesPage.tsx`).
- **Wait for v1.1?** **Yes.** Helpful planning cue, not needed to log or run routines in v1.0.
- **Sources:** Screenrove `hevy-product-routine` (`Estimated Duration 4m`, captured 2026-10-22).

### 7. Superset routine-editor picker, visual brackets & smooth-scroll toggle
- **Hevy feature:** Color-coded superset brackets linking exercises visually, a 1-tap superset picker in routines, and **Smart Superset Scrolling** (setting to toggle automatic scroll to the next exercise in a superset when completing a set).
- **Castiron today:** **Partial.** `WorkoutLoggerPage.tsx` (`handleToggleSuperset`, `evaluateSupersetStep` in `restTimer.ts`) already supports grouping/ungrouping supersets (`SS A`), suppresses rest until the end of the round, and moves keyboard/VoiceOver focus to the next exercise (`handleSetCompleted` lines 419–431). Gaps: (a) `RoutineEditorView.tsx` requires typing matching text strings (`Superset label (optional)`, `line 824`) instead of picking/pairing exercises in 1 tap; (b) no visual vertical connector/tint grouping paired cards; (c) no setting to disable auto-advance or smoothly scroll when using the docked `WorkoutNumberPad` on mobile.
- **Fit:** **Good.** Strengthens PRD §1 ("Two taps to log"), TR-5, and §9 WCAG 2.2 AA (`prefers-reduced-motion` respected on smooth scroll).
- **Hours (`build / review`):** `4 / 2` h (1-tap superset pairing in `RoutineEditorView.tsx`, subtle accent left-border bracket in `ExerciseSlotCard.tsx`, `smartSupersetScroll` toggle in `TrainingSettingsSection.tsx` + `WorkoutLoggerPage.tsx`).
- **Wait for v1.1?** **Yes.** Core superset rest & focus rules already pass TR-5 for v1.0.
- **Sources:** Hevy website ([hevyapp.com](https://www.hevyapp.com/)) and Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08).

### 8. Live in-logger set PR badges & session-volume PR
- **Hevy feature:** Displays gold/blue PR medals immediately when you tick a set that beats historical `Heaviest Weight`, `Best 1RM`, `Best Set Volume`, `Best Session Volume`, `Most Reps`, or `Best Time`, plus live celebration markers in the completed workout view.
- **Castiron today:** **Partial.** `FinishSummarySheet.tsx` + `packages/core/src/training/stats.ts:workoutPrs` already compute and show PRs **at workout finish** (e1RM `(est.)`, `n`RM load-at-reps, and single-set volume), and `ExerciseDetail.tsx` / `ExerciseHistoryPanel.tsx` display all-time PR cards. Gaps: (a) **no live PR badge on `SetRow.tsx` during the workout**, and (b) `workoutPrs` does not track **Best Session Volume** (total working kg across all sets of an exercise in one session).
- **Fit:** **Good.** Fits PRD §1 ("Honest numbers" — keep `(est.)` on e1RM badges, use calm lavender accent badges rather than flashing/red alarm animations per WB-1 and reduced-motion §9) and works offline via Dexie.
- **Hours (`build / review`):** `6 / 3` h (compute baseline PR thresholds once per exercise slot in `WorkoutLoggerPage.tsx` / `ExerciseSlotCard.tsx`, show accessible PR badge on `SetRow.tsx`, add `sessionVolumeKg` to `workoutPrs` in `stats.ts`).
- **Wait for v1.1?** **Yes.** Post-workout PRs already show on `FinishSummarySheet.tsx` and `OverviewPage` (`RecentPrs`).
- **Sources:** Hevy Help Center (`Set Records vs Personal Records`, via [help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08).

### 9. "Same Routine" vs. "Any Workout" Previous-values toggle
- **Hevy feature:** Setting (`Workout > Previous Workout Values`) letting lifters choose whether the inline `Previous` column pulls from the **last time they performed the exercise anywhere** or **the last time they performed it in this specific routine** (helpful when e.g. Upper A does heavy 3×5 bench and Upper B does light 3×12 bench).
- **Castiron today:** **Partial.** `SetRow.tsx` + `prefill.ts` already render inline `Previous` with 1-tap copy, and `apps/web/src/features/training/data.ts:getLastSessionSets` (`line 389`) always fetches the most recent completed workout containing `exerciseId` regardless of `routineId`.
- **Fit:** **Good.** Complements PRD §6.7 PG-1/PG-2 (routines and multi-day templates) with minimal code and full offline support.
- **Hours (`build / review`):** `4 / 2` h (optional `previousScope: 'any' | 'routine'` in `settings.training`, filter `w.routineId === workout.routineId` in `getLastSessionSets` when set and `workout.routineId !== null`, toggle in `TrainingSettingsSection.tsx`).
- **Wait for v1.1?** **Yes.** Current global `Previous` + progression targets cover v1.0.
- **Sources:** Hevy Help Center (`Previous Workout Values`, via [help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08).

### 10. Set-level notes & unilateral Left/Right (`L`/`R`) UI
- **Hevy feature:** Per-set/exercise inline notes (Hevy supports exercise notes; lacks native L/R set tags).
- **Castiron today:** **Partial (Schema Present, UI Missing).** `packages/core/src/schema/tables/sets.ts` already defines `side: z.enum(['left', 'right']).nullable()` and `note: Note` on every set, and `customExercises` / catalog exercises carry `unilateral: boolean`. However, `ExerciseSlotCard.tsx:182` hardcodes `side: null, note: ''`, and `SetRow.tsx` exposes neither control.
- **Fit:** **Good.** Already designed into Castiron's v1 schema (zero migration needed); unilateral `L`/`R` pills on unilateral lifts directly improve logging clarity without adding clutter to bilateral lifts.
- **Hours (`build / review`):** `4 / 2` h (`L`/`R` toggle in `SetRow.tsx` badge menu when `exercise.unilateral` is true, plus optional short set note).
- **Wait for v1.1?** **Yes.** Slot-level notes cover v1.0 logging needs.
- **Sources:** Castiron schema (`packages/core/src/schema/tables/sets.ts`); Screenrove `hevy-routine-sets` (notes at exercise level only, captured 2026-10-22).

### 11. Browsable monthly/yearly training calendar (and streaks check)
- **Hevy feature:** Full scrollable monthly, annual, and multi-year training calendar highlighting trained days (click a day to inspect workouts), paired with active **consecutive-week / day streaks**.
- **Castiron today:** **Partial (12-week heatmap Present; multi-month navigation Missing; streaks omitted).** `apps/web/src/features/progress/overview/CalendarCard.tsx` (`PR-7`) renders a static **12-week** SVG grid + week-level `DataTable` (`buildCalendar`). You cannot browse earlier months/years or tap a day to open that day's workout(s), and there are no streak counters.
- **Fit:** **Split verdict:**
  - **Browsable monthly/yearly calendar with clickable day links:** **Good** (completes PRD `PR-7`, calm visual history).
  - **Streaks / "don't break the chain" counters:** **Poor** — violates **PRD §1 ("Calm, not guilt")** and **§6.13 WB-1** (*"no shame streaks"*, *"no failure streaks"*). Resetting a streak to 0 after rest, travel, illness, or a scheduled deload punishes normal training life. Any summary should stay neutral (e.g., *"14 workouts in November"*).
- **Hours (`build / review`):** `6 / 3` h (month/year selector + clickable day popover/links in `CalendarCard.tsx`, preserving accessible `DataTable` fallback per `PR-6`). Streaks: `0 / 0` h (rejected).
- **Wait for v1.1?** **Yes.** The 12-week heatmap already fulfills `PR-7` for v1.0.
- **Sources:** Screenrove `hevy-product-profile` (Calendar card, captured 2026-10-22); Hevy App Store listing ([id1458862350](https://apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350), accessed 2026-12-08).

### 12. Full body-measurement charts (beyond sparklines)
- **Hevy feature:** Time-series line charts with date-range pickers for body fat %, waist, chest, arms, thighs, calves, neck, hips, shoulders, and forearms (multi-metric graphs gated to Hevy Pro).
- **Castiron today:** **Partial.** `apps/web/src/features/body/MeasurementsPanel.tsx` (`BD-2`) logs all 9 `BODY_METRIC_KINDS` (`weight`, `bodyFat`, `waist`, `hips`, `chest`, `neck`, `arm`, `thigh`, `calf`) with tiny 12-point inline `<Sparkline>` SVGs and expandable history rows, **but lacks full range-selectable `ChartContainer` graphs + `DataTable` views** (unlike `WeightTrendCard.tsx`), and does not split Left/Right limbs.
- **Fit:** **Good.** Completes PRD `PR-5` (*"Body trends: weight …, measurements"*) and `PR-6` (accessible chart + table), and stays **WB-2 Numbers-light safe** (`MeasurementsPanel.tsx` explicitly remains visible when Numbers-light hides weight).
- **Hours (`build / review`):** `5 / 2.5` h (expandable or detail `ChartContainer` + `DataTable` per measurement kind in `body/` or `/progress`, reusing `WeightTrendCard.tsx` patterns). Optional Left/Right split in v1.1+ adds `+4 / 2` h (requires additive enum extension).
- **Wait for v1.1?** **Yes.** Sparklines + history list cover `BD-2` cleanly for v1.0.
- **Sources:** Hevy website ([hevyapp.com](https://www.hevyapp.com/)) and App Store listing ([id1458862350](https://apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350), accessed 2026-12-08).

### 13. Multi-week (`30d / 3m / all`) muscle distribution charts
- **Hevy feature:** Muscle distribution bar/radar chart and shaded body map over selectable time windows (`Last 7 days`, `30 days`, `3 months`, `All time` in Pro), showing sets/percentage per muscle group.
- **Castiron today:** **Partial.** `apps/web/src/features/progress/volume/VolumeDetail.tsx` (`PR-3`) renders a `MuscleMap` heatmap + sortable `DataTable` against the 6–20 set band, **but only for one week at a time** (`prevWeek / nextWeek`). `RoutineEditorView.tsx` (`VolumePreviewPanel.tsx`) already shows session set counts per muscle.
- **Fit:** **Good.** Fits PRD §1 ("Desktop is first-class"), `PR-3`, `PR-6`, and runs locally on already-loaded workout data.
- **Hours (`build / review`):** `5 / 2.5` h (add timeframe selector `Week / 4 weeks / 12 weeks / All` + horizontal percentage/set share bars in `VolumeDetail.tsx`).
- **Wait for v1.1?** **Yes.** Weekly volume + freshness heatmap already cover `PR-3` for v1.0.
- **Sources:** Screenrove `hevy-product-routine` (muscle-by-sets bar chart, captured 2026-10-22); Hevy website ([hevyapp.com](https://www.hevyapp.com/), accessed 2026-12-08).

### 14. Monthly & Yearly training reports ("Monthly Report" / "Year in Review")
- **Hevy feature:** Automated Monthly Report (1st of each month) and Year in Review summary highlighting workouts completed, duration, volume, active days, PRs, muscle distribution, and top exercises, with shareable cards.
- **Castiron today:** **Missing.** `apps/web/src/features/progress/` has rolling 7/30/90-day nutrition averages (`NutritionDetail.tsx`) and strength/volume views, but no calendar-month or annual milestone report.
- **Fit:** **Good — with WB-1/WB-2 guardrails.** Combining training + nutrition consistency (workouts, duration, PRs, muscles worked, days logged) beats Hevy's lifting-only report. Must omit failure streaks (`WB-1`) and omit body weight & kcal/expenditure when `numbersLight` is enabled (`WB-2`), matching `B6b-2`'s share card rules.
- **Hours (`build / review`):** `8 / 4` h (month/year aggregation helper + `/progress/report` lazy route or sheet + optional `<canvas>` recap card + WB-2 tests).
- **Wait for v1.1?** **Yes.** Rolling trends and `FinishSummarySheet` cover v1.0; recaps make an ideal v1.1 release.
- **Sources:** Hevy Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us)) and website ([hevyapp.com](https://www.hevyapp.com/), accessed 2026-12-08).

### 15. Exercise how-to media (open-licensed diagrams/animations)
- **Hevy feature:** Illustrated/animated demonstrations on every exercise row, routine card, and `How to` tab (`hevy-product-exercises`, `hevy-routine-sets`), showing movement form and orange primary-muscle highlights.
- **Castiron today:** **Missing.** `ExerciseDetailView.tsx` renders programmatic `MuscleMap` SVGs + rewritten text instructions (`ADR-0006` §4). `docs/DATA_LICENSES.md` explicitly excludes `free-exercise-db` JPGs (`~84 MB`, unverified upstream provenance) and ExerciseDB (proprietary). PRD §12 lists `CC BY-SA exercise media` as Later; `STATUS.md:187` notes an open owner question on custom movement-type SVGs vs. CC BY-SA drawings vs. muscle-map-only.
- **Open-licence audit:**
  - **Hevy's own media:** **Never copy** (proprietary).
  - **`yuhonas/free-exercise-db` JPGs (~1,746 files):** Unverified provenance despite Unlicense repo tag — **excluded** (`ADR-0006` §4, `DATA_LICENSES.md`).
  - **`wger` (`wger.de` API v2: 402 images, 178 videos) & `Everkinetic` (`everkinetic/data`: ~200+ diagrams):** Mostly **CC BY-SA 4.0** (verified in `docs/research/data-and-libs.md` §3 and `wger` repo/API docs). **Legal & architectural constraints:** (1) Requires per-exercise author attribution in UI and `/about/licenses`; (2) any modified/derived image pack must remain CC BY-SA 4.0; (3) must be self-hosted on Castiron's origin and lazy-cached on demand (never precached in SW or hotlinked to `wger.de`, per PRD §9 Privacy).
  - **Cleanest alternative:** ~20–25 in-house **movement-pattern SVG figures** (squat, hinge, horizontal/vertical press, row, pulldown, curl, etc.) — CC0/project-owned, <100 KB total, dark-lavender native, zero third-party attribution sprawl.
- **Fit:** **Partial.** Fits PRD §12 if self-hosted and lazy-loaded (either custom movement SVGs or a curated CC BY-SA subset with per-item attribution); poor fit if bloating SW precache or making third-party CDN requests (PRD §9).
- **Hours (`build / review`):** Custom movement-pattern SVGs (~20 archetypes): `12 / 4` h; curated self-hosted Everkinetic/wger CC BY-SA pipeline + attribution UI: `14 / 6` h.
- **Wait for v1.1?** **Yes.** PRD §12 explicitly schedules exercise media post-MVP, and `MuscleMap` + text steps suffice for v1.0.
- **Sources:** Screenrove `hevy-product-exercises`, `hevy-routine-sets`, `hevy-marketing-exercise-library` (captured 2026-10-22); `docs/research/data-and-libs.md` §3; `docs/adr/0006-data-sources-and-licensing.md` §4; `docs/DATA_LICENSES.md`; [github.com/everkinetic/data](https://github.com/everkinetic/data) & [github.com/wger-project/wger](https://github.com/wger-project/wger) (CC BY-SA 4.0 verified via web search, 2026-12-08).

### 16. Exercise detail inline set breakdown & embedded chart on `/train/exercises`
- **Hevy feature:** `Exercise` screen shows `Statistics / History / How to` tabs inline in the same split-pane view (`hevy-product-exercises`), plus individual sets per past workout in the History tab.
- **Castiron today:** **Present (minor gap).** `apps/web/src/features/progress/exercise/ExerciseDetail.tsx` (`PR-2`) provides full e1RM/Top-Set/Volume charts, `1RM–12RM` Rep Maxes, and session rows; `ExerciseDetailView.tsx` shows the last 3 sessions inline with a `"Full history"` link to `/progress/exercise/$id`. Minor gap: `/progress/exercise/$id` `SessionsTable` shows session-level bests + workout link rather than expanding individual sets inline, and `/train/exercises` links out for the chart.
- **Fit:** **Good.** Small desktop/analysis polish (`PRD §1` "Desktop is first-class").
- **Hours (`build / review`):** `3 / 1.5` h (expandable set details in `SessionsTable` in `ExerciseDetail.tsx`).
- **Wait for v1.1?** **Yes.** Already functionally complete for v1.0.
- **Sources:** Screenrove `hevy-product-exercises` (captured 2026-10-22).

### 17. Apple Health export/bridge via iOS Shortcuts
- **Hevy feature:** Native bidirectional **Apple HealthKit** sync (exporting completed workouts and importing/exporting body weight).
- **Castiron today:** **Missing.** HealthKit has **no web API** in iOS Safari or Home Screen PWAs (`docs/research/platform.md` §2), and **PRD §11** explicitly excludes native Apple Health integration from v1.0.
- **Fit:** **Poor for native HealthKit** (impossible in a $0 PWA without native Swift/Capacitor + $99/yr Apple Developer account); **Good with stated workaround** via PRD §12 **`Apple Health export via Shortcuts (local file, preserves E2E)`** (or an opt-in iOS Shortcut reading HealthKit samples on App Opened and posting locally/importing `export.zip` without touching third-party servers).
- **Hours (`build / review`):** `6 / 3` h (documented iOS Shortcut template + `/data` import/export helper).
- **Wait for v1.1?** **Yes.** Explicitly placed in PRD §11 (v1.0 non-goal) and §12 (Later roadmap).
- **Sources:** Hevy App Store listing ([id1458862350](https://apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350)) and Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08); `docs/research/platform.md` §2.

### 18. Local read-only MCP / BYO-AI workout export (vs. Hevy cloud API & ChatGPT integration)
- **Hevy feature:** `Settings > Developer` exposes a cloud REST API key (Hevy Pro) and `"Hevy App on ChatGPT"` connector to query history and push routines via OpenAI.
- **Castiron today:** **Missing (intentionally excluded as a cloud API).** Castiron's server stores only client-side AES-GCM ciphertext (`ADR-0005`), so a server-side REST API or OAuth ChatGPT connector cannot read user workouts without breaking zero-knowledge encryption. For nutrition, Castiron shipped **Ask your AI** (`FD-11`, `ADR-0008`), where the user shares data with their own assistant and pastes back.
- **Fit:** **Poor for a cloud REST API / OAuth ChatGPT connector** (breaks `ADR-0005` E2EE, `PRD §1` privacy, and `PRD §11` "no AI-account connectors and sign-ins"); **Good with stated workaround** via PRD §12 **`local MCP / BYO-AI export`** (following Caliber's read-only MCP pattern over local/exported data, or a training Ask-your-AI routine-paste importer).
- **Hours (`build / review`):** `8 / 4` h (local MCP / BYO-AI JSON/text routine importer).
- **Wait for v1.1?** **Yes.** Listed in PRD §12 Later roadmap.
- **Sources:** Screenrove `hevy-product-settings` (`Developer` row, captured 2026-10-22); Hevy Help Center (`What is the Hevy App on ChatGPT?`, via [help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08).

### 19. Strength Level peer percentiles (vs. OpenPowerlifting static dataset)
- **Hevy feature:** `Strength Level` section on major barbell exercises comparing your lifts against other Hevy users by sex, age group, and body weight (`Beginner`, `Intermediate`, `Advanced`, `Elite`).
- **Castiron today:** **Present (local DOTS Strength Score) / Missing (age-normalized peer percentiles).** `StrengthDetail.tsx` (`PR-1`) already computes a 0–600 overall + 5-group Strength Score with `Beginner`–`Elite` level labels locally using DOTS normalization (and never drops on weight bumps or exercise swaps). Age-normalized percentile calibration (`OpenPowerlifting`) is deferred to **PRD §12**.
- **Fit:** **Poor if server-crowdsourced** (violates `ADR-0005` E2EE and `PRD §9` zero telemetry); **Good if static offline dataset** (compact percentile lookup table derived from open OpenPowerlifting data, PRD §12, zero server queries).
- **Hours (`build / review`):** `10 / 4` h (ETL percentile tables in `tools/data` + `DATA_LICENSES.md` entry + `strength-score.ts` age/percentile display).
- **Wait for v1.1?** **Yes.** Explicitly deferred in PRD §12.
- **Sources:** Hevy Help Center (`Strength Level Feature`, via [help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08).

### 20–28. Features already present (or merging in `B6b-2` / `B8`) in Castiron

20. **Set types (Warm-up, Working, Drop set, Failure)** — *Hevy:* `W / N / D / F` badge per row. *Castiron today:* **Present** (`packages/core/src/schema/tables/slots.ts` `SET_KINDS`, `SetRow.tsx` `badgeSymbol` menu, `RoutineEditorView.tsx`). *Fit:* **Good** (TR-3). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Hevy website & App Store (`id1458862350`, accessed 2026-12-08).
21. **RPE / RIR effort tracking** — *Hevy:* Optional RPE (6–10) column. *Castiron today:* **Present** — supports both **RIR** and **RPE** plus `Off`, `WorkoutNumberPad.tsx`, `RoutineEditorView.tsx`, and RPE-based auto-progression (`TrainingSettingsSection.tsx`, `SetRow.tsx`). *Fit:* **Good** (TR-3, PG-1). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Hevy Help Center (`How to Use RPE`, accessed 2026-12-08).
22. **Plate calculator** — *Hevy:* Per-side barbell/machine plate breakdown. *Castiron today:* **Present** — bounded-knapsack math over user plate stock & collars, SVG diagram, nearest loads, 1-tap apply (`PlateCalculatorSheet.tsx`, `plates.ts`). *Fit:* **Good** (TR-6). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Hevy website ([hevyapp.com](https://www.hevyapp.com/), accessed 2026-12-08).
23. **Warm-up set calculator (Hevy Pro)** — *Hevy:* Auto-generates warm-up sets from working weight. *Castiron today:* **Present** — `"Warm-ups"` button on `ExerciseSlotCard.tsx` using `packages/core/src/training/warmups.ts` (`warmupSets`) with 1-tap Undo (note: fixed science-based ramp rather than configurable templates; optional custom presets `3 / 1.5` h in v1.1 if ever requested). *Fit:* **Good** (TR-6). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Hevy Help Center (`Warm-up Calculator`, accessed 2026-12-08).
24. **Timed & distance exercises** — *Hevy:* Duration + stopwatch and distance tracking. *Castiron today:* **Present** (`weightReps`, `reps`, `time`, `distanceTime`, `weightTime` modes, inline stopwatch + `applyDurationMask` in `SetRow.tsx`, timed/distance PRs in `ExerciseDetail.tsx`). *Fit:* **Good** (TR-2, TR-7). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Hevy App Store (`id1458862350`, accessed 2026-12-08).
25. **Custom exercises** — *Hevy:* Unlimited in Pro (7 max in Free). *Castiron today:* **Present** — free & unlimited (`CustomExerciseEditor.tsx`, `customExercises.ts` with aliases, equipment, loadType, trackingMode, muscles, unilateral, increment, bodyweightFraction, restClass). *Fit:* **Good** (PRD §3, TR-2). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Screenrove `hevy-product-plans`, `hevy-routine-new` (captured 2026-10-22).
26. **Routine folders** — *Hevy:* Organize routines into named folders (`New Folder`). *Castiron today:* **Present** (`routines.ts` `folder`, `RoutinesPage.tsx` folder filter, rename, move, `RoutineEditorView.tsx` folder picker). *Fit:* **Good** (PG-7). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Screenrove `hevy-product-routines` (`New Folder`, captured 2026-10-22).
27. **Guided program generator with auto-progression ("Hevy Trainer")** — *Hevy:* Pro-only mobile onboarding wizard generating progressive programs. *Castiron today:* **Present** — free & offline (`B6b-1` `ProgramOnboardingStep.tsx`, 5 starter templates fitted to up to 5 gym equipment profiles, deterministic double/linear/RIR progression, plus `B6b-2` readiness & deloads). *Fit:* **Good** (ON-3, PG-2, PG-4, PG-5, PG-8). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (done). *Sources:* Screenrove `hevy-product-trainer` (captured 2026-10-22).
28. **Hevy / Strong CSV import (& CSV/JSON export)** — *Hevy:* Strong CSV importer + one-row-per-set CSV export. *Castiron today:* **Present (in-flight `B8`)** — `apps/web/src/features/settings/data/workoutCsvImport.ts` on `origin/Kav1n/b8-settings` auto-detects both Hevy and Strong CSVs (`DP-3`), maps/creates exercises, enforces `MAX_RECORD_BYTES`, and commits in one Undo-able batch alongside `DP-1` JSON/CSV/photo exports. *Fit:* **Good** (DP-1, DP-3). *Hours:* `0 / 0` h. *Wait for v1.1?* **No** (shipping in `B8`). *Sources:* Screenrove `hevy-product-settings` (`Export Data`, captured 2026-10-22); Hevy Help Center (`How to Import Strong App CSV Files`, accessed 2026-12-08).

### 29. Native Apple Watch & Wear OS apps, iOS Live Activities, Home Screen Widgets, and Strava OAuth sync
- **Hevy feature:** Native Apple Watch / Wear OS wrist logger, iOS Lock Screen Live Activities, Home Screen Widgets, and automatic Strava workout uploads.
- **Castiron today:** **Missing.** Intentionally omitted from Castiron's web/PWA scope.
- **Fit:** **Poor.** Android is out of scope (`AGENTS.md`); a $0 installable PWA cannot run watchOS companions, WidgetKit extensions, or Live Activities without a native Swift/Capacitor wrapper and a $99/yr Apple Developer membership (`platform.md` §1–2, PRD §4, §11), and Strava sync requires third-party OAuth tokens and external API uploads that break Castiron's zero-third-party-request and E2EE rules (PRD §9, §11).
- **Hours (`build / review`):** Not estimated (out of scope for $0 PWA; background rest-timer alerts are addressed via `B9` Web Push in #5).
- **Wait for v1.1?** **No** — remains out of scope unless Castiron adopts a paid native wrapper later (PRD §11, §12).
- **Sources:** Hevy App Store listing ([id1458862350](https://apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350)) and Help Center ([help.hevyapp.com/hc/en-us](https://help.hevyapp.com/hc/en-us), accessed 2026-12-08); `docs/research/platform.md` §1–2.

---

**Excluded social features (out of scope):** Home workout feed, following/followers graph, Suggested Athletes, likes/kudos, comments, user search, public/private profile toggle, public shareable routine links, and friend/global leaderboards — excluded because they require public user accounts and server-readable social data, violating PRD §1 ("Your data is yours"), §9 (Privacy & zero telemetry), §11 (Non-goals: social feeds, followers, leaderboards), and ADR-0005 E2E encryption.
