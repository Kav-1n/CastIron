# R1F: fix round after the R1 review

Branch `Kav1n/r1-fix`, based on `Kav1n/r1-review` (`6d90edf`). The review is `docs/notes/R1-review.md` (FAIL: 0
blocking, 1 major, 2 minor, 3 nit). This round fixes M-1, m-2, n-1, n-2 and n-3, and records m-1 as a follow-up.

| Commit    | What                                                                                         |
| --------- | -------------------------------------------------------------------------------------------- |
| `9e60f53` | `fix(e2e)`: chunk-recover network-drop allowance (M-1), reconnect timer (n-2), citations (n-3) |
| `fa8ae5d` | `fix(lazy)`: per-boundary lazy snapshot and its unit test (m-2), stale chunkGuard wait (n-1)   |
| (this)    | `docs`: this note                                                                            |

## Outcome per finding

### M-1 (major): flaky network-drop test in `e2e/chunk-recover.spec.ts`: fixed

- **Change:** the allowance of the "network drops and comes back" test now also accepts "Failed to load resource" lines
  for `/assets/*.woff2` and `/data/manifest.json`:
  `/^console\.error: Failed to load resource: [^(]*\(https?:\/\/[^/]+\/(?:assets\/[\w-]+\.(?:js|css|woff2)|data\/manifest\.json):/`.
  The strict `Failed to load resource:` prefix stays, so "Importing a module script failed", "Failed to fetch
  dynamically imported module" and any other script error still fail the test. The allowance is in this one test's
  `test.use`; the global console guard and the first test's allowance are unchanged.
- **Why not load the fonts first:** the drop starts at the first NutritionCard chunk request, which comes during the
  first `/today` load while the Figtree file is still downloading. Waiting for `document.fonts` (and for the idle
  catalog check, which starts on its own schedule) inside the route handler would hold the drop until those settle.
  Every other card chunk and style that is in flight at that moment would then finish first, so the test would no
  longer prove that the cards cut by the same drop come back. A warm-up visit does not help either: Playwright turns
  off the HTTP cache while routing is on, so the reload fetches the font again. (Checked in the installed
  `playwright-core`: in Chromium it sends `Network.setCacheDisabled` with `cacheDisabled: true` while request
  interception is enabled.) The narrow allowance keeps what the test
  proves. The spec comment explains this.
- **Proof:** one queued run of `e2e/chunk-recover.spec.ts --repeat-each=10 --project=desktop-chromium`:
  **20/20 passed** (both tests 10 times, 1.8 min, `--retries=0`), load average 23 → 26. The review saw 1 failure in 5
  before the fix.

### m-2 (minor): `quietLazy.ts` snapshot: fixed

- **Change:** `ChunkBoundary` has `private readonly lazy: Lazy = current;`, set when the instance is created. It
  renders `createElement(this.lazy, ...)` and hands `failed: this.lazy` to `ErrorRelay`. `BoundaryState.failed` is gone
  because the failed lazy is always the one this instance rendered. A swap made by another instance's failure no longer
  changes what a mounted boundary renders. A remount (the host's "Try again" or a reset key, which creates a new
  instance) still picks up the fresh lazy. The same-render case is unchanged: both instances catch before either
  `componentDidMount`, and `current === this.props.failed` still allows only one swap.
- **Reproduction:** in a fresh render or a suspended transition, a never-committed boundary is built again on every
  attempt, so it reads `current` at that time with or without the snapshot. The case that changes is a committed
  boundary that renders again after another instance swapped `current`. The test builds that case. Two instances of one
  `retryableLazy` are loaded. The second instance's counter is clicked to 1. The first instance's component throws, so
  its boundary swaps in a fresh lazy and its host shows "Try again". Then the parent re-renders.
- **New unit test:** `keeps a mounted instance on its own lazy when another instance fails and swaps in a fresh one
  (R1F)` in `apps/web/src/lib/quietLazy.test.tsx`. With the snapshot, the second card keeps its count ("Second 1"),
  shows no "Loading second" fallback, and `load` is still called once. Then the first card's "Try again" remounts its
  boundary, which imports the fresh lazy (`load` called twice, "First 0") while the second card keeps "Second 1".
- **Break-and-revert (2 runs, 2 of 2 fail as expected):** `git show 6d90edf:apps/web/src/lib/quietLazy.ts` over the
  file (the code before the snapshot), then the test file was run. The new test failed both times at line 247,
  `Unable to find an accessible element with the role "button" and name "Second 1"`: the parent re-render gave the
  second boundary a new component type, which remounted its card and lost its state. The other 8 tests passed. The
  fixed file was restored (from a `/tmp` copy, then with `git checkout` against the commit); `git status` was clean
  afterwards.

### n-1 (nit): stale chunkGuard comment: fixed

The comment about a 0 ms swap and its `await advance(10);` are removed from `expectSurfacedAfterGrace` in
`apps/web/src/test/chunkGuard.tsx`. Since `5a680a0` the swap happens in `ErrorRelay.componentDidMount`, before the host
boundary renders. All 7 test files that use the helper still pass without the wait (see the unit-test run below).

### n-2 (nit): reconnect timer: fixed

The handle of the 1 s `setOffline(false)` timer is kept in `reconnect`. The test body runs in `try`, and a `finally`
clears the timer if it has not fired yet. The timer's `context.setOffline(false)` has `.catch(() => undefined)`, so it
can never reject unhandled against a closed context.

### n-3 (nit): citations: done, partly unverified

The spec comment now cites whatwg/html#10327 ("Don't cache HTTP errors in the module map") next to #6768, and says that
WebKit tracks implementing it as bug 319492. This is what I could check with web search (no direct page access):

- **WHATWG HTML PR #10327**, <https://github.com/whatwg/html/pull/10327>: search results that point at github.com and at
  Chrome Platform Status give this title and link it to issue #6768. **Verified** (through the search results; I did
  not open the page itself). The review's merge date (July 2026) and Chrome version (156) are **unverified**.
- **WebKit bug 319492**, <https://bugs.webkit.org/show_bug.cgi?id=319492>: only a Chrome Platform Status entry, seen
  through search, links this number to the change. A search on bugs.webkit.org did not return the bug page.
  **Unverified**: I could not confirm the number, its title or its status from the bug page. The Firefox bug number
  in the review (2055211) is also **unverified**.

The R1 note (`docs/notes/R1-reliability.md`) is not edited; this note carries the corrected citations.

### m-1 (minor): two `console.error` lines per real `retryableLazy` failure: follow-up, not changed

As the task asked, I did not change `main.tsx` or `createRoot`. **Follow-up:** pass `onCaughtError` to `createRoot` in
`apps/web/src/main.tsx`. It should skip logging when `errorInfo.errorBoundary` is a `ChunkBoundary` (for example,
marked with a symbol that `quietLazy.ts` exports), because the host boundary logs the same error again after the relay,
and pass every other caught error to `console.error`. A unit or E2E check should then count one log per failed chunk.
Until then, a real chunk failure logs the same error twice. No current test counts these lines.

## Commands and results

Every bash session ran the AGENTS.md environment line, with `E2E_PORT=4956`. The load average is the 1-minute figure
from `uptime` around each command (the server was shared and busy throughout).

| Command                                                                                                                                                  | Result                                                                          | Load      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------- |
| `npx vitest run --maxWorkers=1 apps/web/src/lib/quietLazy.test.tsx`                                                                                      | 9/9 passed                                                                      | 45        |
| Break-and-revert, the same file with the pre-snapshot `quietLazy.ts` (twice: the whole file once, `-t "R1F"` once)                                     | new test failed both times at line 247 ("Second 1"), other 8 passed             | 45        |
| `npx vitest run --maxWorkers=1` on `quietLazy.test.tsx` and the 7 chunkGuard users (onboardingHost, hosts, useReadinessStart, ActiveWorkoutSlot, MuscleMap.retry, MuscleMap.chunk, targets index) | 8 files, 24/24 passed                                                           | 45 → 35   |
| `npx prettier --check` on the 4 changed source files                                                                                                     | all formatted                                                                   | 36        |
| `npm run typecheck`                                                                                                                                      | exit 0                                                                          | 36        |
| `LINT_BASE=d160985866141a2b21401384d510b6dd3ab2cb28 npm run lint:changed`                                                                                | exit 0 (4 changed files)                                                        | 36        |
| `npm run build`                                                                                                                                          | exit 0                                                                          | 35        |
| `npm run check:bundle`                                                                                                                                   | PASS, initial route 185.84 KB gzip (R1: 185.82 KB; budget 200 KB)               | 36        |
| `npx playwright test e2e/chunk-recover.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off`                                           | 2/2 passed (12.0 s)                                                             | 35 → 32   |
| `nice -n 10 npx playwright test e2e/chunk-recover.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off`                                   | 1 passed, 1 skipped (the network-drop test skips on WebKit, as designed) (9.3 s) | 32 → 31   |
| `heavy.sh timeout 1800 ... npx playwright test e2e/chunk-recover.spec.ts --project=desktop-chromium --repeat-each=10 --workers=1 --retries=0 --trace=off` | 20/20 passed (10 x 2 tests, 1.8 min; ticket 228, slot at 01:02:12 UTC), heavy exit 0 | 23 → 26   |

Playwright output went to `/tmp/r1f/...` and was deleted afterwards; the worktree has no `test-results` output.

The first queued repeat (ticket 225) got its slot at 01:01 UTC but stopped at its own guard (`STALE_DIST`, exit 3)
without running a test. The `git checkout` that restored `quietLazy.ts` after the break-and-revert had made the
source file newer than `dist`, although its content was the same one the 00:53 build used. I rebuilt (`npm run build`,
exit 0) and queued the repeat again. The single E2E runs above ran on the 00:53 build, whose `quietLazy.ts` content
is the committed one.

There is no `ChunkCardBoundary` unit test file in the repo, so none was run for it.

## Open issues and follow-ups

1. m-1: the `onCaughtError` change above (needs `main.tsx`, outside this task).
2. n-3: confirm WebKit bug 319492 (and Firefox 2055211) on their own pages and record them in the follow-up ticket that
   tracks dropping the WebKit skip in the network-drop test.
3. The network-drop test still skips on WebKit until WebKit stops caching failed module fetches.
