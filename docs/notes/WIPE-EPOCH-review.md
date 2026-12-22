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

## Re-check 1: `e89857ec..84307aa3` (2026-12-22)

### Verdict: PASS WITH NITS

0 blockers, 2 low-severity bugs, 1 test gap, 1 nit. I found no path on which pre-wipe session data survives. T-1, T-2,
T-3 and N-1 are fixed. F-1 is fixed for the pointer path, with the two exceptions below. N-2 is still open, as the
author note says.

### The five conditions

Paths are under `apps/web/src/`.

| # | Condition | Judgement |
|---|---|---|
| 1 | Only the removing tab, in memory, after the removal finished | Met, with nit R-4. `lib/storage.ts:160` holds it in a module variable, `:227` sets it only in the removing tab, and `:185` resets it on every other clear, so receivers never resume |
| 2 | Removal leaves `localStorage` empty; no interaction, nothing created; the sign-out redirect does not count | Met. E2E asserts `localStorage.length` is 0. The redirect is excluded twice: the state is still `removing` until `/account` renders (`app/navStack.ts:502`), and it is a push with no current event (`:466`) |
| 3 | Old data dropped first; epoch written before new data; existing epoch adopted | Met. `lib/storage.ts:239-245` clears, then adopts; `adoptEpoch` (`:280-292`) creates only when none exists. `app/navStack.ts:292` calls it before the stack writes the entry |
| 4 | Unwritable storage: data dropped at the next load | Met. `lib/storage.ts:241-245` and `:280-292`; both storages have a test |
| 5 | A later wipe in any tab, also a missed one, clears this tab | Met. `lib/storage.ts:266-278` compares the epochs at load and restore |

### Attempts to break it

| Scenario | Result |
|---|---|
| A wipes, answers, leaves, B wipes, A returns by reload or restore | Dropped. E2E (Back) on both projects; restore path in Vitest |
| A wipes twice | A new epoch each time, old data dropped (Vitest) |
| Another tab loads between A's wipe and A's first answer | A adopts that epoch after clearing (Vitest; mutation J) |
| B wipes in that gap | A live A gets the message and becomes a receiver. An A that missed it clears everything before it adopts or creates an epoch |
| Sign-in or sync in A right after the wipe | By reading, nothing there writes the epoch; reaching sign-up by button resumes as any navigation does (probe, except R-2). A real sync with a second wipe was not run |

### Findings

#### R-1 (low, reproduced in Vitest): an idle restore forgets that this tab did the wipe

`lib/storage.ts:266-277` reaches `:185`. A wipes and, before navigating anywhere, leaves and comes back through the
back/forward cache. Both epochs are absent, so the restore clears and resets `localWipe` to `null`. No later navigation
creates the epoch, and what A writes afterwards is dropped at its next reload (F-1 again, for this case). A throwaway
Vitest test (wipe, account render, persisted `pageshow`, resume) found `castiron.dataEpoch` still `null`. Possible fix,
not tried: keep `localWipe` across a restore when no epoch exists. That stays private, because resuming clears
everything first.

#### R-2 (low, reproduced on iphone-webkit): a button pressed by keyboard does not create the epoch

`app/navStack.ts:455-467`. After the wipe, focus "Create encrypted account" and press Enter. The app reaches
`/account/signup`, but both epochs stay `null`. The same probe passes with a click on both projects and with Enter on
desktop-chromium. My inference, not confirmed: the button navigates in a later task than the `keydown`, after the flag
was reset at `:459`. The next click or Back resumes, so data is lost only if the tab reloads before that. The same
limit applies to any push that follows a real wait.

#### R-3 (test gap): the trusted-interaction wiring has no unit test

`app/navStack.ts:455-467` and `:502`. Mutations G and H survive all 87 tests, because events made in jsdom are not
trusted. By reading, the wiping-tab E2E test would catch H; I know of no test that would catch G.

#### R-4 (nit, by reading): "removal finished" means "`/account` rendered"

`app/navStack.ts:502`. `clearDeviceAfterWipe` still awaits Cache Storage cleanup after the flag is set
(`features/account/data.ts:122-131`). A tap to `/account` in that window marks it ready early. The database, the device
keys and the session data are already gone then, so nothing old survives.

### Mutations

Same four test files (87 tests), each restored with `git checkout -- <file>`.

| # | Mutation | Result |
|---|---|---|
| A | `restart` always `1` | killed (1 failed) |
| B | Late load overwrites the reset draft | killed (1 failed) |
| C | No `flushSync` | killed (1 failed) |
| N1 | No `try`/`finally` around the restore commit | killed (1 failed) |
| G | Every non-replace navigation resumes, interaction or not | **survived**, R-3 |
| H | `/account` render never marks the wipe ready | **survived** in Vitest, R-3 |
| I | Resume without clearing first | killed (1 failed) |
| J | Resume ignores the existing epoch | killed (1 failed) |

### Commands and results

| Command | Result |
|---|---|
| `npx prettier --check` on the changed files | pass |
| `npm run typecheck` | pass |
| `LINT_BASE=587fd104 npm run lint:changed` | pass (14 files) |
| `npx vitest run` on lib, app, onboarding, account, from the repo root, `--maxWorkers=2` | 38 files, 348 tests passed |
| `heavy.sh`: `npm run build`, `npm run check:bundle` | pass, 5.54 KB headroom |
| `wipe-epoch.spec.ts`, desktop-chromium (load 8.06) | 4 passed |
| `wipe-epoch.spec.ts`, iphone-webkit (load 7.47) | 4 passed |
| Throwaway button probe, desktop-chromium | click and Enter passed |
| Throwaway button probe, iphone-webkit | click passed, Enter failed (R-2) |

`wipe-xtab` and `sw-and-signout` were not rerun in this round; the task did not ask for them.

### Merge with `Kav1n/feat-fitness-nutrition-app` (90f587f0)

Rerun against `84307aa3`: the same two conflicts in `OnboardingPage.tsx`, and everything else, including
`navStack.ts`, auto-merges. The resolution above is unchanged.
