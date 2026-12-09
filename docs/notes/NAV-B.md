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

- **Q4-BUG-1, workout half:** fixed in the fix round (below). `e2e/a11y/axe.spec.ts` still marks it `test.fixme`;
  the owner of that file can turn it into `test` (the probe below passed).
- **n-1 follow-up, not done:** `usePinGuard` on the logger's sticky header (at 320 × 568 with 200% text the header,
  the KPI strip and the tab bar cover most of the screen).
- Split the NAV-B hooks out of `ui/PageHeader.tsx` into `ui/navBack.ts` (the file grew by about 250 lines).
- `--floating-w` token for the desktop floating width (`Shell.tsx` `lg:w-[380px]` and
  `CustomExerciseEditor.tsx:554`); skipped because `CustomExerciseEditor.tsx` is not NAV-B's file.
- The three failures above that also fail on 8a02a8b.

## iPhone check for Kavin

1. In Safari, open Train, tap a past workout, then tap "‹ Train" at the top left (VoiceOver reads "Back to Train").
   You land on Train in one tap.
2. Open History, pick a program filter, tap "Show more", scroll down and open an old workout. Swipe from the left
   edge to go back. The filter, the long list and your place in it are still there.
3. Do step 2 again in the Home Screen app, using the "‹ History" link at the top left instead of the swipe.
4. In Safari, open an old workout and copy its address. Open a new Safari tab and paste the address there, so the
   tab has no history. Tap the back link at the top: it goes to History. (Closing the Home Screen app does not test
   this: it always reopens on Today.)
5. Start a workout, go to Today and tap "Resume workout". Log a set so the rest timer runs. The top-left control
   reads "Today" with a minimize icon. Tap it: you are on Today and the workout bar is still at the bottom.
6. Do step 5 in Safari and in the Home Screen app. The number pad covers the tab bar, so check the edges instead:
   tap along the bottom edge of the screen while the pad is open, and no tab opens. With VoiceOver on, swipe right
   through the page while the pad is open: VoiceOver reads the pad and the logger, never the tab bar.
7. From Today, tap "Review" on the check-in card: the Today tab stays highlighted. From Progress, open Targets: the
   Progress tab stays highlighted.

## Pictures

`.shots/NAV-B/index.html` (before and after side by side, chromium, `before/` and `after/` folders): past workout
from the hub and from History (390, 1440), the History list (390, 1440), the logger from Today at 390 × 844,
320 × 568 with 200% text and 1440 × 900 in light and dark, the tab bar on check-in and Targets, and the addendum
headers (History, Train exercise, Progress exercise at 390 and 320 with 200% text).

## Fix round (NAV-B-review, FAIL 0/1/3/3)

Review: `docs/notes/NAV-B-review.md` on `Kav1n/nav-b-review` (8f14ae5), plus K56, K84 and F3 from the fix-round
brief. Base e1131f7 (NAV-B merged with `nav-c-backlinks` cef9d34).

### Outcome per item

- **a. M-1, a late restore no longer moves the page.** The restore (now `app/navRestore.ts`) listens in the capture
  phase for `wheel`, `touchstart`, `pointerdown`, `keydown` and `focusin` while it waits. Any of them cancels it
  (`focusin` on `body` or `main` is the shell's own focus and does not count). It removes its listeners when it
  finishes, when it is cancelled and when a newer navigation replaces it.
- **b. m-1, a plain reload keeps the scroll position.** `startRestore(type)`: `back_forward` restores scroll and
  focus, `reload` restores the scroll position only (focus moves to `main` only if nothing else holds it).
- **c. m-2, stored entries are checked.** `isEntry` requires a non-empty key, an in-app `href` and `pathname`
  (`isAppPath`: starts with one `/`, no `//`, backslash, whitespace or control characters), a finite
  `scrollY >= 0`, `focus` null or a valid mark, and an object `state`. An empty current key drops every stored
  entry. Unit tests reject `javascript:`, `https://` and `//` hrefs.
- **d. m-3, the keypad closes when the workout changes.** The logger resets the keypad when the workout id changes,
  and `numpadOpen` is true only while a workout is shown, so the tab bar never stays `inert` without a pad.
- **e. Q4-BUG-1, workout half.** "Workout not found" is now the page's one h1 (`EmptyState` takes an optional
  `headingLevel`, default 2), with the "Back to Train" link. Probe: NAV-D's `e2e/a11y/axe.spec.ts` with only the
  workout-half `test.fixme` turned into `test`, `-g "missing workout"`, desktop-chromium: 1 passed. Probe deleted;
  `axe.spec.ts` not edited.
- **f. K56, tab labels at 320 px with 200% text.** The tab link's side padding is a fixed 4 px (`px-[4px]`, was
  `px-1` = 0.25 rem, 8 px at 200%), so "Progress" (44 px) has room in its 64 px tab. The K56 reflow test is a
  plain test again and also checks the current, bold "Progress" tab on `/progress`.
- **g. K84, the workout bar no longer covers the editor's Create button.** The shell sets `main`'s bottom padding
  in px (bar bottom + bar height + 8 px) as soon as the floating slot draws (a MutationObserver plus the
  ResizeObserver), and a reader already at the bottom stays at the bottom. `main` has `transition-none`: the
  global Reduce Motion rule (`styles.css`, 0.01 ms transitions on every element) still held the old padding for a
  frame or more on WebKit, which was the rest of the delay. The empty band above the bar is 16 px narrower.
- **h. F3, library editors go back where they came from.** `EditorShell`'s back link uses `useBackTarget`: "Back to
  Today" (the stack) when opened from Today; on a cold load its list ("Back to Custom foods"). `FoodEditor` passes
  `onLeave` so its draft is dropped as before.
- **i. n-1, the past-workout header is one row at 390 px.** `ShareSummaryButton` has an optional `compactLabel`
  (default false, so the finish sheet is unchanged). The past-workout header passes it: "Share" below 640 px,
  "Share summary card" from 640 px; the accessible name is "Share summary card" in both (WCAG 2.5.3). The shorter
  label alone was not enough: the name box's flex basis (15 rem) still pushed the buttons to a second row, so it is
  now 12 rem. With 200% text at 320 px the name box wraps under the back link (`flex-wrap`, name basis 6 rem)
  instead of breaking "Lower B" mid-word; the unit and Share buttons sit on the next row as before.
- **j. n-2, bundle.** `safeBackHref` moved from `ui/PageHeader.tsx` to `features/training/logger/backHref.ts`
  (its only caller is the lazy logger). One route-title table, `app/routeTitles.ts`, gives the back labels and
  the document titles (`Shell.tsx`'s `routeDocumentTitle` is gone). The restore code loads on first use
  (`import('./navRestore')`, 729 B gzip, out of the initial bundle).
- **k. n-3, iPhone steps.** Steps 1, 3, 4 and 6 above now name the visible labels ("‹ Train", "‹ History"), use a
  new Safari tab for the deep link and check the tab bar at the screen edge and with VoiceOver.

### Files changed in the fix round

- `apps/web/src/app/navStack.ts`: entry checks, reload restore, lazy restore, titles from `routeTitles.ts`.
- `apps/web/src/app/navRestore.ts` (new): the restore loop with the input listeners.
- `apps/web/src/app/routeTitles.ts` and `routeTitles.test.ts` (new, 3 tests): one route-title table.
- `apps/web/src/app/navStack.test.ts`: 19 tests (entry checks, reload, cancel on input, listener removal).
- `apps/web/src/app/Shell.tsx`: `documentTitle()`, K56 tab padding, K84 floating room, `transition-none` on `main`.
- `apps/web/src/ui/PageHeader.tsx` and `PageHeader.test.tsx`: `safeBackHref` and its test moved out.
- `apps/web/src/features/training/logger/backHref.ts` and `backHref.test.ts` (new).
- `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx`: keypad reset, `numpadOpen` guard, not-found h1,
  `compactLabel`, past-header flex bases and wrap.
- `apps/web/src/features/training/share/ShareSummaryButton.tsx` and `ShareSummaryButton.test.tsx` (new, 2 tests:
  compact visible text and accessible name).
- `apps/web/src/ui/Feedback.tsx`: optional `headingLevel` on `EmptyState`.
- `apps/web/src/features/nutrition/library/EditorShell.tsx` and `foods/FoodEditor.tsx` (F3).
- `e2e/nav-back.spec.ts`: 7 new tests ([NAV-B M-1], [NAV-B m-1], [NAV-B m-3], [Q4-BUG-1], [NAV-B F3], [K84] at
  390 × 844 and at 320 × 568 with 200% text). `e2e/a11y/reflow.spec.ts`: K56 test.
- `docs/notes/NAV-B.md`. `docs/design/ia.md`: no change (no back rule changed).

### Measurements (390 × 844 unless named; `.shots/NAV-B-fix/`)

| What | Before (e1131f7) | After |
|---|---|---|
| Create vs bar the moment the bar shows, WebKit 390 | −9.6 px (under the bar) | 36.4 px |
| Same at 320 × 568, 200% text (E2E) | −10.0 px | ≥ 0 (passes) |
| Create to bar at full scroll, WebKit 390 | 52.4 px | 36 px |
| Same at 320 × 568, 200% text | not measured at 200% before | 64.4 px (editor's own space doubles) |
| Past-workout header height / button text | 167.1 px, "Share summary card" | 133.5 px (one row), "Share" |
| Past-workout header, 320 × 568, 200% text | not measured | name on its own row, no overflow |
| Missing workout | h1 count 0 (h2 only) | 1 h1, "Back to Train" |
| Library editor back at 390 from Today | "Custom foods" → `/food/library/foods` | "Today" → `/today` |
| "Progress" label in its tab, 320 px, 200% | 44 px in 48 px (limit 43.2) | 45 px (WebKit 47) in 56 px, one row |

### Fail before, pass after

Each new test failed on a build of the base code and passes on the fix (load averages at the start of the run).

| Test | Project | Before | After |
|---|---|---|---|
| navStack unit (19) | vitest | 9 failed on the old logic | 19 passed |
| ShareSummaryButton compact | vitest | fails (no `compactLabel` prop) | 2 passed |
| [NAV-B M-1] | desktop-chromium, iphone-webkit | focus "inactive", page moved (load 41 / 48) | passed |
| [NAV-B m-1] | desktop-chromium, iphone-webkit | scrollY 0 (load 60 / 53) | passed |
| [NAV-B m-3] | iphone-webkit (phone only) | pad still visible (load 48) | passed |
| [Q4-BUG-1] | desktop-chromium, iphone-webkit | no h1 (load 41 / 48) | passed |
| [NAV-B F3] | desktop-chromium, iphone-webkit | back link not found (load 41 / 48) | passed |
| [K84] 390 and 320/200% | iphone-webkit (phone only) | −9.6 px and −10.0 px (load 60) | passed |
| K56 reflow | desktop-chromium | label 44 > 43.2 | passed, both projects |

- The keyless navStack unit test passes on the old code too; it is a guard, not a fail-before claim.
- [NAV-B m-1] uses the real clock: Playwright's fake clock replaces `performance`, so
  `getEntriesByType('navigation')` was empty and the page could not tell it was reloaded. With the fake clock the
  test failed on the fix too; the before run above used the real clock.
- [K84] first still failed on WebKit with the MutationObserver alone (−9.6 px at 390): the Reduce Motion
  transition on `main` (the E2E sessions emulate `reducedMotion: 'reduce'`). `transition-none` fixed it.

### Commands and results (fix round)

| Command | Result | Load |
|---|---|---|
| `npm run typecheck` | exit 0 | 56 / 55 / 57 |
| vitest `--maxWorkers=2`: navStack, routeTitles, backHref, Shell, share, library | 24 of 25 files, 237 passed (1) | 57 |
| vitest from the root: b6b2-integration, `ui/`, `training/logger/` (18 files) | 114 tests passed | 70 / 59 / 58 |
| `npm run build`; `npm run check:bundle` | ok; PASS, 8.59 KB headroom (was 9.07) | 64 / 60 / 59 |
| `npx prettier --check` and `npx eslint` on the 18 changed TS files and this note | clean | about 55 |
| nav-back, desktop-chromium | 14 passed, 4 skipped (phone-only) | 55 / 59 / 58 |
| nav-back, iphone-webkit | 17 passed, 1 skipped (desktop sidebar) | 61 / 60 / 59 |
| a11y/reflow, desktop-chromium | 6 passed, 2 skipped (K56 included) | 70 / 67 / 62 |
| a11y/reflow, iphone-webkit | 6 passed, 2 skipped (K56 included) | 63 / 65 / 62 |
| Q4-BUG-1 axe probe, desktop-chromium | 1 passed | 48 / 60 / 60 |
| training-hub-layout, iphone-webkit | 4 passed, 2 skipped | 52 / 60 / 60 |
| nav-backlinks, desktop-chromium | 5 passed | 49 / 59 / 60 |
| shell, desktop-chromium | 25 passed, 1 failed (Q3-1-7, below) | 39 / 55 / 59 |
| shell, desktop-chromium, Q3-1-7 alone, 3 runs | 3 passed | 19 / 34 / 49 |
| shell, whole spec again: desktop-chromium; iphone-webkit | 26 passed; 26 passed | 13 / 32 / 47; 16 / 29 / 46 |
| settings-general, desktop-chromium | 7 passed | 34 / 50 / 57 |
| training-logger, iphone-webkit | 13 passed, 3 skipped | 26 / 47 / 55 |
| nutrition-library, iphone-webkit | 7 passed, 5 skipped | 30 / 42 / 52 |
| Past-header change, rebuilt: probe at 390 and 320 × 568 at 200%, iphone-webkit | 133.5 px, one row; fits | 19 |
| vitest `--maxWorkers=2`: `training/logger`, `training/share` | 9 files, 30 tests passed | 38 |
| training-logger, iphone-webkit; desktop-chromium | 13 passed; 15 passed | 32; 34 |
| nav-back, iphone-webkit; desktop-chromium | 17 passed; 14 passed | 35; 14 |
| `npm run check:bundle`; `npm run typecheck`; prettier and eslint on the logger | PASS, 8.58 KB; exit 0; clean | 12 |

- (1) b6b2 needs the repo root as cwd; it passed in the run from the root.
- **Q3-1-7 in the shell run:** "Today @ 100%: last content block bottom (722.2) at or above the workout bar top
  (718)". With the K84 change the content ends 8 px above the bar (was 24 px), so a page that grows by 12 px after
  the test's last scroll now shows. A probe at full scroll found nothing past the content end (710.2 < 718), and
  the test passed alone three times. NAV-B's first round saw the same test fail once under load 50 with the old
  padding. If batch CI shows it again, the gap (`FLOATING_GAP_PX` in `Shell.tsx`) can go back up to 24 px.
- Bundle: 9.07 → 8.59 KB headroom. Reverting one file at a time to e1131f7: Shell → 8.71, navStack → 8.78,
  PageHeader → 8.59, Feedback → 8.61. The fixes (entry checks, K84, the title table) cost more than n-2's moves
  saved; the restore loop (729 B gzip) is out of the initial bundle.

### Decisions (fix round)

- **K56 headroom:** labels must fit in 90% of the tab's content box, for an iPhone system font up to 10% wider
  than the test machine's. A fixed 4 px side padding gives that at 320 px with 200% text; the tap target is
  unchanged (the whole tab).
- **Lazy restore:** the restore is needed only after Back/Forward or a reload, so it loads on first use; the stack
  (labels, persistence) stays in the Shell chunk.
- **`returnTo` and the stack:** a checked `returnTo` is now the editor's fallback. When the stack has a previous
  in-app page, Back pops to it (`useBackTarget`, like every other header); that is the page `returnTo` names when
  the editor was opened from it.
- **K84:** padding in px from a MutationObserver (runs before the next paint), an 8 px gap above the bar, a reader
  at the bottom kept at the bottom, `transition-none` on `main`, and `--floating-room` still set because
  `e2e/training-hub-layout.spec.ts` reads it.
- **Library list titles:** "Custom foods", "Recipes" and "Saved meals" are curated route titles, so a back link
  from an editor names the list.

### Pictures

`.shots/NAV-B-fix/index.html`: before and after side by side for the tab bar at 320 px with 200% and 100% text
(light and dark, chromium and WebKit), the past-workout header at 390 (and after only at 320 with 200% text), the
editor with the workout bar at 390 and at 320 (the before picture at 320 is at 100% text: the probe's 200% script
failed on that run), the library editor back link at 390 and 1440, and the missing-workout page.
