# K57-K58 review (batch-11 fixes)

**VERDICT: FIX NEEDED.** There is one major finding (M1). Everything else passes: the ESLint ban, the K57 unload
guard, the K58 axe settle wait, the K58 dialog clock, typecheck, lint, format, bundle, the changed Vitest files, and
all four E2E specs.

M1 is not a regression. Before K57 a failed canvas chunk also replaced the whole page, and Try again could never
recover. K57 makes Try again work. But it does not meet the check this review was asked to make ("a boundary that
shows Try again in the right place without taking down the page around it"). The note, the code comment and the retry
test also claim a host card boundary that does not exist in the app. No batch-12 gate fails on M1, so the coordinator
can choose to defer it.

- Code reviewed: `origin/Kav1n/k57-k58-fixes`, tip `cbd6b80`, base `708c6ae`, 4 commits, 21 files.
- Reviewer: Claude Opus. Worktree `ui-muscles-review`, E2E_PORT 4956. Every break-and-revert change below was
  restored (`git status` is clean apart from this note).

## Findings

### M1 (major): a failed MuscleMap canvas chunk replaces the whole page, and no host card exists

- **Where:** `apps/web/src/features/training/hosts.tsx:90-96`.
  - The `MuscleMap` host is only `<Suspense fallback={null}>` around `retryableLazy(MuscleMap)`.
  - `retryableLazy`'s `ChunkBoundary` (`lib/quietLazy.ts:133-148`) rethrows, so it is not a fallback.
  - The nearest boundary that renders anything is the route's `RouteErrorScreen` ("Page unavailable").
- **Claims that are wrong:** all three say the failure goes to "the host's error boundary / host card", which does not
  exist.
  - the doc comment at `MuscleMap.tsx:47-48`;
  - `MuscleMap.retry.test.tsx:1-3`, which proves the retry against a stand-in `HostCard` (`:22`) that the app does not
    have;
  - `docs/notes/K57-K58.md:40-42`.
- **Evidence:** an uncommitted probe spec on the review build (desktop-chromium, `/train/routines/<id>`), with every
  `MuscleMapCanvas-*` request aborted and no navigation.

  | Build | After 4 s | After 12 s | Try again |
  |---|---|---|---|
  | Old code (`MuscleMap.tsx` from 708c6ae) | Whole route is "Page unavailable / Couldn't load this page" | (not measured) | Leaves the same error screen (cached rejection) |
  | K57 build | Figure placeholder still shown | Whole routine editor replaced by "Page unavailable" | Brings back the editor with the canvas loaded (18 SVGs) |

  - Request timings on the K57 build: the canvas CSS was requested at 2432, 4111, 5647 and 7176 ms. So the error now
    surfaces about 5 s later than before: four imports, each with the 1.5 s grace.
  - Screenshots: `.shots/K57-review/{old,new}-canvas-*.png` (gitignored).
- **Impact:**
  - **Routine editor:** a decorative figure takes down the editor and loses unsaved edits.
  - **Workout logger** (`WorkoutLoggerPage.tsx:1423`): the figure takes down the logger. Exercise detail, the finish
    summary and volume detail are hit the same way.
- **Suggested fix** (small, in one place):
  - Give the `MuscleMap` host in `hosts.tsx` its own card-level boundary. Alternatively, give the canvas `Suspense` in
    `MuscleMap.tsx:121-131` one that keeps the placeholder and shows a compact "Couldn't load the muscle map / Try again".
  - Point `MuscleMap.retry.test.tsx` at the real host instead of `HostCard`, so the test fails if the boundary is
    removed.
  - Correct the two comments and the note.

### m1 (minor): the other three new `retryableLazy` sites also fall back to the route boundary

These were plain `lazy` before, with the same scope, so they are no worse. They now recover on Try again.

- **`LazyReadinessPromptSheet`** (`useReadinessStart.tsx:17`) has only `<Suspense fallback={null}>`. It is used on the
  Train hub, Routines, Routine detail, the logger and History. A failed sheet chunk after tapping Start replaces that
  whole page.
- **`ProfileFields`** (`targets/index.ts`) and **`ProgramOnboardingStep`** (`onboardingHost.tsx`): a failure replaces
  the onboarding route. Whether the onboarding draft survives Try again was not checked.
- It is acceptable for these to be page-level, because each is the main content of its step or an action sheet.
- Consider whether the readiness sheet should fail inline instead. Not needed for batch 12.

### n1 (nit): the strength of the E2E probes depends on timing (only in the direction that can hide a regression)

- **`chunk-unload.spec.ts`:** catching the old code relies on the aborted response reaching the old document before it
  unloads. It did here (1/1) and for the author (2/2).
  - On the fixed code, an abort that arrives before `pagehide` is covered by the 1.5 s grace.
  - The fixed `waitForTimeout(2500)` (`:65`) only gives a late error time to show.
  - So the spec cannot fail falsely on the fix, but on a slow machine it could pass falsely on old code.
- **`axe-settle.spec.ts:42` without the wait:** the test failed on the colour assertion (`rgb(32, 32, 33)` vs
  `rgb(26, 26, 26)`, `:52`), not on axe `color-contrast`. Axe took long enough that the 1.2 s transition was nearly
  done.
  - On a slower machine, axe alone could outlast the transition, and the probe would then pass without the wait.
  - Test 1 (a frozen first frame flags `color-contrast`) covers the axe half separately.
  - Acceptable as is.

### n2 (nit): ESLint coverage gaps (theoretical)

- `export { lazy } from 'react'` and `import * as R from 'react'; R.lazy(...)` are not matched by `PLAIN_LAZY_BANS`.
- The `**/test/**` ignore exempts any folder named `test` under the web source, not only `src/test/`.
- No current code uses these forms.

### n3 (nit): test-order dependency inside each `*.chunk.test.tsx`

- The "surfaced after grace" test must run before "held while leaving", because the module-level lazy never settles
  once a failure is held.
- Vitest does not shuffle by default, so this is safe today. A comment in `chunkGuard.tsx` would help.

### n4 (nit): `settleAnimations` under a fake page clock

- Its timeout uses `window.setTimeout` and `performance.now`, which `page.clock.install()` replaces. Under a paused
  fake clock the bound would not fire. The wait would then last as long as the longest finite animation, in real time.
- No spec combines `page.clock` with axe today: only `nutrition-off.spec.ts` installs the clock, and it makes 0 axe
  calls.

## Checks

### 1. K57 behaviour

- **The four eslint-disable lines** each sit on the `lazy` import specifier. Each `lazy(...)` call in those files
  passes a `quietChunk` loader:
  - `Shell.tsx:121-122` and `:139-140` (`safeLoad = quietChunk(loader)`);
  - `TodayPage.tsx:136-137`;
  - `TodayCardEntry.tsx:8`/`:63` (`lazy(load)`, where `load = quietChunk(...)`);
  - `lazyPages.tsx:17`, where every caller passes `quietChunk(...)` (`:33-48`).
- **Boundary placement:** see M1 and m1.
- **Unit break test:** `git show 708c6ae:…/MuscleMap.tsx > …/MuscleMap.tsx` (plain `lazy`), then
  `npx vitest run src/features/training/components/MuscleMap.chunk.test.tsx src/features/training/components/MuscleMap.retry.test.tsx`.
  - Result: **3/3 failed**.
    - "reaches the boundary after the grace period" failed at `advance(CHUNK_FAILURE_GRACE_MS)`.
    - "held while leaving" failed with `expected 0 to be greater than 0`.
    - The retry test timed out (20 s).
  - Restored with `git checkout`.

### 2. ESLint ban

- **Config structure:** only three blocks set `no-restricted-syntax`, and none comes later to override the lazy ban.
  - `apps/**` and `packages/**` → DOM sink bans.
  - `theme.test.ts` and `focusRestore.test.ts` → the bans except innerHTML.
  - `WEB_SRC`, ignoring `lib/quietLazy.ts`, tests and `test/**` → DOM sink bans plus `PLAIN_LAZY_BANS`.
- **Effective rule per file** (`npx eslint --print-config`):

  | File | Selectors | Lazy ban | innerHTML ban |
  |---|---|---|---|
  | `TodayPage.tsx`, `sw.ts`, `workers/*.ts` | 8 | yes | yes |
  | `quietLazy.ts`, `chunkGuard.tsx`, `index.chunk.test.tsx`, `packages/core/…` | 6 | no | yes |
  | `theme.test.ts`, `focusRestore.test.ts` | 5 | no | no (exempt) |

- **Break test:** appended to `features/targets/index.ts`:

  ```ts
  import { lazy as l } from 'react';
  import React from 'react';
  // … React.lazy(() => import('./index'))
  ```

  - `npx eslint` reported 2 `no-restricted-syntax` errors with the K57 message (aliased specifier at 105:10, member
    call at 108:23).
  - Restored from a backup copy.
- **Unused directives:** `npx eslint --report-unused-disable-directives-severity=warn --max-warnings=0` on the four
  disable files gave no output, exit 0.

### 3. `e2e/chunk-unload.spec.ts`

- **Old code fails:** with `MuscleMap.tsx` from 708c6ae, ran `npm run build`, then
  `nice -n 10 timeout 900 npx playwright test e2e/chunk-unload.spec.ts --project=iphone-webkit --workers=1`.
  - Result: **1 failed**, `console.error: Error: Unable to preload CSS for http://localhost:4956/assets/MuscleMapCanvas-CNCmOHTR.css`.
    This is the PG-1 error.
- **Fix passes:** restored, rebuilt, and ran the same command: **1 passed** (11.5 s).
- **Timing:** see n1. The spec holds the request with `page.route`, starts `page.goto` away, and aborts in the same
  tick. It never fails falsely on the fix.

### 4. K58 part 1, the settle wait in `e2e/support/test.ts`

- **Bounded:** `AXE_SETTLE_MAX_MS = 2000` is a single deadline across the loop, including chained animations. When the
  bound is hit, an `axe-settle-timeout` annotation lists up to 5 animations that are still running, and axe runs
  anyway. The "gives up after the bound" test checks this (300 ms bound, returns `['transition width div#d']` in under
  2 s).
- **Infinite animations skipped:** only animations with a finite `endTime` are counted. The spinner test asserts that
  only `Infinity` is left running.
- **Unchanged:** the diff touches only the new helper and one call inserted after `assertNoCspViolations` (CSP still
  first). The console guard, `WCAG_AXE_TAGS`, `disableRules` handling and the impact filter are unchanged.
- **Without the wait:** with the call replaced by `const stillRunning: string[] = []`, ran
  `npx playwright test e2e/axe-settle.spec.ts --project=desktop-chromium --workers=1`. The "helper waits" test
  **failed** (colour `rgb(32, 32, 33)`, see n1) and the other 2 passed. Restored with `git checkout`.
- **With the wait:** 3/3 passed.

### 5. K58 part 2, the dialog clock

- **Infinity is safe:** `effectiveNow` goes only to `resolveCompletedWorkoutTimes` and `resolveActiveWorkoutTimes`, then
  to `validateWorkoutTimes` (`history/workoutTimes.ts:50`). There it is used only as `maxAllowedMs = now + 1 min` and
  compared (`startedAt > maxAllowedMs`, …). With Infinity those comparisons are false, which means no "future" error.
  Duration is `end - start`, which does not involve `now`.
- **`nowProp` path unchanged:** the layout effect returns early when `nowProp !== undefined`, and `nowProp ??` takes
  precedence.
- **Break test:** `git show 708c6ae:…/WorkoutTimesDialog.tsx > …`, then
  `npx vitest run src/features/training/logger/WorkoutTimesDialog.clock.test.tsx`.
  - Result: **failed** (`expect(element).toBeEnabled()`: Save has `disabled` / `data-disabled="true"`).
  - Restored with `git checkout`.

### 6. Vitest flake

- **Isolation:** `apps/web/vitest.config.ts` uses the default pool with `isolate` on, and `restoreMocks: true`. The run
  reported "jsdom was created 12 times", meaning once per file.
- **Nothing can leak to `ActiveWorkoutBar.test.tsx`:**
  - Module state is per file: `quietLazy`'s `leaving`/`listening`/`held` and `chunkGuard`'s `importFailures`.
  - `vi.mock` is per file.
  - Fake timers are undone in `chunkGuard`'s `afterEach` (cleanup, `useRealTimers`, `resetQuietChunkForTests`) and the
    clock test's `afterEach`.
  - The `console.error` spies are restored by `restoreMocks`.
- **Run:** `npx vitest run --maxWorkers=2` on 12 files: `ActiveWorkoutBar.test.tsx`, the 6 new test files, `Shell`,
  `TodayPage`, `lazyPages`, `MuscleMap` and `quietLazy` tests. Result: **12 files, 53 tests passed** (50.9 s).

### 7. Files that must stay untouched

`git diff --stat 708c6ae cbd6b80` lists 21 files. None of them is:

- `lib/quietLazy.ts`, `ui/Button.tsx` or `playwright.config.ts`;
- any CSP source;
- the console guard or the axe rules in `e2e/support/test.ts` (only the settle helper was added there, see check 4).

### 8. Static checks

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `LINT_BASE=708c6ae npm run lint:changed` | exit 0 (20 changed files) |
| `npm run format:check` | "All matched files use Prettier code style!" |
| Vitest changed and new files | 12/12 files, 53/53 tests passed |
| `npm run build` | exit 0 |
| `npm run check:bundle` | PASS, 15.25 KB headroom = **184.75 KB** initial route (cap 184.85) |

### 9. E2E against that one build

Each spec ran alone with `nice -n 10 timeout 900`, `--workers=1`, E2E_PORT=4956.

| Spec | Project | Result |
|---|---|---|
| `e2e/chunk-unload.spec.ts` | iphone-webkit | 1 passed (11.5 s) |
| `e2e/axe-settle.spec.ts` | desktop-chromium | 3 passed (7.3 s) |
| `e2e/training-repeat-times.spec.ts:428` | iphone-webkit | 1 passed (23.2 s) |
| `e2e/muscle-map.spec.ts` | desktop-chromium | 3 passed (13.5 s) |

## Re-review M1 (c14257f)

VERDICT: PASS

**Counts:** 0 blocking, 0 major, 3 minor, 6 nit.

M1 is fixed:

- When the canvas chunk fails, the muscle map shows one inline message inside its own card, with the figure's height
  reserved. The page around it stays usable, and Try again brings the figure back.
- When the `MuscleMap` module chunk itself fails, its host shows one card, and the rest of the page stays.

The three minors are worth a small follow-up, but none of them blocks batch 13.

- Code reviewed: `origin/Kav1n/k57-k58-fixes` from `cbd6b80` to `c14257f` (code `649182a`, note `c14257f`), 9 files.
  It is merged into this branch as `563fc54`.
- Same worktree and port (4956). Every break-and-revert change and every probe spec was removed again; `git status`
  is clean apart from this note.

### Findings

#### mA (minor): a failed ActiveWorkoutSlot chunk shows a floating error card on every page, even with no workout

- **Where:** `hosts.tsx:65-69`.
  - `ActiveWorkoutSlotHost` is wrapped in `ChunkCardBoundary` with "Couldn't load the workout controls."
  - The slot is mounted by the Shell on every page, whether or not a workout is active.
- **Evidence:** a probe on desktop-chromium blocked the slot's chunk with no active workout, on Today. Screenshots are
  in `.shots/K57-review/m1-*.png`.

  | Viewport | Card box (top-bottom) | Tab bar top | Notes |
  |---|---|---|---|
  | 390×844 | 681-780 px, 99 px tall | 787 | No overlap with the tab bar, no text or horizontal overflow |
  | 320×568 | 405-504 px, 99 px tall | 511 | Covers about 1/6 of the screen |
  | 1440×900 | bottom-right, x 1036-1416, y 777-876 | (none) | Covers content in the corner |

  - The card is `role="status"`, and its Try again button is 83×44.
  - It sits above `main`'s bottom padding, which is only 88 px on mobile and 32 px on desktop (`Shell.tsx:565`). So at
    the bottom of a scrolled page the card covers about 75 px of content.
- **Why it matters:**
  - A user with no workout gets a message about "workout controls" they never asked for, on every page, until Try
    again succeeds.
  - Before M1 the same failure took down the whole app (no boundary), so this is still a net improvement.
- **Fix:**
  - Without an active workout, the slot should fail silently: render `null` and log. This is the pattern the Shell
    already uses for `SidebarSyncBadge` (`InertBoundary`).
  - With an active workout, show a compact one-line variant that fits the bar's footprint, or add bottom padding to
    `main` while the card shows.

#### mB (minor): the new copy is hardcoded instead of living in `features/training/copy.ts`

- **Where:** these strings are inline:
  - the five host messages at `hosts.tsx:65`, `:103`, `:113`, `:123` and `:133`;
  - the inner MuscleMap message;
  - "Try again" at `ChunkCardBoundary.tsx:59`.
- **What is right:** each message names its own widget ("muscle map", "exercise history", "gym switcher", "equipment
  list", "workout controls"), and they all use the same calm form.
- **What is wrong:** the project keeps training copy in `features/training/copy.ts`.
- **Fix:** move the strings there as named exports. `copy.ts` (7.5 KB) is not in the initial route, so import only the
  named constants, or a small `chunkCopy` module, so that tree-shaking keeps the initial route the same. The size
  effect was not measured.

#### mC (minor): focus falls to `<body>` after Try again succeeds

- **Evidence:** a probe on desktop-chromium at `/train/routines/<id>`, 390×844:
  1. Blocked the canvas and waited for the card.
  2. Unblocked, focused Try again and pressed Enter.
  3. Waited for the figure.
- **Result:**
  - `document.activeElement` after recovery: **`BODY`**.
  - One Tab then went to an `INPUT`. Chromium keeps the sequential-navigation starting point, so a sighted keyboard
    user keeps their place.
  - A screen-reader user hears nothing, and WebKit (VoiceOver) can restart from the top of the page.
- **Cause:** Try again calls `setState({ failed: false })`, so the button that has focus unmounts.
- **Fix:** after reset, move focus to a wrapper around the children (`tabIndex={-1}`). Or keep focus on a stable
  element and announce "Muscle map loaded".

#### Nits

- **n-a (page jump at the host boundaries):**
  - The five host boundaries pass no `minHeight`, and their Suspense fallback is `null`.
  - So the page shifts when the 99 px card appears, and again when Try again succeeds.
  - The inner MuscleMap boundary reserves the figure's height: the E2E test asserts within 8 px, and it passes.
  - This matters only for module-chunk failures, which are rare.
- **n-b (`MuscleMap.retry.test.tsx` pins neither boundary):**
  - With either boundary replaced by a passthrough, the test still passes, because the other one catches the error
    with the same sentence.
  - Each boundary is pinned elsewhere: by `hosts.chunk.test.tsx` and by `MuscleMap.chunk.test.tsx` (see
    break-and-revert).
  - Add an assertion that tells them apart, for example by the `widget` field in the log, or by `minHeight` being set.
- **n-c (`role="status"` inserted with its text already inside):**
  - `role="status"` (polite) is right for a widget failure that does not block the page.
  - But some screen readers do not announce a live region that is inserted already filled.
  - A persistent empty region that the text is put into would announce reliably. This is optional.
- **n-d (n3 is documented, not fixed):**
  - `test/chunkGuard.tsx:9-13` now explains that the tests depend on their order.
  - The dependency remains, and `sequence.shuffle` is off.
  - This is acceptable as documentation.
- **n-e (the [K57] Chromium skip loses a timing-dependent signal):** see check 7. A test-local allowance would keep it
  on Chromium without loosening the global guard.
- **n-f (a possible cheap bundle cut):** see check 4b. The 185.37 KB figure is accepted and is not re-argued here.

### Checks

#### 1. M1 itself: PASS

- **Canvas chunk blocked** (the author's `[K57-M1]` E2E test, which I reran):
  - `/train/routines/<id>` shows "Couldn't load the muscle map." inside the session-volume card.
  - The routine name field stays, and "Page unavailable" never shows.
  - Try again loads the canvas, and the figure replaces the message.
- **Author's screenshots** (`.shots/K57-M1/`):
  - 390 light and dark, and 1440 light and forced colours: the message sits inside the figure's frame, with the
    muscle rows below it.
  - In forced colours the button keeps a visible border and focus ring.
- **`MuscleMap-*.js` blocked** (my probe):
  - `/progress/volume` shows exactly one card, "Couldn't load the muscle map." (99 px, from the host boundary).
  - The rest of the page renders.
  - `/train/routines/new` shows "Page unavailable". This is expected: the routine editor imports `MuscleMap`
    statically, so that chunk is a dependency of the route. It is not an M1 case.

#### 2. The double boundary: PASS

- **Which boundary catches:**
  - A failed canvas chunk throws inside `MuscleMap.tsx`, so the inner boundary (with `minHeight`) catches it.
  - The host boundary catches only a failure of the `MuscleMap` module chunk, before the inner boundary exists.
- **Never two messages:** only one of the two throws, so two messages cannot show at once. The `/progress/volume`
  probe showed exactly one card.
- **Try again resets its own boundary:** each Try again resets the boundary it belongs to, and `retryableLazy` has
  already replaced the lazy component, so the import really runs again.
- **Break-and-revert** (each change restored with `git checkout`):

  | Change | Test | Result |
  |---|---|---|
  | `hosts.tsx`: `ChunkCardBoundary` replaced by a passthrough | `hosts.chunk.test.tsx` | **5/5 failed** (each timed out at 20 s) |
  | (same) | `MuscleMap.retry.test.tsx` | passed (the inner boundary catches) |
  | `MuscleMap.tsx`: the same passthrough | `MuscleMap.chunk.test.tsx` "shows the inline message after the grace period" | **failed** |
  | (same) | `MuscleMap.chunk.test.tsx` "held" | passed (as expected) |
  | (same) | `MuscleMap.retry.test.tsx` | passed (the host boundary catches); see n-b |

  Logs: `/tmp/k57-review/m1-break-hosts.log` and `m1-break-mm.log`.

#### 3. ActiveWorkoutSlot in the Shell: minor mA

- **Look:** the card fits at 390, 320 and 1440 px. The text does not overflow, and the page does not overflow
  sideways.
- **Tab bar:** the card neither covers nor pushes the tab bar (7 px gap at 390 and 320).
- **Content:** it covers about 75 px of page content, because it floats over `main`'s 88 px bottom padding.
- **Copy:** it is shown even with no active workout. See mA.
- **Not captured:** the "after Try again" state of the slot. The card had not shown yet when the probe measured,
  because the repeated retries take more than 6 s. The mechanism is the same as the MuscleMap path, which recovers.

#### 4. Copy per host: minor mB

- Each message is distinct and matches its widget, but the strings are hardcoded rather than in `copy.ts` (mB).

#### 4b. Bundle: is there a cheap cut?

- **Current figure:** `check:bundle` reports PASS, with 14.63 KB headroom, which is **185.37 KB**. That is +0.62 KB on
  `cbd6b80`.
  - `ChunkCardBoundary` is its own shared chunk: 0.89 KB raw, 0.54 KB gzip.
  - `hosts-*.js` is 0.71 KB gzip.
- **A possible cut that keeps every boundary:**
  - The initial route already ships `CardErrorBoundary` (`app/ErrorBoundary.tsx`, via `router.tsx`, fallback
    "Couldn't load this card").
  - Generalising it with `message`, `onRetry`/reset, `minHeight` and `widget` props, instead of adding a second class,
    would remove most of the 0.54 KB.
  - Check first whether its `reportBoundaryError` writes `console.error`, which the E2E guard would flag.
  - The saving was not measured.

#### 5. Reserved height and page jump: PASS (inner) / nit n-a (hosts)

- The inner MuscleMap boundary uses `minHeight: calc(svg height + 1.375rem)`. The E2E test asserts that the card is
  more than 250 px tall and within 8 px of the figure: it passed on desktop-chromium and iphone-webkit.
- The host boundaries reserve nothing (n-a).

#### 6. Accessibility: minor mC, otherwise PASS

| Item | Result |
|---|---|
| Role | `role="status"`, no `aria-live` override and no `tabindex`. Polite suits a non-blocking failure; see n-c on how reliably it is announced |
| Target size | `Button` size sm has `min-h-[44px] min-w-[44px]`. Measured 83×44 (slot) and at least 44×44 (E2E assert) |
| Focus after Try again | Falls to `<body>` (mC) |
| Light, dark, forced colours | The author's screenshots show readable muted text on `bg-surface-sunken`, and a visible button border and focus ring in forced colours. Axe passes at the end of the `[K57-M1]` test |

#### 7. The [K57] Chromium skip: nit n-e (a proposal that is verified)

- **What the skip loses:**
  - The only end-to-end check of the unload guard on Chromium.
  - WebKit still runs it: `chunk-unload.spec.ts` on iphone-webkit gave **2 passed** on the fix.
  - The `quietChunk` pagehide logic does not depend on the browser, and the jsdom unit tests
    (`expectHeldWhilePageLeaves`) cover it.
  - So the loss is an extra, timing-dependent signal.
- **Experiment:**
  - I copied the `[K57]` test without the skip into a temporary spec.
  - I wrapped it in a describe with this **test-local** allowance, which matches only Chromium's aborted-resource line
    for the canvas chunk:

    ```ts
    test.use({
      allowedConsoleErrors: [
        /^console\.error: Failed to load resource: net::ERR_FAILED \(https?:\/\/[^)\s]+\/assets\/MuscleMapCanvas-[\w-]+\.(?:css|js):\d+\)$/,
      ],
    });
    ```

  - It does **not** allow "Unable to preload CSS" (the PG-1 error), and the global guard is unchanged.
- **Results** (desktop-chromium, `--workers=1`):

  | Build | Run | Result |
  |---|---|---|
  | Fix (`563fc54`) | 1 | **1 passed** (11.0 s) |
  | Old canvas lazy (`MuscleMap.tsx` from `708c6ae`) | 1 | passed (8.1 s): the race was not hit |
  | Old canvas lazy | 2 | **failed**: `console.error: Error: Unable to preload CSS for …/assets/MuscleMapCanvas-CNCmOHTR.css` |

  - So on Chromium the allowance catches the regression in 1 of 2 runs, and it does not fail falsely on the fix.
  - The planned 3× repeat on the old build was **not run**. It needed the shared heavy queue, which was about 2 hours
    long, so the coordinator asked me to drop it. The verdict does not depend on it.
  - The failed run's artefacts are in `/tmp/k57-review/test-results-old2/`. Logs: `m1-chromium-fixed.log`,
    `m1-chromium-old.log` and `m1-chromium-old-2.log`.
- **Proposal:** replace the `test.skip(browserName === 'chromium')` with the allowance above. This is optional.

#### 8. n3: documented, not fixed (nit n-d)

- The comment at `test/chunkGuard.tsx:9-13` states the order dependency and the no-shuffle assumption.
- `chunkGuard` gains a `{ role }` option, but the module-singleton order dependency itself remains.

### Commands and results (on `563fc54`)

| Command | Result |
|---|---|
| `npm run format:check` | OK |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=cbd6b80 npm run lint:changed` | exit 0 (8 files) |
| Vitest: `hosts.chunk.test.tsx` and every file that imports `test/chunkGuard` | 6 files, 14 tests passed |
| `npm run build` | exit 0 |
| `npm run check:bundle` | PASS, 14.63 KB headroom = 185.37 KB |

The six Vitest files are:

- `targets/index.chunk.test.tsx`
- `MuscleMap.chunk.test.tsx`
- `MuscleMap.retry.test.tsx`
- `hosts.chunk.test.tsx`
- `onboardingHost.chunk.test.tsx`
- `useReadinessStart.chunk.test.tsx`

E2E against the one fixed build: each spec ran alone with `nice -n 10 timeout`, `--workers=1`, E2E_PORT=4956.

| Spec | Project | Result |
|---|---|---|
| `e2e/chunk-unload.spec.ts` | desktop-chromium | 1 passed, 1 skipped (`[K57]`) (27.2 s) |
| `e2e/chunk-unload.spec.ts` | iphone-webkit | 2 passed (1.3 min) |
| `e2e/muscle-map.spec.ts` | desktop-chromium | 3 passed (29.3 s) |

Probe specs (uncommitted; each was copied into `e2e/`, run once and deleted):

- the slot and module-chunk probe: log `m1-probe.log`;
- the `[K57]` Chromium experiment (check 7);
- the focus probe: log `m1-focus.log`.

### Out of scope (as briefed)

- The readiness and onboarding page-level fallbacks (earlier m1) are now a known issue.

## Re-review M2 (6f9806e)

VERDICT: PASS

**Counts:** 0 blocking, 0 major, 0 minor, 4 nit.

M2 fixes all four items:

- **mA:** a failed slot chunk is silent on every page. A failed bar chunk shows one card in exactly the bar's
  footprint.
- **mC:** focus lands on the recovered bar, with a visible ring, not on `<body>`.
- **mB:** the copy is moved out of the JSX.
- **n-b:** the retry test now pins the inner boundary.

The route-change reset retries once per navigation and never loops. The initial route gains no new chunk: 185.60 KB,
+0.22 over 185.38, at the cap.

- **Where the checks ran:** at `419916f` (M2 merged onto batch 13's `9f73821`; `git diff 9f73821 419916f` is exactly
  M2's 10 files), detached, E2E_PORT 4956.
- **Afterwards:** `origin/Kav1n/k57-k58-fixes` (`6f9806e`) was merged into this branch as `c51851b`.
- **Clean-up:** every break-and-revert change and every probe spec was removed again, and `git status` was clean
  before the merge.

### Findings (all nits)

#### n-1: a cheap cut that keeps every behaviour

- Rolldown places all of `chunkCopy.ts` that the app uses into the eager `ChunkCardBoundary` chunk (0.54 → 0.74 KB
  gzip).
  - That includes `CHUNK_FAILED_WORKOUT_CONTROLS`, which only the lazy `ActiveWorkoutSlot` chunk reads. Checked in
    `dist`: the string is in `ChunkCardBoundary-*.js` only.
- Moving that one string into `ActiveWorkoutSlot.tsx`, or a second copy module that only the lazy chunk imports, should
  save about 0.03 KB gzip. This was not measured.
- Everything else in that chunk is needed eagerly.

#### n-2: the silent boundary logs no error code, and catches every error the slot throws

- `ChunkCardBoundary.componentDidCatch` logs `{ widget }` only.
- The Shell's `InertBoundary`, which the brief named as the model, logs `{ chunk, error: errorCode(error) }`
  (`Shell.tsx:66-70`).
- The silent boundary also hides any error thrown while rendering `ActiveWorkoutSlot`, for example from its live query,
  not only a chunk failure. So diagnostics cannot tell a crash from a missing file.
- **Fix:** add `error: errorCode(error)` (a few bytes).

#### n-3: at 320 px the compact card's button label wraps

- The label wraps to "Try / again" inside the 75×44 target. The author's note says the same. It is readable, stays
  inside the card, and the shared `Button` is out of scope.

#### n-4: the focus wrapper stays for the rest of the component's life

- After a recovery, the content stays inside a `tabIndex={-1}` `div`. A pointer click on a non-interactive part of the
  bar or figure moves focus to that `div`; `:focus-visible` is false for pointer input, so no ring shows.
- This is harmless, and it is only listed so that nobody is surprised by it later.

#### Observations outside M2 (not counted)

- **The last control can sit under the floating bar:**
  - At maximum scroll, the last control on Today sits 9 px under the floating bar's top edge:
    - "Open Progress" at 683-727 px under a bar top of 718 at 390×844, and 407-451 under 442 at 320×568;
    - "Resume workout" at 779-823 under 814 at 1440×900.
  - The control's centre stays clear and clickable.
  - The numbers are identical with the normal bar and with the card, so this predates M2. `main`'s 88 px bottom padding
    does not include the 62 px bar.
- **Three hosts have no consumer:** the `ExerciseHistoryPanel`, `GymSwitcher` and `GymEquipmentChecklist` hosts are
  exported but have no consumer in the app. Their messages are tree-shaken (none of the three strings is in `dist`).
  This predates M2.

### Checks (all at 419916f)

#### 1. mA(a), slot chunk blocked with no workout: PASS

- **Probe:** desktop-chromium, 390×844, every `ActiveWorkoutSlot-*.js` request aborted. I navigated through the tab
  bar, and counted the warnings in the IndexedDB `diagnostics` store (rows with `lazy_render_failed` and
  `activeWorkoutSlot`).

  | Step | Requests | Warnings | Cards | "Page unavailable" | "workout controls" text |
  |---|---|---|---|---|---|
  | `/today` load, settled | 1 | 1 | 0 | 0 | 0 |
  | same route, +8 s | 1 | 1 | 0 | 0 | 0 |
  | → Food | 2 | 2 | 0 | 0 | 0 |
  | → Train | 3 | 3 | 0 | 0 | 0 |
  | → Progress | 4 | 4 | 0 | 0 | 0 |
  | → Today | 5 | 5 | 0 | 0 | 0 |

- **Console:** the test-local guard only allows the aborted `ActiveWorkout(Slot|Bar)` lines. No other console error
  appeared; the test passed.
- **Resume still works:** with the slot still blocked, I started an empty workout and left to Today, then Train. The
  Train hub showed one "Resume workout" control, and it reached the same `/train/workout/<id>` URL.

#### 2. The route-change reset: PASS

- **One retry per navigation:** each navigation gave exactly one more request, and one more warning once it settled.
- **No loop:** on a fixed route the counts did not grow (8 s, plus 3.5 s settle windows).
- **Fast navigations:** two navigations within about a second (Train, then Start workout) gave 2 requests but only 1
  warning. An attempt that the next navigation overtakes inside its 1.5 s grace is never surfaced. This is bounded and
  is the author's listed open issue.
- **Recovery:**
  - After unblocking, the next navigation (→ Today) loaded the slot, and the bar showed (active workout).
  - Focus was on `MAIN` (the route's own focus handling), so the silent reset does not take focus.
- **Unit pin:** in `hosts.chunk.test.tsx`, a route change offline gives a total of 2 warnings. After 15 s of fake time
  plus a re-render on the same route there are still 2. Back online, a route change loads the slot. See break 5.
- **Cost of `useLocation`:**
  - `ShellFrame` already calls `useLocation()` without a selector (`Shell.tsx:481`), and renders the floating slot
    components without memo (`:579-583`). So `ActiveWorkoutSlotHost` already re-rendered on every location change.
  - The new `useLocation({ select: pathname })` adds one store subscription with a string selector, and no extra
    renders of the subtree.
  - `@tanstack/react-router` was already in the initial route. Its cost is the 0.07 KB the author measured.

#### 3. mA(b), active workout with the bar chunk blocked: PASS

- **One card:** exactly 1 card ("Couldn't load the workout controls."), and no "Page unavailable". The bar was
  requested 3 times (the retries with grace).
- **Try again recovers:** both by keyboard (my probe) and by click (the author's E2E test).
- **Never two messages:**
  - With the slot and the bar both blocked and an active workout: 0 cards and 0 bars after 12 s. The silent slot
    boundary wins, because the bar boundary lives inside the slot chunk.
  - Only one of the two can exist at a time.

#### 4. mA(c), the card box against the normal bar, measured myself on this tree (Part B's restyle included): PASS

| Viewport | Normal bar (x, y, w×h) | Failed card | Tab bar top | Button |
|---|---|---|---|---|
| 390×844 | 12, 718, 366×62 | 12, 718, 366×62 | 787 | 83×44 |
| 320×568 | 12, 442, 296×62 | 12, 442, 296×62 | 511 | 75.6×44 |
| 1440×900 | 1036, 814, 380×62 | 1036, 814, 380×62 | (sidebar) | 83×44 |

- **Tab bar:** never covered (7 px gap).
- **Overflow:** no horizontal overflow at any size.
- **Reachability:** the last content on a scrolled page stays reachable, with the same 9 px edge overlap as the normal
  bar (see the observations above).
- **Bar on the logger route:** the author's E2E test checks the same boxes. I took the screenshots in
  `.shots/K57-review/m2-*`:
  - `m2-390x844-card.png` and `m2-320x568-card.png`;
  - the card in dark and in forced colours;
  - bottom-of-page screenshots with the bar and with the card.

#### 5. mC, focus after Try again: PASS

- **Where focus lands:** I focused the button and pressed Enter. Afterwards `document.activeElement` is a
  `DIV tabindex=-1` that contains the bar region.
  - Its box is 12, 718, 366×62, the same as the bar.
  - `:focus-visible` is true, and the outline is `solid 2px rgb(96, 70, 184)` with a 2 px offset.
  - The screenshot `m2-390-bar-after.png` shows the ring around the bar.
- **Next Tab:** goes to the bar's first control ("Evening workout · 0:17").
- **No layout change:** the bar box after recovery is identical to the box before the failure (12, 718, 366×62). In
  `m2-390-bar-before.png` and `-after.png` the only difference is the ring and the timer.

#### 6. mB, the copy: PASS

- **Every string moved:** the five host messages, the inner MuscleMap message, the bar message and "Try again" are
  constants in `features/training/chunkCopy.ts`. A grep of `hosts.tsx`, `ChunkCardBoundary.tsx`, `MuscleMap.tsx` and
  `ActiveWorkoutSlot.tsx` finds none of them in JSX; they remain only in comments.
- **Wording:** matches each host (muscle map, exercise history, gym switcher, equipment list, workout controls).
- **Initial route:**
  - `chunkCopy` is inlined into the eager `ChunkCardBoundary` chunk (expected, and small; see n-1).
  - `training/copy.ts` is not in the initial route: the initial chunk names are unchanged against `9f73821`, and both
    `copy-*.js` chunks are outside the initial list.

#### 7. n-b, `MuscleMap.retry.test` tells the two boundaries apart: PASS

- It now asserts that `widget.chunkFailed` was logged with `muscleMapCanvas` and never with `muscleMap`, and that the
  message keeps `minHeight`.
- With the inner boundary removed, it fails.
- With the host boundary removed, it still passes, which is correct: the canvas failure belongs to the inner boundary.
  The host boundary is pinned by the `muscleMap` case of `hosts.chunk.test.tsx`, which fails then.

#### 8. Initial route: PASS (185.60 KB, +0.22, at the cap)

- **Builds compared:** I built `9f73821` and `419916f` and ran `check:bundle` on each. The initial-route chunk name
  lists are **identical** (45 entries).
  - `dexie` and `dexie-react-hooks` were already in the initial route at `9f73821`; M2 adds no Dexie and no training
    chunk.
  - `ActiveWorkoutSlot` and `ActiveWorkoutBar` stay lazy.
- **Size changes:**

  | Chunk (gzip) | 9f73821 | 419916f |
  |---|---|---|
  | `ChunkCardBoundary` | 0.54 KB | 0.74 KB |
  | `hosts` | 0.71 KB | 0.73 KB |
  | one `routes` chunk | 1.03 KB | 1.04 KB |
  | **Total** | **185.38 KB** | **185.60 KB** (+0.22; cap 185.60; 14.40 KB headroom under 200) |

#### 9. `ActiveWorkoutBar.test.tsx`: passes at 419916f, and M2 is not the cause either way

- I ran the file twice at `419916f`, with no loop: **5/5 passed both times**, including "shows the bar on its own
  logger route while the Rest complete banner is visible, then hides after auto-dismiss".
- M2 cannot affect it:
  - the test imports `ActiveWorkoutBar` directly, not `ActiveWorkoutSlot` or any other file M2 changed;
  - `ActiveWorkoutBar.tsx` and its test are identical at `c14257f` and `9f73821`.
- So the author's failure at `c14257f` points to timing or load: the test looks for a 4,000 ms `setTimeout` spy call.
  It is not a code difference.

### Break-and-revert (each restored with `git checkout -- <file>`)

| Break | Test | Result |
|---|---|---|
| Slot host boundary shows the card again (no `silent`, message added) | `hosts.chunk.test.tsx` | **1 failed** (the silent-slot test), 4 passed |
| Inner bar boundary removed in `ActiveWorkoutSlot.tsx` | `ActiveWorkoutSlot.chunk.test.tsx` | **1/1 failed** |
| Focus call removed (`focusOnMount` does nothing) | `hosts.chunk.test.tsx` and `ActiveWorkoutSlot.chunk.test.tsx` | **5 failed** (four host cases and the bar case), 1 passed |
| Inner MuscleMap boundary replaced by a passthrough | `MuscleMap.retry.test.tsx` | **1/1 failed** |
| Host MuscleMap boundary replaced by a passthrough | `MuscleMap.retry.test.tsx` | passed (correct; see check 7) |
| (same) | `hosts.chunk.test.tsx` | **4 failed**: `muscleMap`, then three later cases through the module singletons (the known n3 order effect) |
| One-retry guard off (`prev.resetKey !== this.props.resetKey` → `prev !== undefined`) | `hosts.chunk.test.tsx` | **1 failed** (the silent-slot test) |

Logs are in `/tmp/k57-m2/break-*.log`.

### Commands and results (at 419916f)

| Command | Result |
|---|---|
| `npm run format:check` | "All matched files use Prettier code style!" |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=9f73821 npm run lint:changed` | exit 0 (9 files) |
| Vitest: the changed test files and every file that imports `test/chunkGuard` | 7 files, 15 tests passed |
| Vitest: `ActiveWorkoutBar.test.tsx`, twice | 5/5 passed, 5/5 passed |
| `npm run build` | exit 0 |
| `npm run check:bundle` | PASS, 185.60 KB (14.40 KB headroom) |

The seven Vitest files are:

- `hosts.chunk`
- `ActiveWorkoutSlot.chunk`
- `MuscleMap.chunk`
- `MuscleMap.retry`
- `targets/index.chunk`
- `onboardingHost.chunk`
- `useReadinessStart.chunk`

E2E against that one build: each spec ran alone with `nice -n 10 timeout 900`, `--workers=1`. The `[K57-M2]` cases are
in `chunk-unload.spec.ts`.

| Spec | Project | Result |
|---|---|---|
| `e2e/chunk-unload.spec.ts` | desktop-chromium | 3 passed, 1 skipped (`[K57]`, as ruled) (34.8 s) |
| `e2e/muscle-map.spec.ts` | desktop-chromium | 3 passed (12.7 s) |
| `e2e/chunk-unload.spec.ts` | iphone-webkit | 4 passed (1.0 min) |

Probe specs (uncommitted; each was copied into `e2e/`, run once on desktop-chromium and deleted):

- `zz-m2-probe.spec.ts`: three tests, all passed. Log: `/tmp/k57-m2/probe.log`.
- `zz-m2-bottom.spec.ts`: one test, passed. Log: `probe-bottom.log`.

No run failed, so no `test-results` were copied.
