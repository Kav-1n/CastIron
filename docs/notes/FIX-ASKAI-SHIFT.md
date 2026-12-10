# FIX-ASKAI-SHIFT — AddFoodPage scroll shift when catalog-loading banner unmounts

## Triage

### Verdict
**Pre-existing WebKit bug, exposed by Batch 18 (`PERF-K99`).** The scroll shift reproduces identically
to the exact pixel (`top = -64`, `deltaTop = -323`) on pre-batch 18 `d5dd4f15` whenever the catalog
finishes loading after `"Not now"` returns. Batch 18 did not break `AddFoodPage`; rather, moving the
catalog load into a module worker (`PERF-K99`) freed the main thread (making Ask AI + `"Not now"`
return faster) while adding module-worker startup overhead, flipping the natural timing order on
`iphone-webkit` so the catalog now finishes *after* `"Not now"` returns instead of *before*.

### Mechanism (verified in CI v2 trace and live probes)
- CI v2 trace (`ci18-failures/askai822-iw-v2/`):
  - `AddFoodPage` loads at `717–761 ms`; `catalogWorker` fetches at `1417 ms`, `catalog.worker` at
    `1460 ms`, `AskAiPage` at `1686 ms`, `data/manifest.json` at `1696 ms`, `foods-generic` at
    `1847 ms`, `exercises` at `1920 ms`, and `housekeeping` (which runs immediately after
    `loadCatalog` resolves in `apps/web/src/app/boot.ts:252-260`) at `2326 ms`.
  - Screencast frame `...471523.jpeg` shows `/food/<day>/add?tab=search` at `scrollY = 0` with the
    `"Food database is loading…"` banner (`AddFoodPage.tsx:949-951`); frame `...471544.jpeg` (21 ms
    later) shows the page scrolled down to center `"Ask AI"` (`top = 259`, `scrollY = 699`) with the
    bottom edge of the banner peeking at the top; frame `...471665.jpeg` (121 ms later) shows the
    banner unmounted and `"Search / Recent"` at the top of the viewport, pushing `"Ask AI"` to
    `top = -64`.
- Root cause in layout/browser engines:
  - At `320x568` with `200%` text, the `"Food database is loading…"` banner plus its flex `gap-3`
    (`12 px`) is `411 px` tall (`scrollY` to center Ask AI drops from `699` to `288`).
  - Chromium implements CSS Scroll Anchoring (`overflow-anchor: auto`), so when the banner unmounts
    above the viewport it automatically adjusts `window.scrollY` from `699` to `288` (`-411 px`) and
    keeps Ask AI stationary (`top = 259 -> 259`, `deltaTop = 0`).
  - WebKit (`iphone-webkit` and `desktop-webkit`) has no CSS Scroll Anchoring. When the banner
    unmounts, `window.scrollY` stays pinned until clamped to the shorter document's `maxScrollY`
    (`611`, a `-88 px` clamp). Everything below the banner jumps up by `411 - 88 = 323 px`, moving
    Ask AI from `top = 259` to `top = -64`. The same shift hits any WebKit user scrolled below the
    banner when it unmounts (after `"Not now"`, `"Back to Search"`, or manual scrolling).

### Deterministic probe results
Holding the catalog load (`/assets/catalogWorker-*.js` on `587fd104`; `/data/manifest.json` on
`d5dd4f15` so `AddFoodPage`'s own core `catalog-*.js` chunk is not blocked) until `"Not now"`
returns, `Ask AI` is focused, and `220 ms` + 2 rAFs pass, then releasing, waiting for the banner to
hide and 2 rAFs:

| Build | Project | Load | Before (`top`, `scrollY`) | After (`top`, `scrollY`) | `deltaTop` | Result |
|---|---|---:|---|---|---:|---|
| `d5dd4f15` (pre-B18) | `iphone-webkit` | `48.19` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `d5dd4f15` (pre-B18) | `desktop-webkit` | `48.62` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `d5dd4f15` (pre-B18) | `desktop-chromium` | `46.97` | `259`, `699` | `259`, `288` | `0` | **PASS** |
| `587fd104` (Batch 18) | `iphone-webkit` | `40.88` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `587fd104` (Batch 18) | `desktop-webkit` | `41.25` | `259`, `699` | `-64`, `611` | `-323` | **FAIL** |
| `587fd104` (Batch 18) | `desktop-chromium` | `41.82` | `259`, `699` | `259`, `288` | `0` | **PASS** |

### Natural timing (`iphone-webkit`, unthrottled, 2 single runs per build)
Timestamps are wall ms from `page.goto('/food/<day>/add?tab=search')`; `housekeeping` starts
immediately after `loadCatalog` resolves (`boot.ts:252-260`).

| Build & run | Load | `askVisible` | `notNowClick` | `returnedFocused` | `manifest` | `housekeeping` | Banner at return | Final `top` |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| `d5dd4f15` #1 | `41.72` | `1740 ms` | `2469 ms` | `2858 ms` | `1566 ms` | `2277 ms` | Gone (`false`) | `259` |
| `d5dd4f15` #2 | `45.18` | `2094 ms` | `3068 ms` | `3637 ms` | `2227 ms` | `3142 ms` | Gone (`false`) | `259` |
| `587fd104` #1 | `40.95` | `1495 ms` | `2056 ms` | `2572 ms` | `1951 ms` | `2730 ms` | Unmounting | `-64` |
| `587fd104` #2 | `39.39` | `1502 ms` | `1900 ms` | `2341 ms` | `1753 ms` | `2525 ms` | Visible (`true`) | `-64` |

- On `d5dd4f15`, in-process catalog parsing/IDB writes ran on the main thread, stretching
  `askVisible -> notNowClick` to `729–974 ms`, so `loadCatalog` finished (`housekeeping` at
  `2277 / 3142 ms`) *before* `"Not now"` returned (`2858 / 3637 ms`).
- On `587fd104`, moving the load off the main thread cut `askVisible -> notNowClick` to
  `398–561 ms`, while module worker boot delayed `manifest.json` (`1753–1951 ms` vs `1566 ms`),
  placing catalog completion (`housekeeping` at `2525 / 2730 ms`) *after* `"Not now"` returned
  (`2341 / 2572 ms`), triggering the pre-existing WebKit scroll-anchoring gap on both runs.
