VERDICT: FIX NEEDED

# CH-1 review: charts (TR-15 session comparison, NU-9 diary week strip, PR-8 readiness trend, MiniBarChart)

Reviewer: Claude Opus (independent; Gemini Neon authored). Reviewed `git diff 3815f80...HEAD` on `Kav1n/ch1-review`
at 3817d6c (author final commit 73ca51b merged with the integration branch at 3815f80) and `git log d0e3fa3..73ca51b`.
Contract: `docs/task-specs/CH-1.md`, `_build-common.md`, `_feature-common.md`, `reviews/_feature-review-common.md`.

**CI:** the full CI was skipped by coordinator ruling (server CPU rules); the coordinator's batch CI on the merged result
is the gate. Targeted checks run instead, all on the review build (Linux server, Node 26, `E2E_PORT=4945`):

- `npx prettier --check` on the 25 changed files: pass. `npm run lint:changed`: 0 errors. `npm run typecheck`: exit 0.
- Vitest on the CH-1 files plus the logger, diary and progress suites: 35 files, 276 tests, exit 0. Re-ran
  `weekStrip.test.ts` and `WeekStrip.test.tsx` under `TZ=America/Los_Angeles`: 5/5 pass.
- `npm run build` and `npm run check:bundle`: PASS, initial route 186.96 KB gzip.
- Playwright, one spec per run, `--workers=1`:
  - `e2e/charts.spec.ts` on desktop-chromium: 14/14.
  - `e2e/charts.spec.ts` on iphone-webkit (`nice -n 10`): 7 passed, 7 skipped (the desktop-only variants).
  - desktop-chromium: `training-logger` 5/5, `nutrition-diary` 6/6, `progress-overview` 10/10,
    `nutrition-wellbeing` 4/4, `training-repeat-times` 4/4.
  - Light-theme probe (CH-1 merged with `origin/Kav1n/ui-theme` 6585e71 on a local branch): `e2e/charts.spec.ts`
    desktop-chromium 14/14.
- Two break-and-revert checks and a set of my own probes (listed under each finding). The probes live in `/tmp/ch1r/`
  and the screenshots in `.shots/CH-1-review/` (gitignored).

## Issues

### 1. Major: /progress overflows sideways at 200% text, on every card

- **Where:** `apps/web/src/features/progress/pages/OverviewPage.tsx:29`, the new wrapper
  `<div className="lg:col-span-2 [&:has(>div:empty)]:hidden">` around the PR-8 `CardBoundary`.
- **What is wrong:** the wrapper is a grid item without `min-w-0`, so its minimum width is MiniBarChart's min-content
  width (412 px at 200% text). That widens the grid column, so every card on the page grows past the viewport.
- **Evidence:** at 390×844 with 200% text and PR-8 seeded, `documentElement.scrollWidth` is 510 (base 3815f80: 390).
  Every card's right edge moves from 354 px to 477 px. With the PR-8 section held to 250 px wide, nothing overflows,
  which isolates the cause. This breaks WCAG 1.4.4 and 1.4.10 on Progress for every card, not just PR-8.
- **Fix:** add `min-w-0` to the wrapper (and check that the PR-8 band rows can shrink inside the card).

### 2. Major: in forced colours with a light scheme, the chart labels in the role="img" variant nearly disappear

- **Where:** `apps/web/src/ui/MiniBarChart.tsx:491` (single-series, no links) and `:558` (multi-band). Both put
  `data-ui="chart-canvas"` on the whole plot, labels included. `tokens.css` gives `chart-canvas`
  `forced-color-adjust: none`, so the HTML text keeps its dark-theme colours on the light system Canvas.
- **Evidence (Chromium, `forcedColors: 'active'`, `colorScheme: 'light'`):**
  - Review build (dark-only tokens):
    - TR-15 and PR-8 band labels "Volume", "Duration" and "Readiness", and "This session": 1.12:1.
    - Date labels and "1–5": 2.07:1.
    - NU-9's "—" not-logged mark and the "+" and "\*" cues: about 2:1.
    - Screenshots: `tr15-forced-390.png`, `pr8-forced-light-390.png`.
  - With UI-theme merged:
    - The `system` and explicit Light themes pass in both forced schemes (all text 7.79:1 or more).
    - An explicit in-app Dark theme under a light forced scheme still fails: labels 1.1:1, dates 2.2:1, and the NU-9
      "\*" cue and target ticks 1.1:1. Screenshots: `theme/*-app-dark-forced-light-390.png`.
  - The dark forced scheme is fine (text 9.55:1 or more).
- **Scope:** link mode (`:441`) already scopes `chart-canvas` to the bar drawing, and its day labels are fine. The bars
  keep their colours in every mode (also 1.9–2.9:1 in the mismatch case). That is the design-system rule for charts
  that ship a table, and `ChartContainer` behaves the same way, so the bars are not part of this finding. The text is.
- **Fix:** put `data-ui="chart-canvas"` only on the bar drawing in the role="img" variants too, as link mode does,
  so the band labels, column labels, "—" and the cues take system colours. Alternatively, give the text a forced
  `CanvasText`.

### 3. Major: NU-9 does not reflow at 320 px or at 200% text

- **Where:** `MiniBarChart.tsx:425-429`: the link grid is `repeat(7, minmax(44px, 1fr))` inside `overflow-x-auto`.
  `:460`: the day labels use `truncate`.
- **Evidence:**
  - At 320×568 the grid scrolls inside the card (scrollWidth 320 against a clientWidth of 270), so the day in view,
    the rightmost column and the point of the strip, starts off-screen (`nu9-320.png`).
  - At 390 with 200% text the grid also scrolls (332 against 292), and the weekday labels are cut with an ellipsis
    (label scrollWidth 39–52 px in 36 px boxes).
  - The spec requires labels that wrap at 320 px and scale with text zoom, with no horizontal scrolling.
- **Fix:** use `minmax(0, 1fr)` with a 44 px minimum height. A column of about 38 px still meets WCAG 2.5.8 AA (24 px),
  and the full column stays the hit area. Let the labels wrap, or switch to one-letter weekdays below a width.
- **Coordinator ruling needed:** this conflicts with the spec's 44×44 px link rule at 320 px. My recommendation is
  44 px tall by the column width at 320 (above the 24 px AA minimum) rather than horizontal scrolling.

### 4. Minor: NU-9 calls a day "above target" when the shown values are equal

- **Where:** `apps/web/src/features/nutrition/diary/weekStrip.ts:212` compares raw values: `value > target`.
- **Evidence (probe):** a 2000.4 kcal day against a 2000 kcal target shows:
  - the label "2,000 kcal of 2,000 kcal, 0 kcal above target";
  - the above-target fill and the "+" cue;
  - a place in the summary's "2 days above target".
- **Fix:** compare the rounded display values in the user's unit (kcal or kJ, or rounded grams in numbers-light).
  Add a unit test at the boundary.

### 5. Minor: the diary shifts layout while NU-9 loads

- **Where:** `apps/web/src/features/nutrition/diary/WeekStrip.tsx:40,71` returns `null` until `useNutritionDaily`
  resolves, then inserts a card about 147 px tall above the food list.
- **Evidence:**
  - CLS on `/food` at 390×844 rises from 0.34 (base 3815f80) to 0.514 (same probe, same seed).
  - The food list's top moves from 790 px to 941 px after the strip arrives.
  - The spec says loading causes no layout shift.
- **Also:** `targetRows` is read with a separate `useLiveQuery` and falls back to `[]`, so the first render can draw the
  strip without targets and repaint with them (a smaller second shift and a possible flash of the above-target state).
- **Fix:** render a fixed-height skeleton (or reserve the closed height) until both queries resolve.

### 6. Minor: NU-9 is taller than the spec and the note say

- **Evidence:** closed height 147 px at 390×844 (measured). The spec says about 140 and the note says about 135. The
  E2E check allows 148 or less, so it would not catch growth.
- **Fix:** trim the padding or the label gap, or have the coordinator accept 147. Tighten the E2E bound to the real
  target.

### 7. Minor: the "+" and "\*" cues are unexplained, fixed at 10 px, and not in the visible label

- **Where:** `MiniBarChart.tsx:213-226`.
- **What is right:** the cue span is `aria-hidden`, so screen readers hear no stray "plus" or "star". The accessible
  name says "300 kcal above target" or "data incomplete", and the table's Notes column says it too.
- **What is wrong:**
  - **No visible explanation:** a sighted user gets a "+" or "\*" above a bar and nothing explains it. Not colour-only,
    so 1.4.1 passes on the letter, but the meaning is guesswork. The spec's "text cue in its label" is met only in
    the accessible name and the table, not in the visible label.
  - **Not a token size:** `text-[10px]` does not scale with text zoom.
- **Fix:** use a token size. Add a visible key (for example "+ above target · \* incomplete") under the chart when
  either cue is present, or put the cue in the visible day label.

### 8. Minor: the primitive costs more than the spec's "under about 2 KB per route"

- **Bundle evidence (gzip, level 9, review build against base 3815f80):**
  - DiaryPage +1.49 KB, OverviewPage +1.45 KB, WorkoutLoggerPage +1.39 KB.
  - MiniBarChart is a shared lazy chunk of 3.43 KB (only `MiniBarChart.tsx`); sessionTotals is 0.59 KB.
  - Initial route 186.96 KB (base 186.97), so the initial budget is untouched. The note's figures match, except that I
    measured the logger at +1.39, not +1.47.
- **Why it is a finding:** the first route that shows a chart pays about 4.9–5.5 KB, which is over the spec's guidance.
  The primitive has two near-duplicate layout paths (single-series at `:386-516` and multi-band at `:517-611`).
  Treating single-series as one band would likely save about 1 KB.
- **TD-4 reuse gaps:** TD-4 will need a line or sparkline mode, which the primitive lacks. It also has no loading or
  empty prop, which also feeds issue 5.
- **Fix:** unify the two paths, or have the coordinator accept 3.43 KB shared.

### 9. Minor: PR-8 details

- **Readiness level names:** the `READINESS_LEVELS` labels ("Okay", "Good") appear only in the data table. The plot
  shows dots on a 1–5 scale, and the role="img" name is only the summary.
- **Edge-only date labels:** `edgeLabelsOnly` applies whenever there are more than 5 entries, at every width including
  1440, where all 14 dates fit. The spec asks for edge labels at 390.
- **Fix:** gate `edgeLabelsOnly` on the container width (or a breakpoint class). Consider the level name in the
  summary's latest-rating sentence.

### 10. Minor: sentence templates are not centralised

- **Where:**
  - TR-15 summary sentences are inline template literals in `sessionComparison.ts:224-258`, outside
    `SESSION_COMPARISON_COPY`.
  - NU-9 summary sentences are inline in `weekStrip.ts:268-285`, outside `WEEK_STRIP_COPY`.
- **Fix:** move them into the copy objects as functions, as `WEEK_STRIP_COPY.aboveTarget` already does, so
  `content.md` can own them.

### Nits

- Dates use `Intl.DateTimeFormat` directly instead of the `lib/format` helpers.
- **TR-15 "last N":** the summary says "last 2 Push A sessions" while 3 earlier sessions are drawn, because N counts
  only the sessions with a volume. Say "last 3" and mention the missing volume, or count the same way the chart draws.
- **Volume when the comparison has none:** the finish summary's Volume figure shows "0 kg" in the case where the
  comparison treats volume as null ("—").
- The role="img" summary is announced twice (as the img name and as the visible summary). That is the existing
  ChartContainer pattern, so I only note it.
- A day whose entries all lack energy shows "Data incomplete" in both the value cell and the Notes cell.
- The E2E has no `?mode=` test; it is covered by `WeekStrip.test.tsx` and by my probe.

## Missing deliverables

None missing outright. Two are only partly met:

- **Reflow:** issues 1 and 3.
- **"Loading causes no layout shift" on the diary:** issue 5.

## The author's deviations and ui candidates

- **Native `<table>` instead of the components.md §4.7 table:** accepted. It was a coordinator decision, and the
  semantics check out (caption, `th scope="col"` and `scope="row"`, axe clean with the table open).
- **Compact inline header on NU-9:** fine at 390 and 1440, but see issue 6 (147 px) and issue 3 (320 px).
- **The note's TD-4 reuse claim:** only partly true, because there is no line mode and no loading or empty prop
  (issue 8).
- **Light theme:** the note left light and light increased contrast unverified because the base was dark-only. I
  covered them here; the results follow.

## Light-theme contrast (CH-1 merged with UI-theme 6585e71, local probe, Chromium, 390×844)

- **Setup:** the merge was clean, and the probe build passes `check:bundle` at 188.22 KB.
- **Method:** I measured the bars, rating dots and target ticks against 3:1, the current outline and incomplete border
  against 3:1, and all visible text against 4.5:1. Each colour was measured against the nearest opaque surface, in
  light, light increased contrast, dark and dark increased contrast. All pass. The lowest ratios:

| Theme | TR-15 | NU-9 | PR-8 |
|---|---|---|---|
| Light | bars 4.19, text 6.63 | current bar 3.75, other bars 4.4, text 7.79 | bars 4.4, dots 4.92, text 7.79 |
| Light, increased contrast | bars 7.17, text 11.99 | bars 5.9, text 13.34 | bars 6.57, dots 7.98, text 13.34 |
| Dark | bars 6.27, text 8.26 | bars 9.11, text 7.85 | bars 9.11, dots 5.96, text 7.85 |
| Dark, increased contrast | bars 7.55, text 14.38 | bars 10.91, text 13.61 | bars 10.91, dots 7.15, text 13.61 |

- **Forced colours:** with the app theme following the forced scheme, everything passes. The one failing combination
  is in issue 2.
- **Screenshots:** closed and open, in every theme, at 390 and 1440, are in `.shots/CH-1-review/theme/`.

## Checked and fine

- **CSP and markup:** MiniBarChart has no `<style>` element and no inline style strings; it uses React `style` props
  only. Zero CSP violations on Chromium and iphone-webkit for all three charts (the `e2e/support` fixture fails a test
  on any CSP console error, and my probes saw `consoleErrors: []`).
- **Null, target and current states:** null values are an empty slot with "—" or "Not logged" or "Upcoming", never a
  zero bar. Targets are a tick at their value. Above-target bars use `--nutrition-over` plus the cue. The current bar
  has an outline and a bold label (a non-colour cue).
- **Data table:**
  - Native `<table>` with `<caption>` ("Last 7 days, energy data table"), `th scope="col"` and `th scope="row"`.
  - The toggle is a `ToggleButton` with `aria-pressed` false→true by Enter, and `aria-controls` is set while open.
- **Link semantics (NU-9):**
  - A `list` of 7 links. Each name is full, for example "Sat, Dec 5: 2,300 kcal of 2,000 kcal, 300 kcal above target".
  - `aria-current="date"` marks the day in view, and the bar drawing is `aria-hidden`.
  - Hit area 46.8×64.4 px at 390.
  - Tab order runs through the 7 links, then the next controls. The focus ring is visible, and in forced colours it is
    a solid 3 px outline.
- **NU-9 behaviour:**
  - Live delete and Undo update the strip. kJ works. `?mode=timeline` is kept on the links. Future days show
    "Upcoming".
  - Numbers-light shows protein with no energy words in the DOM or the attributes.
  - DST-safe: `addDays` is calendar arithmetic and `dateFromDay` uses local noon.
- **TR-15:**
  - Matching:
    - Matches by routine id, or by normalised name when the routine id is null ("  push   A " matches "Push A").
    - Default names ("Workout") and other routines ("Pull A") are excluded.
    - At most 5 sessions, oldest first.
  - Display: deloads are marked "(Deload)" with a Notes entry, lb units work, and a null-volume session shows "—".
  - `FinishSummarySheet` adds no IndexedDB reads; the comparison uses the data it already loads.
  - After HV-1's Repeat then Finish, the comparison's current volume (680 kg) equals the summary's Volume.
  - Break-and-revert: at `sessionComparison.ts:202` I changed `volumeKg: currentTotals.volumeKg` to
    `(currentTotals.volumeKg ?? 0) + 1`. Three tests failed (`SessionComparison.test.tsx` "matches the summary Volume
    figure" and two in `sessionComparison.test.ts`). Reverted.
- **PR-8:**
  - The reader goes through the status index, reads sets by `workoutId`, and also reads body metrics and the
    referenced exercises.
  - With 16 rated workouts and one null-readiness workout, it shows the last 14 rated, oldest first, with "N/5 · Label"
    in the table, edge labels and the summary.
  - The derived-cache inputs are correct and `calcVersion` is exported.
  - A forced reader error shows the card's "Readiness & volume couldn't load" fallback, and only that card fails.
  - The CardBoundary `:has(>div:empty)` hide works when the card renders nothing.
  - CLS on `/progress` is unchanged against base (0.086/0.099 against 0.098/0.099), even though the card is 331 px
    against a 196 px skeleton.
  - Break-and-revert: I changed the group threshold at `ReadinessCard.tsx:82-83` to `>= 1`.
    `ReadinessCard.test.tsx` "group comparison threshold" failed. Reverted.
- **Exports:** MiniBarChart is not exported from `ui/index.ts`. The `features/training/index.ts` changes are additive.
- **No schema change and no new dependency** (confirmed from the diff and `package-lock.json`).
- **TR-15 at 320 px:** no overflow. At 200% text the logger page overflows to 549 px, but it does the same at base
  (the muscle figure SVG), so it is not CH-1's doing.

## Seams with open branches

- **merge-tree:** CH-1 merges cleanly with p2a-review (96eeb1e), ui-glyphs (cb31848), p2b-polish (0983ef4) and, now,
  ui-theme (6585e71). ui-muscles (41c37ee) conflicts in `storage.ts`, `storage.test.ts` and `main.tsx`, but it
  conflicts identically against base 3815f80, so CH-1 adds no conflict.
- **Local merge with p2a-review:**
  - Build OK. `check:bundle` initial route 186.85 KB (P2a alone 186.84).
  - The CH-1 modules stay in their lazy route chunks, and MiniBarChart and sessionTotals stay in their own chunks.
  - `npm run typecheck` exit 0. The three CH-1 seam Vitest files: 8/8.
- **UI-theme merge:** the contrast table above.

## Unverified

- A real iPhone (Safari, Dynamic Type, VoiceOver reading the link names and the table). Everything here is emulated
  iphone-webkit or Chromium.
- Windows High Contrast themes on real hardware. Forced colours were emulated in Chromium only.
- NVDA and JAWS output for the role="img" name plus the visible summary (the double reading in the nits is inferred
  from the markup).
- Light-theme results come from a local merge with `origin/Kav1n/ui-theme` at 6585e71; if UI-theme changes its
  tokens before it merges, re-check.
