# B6b — Training: routines, programs, progression, readiness, deloads, share card

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover).
- Model: gemini-4-neon-high (reviewer: claude-sonnet-5-5-high).
- Worktree: new child of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes (`npm run data:ensure`). Worktrees don't share `node_modules`.
- Depends on B6a and B7a (and through them U1, B4a, B1, B1b and B2), all merged into your base.
- Area: `apps/web/src/features/training/` (`routines/`, `programs/`, `progression/`, `share/`, plus the small additive
  edits to B6a's files named below).

## Goal
Extend B6a's logger with unlimited free routines and folders, five evidence-based starter templates (PPL, Upper/Lower,
Full Body, 5/3/1, GZCLP) plus custom weekday or rotation schedules, deterministic progression suggestions with one-line
explanations and a +10% jump cap, optional readiness check-ins, scheduled and fatigue-triggered deloads, routine
template updates on finish, and a zero-dependency workout share card. Starting today's scheduled workout from Today
takes ≤ 2 taps.

## Read
- `docs/design/screens/train.md` Routes 1, 2, 4 and 5 in full, `screens/today.md` (`Today's workout` card & `Start
  workout` quick action), `screens/account-settings-data.md` Route 1 §3 (`readinessPrompt`), design `README.md` §3
  (speed targets), `ia.md` §1.3, `components.md` §§2–5, and `content.md` §§1–4.
- PRD §6.2 TD-1 and TD-2, §6.6 TR-3, TR-9, TR-10 and TR-11, §6.7 PG-1–PG-7, §6.12 PL-6, §6.13 WB-1 and WB-2.
- ARCHITECTURE §3.3 (`/train` routes), §4.1 (`MAX_RECORD_BYTES`), §4.4 and §4.9 (`workouts`, `routines`, `programs`,
  `exercisePrefs`, `settings.training`, write groups `g:source` and `g:pause`), §6 (progression and deloads are
  computed on demand), §11.1 and §11.4, §16.
- `docs/KNOWN_ISSUES.md` K17; `docs/research/science.md` §§10, 11 and 13.
- Core and web APIs you call (`docs/notes/B1.md`, `B1b.md`, `B2.md`, `B6a.md`):
  - `@castiron/core/training`: `progression`, `exerciseStalled`, `rpeBackoff`, `deloadSignals`, `deloadPrescription`,
    `defaultIncrementKg`, `PROGRESSION_RULE`, `EQUIPMENT_INCREMENT` (`progression.ts`), `weeklyVolume`, `VOLUME_RULE`
    (`volume.ts`), `e1rm`, `bodyweightLoadKg`, `repsInReserve` (`e1rm.ts`), `roundLoadDownOnTie` (`warmups.ts`),
    `restSeconds` (`rest.ts`);
  - `@castiron/core/schema`: `Routine`, `RoutineExercise`, `ROUTINE_EXERCISES_MAX` (30), `PlannedSet`,
    `PLANNED_SETS_MAX` (20), `SLOT_NOTE_MAX` (500), `Workout`, `WORKOUT_EXERCISES_MAX` (40), `PROGRAM_DAY_INDEX_MAX`
    (100,000), `SUGGESTION_REASON_MAX` (32), `SuggestionReason`, `Program`, `PROGRAM_TEMPLATES`,
    `PROGRAM_ROUTINES_MAX` (14), `PAUSED_REASONS`, `NOTE_MAX` (2,000), `NAME_MAX` (200), `MAX_RECORD_BYTES` (40,960),
    `addDays`, `diffDays`, `weekdayOf`, `toKg`, `normalizeText`;
  - `@castiron/core/sync`: `canonicalByteLength`, `stamp`;
  - B6a's seams in `features/training/` (`routes.tsx`, `hub/sections.ts`, `logger/prefill.ts`, `strength.ts`,
    `MuscleMap`, `searchExercises`, `useExercise`, `useActiveWorkout`).

## Deliverables
All paths under `apps/web/src/` unless stated.

1. **Routes** (`features/training/routes.tsx`, additive to B6a's tree; ARCHITECTURE §3.3):
   - `/train/routines` (`?folder=&q=&archived=1`) and `/train/routines/$id` (`screens/train.md` Route 4, PG-1, PG-7):
     `$id === 'new'` creates, a live UUID edits, and an unknown or tombstoned UUID renders not-found. Desktop uses
     `SplitPane` (`340 px` folder-filtered list on left + editor and Session Volume / Muscle Preview on right).
   - `/train/programs` and `/train/programs/$id` (`?template=ppl6|upperLower4|fullBody3|531|gzclp` on `new`,
     `screens/train.md` Route 5, PG-2, PG-3, PG-5): same `$id` rules. Desktop uses `SplitPane` (`1fr` editor on left +
     `420 px` Weekly Schedule & Muscle Volume Preview against `VOLUME_RULE.greenBand` [6–20 sets] on right).

2. **Routines, folders & worst-case size guards** (`features/training/routines/`, PG-1, PG-7, ARCH §4.9, K17):
   - **Folders (PG-7):** `routines.folder` is `''` when ungrouped (`≤ 200` chars). Show filter chips (`All`, each
     non-empty folder on active routines, `+ Folder` / move / rename via `putMany` with Undo). Cards offer **`Start`**
     (or **`Resume`** when a workout is active), **`Edit`**, **`Duplicate`** and **`Archive`** (`archived: true` + Undo).
   - **Editor (PG-1):** `name` (`1..200`), `folder`, `notes` (`≤ 2,000`), and up to `ROUTINE_EXERCISES_MAX` (`30`)
     reorderable `RoutineExercise` slots (Move up / Move down buttons + drag handle, B6a's `searchExercises` picker,
     `supersetGroup`, `restSec`, `notes ≤ SLOT_NOTE_MAX` [`500`] with counter near limit, `progression: { rule:
     'double'|'linear'|'rpe'|'none', increment: Measure|null }` defaulting to `'double'`).
   - **Planned sets (`PlannedSet[]`, up to `PLANNED_SETS_MAX` = 20):** columns follow `trackingMode`, including positive
     `distance` (`m | km | mi`) on `distanceTime` carries/cardio. Map displayed RPE (`10 - rir`) to stored
     `PlannedSet.rir` when `settings.training.effort === 'rpe'`.
   - **Worst-case workout snapshot size guard (K17, binding):** before every growing edit and before Save, validate
     `RoutineFields`, check `canonicalByteLength(stampedRoutine) <= MAX_RECORD_BYTES` (`40,960`), **and** build a
     synthetic worst-case stamped `Workout` snapshot — full workout header (`name: routine.name`, `notes:
     routine.notes`, non-null `routineId` and `programId`, `programDayIndex: PROGRAM_DAY_INDEX_MAX` [`100,000`],
     `isDeload: true`, `readiness: 5`, `bodyweight: { value: 199.99, unit: 'lb' }`) plus every slot's `target: { sets:
     slot.sets, suggestion: { load: { value: 999.99, unit: 'lb' }, reps: 1000, reason: 'a'.repeat(SUGGESTION_REASON_MAX)
     } }` (a 32-character reason code on every slot) — requiring `canonicalByteLength(syntheticWorkout) <= 40,960`.
     Disable the action/Save and explain why (`"A routine holds up to 30 exercises."`, `"An exercise holds up to 20
     planned sets."`, or `"This routine would exceed the 40 KB workout sync limit. Shorten slot notes or split it into
     two routines."`); never fail `put` on size. `ReadOnlyGuard` (`v > known`) keeps **`Start`** active if readable.

3. **Starter program templates & custom programs** (`features/training/programs/`, PG-2, PG-3, ARCH §4.9):
   - **Fixture-safe IDs (`Decision (drafter)`):** every exercise ID in the five built-in templates (`PROGRAM_TEMPLATES`)
     **must** come from `tools/data/fixtures/select.json` (e.g. `fx:Barbell_Squat`,
     `fx:Barbell_Bench_Press_-_Medium_Grip`, `fx:Barbell_Deadlift`, `fx:Barbell_Shoulder_Press`,
     `fx:Bent_Over_Barbell_Row`, `fx:Romanian_Deadlift`, `fx:Front_Barbell_Squat`,
     `fx:Barbell_Incline_Bench_Press_-_Medium_Grip`, `fx:Close-Grip_Front_Lat_Pulldown`, `fx:Pullups`,
     `fx:Seated_Cable_Rows`, `fx:Dumbbell_Bench_Press`, `fx:Dumbbell_Shoulder_Press`, `fx:Leg_Press`,
     `fx:Lying_Leg_Curls`, `fx:Leg_Extensions`, `fx:Side_Lateral_Raise`, `fx:Face_Pull`, `fx:Barbell_Curl`,
     `fx:EZ-Bar_Skullcrusher`, `fx:Seated_Calf_Raise`, `fx:Hanging_Leg_Raise`) so all templates resolve cleanly in both
     fixture CI and full builds.
   - **Templates (PG-2):**
     1. `ppl6` (Push / Pull / Legs, 6 d, default `weekdays` Mon–Sat, `double`);
     2. `upperLower4` (Upper / Lower, 4 d, default `weekdays` Mon/Tue/Thu/Fri, `double`);
     3. `fullBody3` (Full Body, 3 d, default `weekdays` Mon/Wed/Fri, `double` / `linear`);
     4. `531` (5/3/1, 4 d wave: Squat, Bench, Deadlift, OHP + assistance; collects positive **Training Maxes** stored in
        `program.schemeState` `{ kind: '531', cycle, trainingMaxes }`, `deloadEveryWeeks: 4`; prescribes Weeks 1–3
        `65/75/85%`, `70/80/90%`, `75/85/95%` and Week 4 `40/50/60%` rounded via `roundLoadDownOnTie`, advancing TMs
        +2.5 kg/5 lb upper and +5 kg/10 lb lower [capped at +10%] per cycle);
     5. `gzclp` (GZCLP, 4 d stage: collects starting T1/T2 loads in `program.schemeState` `{ kind: 'gzclp', t1, t2 }`;
        T1 `5×3+ → 6×2+ → 10×1+ → 85% reset`, T2 `3×10 → 3×8 → 3×6 → reset + inc`, T3 `double` `3×15`).
   - Instantiating a template or saving a custom program (`routineIds ≤ 14`, `schedule` `'weekdays'` or `'rotation'`,
     `startDay`, `deloadEveryWeeks`: `null` or `4 | 5 | 6`) writes routines + program in **one `putMany`**; activating a
     program sets `{ active: false, endedDay: today }` on any previously active program so at most one is active (used
     by B4a's TG-6 `getDayTargets`). Support `programs` created by B7a's `ON-3` onboarding and export
     `instantiateProgramTemplate` from `features/training/index.ts`.

4. **Schedule, Up next, Skip day & `programDayIndex`** (`features/training/programs/schedule.ts`, `hub/sections.ts`,
   `index.ts`; PG-3, TD-1, TD-2, WB-1, `screens/train.md` Route 1, `screens/today.md` Route 2, ARCH §4.9, `content.md`
   §3.1):
   - **`g:source` rule:** `workouts.programId` and `workouts.programDayIndex` (`0..PROGRAM_DAY_INDEX_MAX` = `100,000`)
     are **both `null`** or **both set** (`workouts.routineId` set when started from a routine).
   - **Skip & cursor state (`Decision (drafter)`):** persist `skippedDays?: Day[]` (pruned to 90 days) and
     `rotationCursor?: number` (`0..100,000`) inside `program.schemeState` (zero new `localStorage` keys, keeping U1's
     `DeviceKey` union untouched). On `weekdays`, `programDayIndex` counts scheduled weekdays from `startDay` through
     `today` (clamped `≤ 100,000`); on `rotation`, it reads `rotationCursor` and advances on workout completion or
     **`Skip day`**. Skipping shows `"Skipped <name> for today — you can start it any time."` with Undo and polite
     announcement (`content.md` §3.1: zero streak/guilt copy).
   - Wire B6a's `hub/sections.ts` (`screens/train.md` Route 1: Deload banner, Up next / `"Choose a starter program"`,
     Routines & Programs counts, desktop cards) and upgrade Today's `"training"` card + `Start workout` quick action so
     starting today's scheduled routine takes **1 tap** (or **2 taps** with `readinessPrompt`, D1 `README.md` §3).

5. **Progression prefill, RPE backoff & reason copy** (`features/training/progression/`, `logger/prefill.ts`; PG-4,
   PG-6, `screens/train.md` Route 2, ARCH §4.9 and §6, `components.md` §4.5, `content.md` §§1 and 2.1):
   - Snapshot `slot.sets` (`PlannedSet[]`) into `workoutSlot.target.sets` and compute `workoutSlot.target.suggestion`
     via core `progression(...)` over chronological `Exposure[]` from `completed` workouts (`toKg`, `bodyweightLoadKg`,
     `isDeload`, `paused: pref?.progressionPaused === true`, `originKg: barKg`, per-hand `availableLoadsKg` from
     `settings.equipment.dumbbells` — never double dumbbell loads in progression). Replace B6a's `logger/prefill.ts`
     body to prefill from `target.sets` + `target.suggestion` (falling back to last session for ad-hoc exercises, with
     `SetRow` cells announcing suggested values per `components.md` §4.5), and apply `rpeBackoff(...)` to remaining
     working rows after a logged top-set RPE when `rule === 'rpe'`.
   - **Reason code → copy map (binding):** `Suggestion.reason` is one camelCase code (`1..32` chars,
     `SUGGESTION_REASON_MAX = 32`). Render 1-line copy via `lib/format.ts` (`content.md` §2.1):
     - `'increaseLoad'` → `"All sets hit target — +{delta}, aim for {reps}"`
     - `'increaseReps'` → `"Keep {load} and aim for +1 rep per set"`
     - `'repeat'` → `"Stay at {load} × {reps} until all sets hit target"`
     - `'capped'` → `"Next jump exceeds the +10% safety cap — build reps at {load} first"`
     - `'targetRpe'` → `"Matched to target RPE {rpe} from recent e1RM ({load} × {reps})"`
     - `'reset'` → `"Recent stall — reset −10% to {load} × {reps} to rebuild momentum"`
     - `'deload'` / `'wave531'` / `'gzclpStage'` → scheme-specific calm summary
     - **Any unknown code:** `"Suggested target: {load} × {reps}"` (or `"Suggested from your training history"` when
       null) — **never** crash or show a raw code.
   - Add manual progression pause/resume (`pausedReason: 'manual'` ↔ `null`) in Exercise Preferences (`exercisePrefs`
     `g:pause`).

6. **Readiness check-in (TR-10 Should) & Deloads (PG-5 Must)** (`features/training/settings/`, `progression/deload.ts`;
   `screens/train.md` Routes 1–2, `screens/account-settings-data.md` Route 1 §3, ARCH §4.9 and §6, `content.md` §1):
   - Add **"Readiness check-in at workout start"** (`Switch` writing `settings.training.readinessPrompt`, default
     `false`) to B6a's `training` settings section. When on, show the accessible `ToggleButtonGroup` (`1 Very low` … `5
     Great`, `44×44 px` targets) + `Skip` at workout start (`workouts.readiness`: `1..5 | null`).
   - Evaluate `deloadSignals(sessions, weeksSinceDeload, program?.deloadEveryWeeks)` over the last 14 days; when
     `suggest === true` (unless snoozed for the week in `program.schemeState.deloadDismissedUntil` / session state),
     show D1's `/train` info `Banner` (`role="status"`) with **`Start deload`** (`workouts.isDeload = true` +
     `deloadPrescription`: sets `−50%` min 1, load `−10%` or RIR `+3`) and **`Not this week`**.

7. **`"Update routine template"` (TR-9) & Share card (TR-11 Should)** (`features/training/logger/`, `share/`; WB-1,
   WB-2, `screens/train.md` Route 2, ARCH §4.9 and §13, `content.md` §§2.1, 3.1, 3.3):
   - On B6a's Finish summary, when `workout.routineId` resolves to a writable live `routines` row, offer **`Update
     routine template`** (rewriting `routines.exercises` while preserving slot `progression` rules on matching
     exercises, guarded by Deliverable 2's worst-case workout snapshot check, with Undo) and advance `531`/`gzclp`
     `programs.schemeState` on completed non-deload sessions.
   - **`Share summary card`** renders a `1080×1350` PNG on `<canvas>` with token colours and system sans-serif (zero
     external assets/deps per CSP §13; **no** body weight or kcal in any mode, `content.md` §3.3), sharing via
     `navigator.share({ files })` when `canShare` passes or downloading `castiron-workout-<day>.png`.

## Tests
Everything in `_feature-common.md`, plus:
- **Unit (Vitest):** worst-case workout snapshot size guard (30 slots × 200-char notes passes at 6 sets/slot and blocks
  at 7 sets/slot `40,999 B > 40,960 B`, plus 31-slot and 21-set caps); all 5 `PROGRAM_TEMPLATES` exercise IDs verified
  against `tools/data/fixtures/exercises.json`; 5/3/1 wave & cycle math and GZCLP stage transitions; `weekdays` and
  `rotation` schedules, `Skip day`, `programDayIndex <= 100,000` and `programId ↔ programDayIndex` pairing; all 6 core
  progression reason codes + unknown `'futureHeuristicV2'` fallback, per-hand dumbbell progression, `rpeBackoff`,
  `deloadSignals` and `deloadPrescription`.
- **Integration (Vitest + `fake-indexeddb` + Testing Library):** routine folders, `distanceTime` planned sets,
  `ReadOnlyGuard` (`v: 2`), `"Update routine template"` + Undo, single-active-program invariant, `readinessPrompt`
  settings toggle, and share-card `<canvas>` PNG generation omitting weight/kcal.
- **E2E (Playwright at `390×844` and `1440×900`, Chromium + both WebKit projects):** `PG-1 PG-7` routine + folder +
  split-pane volume preview + size guard; `PG-2 PG-3 TR-10` instantiate `upperLower4`, start from Today in 1 tap (2 taps
  with readiness), `Skip today` + Undo; `PG-4 TR-9` progression prefill + reason banner + `"Update routine template"`;
  `PG-5` deload banner → `−50%` sets / `−10%` load; `TR-11` share card download with 0 CSP errors; **axe** clean in
  light/dark on `/train`, `/train/routines[/new]` and `/train/programs[/new?template=531]`, keyboard paths, `320 px`.

## Allowed paths
- `apps/web/src/features/training/**` (owns `routines/`, `programs/`, `progression/`, `share/`; additive edits to B6a's
  `routes.tsx`, `hub/sections.ts`, `logger/prefill.ts`, logger banner/readiness/finish seams, `settings/`
  `readinessPrompt` switch, and `index.ts`).
- New files in `packages/core/src/training/` with tests, and their export lines in `packages/core/src/training/index.ts`.
- `e2e/training-*.spec.ts` (new files).
- The shared files listed in `docs/task-specs/_feature-common.md` — follow `docs/task-specs/_feature-common.md` in full.
