# SYNC-IMPORT-FAIL: account and lifecycle chunk load failures

Branch `Kav1n/sync-import-fail` from `refs/coord/batch18` (587fd104). Source: `docs/notes/TEST-AS177-review.md` §5.

## Outcome

Done. When the lazy `account-*.js` chunk fails to load, every account operation in `@/sync` now resolves as an
`AccountFailure` (`offline` when the browser is offline, else `server`) instead of rejecting. The existing caller
code shows the existing message at once and gives the button back. Before, Sign in and Create account went idle with
nothing said and an uncaught rejection; the sessions list stayed on "Loading active sessions…". Each load failure is
logged (`account.loadFailed` / `lifecycle.loadFailed`, error name only). No failed import is kept, so the next tap
imports again. Retrying worked in Chromium and WebKit; the E2E spec signs in on the same page.

No copy, step order or tap count changed. All wording on screen already existed (`accountFailureCopy`).

## Files changed

- `apps/web/src/sync/index.ts`:
  - `account()` / `lifecycle()` still call `import()` on every call and keep no promise; they now log a failure and
    rethrow it.
  - The 13 `AccountResult` wrappers go through `withAccount`, which turns a load failure into a result.
  - `checkPassphrase` resolves `{ ok: true }` (no hint) on a load failure.
  - `generatePassphrase`, `benchmarkKdf`, `syncNow` and `stopSync` still reject (now logged).
- `apps/web/src/features/account/flows/PassphraseField.tsx`: `handleGenerate` catches a rejected Generate; the button
  comes back and the rejection is handled. No message (see Open issues).
- `apps/web/src/sync/index.test.ts`: 5 new Vitest tests (`vi.doMock` makes the import throw in a fresh `index.ts`).
- `e2e/sync-import-fail.spec.ts`: new spec, 1 test.
- `docs/notes/SYNC-IMPORT-FAIL.md`: this note.

## Probe (base build of 587fd104; `account-*.js` aborted with `internetdisconnected`, service worker blocked)

| Screen         | Engine           | What the user saw                               | Console                       |
| -------------- | ---------------- | ----------------------------------------------- | ----------------------------- |
| Sign in        | desktop-chromium | Button idle at once, no message, form kept      | pageerror: Failed to fetch    |
| Sign in        | both WebKit      | The same                                        | pageerror: Importing a module |
| Create account | all three        | The same; the live passphrase check also failed | One pageerror per attempt     |

Retry, per engine (the probe counted the requests for the chunk and then let it through on the same page):

| Engine           | Second `import()` after a failed one    | Second tap on Sign in                             |
| ---------------- | --------------------------------------- | ------------------------------------------------- |
| desktop-chromium | Fetches the chunk again (1 new request) | Runs: "Username or passphrase wasn't recognised." |
| iphone-webkit    | Fetches the chunk again (1 new request) | Runs: the same                                    |
| desktop-webkit   | Fetches the chunk again (1 new request) | Runs: the same                                    |

Caveat: Playwright aborts a WebKit request through Web Inspector ("Web Inspector blocked … from loading"). A real
network failure in Safari may still be kept in the module map (whatwg/html#6768, WebKit bug 319492; noted in
`e2e/chunk-recover.spec.ts`). That is not verified here. If Safari keeps it, the user still sees the server message on
every tap (no silent failure), and a reload retries.

## Fail before, pass after (`e2e/sync-import-fail.spec.ts`)

Each run: `nice -n 10 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1 --retries=0`. All loads
were above 12, so these runs are report only.

| Build          | Project          | Start (UTC) | Load  | Result                                                |
| -------------- | ---------------- | ----------- | ----- | ----------------------------------------------------- |
| 587fd104       | desktop-chromium | 07:58:13    | 26.78 | Failed: no server message; pageerror Failed to fetch  |
| 587fd104       | iphone-webkit    | 07:58:34    | 24.74 | Failed: the same; pageerror Importing a module script |
| 587fd104       | desktop-webkit   | 07:58:59    | 25.76 | Failed: the same                                      |
| tip (0ae1374a) | desktop-chromium | 07:57:19    | 13.84 | 1 passed (11.0 s)                                     |
| tip (0ae1374a) | iphone-webkit    | 07:57:31    | 18.92 | 1 passed (14.5 s)                                     |
| tip (0ae1374a) | desktop-webkit   | 07:57:47    | 19.88 | 1 passed (14.1 s)                                     |

The tip runs used the build of the fix (the spec was committed unchanged except for prettier).

The Vitest tests fail on the base `index.ts` (5 failed, 2 passed) and pass on the fix (7 passed).

## Sheet

`.shots/SYNC-IMPORT-sheet/` (`index.html`, `sheet.png`, `img/`; not committed). It shows Sign in after the failed
load, before and after, at 390×844 light and dark (iphone-webkit) and 1440×900 light (desktop-chromium). It also
shows Create account (390 full page and 1440 light), the other screen whose failure state changed visibly. I looked
at every image; the captions match them.

## Commands (load is the 1-minute average at start)

| Command                                                               | Load  | Result                               |
| --------------------------------------------------------------------- | ----- | ------------------------------------ |
| `npm run build` (base worktree `/tmp/sif-base`)                       | 46.98 | OK                                   |
| `npm run build` (tip)                                                 | 17.98 | OK                                   |
| `npm run typecheck`                                                   | 26.70 | OK                                   |
| `LINT_BASE=587fd104 npm run lint:changed`                             | 18.92 | OK after one fix (no-misused-spread) |
| `npx prettier --check` on the 4 changed files                         | 18.92 | OK after `--write` on the spec       |
| `npx vitest run apps/web/src/sync apps/web/src/features/account`      | 26.50 | 24 files, 351 tests passed           |
| `  apps/web/src/features/settings/diagnostics --maxWorkers=2`         |       |                                      |
| `npm run check:bundle`                                                | ~19   | PASS, 15.78 KB headroom              |
| E2E: see the table above and the account specs below                  |       |                                      |
| `git merge-tree --write-tree HEAD origin/Kav1n/test-as177` (cd1d2ba1) | —     | Clean                                |
| `git merge-tree --write-tree HEAD origin/Kav1n/fix-onboarding-footer` | —     | Clean (9fad3199)                     |
| `git merge-tree --write-tree HEAD origin/Kav1n/segctrl-ro` (d6af4722) | —     | Clean                                |

Initial route weight: unchanged. The wrappers are in the lazy `sync-*.js` chunk (1.10 kB → 1.36 kB raw), which the
initial route does not load. Every initial-route chunk of the tip has the same raw byte size as on the base; only the
chunk hashes in their import lists differ. The wrappers import `log` from `shell-shared`, which is already in the
initial route.

## Account specs (`e2e/account-flows.spec.ts`, `e2e/account-safety.spec.ts`)

Same command as above. All loads were above 12, so these runs are report only.

| Build    | Spec           | Project          | Start (UTC) | Load  | Result                                    |
| -------- | -------------- | ---------------- | ----------- | ----- | ----------------------------------------- |
| tip      | account-flows  | desktop-chromium | 07:59:27    | 26.23 | 7 passed                                  |
| tip      | account-flows  | iphone-webkit    | 08:00:30    | 29.45 | 7 passed                                  |
| tip      | account-flows  | desktop-webkit   | 08:02:12    | 43.30 | 7 passed                                  |
| tip      | account-safety | desktop-chromium | 08:03:34    | 37.40 | 4 passed                                  |
| tip      | account-safety | desktop-webkit   | 08:05:37    | 49.12 | 4 passed                                  |
| tip      | account-safety | iphone-webkit    | 08:04:27    | 40.68 | 1 failed: Q3-1s-6 (worker access control) |
| tip      | account-safety | iphone-webkit    | 08:06:59    | 47.63 | 1 failed: Q3-1s-6 (axe contrast, hover)   |
| 587fd104 | account-safety | iphone-webkit    | 08:08:14    | 46.27 | 4 passed                                  |
| tip      | Q3-1s-6 only   | iphone-webkit    | 08:09:32    | 40.88 | 1 passed                                  |
| 587fd104 | Q3-1s-6 only   | iphone-webkit    | 08:09:53    | 41.63 | 1 passed                                  |
| tip      | Q3-1s-6 only   | iphone-webkit    | 08:10:12    | 39.39 | 1 passed                                  |
| 587fd104 | Q3-1s-6 only   | iphone-webkit    | 08:10:32    | 39.73 | 1 passed                                  |
| tip      | account-safety | iphone-webkit    | 08:11:10    | 41.58 | 4 passed                                  |
| 587fd104 | account-safety | iphone-webkit    | 08:12:19    | 47.81 | 4 passed                                  |

The two iphone-webkit failures of Q3-1s-6 on the tip had different causes, and neither is in code this task changed.
The first was a teardown pageerror, "Cannot load …/assets/crypto.worker-….js due to access control checks". That is
the K42 family, already recorded in `docs/notes/Q3F-1s-review.md`. The second was axe color-contrast (2.97) on the
"Sync now" button while it was hovered (`data-hovered`), caught mid-transition. The test passed alone twice on each
build, and the full spec then passed on both. I read them as load flakes (load 40–48); they are listed for the
owner, not fixed here.

## Decisions and why

- **The fix is in one place.** The wrappers turn a load failure into the `AccountResult` every caller already
  renders, so AuthFlows, ManageFlows and AccountPage needed no change. Only the import is caught; an error the
  operation itself throws still rejects, as before.
- **`server`, or `offline` when `navigator.onLine` is false.** These are existing codes with existing copy. "The sync
  server had a problem. Your data is safe on this device; try again later." is the closest existing wording for "the
  app could not reach what it needed". A load failure while online is most often a dropped connection or a chunk
  gone after a deploy.
- **No promise cache.** The base wrappers did not cache either; the new code keeps it that way on purpose, and a
  test proves the second call imports again.
- **`checkPassphrase` shows no hint.** The other choice was `unavailable` ("Couldn't load the passphrase safety list
  offline. Reload data bundles in Diagnostics and try again."). That would send the user to the wrong place, because
  data bundles are not app code. The same rules run again inside every operation that takes a new passphrase, and
  those cannot run without the chunk either, so a weak passphrase cannot get through.
- **`generatePassphrase` and `benchmarkKdf` still reject.** They return a string and a number, so there is no failure
  value to return. Diagnostics already catches `benchmarkKdf` and shows its own message.
- **`syncNow` and `stopSync` still reject.** I first planned to make them resolve. That would have turned Diagnostics'
  existing "Couldn't run sync right now." into "Sync requested." So they now log the failure and keep rejecting.
  Signed in, the boot step has already loaded `lifecycle.ts`, so a later `import()` does not fetch it again.

## Open issues

- **Fixed in the fix round (below).** **Generate 6-word passphrase gives no message when the chunk fails.** The button
  shows its busy state and comes back, and the rejection is handled, but no text says why. A message needs new copy, so
  I stopped there. Suggested copy for the owner to approve: "Couldn't generate a passphrase. Check your connection and
  try again."
- **Fixed in the fix round (below).** **Sync now on Account & Sync and in the sign-out dialog**
  (`AccountPage.handleSyncNow`, `ManageFlows` `void syncNow()`) still leave an unhandled rejection if `lifecycle.ts`
  cannot load. It is practically unreachable: signed in, the module is already loaded, so `import()` does not fetch it.
  A visible message would need copy. I left them unchanged (outside "only where needed").
- WebKit's behaviour for a real network failure (not an Inspector block) is not verified; see the caveat above.

## Fix round

Source: the Neon review, `docs/notes/SYNC-IMPORT-FAIL-review.md` on `origin/Kav1n/sync-import-fail-review` (05de482b),
PASS WITH NITS. Commits: cc4bcaa1 `fix(sync)`, b6a26dff and c97ee435 `test(sync)`, and this note (`docs(notes)`). No
copy other than the approved Generate message, no step order and no tap count changed.

### Findings and fixes

- **Minor 1: a rejected Sync now was unhandled.** `AccountPage.handleSyncNow` now has a `catch` and calls
  `setSummaryTick` only after a success. The "Sign out & remove data" dialog in `ManageFlows` now calls
  `syncNow().catch(() => undefined)`. `syncNow` itself still rejects, so Diagnostics keeps "Couldn't run sync right
  now." The failure is already logged inside `@/sync` (`lifecycle.loadFailed`), so the callers log nothing more.
  - What the user sees on Account & Sync: the button shows "Syncing…", then "Sync now" again, enabled. The status
    line and badge do not change and no new summary is fetched.
  - What the user sees in the "Sign out & remove data" dialog: the button stays "Sync now" and enabled, and the
    unsynced count does not change. Its label follows the sync status, which a load failure never changes, so the tap
    shows no busy state; adding one would be a design change.
  - Both: no unhandled rejection. No new copy (none was asked for).
  - Tests: one in `AccountPage.states.test.tsx`, one in `ManageFlows.test.tsx`. Each listens for unhandled
    rejections on `process` and `window`, waits a macrotask, and expects none.
- **Nit 1:** `index.test.ts` has a new test: an operation that throws, and one that rejects, after a successful
  import pass the same error on unchanged, and nothing is logged.
- **Nit 2:** `checkAccountPassphrase` is in the "forwards every account operation" test (expects `notSignedIn`). The
  fake account's spies are now typed from `Operation`, which also brought in `deleteAccount`.

**Why the Sync now tests mock `@/sync` with a plain function.** `@vitest/spy` calls `.then(onFulfilled, onRejected)`
on every promise a spy returns, so a rejection from `vi.fn().mockRejectedValue()` is always handled and the old code
passed. The tests use a module-level `vi.hoisted` override inside `vi.mock('@/sync', …)` that returns a bare
rejected promise. Spying on `@/sync/lifecycle` is not an option: features may not import `@/sync` internals (ESLint).

### Generate passphrase message

- Copy: "Couldn't generate a passphrase. Check your connection and try again." (the owner's exact text, a non-exported
  constant in `PassphraseField.tsx`).
- Where: the TextField `FieldError` slot under the field, so it gets the red border, the icon and `aria-invalid`, and
  is part of the field's `aria-describedby`. It wins over the live strength error and the form's error while shown.
- Announced once through the existing shared polite live region (`announcePolite` from `@/ui/Toast`, mounted once in
  the Shell). If the next try fails too, the region is cleared at the start of the try so the same text is read again.
- Cleared by the next successful Generate (the field fills) or as soon as the user types. A retry that is still
  working keeps it shown until it succeeds.
- What VoiceOver reads: after the tap, the polite region reads the message once. On the field, it reads the label,
  "invalid data", the message, then the hint. Not checked with VoiceOver on a real iPhone.
- Focus: the Generate button is disabled while it works, so Chromium and WebKit move focus to the page body. That was
  so before this task (jsdom keeps focus, which is why it hid there). I did not change it; see Open issues. The
  message does not depend on focus, because it is announced through the live region.
- `generatePassphrase` keeps rejecting: it returns a string, so there is no failure value it could return.
  `PassphraseField` turns the rejection into the message, which keeps `@/sync` free of UI copy.
- Bundle: the copy is in the lazy `AccountFlowPage-*.js` chunk; `check:bundle` headroom is unchanged (15.78 KB).

### Fail before, pass after

- Vitest against the old components: the 2 Sync now tests fail (an unhandled rejection was recorded) and the 3
  `PassphraseField.test.tsx` tests fail. On the fix all pass.
- E2E `e2e/sync-import-fail.spec.ts` now has 2 tests. On the 587fd104 build both fail on all 3 projects (no message,
  plus the `pageerror` for `account-*.js`). The Generate test fails at the message, before the line removed later.
- The first fix runs failed only at `toBeFocused()` on Generate, on all 3 projects (the focus drop above). I removed
  that assertion in c97ee435 (also `toHaveFocus()` in the Vitest file); the next runs passed.

### Sheet

`.shots/SYNC-IMPORT-sheet/` (not committed) has three more pairs: Generate 6-word passphrase after the account code
failed to load, at 390×844 light and dark (iphone-webkit) and 1440×900 light (desktop-chromium). Before (587fd104)
shows nothing; after shows the message under the field. I looked at all six images; the captions match them.

### Checks (load is the 1-minute average at start; every run was above 12, so all are report only)

| Check                                                     | Start    | Load  | Result                  |
| --------------------------------------------------------- | -------- | ----- | ----------------------- |
| `npm run typecheck`                                       | —        | 18.90 | OK                      |
| `LINT_BASE=587fd104 npm run lint:changed`                 | —        | ~19.6 | OK, 9 files             |
| `npx prettier --check` on the changed files               | —        | —     | OK                      |
| Vitest `sync`, `features/account`, `settings/diagnostics` | 08:40:52 | 14.21 | 25 files, 357 passed    |
| Vitest `PassphraseField.test.tsx` after c97ee435          | 08:46:57 | —     | 3 passed                |
| `npm run build` (fix)                                     | 08:40:48 | 14.06 | OK                      |
| `npm run build` (base 587fd104, `/tmp/sif-base`)          | 08:41:48 | 17.00 | OK                      |
| `npm run check:bundle`                                    | —        | —     | PASS, 15.78 KB headroom |
| sync-import-fail, fix, desktop-chromium                   | 08:47:06 | 18.46 | 2 passed                |
| sync-import-fail, fix, iphone-webkit                      | 08:47:17 | 17.25 | 2 passed                |
| sync-import-fail, fix, desktop-webkit                     | 08:47:27 | 15.34 | 2 passed                |
| sync-import-fail, base, desktop-chromium                  | 08:43:11 | 18.34 | 2 failed, as expected   |
| sync-import-fail, base, iphone-webkit                     | 08:43:44 | 16.05 | 2 failed, as expected   |
| sync-import-fail, base, desktop-webkit                    | 08:44:15 | 17.08 | 2 failed, as expected   |
| account-flows, account-safety (3 projects each)           | —        | —     | Not run: paused         |

merge-tree (after `git fetch`), all clean: `origin/Kav1n/test-as177` (cd1d2ba1), `fix-onboarding-footer` (9fad3199),
`segctrl-ro` (d6af4722) and `fix-askai-shift` (803d3e99).

### Not run because of the batch 18 pause (08:48 UTC)

The coordinator paused builds and browser runs for batch 18's performance gate. I stopped my base rerun of the spec
(only my own processes). Not run: `e2e/account-flows.spec.ts` and `e2e/account-safety.spec.ts` on desktop-chromium,
iphone-webkit and desktop-webkit on this fix, and the `sheet.png` render of the updated sheet (`index.html` and `img/`
are updated). The base rerun is not needed: the change after the base runs only removed a check after the failing line.

### Open issues (fix round)

- **Focus leaves Generate while it works** (existing): `isDisabled` drops focus to the body in every engine, so a
  keyboard or VoiceOver user starts again from the top of the page. Suggest `isPending` or keeping the button focusable
  while busy; that is a separate change.
- **Sync now in the "Sign out & remove data" dialog gives no busy feedback** and no message when the load fails. It
  would need a design decision and copy.
- WebKit's behaviour for a real network failure (not an Inspector block) is still unverified, as in the first round.
- VoiceOver output is read from the code and the accessibility tree, not checked on a device.

## Nits round

Source: "Fix round re-check" in `docs/notes/SYNC-IMPORT-FAIL-review.md` on `origin/Kav1n/sync-import-fail-review`
(4f2a2aba). It passed 3a14d96d with two nits, and both are closed here. Worktree: `ch1-review`, port 4945. No copy,
layout or style changed, and Kavin's sheet is unaffected.

### Changes

- **Nit 1** (`PassphraseField.tsx`, the field's `onChange`): typing cleared `generateError` but left the message in
  the shared polite live region. After the sequence fail, type, clear the field, fail again, the region text never
  changed, so the second failure was not announced. Now `if (generateError !== null) announcePolite('');` empties the
  region when typing removes the message. Commit 68228c46 `fix(account)`.
- New Vitest test in `PassphraseField.test.tsx`: "announces a failure again after the user typed and cleared the field
  in between". It runs that exact sequence and records the region's text changes. Typing must empty the region, and
  the second failure must produce `['', MESSAGE]`.
- **Nit 2**: the 132-character prose line in the "Fix round" section is rewrapped. No prose line in this note is
  longer than 120 characters (checked with Python; table rows excluded).

### Fail before, pass after

| Run (UTC, load) | `PassphraseField.tsx` | Result |
|---|---|---|
| 09:33:44, 37.7 | 3a14d96d (fix reverted, new test kept) | 1 failed, 3 passed: `expected [] to deeply equal [ '' ]` (typing left the region unchanged) |
| 09:33:48, 36.5 | with the fix | 4 passed |

### Checks (load is the 1-minute average at start; every run was above 12, so all are report only)

| Time (UTC) | Load | Command | Result |
|---|---|---|---|
| 09:34 | — | `npx prettier --check` on the changed files | pass |
| 09:34:11 | 33.6 | `npm run typecheck` | pass |
| 09:34:56 | 31.8 | `LINT_BASE=587fd104 npm run lint:changed` | pass (9 files) |
| 09:35:18 | 29.2 | `nice -n 10 npx vitest run apps/web/src/features/account --maxWorkers=2` | 6 files, 43/43 pass |
| 09:35:43 | 29.4 | `npm run build` | pass |
| 09:35:47 | 29.3 | `npx playwright test e2e/sync-import-fail.spec.ts --project=desktop-chromium --workers=1` | 2 passed |
| 09:36:02 | 29.5 | `npx playwright test e2e/sync-import-fail.spec.ts --project=iphone-webkit --workers=1` | 2 passed |

Both Playwright runs used `nice -n 10 dbus-run-session --` against the production build.
