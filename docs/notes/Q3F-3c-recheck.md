# Q3F-3c Re-check (`2bbb516`)

- **Branch reviewed:** `origin/Kav1n/q3f-3c-progress` at `2bbb5168ebb72a096468d6974155bf191114d9b1` (6 commits on `78a4e2da4c209789ce5380f2df606de0a282e27e`)
- **Review branch:** `Kav1n/q3f-3c-recheck` (worktree `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs-review`, port `4961`)
- **Verdict:** **PASS WITH NITS**
- **Counts:** `0 blocking`, `0 major`, `2 minor`, `3 nit`

---

## 1. Scope & Hygiene

`git diff --stat 78a4e2da4c209789ce5380f2df606de0a282e27e 2bbb5168ebb72a096468d6974155bf191114d9b1` lists the exact 12 files of the fix round (`448 insertions(+), 77 deletions(-)`):
- `apps/web/src/features/progress/chrome.tsx`
- `apps/web/src/features/progress/copy.ts`
- `apps/web/src/features/progress/nutrition/NutritionDetail.tsx` & `NutritionDetail.test.tsx`
- `apps/web/src/features/progress/overview/CalendarCard.tsx` & `OverviewPage.test.tsx`
- `apps/web/src/features/progress/strength/strengthView.ts` & `strengthView.test.ts`
- `e2e/progress-exercise.spec.ts`, `e2e/progress-nutrition.spec.ts`, `e2e/progress-overview.spec.ts`
- `docs/notes/Q3F-3c.md`

`apps/web/src/ui/ChartContainer.tsx`, `VolumeDetail`, and the muscle-map files are unchanged. Prettier passes on all 11 changed code/test files, zero added lines exceed 120 characters, `typecheck` passes, `LINT_BASE=78a4e2da... npm run lint:changed` passes, `check:bundle` passes at **185.63 KB gzip** (`14.37 KB` headroom, matching the note), Vitest passes (`25 files, 209/209 tests`), and all 7 targeted E2E specs pass.

---

## 2. Findings

### r1 — Overview `NutritionCard` still includes an unfinished today, disagreeing with `/progress/nutrition`
- **Location:** `apps/web/src/features/progress/overview/NutritionCard.tsx:28` (and `apps/web/src/features/progress/copy.ts:366-369`)
- **Severity:** `minor`
- **Why it matters:** `NutritionDetail.tsx:110-123` now excludes an unfinished today from every nutrition figure (days logged, averages, charts, water, micronutrients, and `MIN_LOGGED_DAYS`), but `NutritionCard.tsx:28` still calls `computeTrend(today, trendDays(days, targets ?? []), 7)` on all days including an unfinished today. For the exact same data:
  - Seeded Q3 profile (`overview__loaded-light__390.png` vs `nutrition__unfinished-today-light__390.png`): Overview reads `"7 of 7 days logged · protein 151 g per day"`, while tapping **See details** opens `/progress/nutrition` showing `"29 of 29 days logged"` (or `"6 of 6 days logged"` on `7D`) and `161 g` protein.
  - 6 full days (`120 g` protein) + 1 unfinished light today (`30 g` protein): Overview reads `"7 of 7 days logged · protein 107 g per day"`, while `/progress/nutrition?range=7` reads `"6 of 6 days logged"` and `120 g` protein.
  - 2 finished days + 1 unfinished today: Overview reads `"3 of 7 days logged · protein 90 g per day"`, while tapping **See details** opens the empty state (`"Not enough food logged yet — Log at least 3 days of food to see nutrition trends"`).
- **Suggested fix:** Extract the unfinished-today exclusion helper (e.g., `excludeUnfinishedToday(days, today, range)`) into `apps/web/src/features/progress/nutrition/trendData.ts` and call it in both `NutritionDetail.tsx` and `NutritionCard.tsx`, passing the effective window count into `COPY.overview.nutritionLine` (or clarifying `"of 6 completed days"` when today is excluded) so the card and detail page always agree.

### r2 — Keyboard `Tab` focus on off-edge `SectionNav` tabs clips the focused link and right focus ring
- **Location:** `apps/web/src/features/progress/chrome.tsx:134-160`
- **Severity:** `minor`
- **Why it matters:** `SectionNav` only scrolls `[aria-current="page"]` into view via `useLayoutEffect`/`ResizeObserver`, and the `<ul>` uses `snap-x` with `snap-start` items. When a keyboard user tabs through all 5 links at `390 px`, native focus-scroll on partially visible items does not advance past the prior snap point, clipping the right edge and 2 px focus ring:
  - At `390 px`, `100%` text: focusing `Volume & Freshness` leaves `rightGap = -6 px` (Chromium) / `-3.2 px` (WebKit).
  - At `390 px`, `200%` text: focusing `Strength Score` leaves `rightGap = -88 px` (Chromium) / `-86.5 px` (WebKit), and on Chromium focusing `Nutrition` leaves `rightGap = -144 px`.
- **Suggested fix:** Add an `onFocus` handler on the `<ul>` (or each nav link) that runs the same `reveal` bounds check for the focused link so its full box plus 2 px focus ring sits inside the scroll container whenever it receives focus.

### r3 — `"Volume & Freshness"` tab pill is 42 px wider than the `320 px` row at `200%` text
- **Location:** `apps/web/src/features/progress/copy.ts:67`, `apps/web/src/features/progress/chrome.tsx:94,136-148`
- **Severity:** `nit`
- **Why it matters:** At `320 px` with `200%` text, the `<ul>` viewport is `264 px` wide while `"Volume & Freshness"` is `302 px` wide (`301.9 px` WebKit, `302 px` Chromium). Aligning to its start is much better than clipping `'V'` (`"/olume & Freshness"`), and the full `<h1>` sits directly above it, but the trailing `"s"` and right padding (`42 px`) still run under the right edge.
- **Suggested fix:** Prefer a shorter tab label (e.g., `"Volume"` in the sub-nav pill, keeping `"Volume & Freshness"` as the page `<h1>`) rather than wrapping inside a horizontal `snap-x` strip, because wrapping would double the height of the sticky header on a `320 px` screen at `200%` text.

### r4 — `"11 of 29 days logged"` sits far above the leave-out note, and day-one / 2+1 empty state omits completion hint
- **Location:** `apps/web/src/features/progress/nutrition/NutritionDetail.tsx:118,130-142,167-169,219-223`, `apps/web/src/features/progress/copy.ts:264-268,292-293`
- **Severity:** `nit`
- **Why it matters:** On `30D` with an unfinished today, the header summary reads `"11 of 29 days logged"` (on `7D`, `"6 of 6 days logged"`), while the explanation (`"The charts and averages leave out today until you mark its diary complete."`) appears below both charts (~700 px lower on a `390 px` phone). Separately, a day-one user (only today logged, unfinished) or a 2+1 user sees only `"Not enough food logged yet — Log at least 3 days of food to see nutrition trends"` with no mention that today will count once marked complete.
- **Suggested fix:** Move `nutrition-today-left-out` directly under `nutrition-days-logged` (or append `(today excluded)` to the days-logged line), and when `todayLeftOut` is true inside the `EmptyState` branch (`NutritionDetail.tsx:130-141`), add a short line explaining that today counts once its diary is marked complete.

### r5 — Past-year x-axis labels at `320 px` sit 5 px apart (tracked `ChartContainer` follow-up)
- **Location:** `apps/web/src/ui/ChartContainer.tsx:196` (`space: 80`, unchanged in this fix round)
- **Severity:** `nit`
- **Why it matters:** Measured on `desktop-chromium` at `320 px` (`canvasW = 254 px`) for 12 weekly bench sessions in 2025 (`?range=all`), the three rendered year labels (`"Oct 15, 2025"`, `"Nov 19, 2025"`, `"Dec 24, 2025"`) have **5 px inter-label gaps** (`gaps: [6, 6, 5, 6, 6, 5, 6]`), slightly narrower than the **6 px intra-label spaces** between month, day, and year. The pixels do not touch and the data table below stays complete, so it is a minor visual crowding nit rather than a collision.
- **Suggested fix:** In a `ChartContainer` follow-up, scale `space` slightly when formatted labels include a 4-digit year (e.g., `space: maxLabelLen > 8 ? 96 : 80`) so 320 px drops from 3 to 2 past-year ticks with comfortable spacing.

---

## 3. Soundness Answers (2a–2f)

### 2a. m1 (`apps/web/src/features/progress/chrome.tsx:97-163`)
- **Current tab wholeness across `desktop-chromium` and `iphone-webkit` (`390` and `320 px`, `100%` and `200%` text):**
  - **Overview:** whole in all 4 combinations on both engines (`width: 84` at 100%, `169`/`168.2` at 200%; `clipLeft = 0, clipRight = 0`).
  - **Strength Score:** whole in all 4 combinations on both engines (`104..225` at 100%; at 200% scrolls to `scrollLeft = 177` Chromium / `176` WebKit, `left = 32..273` inside `ul 28..362` at 390 and `28..292` at 320; `clipLeft = 0, clipRight = 0`).
  - **Volume & Freshness:** whole at `390 100%` (`62..215`), `320 100%` (`16..169`), and `390 200%` (`32..334` inside `28..362`). At `320 200%` (`ul` width `264`, link width `302`), starts flush at left (`left = 32`, `clipLeft = 0`) and overflows right by `42 px` (`42.3 px` WebKit) — rated **nit** (`r3`), shorter label preferred over wrapping.
  - **Nutrition:** whole in all 4 combinations on both engines (at `320 200%`, `scrollLeft = 736` Chromium / `734` WebKit, `32..196` inside `28..292`; `clipLeft = 0, clipRight = 0`).
- **Resize `390 → 320 px` without a reload:** verified on both engines (and asserted by `[Q3-3-28]` in `e2e/progress-overview.spec.ts:278-301`); `ResizeObserver` on `list` + `link` fires and keeps the current tab revealed.
- **Manual swipe & ResizeObserver jump check:** on `/progress/nutrition` at `390 px 100%` (`initialScroll = 167` Chromium / `165` WebKit), scrolling manually to `scrollLeft = 0` holds at `0` with no snap-back (`afterScrollLeft0 = 0`), and a height-only viewport resize (`844 → 760`, simulating mobile URL bar collapse) keeps `scrollLeft = 0` (`afterHeightResize = 0`) because `list` and `link` box dimensions do not change. A width resize (`390 → 380`) triggers `ResizeObserver` on Chromium (`afterWidthResize = 177`, bringing the active tab back into view) while on WebKit `afterWidthResize` remained `0` (where `390 → 380` kept the link's measured snap state until narrowed further as in `390 → 320`).
- **Keyboard Tab focus ring:** top/bottom rings are whole (`topGap = 2, bottomGap = 2` at 100%; `>= 4` at 200%, `box-shadow` 2 px ring present), but tabbing to off-edge links clips the right side & right focus ring (`r2`, `minor`).
- **Reduced motion:** `chrome.tsx:119` assigns `list.scrollLeft = start` directly (no smooth scroll), and `getComputedStyle(ul).scrollBehavior` is `'auto'` under `reducedMotion: 'reduce'`; scrolling is instant.

### 2b. m2 (`apps/web/src/features/progress/nutrition/NutritionDetail.tsx:106-256`, `overview/NutritionCard.tsx:20-61`)
- **Unfinished today exclusion on `/progress/nutrition`:** verified via code inspection (`NutritionDetail.tsx:110-124, 161`), unit tests (`NutritionDetail.test.tsx:109-165`), and live Chromium probes — an unfinished today is excluded from the days-logged line, daily averages, both chart summaries, water average, micronutrient basis/table, and `MIN_LOGGED_DAYS`, and marking today complete (`putDayStatus(ago(0), true)`) restores it everywhere.
- **`"11 of 29 days logged"` clarity on `30D` & Day-one empty state:** mathematically exact for the 29 completed days, but the leave-out explanation sits below both charts, and a day-one user (only unfinished today logged) sees `"Not enough food logged yet — Log at least 3 days of food to see nutrition trends"` without learning that today will count once marked complete — rated **nit** (`r4`).
- **Overview `NutritionCard` disagreement:** confirmed live — `NutritionCard.tsx:28` still counts an unfinished today, causing different day counts, different protein averages, and (at 2+1 days) a direct `"See details"` link into an empty state — rated **minor** (`r1`).

### 2c. m3 (`apps/web/src/features/progress/strength/strengthView.ts:121-143`)
- Both `buildStrengthChart` (`:128`) and `weekEndLabel` (`:141-143`) delegate to `shortDayLabel(day, today, locale)`, so chart labels and weekly history rows match across a year end (`"Dec 28, 2025"`, `"Jan 4"`) and for a wholly past year (`"Nov 30, 2025"`, `"Dec 7, 2025"`). Verified by `strengthView.test.ts` (13/13 pass).

### 2d. m4 (`e2e/progress-exercise.spec.ts:105-238`)
- `expectLabelsApart` (`:105-151`) cleanly factors out the canvas ink-run check and the new `[Q3-3-12]` test (`:189-238`) seeds 12 weekly bench sessions ending Dec 31 of last year at `390 px`, proving `space: 80` is exercised (verified in Step 3 break-and-revert: fails with `runs: [97, 201]` when `space: 80` is removed).
- At `320 px`, measured inter-label gaps are `5 px` vs `6 px` intra-label spaces — rated **nit** (`r5`), appropriate as a `ChartContainer` follow-up.

### 2e. n5 (`apps/web/src/features/progress/overview/CalendarCard.tsx:268-281`, `useRecentPrs.ts:43-57`)
- `useRecentPrs.ts:56` sets `failed: state.status === 'error' && events === undefined`. `CalendarCard.tsx:242,273-281` renders `RecentPrsSkeleton` while `catalog.status === 'loading'` or `prs === undefined` (normal/slow load), `"No personal records yet"` when `prs.length === 0`, and `"Your recent records could not be loaded."` (`data-testid="recent-prs-error"`) **only** when `failed === true`. Verified by `OverviewPage.test.tsx` (17/17 pass).
- Contrast of `MUTED_CLASS` (`text-fg-muted` = `--text-secondary`) on Card (`--surface-raised`):
  - Light: `#4a5360` on `#ffffff` = **7.79:1** (`7.13:1` on canvas `#f3f5f8`)
  - Dark: `#a5b0be` on `#171b22` = **7.85:1** (`8.60:1` on canvas `#0e1116`)
  - Both exceed 4.5:1 AA (and 7:1 AAA).

### 2f. n6 & n7 copy (`docs/notes/Q3F-3c.md:250-251,399-403`, `copy.ts:291-293`, `NutritionDetail.tsx:221`)
- **n6:** Both picture descriptions in `docs/notes/Q3F-3c.md` accurately correct the earlier claims (`body__loaded-dark__390.after.png` matches its before image because `space: 80` acts at 320 px there; `progress-nutrition__loaded-dark__390.after.png` predated the `ResizeObserver` commit).
- **n7 copy:** `COPY.nutrition.todayLeftOut(numbersLight)` renders `"The charts and averages leave out today until you mark its diary complete."` when two charts show and `"The chart and averages leave out today until you mark its diary complete."` in Numbers-light when only the macro chart shows; covered by `NutritionDetail.test.tsx:147-156`.

---

## 4. Break-and-Revert Tallies (Step 3)

All three break-and-revert checks ran once each, restoring the working tree to `2bbb516` with `git diff` = `0` bytes afterwards and rebuilding cleanly:

1. **m1 (`chrome.tsx` reverted to `78a4e2da`, rebuilt):**
   - Break (`iphone-webkit`, loadavg `42.40`): **FAIL** (`14.2s`) at `e2e/progress-overview.spec.ts:300` — `Strength Score at 390 px, 200% text`: expected `"whole"`, received `"link 204..444 in row 28..362"`.
   - Restore (`git diff` 0 bytes, rebuilt, loadavg `40.47`): **PASS** (`11.2s`, `1 passed`).
2. **m2 (`NutritionDetail.tsx` & `copy.ts` reverted to `78a4e2da`):**
   - Break (Vitest `NutritionDetail.test.tsx`, loadavg `43.92`): **FAIL** (`4 failed | 17 passed (21)`, `32.91s`) — the 3 new `[Q3-3-30]` tests plus the leave-out test calling `todayLeftOut(false)` failed.
   - Restore (`git diff` 0 bytes, loadavg `42.29`): **PASS** (`21 passed (21)`, `18.66s`).
3. **m4 (`space: 80` removed from `apps/web/src/ui/ChartContainer.tsx:196`, rebuilt):**
   - Break (`desktop-chromium`, `--grep "\[Q3-3-12\]"`, loadavg `37.16`): **FAIL** (`1 failed | 1 passed`, `16.9s`) — original 5-session test passed; new 12-session past-year test failed at `e2e/progress-exercise.spec.ts:150` with `{"runs":[97,201],"widest":80.671875}` (received `201`, expected `<= 83.671875`).
   - Restore (`git diff` 0 bytes, rebuilt, loadavg `42.14`): **PASS** (`2 passed`, `13.6s`).

---

## 5. Pictures Comparison (Step 6)

- **Author PNGs inspected** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs/.shots/Q3F-3c-fix/`, all 11 PNGs read):
  - `after__nav-strength__200pct-light__390.png` shows `"Strength Score"` whole (`before__` clipped `"Strength S"`).
  - `after__nav-volume__200pct-{light,dark}__320.png` start at `'V'` (`"Volume & Freshnes"`, vs `before__` dark `"/olume & Freshness"`).
  - `after__nutrition-days-and-averages__light__390.png` shows `"9 of 29 days logged"`, `2,200 kcal`, `140 g` protein, and the updated leave-out line (vs `before__` `"10 of 30 days logged"`, `2,060 kcal`, `130 g`).
  - `after__recent-prs-error__light__390.png` shows `"Your recent records could not be loaded."` clearly below the heading.
  - (Minor capture-only note: two author nav crops, `before__nav-volume__200pct-light__320.png` and `after__nav-strength__200pct-dark__390.png`, clipped the `<h1>` title instead of the nav pill.)
- **Independent review captures** (`.shots/Q3F-3c-recheck/`, 11 PNGs captured via the Q3-0 harness settings on `iphone-webkit`, compared against `.shots/Q3F-3c-review/`):
  - `tabs-strength__200pct-{light,dark}__{390,320}.png`: `"Strength Score"` is completely whole at both 390 px and 320 px in light and dark, directly fixing the cut-off `"Strength S"` seen in `.shots/Q3F-3c-review/webkit-tabs-390-text200-strength-light.first.png`.
  - `tabs-volume__200pct-{light,dark}__{390,320}.png`: `"Volume & Freshness"` is whole at 390 px and starts cleanly at `'V'` at 320 px (fixing `"/olume & Freshness"` in `.shots/Q3F-3c-review/webkit-tabs-320-text200-volume-light.first.png`), with the trailing `42 px` under the right edge (`r3`).
  - `nutrition__unfinished-today-light__390.png` vs `overview__loaded-{light,dark}__390.png`: Nutrition shows `"29 of 29 days logged"` and `161 g` protein with the leave-out line, while Overview on the exact same seeded profile shows `"7 of 7 days logged · protein 151 g per day"` (`r1`).

---

## 6. Commands Run

| Command | Load avg (1m) | Result |
|---|---:|---|
| `npm run build` (initial at `2bbb516`) | — | PASS (`1.62s`, SW `75ms`, 326 precache entries) |
| `npx prettier --check <11 changed code/test files>` | — | PASS |
| Added lines > 120 chars check (11 code/test files) | — | PASS (0 lines > 120 chars) |
| `npm run typecheck` | — | PASS (all workspaces + `e2e/tsconfig.json`) |
| `LINT_BASE=78a4e2da4c209789ce5380f2df606de0a282e27e npm run lint:changed` | — | PASS (11 changed files, 0 errors/warnings) |
| `npm run check:bundle` | — | PASS (`raw 550.72 KB \| gzip 185.63 KB`, `14.37 KB` headroom) |
| `cd apps/web && nice -n 10 timeout 300 npx vitest run --maxWorkers=2 src/features/progress` | `22.70` | PASS (`25 files, 209/209 tests`, `52.90s`) |
| Scratch 2a/2b/2d probe (`desktop-chromium`) | `33.14` | PASS (`4 passed, 1 skipped`, `42.0s`; scratch deleted) |
| Scratch 2a + Step 6 capture (`iphone-webkit`, settled `28px` poll) | `42.04` | PASS (`2 passed, 3 skipped`, `3.3m`; scratch deleted) |
| Break-and-revert m2 (`NutritionDetail.test.tsx`, reverted → restored) | `43.92` / `42.29` | Break: `4 failed \| 17 passed`; Restore: `21/21 passed` |
| Break-and-revert m1 (`progress-overview [Q3-3-28]`, `iphone-webkit`, reverted → restored) | `42.40` / `40.47` | Break: FAIL (`link 204..444 in row 28..362`); Restore: `1 passed (11.2s)` |
| Break-and-revert m4 (`progress-exercise [Q3-3-12]`, `desktop-chromium`, removed `space: 80` → restored) | `37.16` / `42.14` | Break: `1 failed \| 1 passed` (`runs: [97, 201]`); Restore: `2 passed (13.6s)` |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-overview.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `45.55` | PASS (`12 passed`, `1.6m`) |
| `nice -n 10 timeout 900 npx playwright test e2e/progress-overview.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `48.16` | PASS (`12 passed`, `3.1m`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-nutrition.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `49.69` | PASS (`13 passed`, `57.4s`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-strength.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `47.99` | PASS (`8 passed`, `35.2s`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-volume.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `44.60` | PASS (`5 passed`, `37.5s`) |
| `nice -n 10 timeout 600 npx playwright test e2e/progress-exercise.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `43.15` | PASS (`7 passed`, `37.6s`) |
| `nice -n 10 timeout 600 npx playwright test e2e/journeys/food-logging.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `43.67` | PASS (`1 passed`, `34.5s`) |

---

## 7. Cleanup & Tree State

- Deleted `test-results/` and temporary scratch Playwright scripts.
- Kept `.shots/Q3F-3c-recheck/` and all existing `.shots/` folders and branches.
- No app or test files modified; commit contains only `docs/notes/Q3F-3c-recheck.md` on `Kav1n/q3f-3c-recheck`.
