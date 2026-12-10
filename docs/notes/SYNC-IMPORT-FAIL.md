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

- **Generate 6-word passphrase gives no message when the chunk fails.** The button shows its busy state and comes
  back, and the rejection is handled, but no text says why. A message needs new copy, so I stopped there. Suggested
  copy for the owner to approve: "Couldn't generate a passphrase. Check your connection and try again."
- **Sync now on Account & Sync and in the sign-out dialog** (`AccountPage.handleSyncNow`, `ManageFlows` `void
  syncNow()`) still leave an unhandled rejection if `lifecycle.ts` cannot load. It is practically unreachable: signed
  in, the module is already loaded, so `import()` does not fetch it. A visible message would need copy. I left them
  unchanged (outside "only where needed").
- WebKit's behaviour for a real network failure (not an Inspector block) is not verified; see the caveat above.
