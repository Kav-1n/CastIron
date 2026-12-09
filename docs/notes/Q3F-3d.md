# Q3F-3d — Train hub, History and exercise library fixes from the Q3-3 audit

Branch `Kav1n/q3f-3d-hub` from `d288f5b` (Q3F-3b tip) plus K68 (`0e3a93e`). The merge `e338b67` is the base for every
break-and-revert tally. Audit: `git show 4417fec:docs/qa/Q3-3.md`.

## Outcome

| Item | Sev | State | Proof |
|---|---|---|---|
| Q3-3-14 History has no filters; rows have no PR count or volume (History and the hub's Recent) | P2 | fixed | RTL (fails on base 2/2 History, 1/1 hub), unit tests of the summary maths, E2E |
| K68 History and the hub kept a live `listAll('sets')` | — | fixed | perf probe before/after (table below) |
| Q3-3-6 the hub repeats Resume and the bar covers its last row (hub part) | P2 | fixed | RTL (fails on base), captures |
| Q3-3-17 the custom exercise editor keeps its pre-restyle look | P2 | fixed | RTL 5 tests (fail on base 5/5), E2E custom create |
| Q3-3-18 the exercise detail repeats its title | P3 | fixed | RTL (MovementGlyph integration), captures |
| Q3-3-26 hub tiles wrap at 1440; routine names a size smaller | P3 | fixed | captures |
| Q3-3-27 add-exercise sheet order, list headings, plural chips, pill position | P3 | fixed | RTL 3 tests (fail on base 3/3), captures |
| Not-found h1: `/train/programs/<unknown>` had no h1 | — | fixed | RTL (fails on base) |

Left: the workout not-found (`"Workout not found"`, `WorkoutLoggerPage.tsx:484`) also has no h1, but that file belongs to
Q3F-3a. See "Open issues".

## Commits

1. `46a2f5b` fix(training): History and hub rows show sets, volume and PRs; History Program and Month filters; one Resume on the hub (Q3-3-14, K68, Q3-3-6)
2. `4506cbd` fix(training): custom exercise editor chips, sticky actions and a preview pane (Q3-3-17)
3. `ef1ba5c` fix(training): add-exercise sheet order, list headings and singular equipment pills (Q3-3-27)
4. `d31633f` fix(training): exercise hero, routine names and the program not-found h1 (Q3-3-18, Q3-3-26)
5. `ae22561` fix(training): workout summaries recompute when the exercise catalog loads during a visit (Q3-3-14)
6. `5859dae` fix(training): the Train hub keeps room for the workout bar under its last row (Q3-3-6)
7. `b3b642b` merge of `origin/Kav1n/q3f-3b-routines` (`aa46777`, the Q3F-3b fix round with M-1 commit `5160cc6`), on
   the coordinator's instruction, for the TR-6 Routine detail overflow (see "Checks"). It merged with no conflicts.
8. this note

## Per item

### Q3-3-14 (P2) — History filters, and the PR count and volume on each row

- **New derived cache `history/workoutSummaries.ts`** (`workoutSummaries` key, ARCHITECTURE §6). It holds one summary per
  completed workout: working sets, volume and the PR count. It uses the finish sheet's own rules, so the numbers match it:
  - working sets: completed, non-warm-up, not deleted;
  - volume: `computeSessionTotals` (CH-1; `null` when no set has weight);
  - PRs: `workoutPrs(current, previous)`.
  - It works in one pass in time order, keeping each exercise's best so far. Every stat `workoutPrs` compares is a
    running maximum, so this gives the same answer as comparing each workout with its whole past. Workouts that start
    at the same moment count as each other's past, as the finish sheet's `startedAt <=` does.
  - `workoutSummaries.test.ts` checks this on a seeded 60-workout history against `workoutPrs` and
    `computeSessionTotals` called directly.
- **`history/WorkoutRowStats.tsx`** shows a row as `48 min · 18 sets · 12,450 kg · 1 PR`, in the user's mass unit. The
  PR count uses `text-success-text`. Both History and the hub's Recent list use it.
- **History filters** (`HistoryPage.tsx`, `routes.tsx` search params `program` and `month`):
  - two Selects, Program (All programs, each program, No program) and Month (All months, then each month with
    workouts, newest first);
  - a match count and a Clear filters button;
  - an invalid `month` param is ignored.
  - The audit asked for chips. I used Selects because two years of history makes 24+ month chips, and the exercise
    library already filters with Selects.
- **Copy:** "working sets" becomes "sets", the spec's wording (`train.md` Route 3).
  - `e2e/journeys/data-portability.spec.ts` changed to match ("4 working sets" → "4 sets").
  - `training-core.test.ts` changed to match.
- **Catalog follow-up (`ae22561`):** the perf probe showed one workout at 21,515 kg on the hub and 24,718 kg in History.
  - Cause: a first hub visit computed the summaries before the exercise catalog had loaded. A bodyweight exercise the
    app doesn't know yet counts only its added load.
  - Before the fix, `revalidateOnWrite: false` kept that value for the rest of the visit.
  - Fix: `useWorkoutSummaries` now recomputes once when the catalog release changes during the visit, the same way it
    already recomputes when a workout on screen has no summary.
  - New test `history/useWorkoutSummaries.test.tsx`: 1/1 fails on the parent commit, 1/1 passes with the fix.
  - After the fix, the perf run shows 24,718 kg on both screens.
- **Tests:** `hub-history-q3f3d.test.tsx`:
  - History rows (sets, volume, PR in the success colour);
  - filters through the URL, the count and Clear;
  - the hub's Recent rows.

### K68 — no `listAll('sets')` in History or the hub's Recent

Both screens read the summaries through `useDerived(..., { revalidateOnWrite: false })`:

- the cache is computed at most once per visit;
- a write elsewhere, such as a synced set, no longer re-reads all sets;
- a workout on screen with no summary yet (one that synced in) triggers one recompute;
- History's preview pane reads its sets through the `workoutId` index.

Measured with a temporary Playwright probe that patches `IDBObjectStore.getAll`/`openCursor`. It used the heavy profile
(20,064 sets, 418 workouts) on desktop-chromium against the production build. Load averages are those of the shared
server at the time.

| Run | Base (`e338b67`) | After |
|---|---|---|
| /train first visit: row / stats visible | 2665 / 4361 ms (load 46.7) | 2202 / 4415 ms (load 45.5) |
| /train first visit: sets reads | getAll 8 / 20,400 rows; cursor 1 / 20,064 | getAll 9 / 40,464 rows; cursor 1 / 4,758 (one extra full read: the recompute after the catalog loads) |
| /train second visit: row / stats | 2474 / 3946 ms (load 47.1) | 1907 / 2128 ms (load 46.0) |
| /train second visit: sets reads | getAll 8 / 20,400 | getAll 7 / 336; cursor 1 / 20,064 |
| /train, 10 set writes from a second tab | **getAll 10 / 200,640 rows** | **no sets reads** |
| /train/history first visit: row / stats | 3359 / 3423 ms (load 35.0) | 3693 / 3783 ms (load 47.9) |
| /train/history first visit: sets reads | getAll 1 / 20,064; cursor 1 / 20,064 | getAll 2 / 20,112 |
| /train/history second visit: row / stats | 2438 / 2462 ms (load 34.2) | 2409 / 2553 ms (load 49.9) |
| /train/history second visit: sets reads | getAll 1 / 20,064 | getAll 1 / 48 rows |
| /train/history, 10 set writes from a second tab | **getAll 10 / 200,640 rows** | **no sets reads** |

The timings move with the server load (35 to 50), so the read counts are the reliable measure. A run before the catalog
fix, at loads 25 to 28, showed History's first visit at 1085 / 1110 ms. The other `getAll` calls on `/train` come from
hub sections outside this task (deload, strength, program cards); see "Open issues".

### Q3-3-6 (P2, hub part) — one way back into the workout, and room for the bar

- The hub's active-workout card no longer has a Resume button. Its text now reads "Open it from the workout bar to pick
  up where you left off". The card keeps the status and the GymSwitcher. The floating workout bar is the one way back,
  on every page.
- `sections.ts` still carries `ctx.onResume`, now unused by the default card. I left it because a custom section could
  use it.
- `5859dae`:
  - `main` reserves only the tab bar (`Shell.tsx:565`), so while a workout ran the bar covered the last Recent row.
  - The hub now adds `calc(var(--workout-bar-h) + 1rem)` of bottom padding while a workout is active.
  - At 390 the content now ends about 35 px above the bar. On desktop the bar sits bottom-right (`lg:bottom-6`), and the
    padding clears it there too.
- `e2e/journeys/account-sync.spec.ts` used to click the hub's Resume button. It now clicks the bar's first button in
  the region "Active workout and rest timer".
- Tests: the hub test asserts that there is no "Resume workout" button, that the padding is present while a workout
  runs and absent otherwise, and that the bar opens the workout. 2/2 fail on the base. With only the padding reverted,
  the same 2 tests fail.

### Q3-3-17 (P2) — the custom exercise editor

- No inner card title; the page header names the page.
- Primary and Secondary muscles are chip groups (`role="group"` labelled by an h3 with a "· N selected" count; each
  chip is the kit's `ToggleButton`, so `aria-pressed`). A muscle is in one group
  at most: picking it in one group removes it from the other.
- Create and Cancel sit in a sticky action bar at the bottom of the form, with Create last (on the right). Validation is
  unchanged; the error banner scrolls into view, guarded for jsdom.
- From 1024 px a live preview pane shows the movement glyph and the muscle map, using the chosen pattern, equipment and
  muscles. Below 1024 px the preview isn't mounted, so phones never load the MuscleMap chunk. When the editor is used
  for an edit inside the 760 px detail column, the preview stacks under the form.
- `ExerciseDetailPage.tsx` gives the new-exercise route a 1120 px column, so the preview has room. The detail stays at
  760 px.
- The editor has its own small `useWideLayout` media hook. ADR-0002 lint bans importing other features' internals; a
  shared hook belongs in `lib/` (follow-up).
- Tests: `exercises/CustomExerciseEditor.test.tsx`, 5 tests. `training-ui.test.tsx` now clicks the muscle chip instead
  of the old checkbox.

### Q3-3-18 (P3) — the exercise detail repeats its title

The hero keeps the glyph disc, the badges and "Also known as"; the name stays in the page header only
(`ExerciseDetailView.tsx`). `MovementGlyph.integration.test.tsx` now waits for the "Custom" badge and asserts the
hero no longer repeats the name as a heading.

### Q3-3-26 (P3) — hub details

- **Quick tiles:** a row of four from 640 px, back to 2×2 from 1024 px, and four again from 1792 px.
  - At 1440 the hub's left column is about 564 px wide, so four tiles of at least 12rem cannot fit.
  - 2×2 keeps "142 available" on one line.
  - The audit suggested `grid-cols-4` with `min-w-[12rem]`, which would overflow that column.
- **Routine names** in My Routines use `--text-base` semibold, the same as the workout names in Recent
  (`TrainHubProgramSections.tsx`).

### Q3-3-27 (P3) — the add-exercise sheet and the library

- **Add-exercise sheet** (`AddExerciseSheet.tsx`):
  - Search comes first, then the gym and filter chips.
  - The results are grouped under h3 headings: "Recent" and "A–Z" when there is no query, "Best matches" while
    searching. Each list is `aria-labelledby` its heading.
  - The equipment pill sits on the meta line with the muscles, so a long name never pushes it under the name.
  - In replace mode, the swap suggestions stay below search and filters.
- **Equipment labels:** `copy.ts` `EQUIPMENT_LABELS` is now an explicit singular map ("Machine", "Dumbbell"). Gym
  inventories keep the plural `GYM_EQUIPMENT_LABELS` ("Dumbbells" as a thing you own).
- **Library** (`ExercisesPage.tsx`): rows show the pills on the meta line under the name, the same as the sheet.
- Tests: `logger/AddExerciseSheet.test.tsx`, 3 tests.

### Not-found h1

- `/train/programs/<unknown>` now renders `PageHeader` ("Program", back link to Programs) above the empty state, the
  same as the routine and exercise pages already do.
- `e2e/visual/train.visual.ts:30` still says "Program not found, which has no h1". That note is now outdated; it is
  visual support, so I didn't edit it.

## Break-and-revert tallies

Each src file was set back to `e338b67`, the tests run with Vitest at 2 workers, then restored with `git checkout HEAD`.
After each restore `git diff` was clean. Log: `scratch/tally-results.log` in my brain folder.

| Label | Reverted | Result reverted | Result fixed | Load |
|---|---|---|---|---|
| Q3-3-14 History | `history/HistoryPage.tsx` | 2 failed / 3 passed (both History tests fail) | 5/5 | 36.9 |
| Q3-3-14 / Q3-3-6 hub | `hub/TrainHubPage.tsx` | 2 failed / 3 passed (hub Recent and single Resume fail) | 5/5 | 38.0 |
| Q3-3-17 | `exercises/CustomExerciseEditor.tsx` | 5 failed / 5 | 5/5 | 36.8 |
| Q3-3-27 | `logger/AddExerciseSheet.tsx`, `copy.ts` | 3 failed / 3 | 3/3 | 37.0 |
| Not-found h1 | `programs/ProgramDetailPage.tsx` | 1 failed / 5 (only the not-found test) | 5/5 | 38.0 |
| Catalog recompute | `history/workoutSummaries.ts` at `d31633f` | 1 failed / 1 | 1/1 | 34.1 |
| Hub bar room | `hub/TrainHubPage.tsx` at `ae22561` | 2 failed / 5 | 5/5 | 48.6 |

All fixed together: 7 files, 36/36 passed (hub-history 5, CustomExerciseEditor 5, AddExerciseSheet 3, history folder 23),
load 44.7.

## Checks

Load averages are the 1-minute figure when each run started. The server was shared and busy (heavy.sh slots taken by
long runs), so I ran single spec files directly under `nice -n 10` with `--workers=1`, against one production build.

| Check | Build | Result | Load |
|---|---|---|---|
| `npm run typecheck` | `b3b642b` | pass, 0 errors | 52.2 |
| `LINT_BASE=d288f5b npm run lint:changed` (39 files) | `b3b642b` | pass | 50.6 |
| `npx prettier --check` (changed files and this note) | `b3b642b` | pass | 53.0 |
| `npm run check:bundle` | `b3b642b` | PASS, 185.77 KB gzip (14.23 KB headroom) | 50.4 |
| Vitest, the 7 changed areas together | tally run, before `ae22561` | 36/36 | 44.7 |
| E2E `training-library-gyms` desktop-chromium | before `5859dae` | 6 passed | 47.6 |
| E2E `training-library-gyms` iphone-webkit | `b3b642b` | 5 passed, 1 skipped (the Chromium-only perf budget) | 51.3 |
| E2E `training-repeat-times` desktop-chromium | before `5859dae` | 4 passed | 50.0 |
| E2E `training-programs` desktop-chromium | before `5859dae` | 7 passed | 56.7 |
| E2E `training-routines` desktop-chromium | `b3b642b` | 6 passed | 43.6 |
| E2E `journeys/data-portability` desktop-chromium | before `5859dae` | 1 passed | 62.3 |
| E2E `journeys/account-sync` desktop-chromium | `b3b642b` | 1 passed | 51.7 |
| E2E `journeys/training-session` desktop-chromium | `b3b642b` | 2 passed | 46.9 |
| E2E `ui-refresh-training` desktop-chromium | before `5859dae` | 26 passed, 1 failed: TR-6 | 49.4 |
| E2E `ui-refresh-training` TR-6 only | `5859dae` | failed: Routine detail, 320 px, 200% text | 60.3 |
| E2E `ui-refresh-training` TR-6 only | `b3b642b` | failed: Program detail, 320 px, 200% text, 137 px | 56.5 |
| Visual captures, 4 runs per profile (see "Captures") | `5859dae`, `b3b642b` | all passed | 50.7 to 63.1 |

**TR-6 (`[TR-6] every training route reflows at 320 and 390 px with 200% text`) fails, but the cause is outside
this task.**

- **First failure:** Routine detail overflowed by 9 px. A probe copy of the test reported the widest box as
  `SPAN.whitespace-nowrap "6–10 reps"` (127 px) in `RoutineEditorView.tsx:999`, from Q3F-3b commit `a7f63a5`.
- **Fix:** on the coordinator's instruction I merged the Q3F-3b fix round `origin/Kav1n/q3f-3b-routines` (`aa46777`,
  M-1 commit `5160cc6`) as `b3b642b` and rebuilt. Routine detail then passed.
- **Next failure:** the test then failed at Program detail (`/train/programs/<seeded id>`, 320 px, 200% text), with
  `page` 137 and `boxes` 137. The widest box was `SPAN.text-[length:var(--text-xs)] text-success-text "6–20 target"`
  (176 px wide) inside `SPAN.ml-auto grid min-w-0 grid-cols-[56px_4.5rem_5.5rem]` in
  `routines/VolumePreviewPanel.tsx`. Q3F-3b commit `63a2c63` last changed it; Q3F-3d doesn't touch it.
- **Reported:** I sent the route, size and overflow to the coordinator (reply to `msg_4983b2898042`). As instructed, I
  left it unfixed here.

Routes later in the TR-6 list ran only after this point, so this run didn't check them.

## Captures

Before and after pairs share a file name: `.shots/Q3F-3d/before/<name>` comes from the Q3 audit run (`58b48a3`), and
`.shots/Q3F-3d/after/<name>` from this branch. The visual harness ran single tests with `--workers=1`.
`train.visual.ts` used grep `(train|train-history|train-exercises|train-exercises-id) seeded`,
`train-exercises-new empty` and `train-programs-id empty`. `train-states.visual.ts` used grep
`workout bar over the Train hub|active logger, rest timer`. Every run passed on iphone-webkit and desktop-chromium.
The workout-bar, editor, sheet and not-found captures come from the `5859dae` build; the seeded route captures come from
the `b3b642b` build. For desktop shots I use `.first.png` where one exists, because a full-page capture can remount
media-query components (a known harness artifact).

| Item | Files (`<name>`) | What to see |
|---|---|---|
| Q3-3-6 | `train__workout-bar-bottom-dark__390.png`, `train__workout-bar-bottom-dark__1440.png` | Fully scrolled, the last Recent row (Lower B · Fri, Nov 27) now ends above the bar. Before, the bar covered it. |
| Q3-3-6 | `train__workout-bar-dark__390.png`, `train__workout-bar-dark__1440.png` | The hub card has no Resume button, so the bar's Resume is the only one. |
| Q3-3-6 (unchanged) | `train-history__workout-bar-bottom-dark__390.png` / `_1440`, `train-exercises__workout-bar-bottom-dark__390.png` | History and Exercises still leave room for the bar. |
| Q3-3-14 | `train-history__loaded-dark__390.first.png`, `train-history__loaded-dark__1440.first.png` | Program and Month filters under the search field. Each row reads `1 h 4 min · 14 sets · 7,896 kg · 5 PRs`, with the PR count in the success colour. |
| Q3-3-14, Q3-3-26 | `train__loaded-dark__390.first.png`, `train__loaded-dark__1440.png` | Recent rows show the same volume and PRs as History. At 1440 the tiles read `142 available` / `48 workouts` on one line, and the routine names match the size of the workout names. |
| Q3-3-17 | `train-exercises-new__empty-dark__390.png`, `train-exercises-new__empty-dark__1440.first.png` | One title only (the page header). Muscle chips replace the two checkbox grids; the action bar is sticky; the 1440 shot has the preview pane. The 390 full-page shot has the sticky bar and the tab bar mid-page, which is how full-page capture draws fixed and sticky elements. |
| Q3-3-18 | `train-exercises-id__loaded-dark__390.first.png`, `train-exercises-id__loaded-dark__1440.first.png` | The hero shows the movement glyph and "Also known as" without a second title. |
| Q3-3-27 | `train-workout-active__sheet-add-exercise-dark__390.png` / `_1440`, `train-exercises__loaded-dark__390.first.png` | Search comes first, with "Fits Gym" below it. The list has a "Recent" heading, and the equipment pills are singular (`BARBELL`, `MACHINE`). |
| Not-found h1 | `train-programs-id__empty-dark__390.png`, `train-programs-id__empty-dark__1440.png` | `/train/programs/<unknown>` keeps its page header h1. |

## Decisions

- **Selects, not chips, for the History filters:** 24+ months don't fit as chips, and the library already uses Selects.
- **`revalidateOnWrite: false` for the summaries (K68):** an edit to an older workout during a visit shows on the next
  visit. A workout on screen with no summary, or a catalog release change, recomputes at once.
- **"working sets" → "sets"** (spec wording).
- **Hub tiles 2×2 at 1024 to 1791 px**, because the left column can't hold four tiles of 12rem.
- **Q3-3-6:** the hub card drops Resume instead of the bar hiding on `/train`. The bar is the way back on every page,
  so the hub stays consistent with them.
- **Editor preview:** shown from 1024 px only, and not mounted below that.
- **The editor's sticky action bar** can sit under the workout bar when a workout is active. Both are reachable, and the
  page scrolls.
- **Singular `EQUIPMENT_LABELS`** for exercises; gym inventories stay plural.

## Open issues and follow-ups

- **Workout not-found has no h1** (`WorkoutLoggerPage.tsx:484`, Q3F-3a's file). The fix is the same pattern as the
  program page: keep a `PageHeader`.
- **`e2e/visual/train.visual.ts:30` note is outdated** (programs now have an h1 when not found).
- **Other hub sections still read all sets on `/train`:** 7 to 9 `getAll` calls of about 20,000 rows on each visit
  (deload, strength, program cards). They are out of scope here; a K68-style derived cache for them is the follow-up.
- **A shared `useMediaQuery`/`useWideLayout` hook in `lib/`**, to replace the editor's local hook and similar copies.
- **`ctx.onResume` in `hub/sections.ts`** is now unused by the default sections.
- **`e2e/journeys/account-sync.spec.ts`** was changed (bar button instead of hub Resume). It passes 1/1 on
  desktop-chromium at `b3b642b`.
- **TR-6 Program detail overflow** (137 px at 320 px with 200% text, `VolumePreviewPanel.tsx`, from Q3F-3b `63a2c63`).
  Reported to the coordinator for the Q3F-3b fix author. The full CI stays red on TR-6 until that is fixed.
- **Not run here:** the full `npm run ci` and the full E2E suite (left for the pre-merge gate in the queue), and
  WebKit runs of the other training specs.
