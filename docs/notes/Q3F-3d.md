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

## Fix round (after the gemini-4-neon review, FAIL 0 blocking / 1 major / 4 minor / 3 nits)

Base: `03a4dee`. Review: `git show origin/Kav1n/q3f-3d-review:docs/notes/Q3F-3d-review.md` (`831a2da`). Commits:

1. `4d4a1cb` fix(training): hub tiles fit at every width, Resume workout leads the active card, bar room from 1024 px (Q3-3-26, Q3-3-6)
2. `5222f25` fix(training): custom exercise actions never sit under the workout bar; every invalid submit shows the error (Q3-3-17)
3. `cd8bd2d` fix(training): History live match count, focus after Clear filters, URL filter labels, PRs after delete and Undo (Q3-3-14)
4. `536466a` test(e2e): hub tiles, hub and editor clearance of the workout bar; account-sync picks the bar's Resume by exact name
5. this section

| Review item | State | Proof |
|---|---|---|
| M-1 hub tiles squeezed at 640 and 1920 (Q3-3-26) | fixed | E2E `training-hub-layout.spec.ts` (2 tests fail on base, pass now), captures |
| m-3 hub active card is a dead end (Q3-3-6) | fixed | RTL (fails on base), captures |
| Room for the bar (hub) | from 1024 px only | RTL class check, E2E 1440 last-row test, batch check below |
| m-1 editor Create under the bar (Q3-3-17) | fixed, phones and desktop | E2E (3 tests fail on base on desktop-chromium, 2 on iphone-webkit), RTL (fails on base), captures |
| m-2 History status region, focus, URL labels | fixed | RTL 2 new tests + 1 changed (fail on base) |
| m-4 PR counts after delete and Undo | fixed | RTL (fails on base, also with only the two refresh calls removed) |
| n-2 account-sync button by name | fixed | E2E account-sync 1/1 |
| n-3 every invalid submit shows the banner | fixed | RTL (fails on base) |
| n-1 finish sheet / share card copy | follow-up (Q3F-3a's files) | — |
| "Back to History" keeps the filters | left for batch 16 (`WorkoutLoggerPage.tsx`, Q3F-3a) | — |

### Per item

**M-1, quick tiles (`TrainHubPage.tsx`).** The review's `md:grid-cols-4 lg:grid-cols-2` was not enough: my new E2E
test also failed on the base at 320 px (Exercises and History wrapped "142 available" / "48 workouts" at 100% text) and
at 200% text on 320 and 390 px (every tile's meta on two lines, clipped). So the tiles no longer follow the window at all:

- the grid sits in a `@container` and picks its columns from its own width in rem: one column below 18rem, two from
  18rem, four from 44rem (each tile then has about 11rem). Rem-based container queries follow the text size, so 200%
  text drops to fewer columns by itself, and the shell's 1440 px cap no longer matters;
- inside a tile the label and meta sit beside the icon while they have 6rem (`flex-[1_1_6rem]` in a wrapping row);
  otherwise they move under the icon instead of breaking.
- Result at 100% text: 320 and 390 px two columns, 640 px 2×2 (38rem is under the 44rem switch), 768 px four in a row (46rem), 1024 to 1920 px two columns (the
  hub's left column is about 36rem). Every label and meta are one line at 320, 390, 640, 768, 1024, 1440 and 1920
  (E2E measures line boxes with a Range). At 200% text on 320 and 390 the tiles go to one column; nothing clips,
  overlaps or splits a word (E2E checks scroll vs client size, rect overlap, and that every word is on one line).

**m-3, Resume workout.** The hub's active card leads with a primary, large "Resume workout" button (`ctx.onResume`),
before the gym switcher, so it is the card's first control and comes before the library tiles in the Tab order. "Open
it from the workout bar…" is gone; the card says "N exercises added." under the button. The floating bar is unchanged
(whether it hides on `/train` is NAV-1, batch 16). The hub test now asserts the button, its position, that it opens the
workout, and that the bar still opens it too.

**Room for the bar (hub).** The hub's own padding is now `lg:pb-[calc(var(--workout-bar-h)+1rem)]`: from 1024 px the bar
floats bottom-right and `main` keeps only `lg:pb-8`; on phones Q3F-1's `--floating-room` reserves the bar. See the batch
check for the phone result.

**m-1, editor actions (`CustomExerciseEditor.tsx`).**

- Phones, workout active: the action bar is not sticky (`lg:sticky` only); it ends the form. No phone room was added in
  the editor; Q3F-1's room clears it at full scroll (batch check below). With no workout the bar stays sticky as
  before.
- Desktop: my E2E test showed the review missed one case: at 1440 the sticky bar's Create was under the bottom-right
  workout bar (32 px covered) on the base. While a workout runs the bar keeps `lg:sticky` but adds
  `lg:pr-[calc(380px+2.25rem)]` (the floating bar is 380 px wide, 24 px in, plus a 12 px gap), so Cancel and Create
  sit left of the bar at every width from 1024 px. The 380 px matches `Shell.tsx`'s `lg:w-[380px]`; if that width
  becomes a token, this should use it (follow-up).
- SC 2.4.11: on phones while a workout runs there is no sticky bar to cover a focused field; with no workout and on
  desktop the behaviour is the one from the first round (the page scrolls focused fields into view above it). Not
  measured field by field here.
- n-3: a counter (`errorSeq`) goes up on every failed submit, so the banner scrolls into view on each one, also when the
  message is the same.

**m-2, History (`HistoryPage.tsx`, `copy.ts`).**

- One `<p role="status" class="sr-only">` right under the page header holds the match count ("1 workout", "0 workouts"
  when nothing matches, empty without filters). It sits outside the list on purpose: the list used to remount whenever
  the preview pane came or went (a search with no match), which would replace a live region inside it. The visible
  count next to Clear filters is now `aria-hidden` so it isn't read twice.
- The split layout now stays while there is any workout, with an empty inspector when nothing matches, so the list and
  the search field never remount. Before, typing a search with no match remounted the field and dropped focus mid-word
  (the new test types "zz" and keeps focus).
- Clear filters (both buttons) puts focus on the Search workouts input.
- A month or program from the URL that the lists don't offer gets an option with a real label: the formatted month
  (`?month=2025-01` shows "January 2025", placed in date order), the program's name when it exists but has no
  workouts, "No program", or "Unknown program" (new `HISTORY_COPY.unknownProgram`). The selects show when a filter is
  set even if the lists would otherwise be empty. Never "Select an option".
- "Back to History" keeping the filters needs `WorkoutLoggerPage.tsx` (Q3F-3a): left for batch 16.

**m-4, PRs after a delete.** New `refreshWorkoutSummaries()` in `workoutSummaries.ts` calls `getDerived` (a fresh
cache comes back as is). History calls it after `deleteWorkoutAndSets` and again after Undo, so the other rows' PR
counts change at once (the test deletes an October 120 kg bench: Leg Day and Upper A each get their PR back; Undo
takes them away again).

**n-2.** `account-sync.spec.ts` clicks the bar's `getByRole('button', { name: 'Resume', exact: true })`. The bar's
rest-timer mode has no Resume button, but rest timers live in the device's `meta` table and don't sync, so device B
shows Resume.

### Break-and-revert tallies

Unit tests (Vitest, 2 workers): each source file set back to `03a4dee` with the new tests kept, then restored from a
copy; `git diff` matched the fix afterwards. Script and log: `scratch/tally.sh`, `scratch/tally-fix.log` in my brain
folder.

| Reverted | Result reverted | Result fixed | Load |
|---|---|---|---|
| `hub/TrainHubPage.tsx` | 1 failed / 8 (Q3-3-6 Resume test) | 8/8 | 33.7 |
| `exercises/CustomExerciseEditor.tsx` | 2 failed / 7 (m-1, n-3) | 7/7 | 34.3 |
| `history/HistoryPage.tsx` | 4 failed / 8 (two m-2 tests, m-4, and the filter test's visible-count check) | 8/8 | 36.7 |
| only the two `refreshWorkoutSummaries()` calls | 1 failed / 8 (m-4) | 8/8 | 37.4 |

All fixed: 15/15 (load 40.7).

E2E `e2e/training-hub-layout.spec.ts`, base `03a4dee` build vs fix build:

| Project | Base | Fix | Load |
|---|---|---|---|
| desktop-chromium | 5 failed / 6: tiles 100% (320 px), tiles 200% (320 px), editor 1440 (32 px covered), editor 390 100% (top), editor 390 200% (top, 50 px); the hub 1440 last-row test passed | 6 passed | 25 to 31 / 33.8 |
| iphone-webkit | 4 failed / 4 run (tiles 100% at 320, tiles 200% at 320, editor 390 100% 44 px, editor 390 200% 50 px); 2 desktop-only tests skipped | 4 passed, 2 skipped | 28.4 / 34.2 |

### Checks (branch tip `536466a`)

| Check | Result | Load |
|---|---|---|
| `npx prettier --check` (9 changed files) | pass | 35.8 |
| `npm run typecheck` | **not a valid pass**: the exit code was `tail`'s; it failed (TS2769), see Fix round 2 | 35.8 |
| `LINT_BASE=e338b67… npm run lint:changed` (33 files) | pass | 40.6 |
| Vitest touched tests (hub-history-q3f3d, CustomExerciseEditor) | 15/15 | 40.7 |
| Vitest `src/features/training` (from `apps/web`) | 341/343; `share.test.ts` and `b6b2-integration.test.tsx` fail there by design (run from the root, below); `ActiveWorkoutBar.test.tsx` "Rest complete banner … auto-dismiss" failed once under load and passed 2/2 alone (5/5 each); not a file I touch | 46.1 |
| Vitest `b6b2-integration.test.tsx`, `share.test.ts` from the repo root | 22/22 | 41.6 |
| `npm run build` | pass | 33.5 |
| `npm run check:bundle` | PASS, 185.78 KB gzip (+0.01 KB vs 185.77), 14.22 KB headroom | 46.6 |
| E2E `training-library-gyms` desktop-chromium | 6 passed | 43.9 |
| E2E `journeys/account-sync` desktop-chromium | 1 passed | 46.1 |
| E2E `journeys/training-session` desktop-chromium | 2 passed | 43.7 |
| E2E `training-hub-layout` desktop-chromium / iphone-webkit | 6 passed / 4 passed, 2 skipped | 33.8 / 34.2 |

Playwright ran one spec file per run under `nice -n 10 --workers=1` on one production build; no full CI, no full E2E.

### Batch check (throwaway `tmp/q3f3d-b15`, local only, never pushed)

`536466a` + `origin/Kav1n/q3f-1-shell` (tip was `3d17c4b`, not the `7dd43dd` in the brief) + `origin/Kav1n/q3f-3b-routines`
(`f76b772`): both merges clean, no conflicts.

| Check (on the batch build) | Result | Load |
|---|---|---|
| `npm run build` | pass | 38.4 |
| `ui-refresh-training.spec.ts -g "TR-6"` desktop-chromium | 14 passed | 35.9 |
| `ui-refresh-training.spec.ts -g "TR-6"` iphone-webkit | 11 passed, 3 skipped | 49.4 |
| `training-hub-layout` iphone-webkit (full-scroll branch on: `--floating-room` present) | 4 passed, 2 skipped: the hub's last Recent row and Create exercise end above the bar (gap ≥ 0) at 100% and 200% text | 43.3 |
| `training-hub-layout` desktop-chromium | 6 passed | 46.1 |
| After the VM restart (16 vCPUs; the local throwaway branch was kept, tips unchanged): rebuild | pass | 4.9 |
| b15 captures at 390, active workout, 100% and 200% text, light and dark (`@b15`, `@phone-editor`) | 2 passed; `b15/clearance.txt` below | 5.1 / 19.2 |

So phones do not need the hub's own room (item 3 holds: `lg:` only).

Measured at full scroll on iPhone 390 (CSS px, same in light and dark; the bar's top is at 718 px at 100% and 702 px
at 200%; `--floating-room` 62 px and 78 px):

| Page, text | Content end above the bar | Made of |
|---|---|---|
| `/train` 100% | last Recent row 49 px; Recent card 36 px | hub page padding `p-3` 12 px + shell 24 px |
| `/train` 200% | last Recent row 73 px; Recent card 48 px | hub page padding 24 px (rem) + shell 24 px |
| `/train/exercises/new` 100% | Create exercise 52 px | form footer and wrapper padding 28 px + shell 24 px |
| `/train/exercises/new` 200% | Create exercise 80 px | form footer and wrapper padding 56 px (rem) + shell 24 px |

Nothing is covered, but the empty band is above the target of about 16 px. Most of it is not on this branch: with
Q3F-1, phone `main` reserves `tabbar + safe + 32px + --floating-room`, and the bar sits 8 px above the tab bar, so
24 px stays empty below the end of every page while a workout runs. The rest is the pages' ordinary bottom padding,
which also frames them when no workout runs. Suggested for Q3F-1 / batch 15: use about `8px` instead of `32px` when
`--floating-room` is set, which brings the hub card to about 12 px above the bar at 100% text.

One timing detail: on the first visit to the editor in a session, the first scroll to the bottom ran before Q3F-1's
`--floating-room` was set, so Create exercise was 10 px under the bar (light, 100%) until the next scroll; a second
scroll after the room appeared measured 52 px. The room arrives a frame after the page renders; a user who scrolls
after that frame sees the button clear. This is in Q3F-1's measuring code (`Shell.tsx`), not mine, so it is only
listed here.

### Captures (`.shots/Q3F-3d-fix/`)

`before/` from the `03a4dee` build, `after/` from `536466a`, `b15/` from the throwaway batch build; light and dark,
viewport-sized. Taken with a temporary capture file on the Q3-0 harness (not committed).

| Files | What to see |
|---|---|
| `train__loaded-{light,dark}__{640,1440,1920}.png` | Before: four 151 px tiles at 640 (meta wraps) and 140 px at 1920. After: 2×2 at 640 (four in a row only from 768), 2×2 at 1440 and 1920, each meta on one line. |
| `train__active-top-{light,dark}__390.png` | After: "Resume workout" leads the in-progress card; the "Open it from the workout bar" sentence is gone. |
| `train__active-bottom-{light,dark}__390.png` | Branch alone (no Q3F-1): the bar covers the last Recent row at full scroll, as expected without the shell's room; see `b15/`. |
| `train-exercises-new__active-text{100,200}-{mid,bottom}-{light,dark}__390.png` | Before: the sticky action bar rides under the workout bar. After: no sticky bar on phones while a workout runs; the form scrolls under the bar. The full-scroll pair that matters is in `b15/`. |
| `train-history__filtered-…__390.png`, `train-history__unknown-month-…__390.png` | `?month=2026-11` and `?month=2025-01`: before, the unknown month showed "Select an option"; after, "January 2025". |
| `b15/train__active-bottom-text{100,200}-{light,dark}__390.png`, `b15/train-exercises-new__active-bottom-text{100,200}-{light,dark}__390.png`, `b15/clearance.txt` | Batch build at full scroll: the last Recent row and Create exercise end above the bar; gaps as in the table above. (The `text100-light` editor file shows the first-scroll timing case, with Create under the bar; the dark one shows the settled state.) |

### Follow-ups

- **"Back to History" keeps the filters** (`WorkoutLoggerPage.tsx`, Q3F-3a's lines): batch 16.
- **n-1:** the finish sheet and the share card still say "Working sets"; History and the hub say "sets". Q3F-3a's files.
- **NAV-1 (batch 16):** whether the floating bar hides on `/train` now that the card has Resume again.
- **380 px bar width** is written in `Shell.tsx` and now in the editor's desktop padding; a `--floating-w` token would
  keep them together.
- `ctx.onResume` in `hub/sections.ts` is used again (the earlier open issue is closed).

### Paused 2026-12-09 (VM shutdown) and resumed

Paused before the b15 captures and resumed after the restart. The captures and the band measurement are above. The
throwaway branch is deleted, the temporary capture file removed, and `dist/` rebuilt on `Kav1n/q3f-3d-hub`. Load
averages after the restart come from a 16-vCPU VM; earlier ones came from the 8-core server.

## Fix round 2 (2026-12-09)

The gemini-4-neon re-check (`Kav1n/q3f-3d-recheck`, `ed1fd94`) found one blocking item and two nits.

- **B-1:** `npm run typecheck` failed in `@castiron/web` with TS2769 at `hub-history-q3f3d.test.tsx:270`, because
  Testing Library's `getByRole` options have no `exact`. That call is now `{ name: 'Resume workout' }`; a string name
  already matches the whole accessible name. I grepped `exact:` in every test this task added or changed. The others are
  valid: `queryByText(name, { exact: true })` at line 143 (`ByText` takes `exact`), and the Playwright `getByRole(…, {
  exact: true })` calls in `account-sync.spec.ts` and `training-hub-layout.spec.ts`.
- **Why the fix round reported a pass:** I ran `npm run typecheck 2>&1 | tail -5; echo $?` without `pipefail`. So `$?`
  was `tail`'s exit code (0), and the last five lines came from a later workspace, not the `@castiron/web` error. I meant
  to rerun it and never did. The fix-round table row is corrected above. From now on, typecheck runs with its output in
  a file and its own exit code read.
- **n-1:** the note said 640 px shows four tiles in a row. At 640 px the container is about 38rem, under the 44rem
  switch, so it is 2×2; four in a row starts at 768 px (46rem). Both lines are corrected (Q3F-1's tile result list and
  the captures table).
- **n-2** (a `--floating-w` token for the 380 px bar width) stays a follow-up.

| Check (from the repo root unless noted, after the last test edit) | Result | Load |
|---|---|---|
| `npm run typecheck` (output to a file, real exit code) | exit 0: server, web (app, node, sw), core, data, root, `e2e/tsconfig.json` | 37.5 |
| `npx prettier --check` on the test file and this note | pass | 40.9 |
| `npx vitest run --maxWorkers=2 src/features/training/hub-history-q3f3d.test.tsx` (from `apps/web`) | 8/8 | 41.3 |
| Break: the Resume workout `<Button>` removed from `TrainHubPage.tsx` | 1 failed / 8 (`[Q3-3-6] the hub card leads with Resume workout…`) | 37.7 |
| Restored | 8/8; `git diff` showed only the two edits (test line, note lines) | 37.1 |
