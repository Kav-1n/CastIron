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
- **Rendering-end approximation (m2):** In the first `rAF` where `eventTs !== null` and the
  condition is true, the probe posts a message on a fresh `MessageChannel`. Its `port1.onmessage`
  macrotask marks the **end of that frame's main-thread rendering work** (style, layout, and paint
  steps of "update the rendering"), **before off-thread compositing and presentation on screen**
  (avoiding `setTimeout(0)`'s 4 ms clamping and excluding Playwright IPC/polling).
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
  - Per-frame `rAF` + `MessageChannel` timestamps (end of main-thread rendering work, before
    presentation) for `<h1>` and each of the 5 core Today cards (`Nutrition`, `Water`, `Today's
    workout`, `Weight trend`, `Progress`) once the card's `<section data-ui="card">` is visible,
    contains zero `[role="status"]` skeletons, and shows visible body content (`p`,
    `[role="meter"]`, or `button`).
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

- In this 3-run fixture batch every run emitted only `h1` (`size: 4968`), but cold LCP is **not**
  reliably pinned to `<h1>` (corrected per review m4; see Fix round below): the review observed
  the Today's-workout card `<p>` (`11,451 px²`) win LCP at 18.7 s in 1 of 4 Case A visits.
- Case A (`18.97 s`) vs Case B (`18.28 s`) differs by only `~0.69 s` despite 4x vs 1x CPU,
  showing that applied slow-4G cold card fill-in over HTTP/1.1 is network-bound. The earlier
  "~30+ serial round trips across ~44 lazy chunks" phrasing was inferred (m3); the review's CDP
  request count measured **170 requests (164 JS chunks, 3 data files)** to one HTTP/1.1 origin,
  deepest initiator chain ~**7**, i.e., ~**28 rounds** through 6 HTTP/1.1 sockets at 562.5 ms RTT
  (production HTTP/2 or HTTP/3 lifts the 6-socket cap). Two pre-FCP long tasks (`~212 ms` and
  `~261–312 ms`) account for ~438 ms of the 469 ms total blocking on Case A.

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
  - Remaining **~3.2–4.1 s** is **inferred** (from fixture vs full-catalog `lcp.json` deltas and
    `catalog.ts:84-93`) to come from cold-start catalog ingestion (`apps/web/src/app/boot.ts` ->
    `apps/web/src/db/catalog.ts`), including fetch, JSON parse, SHA-256, Zod validation
    (`CatalogFoodsFile.safeParse` / `CatalogExercisesFile.safeParse`), chunked IDB `bulkPut`s,
    and GC on the main thread. A direct full-catalog Lighthouse audit in the Fix round below
    confirms `+4,242 ms` in `open-*.js` and `+1,970 ms` in `Unattributable` (exact per-function
    share between JSON parse, Zod, and `bulkPut` remains inferred without a CPU profile).

**Commit that moved cold `/today`'s LCP element from a Today card to `<h1>`:**

- Commit **`3f53eda`** (*fix(nutrition): fix diary sticky header, skeletons, WeekStrip z-index,
  MacroSummary, Today card, and split pane*, 2026-12-09 00:30 UTC, batch 15b), in
  `apps/web/src/features/nutrition/today/NutritionCard.tsx:54-67`.
- In Q4 (before `3f53eda`), an empty unconfigured Nutrition card rendered `<MacroSummary>` with a
  large `<p>` (`— kcal · — P...`) whose bounding area exceeded `<h1>`, making it the LCP element
  at `7.1–7.3 s` (`docs/qa/Q4-report.md:167`).
- `3f53eda` replaced `<MacroSummary>` on the `entryCount === 0 && targets === null` cold state
  with a compact `<p className="text-lg">0 kcal logged today</p>`, which is smaller than `<h1>`
  `"Today · Wed, Dec 9"` (`4,968 px²`), so `<h1>` usually wins cold LCP at FCP — though a larger
  Today's-workout card `<p>` (`11,451 px²`) can still win on Case A when it paints above the fold
  (m4; see Fix round below).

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

## Fix round

Addressed claude-opus's review (`9029d7a`, `docs/notes/PERF-MEASURE-review.md`): fixed **B1**,
**M1**, **m1–m4**, and all actionable nits (**n1–n6**; none skipped). **m5** (making in-page the
Chromium primary verdict) stays a follow-up per brief.

### Outcome per Item

- **B1 (`scripts/perf/strict-run.sh`):** Made step `2b/6` non-fatal under `set -euo pipefail` via
  `|| echo "[strict-run] WARN: K98 report-only step failed (rc=$?); continuing"`, noted in the
  step echo that it cannot fail the gate, and ran K98 on the full-catalog build (`source=full`).
  Total run took `1.9 m` (`~19.4 s` / `18.8 s` per visit) against `360 s` test / `600 s` step
  timeouts (>3x margin), so `TODAY_CARDS_RUNS=3` stays unchanged.
- **M1 (`e2e/perf/in-page-probe.ts`, `e2e/perf/interactions.perf.ts`):** Removed silent fallback
  to `legacyRaw`. Raised the post-`finish()` in-page wait (outside the measured timestamp) from
  `250 ms` to `1,000 ms` (`IN_PAGE_WAIT_MS`), return `inPageMs: null` if unmatched, and throw
  `in-page predicate <kind> never matched for <interaction>` via `requireInPageSample` on both
  WebKit and Chromium (Chromium still keeps Event Timing as `reportedMs`).
- **m1 (`e2e/perf/today-cards.perf.ts`):** On timeout, reads `window.__k98.cards` and throws
  `K98: cards never ready: <null ids>` (preserving timeout as `cause`).
- **m2:** Reworded comments, `timingMethod`, `cardPaintMethod`, and this note to state **end of
  the frame's main-thread rendering work (rAF + MessageChannel), before presentation**.
- **m3:** Labeled internal catalog-ingestion split and the earlier waterfall claim as inferred,
  added the review's CDP request counts (170 requests, 164 JS chunks, 3 data files, depth ~7, ~28
  rounds across 6 HTTP/1.1 sockets; HTTP/2 or HTTP/3 lifts the cap), and ran a direct full-catalog
  Lighthouse Case A cold audit (below).
- **m4:** Corrected the "always `h1`" claim above, added `nonHeadingLcpCount` /
  `nonHeadingLcpRuns` to `today-cards.json` plus a console `FLAG` line when > 0, and explained
  the intermittency on `412x823`: `Nutrition` uses a `283 px` Suspense / `192 px` inner skeleton
  (`nutrition/lazy.tsx:18`, `NutritionCard.tsx:48`). When `Today's workout` paints while
  `Nutrition` is still a skeleton (all 6 of our Case A runs across full + fixture builds:
  `training` at `17.73–17.96 s` before `nutrition` at `18.06–18.30 s`), `Today's workout`'s `<p>`
  sits at the `823 px` viewport bottom so its first-paint visible area is clipped below `h1`'s
  `4,968 px²`. When `Nutrition` settles into its shorter empty state (`0 kcal logged today`)
  *before* `Today's workout` paints, the card pulls up above `823 px` and its `11,451 px²` `<p>`
  wins LCP (1 of 4 Case A visits in review). On Case B (`659 px` tall), it is always below fold.
- **Nits (all addressed, 0 skipped):**
  - **n1:** Linted against `LINT_BASE=883c5d3`.
  - **n2:** Dropped unused `firstFrameMs` from `in-page-probe.ts`.
  - **n3:** Renamed K98 `tbtMs` to `blockingFcpToCardsMs` with `blockingMetricNote` in JSON.
  - **n4:** Added `fcpSource` (`paint-entry` | `heading-fallback` | `none`) and `lcpSource`
    (`lcp-entry` | `fcp-fallback`) per run.
  - **n5:** Case A now uses Lighthouse's mobile UA from `defaultConfig.settings.emulatedUserAgent`.
  - **n6:** Dropped unused `selector-text` condition kind from `in-page-probe.ts`.

### Files Changed (Fix Round)

- `scripts/perf/strict-run.sh` (B1)
- `e2e/perf/in-page-probe.ts` (M1, m2, n2, n6)
- `e2e/perf/interactions.perf.ts` (M1, m2)
- `e2e/perf/today-cards.perf.ts` (m1, m2, m4, n3, n4, n5)
- `docs/notes/PERF-MEASURE.md` (m2, m3, m4, Fix round)

### Break & Non-Fatal Proofs

- **B1 throwaway script (`set -euo pipefail`, `timeout 1 sleep 5 || echo ...`, `echo next`):**
  Printed `[strict-run] WARN: K98 report-only step failed (rc=124); continuing` followed by `next`,
  script exit `0`. Script deleted immediately after.
- **M1 break proof (`Ways to add food` -> `Ways to add foodX` in `in-page-probe.ts`):**
  `npm run perf:interactions -- --project=iphone-webkit` (load `22.87`, 60.0 s) **failed**
  (`rc=1`) with `Error: in-page predicate add-food-panel never matched for openAddFood`. Reverted.
- **m1 break proof (`Progress` -> `ProgressX` in `today-cards.perf.ts`):**
  `TODAY_CARDS_RUNS=1 npm run perf:today-cards -- --project=desktop-chromium` (load `23.34`,
  1.1 m) **failed** (`rc=1`) with `Error: K98: cards never ready: progress` (`[cause]:
  TimeoutError: page.waitForFunction: Timeout 60000ms exceeded`). Reverted.

### Full-Catalog K98 & Lighthouse Audits

`npm run data:build` (8 m 58 s, load `19.41`, 0 tracked files modified), `npm run build` (2.48 s),
`npm run data:check-dist` -> `OK: source=full, foods=13390, exercises=903, upcShards=1000`.

1. **Full-catalog K98 (`scripts/heavy.sh timeout 900 npm run perf:today-cards -- --project=desktop-chromium`):**
   - `rc=0`, total `1.9 m` (wall `2.0 m` vs `360 s` test / `600 s` step timeout -> >3x margin),
     load `6.94 -> 7.04` (**counted**), `manifest.source = "full"`, `nonHeadingLcpCount = 0`
     (all 6 runs `fcpSource=paint-entry`, `lcpSource=lcp-entry`, `lcpIsHeading=true`).
   - `A-cold` (wall med `19,449 ms/visit`; runs `19,449 / 19,390 / 19,558 ms`): FCP = LCP
     `7,024 ms`, `h1` `7,019.4 ms`, `firstCard` `17,883.9 ms` (p95 `18,428.0`), `allCards`
     `18,785.6 ms` (p95 `18,874.7`), cards med `nutrition 18,297.8`, `water 17,883.9`,
     `training 17,957.6`, `weightTrend 18,785.6`, `progress 18,693.8 ms`;
     `blockingFcpToCardsMs` `48 ms` (total `391 ms`).
   - `B-cold` (wall med `18,834 ms/visit`; runs `18,882 / 18,834 / 18,810 ms`): FCP = LCP
     `6,440 ms`, `h1` `6,430.6 ms`, `firstCard` `17,526.3 ms` (p95 `17,532.9`), `allCards`
     `18,239.2 ms` (p95 `18,281.8`), cards med `nutrition 17,532.9`, `water 17,799.8`,
     `training 17,806.9`, `weightTrend 17,746.9`, `progress 18,239.2 ms`;
     `blockingFcpToCardsMs` `0 ms` (total `0 ms`).

2. **Full-catalog Lighthouse Case A cold TBT audit (through `scripts/heavy.sh`, load `6.33`,
   `rc=0`, 40 s):**
   - `FCP = 973.3 ms`, `LCP = 973.3 ms`, **`TBT = 5,329.3 ms`**.
   - `mainthread-work-breakdown`: Script Evaluation `7,554.3 ms` (+5,274.5 vs fixtures), Other
     `1,954.9 ms` (+830.0), Style & Layout `178.1 ms`, GC `145.7 ms`, Rendering `23.3 ms`,
     Script Parsing & Compilation `21.8 ms`, Parse HTML & CSS `17.9 ms`.
   - `bootup-time`: `assets/open-BFKlGTVl.js` **`5,248.1 ms`** (`5,085.6 ms` eval; +4,242.4 vs
     fixtures), `Unattributable` **`2,776.8 ms`** (`1,288.6 ms` eval; +1,970.2),
     `assets/index-Brpgmcg2.js` `1,350.6 ms` (`1,101.3 ms` eval), `/today` `161.1 ms`.
   - `long-tasks` (19 tasks): `1,209 ms` (`1,159 ms` blk, `Unattributable`) plus 8 chunked
     `open-BFKlGTVl.js` tasks (`593 / 588 / 588 / 573 / 555 / 518 / 379 / 315 ms`, totaling
     `3,745 ms` blocking), matching `CATALOG_CHUNK_SIZE = 2,000` across 13,390 foods + 903
     exercises (internal split among JSON parse, Zod `safeParse`, and IDB `bulkPut` inside
     `open-*.js` / `Unattributable` remains inferred).

Restored fixtures (`rm -rf apps/web/public/data && npm run build`): verified
`manifest.json` says `"source": "fixtures"` (200 foods, 142 exercises).

### Restored Fixture-Build Verification (`scripts/heavy.sh`)

1. `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=desktop-chromium`:
   `rc=0` (2 passed, 2.7 m), load `29.08` (1x, report only) / `23.60` (4x, report only):
   - 1x (Event / `inPage` p50 & p95 ms): `tickSet` 32.0/40.0 (`inPage` 50.3/1,604.8; IDB
     24.1/1,561.9), `logRecentFood` 40.0/48.0 (`inPage` 69.0/117.3), `switchTabs` 40.0/48.0
     (`inPage` 23.7/38.5), `openAddFood` 40.0/48.0 (`inPage` 29.2/36.0), `openNumberPad`
     40.0/48.0 (`inPage` 33.3/37.2).
   - 4x (Event / `inPage` p50 & p95 ms): `tickSet` 32.0/48.0 (`inPage` 203.5/3,209.9; IDB
     87.2/295.0, max 4,866.4), `logRecentFood` 88.0/152.0 (`inPage` 331.9/445.3), `switchTabs`
     112.0/144.0 (`inPage` 125.0/190.4), `openAddFood` 192.0/248.0 (`inPage` 184.6/252.1),
     `openNumberPad` 144.0/168.0 (`inPage` 139.1/162.9).
2. `scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=iphone-webkit`:
   `rc=0` (1 passed, 1 skipped, 53.9 s), load `12.80` (loaded, report only):
   - `inPage` / `legacy` p50 & p95 ms: `tickSet` 31.0/422.0 (legacy 76.0/831.0; IDB 13.0/422.0),
     `logRecentFood` 55.0/78.0 (legacy 131.0/149.0), `switchTabs` 28.0/56.0 (legacy 201.0/246.0),
     `openAddFood` 41.0/54.0 (legacy 135.0/163.0), `openNumberPad` 34.0/49.0 (legacy 107.0/140.0).
3. `scripts/heavy.sh timeout 900 npm run perf:today-cards -- --project=desktop-chromium`:
   `rc=0` (1 passed, 1.9 m), load `10.17 -> 5.38` (**counted**), `nonHeadingLcpCount = 0`:
   - `A-cold` (wall `19,250 ms/visit`): FCP = LCP `6,796 ms`, `firstCard` `17,686.1 ms`,
     `allCards` `18,636.7 ms` (`nutrition 18,056.1`, `water 17,686.1`, `training 17,730.4`,
     `weightTrend 18,599.3`, `progress 18,521.6 ms`), `blockingFcpToCardsMs` `21 ms` (total
     `247 ms`).
   - `B-cold` (wall `18,734 ms/visit`): FCP = LCP `6,396 ms`, `firstCard` `17,484.8 ms`,
     `allCards` `18,150.0 ms` (`nutrition 17,484.8`, `water 17,768.5`, `training 17,768.5`,
     `weightTrend 17,616.9`, `progress 18,150.0 ms`), `blockingFcpToCardsMs` `0 ms` (total `0 ms`).

### Static Checks (Fix Round)

- `npx prettier --check e2e/perf/in-page-probe.ts e2e/perf/interactions.perf.ts`
  `e2e/perf/today-cards.perf.ts scripts/perf/lighthouse.ts package.json` -> `rc=0`.
- `bash -n scripts/perf/strict-run.sh` -> `rc=0`.
- Added lines > 120 chars (`git diff -U0 d43163d`) + this note -> `0`.
- `npm run typecheck` -> `rc=0`.
- `LINT_BASE=883c5d3 npm run lint:changed` -> `rc=0` (4 files, 0 errors, 0 warnings).

### What Is Left (Follow-Ups)

- **m5 (deferred per brief):** Consider making `inPageMs` the Chromium primary verdict metric (with
  Event Timing as companion) so async IDB-backed UI updates are gated on Chromium too.
- **Pre-existing `strict-run.sh` step 5:** Lines 146–147 (`perf:startup`, report-only) are still
  bare commands under `set -euo pipefail`; left untouched per brief, worth wrapping like step `2b`.
- Counted full-catalog `strict-run.sh` pass runs after batch 17 merges (together with `PERF-K96`).
