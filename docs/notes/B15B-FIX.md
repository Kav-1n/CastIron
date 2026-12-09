# B15B-FIX — Batch 15b regressions in Q3F-1k and Q3F-3c

## Outcome

Resolved all four batch 15b CI items (`A`, `B`, `C`, `D`) on branch `Kav1n/b15b-fix` (cut from `refs/coord/batch15b` @
`8a02a8b99b5a2ee0141f72d3593e9cbf3d52b22b`, zero merges):

- **A (`e2e/targets-editor.spec.ts:453` `[TG-1]`):** Fixed in `apps/web/src/ui/RadioGroup.tsx` with unit test in
  `apps/web/src/ui/components.test.tsx`.
- **B (`e2e/charts.spec.ts:453` `[NU-9]`):** Traced to `Q4-BUG-4 (K92)` (`MacroSummary` + `EnergyRing` / `MeterBar`,
  owned by B16-FOOD); per coordinator instruction (`msg_720cb39f9ca2`), left `MacroSummary.tsx` and `Progress.tsx`
  untouched and marked line 453 `test.fixme` in a standalone `test(e2e)` commit until batch 16 lands B16-FOOD.
- **C (`e2e/journeys/training-session.spec.ts:22`):** Updated line 323 to match Q3F-3c's year-aware `shortDayLabel` rule
  (`Dec 1` inside the current year, `Dec 1, YYYY` across years).
- **D (`e2e/progress-overview.spec.ts:365`):** Passed twice in a row alone on `8a02a8b` (`4.5s` and `4.4s` at load
  `52.4`) and passed in the full `progress-overview.spec.ts` run (`3.6s`); recorded as a CI load flake with no code
  changes per coordinator instruction (`msg_99cd0ddde69c`).
- **Bundle check (`npm run check:bundle`):** `555.86 KB` raw / **`187.76 KB` gzip** (`12.24 KB` headroom under 200 KB).

---

## Per-failure cause, fix, fail-before proof, and measured boxes

### A. `e2e/targets-editor.spec.ts:453` (`[TG-1]`) — focused `"Lightly active"` radio clipped at `320×568` / 200% text

- **Culprit commit & lines:** `ead66ea` (merge of `Kav1n/q3f-1k-uikit`, specifically `b42a242` / `ecd98ac` in
  `apps/web/src/ui/Card.tsx:7-12` changing card padding from `p-3` to `p-[8px] min-[360px]:p-[12px]`), interacting with
  `apps/web/src/ui/RadioGroup.tsx:69-89` (`RadioButton` using `rem`-scaled `p-3 gap-3` without `min-w-0 flex-1`).
  - **Bisect proof (`desktop-chromium`):** Passes at `2b4a3d2` (just before Q3F-1k, `11.9s`, load `35.73`) where `Card`
    `p-3` (`48 px` horizontal padding at 200% text) made `"Lightly active"` `> 428 px` tall (`> viewportHeight - 140`),
    skipping line 585's bottom check. Fails at `ead66ea` (`7.5s`, load `32.29`) and `8a02a8b` (`7.1s`, load `39.82`):
    `Card`'s `p-[8px]` widened the radio from `206 px` to `238 px`, dropping its height to `402 px` (`<= 428 px`) while
    `RadioButton`'s `rem`-scaled `p-3` (`24 px` all sides) and `gap-3` (`24 px`) still squeezed the text into `144 px`,
    and native focus scroll on the `13 px` radio input left the `402 px` label clipped at `bottom: 637 > 568`.
- **Fix (`apps/web/src/ui/RadioGroup.tsx` `Radio`, commit `44ab63a`):**
  - Pinned `RadioButton` padding and gap in literal `px` (`p-[12px] gap-[12px]`, pixel-identical to `p-3 gap-3` at 100%
    text) and added `min-w-0 flex-1` + `break-words` to the text column.
  - Wrapped `RadioButton` in `<div className="contents" onFocus={...}>` (React Aria's `RadioField` strips `onFocus` via
    `filterDOMProps`) to call `label.scrollIntoView({ block: 'nearest', inline: 'nearest' })` when a focused radio label
    fits in the viewport but its top or bottom edge is clipped.
- **Fail-before / pass-after proof:**
  - Unit (`apps/web/src/ui/components.test.tsx`, `"keeps Radio chrome compact in px and scrolls clipped label into view
    on focus (B15B-FIX)"`): **FAIL** on `8a02a8b` (`expected className to contain 'p-[12px]'`, load `37.37`) → **PASS**
    on `44ab63a` (`25/25`, load `41.49`).
  - E2E (`e2e/targets-editor.spec.ts:453`): **FAIL** on `8a02a8b` (`bottom: 637 > 569`, load `39.82`) → **PASS** on
    `44ab63a` (`desktop-chromium` `14/14`, `iphone-webkit` `13 passed / 1 skipped`).
- **Measured boxes (`"Lightly active"` at `320×568` with `200%` text, `desktop-chromium`, light theme):**
  - **Before (`8a02a8b`):** `label = { x: 41, y: 235, w: 238, h: 402, bottom: 637 }`, `padding: 24px`, `gap: 24px`,
    `activeTop: 234`, `viewportHeight: 568` (**clipped by `69 px`**).
  - **After (`44ab63a`):** `label = { x: 41, y: 247, w: 238, h: 294, bottom: 541 }`, `padding: 12px`, `gap: 12px`,
    `activeTop: 234`, `viewportHeight: 568` (**`-108 px` shorter, `27 px` clear of bottom edge**).
  - `390×844` at 100% text is pixel-identical (`12 px` padding and `12 px` gap match `p-3 gap-3`).

### B. `e2e/charts.spec.ts:453` (`[NU-9]` Major 3) — `/food/<today>` `docScroll = 425 > 390` at `390×844` / 200% text

- **Culprit commit & lines:** `ead66ea` (merge of `Kav1n/q3f-1k-uikit`, commit `063721b` in
  `apps/web/src/ui/Progress.tsx:160` scaling `EnergyRing` from `88 px` to `5.5rem` = `176 px` at 200% text), interacting
  with `apps/web/src/features/nutrition/components/MacroSummary.tsx:161` (`min-[360px]:flex-row`) and
  `apps/web/src/ui/Progress.tsx:69-71` (`MeterBar` value/subtext span).
  - **Bisect proof (`desktop-chromium`):** Passes at `2b4a3d2` (`5.3s`, load `33.60`). Fails at `ead66ea` (`2.6s`,
    `docScroll = 425 > 390`, load `29.83`) and `8a02a8b` (`3.0s`, `docScroll = 425 > 390`, load `39.55`).
- **Measured offending DOM elements on `8a02a8b` (`/food/<today>` seeded with `seedDiaryWeekData()`, `390×844`, `200%`
  text):**
  - `documentElement.clientWidth = 390`, `documentElement.scrollWidth = 425` (`+35 px`).
  - Only 2 elements extend past `390 px`, both inside `MeterBar` (`apps/web/src/ui/Progress.tsx:69-71`):
    1. `<span class="text-fg">` (`"40 / 220 g180 g left"`): `left = 265, width = 160, right = 425`.
    2. `<span class="ml-1.5 text-fg-muted">` (`"180 g left"`): `left = 265, width = 160, right = 425`.
  - At `390 px` with `200%` text (`px-4` = `64 px`), `MacroSummary`'s `min-[360px]:flex-row` places the `176 px`
    `EnergyRing` + `24 px` `gap-3` beside the `MeterBar` column (`326 - 176 - 24 = 126 px` available), so `"180 g left"`
    (`160 px`) overflows by `35 px`.
- **Action (`a66ed51`):** Matches `Q4-BUG-4 (K92)`, already fixed by `B16-FOOD` on `Kav1n/b16-food`. Per coordinator
  instruction (`msg_720cb39f9ca2`), left `MacroSummary.tsx` and `Progress.tsx` untouched, marked
  `e2e/charts.spec.ts:453` as `test.fixme` with the one-line comment pointing to `Q4-BUG-4 (K92)` / `B16-FOOD` / batch
  16, and verified the remaining `18/18` tests in `e2e/charts.spec.ts` pass.

### C. `e2e/journeys/training-session.spec.ts:22` — Progress Sessions row date label

- **Culprit commit & lines:** `bf53353` (merge of `Kav1n/q3f-3c-progress`, commit `0c9b1af`,
  `apps/web/src/features/progress/dates.ts:8-14` `shortDayLabel` intentionally omits the year inside the current year,
  rendering `"Dec 1"` instead of `"Dec 1, 2026"`).
- **Fix (`e2e/journeys/training-session.spec.ts:314-325`, commit `6caa0b6`):** Computed `expectedMovedDate` from
  `movedDay` and `today` using `Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : {
  year: 'numeric' }), timeZone: 'UTC' })` so the assertion matches `shortDayLabel` both within the current year (`"Dec
  1"`) and across New Year (`"Dec 28, 2026"`).
- **Fail-before / pass-after proof:** **FAIL** on `8a02a8b` (`36.0s`, locator filtering `'Dec 1, 2026'` timed out, load
  `38.79`) → **PASS** on `6caa0b6` (`2/2`, `33.2s`, load `57.56`).

### D. `e2e/progress-overview.spec.ts:365` — keyboard sub-navigation focus (`msg_99cd0ddde69c`)

- **Check on `8a02a8b` (`desktop-chromium`, alone twice):**
  - Run 1: **PASS** (`4.5s`, total `8.4s`, load `52.44, 49.69, 41.57`).
  - Run 2: **PASS** (`4.4s`, total `7.8s`, load `52.41, 49.83, 41.75`).
  - Full `e2e/progress-overview.spec.ts` on tip: **PASS** (`13/13`, test 13 in `3.6s`, load `45.83`).
- **Conclusion:** Recorded as a CI load flake (no code change per coordinator instruction). Note for future hardening if
  it ever recurs under extreme load: `await expect(page).toHaveURL(url)` resolves before a lazy Progress sub-route chunk
  mounts its new `SectionNav` or `Shell`'s route-change focus effect moves focus to `<main>`.

---

## Commands, results, and load averages

| Command | Result (passed / failed / skipped) | Load average (1m / 5m / 15m) |
|---|---|---|
| `df -h /` | `19G` free (`AVAIL_GB=18 >= 12`) | — |
| `nice -n 10 npm ci` | PASS (`688` packages, `45s`) | `34.23, 28.97, 31.05` |
| `nice -n 10 npm run build` (`8a02a8b`) | PASS (`2.17s`) | `38.29, 30.87, 31.60` |
| Repro A: `e2e/targets-editor.spec.ts:453` (`desktop-chromium`, `8a02a8b`) | `0 / 1 / 0` (expected FAIL: `bottom 637 > 569`) | `39.82, 31.81, 31.87` |
| Repro B: `e2e/charts.spec.ts:453` (`desktop-chromium`, `8a02a8b`) | `0 / 1 / 0` (expected FAIL: `docScroll 425 > 390`) | `39.55, 32.02, 31.94` |
| Repro C: `e2e/journeys/training-session.spec.ts:22` (`desktop-chromium`, `8a02a8b`) | `0 / 1 / 0` (expected FAIL: `'Dec 1, 2026'` not found) | `38.79, 32.09, 31.96` |
| Bisect A at `2b4a3d2` (`desktop-chromium`) | `1 / 0 / 0` PASS (`11.9s`) | `35.73, 32.17, 31.93` |
| Bisect B at `2b4a3d2` (`desktop-chromium`) | `1 / 0 / 0` PASS (`5.3s`) | `33.60, 31.84, 31.82` |
| Bisect A at `ead66ea` (`desktop-chromium`) | `0 / 1 / 0` FAIL (`bottom 637 > 569`) | `32.29, 31.63, 31.76` |
| Bisect B at `ead66ea` (`desktop-chromium`) | `0 / 1 / 0` FAIL (`docScroll 425 > 390`) | `29.83, 31.11, 31.58` |
| Fail-before Vitest `components.test.tsx -t B15B-FIX` (`8a02a8b`) | `0 / 1 / 24` (expected FAIL) | `37.37, 32.04, 31.65` |
| `npx prettier --check` on 4 changed files | PASS (`0` new lines > 120 chars; only pre-existing `charts.spec.ts:453` title line became `test.fixme`) | `40.61, 33.64, 32.21` |
| `npm run typecheck` + `LINT_BASE=8a02a8b npm run lint:changed` | PASS (`4` files, `0` errors/warnings) | `40.61, 33.64, 32.21` |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/ui/components.test.tsx)` | **PASS — `25 / 0 / 0`** | `41.49, 39.94, 35.29` |
| `nice -n 10 npm run build && npm run check:bundle` | **PASS — `187.76 KB` gzip (`12.24 KB` headroom)** | `41.49, 39.94, 35.29` |
| Item D run 1: `e2e/progress-overview.spec.ts:365` (`8a02a8b`, `desktop-chromium`) | **PASS — `1 / 0 / 0`** (`4.5s`) | `52.44, 49.69, 41.57` |
| Item D run 2: `e2e/progress-overview.spec.ts:365` (`8a02a8b`, `desktop-chromium`) | **PASS — `1 / 0 / 0`** (`4.4s`) | `52.41, 49.83, 41.75` |
| `e2e/targets-editor.spec.ts` (`desktop-chromium`) | **PASS — `14 / 0 / 0`** (`53.9s`) | `41.07, 40.02, 35.44` |
| `e2e/targets-editor.spec.ts` (`iphone-webkit`) | **PASS — `13 / 0 / 1`** (`1.7m`) | `42.31, 40.98, 36.08` |
| `e2e/charts.spec.ts` (`desktop-chromium`) | **PASS — `18 / 0 / 1`** (`2.9m`; `[NU-9]` fixme) | `59.51, 46.19, 38.38` |
| `e2e/journeys/training-session.spec.ts` (`desktop-chromium`) | **PASS — `2 / 0 / 0`** (`33.2s`) | `57.56, 50.29, 41.28` |
| `e2e/settings-general.spec.ts` (`desktop-chromium`) | **PASS — `7 / 0 / 0`** (`37.1s`) | `46.78, 48.76, 41.61` |
| `e2e/nutrition-add.spec.ts` (`desktop-chromium`) | **PASS — `6 / 0 / 0`** (`24.5s`) | `42.30, 47.35, 41.44` |
| `e2e/progress-exercise.spec.ts` (`desktop-chromium`) | **PASS — `7 / 0 / 0`** (`37.3s`) | `43.41, 47.12, 41.51` |
| `e2e/progress-overview.spec.ts` (`desktop-chromium`) | **PASS — `13 / 0 / 0`** (`1.4m`) | `45.83, 47.23, 41.78` |
| `e2e/a11y/reflow.spec.ts` (`desktop-chromium`) | **PASS — `5 / 0 / 3`** (`59.6s`) | `57.46, 50.15, 43.29` |
| `e2e/a11y/reflow.spec.ts` (`iphone-webkit`) | **PASS — `5 / 0 / 3`** (`1.5m`) | `56.26, 50.84, 43.94` |

---

## Screenshots (`.shots/B15B-FIX/`, `desktop-chromium`, light theme)

- `.shots/B15B-FIX/index.html` — side-by-side comparison viewer.
- `before-targets-320-200-light.png` & `after-targets-320-200-light.png` — `/targets` with `"Lightly active"` focused at
  `320×568` / 200% text (`402 px` clipped → `294 px` clear inside viewport).
- `before-targets-390-100-light.png` & `after-targets-390-100-light.png` — `/targets` at `390×844` / 100% text (visually
  unchanged).
- `before-food-390-200-light.png` & `before-food-390-100-light.png` — `/food/<today>` before pictures showing the `+35
  px` `MeterBar` overflow (`Q4-BUG-4 / K92`).
