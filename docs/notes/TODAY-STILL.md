# TODAY-STILL — "Start" does not move once it can be seen

Branch `Kav1n/today-still`, from `db320826` (TODAY-LOST-CLICK and its review: M1, M2, N1).

## The rule
Today's main column is shown **in one frame**, once every card from the top down to "Today's workout" has done its
first reads. Until then each card is a grey box of its own size (content hidden: not seen, heard or pressable). A card
still reading after **3 s** (2 s at first; raised by the review, M1) (slow or failed read) takes its place **below** "Today's workout" for that visit and loads
there; the next visit puts it back. A card that fails reports itself ready and keeps its place with its error card.

No height is guessed, and the settled page has the same order and look.

- `features/today/useCardsReveal.ts`: the gate and the deadline.
- `useTodayCardReady` (`lib/quietLazy.ts`): each card says when what it draws is final. Derived values must be fresh,
  not stale; settings and targets must be the stored rows, not the boot snapshot or defaults.
- `awaitsData` on each Today card contribution; a unit test fails if a registered card lacks it.
- Cards below "Today's workout", the desktop rail, the header and the quick actions do not wait on anything new. The
  header and quick actions show at once; cards below appear with the rest of the column. If "Today's workout" is
  hidden, nothing waits.
- N1: the page says "Loading today's cards" once, and the Nutrition card's two loading states are now one element.

## Forced test (`e2e/today-lost-click.spec.ts`, 58 per project)
Holds each late read (targets, totals, check-ins, settings, water, diary entries), presses "Start", releases the data,
releases the button; and records on every frame where "Start" is laid out. Scenes: targets set or not, food logged or
not, each of the five notices, 320 and 390 px, 100 and 200 % text.

| Build | Result |
|---|---|
| `db320826` | 174 of 174 fail (78 runs open no dialog; others: "Start" drawn in 2 or 3 places, or the status inserted twice) |
| This branch | Press tests: 3 of 3 runs pass on all three projects. No-hold tests: 54 of 54 with `--repeat-each=3` |

## Start-up
**"Start" shows later than before, mostly on desktop.** It now waits for the cards above it; before, it showed first and
then moved. First content is unchanged. Three alternating rounds of 10 visits each per build, loaded test profile, server
shared (load 1.7 to 5.4). Times are ms from navigation start to the frame; p50 / p95. "Usable" (visible and enabled)
was the same frame as "visible" in every case.

| Project, visit | First content, old → new | "Start" visible and usable, old → new | "Start" and Nutrition meter, old → new |
|---|---|---|---|
| iPhone WebKit, warm | 226 / 294 → 224 / 337 | 379 / 457 → 398 / 524 | 379 / 457 → 398 / 524 |
| iPhone WebKit, cold | 366 / 417 → 365 / 379 | 1048 / 1101 → 1000 / 1033 | 1048 / 1101 → 1000 / 1033 |
| Desktop Chromium, warm | 168 / 216 → 172 / 185 | 214 / 462 → 286 / 514 | 376 / 525 → 286 / 514 |
| Desktop Chromium, cold | 175 / 194 → 178 / 205 | 494 / 520 → 645 / 766 | 612 / 654 → 645 / 766 |

So "start-up may not get slower" is **not met for "Start" on desktop** (+72 ms warm, +150 ms cold at p50). On desktop
the old "Start" was early but stood where it would not stay. Showing it early and in its final place would need each
card's height before its data, which can only be guessed. The temporary timing spec is not committed.

### Fix 1: computing the awaited totals at once (tried, taken out)
The totals the gate waits for (today's, and the low-intake card's 28 days) were computed at once on a mount instead of
at idle (`db/derived.ts`), then taken out again (commits `08b68961` and its revert). The bar was "Start" p50 at least
50 ms sooner on desktop than `5e3023e7`; it was 12 ms later warm and 15 ms sooner cold. Three alternating rounds of 10
cold and 10 warm visits per build and project, shared server (load 3.9 to 8.8); p50 / p95 in ms:

| | `db320826` | `5e3023e7` | at once |
|---|---|---|---|
| Desktop Chromium warm, "Start" | 213 / 466 | 277 / 531 | 289 / 492 |
| Desktop Chromium cold, "Start" | 501 / 698 | 644 / 681 | 629 / 663 |
| iPhone WebKit warm, "Start" | 371 / 466 | 388 / 517 | 376 / 505 |
| iPhone WebKit cold, "Start" | 1038 / 1106 | 986 / 1053 | 954 / 1037 |
| First content, desktop warm / cold p50 | 172 / 182 | 169 / 174 | 172 / 179 |
| First content, iPhone warm / cold p50 | 227 / 368 | 234 / 366 | 224 / 366 |
| Water tap p50, desktop / iPhone | 43 / 768 | 43 / 764 | 43 / 773 |
| Recent-food tap p50, desktop / iPhone | 50 / 42 | 51 / 42 | 51 / 43 |

A tap is timed from pointer down to the frame after the water total changes or the toast shows. On a warm visit the
totals are already stored and current, so nothing waits to be computed there.

## A slow or failing read
After 3 s "Start" is shown, and the unread cards follow it with their own loading boxes. In a run holding the totals
(iPhone, loaded profile), "Checking in on your intake" and "Nutrition" stood below "Today's workout", loading; when the
read landed they filled in there. A failed read that reaches the card's error boundary counts as ready at once, so its
error card keeps its normal place. Pictures (not committed): `.shots/TODAY-STILL/`.

**With the first 2 s limit this also happened without a forced hold on a busy server:** in 2 of 36 no-hold visits of one repeat run (load 6 to 8),
Nutrition took 2.9 to 3.4 s and landed below "Today's workout". "Start" was still drawn in one place. A longer deadline
would make that rarer and keep "Start" hidden longer.

## Checks
- `format:check`, `check:case`, `typecheck`, `lint`, `test:scripts` (54), `build`, `check:bundle` (13.91 KB headroom),
  `perf:chunks`: pass.
- Unit tests: 360 files, 5285 passed, 3 skipped. One earlier run failed one Add food render-count test under load
  (`AddFoodPage.test.tsx`, "logs from a row without rendering the page again"); it passed 3 of 3 alone and in the next
  full run.
- E2E on three projects: `ui-refresh-today`, `nutrition-today`, `journeys/training-session`, `nav-back`,
  `targets-editor`, `checkin-flow`, `checkin-states`, `smoke`, `first-visit-sw`, `account-flows`, `nutrition-wellbeing`,
  `page-header`, `nav-headers`: 407 passed, 25 skipped (project skips), 0 failed. The rest of the browser suite (a11y
  included) was not run.

Checks after fix 1 (review M1, L1, N1; L2 is K113): `format:check`, `check:case`, `typecheck`, `lint`, `build`,
`check:bundle`, `perf:chunks`: pass. Unit tests: 360 files, 5286 passed, 3 skipped. `today-lost-click`,
`ui-refresh-today`, `nutrition-today`, `journeys/training-session` on their projects: 213 passed, 6 skipped, 0 failed.
The new low-intake test failed before the L1 fix.

## Stays unproven
- No real iPhone, no real screen reader.
- The guarantee covers a visit's loading. Data that changes later (a sync, another tab, the day turning at midnight)
  can still move cards.
- A card read slower than 3 s lands below "Today's workout". How often that happens on a real old phone, or during a
  first sync that keeps totals stale, is not measured.
- A card's lazy chunk that fails to load takes its grace periods (about 3 s), so its error card appears below "Today's
  workout".
