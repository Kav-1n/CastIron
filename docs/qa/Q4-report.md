# Castiron — Q4 Performance & Accessibility Report

_Task: Q4 · Date: 2026-12-08 · Base tree: `40e5c47f1b139652b4a91f089e91f27e4326ff76` (batch 14 candidate)
· Branch: `Kav1n/q4-perf-a11y`_

---

## 1. Executive Summary & Budget Scorecard (PRD §9, ARCH §16)

A run's pass/fail counts only when started at host 1-minute load `<= 12.00` (`cut -d' ' -f1
/proc/loadavg`). Runs started above `12.00` on the shared build host are marked **`loaded, report
only`**; re-run them in a quiet window on the batch 15 candidate via
[`scripts/perf/strict-run.sh`](../../scripts/perf/strict-run.sh).

- **Counted budgets passed:** **3** (Initial JS bundle, Full-catalog food search on Chromium & iPhone
  WebKit, Heavy-profile IndexedDB queries on all 3 projects)
- **Counted budgets failed:** **0** _(plus 1 counted report-only warm-startup finding: `Q4-3`)_
- **Loaded (report-only) budgets requiring quiet-window strict re-run:** **2** (Lighthouse LCP and
  Heavy-profile interactions + set persistence — both also surface genuine app defects `Q4-1` and `Q4-2`
  / `K68`)
- **Highest host load at start of a counted run:** **`10.72`** (`perf:search desktop-chromium`; all
  counted runs started at `8.28–10.72`)
- **Accessibility:** Static token contrast gate **480/480 PASS**, `tokens.css` byte-identical to
  `docs/design/tokens.css`, **`e2e/a11y --repeat-each=3 --trace=off` PASS (`399 passed, 42 skipped, 0
  failed, 0 flaky` in `48.0m` / `~16.0 min` CI time added across all 3 projects; `+147` tests, `1383 →
  1530`)**, **3 new app defects** filed as `test.fixme()` (`Q4-BUG-1`, `Q4-BUG-2`, `Q4-BUG-3`), **1 known
  item** marked `test.fixme()` (`K56`).

| Budget (PRD §9 / ARCH §16) | Target | Measured (median / p95) | Status | Load at start | Tool |
|---|---|---|---|---|---|
| **Initial JS bundle** | `≤ 200 KB` gzip, 0 Zod/table schemas | **`185.63 KB` gzip** (`14.37 KB` headroom; 44 chunks; 0 Zod/schema modules) | **PASS (counted)** | N/A (build-time) | `npm run check:bundle` |
| **LCP — Case A cold** (mobile 4G, 4× CPU) | `< 2,000 ms` (median of 5) | Run 1: **`11,344.3 ms`** / p95 `12,751.4 ms`<br>Run 2: **`7,277.7 ms`** / p95 `12,015.6 ms` | **loaded, report only (OVER — `Q4-1`)** | `25.86` / `32.43` | `npm run perf:lcp` (LH 13.7.0) |
| **LCP — Case A warm** (SW-cached, 4× CPU) | `< 2,000 ms` (median of 5) | Run 1: **`990.3 ms`** / p95 `1,708.1 ms`<br>Run 2: **`622.2 ms`** / p95 `786.6 ms` | **loaded, report only (UNDER)** | `25.86` / `32.43` | `npm run perf:lcp` (LH 13.7.0) |
| **LCP — Case B cold** (iPhone 15 Pro, 4G, 1× CPU) | `< 2,000 ms` (median of 5) | Run 1: **`7,071.9 ms`** / p95 `7,124.7 ms`<br>Run 2: **`7,303.8 ms`** / p95 `11,822.9 ms` (3.2% diff) | **loaded, report only (OVER — `Q4-1`)** | `25.86` / `32.43` | `npm run perf:lcp` (LH 13.7.0) |
| **LCP — Case B warm** (iPhone 15 Pro, SW, 1× CPU) | `< 2,000 ms` (median of 5) | Run 1: **`204.8 ms`** / p95 `221.4 ms`<br>Run 2: **`199.8 ms`** / p95 `232.4 ms` (2.4% diff) | **loaded, report only (UNDER)** | `25.86` / `32.43` | `npm run perf:lcp` (LH 13.7.0) |
| **Food search** (full 13,390 foods, 240 queries) | `p95 < 50 ms` | Chromium: p50 `1.30 ms` / **p95 `7.20 ms`**<br>iPhone WebKit: p50 `1.00 ms` / **p95 `8.00 ms`** | **PASS (counted)** | `10.72` / `9.61` | `npm run perf:search` |
| **Today & diary queries** (2-yr heavy profile, 11 budgeted reads) | `p95 < 50 ms` | Worst budgeted p95:<br>Chromium **`15.40 ms`**, iPhone WebKit **`24.00 ms`**, Desktop WebKit **`19.00 ms`** | **PASS (counted)** | `9.05` / `8.28` / `8.37` | `npm run perf:queries` |
| **Interactions (5 UI actions, heavy profile)** | `p95 < 100 ms` | Chromium 1×: `48–240 ms` p95 (tick `72`, log `96`, pad `48`, tabs `232`, addFood `240`)<br>iPhone WebKit: `1,013–3,632 ms` p95; Desktop WebKit: `613–2,213 ms` p95 | **loaded, report only (re-run quiet)** | `32.94` / `40.44` / `36.55` | `npm run perf:interactions` |
| **Set IDB persistence** (PRD §9 / TR-3, 2-yr heavy profile) | `< 100 ms` (2nd IDB conn, 5 ms poll) | Chromium 1×: p50 **`1,856.5 ms`** / p95 **`2,305.7 ms`**<br>iPhone WebKit: p50 **`989.0 ms`** / p95 **`2,073.0 ms`**<br>Desktop WebKit: p50 **`651.0 ms`** / p95 **`1,433.0 ms`** | **loaded, report only (OVER — `Q4-2` / `K68`)** | `32.94` / `40.44` / `36.55` | `npm run perf:interactions` |
| **Startup (report-only)** (`/today` data visible, 10 cold + 10 warm) | Report-only (finding if warm `p95 > 1,000 ms`) | Chromium: cold `1,317.4` / `1,858.8 ms`, warm `684.5` / **`1,163.2 ms`**<br>iPhone WebKit (load 12.43): cold `2,185` / `3,569 ms`, warm `860` / **`1,301 ms`** | **Counted finding (`Q4-3`)** (Chromium) / **loaded** (WebKit) | `8.55` (counted) / `12.43` & `29.39` | `npm run perf:startup` |

---

## 2. Measurement Environment, Versions & Limits

### Machine & Tooling
- **Host:** `orca-server` (Google Cloud VM, AC-equivalent mains), Linux `7.0.0-1021-gcp` (`Ubuntu 24.04.1
  LTS`, `x86_64`)
- **CPU / RAM:** `AMD EPYC 7B13`, 8 vCPUs (8 cores × 1 thread), `31 GiB` RAM (`0 B` swap)
- **Runtime:** Node `v26.14.0`, npm `11.21.3`
- **Browsers:** Playwright `1.65.2` — Chromium `159.0.8154.6` (`chromium-1255`, Google Chrome for
  Testing) and Playwright WebKit (`webkit-2388`)
- **Lighthouse:** `lighthouse@13.7.0` + `chrome-launcher@1.2.3` (both Apache-2.0; `npm run audit` clean
  of high/critical advisories)
- **Catalog build for perf runs:** `source: "full"`, `release: "2026-10-29"` (`13,390` generic foods /
  `517.8 KB` Brotli, `903` exercises / `105.5 KB` Brotli, `1,000` UPC shards / `433,627` items, `7,776`
  EFF words, `15,914` blocklist entries). Restored to `source: "fixtures"` (`200` foods, `142` exercises)
  before a11y E2E runs.
- **Base commit measured:** `40e5c47f1b139652b4a91f089e91f27e4326ff76`

### Known Measurement Limits
1. **Shared host load:** During the 23:20–23:50 UTC window, ~11 parallel worker runs kept host load
   between `25` and `40` on 8 cores. `perf:search`, `perf:queries`, and Chromium `perf:startup` ran in a
   quieter dip (`8.28–10.72`, counted); `perf:lcp` (`25.86–32.43`) and `perf:interactions`
   (`32.94–40.44`) ran under heavy contention and are explicitly marked `loaded, report only`.
2. **Local Node static server vs production edge (Cloudflare Workers / Caddy):**
   `apps/server/src/node.ts` serves static assets over HTTP/1.1 **without gzip/Brotli compression**.
   On cold `/today` loads, Lighthouse transferred `537.3 KB` of uncompressed JS across ~44 chunks
   (spread over HTTP/1.1's 6 parallel connections) instead of `185.63 KB` gzipped over HTTP/2.
   Cold LCP on Cloudflare Workers (HTTP/2 + Brotli) is expected to be significantly lower
   (unverified until first deploy; `K12`), though cold hydration and lazy Today-card waterfalls
   remain worth optimizing (`Q4-1`).
3. **Playwright Linux WebKit vs physical iPhone Safari:** Playwright WebKit (`webkit-2388` on Linux) is
   ~3–4× slower than Chromium under host contention (K24), lacks CoreText/Metal compositing, Dynamic
   Island safe-area insets, iOS virtual keyboard `visualViewport` physics, real camera autofocus, Taptic
   `<input switch>`, and real iOS IndexedDB `Blob` storage (K30). Real-device verification is tracked in
   [`docs/qa/iphone-checklist.md`](./iphone-checklist.md).
4. **No browser throttling on WebKit:** Playwright WebKit does not expose CDP CPU throttling; 4× CPU
   throttling is measured on Chromium only (informational).

---

## 3. Re-Run Commands

### Single quiet-window strict pass (batch 15 candidate)
```bash
E2E_PORT=4964 scripts/heavy.sh timeout 7200 scripts/perf/strict-run.sh
```
_(Enforces host load `<= 12.00` by default via `--require-quiet`; pass `--allow-loaded` for a
report-only dry run. Restores fixture bundles automatically on exit.)_

### Individual commands
```bash
source ~/.nvm/nvm.sh && nvm use 26
export CI= NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false E2E_PORT=4964

# 1. Full catalog build & bundle/chunk inventory
nice -n 10 npm run data:build && npm run build && npm run check:bundle && npm run perf:chunks

# 2. Lighthouse LCP (run twice via heavy.sh, verify median agreement <= 10%)
scripts/heavy.sh timeout 3600 npm run perf:lcp
LH_OUT_NAME=lcp-run2.json scripts/heavy.sh timeout 3600 npm run perf:lcp

# 3. Full-catalog food search
npm run perf:search -- --project=desktop-chromium
nice -n 10 npm run perf:search -- --project=iphone-webkit

# 4. Heavy-profile IndexedDB queries (all 3 projects)
npm run perf:queries -- --project=desktop-chromium
nice -n 10 npm run perf:queries -- --project=iphone-webkit
nice -n 10 npm run perf:queries -- --project=desktop-webkit

# 5. Cold & warm startup (report-only)
npm run perf:startup -- --project=desktop-chromium
nice -n 10 npm run perf:startup -- --project=iphone-webkit

# 6. Heavy-profile interactions + set persistence (all 3 projects + Chromium 4x CPU)
npm run perf:interactions -- --project=desktop-chromium
nice -n 10 npm run perf:interactions -- --project=iphone-webkit
nice -n 10 npm run perf:interactions -- --project=desktop-webkit

# 7. Restore fixtures before running E2E
rm -rf apps/web/public/data && npm run build
scripts/heavy.sh timeout 3600 npm run e2e -- e2e/a11y --repeat-each=3 --trace=off
```

---

## 4. Detailed Performance Measurements

### 4.1 Initial JS Bundle & Lazy Chunks (`check:bundle`, `perf:chunks`)

- **Initial route JS:** **`185.63 KB` gzip** (`14.37 KB` headroom under `200 KB` budget), **44 initial JS
  chunks**, **0 Zod or table-schema modules** in the initial route, acyclic `shell-shared` graph.
- **Lazy JS chunks:** **263 chunks**, `2,576.39 KB` raw / `841.43 KB` gzip.
- **WASM assets:** **1 asset** (`zxing_reader.wasm`), `924.13 KB` raw / `402.59 KB` gzip (loaded lazily
  on `/food/$day/scan` inside `barcode.worker`).

Top lazy assets by gzip size (full catalog build; raw JSON in `test-results/q4/chunks.json`):

| Asset | Raw KB | Gzip KB | Owner / Route |
|---|---:|---:|---|
| `assets/zxing_reader-*.wasm` | 924.13 | 402.59 | `/food/$day/scan` (`barcode.worker` WASM) |
| `assets/crypto.worker-*.js` | 249.02 | 77.13 | `/account/*` (`crypto.worker`) |
| `assets/search.worker-*.js` | 247.22 | 74.07 | `/food/$day/add` (`search.worker`) |
| `assets/WorkoutLoggerPage-*.js` | 114.68 | 34.78 | `/train/workout/$id` (logger) |
| `assets/common-*.js` | 98.08 | 28.30 | Validation (Zod, lazy) |
| `assets/Table-*.js` | 87.41 | 25.31 | React Aria `Table` |
| `assets/uPlot.esm-*.js` | 49.71 | 21.47 | Charts (`uPlot`, lazy) |
| `assets/Dialog-*.js` | 46.52 | 17.33 | React Aria overlay positioning |
| `assets/MuscleMapCanvas-*.js` | 36.56 | 15.49 | `/train/exercises` & `/progress/volume` |
| `assets/Select-*.js` | 63.24 | 15.15 | `ui/Select.tsx` |
| `assets/DiaryPage-*.js` | 43.71 | 14.37 | `/food/$day` |
| `assets/barcode.worker-*.js` | 41.39 | 14.29 | `/food/$day/scan` |
| `assets/DataPage-*.js` | 42.53 | 13.92 | `/data` |

### 4.2 Lighthouse LCP on `/today` (`perf:lcp`, Full Catalog, 5 Runs/Case × 2 Sets)

Both sets ran through `scripts/heavy.sh` against the production full-catalog build served by
`apps/server/src/node.ts` (`E2E_PORT=4964`). Run 1 started at load `25.86`, Run 2 at load `32.43`
(**loaded, report only**).

| Case | Run 1 Med LCP | Run 2 Med LCP | Run1 vs Run2 Diff | Run 1/2 p95 LCP | FCP (R1/R2) | TBT (R1/R2) | CLS | JS Xfer | LCP Element |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **A-cold** (mobile 4G, 4× CPU) | `11,344.3 ms` | `7,277.7 ms` | 35.8% _(host load × 4× CPU)_ | `12,751 / 12,016 ms` | `1,153 / 1,005 ms` | `6,335 / 5,961 ms` | `0.01` | `536–537 KB` | Today Workout card `<p>` (`Ready to train...`) |
| **A-warm** (mobile 4G, 4× CPU, SW) | `990.3 ms` | `622.2 ms` | 37.2% _(host load × 4× CPU)_ | `1,708 / 787 ms` | `155 / 106 ms` | `1,293 / 689 ms` | `0.01` | `0.0 KB` | Today notice `<p>` (low-intake notice) |
| **B-cold** (iPhone 15 Pro, 4G, 1× CPU) | `7,071.9 ms` | `7,303.8 ms` | **3.2% (≤ 10%)** | `7,125 / 11,823 ms` | `995 / 962 ms` | `2,044 / 1,240 ms` | `0.01` | `537.3 KB` | Today Nutrition card `<p>` (`— kcal · — P...`) |
| **B-warm** (iPhone 15 Pro, 4G, 1× CPU, SW) | `204.8 ms` | `199.8 ms` | **2.4% (≤ 10%)** | `221 / 232 ms` | `40 / 55 ms` | `2.0 / 1.5 ms` | `0.00` | `0.0 KB` | Today notice `<p>` (low-intake notice) |

- **Repeatability:** At 1× CPU (`B-cold` 3.2%, `B-warm` 2.4%), Run 1 and Run 2 medians agree well within
  the 10% target. At 4× CPU (`A-cold` 35.8%, `A-warm` 37.2%), shared-host load contention (`25.86 →
  32.43`) amplified variance and requires a quiet-window run via `scripts/perf/strict-run.sh`.
- **CLS:** `0.00–0.01` across all 40 Lighthouse runs on `/today` (well within Google's `0.1` good threshold).
- **Warm vs Cold:** Warm SW-cached loads easily clear `< 2.0 s` on both profiles (`~200 ms` on Case B,
  `622–990 ms` on Case A). Cold loads hit `~7.1–7.3 s` even at 1× CPU (`Q4-1`).

### 4.3 Food Search on Full Catalog (`perf:search`, 13,390 Foods, 240 Queries)

All queries executed through the production `search.worker` protocol against the served
`foods-generic.*.json` bundle (`source: "full"`, `13,390` items; 240 realistic queries: 1-char prefixes,
partial words, multi-word phrases, typos, brand-like terms).

| Project | Load at start | Status | Index Build | p50 | **p95** (budget `< 50 ms`) | Max | Mean |
|---|---:|---|---:|---:|---:|---:|---:|
| `desktop-chromium` | `10.72` | **PASS (counted)** | `185.5 ms` | `1.30 ms` | **`7.20 ms`** | `25.20 ms` | `2.35 ms` |
| `iphone-webkit` | `9.61` | **PASS (counted)** | `162.0 ms` | `1.00 ms` | **`8.00 ms`** | `24.00 ms` | `2.57 ms` |

### 4.4 Heavy-Profile IndexedDB Queries (`perf:queries`, 50 Runs Each, All 3 Projects)

Seeded via B4a's two-year heavy generator: `14,978` `diaryEntries`, `20,064` `sets`, `418` `workouts`,
`2,190` `waterLogs`, `755` `bodyMetrics`, `24` `dayStatus`. Seed times: Chromium `3.3 s`, iPhone WebKit
`8.6 s`, Desktop WebKit `9.1 s`. All three runs started at **counted** host load (`8.28–9.05`).

| Query | Category | Rows | Chromium p50 / **p95** | iPhone WebKit p50 / **p95** | Desktop WebKit p50 / **p95** | Verdict (`< 50 ms`) |
|---|---|---:|---:|---:|---:|---|
| `diaryOfDay` | B4a budget | 17 | `1.1` / **`1.5 ms`** | `2.0` / **`5.0 ms`** | `2.0` / **`2.0 ms`** | **PASS** |
| `setsOfWorkout` | B4a budget | 48 | `2.3` / **`3.0 ms`** | `3.0` / **`6.0 ms`** | `3.0` / **`5.0 ms`** | **PASS** |
| `diaryLast7Days` | B4a budget | 139 | `7.1` / **`7.8 ms`** | `7.0` / **`9.0 ms`** | `7.0` / **`9.0 ms`** | **PASS** |
| `latestBodyMetric` | B4a budget | 1 | `0.3` / **`0.8 ms`** | `1.0` / **`1.0 ms`** | `1.0` / **`4.0 ms`** | **PASS** |
| `setsOfExerciseByDate` | B4a budget | 100 | `10.8` / **`15.4 ms`** | `14.0` / **`24.0 ms`** | `12.0` / **`19.0 ms`** | **PASS** |
| `todayWaterLogs` | Today/diary | 3 | `0.5` / **`1.1 ms`** | `1.0` / **`3.0 ms`** | `1.0` / **`1.0 ms`** | **PASS** |
| `todayDayStatus` | Today/diary | 0 | `0.2` / **`0.6 ms`** | `1.0` / **`1.0 ms`** | `0.0` / **`1.0 ms`** | **PASS** |
| `todayDayTargets` | Today/diary | 0 | `0.6` / **`2.8 ms`** | `1.0` / **`3.0 ms`** | `1.0` / **`2.0 ms`** | **PASS** |
| `todayNutritionDailyCached` | Today/diary | 7 | `0.9` / **`2.1 ms`** | `2.0` / **`3.0 ms`** | `1.0` / **`2.0 ms`** | **PASS** |
| `todayActiveWorkouts` | Today/diary | 0 | `0.3` / **`0.8 ms`** | `1.0` / **`2.0 ms`** | `0.0` / **`1.0 ms`** | **PASS** |
| `todaySettingsAndTargets` | Today/diary | 2 | `0.4` / **`1.9 ms`** | `1.0` / **`2.0 ms`** | `0.0` / **`1.0 ms`** | **PASS** |
| `setsOfExerciseAllTime` | _Reference (unbounded)_ | 1,674 | `79.1` / `84.2 ms` | `72.0` / `78.0 ms` | `75.0` / `86.0 ms` | _Reference only_ |

### 4.5 Cold & Warm Startup (`perf:startup`, Report-Only, 10 Cold + 10 Warm `/today` Visits)

Measured from `navigationStart` (`performance.timeOrigin`) to Today displaying seeded data (`kcal` rendered).

| Project | Load at start | Status | Cold p50 / p95 | Warm p50 / **p95** | Warm `> 1,000 ms`? |
|---|---:|---|---:|---:|---|
| `desktop-chromium` | `8.55` | **Counted** | `1,317.4` / `1,858.8 ms` | `684.5` / **`1,163.2 ms`** | **YES (`Q4-3`)** |
| `iphone-webkit` (run 1) | `12.43` | loaded, report only | `2,185.0` / `3,569.0 ms` | `860.0` / **`1,301.0 ms`** | YES (loaded) |
| `iphone-webkit` (run 2) | `29.39` | loaded, report only | `2,930.0` / `4,019.0 ms` | `1,323.0` / **`2,591.0 ms`** | YES (loaded) |

### 4.6 Heavy-Profile Interactions & Set Persistence (`perf:interactions`, 20 Runs Each)

All full-catalog interaction runs started at high host load (`32.94–40.44`) and are **`loaded, report
only`**. For reference, an earlier fixture smoke run of `desktop-chromium` 1× CPU at load `19.65`
recorded all 5 UI interactions comfortably under `100 ms` (`tickSet` `40 ms`, `logRecentFood` `48 ms`,
`switchTabs` `56 ms`, `openAddFood` `64 ms`, `openNumberPad` `32 ms`), while `tickSet (IDB persist)` was
already **`1,680.6 ms` p50 / `2,009.2 ms` p95**, confirming the persistence bottleneck (`Q4-2` / `K68`)
is independent of host load.

| Interaction (`< 100 ms` budget) | Chromium 1× (load `32.94`) p50 / p95 | Chromium 4× CPU info (load `37.36`) p50 / p95 | iPhone WebKit (load `40.44`) p50 / p95 | Desktop WebKit (load `36.55`) p50 / p95 |
|---|---:|---:|---:|---:|
| `tickSet` (UI) | `40.0` / `72.0 ms` | `72.0` / `168.0 ms` | `1,424.0` / `3,632.0 ms`\* | `1,338.0` / `2,213.0 ms`\* |
| **`tickSet` (IDB persist, 5 ms poll)** | **`1,856.5` / `2,305.7 ms`** (`K68`) | **`3,020.3` / `11,628.2 ms`** (`K68`) | **`989.0` / `2,073.0 ms`** (`K68`) | **`651.0` / `1,433.0 ms`** (`K68`) |
| `logRecentFood` (`+`) | `56.0` / `96.0 ms` | `88.0` / `192.0 ms` | `495.0` / `1,151.0 ms` | `426.0` / `703.0 ms` |
| `switchTabs` (`Today ↔ Train`) | `112.0` / `232.0 ms` | `232.0` / `392.0 ms` | `1,709.0` / `2,660.0 ms` | `560.0` / `842.0 ms` |
| `openAddFood` (`/today → Add Food`) | `112.0` / `240.0 ms` | `336.0` / `552.0 ms` | `881.0` / `1,237.0 ms` | `334.0` / `969.0 ms` |
| `openNumberPad` (390×844 coarse) | `32.0` / `48.0 ms` | `128.0` / `200.0 ms` | `570.0` / `1,013.0 ms` | `299.0` / `613.0 ms` |

_\*WebKit measures `event.timeStamp → 2nd rAF after expect(firstSwitch).toBeChecked()`; because the set
checkbox is controlled by Dexie `useLiveQuery`, WebKit's `tickSet (UI)` includes the `K68` persistence
wait, whereas Chromium's Event Timing API reports only the browser click-to-paint frame (`40 / 72 ms`)._

---

## 5. Accessibility Verification Beyond Axe (`e2e/a11y/`)

| Suite | Scope Verified | Status |
|---|---|---|
| **Static contrast & token parity** (`themes.spec.ts`) | `node docs/design/tools/contrast.mjs` (**480/480 checks PASS**); `apps/web/src/ui/tokens.css` matches `docs/design/tokens.css` verbatim (0 diff) | **PASS** |
| **Axe comprehensive sweep** (`axe.spec.ts`) | Every route in `docs/design/ia.md` §2 in empty, loaded, and error states (light & dark); lazy chunk error boundary; primary sheets & dialogs open; `prefers-contrast: more` (light & dark); Chromium `forced-colors: active` (`components.md` §5.1 12 `data-ui` hooks) | **PASS** (`1 test.fixme`: `Q4-BUG-1`) |
| **Keyboard completeness** (`keyboard.spec.ts`) | Onboarding, food search + Quick Add (`q`), workout start + set tick/edit (`Space`, `Enter`, `Mod+Enter`) + rest timer + WCAG 2.4.11 focus-not-obscured, sheets/dialogs (`Esc` + focus return), Command Palette (`Mod+K`), `?` dialog + WCAG 2.1.4 single-key disable toggle, input shortcut suppression, `<main>` focus on SPA nav, `/account/signup` with no trap (2.1.2) | **PASS** (`1 test.fixme`: `Q4-BUG-3`) |
| **Targets & reflow** (`reflow.spec.ts`) | `≥ 44×44 px` target audit at 390×844 across all 10 main screens; 320×568 reflow (1.4.10); 720×450 @ DSF 2 (1440×900 @ 200% zoom); real `SetRow` across `722 / 332 / 306 / 280 px` × `0.875×–3.0×` root font sizes (0 overflow); `bypassCSP: true` 200% root text (1.4.4) + 1.4.12 text spacing | **PASS** (`2 test.fixme`: `K56`, `Q4-BUG-2`) |
| **Preferences & non-text contrast** (`themes.spec.ts`) | `prefers-reduced-motion: reduce` collapses duration tokens & computed durations; browser non-text contrast (`≥ 3.0:1` normal, `≥ 4.5:1` HC) in Light, Light HC, Dark, Dark HC for inputs, switches, focus rings, chart lines, macro bars; non-colour cues (K18 / 1.4.1) | **PASS** |
| **Semantics & live regions** (`semantics.spec.ts`) | Chart text summaries & data tables across 8 chart routes (`components.md` §4.7); `MutationObserver` + `page.clock` rest-timer announcements (start, 10 s left, done — polite, never every second); polite sync broadcast + assertive errors + status toasts (4.1.3); visible form labels + `aria-describedby` + `inputMode="decimal"`; WCAG 2.5.3 Label in Name; WCAG 3.3.8 paste + `autocomplete`; `<html lang>`, single `<h1>`, landmarks, distinct `<title>` (2.4.2); non-drag reordering buttons (2.5.7) | **PASS** |

### Documented 44×44 px Target-Size Exemptions (`reflow.spec.ts`)
1. **Inline prose links (`<p><a>`, `<li><a>`)** — WCAG 2.5.8 Inline exemption (inline text links inside sentences).
2. **Visually hidden `.sr-only` controls (`≤ 2×2 px`)** — screen-reader-only skip/helper nodes, not pointer targets.
3. **Overlaid switch `<input type="checkbox" switch>`** — measured via its interactive `<label>` /
   hit-area wrapper (`44×44 px` container), matching how users tap the control.
4. **Non-exempt real failure:** `/account` standalone link `"Forgot passphrase? Use recovery kit"`
   (`230×17 px`) — filed as **`Q4-BUG-2`** (`test.fixme()`).

---

## 6. Findings & Defects

### Performance Findings

- **`Q4-1` (High, Performance / LCP):** Cold `/today` LCP on simulated 4G is **`7,072–7,304 ms`**
  on Case B (1× CPU, 3.2% variance across 2×5 runs) and **`7,278–11,344 ms`** on Case A (4× CPU,
  loaded) vs `< 2,000 ms` budget. Warm SW-cached loads pass comfortably (`200–205 ms` Case B,
  `622–990 ms` Case A). Root causes: (1) `apps/server/src/node.ts` serves static assets uncompressed
  (`537.3 KB` JS over the wire vs `185.63 KB` gzip) over HTTP/1.1 (~44 initial chunks sharing
  HTTP/1.1's 6 parallel connections at 562.5 ms simulated RTT); Cloudflare Workers (HTTP/2 + Brotli)
  is expected to lower transfer time significantly (unverified until first deploy; `K12`); (2) cold
  LCP waits for boot + Dexie `getBootSnapshot()` + lazy Today-card chunks (`TodayCardEntry`).
  Owners: **B3** (Node static gzip/Brotli compression) + **U1 / P2b** (initial chunk count / Today
  first-paint waterfall); re-measure quiet via `scripts/perf/strict-run.sh` and at `K12`.
- **`Q4-2` (High, Performance / TR-3):** On the 2-year heavy profile (`20,064` sets), completing a
  set takes **`1,856.5 ms` p50 / `2,305.7 ms` p95** on Chromium 1× (`989 / 2,073 ms` iPhone WebKit;
  `3,020 / 11,628 ms` at 4× CPU) to persist to IndexedDB vs the `< 100 ms` PRD §9 / TR-3 budget.
  Root cause: `WorkoutLoggerPage` mounts `<LoggerDeloadBanner>` -> `useDeloadBannerState()`
  (`apps/web/src/features/training/progression/deload.ts:541`), subscribing to
  `useLiveQuery(() => listAll('sets'), [])` and triggering a full 20,064-row scan per set mutation
  alongside per-tick logger history recomputation. Owner: **K68** (`Kav1n/k68-tick-commit`, deload
  banner reads only its window's sets; logger history stops recomputing per tick); re-verify in
  batch 15+ via `scripts/perf/strict-run.sh` and at first deploy (`K12`).
- **`Q4-3` (Medium, Performance / Startup):** Report-only warm `/today` startup (`perf:startup`, 10
  visits, `navigationStart` to `kcal` rendered) exceeded `1,000 ms` at p95 on **counted**
  `desktop-chromium` (load `8.55`): p50 `684.5 ms`, **p95 `1,163.2 ms`** (loaded `iphone-webkit` at
  load `12.43`: p50 `860 ms`, p95 `1,301 ms`). Warm reloads re-execute React boot, IndexedDB
  `getBootSnapshot()` + live queries, and lazy Today-card mounts. Owner: **U1 / B4a**.

### New Accessibility Defects (`test.fixme()` in `e2e/a11y/`)

| ID | Bug ID | Severity | WCAG | Finding & Evidence | Owner |
|---|---|---|---|---|---|
| **Q4-4** | `Q4-BUG-1` | Serious | 1.3.1 / 2.4.6 (`page-has-heading-one`) | Missing-entity views `/train/workout/<missing>` ("Workout not found") and `/train/programs/<missing>` ("Program not found") render `<EmptyState>` with an `<h2>` and **no `<h1>`** on the page, failing axe `page-has-heading-one`. Tracked as `test.fixme()` in `e2e/a11y/axe.spec.ts`. | **B6a, B6b-1** |
| **Q4-5** | `Q4-BUG-2` | Moderate | 2.5.8 AA & D1 44×44 px | On `/account` at 390×844, the standalone `"Forgot passphrase? Use recovery kit"` link measures **`230×17 px`**, failing both the `44×44 px` design rule and WCAG 2.5.8 AA `24×24 px` minimum target size. Tracked as `test.fixme()` in `e2e/a11y/reflow.spec.ts`. | **B8** |
| **Q4-6** | `Q4-BUG-3` | Moderate | 2.4.3 Focus Order | `SyncBadgePopover` (`apps/web/src/ui/SyncBadge.tsx:182-195`) unmounts immediately when `isOpen` becomes `false` on `Escape` and does not invoke `useRestoreFocus`, causing focus to drop to `<body>` instead of returning to the `SyncBadge` trigger button on `iphone-webkit`. Tracked as `test.fixme()` in `e2e/a11y/keyboard.spec.ts`. | **U1** |

### Known Items Observed / Tracked (Not Filed as New `Q4-BUG`s)

| K ID | Status in Q4 | Observation |
|---|---|---|
| **K56** | `test.fixme()` in `e2e/a11y/reflow.spec.ts` | At 320 px + 200% text, bottom tab labels touch and `/body` "Measurements" breaks mid-word (zero horizontal scroll confirmed). Already owned by Q3. |
| **K61** | Recorded | Food diary water panel (`DiaryPage.tsx:341-416`) shifts below loading skeletons whose heights do not match loaded content. Already owned by Q3. |
| **K62** | Recorded | Readiness sheet lazy chunk has `Suspense fallback={null}`, `ProfileFields` / `ProgramOnboardingStep` fall back to route error boundary, and host boundaries reserve no `minHeight`. Already owned by Q3. |
| **K66** | Recorded | Desktop (1440×900) `/food` entries shift up ~130 px (`CLS ≈ 0.03`) when `min-h-[340px]` skeleton resolves to ~210 px macro summary + week strip. Already owned by Q3. |
| **K68** | Linked to `Q4-2` | Set-completion IDB persistence bottleneck (`~1.86 s` p50 on 20k sets) reproduced in `perf:interactions`; fix on `Kav1n/k68-tick-commit` in review. |

---

## 7. Real-iPhone Follow-Up

Automated checks on Linux Playwright WebKit cannot verify physical iOS hardware, VoiceOver, Dynamic
Type (`-apple-system-body`), Switch/Voice Control, standalone safe areas, Wake Lock,
`<input switch>` haptics, camera autofocus, Argon2id timing on Apple Silicon, or real iOS IndexedDB
`Blob` storage. The complete 76-item physical-device protocol is documented in
[`docs/qa/iphone-checklist.md`](./iphone-checklist.md) for the coordinator to schedule with the
user.
