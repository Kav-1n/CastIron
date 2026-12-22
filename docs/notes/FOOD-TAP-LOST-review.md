# FOOD-TAP-LOST review (`git diff 97f27a73 d43e3cc7`)

## Verdict: PASS WITH NITS

The fix does what the note says: the list stays on screen while changed rows resolve, so the `+` buttons are no
longer remounted. Nothing found blocks the merge. No product code was changed.

## Findings

1. **Low: the old list comes back after `rows` was `undefined`.** `useResolvedUsage` never clears its state. If the
   derived value disappears (`wipeSyncedStores` clears `derived`) and is then recomputed, the first render with the
   new rows shows the list from before the wipe until the new rows resolve. Before the fix this was the skeleton.
   Proven with a throwaway hook test (passed, then removed): rows `[old]` → `undefined` → `[new]` with a pending
   resolve gives `['usda:old']`. It needs Add Food mounted during the wipe (for example in another tab while signing
   in with "Use the account's data"), and lasts about as long as one resolve. A tap then would log a wiped food;
   reaching that by hand is very unlikely. Suggested fix: drop the state when `rows` is `undefined`
   (`if (!rows && state !== null) setState(null);` during render), with a unit test.
2. **Low, by reading (not run in a browser): a re-rank under a held press can still lose the tap silently.** Recent
   re-sorts after a log. If the pressed row changes place between press and release, the release lands on a different
   button and neither gets a click: no write, no toast. The old code lost this tap too, so it is not a regression. The
   window needs a press that is down during the roughly 30 ms refresh, or during a change from sync or another tab.
   The new browser test has one row, so it cannot see this. The note's "Left open" item covers only a second tap.
3. **Nit: empty-state flash.** If the last resolved list was empty and rows arrive, "Nothing logged yet" shows until
   they resolve (before: skeleton). By reading.
4. **Nit: the browser test does not assert that a recompute happened** within its 1.5 s wait. If it did not, the test
   would pass without exercising anything.

## Other attempts to break it

- **Wrong food or amount:** none found. A row's label and its `onLog` come from the same food and amount, and the
  section in the label is the current one. After a section change the old rows show briefly but log into the section
  they name.
- **Recent against Frequent:** separate `TabPanel`s, so separate hook instances; neither can show the other's list
  (by reading).
- **Deleted entry, import, sync:** rows change and the old list lasts until the resolve. After a deleted diary entry
  the removed food can be logged again in that moment, with a toast and Undo.
- **Deleted or edited custom food or recipe:** the hook re-resolves only when `rows` or `catalogReady` change, so
  these alone do not refresh a mounted list. That is unchanged from before the fix.
- **Rejected resolve:** the list becomes empty, as before. **Never-finishing resolve:** the old list now stays where
  the skeleton used to; acceptable.
- **Catalog becomes ready:** the old list stays until the re-resolve, as before.
- **Multi-add:** does not use `useResolvedUsage`. `UsageList` in `AddFoodPage.tsx` is the only caller.
- **WIPE-EPOCH:** no conflict. It covers session data and device removal; this is in-memory component state. Finding 1
  concerns the other wipe (`wipeSyncedStores`).

## Tests and checks

- Unit mutation (restored the old return line): `keeps the last list while changed rows resolve` **failed** as it
  should (1 failed, 8 passed). Restored with `git checkout`.
- Browser test, by reading: without the fix the skeleton removes the pressed button, so `isConnected` is false and it
  fails. The note reports that on all three projects. Not rerun here (the heavy queue was busy with the batch run).
- `npm run typecheck`: passed.
- `usage.test.ts` and `features/nutrition/add` (Add Food and Multi-add), `--maxWorkers=2`: 9 files, 102 tests passed.
- Dry merge (`git merge-tree --write-tree HEAD Kav1n/batch-20`): no conflicts. `Kav1n/batch-20` was at `97f27a73`,
  the base of this diff. Nothing merged.
