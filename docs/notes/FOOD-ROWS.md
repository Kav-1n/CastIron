# FOOD-ROWS — recent-food taps on desktop Safari: the diary rows are not the largest part

Branch `Kav1n/food-rows` from `dd9e4c26`. **Stopped after step 1 (profile first), as the task says. No app code
changed.** Desktop WebKit, full catalog (13,390 foods), 20 taps per run, one heavy slot per job, Linux Playwright
WebKit (not real Safari).

## Result

Re-rendering the diary rows costs about **8 ms of a tap of about 105 ms** (median React time before the measured
frame; about 12 ms in the last taps, with 17 to 21 rows). It is the largest single React component, but a small part
of the tap. Even with **no rows at all** the p95 stayed over 100 ms.

## A/B: what a row memo could gain at most

Three throwaway builds of `dd9e4c26`: as is; "frozen" (`memo(EntryRow, () => true)`, so no old row ever renders
again); "none" (rows return `null`, so no row render, DOM or layout). Harness timing (click to the frame with the
toast), ms, p50 / p95 per run, in the order run:

| Job | Run | p50 / p95 | Load (1 min) |
|---|---|---|---:|
| 1 | base | 109 / 230 | 3.2 |
| 1 | frozen | 110 / 142 | 4.2 |
| 1 | none | 97 / 127 | 3.5 |
| 1 | frozen | 91 / 125 | 2.9 |
| 1 | base | 118 / 158 | 3.1 |
| 2 | frozen | 108 / 137 | 2.6 |
| 2 | base | 113 / 142 | 2.9 |
| 2 | base | 98 / 140 | 3.4 |
| 2 | frozen | 97 / 140 | 2.6 |

| Pooled | Taps | p50 / p95 |
|---|---:|---|
| base | 80 | 112.5 / 158 |
| frozen | 80 | 99.5 / 142 |
| none | 20 | 97.5 / 127 |

So a perfect memo is worth about 13 ms at p50 and 16 ms at p95 on this host, and the run-to-run spread is as large as
that (base p50 98 to 118). It would not bring p95 under 100 ms. These runs had Playwright tracing on, as the harness
is configured.

## Where the time goes

React Profiler (profiling build of React), two runs, 40 taps. Only commits before the measured frame count.

| Part, median ms | |
|---|---:|
| Whole tap, click to frame | 103.5 |
| All React work | 27 |
| of it the diary | 19 |
| of the diary, the entry list | 8 |
| of it the Add food page | 7 |
| diary header / date picker dialog (closed) / week strip / rest of diary | 3 / 3 / 2 / 2 |

Order of events in one more run (20 taps, profiling build, IndexedDB calls wrapped; medians from the click's
time stamp):

| At | Event |
|---:|---|
| 25 | the click handler runs and the write transaction starts |
| 41 | write done |
| 45 | toast in the DOM |
| 103 | next animation frame callback |
| 112 | frame done |

## What is the largest part

**The stretch from the toast entering the DOM to the next frame: about 50 to 60 ms.** In it the diary's live queries
read back (`diaryEntries`, three `derived` + `meta` reads), the page and Add food render again (React 23 ms in the 40
profiled taps), then style, layout and paint. About 25 to 30 ms of it is not React; it was not split further (WebKit
under Playwright gives no CPU profile), so reads, layout, paint and waiting for the frame are not separated.

Next largest: about **25 ms from the click's time stamp until its handler runs**, then about 15 ms for the write.
Why the handler starts late was not established.

## Possible next steps (not measured, not started)

- Hold the diary's re-read and re-render until after the frame that shows the toast (for example a deferred value
  for the diary's entries). This targets the largest stretch; the diary would update one frame later.
- The row memo, if about 13 ms is worth it. It is small to do safely: pass the row's formatted strings and flags to a
  memoised view, so content, units and device language are compared by what is shown, and make `onToggleSelected` and
  `onOpenEntry` take an id so they can be stable.
- The entry list commits about four times per tap, counting those after the frame. Fewer live-query updates would
  cut work that delays the next tap.

## Checks

No code or test changed, so steps 2 to 5 (memo, tests, before and after, typecheck, lint, specs) were not run. Five
throwaway builds succeeded. Scripts and raw JSON are in the ignored `.shots/food-rows/` (`build.sh`, `patch.py`,
`probe.perf.ts`, `job*.sh`, `an.py`, `tx.py`, `fr-*.json`). The source patches were restored after each build.
