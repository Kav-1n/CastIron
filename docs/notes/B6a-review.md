VERDICT: PASS

# B6a review: training (exercise library, logger, rest timer, history, gyms)

Reviewer: independent review worker, task `task_8404b1e8c0e5`. Reviewed `git diff Kav1n/feat-fitness-nutrition-app...HEAD`
on `Kav1n/b6a-training` at `b0b763e` (7 commits, `1625103..b0b763e`, merge base `74d0181`), against
`docs/task-specs/B6a.md`, `_feature-common.md`, `reviews/_feature-review-common.md`, `reviews/B6a-review.md`, the
dispatch brief and both later hand-offs, and `docs/notes/B6a.md`.

Most of B6a is solid: the screens are lazy, axe is clean on every screen at both sizes, the rest timer design is right,
the seams for B6b, B7b, B8 and B9 are all there, and the bundle passes. But the core gym flow loses or duplicates sets.
The iPhone number pad writes a new set record on every keystroke on a suggested row, and loses everything typed on a
stored row. On desktop, typing a value and then pressing ✓ (or Mod+Enter) creates two records or drops the typed
value. Planned rows are also matched by position. These are data-loss bugs in the feature's main path, and the unit
tests don't catch them because they mock the callbacks that carry the data. Hence FIX NEEDED.

## CI result

`npm run ci` steps, run one by one with the review's settings (`$env:E2E_PORT='4985'`, vitest `--maxWorkers=2`):

| Step | Result |
|---|---|
| format:check, lint, typecheck | all exit 0 |
| test:coverage (`--maxWorkers=2`) | exit 0: 105 files, 2243 passed, 1 skipped. Coverage 91.36 % statements, 82.15 % branches, 89.73 % functions, 92.63 % lines |
| build (fresh, `apps/web/dist` deleted first) | exit 0 |
| check:bundle | PASS: **195.86 KB gzip**, 4.14 KB headroom (matches the author; base 191.61 KB at `74d0181`, so +4.25 KB) |
| e2e (full run) | exit 1: 13 failed, 4 skipped, 133 passed (8.8 min). See below |
| audit | exit 0 |

**E2E details.** The full run overlapped my own probe runs and five other worktrees' CI. Of the 13 failures:
- five are `ENOENT` on `test-results/.playwright-artifacts-*` (trace files gone while the context closed);
- seven are iphone-webkit timeouts (heading or URL waits, 30 s or 60 s test timeouts);
- one is `shell.spec.ts:329` in desktop-webkit, with a console-guard error ("Importing a module script failed").

Every failing file was rerun alone with `--workers=1` and `E2E_PORT=4985`:

| Test(s) | Full run | Rerun alone (`--workers=1`) |
|---|---|---|
| `training-logger.spec.ts:171` TR-5, desktop-chromium | failed (artifact `ENOENT` on context close) | passed |
| `training-logger.spec.ts`, all 15 | (passed in the full run, apart from TR-5 above) | **4 failed**, 11 passed: desktop-webkit `:28`, `:268`, `:356` and iphone-webkit `:423`. Each one timed out after 20 s waiting for the heading `Barbell Bench Press` / `Pull-Up`, while the page showed the raw id `fx:Barbell_Bench_Press_-_Medium_Grip` (catalog not loaded yet). See issue 9 |
| the same 4, rerun again | | all passed: desktop-webkit file 5 passed (2.3 min), iphone-webkit `:423` passed (20.1 s). So it is load-dependent flakiness: the tests wait on catalog load time |
| `training-library-gyms.spec.ts` + `training-setrow-reflow.spec.ts` | passed | 13 passed |
| `shell.spec.ts:387`, iphone-webkit (coordinator's item 2) | passed | passed (36.6 s, no 90 s timeout) |
| `shell.spec.ts:411`, palette axe, all 3 projects (item 1) | passed | 3 passed |
| `db-csp:126`, `db-liveupdate:45`, `db-locks:81`, iphone-webkit | failed (Today heading timeout, 60 s test timeout) | 3 passed |
| `shell.spec.ts`, whole file, iphone-webkit (`:4`, `:35`, `:218`, `:253` failed) | 4 failed | 16 passed |
| `shell.spec.ts`, whole file, desktop-webkit (`:80`, `:121`, `:166`, `:253`, `:329` failed) | 5 failed | 16 passed |

The WebKit failures in files B6a doesn't touch (`db-*`, `shell.spec.ts`) were all load or artifact timeouts, and all
passed alone. `:329` is the coordinator's known cancelled-fetch item 2. B6a doesn't make it more likely: B6a adds no
boot-time fetches, and the catalog fetch it relies on already existed. Every E2E test passed when run alone. The only
B6a-specific flakiness is the WebKit logger tests waiting up to 20 s for catalog names (issue 9). Giving those
heading waits the same headroom as boot, or seeding/awaiting the catalog first, would make them robust.

## Issues (most severe first)

### 1. BLOCKER: the iPhone number pad writes a new set record on every keystroke, and drops what you typed on stored rows

- **Where:**
  - `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:895-929`: `onOpenKeypad` puts the `row` object and the
    `commitPatch` / `commitComplete` closures into keypad state once, when the pad opens.
  - `WorkoutLoggerPage.tsx:609-630`: `applyKeypadText` calls `session.commitPatch(...)` on **every keystroke**.
  - `ExerciseSlotCard.tsx:344-347`: `handlePatchRow` merges the patch into the captured `row.values`, which is stale.
  - `ExerciseSlotCard.tsx:300-342`: `persistRow` creates a **new** record whenever `row.stored` is null, which it
    always is for the captured row of a suggested ("planned") set.
  - Next (`WorkoutLoggerPage.tsx:1195-1221`) and "Done & ✓" use the same captured row and closures.
- **Evidence:** Chromium probe with a coarse pointer (`hasTouch`, `isMobile`, `matchMedia('(pointer: coarse)')` true).
  The exercise had a previous completed session of 60×10, 80×8 and 100×5, so the logger suggested three rows.
  - **Probe F, suggested row 1:** I tapped weight, typed `82.5` on the pad, pressed Next, typed `6`, then pressed
    "Done & ✓". IndexedDB then held **7 set records** for that slot, all for one visible row: weight 8, 82, 82.5 (one
    per keystroke), then reps typed into the weight (6), then 60×1, 60×6, and finally 60×10 marked done. So the
    completed set has the old suggested values, not 82.5×6. Screenshot: `.shots/B6a-review/F-keypad-after.png`.
  - **Probe G, stored row 100×5:** I typed 105, pressed Next, typed 6, then pressed Done. The record went to 105×5,
    then to **100×6** (the reps commit merged into the stale `row.values` and reverted the weight), and ended as
    **100×5 done**. Nothing I typed survived.
  - The unit tests (`training-logger.test.tsx:248-468`) pass `vi.fn()` for `onOpenKeypad` and `onDoneAndComplete`, so
    they never exercise the path from the pad to IndexedDB. The E2E specs use a fine pointer, so they never open the pad.
- **Why it matters:** this is how every iPhone user logs a set (TR-3 "keypad", the spec's one-hand gym flow). Records
  also sync to the user's other devices.
- **Fix:**
  1. Keep the typed text as a draft in keypad state. Commit once, on Next, Done or closing the pad (or debounce, if
     live write-through is wanted).
  2. At commit time, look up the row by `rowId` in the current `displayRows` / stored sets. Never use the row object
     captured when the pad opened. Merge the patch into the current values.
  3. When the first commit creates a record for a suggested row, point the open pad at the new set id, so later
     commits update that record instead of creating new ones.
  4. Add an integration test that renders the real logger with a coarse pointer, uses the pad on a suggested row and a
     stored row, and checks the records in fake IndexedDB: count, values and `completedAt`.

### 2. BLOCKER: on desktop, typing a value and then pressing ✓ or Mod+Enter duplicates the set or drops the typed value

- **Where:** `SetRow.tsx:405-411` (Mod+Enter handler) calls `commit()` and then `onToggleComplete(...)` straight away.
  Clicking ✓ while a cell is focused does the same thing through the cell's blur `commit()` (`SetRow.tsx:509`, 564, …)
  followed by the click. Both paths end in `handlePatchRow` and `handleToggleComplete` (`ExerciseSlotCard.tsx:344-361`).
  Both use the same `row` snapshot, and both call `persistRow` before the first write has landed or re-rendered.
- **Evidence (Chromium probes, same seed as issue 1):**
  - **Probe C, suggested row 1:** typed 62.5 in the weight cell, then clicked ✓. Result: **two records, both with
    `order` 1000**: 60×10 done (the stale suggested values) and 62.5×10 not done.
  - **Probe D:** the same with Ctrl+Enter, same result.
  - **Probe E, stored row 100×5:** typed 105, then clicked ✓. Stored result: **100×5 done**. The 105 is lost, and is
    still lost after a reload.
- **Why it matters:** "type the weight, tick the set" is the normal desktop flow, and it is the exact case the spec's
  "1-tap" set is about. Two records sharing one `order` value also break the ordering rule (B6a.md, set order).
- **Fix:** Pass the pending cell values into the complete call (for example `onToggleComplete(completed, pendingPatch)`),
  so a single `persistRow` writes the merged values. Queue writes per row (a promise chain keyed by `rowId`), and look
  up the stored record by id at write time. Add a test for both orders of events (blur then click, and Mod+Enter).

### 3. MAJOR: suggested rows are matched to stored sets by position, so completing or deleting one changes the others

- **Where:** `ExerciseSlotCard.tsx:222-293`: `remainingPlanned = allPlanned.slice(storedNonWarmupCount + dismissedPlannedCount)`.
  `handleDeleteRow` (`ExerciseSlotCard.tsx:381-385`) only increments `dismissedPlannedCount`. New sets always go to the
  end: `insertOrderWithRebalance(sorted, sorted.length)` at line 316.
- **Evidence:**
  - **Probe A:** suggested rows 60, 80 and 100. Ticking row 3 first shows **100, 80, 100**: the suggested 60 is gone
    and 100 appears twice.
  - **Probe B:** deleting suggested row 3 removes **row 1** (rows become 80, 100). Changing row 2 to Warm-up after that
    brings the dismissed row back (100 (W), 80, 100), because warm-ups don't count in `storedNonWarmupCount`.
  - `dismissedPlannedCount` is component state, so dismissed suggestions come back after a reload.
- **Spec:** B6a.md (set order) says a new set gets the midpoint `order` between its neighbours. Here it is always
  appended.
- **Fix:** Give each suggested row a stable index (`planned-<slot>-<i>`). Record which indices are stored (for example
  `plannedIndex` on the set record, or a map kept in the slot) and which are dismissed (persisted with the workout).
  Insert new records at the midpoint between their visible neighbours.

### 4. MAJOR: the URL search parsers are not what the pages read, so hand-edited URLs reach the UI unchecked

- **Where:**
  - `ExercisesPage.tsx:50-66`: `useSearch({ strict: false })` plus a local `readExercisesSearch`, which casts
    `muscle` and `equipment` without checking them and doesn't cap lengths.
  - `HistoryPage.tsx:40-52`: the same pattern.
- **Cause:** TanStack Router builds `match.search` as `{ ...parentSearch, ...strictSearch }`
  (`node_modules/@tanstack/router-core/dist/esm/router.js:683-693`). The root route has no validator, so its search
  is the raw URL search. A key that `parseExercisesSearch` drops is simply omitted from `strictSearch`, so the raw
  value from the parent comes through unchanged. `parseExercisesSearch` and `parseHistorySearch` are correct in
  isolation, and unit-tested that way, but they have no effect on what the pages read.
- **Evidence:** URL probe (`.shots/B6a-review/url.probe.ts`, screenshots `url-*.png`):
  - `/train/exercises?q=<300 × x>` and `/train/history?q=<300 × x>` both put **300 characters** in the search field.
    The parser caps at `SEARCH_PARAM_MAX = 200`.
  - `/train/exercises?muscle=foo` shows "Showing 0 of 0", with the muscle select on "Select an option" (an empty
    list with no error). `muscle=chest` works.
  - Nothing threw, and `<script>` renders as text, so this is robustness, not a security problem.
- **Fix:**
  - Either have the validators return every known key explicitly, as `undefined` when invalid (type the fields as
    `?: T | undefined`), so they override the raw parent values;
  - or, simpler and safer, call `parseExercisesSearch(rawSearch)` / `parseHistorySearch(rawSearch)` in the pages
    instead of the local `read*` helpers. Both are plain functions in eager `routes.tsx`, so this is free for the bundle.
  - Add an E2E test that loads hand-edited URLs (an over-long `q`, an unknown `muscle`, `custom=maybe`) and checks
    what the UI shows.

### 5. MINOR: the rest timer starts even when writing the set failed

`ExerciseSlotCard.tsx:349-361`: `persistRow` catches the error and reports it (good: the assertive banner appears and
the input keeps its value). But `handleToggleComplete` then calls `onSetCompleted(...)` regardless, so the rest timer
starts for a set that was not saved. Probe: I made IndexedDB `put` on `sets` throw `QuotaExceededError` and clicked ✓
on set 2. The banner showed "Export data" and "Open diagnostics", the row stayed unchecked, and the rest timer started
(`.shots/B6a-review/write-failure.png`). **Fix:** have `persistRow` return whether it succeeded, and only start the
timer when it did.

### 6. MINOR: the number pad is not locale-aware (it always uses `.` as the decimal separator)

`WorkoutNumberPad.tsx:236-242` always renders `.`, and `WorkoutLoggerPage.tsx:613` parses with
`decimalSeparator: '.'`. In de-DE the pad should show and accept `,`, like the desktop cells do. `SetRow` never gets a
`locale` prop either. Desktop de-DE works: typing `82,5` and `82.5` both store 82.5 and show `82,5` (probe H). The
cells' `inputMode="decimal"` (`SetRow.tsx:493`) is right and keeps the decimal key on the iOS keyboard. **Fix:** derive
the separator from `Intl.NumberFormat(locale).formatToParts(1.1)` and pass it to both the pad and `parseDecimal`.

### 7. MINOR: duration and distance cells still open the OS keyboard on coarse pointers

`SetRow.tsx:583` (duration, `inputMode="text"`) and `SetRow.tsx:634` / `689` (distance, `decimal`) don't open the
docked pad on coarse pointers. The spec only requires the pad for weight, reps and effort, so this is not a spec
violation. But `inputMode="text"` on duration gives the full alphabetic keyboard for an `mm:ss` value. **Fix:** use
`inputMode="numeric"` with an `mm:ss` mask, or open the pad for these cells too.

### 8. MINOR: pound conversion is written out inline

`WorkoutLoggerPage.tsx:730` (`workout.bodyweight.value * 0.45359237`), and the same constant in `incrementKg`. Use the
helpers from `@castiron/core` units, so rounding and the constant stay in one place.

### 9. MINOR: until the catalog loads, the logger shows raw exercise IDs, including to screen readers

- **Where:** `ExerciseSlotCard.tsx:208`: `const displayName = exercise?.name ?? slot.exerciseId;`
- **Evidence:** in the WebKit reruns (see the CI section), the catalog took more than 20 s to load on this loaded
  machine. Meanwhile the slot heading, the region name and every ✓ checkbox's accessible name read
  `fx:Barbell_Bench_Press_-_Medium_Grip`, for example "Complete Set 1, fx:Barbell_Bench_Press_-_Medium_Grip, 100 kg,
  5 reps" (Playwright `error-context.md` snapshots). On a slow phone the first seconds of a workout look like this.
- **Fix:** while `catalogStatus` is loading, show a skeleton for the name. Otherwise fall back to a humanized id:
  strip `fx:` and turn `_` into spaces.

### 10. MINOR: `features/training/index.ts` statically re-exports modules that import `@/db` and zod

`index.ts` re-exports `stats`, `data`, `strength`, `sizeGuards` and `gyms`, which import `@/db` and zod values. That
breaks the letter of the eager-code rule (`_feature-common.md` lines 62-72; "index.ts and everything it imports
statically"). It is harmless in practice: tree-shaking with `sideEffects` removes them. My experiment: a temporary
lazy page that imported `useExerciseStats`, `useActiveWorkout`, `useGyms`, `getSubstitutionLookup`,
`checkWorkoutSize`, `toScoredSets`, `exerciseName` and `MuscleMap` from `@/features/training` added **0 modules and no
zod** to the initial route. **Fix (optional):** move the consumer-facing API into a separate `api.ts` entry, or wrap
those exports in async functions or lazy hooks, so the rule holds without depending on tree-shaking.

### 11. NIT: palette commands that do nothing outside the logger, and one that never does anything

- **Scope:** all four commands in `features/training/index.ts:60-97` (Add exercise `a`, Skip rest timer `r`, Open
  plate calculator `p`, Complete focused set `Mod+Enter`) are registered with scope `/train`. `scopeMatchesPath`
  (`commands.tsx:243-248`) matches every `/train/*` path, so they show up on the hub, history and exercises pages.
  But the only subscriber is `WorkoutLoggerPage.tsx:282-300`, so there they do nothing. This includes "Skip rest
  timer" while the floating rest bar is visible on those pages.
- **Complete focused set:** that subscriber has no `'complete-set'` branch at all, so the palette entry never does
  anything. Mod+Enter only works through `SetRow`'s own keydown handler.
- **Fix:**
  - Scope Add exercise and Open plate calculator to `/train/workout`.
  - Handle `skip-rest` where the rest timer lives (the active-workout slot host), so it works on every page.
  - Either handle `complete-set` in the logger (for the focused slot's first unchecked row), or keep Mod+Enter as a
    shortcut-list entry only.

### 12. NIT: smaller items

- `/train/exercises?q=1234` shows an empty search field: TanStack's default parser turns `1234` into a number, and the
  parser drops it. Accept finite numbers in `optionalString` and convert them with `String()`.
- When you edit a past workout, the "Previous" column can show a later session, because it uses the latest one, not
  the latest one before this workout's date.
- If the rest timer expires while the app is in the background, the banner and tone only appear when you come back.
  That is expected without push (B9). The "Alerts stay on while app is open" copy is honest about it.
- Initial-route fragmentation (info, for the coordinator): see "Bundle" below.

## Missing deliverables

Nothing is missing as a file or export. Every export in B6a.md's table exists in `index.ts`, and every route, host,
test file and E2E spec is present. These spec behaviours are delivered but broken (issues above):

- TR-3 one-tap completion and the pad's "Done & ✓" give the wrong data (issues 1 and 2).
- New sets get midpoint `order` values: not implemented (issue 3).
- The `validateSearch` parsers are written, but don't affect the pages (issue 4).

## Bundle and the eager-code rule

- **Fresh build** (dist deleted): check:bundle **195.86 KB gzip, PASS** (budget 200 KB, base 191.61 KB, +4.25 KB).
- **B6a's modules in the initial route** (sourcemap build): only `features/training/index.ts`, `routes.tsx` (with the
  plain-function parsers), `hosts.tsx` and `logger/commands.ts`. All screens, the logger, the number pad, the rest
  timer UI, the Today card and the settings sections load lazily (through `lazyRouteComponent` / `React.lazy`). The
  import chain is clean: `routes.tsx` imports schema types only, and `hosts.tsx` imports `@/ui/Feedback` by file.
- **zod and `packages/core/src/schema/tables`:** this branch's initial route still holds 35 such modules, but all of
  them come from the base, which doesn't have B4c yet. To check what B4c's guard will see, I merged B6a with B4c in a
  temporary copy (`git merge-tree`: no conflicts) and built it with sourcemaps:
  - **No `node_modules/zod/` and no `packages/core/src/schema/tables/` module** is in any chunk that `index.html`
    loads or modulepreloads.
  - B4c's `check:bundle` **passes at 175.81 KB gzip** (24.19 KB headroom).
  - Compared with B4c alone, B6a adds only `logger/commands.ts` (829 chars), `hosts.tsx` (3306) and `routes.tsx`
    (5069) of source to the initial route. Raw size grows from 502.71 to 519.50 KB.
- **Fragmentation (info, for the coordinator):** after the merge, the initial route goes from 12 chunks (B4c alone) to
  35. B6a's lazy chunks share shell modules (Button, Feedback, Toast, link, `useNavigate`, icons), so rolldown splits
  those into small shared chunks that the entry modulepreloads and that are gzipped one by one. That costs about
  10 KB gzip for about 17 KB of raw growth. It is not B6a's defect, but every new feature will repeat it. Consider
  grouping shell/ui modules into one vendor or shell chunk (`advancedChunks`).

## Seams for later tasks

All present and named as B6a.md says:

| Task | Seams |
|---|---|
| B6b-1 / B6b-2 | `createTrainingRoutes` in `routes.tsx`; `TrainHubSectionDescriptor` in `hub/sections.ts`; `prefillExerciseSlot` in `logger/prefill.ts`; `FinishSummarySheet` with `saveAsRoutine.ts`; `writeChainRef` in `TrainingSettingsSection.tsx` (lines 32, 55, 56). Also exported: `worstCaseWorkoutBytes`, `useGyms`, `prepareGyms`, `writeGyms`, `getSubstitutionLookup`, `GymSwitcher` and `GymEquipmentChecklist`. `features/training/routines/` and `programs/` don't exist, so they are free for B6b. |
| B7b | `toScoredSets`, `ToScoredSetsContext`, `ExerciseInfo`, `MuscleMap` (with heatmap mode) and `ExerciseHistoryPanel` |
| B8 | `useActiveWorkout()` |
| B9 | in-app alerts with the "Alerts stay on while app is open" copy, and `restTimer.ts`, ready for a push complement |

## ui/ candidates

- **ActiveWorkoutBar:** keep it in the feature. It is tied to the training model (active workout, rest timer) and
  fills the shell's floating slot through the contribution API. Only the visual "floating bar" shell could later be
  promoted, if a second feature needs one.
- **MuscleMap:** yes, a good candidate. B7b needs it for heatmaps, and it is presentational (17 muscles, primary and
  secondary, 0–1 intensity, token colours, hatch patterns, text alternative). Promote it to `ui/` (or a shared
  `components/` area) when B7b starts, so B7b doesn't import a training component.
- **WorkoutNumberPad:** yes, but only after issues 1 and 6 are fixed. As `ui/NumberPad`, it should take a draft value
  plus `onCommit`, with a locale-aware decimal key. Nutrition (serving amounts) and Body (weight) could then share it.

## Core proposals

None proposed, and I agree. Decimal parsing, bodyweight, gym fit, substitutions and the strength mapping all reuse
`@castiron/core`. The one candidate is the inline 0.45359237 (issue 8), which should *use* core, not add to it.

## The author's four design deviations

1. **Plain-function `validateSearch` instead of Zod:** agree with the approach. It is what keeps zod out of the
   initial route. But the parsers have no effect on the pages (issue 4). Mirroring `ROUTE_MUSCLES` and
   `ROUTE_EQUIPMENT` is fine while a test keeps them equal to the schema's options (it does).
2. **`Shell.test.tsx` edit (blob `f93b59c`):** the approved scope exception, identical to B5a's and B7a2's. Nothing to add.
3. **`isDisabled` instead of `isPending` on buttons that navigate away or close a modal:** agree. The `isPending`
   live-region node lingering on the next screen is a real axe failure (`role-img-alt`). Busy states still disable a
   second press. Worth a line in `apps/web/src/ui/README.md` (or a fix in the `ui/Button` wrapper), so other features
   don't hit the same thing.
4. **Await `put('sets')` before `startRestTimer()`:** agree with the ordering, and `unlockRestAudio()` is still
   called inside the gesture. But the timer also starts when the put failed (issue 5).

## Palette (coordinator's item 1)

`shell.spec.ts:411` (axe with the Command Palette open) passed in all three projects, both in the full run and alone.
Here the palette list doesn't overflow enough to trigger `scrollable-region-focusable`; B6a adds four `/train`
commands and one quick action.

B6a's palette commands:
- "Start workout" (a quick action), "Skip rest timer" and "Add exercise" are worth having in the palette. Skip rest
  in particular is a real keyboard win on desktop.
- "Open plate calculator" is fine once it is scoped to the logger.
- "Complete focused set" doesn't belong in the palette: it has no handler, and the palette takes focus away from the
  row (issue 11).

## Checked and fine

- **Rest timer:**
  - Stores `endsAt` in `meta.restTimer`, so it survives a reload; the author's E2E checks this
    (`training-logger.spec.ts:156-168`), and my clock fast-forward after a reload reached "Rest complete".
  - ±15 s and Skip work.
  - The timer is cleared on finish, discard and delete, and orphaned timers are cleared too.
  - The live region announces only at the start, at 10 s left and at completion. It doesn't announce every second.
  - Audio is unlocked inside the gesture. Haptics use `navigator.vibrate`, with the iOS switch-checkbox fallback
    behind feature detection.
  - The wake lock is re-acquired on `visibilitychange`.
- **Reload and killed tab:**
  - The active workout and completed sets are in IndexedDB, and the logger restores them.
  - Values typed but not yet committed are lost on a kill. That is acceptable, and blur commits them in the normal flow.
- **Write failures:** an assertive banner with Export data / Open diagnostics, and the input keeps the value (apart
  from issue 5).
- **Undo:** discard and delete have Undo, and warm-ups are written with one `putMany`, so one Undo removes them all.
- **Number entry:** desktop cells use `inputMode="decimal"` for weight and distance and `numeric` for reps, so the iOS
  decimal key stays. de-DE `82,5` and `82.5` both work on desktop (probe H).
- **Gym ergonomics:** on the phone logger the cells and the ✓ target are at least 44 px. The keypad is docked at the
  bottom within thumb reach, and one tap completes a set when you don't change the values. `SetRow` reflow has no
  overflow across 4 widths and font scales from 0.875× to 3× (author's E2E).
- **Screens at 390×844 and 1440×900** (`.shots/B6a-review/{phone,desktop}-*.png`):
  - Pages covered: hub, logger, history (empty and selected), exercises, exercise detail, settings (gyms and
    equipment), and the Today card.
  - **axe is clean on all of them**, with no console errors and no horizontal overflow.
  - They match `docs/design/screens/train.md`'s layout and the dark lavender theme.
- **Not-found states:** `/train/workout/not-a-uuid` and `/train/exercises/fx:Does_Not_Exist` show proper "not found"
  states with a way back.
- **Strength mapping:** dumbbells are doubled, bodyweight load is included, and custom, anchorless and warm-up sets are
  left out.
- **Search:** the typo and alias search is under the 50 ms p95 budget (author's E2E). The `GymEquipmentChecklist` and
  swap sheet fit filter behave as specified (PG-8 tests).
- **E2E hygiene:**
  - All three B6a specs (`training-library-gyms`, `training-logger`, `training-setrow-reflow`) import `test` from
    `./support/test` and run under the console guard.
  - They declare **no `allowedConsoleErrors`**.
  - The 100 ms persistence check is strict on Chromium. It allows 500 ms on WebKit, with the reason given (WinCairo
    fsync).
- **Spec scope:** besides `apps/web/src/features/training/**`, the only files changed are:
  - the three E2E specs and `docs/notes/B6a.md`;
  - the approved `Shell.test.tsx` blob;
  - one coverage line in `vitest.config.ts` (`features/training/**` at 80 % lines), which `_feature-common.md:122`
    allows.

## Unverified

- **Real iPhone** (all **unverified**):
  - Safari keyboard behaviour and the docked pad on a real device.
  - The rest timer with the screen locked or the app in the background; tone and haptics (switch-checkbox Taptic)
    after an audio unlock.
  - The wake lock lasting past Auto-Lock, and Dynamic Type scaling.
  - IndexedDB commit latency (the 100 ms goal).
- **Killed tab:** mid-workout behaviour was checked with reloads only, not with a real process kill.
- **Two devices:** syncing the active workout across two devices (B4b isn't in the base).
- **Rest timer probe:** my own probe's `getByRole('timer')` selector found nothing, so for restore after reload I rely
  on the author's E2E plus the "Rest complete" status I saw.

## Re-review 1

Reviewed `b9b6f0d..8e453e6` on `Kav1n/b6a-training`: the fix commits fd4c9dc, cfcb46a, 1a0218b, b4a900c and ea17889,
the note 8e453e6, and the two integration merges 176734f and 7909502 (each compared against its first parent).
The coordinator's fix brief (`docs/notes/server-handoff/b6a-fix-round.txt` on the integration branch) is the yardstick
for items 3, 7, 10 and 12.

VERDICT: FIX NEEDED

One major issue remains. On the iPhone pad, tapping fast after **Next** writes the wrong numbers into a completed set.
Two minor issues from the item 3 design are also left: a deleted Add-set row comes back, and the Previous column
shifts after a dismissal. All 12 original items are fixed or fixed in substance, and every check passes.

### Item by item

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | Pad writes a record per keystroke, drops typed values on stored rows | FIXED (see new issue 1) | `WorkoutLoggerPage.tsx:716-760` commits only on Next, Done and close. Rows are keyed by slot and order, `ExerciseSlotCard.tsx:985` (ea17889), so a planned row that becomes stored doesn't remount. **Probe F** (coarse pointer, suggested row): 0 records while typing; 1 record after Next (order 1000, 82.5×10, not done); after Done & ✓ still 1 record, 82.5×6, done. Same after a reload. **Probe G** (stored 100×5): 105×5 after Next, 105×6 done after Done & ✓, same after a reload. |
| 2 | Desktop type then ✓ or Mod+Enter duplicates or drops | FIXED | **C**: type 62.5 then ✓ gives 1 record, order 1000, 62.5×10, done; same after a reload. **D** (Ctrl+Enter): the same. **E** (stored row): 105×5 done. **E2**: Ctrl+Enter in row 3 while row 2 is unchecked completes only row 3 (order 3000). Ticking two rows fast gives 2 records (1000, 2000), both done. Typing in row 1, then ticking row 2, leaves row 1 at 65×10 not done and row 2 done. A pad sequence with 30 ms gaps stored 85×6 done. |
| 3 | Suggested rows matched to stored sets by position | FIXED (gaps: new issues 2, 3, 5, 6) | Reserved orders (`order.ts`, `ORDER_STEP` 1000 per suggested row) plus a per-slot dismissed list (`dismissedOrders.ts`). **A**: tick row 3 first; rows stay 60, 80, 100 ✓ (stored at 3000), also after a reload. **B**: delete suggested row 3 (dismissed `[3000]`), then mark row 2 as a warm-up; it is stored at 2000 as `warmup`, and row 3 stays dismissed after a reload. Warm-ups before any stored set: orders 600-900, then 200-500 on a second run, then working row 1 at 1000. All orders were unique and no suggestion vanished. Add set after a dismissal: new row at 4000. Delete stored 1000, then Undo: the record is restored and the dismissal cleared. Finish, discard, delete and remove-exercise clear the dismissed state, and their Undo restores it (`actions.ts:118, 144-154, 181-192, 254-267`; read, plus the unit test at `training-core.test.ts:1131`, not probed). |
| 4 | URL parsers not what the pages read | FIXED (leftover: new issue 4) | `routes.tsx:92-112` returns every owned key. `ExercisesPage.tsx:44-50` and `HistoryPage.tsx:38` call the same parsers. Probe: `q` of 300 characters shows 200 on both pages. `muscle=foo&equipment=bar` shows "All muscles" and "All equipment". `custom=maybe` is dropped. `q=1234` shows 1234 on both pages, `q=true` shows "true". `/train/history?selected=nonexistent` renders the list normally. |
| 5 | Rest timer starts after a failed put | FIXED | `ExerciseSlotCard.tsx:467-470` calls `onSetCompleted` only when `res.ok`. Probe (the `sets` put throws QuotaExceededError): `meta.restTimer` stays null, 0 set records, the checkbox stays unchecked, and the "Could not save your change" toast offers Export data and Open diagnostics. |
| 6 | Pad not locale-aware | FIXED | `WorkoutNumberPad.tsx:20, 85` uses `getDecimalSeparator(locale)`. Probe (de-DE context, coarse pointer): the key is labelled "Decimal comma" and shows ","; the step keys read "−2,5" and "+2,5". Typing 8, 2, comma, 5 then Done & ✓ stores 82.5 (kg); the cell shows "82,5". |
| 7 | Duration and distance open the OS keyboard | FIXED (per the brief: masked numeric duration) | `SetRow.tsx:104-138` (`applyDurationMask`), `:680-699`. Probe (plank, desktop): typing 1, 3, 0, 0 shows 1, 13, then 13:00, and stores 780 s. Typed "1:30" is kept and stores 90. A filled "2:05" is kept. Mid-string edit (caret after the 1 in 1:30, type 2) gives "12:30" with the caret at 2, and stores 750. `inputmode=numeric` appears only on reps and the masked duration inputs. Distance keeps `inputMode="decimal"` (OS decimal keyboard), which the brief accepts. |
| 8 | Inline pound conversion | FIXED | No `0.4535` or `2.2046` left in `features/training`. It uses `kgToLb`, `lbToKg`, `roundKg` and `roundLb` from `@castiron/core/units`. |
| 9 | Raw exercise IDs before the catalog loads | FIXED | `ExerciseSlotCard.tsx:258-261`: skeleton plus a neutral "Exercise N" while loading, `humanizeExerciseId` after. Both training specs wait with `waitForCatalogReady`. The fix-round tests render the real components against fake IDB. |
| 10 | `index.ts` statically re-exports `@/db` and zod modules | FIXED (the brief asked for no change; verified) | The eager modules `index.ts` (1.83 KB), `routes.tsx` (2.76 KB), `hosts.tsx` (3.10 KB) and `logger/commands.ts` (0.30 KB) import only types from `@castiron/core/schema`. Actions, search and gymWrite load through dynamic `import()`. `check:bundle` enforces no zod and no `schema/tables` module in the initial route, and passes. |
| 11 | Palette commands that do nothing | FIXED (leftover: new issue 7) | `index.ts:65, 83, 92` scope Add exercise, Open plate calculator and Complete focused set to `/train/workout`; Skip rest is global (`:74`) and handled in `ActiveWorkoutSlot.tsx:31-40`. `complete-set` is handled at `WorkoutLoggerPage.tsx:365-368`. Probe: the logger palette lists all four; history and /today list only Skip rest. Skip rest from the palette on /train/history clears the timer the rest bar shows, and `r` clears it on /today and on the logger. |
| 12 | Smaller items | FIXED | `q=1234` (item 4 probe). Previous uses `getLastSessionSets(exerciseId, workoutId, beforeStartedAt)` (`ExerciseSlotCard.tsx:240-254`). The background timer is unchanged, as the brief decided (B9). |

### New issues (most severe first)

#### 1. MAJOR: tapping fast after Next on the pad writes the wrong numbers

- **Where:** `WorkoutLoggerPage.tsx:1335-1401` (`onNextField`).
- **What happens:** Next awaits `commitKeypadSession` (and, for a clean stored row, `getRecord`) before it switches
  the pad to the reps field. Until that resolves, the pad is still on the weight field. Digits, Backspace and Done &
  ✓ tapped in that window apply to the weight. When the commit resolves, the field switch overwrites the text.
- **Probe:** real separate taps on a 390×844 coarse-pointer page: Backspace×3, 8, 5, **Next**, Backspace×2, 6,
  **Done & ✓**, with gaps of 0, 1, 5 and 15 ms between taps.
  - Suggested row (60×10): every gap stored **6×10, done**. The intended set is 85×6.
  - Stored row (100×5): gaps of 0-5 ms stored **6×5, done**. A gap of 15 ms stored **85×56, done**.
- **Why it's realistic:** on iphone-webkit the Next-to-reps switch took 148, 26 and 85 ms in three runs. A lifter
  typing reps right after Next is well within that.
- **Fix:**
  - Switch the field synchronously in `onNextField`. Compute the next field's text from
    `slotControllersRef.current.get(slotKey)?.getRow(rowId, rowOrder)?.values`, merged with the session's pending
    patch. Call `setKeypad({ ...prev, field: next, rawText, dirty: false })` at once.
  - Then run `commitKeypadSession(currentSession)` in the background. When `res.setId` arrives, set `rowId` only if
    `prev.rowOrder === currentSession.rowOrder`. `enqueueRowWrite` already serializes writes per order and falls back
    to lookup by order, so a later Done & ✓ for the same row queues behind the first commit.
  - Add a fix-round test with a deferred `put('sets')`: tap Next, type reps and tap Done & ✓ before the put
    resolves; expect one record with the typed weight and reps, done.

#### 2. MINOR: deleting a stored Add-set row brings its suggested row back

- **Where:** `ExerciseSlotCard.tsx:577-600` (the stored branch of `handleDeleteRow`).
- **Probe:** Add set (order 4000), tick it, delete it. The row reappears as a suggested row (100×5). After a reload
  it is gone, because `extraPlanned` is component state.
- **Fix:** in the stored branch, when `!wasReserved`, call
  `setExtraPlanned((prev) => prev.filter((e) => e.order !== removedOrder))`, and on Undo restore the record only
  (the stored row then shows again). Add a test: add set, tick, delete; expect no row at that order.

#### 3. MINOR: the Previous column shifts after a dismissal

- **Where:** `ExerciseSlotCard.tsx:980`. `matchPreviousSet(lastSessionSets, kind, row.kindIndex)` uses the visible
  position.
- **Probe:** last session 60×10, 80×8, 100×5. Delete suggested row 1. The row suggesting 80×8 now shows Previous
  60×10, and the row suggesting 100×5 shows 80×8.
- **Fix:** for a row on a reserved order, pass the reserved index (`row.order / ORDER_STEP - 1`, counted within its
  kind) instead of `kindIndex`. Keep `kindIndex` for rows outside the reserved range. Add a test that deletes
  suggested row 1 and checks the Previous text of the remaining rows.

#### 4. NIT: `?custom=1` and `?fits=1` are dropped

- **Where:** `routes.tsx:75-79` (`optionalBool`).
- **What happens:** TanStack's default search parser turns `1` into the number 1, so the `'1'` and `'0'` string
  branches never match a real URL. The unit test passes the string `'1'`, so it doesn't catch this. Probe:
  `?custom=1` is dropped from the URL; `?custom="1"` and `?custom=true` keep it.
- **Fix:** also accept `value === 1` and `value === 0`, and add the number case to the test at
  `training-core.test.ts:987`.

#### 5. NIT: the dismissed-orders write is not atomic, and its meta key is untyped

- **Where:** `dismissedOrders.ts:33-61`.
- **What happens:** `dismissPlannedOrder` reads the map, then writes it, through raw `getDb().meta`. Two quick
  dismissals in different slots can interleave and lose one. `training.dismissedOrders.<workoutId>` is not in
  `MetaValues` or ARCHITECTURE §5.1. Keys for workouts deleted on another device are never cleaned up.
- **Fix:** wrap the read-modify-write in `getDb().transaction('rw', getDb().meta, ...)`. Follow-up for db/ (outside
  B6a's scope): add a typed key to `MetaValues` and ARCHITECTURE §5.1, and sweep orphan keys in housekeeping.

#### 6. NIT: duplicate React keys if two stored sets share an order

- **Where:** `ExerciseSlotCard.tsx:985` (the row key is the slot key plus the order).
- **What happens:** two devices that each tap Add set offline both write order 4000. After sync, two rows get the
  same key, React warns and may reuse one row's state for the other.
- **Fix:** append the stored id when an order repeats within the slot (for example, key the second and later rows
  as `${slot.key}:${order}:${row.stored.id}`). The first row keeps the order-only key, so ea17889's no-remount
  behaviour stays.

#### 7. NIT: commands with nothing to do give no feedback

- **Where:** `ActiveWorkoutSlot.tsx:31-40` and `WorkoutLoggerPage.tsx:346-364`.
- **What happens:** Skip rest timer (palette or `r`) with no timer running, and Open plate calculator (`p`) on an
  exercise that isn't barbell or plate-loaded, do nothing silently. Probe: `r` on /today with no timer shows no
  toast.
- **Fix:** show a neutral toast ("No rest timer running", "Plates are for barbell and plate-loaded exercises").

### Checks (HEAD 8e453e6)

| Check | Result |
|---|---|
| `npm run format:check` | PASS |
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm run test:scripts` | PASS (8 tests, 5 suites) |
| `npm audit --audit-level=high` | exit 0. 4 moderate advisories (glob and minimatch through workbox-build and vite-plugin-pwa, build-time only, already there) |
| `vitest --coverage --maxWorkers=2` | 132 files, 2578 passed, 3 skipped (platform skips in server `backup.test.ts` and `dev-secrets.test.ts`). Every threshold passes. Overall 91.45 statements, 82.94 branches, 92.75 lines. |
| Training coverage | 83.23 % lines, 68.33 % branches. Lowest: `WorkoutLoggerPage.tsx` 75.31 / 58.43, `ExerciseSlotCard.tsx` 78.22 / 66.4, `dismissedOrders.ts` 83.33 / 69.04, `order.ts` 89.02 / 64.93. |
| Build (after `rm -rf apps/web/dist`) | PASS |
| `npm run check:bundle` | **TOTAL 183.28 KB gzip**, "PASS: Within 200 KB gzip budget (16.72 KB headroom)". This matches the author's figure. B6a modules in the initial route: `hosts.tsx` 3.10 KB, `routes.tsx` 2.76 KB, `index.ts` 1.83 KB, `logger/commands.ts` 0.30 KB (rendered sizes from `chunk-modules.json`). None imports a value from zod, `schema/tables` or `@/db`. |
| E2E: `training-*`, `shell`, `smoke` (3 projects, `--workers=2`, through `heavy.sh`) | 111 tests: **107 passed, 2 skipped, 2 failed**. desktop-chromium 37 of 37. iphone-webkit 35 passed, 1 skipped (the TR-1 p95 timing test, skipped in WebKit by design), 1 failed. desktop-webkit the same. Every `training-*` test passed in all three projects. |
| E2E failures | Both are in `shell.spec.ts`, which B6a doesn't touch (it only arrives through the integration merges). **iphone-webkit** `shell.spec.ts:133` (palette focus return): failed in the full run, then passed alone with `--workers=1`. That counts as machine load (K24). **desktop-webkit** `shell.spec.ts:92` (Keyboard Shortcuts focus return): failed in the full run at line 124, failed again alone at line 124, then passed 2 of 3 with `--repeat-each=3`. The failing repeat broke at line 119, where the test itself calls `addBtn.focus()` and WebKit didn't report it focused. Load average was 33-35 on 8 cores during these runs. This is intermittent WebKit focus timing under load, not a B6a regression, but it isn't a timeout either. The coordinator's merge-gate E2E should recheck it; if it repeats at low load, K24 should list the shell focus tests. |

### Merges and scope

- **176734f** (bf6a391) and **7909502** (cb8df77): every file keeps both sides. The one conflict, `Shell.test.tsx`
  in 7909502, resolves to integration's blob `ee6454d`, the approved state. Nothing was lost.
- `vitest.config.ts` keeps every threshold line. `git merge-tree --write-tree` against integration `ecef149` shows
  only the expected `vitest.config.ts` conflict (both sides add a threshold line).
- B6a's own commits touch only `features/training`, `e2e/training-*` and `docs/notes/B6a.md`. Nothing in ui/,
  app/, lib/, db/, core schema, ESLint config or package.json.

### Screenshots

`.shots/B6a/workout-logger-pad-390.png`, `workout-logger-1440.png`, `exercises-390.png`, `exercises-1440.png` and
`.shots/B6a-rr/de-pad.png` (all gitignored). They match `docs/design/screens/train.md`:
- the pad docks at the bottom without the OS keyboard;
- stored values are bright and suggestions are dimmed;
- the desktop logger has the inspector with PRs, the last session and the muscle map;
- the exercise library has search, muscle and equipment selects, and the Fits and Custom toggles.

One small thing, not counted as an issue: on the desktop logger route with no rest timer, the floating bar repeats
"Active Bench · 10:01" under the inspector, next to the same information in the header.

### Method

The probes run under the gitignored `.shots/B6a-rr/`: a Playwright config per project and the specs `items12`,
`race`, `latency`, `item3`, `misc`, `misc2` and `shots`. They seed IndexedDB, drive the UI with real clicks and key
presses, and read the `sets` and `meta` stores directly (values, order, `completedAt`), before and after a reload.
Coarse pointer means a 390×844 touch context. One unrealistic sequence (every tap in one JS task) lost a typed
weight through a stale closure. It is not reported, because real taps are separate tasks.

## Re-review 2

Reviewed B6a's own changes since the coordinator's merge 2fc94e0 (`git diff 2fc94e0..HEAD`): 4521362 (fixes for all
7 issues), 260ea76 (tests) and be8e148 (the note), at HEAD be8e148. Brief:
`docs/notes/server-handoff/server/b6a-fix-round2.txt` on integration. The author's "Fix round 2" section in
`docs/notes/B6a.md` was checked against the code.

**VERDICT: PASS** (the line at the top of this note now shows this latest verdict; the first review and re-review 1 were FIX NEEDED)

All 7 issues from re-review 1 are FIXED. The re-review 1 probes and the first-round probes pass against the new code
in desktop-chromium and iphone-webkit. New findings: 0 blocker, 0 major, 1 minor, 1 nit. The minor (new issue 1) is a
narrow side effect of the issue 2 fix: it needs an Undo inside the toast window after a set was re-added. It loses no
data and renders safely. The coordinator can have it fixed in a short follow-up or before the merge.

### The 7 issues

| # | Issue | Status | Evidence |
|---|---|---|---|
| 1 | major: pad Next then fast taps loses or mixes values | **FIXED** | `WorkoutLoggerPage.tsx:1347-1401` (`onNextField`): it builds `pendingPatch` and `accumulatedPatch` (the session's `optimisticValues`, `:125`, plus the pending patch), merges them with the row's live values, calls `setKeypad` synchronously, then commits in the background with `forcePatch`. It promotes `rowId` only if slotKey and rowOrder still match; the plate apply at `:1319-1343` uses the same guard. `getRecord` is gone. `enqueueRowWrite` (`ExerciseSlotCard.tsx:396-465`) serializes writes per order. Probe `rr2.spec.ts`, coarse 390×844 Chromium and iphone-webkit, real taps (weight 85, Next, reps 6, Done & ✓) on a suggested row and on a stored row, with no lock and with `sets` locked for 1.5 s: every run stored exactly 1 record, order 1000, **85×6 done**, also after a reload. The pad showed reps right after Next. The old race probe (gaps 0, 1, 5, 15 ms): 85×6 done everywhere. Next ×3 wrap under lock: 85 shown again, 85×6 stored. Retype after the wrap: 80×6. Two rows in quick succession under lock: 1000 85×6 and 2000 90×4, both done, also after a reload. Desktop Ctrl+Enter under lock: 62.5×10 done. Old items12 F/G: 82.5×6 and 105×6. Tests: the two deferred-put tests in 260ea76. |
| 2 | minor: deleting an Add-set row leaves a suggestion at that order | **FIXED** | `ExerciseSlotCard.tsx:602-610`: when the order wasn't reserved, delete drops it from `extraPlanned`. Undo restores the record only (`:616-621`). Probe: Add set, tick (4000), delete: no row at 4000. Undo: the stored 4000 row is back, ticked. The same after a reload. See new issue 1 for a side effect. |
| 3 | minor: Previous shifts after a dismissal | **FIXED** | `ExerciseSlotCard.tsx:288-299` (`reservedPrevIndexByOrder`) and `:1006-1010`. Probe: last session 60×10, 80×8, 100×5; dismiss suggested row 1: the rows show 80×8 and 100×5, also after a reload. Rows marked as warm-ups and generated warm-ups show "—". Rows outside the reserved range still have a gap: new issue 2. |
| 4 | nit: `optionalBool` ignores `1` and `0` | **FIXED** | `routes.tsx:75-79`, test in `training-core.test.ts` (about line 1047). Probe: `?custom=1` gives `custom=true` and "Custom only" pressed; `custom=0` gives false; `fits=1` and `fits=0` the same. |
| 5 | nit: dismissal read-modify-write races | **FIXED** | `dismissedOrders.ts:51-130`: all five helpers run in `db.transaction('rw', db.meta, …)`. No caller in `actions.ts` (118, 144, 181, 254) is inside another transaction. Probe: two dismissals in different slots while `meta` was locked: both survived (`{slotAct:[2000], slotPlank:[1000]}`), also after a reload. The typed meta key, ARCHITECTURE §5.1 and the orphan sweep stay db/ follow-ups, as the brief ruled. `setDismissedOrdersMap` (Undo of discard and delete) is still a blind overwrite; acceptable under that ruling. |
| 6 | nit: duplicate orders share a React key | **FIXED** | `ExerciseSlotCard.tsx:369-387` (`rowKey`), `key={row.rowKey}` at `:1013`. Probe: two seeded stored sets at order 4000 both render (90×8 and 95×6). The ea17889 no-remount still holds: type a weight in planned row 1, Tab to reps, the same DOM node keeps focus (a marker set on it survives) and typing works. A production build emits no key warnings; the dev-mode unit test covers the warning but doesn't assert the no-remount. |
| 7 | nit: commands with nothing to do give no feedback | **FIXED** | `ActiveWorkoutSlot.tsx:33-45` (it also clears an expired timer) and `WorkoutLoggerPage.tsx:364-369`. Probes: `r` on /today, the palette's "Skip rest timer" on /today and `r` on the logger with no timer show "No rest timer running"; `p` on Plank shows "Plates are for barbell and plate-loaded exercises". All are in `[role=status]` (polite, `ui/Toast.tsx:370`); `[role=alert]` stays empty. `p` on Bench still opens the plate calculator. Palette scopes are unchanged (old misc probe). |

**Regression check of the first-round items:** the old item3 probes pass. Ticking row 3 stores 3000. Dismissing 3000
and then storing warm-up row 2 gives 2000, and that survives a reload. Add set after the dismissal stores 4000.
Warm-ups get unique orders (600-900, then 200-500). Deleting stored 1000 and then pressing Undo restores the record
and clears the dismissal. The old misc items behave as in re-review 1:
- a failed put shows an error toast and starts no rest timer;
- de-DE uses the decimal comma, and 82,5 is stored;
- the duration mask gives 780, 90 and 750.

The one-JS-task "Fast" sequence still gives 60×106. That is the stale-closure case already excluded in re-review 1,
because real taps are separate tasks.

### New issues

1. **MINOR: Undo can put a deleted set on the same order as a re-added set.** This is a side effect of the issue 2
   fix.
   - **Where:** `ExerciseSlotCard.tsx:602-621` (delete and Undo) with `handleAddSet` `:629-655`. `nextAppendOrder`
     looks only at displayRows, basePlannedEntries and extraPlanned.
   - **Probe:** Add set, tick (stored at 4000), delete, Add set again, tick, then Undo while the toast is open. The
     result is **two live records at order 4000**, and both show after a reload (rows 4 and 5). Before fix round 2 the
     deleted row stayed as a suggestion, so the second Add set went to 5000.
   - **Impact:** no data loss, and the issue 6 keys keep the rendering safe. But the unique-orders guarantee from
     first-round item 3 breaks, and the tie is decided by id.
   - **Fix:** add `retiredOrdersRef = useRef(new Set<number>())`. In the `!wasReserved` delete branch, add
     `removedOrder` to it. In `handleAddSet`, pass `...retiredOrdersRef.current` to `nextAppendOrder` so a deleted
     order is never handed out again while the card is mounted. Another option: in Undo, if a live set in the slot now
     holds `removedOrder`, restore the record at `nextAppendOrder` instead.
   - **Test to add:** add, tick, delete, add, tick, Undo; expect distinct orders, also after a reload.
2. **NIT: Previous on rows outside the reserved range can repeat a reserved row's value.**
   - **Where:** `ExerciseSlotCard.tsx:1007-1010`. Rows outside the reserved range use their visible `kindIndex`, and
     after a dismissal or a kind change that index can equal a reserved row's index.
   - **Probes:** dismiss suggested row 1, then Add set: the Add-set row (4000) shows Previous "100×5", the same as row
     3000. Without the dismissal it shows "—". Add set, then mark row 2 as a warm-up: the 4000 row shows "100×5"
     again.
   - **Fix:** for a row outside the reserved range, use as its index the number of reserved entries of that kind plus
     its position among the non-reserved rows of that kind. The Add-set row then gets index 3, which shows "—" when
     the last session had 3 sets.
   - **Test to add:** a Previous test for an Add-set row after a dismissal.

### Observations (not counted)

- **Reloading right after a delete can lose the dismissal.** This is not new and fix round 2 doesn't touch that code
  path. In the old item3 U probe, a reload straight after deleting a stored set removed the set but lost the dismissal,
  so the 60×10 suggestion came back. With a 700 ms wait (probe U2) the dismissal persists. The cause is that
  `remove('sets')` and `dismissPlannedOrder` are separate transactions. Doing both in one Dexie transaction over
  `sets` and `meta` would close the gap; this belongs with the db/ follow-ups.
- **Row highlight after Next can blink:** after Next on a suggested row, `keypad.rowId` stays `planned-…` until the
  background commit resolves. The highlight (`activeKeypadTarget?.rowId === row.rowId`, `:1027`) can blink for a
  moment. Cosmetic.
- **Desktop floating bar:** still repeats the header's information on the desktop logger route, as noted in re-review
  1. It is not worse.

### Checks

The full CI was skipped by the coordinator's ruling (2026-12-07 22:55). The author's final gate on 260ea76 ran on
the same app code (format, lint, typecheck, coverage with 3,131 passed and 93.77 % lines, test:scripts, build,
check:bundle, audit, the desktop-chromium E2E for training, and the 3 training specs in both WebKit projects). The
coordinator runs the full CI on the merged result. These checks ran outside the queue:

| Check | Result |
|---|---|
| `npm run format:check` | PASS |
| `npm run lint:changed` | PASS |
| `npm run typecheck` | PASS |
| `npx vitest run apps/web/src/features/training` | 4 files, 60 passed |
| Build (after `rm -rf apps/web/dist`) | PASS |
| `npm run check:bundle` | **TOTAL 189.48 KB gzip**, "PASS: Within 200 KB gzip budget (10.52 KB headroom)". That is +0.01 KB over 2fc94e0 (189.47 KB), from the `optionalBool` change. The eager modules import only types from `@castiron/core/schema` (`index.ts:11`, `routes.tsx:14`). `hosts.tsx` and `logger/commands.ts` import neither zod nor `@/db`. |
| E2E `training-logger.spec.ts`, desktop-chromium | 5 passed |
| E2E `training-library-gyms.spec.ts`, desktop-chromium | 5 passed |
| E2E `training-setrow-reflow.spec.ts`, desktop-chromium | 1 passed |
| E2E `training-logger.spec.ts` (the pad spec), iphone-webkit, `nice -n 10` | 5 passed |
| Training coverage | Not rerun; the author's note gives it: `ExerciseSlotCard.tsx` 82.88 / 68.82, `WorkoutLoggerPage.tsx` 76.38 / 60.61, `ActiveWorkoutSlot.tsx` 94.73, `routes.tsx` 100 (lines / branches). |

### Merges, scope and public API

- `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` against integration e162bc5: exit 0, tree
  `4842262619c5…`, no conflict.
- Files changed since 2fc94e0: `ActiveWorkoutSlot.tsx`, `ExerciseSlotCard.tsx`, `WorkoutLoggerPage.tsx`,
  `dismissedOrders.ts`, `routes.tsx`, the two training test files and `docs/notes/B6a.md`. All are inside
  `features/training` or the author's note. There are no E2E spec changes and nothing in ui/, app/, lib/, db/, core
  schema, ESLint config or package.json.
- **Public API:** `features/training/index.ts` isn't in the diff. Its exports and the hub sections are unchanged, so
  B8, B6b-1 and B7b, which build on 2fc94e0, aren't affected.

### Screenshots

No new screenshots. Fix round 2 changes only logic, and the pad and logger look the same. The screenshots from the
first review (`.shots/B6a/workout-logger-pad-390.png` and the others) still apply.

### Method

The probes are in the gitignored `.shots/B6a-rr2/`:
- the new spec `probes/rr2.spec.ts`;
- copies of the earlier `items12`, `race`, `item3`, `misc` and `misc2` specs, with `helpers.ts` extended with
  `extraSets` and `plankOnly` seed options;
- the configs `pw.config.ts` (desktop-chromium) and `pw-webkit.config.ts` (iphone-webkit);
- the logs `rr2.log`, `rr2-toasts.log`, `regress.log`, `u2.log` and `e2e.log`.

To slow IndexedDB down, a second IDB connection holds a readwrite transaction on `sets` (or `meta`) for 1.5 s while
the UI is driven with real taps. The probes then read the stores directly before and after a reload. Coarse pointer
means a 390×844 touch context.
