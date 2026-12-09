# NAV-B Fix-Round Re-check

- **Checked branch:** `origin/Kav1n/nav-b-back` at `398ca1b` (merge `e1131f7` of `cef9d34` + 3 fix commits, 19 files)
- **Check branch:** `Kav1n/nav-b-recheck` (check note only; zero app or test edits)
- **Checker:** Antigravity (`gemini-4-neon`)
- **Date:** 2026-12-09
- **Verdict:** **PASS WITH NITS** (ready for Batch 16)
- **Counts:** 0 blocking, 0 major, 0 minor, 1 nit

## Findings

1. **[nit] `e2e/shell.spec.ts:1179-1228` (`Q3-1-7`)** — Tightening `FLOATING_GAP_PX` in `apps/web/src/app/Shell.tsx:273`
   from an effective `24 px` to `8 px` reduced `Q3-1-7`'s accidental cushion on Today (`390x844 @ 100%`) from `24 px`
   (`contentBottom 694` vs `floatingTop 718`) to `8 px` (`709.8` Chromium / `710.3` WebKit vs `718`). Because `Q3-1-7`
   waits only for `Open Progress` and runs two fixed `scrollTo + settle(2 rAF)` passes, any lazy card above it that
   finishes > 2 rAFs later under heavy CI load and grows Today by `> 8 px` (like the author's `12.0 px` load-39 failure:
   `722.2 > 718`) can flake `Q3-1-7`.
   - **Judgment:** Do **not** raise `FLOATING_GAP_PX` back to `24` (that re-adds `16 px` of dead space above the bar on
     every phone screen, pushing `CustomExerciseEditor` back to `52 px` / `80 px` at `200%`, and still flaked once in
     NAV-B round 1 at load 50 on a `> 24 px` late card growth).
   - **Suggested fix:** In a small follow-up on `e2e/shell.spec.ts:1179-1188`, wait for Today's lazy cards/skeletons to
     settle or re-scroll inside `expect.poll` so `Q3-1-7` measures at actual full scroll.

## Scope check (`b03065d..398ca1b`)

- `git log --first-parent --oneline b03065d..HEAD`: `e1131f7` (Merge `Kav1n/nav-c-backlinks` `cef9d34`), `f93716b`
  (`fix(nav)`), `3e863b1` (`test(e2e)`), `398ca1b` (`docs(notes)`).
- `git diff --stat e1131f7 HEAD`: 19 files (`+1164 / -249`), all allowed by the fix brief.
- `e2e/a11y/reflow.spec.ts`: only the K56 test (`:391`) changed (`test.fixme` -> `test`, strengthened with `/progress`
  current-tab check, 90% width headroom, 8 px gap, and `/body` `"Measurements"` single-line check); no other test lost
  any step or assertion.

## Item-by-item verification

- **M-1 (restore cancel + break-and-revert):**
  - Replayed the review's row-48 delete repro on both `desktop-chromium` and `iphone-webkit` across all four inputs
    (`wheel`, `touchstart`, `keydown`, `focus` on search): every case stayed at `scrollY = 0` after 3.4 s and kept
    focus on `INPUT[type="search"]`.
  - Break (`git checkout b03065d -- apps/web/src/app/navStack.ts`): `navStack.test.ts` failed `4/19` (m-1 reload, m-2
    `javascript:alert(1)`, 2 `runRestore` tests), and `e2e/nav-back.spec.ts -g "NAV-B M-1"` on `desktop-chromium` failed
    `2/2` (`M-1` search field `inactive`; `m-1` `scrollY = 0`).
  - Revert (`git checkout HEAD -- apps/web/src/app/navStack.ts`, empty `git diff`, clean rebuild): `navStack.test.ts`
    passed `19/19`, and `-g "NAV-B M-1"` passed `2/2` (`13.2s`).
- **m-1, m-2, m-3:**
  - `m-1`: `/train/history` scrolled to `1200 px` keeps `scrollY` (`1198..1202`) across `page.reload()` on both
    `desktop-chromium` and `iphone-webkit` (`nav-back.spec.ts`).
  - `m-2`: `navStack.test.ts:237-281` explicitly rejects `javascript:alert(1)`, `https://evil.example/`,
    `//evil.example`, `/\evil.example`, `Number.NaN` `scrollY`, bad focus marks (`kind: 'script'`, non-string `id`,
    float/negative `index`, non-object `focus`), empty `key`, and keyless current entries (`19/19` pass).
  - `m-3`: moving back between two workouts with the docked keypad open closes the pad and clears `inert` on the tab bar
    (`nav-back.spec.ts` on `iphone-webkit`).
- **Q4-BUG-1:**
  - `/train/workout/<missing id>` renders one `h1` (`Workout not found`) and `"Back to Train"` link on phone and desktop
    (`nav-back.spec.ts`). `EmptyState` defaults `headingLevel = 2`, and only `WorkoutLoggerPage.tsx:582` passes `1`.
  - NAV-D `axe.spec.ts` probe (`origin/Kav1n/nav-d-fix2-check`, missing-workout `test.fixme` -> `test`, `-g "missing
    workout"`): **1 passed** on `desktop-chromium` (`3.4s`) and **1 passed** on `iphone-webkit` (`3.4s`); probe deleted.
- **K56 (`320x568` tab bar):**
  - Independent probe on both engines (`100%` and `200%` text, `/progress` and `/body`): 5 tabs on 1 row, targets
    `64x56` (`100%`) / `64x80.5` (`200%`) all `>= 44 px`, `padL = 4 px`, zero clipping/ellipsis.
  - Bold `"Progress"` width in `56 px` content box: `45 px` (`80.4%`, min gap `28.0 px`) on Chromium; `47 px` (`83.9%`,
    min gap `26.9 px`) on WebKit — both well inside the 90% limit; `100%` horizontal layout matches.
  - `e2e/a11y/reflow.spec.ts:391` is a plain `test` and passes on both `desktop-chromium` and `iphone-webkit`.
- **K84 (`iphone-webkit` floating workout bar):**
  - Active workout on `/train/exercises/new`: `[K84]` passes at `390x844` and `320x568 @ 200%` right after bar draw and
    at full scroll (`main`-to-bar gap `FLOATING_GAP_PX = 8 px <= 24 px`; button-to-bar includes editor's own `pb-7`:
    `36 px` at `390`, `64.4 px` at `320 @ 200%`).
  - Without active workout: inline `padding-bottom` is empty, `--floating-room` is `0px`, computed `paddingBottom` is
    `88 px` (`56 + 32 px`) — unchanged on both engines.
- **F3, n-1, n-3:**
  - `F3`: Today -> `Ctrl+K` `"New custom food"` shows `"Today"` (`data-back-source="stack"`) and returns to `/today`
    (`FoodEditor` drops draft via `onLeave`); cold load shows `"Custom foods"` (`fallback`) and returns to
    `/food/library/foods`. Links stay in-app (`isAppPath` + `safeReturnTo`).
  - `n-1`: Past-workout header at `390x844 @ 100%` is `133.5 px` tall on one row (`top = 18 px` for back, `kg`, Share),
    visible text `"Share"`, `aria-label="Share summary card"`; `320x568 @ 200%` has zero horizontal overflow;
    `1440x900` shows `"Share summary card"`. `compactLabel` defaults `false` (`FinishSummarySheet` unchanged).
  - `n-3`: `docs/notes/NAV-B.md:181-198` iPhone steps accurately name `"‹ Train"`/`"‹ History"`, use a new Safari tab
    for deep links, and check bottom-edge/VoiceOver inertness.
- **n-2 (bundle & `dist/`):**
  - `npm run check:bundle`: **PASS**, `191.42 KB / 200 KB` gzip (`8.58 KB` headroom).
  - Verified in `apps/web/dist/`: `navRestore-DF53mcuY.js` (`1.31 kB` raw / `0.71 kB` gzip) is lazy-imported and absent
    from `index.html`; `safeBackHref` is only in lazy `WorkoutLoggerPage-Bwun457h.js`; `routeDocumentTitle` is gone
    (`ROUTE_TITLES` appears once in `navStack-BPaIeJUK.js`).
- **Pictures (`p2b-review/.shots/NAV-B-fix/`):**
  - Inspected `index.html` and before/after PNGs (tab bar 320 @ 100%/200% light/dark, past-workout header 390 &
    320/200%, editor with bar 390 & 320, library back link 390 & 1440, missing workout). All match `docs/notes/NAV-B.md`,
    including the disclosed `100%` before capture for `editor-bar-320-200.png`.

## Commands run

- `df -h /` — `16G` free (`61G` total, `46G` used, `75%`).
- `nice -n 10 npm run build` (`398ca1b`, load `5.77`) — **PASS**.
- `npm run check:bundle` (load `5.77`) — **PASS** (`191.42 / 200 KB` gzip, `8.58 KB` headroom).
- `npm run typecheck` (load `5.77`) — **PASS** (`exit 0`).
- `LINT_BASE=8a02a8b npm run lint:changed` (load `5.77`) — **PASS** (`exit 0`).
- `npx prettier --check <19 changed files>` — **PASS**.
- `npx vitest run --maxWorkers=2` on `navStack`, `routeTitles`, `Shell`, `PageHeader`, `backHref`,
  `ShareSummaryButton` (load `5.77 -> 15.66`) — **6 files, 49 passed** (`18.93s`).
- Q4-BUG-1 axe probe (`-g "missing workout"`, `nice -n 10 --workers=1 --retries=0 --trace=off`):
  - `desktop-chromium` (load `12.07 -> 11.43`) — **1 passed** (`3.4s`).
  - `iphone-webkit` (load `11.43 -> 9.82`) — **1 passed** (`3.4s`).
- Throwaway probes (deleted after run):
  - Multi-check probe on `iphone-webkit` (load `4.45 -> 7.59`) — **4 passed** (`1.0m`; M-1 4-input, K56, K84/Q3-1-7,
    n-1); K56/K84/n-1 on `desktop-chromium` (load `6.22 -> 4.45`) — **3 passed** (`M-1` retried with desktop
    `Edit workout` flow: load `4.53 -> 4.54`, **1 passed**, `25.0s`, all 4 inputs verified).
- M-1 break-and-revert (`apps/web/src/app/navStack.ts`, load `4.87 -> 4.88`):
  - Broken (`b03065d`): Vitest **4 failed / 15 passed**; E2E `-g "NAV-B M-1"` **2 failed / 0 passed**.
  - Reverted (`HEAD`, empty diff, rebuilt): Vitest **19 passed**; E2E `-g "NAV-B M-1"` **2 passed** (`13.2s`).
- Targeted E2E suites (`E2E_PORT=4966`, `nice -n 10`, `--workers=1 --retries=0 --trace=off --reporter=list`):
  - `e2e/nav-back.spec.ts` (`desktop-chromium`, load `3.69 -> 3.82`) — **14 passed, 4 skipped** (`1.6m`).
  - `e2e/nav-back.spec.ts` (`iphone-webkit`, load `3.82 -> 12.82`) — **17 passed, 1 skipped** (`2.2m`).
  - `e2e/a11y/reflow.spec.ts` (`desktop-chromium`, load `12.82 -> 12.46`) — **6 passed, 2 skipped** (`28.7s`).
  - `e2e/a11y/reflow.spec.ts` (`iphone-webkit`, load `12.46 -> 16.03`) — **6 passed, 2 skipped** (`46.2s`).
  - `e2e/nav-backlinks.spec.ts` (`desktop-chromium`, load `15.86 -> 15.45`) — **5 passed** (`21.2s`).
  - `e2e/shell.spec.ts` (`desktop-chromium`, load `15.45 -> 17.89`) — **26 passed** (`50.8s`).
  - `e2e/settings-general.spec.ts` (`desktop-chromium`, load `17.89 -> 17.24`) — **7 passed** (`22.7s`).
  - `e2e/training-logger.spec.ts` (`iphone-webkit`, load `17.24 -> 15.50`) — **13 passed, 3 skipped** (`1.5m`).
  - `e2e/nutrition-library.spec.ts` (`iphone-webkit`, load `15.50 -> 14.52`) — **7 passed, 5 skipped** (`38.0s`).
