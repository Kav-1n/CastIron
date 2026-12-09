# Q3F-3c Review — Progress Fixes from Q3-3 Audit (`78a4e2d`)

**Branch reviewed:** `Kav1n/q3f-3c-progress` (`78a4e2da4c209789ce5380f2df606de0a282e27e`, 5 commits on `10551ecdb4c65e5599ccd8c94d04cc5817b48eab`)  
**Review branch:** `Kav1n/q3f-3c-review`  
**Verdict:** **PASS WITH NITS**  
**Counts:** `0 blocking, 0 major, 4 minor, 3 nit`

---

## Summary

All seven Q3F-3c items (P2 Q3-3-9, Q3-3-12, Q3-3-13 and P3 Q3-3-28, Q3-3-29, Q3-3-30, plus `"Fibre"` → `"Fiber"`) are cleanly implemented within strict scope (22 files, with `apps/web/src/ui/ChartContainer.tsx` limited to the exact two coordinator-approved lines), leave the initial bundle unchanged (`185.63 KB` gzip, `14.37 KB` headroom), and pass `prettier`, `lint:changed`, `typecheck`, all 206 unit tests (including 2× consecutive `StrengthDetail` flake checks at load 60–65), and every Progress, Charts, Body, and Journey E2E spec.

Four minor follow-up issues and three nits were found during code audit, break-and-revert, and visual/WebKit inspection — most notably WebKit `snap-x` snapping the active `"Strength Score"` tab back to clipped `"Strength S"` at 390 px / 200% text (and `"Volume & Freshness"` clipping its leading `"V"` at 320 px / 200% text), Nutrition chart summaries and averages still including today's partial day while the charts exclude it, a leftover `year: '2-digit'` formatter in `buildStrengthChart`, and `[Q3-3-12]` E2E not isolating `space: 80` independently from `shortDayLabel`. None block merge.

---

## Scope Check

`git diff --stat 10551ecdb4c65e5599ccd8c94d04cc5817b48eab...78a4e2da4c209789ce5380f2df606de0a282e27e` shows **22 files** (`990 insertions, 104 deletions`):
- **17 files** under `apps/web/src/features/progress/**` (including new `dates.ts` and `dates.test.ts`).
- **1 file** under `apps/web/src/ui/`: `apps/web/src/ui/ChartContainer.tsx` — **only the two approved lines**: `space: 80,` at `:196` and `min-w-0 flex-wrap` on the title row at `:259`.
- **3 E2E specs:** `e2e/progress-exercise.spec.ts`, `e2e/progress-overview.spec.ts`, `e2e/progress-strength.spec.ts`.
- **1 hand-off note:** `docs/notes/Q3F-3c.md`.
- **Zero** changes to router, configs, console guard, `e2e/support/*`, package files, coordinator-owned docs, `docs/qa/*`, or `docs/design/*`.

---

## Findings

### Minor (4)

#### 1. `SectionNav` clips the active tab on `iphone-webkit` at 390 px / 200% text (`snap-x` snap-back) and clips `"Volume & Freshness"` on the left at 320 px / 200% text
- **Where:** `apps/web/src/features/progress/chrome.tsx:106-120, 127, 132`.
- **Severity:** Minor.
- **Why it matters:**
  - At `390 px` with `200%` text on `/progress/strength` in `iphone-webkit`, `reveal()` computes `end - list.clientWidth` (~82 px), but because `<ul>` uses `snap-x` (`chrome.tsx:127`) and each `<li>` uses `snap-start` (`chrome.tsx:132`), WebKit snaps `scrollLeft` back to `Overview`'s snap point (`4 px`), leaving `"Strength Score"` cut off at the right edge as `"Strength S"` (`linkLeft: 176, linkRight: 416 > listWidth: 334`, visible in both the author's `progress-strength__text200-dark__390.first.after.png` and our `.shots/Q3F-3c-review/webkit-tabs-390-text200-strength-light.first.png`).
  - At `320 px` with `200%` text on `/progress/volume`, `"Volume & Freshness"` is wider than `list.clientWidth` (`264 px`), so `list.scrollLeft = end - list.clientWidth` aligns the right edge and clips the leading `"V"` (`'olume & Freshness`, `linkLeft: -38`) on both Chromium and WebKit (`.shots/Q3F-3c-review/tabs-320-text200-volume-light.first.png`).
  - Also, `ResizeObserver` at `chrome.tsx:116` observes only `link`, not `list`, so narrowing the viewport without changing `link`'s width does not re-run `reveal()`.
- **Suggested fix:** In `chrome.tsx:110-111`, scroll directly to the active link's own snap-start point whenever it is out of view (`if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth) list.scrollLeft = start;`), which satisfies WebKit `snap-start` at 390/200% and keeps the start of wide tabs (`"Volume"`) pinned on screen at 320/200%. Also observe both `link` and `list` in the `ResizeObserver`.

#### 2. Nutrition chart summaries, averages, and micronutrient table still include today's unfinished partial day while the charts exclude it
- **Where:** `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:106-117, 137-249`.
- **Severity:** Minor.
- **Why it matters:** `trend` (`computeTrend(today, paired, range)` at `:107`) and `water` (`averageWaterMl(days)` at `:154`) include today's partial intake even when `todayLeftOut` is true (`:111-113`). On `/progress/nutrition`, the Calories chart plots 29 full days (1,850–2,100 kcal) and its data table shows 29 rows, while the chart's own summary right above it says `"Average 1,932 kcal per logged day"` (pulled down by today's partial entry), the header says `"30 of 30 days logged"`, and Daily averages / Micronutrient averages are skewed by today's partial entries.
- **Suggested fix:** Either pass the today-filtered arrays into `computeTrend` and `averageWaterMl` when `todayLeftOut` is true (keeping a guard so `MIN_LOGGED_DAYS` still behaves sensibly) and update the note to say averages also exclude today, or clarify the copy at `copy.ts:291` so users know averages still include today's partial log.

#### 3. `buildStrengthChart` still formats cross-year chart ticks with a two-digit year (`"Dec 6, 26"`)
- **Where:** `apps/web/src/features/progress/strength/strengthView.ts:117-135`.
- **Severity:** Minor.
- **Why it matters:** Q3-3-12 and Q3-3-29 introduced `shortDayLabel` (`dates.ts`) specifically to replace ambiguous two-digit years (`"Dec 6, 26"`) with `"Dec 6"` / `"Dec 6, 2025"`. `weekEndLabel` (`strengthView.ts:148`, used by the Weekly history table) was updated, but `weekLabel` (`strengthView.ts:117-123`, used by `buildStrengthChart` right above it) still uses `year: '2-digit'` whenever `spansYears` is true (`6m`, `1y`, `all`, or `3m` crossing Jan 1).
- **Suggested fix:** Replace `weekLabel(p.weekEnd, locale, spansYears)` at `strengthView.ts:135` with `shortDayLabel(p.weekEnd, today, locale)` and delete `weekLabel`.

#### 4. `[Q3-3-12]` E2E test does not fail when `ChartContainer`'s `space: 80` is removed
- **Where:** `e2e/progress-exercise.spec.ts:100-179`.
- **Severity:** Minor.
- **Why it matters:** Separate break-and-revert confirmed that undoing `shortDayLabel` fails `[Q3-3-12]`, but undoing **only** `space: 80` in `apps/web/src/ui/ChartContainer.tsx:196` still passes (`1 passed`), because the 5 short dates in `BENCH_PROGRESSION` already fit at uPlot's default `space: 50` at 390 px. A regression dropping `space: 80` would go undetected.
- **Suggested fix:** Seed enough sessions (e.g. 12+ sessions or cross-year dates) or assert the pixel gap at 320 px as well so removing `space: 80` fails the canvas ink-run check independently of `shortDayLabel`.

---

### Nit (3)

#### 5. `RecentPrsList` silently displays empty copy on derived compute failure
- **Where:** `apps/web/src/features/progress/overview/CalendarCard.tsx:272`.
- **Severity:** Nit.
- **Why it matters:** When `useRecentPrs` fails with no cached value (`failed === true`), `CalendarCard.tsx:272` renders `COPY.overview.recentPrsEmpty` (`"No personal records yet in the last 12 weeks."`), which is indistinguishable from having no PRs.
- **Suggested fix:** Render a brief muted error note (or reuse `CardError`/retry) when `failed` is true.

#### 6. `docs/notes/Q3F-3c.md:251` inaccurately describes `body__loaded-dark__390.after.png`, and `progress-nutrition__loaded-dark__390.after.png` predates the final `ResizeObserver` edit
- **Where:** `docs/notes/Q3F-3c.md:250-251`, author `.shots/Q3F-3c/`.
- **Severity:** Nit.
- **Why it matters:** `body__loaded-dark__390.after.png` is byte-for-byte identical (`sha256: 6b16b410...`) to `body__loaded-dark__390.before.png` (`q3-shots-58b48a3`), because 30D at 390 px already had 3 ticks (`Nov 6`, `Nov 17`, `Nov 29`) spaced >80 px apart (`space: 80` takes effect at 320 px, where ticks cleanly reduce to `Nov 6`, `Nov 29`). Also, the author's `progress-nutrition__loaded-dark__390.after.png` was captured before their `ResizeObserver` commit and still showed `Nutrition` scrolled off-screen (confirmed fixed on `78a4e2d` in our WebKit capture `webkit-tabs-390-normal-nutrition-light.first.png`).
- **Suggested fix:** Note this in the audit/merge record; no code change needed.

#### 7. No horizontal-overflow affordance on `SectionNav`, and plural `"The charts"` in Numbers-light
- **Where:** `apps/web/src/features/progress/chrome.tsx:127`, `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:214`.
- **Severity:** Nit.
- **Why it matters:** With hidden overlay scrollbars on iOS/macOS, `SectionNav` has no edge fade or chevron cue; at 320 px / 200% text on `Strength Score`, only the single active tab is visible with no hint that 4 sibling tabs exist. And in Numbers-light mode on `/progress/nutrition`, only the Macros chart is rendered, yet `nutrition-today-left-out` still reads `"The charts leave out today..."`.
- **Suggested fix:** Consider a subtle edge fade mask when `scrollWidth > clientWidth` (deferred follow-up), and singularize the leave-out copy when `numbersLight` is true.

---

## Soundness Answers (3a–3j)

### 3a. Q3-3-13 (`overview/useRecentPrs.ts`, `overview/recentPrs.ts`, `overview/CalendarCard.tsx`)
- **First visit / next visit / deleted workout / unit & language changes:**
  - *First visit:* `CalendarCard.tsx:229,242` waits until `catalog.status !== 'loading'`, then mounts `RecentPrsList` → `useRecentPrs(today)` → `useDerived('recentPrs', RECENT_PRS_INPUTS, RECENT_PRS_CALC_VERSION, readPrEvents, { revalidateOnWrite: false })` (`useRecentPrs.ts:44-50`). With no cached row (`hasValue === false`), `useDerived` (`db/derived.ts:174`) always computes at idle and stores the result.
  - *Set logged elsewhere + reopen Overview:* Remounting Overview gives `useDerived` a fresh `computedOnce.current = false` ref; bumped `tableVersions.sets` marks the row stale, so it renders the stored list immediately and recomputes at idle.
  - *Workout deleted:* Both `workouts` and `sets` are in `RECENT_PRS_INPUTS` (`useRecentPrs.ts:8-14`); `computePrEvents` skips `set.deleted` (`recentPrs.ts:57`) and `computeExerciseSessions` skips deleted workouts, so the next mount drops PRs from deleted workouts.
  - *Unit / language change:* `RecentPr` (`recentPrs.ts:11-16`) stores only raw `{ exerciseId, name, day, e1rmKg }` — **nothing formatted is stored**. `CalendarCard.tsx:269-270,284` formats mass (`formatMass(..., unit, { locale })`) and date (`shortDayLabel(..., locale)`) at render time, so kg↔lb switches update immediately.
- **Equivalence of `computePrEvents` (`recentPrs.ts:49-86`):** Exact match to the old `computeRecentPrs`. Because `prs` is sorted newest-first (`a.day < b.day ? 1 : -1`) and `recentPrsSince` filters `pr.day >= since` (`recentPrs.ts:40-43`), all qualifying events within 12 weeks form a prefix of the sorted list, so slicing top 5 before vs after the `day >= since` filter yields the identical set.
- **Catalog never ready / compute fails:**
  - If `catalog.status === 'loading'` indefinitely, `CalendarCard.tsx:242` remains on `<RecentPrsSkeleton />`.
  - If catalog load fails (`catalog.status === 'error'`, `db/catalogStatus.ts:98`), `catalog.status === 'loading'` becomes `false`, mounting `RecentPrsList` and caching an empty/custom-only PR list; when the catalog later succeeds (`catalog.ts:15` bumps `tableVersions.catalogExercises`), `catalogExercises` is in `RECENT_PRS_INPUTS` so the next visit recomputes.
  - If `readPrEvents` fails with no cached value (`useRecentPrs.ts:56`), `CalendarCard.tsx:272` renders `COPY.overview.recentPrsEmpty` (Nit 5).
- **Skeleton height match & screen-reader behavior:** `RecentPrsSkeleton` (`CalendarCard.tsx:248-266`) renders 5 `<li>` items (`index >= 3` gets `hidden lg:block`) with `text-[length:var(--text-sm)]` and `'\u00a0'` matching 1 text line per PR on desktop and phone (long wrapping names on 320/390 or 0-PR empty installs can differ by a line or two, acceptable). Because Tailwind `hidden` is `display: none`, screen readers skip hidden `<li>` nodes and announce 3 items below `lg` and 5 items at `lg+`, matching visual output.

### 3b. Q3-3-30 (`nutrition/NutritionDetail.tsx`)
- **Do averages, micro table, and data table agree with the charts?**
  - **Chart data table:** agrees with the charts (built from the filtered `columns`, `NutritionDetail.tsx:114-117`, so today is omitted when `todayLeftOut` is true).
  - **Chart summaries, `daysLogged`, Daily averages, Water average, and Micronutrient table:** **do NOT agree** — `computeTrend(today, paired, range)` (`:107`) and `averageWaterMl(days)` (`:154`) still include today's unfinished partial day (Finding 2).
- **Edge cases:**
  - *Today with no entries (`entryCount === 0`):* `todayLeftOut` is `false` (`:111-113`), leave-out note is hidden, `chartColumns` gives `null` y-values (no drop), and `nutritionTrend` skips `entryCount === 0`.
  - *Day boundary in user's time zone:* `useToday()` (`useCurrentDay`) tracks local `YYYY-MM-DD` and refreshes at local midnight / tab wake-up, shifting `from..today` cleanly.
  - *Marked complete then unmarked:* `NUTRITION_DAILY_INPUTS` (`db/derived/nutritionDaily.ts:39`) includes `'dayStatus'`, so toggling `dayStatus.complete` live-updates `d.completeness.manual` and flips `todayLeftOut` both ways (verified in `NutritionDetail.test.tsx` and our `.shots/Q3F-3c-review/nutrition-today-complete-390-{light,dark}.png` with `leftOutCount=0`).
  - *"Leave out" line visibility:* Only rendered when `todayLeftOut` is true and `trend.daysLogged >= MIN_LOGGED_DAYS` (`:123,212-216`). (In Numbers-light, still says `"The charts"` plural while only Macros is shown — Nit 7.)

### 3c. Q3-3-12 (`ChartContainer.tsx` `space: 80`, `dates.ts` `shortDayLabel`)
- **`space: 80` across all `ChartContainer` charts at 320, 390, 1440:**
  - Verified all 5 consumers: `features/body/WeightTrendCard.tsx`, `progress/overview/BodyCard.tsx`, `progress/exercise/ExerciseDetail.tsx`, `progress/nutrition/NutritionDetail.tsx`, and `progress/strength/StrengthDetail.tsx`.
  - Visually verified at **320 px** (`body-weight-320-{light,dark}.png`: 2 ticks `Nov 6`, `Nov 29`; `exercise-320-{light,dark}.png`: 3 ticks `Sep 14`, `Oct 19`, `Nov 23`), **390 px** (`body`: 3 ticks; `exercise`: 3 ticks; `nutrition`: 3 ticks `Nov 7`, `Nov 17`, `Nov 27`; `strength`: 3 ticks `Sep 20`, `Oct 25`, `Nov 29`; `overview BodyCard`: 2 ticks `Sep 13`, `Nov 10`), and **1440 px** (`overview BodyCard`: 7 ticks `Sep 13`…`Dec 4`). Every chart keeps ≥ 2 dated ticks with zero overlapping labels.
- **`shortDayLabel` (`dates.ts:8-14`):** Respects `locale` (`dates.test.ts:15-17`: `en-GB` → `'6 Dec'`), compares 4-digit year prefix `day.slice(0, 4) === today.slice(0, 4)` so last-year / next-year dates include full 4-digit `{ year: 'numeric' }` (`'Dec 6, 2025'`, never 2-digit).
- **Charts/tables in the 22 files still using long or 2-digit dates:** `strengthView.ts:117-135` (`buildStrengthChart`) still uses `year: '2-digit'` across year boundaries (Finding 3). `BodyCard.tsx:41,99`, `CalendarCard.tsx:104-105`, and `NutritionDetail.tsx:119` use `{ month: 'short', day: 'numeric' }` (short dates without year).

### 3d. Q3-3-9 (`StrengthDetail.tsx:105`, `ChartContainer.tsx:259`)
- **Normal text at 390 and 1440:** `[overflow-wrap:anywhere]` and `[hyphens:auto]` only break a word when it cannot fit on a line; `"381 · Intermediate"` fits cleanly on one line at 320, 390, and 1440 at 100% text with zero mid-word breaks (confirmed in `progress-strength__small-dark__320.first.after.png`, `progress-strength__loaded-dark__390.after.png`, and 1440 E2E). At 320/390 with 200% text, `"Intermediate"` wraps cleanly inside the card without horizontal overflow (note: WebKit breaks `Intermedi / ate` without a hyphen).
- **`ChartContainer.tsx:259` (`min-w-0 flex-wrap`):** No visual change to any chart header when there is room (including `/body` `WeightTrendCard`, which has no `Estimate` badge). `/today` uses `Sparkline` and `MiniBarChart`, not `ChartContainer`.

### 3e. Q3-3-28 (`chrome.tsx` `SectionNav`, `overview/CalendarCard.tsx`)
- **Scroll isolation & cleanup:** `chrome.tsx:107-111` writes `list.scrollLeft` directly (never `scrollIntoView()`), so the page never scrolls or jumps and reduced motion is respected. `ResizeObserver` disconnects in the `useLayoutEffect` cleanup (`chrome.tsx:117-119`), though it observes only `link` and not `list` (Finding 1).
- **Keyboard, focus ring, targets, overflow cue:** Tabbing focuses each link with `focus-visible:ring-2 focus-visible:ring-focus` (`chrome.tsx:94`), preserved by `-m-0.5 ... p-0.5` on `<ul>` (`chrome.tsx:127`), with `min-h-[44px]` targets (verified passing in `progress-overview.spec.ts` keyboard test on Chromium & WebKit). However, `snap-x` breaks active-tab reveal on WebKit at 390/200% and wide tabs clip left at 320/200% (Finding 1), and hidden overlay scrollbars give no visual overflow cue (Nit 7).
- **Calendar SVG labels under WCAG 1.4.4:** `CalendarCard.tsx:126-152` draws weekday letters and first-week label in SVG user units (`fontSize={8}` in `viewBox 0 0 224 134`), scaling with card width rather than root `rem`. Because the SVG is `role="img"` with a `<title>` summary and is paired immediately with an HTML `<p>` summary (`:123`) and expandable HTML `<DataTable>` (`:184-217`) that scale to 200% text, this is acceptable under WCAG 1.4.4.
- **Week-start setting:** `CalendarCard.tsx:45,50,112-118` derives weekday letters from `addDays(model.weeks[0].week, 0..6)` where `week` is aligned via `startOfWeek(today, weekStart)`, so Monday start produces `M T W T F S S` and Sunday start produces `S M T W T F S`.

### 3f. `pages/OverviewPage.tsx` (`lg:grid-cols-2 xl:grid-cols-3` and `[&:has(>div:empty)]:hidden`)
- **DOM vs visual order:** Identical (no `order-*`, no `grid-flow-dense`, no `col-start-*`): Strength → Volume → Nutrition → Body → Readiness → Calendar.
- **No gaps at 1024–1279 or 1440:** Strength, Volume, Nutrition, and Calendar always render a card (showing empty copy when empty); Body and Readiness wrappers collapse via `[&:has(>div:empty)]:hidden` whenever their card returns `null` (Numbers-light or readiness off with no entries) while keeping `<CardError>` visible if an error boundary triggers. Verified visually at 1024 and 1440 in both light and dark (`.shots/Q3F-3c-review/overview-{1024,1440}-{light,dark}.png`) with zero gaps for empty install, body-only, training-only, and nutrition-only states.
- **iOS Safari (`iphone-webkit`):** `:has()` has been supported since Safari 15.4 and works natively in `iphone-webkit`.

### 3g. Q3-3-29 (`StrengthDetail.tsx` 8-week history + `Show all`)
- **Button name & `aria-expanded`:** `"Show all N weeks"` (`aria-expanded="false"`) toggles to `"Show the last 8 weeks"` (`aria-expanded="true"`) (`StrengthDetail.tsx:244-255`, `copy.ts:155-156`).
- **Focus retention:** The `<Button>` stays mounted in place across toggles (only label and `aria-expanded` update), so focus remains on the button.
- **Inner scroller removed:** `DataTable` (`StrengthDetail.tsx:227-241`) has no `maxHeight` prop; the page scrolls as one.

### 3h. E2E and test-helper edits
- **Assertions:** Zero weakened or removed assertions. `e2e/progress-overview.spec.ts` strengthened coverage by replacing the `viewport.width >= 1024` guard with unconditional checks at every viewport (`shown > 0 && shown <= (width < 1024 ? 3 : 5)`) plus tab-row, calendar-label, xl-layout, and 320-px tab-scroll assertions. `progress-exercise.spec.ts` and `progress-strength.spec.ts` are pure additions (see Finding 4 on `space: 80`).
- **`test/helpers.ts` `seedCatalog` calling `markCatalogReady()`:** Does **not** hide a real app wait. Unit tests in jsdom never run `loadCatalog()` over HTTP, so `meta.catalog` would otherwise stay unset forever; the loading-skeleton-before-catalog-ready transition is explicitly tested without `seedCatalog()` in `OverviewPage.test.tsx` (`[Q3-3-13] holds the recent records space with a loading skeleton until the catalog is ready`), and E2E specs use the real boot loader.

### 3i. Cross-area impact check
- **`/body` and `/today` charts:** `/today` does not use `ChartContainer`; `/body` `WeightTrendCard` uses `ChartContainer` and passed all 21 `body-weight.spec.ts` tests and our 320 px visual checks cleanly.
- **K68 logger (`revalidateOnWrite`):** Only `useRecentPrs.ts:49` passes `{ revalidateOnWrite: false }` for its own `'recentPrs'` key; `db/derived.ts` and `exerciseStats` are untouched.
- **Numbers-light & Readiness:** Overview collapses hidden `BodyCard` and `ReadinessCard` cleanly via `[&:has(>div:empty)]:hidden`; `charts.spec.ts` (19 passed), `progress-overview.spec.ts` (11 passed ×2), and `progress-nutrition.spec.ts` (13 passed) all pass.

### 3j. `StrengthDetail.test.tsx` flake check (2× consecutive runs)
- Coordinator instructed cancelling queued `heavy.sh` ticket 232 (Vitest is not heavy under `AGENTS.md`) and running directly under `nice -n 10` and `timeout`.
- Under 1-minute server load **64.72 → 60.39**:
  - Run 1 (`StrengthDetail.test.tsx`): **PASS** — `Test Files 1 passed (1), Tests 11 passed (11)`.
  - Run 2 (`StrengthDetail.test.tsx`): **PASS** — `Test Files 1 passed (1), Tests 11 passed (11)`.
  - Run 3 (inside full `src/features/progress src/ui/ChartContainer.test.tsx`): **PASS** — `Test Files 26 passed (26), Tests 206 passed (206)`.
- **Result:** 3/3 consecutive passes (33/33 `StrengthDetail` test executions) even above load 60; no reproduction of the earlier flake.

---

## Break-and-Revert Tallies

All four break-and-revert checks ran one at a time, rebuilding for E2E, with the tree verified completely clean (`git diff` empty) at `78a4e2d` afterwards:

| Item | Reverted change | Broken run | Restored run |
|---|---|---|---|
| **Q3-3-9** | `ChartContainer.tsx:259` (`min-w-0 flex-wrap`) + `StrengthDetail.tsx:105` (`min-w-0 [overflow-wrap:anywhere] [hyphens:auto]`) | **1 failed** (`scrollWidth: 354`, `summaryClipped: true`, offenders `div.flex items-center gap-2` & `Estimate`) | **1 passed (10.7s)** |
| **Q3-3-12 (A)** | `ExerciseDetail.tsx` reverted to `10551ec` (undoes `shortDayLabel`) | **1 failed** (`Expected substring: not ", 2026"`, `Received: "Nov 4, 2026"`) | **1 passed (12.8s)** |
| **Q3-3-12 (B)** | `ChartContainer.tsx:196` (`space: 80` removed alone, keeping `shortDayLabel`) | **1 passed (12.2s)** — gap noted as Finding 4 | **1 passed (12.8s)** |
| **Q3-3-13** | `overview/useRecentPrs.ts` reverted to live `useLiveQuery` `listAll` scan | **1 failed \| 15 passed (16)** — `[Q3-3-13] a set logged while the overview is open does not rescan every table for records` failed (`Received: ...Barbell Biceps Curl: 54 kg est. · Dec 9...`) | **16 passed (16) (38.4s)** |

---

## Pictures Inspected

### Author's 11 before/after pairs (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs/.shots/Q3F-3c/`)
All 11 after images (plus key frozen before images) inspected:
- `progress-exercise-id__loaded-dark__390` — before: overlapping `"Sep 14, 2026Oct 5, 2026..."`; after: clean `"Sep 14 · Oct 19 · Nov 23"` and `"Nov 30"` in Sessions.
- `progress__loaded-dark__1440` — before: left-column gap, unlabeled calendar, missing PRs; after: 3 summary cards in one row, full-width Body trends, `Sep 14` & `M T W T F S S`, 5 Recent PRs.
- `progress__loaded-dark__390` & `progress__empty-dark__390` — single-row tabs, calendar labels, 3 Recent PRs on phone (or empty copy).
- `progress-strength__loaded-dark__390` — 8 rows + `"Show all 12 weeks"`, `"Dec 6"` dates, no inner scroller, tighter group links.
- `progress-strength__small-dark__320.first` — single-row tabs, `"381 · Intermediate"` fits cleanly on one line.
- `progress-strength__text200-dark__320` & `.first` — zero horizontal overflow, `Estimate` wraps cleanly, score wraps inside card.
- `progress-strength__text200-dark__390.first` — **caught Finding 1:** `"Strength Score"` clipped as `"Strength S"` on WebKit due to `snap-x`.
- `progress-nutrition__loaded-dark__390` — sharp today drop removed, `"Fiber"`, nowrap micro averages; **caught Finding 2** (caption `"Average 1,932 kcal"` includes today while chart excludes it) and stale pre-`ResizeObserver` tab bar (Nit 6).
- `body__loaded-dark__390` — **caught Nit 6:** `after.png` and `before.png` share identical `sha256` (`6b16b410...`).

### Independent review captures (`.shots/Q3F-3c-review/`, 17 PNGs)
- `overview-1024-light.png`, `overview-1024-dark.png`, `overview-1440-light.png`, `overview-1440-dark.png` — zero gaps, crisp light & dark tokens, 5 Recent PRs loaded in all four.
- `strength-320-text200-light.png` & `.first.png` — clean light-theme 320/200% reflow.
- `exercise-320-light.png`, `exercise-320-dark.png` — 3 non-overlapping ticks (`Sep 14 · Oct 19 · Nov 23`).
- `body-weight-320-light.png`, `body-weight-320-dark.png` — 2 non-overlapping ticks (`Nov 6 · Nov 29`) under `space: 80`.
- `nutrition-today-complete-390-light.png`, `nutrition-today-complete-390-dark.png` — today plotted cleanly, `leftOutCount=0`, no leave-out note, `Fiber`, single-line micro averages.
- `tabs-320-text200-{overview,strength,volume,nutrition}-light.first.png` — Chromium 320/200%: `overview`, `strength`, `nutrition` `inView: true`; **`volume` `inView: false` (`'olume & Freshness`, Finding 1)**.
- `webkit-tabs-{390-normal-nutrition,390-text200-strength,320-text200-nutrition,320-text200-volume,320-text200-strength}-light.first.png` — WebKit confirmed `390-normal-nutrition` `inView: true` (`78a4e2d` fixes the stale author shot), **`390-text200-strength` `inView: false` (`linkRight: 416 > 334`, `"Strength S"`, Finding 1)**, and **`320-text200-volume` `inView: false` (`linkLeft: -38`, Finding 1)**.

---

## Commands Run & Exact Results

| Command | Load (1m) | Result |
|---|---|---|
| `df -h /` | — | `14G` free (`78%` used) |
| `git diff --stat 10551ec...78a4e2d` | — | `22 files changed, 990 insertions(+), 104 deletions(-)` |
| `npm run build` | — | PASS (`built in 3.59s`, SW `built in 122ms`) |
| `npx prettier --check <22 files>` | — | `All matched files use Prettier code style!` |
| `LINT_BASE=10551ec... npm run lint:changed` | — | `linting 21 changed file(s)` — PASS (0 errors, 0 warnings) |
| `npm run typecheck` | — | PASS (all workspaces + `e2e/tsconfig.json`) |
| `npm run check:bundle` | — | `TOTAL raw 550.72 KB \| gzip 185.63 KB` — `PASS: Within 200 KB gzip budget (14.37 KB headroom).` |
| `nice -n 10 npx vitest run --maxWorkers=2 src/features/progress/strength/StrengthDetail.test.tsx` (×2) | `64.72` | Run 1: `11 passed (11)`; Run 2: `11 passed (11)` |
| `nice -n 10 npx vitest run --maxWorkers=2 src/features/progress src/ui/ChartContainer.test.tsx` | `64.72 → 60.39` | `Test Files 26 passed (26), Tests 206 passed (206)` (`192.24s`) |
| `e2e/progress-overview.spec.ts` (`desktop-chromium`) | `25.28` | `11 passed (1.2m)` |
| `e2e/progress-overview.spec.ts` (`iphone-webkit`) | `27.55` | `11 passed (2.3m)` |
| `e2e/progress-strength.spec.ts` (`desktop-chromium`) | `33.27` | `8 passed (1.0m)` |
| `e2e/progress-strength.spec.ts` (`iphone-webkit`) | `38.28` | `7 passed, 1 skipped (1.7m)` |
| `e2e/progress-exercise.spec.ts` (`desktop-chromium`) | `39.42` | `6 passed (35.5s)` |
| `e2e/progress-nutrition.spec.ts` (`desktop-chromium`) | `30.05` | `13 passed (51.5s)` |
| `e2e/progress-volume.spec.ts` (`desktop-chromium`) | `30.02` | `5 passed (52.8s)` |
| `e2e/charts.spec.ts` (`desktop-chromium`) | `33.23` | `19 passed (2.9m)` |
| `e2e/body-weight.spec.ts` (`desktop-chromium`) | `36.64` | `21 passed (1.3m)` |
| `e2e/page-header.spec.ts` (`desktop-chromium`) | `36.72` | `1 failed` (`Food diary (150%) (/food @ 320/150%): title height/lineHeight = 2` — unrelated pre-existing Wednesday date-width issue on `/food`; all Progress headers passed) |
| `e2e/journeys/progress-body.spec.ts` (`desktop-chromium`) | `41.33` | `1 passed (1.0m)` |
| Break-and-revert (`Q3-3-9`, `Q3-3-12A`, `Q3-3-12B`, `Q3-3-13`) | — | See Break-and-Revert Tallies table; `git diff` empty afterwards |
