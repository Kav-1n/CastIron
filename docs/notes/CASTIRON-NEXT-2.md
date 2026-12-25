# CASTIRON-NEXT-2: TODAY-STILL fix 1 + FOOD-SKELETON, gate

**Verdict: READY TO MERGE.** 2 of 2,421 browser tests failed, both on iPhone WebKit, in tests and code this line does
not change. No app code or test was changed in this task.

Branch `Kav1n/castiron-next-2`: `0ed2f9c3` (`Kav1n/today-still-fix1`) with `4527c641` (`Kav1n/food-skeleton-review`)
merged as `c020a574`. **No conflicts.** Main and GitHub are at `db320826`, which is contained.

## Review of `8aa0d952..0ed2f9c3` against the fix-1 spec: passes
| Point | Result |
|---|---|
| Deadline 3000 ms | `useCardsReveal.ts`; its unit tests use the constant; no other code or test assumes 2 s for this gate |
| Failed low-intake total counts as ready | Correct: only with no stored value and `status === 'error'`. With the old `TodayCards.tsx` the new test fails (1 failed, 15 passed); with the new one 16 pass |
| Doc comment | Back above `CardErrorBoundary` |
| K113 | Present and matches the code. It does not say that late cards can still be reordered among themselves (trivial) |
| "Totals at once" removed | `git diff 5e3023e7 0ed2f9c3 -- apps/web/src/db` is empty; the app changes since `5e3023e7` are only the three fixes above |
| Figures in `TODAY-STILL.md` | Stated honestly: the differences match the tables, "Start" later on desktop is said plainly (+72 ms warm, +150 ms cold), and the dropped change is reported as not meeting its bar. The first review measured about +150 ms on its own. I did not re-measure |

## Gate on `c020a574`
| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| `test:scripts` | 54 passed |
| All unit tests (`--maxWorkers=2`, no coverage) | 360 files, 5286 passed, 3 skipped |
| `build` (fixture catalog), `check:bundle`, `perf:chunks` | pass, 13.92 KB gzip headroom |
| `npm audit --audit-level=high` | exit 0; 1 low and 4 moderate |
| Full browser suite, desktop Chromium, iPhone WebKit, desktop WebKit, `--retries=0` | 16 shards, longest 12.1 min of tests: **2219 passed, 200 skipped, 2 failed** |

`nav-back.spec.ts:412` passed on all three projects (one run each).

## The two failures
Each was then run 20 times alone (`--workers=1`) on iPhone WebKit, on `c020a574` and on a `db320826` build.

| Test | Full run | 20 alone, `c020a574` | 20 alone, `db320826` |
|---|---|---|---|
| `nutrition-off.spec.ts:199` [FD-9] search waits its turn | failed | 2 failed | 1 failed |
| `sync.spec.ts:365` two devices converge | failed (stuck) | 1 stuck, 2 page errors | 0 stuck, 4 page errors |

### FD-9: fails on `db320826` too; cause **unknown**
- Seen: with the page clock paused, either the local results never appear (full run; base) or the "Food database is
  loading" banner never goes (both failures on the tip). Add Food, its search and this test are the same on both builds.
- Suspicion, **not proven**: the catalog status is read after the 120 ms search debounce has already fired, which starts
  the search again on a timer the paused clock never runs. A temporary test that held the `meta` read did not reproduce
  it in two versions (6 runs each), so I stopped and changed nothing.

### Sync, stuck form: cause found (test race); **unknown** on `db320826`
- In both stuck traces (full run, one of the tip's alone runs) the test's offline/online toggle cut chunks the sync
  engine was still loading on device B (`housekeeping`, `keys`, `statusShare`; in the other, `attention`). WebKit keeps
  a failed module for the life of the page, so B never called the server again: its own record stayed unsent.
- `goOnline` waits for downloads in flight, but these began as the toggle happened.
- Not seen in 20 runs on `db320826`. This line changes nothing under `apps/web/src/sync` or in `sync.spec.ts`, and
  K44 recorded this stuck outbox long before. Whether the line changes how often it happens is not established.

### Sync, page-error form: cause found (test fault); fails on `db320826` too
- All sync checks pass; the last line fails on `…/api/sync/push due to access control checks` from device B.
- In all 6 cases the error came 17 to 32 ms after the test's own `page.goto('/today')` had started: the navigation
  cancels a push in flight and WebKit reports it (the K42 behaviour). The test's allowance does not cover it.

## Follow-ups (not done here)
1. App, small, older than this line: with no service worker controlling the page, a connection drop while the sync
   engine loads leaves sync stopped until a reload (WebKit). With the service worker the chunks come from its cache;
   that case was not tested.
2. Test: in `sync.spec.ts`, let device B's engine finish loading before the toggle, and wait out the push before `goto`.
3. Test: find the real cause of FD-9.

## Logs
`.shots/castiron-next-2/` (ignored, not committed): shard logs and JSON reports, `alone-*` logs and reports, the job
scripts. Trace files were deleted after reading, so the trace findings above cannot be re-read from the folder.

## What changed for Kavin
- **Today screen:** the cards down to "Today's workout" now appear all at once, so the "Start" button no longer moves
  just as you go to press it. The catch: on a computer "Start" shows up about a tenth of a second or so later.
- If a card is very slow (more than 3 seconds) it goes below "Today's workout" for that visit.
- **Food screen:** nothing changed for you; only a flaky test was fixed.

## iPhone check (about 3 minutes, once this build is on your phone)
1. Close the app completely and open it. On Today the top cards should appear together. Press "Start" on "Today's
   workout" as soon as you see it: one press should work and the button should not jump.
2. Go back to Today, close the app, open it again and watch once more: nothing above "Start" should push it down.
3. Open the Food tab: the diary should appear without the top of the screen jumping.
