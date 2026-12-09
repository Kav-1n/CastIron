# LG-1 review — partial note (paused before completion)

- **Verdict:** _pending (review paused for VM shutdown)_
- **Reviewed branch / commit:** `Kav1n/lg-1-stepper` at `c22a5997a2e9f85a7fae98991666fc910f93a6e0` (4 commits on Q3F-3b tip `f76b772`: `69cfee7`, `7fc85c1`, `c55b55e`, `c22a599`)
- **Review branch:** `Kav1n/lg-1-review`
- **Author / Reviewer:** Claude Opus (author) / Gemini (reviewer)
- **Date:** 2026-12-09

## Paused 2026-12-09 (VM shutdown)

- **Step in progress:** Step 6 (`iphone-webkit` captures into `.shots/LG-1-review/`, interrupted on pause). Steps 1, 2a–2e (desktop-chromium), 4, and 5 are complete; Steps 3 (throwaway merge `tmp/lg1-b15` + merged E2E/Vitest + 2b batch-15 caller audit + 2f `--floating-room` check + Step 7 logger list) and 6 (`iphone-webkit` captures and visual inspection) are still open.
- **Checks done with results:**
  - **Step 1 (State & scope):** Working tree clean on `Kav1n/lg-1-review`, `HEAD` = `c22a5997a2e9f85a7fae98991666fc910f93a6e0` == `origin/Kav1n/lg-1-stepper`. `git diff --stat f76b772 c22a599` lists exactly the 5 files in `docs/notes/LG-1.md`: `apps/web/src/ui/NumberField.tsx`, `apps/web/src/ui/NumberField.layout.test.tsx`, `apps/web/src/features/training/components/ActiveWorkoutBar.tsx`, `e2e/logger-stepper-overlap.spec.ts`, `docs/notes/LG-1.md`. `nice -n 10 npm run build` exit 0 (web 4.38s, SW 190ms, 328 precache entries).
  - **Step 2a (`42f749b` reproduction in `/tmp/lg1-42f749b`, already deleted):** Confirmed exact stated cause on `desktop-chromium` (load 48.47):
    - Routine editor Min/Max reps at 390×844, 100% text: `Min reps (100): value runs 44.0px under +`, `Max reps (120): value runs 44.0px under +` (and 26.0 px at 200%, 44.0 px at 320/100%).
    - EquipmentSettings at 390×844, 100% text: all 7 plate rows `value runs 36.0px under +`, add-plate `Pairs (2): value runs 10.0px under +`.
  - **Step 2b (Caller audit on `c22a599`):** All 8 `NumberField` callers checked in source — zero sit in shrink-to-fit parents (`TrainingSettingsSection`: grid 1/2 cols; `EquipmentSettingsSection`: `w-44` / `w-36`; `RoutineEditorView`: `auto-fill minmax(min(100%,8.5rem),1fr)`; `ExerciseDetailView`: `flex-col` card; `RestPresetControl`: `w-[280px] max-w-[calc(100vw-2rem)]`; `GoalStep` & `ModeGoalSections`: `flex-col`). Measured on `desktop-chromium` at 390 / 1440 px (100% text, 0 px overlap everywhere):
    - `TrainingSettings`: 332 px @ 390, 313 px @ 1440 (side-by-side)
    - `EquipmentSettings` plate rows: 176 px @ 390 & 1440 (side-by-side); add-plate `Pairs`: 144 px @ 390 & 1440 (**stacked**, `decW 72 × 44`, `incW 71 × 44`)
    - `Targets` Weekly rate: 332 px @ 390, 566 px @ 1440 (side-by-side)
    - `RoutineEditor` Min/Max reps: 153 px @ 390, 152 px @ 1440 (side-by-side)
    - `ExerciseDetail` Rest timer override: 332 px @ 390, 670 px @ 1440 (side-by-side)
  - **Step 2c (Stacked keyboard & a11y tree on `Pairs`):** `ArrowUp` (2→3), `ArrowDown` (3→2), typing `7` + `Tab` all work; `ariaSnapshot` confirms DOM/reading order is `Decrease Pairs` → `textbox "Pairs"` → `Increase Pairs` while visual `order-first` puts value on top.
  - **Step 2d (Compiled CSS & near-threshold monotonicity):** Compiled CSS in `apps/web/dist/assets/index-D1_CQDai.css` emits `@container not (width>=calc(90px + 3rem))`, `4rem`, `5rem`. Resizing `Pairs` across `150, 152, 153, 154, 155, 156, 158` px switched monotonically at `154 px` (`< 154` stacked, `>= 154` side-by-side, zero flicker).
  - **Step 2e (Author pictures inspected for `Pairs`):** Viewed `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ci-batch-b/.shots/LG-1/` before/after images for `routine-reps`, `settings-equipment-plate`, `settings-equipment-add`, `rest-custom`, `rest-bar`, `today-bar`. Add-plate `Pairs` (`w-36` = 144 px) stacks even at 1440 px desktop next to 44 px `Plate weight` and `Add plate`; functional and tidy, though `w-40` follow-up at `EquipmentSettingsSection.tsx:591` is better visually.
  - **Step 4 (Break-and-revert on `Kav1n/lg-1-review`, `desktop-chromium`):**
    - `NumberField.tsx` → `f76b772` (load 40.47): **3 failed, 2 passed** (routine reps 6.0 px under `+` at 320/200%; rest Custom 13 px clipped at 320/200%; equipment `Pairs` 10.0 px under `+` at 390 & 320/100%). Restored (load 37.16): **5 passed**.
    - `ActiveWorkoutBar.tsx` → `f76b772` (load 44.95): **2 failed, 3 passed** (rest bar `Skip` out of bar at 390 & 320/200%; Today bar title 21 px of 207 px at 390/200%). Restored (load 52.16): **5 passed**.
    - Working tree back to clean `c22a599` (rebuilt, `git diff --stat` empty).
  - **Step 5 (Static, bundle, and `iphone-webkit` E2E checks on `c22a599`):**
    - `npx prettier --check` (5 changed files): exit 0 (clean).
    - Added lines > 120 chars: 11 lines in `NumberField.tsx` / `ActiveWorkoutBar.tsx` (3 comment lines 121–130 chars, 8 Tailwind class strings); 0 in tests.
    - `npm run typecheck`: exit 0.
    - `LINT_BASE=f76b772c83dddf222f4f58b655fd1d942c559d47 npm run lint:changed`: exit 0 (4 files clean).
    - `npm run check:bundle`: PASS, `185.72 KB` gzip (`550.81 KB` raw, **14.28 KB headroom**, matches note).
    - `e2e/training-routines.spec.ts` (`iphone-webkit`, load 43.08): **6 passed** (2.1m).
    - `e2e/settings-general.spec.ts` (`iphone-webkit`, load 43.29): **3 passed** (1.2m).
- **Checks still open:**
  - **Step 3:** Throwaway merge on `tmp/lg1-b15` (`c22a599` + `origin/Kav1n/q3f-3a-logger` `b6d6905`, `q3f-1-shell` `7dd43dd`, `q3f-1k-uikit` `0ea7fa9`, `r1-fix` `f72cfe0`, `q3f-3d-hub` `03a4dee`), check `NumberField` callers on the merged tree (2b), check `--floating-room` ResizeObserver with taller 200% `ActiveWorkoutBar` (2f), build, run `e2e/logger-stepper-overlap.spec.ts` (`iphone-webkit`), `e2e/ui-refresh-training.spec.ts` (`iphone-webkit`), and Vitest `--maxWorkers=2` on `src/ui/NumberField*` and `src/features/training/components/ActiveWorkoutBar*`, then switch back to `Kav1n/lg-1-review` and delete `tmp/lg1-b15`.
  - **Step 6:** Complete `iphone-webkit` captures into `.shots/LG-1-review/` (routine editor reps, rest Custom popover, Equipment plate/add-plate, rest bar, Today bar at 390/320 × 100%/200% × light/dark + routine editor & Equipment at 1440 px) and inspect them.
  - **Step 7:** Confirm and rate the 4 "Step 5" logger items (1102.5 weight clip, 320×568 200% sticky header, pad exercise name truncation, Next/Done label spacing) on the Step 3 merge.
  - **Step 8:** Finalize verdict, counts, 2a–2g + 7 write-ups in `docs/notes/LG-1-review.md`, commit on `Kav1n/lg-1-review`, push, and send final `worker_done`.
- **What to do first after the restart:**
  1. Run the nvm/env prelude (`E2E_PORT=4963`), confirm clean `Kav1n/lg-1-review` and `apps/web/dist` (rebuild if needed).
  2. Complete Step 6 `iphone-webkit` captures into `.shots/LG-1-review/` and inspect them.
  3. Create the throwaway `tmp/lg1-b15` merge for Step 3, run the merged `iphone-webkit` E2E + Vitest checks, verify 2b/2f/Step 7 on it, delete `tmp/lg1-b15`, and finalize `docs/notes/LG-1-review.md`.
