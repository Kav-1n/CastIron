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
14 of our 17 `MUSCLES` (`packages/core/src/schema/common.ts`) map directly to upstream slugs. The 3 muscles without an upstream slug (`lats`, `middle-back`, `abductors`) were verified by rendering every individual sub-path of `upper-back` (3 per side) and `gluteal` (2 per side) in isolation:
- `upper-back` has asymmetric index ordering between sides (`left[1]` and `right[2]` are the latissimus dorsi wings; `left[0]`, `left[2]`, `right[0]`, `right[1]` are the scapular/infraspinatus/teres mid-back regions). Splitting them gives `lats` and `middle-back` completely distinct, anatomically accurate regions (verified on Pull-Up: primary `lats` vs. secondary `middle-back` + `biceps`).
- `gluteal` splits cleanly into `left[0]` + `right[0]` (upper-outer gluteus medius wedge → `abductors`) and `left[1]` + `right[1]` (main gluteus maximus cheek → `glutes`).

| Castiron `Muscle` | View(s) | Upstream slug & sub-paths | Notes |
|---|---|---|---|
| `abdominals` | Front | `abs` (`left[0..3]`, `right[0..3]`) | Direct match |
| `abductors` | Back | `gluteal` (`left[0]`, `right[0]`) | Split from `gluteal` (gluteus medius) |
| `adductors` | Front, Back | `adductors` (all) | Direct match |
| `biceps` | Front | `biceps` (all) | Direct match |
| `calves` | Front, Back | `calves` (all) | Direct match |
| `chest` | Front | `chest` (all) | Direct match |
| `forearms` | Front, Back | `forearm` (all) | Direct match |
| `glutes` | Back | `gluteal` (`left[1]`, `right[1]`) | Split from `gluteal` (gluteus maximus) |
| `hamstrings` | Back | `hamstring` (all) | Direct match |
| `lats` | Back | `upper-back` (`left[1]`, `right[2]`) | Split from `upper-back` (latissimus dorsi; note asymmetric L/R indices) |
| `lower-back` | Back | `lower-back` (all) | Direct match |
| `middle-back` | Back | `upper-back` (`left[0]`, `left[2]`, `right[0]`, `right[1]`) | Split from `upper-back` (infraspinatus / teres / scapular region) |
| `neck` | Front, Back | `neck` (`common[0]`, `left`, `right`) | Direct match |
| `quadriceps` | Front | `quadriceps` (all) | Direct match |
| `shoulders` | Front, Back | `deltoids` (all) | Direct match |
| `traps` | Front, Back | `trapezius` (all) | Direct match |
| `triceps` | Front, Back | `triceps` (all) | Direct match |

**Unhighlighted anatomical base regions (`muscle: null`):**
- Front: `head`, `hair`, `hands`, `knees`, `ankles`, `feet`, `obliques`, `tibialis`.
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
- **Heat mode:** 5-step `--muscle-0..4` ramp (`--muscle-0` for 0-heat muscles, `obliques`, and `tibialis`; `--surface-interactive` for non-muscle landmarks `head`/`hair`/`hands`/`feet`/`knees`/`ankles`).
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
- `apps/web/src/features/training/components/MuscleMap.test.tsx` — unit tests covering all 17 `MUSCLES` mapping, sub-path split disjointness, base landmark presence, zero patterns/hatching, keyboard & pointer selection, `selectedMuscle` focus ring, and `aria-hidden` ancestor safety.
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
