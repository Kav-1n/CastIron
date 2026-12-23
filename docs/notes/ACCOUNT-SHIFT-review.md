# ACCOUNT-SHIFT review

**Verdict: READY.** No finding blocks the merge. The three app fixes do what the note says, and their tests fail on the
old app code. Branch `Kav1n/account-shift-review` from `652c3464`, range `31fc9331..652c3464`. No app code changed.

## Findings

| # | Severity | Where | Finding |
|---|---|---|---|
| 1 | Low, cosmetic | `apps/web/src/ui/Progress.tsx:86` | `items-end` puts a short value at the bottom of the reserved box, so the blank space is **between "Encrypted storage" and the value**, not under the value as `docs/notes/ACCOUNT-SHIFT.md:20` says. At 320 px and 100 % text it reads as a stray empty line ("3 KB of 50 MB used" and "couldn't be loaded"). `items-start` would keep the value next to its label at the same height. Kavin's call on the look. |
| 2 | Low | `apps/web/src/features/account/AccountPage.tsx:346` | On a direct load, the status card is sometimes painted one or two frames before the kit card and rows (12–78 ms; in desktop Chromium 5 of 18 loads with a held summary and 3 of 6 quick loads, fewer in WebKit; on a loaded server). Old code: never in the same runs. In-app navigation: never. Nothing moves; the lower part appears. |
| 3 | Low | `apps/web/src/features/account/AccountPage.tsx:346` | While another write holds `settings`, the page is the status card and nothing below: no rows, no Sign out, no loading sign. It filled in as soon as the write ended. Accepted in the author's note; recorded here as the one half-drawn state. |
| 4 | Low, only with a non-default `QUOTA_BYTES` | `apps/web/src/features/account/AccountPage.tsx:77`, `:86` | The reserved text assumes 50 MB until the answer and always "9.9 MB" used. A larger quota has longer texts ("500 MB", "1,023 MB"), so the height could change where that crosses a line break. From the code, not measured. |
| 5 | Note | `e2e/account-flows.spec.ts:663` | The height test only goes from "not loaded yet" to the longest value. A short value and the failed text are not asserted (the review probe measured both: no change). |
| 6 | Medium, **older than this change** | `apps/web/src/features/account/AccountPage.tsx:72`, `:287` | At 320 px and 200 % text the status line shrinks from two lines (84 px) to one (42 px) while loading, and everything below moves up 42 px, rows included. Same on the old code. It is the largest movement left while loading; worth its own task. The likely cause is "Waiting for first sync" turning into "Synced just now" (inferred, the text was not recorded). |
| 7 | Low, **older than this change** | page header | At 390 px the header title sometimes moves down 48 px after first paint (desktop Chromium, old and new). Probably the back link's label arriving late; seen with the "Create account" label left from signup. Cause not verified. |
| 8 | Unchanged | `AccountPage.tsx` offline branch | Going offline removes the meter and adds a banner, so rows move (up to 319 px at 320 px and 200 %). Back online, every position returns exactly. |

## The five questions

**Empty or half drawn.** First visit, signed out and offline states do not wait for settings (only the signed-in branch
reads them). A held settings write gives finding 3. A settings read that throws shows the route error screen
("Page unavailable"), on the old code too. A failed summary request shows the new text. A closed database
(`DatabaseClosedError`, which Dexie's live query swallows) would leave the lower part absent: from the code, not tried.

**Focus, scroll restore, heading.** Back from "Delete account" put focus on that link and restored the scroll as the
old code did (offsets differ only by the meter's new height), at 320, 390 (100 and 200 %) and 1440 px on all three
projects; reload restored the scroll position exactly. The probe read the offset before Playwright's own
scroll-to-click, so at 320 px and at 200 % an exact Back offset is not proven by it. `nav-back` passes. The `h1` is drawn from the first render, and the focus-to-`main` code is untouched.

**Flash.** Finding 2.

**Movement.** Measured every frame from first paint, on direct loads at 320, 390 and 1440 px, 100 and 200 % text, with
a short, long and failed summary held back 900 ms, on three projects (54 loads), plus 18 loads with the kit card due.
The meter's height never changed. The kit card, reminder and rows moved only together with the status line or the header (findings 6 and 7).
No sideways overflow. Old code in the same probe: meter 53 → 74 px and 141 → 183 px with the rows pushed down. At
1440 px and 100 % the meter is 32 px (53 before).

**Tests on the old app code** (`AccountPage.tsx`, `KitCheckTodayCard.tsx`, `Progress.tsx` from `31fc9331`, then restored):

| Test | Result |
|---|---|
| `AccountPage.states.test.tsx` | 4 new tests failed, 12 passed |
| E2E `[ACCOUNT-SHIFT]` meter height | failed on all three projects (53 → 74, 141 → 183 px) |
| `dismiss-toasts` with the **old helper** | "click does nothing" failed on all three (the old helper passed such a click). "Stays on screen" also failed, only on the new message text: the old helper did reject it |

The new helper still rejects a stuck toast (`dismiss-toasts.spec.ts`, both cases pass on three projects).

## Checks (on `652c3464`)

| Check | Result |
|---|---|
| `format:check`, `typecheck`, `lint` | pass |
| All unit tests, `vitest run --maxWorkers=2` | 358 files, 5277 passed, 3 skipped |
| `npm run build`, `check:bundle` | pass, 14.35 KB gzip headroom |
| `account-flows`, `dismiss-toasts`, `journeys/account-sync`, `account-safety`, `nav-back`, three projects, `--retries=0` | 99 passed, 9 skipped by the specs |

The temporary probe spec was removed. Its runs ended "failed" on the suite's console guard only (its own aborted
requests, and WebKit's CSP message during screenshots, on old and new alike); the measurements were written before that.

Screenshots (not committed): `.shots/ACCOUNT-SHIFT-review/new/` and `old/`, light and dark.

## Unproven

A real iPhone and Safari; VoiceOver; a slow real device (the flash in finding 2); a closed or blocked-on-upgrade
database; a non-default quota; a freshly signed-in device whose first pull changes `recoveryKitCheckedAt` after the card
is drawn (that would still add or remove the card); the toast helper under repeat loops; full `npm run ci`,
`journeys/data-portability` and `q3-1s-signed-in.visual.ts` (not run here).
