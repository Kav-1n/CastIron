# UI-muscles — Anatomical MuscleMap (`react-native-body-highlighter` 3.2.0)

## Outcome
Replaced the blocky geometric mannequin and hatched fills in `apps/web/src/features/training/components/MuscleMap.tsx` with vendored, precision-optimized front + back male anatomical SVG art from `react-native-body-highlighter` v3.2.0 (MIT, `Copyright (c) 2022 ELABBASSI Hicham`), styled strictly with Graphite Lavender design tokens (`--surface-interactive` body base, `--muscle-stroke` outline, `--accent` lavender primary, `--chart-3` Cool Teal secondary, `--muscle-0..4` heat ramp, zero hatching/patterns) and OS system colours under `@media (forced-colors: active)`.

The body art lives in its own lazy chunk (`MuscleMapCanvas-*.js` + `MuscleMapCanvas-*.css`), loaded only when a `<MuscleMap>` actually mounts, with a fixed-aspect-ratio (`656 / 1280`) loading placeholder for zero layout shift. The initial route bundle stays **185.96 KB gzip (+0.00 KB)**. All 17 Castiron `MUSCLES` map to distinct, non-overlapping anatomical regions.

## Port vs. Vendor Decision
**Decision: Vendor `react-native-body-highlighter@3.2.0` male front/back paths + outer silhouette into a generated typed module (`muscle-map/bodyArt.ts`), rather than adopting `@mjcdev/react-body-highlighter@0.0.4`.**

Verified via `npm pack` into `/tmp/ui-muscles-probe` (never added to `package.json`):
- `@mjcdev/react-body-highlighter@0.0.4` (last published `2025-05-04`) ships `143.2 KB` raw / `57.3 KB` gzip (`dist/index.mjs`), depends on `ramda ^0.30.1`, bundles male and female art eagerly together, ships older v2-era art, and does not allow splitting `upper-back` into `lats` vs. `middle-back` or `gluteal` into `abductors` vs. `glutes` or applying our CSS token, forced-colors, and keyboard accessibility contracts cleanly.
- `react-native-body-highlighter@3.2.0` (published `2026-04-13`, MIT, tarball shasum `f3d698ed48a3e6619c23cdafc1a3ef386f07f813`) has the latest male front/back paths and outer contour (`SvgMaleWrapper.js`). It depends on `react-native-svg`, so it cannot be installed directly in a web app, but its MIT-licensed SVG path data can be cleanly vendored with zero runtime dependencies.
- Applying drift-free integer coordinate rounding (tracking exact floating-point cursor positions to eliminate relative-command error accumulation, keeping arc radii at 1 decimal place) reduced the combined path data from **57.12 KB raw / 25.35 KB gzip (-9)** to **30.71 KB raw / 12.82 KB gzip (-9)** (**-12.53 KB gzip / -49.4%**), visually indistinguishable at 2×.

## Muscle Mapping (17 Castiron `MUSCLES` → Art Regions)
14 of our 17 `MUSCLES` (`packages/core/src/schema/common.ts`) map directly to upstream slugs (with upstream `obliques` combined into `abdominals`). The 3 muscles without an upstream slug (`lats`, `middle-back`, `abductors`) were verified by rendering every individual sub-path of `upper-back` (3 per side) and `gluteal` (2 per side) in isolation:
- `upper-back` has asymmetric index ordering between sides: `left[1]` and `right[2]` are the latissimus dorsi wings, `left[2]` and `right[1]` are teres major (grouped with its functional partner `lats`), and `left[0]` and `right[0]` are the infraspinatus and teres minor region (`middle-back`; the art has no separate rhomboid or mid-trapezius region).
- `gluteal` splits cleanly into `left[0]` + `right[0]` (upper-outer gluteus medius wedge → `abductors`) and `left[1]` + `right[1]` (main gluteus maximus cheek → `glutes`).

| Castiron `Muscle` | View(s) | Upstream slug & sub-paths | Notes |
|---|---|---|---|
| `abdominals` | Front | `abs` + `obliques` (24 paths combined as `front-abdominals`) | Obliques light with abdominals |
| `abductors` | Back | `gluteal` (`left[0]`, `right[0]`) | Split from `gluteal` (gluteus medius) |
| `adductors` | Front, Back | `adductors` (all) | Direct match |
| `biceps` | Front | `biceps` (all) | Direct match |
| `calves` | Front, Back | `calves` (all) | Direct match |
| `chest` | Front | `chest` (all) | Direct match |
| `forearms` | Front, Back | `forearm` (all) | Direct match |
| `glutes` | Back | `gluteal` (`left[1]`, `right[1]`) | Split from `gluteal` (gluteus maximus) |
| `hamstrings` | Back | `hamstring` (all) | Direct match |
| `lats` | Back | `upper-back` (`left[1]`, `left[2]`, `right[2]`, `right[1]`) | Latissimus dorsi + teres major (note asymmetric L/R indices) |
| `lower-back` | Back | `lower-back` (all) | Direct match |
| `middle-back` | Back | `upper-back` (`left[0]`, `right[0]`) | Infraspinatus & teres minor region only (no separate rhomboid/mid-trapezius path) |
| `neck` | Front, Back | `neck` (`common[0]`, `left`, `right`) | Direct match |
| `quadriceps` | Front | `quadriceps` (all) | Direct match |
| `shoulders` | Front, Back | `deltoids` (all) | Direct match |
| `traps` | Front, Back | `trapezius` (all) | Direct match |
| `triceps` | Front, Back | `triceps` (all) | Direct match |

**Regions with no catalog muscle (`muscle: null`):**
- Front: `head`, `hair`, `hands`, `knees`, `ankles`, `feet`, `tibialis`.
- Back: `head`, `hair`, `hands`, `ankles`, `feet`.
- Plus the front and back outer silhouette contours from `SvgMaleWrapper.js` (`outline`), cropped tightly to symmetric `656×1280` viewBoxes (`36 84 656 1280` front; `756 84 656 1280` back).

## Licence
- **Source:** `react-native-body-highlighter` v3.2.0 (`https://github.com/HichamELBSI/react-native-body-highlighter`, `https://www.npmjs.com/package/react-native-body-highlighter`)
- **Licence:** MIT (`Copyright (c) 2022 ELABBASSI Hicham`)
- **Recorded in:**
  - Verbatim MIT header in `apps/web/src/features/training/components/muscle-map/bodyArt.ts`
  - Summary row + detailed section #6 + verbatim MIT notice in `docs/DATA_LICENSES.md` (`redistributed: yes`)
- **Pending follow-up:** Add the matching attribution entry to `LicensesPage.tsx` after merging `origin/Kav1n/feat-fitness-nutrition-app` (per task brief).

## Styling & Contrast Verification
Uses existing tokens only (`apps/web/src/ui/tokens.css` untouched — zero conflict risk with UI-theme Phase B):
- **Roles mode:**
  - Unhighlighted body base: `--surface-interactive` (`#edf0f5` Light, `#e8edf4` Light HC, `#212733` Dark, `#1e2531` Dark HC)
  - Body outline: `--muscle-stroke` (`#4e5866` Light, `#28303a` Light HC, `#8c98a8` Dark, `#d7dfe9` Dark HC)
  - **Primary:** `--accent` (Castiron Lavender: `#6046b8` Light, `#442899` Light HC, `#b8a6f8` Dark, `#c8b8ff` Dark HC)
  - **Secondary (chosen):** `--chart-3` (Cool Teal: `#0c877c` Light, `#066960` Light HC, `#2fd4a5` Dark, `#40e0b2` Dark HC)
  - **Secondary (alternative shown in sheet row 4):** `--muscle-1` (Lighter Lavender: `#9a89d6` Light, `#6c5aa8` Dark) — rejected because it fails the 3:1 WCAG 1.4.11 non-text contrast floor against `--surface-interactive` in Light (`2.66:1`) and Dark (`2.61:1`), and has much weaker separation from `--accent` (ΔE76 `34.3` Light / `29.2` Dark vs. `91.1` / `90.7` for Cool Teal).
- **Heat mode:** 5-step `--muscle-0..4` ramp (`--muscle-0` for 0-heat muscles and `tibialis`; `obliques` lights with `abdominals`; `--surface-interactive` for regions with no catalog muscle `head`/`hair`/`hands`/`feet`/`knees`/`ankles`).
- **No hatching or SVG `<pattern>` elements anywhere.** Text list of Primary and Secondary muscles always renders below the map (and paired with the data table in `VolumeDetail` / `VolumePreviewPanel`).

| State | Primary vs Base | Secondary (`--chart-3`) vs Base | Outline vs Base | Primary vs Secondary (Normal / Protan / Deutan ΔE76) |
|---|---|---|---|---|
| **Light** | **6.00:1** (`#6046b8` / `#edf0f5`) | **3.85:1** (`#0c877c` / `#edf0f5`) | **6.31:1** | `91.1` / `61.1` / `53.3` |
| **Light HC** | **8.88:1** (`#442899` / `#e8edf4`) | **5.58:1** (`#066960` / `#e8edf4`) | **11.34:1** | `89.7` / `59.9` / `54.5` |
| **Dark** | **7.02:1** (`#b8a6f8` / `#212733`) | **7.90:1** (`#2fd4a5` / `#212733`) | **5.11:1** | `90.7` / `59.3` / `46.2` |
| **Dark HC** | **8.62:1** (`#c8b8ff` / `#1e2531`) | **9.18:1** (`#40e0b2` / `#1e2531`) | **11.45:1** | `83.9` / `51.1` / `39.6` |
| **Chromium Forced Colors (Light)** | **11.30:1** (`Highlight` / `Canvas`) | **14.02:1** (`GrayText` / `Canvas`) | **21.00:1** (`CanvasText` / `Canvas`) | ΔE76 `64.8` (indigo vs. maroon) |
| **Chromium Forced Colors (Dark)** | **8.73:1** (`Highlight` / `Canvas`) | **13.98:1** (`GrayText` / `Canvas`) | **21.00:1** (`CanvasText` / `Canvas`) | ΔE76 `101.6` (cyan vs. green) |

## Bundle Size (Before vs. After)
Measured via `npm run build && npm run check:bundle` (gzip level 9):

| Chunk / Budget | Before (raw / gzip) | After (raw / gzip) | Delta (gzip) |
|---|---|---|---|
| **Initial route TOTAL** (`check:bundle`, budget 200 KB) | `538.85 KB` / **`185.96 KB`** | `538.85 KB` / **`185.96 KB`** | **`+0.00 KB`** |
| `index-*.js` (initial entry JS) | `218.22 KB` / `68.74 KB` | `218.22 KB` / `68.74 KB` | `+0.00 KB` |
| `index-*.css` (initial entry CSS) | `70.00 KB` / `13.44 KB` | `70.00 KB` / `13.44 KB` | `+0.00 KB` |
| `hosts-*.js` (initial lazy hosts) | `1.77 KB` / `0.62 KB` | `1.77 KB` / `0.62 KB` | `+0.00 KB` |
| `MuscleMap-*.js` (old inline mannequin → new lazy wrapper) | `6.86 KB` / `2.37 KB` | `3.26 KB` / `1.33 KB` | **`-1.04 KB`** |
| `MuscleMapCanvas-*.js` (new lazy art chunk, on-demand only) | *(none)* | `35.88 KB` / **`15.24 KB`** | `+15.24 KB` (lazy) |
| `MuscleMapCanvas-*.css` (new lazy stylesheet, on-demand only) | *(none)* | `2.53 KB` / **`0.61 KB`** | `+0.61 KB` (lazy) |
| `ExerciseDetailView-*.js` | `13.41 KB` / `4.26 KB` | `13.41 KB` / `4.26 KB` | `+0.00 KB` |
| `WorkoutLoggerPage-*.js` | `94.38 KB` / `28.57 KB` | `94.38 KB` / `28.57 KB` | `+0.00 KB` |
| `VolumePreviewPanel-*.js` | `2.37 KB` / `1.08 KB` | `2.37 KB` / `1.07 KB` | `-0.01 KB` |

## Files Changed
- `apps/web/src/features/training/components/muscle-map/generate-body-art.mjs` — generator script reproducing `bodyArt.ts` from `react-native-body-highlighter@3.2.0` with drift-free precision optimization and sub-path splitting.
- `apps/web/src/features/training/components/muscle-map/bodyArt.ts` — generated typed body art + outer silhouettes with source URL, version, copyright, and verbatim MIT notice.
- `apps/web/src/features/training/components/muscle-map/MuscleMap.css` — token-driven styling, hover/focus ring rules, and `@media (forced-colors: active)` system-colour overrides.
- `apps/web/src/features/training/components/muscle-map/MuscleMapCanvas.tsx` — lazy SVG canvas rendering front + back side by side, stable DOM ordering for focus/click continuity, unobstructed `--focus-ring` selection overlay, keyboard (`Enter`/`Space`) and pointer interactivity, and `aria-hidden` ancestor detection.
- `apps/web/src/features/training/components/MuscleMap.tsx` — unchanged public `MuscleMapProps` API, lazy-loading `MuscleMapCanvas` with a fixed-aspect-ratio (`656 / 1280`) loading placeholder and accessible text legend.
- `apps/web/src/features/training/components/MuscleMap.test.tsx` — unit tests covering all 17 `MUSCLES` mapping, sub-path split disjointness, base region presence, zero patterns/hatching, keyboard & pointer selection, `selectedMuscle` focus ring, and `aria-hidden` ancestor safety.
- `apps/web/src/features/training/training-ui.test.tsx` — updated MuscleMap test for async lazy canvas, zero patterns, and keyboard/pointer selection.
- `apps/web/src/features/training/training-logger.test.tsx` — added assertions verifying `LazyMuscleMap` renders primary/secondary roles with zero `<pattern>` elements.
- `docs/DATA_LICENSES.md` — added `react-native-body-highlighter` 3.2.0 (MIT) summary row, detailed provenance, attribution string, and verbatim MIT notice.
- `docs/design/components.md` — updated §4.8 `MuscleMapSVG` to match the new vendored lazy model, Cool Teal secondary, zero hatching, and forced-colors system colours.
- `docs/notes/UI-muscles.md` — this hand-off note.

## Commands & Checks Run
- `npx prettier --check <changed files>` — PASS
- `npm run lint:changed` — PASS (0 errors, 0 warnings)
- `npm run typecheck` — PASS (`@castiron/server`, `@castiron/web`, `@castiron/core`, `@castiron/data`, root, `e2e`)
- `npx vitest run apps/web/src/features/training/components/MuscleMap.test.tsx apps/web/src/features/training/training-ui.test.tsx apps/web/src/features/training/training-logger.test.tsx apps/web/src/features/progress/volume/VolumeDetail.test.tsx` — PASS (**4 files, 34/34 tests**)
- `npm run build && npm run check:bundle` — PASS (`185.96 KB gzip`, `14.04 KB` headroom, `+0.00 KB` delta)
- Targeted Playwright E2E against production build (`E2E_PORT=4965`, `--workers=1`):
  - `e2e/progress-volume.spec.ts --project=desktop-chromium` — PASS (**5/5**, 46.7s)
  - `e2e/training-library-gyms.spec.ts --project=desktop-chromium` — PASS (**5/5**, 44.0s)
  - `e2e/training-routines.spec.ts --project=desktop-chromium` — PASS (**2/2**, 23.9s)
  - `e2e/training-programs.spec.ts --project=desktop-chromium` — PASS (**6/6**, 36.0s)
  - `e2e/training-logger.spec.ts --project=desktop-chromium` — PASS (**5/5**, 21.6s)
  - `e2e/progress-exercise.spec.ts --project=desktop-chromium` — PASS (**5/5**, 24.2s)
  - `nice -n 10 npx playwright test e2e/progress-exercise.spec.ts --project=iphone-webkit --workers=1` — PASS (**5/5**, 1.2m)
  - `e2e/theme.spec.ts --project=desktop-chromium` — PASS (**19/19**)

## Review Sheet & Screenshots (`.shots/UI-muscles/`, gitignored)
All 19 PNGs captured against the production build and verified to have **19/19 unique MD5 hashes**:
- 12 exercise detail shots (`45-Degree Leg Press`, `Barbell Bench Press`, `Pull-Up` × `390x844` & `1440x900` × `light` & `dark`):
  - `leg-press-390x844-light.png`, `leg-press-1440x900-light.png`, `leg-press-390x844-dark.png`, `leg-press-1440x900-dark.png`
  - `bench-press-390x844-light.png`, `bench-press-1440x900-light.png`, `bench-press-390x844-dark.png`, `bench-press-1440x900-dark.png`
  - `pull-up-390x844-light.png`, `pull-up-1440x900-light.png`, `pull-up-390x844-dark.png`, `pull-up-1440x900-dark.png`
- Combined sheets (3 exercises + row 4 Pull-Up lighter-lavender alternative across Light 390, Light 1440, Dark 390, Dark 1440):
  - `.shots/UI-muscles/sheet-1x.png`
  - `.shots/UI-muscles/sheet-2x.png`
- Before/after light comparison across the 3 exercises:
  - `.shots/UI-muscles/before-after.png`
- Progress Volume heat mode (`--muscle-0..4`):
  - `.shots/UI-muscles/volume-heat-light-1440x900.png`
  - `.shots/UI-muscles/volume-heat-dark-1440x900.png`
- Chromium forced colours (Pull-Up, system colours):
  - `.shots/UI-muscles/forced-light-pullup-1440x900.png`
  - `.shots/UI-muscles/forced-dark-pullup-1440x900.png`

## Time, Open Issues & Follow-Ups
- **Agent hours spent:** ~0.75 hours (`2026-12-08 05:47Z` – `06:30Z`).
- **Open issues:** None.
- **Follow-ups:**
  1. Wait for Kavin's review of `.shots/UI-muscles/` and Claude Opus code review.
  2. Once `UI-theme` merges into `origin/Kav1n/feat-fitness-nutrition-app`, merge the integration branch into `Kav1n/ui-muscles`, add the `react-native-body-highlighter` 3.2.0 MIT row to `LicensesPage.tsx`, and re-run targeted checks + bundle measurement.
  3. Post-MVP optional enhancement: female body model (`bodyFemaleFront.js` / `bodyFemaleBack.js` from the same MIT 3.2.0 package) gated on profile preference as an additional lazy chunk.

---

## Fix round 1

Addressed all 3 major, 4 minor, and 1 actionable nit from `docs/notes/UI-muscles-review.md` (`6e4bdeb`), merged the integration branch (`db8d182`), and added the in-app `LicensesPage` attribution entry.

### 0. Integration merge (`05a1e4c`)
- Merged local `Kav1n/feat-fitness-nutrition-app` (`db8d182`, containing UI-theme Phase B, R1/R2, P2a, and B8) into `Kav1n/ui-muscles` as commit `05a1e4c`.
- Resolved `docs/DATA_LICENSES.md` keeping both summary rows (Figtree first) and numbering Figtree §6 and `react-native-body-highlighter` §7. Verified `git diff origin/Kav1n/ui-muscles-review -- docs/DATA_LICENSES.md docs/design/components.md` printed empty output immediately after the merge commit.
- Ran `npm ci` (as `package-lock.json` updated in the merge) and `npm run data:ensure`.
- Merged baseline before fix round 1: initial route `542.15 KB raw / 188.10 KB gzip` (`index-*.css` `71.91 KB raw / 13.80 KB gzip`, `index-*.js` `217.98 KB raw / 68.68 KB gzip`, `hosts-*.js` `1.77 KB raw / 0.61 KB gzip`).

### 1. Issue 1 (major) — Two-tone selected/hover/focus ring halo
- **Fix:** `MuscleMapCanvas.tsx` renders a two-stroke selection overlay above the body outline whenever a muscle is selected, hovered, or keyboard-focused: an under-stroke halo (`data-muscle-focus-halo="true"`, `4.75px`, `var(--surface-raised)`) topped by a crisp ring (`data-muscle-focus-ring="true"`, `2.5px`, `var(--text-primary)`). `MuscleMap.css` uses the same `--muscle-map-ring` (`var(--text-primary)`) for `:hover` and `:focus-visible`. Under `@media (forced-colors: active)`, the overlay uses a `5px Canvas` halo + `2.5px CanvasText` ring (`21.00:1`), so it remains unmistakably visible even on `Highlight`-filled tier 4 and primary muscles.
- **Unit test:** `MuscleMap.test.tsx` asserts both `[data-muscle-focus-halo="true"]` (`4.75px`, `var(--muscle-map-halo)`) and `[data-muscle-focus-ring="true"]` (`2.5px`, `var(--muscle-map-ring)`) render for selected muscles and on keyboard focus.
- **Contrast table (ring against halo, halo against fill, ring against fill):**

| Scheme | Ring vs Halo (`--text-primary` / `--surface-raised`) | Heat 0 (`--muscle-0`) halo / ring | Heat 1 (`--muscle-1`) halo / ring | Heat 2 (`--muscle-2`) halo / ring | Heat 3 (`--muscle-3`) halo / ring | Heat 4 (`--muscle-4`) halo / ring | Roles Idle (`--surface-interactive`) halo / ring | Roles Primary (`--accent`) halo / ring | Roles Secondary (`--chart-3`) halo / ring | Min effective `max(halo, ring)` |
|---|---|---|---|---|---|---|---|---|---|---|
| **Light** | **17.79:1** | 1.65 / 10.80 | 3.03 / 5.87 | 6.05 / 2.94 | 10.41 / 1.71 | 15.84 / 1.12 | 1.14 / 15.58 | 6.85 / 2.60 | 4.40 / 4.04 | **5.87:1** |
| **Light HC** | **21.00:1** | 1.90 / 11.08 | 3.86 / 5.43 | 7.43 / 2.83 | 11.48 / 1.83 | 18.39 / 1.14 | 1.18 / 17.85 | 10.45 / 2.01 | 6.57 / 3.20 | **5.43:1** |
| **Dark** | **15.65:1** | 1.73 / 9.02 | 3.01 / 5.19 | 5.50 / 2.85 | 9.31 / 1.68 | 14.13 / 1.11 | 1.15 / 13.57 | 8.10 / 1.93 | 9.11 / 1.72 | **5.19:1** |
| **Dark HC** | **18.29:1** | 1.65 / 11.06 | 2.86 / 6.41 | 5.36 / 3.41 | 9.69 / 1.89 | 15.32 / 1.19 | 1.19 / 15.39 | 10.24 / 1.79 | 10.91 / 1.68 | **6.41:1** |
| **Forced Light & Dark** | **21.00:1** (`CanvasText` / `Canvas`) | 1.00 / 21.00 | 1.00 / 21.00 | 14.02 (L) / 13.98 (D) | 13.99 (L) / 19.56 (D) | 11.30 (L) / 8.73 (D) | 1.00 / 21.00 | 11.30 (L) / 8.73 (D) | 1.00 / 21.00 | **8.73:1** |

- **Evidence:** `.shots/UI-muscles/volume-selected-{light,dark}-1440x900.png` (Quadriceps tier 3 selected) and `.shots/UI-muscles/forced-{light,dark}-volume-1440x900.png` (Chest tier 4 `Highlight` selected).

### 2. Issue 2 (major) — Desktop figure sizing & CLS = 0
- **Fix:** Added shared container-query layout geometry in `apps/web/src/features/training/components/muscle-map/layout.ts` (`containerType: 'inline-size'` on `[data-muscle-map-stage]`, `gap: min(1.5rem, 6cqi)`, explicit figure `width: min(calc(21rem * 656 / 1280), calc((100cqi - min(1.5rem, 6cqi) - 4px) / 2))` and `height: min(21rem, calc((100cqi - min(1.5rem, 6cqi) - 4px) / 2 * 1280 / 656))`, `min-width: 0`, `max-width: 100%`). Both `MuscleMapFiguresPlaceholder` and `MuscleMapCanvas` share these exact React CSSOM styles (CSP-safe under `style-src 'self'`, 0 bytes added to initial-route CSS).
- **Measured figure sizes at 100% text (Exercise Detail Pull-Up, Chromium):**

| Viewport | Map stage width | Front SVG | Back SVG | Page `scrollWidth / clientWidth` |
|---|---|---|---|---|
| `320×568` | `254 px` | `117 × 229 px` | `117 × 229 px` | `320 / 320` (0 px overflow) |
| `390×844` | `324 px` | `150 × 293 px` | `150 × 293 px` | `390 / 390` (0 px overflow) |
| `1440×900` | `678 px` | **`172 × 336 px`** (≥ 300 px) | **`172 × 336 px`** (≥ 300 px) | `1440 / 1440` (0 px overflow) |
| `1920×1080` | `678 px` | **`172 × 336 px`** (≥ 300 px) | **`172 × 336 px`** (≥ 300 px) | `1920 / 1920` (0 px overflow) |

- **CLS:** Measured in `e2e/muscle-map.spec.ts` with `MuscleMapCanvas-*.js` delayed 350 ms on `1440×900`: **CLS = `0`** (0 layout shifts).

### 3. Issue 3 (major, WCAG 1.4.4) — 200% text reflow
- **Fix:** The container-query width cap (`calc((100cqi - min(1.5rem, 6cqi) - 4px) / 2)`) plus `min-width: 0` and `max-width: 100%` shrinks both figures proportionally at 200% root font size instead of overflowing.
- **Measured 200% text numbers (before vs. after, Chromium):**

| Page & viewport @ 200% text | Round 0 (before fix) | Fix round 1 (after) | Front / Back SVG bounds |
|---|---|---|---|
| Exercise detail `320×568` | +86 px overflow (`front.left = -86`) | **0 px overflow** (`scrollWidth 320 / clientWidth 320`) | Front `87×170` (`x = 67..154`), Back `87×170` (`x = 166..253`) |
| Exercise detail `390×844` | +51 px overflow (`front.left = -51`) | **0 px overflow** (`scrollWidth 390 / clientWidth 390`) | Front `120×235` (`x = 67..187`), Back `120×235` (`x = 203..323`) |
| Finish summary sheet `320×568` | +123 px overflow (`sw 361 / cw 238`, `front.left = -90`) | **0 px map overflow** (`mapRect` `230 px` inside `238 px` body; `swWith = 270`, `swWithoutMap = 270`) | Front `106×207` (`x = 43..149`), Back `106×207` (`x = 163..269`) |
| Finish summary sheet `390×844` | +88 px overflow (`sw 396 / cw 308`, `front.left = -55`) | **0 px map overflow** (`swWith = 317`, `swWithoutMap = 317`) | Front `139×271` (`x = 43..182`), Back `139×271` (`x = 200..339`) |

- **Pre-existing non-map overflow reported (not modified):** Inside `FinishSummarySheet` at 200% text, the sheet scroll body has `scrollWidth = 270` vs. `clientWidth = 238` at `320×568` (+32 px) and `317` vs. `308` at `390×844` (+9 px) identically when `MuscleMap` has `display: none`.
- **New E2E spec:** `e2e/muscle-map.spec.ts` asserts 200% reflow at `320×568` on Exercise Detail (`scrollWidth <= clientWidth`, both SVGs `left >= 0`, captions visible) and Finish Summary Sheet (`scrollWidthWithMap <= scrollWidthWithoutMap`, `mapRect` inside sheet body, both SVGs `left >= 0`), plus `1440×900` desktop figure height ≥ 300 px and CLS = 0 + axe. Passed 3/3 on both `desktop-chromium` and `iphone-webkit`.

### 4 & 5. Issues 4 & 5 (minor) — Middle-back / teres major split & obliques → abdominals
- **Issue 4:** Moved teres major (`upper-back` `left[2]`, `right[1]`) from `middle-back` to its functional partner `lats` (`back-lats`: 4 paths = `left[1], left[2], right[2], right[1]`). `middle-back` (`back-middle-back`: 2 paths = `left[0], right[0]`) is strictly the infraspinatus and teres minor region; updated `docs/design/components.md` §4.8 and this note to state that the art has no separate rhomboid or mid-trapezius region, and reworded "non-muscle landmarks" to "regions with no catalog muscle".
- **Issue 5:** Combined upstream `obliques` into `abdominals` (`front-abdominals`, `slug: 'abs+obliques'`, 24 paths = 8 `abs` + 16 `obliques`) so oblique exercises (e.g. Side Bridge) highlight both rectus abdominis and obliques without duplicating keyboard tab stops. Kept `tibialis` as unhighlighted base (`muscle: null`).
- **Visual evidence:** `.shots/UI-muscles/face-pull-{1440x900-light,390x844-dark}.png` and `.shots/UI-muscles/side-bridge-{1440x900-light,390x844-dark}.png`.
- **Follow-up (option c, for `KNOWN_ISSUES`):** Precompute a mid/lower-trapezius geometric clip split in `generate-body-art.mjs` (never a runtime `clipPath` `url(#…)`) to give `middle-back` a central inter-scapular region.

### 6. Issue 6 (minor) — Forced colours (roles, heat, and `VolumeDetail` legend)
- **Roles:** Idle = hollow `Canvas` + thin `0.75px CanvasText`; Primary = solid `Highlight` fill + `1.5px CanvasText`; Secondary = hollow `Canvas` fill + bold `2.5px Highlight` stroke (shape + colour distinction, zero hatching/patterns). Role legend swatches mirror both fills and border weights (`1.5px CanvasText` vs. `2.5px Highlight` hollow).
- **Heat (dropped `ButtonFace`, system colours + progressive stroke weights):**
  - Tier 0 (`None`): `Canvas` fill + `0.75px CanvasText`
  - Tier 1 (`Under 6 sets`): `Canvas` fill + `2.25px Highlight` (hollow accent-outlined)
  - Tier 2 (`6 to 10 sets`): `GrayText` fill + `1px CanvasText`
  - Tier 3 (`10 to 20 sets`): `LinkText` fill + `1.5px CanvasText`
  - Tier 4 (`More than 20 sets`): `Highlight` fill + `2.5px CanvasText`
- **`VolumeDetail` legend (`VolumeDetail.tsx` + `VolumeDetail.test.tsx`):** Added `data-muscle-heat-swatch={String(tier)}` on the 5 legend swatch `<span>` elements and styled `[data-testid='volume-legend'] [data-muscle-heat-swatch='0'..'4']` in `MuscleMap.css` inside `@media (forced-colors: active)` with `forced-color-adjust: none` and the exact matching 5 system-colour + border-weight styles (0 bytes added to initial-route `index-*.css`).
- **Evidence:** `.shots/UI-muscles/forced-{light,dark}-pullup-1440x900.png` and `.shots/UI-muscles/forced-{light,dark}-volume-1440x900.png`.

### 7. Issue 7 (minor) — Anatomy split & fill test guards + break proofs
- Updated `MuscleMap.test.tsx` to pin `front-abdominals` (24 paths, `abs` + `obliques` prefixes), `front-tibialis` (`muscle: null`), `back-middle-back` (2 prefixes), `back-lats` (4 prefixes), `back-abductors` (2 prefixes), and `back-glutes` (2 prefixes), and to assert rendered `fill` values (`var(--muscle-map-primary)`, `var(--muscle-map-secondary)`, `var(--muscle-map-base)`) and mutual inequality.
- **Break-and-revert proofs (`npx vitest run apps/web/src/features/training/components/MuscleMap.test.tsx`):**
  - **B2** (swapped `back-middle-back` path 0 with `back-lats` path 0 in `bodyArt.ts`): **FAILED** (`expected [ 'M1017 583q-9-9', 'M1141 398a2.2 ' ] to deeply equal [ 'M987 381c-8-5-', 'M1141 398a2.2 ' ]`). Reverted cleanly.
  - **B4** (changed secondary fill to `var(--muscle-map-primary)` in `MuscleMapCanvas.tsx`): **FAILED** (`expected 'var(--muscle-map-primary)' to be 'var(--muscle-map-secondary)'`). Reverted cleanly.

### 8. Issue 8 (nit) — Prettier formatting inside `generate-body-art.mjs`
- Updated `generate-body-art.mjs` to import `prettier` and format `bodyArt.ts` with the repository Prettier config before writing.
- Regenerated `bodyArt.ts` from `/tmp/ui-muscles-fix1/rnbh/package` twice consecutively: both runs produced byte-identical `40,228`-byte output with SHA-256 `7a46711d1027d6e9badbb39255b7db20af4320d013e4df035dbc48c3bfa23d83`, passing `npx prettier --check` directly.

### 9. Issue 9 (nit) — Logger inspector
- Kept unchanged as directed.

### 10. `LicensesPage` row (`DATA_ATTRIBUTIONS`)
- Added `'react-native-body-highlighter'` to `DATA_ATTRIBUTION_IDS`, exported verbatim `BODY_HIGHLIGHTER_MIT_NOTICE` (copied from upstream `LICENSE`, never parsed from `bodyArt.ts` at runtime), and added the entry to `DATA_ATTRIBUTIONS` in `packages/core/src/schema/catalog.ts` with the updated `Modified:` sentence covering precision reduction, obliques → abdominals, teres major → lats, and `upper-back` / `gluteal` splits.
- Added matching assertions in `packages/core/src/schema/catalog.test.ts` and mirrored the exact strings in `docs/DATA_LICENSES.md` under "Exact In-App Attribution Strings (`DATA_ATTRIBUTIONS`)".
- Verified `"ELABBASSI"` does not appear in any of the 70 initial-route HTML script/preload files (`apps/web/dist/index.html` + initial JS chunks).

### Bundle sizes (merged tree before vs. after fix round 1)
| Chunk / Budget | Merged base (`05a1e4c`) | Fix round 1 | Delta (gzip) |
|---|---|---|---|
| **Initial route TOTAL** (`check:bundle`, budget 200 KB) | `542.15 KB` raw / `188.10 KB` gzip | `542.15 KB` raw / `188.11 KB` gzip (`index.css` `-0.02 KB`, hash-name noise `+0.01 KB`) | **+0.00 KB** raw / ~+0.00 KB |
| `index-*.js` | `217.98 KB` / `68.68 KB` | `217.98 KB` / `68.68 KB` | `+0.00 KB` |
| `index-*.css` | `71.91 KB` / `13.80 KB` | `71.79 KB` / `13.78 KB` | **`-0.02 KB`** |
| `hosts-*.js` | `1.77 KB` / `0.61 KB` | `1.77 KB` / `0.61 KB` | `+0.00 KB` |
| `MuscleMap-*.js` (wrapper; old mannequin was `2.37 KB` gzip) | `3.26 KB` / `1.33 KB` | `3.26 KB` / `1.33 KB` | `+0.00 KB` |
| `MuscleMapCanvas-*.js` (lazy art + two-tone halo) | `35.88 KB` / `15.24 KB` | `36.56 KB` / `15.49 KB` | `+0.25 KB` (lazy) |
| `MuscleMapCanvas-*.css` (lazy styles + forced colours + legend swatches) | `2.53 KB` / `0.61 KB` | `3.36 KB` / `0.66 KB` | `+0.05 KB` (lazy) |
| `LicensesPage-*.js` (lazy) | — | `5.55 KB` / `1.84 KB` | lazy only |

### Fix round 1 checks & E2E results
- `npx prettier --check` on all touched files — PASS
- `npm run lint:changed` — PASS (0 errors, 0 warnings)
- `npm run typecheck` — PASS (all workspaces + root + `e2e`)
- `npx vitest run` (`MuscleMap.test`, `training-ui`, `training-logger`, `tokens.contrast`, `features/progress/volume/`, `packages/core/src/schema/catalog.test.ts`) — PASS (**10 files, 93/93 tests**)
- `node docs/design/tools/contrast.mjs` — PASS (**468 checks, exit 0**)
- `npm run build && npm run check:bundle` — PASS (`188.11 KB` gzip, `11.89 KB` headroom)
- Playwright E2E (`E2E_PORT=4965`, `--workers=1`, production build):
  - `e2e/muscle-map.spec.ts` (`desktop-chromium`): **3/3 PASS** (9.4s)
  - `e2e/muscle-map.spec.ts` (`iphone-webkit`, `nice -n 10`): **3/3 PASS** (33.9s)
  - `e2e/db-csp.spec.ts` (`desktop-chromium`): **1/1 PASS** (5.2s)
  - `e2e/progress-volume.spec.ts` (`desktop-chromium`): **5/5 PASS** (39.5s)
  - `e2e/training-library-gyms.spec.ts` (`desktop-chromium`): **5/5 PASS** (35.8s, including p95 < 50 ms)
  - `e2e/training-routines.spec.ts` (`desktop-chromium`): **2/2 PASS** (29.8s)
  - `e2e/training-programs.spec.ts` (`desktop-chromium`): **6/6 PASS** (57.5s)
  - `e2e/training-logger.spec.ts` (`desktop-chromium`): **5/5 PASS** (53.0s)
  - `e2e/progress-exercise.spec.ts` (`desktop-chromium`): **5/5 PASS** (39.4s)
  - `e2e/theme.spec.ts` (`desktop-chromium`): **20/20 PASS** (4.3m)
  - `e2e/progress-volume.spec.ts` (`iphone-webkit`, `nice -n 10`): **5/5 PASS** (1.9m)

### Fix round 1 review sheet (`.shots/UI-muscles/`, 29 PNGs, 29/29 unique MD5s, stale round-0 files removed)
- 12 reshot exercise detail PNGs (`leg-press`, `bench-press`, `pull-up` × `390x844` & `1440x900` × `light` & `dark`)
- Reshot `sheet-1x.png` and `sheet-2x.png` (3 exercises + Pull-Up lighter-lavender alternative row)
- Reshot `before-after.png` *(note: composed comparison HTML page rendering `c8c6831` old mannequin SVGs alongside reshot Fix Round 1 light maps — not an app screen)*
- Reshot `volume-heat-{light,dark}-1440x900.png` and `forced-{light,dark}-pullup-1440x900.png`
- New `volume-selected-{light,dark}-1440x900.png` (Quadriceps tier 3 selected with two-tone halo + ring)
- New `forced-{light,dark}-volume-1440x900.png` (all 5 heat tiers + matching forced-colour legend swatches + Chest tier 4 selected with `Canvas`/`CanvasText` halo)
- New `text200-exercise-320x568.png` and `text200-finish-320x568.png` (200% root font size reflow)
- New `face-pull-1440x900-light.png`, `face-pull-390x844-dark.png`, `side-bridge-1440x900-light.png`, `side-bridge-390x844-dark.png`

### Fix round 1 time
- ~0.85 agent hours (`2026-12-08 07:22Z` – `08:12Z`).

---

## Re-review 1 nits

Addressed the three minor cleanup nits noted in re-review 1 (`66b82f7`):
1. **`docs/notes/UI-muscles.md`:** Aligned the round-0 Muscle Mapping section, mapping table, and Heat mode line with Fix round 1 (`middle-back` = `upper-back` `left[0]`/`right[0]` infraspinatus & teres minor only; teres major grouped with `lats`; `obliques` combined into `abdominals`; base regions called "regions with no catalog muscle").
2. **`e2e/muscle-map.spec.ts` (web-first waits):** Replaced all three `waitForTimeout` sleeps with `expect.poll` helpers (`waitFor200PercentMapSettle` verifying both SVGs reach the container-query target width at 200% root font size, and `expect.poll` waiting for both 1440×900 SVGs to reach `height >= 300` followed by two `requestAnimationFrame` ticks for observer delivery). Zero `waitForTimeout` calls remain.
   - **Break-and-revert proof:** Forced the first SVG's width to `50px !important` in test 1; `waitFor200PercentMapSettle` failed (`Expected: true, Received: false`, timeout waiting on predicate). Reverted cleanly.
3. **`e2e/muscle-map.spec.ts` (explicit WebKit CLS guard):** Gated the `layout-shift` assertion on `browserName === 'chromium'` (`expect(clsSupported).toBe(true); expect(cls).toBe(0);`) with a one-line comment noting WebKit does not report `layout-shift` entries.

### Re-review 1 nit checks
- `npx prettier --check e2e/muscle-map.spec.ts docs/notes/UI-muscles.md` — PASS
- `npm run lint:changed` — PASS (0 errors, 0 warnings)
- `npm run typecheck` — PASS (all workspaces + root + `e2e`)
- `npm run build` — PASS
- `e2e/muscle-map.spec.ts --project=desktop-chromium --workers=1` — **3/3 PASS** (10.6s)
- `nice -n 10 npx playwright test e2e/muscle-map.spec.ts --project=iphone-webkit --workers=1` — **3/3 PASS** (28.6s)
