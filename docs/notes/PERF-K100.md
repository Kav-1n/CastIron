# PERF-K100 — Faster cold Today cards on slow 4G

## Outcome
- **Branch:** `Kav1n/perf-k100` (branched from `892636f`; `origin/Kav1n/feat-fitness-nutrition-app`
  moved to `be343c4` with docs-only updates, app/tests/scripts identical).
- **Result (latest counted full-catalog run, fix round 1; chunk groups unchanged since):** Cold
  `/today` cards over slow 4G (`562.5 ms` RTT, `1,474.56 Kbps` down, full catalog) fill in
  **3.32x–3.84x sooner** (about `3.3x–3.8x`):
  - **Case A (`A-cold`, 4x CPU):** `allCards` `19,010.5 ms -> 5,731.5 ms` (**-13.28 s / -69.9%**),
    `firstCard` `5,335.5 ms`, FCP `3,564 ms`, wall `6,403 ms`.
  - **Case B (`B-cold`, 1x CPU, iPhone 15 Pro):** `allCards` `18,399.3 ms -> 4,797.0 ms`
    (**-13.60 s / -73.9%**), `firstCard` `4,716.4 ms`, FCP `2,916 ms`, wall `5,412 ms`.
  - *Round 1 history (pre-fix-round, before restoring light shell widgets):* `3.46x–3.87x`
    (Case A `18,934.0 -> 5,476.6 ms`, `-71.1%`; Case B `18,302.1 -> 4,724.5 ms`, `-74.2%`).
  - **`perf:lcp` (Lighthouse 13.7.0, `[counted]`):** improved across every case (cold LCP `-2%` to
    `-4%`, warm LCP `-32%` to `-50%`, TBT `-25%` to `-100%`, cold JS transfer `-40%`).
  - **`check:bundle`:** initial JS dropped `193.20 KB -> 184.15 KB` gzip (`15.85 KB` headroom,
    up from `6.80 KB`), `0` Zod/table schemas in initial route, acyclic `shell-shared`,
    `0.11 KB` preload lists, all 4 lazy CSS preloads intact.
  - **Visible UI changes:** card order, content, skeletons, CLS (`<= 0.0202`, `0` hint fallbacks),
    SW precache, and card-level chunk boundaries are unchanged; the only visible changes are the
    busy spinner on a cold first tap and the inline retry when a control's file fails (see
    `## Sheet` below).

## Root cause & chunk chain (before vs after)
On `892636f`, cold `/today` over slow 4G (HTTP/1.1, 6 connections/origin, `562.5 ms` RTT) suffered
two compounding request waterfalls:
1. **Before FCP (50 initial JS chunks):** ~40 sub-3 KB micro-chunks queued across ~9 HTTP/1.1 rounds,
   pushing FCP to `7.08 s` (Case A) / `6.46 s` (Case B).
2. **After FCP (110 lazy Today-card chunks, static depth 9, live CDP depth 7):**
   - `Progress` `TodayCardEntry` used a 2-level dynamic import (`lazyPages` -> `TodayCard`).
   - `WaterPanel` statically imported `ModalDialog` + `TextField` (`Dialog`, `Autocomplete`,
     `useLoadMoreSentinel` ~145 KB) even when its custom-amount modal was closed.
   - `TrainingTodayCard` statically imported `StartRoutineSheet`, `useReadinessStart`, `GymSwitcher`,
     workout start/skip engines, and eagerly read all 903 `catalogExercises` on every cold `/today`.
   - With `BND-preload` dropping JS preload lists from initial chunks, each static import hop added
     another `562.5 ms` RTT round trip.

### Static graph & live Case A CDP probe (full catalog, `562.5 ms` RTT, 4x CPU)
| Metric | Before (`892636f`) | After (`Kav1n/perf-k100`) |
|---|---|---|
| Initial JS chunks (`perf:chunks`) | `50` | `11` (budget `<= 13` after fix r2) |
| Lazy JS chunks total (`perf:chunks`) | `274` (`877.32 KB` gz) | `190` (`846.46 KB` gz) |
| Reachable lazy chunks from Today cards | `110` (`576.0 KB` raw) | `5` (`today-cards`, `today-shared`, etc.) |
| Deepest static lazy chain | `9` (see chains below) | `3` (`today-cards -> today-shared -> schema-zod`) |
| Static importers of `today-cards` | n/a | `0` (isolated to `/today`) |
| Static cycles across build | `0` | `0` |
| Live CDP total requests (Case A cold) | `168` (`163` JS, `2` data) | `25` (`21` JS, `1` data) |
| Live CDP deepest initiator chain | `7` (see chains below) | `4` (`/today -> app-shell -> today-shared -> Form`) |
| Live CDP single-visit wall time | `19,761 ms` | `9,242 ms` (`0` console/page errors) |

Deepest chains:
- Static before (depth 9):
  `TrainingTodayCard -> StartRoutineSheet -> GymSwitcher -> gymWrite -> gyms -> hooks -> records -> schema -> common`
- Live CDP before (depth 7):
  `/today -> PhoneAddMenu -> lazyPages -> TodayCard -> derived -> strengthHistory -> strength`
- Static after (depth 3):
  `today-cards -> today-shared -> schema-zod` (plus parallel leaves `Form`, `ShadowTreeWalker`)
- Live CDP after (depth 4): `/today -> app-shell -> today-shared -> Form`

## Design & why
1. **Defer closed-modal & click-only code off cold Today cards:**
   - `apps/web/src/features/progress/TodayCardEntry.tsx`: direct `import('./TodayCard')` instead of
     routing through `lazyPages.tsx` (removes a serial dynamic-import hop).
   - `apps/web/src/features/nutrition/diary/WaterCustomDialog.tsx` + `WaterPanel.tsx`: lazily loads
     `ModalDialog` + `TextField` only when `customOpen` becomes true.
   - `apps/web/src/features/training/today/ReadinessBridge.tsx` + `TrainingTodayCard.tsx`: lazily
     loads `StartRoutineSheet` on open, `ReadinessBridge` (`useReadinessStart`) only when
     `settings.training.readinessPrompt` is true, `GymSwitcher` via `../hosts` only when `>= 2`
     gyms exist, and workout start/skip/substitution modules inside click handlers (also removes the
     eager cold `catalogExercises.getAll()`).
2. **Acyclic `codeSplitting.groups` in `apps/web/vite.config.ts` (`includeDependenciesRecursively: false`):**
   - Initial route: `shell-shared` (leaf shell/UI/lib/router/icons), `db-open` (Dexie + initial DB
     helpers strictly above `shell-shared`), `app-shell` (already-initial shell/routes/registry).
     Drops initial JS from 50 -> 11 chunks (fits in 2 HTTP/1.1 rounds after HTML) and improves
     gzip dictionary sharing (`-9.07 KB` initial gzip).
   - Lazy Today: `today-cards` (Today-only card components; `0` static importers), `today-shared`
     (shared lazy UI/DB/domain helpers), `schema-zod` (leaf Zod + table schemas + `core/units`,
     strictly below `today-shared` and excluded from initial route).
   - **Deliberate exclusions from `today-cards` (verified by E2E):**
     - `noticeHints.ts` stays its own zero-lazy-dep boot chunk so `TodayPage` completes the 300 ms
       boot notice-height race without CLS (`e2e/ui-refresh-today.spec.ts`, `fallbackCount: 0`).
     - `NutritionCard`, `CheckInDueCard`, and `TodaySyncBadge` stay separate chunks so per-card
       failure/retry boundaries and desktop `TodaySyncBadge` skip rules keep working
       (`e2e/nutrition-today.spec.ts`, `e2e/chunk-recover.spec.ts`, `e2e/shell.spec.ts`). They fetch
       in parallel with `today-cards` in the same HTTP/1.1 round (`0` extra RTTs).
3. **Regression guard (`scripts/perf/route-chunks.ts` + `scripts/perf/route-chunks.test.ts`):**
   - `npm run perf:chunks` checks `today-cards` presence, isolation (`0` static importers, not in
     initial route, directly dynamically imported from initial chunks with `0` lazy-barrel hops),
     acyclicity (`0` cycles), static depth (`<= 4`, currently `3`), reachable lazy chunks (`<= 6`,
     currently `5`), initial JS chunk count (`<= 13`, currently `11`), E2E-referenced assets,
     `noticeHints` isolation, and shell widget closures, and writes `test-results/q4/chunks.json`.

## Performance measurements (full catalog)

### `perf:today-cards` (slow 4G `562.5 ms` RTT, `1,474.56 Kbps` down, 3 runs/case)
Before: `892636f`, load `15.56 -> 14.87` (report only). After: `Kav1n/perf-k100`, load `8.99 -> 6.74` (counted).

| Metric | Before (`892636f`) | After (`Kav1n/perf-k100`) | Delta |
|---|---:|---:|---:|
| A-cold FCP / LCP | `7,076 ms` | `3,440 ms` | `-51.4%` |
| A-cold `h1` | `7,065.4 ms` | `3,435.9 ms` | `-51.4%` |
| A-cold `firstCard` | `18,466.8 ms` | `5,267.3 ms` | `-71.5%` |
| A-cold `allCards` | `18,934.0 ms` | `5,476.6 ms` | `-71.1%` |
| A-cold cards (`nutr/water/train/wt/prog`) | `18.8/18.7/18.7/18.9/18.6 s` | `5.40/5.27/5.32/5.43/5.48 s` | `-71%` |
| A-cold blocking (FCP->cards / total) | `40 ms` / `446 ms` | `30 ms` / `342 ms` | `-10 ms` / `-104 ms` |
| A-cold wall / visit | `19,594 ms` | `6,104 ms` | `-68.8%` |
| B-cold FCP / LCP | `6,460 ms` | `2,868 ms` | `-55.6%` |
| B-cold `h1` | `6,446.7 ms` | `2,857.2 ms` | `-55.7%` |
| B-cold `firstCard` | `17,309.4 ms` | `4,663.9 ms` | `-73.1%` |
| B-cold `allCards` | `18,302.1 ms` | `4,724.5 ms` | `-74.2%` |
| B-cold cards (`nutr/water/train/wt/prog`) | `17.6/17.3/17.3/18.2/18.3 s` | `4.71/4.66/4.69/4.72/4.72 s` | `-73%` |
| B-cold blocking (FCP->cards / total) | `0 ms` / `9 ms` | `0 ms` / `0 ms` | `0 ms` / `-9 ms` |
| B-cold wall / visit | `18,909 ms` | `5,302 ms` | `-72.0%` |

### `perf:lcp` (Lighthouse 13.7.0, full catalog, 5 runs/case)
Before: `892636f`, load `48.58 -> 35.4` (report only).
After: `Kav1n/perf-k100`, load `6.76 -> 4.15` (counted, all 4 `[PASS]`).

| Case | LCP med (p95) | FCP | TBT | CLS | JS xfer |
|---|---:|---:|---:|---:|---:|
| `A-cold` before | `1,009.18` (`1,124.84`) ms | `1,009.18 ms` | `6,331.37 ms` | `0.01` | `552.0 KB` |
| `A-cold` after | `953.67` (`955.19`) ms | `953.67 ms` | `4,749.50 ms` | `0.01` | `331.3 KB` |
| `A-warm` before | `994.23` (`1,445.10`) ms | `160.10 ms` | `1,371.00 ms` | `0.01` | `0.0 KB` |
| `A-warm` after | `501.12` (`665.34`) ms | `18.01 ms` | `265.82 ms` | `0.01` | `0.0 KB` |
| `B-cold` before | `957.61` (`1,008.62`) ms | `957.61 ms` | `1,794.50 ms` | `0.01` | `555.3 KB` |
| `B-cold` after | `914.87` (`917.46`) ms | `914.87 ms` | `547.00 ms` | `0.01` | `331.3 KB` |
| `B-warm` before | `255.87` (`308.60`) ms | `41.12 ms` | `25.48 ms` | `0.00` | `0.0 KB` |
| `B-warm` after | `173.03` (`181.53`) ms | `18.01 ms` | `0.00 ms` | `0.00` | `0.0 KB` |

## Files changed
- **Shared config & scripts touched:**
  - `apps/web/vite.config.ts` (`build.rolldownOptions.output.codeSplitting.groups`)
  - `package.json` (`test:scripts` glob + `perf:chunks` in `ci`)
- **App & unit tests:**
  - `apps/web/src/app/routeChunkGuard.ts`
  - `apps/web/src/lib/quietLazy.ts`
  - `apps/web/src/features/progress/TodayCardEntry.tsx`
  - `apps/web/src/features/progress/TodayCard.test.tsx`
  - `apps/web/src/features/progress/lazyPages.tsx`
  - `apps/web/src/features/nutrition/diary/WaterPanel.tsx`
  - `apps/web/src/features/nutrition/diary/WaterPanel.test.tsx`
  - `apps/web/src/features/nutrition/diary/WaterCustomDialog.tsx` (new)
  - `apps/web/src/features/training/components/ActiveWorkoutSlot.tsx`
  - `apps/web/src/features/training/components/ChunkCardBoundary.tsx`
  - `apps/web/src/features/training/gyms.test.tsx` (new)
  - `apps/web/src/features/training/today/TrainingTodayCard.tsx`
  - `apps/web/src/features/training/today/TrainingTodayCard.test.tsx`
  - `apps/web/src/features/training/today/ReadinessBridge.tsx` (new)
- **Perf guard & tests:**
  - `scripts/perf/route-chunks.ts`
  - `scripts/perf/route-chunks.test.ts` (new)
- **Docs:**
  - `docs/notes/PERF-K100.md` (this note)

## Commands & verification
- `npm run data:build && npm run build && npm run data:check-dist`: rc `0` (`source=full`, `13,390`
  foods, `903` exercises, `1,000` UPC shards).
- `scripts/heavy.sh` (full catalog, `dbus-run-session`):
  - Live Case A CDP probe: rc `0`, load `10.47` (`25` reqs, `21` JS, depth `4`, wall `9,242 ms`).
  - `npm run perf:today-cards -- --project=desktop-chromium`: rc `0`, load `8.99 -> 6.74` (counted).
  - `npm run perf:lcp`: rc `0`, load `6.76 -> 4.15` (peak `6.76`, counted, all 4 cases `[PASS]`).
- Restored fixtures (`rm -rf apps/web/public/data && npm run build`): rc `0`,
  `apps/web/public/data/manifest.json` `"source": "fixtures"`.
- `npm run check:bundle`: rc `0` (`184.13 KB` gzip, `15.87 KB` headroom, acyclic `shell-shared`).
- `npm run perf:chunks`: rc `0` (`11/16` initial, `5/8` lazy reachable, depth `3/4`, `0` importers,
  `0` cycles).
- `node --test scripts/perf/route-chunks.test.ts`: rc `0` (`9/9` at round 1; `14/14` and `46/46` via
  `npm run test:scripts` after fix round 2).
- `npm run typecheck`: rc `0`.
- `LINT_BASE=892636f npm run lint:changed`: rc `0` (`9` files).
- `npx prettier --check` on all changed files + `> 120` char diff check: rc `0` (`0` lines `> 120`).
- Targeted Vitest (`--maxWorkers=2`): `37/38` files (`321/322` tests) passed; lone timeout in
  unrelated `StrengthDetail.test.tsx` under server load passed `11/11` solo (`--maxWorkers=1`).
- Single-spec E2E (`dbus-run-session -- nice -n 10 --workers=1`, `E2E_PORT=4964`, fixture build):
  - `e2e/ui-refresh-today.spec.ts` (`desktop-chromium`): rc `0` (`10/10` passed, all CLS `<= 0.0202`,
    `fallbackCount: 0` across all 3 CLS suites).
  - `e2e/ui-refresh-today.spec.ts` (`iphone-webkit`): rc `0` (`7` passed, `3` skipped).
  - `e2e/nutrition-today.spec.ts` (`desktop-chromium`): rc `0` (`3/3` passed).
  - `e2e/nutrition-today.spec.ts` (`iphone-webkit`): rc `0` (`3/3` passed).
  - `e2e/db-sw.spec.ts` (`desktop-chromium`): rc `0` (`2/2` passed).
  - `e2e/chunk-recover.spec.ts` (`desktop-chromium`): rc `0` (`2/2` passed).
  - `e2e/shell.spec.ts -g "SyncBadge|TodaySyncBadge"` (`desktop-chromium`): rc `0` (`3/3` passed).

## Open issues & follow-ups
- `today-shared` (`76.54 KB` gz) and `schema-zod` (`37.05 KB` gz) still transfer Zod + all table
  schemas on cold `/today` reads because `db/read/records.ts` uses `TABLES`/`applyDefaults`. A
  future read-only fast path without Zod could cut another ~37 KB gzip off cold Today transfer.

---

## Fix round

### 1. Shell widgets light again
- Removed `ActiveWorkoutSlot`, `SyncBadge`, `sync/status.ts`, and SyncBadge's 7 Lucide icons from
  `today-shared` in `apps/web/vite.config.ts`.
- Replaced `useMeta('restTimer')` (which lived in `db/hooks.ts` inside `today-shared`) in
  `apps/web/src/features/training/components/ActiveWorkoutSlot.tsx` with
  `useLiveQuery(() => getMeta(getDb(), 'restTimer'), [])` using `db-open` directly.
- Initial-route gzip cost: `+0.01 KB` (`184.13 KB -> 184.14 KB`, `15.86 KB` headroom; nothing moved
  into initial chunks).
- Extra-closure gzip sizes (`slot_closure.py`, minus initial route, gzip -9; zero `today-shared` or
  `schema-zod` in any widget):

| Widget | Batch 17 | Old tip (`ed0563ec`) | Fixed tip | Cap | Extra chunks |
|---|---:|---:|---:|---:|---|
| `ActiveWorkoutSlot` | `43.4 KB` | `119.0 KB` (no chunk) | `0.74 KB` | `45.00 KB` | `ActiveWorkoutSlot` (1) |
| `SyncBadge` | `2.55 KB` | `119.0 KB` (no chunk) | `2.49 KB` | `3.00 KB` | `SyncBadge`, `refresh-cw` (2) |
| `SidebarSyncBadge` | `2.96 KB` | `119.3 KB` | `2.90 KB` | `3.50 KB` | `4` (`SyncBadge`, `refresh-cw`, `status`) |
| `TodaySyncBadge` | `2.99 KB` | `119.3 KB` | `2.93 KB` | `3.50 KB` | `4` (`SyncBadge`, `refresh-cw`, `status`) |

### 2. E2E-referenced chunks & assets in `apps/web/dist/assets/`
Grep of `e2e/` (`page.route`, `chunk(...)`, `allowedConsoleErrors`, `request.url`) also surfaced
`ReadinessPromptSheet` (`e2e/visual/train-states.visual.ts`), `DiaryPage`
(`e2e/visual/food-states.visual.ts`), and `noticeHints` (`e2e/ui-refresh-today.spec.ts`). All 18
exist in the built output:
- `ActiveWorkoutSlot`: `ActiveWorkoutSlot-BndRAb6D.js` (`e2e/chunk-unload.spec.ts`)
- `ActiveWorkoutBar`: `ActiveWorkoutBar-RvywdkVS.js` (`e2e/visual/q3-1-extra.visual.ts`)
- `SyncBadge`: `SyncBadge-1lQNkSf3.js` (`e2e/shell.spec.ts`)
- `SidebarSyncBadge`: `SidebarSyncBadge-CYbE0ReD.js` (`e2e/shell.spec.ts`)
- `TodaySyncBadge`: `TodaySyncBadge-DPC3Ib39.js` (`e2e/shell.spec.ts`)
- `engine`: `engine-Bf312ZQ7.js` (`e2e/sync.spec.ts`)
- `NutritionCard`: `NutritionCard-mwqh74bg.js` (`e2e/chunk-recover.spec.ts`, `e2e/nutrition-today.spec.ts`)
- `CheckInDueCard`: `CheckInDueCard-DXLLAsg0.js` (`e2e/visual/q3-1-extra.visual.ts`)
- `ProfileFields`: `ProfileFields-D31DZqrL.js` (`e2e/onboarding-flow.spec.ts`)
- `ProgramOnboardingStep`: `ProgramOnboardingStep-B1U4MBr6.js` (`e2e/visual/body-states.visual.ts`)
- `WellbeingSettings`: `WellbeingSettings-DqHyWnk7.js` (`e2e/wellbeing-wellbeing.spec.ts`)
- `MoreHub`: `MoreHub-Gmur7Kdr.js` (`e2e/route-error.spec.ts`, `e2e/shell.spec.ts`)
- `MuscleMapCanvas`: `MuscleMapCanvas-BMRwvZsF.js` (`e2e/chunk-unload.spec.ts`, `e2e/muscle-map.spec.ts`)
- `ReadinessPromptSheet`: `ReadinessPromptSheet-TtTwqjWN.js` (`e2e/visual/train-states.visual.ts`)
- `DiaryPage`: `DiaryPage-BbvNo9gX.js` (`e2e/visual/food-states.visual.ts`)
- `noticeHints`: `noticeHints-rBRVnk4Z.js` (`e2e/ui-refresh-today.spec.ts`)
- `figtree`: `figtree-latin-ext-wght-normal-DCwSJGxG.woff2`, `figtree-latin-wght-normal-D_ZTVpCC.woff2`
- `catalog`: `catalog-O4iH-vrR.js` (`e2e/chunk-recover.spec.ts`; regex also accepts `catalog.worker-*.js`)

### 3. CI guard
- Extended `scripts/perf/route-chunks.ts` with `checkRequiredE2eAssets`,
  `analyzeShellWidgetClosures`, `checkShellWidgetClosures`, and `checkNoticeHintsIsolation`, and
  added unit tests in `scripts/perf/route-chunks.test.ts` (13 tests; `npm run test:scripts` 45/45).
- Updated `package.json` in exactly two lines:
  - `test:scripts`: `node --test scripts/*.test.ts scripts/perf/*.test.ts`
  - `ci`: runs `npm run perf:chunks` right after `npm run check:bundle`
- Throwaway proof (putting `components/ActiveWorkoutSlot` back into `today-shared`): `npm run build`
  followed by `npm run perf:chunks` exited `1` with:
  `FAIL: Missing E2E-referenced asset ActiveWorkoutSlot (e2e/chunk-unload.spec.ts; K100).` and
  `FAIL: Shell widget ActiveWorkoutSlot has no dedicated chunk (was it merged into today-shared?; K100).`
  Reverted and confirmed `npm run perf:chunks` exited `0`.

### 4. Other routes (cold visits, `892636f` vs fixed tip)
Measured in one `scripts/heavy.sh` ticket (load `30.72 -> 15.50`, loaded/report-only; identical
fixture data on both sides, gzip-enabled local server, slow 4G `562.5 ms` RTT / `1,474.56 Kbps`
down, 4x CPU, SW blocked, 3 runs/route):

| Route | JS reqs (Before->After) | JS xfer gz (Before->After) | Depth | `h1` med (Before->After) | Delta |
|---|---:|---:|---:|---:|---:|
| `/food` | `130 -> 53` | `414.7 -> 420.8 KB` | `6 -> 6` | `15,298 -> 8,135 ms` | `-46.8%` |
| `/train` | `113 -> 43` | `373.9 -> 389.5 KB` | `6 -> 6` | `13,375 -> 7,055 ms` | `-47.3%` |
| `/progress` | `123 -> 34` | `397.5 -> 380.3 KB` | `8 -> 7` | `15,100 -> 6,589 ms` | `-56.4%` |
| `/body` | `114 -> 42` | `409.1 -> 426.2 KB` | `6 -> 6` | `13,989 -> 7,275 ms` | `-48.0%` |
| `/more` | `64 -> 22` | `256.3 -> 317.4 KB` | `5 -> 5` | `8,786 -> 5,095 ms` | `-42.0%` |
| `/settings` | `62 -> 19` | `255.4 -> 313.4 KB` | `6 -> 5` | `8,430 -> 5,154 ms` | `-38.9%` |

- Every route is `39%–56%` faster to `h1` (zero regressions).
- **HTTP/2 caveat:** Production runs on Cloudflare over HTTP/2 (multiplexed streams), which does not
  incur the 6-connection HTTP/1.1 queueing seen on the local Node test server. On HTTP/2 the real
  gain comes from fewer sequential dependency round trips (static depth `9 -> 3` on `/today`,
  `8 -> 7` on `/progress`, `6 -> 5` on `/settings`), smaller initial gzip (`-9.06 KB`), and deferred
  cold modals; `/more` and `/settings` trade ~58–61 KB extra `today-shared` transfer (~330 ms at
  `1.47 Mbps`) for removing 1 static hop (`562.5 ms` on slow 4G).

### 5. First taps, idle warm-up & pending screenshots
- Added synchronous double-tap refs (`startingRef`, `skippingRef`, `readinessOpeningRef`,
  `customOpeningRef`) plus immediate `isPending` + `isDisabled` (`disabled`, `aria-busy="true"`,
  spinner, polite live announcement) on `Start <routine>`, `Start empty workout`, `Skip day`, and
  `Custom amount` (`WaterPanel.tsx`, `TrainingTodayCard.tsx`).
- Added `runWhenIdle` warm-up after the cards render (off the cold critical path): warms
  `WaterCustomDialog`, `StartRoutineSheet`, workout start/skip modules, and (when readiness is on)
  `ReadinessBridge` + `ReadinessPromptSheet`.
- Measured tap-to-sheet after idle warm-up with readiness on: `221 ms` on `desktop-chromium` and
  `272 ms` on `iphone-webkit` (both `< 300 ms`).
- Pending-state screenshots saved (uncommitted) in `.shots/perf-k100/`:
  - `.shots/perf-k100/water-before-390.png` / `.shots/perf-k100/water-pending-390.png`
  - `.shots/perf-k100/water-before-1440.png` / `.shots/perf-k100/water-pending-1440.png`

### 6. Dialogs (focus return & close animation)
- Kept `WaterCustomDialog` (`customMounted`), `StartRoutineSheet` (`startSheetMounted`), and
  `ReadinessBridge` (`readinessMounted`) mounted after first open so `ModalDialog` / `Sheet`
  `useRestoreFocus(isOpen)` always observes `true -> false` and any close animation plays identically
  to `892636f` (note: neither `ModalDialog` nor `Sheet` defines `data-[exiting]` CSS animations on
  `892636f`).
- Verified on both `desktop-chromium` and `iphone-webkit`:
  - Custom water dialog: focus returns to `Custom amount` after Cancel, Escape, and Add water.
  - Readiness prompt: focus returns to `Start empty workout` after Cancel/Close and Escape; rating
    starts the workout and navigates to `/train/workout/$id`.
  - `StartRoutineSheet`: focus returns to `Start Upper A` after Cancel and Escape; `Start as planned`
    starts the workout and navigates to `/train/workout/$id`.

### 7. Nits
- `Skip day` label now uses `PROGRAM_COPY.skipDayLabel` directly (`PROGRAM_COPY` is already in
  `today-shared`, 0 extra chunks/bytes; duplicate `SKIP_DAY_LABEL` removed).
- `GymSwitcher` on `892636f` already returned `null` for `gyms.list.length < 2`
  (`apps/web/src/features/training/components/GymSwitcher.tsx:31-33`); confirmed by unit test.
- Added `apps/web/src/features/training/gyms.test.tsx` proving `useGyms().active` equals
  `activeGym(settings.gyms)` on default and multi-gym settings.

### 8. Merge fit with `perf-k99`
- Merged `origin/Kav1n/perf-k99` (`7c5ece8d`) into throwaway branch `k100-merge-k99-test` cleanly
  (0 conflicts):
  - `npm run build`: rc `0`.
  - `npm run check:bundle`: rc `0` (`184.21 KB` gzip, `15.79 KB` headroom).
  - `npm run perf:chunks`: rc `0` (all guards pass).
  - Emitted exactly 1 self-contained `catalog.worker-Bv6MjlaB.js` (`static imports: []`).
  - `e2e/db-csp.spec.ts` (`desktop-chromium`): rc `0` (`1/1` passed).
  - `e2e/db-sw.spec.ts` (`desktop-chromium`): rc `0` (`2/2` passed).
- Switched back to `Kav1n/perf-k100` and deleted `k100-merge-k99-test` (never pushed).

### Fix-round verification & full-catalog `perf:today-cards`
- Full-catalog `npm run perf:today-cards -- --project=desktop-chromium` (`scripts/heavy.sh`,
  `dbus-run-session`, 3 runs/case, load `10.98 -> 12.13`, **counted**):
  - **Case A (`A-cold`):** FCP `3,564 ms`, `firstCard` `5,335.5 ms`, `allCards` **`5,731.5 ms`**
    (`-69.9%` vs `892636f` counted `19,010.5 ms`), blocking `42 ms` (total `432 ms`), wall `6,403 ms`.
  - **Case B (`B-cold`):** FCP `2,916 ms`, `firstCard` `4,716.4 ms`, `allCards` **`4,797.0 ms`**
    (`-73.9%` vs `892636f` counted `18,399.3 ms`), blocking `0 ms` (total `5 ms`), wall `5,412 ms`.
  - (Also ran at load `15.86 -> 12.26`, report-only: `allCards` `5,448.8 ms` Case A / `4,710.9 ms` Case B.)
- Static & unit checks (fixture build restored, `"source": "fixtures"`):
  - `npm run check:bundle`: rc `0` (`184.14 KB` gzip, `15.86 KB` headroom).
  - `npm run perf:chunks`: rc `0` (`11/16` initial, `5/8` lazy, depth `3/4`, `0` importers, `0` cycles).
  - `npm run test:scripts`: rc `0` (`45/45` passed).
  - `npm run typecheck`: rc `0`.
  - `LINT_BASE=892636f npm run lint:changed`: rc `0` (`13` files).
  - `npx prettier --check` + `> 120` char diff check: rc `0` (`0` added lines `> 120` in code/note).
  - `npx vitest run --maxWorkers=2` on touched features & new tests (`7` files): rc `0` (`67/67` passed).
- Single-spec E2E (`dbus-run-session -- nice -n 10 --workers=1 --retries=0 --trace=off`, `E2E_PORT=4964`):
  - `e2e/chunk-unload.spec.ts`: Chromium rc `0` (`5` passed, `1` skipped, load `8.15`);
    WebKit rc `0` (`6/6`, load `5.58`).
  - `e2e/chunk-recover.spec.ts`: Chromium rc `0` (`2/2`, load `4.85`);
    WebKit rc `0` (`1` passed, `1` skipped, load `5.58`).
  - `e2e/nutrition-today.spec.ts`: Chromium rc `0` (`3/3`, load `6.33`); WebKit rc `0` (`3/3`, load `6.89`).
  - `e2e/db-sw.spec.ts`: Chromium rc `0` (`2/2`, load `10.35`); WebKit rc `0` (`2/2`, load `11.12`).
  - `e2e/shell.spec.ts -g "SyncBadge"`: Chromium rc `0` (`3/3`, load `12.06`, report only);
    WebKit rc `0` (`3/3`, load `11.50`).
  - `e2e/ui-refresh-today.spec.ts`: Chromium rc `0` (`10/10`, strict CLS `<= 0.0202`, `0` fallbacks,
    load `14.79`, report only); WebKit rc `0` (`7` passed, `3` skipped, load `23.92`, report only).

---

## Fix round 2

Addresses every item from `docs/notes/PERF-K100-review.md` (`14e3dc20`: `M1`, `m1–m5`, `n1`,
`n3–n6`; `n2` needed no change). `apps/web/vite.config.ts` chunk groups did not change, so
`perf:today-cards` was not re-run.

### 1. M1 — `ReadinessBridge` failure resilience
- Added optional `onError?: (error: unknown) => void` to `ChunkCardBoundary`
  (`apps/web/src/features/training/components/ChunkCardBoundary.tsx`), invoked in `componentDidCatch`.
- Wrapped `<LazyReadinessBridge>` in `TrainingTodayCard.tsx` inside
  `<ChunkCardBoundary silent widget="readinessBridge" onError={handleReadinessBridgeError}>`.
- Added `readinessBridgeFailedRef` and `pendingReadinessRef`: whether `ReadinessBridge` fails at
  mount or while a tap is pending, the Training card and Start buttons stay intact and Start falls
  back immediately to starting without check-in (`request.onStart(null)`).
- Unit test in `apps/web/src/features/training/today/TrainingTodayCard.test.tsx` verifies card
  survival and fallback start on `ReadinessBridge` chunk failure.

### 2. m1 — Boundaries on `WaterCustomDialog` & `StartRoutineSheet`
- Added local `WaterDialogBoundary` in `apps/web/src/features/nutrition/diary/WaterPanel.tsx`
  catching `LazyWaterCustomDialog` chunk failures with inline `"Couldn't open custom amount."` +
  `"Try again"` while keeping the Water heading and preset buttons intact and usable.
- Wrapped `<LazyStartRoutineSheet>` in `TrainingTodayCard.tsx` inside
  `<ChunkCardBoundary widget="startRoutineSheet" message="Couldn't open the start options.">` and
  removed the eager `await import('../programs/StartRoutineSheet')` inside `startScheduledNow` so
  chunk failures hit the inline Retry boundary instead of a toast.
- Unit tests in `WaterPanel.test.tsx` and `TrainingTodayCard.test.tsx` verify inline error +
  Retry recovery while surrounding controls remain usable.

### 3. m2 — Friendly chunk-load error toast copy
- Moved `CHUNK_LOAD_ERROR_RE` and `isChunkLoadError(error: unknown)` into
  `apps/web/src/lib/quietLazy.ts` and re-exported `isChunkLoadError` from
  `apps/web/src/app/routeChunkGuard.ts` (single source of truth, zero duplicate regex, zero extra
  initial-route cost).
- Added `workoutActionErrorMessage(err, fallback)` in `TrainingTodayCard.tsx`: chunk-load errors
  toast `PROGRAM_COPY.couldNotStartWorkout` / `PROGRAM_COPY.couldNotSkipDay`, while domain errors
  keep `err.message`.
- Unit test in `TrainingTodayCard.test.tsx` verifies both chunk-load fallback copy and domain error
  preservation.

### 4. m3 — WebKit cold double-tap fix
- Removed `isDisabled={...}` while pending on `Custom amount` (`WaterPanel.tsx`) and `Start
  <routine>`, `Skip day`, and `Start empty workout` (`TrainingTodayCard.tsx`), keeping `isPending`
  (`aria-busy="true"`, `aria-disabled="true"`, spinner, press stripping) plus synchronous ref
  guards. Avoids toggling native `disabled` mid-tap (which broke WebKit's touch state machine).
- Re-ran the exact cold double-tap probe (hold lazy chunk, fire second tap `none` / `force-click` /
  `tap`, release chunk, press Escape, then tap 3 more times):

| Browser | Button | `none` | `force-click` | `tap` |
|---|---|---|---|---|
| `desktop-chromium` | `Custom amount` | `open,open,open` | `open,open,open` | `open,open,open` |
| `desktop-chromium` | `Start Upper A` | `open,open,open` | `open,open,open` | `open,open,open` |
| `iphone-webkit` | `Custom amount` | `open,open,open` | `open,open,open` | `open,open,open` |
| `iphone-webkit` | `Start Upper A` | `open,open,open` | `open,open,open` | `open,open,open` |

### 5. m4 — Dynamic-hop guard before `today-cards`
- Removed dead `export const loadTodayCard = () => import('./TodayCard');` from
  `apps/web/src/features/progress/lazyPages.tsx`.
- Added `findDynamicImports` and `buildDynamicImportGraph` to `scripts/perf/route-chunks.ts`;
  `checkTodayCardChunkGraph` now asserts `initialDynamicImporters.length > 0` and
  `lazyDynamicImporters.length === 0` (excluding `noticeHints-*.js`, which only prewarms hinted
  notices).
- Added unit test in `scripts/perf/route-chunks.test.ts` covering direct initial import,
  `noticeHints` prewarm, lazy-barrel hop (`lazyPages -> today-cards`), and unreferenced
  `today-cards`.
- Throwaway break `b3` proof (`TodayCardEntry` routed back through `lazyPages`): `npm run
  perf:chunks` exited `1` with:
  `FAIL: assets/today-cards-D_n4tzi9.js is dynamically imported via lazy hop chunk(s):
  assets/lazyPages-DGEL2yId.js (Today cards must be imported directly from the initial route;
  K100).`
  Reverted cleanly (`REVERTED_OK=0`).

### 6. m5 — Tightened guard caps & `perf-k99` merge check
Tightened caps in `scripts/perf/route-chunks.ts` and verified both standalone (`Kav1n/perf-k100`)
and merged with `origin/Kav1n/perf-k99` (`7c5ece8d`) on throwaway branch `k100-merge-k99-r2`
(0 conflicts, deleted afterwards, never pushed; emitted `catalog.worker-Bv6MjlaB.js`, `208.93 KB`
raw / `61.96 KB` gz):

| Guard | Old cap | New cap | `Kav1n/perf-k100` | Merged w/ `perf-k99` |
|---|---:|---:|---:|---:|
| Initial JS chunks | `16` | `13` | `11` | `11` |
| `today-cards` lazy reachable | `8` | `6` | `5` | `5` |
| `today-cards` static depth | `4` | `4` | `3` | `3` |
| `ActiveWorkoutSlot` extra gz | `45.00 KB` | `2.00 KB` | `0.74 KB` | `0.74 KB` |
| `SyncBadge` extra gz | `3.00 KB` | `2.90 KB` | `2.50 KB` | `2.49 KB` |
| `SidebarSyncBadge` extra gz | `3.50 KB` | `3.35 KB` | `2.90 KB` | `2.90 KB` |
| `TodaySyncBadge` extra gz | `3.50 KB` | `3.40 KB` | `2.93 KB` | `2.93 KB` |
| Initial JS gz | `200.00 KB` | `200.00 KB` | `184.15 KB` (`15.85` left) | `184.22 KB` (`15.78` left) |

### 7. Nits (`n1–n6`)
- `n1`: Guarded `WaterCustomDialog.tsx` `onReady` effect with `readyCalledRef` so it runs once on
  mount even when `onReady` changes identity.
- `n2`: Kept as-is (no change requested).
- `n3–n5`: Updated `## Files changed` to match all 19 branch files, removed the stale
  `test:scripts` open issue, wrapped all lines to `<= 120` chars, and marked round-1 runs with
  `load > 12` as `report only`.
- `n6`: Saved 12 additional Training before/pending screenshots (uncommitted) alongside the 4
  Water screenshots in `.shots/perf-k100/` (16 PNGs total):
  - `water-{before,pending}-{390,1440}.png`
  - `start-empty-{before,pending}-{390,1440}.png`
  - `start-routine-{before,pending}-{390,1440}.png`
  - `skip-day-{before,pending}-{390,1440}.png`

### Fix-round-2 verification (fixture build, `"source": "fixtures"`)
- `npm run typecheck`: rc `0`.
- `LINT_BASE=892636f npm run lint:changed`: rc `0` (`17` files).
- `npm run test:scripts`: rc `0` (`46/46` passed, including `14/14` in `route-chunks.test.ts`).
- `npx prettier --check` + `> 120` char diff & note check: rc `0` (`0` lines `> 120`).
- `npx vitest run --maxWorkers=2` on touched dirs (`31` files): rc `0` (`222/222` passed).
- `npm run build && npm run check:bundle && npm run perf:chunks`: rc `0` (`184.15 KB` gz, `15.85 KB`
  headroom; `11/13` initial, `5/6` lazy, depth `3/4`, `0` static importers, `1` initial dyn, `0`
  lazy dyn hops, `0` cycles).
- Throwaway `k100-merge-k99-r2` (`origin/Kav1n/perf-k99` `7c5ece8d`): `npm run build`,
  `npm run check:bundle` (`184.22 KB` gz), `npm run perf:chunks`: rc `0`; branch deleted.
- Single-spec E2E (`dbus-run-session -- nice -n 10 --workers=1 --retries=0 --trace=off`,
  `E2E_PORT=4964`; all 10 runs started at load `0.98–4.85`, all **counted**):
  - `e2e/chunk-unload.spec.ts`: Chromium rc `0` (`5` passed, `1` skipped, load `1.14`);
    WebKit rc `0` (`6/6`, load `2.98`).
  - `e2e/chunk-recover.spec.ts`: Chromium rc `0` (`2/2`, load `1.17`);
    WebKit rc `0` (`1` passed, `1` skipped, load `4.84`).
  - `e2e/nutrition-today.spec.ts`: Chromium rc `0` (`3/3`, load `1.07`);
    WebKit rc `0` (`3/3`, load `4.85`).
  - `e2e/shell.spec.ts -g "SyncBadge"`: Chromium rc `0` (`3/3`, load `0.98`);
    WebKit rc `0` (`3/3`, load `4.70`).
  - `e2e/ui-refresh-today.spec.ts`: Chromium rc `0` (`10/10`, strict CLS `<= 0.0202`, `0` fallbacks,
    load `1.30`); WebKit rc `0` (`7` passed, `3` skipped, load `4.68`).

---

## Fix round 3

Addresses minor finding `r1` from the `claude-opus` re-check of `9e0260f` (`3e6c6ff4` on
`origin/Kav1n/perf-k100-review`). `r2` and the optional Q3 nit are deferred to batch 18 follow-ups;
`r3` is handled outside this round.

### 1. r1 — Keep Start busy until `StartRoutineSheet` loads
- In `apps/web/src/features/training/today/TrainingTodayCard.tsx`, added
  `await import('../programs/StartRoutineSheet').catch(() => {});` right before
  `setStartSheetErrorKey((k) => k + 1)` inside the `unfitting.length > 0` branch of
  `startScheduledNow`.
- While the lazy sheet chunk is downloading, `starting` stays `true` (`aria-busy="true"`,
  `aria-disabled="true"`, spinner, no native `disabled`) and `startingRef` blocks double-taps.
  When the chunk resolves, the sheet opens immediately with zero busy gap; when the chunk fails,
  `.catch(() => {})` prevents a toast and lets the remounted `ChunkCardBoundary` render the inline
  `"Couldn't open the start options."` message with `"Try again"`.
- Ref guard, `isPending`, `startSheetErrorKey`, and Escape focus return are unchanged.
- Unit tests in `apps/web/src/features/training/today/TrainingTodayCard.test.tsx`:
  - Held `StartRoutineSheet` import: asserts `Start Upper A` stays `aria-busy="true"` and
    `aria-disabled="true"` (not natively disabled) with no dialog until the import resolves, then
    renders the dialog and clears `aria-busy`.
  - Rejected `StartRoutineSheet` import: asserts inline `chunk-card-error` (`"Couldn't open the
    start options."` + `"Try again"`), `"Skip day"` still present, `0` `[data-ui="toast"]` items,
    and empty assertive `alert` region.

### 2. Probe b3 evidence (two-gym seed, `StartRoutineSheet` held ~3 s & aborted)
Throwaway `e2e/k100-r3-probe.spec.ts` (deleted after running; `serviceWorkers: 'block'`, sampled
every ~170 ms after tapping `Start Upper Bench`):

- **`desktop-chromium` (load `13.96`, report only):**
  - Held (`intercepted=1`, `releaseAt=3281ms`, `openAt=3647ms`, `afterOpen={"busy":null,"dlg":1}`,
    `focusCycles=[true,true,true]`):
    - `t=91ms` through `t=3104ms` (18/18 samples: `91, 267, 443, 623, 798, 973, 1147, 1322, 1496,
      1671, 1864, 2038, 2217, 2393, 2568, 2744, 2920, 3104 ms`): every sample reported
      `busy=true ariaDis=true dis=false dlg=0`.
  - Aborted: `errVisible=true` (`"Couldn't open the start options."` + `"Try again"` + `"Skip day"`
    intact), `toasts=0`, `busyAfter=null`, `retryOpened=true` after unblocking and pressing
    `"Try again"` (`2/2` passed).
- **`iphone-webkit` (load `15.22`, report only):**
  - Held (`intercepted=2`, `releaseAt=3683ms`, `openAt=4099ms`, `afterOpen={"busy":null,"dlg":1}`,
    `focusCycles=[true,true,true]`):
    - `t=494ms` through `t=3508ms` (18/18 samples: `494, 672, 850, 1028, 1209, 1387, 1568, 1748,
      1924, 2103, 2280, 2457, 2634, 2809, 2984, 3159, 3334, 3508 ms`): every sample reported
      `busy=true ariaDis=true dis=false dlg=0`.
  - Aborted: `errVisible=true` (`"Couldn't open the start options."` + `"Try again"` + `"Skip day"`
    intact), `toasts=0`, `busyAfter=null` (test assertions passed; teardown `cspGuard` saw only
    WebKit's expected `TypeError: Importing a module script failed.` for the aborted chunk).

### 3. Fix-round-3 verification (fixture build, `"source": "fixtures"`)
- `npx prettier --check` on changed files: rc `0` (load `19.76`).
- `npm run typecheck`: rc `0` (load `19.76`).
- `LINT_BASE=892636f npm run lint:changed`: rc `0`, `17` files (load `17.85`).
- `npx vitest run apps/web/src/features/training --maxWorkers=2`: rc `0`, `45/45` files, `390/390`
  tests passed (load `15.86`).
- `npm run build`: rc `0`, fixture data `"source": "fixtures"` (load `11.79`).
- `npm run check:bundle`: rc `0`, `184.15 KB` gzip (`15.85 KB` headroom, load `11.41`).
- `npm run perf:chunks`: rc `0`, `11/13` initial, `5/6` lazy, depth `3/4`, `0` static importers,
  `1` initial dyn, `0` lazy dyn hops, `0` cycles, shell widgets `0.74/2.50/2.90/2.93 KB`
  (load `11.41`).
- Diff & note line-length check: `0` lines `> 120` chars.
- Single-spec E2E (`dbus-run-session -- nice -n 10 --workers=1 --retries=0 --trace=off`,
  `E2E_PORT=4964`):
  - `e2e/chunk-recover.spec.ts`: Chromium rc `0` (`2/2`, load `19.59`, report only);
    WebKit rc `0` (`1` passed, `1` skipped, load `9.88`, counted).
  - `e2e/ui-refresh-today.spec.ts`: Chromium rc `0` (`10/10`, strict CLS `<= 0.0202`, `0`
    fallbacks, load `17.11`, report only); WebKit rc `0` (`7` passed, `3` skipped, load `9.33`,
    counted).

---

## Sheet

- **Paths (uncommitted):**
  - `.shots/B18-sheet/index.html` (interactive sheet with 54 images in `.shots/B18-sheet/img/`)
  - `.shots/B18-sheet/sheet.png` (combined full-page PNG rendered at `1584 px` wide, `54/54` images
    loaded, `0` broken)
  - `.shots/perf-k100/` (all 16 before/pending PNGs refreshed on `3b84df34` with every 390 and 1440
    shot scrolled to the card and showing the shipped full-contrast `isPending` look, resolving `r3`)
- **What each row shows (`892636f` Before vs `3b84df34` After):**
  - **Header:** plain-words summary of why Today is faster and why most taps open right away with
    no spinner, a tap-count table (zero actions gained taps; failed readiness drops from blocked to
    1 tap), and a list of which shots used held or aborted chunks.
  - **Row 1 (cold first tap with click-time chunk held):** `Start Upper Bench` (unfitting gym ->
    Start options sheet), `Start empty workout` (-> workout logger), `Skip day` (-> Undo toast),
    and `Custom amount` (-> Add water dialog). Shows Before (base 150 ms after tap / immediate
    bundled result), After Busy (spinner on the tapped button while the click-time chunk is held),
    and After Result (once released) at `390x844` light & dark (`iphone-webkit`) and `1440x900`
    light (`desktop-chromium`).
  - **Row 2 (control chunk aborted offline, then `Try again`):** `Custom amount` and `Start
    options`. Shows Before (whole Water or Training card fails with `"Couldn't load this card"`),
    After Error (inline `"Couldn't open custom amount."` / `"Couldn't open the start options."` with
    `Try again` while presets, Start, Skip day, and gym switcher remain usable), and After Recovered
    (dialog/sheet opens on `Try again`) at `390x844` light & dark and `1440x900` light.
  - **Row 3 (readiness check-in chunk aborted with `readinessPrompt: true`):** shows Before (whole
    Training card fails on `892636f`), After Card (Training card stays intact on `/today`), and
    After Started (tapping `Start empty workout` launches the workout logger immediately without the
    check-in) at `390x844` light and `1440x900` light.
- **Method:** Built `892636f` into `.shots/B18-sheet/base-dist` (deleted after capture) and
  `3b84df34` into `apps/web/dist` (fixture data `"source": "fixtures"`). Served Before on `:4984`
  and After on `:4964` via `node apps/server/src/node.ts` with `playwright.config.ts` test env and
  captured via a temporary Playwright script (deleted after capture) under
  `dbus-run-session -- nice -n 10` (load `30.39`). Every card shot scrolled the target card to
  center; Row 1 After held the click-time JS chunk via `page.route`; Rows 2–3 aborted chunks with
  `internetdisconnected` and unrouted before `Try again`.
- **Visual & behavioral inspection:** Inspected `sheet.png`, individual Row 1–3 shots (light/dark,
  390/1440), and the refreshed `.shots/perf-k100/` pairs. No defects found: every spinner cleared on
  completion, no text clipped, contrast is clear in both light and dark themes, `Try again` opened
  the dialog/sheet and `Escape` returned focus to the opener on all 6/6 Row 2 cases, and `0` toasts
  appeared on inline boundary errors. Note: `Start Upper Bench`, `Start empty workout`, and
  `Skip day` keep exact width (`0 px` delta) when pending; `Custom amount` widens `+24 px`
  (`151 -> 175 px` at 390, `150 -> 174 px` at 1440) because it has no idle leading icon, with no
  wrapping or overflow.
