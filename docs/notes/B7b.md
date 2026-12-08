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
- `MuscleMap` is wrapped `aria-hidden`; the table next to it is the accessible version. Hover, then keyboard focus, then the selected row drive the map highlight (fix round 1).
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

## Fix round 1 (task_912a38f286aa)

Reviewer verdict was FIX NEEDED (0 blocker, 4 major, 4 minor, 3 nit). All items below are fixed except the one deferral noted. Review items are numbered as in the fix brief.

### Changes and tests

| # | Issue | What changed | Tests |
|---|---|---|---|
| 1 | Water average | `averageWaterMl` is the mean over days with `waterMl > 0`; "Not recorded" if none; shown with `formatVolume` (ml or fl oz). | `trendData.test.ts`; `NutritionDetail.test.tsx` (ml, fl oz, none); E2E `progress-nutrition` "water average counts only the days with water logged" (500 + 1,500 ml reads 1,000 ml) |
| 2 | Warm-up copy | `expenditureWarmup(completeDays, weighIns, daysNeeded)` takes core's `daysNeeded`; when the wait is the longer one it says "Keep logging for N more days", never an empty list. | `expenditureView.test.ts`; `NutritionDetail.test.tsx` |
| 3 | Volume map linked to the table | The map highlight follows hover, then keyboard focus, then the selected row. A map click selects the row (and scrolls it into view); a second click clears it. The map stays `aria-hidden`. Rows carry `aria-selected`. `DataTable` gained selection, `onRowFocus` and a `data-row-key`. Layout is a `SplitPane` at lg and up. | `VolumeDetail.test.tsx` "map and table" (focus, selected, hover wins, click toggles); E2E `progress-volume` focuses the Chest row and expects the chest path stroke to be `var(--focus-ring)`, and not after focus moves to Triceps |
| 4 | Strength gap weeks | `gapWeekLabel(gap)`: `noWeighIn` reads "No weigh-in yet", `noSex` reads "Pick a male or female curve in Targets", `unavailable` reads "The score is not available for this week." The DOTS factor line calls core `dotsScore(1, bw, sex)`. | new `strengthView.test.ts` (12); `StrengthDetail.test.tsx` (sex null, "neither", no weigh-in) |
| 5 | Freshness resets | Resets are serialized on a promise chain, so two quick resets cannot lose one. The Undo is a toast (`variant: 'undo'`), and the inline status block is gone. | `freshnessReset.test.ts` (two quick resets, a reset behind an Undo); `VolumeDetail.test.tsx` (toast pushed, Undo restores); E2E `progress-volume` reset step uses the toast |
| 6 | Micronutrients | The basis is one inline sentence above the table plus a per-row "K of L logged days" line; the "Days with data" column is gone. Over-the-limit uses a neutral cue (no red/warning). | `NutritionDetail.test.tsx` (basis text, row basis, neutral over cue); E2E `micro-basis` text |
| 7 | Formatting | e1RM chart values and summary use `roundKg`/`roundLb` and the summary names the unit; `miToM` replaces 1609.344 in `sessions.ts`; cardio and timed distances use `formatDistance` in the latest session's unit (new `distanceUnit` on a session); a timed exercise with 0 sessions shows the empty state; body card weekly rate has 2 decimals; Iron, Vitamin C and Vitamin D have 1 decimal. | `ExerciseDetail.test.tsx` (kg and lb rounding, mi distance, timed empty state); `sessions.test.ts` (`miToM`, distance unit); `OverviewPage.test.tsx` (2 decimals) |
| 8 | Missing tests | `strengthView.test.ts` added; `getStrengthHistory` recomputes after the catalog loads. | `strengthView.test.ts`, `derived.test.ts` catalog-load test |
| 9 | Layout | Strength (breakdown column), Exercise (chart beside the sessions table) and Nutrition (calories beside macros) are two-column grids at lg and up; DOM order and the 390 px one-column layout are unchanged. The body card says its trend sentence once (the chart summary when there are points, else the lead line). The "Target band" line shows only in Sets mode. The "How the score works" title truncation is left (it comes from `ui/Card`). | Screenshots at 390, 1024 and 1440; `OverviewPage.test.tsx`; E2E overview now asserts "Trend" inside `overview-body` |
| 10 | Nits | `useExerciseSessions` reads through the `[exerciseId+completedAt]` index; the body card uses the latest trend value even when the last weigh-in is older than 90 days; `dateFromDay` replaces `new Date(...T00:00:00)`; the RTS/Epley footnote shows only for exercises that have an e1RM; a missing exercise gets its own "Exercise not found" h1. | `ExerciseDetail.test.tsx` (footnote, not-found h1), `OverviewPage.test.tsx`; E2E `progress-exercise` asserts the not-found h1 |
| 10 (deferred) | `useToday` midnight rollover | **Not done on purpose.** It needs one shared day hook; B7c's and nutrition's hooks are not exported. Left for the polish task. | none |

Behaviour to know: superseded in fix round 2 (an Undo now reverts only its own muscle).

### Story to test map

| Story | Unit / component tests | E2E |
|---|---|---|
| PR-1 Strength Score | `strengthView.test.ts`, `StrengthDetail.test.tsx`, `derived.test.ts` | `progress-strength.spec.ts` (7 per project) |
| PR-2 Exercise detail | `ExerciseDetail.test.tsx`, `sessions.test.ts` | `progress-exercise.spec.ts` (5) |
| PR-3 Volume and freshness | `VolumeDetail.test.tsx`, `freshnessReset.test.ts`, `buckets.test.ts`, `freshness.test.ts` | `progress-volume.spec.ts` (5) |
| PR-4, PR-7 Nutrition trends, "No data" | `NutritionDetail.test.tsx`, `trendData.test.ts` | `progress-nutrition.spec.ts` (13) |
| TG-2 Adaptive expenditure | `expenditureView.test.ts`, `NutritionDetail.test.tsx` | `progress-nutrition.spec.ts` |
| WB-2 Numbers-light | `NutritionDetail.test.tsx`, `OverviewPage.test.tsx` | `progress-nutrition.spec.ts`, `progress-overview.spec.ts` |
| PR-5, PR-6 Overview, body trend, calendar | `OverviewPage.test.tsx`, `buildCalendar.test.ts`, `recentPrs.test.ts` | `progress-overview.spec.ts` (10) |

### `ui/` candidates (not changed here)

- `DataTable` with single selection, row focus callback and a row key (now in `features/progress/DataTable.tsx`).
- A shared `useToday` day hook with a midnight rollover (see the deferral above).

### Checks

| Check | Result |
|---|---|
| prettier on changed files | clean |
| `npm run lint:changed` | clean (72 files) |
| `npm run typecheck` (core, data) and `apps/web` `tsc --noEmit` | clean |
| Vitest `features/progress` | 21 files, 183 tests passed (one test needed `findByRole` for async rows and was rerun: volume 47/47) |
| `npm run build` + `check:bundle` | **initial route 197.22 KB gzip (raw 565.00 KB), PASS, 2.78 KB headroom**; round started at 197.21 KB, so +0.01 KB |
| E2E `desktop-chromium`, one spec per run, `--workers=1` | overview 10, strength 7, exercise 5, volume 5, nutrition 13: all passed (nutrition after fixing the water test to use a past day) |
| E2E `iphone-webkit` | volume 5, nutrition 13, overview 10 (320 reflow and axe): all passed |

### Screenshots (`.shots/B7b/`, gitignored)

`fix1-{overview,strength,volume,volume-freshness,nutrition,exercise}-{390,1024,1440}.png` (18 files). Checked: two columns at 1024 and 1440 for strength, exercise, nutrition and volume; one column at 390. At 1024 the exercise sessions table is narrow (dates wrap) but does not overflow.

### Copy for content.md: changes this round

The "copy.ts" listing below is refreshed to the current file. Changed or new strings:
- `nutrition.expenditureWarmup(completeDays, weighIns, daysNeeded)`: "Keep logging for N more day(s) to unlock adaptive expenditure", or "Log X more complete day(s) [and Y more weigh-in(s)] to unlock adaptive expenditure".
- `nutrition.microBasis(logged)`: "N logged day(s). Each average uses only the days that recorded that nutrient."
- new `nutrition.microRowBasis(known, logged)`: "K of L logged days".
- removed `nutrition.microHeading.basis` ("Days with data").
- new `strength.gapWeekNoSex`: "Pick a male or female curve in Targets" (fix round 2; it was "Set male or female in Targets"); `strength.unavailable` is now also used in the weekly history.
- chart summaries now carry units (kg, lb, min).

## Fix round 2 (task_aa13a0d21512)

Re-review 1 of `b81e35b` said FIX NEEDED (0 blocker, 0 major, 2 minor, 1 nit). This round fixes issues 5, 12 and 13 only.

| # | What changed | Files | Tests |
|---|---|---|---|
| 5 (minor) | An Undo reverts only the muscle its reset touched, and only while that muscle's stored value is still the one this reset wrote. `resetMuscle` now returns `{ previousAt, resetAt }` (the key's previous value, or `undefined`, and the time written); the new `undoMuscleReset(muscle, outcome)` runs inside the same `serialized()` chain, restores or removes only that key, and resolves `false` (writes nothing) when the key no longer holds `resetAt`. `restoreResets` is gone. The toast text is unchanged; the "Restored your previous freshness" toast shows only when the Undo wrote something (after a later reset of the same muscle the newer value stays visible and the Undo does nothing). One limit: if a reset evicted another key at the 64-key cap, Undo does not bring that evicted key back. | `volume/freshnessReset.ts`, `volume/VolumeDetail.tsx` | `freshnessReset.test.ts`: reset A, reset B, Undo A keeps B at 100%; reset A twice, Undo the first changes nothing (and the second Undo goes back to the first time); Undo B then Undo A restores both; Undo puts back the previous time or removes a key that had none; a reset queued behind an Undo; two quick resets |
| 12 (minor) | Table rows are read with `await within(table).findAllByRole('row')` (or `findByRole('row', ...)`, or `waitFor` for a row count), and the body must have rows before the loop. Same fix for the other progress tests that read rows right after `findByRole('grid')`: `StrengthDetail`, `NutritionDetail`, `VolumeDetail`, `ExerciseDetail`, `OverviewPage`. Two flake fixes found while running the folder: the nutrition range test now waits with `waitFor` on `nutrition-days-logged` (the found text node was replaced while the new window loaded), and `VolumeDetail.test.tsx` stubs `Element.prototype.scrollIntoView` for the map-click test (jsdom has none). | the five `*.test.tsx` files above | whole folder passes under the default 2 workers |
| 13 (nit) | `COPY.strength.gapWeekNoSex` is now "Pick a male or female curve in Targets". The tests pin `COPY`, so they follow. The "Copy for content.md" list is updated. | `copy.ts`, this note | `strengthView.test.ts`, `StrengthDetail.test.tsx` |

### Checks

| Check | Result |
|---|---|
| prettier on changed files | clean |
| `npm run lint:changed` | clean |
| `npm run typecheck`, `apps/web` `tsc --noEmit` | clean |
| `npx vitest run apps/web/src/features/progress` (default 2 workers) | 21 files, 186 tests passed |
| `npm run build` + `check:bundle` | **197.22 KB gzip** (raw 565.00 KB), PASS, 2.78 KB headroom; +0.00 KB over 197.22 KB |
| E2E `progress-volume` (one spec per run, `--workers=1`, against the build) | `desktop-chromium` 5 passed, `iphone-webkit` 5 passed |
| E2E `progress-strength` `desktop-chromium` | 7 passed |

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
    gapWeekNoSex: 'Pick a male or female curve in Targets',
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
    /**
     * What the warm-up still needs. `daysNeeded` is core's earliest day if you log food and weigh in every day; when it
     * is the longer wait (or nothing else is missing) the line says how many more days of logging, never an empty list.
     */
    expenditureWarmup: (completeDays: number, weighIns: number, daysNeeded: number) => {
      const days = Math.max(1, Math.ceil(daysNeeded));
      if (days > Math.max(completeDays, weighIns) || (completeDays <= 0 && weighIns <= 0)) {
        return `Keep logging for ${String(days)} more ${days === 1 ? 'day' : 'days'} to unlock adaptive expenditure`;
      }
      const parts: string[] = [];
      if (completeDays > 0) {
        parts.push(`${String(completeDays)} more complete ${completeDays === 1 ? 'day' : 'days'}`);
      }
      if (weighIns > 0) {
        parts.push(`${String(weighIns)} more ${weighIns === 1 ? 'weigh-in' : 'weigh-ins'}`);
      }
      return `Log ${parts.join(' and ')} to unlock adaptive expenditure`;
    },
    expenditureWarmupHeld: (kcal: string) => `Until then your last estimate stays at ${kcal}.`,
    expenditureSuspended:
      'During pregnancy and lactation Castiron uses a published energy formula and does not adapt from weight changes.',
    expenditureIncompleteProfile:
      'Complete your profile (sex, birth month, height, activity) and log a weigh-in to estimate your expenditure.',
    expenditureUnderAge: 'Adaptive expenditure is only calculated for adults.',
    microTitle: 'Micronutrient averages',
    microBasis: (logged: number) =>
      `${String(logged)} logged ${logged === 1 ? 'day' : 'days'}. Each average uses only the days that recorded that nutrient.`,
    microRowBasis: (known: number, logged: number) =>
      `${String(known)} of ${String(logged)} logged days`,
    microHeading: {
      nutrient: 'Nutrient',
      average: 'Average',
      goal: 'Reference',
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
