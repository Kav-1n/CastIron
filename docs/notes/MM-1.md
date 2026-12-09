# MM-1 — Muscle map colours & colour keys

- **Branch:** `Kav1n/mm-1-muscle-colours` (from `42f749bc2745e3dea2458840abcc5d84d73d028d`)
- **Outcome:** Replaced the lavender muscle-map palette with standard warm fitness-app colours (warm red primary, lighter orange/yellow secondary, neutral grey body; warm neutral-grey → yellow/orange/red sequential heat ramp) across all four theme states (Light, Light HC, Dark, Dark HC), added a built-in compact colour key to `MuscleMap` heat mode, updated roles and `VolumeDetail` legend swatches to the new tokens, verified WCAG/CVD/reflow compliance, and captured side-by-side before/after comparisons for every map surface and the calendar.

---

## 1. Colours chosen & verified contrast / CVD

All neutral body tokens (`--muscle-body` and `--muscle-0`) are pure achromatic greys (`R === G === B`, zero blue or lavender tint). Internal anatomical seams in roles mode use `--muscle-map-seam: var(--border-control)` so seams remain legible on the neutral grey body in both Light and Dark while `--muscle-stroke` draws the crisp outer silhouette.

### Token values

| Token | Light | Light HC | Dark | Dark HC |
|---|---|---|---|---|
| `--muscle-body` | `#d0d0d0` | `#d0d0d0` | `#3d3d3d` | `#363636` |
| `--muscle-primary` | `#c52828` | `#991515` | `#f25449` | `#ff7568` |
| `--muscle-secondary` | `#d97706` | `#b55800` | `#f7c548` | `#ffe26a` |
| `--muscle-0` | `#d0d0d0` | `#c8c8c8` | `#3d3d3d` | `#363636` |
| `--muscle-1` | `#d69c0a` | `#ca9106` | `#a6311d` | `#a32e1b` |
| `--muscle-2` | `#d46410` | `#c25408` | `#db5a1e` | `#df591d` |
| `--muscle-3` | `#be261a` | `#a81c12` | `#f59322` | `#ff992b` |
| `--muscle-4` | `#780e0e` | `#5c0808` | `#ffd859` | `#ffe573` |
| `--muscle-stroke` | `#4e5866` | `#28303a` | `#8c98a8` | `#d7dfe9` |

**Design rationale on heat ramp ordering:**
- In **Light / Light HC** (card `--surface-raised: #ffffff`), luminance decreases monotonically from neutral grey (`#d0d0d0`) → warm golden yellow (`#d69c0a`) → warm orange (`#d46410`) → warm red (`#be261a`) → deep crimson (`#780e0e`), so more volume always means higher contrast against the card.
- In **Dark / Dark HC** (card `--surface-raised: #171b22` / `#11151c`), increasing contrast against the dark card requires strictly increasing luminance (`L0 < L1 < L2 < L3 < L4`). Because pure sRGB red caps at relative luminance `0.2126`, Dark uses a glowing thermal ramp from neutral charcoal (`#3d3d3d`) → deep ember red (`#a6311d`) → vermilion (`#db5a1e`) → warm orange (`#f59322`) → glowing warm gold (`#ffd859`). Every step stays rich and warm with zero muddy browns or washed-out pinks, and every higher volume step has higher contrast against the card.

### Contrast ratios (from `node docs/design/tools/contrast.mjs`)

| Foreground | Background | Role | Min (HC min) | Light | Light HC | Dark | Dark HC | Status |
|---|---|---|---:|---:|---:|---:|---:|---|
| `--muscle-body` | `--surface-raised` | Muscle role | 1.5:1 (1.5:1) | 1.54:1 | 1.54:1 | 1.59:1 | 1.51:1 | PASS |
| `--muscle-primary` | `--muscle-body` | Muscle role | 3.0:1 (4.5:1) | 3.67:1 | 5.51:1 | 3.18:1 | 4.60:1 | PASS |
| `--muscle-secondary` | `--muscle-body` | Muscle role | 2.0:1 (3.0:1) | 2.07:1 | 3.12:1 | 6.74:1 | 9.40:1 | PASS |
| `--muscle-primary` | `--muscle-secondary` | Muscle role | 1.5:1 (1.5:1) | 1.78:1 | 1.76:1 | 2.12:1 | 2.04:1 | PASS |
| `--muscle-0` | `--surface-raised` | Ramp | 1.5:1 (1.5:1) | 1.54:1 | 1.67:1 | 1.59:1 | 1.51:1 | PASS |
| `--muscle-1` | `--muscle-0` | Ramp | 1.5:1 (1.5:1) | 1.58:1 | 1.66:1 | 1.59:1 | 1.71:1 | PASS |
| `--muscle-2` | `--muscle-1` | Ramp | 1.5:1 (1.5:1) | 1.53:1 | 1.66:1 | 1.78:1 | 1.88:1 | PASS |
| `--muscle-3` | `--muscle-2` | Ramp | 1.5:1 (1.5:1) | 1.62:1 | 1.61:1 | 1.65:1 | 1.76:1 | PASS |
| `--muscle-4` | `--muscle-3` | Ramp | 1.5:1 (1.5:1) | 1.86:1 | 1.90:1 | 1.68:1 | 1.70:1 | PASS |
| `--muscle-4` | `--muscle-0` | Ramp span | 3.0:1 (3.0:1) | 7.29:1 | 8.41:1 | 7.87:1 | 9.61:1 | PASS |
| `--muscle-stroke` | `--surface-raised` | UI | 3.0:1 (4.5:1) | 7.21:1 | 13.34:1 | 5.90:1 | 13.61:1 | PASS |

### CVD separation (Machado 2009 severity 1.0, CIE76 ΔE ≥ 10 enforced for protan & deutan)

| Group | Theme | Min protan ΔE (worst pair) | Min deutan ΔE (worst pair) | Min tritan ΔE (info) | Status |
|---|---|---:|---:|---:|---|
| Muscle roles (3 pairs) | Light | 38.5 (`primary/secondary`) | 25.5 (`primary/secondary`) | 27.1 (`primary/secondary`) | PASS |
| Muscle roles (3 pairs) | Light HC | 30.2 (`primary/secondary`) | 21.5 (`primary/secondary`) | 19.8 (`primary/secondary`) | PASS |
| Muscle roles (3 pairs) | Dark | 35.9 (`primary/body`) | 29.4 (`primary/secondary`) | 58.9 (`primary/secondary`) | PASS |
| Muscle roles (3 pairs) | Dark HC | 42.6 (`primary/body`) | 31.0 (`primary/secondary`) | 56.9 (`primary/secondary`) | PASS |

All existing chart series 1–6 (15 pairs) and core macro (6 pairs) CVD checks continue to pass (`520/520` checks in `contrast.mjs`). `tokens.contrast.test.ts` additionally enforces monotonic contrast ordering of `--muscle-0..4` against `--surface-raised` in all four theme states.

---

## 2. Colour key design & accessibility choice

- **Roles mode (Exercise detail, Logger exercise panel, Finish summary sheet):** Kept the existing `Primary: ...` and `Secondary: ...` legend copy inside `MuscleMap.tsx`, updated swatches to `h-3.5 w-3.5 shrink-0` (14 px) pointing at `--muscle-primary` and `--muscle-secondary` (both via Tailwind utility classes before `MuscleMap.css` lazy-loads and via `MuscleMap.css` `[data-muscle-swatch]`), bordered with `--muscle-stroke`.
- **Heat mode — built-in key (`MuscleMap.tsx`, shown whenever `showLegend` is not `false`):** Renders a compact, calm `No sets [0][1][2][3][4] More sets` key (`data-muscle-legend="heat"`) with five `14px × 14px` swatches (`data-muscle-heat-swatch="0..4"`) bordered with `--muscle-stroke`. Uses `flex-wrap justify-center` with fixed `14px` swatches so all five steps stay together cleanly and wrap under `No sets` / above `More sets` at `320 px` with `200%` text (zero horizontal scroll, zero overlap). Automatically appears on `VolumePreviewPanel` without editing that file.
  - **Screen-reader choice:** Marked `aria-hidden="true"` on the built-in heat key. The `MuscleMap` container already exposes `role="img"` (making children presentational in ARIA) with `aria-label={summaryText}` listing every active muscle and its percentage, and callers (`VolumePreviewPanel`) immediately follow the map with a full accessible `<ul aria-label={title}>` of exact set counts per muscle. Hiding the purely visual ramp scale avoids redundant screen-reader verbosity while keeping the exact data accessible.
- **Progress > Volume (`VolumeDetail.tsx`):** Keeps `showLegend={false}` on `<MuscleMap>` and renders its own semantic, screen-reader-readable `<ul>` set-range / freshness `Legend` (`data-testid="volume-legend"`), recoloured automatically via `--muscle-0..4` and upgraded to matching `h-3.5 w-3.5 shrink-0 rounded-[3px] border-[var(--muscle-stroke)]` swatches (fixing swatch squishing when `More than 20 sets` wraps at 320 px / 200% text).
- **Forced colours (`@media (forced-colors: active)`):** Kept all existing forced-colors rules for roles, heat tiers, focus halos, and `VolumeDetail` swatches, and extended the heat-swatch forced-colors selectors in `MuscleMap.css` to cover `[data-ui='muscle-map'] [data-muscle-heat-swatch='0..4']` as well.
- **Wording:** Calm throughout (`No sets` … `More sets`, existing `Primary:` / `Secondary:` and `VolumeDetail` set/freshness labels); zero alarm words or warning icons.

---

## 3. Before / after proof (`e2e/muscle-colours.spec.ts`)

- **On `42f749b` (before changes), `desktop-chromium`:** **3 failed / 3**
  - Light: expected `primaryFill` `"rgb(197, 40, 40)"`, received `"rgb(96, 70, 184)"` (lavender `--accent`).
  - Dark: expected `primaryFill` `"rgb(242, 84, 73)"`, received `"rgb(184, 166, 248)"` (lavender `--accent`).
  - 320 px / 200% text: locator `[data-muscle-legend="heat"]` not found on routine editor volume preview.
- **On tip (`Kav1n/mm-1-muscle-colours`), `desktop-chromium`:** **3 passed / 3** (51.0 s).
- **On tip (`Kav1n/mm-1-muscle-colours`), `iphone-webkit`:** **3 passed / 3** (1.2 m, including full CSP and console guards).

---

## 4. Picture index (`.shots/MM-1/`)

- **Index page:** `.shots/MM-1/index.html`
- **Raw captures:** `.shots/MM-1/before/` (30 PNGs) and `.shots/MM-1/after/` (30 PNGs, exact 1:1 filenames)
- **Side-by-side 2×2 comparisons** (before left, after right; light top, dark bottom) in `.shots/MM-1/compare/`:
  1. `exercise-detail-390.png`, `exercise-detail-1440.png`
  2. `logger-panel-1440.png` *(note: `WorkoutLoggerPage` renders `inspectorPane` inside `hidden lg:block`, so the logger's inline exercise panel is desktop-only)*
  3. `finish-summary-390.png`, `finish-summary-1440.png`
  4. `progress-volume-390.png`, `progress-volume-1440.png`, `progress-volume-320-200pct.png`
  5. `progress-freshness-390.png`, `progress-freshness-1440.png`
  6. `routine-volume-390.png`, `routine-volume-1440.png`, `routine-volume-320-200pct.png`
  7. `progress-calendar-390.png`, `progress-calendar-1440.png`

---

## 5. Freshness mode & CalendarCard findings

- **Freshness mode (`VolumeDetail.tsx` with `?mode=freshness`):** Verified visually in `compare/progress-freshness-390.png` and `compare/progress-freshness-1440.png`. `freshnessBucket` maps `100% fresh` → tier 0 (`--muscle-0`, neutral grey = rested) and `≤25% fresh` → tier 4 (`--muscle-4`, highest intensity = most fatigued). Both Light and Dark read the exact right way round: rested muscles stay neutral grey while recently worked / fatigued muscles light up in warm tones matching the `Legend` (`Fully fresh` → `25% fresh or less`).
- **Progress overview calendar (`CalendarCard.tsx:156`, not edited — owned by Q3F-3c):** Verified visually in `compare/progress-calendar-390.png` and `compare/progress-calendar-1440.png`.
  - Workout days (`--muscle-3`) still stand out clearly from rest days (`--muscle-0`) in both themes, and the centered `--surface-raised` dot keeps high contrast (`5.7:1` white on `#be261a` in Light, `8.1:1` dark slate on `#f59322` in Dark).
  - However, because `CalendarCard` borrows `--muscle-3`, workout days now appear warm red in Light and bright orange in Dark, which clashes slightly with the surrounding Graphite Lavender UI chrome and can read as "flagged" in Light mode on a streak/activity calendar.
  - **Token suggestion:** Decouple `CalendarCard.tsx` from `--muscle-3` / `--muscle-0` by introducing dedicated calendar tokens (e.g. `--calendar-day-active` mapped to `--accent` or `--status-success` and `--calendar-day-empty` mapped to `--surface-sunken` or `--muscle-body`) in a follow-up after Q3F-3c merges.

---

## 6. Commands run, results & load averages

| Command | Result | Load average (start → end) |
|---|---|---|
| `df -h /` | 18 GB free (≥ 12 GB) | `51.10, 48.52, 48.85` |
| `nice -n 10 npm ci && nice -n 10 npm run build` (on `42f749b`) | PASS | → `66.77, 59.82, 53.47` |
| Before capture: `e2e/_mm1-capture.spec.ts --project=desktop-chromium --workers=1` | PASS (4/4; 320-200pct re-run 2/2) | `60.98 → 63.58`; `67.27 → 65.80` |
| Before capture: `e2e/_mm1-capture.spec.ts --project=iphone-webkit --workers=1` | 12/12 PNGs captured (probe switched to `@playwright/test` after WebKit screenshot style CSP notice) | `66.38` |
| Baseline failure proof: `e2e/muscle-colours.spec.ts --project=desktop-chromium --workers=1` (on `42f749b`) | **FAIL (3/3 failed as expected)** | `66.18 → 69.12` |
| `node docs/design/tools/contrast.mjs` | PASS (82 contrast pairs × 4 themes + 96 CVD pairs = 520 checks) | `55.52` |
| `npx vitest run --maxWorkers=2 src/ui/tokens.contrast.test.ts src/features/training/components/MuscleMap.test.tsx` (in `apps/web`) | PASS (2 files, 11/11 tests) | `55.52` |
| `npm run typecheck` | PASS (all workspaces + `tsconfig.json` + `e2e/tsconfig.json`) | `55.52` |
| `npx prettier --check <changed files>` | PASS (all matched files formatted) | `40.56 → 41.28` |
| `LINT_BASE=42f749b npm run lint:changed` | PASS (7 changed files, 0 errors, 0 warnings) | `54.31 → 52.22` |
| `npm run build && npm run check:bundle` | PASS (185.63 KB / 200 KB gzip, 14.37 KB headroom) | `54.31 → 52.22` |
| After capture: `e2e/_mm1-capture.spec.ts --project=desktop-chromium --workers=1` | PASS (4/4) | `51.54 → 51.71` |
| After capture: `e2e/_mm1-capture.spec.ts --project=iphone-webkit --workers=1` | PASS (4/4) | `52.43 → 57.01` |
| `e2e/muscle-colours.spec.ts --project=desktop-chromium --workers=1` (on tip) | **PASS (3/3, 51.0 s)** | `49.84 → 54.53` |
| `e2e/muscle-colours.spec.ts --project=iphone-webkit --workers=1` (on tip) | **PASS (3/3, 1.2 m)** | `53.25 → 50.18` |
| `e2e/muscle-map.spec.ts --project=desktop-chromium --workers=1` | **PASS (3/3, 28.2 s)** | `49.40 → 55.02` |
| `e2e/training-routines.spec.ts --project=desktop-chromium --workers=1` | **PASS (2/2, 44.8 s)** | `55.87 → 55.77` |
| `e2e/progress-volume.spec.ts --project=desktop-chromium --workers=1` | **PASS (5/5, 1.1 m)** | `55.47 → 59.12` |
| `e2e/ui-refresh-training.spec.ts --project=desktop-chromium --workers=1` | **PASS (27/27, 6.0 m; all TR-6 reflow & axe checks green)** | `59.57 → 47.83` |

---

## 7. Files changed

- `apps/web/src/ui/tokens.css` & `docs/design/tokens.css` (byte-for-byte identical)
- `docs/design/tools/contrast.mjs`
- `docs/design/tokens.md`
- `apps/web/src/ui/tokens.contrast.test.ts`
- `apps/web/src/features/training/components/MuscleMap.tsx`
- `apps/web/src/features/training/components/muscle-map/MuscleMap.css`
- `apps/web/src/features/training/components/MuscleMap.test.tsx`
- `apps/web/src/features/progress/volume/VolumeDetail.tsx`
- `e2e/muscle-colours.spec.ts`
- `docs/notes/MM-1.md`

---

## 8. Recommended follow-ups

1. **`VolumePreviewPanel.tsx:6` header comment** (not edited here — owned by another batch-15 branch): update `"Calm WB-1 wording: zero red alarm styling."` to clarify that warm red/orange/yellow muscle-map heat fills follow standard fitness-app conventions while copy and band indicators remain calm and non-alarming.
2. **`CalendarCard.tsx:156`** (not edited here — owned by Q3F-3c): switch workout-day / rest-day fills from `--muscle-3` / `--muscle-0` to dedicated calendar tokens (e.g. `--calendar-day-active` / `--calendar-day-empty`, or `--accent` / `--surface-sunken`) so the 12-week calendar stays visually aligned with the app's brand chrome instead of inheriting muscle-map heat tones.
3. **`docs/design/components.md` §4.8** (not in MM-1's allowed file list): update prose mentioning lavender `--muscle-0..4` or `--accent`/`--chart-3` roles if still present after batch 15 merges.
