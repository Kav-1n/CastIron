# TODAY-LOST-CLICK — a lost "Start" tap on Today, and a long device name

Branch `Kav1n/today-lost-click`, from `00e2150a` (ACCOUNT-SHIFT, reviewed ready to merge).

## Outcome
1. **Lost tap: cause found, forced on all three browsers, fixed.** The Nutrition card shrank while its totals loaded and
   moved "Today's workout" up from under the press.
2. **Long device name: fixed.** It breaks inside the status column instead of running under "Sync now".

## The lost tap

### Cause
`NutritionCard` showed a fixed placeholder (192 px, 196 px from 1024 px) until the day's totals arrived. The loaded
card is rarely that tall: from 144 px (empty day, no targets, desktop) to about 390 px (targets, 320 px wide), and
over 1000 px at 200 % text. Every card below it moved by the difference. A press whose button moved away before the
release is not a click, so no dialog opened.

The failed run's trace (`ci-batch-b`, `.shots/ACCOUNT-SHIFT-final/shards/2/`) shows that order: the press at
(412, 817) on a 1440×900 window, the Nutrition card still on its placeholder in the frame before, and loaded and about
52 px shorter in the frame after, with "Today's workout" that much higher. The journey's state is "empty day, no
targets" (targets exist in the seed but apply only from a check-in).

### Forced order
`e2e/today-lost-click.spec.ts` holds the store the totals come from, presses "Start", lets the totals arrive while the
button is down, then releases. It checks that the workout card did not move and that the readiness dialog opens.

| Build | Result (3 states × 3 projects) |
|---|---|
| With the fix (`--repeat-each=3`) | 27 of 27 pass |
| Base `00e2150a` | 9 of 9 fail |
| Old `31fc9331` | 9 of 9 fail |

On the old code the card moved 52 px up (empty, no targets, desktop) and up to 124 px down (with targets). On the
iPhone's "empty, no targets" state it moved 19 px: the press still landed, so only the position check fails there.

Two things hid the failure in early versions of the test, and both are now set up in it: the readiness prompt must be
on, and the window must be tall (on a page scrolled to its end, the scroll makes up for a card that shrinks above).

### Fix
While the totals load, the card lays out its real content, hidden, from what is already known (targets and the number
of diary entries), with the placeholder drawn over it. So it takes the loaded height at any width and text size. About
30 lines in `NutritionCard.tsx`.

## Long device name
`[overflow-wrap:anywhere]` on the status column in `AccountPage.tsx`. The ACCOUNT-SHIFT status-card test now uses a
25-character name without spaces and checks that no text leaves the column or reaches "Sync now", at 320 and 390 px,
100 and 200 % text, while waiting and when synced. It failed on all three projects before the fix; the whole
`account-flows.spec.ts` passes after it (27 of 27), the reserved-height checks included.

## Start-up (`perf:startup`, both projects, 3 alternating rounds, 30 visits each)
| Median | Before (`00e2150a`) | After |
|---|---|---|
| Desktop Chromium cold / warm | 1045 / 532 ms | 1054 / 332 ms |
| iPhone WebKit cold / warm | 1448 / 562 ms | 1432 / 563 ms |

The desktop warm start is bimodal (about 310 or 545 ms), so its median difference is not a gain; samples over 420 ms
went from 16 to 9 of 30. The chunk list is the same; bundle headroom 14.34 KB. The server was busy (load 4 to 9 on the
runs), with before and after alternated.

## Checks
- `format:check`, `typecheck`, `lint`: pass.
- Unit tests: 359 files, 5280 passed, 3 skipped.
- `build`, `check:bundle`: pass (14.35 KB headroom).
- E2E, three projects, `--retries=0`: `account-flows`, `journeys/training-session`, `nav-back`, `ui-refresh-today`,
  `nutrition-today`, `today-lost-click`: 126 passed, 15 skipped (the specs' own project skips in `nav-back` and
  `ui-refresh-today`), 0 failed.
- `journeys/training-session.spec.ts:22`, desktop Chromium, `--repeat-each=40`: 40 of 40. The old failure was rare
  (1 of 40), so the forced order above is the proof; this run only shows nothing new broke.

## Limitations (not changed)
- If the day's **targets** are not yet known, the card still shows the old fixed placeholder, so it can change height
  once when they arrive. No test forces that order here.
- A day with diary entries and **no targets**: the hidden content shows "—" where numbers will be, and longer numbers
  can wrap to one more line at very narrow widths or large text.
- Other cards on Today were not audited for height changes.
