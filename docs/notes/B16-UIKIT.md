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
  ResizeObserver"` **FAILED** (`expected 2 to be 1`, load `77.82`). Restored the tip's `RadioGroup.tsx` -> **PASSED**
  (`1/1`, `448ms`).

### b. `R2-n1` — Collapsed-space width in `measureUnwrappedLabelWidth` (`RadioGroup.tsx`, `components.test.tsx`)
- In `apps/web/src/ui/RadioGroup.tsx` (`measureUnwrappedLabelWidth`, lines 191-198), when a wrapped label produces
  `rects.length > 1`, added `(rects.length - 1) * Math.ceil(fontPx * 0.3)` (`fontPx = parseFloat(btnStyle.fontSize) ||
  14`) to the summed rect widths before adding `btnPadX`.
- Added unit test `adds collapsed space width for multi-line wrapped labels when measuring row fit (R2-n1)` in
  `apps/web/src/ui/components.test.tsx`, mocking `Range.prototype.getClientRects()` to return two line rects (`50 + 40`
  px, padding `10` px, font `16 px`, raw `2 * 100 + 4 = 204 <= 208`; with `1` collapsed space `ceil(16 * 0.3) = 5` px ->
  `2 * 105 + 4 = 214 > 208`), asserting `toHaveAttribute('data-layout', 'stack')` at `208` and `'row'` at `220`.
- **Fail-before proof (jsdom):** Against `e68569d` `RadioGroup.tsx`, `vitest run src/ui/components.test.tsx -t "R2-n1"`
  **FAILED** (`Expected the element to have attribute: data-layout="stack", Received: data-layout="row"`, load `72.35`).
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

Side-by-side screenshots saved in
`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/k37-sw-offline/.shots/B16-UIKIT/index.html`
(`before-volume-nav-320-200.png`, `after-volume-nav-320-200.png`, `before-volume-nav-390-100.png`,
`after-volume-nav-390-100.png`) and visually verified.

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

---

## Fix round

Addressed all findings from `B16-UIKIT-review.md` (`0cac1c0`: `R-1`..`R-6`) and `B15B-FIX-check.md` (`9c6e525`: `F1`..
`F6`) on `Kav1n/b16-uikit` (on top of `6f81fae`, zero merges).

### Findings and changes

- **`R-1` (major, `apps/web/src/ui/components.test.tsx`):** Stubbed `window.requestAnimationFrame` /
  `cancelAnimationFrame` with a manual queue in the `R2-m1` test, drained all scheduled recheck frames after each
  `row -> stack -> row` transition (`expect(rafQueue).toHaveLength(0)`), mutated `documentElement.style.fontSize =
  '200%'` inside `await act(async () => { ...; await Promise.resolve(); })`, and asserted synchronously without
  `vi.waitFor`.
  - **Fail-before proof (jsdom):** Temporarily disabled `mutationObserver?.observe(...)` in `RadioGroup.tsx`:
    `vitest run src/ui/components.test.tsx -t "R2-m1"` **FAILED** at line 1125 (`Expected data-layout="stack",
    Received data-layout="row"`, load `55.49, 59.82, 61.02`). Restored -> **PASSED** (`2 passed | 25 skipped`, load
    `55.87, 59.75, 60.98`).
- **`R-4` (nit, `apps/web/src/ui/components.test.tsx`):** Added a three-rect case (`30 + 30 + 30`, same raw sum `90`,
  `2` collapsed spaces = `+10 px`, `rowNeeded = 224`) pinning the `(rects.length - 1)` multiplier at `220 -> stack` and
  `230 -> row`.
  - **Fail-before proof (jsdom):** Temporarily replaced `(rects.length - 1)` with `1` in `RadioGroup.tsx`:
    `vitest run src/ui/components.test.tsx -t "R2-n1"` **FAILED** at line 1201 (`Expected data-layout="stack",
    Received data-layout="row"`, load `54.81, 59.61, 60.95`). Restored -> **PASSED**.
- **`R-3` (minor, `e2e/progress-overview.spec.ts`):** Updated `[Q3-3-r3]` to loop over both `'light'` and `'dark'`
  themes (`emulateMedia` + `documentElement.dataset.theme`), verifying the `"Volume"` pill fits whole in both.
- **`R-2`, `R-5`, `R-6` (minor/nits, `docs/notes/B16-UIKIT.md`):** Corrected the `R2-n1` description to match the
  shipped test (`50 + 40`, pad `10`, font `16 px`, `208`/`220`, `toHaveAttribute`), corrected `:18` to say `"tip's
  RadioGroup.tsx"`, and added the absolute path to `.shots/B16-UIKIT/index.html`.
- **`F1` & `F3` (minor/nit, `apps/web/src/ui/RadioGroup.tsx`, `e2e/targets-editor.spec.ts`):**
  - Replaced `<div className="contents" onFocus={...}>` with `ref={labelRef}` on `<RadioButton>` plus an internal
    `RadioFocusReveal` effect driven solely by React Aria's `isFocusVisible` (so mouse/touch clicks never scroll — `F3`,
    and keyboard `Tab`/`ArrowDown` works on both Chromium and WebKit, including a cleanup-safe rAF recheck for WebKit's
    deferred focus scroll).
  - `revealRadioCard` measures `nav[aria-label="Bottom navigation"]` (0 inset when hidden/absent on desktop; on
    `1440x900`, Chromium is unchanged while `iphone-webkit` lands 5 of 12 cards up to 13 px lower due to the 8 px
    focus-ring margin, still `<= 900`), adds 4 px focus-ring clearance + 4 px breathing room via temporary
    `scrollMarginBottom` around `scrollIntoView({ block: 'nearest', inline: 'nearest' })`, and restores it.
  - Updated the `[TG-1]` guard (`e2e/targets-editor.spec.ts:548-595`) to compare focused controls against the measured
    tab bar top (`bottomLimit`), and added `[B16-F1]` (320x568 @ 200% and 390x844 @ 100%, card + focus ring `<= tabTop`)
    and `[B16-F3]` (pointer click on a partly off-fold card keeps `window.scrollY` unchanged).
  - **Fail-before proofs on `6f81fae` (`desktop-chromium`):**
    - `[B16-F1]`: **FAILED** (`Lightly active` `ringBottom=545 > tabTop=488` at `320x568 @ 200%`, load
      `65.96, 60.82, 61.37`).
    - `[B16-F3]`: **FAILED** (`scrollY` jumped `7075 -> 7171`, `+96 px`, load `57.64, 58.75, 60.80`).
- **`F2` (minor, `e2e/journeys/training-session.spec.ts:314-330`):** Dropped the dead year-aware branch (clock is pinned
  to `2026-12-06` at line 28) and matched the exact date cell via `.filter({ has: page.getByRole('rowheader', { name:
  'Dec 1', exact: true }) })` (`DataTable` column 0 uses `isRowHeader`).
- **`F4` (optional, `apps/web/src/ui/components.test.tsx:945-1002`):** Replaced Tailwind class-string checks with
  behavioral assertions proving pointer click does not scroll (`F3`) and keyboard Tab focus calls `scrollIntoView` with
  `scrollMarginBottom = '88px'` for an 80 px tab bar and restores it (`F1`).
- **`F5` (nit, `docs/notes/B15B-FIX.md`):** Rewrapped prose and bullet lines to `<= 120` characters while keeping table
  rows intact with zero word changes (corrected in Fix round 2, `RR-3`).
- **`F6` (nit, `.shots/B16-UIKIT-fix/`):** Captured viewport (not full-page) before/after shots of the focused
  `Active` Targets radio card next to the tab bar at `320x568 @ 200%` and `390x844 @ 100%`, light and dark:
  `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/k37-sw-offline/.shots/B16-UIKIT-fix/index.html`.

#### Measured before / after geometry on `/targets` (`Active` card, Chromium, light and dark identical)

| Viewport / text | State | Card top..bottom (h) | Ring bottom | Tab bar top | Ring clearance |
| --- | --- | --- | --- | --- | --- |
| `320x568` @ 200% | Before (`6f81fae`) | `322..568 (246)` | `572` | `488` | `-84 px` (under) |
| `320x568` @ 200% | After (fix round) | `233..479 (246)` | `483` | `488` | `+5 px` (clear) |
| `390x844` @ 100% | Before (`6f81fae`) | `750..844 (94)` | `848` | `787` | `-61 px` (under) |
| `390x844` @ 100% | After (fix round) | `685..779 (94)` | `783` | `787` | `+4 px` (clear) |

### Fix-round verification commands and results

- `df -h /`: `15G` free (`>= 10G`).
- `npx prettier --check` on all changed code files: **PASS** (`0` added code lines `> 120` chars; `0` lines `> 120`
  chars in `docs/notes/B15B-FIX.md` and `docs/notes/B16-UIKIT.md`).
- `npm run typecheck`: **PASS** (load `60.56, 58.72, 58.30`).
- `LINT_BASE=8a02a8b npm run lint:changed`: **PASS** (`8` files, `0` errors, `0` warnings).
- `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/ui/components.test.tsx
  src/features/progress/overview/OverviewPage.test.tsx)`: **PASS** — `2/2` files, `46/46` tests (`27/27` + `19/19`,
  load `60.56, 58.72, 58.30`).
- `nice -n 10 npm run build && npm run check:bundle`: **PASS** — `187.76 KB` gzip (`555.86 KB` raw, `0.00 KB` delta vs
  `6f81fae`, `12.24 KB` headroom under `200 KB`).

| Spec | Project | Passed / Failed / Skipped | Time | Load (`1m, 5m, 15m`) |
| --- | --- | --- | --- | --- |
| `e2e/targets-editor.spec.ts` | `desktop-chromium` | `16 / 0 / 0` | `1.1m` | `45.76, 52.86, 57.40` |
| `e2e/targets-editor.spec.ts` | `iphone-webkit` | `15 / 0 / 1` | `1.9m` | `54.12, 53.77, 57.35` |
| `e2e/journeys/training-session.spec.ts` | `desktop-chromium` | `2 / 0 / 0` | `38.4s` | `55.24, 55.29, 57.52` |
| `e2e/journeys/training-session.spec.ts` | `iphone-webkit` | `2 / 0 / 0` | `56.1s` | `51.49, 54.38, 57.11` |
| `e2e/settings-general.spec.ts` | `iphone-webkit` | `7 / 0 / 0` | `1.2m` | `56.42, 55.35, 57.26` |
| `e2e/nutrition-add.spec.ts` | `iphone-webkit` | `6 / 0 / 0` | `42.9s` | `60.75, 56.85, 57.61` |
| `e2e/progress-overview.spec.ts` | `desktop-chromium` | `14 / 0 / 0` | `1.5m` | `67.35, 59.43, 58.46` |

Skipped note: the 1 skip in `e2e/targets-editor.spec.ts` on `iphone-webkit` is the pre-existing Chromium-only guard on
line 312. The `e2e/progress-overview.spec.ts` keyboard sub-navigation test (formerly `:365`) now starts at line `359`
(`n3`). `test-results/` was removed after verification.

---

## Fix round 2

Addressed all findings from `docs/notes/B16-UIKIT-recheck.md` (`368fa01`: `RR-1`, `RR-2`, `RR-3`, `n1`, `n2`, `n3`) on
`Kav1n/b16-uikit` after fast-forwarding to `368fa01`.

### Findings and changes

- **`RR-1` (major, `apps/web/src/ui/RadioGroup.tsx`, `e2e/targets-editor.spec.ts`):**
  - Added `getStickyTopBottom(labelRect)` in `RadioGroup.tsx` to detect any active `.sticky` top bar covering the card's
    horizontal range (`position === 'sticky'`, height `< 40%` of viewport, `top <= 4`).
  - When a focused card is taller than the free band between the top obstacle and the bottom tab bar
    (`rect.height + ringPx * 2 > bottomLimit - topLimit`), `revealRadioCard` no longer skips it: if its top ring is
    above `topLimit` or its `[data-ui="control"]` ends below `bottomLimit`, it sets temporary `scrollMarginTop`
    (`topLimit + ringPx + 4`) and calls `label.scrollIntoView({ block: 'start', inline: 'nearest' })`, then restores
    `scrollMarginTop`. Normal cards that fit in the band keep their existing `block: 'nearest'` reveal unchanged.
  - Extended `[B16-F1]` (`e2e/targets-editor.spec.ts:650`) to walk the `Target mode` radio group at `320x568 @ 200%`,
    asserting `ringTop >= stickyBottom` (`>= 0`) and `controlBottom <= tabTop` on all four cards (including the 498 px
    `"Static"` card).
  - **Fail-before proofs on `368fa01` (`73c5d45` code):**
    - `desktop-chromium` (load `17.88, 24.69, 40.58`): **FAILED** — Target mode `"Static"` `top=480, height=498,
      controlBottom=517 > tabTop=488`.
    - `iphone-webkit` (load `18.88, 24.59, 40.30`): **FAILED** — Target mode `"Static"` `top=480, height=498,
      controlBottom=517 > tabTop=488`.
  - **Pass-after proofs:** `e2e/targets-editor.spec.ts` **PASSED** on `desktop-chromium` (`16/0/0`) and
    `iphone-webkit` (`15/0/1`).
- **`RR-2` (major, `apps/web/src/ui/components.test.tsx:945-1062`):**
  - Stubbed `window.requestAnimationFrame` and `cancelAnimationFrame` with a manual queue in the `Radio` reveal test,
    asserting 0 calls + empty queue on pointer click, 1 call with `scrollMarginBottom = '88px'` on keyboard `Tab`,
    0 extra calls when flushing the rAF queue after the card is clear, and explicit `block: 'start'` + `scrollMarginTop
    = '8px'` + rAF re-check behavior on a 498 px tall card (`RR-1`).
  - **5x Vitest verification (`src/ui/components.test.tsx`, `--maxWorkers=2`, `nice -n 10`):**
    1. Run 1: **PASS `27/27`** (`4.54s`, load `18.60, 23.28, 38.69`).
    2. Run 2: **PASS `27/27`** (`5.46s`, load `19.99, 23.49, 38.68`).
    3. Run 3: **PASS `27/27`** (`5.71s`, load `22.70, 23.94, 38.66`).
    4. Run 4: **PASS `27/27`** (`5.77s`, load `25.13, 24.42, 38.74`).
    5. Run 5: **PASS `27/27`** (`5.68s`, load `26.36, 24.70, 38.68`).
- **`RR-3` (minor, `docs/notes/B15B-FIX.md`):** Restored `docs/notes/B15B-FIX.md` from `6f81fae` and rewrapped only
  prose and bullet lines to `<= 120` chars, leaving table rows intact. Verified `git diff --word-diff 6f81fae --
  docs/notes/B15B-FIX.md` reports zero changed words. Corrected the `F5` bullet above.
- **Nits (`n1`, `n2`, `n3` in `docs/notes/B16-UIKIT.md`):**
  - `n1`: Clarified above that on `1440x900` (no tab bar), "unchanged" holds for Chromium while `iphone-webkit` lands
    5 of 12 cards up to 13 px lower due to the 8 px margin (ring still `<= 900`).
  - `n2`: Updated the Fix-round geometry table above so before and after clearance both measure from the ring bottom
    (`-84 -> +5 px` at 320, `-61 -> +4 px` at 390).
  - `n3`: Recorded above that the `e2e/progress-overview.spec.ts` keyboard sub-navigation test moved from `:365` to
    line `359` (targetable with `-g "sub-navigation is reachable"`).

#### Measured before / after geometry on `/targets` (Fix round 2, Chromium)

| Card & viewport | State | Card top..bottom (h) | Ring top | Control bottom | Tab bar top |
| --- | --- | --- | --- | --- | --- |
| `Static` `320x568` @ 200% (L/D) | Before (`73c5d45`) | `480..978 (498)` | `476` | `517` (hidden) | `488` |
| `Static` `320x568` @ 200% (L/D) | After (fix round 2) | `8..506 (498)` | `4` | `45` (clear) | `488` |
| `Active` `390x844` @ 100% (L) | Before (`73c5d45`) | `685..779 (94)` | `681` | `720` (ring `783`) | `787` |
| `Active` `390x844` @ 100% (L) | After (fix round 2) | `685..779 (94)` | `681` | `720` (ring `783`) | `787` |

Side-by-side viewport screenshots saved in
`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/k37-sw-offline/.shots/B16-UIKIT-fix2/index.html`
(`before/after-static-320-200-{light,dark}.png`, `before/after-active-390-100-light.png`) and visually verified.

### Fix-round-2 verification commands and results

- `df -h /`: `16G` free (`>= 10G`).
- `npx prettier --check` on changed code files: **PASS** (`0` added code lines `> 120` chars; `0` lines `> 120` chars
  in `docs/notes/B16-UIKIT.md`; `0` word changes in `docs/notes/B15B-FIX.md`).
- `npm run typecheck`: **PASS** (load `31.04, 26.54, 38.30`).
- `LINT_BASE=8a02a8b npm run lint:changed`: **PASS** (`8` files, `0` errors, `0` warnings).
- `vitest run --maxWorkers=2 src/ui/components.test.tsx`: **PASS `27/27` x 5** (runs & loads listed under `RR-2`).
- `nice -n 10 npm run build && npm run check:bundle`: **PASS** — `187.76 KB` gzip (`555.86 KB` raw, `0.00 KB` delta vs
  `73c5d45`, `12.24 KB` headroom under `200 KB`).

| Spec | Project | Passed / Failed / Skipped | Time | Load (`1m, 5m, 15m`) |
| --- | --- | --- | --- | --- |
| `e2e/targets-editor.spec.ts` | `desktop-chromium` | `16 / 0 / 0` | `50.5s` | `39.15, 29.50, 38.70` |
| `e2e/targets-editor.spec.ts` | `iphone-webkit` | `15 / 0 / 1` | `1.4m` | `34.30, 29.77, 38.21` |
| `e2e/settings-general.spec.ts` | `iphone-webkit` | `7 / 0 / 0` | `47.3s` | `34.26, 30.82, 37.79` |
| `e2e/nutrition-add.spec.ts` | `iphone-webkit` | `6 / 0 / 0` | `22.1s` | `33.00, 31.15, 37.51` |

`test-results/` was removed after verification. No open issues remain for B16-UIKIT.
