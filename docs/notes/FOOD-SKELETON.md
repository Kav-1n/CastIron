# FOOD-SKELETON: the `/food` placeholder check that failed now and then

**Outcome:** the test measured at the wrong moment. No app code changed, and the 15% limit is unchanged.

## Cause

`/food` at 390×844 with 200% text and targets on shows: placeholder 536 px (targets unknown) → 828 px (targets
known) → the 942 px card. The old test re-measured the placeholder only when a node was added or removed
(`MutationObserver` with `childList`). 536 → 828 is a class change only, so 828 was recorded only if some unrelated
node changed while the placeholder was that tall. If none did, the test compared the old 536 px with the card.

A probe that also watched attributes, 30 runs: all 30 had the same order 536 → 828 → card (no late font, late text
scale or different placeholder). 27 recorded 828 and 3 recorded 536 (the failures). CLS was 0.0035 in all 30.

## Can a user see the page jump?

No. The placeholder is the last thing in the page's content column, so when it grows or turns into the card, nothing
on screen moves: the header stays put and the card starts where the placeholder started. The forced tests check this
in both orders (totals last, targets last) on desktop Chromium, iPhone WebKit and desktop WebKit.

## Test change (`e2e/nutrition-layout.spec.ts`)

- The four CLS tests keep the natural load and now check CLS only.
- Two new tests force each order by holding IndexedDB reads (`checkIns` = targets, `derived` = day totals) after the
  app has started, then entering Food inside the app. (Held from the start, the app renders nothing.) The B16 n2
  height check moved here and measures the placeholder once the targets are known.

## Checks

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| Unit tests (`--maxWorkers=2`) | 359 files, 5280 passed, 3 skipped |
| `build`, `check:bundle` | pass, 14.34 KB under the 200 KB gzip budget |
| The 200% targets-on CLS test, desktop Chromium, `--repeat-each=60` | 60 passed |
| New forced-order tests, three projects | 6 passed |
| Whole `nutrition-layout.spec.ts`, three projects | 41 passed, 10 skipped |

## Not done: a forced run that fails with the old measurement

The task asked for a forced case that fails on `db320826`. There is none. The old failure needs the targets to be
the only thing that changes on the page. With only the totals held, another node still changed afterwards and the old
observer read 828 px (3 of 3, passed). Holding targets and totals together never got both holds: the hold call timed
out in all three variants tried (two orders, then one task), so work on it stopped there. The evidence for the cause
is the probe above, where the failing order happened by itself.

Also not proven: no real iPhone.
