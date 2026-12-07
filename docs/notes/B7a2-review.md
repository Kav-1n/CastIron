VERDICT: FIX NEEDED

# B7a2-review — Independent Review of Task B7a2 (Body metrics, weight trend and progress photos)

- **Reviewer:** Gemini 4 Neon (High) (independent family from author Claude Sonnet 5.5 High)
- **Branch / HEAD:** `Kav1n/b7a2-body` at `c3339a2` (base `8db2ea7`, merged integration `5f32c3c` via `772e585` and `fceb5b1`)
- **Diff reviewed:** `git diff Kav1n/feat-fitness-nutrition-app...HEAD` (48 files, +5,424 / −4 lines) and `git log Kav1n/feat-fitness-nutrition-app..HEAD`
- **Reference docs:** `docs/task-specs/_build-common.md`, `_feature-common.md`, `B7a2.md`, `reviews/_feature-review-common.md`, `reviews/B7a2-review.md`, `b7a2-dispatch.txt`, `docs/notes/B7a2.md`, `docs/notes/S1-review.md`, `docs/design/screens/body.md`, `docs/design/screens/today.md`, `docs/design/content.md`, `docs/KNOWN_ISSUES.md`

---

## CI, Coverage & Bundle Verification

Run fresh on `c3339a2` with `. .\scripts\env.ps1`, `$env:E2E_PORT = '4952'`, Vitest `--maxWorkers=2`, and Playwright `--workers=2` (all stages run sequentially):

| Stage | Exit | Result |
| --- | ---: | --- |
| `npm run format:check` | 0 | All matched files use Prettier code style |
| `npm run lint` | 0 | Whole-repo ESLint (`--max-warnings 0`) clean |
| `npm run typecheck` | 0 | All workspaces, root `tsconfig.json`, and `e2e/tsconfig.json` clean |
| `npm run test:coverage -- --maxWorkers=2` | 0 | **110 files passed**, **2,320 passed, 1 skipped** (2,321 total), 270.28 s |
| `npm run build` | 0 | Clean production + SW build (`15.43 s`) |
| `npm run check:bundle` | 0 | **193.70 KB gzip** (`index-CdIQeIYm.js` 193.35 KB + `rolldown-runtime` 0.35 KB; 6.30 KB headroom under 200 KB) |
| `npm run e2e -- --workers=2` (`E2E_PORT=4952`) | 1 | **237 passed, 18 skipped, 3 failed** (`12.4 m`); **0 timeouts**. All 3 failures are the known `e2e/shell.spec.ts:411` Command Palette axe `scrollable-region-focusable` across the 3 projects |
| `npm run audit` | 0 | 4 moderate pre-existing advisories (`glob`/`minimatch`, K20), 0 high/critical |

Tail of CI output:
```text
  3 failed
    [desktop-chromium] › e2e\shell.spec.ts:411:3 › app shell (PL-6, PL-7, TD-3) › axe clean with Command Palette open (dark)
    [iphone-webkit] › e2e\shell.spec.ts:411:3 › app shell (PL-6, PL-7, TD-3) › axe clean with Command Palette open (dark)
    [desktop-webkit] › e2e\shell.spec.ts:411:3 › app shell (PL-6, PL-7, TD-3) › axe clean with Command Palette open (dark)
  18 skipped
  237 passed (12.4m)
=== EXIT e2e : 1 ===
=== STAGE: audit ===
4 moderate severity vulnerabilities
=== EXIT audit : 0 ===
```

- **Coverage:**
  - `apps/web/src/features/body/**` (root + `photos/`): **86.44% statements, 76.51% branches, 78.32% functions, 87.79% lines** (threshold 80% lines — PASS). Notably lower individual files: `writes.ts` (44.44% lines), `photos/image.ts` (25.64% lines — canvas encode is covered in Playwright E2E, not jsdom), `MeasurementsPanel.tsx` (64.86% lines).
  - `packages/core/src/body/navy.ts`: **100% statements, 100% branches, 100% functions, 100% lines** (11 tests).
- **Known pre-start items confirmed:**
  1. `e2e/shell.spec.ts:411` is the **only** E2E failure (no timeouts occurred in this run). Body's three palette commands (`Log weight`, `Log measurement`, `Progress photos`) are explicitly specified in `B7a2.md:104-105` and genuinely worth having.
  2. The 18 E2E skips are the 2 pre-existing `db-perf` WebKit skips plus 16 Body photo skips (4 Blob-saving specs × 2 viewports × 2 WebKit projects), strictly gated by `browserName === 'webkit' && process.platform === 'win32'` (`e2e/body-photos.spec.ts:144-149`). All 4 specs pass at both 390 and 1440 in `desktop-chromium`; the empty-state, corrupt-file, and >25 MB specs still run and pass in both WebKit projects.
  3. `apps/web/src/app/Shell.test.tsx` change is the approved empty-hub scope exception.
  4. **WebKit screenshot CSP guard:** Verified via live WebKit probe on `/body` and `/body/photos`. Normal use of Body screens (open sheet, log weigh-in, navigate to `/body/photos`) produces **zero** CSP violations and zero console/page errors; calling Playwright's `page.screenshot()` injects an inline `<style>` that trips `style-src-elem blocked inline (:5)`. This is purely a Playwright WebKit screenshot artefact, not a B7a2 defect.
- **Fresh-build entry chunk audit (`apps/web/dist/assets/index-CdIQeIYm.js`, 193.70 KB gzip vs 191.61 KB baseline, +2.09 KB):**
  - Of B7a2's own modules, only `index.ts`, `routes.tsx`, `search.ts`, and `TodayCardEntry.tsx` (plus `Scale` from `lucide-react`) land in the entry chunk. None of `data.ts`, `trendCompute.ts`, `entry.ts`, `text.ts`, `writes.ts`, `navyAssist.ts`, `BodyPage`, `PhotosPage`, `TodayWeightCard`, or `packages/core/src/body` appear in `index-*.js`.
  - **One third-party dependency not noted by the author** did move into the initial entry chunk: **`dexie-react-hooks`** (`useLiveQuery` plus its top-level `new FinalizationRegistry(...)` and `Reflect.get(React, 'use')`), alongside TanStack Router's `lazyRouteComponent` helper and Zod `.enum`/`.catch` helpers used by `search.ts`. `dexie-react-hooks` has `sideEffects: undefined` in its `package.json`, so Rolldown retains it via the static re-export chain `features/body/index.ts` → `./data` → `@/db` → `db/hooks.ts` → `dexie-react-hooks`. Total remains within the 200 KB budget (6.30 KB headroom).

---

## Numbered Issues (Most Severe First)

### 1. [major] `apps/web/src/features/body/photos/AddPhotoSheet.tsx:35` (& `photos/store.ts:23-39`) — Clearing or leaving the Date field empty persists `day: ''` into IndexedDB `photos` and permanently crashes `/body/photos`

- **What is wrong:** `AddPhotoSheet.tsx:35` checks only `if (day > todayDay())` and never validates `isDay(day)`. When a user clears the `<input type="date">` (or enters an incomplete date, so `day === ''`), `'' > '2026-12-07'` evaluates to `false`. `addPhoto()` writes `{ day: '', ... }` directly to `db.photos` (`putPhoto` does not validate `day`). On the immediate `usePhotos()` re-render, `PhotosPage.tsx:97, 110` calls `photoLabel('', pose, locale)` → `longDate('')` → `dateFromDay('')` (`lib/dates.ts:89`), which throws `RangeError: Invalid calendar day: `. `BodyErrorBoundary` catches it and displays `"Photos couldn't load"`, and because the malformed row is persisted in IndexedDB `photos`, every reload and every `"Try again"` click fails permanently.
- **Evidence:** Live Chromium probe on `/body/photos` cleared `Date` (`fill('')`) and selected `e2e/fixtures/body/before.jpg`:
  ```json
  "emptyDateState": { "dialogStillVisible": false, "errorBoundaryShown": true },
  "errors": ["console: RangeError: Invalid calendar day: ... at PhotosPage"]
  ```
- **Suggested fix:** Validate `if (!isDay(day) || day > todayDay()) { setFailure('day'); return; }` in `AddPhotoSheet.tsx:35` (importing `isDay` from `@/lib/dates`) and guard `if (!isDay(day)) return { ok: false, reason: 'failed' };` in `photos/store.ts:23` before calling `putPhoto`. Add a unit/component regression test in `PhotosPage.test.tsx`.

### 2. [major] `apps/web/src/features/body/WeightTrendCard.tsx:50-75` & `BodyPage.tsx:78-97` — Weight trend chart renders blank X-axis labels, omits excluded weigh-ins from the chart, inverts series styling, and contradicts the history table when only excluded weigh-ins exist

- **What is wrong:**
  1. **Blank X-axis labels:** `WeightTrendCard.tsx:52` passes `xValues` as Unix epoch seconds (`~1.79e9`), but U1's `ChartContainer.tsx:159, 164-168` configures `scales: { x: { time: false } }` and formats ticks as `labels[Math.round(v)] ?? ''` (indexing `0..labels.length-1`). Every tick value `~1.79e9` indexes past `labels`, so the X-axis has zero date labels.
  2. **Excluded points missing from chart and chart data table:** `WeightTrendCard` receives only `trend.points` (which already filters out `excludeFromTrend: true` rows in `weightTrend()`). Excluded weigh-ins are never plotted or marked on the chart (`B7a2-review.md` #4: `"raw points plus the trend line, excluded points marked"`), and `ChartContainer`'s `"Show data table"` toggle omits them and has no `Excluded` column.
  3. **Contradictory empty copy for excluded-only history:** When a user has logged one or more weigh-ins and all are marked `excludeFromTrend: true`, `BodyPage.tsx:78` sees `weighIns.length > 0` and renders `<WeightTrendCard>` with `trend.points.length === 0`, which displays `"No weigh-ins yet. Log one and the trend line will appear here."` (`WeightTrendCard.tsx:64`) directly above a populated `Recent weigh-ins` table.
  4. **Inverted series priority & nested double card:** `WeightTrendCard.tsx:67-70` lists `weight` before `trend`, so the EWMA trend line receives `--chart-2` dashed `[6, 4]` while raw weight takes `--chart-1`, inverting `body.md:22-23` (solid primary `--chart-1` trend line + muted raw dots). In addition, `BodyPage.tsx:95-97` wraps `ChartContainer` (which already renders `<section data-ui="card">`) inside `<Card>`, producing a nested double border.
- **Evidence:** Confirmed visually in `.shots/B7a2/body-weight-1440.png` and `.shots/B7a2/body-weight-390.png` (empty X-axis, dashed trend line, missing `95.0 kg` excluded point, double card frame) and via live Chromium probe (`onlyExcludedState: { saysNoWeighInsYet: true, tableRowCount: 2 }`, `chartInfo.doubleCardWrapped: true`).
- **Suggested fix:** Omit `xValues` in `WeightTrendCard.tsx` so `ChartContainer` uses indices and renders all date labels cleanly (proposing a U1 `ChartContainer` follow-up for time-scaled axes); pass `weighIns` into `WeightTrendCard` so excluded points plot as a separate `pointsOnly` series (`"Excluded"`) and so excluded-only data shows a calm `"All weigh-ins are excluded from your trend."` message instead of `"No weigh-ins yet"`; put `Trend` first so it renders as solid `--chart-1`; and remove the outer `<Card>` around `<WeightTrendCard>` in `BodyPage.tsx:95-97`.

### 3. [major] `apps/web/src/features/body/photos/ComparePanel.tsx:123, 138` — Compare slider `clipPath` is inverted relative to its `"Reveal the right photo"` label

- **What is wrong:** `ComparePanel.tsx:138` labels the slider `"Reveal the right photo"`, while line 123 applies `style={{ clipPath: \`inset(0 0 0 ${reveal}%)\` }}` to the overlaid right `<img>`. In CSS `inset(top right bottom left)`, increasing the left inset clips *away* the right image: at `reveal = 100`, 0% of the right photo is visible (100% left photo); at `reveal = 0`, 100% of the right photo is visible. Dragging or pressing `ArrowRight` / `End` to "Reveal the right photo" actually hides it.
- **Evidence:** Live Chromium probe on `/body/photos` Compare Slider:
  - `End` (`reveal = 100`): `output = "100"`, right `<img>` `style = "clip-path: inset(0px 0px 0px 100%);"` (0% visible).
  - `Home` (`reveal = 0`): `output = "0"`, right `<img>` `style = "clip-path: inset(0px 0px 0px 0%);"` (100% visible).
- **Suggested fix:** Change `ComparePanel.tsx:123` to `style={{ clipPath: \`inset(0 0 0 ${100 - reveal}%)\` }}` (so `0` reveals 0% of the right photo and `100` reveals 100%), format `<SliderOutput>` with `%`, and add an assertion in `body-photos.spec.ts` or `PhotosPage.test.tsx`.

### 4. [major] `apps/web/src/features/body/index.ts:7-8` vs `docs/notes/B7a2.md:46` — `getWeightTrend` is documented as a public export for non-React callers but is omitted from `features/body/index.ts`

- **What is wrong:** `docs/notes/B7a2.md:46` promises `"Also exported: getWeightTrend(db?, calcVersion?) for non-React callers."` Non-React derived caches in downstream features (such as B7c's `tdee` cache compute) cannot import `@/features/body/data` because ESLint enforces imports through `features/body/index.ts` only. However, `apps/web/src/features/body/index.ts:7-8` exports only `useWeightTrend`, `TrendPoint`, and `WeightTrend`.
- **Evidence:** `apps/web/src/features/body/index.ts:7-8`:
  ```ts
  export { useWeightTrend } from './data';
  export type { TrendPoint, WeightTrend } from './data';
  ```
- **Suggested fix:** Export `getWeightTrend` (and `WeightTrendValue` if needed) from `apps/web/src/features/body/index.ts` and verify `npm run check:bundle` remains unchanged (tree-shaken when unused by the entry).

### 5. [major] `apps/web/src/features/body/BodyPage.tsx:41, 70-74` — Trend compute failure leaves `/body` stuck on `LoadingSkeleton` forever instead of showing an error state

- **What is wrong:** `docs/notes/B7a2.md:37-38` states `"the Body screen itself uses useWeightTrendState() to show its error state."` In `BodyPage.tsx:41`, however, `status` is discarded (`const { trend } = useWeightTrendState();`). If `getDerived('weightTrend', ...)` fails with no cached value (`status === 'error'`, `trend === undefined`), `loading = rows === undefined || trend === undefined` (`BodyPage.tsx:70`) stays `true` forever and the user is trapped on `<LoadingSkeleton label="Loading your body data" />` with no error message or retry action.
- **Evidence:** `apps/web/src/features/body/BodyPage.tsx:41, 70-74`.
- **Suggested fix:** Read `const { trend, status } = useWeightTrendState();`, stop treating `status === 'error'` as `loading`, and render `<ErrorState>` (or an inline error banner in the trend slot while keeping recent weigh-ins and measurements usable) with a retry action. Add a unit test in `BodyPage.test.tsx`.

### 6. [minor] `apps/web/src/features/body/**` (13 production files) — Imports `ui/` components through the `@/ui` barrel instead of by file

- **What is wrong:** `_feature-common.md:75` explicitly forbids `@/ui` barrel imports (`"Import ui/ components by file (@/ui/Button), never through the @/ui barrel."`). Thirteen files in `features/body` (`BodyPage.tsx`, `TodayWeightCard.tsx`, `WeightTrendCard.tsx`, `WeighInHistory.tsx`, `MeasurementsPanel.tsx`, `MetricSheet.tsx`, `writes.ts`, `chrome.tsx`, `photos/PhotosPage.tsx`, `photos/AddPhotoSheet.tsx`, `photos/PhotoViewer.tsx`, `photos/ComparePanel.tsx`, `photos/store.ts`) import from `'@/ui'`. Because these files live in lazy chunks, the initial entry budget was unaffected, so this is minor rather than major.
- **Evidence:** `Select-String "from '@/ui'"` across `apps/web/src/features/body/**` matched all 13 files (plus `photos/store.test.ts:4`).
- **Suggested fix:** Replace every `from '@/ui'` with per-file imports (`@/ui/Button`, `@/ui/Card`, `@/ui/Dialog`, `@/ui/Toast`, etc.).

### 7. [minor] `apps/web/src/features/body/BodyPage.tsx:67, 86, 111` & `photos/PhotosPage.tsx:99, 184-193` — Focus does not return to the trigger button when sheets or `PhotoViewer` close

- **What is wrong:** `_feature-common.md:98` requires focus to return to the trigger when a dialog or sheet closes. While the header `"Log weigh-in"` button passes `openerOf(event.target)` (confirmed working), the EmptyState `"Log weigh-in"` (`BodyPage.tsx:86`), `MeasurementsPanel` `"+ Measure"` (`BodyPage.tsx:111`), row Edit (`BodyPage.tsx:67`), and `PhotoViewer` (`PhotosPage.tsx:99, 184-193`) pass `null` or omit `opener`, so closing falls back to `<main>`.
- **Evidence:** Live Chromium probe: closing header `"Log weigh-in"` returned focus to `<BUTTON> Log weigh-in`, whereas closing `"+ Measure"` (`focusAfterMeasureClose.tag === 'MAIN'`) and `PhotoViewer` (`focusAfterViewerClose.tag === 'MAIN'`) landed on `<main>`.
- **Suggested fix:** Capture and pass `openerOf(event.target)` from EmptyState `"Log weigh-in"`, `MeasurementsPanel`'s `onAdd`, and `PhotosPage`'s thumbnail button (storing `{ id, opener }` for `viewing` and forwarding `opener` into `PhotoViewer`'s `<ModalDialog>`).

### 8. [minor] `apps/web/src/features/body/MetricSheet.tsx:257` — `autoFocus` on `TextField` inside `Sheet` triggers React Aria's 600 ms virtual-keyboard wait, hiding the sheet at `opacity: 0` on open (and blanking 4 author screenshots)

- **What is wrong:** Mounting `MetricSheet` with `<TextField autoFocus />` inside `ModalOverlay` causes React Aria's internal `waitForKeyboard` hook (`Dialog-DUYSZgy7.js`, `AbortSignal.timeout(600)`) to see a focused `<input>` with no `visualViewport` resize and keep both `[data-ui="sheet"]` and its overlay at `opacity: 0; clip: rect(0px, 0px, 0px, 0px); clip-path: inset(50%); mask-image: linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0))` for ~600 ms on desktop. Users see a noticeable 600 ms invisible-sheet lag (unlike `AddPhotoSheet`, which has no `autoFocus` and paints in 2 frames), and all 4 of the author's sheet screenshots (`.shots/B7a2/body-{weight,measure}-sheet-{390,1440}.png`) were taken inside that 600 ms window and show no sheet at all.
- **Evidence:** Live Chromium probe inspecting `[role="dialog"]` ancestors 300–500 ms after both `/body?sheet=weight` and clicking `+ Log weigh-in` captured `opacity: "0"` and `clip-path: inset(50%)` on `[data-ui="sheet"]` and its backdrop; verified visually in `.shots/B7a2/body-{weight,measure}-sheet-{390,1440}.png` and reviewer probe `probe-weight-sheet-1440.png`.
- **Suggested fix:** Focus the numeric input via a `useEffect` / `requestAnimationFrame` after modal enter rather than native JSX `autoFocus` (so `ModalOverlay` paints immediately on open while keeping the fast keyboard entry flow), and recapture the 4 sheet screenshots once `opacity === '1'`.

### 9. [minor] `apps/web/src/features/body/WeightTrendCard.tsx:43` & `photos/PhotosPage.tsx:39-40` — Chart range and photo pose/compare filters are not kept in the URL

- **What is wrong:** `_feature-common.md:56` states `"The selected day, tab and filters live in the URL, so reload and back/forward keep them."` `WeightTrendCard.tsx:43` stores `range` (`30d|90d|1y|all`) in local `useState`, and `PhotosPage.tsx:39-40` stores `filter` (`all|front|side|back|other`) and `comparing` in local `useState` (`/body/photos` has no `validateSearch` in `routes.tsx`). Reloading resets them. (Minor because `B7a2.md:36-38` only explicitly specified `{ sheet?: 'weight' | 'measure' }`.)
- **Evidence:** `WeightTrendCard.tsx:43`, `PhotosPage.tsx:39-40`, `routes.tsx:12-16`.
- **Suggested fix:** Add Zod-validated optional `range` to `bodySearchSchema` on `/body` and optional `pose`/`compare` search params on `/body/photos`.

### 10. [minor] `apps/web/src/features/body/MetricSheet.tsx:414, 429` & `navyAssist.ts:35` — Navy estimate drops trailing `.0` (`20%` vs `20.0%`) and `navyEligibility` does not check `heightCm` bounds (100–275 cm)

- **What is wrong:** `B7a2.md:79` and `content.md §2.1` specify 1 decimal (`16.4%`, `20.0%`), but `MetricSheet.tsx:414, 429` format `pct` via `formatForInput(pct, locale)` (which sets only `maximumFractionDigits: 2`, no `minimumFractionDigits: 1`), rendering `20%` for whole-number estimates. Also `navyEligibility` (`navyAssist.ts:35`) checks only `heightCm === null`, not `heightCm < 100 || heightCm > 275`, so an out-of-range profile height still offers the button only to fail after circumferences are entered.
- **Evidence:** `MetricSheet.tsx:414, 429`, `entry.ts:97-101`, `navyAssist.ts:35`.
- **Suggested fix:** Display the estimate and button label using `formatNumber(pct, { minimumFractionDigits: 1, maximumFractionDigits: 1, locale })` (keeping `formatForInput` only when pre-filling the input), and enforce `NAVY_BODY_FAT.heightCm` bounds in `navyEligibility`.

### 11. [minor] `apps/web/src/features/body/writes.ts:45` & `MetricSheet.tsx:274` — Note skips `normalizeText` (NFC) and lacks `NOTE_MAX` (2,000-char) validation

- **What is wrong:** `writes.ts:45` uses `draft.note.trim()` instead of `@castiron/core/schema`'s `normalizeText(draft.note)` (`common.ts:140`, NFC + trim). `MetricSheet.tsx:274` has no `maxLength={NOTE_MAX}` or field validation, so notes over 2,000 characters reject inside `put` and show the generic `"Couldn't save this. Nothing was changed — try again."` banner.
- **Evidence:** `writes.ts:45`, `MetricSheet.tsx:274`, `packages/core/src/schema/common.ts:133, 140-142`.
- **Suggested fix:** Use `normalizeText(draft.note)` in `writes.ts:45` and validate `normalizeText(note).length <= NOTE_MAX` (with a clear field error or `maxLength`) in `MetricSheet.tsx`.

### 12. [nit] `apps/web/src/features/body/entry.ts:112` & `WeighInHistory.tsx:123-128` — Hardcoded `72.5` example in invalid-number error and 390 px number/unit wrap

- **What is wrong:** `entry.ts:112` hardcodes `'Enter a number, like 72.5.'` with a dot even in `de-DE` (where `,` is expected). In `WeighInHistory.tsx:123-128`, the Weight and Trend cells omit `whitespace-nowrap`, wrapping `80.0` and `kg` onto two lines at 390 px (visible in `.shots/B7a2/body-weight-sheet-390.png`).
- **Evidence:** `entry.ts:112`, `.shots/B7a2/body-weight-sheet-390.png`.
- **Suggested fix:** Use `formatForInput(72.5, locale)` in `entryErrorMessage`, and add `whitespace-nowrap` to the Weight and Trend `<td>` elements.

### 13. [nit] `e2e/body-weight.spec.ts:241-243`, `e2e/body-measure.spec.ts:119-121, 161-163`, `e2e/body-photos.spec.ts:181-183` — `disableRules` calls omit the required inline reason comment

- **What is wrong:** `_feature-common.md:125` and `e2e/support/test.ts:126` require an inline comment explaining why an axe rule is disabled. Disabling `['landmark-one-main', 'page-has-heading-one']` while a React Aria modal is open is valid (matching `shell.spec.ts:420-424`), but none of the four call sites includes the reason comment.
- **Suggested fix:** Add a one-line comment at each call site noting that React Aria marks `#root` inert while the sheet is open.

### 14. [nit] `docs/notes/B7a2.md` — Missing required `_feature-common.md` hand-off sections

- **What is wrong:** `_feature-common.md:129, 134-136` asks the hand-off note to include a **story → test table**, the list of screenshots in `.shots/B7a2/`, and **`ui/` candidates, core proposals, and design deviations**. None of those sections appears in `docs/notes/B7a2.md`.
- **Suggested fix:** Add those sections when updating the note after fixes.

---

## Deliverable Checklist & View on Candidates / Deviations

| Deliverable (`B7a2.md`) | Status | Evidence / Notes |
| --- | --- | --- |
| 1. Routes (`/body`, `?sheet=weight\|measure`, `/body/photos`) | Done (see #9 for filter URLs) | `routes.tsx`, `search.ts`, `BodyPage.tsx:48-56` (`replace: true`, unknown dropped) |
| 2. Weigh-ins, outlier prompt, row menu, Undo, read-only `v > known` | Done (see #7, #8, #11) | `MetricSheet.tsx`, `WeighInHistory.tsx`, `writes.ts` |
| 3. Trend cache, `useWeightTrend()`, chart/summary/table, Numbers-light | Partly done (#2, #4, #5) | Cache & `useWeightTrend()` contract match; chart X-axis/excluded points (#2), `getWeightTrend` export (#4), and `BodyPage` error state (#5) need fixes |
| 4. Measurements + `navyBodyFatPct` in `packages/core/src/body/navy.ts` | Done (see #10) | `MeasurementsPanel.tsx`, `navyAssist.ts`, `packages/core/src/body/navy.ts` (100% coverage) |
| 5. Progress photos, EXIF strip, 2048/320 px, quota handling, Compare, Undo | Partly done (#1, #3, #7) | EXIF/GPS strip, rotated EXIF orientation, 25 MB/corrupt/quota guards, 3/5 col grid, labels, Undo all pass; empty-date crash (#1) and inverted slider (#3) need fixes |
| 6. Today card `body.weightTrend` (order 40, `null` in Numbers-light) | Done | `TodayCardEntry.tsx`, `TodayWeightCard.tsx` |
| 7. Contributions (keyless palette commands, quick action, no `moreLinks`) | Done | `features/body/index.ts`, verified on base `8db2ea7` with U1f `keys?: string` |
| 8. Hand-off note `docs/notes/B7a2.md` | Partly done (#4, #14) | `useWeightTrend` contract documented, but `getWeightTrend` export claim is inaccurate (#4) and story→test table / screenshot list / candidates are missing (#14) |

- **`ui/` candidates (not listed by author; reviewer view):**
  - `Sparkline` (`MeasurementsPanel.tsx:197-235`): good candidate to lift to `ui/` when B7b/B7c need inline sparklines.
  - `RouterLink` (`chrome.tsx:56-77`): duplicates `ShellLink` (`app/Shell.tsx:109-137`) because features cannot import `app/`; good candidate to lift into `ui/` or `lib/` so B5–B8 don't each re-implement a modifier-key-aware router anchor.
- **Design deviations (not listed by author; reviewer view):**
  - Desktop `/body` (`BodyPage.tsx`) omits `body.md:45`'s duplicate inline right-pane `+ Log weigh-in` form (using the header `+ Log weigh-in` button) and uses expandable per-kind sparklines (`B7a2.md:66`) rather than clicking a measurement to plot a full chart. Acceptable — `B7a2.md` wins where it differs from `body.md`.
  - `PhotoViewer.tsx` omits `body.md:71`'s pose editor and optional note; acceptable because `B7a2.md:83-98` does not specify editing existing photos and B4a's `PhotoRow` schema has no `note` field.
  - `MetricSheet.tsx:330-442` keeps the Navy button visible when circumferences are unlogged (letting the user type waist/neck/hips inline while pre-filling from latest logs and hiding when profile `equationSex`/`birthYearMonth`/`heightCm` are missing or under 18). Sensible UX; just add the `heightCm` range check (#10).
  - `Shell.test.tsx` scope exception is approved and minimal.

---

## Checked and Fine

- **Navy equations (`packages/core/src/body/navy.ts`):** Independently recomputed in Python (`math.log10`) and verified against `navyBodyFatPct` in Node for male (`16.1066`, `22.7455`, `19.8120`) and female (`28.9359`, `24.5847`) — exact match to 4+ decimals. Verified every `null` edge: `neither`, age `17` vs `18`, height `99.9` / `100` / `275` / `275.1`, circumferences `14.9` / `15` / `300` / `300.1`, `waist <= neck`, missing `hips`, results `< 2` and `> 70`. `"Primary-source constant check pending (KNOWN_ISSUES K6)"` comment is present (`navy.ts:4`).
- **`useWeightTrend()` & derived cache (`data.ts`, `trendCompute.ts`):** Exact `{ points, latest, weeklyRateKg } | undefined` shape (`undefined` only while loading); `BODY_CALC_VERSION` aliases core `CALC_VERSION`; `getDerived('weightTrend', ['bodyMetrics'], BODY_CALC_VERSION, lazyCompute)` reads live weight rows only, converts `lb` via `core/units`, passes `excludeFromTrend` to `weightTrend`, and selects `from` as the latest point with `day <= addDays(latest.day, -7)` (gaps, `< 8` days, 1 weigh-in, and 0 weigh-ins all behave as specified).
- **Outlier threshold, weigh-in speed, locale & units:** Verified live in Chromium at 100 kg trend (`102.9` does not prompt; `103.1` prompts — `max(2.5 kg, 3%)`, never on first weigh-in). Enter submits the weigh-in form (`submittedByEnter: true`). `de-DE` comma decimals (`72,5` saves, edit pre-fills `"72,5"` without grouping, `1.234,5` rejected by plausibility range — note core's `parseDecimal` intentionally accepts valid grouped integers, so `entry.ts`'s plausibility check is what rejects `1.234,5`). Checked all 1-decimal `lb` (`44.0–400.0`) and `in` (`6.0–100.0`) values in Node: zero round-trip conversion drift (`kgToLb(lbToKg(x))` / `cmToIn(inToCm(x))`). Multiple weigh-ins per day, Undo on edit/exclude/delete, read-only `v: 999` rows (`"Update Castiron to edit this"`), and two-tab live sync all verified working.
- **Photo bytes, privacy & memory hygiene:** Verified live with a freshly generated 600×400 EXIF Orientation=6 (90° CW) JPEG carrying GPS coordinates: stored JPEG came out upright (`400×600`), valid JPEG (`FF D8`), zero `0xFFE1` APP1 marker, thumb `213×320`, `outbox` count `0`, and zero photo network requests (only the lazy `trendCompute` JS chunk loaded). File input has `accept="image/*"` and no `capture` attribute. `bitmap.close()` and canvas zeroing (`width = 0; height = 0`) run in `finally` (`image.ts:85-91`). Corrupt file, >25 MB file, and mocked `QuotaExceededError` leave zero rows and show exact spec copy + `/settings/storage` link. Seeded 200 photos into IndexedDB and verified `/body/photos` renders 200 items using only 123-byte `thumb` blobs (never 9,999-byte full blobs) and revokes all 200 object URLs on unmount.
- **Numbers-light & WB-1 wording:** Verified across `/body`, `/body/photos`, Compare, `TodayWeightCard` (returns `null`, no empty card), outlier prompt (`NUMBERS_LIGHT_OUTLIER`, zero digits), and weigh-in toast (`"Weigh-in saved"`, zero digits), while `"Log weigh-in"`, measurements, body fat, and photo grid remain available. Zero WB-1 forbidden words, red alarms, failure streaks, or weight projections.
- **Contributions, console guard, offline, reflow & scope:** Base `8db2ea7` has U1f `keys?: string` (`contributions.ts:72`). All three commands appear in `Mod+K` and are absent from `?`; `"Log weight"` quick action has no `shortcut` and routes to `/body?sheet=weight`; Today card is `body.weightTrend` order 40; no `moreLinks`. All three E2E specs import from `./support/test` with zero `allowedConsoleErrors`. Offline weigh-in save works with `setOffline(true)`. Zero horizontal overflow at 320 px on `/body` and `/body/photos`. Zero imports from `features/onboarding`, `features/targets`, or `dexie`; `e2e/fixtures/body/README.md` records CC0 1.0 licence; only `vitest.config.ts` `body` line, `packages/core/src/body/{navy.ts,navy.test.ts,index.ts}`, and the approved `Shell.test.tsx` edit sit outside `features/body/**` and `e2e/body-*`.

---

## Unverified Items

- **Hodgdon & Beckett (1984) US Navy constants against primary NHRC Report No. 84-29** (`KNOWN_ISSUES` K6): constants match `B7a2.md:73-79` verbatim and carry the K6 comment, but primary-source verification is gated for Q3-4.
- **Real iPhone (iOS Safari / standalone Home Screen PWA) behaviour** (`KNOWN_ISSUES` K5, K30):
  - `<input type="file" accept="image/*">` presenting both Photo Library and Take Photo;
  - IndexedDB `Blob` persistence in real iOS Safari (skipped in Windows Playwright WebKit per K30);
  - 48 MP HEIC/JPEG decode memory and EXIF orientation via `createImageBitmap(..., { imageOrientation: 'from-image' })`;
  - iOS software keyboard (`inputMode="decimal"`, visual viewport inset, and whether React Aria's `waitForKeyboard` behaves differently with a real software keyboard vs desktop #8);
  - Standalone safe areas and Dynamic Type scaling.


---

## Re-review 1

VERDICT: PASS

- **Reviewer:** Gemini 4 Neon (High) (independent family from author Claude Sonnet 5.5 High)
- **Branch / HEAD:** `Kav1n/b7a2-body` at `6913204` (delta `5269000..6913204`, merged integration `c1e8529` via `518cccc` and `3277178`)
- **Summary:** All 5 round-0 major issues and B4c's Zod-free entry-bundle diet are resolved (`0` blockers, `0` majors, `3` minors, `1` nit). Every Body unit and E2E test passes across Chromium, iPhone WebKit and Desktop WebKit (aside from the documented Windows WebKit photo-encode skips). The remaining 3 minors (`MetricSheet` still triggering React Aria's 600 ms invisible-sheet stall via `rAF` input focus, read-side `longDate` guard for corrupt photo rows, and missing story→test table in `docs/notes/B7a2.md`) and 1 nit (chart screenshot canvas timing) do not block merge and have exact fixes below.

### CI, Coverage & Bundle Verification (Fresh `apps/web/dist`)

Deleted `apps/web/dist` and ran every CI stage sequentially on `6913204` with `. .\scripts\env.ps1`, `$env:E2E_PORT = '4952'`, Vitest `--maxWorkers=2`, and Playwright `--workers=2`:

| Stage | Exit | Result |
| --- | ---: | --- |
| `npm run format:check` | 0 | All matched files use Prettier code style |
| `npm run lint` | 0 | Whole-repo ESLint (`--max-warnings 0`) clean |
| `npm run typecheck` | 0 | All workspaces, root `tsconfig.json`, and `e2e/tsconfig.json` clean |
| `npm run test:coverage -- --maxWorkers=2` | 0 | **113 files passed (113)**, **2,374 passed \| 1 skipped (2,375)**, 387.63 s |
| `npm run test:scripts` | 0 | **5 suites, 8 passed, 0 failed** (`scripts/*.test.ts`) |
| `npm run build` | 0 | Clean production + SW build (`22.32 s` + `688 ms` SW; 3,891 modules) |
| `npm run check:bundle` | 0 | **`TOTAL raw 510.34 KB \| gzip 169.67 KB`** (`+4.36 KB` over integration's `165.31 KB`); **`PASS: Within 200 KB gzip budget (30.33 KB headroom).`** |
| `npm run e2e -- --workers=2` (`E2E_PORT=4952`) | 1 | **252 passed, 18 skipped, 3 failed** (`11.5 m`). **100% of Body E2E tests passed** across all 3 projects (16 documented Windows WebKit photo-encode skips + 2 pre-existing `db-perf` WebKit skips). All 3 failures were in non-B7a2 `desktop-webkit` specs under heavy load (K24): `db-liveupdate.spec.ts:45`, `shell.spec.ts:121`, `shell.spec.ts:253` |
| Isolated WebKit rerun (`e2e/db-liveupdate.spec.ts e2e/shell.spec.ts --project=desktop-webkit --workers=1`) | 1 | **16 passed, 2 failed** (`4.2 m`). Both `shell.spec.ts:121` and `shell.spec.ts:253` passed; `shell.spec.ts:80` hit the same WebKit `addBtn` focus timeout, and `db-liveupdate.spec.ts:45` hit the unrelated `catalog.ts` `castiron-data` broadcast race (`posts: 1`, verified `features/body` never broadcasts on `castiron-data`) |
| `npm run audit` | 0 | 4 pre-existing moderate advisories (`glob`/`minimatch`, K20), 0 high/critical |

- **Coverage (fresh v8 report):**
  - `apps/web/src/features/body`: **88.17% statements, 79.13% branches, 83.75% functions, 90.10% lines** (threshold 80% lines — PASS).
  - `apps/web/src/features/body/photos`: **81.25% statements, 79.16% branches, 86.20% functions, 81.52% lines** (PASS).
  - `packages/core/src/body`: **100% statements, 100% branches, 100% functions, 100% lines** (`navy.ts` 100%, 11 tests).
- **Entry-chunk B7a2 module audit (`apps/web/node_modules/.vite/chunk-modules.json`):**
  - Exactly the 4 expected eager B7a2 modules are in the initial-route chunks (2,867 B rendered before minification):
    - `apps/web/src/features/body/TodayCardEntry.tsx` (419 B, in `assets/commands-CK92nMXA.js`)
    - `apps/web/src/features/body/routes.tsx` (609 B, in `assets/commands-CK92nMXA.js`)
    - `apps/web/src/features/body/index.ts` (736 B, in `assets/commands-CK92nMXA.js`)
    - `apps/web/src/features/body/search.ts` (1,103 B, in `assets/search-7OWGOvQf.js`)
  - Zero `node_modules/zod/`, zero `packages/core/src/schema/tables/`, zero `uplot`, zero `data.ts` or `TodayWeightCard.tsx` (`assets/TodayWeightCard-BjvZQ3wV.js` is lazy at 0.57 KB gzip).
- **Merge & scope verification:**
  - `git rev-parse HEAD:apps/web/src/app/Shell.test.tsx` matches `f93b59cf95b9a547ef349fda68c8c92caf7b9983` (exact approved blob `f93b59c`).
  - `git diff 518cccc^2..518cccc` and `git diff 3277178^2..3277178` excluding B7a2 allowed paths and `Shell.test.tsx` are empty — integration (`62b9778`, `c1e8529`, `e64545f`) merged cleanly with zero lost changes and zero out-of-scope edits.
  - `git diff --stat c1e8529...HEAD` touches only `apps/web/src/features/body/**`, `packages/core/src/body/{navy.ts,navy.test.ts,index.ts}`, `e2e/body-*.spec.ts`, `e2e/fixtures/body/**`, `vitest.config.ts`, `docs/notes/B7a2*.md`, and `apps/web/src/app/Shell.test.tsx`.

### Status of All 15 Fix-Round Items

| # | Fix-brief item | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Empty/invalid photo date crashes `/body/photos` | **PARTLY FIXED** | Write-side **FIXED**: `AddPhotoSheet.tsx:41-48` rejects `!isDay(day)` (`"Choose a date for this photo."`) and `day > todayDay()` (`"Pick today or an earlier day."`); `photos/store.ts:26` guards `if (!isDay(day)) return { ok: false, reason: 'failed' };`. Live Chromium probe confirmed empty (`""`) and future (`2099-01-01`) dates show field errors and write `0` rows. Read-side (`text.ts:68-70` `longDate`) is still unguarded against a pre-existing corrupt row with `day: ""` (see New Issue #2 below). |
| 2 | Weight trend chart (X-axis labels, series order, excluded outliers, double card, all-excluded copy) | **FIXED** | `WeightTrendCard.tsx:53-105` omits `xValues`, orders `[Trend, Weight, Excluded?]`, adds an `Excluded` `pointsOnly` series & data-table column, and shows `COPY.allExcluded` (`"All weigh-ins are excluded from your trend..."`) with `canvasCount: 0` when all rows are excluded. `BodyPage.tsx:109-115` removes the outer `<Card>` (`nestedCard: false`). Live Chromium probe at 390 and 1440 confirmed rendered `<canvas>` (`3,155`–`8,012` non-empty pixels), X-axis dates, solid `--chart-1` Trend line, lavender Weight dots, emerald Excluded point at 95 kg, and data-table headers `['Date', 'Trend (kg)', 'Weight (kg)', 'Excluded (kg)']` with `Dec 7 / — / — / 95 kg`. (See Nit #4 on screenshot canvas timing in `.shots/B7a2/`.) |
| 3 | Compare slider `clipPath` direction & `%` output | **FIXED** | `ComparePanel.tsx:124,140` uses `clipPath: inset(0 0 0 ${100 - reveal}%)` and `${state.getThumbValue(0)}%`. Live Chromium probe: initial `50` / `50%` / `inset(0px 0px 0px 50%)`; `Home` → `0` / `0%` / `inset(0px 0px 0px 100%)`; `End` → `100` / `100%` / `inset(0px 0px 0px 0%)`; `ArrowLeft` → `99` / `99%` / `inset(0px 0px 0px 1%)`. |
| 4 | Export `getWeightTrend` from `features/body/index.ts` | **FIXED** | `features/body/index.ts:7-8` exports `getWeightTrend`, `useWeightTrend`, `TrendPoint`, `WeightTrend`, `WeightTrendValue` via lazy dynamic import without pulling `data.ts` or Dexie queries into initial chunks. |
| 5 | `BodyPage` trend error state & retry | **FIXED** | `BodyPage.tsx:28-41,48,82-83,108-122` renders `<ErrorState title="The trend couldn't load" onRetry={onRetryTrend} />` in the trend slot while keeping `WeighInHistory` and `MeasurementsPanel` usable. Verified against `db/derived.ts:140-163`: incrementing `attempt` remounts `BodyContent` with fresh `useDerived` (`failed = null`) and restarts compute. Unit-tested in `BodyPage.test.tsx`. |
| 6 | Replace `@/ui` barrel imports in `features/body/` | **FIXED** | `0` imports from `'@/ui'` remain anywhere under `apps/web/src/features/body/**`. |
| 7 | Focus return on close (`+ Measure`, EmptyState `Log weigh-in`, row `Edit`, `PhotoViewer`) | **FIXED** | `openerOf()` in `chrome.tsx:91-95` wired across `BodyPage`, `WeighInHistory`, `MeasurementsPanel`, `PhotosPage`, `PhotoViewer`. Live Chromium probe verified Escape returns focus to the exact opener element for all 5 paths: `+ Measure`, EmptyState `Log weigh-in` (not header button), weigh-in row `Actions` trigger, measurement row `Actions` trigger, and the clicked photo thumbnail button. |
| 8 | `MetricSheet` 600 ms `opacity: 0` lag on open | **NOT FIXED** | `MetricSheet.tsx:113-123` replaced `autoFocus` with `requestAnimationFrame(() => input.focus())`, which still triggers React Aria's `O = 600` ms `willOpenKeyboard` mask (`opacity: 0; clip-path: inset(50%)` from 88 ms through 670 ms; see New Issue #1 below). Sheet screenshots are opaque only because E2E added `sheetOpaque()` polling. |
| 9 | URL filters (`/body` `range`, `/body/photos` `pose` & `compare`) | **FIXED** | Plain parsers in `search.ts` wired with `replace: true`. Live Chromium probe confirmed hand-edited bogus URLs (`/body?range=bogus&sheet=bogus`, `/body/photos?pose=bogus&compare=maybe&photo=abc`) open cleanly with defaults and zero errors; `/body?range=1y` and `/body/photos?pose=front&compare=true` both survive reload AND navigating away + Back. |
| 10 | Navy 1-decimal formatting & height bounds | **FIXED** | `navyAssist.ts:38-39,52-58` checks `NAVY_BODY_FAT.heightCm` (`[100, 275]`) and formats with `navyPctText` (1 decimal); `MetricSheet.tsx:444,459` uses `navyPctText`. Live Chromium verified `heightCm: 80` hides Navy, `heightCm: 180` shows `"Estimate: 19.8%..."`, and `heightCm: 280` is rejected by schema + guarded in `navyEligibility` unit tests. |
| 11 | `normalizeText` & `NOTE_MAX` | **FIXED** | `writes.ts:45` normalizes notes with `normalizeText`; `MetricSheet.tsx:168-172` rejects `normalizeText(note).length > NOTE_MAX` (`2000`). Live Chromium verified a 2,001-char note shows the `"2,000"` error and keeps the sheet open. |
| 12 | Locale decimal example & `whitespace-nowrap` on weights | **FIXED** | `entry.ts:112` uses `formatNumber(78.4, { minimumFractionDigits: 1, maximumFractionDigits: 1, locale })`; `WeighInHistory.tsx:126,129` sets `whitespace-nowrap` on Weight and Trend cells (`95.0 kg` stays on one line at 390 px). |
| 13 | Comments explaining `disableRules` in E2E | **FIXED** | All 4 `disableRules` calls in `e2e/body-{weight,measure,photos}.spec.ts` explain that React Aria marks `#root` inert while the sheet/dialog is open. |
| 14 | Complete `docs/notes/B7a2.md` | **PARTLY FIXED** | Added Fix round table, CI/coverage/bundle numbers, screenshot list, `ui/` candidates, and design deviations; **story → test table** is still missing (see New Issue #3 below). |
| 15 | Zod-free eager code & B4c entry bundle | **FIXED** | `search.ts` uses plain parsers; eager modules have zero value imports from `@castiron/core/schema`, `zod`, or `@/db`; `check:bundle` passes at **169.67 KB gzip** (30.33 KB headroom). |

### Remaining / New Issues (Most Severe First)

#### 1. [minor] `apps/web/src/features/body/MetricSheet.tsx:113-123` — Replacing `autoFocus` with `requestAnimationFrame(() => input.focus())` still triggers React Aria's 600 ms `opacity: 0` sheet stall, and line 113 contains a stray BEL (`\x07`) control character

- **What is wrong:** `MetricSheet.tsx:115-123` focuses the first visible `<input>` inside a `requestAnimationFrame` on mount to avoid the round-0 `autoFocus` delay. However, React Aria's `useViewportSize` / `willOpenKeyboard` listener (`window.addEventListener('focus', ..., { capture: true })` with `O = 600` in `Dialog-GmFzJ-0t.js`) still intercepts that text-input focus during `ModalOverlay` enter and holds both `ModalOverlay` and `[data-ui="sheet"]` invisible (`opacity: 0; clip: rect(0px, 0px, 0px, 0px); clip-path: inset(50%); mask-image: linear-gradient(...)`) for ~600 ms on every open (click or deep-link). The comment on line 113 also contains a literal ASCII BEL (`\x07`) byte (`\x07utoFocus` instead of `` `autoFocus` ``).
- **Evidence:** Live Chromium timing probe at 1440×900 measuring `[data-ui="sheet"]` and its `ModalOverlay` parent every ~50 ms after click:
  - `AddPhotoSheet` (no mount text-input focus): `opacity: "1"`, `style: ""` immediately at `175 ms`.
  - `MetricSheet` (click `+ Log weigh-in`, click `+ Measure`, and `/body?sheet=weight` deep-link): `opacity: "0"` with `clip-path: inset(50%); mask-image: linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0))` continuously from `88 ms` through `670 ms`, snapping to `opacity: "1"` only at `697–730 ms`. The recaptured sheet screenshots in `.shots/B7a2/` are opaque only because `e2e/body-weight.spec.ts:65` and `e2e/body-measure.spec.ts:58` added `sheetOpaque()` to poll until the 600 ms stall finishes.
- **Suggested fix:** Remove the mount `requestAnimationFrame(...focus())` effect in `MetricSheet.tsx:113-123` so React Aria focuses the `<Dialog>` immediately (matching `AddPhotoSheet`, with zero 600 ms stall), or defer input focus until after `ModalOverlay` has finished entering (`opacity === '1'`). Fix the stray `\x07` byte in the comment on line 113.

#### 2. [minor] `apps/web/src/features/body/text.ts:68-70` — `longDate()` still throws `RangeError` if a pre-existing/corrupt IndexedDB `photos` row has an invalid `day`

- **What is wrong:** Write-side validation in `AddPhotoSheet.tsx:41-48` and `photos/store.ts:26` now prevents creating a photo row with an empty or invalid `day`, but read-side rendering (`PhotosPage.tsx:125,138` → `photoLabel` / `longDate` → `dateFromDay`) does not guard `isDay(day)`. If an existing or externally corrupted `photos` row has `day: ''`, `/body/photos` still throws `RangeError: Invalid calendar day:` and lands on `BodyErrorBoundary` (`"Photos couldn't load"`).
- **Evidence:** Live Chromium probe uploaded one photo, mutated its `day` in IndexedDB `castiron.photos` to `""`, and reloaded `/body/photos`:
  ```text
  mainText: "Photos couldn't load\n\nYour data is still stored on this device. Try again.\n\nTry again"
  consoleError: "RangeError: Invalid calendar day:  at dateFromDay -> longDate -> photoLabel -> PhotosPage"
  ```
- **Suggested fix:** Guard `longDate(day, locale)` in `apps/web/src/features/body/text.ts:68-70` with `if (!isDay(day)) return 'Undated';` (importing `isDay` from `@/lib/dates`) before calling `dateFromDay(day)`, and add a unit test in `logic.test.ts` or `PhotosPage.test.tsx`.

#### 3. [minor] `docs/notes/B7a2.md` — Still missing the story → test table

- **What is wrong:** `docs/task-specs/_feature-common.md` and the fix brief (`b7a2-fix-round.txt:41`) require a story → test table in `docs/notes/B7a2.md`. While the other missing sections (Fix round table, screenshot list, `ui/` candidates, design deviations) were added, no story → test table was included.
- **Evidence:** Inspected `docs/notes/B7a2.md` in full (123 lines); no story → test mapping table appears.
- **Suggested fix:** Add a concise table mapping `[BD-1]`, `[BD-2]`, `[BD-3]`, and `[WB-2]` to their unit (`logic.test.ts`, `BodyPage.test.tsx`, `MetricSheet.test.tsx`, `WeightTrendCard.test.tsx`, `PhotosPage.test.tsx`, `store.test.ts`, `navy.test.ts`) and E2E (`body-weight.spec.ts`, `body-measure.spec.ts`, `body-photos.spec.ts`) files.

#### 4. [nit] `e2e/body-weight.spec.ts:153, 261` (`.shots/B7a2/body-weight-1440.png`, `body-weight-chart-{390,1440}.png`) — Chart screenshots captured before uPlot's dynamic import mounted `<canvas>`

- **What is wrong:** In `.shots/B7a2/`, `body-weight-390.png` shows the complete chart, whereas `body-weight-1440.png`, `body-weight-chart-390.png`, and `body-weight-chart-1440.png` show the legend and `"Show data table"` button with a blank plot area because `shoot()` runs immediately after saving the outlier (`line 153`) or switching to `90D` (`line 261`) without awaiting `[data-ui="chart-canvas"] canvas`.
- **Evidence:** Visually inspected all recaptured screenshots in `.shots/B7a2/` (`body-weight-sheet-{390,1440}.png`, `body-measure-sheet-{390,1440}.png`, `body-photos-add-sheet-{390,1440}.png`, `body-photos-compare-{390,1440}.png`, `body-photos-compare-slider-{390,1440}.png` are all clean and opaque; the 3 chart PNGs above have blank plot areas). Independently captured live Chromium screenshots after awaiting `[data-ui="chart-canvas"] canvas` at 390 and 1440 for both flat and outlier series and confirmed all 4 render cleanly. (Note: on a 6-point series at 1440 px, shared `ui/ChartContainer.tsx:166` rounds fractional uPlot splits so `Dec 2`, `Dec 3`, `Dec 5` repeat twice on the X-axis — outside B7a2 scope.)
- **Suggested fix:** In `e2e/body-weight.spec.ts`, await `page.locator('[data-ui="chart-canvas"] canvas').first().toBeVisible()` before calling `shoot()` for chart screenshots.
