VERDICT: FIX NEEDED

# B7b Review — Progress screens (strength score, volume, freshness, trends)

- **Reviewed HEAD:** `a10ef65` (`Kav1n/b7b-review` fast-forwarded to `Kav1n/b7b-progress`, including merge `6057fab` of integration `656ece0`, deliverable 2 `useTdee` swap `94e6717`, and note update `a10ef65`).
- **Base diff inspected:** `git diff 656ece0...a10ef65`, `git log --first-parent 2fc94e0..a10ef65`, `git show --remerge-diff 6057fab`, `git show 94e6717`, `git show a10ef65`.
- **Reviewer:** Gemini 4 Neon (independent).

## Checks run (targeted, per coordinator rule)

Full CI was skipped per the coordinator's review ruling (the author ran the full gate on `8d0ef99` prior to the conflict-free integration merge, and batch CI runs the full gate on the merged result). All targeted checks were run on `a10ef65` (with port `E2E_PORT=4958`):

| Check | Result |
|---|---|
| `npx prettier --check` on `94e6717` + `a10ef65` files | PASS |
| `npm run lint:changed` (71 changed files) | PASS |
| `npm run typecheck` (all workspaces + root + `e2e`) | PASS |
| `npx vitest run apps/web/src/features/progress apps/web/src/features/targets` | PASS (37 files, 322 tests) |
| `npx vitest run apps/web/src/features/training/training-ui.test.tsx` | PASS (1 file, 13 tests) |
| 50,000-set / ~260-week `strengthHistory` timing (`strengthHistory.test.ts --reporter=verbose`) | PASS — **1,908 ms** (single-pass sliding window) |
| `npm run build && npm run check:bundle` | PASS — **197.21 KB gzip** (565.00 KB raw; 2.79 KB headroom under 200 KB) |
| E2E `desktop-chromium` (one spec per run): `progress-overview` (10), `progress-strength` (7), `progress-exercise` (5), `progress-volume` (5), `progress-nutrition` (11 on `a10ef65`) | PASS (38/38) |
| E2E `iphone-webkit` (`nice -n 10 --workers=1`): `progress-overview` (10, incl. 320 px reflow + axe on all 5 routes), `progress-nutrition` (11 on `a10ef65`) | PASS (21/21) |
| Independent browser probe + screenshots (`.shots/B7b-review/*-{390,1440}.png`) | Ran 4 probe tests (`desktop-chromium`): offline, two-tab live sync, `de-DE` + imperial/kJ, edge-case reproductions |

---

## Issues

### 1. [Major] Water average on `/progress/nutrition` is always `"Not recorded"` and hardcodes `"ml"`
- **Location:** `apps/web/src/features/progress/nutrition/trendData.ts:39-46`, `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:203-210`
- **What is wrong:** `dayTotalsOf()` builds `Nutrients` solely by iterating `day.nutrients` (which comes from `diaryEntries` and `NUTRIENT_KEYS`). In `NutritionDay` (`apps/web/src/db/derived/nutritionDaily.ts:90`), water is stored on a separate top-level field `day.waterMl` (summed from `waterLogs`), never inside `day.nutrients`. Consequently `trend.nutrients['waterMl']` is always `undefined`, so the Water average card on `/progress/nutrition` renders `"Not recorded"` even when water is logged every day. In addition, `NutritionDetail.tsx:208` hardcodes `${formatNumber(...)} ml` instead of formatting with `formatVolume(value, settings.units.volume, locale)` from `@/lib/format`, so `fl oz` users would still see `ml`.
- **Evidence:** Seeded 10 days of `waterLogs` (`2500 ml`/day) alongside 10 `diaryEntries` in the browser probe; `page.getByTestId('nutrition-averages').innerText()` returned:
  `"Energy\n2,200 kcal\nProtein\n140 g\nCarbs\n230 g\nFat\n70 g\nFibre\n28 g\nWater\nNot recorded"`
  (also visible in `.shots/B7b-review/nutrition-1440.png` and `nutrition-390.png`).
- **Suggested fix:** Compute average water across days in the range that have `day.waterMl > 0` (so unlogged water stays missing, never `0`, matching `content.md` and `nutritionDaily`), format it with `formatVolume(avgWaterMl, settings.units.volume, locale)`, and add unit + E2E tests covering both `ml` and `fl oz`.

### 2. [Major] Adaptive Expenditure warm-up renders broken copy (`"Log  to unlock adaptive expenditure"`) on Days 10–13 of daily logging
- **Location:** `apps/web/src/features/progress/nutrition/expenditureView.ts:30-38, 54-61`, `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:401`, `apps/web/src/features/progress/copy.ts:295-301`
- **What is wrong:** Core `adaptiveTdee` (`packages/core/src/nutrition/tdee.ts:10-14, 116-130`) stays in `status: 'hold'` until `days >= 14`, `weighInDays >= 8`, and `completeDays >= ceil(0.7 * days)`. When a user logs complete food and weighs in daily on Days 10–13 (`days = 10..13`, `weighInDays = 10..13`, `completeDays = 10..13`), `needsDays = ceil(0.7 * 14) = 10`, so `remaining()` yields `completeDaysNeeded: 0` and `weighInsNeeded: 0` while `daysNeeded` is `4..1`. `NutritionDetail.tsx:401` calls `COPY.nutrition.expenditureWarmup(value.completeDaysNeeded, value.weighInsNeeded)` without using `value.daysNeeded`, producing an empty `parts` array and rendering `"Log  to unlock adaptive expenditure"`.
- **Evidence:** Running `describeExpenditure` + `COPY.nutrition.expenditureWarmup` via `npx tsx` with `status: 'hold'`, `coverage: { days: 10, weighInDays: 10, completeDays: 10 }`, `daysNeeded: 4`:
  ```text
  VIEW: { kind: 'warmup', completeDaysNeeded: 0, weighInsNeeded: 0, daysNeeded: 4, held: { estimateKcal: 2600, sdKcal: 150 } }
  RENDERED_COPY: "Log  to unlock adaptive expenditure"
  ```
- **Suggested fix:** Pass `value.daysNeeded` into `COPY.nutrition.expenditureWarmup`; when `completeDaysNeeded === 0 && weighInsNeeded === 0`, format `${daysNeeded} more ${daysNeeded === 1 ? 'day' : 'days'}` (e.g. `"Log 4 more days to unlock adaptive expenditure"`). Add unit and component tests for this Day 10–13 state.

### 3. [Major] `/progress/volume` lacks `MuscleMap` ↔ 17-row table cross-highlighting on selection and keyboard focus (and does not use `SplitPane`)
- **Location:** `apps/web/src/features/progress/volume/VolumeDetail.tsx:156-190, 229-350`, `apps/web/src/features/progress/DataTable.tsx:58-73`
- **What is wrong:** `B7b.md` Deliverable 5 and review Focus item 6 require `SplitPane` on desktop (`_feature-common.md` §9) and `MuscleMap` + 17-muscle React Aria `Table` "cross-highlighted on selection and keyboard focus". Currently `VolumeDetail.tsx`:
  1. Wraps `<MuscleMap>` in `<div aria-hidden="true">` and does not pass `onSelectMuscle`, so clicking a muscle on the SVG does nothing.
  2. Only wires `DataTable` via `onRowHover` (`onHoverStart`/`onHoverEnd`), so neither row selection nor keyboard focus highlights the muscle on the map (acknowledged in `docs/notes/B7b.md:45`).
  3. Uses a raw CSS grid (`lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]`) instead of U1's `SplitPane`.
- **Evidence:** Browser probe at `1440×900` on `/progress/volume?mode=freshness` clicked `g[data-muscle="chest"]` and keyboard-focused the `Chest` row:
  `{"mapAriaHidden":"true","chestStrokeBefore":"var(--muscle-stroke)","chestStrokeAfterClick":"var(--muscle-stroke)","chestStrokeAfterFocus":"var(--muscle-stroke)"}`
  (`MuscleMap.tsx:230` switches stroke to `var(--focus-ring)` when `selectedMuscle === muscle`).
- **Suggested fix:** Track `activeMuscle` (from hover, keyboard focus, or selection) and `selectedMuscle` (toggled by clicking a muscle region via `MuscleMap`'s `onSelectMuscle` or selecting/focusing a row in `DataTable`); highlight the selected row in `DataTable` and pass `activeMuscle` to `MuscleMap`'s `selectedMuscle` prop. Use U1's `SplitPane` (`variant="sidebar-detail"` or equivalent) on desktop.

### 4. [Major] `/progress/strength` Weekly history table labels `noSex` gap weeks as `"No weigh-in yet"`
- **Location:** `apps/web/src/features/progress/strength/StrengthDetail.tsx:184, 226-232`
- **What is wrong:** `StrengthDetail.tsx:184` renders `point.overall === null ? COPY.strength.gapWeek : summaryOf(point)` regardless of `point.gap`. When a user has weigh-ins and scored lifts but `equationSex` is `null` or `'neither'`, `computeStrengthHistory` produces `gap: 'noSex'` weeks, and every row in the Weekly history table falsely says `"No weigh-in yet"`. (`COPY.strength.unavailable` in `copy.ts:110` is defined but unused.)
- **Evidence:** Browser probe seeded 4 lift groups + an 80 kg weigh-in with `equationSex: null`; the Weekly history grid rendered:
  `"Week ending\tScore\tGroups scored\nDec 8, 26\tNo weigh-in yet\t\nDec 6, 26\tNo weigh-in yet\t\nNov 29, 26\tNo weigh-in yet\t"`.
- **Suggested fix:** Show `COPY.strength.gapWeek` only when `point.gap === 'noWeighIn'`, and show `COPY.strength.unavailable` (or a sex-curve note) for `'noSex'` / `'unavailable'`. Add a test case with a weigh-in present and `equationSex: 'neither'`.

### 5. [Minor] Freshness resets do not serialize concurrent writes to `settings`, and Undo sits off-screen below the 17-row table on iPhone
- **Location:** `apps/web/src/features/progress/volume/freshnessReset.ts:41-56`, `apps/web/src/features/progress/volume/VolumeDetail.tsx:286-306, 351-372`
- **What is wrong:**
  1. F1 pitfall (`_feature-common.md`: "Serialize writes to the same record"): clicking `Reset to 100%` on two muscles rapidly runs two overlapping `getSettings()` → `put('settings', ...)` calls, allowing the second write to overwrite the first muscle's reset.
  2. On iPhone (`390×844`, `.shots/B7b-review/freshness-390.png`), `reset-status` (which contains the `Undo` button) is placed at the bottom of the 17-row table, far below the fold when resetting a muscle near the top.
- **Suggested fix:** Chain/serialize `resetMuscle` and `restoreResets` calls (or disable Reset buttons via `isDisabled` while a write is in flight, never `isPending` per K33), and present the reset Undo via U1's Toast or a sticky/top status bar so Undo is visible immediately on iPhone.

### 6. [Minor] Micronutrient coverage header uses `Math.max` while hiding per-row basis on iPhone, and `--nutrition-over` is never applied
- **Location:** `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:263-268, 296, 304`
- **What is wrong:**
  1. Line 265 displays `COPY.nutrition.microBasis(Math.max(0, ...rows.map((r) => r.knownDays)), trend.daysLogged)` above the table, while the `Days with data` column is hidden on mobile (`className: 'hidden sm:table-cell'`). On `390×844`, when nutrients have different coverage (e.g. Sodium 10/10, Iron 2/10), the user sees only `"Based on 10 of 10 logged days"` with no per-nutrient basis.
  2. `B7b.md` Deliverable 6 and Focus item 9 specify neutral `--nutrition-over` for above-target values; `grep -rn "nutrition-over" apps/web/src/features/progress/` returns no matches (Sodium `"Above the upper limit"` renders in plain muted text and daily averages do not compare against targets).
- **Suggested fix:** Show each nutrient's `knownDays/daysLogged` on mobile too (e.g. inline in the row or keeping the column visible), and style above-target / above-upper-limit cues with `--nutrition-over` / `text-nutrition-over-text` (neutral slate, never red).

### 7. [Minor] Formatting and unit-conversion discrepancies against `content.md` §2.1 and F1 pitfalls
- **Location:** `apps/web/src/features/progress/exercise/ExerciseDetail.tsx:181-200, 275-279, 317-336`, `apps/web/src/features/progress/exercise/sessions.ts:34-45`, `apps/web/src/features/progress/overview/BodyCard.tsx:61-65`, `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:258-259`
- **What is wrong:**
  1. **e1RM chart vs table mismatch (`ExerciseDetail.tsx:275-279, 321-335`):** Chart values and summary round e1RM to 1 decimal (`108.3 to 126.4`, omitting the unit) instead of `roundKg` (0.5 kg) / `roundLb` (1 lb) (`content.md` §2.1, F1 pitfall "Charts and controls"). In `.shots/B7b-review/exercise-1440.png`, the PR card and Sessions table show `108.5 kg` and `126.5 kg` right beside the chart summary `"e1RM: 108.3 to 126.4 across 7 sessions."`.
  2. **Inline mile conversion constant (`sessions.ts:41`):** Uses `distance.value * 1609.344` instead of `miToM` from `@castiron/core/units` (F1 pitfall).
  3. **Cardio distance unit & empty PR strip (`ExerciseDetail.tsx:181-199`):** Hardcodes `'km'`/`'m'` regardless of imperial preference (`settings.units.length === 'in'` → `'mi'`), and renders an empty `<dl>` when a `time`/`distanceTime` exercise has 0 sessions.
  4. **Weekly weight rate precision (`BodyCard.tsx:61-65`):** Rounds `weeklyWeightRate` to 1 decimal (`−0.2 kg per week`) instead of 2 decimals per `content.md` §2.1 (`−0.35 kg/wk`, `+0.50 lb/wk`).
  5. **Micronutrient decimals (`NutritionDetail.tsx:259`):** Rounds Iron, Vitamin C and Vitamin D to integers when `>= 10` (`14.5 mg → 15 mg`, `15.2 mcg → 15 mcg` in browser probe), whereas `content.md` §2.1 specifies 1 decimal for Iron, Vitamin C and Vitamin D.
- **Suggested fix:** Use `roundKg`/`roundLb` for e1RM chart series and include units in `chartSummary`; use `miToM` from `@castiron/core/units`; respect imperial distance units and show a `—` / empty card for unlogged timed exercises; format `weeklyWeightRate` to 2 decimals; format Iron/Vit C/Vit D to 1 decimal.

### 8. [Minor] Missing spec-required tests: `5/5` score of `50 → "Beginner"` (and band boundaries) and `strengthHistory` catalog-load recomputation
- **Location:** `apps/web/src/features/progress/strength/strengthHistory.test.ts`, `apps/web/src/features/progress/derived.test.ts`
- **What is wrong:** `B7b.md` Tests require (a) a unit test asserting a `5/5` score of `50` shows `"Beginner"` (Focus item 2 also checks `199/200`, `299/300`, `399/400`, `499/500`), and (b) an integration test verifying `strengthHistory` computes 0 scored groups before the catalog loads and recomputes via `getDerived` after the fixture catalog loads with no set write (`weeklyVolumeCompute.test.ts:136` tests this for `weeklyVolume`, but neither `strengthHistory.test.ts` nor `derived.test.ts` tests it for `strengthHistory`). `strengthView.ts` has no unit test file.
- **Suggested fix:** Add `strengthView.test.ts` covering `scoreSummary` (`50 → "50 · Beginner"`, band edges `199/200..499/500`), `levelBands()`, and `buildStrengthChart`, and add a catalog-load recomputation test for `getStrengthHistory()` in `derived.test.ts` or `strengthHistory.test.ts`.

### 9. [Nit] Single-column desktop layouts vs `screens/progress.md` and minor visual rough edges
- **Location:** `apps/web/src/features/progress/strength/StrengthDetail.tsx:81, 361`, `apps/web/src/features/progress/exercise/ExerciseDetail.tsx:99`, `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:59`, `apps/web/src/features/progress/overview/BodyCard.tsx:118-132`, `apps/web/src/features/progress/volume/VolumeDetail.tsx:188`
- **What is wrong:** `screens/progress.md` Routes 2, 3 and 5 call for desktop 2-column / split layouts; all three render single-column on `1440×900` (not noted in `docs/notes/B7b.md`). On `390×844` (`.shots/B7b-review/strength-390.png`), `StrengthDetail`'s `"How the score works"` heading truncates to `"How the score ..."` beside the `Heuristic estimates` badge (because `ui/Card` applies `truncate`). On `/progress`, `BodyCard` prints `"Trend 83.0 kg, −0.3 kg per week"` twice back-to-back (lead text + nested `ChartContainer` summary). `VolumeDetail.tsx:188` prints `"Target band: 6–20 hard sets"` even in Freshness mode.

### 10. [Nit] Midnight `useToday()`, compound index on `sets`, `BodyCard` >90-day empty state, and `dateFromDay` usage
- **Location:** `apps/web/src/features/progress/chrome.tsx:79-82`, `apps/web/src/features/progress/exercise/useExerciseSessions.ts:14`, `apps/web/src/features/progress/overview/BodyCard.tsx:40, 57, 70`, `apps/web/src/features/progress/exercise/ExerciseDetail.tsx:124, 316, 413`, `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:105`, `apps/web/src/features/progress/volume/volumeView.ts:99`, `apps/web/src/features/progress/pages/ExercisePage.tsx:50`, `apps/web/src/features/progress/strength/StrengthDetail.tsx:247`
- **What is wrong:**
  - `useToday()` captures `todayDay()` once on mount and does not roll over if a tab stays open past local midnight (unlike B7c's `useToday.ts`).
  - `useExerciseSessions` queries `exerciseId` instead of `[exerciseId+completedAt]` (B7b Deliverable 4); functionally equivalent but reads uncompleted sets before filtering in JS.
  - `BodyCard` derives `latest` from `points.filter(p => p.day >= from)` (90 days), so a user whose latest weigh-in is > 90 days old sees the empty state despite having `trend.latest`.
  - `ExerciseDetail.tsx:316, 413`, `NutritionDetail.tsx:105`, and `volumeView.ts:99` construct `new Date(\`${day}T00:00:00\`)` instead of calling `dateFromDay(day)` (local noon, DST-safe).
  - `ExerciseDetail.tsx:124` shows the RTS/Epley footnote on timed/cardio exercises; `ExercisePage.tsx:50` keeps `<h1>Progress</h1>` when a valid-format exercise id is missing/tombstoned; `StrengthDetail.tsx:247` computes `500 / polynomial` instead of calling core's exported `dotsScore(1, latest.bodyweightKg, sex)`.

### 11. [Nit] `docs/notes/B7b.md` omits the `_feature-common.md` story → test table and `ui/` candidate list
- **Location:** `docs/notes/B7b.md`
- **What is wrong:** `_feature-common.md` asks for a story → test table, `ui/` candidates (e.g. `DataTable`), and `.shots/B7b/` screenshot list; none are included in `docs/notes/B7b.md`.

---

## Views on author's spec-vs-code differences, bundle & deliverable 2

- **No `validateSearch` on progress routes (pages call `validate*Search(useSearch({ strict: false }))`):** **Acceptable variant (not a finding).** Every page parses `useSearch({ strict: false })` directly through its plain, non-Zod `search.ts` validator, never casts raw search objects, returns every owned key (`undefined` when invalid), accepts typed numbers/booleans, caps strings at 200 chars, and never throws. While `_feature-common.md` §5 literally specifies `validateSearch` on the route (and leaving it off leaves `router.state.location.search` unvalidated for any future child route or external reader), keeping `search.ts` out of the initial route is a reasonable trade-off at 2.79 KB bundle headroom. Once `BND-preload` restores ~5 KB, moving the ~0.25 KB parsers onto `validateSearch` in polish will make progress uniform with the other features.
- **Chart series styled by index (`--chart-1..6`) vs `--chart-6` / `--macro-*`:** **Acceptable U1 limitation (not a finding).** `ui/ChartContainer.tsx:130-131` selects styles solely by array index and offers no token override prop, and B7b cannot edit `ui/`. (Note that this affects `Macro Split Over Time`'s `--macro-*` tokens as well as `BodyCard`'s `--chart-6`; worth a `ui/` follow-up.)
- **Reset button accessible name `"Reset to 100%: <muscle>"`:** **Good / acceptable.** Meets WCAG 2.5.3 (Label in Name) while disambiguating all 17 rows for assistive technology.
- **15 s ceiling (60 s timeout) on the 50k-set `strengthHistory` timing guard:** **Acceptable.** Unloaded runtime measured **1.91 s** (`1908 ms`) on this loaded server (~28 load) using a real single-pass sliding window (`strengthHistory.ts:191-214`).
- **Bundle (`197.21 KB gzip`, `+3.33 KB` over integration `f5a09b7`'s `193.88 KB`, vs `+3.15 KB` approved on pre-merge base):** **Acceptable (not a finding).** Under the 200 KB cap (2.79 KB headroom), zero Zod or `schema/tables` or lazy Progress/TDEE modules in the initial route (`grep` over `apps/web/dist/assets/index-*.js` and `targets-*.js` clean). The `useTdee` swap (`94e6717`) added only `+0.03 KB` (`197.18 → 197.21 KB`, one binding in `targets-B-WqATnH.js`), and the extra `+0.15 KB` vs `+3.15 KB` is Vite `__vite__mapDeps` preload-list growth across `hosts-H73vO8id.js` (2,668 B raw mapDeps), `commands-DKkn-5Cg.js` (4,034 B), and `targets-B-WqATnH.js` (2,988 B) from the newly merged integration chunks, which `BND-preload` trims.
- **Deliverable 2 (`94e6717`, `a10ef65`):** Cleanly deletes `adaptiveExpenditure.ts`, its test, and `useAdaptiveExpenditure.ts` (zero leftover imports across `apps/` and `e2e/`), switches to `useTdee(today)` from `@/features/targets`, registers no `'tdee'` derived key in progress, preserves `CardBoundary` + `DerivedGate`, omits the card in Numbers-light without invoking `useTdee`, checks under-18 before `tdee === null`, shows the pregnancy/lactation formula note, and links to `/targets` on incomplete profile. Every claim in the new `"Integration merge and useTdee swap"` section of `docs/notes/B7b.md` matches the code and re-run results, except for the warm-up Day 10–13 bug (Issue #2).
- **Merge `6057fab`:** `git show --remerge-diff 6057fab` confirmed zero merge conflicts; all integration code survived untouched.
- **Left for polish (not findings):** training exports for `exerciseToInfo` and `buildTrendWeightLookup`, PR date in training stats, re-homing `training/hosts.tsx` lazy wrappers.

---

## Checked and fine

- **Scope & core read-only:** `git diff 656ece0...a10ef65 -- packages/core` is empty; only `features/progress/**`, `ExerciseHistoryPanel.tsx` (+24 lines additive link), `e2e/progress-*.spec.ts`, `e2e/fixtures/progress/**`, `vitest.config.ts` (+1 line), and `docs/notes/B7b.md` changed. `ExerciseDetailPage.tsx` is untouched.
- **Derived caches:** `strengthHistory` (7 `inputTables`) and `weeklyVolume` (5 `inputTables`) match `B7b.md` Deliverable 2 verbatim; both `*_CALC_VERSION` constants are exported; `toScoredSets` is reused from `@/features/training` with one shared `strictTrendLookup` so mid-week weigh-ins agree between per-set and per-week bodyweight; 180-day window (`weekEnd - 180 < day <= weekEnd`), future-set exclusion, `excludeFromTrend` exclusion, and Monday/Sunday `weekStart` all verified.
- **Strength Score levels & gaps:** `< 5/5` reads `<score> · Building · <n>/5 groups` with no level; `5/5` maps core `strengthLevel` keys (`beginner..elite`) with zero `"Starter"` or invented labels; missing weigh-in links to `/body`; missing/neither `equationSex` links to `/targets`; 0 lifts lists all 7 anchors.
- **Volume buckets & freshness:** Secondary muscles count `0.5`, warm-ups and RIR > 4 count `0`; contiguous half-open buckets (`0`, `0 < x ≤ 5.5`, `5.5 < x ≤ 10`, `10 < x ≤ 20`, `> 20`) map cleanly to `MuscleMap`'s `heatTier` (`--muscle-0..4`); above 20 uses neutral `"More volume, diminishing returns"`, never red; unaligned `?week=` snaps to containing week and future weeks clamp to current week; freshness computes at read time (decays at 24/48/72 h with no DB write), Reset validates `MUSCLE_SLUG_RE`, caps at 64 keys evicting unknown keys before `MUSCLES` then oldest timestamp, announces `"Reset <muscle> to 100% fresh"`, restores exact previous map on Undo, and K15 is documented. Reset button measured 140 × 44 px.
- **Numbers-light (WB-2) & WB-1:** Verified across `/progress`, `/progress/strength`, `/progress/nutrition`, `/progress/volume`, `/progress/exercise/$id`, and `TodayCard` — all `kcal`/`kJ` and body-weight figures omitted, Body card hidden, DOTS shows `"Normalised by your body weight"`, Adaptive Expenditure omitted (and `useTdee` never called), zero weight projections or WB-1 forbidden copy.
- **Error isolation, offline, two tabs, accessibility, lazy retry:** Per-card `CardBoundary` + `DerivedGate` isolate failures with Retry + `/diagnostics` (`OverviewPage.test.tsx`); `lazyPage` and `TodayCardEntry` swap in fresh `lazy()` on failure (`lazyPages.test.tsx`, `TodayCard.test.tsx`); Today card registered as `progress-summary` (`order: 50`); 12-week calendar has summary + data table; all 5 routes work offline, live-update across two tabs, pass axe at 390/1440/320 px with zero horizontal scroll, and respect keyboard sub-navigation and `de-DE` locale separators.
- **F1 pitfalls checked:** heading order (clean), lazy chunks (clean), side effects after write (clean), validate before storing (clean), every async state ends (clean), Numbers-light (clean), K33 busy buttons (no `isPending` used), E2E conventions & zero console-guard allowances (clean). Findings filed for unserialized concurrent writes (#5), inline conversion constant & formatting (#7), and chart/table alignment (#7).

## Unverified
- Real-iPhone Safari / Home Screen PWA behaviour (VoiceOver, Dynamic Type, safe-area standalone chrome).


---

## Re-review 1

VERDICT: FIX NEEDED

- **Reviewed HEAD:** `ce40876` (`Kav1n/b7b-review` merged cleanly with `Kav1n/b7b-progress` fix round 1 at `b81e35b`: commits `db32a31`, `063251a`, `c0a3c07`, `89b8937`, `b81e35b`, 32 files changed vs `a10ef65`).
- **Open counts:** 0 blocker, 0 major, **2 minor** (#5 reopened, #12 new), **1 nit** (#13 new, copy only).
- **Integration mergeability:** `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` exited `0` (zero conflicts).
- **Bundle:** **197.22 KB gzip** (565.00 KB raw; 2.78 KB headroom under 200 KB; `+0.01 KB` vs `197.21 KB`, well within the `197.51 KB` cap).

### Checks run (re-review 1, port `E2E_PORT=4958`)

| Check | Result |
|---|---|
| `npx prettier --check` on all 32 files changed in `a10ef65..b81e35b` | PASS |
| `npm run lint:changed` (72 files) | PASS |
| `npm run typecheck` (all workspaces + root + `e2e`) | PASS |
| `npx vitest run apps/web/src/features/progress` | **FAIL (flaky — Issue #12):** 20/21 files passed, 181/183 tests passed; 2 failures in `StrengthDetail.test.tsx:117` and `:131` under parallel load (`StrengthDetail.test.tsx` passed 10/10 when run alone) |
| `npm run build && npm run check:bundle` | PASS — **197.22 KB gzip** (`+0.01 KB` vs `197.21 KB`) |
| `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` | PASS (exit 0, clean) |
| `grep -rn "T00:00:00" apps/web/src/features/progress/` & `grep -rn "1609\.344" apps/web/src/features/progress/` | PASS (0 matches) |
| E2E `desktop-chromium` (one spec per run, production build): `progress-volume` (5), `progress-nutrition` (13), `progress-strength` (7), `progress-exercise` (5) | PASS (30/30) |
| E2E `iphone-webkit` (`nice -n 10 --workers=1`, production build): `progress-volume` (5), `progress-nutrition` (13) | PASS (18/18) |
| Independent browser probes + screenshots (`.shots/B7b-review/rereview-{overview,strength,exercise,volume,nutrition}-{390,1024,1440}.png`) | Verified fixes #1–#4, #6–#10; reproduced older-toast Undo overwrite on #5; verified 0 horizontal overflow at 390/1024/1440 px |

### Status of Issues 1–11

| # | Prior severity | Status | Verification & evidence |
|---|---|---|---|
| 1 | Major | **FIXED** | `averageWaterMl()` (`trendData.ts:52-56`) averages only days with `waterMl > 0` and returns `null` (`"Not recorded"`) when none; `NutritionDetail.tsx:223` formats with `formatVolume(water, settings.units.volume, locale)`. Browser probe confirmed `Water 2,000 ml` for 2 water days (`1500` + `2500 ml`) out of 10 logged days; `progress-nutrition.spec.ts` covers both `ml` and `fl oz`. |
| 2 | Major | **FIXED** | `COPY.nutrition.expenditureWarmup(completeDays, weighIns, daysNeeded)` (`copy.ts:300-313`, wired at `NutritionDetail.tsx:419`) uses `daysNeeded` whenever it is the longer wait or both other counts are `0`, handles singular/plural, and never promises earlier than core `adaptiveTdee`. Browser probe on Day 10 of daily complete logging rendered `"Keep logging for 4 more days to unlock adaptive expenditure"`. |
| 3 | Major | **FIXED** | `VolumeDetail.tsx` uses U1 `SplitPane` (`variant="main-inspector"`, stacked map-first at 390 px), wires `MuscleMap`'s `onSelectMuscle` (keeping the SVG wrapper `aria-hidden="true"` and non-focusable so keyboard users stay in the 17-row grid), and drives `activeMuscle` from hover, keyboard focus, and selection. Browser probes confirmed: (a) real `ArrowDown` into `Chest` sets `g[data-muscle="chest"] path` stroke to `var(--focus-ring)` and moving to `Forearms` clears it to `var(--muscle-stroke)`; (b) clicking a `Chest` SVG `<path>` sets `aria-selected="true"`, bold `fontWeight: 600`, and a `4px` inset left bar (`rgb(124, 183, 255) 4px 0px 0px 0px inset`), and a second click clears selection (`aria-selected="false"`); (c) non-selectable `DataTable` callers (`StrengthDetail` Weekly history, `NutritionDetail` Micronutrient averages) render `0` `aria-selected` rows. |
| 4 | Major | **FIXED** | `gapWeekLabel()` (`strengthView.ts:54-64`) separates `noWeighIn` (`"No weigh-in yet"`), `noSex` (`"Set male or female in Targets"`), and `unavailable`. Tested for both `equationSex: undefined` and `'neither'` in `StrengthDetail.test.tsx` (note flaky table query filed as Issue #12; minor copy nit filed as Issue #13). |
| 5 | Minor | **PARTLY FIXED** | Serialization in `freshnessReset.ts:44-49` (`serialized()`, `chain = run.catch(() => undefined)`) prevents overlapping read-modify-write races and does not jam after a failed write, and Undo now uses a `'undo'` toast visible immediately on iPhone (`390×844`). **However**, toasts stack on desktop (and queue on iPhone), and clicking `Undo` on an older toast calls `restoreResets(previous)`, which overwrites the entire `freshnessResets` map and silently wipes out a later reset of another muscle (see Open Issue #5 below). |
| 6 | Minor | **FIXED** | Per-row basis (`micro-basis-${key}`) renders inline under every nutrient name at `390×844` (probe confirmed `"10 of 10 logged days"` for Sodium and `"4 of 10 logged days"` for Iron), the header no longer uses `Math.max`, and `"Above the upper limit"` (`micro-over-${key}`) uses `text-nutrition-over-text` (measured `rgb(188, 197, 207)` on dark row `rgb(31, 35, 40)`, ~8.9:1 contrast, neutral slate, never red). |
| 7 | Minor | **FIXED** | All 5 parts fixed: (1) e1RM chart and summary use `roundKg`/`roundLb` + unit (`ExerciseDetail.tsx:285-289, 334-335`; screenshot `rereview-exercise-1440.png` shows `"e1RM: 108.5 kg to 126.5 kg across 7 sessions."` matching `126.5 kg` PR/table); (2) `miToM` from `@castiron/core/units` in `sessions.ts:44`; (3) latest session's `distanceUnit` + 0-session timed empty state (`ExerciseDetail.tsx:173-188`); (4) 2-decimal `weeklyWeightRate` (`BodyCard.tsx:62-68`; `rereview-overview-1440.png` shows `"Trend 83.8 kg, −0.15 kg per week"`); (5) 1-decimal Iron/Vitamin C/Vitamin D (`NutritionDetail.tsx:263, 276-281`; probe showed `14.5 mg` Iron, `15.2 mcg` Vitamin D). |
| 8 | Minor | **FIXED** | `strengthView.test.ts` tests `50 → "50 · Beginner"`, band boundaries `199/200..499/500`, `levelBands()`, and `buildStrengthChart()`; `derived.test.ts:61-77` verifies `getStrengthHistory()` scores `0` groups before catalog load and recomputes after `bumpTableVersions(['catalogExercises'])` with no set write. |
| 9 | Nit | **FIXED** | Two-column desktop layout at `1024` and `1440` (single column at `390`, DOM order preserved) across Strength, Exercise, Nutrition, and Volume; `BodyCard` shows the trend line once; `"Target band"` only renders in Sets mode. Visual check at `1024×768`: `ExerciseDetail`'s Sessions table wraps dates/units cleanly to two lines with zero horizontal overflow (compact, readable, acceptable). (`StrengthDetail` card title truncation at `1024` comes from `ui/Card`'s `truncate`, already on the polish list.) |
| 10 | Nit | **FIXED** | `[exerciseId+completedAt]` index in `useExerciseSessions.ts:15-20`, `latest = trend.points.at(-1)` in `BodyCard.tsx:58`, `dateFromDay` everywhere (zero `T00:00:00` hits), RTS/Epley footnote gated on e1RM, not-found `<h1>Exercise not found</h1>` in `ExercisePage.tsx:51-54`, `dotsScore(1, ...)` in `StrengthDetail.tsx:255`, and `useToday` midnight rollover deferral documented in `docs/notes/B7b.md:115`. |
| 11 | Nit | **FIXED** | `docs/notes/B7b.md` now includes the Fix round 1 summary, Story → test table, `ui/` candidates, `.shots/B7b/` screenshot list, and refreshed `Copy for content.md`. |

---

### Open & new issues

#### 5. [Minor — reopened / PARTLY FIXED] Older Undo toast after a second freshness reset wipes out the later muscle's reset
- **Location:** `apps/web/src/features/progress/volume/VolumeDetail.tsx:317-339`, `apps/web/src/features/progress/volume/freshnessReset.ts:52-70` (with `apps/web/src/ui/Toast.tsx:146, 175, 365-366`)
- **What is wrong:** `resetWithUndo()` pushes an `'undo'` toast without replacing earlier toasts. Because `ToastRegion` stacks up to 3 visible toasts on desktop (`>= 1024 px`) and queues toasts on iPhone (so an earlier toast reappears once a newer one closes), a user who resets muscle A and then muscle B can click `Undo` on muscle A's toast. That invokes `restoreResets(previous)`, which overwrites the entire `settings.freshnessResets` map with the snapshot taken before reset A — silently undoing muscle B's reset as well.
- **Evidence:** Browser probe (`1440×900`, `/progress/volume?mode=freshness`) clicked `Reset to 100%: Chest`, then `Reset to 100%: Triceps`, then `Undo` on the older Chest toast:
  - `toastCount`: `2` (`["Reset Chest to 100% fresh\n\nUndo", "Reset Triceps to 100% fresh\n\nUndo"]`).
  - After clicking `Undo` on the Chest toast: Chest reverted to `66% fresh (est.)`, **and** Triceps was wiped from `100% fresh (est.)` back to `83% fresh (est.)`.
- **Suggested fix:** Revert only the single muscle touched by that reset instead of overwriting the whole `freshnessResets` map (e.g., return `{ previousTimestamp, resetAt }` from `resetMuscle()` and add `undoMuscleReset(muscle, previousTimestamp, resetAt)` inside `serialized()` that restores/deletes only `current.freshnessResets[muscle]` when its value still matches `resetAt`, leaving other muscles' resets intact). Add a unit test in `freshnessReset.test.ts` covering reset A → reset B → undo A keeps B at 100%.

#### 12. [Minor — new] Flaky synchronous `getAllByRole('row')` queries in `StrengthDetail.test.tsx` fail under parallel Vitest load
- **Location:** `apps/web/src/features/progress/strength/StrengthDetail.test.tsx:116-118, 130-133`
- **What is wrong:** Both new gap-week tests await `screen.findByRole('grid', ...)` and then immediately call synchronous `within(table).getAllByRole('row').slice(1)`. React Aria's `<Table>` populates its `row` DOM asynchronously on a subsequent tick — the exact race fixed in `VolumeDetail.test.tsx` in commit `89b8937`. Additionally, line 131 iterates over `slice(1)` without asserting `rows.length > 0`, so an empty body would pass silently once header rows exist.
- **Evidence:** During `npx vitest run apps/web/src/features/progress`, both tests (`StrengthDetail.test.tsx:117` and `:131`) failed with `TestingLibraryElementError: Unable to find an accessible element with the role "row"` on an empty `<table role="grid" />`, whereas running `StrengthDetail.test.tsx` alone passed `10/10`.
- **Suggested fix:** Replace `within(table).getAllByRole('row').slice(1)` with `(await within(table).findAllByRole('row')).slice(1)` in both tests (matching `VolumeDetail.test.tsx`), and assert `expect(rows.length).toBeGreaterThan(0)` at line 131.

#### 13. [Nit — new, copy only] `COPY.strength.gapWeekNoSex` omits `"curve"`
- **Location:** `apps/web/src/features/progress/copy.ts:112`
- **What is wrong:** The Strength Score card carefully frames this as choosing a DOTS curve (`"Strength Score needs a male or female curve ... Set the one you want to use in Targets"`), whereas `gapWeekNoSex` in the weekly history table says `"Set male or female in Targets"`. For someone who chose `'neither'`, omitting `"curve"` can read as asking them to change their sex rather than pick a scoring curve.
- **Suggested fix:** Change `gapWeekNoSex` to `"Pick a male or female curve in Targets"` (or `"Needs a male or female curve"`).


---

## Re-review 2

VERDICT: PASS

- **Reviewed HEAD:** `cb6b245` (`Kav1n/b7b-review` merged cleanly with `Kav1n/b7b-progress` fix round 2 at `01cf458`: commits `8d59456`, `01cf458`, 10 files changed vs `b81e35b`).
- **Open counts:** 0 blocker, 0 major, 0 minor, 0 nit.
- **Integration mergeability:** `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` exited `0` (zero conflicts against integration including B6b-1).
- **Bundle:** **197.22 KB gzip** (565.00 KB raw; 2.78 KB headroom under 200 KB; `+0.00 KB` vs `197.22 KB`, within the `197.27 KB` cap).

### Checks run (re-review 2, port `E2E_PORT=4958`)

| Check | Result |
|---|---|
| `npx prettier --check` on all 10 files changed in `b81e35b..01cf458` | PASS |
| `npm run lint:changed` (72 files) | PASS |
| `npm run typecheck` (all workspaces + root + `e2e`) | PASS |
| `npx vitest run apps/web/src/features/progress` (default 2 workers) | PASS (21/21 files, 186/186 tests, 15.01 s; `jsdom was created 21 times`) |
| `npm run build && npm run check:bundle` | PASS — **197.22 KB gzip** (`+0.00 KB`, cap `197.27 KB`) |
| `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` | PASS (exit 0, clean) |
| E2E `desktop-chromium` (one spec per run, production build): `progress-volume` (5), `progress-strength` (7) | PASS (12/12) |
| E2E `iphone-webkit` (`nice -n 10 --workers=1`, production build): `progress-volume` (5) | PASS (5/5) |
| Independent browser probe (`1440×900`, `/progress/volume?mode=freshness`) | PASS — verified older-toast Undo preserves other muscle's reset, double-reset older Undo is a silent no-op and dismisses toast, and B-then-A Undo restores both |

### Status of Issues 5, 12 and 13

| # | Prior severity | Status | Verification & evidence |
|---|---|---|---|
| 5 | Minor | **FIXED** | `freshnessReset.ts:35-40, 54-86` replaces `restoreResets` with `undoMuscleReset(muscle, outcome)` inside the existing `serialized()` chain (`chain = run.catch(() => undefined)` so a failed write still cannot jam later resets). `resetMuscle` returns `{ previousAt, resetAt }`; `undoMuscleReset` reads fresh `getSettings()`, returns `false` with no DB write if `current.freshnessResets[muscle] !== outcome.resetAt`, and otherwise restores or deletes only `muscle`'s key. `VolumeDetail.tsx:317-339` pushes `"Restored your previous freshness"` only when `changed === true` and keeps toast copy and iPhone behaviour intact. Browser probe at `1440×900` confirmed: (a) reset Chest → reset Triceps → Undo older Chest toast reverted Chest to `67% fresh (est.)` while keeping Triceps at `100% fresh (est.)`; (b) reset Shoulders twice → Undo older Shoulders toast kept Shoulders at `100% fresh (est.)`, dismissed the older toast immediately (`ui/Toast.tsx:326`), and pushed `0` `"Restored"` toasts; (c) reset Chest → reset Triceps → Undo Triceps → Undo Chest reverted both (`67%` and `83%`). `freshnessReset.test.ts:64-97` covers all three cases plus queued reset behind Undo (all would fail on `b81e35b`). |
| 12 | Minor | **FIXED** | `StrengthDetail.test.tsx:117-118, 131-132` awaits `(await within(table).findAllByRole('row')).slice(1)` and asserts `expect(rows.length).toBeGreaterThan(0)` before iterating. Audited every `ByRole('row')` call across `apps/web/src/features/progress/`: zero unawaited synchronous React Aria table row reads remain (`StrengthDetail`, `NutritionDetail`, `VolumeDetail`, `ExerciseDetail`, and `OverviewPage` tests all use `findByRole`/`findAllByRole` or `waitFor`). `npx vitest run apps/web/src/features/progress` passed `21/21` files (`186/186` tests) under default 2 workers. |
| 13 | Nit | **FIXED** | `copy.ts:112` updated `COPY.strength.gapWeekNoSex` to `'Pick a male or female curve in Targets'`; `strengthView.test.ts:71` and `StrengthDetail.test.tsx:120` pin `COPY.strength.gapWeekNoSex`; `docs/notes/B7b.md` matches across lines 108, 159, and 310 (`Copy for content.md`). |

### Verification of extra test changes (12b) and new-issue check (14)

- **12b (`NutritionDetail.test.tsx` range wait & `VolumeDetail.test.tsx` `scrollIntoView` stub):**
  - `NutritionDetail.test.tsx:163-180` waits on `screen.getByTestId('nutrition-days-logged')` with `waitFor(..., { timeout: 5000 })`. `data-testid="nutrition-days-logged"` exists in product markup at `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:151`; this scopes the text check to the exact header element and weakens no assertion.
  - `VolumeDetail.test.tsx:195-198` sets `Element.prototype.scrollIntoView = vi.fn()` in `beforeAll` inside the final `describe('map and table')` block. Neither root `vitest.config.ts` nor `apps/web/vitest.config.ts` disables isolation (default `isolate: true`, confirmed by Vitest reporting `jsdom was created 21 times` across 21 files), so the stub cannot leak into other test files. It does not hide a missing call in product code: `VolumeDetail.tsx:113` calls `row?.scrollIntoView({ block: 'nearest' })` on map click (standard in real browsers, absent in jsdom).
- **14 (New issues check):** None. `resetWithUndo` holds no stale state closure (`undoMuscleReset` reads `getSettings()` fresh inside `serialized()`), `ui/Toast.tsx:325-327` dismisses the toast on press before running `onAction` so a no-op Undo cannot stay actionable, no-op Undo skips `put('settings', ...)`, and all new branches are covered by unit tests.
