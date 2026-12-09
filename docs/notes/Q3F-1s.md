# Q3F-1s — fix the account and sync issues from the Q3-1s audit

- **Branch:** `Kav1n/q3f-1s-account`, base `762420f` (Q3-1s tip). Worker: Claude Opus.
- **Audit:** `docs/qa/Q3-1s.md`.
- **Outcome:** 10 of the 15 items fixed (Q3-1s-1, -2, -3, -6, -7, -8, -12, -13, -15, and the engine half of -5).
  Q3-1s-14 is withdrawn: the guard it asks for already exists, and it is now covered by E2E. Still open, all in
  `AccountPage.tsx` (not in this task's scope): Q3-1s-4, the UI half of -5, -9, -10 and -11.

## Commits

| SHA | What |
|---|---|
| `9aa8314` | `fix(sync)`: continue a push backlog past the round cap; publish Offline at once (Q3-1s-1, Q3-1s-5) |
| `5ac9f68` | `fix(ui)`: AlertDialog actions stay on screen at 200% text; Banner wraps long words (Q3-1s-3, Q3-1s-15) |
| `34bb1ad` | `fix(account)`: delete confirm, unsynced count before removing data, reset phrase feedback, field errors, sessions order (Q3-1s-2, -6, -7, -8, -12, -13) |
| `dcf2734` | `test(account)`: new `e2e/account-safety.spec.ts`; account-flows and the Q3-1s capture spec follow the new dialogs |

## Per item: change and proof

"Base" means the app at `762420f`. Each test below was run against the base code and against the fix.

| Item | Change | Proof (base → fix) |
|---|---|---|
| Q3-1s-1 (P1) Synced while rows are queued | `sync/engine.ts`: when `runOnce` hits `MAX_PUSH_ROUNDS` with rows still queued, it publishes `syncing` with `pending` and runs again after `CONTINUE_DELAY_MS` (5 s). `upToDate` is published only when the outbox is empty. A local write during the pause rides on that continuation. A continuation that gets no round accepted backs off instead of looping, and a 429 `Retry-After` still wins. | `engine.backlog.test.ts`: 1,200 rows; local write in the pause; 429 during a continuation; no-progress backoff. Base: these fail. Fix: they pass. |
| Q3-1s-5 (P2), engine half | `engine.ts` listens to `offline`/`online`. It publishes `offline` at once with no request, starts in `offline` when `navigator.onLine` is false, and syncs when the network returns. The listener is removed on stop. | `engine.backlog.test.ts`: offline event; starts offline. Base: fail. Fix: pass. The after-stop test guards cleanup. The Q3-1s capture spec now waits for `Sync status: Offline`. |
| Q3-1s-2 (P1) Delete has no confirm | `ManageFlows.tsx` `DeleteAccountFlow`: Enter or the button only checks the passphrase locally (new `checkAccountPassphrase` in `sync/account.ts`). It then opens an AlertDialog "Delete @user permanently?" that lists what is destroyed, with Cancel and "Delete permanently". With the local copy off, the list adds "Everything on this device" and the unsynced count. Busy labels are "Checking passphrase…" and "Deleting account…". The error banner clears on any edit. | Unit `ManageFlows.test.tsx` [Q3-1s-2] ×2; `sync/account.test.ts`; E2E `account-safety` [Q3-1s-2] with axe. |
| Q3-1s-3 (P1) AlertDialog off screen at 200% text | `ui/Dialog.tsx` `AlertDialog`: the modal is `max-h-[90dvh]` flex. The title and body share one scroll area (`data-ui="dialog-scroll"`), and the footer is `shrink-0`. The scroll area becomes focusable (tabIndex 0, role region, labelled by the title) only while it overflows, so keyboard users can scroll it. The title has to scroll too: at 320×568 with 200% text, header plus footer alone are taller than 90dvh. | E2E `account-safety` [Q3-1s-3]: at 320×568 and 390×844 with 200% text, the sign-out and delete dialog buttons are inside the viewport and at least 44 px high, and Cancel works. |
| Q3-1s-6 (P2) Remove-data dialog says nothing of losses | The sign-out remove dialog shows the pending count ("N changes haven't synced yet and will be lost.", test id `signout-pending`) with a Sync now button, or "Everything else is backed up to your account." when nothing is pending. The copy says "this device" and names photos once. | Unit [Q3-1s-6]. E2E [Q3-1s-6]: pushes are routed to 500, a write is made, and the count and axe are checked; then the route is cleared, Sync now is pressed and the backed-up text shows. |
| Q3-1s-7 (P2) Reset phrase gives no feedback | The button stays enabled. Submit validates the phrase: empty gives "Type the phrase shown above to confirm."; a mismatch gives "That doesn't match. …" on the field. The compare ignores case and spacing, and the server always gets the canonical phrase. | Unit [Q3-1s-7]; E2E [Q3-1s-7]. |
| Q3-1s-8 (P2) Reset phrase widens the page at 320 px | The field label is "Confirmation phrase". The phrase is shown above it in `<p id="reset-phrase"><code>` with `overflow-wrap:anywhere` and tied to the field by `aria-describedby`. | E2E [Q3-1s-8]: no horizontal overflow at 320×568 or 390×844 with 200% text. |
| Q3-1s-12 (P3) Passphrase errors only in a banner | `PassphraseField` gains `errorMessage`. "Enter your current passphrase." and "Enter a new passphrase." show on their own fields, and a wrong current passphrase shows on the current field. Server errors stay in the banner. | Unit [Q3-1s-12]. |
| Q3-1s-13 (P3) Sessions: all laptops, this device last | This device is sorted first. The icon comes from the device name (phone, tablet, desktop or laptop). This device's Sign out is the same secondary sm button as the others (44 px) and opens the sign-out screen. | Unit [Q3-1s-13]. |
| Q3-1s-15 (P3) Delete banner text touches the edge | `ui/Banner.tsx`: `break-words` on the content column, so a long token wraps inside the padding. | Captures `account-delete__text200*` at 320 (below). |
| Q3-1s-14 (P3) Kit can be left unconfirmed | **Withdrawn, no code change.** `RecoveryKitStep` already blocks leaving with `useBlocker` ("Leave without confirming your recovery kit?"), and both the kit and reset flows render it. The audit missed this because its capture did not try to leave. | Existing unit test (`account.test.tsx` ~line 290). New E2E [Q3-1s-14]: leaving shows the guard, and "Stay and confirm" keeps the kit. |

### Break-and-revert tallies

| Suite | Base code | Fix |
|---|---|---|
| `sync/engine.backlog.test.ts` (8) | 6 fail (1,200 rows, local write, 429, no progress, offline event, starts offline); 2 pass (exact cap and after stop are guards) | 8/8 pass |
| `features/account/flows/ManageFlows.test.tsx` (6), with base `ManageFlows.tsx` and `PassphraseField.tsx` swapped in | 6/6 fail | 6/6 pass |
| `e2e/account-safety.spec.ts` (4), desktop-chromium, whole `apps/web/src` at base | 4/4 fail (no dialog; no `signout-pending`; old label; old phrase markup) | 4/4 pass on desktop-chromium; 4/4 pass on iphone-webkit |
| `account-safety` [Q3-1s-3], only `ui/Dialog.tsx` at base | 1/1 fails: the dialog button's bottom is below the viewport | 1/1 passes |

## Files changed

- `apps/web/src/sync/engine.ts`, `engine.backlog.test.ts` (new), `account.ts`, `account.test.ts`, `index.ts`.
- `apps/web/src/ui/Dialog.tsx`, `apps/web/src/ui/Banner.tsx`.
- `apps/web/src/features/account/flows/ManageFlows.tsx`, `PassphraseField.tsx`, `ManageFlows.test.tsx` (new).
- `apps/web/src/features/account/account.test.tsx`: only the two steps the coordinator approved. Q3F-1 has
  uncommitted edits in this file at lines 275, 361, 560 and 598; none of these lines are touched.
  - Reset step (line 646): the label query is now `'Confirmation phrase'`.
  - Delete step (lines 660 and 668–669; git shows two hunks): mock `checkAccountPassphrase`, then click "Delete
    permanently" in the alertdialog.
- `e2e/account-safety.spec.ts` (new), `e2e/account-flows.spec.ts` (minimal: reset label, delete dialog click),
  `e2e/visual/q3-1s-signed-in.visual.ts` (new `confirm` snaps, the real reset mismatch, Cancel instead of
  Escape, waits for Offline).

## Commands and results

Every run was on the shared server; the load average is shown as `load`.

| Command | Result | load |
|---|---|---|
| `npx vitest run apps/web/src/sync/engine.backlog.test.ts` | 8/8; base 6 fail | — |
| `npx vitest run …/ManageFlows.test.tsx` (fix, then base files swapped in, then restored) | 6/6; base 6/6 fail | ~32 |
| `npx vitest run apps/web/src/ui apps/web/src/features/{account,body,settings,targets,training} apps/web/src/sync --maxWorkers=2` | 92 files, 1043 tests passed | 37–49 |
| `npm run typecheck` | pass | 37 |
| `LINT_BASE=762420f… npm run lint:changed` | 14 files, clean | 37 |
| `npx prettier --check` on all changed files | pass | 37 |
| `npm run build`, `npm run check:bundle` | PASS, 14.36 KB headroom (base 14.37 KB) | 37 |
| `playwright test e2e/account-safety.spec.ts --project=desktop-chromium --workers=1` | 4 passed | 27 |
| same, `--project=iphone-webkit` | 4 passed | 34 |
| same on the base build | 4 failed | 35 |
| `account-safety -g Q3-1s-3` with only base `Dialog.tsx` | 1 failed (button bottom below viewport) | 37 |
| `playwright test e2e/account-flows.spec.ts --project=desktop-chromium --workers=1` | 6 passed | 35 |
| `playwright test e2e/sync.spec.ts --project=desktop-chromium --workers=1` | 4 passed, 1 skipped (the spec's own skip) | 56–60 |
| same for `signout-inflight`, `signout-multitab`, `settings-general` (one file per run) | 3 + 3 + 3 passed | 44–47 |
| Capture `q3-1s-signed-in.visual.ts --project=desktop-chromium --workers=1` | 4 passed, 1 skipped (the small-size test is iPhone only) | 48–56 |
| Capture, `--project=iphone-webkit --workers=1` | 4 passed; the light theme test failed once, waiting for `Synced` after sign-up (see Captures) | 49–56 |
| Capture, iphone-webkit, light theme only (`-g "delete \(light\)"`) | 1 passed (2.9 min). The first failure did not come back. It timed out waiting for `Sync status: Synced` after sign-up at load 56. I could not tell whether that was server load or the continuation, so the reviewer may want to watch for it. | 50 |

I did not run the planned single heavy run of the AlertDialog caller specs. When I queued it at 01:41, it was third in
line behind two runs with 90- and 120-minute timeouts, which would not finish before the deadline. I cancelled it
and ran the most relevant specs one file at a time under `nice -n 10` with `--workers=1`, which is the rule for single
specs. These caller specs did **not** run: `about-diagnostics`, `body-photos`, `checkin-flow` and `training-deload`.
The pre-merge `npm run ci` covers them. Their Vitest suites passed (body, settings, targets and training are in the
1043).

## Captures (before → after)

The befores are the Q3-1s images, copied to `.shots/Q3F-1s/before/` (238 files). The afters are in
`.shots/Q3F-1s/after/` (245 files), and the befores' PNGs are copied back into `.shots/Q3/shell/` (its `.meta/` JSON is
from the after run). Everything is gitignored.

| Pair | Before | After |
|---|---|---|
| `account__synced-queued-*` (Q3-1s-1) | "Synced" next to "55 local changes queued" | **No longer produced.** The capture takes this shot only when the badge says Synced while rows are queued. With the fix, that state never happens. |
| `account__offline-dark__1440` (Q3-1s-5) | header, sidebar and card all say Synced | all three say Offline. "Synced just now" and the missing banner are AccountPage items (Q3-1s-5 UI half, Q3-1s-9). |
| `account-delete__confirm-*` (new; Q3-1s-2) | no dialog: one press deleted the account | "Delete @user permanently?" with a list of what goes, the local-copy line, Cancel and Delete permanently |
| `account-signout__confirm-*` (Q3-1s-6) | "from this browser", photos named twice, no count | "this device", photos once, and "Everything else is backed up to your account." (or the count with Sync now) |
| `account-signout__text200-confirm-dark__320/390`, `account-delete__text200-confirm-dark__320/390` (Q3-1s-3) | title cut off at the top, buttons cut off at the bottom | title and both buttons on screen; the content scrolls between them |
| `account-reset__typo-*`, `__ready-*` (Q3-1s-7) | button disabled, no message | inline "That doesn't match. …" with a red field; ready accepts lower case |
| `account-reset__text200-dark__320` (Q3-1s-8) | page about 30% wider than the screen | no sideways scroll; the phrase wraps inside its code block |
| `account-passphrase__error-empty-*` (Q3-1s-12) | one banner, no field marked | an error on each empty field |
| `account-sessions__two-devices-dark__1440` (Q3-1s-13) | laptop icons, this device last, inline link | this device first (monitor icon), Pocket iPhone with a phone icon, matching 44 px buttons |
| `account-delete__text200*__320` (Q3-1s-15) | banner text touched the edge | text stays inside the banner padding. Words longer than the narrow column (about 80 px at this size) now break mid-word, for example "Perman·ent" |

Design check: I looked at both themes at 1440 and the dark theme at 390 and 320 with 200% text. Targets are at
least 44 px; the E2E checks this for the dialog buttons. axe passes on the delete and remove dialogs. The dialog
scroll area adds no motion. The bottom sheet and safe areas are unchanged from base. The full-page phone shots still
show the fixed tab bar part-way down the page, as the befores do; that is the capture method, not the layout.

Small things the captures show, left as they are:

- At 320 px with 200% text, the two dialog footer buttons wrap onto separate lines with different widths: Cancel
  fits its text and the danger button fills the row. This comes from the footer's existing wrap layout, which is
  the same as on base.
- At that size the scroll area shows only about three lines, because the wrapped buttons take most of the height.
  The rest of the content scrolls, and the area gets keyboard focus when it overflows.
- With 200% text at 320 px, the banner column next to its icon is about 80 px wide, so `break-words` splits long
  words without a hyphen. A follow-up for the UI kit could add `hyphens: auto` (the document has `lang`), or
  stack the banner icon above the text at narrow widths.

## Decisions

- **The reset phrase ignores case and spacing.** It proves intent, not typing skill, and the iPhone keyboard
  auto-capitalises. The server still gets the canonical `RESET <username>`.
- **`CONTINUE_DELAY_MS` = 5 s.** At 200 rows per round and 5 rounds per run, that is at most 60 push requests a
  minute, half the server's 120/min limit, and a 1,855-row reset drains in about 10 s.
- **Delete checks the passphrase before the dialog.** A wrong passphrase never opens a dialog. The price is a
  second KDF run on delete; that is accepted.
- **Title and body scroll together in AlertDialog**, not only the body. The audit's proposal (body-only scroll) still
  clipped the footer at 320×568 with 200% text.
- **The sessions Sign out for this device navigates to `/account/signout`**, so the keep or remove choice and its
  warnings stay in one place.
- `autoCapitalize`/`spellCheck` were not added to the reset field: `TextField` does not accept them, and it is out of
  scope here. The case-insensitive compare makes them unnecessary.

## Doc gaps for D1 (design docs; not edited here)

- `account-settings-data.md` §3.8 says checkbox; the app uses a Switch.
- §3.7 and §3.8 lack the AlertDialog that `components.md` line 124 requires for Delete and Reset.
- §3.8 mandates the busy label "Deriving encryption key…" on delete; it is now "Checking passphrase…" and
  "Deleting account…".
- The offline banner copy differs between the screen spec and `content.md`.
- There is no voluntary-sign-out state (Q3-1s-4).
- "Synced" is not defined for the case where rows are still pending (Q3-1s-1).
- The banner tone for `needsAttention` (Q3-1s-11).

## Open items and follow-ups

- **Q3F-1 (AccountPage.tsx):** Q3-1s-4, the offline banner and disabled-button reason of Q3-1s-5, -9, -10 and -11.
  The engine now publishes `offline` at once, so `AccountPage` only needs to render it.
- **Merge note:** `account.test.tsx` is edited by both Q3F-1 and this task, on different lines (see above).

## Fix round (review FAIL: 0 blocking, 1 major, 3 minor, 4 nits)

The gemini-4-neon review (`origin/Kav1n/q3f-1s-review:docs/notes/Q3F-1s-review.md`, tip ad1cfd1) failed b66655e on
one major. Every major, minor and nit below is fixed or listed as a follow-up. Commits on top of b66655e:
ee15eb0 `fix(sync)`, e6496df `fix(account)`, 981abc7 `test(e2e)` and this note (`docs(notes)`). Files: `engine.ts`,
`engine.backlog.test.ts`, `ManageFlows.tsx`, `ManageFlows.test.tsx`, `account.test.tsx` (line 669, the label only),
`e2e/account-safety.spec.ts`, `e2e/account-flows.spec.ts`, `e2e/visual/q3-1s-signed-in.visual.ts` (label only) and
this note; all inside the task's 15 files.

### Per item: change and proof

| Item | Change | Proof (fails on b66655e, passes with the fix) |
|---|---|---|
| 1 (major) false "backed up" | `SignOutFlow` says "Everything else is backed up to your account." only when `pending === 0` **and** the state is `upToDate`. With nothing pending but no finished sync it says "Sync hasn't finished yet, so recent changes on this device may not be backed up." (syncing) or "The last sync didn't finish, so …" (any other state), and offers Sync now unless the engine can't sync (offline, update required, signed out). **Merge gap:** `engine.ts` now runs any trigger in full while `firstSyncPending` is set, so a push-only run (page hide) can no longer report up to date before `completeMerge` has queued the device's records; and when the Merge pull took the 410 full-resync path (flag still set) the run stays `syncing` and the continuation, in full, retries the merge instead of publishing up to date. `merge.ts` is unchanged. | Unit `[fix-1]` in `ManageFlows.test.tsx`; engine test "runs a push-only trigger in full so it never reports up to date before the merge" in `engine.backlog.test.ts`; E2E `[Q3-1s-6]` now also forces a failed pull with nothing pending and expects the not-finished line, the status line and an enabled Sync now. |
| 2 (minor) no reason when Sync now can't finish | A `role="status"` line under the main line: offline "You're offline. Reconnect to sync before removing data.", retrying "Couldn't reach the sync server. Try again in a moment.", needsAttention its own message (fallback "Sync needs attention. Check the account page for details."), update required and signed out/local only their own lines. It is absent when up to date or syncing. | Unit `[fix-2]`; the same E2E step checks the offline and retrying lines in a real browser. |
| 3 (minor) E2E robustness | `openFlow` waits for `networkidle` before `page.goto`, so it no longer tears the page down while the engine loads its crypto worker. `deleteDialogOpen(page, creds, 2)` sets 200% text **before** the delete dialog opens. | account-safety passes on both projects (below). |
| 4 (minor) label spills at 320×568, 200% | The confirm button is now "Delete account" (busy label "Deleting account…" unchanged). Tests that clicked "Delete permanently" were updated (`ManageFlows.test.tsx`, `account.test.tsx` line 669, `account-flows.spec.ts`, `q3-1s-signed-in.visual.ts`; the e2e ones with `exact: true`, since "Delete account permanently" is the page button). | New `expectLabelsInsideButtons` in account-safety `[Q3-1s-3]`: a DOM Range over each footer button's text must lie inside the button. On b66655e: `"Delete permanently" text 67-254 vs button 73-247` (chromium) and `68-252 vs 73-247` (webkit). Passes with the fix on desktop-chromium and iphone-webkit. |
| Nit 7 rerun during the pause | A trigger that arrives while a capped run is in flight and a continuation is pending no longer starts a run at once: it rides on the continuation, and a `full` request makes the continuation pull too (`deferRerunToContinuation`, `continueFull`). | Engine tests "makes a sync asked for during a capped run wait for the pause, then pull and push" (base: `expected 6 to be 5`) and "sends nothing after stop() during the pause" (a guard; it passes on base too). |
| Nit 8 reset field error | "Choose a new passphrase for your reset account." now sits on the New passphrase field (`aria-invalid`, described by the message) instead of the banner, and clears on typing. Server failures stay in the banner. | Unit `[nit-8]`. |
| Nit 5, nit 6 | Not changed (UI kit); see follow-ups. | — |

### Tallies

| Suite | b66655e (fix files swapped back) | With the fix |
|---|---|---|
| `engine.backlog.test.ts` | 9 passed, 2 failed (the rerun test and the Merge test) | 11/11 |
| `ManageFlows.test.tsx` | 4 passed, 5 failed (`[fix-1]`, `[fix-2]`, `[nit-8]`, and the two delete tests that click the renamed label) | 9/9 |
| account-safety `[Q3-1s-6]` + `[Q3-1s-3]`, desktop-chromium, b66655e build, assertions made soft | 2 failed: no status line, "Everything else is backed up" after the failed pull, no Sync now; the label spill above | see below |
| same, iphone-webkit (the before captures) | 2 failed, the same assertions | see below |

### Commands and results (fix round)

Every run was on the shared server; `load` is the 1-minute load average at the start.

| Command | Result | load |
|---|---|---|
| `npx vitest run src/sync/engine.backlog.test.ts --maxWorkers=2` (fix; then b66655e `engine.ts` swapped in; restored) | 11/11; base 9 passed, 2 failed | 31; 28 |
| `npx vitest run src/features/account/flows/ManageFlows.test.tsx --maxWorkers=2` (fix; then b66655e `ManageFlows.tsx`) | 9/9; base 4 passed, 5 failed | 25; 24 |
| `npx vitest run --maxWorkers=2 src/sync src/features/account` (from apps/web) | 21 files, 325 tests passed | 26 |
| `npx vitest run src/sync/engine.backlog.test.ts src/sync/engine.test.ts` after the lint fix | 2 files, 35 passed | 34 |
| `npx prettier --check` on the changed files | pass | 24 |
| `npm run typecheck` | pass (a first run caught a possibly-undefined in the new engine test; fixed) | 26 |
| `LINT_BASE=762420f… npm run lint:changed` | 14 files, clean (a first run flagged two unnecessary conditionals; fixed) | 34 |
| `npm run build`, `npm run check:bundle` | PASS, 14.37 KB headroom (b66655e: 14.36 KB) | 46 |
| `playwright test account-safety.spec.ts --project=desktop-chromium --workers=1` | 4 passed (1.1 min) | 44 |
| same, `--project=iphone-webkit`, `Q3F_SHOTS_DIR` set (after captures) | 4 passed (2.2 min) | 48 |
| `playwright test account-flows.spec.ts --project=desktop-chromium --workers=1` | 6 passed (1.0 min) | 40 |
| `playwright test signout-inflight.spec.ts --project=desktop-chromium --workers=1` | 3 passed | 37 |
| `playwright test signout-multitab.spec.ts --project=desktop-chromium --workers=1` | 3 passed | 38 |
| account-safety before copy, `-g "Q3-1s-6\|Q3-1s-3"`, b66655e build, desktop-chromium | 2 failed (expected; see Tallies) | 23 |
| same, iphone-webkit, `Q3F_SHOTS_DIR` set (before captures) | 2 failed (expected) | 44 |

All Playwright runs were single spec files under `nice -n 10` with `--workers=1` and `--trace=off`.

### Captures (`.shots/Q3F-1s-fix/`, iphone-webkit, dark and light; gitignored)

| Picture | Before (b66655e) | After |
|---|---|---|
| `signout-remove-pending-390-{dark,light}` | "1 change hasn't synced yet and will be lost." and Sync now, with no reason why it is failing | the same count, plus "Couldn't reach the sync server. Try again in a moment." above Sync now |
| `signout-remove-uptodate-390-{dark,light}` | "Everything else is backed up to your account." | unchanged: nothing pending and the sync finished |
| `signout-remove-failed-390-{dark,light}` (nothing pending, pull refused) | **"Everything else is backed up to your account."**, no Sync now | "The last sync didn't finish, so recent changes on this device may not be backed up.", the retry line and Sync now |
| `delete-confirm-320-text200-{dark,light}` | "Delete permanently" wraps and "permanently" runs past both edges of the button | "Delete account" on two lines inside the button |

Design check: both themes look right at 390; the status line uses the muted small text, the main line stays bold,
Sync now sits where it did. At 320 with 200% text the title still scrolls with the body,
as in the first round.

### Decisions

- **Sync now hides when it can't run** (offline, update required, signed out) and the status line says why; it stays
  visible but disabled with "Syncing…" during a sync. The count copy for pending changes is unchanged.
- **The Merge gap is closed in the engine, not in `merge.ts`.** Running full while `firstSyncPending` is set costs
  one pull per trigger until the merge has run once, which is only the first sync after a Merge sign-in.
- **The 410 path keeps the state `syncing` and retries through the continuation** rather than publishing a new
  state. After the full resync the cursor is fresh, so the next `completeMerge` pull succeeds and clears the flag.
- **The captures live in the account-safety spec behind `Q3F_SHOTS_DIR`** (off by default, so CI does nothing
  extra). With it set the spec uses `bypassCSP`, as the visual config does, because WebKit's screenshot injects a
  `<style>`.
- The before captures were made by a temporary copy of the spec with the new assertions made soft, run against a
  b66655e build (`ManageFlows.tsx` and `engine.ts` from b66655e); the copy was deleted.

### Follow-ups

- **Nit 5 (UI kit, `Banner.tsx`):** at 320 px with 200% text the banner column is about 80 px wide and long words
  break without a hyphen. Add `hyphens: auto` (the document has `lang`) or stack the icon above the text at narrow
  widths.
- **Nit 6 (UI kit, `ModalOverlay`/`Dialog.tsx`):** the dialog does not pad for `env(safe-area-inset-*)`; on an iPhone
  in landscape the footer can sit under the home indicator. Add safe-area padding to the overlay.
- AccountPage could show the same "not backed up" wording near its sign-out link (Q3F-1 owns `AccountPage.tsx`).

## Fix round 2 (re-check PASS WITH NITS: 0 blocking, 0 major, 2 minor, 2 nits)

The gemini-4-neon re-check of 8898d6e (`origin/Kav1n/q3f-1s-recheck:docs/notes/Q3F-1s-recheck.md`, bf9f0cd) passed
with 2 minors and 2 nits. This round fixes minor 1, minor 2, nit 3 and nit 4. Commits on top of 8898d6e:
9e7e5a5 `fix(sync)`, 0c24df3 `fix(account)`, ce7f21e `test(e2e)` and this note (`docs(notes)`). Files: `engine.ts`,
`engine.backlog.test.ts`, `ManageFlows.tsx`, `ManageFlows.test.tsx`, `e2e/account-safety.spec.ts` and this note.
`merge.ts` is unchanged.

### Item 1 (minor 1): a Merge interrupted by a 410 now finishes in the same run

**The problem.** With `firstSyncPending` set, `pull()` calls `completeMerge`. If its incremental pull gets 410,
`pull()` ran one full resync with plain `pullAll`, which does not queue the local records or clear the flag. The
run then published `syncing` and scheduled the 5 s continuation, which ran `completeMerge` again. A server that
answers 410 to incremental pulls and 200 to `mode=full` made that repeat every 5 s with no backoff, and /account
said "Syncing…" for ever.

**The design.** The preferred fix from the re-check:

- `pull()` reads the flag once (`merging`). On the 410 path the full resync runs with
  `{ full: true, replaceSingletons: merging }`, so remote singletons still replace local ones as `completeMerge`'s
  pull would. `pullAll` takes both options together (`full` sets the stored `fullResync` flag; `replaceSingletons`
  only changes how each singleton row is applied).
- If that full resync succeeds and `merging` is set, a new `finishMerge(db)` does what `completeMerge` does after
  its pull: `dropLocalCheckIns`, `enqueueAllSynced({ withoutRecordSeq: true, now })`, clear `firstSyncPending`,
  and log `merge.done` with `resync: true`. The same run then pushes the queued records.
- Why not go back to `completeMerge`: its pull is incremental from the cursor, and the server that sent the first
  410 can send it again. Finishing after the full resync needs no further request, and it is the same work in the
  same order (pull everything, then the `checkIns` rule, then the enqueue).
- The `firstSyncPending` check in `runOnce` after a drained push stays as a safety net, but it no longer schedules
  a continuation: every successful pull now clears the flag, so it can only be set there if something set it again
  during the run. It logs `engine.mergePending`, publishes `retrying` and calls `scheduleRetry()`, so it backs off
  (2 s to 5 min) and can never loop at the continuation's pace.
- Why `merge.ts` stays unchanged: the review scope kept it out, and `finishMerge` is four lines that call the same
  exported helpers (`dropLocalCheckIns` from `merge.ts`, `enqueueAllSynced` from `db/account.ts`, which `merge.ts`
  already imports, so the bundle is unchanged). A follow-up could move `finishMerge` into `merge.ts` and have
  `completeMerge` call it, so the two can never drift.
- The healthy path is unchanged: when `completeMerge`'s pull succeeds, `pull()` returns at the same line as before,
  with the same requests.

This replaces the first fix round's decision that the 410 path keeps `syncing` and retries through the
continuation: that relied on the next incremental pull succeeding, which the re-check showed a server need not do.

**Tests** (`engine.backlog.test.ts`, "a Merge sign-in that has not queued its local records yet"):

- "finishes the merge after a 410 full resync instead of repeating it every 5 s (fix round 2)": the re-check's 2c
  repro, committed. Every incremental pull answers `gone` (`minValidSeq: 0, reason: 'purged'`; the repro in the
  note left out `minValidSeq`, which the transport's schema needs, so its 410 was parsed as an invalid response),
  the full resync succeeds. After the first runs it advances four continuation delays (20 s) and expects no new
  pull, `upToDate`, one push, the flag cleared and the local record on the server.
- "finishes the merge in one pull and one push on a healthy server": a guard that the healthy first sync after a
  Merge sign-in still takes exactly 1 pull and 1 push. It passes on 8898d6e too.

### Item 2 (minor 2): the Sync now step in `[Q3-1s-6]` is deterministic

**The problem.** The test refused pushes with 500, then `page.unroute` and clicked Sync now. A 500 is retried on
the engine's backoff, so a retry could push the change between the unroute and the click; the count and the button
went away and the click waited for the test timeout (240 s).

**The fix.** The route answers pushes with **400 `bad_request`**, which the engine does not retry by waiting: it
checks the session, publishes Needs attention with the "Castiron sent something the server couldn't read. …" copy,
and keeps the change queued, with Sync now offered. The test now also asserts that status line before the click, so
it proves the engine is in the state that does not retry. Nothing can send the change between the unroute and the
click, and every assertion stays exact.

I chose this over a flag-gated route (fail until a flag flips just before the click) because the flag version is
only safe if the click comes right after the flip: with any delay between the two, an engine retry passes the open
route and removes the button the same way.

**Proof** (desktop-chromium, `--retries=0`, a temporary `await page.waitForTimeout(6000)` right after the unroute,
not committed; both copies deleted):

| Spec | Result |
|---|---|
| 8898d6e's spec with the wait (test timeout lowered to 120 s in the copy) | failed: `locator.click: Test timeout of 120000ms exceeded`, waiting for Sync now (the button had gone: the engine's retry pushed the change during the wait) |
| this round's spec with the wait | passed (17.1 s) |

### Item 3 (nit 4): a run that throws publishes `retrying`

`run()`'s catch logs `engine.runFailed`, calls `scheduleRetry()` and now `publishRetrying()`: if the engine is still
active it publishes `{ state: 'retrying', lastSyncAt: getSyncStatus().lastSyncAt, message: null, attentionCode:
null }`; a failure to publish is logged (`engine.statusFailed`) and swallowed, so the loop carries on.

Test "a run that throws (Q3F-1s fix round 2) › publishes retrying while it backs off, then syncs on the retry": a
transport whose `pull` rejects makes the run throw; the status must be `retrying` with nothing pushed; once `pull`
works again the backoff retry (second step, 4 s, because `start()` and `requestSync()` each asked for a run) syncs
the queued record and reports up to date.

### Item 4 (nit 3): offline with nothing pending

The remove-data dialog's main line for `offline` with nothing pending is now "Castiron can't confirm everything on
this device is backed up while you're offline." instead of "The last sync didn't finish, …" (the app name in the
copy is Castiron, as in `STATUS_COPY`). The status line under it ("You're offline. Reconnect to sync before removing
data.") is unchanged, so the main line does not start with "You're offline" twice. Unit `[fix-2]` asserts the new
line and the status line; E2E `[Q3-1s-6]` asserts the new line in its offline step.

### Break-and-revert tallies

| Suite | 8898d6e `engine.ts` swapped in | With the fix |
|---|---|---|
| `engine.backlog.test.ts` | 12 passed, 2 failed: the 410 test (`expected 10 to be 2`: 8 more pulls in 20 s, still `syncing`) and the throw test (`expected 'syncing' to be 'retrying'`) | 14/14 |

`engine.ts` was saved, replaced with `git show 8898d6e:apps/web/src/sync/engine.ts`, the suite run, the saved copy
restored (`cmp` identical) and the suite run again.

### Commands and results (fix round 2)

Every run was on the shared server; `load` is the 1-minute load average at the start.

| Command | Result | load |
|---|---|---|
| `npm run build` (start step) | pass | 34 |
| `npm run typecheck` | pass | 25 |
| `npx vitest run --maxWorkers=2 src/sync/engine.backlog.test.ts` (fix; 8898d6e `engine.ts`; restored) | 14/14; base 12 passed, 2 failed; 14/14 | 37 |
| `npx vitest run --maxWorkers=2 src/sync src/features/account` (from apps/web) | 21 files, 328 tests passed | 20 |
| `npx prettier --check` on the 5 changed files | pass | 24 |
| added lines over 120 characters | none (one E2E string was split) | — |
| `LINT_BASE=8898d6e npm run lint:changed` | clean | 24 |
| `npm run build`, `npm run check:bundle` | PASS, 14.36 KB headroom (8898d6e: 14.37 KB, so -0.01 KB) | 32 |
| proof: 8898d6e account-safety copy plus 6 s wait, `-g "Q3-1s-6"`, desktop-chromium | 1 failed (expected, above) | 28 |
| proof: new account-safety copy plus 6 s wait, `-g "Q3-1s-6"`, desktop-chromium | 1 passed (17.1 s) | 22 |
| `playwright test account-safety.spec.ts --project=desktop-chromium` | 4 passed (39.1 s) | 25 |
| `playwright test account-safety.spec.ts --project=iphone-webkit` | 4 passed (53.7 s) | 24 |
| `playwright test account-flows.spec.ts --project=desktop-chromium` | 6 passed (51.9 s) | 31 |
| `playwright test sync.spec.ts --project=desktop-chromium` | 4 passed, 1 skipped (the WebKit-only keepalive test) | 29 |

All Playwright runs were single spec files under `nice -n 10` with `--workers=1`, `--retries=0` and `--trace=off`,
against one production build. `test-results/` was deleted after the runs.

### Captures

None were retaken this round. With `Q3F_SHOTS_DIR` set, `signout-remove-pending-390` would now show the Needs
attention line ("Castiron sent something the server couldn't read. …") instead of "Couldn't reach the sync server.
…", because the step refuses pushes with 400 rather than 500; the failed-pull capture is unchanged.

### Follow-ups

- Move `finishMerge` into `merge.ts` and have `completeMerge` call it (one place for the Merge steps).
- The re-check's remaining items are unchanged: nit 5 (`Banner.tsx`) and nit 6 (`Dialog.tsx` safe-area insets).
