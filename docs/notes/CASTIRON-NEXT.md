# CASTIRON-NEXT: gate on the combined line

Branch `Kav1n/castiron-next`: `Kav1n/nav-race-review` (`fd7446bd`) with `a09edcd4` (`Kav1n/food-rows`, a note only)
merged in. The gate ran on the merge commit `e0341b3e`. No app code or test was changed.

**Result: everything passes except one browser test, `account-flows.spec.ts:540`, whose cause is unknown.**
`nav-back:412` and `targets-editor:650` are green on all three projects.

## Gate on `e0341b3e`

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| `vitest run` (all) | 358 files, 5,273 passed, 3 skipped |
| `test:scripts` | 54 passed |
| `npm run build` (fixture catalog), `check:bundle` | pass, 14.34 KB gzip headroom |
| `perf:chunks` | exit 0; Today cards 5/6 lazy chunks, depth 3/4, no cycles |
| `npm audit --audit-level=high` | exit 0; 1 low and 4 moderate |
| Full browser suite, three projects, `--retries=0` | 2,226 tests: **2,025 passed, 200 skipped, 1 failed** |

The suite ran as 16 shards, one heavy job each, the longest 10.9 minutes of tests. Shard 10 was cut off once when the
2-hour limit of my background shell stopped the loop (mostly time waiting in the queue); it had no failure up to then
and was run again from the start. No other shard was run twice.

## The failure

`[desktop-chromium] account-flows.spec.ts:540` `[AC-6]` recovery-kit reminder (shard 1, load 3).

- On `/account` the test clicked **Verify my kit**, then waited 10 s for the "Recovery Kit" heading. The page stayed on
  Account & Sync.
- The trace shows that the click was performed and the button took focus. After it the URL did not change and no chunk
  or route request was made, so the navigation never started. The trace does not show whether `onPress` ran.
- **Cause: unknown.**
- For information, not as a replacement result: the test then passed 20 of 20 on `e0341b3e` and 20 of 20 on
  `6e8880af`. So **whether it predates this line is not established.**
- The button, the card and `/account` are not changed by this line (`features/account` only gained the preload
  export). The spec blocks service workers, so the start-up preload does not run in it.
- The trace is at `.shots/next/results-1of16/` (ignored, not committed).

## The two earlier red tests

Green here: `nav-back.spec.ts:412` and `targets-editor.spec.ts:650` passed on desktop-chromium, iphone-webkit and
desktop-webkit in the single full run. Their causes and fixes are in [NAV-RACE](NAV-RACE.md).

## Merge into `6e8880af`

`git merge-tree --write-tree 6e8880af HEAD`: **clean.** `6e8880af` is an ancestor of this branch (and the head of
`Kav1n/feat-fitness-nutrition-app` when checked), so the merged tree is this branch's tree.

## Not run

`perf:lcp`, `perf:startup`, unit coverage, a real iPhone.
