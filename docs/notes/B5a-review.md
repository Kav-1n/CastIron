VERDICT: FIX NEEDED

# B5a — Independent Review (Food diary, add food, food search, water)

- **Branch / HEAD reviewed:** `Kav1n/b5a-food-diary` at `3b9c7a4` (`git diff Kav1n/feat-fitness-nutrition-app...HEAD`, merge base `74d0181`)
- **Author:** `claude-opus-5-5` (`docs/notes/B5a.md`)
- **Reviewer:** `gemini-4-carbon-high` (independent cross-family review)
- **Issue totals:** **2 blockers, 9 majors, 3 minors, 1 nit** (15 issues total)

---

## 1. `npm run ci` and Test Execution Results

All runs used `. .\scripts\env.ps1` and `$env:E2E_PORT = '4955'` on a heavily loaded host (5–6 concurrent CI runs, CPU at 100%).

1. **Full `npm run ci` (`$env:E2E_PORT = '4955'`):**
   - `npm run format:check`: **PASS**
   - `npm run lint` (`eslint . --max-warnings 0`): **PASS**
   - `npm run typecheck` (all workspaces + root + `e2e/tsconfig.json`): **PASS**
   - `npm run test:coverage` (default worker pool under 100% CPU contention): **120/121 files passed** (`2,409 passed, 1 skipped`); 1 failed on known unit timer flake **K28** (`apps/web/src/app/commands.test.tsx > runs Mod+K normally while a g chord is pending`).
2. **Unit & coverage reruns (`--maxWorkers=2` per dispatch guidance):**
   - Single-file rerun `npx vitest run apps/web/src/app/commands.test.tsx --maxWorkers=2`: **14/14 passed** (`2.40s`).
   - Full suite `npx vitest run --coverage --maxWorkers=2`: **121/121 files passed, 2,410 passed, 1 skipped** (`599.39s`).
   - **Coverage (v8):**
     - All files: `95.27%` stmts | `88.21%` branches | `93.94%` funcs | `96.44%` lines
     - `apps/web/src/features/nutrition`: `92.30%` stmts | `89.88%` branches | `88.12%` funcs | `94.58%` lines (above the `80% / 75%` floor in `vitest.config.ts`)
     - `apps/web/src/workers/search.worker.ts`: `92.94%` lines
     - `packages/core/src/nutrition`: `97.86%` stmts | `93.45%` branches | `100%` funcs | `99.30%` lines (`serving.ts` `100%` lines, `usage.ts` `100%` lines)
3. **Production build & initial-route bundle check (`npm run build; npm run check:bundle`):**
   ```text
   Initial-route JS bundle (gzip budget: 200 KB):
     assets/index-DjvQ5gLa.js              raw  624.03 KB | gzip  195.19 KB
     assets/rolldown-runtime-BLXQ4ufn.js   raw    0.76 KB | gzip    0.44 KB
     TOTAL                                 raw  624.79 KB | gzip  195.63 KB
   PASS (4.37 KB headroom).
   ```
4. **Playwright E2E (`npm run e2e`, `$env:E2E_PORT = '4955'`):**
   - **6-worker run under heavy host load:** `142 passed, 6 skipped, 5 failed` (`4.2m`):
     - `desktop-chromium`: **51/51 passed** (`0` failures), including `e2e/shell.spec.ts:411` (`axe clean with Command Palette open (dark)`).
     - `nutrition-search-perf.spec.ts` (`desktop-chromium`, §16 benchmark):
       - **13,600 synthetic foods, 240 mixed queries:** `buildMs: 232`, `p50Ms: 5.60 ms`, `p95Ms: 16.80 ms` (`< 50 ms` budget), `maxMs: 34.40 ms`, `meanMs: 6.74 ms`.
       - **Served fixture catalog bundle (200 foods):** `buildMs: 11.90 ms`, `p50Ms: 0.10 ms`, `p95Ms: 0.30 ms`, `maxMs: 1.10 ms`.
     - `desktop-webkit`: `48/49 passed`; 1 failure in `e2e/shell.spec.ts:329` (pre-known cancelled boot fetch).
     - `iphone-webkit`: `43/47 passed`; 4 load timeouts (`e2e/db-csp.spec.ts:126` and `e2e/nutrition-diary.spec.ts` lines `46`, `92`, `112`).
   - **Single-worker WebKit reruns (`--workers=1`):**
     `npx playwright test e2e/nutrition-diary.spec.ts e2e/db-csp.spec.ts --project=iphone-webkit --workers=1` → **7/7 passed (`59.2s`)**.
5. **Dependency audit (`npm run audit`):** **Exit 0** (`0` high/critical; 4 pre-existing moderate `glob`/`minimatch` dev-tooling advisories tracked under K20).

**Non-B5a WebKit timeouts under load:** In the 6-worker E2E run, `e2e/db-csp.spec.ts:126` (`iphone-webkit`, 30 s test timeout under CPU contention; passed in `7.2s` at `--workers=1`) and `e2e/shell.spec.ts:329` (`desktop-webkit`, `pageerror: Fetch API cannot load http://localhost:4955/data/exercises.5e0eec65f8a7.json due to access control checks` when `page.goto` cancels `main.tsx`'s boot catalog fetch) failed in files B5a does not touch. Verified in `NutritionCard.tsx` and `WaterCard.tsx` that B5a starts **zero** extra `/data/` or network fetches when `/today` loads, so B5a does not make `shell.spec.ts:329` more likely.

---

## 2. Numbered Issues (Most Severe First)

### 1. [blocker] 24-hour clock inputs use `inputMode="numeric"`, trapping iPhone users without a `:` or `.` key
- **Where:** `apps/web/src/features/nutrition/diary/EntryEditSheet.tsx:44-53,105-115` and `apps/web/src/features/nutrition/settings/DiarySettingsSection.tsx:27,90-102`
- **What is wrong:** Both clock fields set `inputMode="numeric"` while requiring a colon (or dot in `EntryEditSheet`) to validate:
  - `EntryEditSheet.tsx:108` (`Time`) validates with `parseClock` (`/^\s*(\d{1,2})[:.](\d{2})\s*$/` at `:47`).
  - `DiarySettingsSection.tsx:93` (`Starts at`) validates with `TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/` at `:27`.
  On iOS Safari and installed Home Screen PWAs, `inputMode="numeric"` opens the 10-key integer pad (`0–9` and Backspace only — no `:`, no `.`, and no keyboard switcher). Once an iPhone user clears or edits `Time` or `Starts at`, they cannot type a valid time and cannot save.
- **Evidence:**
  - `EntryEditSheet.tsx:105-109`: `<TextField label="Time" description="24-hour, for example 13:30" inputMode="numeric" value={details.time} ... />`
  - `DiarySettingsSection.tsx:90-95`: `<TextField label="Starts at" value={time} inputMode="numeric" maxLength={5} ... />`
  - Live check: `parseClock("0830")` returns `null` (`TIME_ERROR_TEXT`: `"Enter a 24-hour time, for example 08:30 or 19:45."`), and `TIME_RE.test("0730")` returns `false` (`SECTION_TIME_ERROR`).
- **Suggested fix:** Remove `inputMode="numeric"` (either omit `inputMode` so the standard iOS keyboard with `:` appears, or use a native `<input type="time">` with accessible styling), **and** accept 3- or 4-digit bare clock input (`730` → `07:30`, `1330` → `13:30`) in both `parseClock` and `DiarySettingsSection`, formatting to `HH:MM` on blur.

### 2. [blocker] Live axe `heading-order` violations on `ServingPicker` and `/settings/diary` at `390×844`
- **Where:** `apps/web/src/features/nutrition/add/ServingPicker.tsx:58`, `apps/web/src/features/nutrition/add/AddFoodPage.tsx:571`, and `apps/web/src/features/nutrition/settings/DiarySettingsSection.tsx:167,238,264`
- **What is wrong:** WCAG 2.2 AA / project quality bar (`_feature-common.md` §8) requires zero axe violations at both `390×844` and `1440×900`. Both screens skip `<h2>` (`<h1>` → `<h3>`) at `390×844`:
  1. On iPhone (`390×844`), `AddFoodPage.tsx:571` renders `<h1>Add to Lunch</h1>` (`const HeadingTag = isDesktop ? 'h2' : 'h1'`), and opening a food renders `ServingPicker.tsx:58` `<h3 className="...">{food.name}</h3>` with no `<h2>` on the page.
  2. On iPhone (`390×844`), `SettingsHost.tsx` renders `<h1>Diary</h1>` on `/settings/diary` (whereas desktop renders `<h1>Settings</h1>` + `<h2>Diary</h2>`), and `DiarySettingsSection.tsx:167,238,264` hard-codes `<h3>View</h3>`, `<h3>Sections</h3>`, and `<h3>Water presets</h3>`.
- **Evidence:** Live Playwright + `@axe-core/playwright` probe against the production build at `390×844` (`.shots/B5a-review/serving-picker-390x844.png`, `.shots/B5a-review/settings-diary-390x844.png`):
  - `serving-picker-390x844: heading-order (moderate) - Heading levels should only increase by one`
  - `settings-diary-390x844: heading-order (moderate) - Heading levels should only increase by one`
  - Neither screen was covered by an E2E axe check at `390×844` (`ServingPicker` has no E2E test at all, and `/settings/diary` has no E2E test).
- **Suggested fix:** Give `ServingPicker` a `headingLevel?: 2 | 3` prop (passing `isDesktop ? 3 : 2` from `AddFoodPage`, defaulting to `2`), and in `DiarySettingsSection` switch `HeadingTag` with `useMediaQuery(DESKTOP_QUERY) ? 'h3' : 'h2'`. Add `390×844` + `1440×900` E2E axe assertions for both screens.

### 3. [major] `lazy.tsx` + `lazyChunk.ts` (`quietChunk`): ErrorBoundary "Try again" never retries a failed chunk, and `beforeunload` / BFCache can leave cards pending forever
- **Where:** `apps/web/src/features/nutrition/lazy.tsx:9-11` and `apps/web/src/features/nutrition/lazyChunk.ts:19-28,31-43`
- **What is wrong:** Three defects in how `quietChunk` interacts with `React.lazy` and browser lifecycle events:
  1. **Retry is broken after a real chunk failure:** `NutritionCardChunk`, `WaterCardChunk`, and `DiarySettingsChunk` (`lazy.tsx:9-11`) are module-level `React.lazy(...)` singletons. In React 19 (`lazyInitializer`), once the factory promise rejects (after `CHUNK_FAILURE_GRACE_MS` = 1.5 s when offline after a deploy), React sets `payload._status = 2` (`Rejected`) and caches `payload._result = error`. When the user reconnects and presses **"Try again"** on `CardErrorBoundary` (`ui/ErrorBoundary.tsx:106`), `CardErrorBoundary` only resets `this.state = { error: null }`; React re-renders `<NutritionCardChunk />`, sees `_status === 2`, and **immediately re-throws the cached error without calling `quietChunk` or `import(...)` again**.
  2. **`beforeunload` without navigation poisons `leaving = true` for the rest of the session:** `lazyChunk.ts:22` attaches `window.addEventListener('beforeunload', leave)`, setting `leaving = true`, while only `pageshow` (`:25-27`) resets `leaving = false`. If `beforeunload` fires without unloading the document (user cancels a `beforeunload` prompt, triggers an `<a download>` export, or opens a custom protocol link), `pageshow` never fires. Any later chunk download failure sees `leaving === true` at `:39` and **stays pending forever** on `<LoadingSkeleton>` while the page is actively in use.
  3. **BFCache restore after the 1.5 s timer orphans `React.lazy` in Pending state forever:** If `pagehide` fires while a chunk import fails, `setTimeout` runs while `leaving === true` and drops `reject` (`if (!leaving) reject(...)` at `:39`). When the user navigates back and `pageshow` restores the page from BFCache, `leaving` flips back to `false`, but `React.lazy` already cached that unresolved Promise (`_status = 0`), leaving the card stuck on `<LoadingSkeleton>` forever.
- **Evidence:** Direct inspection of `lazyChunk.ts:16-43`, `lazy.tsx:9-11`, `ui/ErrorBoundary.tsx:78-115`, and React 19's `lazyInitializer` in `node_modules/react/cjs/react.development.js`.
- **Suggested fix:**
  1. Remove the `beforeunload` listener; rely on `pagehide` (`leaving = true`) and `pageshow` (`leaving = false`).
  2. In `quietChunk`, instead of dropping `reject` when `leaving` is true, store pending `{ reject, error }` callbacks in a `Set` and flush them inside the `pageshow` handler if the page is restored from BFCache.
  3. Wrap `React.lazy` in a retryable helper (or clear/recreate the `lazy(...)` component inside `.catch(...)` before rejecting) so clicking **"Try again"** in `CardErrorBoundary` triggers a fresh network `import(...)`.

### 4. [major] `returnTo.ts` top-level `z.unknown()` call keeps `zod` pinned in the initial-route entry chunk, blocking B4c's bundle diet
- **Where:** `apps/web/src/features/nutrition/returnTo.ts:6,33-36` and `apps/web/src/features/nutrition/routes.tsx:23`
- **What is wrong:** `routes.tsx` is eagerly imported by the initial route (`features/nutrition/index.ts` → `app/contributions.ts`) and carefully avoids Zod for its own search parsers (`routes.tsx:58-75`) per `app/README.md:73`. However, `routes.tsx:23` statically imports `{ safeReturnTo } from './returnTo'`, and `returnTo.ts` imports `{ z } from '@castiron/core/schema'` at line 6 and evaluates `export const returnToSearchField = z.unknown().optional().transform(...)` at module top level (`:33-36`). Because method-chained `z.unknown()...` calls are not pure-annotated, Rolldown retains the `z` import and `returnToSearchField` inside the initial entry bundle! B4c (in flight, moving `zod` and table schemas out of the initial route without touching `apps/web/src/features/**`) will be unable to tree-shake `zod` (~24.5 KB gzip) out of the entry chunk as long as `routes.tsx` reaches `z` via `returnTo.ts`.
- **Evidence:** Verified directly in `apps/web/dist/assets/index-DjvQ5gLa.js` (byte offset `605640`, right after `safeReturnTo`):
  ```js
  const xh=/[\s\u0000-\u001f\u007f-\u009f]/u;function Bb(e){return typeof e!=`string`||e.length>512||!e.startsWith(`/food/`)||e.includes(`//`)||e.includes(`\\`)||xh.test(e)?null:e}lf().optional().transform(e=>Bb(e)??void 0);
  ```
  Here `lf` is `z.unknown` from `zod`. Even though nothing calls `returnToSearchField`, the top-level expression stays live in `index-*.js` and anchors `zod` in the entry chunk.
- **Suggested fix:** Make `returnTo.ts` zero-dependency (`RETURN_TO_MAX` and `safeReturnTo` only), and either move `returnToSearchField` to `returnToSchema.ts` (imported only by lazy B5b route components / search schemas, or exported via a lazy getter / factory `returnToField(z)`).

### 5. [major] Desktop `SplitPane` (`AddFoodPage`) ignores URL `?section=` and `?q=` changes while mounted, logging into the stale meal section
- **Where:** `apps/web/src/features/nutrition/add/AddFoodPage.tsx:197,481-486,501-509` and `apps/web/src/features/nutrition/diary/DiaryPage.tsx:465-472`
- **What is wrong:**
  1. **Stale `sectionId` on desktop `SplitPane`:** `AddFoodPage.tsx:484-486` freezes `sectionId` on mount (`const [sectionId] = useState<string | null>(() => askedSection ?? ...)`) and `DiaryPage.tsx:466` keys the secondary pane only by `day` (`<DiaryErrorBoundary key={day}><Outlet /></DiaryErrorBoundary>`). On desktop (`>= 1024px`), both the diary sections list (left pane) and `AddFoodPage` (right pane) are visible simultaneously. When the user clicks `Add food` on **Breakfast**, the right pane mounts with `sectionId = Breakfast`. When the user then clicks `Add food` on **Dinner** in the left pane, the URL updates to `/food/<day>/add?section=<dinnerId>`, **but the right pane stays `"Add to Breakfast"` and every `+` tap logs into Breakfast instead of Dinner**.
  2. **`?q=` is read once and wiped on tab change:** `SearchTab` (`AddFoodPage.tsx:197`) reads `initialQuery` only via `useState(initialQuery)`, never writes `q` to the URL on search input (so reload or back/forward loses the query, violating `_feature-common.md` §5), and `setTab` (`:501-508`) omits `search.q` when constructing `URLSearchParams`.
- **Evidence:** Live-reproduced in Playwright at `1440×900` against the production build:
  - Clicked `getByRole('button', { name: 'Add food to Breakfast' })` → right pane `h2`: `"Add to Breakfast"`.
  - Clicked `getByRole('button', { name: 'Add food to Dinner' })` → `page.url()` became `http://localhost:4955/food/2026-12-07/add?section=00000000-0000-4000-8000-000000000103`, while right pane `h2` remained `"Add to Breakfast"`.
- **Suggested fix:** Derive or sync `sectionId` from `askedSection` whenever `search.section` changes (and reset `picking` when `search.section` changes), sync `q` to/from `search.q` (debounced `navigate({ replace: true })`), and preserve `q` in `setTab` when appropriate.

### 6. [major] `DiaryPage`, `MicrosSheet`, and `NutritionCard` build a second daily aggregation instead of reading B4a's `nutritionDaily`
- **Where:** `apps/web/src/features/nutrition/diary/DiaryPage.tsx:122,274,418`, `apps/web/src/features/nutrition/today/NutritionCard.tsx:18,43`, `apps/web/src/features/nutrition/format.ts:130-154`, and `apps/web/src/features/nutrition/diary/micros.ts:163-196`
- **What is wrong:** `B5a.md` Deliverable 12 (`:115-116`) and `B5a-review.md` Focus item 4 (`:25-26`) explicitly require:
  > *"`nutritionDaily` is B4a's (`getNutritionDaily` / `useNutritionDaily` in `db/index.ts`): use it for the day totals, the micronutrient drawer and the Today card, and don't build a second one."*
  Instead:
  - `NutritionCard.tsx:18,43` does not call `useNutritionDaily` at all; it queries raw `diaryEntries` via `useRecordsByIndex('diaryEntries', 'day', today)` and aggregates them locally with `summarize(list)`.
  - `DiaryPage.tsx:122,274,418` calls `useNutritionDaily(day, day)` **only** for `dailyRows?.[0]?.completeness`, discarding `.nutrients`, `.entryCount`, and `.waterMl`, and recomputes day totals via `summarize(list)` and micronutrients via `microRows(list, ...)`.
  - Worse, `format.ts:133` (`sumNutrient`) only checks `if (value === undefined) continue` and accumulates `total += value` without core's `nutrientAmount` guard (`typeof raw === 'number' && Number.isFinite(raw) && raw >= 0`, used by B4a's `nutritionDaily.ts:134`), creating a silent divergence risk between `/today` / `/food` and B7b/B7c charts/TDEE (which read `nutritionDaily`).
- **Evidence:** Direct code inspection of `NutritionCard.tsx:18-48`, `DiaryPage.tsx:121-125,274,418`, and `format.ts:130-154`.
- **Suggested fix:** Drive `NutritionCard` (`nutrients`, `entryCount`) and `DiaryPage` day-header totals from `useNutritionDaily(day, day)` (`dailyRows?.[0]`). Keep `summarize` strictly for per-section headers in `EntryList` (delegating value validation to core), and read micronutrient sums from `nutritionDaily.nutrients` (using `diaryEntries` only if per-entry missing-count granularity isn't exposed on `NutritionDailyRow`, or align both).

### 7. [major] Quick Add non-blocking warnings are hidden while typing and block `Add` on the first submit
- **Where:** `apps/web/src/features/nutrition/add/QuickAddForm.tsx:74-79,88-96,158-162,199-203`
- **What is wrong:** `B5a.md` Deliverable 5 (`:68-70`), `B5a-review.md` Focus item 2 (`:18-19`), and `docs/design/screens/food.md:147` specify:
  - *"Show the warnings and errors with D1's copy; **a warning never blocks Add**."* (`B5a.md:69-70`)
  - *"Non-blocking warnings (standard mode only; inline under `Energy`, `aria-live="polite"`, `Add` stays enabled)"* (`food.md:147`)
  Instead, `QuickAddForm.tsx` hides `result.warningText` while typing (`const warningShown = warnedFor === draft && result.ok && result.warningText !== null` at `:79`) and **intercepts and aborts the first submit** at `:92-95`:
  ```ts
  if (result.warningText !== null && warnedFor !== draft) {
    setWarnedFor(draft);
    return;
  }
  ```
  It then shows a bottom `<Banner variant="warning">` and relabels the button to `Add as typed`, forcing a second tap/submit and breaking both `"a warning never blocks Add"` and D1's 2-interaction Quick Add target (`design/README.md` §3).
- **Evidence:** Live-reproduced in Playwright on `/food/2026-12-07/add?tab=quick`: typed `Energy = 0`, `Protein = 25` → `warningVisibleBeforeClick: false`; clicked `Add to Lunch` → `entriesInDbAfterFirstClick: 0`, button relabeled to `"Add as typed"`, warning banner appeared at the bottom of the form.
- **Suggested fix:** Remove `warnedFor` and the early-return gate in `submit()`. Render `result.warningText` live inline beneath the `Energy` field inside an `aria-live="polite"` helper/note whenever `!numbersLight && result.ok && result.warningText !== null`, while allowing `Add to {where}` to save on the first press.

### 8. [major] Multi-Add lives on `tab=search` instead of a `Quick Add | Multi-Add` toggle on `tab=quick` (breaking `food.md` Route 3 and `B5c`), and `DiaryRoute` wraps `/scan` in desktop `SplitPane`
- **Where:** `apps/web/src/features/nutrition/add/AddFoodPage.tsx:248-256,603-618,664-675` and `apps/web/src/features/nutrition/diary/DiaryPage.tsx:465-474`
- **What is wrong:**
  1. **Wrong tab & broken `B5c` seam for Multi-Add:** `docs/design/screens/food.md:140` (`Tab: quick`) places a `Quick Add | Multi-Add` segmented toggle at the top of `tab=quick`. `docs/task-specs/B5c.md:308-313` depends on this exact layout: it adds an `Ask AI` button at the end of the `Quick Add | Multi-Add` toggle row on `tab=quick`, and on paste/import navigates to `/food/$day/add?section=<id>&tab=quick` with router state `{ quickMode: 'multi' }` to render `MultiAddReview`. In `AddFoodPage.tsx:664-675`, `TabPanel id="quick"` renders `<QuickAddForm>` alone with no toggle, while Multi-Add is only reachable from an `"Add several at once"` button inside `SearchTab` (`:248-255`) using component-local `const [multi, setMulti] = useState(false)` that hijacks the whole `AddFoodPage` body (`:603-618`).
  2. **Desktop `SplitPane` wraps future modal child routes (`/scan`, `/ask-ai`):** `DiaryPage.tsx:459-473` checks `const hasChild = matches.some((m) => m.fullPath !== '/food/$day' && m.fullPath.startsWith('/food/$day/'))` and, on desktop (`isDesktop`), renders `<SplitPane secondary={<DiaryErrorBoundary key={day}><Outlet /></DiaryErrorBoundary>} />` for **every** child of `/food/$day`. `B5b-1` adds `/food/$day/scan` as a `ModalDialog` child in `DAY_CHILD_ROUTES` and is forbidden from editing `DiaryPage.tsx` (`B5b-1.md:49`); on desktop, `/food/$day/scan` will open an empty 420 px secondary column beside the diary behind the scanner modal.
- **Evidence:** `AddFoodPage.tsx:248-256,603-618,664-675` vs `docs/design/screens/food.md:140-175` and `docs/task-specs/B5c.md:35-36,308-313`; `DiaryPage.tsx:459-474` vs `docs/task-specs/B5b-1.md:49,64`.
- **Suggested fix:** Put a `SegmentedControl` (`Quick Add` | `Multi-Add`) at the top of `TabPanel id="quick"` (keeping optional shortcut button from `SearchTab` that switches to `tab=quick` in `multi` mode, and honoring router state / search param `mode=multi` for `B5c`), and in `DiaryRoute` check `matches.some((m) => m.fullPath === '/food/$day/add')` before activating `SplitPane` so modal children (`/scan`, `/ask-ai`) render over the single-column diary.

### 9. [major] Smart Recents (`FD-10`) keeps catalog foods removed by a newer catalog release, and `FoodUsage['latest']` drops density fields
- **Where:** `apps/web/src/features/nutrition/usage.ts:86-107`, `packages/core/src/nutrition/usage.ts:34-41,94-99`, and `e2e/fixtures/nutrition/records.ts:15,29`
- **What is wrong:**
  1. **Removed catalog foods are never omitted:** `B5a.md` Deliverable 10 (`:94-95`) and `B5a-review.md` Focus item 6 (`:34-35`) state:
     > *"A food that a newer catalog release removed no longer resolves: leave it out of recent and frequent, and never fail on it."*
     In `features/nutrition/usage.ts:103-107`:
     ```ts
     usda.forEach((row, index) => {
       const food = catalogRows[index];
       const loggable = food ? catalogLoggable(food) : snapshotLoggable(row.latest);
       if (loggable) resolved.set(row.foodKey, loggable);
     });
     ```
     Because `snapshotLoggable(row.latest)` always succeeds for a past diary entry, **any `usda:*` food missing from `catalogFoods` permanently stays in `Recent` and `Frequent` even after `catalogStatus === 'ready'`**! Even `e2e/fixtures/nutrition/records.ts:15,29` (`OATS = food({ foodKey: 'usda:9900001' })`, `YOGURT = food({ foodKey: 'usda:9900002' })`) uses non-existent catalog IDs that only pass `nutrition-today.spec.ts` because of this unconditional fallback.
  2. **Cross-unit density lost on `FoodUsage['latest']`:** `packages/core/src/nutrition/usage.ts:37-40,94-99` strips `qty`, `unit`, and `resolvedQty` when storing `latest` on `FoodUsage`. When `snapshotLoggable(row.latest)` runs (`serving.ts:311` calls `snapshotDensity(snapshot)` which requires `snapshot.unit`, `snapshot.qty`, and `snapshot.resolvedQty`), `gPerMl` always resolves to `null`, breaking `ml` / `fl oz` serving options when re-opening a barcode/OFF food (`upc:*` / `off:*`) from `Recent` or `Frequent`.
- **Evidence:** Live-reproduced in Playwright: seeded a diary entry for `usda:9900001` (`Rolled oats`, absent from the 200-food catalog bundle), waited for `catalogStatus === 'ready'`, opened `/food/2026-12-07/add?tab=recent` → `"Rolled oats"` rendered in `Recent foods` instead of being omitted.
- **Suggested fix:** Check `getCatalogStatus().status` in `resolveUsage`: allow the `snapshotLoggable(row.latest)` fallback for `usda:*` **only** while `status === 'loading'`; once `status === 'ready'`, omit any `usda:*` row where `catalogRows[index]` is `undefined`. Preserve `qty`, `unit`, and `resolvedQty` on `FoodUsage['latest']`, and update `e2e/fixtures/nutrition/records.ts` (`OATS`, `YOGURT`) to use real fixture catalog `fdcId`s (e.g. `usda:171287` / `usda:173944`) or seeded `customFoods`.

### 10. [major] Search client/UI inverts cancellation vs worker failure, and `search.worker.ts` `syncCached` ignores `foodCache` unless already in `usage`
- **Where:** `apps/web/src/features/nutrition/add/AddFoodPage.tsx:210-225`, `apps/web/src/features/nutrition/search/client.ts:91-122`, and `apps/web/src/workers/search.worker.ts:359-378`
- **What is wrong:**
  1. **Cancellation vs failure is inverted between `client.ts` and `AddFoodPage.tsx`:**
     - In `search/client.ts:111-122`, `client.search()` **never rejects**: when the worker crashes or is unavailable, `guarded(...)` sets `failed = true` and returns the fallback `{ query, hits: [], total: 0 }`; `client.search()` returns `null` **only** when a newer `client.search()` call bumped `sequence` (`token !== sequence` — i.e., stale-query cancellation!).
     - In `AddFoodPage.tsx:214-225`, `.then((next) => { if (!next) { setFailed(true); return; } ... setFailed(false); ... })` treats `next === null` (a normal cancelled stale query, e.g. if `RowSearch` or another caller invokes the shared `getSearchClient().search()`) as a worker failure (`"Search isn't available right now. Recent, Mine and Quick still work."`), while an actual crashed worker (`next = { query, hits: [], total: 0 }`, `getSearchClient().failed === true`) sets `setFailed(false)` and misleads the user with `"No local matches for '...'"`! (`AddFoodPage.test.tsx:236` hid this by mocking `searchMock.mockRejectedValue(new Error('worker crashed'))`, which the real `createSearchClient` never does.)
  2. **`search.worker.ts` `syncCached()` does not index `foodCache` properly:**
     - `B5a.md` Deliverable 11 (`:108-110`), `B5a-review.md` Focus items 5 & 13 (`:29,59-60`), and `B5b-1.md:187,194-196` require indexing `foodCache` via `db/read/*` and re-indexing on `castiron-data` `tables: ['foodCache']` messages (including when `B5b-1` caches an OFF/UPC hit on scan/selection and when `clearFoodCache` wipes the cache).
     - Instead, `syncCached()` (`search.worker.ts:360-378`) only iterates `Object.keys(this.usage)` (populated from the last 90 days of `diaryEntries` pushed by the main thread): (a) any `foodCache` item written before logging is invisible to search; (b) `off:*` keys never even call `this.source.getFoodCache(key)` (`if (key.startsWith('upc:'))` at `:367`); and (c) after `clearFoodCache()` runs and broadcasts `tables: ['foodCache']`, `getFoodCache` returns `undefined` and `:371` falls right back to `snapshotLoggable(usage.latest)`, keeping cleared cache rows in the search index!
- **Evidence:** Direct inspection of `client.ts:91-122`, `AddFoodPage.tsx:210-225`, `AddFoodPage.test.tsx:235-245`, and `search.worker.ts:359-378` (plus `db/read/foods.ts`, which currently exposes `getFoodCache` / `getFoodCacheByGtin` without `listFoodCache`).
- **Suggested fix:**
  1. In `AddFoodPage.tsx` (and `RowSearch.tsx`), treat `next === null` as a silent cancellation (`return;`), and check `getSearchClient().failed` to set `failed = true`. Update `AddFoodPage.test.tsx` to test with a real `createSearchClient` whose worker factory throws/errors.
  2. For `foodCache`: coordinate a tiny `listFoodCache()` read helper in `db/read/foods.ts` (or ask the coordinator per dispatch rules), index both `upc` and `off` `CachedFoodPayload` variants directly from `foodCache` rows (`!expired`), and drop `cached` index entries when `foodCache` is cleared instead of resurrecting them from `this.usage`.

### 11. [major] Missing E2E tests for Must stories `NU-3`, `NU-2` (edit), `FD-1`, `FD-2`, and `WB-2`, plus missing `.shots/B5a/` screenshots and `story → test` table
- **Where:** `e2e/nutrition-diary.spec.ts:174`, `e2e/nutrition-add.spec.ts`, `e2e/nutrition-today.spec.ts`, `e2e/nutrition-search-perf.spec.ts:15`, and `docs/notes/B5a.md`
- **What is wrong:** `_feature-common.md` (`:104-106`, `:123-130`) requires:
  - At least one Playwright E2E test per **Must** story in scope at both `390×844` and `1440×900` (which runs on Chromium + WebKit).
  - Screenshots of each screen at `390×844` and `1440×900` saved in gitignored `.shots/B5a/` and visually inspected.
  - A `story → test` table in `docs/notes/B5a.md`.
  Actual gaps found:
  1. **`NU-3` (Copy day/meal — Must) has zero E2E tests:** `e2e/nutrition-diary.spec.ts:174` is titled `'[NU-3] delete shows an Undo toast...'`, which tests `NU-2` entry deletion, **not** `NU-3` copying yesterday/another day/section!
  2. **`NU-2` (Edit entry — Must) has no E2E test for editing:** only deleting an entry is tested in E2E; `EntryEditSheet` is never opened in E2E (which helped hide Issue 1).
  3. **`FD-1` (Offline search UI — Must) & `FD-2` (Serving picker — Must) have zero UI E2E tests:** `nutrition-search-perf.spec.ts:15` (mislabeled `'[NU-2] 13,600 synthetic foods...'`) instantiates `FoodSearchEngine` directly on the main thread via `/__perf/search.html` and skips WebKit; no E2E test ever types into the `Search` tab against the real Comlink Web Worker or opens `ServingPicker` (which hid Issues 2, 5, and 10a!).
  4. **`WB-2` (Numbers-light — Must) has zero E2E tests** (`_feature-common.md:106` explicitly requires an E2E test for Numbers-light when energy is displayed).
  5. `.shots/B5a/` did not exist in the worktree, and `docs/notes/B5a.md` omitted the `story → test` table.
- **Evidence:** Grepped all test titles across `e2e/nutrition-*.spec.ts` (7 tests total across `diary`, `add`, `today`, plus 2Chromium-only perf benchmarks in `search-perf`), checked `.shots/`, and read `docs/notes/B5a.md:1-194`.
- **Suggested fix:** Add E2E flows covering `NU-3` (Copy yesterday + Undo), `NU-2` (`EntryEditSheet` serving/section edit), `FD-1` + `FD-2` (real worker search → tap row → `ServingPicker` unit change + live preview + axe at `390×844` and `1440×900`), and `WB-2` (Numbers-light across `/today`, `/food/$day`, and `/food/$day/add?tab=quick`), capture `.shots/B5a/`, and include the `story → test` table in `docs/notes/B5a.md`.

### 12. [minor] Pre-filled number fields round decimals (mutating entries on re-save), Timeline Quick-Add edits move entries into Breakfast, and single-separator grouping parses as 1,000×
- **Where:** `apps/web/src/features/nutrition/diary/EntryEditSheet.tsx:70-71,325`, `apps/web/src/features/nutrition/numbers.ts:7,23,37-39`, and `apps/web/src/features/nutrition/add/QuickAddForm.tsx:72`
- **What is wrong:**
  1. **Pre-fill rounding violates lossless round-trip (`B5a-review.md` Focus item 1):** `formatInputNumber(value, locale, maximumFractionDigits = 2)` (`numbers.ts:37`) caps decimals at `2` (instead of `Intl.NumberFormat`'s default `3` or exact significant digits), and `quickDraftOf` (`EntryEditSheet.tsx:70-71`) caps at `1` (`formatInputNumber(value, locale, 1)`). Opening a Quick-Add entry with `proteinG: 31.25` in `EntryEditSheet` pre-fills `'31.3'`, and opening a food entry of `1.375 oz` (`1 3/8 oz`) pre-fills `'1.38'`, silently mutating stored nutrients when the user edits only the note or time and presses Save.
  2. **Editing a Timeline (`sectionId: null`) Quick-Add entry moves it into `Breakfast`:** `QuickEntryEditor` (`EntryEditSheet.tsx:325`) passes `sections={sections} sectionId={entry.sectionId}` to `QuickAddForm`, where `QuickAddForm.tsx:72` initializes `useState<string | null>(sectionId ?? sections[0]?.id ?? null)`. When `entry.sectionId` is `null` (logged in Timeline mode), `section` silently becomes `sections[0].id` (`Breakfast`). (`FoodEntryEditor` at `:210` avoids this only by adding a `{ id: UNSECTIONED, label: 'No section' }` option.)
  3. **Single-separator grouped input (`1,500` in `en-US`, `1.500` in `de-DE`):** `MIXED_OR_GROUPED` (`numbers.ts:7`) rejects `1.000,5` and `1 500`, while `readDecimal('1,500', { locale: 'en-US' })` and `readDecimal('1.500', { locale: 'de-DE' })` have only one separator and pass through to `parseDecimal`, returning `1500` (`B1c.md` notes core intentionally strips single grouping separators on paste, whereas `_feature-common.md` §7 lists grouped strings as rejected — worth aligning explicitly if strict rejection is desired).
- **Evidence:** Live-verified: `quickDraftOf` on `proteinG: 31.25` produces `'31.3'`; `QuickAddForm` with `sectionId={null}` and default 4 sections submits `sectionId: '00000000-0000-4000-8000-000000000101'`.
- **Suggested fix:** Omit the tight `maximumFractionDigits = 1` / `2` cap when pre-filling stored values (`Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 6 })` trims trailing zeros automatically while preserving exact decimals), support a `'No section'` choice in `QuickAddForm` when `mode === 'edit'` and `sectionId === null`, and document or tighten single-grouping behavior.

### 13. [minor] Numbers-light and D1 display discrepancies (`MacroSummary` fiber, section headers, empty-state copy, and Today `NutritionCard`)
- **Where:** `apps/web/src/features/nutrition/components/MacroSummary.tsx:64,135`, `apps/web/src/features/nutrition/diary/EntryList.tsx:90`, `apps/web/src/features/nutrition/diary/DiaryPage.tsx:325`, `apps/web/src/features/nutrition/add/AddFoodPage.tsx:274`, and `apps/web/src/features/nutrition/today/NutritionCard.tsx:42-52`
- **What is wrong:**
  1. **`MacroSummary` hides `fiberG` in Numbers-light and in `totalsLine`:** `MacroSummary.tsx:135` writes `const bars = numbersLight ? BARS.filter((bar) => bar.key !== 'fiberG') : BARS;`, hiding Fiber in Numbers-light even though `docs/design/content.md` §3.3 explicitly states *"Still visible: ... macros (protein, carbs, fat), fibre, water, micronutrients"*. When `targets === null`, `totalsLine` (`:64`) also omits `fiberG` (`B5a.md:55-56` includes fiber).
  2. **Section headers drop macros in Numbers-light:** `EntryList.tsx:90` renders `entryCountText(bucket.entries.length)` (`"1 food"`) when `numbersLight` is `true`, whereas `content.md` §3.3 and `food.md:94` specify keeping macro subtotals without energy (`"26 g P · 37 g C · 3 g F"`).
  3. **Numbers-light empty states still mention calories/energy:** `DiaryPage.tsx:325` (`"Add a food, or quick add calories and macros."`) and `AddFoodPage.tsx:274` (`"...or quick add the energy and macros."`) advertise entering calories/energy when `numbersLight === true` and the Quick Add energy field is hidden.
  4. **Today `NutritionCard` (`NutritionCard.tsx:42-52`):** does not pass `onShowRemainingChange` (`today.md:41,125` and PRD `TD-1` allow toggling Remaining/Consumed on Today) and omits the `"Set nutrition targets"` link to `/targets` when targets are `off` (`today.md:110-111`).
- **Evidence:** Live screenshots `.shots/B5a-review/today-nl-390x844.png`, `.shots/B5a-review/diary-nl-390x844.png`, and `.shots/B5a-review/add-quick-nl-390x844.png`, plus `MacroSummary.tsx:64,135` and `EntryList.tsx:90`.
- **Suggested fix:** Keep `fiberG` in `MacroSummary` (`BARS` and `totalsLine`), render macro-only section totals in `EntryList` when `numbersLight` is on, switch the two empty-state strings to `"quick add macros"` under `numbersLight`, and wire `onShowRemainingChange` + the `/targets` link on `NutritionCard`.

### 14. [minor] Single-line `truncate` clips food names (`raw` vs `cooked`) and the `390×844` day heading instead of wrapping
- **Where:** `apps/web/src/features/nutrition/components/FoodRow.tsx:66,71`, `apps/web/src/features/nutrition/diary/EntryList.tsx:148`, and `apps/web/src/features/nutrition/diary/DiaryPage.tsx:130,229`
- **What is wrong:** `docs/design/screens/food.md:93` and `B5a-review.md` Focus item 13 (`:56`) explicitly require that *"long names and brands wrap at 390 px"* (up to 2 lines in `food.md:93`). Instead, `FoodRow.tsx:66` (`<span className="truncate ...">{name}</span>`), `FoodRow.tsx:71` (`brand`), and `EntryList.tsx:148` (`entry.name`) all apply single-line `truncate`. In search results for `"chicken breast"`, every USDA row clips at `"Chicken, broilers or fryers, breast, m..."`, hiding `"raw"` vs `"cooked, roasted"` until the user opens each row! On `DiaryPage.tsx:130,229`, `formatDayHeading(day, { today, style: 'long' })` inside `<h1 className="truncate ...">` clips to `"Today · Monda..."` at `390×844` directly above `<DateStrip>`'s `"Today · Mon, Dec 7"`.
- **Evidence:** Visually confirmed in `.shots/B5a-review/add-search-390x844.png`, `.shots/B5a-review/add-search-1440x900.png`, and `.shots/B5a-review/diary-sections-390x844.png`.
- **Suggested fix:** Replace `truncate` on food names (`FoodRow.tsx:66`, `EntryList.tsx:148`) with `line-clamp-2 break-words` (and allow brand/serving metadata to wrap), and use `style: isDesktop ? 'long' : 'short'` (or wrap without duplicating `<DateStrip>`) on `DiaryPage`'s `<h1>`.

### 15. [nit] Custom 2 px focus outlines, route search-param Zod note, minor copy diffs, and `ServingPicker`/`EntryEditSheet` banner slot
- **Where:** `apps/web/src/features/nutrition/diary/CompletenessPill.tsx:82`, `apps/web/src/features/nutrition/diary/EntryList.tsx:144`, `apps/web/src/features/nutrition/routes.tsx:58-75`, `apps/web/src/features/nutrition/data.ts:365`, `apps/web/src/features/nutrition/diary/DiaryPage.tsx:248,304`, `apps/web/src/features/nutrition/add/ServingPicker.tsx`, and `apps/web/src/features/nutrition/diary/EntryEditSheet.tsx`
- **What is wrong:**
  1. `CompletenessPill.tsx:82` (`focus-visible:outline-2`) and `EntryList.tsx:144` (`focus-visible:outline-none data-[focus-visible]:ring-2`) override `styles.css:93` (`outline: 3px solid var(--focus-ring); outline-offset: 2px;` per `components.md` §Universal rules).
  2. `routes.tsx:58-75` uses small pure TypeScript parsers (`parseDiarySearch`, `parseAddFoodSearch`) instead of Zod schemas (`_feature-common.md` §5). That is intentional and justified by `apps/web/src/app/README.md:73` to keep `zod` out of the initial bundle — keep `routes.tsx` Zod-free once Issue 4 (`returnTo.ts`) is fixed.
  3. Minor copy / label diffs: `DiaryPage.tsx:248,304` labels the drawer trigger `"Micros"` (`food.md:29,64` uses `"Micronutrients"`); `data.ts:365` `SAVE_MEAL_PROBLEM_TEXT.tooLarge` differs slightly from `B5b-2.md:126` (`"This saved meal is over the 40 KB sync limit. Split it into two smaller meals."`).
  4. `ServingPicker` and `EntryEditSheet` do not yet accept an optional `banner?: ReactNode` / `onFixLabel?: () => void` slot that `B5b-1.md:170` (`checkLabel` banner in `ServingPicker`) and `B5b-2.md:83` (`Fix food values` button in `EntryEditSheet`) expect to pass.
- **Suggested fix:** Drop the custom 2 px focus overrides so the global 3 px `--focus-ring` applies, align `SAVE_MEAL_PROBLEM_TEXT.tooLarge` with `B5b-2.md:126`, and add optional `banner?: ReactNode` / `extraActions?: ReactNode` props to `ServingPicker` and `EntryEditSheet` so `B5b-1` and `B5b-2` need minimal edits.

---

## 3. Deliverables, Spec Tests & Story → Test Audit

### 3.1 Numbered Deliverables (`docs/task-specs/B5a.md`)

| # | Deliverable | Status | Evidence (`file:line`) & Notes |
|---|---|---|---|
| 1 | Routes (`/food`, `/food/$day`, `/food/$day/add`), B5b seams, `returnTo.ts` | **Partly done** | `routes.tsx:78-115`, `DiaryPage.tsx:457-474`, `returnTo.ts:20-36`, `returnTo.test.ts:1-54`. `/food` redirects via `localToday()`; invalid `$day` renders `NotFoundView`; `?mode=` overrides for that view; `safeReturnTo` passes every spec vector. **Gaps:** Issue 4 (`returnTo.ts` pulls `z.unknown()` into initial bundle), Issue 5 (desktop `SplitPane` ignores `?section=`/`?q=` updates), Issue 8b (`DiaryRoute` puts `/scan` inside desktop `SplitPane`). |
| 2 | Diary day view (`NU-1`) | **Partly done** | `DiaryPage.tsx:108-455`, `EntryList.tsx:53-271`, `MacroSummary.tsx:96-192`. DateStrip + `[`, `]`, `t`; `useDayTargets(day)`; sections & timeline; empty/partial/long states. **Gaps:** Issue 6 (re-aggregates instead of `useNutritionDaily`), Issue 13 (`fiberG` / section macros in Numbers-light), Issue 14 (`truncate`). |
| 3 | Entry editing (`NU-2`) | **Partly done** | `EntryEditSheet.tsx:180-422`, `EntryBadges.tsx:1-74`, `data.ts:227-325`. Rescales snapshots offline (including cross-unit `ml`/`g` density recovery), moves section/day, deletes with 8 s Undo, shows `checkLabel` / `estimated` / `energyDerived` badges & plain notes. **Gaps:** Issue 1 (`inputMode="numeric"` on `Time`), Issue 11 (no E2E edit test), Issue 12 (pre-fill rounding & Timeline Quick-Add section reset). |
| 4 | Copy (`NU-3`) | **Partly done** | `data.ts:268-311` (`copyDiaryEntries`), `packages/core/src/nutrition/serving.ts:390-436` (`copyEntries`), `DiaryPage.tsx:157-177,255-268`, `DayPickerDialog.tsx:1-130`. Fresh UUIDs + remapped `group.id`, single `putMany` + single Undo. **Gap:** Issue 11 (zero E2E tests for `NU-3`; `nutrition-diary.spec.ts:174` tests `NU-2` delete). |
| 5 | Quick add (`NU-4`) | **Partly done** | `add/quickAdd.ts:52-135`, `add/QuickAddForm.tsx:56-210`. Uses `readDecimal` (`parseDecimal` + `decimalSeparatorFor`) and core `quickAddEntry`; 4P+4C+9F derived energy with `flags.energyDerived`; hides energy in Numbers-light; all 4 entry points wired. **Gap:** Issue 7 (warnings hidden while typing and block first `Add` click). |
| 6 | Water (`NU-5`) | **Done** | `diary/WaterPanel.tsx:1-178`, `today/WaterCard.tsx:1-69`, `data.ts:396-429`, `index.ts:32-44,64-73`. One-tap presets from `settings.diary.waterPresets`, custom ml/fl oz amount, 8 s Undo, progress vs `targets.waterMl`, Today card, `+ Water` quick action, and global `w` command. |
| 7 | Day completeness (`NU-6`) | **Done** | `diary/CompletenessPill.tsx:1-161`, `data.ts:431-451`. Automatic `looks_incomplete` from B4a/B1b `completeness`, manual `complete` / `incomplete` override via `upsertByKey('dayStatus', 'day', day, ...)`, popover explains adaptive TDEE exclusion (`CompletenessPill.tsx:31-38`). |
| 8 | Micronutrient drawer (`NU-7`) | **Partly done** | `diary/MicrosSheet.tsx:1-118`, `diary/micros.ts:1-208`. Uses `NUTRIENT_REFERENCE_VALUES`, `settings.diary.microsShown`, honest `"Data incomplete (X of Y entries missing)"` (never treats missing as zero), desktop `u` shortcut. **Gap:** Issue 6 (computes sums from `diaryEntries` instead of `nutritionDaily`). |
| 9 | Multi-select (`NU-8`) | **Done** | `diary/BulkBar.tsx:1-215`, `data.ts:249-394`, `data.test.ts:199-277`. Multi-select delete/move/copy as single `putMany` + single Undo; `saveSelectionAsMeal` enforces `SAVED_MEAL_ITEMS_MAX` (30) and `canonicalByteLength(candidate) > MAX_RECORD_BYTES - ENVELOPE_ALLOWANCE_BYTES`, disabling Save with explanation and writing nothing. |
| 10 | Add food (`FD-1`, `FD-2`, `FD-8`, `FD-10`) | **Partly done** | `add/AddFoodPage.tsx:1-718`, `add/ServingPicker.tsx:1-168`, `add/MultiAddPanel.tsx:1-381`, `add/multiAdd.ts:1-139`, `add/RowSearch.tsx:1-130`. 5 tabs, 1-tap `+`, `ServingPicker` live preview, `parseFoodLines` with `decimalSeparatorFor(locale)`, `tooLong`/`tooManyItems` pre-checks, snapshot immutability, `"Food database is loading"` banner. **Gaps:** Issue 2 (`ServingPicker` `390×844` axe `heading-order`), Issue 5 (`?section=`/`?q=`), Issue 8a (Multi-Add on `tab=search` instead of `tab=quick`), Issue 9 (removed catalog foods kept in `Recent`/`Frequent`), Issue 11 (missing `FD-1`/`FD-2` E2E). |
| 11 | Search worker & Comlink client | **Partly done** | `workers/search.worker.ts:1-513`, `search/client.ts:1-157`. MiniSearch tokenized with B2 `normalize`, `db/read/*` only, incremental `castiron-data` updates, usage + ADR-0006 §2 tier boost, `sequence` cancellation. **Gaps:** Issue 10a (`client.ts` vs `AddFoodPage.tsx` error/cancel inversion), Issue 10b (`syncCached` only indexes `this.usage`, omits `off:` cache reads & unlogged `foodCache`). |
| 12 | Derived data (`foodUsage`, `nutritionDaily`) | **Partly done** | `features/nutrition/usage.ts:1-158`, `packages/core/src/nutrition/usage.ts:1-178`. `FOOD_USAGE_CALC_VERSION = 1` exported and stored via `getDerived`/`useDerived`. **Gaps:** Issue 6 (`nutritionDaily` bypassed for totals/micros/Today card), Issue 9 (`FoodUsage['latest']` omits `qty`/`unit`/`resolvedQty` and keeps removed `usda:*` rows). |
| 13 | Contributions (Today cards, quick actions, commands, settings) | **Partly done** | `index.ts:24-87`, `commands.ts:1-101`, `settings/DiarySettingsSection.tsx:1-347`. Cards (`order: 20, 21`), quick actions (`Log food`, `Quick add`, `+ Water`), `/food`-scoped `[`, `]`, `t`, `m`, `c`, `u`, `n` + global `q`, `w`, and `diary` settings section. **Gaps:** Issue 1 (`Starts at` `inputMode="numeric"`), Issue 2 (`/settings/diary` `390×844` axe `heading-order`), Issue 3 (`quietChunk` retry/lifecycle). |
| 14 | Exports for other features (`features/nutrition/index.ts`) | **Done** | `index.ts:89-117`. Pure re-exports of `MacroSummary`, `FoodRow`, `ProvenancePill`, `ServingPicker`, `QuickAddForm`, `MultiAdd`, `entryInput`, `logEntries`, and types (verified tree-shaken out of initial bundle). |
| 15 | Core (`packages/core/src/nutrition/`) | **Done** | `serving.ts` (`437` lines) + `serving.test.ts` (`378` lines, `100%` line coverage), `usage.ts` (`178` lines) + `usage.test.ts` (`188` lines, `100%` line coverage), exported in `packages/core/src/nutrition/index.ts:6-7`. (Fix `FoodUsage['latest']` fields per Issue 9.) |
| 16 | Shared nutrition components (`MacroSummary`, `FoodRow`, `ProvenancePill`) | **Partly done** | `components/MacroSummary.tsx`, `FoodRow.tsx`, `ProvenancePill.tsx`, `summary.test.tsx`. Text + colour on every provenance badge; unit/component axe checks pass. **Gaps:** Issue 13 (`MacroSummary` drops `fiberG` in Numbers-light), Issue 14 (`FoodRow` single-line `truncate`). |

### 3.2 Spec-Listed Tests & Must-Story Coverage Audit (`docs/notes/B5a.md` omitted the `story → test` table)

| Story / Spec Requirement | Unit / Component Coverage | Playwright E2E Coverage | Status |
|---|---|---|---|
| **NU-1** (Must) Diary day view & totals | `DiaryPage.test.tsx`, `summary.test.tsx` | `nutrition-diary.spec.ts:46` (`[NU-1]`), `:92` (`[NU-1]`) | Covered |
| **NU-2** (Must) Edit / move / delete entry | `EntryEditSheet.test.tsx`, `data.test.ts` | `nutrition-diary.spec.ts:174` (delete + Undo only, mislabeled `[NU-3]`); **0 edit/move E2E** | **Missing edit E2E** (Issue 11) |
| **NU-3** (Must) Copy day or section | `serving.test.ts:346`, `data.test.ts:119`, `DiaryPage.test.tsx:167` | **None** | **Missing E2E** (Issue 11) |
| **NU-4** (Must) Quick add | `parsing.test.ts:154`, `AddFoodPage.test.tsx:165` | `nutrition-add.spec.ts:36` (`[NU-4]`) | Covered (fix warning gate, Issue 7) |
| **NU-5** (Should) Water | `DiaryPage.test.tsx:114`, `today.test.tsx:78` | `nutrition-today.spec.ts:90` (`+ Water` quick action) | Covered |
| **NU-6** (Must) Day completeness | `DiaryPage.test.tsx:136`, `data.test.ts:279` | `nutrition-diary.spec.ts:112` (`[NU-6]`) | Covered |
| **NU-7** (Should) Micronutrient drawer | `micros.test.ts`, `DiaryPage.test.tsx:148` | — (Should story) | Covered in unit/component |
| **NU-8** (Should) Multi-select & 30-item / 40 KB meal guard | `data.test.ts:199-277`, `DiaryPage.test.tsx:190` | — (Should story) | Covered in unit/component |
| **FD-1** (Must) Offline food search | `search.worker.test.ts`, `AddFoodPage.test.tsx` | `nutrition-search-perf.spec.ts` (main-thread engine benchmark only, mislabeled `[NU-2]`); **0 UI/worker E2E** | **Missing UI E2E** (Issue 11) |
| **FD-2** (Must) Flexible serving picker | `serving.test.ts`, `AddFoodPage.test.tsx:108` | **None** | **Missing E2E** (Issue 11; hid Issue 2) |
| **FD-8** (Should) Natural-text multi-add | `parsing.test.ts:24-152`, `AddFoodPage.test.tsx:247` | `nutrition-add.spec.ts:74` (`[FD-8]`, correction in review list + Undo) | Covered |
| **FD-10** (Should) Smart recents & 3-tap target | `usage.test.ts` (core + feature) | `nutrition-today.spec.ts:45` (`[NU-1]` 2-tap log from Today) | Covered (fix removed-catalog fallback, Issue 9) |
| **WB-1** (Must) Neutral language | `summary.test.tsx`, `DiaryPage.test.tsx` | Asserted via neutral over-target rendering in `nutrition-diary.spec.ts` | Covered |
| **WB-2** (Must) Numbers-light mode | `summary.test.tsx:52`, `AddFoodPage.test.tsx:199`, `today.test.tsx:56` | **None** | **Missing E2E** (`_feature-common.md:106`, Issue 11) |
| **§16 Search perf** (13.6k synthetic + real bundle, Chromium) | — | `nutrition-search-perf.spec.ts:15,50` (`p95 = 16.80 ms` synthetic, `0.30 ms` bundle) | Covered & fast |
| **Shell prod pieces** (Customize sheet + Undo toast + `Mod+Z`/button + axe + CSP) | — | `nutrition-today.spec.ts:102`, `nutrition-diary.spec.ts:174` | Covered |

---

## 4. Targeted Prompt & Architecture Audits

### 4.1 `lazyChunk.ts` (`quietChunk`) Audit
- **How "the page is unloading" is detected:** Module-scoped `let leaving = false` (`lazyChunk.ts:13`) with one-time `window` listeners (`:22-27`): `beforeunload` and `pagehide` set `leaving = true`, and `pageshow` resets `leaving = false`. When `load()` rejects, `quietChunk` waits `CHUNK_FAILURE_GRACE_MS` (`1500` ms) and calls `reject(...)` only if `!leaving` (`:37-40`).
- **Does a real chunk failure (offline after a deploy, missing chunk) reach an error boundary with a way to retry?**
  - **Reaches the boundary:** Yes — when `leaving === false`, after 1.5 s the rejected Promise bubbles out of `NutritionCardChunk` / `WaterCardChunk` into `TodayHost`'s `<CardErrorBoundary>` (`TodayHost.tsx:167`), or out of `DiarySettingsChunk` into `SettingsHost`'s `<ErrorBoundary>`.
  - **Way to retry:** **Broken (Issue 3).** Although `CardErrorBoundary` renders a `"Try again"` button (`ui/ErrorBoundary.tsx:106`), `NutritionCardChunk`, `WaterCardChunk`, and `DiarySettingsChunk` (`lazy.tsx:9-11`) are module-scope `React.lazy` singletons that permanently cache `_status = 2` (`Rejected`), so `"Try again"` re-throws immediately without re-running `import(...)`.
- **Can anything stay pending forever while the page is still in use?** **Yes, in two cases (Issue 3):** (1) when `beforeunload` fires without unloading (cancelled prompt, `<a download>`, external protocol), `leaving` stays `true` forever because `pageshow` never fires; and (2) when `pagehide` fires during a failed import and the page is restored from BFCache (`pageshow`) after the 1.5 s timer has already dropped `reject`.

### 4.2 Scope Audit (`git diff --name-status Kav1n/feat-fitness-nutrition-app...HEAD`)
Checked all **64 changed/added files**:
- `apps/web/src/features/nutrition/**` (50 files; **zero** files under `scan/` or `library/`): **Allowed** (`B5a.md:156`).
- `apps/web/src/workers/search.worker.ts` + `search.worker.test.ts` (2 files): **Allowed** (`B5a.md:157`).
- `packages/core/src/nutrition/{serving.ts,serving.test.ts,usage.ts,usage.test.ts,index.ts}` (5 files): **Allowed** (`B5a.md:158-159`). Commit `f2932f3` (`feat(nutrition): parse multi-add and quick-add through core`) did **not** edit `packages/core` at all — it replaced local nutrition-feature parsers in `apps/web/src/features/nutrition/add/{multiAdd,quickAdd}.ts` with calls to existing `@castiron/core/text` exports (`parseFoodLines`, `quickAddEntry`, `parseDecimal`, `decimalSeparatorFor`). Only `2fee832` and `ba0c124` touched `packages/core/src/nutrition/`, adding new pure `serving.ts` and `usage.ts` plus 2 export lines in `index.ts`.
- `e2e/nutrition-{add,diary,search-perf,today}.spec.ts` + `e2e/fixtures/nutrition/{axe,records,searchPerf,toast}.ts` (8 files: 4 specs + 4 fixtures): **Allowed** (`B5a.md:160-161`; synthetic 13.6k catalog is generated deterministically in memory at test time, not committed as a large blob).
- `vitest.config.ts` (1 line adding coverage threshold for `apps/web/src/features/nutrition/**`) & `docs/notes/B5a.md`: **Allowed** (`_feature-common.md:39-44`).
- `apps/web/src/app/Shell.test.tsx` (`f0b88ed`, 2 edits isolating empty-hub test via `{ ...c, todayCards: [] }`): **Pre-approved coordinator scope exception** matching `B7a1` and `B7a2`.
- **Boundary imports (`_feature-common.md` §2.1):** Verified across all nutrition and worker files: zero `dexie` imports, zero relative `../db` or `../sync` imports, zero cross-feature imports, and `search.worker.ts` imports exclusively from `@/db/read/foods`, `@castiron/core/nutrition`, `@castiron/core/schema`, and `@castiron/core/text`.

### 4.3 Initial-Route Bundle Audit (`191.61 → 195.63 KB` gzip)
Verified by inspecting `apps/web/dist/assets/index-DjvQ5gLa.js` directly in a fresh build (`npm run build; npm run check:bundle` → `195.63 KB` gzip, `4.37 KB` headroom under `200 KB`):
- **B5a modules present in `index-DjvQ5gLa.js` (bytes `603686..608560`, ~4.9 KB minified raw):**
  1. `features/nutrition/commands.ts` (`dispatchDiaryCommand`, `quickAddToday`, `quickAddWater`, `FOOD_COMMANDS`) — `commandChannel.ts`, `data.ts`, `usage.ts`, and `@/db` are **not** in the entry (loaded via dynamic `import('./commandChannel')` / `import('./data')` on command execution).
  2. `features/nutrition/lazyChunk.ts` (`CHUNK_FAILURE_GRACE_MS`, `quietChunk`).
  3. `features/nutrition/lazy.tsx` (`NutritionTodayCard`, `WaterTodayCard`, `DiarySettings`).
  4. `features/nutrition/returnTo.ts` (`safeReturnTo` **plus** the un-tree-shaken `z.unknown().optional().transform(...)` call — **Issue 4**).
  5. `features/nutrition/routes.tsx` (`parseDiarySearch`, `parseAddFoodSearch`, `foodIndexRoute`, `foodDayRoute`, `addRoute`, `FOOD_ROUTES`).
  6. `features/nutrition/index.ts` (`nutritionContribution`; all component/helper re-exports at lines `89-117` were cleanly tree-shaken out of the entry).
- **Shared third-party / UI code hoisted into `index-DjvQ5gLa.js` because B5a is the first feature using them eagerly:**
  - `lucide-react` icons `Utensils`, `Zap`, `GlassWater` (used in `index.ts` `quickActions`).
  - `LoadingSkeleton` from `@/ui/Feedback` (used as `<Suspense fallback>` in `lazy.tsx`).
  - `lazyRouteComponent` from `@tanstack/react-router` (used in `routes.tsx`) + Vite's `__vite__mapDeps` preload table for the 5 lazy nutrition chunks.

### 4.4 Author Note Deferrals, Proposals, `ui/` Candidates & Seams
1. **Deferral — `"Create food"` on multi-add no-match rows → `B5b-2` (`docs/notes/B5a.md:115,183,189`):** **Allowed.** `B5a.md:10,21` scopes custom food creation to `B5b`, and `docs/task-specs/B5b-2.md:134,164` explicitly assigns wiring Multi-Add's no-match `"Create food"` link to `B5b-2`.
2. **Note addition — Saved-meal limits copy (`SAVE_MEAL_PROBLEM_TEXT`, `docs/notes/B5a.md:119-125`):** **Allowed and explicitly requested by `B5a.md:86-87`** (*"D1 has no copy for this case yet; add yours to your note"*). Recommend aligning `tooLarge` verbatim with `B5b-2.md:126` (Issue 15).
3. **Note addition — Unit-mismatch copy (`UNIT_MISMATCH_TEXT`, `docs/notes/B5a.md:107-108`):** **Allowed.** `food.md:161-166` defines copy for `missingFood` and `invalidQuantity` (`parseFoodLines` errors), whereas applying a valid parsed volume (`200 ml`) to a mass-only matched food (`gPerMl: null`) had no D1 string, and `_build-common.md:24,46` forbids editing `docs/design/` directly and asks workers to propose copy in their note.
4. **Core proposal — `flags.energyDerived?: boolean` on `DiaryEntry.flags` (`docs/notes/B5a.md:116-118,186`):** **Sound proposal.** Because `DiaryEntry.totals.energyKcal` stores the derived `4P + 4C + 9F` number (`B5a.md:63-64`), an explicit boolean flag is the cleanest way to preserve `"marked as derived"` across reloads and sync so re-opening Quick Add leaves Energy blank instead of freezing a derived estimate.
5. **`ui/` candidates (`MacroSummary`, `FoodRow`, `ProvenancePill`):** Architecture, token usage (`--macro-*`, `--accent-*`), and provenance text+color pairing are solid and ready for `B5b-1`/`B5b-2` reuse from `features/nutrition/index.ts`, **once Issues 13 (`fiberG` in Numbers-light) and 14 (`line-clamp-2` wrapping instead of `truncate`) are fixed**.
6. **Seams for `B5b-1`, `B5b-2`, and `B5c`:**
   - `routes.tsx` `DAY_CHILD_ROUTES` and `FOOD_ROUTES` are clean additive extension points, **except** `DiaryPage.tsx:460-472` (`DiaryRoute`) currently puts every `/food/$day/*` child inside desktop `SplitPane`, which breaks `B5b-1`'s `/food/$day/scan` modal (**Issue 8b**), and `AddFoodPage.tsx` puts Multi-Add on `tab=search` instead of `tab=quick`, which breaks `B5c`'s `tab=quick` `Quick Add | Multi-Add | Ask AI` seam (**Issue 8a**).

### 4.5 U1f APIs, Console Guard & Command Palette (`e2e/shell.spec.ts:411`)
- **U1f final API compliance (`docs/notes/U1f.md`):**
  - `commands.ts`: Uses U1f's `CommandContribution` shape (`id`, `label`, `shortcut`, `scope: '/food'`, `keywords`, `run`). Keyboard shortcuts check interactive targets via the shell's command dispatcher so typing `[`, `]`, `t`, `m`, `c`, `u`, `n`, `q`, `w` inside inputs never hijacks text entry (`DiaryPage.test.tsx` + live verified).
  - `index.ts` `todayCards`: Uses `order: 20` (`nutrition`) and `order: 21` (`water`), properly >= `TODAY_NOTICE_ORDER_MAX` (`10`, U1f's movable card tier).
- **E2E console guard & `allowedConsoleErrors`:** Verified all 4 `e2e/nutrition-*.spec.ts` files import `test` and `expect` from `./support/test` (`e2e/support/test.ts`) and configure **zero** `allowedConsoleErrors` entries.
- **`e2e/shell.spec.ts:411` (`axe clean with Command Palette open (dark)`):** **PASSED** on this branch across all 3 Playwright projects (`desktop-chromium`, `desktop-webkit`, `iphone-webkit`).
  - **Are B5a's commands worth having in the Command Palette?** **Yes.** Seven of the ten commands (`[`, `]`, `t`, `m`, `c`, `u`, `n`) carry `scope: '/food'`, so on `/today` and other routes only the 3 high-value global quick actions (`Log food`, `Quick add`, `+ Water`) appear in the palette; on `/food/*`, the 7 diary actions appear cleanly under `"This page"` (giving iPhone/iPad keyboard users and discoverability seekers a clear list of `/food` shortcuts without cluttering global search).

---

## 5. Checked and Fine

The following areas were verified through code reading, unit/component tests, and live Playwright probes at `390×844` and `1440×900` (`.shots/B5a-review/*.png`) and work well:

- **Snapshot immutability (`NU-2`, `FD-2`, Focus item 3):** Logging writes a self-contained `NutritionSnapshot` (`packages/core/src/nutrition/serving.ts:249-296`). Editing or deleting a `customFood` or `recipe` later leaves every historical `diaryEntries` row untouched (`AddFoodPage.test.tsx`, `data.test.ts`).
- **Serving math & offline `ml` re-edit (`serving.ts`):** Portions, `g`, `oz`, `ml` / `fl oz` (offered **only** when `gPerMl` is positive), `servings`, and recipe `cookedWeightG` (`g (cooked)` scaling by `total / cookedWeightG`) match B1b's math, preview identically to what is stored, and recover `gPerMl` offline from `resolvedQty / qty` (`serving.test.ts:281-344`, `100%` line coverage).
- **`foodUsage` derivation (`packages/core/src/nutrition/usage.ts`):** Excludes tombstoned entries (`deletedAt !== null`), breaks ties deterministically, tracks usual serving mode + `bySection` and `byHour` histograms, and exports `FOOD_USAGE_CALC_VERSION = 1` (`usage.test.ts`, `100%` line coverage).
- **`safeReturnTo` security (`returnTo.ts` & `returnTo.test.ts`):** Rejects `//evil.example`, `https://evil.example`, `/food/\evil`, `/food//x`, whitespace, C0/C1 control chars, strings > 512 chars, and non-strings; returns valid `/food/...` paths unchanged without decoding `%2F%2F`.
- **Natural-text Multi-Add (`FD-8`):** Calls `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })` (`de-DE` `1,500 kg` → `1.5 kg`, verified in `parsing.test.ts:44`), blocks `tooLong` (> 2,000 chars) and `tooManyItems` (> 50 rows including dictation sentence splits) before matching, keeps `missingFood` and `invalidQuantity` (`0 g rice`, `-1 egg`, `2-3 eggs`, `1 lb 2 g steak`) editable in place with D1's copy, supports per-row `"Search again"` (`RowSearch.tsx`), and writes all valid rows in one `putMany` with one 8 s Undo.
- **Copy, Move & Multi-select (`NU-3`, `NU-8`):** `copyEntries` mints fresh `crypto.randomUUID()` entry IDs and fresh `group.id`s (never reusing source IDs), shifts `loggedAt` onto the target local day, executes as a single `putMany` with a single Undo toast (`softDeleteMany` on copy undo, exact snapshot restore on move/delete undo), and blocks 31-item or > `MAX_RECORD_BYTES - 1024` saved meals before writing.
- **Removed / renamed diary sections (`NU-1`, Focus item 11):** Entries whose `sectionId` was removed in `/settings/diary` are never dropped or hidden — `EntryList.tsx:212-227` collects unmatched `sectionId`s into a trailing `"Other"` section where every entry remains visible, selectable, and editable. Renaming a section updates its display name across past and current days automatically because `diaryEntries` store stable `section.id`s.
- **Local-day boundary & timezone handling:** Uses `localToday()` / `shiftIsoDate()` / `parseIsoDate()` from `@/lib/dates`; entries logged at `23:59` vs `00:01` local time land on their respective local `YYYY-MM-DD` days (`useCurrentDay.ts` refreshes across midnight and visibility change).
- **WB-1 neutral tone & dark lavender theme (`D2`):** Zero judgement words, zero `"burn/earn"` or streak-shaming copy, and over-target states use neutral `--accent` / `+X above` wording without alarm red (`--danger` is used only for destructive actions and invalid inputs). Token usage matches the dark lavender theme across `390×844` and `1440×900`.
- **Reflow, touch targets, offline & CSP:** Live probe confirmed **zero horizontal overflow at `320 px` and `720 px`** across all nutrition routes (`/today`, `/food/$day`, `?mode=timeline`, `/food/$day/add?tab=search|recent|frequent|mine|quick`, `/settings/diary`), interactive controls >= `44×44 px` on `390×844`, full offline operation (`context.setOffline(true)`), and zero CSP violations under production headers.

---

## 6. Unverified

- **Real iPhone hardware behavior (K5 / K19):** Physical iOS Safari / Home Screen PWA software keyboard layouts (`inputMode="decimal"` comma vs dot keycap by regional keyboard, dictation punctuation insertion in Multi-Add, VoiceOver rotor/announcement cadence, and standalone Dynamic Island / home-indicator safe-area insets) could only be inspected via code and Playwright `iphone-webkit` emulation, not on a physical iPhone.


---

## Re-review 1

VERDICT: PASS

- **Branch / HEAD reviewed:** `Kav1n/b5a-food-diary` at `13aac73` (`4cfcc0f..13aac73`, including integration merges `fd6e9a9` at `188411b` and `f1bb44f` at `62cc2fd`)
- **Fix-round verdict:** **All 17 items (Issues 1–15 + Coordinator Items 16 and 17) are FIXED.**
- **New issue totals:** **0 blockers, 0 majors, 1 minor, 1 nit** (non-blocking follow-ups)

### 1. CI, Coverage, Bundle, Merges & Scope Summary

All commands ran with `. .\scripts\env.ps1` and `$env:E2E_PORT = '4955'` (`vitest --maxWorkers=2`).

- **Format, lint & typecheck:** `npm run format:check` **PASS**, `npm run lint` (`--max-warnings 0`) **PASS**, `npm run typecheck` **PASS**.
- **Unit & component tests (`npx vitest run --coverage --maxWorkers=2`):** **124/124 files passed, 2,474 passed, 1 skipped** (`323.18s`).
- **Coverage (v8):**
  - All files: `95.40%` stmts | `88.40%` branches | `94.13%` funcs | `96.57%` lines.
  - `apps/web/src/features/nutrition` (root module directory, previously `94.58%` lines / `89.88%` branches): **`96.27%` lines (`413/429`)** | **`91.72%` branches (`277/302`)** | `94.00%` stmts (`486/517`) | `89.83%` funcs (`159/177`).
  - `apps/web/src/features/nutrition/**` (recursive rollup across root + `add`, `components`, `diary`, `search`, `settings`, `today`): **`93.78%` lines (`1,509/1,609`)** | **`82.12%` branches (`1,148/1,398`)** | `92.20%` stmts (`1,714/1,859`) | `90.28%` funcs (`539/597`) — well above the `80%` line threshold.
  - `packages/core/src/nutrition`: `99.30%` lines | `92.91%` branches; `apps/web/src/db/read`: `100%` lines | `100%` branches; `apps/web/src/workers`: `94.21%` lines | `82.95%` branches.
- **Script tests (`npm run test:scripts`):** **8/8 passed**.
- **Fresh build & bundle guard (`Remove-Item -Recurse -Force apps/web/dist`, `npm run build`, `npm run check:bundle`):**
  - **TOTAL initial-route JS:** `517.88 KB` raw | **`174.83 KB` gzip — PASS (`25.17 KB` headroom under the `200.00 KB` budget)**.
  - **B4c forbidden-module guard:** **PASS** — zero `node_modules/zod/` and zero `packages/core/src/schema/tables/` modules in initial-route chunks (only `@castiron/core` `schema/values.ts`, `schema/defaults.ts`, `schema/tableNames.ts`, and `sync/hlc.ts`).
  - **B5a modules in initial-route chunks (`chunk-modules.json`):** `commands.ts` (`1,053 B`), `lazyChunk.ts` (`1,597 B`), `lazy.tsx` (`1,450 B`), `index.ts` (`1,301 B`) in `assets/commands-*.js`, and `returnTo.ts` (`470 B`), `routes.tsx` (`2,155 B`) in `assets/routes-*.js` (`8,026 B` rendered total before minification/gzip). None imports runtime values from `@castiron/core/schema`, `zod`, or `@/db`.
- **Playwright E2E (`npm run e2e`):**
  - **6-worker full run:** **196 passed, 19 skipped, 1 failed** (`6.6m`). **Every nutrition spec passed in all 3 projects** (`desktop-chromium`, `iphone-webkit`, `desktop-webkit`), and `e2e/db-liveupdate.spec.ts:45` also passed in all 3 projects (`B5a` did not change when or how the boot catalog loads). Search perf (`nutrition-search-perf.spec.ts`, Chromium): 13,600 synthetic foods / 240 queries `buildMs: 207.4`, `p50Ms: 4.50 ms`, **`p95Ms: 13.40 ms`** (`< 50 ms`), `maxMs: 26.90 ms`; served 200-food fixture bundle `p95Ms: 0.30 ms`.
  - **Single failure & `--workers=1` rerun:** `[desktop-webkit] › e2e/shell.spec.ts:329` failed in the 6-worker run on the pre-known WebKit cancelled idle catalog fetch (`pageerror: Fetch API cannot load http://localhost:4955/data/foods-generic.93c38237a5f6.json due to access control checks`). Rerun alone (`npx playwright test e2e/shell.spec.ts --project=desktop-webkit --workers=1`): **17/17 passed (`3.4m`)**.
- **Audit (`npm run audit`):** **Exit 0** (`0` high/critical; 4 pre-existing moderate `glob`/`minimatch` dev advisories, K20).
- **Integration merges & `git merge-tree`:**
  - `fd6e9a9` (merged `188411b`) and `f1bb44f` (merged `62cc2fd`, after `bf6a391` B4c + search-param rule) are both clean merges with empty combined diffs (`git log -n 1 --cc -p` is empty on both), and `git diff f0b88ed HEAD -- apps/web/src/app/Shell.test.tsx` is empty.
  - `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` against current integration (`4cb7fa3`, post-B7a1 `f47931a`) reports conflicts **only** in the two expected files: `apps/web/src/app/Shell.test.tsx` (integration `ee6454d` vs B5a `f93b59c`) and `vitest.config.ts` (`af21894` vs `17e98b5`). Zero other conflicts.
- **Scope (`git diff --name-status 62cc2fd..HEAD`):** Strictly within B5a's allowed paths (`apps/web/src/features/nutrition/**` with no `scan/` or `library/`, `apps/web/src/workers/search.worker*`, `packages/core/src/nutrition/*`, `e2e/nutrition-*`, `e2e/fixtures/nutrition/*`, `vitest.config.ts`, `docs/notes/B5a*.md`), plus the two coordinator-approved exceptions: `apps/web/src/app/Shell.test.tsx` (`f0b88ed`) and additive read-only `listFoodCache` in `apps/web/src/db/read/foods.ts` + test in `apps/web/src/db/foodCache.test.ts`. Zero other edits in `ui/`, `app/`, `db/`, `packages/core`, `eslint.config.js`, or `package.json`.

### 2. Item-by-Item Fix Verification (`4cfcc0f..13aac73`)

| Item | Status | Evidence (`file:line`, tests & live browser probes) |
|---|---|---|
| **1** [blocker] Clock fields (`inputMode` & shared parser) | **FIXED** | `clock.ts:16-35` (`parseClock`, `normalizeClockText`) accepts `H:MM`, `HH:MM`, `H.MM`, `HH.MM`, and bare 3–4 digits (`730` → `07:30`, `1330` → `13:30`) and rejects everything else; neither `EntryEditSheet.tsx:88-100` nor `DiarySettingsSection.tsx:94-108` sets `inputMode="numeric"`, and both normalize to `HH:MM` on blur. Verified in `clock.test.ts:1-51`, `EntryEditSheet.test.tsx:172-206`, `widgets.test.tsx:234-255`, `e2e/nutrition-edit.spec.ts:70-75`, and live probe (`entryTimeInputMode: null`, `730 → 07:30`, `9.05 → 09:05`, `24:00` rejected with `TIME_ERROR_TEXT`, `startsAtInputMode: null`, `645 → 06:45`). |
| **2** [blocker] Live axe `heading-order` at `390×844` | **FIXED** | `ServingPicker.tsx:28,44,49,68` takes `headingLevel?: 2 \| 3` and `AddFoodPage.tsx:648,662` passes `isDesktop ? 3 : 2` (`h2` under iPhone `h1`, `h3` under desktop `h2`); `DiarySettingsSection.tsx:245,250,276,175` uses `useMediaQuery(DESKTOP_QUERY) ? 'h3' : 'h2'`. Verified in `widgets.test.tsx:212-232`, `e2e/nutrition-search.spec.ts:75`, `e2e/nutrition-wellbeing.spec.ts:76`, and live `@axe-core/playwright` probe across `ServingPicker` and `/settings/diary` at both `390×844` and `1440×900` (`axeViolations: []`). |
| **3** [major] `lazyChunk.ts` / `lazy.tsx` retry & lifecycle | **FIXED** | `lazyChunk.ts:33-43` removed `beforeunload`, holds `pagehide` failures in `held` (`:28,61`) and rejects them on `pageshow` when `event.persisted` is true (`:39-42`), and `retryableLazy` (`:76-104`, wired in `lazy.tsx:10-12`) swaps in a fresh `React.lazy` on `setTimeout(0)` after error capture. Verified in `lazyChunk.test.tsx:18-172`, `e2e/nutrition-today.spec.ts:75-105` (all 3 projects; single approved `allowedConsoleErrors` regex `/\/assets\/NutritionCard-[\w-]+\.js\|Importing a module script failed/` scoped via `test.use` to `test.describe('Today offline', ...)` containing only that test), and live probe in **both Chromium and WebKit** (`context.setOffline(true)` → open `/today` → `setOffline(false)` → press `Try again` → `nutritionCardLoaded: true, waterCardLoaded: true` in both browsers). |
| **4** [major] Zod-free `returnTo.ts` | **FIXED** | `returnTo.ts:1-37` has zero imports; `returnToSearchField` is deleted and replaced by `parseReturnTo(value: unknown): string \| undefined` (`:35-37`, `returnTo.test.ts:41-48`). Fresh build + `check:bundle` confirmed zero `zod` or `schema/tables` modules in initial chunks. |
| **5** [major] Desktop `SplitPane` `?section=` & `?q=` sync | **FIXED** | `AddFoodPage.tsx:520-526,535,739,757` derives `sectionId` live from `askedSection` while mounted (closing any picker opened for the old section and re-keying `QuickAddForm`/`MultiAdd`), and `SearchTab` (`:218-219,258-268`) + `setTab` (`:568-571`) sync `q` via debounced `replace: true` and keep it across tabs, reload, and back/forward. Verified in `AddFoodPage.test.tsx:275-320`, `e2e/nutrition-search.spec.ts:51,115-128`, and live `1440×900` probe (`Breakfast → Dinner` showed `"Add to Dinner"` and logged Spinach to Dinner; `q="spinach"` survived `Mine` tab, reload, Close, and `goBack()`). |
| **6** [major] `nutritionDaily` single source of truth | **FIXED** | `DiaryPage.tsx:122-125,285-286,435`, `MicrosSheet.tsx:36` (`micros.ts:106-121`), and `today/NutritionCard.tsx:20-21,45-46` all read `useNutritionDaily(day, day)` (`daySummary` / `daySum` in `format.ts:146-166`). Section headers in `EntryList.tsx:101,110` use `sumNutrient` (`format.ts:130-143`), which calls core `nutrientAmount` identically to `nutritionDaily.ts:134`. Verified in `DiaryPage.test.tsx:254-280,318-335`, `format.test.ts:90-109`, and live probe injecting raw IndexedDB `proteinG: NaN`, `carbsG: -10`, `sodiumMg: -50`, and a missing nutrient (`headersMatch: true`, `450 kcal · 35 g P · — C · — F · — fiber`, `Breakfast, total 450 kcal`, and `Sodium: 300 mg` with `Data incomplete (2 of 3 entries missing)`). |
| **7** [major] Quick Add non-blocking live warnings | **FIXED** | `QuickAddForm.tsx:88,97-110,151-161` removed `warnedFor` and the submit gate, mounts `<p aria-live="polite" data-quick-add-warning>` inline under Energy (standard mode only), and saves on the first press. Verified in `AddFoodPage.test.tsx:434-450`, `e2e/nutrition-search.spec.ts:97-104`, and live probe (`warnLiveAttr: "polite"`, live warning visible before click, `savedOnFirstClick: true`). |
| **8** [major] `tab=quick` toggle & `DiaryRoute` layout seam | **FIXED** | `AddFoodPage.tsx:542-553,724-768` renders the `Quick Add \| Multi-Add` `SegmentedControl` inside `[data-quick-mode-row]` (with flex room at row end for `B5c`'s `Ask AI` link), honors router state `{ quickMode: 'multi' }` (focusing `Foods`), and routes Search's `"Add several at once"` there. `routes.tsx:45-56,116` types `StaticDataRouteOption.foodLayout?: 'pane' \| 'modal'` and `HistoryState.quickMode?: 'multi'`, and `DiaryPage.tsx:476-515` (`DiaryRoute`) renders `'modal'` children over the full-width diary without `SplitPane` and `'pane'` children inside `SplitPane` (`routes.test.ts:66-76`, `DiaryPage.test.tsx:374-412`). Exact `routes.tsx` additions for `B5b-1` and `B5c` are given in §3 below. |
| **9** [major] Smart Recents drops removed catalog foods & keeps density | **FIXED** | `features/nutrition/usage.ts:32,90-122,151-175` bumps `FOOD_USAGE_CALC_VERSION = 2` and omits `usda:*` rows absent from `catalogFoods` once `catalogReady` is true (re-resolving on `useCatalogStatus().status === 'ready'`); `packages/core/src/nutrition/usage.ts:52-69` keeps `qty`, `unit`, and `resolvedQty` in `FoodUsage.latest` so `ml`/`floz` density survives (`serving.ts:171-175`); `e2e/fixtures/nutrition/records.ts:67-80` uses real fixture catalog `fdcId`s (`173904`, `2259794`). Verified in core & web `usage.test.ts`, `e2e/nutrition-search.spec.ts:136-158`, and live probe (`oatsVisible: true, retiredVisible: false`). |
| **10** [major] Search client contract & `foodCache` indexing | **FIXED** | `AddFoodPage.tsx:232-247` and `RowSearch.tsx:53-68` keep `result === null` silent (cancelled query) and check `client.failed` to display `SEARCH_UNAVAILABLE_TEXT` / `ROW_SEARCH_UNAVAILABLE_TEXT` (`AddFoodPage.test.tsx:250-273` uses real `createSearchClient` with a throwing worker factory). `db/read/foods.ts:68-70` adds additive read-only `listFoodCache` (`db/foodCache.test.ts:93-105`), and `workers/search.worker.ts:250-290,444-454` indexes `upc:` and `off:` cache rows directly, refreshes on `tables: ['foodCache']`, and drops cleared rows (`search.worker.test.ts:272-357`). |
| **11** [major] Must-story E2E, `.shots/B5a/`, & `story → test` table | **FIXED** | Added `e2e/nutrition-edit.spec.ts` (`[NU-2]` edit, `[NU-3]` copy + Undo), `e2e/nutrition-search.spec.ts` (`[FD-1][FD-2]` real worker + unit change + live preview + axe), `e2e/nutrition-wellbeing.spec.ts` (`[WB-2]` Numbers-light + `/settings/diary` axe), and `e2e/nutrition-links.spec.ts`, fixed test titles, ran green across all 3 projects, added the `Story → test` table in `docs/notes/B5a.md:242-262`, and saved 23 PNGs in `.shots/B5a/` across `390×844` and `1440×900` (visually inspected; all match `food.md`, `today.md`, and D2 dark lavender tokens). |
| **12** [minor] Exact pre-fill, `"No section"`, & grouped-thousand rejection | **FIXED** | `numbers.ts:13,33-34,48-54` sets `EXACT_FRACTION_DIGITS = 10` (`31.25` → `'31.25'`, `1.375` → `'1.375'`) and rejects single-separator 3-digit grouping (`1,500` in `en-US`, `1.500` in `de-DE`); `EntryEditSheet.tsx:53-54` preserves full decimals; `QuickAddForm.tsx:79-82,198-199` and `data.ts:164-182` preserve `"No section"` (`null`) on Timeline entries (`numbers.test.ts:19-51`, `EntryEditSheet.test.tsx:123-130,317-355`). |
| **13** [minor] Numbers-light fiber, section macros, copy & `NutritionCard` | **FIXED** | `MacroSummary.tsx:65-77,171` keeps `fiberG` in `totalsLine` and `BARS`; `EntryList.tsx:100-109` shows macro subtotals without energy; `DiaryPage.tsx:339-341` and `AddFoodPage.tsx:310-312` say `"quick add macros"`; `NutritionCard.tsx:51-53,60-67` wires `onShowRemainingChange` and links `"Set nutrition targets"` to `/targets` when targets are off (`summary.test.tsx:76-83,153-173`, `widgets.test.tsx:343-360`, `e2e/nutrition-wellbeing.spec.ts:34-69`, `e2e/nutrition-today.spec.ts:62-73`). |
| **14** [minor] Two-line food name wrap & `390 px` day heading | **FIXED** | `FoodRow.tsx:66,71` and `EntryList.tsx:167` wrap to two lines (`line-clamp-2 break-words`); `DiaryPage.tsx:135-139,238` uses `style: isDesktopLayout ? 'long' : 'short'` with `break-words`. Confirmed visually in `.shots/B5a/add-search-390x844-desktop-chromium.png` and `.shots/B5a/diary-copied-390x844-desktop-chromium.png`. |
| **15** [nit] Focus rings, `"Micronutrients"`, `tooLarge` copy & B5b slots | **FIXED** | Custom 2 px focus classes dropped from `CompletenessPill.tsx:82` and `EntryList.tsx:163`, plus `outline-none` on `AddFoodPage.tsx:676` `<Tabs>` root (`1cace84`); drawer button reads `"Micronutrients"` (`DiaryPage.tsx:260,317`); `data.ts:387` matches `B5b-2.md:126` verbatim; `ServingPicker.tsx:30,77` exposes `banner?: ReactNode` and `EntryEditSheet.tsx:137,199,372` exposes `extraActions?: ReactNode` (`EntryEditSheet.test.tsx:261-271`). |
| **16** [coordinator] Bundle & Zod-free eager code rule | **FIXED** | Verified all 6 eager modules (`index.ts`, `routes.tsx`, `commands.ts`, `lazy.tsx`, `lazyChunk.ts`, `returnTo.ts`) import zero runtime values from `@castiron/core/schema`, `zod`, or `@/db`; fresh build is **`174.83 KB` gzip** (`25.17 KB` headroom) and B4c's guard passes cleanly. |
| **17** [coordinator] Search parsers own every key & no `useSearch` casts | **FIXED** | `routes.tsx:67-108` (`parseDiarySearch`, `parseAddFoodSearch`) returns every owned key (`undefined` when invalid/missing, typed `key?: T \| undefined`, finite numbers/booleans via `String()`, `q` sliced to `200`, `section > 200` dropped, `returnTo` via `parseReturnTo`); `DiaryPage.tsx:494` and `AddFoodPage.tsx:805` parse `useSearch({ strict: false })` with zero casts. Verified in `routes.test.ts:16-64`, `AddFoodPage.test.tsx:562-574`, `e2e/nutrition-links.spec.ts`, and live probe (`?returnTo=https://evil.example`, `?returnTo=//evil.example`, `?tab=x`, `?mode=grid`, 300-char `q` → capped to 200 and Close navigates to `/food/<day>`). |

### 3. Exact `routes.tsx` Additions for `B5b-1` and `B5c`

`DiaryRoute` (`apps/web/src/features/nutrition/diary/DiaryPage.tsx:476-515`) reads `childLayout` from the matched child route's `staticData.foodLayout` (`'pane'` by default, `'modal'` when set), so **neither `B5b-1`, `B5b-2`, nor `B5c` needs to touch `DiaryPage.tsx`**.

1. **`B5b-1` (`/food/$day/scan` — `560 px` `ModalDialog` over the single-column diary at `≥ 1024 px`, full-screen `100dvh` below `1024 px`, `?section=<uuid>&returnTo=<path>`):**
   In `apps/web/src/features/nutrition/routes.tsx`, add a plain search parser that returns every owned key (`undefined` when missing or invalid, reusing `parseAddFoodSearch`) and register `scanRoute` in `DAY_CHILD_ROUTES` with `staticData: { foodLayout: 'modal' }`:

   ```ts
   export interface ScanFoodSearch {
     readonly section?: string | undefined;
     readonly returnTo?: string | undefined;
   }

   export function parseScanFoodSearch(search: Record<string, unknown>): ScanFoodSearch {
     const { section, returnTo } = parseAddFoodSearch(search);
     return { section, returnTo };
   }

   function scanRoute(dayRoute: AnyRoute): AnyRoute {
     return createRoute({
       getParentRoute: () => dayRoute,
       path: 'scan',
       staticData: { foodLayout: 'modal' },
       validateSearch: parseScanFoodSearch,
       component: lazyRouteComponent(() => import('./scan/ScanPage'), 'ScanRoute'),
     });
   }

   export const DAY_CHILD_ROUTES: readonly RouteFactory[] = [addRoute, scanRoute];
   ```

   (`B5b-2` appends its `/food/library/*` factory to `FOOD_ROUTES` at `routes.tsx:149`; static segments rank above `$day`, so `/food/library/*` never matches `dayRoute`.)

2. **`B5c` (`/food/$day/ask-ai` — right-hand `SplitPane` beside `/food/$day` at `≥ 1024 px`, full-screen below `1024 px`, `?section=<uuid>` only per `B5c.md` decision 2, plus `focusAskAi` history state per `B5c.md` decision 13):**
   In `apps/web/src/features/nutrition/routes.tsx` (or `ask-ai/routes.tsx` imported into `DAY_CHILD_ROUTES`), add `focusAskAi?: boolean` to `HistoryState`, define `parseAskAiSearch` returning `{ section }`, and register `askAiRoute` with `staticData: { foodLayout: 'pane' }`:

   ```ts
   // Inside `declare module '@tanstack/react-router' { interface HistoryState { ... } }`:
   focusAskAi?: boolean;

   export interface AskAiSearch {
     readonly section?: string | undefined;
   }

   export function parseAskAiSearch(search: Record<string, unknown>): AskAiSearch {
     return { section: parseAddFoodSearch(search).section };
   }

   function askAiRoute(dayRoute: AnyRoute): AnyRoute {
     return createRoute({
       getParentRoute: () => dayRoute,
       path: 'ask-ai',
       staticData: { foodLayout: 'pane' },
       validateSearch: parseAskAiSearch,
       component: lazyRouteComponent(() => import('./ask-ai/AskAiPage'), 'AskAiRoute'),
     });
   }

   // With both B5b-1 and B5c merged:
   export const DAY_CHILD_ROUTES: readonly RouteFactory[] = [addRoute, scanRoute, askAiRoute];
   ```

### 4. Visual Check (`.shots/B5a/`) & F1 Pitfalls Audit

- **Visual inspection (`.shots/B5a/`, all 23 PNGs across `390×844` and `1440×900` + live verification screenshots):**
  - **Diary (`diary-*.png`):** Dark-only D2 lavender surfaces and contrast (`#0B0D12`–`#1C2130`, `#9B8CFF` accent, neutral slate when over target), crisp `MacroSummary` ring and macro bars, `"Micronutrients"` button label, two-line food name wrap without horizontal clipping, short date heading at `390×844` and long date heading at `1440×900`, clean Timeline / Multi-select bulk bar / Micronutrients sheet layouts, and Numbers-light replacing the energy ring with the Protein bar while keeping Protein, Carbs, Fat, and Fiber and hiding all `kcal`/`kJ` figures.
  - **Add Food (`add-*.png`):** `Quick Add | Multi-Add` `SegmentedControl` inside `[data-quick-mode-row]` with trailing space for `B5c`'s `Ask AI` link, non-blocking inline Quick Add plausibility warning directly under Energy, two-line food row wrap on long USDA descriptions, and `≥ 44×44 px` controls across mobile and desktop `SplitPane`.
  - **Today & Settings (`today-cards-*.png`, `settings-diary-*.png`):** Clean `NutritionCard` and `WaterCard` hierarchy, Remaining/Consumed toggle, `+250 ml` / `+500 ml` / `Custom` water buttons, and aligned section start-time inputs on `/settings/diary`.
- **F1 Pitfalls checklist (`docs/task-specs/_feature-common.md:119-156`):**
  - Clock fields (`inputMode` omitted, shared `parseClock` for `7:30`, `07:30`, `7.30`, `730`, `1330`): **PASS**.
  - Heading order (`h1 → h2` at `< 1024 px`, `h2 → h3` in desktop pane/section): **PASS** (0 axe violations live).
  - Retryable lazy chunks & no `beforeunload` (`retryableLazy` + `pagehide`/`pageshow(persisted)`): **PASS** (verified offline → online retry in Chromium & WebKit).
  - One write per user action (`putMany` / `put` per batch/save): **PASS**.
  - Side effects only after write succeeds: **PASS**.
  - Validate before storing (`parseClock`, `parseLocaleDecimal`, `DIARY_SECTIONS_MAX`, `FOOD_LINES_MAX`, `MAX_RECORD_BYTES` / `isRecordTooLargeError`): **PASS**.
  - Every async state handled (`useLiveQuery` / `useDerived`): **1 minor follow-up** (`useDerived` `status === 'error'` when `value === undefined`; see New Issue 1).
  - Shared code stays shared (`useNutritionDaily` across Diary, MicrosSheet, and Today `NutritionCard`; `@castiron/core/units` conversions): **PASS**.
  - Numbers-light on every screen: **PASS**.
  - Public exports in `index.ts` & Zod-free initial bundle (`174.83 KB` gzip): **PASS**.
  - `isPending` on unmounting `@/ui/Button` (K33): **1 nit follow-up** (see New Issue 2).
  - Plain search-param parsers owning every key & zero `useSearch` casts: **PASS**.

### 5. New Issues (Non-Blocking)

1. **`[minor]` `useDerived` error state (`status === 'error'` with `value === undefined`) leaves `<LoadingSkeleton>` mounted indefinitely**
   - **Where:** `apps/web/src/features/nutrition/diary/DiaryPage.tsx:122-125,282-284`, `apps/web/src/features/nutrition/diary/MicrosSheet.tsx:36,49-51`, `apps/web/src/features/nutrition/today/NutritionCard.tsx:20-21,41-42`, and `apps/web/src/features/nutrition/add/AddFoodPage.tsx:354-364` (`UsageTab`).
   - **What is wrong:** When `getDerived` rejects before any value has been cached (`value === undefined`), `useDerived` (`apps/web/src/db/derived.ts:150,169`) sets `status: 'error'` and stops retrying (`failed = true`). All four call sites check only `dayRow === undefined` / `sums === null` / `!usage.value` without checking `status === 'error'`, which leaves `<LoadingSkeleton>` mounted indefinitely (`_feature-common.md:139`). Practical impact is low because `readNutritionDaily` and `computeUsage` fail only if local IndexedDB itself fails.
   - **Exact proposed fix:** In `DiaryPage` and `NutritionCard`, throw when `daily.status === 'error' && dayRow === undefined` (`if (daily.status === 'error' && dayRow === undefined) throw new Error('Failed to derive daily nutrition');`) so `DiaryErrorBoundary` / `CardErrorBoundary` renders `<ErrorState>` with `"Try again"` (remounting the component and resetting `useDerived`). In `MicrosSheet`, render `<ErrorState>` inside the sheet when `daily.status === 'error' && daily.value === undefined`, and in `UsageTab` (`AddFoodPage.tsx:354-364`), render `<ErrorState>` with a local retry key remounting `UsageTab` when `usage.status === 'error' && usage.value === undefined`.

2. **`[nit]` Unmounting `isPending` submit buttons trigger K33's 7 s live-announcer `role="img"`, five E2E titles omit `[STORY-ID]`, and `routes.tsx:41` JSDoc lists Ask AI under `modal`**
   - **Where:** `apps/web/src/features/nutrition/add/ServingPicker.tsx:97`, `apps/web/src/features/nutrition/diary/EntryEditSheet.tsx:283`, `apps/web/src/features/nutrition/add/MultiAddPanel.tsx:325,372`; `e2e/nutrition-links.spec.ts:32,48,54,61`, `e2e/nutrition-wellbeing.spec.ts:71` (plus `[NU-2]` on `FD-10`/`FD-8` in `e2e/nutrition-add.spec.ts:30,55`); and `apps/web/src/features/nutrition/routes.tsx:41`.
   - **What is wrong:** Passing `isPending` to `@/ui/Button` on submit buttons that unmount immediately on save leaves React Aria's `[data-live-announcer] [role="img"]` referencing the unmounted button's `aria-labelledby` ID for ~7 s (`KNOWN_ISSUES.md` K33, `_feature-common.md:151-152`, currently masked in nutrition E2E by `e2e/fixtures/nutrition/axe.ts:14-25`). Separately, five E2E test titles omit a `[STORY-ID]` prefix (`_feature-common.md:166`) and `routes.tsx:41` lists `"B5c's Ask AI"` under `modal` instead of `pane` (`screens/food.md:303`, `B5c.md:55`).
   - **Exact proposed fix:** Use `isDisabled={isPending}` / `isDisabled={busy}` instead of `isPending` on those four unmounting submit buttons until K33 is fixed in `ui/Button`; prefix the five E2E test titles in `nutrition-links.spec.ts` and `nutrition-wellbeing.spec.ts` with `[NU-1]` / `[WB-2]` (and update `nutrition-add.spec.ts:30,55` to `[FD-10]` / `[FD-8]`); and move `"B5c's Ask AI"` from the `modal` bullet (`routes.tsx:41`) to the `pane` bullet (`routes.tsx:39`).
