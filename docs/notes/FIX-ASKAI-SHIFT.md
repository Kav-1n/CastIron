# FIX-ASKAI-SHIFT — AddFoodPage scroll shift when catalog-loading banner unmounts

## Triage

### Verdict
**Pre-existing WebKit bug, exposed by Batch 18 (`PERF-K99`).** The scroll shift reproduces identically
to the exact pixel (`top = -64`, `deltaTop = -323`) on pre-batch 18 `d5dd4f15` whenever the catalog
finishes loading after `"Not now"` returns. Batch 18 did not break `AddFoodPage`; rather, moving the
catalog load into a module worker (`PERF-K99`) freed the main thread (making Ask AI + `"Not now"`
return faster) while adding module-worker startup overhead, flipping the natural timing order on
`iphone-webkit` so the catalog now finishes *after* `"Not now"` returns instead of *before*.

### Mechanism (verified in CI v2 trace and live probes)
- CI v2 trace (`ci18-failures/askai822-iw-v2/`):
  - `AddFoodPage` loads at `717–761 ms`; `catalogWorker` fetches at `1417 ms`, `catalog.worker` at
    `1460 ms`, `AskAiPage` at `1686 ms`, `data/manifest.json` at `1696 ms`, `foods-generic` at
    `1847 ms`, `exercises` at `1920 ms`, and `housekeeping` (which runs immediately after
    `loadCatalog` resolves in `apps/web/src/app/boot.ts:252-260`) at `2326 ms`.
  - Screencast frame `...471523.jpeg` shows `/food/<day>/add?tab=search` at `scrollY = 0` with the
    `"Food database is loading…"` banner (`AddFoodPage.tsx:949-951`); frame `...471544.jpeg` (21 ms
    later) shows the page scrolled down to center `"Ask AI"` (`top = 259`, `scrollY = 699`) with the
    bottom edge of the banner peeking at the top; frame `...471665.jpeg` (121 ms later) shows the
    banner unmounted and `"Search / Recent"` at the top of the viewport, pushing `"Ask AI"` to
    `top = -64`.
- Root cause in WebKit's scroll-anchoring engine (verified directly in Playwright WebKit & Chromium):
  - At `320x568` with `200%` text, the `"Food database is loading…"` banner plus its flex `gap-3`
    (`12 px`) is `411 px` tall (`scrollY` to center Ask AI drops from `699` to `288`).
  - Both Chromium and modern Playwright WebKit report `CSS.supports('overflow-anchor', 'auto') ===
    true` and apply CSS Scroll Anchoring synchronously during layout when `oldScrollY <= newMaxScrollY`
    (so gating a fix on `!CSS.supports(...)` or setting `overflow-anchor: none` on the banner would
    **not** fix Playwright WebKit).
  - However, whenever removing the banner shrinks the document so `newMaxScrollY < oldScrollY`
    (e.g. `320x568 / 200%` Ask AI return where `oldScrollY = 699 > newMaxScrollY = 611`, or
    `390x844 / 100%` scrolled into the lower half of a search list where `oldScrollY = 719 >
    newMaxScrollY = 695`), WebKit clamps `scrollY` to `newMaxScrollY` and **drops scroll anchoring**,
    shifting content below the banner upward (`-323 px` at `320/200%` -> `top = -64`; `-60 px` at
    `390/100%`). Chromium anchors cleanly to `oldScrollY - bannerHeight` (`288` / `635`, `deltaTop =
    0`). Older WebKit/Safari without `overflow-anchor` drops anchoring at every scroll position.

### Deterministic probe results (Phase 1)
Holding the catalog load (`/assets/catalogWorker-*.js` on `587fd104`; `/data/manifest.json` on
`d5dd4f15` so `AddFoodPage`'s own core `catalog-*.js` chunk is not blocked) until `"Not now"`
returns, `Ask AI` is focused, and `220 ms` + 2 rAFs pass, then releasing, waiting for the banner to
hide and 2 rAFs:

| Build | Project | Load | Before (`top`, `scrollY`) | After (`top`, `scrollY`) | `deltaTop` | Result |
|---|---|---:|---|---|---:|---|
| `d5dd4f15` (pre-B18) | `iphone-webkit` | `48.19` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `d5dd4f15` (pre-B18) | `desktop-webkit` | `48.62` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `d5dd4f15` (pre-B18) | `desktop-chromium` | `46.97` | `259`, `699` | `259`, `288` | `0` | **PASS** |
| `587fd104` (Batch 18) | `iphone-webkit` | `40.88` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `587fd104` (Batch 18) | `desktop-webkit` | `41.25` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `587fd104` (Batch 18) | `desktop-chromium` | `41.82` | `259`, `699` | `259`, `288` | `0` | **PASS** |

### Natural timing (`iphone-webkit`, unthrottled, 2 single runs per build)
Timestamps are wall ms from `page.goto('/food/<day>/add?tab=search')`; `housekeeping` starts
immediately after `loadCatalog` resolves (`boot.ts:252-260`).

| Build # | Load | `askVis` | `notNow` | `focused` | `manifest` | `housekeep` | Banner at return | Final `top` |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| `d5dd4f15` #1 | `41.72` | `1740 ms` | `2469 ms` | `2858 ms` | `1566 ms` | `2277 ms` | Gone (`false`) | `259` |
| `d5dd4f15` #2 | `45.18` | `2094 ms` | `3068 ms` | `3637 ms` | `2227 ms` | `3142 ms` | Gone (`false`) | `259` |
| `587fd104` #1 | `40.95` | `1495 ms` | `2056 ms` | `2572 ms` | `1951 ms` | `2730 ms` | Unmounting | `-64` |
| `587fd104` #2 | `39.39` | `1502 ms` | `1900 ms` | `2341 ms` | `1753 ms` | `2525 ms` | Visible (`true`) | `-64` |

- On `d5dd4f15`, in-process catalog parsing/IDB writes ran on the main thread, stretching
  `askVis -> notNow` to `729–974 ms`, so `loadCatalog` finished (`housekeep` at `2277 / 3142 ms`)
  *before* `"Not now"` returned (`2858 / 3637 ms`).
- On `587fd104`, moving the load off the main thread cut `askVis -> notNow` to `398–561 ms`, while
  module worker boot delayed `manifest.json` (`1753–1951 ms` vs `1566 ms`), placing catalog
  completion (`housekeep` at `2525 / 2730 ms`) *after* `"Not now"` returned (`2341 / 2572 ms`),
  triggering the pre-existing WebKit scroll-anchoring bug on both runs.

---

## Fix

### What changed and why
- Added a zero-DOM helper component `ScrollAnchor` in
  `apps/web/src/features/nutrition/add/ScrollAnchor.tsx` and wrapped the catalog-loading banner slot
  above the search row (`searchRowRef`) in `apps/web/src/features/nutrition/add/AddFoodPage.tsx`
  (`+8/-4` lines; no copy, layout, styling, tap-count, or DOM-tree changes; `0.00 KB` added to
  initial bundle, `+0.19 KB` gzip in lazy `AddFoodPage` chunk).
- **Why `getSnapshotBeforeUpdate` + `componentDidUpdate` checking synchronous `viewportShift`:**
  1. `CSS.supports('overflow-anchor', 'auto')` is `true` on modern Playwright WebKit, and setting
     `overflow-anchor: none` on the banner still fails WebKit's `oldScrollY > newMaxScrollY` clamp
     bug (verified directly in WebKit).
  2. Both Chromium and WebKit run native scroll anchoring synchronously during layout when
     `getBoundingClientRect()` is read in `componentDidUpdate`. Comparing `before.viewportTop`
     (measured in `getSnapshotBeforeUpdate` right before DOM mutation) against `after.viewportTop`
     immediately after DOM mutation (before paint) detects *actual* unanchored shift:
     - On **Chromium** (and non-clamped modern WebKit), `before.viewportTop - after.viewportTop <=
       0.5`, so `ScrollAnchor` returns early and **never calls `window.scrollTo`** (zero
       double-scrolling).
     - On **WebKit when anchoring drops** (both the `oldScrollY > newMaxScrollY` clamp bug and
       older Safari without `overflow-anchor`), `viewportShift > 0.5`, `docDelta = before.docTop -
       after.docTop > 0.5`, and `after.docTop < before.scrollTop` (user scrolled past the collapsed
       region's top edge). `ScrollAnchor` computes `Math.max(0, before.scrollTop - docDelta)` (using
       `before.scrollTop`, not the clamped `after.scrollTop`) and restores `scrollTop` synchronously
       before paint (`window.scrollTo({ top, left, behavior: 'instant' })` or `container.scrollTop`
       for scrollable ancestors).
  3. Zero scroll listeners, zero `ResizeObserver`, zero extra DOM nodes, and zero single-frame jump.

### Files changed
- `apps/web/src/features/nutrition/add/ScrollAnchor.tsx` (new, 102 lines): zero-DOM scroll-anchor
  component and pure `computeAnchoredScrollTop` / `findScrollContainer` helpers.
- `apps/web/src/features/nutrition/add/ScrollAnchor.test.tsx` (new, 259 lines): Vitest suite
  covering WebKit clamp-bug compensation, older-WebKit compensation, Chromium no-op (no
  double-scroll), scrollable ancestor container, and boundary cases.
- `apps/web/src/features/nutrition/add/AddFoodPage.tsx` (`+8/-4` lines): attaches `searchRowRef` and
  wraps the catalog-loading banner slot in `<ScrollAnchor anchorRef={searchRowRef}>`.
- `e2e/askai-shift.spec.ts` (new, 241 lines): 3 deterministic Playwright tests covering `"Not now"`
  at `320x568 / 200%`, `"Back to Search"` at `320x568 / 200%`, and manual scroll at `390x844 / 100%`.
- `docs/notes/FIX-ASKAI-SHIFT.md`: this triage and verification note.

---

## Fail-before / pass-after (`e2e/askai-shift.spec.ts`)

| Engine | Before (`587fd104`) | After (`4111f20b` + `2fab9547`) |
|---|---|---|
| `iphone-webkit` | **3/3 FAILED** (`Not now` `-64`, `Back` `-64`, `390x844` `293 -> 233`) | **3/3 PASSED** (load `18.14`, `10.2 s`) |
| `desktop-webkit` | **3/3 FAILED** (`Not now` `-64`, `Back` `-64`, `390x844` `293 -> 233`) | **3/3 PASSED** (load `18.79`, `11.0 s`) |
| `desktop-chromium` | **3/3 PASSED** (native anchoring intact) | **3/3 PASSED** (load `18.47`, `7.5 s`) |

---

## Commands & proofs

All browser runs ran single-spec with `nice -n 10 dbus-run-session -- npx playwright test <spec>
--workers=1 --retries=0 --trace=off` (`E2E_PORT=4964`). Runs that started above load `12` are
report only (Batch 18 CI v2 / shared host activity); no `heavy.sh` run was queued.

| Command | Load at start | Result |
|---|---:|---|
| `npx prettier --check` (4 changed files) | `15.80` | PASS (rc `0`) |
| `npm run typecheck` | `15.80` | PASS (rc `0`) |
| `LINT_BASE=587fd104 npm run lint:changed` (`4` files) | `18.38` | PASS (rc `0`) |
| `npx vitest run .../ScrollAnchor.test.tsx .../AddFoodPage.test.tsx --maxWorkers=2` | `17.84` | PASS (`2/2` files, `38/38` tests) |
| `npm run build` (fixture build, `"source": "fixtures"`) | `21.27` | PASS (`2.21 s`) |
| `npm run check:bundle` | `21.27` | PASS (`184.22 KB` gz, `15.78 KB` headroom) |
| `npm run perf:chunks` | `21.27` | PASS (`11` init / `195` lazy `911.85 KB` gz, `1` WASM) |
| `e2e/askai-shift.spec.ts` (`desktop-chromium`) | `18.47` | PASS (`3/3`, `7.5 s`, report only) |
| `e2e/askai-shift.spec.ts` (`iphone-webkit`) | `18.14` | PASS (`3/3`, `10.2 s`, report only) |
| `e2e/askai-shift.spec.ts` (`desktop-webkit`) | `18.79` | PASS (`3/3`, `11.0 s`, report only) |
| `e2e/nutrition-layout.spec.ts` (`desktop-chromium`, incl. `:822`) | `18.60` | PASS (`15/15`, `32.5 s`, report only) |
| `e2e/nutrition-layout.spec.ts` (`iphone-webkit`, incl. `:822`) | `21.93` | PASS (`9` passed, `6` skipped, `28.9 s`, report only) |
| `e2e/nutrition-layout.spec.ts` (`desktop-webkit`, incl. `:822`) | `23.89` | PASS (`11` passed, `4` skipped, `35.6 s`, report only) |
| `e2e/a11y/axe.spec.ts -g "Add Food"` (`desktop-chromium`) | `21.10` | PASS (`2/2`, `51.6 s`, report only) |
| `e2e/a11y/axe.spec.ts -g "Add Food"` (`iphone-webkit`) | `19.28` | PASS (`2/2`, `54.0 s`, report only) |

---

## Visual approval sheet (`.shots/ASKAI-sheet/`, uncommitted)

- Paths: `.shots/ASKAI-sheet/index.html`, `.shots/ASKAI-sheet/sheet.png` (`1584 px` wide, `8/8`
  images loaded, `0` broken), `.shots/ASKAI-sheet/img/` (`8` PNGs). Existing `.shots/` folders
  (`B18-sheet`, `ON2-sheet`, `perf-k100`) were left untouched.
- Engine: `iphone-webkit` (`320x568` at `200%` text returning from Ask AI `"Not now"`, and
  `390x844` at `100%` normal text scrolled down search results), before (`587fd104`) vs after fix,
  captured right before and 2 rAFs after releasing the held catalog load:
  - Row 1 (`320x568 / 200%`): Before `Ask AI` `259 -> -64` (`scrollY 699 -> 611`, `delta -323 px`);
    After `Ask AI` `259 -> 260` (`scrollY 699 -> 287`, `delta 1 px`).
  - Row 2 (`390x844 / 100%`): Before `Row 06` `293 -> 233` (`scrollY 719 -> 695`, `delta -60 px`);
    After `Row 06` `293 -> 294` (`scrollY 719 -> 634`, `delta 1 px`).
- Visually inspected `sheet.png` and individual post-unmount frames: zero clipping, clear framing,
  accurate captions, and exact match to the CI v2 failure frame before fix.

---

## Merge fit (`git merge-tree --write-tree`)

| Target ref | SHA | Result |
|---|---|---|
| `refs/coord/batch18` | `587fd104` | CLEAN (rc `0`) |
| `origin/Kav1n/test-as177` | `cd1d2ba1` | CLEAN (rc `0`) |
| `origin/Kav1n/segctrl-ro` | `d6af4722` | CLEAN (rc `0`) |
| `origin/Kav1n/fix-onboarding-footer` | `9fad3199` | CLEAN (rc `0`) |
| `origin/Kav1n/sync-import-fail` | `496eec7e` | CLEAN (rc `0`) |

---

## Open issues
- All browser runs started above host load `12` (report only) and no `heavy.sh` run was queued while
  Batch 18 CI v2 / gate holds the queue; counted verification happens in the batch gate / CI.
- `ScrollAnchor` protects status lines inside `AddFoodPage` above the search field. Shell-level
  banners in `Shell.tsx` (`[data-shell-banners]`) were out of scope for this task.

---

## Fix round

Addresses both minor findings (`M1`, `M2`) and all three nits (`N1`, `N2`, `N3`) from
`docs/notes/FIX-ASKAI-SHIFT-review.md` (`47e5b7e9`, verdict `PASS WITH NITS`) on top of `803d3e99`.

### What changed and why
1. **Unmount-only snapshot & `window.scrollY` first (`M1`, `5aa8cba8`):**
   - `apps/web/src/features/nutrition/add/ScrollAnchor.tsx` now gates `getSnapshotBeforeUpdate` on
     `prevProps.children` transitioning from present to absent (`null` / `undefined` / `false`) and
     checks `window.scrollY > 0` before walking ancestors with `findScrollContainer`.
   - Kept the `ScrollAnchor` props API and `AddFoodPage.tsx` call site unchanged so
     `origin/Kav1n/fix-search-stale` (`79b87f5e`) merges cleanly with zero conflicts.
   - Updated the `ScrollAnchor.tsx` doc comment to say "unmounts" (matching the sole caller).
   - Added a Vitest guard in `ScrollAnchor.test.tsx` asserting zero `getComputedStyle` /
     `getBoundingClientRect` calls across non-unmount re-renders and zero `getComputedStyle` calls
     on unmount when `window.scrollY > 0`.
2. **Round compensated `scrollTop` (`N2`, `5aa8cba8`):**
   - `computeAnchoredScrollTop` now rounds `before.scrollTop - docDelta` with `Math.round`, so
     WebKit lands on `288` (`Ask AI` top `259`, `delta = 0 px`) and `635` (`Row 06` top `293`,
     `delta = 0 px`), matching Chromium exactly. Updated `ScrollAnchor.test.tsx` with fractional
     rounding assertions (`287.875 -> 288`, `634.8125 -> 635`).
3. **E2E instant-scroll counter & unclamped scenario (`M2` & `N1`, `1422ea02`):**
   - Updated `e2e/askai-shift.spec.ts` header comment (`N1`) to describe WebKit's clamp-induced
     scroll-anchoring drop accurately.
   - Added `installInstantScrollCounter` wrapping `window.scrollTo` for `behavior: 'instant'` calls
     (nothing else in `AddFoodPage` calls `scrollTo` with `behavior: 'instant'` during unmount) and
     asserted per-engine counts: `0` on `desktop-chromium` and `1` on WebKit across all 3 clamped
     tests, plus a 4th unclamped `390x844` test (`28` seeded foods, `scrollY = 320`) asserting `0`
     calls on all 3 engines and `<= 1 px` shift across all 4 tests.
4. **Visual approval sheet updated (`N3`, `.shots/ASKAI-sheet/`, uncommitted):**
   - Retook all 4 `after` shots on `5aa8cba8`, updated header to name both `587fd104` and
     `5aa8cba8`, updated captions to the rounded `0 px` deltas (`Ask AI 259`, `scrollY 288`,
     `delta 0 px`; `Row 06 293`, `scrollY 635`, `delta 0 px`), re-rendered `sheet.png` (`8/8`
     images loaded, `0` broken), and visually inspected `sheet.png`. All other `.shots/` folders
     (`B18-sheet`, `ON2-sheet`, `perf-k100`) were left untouched.

### Targeted proofs (M1 & M2)
- **M1 (`getComputedStyle` count while typing 10 chars `" oat bar 0"` scrolled at `390x844` on
  `desktop-chromium`, 40 custom foods):**
  - Before (`803d3e99`, load `39.49`): **`104`** `getComputedStyle` calls.
  - After (`5aa8cba8`, load `28.89`): **`0`** `getComputedStyle` calls.
- **M2 mutation (b) proof (dropping `if (viewportShift <= 0.5) return null;` in `ScrollAnchor.tsx`
  and running `e2e/askai-shift.spec.ts` on `desktop-chromium`, load `25.98`):**
  - **4/4 FAILED** (`Expected: 0, Received: 1` on every test), confirming the E2E spec now catches
    any Chromium double-scroll regression directly. Restored and rebuilt cleanly afterward.

### Checks (fix round)

All browser runs ran single-spec with `nice -n 10 dbus-run-session -- npx playwright test <spec>
--workers=1 --retries=0 --trace=off` (`E2E_PORT=4964`; all started above load `12` -> report only;
no `heavy.sh` run).

| Command | Load | Result |
|---|---:|---|
| `npx prettier --check` (3 changed files) | `28.76` | PASS (rc `0`) |
| `npm run typecheck` | `28.76` | PASS (rc `0`) |
| `LINT_BASE=587fd104 npm run lint:changed` (`4` files) | `30.02` | PASS (rc `0`) |
| `nice -n 10 npx vitest run .../nutrition/add --maxWorkers=2` | `28.10` | PASS (`7/7`, `67/67`) |
| `npm run build` (fixture build, `"source": "fixtures"`) | `28.10` | PASS (rc `0`) |
| `npm run check:bundle` | `28.10` | PASS (`184.22 KB` gz, `15.78 KB` headroom) |
| `npm run perf:chunks` | `28.10` | PASS (`11` init / `195` lazy `911.86 KB` gz) |
| `e2e/askai-shift.spec.ts` (`desktop-chromium`) | `21.04` | PASS (`4/4`, `12.2 s`, report only) |
| `e2e/askai-shift.spec.ts` (`iphone-webkit`) | `23.36` | PASS (`4/4`, `19.1 s`, report only) |
| `e2e/askai-shift.spec.ts` (`desktop-webkit`) | `29.35` | PASS (`4/4`, `16.5 s`, report only) |
| `e2e/nutrition-layout.spec.ts` (`desktop-chromium`) | `29.26` | PASS (`15/15`, `38.3 s`, report only) |
| `e2e/nutrition-layout.spec.ts` (`iphone-webkit`) | `31.86` | PASS (`9` pass, `6` skip, `33.9 s`, report only) |
| `e2e/nutrition-layout.spec.ts` (`desktop-webkit`) | `30.49` | PASS (`11` pass, `4` skip, `43.0 s`, report only) |

### Merge fit (fix round, `git merge-tree --write-tree`)

| Target ref | SHA | Result |
|---|---|---|
| `origin/Kav1n/fix-search-stale` | `79b87f5e` | CLEAN (rc `0`) |
| `refs/coord/batch18` | `587fd104` | CLEAN (rc `0`) |
| `origin/Kav1n/segctrl-ro` | `a139e4fd` | CLEAN (rc `0`) |
| `origin/Kav1n/fix-onboarding-footer` | `82107e46` | CLEAN (rc `0`) |
| `origin/Kav1n/test-as177` | `2ed8ae36` | CLEAN (rc `0`) |
| `origin/Kav1n/sync-import-fail` | `df09b9cb` | CLEAN (rc `0`) |
