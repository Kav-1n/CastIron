# B16-TRAIN K94 Check

- **Checked branch:** `origin/Kav1n/b16-train` at `97e9edc` (diff `34c3239..97e9edc`: 3 commits, 4 files)
- **Check branch:** `Kav1n/b16-train-k94-check` (check note only; zero app or test edits)
- **Checker:** Antigravity (`gemini-4-neon`)
- **Date:** 2026-12-09
- **Verdict:** **PASS**
- **Counts:** 0 blocking, 0 major, 0 minor, 0 nits

## Findings

- None (`0 blocking, 0 major, 0 minor, 0 nits`).
- **Known batch-15b non-finding:** `e2e/journeys/training-session.spec.ts:325` fails on `iphone-webkit` looking for
  `'Dec 1, 2026'` in the Progress `Sessions` row (renders `'Dec 1'`). This is the pre-existing batch-15b issue tracked
  under `B15B-FIX C`; every earlier step in that journey (Today start, readiness, rest timer, 1-tap set, clock timer,
  reload, finish summary PR/Strength Score, Edit times) and test 2 (`rest timer bar passes axe`) passed.

## Scope checked (`34c3239..97e9edc`)

- `42bb1e7` — `fix(training)`: keypad label gets its own row below a `16rem` pad so the pad fits `320x568` at 200% text
  (K94).
  - `apps/web/src/features/training/logger/WorkoutNumberPad.tsx`: adds `@container` to the keypad sheet and switches the
    header to a two-row layout below `16rem` (`@max-[16rem]:contents` + `@max-[16rem]:col-span-2`) so the
    `"Set 1 · Weight: 75 kg"` label spans full width on row 1 while `kg`/`lb` and `Close` sit right-aligned on row 2.
    Above `16rem` (including `390x844 @ 100%`), the single-row layout is unchanged.
  - `apps/web/src/features/training/logger/stickyFit.ts`: wraps the comment block so line 4 is `<= 120` chars.
- `5ebba9a` — `test(e2e): K94 keypad fits the screen with its label clear of the header controls at 200% text`
  - `e2e/training-logger.spec.ts`: adds 2 K94 regression tests (`320x568 @ 200%` and `375x667 @ 200%`).
- `97e9edc` — `docs(notes): B16-TRAIN K94 follow-up and review nit n1`
  - `docs/notes/B16-TRAIN.md`: documents the K94 follow-up and fixes the worker attribution nit at line 3.

## Verification details

### 1. Independent 10-case `iphone-webkit` keypad geometry probe

- Ran a temporary Playwright probe on `iphone-webkit` across 5 viewport/text-scale combinations in both `light` and
  `dark` themes (10 cases total; probe script deleted immediately after).
- Every case reported `problems: []` (sheet inside viewport, zero label truncation, zero overlap between label and
  `Weight unit`/`Close` controls, every key `>= 44 px`, `Next` and `Done & ✓` unclipped). Light and dark geometry were
  identical at every size:

| Case (light/dark) | Sheet (top..bot, h) | Bar `h` | Label rect (lines) | Unit `x` | Min `h` | Digit | Action keys |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `320x568 @ 200%` | `75..568` (`493`) | `104` | `24,96 272x42` (1) | `63.9` | `44` | `56` | `101.6x124` |
| `375x667 @ 200%` | `174..667` (`493`) | `104` | `24,195 327x42` (1) | `118.9` | `44` | `56` | `123.6x124` |
| `390x844 @ 200%` | `351..844` (`493`) | `104` | `24,372 342x42` (1) | `133.9` | `44` | `56` | `129.6x124` |
| `320x568 @ 100%` | `195..568` (`373`) | `60` | `12,206 94x42` (2) | `114` | `44` | `52` | `69.5x110` |
| `390x844 @ 100%` | `481..844` (`363`) | `50` | `12,497.5 164x21` (1) | `184` | `44` | `52` | `87x110` |

- Measurements match `docs/notes/B16-TRAIN.md` (`493 px` at `200%`, `373 px` at `320x568 @ 100%`, unchanged `363 px` at
  `390x844 @ 100%`).

### 2. Break-and-revert proof of K94 regression tests

- Reverted `WorkoutNumberPad.tsx` to `34c3239`, rebuilt, and ran `e2e/training-logger.spec.ts -g "K94"` on
  `iphone-webkit`: **2 failed / 0 passed** (`rc=1`):
  - `320x568 @ 200%`: sheet `0.0,-109.0 320.0x677.0` outside `320x568`; label `24.0,-88.0 100.0x252.0` outside viewport,
    truncated, and overlapping `Weight unit 63.9,29.0 120.1x54.0`.
  - `375x667 @ 200%`: label truncated and `24.0,95.0 100.0x168.0` overlapping `Weight unit 118.9,170.0 120.1x54.0`.
- Restored `WorkoutNumberPad.tsx` to `HEAD` (`97e9edc`), verified clean `git diff HEAD`, rebuilt, and re-ran `-g "K94"`
  on `iphone-webkit`: **2 passed / 0 failed** (`rc=0`, `41.6s`).

### 3. Author screenshots & review nits

- **Author screenshots (`../ui-refresh-b/.shots/B16-TRAIN-K94/`):** Inspected `index.html` and all before/after PNGs
  (`pad-320x568-200-light`, `pad-320x568-200-dark`, `pad-375x667-200-light`, `pad-390x844-100-light`). Visuals match
  `docs/notes/B16-TRAIN.md` (including the open-time focus-ring note on `390x844 @ 100%`).
- **Nit 1 (`docs/notes/B16-TRAIN.md:3`):** Verified fixed — reads `Worker: claude-opus-5-5 (Antigravity).`
- **Nit 2 (`apps/web/src/features/training/logger/stickyFit.ts:4`):** Verified fixed — line 4 is `118` chars
  (lines 4-8 are `118, 115, 115, 117, 110`, all `<= 120`).

## Commands run

- `df -h /` — `16G` free (`61G` total, `46G` used, `75%`).
- `nice -n 10 npm run build` (at `97e9edc`, load `59.36 -> 59.57`) — **PASS**.
- `nice -n 10 npx playwright test e2e/_k94-probe.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off`
  (load `63.23 -> 63.05`) — **10 passed / 0 failed** (`problems: []` on all 10 cases).
- Break check: `git checkout 34c3239 -- apps/web/src/features/training/logger/WorkoutNumberPad.tsx`,
  `nice -n 10 npm run build`, `e2e/training-logger.spec.ts -g "K94"` on `iphone-webkit` (load `64.38`) —
  **2 failed / 0 passed** (`rc=1`, expected failure).
- Revert check: `git checkout HEAD -- apps/web/src/features/training/logger/WorkoutNumberPad.tsx`,
  `nice -n 10 npm run build`, `e2e/training-logger.spec.ts -g "K94"` on `iphone-webkit` (load `66.24`) —
  **2 passed / 0 failed** (`41.6s`, `rc=0`).
- All Playwright runs below used `E2E_PORT=4966`, `nice -n 10`, `--workers=1 --retries=0 --trace=off --reporter=list`:
  - `e2e/training-logger.spec.ts` (`iphone-webkit`, `timeout 1500`, load `75.81 -> 49.40`) — **21 passed, 3 skipped, 0
    failed** (`4.7m`, `rc=0`).
  - `e2e/training-logger.spec.ts` (`desktop-chromium`, `timeout 1500`, load `49.40 -> 29.07`) — **17 passed, 7 skipped,
    0 failed** (`2.1m`, `rc=0`).
  - `e2e/logger-stepper-overlap.spec.ts` (`iphone-webkit`, `timeout 900`, load `26.91 -> 30.15`) — **7 passed, 0
    failed** (`44.5s`, `rc=0`).
  - `e2e/journeys/training-session.spec.ts` (`iphone-webkit`, `timeout 900`, load `30.15 -> 28.09`) — **1 passed, 1
    failed** (`56.8s`, `rc=1`; only the known batch-15b `:325` date-format issue).
