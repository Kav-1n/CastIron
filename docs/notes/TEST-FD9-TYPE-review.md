# TEST-FD9-TYPE review

- Reviewer: Antigravity (Orca task `task_baf7329f0c7f`, dispatch `ctx_beee2dd3e785`), 2026-12-10 from 12:11 UTC.
- Under review: `Kav1n/test-fd9-type` at `5239d2be` (`01d9db09` test, `5239d2be` note), base `92bbf9c8`
  (FIX-SEARCH-STALE tip).
- Worktree: `ui-refresh-a`, `E2E_PORT=4971`, review branch `Kav1n/test-fd9-type-review`.

**Verdict: PASS WITH NITS (blocking 0 / major 0 / minor 0 / nit 3).**

## Summary

The branch is test-only. It adds `waitForLocalFoodSearch(page)` (`e2e/support/food-search.ts:10-17`) and calls it
before every typed press of "Search Open Food Facts for …" in e2e. The helper waits for the catalog banner to hide
and then for the final local answer (results list or "No local matches" heading). The app code shows that this
answer is final once the banner is gone. The throttle test now loads the catalog before the 6 s window starts.
It keeps every assertion. All four touched specs pass in desktop-chromium and iphone-webkit. A deterministic proof
reproduces the race on the old path and shows the helper holds the press until the answer is final. The measured
margin in the throttle window is about 4.4 s. Merge fit is clean against batch 19 and all five open branches.

Three nits, none blocking:

1. **Nit, stale comment** `e2e/nutrition-off.spec.ts:203`: "The page clock only moves when told to, so the
   six-second wait is stepped, not slept." This predates the branch, but it is wrong (see check 3) and sits right
   above the code this branch rewrote. The author's own note (`docs/notes/TEST-FD9-TYPE.md:27-28`) says it
   correctly. Suggested text: "`clock.install()` keeps time flowing; the 6 s window is stepped with `runFor`."
2. **Nit, root cause in the author's note** `docs/notes/TEST-FD9-TYPE.md:13-18`: the note blames the skeleton and
   the banner together. The CI evidence (below) shows only the skeleton was up during the failed press; no banner.
   The fix is still right, because the helper's second wait covers the skeleton → results move. The note's line
   references also drift a little (throttle test given as `:206-244`, it starts at `:199`).
3. **Nit, optional hardening** of the throttle test: pin the fake clock with `pauseAt` after the scan card shows.
   It makes the 6 s window independent of host speed. The stall experiment below shows it works in both projects.

Not counted: the author's merge-fit check used pal-note `07fa1bf5` and did not check perf-k96c. I re-checked both
at their current tips; both merge clean (see Merge fit).

## Check 1: scope and rules — OK

- `git diff --stat 92bbf9c8..5239d2be`: 5 files, all test code or the note. `apps/` and the lockfile are unchanged.
- No `waitForTimeout`, no retries, no Playwright config change.
- Timeouts: the helper's 60 s banner wait and 20 s answer wait match what `openSearch` already used. The privacy
  spec's 15 s list wait is unchanged. No existing timeout was raised.
- No assertion was removed or weakened. In the throttle test the `page.goto('/scan')` became a client-side tap on
  "Scan a barcode"; every assertion is kept (`nutrition-off.spec.ts:219-243`).

## Check 2: is the helper's answer final? — Yes

- The banner is derived state. `AddFoodPage.tsx:850-856` calls `showCatalogLoadingBanner({ status,
  answeredWhileLoading: searchResult.whileLoading, … })` (`add/catalogBanner.ts`).
- `whileLoading` is captured when the search is sent (`AddFoodPage.tsx:803`) and stored with the answer in one
  `setSearchResult` call (`:818`). The re-search after the catalog is ready replaces both in one commit, so the
  banner hides in the same render that shows the final answer.
- An answer shows only when `searchResult.query === trimmed` (`:849`), so no list from an earlier query can pass
  the helper. `:644` clears a loading-time answer when the box empties.
- `catalogStatus.ts:114-128`: the status stays 'loading' until the live query resolves and never goes back from
  'ready' to 'loading'. The helper's two sequential waits are therefore safe: once the banner is hidden on a
  mounted page, it stays hidden.
- 'error' is the only status without a banner that keeps a loading-time answer. That answer is final too, because
  nothing re-runs it (`:646-648`).
- `useCatalogSearchGate.ts`: the `prepare` key changes from `undefined` to the release when the live query
  resolves, which is what triggers the re-search.
- The existing spec `food-search-catalog-ready.spec.ts` ("[FIX-SEARCH-STALE] … never shows without the loading
  banner") already proves the same-commit behaviour with a MutationObserver.

## Check 3: throttle test — OK

- Playwright 1.65.2 (`node_modules/playwright-core/types/types.d.ts:20845-20877`;
  <https://playwright.dev/docs/api/class-clock#clock-install>,
  <https://playwright.dev/docs/api/class-clock#clock-pause-at>). The `install` example says to "let the page load
  naturally. `Date.now` will progress as the timers fire". `pauseAt` says: "Once this method is called, no timers
  are fired unless runFor, fastForward, pauseAt or resume is called." So after `install()` alone, fake time flows
  with real time, and every real-time wait inside the window uses up part of the 6 s.
- Same limiter instance: `getOffLimiter()` in `limiter.ts` is a module-level singleton. "Scan a barcode"
  (`AddFoodPage.tsx:777-783`) and ScanPage's "Search foods" (`ScanPage.tsx:307`) both use TanStack `navigate`, so
  there is no reload. The passing "Searching again in a moment" assertion confirms it.
- Loading the catalog before the scan is the right order: the helper's 60 s banner wait now falls outside the window.

### Timing measurements

Taken with a scratch copy of the test that records marks (`.shots/test-fd9-type-review/timing.jsonl`). "Fake" is
the page's `Date.now()` from just before Enter on the barcode, a lower bound for the limiter's `lastStart`. Cells
are fake / wall ms. The `page.evaluate` marks add a little latency, so the numbers are slightly pessimistic.

| Route | Project | Load | Scan card | Search box | After runFor | Local final | Click |
| --- | --- | --- | --- | --- | --- | --- | --- |
| new | desktop-chromium | 27.52 | 90/90 | 246 | 1330/393 | 1475/539 | **1496**/559 |
| old (no helper) | desktop-chromium | 27.52 | — | — | — | — | **1436**/567 |
| new | iphone-webkit | 25.48 | 170 | 349 | 1405/473 | 1580/651 | **1605**/673 |
| old (no helper) | iphone-webkit | 25.48 | — | — | — | — | **1565**/655 |

- The click lands about 1.5–1.6 s into the 6 s window: about 4.4 s of margin.
- Real-time budget: about 5 s of wall time (6 s minus the 1 s `runFor`). Measured use was 0.56–0.67 s, so the host
  would need to be about 7× slower to break it.
- The helper costs about 150–175 ms of wall time.

### Stall experiment (supports nit 3)

Scratch variants of the test sleep 5.5 s in Node before the OFF press, standing in for a badly stalled host.

| Variant | desktop-chromium (load 20.85) | iphone-webkit (load 18.38) |
| --- | --- | --- |
| as on the branch | failed: "Searching again in a moment" never shows (the window has passed) | failed, same |
| `pauseAt(now + 100)` after the scan card | passed (7.8 s) | passed (8.6 s) |

The failure is expected and shows what a real stall would do. With `pauseAt`, the same stall passes, and the
assertions (`Searching again`, `searches === []`, then `runFor(6000)` → 2 matches, `searches === ['oats']`) are
unchanged. Suggested follow-up, after the scan card assertion at `nutrition-off.spec.ts:219-221`:

```ts
const now = await page.evaluate(() => Date.now());
await page.clock.pauseAt(now + 100);
```

## Check 4: other specs — OK

- `xss-and-text.spec.ts:186`: the helper runs before the list assertions. All hostile-string `toContainText` checks
  and the OFF list checks are kept. A "No local matches" answer would still fail the following list wait.
- `privacy-no-third-party.spec.ts:199`: no navigation added. `recordOrigins()` still runs after the barcode lookup
  and after the OFF search, with the same expected origins. That test does a full `page.goto` before the search, so
  it gets a fresh limiter.

## Check 5: audit of OFF button presses — no missed site

| Site | Status |
| --- | --- |
| `nutrition-off.spec.ts:69, 121, 137, 150, 173, 192, 232` | covered: helper or `openSearch(page, q)` |
| `privacy-no-third-party.spec.ts:201` | covered |
| `xss-and-text.spec.ts:193` | covered |
| `security/privacy-and-ask-ai.spec.ts:153` | visibility check only, never pressed |

- Catalog-row clicks after a fill (`recipes-meals:146, 160`, `offline:146`, `food-logging:65`, `privacy:76`) are
  safe: catalog rows exist only in the final answer, because the index is empty while loading.
- `nutrition-add.spec.ts:96` checks that "Create custom food" is visible but does not press it.
- `nutrition-library-layout:112` and `recipes-meals:53` use the picker, not Add Food.

## CI evidence

From the batch-19 CI artefacts for `nutrition-off.spec.ts:68` (trace and screencast):

- Trace: the click started at 2631279 and finished at 2631531; the dialog expectation failed at 2641562.
- Screencast frames 1796901328610 (just before the click) and 1796901328765 / 1796901328865 (during the press) show
  **no catalog banner**. The 3-line `LoadingSkeleton` is still up and the OFF button sits under it.
- The error-context snapshot afterwards shows the "3 local foods found" list.

So the CI failure was the skeleton → results move. The helper's second wait fixes it; the banner wait covers the
other path (proof below).

## Proof

Scratch spec, deleted after the runs. Test 1 copies the old typed path; test 2 uses the helper.

- desktop-chromium (load 28.26): 2 passed (7.0 s). iphone-webkit (load 27.18): 2 passed (9.3 s).
- Test 1 pressed the button and opened the dialog while the banner was still up (the race is real on the old path).
- Test 2 held at the helper while the loading-time "No local matches for 'oats'" heading and the banner showed. It
  pressed only after both waits released, with the final list shown, and the dialog opened.

## Single-spec runs on the branch

All with `--workers=1 --retries=0 --trace=off`, under `nice -n 10` and `dbus-run-session`, on one build.

| Spec | desktop-chromium | iphone-webkit |
| --- | --- | --- |
| `e2e/nutrition-off.spec.ts` | 7 passed (23.3 s) | 7 passed (28.2 s) |
| `e2e/journeys/privacy-no-third-party.spec.ts` | 2 passed (24.6 s) | 2 passed (24.2 s) |
| `e2e/security/xss-and-text.spec.ts` | 2 passed (16.4 s) | 2 passed (26.9 s) |

## Static checks

- `npx prettier --check` on the 4 e2e files: clean.
- `npm run typecheck`: rc 0.
- `LINT_BASE=92bbf9c8 npm run lint:changed`: rc 0 (4 files).

## Merge fit

`git merge-tree --write-tree` of `5239d2be` with each ref: rc 0, no shared files.

| Ref | Tip | Result |
| --- | --- | --- |
| `refs/coord/batch19` | `225e1b91` | clean |
| `origin/Kav1n/clock-parse` | `bfe62f82` | clean |
| `origin/Kav1n/pal-note` | `f2f850a0` | clean |
| `origin/Kav1n/catalog-notice` | `e8d62b96` | clean |
| `origin/Kav1n/wipe-xtab` | `612e39ac` | clean |
| `origin/Kav1n/perf-k96c` | `46e80652` | clean |

## Commands

| Start (UTC) | Load | Command | Result |
| --- | --- | --- | --- |
| 12:11:23 | 43.12 | `nice npm run build` | rc 0, 4321 modules |
| 12:15:05 | 38.67 | `npx prettier --check` (4 e2e files) | clean |
| 12:15:05 | 38.67 | `npm run typecheck` | rc 0 |
| 12:16:04 | 32.44 | `LINT_BASE=92bbf9c8 npm run lint:changed` | rc 0 |
| 12:16:52 | 28.26 | proof spec, desktop-chromium | 2 passed |
| 12:17:01 | 27.52 | timing spec, desktop-chromium | marks saved; failed only on the expected OFF 404 console guard |
| 12:17:11 | 27.18 | proof spec, iphone-webkit | 2 passed |
| 12:17:23 | 25.48 | timing spec, iphone-webkit | marks saved; same console guard |
| 12:17:36 | 28.18 | `nutrition-off.spec.ts`, desktop-chromium | 7 passed |
| 12:18:02 | 24.57 | `privacy-no-third-party.spec.ts`, desktop-chromium | 2 passed |
| 12:18:28 | 25.32 | `xss-and-text.spec.ts`, desktop-chromium | 2 passed |
| 12:18:46 | 25.08 | `nutrition-off.spec.ts`, iphone-webkit | 7 passed |
| 12:19:17 | 27.02 | `privacy-no-third-party.spec.ts`, iphone-webkit | 2 passed |
| 12:19:43 | 25.47 | `xss-and-text.spec.ts`, iphone-webkit | 2 passed |
| 12:20:54 | 20.85 | stall spec, desktop-chromium | no-pause failed (expected), pauseAt passed |
| 12:21:26 | 18.38 | stall spec, iphone-webkit | no-pause failed (expected), pauseAt passed |

The timing spec's console guard tripped on the stubbed OFF 404, which the real spec allows; the stall runs added
`allowedConsoleErrors: [/openfoodfacts\.org/]`. Scratch specs were removed; logs are in `.shots/test-fd9-type-review/`
(ignored).

## Follow-ups

- Fix the comment at `nutrition-off.spec.ts:203` (nit 1).
- Optionally add `pauseAt` to the throttle test (nit 3), in this branch or a later test task.
- Correct the root-cause paragraph in `docs/notes/TEST-FD9-TYPE.md` if the note is edited again (nit 2).

## Nits round re-check

Reviewer: Antigravity. Task `task_6be1c14cf328`, dispatch `ctx_e82f3b442933`, 2026-12-10 from 12:50 UTC.
Branch `Kav1n/test-fd9-type` at 51ce6acc (commits 611f6031, 0a88705d, 51ce6acc) compared with 5239d2be. Merged into
this review branch as 695e81a5.

**Verdict: PASS (0 blockers / 0 major / 0 minor / 0 nits).** All three nits are closed and there are no new findings.
51ce6acc can replace 5239d2be in batch 20.

### Scope

`git diff --stat 5239d2be..51ce6acc` shows only two files: `e2e/nutrition-off.spec.ts` (+3/−1: the comment rewrite
and the two `pauseAt` lines) and `docs/notes/TEST-FD9-TYPE.md` (+88/−28). No assertion was removed, and no timeout,
retry or wait was added.

### Nit status

| Nit | Status | Evidence |
|---|---|---|
| 1, comment at `nutrition-off.spec.ts:203` | Closed | It now reads "Time flows after install() until pauseAt pins it after the scan; the 6 s window is then stepped with runFor." This matches the code: `install()` at the top of the test, `pauseAt` at `:222-223`, `runFor(6000)` after the press. |
| 2, root-cause paragraph in `TEST-FD9-TYPE.md` | Closed | It now says only the 3-line LoadingSkeleton was up during the failed CI press, with no banner. This matches the CI frames from the first review. The banner wait is kept, with the reason given (the catalog-loading path). The refs `:68-75` (from `waitForLocalFoodSearch` to the button click), `:199-246` (the throttle test) and `:222-223` (`pauseAt`) point at the right lines. No prose line is over 120 characters. |
| 3, throttle test pinned with `pauseAt` | Closed | `const now = await page.evaluate(() => Date.now()); await page.clock.pauseAt(now + 100);` comes right after the scan-card assertion at `:222-223`. The stall runs below show that it removes the race. |

### Timers between `pauseAt` and the press

Once the clock is paused, a step that waited on a faked timer would hang. From reading the code, none does:

| Timer | Where | Effect while the clock is paused |
|---|---|---|
| search debounce, 120 ms | `AddFoodPage.tsx:89,802-829` | stepped by `runFor(1000)` before the button wait |
| URL query commit, 300 ms | `AddFoodPage.tsx:91,840-843` | stepped by the same `runFor(1000)` |
| focus `setTimeout(…, 0)` | `AddFoodPage.tsx:862`, `ScanPage.tsx:149` | nothing waits on it |
| ask-ai rAF / 150 ms re-centre | `AddFoodPage.tsx:712-723` | runs only while ask-ai has focus |
| `REFRESH_WAIT_MS` 4 s race | `search/client.ts:35,185-197` | runs only on a catalog refresh, and the catalog is ready before the scan |
| limiter timer | `off/limiter.ts` | stepped by `runFor(6000)`, which is what the test asserts |

The ScanPage timer at `:247` fires before the pause, and nothing waits on `idle.ts` requestIdleCallback. React's
scheduler runs on MessageChannel, which Playwright's clock does not fake.

### Stall runs

These used scratch copies of the spec with a 5.5 s real-time wait (`setTimeout` in Node) inserted before
`await button.click()`, run with `-g "waits its turn"`:

| Copy | desktop-chromium | iphone-webkit |
|---|---|---|
| with `pauseAt` (51ce6acc) | 1 passed (8.0 s) | 1 passed (9.0 s) |
| `pauseAt` lines removed (control) | failed at `:236` "Searching again in a moment" not found | same failure |

So the pinned clock holds the limiter window however long the press takes, and the control still shows the original
race. The scratch specs were deleted after the runs.

### Single-spec runs on the merged tree

`e2e/nutrition-off.spec.ts` passed on both projects: 7 passed on desktop-chromium and 7 passed on iphone-webkit.

### Static checks

- `npx prettier --check` on both changed files: clean.
- `npm run typecheck`: rc 0.
- `LINT_BASE=92bbf9c8 npm run lint:changed`: rc 0.

### Merge fit

I ran `git merge-tree --write-tree --name-only 51ce6acc <ref>` after `git fetch origin`, and listed shared files with
`comm` of each side's diff from the merge base:

| Ref | Tip | rc | Shared files |
|---|---|---|---|
| refs/coord/batch18 | 587fd104 | 0 | none |
| refs/coord/batch19 | c665230f | 0 | none |
| origin/Kav1n/clock-parse | df08b630 | 0 | none |
| origin/Kav1n/pal-note | f2f850a0 | 0 | none |
| origin/Kav1n/catalog-notice | 2a956c02 | 0 | none |
| origin/Kav1n/perf-k96c | f5995e97 | 0 | none |
| origin/Kav1n/wipe-xtab | a367fbbc | 0 | none |

The author's note lists perf-k96c at 46e80652. Since then the branch has moved to f5995e97 (its fix round, 3 commits).
Both tips merge cleanly (rc 0).

### Commands (nits round)

| Start (UTC) | Load | Command | Result |
|---|---|---|---|
| 12:50:28 | 21.12 | `npx prettier --check`, `npm run typecheck`, `LINT_BASE=92bbf9c8 npm run lint:changed` | clean, rc 0, rc 0 |
| 12:51:26 | 24.91 | `nice -n 10 npm run build` | rc 0 |
| 12:52:27 | 22.36 | stall copy with `pauseAt`, desktop-chromium | 1 passed |
| 12:52:39 | 19.84 | stall control without `pauseAt`, desktop-chromium | failed at `:236` (expected) |
| 12:53:01 | 22.43 | stall copy with `pauseAt`, iphone-webkit | 1 passed |
| 12:53:14 | 22.11 | stall control without `pauseAt`, iphone-webkit | failed at `:236` (expected) |
| 12:53:44 | 17.92 | `nutrition-off.spec.ts`, desktop-chromium | 7 passed |
| 12:54:07 | 17.63 | `nutrition-off.spec.ts`, iphone-webkit | 7 passed |

Every browser run used `nice -n 10 timeout 900 dbus-run-session -- npx playwright test … --workers=1 --retries=0`
with `E2E_PORT=4971`. Logs are in `.shots/test-fd9-type-recheck/` (ignored by git).
