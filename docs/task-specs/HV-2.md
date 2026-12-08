# HV-2 — Training: rest-timer control on the card and in the routine editor, estimated routine duration

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover). `AGENTS.md` and this spec win where they differ from those two files.
- Model: gemini-4-neon-high (reviewer: claude-sonnet-5-5-high).
- Worktree: `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/hv2-rest-estimate`, branch `Kav1n/hv2-rest-estimate`
  (child of `Kav1n/feat-fitness-nutrition-app`); commit there and push the branch. E2E port 4967.
- Environment: the Linux build server. Use the bash lines in `AGENTS.md` (Environment, Linux build server), not the
  PowerShell lines in `_build-common.md`. Follow the server CPU rules and the kill rule there.
- Setup: `npm ci`, then `npm run data:ensure` (fixture data bundles, `docs/notes/B2.md`).
- Depends on B6a, B6b-1 and B6b-2 (all merged into your base). Runs next to HV-1 (repeat a workout, edit workout
  times), which owns `actions.ts`, `history/` and `logger/WorkoutLoggerPage.tsx`: don't touch those.
- Area: `apps/web/src/features/training/` (`components/`, `routines/`, `logger/ExerciseSlotCard.tsx`).
- Source: Kavin's picks #3 and #6 in `docs/research/hevy-features.md` (2026-12-08): both ship before the first deploy.

## Goal
Make Castiron's rest engine visible and quick to set, the way Hevy shows a rest timer on every exercise card
(`TR-14`), and show how long a routine will take before starting it (`PG-9`). No schema change, nothing added to the
initial route.

## Read
- `docs/research/hevy-features.md`: Executive summary and candidates 3 and 6.
- PRD §6.6 TR-4, TR-5 and TR-14; §6.7 PG-1 and PG-9. `docs/design/screens/train.md` Route 2 (logger) and Route 4
  (routines and routine editor); `components.md` (Menu, Button, NumberField); `content.md` §§1–3.
- The refreshed look Kavin picked (Graphite Grid with a lavender accent) shows a rest-timer row under each exercise
  header: `git show origin/Kav1n/ui-directions:design-directions/logger.html`. Match its placement and shape with
  today's tokens; the UI refresh restyles it later.
- Code you build on:
  - `logger/restTimer.ts`: `resolveRestDurationSec` (slot `restSec` → `exercisePrefs.restSec` →
    `settings.restDefaults[restClass]`, core `restSeconds`: the first value that is not null and ≥ 0, so **0 means
    Off**: `startRestTimer` starts no timer for 0) and `evaluateSupersetStep` (in a superset, rest starts only after
    the last slot of the round and uses that slot's rest);
  - `logger/ExerciseSlotCard.tsx`: the effective rest (about line 236), the `Rest timer duration` menu item and its
    inline editor (`NumberField` 0–3600 step 15, `Save rest`, `Use default`, `Cancel`) writing through
    `onUpdateSlotMeta({ restSec })`;
  - `routines/RoutineEditorView.tsx` (about line 840): the `Rest override (seconds, 0 = default)` field, which stores
    null for 0, so a routine cannot store Off today;
  - `routines/RoutinesPage.tsx` (routine cards), `routines/RoutineDetailPage.tsx` (header),
    `routines/VolumePreviewPanel.tsx`;
  - `data.ts`: `useExercisePrefsMap()`, `useAllExercises()` (each exercise's `restClass`); `useSettings()` from `@/db`;
  - `lib/format.ts`: `formatDuration(sec, 'countdown')` gives `m:ss`; `formatDuration(sec, 'summary')` gives
    `45 min` or `1 h 20 min`.

## Deliverables
All paths under `apps/web/src/features/training/` unless stated.

1. **Rest-timer control (`TR-14`, Must)** (`components/RestPresetControl.tsx` new; used by the logger card and the
   routine editor):
   - A trigger button that shows the current value as visible text, `Rest 2:00` or `Rest off`, with a timer icon,
     at least 44×44 px, whose accessible name also names the exercise (several cards are on screen). It opens a U1
     `Menu` (or popover) with **Off** (0), **1:00**, **1:30**, **2:00**, **3:00**, **Custom…** (the `NumberField`
     0–3600 step 15 in seconds, with Save and Cancel) and **Use default (m:ss)** (null), where `m:ss` is the value
     the slot falls back to (`exercisePrefs.restSec`, else `settings.restDefaults[restClass]`). The current choice
     is marked for assistive technology.
   - **Logger card:** a visible rest row directly under the exercise header of `ExerciseSlotCard`, showing the
     effective rest (the slot value, else the default) and writing through `onUpdateSlotMeta({ restSec })`. The
     existing `Rest timer duration` menu item may stay, but it must open this control, not a second editor. A
     change applies from the next completed set; a running timer keeps its time.
   - **Routine editor:** the same control replaces the `Rest override (seconds, 0 = default)` field. **Decision
     (coordinator):** `Use default` stores null and `Off` stores 0, so a routine can now switch rest off; starting a
     workout from that routine copies 0 into the slot and no timer runs.
   - Supersets: only the last slot of a round starts a rest (TR-5). Leave that rule as it is; on the other slots of
     a superset the row may say the rest runs after the round, if that fits in one line at 320 px.

2. **Estimated routine duration (`PG-9`, Should)** (`routines/estimate.ts` new):
   - A pure `estimateRoutineDurationSec(exercises, { restFor })` (or similar) returns seconds or null.
     **Decision (coordinator):**
     - work per planned set = its `durationSec`, else 45 s;
     - rest after each set = the slot's resolved rest (as `resolveRestDurationSec`; 0 when Off); a warm-up set rests
       min(resolved, 60 s);
     - superset rounds: slots sharing a `supersetGroup` are done in rounds (the i-th set of each member, in routine
       order); one rest per round after the last member's set, using that member's rest; members with fewer sets
       drop out of later rounds;
     - 60 s setup per slot; no rest after the routine's last set;
     - round to the nearest 5 minutes, at least 5 minutes; null when the routine has no planned sets.
   - Show it as `about 45 min` (through `formatDuration(sec, 'summary')`) on each routine card in `RoutinesPage`
     (in the meta line, after the exercise count), in the `RoutineDetailPage` header, and in the routine editor's
     session `VolumePreviewPanel` (an optional prop), labelled `Estimated time`. It updates live while editing.
     Hide it when the estimate is null. Use the data each page already loads, plus `useSettings()` and
     `useExercisePrefsMap()`; no new IndexedDB reads per card.

3. **Copy:** keep every new user-visible string in a new `routines/copy.ts` (the shared control imports it) and list
   them in `docs/notes/HV-2.md` under `"Copy for content.md"`.

## Tests
Everything in `_feature-common.md`, except as below, plus:
- **Unit (Vitest):** `estimateRoutineDurationSec` (plain sets; `durationSec` work; warm-up rest capped at 60 s; Off
  gives 0 rest; slot, preference and class-default rest; a superset with uneven set counts; no rest after the last
  set; setup per slot; rounding to 5 minutes and the 5-minute minimum; null without planned sets);
  `RestPresetControl` (each preset writes the right value, Custom bounds and step, Use default writes null, the
  label for Off and for the default, keyboard use).
- **Integration (Vitest + `fake-indexeddb` + Testing Library):** the logger card writes `restSec` and the next
  completed set starts a timer of that length, or none for Off; the routine editor saves Off as 0 and Use default as
  null; the estimate on a routine card and in the editor updates after an edit.
- **E2E (Playwright), new `e2e/training-rest-estimate.spec.ts`:** `[TR-14]` on the logger the card shows the default
  rest, choosing 1:30 changes the row and completing a set starts a 1:30 timer, choosing Off starts no timer; in the
  routine editor choose Off, save, start the routine and see `Rest off` on the card. `[PG-9]` a seeded routine shows
  the expected `about N min` on its card and in its header, and it changes after adding a set. Run at 390×844 and
  1440×900; keyboard checks and `expectNoAxeViolations` with the menu open.
- **Do not run `npm run ci`, full E2E or coverage runs.** Run targeted checks only, as `AGENTS.md` says:
  `npx prettier --check` on your files, `npm run lint:changed`, `npm run typecheck`, the Vitest files you touch or
  add, `npm run build` then `npm run check:bundle`, and your E2E spec alone on `--project=desktop-chromium` and
  `--project=iphone-webkit` with `--workers=1` (WebKit under `nice -n 10`), each under `timeout`. The coordinator's
  batch CI through the shared queue runs everything, on all three projects, at the merge gate. Also re-run the
  existing `e2e/training-routines.spec.ts` and `e2e/training-logger.spec.ts` on desktop-chromium, since you change
  both screens.
- **Bundle:** the initial-route gzip may grow by at most 0.05 KB over your base (185.01 KB at `d65b64a`; measure
  again after each integration merge). Everything here loads with the lazy training routes.

## Allowed paths
- New files `apps/web/src/features/training/components/RestPresetControl.tsx`, `routines/estimate.ts`,
  `routines/copy.ts` (with tests).
- Small edits, each listed in `docs/notes/HV-2.md`, to `logger/ExerciseSlotCard.tsx` (the rest row and the menu
  item), `routines/RoutineEditorView.tsx` (the control and the live estimate), `routines/VolumePreviewPanel.tsx` (the
  optional estimate prop), `routines/RoutinesPage.tsx` and `routines/RoutineDetailPage.tsx` (the estimate).
- `e2e/training-rest-estimate.spec.ts` (new); existing E2E specs only where your change alters a label they use.
- `docs/notes/HV-2.md`, and the shared files in `docs/task-specs/_feature-common.md`.
- Not allowed: `packages/core`, `ui/`, `app/`, `db/`, `actions.ts`, `history/`, `logger/WorkoutLoggerPage.tsx`, root
  configs, `package.json` / `package-lock.json`.
