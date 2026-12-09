# Q3F-3a — logger and finish-sheet fixes from the Q3-3 audit (hand-off note)

Branch `Kav1n/q3f-3a-logger`, from `c34b9f5` (the audit base: Q3-0's capture plus the integration branch; app code
`40e5c47`), with K68 (`db08b1c`) merged in. Worker: Claude Opus (the other family from B6a/B6b's Gemini).
Date: 2026-12-08/09. Audit: `git show 4417fec:docs/qa/Q3-3.md`.

## Outcome

Every P1 and P2 item handed to me is fixed: Q3-3-2, Q3-3-3, Q3-3-4, Q3-3-5, Q3-3-10, Q3-3-15 (K40) and K41.
Of the P3s, I fixed Q3-3-21, Q3-3-23 and two of Q3-3-24's three points. Q3-3-22, Q3-3-25, Q3-3-24's bar values and
Q3-3-4's "Resume workout" are left, with the reasons below. K68 is merged, and its review finding F1 is applied and
tested.

Each P1/P2 has an E2E test in `e2e/training-logger.spec.ts`, describe "Q3F-3a logger and finish fixes". On the base
build, 7 of these fail on desktop-chromium. They all pass on this branch. Q3-3-2 is iPhone-only, so I proved it with a
break-and-revert run on iphone-webkit. K40's layout shift drops from **0.164 / 0.631** (1440 / 390 px) to
**0.0000** at both sizes.

## Per item

### Q3-3-2 (P1): the number pad hides the set being edited
- **Change:**
  - `WorkoutNumberPad` reports its measured height (`onHeightChange`, through a ResizeObserver).
  - `WorkoutLoggerPage` reserves that height under the set list (`paddingBottom: max(5rem, pad + --space-4)`).
  - A layout effect brings the edited row between the sticky header and the pad's top, with a 12 px gap. It runs
    when the pad opens, moves to another cell or changes height. It scrolls only when the row is outside that
    band: smoothly, or instantly under `prefers-reduced-motion`.
  - The pad's summary line now reads "Set 1 · Weight: **62.5** kg" (`keypadSummary`, with the value in bold). It
    used to show the exercise name, which was truncated and is already on screen. Warm-up and drop sets use their
    kind label (`kindLabel`, now exported from SetRow).
- **Why:** train.md says the docked pad keeps the edited cell visible, and ia.md §4 says floating bars never cover
  the focused content.
- **Proof:** test `[TR-3] Q3-3-2 …` (iphone-webkit; the pad is the coarse-pointer input). It asserts that the
  edited row lies between the header's bottom and the pad's top, and checks the summary text.
  - Break and revert: an early `return` in the scroll effect, then rebuild. The test **fails** (row at
    590–634 px, free room 134–481 px). After reverting and rebuilding it **passes**.
- **Checked, no change:** the audit's "hyphen-minus on −5 / −2.5 / −15s" point. The step keys already use
  `MINUS_SIGN` (U+2212) on the base (`WorkoutNumberPad.tsx`, step label).

### Q3-3-3 (P1): the Previous column is clipped and misreads at 390 px
- **Change:** `SetRow.tsx` wraps the value in `.set-row-prev-text` and puts a `<wbr/>` before "×", so "68.75×10"
  may break after the load and never inside a number. `setRow.css` drops `white-space: nowrap` and the ellipsis.
  The text uses tabular figures and may take two lines in the 44 px cell, capped at the cell width. Anything still
  too long overflows at its end only, so the leading digits are never cut. The 320 px layout, where Previous sits
  under the row, keeps it on one line.
- **Proof:** test `[TR-3] Q3-3-3 …` at 390 on the long profile (68.75 kg loads). No `.set-row-prev` may be wider
  or taller than its box. Base: fails. Branch: passes on both projects.

### Q3-3-4 (P2): Finish ends the workout in one tap with undone sets
- **Change:** `requestFinish` in `WorkoutLoggerPage` counts the planned working sets that are not done.
  - If any are undone, it opens an `AlertDialog`: "Finish with 11 sets undone?", body "3 of 14 working sets are
    done. Only done sets count toward your volume, records and progression." It offers **Keep training**, which
    closes the dialog and returns focus to Finish, and **Finish workout**, which is disabled while a finish runs.
  - A fully logged workout still finishes in one tap, so the §3 tap budget holds.
  - Copy lives in `copy.ts` (`finishGuard`).
- **Proof:** test `[TR-9] Q3-3-4 …` covers the guard's name and body, axe, Keep training (focus back on Finish, no
  summary), then Finish workout opening the summary. Base: fails. Branch: passes.
- **Ripple:** many specs finish a workout that still has the three default empty rows of an added exercise. They now
  call `finishWorkout(page)` from the new `e2e/support/finish.ts`, which confirms the guard when it shows. Specs
  changed: charts (3 places), journeys/privacy-no-third-party, journeys/programs-progression,
  journeys/progress-body, journeys/training-session, muscle-map, theme, training-deload, training-logger,
  training-programs, training-share, ui-refresh-training (2). `e2e/visual/train-states.visual.ts` captures the
  guard (`dialog-finish-guard`) before confirming it. One unit test confirms the guard
  (`training-logger.test.tsx`), and `training-fixround.test.tsx` follows the new pad summary ("· Reps:").
- **Left:** "Resume workout" in the summary sheet. It needs a status rollback (`completed` → `active`) and a
  decision on program advance and PR side effects that already ran in `handleFinish`. The guard removes the
  accidental-finish case, which was the audit's main worry. Follow-up below.

### Q3-3-5 (P2): no exercise history from the iPhone logger
- **Change:** `ExerciseSlotCard` has a **History** item in the exercise's options menu. The exercise name (h2) is now
  a button (`data-ui="exercise-name-history"`, `aria-haspopup="dialog"`, a described-by hint, and a 44 px hit area
  through `::before`).
  - Both open a `Sheet` (a drawer on desktop) with the lazy `ExerciseHistoryPanel` from `../hosts` and an
    "Exercise info" link.
  - The desktop inspector now uses the same lazy host instead of its static import from `../components/`, so the
    panel loads as its own chunk.
  - Focus returns to the opener (the menu trigger, or the name button).
- **Proof:** test `[PR-2] [PL-6] Q3-3-5 …` at 390. It opens the history from the menu and from the name, checks
  the sheet and its content, and checks focus return. Base: fails. Branch: passes.
- **K68:** built on K68's `revalidateOnWrite` (see below). The phone sheet passes `revalidateOnWrite={!isActive}`
  too.

### Q3-3-10 (P2): the KPI strip and set grid at 320 px and 200% text
- **Change:**
  - `WorkoutKpiStrip`: the container breakpoint is now 20rem, tiles wrap (`flex-wrap`), and values are
    `whitespace-nowrap`, so "1:05:12" or "4,250 kg" never break mid-number.
  - `setRow.css`: once the grid stacks (stage 2/3), the RIR cell gets a visible caps "RIR" caption
    (`.set-row-rir-caption`). At stages 0/1 the wrapper is `display: contents`, so the wide grid is unchanged.
- **Proof:** tests `[TR-3] Q3-3-10 …` at 320 px with 100% text and at 390 px with 200% text. Every KPI value stays on
  one line, and the page doesn't scroll sideways. Base: both fail. Branch: both pass on both projects.

### Q3-3-15 (P2, K40): the page behind the finish sheet shifts as it opens
- **Root causes, found with a CLS probe:**
  1. The live query flips the workout to `completed` before `setFinishedSnapshot` runs. For a frame the header
     switched to the finished layout (the Share button, +91 px).
  2. The sheet grew from a 5-line skeleton to its full height when the summary arrived.
- **Change:**
  - `keepActiveLayout` now also covers "this workout is being finished and its snapshot hasn't arrived"
    (`finishingWorkoutId === workout.id`).
  - The skeleton reserves the sheet's full height (`min-h-[100dvh]`).
- **Proof:** tests `[TR-9] Q3-3-15 (K40) …` at 1440 and 390. A `PerformanceObserver('layout-shift')` sums every
  shift from the Finish click until the sheet settles, and the sum is recorded as a test annotation.
  - Base: **0.1636** (1440), **0.6314** (390), fail.
  - Branch: **0.0000** at both sizes, pass.
  - Chromium-only (Layout Instability API).

### K41: the page behind the finish sheet at 200% text
- **Proof:** test `[TR-9] K41 …` at 390 with 200% text asserts `documentElement.scrollWidth <= innerWidth`.
  - It passes on the base on desktop-chromium. The audit's 476 px came from the iPhone capture.
  - It passes on this branch on both projects, after the KPI wrap and the Previous wrap.
- **Related:** `ui-refresh-training`'s `[TR-3] … reflow with 200% text at 390 and 320 px` also passes on both
  projects.

### Q3-3-21 (P3): a long workout title is cut with no ellipsis
- **Change:** `WorkoutNameField` gets a wrapper `.workout-name` (new `workoutNameField.css`).
  - When clamped (`data-clamped`) and not focused, a `::after` paints "…" over the end of the second line, on a
    gradient of the card surface. A `textarea` can't draw `text-overflow`.
  - `title={value}` carries the full name, and focus shows the whole text.
  - Blur scrolls back to the top.

### Q3-3-23 (P3): a past workout keeps the "current exercise" outline
- **Change:** `ExerciseSlotCard` draws the outline only while the workout is active (`showCurrentOutline`).

### Q3-3-24 (P3): finish summary details
- **Done:**
  - Strength Score now sits right under the totals, above the fold at 390.
  - PR badges keep each value and its unit on one line ("Set vol **437.5 kg**"); the labels and "(est.)" may still
    wrap.
  - A first version made the whole badge `nowrap`, and `ui-refresh-training`'s 320 px / 200% reflow test caught
    the clipping. The fix keeps only the value unbreakable.
  - `SessionComparison.test.tsx` now allows two "640 kg" elements: the total and the set-volume badge.
- **Left:** value labels on the comparison bars. The bars come from `ui/MiniBarChart.tsx`, which is outside my
  allowed paths.

## K68 merge and its review finding F1

- `git merge --no-ff db08b1c` merged cleanly: only K68's nine files came in, with no conflicts.
- **F1:** the desktop inspector now passes `revalidateOnWrite={!isActive}`.
  - Active workouts keep K68's zero recomputes per tick.
  - Edits to a completed workout refresh the panel. The phone history sheet does the same.
- **Proof:** new test `[PL-6] K68 F1 the desktop history panel follows edits to a completed workout`
  (desktop-chromium; the inspector is desktop-only). It opens the last completed workout at 1440, raises set 1's
  weight above the panel's "Heaviest load", and expects the panel to show the new value without a remount.
  - With K68 as merged (`revalidateOnWrite={false}`): **fails**, received "152.5 kg", expected "168 kg".
  - With F1: **passes**.
- Unit tests: `derived.test.tsx` and `deload-reads.test.tsx` pass after the merge (in the Vitest run below).
- **Capture artifact (FYI from the Q3-0 review):** on desktop-chromium, a full-page screenshot fires matchMedia
  change events, which can remount media-query components and leave skeletons or gaps in full-page images. Any
  desktop skeleton in my after-images below was checked against the viewport shot first.

## Story → test

| Story | Test (e2e/training-logger.spec.ts unless named) | Projects |
|---|---|---|
| TR-3 | Q3-3-2 number pad keeps the edited set in view | iphone-webkit |
| TR-3 | Q3-3-3 Previous column whole at 390 | both |
| TR-3 | Q3-3-10 KPI and grid at 320 / 200% (×2) | both |
| TR-9 | Q3-3-4 finish guard | both |
| TR-9 | Q3-3-15 (K40) CLS at 1440 and 390 | desktop-chromium |
| TR-9 | K41 page width with 200% text | both |
| PR-2, PL-6 | Q3-3-5 history from the menu and the name | both |
| PL-6 | K68 F1 history panel follows edits | desktop-chromium |
| TR-3 | ui-refresh-training `[TR-3] … reflow with 200% text` (badge wrap) | both |

## Commands and results

Every bash session ran the AGENTS.md environment line with `E2E_PORT=4963`. Playwright always ran under
`nice -n 10 --workers=1`, one spec file per run, except the suite run, which went through `heavy.sh`. Vitest ran with
`--maxWorkers=2`. The load average (1-minute) is recorded per run: the server was heavily loaded the whole time.

| Run | Load | Result |
|---|---|---|
| Base build `c34b9f5`, Q3F-3a describe, desktop-chromium | ~20 | 7 failed, 1 passed (K41), 1 skipped (pad) |
| Branch, Q3F-3a describe, iphone-webkit (before K68) | ~25 | 7 passed, 2 skipped (K40) |
| `heavy.sh timeout 3600` 13 affected spec files, desktop-chromium | 30–36 | 102 passed, 1 skipped, 1 failed (ui-refresh TR-3 reflow: the PR badge `nowrap`, fixed) |
| Break build (F1 reverted), K68 F1 test, chromium | 36.5 | 1 failed (as intended) |
| Branch + K68 + F1, Q3F-3a describe, desktop-chromium | 36.8 | 9 passed, 1 skipped (pad); K40 CLS 0.0000 / 0.0000 |
| `e2e/ui-refresh-training.spec.ts`, desktop-chromium | 56.1 | 27 passed |
| Break build (Q3-3-2 scroll effect off), pad test, iphone-webkit | 45.3 | 1 failed (as intended) |
| Branch, Q3F-3a describe, iphone-webkit | 46.6 | 5 passed, 3 skipped, 2 timed out at 60 s (Q3-3-4, Q3-3-5) |
| Rerun Q3-3-4 and Q3-3-5, iphone-webkit | 53.5 | 2 passed (47.7 s, 54.8 s) |
| ui-refresh `reflow with 200% text`, iphone-webkit | 59.4 | 1 passed |
| Vitest `apps/web/src/features/training/` + `db/derived.test.tsx` | 55.6 | 340 passed, 2 failed: SessionComparison (my badge split, fixed) and b6b1 RoutinesPage (30 s timeout under load) |
| Vitest rerun: SessionComparison, b6b1-integration, ActiveWorkoutBar | 47.0 | 27 passed |
| `npx prettier --check` (changed files) | — | clean |
| `npm run typecheck`, `tsc -p e2e/tsconfig.json` | — | pass (exit 0, both) |
| `LINT_BASE=c34b9f5… npm run lint:changed` | — | clean, 32 files (exit 0) |
| `npm run build` | — | ok |
| `npm run check:bundle` | — | PASS, initial route **185.67 KB** gzip (was 185.63 KB; +0.04 KB from K68's `db` export), 14.33 KB headroom |

An earlier full training Vitest run had one more failure: `ActiveWorkoutBar.test.tsx` "Rest complete … auto-dismiss",
a `setTimeout` spy timing race under load. It doesn't render any file I touched and passes on its own (5/5).

## Before / after images

Captured with `e2e/visual/train-states.visual.ts` (per project, `--grep`, under `nice`). `.shots/` is gitignored, so
the images stay on the build server.

- **Before** (frozen Q3-3 capture at `58b48a3`):
  `/home/kav1nraavii/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/scratch/q3-shots-58b48a3/train/`
- **After** (this branch, with K68 and F1): `.shots/Q3F-3a/after/` (copy of `.shots/Q3/train/`).
- **Side-by-side montages** (before left, after right) in `.shots/Q3F-3a/`:

| Montage | What to look at |
|---|---|
| `pair__active__keypad-dark__390.jpg` | Q3-3-2: the focused row stays above the pad; Q3-3-3 summary line "Set 1 · Weight: …" |
| `pair__active__long-dark__390.jpg` | Q3-3-21: a long workout name ends in an ellipsis instead of wrapping the header |
| `pair__active__sheet-finish-dark__390.jpg` | Q3-3-15/K40: no skeleton jump; Strength Score under the totals; the page behind the sheet keeps its active layout |
| `pair__active__sheet-finish-dark__1440.jpg` | the same on desktop |
| `pair__active__active-dark__390.jpg`, `pair__active__active-dark__1440.jpg` | Q3-3-10 KPI strip, Q3-3-5 history button |
| `pair__active__menu-exercise-dark__390.jpg` | Q3-3-5: "History" in the exercise menu |
| `pair__active__text200-dark__390.jpg`, `pair__active__text200-dark__320.jpg` | Q3-3-3/23: set rows and badges reflow at 200% text, no clipping |
| `pair__active__small-dark__320.jpg` | 320 px set rows |
| `pair__past__text200-dark__390.jpg`, `pair__past__small-dark__320.jpg` | Q3-3-24: PR badge values do not break mid-number |
| `new__guard-and-history__390.jpg` | new states: `dialog-finish-guard` (Q3-3-4) and `sheet-history` (Q3-3-5) |

New states also captured at 1440: `train-workout-active__dialog-finish-guard-dark__1440.png` and
`train-workout-active__sheet-history-dark__1440.png`.

A desktop-only skeleton or gap in a full-page 1440 image may be the matchMedia capture artifact described above;
check it with a viewport-only shot after the page settles before treating it as a bug.

## Decisions

- **Guard threshold:** the guard counts planned working sets, including empty prefill rows, which follows the
  audit's "if any planned set is undone". A finish with every set done stays one tap.
- **Number pad summary:** "Set 1 · Weight: 62.5 kg" instead of the audit's shorter "Set 1 · kg". A screen reader then
  hears the field and the value, and it fits 320 px.
- **History host:** the inspector and the phone sheet share the lazy `hosts` panel, so the panel's chunk loads only
  when needed.
- **e2e helper:** a shared `finishWorkout(page)` instead of editing every finish flow. The specs still assert the
  summary. The Q3F-3a describe uses the same helper (commit `d6836c1`) and sets
  `test.describe.configure({ timeout: 120_000 })`, because the WebKit guard and history tests ran close to 60 s at
  load averages above 45.

## Items left

- **Q3-3-22** (header subtitle into the KPI tile): the audit marks it UI-refresh's area, and
  `ui-refresh-training.spec.ts` asserts "Screen awake" in the header. Moving it needs that spec's owner.
- **Q3-3-25** (share card polish): B6b's spec draws the card with the system font stack ("never external fonts"),
  and `share.test` pins its token contrast pairs. Changing the font or colours needs a spec decision. The layout
  (55% empty, the wordmark twice) can follow then.
- **Q3-3-24** bar value labels: these live in `ui/MiniBarChart.tsx` (not my paths).
- **Q3-3-4** "Resume workout": see above.

## Open issues and follow-ups

- WebKit E2E on this server runs close to the 60 s test timeout at load averages above 45 (the guard and history
  tests needed a rerun). The axe check on WebKit is the slow step.
- Follow-up task: "Resume workout" from the summary (status rollback, program advance undo).
- Follow-up task: `MiniBarChart` value labels (ui owner).

## Fix round (review FAIL at `f7d57ef`: 1 blocking, 2 minor, 3 nit)

Commits on top of `7b31e64`: `382e708` fix(training) (F3, F4, F6) and `5edc7ae` test(e2e) (F1, F2). Same worktree,
port 4963, production build after each code change.

### F1 (blocking): TR-15 volume locator, `e2e/charts.spec.ts:217`

- **Change:** `sheet.getByRole('definition').filter({ hasText: /^600\skg$/ })`, the core metrics Volume `<dd>`,
  instead of `getByText('600 kg', { exact: true })`, which also matched the PR badge's `whitespace-nowrap` value span.
- **Grep:** no other exact-text or anchored-regex locator in `e2e/` matches a mass value (`getByText('…kg', { exact`
  and `getByText(/^…kg$/)` searches came back empty). Non-exact `getByText` already matched the badge's innermost
  text element before the split, so its match count did not change.
- **Proof (desktop-chromium, `--grep "hides session comparison"`, load 58.2):** with the old locator put back
  temporarily: **2 failed**, both "strict mode violation … resolved to 2 elements" (the review's failure). With the
  fix: the whole `charts.spec.ts` **19 passed** (3.1 min, load 51.4 → 55.2).

### F2 (minor): one-tap Finish has its own E2E test

- **Change:** new test `[TR-9] Q3-3-4 Finish stays one tap once every working set is logged` in the Q3F-3a describe of
  `e2e/training-logger.spec.ts`. It seeds a freeform workout with three working sets (so the slot shows no empty
  default row), completes each set through its checkbox, checks no "Complete Set" checkbox is left, clicks Finish
  once, sees "Workout complete", and asserts `alertdialog` count 0. It does not use `finishWorkout()`.
- The first version seeded two sets; the slot then added an empty default third row, which the guard rightly counts.
  Three seeded sets keep the test about one tap, not about the default rows.
- **Break-and-revert (desktop-chromium, `--grep "one tap"`):**
  - Branch: 1 passed (29.4 s, load 62.4).
  - Break build (`requestFinish` guard condition `done <= total`, so the guard always opens): **1 failed**;
    the page snapshot shows `alertdialog "Finish with 0 sets undone?"` and no summary (load 61.5).
  - Reverted (file restored from a copy, rebuilt): 1 passed (16.7 s, load 51.3).

### F3 (minor): Stage 2 Previous wraps

- **Change:** `setRow.css`, Stage 2 block (`@container set-list (max-width: 16.75rem)`):
  `.set-row-prev-text { white-space: normal; }`.
- **Measurement** (temporary spec, desktop-chromium, long profile, 200% text; the "before" state reapplies Stage 1's
  `nowrap` through CSSOM inline styles, because the app's CSP blocks an injected style tag):
  - Stage 2 runs from a 540 px to a 600 px viewport here (set list 458 to 518 px, 14.3 to 16.2 rem; Previous gets
    225 to 255 px). The seeded values (68.75×10 and the like) fit at every width, before and after: 0 clipped.
  - With longer real formats written into the Seated Cable Row's Previous cells at 530 px (list 448 px, 14 rem,
    Previous 220 px): before **1 clipped** (`10.25km · 1:05:30`, a distance-and-time previous that can only break
    at its spaces), after **0 clipped**. `BW +122.5×12` fits either way.
- **Images:** `.shots/Q3F-3a-fix/f3-before__530-200.png`, `f3-after__530-200.png`, montage
  `pair__f3-stage2__530-200.jpg` (before left: "1:05:3" cut off; after right: wraps to two lines).
- The temporary spec was deleted after the capture.

### F4 (nit): explicit opener for the finish guard

- **Change:** the Finish button's `onPress` passes `e.target` to `requestFinish(opener)`; the guard state keeps it and
  `<AlertDialog opener={…}>` receives it, as the Q3-3-5 history sheet does. `useRestoreFocus` captures it at open.
- **Proof:** the existing Q3-3-4 guard test asserts `Finish` is focused after Keep training: passed on
  desktop-chromium (training-logger run, below) and iphone-webkit. Focus returned before this change too (React
  Aria focuses the button on press), so no break-and-revert can separate the two; the change removes the
  dependence on `document.activeElement` at render time (K24).

### F6 (nit): forced-colors ellipsis

- **Change:** `workoutNameField.css`: `@media (forced-colors: active)` gives the clamp `::after` `background: Canvas`
  and `padding-left: 0.25em`, so the "…" no longer paints over the second line when the gradient is dropped.
- Not captured in this round (time): CSS-only, checked by prettier and the build. A check would use the "long"
  profile at 390 px with `page.emulateMedia({ forcedColors: 'active' })`.

### F5 (nit): follow-up, not changed

- The finish summary's skeleton keeps `min-h-[100dvh]` inside the sheet's `max-h-[90dvh]` body. A short workout
  (empty or one set, no PRs or comparison) on a tall desktop screen opens the sheet at 90 dvh and shrinks once the
  summary computes. Seeded workouts measure CLS 0.0000 at 1440 and 390. Suggested follow-up: a modest shared
  `min-h` for skeleton and content on desktop, measured with a one-set workout at 1440×900.

### Commands and results (fix round)

| Command | Load | Result |
|---|---|---|
| `npx prettier --check` (5 changed files) | — | clean |
| `npm run typecheck`; `npx tsc -p e2e/tsconfig.json --noEmit` | 51 | pass (exit 0, both) |
| `LINT_BASE=7b31e64… npm run lint:changed` | 53 | clean, 3 files (exit 0) |
| `npx vitest run --maxWorkers=2` training-logger, training-fixround, SessionComparison tests | 53.7 → 59.0 | 3 files, 30 passed |
| `npm run build` (fix, break, revert) | ~50–61 | ok, 3 times |
| `npm run check:bundle` | — | PASS, 185.67 KB (unchanged), 14.33 KB headroom |
| `charts.spec.ts`, desktop-chromium | 51.4 → 55.2 | 19 passed |
| `training-logger.spec.ts`, desktop-chromium | 53.4 → 61.4 | 14 passed, 1 skipped (pad), 1 failed: the new F2 test's first version (see F2), fixed and passed alone |
| F1 old locator put back, chromium | 58.2 | 2 failed (strict mode), as intended |
| F2 break build, chromium | 61.5 | 1 failed, as intended; reverted: 1 passed |
| `charts.spec.ts`, iphone-webkit | 49.9 → 61.4 | 6 passed, 12 skipped (desktop-only), 1 failed: `[PR-8] progress overview … 4 themes (390x844)`, a 90 s test timeout inside `applyThemeVariant` (a `/progress` test, untouched by Q3F-3a) |
| Rerun of that PR-8 test alone, iphone-webkit | 50.0 | 1 passed (1.5 min), 1 skipped (its 1440 twin) |
| `training-logger.spec.ts`, iphone-webkit (includes the final F2 test) | 61.4 → 51.0 | 13 passed, 3 skipped (desktop-only and K40 on WebKit) |
| `heavy.sh timeout 2400 npx playwright test` the 12 touched `*.spec.ts` files `--project=desktop-chromium --retries=0 --trace=off`, after the last code commit `5edc7ae` | 52.2 queued → 70.0 at the end | **101 passed, 1 skipped, 0 failed** (12.8 min; waited 38 min in the queue, ran 02:36–02:49 UTC) |

All `test-results/q3f3a-fix-*` output and the `/tmp/q3f3a-*` copies were deleted at the end.
