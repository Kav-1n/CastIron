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
- **Light & light increased-contrast verification:** base `d0e3fa3` is dark-only; once `UI-theme` (and `HV-1`) merge into `origin/Kav1n/feat-fitness-nutrition-app`, merge the integration branch into `Kav1n/ch1-charts`, re-verify token contrast for light and light increased-contrast, extend `e2e/charts.spec.ts` to run in both light and dark themes, re-capture screenshots in all themes, and re-measure the bundle.
- **TD-4 reuse:** `apps/web/src/ui/MiniBarChart.tsx` is ready for `UI-refresh`'s Today charts (weekly training bars and sparkline table/summary pattern) via direct `@/ui/MiniBarChart` import.
