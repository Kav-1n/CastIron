# SYNC-LOAD check of fix 1: READY TO MERGE

Checked `ca5e196d..60db3f9d` on `Kav1n/sync-load-check1`. No app code or test is changed on this branch. The first
review is `SYNC-LOAD-review.md`, unchanged. No finding is medium or worse.

## The four findings

### 1. Flapping message: fixed
Real tip build, `transport` and `logical-keys` kept failing for 75 s, desktop Chromium and iPhone WebKit, on Today, on
Account, and in a second tab while the leader tab pressed "Sync now" 10 times (`announce.log`):

- "Retrying sync" announced once (0.4 to 0.8 s), then "Sync needs attention … could not load" once (14.4 to 14.8 s).
  Nothing else. On Account the `alert` banner appeared once.
- After the code was allowed again, the message cleared once (Synced, Syncing, Synced).

In some runs "Synced" is announced once at page load, before the first load has failed (the persisted status). That is
before any failure, so it is within the rule.

### 2. Slower first sync: fixed
Signed-in start, service worker blocked, delay added by a proxy in front of the real server, so its cache headers
apply. "Off" routes every request. Median of 7 starts, then the median of 3 alternating rounds, base `0b6204cf` to
`60db3f9d`, ms (`speed-*.log`):

| Browser | Cache | Delay | First sync | Change | App start change |
|---|---|---|---|---|---|
| Chromium | warm | 0 | 350 → 341 | -9 | +3 |
| Chromium | warm | 150 | 851 → 846 | -5 | +1 |
| Chromium | off | 0 | 490 → 468 | -22 | -3 |
| Chromium | off | 150 | 2784 → 2166 | -618 | -11 |
| iPhone WebKit | warm | 0 | 462 → 490 | +28 (+27, +37, +50 by round) | -4 |
| iPhone WebKit | warm | 150 | 922 → 921 | -1 | +6 |
| iPhone WebKit | off | 0 | 781 → 655 | -126 | +10 |
| iPhone WebKit | off | 150 | 2871 → 2042 | -829 | +19 |

All within the 50 ms target.

### 3. Message too early: fixed
It appeared 14 s after the first failure (finding 1 runs). The unit test covers three failures within 10 s.

### 4. Silent failure: fixed
With `syncChunkDeps()` commented out (temporary, restored), `check:bundle` fails with 7 lines: four left-over
placeholders and the three missing lists (`check-bundle-plugin-off.log`). The tip build passes it.

## The changed account-flows test
A test fault, not a change the user sees.

- `/account`, signed in, 20 loads each with 0 and 150 ms delay, desktop Chromium and iPhone WebKit, position of every
  heading, card, button, link, meter and status line sampled each frame (`shift-base.log`, `shift-tip.log`): no card or
  row moves or changes height on either build. The only changes are the status text's width and a 1 px nudge of "Sync
  now", on both. Last change, base → tip: Chromium 345 → 340 and 760 → 772 ms; WebKit 444 → 439 and 842 → 854 ms.
- The changed test fails on all three projects when the status line keeps no room (`reserve={[]}`, temporary):
  661 → 619 px (`mutant-mutant.log`). It passes on the tip.
- Low: its hold now relies on the loader appending a `<link>` with `/assets/lifecycle-` to `head`. If the loader
  changes, the hold is skipped without saying so (by reading the test).

## Preload
| Question | Result |
|---|---|
| Downloaded twice with the real headers | No. A second device signing in with an empty cache fetched nothing twice; a warm start fetched no sync file. During sign-up (several page loads) repeats appear on the base build too, and sync files do not repeat more on the tip, except `username` once on WebKit (`downloads-*.log`). |
| Empty or disabled cache | Works (sign-in with an empty cache; speed runs with the cache off). |
| CSP | No violation in Chromium or WebKit. |
| Signed out | No sync file requested on Today, Account, More or Settings, as on base. |
| Offline with the service worker | A reload shows "Offline" once with no console error, same as base. |
| Edge cases | No case hangs: already loaded, two links at once, during an `import()`, retry after a failure, 404 (`preload-edge.log`). A static dependency already poisoned by an `import()` stays failed in WebKit, as before; the message covers it. |

Initial route: 186.08 → 186.35 KB gzip, +0.27 KB of the 0.3 KB budget.

## StrengthDetail unit test
0 of 30 runs failed on the tip and on `db320826`, and 0 of 30 on each with three copies running at once. Cause
**unknown**. The author's log shows the chart element found and then already gone from the document
(`StrengthDetail.test.tsx:184`), so a re-render between the two is likely (inferred). This branch changes nothing under
`features/progress`.

## Part 2: the whole gate, on `60db3f9d`
| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| `test:scripts` | 57 passed |
| All unit tests (`--maxWorkers=2`, no coverage) | 360 files, 5290 passed, 3 skipped |
| `build` (fixture data), `check:bundle`, `perf:chunks` | pass |
| `audit` (fails from high) | pass; 1 low and 4 moderate reported, dependency files unchanged since `db320826` |
| Full browser suite, three projects, 16 shards, `--retries=0` | 2224 passed, 200 skipped, 0 failed, 0 flaky (all 2424) |

The job running the shards was stopped by its 2 hour limit during shard 16. Its partial log is
`shard-16of16-interrupted.log`; shard 16 was then run whole.

## Unproven
- A real iPhone, real Safari, VoiceOver and a real flaky network.
- Firefox: a build target, but not in the CI projects; the preload's `load` and `error` events were not tried there.
- A tab whose engine cannot load says so even while another tab syncs (the author's note says the same).
- Coverage thresholds were not run.

## Logs
`.shots/sync-load-check1/` (probes; `zz-probe.spec.ts` is the temporary spec) and `.shots/sync-load-gate/` (gate, shard
logs and JSON reports). Ignored by git; keep until checked.
