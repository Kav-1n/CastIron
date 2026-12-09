# NAV-A Part 2 review (`Kav1n/nav-a-headers`, `debb698`)

- **Verdict:** **PASS WITH NITS**
- **Counts:** `0 blocking, 0 major, 1 minor, 3 nit`
- **Reviewed commit:** `debb698d110d376027b7501742d9814b49419380` on `origin/Kav1n/nav-a-headers` (base `582e214292e6586f9e927fa4d635e3cc668b6c2a`, 11 files changed, `+716/-64`).
- **Scope:** P1 (Food phone header actions), P8 (More phone title row: sync badge link + Settings gear), Q4-BUG-3 (defensive Escape focus return in `SyncBadge`), plus allowed locator updates.

---

## Findings

| # | Severity | Location | Finding & Suggested Fix |
|---|---|---|---|
| 1 | **Minor** | `docs/notes/NAV-A.md:190` | **iPhone checklist step 6 claims `/settings` has a back link to More.** On `debb698`, `SettingsHost.tsx` renders `<h1>Settings</h1>` with zero back links inside `<main>` (verified live on `iphone-webkit`: `main.getByRole('link', { name: /more\|back/i })` returned `[]`); returning to More uses the `More` bottom tab. A back link on `/settings` is NAV-1 **P2** (`docs/qa/NAV-1.md:459`), not NAV-A (whereas `/account` does have `"Back to More"`). **Why it matters:** Kavin following the checklist in Safari will look for a back link that does not exist yet on this branch and may assume P8 or Settings regressed. **Suggested fix:** Update line 190 to *"Tap the **gear**: Settings opens (return via the More tab; `/settings` gets its own back link in P2)."* |
| 2 | **Nit** | `docs/notes/NAV-A.md:178-181` | **Stale line numbers for `origin/Kav1n/q4-perf-a11y` (`dd2237e`).** The note cites `e2e/a11y/keyboard.spec.ts:433` and `:438`; on `dd2237e` they are `:551` (`test.fixme`) and `:556` (`syncBtn`). Also neither `axe.spec.ts:427` nor `keyboard.spec.ts:556` runs on `/more` (both run on `/today`). **Why it matters:** Minor friction during the post-batch-15b merge step. **Suggested fix:** Update to `:551` and `:556` and note that no Q4 locator needs changing for P8. |
| 3 | **Nit** | `apps/web/src/ui/SyncBadge.tsx:180`, `apps/web/src/app/MoreHub.tsx:211` | **Two added JSX `className` lines exceed 120 chars** (306 chars in `SyncBadge.tsx:180`, 149 chars in `MoreHub.tsx:211`; plus 8 prose/table lines in `docs/notes/NAV-A.md:12,44,45,47,48,50,120,121`). Prettier passes on all 11 files, so this is readability-only. **Suggested fix:** Optionally split long Tailwind class strings across array literals joined with `' '` if desired. |
| 4 | **Nit** | `docs/notes/NAV-A.md:193` | **Checklist wording at Larger Text.** Step 8 states *"the controls stay on the title row"*; at `320×568` with 200% text on `/food`, the three icon-only controls cleanly wrap onto a second line below `Food` inside `<header>` (zero overflow/overlap, 44+ px targets), whereas at `390×844` + 200% text they remain on one line. **Suggested fix:** Reword to *"stay cleanly inside the header (wrapping below the title at 320 px)"*. |

---

## Detailed answers (items 2a–2f and 6)

### 2a. P1 — Food phone header actions (`DiaryPage.tsx`)
- **Tap counts verified via `e2e/visual/nav.visual.ts -g from-food` on `iphone-webkit` (`390×844`, 0 scroll):**
  - `food-scan-from-food`: **1 tap** (`Scan (diary header)`) — matches note (`1`) and NAV-1 P1 target (`1`).
  - `food-recent-from-food`: **2 taps** (`+ Add (diary header)` → `+ on the first recent food`) — matches note (`2`) and P1 target (`2`).
  - `food-quick-add-from-food`: **2 taps** + 1 typing (`Quick add (diary)` → type `350` → `Add`) — matches note (`2`) and P1 target (`2`).
  - `food-search-from-food`: **2 taps** + 1 typing (`+ Add (diary header)` → type `chicken breast` → `+ on the first result`) — matches note (`2`) and P1 target (`2`).
  - `food-ask-ai-from-food`: **2 taps** (`Quick add (diary header)` → `Ask AI`) — matches note (`2`) and P1 target (`2`).
  - `set-active-from-food`: **2 taps** — unchanged.
  - Desktop (`desktop-chromium`) tap counts are completely unchanged (`3, 3, 3, 2, 2, 2` respectively).
- **Per-meal `+`:** Confirmed present and still opens Add Food on the `Search` tab (`e2e/nav-headers.spec.ts:82`, `e2e/nutrition-diary.spec.ts`).
- **Layout, targets, focus ring, accessible names (`iphone-webkit` measurements):**
  - `390×844` 100%: `headerOverflow = 0`, `h1Clipped = false`; `Scan` (`85.4×44`), `Quick add` (`118.5×44`), `Add food` (`80.2×44`, visible text `"Add"` — accessible name starts with visible word per WCAG 2.5.3). All `inView: true`, `overlapsTitle: false`.
  - `390×844` 200%: `headerOverflow = 0`, `h1Clipped = false`; all 3 icon-only at `78×44`, `inView: true`, `overlapsTitle: false`.
  - `320×568` 100%: `headerOverflow = 0`, `h1Clipped = false`; `Scan` (`46×44`), `Quick add` (`46×44`), `Add food` (`80.2×44`, visible `"Add"`), all `inView: true`, `overlapsTitle: false`.
  - `320×568` 200%: `headerOverflow = 0`, `h1Clipped = false`; all 3 icon-only at `90×50`, wrapped cleanly below `Food`, `inView: true`, `overlapsTitle: false`.
  - Visible focus outlines verified in WebKit on all 3 controls (`2px–3px solid rgb(96, 70, 184)`).
- **Desktop (`1024×768` and `1440×900`):** Verified `Log food` group count `0`, phone `Scan` hidden, right-rail Add Food pane visible — identical to `582e214`.

### 2b. Removed Q3F-2 `lg:hidden` Scan and Quick diary body buttons
- Grepped `apps/web/src/` and `e2e/` for Scan/Quick diary button references.
- **Zero** remaining unit tests, E2E specs, visual jobs, or empty states depend on the removed body buttons:
  - `DiaryPage.test.tsx` was updated to scope empty-state assertions outside the `Log food` header group and adds dedicated P1 tests (including axe).
  - `e2e/visual/nav.visual.ts` was updated to use the header buttons first on phone while keeping desktop fallback.
  - `e2e/nav-headers.spec.ts:82` explicitly asserts old `Quick` button count is `0` and `Scan` count is `1`.

### 2c. P8 — More title row (`MoreHub.tsx`, `SyncBadge.tsx`)
- **Phone `390×844` and `320×568` (100% and 200% text):**
  - `headerOverflow = 0`, `h1Clipped = false` across all four viewport/text combinations.
  - Both controls (`Sync status: Local only, Account and Sync` link and `Settings` gear link) measure `44×44`, `inView: true`, `overlapsTitle: false`, with visible focus outlines (`2px solid rgb(96, 70, 184)`).
  - Gear opens `/settings` (note Finding #1: `/settings` hub has no back link until NAV-1 P2).
  - Badge link opens `/account`, and its `"Back to More"` link returns to `/more`.
  - More list rows (`Account & Sync` and `Settings · Units, diary and training`) both still navigate cleanly.
- **Phone `/today`:** Header sync badge remains the popover `<button>` (`TodaySyncBadge.tsx` passes no `linkTo`).
- **Desktop (`1024px` and `1440px`):** `PageHeader` hides the status slot at `lg+` (`statusHideOnDesktop`), no gear renders, and the sidebar sync badge keeps its popover.
- **VoiceOver / live announcements in `SyncBadge.tsx`:** Confirmed **preserved**. In `SyncBadge.tsx:166-171`, the `useEffect` calling `announcePolite(`${copy.shortLabel} — ${copy.detail}`)` runs unconditionally before the `if (linkTo !== undefined)` branch (`:182`), and the rendered `<Link>` (`:183-204`) updates its `aria-label={`Sync status: ${copy.shortLabel}, Account and Sync`}` whenever `status` changes. VoiceOver does not lose sync state change announcements.

### 2d. Q4-BUG-3 — Defensive Escape focus return (`SyncBadge.tsx`)
- **Escape behaviour:** Verified on both phone `/today` and desktop sidebar, opened by pointer and by keyboard (`e2e/nav-headers.spec.ts:140-173`, `SyncBadge.test.tsx:39-57`) — Escape closes the popover and returns focus to the badge button.
- **Harmlessness:**
  - `SyncBadge.tsx:175-176` calls `useRestoreFocus(isOpen, { opener })`.
  - In `apps/web/src/ui/focusRestore.ts:55-62`, the hook only focuses `opener` when `isOpen` transitions `true -> false` AND `document.activeElement` is `null`, `document.body`, or `document.documentElement`. If focus has already moved to another interactive control (another button, link, or new page's `<main>`/`<h1>` after a route change), `useRestoreFocus` is a no-op — no focus jump can occur.
  - Tested live on desktop Chromium and phone WebKit:
    - Outside click on empty non-focusable space dismisses the popover and returns focus to the badge (consistent with React Aria's own `Popover` / `FocusScope` dismiss behaviour).
    - Clicking the desktop popover footer link (`Account & Sync`) or triggering `history.back()` keeps the popover open across routes because `SidebarSyncBadge` sits inside persistent `Shell` and `ShellLink` does not call `onOpenChange(false)` — that is pre-existing `582e214` behaviour, unaffected by `useRestoreFocus` (which does not fire while `isOpen` stays `true`).

### 2e. Out-of-feature locator edits & `waitForSyncStatus` caller audit
- `e2e/shell.spec.ts:40` and `[Q3-1-6]`: Clean, coordinator-approved locator updates (full list-row name for `Settings Units, diary and training`; tag-aware `a`/`button` check on `/more` vs `/today`).
- `e2e/visual/nav.visual.ts`: Job names unchanged; header controls checked first on phone with desktop fallback preserved.
- `e2e/support/accounts.ts:238-242` (`waitForSyncStatus`): Changed to `page.getByRole('button', ...).or(page.getByRole('link', ...)).first()`.
  - Grepped **every caller** across the repo:
    - `e2e/account-safety.spec.ts`
    - `e2e/journeys/account-sync.spec.ts`
    - `e2e/journeys/data-portability.spec.ts`
    - `e2e/journeys/progress-body.spec.ts`
    - `e2e/support/accounts.ts`
    - `e2e/visual/q3-1s-signed-in.visual.ts:362, 465` (the `/more` phone calls that need the link role)
  - **Can `button.or(link).first()` pick a different element than before?** **No.** On desktop (`lg+`), `PageHeader`'s `statusHideOnDesktop` applies `lg:hidden` (`display: none`, excluded from the accessibility tree), so only the sidebar `<button>` is accessible. On phone (`<lg`), the sidebar has `hidden lg:flex` (`display: none`), so only the `/today` header `<button>` or the `/more` header `<a>` is accessible. On no page or project are both a Sync button and a Sync link exposed simultaneously.

### 2f. `e2e/nav-headers.spec.ts` — behaviour vs presence & fail-without-fix
- **P1 (4 tests):** Check real behaviour (clicking Scan → `/food/scan` + `Scan barcode` heading; `+ Add` → `Recent` tab selected + tapping a recent row logs and shows `Added` toast; `Quick add` → `Quick` tab selected + entering `350` kcal and saving shows `Added` toast; per-meal `+` → `Search` tab selected + old body buttons gone). All 4 fail without `DiaryPage.tsx` (verified in Step 3).
- **P8 (2 tests):** Phone test verifies real navigation (gear → `/settings` + `Settings` h1; badge link → `/account` + `Account & Sync` h1; list `Settings` row still opens `/settings`) and fails without `MoreHub.tsx`/`SyncBadge.tsx` (verified in Step 3). Desktop test verifies no header gear and sidebar popover opens (unchanged by design, so passes on base too).
- **Q4-BUG-3 (4 tests):** Verify real behaviour (pointer and keyboard open → Escape hides dialog and `expect(badge).toBeFocused()`). Because Q4-BUG-3 does not reproduce on `582e214`, these 4 tests pass even without the defensive `useRestoreFocus` hook; they serve as regression guards (transparently noted by the author in `docs/notes/NAV-A.md:161-167`).
- **Fit tests (2 tests):** Measure actual bounding boxes, overlap, title clipping, and header `scrollWidth <= clientWidth + 1` at `320×568` + 200% text on `/food` and `/more` (both fail on `582e214`).

### 6. Batch-15b fit & `q4-perf-a11y` (`dd2237e`) locator audit
- **`refs/coord/batch15b-wip` SHA at test time:** `1defa986dc5e3db1ff3d9097280af79d3f3d2caf`.
- **Merge result:** `git merge --no-ff origin/Kav1n/nav-a-headers` onto temporary branch `tmp/batch15b-nava-fit` succeeded with **0 conflicts**.
- **Verification on merged branch:** `npm run build` PASS, `e2e/nav-headers.spec.ts` (`desktop-chromium`) **12/12 PASS**, `e2e/shell.spec.ts` (`desktop-chromium`) **26/26 PASS**. Temporary branch deleted afterwards.
- **`origin/Kav1n/q4-perf-a11y` (`dd2237e20f1be8e5fc10fed3d4a8b9c3465e052e`) audit:**
  - **Zero** locators in `e2e/a11y/axe.spec.ts` or `e2e/a11y/keyboard.spec.ts` expect the sync badge as a button on `/more` at phone width.
  - Complete list of sync-badge and `/more` references on `dd2237e`:
    - `e2e/a11y/axe.spec.ts:130` — `/more` in static `scanRoutesBothThemes` list (no sync badge lookup).
    - `e2e/a11y/axe.spec.ts:427` — `page.getByRole('button', { name: /Sync status:/i }).first()` runs on **`/today`** (where badge stays a button).
    - `e2e/a11y/axe.spec.ts:518` — `/more` in static `secondaryScreens` axe scan list (no sync badge lookup).
    - `e2e/a11y/keyboard.spec.ts:551` — `test.fixme('Q4-BUG-3: ...')` and `:556` `page.getByRole('button', { name: /Sync status:/i }).first()` run on **`/today`** (where badge stays a button).

---

## Step 3: Break-and-revert tallies (`iphone-webkit`, `debb698`)

| Check | Reverted file(s) from `582e214` | Broken run | Restored (`git diff` = 0 bytes, rebuilt) |
|---|---|---|---|
| **P1** (`e2e/nav-headers.spec.ts --grep "NAV-A P1"`) | `apps/web/src/features/nutrition/diary/DiaryPage.tsx` | **4 failed / 0 passed** (load `28.07`) | **4 passed / 0 failed** (`16.3s`, load `26.99`) |
| **P8** (`e2e/nav-headers.spec.ts --grep "on the phone the gear"`) | `apps/web/src/app/MoreHub.tsx`, `apps/web/src/ui/SyncBadge.tsx` | **1 failed / 0 passed** (load `32.48`) | **1 passed / 0 failed** (`7.5s`, load `34.97`) |

---

## Step 7: Pictures

- **Author captures** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-refresh-a/.shots/NAV-A/after/`, 12 PNGs inspected by eye): every image matches the note's claims with nothing broken — clean Food header actions at `390×844`, clean icon-only wrap at `320×568` + 200% text, clean More sync link + gear at `390` and `320`/200%, and unchanged `1440×900` desktop layouts in light and dark themes.
- **Independent review captures** (`.shots/NAV-A-review/`, 12 PNGs captured and visually inspected):
  - `food__390-100-{light,dark}.png`, `food__320-200-{light,dark}.png`, `food__1440-{light,dark}.png`
  - `more__390-100-{light,dark}.png`, `more__320-200-{light,dark}.png`, `more__1440-{light,dark}.png`
  - All 12 match the author's captures with zero overlap, zero title clipping, zero horizontal header overflow, and good contrast in both light and dark themes.

---

## Commands run (with 1-minute load average)

| Command | Load (1m) | Result |
|---|---:|---|
| `npm run build` (on `debb698`) | 56.13 | PASS (`1.55s` + SW `83ms`, 338 precache entries) |
| `npx prettier --check <11 changed files>` | — | PASS |
| `npm run typecheck` | — | PASS |
| `LINT_BASE=582e214292e6586f9e927fa4d635e3cc668b6c2a npm run lint:changed` | — | PASS (0 errors/warnings) |
| `npm run check:bundle` | — | PASS (`187.76 KB` gzip, `12.24 KB` headroom) |
| `vitest run --maxWorkers=2` (`SyncBadge`, `components`, `Shell`, `DiaryPage`, `DiaryPage.checkLabel`) | 56.13 | PASS (`5 files, 76/76 tests`, `26.08s`) |
| Break-and-revert P1 (`DiaryPage.tsx` from `582e214` → restore) on `iphone-webkit` | 28.07 / 26.99 | Broken: `4 failed`; Restored: `4/4 passed` (`16.3s`) |
| Break-and-revert P8 (`MoreHub.tsx` + `SyncBadge.tsx` from `582e214` → restore) on `iphone-webkit` | 32.48 / 34.97 | Broken: `1 failed`; Restored: `1/1 passed` (`7.5s`) |
| `e2e/nav-headers.spec.ts` (`desktop-chromium`, `--workers=1 --retries=0 --trace=off`) | 36.13 | PASS (`12/12`, `25.7s`) |
| `e2e/nav-headers.spec.ts` (`iphone-webkit`, `--workers=1 --retries=0 --trace=off`) | 40.07 | PASS (`12/12`, `49.3s`) |
| `e2e/shell.spec.ts` (`iphone-webkit`, `--workers=1 --retries=0 --trace=off`) | 41.22 | PASS (`26/26`, `2.4m`) |
| `e2e/nutrition-diary.spec.ts` (`desktop-chromium`, `--workers=1 --retries=0 --trace=off`) | 54.13 | PASS (`8/8`, `43.2s`) |
| `e2e/shell.spec.ts` (`desktop-chromium`, `--workers=1 --retries=0 --trace=off`) | 43.81 | PASS (`26/26`, `1.5m`) |
| `e2e/account-flows.spec.ts` (`desktop-chromium`, `--workers=1 --retries=0 --trace=off`) | 43.26 | PASS (`7/7`, `1.2m`) |
| `e2e/visual/nav.visual.ts -g from-food` (`iphone-webkit`, `playwright.visual.config.ts`) | 32.86 | PASS (`6/6`, `1.1m`) |
| `e2e/visual/nav.visual.ts -g from-food` (`desktop-chromium`, `playwright.visual.config.ts`) | 28.16 | PASS (`6/6`, `59.2s`) |
| Batch-15b fit: `git merge --no-ff origin/Kav1n/nav-a-headers` onto `refs/coord/batch15b-wip` (`1defa98`) + `npm run build` | 21.62 | PASS (`0 conflicts`, build clean) |
| Batch-15b fit: `e2e/nav-headers.spec.ts` (`desktop-chromium`) | 22.05 | PASS (`12/12`, `23.1s`) |
| Batch-15b fit: `e2e/shell.spec.ts` (`desktop-chromium`) | 24.58 | PASS (`26/26`, `59.2s`) |
