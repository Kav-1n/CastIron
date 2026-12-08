# B7b: Progress screens (strength score, volume, freshness, trends)

Worktree `b7b-progress`, branch `Kav1n/b7b-progress`, built on B6a's branch (`2fc94e0`). Nothing was merged or cherry-picked.

## Outcome

Everything in `docs/task-specs/B7b.md` is built under `apps/web/src/features/progress/`:

- Routes `/progress` (overview), `/progress/strength`, `/progress/exercise/$id`, `/progress/volume` (freshness and volume modes, `?mode=`, `?week=`), `/progress/nutrition` (`?range=7|30|90`). Strength uses `?range=3m|6m|1y|all`, exercise uses `?metric=` and `?range=`.
- Derived caches `strengthHistory` (one core `strengthScore` per week in a sliding 180-day pass over B6a's `toScoredSets`) and `weeklyVolume`. Freshness is computed at read time and never cached.
- Overview with a Strength card, Volume card, body-trends card, 12-week calendar, Nutrition card and recent PRs. Today card `progress-summary` (`order: 50`).
- Per-card error boundaries (Retry plus a `/diagnostics` link), command-palette links, and the one additive "Full history" link in B6a's `ExerciseHistoryPanel`.
- Adaptive Expenditure card reads `useTdee(day)` from `@/features/targets` (B7c) through `nutrition/expenditureView.ts`. **No `'tdee'` derived key is registered in progress** (grep: only comments mention it).
- No edit in `packages/core`, `db/`, `sync/`, `ui/`, `lib/`, `app/` or any other feature besides the one link. Root `vitest.config.ts` has the `features/progress/**: lines 80` coverage line.

Commits on `Kav1n/b7b-progress` (all pushed): `c33eebf` feat (screens), `bf63019` perf (lazy hub), `e573767` and `d636f2d` unit/component tests, `5fdebae` fix (reset aria-label, week-nav wrap), `e8042a6` E2E specs and fixtures, `2ef2319` perf-guard bound, plus the docs commit for this note.

## Files changed

- `apps/web/src/features/progress/**`: `index.ts`, `routes.tsx`, `lazyPages.tsx` (the lazy hub and `SCREENS` route table), `pages/*`, `chrome.tsx`, `derived.ts`, `search.ts`, `copy.ts`, `copy.nav.ts`, `TodayCard*.tsx`, `strength/`, `volume/`, `exercise/`, `nutrition/`, `overview/`, `test/` helpers, and a unit or component test beside each module.
- `apps/web/src/features/training/components/ExerciseHistoryPanel.tsx`: `FullHistoryLink` only (hard-coded "Full history").
- `e2e/progress-{overview,strength,exercise,volume,nutrition}.spec.ts` and `e2e/fixtures/progress/{records,page}.ts`.
- `vitest.config.ts`: one coverage-threshold line.

## Bundle (coordinator-approved Option A)

The spec capped the initial-route growth at +1.0 KB gzip. Measured `check:bundle` initial route: **189.47 KB (B6a base) → 192.62 KB (+3.15 KB)**, 7.38 KB headroom under the 200 KB budget.

The coordinator chose Option A: keep B6a's `MuscleMap` heat map on `/progress/volume` as the spec requires and accept the cost. Option C (changing `training/`) is out of scope. Reasoning from the coordinator: most of the cost is Vite's preload-dependency lists (about 5.1 KB gzip of integration's initial route), and a project-wide task will trim them in `vite.config.ts`.

Breakdown of the +3.15 KB:

- **1.70 KB floor** (measured with `MuscleMap` stubbed out): `commands` chunk +0.79, `copy.nav` +0.25, `routes-*` +0.18, `targets` +0.10, `dates`/`Shell`/`index` about +0.2 together. This is the cost of registering five routes, the command-palette entries and the Today card on the initial route.
- **1.45 KB from the `training/hosts.tsx` chunk split.** `features/training/hosts.tsx` holds lazy host wrappers with large `__vite__mapDeps` preload lists (5.27 KB raw, 2.03 KB gzip). Rolldown keeps it inside the `commands` chunk until a lazy chunk of another feature imports a value that lives in `hosts`; then it splits `hosts` out as its own initial chunk. The two `hosts` exports my lazy chunks import are `MuscleMap` (volume page) and `ExerciseHistoryPanel` (exercise page). Tried and rejected: a dynamic `import('@/features/training')` made a 2.58 KB `training` chunk, which is worse.

Slimming kept (behaviour matches the spec): the single lazy hub `lazyPages.tsx`, the `SCREENS` route table, and `copy.nav.ts` split from `copy.ts` so eager code imports only the nav strings. `dist/assets/index-*.js` contains none of "Heuristic estimates", "Based on" or "Adaptive expenditure". Eager files import no values from `@castiron/core/schema`, `zod` or `@/db`.

Follow-up: after the `vite.config.ts` preload trimming lands and integration is merged, re-measure. The hosts split costs much less once the preload lists are short. The cleaner fix is to move the lazy wrappers out of `training/hosts.tsx` (B6a/training).

## Decisions and spec-versus-code differences

- **No `validateSearch` on the routes.** The pages parse the same `search.ts` validators and never throw, which keeps the parsers out of the eager route table. An invalid or hand-edited param falls back to its default exactly as `validateSearch` would; E2E hand-edited-URL tests cover every route.
- `ChartContainer` styles series by index only (Trend `--chart-1`, raw weights `pointsOnly`), a deviation from "raw dots `--chart-6`".
- Training stats carry no PR date, so `computeRecentPrs` is local. Training does not export `exerciseToInfo` or `buildTrendWeightLookup`, so `buildExerciseInfo` and `strictTrendLookup` are rebuilt locally.
- `MuscleMap` is wrapped `aria-hidden`; the table next to it is the accessible version. Row hover (not focus) drives the map highlight.
- The sub-nav is a link `<nav>`, not React Aria Tabs. The mode switch is a `SegmentedControl` (React Aria toggle group with role radio): arrow keys move focus, Space selects.
- Freshness is computed at read time and never cached (K15: concurrent resets on two devices can lose one reset).
- An unaligned `?week=` snaps to its containing week; a future week clamps to the current one.
- Thresholds are shown as ratios per 100 to 500 points. Core `strengthLevel` returns the five level keys; there is no "Starter" level. Fewer than 5 of 5 groups reads "Building" with no level.
- The cached strength "today" can be stale across midnight.
- Per-session exercise numbers use the `exerciseStats` load rule.
- The expenditure card is driven by `useTdee` (a `useDerived` key owned by targets).
- The freshness `nowMs` 60 s interval runs in all modes.
- The Overview Nutrition card shows days logged and average protein, never energy. `BodyCard` is hidden in Numbers-light. Numbers-light removes every kcal/kJ and body-weight figure on the Progress screens (E2E-checked).
- `bodyRate` copy uses a U+2212 minus.
- Derived-cache failures render `CardError` through `DerivedGate`; `CardBoundary` handles unexpected render errors. E2E cannot make a card throw, so `CardBoundary` is covered by the `OverviewPage` component test.
- The chunk-load error card uses `ErrorState` ("Try again") plus the diagnostics link.
- `useWeightTrend` (from `@/features/body`) has no error state, so the body card cannot show an error for it.
- Reset buttons: visible text "Reset to 100%", accessible name "Reset to 100%: <muscle>" (WCAG 2.5.3 Label in Name; found by axe in E2E). The week-nav group wraps at 320 px (found by the reflow E2E).
- The 50,000-set `strengthHistory` guard takes about 1.8 s unloaded but about 6 s under coverage on a busy server, so the assertion ceiling is 15 s with a 60 s timeout; it still catches an algorithmic regression.

## Commands and results

- `npm run lint:changed` and `apps/web` `tsc -p tsconfig.json`, plus the e2e `tsc`: clean.
- E2E per spec, `--workers=1`: `desktop-chromium`, `iphone-webkit` and `desktop-webkit` all pass for the five progress specs (strength 7, exercise 5, volume 5, nutrition 11, overview 10 on each project).
- Full gate: see "Full gate" below.

## E2E notes

- Fixtures: `records.ts` builds settings, weigh-ins, sessions (`sessions(specs)` returns workouts, sets, ids), diary days and the real catalog ids (`EX`); `page.ts` has `waitForCatalogReady`, `VIEWPORTS` (390 and 1440 through `setViewportSize`), `PROGRESS_ROUTES` and `scrollsHorizontally`.
- Every spec asserts the PR-1..PR-7, TG-2 and WB-2 behaviours it owns, axe passes at 390 and 1440, hand-edited URLs never crash, and the overview spec checks keyboard paths and a 320 px reflow on all five routes.
- Console-guard allowances: **none**. Only the built-in WebKit cancelled-fetch pattern applies.

## Open issues and follow-ups

- B7c follow-up is done (see "Integration merge and useTdee swap").
- Training should export `exerciseToInfo` and `buildTrendWeightLookup`, and a PR date in its stats, so `buildExerciseInfo` and `computeRecentPrs` here can be deleted.
- Re-home the `training/hosts.tsx` wrappers (see Bundle).
- `useExercise` stays loading until the catalog loads for an unknown `fx:` id, so an unknown `fx:` exercise id on `/progress/exercise/$id` shows the loading state until the catalog has loaded.
- Deleted-exercise edge case (a deleted custom exercise that still has sets) is handled by the same lookups as B6a but was not given its own E2E; worth a look in review.
- `useWeightTrend` has no error state.
- The cached strength "today" can be stale until the next derived recompute.


## Full gate

`heavy.sh timeout 3600 npm run ci` at `8d0ef99` (the first CI attempt stopped at `format:check` because I had not run Prettier; the files were formatted in `8d0ef99`). Stage results of the second run:

- format:check, lint, typecheck: pass.
- test:coverage: **190 files passed, 3260 tests passed, 3 skipped**; every coverage threshold held, including `features/progress/** lines 80`. (One earlier standalone coverage run failed only the 50,000-set timing guard, fixed in `2ef2319`.)
- test:scripts, build, check:bundle: pass (192.62 KB of 200 KB, 7.38 KB headroom).
- e2e: **587 passed, 38 skipped, 2 failed**. The 2 failures are `e2e/shell.spec.ts:133` ("returns focus to opener on Escape and Close for Command Palette", WebKit, `expect(getByLabel('Search commands and actions')).toBeHidden()` fails after Escape) on `iphone-webkit` and `desktop-webkit`.
- audit (run alone, the `&&` chain stopped before it): exit 0 (4 moderate advisories, not mine).

**The `shell.spec.ts:133` failure is not caused by B7b.** Rerun alone with `--workers=1`: `desktop-webkit` passes, `iphone-webkit` fails. On B6a's base commit `2fc94e0` (no B7b code), I built and ran that test on `iphone-webkit` three times: it failed 3 of 3 with the same error. So it already fails on the B6a branch on the iPhone WebKit project (K24 covers `shell.spec.ts` flakes on desktop-webkit only; this looks deterministic on iphone-webkit). I did not touch the palette or the shell. The coordinator should check whether integration at `bb16001` has the same failure.

## Copy for content.md

Every user-visible string of the Progress screens is in `features/progress/copy.ts` and `copy.nav.ts` (verbatim below). The one string outside them is the hard-coded **"Full history"** link text in `apps/web/src/features/training/components/ExerciseHistoryPanel.tsx` (`FullHistoryLink`).

### copy.nav.ts

```ts
export const NAV_COPY = {
  todayCardTitle: 'Progress',
  commands: {
    overview: 'Progress overview',
    strength: 'Strength Score',
    volume: 'Weekly volume',
    freshness: 'Muscle freshness',
    nutrition: 'Nutrition trends',
  },
  chunkError: {
    title: "Progress couldn't load",
    description: 'Your data is still stored on this device. Check your connection and try again.',
    diagnostics: 'Open diagnostics',
  },
} as const;
```

### copy.ts

```ts
/** Core's `strengthLevel` returns these keys; the labels are the only copy. No other level names exist. */
export const LEVEL_LABELS: Readonly<Record<StrengthLevel, string>> = {
  beginner: 'Beginner',
  novice: 'Novice',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  elite: 'Elite',
};

export const MUSCLE_NAMES: Readonly<Record<Muscle, string>> = {
  abdominals: 'Abdominals',
  abductors: 'Abductors',
  adductors: 'Adductors',
  biceps: 'Biceps',
  calves: 'Calves',
  chest: 'Chest',
  forearms: 'Forearms',
  glutes: 'Glutes',
  hamstrings: 'Hamstrings',
  lats: 'Lats',
  'lower-back': 'Lower back',
  'middle-back': 'Middle back',
  neck: 'Neck',
  quadriceps: 'Quadriceps',
  shoulders: 'Shoulders',
  traps: 'Traps',
  triceps: 'Triceps',
};

export const GROUP_LABELS = {
  legs: 'Legs',
  back: 'Back',
  chest: 'Chest',
  shoulders: 'Shoulders',
  arms: 'Arms',
} as const;

export const ANCHOR_LABELS = {
  squat: 'Back Squat',
  bench: 'Bench Press',
  deadlift: 'Deadlift',
  ohp: 'Overhead Press',
  pullup: 'Pull-Up',
  row: 'Barbell Row',
  curl: 'Barbell Curl',
} as const;

export const COPY = {
  ...NAV_COPY,
  pageTitle: 'Progress',
  subNavLabel: 'Progress sections',
  nav: {
    overview: 'Overview',
    strength: 'Strength Score',
    volume: 'Volume & Freshness',
    nutrition: 'Nutrition',
    targets: 'Targets',
  },
  back: { progress: 'Progress', train: 'Exercise details' },
  loading: 'Loading your progress',
  estimateBadge: 'Heuristic estimates',
  seeDetails: 'See details',
  openTargets: 'Open Targets',
  cardError: {
    title: (name: string) => `${name} couldn't load`,
    description:
      'Your data is still stored on this device. Retry, or open diagnostics to see what happened.',
    retry: 'Retry',
    diagnostics: 'Open diagnostics',
  },
  range: {
    label: 'Time range',
    threeMonths: '3M',
    sixMonths: '6M',
    oneYear: '1Y',
    all: 'All',
    days7: '7D',
    days30: '30D',
    days90: '90D',
  },
  strength: {
    cardTitle: 'Strength Score',
    pageTitle: 'Strength Score',
    summaryBuilding: (score: number, scored: number) =>
      `${String(score)} · Building · ${String(scored)}/5 groups`,
    summaryLevel: (score: number, level: string) => `${String(score)} · ${level}`,
    buildingHint:
      'Train every group to see your level. A group you have not trained counts as 0, so adding one never lowers your score.',
    noWeighInTitle: 'No weigh-in yet',
    noWeighIn:
      'The Strength Score normalises each lift by your body weight, so it needs one weigh-in.',
    logWeighIn: 'Log a weigh-in',
    noSexTitle: 'Strength Score needs a male or female curve',
    noSex:
      'The DOTS polynomials that normalise lifts by body weight exist for a male or a female curve. Set the one you want to use in Targets and the score will appear.',
    noLiftsTitle: 'No scored lifts yet',
    noLifts: 'Log a working set of any of these lifts and your score starts building:',
    unavailable: 'The score is not available for this week.',
    gapWeek: 'No weigh-in yet',
    chartTitle: 'Strength Score over time',
    chartSeries: 'Strength Score',
    chartEmpty: 'Log a few weeks of lifts and a weigh-in to plot your Strength Score.',
    chartSummary: (first: number, last: number, weeks: number) =>
      weeks <= 1
        ? `Strength Score ${String(last)} this week.`
        : `Strength Score ${first === last ? `stayed at ${String(last)}` : `went from ${String(first)} to ${String(last)}`} over ${String(weeks)} weeks.`,
    breakdownTitle: 'Strength by group',
    groupNotTrained: 'Not trained yet',
    groupScore: (score: number) => `${String(score)} of 600`,
    anchorLine: (name: string, score: number) => `${name}: ${String(score)}`,
    bestE1rm: 'Best e1RM',
    dotsFactor: 'Body-weight factor',
    normalised: 'Normalised by your body weight',
    contributing: 'Contributing lifts',
    noContributing: 'No contributing lifts logged yet',
    explainTitle: 'How the score works',
    explainIntro:
      'Each anchor lift is converted to an estimated one-rep max (e1RM), divided by a body-weight factor from the DOTS polynomial, and compared with strength standards for your sex. These are heuristic estimates, not a test of anything.',
    explainDecay: (graceDays: number, weeklyPct: number, floorPct: number, windowDays: number) =>
      `A lift counts in full for ${String(graceDays)} days, then loses ${String(weeklyPct)}% a week down to ${String(floorPct)}% of its value, and drops out after ${String(windowDays)} days. The score follows what you can do now.`,
    explainKx:
      'Variations of an anchor lift count at a fraction of it (the kx factor), so a dumbbell press feeds the bench score at a discount.',
    explainGroups: (weights: string) =>
      `Five groups (Legs, Back, Chest, Shoulders, Arms) each score 0 to 600 and count in your overall score as ${weights}. A group you have not trained counts as 0.`,
    bandsTitle: 'Levels',
    bandsHeading: { level: 'Level', range: 'Score' },
    bandRange: (from: number, to: number) => `${String(from)}–${String(to)}`,
    bandsNote: 'A level shows once all five groups have a score. Until then you see Building.',
    thresholdsTitle: 'Strength standards',
    thresholdsIntro:
      'The ratio of your estimated one-rep max to body weight (adjusted for body size) that earns each score on a lift.',
    thresholdsFor: (sex: string) => `Standards for the ${sex} curve`,
    thresholdsBoth: 'No sex set yet, so both curves are shown',
    thresholdsHeading: { lift: 'Lift', points: (n: number) => `${String(n)} points` },
    male: 'Male',
    female: 'Female',
    multiple: (ratio: string) => `${ratio}×`,
    historyTitle: 'Weekly history',
    tableWeek: 'Week ending',
    tableScore: 'Score',
    tableGroups: 'Groups scored',
  },
  exercise: {
    notFoundTitle: 'Exercise not found',
    notFound: "This exercise isn't in your library any more. Its logged sets are still stored.",
    back: 'Back to Progress',
    pageTitle: (name: string) => name,
    info: 'Exercise info',
    prTitle: 'Personal records',
    bestE1rm: 'Best e1RM',
    est: 'est.',
    heaviest: 'Heaviest set',
    bestVolume: 'Best set volume',
    bestDuration: 'Longest duration',
    bestDistance: 'Longest distance',
    repMaxes: 'Best load at each rep count',
    repMaxesToggle: 'Best load at 1–12 reps',
    repMaxesEmpty: 'No rep records yet',
    repLabel: (reps: number) => `${String(reps)} ${reps === 1 ? 'rep' : 'reps'}`,
    metricLabel: 'Chart metric',
    metrics: { e1rm: 'e1RM', topSet: 'Top set', volume: 'Volume' },
    chartTitle: (metric: string) => `${metric} over time`,
    chartEmpty: 'Log a completed session to start your history.',
    oneSession: 'Log 2 sessions to plot a trend line',
    chartSummary: (metric: string, first: string, last: string, sessions: number) =>
      `${metric}: ${first === last ? last : `${first} to ${last}`} across ${String(sessions)} sessions.`,
    chartSummaryOne: (metric: string, value: string) => `${metric}: ${value} in your one session.`,
    footnote:
      'e1RM is an estimate: RTS tables for sets of 1–10 reps at RIR, Epley otherwise. It is a guide, and it moves with how hard each set was.',
    sessionsTitle: 'Sessions',
    sessionsEmpty: 'No completed sessions yet',
    colDate: 'Date',
    colWorkout: 'Workout',
    colSets: 'Sets',
    colReps: 'Reps',
    colLoad: 'Best load',
    colBestTime: 'Longest',
    colTopSet: 'Top set',
    colBest: 'Best e1RM',
    colVolume: 'Volume',
    openWorkout: (name: string) => `Open workout ${name}`,
    sets: (n: number) => `${String(n)} ${n === 1 ? 'set' : 'sets'}`,
    noWeighIn: 'No weigh-in yet, so body-weight lifts cannot show a load.',
    metricUnavailable: 'No loads for this metric yet',
    durationUnit: 'min',
  },
  volume: {
    pageTitle: 'Volume & Freshness',
    modeLabel: 'View',
    modes: { volume: 'Weekly volume', freshness: 'Freshness (est.)' },
    weekLabel: 'Week',
    prevWeek: 'Previous week',
    nextWeek: 'Next week',
    thisWeek: 'This week',
    heading: {
      muscle: 'Muscle',
      sets: 'Hard sets',
      band: 'Against 6–20',
      fresh: 'Fresh (est.)',
      action: 'Reset',
    },
    emptyTitle: 'No sets this week yet',
    empty: 'Complete working sets this week to see volume by muscle',
    emptyWeek: 'No working sets were logged this week',
    legendTitle: 'Legend',
    legend: {
      0: 'None',
      1: 'Under 6 sets',
      2: '6 to 10 sets',
      3: '10 to 20 sets',
      4: 'More than 20 sets',
    },
    targetBand: 'Target band: 6–20 hard sets',
    inBand: 'In the 6–20 band',
    belowBand: 'Below the 6–20 band',
    aboveBand: 'More volume, diminishing returns',
    sets: (n: string) => `${n} sets`,
    setsOne: '1 set',
    summary: (sets: string, inBand: number) =>
      `${sets} hard sets · ${String(inBand)} ${inBand === 1 ? 'muscle' : 'muscles'} in 6–20`,
    summaryNone: 'No hard sets this week',
    method:
      'Hard sets count working sets within 4 reps of failure. A muscle trained as a secondary mover counts half a set.',
    freshnessBanner:
      'Estimated recovery — exponential decay model based on recent hard sets. Reset any muscle that feels ready.',
    freshnessValue: (pct: number) => `${String(pct)}% fresh (est.)`,
    freshnessTitle: 'Estimated freshness',
    freshnessTableLabel: 'Estimated freshness by muscle',
    freshnessLegend: {
      0: 'Fully fresh',
      1: '76 to 99% fresh',
      2: '51 to 75% fresh',
      3: '26 to 50% fresh',
      4: '25% fresh or less',
    },
    resetLabel: 'Reset to 100%',
    resetAria: (muscle: string) => `Reset to 100%: ${muscle}`,
    resetDone: (muscle: string) => `Reset ${muscle} to 100% fresh`,
    undo: 'Undo',
    undone: 'Restored your previous freshness',
    resetFailed: "Couldn't save that reset. Your freshness estimates are unchanged. Try again.",
    undoFailed: "Couldn't undo that reset. Try again.",
    mapLabel: 'Muscle map',
    tableLabel: 'Hard sets and freshness by muscle',
  },
  nutrition: {
    pageTitle: 'Nutrition trends',
    rangeLabel: 'Days shown',
    emptyTitle: 'Not enough food logged yet',
    empty: 'Log at least 3 days of food to see nutrition trends',
    logFood: 'Open the food diary',
    daysLogged: (logged: number, range: number) =>
      `${String(logged)} of ${String(range)} days logged`,
    caloriesTitle: 'Daily calories vs target',
    caloriesIntake: 'Calories',
    caloriesTarget: 'Target',
    caloriesSummary: (average: string, target: string | null) =>
      target === null
        ? `Average ${average} per logged day.`
        : `Average ${average} per logged day, against a target of ${target}.`,
    macrosTitle: 'Macro split over time',
    macroProtein: 'Protein',
    macroCarbs: 'Carbs',
    macroFat: 'Fat',
    macrosSummary: (p: string, c: string, f: string) =>
      `Average per logged day: protein ${p}, carbs ${c}, fat ${f}.`,
    chartEmpty: 'Log a few days of food to plot this chart.',
    averagesTitle: 'Daily averages',
    energy: 'Energy',
    protein: 'Protein',
    carbs: 'Carbs',
    fat: 'Fat',
    fiber: 'Fibre',
    water: 'Water',
    perDay: 'per logged day',
    notRecorded: 'Not recorded',
    expenditureTitle: 'Adaptive expenditure',
    expenditureUnit: 'kcal/day',
    expenditureConfidence: {
      adaptive: 'Estimated from your intake and weight trend over recent weeks.',
      bounded: 'Estimated from your profile, adjusted a little by your recent weight trend.',
    },
    expenditureWarmup: (days: number, weighIns: number) => {
      const parts: string[] = [];
      if (days > 0) parts.push(`${String(days)} more complete ${days === 1 ? 'day' : 'days'}`);
      if (weighIns > 0)
        parts.push(`${String(weighIns)} more ${weighIns === 1 ? 'weigh-in' : 'weigh-ins'}`);
      return `Log ${parts.join(' and ')} to unlock adaptive expenditure`;
    },
    expenditureWarmupHeld: (kcal: string) => `Until then your last estimate stays at ${kcal}.`,
    expenditureSuspended:
      'During pregnancy and lactation Castiron uses a published energy formula and does not adapt from weight changes.',
    expenditureIncompleteProfile:
      'Complete your profile (sex, birth month, height, activity) and log a weigh-in to estimate your expenditure.',
    expenditureUnderAge: 'Adaptive expenditure is only calculated for adults.',
    microTitle: 'Micronutrient averages',
    microBasis: (known: number, logged: number) =>
      `Based on ${String(known)} of ${String(logged)} logged days`,
    microHeading: {
      nutrient: 'Nutrient',
      average: 'Average',
      goal: 'Reference',
      basis: 'Days with data',
    },
    microNoData: 'No data',
    microNoRefs: 'Add your birth month and sex in Targets to compare with reference values.',
    microOver: 'Above the upper limit',
    microGoalAtLeast: (v: string) => `at least ${v}`,
    microUpperAtMost: (v: string) => `up to ${v}`,
    microFootnote:
      'Foods without a label for a nutrient leave it out of that day. Missing never counts as zero. Reference values are general guides, not medical advice.',
    micro: {
      sodiumMg: 'Sodium',
      potassiumMg: 'Potassium',
      calciumMg: 'Calcium',
      ironMg: 'Iron',
      vitaminDMcg: 'Vitamin D',
      vitaminCMg: 'Vitamin C',
      cholesterolMg: 'Cholesterol',
      sugarsG: 'Sugars',
      addedSugarsG: 'Added sugars',
      satFatG: 'Saturated fat',
      transFatG: 'Trans fat',
    },
    numbersLightNote: 'Energy figures are hidden while Numbers-light is on.',
  },
  overview: {
    strengthCard: 'Strength Score',
    volumeCard: 'Weekly volume',
    nutritionCard: 'Nutrition, last 7 days',
    bodyCard: 'Body trends',
    calendarCard: 'Last 12 weeks',
    strengthEmpty: 'Log a weigh-in and a few lifts to see your Strength Score.',
    volumeEmpty: 'Complete working sets this week to see volume by muscle',
    nutritionEmpty: 'Log at least 3 days of food to see nutrition trends',
    nutritionLine: (logged: number, protein: string | null) =>
      protein === null
        ? `${String(logged)} of 7 days logged`
        : `${String(logged)} of 7 days logged · protein ${protein} per day`,
    bodyEmpty: 'Log a weigh-in and Castiron will draw your trend here.',
    bodyChartTitle: 'Weight trend',
    bodyTrend: 'Trend',
    bodyWeight: 'Weight',
    bodyRate: (sign: '+' | typeof MINUS_SIGN | '', amount: string, unit: string) =>
      sign === '' ? 'no change per week' : `${sign}${amount} ${unit} per week`,
    bodySummary: (trend: string, rate: string | null) =>
      rate === null ? `Trend ${trend}` : `Trend ${trend}, ${rate}`,
    bodyLatestMeasure: (label: string, value: string, date: string) =>
      `Latest ${label}: ${value} (${date})`,
    bodyLink: 'Open Body',
    calendarSummary: (days: number, weeks: number) =>
      days === 0
        ? `No workouts in the last ${String(weeks)} weeks.`
        : `${String(days)} ${days === 1 ? 'day' : 'days'} with a workout in the last ${String(weeks)} weeks.`,
    calendarLabel: 'Workout days, last 12 weeks',
    calendarTableToggle: 'Show as a table',
    calendarDay: (label: string, count: number) =>
      count === 0
        ? `${label}: no workout`
        : `${label}: ${String(count)} ${count === 1 ? 'workout' : 'workouts'}`,
    calendarTable: { week: 'Week of', days: 'Days trained', workouts: 'Workouts' },
    recentPrs: 'Recent personal records',
    recentPrsEmpty: 'No personal records yet',
    prLine: (name: string, value: string) => `${name}: ${value}`,
    prEst: 'est.',
  },
  today: {
    empty: 'Open Progress to see your trends.',
    strength: (line: string) => `Strength ${line}`,
    volume: (line: string) => line,
    open: 'Open Progress',
  },
  body: {
    kinds: {
      weight: 'Weight',
      bodyFat: 'Body fat',
      waist: 'Waist',
      hips: 'Hips',
      chest: 'Chest',
      neck: 'Neck',
      arm: 'Arm',
      thigh: 'Thigh',
      calf: 'Calf',
    },
  },
} as const;
```

## Integration merge and useTdee swap (task_30b92c7f3705)

**Merge.** `git merge --no-ff Kav1n/feat-fitness-nutrition-app` (`656ece0`) into b7b-progress as `6057fab`. It brings B7c, B6a fix round 3, B5b-1, B5b-2, B5c, K24-shell (`ed948f1`) and the test-timeout change `38a89a3`. **No conflicts**, so nothing needed a behaviour choice.

**Deliverable 2 (commit `94e6717`).**
- Deleted `nutrition/adaptiveExpenditure.ts`, its test and `nutrition/useAdaptiveExpenditure.ts`.
- Added `nutrition/expenditureView.ts` (`describeExpenditure(tdee, ageYears)`, pure) and its test (5 tests). View kinds map from `useTdee` as follows:
  - `null` -> `incompleteProfile` (B7a1 line plus an "Open Targets" `/targets` link);
  - age under 18 -> `underAge`, checked **before** null, because core `bmr` returns null under 18 and `useTdee` is then null too;
  - `status: 'suspended'` -> pregnancy and lactation formula note;
  - `status: 'hold'` -> warm-up progress (`TDEE_RULE`, coverage and days needed);
  - `status: 'estimated'` -> estimate ± sd.
- `ExpenditureCard` returns null in Numbers-light (so `useTdee` never runs there), otherwise wraps `ExpenditureLive` in its own `CardBoundary`. `DerivedGate` gives the loading skeleton, or the error card with Retry that remounts only this card.
- Copy: `expenditureIncompleteProfile` replaces `expenditureNeedsProfile` and `profileGaps`/`profileGapsFallback` (the "Copy for content.md" excerpt above is updated). The test ids are unchanged.
- Tests: `NutritionDetail.test.tsx` gained cases for profile-complete-without-weigh-in, under 18 and pregnancy/lactation; `e2e/progress-nutrition.spec.ts` uses the new sentence.
- No `'tdee'` derived key is registered in progress.

**Checks.**

| Check | Result |
|---|---|
| prettier on changed files | clean |
| `npm run lint:changed` | clean |
| `npm run typecheck` | clean |
| Vitest `features/progress` + `features/targets` | 37 files, 322 tests passed |
| `npm run build` + `check:bundle` | **initial route 197.21 KB gzip (raw 565.00 KB), PASS, 2.79 KB headroom** against 200 KB |
| E2E `desktop-chromium`, one spec per run, `--workers=1` | strength 7, exercise 5, volume 5, nutrition 11, overview 10: all passed |
| E2E `iphone-webkit` `progress-nutrition` | 11 passed |
| E2E `iphone-webkit` `shell.spec.ts` | 17 passed (K24 fix confirmed; `:133` passes) |

**Bundle.** Before this merge it was 192.62 KB. I did not measure integration alone, so I cannot split the +4.59 KB between integration and this swap; the coordinator compares against batch 2.

**Remaining follow-ups for the polish task:** training should export `exerciseToInfo` and `buildTrendWeightLookup` and a PR date in its stats; re-home the `training/hosts.tsx` wrappers.
