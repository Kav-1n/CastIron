# Hand-off Note: `UI-refresh` Part A (Graphite Grid Shell, Navigation, Today, Shared `ui/`, TD-4)

- **Branch:** `Kav1n/ui-refresh-a` (merged with `Kav1n/feat-fitness-nutrition-app` at `dbb8740`: P2b, K37, K38, CH-1 + CH-1 nits, P3)
- **Author:** gemini-4-neon-high
- **Reviewer:** claude-opus-5-5-high
- **Status:** Complete (A1–A8 + routed follow-ups + coordinator additions). A9 (optional Today glyph discs) dropped because `UI-glyphs` awaits Kavin's approval.

---

## 1. Outcome

Delivered the **Graphite Grid Lavender** restyle for the shared UI kit, shell, navigation, and Today hub, plus both TD-4 Today charts, zero-CLS lazy loading on Today, and all routed follow-ups and coordinator additions:

- **A1 Shared `ui/` & tokens:** Added `--text-2xs: 0.6875rem`, `--tracking-caps: 0.06em`, `--bp-rail: 1200px` (mirrored as `--breakpoint-rail: 75rem` in `app/styles.css`), updated `--sidebar-w: 248px`, `2px` focus rings, forced-colours highlight-card rule (`[data-ui='card'][data-highlight='true'] { border-left: 3px solid Highlight; }`), and forced-colours `ButtonFace`/`ButtonText` on buttons/controls (eliminating dark forced-colours contrast failures). Restyled `Card` (wrapping header with up to 3 buttons, zero truncation at 320 px, optional `headerVariant="banded"`, 3 px lavender left bar on `variant="highlight"`), `Sheet`/`ModalDialog` (`min-h-0` inner dialog + scroll container), `Button` (8 px radius, `motion-safe:` transitions, P2b minor 4 pre-mounted polite `role="status"` live region before press), `SegmentedControl` (`UI-theme` nit N1 APG arrow-key immediate selection + `aria-labelledby`), `ToggleButton` (`max-w-full` wrapping at 320 px / 200% text), `ListGroup`/`ListRowContent` (caps heading, 52 px rows, `tabular-nums`), `Banner` (3 px left accent), inputs, `Tabs`, `Switch`, `Progress`, `Feedback`, `SyncBadge`, `DateStrip`, and `Menu`.
- **A2 `PageHeader` (`ui/PageHeader.tsx`):** Wrapping `h1` header with optional subtitle, 44×44 back link with accessible name, actions (`inline` / `stacked-mobile`), optional `below` slot, and optional `sticky` chrome. Adopted in header lines of Today, Body, Targets, Nutrition Library, Account, More, Diary, and `progress/chrome.tsx`.
- **A3 Shell & navigation (`app/Shell.tsx`):** Recessed `248px` desktop sidebar (`--surface-sunken`) with 3 px lavender left bar + bold weight active state; phone bottom tab bar migrated from `grid-cols-5` to an overflow-safe flex bar (`min-w-[max(20%,44px)] flex-1 shrink-0`) with 3 px top active indicator so all 5 tabs fit evenly at 100% and never overlap or clip at 200% text on 390/320 px; `ActiveWorkoutBar` restyled.
- **A4 Today header, toolbar, desktop rail & copy:** Full non-truncating `h1` across 320/360/390/430 px with Customize pinned right so sync-label changes never shift its position; desktop 1-row toolbar vs phone responsive grid (`minmax(min(8.5rem,100%),1fr)`); `rail:` (`>= 1200 px`) 2-region grid (`minmax(0,1fr)` main + `336px` `<aside>` rail holding `body.weightTrend` and `progress-summary` via `features/today/layout.ts`); DOM order == visual order; strings moved to `features/today/copy.ts` (+ lazy `copy.sheet.ts`).
- **A5 Today CLS & K36 unload guard:** Replaced `fallback={null}` with exact per-breakpoint height skeletons (`nutrition/lazy.tsx`, `training/hosts.tsx`, `body/TodayCardEntry.tsx`, `progress/TodayCardEntry.tsx`, `app/router.tsx`), matched inner loading skeletons to eliminate double-bounce shifts, and added lazy boot-time notice prediction (`features/today/noticeHints.ts`) so due notices reserve height via CSS `:empty` before first paint. Moved `quietChunk`/`retryableLazy` to `lib/quietLazy.ts` (keeping `features/nutrition/lazyChunk.ts` as a re-export) and wrapped all component-level `React.lazy()` calls across the app.
- **A6 Today cards:** Restyled `NutritionCard`, `TrainingTodayCard`, `TodayWeightCard`, `progress/TodayCard`, `InstallTodayCard`, `KitCheckTodayCard`, and `TargetsSetupCard` with Graphite Grid typography, caps micro-labels, `tabular-nums`, and calm hierarchy while keeping all existing roles, names, and `data-testid`s.
- **A7 TD-4 Weight trend sparkline:** Extracted `Sparkline` from `MeasurementsPanel.tsx` into `features/body/Sparkline.tsx` (`MeasurementsPanel.tsx` only removed the moved code and imported it). Added a 30-day fixed-size inline SVG sparkline (`role="img"`, neutral `lib/format.ts` 30-day summary, end dot) with a disclosed native `<table>` (`PR-6`) to `TodayWeightCard.tsx`; hidden in Numbers-light (`WB-2`); fewer than 2 points shows text only (no flat line).
- **A8 TD-4 Weekly training bars:** Added pure `features/progress/today/weekTrainingBars.ts` counting completed working sets per day from `useWeeklyVolume().recentSets` (warm-ups excluded, following `weekStart`, DST-safe via `weekDays`/`dateFromDay`), labelling empty past days `"No workout"`, future days `null` (`"Upcoming"`), and marking today with both `MiniBarChart`'s bar outline and a bold `"Today"` label. Rendered via CH-1's `@/ui/MiniBarChart` (imported by file, unchanged, 100% lazy out of the initial route).
- **A9 (optional):** Dropped — `UI-glyphs` is awaiting Kavin's approval.
- **Routed follow-ups & coordinator additions:**
  - `UI-theme` nit N1 (`SegmentedControl` APG arrow-key selection) and N2 (`GeneralSettingsSection.tsx` label wiring only, preserving K38's `role="status"` update span).
  - `P2b` minor 4 (`Button.tsx` pre-mounted polite live region before press).
  - **Coordinator handoff (2026-12-08 08:50 UTC):** Extended `ActiveWorkoutBar`'s logger-route hide rule from desktop-only to every width (returns `null` on its own active workout logger route while no rest timer runs and no completed banner shows; removed unused `useIsDesktop` import). Updated `ActiveWorkoutBar.test.tsx`.
  - **Coordinator handoff `Q1-BUG-1` (2026-12-08 09:08 UTC):** Updated `ActiveWorkoutBar` rest-timer button `aria-label`s to `"−15s — Subtract 15 seconds from rest timer"` and `"+15s — Add 15 seconds to rest timer"` (WCAG 2.5.3 Label in Name, keeping `"Subtract 15 seconds"` / `"Add 15 seconds"` for Part B's tests). Proven with axe in `e2e/ui-refresh-today.spec.ts` on both logger and Today routes.

---

## 2. Files Changed

- **Allowed Part A paths:**
  - `apps/web/src/ui/`: `tokens.css`, `index.ts`, `PageHeader.tsx` (new), `PageHeader.test.tsx` (new), `Card.tsx`, `Dialog.tsx`, `Button.tsx`, `RadioGroup.tsx`, `ToggleButton.tsx`, `Banner.tsx`, `TextField.tsx`, `NumberField.tsx`, `Select.tsx`, `Tabs.tsx`, `Switch.tsx`, `Progress.tsx`, `Feedback.tsx`, `Menu.tsx`, `SyncBadge.tsx`, `DateStrip.tsx`, `components.test.tsx`, `tokens.contrast.test.ts`
  - `apps/web/src/app/`: `styles.css`, `Shell.tsx`, `Shell.test.tsx`, `MoreHub.tsx`, `UpdateDeferralHost.tsx`, `boot.ts`, `commands.tsx`, `router.tsx`
  - `apps/web/src/features/today/`: `TodayPage.tsx`, `TodayPage.test.tsx`, `CustomizeTodaySheet.tsx`, `copy.ts` (new), `copy.sheet.ts` (new), `layout.ts` (new), `noticeHints.ts` (new)
  - `apps/web/src/features/nutrition/`: `today/NutritionCard.tsx`, `lazy.tsx` (Today fallbacks), `diary/DiaryPage.tsx` (header lines only), `library/LibraryPage.tsx` (header lines only)
  - `apps/web/src/features/training/`: `today/TrainingTodayCard.tsx`, `components/ActiveWorkoutBar.tsx`, `components/ActiveWorkoutBar.test.tsx` (coordinator addition), `components/ActiveWorkoutSlot.tsx`, `hosts.tsx`
  - `apps/web/src/features/body/`: `Sparkline.tsx` (new), `Sparkline.test.tsx` (new), `MeasurementsPanel.tsx` (only moved `Sparkline` out & imported), `TodayWeightCard.tsx`, `TodayCardEntry.tsx`, `TodayCard.test.tsx`, `BodyPage.tsx` (header lines only)
  - `apps/web/src/features/progress/`: `TodayCard.tsx`, `TodayCardEntry.tsx`, `TodayCard.test.tsx`, `today/weekTrainingBars.ts` (new), `today/weekTrainingBars.test.ts` (new), `chrome.tsx` (header lines only)
  - `apps/web/src/features/settings/today/InstallTodayCard.tsx`, `apps/web/src/features/targets/TargetsPage.tsx` (header lines only), `apps/web/src/features/account/AccountPage.tsx` (header lines only)
  - `e2e/`: `ui-refresh-today.spec.ts` (new), `theme.spec.ts` (N1/N2 assertions added to Appearance test)
  - `docs/design/`: `tokens.css`, `tokens.md`, `components.md`, `ia.md`, `screens/today.md`, `tools/contrast.mjs`
  - `docs/notes/UI-refresh-A.md` (this note)
- **Explicit coordinator exceptions (authorized in dispatch prompt / 2026-12-08 09:00 UTC reply):**
  - K36 unload guard: `apps/web/src/lib/quietLazy.ts` (new), `apps/web/src/lib/quietLazy.test.tsx` (new), `apps/web/src/features/nutrition/lazyChunk.ts` (re-export), lazy imports only in `features/targets/lazyParts.tsx`, `features/targets/checkin/lazyParts.tsx`, `features/settings/hosts.tsx`, `features/account/hosts.tsx`, and `features/training/hosts.tsx`.
  - `UI-theme` nit N2: `apps/web/src/features/settings/sections/GeneralSettingsSection.tsx` (label wiring only; K38 `role="status"` update span preserved).
  - `apps/web/vite.config.ts`: added `quietLazy` to `lib/` alternation (dispatch prompt) and `PageHeader` to `ui/` alternation (coordinator decision, 2026-12-08 09:00 UTC) of `shell-shared`; no other `vite.config.ts` changes.

---

## 3. Bundle & Transfer Figures

- **Merged base (`Kav1n/feat-fitness-nutrition-app` at `dbb8740`):** `182.99 KB` gzip initial route.
- **Part A (`HEAD`):** **`184.16 KB` gzip** (`547.23 KB` raw; **`+1.17 KB`** over `182.99 KB`; `15.84 KB` headroom under the 200 KB hard budget).
- **Cap decision (coordinator, 2026-12-08 09:00 UTC):** Approved adding `PageHeader` to `shell-shared` in `apps/web/vite.config.ts` and raised Part A's initial-route cap to **`+1.30 KB`** (`<= 184.29 KB` gzip). `npm run check:bundle` passes including the `shell-shared` acyclic static import graph check (`Shell-shared static import graph: acyclic (1 chunk)`).
- **Breakdown of `+1.17 KB` initial-route delta (before `PageHeader` in `shell-shared` it was `184.61 KB`, `+1.62 KB`; moving `PageHeader` into `shell-shared` saved `0.45 KB`):**
  - `shell-shared` (`PageHeader` + `quietLazy` + `Button` pre-mounted live region) minus removed `lazyChunk.js`: **`+0.47 KB`** (`33.78 KB` vs `32.79 + 0.51 = 33.30 KB`)
  - `index.js` (`TodayPage` rail/layout/copy + `router.tsx` Settings fallback + `boot.ts` lazy `noticeHints` hook): **`+0.52 KB`** (`68.00 KB` vs `67.48 KB`)
  - `Shell.js` (recessed 248 px sidebar active bar + 200%-text bottom tab bar): **`+0.09 KB`** (`5.17 KB` vs `5.08 KB`)
  - `commands.js` (A5 `TodayCardEntry`/`nutrition/lazy.tsx` fallback heights): **`+0.10 KB`** (`8.03 KB` vs `7.93 KB`)
  - TD-4 (`Sparkline.tsx` and `MiniBarChart.tsx`): **`+0.00 KB`** in the initial route (verified in `apps/web/node_modules/.vite/chunk-modules.json`: `MiniBarChart` is in `assets/MiniBarChart-*.js` and `Sparkline` is in `assets/Sparkline-*.js`).
- **Today first-screen JS transfer (initial route + all lazy chunks loaded on `/today` with rich seeded data, SW blocked):**
  - `390×844`: **`390.20 KB` gzip** (`1103.09 KB` raw, 155 chunks) — **`386.07 KB` gzip** without `MiniBarChart` (`4.13 KB` gzip); includes `Sparkline` (`0.53 KB` gzip) and `noticeHints` (`0.85 KB` gzip).
  - `1440×900`: **`390.18 KB` gzip** (`1103.07 KB` raw, 155 chunks) — **`386.05 KB` gzip** without `MiniBarChart` (`4.13 KB` gzip).
- **Lazy Today card chunk sizes (gzip):**
  - `NutritionCard`: `0.96 KB` (`1.83 KB` raw)
  - `WaterCard`: `0.29 KB` (`0.43 KB` raw)
  - `TrainingTodayCard`: `2.15 KB` (`5.82 KB` raw)
  - `TodayWeightCard`: `1.95 KB` (`5.11 KB` raw) + `Sparkline`: `0.52 KB` (`0.84 KB` raw)
  - `progress/TodayCard` (with `weekTrainingBars.ts`): `1.63 KB` (`3.62 KB` raw) + `MiniBarChart`: `4.13 KB` (`12.96 KB` raw)
  - `InstallTodayCard`: `0.86 KB` | `KitCheckTodayCard`: `0.74 KB` | `TodayCards`: `0.54 KB` | `noticeHints`: `0.84 KB`
  - `WorkoutLoggerPage`: `33.01 KB` (`109.15 KB` raw)

---

## 4. CLS Medians (A5 — Chromium, 5 Cold Loads per State × Viewport)

Target: `< 0.05` (baseline on `UI-theme` review was `0.129` at 390×844). All 8 medians and all 40 individual cold runs are well below `0.05`:

| Viewport | State | Median CLS | 5 Cold Runs | Status |
|---|---|---:|---|---|
| `390×844` | `default` | **`0.0149`** | `0.0149, 0.0149, 0.0065, 0.0149, 0.0120` | PASS |
| `390×844` | `numbers-light` | **`0.0149`** | `0.0122, 0.0058, 0.0149, 0.0149, 0.0149` | PASS |
| `390×844` | `notice-due` | **`0.0015`** | `0.0015, 0.0014, 0.0015, 0.0015, 0.0014` | PASS |
| `390×844` | `empty` | **`0.0105`** | `0.0105, 0.0155, 0.0105, 0.0105, 0.0093` | PASS |
| `1440×900` | `default` | **`0.0095`** | `0.0082, 0.0067, 0.0108, 0.0095, 0.0106` | PASS |
| `1440×900` | `numbers-light` | **`0.0066`** | `0.0087, 0.0038, 0.0066, 0.0066, 0.0078` | PASS |
| `1440×900` | `notice-due` | **`0.0060`** | `0.0068, 0.0068, 0.0024, 0.0060, 0.0032` | PASS |
| `1440×900` | `empty` | **`0.0066`** | `0.0060, 0.0050, 0.0066, 0.0090, 0.0071` | PASS |

---

## 5. Tokens Added & Verified Contrast Ratios

No new colour tokens were added. Shape/type/breakpoint tokens added to both `apps/web/src/ui/tokens.css` and `docs/design/tokens.css` (byte-identical):
- `--text-2xs: 0.6875rem`, `--tracking-caps: 0.06em`, `--bp-rail: 1200px` (`--breakpoint-rail: 75rem` in `apps/web/src/app/styles.css`, verified emitted in built CSS), `--sidebar-w: 248px`.
- Extended `docs/design/tools/contrast.mjs` & `tokens.contrast.test.ts` with 3 `--surface-sunken` pairs (`480/480` checks PASS):
  - `--text-secondary` on `--surface-sunken`: Light `6.63:1`, Light HC `11.99:1`, Dark `8.26:1`, Dark HC `14.38:1` (min `4.5:1` / `7.0:1` HC) — PASS
  - `--text-tertiary` on `--surface-sunken`: Light `4.89:1`, Light HC `8.86:1`, Dark `6.20:1`, Dark HC `11.18:1` — PASS
  - `--accent` on `--surface-sunken`: Light `5.84:1`, Light HC `9.39:1`, Dark `8.51:1`, Dark HC `10.82:1` (min `3.0:1` / `4.5:1` HC) — PASS

---

## 6. Checks & Tests Run

- `cmp docs/design/tokens.css apps/web/src/ui/tokens.css` — PASS (byte-identical)
- `node docs/design/tools/contrast.mjs` — PASS (78 contrast pairs × 4 themes + 84 CVD pairs = 480 checks, 14 `data-ui` hooks matched)
- `npm run typecheck` — PASS (all workspaces + root + `e2e/tsconfig.json`, 0 errors)
- `npm run lint:changed` — PASS (72 changed files, 0 errors, 0 warnings)
- `npx prettier --check` on changed files — PASS
- `npm run build && npm run check:bundle` — PASS (`184.16 KB` gzip, `15.84 KB` headroom, acyclic `shell-shared`)
- `node --test scripts/check-bundle.test.ts` — PASS (22/22)
- Vitest (21 Part A files, `--maxWorkers=2`): **21/21 files, 132/132 tests PASS** (`ui/components.test.tsx`, `ui/PageHeader.test.tsx`, `ui/tokens.contrast.test.ts`, `ui/MiniBarChart.test.tsx`, `lib/quietLazy.test.tsx`, `nutrition/lazyChunk.test.tsx`, `app/Shell.test.tsx`, `app/boot.test.ts`, `app/RouteErrorScreen.test.tsx`, `today/TodayPage.test.tsx`, `today/CustomizeTodaySheet.test.tsx`, `today/todayCardsStorage.test.ts`, `body/TodayCard.test.tsx`, `body/Sparkline.test.tsx`, `body/WeightTrendCard.test.tsx`, `progress/TodayCard.test.tsx`, `progress/today/weekTrainingBars.test.ts`, `progress/chrome.test.tsx`, `training/components/ActiveWorkoutBar.test.tsx`, `settings/sections/GeneralSettingsSection.test.tsx`, `settings/settings-screens.test.tsx`).
- Playwright `desktop-chromium` (`--workers=1`, single spec per run):
  - `e2e/ui-refresh-today.spec.ts` — 7/7 PASS (CLS guard, rail/1199/Customize, full h1 320–430 px + Customize stability, 200%-text tab bar + 0 px page overflow at 390/320 px, TD-4 sparkline & bars + Numbers-light, axe light/dark/forced-colours, Q1-BUG-1 rest-timer axe + phone logger bar hide)
  - `e2e/shell.spec.ts` — 20/20 PASS
  - `e2e/smoke.spec.ts` — 9/9 PASS
  - `e2e/theme.spec.ts` — 20/20 PASS (including K26 forced-colours, Light/Dark/HC axe, N1 arrow-key selection & N2 radiogroup labels)
  - `e2e/nutrition-today.spec.ts` — 3/3 PASS
  - `e2e/body-weight.spec.ts` — 20/20 PASS
  - `e2e/progress-overview.spec.ts` — 10/10 PASS
  - `e2e/settings-general.spec.ts` — 3/3 PASS
  - `e2e/training-logger.spec.ts` — 5/5 PASS
  - `e2e/charts.spec.ts` — 19/19 PASS (including Diary `/food` CLS checks after tuning `PageHeader` flex-1 + gap-x-2)
  - `e2e/db-csp.spec.ts` — 1/1 PASS
  - `e2e/checkin-states.spec.ts` — 12/12 PASS
  - `e2e/wellbeing-wellbeing.spec.ts` — 8/8 PASS
  - `e2e/onboarding-flow.spec.ts` — 9/9 PASS
  - `e2e/nutrition-diary.spec.ts` — 6/6 PASS
  - `e2e/nutrition-library.spec.ts` — 12/12 PASS
  - `e2e/targets-editor.spec.ts` — 11/11 PASS
  - `e2e/account-flows.spec.ts` — 6/6 PASS
  - `e2e/body-measure.spec.ts` — 16/16 PASS
- Playwright `iphone-webkit` (`nice -n 10`, `--workers=1`, single spec per run):
  - `e2e/ui-refresh-today.spec.ts` — 6/6 PASS (1 Chromium-only CLS test skipped)
  - `e2e/training-logger.spec.ts` — 5/5 PASS
  - `e2e/shell.spec.ts` — 20/20 PASS

---

## 7. Screenshots (for Kavin's Review)

Captured **41 PNG screenshots + `contact-sheet.png`** in `.shots/UI-refresh/A/` (gitignored):
- Light & dark at `390×844` and `1440×900` for Today, More, Body, Targets, Nutrition Library, Account, Diary, Progress, and Settings General (36 shots).
- Today at `320×844` (light & dark, 2 shots) and forced colours (`1440` light/dark + `390` dark, 3 shots).
- Contact sheet: `.shots/UI-refresh/A/contact-sheet.png`.

---

## 8. Decisions, Unverified Items & Follow-ups

- **Decisions:**
  - Loaded Today's boot-time notice-hint check dynamically (`features/today/noticeHints.ts`) only when booting on `/` or `/today`, keeping non-Today routes free of notice-prediction bytes while achieving `0.0015–0.0060` CLS in `notice-due`.
  - Split `CustomizeTodaySheet` copy into `features/today/copy.sheet.ts` so lazy sheet copy does not enter eager `todayCardsStorage.js`.
  - Kept `PageHeader`'s title container `flex-1` with `gap-x-2` so `/food` Diary's title + `CompletenessPill` + menu stay on one line at 390 px without triggering a 52 px header-wrap shift when completeness loads.
  - Added `max-w-full whitespace-normal` to `ToggleButton` so `"Show data table"` wraps cleanly with 0 px overflow at 320 px × 200% text.
- **Unverified (environment limits):** Real iPhone hardware (Dynamic Type scaling, standalone safe-area inset, iOS Taptic feedback), WebKit CLS (no Layout Instability API), and VoiceOver screen-reader testing.
- **Follow-ups:**
  - **A9:** Optional 32 px glyph discs on Today's workout card once `UI-glyphs` receives Kavin's approval.
  - **Part B (B8):** After Part A merges, Part B merges the integration branch, moves `HistoryPage` back onto `Card`, removes `FinishSummarySheet`'s `max-h` workaround, adopts `PageHeader` across training screens, and re-measures B3 rows-above-the-fold with `ActiveWorkoutBar` hidden on its own logger route at phone width.
  - **Q1:** Remove `test.fixme` on `Q1-BUG-1` once both branches merge.
