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

## Re-review 1 (fix round 1)

VERDICT: PASS (0 major, 1 minor left for the coordinator to accept: the shared chart chunk at 4.12 KB, which I
recommend accepting; 8 nits, none blocking)

Reviewer: Claude Opus. Reviewed author fix round 1 at `Kav1n/ch1-charts` 2b3e268 (it merges integration 224f1be,
UI-theme). On `Kav1n/ch1-review` I merged 2b3e268 (900e218) and then the integration branch at 3845971 (08eb128, with K37
and P2b's K32 `shell-shared` chunk). Both merges were clean. I ran `npm ci` (the lockfile changed) and `npm run data:ensure`.
I checked against the author's "Fix round 1" section in `docs/notes/CH-1.md`.

### Findings

| # | Finding | Status | Evidence |
|---|---|---|---|
| 1 | Major: /progress overflows at 200% text | **Fixed** | `OverviewPage.tsx:29,34` add `min-w-0` to the readiness and calendar wrappers; MiniBarChart rows are `min-w-0`. Probe at 390×844 with 200% text: `scrollWidth` 390, cards' right edge 325; at 320, 320. **Break proof:** I removed both `min-w-0`, and `[PR-8] Major 1` failed (received 425, expected 390). |
| 2 | Major: forced colours wash out the chart text | **Fixed** | `data-ui="chart-canvas"` now sits only on the bar fill (`MiniBarChart.tsx:311`) and the rating dot (`:363`), not on the role="img" containers (`:587`, `:664`). My mismatch probe: chart text in app-dark with forced-light is 21:1 on TR-15 and PR-8 and 13.99:1 on NU-9; app-light with forced-dark is 19.56–21:1. **Break proof:** I put `chart-canvas` back on both role="img" divs, and `[PR-6] Major 2` failed (PR-8, app dark with forced light). |
| 3 | Major: NU-9 does not reflow at 320 px or 200% | **Fixed** | Grid `repeat(7, minmax(0, 1fr))` (`:528`); links are `min-h-[44px] min-w-[24px]`, and labels switch to narrow when a column is under 2.25 em. Probe: at 390 and 100%, links are 46.8×62.4 and the doc is 390; at 390 and 200%, 38.3×94.8, doc 390, W/S/T labels, no clipping; at 320 and 100%, 36.8×62.4, doc 320. At 320 a focused link shows a visible ring. The 24 px narrow-screen exception is in `docs/design/components.md` under the coordinator's ruling. **Break proof:** `minmax(44px, 1fr)` made `[NU-9] Major 3` fail (345 > 320). |
| 4 | Minor: above target decided on unrounded values | **Fixed** | `weekStrip.ts:134-141` `roundedDisplayAmount`, used at `:266-274`. **Break proof:** I removed the `Math.round` on energy, and 2 tests in `weekStrip.test.ts` failed (the 2000.4 boundary, and 586 vs 585 kJ). Reverted. |
| 5 | Minor: the diary shifts while NU-9 loads | **Fixed** (below base) | My CLS probe (same method as the first review, entries on day −3 and day 0, two runs each) gave 0.225 and 0.18 on this tree, against 0.373 and 0.373 at base 3845971. The largest shift left is 0.16, from the page container (K40, Q3's). The toolbar's `flex-wrap` also fixes base's 503 px overflow on /food at 200% text. See nit (b) about the test. |
| 6 | Minor: NU-9 taller than the spec | **Fixed** | 138.8 px closed at 390×844 (coordinator accepts up to 147). The E2E bound is now ≤ 141 (`charts.spec.ts:222`). |
| 7 | Minor: the cues are unexplained and fixed at 10 px | **Fixed** | Visible `CueLegend` "+ above target · * data incomplete" (`:374-392`), shown only when a cue is present. The cue span uses `text-[length:var(--text-xs)]` and stays `aria-hidden` (`:283-287`). |
| 8 | Minor: the primitive costs more than about 2 KB per route | **Partly** | The route chunks are under 2 KB each (Diary +1.93, Overview +1.47, Logger +1.55). The shared chunk is 4.12 KB, against the 3.43 KB the coordinator accepted, and no exception is recorded. Unifying the two layout paths saved nothing (see "Shared chart chunk" below). The growth comes from the fixes, so I recommend the coordinator accept 4.12 KB. |
| 9 | Minor: PR-8 details | **Fixed** | `edgeLabelsOnly="auto"` (`:462-464`): at 1440 all 14 dates show; at 390 and 320 only the edge labels (Nov 10, Dec 6) show, with no clipping. `progress/copy.ts:389-392`: the summary reads "latest N/5 (Label)". |
| 10 | Minor: sentence templates not centralised | **Fixed** | `SESSION_COMPARISON_COPY` (`sessionComparison.ts:35-62`) and `WEEK_STRIP_COPY` (`weekStrip.ts` ~38-55) now hold the summary sentences. |
| Nits | first-review nits | **Fixed or accepted** | "last N" counts the sessions drawn, plus "(M with volume)". The finish summary's Volume uses `computeSessionTotals`, so it shows "—" where the comparison has none. The doubled "Data incomplete" is now "—" in the value cell. `Intl.DateTimeFormat` stays, because `lib/format` has no short weekday or month-day helper (checked; acceptable). The double announcement is unchanged (existing pattern). `?mode=` is still covered only by `WeekStrip.test.tsx`. |
| Safari `th` | theme switch leaves `<th>` with a stale colour | **Fix in place, not guarded** | `TH_CLS` has `text-fg-muted` (`:29`), and the WebKit charts spec passes 7/7. **Break proof failed to bite:** with `text-fg-muted` removed, `[TR-15] finish summary compares…` still passed on iphone-webkit (1 run). Either the test does not guard the bug or the bug is intermittent. See nit (c). |

### Bundle (clean build of 08eb128 against base 3845971, gzip level 9)

- **Initial route:** `check:bundle` PASS, **182.95 KB** on both trees, so the change is **+0.00 KB** (cap +0.05). `index-*.js`
  is 67.48 KB on both, and `shell-shared` has the same hash and size (32.79 KB) on both.
- **Lazy chunks:**

  | Chunk | Merged tree | Base | Delta |
  |---|---|---|---|
  | DiaryPage | 14.41 | 12.48 | +1.93 |
  | OverviewPage | 5.19 | 3.72 | +1.47 |
  | WorkoutLoggerPage | 33.01 | 31.46 | +1.55 |
  | MiniBarChart (shared, new) | 4.12 | — | — |
  | sessionTotals (shared, new) | 0.59 | — | — |

- **K32 (from `chunk-modules.json`):**
  - weekStrip and WeekStrip are in DiaryPage.
  - readinessTrend and ReadinessCard are in OverviewPage.
  - sessionComparison and SessionComparison are in WorkoutLoggerPage.
  - MiniBarChart.tsx and sessionTotals.ts each have their own chunk.
  - **Nothing CH-1 adds is in `shell-shared` or the initial route.**
- **Imports:**
  - The MiniBarChart chunk imports ToggleButton, jsx-runtime, react, the rolldown runtime and the lucide `table` icon, and only the three route chunks import it.
  - sessionTotals imports common, data, stats and strength, and is imported by OverviewPage and WorkoutLoggerPage.
  - **No cycles between chunks**, and the build prints no circular-import warning.

### Shared chart chunk: what grew, and whether it is justified (coordinator addendum)

I measured `MiniBarChart.tsx` on its own with esbuild (minified, react, lucide and ToggleButton external, gzip -9). This
reproduces the real chunk to within about 1%: 3519 B at the first-review commit 73ca51b, and 4285 B now, so **+766 B**.
To size each part, I cut it from a copy and re-measured:

| Part | gzip cost | Needed for | Used by |
|---|---|---|---|
| `useContainerMetrics` (ResizeObserver plus MutationObserver on `<html>`), which drives narrow labels and `edgeLabelsOnly="auto"` | ~259 B | Major 3 (labels at 200% and 320 px), Minor 9 (dates by container width) | all |
| `CueLegend` | ~67 B | Minor 7 | NU-9 (any chart with cues) |
| Cue span above bars (existed before; now token-sized) | ~47 B | Minor 7 | NU-9 |
| The rest of the growth (~390 B): scoped `chart-canvas` and data attributes, `min-w-0` and reflow class strings, the narrow-label props, `MINI_BAR_CHART_COPY`, and the shared table normaliser | ~390 B | Majors 1–3, Minor 10, the Safari `th` fix | all |
| *For reference: the single-series role="img" path, i.e. what folding it into the bands path would save* | ~33 B | — | TR-15 |
| *Link-list path* | ~406 B | NU-9 links | NU-9 only |
| *`RatingSlot`* | ~177 B | PR-8 dots | PR-8 only |
| *Data table* | ~318 B | spec (every chart) | all |

- **Justified:** yes. About 370 B of the growth is the metrics hook and the cue legend, which are direct fixes for Major 3
  and Minors 7 and 9. The remaining ~390 B is spread over the forced-colours and reflow markup. Merging the two layout
  paths would save about 33 B (gzip already shares the duplicate markup), so the coordinator's condition (save 0.5 KB or
  accept) leads to **accept**.
- **What a chart screen pays:** the first chart screen a user opens pays its route delta, plus 4.12 KB for the shared
  chunk, plus 0.59 KB for sessionTotals on the logger and overview screens. That is about 6.1 KB on Diary, 6.2 KB on
  Overview and 6.3 KB on the logger. The shared chunk is fetched once and cached, so the next chart screen pays only its
  route delta.
- **What could move or be cut (none of it needed now):**
  - The NU-9 link-list path (~0.40 KB) could move into the diary chunk (`WeekStrip`) by exporting `BarSlot`. That costs the
    diary nothing extra, and TR-15 and PR-8 would save about 0.4 KB.
  - `RatingSlot` (~0.17 KB) could likewise live with `ReadinessCard`.
  - The `MutationObserver` could go if root-font changes are caught some other way. That saves only a few bytes, but it
    then misses text-size changes that do not resize the container.
  - Replacing the hook with CSS container queries would move the cost into the global Tailwind CSS, which is part of the
    initial route, so the JS hook is the right trade.
  - Revisit when TD-4 adds its line mode; the 0.4 KB split above is the obvious first saving.

### Theme and forced-colour contrast (clean build, Chromium, 390×844)

- **Four themes plus forced light and dark, all three charts:**
  - Every text node and every painted graphic passes.
  - Text minimums are 6.63 (TR-15, light), 7.79 (NU-9 and PR-8, light) and 7.85 or more in dark.
  - The lowest bar is 3.75:1 (the current NU-9 bar, light, above the 3:1 non-text bar).
  - The target ticks read 1:1 because they are drawn with `border-top`, which my probe does not sample; they are visible
    in the screenshots.
- **Mismatched forced schemes:**
  - Text: 13.99–21:1, which passes.
  - Bars are 1.9–2.9:1 in app-dark with forced-light. They are inside `chart-canvas` by design-system rule and stay
    readable through the table and the summary.
  - The current-bar outline and the incomplete dashed border are **1.1:1** (see nit (a)).
- **Spot check (my screenshots, `.shots/CH-1-review/rr1/theme/`):**
  - `nu9-closed-dark-390`, `tr15-closed-light-390` and `nu9-app-dark-forced-light-390` look correct: legend visible,
    cues present, current day bold.
  - The author's 61 screenshots match what I see, except for `nu9-200pct-390x844.png` (nit (f)).

### Nits (new; none blocking)

- (a) **Mismatched forced scheme cues:** in app-dark with forced-light, the current-bar outline (`outline-fg`) and the
  incomplete dashed border (`border-fg`) sit on the `chart-canvas` fill, so they keep the dark theme's near-white colour:
  1.1:1. Other cues remain: the bold label and the link's ring for the current day, and "*" for incomplete. Consider
  `forced-colors:outline-[CanvasText]` and `forced-colors:border-[CanvasText]`, or moving the outline to the wrapper.
- (b) **`[NU-9] Minor 5` does not guard its fix:** it still passed with the `|| weekLoading` gate removed from
  `DiaryPage.tsx:333`. A bound of 0.34 is loose next to the measured 0.18–0.24. Tighten it to about 0.28.
- (c) **The Safari `th` fix has no regression guard** (the break proof above). Either assert the computed `color` of a
  `<th>` after the theme switch on WebKit, or note that the bug is intermittent.
- (d) **Test label typo:** `charts.spec.ts:509` is labelled `[PR-6] Major 2` but covers PR-8, TR-15 and NU-9 (PR-6 is the
  primitive story, so the label is defensible, but the other fix proofs use the story id of the chart).
- (e) **`CueLegend` is read by screen readers** although the cues it explains are `aria-hidden`. That is harmless but
  redundant, because the accessible names already say "above target" and "data incomplete". Consider `aria-hidden` on
  the legend.
- (f) **Author evidence:** `.shots/CH-1/nu9-200pct-390x844.png` captures the page header (wrapped one letter per line,
  which is the existing diary header and not CH-1's) rather than the strip. My `rr1/nu9-390-200pct.png` shows the strip
  is fine.
- (g) **Uneven reserved height:** a week with no cues renders 108.4 px against the 138 px skeleton, so it still shifts by
  about 30 px when the targets arrive. The measured CLS is below base anyway.
- (h) **Trade-off:** `MacroSummary` now waits for the 7-day query (`dayRow === undefined || weekLoading`), so the day
  totals appear slightly later on a cold load. This is acceptable for the CLS gain.
- Informational: at 320 px with 200% text (not required by the spec) the doc grows to 368 and "W" clips.

### Checks run (Linux server, Node 26, `E2E_PORT=4945`, one spec per run, `--workers=1`, no full CI)

| Check | Result |
|---|---|
| `npx prettier --check` on the files changed against 3845971 | pass |
| `npm run lint:changed` | 24 files, 0 errors |
| `npm run typecheck` | exit 0 |
| Vitest, 10 CH-1 files (MiniBarChart, sessionTotals, readinessTrend, sessionComparison, SessionComparison, weekStrip, WeekStrip, ReadinessCard, DiaryPage, DiaryPage.checkLabel) | 10 files, 49 tests pass |
| `TZ=America/Los_Angeles` weekStrip and WeekStrip | 2 files, 6 tests pass |
| `npm run build`, `npm run check:bundle` | BUILD 0, PASS, 182.95 KB (17.05 KB headroom) |
| `e2e/charts.spec.ts` desktop-chromium | 18/18 |
| `e2e/progress-overview.spec.ts` desktop-chromium | 10/10 |
| `e2e/nutrition-diary.spec.ts` desktop-chromium | 6/6 |
| `e2e/training-logger.spec.ts` desktop-chromium | 5/5 |
| `e2e/charts.spec.ts` iphone-webkit (`nice -n 10`) | 7 passed, 11 skipped (desktop or Chromium only) |
| Break-proof build (Majors 1–3, Minor 5, Safari `th`) | Majors 1, 2 and 3 failed as expected. Minor 5 and the WebKit TR-15 test still passed (nits b, c). Reverted, rebuilt clean; `git status` clean |
| Probes: reflow and NU-9 metrics, /food CLS (merged and base), theme and mismatch contrast | as quoted above; probes in `/tmp/ch1r/probe`, not committed |

**Left for the coordinator:**
- Accept the 4.12 KB shared chart chunk (finding 8).
- Optionally hand nits (a)–(c) to the author or to the TD-4 follow-up.
- The first review's "Unverified" items still stand: a real iPhone, and Windows High Contrast on real hardware.
