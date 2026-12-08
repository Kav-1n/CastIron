VERDICT: PASS

# K60 review — PageHeader title crush fix (a5fe7e1)

Reviewer: Claude Opus. Branch `Kav1n/k60-review` = `refs/coord/batch12-candidate` (e6d27c0) plus a `--no-ff` merge of
`origin/Kav1n/k60-pageheader` (a5fe7e1), merge commit 41eabfa. Part B pages were measured on an unpushed scratch merge
of 41eabfa with `origin/Kav1n/ui-refresh-b` (0799dfe).

Counts: blocking 0, major 0, minor 1, nit 2.

## Summary

The fix does what it says. With `flex-auto` + `max-w-full` + `min-w-0`, the title group's flex basis is its
max-content width, so when title and actions do not fit on one row the actions wrap to row 2 instead of crushing the
title. In every measured case K60 removes the mid-word breaks and introduces none, keeps 0 px horizontal overflow in
the header, keeps every action and back target at 44 px or more, and leaves 390/100 %, 1440 and 1920 unchanged on every
PageHeader page. The one thing I would add is wider coverage in `e2e/page-header.spec.ts` (minor M1).

## How it was measured

A throwaway Playwright probe (`.shots/K60-review/probe.spec.ts`, not committed) visited every route at 320 and 390 px
with 100/125/150/200 % root font size, 1440x900 and 1920x1080 at 100 %, and 320/150 % in dark. Each case was measured
twice: once with the real K60 CSS ("after") and once with the old CSS simulated by an inline style on the title group
(`flex: 1 1 0%; max-width: none; flex-wrap: nowrap`, i.e. the old `flex-1` without `max-w-full`/`flex-wrap`)
("before"). Per case it recorded document overflow (with the overflowing leaf elements), header height, h1 lines
(height / line-height), words that fit on a line but were broken mid-word, action row and left alignment, smallest
action target, and back-link position and size. Results: `.shots/K60-review/results-a.json` (Part A, review branch
build) and `results-b.json` (Part B, scratch build).

Routes: `/today`, `/food`, `/food/library`, `/more`, `/account`, `/body`, `/targets`, `/progress`,
`/progress/strength`, `/progress/volume`, `/progress/nutrition`, `/progress/exercise/<bench>`, `/train`,
`/train/routines`, routine detail ("Upper body strength day"), routine detail with the 40-character one-word name,
`/train/programs`, program detail ("Upper / Lower"), `/train/history`, `/train/exercises`, `/train/exercises/<bench>`.

## Findings

### M1 (minor) — `e2e/page-header.spec.ts` covers 2 pages at one scale and does not check action placement

The spec visits only `/food` and `/progress/strength` at 320x700 with 150 % text and asserts 0 px document overflow
and h1 height / line-height < 1.6. The assertion is meaningful: the break-and-revert (below) fails on `/food` with
ratio 2. But:

- A regression limited to other pages is not caught. `/account` is never visited, though it had the worst crush
  (old CSS: "Account" broken over 7 lines, 12 lines / 683 px at 320/200 %, and already 2 lines at 320/100 %).
  `/train/programs` (old CSS: "Programs" as 8 one-letter lines at 320/125 % and 320/150 %) is not covered either; it
  only exists once Part B lands.
- Nothing asserts that the actions moved to row 2 with 44 px targets, or that a labelled back link sits above the
  title, so a fix that kept the title on one line by shrinking or overlapping the actions would pass.
- The loop stops at the first failing page, so one run reports only one page.

Suggested cases:

1. `/account` at 320/100 % and 320/200 % (one line at 100 %; "Account" never broken mid-word at 200 %).
2. `/train/programs` at 320/125 % once Part B is merged (title one line, "Custom program" on row 2).
3. For every page with actions: actions box top >= title group bottom when on row 2, left edges aligned, every target
   >= 44x44.
4. `/progress/volume` at 320/150 %: the labelled "Progress" back link is above the h1.

### N1 (nit) — `/food` sticky header grows 60 px at 390x844 with 200 % text

At 390/200 % the action moves to row 2 and the sticky header grows from 303 px to 363 px (43 % of the 844 px
viewport). Most of that height is the pre-existing date strip and the 2-line title, and the old layout only fitted by
squeezing the title, so this is the expected price of the fix. Other sticky headers at 200 % are unchanged or shorter:
`/today` 319 px (unchanged), `/progress/strength` 390 px at 390x844 (was 496) and 539 px at 320x700 (was 909). If the
`/food` height matters, a follow-up could make the diary header non-sticky above 150 % text.

### N2 (nit) — the K60 note's Exercises rows are not PageHeader pages

`/train/exercises` and `/train/exercises/$id` do not use `PageHeader`; they render their own `<h1 class="… truncate">`
(`ExercisesPage.tsx:306`, `ExerciseDetailPage.tsx:44` at 0799dfe). K60 therefore cannot change them, which is why the
note's Exercises rows are identical before and after. My probe's simulated "before" is not valid for those two pages
for the same reason (it styled their own markup), so I ignore it. The `truncate` on those h1s is the pattern K60
removes elsewhere; moving them onto `PageHeader` would be a separate follow-up, not a K60 defect.

### Out of scope, recorded for follow-up (not counted)

- Confirmed: `/progress/strength` at 320x700 with 200 % text has 34 px horizontal overflow in the body, not the
  header. The overflowing leaves are "Log a weigh-in" and "Open Targets" links (right edge 324 and 330 px), the
  "Estimate" span (354 px) and the "Score" table header (382 px). The simulated old CSS gives the same 34 px, so it is
  not from K60.
- At 320 px with 200 % text the bottom tab bar labels collide ("Progress" runs into "More"; seen in
  `account-320-200-light.png`). This is the tab bar, not PageHeader, and K60 does not touch it.

## Answers to the brief's questions

1. **Wrap behaviour.** When title and actions do not fit, the actions wrap to row 2, left-aligned with the title group
   (left edge difference <= 1 px in every row-2 case) and every target is >= 44 px (smallest 44 px; "Custom program"
   is 86 px tall at 320/200 % because its label wraps). When they fit, nothing changes: at 390/100 % every PageHeader
   page has the same header height, line count and action row as the old CSS. Examples of the fix (old -> new):
   `/train/programs` 320/125 % 8 lines / 295 px -> 1 line / 129 px; 320/150 % 354 -> 137 px; `/train/routines`
   390/200 % 8 lines / 471 px -> 1 line / 162 px; `/account` 320/200 % 12 lines / 683 px -> 2 lines / 215 px; `/more`
   320/200 % "More" over 4 lines -> 1 line; `/progress/exercise` 320/200 % 1279 -> 539 px.
   Height cost where the action moves to row 2: `/account` 320/100 % 78 -> 121 px and 390/125 % 97 -> 129 px; `/body`
   320/100 % 78 -> 103 px and 390/125 % 97 -> 118 px; `/train/programs` 320/100 % 78 -> 121 px; `/food` 390/200 %
   303 -> 363 px. In each of these the old layout had the title broken mid-word ("Programs" as "Progra / ms").
2. **Back links.** Icon-only 44x44 back links stay inline beside the title at every size and scale (`/account`,
   `/train/routines`, both routine details, `/train/programs`, program detail, `/train/history`), including the
   2-line "Account & Sync" at 320/200 %. Labelled back links ("Progress") move above the title when the title does not
   fit beside them: `/progress/strength` above at 320/125-200 % and 390/150-200 %, inline at 100 % and 390/125 %;
   `/progress/volume` and `/progress/exercise` above from 320/100 % ("Volume & Freshness" and the exercise name do not
   fit beside it) and at 390/125-200 %; `/progress/nutrition` above at 320/150-200 % and 390/200 %. Inline at 1440 and
   1920 everywhere. All back links measure >= 44x44.
3. **Every page.** No word that fits on a line is broken mid-word on any PageHeader page at any measured size, scale or
   theme, and document overflow is 0 px everywhere except the pre-existing `/progress/strength` 320/200 % body
   overflow above. Dark 320/150 % matches light on every page. The 40-character one-word routine name wraps with 0 px
   overflow (320/100 % 2 lines / 101 px, 320/200 % 5 lines / 359 px, 390/200 % 4 lines / 306 px), as intended for a
   word longer than the row.
4. **Height cost.** No above-the-fold loss at 390x844 with 100 % text: every page is identical to the old layout
   there. At 200 % the tallest sticky header grows only on `/food` (N1); the rest are unchanged or much shorter.
5. **Spec.** Meaningful for the core regression (break-and-revert fails), but thin; it would not catch a regression
   confined to `/train/programs` or `/account`. See M1 for cases to add.
6. **Identical long-name shots.** Expected, not a capture mistake. Neither routine detail page (e8201 or the e8202
   long-name routine) has header actions; with only an icon back link and no sibling actions, `flex-1` and
   `flex-auto` + `max-w-full` resolve to the same width, so before and after are pixel-identical (my probe: same
   lines, height and 0 px overflow before and after at every scale).
7. **Desktop.** At 1440x900 and 1920x1080 with 100 % text every page has the same header height, lines and action
   placement as the old CSS.

## Checks run

| Check | Result |
|---|---|
| `npm run format:check` | exit 0 |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=e6d27c0 npm run lint:changed` | `linting 3 changed file(s) (since e6d27c0)`, exit 0 |
| `npx vitest run apps/web/src/ui/PageHeader.test.tsx` | `Test Files 1 passed (1)`, `Tests 3 passed (3)` |
| `npm run build` + `npm run check:bundle` | `TOTAL raw 549.02 KB \| gzip 184.75 KB`; `PASS` (200 KB budget) |
| `e2e/page-header.spec.ts` desktop-chromium | `1 passed (13.7s)` |
| `e2e/page-header.spec.ts` iphone-webkit (nice) | `1 passed (19.0s)` |
| `e2e/ui-refresh-today.spec.ts` desktop-chromium `--grep-invert CLS` | `7 passed (1.7m)` |
| Scratch merge with ui-refresh-b 0799dfe: build | exit 0 |
| Scratch: `e2e/ui-refresh-training.spec.ts` desktop-chromium | `21 passed (3.8m)` |
| Probe Part A (review build) / Part B (scratch build) | `1 passed (1.3m)` / `1 passed (1.1m)` |

All Playwright runs used `--workers=1` with load average 35-46 on the server.

## Break-and-revert

Restored the old title-group class on the review branch (`flex min-w-0 flex-1 items-center gap-x-2 gap-y-1`, no
`max-w-full`, no `flex-wrap`) and rebuilt:

- Vitest `PageHeader.test.tsx`: `Tests 1 failed | 2 passed (3)`; the failing test is "uses an auto-basis title group so
  actions wrap instead of crushing whole words (K60)".
- `e2e/page-header.spec.ts` desktop-chromium: `1 failed` with `Food diary (/food) title height/lineHeight ratio at 320
  px, 150% text`, `Expected: < 1.6`, `Received: 2`.

Reverted with `git checkout -- apps/web/src/ui/PageHeader.tsx` (tree clean), rebuilt, and the spec passed again:
`1 passed (7.5s)`.

## Screenshots (`.shots/K60-review/`, not committed)

Per route: `<route>-320-150-light.png`, `<route>-320-150-light-before.png` (simulated old CSS),
`<route>-320-200-light.png`, `<route>-320-150-dark.png`. Clearest pairs: `train-programs-320-150-light(-before).png`
(8 one-letter lines overlapping the button -> one line with the button on row 2), `account-320-200-light.png`,
`progress-strength-320-150-dark.png` (labelled back link above the title).
