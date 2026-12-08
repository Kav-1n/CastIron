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

---

## Fix round 1

Addressed all 4 major issues, 3 minor issues, 8 assigned nits (1, 2, 3, 4, 7, 8, 9, 10), 2 coordinator additions
(SplitPane `listWidth` prop and ActiveWorkoutBar `"Rest complete"` banner test), and the K36 WebKit addendum from
`origin/Kav1n/ui-refresh-a-review:docs/notes/UI-refresh-A-review.md` (`05947c8`) and `msg_83aaa28eb645`.

### 1. Per-issue status

1. **Major — Check-in-due and low-intake notice hints & ID drift:** FIXED.
   - Added Today-owned typed unions (`TODAY_NOTICE_CARD_IDS` / `TodayNoticeCardId`, `TodayRailCardId`) in
     `apps/web/src/features/today/layout.ts` and a registry verification test in
     `apps/web/src/features/today/noticeHints.test.ts` that imports every feature's `contributions` and asserts every
     hint ID and rail ID is registered with the right order band.
   - Fixed `'targets.checkInDue'` -> `'checkin.due'` and added `'targets.lowIntake'` (order 5) in
     `apps/web/src/features/today/noticeHints.ts`.
   - Shared predicates where ESLint feature boundaries and the lazy chunk graph allow (all inside lazy `noticeHints`,
     zero cycles): `isIosSafari` / `isStandalone` / `installDismissedUntil` from `@/lib/install` (`settings.install`),
     `isCheckInDue` from `@castiron/core/nutrition` (`checkin.due`), and `GOAL_RULE` / `LOW_INTAKE_RULE` /
     `lowIntakeCheckIn` from `@castiron/core/nutrition` plus `getNutritionDaily` from `@/db` (`targets.lowIntake`).
     `targets.setup` and `account.kitCheck` mirror their cards locally without cross-feature internal imports (fixed
     `account.kitCheck` snooze boundary to `snoozedUntil < today` with `isDay`).
   - Added `check-in-due` (`readyUser()`) and `low-intake` (`lowIntakeDiary()`) states to the Chromium CLS guard in
     `e2e/ui-refresh-today.spec.ts`; tuned notice slot height (`150px` default, `268px / 208px` for low-intake) and
     `NutritionCard` skeleton (`283px / 299px` outer, `192px / 196px` inner in `features/nutrition/lazy.tsx` and
     `features/nutrition/today/NutritionCard.tsx`).
2. **Major — Stale boot hints leaving an empty grey box:** FIXED.
   - Replaced `getTodayNoticeHints()` with `consumeTodayNoticeHints()` in `apps/web/src/app/boot.ts` (clears on a
     microtask so StrictMode's synchronous double-render in dev sees the same set while later Today mounts receive an
     empty set), consumed via `useState(consumeTodayNoticeHints)` in `apps/web/src/app/router.tsx`.
   - In `apps/web/src/features/today/TodayPage.tsx`, `hintsActive` settles to `false` after 800 ms (and immediately on
     `onClickCapture`), switching wrappers to `min-w-0 empty:hidden` so dismissal or later visits never show an empty
     sunken box. Covered by unit tests (`boot.test.ts`, `TodayPage.test.tsx`) and probe b E2E test in
     `e2e/ui-refresh-today.spec.ts` (390 and 1440).
3. **Major — Prettier CI failure:** FIXED.
   - Formatted `apps/web/src/features/today/layout.ts` and all edited files; `npm run format:check` passes across the
     entire repository.
4. **Major — Rail partition breaking Customize reorder on phone:** FIXED.
   - Added synchronous `useIsRail()` (`useSyncExternalStore` on `matchMedia('(min-width: 75rem)')`) in
     `apps/web/src/features/today/layout.ts`; `TodayPage.tsx` now partitions into main + `<aside>` rail only when
     `isRail` is true, and renders a single user-ordered list below `75rem`.
   - Added unit tests (`TodayPage.test.tsx`) and E2E checks at 390, 1199, and 1440 (`e2e/ui-refresh-today.spec.ts`)
     verifying Customize reorder and visual/tab order at both widths.
5. **Minor — Cold-load CLS guard:** FIXED.
   - Updated `[A5]` in `e2e/ui-refresh-today.spec.ts` to create a fresh `BrowserContext` per run and call CDP
     `Network.clearBrowserCache` across 5 runs for all 6 states × 2 viewports (60 cold loads).
6. **Minor — Boot timeout on `noticeHints`:** FIXED.
   - Wrapped `import('@/features/today/noticeHints').then((m) => m.computeTodayNoticeHints(db, snapshot))` in a 300 ms
     `withTimeout` in `apps/web/src/app/boot.ts` that resolves to an empty set on timeout or rejection with zero
     unhandled rejections (covered in `apps/web/src/app/boot.test.ts`).
7. **Minor — Stacked empty notice grid gaps:** FIXED.
   - Applied `min-w-0 empty:hidden` to non-reserved wrappers in `apps/web/src/features/today/TodayPage.tsx`, eliminating
     the 48 px stacked gap above Nutrition (verified at 16–20 px in `e2e/ui-refresh-today.spec.ts`).
8. **Nits 1, 2, 3, 4, 7, 8, 9, 10:** ALL FIXED (nits 5 and 6 deferred per coordinator).
   - **Nit 1:** Dropped unused `export { Sparkline }` in `apps/web/src/features/body/MeasurementsPanel.tsx`.
   - **Nit 2:** Removed dead `SETTINGS_COPY.appearanceLabel` in `apps/web/src/features/settings/copy.ts` (exception).
   - **Nit 3:** Removed dead `px-2.5` from `ToggleButton` in `apps/web/src/features/body/TodayWeightCard.tsx`.
   - **Nit 4:** Added `radius?: 'md' | 'lg'` to `LoadingSkeleton` in `apps/web/src/ui/Feedback.tsx` (tested in
     `ui/components.test.tsx`) and used `radius="lg"` in `apps/web/src/features/nutrition/diary/WeekStrip.tsx:99`
     (exception).
   - **Nit 7:** Added `aria-hidden="true"` to the visible sparkline summary `<p>` in `TodayWeightCard.tsx` so the trend
     is announced once via the SVG `role="img"`.
   - **Nit 8:** Kept constant `'Data table'` label on the `aria-pressed` `ToggleButton` in `TodayWeightCard.tsx`
     (updated `TodayCard.test.tsx` and `e2e/ui-refresh-today.spec.ts`).
   - **Nit 9:** Added optional `xValues?: readonly number[]` to `apps/web/src/features/body/Sparkline.tsx` (tested in
     `Sparkline.test.tsx`), passed day offsets via `diffDays` from `TodayWeightCard.tsx` (`TodayCard.test.tsx`), kept
     index spacing default for `MeasurementsPanel` (`e2e/body-measure.spec.ts` 16/16 pass).
   - **Nit 10:** Added `forced-colors:border-t-[Canvas]` on non-current mobile tab links (and
     `forced-colors:border-l-[Canvas]` on non-current desktop sidebar links) in `apps/web/src/app/Shell.tsx` so only
     the current tab shows the top indicator in forced colours (`e2e/ui-refresh-today.spec.ts` and `e2e/theme.spec.ts`
     pass).
9. **Coordinator addition — `ui/SplitPane` `listWidth` prop:** FIXED.
   - Added `listWidth?: string` to `SplitPaneProps` in `apps/web/src/ui/SplitPane.tsx`, applied via `--split-list-w`
     inside `lg:grid-cols-[var(--split-list-w,260px)_minmax(0,1fr)]` (`RoutinesPage.tsx` untouched). Unit tested in
     `apps/web/src/ui/components.test.tsx`.
10. **Coordinator addition — ActiveWorkoutBar `"Rest complete"` banner test:** FIXED.
    - Added unit test in `apps/web/src/features/training/components/ActiveWorkoutBar.test.tsx` proving the bar stays
      visible on its own logger route while `"Rest complete"` shows and hides after the 4 s auto-dismiss.
11. **Addendum (`msg_83aaa28eb645`) — K36 WebKit module-script failure:** FIXED.
    - Found unwrapped second-level lazy imports in `apps/web/src/features/progress/lazyPages.tsx` (lines 32–49, outside
      original allowed paths, permitted by addendum): `TodayCardEntry.tsx` wrapped `import('./lazyPages')` in
      `quietChunk`, but `lazyPages.tsx` itself called `lazyPage(() => import('./TodayCard'))` (and 5 route pages)
      without `quietChunk`, so leaving `/today` while `TodayCard` + `MiniBarChart` downloaded rejected immediately on
      WebKit. Wrapped all 6 lazy-import lines in `apps/web/src/features/progress/lazyPages.tsx:32-49` with `quietChunk`.

### 2. True-cold CLS medians (Chromium, median of 5 fresh contexts + CDP cache clear)

| State | `390×844` median [runs] | `1440×900` median [runs] | Result |
|---|---|---|---|
| `default` | `0.0202` [.0202 × 5] | `0.0090` [.009 .0134 .009 .009 .0134] | PASS |
| `numbers-light` | `0.0202` [.0202 × 3 .0172 .0202] | `0.0081` [.0069 .0081 .009 .009 .0041] | PASS |
| `notice-due` (`targets.setup`) | `0.0184` [.0195 .0184 × 4] | `0.0095` [.0095 .0106 .009 .0106 .0069] | PASS |
| `check-in-due` (`checkin.due`) | `0.0314` [.0314 × 5] | `0.0100` [.0089 .0097 .010 .0121 .0104] | PASS |
| `low-intake` (`targets.lowIntake`) | `0.0086` [.0084 .0086×3 .0084] | `0.0077` [.0066×2 .0078 .0077 .0078] | PASS |
| `empty` | `0.0152` [.0152 × 5] | `0.0077` [.0065 .0089 .0087 .0066 .0077] | PASS |

### 3. Bundle before and after (`npm run check:bundle`)

| Measure | Initial-route JS gzip | Delta vs `eea41f1` | Cap |
|---|---|---|---|
| Before fix round 1 (`eea41f1`) | `184.16 KB` (`547.34 KB` raw) | — | `184.29 KB` |
| After fix round 1 | **`184.45 KB`** (`548.04 KB` raw) | **`+0.29 KB`** | **`184.45 KB` PASS** |
| Hard budget (`200 KB`) | `15.55 KB` headroom | — | PASS |

- `shell-shared`: acyclic (1 chunk, `33.80 KB` gzip, `+0.03 KB` from `LoadingSkeleton` `radius` prop).
- Per-fix initial-route breakdown of the `+0.29 KB` gzip delta:
  - Issue 1 + 2 + 7 (`TodayPage.tsx` `hintsActive` settle timer, low-intake height branch, `empty:hidden`, `router.tsx`
    `useState(consumeTodayNoticeHints)`): `~+0.11 KB` gzip.
  - Issue 4 (`layout.ts` `useIsRail` `matchMedia` store + conditional partition): `~+0.09 KB` gzip.
  - Issue 6 (`boot.ts` 300 ms `withTimeout` + `consumeTodayNoticeHints`): `~+0.05 KB` gzip.
  - Nit 4 (`Feedback.tsx` `radius` prop) + Nit 10 (`Shell.tsx` `forced-colors:border-*-Canvas`): `~+0.04 KB` gzip.
  - `noticeHints` (`1.08 KB`), `Sparkline` (`0.62 KB`), `MiniBarChart` (`4.13 KB`), `SplitPane`, and `lazyPages.tsx`
    remain lazy chunks (0 B initial route). Today first-screen JS transfer: `391.04 KB` at `390×844` / `391.01 KB` at
    `1440×900`.

### 4. Break-and-revert proofs

Every new guard was broken in source, run to confirm failure, and restored cleanly:

1. **ID-registry test (`layout.ts`: `'checkin.due'` -> `'targets.checkInDue'`):**
   `AssertionError: Notice hint ID "targets.checkInDue" is not registered in any feature: expected undefined to be`
   `defined` (`apps/web/src/features/today/noticeHints.test.ts:34`).
2. **Check-in-due & low-intake CLS states (`noticeHints.ts`: omitted both hints):**
   `390x844:check-in-due` jumped to `0.1561` (`1440`: `0.0574`) and `390x844:low-intake` jumped to `0.2306` (`1440`:
   `0.0741`); failed with `Error: CLS median for 390x844:check-in-due (runs: 0.1455, 0.1561, 0.1561, 0.1561, 0.1561)
   Expected: < 0.05 Received: 0.1561` (`e2e/ui-refresh-today.spec.ts:353`).
3. **Stale hint test (`boot.ts`: skipped clearing hints; `TodayPage.tsx`: kept reserve active):**
   `Error: empty placeholder after dismiss at 390` — received `[{ cls: "min-w-0 empty:rounded-[var(--radius-md)]
   empty:bg-surface-sunken empty:min-h-[150px]", h: 150 }]` (`e2e/ui-refresh-today.spec.ts:400`).
4. **390 reorder check (`TodayPage.tsx`: always partitioned regardless of `isRail`):**
   `Error: expect(locator).toHaveCount(expected) failed — Locator: getByRole('complementary', { name: 'Body and
   progress' }) Expected: 0 Received: 1` (`e2e/ui-refresh-today.spec.ts:490`).
5. **SplitPane `listWidth` prop test (`SplitPane.tsx`: dropped `style={style}`):**
   `AssertionError: expected '' to be '340px' // Object.is equality` (`apps/web/src/ui/components.test.tsx:689`).
6. **ActiveWorkoutBar `"Rest complete"` banner test (`ActiveWorkoutBar.tsx:138`: dropped `&& !completedBanner`):**
   `TestingLibraryElementError: Unable to find an element with the text: Rest complete.`
   (`apps/web/src/features/training/components/ActiveWorkoutBar.test.tsx:165`).

### 5. Targeted checks & K36 WebKit verification

- `npm run format:check` — PASS (whole repo)
- `npm run typecheck` — PASS (all workspaces + `tsconfig.json` + `e2e/tsconfig.json`)
- `LINT_BASE=dbb8740 npm run lint:changed` — PASS (0 errors, 0 warnings)
- Vitest (8 touched files, `--maxWorkers=2`): `noticeHints.test.ts` (3/3), `TodayPage.test.tsx` (10/10), `boot.test.ts`
  (16/16), `Sparkline.test.tsx` (4/4), `TodayCard.test.tsx` (9/9), `components.test.tsx` (17/17),
  `ActiveWorkoutBar.test.tsx` (5/5), `lazyPages.test.tsx` (2/2) — **66/66 PASS**.
- `npm run build && npm run check:bundle` — PASS (`184.45 KB` gzip, acyclic `shell-shared`).
- Playwright `desktop-chromium` (`--workers=1`, single spec under `timeout`):
  - `e2e/ui-refresh-today.spec.ts` — `8 passed (2.6m)`
  - `e2e/shell.spec.ts` — `20 passed (1.1m)`
  - `e2e/theme.spec.ts` — `20 passed`
  - `e2e/smoke.spec.ts` — `9 passed (14.6s)`
  - `e2e/settings-general.spec.ts` — `3 passed (19.1s)`
  - `e2e/body-measure.spec.ts` — `16 passed (28.8s)`
- Playwright `iphone-webkit` (`nice -n 10`, `--workers=1`):
  - `e2e/ui-refresh-today.spec.ts` — `7 passed, 1 skipped (2.0m)` (Chromium-only CLS test skipped)
  - `e2e/shell.spec.ts` — `20 passed (2.7m)`
- K36 WebKit verification (`nice -n 10 timeout 600`, `--workers=1`, single spec alone):
  - `e2e/smoke.spec.ts` (`desktop-webkit`) — `9 passed (57.6s)`
  - `e2e/nutrition-library.spec.ts` (`desktop-webkit`) — `7 passed, 5 skipped (1.5m)` (first run had a slow Undo timing
    flake at `:296` with zero console errors; rerun alone passed 7/7)
  - `e2e/account-flows.spec.ts` (`iphone-webkit`) — `6 passed (2.0m)` (first run hit a pre-existing Diceware hyphenated
    word `"drop-down"` against `/^[a-z]+( [a-z]+){5}$/` at `:174` with zero console errors; rerun alone passed 6/6)

### 6. Retaken screenshots

Retook `today-390-{light,dark,forced-light,forced-dark}.png`, `today-1440-{light,dark,forced-light,forced-dark}.png`,
and `today-320-{light,dark}.png`, added usual Today (no check-in notice) in `today-usual-{390,1440}-{light,dark}.png`,
added forced-colours mobile tab bar crops `tabbar-390-forced-{light,dark}.png`, refreshed `transfer-report.json`, and
rebuilt `contact-sheet.png` in `.shots/UI-refresh/A/` (gitignored). Visual inspection confirmed zero 48 px gap above
Nutrition and Canvas-matched top borders on non-current tabs in forced colours.

---

## Fix round 2

Addressed all findings from Re-review 1 (`origin/Kav1n/ui-refresh-a-review`, 1 major, 2 minor, 1 nit constraint) plus
addition R-3 (`msg_281158d37a46`, `/body` 200%-text horizontal overflow).

### 1. Per-item status

1. **N1 (major) — End notice reservation on the card, not on an 800 ms clock:** FIXED.
   - `apps/web/src/features/today/TodayPage.tsx:135-147` and `:205-248`: replaced the fixed 800 ms `hintsActive` timer
     with per-card `reserved` state and a `MutationObserver` (`childList: true`) attached to each hinted notice wrapper
     via its ref callback, keeping a 6 s safety timeout for any card that renders `null` plus `onClickCapture` release.
   - `apps/web/src/features/today/noticeHints.ts:1-155`: replaced the `@/db` barrel import (`getNutritionDaily`, which
     pulled the DB barrel and wrote to the derived cache inside the 300 ms boot race) with type-only `@/db` and direct
     indexed `db.diaryEntries` / `db.dayStatus` range reads, and added fire-and-forget chunk preloads for each hinted
     notice card right before returning `hints` (zero extra work inside the 300 ms race, respecting N4).
   - `e2e/ui-refresh-today.spec.ts:374-490`: added `[A5-throttled]` (`desktop-chromium`, CDP
     `Emulation.setCPUThrottlingRate` = 4, true-cold: fresh context + CDP `Network.clearBrowserCache` + SW blocked)
     asserting every median `< 0.05` and no notice-state run `> 0.1`.
   - `apps/web/src/features/today/TodayPage.test.tsx:466-508`: updated unit test to verify reservation survives past
     2 s while the card has not yet mounted, then releases immediately once the card renders.
2. **N2 (minor) — SplitPane default overriding RoutinesPage's 340 px column:** FIXED.
   - `apps/web/src/ui/SplitPane.tsx:28-39`: keeps integration's exact `lg:grid-cols-[260px_minmax(0,1fr)]` class when
     `listWidth` is `undefined`, and emits `lg:grid-cols-[var(--split-list-w)_minmax(0,1fr)]` with `--split-list-w`
     only when `listWidth` is passed (`RoutinesPage.tsx` untouched).
   - Measured `/train/routines` at `1440×900` in Chromium: `gridTemplateColumns` is **`340px 780px`** (restored from
     `260px 860px`). Updated `apps/web/src/ui/components.test.tsx:665-688`.
3. **N3 (minor) — Unhandled early `noticeHints` import rejection in boot:** FIXED.
   - `apps/web/src/app/boot.ts:203-214`: attached `.catch(() => null)` directly at creation of
     `import('@/features/today/noticeHints')` and treated `null` as `EMPTY_HINTS`.
   - `apps/web/src/app/boot.test.ts:380-405`: added unit test mocking an early import failure and asserting zero
     `unhandledrejection` events and empty hints.
4. **N4 (nit) — 300 ms boot race footprint constraint:** RESPECTED.
   - Dropping the `@/db` value import in `noticeHints.ts` reduced boot-race JS fetch/parse work rather than adding to
     it; fire-and-forget preloads run only after `hints` are computed and are never awaited.
5. **R-3 addition (`msg_281158d37a46`) — `/body` sideways scroll at 200% text:** FIXED.
   - Before on this branch (`390×844` and `320×844`): `100%` text had `scrollWidth === clientWidth` (`390`/`320`),
     header already wrapped cleanly (`headerRight === clientWidth`) via `PageHeader`; at `200%` text, `scrollWidth`
     was **`547`** at both `390` and `320` px because `WeighInHistory`'s `sr-only` (`position: absolute`) inside
     `overflow-x-auto` escaped `Card` to `<html>`, and at `320` px uPlot's `Math.max(260, ...)` forced right edge
     **`325`** (`> 320`).
   - Fix: added `relative overflow-x-clip` to `apps/web/src/ui/Card.tsx:53` (keeping `WeighInHistory`'s own
     `overflow-x-auto` scrolling intact) and lowered `ChartContainer`'s minimum width from `260` to `120` + `min-w-0`
     in `apps/web/src/ui/ChartContainer.tsx:158,227,255`.
   - After (`200%` text): `390×844` -> `scrollWidth 390` (`uplotRight 325`); `320×844` -> `scrollWidth 320`
     (`uplotRight 255`). Added `[R-3]` E2E check in `e2e/body-weight.spec.ts:290-339`.

### 2. True-cold CLS medians (desktop-chromium, median of 5 fresh contexts + CDP cache clear)

| State | Mode | `390×844` median [runs] | `1440×900` median [runs] |
|---|---|---|---|
| `default` | unthrottled | `0.0202` [.0174 .0202 .0174 .0202 .0202] | `0.0124` [.0108 .0124 .0124 .0097 .0124] |
| `check-in-due` | unthrottled | `0.0314` [.0314 .0314 .0317 .0314 .0314] | `0.0105` [.0105 .0105 .0100 .0100 .0105] |
| `low-intake` | unthrottled | `0.0083` [.0083 .0084 .0083 .0083 .0083] | `0.0083` [.0077 .0083 .0090 .0068 .0088] |
| `default` | 4× CPU | `0.0202` [.0202 .0202 .0202 .0202 .0202] | `0.0097` [.0097 .0097 .0097 .0103 .0085] |
| `check-in-due` | 4× CPU | `0.0314` [.0314 .0314 .0314 .0314 .0314] | `0.0089` [.0089 .0089 .0578 .0089 .0581] |
| `low-intake` | 4× CPU | `0.0086` [.0086 .0084 .0086 .0086 .0084] | `0.0055` [.0055 .0057 .0079 .0055 .0055] |

- Every median (all 12 unthrottled + all 6 throttled) is `< 0.05`, and **zero throttled runs exceed `0.1`**.
  (Other unthrottled medians: `numbers-light` `0.0202`/`0.0090`, `notice-due` `0.0195`/`0.0090`, `empty`
  `0.0152`/`0.0077`.) In the two `1440×900` 4×-CPU `check-in-due` runs at `0.0578`/`0.0581`, the 300 ms boot race
  timed out under throttling and `Nutrition`/`Water`/`Today's workout` shifted down 159 px (`0.0497`).

### 3. Break-and-revert proofs

1. **N1 throttled CLS guard (restored 800 ms timer & disabled `MutationObserver` in `TodayPage.tsx`):**
   `[A5-throttled]` failed cleanly: `390x844:check-in-due` jumped to `0.283` (`[.297 .297 .283 .283 .283]`),
   `390x844:low-intake` to `0.4437`, `1440x900:check-in-due` to `0.1077`, `1440x900:low-intake` to `0.1406`.
   Failure line: `Error: Throttled CLS median for 390x844:check-in-due (runs: 0.297, 0.297, 0.283, 0.283, 0.283)
   Expected: < 0.05 Received: 0.283` (`e2e/ui-refresh-today.spec.ts:476`). Reverted cleanly.
2. **R-3 `/body` 200%-text guard (reverted `Card.tsx` `relative overflow-x-clip` and `ChartContainer.tsx`
   `120 -> 260`):**
   Failure line: `Error: /body scrollWidth exceeded clientWidth at 390px (200% text): {"clientWidth":390,
   "scrollWidth":551,"uplotRight":325,"headerRight":390} Expected: <= 390 Received: 551`
   (`e2e/body-weight.spec.ts:331`). Reverted cleanly.

### 4. Bundle (`npm run check:bundle`)

- Initial-route JS gzip: **`184.55 KB`** (`548.30 KB` raw; `+0.10 KB` over `184.45 KB` at `ed559cd`; `15.45 KB` under
  the 200 KB hard budget).
  - Coordinator decision (`msg_2f9033780e02`): raised the Part A cap to **`184.55 KB`** (`+0.09 KB` for keeping the
    settle-based `MutationObserver` in `TodayPage.tsx` plus N3's early `.catch(() => null)` rather than moving the
    observer into lazy `noticeHints.ts`, which risked the card settling before attachment); `Card.tsx` added `+0.01 KB`
    gzip variance.
- Initial-route preload-dependency lists: **`0.08 KB` gzip** (unchanged; budget `1.00 KB`).
- `shell-shared` static import graph: **acyclic (1 chunk, `33.80 KB` gzip)**.
- Lazy `noticeHints` chunk: `1.40 KB` gzip (`2.85 KB` raw); `Card`, `ChartContainer`, `SplitPane` stay lazy.

### 5. Checks run

- `npm run format:check` — PASS (whole repo)
- `npm run typecheck` — PASS (all workspaces + root + e2e)
- `LINT_BASE=ed559cd npm run lint:changed` — PASS (0 errors, 0 warnings)
- Vitest (`--maxWorkers=2`): `boot.test.ts` (17/17), `TodayPage.test.tsx` (10/10), `noticeHints.test.ts` (3/3),
  `components.test.tsx` (17/17), `ChartContainer.test.tsx` (2/2) — **49/49 PASS**.
- `npm run build && npm run check:bundle` — PASS (`184.55 KB` gzip, `0.08 KB` preload list, acyclic `shell-shared`).
- Playwright (`--workers=1`, single spec per run under `timeout`):
  - `e2e/ui-refresh-today.spec.ts` (`desktop-chromium`) — `9 passed (6.0m)`
  - `e2e/shell.spec.ts` (`desktop-chromium`) — `20 passed (59.5s)`
  - `e2e/smoke.spec.ts` (`desktop-chromium`) — `9 passed (16.8s)`
  - `e2e/body-weight.spec.ts` (`desktop-chromium`) — `21 passed (1.1m)` (includes `[R-3]`)
  - `e2e/ui-refresh-today.spec.ts` (`iphone-webkit`, `nice -n 10`) — `7 passed, 2 skipped (4.1m)`
  - K36 alone (`nice -n 10 timeout 600`): `e2e/smoke.spec.ts:129` (`desktop-webkit`) `1 passed (17.5s)`,
    `e2e/nutrition-library.spec.ts:341` (`desktop-webkit`) `1 passed (17.2s)`, `e2e/account-flows.spec.ts:126`
    (`iphone-webkit`) `1 passed (31.3s)`.

### 6. Screenshots

Today's layout did not change in fix round 2 (only timing of notice-slot release, boot error handling, SplitPane's
un-set default class, and `/body` 200%-text reflow), so the Fix round 1 screenshots and `contact-sheet.png` in
`.shots/UI-refresh/A/` remain current and were not retaken.

### R-3b

Replaced the app-wide `Card` clip with local `relative` positioning on `overflow-x-auto` table wrappers so `sr-only`
spans stay contained inside their scroller without silently clipping overflow elsewhere (WCAG 1.4.10).

- **Changes (`file:line`):**
  - `apps/web/src/ui/Card.tsx:53` — removed `relative` and `overflow-x-clip`, restoring the exact `ed559cd` class list
    (`git diff ed559cd -- apps/web/src/ui/Card.tsx` is empty).
  - `apps/web/src/features/body/WeighInHistory.tsx:53` — added `relative` to the `overflow-x-auto` wrapper so
    `<caption className="sr-only">` and row/header `<span className="sr-only">` stay inside the scroller.
  - `apps/web/src/features/body/TodayWeightCard.tsx:161` — added `relative` to the disclosed data-table
    `overflow-x-auto` wrapper containing `<caption className="sr-only">` (`TodayWeightCard.tsx:164`).
  - `apps/web/src/ui/ChartContainer.tsx:158,227,255` — kept as-is (`minWidth` 120, `min-w-0`).
  - Audit of other `overflow-x-auto` / `overflow-auto` wrappers: all other Part A wrappers either are already positioned
    (`Shell.tsx:455` `fixed`, `Select.tsx:91,195` Popover, `Tabs.tsx:34` `relative` tabs) or contain no `sr-only` /
    `absolute` descendants (`ChartContainer.tsx:340`). Two out-of-scope files share the same pattern and were left
    untouched per file ownership: `apps/web/src/ui/MiniBarChart.tsx:765` (CH-1 owned, do-not-edit) and
    `apps/web/src/features/targets/checkin/ProposalCards.tsx:151` (not a Part A file).
- **`/body` `scrollWidth` measurements (desktop-chromium, seeded weigh-ins):**
  - `390×844` at `100%` text: `scrollWidth 390` (`clientWidth 390`, `uplotRight 357`, `headerRight 390`).
  - `390×844` at `200%` text: `scrollWidth 390` (`clientWidth 390`, `uplotRight 325`, `headerRight 390`).
  - `320×844` at `100%` text: `scrollWidth 320` (`clientWidth 320`, `uplotRight 287`, `headerRight 320`).
  - `320×844` at `200%` text: `scrollWidth 320` (`clientWidth 320`, `uplotRight 255`, `headerRight 320`).
  - Also verified `/today` with `TodayWeightCard` data table expanded at `200%` text: `390/390` and `320/320`.
- **Break-and-revert proof (removed only `relative` from `WeighInHistory.tsx:53`, rebuilt, ran
  `body-weight.spec.ts:290`):**
  - Failure line: `Error: /body scrollWidth exceeded clientWidth at 390px (200% text): {"clientWidth":390,
    "scrollWidth":551,"uplotRight":325,"headerRight":390} Expected: <= 390 Received: 551`
    (`e2e/body-weight.spec.ts:331`). Reverted and rebuilt cleanly.
- **Bundle (`npm run check:bundle`):**
  - Initial-route JS gzip: **`184.54 KB`** (`548.30 KB` raw; `-0.01 KB` vs `110eca6`; within `184.55 KB` cap;
    `15.46 KB` headroom under `200 KB`).
  - Initial-route preload-dependency lists: **`0.08 KB` gzip**; `shell-shared`: **acyclic (1 chunk, `33.80 KB` gzip)**.
- **Checks run:**
  - `npm run typecheck` — PASS.
  - `LINT_BASE=110eca6 npm run lint:changed` — PASS (3 changed files, 0 errors).
  - `npm run format:check` — PASS (whole repo).
  - Vitest (`--maxWorkers=2`): `components.test.tsx` (17/17), `TodayCard.test.tsx` (9/9), `BodyPage.test.tsx` (17/17) —
    **43/43 PASS**.
  - `npm run build && npm run check:bundle` — PASS (`184.54 KB` gzip).
  - `e2e/body-weight.spec.ts` (`desktop-chromium`, `--workers=1`) — **`21 passed (1.5m)`** (includes `[R-3]`).
  - `e2e/ui-refresh-today.spec.ts` (`desktop-chromium`, `--workers=1`) — **`8 passed, 1 failed (8.6m)`** under heavy
    host load (`uptime`: `load average: 43.86, 50.12, 47.51` on 8 cores). All 12 unthrottled true-cold CLS medians
    passed (`0.0066–0.0314`), and all 6 throttled medians passed (`0.0057–0.0314`), but 1 of 30 throttled runs
    (`390x844:low-intake` run 2: `0.2357`, `startTime: 4852`, `Nutrition y281->584`) timed out the 300 ms boot race
    under ~24× combined slowdown (6× host oversubscription × 4× CDP throttling). Rerun of `ui-refresh-today.spec.ts:378`
    alone at the same 44–50 load took `5.0m` and timed out the 300 ms race more frequently (`390x844:check-in-due`
    median `0.1556`, runs `[0.0313, 0.1556, 0.1701, 0.0314, 0.1581]`; `390x844:low-intake` median `0.2295`, runs
    `[0.0086, 0.0086, 0.2295, 0.2357, 0.2357]`). No R-3b file touches boot or Today CLS.
- **Screenshots:** layout did not change (only CSS containing block on `overflow-x-auto` wrappers); Fix round 1 shots
  and `contact-sheet.png` in `.shots/UI-refresh/A/` remain current.

## Fix round 3

Addresses Re-review 2 (`b2e5c2e`, Claude Opus) and batch CI 10 findings on `Kav1n/ui-refresh-a`.

### 0. Integration merge

Merged `Kav1n/feat-fitness-nutrition-app` at **`af9f283`** (includes Q2 + K52; merge commit `7cebea1`). Resolved the
single conflict in `apps/web/src/features/body/WeighInHistory.tsx:52-53` keeping both sides (`flex min-w-0 flex-col
gap-3` and `relative w-full max-w-full min-w-0 overflow-x-auto`). Re-ran `e2e/body-weight.spec.ts` on `desktop-chromium`
(`21 passed`, including `[R-3]`).

### 1. Per-item outcomes

- **N5 (major — hints waterfall & slow-network race): Fixed.**
  - `apps/web/src/app/boot.ts:206-210`: starts `import('@/features/today/noticeHints').catch(() => null)` before
    `await openDb()` on `/` and `/today` only, overlapping the chunk fetch with IndexedDB open.
  - `apps/web/src/features/today/noticeHints.ts:1-225`: made self-contained against initial-route modules only
    (`@castiron/core/schema/base`, `@/lib/dates`, `@/lib/storage`). Previously, importing `isCheckInDue` /
    `lowIntakeCheckIn` from `@castiron/core/nutrition` pulled `checkin-*.js` -> `common-*.js` (~100 KB Zod/schemas)
    and 6 transitive chunks. Now `noticeHints-*.js` downloads as **one single 3.7 KB raw (~1.7 KB gzip) request** with
    zero lazy dependencies and zero `vite.config.ts` preload-list overhead (`0.08 KB` unchanged).
  - Won the 300 ms boot race on **30/30** true-cold `r2slow` runs in strict mode (even at load/core `4.8–7.15`) and
    **120/120** true-cold runs in the `auto` spec run (unthrottled + CPU 4× + `r2slow`); every run `< 0.032`.
- **Item 2 (boot timeout mark, load-aware mode rule & `r2slow` guard): Fixed.**
  - `apps/web/src/app/boot.ts:165-186,216-225`: `withTimeout` invokes `performance.mark('castiron:hints-timeout')`
    only when the 300 ms timer fires (never when hints resolve empty). Verified in `boot.test.ts:349-384`.
  - `e2e/ui-refresh-today.spec.ts:198-415,595-645`: added local `parsePerfMode`, `startLoadSample`, and
    `effectivePerfMode` (matching K54's planned `e2e/support/perf-budget.ts` names for follow-up unification), fallback
    mark reading, strict/relaxed cell handling (strict fails any fallback; relaxed excludes/annotates fallbacks up to
    10 runs to collect 5 valid and marks `< 3` valid as skipped), and the new `[A5-network]` (`r2slow`: 150 ms latency,
    1.6 Mbps download, 750 Kbps upload) true-cold guard.
- **N6 (major — ESLint `no-unnecessary-type-conversion` in spec): Fixed.**
  - `e2e/ui-refresh-today.spec.ts:446`: replaced `String(n.className).slice(0, 40)` with
    `(n.getAttribute('class') ?? '').slice(0, 40)` (also fixes `SVGAnimatedString` labels on SVG nodes).
    `LINT_BASE=af9f283 npm run lint:changed` (88 files) passes with 0 errors.
- **Item 4 (Batch 10 Vitest failures, 2 of 4,511): Fixed.**
  - `apps/web/src/features/nutrition/ask-ai/AskAiEntry.test.tsx:92-97`: kept `<div className="contents">` in
    `ui/RadioGroup.tsx:169` because React Aria's `ToggleButtonGroup` does not expose `onKeyDownCapture` (needed to
    handle arrow-key navigation without bubbling to parent tabs) and `display: contents` produces no layout box; updated
    the test to assert `link.parentElement` is `[data-quick-mode-row]`, contains `toggle`, and ends with `link`.
  - `apps/web/src/features/targets/TargetsPage.test.tsx:117-125`: switched from heading `parentElement` (now
    `PageHeader`'s title stack) to `render()`'s `container` so both `textContent` checks cover the whole page.
  - Full Vitest suite (`nice -n 10 npm test`): **`286/286` files, `4516 passed | 3 skipped (5m35s)`**.
- **N7 (minor — immediate reserve release on null render & chunk error): Fixed.**
  - `apps/web/src/lib/quietLazy.ts:20-35,98-145`: added `LazySlotReleaseContext` and `useReleaseTodayNotice`, and wired
    `retryableLazy` to invoke active slot release callbacks immediately when `load()` rejects (before `quietChunk`'s
    1500 ms K36 grace timer), while keeping K36 unload suppression intact.
  - Wired `useReleaseTodayNotice` into all 5 notice cards: `apps/web/src/features/targets/TodayCards.tsx:16-54`
    (`LowIntakeCard` + `TargetsSetupCard`), `apps/web/src/features/targets/checkin/CheckInDueCard.tsx:10-16` (allowed
    per coordinator decision `msg_96e26bd2b98e`), `apps/web/src/features/settings/today/InstallTodayCard.tsx:28-35`, and
    `apps/web/src/features/account/today/KitCheckTodayCard.tsx:45-47,79-85`.
  - Unit tests in `apps/web/src/features/today/TodayPage.test.tsx:524-595`: generic null-render release,
    `retryableLazy` chunk-error immediate release, and real `CheckInDueCard` null-path release (`checkin.due`).
- **N8 (nit — stable slot ref callback): Fixed.**
  - `apps/web/src/features/today/TodayPage.tsx:45-93,182-189,259-277`: extracted `NoticeSlot` with memoized `release`
    and `slotRef` callbacks plus stable `LazySlotReleaseContext.Provider` wrapping so re-renders never detach/restart
    the `MutationObserver` or 6 s last-resort timer.
- **N9 (nit — low-intake `dayTotals` parity): Fixed.**
  - `apps/web/src/features/today/noticeHints.ts:152-160`: skips negative `energyKcal` (`kcal >= 0`), matching core's
    `dayTotals` (`packages/core/src/nutrition/totals.ts:62`) while staying single-fetch. Verified by parity unit test in
    `apps/web/src/features/today/noticeHints.test.ts:173-239`.
- **N10 (nit — `/body` "Open progress photos" link overflow at 320 px / 200% text): Fixed.**
  - `apps/web/src/features/body/chrome.tsx:80-81`: added `max-w-full` to `LINK_BUTTON_CLASS`. Measured at `320×844` /
    `200%` text: link spans `57–263 px` inside card `32–288 px` (was `57–298 px`), `scrollWidth 320 / clientWidth 320`.

### 2. True-cold CLS results (`desktop-chromium`, 5 runs per cell; `E2E_PERF_MODE` unset -> `auto`)

Every run is formatted as `cls` (`F` = fallback mark set, none occurred across all 120 runs). All cells ran in `relaxed`
under `auto` due to host load (`load/core` 2.41–3.82 on 8 cores), and `r2slow` was also verified in `strict` mode
(`E2E_PERF_MODE=strict`, load/core `4.80–7.15`, **0/30 fallbacks**).

| Profile | State | VP | Mode (load/core) | FB | Median | 5 runs (all `fallback: false`) |
| --- | --- | --- | --- | --- | --- | --- |
| Unthrottled | `default` | 390 | — | 0/5 | `0.0202` | `0.0202, 0.0174, 0.0202, 0.0202, 0.0202` |
| Unthrottled | `default` | 1440 | — | 0/5 | `0.0124` | `0.0124, 0.0108, 0.0097, 0.0124, 0.0124` |
| Unthrottled | `check-in-due` | 390 | — | 0/5 | `0.0314` | `0.0314, 0.0314, 0.0317, 0.0314, 0.0314` |
| Unthrottled | `check-in-due` | 1440 | — | 0/5 | `0.0100` | `0.0097, 0.0102, 0.0100, 0.0100, 0.0100` |
| Unthrottled | `low-intake` | 390 | — | 0/5 | `0.0084` | `0.0084, 0.0086, 0.0084, 0.0084, 0.0084` |
| Unthrottled | `low-intake` | 1440 | — | 0/5 | `0.0090` | `0.0090, 0.0114, 0.0097, 0.0088, 0.0090` |
| CPU 4× | `default` | 390 | `relaxed` (3.09) | 0/5 | `0.0202` | `0.0202, 0.0202, 0.0202, 0.0202, 0.0175` |
| CPU 4× | `default` | 1440 | `relaxed` (3.66) | 0/5 | `0.0097` | `0.0097, 0.0097, 0.0097, 0.0089, 0.0085` |
| CPU 4× | `check-in-due` | 390 | `relaxed` (3.30) | 0/5 | `0.0314` | `0.0314, 0.0314, 0.0314, 0.0314, 0.0314` |
| CPU 4× | `check-in-due` | 1440 | `relaxed` (3.77) | 0/5 | `0.0091` | `0.0091, 0.0087, 0.0087, 0.0107, 0.0099` |
| CPU 4× | `low-intake` | 390 | `relaxed` (3.66) | 0/5 | `0.0086` | `0.0086, 0.0086, 0.0086, 0.0086, 0.0086` |
| CPU 4× | `low-intake` | 1440 | `relaxed` (3.82) | 0/5 | `0.0057` | `0.0072, 0.0055, 0.0057, 0.0079, 0.0048` |
| `r2slow` auto | `default` | 390 | `relaxed` (3.82) | 0/5 | `0.0186` | `0.0089, 0.0174, 0.0202, 0.0186, 0.0202` |
| `r2slow` auto | `default` | 1440 | `relaxed` (2.41) | 0/5 | `0.0090` | `0.0090, 0.0097, 0.0090, 0.0081, 0.0068` |
| `r2slow` auto | `check-in-due` | 390 | `relaxed` (3.04) | 0/5 | `0.0314` | `0.0304, 0.0314, 0.0314, 0.0314, 0.0314` |
| `r2slow` auto | `check-in-due` | 1440 | `relaxed` (2.41) | 0/5 | `0.0068` | `0.0068, 0.0080, 0.0079, 0.0068, 0.0068` |
| `r2slow` auto | `low-intake` | 390 | `relaxed` (2.83) | 0/5 | `0.0084` | `0.0084, 0.0084, 0.0084, 0.0084, 0.0084` |
| `r2slow` auto | `low-intake` | 1440 | `relaxed` (2.57) | 0/5 | `0.0042` | `0.0048, 0.0042, 0.0042, 0.0042, 0.0042` |
| `r2slow` strict | `default` | 390 | `strict` (4.80) | 0/5 | `0.0186` | `0.0202, 0.0174, 0.0091, 0.0202, 0.0186` |
| `r2slow` strict | `default` | 1440 | `strict` (7.15) | 0/5 | `0.0090` | `0.0097, 0.0097, 0.0090, 0.0089, 0.0041` |
| `r2slow` strict | `check-in-due` | 390 | `strict` (6.48) | 0/5 | `0.0314` | `0.0314, 0.0304, 0.0314, 0.0304, 0.0314` |
| `r2slow` strict | `check-in-due` | 1440 | `strict` (7.15) | 0/5 | `0.0068` | `0.0068, 0.0073, 0.0068, 0.0068, 0.0080` |
| `r2slow` strict | `low-intake` | 390 | `strict` (7.15) | 0/5 | `0.0084` | `0.0084, 0.0084, 0.0084, 0.0084, 0.0084` |
| `r2slow` strict | `low-intake` | 1440 | `strict` (7.15) | 0/5 | `0.0042` | `0.0042, 0.0042, 0.0042, 0.0050, 0.0048` |

(VP = `390×844` or `1440×900`; FB = fallbacks. Other unthrottled medians, all 0/5 fallbacks: `numbers-light`
`0.0202`/`0.0090`, `notice-due` `0.0184`/`0.0090`, `empty` `0.0152`/`0.0077`.)

### 3. Break-and-revert proofs

1. **800 ms timer restored (`TodayPage.tsx:71` safety timeout `6000 -> 800`, rebuilt, `E2E_PERF_MODE=strict` on
   `[A5-network]`):** all runs were non-fallback (`fallbackCount: 0`), and the guard failed cleanly:
   `Error: r2slow CLS median for 390x844:check-in-due (mode=strict, load/core=6.05, valid=0.2591, 0.2601, 0.2591,
   0.2591, 0.2601) Expected: < 0.05 Received: 0.2591` (`e2e/ui-refresh-today.spec.ts:402`; `1440x900:low-intake`
   also jumped to `0.1366`). Reverted cleanly.
2. **Post-`openDb` waterfall restored (`boot.ts` import moved after `openDb()` + pre-N5 `noticeHints.ts` with JS
   preload lists off, rebuilt, `E2E_PERF_MODE=strict` on `[A5-network]`):** 5/5 runs fell back in every cell and the
   guard failed cleanly: `Error: r2slow strict mode had 5 fallback run(s) for 390x844:default (load/core 5.24, ...)
   Expected: 0 Received: 5` (`e2e/ui-refresh-today.spec.ts:395`; `1440x900:low-intake` shifted to `0.069`). Reverted
   cleanly.

### 4. Bundle (`npm run check:bundle`)

- Initial-route JS gzip: **`184.76 KB`** (`549.06 KB` raw; **`+1.77 KB`** over `182.99 KB` of merged `af9f283`;
  `0.09 KB` under the coordinator-approved **`184.85 KB`** cap per `msg_96e26bd2b98e`; `15.24 KB` under `200 KB`).
  - Per-chunk deltas vs `7cebea1` (`184.54 KB` gzip): `index` `68.35 -> 68.45 KB` (`+0.10 KB`: `boot.ts`
    `castiron:hints-timeout` mark + `TodayPage.tsx` N8 `NoticeSlot` & N7 provider), `shell-shared` `33.80 -> 33.92 KB`
    (`+0.12 KB`: `quietLazy.ts` N7 `LazySlotReleaseContext`, `useReleaseTodayNotice` & `retryableLazy` error release),
    `targets` `1.04 -> 1.03 KB` (`-0.01 KB`, keeping `CheckInDueCard.tsx` lazy per `msg_96e26bd2b98e`).
- Initial-route preload-dependency lists: **`0.08 KB` gzip** (unchanged; budget `1.00 KB`).
- `shell-shared` static import graph: **acyclic (1 chunk, `33.92 KB` gzip)**.
- Lazy `noticeHints` chunk: **`3.7 KB` raw (~`1.7 KB` gzip)**, single HTTP fetch (imports only initial-route chunks
  `values`, `shell-shared`, `preload-helper`).

### 5. Checks run

- `npm run format:check` — PASS (whole repo).
- `npm run typecheck` — PASS (all workspaces + root + e2e).
- `LINT_BASE=af9f283 npm run lint:changed` — PASS (88 changed files, 0 errors, 0 warnings).
- `nice -n 10 npm test` (whole Vitest suite, 2 workers) — **`286/286` files, `4516 passed | 3 skipped (5m35s)`**.
- `npm run build && npm run check:bundle` — PASS (`184.76 KB` gzip, `0.08 KB` preload list, acyclic `shell-shared`).
- Playwright (`--workers=1`, single spec per run under `timeout`, `E2E_PERF_MODE` unset):
  - `e2e/body-weight.spec.ts` (`desktop-chromium`, load `34.32`) — **`21 passed (47.9s)`**.
  - `e2e/ui-refresh-today.spec.ts` (`desktop-chromium`, load `33.26`, `load/core` `2.41–3.82`) — **`10 passed (9.5m)`**
    (0/120 fallbacks across unthrottled, CPU 4×, and `r2slow`).
  - `e2e/ui-refresh-today.spec.ts -g '\[A5-network\]'` (`desktop-chromium`, `E2E_PERF_MODE=strict`, `load/core`
    `4.80–7.15`) — **`1 passed (3.9m)`** (0/30 fallbacks).
  - `e2e/shell.spec.ts` (`desktop-chromium`) — **`20 passed (1.0m)`**.
  - `e2e/smoke.spec.ts` (`desktop-chromium`) — **`9 passed (17.0s)`**.
  - `e2e/ui-refresh-today.spec.ts` (`iphone-webkit`, `nice -n 10`) — **`7 passed, 3 skipped (1.8m)`**.
  - K36 alone (`nice -n 10 timeout 600`): `e2e/smoke.spec.ts:129` (`desktop-webkit`) `1 passed (5.6s)`,
    `e2e/nutrition-library.spec.ts:341` (`desktop-webkit`) `1 passed (9.9s)`, `e2e/account-flows.spec.ts:126`
    (`iphone-webkit`) `1 passed (16.4s)`.

### 6. Screenshots

Today's settled layout did not change in fix round 3 (only boot-time hint fetching, reserve-release timing, tests, and
`max-w-full` on `/body`'s photos link), so the Fix round 1 screenshots and `contact-sheet.png` in `.shots/UI-refresh/A/`
remain current and were not retaken.
