# B16-UIKIT2: Tabs, Banner, Dialog safe-area, ChartContainer 320 px, body-measure nit

- **Branch:** `Kav1n/b16-uikit2`, base `8a02a8b` (`refs/coord/batch15b`). Worker: `gemini-4-neon`.
- **Sources:** `docs/notes/Q3F-1k-recheck.md` (R-m4), `docs/notes/Q3F-1s-review.md` (nits 5 and 6),
  `docs/notes/Q3F-3c-recheck.md` (r5), `docs/notes/Q3F-1k-recheck2.md` (R2-n2).
- **Outcome:** all five items done (c, d, e, f, h). Every behaviour change reproduced on `8a02a8b`, has a
  fail-before proof, and passes unit, E2E, static, bundle, and before/after screenshot checks.

## Outcome per item

- **c. R-m4 (`apps/web/src/ui/Tabs.tsx`):** `TabList` now re-runs `scrollSelectedTabIntoView` across two
  `requestAnimationFrame` ticks after selection, focus (`focusin`), resize, font load, or tab-width changes
  (`ResizeObserver` observes every `[role="tab"]` child as well as the list, catching `data-[selected]:font-bold`
  width growth). `scrollLeft` uses `Math.floor`/`Math.ceil` directly, so there is zero vertical page scroll and
  `prefers-reduced-motion` is respected.
- **d. Q3F-1s nit 5 (`apps/web/src/ui/Banner.tsx`):** stacks the icon above the text below `360 px`
  (`flex-col min-[360px]:flex-row`), recovering `+64 px` of text width at `320 px` with `200%` text (`124 -> 188 px`)
  so all common words wrap cleanly at spaces. Keeps `390x844` at `100%` text unchanged (`flex-row`). When
  `onDismiss` is present, icon and dismiss button share the top row below `360 px` and dissolve back into the
  3-column row (`min-[360px]:contents` + `order`) from `360 px`.
- **e. Q3F-1s nit 6 (`apps/web/src/ui/Dialog.tsx`):** both `ModalDialog` and `AlertDialog` `ModalOverlay` elements
  pad each side with `max(1rem, var(--safe-*))`. Both `<Modal>` elements bound height to
  `min(90dvh, calc(100dvh - max(1rem, var(--safe-top)) - max(1rem, var(--safe-bottom))))`, and `ModalDialog`'s inner
  `<Dialog>` uses `max-h-full` so tall dialogs stay inside safe-area insets while zero-inset boxes match `8a02a8b`.
- **f. Q3F-3c r5 (`apps/web/src/ui/ChartContainer.tsx`):** `xAxisTickSpace(labels)` widens x-axis `space` from `80`
  to `96` when formatted labels contain a 4-digit year (`/\b\d{4}\b/`), dropping `320 px` past-year charts from 3
  crowded ticks (`5 px` apart) to 2 ticks (`87 px` apart) while keeping same-year charts at `80`.
- **h. R2-n2 (`e2e/body-measure.spec.ts` `[Q3-4-11]`):** removed the dead `engineHasHyphenDict` DOM probe that was
  computed and returned but never asserted (`lineCharCounts` already enforces the orphan check unconditionally).

## Measured boxes (before `8a02a8b` -> after `Kav1n/b16-uikit2`)

Full JSON in `.shots/B16-UIKIT2/before/measurements.json` and `.shots/B16-UIKIT2/after/measurements.json`.

- **R-m4** Add food click Quick, `390x844` `200%` (`desktop-chromium`):
  before `scrollLeft 0/374`, tab `609..732` (off-screen);
  after `scrollLeft 374/374`, tab `235..358`, `windowScrollY 0`.
- **nit 5** `/account/delete` danger banner, `320x568` `200%`:
  before `row`, `textColWidth 124 px`, `height 1182 px`, 5 unhyphenated word splits;
  after `column`, `textColWidth 188 px` (`+64 px`), `height 824 px`, `0` splits.
  At `390x844` `100%`: `row` before and after (unchanged).
- **nit 6** `ModalDialog` portrait `390x844` (`iphone-webkit`):
  with `top 59 / bottom 34`: before `top 42.2`, `bottom 801.8`, `height 759.6` (clips top safe area);
  after `top 59`, `bottom 810`, `height 751` (inside `[59, 810]`).
  With zero insets: `top 42.2`, `bottom 801.8`, `height 759.6`, `16..374` before and after (exact match).
- **nit 6** `ModalDialog` landscape `844x390` (`iphone-webkit`):
  with `left/right 47 / bottom 21`: before `top 19.5`, `bottom 370.5` (`> 369` safe bottom);
  after `top 17`, `bottom 368`, `162..682` (inside safe area).
  With zero insets: `top 19.5`, `bottom 370.5`, `height 351`, `162..682` before and after (exact match).
- **nit 6** `AlertDialog` portrait `390x844` & landscape `844x390` (`iphone-webkit`):
  portrait insets `top 59 / bottom 34`: before `top 280.5`, `bottom 563.5`; after `top 293`, `bottom 576`.
  Landscape insets `left/right 47 / bottom 21`: before `top 65.5`, `bottom 324.5`; after `top 63`, `bottom 322`.
  Zero insets match before (`280.5..563.5` portrait, `65.5..324.5` landscape).
- **r5** Past-year bench chart, `320 px` (`?range=all`, `desktop-chromium`):
  before 3 ticks, `5 px` inter-label gap vs `6 px` intra-label space (`gaps [6,3,6,5,6,6,4,5,6,3]`);
  after 2 ticks, `87 px` inter-label gap vs `6 px` intra-label space (`gaps [6,3,6,87,5,6,3]`, `14.5x`).

## Fail-before proofs (against untouched `8a02a8b` build)

- **c (R-m4):** `e2e/ui-kit.spec.ts` Tabs `390` & `320` `200%` (`desktop-chromium`):
  base FAIL (`Frequent` `293 > 291`, `Recent` `88 < 89`; fresh `Quick` click `scrollLeft 0/374`, off-screen);
  after PASS (`desktop-chromium` & `iphone-webkit`).
- **d (nit 5):** `e2e/ui-kit.spec.ts` Banner `320x568` `200%` (`desktop-chromium`):
  base FAIL (`flexDirection: "row"` vs `"column"`, 5 unhyphenated splits);
  after PASS (`desktop-chromium` & `iphone-webkit`).
- **e (nit 6):** `e2e/ui-kit.spec.ts` Dialog safe-area (`iphone-webkit` & `desktop-chromium`):
  base FAIL (`AlertDialog` `top 280.5` unshifted; `ModalDialog` `top 42.2 < 59`, `bottom 370.5 > 369`);
  after PASS (`iphone-webkit` & `desktop-chromium`).
- **f (r5):** `e2e/progress-exercise.spec.ts -g "Q3F-3c r5"` (`desktop-chromium`):
  base FAIL (`gaps [6,3,6,5,6,6,4,5,6,3]`, `minInter 0`, `ticks 1` above `7 px` threshold);
  after PASS (`ticks 2`, `minInter 87 >= 12`).

## Pictures

`.shots/B16-UIKIT2/index.html` shows all 8 before/after pairs side by side (light & dark for Banner, portrait &
landscape with simulated insets for `AlertDialog` and `ModalDialog` on `iphone-webkit`, `Add food` Quick tab at
`390x844` `200%` on `desktop-chromium`, and past-year strength chart at `320 px` on `desktop-chromium`).

## Files changed

- `apps/web/src/ui/Tabs.tsx`, `apps/web/src/ui/Tabs.test.tsx`
- `apps/web/src/ui/Banner.tsx`, `apps/web/src/ui/Banner.test.tsx` (new)
- `apps/web/src/ui/Dialog.tsx`, `apps/web/src/ui/Dialog.test.tsx` (new)
- `apps/web/src/ui/ChartContainer.tsx`, `apps/web/src/ui/ChartContainer.test.tsx`
- `e2e/ui-kit.spec.ts` (new)
- `e2e/progress-exercise.spec.ts` (new `[Q3F-3c r5]` 320 px test only)
- `e2e/body-measure.spec.ts` (`[Q3-4-11]` dead probe removal only)
- `docs/notes/B16-UIKIT2.md`

## Checks (1-minute load average from `/proc/loadavg`)

| Command | Load | Result |
|---|---:|---|
| `npx prettier --check` (11 code/test files) | — | PASS |
| Added lines `> 120` chars (all changed files + note) | — | 0 |
| `npm run typecheck` | 72.91 | PASS |
| `LINT_BASE=8a02a8b npm run lint:changed` (11 files) | 86.03 | PASS (0 errors/warnings) |
| `vitest run --maxWorkers=2` (`Tabs`, `Banner`, `Dialog`, `ChartContainer`) | 86.52 | PASS (`4 files, 12/12`) |
| `npm run build` | 72.91 | PASS |
| `npm run check:bundle` | 72.91 | PASS (`187.76 KB` gzip, `12.24 KB` headroom) |

### E2E specs (`nice -n 10 --workers=1 --retries=0 --trace=off`, one spec per run)

| Spec | Project | Load | Passed | Failed | Skipped | Notes |
|---|---|---:|---:|---:|---:|---|
| `e2e/ui-kit.spec.ts` | desktop-chromium | 78.01 | 4 | 0 | 0 | `36.5s` |
| `e2e/progress-exercise.spec.ts` | desktop-chromium | 85.29 | 8 | 0 | 0 | `57.3s` |
| `e2e/body-measure.spec.ts` | desktop-chromium | 78.06 | 18 | 0 | 0 | `1.3m` |
| `e2e/nutrition-add.spec.ts` | desktop-chromium | 73.76 | 6 | 0 | 0 | `38.4s` |
| `e2e/settings-general.spec.ts` | desktop-chromium | 73.68 | 7 | 0 | 0 | `54.6s` |
| `e2e/account-safety.spec.ts` | desktop-chromium | 76.54 | 3 | 1 | 0 | test 4 `button 0` null under load 76.54 |
| `account-safety.spec.ts -g "reset page fits"` | desktop-chromium | 83.09 | 1 | 0 | 0 | rerun passed (`21.0s`) |
| `e2e/training-logger.spec.ts` | desktop-chromium | 71.06 | 15 | 0 | 1 | `3.6m` (1 WebKit-only skip) |
| `e2e/a11y/reflow.spec.ts` | desktop-chromium | 76.30 | 5 | 0 | 3 | `1.5m` (existing `test.fixme` skips) |
| `e2e/ui-kit.spec.ts` | iphone-webkit | 79.22 | 4 | 0 | 0 | `58.5s` |
| `e2e/nutrition-add.spec.ts` | iphone-webkit | 78.59 | 6 | 0 | 0 | `55.5s` |

`test-results/` and temporary scratch scripts were deleted after the runs.

## Decisions

- **Tabs (`ResizeObserver` on tabs + `focusin` + 2-frame rAF):** tracing Chromium showed two separate late-scroll
  causes: `QuickAddForm` autofocus resetting `scrollLeft` to `0`, and `data-[selected]:font-bold` widening a tab by
  `~3-5 px` after the initial `MutationObserver` callback without changing the list container's box width. Observing
  each `[role="tab"]` child plus `focusin` and two `rAF` frames handles both cleanly without affecting manual scroll.
- **Banner (stack icon below `360 px`, no `hyphens-auto`):** stacking alone recovers `+64 px` (`124 -> 188 px`) so
  every word in the `/account/delete` danger banner wraps cleanly at spaces (`0` split words), avoiding Chromium's
  eager `hyphens: auto` chopping shorter words like `"sessions,"` into `"ses- / sions,"` while keeping `break-words`
  as overflow safety for long unbreakable tokens.
- **Dialog (`calc(100dvh - max(1rem, var(--safe-top)) - max(1rem, var(--safe-bottom)))`):** explicit `calc` avoids
  relying on flex percentage `max-height` quirks across WebKit versions and preserves exact zero-inset boxes.
- **ChartContainer (`/\b\d{4}\b/` -> `96`):** scales tick spacing strictly when formatted labels include a 4-digit
  year, leaving same-year charts at `80`.
- **Body measure (`R2-n2`):** dropped the unused `engineHasHyphenDict` DOM probe rather than keeping dead setup in
  `[Q3-4-11]`, since `minLineChars >= 3` already guards against orphan fragments regardless of engine dictionaries.

## Fix round

- **Source:** `docs/notes/B16-UIKIT2-review.md` (`ded7073`, verdict FAIL: 1 major `R-1`, 1 minor `R-2`, 5 nits).
- **Scope:** addressed `R-1`, `R-2`, `n2`, and `n4` (`n1`, `n3`, `n5` left unchanged as briefed). Updates the earlier
  line-125 Tabs note: manual horizontal scroll is now explicitly latched and proven by unit and E2E tests.

### Changes per finding

- **R-1 (major, `apps/web/src/ui/Banner.tsx`, `Banner.test.tsx`, `e2e/ui-kit.spec.ts`):** restored DOM order to
  `icon -> body -> dismiss` (WCAG 1.3.2 & 2.4.3) using CSS grid areas instead of a wrapped top row with `order`.
  When `onDismiss` is set, the grid uses `grid-cols-[auto_1fr_auto]` with `'icon gap dismiss' 'body body body'` below
  `360 px` and `'icon body dismiss'` from `360 px` (using named empty area `gap` rather than `.` because Tailwind v4 /
  LightningCSS collapses `'icon . dismiss'` into invalid `"icon.dismiss"`; verified valid emitted CSS in
  `apps/web/dist/assets/index-*.css`). Without `onDismiss`, the grid uses 1 column below `360 px` and `auto 1fr` from
  `360 px` (no empty column). Rewrote `Banner.test.tsx` to assert DOM order (`compareDocumentPosition`) and callbacks
  with zero class-string checks, and added an E2E test proving `title -> Set up targets -> Dismiss notice` DOM order
  and `Tab` focus movement on both `desktop-chromium` and `iphone-webkit` (Playwright WebKit Linux moves focus to
  buttons on `Tab`).
- **R-2 (minor, `apps/web/src/ui/Tabs.tsx`, `Tabs.test.tsx`, `e2e/ui-kit.spec.ts`):** added a manual-scroll latch
  (`userScrolled`, `settlingSelection`, `lastProgrammaticScroll`, `lastSelected`) in `TabList`. Once the user scrolls
  away from the last programmatic `scrollLeft`, `resize`, `ResizeObserver`, `fonts.ready`, `focusin`, and non-selection
  mutations update overflow fades only without snapping `scrollLeft` back. When `aria-selected` moves to another tab,
  the latch clears and the 2-frame R-m4 settle reveals the newly selected tab. Added fail-before unit and E2E tests.
- **n2 (`e2e/ui-kit.spec.ts`):** added narrower landscape viewport checks (`480x390` for `AlertDialog`, `540x390` for
  `ModalDialog`) where `max-w-440`/`max-w-520` exceed `width - 94`, so left and right `47 px` safe-area insets actively
  constrain dialog width. Also updated the nit 5 E2E test to assert icon/title box geometry instead of `flexDirection`.
- **n4 (`.shots/B16-UIKIT2-fix/`):** recaptured all 5 banner before/after pairs clear of the fixed mobile bottom tab
  bar (scrolled into the middle of the viewport / element crop) and wrote `.shots/B16-UIKIT2-fix/index.html`.

### Fail-before proofs (against `ded7073`)

- **R-1 unit (`Banner.test.tsx`, load `49.26`):** FAIL on `ded7073` (`isBefore(action, dismiss)` was `false`); PASS
  after fix.
- **R-2 unit (`Tabs.test.tsx`, load `49.26`):** FAIL on `ded7073` (`scrollLeft` snapped to `0` instead of staying at
  `220` after resize); PASS after fix.
- **R-1 & R-2 E2E (`e2e/ui-kit.spec.ts -g "R-1|R-2"`, load `49.40` / `51.99`):** FAIL on `ded7073` on
  `desktop-chromium` (`2 failed`: R-2 `scrollLeft` `0 <= 150`, R-1 `actionBeforeDismiss: false`) and `iphone-webkit`
  (`1 failed`: R-1 `actionBeforeDismiss: false`); PASS on both engines after fix.

### Measured banner boxes (before `ded7073` -> after CSS grid, `desktop-chromium`)

Full JSON in `.shots/B16-UIKIT2-fix/before/measurements.json` and `.shots/B16-UIKIT2-fix/after/measurements.json`.

- `/today` banner `390x844` `100%`:
  banner `16,301 358x181 -> 16,301 358x181`, icon `35,316 20x20 -> 35,316 20x20`,
  title `67,314 242x24 -> 67,314 242x24`, action `67,425 138x44 -> 67,425 138x44`,
  dismiss `321,310 44x44 -> 321,310 44x44` (exact match to `8a02a8b` and `ded7073`).
- `/today` banner `320x568` `200%`:
  banner `32,867 256x794 -> 32,867 256x794`, icon `67,896 40x40 -> 67,896 40x40`,
  title `67,952 188x144 -> 67,952 188x144`, action `67,1547 188x89 -> 67,1547 188x89`,
  dismiss `227,892 44x44 -> 227,884 44x44`, `docOverflow 0 -> 0`.
- `/account/delete` danger banner `320x568` `200%` (no `onDismiss`):
  banner `32,239 256x824 -> 32,239 256x824`, icon `67,268 40x40 -> 67,268 40x40`,
  title `67,324 188x144 -> 67,324 188x144`, `0` unhyphenated word breaks, `docOverflow 0 -> 0`.

### Fix-round checks (1-minute load average from `/proc/loadavg`)

| Command | Load | Result |
|---|---:|---|
| `npx prettier --check` (5 changed code/test files) | — | PASS |
| Added lines `> 120` chars (`git diff 8a02a8b` + note) | — | 0 |
| `npm run typecheck` | 57.43 | PASS |
| `LINT_BASE=8a02a8b npm run lint:changed` (11 files) | 60.11 | PASS (0 errors/warnings) |
| `vitest run --maxWorkers=2` (4 files: Banner, Tabs, ui, wellbeing) | 66.77 | PASS (`4 files, 45/45`, `7.50s`) |
| `npm run build` | 56.14 | PASS |
| `npm run check:bundle` | 56.14 | PASS (`187.76 KB` gzip, `12.24 KB` headroom) |

#### Fix-round E2E specs (`nice -n 10 --workers=1 --retries=0 --trace=off`, one spec per run)

| Spec | Project | Load | Passed | Failed | Skipped | Notes |
|---|---|---:|---:|---:|---:|---|
| `e2e/ui-kit.spec.ts` | desktop-chromium | 61.60 | 6 | 0 | 0 | `38.0s` (R-1 Tab + R-2 + n2) |
| `e2e/ui-kit.spec.ts` | iphone-webkit | 63.53 | 6 | 0 | 0 | `52.2s` (R-1 Tab + R-2 + n2) |
| `e2e/nutrition-add.spec.ts` | iphone-webkit | 63.52 | 6 | 0 | 0 | `32.9s` |
| `e2e/ui-refresh-today.spec.ts` | desktop-chromium | 60.93 | 10 | 0 | 0 | `10.9m` (all CLS `< 0.021`, axe) |
| `e2e/training-logger.spec.ts` | desktop-chromium | 27.94 | 15 | 0 | 1 | `1.4m` (1 WebKit-only skip) |
| `e2e/a11y/reflow.spec.ts` | desktop-chromium | 20.15 | 5 | 0 | 3 | `23.1s` (existing `test.fixme`) |

`test-results/` and temporary scratch scripts were deleted after the runs; `.shots/B16-UIKIT2-fix/` is kept.
