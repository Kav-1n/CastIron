# Q3-0 Review — Visual Capture Harness & Screenshot Set (`58b48a3`)

**Branch reviewed:** `Kav1n/q3-capture` (`58b48a3457af7053a32515e5bee1e3958db128de`, cut from batch 14 base `40e5c47f1b139652b4a91f089e91f27e4326ff76`)  
**Review branch:** `Kav1n/q3-capture-review`  
**Verdict:** **FAIL**  
**Counts:** `0 blocking, 1 major, 2 minor, 3 nit`

---

## Summary

The Q3-0 harness is well structured, strictly scoped (30 added files, 0 edits to existing files, root E2E suite unchanged at `1383 tests in 82 files`), passes `prettier`, `lint:changed`, `typecheck`, `build`, and our independent `@body` capture run (`60 passed, 6 skipped, 0 failed`), and keeps the console guard tight with no fixed sleeps.

However, visual inspection of the generated PNGs uncovered **1 major harness defect** in `e2e/visual/support/capture.ts:233-239` (`shoot()`): on `desktop-chromium`, calling `page.screenshot({ fullPage: true })` triggers Blink `resize` and `matchMedia('(min-width: 64rem)' | '(min-width: 75rem)')` `change` events mid-capture. That causes desktop Today's right rail (`useIsRail()` in `TodayPage.tsx:188,227-230,376-386`) to unmount and remount mid-screenshot, replacing `Progress` (and sometimes `Weight trend`) with unsettled `<LoadingSkeleton>` rectangles in **both** `.png` and `.first.png`. This corrupted multiple desktop Today captures in both our run and the author's `.shots/Q3/` and already misled Q3-0's own hand-off note (`docs/notes/Q3-0.md:121`) into reporting it as a possible app bug. Fixing `shoot()` before Q3-1..Q3-4 audit the set is a small, localized change and prevents false audit findings.

---

## Findings

### Major (1)

#### 1. Desktop Chromium `fullPage: true` screenshot triggers `matchMedia` remount of Today's right rail, capturing unsettled `<LoadingSkeleton>` boxes
- **Where:** `e2e/visual/support/capture.ts:233-239` (`shoot()`), interacting with `apps/web/src/features/today/TodayPage.tsx:188,227-230,376-386`, `apps/web/src/features/progress/TodayCardEntry.tsx:63-69`, and `apps/web/src/features/body/TodayWeightCard.tsx:69,101-105`; misattributed in `docs/notes/Q3-0.md:121`.
- **Evidence:**
  - In our `@body` run, three of the sampled desktop Today captures show an empty `336×345` `bg-surface-sunken` skeleton box in the right rail where `Progress` should render (in both full-page `.png` and `.first.png`):
    - `.shots/Q3/body/root__loaded-light__1440.png` and `.first.png`
    - `.shots/Q3/body/root__loaded-dark__1440.png` and `.first.png`
    - `.shots/Q3/shell/today__numbers-light-dark__1440.png` and `.first.png`
  - The same defect is present in the author's own `.shots/Q3/` (`ui-theme-review/.shots/Q3/`):
    - `body/root__loaded-light__1440.png` shows **both** `Weight trend`'s `224 px` skeleton (`Loading your weight trend`) **and** `Progress`'s `345 px` skeleton (`Loading progress`).
    - `shell/today__numbers-light-dark__1440.png` and `shell/today__workout-bar-dark__1440.png` show `Progress`'s `345 px` skeleton.
  - A Playwright trace of `@body states: Numbers-light` (`desktop-chromium`) proves the exact timeline:
    - `11572.198 ms`: `today-progress` is mounted and fully rendered; `settle()` passes all 3 quiet checks (`busyMarkers() === []`).
    - `12129.182 ms`: `page.screenshot({ fullPage: true })` starts.
    - `12562.765 ms` (mid-`fullPage: true`): both the desktop sidebar's `SyncBadge` (`useIsDesktop`) and `main aside` (`useIsRail`) remount; `main aside` now contains `<div role="status" aria-label="Loading progress" class="motion-safe:animate-pulse rounded-[var(--radius-md)] bg-surface-sunken h-[329px] w-full lg:h-[345px]">`.
    - `12565.771 ms`: `fullPage: true` finishes (having captured the skeleton).
    - `12567.106 ms`: `shoot()` immediately calls `page.screenshot({ fullPage: false })` for `.first.png` while the skeleton is still mounted, poisoning `.first.png` as well.
    - `12729.910 ms`: `today-progress` finishes remounting 167 ms later.
  - A minimal Chromium reproducer confirmed why: `page.screenshot({ fullPage: true })` (and raw CDP `Page.captureScreenshot({ captureBeyondViewport: true })`) fires `resize` plus `matchMedia('(min-width: 64rem)')` and `matchMedia('(min-width: 75rem)')` `change` events, whereas `page.screenshot({ fullPage: false })` and `page.setViewportSize({ width: 1440, height: fullHeight })` + `fullPage: false` fire **zero** `matchMedia` events (`[]`).
  - Because `TodayCardEntry` creates a fresh `lazy(load)` inside `useState(() => lazy(load))` (`TodayCardEntry.tsx:63`), any remount of `<aside>` re-suspends onto `<LoadingSkeleton label="Loading progress" />`, and `TodayWeightCard` restarts `useWeightTrend()` from `undefined` onto `<LoadingSkeleton label="Loading your weight trend" />`.
- **Concrete fix:**
  1. In `e2e/visual/support/capture.ts:233-239`, always capture `firstPath` (`fullPage: false`) **before** `fullPath` when `scrolls` is true, so `firstPath` is never poisoned by a full-page capture.
  2. For `fullPath` when `scrolls` is true on Chromium, avoid Blink's `captureBeyondViewport` `matchMedia` disruption:
     - Either temporarily resize the viewport (`await page.setViewportSize({ width: viewport.width, height: captureHeight })` — verified 0 `matchMedia` events — then take `fullPage: false`, restoring `viewport` in `finally`; note: keep `fullPage: true` or verify `dvh`/fixed-bottom placement for fixed-bar shots like `workout-bar-bottom`), **or**
     - After `page.screenshot({ fullPage: true })`, verify `busyMarkers()` is still empty (and if `fullPage: true` triggered a `matchMedia` remount, `settle()` again and retry, or guard Chromium's `matchMedia` change listener during `fullPage: true` capture).
  3. Re-capture affected desktop Today images (at minimum `@shell` and `@body`) and remove the misattributed "Desktop Today shows an empty box under Weight trend" bullet from `docs/notes/Q3-0.md:121` (recording an app-side follow-up instead: hoisting `lazy(load)` out of `Attempt` in `apps/web/src/features/progress/TodayCardEntry.tsx:63` so remounts do not re-suspend an already-loaded chunk).

---

### Minor (2)

#### 2. `settle()` has a blind spot for two-level lazy `fallback={null}` and shorter desktop right-rail height changes
- **Where:** `e2e/visual/support/capture.ts:89-137,160-173` (`busyMarkers()`, `settle()`, `heightStable()`), interacting with `apps/web/src/features/progress/lazyPages.tsx:26`.
- **Detail:**
  - `TodayCardEntry` wraps `lazyPages.TodayCard`, whose inner `lazyPage()` wrapper (`lazyPages.tsx:26`) renders `<Suspense fallback={null}>`. Between `lazyPages.js` resolving and `TodayCard.js` resolving, the Progress slot renders an empty `<div></div>` with zero `busyMarkers()` (confirmed in our live trace: `t=0` had `Loading progress`, `t=1..2` had `childHtml: ""` and no Progress busy marker, `t=3` mounted `<section>Progress</section>` + `Loading your progress`).
  - Meanwhile `heightStable()` (`capture.ts:168-171`) only checks `document.documentElement.scrollHeight`, which on desktop Today is dictated by the taller left column (`1113 px`), so a height change inside the shorter right `<aside>` rail (`~874 px`) cannot reset the quiet streak.
- **Concrete fix:** In `heightStable()` (`e2e/visual/support/capture.ts:160-173`), also track `document.querySelector('main aside')?.getBoundingClientRect().height ?? 0` (or the heights of direct children of `main` grid columns) alongside `documentElement.scrollHeight`. That catches rail-only async mounts without slowing other routes.

#### 3. Secondary states/sheets from `docs/design/screens/*.md` are missing without explanation in `docs/qa/Q3-capture.md`
- **Where:** `e2e/visual/{body,food,train}-states.visual.ts`, `docs/qa/Q3-capture.md`.
- **Detail:** Route coverage of `docs/design/ia.md` §2 is complete (100% of routes in both widths, both themes, loaded & empty) and all 20 deliverable-2 known items are captured, and `Q3.md:92` explicitly lets auditors add `e2e/visual/q3-<n>-extra.visual.ts`. However, several distinct states/sheets documented in `docs/design/screens/{body,food,train}.md` are omitted without a note explaining why:
  - **Body / Check-in (`screens/body.md`):** `MetricSheet` (Log weigh-in / measurement sheet), **WB-5 low-intake gentle check-in card** (standard and number-free variants), and check-in warm-up (`TG-2`) / already-checked-in states.
  - **Food (`screens/food.md`):** Micronutrients drawer/sheet, Completeness pill dialog, Copy-day dialog, Quick Add sheet opened from Today, and diary `Timeline` view.
  - **Train (`screens/train.md`):** **PG-8 multi-gym states** (2+ gyms switcher, Adapt-for-gym start sheet, equipment mismatch notice — `seeded` only seeds 1 gym) and **PG-5 deload prompt banner**.
  - **Cross-cutting:** Read-only (`v > known`) banner and Data invalid-import error state.
- **Concrete fix:** Either add high-value missing states (especially `MetricSheet`, WB-5 low-intake card, diary Timeline, and a 2-gym PG-8 state) to the area `*-states.visual.ts` files, or document them explicitly in `docs/qa/Q3-capture.md` under a "Not captured in Q3-0 (add in `q3-<n>-extra.visual.ts` if needed)" list so auditors know upfront what is not in the base set.

---

### Nit (3)

#### 4. `installClock` leaves the browser clock ticking, causing active-workout duration drift across projects
- **Where:** `e2e/visual/support/capture.ts:65` (`installClock(page, CLOCK_ISO)`).
- **Detail:** `page.clock.install({ time })` ticks at 1× real time rather than pausing, so live timers drift slightly between runs and projects (for example, the active workout timer reads `24:07` in `docs/design/screenshots/workout-logger-iphone.jpg`, `24:03` in `workout-logger-desktop.jpg`, and `24:09` in `shell/today__workout-bar-dark__1440.png`).
- **Concrete fix:** Either note in `docs/qa/Q3-capture.md` that ticking timers have a few seconds of run-time variance, or freeze the clock after `settle()` for active-workout captures if exact timestamp reproducibility is desired.

#### 5. `docs/qa/Q3-capture.md:272` lists `root`'s route as `/welcome` only
- **Where:** `docs/qa/Q3-capture.md:272`.
- **Detail:** The `body` route table lists `root` with route `/welcome`, whereas `/` redirects returning users (`loaded`) to `/today` and first-run users (`empty`) to `/welcome` (as recorded accurately in `.shots/Q3/body/.meta/root__loaded-light__1440.json` -> `"route": "/today"`).
- **Concrete fix:** Update row `root` in `docs/qa/Q3-capture.md:272` to `/welcome, /today` (matching both profiles).

#### 6. Six signed-out `/account/$flow` routes produce 24 duplicate captures of `/account`
- **Where:** `e2e/visual/shell.visual.ts:38-42`, `docs/qa/Q3-capture.md:214-224`.
- **Detail:** Because `seeded` and `empty` are both signed out, `account-delete`, `account-kit`, `account-passphrase`, `account-reset`, `account-sessions`, and `account-signout` all redirect to `/account`, generating 24 identical captures of signed-out `/account`.
- **Concrete fix:** Add a one-line note in `docs/qa/Q3-capture.md` explaining that those six slugs intentionally confirm the signed-out redirect guard (or fold five of them out of the contact sheet unless a signed-in fixture is added).

---

## Detailed Check Results

1. **Scope:** **PASS.** `git diff --name-status 40e5c47f1b139652b4a91f089e91f27e4326ff76 58b48a3457af7053a32515e5bee1e3958db128de` shows **30 added files, 0 modified/deleted files**:
   - 16 files under `e2e/visual/**` (all `*.visual.ts`, `playwright.visual.config.ts`, and `support/*.ts`; zero `*.spec.ts` or `*.test.ts`).
   - `docs/qa/Q3-capture.md` and `docs/notes/Q3-0.md`.
   - 12 JPEGs under `docs/design/screenshots/**`.
   - Zero edits to app code, `playwright.config.ts`, `package.json`, `package-lock.json`, `e2e/support/*`, or coordinator-owned docs.
   - `git ls-files .shots` is empty (`.shots/` is not tracked).

2. **Console guard:** **PASS.** Every capture file imports `test` from `../support/test` (or `../../support/test`). Audited all 5 `allowedConsoleErrors` entries under `e2e/visual/` — each is narrow, single-regex (matching the fixture tuple rule), justified, and scoped to its own failure-stub `describe` block:
   - `e2e/visual/shell-states.visual.ts:143` — `OFFLINE_ASSET_ERRORS` (offline block with SW blocked).
   - `e2e/visual/shell-states.visual.ts:193` — `chunkFailureErrors('NutritionCard', 'MoreHub')` (chunk failure block).
   - `e2e/visual/food-states.visual.ts:169` — `[/openfoodfacts\.org/]` (stubbed OFF 503/not-found scanner block).
   - `e2e/visual/train-states.visual.ts:345` — `chunkFailureErrors('MuscleMapCanvas')` (muscle-map error block).
   - `e2e/visual/body-states.visual.ts:63` — `chunkFailureErrors('ProfileFields', 'ProgramOnboardingStep')` (onboarding chunk failure block).
   - `bypassCSP: true` is set only on `iphone-webkit` (`e2e/visual/playwright.visual.config.ts:57`) because WebKit screenshot injects an inline `<style>` rejected by CSP and 200%-text captures need it; `desktop-chromium` keeps CSP enforced, and root E2E still guards WebKit CSP.

3. **Root E2E suite unchanged:** **PASS.** `npm run e2e -- --list` on both `40e5c47` and `58b48a3` lists `Total: 1383 tests in 82 files`; sorted line-by-line diff is `IDENTICAL`.

4. **Visual Playwright config (`e2e/visual/playwright.visual.config.ts`):** **PASS.** Imports root `playwright.config.ts`, reuses its `webServer` with explicit `cwd: repoRoot`, sets `testDir: here`, `outputDir: join(repoRoot, 'test-results', 'visual')`, `testMatch: '*.visual.ts'`, inherits `workers: 2`, defines the exact two projects (`iphone-webkit` on `devices['iPhone 15 Pro']`, `390×844`, `deviceScaleFactor: 2`; `desktop-chromium` on `devices['Desktop Chrome']`, `1440×900`), and pins `reducedMotion: 'reduce'`, `timezoneId: 'UTC'`, `locale: 'en-US'`, `serviceWorkers: 'block'`.

5. **Determinism:** **PARTIAL (see Findings 1, 2, 4).** Uses Q1's `installClock(page, '2026-12-06T18:30:00.000Z')` with UTC/`en-US` and `reducedMotion: 'reduce'`, sets theme both via `emulateMedia({ colorScheme })` and `localStorage.setItem('castiron.theme', theme)`, waits via `settle()` (ready selector + `busyMarkers()` + images/fonts + 3 consecutive quiet/height-stable checks + `settleAnimations()`), and contains **zero** `waitForTimeout`/`setTimeout`/`setInterval`/`sleep` calls (only a comment in `capture.ts:113`). However, Chromium `fullPage: true` breaks determinism on desktop Today right-rail cards (Finding 1), `heightStable()` does not watch the desktop right rail (Finding 2), and ticking `installClock` allows minor live-timer drift (Finding 4).

6. **Coverage:** **PARTIAL (see Findings 3, 5, 6).** Every route in `docs/design/ia.md` §2 is captured in both sizes, both themes, loaded and empty; all 20 deliverable-2 known items are covered; key overlays/sheets, offline, chunk-error, loading (including K61/K66/K62), long content, workout bar, Numbers-light (9 screens), 320×568, and 200% text are captured; all 5 flows run with tap counts and timing. Secondary screen-spec states/sheets listed in Finding 3 are not captured or explained.

7. **README set (`docs/design/screenshots/`):** **PASS.** Contains exactly 12 JPEGs (`59,778 B` to `118,621 B`, all well under 200 KB):
   - `today-iphone.jpg` (104 KB), `food-diary-iphone.jpg` (89 KB), `workout-logger-iphone.jpg` (113 KB), `strength-iphone.jpg` (73 KB), `body-iphone.jpg` (69 KB), `food-search-iphone.jpg` (85 KB), `today-desktop.jpg` (107 KB), `food-diary-desktop.jpg` (94 KB), `workout-logger-desktop.jpg` (119 KB), `progress-desktop.jpg` (94 KB), `routine-editor-desktop.jpg` (113 KB), `check-in-desktop.jpg` (60 KB).
   - Visually inspected **all 12 JPEGs**: every image is crisp, properly themed, settled (including `today-desktop.jpg`, where both `Weight trend` and `Progress` rendered cleanly), and matches its alt text in `docs/qa/Q3-capture.md:330-343`.
   - Verified `e2e/visual/readme.visual.ts:67` skips writing unless `process.env.Q3_README === '1'`.

8. **Run, static checks, and 20-image sample:** **FAIL (Finding 1).**
   - `prettier`, `lint:changed`, `typecheck`, `build`, and `@body` capture run all exited 0 with 0 failures (`60 passed, 6 skipped`, generating `136` captures / `200` PNG files across `body: 124, food: 2, shell: 4, train: 6`, zero truncated images).
   - **Visually inspected 21 generated PNGs from our `@body` run** (plus 5 cross-check PNGs from the author's `.shots/Q3/` and all 12 README JPEGs):
     1. `body/body__loaded-light__390.png` — settled, crisp 30-day uPlot weight trend chart, 82.9 kg trend, recent weigh-ins.
     2. `body/body__loaded-dark__390.png` — settled, crisp dark-theme parity with light.
     3. `body/body__loaded-light__1440.png` — settled, full desktop chart + measurements + weigh-in table.
     4. `body/body__loaded-dark__1440.png` — settled, clean dark desktop layout.
     5. `body/body__empty-light__390.png` — settled empty state with "Log weigh-in" CTA.
     6. `body/body__empty-dark__1440.png` — settled empty desktop state.
     7. `body/body__small-dark__320.png` — settled 320 px narrow layout, no horizontal clipping.
     8. `body/body__text200-dark__320.png` — settled 200% text at 320 px (reproduces Q3-4 known "Measurements" title wrap).
     9. `body/body__text200-dark__390.png` — settled 200% text at 390 px.
     10. `body/check-in__loaded-dark__1440.png` — settled weekly check-in with weight trend, intake, expenditure, proposed targets, Accept/Keep current.
     11. `body/check-in__numbers-light-dark__390.png` — settled Numbers-light check-in with softened figures.
     12. `body/targets__loaded-light__1440.png` — settled Targets page (maintenance, adaptive mode, macros, water, check-in day).
     13. `body/targets__numbers-light-dark__1440.png` — settled Numbers-light Targets.
     14. `body/onboarding-profile__error-chunk-dark__390.png` — settled route error screen with "Try again" CTA (Q3-4 known item).
     15. `body/onboarding-program__error-chunk-dark__1440.png` — settled desktop route error screen with "Try again" CTA.
     16. `body/welcome__empty-dark__390.png` — settled first-run Welcome screen.
     17. `body/root__loaded-dark__390.png` — settled mobile Today (`/today`), including fully rendered `Weight trend` and `Progress` cards.
     18. `shell/today__numbers-light-dark__390.png` — settled mobile Numbers-light Today (`Weight trend` hidden, `Progress` rendered).
     19. **`body/root__loaded-light__1440.png` (and `.first.png`) — DEFECT (Finding 1):** right rail `Progress` card is an unsettled `336×345` `bg-surface-sunken` skeleton box.
     20. **`body/root__loaded-dark__1440.png` (and `.first.png`) — DEFECT (Finding 1):** right rail `Progress` card is an unsettled `336×345` `bg-surface-sunken` skeleton box.
     21. **`shell/today__numbers-light-dark__1440.png` (and `.first.png`) — DEFECT (Finding 1):** right rail `Progress` card is an unsettled `336×345` `bg-surface-sunken` skeleton box.

---

## Commands Run & Exact Results

| Command | Result |
|---|---|
| `git diff --name-status 40e5c47f1b139652b4a91f089e91f27e4326ff76 58b48a3457af7053a32515e5bee1e3958db128de` | 30 lines, all `A` (16 `e2e/visual/**`, `docs/qa/Q3-capture.md`, `docs/notes/Q3-0.md`, 12 `docs/design/screenshots/*.jpg`); 0 `M`/`D` |
| `git ls-files .shots` | Empty (exit 0) |
| `npm run e2e -- --list` on `40e5c47` vs `58b48a3` + sorted `diff` | Both: `Total: 1383 tests in 82 files`; sorted diff: `IDENTICAL` |
| `grep -rnE "waitForTimeout\|setTimeout\|setInterval\|sleep" e2e/visual/` | 1 comment match (`e2e/visual/support/capture.ts:113`), 0 code matches |
| `npx prettier --check e2e/visual docs/qa/Q3-capture.md docs/notes/Q3-0.md` | `All matched files use Prettier code style!` (exit 0) |
| `LINT_BASE=40e5c47f1b139652b4a91f089e91f27e4326ff76 npm run lint:changed` | 16 files checked, 0 errors, 0 warnings (exit 0) |
| `npm run typecheck` | Passed, 0 errors (exit 0) |
| `npm run build` | Passed (exit 0) |
| `/home/kav1nraavii/orca/shared/heavy.sh timeout 3600 npx playwright test -c e2e/visual/playwright.visual.config.ts --grep @body` | `60 passed, 6 skipped, 0 failed (3.2m)` — `.shots/Q3/manifest.json`: `136` captures, `200` PNG files |
| `timeout 120 npx playwright test -c e2e/visual/playwright.visual.config.ts --project=desktop-chromium -g "numbers-light" --trace on` | `1 passed (34.2s)`; trace confirmed `Loading progress` remount at `12562.765 ms` during `fullPage: true` screenshot (`12129.182..12565.771 ms`) |
| Minimal Chromium `matchMedia` reproducer (`fullPage: false` vs `fullPage: true` vs `setViewportSize`) | `fullPage: false`: `[]`; `fullPage: true`: fired `change` on `(min-width: 64rem)` and `(min-width: 75rem)`; `setViewportSize({ width: 1440, height: 1200 })` + `fullPage: false`: `[]` |

---

## Q3-0F fix

Every finding from the review above (1 major, 2 minor, 3 nit) is fixed on `Kav1n/q3-capture-review` on top of `f78ee3e`.

### Finding-by-finding changes and proof

1. **Major 1 (`shoot()` Chromium `matchMedia` remount):**
   - **Change:** `e2e/visual/support/capture.ts:243-267` now captures `.first.png` (`fullPage: false`) **before** any full-page capture when `scrolls` is true. On Chromium, full-page capture temporarily grows viewport height via `page.setViewportSize({ width: viewport.width, height: captureHeight })` + `fullPage: false` and restores `viewport` in `finally` (avoiding Blink `captureBeyondViewport`). `iphone-webkit` stays on `fullPage: true` (confirmed 0 `matchMedia` change events in WebKit). Added `Correction (Q3-0F)` bullet under `docs/notes/Q3-0.md:121-122` (original text preserved). Updated the full-page fixed-chrome caveat in `docs/qa/Q3-capture.md:158-165`.
   - **Fixed bottom chrome check:**
     - `iphone-webkit` (`today__workout-bar-dark__390.png`, `.first.png`, `today__workout-bar-bottom-dark__390.png`): tab bar and floating workout bar land in the exact same positions as before, with `Weight trend` and `Progress` loaded.
     - `desktop-chromium`: `.first.png` (`today__workout-bar-dark__1440.first.png`) and `screenOnly` (`today__workout-bar-bottom-dark__1440.png`) place the floating workout bar at the exact 900 px viewport bottom-right (identical to before, with `Progress` now loaded behind it). On the full-page `.png` (`today__workout-bar-dark__1440.png`), growing viewport height extends the sticky `h-dvh` sidebar cleanly to the bottom of the full page and moves the floating workout bar to the bottom-right of the full page (below `Progress` rather than floating across its middle).
   - **Break-and-revert tally (`e2e/visual/harness.visual.ts:1-109`):**
     - **Old `shoot()` (`fullPage: true`):** **FAILED** (`5926 ms`) — `matchMediaChanges=3` (`(min-width: 42rem)`, `(min-width: 64rem)`, `(min-width: 75rem)`), `resizeEvents=1 (widthChanging=0)`.
     - **New `shoot()` (`.first.png` first, Chromium `setViewportSize` + `fullPage: false`):** **PASSED** (`6673 ms`) — `matchMediaChanges=0`, `resizeEvents=2 (widthChanging=0)` (height-only grow `900 -> fullHeight` and restore `fullHeight -> 900`), `asideConnected=true`, `loadingMounts=0`, `clockDriftMs=0`.

2. **Minor 2 (`heightStable()` desktop right-rail blind spot):**
   - **Change:** `e2e/visual/support/capture.ts:165-183` now checks both `document.documentElement.scrollHeight` and `Math.round(document.querySelector('main aside')?.getBoundingClientRect().height ?? 0)` across two animation frames. Documented in `docs/qa/Q3-capture.md:75-78`.
   - **Proof:** Exercised across every `@shell` (55 passed) and `@body` (27 passed) desktop capture with 0 timeouts or unsettled right-rail frames.

3. **Minor 3 (omitted screen-spec states & audit extra captures):**
   - **Change:** Added "States not captured in Q3-0 (and audit extra captures)" in `docs/qa/Q3-capture.md:136-156`, listing the omitted secondary states (`MetricSheet`, WB-5 low-intake card, TG-2 warm-up / already-checked-in, Food Completeness / Copy-day / Today Quick Add sheet, PG-8 multi-gym states, PG-5 deload banner, read-only `v > known` banner, Data invalid-import error) and naming every state added by `e2e/visual/q3-1-extra.visual.ts` (`Kav1n/q3-1-audit`, `c21c65c`) and `e2e/visual/q3-2-extra.visual.ts` (`Kav1n/q3-2-audit`, `b6e168d`), inspected via `git show` without merging. Also added `harness.visual.ts` / `@harness` to `docs/qa/Q3-capture.md:99-102,114-116`.

4. **Nit 4 (`installClock` ticking timer drift):**
   - **Change:** `e2e/visual/support/capture.ts:65-70` calls `await page.clock.setFixedTime(new Date(CLOCK_ISO))` immediately after `installClock(page, CLOCK_ISO)`, freezing `Date.now()` / `new Date()` while keeping `requestAnimationFrame`, `setTimeout`, `performance.now()`, and `page.clock.runFor` working. Documented in `docs/qa/Q3-capture.md:64-67`.
   - **Proof:** `harness.visual.ts` verified `clockDriftMs=0`; visual inspection confirmed the active workout timer renders identically as `24:00` on both `desktop-chromium` (`today__workout-bar-dark__1440.png`, `.first.png`, `today__workout-bar-bottom-dark__1440.png`) and `iphone-webkit` (`today__workout-bar-dark__390.png`, `.first.png`, `today__workout-bar-bottom-dark__390.png`).

5. **Nit 5 (`root` route column):**
   - **Change:** `docs/qa/Q3-capture.md:302` updated `root` route from `/welcome` to `/welcome, /today`.

6. **Nit 6 (six signed-out `/account/$flow` slugs):**
   - **Change:** `docs/qa/Q3-capture.md:196-200` added a clear note explaining that `account-delete`, `account-kit`, `account-passphrase`, `account-reset`, `account-sessions`, and `account-signout` all redirect to `/account` in the signed-out profiles to confirm the redirect guard, and that `Q3-1-12` tracks a signed-in capture.

### Re-capture runs and visual verification

| Run | Command | Counts | PNG files | Load average (`before` → `after`) |
|---|---|---|---|---|
| 1 (`@shell`, desktop) | `heavy.sh timeout 3600 npx playwright test -c e2e/visual/playwright.visual.config.ts --grep @shell --project=desktop-chromium --workers=1 --trace=off` | `55 passed, 9 skipped, 0 failed (10.9m)` | `162` | `22.08 26.18 28.62` → `53.48 51.73 44.31` |
| 2 (`@body`, desktop) | `heavy.sh timeout 3600 npx playwright test -c e2e/visual/playwright.visual.config.ts --grep @body --project=desktop-chromium --workers=1 --trace=off` | `27 passed, 6 skipped, 0 failed (5.3m)` | `80` added (`242` total) | `54.30 51.99 44.52` → `44.22 47.19 45.41` |
| 3 (workout-bar, iPhone) | `nice -n 10 timeout 300 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/shell-states.visual.ts --grep "today with the workout bar" --project=iphone-webkit --workers=1 --trace=off` | `1 passed, 0 skipped, 0 failed (1.5m)` | `6` added (`248` total) | `45.87 47.14 45.47` → `55.31 50.43 46.83` |
| Harness check (new) | `nice -n 10 timeout 180 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/harness.visual.ts --project=desktop-chromium --workers=1 --reporter=json` | `1 passed, 0 skipped, 0 failed (6.7s)` | `0` (temp cleaned in `finally`) | `23.07 27.63 29.27` |
| Harness check (old, break-and-revert) | Same command with old `shoot()` | `0 passed, 0 skipped, 1 failed (5.9s)` | `0` (temp cleaned in `finally`) | `28.11 28.87 29.71` |

**Desktop Today visual check (all confirmed loaded in both `.png` and `.first.png`):**
- `shell/today__loaded-light__1440.png` and `.first.png` — `Weight trend` and `Progress` fully rendered.
- `shell/today__loaded-dark__1440.png` and `.first.png` — `Weight trend` and `Progress` fully rendered.
- `shell/today__workout-bar-dark__1440.png` and `.first.png` — `Weight trend` and `Progress` fully rendered; workout timer pinned at `24:00`.
- `shell/today__workout-bar-bottom-dark__1440.png` — `Weight trend` and `Progress` fully rendered; workout bar at bottom-right (`24:00`).
- `shell/today__numbers-light-dark__1440.png` and `.first.png` — `Weight trend` hidden (Numbers-light), `Progress` fully rendered.
- `body/root__loaded-light__1440.png` and `.first.png` — `Weight trend` and `Progress` fully rendered.
- `body/root__loaded-dark__1440.png` and `.first.png` — `Weight trend` and `Progress` fully rendered.

### Static checks (after all edits)

- `npm run e2e -- --list` → `Total: 1383 tests in 82 files` (unchanged)
- `npx prettier --check e2e/visual/support/capture.ts e2e/visual/harness.visual.ts docs/qa/Q3-capture.md docs/notes/Q3-0.md docs/notes/Q3-0-review.md` → `All matched files use Prettier code style!`
- `LINT_BASE=f78ee3e npm run lint:changed` → `linting 2 changed file(s) (since f78ee3e)`, 0 errors, 0 warnings
- `npm run typecheck` → passed, 0 errors
- `test-results/` deleted; `.shots/Q3/` kept (gitignored, 248 PNGs).
