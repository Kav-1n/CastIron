# Q3F-3b — routines, programs and Start-flow fixes from the Q3-3 audit

Branch `Kav1n/q3f-3b-routines` from `c34b9f5` (Q3 audit base; app code = `40e5c47`). Audit: `git show 4417fec:docs/qa/Q3-3.md`.
Added during the task by the coordinator: **Q3-1-10** from the shell audit (`git show c21c65c:docs/qa/Q3-1.md`).

## Outcome

| Item | Sev | State | Proof |
|---|---|---|---|
| Q3-3-1 reps steppers unreadable | P1 | fixed | E2E geometry at 390, 320 and 390 + 200% text |
| Q3-3-7 every routine says Resume | P2 | fixed | E2E and RTL (b6b1) |
| Q3-3-8 routine editor order, preview pane, compact set rows, slot name | P2 | fixed | E2E (boxes, row height, keyboard, axe) and RTL |
| Q3-3-16 program start date is raw text | P2 | fixed | E2E on desktop-chromium and iphone-webkit |
| Q3-3-11 readiness prompt shows nothing while its chunk loads | P2 | fixed | Vitest (fake timers, held and failing chunk) |
| Q3-1-10 NumberField unit runs under + | P2 | fixed | E2E geometry at 390 and 320 |
| Q3-3-19 disabled reorder arrows look enabled | P3 | fixed | captures |
| Q3-3-20 program volume bars misaligned | P3 | fixed | captures |
| Q3-3-31 preview toggle on an empty routine; New routine twice; weekday chips | P3 | fixed | captures, RTL |

Nothing in scope is left. Out-of-scope items I saw are listed under "Open issues".

## Commits

1. `63a2c63` fix(training): reps steppers, compact set rows, quiet arrows (Q3-3-1, Q3-3-8, Q3-3-19, Q3-3-20, Q3-3-31)
2. `0e1c045` fix(training): only the routine the workout came from says Resume (Q3-3-7)
3. `e44d9e5` fix(training): the program start date is a native date control (Q3-3-16)
4. `9631e05` fix(training): readiness prompt loading sheet and retry card (Q3-3-11)
5. `00e1cfd` test(e2e): routine editor, Resume and program start date
6. `8159ead` fix(ui): a NumberField unit never runs under the + button (Q3-1-10)
7. `a7f63a5` fix(training): keep each set summary part whole (Q3-3-8)
8. this note

`RoutineEditorView.tsx` shows about 980 changed lines. Most of that is re-indentation: the set rows moved into a list
of disclosure rows. The logic of each field (value, clamping, `handleUpdateSet`) is unchanged.

## Per item

### Q3-3-1 (P1) — Min/Max reps steppers unreadable

- **Cause.** In the base, `RoutineEditorView.tsx:975, 993, 1063` put `ui/NumberField` (two 44 px buttons plus an input
  with a 4 rem minimum) in a `w-24` (96 px) box. The + button covered the input, so the value could not be read.
- **Change.**
  - The planned-set fields no longer sit in fixed boxes. They sit in an auto-fill grid,
    `repeat(auto-fill, minmax(min(100%, 8.5rem), 1fr))`, so each field gets at least 136 px, or the full width when
    the card is narrower.
  - Min reps, Max reps and Duration use a new **opt-in** `size="compact"` on `ui/NumberField`. It keeps the 44 px
    buttons and narrows the input's minimum to 3 rem with 4 px padding.
  - **The default look of NumberField is unchanged.** `size` defaults to `'default'`, with the same classes as
    before.
- **Proof.** E2E `[Q3-3-1]` in `e2e/training-routines.spec.ts` runs at 390 px, 320 px, and 390 px with 200% text. For
  each Min/Max reps field it checks:
  - the input is at least 24 px wide and its text fits;
  - the − and + buttons are 44 px and lie outside the input;
  - the field stays inside its grid cell;
  - the page has no horizontal overflow.
- **Tallies.**
  - Base app code: fails 1/1 (`Min reps at 390 px, 100% text`: + at x 87 overlaps the input, whose right edge is 144).
  - Base `w-24` box restored on the fix: fails 1/1, for the same reason.
  - Fix: passes on every run: desktop-chromium in the `--grep Q3F-3b` run and both whole-file runs, and iphone-webkit
    once.
  - Also tried: compact size off, grid kept. The test still passes, because the grid already gives the field room.
    The compact size is a margin for narrow cards and 200% text, not the main fix.

### Q3-3-7 (P2) — every routine says Resume while any workout runs

- **Change.** New `routines/activeWorkoutGuard.tsx`:
  - `isResumeFor(active, routineId)` is true only when `active.routineId === routineId`;
  - `startLabelFor()` builds the label from it;
  - `useActiveWorkoutStartGuard()` provides the guard.
- **Where it applies.** RoutinesPage cards, the desktop hub routines section (`TrainHubProgramSections`) and the
  routine page (`RoutineDetailPage`). There, the routine the workout came from says **Resume**; every other routine
  says **Start**.
- **Starting another routine.** Tapping Start on another routine while a workout runs opens an alert dialog. It does
  not silently resume the other workout. The copy is in `routines/copy.ts` (`ACTIVE_WORKOUT_GUARD_COPY`):
  - title: "Finish or discard Upper A first";
  - body: "One workout runs at a time. Resume Upper A to finish or discard it, then start Lower B.";
  - actions: **Not now** (focus returns to the Start button) and **Resume Upper A**.

  This keeps the app's one-active-workout rule. The dialog explains the rule instead of hiding it.
- **Proof.**
  - E2E `[Q3-3-7]` checks: the Push card says Resume, the Pull card says Start, the alert dialog, Not now with focus
    returning, and Resume going to the running workout.
  - b6b1 RTL `[PG-1] [PG-7] … Resume when workout active` is rewritten. It checks exactly one Resume, and that the
    duplicate says Start and opens the dialog.
- **Tallies.**
  - Base app code: E2E fails 1/1 (the Pull card has no Start). RTL fails 1/1.
  - Break with `isResumeFor` returning true for any workout (the base rule): E2E fails 1/1.
  - Fix: E2E passes on every run (desktop-chromium and iphone-webkit); RTL passes.

### Q3-3-8 (P2) — routine editor layout

- **Changes.**
  - **Order:** details, exercises, then the preview, in one column on a phone.
  - **Right pane from 1024 px** (design README §2 #9, ia.md 1.3): `RoutineEditorView` takes
    `previewPlacement: 'inline' | 'aside'`. `/train/routines/$id` passes `aside`, which puts the volume preview in
    `SplitPane` main-inspector from `lg`. The page container widens to `lg:max-w-[1320px]` so both panes fit.
  - **One compact row per planned set:**
    - Each row is an `<li>` with a disclosure `<button aria-expanded aria-controls>`. Its accessible name is
      "Set 1, Working · 8–12 reps · RIR 2" (a `sr-only` comma; Chromium computes "Set 1 , …").
    - Tapping the row, or pressing Enter or Space, opens a `role="group"` labelled "Set 1 of Bench Press" with every
      field.
    - Remove set stays a separate 44 px button on the row.
    - Each summary part ("8–12 reps", "RIR 2") is `whitespace-nowrap`, so lines break only between parts.
    - In read-only mode (`ReadOnlyGuard`'s disabled fieldset would disable the disclosure) the rows are always open.
  - **Slot name** gets the full width. Its block is `flex-[1_1_14rem]`, and the actions wrap below it when they don't
    fit beside 14 rem of name.
- **Decision.** The aside pane is only on the routine page. RoutinesPage's desktop editor pane is about 780 px wide,
  too narrow for a third column, so it keeps the inline preview.
- **Proof.** E2E `[Q3-3-8]`:
  - at 1440: the preview lies to the right of both the name field and the slot, and its top is level with the
    exercises;
  - set rows are 60 px or less and collapsed, with the summary in the name;
  - clicking, Enter and Space toggle a row; axe is clean;
  - at 390: details are above the exercises, the preview is below the last set row, and the slot name is at least
    the card width minus 96 px.

  b6b1 RTL opens the rows before reading RPE and Distance.
- **Tallies.**
  - Base app code: fails 1/1 (preview x 469 is left of the slot's right edge, 658).
  - Break with `previewPlacement="inline"` on the routine page: fails 1/1.
  - Fix: passes 1/1 every run.

### Q3-3-16 (P2) — program start date

- **Change.**
  - `ProgramDetailPage`'s Start date is now `TextField type="date"`: the native iOS date wheel and the desktop
    calendar, no typed `YYYY-MM-DD`.
  - The chosen day is written out below it, through `formatDayHeading(…, { style: 'long' })`, e.g.
    "Tuesday, December 1".
  - An empty value shows "Choose a start date.".
- **Proof.** E2E `[Q3-3-16]` in `e2e/training-programs.spec.ts`, at 390 px:
  - `type=date` with no YYYY placeholder, the seeded value, the written-out day, and height ≥ 44;
  - filling 2027-01-04 shows "Monday, January 4"; axe is clean;
  - Save shows the toast, and the value survives a reload.

  It passes on desktop-chromium and **iphone-webkit**.
- **Tallies.**
  - Base: fails 1/1 (no `type=date`).
  - Break with `type="text"`: fails 1/1.
  - Fix: passes 1/1 on chromium every run, and 1/1 on webkit.

### Q3-3-11 (P2, part of K62) — readiness prompt while its chunk loads

- **Change.** `useReadinessStart.tsx` wraps the lazy sheet in two new parts from `progression/ReadinessPromptFallback.tsx`.
- **The Suspense fallback is `ReadinessPromptLoading`.** It is invisible for the first 150 ms (`READINESS_LOADING_DELAY_MS`),
  so a cached chunk doesn't flash. After that it shows the real Sheet:
  - same title, with "Upper A · <description>";
  - a `role="status"` area labelled "Loading the check-in";
  - five 56 px skeleton rows that pulse only when motion is allowed.
- **`ReadinessChunkBoundary` (error boundary).**
  - On a failed chunk it logs `widget.chunkFailed {widget:'readiness'}`.
  - It shows the same Sheet with `role="alert"` "Couldn't load the check-in." and two actions:
    - **Try again** resets the boundary and retries the import;
    - **Start without check-in** starts the workout with no readiness.
  - A new open request after a failure also resets it.
- **Unload guard.** Unchanged: `quietChunk`/`retryableLazy` are used, not edited.
- **Bundle.** The strings are in a new `progression/readinessCopy.ts`, not `chunkCopy.ts`, which is on the initial
  route. This keeps the initial bundle flat.
- **Proof.** `useReadinessStart.chunk.test.tsx` uses fake timers:
  - the new test checks that nothing shows before 150 ms; the loading sheet after it; then the failure; Try again
    brings the failure back; Start without check-in calls `onStart(null)`;
  - the held-chunk test checks the loading sheet;
  - `hv1` and `b6b2` now wait for the rating radio, because the loading sheet can appear first.
- **Tallies.**
  - Base: 2/3 fail.
  - Break A, fallback back to `null`: 2/3 fail ("Unable to find [data-testid=readiness-loading]").
  - Break B, boundary removed: 1/3 fail ("Unable to find [data-testid=readiness-chunk-error]").
  - Fix: 3/3 pass.

### Q3-1-10 (P2, added) — NumberField unit runs under the + button

- **Cause.** On `/settings/equipment` at 390 px the plate field is `w-40`, which leaves 70 px between the buttons. The
  input kept its 64 px minimum and the 42 px "pairs" ran to x 280, under + (244–288).
- **Change.**
  - `ui/NumberField`, only when `unit` is set: the input is `min-w-0 flex-1 pl-3 pr-1` and the unit is `shrink-0`,
    so the unit always sits between the input and +.
  - Fields without a unit keep `w-full min-w-[4rem] px-3`, so their look is unchanged.
  - The plate row's field becomes `w-44` and its weight label `min-w-16`. The count then gets 28 px of content, and
    weight, count and Remove stay on one line at 390 px.
- **Proof.** E2E `[Q3-1-10]` in `e2e/training-library-gyms.spec.ts`, for every plate row at 390 and 320 px, checks:
  - the unit lies between the input and +, and + stays inside the field;
  - the input's text fits, with at least 20 px of content;
  - the row does not overflow and stays one line at 390 px;
  - axe is clean.
- **Tallies.**
  - Base: fails 1/1 (unit right 280 > + left 244.5).
  - NumberField fix only, row unchanged: fails 1/1 (content 12 px).
  - Full fix: passes on every run (desktop-chromium and iphone-webkit).

  Vitest for `ui/`, `training/settings`, onboarding and targets (the other unit users): 289/289.
- **Note.** In Chromium a text input's `clientWidth` reports 28 px for a 44 px box here, so the test measures the box
  minus the padding.

### P3s

- **Q3-3-19.** `QUIET_DISABLED_ICON` in `components/look.ts` makes disabled reorder arrows ghost-style: transparent
  background and border, 40% opacity. Used in the routine editor and the program routine list.
- **Q3-3-20.** In `VolumePreviewPanel` the name is `min-w-0 flex-1` and the right cluster is a fixed grid
  (`56px 4.5rem 5.5rem`, or `56px 4.5rem` for a session), so the bars line up in every row.
- **Q3-3-31.**
  - The preview toggle shows only when the routine has a planned set.
  - RoutinesPage with no routines shows New routine once (in the empty state).
  - Selected weekday chips have a solid accent fill with a check icon, so selection doesn't rely on colour alone.

## Before and after images

Before images are the frozen Q3 set:
`/home/kav1nraavii/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/scratch/q3-shots-58b48a3/`.
After images are under `.shots/Q3F-3b/` (gitignored), made with the Q3-0 harness, one file and `--grep` per run.

Before is `<before>/<dir>/<name>`; after is `.shots/Q3F-3b/<name>`. The `.first.png` of each is the viewport shot
taken before the full page.

| Item | Name | Before dir | What to see in the after image |
|---|---|---|---|
| Q3-3-1, Q3-3-8 | `train-routines-id__loaded-dark__390.first.png` | `train` | Details first, slot name full width, compact set rows |
| Q3-3-8 | `train-routines-id__loaded-dark__1440.first.png` | `train` | Volume preview is the right pane, level with the exercises |
| Q3-3-1, Q3-3-8 | `train-routines-id__text200-dark__390.png`, `__small-dark__320.png` | `train` | Rows and opened fields hold at 200% text and 320 px |
| Q3-3-31 | `train-routines__empty-dark__390.png` | `train` | One New routine (in the empty state) |
| Q3-3-31 | `train-routines-new__empty-dark__390.png` | `train` | No preview toggle with no planned set |
| Q3-3-19, Q3-3-20 | `train-routines-id__loaded-dark__390.png`, `train-programs-id__loaded-dark__1440.png` | `train` | Quiet disabled arrows; aligned volume bars |
| Q3-3-16, Q3-3-31, Q3-3-19 | `train-programs-id__loaded-dark__390.first.png` | `train` | Native date field with the day written out; quiet first-row up arrow |
| Q3-3-11 | `today-readiness__loading-chunk-dark__390.png`, `__1440.png` | `train` | Loading sheet (title, subtitle, five skeleton rows) instead of nothing |
| Q3-1-10 | `settings-equipment__loaded-dark__390.png` (rows near y 1665-1815 CSS px) | `shell` | "pairs" sits between the count and + on every plate row |

Runs (one file and `--grep` each, `--workers=1`, under `nice -n 10`), all passed:

- `train.visual.ts --grep "train-(routines|programs)"`: iphone-webkit 12/12 [36.6], desktop-chromium 12/12 [56.6].
- `train-states.visual.ts --grep "readiness|train-routines-id small|muscle map chunk fails"`: iphone-webkit 3/3
  [62.6], desktop-chromium 2/2 [49.3].
- `shell.visual.ts --grep settings-equipment`: iphone-webkit 2/2 [44.4].
- After the last change (set summary parts kept whole): `train.visual.ts --grep train-routines-id` on iphone-webkit,
  2/2 [51.4]; the 390 image shows "RIR 2" whole.

The desktop full-page images can show the matchMedia artifact the coordinator described. I judged the desktop
layout from the `.first.png` viewport shots.

## Checks (load average at start of each run in brackets)

| Check | Result |
|---|---|
| `npm run typecheck` | pass (also after the last change) |
| `LINT_BASE=c34b9f5 npm run lint:changed` | pass, 22 files |
| `npx prettier --check` on every changed file and this note | pass |
| `npm run check:bundle` | PASS, total gzip 185.71 KB (+0.08 KB on 185.63), 14.29 KB headroom |
| Vitest programs, routines, progression, hv1, hub, ui | 16 files, 138/138 |
| Vitest training-ui, training-logger, hosts chunk, today, components, logger | 17 files, 167/167 |
| Vitest ui, training/settings, onboarding, targets (after Q3-1-10) | 29 files, 289/289 |
| Vitest routines and programs (after the last change) | routines 2 files 13/13 [50.0]; programs (with b6b1) 3 files 40/40 |
| E2E `training-routines.spec.ts` desktop-chromium, `--grep Q3F-3b` | 3/3 [26] |
| E2E `training-programs.spec.ts` desktop-chromium | 7/7 [25.9] |
| E2E `training-library-gyms.spec.ts` desktop-chromium | 6/6 [26] |
| E2E `training-deload.spec.ts` desktop-chromium (shares the routine editor) | 4/4 [44.4] |
| E2E `training-routines.spec.ts` desktop-chromium, whole file | 5/5 [46.2]; after the last change 5/5 [47.8] |
| E2E `training-routines.spec.ts` iphone-webkit, `--grep "Q3-3-7\|Q3-3-1]"` | 2/2 [53.8] |
| E2E `training-programs.spec.ts` iphone-webkit, `--grep Q3-3-16` | 1/1 [53.6] |
| E2E `training-library-gyms.spec.ts` iphone-webkit, `--grep Q3-1-10` | 1/1 [49.1] |

The full `npm run ci` was not run here: it is the pre-merge gate through the shared queue, and Q4 needs a low load.

## Decisions

- **Compact NumberField is opt-in** (`size="compact"`). The Q3-1-10 change applies only when a unit is set. Fields
  without a unit keep the old classes. These are the only `ui/` changes.
- **Another routine's Start opens an explaining dialog.** I didn't disable it or silently resume. Resume is offered
  as the primary action, so the rule is explained and the way out is one tap.
- **The aside preview is only on `/train/routines/$id`.** RoutinesPage's desktop pane is too narrow for a third
  column.
- **Read-only routines show every set row open,** because the disabled fieldset would otherwise trap them closed.
- **The readiness loading sheet waits 150 ms** before showing, so a fast or cached chunk shows no flash.

## Open issues and follow-ups

- **Capture artifact** (told by the coordinator). On desktop-chromium a full-page shot can fire matchMedia changes
  mid-capture. A desktop-only skeleton or gap in a full-page after-image may be that, not a regression; compare with
  the `.first.png` or the 390 image.
- **Other Resume labels.** `git grep` finds no other place that labels a routine Resume, so the three surfaces
  above are all of them. The Today card and the hub's "Up next" start the planned workout through
  `training.startWorkout`; I didn't change them.
