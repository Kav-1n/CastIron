# PERF-K100 — Faster cold Today cards on slow 4G

## Outcome
- **Branch:** `Kav1n/perf-k100` (branched from `892636f`; `origin/Kav1n/feat-fitness-nutrition-app`
  moved to `be343c4` with docs-only updates, app/tests/scripts identical).
- **Result:** Cold `/today` cards over slow 4G (`562.5 ms` RTT, `1,474.56 Kbps` down, full catalog)
  fill in **3.46x–3.87x sooner**:
  - **Case A (`A-cold`, 4x CPU):** `allCards` `18,934.0 ms -> 5,476.6 ms` (**-13.46 s / -71.1%**),
    `firstCard` `18,466.8 ms -> 5,267.3 ms` (**-71.5%**), FCP `7,076 ms -> 3,440 ms` (**-51.4%**),
    FCP-to-allCards gap `11,858 ms -> 2,037 ms` (**-82.8%**).
  - **Case B (`B-cold`, 1x CPU, iPhone 15 Pro):** `allCards` `18,302.1 ms -> 4,724.5 ms`
    (**-13.58 s / -74.2%**), `firstCard` `17,309.4 ms -> 4,663.9 ms` (**-73.1%**),
    FCP `6,460 ms -> 2,868 ms` (**-55.6%**), FCP-to-allCards gap `11,842 ms -> 1,857 ms` (**-84.3%**).
  - **`perf:lcp` (Lighthouse 13.7.0, `[counted]`):** improved across every case (cold LCP `-2%` to
    `-4%`, warm LCP `-32%` to `-50%`, TBT `-25%` to `-100%`, cold JS transfer `-40%`).
  - **`check:bundle`:** initial JS dropped `193.20 KB -> 184.13 KB` gzip (`15.87 KB` headroom,
    up from `6.80 KB`), `0` Zod/table schemas in initial route, acyclic `shell-shared`,
    `0.11 KB` preload lists, all 4 lazy CSS preloads intact.
  - **No visible UI change:** card order, content, skeletons, CLS (`<= 0.0202`, `0` hint fallbacks),
    SW precache, and per-card chunk failure boundaries are unchanged.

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
| Initial JS chunks (`perf:chunks`) | `50` | `11` (budget `<= 16`) |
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
- Static after (depth 3): `today-cards -> today-shared -> schema-zod` (plus parallel leaves `Form`, `ShadowTreeWalker`)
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
   - `npm run perf:chunks` now checks `today-cards` presence, isolation (`0` static importers, not
     in initial route), acyclicity (`0` cycles), static depth (`<= 4`, currently `3`), reachable lazy
     chunks (`<= 8`, currently `5`), and initial JS chunk count (`<= 16`, currently `11`), and writes
     the graph summary into `test-results/q4/chunks.json`.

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
- **Shared config touched:**
  - `apps/web/vite.config.ts` (`build.rolldownOptions.output.codeSplitting.groups`)
- **App & unit tests:**
  - `apps/web/src/features/progress/TodayCardEntry.tsx`
  - `apps/web/src/features/progress/TodayCard.test.tsx`
  - `apps/web/src/features/nutrition/diary/WaterPanel.tsx`
  - `apps/web/src/features/nutrition/diary/WaterCustomDialog.tsx` (new)
  - `apps/web/src/features/training/today/TrainingTodayCard.tsx`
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
- `node --test scripts/perf/route-chunks.test.ts`: rc `0` (`9/9` passed).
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
- `scripts/perf/route-chunks.test.ts` runs via `node --test scripts/perf/route-chunks.test.ts`;
  `npm run test:scripts` currently globs only `scripts/*.test.ts`. Expanding `test:scripts` to
  `scripts/**/*.test.ts` (outside this task's allowed files) would include it in CI automatically.
- `today-shared` (`78.44 KB` gz) and `schema-zod` (`37.05 KB` gz) still transfer Zod + all table
  schemas on cold `/today` reads because `db/read/records.ts` uses `TABLES`/`applyDefaults`. A
  future read-only fast path without Zod could cut another ~37 KB gzip off cold Today transfer.
