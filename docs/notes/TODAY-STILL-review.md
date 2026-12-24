# TODAY-STILL review (`db320826..5e3023e7`)

**Verdict: READY.** "Start" is drawn in one place on a load, and no card can stay invisible or unpressable. One
medium follow-up (the 2 s deadline, M1) and three small ones. No app code was changed.

## Findings

### M1 (medium): on a slow phone's first load, Nutrition lands below "Today's workout"
`apps/web/src/features/today/useCardsReveal.ts:12` (`TODAY_REVEAL_DEADLINE_MS = 2000`).

Measured with a timing-mark build, Chromium at 390×844, loaded test profile, CPU slowed, 5 warm and 5 cold visits per
rate. "Cold" here is a fresh database, so the totals are computed for the first time (like the first visit after a sync
or an import).

| CPU slowed | Warm: a card late | Cold: a card late | Cold: how long after the deadline it was ready |
|---|---|---|---|
| 1× | 0 of 5 | 0 of 5 | – |
| 4× | 0 of 4 | 0 of 5 | – |
| 6× | 0 of 5 | 2 of 5 (Low intake, Nutrition) | 0.24 to 0.45 s |
| 10× | 0 of 5 | 5 of 5 (Low intake, Nutrition) | 1.1 to 1.4 s, where recorded |
| 20× | 5 of 5 | 5 of 5 (almost everything, "Today's workout" too) | 0.2 to 1.4 s |

Nothing moves "Start" when this happens. But the main nutrition card changes place for that visit.
**Recommendation:** raise the deadline to 3000 ms. It would have covered every late card at 6× and most at 10× and
20× (some of those were not recorded to the end, so this is not certain), and it costs time only when a card would
otherwise be late. The price: with a read that hangs or fails, "Start" shows 1 s later. A rule by card type would be
more code for little gain. The first sync itself was not reproduced.

### L1 (low): a failed low-intake read is never "done"
`apps/web/src/features/targets/TodayCards.tsx:35-37` and `wellbeing/LowIntakeCard.tsx:34-38`.
If the 28-day totals fail to compute and no value is stored (`status === 'error'`, `value === undefined`), the card
draws nothing and never reports ready. Every visit then waits the full 2 s. The weight and progress cards count
`error` as ready; this one should too. Found by reading the code, not forced.

### L2 (low): Customize does not show a move of a late card until the next visit
`apps/web/src/features/today/useCardsReveal.ts:49-54`. The late set is fixed for the visit and applied after the
user's order, so "Move up" on a card that was late changes the sheet but not the page. Read from the code.

### N1 (nit): a doc comment moved to the wrong symbol
`apps/web/src/app/ErrorBoundary.tsx:95-101`: "Local boundary wrapping each Today card…" now sits above
`FailedCardReady`, not `CardErrorBoundary`.

## The gate, case by case
| Case | Result | How checked |
|---|---|---|
| Card never reports | Column shows at 2 s whatever happens (one timer, `useCardsReveal.ts:40-48`); the card goes below | code, unit tests, forced tests |
| Reports too early | None found: stale totals are excluded, settings and targets wait for the stored rows | code |
| New user, no data | Shown, no grey box or loading left | browser |
| Numbers-light | Shown, weight card draws nothing | browser |
| "Today's workout" hidden | No wait (shown at 138 ms desktop, 408 ms iPhone) | browser |
| Reordered first or last | Order kept, shown | browser |
| Removed or signed-out database | Kit card reports ready; other cards read as before | code |
| Midnight | The gate stays open; data changes can move cards, as before this change | code |
| Leave and come back in the app | 0 grey frames and 0 loading frames, old and new | browser, desktop and iPhone |
| Scroll restore on Back | Today returns to the top in both builds: no difference | browser |
| Reduced motion | The pulse is `motion-safe` | code |
| Background tab | One single timer; throttling delays it by about a second at most | code, not run |
| Card error and Retry | A failed card counts as ready; Retry after the reveal changes nothing in the gate | code; Today chunk-failure spec |
| Late card: does anything move "Start"? | No: late cards go after it. Visual, keyboard and reading order stay the same (DOM order) | code, forced tests |

## Start-up (own runs)
Old and new builds served side by side, 3 alternating rounds of 10 warm and 10 cold visits, loaded profile, shared
server (load 4 to 12). ms to the frame, p50 / p95. "Start" is the button inside "Today's workout".

| Project, visit | First content, old → new | "Start" visible and usable, old → new | Places "Start" was drawn, old → new |
|---|---|---|---|
| iPhone WebKit, warm | 220 / 324 → 208 / 303 | 346 / 483 → 355 / 465 | 1 or 2 → 1 |
| iPhone WebKit, cold | 355 / 370 → 354 / 370 | 995 / 1013 → 936 / 973 | 1 → 1 |
| Desktop Chromium, warm | 195 / 246 → 181 / 235 | 247 / 563 → 398 / 586 | 1 to 4 → 1 |
| Desktop Chromium, cold | 207 / 274 → 193 / 252 | 523 / 657 → 670 / 792 | 2 or 3 → 1 |

iPhone is level or faster. Desktop "Start" is about 150 ms later at p50 (the author had +72 warm, +150 cold).

**What "Start" waits for.** The last reads are the computed totals: the 28-day one of the low-intake card and today's
for Nutrition. "Today's workout" itself is ready about 50 ms (warm) and 100 ms (cold) earlier at 1×, and about 600 ms
earlier at 4× cold. The settings-only cards are ready before it, so the extra settings and targets reads are not what
holds the page.

**Cheap change to try (not built, gain not measured):** let the totals the gate waits for compute at once instead of
at idle (`db/derived.ts:200`, `runWhenIdle`: a fixed 50 ms wait on Safari, up to 2 s on a busy Chromium). The reads
already run in parallel.

## Extra reads
`useSettingsRead` and `useTargetsRead` return `true` every time, and `dexie-react-hooks` skips the render when the
value is unchanged. So each adds one state change at mount and none later; a diary write does not re-run them, a
settings or targets change re-runs the query without a render. 

Tap speed, desktop WebKit, pointer down to the next changed frame, 20 taps each, old → new, p50 / p95 ms:
logging a recent food 47 / 117 → 47 / 117; "Add 250 ml water" on Today 164 / 201 → 20 / 205. Not slower (the water
p50 jumps between two levels, so read it as "no slower", not as a gain).

## Forced tests and weakened tests
`today-lost-click.spec.ts` run against a `db320826` build: 58 of 58 fail on each of the three projects. On this
branch it passes on all three (once each, in the runs below). The old three scenarios of `today-lost-click.spec.ts` were replaced by a matrix that contains them; no other
existing test changed (two unit test files only gained tests).

## Checks on this branch (app code equals `5e3023e7`)
- `format:check`, `check:case`, `typecheck`, `lint`, `test:scripts`: pass.
- Unit tests: 360 files, 5285 passed, 3 skipped.
- `build`, `check:bundle` (13.91 KB headroom), `perf:chunks`: pass.
- `today-lost-click`, `ui-refresh-today`, `nutrition-today`, `journeys/training-session`, `nav-back`, all of `e2e/a11y`:
  desktop Chromium 141 passed, 4 skipped; desktop WebKit 123 passed, 22 skipped; iPhone WebKit 132 passed, 12 skipped,
  1 failed: `nav-back.spec.ts:412` ([NAV-B M-1], a history page, not Today). It then passed 5 of 5 alone on the new
  build and 5 of 5 on the old one, so it is load-flaky.

## Stays unproven
- No real iPhone, no real screen reader. Whether a reader says the empty "Loading today's cards" status is untested.
- A first sync on a second device was not run.
- CPU slowing is Chromium only.
- The full browser run (it comes later, with another fix).
