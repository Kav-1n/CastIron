# FOOD-TAP-LOST: was a food tap lost in the batch 20 speed run?

## Verdict

**App fault. Yes, the app could silently drop a tap on `+` in Add Food (Recent and Frequent). Batch 20 did not
cause it and did not change it: base 90f587f0 does the same.** Fixed on this branch (`Kav1n/food-tap-lost`, commit
0ac475fa plus a one-line lint fix to its test). Nothing already saved was lost or altered: the tap never became a
write.

## Cause

Every log changes the usage data behind Recent, so the rows are computed again. `useResolvedUsage`
(`apps/web/src/features/nutrition/usage.ts`) returned `undefined` while the new rows resolved, and `UsageList` then
showed the loading skeleton instead of the list. Every `+` button was removed and built again. A tap that started or
ended in that moment reached no button: no write, no "Added" toast, no error. On this server the gap was about 30 ms,
twice per log. A slower device would likely have a longer gap (not measured).

## The original trace (`ci-batch-b/.shots/b20/toast-failure`)

- 14 clicks on `+`, 13 toasts dismissed. The speed test has no warm-up taps on `+`; the one other entry is the seeded
  breakfast.
- The final page lists 13 Snacks rows of 303 kcal (3,942 kcal). The 13-of-14 reading is right.
- The `+` button had a new element id on every tap, which means it was rebuilt each time.
- The 14th click ran from 13,570 to 13,620 ms. The page snapshot at 13,624 ms has **no Recent list at all**. The next
  one (18,631 ms) has a new button. The click landed as the refresh from the 13th log removed the list.

## Path from tap to row

`FoodRow` `+` → `context.onLog` → `logEntries` → one `putMany` transaction → toast after commit; a failed write shows
an error toast. There is no in-flight guard, debounce or disabled state on the row `+`. No write was blocked or left
unfinished in any probe run, and no rejection was swallowed. The fault is before `onPress`.

## Batch 20

`git diff 90f587f0 97f27a73` does not touch `usage.ts`, `db/derived.ts`, `db/write.ts`, `features/nutrition/data.ts`,
`FoodRow.tsx` or `ui/Button.tsx`. The `AddFoodPage.tsx` change is the catalog loading banner only. PERF-K96c's relaxed
durability applies to transactions on catalog stores only, not to diary writes. The measurements below agree.

## Reproduction (desktop-chromium, two-year profile from the speed test, throwaway probe, not committed)

| Probe | Build | Taps | Lost |
|---|---|---|---|
| Speed test's loop (click, wait for toast, dismiss) | batch, unfixed | 200 | 0 |
| Same, CPU throttled 4× | batch, unfixed | 200 | 0 |
| Human-like taps (80 ms press, 150–900 ms apart) | batch, unfixed | 200 | 16 |
| Human-like taps | base 90f587f0 | 200 | 17 |
| Human-like taps | batch with fix | 200 | 0 |

- Unfixed batch: 197 presses reached a `+`, 184 clicks fired, 184 writes started and 184 completed, 0 aborted. Base:
  197, 183, 183, 183, 0. So every lost tap was ignored before any write. The list disappeared 368 and 366 times.
- With the fix the list never disappeared.
- Strength: one run per build, same machine, same tap timing. 16 against 17 shows the fault on both builds; it does
  not measure a small difference between them. The loss rate depends on tap timing, data size and device speed, so it
  is not a rate to expect from users. No physical iPhone was tested.
- The speed test's own loop rarely hits the gap because it waits for the toast and dismisses it between clicks, so 0
  of 200 there does not contradict the single failure.

## Fix

`useResolvedUsage` now returns the previous list while changed rows resolve, so the buttons stay in place. The
skeleton still shows before the first result.

- Unit test `keeps the last list while changed rows resolve` (`usage.test.ts`): failed before, passes after.
- Browser test `logs a + press that is held while Recent refreshes` (`e2e/nutrition-add.spec.ts`): holds a press while
  a second tab logs the same food. Failed on all three projects on the unfixed batch and on base; passes after.

## Checks

- `nutrition-add`, `nutrition-search`, `nutrition-layout`, `nutrition-diary`, `nav-headers` and
  `journeys/recipes-meals` on all three projects, fresh build with the fix: 204 passed, 15 skipped by the suite, 0
  failed.
- `npm run typecheck`: passed. `LINT_BASE=90f587f0 npm run lint:changed` (90 files): passed.
- Vitest, `apps/web/src/features/nutrition`: 66 files, 772 tests passed. Prettier on the changed code: passed.
- Full CI was not run.

## Left open

- Recent re-ranks after a log. A second tap at the same spot can then hit a different food than the first. It is not
  silent (the toast names the food and offers Undo), and this change does not alter the ranking.
- During the short refresh the old row stays tappable and logs the amount it shows.
- The speed test itself needs no change.

## Fix round 1 (after `FOOD-TAP-LOST-review.md`)

- Finding 1: when the rows become `undefined` again (the derived cache is wiped), `useResolvedUsage` now drops the
  kept list, so the old one cannot come back. New unit test `drops the kept list when the rows go away`: failed before,
  passes after. The keep-the-list test still passes.
- Finding 4: the held-press browser test now runs on the Frequent tab, which shows each food's log count. It releases
  the mouse only after the pressed tab shows `Logged 2 times`, in place of the fixed 1.5 s wait. Recent and Frequent
  use the same hook and list. The test is now named `logs a + press that is held while the list refreshes`. Against a
  build without the keep-list fix it failed on all three projects; with it, it passes on all three.
- Finding 2: not fixed; recorded as K112 in `docs/KNOWN_ISSUES.md`. Finding 3: unchanged.
- Checks: `usage.test.ts` and `features/nutrition/add` 9 files, 103 tests passed; typecheck,
  `LINT_BASE=90f587f0 npm run lint:changed` and Prettier passed; `e2e/nutrition-add.spec.ts` on all three projects, 21
  passed. Full CI was not run.
