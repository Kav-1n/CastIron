# B16-CI-FIX — batch 16 CI fix round

Branch `Kav1n/b16-ci-fix`, from `refs/coord/batch16` = 1a747f0. Six items from the batch-16 CI run.

## Outcome

| Item | Status |
|---|---|
| 1 SEC-19 session snapshot | Fixed in the test; the stored stack is checked for leaks instead of ignored |
| 2 Data removal | `clearDeviceAfterWipe` removes `castiron.navStack.v1` and clears the in-memory stack |
| 3 Stack title | Ask your AI was named after the diary on desktop; a user saw it on the editor's back link. Fixed |
| 4 TR-1 CLS | Real shift from NAV-D's card order; the history panel's loading state now has the empty state's height |
| 5 Q4 axe sweep | Test waits for `/train` and the closed sheet before the next `goto` |
| 6 TG-3 | `openCheckIn` waits until the loading status is gone |

## Files changed

- `apps/web/src/lib/storage.ts`: `SESSION_KEYS`, `onDeviceSessionDataRemoved`, `removeDeviceSessionData`.
- `apps/web/src/app/navStack.ts`: `NavStack.clear()`; the app router's stack registers it for a data wipe;
  `NAV_STACK_STORAGE_KEY` is typed as a `SessionKey`; storage type gains `removeItem`.
- `apps/web/src/app/routeTitles.ts`: curated titles for `/food/<day>/ask-ai` and `/food/<day>/scan`.
- `apps/web/src/features/account/data.ts`: `clearDeviceAfterWipe` calls `removeDeviceSessionData()`.
- `apps/web/src/features/training/components/ExerciseHistoryPanel.tsx`: loading skeleton is one text line high.
- Unit tests: `apps/web/src/app/navStack.test.ts`, `apps/web/src/features/account/data.test.ts` (new).
- E2E: `e2e/fixtures/nav-stack.ts` (new), `e2e/security/privacy-and-ask-ai.spec.ts`, `e2e/nutrition-ask-ai.spec.ts`,
  `e2e/security/sw-and-signout.spec.ts`, `e2e/a11y/axe.spec.ts`, `e2e/checkin-states.spec.ts`.
- `docs/ARCHITECTURE.md` §5.3 "Sign out, remove data" row (a table row, so it stays one line over 120 characters,
  as it was before).

## 1. SEC-19 (`e2e/security/privacy-and-ask-ai.spec.ts:311`)

- **Cause.** NAV-B's stack writes `castiron.navStack.v1` to sessionStorage on every navigation (and on pagehide). The
  test's `before` and `after` snapshots span navigations, so the session part can never be equal any more.
- **Change.** The session comparison leaves out that one key (`withoutNavStack`), and `expectSafeNavStack` checks the
  key when present: `v` is 1, every `href` and `pathname` is an in-app path (`/` but not `//`), and the raw value holds
  none of the reply canary, `<script`, `q2-askai-canary`, `onerror`, `q2AskAiXss`, the food names from the pasted
  answer, "Location data removed", the first line of the prompt, `data:` or `blob:`. A comment says why. Test name
  unchanged. Helpers live in `e2e/fixtures/nav-stack.ts`.
- **Other snapshots (grep).** `e2e/nutrition-ask-ai.spec.ts` FD-11 (~line 730) compares a session snapshot across
  navigations too: same treatment, with the answer's own strings as forbidden text. No change needed in
  `signout-multitab`, `barcode-scan`, `onboarding-flow`, `support/network.ts` (each reads only its own key),
  `account-flows:499` (localStorage keys only) or `nutrition-ask-ai` :328/:351/:747 (localStorage only).
- **Proof.** Fail before: the batch-16 CI run failed this test on desktop-chromium, iphone-webkit and
  desktop-webkit (the coordinator's run). Pass after: see results.
- **Results.** desktop-chromium 2 passed (13:09, load 10.5); iphone-webkit 2 passed (13:10, load 11.4).
  `nutrition-ask-ai.spec.ts`: desktop-chromium 17 passed (13:31, load 9.7); iphone-webkit 13 passed, 4 skipped
  (13:32, load 14.2).

## 2. Data removal

- **Cause.** NAV-B added a per-tab sessionStorage key and an in-memory stack that writes it back on the next
  navigation and on pagehide; the wipe did not know about either.
- **Change.**
  - `features/` may not import `app/` (lint rule, ARCHITECTURE §2.1), so the seam is in `lib/storage.ts`, next to
    `DEVICE_KEYS`: `SESSION_KEYS` lists the tab's `castiron.*` sessionStorage keys, `onDeviceSessionDataRemoved`
    lets an in-memory owner register, and `removeDeviceSessionData()` tells the owners and then removes every key.
  - `attachNavStack(router, { persist: true })` (the app router only) registers `stack.clear`. `clear()` keeps only
    the current entry, empty (same key, no title, focus mark or page state), drops the pending click mark and
    restore, removes the stored copy and notifies, so back controls lose their label at once.
  - `clearDeviceAfterWipe` calls `removeDeviceSessionData()` after the device keys. Both UI wipe paths call it:
    `ManageFlows.tsx:686` (delete account without a local copy) and `:851` (sign out, remove data). Both then
    navigate to `/account`, which writes a new two-entry stack: the flow page (its heading as title, no focus mark)
    and `/account`.
- **Can titles and focus marks hold user content?** Yes. A title is the page's `h1`, which can be a workout, routine
  or food name; a focus mark is the accessible name of the button that opened the next page (for example a row
  named after a food); page state holds History filters and the search text; and a stored `href` keeps the query,
  so it can hold search text (CI saw `/food/2026-12-09/add?q=olive+oil&tab=search` in the WebKit "before"
  snapshot). This is acceptable because the key is
  per tab, same origin, and gone when the tab closes; it holds a small subset of what IndexedDB already holds on the
  same device; it never leaves the device or syncs; and it is now removed with the rest of the data.
- **Proof.** Unit, fail before: with `data.ts` at 1a747f0 and the `onDeviceSessionDataRemoved(stack.clear)` line
  disabled, 3 tests fail (both `data.test.ts` tests and "the app router's stack is cleared when the device's data is
  removed"); with the change all pass. E2E: `sw-and-signout.spec.ts` SEC-15 now checks the stack before the wipe
  (at least 2 entries, the last `/account/signout`) and after it (pathnames exactly `/account/signout`,
  `/account`). I did not run the E2E against the old `data.ts` (time); the unit tests cover the fail-before.
- **Results.** `sw-and-signout.spec.ts`: desktop-chromium 4 passed (13:10, load 15.4); iphone-webkit 4 passed
  (13:10, load 13.8).
- **Open items.**
  - Other open tabs keep their own stack (sessionStorage is per tab; a reload in such a tab keeps it). They hold
    only pages that tab showed. I did not check what the wipe broadcast does to those tabs' stacks. Clearing them
    would need a cross-tab message from the stack; not done.
  - "Use the account's data" (`wipeSyncedStores`) is not a privacy wipe, so the stack is not cleared there.
  - `deleteDatabase` in `db/` stays free of UI state; the clear lives in `clearDeviceAfterWipe`, which both UI wipe
    paths call.

## 3. Stack title of Ask your AI

- **Cause.** The stack names the page being left by `main h1` when the history notifies. On desktop Ask your AI
  renders in the diary's right pane (`foodLayout: 'pane'`) with an `h2` (`AskAiPage`: h2 on desktop, h1 on
  iPhone), so the first `main h1` is the diary's "Food diary, Today · …". `/food/<day>/ask-ai` matched only the
  non-curated `/food/` row, so the heading won.
- **Can a user see it?** Yes, but only on a narrow window. Probe on desktop-chromium, old build: on Ask your AI
  the first `main h1` is "Food diary, Today · Wednesday, December 9". From there into the food editor at 1440 px the
  editor's back link is hidden (`lg:hidden` in `EditorShell`), so nothing shows; after narrowing the window to
  390 px the link read "Food diary, Today · …" with the name "Back to Food diary, Today · …". With the fix it reads
  "Ask your AI" / "Back to Ask your AI". On iPhone widths Ask your AI has its own `h1`, so phones never saw it. The
  palette has no History command, and the desktop sidebar pages hide their back links.
- **Change.** Curated rows in `routeTitles.ts`: `/food/<day>/ask-ai` → "Ask your AI" and `/food/<day>/scan` →
  "Scan barcode" (document title "Food"), with a comment. Scan on desktop is a dialog over the diary
  (`DiaryRoute` layout `modal` renders the diary, then the outlet), so its first `main h1` is the diary's too;
  checked in code, not at runtime.
- **Proof.** `routeTitles`/`navStack` unit test for both paths fails on 1a747f0 and passes now: with
  `routeTitles.ts` at 1a747f0, "names tab roots and dated pages by their section, others by their heading" fails
  (1 of 24 tests); with the change all 24 pass. Shots before/after at 390 and 1440 px.
- **Shots.** `.shots/B16-CI-FIX/index.html`.

## 4. TR-1 CLS (`e2e/muscle-map.spec.ts:243`, desktop-chromium)

- **Cause.** A real shift, not a timing flake, and not from NAV-B. NAV-D (eda9854) put "History & PRs" above
  "Muscles & setup" in `ExerciseDetailView.tsx`. While the stats load, `ExerciseHistoryPanel` showed a
  `LoadingSkeleton lines={3}` whose default class is `h-24` (96 px); the empty state that follows ("No completed
  sessions recorded for this exercise yet.") is one `text-sm` line. When the stats resolved, the Muscles card moved
  up by about 75 px. A CLS probe on the batch-16 build at 1440x900: total 0.0176, one entry at 470 ms, source the
  Muscles card moving from y 365 to y 290.
- **Change.** The loading state is one skeleton line in a box exactly one text line high (`min-h-[1lh]` with the
  empty state's font size, so it also holds at 200 % text). Same accessible status name "Loading exercise history".
- **Proof.** Same probe on the new build: total 0.0000, no entries. TR-1 `--repeat-each=5` on desktop-chromium
  through `heavy.sh`: 10 passed (13:33, load 14.1). `muscle-map.spec.ts` alone: iphone-webkit 3 passed (13:33,
  load 14.1), desktop-chromium 3 passed (13:33, load 12.6). Unit: `training-ui`, `training-logger` and
  `HistoryLink` tests pass.
- **Open item.** For an exercise with history, the populated panel is taller than one line, so the cards below
  still move once when the stats arrive. TR-1 seeds no history for this exercise, so it does not see that. Fixing
  it would need the panel to know the history size before the stats load; not done.

## 5. Q4 axe sweep (`e2e/a11y/axe.spec.ts:436`, iphone-webkit)

- **Cause.** Escape on Workout complete calls `onOpenChange(false)`, which calls `navigate({ to: '/train' })`
  (`WorkoutLoggerPage.tsx:1947-1950`). The test's next `page.goto` started before that navigation landed, and on
  WebKit the two raced.
- **Change.** After the Escape the test waits for `/train` and for the dialog to be gone, then calls `goto`.
- **Did NAV-B make it later?** Not in a way a user would notice. The handler is the same at 4011b10 (before
  NAV-B). NAV-B only adds a synchronous history subscriber after `pushState`: one title read and one
  sessionStorage write. The scroll and focus restore runs only on Back and Forward. I did not time it on 4011b10.
- **Results.** iphone-webkit 25 passed, 1 skipped (13:11, load 9.6, 7.7 min); desktop-chromium 26 passed (13:19,
  load 14.6, 7.8 min). Both ran before the item-4 change and were not rerun after it.

## 6. TG-3 (`e2e/checkin-states.spec.ts:142`, desktop-chromium)

- **Cause.** The check-in heading shows while the data still loads (`LoadingSkeleton`, role status "Loading your
  weekly check-in"); Tab could run before the buttons existed.
- **Change.** `openCheckIn` also waits until that status is gone (`toHaveCount(0)`), for every test that uses it.
- **Results.** desktop-chromium 12 passed (13:11, load 14.4); iphone-webkit 11 passed, 1 skipped (13:11, load 12.4).

## Checks

- `npm run build`: rebuilt after the last app change (13:32).
- `nav-back.spec.ts` on the new build: desktop-chromium 14 passed, 4 skipped (13:34, load 11.2); iphone-webkit
  17 passed, 1 skipped (13:35, load 6.7). It also passed on the build before the item-4 change.
- Vitest (`--maxWorkers=2`) on the changed and nearby tests (`navStack`, `routeTitles`, `account/data`,
  `lib/storage`, `training-ui`, `training-logger`, `HistoryLink`): 7 files, 53 tests passed.
- `npm run typecheck`: no errors. `LINT_BASE=1a747f0 npm run lint:changed`: clean (13 files).
  `prettier --check` on every changed file: clean.
- Added lines over 120 characters: only the ARCHITECTURE.md table row.
- `npm run check:bundle`: PASS, 6.79 KB headroom against 6.99 KB on 1a747f0 (0.20 KB used).
- One spec per Playwright command, `--workers=1`, under `nice`; the repeat run went through `heavy.sh`.
- Time: about 20 minutes over the 75-minute budget.

## Decisions

- The wipe seam is in `lib/storage.ts` rather than an import of `app/` from `features/` (layering lint rule).
- The scan row stays even if scan's first `main h1` is its own: it is harmless and keeps the name stable.

## Recommended follow-ups

- A cross-tab clear of other tabs' stacks on a wipe, if the owner wants it.
