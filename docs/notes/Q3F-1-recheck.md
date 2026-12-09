# Q3F-1 re-check — fix round (`7dd43dd`)

- **Verdict:** **FAIL**
- **Counts:** **0 blocking, 2 major, 1 minor, 1 nit**
- **Reviewed branch & commit:** `Kav1n/q3f-1-shell` at `7dd43dd3076718b005358cfda49774005de21b9d` (4 commits on `4824833`: `18826e7`, `ab99c48`, `eec3b59`, `7dd43dd`), author's fix-round note in `docs/notes/Q3F-1.md`.
- **Reviewer:** Gemini (re-checking Claude Opus's fix round), on branch `Kav1n/q3f-1-recheck`, 2026-12-09.

## Summary

Every standalone code fix in this round is clean and verified: M-1 (`DiagnosticsPage.tsx` reflow at 320 px / 200% text), M-2 (`[Q3-1-7]` E2E proof), m-2 (app code: single `quietChunk` + `componentDidCatch`), m-3 (`SettingsHost.tsx` `PageHeader`), n-1 (`PageHeader` 25%/22% hysteresis), n-2 (`clearOfH1`), and n-3 (`BANNER_LINK` border/hover with ≥ 3.56:1 WCAG 1.4.11 contrast) all pass standalone checks and break-and-revert.

However, the throwaway merge with Batch 15 peers (`origin/Kav1n/q3f-3c-progress` and `origin/Kav1n/r1-fix`, both merging with zero git conflicts) revealed **two major test failures that will immediately break Batch 15 CI**:

1. **M-1 (`e2e/page-header.spec.ts:380, 415`):** Q3F-3c changes `/progress`'s `SectionNav` (`apps/web/src/features/progress/chrome.tsx:125`) to a single horizontally scrolling row, shrinking the `/progress` 390×844 / 200% header from 338 px down to **169.8 px (20.1%)** — so it stays pinned (`data-pinned="true"`) and `PageHeader pin guard (Q3-1-1)` fails on both `desktop-chromium` and `iphone-webkit`.
2. **M-2 (`apps/web/src/features/progress/TodayCardEntry.retry.test.tsx:46-64`):** R1's `quietChunk` (`f72cfe0:apps/web/src/lib/quietLazy.ts:108-111`) automatically retries once while `navigator.onLine === true`, so `chunk.failures = 1` auto-recovers and renders `today-progress` instead of showing Retry.

Both fixes are small test-only edits (2–5 lines each).

---

## State & scope check (Step 1)

- Clean working tree; `HEAD` (`7dd43dd3076718b005358cfda49774005de21b9d`) equals `origin/Kav1n/q3f-1-shell`.
- `git diff --name-status 4824833...7dd43dd` lists **13 files**:
  - 11 files already in `c21c65c...4824833`: `apps/web/src/app/SettingsHost.tsx`, `apps/web/src/features/account/AccountPage.tsx`, `apps/web/src/features/progress/TodayCardEntry.tsx`, `apps/web/src/features/progress/lazyPages.tsx`, `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx`, `apps/web/src/ui/PageHeader.pin.test.tsx`, `apps/web/src/ui/PageHeader.tsx`, `docs/notes/Q3F-1.md`, `e2e/about-diagnostics.spec.ts`, `e2e/page-header.spec.ts`, `e2e/shell.spec.ts`.
  - 2 files outside `c21c65c...4824833`: `apps/web/src/features/progress/TodayCardEntry.retry.test.tsx` (new unit test for m-2) and `e2e/visual/q3-1-extra.visual.ts` (capture script).
- `npx playwright test --list`: **1413 tests in 82 files**, with **0 matches** for `q3-1-extra.visual.ts` (excluded by `playwright.config.ts`). The +6 test delta vs `4824833`'s 1407 tests comes solely from the 2 new E2E tests in `eec3b59` (`diagnostics body reflow` in `about-diagnostics.spec.ts` and splitting `[Q3-1-7]` out of `[Q3-1-9]` in `shell.spec.ts`, × 3 Playwright projects).

---

## Findings

### Major

#### M-1 — `e2e/page-header.spec.ts` `/progress @ 390x844/200%` pin-guard case fails when merged with Q3F-3c
- **Where:** `e2e/page-header.spec.ts:380, 415` (interacting with `origin/Kav1n/q3f-3c-progress:apps/web/src/features/progress/chrome.tsx:125`)
- **Severity:** Major
- **Why it matters:** On the throwaway merge of `7dd43dd` + `origin/Kav1n/q3f-3c-progress` + `origin/Kav1n/r1-fix`, `e2e/page-header.spec.ts` `PageHeader pin guard (Q3-1-1)` **failed on both `desktop-chromium` and `iphone-webkit`** at `/progress @ 390x844/200%`: `Expected data-pinned="false", Received "true"`. Q3F-3c (`78a4e2d`) changed `SectionNav` in `chrome.tsx:125` from `flex-wrap` to a single horizontally scrolling row (`overflow-x-auto`), reducing the `/progress` header height at 390×844 / 200% text to **169.8 px (20.1% of 844 px)** — well under the 25% (`211 px`) pin cap, so `PageHeader` rightly keeps it pinned.
- **Suggested fix:** Remove `/progress @ 390x844/200%` from `PIN_CASES` (or replace it with a Q3F-1-owned unpinning case such as `/settings @ 667x375/200%`, which Q3F-1 already captures in `q3-1-extra.visual.ts`, alongside `/today @ 390x844/200%` and `/today @ 320x568/200%`).

#### M-2 — `TodayCardEntry.retry.test.tsx` fails when merged with R1 (`origin/Kav1n/r1-fix`)
- **Where:** `apps/web/src/features/progress/TodayCardEntry.retry.test.tsx:46-64`
- **Severity:** Major
- **Why it matters:** On the throwaway merge with `origin/Kav1n/r1-fix`, `TodayCardEntry.retry.test.tsx` **failed** (`Unable to find an accessible element with the role "button" and name /try again|retry/i`; rendered `<div data-testid="today-progress">Progress card</div>`). R1's `quietChunk` (`f72cfe0:apps/web/src/lib/quietLazy.ts:108-111`) automatically retries a failed chunk once when `navigator.onLine === true`. Because jsdom defaults `navigator.onLine` to `true` and the test sets `chunk.failures = 1`, R1's auto-retry after the first grace period succeeds and mounts the card, bypassing the Retry UI. (The app code in `lazyPages.tsx` + `TodayCardEntry.tsx` itself works correctly with R1 — only the test assumption breaks.)
- **Suggested fix:** Stub `navigator.onLine` to `false` before triggering the failure (`const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);` — matching the test's own comment `offline after a deploy` on line 6), assert `vi.getTimerCount() === 0` and `"Try again"` after one `CHUNK_FAILURE_GRACE_MS`, then restore `onlineSpy` before clicking Retry. That passes both on `c21c65c` and merged with R1, while still failing on `4824833`'s double `quietChunk`.

### Minor

#### m-1 (carried from round 1 `m-4`, accepted post-Batch-15 follow-up) — `signOutIntent` marked on opening `/account/signout` instead of on submit
- **Where:** `apps/web/src/features/account/flows/AccountFlowPage.tsx:67-75`
- **Severity:** Minor
- **Why it matters:** Stale-mark edge cases remain if a 401 occurs while `/account/signout` is open or after a hard navigation away from `/account/signout`. Acceptable to defer after Batch 15 (see 2h) because the fix lives in `ManageFlows.tsx` (owned by Q3F-1s) and the worst-case impact is info-tone vs warning-tone signed-out copy with a working `"Sign in"` CTA.
- **Suggested fix:** Move `markSignOutIntent()` into `SignOutFlow` (`ManageFlows.tsx:663`) on successful `keep` sign-out after Batch 15, or drop the marker once Q3F-1s stores the sign-out reason in the sync engine.

### Nits

#### n-1 — `@lg:grid-cols-3` on `DiagnosticsPage.tsx` Live row counts is unreachable on desktop
- **Where:** `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx:690`
- **Severity:** Nit
- **Why it matters:** Because `DiagnosticsPage` caps its container at `max-w-[1040px]` and puts `Storage & Catalog` in a `lg:grid-cols-2` card grid, the `@container` inside `Storage & Catalog` measures `314 px` at `1024 px` and `446 px` at `1440 px` — always below `@lg` (`32rem = 512 px`). Thus Live row counts renders 2 columns on desktop instead of `4824833`'s 3 columns (only reaching 3 columns on single-column tablet widths ~590–1023 px). Visually 2 columns is actually an improvement on desktop (long table names fit without wrapping), so `@lg:grid-cols-3` is simply unused on desktop.
- **Suggested fix:** Optional cleanup: either drop `@lg:grid-cols-3` (keeping 2 columns on wider containers) or change it to `@md:grid-cols-3` (`28rem = 448 px`, still 2 cols at 1024 and 3 cols if the container is widened).

---

## Soundness answers (2a–2i)

### 2a. M-1 (`DiagnosticsPage.tsx:591-768`, container queries)
- **At 320 px / 200% text:** All four grids (`App & Service Worker`, `Storage & Catalog`, `Live row counts`, `Sync & Clock`) sit inside `@container` wrappers (`206 px` interior width << `@2xs` `18rem = 576 px` at 200% text) and collapse cleanly to **1 column**, with zero horizontal scroll, zero text overflow, and zero overlaps (verified by `about-diagnostics.spec.ts`, break-and-revert, and `.shots/Q3F-1-recheck/shell/q3f-1-fix-diagnostics__text200-{dark,light}__320.png`).
- **Columns at 390 / 1024 / 1440 px (100% text) vs `4824833`:** Measured directly in Chromium on `7dd43dd`:
  - `390/100%` (container `332 px` ≥ `288 px`): `App & SW` **2**, `Storage & Catalog` **2**, `Live row counts` **2**, `Sync & Clock` **2** — identical to `4824833`.
  - `1024/100%` (top cards `314 px`, Sync `686 px`): `App & SW` **2**, `Storage & Catalog` **2**, `Sync & Clock` **4** (identical to `4824833`), while `Live row counts` is **2** instead of `4824833`'s 3 (`314 px < @lg 512 px`).
  - `1440/100%` (top cards `446 px`, Sync `950 px`): `App & SW` **2**, `Storage & Catalog` **2**, `Sync & Clock` **4** (identical to `4824833`), while `Live row counts` is **2** instead of `4824833`'s 3 (`446 px < @lg 512 px`, **n-1**).
- **Hashes & HLC clock with `[overflow-wrap:anywhere]`:** Both sit inside full `1fr` grid tracks / block containers (`206 px` wide at 320/200%, `222 px+` at desktop), so they wrap cleanly at line width (e.g. `1796558400000- / 0805-0171` across two lines in `.shots/Q3F-1-recheck/shell/q3f-1-fix-diagnostics__text200-dark__320.png`), never one character per line.
- **`git diff -w 4824833...7dd43dd -- apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx`:** Confirmed — all remaining diff lines beyond adding `@container`, `@2xs`/`@lg`/`@xl`, `min-w-0`, `[overflow-wrap:anywhere]`, `shrink-0`, and dropping `truncate` are purely Prettier re-indentation.

### 2b. M-2 (new `[Q3-1-7]` test in `e2e/shell.spec.ts:1014-1095`)
- **Waits for the lazy Today card?** Yes: lines `1029-1030` target `Open Progress` (Today) and `Diagnostics` (More), and line `1066` awaits `await expect(route.last).toBeVisible({ timeout: 15_000 })` before scrolling.
- **Can it pass falsely if a later control renders after its check?** No for the current Today/More layouts: `Progress` (`order: 50`) is the last Today card and `Diagnostics` is static and last on `/more`; the test scrolls twice with `settle(page)` between passes, asserts `namedBottom >= m.lastControlBottom - 0.5` (catching any control lower than the awaited link), AND asserts both `m.lastControlBottom <= m.floatingTop` and `m.contentBottom <= m.floatingTop` (catching non-control card edges like Today @ 200%). Confirmed in Step 3 break-and-revert: removing `+var(--floating-room,0px)` produces **7 soft failures**.

### 2c. m-1 (throwaway merge with `origin/Kav1n/q3f-3c-progress` and `origin/Kav1n/r1-fix`)
- Both `git merge --no-ff --no-commit origin/Kav1n/q3f-3c-progress` and `git merge --no-ff --no-commit origin/Kav1n/r1-fix` merged without git conflicts, and `npm run build` succeeded.
- **Q3F-3c `chrome.tsx`:** Contrary to `docs/notes/Q3F-1.md:287`, Q3F-3c DOES edit `apps/web/src/features/progress/chrome.tsx:95-135`, changing `SectionNav`'s `<ul>` from `flex-wrap` to single-row `overflow-x-auto`.
- **Measured `/progress` header heights at 390×844 on the merged build:**
  - `100%` text: **105.4 px** (`offsetHeight: 105`, **12.4%** of 844 px, `data-pinned="true"`, `position: sticky`) on both Chromium and WebKit.
  - `200%` text: **169.8 px** (`offsetHeight: 170`, **20.1%** of 844 px, `data-pinned="true"`, `position: sticky`) on both Chromium and WebKit.
- **`e2e/page-header.spec.ts` on merged build:** **FAILED** on both `desktop-chromium` (load `55.92 64.23 61.55`) and `iphone-webkit` (load `50.64 61.00 60.61`) — both K60 (`Food diary 150%`, pre-existing) AND `PageHeader pin guard (Q3-1-1)` (`/progress @ 390x844/200%: data-pinned` expected `"false"`, received `"true"`) failed (**M-1**).
- **`vitest run --maxWorkers=2 src/features/progress/TodayCardEntry` on merged build:** `TodayCardEntry.remount.test.tsx` **1/1 pass**; `TodayCardEntry.retry.test.tsx` **1/1 FAIL** (`Unable to find ... button /try again|retry/i`; R1 auto-retry rendered `today-progress`, **M-2**).
- Cleaned up completely afterwards (`git merge --abort`, `git switch Kav1n/q3f-1-recheck`, `git branch -D tmp/q3f1-merge`, `npm run build`; throwaway branch never pushed).

### 2d. m-2 (`lazyPages.tsx:53`, `TodayCardEntry.tsx:11, 56-62`, `TodayCardEntry.retry.test.tsx`)
- `lazyPages.tsx:53` now exports `export const loadTodayCard = () => import('./TodayCard');` unwrapped, leaving a single `quietChunk` in `TodayCardEntry.tsx:11`, and `stale = true` moved to `componentDidCatch()` (`TodayCardEntry.tsx:60-62`).
- Standalone on `7dd43dd`: one grace period (`CHUNK_FAILURE_GRACE_MS`), `vi.getTimerCount() === 0`, `"Try again"` shows, and clicking Retry loads the card (`chunk.loads === 2`).
- With R1 (`origin/Kav1n/r1-fix`): the app code has **no double retry** (R1 performs its single online retry and succeeds on the 2nd load); however, `TodayCardEntry.retry.test.tsx` fails under R1 because it leaves `navigator.onLine === true` (**M-2**).

### 2e. m-3 (`SettingsHost.tsx:117, 130`)
- Both the empty-sections header and the phone `/settings` index header now render `<PageHeader sticky title="Settings" />` under `usePinGuard`.
- Title weight/leading changes from `font-semibold tracking-tight` to `PageHeader`'s `font-bold leading-tight tracking-[var(--tracking-tight)]`, matching `/today`, `/more`, `/account`, `/diagnostics`, and `/settings/$section` (confirmed in `.shots/Q3F-1-recheck/shell/{q3f-1-fix-settings__text200-dark__390,settings__text200-light__390}.png`).

### 2f. n-1 (`PageHeader.tsx:58-82`)
- `PIN_MAX_VIEWPORT_SHARE = 0.25`, `PIN_REPIN_VIEWPORT_SHARE = 0.22`.
- **Toolbar resize flip-flop:** An unpinned header above 25% (e.g. 180 px on 700 px = 25.7%) stays unpinned through a typical 80–100 px Safari toolbar collapse (`180/790 = 22.8% > 22%`) and only re-pins once it fits `<= 22%` (e.g. `820 px`, `21.95%`).
- **Header between 22% and 25% on first load:** `useState(true)` initializes `was = true`, so the first `useLayoutEffect` evaluates `height <= vh * 0.25` and keeps it **pinned** on first load.

### 2g. n-2 and n-3
- **n-2 (`e2e/page-header.spec.ts:96, 175-178, 315-317`):** `clearOfH1` checks `statusRect.left >= statusH1Rect.right - 0.5 || statusRect.top >= statusH1Rect.bottom - 0.5` with a soft assertion whenever `status` is present. Solid.
- **n-3 (`AccountPage.tsx:75-76`):** `BANNER_LINK` adds `border border-line-control hover:bg-surface-interactive-hover motion-safe:transition-colors`. Computed exact WCAG 1.4.11 contrast ratios from `apps/web/src/ui/tokens.css`:
  - Light (`--border-control: #747f8e`): **3.56:1** vs `danger-soft` (`#fdecec`), **3.69:1** vs `warning-soft` (`#fef3de`), **3.56:1** vs `surface-interactive` (`#edf0f5`).
  - Dark (`--border-control: #7a8698`): **4.18:1** vs `danger-soft` (`#3a1c1b`), **4.03:1** vs `warning-soft` (`#332510`), **4.06:1** vs `surface-interactive` (`#212733`).
  - High-contrast light/dark: **8.34:1–9.56:1**. All exceed WCAG 1.4.11's 3:1 requirement.

### 2h. m-4 (`signOutIntent` deferred to `ManageFlows.tsx` after Batch 15)
- **May it wait until after release?** Yes. Every stale-mark path is narrow (background 401 while `/account/signout` is open, hard URL navigation away from `/account/signout` followed by 401 before visiting `/account`, or cross-tab sign-in followed by 401), causes zero data loss or broken flow, and still presents `"You're signed out"` with a working primary `"Sign in"` button. Avoiding an out-of-scope edit to `ManageFlows.tsx` (owned by Q3F-1s) is reasonable.

### 2i. Author's three observations (confirmed on both `7dd43dd` and `4824833`, pre-existing / out-of-scope for this round)
1. **`/diagnostics` h1 `"Diagnosti / cs"` at 320 px / 200% text (`PageHeader.tsx:133`):** Confirmed identical on `4824833` (`.shots/Q3F-1/shell/diagnostics__text200-dark__320.first.png`) and `7dd43dd` (`.shots/Q3F-1-fix/shell/q3f-1-fix-diagnostics__text200-dark__320.first.png`). Rated **Nit** (expected `[overflow-wrap:anywhere]` fallback for an 11-letter word at 40 px bold beside a 44 px back icon inside 320 px; unclipped, needs a design decision if `hyphens: auto` or smaller phone `h1` is desired).
2. **Floating workout bar title cut to one letter (`"U"`) at 200% text on Today/More (`ActiveWorkoutBar.tsx:284-313`):** Confirmed identical on `4824833` and `7dd43dd` (`ActiveWorkoutBar.tsx` is untouched by Q3F-1; visible in `.shots/Q3F-1-fix/shell/q3f-1-fix-{today,more}-end__text200-dark__390.png`). Rated **Minor** (pre-existing outside Q3F-1; the `truncate` label loses the workout name and elapsed timer beside `"Resume"` at 200% text — wrapping the bar or tightening button padding at 200% would fix it).
3. **`"Open Progress"` tight against its button border at 200% text (`TodayCard.tsx:112`, `LINK_BUTTON_CLASS`):** Confirmed identical on `4824833` and `7dd43dd` (`TodayCard.tsx` is untouched by Q3F-1; visible in `.shots/Q3F-1-fix/shell/q3f-1-fix-today-end__text200-dark__390.png`). Rated **Nit** (pre-existing outside Q3F-1; adding `py-1.5` to `LINK_BUTTON_CLASS` gives wrapped 2-line labels breathing room).

---

## Break-and-revert tallies (Step 3)

Each fix was reverted individually, rebuilt (where E2E), tested, then restored and verified passing, leaving `HEAD` at `7dd43dd` with empty `git diff`.

| Item | Reverted change | Test run | Load avg before | Broken result | Restored result |
|---|---|---|---|---|---|
| **M-1** | `4824833`'s `DiagnosticsPage.tsx` | `e2e/about-diagnostics.spec.ts --project=iphone-webkit --grep "diagnostics body reflow"` | `63.61 62.49 61.23` (broken) / `58.69 61.38 60.90` (restored) | **1 fail** (`pageOverflow: 25`, 4 cells past edge, 26 overlaps, 19 cut table names) | **1/1 pass** (11.7s) |
| **M-2** | Removed `+var(--floating-room,0px)` from `Shell.tsx:591` | `e2e/shell.spec.ts --project=desktop-chromium --grep "Q3-1-7"` | `55.99 59.75 60.36` (broken) / `56.02 59.42 60.23` (restored) | **1 fail (7 soft errors)** (Today@100% 726.86 / 755.86 vs 718; More@100% 738.5 / 755.5 vs 718; Today@200% content 755.98 vs 702; More@200% 722.80 / 755.80 vs 702) | **1/1 pass** (7.5s) |
| **m-2** | `4824833`'s `lazyPages.tsx` + `TodayCardEntry.tsx` | Vitest `src/features/progress/TodayCardEntry.retry.test.tsx` | — | **1 fail** (`no second grace period pending: expected 1 to be +0`) | **1/1 pass** (744ms) |

---

## Pictures checked (Step 6)

- **Author's 12 PNGs in `.shots/Q3F-1-fix/shell/`** compared against `.shots/Q3F-1/` and `.shots/Q3F-1-review/`:
  - `q3f-1-fix-diagnostics__text200-{dark,light}__320{.first,}.png` (4 PNGs): dramatic improvement over `.shots/Q3F-1/shell/diagnostics__text200-dark__320.png` — single column, zero overlap, zero horizontal overflow, whole readable table names (`diaryEntries`, `customFoods`, etc.), clean 2-line HLC clock.
  - `q3f-1-fix-settings{,-scrolled}__text200{,-landscape}-dark__{390,667}.png` (4 PNGs): bold `PageHeader` title matches other pages; stays pinned at 390×844 / 200%, scrolls completely away at 667×375 / 200%.
  - `q3f-1-fix-{today,more}-end__{loaded,text200}-dark__390.png` (4 PNGs): `"Open Progress"` and `"Diagnostics"` clear the floating workout bar at both 100% and 200% text (and confirm the pre-existing `"U"` bar truncation and `"Open Progress"` border tightness from 2i).
- **New re-check captures in `.shots/Q3F-1-recheck/shell/`** (`iphone-webkit`):
  - `q3f-1-fix-diagnostics__text200-{dark,light}__320{.first,}.png` (Q3-0 harness): match author's captures cleanly in both dark and light (`Build hash 7dd43dd`).
  - `q3f-1-fix-settings{,-scrolled}__text200{,-landscape}-dark__{390,667}.png` (Q3-0 harness) + `settings__text200-light__390.png` (`iphone-webkit` light capture): crisp bold `Settings` header and legible list rows in both themes.

---

## Commands run and results (Steps 4–6)

All commands run with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4969` on `Kav1n/q3f-1-recheck` (`7dd43dd3076718b005358cfda49774005de21b9d`).

| Command | Load avg before (1m 5m 15m) | Result |
|---|---|---|
| `df -h / /home` | — | **16G free** (75% used) |
| `npx playwright test --list` | — | **1413 tests in 82 files** (`q3-1-extra.visual.ts`: 0 matches) |
| `npm run build` | — | **PASS** (`✓ built in 4.78s`, precache 327 entries) |
| `git diff --name-only 4824833...7dd43dd \| grep -v '^docs/' \| xargs npx prettier --check` | — | **PASS** (12 code files clean) |
| Lines > 120 chars in changed code files (`4824833...7dd43dd` added/modified) | — | **10 lines** — all Tailwind `className` strings (6) or Playwright test/assertion template strings (4); zero long logic lines |
| `npm run typecheck` | — | **PASS** (all workspaces + root + e2e clean) |
| `LINT_BASE=4824833637cc3f961755384feab6570cde0dda94 npm run lint:changed` | — | **PASS** (12 changed files clean) |
| `(cd apps/web && npx vitest run --maxWorkers=2 src/app src/features/account src/features/progress src/features/settings src/ui/PageHeader)` | — | **PASS** (**45 files, 338/338 tests**) |
| `npm run check:bundle` | — | **PASS** (`186.53 KB` gzip, 552.89 KB raw, 13.47 KB headroom) |
| `timeout 300 nice -n 10 npx playwright test e2e/about-diagnostics.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `52.64 55.50 58.43` | **PASS** (**5/5**, 52.8s) |
| `timeout 420 nice -n 10 npx playwright test e2e/about-diagnostics.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `57.01 56.51 58.58` | **PASS** (**5/5**, 1.7m) |
| `timeout 600 nice -n 10 npx playwright test e2e/shell.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `55.27 54.79 57.61` | **PASS** (**25/25**, 2.3m) |
| `timeout 660 nice -n 10 npx playwright test e2e/shell.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `54.01 53.70 56.72` | **PASS** (**25/25**, 5.5m) |
| `timeout 300 nice -n 10 npx playwright test e2e/page-header.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `55.15 54.61 56.29` | **1 pass, 1 pre-existing fail** (pin guard pass; K60 fails **only** on known date-dependent `Food diary (150%)`, 47.0s) |
| `timeout 300 nice -n 10 npx playwright test e2e/page-header.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `52.25 54.03 55.99` | **1 pass, 1 pre-existing fail** (pin guard pass; K60 fails **only** on known date-dependent `Food diary (150%)`, 1.0m) |
| `timeout 300 nice -n 10 npx playwright test e2e/settings-general.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `49.38 53.14 55.55` | **PASS** (**4/4**, 27.5s) |
| `timeout 600 nice -n 10 npx playwright test e2e/account-flows.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `35.60 49.09 54.07` | **PASS** (**7/7**, 1.2m) |
| `timeout 300 nice -n 10 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/q3-1-extra.visual.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "diagnostics 320 text200\|settings 390"` | `37.65 46.47 52.65` | **PASS** (**3/3**, 38.2s; saved into `.shots/Q3F-1-recheck/shell/`) |
