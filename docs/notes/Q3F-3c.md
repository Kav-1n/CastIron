# Q3F-3c: Progress fixes from the Q3-3 UX audit

Worker: Antigravity (Claude Opus). Branch `Kav1n/q3f-3c-progress`, base `10551ecdb4c65e5599ccd8c94d04cc5817b48eab`
(Q3-3 audit tip merged with K68). Port 4967.

## Outcome

All seven items are fixed: P2 Q3-3-9, Q3-3-12 and Q3-3-13, and P3 Q3-3-28, Q3-3-29, Q3-3-30 and "Fibre" → "Fiber".
None are left. Every P2 has a test that fails on the base and passes with the fix (tallies below). Typecheck, lint,
prettier, the unit tests, the build, the bundle check and the progress E2E specs all pass.

## Items

### Q3-3-9 (P2) — /progress/strength at 320 px with 200% text

- **Cause.** The base page was 354 px wide at a 320 px viewport, so it scrolled sideways by 34 px. Two things caused
  it:
  - The ChartContainer title row (`ui/ChartContainer.tsx:258`) holds the title and the "Estimate" badge on one line
    that cannot wrap.
  - The summary's level word ("Intermediate") is a single word too long to break, so it was clipped.
- **Change.**
  - `ui/ChartContainer.tsx:258`: the title row gets `min-w-0 flex-wrap`, so the badge drops below the title when
    space runs out. The coordinator approved this one-line change to a ui/* file (msg_967ea234c877). Q3F-1k owns
    the rest of the file.
  - `strength/StrengthDetail.tsx`: the summary gets `min-w-0 [overflow-wrap:anywhere] [hyphens:auto]`.
  - Only the tables scroll sideways, inside their own scroll containers.
- **Proof.** `e2e/progress-strength.spec.ts` › "[Q3-3-9] at 320 px with 200% text the score and level wrap, and only
  the tables scroll sideways" (Chromium only; WebKit skips it because root font scaling is a Chromium-only test
  hook). It checks:
  - document scrollWidth ≤ clientWidth
  - the summary is not clipped
  - no element other than a table scroller sticks out past the viewport
  - for Q3-3-28, the current tab ("Strength Score") is inside its row once the text grows
- **Tally.** On the base it fails with scrollWidth 354, summaryClipped true, and the title row and Estimate badge as
  offenders. With the fix it passes.

### Q3-3-12 (P2) — e1RM chart tick dates and overlap at 390

- **Change.**
  - New `features/progress/dates.ts` `shortDayLabel(day, today, locale?)` follows content.md §2. It gives "Dec 6"
    within the current year and "Dec 6, 2025" otherwise, through `Intl.DateTimeFormat`. It has unit tests in
    `dates.test.ts`.
  - `exercise/ExerciseDetail.tsx` uses it for the chart labels.
  - `strength/strengthView.ts` `weekEndLabel` uses it too.
  - So does the exercise Sessions table, which showed "Nov 30, 2026" within 2026.
  - The tick count is capped by width. `ui/ChartContainer.tsx` gives the x axis `space: 80`, the minimum px per tick
    that uPlot uses to choose the tick count; its default is 50. The coordinator approved this change
    (msg_cc6f7a17d8b7).
  - The `space: 80` change affects every ChartContainer chart. ChartContainer.test.tsx and `e2e/charts.spec.ts` pass
    (19 passed, desktop-chromium). The /body Weight trend at 390 was captured as an extra check (below).
- **Proof.** `e2e/progress-exercise.spec.ts` › "[Q3-3-12] at 390 px the chart dates are short and the x-axis labels
  never run together" checks two things:
  - the chart's date text has no year in the current year, and neither has the Sessions table
  - a pixel scan of the x-axis label strip on the canvas: every gap between ink runs is at least 6 px, and no run is
    wider than the space for one label
- **Tally.** On the base it fails on both checks:
  - The label was "Nov 3, 2026".
  - The ink runs were [37, 228, 9, 18] px wide. The 228 px run is several labels running together; the widest label
    is 80.67 px.
  - With the fix both checks pass.

### Q3-3-13 (P2) — recent personal records

- **Every size.** Recent PRs now render at every width. On a phone they sit below the calendar and show 3 items; at
  `lg` and wider they show 5. The phone/desktop split is CSS only: items from index 3 get `hidden lg:block`. With no
  `useDesktop()` there is no width listener, so the list never remounts.
  - The audit says the list was "missing from the 1440 capture". It was hidden below 1024 px by a width guard. The
    1440 capture now shows it in a viewport-only shot, so it was not only a capture artifact.
- **Skeleton.** While the catalog loads, a `recent-prs-loading` skeleton holds the loaded list's height (5 rows at
  `lg`, 3 on a phone), so the page does not jump.
- **No whole-table scan on write.**
  - `overview/useRecentPrs.ts` dropped its live `listAll` of sets, workouts, bodyMetrics and customExercises (K68
    follow-up 2).
  - It now uses `useDerived('recentPrs', …, { revalidateOnWrite: false })` (the K68 pattern). The list is computed
    once per visit to the overview.
  - A new set shows up on the next visit. A stale value is fine for a "recent" list.
  - The list mounts only after the catalog is ready, because exercise names come from the catalog.
- **Refactor.** `overview/recentPrs.ts` is split into pure parts: `computePrEvents`, `recentPrsSince`,
  `computeRecentPrs` and `MAX_RECENT_PRS_PHONE = 3`.
- **Proof.** Unit tests in `overview/OverviewPage.test.tsx`:
  - "[Q3-3-13] lists recent personal records on a phone too, three of them, with short dates"
  - "[Q3-3-13] holds the recent records space with a loading skeleton until the catalog is ready"
  - "[Q3-3-13] a set logged while the overview is open does not rescan every table for records". It writes a
    record-breaking set while the page is open and checks that the list does not change.
  - "shows the new record on the next visit" (guard)
- **E2E.** `e2e/progress-overview.spec.ts` replaced the old `viewport.width >= 1024` guard. Recent PRs are visible at
  every size, with at most 3 shown below 1024 px and at most 5 above.
- **Tally.** On the base all three [Q3-3-13] tests fail. The rescan test fails for the right reason: the base list
  picked up "Barbell Biceps Curl: 54 kg est. · Dec 9" right after the write. With the fix all three pass, and the
  next-visit guard passes on both.

### Q3-3-28 (P3) — tabs, calendar labels, the 1440 gap

- **Tabs.**
  - **Cause.** The cause was in `features/progress/chrome.tsx` `SectionNav`, not in a ui/* component: its list
    wrapped.
  - **Change.** The list is now one row: `flex snap-x overflow-x-auto`, with `shrink-0 snap-start` items and a thin
    scrollbar.
  - **Scroll into view.** A `useLayoutEffect` on the active section sets the list's own `scrollLeft` so the
    `aria-current="page"` tab is in view. The page itself does not scroll, and there is no smooth scrolling, which
    respects reduced motion.
  - A `ResizeObserver` on the current link runs the same check again when the link changes size. That happens when
    the web font arrives or the user changes the text size. The first 320 px / 200% text capture showed "Strength
    Score" cut off at the edge, because the text grew after the first check.
  - Tab targets stay at 44 px.
- **Calendar.** The calendar SVG gets weekday letters from the user's week start (`calendar-weekday`, e.g.
  M T W T F S S) and a label for its first week (`calendar-first-week`, e.g. "Sep 14").
- **1440 gap.**
  - **Cause.** The base grid at xl had 2 columns with 4 cards of different heights, which left a gap in the left
    column. Dense flow cannot fix that with 4 cards.
  - **Change.** `pages/OverviewPage.tsx` now uses `lg:grid-cols-2 xl:grid-cols-3`:
    - at xl, the Strength, Volume and Nutrition summary cards share one row
    - Body trends, Readiness and Calendar span the full width
    - at lg (1024–1279), Nutrition spans both columns
    - the Body wrapper hides itself when Body renders nothing (`[&:has(>div:empty)]:hidden`)
- **Proof.**
  - Unit test "[Q3-3-28] labels the calendar rows with weekdays from the week start, and its first week". It fails
    on the base.
  - `e2e/progress-overview.spec.ts` checks, at every size:
    - the tabs share one top (one row)
    - 7 weekday labels and a first-week label
    - at ≥1280 px, the three summary cards share a top and Body trends is as wide as the calendar
  - New 320 px test "[Q3-3-28] the tabs stay on one row and the current one scrolls into view" covers
    /progress/nutrition, /progress/volume and /progress.

### Q3-3-29 (P3) — strength history and group links

- **Change** in `strength/StrengthDetail.tsx`:
  - The history table shows the last 8 weeks. Below it, a secondary small `Button` with `aria-expanded` reads "Show
    all N weeks" or "Show the last 8 weeks".
  - The fixed max-height inner scroller is gone, so the page scrolls as one.
  - Dates use `shortDayLabel` ("Dec 6", or "Dec 6, 2025" for other years).
  - The contributing muscle-group links get `gap-x-2`. The vertical gap stays, so the 44 px targets do not overlap.
  - Copy: `strength.historyShowAll`, `historyShowRecent`.
- **Proof.** Unit test "[Q3-3-29] shows the last 8 weeks of history with Show all, and dates without a 2-digit year".
  It checks:
  - 8 rows shown, then all rows after Show all
  - aria-expanded
  - the date format
  - no max-height
  - collapsing back
  - It fails on the base.

### Q3-3-30 (P3) — nutrition today and micro averages

- **Change** in `nutrition/NutritionDetail.tsx`:
  - The charts leave out today when it has entries and the user has not marked the diary complete
    (`completeness.manual !== true`).
  - A muted line (`nutrition-today-left-out`) says so: "The charts leave out today until you mark its diary
    complete."
  - The micro table's Average column gets `whitespace-nowrap`.
  - The averages come from core's trend and are unchanged.
- **Why manual only.** Core's automatic completeness check (`dayCompleteness`) counts a day as complete at ≥50% of
  the median day, or when there are fewer than 7 days of history. That would count most partial days as complete,
  while the audit asks to omit today "unless it is marked complete".
- **Proof.** In `nutrition/NutritionDetail.test.tsx`:
  - "[Q3-3-30] leaves an unfinished today out of the charts and says so, and keeps micro averages on one line": 6
    rows in the macro data table, and nowrap on the sodium average cell. It fails on the base.
  - "[Q3-3-30] plots today once the user marks it complete": 7 rows. This is a guard and passes on both.

### "Fibre" → "Fiber"

- `progress/copy.ts`: the `fiber` label now reads "Fiber" (content.md line 36).
- `nutrition/trendData.ts`: a code comment is updated.
- No other "Fibre" remains in features/progress.

## Test helpers

`features/progress/test/helpers.ts`:

- `seedCatalog` now also calls the new `markCatalogReady()`, which writes `meta.catalog`. Recent PRs wait for the
  catalog status, just like the app.
- New `putDayStatus(day, complete)` helper.

## Checks (load average = the server's 1-minute load when the run started; the server is shared)

| Check | Result | Load |
|---|---|---|
| `npx prettier --check` (changed files) | PASS | 45 |
| `npm run typecheck` | PASS, rerun after the last edit | 45 |
| `LINT_BASE=10551ec… npm run lint:changed` | PASS, 21 files, rerun after the last edit | 45 |
| Vitest `src/features/progress src/ui/ChartContainer.test.tsx --maxWorkers=2` | 26 files, 206 tests PASS | ~50 |
| Vitest of the files touched by later edits (chrome, pages, overview, strength, nutrition, exercise, dates) | 11 + 4 + 4 files, 104 + 33 + 24 tests PASS | 45–50 |
| `npm run build` (final source) | PASS | 45.2 |
| `npm run check:bundle` (final build) | PASS, 14.37 KB headroom. The initial route is the same as the base (185.63 KB) because every change is in lazy Progress chunks. | 45.2 |
| progress-overview, desktop-chromium (final build) | 11 passed | 45 |
| progress-overview, iphone-webkit (final build) | 11 passed | 28 |
| progress-strength, desktop-chromium (with the tab check) | 8 passed | 46.8 |
| progress-strength, iphone-webkit (final build) | 7 passed, 1 skipped (the Chromium-only 200% text test) | 28 |
| progress-exercise, desktop-chromium (final build, with the Sessions date check) | 6 passed | 45 |
| progress-nutrition, desktop-chromium | 13 passed | 44–66 |
| progress-volume, desktop-chromium | 5 passed | 44–66 |
| charts (for `space: 80`), desktop-chromium | 19 passed | 44–66 |
| body-weight (for `space: 80`), desktop-chromium | 21 passed | 44–66 |

All E2E runs used `nice -n 10 --workers=1`, one spec file at a time, against the production build.

The nutrition, volume, charts and body-weight runs used the build before the last two small edits: the tab
`ResizeObserver` in chrome.tsx and the Sessions table dates in ExerciseDetail.tsx. Neither edit touches what those
specs check. The overview, strength and exercise specs ran again on the final build.

## Commits

1. `fix(progress): short chart dates and width-capped x ticks (Q3-3-12)`
2. `fix(progress): strength page reflows at 320 px with 200% text; history shows 8 weeks (Q3-3-9, Q3-3-29)`
3. `fix(progress): recent PRs at every size without live scans; overview tabs, calendar labels, xl layout (Q3-3-13,
   Q3-3-28)`
4. `fix(progress): leave an unfinished today out of nutrition charts; Fiber (Q3-3-30)`
5. `docs(notes): Q3F-3c`

Commits 2 and 3 each hold two items because the items share files (StrengthDetail.tsx, CalendarCard.tsx).

### Break-and-revert tallies

- **Method.** I reverted the source files to the base, kept the new tests, and restored the source from a tar backup
  afterwards (`git diff --stat` checked).
- **Unit.** 6 of the 7 new tests fail on the base. They are Q3-3-30 leave-out, Q3-3-29, the three Q3-3-13 tests and
  Q3-3-28 labels. The seventh, Q3-3-30 "plots today once marked complete", is a guard and passes on the base by
  design.
- **E2E on the base build.**
  - Q3-3-9 fails (scrollWidth 354, summary clipped).
  - Q3-3-12 fails (label "Nov 3, 2026"; ink run 228 px).
- **Not run on the base.** The new overview E2E assertions (tabs, layout, 320 tab scroll) are P3 checks. The base
  captures show the same faults: tabs on 4 rows at 320 with 200% text, the gap in the 1440 left column, and the
  unlabeled calendar.

## Before/after captures

- **Harness.** The Q3-0 harness (`e2e/visual`), one file or `--grep` at a time.
- **Locations.**
  - Befores (frozen, read-only):
    `/home/kav1nraavii/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/scratch/q3-shots-58b48a3/`
    (`train/`, `body/`).
  - Afters: `.shots/Q3F-3c/` (gitignored).

Each pair is `.shots/Q3F-3c/<name>.before.png` (a copy of the frozen image) and `<name>.after.png`. All are dark
theme. The light-theme states use the same classes and tokens.

| Name | Item | Before → after |
|---|---|---|
| `progress-strength__text200-dark__320.first` | Q3-3-28, Q3-3-9 | Before: the tabs wrap onto 4 rows. After: one row, with the current "Strength Score" tab scrolled fully into view. |
| `progress-strength__text200-dark__320` | Q3-3-9 | Full page. Before: the page is 354 px wide and the level is clipped. After: the title row wraps and only the tables scroll sideways. |
| `progress-strength__text200-dark__390.first` | Q3-3-28 | The tabs are on one row at 390 px with 200% text. |
| `progress-strength__small-dark__320.first` | Q3-3-28 | The tabs are on one row at 320 px. |
| `progress-strength__loaded-dark__390` | Q3-3-29 | Before: an inner scroller with every week and dates like "Dec 6, 26". After: 8 weeks, "Show all N weeks", short dates, and `gap-x-2` between the group links. |
| `progress__loaded-dark__390` | Q3-3-13, Q3-3-28 | After: recent PRs below the calendar (3 items), weekday letters and a first-week label, and tabs on one row. |
| `progress__empty-dark__390` | Q3-3-28 | Empty install: tabs on one row, nothing else changed. |
| `progress__loaded-dark__1440` | Q3-3-28, Q3-3-13 | Before: a gap in the left column and an unlabeled calendar. After: the three summary cards in one row, Body trends at full width, labels M–S and "Sep 14", and recent PRs listed. This is a viewport-plus-scroll capture from the harness, checked against the E2E layout assertions. |
| `progress-exercise-id__loaded-dark__390` | Q3-3-12 | Before: chart ticks overlap and carry the year. After: "Sep 14 · Oct 19 · Nov 23" are spaced apart, and the Sessions table reads "Nov 30". |
| `progress-nutrition__loaded-dark__390` | Q3-3-30, Fiber | Before: the lines end in a sharp drop on today's partial day, and averages wrap ("2,796 / mg"). After: today is left out, with the line "The charts leave out today until you mark its diary complete.", "Fiber" is spelled the US way, and the Average column stays on one line. Corrected in the fix round: this after image was captured before the `ResizeObserver` commit, so its tab row still shows "Nutrition" scrolled out of view; the tab row in it is not the final behaviour (the review's WebKit capture of 78a4e2d shows the tab in view). |
| `body__loaded-dark__390` | `space: 80` side effect | The /body Weight trend at 390 px, which the coordinator asked for (msg_cc6f7a17d8b7). Corrected in the fix round: the after image is identical to the before image, because the 30D chart at 390 px already had 3 ticks (Nov 6, Nov 17, Nov 29) more than 80 px apart. `space: 80` changes this chart only at 320 px, where the ticks reduce to Nov 6 and Nov 29. |

Seen in the 320 px / 200% text captures but not mine: the bottom tab bar labels ("Train", "Progress", "More") run
into each other. That is the app shell (ui/* or the shell owner), so I left it for the coordinator to route.

## Decisions

- **Two one-line changes to `ui/ChartContainer.tsx`**, both approved by the coordinator:
  - line 258, `min-w-0 flex-wrap` (msg_967ea234c877)
  - the x axis `space: 80` (msg_cc6f7a17d8b7)
  - I touched nothing else in ui/*. Q3F-1k's legend and table toggle lines are untouched.
- **Recent PRs** are computed once per visit (`revalidateOnWrite: false`) instead of from a live scan of every
  table. A PR set during the visit shows on the next visit.
- **Today's nutrition** is left out unless the user marks it complete by hand. See Q3-3-30 for why the automatic
  check is not used.
- **Overview layout:**
  - at xl, three summary cards in one row and Body trends at full width
  - at lg, two columns with Nutrition spanning both
  - no `grid-flow-dense`, which would make the visual order differ from the DOM order (WCAG 1.3.2 / 2.4.3)
- **The phone/desktop count of recent PRs** is set with CSS, not a width listener, so nothing remounts. This also
  avoids the fullPage matchMedia capture artifact.

## Open issues

- **Calendar labels.** The SVG labels (weekday letters, first week) are in SVG user units, so they scale with the
  card width, not with the root text size. At 200% text the week table below the calendar carries the same
  information in HTML text.
- **Stale recent PRs.** They stay stale until the next visit (by design, above).
- **Load flake.** Once, under load 57, the StrengthDetail unit test "gives the chart a text summary…" failed: the chart
  img was found and then went away, most likely the plotError path under CPU starvation. The test passed 11/11
  twice when rerun alone and in the full run. I'm recording it as a load flake; it is not related to this change.

## D1 doc gaps (for the coordinator to route)

- `docs/design/screens/progress.md` does not say:
  - how many recent PRs show on a phone vs desktop
  - where recent PRs sit on a phone (below the calendar)
  - the xl overview layout (three summary cards in one row)
  - the 8-week history default with Show all
  - that nutrition charts leave out an unfinished today
- `docs/design/content.md` §2 gives the short date format, but not for chart axis ticks specifically. It should say
  that axis ticks follow it.

## Files changed

- `apps/web/src/ui/ChartContainer.tsx` (2 approved lines)
- `apps/web/src/features/progress/`:
  - `copy.ts`, `chrome.tsx`
  - `dates.ts` and `dates.test.ts` (new)
  - `exercise/ExerciseDetail.tsx`
  - `nutrition/NutritionDetail.tsx`, `nutrition/NutritionDetail.test.tsx`, `nutrition/trendData.ts`
  - `overview/CalendarCard.tsx`, `overview/OverviewPage.test.tsx`, `overview/recentPrs.ts`,
    `overview/useRecentPrs.ts`
  - `pages/OverviewPage.tsx`
  - `strength/StrengthDetail.tsx`, `strength/StrengthDetail.test.tsx`, `strength/strengthView.ts`
  - `test/helpers.ts`
- `e2e/progress-exercise.spec.ts`, `e2e/progress-overview.spec.ts`, `e2e/progress-strength.spec.ts`
- `docs/notes/Q3F-3c.md`

## Fix round (review PASS WITH NITS, task_22fe20fd111f)

Branch `Kav1n/q3f-3c-progress`, base `78a4e2d`. Commits: `ecbecba` (m1), `07033e1` (m2, n7 copy), `f3e8751` (m3),
`9589b36` (m4), `caa93de` (n5), and this note (n6 and this section). `ui/ChartContainer.tsx`, VolumeDetail and the
muscle-map files are unchanged. Every load average below is the 1-minute figure from `uptime` before and after the run;
the server was shared and loaded (50 to 74) throughout.

### m1. The current tab is whole at every width and text size (`chrome.tsx`)

- **Change.** `SectionNav` scrolls the row to the current link's own start (its left edge less the row's
  `scroll-padding-left`) whenever the link is not wholly in view. Before, it aligned the link's end, and WebKit's
  `snap-x` with `snap-start` items snapped that scroll back to the first tab. A link wider than the row now shows its
  start. The ResizeObserver watches the row as well as the link, so a narrower window (390 to 320 px without a reload)
  re-reveals it. The row got `scroll-px-0.5` so the snap point and the scroll target agree with its 2 px padding.
- **Test.** `e2e/progress-overview.spec.ts` `[Q3-3-28] the current tab is whole, start and end, at 390 and 320 px with
  200% text`: for Strength Score, Volume & Freshness, Nutrition and Overview, at 390 px and then 320 px with 200% text,
  the current link lies inside the row's box (±1 px), or, when wider than the row, starts at its left edge (within 5 px).
- **Proof.**
  - On the `78a4e2d` build: fails on iphone-webkit (`Strength Score at 390 px, 200% text`, received
    `link 204..444 in row 28..362`; load 73.8 → 73.4) and on desktop-chromium (`link 205..446 in row 28..362`;
    load 73.4 → 72.3).
  - On the fix build: passes on both, inside the full spec runs below.

### m2. An unfinished today is left out of every nutrition figure (`NutritionDetail.tsx`)

- **Change.** When today has entries and is not marked complete, `NutritionBody` drops today from its input before
  anything is computed: core's trend runs over the range ending yesterday (`range - 1` days), so the averages, both
  chart summaries, the days-logged line ("N of 29 days logged" for 30D), the daily averages, the water average and the
  micronutrient table (its basis line and row bases) all use the charts' days. `MIN_LOGGED_DAYS` stays 3 and counts
  those days, so only today logged, or two finished days plus an unfinished today, shows the not-enough-data state;
  marking today complete brings it back in.
- **n7 copy.** The leave-out line is now a function of how many charts show: "The charts and averages leave out today
  until you mark its diary complete.", or "The chart and averages …" in Numbers-light, which shows only the macro chart.
- **Tests** (`nutrition/NutritionDetail.test.tsx`):
  - new: an unfinished, light today (600 kcal, 4,000 ml water) is left out of the days-logged line (5 of 6),
    energy (2,000 kcal), protein (120 g), water (2,000 ml), the micro basis (5 days) and the sodium row (1,500 mg);
  - new: two finished days and an unfinished today show the empty state until today is marked complete (then 3 of 7);
  - new: Numbers-light shows the singular line;
  - updated: tests that used an unfinished today only as one more logged day now mark today complete
    (`putDayStatus(ago(0), true)`), so their meaning and expected values are unchanged; the existing leave-out test
    expects `todayLeftOut(false)`.
- **E2E** (`e2e/progress-nutrition.spec.ts`, coordinator approved, msg_5b9adc3933ea and msg_574592ba8caa). Its seed
  `diaryDays(12, FOOD)` ends on an unfinished today, so five lines follow the new behaviour:
  - line 34: `'12 of 30 days logged'` → `'11 of 29 days logged'`
  - line 39: `'7 of 7 days logged'` → `'6 of 6 days logged'`
  - line 42: `'12 of 90 days logged'` → `'11 of 89 days logged'`
  - line 50: `'12 logged days. Each average …'` → `'11 logged days. Each average …'`
  - line 70: `waterLog(0, 500)` → `waterLog(-2, 500)`, so the test still checks a mean over two days with water
    (1,000 ml); the unit test above proves today's water is left out while today is unfinished.
- **Proof** (unit, jsdom): with `78a4e2d`'s `NutritionDetail.tsx` and `copy.ts` and the new test file,
  4 failed / 17 passed (the three new tests, plus the leave-out test through the copy function); with the fix,
  21 passed.

### m3. Strength chart labels match the history table (`strengthView.ts`)

- **Change.** Chart labels use `shortDayLabel(p.weekEnd, today, locale)`: "Dec 6" this year, "Dec 6, 2025" for a past
  year. `weekLabel` (two-digit year, shown only when the range spanned years) and `spansYears` are deleted.
- **Test** (`strength/strengthView.test.ts`, new): a history across a year end labels "Dec 28, 2025", "Jan 4", …; a
  history wholly in a past year labels "Nov 30, 2025", "Dec 7, 2025".
- **Proof** (unit): with `78a4e2d`'s `strengthView.ts`, 1 failed / 12 passed; with the fix, 13 passed.

### m4. `[Q3-3-12]` now catches labels that run together (`e2e/progress-exercise.spec.ts`)

- **Change.** A second `[Q3-3-12]` test seeds twelve weekly bench sessions ending on Dec 31 of last year, opens
  `?range=all` at 390 px, checks every label carries last year (from the data table), and runs the ink-run check: no
  run of ink in the x-axis label band may be wider than the widest label. The check moved into a shared helper,
  `expectLabelsApart`, which the original test also uses. Five short labels (the original test) never touch at 390 px
  with or without the spacing, which is why that test could not catch the regression.
- **Proof** (desktop-chromium; the canvas check is Chromium-only, as before):
  - with `space: 80` (the `78a4e2d` build): both `[Q3-3-12]` tests pass (load 50.1 → 54.9);
  - with the line removed locally and rebuilt: the new test fails, `{"runs":[97,201],"widest":80.67}`, received 201
    against at most 83.67 (load 57.8 → 60.3); the original test still passes;
  - restored with `git checkout apps/web/src/ui/ChartContainer.tsx` (the removal was never committed), rebuilt: both
    pass in the full exercise spec run below.
- **Not asserted at 320 px, on purpose.** At 320 px, year labels with `space: 80` sit about 5 px apart ("Oct 15, 2025",
  "Nov 19, 2025", "Dec 24, 2025"), under the check's 6 px join threshold, so a 320 px year-label assertion would fail
  with the shipped spacing. That is a follow-up for the ChartContainer owner (below), not something this round may
  change.

### n5. Recent PRs error line (`CalendarCard.tsx`)

- **Change.** When the recent records load fails (`failed === true`), the card shows a short muted line, "Your recent
  records could not be loaded." (`COPY.overview.recentPrsError`, `data-testid="recent-prs-error"`), instead of the
  empty copy "No personal records yet".
- **Test** (`overview/OverviewPage.test.tsx`, new): a module mock of `./useRecentPrs` (the real hook unless a test turns
  failure on) makes the load fail; the card shows the error line, not the empty copy or the skeleton.
- **Proof** (unit): with `78a4e2d`'s `CalendarCard.tsx` (and the new copy string), 1 failed / 16 passed; with the fix,
  17 passed.

### n6. Picture descriptions

The two rows in the Pictures table above are corrected: `body__loaded-dark__390.after.png` is identical to its before
image (30D at 390 px already had three ticks more than 80 px apart; `space: 80` matters for that chart only at 320 px),
and `progress-nutrition__loaded-dark__390.after.png` predates the `ResizeObserver` commit, so its tab row is not final.

### Commands and results (fix tree unless stated)

| Command | Result | Load (before → after) |
|---|---|---|
| `npx prettier --check` on the changed files | clean (after `--write` on three files) | — |
| added lines over 120 characters (code and specs) | none; only the two corrected Pictures table rows are long, like the rest of that table | — |
| `npm run typecheck` | exit 0 | 63.2 → (with lint) 53.8 |
| `LINT_BASE=78a4e2da… npm run lint:changed` | exit 0, 11 changed files, rerun after the temporary capture spec was deleted | 42.2 |
| `cd apps/web && npx vitest run --maxWorkers=2 src/features/progress` | 25 files, 209 tests passed | 53.2 → 52.3 |
| `npm run build` | exit 0 | 62.2 → 61.7 |
| `npm run check:bundle` | PASS, initial route 185.63 KB gzip, 14.37 KB headroom (was 185.72 / 14.28) | 61.7 |
| `progress-overview` iphone-webkit | 12 passed (4.0 min) | 65.5 → 50.5 |
| `progress-overview` desktop-chromium | 12 passed (2.0 min) | 50.5 → 52.3 |
| `progress-strength` iphone-webkit | 7 passed, 1 skipped (Chromium-only) | 52.3 → 53.0 |
| `progress-strength` desktop-chromium | 8 passed | 53.0 → 50.3 |
| `progress-volume` iphone-webkit | 5 passed | 50.3 → 50.1 |
| `progress-volume` desktop-chromium | 5 passed | 50.1 → 55.4 |
| `progress-exercise` iphone-webkit | 5 passed, 2 skipped (the two Chromium-only `[Q3-3-12]` tests) | 55.4 → 60.0 |
| `progress-exercise` desktop-chromium | 7 passed | 60.0 → 57.5 |
| `progress-nutrition` desktop-chromium | 13 passed | 57.5 → 53.4 |
| `journeys/food-logging` desktop-chromium (coordinator asked) | 1 passed: PR-4 still reads "3 of 30 days logged", since the journey marks today complete | 53.4 → 52.5 |

E2E flags: `nice -n 10 npx playwright test <one spec> --project=<p> --workers=1 --retries=0 --trace=off`, one spec file
per run, against one production build. `test-results/` was deleted afterwards.

### Images (`.shots/Q3F-3c-fix/`, iphone-webkit)

`before__` images are from the `78a4e2d` build and `after__` images from the fix build. A temporary capture spec made
them and was deleted, never committed. Every WebKit capture run ends "failed" on the fixture's CSP console guard
(Playwright's injected stylesheet); the images are written before that check.

- `before__nav-strength__200pct-{light,dark}__390.png`: the current tab reads "Strength S…", cut off at the right.
  `after__…`: "Strength Score" is whole.
- `before__nav-volume__200pct-{light,dark}__320.png`: the current tab reads "/olume & Freshness", with its start cut
  off. `after__…`: the tab starts at its first letter. It is wider than the 320 px row, so its end runs under the edge.
- `before__nutrition-days-and-averages__light__390.png`: "10 of 30 days" and 2,060 kcal, with the unfinished today
  counted. `after__…`: "9 of 29 days", 2,200 kcal, and the new line saying today is left out until it is finished.
- `after__recent-prs-error__light__390.png` (after only, the line is new): the Recent personal records card reads "Your
  recent records could not be loaded." The capture makes every `bodyMetrics` read throw in the page (an init script
  patches `IDBObjectStore`/`IDBIndex` `getAll` and `openCursor`), so the `recentPrs` compute fails with no stored
  list. Making `customExercises` reads throw did not show the line, probably because the card waits for the exercise
  catalog to be ready first.

### Follow-ups

- **SectionNav edge fade (n7, first part, deferred).** A fade at the scroll edge would show that more tabs are hidden.
- **ChartContainer x-axis spacing at 320 px.** With `space: 80`, year labels such as "Oct 15, 2025" sit about 5 px
  apart at 320 px, which counts as running together under the 6 px rule. So `[Q3-3-12]` checks only 390 px. Spacing
  based on label width belongs to the ChartContainer owner.
- **D1 doc gap.** `progress.md` should say that nutrition leaves an unfinished today out of the averages and the
  logged-days count too, not only out of the charts.

## Fix round 2 (re-check PASS WITH NITS, task_d435fc6604cd)

Branch `Kav1n/q3f-3c-progress`, base `2bbb516`. This round fixes r1, r2 and r4 of `docs/notes/Q3F-3c-recheck.md`; r3 and
r5 wait for batch 16 (follow-ups below). Commits: `fc98670` (r1, r4), `4e58e8d` (r2), `736e020` (tests), `ad16fcd`
(r2, a focused tab survives a late resize), and this note. CalendarCard, ChartContainer, VolumeDetail, the muscle-map
files, `playwright.config.ts`, `e2e/support/**` and the console guard are unchanged. Every load average is the 1-minute
figure from `uptime` before and after the run.

### r1. The overview card and the detail screen count the same days (`trendData.ts`, `NutritionCard.tsx`)

- **Change.** One shared helper, `trendWindow(days, today, windowDays)` in `nutrition/trendData.ts`, decides whether
  today is left out (today has entries and its diary is not marked complete). If it is, it drops today, ends the window
  yesterday and shortens it by one day. `NutritionDetail` and the overview `NutritionCard` both call it, so the card's
  "N of M days logged · protein …" now matches the detail screen's 7D figures. `COPY.overview.nutritionLine` takes the
  window size instead of a fixed 7. When today is left out, the card adds a muted line under its figures (or under
  its empty copy) saying what it counts: "Today counts once you mark its diary complete." The "See details" link is
  kept.
- **The three cases:**
  - Seeded profile (E2E `fullData()`, 6 finished days plus an unfinished today): the card read "7 of 7 days logged ·
    protein 140 g per day" and now reads "6 of 6 days logged …", the same as `/progress/nutrition` 7D, plus the line.
  - 6 full days plus an unfinished today (unit): "6 of 6 days logged · protein 120 g per day" plus the line; after
    `putDayStatus(today, true)` it reads "7 of 7 days logged · protein 107 g per day" and the line is gone.
  - 2 finished days plus an unfinished today (unit): the card shows the 2 finished days and the line, matching the
    detail screen, which shows its not-enough-data state with the r4 hint.
- **Tests.**
  - `nutrition/trendData.test.ts`: 4 new `trendWindow` tests (unfinished today left out; marked complete kept; no food
    today kept; the window shortens by one day).
  - `overview/OverviewPage.test.tsx`: two new `[r1]` tests for the 6+1 and 2+1 cases; "summarises every area" now
    expects `4 of 6 days logged · protein`.
  - `e2e/progress-overview.spec.ts`: the first overview test now expects "6 of 6 days logged" and the card's
    "Today counts …" line.

### r4. Where the leave-out line sits, and a hint in the not-enough-data state (`NutritionDetail.tsx`)

- **Change.** The leave-out line now sits directly under the days-logged line, before the Numbers-light banner. In the
  not-enough-data state, when today is left out, a one-line hint above the food-diary link reads "Today counts once you
  mark its diary complete." (`data-testid="nutrition-today-counts"`). The food-diary link stays where it was.
- **Tests** (`nutrition/NutritionDetail.test.tsx`): new `[r4] the leave-out line sits directly under the days-logged
  line` (checks `nextElementSibling`); the 2+1 test now also expects the hint, which goes away after the day is marked
  complete.
- A guard test I first wrote ("no food today, no hint") passed on `2bbb516` as well, so it proved nothing for this round
  and was dropped.

### r2. A tab reached with Tab scrolls whole into the row, with its ring (`chrome.tsx`)

- **Change.**
  - `revealLink(list, link, ring)` is now a module function shared by the active-tab reveal and a new `onFocus`
    handler on the row's `<ul>`.
  - The handler acts only when the link matches `:focus-visible`, so focus from a pointer press does not move the link
    away from the cursor and lose the click.
  - It scrolls to the link's start (its snap point), keeping `NAV_RING_PX = 2` free on the right. It runs once on
    focus and again on the next frame, because WebKit's own focus scroll with `snap-x` could land back on the first
    tab.
  - The active-tab ResizeObserver reveal now reveals the focused tab (with its ring) when another tab in the row has
    focus. Without this, a resize that arrived late after a text-size or window change scrolled a keyboard user's tab
    back out (WebKit, 320 px, 200% text, seen in the full-spec run).
  - Scrolling is instant: nothing sets smooth scrolling, and `styles.css` forces `scroll-behavior: auto` under reduced
    motion. The active-tab reveal still runs on load and on resize.
- **Test.** New `[Q3-3-28] each tab reached with Tab scrolls whole into the row, with its 2 px focus ring` in
  `e2e/progress-overview.spec.ts`. It runs at 390 px with 100% text, 390 px with 200% and 320 px with 200%. Each pass
  resets the row to its start, focuses Overview, then presses Tab through Strength Score, Volume & Freshness, Nutrition
  and Targets. For each link it polls until the link's box plus 2 px lies inside the row (±0.5 px), or, for a link
  wider than the row, starts at the row's left edge.

### Proof (fails on `2bbb516`, passes on the tip)

- **Unit (jsdom).** With `2bbb516`'s `trendData.ts`, `NutritionDetail.tsx`, `NutritionCard.tsx` and `copy.ts` and the
  new test files: 9 failed / 61 passed (load 58.4 → 58.1). The failures are the 4 `trendWindow` tests, the 2+1 detail
  test, `[r4]`, "summarises every area" and both `[r1]` card tests. On the tip all pass.
- **E2E on a `2bbb516` build of `apps/web/src` with the new spec**, `--grep "reached with Tab|the overview cards"`:
  - desktop-chromium: 3 failed (load 16.3 → 14.8). The overview test at 390 and 1440 px expected "6 of 6 days logged"
    and received "7 of 7 days logged · protein 140 g per day". The r2 test failed with `Volume & Freshness at 390 px,
    100% text`, `link 229.0..382.0 in row 14.0..376.0`.
  - iphone-webkit: 3 failed the same way (load 14.8 → 20.3). The r2 test failed with `link 228.2..379.2 in row
    14.0..376.0`.
- **E2E on the tip** (one spec file per run, `nice -n 10 … --workers=1 --retries=0 --trace=off`, one production build):

| Run | Result | Load |
| --- | --- | --- |
| `progress-overview` iphone-webkit | 13 passed (1.6 min) | 45.4 → 48.2 |
| `progress-overview` desktop-chromium | 13 passed (1.1 min) | 46.3 → 38.6 |
| `progress-nutrition` desktop-chromium | 13 passed (38.7 s) | 28.3 → 34.0 |

- Before `ad16fcd`, the r2 test passed alone on both engines but failed once inside the full iphone-webkit spec
  (`Strength Score at 320 px, 200% text`, `link 208.2..448.5 in row 28.0..292.0`, load 56.6 → 58.3), which is what
  `ad16fcd` fixes. A three-times repeat of the r2 test on iphone-webkit sat in the shared heavy queue for 40 minutes
  behind other runs, so I cancelled it before it started; the one full-spec run above is the WebKit evidence.

### Checks on the tip

| Check | Result | Load |
| --- | --- | --- |
| `npx prettier --check` (changed files and this note) | clean | — |
| added lines over 120 characters | none | — |
| `npm run typecheck` | exit 0 | 21.4 |
| `LINT_BASE=2bbb5168ebb72a096468d6974155bf191114d9b1 npm run lint:changed` | exit 0 | 21.4 |
| `npx vitest run src/features/progress --maxWorkers=2` | 25 files, 216 tests passed | 21.4 → 28.4 |
| `npm run build` | exit 0 | 28.4 |
| `npm run check:bundle` | PASS, 185.63 KB gzip (+0.00 KB on `2bbb516`; Progress is lazy-loaded) | 28.3 |

### Images (`.shots/Q3F-3c-fix2/`, iphone-webkit, light, 390 px)

`before__` images come from a `2bbb516` build and `after__` images from the fix build. A temporary capture spec made
them; it was deleted and never committed. Every WebKit capture run ends "failed" on the fixture's CSP console guard;
the images are written before that check.

- `{before,after}__overview-nutrition-6plus1__light__390.png`: before, "7 of 7 days logged · protein 107 g per day";
  after, "6 of 6 days logged · protein 120 g per day" and "Today counts once you mark its diary complete."
- `{before,after}__nutrition-6plus1-7d__light__390.png`: after, "6 of 6 days logged" with the leave-out line directly
  under it, 2,200 kcal and 120 g. The fixed bottom tab bar shows mid-image because of the full-page capture; it is not
  a layout fault.
- `{before,after}__overview-nutrition-2plus1__light__390.png`: the card for 2 finished days plus an unfinished today.
- `{before,after}__nutrition-not-enough-2plus1__light__390.png`: after, the "Today counts …" hint above "Open the food
  diary".
- `{before,after}__nav-focus-strength__200pct-light__390.png`: Strength Score focused by Tab at 200% text. Before,
  it reads "Strength S" and its ring is cut off. After, it is whole with its ring.
- `{before,after}__nav-focus-last__200pct-light__390.png`: Targets focused by Tab. It is whole in both, because the
  last link was never clipped.

### Follow-ups

- **r3 (batch 16).** A shorter "Volume" tab label at 320 px with 200% text: the pill is 42 px wider than the row.
- **r5 (batch 16).** ChartContainer past-year x-axis labels sit about 5 px apart at 320 px (ChartContainer owner).
- **SectionNav edge fade** (n7, first part, still deferred).
- **D1 doc gap.** `progress.md` should say that an unfinished today is left out of the overview card and the nutrition
  screen alike, and that both say how to bring it in.
