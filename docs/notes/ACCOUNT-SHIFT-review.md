# ACCOUNT-SHIFT review

**Current verdict (second round, tip `a451c6a3`): READY TO MERGE**, with one medium finding and a one-line fix to
decide on. See [Second round](#second-round-a451c6a3). The text down to that heading is the first round.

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

## Second round (`a451c6a3`)

**Verdict: READY TO MERGE.** No blocker or major fault. Range `24fbd9f9..a451c6a3`, reviewed on
`Kav1n/account-shift-final`. No app code or test was changed. `git merge-tree --write-tree 31fc9331 a451c6a3`: clean;
`31fc9331` is an ancestor, so the merged tree is the tip's tree (`b0cb8279`).

### Findings

| # | Severity | Where | Finding |
|---|---|---|---|
| R1 | **Medium, new in this round** | `apps/web/src/features/account/AccountPage.tsx:287` (the text column) | A long device name with no space or hyphen now runs **under "Sync now"** and is partly hidden. "Familienwohnzimmercomputer2026": 70-75 px hidden at 320 px and 8-13 px at 390 px, 100 % text. On `31fc9331` the button moved to its own row and the name showed in full. It needs about 19 or more unbroken characters at 320 px (18 fit). Adding `[overflow-wrap:anywhere]` to that column removed the overlap at all widths, and also an older sideways scroll at 200 % text (tried by injecting the style in the probe, not by a code change). Not blocking because such a name is unusual; it is a one-class fix if wanted before the merge. |
| R2 | Low, look | same card | The reserved room shows as blank space. 320 px, 100 %: one blank line under "Device: iPhone" and one in the meter (card 180 -> 222 px). 390 and 1440 px, 100 %: none added. 320 px, 200 %: two wide blank bands, above "Synced just now" and under "Device" (card 493 -> 619 px in Chromium). My view: fine at 100 %, heavy but tolerable at 200 %. Kavin's call. |
| R3 | Low | `AccountPage.tsx:95`, `LOADING_STATUS_LINES` | The room covers "Syncing 99 changes…". With 1,234 changes the card grows 21 px at 320 px and 42 px at 390 px / 200 %, for example on a large first upload. |
| R4 | Low, older | same card | "Retrying", "Sync paused" and "Offline" lines can be one line longer (21-42 px). Offline also removes the meter: the card shrinks 82 px at 320 px / 100 % (4 px before, when a wrapped line made up the difference), 60 px at 390 px as before. These are changes of state, not loading. |
| R5 | Theoretical | `apps/web/src/features/account/data.ts:80` | `useLiveQuery(..., [])` never reads again if it first ran while the database was marked removed. I found no path that keeps the same page mounted until a sign-in. `useAccountIdentity` passes the flag as a dependency; this could too. |
| R6 | Flaky test, older | `e2e/journeys/training-session.spec.ts:183` | See the gate below. |

First-round findings: 6 (status line 42 px) is fixed. 7 (header 48 px, web font) is decided: not fixed now, a follow-up
for the interface refresh. 1 (gap above a short storage value) is unchanged in the app; the author's note now describes
it correctly.

### The questions

**Status card.** Five names (6 to 30 characters), 320/390/1440 px, 100/200 % text, on old and new builds in three
projects; each status text written into the real layout; synced, offline and back online driven for real. "Retrying"
and "Sync paused" were measured only as written text: aborting the sync requests left the engine at "Offline". While
loading, the card held its height in the new test. Offline and back returns every height. Findings R1-R4.

**Today kit card.** In the browser, with the check old or recent both at boot and at read time, after a reload and after
in-app navigation, on three projects: the card showed when due and no empty slot was left when not. In a temporary unit
test: a rejected settings read reaches the card's error boundary; a removed database releases the slot at once; a
`DatabaseClosedError` leaves it until the slot's 6 s safety timer. A slow read holds only this card's slot (each slot is
separate; the committed test holds the read).

**Start-up.** `perf:startup`, `31fc9331` and tip builds alternated, 3 rounds, nothing else heavy running:

| Project | Old warm p50 | New warm p50 | Old cold p50 | New cold p50 |
|---|---|---|---|---|
| Desktop Chromium | 313, 524, 297 ms | 305, 316, 306 ms | 1055-1062 ms | 1054-1070 ms |
| iPhone WebKit | 575, 566, 555 ms | 560, 560, 553 ms | 1470-1497 ms | 1451-1480 ms |

No slowdown. Desktop Chromium has two warm speeds, as the author said. The perf data has no account.

**ReservedText.** In Chromium and WebKit the reserved strings are absent from the card's accessibility snapshot
(Chromium), `innerText`, `textContent` and a select-all of the card, and `window.find` does not find them. Copy uses the
selection, which was checked; the clipboard itself was not. The meter's heights match the first round.

**New tests on old code.** `KitCheckTodayCard.test.tsx`: 3 of 3 failed on `24fbd9f9` and `31fc9331` app code. The
status card E2E test failed on the `24fbd9f9` build on all three projects (577 -> 619 px syncing, 577 -> 535 px synced),
as the author reported.

### Gate on `a451c6a3`

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| `vitest run` (all, `--maxWorkers=2`) | 359 files, 5,280 passed, 3 skipped |
| `test:scripts` | 54 passed |
| `npm run build`, `check:bundle` | pass, 14.34 KB gzip headroom |
| `perf:chunks` | exit 0; Today cards 5/6 lazy chunks, depth 3/4, no cycles |
| `npm audit` | exit 1: 1 low, 4 moderate; `--audit-level=high` exit 0 |
| Full browser suite, three projects, `--retries=0` | 2,241 tests: **2,040 passed, 200 skipped, 1 failed** |

16 shards, one heavy job each. My 2-hour background limit stopped the loop once, after shard 9; shard 10 was started
again from the beginning. No finished shard was run twice.

**The failure:** `[desktop-chromium] training-session.spec.ts:22`, step TD-1/TD-2 (shard 2). The click on "Start Upper
Bench & Pull" on Today was performed and no readiness dialog opened. Repeated 20 times (`--repeat-each=20`, 40 tests):
**on the tip 40 passed; on `31fc9331` 39 passed and 1 failed with the same error at the same line.** So it happens
without this change. Cause not found; it looks like the lost clicks seen before and deserves its own task. Trace:
`.shots/ACCOUNT-SHIFT-final/shards/2/` (not committed).

### Unproven

A real iPhone and Safari; VoiceOver; "Retrying" and "Sync paused" driven by the real engine; the clipboard; a non-default
quota; `perf:lcp` and unit coverage (not run). Screenshots (not committed): `.shots/ACCOUNT-SHIFT-final/new/` and `old/`.
