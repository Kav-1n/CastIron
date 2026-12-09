# B16-FOOD — Open Food Findings (Q3F-2 Re-check 2, Re-check 1, Q4-BUG-4)

- **Branch:** `Kav1n/b16-food` (based on `refs/coord/batch15b` at `8a02a8b`)
- **Date:** 2026-12-09
- **Model:** Gemini 4 Neon

## 1. Outcome per Finding

| Item | Finding | Status | Implementation (`file:line`) | Guarding test(s) & project(s) |
| --- | --- | --- | --- | --- |
| 2a | **m1** (cold-load Ask AI link off-screen at 320×568 / 200% text) | **Fixed** | `apps/web/src/features/nutrition/add/AddFoodPage.tsx:652-691` — calls `focus()` + `scrollIntoView({ block: 'center' })` immediately and schedules two-rAF + 150 ms follow-up scroll in an unmount-only ref so cold-hydration state changes cannot cancel the scroll | `e2e/nutrition-layout.spec.ts` (`[AskAI]` cold-load 320×568 / 200% init-script case checked after 500 ms; `desktop-chromium` + `iphone-webkit`) |
| 2b | **m2** (AskAiPage dynamic back label) & **n1** (test real Back after Continue, drop dead branch) | **Fixed** | `apps/web/src/features/nutrition/ask-ai/copy.ts:16-30` (`backLabelForTab`); `apps/web/src/features/nutrition/ask-ai/AskAiPage.tsx:124` (`aria-label={backLabelForTab(returnTab)}`) | `apps/web/src/features/nutrition/ask-ai/AskAiPage.test.tsx` (all 5 tabs + invalid fallback after `Continue`); `e2e/nutrition-layout.spec.ts` (`[AskAI]` accepts `Continue` and clicks `'Back to Recent'` / `'Back to Search'`; dead `'Back to Add food'` branch removed) |
| 2c | **Q4-BUG-4** (`/food/<today>` & `/today` 390×844 / 200% text overflow) | **Fixed** | `apps/web/src/features/nutrition/components/MacroSummary.tsx:161-167` — `@container` on `MacroSummary` root and `@[19rem]:flex-row @[19rem]:items-center` (stacks ring above full-width meter bars when container `< 19rem`, keeps 100% 390 px and desktop side-by-side layout unchanged) | `e2e/a11y/reflow.spec.ts` (`Q4-BUG-4` un-fixme'd + `/food/<today>` exclusion removed; `/food/<today>` and `/today` both pass on `desktop-chromium` + `iphone-webkit`); `summary.test.tsx` |
| 2d | **Remaining / Consumed** segments at 320 px / 200% text | **Fixed & guarded** | `apps/web/src/features/nutrition/components/MacroSummary.tsx:161, 200-202` — `className="w-full @[19rem]:w-auto"` inside `flex w-full @[19rem]:justify-end` (pairs with `batch15b`'s `SegmentedControl` auto-stacking; `RadioGroup.tsx` untouched) | `e2e/nutrition-layout.spec.ts` (`[Reflow320]` asserts `btn.scrollWidth <= btn.clientWidth + 1` on both `Remaining` and `Consumed` on `desktop-chromium` + `iphone-webkit`) |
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
- **Container query threshold (`Q4-BUG-4`):** `@[19rem]:flex-row` on `@container` `MacroSummary` preserves the exact side-by-side layout at 100% text on both `/food` (324 px = 20.25 rem) and `/today` (332 px = 20.75 rem) while stacking cleanly at 390 px / 200% text (8.1 rem) and 320 px (6–15.9 rem).
- **Remaining / Consumed (`2d`):** On `batch15b` (`8a02a8b`), `SegmentedControl` already switches to stacked layout at narrow widths; adding `w-full @[19rem]:w-auto` inside `flex w-full @[19rem]:justify-end` in `MacroSummary.tsx` guarantees full row width immediately below `19rem` without editing `RadioGroup.tsx`.
