VERDICT: PASS

# P2a review — Polish round 2a: training and local data

Reviewer: independent worker (Gemini 4 Neon, `task_3591b88401a2`).
Branch: `Kav1n/p2a-review` at `d52303f` (author `claude-sonnet-5-5` commits `0983ef4..c9b9b3c`: `e6ee9e9`, `3a86051`, `c9b9b3c`, merged cleanly with integration `d5de757`).
Reviewed: `git diff d5de757...HEAD` (30 files, +976/−93) against `.shots/P2a-review/P2a-task-brief.txt`, `docs/notes/P2a.md`, `docs/task-specs/_feature-common.md`, and `docs/task-specs/reviews/_feature-review-common.md`.

**Issue counts: 0 blocker, 0 major, 0 minor, 5 nit.**

## CI statement & targeted checks

Full `npm run ci` was **skipped** per the coordinator's server review ruling (the coordinator's batch CI on the merged result is the gate). All required targeted checks ran on `d52303f` against one fresh production build (port `4970`, single spec per Playwright run, WebKit under `nice -n 10` with `--workers=1`):

| Check | Result |
|---|---|
| `npx prettier --check` (27 changed `.ts`/`.tsx` files) | pass |
| `LINT_BASE=d5de757 npm run lint:changed` (27 files) | pass, 0 errors |
| `npm run typecheck` (all workspaces + root + `e2e`) | pass (exit 0) |
| `npx vitest run apps/web/src/features/training apps/web/src/db apps/web/src/components --maxWorkers=2` | **39 files, 600/600 tests passed** |
| `TZ=America/Los_Angeles npx vitest run apps/web/src/features/training/history/hv1-dst.test.tsx --maxWorkers=1` | **1 file, 2/2 tests passed** |
| `npm run build` + `npm run check:bundle` | PASS: **186.84 KB gzip** (raw 539.39 KB; **−0.13 KB** vs 186.97 KB integration at `d5de757`, 13.16 KB headroom under 200 KB; limit +0.1 KB). Preload lists: 0.08 KB gzip |
| `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` | clean, 0 conflicts (tree `7ceeb82eb7e7a27cd6d3e7cf5a49db6973d32603`) |
| `e2e/training-share.spec.ts` (`desktop-chromium`, `iphone-webkit`, `desktop-webkit`) | 1/1, 1/1, 1/1 passed |
| `e2e/training-deload.spec.ts` (`desktop-chromium`, `iphone-webkit`, `desktop-webkit`) | 4/4, 4/4, 4/4 passed |
| `e2e/training-logger.spec.ts` (`desktop-chromium`) | 5/5 passed |
| `e2e/training-programs.spec.ts` (`desktop-chromium`) | 6/6 passed |
| `e2e/training-routines.spec.ts` (`desktop-chromium`) | 2/2 passed |
| `e2e/training-repeat-times.spec.ts` (`desktop-chromium`) | 4/4 passed |
| `e2e/training-rest-estimate.spec.ts` (`desktop-chromium`) | 3/3 passed |
| `e2e/data-portability.spec.ts` (`desktop-chromium`) | 2/2 passed |
| `e2e/settings-general.spec.ts` (`desktop-chromium`) | 3/3 passed |
| Independent browser probes (`.shots/P2a-review/p2a-probe.spec.ts`, `desktop-chromium`) | 4/4 passed (details below) |
| Break-and-revert mutation proofs (items 1b, 6.2 × 2, 7) | 4/4 failed when broken, reverted cleanly |

## Issues

### 1. (nit) `handleFinishOthers` and `handleDiscardOthers` do not clear `writeError` on a successful retry and do not trim whitespace-only names
- **File:** `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:499-545`
- **What is wrong:** When finishing or discarding an "other" workout fails, `handleWriteError(err)` sets the page-level danger banner (`writeError`) in addition to pushing the named error toast. If the user then retries and succeeds (`!failed`), `writeError` is not cleared (`setWriteError(null)`), so the stale danger banner stays visible at the top of the logger until manually dismissed (unlike `updateWorkout` at `:316`, which clears `writeError` on success). Also, `other.name || LOGGER_COPY.unnamedWorkout` (`:523`, `:540`) does not `.trim()` whitespace-only names.
- **Evidence:** Code inspection of `WorkoutLoggerPage.tsx:499-545` vs `:316`.
- **Suggested fix:** Call `setWriteError(null)` inside `if (!failed)` and use `other.name.trim() || LOGGER_COPY.unnamedWorkout`.

### 2. (nit) `ShareSummaryButton` `prepareKey` uses `updatedAt` (1 ms resolution) rather than `hlc`, and `exercisesKey` omits `loadType`
- **File:** `apps/web/src/features/training/share/ShareSummaryButton.tsx:132-145`
- **What is wrong:** `prepareKey` keys each record on `${id}@${updatedAt}`. Because `updatedAt` has 1 ms wall-clock resolution (whereas `hlc` is strictly monotonic on every write), two writes within the same millisecond or across a backward clock jump would keep the same key. Also `exercisesKey` includes only `name` (not `loadType`, which `buildShareCardData` uses to format bodyweight sets), and when `prCount` is `undefined` (`'auto'`), edits to an *earlier* workout in another tab will not invalidate the pre-rendered PR count. In normal human interaction on the completed-workout screen, Probe 3 confirmed set edits always update `set.updatedAt` and re-render the PNG with current numbers.
- **Evidence:** Code inspection of `ShareSummaryButton.tsx:132-145` and `shareCardData.ts:289-297`; Probe 3 below.
- **Suggested fix:** Key on `hlc` (or `${id}@${hlc}`) instead of `updatedAt` in a future polish pass if ever touched.

### 3. (nit) `ActiveWorkoutBar` hiding on desktop logger route also hides the `"Update installs after your workout"` subtext while idle
- **File:** `apps/web/src/features/training/components/ActiveWorkoutBar.tsx:138-142`
- **What is wrong:** Returning `null` when `isDesktop && onLoggerRoute && !(restTimer && remainingSec > 0) && !completedBanner` hides the `"Update installs after your workout"` subtext (`:299-303`) on desktop while the user is on the active workout's own route without a running rest timer. It still appears on every other route (verified by `e2e/settings-general.spec.ts` test 3), whenever a rest timer runs, and on phone. This follows the brief's exact rule ("hide the bar while no rest timer runs"), so it is only a nit.
- **Evidence:** `ActiveWorkoutBar.tsx:140` does not check `updateWaiting`.
- **Suggested fix:** Keep as-is unless product wants `updateWaiting` to surface the bar on desktop logger routes too.

### 4. (nit) `deload.test.ts` pins `restSec: 0` on a kept gym-adapted slot (`updateRoutineTemplate.ts:50`), not `null`
- **File:** `apps/web/src/features/training/progression/deload.test.ts:920-962`
- **What is wrong:** The new test pins `0`, `null`, and `45` on normal workout slots (`updateRoutineTemplate.ts:157`) and `0` on `kLeftOut` (`updateRoutineTemplate.ts:50`, `cloneRoutineExercise`), while existing tests (`:1094-1096`) check `120` on kept slots. A hypothetical bug turning `null` into `0` inside `cloneRoutineExercise` would not be caught (though line 50 is a direct `restSec: slot.restSec` copy).
- **Evidence:** `deload.test.ts:929,960`.
- **Suggested fix:** Add a second kept slot with `restSec: null` to the test at `:920` in a future touch.

### 5. (nit) Stale file-header comment in `features/training/index.ts` and non-transactional Undo in `ExerciseSlotCard.tsx`
- **File:** `apps/web/src/features/training/index.ts:7-8`, `apps/web/src/features/training/logger/ExerciseSlotCard.tsx:697-702`
- **What is wrong:** `features/training/index.ts:7-8` still lists `searchExercises` as an async helper that dynamically imports its implementation (left untouched because the brief restricted `index.ts` edits strictly to the `searchExercises` lines). Separately, while deleting a reserved set is now atomic (`removeSetAndDismissOrder`), its Undo callback (`ExerciseSlotCard.tsx:697-702`) still runs `restore` and `undismissPlannedOrder` in two transactions (benign on reload because `storedOrders` takes precedence over `dismissedOrders`).
- **Evidence:** Code inspection.
- **Suggested fix:** Update the JSDoc when `index.ts` is next edited; optionally add `restoreSetAndUndismissOrder` later if desired.

## Deliverables, decisions & follow-ups

All required items 1–8 are **done** and verified; optional item 9 is half done (`ComputeSlotTargetInput.slotIndex` removed; optional row highlight blink after Next left for follow-up, allowed by brief).

- **Item 1c ended-workout sweep (coordinator question — fix now or follow-up?):** **Follow-up (do not block P2a).**
  - **Empirical finding (Probe 1c):** Suggested rows **can and do** render for a `completed` workout when opened or edited in `/train/workout/$id`. `ExerciseSlotCard.tsx:322-417` runs `prefillExerciseSlot` without checking `workout.status === 'active'`. In Probe 1c, opening a seeded `completed` workout with 1 completed set and 3 `target.sets` rendered **3 set rows** (the 1 stored set + 2 suggested rows), and deleting one suggested row wrote `training.dismissedOrders.<completedId>` (`{"<slotKey>":[2000]}`).
  - Because of this, sweeping `status === 'completed'` rows right now would undo a user's dismissal on an edited past workout at the next daily housekeeping run, making suggested rows reappear. By contrast, `status === 'discarded'` workouts can never be opened (`WorkoutLoggerPage.tsx:474` shows "Workout not found"), so discarded rows could safely be swept once a short Undo grace window has passed. The clean follow-up is to decide first whether completed workouts should hide suggested rows in `ExerciseSlotCard`, and then extend `sweepDismissedOrders` to sweep ended workouts accordingly.
- **Item 4 bundle explanation & author's follow-up:** Confirmed in `apps/web/node_modules/.vite/chunk-modules.json`. `apps/web/src/features/training/search.ts` (3,248 B) lives in lazy `assets/search-FFAxlx87.js` and is absent from all 69 initial-route chunks. The only `features/training/` modules in the initial route are the 4 expected eager ones (`index.ts`, `hosts.tsx`, `routes.tsx`, `logger/commands.ts`); nothing unexpected moved in. Removing the wrapper let Rolldown route lazy `workoutCsvImport.ts` directly to `search-FFAxlx87.js`, eliminating the standalone shared `training-*.js` chunk and folding `features/training/index.ts` (2,523 B) into `assets/commands-Cya6MRIF.js` alongside `app/registry.ts` and the other feature barrels, for a net **−0.13 KB gzip** (186.97 → 186.84 KB). Note on `docs/notes/P2a.md:70`: `app/registry.ts` (bundled into `commands-*.js`) must import `contributions` from `features/training/index.ts`, so the barrel itself was already eager; −0.13 KB is the true saving from removing the wrapper and chunk overhead.
- **Author's "Decided, no code" list:** Matches the brief (`HV-2` nits 5 & 6, `programs/adapt.ts:199`, card/sheet UI-refresh items, Q3 real-iPhone share checks). No `ui/` candidates or core proposals introduced.

## Scope & seams with in-flight work

- **Allowed paths:** All 30 changed files are strictly inside the brief's allowed paths.
- **Confirmed untouched:** `logger/FinishSummarySheet.tsx`, `features/training/copy.ts`, `progression/DeloadBanner.tsx`, `useDeloadBannerState` in `progression/deload.ts`, glyph files in `components/`, exercise library screens (`library/`), and all coordinator-owned docs (`STATUS.md`, `TASKS.md`, `CHECKPOINTS.md`, `MODEL_ROUTING.md`, `KNOWN_ISSUES.md`).
- **`features/training/index.ts`:** Only the `searchExercises` lines (and its two now-unused type imports) changed.
- **`db/`:** Only `meta.ts`, `housekeeping.ts`, `housekeeping.test.ts`, and `index.ts` export lines — all strictly for item 1.
- **Seams:**
  - **P2b (`DeloadBanner`, `useDeloadBannerState`, `ui/`, `app/`, `sync/`):** Clean; zero file overlap (`deload.ts` only touched lines 68–87).
  - **CH-1 (`FinishSummarySheet.tsx`, `features/training/copy.ts`, `features/training/index.ts` exports):** Clean; `FinishSummarySheet.tsx` and `copy.ts` untouched, and `index.ts` only touched line 130 (CH-1 adds exports at the bottom).
  - **UI-theme / UI-glyphs / UI-refresh:** Clean; no logger CSS/markup restyle or glyph changes. Note for UI-refresh: `RestPresetControl` (`variant="field"`) now displays `Off` / `m:ss` without the `"Rest "` prefix, and `ActiveWorkoutBar` returns `null` on desktop on `/train/workout/$id` when no timer or completed banner is active.

## Browser probes & mutation proofs

Probes ran against the production build (`desktop-chromium`, `--workers=1`, `.shots/P2a-review/p2a-probe.spec.ts`):

1. **Probe 1 (Items 1a, 1b, 1c):** Seeded a malformed meta row (`training.dismissedOrders.<id> = 'legacy-broken-shape'`) and `syncState.identity`. Logger loaded cleanly (4 rows, zero errors). Deleted a stored set at reserved order 1000 (`removeSetAndDismissOrder`) and an ordinary stored set at order 4000 (`remove`). Verified identical tombstone (`deleted: true`), `hlc` & `fieldHlc.deleted`, and `outbox` rows (`{table: 'sets', rev: 1, queuedAt}`) for both; malformed meta row was overwritten cleanly to `{[slotKey]: [1000]}`. Immediate `page.reload()` kept order 1000 dismissed (2 rows). Completed workout with 1 stored set and 3 target sets rendered 3 rows and wrote `training.dismissedOrders.<completedId>` when deleting row 2.
2. **Probe 2 (Item 2):** At 1440×900 on `/train/workout/<activeId>` with no rest timer, `ActiveWorkoutBar` is absent and the floating `<aside aria-label="Active session controls">` bounding box height is `0` (`.shots/P2a-review/bar-desktop-hidden.png`). Completing a set starts the 1:30 rest timer: the bar appears (`.shots/P2a-review/bar-desktop-timer.png`) and `[aria-live="polite"]` receives `"Rest timer started for 1:30"`. Clicking `Skip` hides the bar again. Resizing across `lg` (`1023×900` → visible, `1024×900` → hidden) and to phone `390×844` (visible, `.shots/P2a-review/bar-phone-shown.png`) works cleanly. On desktop `/train/workout/<otherId>`, `/train`, and `/settings`, the bar remains visible with `Resume`.
3. **Probe 3 (Item 5.12):** On a completed workout (Bench Press `80 kg × 8`), spied on `CanvasRenderingContext2D.prototype.fillText`. Initial share rendered `80 kg × 8`. Edited weight to `95` and reps to `5`; verified in IndexedDB that `workout.updatedAt` was unchanged while `set.updatedAt` changed. Second share rendered `95 kg × 5` (no stale image).
4. **Probe 4 (Item 6):** On logger, trigger text stays `"Rest 3:00"`. Opening from card options menu → `"Rest timer duration"` gives `[role="menu"]` with `aria-label: null` and `aria-labelledby` pointing to `"Rest 3:00, Barbell Bench Press"`, and passes axe. Escape, preset pick (`2:00`), Custom Escape, and Custom Save (`75` → `"Rest 1:15"`) all return focus to the Rest trigger (not the card options button); direct trigger path unchanged. In routine editor, field trigger shows `"2:00"` (`aria-label: "Rest 2:00, Barbell Bench Press"`) and `"Off"` (`aria-label: "Rest off, Barbell Bench Press"`), both satisfying WCAG 2.5.3 Label in Name, and passes axe with menu open.

**Break-and-revert mutation proofs (all reverted; `git status` clean afterward):**
- **Item 1b:** Removed the `db.transaction(...)` wrapper in `logger/dismissedOrders.ts:83-87` → `training-core.test.ts:1238` failed (`expect(await getRecord('sets', second.id)).toBeDefined()`).
- **Item 6.2a:** Changed `progression/updateRoutineTemplate.ts:157` to `restSec: wSlot.restSec || null` → `progression/deload.test.ts:956` failed (`expected [..., 0], received [..., null]`).
- **Item 6.2b:** Changed `programs/actions.ts:260` to `restSec: slot.restSec || null` → `programs/b6b1-integration.test.tsx:632` failed (`expected [0, null, 45], received [null, null, 45]`).
- **Item 7:** Changed `history/workoutTimes.ts:273` to `const startedAt = rebuiltStartedAt;` → `TZ=America/Los_Angeles` `history/hv1-dst.test.tsx:143` failed (`AssertionError: expected '1 h 40 min' to be '40 min'`).

## Checked and fine

- **Item 1a–c:** Typed template-literal `MetaValues` key, ARCHITECTURE §5.1 & §5.4 docs, atomic `removeSetAndDismissOrder`, sync outbox parity, `sweepDismissedOrders` in `runSteps` with 3 tests.
- **Item 2:** `ActiveWorkoutBar` desktop/phone/other-route/rest-timer/resize behavior, polite live-region announcements, zero empty gap or padding, 3 unit tests.
- **Item 3:** `handleFinishOthers` & `handleDiscardOthers` per-workout `try/catch`, named error toasts in `logger/copy.ts` (sentence case, calm voice, zero exclamation marks), success toast gated on `!failed`, idempotent `finishActiveWorkout`, GZCLP other-workout single advance, and partial-failure + retry tests in `b6b1-integration.test.tsx`.
- **Item 4:** Pure re-export `export { searchExercises } from './search'`, `search.ts` out of initial route in `chunk-modules.json`, bundle −0.13 KB (186.84 KB gzip), `data-portability` CSV import exercise matching passes.
- **Item 5:** `B6b-2.md:116` fixed; `deload.ts` JSDoc moved and `compareWorkoutOrder` commented; 3 new `b6b2-integration.test.tsx` tests (`?start=1` clearing, strict-mode single start, deload banner readiness start); `ShareSummaryButton` pre-render key covers set edits.
- **Item 6:** Focus return to Rest trigger on card-menu Escape/pick/Custom, `restSec` `0` vs `null` pinned across all four copy paths (`saveAsRoutine.ts:63`, `updateRoutineTemplate.ts:50,157`, `programs/actions.ts:260`), dead `menuAriaLabel` removed with valid `aria-labelledby` and clean axe, field trigger drops repeated `"Rest"` while keeping WCAG 2.5.3 Label in Name and logger text unchanged.
- **Item 7:** Exact `textContent` duration assertions in `hv1-dst.test.tsx` (both default TZ and `America/Los_Angeles`).
- **Item 8:** `e2e/training-share.spec.ts` and `e2e/training-deload.spec.ts` wait for the `Train` `h1` before `page.goto`, with no fixed waits or longer timeouts; both pass on Chromium and both WebKit projects.
- **Item 9:** `ComputeSlotTargetInput.slotIndex` completely removed (`git grep slotIndex` clean for progression/programs); programs and deload suites pass.
- **F1 pitfalls checked:** Copy lives in `logger/copy.ts` (calm voice, no exclamation marks); no `dexie` import added to features; no Zod or table schemas added to initial route; `isDisabled` (not `isPending`) unchanged; focus return verified on overlays; axe clean with menus open; no network calls added; offline-first intact.

## Unverified

- Real iPhone hardware behaviour (Safari share sheet, standalone safe areas, VoiceOver, haptics).
- Full `npm run ci` (skipped per coordinator server ruling; covered by the coordinator's batch CI gate).
