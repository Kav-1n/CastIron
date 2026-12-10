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
    and short steps like `Units` and `Goal`).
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
- None.
