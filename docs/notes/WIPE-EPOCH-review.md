# WIPE-EPOCH review (Claude)

Reviewed `a367fbbc..e2f9985b` (`Kav1n/wipe-epoch`) on 2026-12-21. No product code or existing test was changed.

## Verdict: PASS WITH NITS

0 blockers, 1 low-severity bug, 3 test gaps, 2 nits. I found no path on which a tab that reloads or is restored after a
wipe keeps, shows or saves pre-wipe session data. F-1 below is in the opposite direction (data lost that should be
kept) and is worth a small follow-up.

## Findings

### F-1 (low, reproduced): the wiping tab loses data written after the wipe, at its first reload

`apps/web/src/lib/storage.ts:179-189` (removal deletes the tab epoch) with `:243-261` (a missing tab epoch drops
everything).

After "Sign out, remove data", the wiping tab has neither epoch until it loads again, and the app keeps working in the
same document. Scenario: remove data, then without reloading go to Settings, Wellbeing, "Run setup again", pick
"Strength training", and reload. The draft is dropped and reseeded (`focus: "both"`), and the back stack goes with it.
By the same code, leaving the app and coming back with Back (bfcache restore) does the same. A new account on the same
device in that tab is in the same state. Live tabs that received `sessionWipe` are too, but they show the reload banner.

Reproduced with a throwaway E2E spec on desktop-chromium: both epochs `null` before the reload, both set and the draft
reset after it. The iPhone run of that probe proves nothing: it looked for a "Settings" link that the phone layout
does not have and timed out.

`docs/notes/WIPE-EPOCH.md` ("Other costs") says the wiping tab writes only the sign-out pages before it next loads.
That is not so: nothing makes it load. No privacy effect and nothing in the database is lost.

Possible fix (not tried): when this tab does the removal, put a "cleared" mark in its `sessionStorage` copy, and have
the next check adopt the epoch without dropping. `localStorage` stays empty, so SEC-15 is unaffected. Do this only for
the wiping tab: a live receiver can still capture a pre-wipe page title into its stack.

### T-1 (test gap): two wipes in a row

`apps/web/src/features/onboarding/OnboardingPage.tsx:72`. With `restart` fixed at `1` (mutation A), all 79 tests pass.
In that state a second wipe would not remount the flow, so answers given between the wipes would stay in memory and be
written again. The code as committed is correct.

### T-2 (test gap): the late-load guard

`OnboardingPage.tsx:83-93`. Removing the `current.status === 'loading'` guard on success (mutation B) passes all 79
tests. This is the "discard stale onboarding loads" part of d3c0f1e1: without it, a load that resolves after a wipe
puts the pre-wipe draft back on screen.

### T-3 (test gap): the synchronous commit before unhiding

`apps/web/src/app/navStack.ts:443`. `startSessionEpochGuard()` without `flushSync` (mutation C) passes all 79 tests, so
nothing shows that the owners' React updates are committed before the cached page is made visible again.

### N-1 (nit, by reading): an error during the restore leaves the page blank

`apps/web/src/lib/storage.ts:291-299`. `opacity` is restored only after `commit(...)` returns. If an owner or the
synchronous render it triggers throws outside a React error boundary, the root stays at `opacity: 0` until a reload. A
`try`/`finally` closes it. I know of no owner that throws today. Related: mutation F (restore on any `pageshow`)
survives; it is close to harmless.

### N-2 (nit, by reading): "preserving a newer stored draft" lasts only until the next tap

`storage.ts:247-249`. A stale cached document on onboarding runs its owner, which shows an empty flow
(`OnboardingPage.tsx:68-74`). Its first answer overwrites the newer draft that the comment says is kept. It needs a
cached and a newer document in one tab, both in setup.

## Other scenarios checked

| Scenario | Result |
|---|---|
| bfcache restore, discarded tab, away tab | Covered by the epoch check. Away tab passes E2E on both projects |
| Offline or asleep tab | Covered at its next load or restore. A suspended page that never gets the message and is neither reloaded nor restored keeps its memory until then; iOS Safari behaviour not verified |
| Wipe during an onboarding write (other tab) | By reading `db/open.ts:59-64`: auto-open is disabled, so a later write fails and cannot recreate the database. Not run |
| Blocked or full `localStorage` | No epoch can be made, so session data is dropped at each load or restore. Privacy-safe; already open issue 2 in the author note |
| Sign-out keeping data against remove-data | Keeping data removes no epoch; wipe-xtab's keep-data test passes |
| New account on the same device | No pre-wipe session data survives the next load; see F-1 for the opposite case |
| Plain reload and second tab | Keep stack and draft (E2E and Vitest) |
| Content left hidden after a restore | Only N-1 |

Not reviewed: pre-wipe database content still on screen in a cached document (not session data). Data written by the
previous build is dropped once, which the author note records as the coordinator's decision.

## Mutations

Each ran `storage.test.ts`, `navStack.test.ts`, `load.test.ts` and `pages.test.tsx` with `--maxWorkers=2`, then
`git checkout -- <file>`.

| # | Mutation | Result |
|---|---|---|
| A | `restart` always `1` | **survived** (79 passed), T-1 |
| B | Late successful load overwrites the reset draft | **survived** (79 passed), T-2 |
| C | `startSessionEpochGuard()` without `flushSync` | **survived** (79 passed), T-3 |
| D | `pagehide` hides even when not persisted | killed (1 failed, navStack restore) |
| E | No `if (started) return` (duplicate listeners) | killed (1 failed, navStack restore) |
| F | `pageshow` check runs when not persisted | **survived** (79 passed), N-1 |

## Commands and results

| Command | Result |
|---|---|
| `npx prettier --check` on the changed files | pass |
| `npm run typecheck` | pass |
| `LINT_BASE=587fd104 npm run lint:changed` | pass (14 files) |
| `npx vitest run` on lib, app, onboarding, account, from the repo root, `--maxWorkers=2` | 38 files, 340 tests passed |
| `heavy.sh npm run build` | pass |
| `npm run check:bundle` | pass, 5.73 KB headroom |

Browser runs, one `heavy.sh` job, port 4968, `--workers=1 --retries=0`:

| Spec | desktop-chromium | iphone-webkit |
|---|---|---|
| `e2e/security/wipe-epoch.spec.ts` | 3 passed (load 0.38) | 3 passed (load 0.54) |
| `e2e/security/wipe-xtab.spec.ts` | 2 passed (load 1.86) | 2 passed (load 2.06) |
| `e2e/security/sw-and-signout.spec.ts` | 4 passed (load 2.70) | 4 passed (load 3.04) |
| Throwaway F-1 probe (deleted) | failed as F-1 describes (load 4.85) | inconclusive, probe selector (load 4.18) |

## Merge with `Kav1n/feat-fitness-nutrition-app` (90f587f0)

`git merge-tree --write-tree` conflicts only in `apps/web/src/features/onboarding/OnboardingPage.tsx`, in two places.
Nothing was resolved.

1. Imports: take `loadOnboarding, saveUnits` from `./load` **without** `type LoadedOnboarding` (the branch's side; the
   merged file no longer uses the type), and `PROFILE_STEP_INTRO, ProfileStep` from `./ProfileStep` (integration's
   side):

   ```ts
   import { loadOnboarding, saveUnits } from './load';
   import { PROFILE_STEP_INTRO, ProfileStep } from './ProfileStep';
   ```

2. Before `OnboardingFlow`: keep integration's whole block (`STEP_TRANSITION_TIMEOUT_MS` and
   `StepSuspenseFallback`), then use the branch's signature in place of integration's:

   ```ts
   function OnboardingFlow({ step, initial, writeInitial }: FlowProps) {
   ```

The rest auto-merges, including `key={load.restart}`, `initial={load.draft}`, `writeInitial` and the draft-write guard.
The resolved file was not compiled or tested, so the integrator should run typecheck and the onboarding tests.
