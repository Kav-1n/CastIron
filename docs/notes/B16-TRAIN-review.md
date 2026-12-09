# B16-TRAIN Review

- **Reviewed branch:** `origin/Kav1n/b16-train` at `0c43ebb` (4 commits on `refs/coord/batch15b` = `8a02a8b`, 14 files)
- **Review branch:** `Kav1n/b16-train-review` (review note only; zero app or test edits)
- **Reviewer:** Antigravity (`gemini-4-neon`)
- **Date:** 2026-12-09
- **Verdict:** **PASS WITH NITS**
- **Counts:** 0 blocking, 0 major, 0 minor, 4 nits

## Findings

1. **[nit] `docs/notes/B16-TRAIN.md:3`** — Author note says `Worker: Antigravity (gemini)`, but B16-TRAIN ran on
   `claude-opus-5-5`.
   - *Suggested fix:* Update worker attribution in `docs/notes/B16-TRAIN.md:3` to `claude-opus-5-5`.
2. **[nit] `apps/web/src/features/training/logger/stickyFit.ts:4`** — Comment line is 121 chars (1 over 120). Four
   Tailwind `className` lines (`WorkoutLoggerPage.tsx:1570`, `WorkoutNumberPad.tsx:180`, `NumberField.tsx:73,131`)
   and prose in `docs/notes/B16-TRAIN.md` also exceed 120 chars; Prettier passes on all code/test files.
   - *Suggested fix:* Wrap the comment at `stickyFit.ts:4` next time the file is touched.
3. **[nit] `apps/web/src/features/training/logger/SetRow.tsx:154-161`** — `weightLengthStep` steps 6-char weights
   (`1102.5`, `1002.5`) to `--text-sm` (14 px) at all viewport widths, including wide desktop (`>= 1024 px`) where
   the cell has ample room. Harmless and avoids JS resize observers; 14 px tabular-nums remains clear.
   - *Suggested fix:* Keep as-is unless full-size desktop parity is desired later.
4. **[nit] `apps/web/src/ui/NumberField.tsx:130-145`** — In `forced-colors: active`, `<Group>` draws a crisp
   `2px solid` ring at `offset=2px`, while the inner `<Input>` also keeps a secondary `2px solid` UA focus outline
   (same `<Input>` as on `8a02a8b`).
   - *Suggested fix:* Optional follow-up: test `forced-colors:outline-transparent` on `<Input>` if a single ring is
     preferred.

### Pre-existing / follow-up observations (not defects in B16-TRAIN)

- **Keypad sheet height at `320x568` / `200%` (`iphone-webkit`):** In `.shots/B16-TRAIN-review/pad-320-200.png`,
  the fixed `WorkoutNumberPad` is `677 px` tall (`top = -109 px` above the 568 px viewport), clipping the top of
  `"Set 1 · Weight: ..."` and leaving no room above the sheet. This is pre-existing on `8a02a8b` (`fixed bottom-0`
  without a `max-h` + `overflow-y-auto` cap); B16-TRAIN only widened the action column horizontally and actually
  reduced wrapping on `Done & ✓`. Worth a separate follow-up ticket.
- **`targets-editor.spec.ts:453`/`:589` failure:** Reproduces identically on `8a02a8b` (`Lightly active` radio
  card `bottom 637 > 569` at `320x568 @ 200%`); unrelated to B16-TRAIN.
- **Author screenshot omission:** `.shots/B16-TRAIN/after/` includes `pad-390x844-200.png` but omits a `320x568`
  pad capture, though `docs/notes/B16-TRAIN.md` reports `320x568` gaps. We captured
  `.shots/B16-TRAIN-review/pad-320-200.png` and independently confirmed the exact `15.3 / 12.5 px` gaps.

## Deep review (2a-2f)

### 2a. K80 — Long weight values (`SetRow.tsx`, `setRow.css`)

- `weightLengthStep(text)` maps trimmed length: `<= 4` -> `undefined` (unchanged), `5` -> `'pad'` (halves
  `padding-inline` from `0.25rem` to `0.125rem`, keeps `--text-base` 16 px), `6` -> `'sm'` (`--text-sm`, 14 px),
  `7` -> `'xs'` (`--text-xs`, 12 px), `8+` -> `'2xs'` (`--text-2xs`, 11 px).
- Applied on both the coarse-pointer `<button>` (`SetRow.tsx:613`, `weightDisplay`) and the desktop `<input>`
  (`SetRow.tsx:633`, `weightText`).
- **Verified values:** `1102.5` (lb) and `1002.5` (kg) both get `data-long="sm"` and fit cleanly at `390x844` and
  `320x568` on both Chromium and WebKit. Short weights (`99.5`, `100`, `102.5`, `-22.5` / `−22.5`) keep the 16 px
  base font (matching the Reps cell beside them); `102.5` and `−22.5` use `'pad'` only, which also fixes desktop
  `<input>` clipping at 320 px.
- **At 200% text:** Every step uses `--text-*` rem tokens, so `data-long="sm"` scales proportionally
  (`0.875rem = 28 px`), and `setRow.css` Stage 3 (`<= 13.75rem`) switches `.set-row-cell` to
  `flex: 1 1 auto; width: auto; max-width: 100%`, preventing clipping at large text sizes.

### 2b. K81 — Logger sticky header (`stickyFit.ts`, `WorkoutKpiStrip.tsx`, `WorkoutLoggerPage.tsx`)

- `WorkoutLoggerPage.tsx` has **only 1 changed line** (`1570`): adding `data-[sticky-fit=tall]:static` to
  `<header>`. No imports or hooks were added to `WorkoutLoggerPage.tsx`; `WorkoutKpiStrip` calls
  `useStickyFit(rootRef)` on its ancestor `<header>`.
- `stickyFit.ts` uses `STICKY_MAX_SHARE = 1 / 3` (`height > viewport * (1/3)` -> `tall` -> `static`, else `fits`
  -> `sticky`), observes header resizes with `ResizeObserver` plus window `resize` / `visualViewport` resize, and
  cleans up `dataset.stickyFit` and listeners on unmount.
- **Dynamic change without reload (live browser probe on `desktop-chromium`):**
  - `390x844 @ 100%`: header `119 px` / `844 px` -> `data-sticky-fit="fits"`, `position: sticky`
  - `390x844 @ 200%` (live `documentElement.style.fontSize = '32px'`): `377 px` / `844 px` -> `tall`, `static`
  - `844x390 @ 100%` (landscape rotation): `119 px` / `390 px` -> `fits`, `sticky`
  - `320x568 @ 100%`: `176 px` / `568 px` -> `fits`, `sticky`
  - `320x568 @ 200%`: `434 px` / `568 px` -> `tall`, `static`
  - Zero oscillation observed across repeated toggles (switching `sticky` <-> `static` does not alter height).
- **UX trade-off:** At `200%` text (`320x568` and `390x844`), Finish and Back scroll off-screen with the 377-434 px
  header. Keeping a 406-434 px header sticky leaves only ~134 px at `320x568` and covers active sets; letting it
  scroll is the right call for WCAG 1.4.4/1.4.10 and matches Food's phone header. Finish and Back stay reachable by
  scrolling to top (a future option could separate a ~48 px action bar from the scrolling KPI strip).

### 2c. K82 — Keypad `Next` and `Done & ✓` labels (`WorkoutNumberPad.tsx`)

- Adds `@container` on the pad root (`WorkoutNumberPad.tsx:180`), `@max-[16rem]:grid-cols-5` on the keypad grid
  (`:287`), `@max-[16rem]:col-span-2` on the action column (`:340`), and `@max-[16rem]:px-1!` on `+/−`, `Next`,
  and `Done & ✓` (`:349,:358,:369`).
- **Live measurement (`iphone-webkit`, `320x568 @ 200%`, `.shots/B16-TRAIN-review/pad-320-200.png`):**
  - `Next`: `101.6 x 124 px`, 1 line, `15.3 / 15.3 px` horizontal gaps, `43 / 43 px` vertical gaps, no overflow.
  - `Done & ✓`: `101.6 x 124 px`, 2 lines, `12.5 / 12.5 px` horizontal gaps, `23.8 / 23.8 px` vertical gaps,
    `scrollHeight === clientHeight = 122 px`, zero clipping.
  - Digit keys (`col-span-3` of 5 cols): `(272 - 48) / 5 = 44.8 px` wide (`>= 44 px` target) and `>= 52 px` tall.
- At `100%` text (`390 px` = `24.375rem`, `320 px` = `20rem`, both `> 16rem`), the 4-column layout is unchanged.

### 2d. LG-1 review N1-N3 (`NumberField.tsx`, `NumberField.layout.test.tsx`, `logger-stepper-overlap.spec.ts`)

- **N1:** `STACKED.compactUnit` adds a dedicated `@max-[calc(90px+4rem)]` breakpoint for `size="compact"` with a
  `unit` (routine editor timed-set Duration `"s"`). Verified by `logger-stepper-overlap.spec.ts` ("routine editor
  compact Duration with a unit never clips its digits from 140 to 200 px") on both Chromium and WebKit.
- **N2:** Documented clearly on `STACKED` (`NumberField.tsx:47-51`). Verified in live DOM on `/settings` Equipment:
  both `Decrease Pairs` and `Increase Pairs` have `tabIndex = -1` and descriptive `aria-label`s, so Tab skips the
  steppers and lands directly on the `Pairs` `<input>` (WCAG 2.4.3 and 1.3.2 satisfied).
- **N3:** Added real-browser E2E coverage in `e2e/logger-stepper-overlap.spec.ts` while keeping and extending
  `apps/web/src/ui/NumberField.layout.test.tsx`.

### 2e. LG-1 fix-check N1-N2 (`NumberField.tsx` inset outline frame & callers)

- Replacing `border` with inset `outline` (`-outline-offset-1 outline-1 outline-line-control`, invalid
  `-outline-offset-2 outline-2 outline-danger`, focus `data-[focus-visible]:outline-2` + `outline-offset-2` +
  `outline-focus`) keeps `<Group>` at exact `44 px` height, aligning `Pairs` with `Plate weight` within `0.5 px`.
- **Verified CSS cascade in `apps/web/dist/assets/*.css`:** `.outline-danger` (`@45923`) and
  `.outline-line-control` (`@46020`) precede `.hover\:outline-line-strong:hover` (`@52347`), which precedes
  `.data-\[focus-visible\]\:outline-*` (`@55652-55844`). Keyboard focus always wins over normal, hover, and
  invalid states.
- **Measured focus rings (live browser on `/settings` Equipment `Pairs`):**
  - Light (`numberfield-focus-light.png`): `2px solid rgb(96, 70, 184)` at `offset=2px` on `rgb(243, 245, 248)` ->
    **6.78:1** contrast (`>= 3:1` WCAG 1.4.11).
  - Dark (`numberfield-focus-dark.png`): `2px solid rgb(196, 181, 253)` at `offset=2px` on `rgb(14, 17, 22)` ->
    **10.74:1** contrast.
  - Forced colors (`numberfield-focus-forced-colors.png`): unfocused `1px solid rgb(0, 0, 0)` at `offset=-1px`;
    focused `2px solid rgb(0, 0, 0)` at `offset=2px` (clearly visible edge and ring; see N4 for inner `<Input>`).
- **Caller screens at 390 px:** Verified `Targets` (`Weekly rate` NumberField + Manual card, `0 px` overflow,
  `targets-390.png`), `Body` (`Log weigh-in` sheet, `0 px` overflow, `body-390.png`), `Equipment` (`Pairs` +
  `Plate weight`), and `Routines` (`Duration` compact stepper). All clean.

### 2f. Test quality & honesty

- No existing assertions were loosened in `e2e/logger-stepper-overlap.spec.ts`, `e2e/training-logger.spec.ts`, or
  `e2e/training-setrow-reflow.spec.ts`; `e2e/support/**` is completely untouched.
- `openAt` in `e2e/training-logger.spec.ts` installs an init script that handles null `document.documentElement`
  via `MutationObserver`, disconnects once `document.body` exists, and asserts computed `fontSize === 16 * scale`.
- All three new E2E suites fail deterministically when their corresponding fix is undone (Step 3 below).

## Step 3 — Break and revert proofs

Each proof undid one change, rebuilt `apps/web`, ran the targeted spec with `--workers=1 --retries=0 --trace=off`,
restored with `git checkout -- <file>`, rebuilt, and confirmed pass. Final `git diff 0c43ebb --stat` was empty.

- **3a (K81):** Undid `data-[sticky-fit=tall]:static` on `WorkoutLoggerPage.tsx:1570`; ran
  `e2e/training-logger.spec.ts -g "K81 at 320x568"` on `desktop-chromium`.
  - Broken (load `67.58, 71.90, 71.43`): **FAIL** at `training-logger.spec.ts:1037` (`room for the sets at set 1:
    Expected >= 284, Received 134.34375`).
  - Restored (load `68.93, 71.82, 71.42`): **PASS** (1 passed, 21.6s).
- **3b (K82):** Undid `@max-[16rem]:grid-cols-5`, `@max-[16rem]:col-span-2`, and `@max-[16rem]:px-1!` in
  `WorkoutNumberPad.tsx`; ran `e2e/training-logger.spec.ts -g "390x844 at 200%"` on `iphone-webkit`.
  - Broken (load `71.35, 72.24, 71.58`): **FAIL** at `training-logger.spec.ts:1118` (`Next label gap 2.8 / 2.8 px`,
    `Done & ✓ label gap 0.0 / -0.0 px`, `Done & ✓ overflows its key`).
  - Restored (load `70.23, 71.90, 71.49`): **PASS** (1 passed, 21.8s).
- **3c (K80):** Undid `data-long={weightLengthStep(...)}` in `SetRow.tsx`; ran
  `e2e/training-setrow-reflow.spec.ts -g "K80"` on `desktop-chromium`.
  - Broken (load `70.31, 71.53, 71.36`): **FAIL** at `training-setrow-reflow.spec.ts:243` (6 clips: `1102.5` and
    `1002.5` need `54.0 px`, `102.5` needs `44.0 px` in `42.0 px` at 390 and `40.0 px` at 320).
  - Restored (load `67.44, 70.85, 71.14`): **PASS** (1 passed, 11.4s).

## Step 4 — NAV-B merge fit

- Created throwaway branch `tmp/b16-train-nav-b` from `0c43ebb` and merged `origin/Kav1n/nav-b-back` (`b03065d`).
- **Conflicts:** **0** (`Auto-merging apps/web/src/features/training/logger/WorkoutLoggerPage.tsx`; NAV-B edits
  lines 1573+ inside `<header>`, right below B16-TRAIN's single changed line `1570`).
- **Typecheck & build (load `64.20, 69.79, 70.78`):** `npm run typecheck` **PASS**, `npm run build` **PASS**.
- **Merged E2E:**
  - `e2e/training-logger.spec.ts` (`iphone-webkit`, load `40.52, 59.41, 66.85`): **19 passed, 0 failed, 3 skipped**
    (3.4m).
  - `e2e/nav-back.spec.ts` (`desktop-chromium`, load `42.55, 50.84, 61.92`): **10 passed, 0 failed, 1 skipped**
    (2.5m).
- Switched back to `Kav1n/b16-train-review` (`0c43ebb`) and deleted `tmp/b16-train-nav-b`.

## Step 5 — E2E results on reviewed tip (`0c43ebb`)

All runs used `E2E_PORT=4990`, `nice -n 10`, `timeout`, `--workers=1 --retries=0 --trace=off`, one spec and one
project per run, against a single production build.

| Project | Spec (`e2e/`) | Load before | P | F | S | Time | Notes |
|---|---|---|---:|---:|---:|---|---|
| chromium | `training-setrow-reflow.spec.ts` | `74.95, 72.35, 62.57` | 2 | 0 | 0 | 15.6s | Clean |
| chromium | `logger-stepper-overlap.spec.ts` | `70.67, 71.53, 62.46` | 7 | 0 | 0 | 50.6s | Clean |
| chromium | `training-logger.spec.ts` | `73.87, 72.10, 63.16` | 17 | 0 | 5 | 4.2m | 5 coarse skips |
| chromium | `ui-refresh-training.spec.ts` | `86.91, 79.11, 68.11` | 27 | 0 | 0 | 5.4m | Clean |
| chromium | `training-routines.spec.ts` | `74.62, 74.93, 69.47` | 6 | 0 | 0 | 1.3m | Clean |
| chromium | `body-measure.spec.ts` | `66.96, 72.92, 69.24` | 18 | 0 | 0 | 1.3m | Clean |
| chromium | `targets-editor.spec.ts` | `69.41, 72.65, 69.45` | 13 | 1 | 0 | 1.3m | Known `:453/:589` |
| chromium | `a11y/reflow.spec.ts` | `72.42, 73.15, 69.93` | 5 | 0 | 3 | 1.5m | 3 env skips |
| webkit | `training-setrow-reflow.spec.ts` | `79.22, 75.69, 71.19` | 2 | 0 | 0 | 24.1s | Clean |
| webkit | `logger-stepper-overlap.spec.ts` | `78.09, 75.58, 71.27` | 7 | 0 | 0 | 1.6m | Clean |
| webkit | `training-logger.spec.ts` | `77.15, 76.06, 71.88` | 19 | 0 | 3 | 5.2m | 3 desktop skips |

(`chromium` = `desktop-chromium`; `webkit` = `iphone-webkit`; `P/F/S` = passed/failed/skipped.)

## Step 6 — Static checks, unit tests, and bundle

- `npx prettier --check` (all 13 changed code/test files): **PASS** (load `53.18, 54.14, 47.69`).
- `npm run typecheck`: **PASS** (load `53.18, 54.14, 47.69`).
- `LINT_BASE=8a02a8b npm run lint:changed`: **PASS** (0 errors, 0 warnings).
- Vitest (`apps/web/src/features/training/logger/`, `NumberField.layout.test.tsx`, `components.test.tsx`, load
  `57.55, 52.79, 60.74`): **PASS** (10 test files, 67 tests passed in 34.96s).
- `npm run build` + `npm run check:bundle`: **PASS** (`187.76 KB gzip`, `12.24 KB` headroom under 200 KB).

## Step 7 — Pictures

- **Author captures verified (read-only in `../ui-refresh-b/.shots/B16-TRAIN/after/`):**
  `logger-1102-320x568-100.png`, `logger-320x568-200-set3-light.png`, `pad-390x844-200.png`, and
  `equipment-390-iphone-webkit.png` — all match `docs/notes/B16-TRAIN.md`.
- **Reviewer captures (`.shots/B16-TRAIN-review/`, visually inspected):**
  - `numberfield-focus-light.png`
  - `numberfield-focus-dark.png`
  - `numberfield-focus-forced-colors.png`
  - `logger-320-200-set3.png`
  - `pad-320-200.png`
  - `targets-390.png`
  - `body-390.png`
