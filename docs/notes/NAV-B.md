# NAV-B — Back goes where you came from (P3, P7, P6)

Batch 16. Branch `Kav1n/nav-b-back` (base 582e214, merged with `refs/coord/batch15b` = 8a02a8b). Builds P3, P7 and
P6 from `docs/qa/NAV-1.md` §5, plus the one-back-link-style addendum (msg_6cbd6b988cbe) and the "Back to History"
filter item (msg_f07905c74df0, item 2).

## Outcome

- **P3 (a) in-app stack.** `app/navStack.ts` keeps the visited pages per history entry (index `__TSR_index`,
  checked against `__TSR_key`). Every header back link (`PageHeader` and the logger header) reads "Back to <previous
  page's title>" and calls `history.back()`. With no previous in-app page (cold start, deep link, Home Screen
  launch, a new tab) it uses the page's fixed `backLink` and navigates to it; it never calls `history.back()` at the
  first entry. Long titles truncate; the full name stays in the accessible name. Tab roots have no back link.
- **P3 (b) scroll and focus.** The stack saves each entry's scroll position and the element that opened the next
  page. After Back/Forward it restores both once the page is drawn, the router is idle and the page is tall enough
  (History rows past 40 included), with a 3 s deadline. Forward navigation keeps the shell's scroll-to-top and the
  focus move to `main`. With nothing to refocus, focus goes to `main`.
- **P3 (c) History filters.** History rows and the desktop "Edit workout" link pass `from=<History href>`;
  `safeBackHref` accepts only an in-app `/train/history` path. The past-workout header and the after-delete navigate
  use it (the delete goes back in history when there is a previous page), else bare `/train/history`.
- **P7 logger.** The tab bar stays. The back control is the minimize icon plus the origin's name ("Today"),
  accessible name "Minimize workout, back to Today"; a past workout shows the chevron plus the name. The tab bar is
  `inert` while the docked number pad is open. It fits at 320 × 568 with 200% text. On a past workout at 390 px the
  unit and "Share summary card" buttons wrap under the name (the labelled back link left no room beside it, and the
  name broke into "Lower / B"); the header is about 30 px taller than before.
- **P6 tab highlight.** Phone: `/check-in` opened from Today sits under Today; `/targets` opened from `/progress*`
  sits under Progress; otherwise More. `aria-current` moves with the highlight. Desktop sidebar: only the check-in
  opened from Today highlights Today (Targets keeps its own Secondary item). With nothing kept, today's mapping.
- **Addendum, one back-link style.** A labelled back link (`showLabel`) now defaults its accessible name to
  "Back to <label>". Applied to the History list header ("Train"), the Train exercise page and, through
  `progress/chrome.tsx`'s `PageShell` (already `showLabel: true`, no edit needed), the Progress exercise page. The
  stack's previous-page title replaces the label in both the visible text and the accessible name.
- **Found on the way (fixed).** On desktop, selecting a History row (`?selected=`, a replace) scrolled the window
  to the top, because the router resets scroll on every navigation; selecting row 45 lost the user's place. The
  History search updates now pass `resetScroll: false`.

### Taps (NAV-1 §5 paths, 390 / 1440)

| Path | Before | After |
|---|---|---|
| Train hub → past workout → back to the hub | 2 (lands on History, then Train) | **1** / same |
| Filtered History → row 45 → back | 1 + filters lost + Show more + scroll | **1**; filters, row, scroll, focus kept |
| Filtered History → past workout → Delete | lands on bare History (filters lost) | filtered History |
| Today → Resume → logger → back | 2 (lands on Train, then Today) | **1** ("Minimize workout, back to Today") |
| Logger → exercise info → back | 2+ (lands on Exercises) | **1** ("Back to Upper A") |
| Logger → Food | 1 | 1 (tab bar kept) |

## Files changed

- `apps/web/src/app/navStack.ts` (new): the stack, sessionStorage persistence, focus marks, the restore loop.
- `apps/web/src/app/router.tsx`: `attachNavStack(appRouter, { persist: history === undefined })`.
- `apps/web/src/app/Shell.tsx`: `NavBackContext` provider, forward-only scroll/focus effect, `originTab()` (P6),
  number-pad flag and `inert` tab bar (P7).
- `apps/web/src/ui/PageHeader.tsx`: `NavBackContext`, `useNavPrevious`, `useBackTarget`, `useNavEntryState`,
  `safeBackHref`, `BACK_LABEL`; `HeaderBackLink` is a plain `<a>` with `data-back-source="stack|fallback"`.
- `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx`: header back/minimize control, `from`, number-pad
  flag, after-delete navigate, past-workout header wrap. Not `logger/copy.ts`.
- `apps/web/src/features/training/history/HistoryPage.tsx`: row limit kept per entry, `from` on rows and "Edit
  workout", `resetScroll: false`, labelled header link.
- `apps/web/src/features/training/exercises/ExerciseDetailPage.tsx`: labelled back link.
- `docs/design/ia.md` §1.1 #3 (below).
- Tests: `app/navStack.test.ts` (new, 9), `ui/PageHeader.test.tsx` (+3, 1 label updated), `app/Shell.test.tsx`
  (+`originTab`, 1 label updated), `e2e/nav-back.spec.ts` (new, 11), `e2e/settings-general.spec.ts` (1 label).

### ia.md §1.1 #3

Old:

> 3. On `/train/workout/$id` **when status is `active`** — replaced by the workout's own sticky header (with
> back/minimize button so the user can still jump to Food/Today while the workout stays active in the floating bar)
> and inline rest/finish controls.

New:

> 3. Not on `/train/workout/$id`: the tab bar **stays**, also while the workout is `active` (NAV-B P7). The
> workout's sticky header has a minimize control that names where the user came from ("Today", accessible name
> "Minimize workout, back to Today"); it goes back there while the workout stays active in the floating bar. While
> the docked number pad is open the tab bar sits under it and is inert (not focusable, not tappable).

### Existing E2E assertions changed

- `e2e/settings-general.spec.ts:670` `measureFlowHeader(page, /^Settings$/)` → `/^Back to Settings$/`: the
  labelled back link's accessible name is now "Back to Settings" (addendum's one style). Nothing else needed a
  change: `ui-refresh-training` "Back to Exercises", `training-repeat-times` "Back to History" and `checkin-flow`
  "Back to Today" still match (their flows have no previous in-app page or the previous page has that title).
- `e2e/visual/nav.visual.ts`: no change; its back-link detection matches "Back to …" names generically.

## Commands and results

Every bash session ran the AGENTS.md nvm line, `E2E_PORT=4985`. Playwright: one spec file per run,
`--workers=1`, `nice -n 10`, `timeout`, against one production build. Load averages are the 1/5/15-minute values
at the start of each run.

### Fail before (base 582e214 build, `e2e/nav-back.spec.ts`)

- desktop-chromium: 10 failed, 1 skipped (the number-pad test is phone-only). Load about 45–65.
- iphone-webkit: 10 failed, 1 skipped (the desktop sidebar test). Each failed for the expected reason:
  - no "Back to Train" / "Minimize workout, back to Today" / "Back to Upper A" link (element not found);
  - History Back and Delete landed on bare `/train/history` (filters lost);
  - the checked `from` href was `/train/history` instead of the filtered one;
  - check-in and Targets highlighted More, not Today / Progress (`aria-current` "").
- Two tests were adjusted after this run (the desktop "Edit workout" is activated with focus + Enter, because
  Playwright's click scrolls the sticky preview's link "into view" and moves the window to the top; the P6 "nothing
  kept" step loads a new entry instead of clearing sessionStorage). Both still fail on the base at the same earlier
  assertions (bare `/train/history`; More highlighted on check-in).

### Pass after

| Run | Result | Load |
|---|---|---|
| nav-back, desktop-chromium (pre-merge) | 10 passed, 1 skipped | 20 / 27 / 37 |
| nav-back, iphone-webkit (pre-merge) | 10 passed, 1 skipped | 33 / 30 / 37 |
| nav-back, desktop-chromium (after 15b merge) | 10 passed, 1 skipped | 53 / 42 / 41 |
| nav-back, iphone-webkit (after 15b merge) | 10 passed, 1 skipped | 25 / 32 / 37 |
| a11y/keyboard, desktop-chromium (after merge) | 5 passed, 1 skipped | 43 / 38 / 39 |
| a11y/semantics, desktop-chromium (after merge) | 8 passed | 41 / 38 / 39 |
| a11y/keyboard, iphone-webkit (after merge) | 4 passed, 1 skipped, **1 failed, also on 8a02a8b** | 27 / 30 / 35 |
| shell, desktop-chromium (after merge) | 26 passed | 42 / 42 / 41 |
| shell, iphone-webkit (after merge) | 26 passed | 28 / 30 / 35 |
| training-logger, iphone-webkit (after merge) | 13 passed, 3 skipped | 42 / 33 / 36 |
| settings-general, desktop-chromium (after merge) | 7 passed | 42 / 42 / 41 |
| nav-back, desktop-chromium (after the past-workout header wrap) | 10 passed, 1 skipped | 36 / 45 / 41 |
| nav-back, iphone-webkit (after the past-workout header wrap) | 10 passed, 1 skipped | 23 / 33 / 37 |
| training-logger, desktop-chromium (after the header wrap) | 15 passed, 1 skipped | 24 / 38 / 39 |
| training-repeat-times, desktop-chromium (after the header wrap) | 4 passed | 25 / 35 / 38 |

Affected specs on desktop-chromium before the merge (base 582e214 + NAV-B), each alone:
training-logger 15 passed 1 skipped; training-repeat-times 4; ui-refresh-training 27; progress-exercise 7;
progress-strength 8; checkin-flow 12; checkin-states 12; journeys/check-in 1; nutrition-today 3; account-flows 7;
account-safety 4; about-diagnostics 5; journeys/account-sync 1; journeys/data-portability 1. shell had 1 failure
(Q3-1-7, Today's last control 12 px off under load 50) that passed on the post-merge run; settings-general had the
label failure fixed above.

**Failing on the 15b base too (not NAV-B; checked on a clean 8a02a8b worktree build, same error):**

1. `e2e/targets-editor.spec.ts:453` [TG-1] desktop-chromium: "Lightly active" radio label 402 px tall at
   320 × 568 @ 200%, clipped below the viewport.
2. `e2e/journeys/training-session.spec.ts:279` (TR-12 & TR-13) desktop-chromium: the Progress exercise Sessions
   row "Upper Bench & Pull · Dec 1, 2026 · 111 kg" is not found (line 325).
3. `e2e/a11y/keyboard.spec.ts:328` iphone-webkit: focus ring contrast at Today's "Start Upper A" (base 1.00:1,
   ours 1.12:1; the ring is white on white).

### Checks

- Vitest (`--maxWorkers=2`): navStack, PageHeader, Shell, hub-history-q3f3d, TodayCardEntry.remount, ScanPage,
  AskAiPage, account, logger hv1-integration, history hv1-dst, progress ExerciseDetail, WorkoutTimesDialog.clock:
  12 files, 182 tests passed, before and after the 15b merge.
- After the merge: `npx prettier --check` on the changed files: clean. `npm run typecheck`: exit 0.
  `LINT_BASE=582e214 npm run lint:changed`: clean (38 files changed since 582e214, the merge included).
- `npm run build`: ok. `npm run check:bundle`: PASS, initial JS 190.93 KB gzip of 200 KB (9.07 KB headroom);
  `navStack.ts` is 10.83 KB raw in the Shell chunk.

## Decisions

- **Stack keyed by the router's history index and key.** The browser history API does not expose the previous
  entry; TanStack's `__TSR_index` gives the position and `__TSR_key` proves the entry is the one the stack saw. An
  entry it never saw (or saw before a reset) drops everything before it, so no label lies.
- **sessionStorage persistence** (`castiron.navStack.v1`, written on every change and on `pagehide`): kept across a
  reload in the same tab; empty in a new tab or after a relaunch, where the fixed parents apply.
- **Restore after the data loads:** a `requestAnimationFrame` loop waits for the router to be idle, the page to be
  tall enough for the saved position and the activated element to exist (1.5 s), with a 3 s deadline.
  `history.scrollRestoration = 'manual'` because the browser's own restore jumps before the list has loaded.
- **Hooks in `ui/PageHeader.tsx`, wiring in `app/`:** lint forbids features importing `app/`, and `ui/` may import
  only lib/core/packages, so the context and hooks live with the header and the stack implementation in `app/`.
- **Label caps:** `PageHeader` label `max-w-[min(14rem,55vw)]`; the logger control the same, so "Today" fits at
  320 px with 200% text (the 9rem/32vw cap cut it off).
- **The number pad flag** is a `data-numpad-open` dataset flag on `<html>` read by the shell, so the logger does not
  import shell code.

## Open issues and follow-ups

- **Q4-BUG-1 (`e2e/a11y/axe.spec.ts:345`, test.fixme):** the logger's not-found branch (`/train/workout/<missing>`)
  still shows an h2 and no h1. NAV-B did not edit that branch; it is for the NAV-B fix round.
- Split the NAV-B hooks out of `ui/PageHeader.tsx` into `ui/navBack.ts` (the file grew by about 250 lines).
- `--floating-w` token for the desktop floating width (`Shell.tsx` `lg:w-[380px]` and
  `CustomExerciseEditor.tsx:554`); skipped because `CustomExerciseEditor.tsx` is not NAV-B's file.
- The three failures above that also fail on 8a02a8b.

## iPhone check for Kavin

1. In Safari, open Train, tap a past workout, then tap "Back to Train" at the top. You land on Train in one tap.
2. Open History, pick a program filter, tap "Show more", scroll down and open an old workout. Swipe from the left
   edge to go back. The filter, the long list and your place in it are still there.
3. Do step 2 again in the Home Screen app, using the "Back to History" link instead of the swipe.
4. In the Home Screen app, open an old workout, close the app fully from the app switcher, open it again. Tap the
   back link at the top: it goes to History and stays in the app.
5. Start a workout, go to Today and tap "Resume workout". Log a set so the rest timer runs. The top-left control
   reads "Today" with a minimize icon. Tap it: you are on Today and the workout bar is still at the bottom.
6. Do step 5 in Safari and in the Home Screen app. While the number pad is open, try tapping the tab bar: nothing
   happens until you close the pad.
7. From Today, tap "Review" on the check-in card: the Today tab stays highlighted. From Progress, open Targets: the
   Progress tab stays highlighted.

## Pictures

`.shots/NAV-B/index.html` (before and after side by side, chromium, `before/` and `after/` folders): past workout
from the hub and from History (390, 1440), the History list (390, 1440), the logger from Today at 390 × 844,
320 × 568 with 200% text and 1440 × 900 in light and dark, the tab bar on check-in and Targets, and the addendum
headers (History, Train exercise, Progress exercise at 390 and 320 with 200% text).
