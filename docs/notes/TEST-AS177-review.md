# TEST-AS177 review: in-app navigation fix for the `account-safety.spec.ts` WebKit flake

**Verdict: PASS WITH NITS** (0 blocking, 0 major, 3 minor, 3 nits).

- Reviewed `origin/Kav1n/test-as177` at `a70514de` against base `587fd104` (batch 18 assembly).
- Reviewer: claude-opus worker, 2026-12-10, on the fixture build of `a70514de`.
- The minor findings are test-strength and note-accuracy items; none of them blocks the merge. No app code changed.

## Summary

The fix is test-only and in scope. It removes every full navigation after sign-up from the spec. A forced 2 s delay
on the lazy `account-*.js` chunk (and on `crypto.worker-*.js`) makes the `587fd104` test fail with the K36 page error
on desktop-webkit, and the `a70514de` test passes because it never asks for those files again. The unsynced count in
AC-4 is exactly 1 on both engines (one `waterLogs` outbox row and one push carrying one change), and Sync now clears
it. All 4 tests pass on desktop-chromium, iphone-webkit and desktop-webkit. Typecheck, lint and prettier are clean.
The branch merges cleanly with `origin/Kav1n/fix-onboarding-footer`; `Kav1n/segctrl-ro` is not on origin yet.

## Checklist results

### 1. Scope: pass

- `git diff --stat 587fd104 a70514de` lists 2 files: `docs/notes/TEST-AS177.md` (+138) and
  `e2e/account-safety.spec.ts` (+101/−19).
- None of these appear in the diff: an `allowedConsoleErrors` entry, a guard pattern, an `e2e/support/*` change,
  higher timeouts, retries or workers, or a `playwright.config.ts` change. The only `allowedConsoleErrors` line
  (`e2e/account-safety.spec.ts:23`) predates the base.
- After sign-up there is no `page.goto`, `reload` or `seedRecords` left. The one remaining `seedRecords` call is at
  `e2e/account-safety.spec.ts:39`, inside `signUp`, before `createAccountViaUi`. That is allowed.

### 2. Forced cut-off proof on desktop-webkit: pass

The probes were throwaway copies of the spec (`e2e/zz-as177-{old,new}*.spec.ts`), deleted before the commit. Each
copy adds this route right after `await signUp(page, info, 'rmv')` in the AC-4 test and runs `-g "Q3-1s-6"`:
`page.route('**/assets/account-*.js', …)`, which waits 2 s and then `route.continue()`. The route logs every request
it delays.

| Probe | Delayed files | `587fd104` | `a70514de` |
|---|---|---|---|
| A | `account-*.js` | **failed**: `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.` (3 delayed `account-EozJwCGJ.js` loads) | **passed** (16.0 s), 0 delayed loads |
| B | `account-*.js` and `crypto.worker-*.js` | **failed** with the same page error (2 × `account-*.js` and 1 × `crypto.worker-*.js` delayed) | **passed** (18.2 s), 0 delayed loads |

The new test passes because it never asks for the files again, not because it outlasts the delay. After sign-up the
account chunk and the crypto worker are already loaded in the document, and in-app navigation never reloads the
document, so the route catches nothing. Under probe B, the worker delay did not reproduce the exact CI17 message
(`Cannot load …/crypto.worker-*.js due to access control checks`). The chunk cut-off reached the console guard first.
The CI17 trace (extracted locally) confirms the worker cut-off itself: `goto('/__e2e/seed.html')` at 3979044.8, then
the page error at 3979062.4, raised from `new Worker` in `transport-*.js`. The author's analysis matches.

### 3. Fidelity: pass (one minor)

Every assertion of the 4 tests is kept. The diff changes only how the tests navigate and how the AC-4 change is made.

- **Test 1 (`[Q3-1s-2]`):** `page.goto('/account')` became `openAccount(page)` at `e2e/account-safety.spec.ts:232`.
  The `@username` and Synced checks that follow are unchanged.
- **Test 2 (`[Q3-1s-6]`):** the seeded water log became an in-app water log
  (`e2e/account-safety.spec.ts:258-272`). All dialog assertions at `:280-330` are unchanged.
- **Tests 3 and 4:** they now go through the new `openFlow`. Their assertions are unchanged.

**The AC-4 count is deterministic: exactly 1.** A count probe (a throwaway copy of the AC-4 test) dumped the
IndexedDB `outbox` store and logged every `/api/sync/push` request. desktop-webkit and desktop-chromium gave the same
result:

| Point | Outbox rows | Pushes so far |
|---|---|---|
| Before Today (right after sign-up) | `[]` | 0 |
| After `pushRefused` | `[["waterLogs", <id>, rev 1]]` | 1, with 1 change (400) |
| Dialog open | same single row; text `1 change hasn't synced yet and will be lost.` | 1 |
| After Sync now | `[]`; text `Everything else is backed up to your account.` | 2, with 1 change (200) |

The count is exact for three reasons:

- `pending` is `db.outbox.count()` (`apps/web/src/sync/lifecycle.ts:129`, `sync/engine.ts:192`).
- `logWater` makes a single `put('waterLogs', …)` (`apps/web/src/features/nutrition/data.ts:321-342`).
- Visiting Today, More and the account pages wrote nothing else: no settings write and no derived record.

`pushRefused` (`e2e/account-safety.spec.ts:258-261`) cannot resolve on an empty push.
`buildBatch` returns `null` when there are no changes (`apps/web/src/sync/push.ts:201`), so no request goes out. The
first push 400 is therefore the water push. "Dismiss notification" only removes the toast and does not run the undo
action (`apps/web/src/ui/Toast.tsx:333-338`), so `dismissToasts` cannot take the water log back out.

**The old wait for "Synced" before seeding is no longer needed.** `createAccountViaUi` already waits for an empty
outbox, then Synced, then network idle (`e2e/support/accounts.ts:102-104`). The old wait existed only because
`page.goto('/account')` rebooted the app and the engine had to come back up before `seedRecords`. Even then it was
weak: the author's trace shows it resolving from the persisted status before the lazy chunks finished. With no
reboot, the running engine pushes the water log; the single 400 push in the probe shows that.

### 4. Helper robustness: minor and nits, no false-pass path found

- `openAccount` (`e2e/account-safety.spec.ts:74-93`) picks a branch from instant `isVisible()` checks. Mid-transition
  it can pick a wrong branch, but every wrong branch fails loudly, as a click timeout, rather than passing falsely.
  See minor 2.
- The dialog cannot leave the page hidden from the accessibility tree: the AlertDialog has no exit animation
  (`apps/web/src/ui/Dialog.tsx:161-175`, plain `ModalOverlay`/`Modal`). It unmounts in the same commit that hides it,
  so `toBeHidden()` at `:231`, `:330`, `:404` and `:412` means the outside content is exposed again.
- `dismissToasts` (`e2e/account-safety.spec.ts:50-65`) swallows its errors. It cannot hide an assertion failure,
  because no test asserts on toasts. See nit 1.

### 5. App follow-ups (report only)

How the failure happens: each `@/sync` wrapper does `await import('./account.ts')` or `import('./lifecycle.ts')`
(`apps/web/src/sync/index.ts:49-60`). The first call in a document can reject in two cases:

- a deploy removed the old chunk hash from a tab that is still open;
- a navigation cut the load off.

Once the import succeeds, the module is cached for that document. The only global handler is the
`unhandledrejection` logger (`apps/web/src/app/boot.ts:141-142`); it shows nothing to the user.

The author's four fire-and-forget calls are confirmed. The same gap exists more widely: two more fire-and-forget
handlers, plus every awaited account handler, which all use `try`/`finally` with no `catch`. Ranked by what a user
would see:

| Rank | Call sites | What the user sees if the import fails |
|---|---|---|
| 1 | Awaited handlers, `try`/`finally` with no `catch`. **`AuthFlows.tsx`:** `:179` createAccount, `:304` signIn, `:467` recover. **`ManageFlows.tsx`:** `:845` signOut, `:663`/`:679` delete, `:565` reset, `:65` change passphrase, `:178`/`:203` kit verify/rotate, `:370` revoke. | The main button spins and returns to idle with no message. Sign-in, sign-up, sign-out and delete silently do nothing. (Not in the author's list.) |
| 2 | `ManageFlows.tsx:981` `void syncNow()` in the remove-data dialog | Sync now does nothing and gives no feedback. The user cannot get to "backed up" before removing data. |
| 3 | `AccountPage.tsx:184-192` `handleSyncNow`, called as `void handleSyncNow()` at `:267` (`try`/`finally`, no `catch`) | Account page Sync now flashes "Syncing" and stops, with no message. (Not in the author's list.) |
| 4 | `ManageFlows.tsx:348-355` `void listSessions(…)` | "Loading active sessions…" stays forever (`ManageFlows.tsx:398-401`). |
| 5 | `AccountPage.tsx:164-169` `void fetchAccountSummary(…)` | The storage meter is missing (`AccountPage.tsx:283`); no error is shown. |
| 6 | `PassphraseField.tsx:42-45` `void checkPassphrase(…)`; `PassphraseField.tsx:53-62` `handleGenerate` (`try`/`finally`, called `void` at `:103`) | The live strength hint is missing; the worker re-checks on submit (`workers/crypto.worker.ts:662`). Generate silently does nothing. (`handleGenerate` is not in the author's list.) |

Already handled: `DiagnosticsPage.tsx:358-370` and `:458-469` catch the error and show a message. The author lists
three more as handled (`boot.ts:252-259`, `sync/start.ts:45-56`, `sync/lifecycle.ts:86-107`); I did not re-check them.

Recommended fix (one task): make the lazy wrappers in `apps/web/src/sync/index.ts:49-92` turn an import failure into
the existing `AccountFailure` result, for example `{ ok: false, error: 'network' }`, and make `syncNow`/`stopSync`
log and resolve. Every caller already renders `!res.ok`, so one change covers ranks 1 to 6. Adding `.catch` at 15
call sites would do the same job with more code.

**The other specs that navigate after sign-up:**

- **`e2e/account-flows.spec.ts:273`** (`page.goto('/today')`): higher risk than the author's note says (minor 3).
  This spec uses its **own** `createAccountViaUi` (`e2e/account-flows.spec.ts:123-138`), which ends in
  `confirmRecoveryKitStep` (`:115-119`). That helper waits for the Account heading, "of 50 MB used" and network idle.
  It does **not** wait for an empty outbox or for Synced. The seeded water log `aWater` (`:268-269`) can still be
  uploading when the `goto` at `:273` reboots the app. The same test makes a second full navigation on page A at
  `:346` (`page.goto('/account/sessions')`), after the merge traffic from device B; the author does not mention it.
  Follow-up: navigate in-app at both lines, as `account-safety.spec.ts` now does. Alternatively, switch the spec to
  the support helper, which drains the outbox first.
- **`e2e/ui-kit.spec.ts:238`** (`page.goto('/account/delete')`): low risk, as the author says. It uses the support
  helper (`ui-kit.spec.ts:2`, `:235`), which waits for an empty outbox, Synced and network idle. Nothing navigates
  after the `goto` before the test ends. Moving it in-app is optional.

## Findings

### Minor

1. **The AC-4 count is still not pinned.** `e2e/account-safety.spec.ts:282-285` still accepts
   `^\d+ changes? (hasn't|haven't) …`, but the comment at `:255-257` says "keeps 1 unsynced change". The count probe
   shows the count is exactly 1 on both engines. Assert the exact text `"1 change hasn't synced yet and will be
   lost."`. The test would then catch a stray pending write, such as a settings or derived-record write, which the
   brief asks to rule out. The old test had the same loose regex, so this is a strengthening, not a regression.
2. **`openAccount` branches on instant visibility** (`e2e/account-safety.spec.ts:75-81`). `isVisible()` does not
   wait. On a route change (a lazy page still in its Suspense fallback, or the moment after a click), the heading and
   the back link can both be missing for a frame. The helper then takes the bottom-nav path. At 390 px that path is
   still correct, but if the bottom nav is also mid-render, it takes the sidebar path. No sidebar exists at 390 or
   320 px, so the click times out late in the test.

   Fix: wait for a settled screen first, then branch, right after `:74`:

   ```ts
   const back = page.getByRole('link', { name: /Back to Account/i });
   const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
   await expect(heading.or(back).or(bottomNav).first()).toBeVisible({ timeout: 30_000 });
   ```

3. **The author's note is wrong about the residual risk at `account-flows.spec.ts:273`.**
   `docs/notes/TEST-AS177.md`, "Audit of other `e2e/` specs", says `createAccountViaUi` already waited for
   `outbox === 0` and Synced there. That file defines its own helper, which waits for neither (see section 5). The
   note also misses the second full navigation at `:346`. Fix the note, or take this into the follow-up task, so
   that the follow-up is ranked correctly.

### Nits

1. **`dismissToasts` swallows errors** (`e2e/account-safety.spec.ts:50-65`). A toast that will not dismiss stays
   hidden until a later click fails, farther from the cause. Consider dropping the `.catch` on the click at `:60-63`;
   the `isVisible()` guard already covers the case where the toast is gone.
2. **The `scrollIntoView` call is redundant** (`e2e/account-safety.spec.ts:105-107`). Playwright's `click()` scrolls
   the element into view before it acts. The evaluate is harmless and can stay if it fixed a sticky-nav overlap the
   author saw.
3. **The sidebar branch never runs in this spec** (`e2e/account-safety.spec.ts:87-92`). All 4 tests run at 390 or
   320 px. Keep it if the helper may move to `e2e/support/`; otherwise drop it or add a comment.

## Single-spec runs on one build of `a70514de`

Command: `nice -n 10 timeout 900 dbus-run-session -- npx playwright test e2e/account-safety.spec.ts --project=<p>
--workers=1 --reporter=line`. The config's own `retries: 0` and `trace: 'retain-on-failure'` applied; no flags were
added. The runs used one fixture build (`"source": "fixtures"`) and `E2E_PORT=4945`, one project at a time, with no
`heavy.sh` and no repeat loops.

| Project | Start (UTC) | Load at start (1/5/15 min) | Result |
|---|---|---|---|
| desktop-chromium | 07:33:39 | 34.65 / 31.33 / 30.77 | 4 passed (42.6 s) |
| iphone-webkit | 07:34:24 | 31.79 / 31.07 / 30.71 | 4 passed (54.3 s) |
| desktop-webkit | 07:35:20 | 28.63 / 30.54 / 30.57 | 4 passed (47.8 s) |

## Static checks and merge fit

| Check | Result |
|---|---|
| `npm run typecheck` | Pass (07:33:59 to 07:34:24) |
| `LINT_BASE=587fd104 npm run lint:changed` | Pass: "linting 1 changed file(s)" |
| `npx prettier --check e2e/account-safety.spec.ts docs/notes/TEST-AS177.md` | Pass |
| `git merge-tree --write-tree a70514de origin/Kav1n/fix-onboarding-footer` (`d02b198c`) | Clean, exit 0, tree `ba1b5b12`; no shared files |
| `origin/Kav1n/segctrl-ro` | Not on origin (`git rev-parse` fails after `git fetch`); the local branch sits at `587fd104` |
| Other origin branches touching `e2e/account-safety.spec.ts` | None among the 25 most recent `origin/Kav1n/*` |

## Commands

| # | Command | Start (UTC) | Load at start | Result |
|---|---|---|---|---|
| 1 | `git switch -c Kav1n/test-as177-review origin/Kav1n/test-as177` | 07:27 | n/a | at `a70514de` |
| 2 | `nice -n 10 npm run build` | 07:28:14 | 23.75 | exit 0, fixtures |
| 3 | count probe, desktop-webkit, `-g "Q3-1s-6" --retries=0 --trace=off` | 07:30:49 | 30.02 | 1 passed; count 1 |
| 4 | count probe, desktop-chromium, same flags | 07:31:08 | 31.70 | 1 passed; count 1 |
| 5 | probe A old (`587fd104`), desktop-webkit | 07:31:45 | 31.34 | 1 failed (K36 page error) |
| 6 | probe A new (`a70514de`), desktop-webkit | 07:32:03 | 28.80 | 1 passed |
| 7 | probe B old, desktop-webkit | 07:32:38 | 26.78 | 1 failed (K36 page error) |
| 8 | probe B new, desktop-webkit | 07:32:57 | 27.39 | 1 passed |
| 9 | single spec, desktop-chromium | 07:33:39 | 34.65 | 4 passed |
| 10 | single spec, iphone-webkit | 07:34:24 | 31.79 | 4 passed |
| 11 | single spec, desktop-webkit | 07:35:20 | 28.63 | 4 passed |
| 12 | `npm run typecheck` | 07:33:59 | 32.51 | exit 0 |
| 13 | `LINT_BASE=587fd104 npm run lint:changed` | 07:34:24 | 31.79 | exit 0 |
| 14 | `npx prettier --check` (the 2 changed files) | 07:34:26 | 31.79 | exit 0 |
| 15 | `git fetch origin`; `git merge-tree --write-tree` (section above) | 07:33 | n/a | clean |

All browser runs above ran under `nice -n 10 timeout 900 dbus-run-session --` with `--workers=1` and `E2E_PORT=4945`.
The probe files were deleted before the commit.

## Fix round re-check

**Verdict: PASS WITH NITS** (0 blocking, 0 major, 1 minor, 1 nit).

- Re-checked `origin/Kav1n/test-as177` at `cd1d2ba1` (fix round `5de8c9ed` + `cd1d2ba1`) against `a70514de` and
  the base `587fd104`, merged into this branch. Reviewer: claude-opus worker, 2026-12-10.
- All 3 minor findings and all 3 nits of the first review are fixed. The forced cut-off still fails the old test
  and passes the new one. All 6 single-spec runs pass, and the static checks and merge fit are clean.
- One new minor: the sidebar branch of the shared `openAccount` clicks a link that does not exist. No current test
  reaches that branch, so it does not block batch 19; it should be fixed before another spec uses the helper at
  desktop width.

### Scope: pass

- `git diff --name-only a70514de..cd1d2ba1` lists 4 files: `e2e/account-safety.spec.ts`,
  `e2e/account-flows.spec.ts` (+5/−5), the new `e2e/support/account-nav.ts` (+87) and `docs/notes/TEST-AS177.md`.
- `git diff --stat 587fd104 cd1d2ba1 -- . ':!e2e' ':!docs'` is empty: no app code, no `playwright.config.ts`.
- No change to the console guard or `allowedConsoleErrors` (the one entry, `e2e/account-safety.spec.ts:24`, predates
  the base), retries, worker caps or config timeouts. The helpers' explicit 30 s waits are the ones the old in-spec
  helpers already used, and `[AC-2] [AC-3]` still sets its own `test.setTimeout(240_000)` as before.
- No existing `e2e/support/*` file changed. The new code and comment lines are at most 120 characters; prettier
  passes. The only line over 120 in the note is the table row at `docs/notes/TEST-AS177.md:202` (140 characters),
  a command in a table cell, not prose. The first review's own tables have rows like that.

### First-review findings

| Finding | Status | Evidence |
|---|---|---|
| Minor 1: AC-4 count not pinned | **Fixed** | `e2e/account-safety.spec.ts:207-210` asserts the exact text `"1 change hasn't synced yet and will be lost."` (a string, so `toHaveText` matches the whole text). It passed on all 3 projects. |
| Minor 2: `openAccount` branches on instant visibility | **Fixed** | `e2e/support/account-nav.ts:38-40` waits up to 30 s for heading, back link, bottom nav or sidebar before branching. Probe below. |
| Minor 3: note wrong about `account-flows.spec.ts` | **Fixed** | `docs/notes/TEST-AS177.md:74-78` now says the spec's own `createAccountViaUi` waits for neither an empty outbox nor Synced, and names both full navigations (`:273`, `:346`). Both were replaced. Line numbers are off by one (nit 1 below). |
| Nit 1: `dismissToasts` swallowed errors | **Fixed** | `e2e/support/account-nav.ts:16-22`: no `.catch` on the visibility check or the click. |
| Nit 2: redundant `scrollIntoView` | **Fixed** | Removed; `openAccountFlow` (`account-nav.ts:58-73`) clicks the link directly. |
| Nit 3: sidebar branch never ran | **Fixed as asked, but the branch is broken** | Kept because the helper is now shared. The re-check probe ran it and it hangs: see new minor 1. |

**How minor 2 was checked.** I read the shell and ran a probe.

- In the shell, both navs are always rendered: the sidebar is `hidden lg:flex` (`apps/web/src/app/Shell.tsx:374-376`)
  and the bottom nav is `lg:hidden` (`Shell.tsx:513-517`). So at any width exactly one of them is visible once the
  shell is up. The route content (heading, back link) renders inside the shell, so whenever the heading or back link
  is visible, the width's nav is visible too.
- That means the wait is a "shell is up" wait, not a "route has settled" wait. The choice between heading, back link
  and nav can still, in principle, depend on how far a route change has got. But every one of those 3 branches ends
  on `/account`, and `account-nav.ts:54` asserts the Account & Sync heading. The failure from the first review
  (falling through to the sidebar at 390 or 320 px because the bottom nav was mid-render) can no longer happen: the
  bottom nav is visible whenever the wait passes, and it is checked before the sidebar.
- The probe (a throwaway spec, deleted) copied `openAccount` with logging and called it with **no wait** right after
  a click: after each of 3 flow links (the flow chunk held 1.5 s on the first visit), after a Today click, and on a
  settled flow page; 3 rounds, at 390, 320 and 1440 px, on desktop-webkit and desktop-chromium.
- At 390 and 320 px on both engines, all 30 calls per engine reached `/account`. After a flow click the back link
  was already visible when the helper checked (`settled[h,b,bn,sb]=0110 -> back`); after Today the bottom nav was
  the only one (`0010 -> bottomNav`). No call took a branch that did not fit the screen.
- At 1440 px the first call that reached the sidebar branch (after the Today click) hung. That is new minor 1.

### New findings

#### Minor

1. **`openAccount`'s sidebar branch clicks a link that does not exist** (`e2e/support/account-nav.ts:52`). It looks
   for `link` named exactly `Account & Sync` in the sidebar, but the sidebar link is labelled `Account`
   (`apps/web/src/app/Shell.tsx:208`). "Account & Sync" exists only inside the closed sync-badge popover
   (`Shell.tsx:450-457`). The click has no timeout of its own, so the test hangs until its own timeout (240 s in the
   probe, on both engines; the page snapshot shows the sidebar's links: Targets, Food Library, Settings, Account,
   Data, About). The branch runs at 1024 px or wider from any screen other than `/account` or an account flow page.
   No current test does that: `account-safety.spec.ts` runs at 390 and 320 px, and `account-flows.spec.ts` calls
   `openAccountFlow` only at 390 px (`:346-347`). At 1440 px it calls `openToday`, whose sidebar `Today` link does
   exist. So the note's reason for keeping the branch (`docs/notes/TEST-AS177.md:160-161`, "exercised at 1440x900
   by `e2e/account-flows.spec.ts`") is wrong. The same locator was in `a70514de` and the original helper; moving it
   to `e2e/support/` turned dead code into a trap for the next caller.
   Fix: `sidebar.getByRole('link', { name: 'Account', exact: true })`, or drop the branch. This can go into the
   follow-up; it does not need another round before batch 19.

#### Nit

1. **The note's line numbers are one off** (`docs/notes/TEST-AS177.md:74-75`). The new import line moved the spec
   down by one: "lines 388 and 471" are now 389 and 472, `:123-138` is now `:124-139`, and `:115-120` is now
   `:116-121`. The fix-round section keeps the base numbers `:273` and `:346` for the replaced lines; that is fine.

### `account-flows.spec.ts` `[AC-2] [AC-3]`: old and new, step by step

| Step | Old (`587fd104`) | New (`cd1d2ba1`) | Same screen and assertions? |
|---|---|---|---|
| After sign-up, 1440x900 | `page.goto('/today')` at `:273`; no assertion on the page | `openToday(page)` at `:274`: sidebar `Today` link, then asserts the `/^Today/` h1 | Yes; adds an h1 check |
| Wait for A's push | outbox poll `toBe(0)`, 60 s | unchanged (`:275-277`) | Yes |
| Device B context, merge, axe | unchanged | unchanged | Yes |
| A at 390x844 | `setViewportSize`, `page.goto('/account/sessions')`, h1 `Active Sessions` | `setViewportSize`, `openAccountFlow(page, 'sessions', 'Active Sessions')`: More, Account & Sync, then the "Active sessions & devices" link, then the same h1 check | Yes; same route and heading |
| Sessions list, axe, revoke dialog axe, revoke, B's 401 accounting | unchanged | unchanged (`:348-372`) | Yes |

Every assertion of the old test is still there; the new one adds the Today heading check. Coverage that is gone:

- The cold reload of `/today` no longer runs before the outbox poll, so the push now comes from the running engine,
  not from a boot. Nothing asserted the boot path here, and it is the path the test means to wait on.
- The direct load of the `/account/sessions` URL is no longer made anywhere in `e2e/` (grep finds no other
  `account/sessions` navigation). The flow pages share one route component (`AccountFlowPage.tsx`), and
  `e2e/ui-kit.spec.ts:238` still loads `/account/delete` directly, so deep links to that route are still covered.
  I count this as acceptable; it is not a finding.

**Is the evidence enough?** Yes, for a test-only change. The author could not make the old test fail under a 2 s
delay, and the reason given is right: `confirmRecoveryKitStep` waits for network idle, device B's flow outlasts the
delay, and nothing navigates page A after `:346`. The change is still worth having for the same reason as in
`account-safety.spec.ts`: it removes the exposure itself (full document unloads while lazy chunks load), and it
keeps every assertion. I re-measured the exposure with a throwaway copy of each version that logged page A's
document loads and its account and sync chunk requests after sign-up, on desktop-webkit:

| Version | Main-frame document loads after sign-up | Account and sync chunk requests after sign-up |
|---|---|---|
| Old (`587fd104`) | 2 | 11: `lifecycle`, `housekeeping`, `engine`, `transport`, `crypto.worker` twice each, `account` once |
| New (`cd1d2ba1`) | 0 | 0 |

My count (11) is higher than the author's 7 because my filter also counts `housekeeping` and `transport`. Both
counts show the same thing: the new test never reloads page A.

### Forced cut-off on desktop-webkit: still holds

Throwaway copies of `e2e/account-safety.spec.ts` from `587fd104` and `cd1d2ba1` (deleted) add
`page.route('**/assets/account-*.js', …)` right after `await signUp(page, info, 'rmv')` in the AC-4 test. The route
waits 2 s, then continues, and counts what it delays. Run with `-g "Q3-1s-6"`. The app code of both commits is
identical (the non-`e2e`/`docs` diff is empty), so one build serves both.

| Version | Start (UTC) | Load at start | Delayed loads | Result |
|---|---|---|---|---|
| `587fd104` | 07:59:07 | 26.50 | 2 × `account-EozJwCGJ.js` | **failed**: `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.` |
| `cd1d2ba1` | 07:59:26 | 26.23 | 0 | **passed** (17.0 s) |

### Single-spec runs on one build of `cd1d2ba1`

Command: `nice -n 10 timeout 900 dbus-run-session -- npx playwright test e2e/<spec> --project=<p> --workers=1
--reporter=line`, with `E2E_PORT=4945`, the config's `retries: 0`, one at a time, no `heavy.sh`, no repeat loops.

| Spec | Project | Start (UTC) | Load at start (1/5/15 min) | Result |
|---|---|---|---|---|
| `account-safety.spec.ts` | desktop-chromium | 08:10:30 | 39.73 / 41.40 / 37.08 | 4 passed (46.8 s) |
| `account-safety.spec.ts` | iphone-webkit | 08:11:18 | 40.01 / 41.17 / 37.20 | 4 passed (1.2 m) |
| `account-safety.spec.ts` | desktop-webkit | 08:12:31 | 48.48 / 43.19 / 38.19 | 4 passed (1.1 m) |
| `account-flows.spec.ts` | desktop-chromium | 08:13:36 | 44.81 / 43.44 / 38.63 | 7 passed (1.4 m) |
| `account-flows.spec.ts` | iphone-webkit | 08:15:00 | 42.44 / 42.95 / 38.87 | 7 passed (1.5 m) |
| `account-flows.spec.ts` | desktop-webkit | 08:16:34 | 34.22 / 39.79 / 38.13 | 7 passed (1.1 m) |

### Static checks and merge fit

| Check | Result |
|---|---|
| `npm run typecheck` | Pass, exit 0 |
| `LINT_BASE=587fd104 npm run lint:changed` | Pass: "linting 3 changed file(s) (since 587fd104)" |
| `npx prettier --check` on the 3 e2e files and `docs/notes/TEST-AS177.md` | Pass |
| `git merge-tree --write-tree cd1d2ba1 origin/Kav1n/fix-onboarding-footer` (`9fad3199`) | Clean, exit 0, tree `3c861e59` |
| `git merge-tree --write-tree cd1d2ba1 origin/Kav1n/segctrl-ro` (`d6af4722`) | Clean, exit 0, tree `46b2e9d9` |
| `origin/Kav1n/sync-import-fail` | Not on origin after `git fetch origin` |
| Other `origin/Kav1n/*` branches touching the 3 e2e files | None among the 40 most recent |

### Commands

| # | Command | Start (UTC) | Load at start | Result |
|---|---|---|---|---|
| 1 | `git fetch origin`; `git switch Kav1n/test-as177-review`; `git merge --no-edit origin/Kav1n/test-as177` | 07:57:06 | 14.94 | merge `97cffd9e` |
| 2 | `nice -n 10 npm run build` | 07:58:37 | 24.74 | exit 0 |
| 3 | cut-off probe, old, desktop-webkit, `-g "Q3-1s-6"` | 07:59:07 | 26.50 | 1 failed (K36 page error) |
| 4 | cut-off probe, new, desktop-webkit, same | 07:59:26 | 26.23 | 1 passed |
| 5 | `npx prettier --check` (4 files); `git merge-tree` (3 branches) | 07:59:47 | 26.44 | exit 0; clean |
| 6 | `npm run typecheck` | 07:59:57 | 27.22 | exit 0 |
| 7 | `LINT_BASE=587fd104 npm run lint:changed` | 08:00:22 | 28.58 | exit 0 |
| 8 | branch probe (390, 320, 1440 px), desktop-webkit | 08:00:29 | 29.45 | 390 and 320 passed; 1440 hung (new minor 1) |
| 9 | branch probe, desktop-chromium | 08:05:22 | 48.55 | same as row 8 |
| 10-15 | 6 single-spec runs (table above) | 08:10:30 | 39.73 | all passed |
| 16 | chunk-count probe, `account-flows` old, desktop-webkit | 08:17:50 | 19.02 | passed; 2 loads, 11 chunks |
| 17 | chunk-count probe, `account-flows` new, desktop-webkit | 08:18:48 | 13.33 | passed; 0 loads, 0 chunks |

All browser runs ran under `nice -n 10 timeout <s> dbus-run-session --` with `--workers=1` and `E2E_PORT=4945`.
The probe specs (`e2e/zz-rc-*.spec.ts`) were moved out of the worktree before the commit.

## Round 2 re-check

**Verdict: PASS WITH NITS** (0 blocking, 0 major, 0 minor, 1 nit).

- Re-checked `origin/Kav1n/test-as177` at `2ed8ae36` (round 2: `68c43575` code, `2ed8ae36` note) against
  `cd1d2ba1`, merged into this branch as `91df86a6`. Reviewer: claude-opus worker, 2026-12-10.
- Both findings of the fix-round re-check are fixed. The sidebar branch reaches `/account` from every screen I tried
  on both desktop engines, and a wrong name now fails in about 10 s with a clear locator error. The 10 s click
  timeouts leave a wide margin: the slowest of 116 timed clicks took 801 ms.
- All 6 single-spec runs pass, the static checks pass and all 4 merges are clean. The host load was 17 to 35 the
  whole time, so every browser result in this section is report only.
- One new nit: the heading branch of `openAccount` can return early on a stale heading. The code has not changed
  since round 1 and no current caller can hit it, so it does not block batch 19.

### Scope: pass

- `git diff --name-only cd1d2ba1..2ed8ae36` lists only `docs/notes/TEST-AS177.md` and
  `e2e/support/account-nav.ts` (+6/−6: 5 click timeouts plus the sidebar name).
- `git diff --stat 587fd104 2ed8ae36 -- . ':!e2e' ':!docs'` is empty: no app code and no `playwright.config.ts`. The
  console guard, `allowedConsoleErrors`, retries and worker caps are unchanged.
- The new code lines are at most 120 characters. In the note, no added line is over 120. The only longer line is the
  table row at `docs/notes/TEST-AS177.md:203` (140), the same command cell the last re-check already accepted.

### Fix-round re-check findings

| Finding | Status | Evidence |
|---|---|---|
| Minor 1: sidebar branch clicked a missing link | **Fixed** | `e2e/support/account-nav.ts:52` uses `{ name: 'Account', exact: true }`, which matches `apps/web/src/app/Shell.tsx:208`. Probe results below. |
| Nit 1: note line numbers one off | **Fixed as asked** | `docs/notes/TEST-AS177.md:74-75` now says lines 389 and 472, `:124-139` and `:116-121`. `:124-139` is `createAccountViaUi` and `:116-121` is the wait tail of `confirmRecoveryKitStep` at `2ed8ae36`. See the correction below. |

**Sidebar branch probe** (a throwaway spec, moved out of the worktree after the runs). It runs at 1440x900 on
desktop-chromium and desktop-webkit and calls the real `openAccount` in these cases:

- from a settled Today screen (the first, cold call);
- from settled Today, Food and Train screens;
- right after a sidebar click on Today, Food, Train or Progress, with no wait;
- from 2 flow pages (the back-link branch) and from `/account` itself (the heading branch);
- then `openToday`.

Every call reached `/account` with the Account & Sync h1. A timed copy of the helper (same logic, each click timed)
ran 3 more rounds of settled and no-wait calls on both engines, and every call took the sidebar branch and passed.

**Failure mode.** With the name set to the old `'Account & Sync'` in the timed copy, the call failed after 10 405 ms
on desktop-chromium and 10 286 ms on desktop-webkit, with `locator.click: Timeout 10000ms exceeded.` followed by
`waiting for getByRole('complementary', { name: 'Sidebar navigation' }).getByRole('link', { name: 'Account & Sync',
exact: true })`. Before round 2 the same call hung until the test timeout: 240 s in the last re-check's probe.

**Sidebar claim.** `docs/notes/TEST-AS177.md:160-162` now says `account-flows.spec.ts` uses `openToday`'s sidebar
branch at 1440x900 (true: `e2e/account-flows.spec.ts:274`), and that `openAccount`'s sidebar locator was fixed and
probed in round 2. Both are true. `Shell.tsx:208` in the round 2 section is correct.

**Correction to my fix-round re-check (not counted as a finding).** My nit said the account-flows lines after the
new import line all moved down by one. That holds for `:116-121` and `:124-139`, but not for 388 and 471. The fix
round also removed a line near `:346` (2 lines out, 1 line in), so below that point the file is back to the base
numbering. The original "388 and 471" were the first lines of the two link-click statements, and they still are.
The new "389 and 472" point at the second line (`.getByRole('main')`) of those same statements. That is close
enough not to need another round; changing them back to 388 and 471 is optional.

### Click timeouts: 10 s is safe, keep it

`playwright.config.ts:32` sets `expect: { timeout: 10_000 }` and no `actionTimeout`. So the 10 s clicks get the same
budget as every bare `expect` in these two specs (for example the h1 checks after the link clicks at
`e2e/account-flows.spec.ts:392`). They are still 3 to 6 times shorter than the test timeouts: 30 s on
desktop-chromium and 60 s on the WebKit projects.

What the timed copy measured, per click (from the call until Playwright reported the click done):

| Project and width | Click | n | Min | Max |
|---|---|---|---|---|
| desktop-chromium 1440 | sidebar `Account` | 14 | 47 ms | 234 ms (cold) |
| desktop-chromium 1440 | `Back to Account` | 3 | 42 ms | 62 ms |
| desktop-webkit 1440 | sidebar `Account` | 20 | 63 ms | 639 ms (cold) |
| desktop-webkit 1440 | `Back to Account` | 6 | 141 ms | 240 ms |
| desktop-webkit 390 | bottom nav `More` | 10 | 68 ms | 204 ms |
| desktop-webkit 390 | More page `Account & Sync` | 10 | 97 ms | 259 ms (cold) |
| desktop-webkit 390 | `Back to Account` | 3 | 94 ms | 116 ms |
| iphone-webkit 390 | bottom nav `More` | 22 | 89 ms | 801 ms (cold) |
| iphone-webkit 390 | More page `Account & Sync` | 22 | 166 ms | 607 ms (cold) |
| iphone-webkit 390 | `Back to Account` | 6 | 90 ms | 300 ms |

- **The second bottom-nav click** is the only one that waits for a fetch: `/more` is a lazy route
  (`apps/web/src/app/router.tsx:134`), so on the first visit the click waits for the `MoreHub` chunk and its render.
  The cold first visits took 438, 495 and 607 ms on iphone-webkit and 259 ms on desktop-webkit. Warm visits took
  166 to 344 ms.
- **The back-link click** never took more than 300 ms. When it runs, the link is already on screen, because the
  helper's own wait (`account-nav.ts:38-40`) has seen it.
- **Load.** These runs started at 1-minute loads of 19.4 to 30.3, which is above the 12 limit (report only). The
  slowest click, 801 ms at load 19.8, leaves more than 12 times the margin inside 10 s.
- **`openToday`**'s clicks were not timed on their own. A whole `openToday` call, including the h1 wait, took 140 to
  241 ms.
- **Recommendation:** keep 10 s. I see no flake risk that needs a longer value. If a more loaded host ever makes
  the cold `More -> Account & Sync` click slow, raise only that one click to 30 s to match the helper's other waits.

### Other branches and `openAccountFlow`: unchanged

- **Code:** the diff only adds `{ timeout: 10_000 }` to the back-link, `More`, More-page `Account & Sync` and
  `openToday` clicks. Locators, branch order and the 30 s waits are unchanged, and so is `openAccountFlow`
  (`account-nav.ts:58-71`).
- **Probe:** the heading branch (56 to 119 ms), the back-link branch and the bottom-nav branch (iphone-webkit, and
  desktop-webkit at 390) all reached `/account`.
- **Specs:** `openAccountFlow` passed in all 6 single-spec runs. `account-safety.spec.ts` calls it at 390 and 320 px
  on each project, and `account-flows.spec.ts:347` calls it at 390x844.

### New finding

#### Nit

1. **The heading branch can return on a stale heading** (`e2e/support/account-nav.ts:42`; `openToday` has the same
   pattern at `:80`). `if (await heading.isVisible()) return;` also passes while the app is leaving `/account` and
   the old h1 is still on screen. Evidence from the probe:
   - In a case that clicks a flow link on `/account` and calls `openAccount` at once, 1 of 3 calls returned at
     `/account/recover`, on both desktop-chromium and iphone-webkit. The other 2, and all 3 on desktop-webkit,
     returned at `/account`.
   - On iphone-webkit, one run clicked bottom-nav `Food` and waited for the URL to match `/food`, any h1 and network
     idle. The Account & Sync h1 was still visible after that, so the timed copy took the heading branch and the URL
     check failed. That case passed once the probe also waited for the Account h1 to go away.

   The line is the same at `cd1d2ba1`, and no current caller can hit it. Every call in `account-safety.spec.ts` and
   `account-flows.spec.ts` comes after a wait for a settled screen (a dialog closed, sign-up finished, or a new
   viewport on a settled page). Suggested follow-up, with no round needed: in the heading branch, also require the
   path to be `/account`, for example `await expect(page).toHaveURL(/\/account$/)` before the heading check, and do
   the same with `/today` in `openToday`.

### Single-spec runs on one build of `2ed8ae36`

Build: `nice -n 10 npm run build` at 09:39:25, load 29.35, exit 0. The build includes the app code, which is the same
at `2ed8ae36` and at this merge. Command for each run: `nice -n 10 timeout 900 dbus-run-session -- npx playwright
test e2e/<spec> --project=<p> --workers=1 --reporter=line`, with `E2E_PORT=4945` and the config's `retries: 0`, one
run at a time, no `heavy.sh` and no repeat loops.

| Spec | Project | Start (UTC) | Load at start (1/5/15 min) | Result |
|---|---|---|---|---|
| `account-safety.spec.ts` | desktop-chromium | 09:45:27 | 20.09 / 24.70 / 27.52 | 4 passed (37.6 s) |
| `account-safety.spec.ts` | iphone-webkit | 09:46:06 | 17.46 / 23.48 / 26.99 | 4 passed (54.2 s) |
| `account-safety.spec.ts` | desktop-webkit | 09:47:02 | 24.38 / 24.37 / 27.10 | 4 passed (53.3 s) |
| `account-flows.spec.ts` | desktop-chromium | 09:47:57 | 29.10 / 25.67 / 27.38 | 7 passed (1.0 m) |
| `account-flows.spec.ts` | iphone-webkit | 09:48:59 | 26.15 / 25.36 / 27.16 | 7 passed (1.4 m) |
| `account-flows.spec.ts` | desktop-webkit | 09:50:28 | 29.01 / 26.12 / 27.24 | 7 passed (1.4 m) |

All loads were above 12, so these results are report only. The round 2 note ran these specs on the 2 desktop
projects only; the iphone-webkit runs above fill that gap.

### Static checks and merge fit

| Check | Result |
|---|---|
| `npm run typecheck` | Pass, exit 0 |
| `LINT_BASE=587fd104 npm run lint:changed` | Pass: "linting 3 changed file(s) (since 587fd104)" |
| `npx prettier --check e2e/support/account-nav.ts` | Pass |
| `npx prettier --check docs/notes/TEST-AS177.md` | Pass (the repo's `.prettierignore` skips `docs/`) |
| `git merge-tree --write-tree 2ed8ae36 origin/Kav1n/segctrl-ro` (`a139e4fd`) | Clean, exit 0, tree `217c6a85` |
| `git merge-tree --write-tree 2ed8ae36 origin/Kav1n/sync-import-fail` (`df09b9cb`) | Clean, exit 0, tree `292cbb3e` |
| `git merge-tree --write-tree 2ed8ae36 origin/Kav1n/fix-onboarding-footer` (`82107e46`) | Clean, exit 0, tree `7ab5c127` |
| `git merge-tree --write-tree 2ed8ae36 origin/Kav1n/fix-search-stale` (`79b87f5e`) | Clean, exit 0, tree `ac7d662a` |

With prettier's ignore file turned off, the note fails its check at `cd1d2ba1` as well (table padding and list
indents), so the round 2 note did not cause this.

### Commands

| # | Command | Start (UTC) | Load at start | Result |
|---|---|---|---|---|
| 1 | `git fetch origin`; `git switch Kav1n/test-as177-review`; `git merge --no-edit origin/Kav1n/test-as177` | 09:39:09 | 25.01 | merge `91df86a6` |
| 2 | `nice -n 10 npm run build` | 09:39:25 | 29.35 | exit 0 |
| 3 | `git merge-tree` (4 branches); scope and line-length checks | 09:41 | about 30 | clean |
| 4 | probe, desktop-chromium (all cases) | 09:41:03 | 30.29 | real helper and wrong name pass; timed copy failed (probe bug, fixed) |
| 5 | probe, desktop-chromium, timed copy only | 09:42:21 | 25.58 | passed |
| 6 | probe, desktop-chromium, stale-heading case | 09:42:38 | 23.90 | passed; 1 of 3 returned at `/account/recover` |
| 7 | probe, desktop-webkit (all cases) | 09:42:43 | 22.87 | 4 passed |
| 8 | probe, iphone-webkit (all cases) | 09:43:20 | 19.79 | real helper passed; timed copy hit the stale heading (nit 1) |
| 9 | probe, iphone-webkit, timed copy at default width and 390 | 09:44:23 | 19.44 | 2 passed |
| 10 | probe, desktop-webkit, timed copy at 1440 and 390 | 09:44:53 | 21.45 | 2 passed |
| 11-16 | 6 single-spec runs (table above) | 09:45:27 | 20.09 | all passed |
| 17 | `npm run typecheck` | 09:52:04 | 34.81 | exit 0 |
| 18 | `LINT_BASE=587fd104 npm run lint:changed` | 09:52:43 | 31.11 | exit 0 |
| 19 | `npx prettier --check` (2 files) | 09:52:51 | about 31 | pass |

Every browser run used `nice -n 10 timeout 900 dbus-run-session --`, `--workers=1` and `E2E_PORT=4945`.
The probe spec (`e2e/zz-r2-probe.spec.ts`) was moved out of the worktree before typecheck, lint and the commit.
