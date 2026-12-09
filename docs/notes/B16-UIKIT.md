# B16-UIKIT — Batch 16 UI-Kit and Progress Sub-Nav Follow-Ups

Branch: `Kav1n/b16-uikit` (cut from `e68569d`, `Kav1n/b15b-fix` tip).
Scope: items `a` (`R2-m1`), `b` (`R2-n1`), `g` (`Q3F-3c r3`), and `i` (`R2-n3`).

## Outcome by item

### a. `R2-m1` — Deterministic jsdom test for `SegmentedControl` observers (`apps/web/src/ui/components.test.tsx`)
- Added a new `describe('SegmentedControl layout stability and wrapped-label measurement (R2-m1, R2-n1)')` block at
  the bottom of `apps/web/src/ui/components.test.tsx` (without touching `EnergyRing` or any existing tests).
- Stubs `ResizeObserver` to record constructor instances and `disconnect()` calls, drives `row -> stack -> row` via
  container width mocks + `roCallbacks`, and asserts `roInstances === 1` and `roDisconnects === 0` across transitions
  (and `1` disconnect only on unmount).
- Mutates only `document.documentElement.style.fontSize = '200%'` (without firing `ResizeObserver`) and asserts the
  control recomputes via `MutationObserver` and switches `row -> stack`.
- **Fail-before proof (jsdom):** Temporarily replaced `apps/web/src/ui/RadioGroup.tsx` with `0ea7fa9`'s version
  (where `layout` was in the observer effect deps): `vitest run src/ui/components.test.tsx -t "keeps one
  ResizeObserver"` **FAILED** (`expected 2 to be 1`, load `77.82`). Restored `e68569d` `RadioGroup.tsx` -> **PASSED**
  (`1/1`, `448ms`).

### b. `R2-n1` — Collapsed-space width in `measureUnwrappedLabelWidth` (`RadioGroup.tsx`, `components.test.tsx`)
- In `apps/web/src/ui/RadioGroup.tsx` (`measureUnwrappedLabelWidth`, lines 191-198), when a wrapped label produces
  `rects.length > 1`, added `(rects.length - 1) * Math.ceil(fontPx * 0.3)` (`fontPx = parseFloat(btnStyle.fontSize) ||
  14`) to the summed rect widths before adding `btnPadX`.
- Added unit test `counts collapsed inter-word spaces when measuring wrapped labels (R2-n1)` in
  `apps/web/src/ui/components.test.tsx` mocking `Range.prototype.getClientRects()` to return two line rects whose raw
  sum barely fits a 2-option row (`2 * (56 + 56 + 24) + 12 = 284 <= 286`), while adding one collapsed space (`ceil(14
  * 0.3) = 5 px` per button -> `294 > 286`) correctly switches to `data-layout="stack"`.
- **Fail-before proof (jsdom):** Against `e68569d` `RadioGroup.tsx`, `vitest run src/ui/components.test.tsx -t "R2-n1"`
  **FAILED** (`expected "row" to be "stack"` because the collapsed space was dropped, load `72.35`).
- **Pass-after proof (jsdom):** With the fix in place, `27/27` tests in `src/ui/components.test.tsx` **PASSED**.
  Existing desktop and mobile `SegmentedControl` layouts are unchanged (`settings-general`, `nutrition-add`,
  `targets-editor`, and `onboarding-flow` all passed).

### g. `Q3F-3c r3` — Shorten Progress sub-nav pill to `"Volume"` (`copy.ts`, `chrome.tsx`, `progress-overview.spec.ts`)
- Added `COPY.nav.volumePill = 'Volume'` in `apps/web/src/features/progress/copy.ts` while leaving `COPY.nav.volume`
  (`'Volume & Freshness'`, used by `DerivedGate` in `VolumeDetail.tsx:47`) and `COPY.volume.pageTitle` (`<h1>`)
  untouched.
- Updated only line 90 of `apps/web/src/features/progress/chrome.tsx` (`SECTIONS` entry for `volume`) to use
  `COPY.nav.volumePill`. `PageShell` was not touched.
- Updated the 5 sub-nav link-name strings in `e2e/progress-overview.spec.ts` from `'Volume & Freshness'` to `'Volume'`
  and added a new `test.describe('Q3F-3c r3: ...')` block (`[Q3-3-r3]`) asserting that on `/progress/volume` at
  `320x568` with `200%` text, `<h1>` stays `'Volume & Freshness'`, the active pill sits whole inside its `ul` row, and
  the active pill reads `'Volume'`.
- **Fail-before proof (`desktop-chromium`):** Ran `[Q3-3-r3]` against `e68569d` -> **FAILED** (`Expected: "whole"`,
  `Received: "pill 32.0..334.0 (w=302.0) in row 28.0..292.0 (w=264.0)"`, load `75.54`).
- **Pass-after proof (`desktop-chromium`):** `[Q3-3-r3]` **PASSED** (`3.1s`), and full `e2e/progress-overview.spec.ts`
  **PASSED** (`14/14`).

#### Measured before / after geometry on `/progress/volume` (dark theme, Chromium)

Page `<h1>` remains `Volume & Freshness` in all four captures.

| Viewport / text | State | Pill label | `ul` rect (px) | Pill rect (px) | Right edge |
| --- | --- | --- | --- | --- | --- |
| `320x568` @ 200% | Before (`e68569d`) | `Volume & Freshness` | `28..292 (264)` | `32..334 (302)` | `+42 px` (clip) |
| `320x568` @ 200% | After (`B16-UIKIT`) | `Volume` | `28..292 (264)` | `32..176 (144)` | `-116 px` (ok) |
| `390x844` @ 100% | Before (`e68569d`) | `Volume & Freshness` | `14..376 (362)` | `62..215 (153)` | `-161 px` |
| `390x844` @ 100% | After (`B16-UIKIT`) | `Volume` | `14..376 (362)` | `229..301 (72)` | `-75 px` |

Side-by-side screenshots saved in `.shots/B16-UIKIT/index.html` (`before-volume-nav-320-200.png`,
`after-volume-nav-320-200.png`, `before-volume-nav-390-100.png`, `after-volume-nav-390-100.png`) and visually verified.

### i. `R2-n3` — Wording fix in `docs/notes/Q3F-1k.md`
- Updated line 317 (`Fix round 2`, item 3) from `"inline on the title row"` to `"inline beside the text block,
  vertically centred"`.

## Files changed

- `apps/web/src/ui/RadioGroup.tsx`
- `apps/web/src/ui/components.test.tsx`
- `apps/web/src/features/progress/copy.ts`
- `apps/web/src/features/progress/chrome.tsx`
- `e2e/progress-overview.spec.ts`
- `docs/notes/Q3F-1k.md`
- `docs/notes/B16-UIKIT.md`

## Verification commands and results

### Static checks, unit tests, and bundle
- `npx prettier --check` on all changed files: **PASS**.
- Added code lines `> 120` chars check: **0 lines**.
- `npm run typecheck`: **PASS** (load `63.51`).
- `LINT_BASE=e68569d npm run lint:changed`: **PASS** (5 files, 0 errors, 0 warnings).
- `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/ui/components.test.tsx
  src/features/progress/overview/OverviewPage.test.tsx)`: **PASS** — `2/2` files, `46/46` tests (`27/27` + `19/19`,
  load `76.45`).
- `nice -n 10 npm run build && npm run check:bundle`: **PASS** — `187.76 KB` gzip (`555.86 KB` raw, `0.00 KB` delta vs
  `e68569d`, `12.24 KB` headroom under `200 KB`).

### Playwright E2E runs (`E2E_PORT=4958`, `--workers=1 --retries=0 --trace=off`, `nice -n 10`)

| Spec | Project | Passed / Failed / Skipped | Time | Load (`1m, 5m, 15m`) |
| --- | --- | --- | --- | --- |
| `e2e/progress-overview.spec.ts` | `desktop-chromium` | `14 / 0 / 0` | `2.0m` | `73.49, 72.32, 60.92` |
| `e2e/progress-volume.spec.ts` | `desktop-chromium` | `5 / 0 / 0` | `57.4s` | `69.19, 71.25, 61.92` |
| `e2e/settings-general.spec.ts` | `desktop-chromium` | `7 / 0 / 0` | `54.6s` | `68.28, 70.94, 62.41` |
| `e2e/settings-general.spec.ts` | `iphone-webkit` | `7 / 0 / 0` | `1.9m` | `68.96, 71.06, 62.97` |
| `e2e/nutrition-add.spec.ts` | `desktop-chromium` | `6 / 0 / 0` | `42.2s` | `78.01, 76.62, 66.70` |
| `e2e/nutrition-add.spec.ts` | `iphone-webkit` | `6 / 0 / 0` | `46.4s` | `86.91, 79.11, 68.11` |
| `e2e/targets-editor.spec.ts` | `desktop-chromium` | `14 / 0 / 0` | `1.4m` | `73.47, 76.85, 67.98` |
| `e2e/onboarding-flow.spec.ts` | `desktop-chromium` | `15 / 0 / 0` | `1.4m` | `69.47, 75.26, 68.27` |
| `e2e/a11y/reflow.spec.ts` | `desktop-chromium` | `5 / 0 / 3` | `1.4m` | `75.19, 75.48, 68.99` |

Notes on skipped tests: the 3 skipped tests in `e2e/a11y/reflow.spec.ts` are pre-existing `test.fixme` entries on
`e68569d` (recovery kit target size, `MacroSummary` `Q4-BUG-4`, and `/body` Measurements heading).

## Decisions and open items

- Kept `COPY.nav.volume` unchanged (`'Volume & Freshness'`) and added `COPY.nav.volumePill` (`'Volume'`) so
  `VolumeDetail.tsx` (`DerivedGate` name and `<h1>`) keeps the full title while only the sub-nav pill uses the shorter
  label.
- No files outside the allowed list were modified; `e2e/settings-general.spec.ts` needed no changes.
- `test-results/` was removed after verification; `.shots/B16-UIKIT/` and prior `.shots/` directories are preserved.
- No open issues remain for B16-UIKIT.
