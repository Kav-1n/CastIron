# B16-FOOD — Open Food Findings (Q3F-2 Re-check 2, Re-check 1, Q4-BUG-4)

- **Branch:** `Kav1n/b16-food` (based on `refs/coord/batch15b` at `8a02a8b`)
- **Date:** 2026-12-09
- **Model:** Gemini 4 Neon

## 1. Outcome per Finding

| Item | Finding | Status | Implementation (`file:line`) | Guarding test(s) & project(s) |
| --- | --- | --- | --- | --- |
| 2a | **m1** (cold-load Ask AI link off-screen at 320×568 / 200% text) | **Fixed** | `apps/web/src/features/nutrition/add/AddFoodPage.tsx:652-691` — calls `focus()` + `scrollIntoView({ block: 'center' })` immediately and schedules two-rAF + 150 ms follow-up scroll in an unmount-only ref so cold-hydration state changes cannot cancel the scroll | `e2e/nutrition-layout.spec.ts` (`[AskAI]` cold-load 320×568 / 200% init-script case checked after 500 ms; `desktop-chromium` + `iphone-webkit`) |
| 2b | **m2** (AskAiPage dynamic back label) & **n1** (test real Back after Continue, drop dead branch) | **Fixed** | `apps/web/src/features/nutrition/ask-ai/copy.ts:16-30` (`backLabelForTab`); `apps/web/src/features/nutrition/ask-ai/AskAiPage.tsx:124` (`aria-label={backLabelForTab(returnTab)}`) | `apps/web/src/features/nutrition/ask-ai/AskAiPage.test.tsx` (all 5 tabs + invalid fallback after `Continue`); `e2e/nutrition-layout.spec.ts` (`[AskAI]` accepts `Continue` and clicks `'Back to Recent'` / `'Back to Search'`; dead `'Back to Add food'` branch removed) |
| 2c | **Q4-BUG-4** (390/200%) | **Fixed** | `MacroSummary.tsx` (`@[16rem]:flex-row`) | `reflow`, `nutrition-layout` |
| 2d | **Remaining/Consumed** | **Fixed** | `MacroSummary.tsx` (`@[16rem]:w-auto`) | `nutrition-layout` (`Reflow320`) |
| 2e | **5-digit `EnergyRing`** (`"19,251"`) overlapping inner arc | **Fixed** | `apps/web/src/ui/Progress.tsx:169-216` (**only `EnergyRing` edited**) — steps `centerValue` down to `var(--text-sm)` for 6–7 chars (`"19,251"`) and `var(--text-xs)` for 8+ chars with `px-[16%]`, `tabular-nums`, and `whitespace-nowrap` | `apps/web/src/ui/components.test.tsx`; `e2e/nutrition-layout.spec.ts` (`[EnergyRing5d]` verifies all 4 corners of `"19,251"` sit strictly inside `innerR = 34/92 * width` at 100% and 200% text on `desktop-chromium` + `iphone-webkit`) |
| 2f | **n4** (single nowrap-span unit mechanism + `\b` before `[PCF]`) & **n6** (`[Reflow320]` cross-node join, long entry, Timeline) | **Fixed** | `apps/web/src/features/nutrition/format.ts:9-38` (removed `NBSP`, `keepUnit`, `keepUnitsInText`; added `\b` before `[PCF]`); `apps/web/src/features/nutrition/components/MacroSummary.tsx:90-98, 147, 193` (CSS `inline-flex flex-wrap whitespace-nowrap` on `MeterBar` value/subtext); `apps/web/src/ui/MiniBarChart.tsx:101-103, 444, 745, 754` (coordinator-approved optional `summaryContent?: ReactNode`); `apps/web/src/features/nutrition/diary/WeekStrip.tsx:114-127` (`summaryContent={<NoBreakUnits text={model.summary} />}` + `[&_td]:whitespace-nowrap`) | `format.test.ts` (`XYZP 5 g`), `summary.test.tsx` (zero `\u00a0`), `MiniBarChart.test.tsx` (`summaryContent` + fallback); `e2e/nutrition-layout.spec.ts` (`[Reflow320]` cross-node `Range` scan across Sections + Timeline with `3,000 g` oats entry on `desktop-chromium` + `iphone-webkit`) |
| 2g | **n5** (Ask AI on Quick tab matches soft accent + sparkle style) | **Fixed** | `apps/web/src/features/nutrition/add/AddFoodPage.tsx:88-95, 1081-1102` — Quick tab Ask AI link uses shared `ASK_AI_LINK_CLASSES` (`bg-accent-soft`) + `<Sparkles />` icon; dropped unused `LINK_BUTTON_CLASSES` import | `apps/web/src/features/nutrition/ask-ai/AskAiEntry.test.tsx` |
| 2h | **n2** (`[F3]` skeleton height within 15% of loaded card at 200% text) | **Fixed** | `e2e/nutrition-layout.spec.ts:478-555` (`DiaryPage.tsx` untouched) — `MutationObserver` records `[aria-label="Loading this day's totals"]` height and asserts `skelH > 0` and within 15% of loaded summary card at 200% text | `e2e/nutrition-layout.spec.ts` (`[F3]` on `desktop-chromium`) |
| 2i | **N5** (Multi-Add typed values across section change) | **Fixed** | `apps/web/src/features/nutrition/add/AddFoodPage.test.tsx:835-849` — types lines into Multi-Add, rerenders with a new section prop, asserts mode stays Multi-Add and typed lines survive | `apps/web/src/features/nutrition/add/AddFoodPage.test.tsx` |
| 2j | **N7** (split lines > 120 chars in `AddFoodPage.tsx`) | **Fixed** | `apps/web/src/features/nutrition/add/AddFoodPage.tsx:88-109, 938-941, 1152-1161` — split `ASK_AI_LINK_CLASSES`, `PAGE_HEADER_CLASSES`, `PAGE_HEADING_CLASSES`, and `createCustomHref`; zero lines > 120 chars remain | `awk 'length($0) > 120'` on `AddFoodPage.tsx` and full diff vs `8a02a8b` (0 lines) |

## 2. Files Changed

- `apps/web/src/features/nutrition/add/AddFoodPage.tsx` (m1, n5, N7)
- `apps/web/src/features/nutrition/add/AddFoodPage.test.tsx` (N5)
- `apps/web/src/features/nutrition/ask-ai/AskAiPage.tsx` (m2)
- `apps/web/src/features/nutrition/ask-ai/copy.ts` (m2)
- `apps/web/src/features/nutrition/ask-ai/AskAiEntry.test.tsx` (n5)
- `apps/web/src/features/nutrition/ask-ai/AskAiPage.test.tsx` (m2, n1)
- `apps/web/src/features/nutrition/components/MacroSummary.tsx` (Q4-BUG-4, 2d, n4)
- `apps/web/src/features/nutrition/diary/WeekStrip.tsx` (n4)
- `apps/web/src/features/nutrition/diary/summary.test.tsx` (Q4-BUG-4, n4)
- `apps/web/src/features/nutrition/format.ts` (n4)
- `apps/web/src/features/nutrition/format.test.ts` (n4)
- `apps/web/src/ui/Progress.tsx` (`EnergyRing` only: 2e, n4)
- `apps/web/src/ui/components.test.tsx` (`EnergyRing` 5-digit test: 2e)
- `apps/web/src/ui/MiniBarChart.tsx` (**coordinator-approved in `msg_8c8e2cd79214`**: added optional `summaryContent?: ReactNode` so `WeekStrip` renders `<NoBreakUnits text={model.summary} />` while keeping `summary: string` as `aria-label` and fallback; `TodayCard` and `ReadinessCard` unchanged)
- `apps/web/src/ui/MiniBarChart.test.tsx` (unit test for `summaryContent` and plain fallback)
- `e2e/a11y/reflow.spec.ts` (`Q4-BUG-4` test enabled + `/food/<today>` exclusion removed only)
- `e2e/nutrition-layout.spec.ts` (m1, m2/n1, n2, n6, 2d, 2e)
- `docs/notes/B16-FOOD.md`

## 3. Fail-Before Proofs (on base `8a02a8b`)

| Proof | Command / target | Result on `8a02a8b` | Load average |
| --- | --- | --- | --- |
| **m2 / n1** unit | `AskAiPage.test.tsx` | **FAIL** — `Unable to find role="button" and name "Back to Search"` (static `"Back to Quick add"`) | `26.31, 35.83, 38.77` |
| **n5** unit | `AskAiEntry.test.tsx` | **FAIL** — Quick tab Ask AI link lacked `bg-accent-soft` and `<svg>` sparkle icon | `26.31, 35.83, 38.77` |
| **n4** unit | `format.test.ts` | **FAIL** — `splitUnitTokens('XYZP 5 g')` glued `'P 5 g'` without `\b` | `26.31, 35.83, 38.77` |
| **2e** unit | `components.test.tsx` | **FAIL** — 5-digit `EnergyRing` `"19,251"` rendered at `text-[length:var(--text-lg)]` | `26.31, 35.83, 38.77` |
| **Q4-BUG-4** E2E | `e2e/a11y/reflow.spec.ts -g "Q4-BUG-4"` (`desktop-chromium`) | **FAIL** — `scrollWidth=425 > clientWidth=390 (span[r=425]:"137 g left", span[r=425]:"201 g left")` | `26.78, 35.61, 38.66` |

## 4. Verification Commands & Results

### Static, unit, build, and bundle checks

| Command | Result | Load average |
| --- | --- | --- |
| `npx prettier --check` (all 17 changed code/test files) | **PASS** | `37.45, 36.48, 36.68` |
| `git diff -U0 8a02a8b ... \| awk 'length($0) > 121'` & `AddFoodPage.tsx` `> 120` | **PASS** (**0 lines** over 120 chars) | `37.45, 36.48, 36.68` |
| `npm run typecheck` (all workspaces + `e2e`) | **PASS** | `38.54, 36.72, 36.75` |
| `LINT_BASE=8a02a8b npm run lint:changed` (18 files) | **PASS** (0 errors, 0 warnings) | `38.39, 36.98, 36.85` |
| Vitest (`--maxWorkers=2`, 10 touched test files) | **PASS** (**10/10 files, 218/218 tests**, 30.67 s) | `39.28, 37.30, 36.96` |
| `npm run build` & `npm run check:bundle` | **PASS** (**`187.76 KB` gzip**, `12.24 KB` headroom under 200 KB) | `39.28, 37.30, 36.96` |

### E2E runs (`nice -n 10`, `--workers=1 --retries=0 --trace=off`, one spec and project per run)

| Spec | Project | Passed | Failed | Skipped | Duration | Load average |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `e2e/nutrition-layout.spec.ts` | `desktop-chromium` | 14 | 0 | 0 | 1.1 m | `49.72, 41.70, 38.63` |
| `e2e/a11y/reflow.spec.ts` | `desktop-chromium` | 6 | 0 | 2 | 1.4 m | `57.36, 45.84, 40.36` |
| `e2e/nutrition-ask-ai.spec.ts` | `desktop-chromium` | 17 | 0 | 0 | 1.3 m | `55.36, 48.79, 42.01` |
| `e2e/nutrition-add.spec.ts` | `desktop-chromium` | 6 | 0 | 0 | 15.2 s | `37.79, 45.26, 41.42` |
| `e2e/nutrition-diary.spec.ts` | `desktop-chromium` | 8 | 0 | 0 | 29.9 s | `28.41, 42.51, 40.61` |
| `e2e/nutrition-today.spec.ts` | `desktop-chromium` | 3 | 0 | 0 | 12.4 s | `22.49, 39.29, 39.61` |
| `e2e/ui-refresh-today.spec.ts` (run 1, `timeout 240`) | `desktop-chromium` | — | — | — | timed out in test 3 (`exit 124`, tests 1–2 passed) | `22.35, 37.93, 39.15` |
| `e2e/ui-refresh-today.spec.ts` (run 2, `timeout 600`) | `desktop-chromium` | 10 | 0 | 0 | 7.9 m | `27.17, 30.59, 35.77` |
| `e2e/nutrition-layout.spec.ts` | `iphone-webkit` | 8 | 0 | 6 | 28.6 s | `20.00, 24.74, 30.94` |
| `e2e/nutrition-ask-ai.spec.ts` | `iphone-webkit` | 13 | 0 | 4 | 1.0 m | `23.09, 25.07, 30.79` |
| `e2e/a11y/reflow.spec.ts` | `iphone-webkit` | 6 | 0 | 2 | 1.0 m | `28.62, 26.52, 30.89` |

## 5. Before / After Pictures (`.shots/B16-FOOD/`, gitignored)

- Side-by-side contact gallery: `.shots/B16-FOOD/index.html` (28 pairs / 56 PNGs; before captured on `8a02a8b`, after on `Kav1n/b16-food`; all key after shots visually inspected):
  - `/food/<day>` at 390×844 and 320×568, 100% and 200% text, light & dark (`food-{390,320}-{100,200}-{light,dark}.png`, plus `food-toggle-320-200-{light,dark}.png`)
  - Today's Nutrition card at 390×844 and 320×568, 100% and 200% text, light & dark (`today-{390,320}-{100,200}-{light,dark}.png`)
  - 5-digit `EnergyRing` (`"19,251"`) at 390×844, 100% and 200% text, light & dark (`ring5d-390-{100,200}-{light,dark}.png`)
  - Add Food Quick & Search tabs at 390×844, light & dark (`add-{quick,search}-390-{light,dark}.png`)
  - Ask your AI header & back button from Recent at 390×844, light & dark (`ask-ai-back-390-{light,dark}.png`)

## 6. Decisions

- **Pure nowrap-span unification (`n4`):** Coordinator approved (`msg_8c8e2cd79214`) adding optional `summaryContent?: ReactNode` to `apps/web/src/ui/MiniBarChart.tsx` so `WeekStrip` renders `<NoBreakUnits text={model.summary} />` while preserving plain `summary: string` as `aria-label` and fallback. Combined with `whitespace-nowrap` in `EnergyRing` and flex-wrap nowrap classes on `MacroSummary`'s `MeterBar`s, `NBSP` / `keepUnit` / `keepUnitsInText` were removed completely.
- **Container query threshold (`Q4-BUG-4`, `m1`, `n-a`):** `@[16rem]:flex-row` on `@container` `MacroSummary`
  keeps side-by-side layout from about `16rem` of summary width (including `/food` at `1024x768`, `17.06 rem`,
  `/today` at `1280x800`, and `/today` at `320x568`, `16.88 rem`; Protein and Carbs meters take two lines
  `53/53/32/32 px` at `/food` `1024x768` and `/today` `320x568`), while `/food` at `320x568` (`15.88 rem`) and
  390/320 px at 200% text (`8.1` / `5.9 rem`) stack cleanly.
- **Remaining / Consumed (`2d`):** On `batch15b`, `SegmentedControl` stacks at narrow widths; `w-full
  @[16rem]:w-auto` inside `flex w-full @[16rem]:justify-end` in `MacroSummary.tsx` gives it full width below
  `16rem` without editing `RadioGroup.tsx`.

## 7. Fix round (2026-12-09, addressing `Kav1n/b16-food-review`)

Merged `origin/Kav1n/b15b-fix-check` (`9c6e525`) with `--no-ff` before making any edits (0 conflicts).

### Findings addressed

- **B1 (blocking — week-strip data table overflow & axe at 390/320 px):** Dropped `[&_td]:whitespace-nowrap` from
  `apps/web/src/features/nutrition/diary/WeekStrip.tsx:117` so status cells wrap and the 390 px table fits cleanly
  (`338 / 338 px` vs `432 / 338 px` before). Because the base table still overflows at 320 px (`281 / 268 px`),
  `apps/web/src/ui/MiniBarChart.tsx` now observes its table overflow wrapper and adds `tabIndex={0}`,
  `role="region"`, and `aria-label` (table caption) only while `scrollWidth > clientWidth + 1` (untouched when no
  overflow, so `TodayCard` and `ReadinessCard` look identical). Added unit test in `MiniBarChart.test.tsx` and
  a `320x568` `[NU-9]` axe + focusability test in `e2e/charts.spec.ts` (runs on both Chromium and WebKit).
- **M1 (major — deterministic m1 guard):** Added a deterministic unit test in
  `apps/web/src/features/nutrition/add/AddFoodPage.test.tsx` (`B16 M1`) that holds `requestAnimationFrame`,
  changes router state (`__TSR_key` / clears `focusAskAi`) and rerenders, then flushes frames and timers and
  asserts `scrollIntoView({ block: 'center' })`. Kept the E2E cold-load test as a smoke test with a comment.
- **n1 (150 ms follow-up guard):** Updated `apps/web/src/features/nutrition/add/AddFoodPage.tsx:682-699` so the
  two-rAF scroll still overcomes cold-load router scroll restoration, updates `settledScrollY`, and the 150 ms
  follow-up only re-centres when `document.activeElement === link && window.scrollY === settledScrollY` (never
  refocuses from `document.body`). Added unit tests covering both scroll-away and blur-to-body (`B16 n1`).
- **m1 (desktop side-by-side at 1024x768):** Lowered `MacroSummary.tsx` container threshold from `@[19rem]:` to
  `@[16rem]:` (`256 px` at 100%, `512 px` at 200%). `/food` at `1024x768` (`273 px = 17.06 rem`) is side by side
  again at 100% text while 390/320 px at 200% stay stacked. Pinned `/food 1024x768`, `/today 1280x800`, and
  `/food 390x844 @ 200%` in `e2e/nutrition-layout.spec.ts` (`[MacroSummary16rem]`). Corrected lines 13 & 94 above.
- **m2 & n4 (Consumed ring label clearance & locators):** Updated `EnergyRing` only in
  `apps/web/src/ui/Progress.tsx:176-237` to split long labels (`>= 11` chars, e.g. `"/ 2,200 kcal"`) onto two lines
  (`"/ 2,200"` above `"kcal"` at `0.625rem`, `leading-[1.05]`) with `leading-none` on `centerValue` when split,
  and added `data-ring-value` and `data-ring-label` attributes. Measured max corner distance at 390 px:
  - 100% (`innerR = 32.5 px`): value `31.3 px`, label `25.2 px` (before: label `34.2 px`)
  - 200% (`innerR = 65.0 px`): value `63.8 px`, label `51.1 px` (before: label `68.9 px`)
  Extended `[EnergyRing5d]` in `e2e/nutrition-layout.spec.ts` to check both spans in Remaining and Consumed modes.
- **K92 (`charts.spec.ts:453`):** Removed `test.fixme` on `[NU-9] Major 3` in `e2e/charts.spec.ts`; passes cleanly.
- **Nits n2, n3, n5:**
  - `n2`: Added `[data-testid="diary-week-strip"]` and `[data-diary-section]` back into `[Reflow320]` row scan.
  - `n3`: Reordered `[AskAI]` test so `Not now` runs on first visit on both projects; asserted `Not now` visible
    and dropped the dead `else` branch.
  - `n5`: Added one-line comments on class-name sanity tests in `summary.test.tsx`, `components.test.tsx`, and
    `AskAiEntry.test.tsx` noting that E2E tests carry the real layout guard.

### Fail-before proofs (fix round)

- **M1 (`AddFoodPage.test.tsx -t "B16 M1"`):** Checked out `8a02a8b`'s `AddFoodPage.tsx` -> **FAIL**
  (`expect(scrollSpy).toHaveBeenCalledWith({ block: 'center' })` received 0 calls because effect cleanup cancelled
  pending rAFs); restored fix -> **PASS** (2 passed for `B16 M1|B16 n1`, 3.59 s).
- **B1 (`strip-table` wrapper):** Before `432 / 338 px` at 390 (`tabIndex=null`, axe fail) and `432 / 268 px` at
  320 (`tabIndex=null`); after `338 / 338 px` at 390 (`tabIndex=null`, axe pass) and `281 / 268 px` at 320
  (`tabIndex="0"`, `role="region"`, axe pass).
- **m1 (`/food 1024x768 @ 100%`):** Before stacked (`sideBySide: false`); after side by side (`sideBySide: true`).
- **m2 (Consumed ring label):** Before `34.2 > 32.5 px` (100%) and `68.9 > 65.0 px` (200%); after `25.2 < 32.5 px`
  (100%) and `51.1 < 65.0 px` (200%).

### Fix-round verification commands & results

- `npx prettier --check` (all changed files): **PASS** (load `52.42, 55.99, 58.75`).
- Added lines over 120 chars (code, tests, and note): **0**.
- `npm run typecheck`: **PASS** (load `51.43, 55.72, 58.65`).
- `LINT_BASE=8a02a8b npm run lint:changed` (20 files): **PASS** (0 errors, 0 warnings; load `49.35, 54.89, 58.30`).
- Vitest (`--maxWorkers=2`, 7 touched test files): **PASS** (7/7 files, 171/171 tests, 23.62 s).
- `npm run build` + `npm run check:bundle`: **PASS** (`187.76 KB` gzip, `12.24 KB` headroom under 200 KB).

| Spec (`e2e/`) | Project | P | F | S | Time | Load before |
|---|---|---:|---:|---:|---|---|
| `charts.spec.ts` | `desktop-chromium` | 20 | 0 | 0 | 3.1m | `59.07, 58.45, 58.22` |
| `charts.spec.ts` | `iphone-webkit` | 8 | 0 | 12 | 2.3m | `52.89, 57.61, 58.09` |
| `nutrition-layout.spec.ts` | `desktop-chromium` | 15 | 0 | 0 | 1.2m | `65.34, 61.94, 59.81` |
| `nutrition-layout.spec.ts` | `iphone-webkit` | 9 | 0 | 6 | 1.1m | `76.68, 65.96, 61.36` |
| `a11y/reflow.spec.ts` | `desktop-chromium` | 6 | 0 | 2 | 1.0m | `70.88, 66.56, 61.91` |
| `nutrition-add.spec.ts` | `desktop-chromium` | 6 | 0 | 0 | 27.8s | `63.00, 65.17, 61.75` |
| `nutrition-ask-ai.spec.ts` | `desktop-chromium` | 17 | 0 | 0 | 1.6m | `59.31, 64.14, 61.50` |
| `nutrition-today.spec.ts` | `desktop-chromium` | 3 | 0 | 0 | 13.9s | `49.40, 58.88, 59.85` |

### Fix-round pictures (`.shots/B16-FOOD-fix/`, gitignored)

- Contact gallery: `.shots/B16-FOOD-fix/index.html` (7 before/after pairs: `strip-table-390.png`,
  `strip-table-320.png`, `food-1024-100.png`, `ring-consumed-390-{100,200}-{light,dark}.png`).

## 8. Fix round 2 (2026-12-09, addressing `Kav1n/b16-food-recheck`)

Fast-forwarded `Kav1n/b16-food` to `origin/Kav1n/b16-food-recheck` (`066b998`) before editing.

### Outcome per item

- **m1-new (minor — week-strip value cells splitting number from unit):** Added
  `[&_td.tabular-nums]:whitespace-nowrap` on `apps/web/src/features/nutrition/diary/WeekStrip.tsx:117` so numeric
  Energy and Target `<td>` cells keep number and unit on one line while Day (`<th>`) and Notes (`<td>`) still wrap.
  - Measurements (identical on `desktop-chromium` and `iphone-webkit`):
    - `390x844`: `0 / 13` value splits (before: `13 / 13`), wrapper `338 / 338 px`, `tabindex=null`, `role=null`.
    - `320x568`: `0 / 13` value splits (before: `13 / 13`), wrapper `336 / 268 px`, `tabindex="0"`, `role="region"`,
      `aria-label="Last 7 days, energy data table"` (B1 preserved).
  - Guard added in `e2e/charts.spec.ts` (`measureStripValueSplits` called in both `[NU-9]` 390x844 and 320x568
    tests on `desktop-chromium` and `iphone-webkit`).
- **n-a (nit — note wording for `m1`):** Corrected `docs/notes/B16-FOOD.md:94-98` above to state side by side from
  about `16rem` of summary width, note that `/food` at `320x568` (`15.88 rem`) stacks, and note that Protein and
  Carbs meters take two lines (`53/53/32/32 px`) at `/food` `1024x768` and `/today` `320x568`.
- **n-b (nit — `EnergyRing` label on type scale):** Switched `apps/web/src/ui/Progress.tsx:178,236` from
  `0.625rem` (`10 px`) / `0.6875rem` to `text-[length:var(--text-2xs)]` (`11 px`, with `leading-none` when split).
  - Measurements (`innerR = 32.5 px` at 100%, `65.0 px` at 200%, Consumed `"/ 2,000 kcal"`, `11 px` / `22 px`):
    - `850` (`desktop-chromium`): value `25.9` / `52.8`, label `27.2` / `54.8`.
    - `850` (`iphone-webkit`): value `26.3` / `52.6`, label `27.2` / `54.4`.
    - `22,439` (`desktop-chromium`): value `30.4` / `60.4`, label `25.8` / `52.0`.
    - `22,439` (`iphone-webkit`): value `29.9` / `59.9`, label `25.8` / `51.6`.
  - Added token class assertion in `apps/web/src/ui/components.test.tsx:923`.

### Files changed

- `apps/web/src/features/nutrition/diary/WeekStrip.tsx` (`m1-new`)
- `apps/web/src/ui/Progress.tsx` (`n-b`)
- `apps/web/src/ui/components.test.tsx` (`n-b` unit check)
- `e2e/charts.spec.ts` (`m1-new` split-unit guard at 390 and 320 px)
- `docs/notes/B16-FOOD.md` (`n-a` + Fix round 2 section)

### Fail-before proofs (fix round 2)

- **m1-new (`e2e/charts.spec.ts -g "data table passes axe at 320x568"`):**
  - Before `WeekStrip.tsx` edit on `desktop-chromium` (load `12.91, 18.91, 30.13`) and `iphone-webkit` (load
    `12.59, 18.74, 30.02`): **FAIL** on both engines (13 split value cells: `"1,850 kcal"`, `"2,000 kcal"`, ...).
  - After fix: **PASS** on both engines (`0 / 13` splits).
- **n-b (`apps/web/src/ui/components.test.tsx -t "EnergyRing"`):**
  - Before `Progress.tsx` edit: **FAIL** (`expected 'max-w-full text-[0.625rem] ...' to contain
    'text-[length:var(--text-2xs)]'`).
  - After fix: **PASS** (and `[EnergyRing5d]` + cross-engine probe confirm arc clearance at 100% and 200%).

### Verification commands & results (fix round 2)

- `npx prettier --check` (4 changed code/test files): **PASS** (load `16.24, 17.93, 27.73`).
- Added lines over 120 chars (code, tests, and note): **0**.
- `npm run typecheck`: **PASS** (load `16.24, 17.93, 27.73`).
- `LINT_BASE=8a02a8b npm run lint:changed` (20 files): **PASS** (0 errors, 0 warnings).
- Vitest (`--maxWorkers=2`, `components.test.tsx`, `MiniBarChart.test.tsx`, `summary.test.tsx`): **PASS**
  (3/3 files, 44/44 tests, 3.55 s).
- `npm run build` + `npm run check:bundle`: **PASS** (`187.76 KB` gzip, `12.24 KB` headroom under 200 KB).

| Spec (`e2e/`) | Project | P | F | S | Time | Load before |
|---|---|---:|---:|---:|---|---|
| `charts.spec.ts` | `desktop-chromium` | 20 | 0 | 0 | 1.2m | `11.55, 16.62, 26.84` |
| `charts.spec.ts` | `iphone-webkit` | 8 | 0 | 12 | 1.0m | `6.09, 13.94, 25.16` |
| `nutrition-layout.spec.ts` | `iphone-webkit` | 9 | 0 | 6 | 24.3s | `14.35, 14.46, 24.56` |
| `a11y/reflow.spec.ts` | `desktop-chromium` | 6 | 0 | 2 | 27.4s | `15.66, 14.76, 24.39` |

### Fix-round-2 pictures (`.shots/B16-FOOD-fix2/`, gitignored)

- Contact gallery: `.shots/B16-FOOD-fix2/index.html` (6 before/after pairs: `strip-table-390-{light,dark}.png`,
  `strip-table-320-{light,dark}.png`, `ring-consumed-390-{100,200}.png`).
