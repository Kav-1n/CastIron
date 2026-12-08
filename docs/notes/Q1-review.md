# Q1 review — E2E journeys (`Kav1n/q1-journeys` @ `9b75807`)

Reviewer: worker task_1892a0354aef (claude-sonnet, high). Date: 2026-12-08. Worktree `ch1-charts`, branch
`Kav1n/q1-review`, E2E port 4990. Nothing but this file is committed; both probes were reverted (`git diff` clean).

## Verdict: **FIX NEEDED** (0 blocker, 6 major, 9 minor, 7 nit)

The journeys are sound and green: every run I did passed, the helpers meet the spec, the allowed paths are respected, the
three fixmes are the approved ones, and both break-and-revert probes failed as they should. No blocker. FIX NEEDED is
about the gap between what the titles and the coverage matrix claim and what the bodies assert (majors 1-3), and about
the spec §6 determinism rule (major 4), which most journeys do not follow. All six majors are test-side or note-side
fixes; none needs app code. Majors 4-6 could instead be accepted by the coordinator as follow-ups if merging soon
matters more (see "Merge advice" at the end).

## Issues (most severe first; line numbers are at `9b75807`)

### Major

**M1. Matrix over-claims on Must stories (note `docs/notes/Q1.md` §3).** The "Q1 journey" cell names a journey whose
tests do not assert the story, and the gap column says "None":
- `PG-8` (M): `programs-progression.spec.ts:15` tags `[PG-8]` and `[TR-9]` but nothing in the body asserts either
  (grep: no equipment-fitting or active-workout step). PG-8 is covered by existing specs only.
- `WB-3`, `WB-4`, `WB-5` (M): row says `settings-wellbeing.spec.ts`; that file has no step for them (title tags WB-1, WB-2,
  WB-6, PL-8, TR-11; no helpline/under-18/crisis text anywhere in the file). They are in `e2e/wellbeing-wellbeing.spec.ts`
  and `e2e/checkin-states.spec.ts` only.
- `TD-3` (M): "covers all sync states explicitly" — `account-sync.spec.ts` asserts Local only, Synced, and
  Offline/Retrying (lines 132-211). "Syncing" and "Needs attention" are never asserted (the file header at line 17 area
  mentions a syncing state that is not tested).
- `TG-4` (M) "indirect" and `TG-7` (S) "if feasible ... or covered by checkin-flow" are hedges, not coverage statements.

Fix: correct those cells to name the spec that really asserts the story (or "existing E2E only"), or add the assertion.

**M2. `progress-body.spec.ts:123-133` — BD-3/AC-3 "photo never in any sync push" is not asserted.** `pushBodies` is only
checked for `length > 0`; no payload is inspected and no upload request is looked for. The photo ZIP assertion only checks
the file name. The title and matrix claim a privacy guarantee the test cannot fail on. Fix: record every non-GET request
made while signed in, assert none carries more than a small bound or an image content type (sync bodies are E2EE, so a
size bound against the JPEG fixture plus "no request to a media/upload path" is enough), and open the ZIP to check it
contains the photo entry. On WebKit (107-112) the branch only checks the empty state (K30, documented; fine).

**M3. `training-session.spec.ts:274-284` — TR-13 "edit times moves the session in history and on Progress" is not asserted.**
The step only checks that "90 kg" is visible on the exercise page; the new date is never checked. Related weak spots:
PR-1 (`toContainText(/Strength Score/)` and "Chest" visible, no change asserted), PR-8/TR-15 (`toBeVisible` of test ids
only), vacuous `expect(atLocalHour(...)).toBeGreaterThan(0)` at line 301 (nit). Fix: after editing the start time assert
the history row's new date/time text and that Progress's recent-sessions list shows it.

**M4. Determinism rule (spec §6, check 3): `page.clock` + `timezoneId` pinned in only 4 of 13 journeys.** Only
`check-in`, `programs-progression`, `recipes-meals`, `training-session` install the clock and pin UTC. These use the real
clock and the machine time zone with Node-side `localDay()` seeds and date-dependent assertions (a midnight or
time-zone flake, and the browser/Node day can differ): `food-logging` (seeds, week strip, "3 of 30 days logged", copy
yesterday), `onboarding-targets`, `barcode-scan` (line 36 also has the hardcoded `localhost:4963` fallback),
`offline`, `progress-body`, `settings-wellbeing`, `account-sync`, `data-portability`, `privacy-no-third-party`.
`onboarding-targets.spec.ts:15,95` also asserts the "<2 min" onboarding budget with wall-clock `Date.now()` around 8 axe
runs; this is load-sensitive (server load was 25-38 during my runs). Fix: add the same
`test.use({ timezoneId: 'UTC' })` + `installClock` as the four compliant files, at minimum in `food-logging`,
`progress-body`, `settings-wellbeing`; for the "<2 min" check, use `page.clock` or drop the wall-clock assertion and keep
the step count.

**M5. `account-sync.spec.ts:33` (and :247) — console allowance scoped to the whole test, not device B.**
`test.use({ allowedConsoleErrors: OFFLINE_ALLOWANCE })` applies to devices A and C, which never go offline. The patterns
(`ERR_INTERNET_DISCONNECTED` / WebKit internal error on `/api/`, `/data/`, `assets/*.js`; 401 limited to `/api/sync/`)
can hide a real asset or API failure on A or C. Fix: allow the pattern only for device B's `newDevice({ allowedConsoleErrors })`
and only inside the offline step.

**M6. `data-portability.spec.ts:167-177` — on WebKit the JSON "export" is not the app's.** The file is synthesised with
`buildCastironExportFile` and imported, so the DP-1 export -> DP-2 import round trip is proven on desktop-chromium only
(documented? the note does not say so). JSON import while signed in (spec) is not exercised (CSV import is); only a Strong
CSV (no Hevy); restore asserts only diary + weight, not water or settings. Fix: on WebKit read the app's saved file via the
visible "Saved castiron-export-….json" path if reachable, or say so plainly in the note and the title; add water/settings
to the restore assertion.

### Minor

- **m1. `privacy-no-third-party.spec.ts:126` and `:184`:** `collectExternalResourceOrigins(page, appOrigin)` reads
  performance entries of the last page only (entries reset on each `page.goto`), so the second check covers one screen,
  not the journey (spec deliverable 5 asks for both signals over the journey). Fix: collect after each navigation, or
  install an init script that records `PerformanceObserver` entries into `sessionStorage`.
- **m2. `privacy-no-third-party.spec.ts` has no `expectNoAxeViolations`** (0 calls) although it visits Today, Food,
  Settings, Train, Progress, Data. Onboarding in Test 1 is "Skip setup" only. Both tests use `serviceWorkers: 'block'`
  (line 14), so service-worker-originated traffic is not audited here (the smoke spec covers it).
- **m3. Selectors by CSS where a role works:** `support/accounts.ts:60` `locator('span.font-bold')` (recovery-kit words);
  `programs-progression.spec.ts:67-69,89` `input[type="checkbox"][aria-label^="Complete Set"]` -> use
  `getByRole('checkbox', { name: /^Complete Set/ })`; `recipes-meals.ts:180` `locator('button')`;
  `progress-body.ts:119` `input[type=file]` (acceptable for file inputs); `locator('label')` filters at
  `accounts.ts:182,191,214`, `onboarding-targets.spec.ts:33`, `privacy-no-third-party.spec.ts:52`,
  `programs-progression.spec.ts:37`, `settings-wellbeing.spec.ts:94,154`; `food-logging.spec.ts:175` `.check({ force: true })`
  (force bypasses actionability; give a reason or use the real control). About 35 `getByTestId` uses (nutrition-card,
  water-panel, macro-summary, scan-result, …): I checked that all are app-provided `data-testid` on role-less divs, so
  they are mostly justified.
- **m4. Non-retrying branching:** `programs-progression.spec.ts:58,129` `if ((await weightInputs.count()) > 0)`;
  `barcode-scan.spec.ts:81-83,112-114` `isVisible()` + `.click().catch(() => undefined)`. Branch on the project
  (`isMobile`/`browserName`) instead.
- **m5. `barcode-scan.spec.ts:131-133`:** `disableRules: ['landmark-one-main', 'page-has-heading-one']` at width >= 1024
  with no justification comment at the call site (`support/test.ts` requires one).
- **m6. `settings-wellbeing.spec.ts:103-119`:** `not.toContainText(/kcal/)` on Food/Progress without a positive content
  anchor first (can pass before the page has loaded). Share card is checked by PNG magic bytes only. `[WB-1]` is in the
  title; the matching assertion is in `food-logging` (neutral wording), not here.
- **m7. `offline.spec.ts:63`:** `expect(typeof reloadedForControl).toBe('boolean')` is vacuous; the note does not record
  whether the service worker claimed the first load (spec asks to record it). The offline banner is checked only after
  navigating to `/account/signin`.
- **m8. `programs-progression.spec.ts` PG-6** asserts the pause banner and resume, not that a later bump is suppressed;
  the three `setFixedTime` jumps skip days and only one session is completed.
- **m9. Axe coverage:** counts per file: account-sync 1, barcode-scan 1, check-in 1, data-portability 1, food-logging 2,
  offline 2, onboarding-targets 8, **privacy 0**, programs-progression 2, progress-body 3, recipes-meals 2,
  settings-wellbeing 2, training-session 4. Main screens without axe in a journey that visits them: Today in
  account-sync/data-portability/privacy; Food and Train in privacy. `account-sync` axes only once (`:243`).

### Nit

- n1. `check-in.spec.ts:77` `checkInDate.getDay()` should be `getUTCDay()` (the file pins UTC).
- n2. `account-sync.spec.ts:206-207` `setOffline(true); setOffline(false)` back-to-back is a no-op; convergence is compared by
  ids only via direct IndexedDB reads (`readStoreIds`, 80-109, 155, 213).
- n3. `data-portability.spec.ts:293` dynamic `await import('../support/accounts')`; direct read-only IndexedDB poll of
  `meta/catalog` (221-255).
- n4. Hardcoded `localhost:4963` fallback in `barcode-scan.spec.ts:36` and `privacy-no-third-party.spec.ts:21` (use
  `testInfo.project.use.baseURL`, which is always set).
- n5. `onboarding-targets.spec.ts` does not assert numeric formula values (TG-1) and the `Start ` button check is generic.
- n6. `docs/notes/Q1.md` inaccuracies: Q1-BUG-1 is at `training-session.spec.ts:307` (note says 306); the helper API lists
  `DeviceSession` as `{context, page, allowErrors, verify, close}` and a `storageState` option, but the code has
  `{context, page, watch, slot, verify, close}` and no `storageState`.
- n7. `waitForLoadState('networkidle')` is used widely. It is not a fixed sleep and passes the rule, but it is the weakest
  wait; prefer a visible-content assertion where one exists.

## Check results

### 1. Allowed paths — PASS
`git diff --name-status 49e386b...9b75807`: 20 files, all Added: `docs/notes/Q1.md`, 13 journeys,
`e2e/support/{accounts,camera,devices,journey,network,records}.ts`. No existing support file modified
(`test.ts`, `client-ip.ts`, `seed.ts`, `perf-budget.ts` untouched), `playwright.config.ts` unchanged,
`package-lock.json` unchanged.

### 2. Coverage matrix — PASS with M1
The note's 94 rows equal the 94 Must/Should stories of PRD §6 (74 M + 20 S; ID sets diff-identical, my count from
`docs/PRD.md` §6.1-6.13). All 13 journeys of spec deliverable 3 exist; the privacy journey is deliverable 5. TD-4 is
correctly "pending UI-refresh". Must stories with no Q1 journey carry a stated reason (existing spec named): ON-4, TR-2,
TR-5, TR-6, TR-8, PG-1, AC-5, PL-2..PL-5, PL-9, TG-5 — plausible, not re-verified one by one.

Spot-check of 14 rows against test titles and bodies:

| Story | Journey / test title | What the body asserts | Result |
|---|---|---|---|
| TD-3 | account-sync `[TD-3]` | Local only -> Synced -> Offline/Retrying -> Synced via `waitForSyncStatus` | partial (no Syncing / Needs attention) — M1 |
| FD-10 | recipes-meals step at `:143` | under `page.clock`, time-of-day Smart Recents rank the foods logged at that hour first | OK |
| TG-3 | check-in step at `:100` | Keep current leaves Today at 2,200 kcal; Undo, then Accept | OK |
| PR-4 | food-logging `[PR-4]` | "3 of 30 days logged" on Progress nutrition | OK (needs pinned clock, M4) |
| NU-9 | food-logging step at `:91` (`NU-1, NU-2 & NU-9`) | week strip counts 7 links | OK, shallow |
| PL-1 | offline `[PL-1]` | SW controls page, logging works offline, banner only on network action | OK (m7) |
| DP-3 | data-portability step at `:214` | signed-in Strong CSV import reaches History, Progress and a second device | OK |
| BD-3 | progress-body `[BD-3]` | photo stored device-only (Chromium); sync push inspected only for `length > 0` | **FAIL** — M2 |
| PG-4 | programs-progression step at `:47` (`PG-4 & TR-3`) | complete Upper A sets at top of range, next Upper A suggests and applies progression | OK |
| PG-8 | programs-progression `[PG-8]` | nothing asserts it | **FAIL** — M1 |
| TR-14 | training-session step at `:187` | bench rest changed 2:00 -> 1:00 on the exercise card | OK |
| TR-13 | training-session `[TR-13]` | only "90 kg" visible, no date move | **FAIL** — M3 |
| WB-2 | settings-wellbeing `[WB-2]` | Numbers-light hides energy/weight on Today, Food, Progress, Check-in, share card | OK |
| WB-3/4/5 | matrix names settings-wellbeing | not present in file | **FAIL** — M1 |

### 3. Test quality
- No `waitForTimeout` or fixed sleeps in `e2e/journeys` or `e2e/support` (grep), retries 0 and workers 2 in
  `playwright.config.ts`: PASS.
- `test.slow()`/`setTimeout`: 240 s at `account-sync:116`, `data-portability:118`, `programs-progression:19`
  (approved deviation, recorded in the note); 120 s at `food-logging:25`, `training-session:26`; every other long
  journey uses `test.slow()`; all carry a reason comment: PASS.
- Sync waited for through the visible sync status (`waitForSyncStatus`): PASS.
- Selectors/web-first assertions: mostly PASS; violations are m3/m4 above.
- Clock/timezone: M4.

### 4. Helpers — PASS
`newDevice()` (`support/journey.ts` + `devices.ts`) passes the project options explicitly (comment cites Playwright 1.65.2 not
inheriting them), uses `clientIpHeaders(testInfo)(slot)` (slot >= 1 for extra devices, 0 for the main page), calls
`watchConsoleErrors` plus an init script for CSP `securitypolicyviolation`, and `verify()` asserts both lists empty, also at
close/teardown. `uniqueCredentials` uses project, workerIndex, repeatEachIndex and 4 random bytes, checked via the
username-availability call; accounts are created through the UI; seeding goes through the UI, `seedRecords` or the DP-2
import (no raw IndexedDB writes; the IndexedDB reads in data-portability and account-sync are read-only). `installNetworkGuard`
counts hits via the `off` counter and aborts every non-app origin, recording it in `unexpectedExternal`
(`blockAllExternal` also aborts Open Food Facts).

### 5. Console allowances — PASS with M5
Only two files set `allowedConsoleErrors`: `account-sync` (two patterns, reasons in comments, listed in note §6; scope too
wide, M5) and `offline` (one pattern, `/api/health` only; narrow). Neither hides an app error I could identify.

### 6. Axe
See m9 for counts; privacy has none (m2).

### 7. No third-party traffic (deliverable 5)
Test 1 (denied): asserts `guard.unexpectedExternal`, `guard.externalOrigins`, `guard.off.all() === 0` (all three come from
`context.on('request')` via the route guard) and the performance resource entries — the last only for the final page (m1).
Test 2 (consented): only the two OFF hosts, stubbed, with hit counts. Zero-hit failure when a service worker is allowed:
present in barcode-scan and offline; privacy blocks service workers (m2).

### 8. Fixmes — PASS
Exactly three `test.fixme`, each with a comment: `privacy-no-third-party.spec.ts:24` (Test 1, `browserName === 'webkit'`, K36),
`:135` (Test 2, `desktop-webkit`, K36), `training-session.spec.ts:307` (Q1-BUG-1). No others.
- **Q1-BUG-1 is a real app bug.** `apps/web/src/features/training/components/ActiveWorkoutBar.tsx:250-271` has
  `aria-label="Subtract 15 seconds from rest timer"` / `"Add 15 seconds to rest timer"` with visible text `−15s` / `+15s`:
  WCAG 2.5.3 label-in-name violation (axe `label-content-name-mismatch`). Owner UI-refresh A. The test is a legitimate
  guard. The bug entry has the spec's fields.
- **K36** is a real app/browser interaction (WebKit aborts background lazy chunk imports on rapid cross-route navigations
  and emits `Importing a module script failed`), already in `docs/KNOWN_ISSUES.md`; A's `quietLazy` is the fix. Whichever of
  Q1 and A merges second removes the three fixmes. The 18 skipped tests = 9 (Q1-BUG-1: 1 test x 3 projects x 3 repeats)
  + 9 (K36: Test 1 on iphone-webkit and desktop-webkit, Test 2 on desktop-webkit, x 3 repeats).

### 9. Break-and-revert probes (desktop-chromium, `--workers=1 --trace=off`; `git diff` clean afterwards)
- **(a)** `food-logging.spec.ts:85` `'1,621'` -> `'1,622'` (Today remaining after logging). Load 32.2. **Failed** at
  `food-logging.spec.ts:85:24` in step "TD-1: Today remaining calories and protein update live after logging":
  `Expected substring: "1,622"` / `Received string: "1,621kcal leftShow remainingProtein13 / 140 g127 g left…"`. Run 18.5 s.
- **(b)** inserted into the consent-denied test (after the `/welcome` URL check, line 37); each failed:

| Injected request | Check that caught it | Failure lines |
|---|---|---|
| `fetch('https://example.com/probe')` | **CSP/console guard only.** The origin list did not see it: `guard.unexpectedExternal` stayed empty because the CSP blocks before Playwright's request event. | `Error: CSP console errors detected` ... `Connecting to 'https://example.com/probe' violates the following Content Security Policy directive: "connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org"` |
| `new Image().src = 'https://example.com/probe.png'` | **Both.** | `privacy-no-third-party.spec.ts:123:36` `expect(guard.unexpectedExternal).toEqual([])` received `["https://example.com/probe.png"]`; plus `CSP console errors detected` (`Loading the image ... violates ... img-src 'self' data: blob:`) |
| `fetch('https://world.openfoodfacts.org/probe')` (a host the CSP **allows**) | **The origin list** (and, as a side effect of the abort, the console guard). | `privacy-no-third-party.spec.ts:123:36` received `["https://world.openfoodfacts.org/probe"]`; `Unexpected console errors or page errors` with `Failed to load resource: net::ERR_FAILED (https://world.openfoodfacts.org/probe:0)` |

  So the test's own origin list matters: it is what catches a request the CSP allows (the two OFF hosts), and the CSP guard is
  what catches a fetch the CSP blocks before it reaches the network. Neither alone covers both cases; the combination does.
  Loads 31.9 / 36.3 / 38.3.

### 10. Runs (single spec, `--workers=1 --trace=off`, port 4990, `nice -n 10`; load average 1 min at start -> end)

| Project | Spec | Result | Time | Load |
|---|---|---|---|---|
| desktop-chromium | account-sync | 1 passed | 31.4 s | 25.3 -> 23.7 |
| desktop-chromium | data-portability | 1 passed | 30.5 s | 23.7 -> 24.3 |
| desktop-chromium | training-session | 1 passed, 1 skipped (Q1-BUG-1) | 23.5 s | 24.3 -> 24.2 |
| desktop-chromium | privacy-no-third-party | 2 passed | 23.7 s | 24.2 -> 25.4 |
| iphone-webkit | food-logging | 1 passed | 32.6 s | 25.4 -> 24.4 |
| iphone-webkit | offline | 1 passed | 46.7 s | 24.4 -> 30.2 |
| iphone-webkit | programs-progression | 1 passed (20dab6c) | 1.8 min | 30.2 -> 33.6 |

No failures, so no reruns. (Playwright reports only 1 test on iphone-webkit programs-progression; no skips there.)

### 11. Author's gates
- **20dab6c fix: OK.** After each "Done & ✓" the spec awaits the keypad hidden and then
  `benchUnchecked` `toHaveCount(count - i - 1)`. That waits for the persisted state (the checkbox's label and checked state
  come from the liveQuery over stored sets), not for a UI-local flag, and the locator (unchecked "Complete Set…" boxes inside
  the bench region) counts what its name says. It removes the race. Remaining nit: it still locates with a CSS attribute
  (m3) and branches on `count() > 0` (m4).
- Ticket 149 (7e1263b): 2 failures, both programs-progression iphone-webkit; fixed in 20dab6c — consistent with my read of
  the diff. Ticket 143 33.4 min / 3 repeats and ticket 149 21.7 min (~7.2 min per repeat) are as the note states.
- **Ticket 155 (20dab6c final gate): still waiting in the heavy queue (3rd in line since 15:20:33 UTC; both slots held by
  other jobs) at 15:34 UTC, so I could not check it.** The coordinator should check, before merging: 0 failed, 0 flaky,
  135 tests with 18 skipped (9 Q1-BUG-1 + 9 K36), 117 passed, and wall time per repeat within the 30-minute budget.

## Suggested fix order
1. Correct the matrix cells (M1) and the two note inaccuracies (n6).
2. Add the missing assertions (M2, M3) and narrow the allowance (M5).
3. Pin clock + `timezoneId` in the nine other journeys, starting with `food-logging`, `progress-body`, `settings-wellbeing`
   (M4); fix the wall-clock "<2 min" check.
4. Say plainly in the note and the title that the WebKit DP-1 export is synthesised, or read the app's file (M6).
5. Minors/nits as time allows.

## Merge advice
Everything is green and the app side is untouched, so merging is safe from a regression standpoint. If the coordinator
prefers to merge now, I would accept M4-M6 and all minors as follow-ups but still require M1-M3, because those are
claims in the shipped matrix and test titles that the tests cannot fail on. Ticket 155 must be checked first.
