# PERF-START — first start and food logging on iPhone and Safari (C8, K97)

Branch `Kav1n/perf-start` from `6e8880af`. Linux build server, 4 CPUs, full catalog (13,390 foods, 903 exercises)
for every timing. Linux Playwright WebKit is not an iPhone. Each timed job held the single heavy slot; other work
outside the queue still loaded the host, so load is given with every number.

## Which of the three were real (before any change)

| Claim | Fresh number at `6e8880af` | Load (1 min) | Verdict |
|---|---|---:|---|
| iPhone WebKit warm start, 1,000 ms line | `perf:startup`, 10 warm visits: p50 1,188, p95 1,854 ms | 4.9 | real |
| Desktop WebKit recent food, 100 ms | `perf:interactions`, 20 taps: p50 143, p95 181 ms | 6.6 | real |
| Slow window after first start or a new catalog | probe, 5 fresh starts per browser: every phase p95 under 100 ms (set ticks only) | 3.3 / 2.7 | **closed for ticks** |

Window probe: heavy profile, logger open, sets ticked from the first paint until 6 s after `meta.catalog` appeared.
Tick to saved row, p95 / max in ms:

| Phase | desktop-chromium | iphone-webkit |
|---|---|---|
| catalog loading | 70 / 70 (15 ticks) | 84 / 84 (17) |
| first 3 s after | 30 / 34 (55) | 16 / 21 (56) |
| later | 30 / 31 (63) | 11 / 11 (61) |

## Causes, with evidence

### Warm start: React holds the cards for 300 ms, about twice

- Trace of a warm `/today` (IndexedDB transactions, resource timing, frame marks): the title paints at 155–170 ms, and
  the chunks requested by the first render have arrived by about 105 ms (more card chunks are requested at 150–180 ms,
  and `ReadinessBridge` at about 466 ms). The cards' first reads start at 446–460 ms, and the main thread shows no
  frame gap between about 240 and 450 ms: that first wait is idle time. The Nutrition meter appears at 753–763 ms,
  300 ms later. That second wait is not shown to be idle: there is a frame gap of about 300 ms from 455 to 755 ms.
- `react-dom` 19.3.1 holds a Suspense retry until 300 ms after the latest fallback
  (`globalMostRecentFallbackTime + 300 - now()`). Every Today card is `React.lazy` behind its own fallback, so even a
  chunk that is ready at once waits.
- Causal test (removes both waits, without showing what makes the second one): the same build with that constant set to 0 in the built file (measurement only, restored). 10 warm
  visits each:

| Build | Meter in the DOM p50 / p95 | Harness-style time p50 / p95 | Load |
|---|---|---|---:|
| as built | 615 / 1,972 | 1,627 / 2,650 | 6.5 |
| throttle 0 | 230 / 376 | 562 / 833 | 3.0 |

  The loads differ, so the size of the gain is approximate. The quieter as-built trace run (load 3.7, settled catalog)
  gave a harness-style p50 of 1,186 ms, and its 300 ms steps do not depend on load.
- Not the cause: the catalog load. Warm visits with the catalog stored and while it was loading gave p50 1,186 and
  1,191 ms.

### Recent food on desktop: render work around one write

Stages of a tap (20 per variant), p50 ms from the click, `6e8880af`:

| Browser | write starts | write done | toast in DOM | frame painted |
|---|---:|---:|---:|---:|
| desktop-webkit | 48 | 59 | 63 | 135 |
| desktop-chromium | 19 | 60 | 62 | 92 |

- The write and the reads are short. Time goes before the write starts and in the frame that paints the result.
- A Chromium CPU profile of 40 taps: `formatNumber` had about 440 ms self time, almost all of it constructing
  `Intl.NumberFormat` (one per number on screen).
- A one-tap log set the Add food page's `pending` state, which rendered the whole page before the write. Only the
  serving picker and Quick add read that state.
- At desktop width the diary sits beside Add food and re-renders every entry row on each log. The iPhone has no such
  pane, and was in budget (78 ms in batch 20).
- Turning off CSS animations did not help (frame p50 150 against 135 ms).
- Playwright's `trace: 'retain-on-failure'` records DOM snapshots during timed taps, visible in the profile. It is
  not why this number is over: with `--trace=off` the baseline was still 134 / 152 ms.

## Fixed here

| Commit | Fix | Test (no timing) |
|---|---|---|
| `77d4f7f6` | `lib/format.ts` keeps one `Intl.NumberFormat` per locale (or device language) and options. Same output. | 50 calls construct one formatter; other options and locales get their own |
| `bc210e65` | `AddFoodPage` row and saved-meal taps call `logEntries` directly, without the `pending` state. The picker and Quick add are unchanged. | a tap with the write held open renders the page 0 more times |

Both tests fail on `6e8880af`. No stored data, sync, budget, dependency or visible change.

## After: desktop WebKit recent food

Base and fixed builds back to back in one slot, 20 taps each, p50 / p95 ms:

| Harness | base | fixed | Load |
|---|---|---|---|
| as configured (trace on) | 111 / 171 | 88 / 136 | 3.1 / 3.5 |
| `--trace=off` | 134 / 152 | 114 / 128 | 2.9 / 3.5 |

About 20 ms faster at p50 and 24–35 ms at p95. **Still over the 100 ms budget.** The other five interactions moved
both ways between these four runs (for example switch tabs p95 49 to 111 ms with tracing off and 84 to 85 with it on),
which is the run-to-run spread on this host; none of them was a target.

The warm start was run once after the fixes (`perf:startup`, 10 visits): p50 904, p95 1,399 ms at load 8.6 to 10.3,
against 1,188 / 1,854 at load 4.9 before. Neither fix touches the throttle, so this difference is **not** claimed as a
gain; it shows how far this number moves between runs. It is still over the line at p95.

## Not fixed: warm start (design, for a decision)

**Goal.** A Today card whose chunk is already loaded renders in the first commit, so no fallback is shown and React
has nothing to throttle.

1. `lib/quietLazy.ts`: `retryableLazy` gains `preload()`, which runs the same `quietChunk` import and keeps the loaded
   component. A wrapper that mounts after that renders the component directly (chosen once per mount, so it never
   remounts). Otherwise it behaves as today, including retry and the unload-quiet rules (K36, K44, K57).
2. `app/boot.ts`: on `/` and `/today`, start the preloads beside `noticeHints`, at the top of boot, and **do not await
   them**. First paint is never delayed; a preload that loses the race leaves today's behaviour.
3. Cover every lazy boundary on the default Today page, not only the one the harness waits for: Nutrition and Water
   (`features/nutrition/lazy.tsx`), Training, Weight, Progress (its own `lazy` in `progress/TodayCardEntry.tsx`), the
   targets cards and the sync badge.
4. Tests without timing: after `preload()`, the first commit holds the card and no skeleton; before it, the skeleton
   shows as now; a failed preload still ends in the card's Retry.

**Why it was not done here.** It changes boot order and the shared chunk-failure wrapper for seven or more cards.
**Expected gain:** up to the throttle test above (harness-style p50 near 600 ms against about 1,190), if the preloads
win the race; in the trace, boot took about 150 ms and the card chunks about 55 ms. **Risks:** more module evaluation
before the first paint (check cold LCP), and the initial-route bundle checks must still pass.

## Follow-ups

- Desktop recent food, the rest of the way: memoise the diary's entry rows, and reuse `Intl.DateTimeFormat` in
  `lib/dates.ts` (`formatTimeOfDay` runs per row). The second needs care: a kept formatter keeps the time zone it was
  made in.
- The perf config could set `trace: 'off'`. It was left alone so numbers stay comparable with earlier batches.

## Checks

At `bc210e65`:

| Check | Result |
|---|---|
| Prettier on the changed files, `npm run typecheck` | pass |
| `LINT_BASE=6e8880af npm run lint:changed` (4 files) | pass |
| `vitest run apps/web/src/lib apps/web/src/features/nutrition --maxWorkers=2` | 81 files, 964 passed |
| `npm run build` (fixture catalog, restored), `check:bundle` | pass, 14.97 KB gzip headroom |
| `npm run perf:chunks` | exit 0 |
| `nutrition-add`, `nutrition-diary`, `nutrition-today`, `food-search-catalog-ready`, `journeys/food-logging`, `journeys/recipes-meals` on all three projects, no retries | 69 passed |

`formatNumber` is used across the app; the full E2E suite was not run.

## Measurement files

Scripts and raw JSON are in the ignored `.shots/perf-start/` of this worktree: `probe.perf.ts`, `exp.perf.ts`,
`job-*.sh`, `base/`, `xbase/`, `xthrottle0/`, `ab/`.
