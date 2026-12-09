# LG-1 review — numbers drawn over plus and minus buttons

- **Verdict:** **PASS WITH NITS**
- **Counts:** `0 blocking, 0 major, 0 minor, 3 nits`
- **Reviewed branch / commit:** `Kav1n/lg-1-stepper` at `c22a5997a2e9f85a7fae98991666fc910f93a6e0` (4 commits on Q3F-3b tip `f76b772`: `69cfee7`, `7fc85c1`, `c55b55e`, `c22a599`)
- **Review branch:** `Kav1n/lg-1-review`
- **Author / Reviewer:** Claude Opus (author) / Gemini (reviewer)
- **Date:** 2026-12-09

## Executive summary

LG-1 fixes Kavin's iPhone overlap report cleanly at the root (`apps/web/src/ui/NumberField.tsx`) without editing feature files, and fixes the two related `ActiveWorkoutBar` narrow/large-text issues (rest bar `Skip` overflow and Today bar title squeeze). Every claim in `docs/notes/LG-1.md` held up under independent reproduction on `42f749b`, caller audits across `c22a599` + batch-15 branches + `q3f-4-body` (`f31c330`), break-and-revert testing, static/bundle checks, and 51 independent `iphone-webkit` captures in `.shots/LG-1-review/`.

No blocking, major, or minor defects were found in LG-1's diff. Three nits are logged below (none requires a fix round before batch-15 merge). One unrelated cross-branch interaction between `q3f-1k-uikit` (`0ea7fa9`, `Button` `py-2`) and `q3f-3a-logger` (`b6d6905`, `FinishSummarySheet`) surfaced during the Step 3 merge run and is flagged for the coordinator.

## Scope check (Step 1)

`git diff --stat f76b772 c22a599` contains **exact 5 files**, matching `docs/notes/LG-1.md`:

1. `apps/web/src/ui/NumberField.tsx`
2. `apps/web/src/ui/NumberField.layout.test.tsx` (new)
3. `apps/web/src/features/training/components/ActiveWorkoutBar.tsx`
4. `e2e/logger-stepper-overlap.spec.ts` (new)
5. `docs/notes/LG-1.md` (new)

No feature files, no `ActiveWorkoutBar.test.tsx`, and no Q3F-3a logger files were touched.

## Findings

| ID | File:line | Severity | Summary |
|---|---|---|---|
| N1 | `apps/web/src/ui/NumberField.tsx:75` | Nit | `compact` + `unit` uses `STACKED.compact` (`calc(90px+3rem)`) rather than reserving extra room for the unit |
| N2 | `apps/web/src/ui/NumberField.tsx:39,47,55` | Nit | Stacked `order-first` puts value visually above buttons while DOM/a11y reading order stays `−`, value, `+` |
| N3 | `apps/web/src/ui/NumberField.layout.test.tsx:1-63` | Nit | Unit test verifies Tailwind class-name wiring in jsdom rather than rendered geometry (covered by E2E instead) |

### Detailed findings

1. **N1 (Nit) — `apps/web/src/ui/NumberField.tsx:75` (`compact && unit` threshold):**
   - **Why it matters:** `const stacked = STACKED[compact ? 'compact' : unit ? 'unit' : 'default'];` sends `compact` fields with a `unit` (specifically `RoutineEditorView.tsx:1240` timed-set Duration with `unit="s"`) to `calc(90px+3rem)` (138 px at 100% text). Right above 138 px, `3rem` (48 px) holds both the input digits and the unit (`pr-2`). It cannot overlap `+` because `unit` sets `min-w-0 flex-1` on the input, so it is safe, but a 4-digit duration or a future multi-character unit on a compact field would be tight just above 138 px.
   - **Suggested fix:** Acceptable for single-letter `s`; if a future compact caller uses a longer unit (e.g. `pairs`, `kcal`), add a `compactUnit` entry at `calc(90px+4rem)`.

2. **N2 (Nit) — `apps/web/src/ui/NumberField.tsx:39,47,55` (`order-first` vs DOM/a11y order when stacked):**
   - **Why it matters:** When stacked, CSS `order-first` visually places the value row above the `−` and `+` buttons, whereas the DOM and accessibility tree remain `button "Decrease <label>"` → `textbox "<label>"` → `button "Increase <label>"` (verified via `ariaSnapshot()` on stacked `Pairs`). Impact is low because React Aria gives both stepper buttons `tabIndex={-1}` (so keyboard `Tab` focuses the `<input>` directly, and `ArrowUp`/`ArrowDown` adjust the value) and screen readers announce full descriptive labels on every button.
   - **Suggested fix:** Leave as-is for batch 15; only revisit if stacked steppers ever become a primary wide-screen layout or VoiceOver swipe order becomes a user request.

3. **N3 (Nit) — `apps/web/src/ui/NumberField.layout.test.tsx:1-63` (class-name wiring test):**
   - **Why it matters:** Because jsdom has no CSS layout or container-query engine, the unit test verifies literal Tailwind `@max-[...]` classes and DOM structure rather than computed layout. It still earns its keep as a fast guardrail against refactoring the `STACKED` table into dynamic class interpolation that Tailwind v4 would fail to scan, and the file's header comment (`lines 5-9`) explicitly points to `e2e/logger-stepper-overlap.spec.ts` for geometry proof.
   - **Suggested fix:** No change needed.

## Review checklist answers (2a–2g)

### 2a. Root cause reproduction on `42f749b`

Verified in a temporary worktree of `42f749b` (`/tmp/lg1-42f749b`, deleted after testing) using `e2e/logger-stepper-overlap.spec.ts --grep "routine editor|equipment"` on `desktop-chromium` (load 48.47):

- **Routine editor Min/Max reps:** `390px 100% Min reps (100): value runs 44.0px under +`, `Max reps (120): value runs 44.0px under +` (also 26.0 px at 200%, 44.0 px at 320/100%).
- **EquipmentSettings:** all 7 plate rows `value runs 36.0px under +` at 390 and 320 px / 100% text; add-plate `Pairs (2): value runs 10.0px under +`.

This confirms the exact root cause described in `docs/notes/LG-1.md`: the positioned `relative min-w-0 flex-1` wrapper around an input with `min-w-[4rem]` (or `min-w-[3rem]`) overflowed into `+` and painted above it. Removing `relative` from the wrapper plus stacking via `@container` fixes both the overflow and the paint-order hazard.

### 2b. Complete `NumberField` caller audit (including batch 15 + `q3f-4-body`)

Grepped `apps/web/src/` on `c22a599`, on the 5-branch batch-15 merge (`tmp/lg1-b15`), and on `c22a599` + `q3f-4-body` (`tmp/lg1-q3f4`). There are **8 callers across 7 files** in all three trees (no new callers were introduced by any batch-15 branch or `q3f-4-body`), and **zero sit inside shrink-to-fit (`w-fit` / `inline-flex` / unconstrained auto-width) parents**, so `@container` (`container-type: inline-size`) cannot collapse any caller to 0 px:

| Caller | Parent sizing | Measured width @ 390 / 1440 (100% text) | Layout @ 100% | Overlap |
|---|---|---|---|---|
| `TrainingSettingsSection.tsx:128` | CSS grid (1/2 cols) | 332 px / 313 px | Side-by-side | 0 px |
| `EquipmentSettingsSection.tsx:549` (plate rows) | `w-44` (176 px) | 176 px / 176 px | Side-by-side | 0 px |
| `EquipmentSettingsSection.tsx:583` (add-plate `Pairs`) | `w-36` (144 px) | 144 px / 144 px | **Stacked** (`72×44`, `71×44`) | 0 px |
| `RoutineEditorView.tsx:1127,1144,1240` (reps + duration) | `auto-fill minmax(min(100%,8.5rem),1fr)` | 153 px / 152 px | Side-by-side | 0 px |
| `ExerciseDetailView.tsx:280` (rest override) | `flex-col` card | 332 px / 670 px | Side-by-side | 0 px |
| `RestPresetControl.tsx:292` (Custom popover) | `w-[280px] max-w-[calc(100vw-2rem)]` | 254 px / 254 px | Side-by-side (stacked @ 200%) | 0 px |
| `ModeGoalSections.tsx:197` (Targets weekly rate) | `flex-col` section | 332 px / 566 px | Side-by-side (stacked @ 320/200%) | 0 px |
| `GoalStep.tsx:72` (`:226` on `f31c330`) | `flex-col` step container | Full step width (≥ 326 px) | Side-by-side | 0 px |

### 2c. Keyboard, accessibility, invalid/disabled states, and unit behaviour

- **Keyboard (verified on stacked `Pairs` on `desktop-chromium`):** `Tab` focuses the `<input>` directly (React Aria stepper buttons have `tabIndex={-1}`); `ArrowUp` increments `2 → 3`, `ArrowDown` decrements `3 → 2`, and typing `7` + `Tab` commits cleanly.
- **A11y tree:** `ariaSnapshot()` confirms `Decrease Pairs` → `textbox "Pairs"` → `Increase Pairs` (see Nit N2).
- **Invalid & disabled states:** In `NumberField.tsx:100,106,113,128`, `invalid` applies `border-2 border-danger` to `<Group>` (wrapping both rows cleanly when stacked), and `data-[disabled]` styles apply identically to `<Group>`, `<Input>`, and both `<AriaButton>` elements whether side-by-side or stacked.
- **Unit behaviour:** `unit` sits inline beside `<Input>` inside the value row (`flex min-w-0 flex-1 items-center`) with `shrink-0`; when stacked, `basis-full` gives value + unit the full width with a subtle bottom hairline (`border-b border-line-subtle`) separating it from the button row.

### 2d. Container-query thresholds, compiled CSS, Safari/iOS 16.4+, and near-threshold monotonicity

- **Compiled CSS verified** in `apps/web/dist/assets/index-*.css`: Tailwind v4 emits valid CSS with spaces around `+`:
  `@container not (width>=calc(90px + 3rem))`, `@container not (width>=calc(90px + 4rem))`, `@container not (width>=calc(90px + 5rem))`.
- **Near-threshold monotonicity:** Resized the default `NumberField` (`Pairs`, threshold `90 + 4×16 = 154 px`) across `150, 152, 153, 154, 155, 156, 158` px in Chromium: switched cleanly and monotonically at `154 px` (`< 154` stacked, `>= 154` side-by-side, zero oscillation/flicker).
- **Safari/iOS 16.4+ compatibility:** Size `@container` queries and range syntax (`width >= ...` / `not (...)`) with `calc()` shipped in Safari/iOS 16.0 (with math/layout refinements in 16.4) and passed every test under Linux Playwright WebKit. Real physical iPhone hardware running iOS 16.4 is **unverified** (no device on this server).

### 2e. Equipment add-plate `Pairs` (`w-36`)

Inspected in both author shots (`settings-equipment-add__390-dark-100__after.png`) and our own captures (`equipment-add__1440-dark-100.png` and 390/320 light/dark). Because `EquipmentSettingsSection.tsx:591` sets `w-36` (144 px < 154 px), `Pairs` stacks to 88 px tall even at 1440 px desktop next to the 44 px `Plate weight` input and 44 px `Add plate` button. It is functionally sound (zero overlap, clean buttons) and strictly respected LG-1's file scope, while Kavin's 03:45 decision to widen `Pairs` (e.g. `w-40`) in a separate change is clearly better visually on desktop and 390 px mobile.

### 2f. Interaction with `q3f-1-shell` (`3d17c4b`) `--floating-room`

Verified in source (`apps/web/src/app/Shell.tsx:551-566, 591`) and empirically on `tmp/lg1-b15` (`iphone-webkit`):

- `ShellFrame` attaches a `ResizeObserver` to `<aside ref={floatingRef} aria-label="Active session controls">` (which hosts `ActiveWorkoutBar` in both Today-bar and Rest-bar modes) and sets `--floating-room` on `<main>` to `${aside.offsetHeight}px`.
- `<main>` uses `pb-[calc(var(--tabbar-h)+var(--safe-bottom)+32px+var(--floating-room,0px))]`, while `<aside>` sits at `bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+8px)]`, leaving a constant `24 px` buffer above the bar.
- Empirical measurements on `/today` (`iphone-webkit`, scrolled to bottom):
  - `390×844` @ 100% text: `asideHeight: 62px`, `--floating-room: "62px"`, `mainPaddingBottom: 150px`, `clearancePx: 24px`.
  - `390×844` @ 200% text (wrapped Today bar): `asideHeight: 170px`, `--floating-room: "170px"`, `mainPaddingBottom: 258px`, `clearancePx: 24px`.
  - `320×568` @ 200% text (wrapped Today bar): `asideHeight: 170px`, `--floating-room: "170px"`, `mainPaddingBottom: 258px`, `clearancePx: 24px`.

LG-1's taller wrapped `ActiveWorkoutBar` interacts seamlessly with `q3f-1-shell`'s `--floating-room` observer — the bottom of `<main>` stays completely unobstructed.

### 2g. Test quality assessment

- **`e2e/logger-stepper-overlap.spec.ts` (strong behavioural spec):** Uses real 2D bounding-rect intersection checks (`stepperProblems`, `restBarProblems`), checks button target sizes (`>= 44 px`), verifies buttons stay inside `<Group>` / bar bounds, checks digit clipping (`scrollWidth - clientWidth <= 1`), and polls `getComputedStyle(document.documentElement).fontSize` + two `requestAnimationFrame`s before measuring (`setText`, lines 113–135). Proven effective by Step 4 break-and-revert (both code reverts trigger immediate targeted failures).
- **`apps/web/src/ui/NumberField.layout.test.tsx` (wiring test only):** As noted in N3, verifies Tailwind class strings in jsdom rather than rendered geometry; appropriate as a companion to the E2E spec.

## Step 3 — Throwaway merge verification

### 3a. Batch-15 merge (`tmp/lg1-b15`, deleted after testing)

Created from `c22a599` and merged in order:

1. `b6d6905` (`q3f-3a-logger`) — **clean merge (0 conflicts)**
2. `3d17c4b` (`q3f-1-shell`) — **clean merge (0 conflicts)**
3. `0ea7fa9` (`q3f-1k-uikit`) — **clean merge (0 conflicts)**
4. `f72cfe0` (`r1-fix`) — **clean merge (0 conflicts)**
5. `1c0a8e6` (`q3f-3d-hub`) — **clean merge (0 conflicts)**

Results on `tmp/lg1-b15` (merge tip `7bc50be`):

- `nice -n 10 npm run build`: **exit 0** (web 1.03 s, SW 44 ms, 330 precache entries).
- `e2e/logger-stepper-overlap.spec.ts` (`iphone-webkit`, load 8.01): **5 passed** (22.5 s).
- Vitest `src/ui/NumberField` + `src/features/training/components/ActiveWorkoutBar` (`--maxWorkers=2`): **2 files, 11 passed** (3.10 s — includes R1's updated `ActiveWorkoutBar.test.tsx`).
- `e2e/ui-refresh-training.spec.ts` (`iphone-webkit`, load 8.25): **23 passed, 3 skipped, 1 failed** (3.0 m).
  - **Failure diagnosis (NOT LG-1):** Test 7 (`e2e/ui-refresh-training.spec.ts:484`, `[TR-3] the finish summary scrolls in the sheet body only: Save and Done stay reachable`) failed at `320x700 200% text` with `Save as new routine` at `viewport ratio 0.7288`. `FinishSummarySheet` renders neither `NumberField` nor `ActiveWorkoutBar` (and the workout is completed, so `ActiveWorkoutSlot` renders `null`). The failure is a cross-branch interaction between `q3f-1k-uikit` (`0ea7fa9`, which added `py-2` to `Button` `sm`/`md` in `apps/web/src/ui/Button.tsx:159-160`, adding 32 px vertical padding per button at 200% text) and `q3f-3a-logger` (`b6d6905`, `FinishSummarySheet.tsx`). **Coordinator heads-up for batch-15 integration.**

### 3b. `q3f-4-body` (`f31c330`) check (`tmp/lg1-q3f4`, deleted after testing)

- Merging `f31c330` on top of `tmp/lg1-b15` conflicted only in `e2e/body-measure.spec.ts` and `e2e/onboarding-flow.spec.ts` (with `q3f-1k-uikit` `0ea7fa9`, unrelated to LG-1). Aborted and created `tmp/lg1-q3f4` from `c22a599` + `git merge --no-edit f31c330` — **clean merge (0 conflicts)** (tip `7df4ef5`).
- Built cleanly (2.87 s) and verified `/targets` `Weekly rate` (`ModeGoalSections.tsx:198`, `unit="%"`) on `iphone-webkit` (load 45.51, 1 passed in 12.4 s):
  - `390×844` @ 100%: `332×46 px`, side-by-side, 0 px overlap/clip
  - `390×844` @ 200%: `276×50 px`, side-by-side (`> 250 px` threshold), 0 px overlap/clip
  - `320×568` @ 100%: `262×46 px`, side-by-side, 0 px overlap/clip
  - `320×568` @ 200%: `206×95 px`, **stacked** (`< 250 px`, buttons `103×44` / `102×44`), 0 px overlap/clip
  - `1440×900` @ 100%: `566×46 px`, side-by-side, 0 px overlap/clip

## Step 4 — Break-and-revert tallies (`Kav1n/lg-1-review`, `desktop-chromium`)

| Step | Spec (`e2e/logger-stepper-overlap.spec.ts`) | Load | Failure details |
|---|---|---|---|
| Revert `NumberField.tsx` → `f76b772` | **3 failed, 2 passed** | 40.47 | Routine reps 6.0 px under `+` (320/200%); rest Custom 13 px clipped (320/200%); equipment `Pairs` 10.0 px under `+` (390 & 320/100%) |
| Restore `NumberField.tsx` → `c22a599` | **5 passed** | 37.16 | — |
| Revert `ActiveWorkoutBar.tsx` → `f76b772` | **2 failed, 3 passed** | 44.95 | Rest bar `Skip` out of bar (390 & 320/200%); Today bar title 21 px of 207 px (390/200%) |
| Restore `ActiveWorkoutBar.tsx` → `c22a599` | **5 passed** | 52.16 | — |

Both production files are directly and reliably guarded by the new E2E spec.

## Step 5 — Static, bundle, and E2E checks on `c22a599`

- `npx prettier --check` (all 5 changed files): **exit 0** (clean).
- Added lines > 120 chars: 11 lines in `NumberField.tsx` / `ActiveWorkoutBar.tsx` (3 comment lines 121–130 chars, 8 Tailwind utility strings); 0 in test files.
- `npm run typecheck`: **exit 0**.
- `LINT_BASE=f76b772c83dddf222f4f58b655fd1d942c559d47 npm run lint:changed`: **exit 0** (4 files clean).
- `npm run check:bundle`: **PASS**, `185.72 KB` gzip (`550.81 KB` raw, **14.28 KB headroom**, matches `docs/notes/LG-1.md`).
- `e2e/training-routines.spec.ts` (`iphone-webkit`, load 43.08): **6 passed** (2.1 m).
- `e2e/settings-general.spec.ts` (`iphone-webkit`, load 43.29): **3 passed** (1.2 m).

## Step 6 — Visual inspection and reviewer screenshots

- Inspected the author's before/after shots in `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ci-batch-b/.shots/LG-1/` (`routine-reps`, `settings-equipment-plate`, `settings-equipment-add`, `rest-custom`, `rest-bar`, `today-bar`).
- Independently captured **51 `iphone-webkit` screenshots** on `c22a599` into `.shots/LG-1-review/` covering `routine-reps`, `equipment-plate`, `equipment-add` (390/320 × light/dark × 100%/200% + 1440 dark 100%), and `rest-custom`, `rest-bar`, `today-bar` (390/320 × light/dark × 100%/200%), and visually inspected representative light/dark/100%/200%/1440 images across all six surfaces.
- **Visual opinion:** The stacked `NumberField` looks **deliberate, balanced, and tidy** in both light and dark themes — centered tabular value (with muted unit) on the top row, crisp hairline bottom divider, and two equal-width 44 px `−` / `+` buttons underneath. The wrapped rest bar (`−15s` / `+15s` / `Skip`) and Today bar (`Upper A · 20:00` above `Resume`) read cleanly at 200% text with zero overlap or clipping. Only `equipment-add` (`Pairs`, `w-36`) looks slightly mismatched in height beside its 44 px neighbours at 1440 px desktop (already addressed by Kavin's 03:45 follow-up decision).

## Step 7 — Confirmation and rating of the 4 logger follow-up items (on `tmp/lg1-b15`)

Measured all 4 items from `docs/notes/LG-1.md` ("Step 5: Still wrong after batch 15") empirically on `tmp/lg1-b15` (`iphone-webkit`, load 47.77):

| # | Item | Verified measurement on `tmp/lg1-b15` | Rating | Rationale |
|---|---|---|---|---|
| 1 | Weight cell clips `1102.5` (`setRow.css:33,196-214`) | Confirmed: `clientWidth 58`, `scrollWidth 62` (**4 px clipped**) at `390×844` 100%; `56` vs `62` (**6 px clipped**) at `320×568` 100% | **Fix before release** (Batch 16) | Silent digit truncation on a logged weight at default 100% text on a standard 390 px iPhone risks misreading load; `data-long` font step-down is tiny and safe. |
| 2 | Sticky logger header at `320×568`, 200% text (`WorkoutLoggerPage.tsx:1568-1570`, `WorkoutKpiStrip.tsx:33`) | Confirmed (worse with `q3f-1k-uikit` `Button` `py-2`): **`headerH 466 px` of `568 px` (82%)**, `kpiH 224 px`, only **102 px** left | **Fix before release** (Batch 16) | WCAG 2.2 AA Reflow / Resize Text blocker: sticky header + KPI strip leaves 102 px for set rows and intercepts taps on rows; unsticking or collapsing KPI strip at short/large-text viewports resolves it cleanly. |
| 3 | Pad exercise name truncates at `390×844`, 200% text (`WorkoutNumberPad.tsx:193`) | Confirmed: summary `"Set 1 · Weight: 1102.5 lb"` untruncated; context `"Barbell Bench Press"` `clientWidth 94` vs `scrollWidth 210` | **Later** (acceptable as-is) | Intentional per `Q3-3-2`: primary line never truncates and secondary context line uses `truncate` cleanly without hurting usability. |
| 4 | Pad `Next` / `Done & ✓` touch borders at `390×844`, 200% text (`WorkoutNumberPad.tsx:352-365`) | Confirmed: `w 76.5 px`, `px-4` = `32 px` each side at 200%! `Done & ✓` has **`0 px` left/right gap**, `scrollWidth 76 > clientWidth 75` (3 lines); `Next` has `2.8 px` gap (2 lines) | **Fix before release** (Batch 16) | `px-4` consumes 64 px of a 76.5 px key at 200% text, causing 1 px horizontal overflow and edge-touching text; reducing key horizontal padding (`px-1.5`) is a trivial 2-line fix. |

## Commands run

All bash commands ran with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4963`. Playwright runs used `nice -n 10`, `timeout`, `--workers=1 --retries=0 --trace=off`.

| Command | Branch / build | Result | Load (1 min) |
|---|---|---|---|
| `git diff --stat f76b772 c22a599` | `Kav1n/lg-1-review` | 5 files (matches note) | — |
| `nice -n 10 npm run build` | `c22a599` (initial & post-restart & post-cleanup) | exit 0 (4.38 s / 2.40 s / 1.97 s, 328 precache) | — |
| `npx playwright test e2e/logger-stepper-overlap.spec.ts --grep "routine editor\|equipment" --project=desktop-chromium` | `/tmp/lg1-42f749b` (`42f749b`, deleted) | 2 failed (reproduced exact 44 px / 36 px / 10 px overlaps) | 48.47 |
| Caller audit + keyboard/a11y + near-threshold monotonicity probes (`desktop-chromium`) | `c22a599` | All 8 callers 0 px overlap; monotonic switch at 154 px; keyboard OK | ~40 |
| Break-and-revert: `NumberField.tsx` → `f76b772` / restored (`desktop-chromium`) | `Kav1n/lg-1-review` | 3 failed, 2 passed / 5 passed | 40.47 / 37.16 |
| Break-and-revert: `ActiveWorkoutBar.tsx` → `f76b772` / restored (`desktop-chromium`) | `Kav1n/lg-1-review` | 2 failed, 3 passed / 5 passed | 44.95 / 52.16 |
| `npx prettier --check` (5 files), `npm run typecheck`, `LINT_BASE=f76b772... npm run lint:changed`, `npm run check:bundle` | `c22a599` | All exit 0; bundle 185.72 KB gzip (14.28 KB headroom) | — |
| `npx playwright test e2e/training-routines.spec.ts --project=iphone-webkit` | `c22a599` | 6 passed (2.1 m) | 43.08 |
| `npx playwright test e2e/settings-general.spec.ts --project=iphone-webkit` | `c22a599` | 3 passed (1.2 m) | 43.29 |
| Capture script → `.shots/LG-1-review/` (`iphone-webkit`) | `c22a599` | 51 PNGs saved & inspected | ~40 |
| `git merge` × 5 (`b6d6905`, `3d17c4b`, `0ea7fa9`, `f72cfe0`, `1c0a8e6`) + `nice -n 10 npm run build` | `tmp/lg1-b15` (deleted) | 0 conflicts; build exit 0 (1.03 s, 330 precache) | — |
| `npx playwright test e2e/logger-stepper-overlap.spec.ts --project=iphone-webkit` | `tmp/lg1-b15` | 5 passed (22.5 s) | 8.01 |
| `cd apps/web && npx vitest run --maxWorkers=2 src/ui/NumberField src/features/training/components/ActiveWorkoutBar` | `tmp/lg1-b15` | 2 files, 11 passed (3.10 s) | — |
| `npx playwright test e2e/ui-refresh-training.spec.ts --project=iphone-webkit` | `tmp/lg1-b15` | 23 passed, 3 skipped, 1 failed (`[TR-3]` FinishSummarySheet — `q3f-1k-uikit` × `q3f-3a-logger`) | 8.25 |
| Step 2f (`--floating-room`) + Step 7 logger probes (`iphone-webkit`) | `tmp/lg1-b15` | 24 px bottom clearance at 100% & 200%; all 4 Step 7 items measured | 37.79 / 47.77 |
| `git merge f31c330` + `nice -n 10 npm run build` + `/targets` weekly-rate probe (`iphone-webkit`) | `tmp/lg1-q3f4` (deleted) | 0 conflicts on `c22a599`; build exit 0 (2.87 s); 1 passed (12.4 s, 0 px overlap across 390/320/1440 × 100%/200%) | 45.51 |
