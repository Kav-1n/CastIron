# LOST-CLICK: why "Verify my kit" did not navigate once

Branch `Kav1n/lost-click`, from `b7b8dc6e` (tip of `Kav1n/castiron-next`).

## Verdict

- **A real user can lose this tap.** The "Encrypted storage" meter appears above the recovery-kit card when
  `GET /api/account` answers, and pushes **Verify my kit** down by more than its own height (44 px). A press that
  spans that moment is released off the button, so nothing happens. A tap aimed just before it misses too.
- **It is older than this line.** The same forced test fails on `6e8880af`'s app code on all three browser projects.
- **It does not block merging `Kav1n/castiron-next` into `6e8880af`.** `6e8880af` already has the bug, and the line
  does not change `AccountPage.tsx`, the kit card, `Button` or `Progress` (in `features/account` only the preload
  export was added).

## Evidence

From the failed run's trace (times are the trace's clock, ms):

| Time | Event |
|---|---|
| 494979 | `GET /api/account` sent (57.5 ms, so answered about 495037) |
| 495042 | Playwright measures the button: top 318.8, clicks y 340.8. The page has no meter |
| 495046–495059 | the click is performed |
| 495066 | snapshot: the meter is in the card above; the button has `data-focused` |
| 495071 | screen frame: the card has moved down |

**Proven** (forced): holding the summary request, pressing the button, releasing the request and then releasing the
button does not navigate, in desktop-chromium, iphone-webkit and desktop-webkit, on `b7b8dc6e` and on `6e8880af`'s
app code.

**Inferred**: that the failed run had exactly this order. The focus says the press reached the button, and the meter
arrived within the same 25 ms; the trace does not record the individual mouse events or `onPress`.

The start-up preload and the NAV-RACE scroll restore are not involved in the forced reproduction, which fails the same
way without them (on `6e8880af`).

## Fix

`AccountPage.tsx`: the meter is drawn as soon as the page is (unless offline), with "Storage use not loaded yet" until
the summary arrives (also what stays if the request fails). Its text row is always two lines high, because a long value
("1.8 MB of 50 MB used · 1,420 records") wraps on a phone and would otherwise move the card by a line. Visible effect:
slightly more space above the label when the value fits on one line.

## Test

`e2e/account-flows.spec.ts` [AC-6] now always takes the bad order: it holds the summary, presses, releases the
summary, checks the button has not moved, and releases the button. No timeout or retry was changed.

## Checks

| Check | Result |
|---|---|
| Final [AC-6] with the old `AccountPage.tsx`, three projects | 3 failed (the card moves) |
| `format:check`, `typecheck`, `lint:changed` | pass |
| `vitest run apps/web/src/features/account` | 6 files, 43 passed |
| `npm run build`, `check:bundle` | pass, 14.34 KB gzip headroom |
| `e2e/account-flows.spec.ts`, three projects, `--retries=0` | 21 passed |

One earlier account-flows run with the fix had 4 failures: three from a wrong assertion of mine (it compared the
pressed button's box, which is drawn at 0.985 scale; it now compares the card's), and one iphone-webkit [AC-2] at
`e2e:259`, a 240 s timeout in `dismissToasts` (`e2e/support/account-nav.ts:20`): the toast it was clicking went away
by itself and the next `click` waited for one that no longer existed. It passed in both later full runs of the spec.
The helper is fixed in a follow-up commit (below).

## Follow-up: `dismissToasts`

The helper now clicks the button it saw (an element handle). If that click throws and the button is no longer in the
page, the toast left by itself and counts as dismissed. At the end no dismiss button may remain (default expect
timeout), so a toast that stays now fails the caller; before, the helper returned silently after three clicks.

`e2e/dismiss-toasts.spec.ts` forces both orders with a stand-in button: one that never stops moving and removes itself
during the click, and one that stays.

| Check | Result |
|---|---|
| New spec with the old helper, three projects | 6 failed: `locator.click` test timeout (as in [AC-2]); stuck toast not reported |
| `format:check`, `typecheck`, `lint` | pass |
| `dismiss-toasts`, `account-flows`, `account-safety`, three projects, `--retries=0` | 39 passed |
| [AC-2] second-context sign-in, iphone-webkit, `--repeat-each=10` | 10 passed |

## Left open (not changed)

- On `/account`, the kit card itself appears after the settings load, and for a moment the "You haven't verified your
  recovery kit yet" line shows instead (seen in the trace's frames: settings read as defaults first). That moves the
  account rows below; it is older than this line too, and was not forced here.
- Going offline still removes the meter and adds a banner, which moves the page.
