# LG-1: numbers drawn over plus and minus buttons (Kavin's iPhone report)

Task task_20eb8e7b3df4, branch `Kav1n/lg-1-stepper`. It was cut from `origin/Kav1n/q3f-3b-routines` aa46777, as the
coordinator decided. During the final autosquash, the branch moved onto that branch's newer tip f76b772 (Q3F-3b fix
round 2: only `VolumePreviewPanel.tsx` and the Q3F-3b note, so no overlap with LG-1 files), and the checks were rerun
on that tip. Kavin tested the preview 42f749b on his iPhone: "the number was overlaid on the right side of the
plus and minus". He does not know which screen it was, so every place where a number sits next to plus/minus or
-15s/+15s buttons was measured and photographed.

## Outcome

- **Cause, in one sentence:** `ui/NumberField` kept the value input at a minimum width (4rem, 3rem when compact) inside a
  positioned `relative min-w-0 flex-1` wrapper, so in any field narrower than its two 44 px buttons plus that minimum,
  the input (and its unit) ran under the + button and, being positioned, was painted on top of it.
- **Best match to Kavin's words** (a number drawn over the right side, where + is): the **routine editor Min/Max reps**
  steppers at 42f749b (the value box "100"/"120" runs 58 px past the left edge of +, covering the whole 44 px button,
  at 390 px, 100% text) and the **Settings > Equipment plate rows** ("4 pairs" runs 35.9 px under +, "pairs" drawn
  over it). Both happen at the
  default text size on a 390 px iPhone, which is how he would have tested. The rest Custom popover does the same only
  at 200% text (25 px at 390, 49 px at 320).
- **Fix:** NumberField is a size container; when it is narrower than it needs side by side, the value moves onto its
  own full-width row and the − and + buttons share the row below (both still 44 px tall, now wider). Wide fields look
  exactly as before. One change in `ui/NumberField.tsx` fixes every caller; no feature file is edited.
- Two more problems on the same "number beside buttons" list, both in `ActiveWorkoutBar.tsx` (the bar's own file):
  - the **rest bar's Skip button ran out of the bar** at 200% text (390 and 320 px): the −15s/+15s/Skip group could not
    shrink or wrap. It now wraps onto a full row of its own (`grow`): at 390 px, 200% text, −15s and +15s share a row
    with Skip below; at 320 px, 200% text, they stack right-aligned. On the logger the countdown column keeps its own
    width so it is never squeezed.
    The countdown itself was never drawn over −15s/+15s at 42f749b (measured 0 px overlap in every combination).
  - the **Today floating workout bar** squeezed its title to one letter ("U", 20 px of 204 px) beside Resume at 390 px,
    200% text. The link now has an 8rem basis, so Resume wraps below the title at large text; at 100% text both stay
    on one row.

## Files changed (branch commits)

| Commit | Files |
|---|---|
| `fix(ui): NumberField stacks its value above the buttons when too narrow (LG-1)` | `apps/web/src/ui/NumberField.tsx`, `apps/web/src/ui/NumberField.layout.test.tsx` (new) |
| `fix(training): rest bar buttons and Today bar title fit at 200% text (LG-1)` | `apps/web/src/features/training/components/ActiveWorkoutBar.tsx` |
| `test(e2e): logger-stepper-overlap …` | `e2e/logger-stepper-overlap.spec.ts` (new) |
| `docs(notes): LG-1 …` | `docs/notes/LG-1.md` |

No GoalStep, ModeGoalSections, RoutineEditorView, other NumberField feature files or Q3F-3a files (SetRow, setRow.css,
WorkoutNumberPad, ExerciseSlotCard) were edited. No new ActiveWorkoutBar unit test was added (R1 owns
`ActiveWorkoutBar.test.tsx`; the E2E spec covers the bar).

### NumberField details (`apps/web/src/ui/NumberField.tsx`)

- `STACKED` table (lines 27-60, doc comment then the table at 35-60): three container-query thresholds, the widths the side-by-side layout needs:
  `calc(90px + 4rem)` by default, `calc(90px + 3rem)` when `size="compact"` (with or without a unit), and
  `calc(90px + 5rem)` with a unit. 90 px = two 44 px buttons and the 2 px border. Below the threshold:
  the group wraps, the value wrapper goes first with `basis-full` and a bottom border, both buttons get `flex-1`, the
  input drops its minimum width (it has the whole row, so 200% text cannot push it past the field's edge).
- Root gets `@container`; the value wrapper is no longer `relative`, so even if something did overflow, the buttons
  (later in the DOM) would paint above it.
- Tailwind 4.3.5 compiles `@max-[calc(90px+4rem)]:` to `@container (width < calc(90px + 4rem))` (checked by compiling a
  temporary file in apps/web, then deleted; the class is present in the built CSS).

### Callers checked (width at 390 px, 100% text, after = batch 15 + LG-1)

| Caller | Field | Width | Layout after |
|---|---|---|---|
| RoutineEditorView (rep range, compact) | Min/Max reps | grid column ≥ 8.5rem (3b) | side by side when the column is ≥ 138 px, stacked below |
| RestPresetControl (rest Custom popover, unit s) | Rest timer (seconds) | 254 px | side by side at 100%; stacked at 200% |
| ExerciseDetailView (unit s) | Rest timer (seconds) | 332 px | side by side (unchanged) |
| TrainingSettingsSection (unit s) | four rest defaults | 332 px | side by side (unchanged) |
| EquipmentSettingsSection plate rows (unit pairs, w-44 from 3b) | Pairs of N kg plates | 176 px | side by side at 100% (threshold 170 px); stacked at 200% |
| EquipmentSettingsSection add plate (no unit; w-36 until the fix round, now w-40) | Pairs | 160 px (was 144 px) | side by side at 100% from 320 to 1440 px (threshold 154 px); stacked at 320 px / 200% text, where it is 206 px of a 218 px threshold. Fix round, below |
| ModeGoalSections (targets, unit %) | Weekly rate | 332 px | side by side (unchanged) |
| GoalStep (onboarding, unit %) | Weekly rate | 326-358 px | side by side (unchanged) |

The Equipment add-plate "Pairs" field is the one caller whose 100% look changes: at 42f749b and at the 3b tip its input
box runs 10 px under + (the digit stays visible, but the input covers the left of the + tap area), so stacking it is
the fix. Kavin chose side by side instead (2026-12-09), so the fix round widens it to `w-40` (see "Fix round
(Kavin's add-plate decision)" below); its 100% look is now the same as before LG-1, without the overlap.

## Proof

### New E2E spec `e2e/logger-stepper-overlap.spec.ts`

Five tests, each over 390x844 and 320x568 with 100% and 200% text (root font size set to 200% and confirmed with a
poll on the computed size): routine editor reps, rest Custom popover (opened from the keyboard: a mouse press opens
the menu and its release can pick the item under the pointer at 200% text), rest timer bar, equipment plate and
add-plate steppers, Today workout bar title. A stepper problem is the value's box (input, wrapper, unit) sharing pixels
with a button, a button outside the group, a button under 44 px, or clipped digits.

Same spec file, both builds, one project at a time, 2 workers:

| Build | iphone-webkit | desktop-chromium |
|---|---|---|
| 42f749b (preview Kavin tested) | **5 failed** (load 29.7) | **5 failed** (load 28.9) |
| merge b799d9a (batch 15 + LG-1) | **5 passed**, 33.4 s (load 41.9) | **5 passed**, 14.7 s (load 39.4) |
| branch tip c55b55e (LG-1 on f76b772) | see checks table | see checks table |

Failures at 42f749b (webkit; chromium within 0.1 px):

- routine Min/Max reps: value box under the whole 44 px + at 100% text (390 and 320 px), 26 px at 200%;
- rest Custom popover: 25.1 px at 390 px / 200%, 44 px (whole button) at 320 px / 200%;
- rest bar: "Skip" runs out of the bar at 390 and 320 px, 200% text;
- Equipment: every plate row 35.9 px under + and the add-plate "Pairs" 10 px, at 100% text (390 and 320);
- Today bar: title squeezed to 20 px of 204 px beside Resume at 390 px / 200% (chromium 21 of 207).

The overlap is measured as a 2D rectangle intersection, capped at the button width, so "44 px" means the + is fully
covered. Logs: `.shots/LG-1/logs/lg1-spec-before-final-*.log` and `lg1-spec-merge-*.log`. The probe numbers in
`probe-*.log` taken at 200% text are sometimes read before WebKit finishes re-laying out (for example an equipment
field logged at 176 px while its picture shows the stacked field); the spec polls the computed root size first, so
trust the spec and the pictures over those probe lines.

### Unit test

`apps/web/src/ui/NumberField.layout.test.tsx` (6 tests): container class, stacking classes per variant (default,
compact, unit, compact with unit), the input's stacked `min-w-0`, the unpositioned wrapper, 44 px buttons and order.

Checks on the branch (code tip d8c528a before the lint fixes, c55b55e after; c55b55e differs only in the two test
files):

| Check | Result |
|---|---|
| `npx prettier --check` (4 changed files) | clean |
| `npm run typecheck` (workspaces, root, e2e) | exit 0 (d8c528a and again after the lint fixes) |
| `LINT_BASE=origin/Kav1n/q3f-3b-routines npm run lint:changed` | first run: 10 errors in the 2 new test files (non-null assertions, one needless `as never`, one needless `??`) plus the temporary probe; fixed and squashed into their commits; rerun at c55b55e: exit 0, 4 files |
| vitest `NumberField.layout.test.tsx`, `components.test.tsx`, `ActiveWorkoutBar*` (`--maxWorkers=2`) | 3 files, 28 tests passed; `NumberField.layout.test.tsx` 6 passed again after the lint fix |
| `npm run build` | exit 0 (d8c528a and c55b55e) |
| `npm run check:bundle` | PASS, within 200 KB gzip (14.28 KB headroom) |
| `e2e/logger-stepper-overlap.spec.ts` at c55b55e | iphone-webkit 5 passed (32.8 s); desktop-chromium 5 passed (16.3 s) |
| `e2e/training-setrow-reflow.spec.ts` (chromium) | 1 passed |
| `e2e/training-logger.spec.ts` (chromium) | 5 passed |
| `e2e/training-routines.spec.ts` (chromium) | 6 passed |
| `e2e/training-rest-estimate.spec.ts` (chromium) | 3 passed |
| `e2e/settings-general.spec.ts` (chromium) | 3 passed |
| `e2e/ui-refresh-training.spec.ts` (chromium, covers the active session bar) | 27 passed |

No full CI or full E2E was run (targeted checks only, per the server CPU rules).

## Pictures

`.shots/LG-1/index.html` lists, for each place, before (42f749b) and after (batch 15 + LG-1, merges b799d9a and b7633f7) at
390 and 320 px, light and dark, 100% and 200% text, on iphone-webkit. Measurements behind them:
`.shots/LG-1/before/probe-before.log` and `.shots/LG-1/after/probe-after.log` (later lines win where a combination
was re-run).

Gaps: the number pad (`pad-weight`) at 320x568 with 200% text is not captured in either build. At that size the sticky
logger header is 434 px of the 568 px viewport and intercepts the tap on the weight cell even when the cell is
scrolled to the centre (Playwright: "<div class=\"flex min-w-0 flex-1 flex-col gap-px px-3 py-1 @max-[20rem]:flex-row
…\"> intercepts pointer events", the KPI strip). `logger-viewport__320-*-200__after.png` shows the whole viewport. The pad
and its nudge strip are captured at every other combination.

## Step 5: logger recheck, 42f749b against batch 15

Batch 15 = local `Kav1n/q3f-3a-logger` b6d6905 (Q3F-3a) + Q3F-3b (aa46777, the LG-1 base). Compared on the set rows, the
number pad with its nudge strip, the rest bar and the rest popover pictures at 42f749b and merge b799d9a.

Fixed by batch 15:

- Set rows at 200% text: at 42f749b they stack into a jumble; Q3F-3a's staged grid (`setRow.css` stages 0-3) lays them
  out cleanly at 390 and 320 px.
- Routine editor rep range (Q3F-3b: compact fields in a grid column of at least 8.5rem) and the Equipment plate rows
  (Q3F-3b Q3-1-10: `w-44`, unit field `min-w-0`) at 100% text. NumberField itself still overlapped in narrower
  callers at 200% (popover, plate rows, add-plate), which LG-1 fixes.
- Pad nudge strip (−5, −2.5, +2.5, +5): no overlap at 42f749b or batch 15; at 200% text the four keys still fit
  one row at 390 px.
- Pad heading at 200% text: at 42f749b it shows only "Barbe…"; batch 15 shows "Set 2 · Weight" in full, with the
  exercise name on a quieter second line.

Still wrong after batch 15 (not fixed in LG-1; these are Q3F-3a files):

1. **Weight cell clips long values.** A seeded 1102.5 lb set shows "1102.5" clipped by 4 px at 390x844 and 6 px at
   320x568, 100% text (`scrollWidth > clientWidth` on `.set-row-cell`), the same at 42f749b. Cause:
   `apps/web/src/features/training/logger/setRow.css:196-214` (`.set-row-cell`: `white-space: nowrap; overflow: hidden`,
   600 weight, `--text-base`) inside the weight column `minmax(3.5rem, 1fr)` (`setRow.css:33` and the matching lines of
   stages 1-3). Suggested fix: a `data-long` attribute from `SetRow.tsx` (weight cell at lines 602 and 634) when the
   formatted value has 6+ characters, and `font-size: var(--text-sm)` with `letter-spacing: -0.01em` for it, or a
   `4rem` minimum for the weight column. Rare in kg, likelier in lb.
2. **Sticky logger header covers the rows at 320x568, 200% text.** The header
   (`WorkoutLoggerPage.tsx:1568-1570`, `sticky top-0`, with the KPI strip from `WorkoutKpiStrip.tsx:33` inside) is
   434 px of 568 px, leaving about 134 px for the sets and the docked pad. Suggested fix: below a height or container
   threshold at large text, make only the title row sticky and let the KPI strip scroll away (or collapse it into one
   line), so the header stays under about a third of the viewport.
3. **Pad exercise name truncates at 200% text** ("Barbell …" at 390 px): the context line
   `WorkoutNumberPad.tsx:193` is `truncate` by design (Q3-3-2: the "Set 2 · Weight" line is never truncated, the
   exercise name may be). Acceptable; if wanted, allow two lines (`line-clamp-2`) instead.
4. **"Next" and "Done & ✓" fill their keys edge to edge at 200% text** (390 px, both builds; the text touches the
   key borders and "Done & ✓" wraps to two lines). `WorkoutNumberPad.tsx:352-365` (b6d6905), `size="md"` buttons in
   the narrow fourth column. Suggested fix: `px-1` with `text-center` and `[overflow-wrap:anywhere]` on both, or the
   shorter label "Done" with the ✓ icon and an aria-label at large text, so the labels keep an inner margin.

The rest countdown never sat over −15s/+15s in either build (0 px in every combination); the Skip overflow and the
Today title are fixed in LG-1, not in batch 15.

## Notes

- A real iPhone's root font follows Dynamic Type (`apps/web/src/ui/tokens.css:1031`,
  `@supports (font: -apple-system-body)`): 17 px at the default size, while Linux WebKit uses 16 px. All rem-based
  widths are 6% wider on the phone; the NumberField thresholds are rem-based too, so the stacking point moves with
  them. At 17 px the Equipment plate rows (w-44 = 187 px, threshold 175 px) stay side by side.
- SHAs: preview 42f749b; base `origin/Kav1n/q3f-3b-routines` aa46777; batch-15 logger: the local
  `Kav1n/q3f-3a-logger` had moved from 5edc7ae to **b6d6905** (5edc7ae plus its docs-only note commit; it is also on
  origin), so b6d6905 was used. The after pictures come from detached merges of the LG-1 commits (then on aa46777) with
  b6d6905, never pushed: b7633f7 (most places) and b799d9a (the final rest-bar buttons row; set rows and rest bar
  re-shot there). NumberField is identical in both. Branch tip: c55b55e on f76b772, plus this note's commit.

## Commands (load average = 1/5/15 min at start unless stated)

All in bash with the nvm prelude and `E2E_PORT=4957`, Playwright with `--workers=2 --trace=off`, under `nice -n 10`.

| Command | Result | Load |
|---|---|---|
| `git switch --detach 42f749b; npm run build` + final spec as a temp copy, iphone-webkit then desktop-chromium | 5 failed / 5 failed | 29.7 / 28.9 |
| merge b799d9a: `npm run build`; probe (`LG1_ONLY=logger,rest-bar`, 8 combos) | pictures taken; header 434 px of 568 at 320/200 | 35.6 |
| merge b799d9a: spec iphone-webkit / desktop-chromium | 5 passed (33.4 s) / 5 passed (14.7 s) | 41.9 / 39.4 |
| earlier, merge b7633f7: spec with the 2D check, iphone-webkit / desktop-chromium | 5 passed (55 s) / 5 passed (29.6 s) | 50 / 49.8 |
| earlier, 42f749b: first spec version (horizontal check) iphone-webkit / desktop-chromium | 5 failed / 5 failed | 63 / 57.8 |
| probes for the before and after pictures (several `LG1_ONLY` passes, iphone-webkit) | 190 pictures | 35-63 |
| tip: prettier, typecheck, lint:changed, vitest, build, check:bundle | see checks table | 24-27 |
| tip c55b55e: the seven E2E specs in the checks table, one file at a time | all passed | 25-37 |
| `python3 lg1_index.py .shots/LG-1` (scratch script, not in the repo) | `index.html`, 190 pictures | - |

Logs kept in `.shots/LG-1/logs/` (spec runs before and after) and `.shots/LG-1/{before,after}/probe-*.log`.

## Open issues and follow-ups

1. ~~Equipment add-plate "Pairs" (w-36) stacks at 100% text.~~ **Done in the fix round:** Kavin chose side by side,
   and the field is now `w-40` (`EquipmentSettingsSection.tsx:593`). It is side by side at 100% text from 320 to
   1440 px and stacks only at large text where it is narrower than its threshold.
2. **Sticky logger header at 320x568, 200% text** (Step 5, item 2): 434 px of 568 px. Batch 16 candidate for the
   Q3F-3a files' owner; it also blocks the pad pictures at that size.
3. **Weight cell clips 6-character values** such as 1102.5 lb (Step 5, item 1). Batch 16, `setRow.css` / `SetRow.tsx`.
4. **Pad "Next" / "Done & ✓" labels touch the key edges at 200% text** (Step 5, item 4).
5. The Today bar title (msg_42547d2133fe) is **fixed in this branch** (`ActiveWorkoutBar.tsx`, the idle link's
   `flex-[1_1_8rem]`), so it does not need to go to batch 16.
6. Merging: LG-1 touches `ui/NumberField.tsx` and `ActiveWorkoutBar.tsx`. Q3F-3a does not touch either (merge b799d9a
   had no conflicts). R1 edits `ActiveWorkoutBar.test.tsx` only; LG-1 adds no test there.
7. Probe numbers taken at 200% text can be stale (see Proof). A future probe should poll the computed root font size
   and wait for the target's layout to change before measuring, as the spec does.

## Fix round (Kavin's add-plate decision)

Task task_e4285223d4ea. Kavin decided on 2026-12-09 at 03:45 UTC that the Settings > Equipment "Add plate" Pairs field
stays side by side, with the value between minus and plus, and is widened rather than stacked. The fix round is two
commits on top of c22a599: `fix(training)` 2bcfa90 and `test(e2e)` cf7a1c4, then this note.

### Change

`apps/web/src/features/training/settings/EquipmentSettingsSection.tsx:593`: the add-plate Pairs `NumberField` goes from
`w-36` (144 px) to **`w-40`** (160 px), with a short comment giving the reason. `NumberField.tsx` and its thresholds
are unchanged. With no unit, the field needs 90 px + 4rem = 154 px to sit side by side.

### Why w-40 and not w-44

Both widths clear 154 px. They differ on a real iPhone, where the root font is 17 px (Dynamic Type default,
`tokens.css:1031`) and every rem width is 6% wider. To check this, the iphone-webkit probe set the root to 17 px and
tried both classes on the live page at 390 px:

| Pairs class | Width at 17 px root | Plate weight and Pairs at 390 px |
|---|---|---|
| `w-40` | 170 px (threshold 158 px) | **one line** (Plate weight 31-167, Pairs 175-345) |
| `w-44` | 187 px | Pairs **wraps to its own line** (31-218), Add plate beside it |

At a 16 px root, both keep the two fields on one line at 390 px. Only `w-40` also does on the phone. `w-44` would match
the plate rows above (:561), but those rows are laid out with `justify-between` inside their cards, so the add-plate
field never lined up with them anyway.

### Layout after (iphone-webkit, 16 px root; numbers from `.shots/LG-1-fix/after/probe-after.log`)

| Width, text | Pairs | Row (Plate weight, Pairs, Add plate) |
|---|---|---|
| 1440, 100% | side by side, 160 px | all three on one line |
| 390, 100% | side by side, 160 px | Plate weight and Pairs on one line; Add plate on the line right below |
| 320, 100% | side by side, 160 px | Plate weight; then Pairs; then Add plate right under it. At c22a599, Add plate sat beside the stacked Pairs; at 160 px it no longer fits beside it (189 + 8 + 105 > 291 px) |
| 320, 200% | stacked (fallback), 206 px wide, under its 218 px threshold | each control on its own line |
| 390, 200% | side by side, 276 px | each control on its own line |

At 200% text the fields grow to full width. No row and no page scrolls sideways (row `scrollWidth` equals
`clientWidth` everywhere). Every input and button is at least 44 px tall. Taps, back links and the place of Add plate
are unchanged.

### Proof

The new test in `e2e/logger-stepper-overlap.spec.ts` is "equipment add-plate Pairs stays side by side at 100% text
from 320 to 1440 px". At 320, 390 and 1440 px with 100% text it checks:

- −, the input and + share one row (their vertical centres are within 2 px);
- the input does not run under either button;
- the add-plate row and the page have no horizontal overflow;
- every control in the row is at least 44 px tall;
- Add plate starts at most 16 px below the fields.

At 320 px with 200% text the field may stack, and the existing `stepperProblems` overlap, cut-off and 44 px checks
apply.

| Build | desktop-chromium | iphone-webkit |
|---|---|---|
| c22a599, final spec as a temporary copy | **1 failed**, 5 passed (load 41.1): "Pairs is stacked, not side by side" at 320, 390 and 1440 px | **1 failed**, 5 passed (load 44.8): same three lines |
| tip cf7a1c4 | **6 passed**, 30.7 s (load 56.0) | **6 passed**, 57.0 s (load 58.1) |

Logs are in `.shots/LG-1-fix/logs/`.

### Checks (tip cf7a1c4)

| Command | Result | Load (1/5/15) |
|---|---|---|
| `npx prettier --check` on the 2 changed files | clean | 76.0 55.1 32.5 |
| added lines over 120 characters | 0 | - |
| `npm run typecheck` | exit 0 | 75.3 56.3 32.7 |
| `LINT_BASE=f76b772 npm run lint:changed` | exit 0 (5 files) | 60.3 55.7 34.2 |
| `npx vitest run --maxWorkers=2 src/features/training/settings src/ui/NumberField.layout.test.tsx` (apps/web) | 1 file, 6 tests passed. `src/features/training/settings` has no test files | 58.5 55.8 35.0 |
| `npm run build` | exit 0 | 58.9 56.0 35.3 |
| `npm run check:bundle` | PASS, gzip **185.72 KB**, the same as c22a599 (change 0.00 KB; Tailwind already had `w-40`) | - |
| `e2e/logger-stepper-overlap.spec.ts` desktop-chromium | 6 passed | 56.0 55.5 35.5 |
| `e2e/logger-stepper-overlap.spec.ts` iphone-webkit | 6 passed | 58.1 56.0 36.4 |
| `e2e/settings-general.spec.ts` iphone-webkit | 3 passed | 60.7 56.7 37.7 |
| `e2e/training-routines.spec.ts` iphone-webkit | 6 passed | 66.2 58.8 39.5 |

All Playwright runs used `nice -n 10 --workers=1 --retries=0 --trace=off`, one spec file per run. Other commands:

- `git fetch`, then a check that HEAD equals `origin/Kav1n/lg-1-stepper` (c22a599);
- builds at c22a599 and at the tip, exit 0;
- the probe measurements (16 px and 17 px roots, simulated widths), load 33-40;
- the before and after picture captures on iphone-webkit, load 39-68.

The server load was high (16 vCPUs, load 33-76) because of other work.

### Pictures

`.shots/LG-1-fix/index.html` shows, for each case, the Plates section (the plate list and the add-plate row) before
(c22a599) on the left and after on the right. The cases are 390 and 1440 px in light and dark, plus 320 px at 100% and
200% text in light. All were taken on iphone-webkit at device scale 3, the same capture as `.shots/LG-1/`. Before each
section picture, the sticky page header, the tab bar and the skip link were hidden, because they otherwise sit over
the tall section. The single pictures are in `before/` and `after/`, the pairs in `side-by-side/`.
