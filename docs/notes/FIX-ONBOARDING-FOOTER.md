# FIX-ONBOARDING-FOOTER — Onboarding footer jump on lazy step load

## Outcome
- **Branch:** `Kav1n/fix-onboarding-footer` (branched from `origin/Kav1n/feat-fitness-nutrition-app`
  `ffac5161`).
- **Result:** Confirmed the `desktop-webkit` `[ON-2]` failure (`e2e/onboarding-flow.spec.ts:186`)
  was a pre-existing onboarding layout bug, reproduced it deterministically on `ffac5161`, fixed it
  in `apps/web/src/features/onboarding/OnboardingPage.tsx`, added `e2e/onboarding-footer.spec.ts`,
  verified `30/30` on a `10x` `desktop-webkit` repeat loop, and added the before/after addendum to
  `.shots/B18-sheet/`.

## Root cause & evidence
- **CI trace (`on2-dw-v1`):** Frame `page@12b07b316a5fefe30513ea565b3fe34a-1796880826112.jpeg`
  (at click) shows `/onboarding/program` on its 4-line loading skeleton with the card ~320 px tall
  and the footer (`Not now`, `Use this program`) one-third of the way down the viewport. Frame
  `...-1796880826289.jpeg` (~160 ms later) shows `ProgramOnboardingStep` rendered and the sticky
  footer jumped to the bottom of the viewport.
- **Code cause (predates Batch 18):** `apps/web/src/features/onboarding/OnboardingPage.tsx:414`
  styled `<form>` with `min-h-full lg:my-auto lg:min-h-0`, while `<footer>` (`:513`) was
  `sticky bottom-0`. At `lg:` (`>= 1024 px`), `lg:min-h-0` collapsed `<form>` to its content height
  while a lazy step showed its short skeleton (`footer.y = 294` on `1440x900`). When the step chunk
  committed (`ProgramOnboardingStep` or `ProfileFields`), `<form>` grew past the viewport height
  and the footer jumped down (`+531 px` on Program, `+491 px` on Profile). Any pointer or finger
  press straddling that commit released outside the button, so `react-aria`'s `usePress` cancelled
  the press and the tap was lost.
- **Deterministic before-fix repro (`ffac5161`):** Running `e2e/onboarding-footer.spec.ts` on
  `ffac5161` (holding `ProgramOnboardingStep-*.js` with `page.route`, `mouse.down()` on `Not now`,
  releasing the chunk, waiting for `Recommended for you`, then `mouse.up()` at the same point):
  - `desktop-webkit` (load `22.03`): **FAILED 2/2** (`Not now` press lost -> stayed on
    `/onboarding/program` for 10 s; Profile footer jumped `491 px`).
  - `desktop-chromium` (load `14.26`): **FAILED 2/2** (`Not now` press lost -> stayed on
    `/onboarding/program` for 10 s; Profile footer jumped `491 px`).
  - `iphone-webkit` (load `20.28`): passed 2/2 (`min-h-full` already stretched `<form>` to 844 px
    below `lg:`, `0 px` delta).

## Fix
- **`apps/web/src/features/onboarding/OnboardingPage.tsx`:**
  - Replaced `min-h-full lg:my-auto lg:min-h-0` on `<form>` (`:414`) with `min-h-dvh`. Because the
    step body has `flex-1` and `<footer>` is `sticky bottom-0`, the footer now sits at the viewport
    bottom in every loading and loaded state (including `ProgramOnboardingStep` Suspense at `:473`,
    `ProfileFields` Suspense, `"Working out your targets"` at `:485`, `StepChunkBoundary` errors,
    and short steps like `Units` and `Focus` — note: `Goal` is 965–971 px, taller than the viewport,
    corrected in Round 2 per N3).
  - Added `min-h-dvh` and matching `lg:` card chrome to the initial `"Loading setup"` wrapper
    (`:81`) so the card frame stays steady when `OnboardingFlow` mounts.
  - No copy, step order, tap count, or initial-route bundle changes (`0.00 KB` gzip delta).
  - Optional next-step chunk prewarming was skipped to stay strictly within
    `apps/web/src/features/onboarding/**` and avoid cross-feature dynamic imports into
    `@/features/targets` or `@/features/training`.
- **New E2E spec (`e2e/onboarding-footer.spec.ts`):**
  - Verifies a press on `"Not now"` straddling `ProgramOnboardingStep` chunk commit still advances
    to `/onboarding/summary` with `<= 1 px` footer movement (1 px `lg:border`).
  - Verifies the `Profile` step footer stays within `<= 1 px` when `ProfileFields` replaces its
    skeleton.
  - `[ON-2]` in `e2e/onboarding-flow.spec.ts` is unchanged.

## Verification & proofs
- **Static & unit checks:**
  - `npx prettier --check`: rc `0` (load `12.39`).
  - `npm run typecheck`: rc `0` (load `12.39`).
  - `LINT_BASE=ffac5161 npm run lint:changed`: rc `0`, `2` files (load `14.07`).
  - `npx vitest run apps/web/src/features/onboarding --maxWorkers=2`: rc `0`, `7/7` files, `70/70`
    tests passed (load `13.37`).
  - `npm run build && npm run check:bundle`: rc `0`, `193.20 KB` gzip (`6.80 KB` headroom; matches
    `ffac5161` byte-for-byte).
  - Line-length check on changed/added lines & note: `0` lines `> 120` chars.
- **Single-spec E2E (`dbus-run-session -- nice -n 10 --workers=1 --retries=0 --trace=off`,
  `E2E_PORT=4964`; all started above load 12 -> report only):**
  - `e2e/onboarding-footer.spec.ts`: `desktop-chromium` `2/2` (load `16.48`), `iphone-webkit`
    `2/2` (load `15.97`), `desktop-webkit` `2/2` (load `17.25`).
  - `e2e/onboarding-install.spec.ts`: `desktop-chromium` `3/3` (load `18.59`), `iphone-webkit`
    `3/3` (load `20.69`), `desktop-webkit` `3/3` (load `21.70`).
  - `e2e/onboarding-flow.spec.ts`: `desktop-chromium` `15/15` (load `22.61`), `iphone-webkit`
    `12` passed / `3` skipped (load `21.27`), `desktop-webkit` `12` passed / `3` skipped
    (load `21.72`).
- **Queued repeat loop (`heavy.sh`, ticket 229, `--output=test-results-onbloop`, deleted after):**
  - `e2e/onboarding-flow.spec.ts:186` + `e2e/onboarding-footer.spec.ts` on `desktop-webkit` with
    `--repeat-each=10 --workers=1 --retries=0 --trace=off`: **30/30 passed** (`10/10` `[ON-2]`,
    `20/20` footer stability) in `1.6m`, host load `24.39 -> 28.78` (report only).
- **Viewport & 200% text matrix (`/onboarding/program`, After):**
  - `390x844` light & dark (`100%`): `loading.y=711 -> loaded.y=711` (`0 px` delta).
  - `1440x900` light (`100%`): `loading.y=824 -> loaded.y=825` (`1 px` border delta; was `+531 px`
    on `ffac5161`).
  - `1280x720` (`100%`): `loading.y=644 -> loaded.y=645` (`1 px` delta, `overflowX=false`).
  - `390x844` (`200%` text): `loading.y=628 -> loaded.y=628` (`0 px` delta, `overflowX=false`).
  - `1280x720` (`200%` text): `loading.y=576 -> loaded.y=576` (`0 px` delta, `overflowX=false`).
  - `1440x900` (`200%` text): `loading.y=755 -> loaded.y=756` (`1 px` delta, `overflowX=false`).
- **Merge-tree checks (`git merge-tree --write-tree` against `c5dccf33`):**
  - `origin/Kav1n/test-races` (`5c0a533b`): CLEAN (rc `0`).
  - `origin/Kav1n/perf-harness` (`1f306c1c`): CLEAN (rc `0`).
  - `origin/Kav1n/perf-k99` (`171356e6`): CLEAN (rc `0`).
  - `origin/Kav1n/perf-k100` (`3e10e2ca`): CLEAN (rc `0`).

## Sheet addendum
- **Paths (uncommitted, in `p2b-polish`):**
  - `.shots/B18-sheet/index.html` (added `"Addendum: onboarding footer (ON-2)"` right after
    `<header>`, keeping all 54 Batch 18 images intact)
  - `.shots/B18-sheet/sheet.png` (re-rendered at `1584 px` wide; `72/72` images loaded, `0` broken)
- **What it shows:** Before (`ffac5161`) vs After (`c5dccf33`) for `/onboarding/program` (loading
  chunk held and loaded) and `/onboarding/units` (short step) at `390x844` light & dark
  (`iphone-webkit`) and `1440x900` light (`desktop-chromium`).
- **Inspection:** Visually inspected the addendum and re-rendered `sheet.png`. Mobile `390x844` is
  unchanged in light and dark; desktop `1440x900` eliminates the `+531 px` jump on `Program` and
  keeps `Units` consistently bottom-anchored inside the `560 px` card with clear contrast and zero
  clipping.

## Open issues
- See Round 2 below (Round 1 had F1's 34 px iPhone scroll and F3's unseen-program commit, both
  resolved in Round 2; Round 2 also restored the content-sized desktop card per F2).

---

## Round 2

Addresses `F1`, `F2`, `F3`, and `N1–N4` from `docs/notes/FIX-ONBOARDING-FOOTER-review.md`
(`0d3d3c3c`) for Batch 19, following the coordinator's decision to keep the content-sized desktop
card so `Next` stays right below short desktop steps (`Units`, `Focus`, `Summary`).

### What changed and why
1. **Restored `ffac5161` container classes (F1 & F2):**
   - `apps/web/src/features/onboarding/OnboardingPage.tsx` restores `min-h-full lg:my-auto
     lg:min-h-0` on `<form>` and `mx-auto w-full max-w-[560px] p-4` on the `"Loading setup"`
     wrapper. This eliminates F1's 34 px iPhone home-indicator scroll and preserves the
     content-sized desktop card on short steps (`Units`, `Focus`, `Summary`; note per N3 that
     `Goal` is 965–971 px, taller than the viewport).
2. **Preload lazy steps before changing step via React `useTransition` (F2a):**
   - Lifted `<ProfileFields>` out of its inner `<Suspense>` in `ProfileStep.tsx` so every lazy step
     (`ProfileFields`, `ProgramOnboardingStep`, any future lazy slot) shares one persistent
     `<Suspense>` inside `OnboardingFlow`.
   - Forward navigation (`Next`, and healthy `Skip` from `Profile -> Program`) updates
     `displayedStep` inside `startStepTransition`, keeping the current step visible on screen with
     `Next` showing `isPending` (`aria-busy="true"`) until the target chunk loads, then commits the
     new step and updates the router URL (focusing `<h1>` once `displayedStep === step`).
   - `Back` stays enabled while `Next` is pending and cancels the transition immediately via an
     urgent state update + `navigate`.
   - If the target chunk fails to load, `retryableLazy` relays the error into `StepChunkBoundary`,
     committing the transition to the target step's `"This step didn't load"` + `"Try again"` UI
     (never a dead tap). Zero cross-feature internal imports and `0.00 KB` added to initial JS.
3. **Disable footer actions while a step is suspended & block unseen commits (F2b & F3):**
   - `StepSuspenseFallback` marks `stepSuspended = true` synchronously in `useLayoutEffect`
     whenever `<Suspense>` renders a skeleton (reload or deep link into `/onboarding/program` or
     `/onboarding/profile`), disabling all footer buttons (`Use this program`, `Not now`, `Next`,
     `Start using Castiron`) while leaving header `Back` and `Skip` enabled.
   - `slotValid` now defaults to `false` until the mounted slot component calls `setValid(true)`,
     guaranteeing `"Use this program"` can never commit an unseen program during loading (F3).
4. **Expanded `e2e/onboarding-footer.spec.ts` (6 tests, N1 & N2):**
   - Exact test titles matching what each test asserts (N1).
   - Covers: `Next` pending on step 4 -> step 5 loaded -> `Not now` works; `Back` working while
     `Next` is pending; `Next` advancing to step 5 error boundary on chunk abort; reload into
     `/onboarding/program` disabling footer actions and blocking `Use this program` (F2b & F3);
     summary `"Working out your targets"` disabling `Start using Castiron` (N2); `"Loading setup"`
     showing no footer actions before opening `Units` (N2).

### Proofs & commands (Round 2)
- **Static & unit checks:**
  - `npx prettier --check` (3 changed files): rc `0`.
  - `npm run typecheck`: rc `0`.
  - `LINT_BASE=ffac5161 npm run lint:changed`: rc `0` (`3` files).
  - `npx vitest run apps/web/src/features/onboarding --maxWorkers=2`: rc `0`, `7/7` files, `70/70`
    tests passed (load `8.28`).
  - `npm run build`: rc `0` (fixture build, `"source": "fixtures"`, load `8.96`).
  - `npm run check:bundle`: rc `0`, `193.20 KB` gzip (`6.80 KB` headroom, load `8.96`).
  - `npm run perf:chunks`: rc `0`, `50` initial / `274` lazy JS (`877.53 KB` gz), `1` WASM
    (load `8.96`).
  - Line-length check on changed/added lines & note: `0` lines `> 120` chars.
- **New spec against base `ffac5161` (proving pre-fix failures, all report only, load > 12):**
  - `desktop-chromium` (load `18.93`), `iphone-webkit` (load `24.44`), `desktop-webkit`
    (load `24.80`): **3 failed / 3 passed** on every engine — the F2a pending-`Next` test, the
    `Back`-while-pending test, and the F2b/F3 reload disabled-footer + `"Use this program"` test
    all failed on `ffac5161`; summary, `"Loading setup"`, and chunk-abort error-card passed.
- **Single-spec E2E on Round 2 tip (`dbus-run-session -- nice -n 10 --workers=1 --retries=0
  --trace=off`, `E2E_PORT=4964`; runs above load 12 are report only):**
  - `e2e/onboarding-footer.spec.ts`: `desktop-chromium` `6/6` (load `10.64`, counted),
    `iphone-webkit` `6/6` (load `13.37`, report only), `desktop-webkit` `6/6` (load `13.90`,
    report only).
  - `e2e/onboarding-flow.spec.ts`: `desktop-chromium` `15/15` (load `14.81`), `iphone-webkit`
    `12` passed / `3` skipped (load `16.59`), `desktop-webkit` `12` passed / `3` skipped
    (load `16.34`).
  - `e2e/onboarding-install.spec.ts`: `desktop-chromium` `3/3` (load `16.11`), `iphone-webkit`
    `3/3` (load `20.19`), `desktop-webkit` `3/3` (load `13.25`).
  - `e2e/a11y/axe.spec.ts -g onboarding`: `desktop-chromium` `1/1` (load `16.66`), `iphone-webkit`
    `1/1` (load `19.04`), `desktop-webkit` `1` skipped (load `12.75`).
  - `e2e/a11y/keyboard.spec.ts -g onboarding`: `desktop-chromium` `1/1` (load `17.23`),
    `iphone-webkit` `1/1` (load `17.19`), `desktop-webkit` `1/1` (load `12.29`).
- **No `heavy.sh` repeat loop run in this round** (deferred to re-check so Batch 18 CI/gate keeps
  the queue and quiet machine).
- **Merge-tree checks (`git merge-tree --write-tree` against `ba5e4f6a`):**
  - `origin/Kav1n/test-races` (`5c0a533b`): CLEAN (rc `0`).
  - `origin/Kav1n/perf-harness` (`1f306c1c`): CLEAN (rc `0`).
  - `origin/Kav1n/perf-k99` (`171356e6`): CLEAN (rc `0`).
  - `origin/Kav1n/perf-k100` (`3e10e2ca`): CLEAN (rc `0`).
  - `origin/Kav1n/fix-ro-loop` (`4695222b`): CLEAN (rc `0`).

### Sheets
- **Batch 18 sheet restored (uncommitted):** removed the ON-2 addendum from
  `.shots/B18-sheet/index.html`, removed `onb-*.png` from `.shots/B18-sheet/img/`, and re-rendered
  `.shots/B18-sheet/sheet.png` (`54/54` images loaded, `0` broken).
- **Batch 19 ON-2 sheet (uncommitted):**
  - `.shots/ON2-sheet/index.html` and `.shots/ON2-sheet/sheet.png` (`1584 px` wide, `26/26` images
    loaded, `0` broken; images in `.shots/ON2-sheet/img/`).
  - Shows before (`ffac5161`) vs after (`5c219483`) at `390x844` light & dark (`iphone-webkit`) and
    `1440x900` light (`desktop-chromium`) for: Row 1 `Next` pending on step 4 with Program held,
    Row 2 reload skeleton on `/onboarding/program` with disabled footer, Row 3 unchanged loaded
    `Program` and `Units` steps, and an `"Alternative: full-height card (not chosen)"` panel using
    the `ded4783d` desktop `Units` and `Program` loading shots.
  - Visually inspected both `sheet.png` files and individual light/dark shots: captions match what
    was observed, disabled states are clear, no clipping or broken images.

### Open issues (Round 2)
- The `heavy.sh` repeat loop was intentionally skipped in this round (batch 18 CI/gate priority)
  and remains for the re-check pass.
- On a direct reload or deep link into `/onboarding/program` or `/onboarding/profile` on desktop,
  the card still grows from the short skeleton to the loaded step once the chunk arrives; because
  all footer actions are disabled during the skeleton, no press can straddle the resize or commit
  unseen content.

---

## Round 3

Addresses `R2-F1` and `R2-N1–R2-N4` from `"Round 2 re-check"` in
`docs/notes/FIX-ONBOARDING-FOOTER-review.md` (`f74ec49b`, verdict `PASS WITH NITS`) on top of
pushed Round 2 tip `d02b198c` (without rewriting pushed history).

### What changed and why
1. **Bounded pending `Next` transition & immediate `Skip` while pending (`R2-F1`, `ad6e19a6`):**
   - `apps/web/src/features/onboarding/OnboardingPage.tsx` adds named constant
     `STEP_TRANSITION_TIMEOUT_MS = 4_000` and `transitionTimerRef` (cleaned up on unmount, on
     `goImmediate`, on transition commit, and on external URL change such as browser Back).
   - When `transitionTo(target)` starts a lazy-step transition, a `4_000 ms` timer falls through
     to `goImmediate(target)` if still pending on `target`, committing the target route to its
     skeleton with all footer buttons disabled while header `Back` and `Skip` stay usable (and
     rendering the step as soon as the chunk arrives).
   - In `skip()`, tapping header `Skip` while `isTransitionPending` now calls `goImmediate(after)`
     instead of joining the pending transition, so a user on a slow network can skip immediately
     without waiting for the 4 s timeout. `Back` continues to cancel a pending transition at once.
2. **Restored Profile intro during reload skeleton (`R2-N1`, `ad6e19a6`):**
   - Exported `PROFILE_STEP_INTRO` from `apps/web/src/features/onboarding/ProfileStep.tsx` (single
     source of copy) and passed it to `StepSuspenseFallback` when `displayedStep === 'profile'`,
     restoring `"Used only on your device to estimate starting energy targets."` above the 5-line
     `"Loading questions"` skeleton while leaving loaded `ProfileStep` unchanged (`0 px` delta).
3. **Expanded `e2e/onboarding-footer.spec.ts` (`8` tests, `R2-F1` & `R2-N2`, `81678bc1`):**
   - Tightened `Loading` status locators to `{ name: 'Loading', exact: true }` (`R2-N2`).
   - Added Test 6 (`Next from step 4 falls through to step 5 disabled skeleton after pending
     timeout, and Skip moves on`) and Test 7 (`header Skip while Next is pending on step 4 moves
     to step 5 at once without waiting for timeout`), keeping all 6 Round 2 tests intact.

### Proofs & commands (Round 3)
- **Before-fix proof on Round 2 tip `d02b198c` (2 new R2-F1 tests, all report only, load > 12):**
  - `desktop-chromium` (load `19.11`), `iphone-webkit` (load `18.36`), `desktop-webkit` (load
    `18.36`): **2/2 FAILED** on every engine — both timeout fall-through and immediate header
    `Skip` while pending stayed stuck on `/onboarding/goal`.
- **Static, unit & build checks on Round 3 tip (`81678bc1`):**
  - `npx prettier --check` (3 changed files): rc `0` (load `22.12`).
  - `npm run typecheck`: rc `0` (load `22.12`).
  - `LINT_BASE=ffac5161 npm run lint:changed`: rc `0`, `3` files (load `22.10`).
  - `npx vitest run apps/web/src/features/onboarding --maxWorkers=2`: rc `0`, `7/7` files, `70/70`
    tests passed (load `28.70`).
  - `npm run build`: rc `0` (fixture build, `"source": "fixtures"`).
  - `npm run check:bundle`: rc `0`, `193.21 KB` gzip (`6.79 KB` headroom; `+0.01 KB` gzip).
  - `npm run perf:chunks`: rc `0`, `50` initial / `274` lazy JS (`877.66 KB` gz), `1` WASM
    (load `33.65`).
  - Line-length check on changed/added lines & note: `0` lines `> 120` chars.
- **Single-spec E2E on Round 3 tip (`dbus-run-session -- nice -n 10 --workers=1 --retries=0
  --trace=off`, `E2E_PORT=4964`; all started above load 12 -> report only):**
  - `e2e/onboarding-footer.spec.ts`: `desktop-chromium` `8/8` (load `38.10`), `iphone-webkit`
    `8/8` (load `43.64`), `desktop-webkit` `8/8` (load `48.00`).
  - `e2e/onboarding-flow.spec.ts`: `desktop-chromium` `15/15` (load `39.04`), `iphone-webkit`
    `12` passed / `3` skipped (load `54.91`), `desktop-webkit` `12` passed / `3` skipped
    (load `54.90`).
  - `e2e/onboarding-install.spec.ts`: `desktop-chromium` `3/3` (load `40.88`), `iphone-webkit`
    `3/3` (load `56.36`), `desktop-webkit` `3/3` (load `49.65`).
  - `e2e/a11y/axe.spec.ts -g onboarding`: `desktop-chromium` `1/1` (load `41.12`), `iphone-webkit`
    `1/1` (load `54.57`), `desktop-webkit` `1` skipped (load `42.86`).
  - `e2e/a11y/keyboard.spec.ts -g onboarding`: `desktop-chromium` `1/1` (load `41.46`),
    `iphone-webkit` `1/1` (load `48.23`), `desktop-webkit` `1/1` (load `42.86`).
- **No `heavy.sh` run in this round** (Batch 18 CI v2 holds the queue).
- **Merge-tree checks (`git merge-tree --write-tree` against Round 3 tip):**
  - `refs/coord/batch18` (`587fd104`): CLEAN (rc `0`).
  - `origin/Kav1n/test-as177` (`a70514de`): CLEAN (rc `0`).
  - `origin/Kav1n/segctrl-ro` (`d6af4722`): CLEAN (rc `0`).

### Sheet updates (`R2-N3`)
- `.shots/B18-sheet/` left completely untouched (`54` images, final).
- `.shots/ON2-sheet/` updated (uncommitted):
  - Fixed both Row 1 and Alternative captions so they accurately state that mobile base footer did
    not move and that the rejected full-height card puts `Next` ~261–299 px lower at 1440 (`Units`
    `553 -> 838`, `Focus` `539 -> 838`, `Summary` `577 -> 838`).
  - Cropped all `1440x900` desktop shots to the centered `560 px` card (`680x900`) so desktop UI
    is sharp and legible at sheet scale.
  - Added after-only Row 4 showing the 4 s pending-transition timeout fall-through to the disabled
    step-5 skeleton at `390x844` light (`iphone-webkit`) and `1440x900` light (`desktop-chromium`),
    then re-rendered `.shots/ON2-sheet/sheet.png` (`1584 px` wide, `28/28` images loaded, `0`
    broken).
  - Visually inspected `sheet.png`, `r4-timeout-after-390-light.png`,
    `r4-timeout-after-1440-light.png`, and `r1-next-held-after-1440-light.png`: clean alignment,
    legible cropped desktop cards, clear disabled footer and active header `Back`/`Skip`.

### Open issues (Round 3)
- The `heavy.sh` repeat loop remains intentionally deferred to the re-check/CI pass while Batch 18
  CI v2 holds the queue.
- On a direct reload or deep link (or 4 s stalled-chunk timeout) into `/onboarding/program` or
  `/onboarding/profile` on desktop, the card still grows from the short skeleton to the loaded step
  once the chunk arrives; all footer actions stay disabled while suspended so no press can straddle
  the resize or commit unseen content.

---

## Round 4

Addresses all three nits (`R3-N1`, `R3-N2`, `R3-N3`) from `"Round 3 re-check"` in
`docs/notes/FIX-ONBOARDING-FOOTER-review.md` (`00611d82`, verdict `PASS WITH NITS`) on top of
pushed Round 3 tip `9fad3199` (without rewriting pushed history).

### What changed and why
1. **Pending state on `Skip` instead of `Next` during slow `Skip` transitions (`R3-N3`, `371a2ac4`):**
   - First tested the immediate-commit alternative (`goImmediate(after)` in `skip()`) under normal
     unthrottled cold loading (no held chunks, `serviceWorkers: 'block'`):
     - `desktop-chromium`: `focus -> profile` flashed the skeleton for `325 ms` (`18` frames, footer
       jumped `334 -> 825`), `profile -> program` for `315 ms` (`19` frames, `294 -> 825`), and
       `goal -> program` for `309 ms` (`19` frames, `294 -> 825`).
     - `iphone-webkit`: `focus -> profile` flashed for `321 ms` (`12` frames), `profile -> program`
       for `328 ms` (`15` frames), and `goal -> program` for `333 ms` (`13` frames).
   - Because immediate commit flashed a visible skeleton for ~320 ms and re-introduced the 491–531 px
     desktop jump on every cold `Skip`, kept the React transition for healthy `Skip` and added
     `pendingTrigger: 'next' | 'skip' | null` in
     `apps/web/src/features/onboarding/OnboardingPage.tsx`:
     - When `Skip` initiates a transition (`skipPending`), header `Skip` shows `isPending={true}`
       (spinner + `"Skip — working"`, no new copy), `Next` shows no spinner and stays disabled,
       `Back` stays enabled, and the 4 s timeout still falls through to the disabled target skeleton
       where `Skip` is enabled again.
     - When `Next` initiates a transition (`nextPending`), `Next` shows `isPending={true}` and
       header `Skip` remains enabled and commits immediately via `goImmediate(after)` as before.
2. **Exact `page.clock` timing tests & new `Skip`-pending test (`R3-N1` & `R3-N3`, `d077b514`):**
   - Updated Test 6 and Test 7 in `e2e/onboarding-footer.spec.ts` to use `page.clock.install()`
     before `goto`: Test 6 steps `3_900 ms` (still on `/onboarding/goal`) then `200 ms` (commits to
     step 5 disabled skeleton); Test 7 originally assumed `install()` paused the clock (corrected in
     Round 5 via explicit `pauseAt(Date.now() + 1_000)` after step load, per R4-F1).
   - Added Test 8 (`header Skip on Profile with Program chunk held shows pending state on Skip (not
     Next) until timeout`), verifying `aria-busy="true"` on `Skip`, no `aria-busy` on disabled
     `Next`, `Back` enabled, and 4 s timeout fall-through via `page.clock.runFor(4_100)`.

### Proofs & commands (Round 4)
- **Before-fix proof on Round 3 tip `9fad3199` (Tests 6–8, all report only, load > 12):**
  - `desktop-chromium` (load `34.67`), `iphone-webkit` (load `32.62`), `desktop-webkit` (load
    `29.00`): **Tests 6 & 7 PASSED** (confirming `page.clock` coverage of R2-F1), **Test 8 FAILED**
    on every engine (`Skip` lacked `aria-busy="true"` while `Next` showed the spinner).
- **Static, unit & build checks on Round 4 tip (`371a2ac4` / `d077b514`):**
  - `npx prettier --check` (2 changed code files): rc `0` (load `26.87`).
  - `npm run typecheck`: rc `0` (load `26.87`).
  - `LINT_BASE=ffac5161 npm run lint:changed`: rc `0`, `3` files (load `30.88`).
  - `npx vitest run apps/web/src/features/onboarding --maxWorkers=2`: rc `0`, `7/7` files, `70/70`
    tests passed (load `37.68`).
  - `npm run build`: rc `0` (fixture build, `"source": "fixtures"`).
  - `npm run check:bundle`: rc `0`, `193.20 KB` gzip (`6.80 KB` headroom).
  - `npm run perf:chunks`: rc `0`, `50` initial / `274` lazy JS (`877.71 KB` gz), `1` WASM.
- **Single-spec E2E on Round 4 tip (`nice -n 10 dbus-run-session -- npx playwright test ...
  --workers=1 --retries=0 --trace=off`, `E2E_PORT=4964`; all started above load 12 -> report only):**
  - `e2e/onboarding-footer.spec.ts`: `desktop-chromium` `9/9` (load `32.09`, `18.5 s`),
    `iphone-webkit` `9/9` (load `28.68`, `22.2 s`), `desktop-webkit` `9/9` (load `27.70`, `22.8 s`).
  - `e2e/onboarding-flow.spec.ts`: `desktop-chromium` `15/15` (load `27.25`, `49.4 s`),
    `iphone-webkit` `12` passed / `3` skipped (load `29.51`, `57.3 s`), `desktop-webkit` `12`
    passed / `3` skipped (load `35.18`, `1.1 m`).
  - `e2e/a11y/axe.spec.ts -g onboarding`: `desktop-chromium` `1/1` (load `39.48`, `21.5 s`),
    `iphone-webkit` `1/1` (load `38.41`, `27.1 s`).
  - `e2e/a11y/keyboard.spec.ts -g onboarding`: `desktop-chromium` `1/1` (load `42.28`, `8.9 s`),
    `iphone-webkit` `1/1` (load `45.26`, `9.7 s`).
- **No `heavy.sh` run in this round** (deferred to re-check).
- **Merge-tree checks (`git merge-tree --write-tree` against Round 4 tip):**
  - `refs/coord/batch18` (`587fd104`): CLEAN (rc `0`).
  - `origin/Kav1n/test-as177` (`cd1d2ba1`): CLEAN (rc `0`).
  - `origin/Kav1n/segctrl-ro` (`2fa3e1b2`): CLEAN (rc `0`).
  - `origin/Kav1n/sync-import-fail` (`3a14d96d`): CLEAN (rc `0`).
  - `origin/Kav1n/fix-askai-shift` (`803d3e99`): CLEAN (rc `0`).

### Sheet updates (`R3-N2`)
- `.shots/B18-sheet/`, `.shots/ASKAI-sheet/`, and `.shots/perf-k100/` left completely untouched.
- `.shots/ON2-sheet/` updated (uncommitted; header names `371a2ac4`, `32/32` images loaded, `0`
  broken):
  - Retook **every** `after` shot on final code commit `371a2ac4` with hover cleared and transitions
    settled (`animations: 'disabled'`).
  - Row 3a (`Program loaded`): settled footer matches `ffac5161` before (`rgb(96, 75, 197)` on both
    before and after at `1440`). Row 3b (`Units`): default Imperial radio matches before and after.
  - Row 4 (`4 s timeout`): retaken after `StepProgress` finished animating to exact `5/6` (`83.3%`),
    and laid out in `.cols-390-1440` so the `390` shot has the exact same width as Rows 1–3.
  - Added Row 5 (`R3-N3`: header `Skip` on Profile with Program chunk held, before `9fad3199` vs
    after `371a2ac4`) at `390x844` light (`iphone-webkit`) and `1440x900` light (`desktop-chromium`).
  - Visually inspected `sheet.png`, Row 3b, Row 4, and Row 5 frames: exact alignment, zero clipping,
    progress bar at `5/6`, spinner cleanly on `Skip` with `Next` idle.

### Open issues (Round 4)
- All browser runs started above host load `12` (report only) and the `heavy.sh` repeat loop
  remains for the re-check pass.
- On a direct reload, deep link, or 4 s stalled-chunk timeout into `/onboarding/program` or
  `/onboarding/profile` on desktop, the card still grows from the short skeleton to the loaded step
  once the chunk arrives; all footer actions stay disabled while suspended so no press can straddle
  the resize or commit unseen content.

---

## Round 5

Addresses `R4-F1` (major) and optional `R4-N2` (nit) from `"Round 4 re-check"` in
`docs/notes/FIX-ONBOARDING-FOOTER-review.md` (`752cf44a`, verdict `FAIL`) on top of `82107e46`.
`R4-N3` (24 px leftward growth of the pending `Skip` box) is left as a follow-up per instructions.

### What changed and why
1. **Pause `page.clock` after step load in Tests 6–8 (`R4-F1`, `60dd2fe0`):**
   - In Playwright 1.65.2, `page.clock.install()` keeps fake timers advancing in real time until
     `pauseAt()` is called. Updated Tests 6, 7, and 8 in `e2e/onboarding-footer.spec.ts` to keep
     `page.clock.install()` before `goto` and call `await page.clock.pauseAt(Date.now() + 1_000)`
     once the step has loaded, and fixed the Test 7 comment at `:287` and Round 4 note line 337.
2. **Eliminated 1–2 frame timeout spinner flash on `"Use this program"` (`R4-N2`, `c4591a59`):**
   - Changed `nextPending` in `apps/web/src/features/onboarding/OnboardingPage.tsx:258` from
     `isTransitionPending && pendingTrigger !== 'skip'` to
     `isTransitionPending && pendingTrigger === 'next'`.
   - Verified every path that starts a transition with `Next` or `"Use this program"` sets
     `pendingTrigger` to `'next'`: the sole `startStepTransition` call is in
     `transitionTo(target, trigger)` (`:403`), and its only two callers are `advance()` (`:465`,
     handling both `Next` and `"Use this program"` via `<form onSubmit>`, passing `'next'`) and
     `skip()` (`:500`, passing `'skip'`).
   - Frame trace (rAF, Goal -> `Next` -> 4 s timeout -> Program skeleton; and Program ->
     `"Use this program"` -> Summary):
     - `desktop-chromium`: `nextBusyFrames = 240`, `useProgramBusyFrames = 0` (`17` frames),
       `"Use this program"` advances to `/onboarding/summary`.
     - `iphone-webkit`: `nextBusyFrames = 242`, `useProgramBusyFrames = 0` (`11` frames),
       `"Use this program"` advances to `/onboarding/summary`.
3. **ON2 sheet (`sharp` pixel diff on `c4591a59`, `.shots/ON2-sheet/`, uncommitted):**
   - Retook all `16` `after` shots on `c4591a59` into `/tmp/on2-r5-diff` and compared pixel-by-pixel
     with `.shots/ON2-sheet/img/*-after-*.png` via `sharp`: `0 px` diff on all `16/16` files (`0`
     replaced). Updated `.shots/ON2-sheet/index.html` header/Row 5 commit SHA to `c4591a59` and
     re-rendered `sheet.png` (`32/32` images loaded, `0` broken). Other `.shots/` folders untouched.

### Scratch proofs (R4-F1, reverted after verification)
- **Test 6 scratch-delay (`+600 ms` real wall-clock delay before `runFor(3_900)`):**
  - `desktop-chromium` (load `21.68`): **1/1 PASSED** (`5.0 s`).
  - `iphone-webkit` (load `24.03`): **1/1 PASSED** (`5.5 s`).
  - `desktop-webkit` (load `25.07`): **1/1 PASSED** (`5.0 s`).
- **Test 7 scratch-mutation (`skip()` returns early when `isTransitionPending`):**
  - `desktop-chromium` (load `26.21`): **0/1 FAILED** (stayed on `/onboarding/goal` 10 s).
  - `iphone-webkit` (load `26.60`): **0/1 FAILED** (stayed on `/onboarding/goal` 10 s).
  - `desktop-webkit` (load `27.96`): **0/1 FAILED** (stayed on `/onboarding/goal` 10 s).

### Commands & proofs (Round 5)

Single-spec browser runs used `nice -n 10 dbus-run-session -- npx playwright test <spec>
--project=<p> --workers=1 --retries=0 --trace=off` (`E2E_PORT=4964`; runs above load 12 are report
only).

| Command | Load | Result |
|---|---:|---|
| `npx prettier --check` (2 changed files) | `7.07` | PASS (rc `0`) |
| `npm run typecheck` | `7.07` | PASS (rc `0`) |
| `LINT_BASE=ffac5161 npm run lint:changed` (`3` files) | `8.35` | PASS (rc `0`) |
| `npx vitest run apps/web/src/features/onboarding --maxWorkers=2` | `9.32` | PASS (`7/7`, `70/70`) |
| `npm run build` (fixture build, `"source": "fixtures"`) | `9.32` | PASS (rc `0`) |
| `npm run check:bundle` | `9.32` | PASS (`193.20 KB` gz, `6.80 KB` headroom) |
| `npm run perf:chunks` | `9.32` | PASS (`50` init / `274` lazy `877.71 KB` gz) |
| `e2e/onboarding-footer.spec.ts` (`desktop-chromium`) | `28.76` | PASS (`9/9`, `14.1 s`, report only) |
| `e2e/onboarding-footer.spec.ts` (`iphone-webkit`) | `26.09` | PASS (`9/9`, `23.9 s`, report only) |
| `e2e/onboarding-footer.spec.ts` (`desktop-webkit`) | `27.95` | PASS (`9/9`, `21.7 s`, report only) |
| `e2e/onboarding-flow.spec.ts` (`desktop-chromium`) | `26.79` | PASS (`15/15`, `41.1 s`, report only) |
| `e2e/onboarding-flow.spec.ts` (`iphone-webkit`) | `24.11` | PASS (`12` pass, `3` skip, `50.4 s`, report only) |
| `e2e/onboarding-flow.spec.ts` (`desktop-webkit`) | `28.68` | PASS (`12` pass, `3` skip, `47.0 s`, report only) |
| `heavy.sh` loop (`desktop-webkit` + `iphone-webkit`, `5x`) | `14.55` | PASS (`100/100`, `3.7 m`, end load `5.77`, report only) |

### Merge fit (Round 5, `git merge-tree --write-tree`)
- `refs/coord/batch18` (`587fd104`): CLEAN (rc `0`).
- `origin/Kav1n/test-as177` (`2ed8ae36`): CLEAN (rc `0`).
- `origin/Kav1n/segctrl-ro` (`a139e4fd`): CLEAN (rc `0`).
- `origin/Kav1n/sync-import-fail` (`df09b9cb`): CLEAN (rc `0`).
- `origin/Kav1n/fix-askai-shift` (`03e041b1`): CLEAN (rc `0`).
- `origin/Kav1n/fix-search-stale` (`92bbf9c8`): CLEAN (rc `0`).

### Repeat loop (Item 7, detached merge with `refs/coord/batch18`)
- Detached merge `0ce778cf` (`fc5ebb02` + `refs/coord/batch18` `587fd104`, rebuilt with `npm run build`),
  queued via `heavy.sh` (`ticket 249`, slot 2, `10:12:36–10:16:19 UTC`, log at `.shots/onb-r5/loop.log`,
  `test-results-onb5` deleted after):
  - `e2e/onboarding-flow.spec.ts:186` + `e2e/onboarding-footer.spec.ts` on `desktop-webkit` and
    `iphone-webkit` with `--repeat-each=5 --workers=1`: **100/100 passed** in `3.7 m` (`50/50`
    `iphone-webkit`, `50/50` `desktop-webkit`; host load `14.55` at start -> `5.77` at end, report
    only due to start load > 12).

### Follow-ups & open issues (Round 5)
- `R4-N3` (optional follow-up): reserving the spinner width on header `Skip` so its left edge does
  not grow 24 px leftward while pending (kept unchanged here so Row 5 matches Kavin's ON2 sheet).
- Direct reload / deep link / 4 s timeout skeleton on desktop still grows when the chunk arrives,
  with all footer buttons disabled during the skeleton.
