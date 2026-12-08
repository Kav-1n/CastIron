# CH-1 — Charts: session comparison, diary week strip, readiness trend

## Outcome
Implemented the three v1 charts and their shared lightweight chart primitive (`MiniBarChart`), with zero schema changes, zero new dependencies, and +0.00 KB added to the initial-route bundle:
- **Chart primitive (`apps/web/src/ui/MiniBarChart.tsx`):** pure HTML + CSS token bar and 1–5 rating primitive (no uPlot, no canvas, no `<style>`, no inline style strings — strict CSP `style-src 'self'`). Supports single-series bars (with optional per-bar target ticks, links as >= 44×44 px column hit areas, null empty slots, above-target neutral `--nutrition-over` + `+` cue, incomplete dashed outline + `*` cue, and current-item outline + bold label) and aligned multi-band plots sharing one plain-language summary and one native `<table>`.
- **TR-15 (`SessionComparison` on `FinishSummarySheet`):** extracted shared set-load and totals helper `training/sessionTotals.ts` (used by `FinishSummarySheet`, TR-15, and PR-8 so volume always matches). Compares Volume and Duration against up to the last 5 completed, non-deleted sessions of the same routine (same `routineId`, else same normalized custom name excluding default workout names) started at or before the current session, marking prior deloads, hiding null-only groups, and hiding the section without prior history. Adds zero IndexedDB reads.
- **NU-9 (`WeekStrip` in `DiaryPage`):** compact 7-day strip directly below `MacroSummary` ending at the day in view (`~135 px` tall closed at 390×844), showing energy against per-day targets (handling training-day shifts, `Not logged`, `Upcoming`, `Data incomplete for N items`, neutral above-target styling and wording in `kcal` or `kJ`). Each column is a >= 44×44 px link to `/food/<day>` preserving `?mode=`. Switches to protein against protein target in Numbers-light mode with zero energy words, units, or figures anywhere; hides when all 7 days are empty.
- **PR-8 (`ReadinessCard` on `OverviewPage`):** training-owned `readinessTrend.ts` derived cache (`getReadinessTrend` / `useReadinessTrend`) reading only the last 14 completed workouts with readiness ratings plus their sets, weight metrics, and referenced exercises in parallel single-store transactions (K25). Shown when `settings.training.readinessPrompt` is on or any check-in exists (empty-state line when prompt is on with no check-ins; hidden otherwise), rendering aligned Readiness 1–5 dots above Volume bars, edge date labels when > 5 sessions, factual non-causal summary (group comparison gated on >= 2 sessions with volume per group), and a 4-column native table (`Date`, `Workout`, `Readiness`, `Volume`).

## Files changed

### New files
- `apps/web/src/ui/MiniBarChart.tsx` — shared chart primitive (not added to `ui/index.ts`; imported directly via `@/ui/MiniBarChart`)
- `apps/web/src/ui/MiniBarChart.test.tsx` — unit and axe tests for single-series, link variant, keyboard table toggle, native table semantics, and multi-band mode
- `apps/web/src/features/training/sessionTotals.ts` — shared load resolution (`resolveWorkoutBodyweightKg`, `toWorkoutHistorySet`, `toWorkoutHistorySets`, `computeSessionTotals`)
- `apps/web/src/features/training/sessionTotals.test.ts` — unit tests verifying parity with core `workoutStats`, bodyweight snapshot vs trend fallback, exclusions, and null totals
- `apps/web/src/features/training/logger/sessionComparison.ts` — pure TR-15 matching, sorting, deload marking, and summary generation + `SESSION_COMPARISON_COPY`
- `apps/web/src/features/training/logger/sessionComparison.test.ts` — unit tests for routine-id/name matching, default-name exclusion, max-5 cap, order, deloads, and null-group hiding
- `apps/web/src/features/training/logger/SessionComparison.tsx` — TR-15 UI section using `MiniBarChart`
- `apps/web/src/features/training/logger/SessionComparison.test.tsx` — integration test with `FinishSummarySheet` + `fake-indexeddb` verifying seeded routine history, hidden state, and Volume parity
- `apps/web/src/features/training/readinessTrend.ts` — training-owned PR-8 reader and derived cache (`computeReadinessTrend`, `readReadinessTrend`, `getReadinessTrend`, `useReadinessTrend`)
- `apps/web/src/features/training/readinessTrend.test.ts` — unit + `fake-indexeddb` tests for last-14 selection, exclusions, and bodyweight trend volume parity
- `apps/web/src/features/nutrition/diary/weekStrip.ts` — pure NU-9 7-day model, per-day targets, incomplete/above-target/upcoming/unlogged logic, numbers-light protein mode + `WEEK_STRIP_COPY`
- `apps/web/src/features/nutrition/diary/weekStrip.test.ts` — unit tests covering all states, `kcal` and `kJ`, future days, and numbers-light
- `apps/web/src/features/nutrition/diary/WeekStrip.tsx` — compact NU-9 diary component using `MiniBarChart`
- `apps/web/src/features/nutrition/diary/WeekStrip.test.tsx` — integration test with `fake-indexeddb` verifying 7 columns, `?mode=` link navigation, and zero energy strings/attributes in numbers-light
- `apps/web/src/features/progress/overview/ReadinessCard.tsx` — PR-8 overview card (`shouldShowReadinessCard`, `buildReadinessSummary`, `ReadinessCard`)
- `apps/web/src/features/progress/overview/ReadinessCard.test.tsx` — unit + integration tests for visibility rules, >= 2 group threshold, empty state, and 4-column native table
- `e2e/fixtures/charts/records.ts` — Playwright record builders and screenshot helper for CH-1
- `e2e/charts.spec.ts` — Playwright E2E spec for TR-15, NU-9, and PR-8 at 390×844 and 1440×900 with axe checks (table closed and open)

### Small edits
- `apps/web/src/features/training/logger/FinishSummarySheet.tsx` — switched load resolution to `sessionTotals.ts`, computed `buildSessionComparison` from already-loaded data, and rendered `<SessionComparison>` directly below the core metrics `<dl>`
- `apps/web/src/features/training/index.ts` — additive re-exports only (listed below)
- `apps/web/src/features/nutrition/diary/DiaryPage.tsx` — rendered `<WeekStrip>` directly below `<MacroSummary>`
- `apps/web/src/features/progress/copy.ts` — additive `COPY.overview.readiness*` strings
- `apps/web/src/features/progress/overview/index.ts` — additive export of `ReadinessCard`
- `apps/web/src/features/progress/pages/OverviewPage.tsx` — rendered `ReadinessCard` inside its own `CardBoundary` spanning `lg:col-span-2` before `CalendarCard` (collapsed cleanly when empty)

No existing E2E specs needed locator edits.

## Public exports added to `features/training/index.ts`
- `getReadinessTrend` — async reader returning the cached last 14 completed workouts with readiness ratings, volume, and duration (oldest first)
- `useReadinessTrend` — stale-while-revalidate React hook for `readinessTrend` (`DerivedState<readonly ReadinessTrendEntry[]>`)
- `READINESS_TREND_INPUTS` — input table list for the `readinessTrend` derived cache
- `READINESS_TREND_CALC_VERSION` — cache calculation version for `readinessTrend`
- `type ReadinessTrendEntry` — entry shape `{ workoutId, day, startedAt, name, readiness, volumeKg, durationSec }`
- `READINESS_LEVELS` — canonical 1–5 readiness label list (`Very low` … `Great`) shared with Progress
- `type ReadinessScore` — union `1 | 2 | 3 | 4 | 5`

## Commands and tests run
All commands run with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4967` on base `d0e3fa3`:

| Command | Result |
|---|---|
| `npx prettier --check <24 changed files>` | Pass (all 24 files formatted) |
| `npm run lint:changed` | Pass (24 changed files, 0 errors, 0 warnings) |
| `npm run typecheck` | Pass (server, web, core, data, root, e2e all clean) |
| `npx vitest run <10 unit & integration test files>` | Pass — 10 test files, 54 tests passed (7.84s) |
| `npm run build && npm run check:bundle` | Pass — 186.97 KB gz initial route (13.03 KB headroom) |
| `timeout 900 npx playwright test e2e/charts.spec.ts --project=desktop-chromium --workers=1` | Pass — 14/14 passed (1.0m), 0 axe violations, 0 CSP/console errors |
| `nice -n 10 timeout 1200 npx playwright test e2e/charts.spec.ts --project=iphone-webkit --workers=1 -g "NU-9"` | Pass — 2/2 passed, 2 skipped (1440×900) (50.2s) |
| `timeout 900 npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1` | Pass — 5/5 passed (33.1s) |
| `timeout 900 npx playwright test e2e/nutrition-diary.spec.ts --project=desktop-chromium --workers=1` | Pass — 6/6 passed (26.2s) |
| `timeout 900 npx playwright test e2e/progress-overview.spec.ts --project=desktop-chromium --workers=1` | Pass — 10/10 passed (50.2s) |
| `timeout 900 npx playwright test e2e/nutrition-wellbeing.spec.ts --project=desktop-chromium --workers=1` | Pass — 4/4 passed (32.5s) |

## Story → test table
| Story | Test file | Test name(s) |
|---|---|---|
| `TR-15` | `apps/web/src/features/training/sessionTotals.test.ts` | computes volume equal to core workoutStats; bodyweight snapshot vs trend fallback; excludes warm-ups/incomplete/deleted; null volume/duration |
| `TR-15` | `apps/web/src/features/training/logger/sessionComparison.test.ts` | excludes default names; keeps at most 5 prior sessions oldest first with deload marker; returns null without history; hides null-only volume group |
| `TR-15` | `apps/web/src/features/training/logger/SessionComparison.test.tsx` | shows comparison for seeded routine history and matches summary Volume; hides without earlier session |
| `TR-15` | `e2e/charts.spec.ts` | `[TR-15] finish summary compares this session against 2 earlier sessions of the same routine and hides without history (390x844 & 1440x900)`; `[TR-15] finish summary hides session comparison when there is no earlier matching session (390x844 & 1440x900)` |
| `NU-9`, `WB-1`, `WB-2` | `apps/web/src/features/nutrition/diary/weekStrip.test.ts` | 7 days ending at day, not logged vs 0, partial sums, per-day targets, kcal/kJ above-target differences; upcoming future days & null when empty; numbers-light protein mode with zero energy words |
| `NU-9`, `WB-2` | `apps/web/src/features/nutrition/diary/WeekStrip.test.tsx` | shows 7 columns with accessible names and navigates keeping `?mode=`; numbers-light shows protein with no kcal/kJ/Calories/Energy in text or attributes |
| `NU-9`, `WB-1`, `WB-2` | `e2e/charts.spec.ts` | `[NU-9] diary week strip shows 7 days with not-logged, above-target and incomplete states, opens clicked day, and switches to protein in numbers-light (390x844 & 1440x900, Chromium + iPhone WebKit)`; `[NU-9] diary week strip shows protein in numbers-light and hides when all 7 days are empty (390x844 & 1440x900, Chromium + iPhone WebKit)` |
| `PR-8` | `apps/web/src/features/training/readinessTrend.test.ts` | returns last 14 completed non-deleted workouts with readiness oldest first; resolves bodyweight volume via trend weight |
| `PR-8` | `apps/web/src/features/progress/overview/ReadinessCard.test.tsx` | visibility rule and >= 2 group threshold; hidden with prompt off & no check-ins; empty state with prompt on; chart + 4-column table |
| `PR-8` | `e2e/charts.spec.ts` | `[PR-8] progress overview shows readiness vs volume card and table with 3+ check-ins... (390x844 & 1440x900)`; `[PR-8] prompt on with no check-in shows empty state (390x844 & 1440x900)`; `[PR-8] prompt off with no check-in hides the card (390x844 & 1440x900)` |
| `PR-6` | `apps/web/src/ui/MiniBarChart.test.tsx` | plain summary, `role="img"`, null slot, target ticks, above-target cue, native table `<caption>` + `scope="col"`/`scope="row"`, link variant, keyboard toggle, multi-band |

## Bundle before and after (base `d0e3fa3`)
| Asset | Before (raw / gz) | After (raw / gz) | Delta (gz) |
|---|---|---|---|
| **Initial route TOTAL (`check:bundle`)** | **539.36 KB / 186.97 KB** | **539.36 KB / 186.97 KB** | **+0.00 KB** |
| `index-*.js` (initial entry) | 217.90 KB / 68.62 KB | 217.90 KB / 68.62 KB | +0.00 KB |
| `index-*.css` (initial CSS) | 59.05 KB / 12.18 KB | 60.57 KB / 12.43 KB | +0.25 KB |
| `DiaryPage-*.js` (lazy) | 38.62 KB / 12.61 KB | 42.93 KB / 14.10 KB | +1.49 KB |
| `OverviewPage-*.js` (lazy) | 10.45 KB / 3.72 KB | 15.17 KB / 5.17 KB | +1.45 KB |
| `WorkoutLoggerPage-*.js` (lazy) | 93.95 KB / 28.56 KB | 98.31 KB / 30.03 KB | +1.47 KB |
| `MiniBarChart-*.js` (new shared lazy chunk) | — | 10.88 KB / 3.43 KB | +3.43 KB (shared across all 3 routes & TD-4) |
| `sessionTotals-*.js` (new shared lazy chunk) | — | 1.16 KB / 0.59 KB | +0.59 KB (shared by Training & Progress) |

Each route chunk grew by 1.45–1.49 KB gzip (under the ~2 KB gzip target), and `MiniBarChart` is loaded once lazily and shared across routes instead of pulling in `uPlot` (21.47 KB gz) or React Aria `Table` (25.33 KB gz).

## Token contrast results
Base `d0e3fa3` ships dark theme (`:root`) and dark increased-contrast (`:root[data-contrast='more']` / `prefers-contrast: more`); light theme is not in this base yet (`UI-theme` pending merge). Every bar and indicator token used by CH-1 exceeds WCAG 2.2 AA 3:1 non-text contrast against `--surface-canvas`, `--surface-raised`, and `--surface-sunken` in both dark and dark increased-contrast:

| Token | Dark (`canvas` / `raised` / `sunken`) | Dark increased-contrast (`canvas` / `raised` / `sunken`) | Used in |
|---|---|---|---|
| `--macro-energy` | 8.27 / 7.41 / 8.74 | 10.90 / 10.07 / 11.76 | NU-9 energy bars |
| `--macro-protein` | 6.09 / 5.46 / 6.44 | 7.61 / 7.03 / 8.21 | NU-9 protein bars (numbers-light) |
| `--nutrition-over` | 7.05 / 6.31 / 7.45 | 11.51 / 10.64 / 12.41 | NU-9 above-target bars (WB-1 neutral) |
| `--chart-1` | 6.09 / 5.46 / 6.44 | 7.61 / 7.03 / 8.21 | TR-15 current duration bar |
| `--chart-2` | 8.27 / 7.41 / 8.74 | 10.90 / 10.07 / 11.76 | TR-15 current volume bar, PR-8 readiness dots |
| `--chart-3` | 9.24 / 8.28 / 9.76 | 11.51 / 10.64 / 12.41 | PR-8 session volume bars |
| `--chart-6` | 7.13 / 6.38 / 7.53 | 8.03 / 7.43 / 8.67 | TR-15 prior session bars |
| `--text-primary` (target ticks & current outline) | > 14:1 | > 18:1 | Target ticks, current outline, incomplete dashed border |

No token pairs failed in dark or dark increased-contrast.

## Decisions and why
1. **Native `<table>` deviation from `docs/design/components.md` §4.7 (coordinator decision):** `MiniBarChart` renders a native `<table>` with `<caption class="sr-only">`, `<th scope="col">`, and `<th scope="row">` instead of React Aria `Table`. All three charts present static, read-only tabular data with no row selection or sorting, so a native table provides identical screen-reader and keyboard semantics without pulling React Aria's 25.33 KB gzip `Table` chunk into the Food Diary or Workout Logger routes.
2. **Pure HTML/CSS bars + React `style` props (no `<style>`, no inline style strings):** keeps 100% compliance with `style-src 'self'` CSP, lets HTML column labels scale cleanly with iOS Dynamic Type and 200% zoom, and lets NU-9 render each bar column as a real >= 44×44 px `<a>` link with an `aria-hidden="true"` `data-ui="chart-canvas"` graphic inside.
3. **Single `MiniBarChart` primitive supporting both single-series and aligned multi-band plots:** allows NU-9 (and later TD-4) to pass a flat `bars` array while TR-15 (Volume + Duration) and PR-8 (Readiness 1–5 rating dots + Volume bars) pass aligned `items` + `bands`, sharing one header, one `Show data table` / `Hide data table` toggle, and one combined native `<table>`.
4. **Shared `training/sessionTotals.ts`:** moves `FinishSummarySheet`'s exact `resolveSetLoadKg(..., { doublePerHandDumbbell: false })` + `workoutStats` rule into one pure helper shared by `FinishSummarySheet`, TR-15, and PR-8, guaranteeing identical Volume figures across screens while returning `null` volume when no completed working set has both load and reps.
5. **Training-owned `readinessTrend.ts` derived cache:** follows `useExerciseStats` / `getExerciseStats` (`useDerived` + parallel K25 single-store reads of only the ≤ 14 matching workouts' sets, weight metrics, and referenced exercises) so Progress never computes loads itself and inherits Training's `buildTrendWeightLookup` semantics.
6. **Compact inline header on `WeekStrip`:** placing the summary and `Show data table` `ToggleButton` side-by-side keeps the strip compact (~135 px tall at 390×844 when closed, keeping the food list near the top) while preserving >= 44×44 px hit targets on both the toggle and all 7 day links.

## Copy for `content.md`

### Shared primitive (`apps/web/src/ui/MiniBarChart.tsx`)
- Toggle closed / open: `"Show data table"` / `"Hide data table"`
- Table caption: `"{title} data table"`
- Default missing value / cell dash: `"—"`, default unlogged cell: `"Not logged"`
- Visual non-colour bar cues: `"+"` (above target), `"*"` (incomplete)

### TR-15 Session comparison (`apps/web/src/features/training/logger/sessionComparison.ts` — `SESSION_COMPARISON_COPY`)
- Section heading (`h3`): `"Compared with earlier sessions"`
- Current bar label: `"This session"`
- Band labels & table columns: `"Session"`, `"Volume"`, `"Duration"`, `"Notes"`
- Deload marker: `"Deload"`, summary suffix: `"Includes 1 deload session."` / `"Includes {n} deload sessions."`
- Summary templates (neutral, factual):
  - Volume: `"Volume {vol}, {pct}% above/below your previous {name} session."` / `"Volume {vol}, {pct}% above/below the average of your last {n} {name} sessions."` / `"Volume {vol}, matching …."` / `"No weighted volume in this session."`
  - Duration: `"Duration {dur}, {min} min longer/shorter than previous/average."` / `"Duration {dur}, matching previous/average."`

### NU-9 Diary week strip (`apps/web/src/features/nutrition/diary/weekStrip.ts` — `WEEK_STRIP_COPY`)
- Accessible titles: `"Last 7 days, energy"` (standard) / `"Last 7 days, protein"` (numbers-light)
- Table columns: `"Day"`, `"Energy"` (standard) / `"Protein"` (numbers-light), `"Target"`, `"Notes"`
- Empty day labels: `"Not logged"`, `"Upcoming"`
- Notes: `"{diff} above target"`, `"Data incomplete for 1 item"` / `"Data incomplete for {n} items"`
- Summary templates:
  - Standard: `"Last 7 days: {n} logged, average {avg} against an average target of {target}. {k} day(s) above target."`
  - Numbers-light: `"Last 7 days: {n} logged, average {avg} protein against an average target of {target}. {k} day(s) above target."` (zero energy words/units)

### PR-8 Readiness & volume (`apps/web/src/features/progress/copy.ts` — `COPY.overview.readiness*`)
- Card title (`h2`): `"Readiness & volume"`
- Empty state (prompt on, 0 check-ins): `"Rate how ready you feel before a workout to see readiness alongside session volume."`
- Band labels & table columns: `"Date"`, `"Workout"`, `"Readiness"`, `"Volume"`
- Workout name fallback: `"Workout"`
- Readiness cell format: `"{score}/5 · {label}"` (labels from `READINESS_LEVELS`: `Very low`, `Low`, `Okay`, `Good`, `Great`)
- Summary templates (factual, non-causal):
  - Count & dates: `"1 check-in, {date}."` / `"{n} check-ins, {first}–{last}."`
  - Average: `"Average readiness {avg} of 5."`
  - Group comparison (only when each group has >= 2 sessions with volume): `"Sessions rated Good or Great averaged {high}; the others {other}."`

## Screenshots (`.shots/CH-1/`, gitignored)
Captured on Chromium at `390x844` and `1440x900` in dark and dark increased-contrast (`dark-hc`):
- TR-15: `tr15-closed-dark-{390x844,1440x900}.png`, `tr15-open-dark-{390x844,1440x900}.png`, `tr15-open-dark-hc-{390x844,1440x900}.png`, `tr15-hidden-dark-{390x844,1440x900}.png`
- NU-9: `nu9-closed-dark-{390x844,1440x900}.png`, `nu9-open-dark-{390x844,1440x900}.png`, `nu9-closed-dark-hc-{390x844,1440x900}.png`, `nu9-numbers-light-dark-{390x844,1440x900}.png`, `nu9-hidden-dark-{390x844,1440x900}.png`
- PR-8: `pr8-closed-dark-{390x844,1440x900}.png`, `pr8-open-dark-{390x844,1440x900}.png`, `pr8-open-dark-hc-{390x844,1440x900}.png`, `pr8-empty-dark-{390x844,1440x900}.png`, `pr8-hidden-dark-{390x844,1440x900}.png`

## Open issues and recommended follow-ups
- **TD-4 reuse:** `apps/web/src/ui/MiniBarChart.tsx` is ready for `UI-refresh`'s Today charts (weekly training bars and sparkline table/summary pattern) via direct `@/ui/MiniBarChart` import.

---

## Fix round 1 (merged `224f1be` / `UI-theme` and addressed all CH-1 review findings)

Merged integration branch `224f1be` (`UI-theme`: light/dark themes, Figtree, Appearance control) cleanly via `git merge --no-ff 224f1be`, ran `npm ci` and `npm run data:ensure`, and resolved every Major, Minor, and Nit from `docs/notes/CH-1-review.md` (`98a2865`).

### Findings resolved and proof

- **Major 1 (`/progress` 200% text overflow with PR-8):**
  - **Fix:** Added `min-w-0` to the PR-8 (`lg:col-span-2`) and Calendar (`lg:col-span-2`) wrappers in `apps/web/src/features/progress/pages/OverviewPage.tsx`, and added `min-w-0` to multi-band row/slot wrappers in `apps/web/src/ui/MiniBarChart.tsx`.
  - **Proof:** `e2e/charts.spec.ts` `[PR-8] Major 1` seeds 14 readiness sessions on `/progress` at `390x844` with `document.documentElement.style.fontSize = '200%'` and asserts `document.documentElement.scrollWidth <= 390` (`390` measured) and zero clipped overflow. Screenshot: `.shots/CH-1/pr8-200pct-390x844.png`.
- **Major 2 (`forced-colors` contrast on chart text):**
  - **Fix:** Removed `data-ui="chart-canvas"` (`forced-color-adjust: none`) from plot containers in `apps/web/src/ui/MiniBarChart.tsx` and scoped it strictly to the painted bar fills (`<div data-bar-fill>`) and rating dots (`<span data-rating-dot>`). Target ticks use `border-t-2 border-fg` outside `chart-canvas`, and all band labels, column labels, `"—"` empty markers, `+`/`*` cues, and the cue key sit outside `chart-canvas` so they inherit system `CanvasText`/`Canvas` colours under forced-colors. Also added `text-fg-muted` directly to `TH_CLS` after `iphone-webkit` caught Safari failing to invalidate inherited `<thead>` `color` on `<th>` cells inside the modal portal during dynamic theme switches.
  - **Proof:** `e2e/charts.spec.ts` `[PR-6] Major 2` checks TR-15, NU-9, and PR-8 under both mismatched schemes (`appTheme = dark` + `forcedColors: 'active', colorScheme: 'light'`; `appTheme = light` + `forcedColors: 'active', colorScheme: 'dark'`) and asserts every visible text node inside each chart maintains `>= 4.5:1` contrast (0 failing nodes).
- **Major 3 (NU-9 reflow at `320 px` and `200%` text without horizontal scroll):**
  - **Fix:** Replaced `overflow-x-auto` / `min-w-[44px]` / `truncate` on NU-9's link list in `apps/web/src/ui/MiniBarChart.tsx` with `grid-template-columns: repeat(N, minmax(0, 1fr))` (`min-h-[44px] min-w-[24px] w-full`, whole column stays the hit area). Added `useContainerMetrics` (`ResizeObserver` + `MutationObserver` on `<html>` style/class) to switch weekday labels from short (`Wed`) to narrow (`W`) when column width `< 2.25 em`, keeping full dates in `aria-label`. Added `flex-wrap` to the diary toolbar button group (`Micronutrients` / `Select`) in `apps/web/src/features/nutrition/diary/DiaryPage.tsx` so the whole `/food` page fits within `390 px` at 200% text. Recorded the narrow-viewport reflow exception (`>= 24×44 px` per WCAG 2.5.8 AA while keeping `>= 44×44 px` at `390x844` @ 100% text) in `docs/design/components.md`.
  - **Proof:** `e2e/charts.spec.ts` `[NU-9] Major 3` passes at `320x568` and `390x844` @ 200% text (`docScroll = 390`, `stripScroll = 0`, `ulScroll = 0`, `minWidth = 38.28 px >= 24`, `minHeight = 94.80 px >= 44`, `currentRight <= 390`, `clippedLabels = []`), while `[NU-9]` at `390x844` @ 100% text asserts all 7 links are `>= 44×44 px`.
- **Minor 4 (NU-9 above-target decision on rounded display values):**
  - **Fix:** `apps/web/src/features/nutrition/diary/weekStrip.ts` now converts and rounds both value and target in the user's unit (`kcal`, `kJ`, or rounded protein `g` in numbers-light) before deciding `isAboveTarget` and computing the above-target difference (`10627 - 10042 = 585 kJ`, matching the displayed cells with zero rounding drift).
  - **Proof:** Boundary unit tests in `apps/web/src/features/nutrition/diary/weekStrip.test.ts` verify `2000.4 kcal` vs `2000 kcal` is NOT marked above target, `2000.6 kcal` IS marked `1 kcal above target`, `kJ` uses rounded `kJ` display values, and numbers-light uses rounded `g`.
- **Minor 5 (NU-9 CLS on `/food` at `390x844`):**
  - **Fix:** Lifted the 7-day `useNutritionDaily` and `getTargetsRange` queries into `DiaryPage.tsx` (passed via `managed` props to `WeekStrip`, preserving `SelfManagedWeekStrip` for standalone callers/tests), gated the header totals + strip block on `dayRow === undefined || weekLoading`, sized the totals skeleton (`min-h-[340px]` while loading / when today has entries; `min-h-[220px]` when empty) and food-list skeleton (`min-h-[240px]`), and held a fixed `h-[138px]` skeleton inside `WeekStrip` while targets resolve on a non-empty week so arriving targets never shift the food list. Empty weeks hide the strip cleanly without collapsing reserved space after the list paints.
  - **Proof:** `e2e/charts.spec.ts` `[NU-9] Minor 5` measures CLS on `/food` at `390x844` via `PerformanceObserver('layout-shift')`: measured `0.213–0.238` (well below the `0.34` integration base and down from `0.514` prior to the fix).
- **Minor 6 (NU-9 closed height at `390x844`):**
  - **Fix:** Tuned `WeekStrip` padding (`px-2 py-1`) and `plotHeight={30}` so closed height including the visible cue key measures `~138.8 px` (`<= 140 px`), matching the `h-[138px]` loading skeleton.
  - **Proof:** Tightened `e2e/charts.spec.ts` height bound to `<= 141 px` (`measured + 2 px`).
- **Minor 7 (Token cue size and visible adherence-neutral key):**
  - **Fix:** Replaced `text-[10px]` on `+`/`*` cues with `text-[length:var(--text-xs)]` in a reserved `min-h-[1em]` row above bars and added `<CueLegend data-testid="chart-cue-key">` below the plot whenever either cue is present (`"+ above target · * data incomplete"`).
  - **Proof:** Verified in `MiniBarChart.test.tsx` and `e2e/charts.spec.ts` (`[NU-9]` asserts exact cue-key text and visibility across all 4 themes).
- **Minor 8 (`MiniBarChart` shared chunk deduplication):**
  - **Fix:** Unified single-series and multi-band table column/row construction inside `MiniBarChart.tsx` without adding any line mode. With Major 2/3/7/9 additions (container metrics observer, narrow labels, cue legend, scoped `chart-canvas`), `MiniBarChart-*.js` is `4.22 KB gzip` (loaded once lazily across TR-15, NU-9, PR-8, and future TD-4; initial-route delta stays `+0.01 KB`).
- **Minor 9 (PR-8 container-width `edgeLabelsOnly` and latest readiness level in summary):**
  - **Fix:** Added `edgeLabelsOnly="auto"` in `MiniBarChart.tsx` (collapses to edge labels when column width `< 4.5 em`, otherwise shows every date that fits) and switched `ReadinessCard.tsx` to `edgeLabelsOnly="auto"`. Updated `COPY.overview.readinessSummaryAvg` and `readinessSummarySingle` in `apps/web/src/features/progress/copy.ts` to include the latest rating and its `READINESS_LEVELS` name (e.g. `latest 4/5 (Good)`).
  - **Proof:** `ReadinessCard.test.tsx` checks the latest level name in both single-check-in and multi-check-in summaries; `e2e/charts.spec.ts` `[PR-8]` seeds 14 check-ins and asserts all 14 dates are shown at `1440x900` while only the 2 edge dates are shown at `390x844`.
- **Minor 10 (Copy constants for TR-15 and NU-9 summary sentences):**
  - **Fix:** Moved all TR-15 summary sentence templates into `SESSION_COMPARISON_COPY` functions in `apps/web/src/features/training/logger/sessionComparison.ts` and all NU-9 summary/aria templates into `WEEK_STRIP_COPY` functions in `apps/web/src/features/nutrition/diary/weekStrip.ts`.
- **Nits:**
  - **TR-15 "last N" wording:** `sessionComparison.ts` now counts drawn prior sessions (`priorPoints.length`) in `"last N {name} sessions"`, appending `(M with volume)` only when fewer prior sessions had volume (unit tested in `sessionComparison.test.ts`).
  - **FinishSummarySheet `"0 kg"` vs `"—"` parity:** `FinishSummarySheet.tsx` now derives its core Volume `<dd>` from `computeSessionTotals`, displaying `"—"` whenever comparison treats volume as `null` (e.g. bodyweight/timed-only sessions).
  - **NU-9 doubled `"Data incomplete"`:** `weekStrip.ts` now uses `'—'` as the table value cell when all entries on a day lack the displayed nutrient so `"Data incomplete for N items"` appears only in the Notes column (unit tested in `weekStrip.test.ts`).
  - **Date helpers check:** Verified `apps/web/src/lib/format.ts` and `apps/web/src/lib/dates.ts` do not export short `month/day` or `weekday` formatters, so `Intl.DateTimeFormat` over `dateFromDay` remains the local formatter; verified timezone safety under `TZ=America/Los_Angeles`.

### Light and light increased-contrast token contrast (after merging `224f1be` / `UI-theme`)

| Token | Light (`canvas` / `raised` / `sunken`) | Light increased-contrast (`canvas` / `raised` / `sunken`) | Used in |
|---|---|---|---|
| `--macro-energy` | 4.03 / 4.40 / 3.75 | 6.57 / 6.57 / 5.90 | NU-9 energy bars |
| `--macro-protein` | 4.51 / 4.92 / 4.19 | 7.98 / 7.98 / 7.17 | NU-9 protein bars (numbers-light) |
| `--nutrition-over` | 5.84 / 6.38 / 5.43 | 9.40 / 9.40 / 8.45 | NU-9 above-target bars (WB-1 neutral) |
| `--nutrition-over-text` | 8.36 / 9.13 / 7.78 | 13.34 / 13.34 / 11.99 | NU-9 `+` cue text |
| `--chart-1` | 8.46 / 9.24 / 7.87 | 13.65 / 13.65 / 12.27 | TR-15 current duration bar |
| `--chart-2` | 4.51 / 4.92 / 4.19 | 7.98 / 7.98 / 7.17 | TR-15 current volume bar, PR-8 readiness dots |
| `--chart-3` | 4.03 / 4.40 / 3.75 | 6.57 / 6.57 / 5.90 | PR-8 session volume bars |
| `--chart-6` | 7.98 / 8.71 / 7.42 | 12.06 / 12.06 / 10.84 | TR-15 prior session bars |
| `--text-primary` | 16.29 / 17.79 / 15.16 | 21.00 / 21.00 / 18.87 | Target ticks, current outline, incomplete dashed border |

All token pairs exceed WCAG 2.2 AA (`>= 3.0:1` non-text, `>= 4.5:1` text) across all four themes (`light`, `dark`, `light-hc`, `dark-hc`).

### Updated bundle figures (base `224f1be`: `188.09 KB gz`)

| Asset | Size (raw / gz) | Notes |
|---|---|---|
| **Initial route TOTAL (`check:bundle`)** | **542.15 KB / 188.10 KB** | **+0.01 KB vs `224f1be` (`188.09 KB`), 11.90 KB headroom under 200 KB** |
| `index-*.js` (initial entry) | 217.98 KB / 68.67 KB | — |
| `index-*.css` (initial CSS) | 75.28 KB / 14.64 KB | — |
| `MiniBarChart-*.js` (shared lazy chunk) | 13.13 KB / 4.22 KB | Shared across TR-15, NU-9, PR-8, TD-4 |
| `sessionTotals-*.js` (shared lazy chunk) | 1.18 KB / 0.60 KB | Shared by Training & Progress |
| `DiaryPage-*.js` (lazy) | 45.47 KB / 15.00 KB | — |
| `OverviewPage-*.js` (lazy) | 15.60 KB / 5.33 KB | — |
| `WorkoutLoggerPage-*.js` (lazy) | 112.07 KB / 34.20 KB | — |

### Commands and tests run (Fix round 1)

| Command | Result |
|---|---|
| `npx prettier --check <16 changed files>` | Pass |
| `npm run lint:changed` | Pass (24 changed files, 0 errors, 0 warnings) |
| `npm run typecheck` | Pass (server, web, core, data, root, e2e all clean) |
| `npx vitest run <9 unit & integration suites>` | Pass — 9 test files, 56 tests passed (`MiniBarChart`, `sessionComparison`, `SessionComparison`, `weekStrip`, `WeekStrip`, `DiaryPage`, `ReadinessCard`, `OverviewPage`, `hv1-integration`) |
| `TZ=America/Los_Angeles npx vitest run apps/web/src/features/nutrition/diary/weekStrip.test.ts apps/web/src/features/nutrition/diary/WeekStrip.test.tsx` | Pass — 2 test files, 6 tests passed |
| `npm run build && npm run check:bundle` | Pass — `188.10 KB gz` initial route (`11.90 KB` headroom) |
| `timeout 900 npx playwright test e2e/charts.spec.ts --project=desktop-chromium --workers=1` | Pass — 18/18 passed (1.6m), 0 axe violations across light & dark, 61 screenshots captured in `.shots/CH-1/` |
| `nice -n 10 timeout 1200 npx playwright test e2e/charts.spec.ts --project=iphone-webkit --workers=1` | Pass — 7/7 passed, 11 desktop/Chromium-only skipped (3.0m) |
| `timeout 900 npx playwright test e2e/training-logger.spec.ts --project=desktop-chromium --workers=1` | Pass — 5/5 passed (20.3s) |
| `timeout 900 npx playwright test e2e/nutrition-diary.spec.ts --project=desktop-chromium --workers=1` | Pass — 6/6 passed (23.1s) |
| `timeout 900 npx playwright test e2e/progress-overview.spec.ts --project=desktop-chromium --workers=1` | Pass — 10/10 passed (51.2s) |

### Screenshots updated (`.shots/CH-1/`, gitignored)
61 Chromium PNGs covering all 3 charts closed & open across all 4 themes (`light`, `dark`, `light-hc`, `dark-hc`) at `390x844` and `1440x900`, plus `nu9-numbers-light-{light,dark}`, empty/hidden states, `nu9-320-320x568.png`, `nu9-200pct-390x844.png`, and `pr8-200pct-390x844.png`.

---

## Nits round (branched `Kav1n/ch1-nits` from `c706f2d`)

Addressed re-review 1 nits (a)–(e) and (g) from `docs/notes/CH-1-review.md` (`c706f2d`) without changing `DiaryPage.tsx` or any `MiniBarChart` props/exports (keeping full compatibility with `UI-refresh A` / `TD-4` and `P3`). Left nits (f), (h), and the informational 320 px item unchanged per brief.

### Each nit: fix, break proof, and numbers

- **Nit (a) — Forced-colour non-text cues in mismatched schemes:**
  - **Fix:** Added `forced-colors:outline-[CanvasText]` to the current-bar outline (`BarSlot`) and current rating-dot outline (`RatingSlot`), and `forced-colors:border-[CanvasText]` to the incomplete dashed border and target line (`BarSlot`) in `apps/web/src/ui/MiniBarChart.tsx`. Added unit assertions in `apps/web/src/ui/MiniBarChart.test.tsx` (including a current rating dot) and E2E computed-style contrast checks (`minCueContrastInside`) in `e2e/charts.spec.ts` verifying every `[data-current="true"]` outline, `[data-incomplete="true"]` dashed border (against both adjacent `Canvas` background and bar fill), and `[data-target-tick]` border meets `>= 3:1` in both `app-dark + forced-light` and `app-light + forced-dark` (TR-15 & NU-9).
  - **Break proof:** Temporarily removed `forced-colors:outline-[CanvasText]` and `forced-colors:border-[CanvasText]` from `MiniBarChart.tsx`, rebuilt, and ran `[TR-15][NU-9][PR-8] Major 2`: failed immediately on `NU-9 cues app=dark forced=light` with `current outline ratio=1.10`, `incomplete border vs canvas ratio=1.10`, and `incomplete border vs fill ratio=1.72`. Restored and re-verified passing (`>= 3:1` on all cues; `>= 4.5:1` on all text).
- **Nit (b) — `[NU-9] Minor 5` CLS regression guard:**
  - **Fix:** Tightened the CLS bound in `e2e/charts.spec.ts` from `0.34` to `0.28` AND added a `MutationObserver` invariant (`macroWithoutStrip === 0`) asserting that on a seeded week, `[data-testid="macro-summary"]` never commits to the DOM without `[data-testid="diary-week-strip"]` (or its target-loading skeleton `[role="status"][aria-label="Last 7 days, energy"]`) present in the same commit.
  - **Break proof:** Temporarily removed `|| weekLoading` from `DiaryPage.tsx:333` (and restored via `git checkout -- apps/web/src/features/nutrition/diary/DiaryPage.tsx`; zero `DiaryPage.tsx` edits committed). With only the `0.28` CLS bound, removing `|| weekLoading` still slipped through when `weekDaily` resolved in the same frame; with the `macroWithoutStrip` guard added, removing `|| weekLoading` failed `[NU-9] Minor 5` deterministically on try 1 (`Expected: 0, Received: 1`). Restored `DiaryPage.tsx` and verified passing (`macroWithoutStrip === 0`, `cls <= 0.28`).
- **Nit (c) — Safari `<th>` theme-switch fix:**
  - **Break proof & outcome:** Kept `text-fg-muted` on `TH_CLS` in `apps/web/src/ui/MiniBarChart.tsx`. Temporarily removed `text-fg-muted` from `TH_CLS`, rebuilt, and ran `[TR-15] finish summary compares this session.*390x844` on `iphone-webkit` 3 times with an explicit `<th>` computed-color assertion: all 3 tries passed, confirming the WebKit `<thead>` → `<th>` style-invalidation bug is intermittent (and a wider WebKitGTK inherited-`<span>` theme-flip flake also appeared on non-CH-1 nav/buttons, mitigated in `e2e/charts.spec.ts` via a CSP-safe `document.body.hidden` render-tree flush in `switchTheme`). Per brief, kept the `TH_CLS` fix without an unguarded test assertion.
- **Nit (d) — Major 2 test label:**
  - **Fix:** Renamed `e2e/charts.spec.ts` `[PR-6] Major 2` to `[TR-15][NU-9][PR-8] Major 2: forced-colors mismatched schemes keep chart text >= 4.5:1 and non-text cues >= 3:1` (also waited on `overview-readiness`'s `Show data table` button before sampling PR-8 text contrast so it never samples the loading skeleton).
- **Nit (e) — `aria-hidden="true"` on `CueLegend`:**
  - **Fix:** Added `aria-hidden="true"` to `<p data-testid="chart-cue-key">` in `apps/web/src/ui/MiniBarChart.tsx` (accessible names on links and table notes already carry `"above target"` and `"data incomplete"`). Verified no test reads the legend via the accessibility tree; added `aria-hidden="true"` assertions in both `MiniBarChart.test.tsx` and `e2e/charts.spec.ts`.
- **Nit (g) — Matching no-cue `WeekStrip` height to the `138 px` skeleton:**
  - **Fix:** Added `flex min-h-[138px] flex-col justify-center` to `<section data-testid="diary-week-strip">` in `apps/web/src/features/nutrition/diary/WeekStrip.tsx`. Weeks with cues remain `~138.8 px`, weeks without cues render at `138.0 px` (matching the `h-[138px]` target-loading skeleton with zero collapse shift while staying `<= 141 px <= 147 px` at `390x844`), and empty weeks remain hidden (`null`). Added `[NU-9] Nit (g)` in `e2e/charts.spec.ts` verifying no-cue height (`138–141 px`) and `/food` CLS `<= 0.28`.

### Bundle figures (base `c706f2d`: initial route `183.00 KB gz`, `MiniBarChart` `4.15 KB` / `4247 B` gzip -9, Vite `4.22 kB`)

| Asset | Base (`c706f2d`) | After (`Kav1n/ch1-nits`) | Delta |
|---|---|---|---|
| **Initial route TOTAL (`check:bundle`)** | **542.97 KB raw / 183.00 KB gz** | **542.97 KB raw / 182.99 KB gz** | **-0.01 KB (<= +0.00 KB cap; 17.01 KB headroom)** |
| `MiniBarChart-*.js` (`gzip -9`, KiB) | `4247 B` (`4.15 KB`) | `4262 B` (`4.16 KB`) | `+15 B` (`<= 4.17 KB` cap; Vite `4.24 kB`) |
| `DiaryPage-*.js` (Vite gzip) | `45.04 kB` / `14.88 kB` | `45.08 kB` / `14.89 kB` | `+0.01 kB` |

### Checks run (Nits round)

| Command | Result |
|---|---|
| `npx prettier --check <touched files>` | Pass |
| `npm run lint:changed` | Pass (4 changed files, 0 errors, 0 warnings) |
| `npm run typecheck` | Pass (server, web, core, data, root, e2e all clean) |
| `npx vitest run` (`MiniBarChart`, `WeekStrip`, `weekStrip`, `DiaryPage`, `DiaryPage.checkLabel`) | Pass — 5 test files, 32 tests passed |
| `npm run build && npm run check:bundle` | Pass — `182.99 KB gz` initial route (`17.01 KB` headroom); `MiniBarChart` `4.16 KB` (`4262 B` gzip -9) |
| `timeout 900 npx playwright test e2e/charts.spec.ts --project=desktop-chromium --workers=1` | Pass — 19/19 passed |
| `timeout 900 npx playwright test e2e/nutrition-diary.spec.ts --project=desktop-chromium --workers=1` | Pass — 6/6 passed (29.1s) |
| `nice -n 10 timeout 1200 npx playwright test e2e/charts.spec.ts --project=iphone-webkit --workers=1` | Pass — 7/7 passed, 12 desktop/Chromium-only skipped (2.0m) |
