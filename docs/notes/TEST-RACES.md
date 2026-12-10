# TEST-RACES: Q3-1-7 and K101 E2E races (batch 18, claude-opus)

## Outcome

- Both races are fixed in the tests, with no app code changes. Each fix was proved by a forced run that fails with
  the 892636f test and passes with the new one.
- **Q3-1-7** (`e2e/shell.spec.ts`): the test now waits until no LoadingSkeleton is left inside `main` before it
  scrolls and measures. Every assertion, threshold, viewport and zoom step is unchanged.
- **K101** (`e2e/account-flows.spec.ts`):
  - the revoked-device allowance now also covers the 401 on GET `/api/account`, only among device B's errors logged
    after the revoke click;
  - the spec now forces that order on every run: B's summary requests are held until the revoke has committed.
- **Item 3** (`e2e/account-safety.spec.ts:177`, desktop-webkit): a `networkidle` wait was added before the test's
  `page.goto('/account')`, as `openFlow` in the same file already does. The wait is harmless, but it does not fix
  the desktop-webkit flake, which stays open (`docs/notes/TEST-RACES-review.md` Finding 1, on
  `Kav1n/test-races-review`; see Item 3 below).
- Branch `Kav1n/test-races` from 892636f. The base later moved to be343c4, a docs-only change to
  `docs/STATUS.md` and `docs/TASKS.md`; app code, tests and scripts are identical, so 892636f is used as LINT_BASE
  and as "before".

## Q3-1-7: cause and evidence

- **Cause:** Today's "Open Progress" link renders before the Weight trend and Progress card bodies.
  - The old test waited only for that link, then scrolled twice and measured.
  - Under load, the two cards' LoadingSkeleton blocks (`role="status"`, no text; `apps/web/src/ui/Feedback.tsx:50-77`)
    were still on screen during the scrolls.
  - The skeletons are shorter than the loaded content, so the page grew after the scroll and its end ended up under
    the workout bar.
- **Inventory** (throwaway spec, desktop-chromium, CPU throttled 4x through CDP, load 22): status nodes in `main`
  were sampled every 150 ms after "Open Progress" was visible.
  - At t+216 ms there were 3 skeletons: "Loading today's nutrition" (192 px), "Loading your weight trend" (48 px) and
    "Loading your progress" (192 px). The page height was 1,770 px.
  - At t+550 ms only Weight trend and Progress were still loading (height 1,751 px).
  - From t+941 ms to t+8,163 ms there were no skeletons and the height stayed at 1,763 px across 28 samples.
  - So the end of the page moves about 12 px when the last skeletons are replaced, which matches the CI gap
    (722.23 against 718).
  - The only other `role="status"` node in `main` is the targets notice ("Finish setting up targets..."), which has
    text. The new locator `main [role="status"]` filtered to nodes without text leaves it out.
- **No app bug:** once the skeletons were gone, the card heights and the page height did not change again (the
  constant 1,763 px above). Nothing was found that changes height after loading.
- **Fix** (`e2e/shell.spec.ts`, Q3-1-7 test):
  - `skeletons = page.locator('main [role="status"]').filter({ hasNotText: /\S/ })`;
  - `await expect(skeletons).toHaveCount(0, { timeout: 15_000 })` after the existing `route.last` wait and before
    the scrolls, for both Today and More at both zooms;
  - the 15 s wait matches the existing `route.last` wait; no timeout was raised.

## K101: cause and evidence

- **Cause:** after Device A revokes Device B, B stays on Account & Sync until `contextB.close()`.
  - `AccountPage.tsx:159-183` calls `fetchAccountSummary` (GET `/api/account`, `transport.ts:288`, the only caller)
    again whenever `syncStatus.lastSyncAt` changes.
  - A B sync that finishes just before the revoke therefore sends a summary request that can reach the server after
    the revoke and get 401.
  - Chromium logs that as `Failed to load resource: ... 401 (Unauthorized) (http://localhost:NNNN/api/account:0)`.
  - The K88 allowance covered only `/api/sync/`.
  - This is expected app behaviour: every request from a revoked device gets 401.
- **Fix** (`e2e/account-flows.spec.ts`):
  - `REVOKED_401_ALLOWANCE` gains `^console.error: Failed to load resource: ... 401 (Unauthorized) (http(s)://host`
    `/api/account:<line>)$`. It is anchored at both ends, so it matches only the bare `/api/account` URL;
  - a node check of the pattern: it matches `/api/account:0`, and does not match `/api/accounts:0`,
    `/api/account/sessions:0` or a 500 on `/api/account`;
  - the shared start of the line is built once (`REVOKED_401_PREFIX`) so the new line stays within 120 characters;
  - as before, the allowance applies only to `watchB.errors.slice(revokeIndex)`. Errors before the revoke still get
    no allowance, and `e2e/support/test.ts` is unchanged.
- **Forced order kept in the spec** (stable in every run below):
  - B's context routes `/api/account`: GET requests wait on a promise that is released only after A's list no longer
    shows "Pocket iPhone", that is after the revoke has committed;
  - the test then polls until every summary request B has sent has finished or failed (`requestfinished` and
    `requestfailed`), so its 401 is logged before `contextB.close()`;
  - `route.continue()` failures are caught, because the app aborts a superseded summary request (its effect cleanup);
  - the `finally` also releases the hold, so a failure earlier in the test cannot hang it.

## Item 3: account-safety Q3-1s-6 on desktop-webkit

- **Status: still open.** The change below does not fix the flake.
- **First guess at the cause** (by reading; not reproduced; the review evidence below does not confirm it): `signUp`
  ends right after account creation, when the sync engine starts its crypto worker. The test then installs a route
  and calls `page.goto('/account')` at once.
  - WebKit reports a worker script load cut off by navigation as
    `Cannot load .../crypto.worker-*.js due to access control checks` (K42 family).
  - `openFlow` in the same file already waits for `networkidle` before navigating, for the same reason (Q3F-1s fix
    round). This `goto` had been missed.
- **Change made:** `await page.waitForLoadState('networkidle')` before that `goto`, with a comment. No error is
  allowed. It is harmless and stays, but it does not wait for anything here (Probe B3 below).
- **Review evidence** (`docs/notes/TEST-RACES-review.md` Finding 1, on `Kav1n/test-races-review`, commit 08473e37):
  - Probe B3: right after `signUp`, Playwright's document-level `networkidle` state is already reached (SPA
    transitions do not reset it). With an injected 2 s request still in flight, the wait at
    `e2e/account-safety.spec.ts:197` returned in 1 ms.
  - `e2e/account-safety.spec.ts:177 --project=desktop-webkit --repeat-each=6` (load 47.70 to 43.56) failed 1 of 6
    with `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.`: a dynamic
    `import()` cancelled mid-flight by the full `page.goto` (K42 family), not the crypto.worker access-control
    message named above.
- My own runs passed once on iphone-webkit and once on desktop-webkit (below), and 12 of 12 on desktop-chromium in
  the repeat run. That was too few desktop-webkit runs to show the flake.

## Forced checks

- **Q3-1-7** (throwaway `e2e/zz-q317-forced.spec.ts`, deleted): the 892636f test and the new test side by side.
  - Both had Chromium CPU throttled 4x through CDP and a 1.5 s pause between the scrolls and the measurement (a
    loaded runner).
  - First try, without the pause, at load 29: both passed. The race did not trigger.
  - With the pause, desktop-chromium, 22:07:30–22:08:26, load 27.41 → 42.16:
    - **OLD failed** with `Today @ 100%: last content block bottom (722.234375) at or above the workout bar top (718)`,
      the exact CI message;
    - **NEW passed**.
- **K101** (throwaway `e2e/zz-k101.spec.ts`, deleted): the new spec with the forced order, but checked against K88's
  allowance only (as at 892636f).
  - desktop-chromium, 22:07:29–22:09:10, load 27.41 → 38.47: **[AC-2] [AC-3] failed**;
  - B's only error after the revoke was
    `console.error: Failed to load resource: the server responded with a status of 401 (Unauthorized)`
    `(http://localhost:4959/api/account:0)`.
- **The same forced order with the new allowance** (`e2e/account-flows.spec.ts`, the `-g AC-2` regex also matched the
  describe title, so all 6 tests ran):
  - desktop-chromium, 22:09:11–22:10:33, load 38.47 → 33.31;
  - 6 passed.

## Runs

- Build: `npm run build` (nice), rc 0 at 22:03:58, load 22.38.
- Every Playwright run used `dbus-run-session`, its own `--output`, `--reporter=list` and `timeout 1800`.
- **WebKit, single spec, `--workers=1`, nice, port 4961, all passed (1 of 1 each):**
  - iphone-webkit: Q3-1-7 22:10:58 (load 29.86 → 31.77), [AC-2] [AC-3] 22:11:19 (31.77 → 34.74), Q3-1s-6 22:11:52
    (36.04 → 37.90);
  - desktop-webkit: Q3-1-7 22:12:18 (37.90 → 37.69), [AC-2] [AC-3] 22:12:35 (37.69 → 38.71), Q3-1s-6 22:13:07
    (36.89 → 33.63).
- **desktop-chromium `--repeat-each=12`, 2 workers, through `scripts/heavy.sh`** (all 3 specs in one run, `-g` on
  the 3 test IDs):
  - 22:18:38–22:21:31, load 36.33 → 24.93 (the server was also running another project's CI);
  - rc 0, 36 passed, 0 failed, 0 flaky: Q3-1-7 12/12, [AC-2] [AC-3] 12/12, Q3-1s-6 12/12.

## Static checks

- `npm run typecheck`: rc 0 (load 29).
- `LINT_BASE=892636f npm run lint:changed`: rc 0, 3 files.
- `npx prettier --check e2e/shell.spec.ts e2e/account-flows.spec.ts e2e/account-safety.spec.ts`: rc 0.
- Added lines over 120 characters (`git diff -U0 | grep '^+' | grep -v '^+++' | awk 'length>121'`): 0 (load 38).

## Files changed

- `e2e/shell.spec.ts`: Q3-1-7 waits for the skeletons.
- `e2e/account-flows.spec.ts`: K101 allowance and forced order.
- `e2e/account-safety.spec.ts`: item 3 `networkidle` wait before the goto (harmless; the flake is still open).
- `docs/notes/TEST-RACES.md`: this note.

## Open issues

- KNOWN_ISSUES (coordinator): K101 can be closed as a test race. Q3-1-7 can be recorded as a test race, not an app
  bug.
- The desktop-webkit flake on `e2e/account-safety.spec.ts:177` (Q3-1s-6) is still open. The review saw it fail
  1 of 6 with `TypeError: Importing a module script failed.`: a lazy chunk's dynamic `import()` cut off by the full
  `page.goto('/account')` (K42 family). Batch 19 follow-up: no full `page.goto` while lazy chunks load, or
  navigate in-app instead (`docs/notes/TEST-RACES-review.md` Finding 1).
- The same skeleton race may exist in other layout tests that measure Today right after "Open Progress". None were
  reported, and none were changed (out of scope).
