# WIPE-EPOCH — No tab keeps session data from before a data wipe (F-1, F-2 of the WIPE-XTAB review)

## Outcome

After a removal of this device's data ("Sign out, remove data", or "Delete account" without a local copy), no tab
shows or saves session data written before it: not a live tab (the WIPE-XTAB `sessionWipe` message), and now also
not a tab restored from the back/forward cache, a discarded tab that reloads, or a tab that had left the app and comes
back with Back. The onboarding draft (`castiron.onboarding.draft`) is now session data with an owner: an onboarding
open in another tab starts over on the first step with an empty draft, and its pre-wipe draft is gone, also after
Reload. A plain reload with no wipe keeps the navigation stack and the draft.

The initial review found that the wiping tab also lost new data on reload. The fix below preserves that
data after deliberate navigation. Batch 19 and the integration branch both conflict in `OnboardingPage.tsx`.
Those conflicts remain unresolved.

## Fix round after Claude review

**F-1.** A session-only cleared mark would survive a second wipe while the tab is away. Instead the wiping
document keeps a one-use flag in memory. The automatic navigation to `/account` does not start an epoch.
Rendering that destination after cleanup arms the flag. The next user push (a trusted click or key event)
or history traversal clears the owners and sign-out pages before the stack captures the new entry. Redirect
replacements do not count. The guard adopts any epoch already created by another tab, or creates the same
random device epoch as at boot. It records the tab and document copies immediately. No cookie or new key
is needed. A remote wipe cancels the flag. Missing storage markers still cause a reset on load and restore.
The browser test goes through More on iPhone and the sidebar on desktop. It checks an idle wipe, an answer
and stack surviving reload, then a second tab wiping while the first tab is away.

**N-1.** The persisted pageshow handler restores opacity in a finally block even if a session owner throws.
The React test observes opacity in a layout effect during the actual owner update. The onboarding tests
exercise a second wipe and resolve a deferred pre-wipe load after the reset. See open issue 3 for N-2.

### Verification on 0589d20c, Dec 21–22

- `npx prettier --check` on the changed files, `npm run typecheck` and
  `LINT_BASE=587fd104 npm run lint:changed` (14 files) passed. The first lint run caught an unbound
  storage method in a mock. Binding the allowed storage instance fixed it.
- From the repo root, `npx vitest run apps/web/src/lib apps/web/src/app apps/web/src/features/onboarding apps/web/src/features/account --maxWorkers=2`
  passed 348 tests in 38 files.
- `npm run build` and `npm run check:bundle` both passed through the shared queue. The 200 KB gzip
  budget has 5.54 KB remaining, down 0.19 KB from before this round.
- Each mutation ran the four test files for storage, navStack, onboarding load and onboarding pages with
  `--maxWorkers=2`. Each was restored with `git checkout -- <file>`. All 87 tests passed after restoration.

| Mutation | Failing regression tests |
|---|---|
| A, keep restart at 1 | T-1, second wipe kept the intervening answer |
| B, accept a late successful load unconditionally | T-2, stale answer returned after reset |
| C, omit flushSync | T-3, owner committed after the document was visible |
| F-1, return immediately from resumeAfterLocalWipe | Two failures covering reload, restore, repeated removal and adopting another tab's epoch |
| N-1, move opacity restoration outside finally | Throwing owner left the page hidden |

The interrupted Chromium run was restarted in full. The following runs used the saved production build,
port 4959, one worker, zero retries, a private D-Bus session and the shared queue for each spec.
Load averages are for 1, 5 and 15 minutes at the start of each run.

| Spec | Project | Load | Result |
|---|---|---|---|
| wipe-epoch | desktop-chromium | 0.55 0.77 0.97 | 4 passed |
| wipe-epoch | iphone-webkit | 4.58 1.73 1.28 | 4 passed |
| wipe-xtab | desktop-chromium | 4.36 2.03 1.40 | 2 passed |
| wipe-xtab | iphone-webkit | 3.60 1.98 1.40 | 2 passed |
| sw-and-signout | desktop-chromium | 4.23 2.22 1.49 | 4 passed |
| sw-and-signout | iphone-webkit | 3.96 2.31 1.53 | 4 passed |

All 20 tests passed, including unchanged SEC-15 on both projects.

## Design and why

**A device data epoch.** `lib/storage.ts` adds one device key, `castiron.dataEpoch` (a `DEVICE_KEYS` entry), and one
session key, `castiron.dataEpoch.tab` (a `SESSION_KEYS` entry):

- At a page load the app makes `castiron.dataEpoch` if it is missing: a random value from `crypto.randomUUID()` (the
  same helper as the WIPE-XTAB tab token). It says nothing about the user.
- Each tab records in `castiron.dataEpoch.tab` the value its session data was written under.
- Every removal of the device's data deletes `castiron.dataEpoch` with the other `DEVICE_KEYS` (`features/account/
  data.ts` `clearDeviceAfterWipe`, `db/account.ts` `deleteDatabase`), and the WIPE-XTAB `sessionWipe` removes
  `castiron.dataEpoch.tab` with the other `SESSION_KEYS` in every live tab.
- `checkSessionEpoch(create)` keeps the tab's session data only when both values are present and equal. Otherwise it
  runs the in-memory owners and removes every `SESSION_KEYS` entry (`clearLocalDeviceSessionData`, the WIPE-XTAB path),
  then adopts the current epoch or makes a new one at boot. The local navigation path above uses the same helper.
- `startSessionEpochGuard()` runs `checkSessionEpoch(true)` once per page load and adds one `pageshow` listener that
  runs `checkSessionEpoch(false, documentEpoch)` when `event.persisted` (a back/forward cache restore). A restore never creates the
  epoch. If the wiping tab stays idle, `localStorage` stays empty until a new load (SEC-15).

**Cached documents in the same tab.** A newer document can already have adopted a new epoch in the same
`sessionStorage` while an older document remains cached. Each document now remembers its own epoch in memory.
If only the document is stale, the guard resets its owners, preserving a newer stored draft. The stack owner also
removes the saved stack because the restored document now owns navigation. On a persisted `pagehide` the guard
hides the root with opacity zero. On `pageshow` the browser router uses React `flushSync` to commit the resets
before restoring the original opacity. No first-load render waits for a database read.

**Where the boot check runs.** `app/navStack.ts` `attachNavStack` calls `startSessionEpochGuard()` for the app's
browser router (`persist: true`), just before `createNavStack` reads the stored stack. The browser router is created
at module evaluation of `app/router.tsx` (`attachNavStack(appRouter, { persist: history === undefined })`), before the
first render and before any `readDraft()`, so this is the first read of session data on every page load: neither the
stack nor the onboarding draft can be read from stale data, and `main.tsx` and `router.tsx` need no edit. Component
tests build in-memory routers (`persist: false`) and so never run the guard; `draft.test.ts` and other unit tests that
call `readDraft()` directly keep working because the check is not inside `readDraft()`.

**Why not `meta.nodeId` (the review's suggestion), and what it would cost.** The database's `nodeId` changes after a
wipe too, but it lives in IndexedDB, which is asynchronous. Comparing it with a session copy would need either a wait
before the first render (a blank or skeleton frame on every page load, and the router would have to wait for the
database before building the stack) or a render from the stored stack first and a clear after the read resolves (a
flash of pre-wipe page titles in the back control, exactly what F-1 forbids). It would also tie the session layer
(`lib/storage.ts`) to `db/`, against the current layering. The epoch is synchronous `localStorage`, read once per page
load (two `getItem` calls).

**F-2, the onboarding draft.** `castiron.onboarding.draft` is a `SESSION_KEYS` entry, so every removal (live, and the
boot and restore checks) removes it. Its in-memory copy (the flow's React state) has an owner:
`OnboardingPage` registers `onDeviceSessionDataRemoved`, which replaces the flow with a new one seeded with
`emptyDraft()`, keyed by a restart counter so each removal remounts it, and navigates to `/onboarding/units` with
`replace`. The reset replaces the loaded draft in state and ignores late load results, including errors. The new flow does not write its initial empty draft (`writeInitial: false`), so the old draft is never
written back and nothing is stored until the user answers again. A reload after the wipe finds no stored draft, so
`loadOnboarding` seeds a fresh one from the new database. No new copy, screen or step (the coordinator's decision).

**`castiron.signOutIntent`: added to `SESSION_KEYS`, with no owner.** It marks a sign-out chosen in this tab (`'1'`
only) so `/account` says "You're signed out" instead of the expired-session warning. It holds no user data, but it is
a `castiron.*` sessionStorage key the app writes, and §5.3 promises that "Sign out, remove data" removes the tab's
`castiron.*` session keys; leaving it out would make the epoch check keep it across a wipe for no reason. Removing it
on a wipe changes nothing the user sees: a remove-all sign-out never sets it (`ManageFlows.tsx`, it marks only a
sign-out that keeps the data), and `/account` clears it anyway once no account is left (`AccountPage.tsx`, the
`noAccount` effect), which is the state after every removal. It needs no owner: `useSignOutIntent` reads
`sessionStorage` through `useSyncExternalStore` and keeps no copy of its own.

## Decisions

1. **Session data written before this build is dropped once** (coordinator, Dec 21). The previous build wrote no
   data epoch, so on the first page load after the update each tab finds no matching epoch and drops its session
   data once (see the next section). After that, a reload and a second tab in the same epoch keep the draft and the
   stack. The second tab adopts the epoch instead of making a new one. Tests that show it: E2E
   `wipe-epoch.spec.ts` "a plain reload and a second tab, with no wipe, keep the stack and the draft" (reload, then
   another tab loads `/today`, then reload: the draft is kept). Vitest: `storage.test.ts` "a new tab adopts the
   existing epoch…" and "keeps the session data on a load with the epoch it was written under", and `load.test.ts`
   "a plain reload keeps the draft".
2. **E2E fixtures that seed session data must seed the epoch too.** `e2e/onboarding-flow.spec.ts` [ON-2] seeded
   `castiron.onboarding.draft` in a fresh context with an init script. The boot check treated it as data from before
   the update and dropped it, so the profile was empty and Next stayed disabled. The init script now also sets
   `castiron.dataEpoch` and `castiron.dataEpoch.tab` to the same value, with a comment saying why (coordinator's OK,
   Dec 21). A search of every `addInitScript` in `e2e/` found no other one that seeds a `castiron.*` session key.
   `signout-multitab.spec.ts` (`e2e:k67-dirty-at`), `journeys/barcode-scan.spec.ts` (`q1-manual-scan`) and
   `support/network.ts` (`q1:resource-origins`) use their own keys, which the check never removes.
   **Specs edited:** `e2e/onboarding-flow.spec.ts` (that init script only) and `e2e/security/wipe-epoch.spec.ts`
   (new).

## What happens once to tabs with session data from the previous build

The previous build wrote no `castiron.dataEpoch.tab`. At the first page load of each tab after the update, the check
finds no matching tab epoch and drops that tab's session data once: back controls use their screen's fixed parent
until the user navigates again, scroll and focus restore on Back/Forward is skipped for the pages visited before the
update, an onboarding in progress restarts on its first step with an empty draft, and a sign-out chosen in that tab
before the update shows the expired-session wording instead of "You're signed out" on `/account`. The first tab to
load creates the epoch; later tabs adopt it. From then on session data is kept across reloads as before.

## Other costs (accepted)

- A tab receiving the wipe still drops any session data written before it reloads. It shows the reload banner and
  could otherwise preserve a title from the pre-wipe screen. The wiping tab can continue using the app immediately.
  Its sign-out pages alone are forgotten at reload or restore if it stays idle. Once it navigates deliberately,
  the new stack and setup answers survive reload and restore under the new epoch.
- Two tabs that load at the same moment with no epoch can both make one; the later write wins and the other tab drops
  its session data once at its next load.
- If `localStorage` writes fail (quota full or blocked), no epoch exists, so session data is dropped at every page
  load: the stack and the draft then last only for the page load (open issue 2).

## Visible changes

1. A tab restored from the back/forward cache, a discarded tab that reloads, or a tab that comes back with Back after
   another tab removed the device's data, forgets its pre-wipe pages: its back control uses the screen's fixed parent
   (for example "Back to Progress" on Strength Score instead of "Back to Volume & Freshness").
2. An onboarding open in another tab during the removal starts over on its first step (Units) with an empty draft.

No copy, step or tap was added; every back link stays.

## Files changed

| File | Change |
|---|---|
| `apps/web/src/lib/storage.ts` | `castiron.dataEpoch` in `DEVICE_KEYS`; `castiron.onboarding.draft`, `castiron.signOutIntent` and `castiron.dataEpoch.tab` in `SESSION_KEYS`; `checkSessionEpoch`, `startSessionEpochGuard` |
| `apps/web/src/app/navStack.ts` | `attachNavStack` runs `startSessionEpochGuard()` for the persisted browser stack |
| `apps/web/src/features/onboarding/draft.ts` | `DRAFT_KEY` typed as a `SessionKey` |
| `apps/web/src/features/onboarding/OnboardingPage.tsx` | Draft owner: restart with an empty, unwritten draft on the first step |
| `apps/web/src/features/account/signOutIntent.ts` | `KEY` typed as a `SessionKey`; doc |
| `apps/web/src/lib/storage.test.ts` | Key lists; 9 epoch tests |
| `apps/web/src/app/navStack.test.ts` | 3 epoch tests on the persisted stack |
| `apps/web/src/features/onboarding/pages.test.tsx` | Draft owner test |
| `apps/web/src/features/onboarding/load.test.ts` | 3 tests: wipe then reload, first load after a removal, plain reload |
| `e2e/security/wipe-epoch.spec.ts` | New: away tab with Back, draft tab during a wipe and after Reload, plain reload and second tab |
| `e2e/onboarding-flow.spec.ts` | [ON-2] init script seeds the data epoch with its draft (2 lines and a comment) |
| `docs/notes/WIPE-EPOCH.md` | This note |

## Tests

Vitest (all new, all pass):

- `lib/storage.test.ts`: `DEVICE_KEYS` now lists ten keys with `castiron.dataEpoch`; a new test enumerates
  `SESSION_KEYS`. Describe "data epoch (WIPE-EPOCH)", 9 tests:
  - matching marker: a plain reload keeps the session data;
  - missing device marker (data removed): dropped, and a new epoch is made;
  - different marker (data removed, another tab loaded since): dropped;
  - first boot after an update (no tab epoch): dropped once, and the second load keeps it;
  - a new tab adopts the existing epoch and adds nothing else to `localStorage`;
  - bfcache restore after a removal: runs the owners, and `localStorage` stays at length 0 (SEC-15);
  - bfcache restore adopts an epoch another tab made after the removal;
  - a cached document resets its owners even if a newer document in the same tab updated both markers,
  - a removal in this tab drops the tab epoch with the rest.
- `app/navStack.test.ts`, describe "data epoch (WIPE-EPOCH)", on the persisted browser stack: a reload keeps the
  stack; a load after another tab's removal starts empty; a bfcache restore after a removal clears the live stack
  (the back label falls back) before the page is shown.
- `features/onboarding/pages.test.tsx`: the draft owner. A removal while the focus step is open moves to Units
  (Step 1 of 6) with the draft gone; Next writes nothing, and the old answer is not checked. The next answer writes a
  draft holding only that answer, so the old draft is never written back.
- `features/onboarding/load.test.ts`: wipe then reload leaves `readDraft()` null, so `loadOnboarding` seeds
  `emptyDraft()`. A first load after another tab's removal drops the draft before it is read. A plain reload keeps the
  draft.

E2E, `e2e/security/wipe-epoch.spec.ts`, 3 tests:

1. A tab selects Strength training in setup, then builds a stack (Progress → Volume & Freshness → Strength Score), leaves the app for `about:blank`, another
   tab runs "Sign out, remove data", and the first tab comes back with Back. Strength Score shows "Back to Progress"
   (fallback), the draft is gone, and the stored stack has no `/progress/volume` and no title. The return path (bfcache restore or a new
   load) is recorded as an annotation.
2. A tab on "Run setup again" with one answer changed (Strength training) during a wipe in another tab: with no tap,
   it is on `/onboarding/units` with no stored draft. After Reload it is still on Units with no pre-wipe answer, and
   Strength training is not checked on the focus step.
3. A plain reload with no wipe keeps the stack ("Back to Volume & Freshness") and the draft (Strength training
   checked). Then a second tab loads `/today` in the same epoch, and the first tab still has its draft after another
   reload.

On the a367fbbc build, tests 1 and 2 fail and test 3 passes, on both projects (Commands table).

## Mutations

Each mutation was applied to the committed code (762ba2bf). The four epoch test files were run
(`storage.test.ts`, `navStack.test.ts`, `load.test.ts`, `pages.test.tsx`, 78 tests), then the file was restored with
`git checkout`. Run on Dec 10 at a load of about 24-26.

| # | Mutation | Result |
|---|---|---|
| m1 | `checkSessionEpoch` returns `false` at once (no check at all) | 9 failed: every drop/adopt epoch test in storage, navStack and load |
| m2 | `attachNavStack` no longer calls `startSessionEpochGuard()` (no boot or restore check) | 2 failed: navStack "load after another tab removed…", "bfcache restore … clears the live stack" |
| m3 | `castiron.onboarding.draft` left out of `SESSION_KEYS` | 9 failed, including the draft owner test, "wipe, then reload", "first load after another tab removed the data drops its draft" and the key enumeration |
| m4 | No draft owner in `OnboardingPage` (the removal no longer restarts the flow) | 1 failed: pages "(WIPE-EPOCH) removing the device data starts setup over…" |
| m5 | The restarted flow writes its initial draft (`writeInitial` ignored) | 1 failed: the same pages test (the draft is written before the user answers) |
| m6 | The `pageshow` restore check creates an epoch (`create: true`) | 1 failed: storage "bfcache restore after a removal … leaves localStorage empty" (SEC-15) |

With every file restored: 78 passed.

## Independent recheck on Dec 21 at d3c0f1e1

The recheck added a document epoch, a guard against showing the cached DOM before React commits,
and a single onboarding load state that discards old answers even if a pending load finishes after a reset.
The away-tab test now saves an answer before building its stack and verifies the draft is absent on return.

- `npx prettier --check` on the diff from a367fbbc passed for all formatter-managed files. The repo ignores docs.
- `npm run typecheck` and `LINT_BASE=869f8e0c npm run lint:changed` passed (14 lint files).
- From apps/web, `npx vitest run src/lib src/app src/features/onboarding src/features/account --maxWorkers=2`
  passed all 340 tests in 38 files. The first development run exposed duplicate pagehide handlers in the
  multi-router test and an in-progress change to draft preservation. Both pass with the single guard.
- Three independent mutations each ran the four files above under Mutations (79 tests), followed by
  `git checkout -- <file>`. Skipping guard startup failed two navStack cases (load and restore).
  Omitting the draft key failed nine tests across storage, load and pages. Omitting the document epoch on
  restore failed the new same-tab cached owner test. All changes were restored.
- Both queued `npm run build` runs and both `npm run check:bundle` runs passed. The a367fbbc app had
  6.38 KB headroom and the final app had 5.73 KB (+0.65 KB gzip).
- Every browser row used the shared queue, port 4959 and
  `nice -n 10 timeout 900 dbus-run-session -- npx playwright test <spec> --project=<project> --workers=1 --retries=0`.
  The baseline used a367fbbc app sources with the expanded spec. Both baseline failures were expected.
  The away tab kept the stack label and the live tab retained the Strength training answer. Plain reload passed.
  The first iPhone nav-back run was stopped for the server restart. The full rerun and both onboarding runs
  used the saved production build. No browser test timed out. Final totals were 76 passed and 8 skipped.
  Loads below are from /proc/loadavg at browser command start (1, 5 and 15 minutes).

| Build | Spec | Project | Load | Result |
|---|---|---|---|---|
| baseline | wipe-epoch | desktop-chromium | 7.27 3.11 1.58 | 2 failed, 1 passed |
| baseline | wipe-epoch | iphone-webkit | 5.17 3.96 2.14 | 2 failed, 1 passed |
| after | wipe-epoch | desktop-chromium | 3.89 3.93 2.25 | 3 passed |
| after | wipe-epoch | iphone-webkit | 3.76 3.88 2.31 | 3 passed |
| after | wipe-xtab | desktop-chromium | 4.35 4.12 2.65 | 2 passed |
| after | wipe-xtab | iphone-webkit | 4.21 4.08 2.70 | 2 passed |
| after | sw-and-signout | desktop-chromium | 5.43 4.42 2.86 | 4 passed |
| after | sw-and-signout | iphone-webkit | 4.90 4.35 2.89 | 4 passed |
| after | nav-back | desktop-chromium | 5.58 4.53 2.99 | 4 skipped, 14 passed |
| after | nav-back | iphone-webkit | 0.87 0.28 0.14 | 1 skipped, 17 passed |
| after | onboarding-flow | desktop-chromium | 5.87 3.32 1.37 | 15 passed |
| after | onboarding-flow | iphone-webkit | 5.31 3.61 1.56 | 3 skipped, 12 passed |

## Earlier commands and results

Loads are the 1, 5 and 15 minute averages at the start of each run. Dec 10 runs were at load 24-30, during other
workers' runs; Dec 21 runs were after the outage, on a quiet host (load 0.5 before the first run).

| When | Command | Load | Result |
|---|---|---|---|
| Dec 10 13:32 | `npx prettier --write` on the changed files | 14.7 | unchanged except the new spec |
| Dec 10 13:32 | `npm run typecheck` | 14.7 | pass |
| Dec 10 13:33 | `LINT_BASE=869f8e0c npm run lint:changed` | 14.2 | pass (13 files) |
| Dec 10 13:33 | `vitest run src/lib src/app src/features/onboarding src/features/account --maxWorkers=2` | 14.2 | 38 files, 339 tests passed |
| Dec 10 13:34 | mutation script (6 mutations, see above) | 24-26 | every mutation killed; restored 78/78 |
| Dec 10 13:35 | `npm run build`, `npm run check:bundle` | 23.7 | pass, **6.20 KB headroom** (a367fbbc: 6.38 KB, so **+0.18 KB gzip**) |
| Dec 10 13:36 | wipe-epoch, desktop-chromium | 24.0 | 3 passed |
| Dec 10 13:37 | wipe-epoch, iphone-webkit | 27.0 | 3 passed |
| Dec 10 13:38 | `e2e/security/wipe-xtab.spec.ts`, desktop-chromium / iphone-webkit | 28.6 / 27.4 | 2 / 2 passed |
| Dec 10 13:39 | `e2e/security/sw-and-signout.spec.ts` (SEC-15), desktop-chromium / iphone-webkit | 29.4 / 29.9 | 4 / 4 passed |
| Dec 10 13:40 | `e2e/nav-back.spec.ts`, desktop-chromium / iphone-webkit | 28.5 / 30.6 | 14 passed, 4 skipped / 17 passed, 1 skipped |
| Dec 10 13:45 | `e2e/onboarding-flow.spec.ts`, desktop-chromium / iphone-webkit | 27.7 / 18.8 | 14 passed, 1 failed / 11 passed, 1 failed, 3 skipped: [ON-2] at line 584, Next disabled |
| Dec 21 21:34 | [ON-2] alone, desktop-chromium (762ba2bf) | 8.3 | still fails: caused by the change, not load |
| Dec 21 21:35 | [ON-2] alone with the epoch seeded in its init script (probe, reverted) | 12.9 | passed |
| Dec 21 21:36 | build of a367fbbc's app files; wipe-epoch **before**, desktop-chromium | 15.8 | 2 failed (away tab, draft tab), 1 passed (plain reload) |
| Dec 21 21:37 | wipe-epoch **before**, iphone-webkit | 17.7 | 2 failed, 1 passed (the same) |
| Dec 21 21:37 | [ON-2] on the a367fbbc build, desktop-chromium | 18.1 | passed |
| Dec 21 | rebuild of 762ba2bf; lint:changed, typecheck after the spec edits | 0.5-8 | pass (14 files) / pass |
| Dec 21 21:38 | wipe-epoch **after**, desktop-chromium / iphone-webkit (final spec) | 21.2 / 22.0 | 3 / 3 passed |
| Dec 21 21:39 | `e2e/onboarding-flow.spec.ts`, desktop-chromium / iphone-webkit (with the seed) | 21.5 / 16.4 | 15 passed / 12 passed, 3 skipped |

**Merge-tree** (`git merge-tree --write-tree <ref> <tip>`) rechecked against the local refs on Dec 21 without fetching.

| Ref | SHA | Result |
|---|---|---|
| `refs/coord/batch18` | 587fd104 | clean |
| `refs/coord/batch19` | c665230f | **Conflict** in `apps/web/src/features/onboarding/OnboardingPage.tsx` |
| `Kav1n/feat-fitness-nutrition-app` | 90f587f0 | **Conflict** in the same file, at the imports and `OnboardingFlow` signature |
| `origin/Kav1n/clock-parse` | df08b630 | clean |
| `origin/Kav1n/pal-note` | f2f850a0 | clean |
| `origin/Kav1n/catalog-notice` | 2a956c02 | clean |
| `origin/Kav1n/perf-k96c` | f5995e97 (moved from 46e80652) | clean |
| `origin/Kav1n/test-fd9-type` | 51ce6acc (moved from 5239d2be) | clean |

Both conflicts remain unresolved. Integration uses `PROFILE_STEP_INTRO`, `StepSuspenseFallback` and step-transition
state. This branch removes the unused `LoadedOnboarding` import and adds the `writeInitial` prop and draft-write guard.
The coordinator should preserve both sets of behavior.

## Proposed `docs/ARCHITECTURE.md` text (not edited; the coordinator applies it)

§3.5, replacing the "Cross-tab signals" bullet (lines 332-333):

> - **Cross-tab signals** go over `BroadcastChannel('castiron-sync')` (dirty, status), `BroadcastChannel('castiron-data')`
>   (tables changed) and `BroadcastChannel('castiron-device')` (`sessionWipe`: another tab removed this device's data,
>   so each tab runs its session-data owners and removes its `SESSION_KEYS`). `liveQuery` is expected to refresh across
>   tabs by itself (§19 #6). Tabs that miss the message (restored from the back/forward cache, discarded, or away from
>   the app) are covered by the device data epoch: `castiron.dataEpoch` in `localStorage`, made at a page load or on
>   deliberate navigation after a local wipe and
>   removed with the device's data, and the tab's copy `castiron.dataEpoch.tab` in `sessionStorage`. At every page
>   load (`attachNavStack`, before the stack or the onboarding draft is read) and every back/forward cache restore
>   (`pageshow`), a tab whose copy is missing or differs drops its session data the same way (`lib/storage.ts`
>   `checkSessionEpoch`). Each cached document also remembers its own epoch so that a newer document in the same
>   tab cannot mask a wipe. Cached content stays hidden until the owners have reset.

§5.3, replacing the "Sign out, remove data" row (line 750):

> | Sign out, remove data | Delete the whole database (including photos, `foodCache`, `derived`, `diagnostics` and `keys`), every registered `castiron.*` device key (`lib/storage.ts`, including the data epoch `castiron.dataEpoch`), and every `upc-*` Cache Storage cache (keeping the Workbox precache so the app still loads offline). In every open tab, remove the `castiron.*` sessionStorage keys (`SESSION_KEYS` in `lib/storage.ts`: the navigation stack `castiron.navStack.v1`, with page titles, focus marks and page state; the onboarding draft `castiron.onboarding.draft`; the sign-out mark `castiron.signOutIntent`; and the tab's epoch copy `castiron.dataEpoch.tab`) and their in-memory copies (the stack in `app/navStack.ts`; an open onboarding starts over on its first step). A tab restored from the back/forward cache, discarded or away from the app drops them at its next load or restore, because its epoch copy no longer matches. The next start creates a new `nodeId` and a new data epoch |

## Open issues

1. **Native browser snapshots remain unverified.** Vitest checks that the document is hidden on persisted pagehide
   and visible again after the restore. This does not test browser-managed screenshots during a Back gesture. Chromium may not keep the page in the cache at all once its IndexedDB database is deleted (the E2E test
   records which path it took as an annotation).
2. **Blocked or full `localStorage`** means no epoch, so session data lasts only for the page load (privacy wins over
   convenience). No user-facing message; the app already treats storage failures as silent.
3. **N-2 remains open.** If two documents in the same tab both have setup open, restoring the older cached
   document resets its flow. The newer stored draft survives that reset, but the first answer in the restored
   flow overwrites it. This review round deliberately leaves that behavior unchanged.
4. Leftover WIPE-XTAB nits from the re-check are the WIPE-XTAB author's and are not in this task's scope.

## Recommended follow-ups

- Apply the two `docs/ARCHITECTURE.md` texts above.
- Add `docs/KNOWN_ISSUES.md` lines for open issues 1 and 2 if the coordinator wants them tracked.
