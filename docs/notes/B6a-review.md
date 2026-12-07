VERDICT: FIX NEEDED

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
