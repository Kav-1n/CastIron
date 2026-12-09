# NAV-A: phone headers (batch 16): Part 2 (P1, P8, Q4-BUG-3) and Part 3 (P9)

Branch `Kav1n/nav-a-headers`, based on `582e214` (refs/coord/batch15b-wip, coordinator confirmed in msg_52cf1d7d1688).
Part 1 (the P9 design sheet) is on `Kav1n/nav-p9-design` (`a001614`, pictures in `.shots/NAV-P9-design/index.html`).
Kavin chose option B. Part 3 (the P9 build) and the batch 15b merge are described in
[Part 3](#part-3-p9-the-phone--option-b) at the end. The sections up to there describe Part 2.

## Outcome

- **P1, Food header actions (phone only).** The Food diary title row now holds a `Log food` group with three
  controls: **Scan** (goes straight to the scanner), **Quick add** (Add Food on the Quick tab) and the primary
  **+ Add** (Add Food on the Recent tab, with Q3F-2's search box at the top). The Q3F-2 `lg:hidden` Scan and Quick
  buttons in the body are gone, because they moved up. The per-meal "+" buttons stay. Desktop (`lg` and up) is
  unchanged: the group is hidden, just as the body buttons were.
- **P8, More title row (phone).** The More title row has the sync badge, icon only and **linking to Account & Sync**,
  and a 44 × 44 **gear linking to Settings**. The "Settings" row in the More list stays. On desktop the sidebar badge
  keeps its popover, and no gear is added.
- **Q4-BUG-3, SyncBadge popover focus return.** On Escape the popover gives focus back to the badge that opened it, by
  pointer and by keyboard (`useRestoreFocus(isOpen, { opener })` with the opener recorded on press). See the finding
  below: the bug does **not** reproduce on the base build, so this is a defensive fix with regression tests.

Kavin's rule is kept: no tap count goes up, the back links are unchanged, and key actions stay where users look for
them (the per-meal "+" stays, and the Settings row stays in the list).

### Tap counts, from the Food diary at 390 × 844 (phone)

| Job | NAV-1 baseline | After NAV-A | NAV-1 P1 target |
|---|---|---|---|
| Scan a barcode | 2 + scroll | **1** (Scan) | 1 |
| Log a recent food | 3 + scroll | **2** (+ Add, + on the food) | 2 |
| Quick add 350 kcal | 3 + scroll | **2** (Quick add, type, Add) | 2 |
| Search and log a food | 2 + scroll | **2** (+ Add, type, + on the result) | 2 |
| Ask AI about a meal photo | 3 + scroll | **2** (Quick add, Ask AI) | 2 |
| Settings, from More | 1 + scroll (list row) | **1** (gear; the row still works) | 1 |
| Account & Sync, from More | 1 + scroll (list row) | **1** (badge) | 1 |

There is no scroll in any of them now: every job starts in the title row. Desktop counts are unchanged (it uses the
per-meal "+" as before). The baseline is `p2b-review/.shots/NAV-1/flows`. The new flows are in
`.shots/NAV-A/nav-jobs/flows/*.json` and the pictures are next to them.

## Files changed

| File | Change |
|---|---|
| `…/nutrition/diary/DiaryPage.tsx` | P1 header group (`status`, `statusHideOnDesktop`); Q3F-2 body buttons gone |
| `…/nutrition/diary/DiaryPage.test.tsx` | Empty-state test scoped outside the header; P1 describe (2 tests, axe) |
| `apps/web/src/app/MoreHub.tsx` | P8 title row: `SyncBadge linkTo="/account" compact` and the Settings gear link |
| `apps/web/src/app/Shell.test.tsx` | "renders /more": gear, badge link, no Sync button; More row full-name regex |
| `apps/web/src/ui/SyncBadge.tsx` | `linkTo` prop (a router Link with the badge look); Q4-BUG-3 focus return |
| `apps/web/src/ui/SyncBadge.test.tsx` (new) | Link mode; popover opens and Escape gives focus back to the trigger |
| `e2e/nav-headers.spec.ts` (new) | 12 tests: P1 taps, P8 phone and desktop, Q4-BUG-3 × 4, fit at 320 × 568, 200 % |
| `e2e/shell.spec.ts` | Two locator edits allowed by the coordinator (msg_6f8d8fcfad28), listed below |
| `e2e/support/accounts.ts` | `waitForSyncStatus` accepts the badge as a link too (listed below) |
| `e2e/visual/nav.visual.ts` | Job locators find the new header controls first; job names unchanged (listed below) |

### Locator-only edits outside the feature files

1. `e2e/shell.spec.ts:40` (More → Settings): `getByRole('link', { name: 'Settings Units, diary and training' })`,
   the row's full name, so the test stays on the list row and does not hit the new gear. No `.first()`.
2. `e2e/shell.spec.ts` `[Q3-1-6]`: the badge is looked up as a `link` on `/more` and a `button` on `/today`. The
   slot check takes the tag as an argument (`a` or `button`). The other slot checks are unchanged. Prettier re-indented
   the `evaluate` block because it now takes a second argument; no other lines were changed.
3. `e2e/support/accounts.ts:238` `waitForSyncStatus`: `button.or(link)` named `/^Sync status:/`, `.first()`. It is
   needed because `e2e/visual/q3-1s-signed-in.visual.ts:361` and `:464` call it on `/more` at phone width.
   `e2e/theme.spec.ts:780` and `e2e/ui-refresh-today.spec.ts:899` run on `/today`, so they needed no change.
4. `e2e/visual/nav.visual.ts`, job names kept:
   - `diaryAdd` taps the header "Add food" first, if it is visible;
   - `food-scan-from-food` taps the header Scan first;
   - `food-search-from-food` skips the Search tab tap when the `Search foods` box is already showing;
   - `food-ask-ai-from-food` taps the header Quick add first;
   - `food-recent-from-food` matches the Recent row with `/^Log (?!food to ).+ to /`, so it skips the diary's
     "Log food to <meal>" empty-state button. On desktop the diary stays beside the Add Food panel.

   Each falls back to the old path, so desktop runs as before.
5. `Shell.test.tsx`: the More list row is matched by `/^Settings\s*Units, diary and training$/`. jsdom joins the two
   spans without a space, which is why a regex is used and not the plain string.

## Checks (load average at the start of each run; the server is shared)

| Check | Load | Result |
|---|---|---|
| `npx prettier --check` (10 changed files) | 46.32 | PASS |
| `LINT_BASE=582e214 npm run lint:changed` (12 files) | 46.32 | PASS (no output) |
| `npm run typecheck` | 19.86 | PASS |
| `vitest run` SyncBadge, Shell, DiaryPage, components, DiaryPage.checkLabel (`--maxWorkers=2`) | 39.08 | 76 / 76 PASS |
| `npm run build` | 34.49 | PASS |
| `npm run check:bundle` | 33.65 | PASS, 12.24 KB headroom under the 200 KB gzip budget |

### Fail before, pass after (`e2e/nav-headers.spec.ts`, one spec, `--workers=1`, `nice -n 10`)

| Build | Project | Load | Result |
|---|---|---|---|
| base `582e214` | desktop-chromium | 17.28 | 7 failed, 3 passed |
| base `582e214` | iphone-webkit | 17.11 | 7 failed, 3 passed |
| tip | desktop-chromium | 32.30 | 12 / 12 passed |
| tip | iphone-webkit | 33.56 | 12 / 12 passed |

On base, every P1, P8-phone and fit test failed: elements not found, a Quick count of 1, and fit lengths of 0 and 1.
The three tests that passed on base were the P8 desktop test (the sidebar popover, unchanged by design) and the two
keyboard Escape tests (see Q4-BUG-3 below). The two pointer Escape tests were added after the base run.

### Regression specs on the tip (desktop-chromium, one spec per command, `--workers=1`)

| Spec | Load | Result |
|---|---|---|
| `nutrition-diary` | 37.54 | 8 passed |
| `shell` | 42.70 | 26 passed |
| `theme` | 73.46 | 20 passed |
| `sync` | 70.81 | 4 passed, 1 skipped |
| `signout-multitab` | 70.93 | 3 passed |
| `account-flows` | 66.27 | 7 passed |
| `signout-inflight` | 57.60 | 3 passed |
| `journeys/account-sync` | 56.16 | 1 passed |
| `settings-general` | 48.52 | 7 passed |

### Nav jobs (`nav.visual.ts` copy writing to `.shots/NAV-A/nav-jobs`, `-g food-…-from-food`)

| Project | Load | Result |
|---|---|---|
| iphone-webkit | 39.85 | 5 / 5 passed (counts in the table above) |
| desktop-chromium | 39.85 | 4 passed; `food-recent-from-food` failed on the "Added" toast (again on rerun, 44.53) |
| desktop-chromium, `food-recent-from-food` after the fix | 28.40 | passed, 3 taps (same as NAV-1 desktop baseline) |
| iphone-webkit, `food-recent-from-food` after the locator fix | 27.51 | passed, 2 taps |

The desktop recent failure was not caused by NAV-A. The desktop path is unchanged (the header group is hidden at
`lg`, and the job uses the per-meal "+" as before). On desktop the diary stays beside the Add Food panel. On the
batch 15 base, the empty Dinner section has a "Log food to Dinner" button, and the job's `/^Log .+ to /` locator
tapped it before the first Recent row. The NAV-1 baseline ran on an older build that did not have that button. The
fix is the locator change listed in item 4 above.

### Edited shell spec on Safari

| Check | Load | Result |
|---|---|---|
| `e2e/shell.spec.ts` on iphone-webkit (whole file, including line 40 and `[Q3-1-6]`) | 29.40 | 26 passed |
| `prettier --check` and `lint:changed` again after the last `nav.visual.ts` edit | about 30 | PASS |

### Pictures

- `.shots/NAV-A/before/` and `.shots/NAV-A/after/`: Food and More at 390, 320 with 200 % text, and 1440, in light and
  dark (12 each). `.shots/NAV-A/index.html` shows them side by side, labelled. iphone-webkit made 8 of them (load
  44.01) and desktop-chromium 4 (load 41.56). I checked every after picture by eye.
- `.shots/NAV-A/nav-jobs/`: the Food nav job flows, with pictures of each tap, on both projects.

## Decisions

- **`aria-label="Add food"` on + Add.** The visible text is "Add", so the accessible name starts with the visible label
  (WCAG 2.5.3). It also avoids the jsdom and WebKit difference in joining `sr-only` spans.
- **Small screens.** Scan and Quick add show their text from 21 rem of container width, and + Add from 15 rem. Below
  that, the label is `sr-only` and the control is icon only, still 44 px. Without this, the header overflowed by 66 px
  at 320 × 568 with 200 % text.
- **Badge link name: "Sync status: <state>, Account and Sync".** It starts with "Sync status:", so existing locators
  still match it. It says "Account and Sync" and not "&", so `/Account & Sync/` locators do not hit it twice.
- **The fit tests do not measure page overflow**, only the header (in view, clear of the title, ≥ 44 px, no header
  overflow, h1 not clipped). The page already overflows at 320 / 200 % because of the Food macro rows; that is not
  NAV-A's.
- **+ Add opens Recent**, as the NAV-1 P1 spec says. The search job stays at 2 taps because the search box sits at the
  top of every Add Food tab (Q3F-2). The per-meal "+" still opens Search.

## Findings

1. **Q4-BUG-3 does not reproduce on the base build.** I copied Q4's own test with the `fixme` removed and ran it on the
   base dist. It passed on iphone-webkit (load 28.76), desktop-webkit (29.74) and desktop-chromium (31.22). My 4 Escape
   variants also passed on base, on iphone-webkit (26.94) and desktop-webkit (28.65). `SyncBadge`, `SyncBadgePopover`
   and `focusRestore` have not changed since Q4's merge base `40e5c47`. So the bug is likely intermittent or
   load-dependent. The fix makes the focus return explicit (the opener is recorded on press), and the tests guard it.
   The fix round may want a stronger Q4 test, because the current one passes without the fix. The temporary copies are
   deleted.
2. **Pre-existing overflow, not NAV-A:** the Food macro rows overflow the page at 320 with 200 % text; the Progress heat
   map overflows at 320.

## Batch 15b merge (done in Part 3)

`e2e/a11y/keyboard.spec.ts` came only with refs/coord/batch15b (`8a02a8b`). In Part 3 I merged it with
`git merge --no-ff` (no rebase), checked `df -h /` (14 GB free), ran `npm ci` and rebuilt. The line numbers in the
Part 2 plan were stale. On `8a02a8b` the Q4-BUG-3 `test.fixme` is at `keyboard.spec.ts:551`, and its `syncBtn` is at
`:556`. It is now a plain test. `axe.spec.ts:427` and `keyboard.spec.ts:556` run on `/today`, not `/more`; the phone
badge on `/today` stays a button, so P8 needed no Q4 locator change. The results are in Part 3.

## iPhone check for Kavin (Safari)

1. Open the app and tap **Food**. The title row shows **Scan**, **Quick add** and **+ Add**.
2. Tap **Scan**: the scanner opens. Go back.
3. Tap **Quick add**: Add Food opens on the Quick tab. Go back.
4. Tap **+ Add**: Add Food opens on Recent, with the search box at the top. Go back. Each meal still has its own "+".
5. Tap **More**. The title row shows the sync badge and a gear.
6. Tap the **gear**: Settings opens. Go back with the More link at the top (added by NAV-C in batch 16) or the More
   tab.
7. Tap the **sync badge**: Account & Sync opens, and its back link returns to More.
8. In iOS Settings › Display & Brightness › Text Size (or Accessibility › Larger Text), make the text much larger.
   Then repeat steps 1 and 5: the controls stay cleanly inside the header (they wrap below the title at 320 px),
   nothing overlaps the title, and the labels may turn into icons only.

## Recommended follow-ups

- Part 3 (P9) is done; see below. Do not import `@/app/registry` into feature pages: it makes an import cycle (the
  `t.routes` page error found in Part 1).
- A stronger Q4-BUG-3 test, if the fix round wants one (see finding 1).

# Part 3: P9, the phone "+" (option B)

Task `task_2c4d64f9047e`, dispatch `ctx_24ca5b5fa3ee`. Kavin chose option B. Built on `debb698` on the same branch;
the P9 commit is `825edb4`. Batch 15b (`8a02a8b`) is merged in `fe34297`. The review fixes, the K60 locator, the
Q4-BUG-3 test and the note are in the last commit.

## Outcome

- **The "+" (phone only, below `lg`).** It sits at the right end of the title row on **Train**, the **Progress
  overview** (`/progress` only) and **More**. Train and Progress have no sync badge on their title row, so there
  the "+" is the only control after the title; on More it comes after the sync badge and P8's gear. It is a
  44 × 44 tinted icon button named **"Add"**, with `aria-haspopup="dialog"`, `aria-expanded` and the shared focus
  ring. Today and Food have no "+". Desktop has no "+" in any title row and keeps the sidebar
  "+ Add". There is no floating button.
- **The Add sheet.** The "+" opens a modal sheet with the heading **"Add"**:
  - First, the group "Quick actions": Today's quick actions with the same words, icons and order. They come from
    the same `registry.quickActions` list that Today renders, so the sheet always mirrors Today. With the E2E
    fixture's features that is Log food, Quick add, + Water, Scan barcode, Start workout and Log weight.
    + Water logs the first water preset in place (with no preset it opens the Food diary), as on Today.
  - Then the group "More to log": **Weekly check-in** (only while a check-in is due), **Log measurement** and **Add
    progress photo**.
  - Focus moves into the sheet on open, and Tab stays inside. Escape and the Close button close it, and focus
    returns to the "+". Every row is at least 44 px (48 px). Picking an action closes the sheet first, then
    navigates.
- **One shared list.** `MORE_ADD_ACTIONS` (in `app/PhoneAddMenu.tsx`) holds the three extra actions. The sheet
  reads them, and so does the desktop palette (`app/commands.tsx`), after the quick actions. Today is unchanged: it
  already renders `registry.quickActions`, the list the sheet uses.
- **Fit.** At 320 and 390 px, light and dark, with 100 % and 200 % text, the title rows on Train, Progress and More
  have no overlap, no sideways scroll and no clipped title. At 320 px with 200 % text, the More controls (badge,
  gear, "+") take a second row under the title, which the spec allows only at 200 %. The sheet never scrolls
  sideways.

### Tap counts (phone, 390 × 844)

| Job | From | Before (through the Today tab) | After P9 |
|---|---|---|---|
| Today's quick actions except Start workout | Train, Progress, More | 2 (Today tab, action) | **2** ("+", action) |
| Start workout | Train | 1 (Train's own button) | **1** (unchanged); 2 through the "+" |
| Start workout | Progress, More | 2 | **2** |
| Log measurement | Train, Progress | 3 (More, Body & Weight, Log measurement) | **2** |
| Add progress photo | Train, Progress | 2 (More, Progress photos) + Add photo | **2** + Add photo (unchanged) |

On More itself the Body & Weight and Progress photos rows stay, so those jobs keep their old counts there.

No count goes up. The back links are unchanged. Train's own Start button and Today's quick actions stay where they
were.

## Files changed (Part 3)

| File | Change |
|---|---|
| `app/PhoneAddMenu.tsx` (new) | The "+" button, `MORE_ADD_ACTIONS`, the lazy sheet chunk and its boundary |
| `app/PhoneAddSheetBody.tsx` (new) | The lazy Add sheet: both groups, `runAddAction`, the check-in-due filter |
| `ui/PhoneAddSlot.tsx` (new) | `PhoneAddSlotContext` and `usePhoneAddSlot()` (approved, msg_994c5437b61e) |
| `apps/web/src/app/Shell.tsx` | Only two imports and the provider around `<Outlet />` (lines below) |
| `apps/web/src/features/training/hub/TrainHubPage.tsx` | Header only: the slot goes into the PageHeader `status` |
| `apps/web/src/features/progress/chrome.tsx` | `PageShell` takes an optional `status` and passes it to PageHeader |
| `apps/web/src/features/progress/pages/OverviewPage.tsx` | Header only: `status={phoneAdd}` on PageShell |
| `apps/web/src/app/MoreHub.tsx` | `<PhoneAddMenu />` after the gear |
| `apps/web/src/app/commands.tsx` | The palette adds `MORE_ADD_ACTIONS` after the quick actions |
| `app/PhoneAddMenu.test.tsx` (new) | 9 tests: order, due filter, Today's words, aria, focus, Escape, Close, slot |
| `apps/web/src/app/commands.dedupe.test.tsx` | Palette order of the three extra actions and their targets |
| `e2e/nav-headers.spec.ts` | Fit tests for Train and Progress; new P9 describe (22 tests; 36 per project in all) |
| `e2e/page-header.spec.ts` | K60 "More (200%)" case only (locator-level, below) |
| `e2e/a11y/keyboard.spec.ts` | The Q4-BUG-3 `test.fixme` at line 551 is now a plain `test` |
| `ui/SyncBadge.tsx`, `app/MoreHub.tsx` | Review fix 3: long className strings split, no visual change |
| `docs/notes/NAV-A.md` | This section, the review fixes and the batch 15b section |

`TodayPage.tsx` is unchanged (I reverted an early edit; the coordinator agreed). `PageHeader.tsx`, `router.tsx` and
the other pages are untouched.

### The exact Shell.tsx lines (NAV-B edits Shell.tsx too)

`git diff -U0 debb698 825edb4 -- apps/web/src/app/Shell.tsx`:

```diff
@@ -34,0 +35 @@ import { Button } from '@/ui/Button';
+import { PhoneAddSlotContext } from '@/ui/PhoneAddSlot';
@@ -38,0 +40 @@ import { isMoreTabPath } from './morePaths';
+import { PHONE_ADD_MENU } from './PhoneAddMenu';
@@ -594 +596,3 @@ function ShellFrame() {
-              <Outlet />
+              <PhoneAddSlotContext.Provider value={PHONE_ADD_MENU}>
+                <Outlet />
+              </PhoneAddSlotContext.Provider>
```

### Existing E2E specs changed (old header asserted)

1. `e2e/page-header.spec.ts`, K60 case "More (200%)": `expectStatusOnRow1: true` became `expectStatus: true`. With
   three controls on the More title row, the slot takes a second row at 320 px with 200 % text. The spec allows a
   second row only at 200 %. The test still checks that the slot is in the title group, clear of the title and at
   least 44 px, that there is no overflow, and that the title is one line.
2. `e2e/a11y/keyboard.spec.ts:551`: `test.fixme` → `test` (the coordinator asked for it; Q4-BUG-3 was fixed in
   Part 2). The comment above it now says it is fixed.

`e2e/visual/nav.visual.ts` needed no change: its jobs from Train use Train's own buttons. The "Sync status" locators
(`e2e/support/accounts.ts:238`, `theme.spec.ts:780`, `ui-refresh-today.spec.ts:899`, `a11y/axe.spec.ts:427`,
`a11y/keyboard.spec.ts:556`) are unaffected: the last four run on `/today`, and `waitForSyncStatus` already accepts
the link.

## Checks (Part 3; load average at the start of each run)

| Check | Load | Result |
|---|---|---|
| `npm run typecheck` (after the merge) | 49.26 | PASS |
| `LINT_BASE=8a02a8b npm run lint:changed` (final) | 50.24 | PASS, 22 files (the throwaway capture spec deleted) |
| `npm run typecheck` (final, before the commit) | 52.61 | PASS |
| `prettier --write` on the changed files | about 40 | no changes besides `nav-headers.spec.ts` formatting |
| vitest, 7 files (`--maxWorkers=2`; list below) | 49.26 | 63 / 63 PASS |
| vitest SyncBadge, PhoneAddMenu, Shell after the review fixes | 39.54 | 3 files, 27 / 27 PASS |
| `npm ci` after the merge (`df -h /`: 14 GB free) | 40.12 | PASS |
| `npm run build` (tip, after the review fixes) | 22.59 | PASS |
| `npm run check:bundle` | 21.42 | PASS, 10.43 KB headroom under the 200 KB gzip budget (12.24 KB in Part 2) |

The 7 vitest files: PhoneAddMenu, commands.dedupe, commands, Shell, TodayPage, OverviewPage and PageHeader.

### Fail before, pass after (`e2e/nav-headers.spec.ts`, one spec, `--workers=1`, `nice -n 10`)

| Build | Project | Load | Result |
|---|---|---|---|
| Part 2 dist (`debb698`, no P9) | desktop-chromium | 49.80 | 12 failed, 12 passed |
| Part 2 dist (`debb698`, no P9) | iphone-webkit, `-g` (below) | 30.50 | 7 failed, 1 passed |
| tip | desktop-chromium | 48.77 | 36 / 36 passed |
| tip | iphone-webkit | 48.22 | 36 / 36 passed |

The WebKit fail-before run used `-g "opens the Add sheet|title row fits|keyboard: Enter opens"`.

Before P9, every P9 test and the Train, Progress and More fit tests failed (the "+" was not found). The 12 that passed
on desktop are the Part 2 tests and the "no + on Today, Food or desktop" guard, which is meant to pass before too. The
one that passed on WebKit is the /food fit test (unchanged by P9). After the fail-before run I split the "2 taps"
test into one test per action (15 tests), so that no test reloads the page between actions. Each split test starts
by tapping the "+", the step that failed before.

Fixes made while getting to green on the tip:

- **Log weight:** `/body` opens the weigh-in sheet and then drops `?sheet=weight` from the URL (by design,
  `BodyPage.tsx:54`). The test now checks that the URL is `/body` and that the "Log weigh-in" dialog is open.
- **WebKit console errors** while one test ran all five actions in a loop. A `page.goto` cancelled the last page's
  late loads: the scanner's zxing wasm and an idle chunk import ("Importing a module script failed", "Frame load
  interrupted"). The split into one test per action removed both. Then: desktop-chromium 17 / 17 and iphone-webkit
  17 / 17 for `-g "2 taps"` (loads 60.57 and 45.10).

### Batch 15b specs (after the merge, on the tip build)

| Spec | Project | Load | Result |
|---|---|---|---|
| `e2e/a11y/keyboard.spec.ts` (Q4-BUG-3 now a plain test) | desktop-chromium | 24.65 | 6 / 6 passed |
| `e2e/a11y/keyboard.spec.ts` | iphone-webkit | 22.05 | 6 / 6 passed |
| `e2e/a11y/axe.spec.ts` | desktop-chromium | 27.69 | 21 passed, 1 skipped, 2 failed (pre-existing, below) |
| `e2e/a11y/axe.spec.ts -g "food library"` (rerun) | desktop-chromium | 22.33 | the same 2 failed |
| `axe.spec.ts -g "food library"`, **base `8a02a8b`** (own build) | desktop-chromium | 40.18 | the same 2 failed |

The two axe failures are "empty food library routes" (`axe.spec.ts:71`) and "loaded Food library routes" (`:210`).
Both hit the 90 s test timeout while scanning six `/food/library/*` routes in two themes. They fail in the same way on
the batch 15b base without NAV-A, and those routes have no P9 or P8 code, so they are not NAV-A's. They may pass on an
idle server. Q4 may want a longer timeout for these two tests.

### Regression specs on the tip (desktop-chromium, one spec per command, `--workers=1`)

| Spec | Load | Result |
|---|---|---|
| `nutrition-diary` | 23.24 | 8 passed |
| `shell` | 19.41 | 26 passed |
| `ui-refresh-today` | 24.00 | 10 passed |
| `training-hub-layout` | 29.11 | 6 passed |
| `ui-refresh-training` | 36.61 | 27 passed |
| `progress-overview` | 33.20 | 13 passed |
| `page-header` | 30.65 | 1 failed (K60 "More (200%)"), 1 passed; after the locator change 2 passed (54.21) |
| `page-header-stable` | 32.08 | 2 passed |
| `theme` | 29.42 | 20 passed |
| `body-weight` | 37.68 | 22 passed |

### Pictures

`.shots/NAV-A-P9/index.html` shows Train, Progress and More at 390 and 320 px, light and dark, 100 % and 200 % text:
before, after with the sheet closed, and after with the sheet open. It also shows Today and Food after (no "+"), and
the fit metrics. The pictures were taken on iphone-webkit with an uncommitted capture spec (deleted). The after
run passed 14 / 14 (load 43.63). The metrics show no overlap, no clipped title, no target under 44 px and no
sideways scroll in the sheet. Progress at 320 px with 200 % text scrolls sideways before and after (the heat map;
pre-existing, not the header), and its subnav tab strip scrolls by design. At 320 px with 200 % text the More
controls wrap below the title, which is allowed at 200 %. Train keeps its title and "+" on one row at 200 % text,
at 390 and at 320 px (the review measured it; the extra 16 px under the row is the existing `gap-y-2` above the
hidden desktop nav). Train's header grows from 62 to 77 px at 100 %, because the title row is now as tall as the
44 px "+". I also looked at the pictures
by eye (Progress 390 light before and after, More 320 / 200 % closed, Train 390 dark open, More 390 dark open,
Progress 320 / 200 % open); they look right.

## Decisions

- **The slot context.** Feature pages may not import `src/app` (ARCHITECTURE §2.1, §3.4), and `ui` may import only
  `lib` and `core`. So the Shell provides the "+" element through `@/ui/PhoneAddSlot`, and Train and Progress put it
  into their PageHeader `status`. More is in `app` and renders `<PhoneAddMenu />` directly. The context carries a
  ReactNode, the stable element `PHONE_ADD_MENU`, because the `react-hooks/static-components` lint rule rejects
  rendering a component taken from context. The value is the same on every render.
- **The sheet body is a lazy chunk.** It is loaded with `retryableLazy(...)` inside a chunk boundary (K57 bans
  plain `lazy`). It preloads on hover, focus and press (not while offline, since the fix round). It reads the
  registry only inside that chunk, so feature pages never import `@/app/registry` (the `t.routes` import cycle from
  Part 1). Part 3 as first pushed added 1.81 KB gzip to the initial bundle against `8a02a8b` (headroom 12.24 KB →
  10.43 KB), none of it from batch 15b. The fix round moved the three extra icons into the lazy chunk (figures in
  "Fix round (P9 review)").
- **Palette.** It shows "Weekly check-in" always, as before; only the phone sheet hides it when no check-in is due.
  "Progress photos" in the palette is now **"Add progress photo"**, the same words as the sheet. An extra action
  appears only if its feature registered a command with the same id, so a missing feature cannot leave a dead row.
- **"Add progress photo" opens the `/body/photos` gallery.** Adding a photo is one more tap ("Add photo") there.
  A direct `?add=1` would need a change to PhotosPage, which is not in my scope (follow-up).
- **Wording.** "Weekly check-in", "Log measurement" and "Add progress photo" match the palette and the Body pages.

## Review fixes (NAV-A-review 4687a83)

1. **Minor, iPhone checklist step 6 (Part 2):** it now reads "Tap the gear: Settings opens. Go back with the More link
   at the top (added by NAV-C in batch 16) or the More tab."
2. **Nit, stale Q4 line numbers:** the batch 15b section now gives `keyboard.spec.ts:551` (the fixme) and `:556`
   (`syncBtn`). It says that `axe.spec.ts:427` and `keyboard.spec.ts:556` run on `/today`, not `/more`, so P8 needed
   no Q4 locator change.
3. **Nit, line lengths:** the className strings at `SyncBadge.tsx:180` and `MoreHub.tsx:211` are now arrays joined with
   `' '` (no visual change; I did the same for one new line in `PhoneAddSheetBody.tsx`). The note lines that were
   over 120 characters are wrapped or shortened. Lines over 120 characters remain in `progress/chrome.tsx`, but
   they are older and not mine.
4. **Nit, iPhone checklist step 8:** "the controls stay on the title row" is now "the controls stay cleanly inside
   the header (they wrap below the title at 320 px)".

## Pre-existing failures (not NAV-A)

- `axe.spec.ts:71` and `:210` (Food library routes) hit the 90 s timeout, the same on base `8a02a8b`.
- `apps/web/src/features/training/b6b2-integration.test.tsx` fails with ENOENT
  `apps/web/tools/data/fixtures/exercises.json` (a missing fixture).

## Follow-ups

- PhotosPage could take `?add=1` so that "Add progress photo" opens the picker directly (one tap less).
- `MORE_ADD_ACTIONS` could move into the features' contributions (a `moreAddActions` contribution point), so the
  list lives next to the features that own the routes.
- A longer timeout for the two Food library axe tests (Q4).

## iPhone check for Kavin, P9 (Safari)

1. Open the app and tap **Train**. At the right end of the title row there is a **"+"**. Tap it: a sheet titled
   **Add** opens. It first lists Today's quick actions, with the same words and order as on Today (for example Log
   food, Quick add, + Water, Scan barcode, Start workout, Log weight), then Log measurement and Add progress photo
   (and Weekly check-in, when one is due).
2. Tap **Log food**: the sheet closes, and Add Food opens. Go back.
3. Tap **Progress**, then the **"+"**. Tap **Close**: the sheet closes.
4. Tap **More**. The title row shows the sync badge, the gear and the **"+"**. Open the "+" and tap outside the
   sheet (or tap **Close**): it closes. Swiping the sheet down does not close it yet; that is a separate task.
5. Open the "+" on More and tap **Log measurement**: Body opens with the measurement sheet.
6. Tap **Today** and **Food**: neither has a "+".
7. Make the text much larger (iOS Settings › Accessibility › Display & Text Size › Larger Text). Repeat steps 1, 3
   and 4. The "+" stays inside the header (on More it may wrap below the title), nothing overlaps the title, and the
   sheet does not scroll sideways.
8. Turn on VoiceOver. On Train, move to the "+": it says "Add, button, pop-up" (or "dialog pop-up"). Double-tap: focus
   goes into the sheet, and each row reads its words. Close it with the two-finger scrub (Z gesture) or with Close:
   focus returns to the "+".

# Fix round (P9 review)

Task `task_417a49ff2762`, dispatch `ctx_614021d0bb9f`. The review (`docs/notes/NAV-A-P9-review.md`, gemini-4-neon,
`f3d265f`) found 0 blocking, 0 major, 3 minor and 2 nits. I fixed the three minors and nit 4; nit 5 is left as a
follow-up, as asked. Base: `f3d265f` (`b26d350` plus the review note, fast-forwarded). No `npm ci` (same lockfile).

## Findings and changes

1. **Minor 1, offline with nothing cached: the "+" went dead for 3 s with no message.**
   - `PhoneAddMenu.tsx` passes the plain `import('./PhoneAddSheetBody')` to `retryableLazy`, which wraps it in
     `quietChunk` once (it was wrapped twice, so a failure waited 2 × 1.5 s).
   - The hover, focus and press-start preloads are skipped while `navigator.onLine` is false (they could only fail).
   - `SheetChunkBoundary`'s error path now shows an error toast (`pushToast`, one fixed ID, so a second failure
     replaces the first toast). Offline: "You're offline, so Add can't open. Reconnect, then tap + again." Other
     failures (for example a stale deploy): "Add didn't open. Tap + to try again, or reload the app." The words are
     short on purpose: the shared toast shows about one word per line at 320 px with 200 % text, and my first,
     longer wording ran off the top of the screen there (seen in the pictures, then shortened).
   - The "+" stays enabled, `aria-expanded` goes back to false, and the next tap imports the chunk again (the
     boundary remounts with a new key, as before).
2. **Minor 2, no swipe-down on the shared Sheet.** No code change (`ui/Dialog.tsx` is B16-UIKIT2's; a gesture for
   every sheet is a separate task the coordinator records). iPhone step 4 now says to tap outside the sheet or tap
   Close, and that swiping down does not close it yet.
3. **Minor 3, three lazy-only icons in the initial bundle.** `MORE_ADD_ACTIONS` no longer has `icon`
   (`MoreAddAction` is now `{ id, label, to, showWhen? }` with a typed `MoreAddActionId`). The lazy
   `PhoneAddSheetBody.tsx` maps the IDs to `ClipboardCheck`, `Ruler` and `Camera` (`MORE_ADD_ICONS`, a `Record` over
   the ID type, so a new action without an icon fails to compile). `runAddAction` takes either kind of action.
   `commands.tsx` needed no change (it reads only `id`, `label` and `to`). The sheet looks exactly as before: the
   before and after pictures of the open sheet are byte-identical PNGs, light and dark. The Decisions bullet now
   says that Part 3 as first pushed added 1.81 KB gzip against `8a02a8b`, none of it from batch 15b.
4. **Nit 4, wording.** The Outcome bullet now says that Train and Progress have no sync badge on their title row.
   The Pictures paragraph now says that Train keeps its title and "+" on one row at 200 % text (the extra 16 px is
   the existing `gap-y-2` above the hidden desktop nav). I did not take the optional path-prefix change.
5. **Nit 5:** no change (follow-up, already listed).

## Bundle (`npm run check:bundle`, initial route)

| Build | Raw | Gzip | Headroom under 200 KB gzip |
|---|---|---|---|
| Before, `f3d265f` (load 56.14) | 558.90 KB | 189.58 KB | 10.42 KB |
| After, the fix round (final build, load 60.09) | 558.13 KB | 189.16 KB | 10.84 KB |

The fix round takes 0.42 KB gzip (0.77 KB raw) out of the initial bundle. The review estimated 0.7 to 0.8 KB for the
three icons; the measured saving is smaller (lucide icons share code). Against `8a02a8b` (189.57 KB gzip in the
review's run), Part 3 now adds about 1.4 KB gzip.

## Fail before, pass after

- **Unit test** (`PhoneAddMenu.test.tsx`, new describe "the sheet chunk fails to load"). A `vi.doMock` makes the
  first import of the sheet reject and the second load the real module; `navigator.onLine` is false for the first
  tap. It checks that the toast shows, `aria-expanded` is false, there is no dialog, the "+" is enabled, only one
  import ran (no preloads offline), and that a second tap, back online, opens the sheet. A second new test checks
  that each extra row draws its lucide icon (clipboard-check, ruler, camera) and that `MORE_ADD_ACTIONS` has no
  `icon`.
  - On the `f3d265f` sources (with only the `PHONE_ADD_ERROR_COPY` constant added, so the test can compile; load
    58.59): **2 failed, 9 passed**. The offline test found no toast in 5 s; the icon test failed on `'icon' in
    action`.
  - On the fix: **11 / 11 passed**.
- **Real case, throwaway probe** (`e2e/zz-p9fix-probe.spec.ts`, deleted): iphone-webkit, root config (CSP on),
  service workers blocked, `/train` at 390 × 844, `context.setOffline(true)`, tap "+". Load 53.66: the toast showed
  **2.47 s** after the tap, `aria-expanded="false"`, no dialog, the "+" enabled. Back online, the next tap opened the
  sheet. The review measured 3 s and no toast before. The four capture runs below gave 1.85 to 2.86 s (loads about
  60). The console still shows the browser's failed requests for the chunk and React's report of the caught error
  (5 lines in the probe, 4 in the captures); the toast is the user-facing part.

## Checks (load average at the start of each run)

| Check | Load | Result |
|---|---|---|
| `df -h /` | – | 16 GB free |
| `npx prettier --check` (the 4 changed files) | – | PASS |
| Added lines over 120 characters (`git diff -U0`) | – | none |
| `npm run typecheck` | 61.05 | PASS |
| `LINT_BASE=8a02a8b npm run lint:changed` | 62.84 | PASS, 22 files |
| vitest PhoneAddMenu, commands, commands.dedupe (`--maxWorkers=2`) | 62.60 | 3 files, 29 / 29 PASS |
| `npm run build` (final) | 60.09 | PASS |
| `npm run check:bundle` (final) | – | PASS, 10.84 KB headroom |

E2E on the final build, one spec per run, `nice -n 10 --workers=1 --retries=0 --trace=off`:

| Spec | Project | Load | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| `e2e/nav-headers.spec.ts` | desktop-chromium | 64.31 | 36 | 0 | 0 |
| `e2e/nav-headers.spec.ts` | iphone-webkit | 66.00 | 36 | 0 | 0 |
| `e2e/shell.spec.ts` | desktop-chromium | 70.08 | 26 | 0 | 0 |

No timeouts, so no reruns. I deleted the `test-results/` output.

## Pictures

`.shots/NAV-A-P9-fix/index.html` (iphone-webkit, a throwaway capture spec, deleted):

- The open Add sheet on Train at 390 × 844, light and dark, before (`f3d265f`) and after: byte-identical.
- After only: the offline toast at 390 × 844 and at 320 × 568 with 200 % text, light and dark, with the time to the
  toast, `aria-expanded`, and the page's sideways scroll (0 px in all four). At 320 / 200 % the toast is tall (one word
  per line) but fits between the header and the tab bar, and the "+" stays visible.

## Files changed (fix round)

`apps/web/src/app/PhoneAddMenu.tsx`, `apps/web/src/app/PhoneAddMenu.test.tsx`,
`apps/web/src/app/PhoneAddSheetBody.tsx`, `docs/notes/NAV-A.md`. Nothing else.

## Follow-ups (fix round)

- The shared toast (`ui/Toast.tsx`) leaves a very narrow text column at 320 px with 200 % text (about one word per
  line), so any long toast can run off the top of the screen there. That affects every toast, not just this one.
- A swipe-down gesture for the shared `Sheet` (the coordinator records it).
- Nit 5: `PhoneAddSheetBody` lists the extra actions without checking that their features registered them, and
  `body/index.ts` still labels its command "Progress photos" (the palette overrides it). Both are for the move of
  `MORE_ADD_ACTIONS` into feature contributions.
