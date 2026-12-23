# Batch 20 pre-merge checks

Local merges on `Kav1n/batch-20` from `90f587f0`. All ten author tips were ancestors of the pinned review tips.

- 583ce279 Merge Kav1n/clock-parse-review (a52e8e20) into batch 20: CLOCK-PARSE
- a553bf65 Merge Kav1n/wipe-xtab-review (e8325d1a) into batch 20: WIPE-XTAB
- d432c73a Merge Kav1n/test-fd9-type-review (319aa55f) into batch 20: TEST-FD9-TYPE
- 59089af9 Merge Kav1n/k99-ready-review (f640c969) into batch 20: K99-READY
- 4eaed230 Merge Kav1n/pal-note-review (5cd18d56) into batch 20: PAL-NOTE
- bf030aa6 Merge Kav1n/catalog-notice-review (1f560aec) into batch 20: CATALOG-NOTICE
- 04806771 Merge Kav1n/perf-k96c-review (ef531896) into batch 20: PERF-K96C
- 345850da Merge Kav1n/perf-k96d-review (a38a753c) into batch 20: PERF-K96D
- bec3a013 Merge Kav1n/perf-chunks-review (5ff5e27a) into batch 20: PERF-CHUNKS
- ea05c801 Merge Kav1n/wipe-epoch-review (66d1d43e) into batch 20: WIPE-EPOCH

## Conflicts

- In apps/web/vite.config.ts, kept PERF-CHUNKS groups and added catalogExerciseList and versionedRead to schema-zod.
- In OnboardingPage.tsx, retained PROFILE_STEP_INTRO, the transition timeout and suspense fallback. Removed the unused LoadedOnboarding import and kept writeInitial.
- No other conflicts.

## Checks

Port 4964. Logs in the worktree under `.shots/b20/`.

Changed-file Prettier passed after excluding deleted paths (the first invocation included two deleted catalogBanner files). Incremental typecheck and LINT_BASE=90f587f0 npm run lint:changed passed (83 files).

### Full checks, 2026-12-22 UTC

Each CI step ran separately through the shared queue, under timeout and private D-Bus. Full format:check, check:case,
lint and typecheck passed. test:coverage passed (355 files, 5,252 passed, 3 skipped by the suite). test:scripts
passed 54/54. Build, check:bundle and perf:chunks passed. Audit passed at the configured high threshold with four
moderate findings (glob, minimatch and the workbox-build/vite-plugin-pwa chain). No dependency changes.

The three full Playwright runs used one fixture production build at 6f7dbcc1, two workers, zero retries and no test
filters beyond project selection. Counts below are the original runs, including the suite's own skips. All exited 1.

| Project | Passed | Skipped | Failed | Time |
|---|---:|---:|---:|---:|
| desktop-chromium | 720 | 13 | 4 | 25.8 min |
| iphone-webkit | 644 | 91 | 2 | 36.0 min |
| desktop-webkit | 638 | 96 | 3 | 33.0 min |

### Failure investigation

Each isolated run used the whole spec. Base comparisons used a fresh production build detached at 90f587f0.
Commit c44aad37 changed only the two affected test fixtures/selectors. The corrected specs ran against a fresh
batch build. Full project counts above have not been adjusted or replaced by isolated results.

- onboarding-footer:149,307 failed on all three projects and repeated alone (7 passed, 2 failed each).
  Base passed 9/9 on each. Boot discarded the seeded draft without matching epochs, removing the target calculation
  and leaving Next disabled. Seed both epoch keys as in onboarding-flow. All three projects then passed 9/9.
- nav-back:213 on Chromium opened routines instead of history, repeated alone (13 passed, 4 skipped, 1 failed).
  Base passed 14 with 4 skipped. Two links say See all. Require the History href alongside the accessible name
  instead of choosing the first match. Corrected spec passed 14 with 4 skipped.
- nutrition-layout:435 Chromium F3 measured a 536 px skeleton against a 942 px loaded card at 200% text
  (43.1% difference, limit 15%). Three isolated runs each passed 15/15. Timing flake. B16-FOOD documents the
  assertion, but no prior record of this exact flake was found. K104 concerns a different test.
- a11y/reflow:447 desktop WebKit reported a ResizeObserver loop with undelivered notifications. Alone the same
  page error moved to :251 (7 passed, 1 failed). Base passed 8/8. Two further isolated runs each passed 8/8
  with unchanged app code. Intermittent, still unresolved. SEGCTRL-RO covers related errors, without establishing
  the cause here. Capture the route and observer on recurrence. The page-error guard remains intact.

After the test changes, Prettier, lint:changed (85 files) and typecheck passed. After the detached comparisons
the original ignored data was restored and the final fixture build, check:bundle and perf:chunks passed again.
A separate traversal of static relative imports using es-module-lexer found no cycles across 206 built JS assets.

## Strict performance

The single-slot queue was empty and the worktree clean. Ran heavy.sh timeout 7200 dbus-run-session --
scripts/perf/strict-run.sh on the merged build at 02:51 UTC (load 1.70) and once on detached 90f587f0 at
03:20 (load 1.30). Both built 13,390 foods, passed data:check-dist and restored fixtures. Base exited 0.
Batch exited 1 in step 6 when Chromium 1× waited 5 seconds for the Added toast (interactions.perf.ts:390).
The 4× case completed. Preserved its result and the timeout trace. With the queue empty at load 1.60, rebuilt
the full catalog and resumed only the missing perf:interactions cases under strict mode and private D-Bus,
using the original 600 s timeouts, 20 samples and budgets. Chromium 1× and both WebKit runs completed.
The toast timeout did not repeat. This is a combined measurement, not an uninterrupted green script run.
Logs and JSON are under .shots/b20/{batch-strict,batch-resume,base-strict,batch-q4,base-q4,toast-failure}.

### Bundle

Initial gzip was 185.03 KB vs base 184.23 (cap 200), preload lists 0.11 KB on both (cap 1), 11 initial
chunks on both (caps 12 and 13 respectively). Today cards had 5/6 reachable lazy chunks, depth 3/4, zero
static importers or cycles, one initial dynamic import and zero lazy dynamic hops. The reviewed grouping passed.

| Batch closure | Gzip KB | Cap KB |
|---|---:|---:|
| ActiveWorkoutSlot | 0.74 | 2.00 |
| SyncBadge | 2.49 | 2.90 |
| SidebarSyncBadge | 2.90 | 3.35 |
| TodaySyncBadge | 2.93 | 3.40 |
| MoreHub | 7.08 | 8.50 |
| SettingsHost | 3.78 | 4.80 |
| AboutPage | 4.72 | 6.00 |
| GeneralSettingsSection | 68.02 | 78.00 |
| PrivacySettingsSection | 63.47 | 73.00 |
| StorageSettingsSection | 63.21 | 73.00 |
| LicensesPage | 73.54 | 85.00 |
| DiagnosticsPage | 138.46 | 158.00 |
| engine | 60.76 | 70.00 |

### Full-catalog timings in milliseconds

LCP is the median of five runs per case in each pass. Search uses 240 queries. Other budgeted latencies are p95.
C = desktop Chromium, I = iPhone WebKit, W = desktop WebKit. The 4× and startup rows are informational.

| Measurement | Batch | Base | Target |
|---|---:|---:|---|
| lcp A-cold | 971.92 | 959.44 | < 2000 |
| lcp A-warm | 402.48 | 450.04 | < 2000 |
| lcp B-cold | 921.62 | 918.92 | < 2000 |
| lcp B-warm | 139.24 | 146.54 | < 2000 |
| lcp-run2 A-cold | 947.51 | 965.72 | < 2000 |
| lcp-run2 A-warm | 465.51 | 413.44 | < 2000 |
| lcp-run2 B-cold | 922.09 | 920.04 | < 2000 |
| lcp-run2 B-warm | 129.54 | 150.04 | < 2000 |
| C search | 6.2 | 6.8 | < 50 |
| C diaryOfDay | 1.2 | 1.4 | < 50 |
| C setsOfWorkout | 2.3 | 2.6 | < 50 |
| C diaryLast7Days | 6.6 | 7.6 | < 50 |
| C latestBodyMetric | 0.4 | 0.6 | < 50 |
| C setsOfExerciseByDate | 9.1 | 10.4 | < 50 |
| C todayWaterLogs | 0.4 | 0.4 | < 50 |
| C todayDayStatus | 0.3 | 0.3 | < 50 |
| C todayDayTargets | 0.8 | 0.9 | < 50 |
| C todayNutritionDailyCached | 0.7 | 0.7 | < 50 |
| C todayActiveWorkouts | 0.3 | 0.4 | < 50 |
| C todaySettingsAndTargets | 0.3 | 0.3 | < 50 |
| C setsOfExerciseAllTime | 74.3 | 79.7 | reference |
| C tickSet | 75.3 | 136 | < 100 |
| C tickSetPersistIdb | 54.8 | 118.5 | < 100 |
| C logRecentFood | 80.7 | 69 | < 100 |
| C switchTabs | 24.9 | 27.3 | < 100 |
| C openAddFood | 31.1 | 66.1 | < 100 |
| C openNumberPad | 22.2 | 24.1 | < 100 |
| C-4x tickSet | 254.3 | 372.1 | info, < 100 |
| C-4x tickSetPersistIdb | 141.7 | 289.6 | info, < 100 |
| C-4x logRecentFood | 348.2 | 545.5 | info, < 100 |
| C-4x switchTabs | 110.2 | 178.9 | info, < 100 |
| C-4x openAddFood | 124.6 | 142.2 | info, < 100 |
| C-4x openNumberPad | 96.4 | 128.5 | info, < 100 |
| C cold startup | 1142.1 | 1130 | report only |
| C warm startup | 526.3 | 563.1 | flag > 1000 |
| I search | 6 | 8 | < 50 |
| I diaryOfDay | 2 | 2 | < 50 |
| I setsOfWorkout | 3 | 4 | < 50 |
| I diaryLast7Days | 7 | 8 | < 50 |
| I latestBodyMetric | 1 | 1 | < 50 |
| I setsOfExerciseByDate | 12 | 12 | < 50 |
| I todayWaterLogs | 1 | 1 | < 50 |
| I todayDayStatus | 1 | 1 | < 50 |
| I todayDayTargets | 1 | 1 | < 50 |
| I todayNutritionDailyCached | 1 | 1 | < 50 |
| I todayActiveWorkouts | 1 | 1 | < 50 |
| I todaySettingsAndTargets | 1 | 1 | < 50 |
| I setsOfExerciseAllTime | 70 | 73 | reference |
| I tickSet | 82 | 153 | < 100 |
| I tickSetPersistIdb | 39 | 120 | < 100 |
| I logRecentFood | 78 | 84 | < 100 |
| I switchTabs | 52 | 88 | < 100 |
| I openAddFood | 80 | 68 | < 100 |
| I openNumberPad | 46 | 50 | < 100 |
| I cold startup | 1804 | 1920 | report only |
| I warm startup | 1236 | 1288 | flag > 1000 |
| W diaryOfDay | 2 | 2 | < 50 |
| W setsOfWorkout | 3 | 3 | < 50 |
| W diaryLast7Days | 7 | 8 | < 50 |
| W latestBodyMetric | 1 | 1 | < 50 |
| W setsOfExerciseByDate | 11 | 11 | < 50 |
| W todayWaterLogs | 1 | 1 | < 50 |
| W todayDayStatus | 1 | 1 | < 50 |
| W todayDayTargets | 1 | 1 | < 50 |
| W todayNutritionDailyCached | 1 | 2 | < 50 |
| W todayActiveWorkouts | 1 | 1 | < 50 |
| W todaySettingsAndTargets | 1 | 1 | < 50 |
| W setsOfExerciseAllTime | 70 | 72 | reference |
| W tickSet | 81 | 132 | < 100 |
| W tickSetPersistIdb | 59 | 90 | < 100 |
| W logRecentFood | 147 | 149 | < 100 |
| W switchTabs | 78 | 98 | < 100 |
| W openAddFood | 95 | 106 | < 100 |
| W openNumberPad | 34 | 41 | < 100 |
| A-cold firstCardPaintedMs | 5048.8 | 5141.4 | report only |
| A-cold allCardsPaintedMs | 5271.4 | 5401.3 | report only |
| B-cold firstCardPaintedMs | 4631.5 | 4664.4 | report only |
| B-cold allCardsPaintedMs | 4673.9 | 4724.4 | report only |

### Interpretation

- The only batch 1× miss was desktop WebKit logRecentFood (147 vs base 149). Base also missed tickSet on
  all projects, set persistence on C and I, and openAddFood on W. Both flagged iPhone warm startup.
  At 4× only openNumberPad met the reference on batch, and none met it on base.
- K96 qualifies for the quiet full-catalog run. The merged build used the official interaction runner on the
  two-year profile (20,064 sets), 20 first saves, 5 ms polling, loads 1.16/2.13/4.38, all marked counted.
  Set persistence p95 was 54.8/39/59 ms vs base 118.5/120/90 ms. All three batch maxima were also under 100 ms
  (81.4/45/80). The 4× result is informational. Linux WebKit is not a physical iPhone.
- Investigate the toast timeout and desktop WebKit food logging separately. These comparisons use the same
  host and make no regression claim from older server timings. No budget, test timeout or sample count changed.

## Follow-up: desktop WebKit ResizeObserver error and the Added toast (2026-12-22)

Logs, traces and the throwaway probe are under `.shots/b20/ro/`. Port 4964, heavy runs through the shared queue.

### Rate: batch against base

`e2e/a11y/reflow.spec.ts`, desktop-webkit, `--repeat-each=12 --retries=0 --workers=2`, one build each, run back to
back. Batch (5e30d806): 1 failed, 95 passed (`:447`). Base (90f587f0): 1 failed, 95 passed (`:251`). Same page error.
So the error predates batch 20: it was seen on base directly. 1 against 1 cannot show whether the batch changes how
often it happens. `MiniBarChart`, the cause below, was not changed by batch 20.

### Cause

- Route `/progress`, the readiness chart (`MiniBarChart`, multi-band, `edgeLabelsOnly="auto"`), seen at 320 px. Both
  saved rate traces put the error on `/progress`.
- The chart observed its own root to measure its width. It first renders at width 0 with a label under every column,
  then re-renders with the first and last label only, which changes the root's height.
- A probe (init script wrapping `ResizeObserver`, loading `/progress` 12 times in each of 30 tests) caught the error
  in the frame of this observer's first delivery. In the run that compared exact sizes, all 10 captures showed the
  same thing: the entry reported the root at 270 x 290.19 while the layout in the callback was already 308.19. That
  leaves a change at the observer's own depth, which cannot be delivered in the same pass. Why WebKit reports the
  older height is not established.
- Probe runs before the fix: 15, 10, 20 and 7 captures in 360 loads each. A fifth run that read layout on every
  animation frame caught none, so the probe itself can hide the error.

### Fix

`MiniBarChart` now observes a zero-height, absolutely positioned child as wide as the chart. Its size does not change
when the chart's height does.

- New `e2e/progress-chart-ro.spec.ts` grows the chart from inside a deeper ResizeObserver callback. Before the fix it
  failed on all three projects with this error; after it, it passes on all three.
- Same probe after the fix: 0 captures in 360 loads.
- No page-error allowance or guard changed.

After the fix, on a fresh build:

- Reflow spec, desktop-webkit, 12 repeats: 96 passed, 0 failed. With 1 failure in 96 before, this alone is weak
  evidence; the deterministic test and the probe counts carry the result.
- `progress-chart-ro`, `progress-overview`, `charts`, `nutrition-diary`, `nutrition-layout`, `ui-refresh-today`,
  `a11y/reflow`, `theme`, `journeys/training-session` and `journeys/progress-body` on all three projects: 262
  passed, 35 skipped by the suite, 0 failed.
- Typecheck and `LINT_BASE=90f587f0 npm run lint:changed` (87 files) passed. Vitest on `MiniBarChart`, progress
  overview, Today card, nutrition diary and session comparison: 18 files, 136 passed.

### The speed run's "Added" toast timeout

From `.shots/b20/toast-failure` only. It points to the food not being saved, not to a slow toast. The test tapped `+`
14 times; the diary at the end holds 13 new entries (Snacks 3,942 kcal, 13 rows of 303 kcal). The fourteenth tap had
about 6 s (saves took under 100 ms in this run's other cases), no toast and no error message followed, and Playwright
had clicked an enabled button. The trace cannot tell a tap the app ignored from a write that never finished. Seen
once; not reproduced or investigated further here. Worth its own task.

## Final run

Tested `97f27a73` on 2026-12-22 UTC. Logs are in `.shots/b20/final-97f27a73/`. Each step ran separately
through the shared queue with a timeout and private D-Bus session. All three projects used the same production
build on port 4964, with two workers and zero retries. No additional filters or skips. Strict speed was out of scope.

- Passed format:check, check:case, lint, typecheck, test:coverage (355 files, 5,252 passed, 3 skipped),
  test:scripts (54/54), build, check:bundle and perf:chunks.
- Audit passed at the high threshold with four moderate findings.

| Project | Passed | Skipped | Failed | Flaky | Time |
|---|---:|---:|---:|---:|---:|
| desktop-chromium | 725 | 13 | 0 | 0 | 26.4 min |
| iphone-webkit | 647 | 91 | 0 | 0 | 36.1 min |
| desktop-webkit | 642 | 96 | 0 | 0 | 32.8 min |

No retry-only passes or failures requiring isolated runs or base comparisons.

### Independent review of f2c79141

No blocking findings. The relative wrapper anchors the absolute probe across its padding box, preserving the
previous clientWidth measurement. Its zero height stays fixed during label changes and it contributes no flex
gap. Width changes still trigger measurement, and root style and class changes still refresh font metrics.
Existing absolute plot markers have nearer positioned ancestors. No current caller overrides wrapper positioning.

Low severity, test robustness. The new spec passed on all three projects. Its deep observer changes the shallower
chart during delivery, exercising the same height feedback mechanism as the intermittent error. It checks for two
labels and no errors, but never verifies that the callback ran and increased chart height. A follow-up could
assert that growth before removing the filler to guard against a false pass if timing or markup changes.

## Final run with FOOD-TAP-LOST

Merged `b8f17d0f` into `f9034667` without conflicts. Tested merge `0059ceb8` on 2026-12-22 UTC.
Logs and trace in `.shots/b20/final2-0059ceb8/`. One production build, port 4964, private D-Bus,
two workers, zero retries, suite-defined skips only. Strict speed was not repeated.

Review of `68d456d8` found no blocker. The render-time reset updates the same component only when
rows are absent and state is non-null. The next render sees null and stops. Effect cleanup prevents
late resolutions from repopulating cleared state. The test checks the wipe and the pending replacement
separately, then verifies the new food. It does not cover an outstanding request at wipe time.
The held-press regression passed on all three projects.

Passed format:check, check:case, lint, typecheck, test:coverage (355 files, 5,254 passed, 3 skipped),
test:scripts (54/54), build, check:bundle, perf:chunks and audit (four moderate findings below the high threshold).

| Project | Passed | Skipped | Failed | Flaky | Time |
|---|---:|---:|---:|---:|---:|
| desktop-chromium | 726 | 13 | 0 | 0 | 25.5 min |
| iphone-webkit | 648 | 91 | 0 | 0 | 35.7 min |
| desktop-webkit | 642 | 96 | 1 | 0 | 38.7 min |

Desktop WebKit exited 1. At `e2e/a11y/semantics.spec.ts:456`, the immediate count after waiting for
the first h1 returned zero instead of at least four. The trace shows four decimal inputs appearing in
the Quick Add form in the snapshot after the count. Likely timing race. Consider waiting for the form
before checking the count. All three isolated whole-spec runs passed (4 passed, 4 skipped each), so
no base comparison was triggered. The table retains the original failure and Playwright's flaky count.

## Desktop WebKit Quick Add failure settled (b40cab96, 2026-12-22/23 UTC)

Cause: a test race. `semantics.spec.ts` counted the Quick Add decimal inputs straight after the first `h1`, which on
desktop can be the diary's, shown before the Add Food pane. b40cab96 waits for the Quick Add form and polls the count
(still at least 4), and adds ready waits to the same test's route loop, the passphrase test and the landmark test.
No retries, fixed sleeps or app changes. `git diff 0059ceb8 HEAD` outside `docs/` and `e2e/` is empty, so all runs
below used the existing production build of 0059ceb8. Port 4964, 2 workers, 0 retries.

Race proof (desktop-webkit, throwaway specs, not committed): an init script detached the Quick Add form for 1.8 s
when it first appeared. The old check failed (expected at least 4, received 0); the new check passed with the same
delay. Holding the `AddFoodPage` chunk for 2 s does not show the race (old and new both pass).

| Run | Passed | Skipped | Failed | Flaky |
|---|---:|---:|---:|---:|
| semantics spec, desktop-chromium | 8 | 0 | 0 | 0 |
| semantics spec, iphone-webkit | 4 | 4 | 0 | 0 |
| semantics spec, desktop-webkit | 4 | 4 | 0 | 0 |
| whole desktop-webkit suite (36.5 min) | 643 | 96 | 0 | 0 |

The `✘` lines for `console-guard.spec.ts` in the suite log are its expected-failure self-tests and count as passes.
With the desktop-chromium and iphone-webkit suites from the 0059ceb8 run above (both without failures), each project
has now had a whole-suite run with 0 failures. Those two suites were not repeated after the spec edit; the edited spec
was rerun on both. Logs: `.shots/b20/final3/claude/`.

Possible follow-up, not changed here: the Label in Name test in the same file inspects controls straight after the
`h1`. It cannot fail that way, but it could pass before the whole screen has loaded.
