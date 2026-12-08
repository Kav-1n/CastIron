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
