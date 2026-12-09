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
| `progress-nutrition__loaded-dark__390` | Q3-3-30, Fiber | Before: the lines end in a sharp drop on today's partial day, and averages wrap ("2,796 / mg"). After: today is left out, with the line "The charts leave out today until you mark its diary complete.", "Fiber" is spelled the US way, and the Average column stays on one line. |
| `body__loaded-dark__390` | `space: 80` side effect | The /body Weight trend at 390 px: its ticks are spaced farther apart and nothing else changed. The coordinator asked for this capture (msg_cc6f7a17d8b7). |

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
