VERDICT: PASS WITH NITS (0 blocking, 0 major, 0 minor, 1 nit)

# R1F Re-Check Review: Reliability Fix Round (Gemini)

Reviewed branch `Kav1n/r1-fix` at tip `f72cfe0c9a6f038e33e39492705a352f352e60f4` (3 commits on `Kav1n/r1-review`
`6d90edf`: `9e60f53`, `fa8ae5d`, `f72cfe0`; author Claude Opus; author note `docs/notes/R1F.md`) on review branch
`Kav1n/r1f-review`. No app or test code was changed; the `m-2` break-and-revert check restored `quietLazy.ts` cleanly
(`git diff` empty), `dist` was rebuilt afterwards, and `test-results/` was removed before committing this note. Per
coordinator ruling, R1 `m-1` (duplicate `console.error` via default `onCaughtError` in `main.tsx`) is deferred as a
follow-up and not counted here.

**Summary:** Every fix in R1F (`M-1`, `m-2`, `n-1`, `n-2`, `n-3`) is sound and verified. `e2e/chunk-recover.spec.ts`
passed `20/20` under `heavy.sh --repeat-each=10` on `desktop-chromium`, all 4 single-spec E2E runs passed, all 24 unit
tests across `quietLazy.test.tsx` and the 7 `chunkGuard` files passed without the deleted `advance(10)`, `m-2`
break-and-revert failed `1/1` on `6d90edf` and passed `9/9` restored, and the initial bundle is `185.84 KB` gzip
(`14.16 KB` under budget). Only one comment-wrapping nit remains (`e2e/chunk-recover.spec.ts:10`, 220 chars); ready to
merge.

## Scope check (Step 2)

- `git diff --stat 6d90edf...f72cfe0` shows exactly 5 files (`+244 / -24`):
  - `apps/web/src/lib/quietLazy.ts` (`+10 / -6`)
  - `apps/web/src/lib/quietLazy.test.tsx` (`+79 / -1`)
  - `apps/web/src/test/chunkGuard.tsx` (`-2`)
  - `e2e/chunk-recover.spec.ts` (`+27 / -15`)
  - `docs/notes/R1F.md` (`+128`)
- Confirmed zero changes to coordinator-owned docs, `playwright.config.ts`, `e2e/support/test.ts`, the console guard,
  `main.tsx`, or any other file.

## Findings

### Blocking

None.

### Major

None.

### Minor

None.

### Nit

- **n-1 (`e2e/chunk-recover.spec.ts:10`, Nit):** Commit `9e60f53` joined two comment lines into one 220-character JSDoc
  line (`* The cut itself is logged by the browser ... "Failed to fetch dynamically imported module" error`). Prettier
  does not rewrap comments, so it slipped past `prettier --check` despite the repo's 120-character wrap convention.
  - **Why it matters:** Readability/style only; no runtime or test impact.
  - **Suggested fix:** Rewrap `e2e/chunk-recover.spec.ts:10` to ≤120 characters whenever the file is next touched.
  - *(Other lines >120 chars checked in Step 4 and not flagged: `e2e/chunk-recover.spec.ts:64` is a 136-char regex
    literal Prettier keeps on one line; `apps/web/src/lib/quietLazy.test.tsx:181` is 121 chars as formatted by Prettier;
    `apps/web/src/test/chunkGuard.tsx:104` at 186 chars is pre-existing and untouched by R1F.)*

## Soundness answers (Step 3)

### 3a. M-1 (`e2e/chunk-recover.spec.ts:59-66`)

- **Narrowest possible allowance:** Yes. The pattern in the second `test.describe` (`:64`) is:
  `/^console\.error: Failed to load resource: [^(]*\(https?:\/\/[^/]+\/(?:assets\/[\w-]+\.(?:js|css|woff2)|data\/manifest\.json):/`.
  It anchors on `^console\.error: Failed to load resource: ` and restricts URLs strictly to same-pattern
  `/assets/<word-or-hyphen>.(js|css|woff2):` and `/data/manifest.json:`.
- **Could a font or manifest line hide a real app failure in this test?** No:
  - Browser resource-load lines never match JavaScript/module errors (`TypeError`, `Importing a module script failed`,
    `Failed to fetch dynamically imported module`), `pageerror`s, CSP violations, or React's error-boundary
    `console.error` output.
  - A chunk that fails to recover still fails both the console guard (React logs the `TypeError`) and the explicit DOM
    assertions (`nutrition-card` visible at `:103`, `Try again` count `0` at `:107` and again 3.5 s later at `:109`).
  - `loadCatalog()` catches manifest fetch failures cleanly (`apps/web/src/app/boot.ts:84-88`), and a cut `.woff2` falls
    back to system typography without error.
- **Global console guard and first test unchanged:** Confirmed. `e2e/support/test.ts` is untouched, and the first test's
  `allowedConsoleErrors` (`e2e/chunk-recover.spec.ts:30-32`) still allows only `NutritionCard-[\w-]+\.js:`.
- **Playwright HTTP cache switch claim verified:** Confirmed in the installed `playwright-core`:
  - Chromium: `node_modules/playwright-core/lib/coreBundle.js:37838-37850` (`_updateProtocolRequestInterceptionForSession`)
    sends `Network.setCacheDisabled` with `{ cacheDisabled: enabled }` whenever request interception (`page.route`) is
    enabled.
  - WebKit (`:46641`, `Page.setCacheDisabled`) and Firefox (`:47664`, `Browser.setCacheDisabled`) do the same.
  - Therefore, warming `/today` before `page.route` does not keep the Figtree `.woff2` served from cache once routing is
    on, and waiting for `document.fonts.ready` before `setOffline(true)` would let the other lazy chunks finish before
    the cut. The narrow `test.use` allowance is the right fix.

### 3b. m-2 (`apps/web/src/lib/quietLazy.ts:174-199`)

- **`ChunkBoundary` snapshot mechanics:** `private readonly lazy: Lazy = current;` (`:185`) binds each mounted
  `ChunkBoundary` instance to the `Lazy` object active when it was constructed. `render()` renders `this.lazy` (`:197`)
  and passes `failed: this.lazy` to `ErrorRelay` (`:196`); `BoundaryState.failed` is removed.
  - **Host "Try again" / `resetKey`:** Still imports the fresh lazy. Every host boundary unmounts `ChunkBoundary` when
    entering its error state (returning fallback UI or `null`) and mounts a brand-new `ChunkBoundary` instance on retry
    or `resetKey` change, which snapshots the freshly swapped `current` (`:164`).
  - **Same-render double catch:** Still swaps only once. Two instances created before a failure both hold
    `this.lazy === lazy1`, both catch `lazy1`'s rejection before either `ErrorRelay.componentDidMount` runs, the first
    instance's `componentDidMount` sees `current === lazy1` and swaps `current = lazy2`, and the second sees
    `current !== lazy1` and leaves `current` alone.
  - **One automatic retry:** Untouched — `create()` (`:147`) still wraps `typedLoad` in `quietChunk(typedLoad)`.
- **Host audit (all 7 `chunkGuard` test files + every other error boundary in `apps/web/src/`):** **Zero** hosts
  re-render without remounting `ChunkBoundary` on "Try again":
  - *7 `chunkGuard` test files and their hosts:*
    1. `apps/web/src/features/training/programs/onboardingHost.chunk.test.tsx` (`ProgramOnboardingStep`) — route
       `CatchBoundary` / `RouteErrorScreen` (`apps/web/src/app/RouteErrorScreen.tsx:35-44`): replaces route children
       with `RouteErrorScreen` on error and remounts them on `reset()`.
    2. `apps/web/src/features/training/hosts.chunk.test.tsx` (`ActiveWorkoutSlotHost`, `MuscleMap`,
       `ExerciseHistoryPanel`, `GymSwitcher`, `GymEquipmentChecklist`, `TrainingTodayCardHost`, `TrainingSettingsHost`,
       `EquipmentSettingsHost`) — `ChunkCardBoundary` (`ChunkCardBoundary.tsx:64-103`, unmounts children while `failed`,
       remounts on `onPress` `:97` or `resetKey` `:66`), `CardErrorBoundary` (`ErrorBoundary.tsx:111-120`), and
       `RouteErrorScreen`.
    3. `apps/web/src/features/training/progression/useReadinessStart.chunk.test.tsx` (`LazyReadinessPromptSheet`) —
       route `CatchBoundary` / `RouteErrorScreen`.
    4. `apps/web/src/features/training/components/ActiveWorkoutSlot.chunk.test.tsx` (`LazyActiveWorkoutBar`) —
       `ChunkCardBoundary` (`ActiveWorkoutSlot.tsx:66-74`).
    5. `apps/web/src/features/training/components/MuscleMap.retry.test.tsx` (`LazyMuscleMapCanvas`) —
       `ChunkCardBoundary` (`MuscleMap.tsx:81-87`).
    6. `apps/web/src/features/training/components/MuscleMap.chunk.test.tsx` (`LazyMuscleMapCanvas`) —
       `ChunkCardBoundary` (`MuscleMap.tsx:81-87`).
    7. `apps/web/src/features/targets/index.chunk.test.tsx` (`ProfileFields`) — route `CatchBoundary` /
       `RouteErrorScreen`.
  - *All other error boundaries in `apps/web/src/`:* `ErrorBoundary` & `CardErrorBoundary` (`app/ErrorBoundary.tsx:61-85,
    111-120`), `OffSearchBoundary` (`features/nutrition/off/OffSearchBoundary.tsx:30-46`), `CardBoundary`
    (`features/progress/chrome.tsx:194-203`, also bumps `key={attempt}`), `BodyErrorBoundary`
    (`features/body/chrome.tsx:34-45`, also bumps `key={attempt}`), `DiaryErrorBoundary`
    (`features/nutrition/diary/DiaryPage.tsx:80-92`), and `LibraryBoundary`
    (`features/nutrition/library/LibraryBoundary.tsx:26-35`) all replace `this.props.children` with fallback UI on error
    and remount on retry.

### 3c. n-1 (`apps/web/src/test/chunkGuard.tsx:144-147`)

- All 7 files importing `chunkGuard` (4 directly calling `expectSurfacedAfterGrace`: `onboardingHost.chunk.test.tsx`,
  `useReadinessStart.chunk.test.tsx`, `MuscleMap.chunk.test.tsx`, `targets/index.chunk.test.tsx`; plus 3 using
  `failChunkImport`/`useChunkGuardTimers`: `hosts.chunk.test.tsx`, `ActiveWorkoutSlot.chunk.test.tsx`,
  `MuscleMap.retry.test.tsx`) passed cleanly (`24/24` tests alongside `quietLazy.test.tsx`, see Step 4).
- Nothing is timing-dependent: `ErrorRelay.componentDidMount` runs and flushes synchronously inside `commitRoot` before
  the host boundary mounts its fallback, so the swap is already complete by the time `findByRole(role)` resolves at
  `chunkGuard.tsx:144`.

### 3d. Break-and-revert tally for m-2

| Step | Action | Command | Result |
| --- | --- | --- | --- |
| 1 | Overwrite `apps/web/src/lib/quietLazy.ts` with `6d90edf` (pre-snapshot) | `npx vitest run --maxWorkers=2 apps/web/src/lib/quietLazy.test.tsx` | **1 failed, 8 passed (9)** — `"keeps a mounted instance on its own lazy when another instance fails and swaps in a fresh one (R1F)"` failed at `:247` (`Second 1` hidden / replaced by `Loading second`) |
| 2 | Restore via `git checkout -- apps/web/src/lib/quietLazy.ts` (`git diff` empty) | `npx vitest run --maxWorkers=2 apps/web/src/lib/quietLazy.test.tsx` | **9 passed, 0 failed (9)** (`2.80s`) |
| 3 | Rebuild after checkout so `dist` is newer than `quietLazy.ts` | `npm run build` | **PASS** (`2.01s`, `dist/assets/index-C1v-u-NM.js`, `dist/sw.js` 326 precache entries) |

## Verification commands and results (Steps 1, 4, 5)

All commands ran on `Kav1n/r1f-review` at `f72cfe0` with `node v26.14.0`, `E2E_PORT=4956`, `CI=`.

### Build, static checks, unit tests, and bundle budget

| Command | Result |
| --- | --- |
| `npm run build` (Step 1 initial + Step 3d post-restore) | **PASS** (`1.70s` / `2.01s`; `dist/assets/index-C1v-u-NM.js`, `dist/sw.js` 326 precache entries) |
| `npx prettier --check` (4 changed source files) | **PASS** (`All matched files use Prettier code style!`) |
| `awk 'length($0) > 120'` (4 changed source files) | 4 lines >120 chars: `e2e/chunk-recover.spec.ts:10` (220, **n-1**), `e2e/chunk-recover.spec.ts:64` (136, regex), `quietLazy.test.tsx:181` (121, Prettier `it(...)`), `chunkGuard.tsx:104` (186, pre-existing) |
| `npm run typecheck` | **PASS** (exit 0 across server, web, core, data, root, `e2e/tsconfig.json`) |
| `LINT_BASE=6d90edf npm run lint:changed` | **PASS** (`linting 4 changed file(s) (since 6d90edf)`, 0 errors/warnings) |
| `npm run check:bundle` | **PASS** (`TOTAL raw 551.25 KB \| gzip 185.84 KB`, budget `200.00 KB`, headroom `14.16 KB`; preload lists `0.08 KB`, shell-shared acyclic) |
| `npx vitest run --maxWorkers=2` (`quietLazy.test.tsx` + 7 `chunkGuard` test files) | **PASS** (`8 passed (8)` files, `24 passed (24)` tests, `22.06s`) |

### E2E runs (`--workers=1 --retries=0 --trace=off`)

| Spec | Project | Load average (before) | Result |
| --- | --- | --- | --- |
| `heavy.sh`: `e2e/chunk-recover.spec.ts --repeat-each=10` | `desktop-chromium` | `31.57, 30.37, 35.99` (queued ticket 231; ran slot 2 at `02:34:00 UTC`) | **20 passed** (`2.2m`) |
| `nice -n 10`: `e2e/chunk-recover.spec.ts` | `iphone-webkit` | `45.45, 53.50, 54.13` | **1 passed, 1 skipped** (`9.3s`) |
| `nice -n 10`: `e2e/chunk-unload.spec.ts` | `desktop-chromium` | `43.78, 52.72, 53.86` | **3 passed, 1 skipped** (`53.0s`) |
| `nice -n 10`: `e2e/muscle-map.spec.ts` | `desktop-chromium` | `48.32, 52.39, 53.67` | **3 passed** (`33.6s`) |
| `nice -n 10`: `e2e/nutrition-today.spec.ts` | `desktop-chromium` | `58.46, 54.46, 54.32` | **3 passed** (`33.3s`) |

`rm -rf test-results` run after E2E; working tree clean (`git status -sb` shows only `Kav1n/r1f-review` and this note).
