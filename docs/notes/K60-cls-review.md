# K60-CLS Review (`fbe651f` on `Kav1n/k60-cls`)

VERDICT: PASS WITH NITS

Independent review of `Kav1n/k60-cls` (`fbe651f`: `7af384d` initial `@container` fix, `e5cbdbc` `@2xl` built-in threshold for bundle headroom, `fbe651f` note, based on `9f73821`). The root cause is proven by single-file swap, all 14 `PageHeader` call sites sit safely inside definite-width block containers with zero collapse or overlay clipping, desktop layout is unchanged, K60b (`55affc4`) merges cleanly and passes, bundle/typecheck/lint/prettier/Vitest/E2E checks all pass, and the branch is ready to join batch 14 as-is.

Counts: **0 blocking, 0 major, 0 minor, 3 nits**.

Screenshots & contact sheet (gitignored): `.shots/K60-cls/` (`contact-sheet.png`, `before-*.png`, `after-*.png`, `after-food-390-forced-colors.png`).

---

## 1. Cause (proven by single-file swap)

**Confirmed.** Swapping only `apps/web/src/ui/PageHeader.tsx` back to `9f73821` (all other files at `fbe651f`) and rebuilding immediately reproduces both failures on `desktop-chromium`:

- `e2e/charts.spec.ts:765` (390×844 `/food`): **PASS** on `fbe651f` → **FAIL** on `9f73821` `PageHeader.tsx` with `Received: 0.3801722062593337` (`Expected: <= 0.28`), matching batch 13's `0.3802` failure.
- `e2e/page-header-stable.spec.ts` (390×844 `/food`): **PASS** on `fbe651f` → **FAIL** on `9f73821` `PageHeader.tsx` with `Error: header heights seen from first paint: 123, 157 px` (`Received array: [123, 157]`), while 1440×900 passed.
- Restoring `fbe651f`'s `PageHeader.tsx` and rebuilding immediately returned `page-header-stable.spec.ts` to `2 passed (9.5s)`.

## 2. Side effects of `container-type: inline-size` (`@container`)

### All 14 `PageHeader` call sites audited (`apps/web/src/`)

Every call site sits directly inside a block-level `flex-col` page root (`align-items: stretch`, definite width from `<main>`). Zero call sites sit in `inline-flex`, auto-basis flex rows, grid auto columns, or fit-content dialogs/sheets:

| File | Parent container | Mode / props | Safe? |
|---|---|---|---|
| `apps/web/src/features/today/TodayPage.tsx:328` | `<div className="flex flex-col">` | `sticky`, `actionsLayout="stacked-mobile"` (no `@container`) | Yes |
| `apps/web/src/features/progress/chrome.tsx:139` (`PageShell`, 5 Progress pages) | `<div className="flex flex-col">` | `sticky`, `backLink` (`showLabel: true`), `below={<SectionNav />}` | Yes |
| `apps/web/src/features/nutrition/diary/DiaryPage.tsx:293` | `<div className="flex flex-col">` | `sticky`, `actions` (`CompletenessPill` + `ActionMenu`), `below={<DateStrip />}` | Yes |
| `apps/web/src/features/nutrition/library/LibraryPage.tsx:99` | `<div className="flex min-h-full flex-col">` | non-sticky, no actions | Yes |
| `apps/web/src/features/account/AccountPage.tsx:150` | `<div className="flex flex-col">` | `sticky`, `backLink`, `actions` (`SyncBadge`) | Yes |
| `apps/web/src/features/training/programs/ProgramDetailPage.tsx:848` | `<div className="flex flex-col">` | `sticky`, `backLink`, no actions | Yes |
| `apps/web/src/features/training/programs/ProgramsPage.tsx:89` | `<div className="flex flex-col">` | `sticky`, `backLink`, `actions` (`GymSwitcher` + `Button`) | Yes |
| `apps/web/src/features/training/routines/RoutinesPage.tsx:507` | `<div className="flex flex-col">` | `sticky`, `backLink`, `actions` (`Button`) | Yes |
| `apps/web/src/features/training/routines/RoutineDetailPage.tsx:135` | `<div className="flex flex-col">` | `sticky`, `backLink`, `subtitle`, no actions | Yes |
| `apps/web/src/features/training/hub/TrainHubPage.tsx:294` | `<div className="flex flex-col">` | `sticky`, `actions` (`hidden lg:flex` nav — empty on mobile) | Yes (Nit 1) |
| `apps/web/src/features/training/history/HistoryPage.tsx:447` | `<div className="flex flex-col">` | `sticky`, `backLink`, no actions | Yes |
| `apps/web/src/features/body/BodyPage.tsx:154` | `<div className="flex flex-col">` | `sticky`, `actions` (`RouterLink` + `Button`) | Yes |
| `apps/web/src/features/targets/TargetsPage.tsx:61` | `<div className="mx-auto flex w-full max-w-[1100px] flex-col ...">` | non-sticky, no actions | Yes |
| `apps/web/src/app/MoreHub.tsx:195` | `<div className="flex flex-col">` | `sticky`, `actions` (`lg:hidden` `SyncBadge` — empty on desktop) | Yes (Nit 1) |

### Runtime side-effect probes on `fbe651f` (Chromium)

- **Definite width / zero collapse:** Every probed route reported full inner row width (`rowW: 358` at 390 px, `rowW: 1144` at 1440 px, `rowW: 256` at 320 px @ 200% text).
- **Sticky headers:** Scrolled `/food` at 390×844 to `scrollY: 300` → `<header>` stays `position: "sticky"`, `headerTop: 0` (`@container` lives on the inner row `<div>`, not `<header>`).
- **Labelled back link (`showLabel: true`):** Probed `/progress/strength` at 390×844 → `headerW: 390, rowW: 358, headerH: 171`, zero collapse.
- **Menus, popovers & dialogs:** `ActionMenu` (`apps/web/src/ui/Menu.tsx`), `GymSwitcher` (`apps/web/src/features/training/components/GymSwitcher.tsx`), and `CompletenessPill`'s `ModalDialog` (`apps/web/src/ui/Dialog.tsx`) all use React Aria overlays portaled to `document.body`. Live checks confirmed:
  - `/food` `ActionMenu` (`More actions for this day`): `insideHeader: false`, `rect: { left: 17, top: 100, right: 217, bottom: 232 }`, `clipped: false`.
  - `/train/programs` `GymSwitcher`: `insideHeader: false`, `rect: { left: 21, top: 119, right: 231, bottom: 207 }`, `clipped: false`.
- **Focus rings & overflow:** `@container` computed styles are `containerType: "inline-size", overflowX: "visible", overflowY: "visible", contain: "none"` (no paint containment). Focused `CompletenessPill` in `after-food-390-forced-colors.png` shows a completely unclipped focus ring on all 4 sides.
- **Forced colours (Chromium):** Emulated `forcedColors: 'active'` on `/food` at 390×844 (`after-food-390-forced-colors.png`): `headerBorder: "rgb(0, 0, 0)"`, `pillColor: "rgb(0, 0, 0)"`, `pillBorder: "rgb(0, 0, 0)"`, `headerH: 157`; all borders, buttons, and focus ring render crisply.

## 3. Looks (before `9f73821` vs after `fbe651f`)

All screenshots and the side-by-side contact sheet live in `.shots/K60-cls/contact-sheet.png`:

| Route & viewport | Before (`9f73821`) `headerH` | After (`fbe651f`) `headerH` | Visual verdict |
|---|---:|---:|---|
| `/food` 390×844 light | 157 px (jumped from 123) | 157 px (stable from paint 1) | Identical final look, zero jump. |
| `/account` 390×844 light | 69 px (1 row) | 121 px (2 rows) | Clean & deliberate; prevents late `SyncBadge` wrap jump. |
| `/more` 390×844 light | 69 px (1 row) | 103 px (2 rows) | Clean & consistent with other mobile headers. |
| `/body` 390×844 light | 69 px (1 row, tight) | 103 px (2 rows) | Actually breathes better than before (`Photos` + `Log weigh-in` no longer crowd `Body`). |
| `/train/routines` 390×844 light | 69 px (1 row) | 121 px (2 rows) | Balanced, deliberate toolbar row under `< Routines`. |
| `/train/programs` 390×844 light | 173 px (2+ rows) | 173 px (2+ rows) | Identical final look (`GymSwitcher` + `Custom program`). |
| `/food` 320 px · 200% text | 467 px (`docOverflow: 41` from body/date strip, unchanged) | 467 px (identical) | Identical; title and actions cleanly stacked. |
| `/food` 1440×900 light | 135 px (`rowH: 44`) | 135 px (`rowH: 44`) | Pixel-identical desktop header (unchanged). |
| `/train` 390×844 (empty actions box) | 55 px | 63 px (`+8 px`) | Subtle bottom padding; visually benign (Nit 1). |
| `/more` 1440×900 · 200% text (empty actions box) | 140 px | 156 px (`+16 px` = `0.5rem` at 200%) | Looks balanced under large `More` heading (Nit 1). |

**Assessment:** The two-row phone headers look deliberate and balanced across all six routes — aligned cleanly on the left edge under the title, giving `/body` more breathing room and matching `/food` and `/train/programs` so mobile headers feel like one system. The `+8 px` empty-actions-box gap on `/train` mobile (`+16 px` on `/more` desktop at 200% text) is a **nit** only; it reads as gentle bottom breathing room and is not visually jarring.

## 4. Tests (`e2e/page-header-stable.spec.ts` and header-geometry specs)

- **Break-and-revert proof:** With `9f73821`'s `PageHeader.tsx` restored:
  - `timeout 180 nice -n 10 npx playwright test e2e/page-header-stable.spec.ts --project=desktop-chromium --workers=1 --trace=off` → **FAIL** (`1 failed, 1 passed (11.6s)`): `Error: header heights seen from first paint: 123, 157 px` at `e2e/page-header-stable.spec.ts:59`.
  - `timeout 180 nice -n 10 npx playwright test e2e/charts.spec.ts:765 --project=desktop-chromium --workers=1 --trace=off` → **FAIL**: `Expected: <= 0.28`, `Received: 0.3801722062593337` at `e2e/charts.spec.ts:822`.
  - With `fbe651f`'s `PageHeader.tsx` restored and rebuilt → `e2e/page-header-stable.spec.ts` **PASS** (`2 passed (9.5s)`).
- **Load safety of `e2e/page-header-stable.spec.ts`:** Blocks service workers cleanly, uses `15_000 ms` waits for the heading and `completeness-pill`, and uses `waitForTimeout(500)` only as a post-load sampling floor. Two non-blocking polish points are noted as Nit 2 below (`entryButton` visibility wait omits `{ timeout: 15_000 }`, and the `performance.now() < 20_000` rAF cutoff is tighter than the combined timeouts under extreme batch load).
- **Targeted E2E runs on `fbe651f` (all `--workers=1 --trace=off`, `nice -n 10`, `E2E_PORT=4961`):**
  - `e2e/page-header-stable.spec.ts` (`desktop-chromium`): **PASS** (`2 passed (11.0s)`)
  - `e2e/page-header-stable.spec.ts` (`iphone-webkit`): **PASS** (`2 passed (12.9s)`)
  - `e2e/charts.spec.ts:765 e2e/charts.spec.ts:825` (`desktop-chromium`): **PASS** (`2 passed (10.6s)`)
  - `e2e/page-header.spec.ts` (`desktop-chromium`): **PASS** (`1 passed (6.3s)`)
  - `e2e/body-weight.spec.ts:290` (`desktop-chromium`, checks `main header` right edge at 200% text 390/320 px): **PASS** (`1 passed (9.0s)`)
  - `e2e/shell.spec.ts:272` (`desktop-chromium`, checks `main header` `--safe-top` padding): **PASS** (`1 passed (6.6s)`)

## 5. K60b (`55affc4`) compatibility

- `git merge --no-commit --no-ff 55affc4`: **clean merge, zero conflicts** (touches only `docs/notes/K60.md` and `e2e/page-header.spec.ts`).
- `timeout 180 nice -n 10 npx playwright test e2e/page-header.spec.ts --project=desktop-chromium --workers=1 --trace=off`: **PASS** (`1 passed (10.7s)` — all 6 320 px cases).
- `git merge --abort`: tree clean (`git status --short` empty).

## 6. Cost & static checks

| Check | Result |
|---|---|
| Scope (`git diff --name-status 9f73821 fbe651f`) | 4 files only (`PageHeader.tsx`, `PageHeader.test.tsx`, `e2e/page-header-stable.spec.ts`, `docs/notes/K60-cls.md`) |
| `npx prettier --check apps/web/src/ui/PageHeader.tsx apps/web/src/ui/PageHeader.test.tsx e2e/page-header-stable.spec.ts` | PASS (`All matched files use Prettier code style!`) |
| `LINT_BASE=9f73821 npm run lint:changed` | PASS (`lint:changed: linting 3 changed file(s) (since 9f73821).`, exit 0) |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e; exit 0) |
| `npx vitest run apps/web/src/ui/PageHeader.test.tsx --maxWorkers=2` | PASS (`Test Files 1 passed (1) \| Tests 4 passed (4)`) |
| `npm run build && npm run check:bundle` | PASS (`TOTAL raw 550.32 KB \| gzip 185.42 KB`, `14.58 KB headroom` under 200 KB budget; `+0.04 KB` vs `9f73821`'s `185.38 KB`) |

## 7. NU-2 (`e2e/nutrition-diary.spec.ts:174`)

**Plausible and confirmed in code; needs its own follow-up issue.** On desktop (`1440×900`), the `/food` header stays a constant `135 px` in both `9f73821` and `fbe651f` (actions sit on row 1), so K60's header change cannot shift it. Meanwhile, `apps/web/src/features/nutrition/diary/DiaryPage.tsx:344-353` renders a `min-h-[340px]` `LoadingSkeleton` while `dayRow === undefined || weekLoading` whenever `list.length > 0`; with NU-2's 1-entry / no-targets seed, once `weekLoading` finishes (~1.7 s), `MacroSummary + WeekStrip` replaces the `340 px` skeleton with a shorter `~210 px` block, shifting the `Edit Rolled Oats` button upward by `~130 px` right as `entryButton.click()` executes. That should be tracked as its own small follow-up issue (tune desktop/no-targets skeleton height or wait for `diary-week-strip` / `macro-summary` to settle before clicking in `openDiary`).

---

## Numbered issues

1. **[NIT] Empty `actions` wrapper adds an 8 px (`16 px` at 200% text) bottom row gap below `42rem`** — `apps/web/src/ui/PageHeader.tsx:111-117`, `apps/web/src/features/training/hub/TrainHubPage.tsx:302-303`, `apps/web/src/app/MoreHub.tsx:198-202`. Visually subtle and benign; optional future polish if desired.
2. **[NIT] Minor load-safety hardening in `e2e/page-header-stable.spec.ts`** — `e2e/page-header-stable.spec.ts:36, 48-50`. Line 48–50 (`Edit Rolled Oats` visibility) uses the 5 s default timeout rather than `{ timeout: 15_000 }` like lines 42 & 47, and line 36 stops rAF sampling at `20_000 ms` (tighter than the combined waits under extreme load; a `ResizeObserver` on `main header` would also avoid per-frame sampling).
3. **[NIT] Document `position: fixed` containment caveat on `@container` row** — `apps/web/src/ui/PageHeader.tsx:75`. `container-type: inline-size` establishes layout containment (a containing block for `position: fixed`). All current header overlays (`ActionMenu`, `GymSwitcher`, `ModalDialog`) portal to `document.body`, so nothing is affected today; future header actions should continue using portals.
