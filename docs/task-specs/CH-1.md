# CH-1 — Charts: session comparison, diary week strip, readiness trend

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover). `AGENTS.md` and this spec win where they differ from those two files.
- Model: gemini-4-neon-high (reviewer: claude-opus-5-5-high). Kavin's rule for UI work, 2026-12-08: Gemini Neon and
  Claude Opus, one authors and the other reviews.
- Worktree: `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ch1-charts`, branch `Kav1n/ch1-charts` (child of
  `Kav1n/feat-fitness-nutrition-app`, created after B8 merges); commit there and push the branch. E2E port 4967.
- Environment: the Linux build server. Use the bash lines in `AGENTS.md` (Environment, Linux build server), not the
  PowerShell lines in `_build-common.md`. Follow the server CPU rules and the kill rule there.
- Setup: `npm ci`, then `npm run data:ensure` (fixture data bundles, `docs/notes/B2.md`).
- Depends on B8 (merged into your base). Merge order (coordinator): B8, HV-1 and UI-theme first; then UI-glyphs and
  CH-1 in whichever order they pass review; all before Q3. UI-refresh's Today charts (TD-4) reuse your chart
  primitive. UI-theme brings the light theme. If it has merged into the integration branch before your final checks,
  merge the integration branch, then check every chart in light, dark and both high-contrast states.
- Source: Kavin picked these charts on 2026-12-08 (04:13 and 04:24 UTC). His rule: a chart only where it really helps
  the user, loaded lazily, within the bundle budget, and always with a text summary and a data table (PRD §9, PR-6).

## Goal
Add three small, quiet charts where a number alone says too little:
- **TR-15:** this session against the last five of the same routine, on the finish summary.
- **NU-9:** the last 7 days of energy against target, in the food diary.
- **PR-8:** readiness check-ins next to session volume, on the Progress overview.

There is no schema change, no new dependency and nothing added to the initial route.

## Read
- PRD §6.2 TD-4, §6.3 NU-9, §6.6 TR-15, §6.8 PR-6 and PR-8, §9 (charts rule); WB-1 and WB-2.
- `docs/design/components.md` §4.7 (`ChartContainer`: hand-rolled SVG for 7-day bars and sparklines,
  `data-ui="chart-canvas"`, the "Show data table" toggle, empty and loading states) and the forced-colors table
  (about line 287). `content.md` §§1–3: adherence-neutral wording (`"140 kcal above target"`, never "over budget"),
  "Data incomplete for 2 items", and numbers-light (§3.3: no energy or body-weight figure anywhere).
- `docs/design/screens/train.md` (Finish Summary), `food.md` (diary), `progress.md` Route 1 (overview, states).
- Code you build on:
  - `ui/ChartContainer.tsx` (pattern only: summary `<p>`, `role="img"` with the summary as its label, the
    `Show data table` / `Hide data table` `ToggleButton`); `ui/Progress.tsx` `MeterBar` (neutral `--nutrition-over`
    above target, WB-1); tokens `--chart-1..6`, `--chart-grid`, `--chart-axis`, `--chart-target-band`,
    `--macro-energy`, `--macro-protein`, `--nutrition-over`, `--nutrition-over-soft`, `--nutrition-over-text`.
  - `training/logger/FinishSummarySheet.tsx`: its effect loads `listAll('workouts')`, `listAll('sets')` and the
    weight `bodyMetrics`; `computed` resolves loads through `toHistorySet` (`resolveSetLoadKg` with
    `doublePerHandDumbbell: false`, the workout's `bodyweight`, else `buildTrendWeightLookup(...).bodyweightKgOn(day)`)
    and core `workoutStats` (volume = Σ load × reps over completed working sets with load > 0 and reps > 0).
    Sections use `h3`. `training/data.ts`: `exerciseToInfo`, `buildTrendWeightLookup`, `useAllExercises`.
    `training/copy.ts` `defaultWorkoutName` ("Morning workout", "Afternoon workout", "Evening workout"; "Workout" is
    the fallback). `training/progression/copy.ts` `READINESS_LEVELS` (1 Very low … 5 Great).
  - `nutrition/diary/DiaryPage.tsx`: `MacroSummary` (about line 328), `useCurrentDay()`, the energy unit
    `settings.units.energy`, `settings.wellbeing.numbersLight`, the `?mode=` override kept on navigation (about line
    319). `@/db`: `useNutritionDaily(from, to)` (`NutritionDay`: `entryCount`, `energyKcal` null when an entry lacks
    it, `nutrients[key]` = `{ sum, known, unknown }`, `completeness`), `getTargetsRange(from, to)` with
    `useLiveQuery` (pattern: `progress/overview/NutritionCard.tsx`).
  - `progress/pages/OverviewPage.tsx` (cards in `CardBoundary`, `grid gap-4 lg:grid-cols-2`), `progress/chrome.tsx`,
    `progress/copy.ts`, `settings.training.readinessPrompt`, the workout `readiness` (1–5 or null).
  - `lib/format.ts`: `formatEnergy`, `formatMacro`, `formatMass`, `formatDuration(sec, 'summary')`, `formatNumber`.

## Deliverables
1. **Chart primitive** (`apps/web/src/ui/MiniBarChart.tsx`, new; any name is fine): one small component that all three
   charts use, and TD-4 later.
   - Inline SVG or HTML bars, no uPlot, no canvas. Colours come from token names through attributes or Tailwind
     classes. No `<style>` element and no inline style strings in markup: the CSP is `style-src 'self'`, and this is
     what failed the first UI-glyphs draft. React `style` props are fine because they go through the CSSOM.
   - Props cover: a title, a required plain-language `summary` (shown as text), bars with a short visible label, a
     full label, a value or null, an optional target per bar, an optional state (current, above target, incomplete)
     and an optional link. It also takes a value formatter and the table's column headings.
   - A null value renders as an empty slot with a text label (`Not logged`, `—`), never as a zero bar. A target is a
     tick or line drawn at its value. An above-target bar uses the neutral `--nutrition-over` fill and a text cue in
     its label, so colour is never the only cue. The current or selected bar has a visible non-colour cue (a label or
     an outline), as well as its colour.
   - **Data table:** a `Show data table` / `Hide data table` toggle (as in `ChartContainer`) that shows a native
     `<table>` with a `<caption>`, `<th scope="col">` headings and `<th scope="row">` for each row's label.
     **Decision (coordinator):** use a native table here, not the React Aria `Table` that `components.md` §4.7 names.
     The data is static, with no selection or sorting, and a native table gives the same semantics at a fraction of
     the size. Record this deviation in your note.
   - **Semantics:** without links, the plot is `role="img"` labelled by the summary, as in `ChartContainer`. With
     links, the bars are a list of links, each with a full accessible name (for example
     `"Mon 1 Dec: 1,840 of 2,200 kcal"`). Each link's hit area is the whole column, at least 44×44 px. The bar
     drawing inside a link is `aria-hidden`.
   - Labels are HTML text in token sizes, so they scale with text zoom and wrap at 320 px. The plot has a fixed
     height, so loading causes no layout shift. Add no animation, or only `motion-safe:` transitions. Use
     `data-ui="chart-canvas"` and the forced-colors treatment of `components.md` (about line 287). Bars need 3:1
     contrast with their card surface in every theme. If a token pair fails, report it in your note and do not edit
     `tokens.css`.
   - Do not add it to `ui/index.ts`; code imports `@/ui/MiniBarChart` directly.

2. **Session comparison on the finish summary (`TR-15`)** (`training/logger/SessionComparison.tsx` and a pure
   `training/logger/sessionComparison.ts`, both new; one `h3` section in `FinishSummarySheet` right after the core
   metrics `<dl>`):
   - **Shared totals helper (decision, coordinator):** move the load rule of `toHistorySet` into a new pure
     `training/sessionTotals.ts`. Give it a function that returns `{ volumeKg: number | null, durationSec: number |
     null }` per workout. `volumeKg` uses core `workoutStats` with the same set filter, and is null when no set has
     both load and reps. `durationSec` is `endedAt − startedAt`. `FinishSummarySheet` uses this helper for its own
     load resolution, so the current bar always equals the summary's Volume figure. PR-8 uses the same helper.
   - **Which sessions:** the last 5 completed, non-deleted workouts that started at or before this one (the PR rule),
     excluding this one, newest last. A workout matches when both have a `routineId` and they are equal, or when
     their names are equal after trim, case folding and whitespace collapsing. Name matching does not apply when the
     name is one of the default names ("Morning workout", "Afternoon workout", "Evening workout", "Workout"). HV-1's
     Repeat clears `routineId` but keeps the name, so repeats still match. Prior deload sessions count, and carry a
     "Deload" marker in the table and in their accessible names.
   - **Display:** two small bar groups, Volume (the user's mass unit through `formatMass`) and Duration
     (`formatDuration(sec, 'summary')`). Each shows up to 5 earlier sessions plus this one, labelled `This session`.
     Hide a group whose values are all null. Hide the whole section when there is no earlier session. The summary is
     neutral and factual, for example `"Volume 8,450 kg, 6% above the average of your last 5 Push A sessions.
     Duration 52 min, 4 min shorter than average."` Do not use "better", "worse" or praise; the PRs section already
     celebrates.
   - Reuse the data the sheet already loads (`data.priorWorkouts`, `data.allSets`, `data.weightMetrics`); add no
     IndexedDB reads.

3. **Diary week strip (`NU-9`)** (`nutrition/diary/WeekStrip.tsx` and a pure `nutrition/diary/weekStrip.ts`, both
   new; placed in `DiaryPage` directly below `MacroSummary`):
   - 7 columns, ending at the day in view: `useNutritionDaily(addDays(day, -6), day)` and
     `useLiveQuery(() => getTargetsRange(addDays(day, -6), day), [day])`. A second `useNutritionDaily` subscription
     next to the page's own is acceptable.
   - Per day:
     - No entries: `Not logged`, with no bar.
     - Entries whose energy is all known: a bar of `energyKcal`.
     - Some entries lacking energy: a bar of the known sum, with a non-colour marker and
       `"Data incomplete for N items"` in its label and table row.
     - A target, when the day has one: its own tick, because targets can differ by day with the training-day shift.
     - Above target: the neutral fill plus `"N kcal above target"`, in the user's energy unit through `formatEnergy`.
     - Days after today: no bar, labelled as upcoming.
     - The day in view: `aria-current="date"` plus a visible cue.
   - Each column is a link to `/food/<day>` that keeps the `?mode=` override. This is the PRD's "each bar opens its
     day".
   - **Numbers-light:** the strip shows protein (`formatMacro`) against the protein target instead. No energy figure,
     unit or word appears anywhere: not in visible text, accessible names, `title`, the summary or the table.
   - Hide the strip when none of the 7 days has an entry. Keep it compact: at 390×844 the strip with its labels and
     table toggle is at most about 140 px tall, so the food list stays near the top.
   - Example summary: `"Last 7 days: 5 logged, average 2,050 kcal against an average target of 2,200 kcal. 2 days
     above target."` In numbers-light the same is written for protein.

4. **Readiness trend on Progress (`PR-8`)** (`progress/overview/ReadinessCard.tsx`, new, exported through
   `progress/overview/index.ts`; in `OverviewPage` inside its own `CardBoundary`, spanning both columns on `lg`,
   before the calendar):
   - **Data comes from training, the owner of workouts.** Add a hook or async reader in a new training file (for
     example `training/readinessTrend.ts`) that returns the last 14 completed, non-deleted workouts with a readiness
     value, oldest first: `{ workoutId, day, startedAt, name, readiness, volumeKg, durationSec }`. Volume comes from
     the shared `sessionTotals.ts` (deliverable 2), so a session shows the same volume here as on its finish summary.
     Read only what the 14 workouts need (the `status` index, then sets by `workoutId`, the weight metrics, and the
     exercises). Export it additively from `training/index.ts`, following the `useExerciseStats` / `getExerciseStats`
     pattern. Progress must not compute loads itself: progress's `strictTrendLookup` differs from training's
     `bodyweightKgOn` before the first weigh-in.
   - **Visibility:** shown while `settings.training.readinessPrompt` is on, or when any check-in exists; otherwise
     not rendered. With the prompt on and no check-in yet, show one empty-state line that says what unlocks the
     chart.
   - **Display:** two aligned rows that share the session columns: readiness 1–5 (dots or short bars, with the
     `READINESS_LEVELS` labels in the table and accessible names) above session volume bars. Do not use a dual-axis
     line chart. Label only the first and last dates under 14 columns at 390 px; full dates go in the table.
   - The summary is factual and makes no causal claim, for example `"14 check-ins, 3 Nov–7 Dec. Average readiness
     3.6 of 5. Sessions rated Good or Great averaged 8,400 kg; the others 7,100 kg."`. Include the group comparison
     only when each group has at least 2 sessions. Table columns: Date, Workout, Readiness, Volume.
   - It loads with the lazy Progress route. Loading uses a fixed-height `LoadingSkeleton`, and an error shows the
     `CardBoundary` fallback.

5. **Copy:** keep new strings in one exported const per feature: training in the new logger file or
   `training/copy.ts`, nutrition in the new diary file, progress in `progress/copy.ts` (additively). List every
   string in `docs/notes/CH-1.md` under `"Copy for content.md"`.

## Tests
Everything in `_feature-common.md`, except as below, plus:
- **Unit (Vitest):**
  - the primitive (`MiniBarChart.test.tsx`): accessible names, null slots, target ticks, the above-target text cue,
    the table toggle and the native table's caption and scopes, the link variant, and keyboard use;
  - `sessionTotals` (volume equals `workoutStats`; a bodyweight exercise uses the workout's body weight, else trend
    weight on that day; warm-ups and deleted sets excluded; null volume);
  - `sessionComparison` (routine-id match, name match, default names excluded, deleted, uncompleted and later
    workouts excluded, at most 5, order, deload marker);
  - `weekStrip` (7 days ending at the day, not logged against 0, partial sums with the incomplete count, per-day
    targets, the above-target difference in kcal and in kJ, future days, numbers-light protein mode);
  - the readiness reader (last 14 by start time, null and deleted excluded, the visibility rule, the group
    comparison threshold).
- **Integration (Vitest + `fake-indexeddb` + Testing Library):**
  - the finish summary shows the comparison for a seeded routine history, hides it without history, and the current
    bar equals the Volume figure;
  - the diary shows 7 columns with the right names, a column links to its day, and in numbers-light no text or
    attribute in the strip contains kcal, kJ, Calories or Energy;
  - the readiness card's visibility rules and its table.
- **E2E (Playwright), new `e2e/charts.spec.ts`** (seed data through the page or a new `e2e/fixtures/charts/`; do not
  edit `e2e/support/`):
  - `[TR-15]` finish the third session of a seeded routine: the comparison shows 2 earlier sessions plus this one,
    and the table matches;
  - `[NU-9]` 7 seeded days with one not logged, one above target and one incomplete: the names match, a column
    opens that day and the strip then ends there, and numbers-light shows protein;
  - `[PR-8]` 3 seeded check-ins show the card and its table; the prompt off with no check-in shows no card.
  - Run at 390×844 and 1440×900, with `expectNoAxeViolations` with the table closed and open. Use light and dark
    themes when UI-theme is in your base; otherwise dark only, and say so in your note.
- **Do not run `npm run ci`, full E2E or coverage runs.** Run targeted checks only, as `AGENTS.md` says:
  - `npx prettier --check` on your files, `npm run lint:changed`, `npm run typecheck`, and the Vitest files you
    touch or add;
  - `npm run build`, then `npm run check:bundle`;
  - `e2e/charts.spec.ts` alone on `--project=desktop-chromium`, plus its `[NU-9]` test on `--project=iphone-webkit`,
    with `--workers=1` (WebKit under `nice -n 10`), each under `timeout`;
  - since you change those screens, re-run `e2e/training-logger.spec.ts`, `e2e/nutrition-diary.spec.ts`,
    `e2e/progress-overview.spec.ts` and `e2e/nutrition-wellbeing.spec.ts` on desktop-chromium, one file per run.

  The coordinator's batch CI through the shared queue runs everything, on all three projects, at the merge gate.
- **Bundle:** the initial-route gzip stays at its base (+0.00 KB, at most +0.05 for rounding). Measure at your base
  and again after each integration merge. Report the gzip size of every lazy chunk you change, before and after.
  The primitive should add under about 2 KB gzip to each route chunk that uses it.

## Allowed paths
- New files: `apps/web/src/ui/MiniBarChart.tsx` (with test); `training/sessionTotals.ts`,
  `training/logger/SessionComparison.tsx`, `training/logger/sessionComparison.ts`, `training/readinessTrend.ts` (or
  similar names); `nutrition/diary/WeekStrip.tsx`, `nutrition/diary/weekStrip.ts`;
  `progress/overview/ReadinessCard.tsx`; their tests; `e2e/charts.spec.ts`; `e2e/fixtures/charts/`.
- Small edits, each listed in `docs/notes/CH-1.md`:
  - `training/logger/FinishSummarySheet.tsx`: the section, plus the shared totals helper;
  - `training/index.ts`: additive exports only;
  - `training/copy.ts`: additive;
  - `nutrition/diary/DiaryPage.tsx`: the strip;
  - `progress/pages/OverviewPage.tsx`, `progress/overview/index.ts`, `progress/copy.ts`;
  - existing E2E specs, only where your change alters a locator they use (for example a second "Volume" text).
- `docs/notes/CH-1.md`, and the shared files in `docs/task-specs/_feature-common.md`.
- Not allowed: `ui/tokens.css`, `ui/ChartContainer.tsx`, `ui/index.ts`, `ui/components.test.tsx`, `packages/core`,
  `db/`, `app/`, `e2e/support/`, root configs, `package.json` / `package-lock.json`.
