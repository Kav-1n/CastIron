# LOST-CLICK-REVIEW: the storage meter keeps its space, and `dismissToasts`

Reviewed `b7b8dc6e..f09e54fc` on `Kav1n/lost-click-review`, by a worker who did not build it. No app code changed.

## Verdict: READY TO MERGE (`f09e54fc` into `6e8880af`)

No blocker. Four low findings, none of which needs to hold the merge. This verdict covers the two changes above; the
rest of the combined line rests on its own earlier reviews and gate, which were not repeated as reviews here (the
whole unit suite and the build did run on `f09e54fc`).

`git merge-base 6e8880af f09e54fc` is `6e8880af` itself, and `git merge-tree --write-tree` exits 0 with the same tree
as `f09e54fc` (`db028378`). `f09e54fc` contains `fd7446bd` and `a01f133d`.

## Findings

1. **Low. The reserved height does not cover every value.** `apps/web/src/features/account/AccountPage.tsx:297`
   reserves two lines. Measured on all three browser projects (same numbers on each):

   | Width, text size | Not loaded | "1.8 MB … 1,420 records" | "49.9 MB … 1,234,567 records" |
   |---|---|---|---|
   | 390 or 1440 (by project), 100 % | 53 px | 53 | 53 |
   | 320, 100 % | 53 | 53 | **74 (+21)** |
   | 390, 200 % | 141 | 141 | 141 |
   | 320, 200 % | 141 | **183 (+42)** | **183 (+42)** |

   So on a 320 px screen, mostly with large text, the cards below can still move when the answer arrives. Far rarer
   than before the fix, when they moved by the whole meter everywhere. No horizontal overflow in any case.
2. **Low. A failed request reads "Storage use not loaded yet" for good** (`AccountPage.tsx:295`), with no hint that it
   failed or that "Sync now" tries again. It is not false. Before, the meter was simply absent.
3. **Low (test support). Waiting for "Encrypted storage" no longer waits for the summary.**
   `e2e/support/accounts.ts:201` (`signInViaUi`) used that text as proof that `GET /api/account` had answered; it is now
   there at once. `:101` and `e2e/visual/q3-1s-signed-in.visual.ts:99` are still covered by the "of 50 MB used" wait
   inside `confirmRecoveryKit`. No failure seen (`journeys/account-sync` passed). Suggested: wait for
   `/of 50 MB used/i` at `:201`.
4. **Low (test support). `dismissToasts` can pass over a dismiss button that does nothing**
   (`e2e/support/account-nav.ts:31`), if the toast leaves by its own timer within the 10 s expect timeout. Forced with a
   stand-in: passed after about 4 s on all three projects. In the real app the pointer stays on the button after the
   click, which pauses the toast (`apps/web/src/ui/Toast.tsx`, `onMouseEnter`), so it would normally stay and fail; not
   forced in the app. The helper is still stricter than before, when it returned after three clicks whatever was left.

## Answers to the task's questions

**Is the meter misleading before the summary arrives?** No. It has `role="meter"`, `aria-valuenow="0"`,
`aria-valuemax="1"` and `aria-valuetext="Storage use not loaded yet"`; the value text takes the place of the numbers,
and the bar is empty. What VoiceOver actually speaks was not tested.

**States** (screenshots read, light and dark): loading and failed show the label, the "not loaded" text and an empty
bar; when the text fits beside the label there is a blank line above it (cosmetic, from the reserved height). Offline
removes the meter and shows the banner, as before. Online again after a load shows the last figures at once; after
never loading, it shows "not loaded". Signed out does not draw the meter (read from the code, not screenshotted).

**Does the forced AC-6 test fail without the fix?** Yes: with `b7b8dc6e`'s `AccountPage.tsx` built, it failed on all
three projects at `e2e/account-flows.spec.ts:624` (the card moved). It still clicks as a user does (pointer over,
down, up); `hover()` keeps Playwright's actionability checks. It proves the card does not move for the small value of a
new account at the project's own width, not for the cases in finding 1.

**Can the helper hide a fault?** A toast that never closes now fails it (`toHaveCount(0)`). A second toast is clicked
too, as before; the helper never asserted how many there are. A click that does nothing: finding 4. A click that
throws while the button is still in the page is rethrown.

## Checks

| Check | Result |
|---|---|
| `format:check`, `typecheck`, `lint` | pass |
| All unit tests (`vitest run --maxWorkers=2`) | 358 files, 5273 passed, 3 skipped |
| `npm run build`, `check:bundle` | pass, 14.34 KB gzip headroom |
| `account-flows`, `account-safety`, `dismiss-toasts`, `nav-back`, `journeys/account-sync`, three projects, `--retries=0` | 93 passed, 9 skipped by the specs themselves |
| `account-flows` with the old `AccountPage.tsx` | [AC-6] failed on 3 of 3 projects, 15 passed |
| Temporary state and helper probe (not committed) | 6 passed |

The meter state and height figures come from the temporary probe, which was removed afterwards.

## Still unproven

- That the original one-off failure had this order of events (the author infers it too).
- A real iPhone and VoiceOver; only Playwright's WebKit.
- Repeat runs: the specs ran once each. No full E2E run or full `npm run ci` here.
- That the new `dismiss-toasts` spec fails with the old helper (the author's claim, not re-run).
- Other causes of movement on `/account` (the kit reminder line while settings load, the offline banner), which the
  author lists as left open.
