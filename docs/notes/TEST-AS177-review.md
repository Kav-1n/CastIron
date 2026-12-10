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
