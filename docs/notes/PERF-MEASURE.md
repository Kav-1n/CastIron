# PERF-MEASURE — K97 in-page WebKit timing & K98 cold Today cards measure

## Outcome

Completed all items of **PERF-MEASURE** (test/harness-only; zero app code modified) on branch
`Kav1n/perf-measure` (branched from `origin/Kav1n/feat-fitness-nutrition-app` at `883c5d3`):

1. **K97:** Moved interaction timing inside the page (`e2e/perf/in-page-probe.ts`,
   `e2e/perf/interactions.perf.ts`). WebKit now reports the in-page number as primary alongside
   `legacyMs`; Chromium keeps Event Timing as primary alongside `inPageMs`.
2. **K97 calibration:** Verified the probe at 0, 50, and 250 ms DOM delays on `desktop-chromium`
   and `iphone-webkit`.
3. **K98 measure:** Added report-only `e2e/perf/today-cards.perf.ts` (`npm run perf:today-cards`,
   wired into `scripts/perf/strict-run.sh` after the LCP step) measuring when all 5 core Today
   cards first paint on cold `/today` under applied CDP slow-4G throttling (Case A 4x CPU and
   Case B 1x CPU iPhone 15 Pro), plus every LCP candidate and long task.
4. **K98 TBT & LCP shift analysis:** Captured Lighthouse cold Case A `mainthread-work-breakdown`,
   `bootup-time`, and `long-tasks`, explained the 3.5–4.8 s full-catalog cold TBT, and traced the
   LCP shift from a Today card to `<h1>` to commit `3f53eda`.
5. **`compressionNote`:** Verified local Node server HTTP compression with `curl` and updated
   `scripts/perf/lighthouse.ts`.

## Method and Why

### K97 — In-Page Interaction Timing (`e2e/perf/in-page-probe.ts`)

- `start(condition)` attaches capture-phase `pointerdown`/`click` listeners (first event sets
  `eventTs = ev.timeStamp`) and starts a per-frame `requestAnimationFrame` loop inside the page.
- Each interaction passes a typed `ProbeCondition`:
  - `tickSet`: first `[data-ui="set-row"]` has `data-completed` matching target and its checkbox
    `.checked` matches target (prevents false triggers from native click flips before React/Dexie).
  - `logRecentFood`: visible `[data-ui="toast"]` whose text matches `/^Added .+ to /i`.
  - `switchTabs`: visible `<h1>` matching `/Train/i` or `/Today/i` and matching active nav link
    (`aria-current="page"`).
  - `openAddFood`: visible `[role="tablist"][aria-label="Ways to add food"]`.
  - `openNumberPad`: visible `[role="group"][aria-label="Set value keypad"]`.
- **Paint approximation:** In the first `rAF` where `eventTs !== null` and the condition is true,
  the probe posts a message on a fresh `MessageChannel`. Its `port1.onmessage` macrotask runs in
  the next event loop turn immediately after the browser finishes style, layout, and paint for
  that frame (avoiding `setTimeout(0)`'s 4 ms clamping and completely excluding Playwright IPC
  and `expect` polling intervals).
- `finish()` waits for both the in-page sample (`inPageMs`) and the legacy 2nd-rAF boundary
  (`legacyMs`, plus Chromium's Event Timing `PerformanceObserver` duration). Playwright `expect`
  waits remain unchanged for correctness only. All invariants (`RUNS=20`, `BUDGET_P95_MS=100`,
  `IDB_POLL_INTERVAL_MS=5`, test titles, existing JSON fields, verdict logic, timeouts) are kept.

### K98 — Cold Today Cards Paint (`e2e/perf/today-cards.perf.ts`)

- Launches a fresh unseeded Chromium context per run (`serviceWorkers: 'block'`,
  `Network.setCacheDisabled(true)`) with applied CDP throttling matching `lighthouse.ts`
  `buildConfig` (and Lighthouse's `core/lib/emulation.js` formula):
  - `latency: 562.5 ms`, `downloadThroughput: 188,743 B/s` (`1474.56 Kbps`),
    `uploadThroughput: 86,400 B/s` (`675 Kbps`).
  - Case A: `412x823`, DSF `1.75`, `4x CPU`. Case B: `devices['iPhone 15 Pro']`, `1x CPU`.
- An init script (`context.addInitScript`) records:
  - `paint` (`first-contentful-paint`), every `largest-contentful-paint` candidate (`startTime`,
    `size`, selector, text), and every `longtask` (`startTime`, `duration`, blocking > 50 ms).
  - Per-frame `rAF` + `MessageChannel` post-paint timestamps for `<h1>` and each of the 5 core
    Today cards (`Nutrition`, `Water`, `Today's workout`, `Weight trend`, `Progress`) once the
    card's `<section data-ui="card">` is visible, contains zero `[role="status"]` skeletons, and
    shows visible body content (`p`, `[role="meter"]`, or `button`).
- Writes `test-results/q4/today-cards.json` (`reportOnly: true`, no budget).

### Compression Verification (`scripts/perf/lighthouse.ts`)

`curl` against `apps/server/src/node.ts` (`PORT=4964`) on `assets/index-Ci8TpziT.js`:

- `Accept-Encoding: br, gzip` -> `content-encoding: gzip`, `vary: Accept-Encoding`,
  `wire_bytes=70,453` (31.5% of uncompressed; Hono `compress()` uses Web `CompressionStream`
  gzip/deflate, no Brotli).
- `Accept-Encoding: gzip` -> `content-encoding: gzip`, `wire_bytes=70,453`.
- `Accept-Encoding: identity` -> uncompressed `content-length: 223,592`.
- Updated `compressionNote` in `scripts/perf/lighthouse.ts` accordingly.

## Files Changed

- `e2e/perf/in-page-probe.ts` (new): shared K97 in-page timing probe (`rAF` + `MessageChannel`).
- `e2e/perf/interactions.perf.ts`: integrated `createTimingProbe` with per-interaction
  conditions, companion `inPageMs` (Chromium) / `legacyMs` (WebKit), and updated `timingMethod`.
- `e2e/perf/today-cards.perf.ts` (new): report-only K98 cold `/today` cards paint spec.
- `scripts/perf/lighthouse.ts`: corrected `compressionNote` to reflect Hono `compress()` gzip.
- `scripts/perf/strict-run.sh`: added report-only `perf:today-cards` step (`2b/6`) after LCP.
- `package.json`: added `"perf:today-cards"` script.
- `docs/notes/PERF-MEASURE.md`: this hand-off note.

## Measurements & Proof

All runs executed on `apps/web/dist` built with fixture data (`npm run build`, 200 foods, 142
exercises). Runs starting above host load `12.0` are marked report-only; fixture-build numbers
are informational (full-catalog strict pass runs separately after merge).

### 1. K97 Calibration Table (10 runs per delay, throwaway page deleted after run)

| Project (load) | Delay | `inPage` p50 / p95 (ms) | `legacy` p50 / p95 (ms) | `eventTiming` p50 / p95 (ms) |
| --- | --- | --- | --- | --- |
| `desktop-chromium` (`16.46`) | 0 ms | 9.0 / 12.9 | 40.6 / 43.5 | *(no entry < 16 ms threshold)* |
| `desktop-chromium` (`16.46`) | 50 ms | 59.5 / 64.9 | 120.2 / 129.8 | 16.0 / 16.0 |
| `desktop-chromium` (`16.46`) | 250 ms | 260.1 / 265.8 | 325.8 / 336.0 | 16.0 / 16.0 |
| `iphone-webkit` (`18.23`) | 0 ms | 11.0 / 17.0 | 45.0 / 75.0 | n/a |
| `iphone-webkit` (`18.23`) | 50 ms | 60.0 / 63.0 | 122.0 / 125.0 | n/a |
| `iphone-webkit` (`18.23`) | 250 ms | 258.0 / 271.0 | 325.0 / 372.0 | n/a |

Key findings from calibration:
- `inPage` tracks true delay + ~1/2 frame + paint (+9 to +11 ms at p50) identically on both
  Chromium and iPhone WebKit.
- `legacy` added +32–34 ms at 0 ms (up to +58 ms at p95) and +60–101 ms at 50/250 ms purely from
  Playwright IPC + `expect` retry polling + 2 extra rAFs.
- Chromium Event Timing stayed flat at 16.0 ms for 50 ms and 250 ms async updates (and emitted no
  entry at 0 ms because Chromium clamps `durationThreshold` to 16 ms), confirming it misses
  async UI updates such as IDB-backed live queries.

### 2. K97 `perf:interactions` — Old vs New Method (via `scripts/heavy.sh`, 20 runs each)

`desktop-chromium` 1x (load `10.79`, counted) & 4x (load `11.39`, counted, info):

| Interaction | 1x Event p50 / p95 | 1x `inPage` p50 / p95 | 4x Event p50 / p95 | 4x `inPage` p50 / p95 |
| --- | --- | --- | --- | --- |
| `tickSet` (UI) | 24.0 / 32.0 ms | 40.0 / 1006.6 ms | 32.0 / 48.0 ms | 147.3 / 1911.0 ms |
| `tickSet` (IDB 5ms) | 20.8 / 984.2 ms | *(same)* | 67.1 / 1825.9 ms | *(same)* |
| `logRecentFood` (+) | 56.0 / 64.0 ms | 82.0 / 131.2 ms | 96.0 / 128.0 ms | 299.3 / 352.0 ms |
| `switchTabs` | 40.0 / 56.0 ms | 26.3 / 36.2 ms | 80.0 / 128.0 ms | 103.0 / 171.8 ms |
| `openAddFood` | 56.0 / 56.0 ms | 29.0 / 38.9 ms | 168.0 / 208.0 ms | 153.2 / 214.6 ms |
| `openNumberPad` | 32.0 / 32.0 ms | 21.2 / 29.0 ms | 104.0 / 144.0 ms | 100.2 / 150.1 ms |

`iphone-webkit` (load `9.53`, counted) & `desktop-webkit` (load `13.66`, loaded, report only):

| Interaction | iPhone `inPage` p50/p95 | iPhone `legacy` p50/p95 | Desk `inPage` p50/p95 | Desk `legacy` p50/p95 |
| --- | --- | --- | --- | --- |
| `tickSet` (UI) | 33.0 / 597.0 ms | 76.0 / 847.0 ms | 48.0 / 907.0 ms | 132.0 / 1380.0 ms |
| `tickSet` (IDB 5ms) | 13.0 / 577.0 ms | *(same)* | 19.0 / 867.0 ms | *(same)* |
| `logRecentFood` (+) | 58.0 / 104.0 ms | 131.0 / 157.0 ms | 145.0 / 185.0 ms | 420.0 / 546.0 ms |
| `switchTabs` | 37.0 / 184.0 ms | 257.0 / 288.0 ms | 75.0 / 90.0 ms | 254.0 / 376.0 ms |
| `openAddFood` | 44.0 / 59.0 ms | 130.0 / 188.0 ms | 100.0 / 162.0 ms | 476.0 / 552.0 ms |
| `openNumberPad` | 31.0 / 63.0 ms | 117.0 / 152.0 ms | 43.0 / 59.0 ms | 113.0 / 143.0 ms |

Observations:
- On Chromium, `inPageMs` exposes the real visual latency of async IDB-backed updates that Event
  Timing misses: `tickSet` `inPageMs` p95 (`1,006.6 ms`) closely tracks `tickSetPersistIdb` p95
  (`984.2 ms`, K96), and `logRecentFood` `inPageMs` p95 (`131.2 ms`) captures the IDB write +
  toast render.
- On WebKit, removing Playwright IPC/polling cut p95 by 53–473 ms across interactions:
  `openAddFood` (59 ms) and `openNumberPad` (63 ms) on `iphone-webkit`, and `switchTabs` (90 ms)
  and `openNumberPad` (59 ms) on `desktop-webkit`, now pass the < 100 ms budget; `tickSet` p95
  now tracks K96's IDB persistence tail within 20–40 ms.

### 3. K98 `perf:today-cards` (via `scripts/heavy.sh`, load `15.16 -> 10.88`, loaded, report only)

3 cold visits per case under applied CDP slow 4G (`562.5 ms` RTT, `1474.56 Kbps` down, `675 Kbps`
up):

| Metric (median, ms) | `A-cold` (412x823, 4x CPU) | `B-cold` (iPhone 15 Pro, 1x CPU) |
| --- | --- | --- |
| FCP | 7,140.0 | 6,464.0 |
| LCP (only candidate: `h1`, `4,968 px²`) | 7,140.0 | 6,464.0 |
| `h1` painted (`rAF + MessageChannel`) | 7,134.7 | 6,453.5 |
| `firstCardPaintedMs` | 18,001.1 (p95 18,562.0) | 17,251.2 (p95 17,545.5) |
| `allCardsPaintedMs` | 18,970.8 (p95 18,982.1) | 18,278.0 (p95 18,329.5) |
| `nutrition` card | 18,391.0 (p95 18,982.1) | 17,545.5 (p95 17,579.4) |
| `water` card | 18,001.1 (p95 18,778.0) | 17,251.2 (p95 17,830.2) |
| `training` card | 18,034.2 (p95 18,831.8) | 17,262.6 (p95 17,830.3) |
| `weightTrend` card | 18,945.1 (p95 18,970.8) | 18,092.0 (p95 18,161.8) |
| `progress` card | 18,750.5 (p95 18,911.5) | 18,278.0 (p95 18,329.5) |
| TBT (FCP to `allCards`) / total long-task blocking | 38.0 / 469.0 (4 tasks) | 0.0 / 12.0 (1 task) |

- Every run across both cases emitted **exactly 1 LCP candidate**: `h1` (`size: 4968`), confirming
  empirically that no Today card element exceeds `<h1>`'s bounding area on a cold unconfigured
  profile.
- Case A (`18.97 s`) vs Case B (`18.28 s`) differs by only `~0.69 s` despite 4x vs 1x CPU,
  showing that applied slow-4G cold card fill-in over HTTP/1.1 is overwhelmingly **network RTT
  waterfall-bound** (~30+ serial round trips at 562.5 ms RTT across ~44 lazy chunks + HTTP/1.1's
  6-socket cap). Two pre-FCP long tasks (`~212 ms` and `~261–312 ms`) account for ~438 ms of the
  469 ms total blocking on Case A.

### 4. `perf:lcp` Verification Run (via `scripts/heavy.sh`, load `18.40 -> 16.78`, report only)

- `A-cold`: LCP med `1,005.42 ms` (p95 `1,122.71 ms`), FCP `1,005.42 ms`, TBT `759.5 ms`, CLS
  `0.01`, JS `554.0 KB` xfer, el `h1 (Today · Wed, Dec 9)`.
- `A-warm`: LCP med `665.37 ms` (p95 `873.6 ms`), FCP `81.12 ms`, TBT `455.61 ms`, CLS `0.01`.
- `B-cold`: LCP med `931.21 ms` (p95 `931.63 ms`), FCP `931.21 ms`, TBT `7 ms`, CLS `0.01`.
- `B-warm`: LCP med `171.88 ms` (p95 `220.38 ms`), FCP `34.12 ms`, TBT `0 ms`, CLS `0`.
- Verified `test-results/q4/lcp.json` contains the updated gzip `compressionNote`.

### 5. K98 TBT Breakdown & LCP Element Shift

**Lighthouse cold Case A audits** (single diagnostic run on fixture build, load `9.00`, FCP
`1,005.5 ms`, LCP `1,005.5 ms`, TBT `627.0 ms`):

- `mainthread-work-breakdown`: Script Evaluation `2,279.8 ms`, Other `1,124.9 ms`, Style &
  Layout `175.8 ms`, Garbage Collection `72.8 ms`, Parse HTML & CSS `28.6 ms`, Rendering
  `23.1 ms`, Script Parsing & Compilation `20.4 ms`.
- `bootup-time`:
  - `assets/index-Ci8TpziT.js`: total `1,398.1 ms` (eval `1,115.8 ms`, parse `0.2 ms`)
  - `assets/open-BFKlGTVl.js`: total `1,005.7 ms` (eval `891.8 ms`, parse `0.8 ms`)
  - `Unattributable`: total `806.6 ms` (eval `218.7 ms`)
  - `/today`: total `141.9 ms` (eval `9.0 ms`, parse `1.9 ms`)
- `long-tasks` (11 tasks; top contributors):
  - `index-Ci8TpziT.js`: `243 ms` (193 ms blk), `215 ms` (165 ms blk), `87 ms` (37 ms blk),
    `68 ms` (18 ms blk), `64 ms` (14 ms blk)
  - `Unattributable`: `175 ms` (125 ms blk), `98 ms` (48 ms blk), `73 ms` (23 ms blk),
    `66 ms` (16 ms blk)
  - `open-BFKlGTVl.js`: `93 ms` (43 ms blk), `66 ms` (16 ms blk)
- **What makes up the 3.5–4.8 s TBT in the full-catalog final gate (`lcp.json` median `4,488 ms`
  cold vs `390 ms` warm):**
  - Base app + Dexie boot (above, fixture build): `~627–760 ms` TBT at 4x CPU (`index-*.js` +
    `open-*.js` + unattributable IDB work).
  - Remaining **~3.2–4.1 s** is cold-start catalog ingestion (`apps/web/src/app/boot.ts` ->
    `apps/web/src/db/catalog.ts:84-93`): on a fresh profile (`meta.catalog.hashes` empty),
    `boot.ts` schedules `loadCatalog()` via `runWhenIdle(..., { timeout: 2000 })`, which runs
    inside Lighthouse's FCP-to-TTI window and synchronously JSON-parses and Zod-validates
    (`CatalogFoodsFile.safeParse` over 13,390 foods and `CatalogExercisesFile.safeParse` over 903
    exercises) plus chunked IDB `bulkPut`s on the main thread. On warm runs (where catalog hashes
    already match and `loadCatalog()` skips), Case A TBT drops from `4,488 ms` to `390 ms`.

**Commit that moved cold `/today`'s LCP element from a Today card to `<h1>`:**

- Commit **`3f53eda`** (*fix(nutrition): fix diary sticky header, skeletons, WeekStrip z-index,
  MacroSummary, Today card, and split pane*, 2026-12-09 00:30 UTC, batch 15b), in
  `apps/web/src/features/nutrition/today/NutritionCard.tsx:54-67`.
- In Q4 (before `3f53eda`), an empty unconfigured Nutrition card rendered `<MacroSummary>` with a
  large `<p>` (`— kcal · — P...`) whose bounding area exceeded `<h1>`, making it the LCP element
  at `7.1–7.3 s` (`docs/qa/Q4-report.md:167`).
- `3f53eda` replaced `<MacroSummary>` on the `entryCount === 0 && targets === null` cold state
  with a compact `<p className="text-lg">0 kcal logged today</p>`, which is smaller than `<h1>`
  `"Today · Wed, Dec 9"` (`4,968 px²`), leaving cold LCP pinned to `<h1>` at FCP.

## Commands & Static Checks

- `npm run build` -> exit 0 (1.50 s, fixture manifest).
- `npx prettier --check e2e/perf/in-page-probe.ts e2e/perf/interactions.perf.ts`
  `e2e/perf/today-cards.perf.ts scripts/perf/lighthouse.ts package.json` -> exit 0.
- `bash -n scripts/perf/strict-run.sh` -> exit 0.
- `npm run typecheck` -> exit 0 (all workspaces + root + `e2e/tsconfig.json`).
- `LINT_BASE=HEAD npm run lint:changed` -> exit 0 (0 errors, 0 warnings).
- Added lines > 120 chars across code diff, new files, and this note -> `0`.

## Decisions, Open Issues & Follow-Ups

- **Proposed app-side marks for K98 (not added; test-only task):** Adding explicit
  `performance.mark('castiron:today-card-ready:<id>')` inside each Today card when its live query
  settles (plus `data-card-id` / `data-card-ready="true"` on the card container) would decouple
  `today-cards.perf.ts` from card heading copy and eliminate per-frame DOM scanning.
- **Proposed K98 cold-load follow-ups (app code, future batch):**
  1. Offload `CatalogFoodsFile.safeParse` / JSON parse (or pre-validated chunk streaming) in
     `catalog.ts` to a Web Worker so cold-start catalog ingestion does not add ~3.5–4.1 s of main-
     thread TBT on 4x mobile CPUs.
  2. Reduce serial chunk waterfall depth for the 5 Today cards (or bundle/preload their small
     shells together) so cold slow-4G card fill-in drops well below the ~18 s HTTP/1.1 RTT floor;
     also verify under HTTP/2 + Brotli on Cloudflare Workers.
- **K97 follow-ups:** On `desktop-chromium`, `tickSet.inPageMs` p95 (`1,006.6 ms`) reflects K96
  (being fixed concurrently on `Kav1n/perf-k96`). `iphone-webkit` `switchTabs` p95 (`184 ms`) and
  `desktop-webkit` `logRecentFood` / `openAddFood` (`185 ms` / `162 ms`) remain over 100 ms even
  after removing Playwright IPC overhead and should be re-checked in a quiet window + on a real
  iPhone (K5) once K96 lands.
