# NAV-A: phone headers (batch 16), Part 2: P1, P8 and Q4-BUG-3

Branch `Kav1n/nav-a-headers`, based on `582e214` (refs/coord/batch15b-wip, coordinator confirmed in msg_52cf1d7d1688).
Part 1 (the P9 design sheet) is on `Kav1n/nav-p9-design` (`a001614`, pictures in `.shots/NAV-P9-design/index.html`);
Kavin is choosing between A and B, and Part 3 (the P9 build) will come as its own handoff. This branch has no P9 code.

## Outcome

- **P1, Food header actions (phone only).** The Food diary title row now holds a `Log food` group with three
  controls: **Scan** (goes straight to the scanner), **Quick add** (Add Food on the Quick tab) and the primary
  **+ Add** (Add Food on the Recent tab, with Q3F-2's search box at the top). The Q3F-2 `lg:hidden` Scan and Quick
  buttons in the body are gone, because they moved up. The per-meal "+" buttons stay. Desktop (`lg` and up) is unchanged:
  the group is hidden, just as the body buttons were.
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
| `apps/web/src/features/nutrition/diary/DiaryPage.tsx` | P1 header group (`status`, `statusHideOnDesktop`); Q3F-2 body buttons removed |
| `apps/web/src/features/nutrition/diary/DiaryPage.test.tsx` | Empty-state test scoped outside the header group; new describe "DiaryPage phone header actions (NAV-A P1)" (2 tests, axe included) |
| `apps/web/src/app/MoreHub.tsx` | P8 title row: `SyncBadge linkTo="/account" compact` and the Settings gear link |
| `apps/web/src/app/Shell.test.tsx` | "renders /more" checks the gear and the badge link and that there is no header Sync button; the More row locator uses the full-name regex (also in the banner test) |
| `apps/web/src/ui/SyncBadge.tsx` | `linkTo` prop (renders a router Link with the shared badge look); Q4-BUG-3 focus return |
| `apps/web/src/ui/SyncBadge.test.tsx` (new) | Link mode; popover opens and Escape gives focus back to the trigger |
| `e2e/nav-headers.spec.ts` (new) | 12 tests: P1 tap paths, P8 phone and desktop, Q4-BUG-3 × 4, fit at 320 × 568 with 200 % text |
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
| desktop-chromium | 39.85 | 4 passed; `food-recent-from-food` failed waiting for the "Added" toast (failed again on a rerun, load 44.53) |
| desktop-chromium, `food-recent-from-food` after the locator fix | 28.40 | passed, 3 taps (the same as the NAV-1 desktop baseline) |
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

## Open: waits for the batch 15b merge

`e2e/a11y/keyboard.spec.ts` comes only with refs/coord/batch15b. When the coordinator says it exists:

1. Run `git merge --no-ff refs/coord/batch15b` (do not rebase).
2. Check `df -h /`, and tell the coordinator first if it is under 12 GB free.
3. Run `npm ci` (Q4 adds devDependencies), then `npm run build`.
4. Remove the `test.fixme` at `e2e/a11y/keyboard.spec.ts:433`. Run that spec alone (`nice -n 10 --workers=1`) on
   desktop-chromium and on iphone-webkit.
5. Check the Q4 locators `e2e/a11y/axe.spec.ts:427` and `e2e/a11y/keyboard.spec.ts:438`. If they look for a Sync
   status *button* on `/more` at phone width, change them to the link (locator only).

## iPhone check for Kavin (Safari)

1. Open the app and tap **Food**. The title row shows **Scan**, **Quick add** and **+ Add**.
2. Tap **Scan**: the scanner opens. Go back.
3. Tap **Quick add**: Add Food opens on the Quick tab. Go back.
4. Tap **+ Add**: Add Food opens on Recent, with the search box at the top. Go back. Each meal still has its own "+".
5. Tap **More**. The title row shows the sync badge and a gear.
6. Tap the **gear**: Settings opens, and its back link returns to More.
7. Tap the **sync badge**: Account & Sync opens, and its back link returns to More.
8. In iOS Settings › Display & Brightness › Text Size (or Accessibility › Larger Text), make the text much larger.
   Then repeat steps 1 and 5: the controls stay on the title row, nothing overlaps the title, and the labels may turn
   into icons only.

## Recommended follow-ups

- Part 3 (P9) after Kavin picks A or B. Do not import `@/app/registry` into feature pages: it makes an import cycle
  (the `t.routes` page error found in Part 1). Lazy-load the sheet body instead.
- A stronger Q4-BUG-3 test, if the fix round wants one (see finding 1).
