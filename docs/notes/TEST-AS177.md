# TEST-AS177 — Deterministic fix for the `account-safety.spec.ts` WebKit flake

## Outcome

Fixed the intermittent `desktop-webkit` console-guard flake in `e2e/account-safety.spec.ts` (`[AC-4] [Q3-1s-6] the
remove-data dialog counts unsynced changes and Sync now clears them`) and removed every post-sign-up full document
reload (`page.goto`) across all four tests in `e2e/account-safety.spec.ts`.

- **Files changed:** `e2e/support/account-nav.ts`, `e2e/account-safety.spec.ts`, `e2e/account-flows.spec.ts`,
  `docs/notes/TEST-AS177.md`.
- **Untouched:** `allowedConsoleErrors`, existing `e2e/support/*` files, `playwright.config.ts`, app source
  (`apps/web/src/*`), and every assertion in both specs (AC-4's pending count assertion is strengthened to exact `1`).

## Step 1 — Cut-off loads found (CI17 trace + live WebKit probe)

### CI17 run 2 trace (`desktop-webkit`)

Inspected `trace.zip` and `error-context.md` from CI17 run 2 (`account-safety-...-Sync-now-clears-them-desktop-webkit`):

1. `signUp` (`createAccountViaUi`) already ends on `/account` with `of 50 MB used`, `outbox === 0`, and `Synced`
   (`account-*.js`, `engine`, and `crypto.worker` have already loaded and run).
2. Line 198 (at `587fd104`) ran a redundant `page.goto('/account')` (`t=3978635.3`), rebooting the app from scratch.
3. Line 199 (`waitForSyncStatus('Synced')`) resolved at `t=3978908.1` from persisted status **before** `/account`'s
   lazy chunks (`account-*.js`, `lifecycle`, `housekeeping`, `comlink`, `engine`, `logical-keys`, finishing at
   `t=3979042.9`) and `crypto.worker` had finished booting.
4. Line 200 immediately called `seedRecords(page, { waterLogs: [...] })`, which executed `page.goto('/__e2e/seed.html')`
   at `t=3979044.8` on the same `page`.
5. 17.6 ms later (`t=3979062.4`), `engine` called `getCrypto()` -> `new Worker(crypto.worker-xINL4XMj.js)` during
   document unload, and WebKit emitted:
   `pageerror: Cannot load http://localhost:4926/assets/crypto.worker-xINL4XMj.js due to access control checks.`

### Live WebKit probe (`probe-as177.mjs` on fixture build)

Ran a throwaway Playwright script on `desktop-webkit` against the fixture build (`assets/account-EozJwCGJ.js`,
`assets/crypto.worker-xINL4XMj.js`) to record in-flight requests at every `page.goto` in test 2:

- **Natural timing (host load 14.78):** 0 requests in flight at goto #1 (`/account`), goto #2 (`/__e2e/seed.html`), and
  goto #3 (`/account/signout`). `/api/account` cancelled cleanly via `AccountPage`'s `pagehide` `AbortController`.
- **2 s delay on `assets/account-*.js` (host load 15.93):** before goto #2 (`/__e2e/seed.html`), three in-flight
  `/assets/account-EozJwCGJ.js` requests were cut off by document unload, reproducing the exact `TEST-RACES` review
  repeat #3 failure:
  `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.`
- **2 s delay on `assets/crypto.worker-*.js` (host load 17.27):** did not hit the narrow unload window in that single
  probe; the CI17 trace already captured the exact 17.6 ms worker cutoff at `goto('/__e2e/seed.html')`.

`openFlow` (`page.goto('/account/${flow}')`) and Test 1 line 172 (`page.goto('/account')`) also performed full document
reloads that re-opened the same boot/chunk/worker cutoff window.

## Step 2 — Fix and why it is deterministic

Replaced every full-document `page.goto` after `signUp` in `e2e/account-safety.spec.ts` with in-app TanStack Router
navigation:

- Added `openAccount(page)` and `dismissToasts(page)` to return to `/account` in-app (resets text scale to `1`,
  dismisses any visible notification toast, then follows `Back to Account`, or mobile `Bottom navigation -> More ->
  Account & Sync`, or desktop `Sidebar navigation -> Account & Sync`).
- Updated `openFlow(page, flow, heading)` to call `openAccount(page)`, dismiss any toast, scroll the matching flow
  `<Link>` (`delete`, `reset`, `signout`) to `block: 'center'`, and click it.
- Replaced Test 1 line 172 (`page.goto('/account')`) with `openAccount(page)`.
- Replaced Test 2 (`[AC-4] [Q3-1s-6]`) redundant `page.goto('/account')` + `seedRecords(page, { waterLogs: [...] })`
  (which called `page.goto('/__e2e/seed.html')`) with in-app navigation to `Today`, clicking the first `Add .* water`
  button, and awaiting the refused 400 `/api/sync/push` response before `openFlow(page, 'signout', 'Sign Out')`.

**Why this is deterministic:** Zero document unloads or app reboots occur after `signUp` (which already waits for
`of 50 MB used`, `outbox === 0`, and `Synced`). Neither `account-*.js` nor `crypto.worker-*.js` is ever cut off
mid-load, regardless of host CPU load or script latency. Dismissing toasts and centering the flow link also prevents
a 320x568 click interception where the `"Account created · Syncing your local data"` toast paused its auto-dismiss
timer while Playwright hovered it.

### Audit of other `e2e/` specs calling `createAccountViaUi` / `signInViaUi`

- `e2e/journeys/progress-body.spec.ts`, `e2e/journeys/account-sync.spec.ts`, `e2e/journeys/data-portability.spec.ts`:
  already navigate in-app after sign-up/sign-in; no cutoff risk.
- `e2e/account-flows.spec.ts`: lines 389 and 472 navigate in-app via links. However, `[AC-2] [AC-3]` defines its own
  local `createAccountViaUi` (`:124-139`), which ends in `confirmRecoveryKitStep` (`:116-121`: waits for Account
  heading, `of 50 MB used`, and `networkidle`, but waits for neither `outbox === 0` nor `Synced`), and then made two
  post-sign-up full navigations: `page.goto('/today')` at `:273` (at 1440x900) and `page.goto('/account/sessions')`
  at `:346` (at 390x844). Both were replaced with in-app navigation in the fix round below.
- `e2e/ui-kit.spec.ts:238`: calls `page.goto('/account/delete')` right after the support `createAccountViaUi` helper
  (which waits for `outbox === 0`, `Synced`, and `networkidle`), with no navigation afterward; low risk and left
  untouched per scope.

## Step 3 — App-code rejection-handler gaps (report only; no app edits)

Dynamic imports in `apps/web/src/sync/index.ts` reject when a document unload cancels a chunk download before the
underlying `fetch` starts, so `AbortController` on `pagehide` does not prevent an unhandled rejection when callers
omit `.catch()`:

- `apps/web/src/features/account/AccountPage.tsx:164-169` — `void fetchAccountSummary({ signal: controller.signal })
  .then(...)` has no `.catch()` (`sync/index.ts:58-60, 85-86`, `import('./account.ts')`). Direct source of the
  `TEST-RACES` review repeat #3 unhandled rejection.
- `apps/web/src/features/account/flows/ManageFlows.tsx:348-355` — `void listSessions({ signal: controller.signal })
  .then(...)` has no `.catch()` (`sync/index.ts:58-60, 81-82`, `import('./account.ts')`).
- `apps/web/src/features/account/flows/PassphraseField.tsx:42-45` — `void checkPassphrase(value, username).then(...)`
  has no `.catch()` (`sync/index.ts:58-60, 87-88`, `import('./account.ts')`).
- `apps/web/src/features/account/flows/ManageFlows.tsx:981` — `void syncNow()` has no `.catch()`
  (`sync/index.ts:49-54`, `import('./lifecycle.ts')`).

Already handled cleanly: `apps/web/src/app/boot.ts:252-259`, `apps/web/src/sync/start.ts:45-56`, and
`apps/web/src/sync/lifecycle.ts:86-107` catch their dynamic `import()` errors. Note also that
`apps/web/src/features/account/routes.ts:19,27,38` uses TanStack Router `lazyRouteComponent` and `beforeLoad`
`import('./authGuard')` rather than `quietChunk`.

## Step 4 — Forced-delay before/after proof (`desktop-webkit`)

Ran a throwaway spec (`e2e/zz-as177-forced.spec.ts`, deleted on exit) on `desktop-webkit` at host load `32.98` that
delayed `assets/account-*.js` and `assets/crypto.worker-*.js` by 2 s after `signUp`:

- **OLD (`587fd104` flow: `goto('/account')` + `seedRecords`):** FAILED console guard (`e2e/support/test.ts:140`,
  `10.9s`) with `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.`.
- **NEW (in-app navigation flow):** PASSED cleanly (`11.3s`) with zero console or page errors.

## Step 5 — Single-spec runs (`e2e/account-safety.spec.ts`)

All runs used `nice -n 10 dbus-run-session -- npx playwright test e2e/account-safety.spec.ts --project=<p> --workers=1
--retries=0 --trace=off` against the single fixture build (`npm run build`, `"source": "fixtures"`), one project at a
time (no repeat loops, no `heavy.sh`):

| Project | Start UTC | Start 1-min load | Result | Wall time |
|---|---|---|---|---|
| `desktop-chromium` | `07:19:24Z` | `38.35` | 4/4 passed | `41.0s` (`8.8s`, `11.5s`, `8.2s`, `9.2s`) |
| `iphone-webkit` | `07:20:23Z` | `36.10` | 4/4 passed | `57.3s` (`10.7s`, `14.6s`, `11.0s`, `17.9s`) |
| `desktop-webkit` | `07:21:40Z` | `37.07` | 4/4 passed | `47.6s` (`10.3s`, `13.7s`, `9.1s`, `11.2s`) |

## Step 6 & 7 — Static checks, merge fit, and commands

| Command | Result |
|---|---|
| `npm run build` | Passed (fixture build, `"source": "fixtures"`) |
| `npm run typecheck` | Passed (all workspaces + root + `e2e/tsconfig.json`) |
| `npx tsc -p e2e/tsconfig.json --noEmit` | Passed |
| `LINT_BASE=587fd104 npm run lint:changed` | Passed (1 changed file) |
| `npx prettier --check e2e/account-safety.spec.ts docs/notes/TEST-AS177.md` | Passed |
| `git merge-tree --write-tree HEAD origin/Kav1n/feat-fitness-nutrition-app` | Clean (exit 0, verified after commit) |
| `git merge-tree --write-tree HEAD origin/Kav1n/fix-onboarding-footer` | Clean (exit 0, verified after commit) |

## Recommended follow-ups

- Handle dynamic-import failures in `apps/web/src/sync/index.ts:49-92` (as recommended in
  `docs/notes/TEST-AS177-review.md` section 5) as its own app-code task so mid-navigation or stale-deploy chunk
  failures resolve cleanly across all account call sites.

## Fix round

Addressed all 3 minor findings and 3 nits from `docs/notes/TEST-AS177-review.md` (`bdf6727a`):

### What changed and why

- **Minor 1 (`e2e/account-safety.spec.ts`):** pinned the AC-4 pending-changes check to the exact string
  `"1 change hasn't synced yet and will be lost."` instead of `/^\d+ changes? .../` so any stray pending write fails
  the test.
- **Minor 2 & Nits 1–3 (`e2e/support/account-nav.ts` + `e2e/account-safety.spec.ts`):** moved the in-app navigation
  helpers (`dismissToasts`, `openAccount`, `openAccountFlow`, `openToday`) into a new shared support file
  `e2e/support/account-nav.ts` (no existing `e2e/support/*` files modified).
  - `openAccount` now awaits `heading.or(back).or(bottomNav).or(sidebar).first()` to be visible before branching so a
    mid-transition frame cannot take the wrong branch.
  - Dropped the `.catch()` on the click in `dismissToasts` (Nit 1) so a stuck toast fails directly.
  - Dropped the redundant `scrollIntoView` call (Nit 2); Playwright's `click()` scrolls the link into view, and toast
    dismissal alone resolved the 320x568 click interception.
  - Kept the sidebar branch (Nit 3) because the helper is shared in `e2e/support/` (`e2e/account-flows.spec.ts` uses
    `openToday`'s sidebar branch at 1440x900; `openAccount`'s sidebar branch locator was fixed and probed in Fix round
    2 below).
- **Minor 3 (`e2e/account-flows.spec.ts` + audit correction above):** replaced the two post-sign-up full reloads in
  `[AC-2] [AC-3]` — `page.goto('/today')` at `:273` (1440x900 sidebar) and `page.goto('/account/sessions')` at `:346`
  (390x844 bottom nav) — with `openToday(page)` and `openAccountFlow(page, 'sessions', 'Active Sessions')` (+5/−5
  lines), keeping every assertion and the local lowercase Crockford recovery-kit check intact.

### Forced-delay proof for `e2e/account-flows.spec.ts` (`desktop-webkit`)

Ran throwaway specs (deleted on exit) on `desktop-webkit` against the fixture build:

- **2 s lazy-chunk delay after sign-up** (`account-*.js`, `crypto.worker-*.js`, `lifecycle-*.js`, `engine-*.js`,
  `today-cards-*.js`; start `07:43:06Z`, load `21.72`): both OLD (`a70514de`) and NEW passed (`38.1s`). The old test
  could not be made to fail under a 2 s post-sign-up delay because `confirmRecoveryKitStep` awaits `networkidle`,
  Device B's ~10 s flow outlasts 2 s between `:273` and `:346`, and nothing navigates away after `:346`. However, OLD
  re-requested 7 extra sync/account chunks across its two full reloads (`3× lifecycle`, `2× engine`,
  `1× crypto.worker`, `1× account`, plus `8× today-cards` = 15 delayed requests), whereas NEW requested **0**
  sync/account chunks (`7× today-cards` only, 0 full reloads).
- **2 s `/api/sync/push` delay** (start `07:44:10Z`, load `34.94`): both OLD and NEW passed (`13.8s`).
- Kept the change because it is equal/simpler (+5/−5 lines via the shared helper) and removes both full document
  reloads and their 7 re-fetched sync/account chunks.

### Fix-round build, single-spec runs, static checks, and merge fit

Single build: `nice -n 10 npm run build` (`07:40:03Z`, load `28.37`, fixture build, exit 0).

All six single-spec runs used `nice -n 10 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1
--reporter=line` with `E2E_PORT=4945`, one at a time (no `heavy.sh`, no repeat loops):

| Spec | Project | Start UTC | Start 1-min load | Result | Wall time |
|---|---|---|---|---|---|
| `e2e/account-safety.spec.ts` | `desktop-chromium` | `07:45:23Z` | `40.45` | 4/4 passed | `45.4s` |
| `e2e/account-safety.spec.ts` | `iphone-webkit` | `07:46:16Z` | `41.46` | 4/4 passed | `1.3m` |
| `e2e/account-safety.spec.ts` | `desktop-webkit` | `07:47:42Z` | `64.15` | 4/4 passed | `1.0m` |
| `e2e/account-flows.spec.ts` | `desktop-chromium` | `07:48:53Z` | `51.82` | 7/7 passed | `1.4m` |
| `e2e/account-flows.spec.ts` | `iphone-webkit` | `07:50:23Z` | `57.91` | 7/7 passed | `1.5m` |
| `e2e/account-flows.spec.ts` | `desktop-webkit` | `07:51:58Z` | `31.53` | 7/7 passed | `1.4m` |

| Check | Result |
|---|---|
| `npm run typecheck` | Passed (all workspaces + root + `e2e/tsconfig.json`) |
| `LINT_BASE=587fd104 npm run lint:changed` | Passed (3 changed files) |
| `npx prettier --check e2e/support/account-nav.ts e2e/account-safety.spec.ts e2e/account-flows.spec.ts docs/notes/TEST-AS177.md` | Passed |
| `git merge-tree --write-tree HEAD origin/Kav1n/fix-onboarding-footer` (`d02b198c`) | Clean (exit 0) |
| `git merge-tree --write-tree HEAD origin/Kav1n/segctrl-ro` (`d6af4722`) | Clean (exit 0) |

### Open issues

- App-code dynamic-import error handling in `apps/web/src/sync/index.ts` (review section 5) remains intentionally out
  of scope here and is tracked for its own task.
- `e2e/ui-kit.spec.ts:238` still uses `page.goto('/account/delete')` after the support `createAccountViaUi` helper;
  low risk, optional future cleanup.

## Fix round 2

Addressed Minor R-M1 and the line-number nit from the fix-round re-check (`docs/notes/TEST-AS177-review.md`,
`6e9d3db1`):

### What changed

- **Minor R-M1 (`e2e/support/account-nav.ts`):** Fixed `openAccount`'s desktop sidebar branch locator from
  `name: 'Account & Sync'` to `name: 'Account'` (`apps/web/src/app/Shell.tsx:208`) and added explicit `{ timeout:
  10_000 }` limits to the navigation link clicks in `openAccount` and `openToday` so a wrong locator fails fast
  instead of hanging until the test timeout.
- **Nit (`docs/notes/TEST-AS177.md`):** Updated the shifted `e2e/account-flows.spec.ts` line numbers in the audit
  section (`389`/`472`, `:124-139`, `:116-121`) and corrected the Fix round note about `openAccount`'s sidebar branch.

### Desktop sidebar probe (`1440x900`, throwaway spec deleted after run)

Ran a throwaway probe (`e2e/zz-r2-sidebar-probe.spec.ts`, deleted on exit) at `1440x900` against the fixture build:

- **OLD locator (`Account & Sync`):** Timed out waiting for the sidebar link (`Timeout 3000ms exceeded`) on both
  `desktop-chromium` and `desktop-webkit`.
- **NEW `openAccount(page)`:** Reached `/account` via the sidebar (`Account & Sync` heading visible, URL `/account`)
  from settled Today, Food, and Train screens on both engines:
  - `desktop-chromium` (`09:28:01Z`, load `30.58`): 2/2 passed (`9.6s`).
  - `desktop-webkit` (`09:28:12Z`, load `31.84`): 2/2 passed (`12.7s`).

### Checks (Fix round 2)

Single build: `nice -n 10 npm run build` (`09:27:37Z`, load `31.96`, exit 0). Single specs ran under `nice -n 10
dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1 --reporter=line` with `E2E_PORT=4966` (no
`heavy.sh`):

| Check | Start (UTC) | Load at start | Result |
| --- | --- | --- | --- |
| `npx prettier --check e2e/support/account-nav.ts docs/notes/TEST-AS177.md` | `09:26:45Z` | `38.80` | Pass |
| `LINT_BASE=587fd104 npm run lint:changed` | `09:26:46Z` | `38.80` | Pass (3 files) |
| `npm run typecheck` | `09:26:55Z` | `38.63` | Pass |
| `nice -n 10 npm run build` | `09:27:37Z` | `31.96` | Pass |
| Sidebar probe (`desktop-chromium`) | `09:28:01Z` | `30.58` | 2/2 passed (`9.6s`) |
| Sidebar probe (`desktop-webkit`) | `09:28:12Z` | `31.84` | 2/2 passed (`12.7s`) |
| `e2e/account-safety.spec.ts` (`desktop-chromium`) | `09:28:44Z` | `30.95` | 4/4 passed (`43.7s`) |
| `e2e/account-safety.spec.ts` (`desktop-webkit`) | `09:29:29Z` | `32.17` | 4/4 passed (`50.5s`) |
| `e2e/account-flows.spec.ts` (`desktop-chromium`) | `09:30:32Z` | `36.36` | 7/7 passed (`1.1m`) |
| `e2e/account-flows.spec.ts` (`desktop-webkit`) | `09:31:38Z` | `31.20` | 7/7 passed (`1.5m`) |
| `git merge-tree --write-tree HEAD origin/Kav1n/fix-onboarding-footer` (`82107e46`) | static | — | Clean (exit 0) |
| `git merge-tree --write-tree HEAD origin/Kav1n/segctrl-ro` (`a139e4fd`) | static | — | Clean (exit 0) |
| `git merge-tree --write-tree HEAD origin/Kav1n/sync-import-fail` (`3a14d96d`) | static | — | Clean (exit 0) |
| `git merge-tree --write-tree HEAD origin/Kav1n/fix-search-stale` (`79b87f5e`) | static | — | Clean (exit 0) |
