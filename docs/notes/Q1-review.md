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

---

## Re-review 1 (2a2bf85)

Reviewed: author's Fix Round 1, code `8f3446f`, note `2a2bf85` (base still `49e386b`; `package-lock.json` unchanged, no `npm ci`).
`Kav1n/q1-review` = first review `8fe1daa` + merge `c8ccf8d` of `2a2bf85`; `npm run build` once (OK). The integration merge
`0ec773f` was not merged, as instructed. Port 4990. Server load average was 26-50 throughout.

### Verdict: **PASS** (0 blocker, 0 major, 1 new minor, 4 new nits)

All six majors are fixed or narrowed acceptably, the minors and nits are fixed or deferred with reasons I accept, the rules of
the first review still hold, every probe fails on the line it should, and 7 of 8 first runs passed (the one iphone-webkit
failure passed on its single rerun; it is a load flake with a real but small hardening need, N1). The new items below do not
block merge.

### Status of every item

| Item | Author's claim | My finding (file:line at the Q1 tip) | Status |
|---|---|---|---|
| M1 matrix over-claims | fixed | Matrix rows now: `PG-8`, `WB-3`, `WB-4`, `WB-5`, `TG-4`, `TG-7` say "existing E2E only" (note rows 123, 126, 149, 182-184); I confirmed the cited tests exist and carry the tags (`training-library-gyms` ×2 and `training-programs` ×2 `[PG-8]`; `wellbeing-wellbeing` `[WB-3]` `:144`, `[WB-4]`, `[WB-5]` ×3; `checkin-states` `[WB-4]`, `[WB-5]`; `targets-editor` `[TG-4]` ×2; `checkin-flow` `[TG-7]` ×2). `[PG-8]`/`[TR-9]` removed from `programs-progression.spec.ts:15`; `[WB-1]` removed from `settings-wellbeing.spec.ts` title and kept in `food-logging.spec.ts:24,150`. `TD-3` row (note row 98) names the four asserted badge states (`account-sync.spec.ts:132,136,179,244`). `Needs attention` is E2E in `e2e/shell.spec.ts:784,826`; `Syncing` is unit only (`ui/components.test.tsx:363`). | **Fixed** (nit N4: "all 5 states" mixes E2E and unit) |
| M2 BD-3 push not inspected | fixed | `progress-body.spec.ts:127-170`: every non-GET request while signed in is captured; asserts path not `/upload\|photo\|media\|image/`, content type not `image/` or multipart, and body below the JPEG size (14,182 B). ZIP opened with `unzipSync` (`:176-186`): `photos.json` and a `.jpg` entry over 1000 B. `fflate` is in `apps/web/package.json:26`. My probe (below) trips the size bound. | **Fixed** (nit N3: size bound is relative to a 9 KB sync push) |
| M3 TR-13 and weak steps | fixed | `training-session.spec.ts`: PR-1 chest score before/after (`:163-168`, `:267-269`); TR-15 comparison text (`:239-241`); PR-8 readiness data table (`:253-260`); TR-13 moves the workout to Dec 1, asserts the history row and the Progress `Sessions` grid row with `Dec 1, 2026` and `111 kg` (`:299-318`); vacuous `atLocalHour` assert removed. | **Fixed** (nit N2: `afterChestScore` read without a retrying wait) |
| M4 clock/timezone | fixed | `timezoneId: 'UTC'` in all 13 journeys (grep -L finds none missing). `installClock` in food-logging, onboarding-targets, privacy (both tests), settings-wellbeing, training-session; `page.clock.install` already in check-in, programs-progression, recipes-meals = 8. Five keep the real clock with a reason comment and `browserUtcDay(page)`: progress-body, account-sync, data-portability (E2EE sync against the live server's clock), offline (service worker lifecycle), barcode-scan (fake camera frames). Reasons are plausible; the cost is a midnight-UTC rollover window (nit N5). Onboarding budget now `expectWithinBudget` + `startLoadSample` (K54) with the axe time subtracted (`onboarding-targets.spec.ts:7,22-29`); passed 9.5 s here. | **Fixed** (the 5 real-clock journeys acceptable) |
| M5 console allowance scope | fixed | No `allowedConsoleErrors` on devices A and C (`account-sync.spec.ts:33` block removed; `:140` comment). `DeviceSession.withAllowedErrors` (`support/devices.ts:160-174`) checks zero errors before the block, runs it, then checks only that block's errors against the patterns. Used twice, both on device B: offline step `:169`, post-revoke 401 `:241`. Only other allowance in the suite is `offline.spec.ts:16` (single `/api/health` pattern, unchanged, narrow). My probe (a console error on device A) fails. | **Fixed** |
| M6 WebKit DP-1 export synthesised | narrowed | Title and note say Chromium proves the real export-to-import round trip, WebKit restores a synthetic `buildCastironExportFile` backup (`data-portability.spec.ts:113,23-30`); restore now also asserts 500 ml water and the kJ unit (`:213-214`, seeded `:128-130`). JSON import while signed in is still not exercised (CSV is). The existing `e2e/data-portability.spec.ts` covers JSON export and import on all projects. | **Acceptable for merge** |
| m1 origins only for last page | fixed | `support/network.ts` `installResourceOriginTracker` (init script, `PerformanceObserver` to `sessionStorage`); `collectExternalResourceOrigins` merges it; `privacy-no-third-party.spec.ts:40-46` records after every screen in both tests. | **Fixed** |
| m2 privacy had no axe | fixed | 4 scans (`:59,68,131,138`: Today, Privacy, Progress, Data). Probe b shows the scan's CSP check catches a violation early. | **Fixed** |
| m3 CSS selectors | fixed where a role works | `programs-progression.spec.ts:68,88` now `getByRole('checkbox', { name: /^Complete Set/ })`; `food-logging.spec.ts:176` force-check has a reason comment; `locator('label')` (8 uses) and `input[type="file"]` kept as explained. Still present: `support/accounts.ts:60` `span.font-bold`, `recipes-meals.spec.ts:180` `locator('button')` (nit N3b). | **Fixed except 2 nits** |
| m4 non-retrying branches | fixed | `isMobile` fixture in `programs-progression.spec.ts:19,57,129`; both `manualBtn`/`isVisible()` branches gone from `barcode-scan.spec.ts` (`:81,107`). | **Fixed** |
| m5 axe disableRules comment | fixed | Comment at `barcode-scan.spec.ts:125`. | **Fixed** |
| m6 negative assertions | fixed | Positive anchors added before the `not.toContainText` checks (`settings-wellbeing.spec.ts:114-117,123`); PNG header, IHDR size (≥400), IDAT/IEND checked (`:153-160`). Pixel content stays in `share.test.ts`; acceptable. | **Fixed** |
| m7 offline vacuous check | fixed | Real `navigator.serviceWorker.controller !== null` assertion and an `sw-first-load` annotation (`offline.spec.ts:67-72`). | **Fixed** |
| m8 PG-6 | narrowed | Title, step and matrix say the pause banner and the Exercise Detail "Resume progression" switch (`programs-progression.spec.ts:139-155`); bump suppression stays in `b6b1-integration`/`training-programs`. | **Acceptable** |
| m9 axe on Today in account-sync/data-portability | partial | Today is scanned in onboarding-targets, training-session, settings-wellbeing and privacy; account-sync and data-portability keep one scan each. Axe counts now: account-sync 1, barcode 1, check-in 1, data-portability 1, food-logging 2, offline 2, onboarding 9, privacy 4, programs 2, progress-body 3, recipes 2, settings 2, training 4. | **Acceptable** |
| n1, n2, n4, n6 | fixed | `check-in.spec.ts:77` `getUTCDay()`; no back-to-back `setOffline`; `baseURL` asserted, no `localhost:4963` fallback in either file; note §5 and §7 lines updated (`training-session.spec.ts:340` and `privacy-no-third-party.spec.ts:31,164` match the code). | **Fixed** |
| n3, n5, n7 | deferred | Dynamic import and read-only `meta/catalog` poll; no numeric formula assert in onboarding (unit tests do it); `networkidle` always paired with a visible assertion. None affects correctness. | **Accepted** |

### Rules from the first review

- Allowed paths: `git diff --name-status 49e386b...2a2bf85`: 20 files, all Added (journeys, `docs/notes/Q1.md`, six new support files). No
  existing support file, `playwright.config.ts` or `package-lock.json` changed. PASS.
- Fixmes: exactly three (`privacy-no-third-party.spec.ts:31`, `:164`; `training-session.spec.ts:340`), each commented. PASS.
- No `waitForTimeout`, sleeps or retries in journeys or helpers (grep). Timeouts: 240 s in account-sync `:116`, data-portability `:120`,
  programs-progression `:20` (approved), 120 s in food-logging `:28` and training-session `:25`, the rest `test.slow()`, all with comments. PASS.
- Console allowances: none on devices A or C; B's two are scoped blocks with comments; offline's single `/api/health` pattern. PASS.
- Selectors: role and name except the residual items in m3. 36 `getByTestId` uses (unchanged, app-provided ids). PASS.

### Matrix spot-check (16 rows)

| Story | Matrix cell now | Evidence | Result |
|---|---|---|---|
| PG-8 | existing E2E only | `training-programs.spec.ts:98,294` `[PG-8]`; not in the journey title | OK |
| WB-3 | existing E2E only | `wellbeing-wellbeing.spec.ts:144` | OK |
| WB-4 | existing E2E only | `wellbeing-wellbeing` and `checkin-states` tagged | OK |
| WB-5 | existing E2E only | `wellbeing-wellbeing` ×3, `checkin-states` | OK |
| TD-3 | account-sync + shell + unit | four states in `account-sync.spec.ts`; Needs attention `shell.spec.ts:784`; Syncing unit only | OK (N4) |
| TG-4 / TG-7 | existing E2E only | `targets-editor` ×2, `checkin-flow` ×2 | OK |
| TR-13 | training-session | history row and Sessions grid assert Dec 1 (`:299-318`) | OK |
| PR-1 | training-session | chest score rises (`:267-269`) | OK |
| PR-8 | training-session | readiness data table (`:253-260`) | OK |
| TR-15 | training-session | comparison text (`:239-241`) | OK |
| BD-3 | progress-body | non-GET size/path/MIME and ZIP checks | OK |
| PG-6 | programs-progression (narrowed) | banner and Resume progression (`:139-155`) | OK |
| WB-1 | food-logging | calm over-target wording step `:150` | OK |
| DP-1 | progress-body ZIP, data-portability (Chromium real, WebKit synthetic), privacy | titles and bodies match | OK |
| PL-1 | barcode, offline, privacy | SW control now asserted | OK |
| WB-2 | settings-wellbeing | anchored negatives; PNG check | OK |

The matrix still has 94 rows (ID sets identical to PRD §6, 74 M + 20 S).

### New issues

| # | Severity | Where | Evidence | Suggested fix |
|---|---|---|---|---|
| N1 | minor | `account-sync.spec.ts:222-225` | `iphone-webkit` run at load 38-50 failed once: `toBeChecked` on device B's `Mark Set 1 incomplete, Barbell Bench Press` timed out after 20 s (element not found), line 224. Rerun alone at load 37 passed (1.3 min). This step is unchanged by the fix round. | After `Resume workout`, wait for device B's workout page and its sync (`waitForOutboxDrained`/sync status) before the checkbox, or raise that one timeout to 30 s with a reason comment. The author's gate (repeat-each 3) shows whether it recurs. |
| N2 | nit | `training-session.spec.ts:267-269` | `afterChestScore` comes from a one-shot `textContent()` right after the heading is visible. | `await expect(chestGroup).toContainText(/\d+/)` first, or `expect.poll`. |
| N3 | nit | `progress-body.spec.ts:166-170`; `support/accounts.ts:60`; `recipes-meals.spec.ts:180` | The size bound compares sync pushes (9,082 B) with the JPEG (14,182 B): fine today, loose if the seed grows. CSS selectors `span.font-bold` and `locator('button')` remain. | Keep; replace the two CSS selectors when touched. |
| N4 | nit | note row 98 | "cover all 5 states" mixes E2E and unit tests; `Syncing` has no E2E. | Say "Syncing is unit-tested". |
| N5 | nit | five real-clock journeys | `browserUtcDay` is computed once; a run crossing 00:00 UTC could see a different day in the server-side data. Window is minutes per day. | Accept. |

### Break-and-revert probes (desktop-chromium, `--workers=1 --trace=off`; script `.shots/Q1-review/probe2.sh`; `git status`/`git diff` clean afterwards)

| Probe | Load (1 min) | Result and failing lines |
|---|---|---|
| (a) `food-logging.spec.ts:88` `'1,621'` -> `'1,622'` | 38.9 | **Failed** at `food-logging.spec.ts:88:24` (step TD-1): `Expected substring: "1,622"`, `Received string: "1,621kcal leftShow remainingProtein13 / 140 g127 g left…"` |
| (b1) `fetch('https://example.com/probe')` after the `/welcome` check in the consent-denied test | 35.9 | **Failed**, caught by the CSP and console guard only: `Error: securitypolicyviolation events detected` at `privacy-no-third-party.spec.ts:60` (the new axe scan's CSP check), then `Error: CSP console errors detected` with `Connecting to 'https://example.com/probe' violates ... connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org` |
| (b2) injected `<img src="https://example.com/probe.png">` | 34.0 | **Failed**, CSP guard first: `securitypolicyviolation events detected` ... `"img-src blocked https://example.com/probe.png"` at `support/test.ts:137` via `privacy-no-third-party.spec.ts:60`; `CSP console errors detected` (`Loading the image ... violates ... img-src 'self' data: blob:`). The origin list was not reached because the new axe scan fails first; in the first review the same image was also caught by `guard.unexpectedExternal`. |
| (b3) `fetch('https://world.openfoodfacts.org/probe')`, a host the CSP allows | 34.2 | **Failed**, caught by the test's own origin list: `privacy-no-third-party.spec.ts:152:36` `expect(guard.unexpectedExternal).toEqual([])` received `["https://world.openfoodfacts.org/probe"]`, plus `Unexpected console errors or page errors` (`Failed to load resource: net::ERR_FAILED (https://world.openfoodfacts.org/probe:0)`). So the origin list catches what the CSP allows; the CSP guard catches what the CSP blocks. |
| (M2) in-page `POST /api/sync/probe-big` with 30,000 B body while signed in | 37.3 | **Failed** at `progress-body.spec.ts:169:9`: `POST /api/sync/probe-big (30000 B) must stay below photo size (14182 B)`, `Received: 30000` (plus a 404 console error) |
| (M5) `console.error('Failed to load resource: net::ERR_INTERNET_DISCONNECTED (http://localhost:4990/api/health:0)')` on device A after Synced | 39.9 | **Failed** at teardown: `Error: Unexpected console errors or page errors` ... `"console.error: Failed to load resource: net::ERR_INTERNET_DISCONNECTED (http://localhost:4990/api/health:0) (:0)"` (`support/test.ts:125`) |

### Runs (one spec per run, `--workers=1 --trace=off`, `timeout 900`; webkit under `nice -n 10`; load avg 1/5/15 at start; script `.shots/Q1-review/runs2.sh`)

| Project | Spec | Result | Time | Load at start -> end (1 min) |
|---|---|---|---|---|
| desktop-chromium | progress-body | 1 passed | 18.4 s | 26.8 -> 28.6 |
| desktop-chromium | training-session | 1 passed, 1 skipped (Q1-BUG-1) | 20.0 s | 28.6 -> 29.7 |
| desktop-chromium | account-sync | 1 passed | 25.4 s | 29.7 -> 31.8 |
| desktop-chromium | data-portability | 1 passed | 23.2 s | 31.8 -> 32.6 |
| desktop-chromium | privacy-no-third-party | 2 passed | 20.1 s | 32.6 -> 35.5 |
| iphone-webkit | data-portability (WebKit restore path) | 1 passed | 1.2 min | 35.5 -> 38.5 |
| iphone-webkit | account-sync | **1 failed** (N1, `account-sync.spec.ts:224`) | 109 s | 38.5 -> 50.0 |
| iphone-webkit | food-logging | 1 passed | 59.0 s | 50.0 -> 47.5 |
| iphone-webkit | account-sync, rerun alone | 1 passed | 1.3 min | 39.4 -> 36.9 |

No full CI and no repeat loops; the author's gate result was not needed. Final state: `git status --short` and `git diff` empty before this
note was appended.

### Merge advice

Q1 can merge on the fix tip. Watch the author's repeat-each gate for `account-sync` on iphone-webkit (N1); if it flakes there,
apply the N1 fix before merging. The three approved fixmes still come out when the second of Q1 and UI-refresh A merges.

## Re-review 2: gate-166 fixes (3bf43b5)

**VERDICT: PASS WITH NITS** (0 blocking, 0 major, 3 minor, 3 nit). Reviewed `3bf43b5` (on `8523e22`) on 2026-12-08, one build of the tip,
server load 20-34 during the runs. The commit touches only `docs/notes/Q1.md`, `e2e/journeys/offline.spec.ts` and
`e2e/journeys/privacy-no-third-party.spec.ts` (`git diff 8523e22 3bf43b5 --stat`: 80 insertions, 10 deletions). No app file, no
`e2e/support` change, no new `allowedConsoleErrors` entry, no `/sw.js` allowance, no retry; the only timeouts added are guards on new
waits (below), not a longer timeout on an existing step.

### Answers to the four questions

**1. Are the causes right? Yes for both. The fix removes the natural trigger of (1); it does not make the test immune to an overlap.**

Forced runs, each once, on the OLD specs (`git show 8523e22:e2e/journeys/<spec>` plus an injected line, run as untracked temp copies
`e2e/journeys/zz-*.spec.ts`, deleted afterwards), then the same injection into the NEW specs:

| Cause | Forcing (injected) | Old spec | New spec |
|---|---|---|---|
| (1) update check overlaps the offline switch | `navigator.serviceWorker.getRegistration().then(r => r.update()).catch(() => {})` in `page.evaluate`, right before `context.setOffline(true)` | iphone-webkit **FAIL**: `console.error: Failed to load resource: WebKit encountered an internal error (http://localhost:4969/sw.js:0)`. desktop-webkit pass, desktop-chromium pass | iphone-webkit **FAIL, same message**. desktop-webkit pass |
| (2) settings write not committed when the page is left | in `page.evaluate` just before the "Never allow" click: open `castiron` and hold a readwrite transaction on the `settings` store for 4 s, so Dexie's `getSettings()` and `put()` queue behind it | iphone-webkit **FAIL** at the deny assertion (`:108`), desktop-webkit **FAIL**, desktop-chromium **FAIL**. The page snapshot of the chromium failure shows `dialog "Look up on Open Food Facts?"` over the scan page | iphone-webkit, desktop-webkit and desktop-chromium all **pass** (the radio becomes checked after about 4 s, inside the 10 s wait) |

- (1) is confirmed as the same family as the gate failure (a `/sw.js` fetch cancelled by the offline switch, logged by WebKit on iPhone
  only), but the forced run produced the `console.error ... WebKit encountered an internal error` form, not the gate's pageerror
  `Cannot load ... due to access control checks`. Both are WebKit's log of the cancelled fetch. The new code does **not** pass the same
  forced overlap: an update check that straddles `setOffline(true)` still fails on iphone-webkit. What the fix does is remove every
  natural trigger before that point. Instrumented run of the new spec (a temp copy that logs `/sw.js` requests, once per engine):
  iphone-webkit sees three `/sw.js` page requests (first load, the post-control reload, the reconnect), desktop-webkit two (first load,
  reconnect), desktop-chromium one (a service-worker-originated request at install). In each, the startup fetch has finished (poll to 0)
  before the warm-up and before `setOffline(true)`, and the reconnect fetch is awaited before teardown. The one remaining way to overlap
  is an app-side update check that starts inside the short window between the last poll (`offline.spec.ts:102`) and
  `setOffline(true)` (`:112`); the hourly throttle (`pwa.ts` `checkForUpdate`) and the `navigator.onLine` guard keep that closed in
  this journey. The root cause stays in the app (`apps/web/src/app/pwa.ts:150-158`, `reg.update()` can be in flight when the network
  drops); with no-app-change as the rule here, that is acceptable, but record it as a follow-up under K37.
- (2) is confirmed exactly: under a slowed write the old spec shows the consent dialog; the new spec waits for the commit.

**2. Do the fixes keep the tests' worth? Yes.**

- Offline: the UPC shard is still warmed by a real scan lookup (Quick actions > "Scan barcode", fill `0011110109569`, "Cookies N' Cream"
  visible, `offline.spec.ts:78-89`), then read offline in the FD-3 step (`:146-159`, no network, shard comes from the `upc-<release>` cache).
  `controller !== null` is still asserted (`:108`); the offline steps still use `page.goto` full loads under SW control
  (`:127,147,162,171,193`), so SW-served navigation while offline stays covered. What the old code covered and the new code does not:
  two controlled full loads while still online (`/food/<today>/scan` and `/today`). The new warm-up is an SPA navigation instead; that
  lost coverage is small (a controlled online full load of those routes is covered by the reload at `:62` and by the offline loads).
- Privacy: `installNetworkGuard({ blockAllExternal: true })`, `recordOrigins()` after each step, the deny scan assertion
  (`/denied|privacy settings/i`, `:98`) and the four closing assertions (`:150-153`) are unchanged. The added `page.reload()` plus
  the re-assert of the checked radio (`:70-71`) is a stronger proof: the denial survives a full load before any scan.

**3. Can the new waits hide a real failure or hang? No hang. They cannot hide a broken service worker; one is wasteful on Chromium.**

- `waitForResponse(/sw.js).catch(() => undefined)` (`offline.spec.ts:46-48`, `:59-61`, `:204-206`): when no request comes, it is a
  silent timeout of 10 s / 10 s / 3 s, then the test continues. It does not hide an SW failure: control is asserted separately
  (`:56`, `:64-67`, `:108`). Chromium never matches these: `page.waitForResponse` does not see a service-worker-originated fetch, so on
  desktop-chromium the instrumented run logged `onFirstLoad false` and `onReconnect false` (about 13 s of dead wait per run; the
  Chromium test took 22 s against 15-20 s on WebKit). On WebKit the waits did resolve: desktop-webkit's first-load wait (`true`), iphone-webkit's post-control reload wait (`true`; it took the reload branch), and the reconnect wait on both.
- `context.on('request')` does see the service-worker fetch on Chromium (one `/sw.js` request, `serviceWorker()` set), and
  `requestfinished` drains it, so the `swInFlight` polls are not vacuous there either.
- A request that never finishes: `expect.poll(() => swInFlight.size).toBe(0)` fails after 10 s / 5 s with `expected 0, received 1`.
  It fails, it does not hang. The reconnect case is weaker: if the `online` handler runs later than 3 s, `swOnReconnect` times out and
  the poll passes at size 0 before the fetch starts, so teardown could still overlap it (it did not in any run here).

**4. Outside the rules?** Nothing. Files: the two specs and `Q1.md` only. No retry, no allowance, no app change. Timeouts added are on
new waits only (10 s / 5 s / 3 s polls and responses, `toBeChecked` 10 s and 15 s, `Saved` 10 s); no existing timeout was lengthened.

### Findings

| ID | Severity | Where | Finding and fix |
|---|---|---|---|
| R2-1 | minor | `e2e/journeys/offline.spec.ts:46-48, 59-61, 204-206` | `page.waitForResponse` never sees the service-worker fetch on Chromium: about 13 s of dead wait per run, swallowed by `.catch`. Fix: wait on the same `swInFlight`/`swSeen` state fed by `context.on('request')` (for example `expect.poll(() => swSeen)` with a short timeout), or use `context.waitForEvent('requestfinished', ...)`, so the wait works on all three engines. |
| R2-2 | minor | `e2e/journeys/offline.spec.ts:36-38` and the header `:10-11` | The guard removes natural triggers only; a forced `reg.update()` before `setOffline(true)` still fails on iphone-webkit (evidence above). Not a defect of the test, but the K37 comment in the header ("on WebKit before K37 merges ... Do not allow `/sw.js`") is now misleading about what the test guarantees. Fix: replace it with one sentence saying the test drains `/sw.js` fetches before going offline and that the app-side race stays under K37. |
| R2-3 | minor | `e2e/journeys/privacy-no-third-party.spec.ts:66-68` | The `Saved` status is transient (`PrivacySettingsSection.tsx:100-103` clears it after 1800 ms) and redundant: `toBeChecked` (`:65`, value comes from the live settings, which update on commit) plus the reload assertion (`:70-71`) already prove the write. Under load (server at 20-34 here) a 1.8 s stall between the two assertions would flake it. Fix: remove the `Saved` assertion. |
| R2-N1 | nit | `offline.spec.ts:46-48` | `swOnFirstLoad` is created before `goto` but awaited only in the `else` branch; in the reload branch it is left pending (harmless, caught). Await or drop it there. |
| R2-N2 | nit | `offline.spec.ts:77, 102, 209` | The polls have no message; a failure reads `expected 0, received 1` without saying which `/sw.js` request. Add `expect.poll(..., { message: 'a /sw.js request is still in flight' })`. |
| R2-N3 | nit | `docs/notes/Q1.md` section 11 | States the forced behaviour only for the natural race; add one line that an injected update overlap still fails on iphone-webkit (R2-2). |

None of these needs to wait for batch 14; R2-1 and R2-3 are small and can go with the next Q1 touch.

### Commands and results (on `3bf43b5`, one build)

| Command | Result |
|---|---|
| `npx prettier --check e2e/journeys/offline.spec.ts e2e/journeys/privacy-no-third-party.spec.ts` | exit 0 |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=e6d27c0dbcf89511398234d106ec2279f65ce6e4 npm run lint:changed` | exit 0 (19 files) |
| `npm run build` | exit 0 |
| `playwright test e2e/journeys/offline.spec.ts --workers=1 --retries=0 --trace=off` on iphone-webkit / desktop-webkit / desktop-chromium | 1 passed each (18.1 s / 20.9 s / 23.2 s) |
| same for `e2e/journeys/privacy-no-third-party.spec.ts` (two tests) | 2 passed each (37.2 s / 36.3 s / 28.5 s) |
| forced runs (table in question 1) | as listed; temp specs deleted, `git status --short` empty before this note |

Server load average at the start 24.5, during the runs 20-34 (`uptime`: 22.0, 25.2, 28.0 at the end). No full CI, no repeat loops;
the author's own gate evidence (`task-1859`, `task-1923`, `task-1903`) was not used.

## Re-check of the re-review 2 fixes (955fa96)

**VERDICT: PASS WITH NITS** (0 blocking, 0 major, 0 minor, 2 nit). Reviewed `git diff 3bf43b5 955fa96` (`offline.spec.ts`,
`privacy-no-third-party.spec.ts`, `Q1.md`; no app, support or allowance change, no retry).

| Finding | Fixed as meant? | Evidence |
|---|---|---|
| R2-1 dead wait on Chromium | Yes | `drainSw(prevSeen, waitForNewMs, drainTimeoutMs)` waits on context-level `swSeen`, which Chromium does fill (service-worker fetch seen by `context.on('request')`). The first-load wait passes at once because the install fetch is already counted; the Chromium offline run took 18.2 s (22.9 s total) at load 35-37, against 20.1 s (23.2 s total) at load 22 before, so the 10 s startup wait is gone |
| R2-2 stale header | Yes | `offline.spec.ts:10-11` now says the test drains `/sw.js` before going offline and after reconnecting and that the app-side race stays under K37 |
| R2-3 transient `Saved` assertion | Yes | removed; `toBeChecked` (10 s), `page.reload()` and `toBeChecked` (15 s) remain |
| R2-N1 unawaited promise | Yes | the `waitForResponse` promises are gone; the reload branch calls `drainSw(swBeforeReload, 2_000)` |
| R2-N2 poll message | Yes | the drain poll has `message: 'a /sw.js request is still in flight'` |
| R2-N3 Q1.md line | Yes | "Re-review 2 fixes" records that an injected overlap still fails on iphone-webkit |

**Can the caught waits hide a failure or add a flake?** Only the "wait for a new request" poll is caught (`.catch(() => undefined)`); it can
only swallow the absence of a request, and SW control is still asserted separately (`controller !== null`). The drain poll that follows
is not caught: a request that never finishes fails after 10 s / 5 s with the message above. It does not hang. Residual: a `/sw.js`
request that starts after the reconnect wait gives up (5 s, was 3 s) would be missed and could overlap teardown. That is the same
residual as before and narrower now; the `online` handler runs on the event, so it did not occur in any run.

Nits:
- **R3-N1** `offline.spec.ts` (the `drainSw(swBeforeReconnect, 5_000, 5_000)` call at the end): on Chromium no reconnect fetch exists in
  this journey, so the wait always burns its 5 s (2 s more than the old 3 s). Net the run is still about 8 s faster. If it matters,
  use a shorter wait or skip it on Chromium.
- **R3-N2** `Q1.md` "Re-review 2 fixes": the verification list gives the author's own numbers (E2E_PORT 4963), as before; fine, just not
  independent.

### Commands and results (on `955fa96`, one build, `E2E_PORT=4969`, `--workers=1 --retries=0 --trace=off`, `nice -n 10`)

| Command | Result |
|---|---|
| `npx prettier --check` on the two specs | exit 0 |
| `npm run build` | exit 0 |
| `offline.spec.ts` desktop-chromium | 1 passed, 18.2 s (22.9 s total), load 37 |
| `offline.spec.ts` iphone-webkit | 1 passed, 22.8 s (27.6 s total), load 36 |
| `privacy-no-third-party.spec.ts` iphone-webkit | 2 passed, 28.5 s and 7.5 s (40.0 s total), load 35 |
| `npm run typecheck` | exit 0 (so `expect.poll`'s `message` option is accepted) |

Load average 30.6 / 33.4 / 31.4 at the end. No full CI, no repeat loops; `git status --short` was empty on the detached tip.
