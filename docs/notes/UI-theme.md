# UI-theme — Phase A Hand-off Note

## Outcome
**Phase A complete** on branch `Kav1n/ui-theme` (branched from `Kav1n/feat-fitness-nutrition-app` at `6521625`).
Castiron now ships:
1. **Graphite Grid (Lavender) Light & Dark tokens** (`apps/web/src/ui/tokens.css`, synced verbatim with `docs/design/tokens.css`) covering all four contrast states (**Light**, **Light HC**, **Dark**, **Dark HC**) plus `@media (forced-colors: active)`. With no stored choice (or without JS), CSS alone follows OS `prefers-color-scheme`.
2. **Pre-paint theme mechanism & typed theme module:** device-local key `castiron.theme` (`'system' | 'light' | 'dark'`, default `'system'`, registered in `DEVICE_KEYS` so Sign out and remove data clears it; never synced), render-blocking same-origin classic boot script `apps/web/public/theme-init.js` loaded before styles (zero inline script, zero CSP changes), and `apps/web/src/app/theme.ts` managing reads/writes, live `prefers-color-scheme` updates, cross-tab storage sync, `<meta name="color-scheme">`, and dual `<meta name="theme-color">` tags.
3. **iOS status bar & Web App Manifest** tuned for both Light and Dark themes (decisions and citations below).
4. **Live chart redraws:** `apps/web/src/ui/ChartContainer.tsx` observes `html[data-theme]` / `html[data-contrast]` mutations and `matchMedia` (`prefers-color-scheme`, `prefers-contrast`) changes, redrawing uPlot with fresh CSS tokens and cleaning up observers/listeners on unmount.
5. **Self-hosted Figtree Variable (`@fontsource-variable/figtree@5.3.1`, SIL OFL-1.1):** upright `latin` and `latin-ext` `wght` WOFF2 subsets only, `font-display: swap`, `unicode-range`, metric-matched `'Figtree Fallback'` `@font-face`, precached by the service worker for offline use, zero third-party requests, keeping iOS Dynamic Type (`-apple-system-body` size + `var(--font-sans)` family) and `tabular-nums`.
6. **Dual-theme accessibility & verification:** `docs/design/tools/contrast.mjs` and `apps/web/src/ui/tokens.contrast.test.ts` extended to all four states + Machado 2009 CVD checks (468 checks); new `e2e/theme.spec.ts` covering first-paint, reload, offline Figtree, chart redraw, and full Light + Dark + HC axe gates at `390×844` and `1440×900`.

**Phase B (pending B8 merge):** Appearance radio group in B8's General settings section + Figtree licence entry in `features/settings/about/oss-notices.json` and `docs/DATA_LICENSES.md`.

---

## Files Changed
- `apps/web/package.json`, `package-lock.json` — added `@fontsource-variable/figtree@5.3.1` (`SIL OFL-1.1`)
- `docs/design/tokens.css`, `apps/web/src/ui/tokens.css` — 4-state Graphite Grid Lavender tokens, `color-scheme: light dark`, Figtree Variable stack, verbatim sync
- `docs/design/tools/contrast.mjs` — extended to parse and verify Light, Light HC, Dark, Dark HC, all mirror block parity & cascade ordering, and 4-state Machado 2009 CVD checks (468 checks)
- `apps/web/src/ui/tokens.contrast.test.ts` — Vitest mirror of the 4-state contrast, parity, cascade ordering, and CVD assertions
- `docs/design/tokens.md`, `docs/design/components.md` — updated visual identity, 4-state contrast & CVD tables, Figtree typography notes, `ChartContainer` live redraw notes, and `castiron.theme` row in §5.2
- `apps/web/src/lib/storage.ts`, `apps/web/src/lib/storage.test.ts` — added `'castiron.theme'` to `DEVICE_KEYS`
- `apps/web/public/theme-init.js` (new) — render-blocking classic pre-paint theme script (no inline script, no globals, swallows throwing `localStorage`)
- `apps/web/src/app/theme.ts` (new), `apps/web/src/app/theme.test.ts` (new) — typed theme module + unit tests covering `theme.ts` and executing `public/theme-init.js` directly
- `apps/web/index.html` — `<meta name="color-scheme" content="light dark">`, dual `media`-qualified `<meta name="theme-color">` tags (`#f3f5f8` / `#0e1116`), `<meta name="apple-mobile-web-app-status-bar-style" content="default">`, and `<script src="/theme-init.js"></script>` before styles
- `apps/web/vite.config.ts` — manifest `background_color` & `theme_color` updated to `#0e1116`; plus (per coordinator approval) explicit `theme-init.js` static entry in `chunkModules()` reading the real file byte length from `apps/web/public/theme-init.js` (no wildcard/skip) so `scripts/check-bundle.ts` remains unchanged
- `apps/web/src/app/styles.css` — added metric-matched `'Figtree Fallback'` `@font-face` (`size-adjust: 100.3%`, `ascent-override: 94.7%`, `descent-override: 24.9%`, `line-gap-override: 0%`)
- `apps/web/src/main.tsx` — imported `@fontsource-variable/figtree` and called `initTheme()`
- `apps/web/src/ui/ChartContainer.tsx`, `apps/web/src/ui/ChartContainer.test.tsx` (new) — live redraw on `data-theme`, `data-contrast`, `prefers-color-scheme`, and `prefers-contrast` changes with full unmount cleanup; updated dark fallback hexes to Graphite Lavender tokens
- `e2e/theme.spec.ts` (new) — precache check, 4 first-paint scenarios + reload persistence, live `prefers-color-scheme` tracking, Figtree same-origin + CLS + offline SW reload, live chart redraw, and full Light + Dark + Light HC + Dark HC axe passes
- `e2e/smoke.spec.ts` (per coordinator approval) — updated legacy dark-only test (`lines 119–154`) to verify System default follows OS Light (`rgb(243, 245, 248)`) and OS Dark (`rgb(14, 17, 22)`) with `color-scheme: light dark` and `castiron.theme === null`, plus axe in both light and dark
- `e2e/shell.spec.ts` (per coordinator approval, strictly inside `lines 418–431`) — updated `prefers-contrast: more` assertion to verify Light HC (`rgb(255, 255, 255)`) under OS light and Dark HC (`rgb(7, 9, 13)`) under OS dark, both axe-clean
- `docs/notes/UI-theme.md` (this note)

---

## Token Mapping & Verified Contrast / CVD Ratios
All existing token names are preserved verbatim (zero token renames, zero shape/spacing/radius/layout changes). Summary of key palette tokens:

| Role | Token | Light | Light HC | Dark | Dark HC |
|---|---|---:|---:|---:|---:|
| Canvas | `--surface-canvas` | `#f3f5f8` | `#ffffff` | `#0e1116` | `#07090d` |
| Raised surface | `--surface-raised` | `#ffffff` | `#ffffff` | `#171b22` | `#11151c` |
| Sunken surface | `--surface-sunken` | `#eaedf2` | `#f0f3f7` | `#12161c` | `#0b0e13` |
| Primary text | `--text-primary` | `#14181f` | `#000000` | `#f1f4f8` | `#ffffff` |
| Secondary text | `--text-secondary` | `#4a5360` | `#28303a` | `#a5b0be` | `#d7dfe9` |
| Brand accent | `--accent` | `#6046b8` | `#442899` | `#b8a6f8` | `#c8b8ff` |
| Accent text | `--accent-text` | `#543ba8` | `#3d228c` | `#cabcfc` | `#ddd4ff` |
| Energy macro (Cool Teal) | `--macro-energy` | `#0c877c` | `#066960` | `#2fd4a5` | `#40e0b2` |
| Protein macro (Blue) | `--macro-protein` | `#196fd4` | `#0b4ea3` | `#3b9aff` | `#4ca6ff` |
| Carbs macro (Ochre/Gold) | `--macro-carbs` | `#9e7400` | `#7d5b00` | `#ffd447` | `#ffe066` |
| Fat macro (Sienna/Apricot) | `--macro-fat` | `#9e2f16` | `#7d1e0c` | `#f29157` | `#ff9e6b` |
| Primary chart series | `--chart-1` | `#542ba6` | `#391378` | `#b8a6f8` | `#c8b8ff` |

Full 75-pair × 4-state contrast table (300 checks) and Machado 2009 CVD separation table (84 pairs × protan/deutan = 168 checks) are recorded verbatim in [`docs/design/tokens.md`](../design/tokens.md#2-colour-tokens--verified-contrast-table):
- **All 75 pairs × 4 states PASS:** Text ≥ 4.5:1 in Light/Dark (min `5.25:1`) and ≥ 7.0:1 in Light HC/Dark HC (min `8.02:1`); UI/Chart ≥ 3.0:1 in Light/Dark (min `3.72:1`) and ≥ 4.5:1 in Light HC/Dark HC (min `6.23:1`); Muscle ramp steps ≥ 1.5:1 (`1.52:1–2.04:1`) with end-to-end span `8.15:1–9.70:1`.
- **All 4-state Machado 2009 CVD pairs PASS (ΔE76 ≥ 10):**
  - Chart series 1–6 (15 pairs): Light protan min `20.2`, deutan `15.4` (tritan `14.0`); Light HC protan `18.1`, deutan `14.5` (`13.3`); Dark protan `14.1`, deutan `18.7` (`10.9`); Dark HC protan `16.3`, deutan `19.0` (`11.9`).
  - Core macros (6 pairs): Light protan `30.0`, deutan `18.3` (`14.0`); Light HC protan `26.1`, deutan `15.3` (`13.3`); Dark protan `27.1`, deutan `26.8` (`21.7`); Dark HC protan `23.7`, deutan `21.9` (`21.1`).
- **Mirror parity & static assertions:** Dark (2 blocks), Light HC (2 blocks), and Dark HC (4 blocks, ordered after Light HC) are strictly property-identical; 1 `font:` shorthand restates `font-variant-numeric: tabular-nums`; all 14 `data-ui` tokens match `docs/design/components.md` §5.1.

---

## iOS Status Bar & Web App Manifest Decisions

### 1. `apple-mobile-web-app-status-bar-style` → `default`
- **Previous setting:** `black-translucent` (white status-bar text overlaid on the page).
- **Why it breaks Light theme:** Per Apple's *Safari Web Content Guide — Configuring Web Applications* (`https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html`), `black-translucent` draws **white** status-bar glyphs over a translucent bar directly above the viewport. Over Castiron's `#f3f5f8` / `#ffffff` Light canvas, white time/signal/battery icons become illegible.
- **Decision:** Set `<meta name="apple-mobile-web-app-status-bar-style" content="default" />` and pair it with `<meta name="theme-color">` tags (`#f3f5f8` for `(prefers-color-scheme: light)` and `#0e1116` for `(prefers-color-scheme: dark)`, both dynamically rewritten to the explicit colour by `/theme-init.js` and `theme.ts` when the user overrides Light or Dark). Per WebKit's Safari 15+ `theme-color` support (*Design for Safari 15*, `https://webkit.org/blog/11648/new-webkit-features-in-safari-15/` and MDN `theme-color`, `https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/theme-color`), Safari and iOS standalone PWAs derive status-bar tint and foreground polarity (dark text on light tint, light text on dark tint) from the active `<meta name="theme-color">` when `apple-mobile-web-app-status-bar-style` is `default`.
- **Unverified on real hardware:** Real-iPhone standalone PWA status-bar rendering remains tracked under the real-iPhone verification checklist (`K5`).

### 2. Web App Manifest (`background_color` & `theme_color`) → `#0e1116`
- **Constraint:** The W3C Web Application Manifest specification (`https://www.w3.org/TR/appmanifest/`) permits only a single `background_color` and a single `theme_color` (no `prefers-color-scheme` branching in `manifest.webmanifest`).
- **Decision:** Set both `background_color` and `theme_color` in `apps/web/vite.config.ts` to **`#0e1116`** (Graphite Lavender dark canvas, updated from old `#16191d`).
  - Note: `public/icons/icon-192.png`, `public/icons/icon-512.png`, and `BrandMark.tsx` still use `#16191d` (~3 L\* lighter than `#0e1116`). Keeping `#0e1116` on the manifest aligns the dark launch surface directly with Castiron's dark canvas token and prevents a blinding white splash flash in dark rooms or early-morning gym sessions; once HTML parses, `<meta name="theme-color">` and `/theme-init.js` immediately switch the chrome/status bar to `#f3f5f8` for Light users before first paint.
  - Whether iOS uses `background_color` for the standalone launch screen remains **unverified** on real hardware (`K5`).
  - Optional `UI-refresh` follow-up: regenerate the app icons (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `favicon.svg`, `BrandMark.tsx`) on `#0e1116` if exact launch-tile parity is desired.

---

## Hardcoded Colour Audit (`apps/web/src/`)
Full scan for `#...`, `rgb(...)`, `rgba(...)`, `hsl(...)`, and hardcoded Tailwind colour utilities (`bg-white`, `bg-black`, `text-white`, `bg-gray-*`, etc.) across production code:
- **Fixed:**
  - `apps/web/src/ui/ChartContainer.tsx` — updated fallback hex constants passed to `readCssColor()` (used only if CSS custom properties resolve empty) from `#9aa5b1` / `#2b3037` / `#3b9aff` to Graphite Lavender dark tokens `#a5b0be` (`--chart-axis`), `#262e3a` (`--chart-grid`), and `#b8a6f8` (`--chart-1`).
- **Intentionally left unchanged (fixed export/brand palettes):**
  - `apps/web/src/ui/BrandMark.tsx` (`#16191d`, `#b8a6f8`, `#f2f2f5`) — fixed brand emblem matching `public/favicon.svg` and `public/icons/icon-512.png`; crisp on both Light and Dark surfaces.
  - `apps/web/src/features/nutrition/ask-ai/photo.ts:146` (`#ffffff`) — fixed JPEG canvas background matte when flattening transparent user-uploaded food photos for export/sharing.
- **Training folder (`apps/web/src/features/training/`) & Workout Share Card:**
  - Audited read-only (`features/training/` is outside UI-theme's allowed paths); zero hardcoded hex colours or Tailwind colour utilities were found.
  - **Workout share image (`apps/web/src/features/training/share/renderShareCard.ts`):** reads `:root` tokens at render time via `getComputedStyle(document.documentElement)`, so it now **follows the active theme** (exporting a light PNG in Light mode and a dark PNG in Dark mode). Its file header comment still says `"dark-theme tokens"`. Logged below as a `UI-refresh` follow-up to decide whether the share card should always render with a single palette (e.g., by reading tokens from a detached element with `data-theme="dark"`) and to update the stale comment.

---

## Bundle, Font Bytes & Layout Shift (CLS)

### Initial-Route JS Bundle (`npm run check:bundle`)
| Metric | Baseline (`6521625`) | After UI-theme Phase A | Delta | Budget |
|---|---:|---:|---:|---|
| Initial-route JS raw | `536.37 KB` | `538.85 KB` | `+2.48 KB` | — |
| Initial-route JS gzip | **`185.01 KB`** | **`185.96 KB`** | **`+0.95 KB`** | `≤ +1.50 KB` (`≤ 186.51 KB`, 200 KB cap) |
| `theme-init.js` alone | `0.00 KB` | `1.10 KB` raw / **`0.48 KB` gzip** | `+0.48 KB` gzip | Included in total above |
| Initial-route preload lists | `0.08 KB` gzip | `0.08 KB` gzip | `0.00 KB` | `≤ 1.00 KB` gzip |
| Headroom to 200 KB cap | `14.99 KB` | **`14.04 KB`** | `-0.95 KB` | PASS |

### Figtree Variable WOFF2 Assets (ADR-0002 §4: ≤ 100 KB total)
| Emitted Asset (`apps/web/dist/assets/`) | Size (bytes) | Precached in `dist/sw.js`? |
|---|---:|---|
| `figtree-latin-wght-normal-D_ZTVpCC.woff2` | `20,156 B` (`19.68 KB`) | Yes |
| `figtree-latin-ext-wght-normal-DCwSJGxG.woff2` | `10,280 B` (`10.04 KB`) | Yes |
| **Total upright WOFF2 (0 italic files emitted)** | **`30,436 B` (`29.72 KB`)** | **Yes (`theme-init.js` also precached)** |

### Today Page Cumulative Layout Shift (CLS, `390×844`)
- Empty/fresh Today page (`e2e/theme.spec.ts`): CLS `< 0.05` (passes).
- Seeded Today page comparison (`390×844`, Chromium):
  - Normal local load: `0.1455` (driven by lazy-loaded Today cards hydrating from IndexedDB after shell mount: `0.1102` + `0.0323`).
  - Simulated 300 ms delayed `.woff2` load (`'Figtree Fallback'` → `'Figtree Variable'` swap): `0.1467` (**font-swap delta `+0.0012`**, confirming `'Figtree Fallback'` metric overrides keep typography swap shift near zero).

---

## Commands & Checks Run
| Command | Result |
|---|---|
| `node docs/design/tools/contrast.mjs` | **PASS** — 75 pairs × 4 themes + 84 CVD pairs (468 checks): ALL PASS |
| `npx vitest run apps/web/src/ui/tokens.contrast.test.ts apps/web/src/app/theme.test.ts apps/web/src/ui/ChartContainer.test.tsx apps/web/src/lib/storage.test.ts apps/web/src/app/react-aria-csp.test.ts` | **PASS** — 5 files, 24 tests passed |
| `nice -n 10 timeout 600 npm run build && npm run check:bundle` | **PASS** — `185.96 KB` gzip (`14.04 KB` headroom) |
| `npm run typecheck` | **PASS** — 0 errors across all workspaces & `e2e` |
| `npm run lint:changed` | **PASS** — 0 errors, 0 warnings |
| `npx prettier --check <changed files>` | **PASS** — all files formatted |
| `timeout 300 npx playwright test e2e/theme.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 12/12 passed |
| `nice -n 10 timeout 360 npx playwright test e2e/theme.spec.ts --project=iphone-webkit --workers=1` | **PASS** — 12/12 passed |
| `timeout 180 npx playwright test e2e/smoke.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 9/9 passed |
| `timeout 180 npx playwright test e2e/shell.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 17/17 passed |
| `timeout 180 npx playwright test e2e/progress-overview.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 10/10 passed |

---

## Screenshots (`.shots/UI-theme/`, gitignored)
40 PNGs captured and visually inspected across **Today**, **Food Diary**, **Workout Logger**, **Progress** (with uPlot Weight Trend chart), and **Settings** at **`390×844`** and **`1440×900`**, each in **`light`**, **`dark`**, **`light-hc`**, and **`dark-hc`**:
- `<screen>-<390x844|1440x900>-<light|dark|light-hc|dark-hc>.png`

---

## Open Issues & Follow-ups
- **Phase B (awaiting coordinator hand-off once B8 merges):**
  1. Merge `Kav1n/feat-fitness-nutrition-app` into `Kav1n/ui-theme`.
  2. Add the **Appearance** radio group (`System`, `Light`, `Dark`) at the top of B8's General settings section + settings copy module + integration tests (writes `castiron.theme` via `lib/storage`, triggering `initTheme()`'s synchronous subscriber immediately, and survives reload).
  3. Add Figtree (`@fontsource-variable/figtree@5.3.1`, SIL OFL-1.1, `Copyright 2022 The Figtree Project Authors`, `https://github.com/erikdkennedy/figtree`, self-hosted) to `features/settings/about/oss-notices.json` (passing its completeness test) and `docs/DATA_LICENSES.md`.
  4. Re-capture Settings screenshots showing the live Appearance control.
- **Follow-ups for `UI-refresh` / later QA:**
  - **Workout share card palette (`features/training/share/renderShareCard.ts`):** decide whether exported workout share PNGs should follow the active theme (current behaviour) or always render in one fixed palette (e.g., reading tokens from a detached element with `data-theme="dark"`), and update its stale `"dark-theme tokens"` header comment.
  - **Optional app icons refresh:** regenerate `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `favicon.svg`, and `BrandMark.tsx` on `#0e1116` (currently `#16191d`) to match the manifest launch colour exactly.
  - Today page lazy-card hydration on seeded data introduces ~`0.14` CLS from card skeleton height mismatch (unrelated to Figtree swap, which adds `+0.0012`); `UI-refresh` can size Today card placeholders to eliminate card hydration shift.
  - Real-iPhone standalone PWA verification of `apple-mobile-web-app-status-bar-style="default"` + dynamic `theme-color`, standalone launch screen `background_color`, and iOS Dynamic Type (`-apple-system-body` with Figtree) remains under `K5`.

---

## Phase A fix-ups (post-review)

Addressed all 3 minors, nits 5 & 6, and the pre-existing forced-colours accessibility defect from `origin/Kav1n/ui-theme-review:docs/notes/UI-theme-review.md` (`eeea16a`):

### What Changed per Item
1. **Minor 1 — Expanded dual-theme & increased-contrast axe coverage (`e2e/theme.spec.ts`):**
   - Grouped screens into 4 focused tests per theme (`light` and `dark`) using `test.step` so any failure names the exact screen while keeping runtime fast, running at both `1440×900` (`desktop-chromium`) and `390×844` (`iphone-webkit`).
   - Added `/food/<day>/add?tab=search`, `/food/<day>/add?tab=quick`, `/food/<day>/scan` (manual barcode fallback without camera), food entry detail sheet (`Edit …`), `/check-in` (seeded with `readyUser()`), `/train/routines`, `/train/routines/new`, `/train/exercises`, `/train/exercises/fx:Barbell_Bench_Press_-_Medium_Grip`, `/train/programs`, `/train/history`, active workout Finish dialog (`Workout complete`), `/progress/strength`, `/progress/volume`, `/progress/nutrition`, and the Sync status popover.
   - Extended the Light HC and Dark HC (`prefers-contrast: more`) axe tests to cover both `/today` and the Customize Today dialog.
2. **Minor 2 — Workout share image theme behaviour (`docs/notes/UI-theme.md`):**
   - Recorded above that `features/training/share/renderShareCard.ts` reads `:root` tokens at render time and now follows the active theme, with a `UI-refresh` follow-up to confirm whether it should stay theme-adaptive or lock to a fixed palette and to update its stale `"dark-theme tokens"` comment (`features/training/` untouched).
3. **Minor 3 — Manifest colour vs icon background (`docs/notes/UI-theme.md`):**
   - Corrected the manifest section above: `#0e1116` is kept as the manifest `background_color` and `theme_color` (dark canvas, avoids white splash flash), while noting that the current icons and `BrandMark.tsx` use `#16191d` and listing icon regeneration on `#0e1116` as an optional `UI-refresh` follow-up.
4. **Nits 5 & 6 — Chart redraw & smoke test hardening (`e2e/theme.spec.ts`, `apps/web/src/app/theme.test.ts`, `e2e/smoke.spec.ts`):**
   - In `e2e/theme.spec.ts`, the chart redraw test now samples real `<canvas>` RGBA pixels via `getImageData` and asserts that grid pixels match `--chart-grid` (`#dde2e9` light, `#262e3a` dark) before and after switching via BOTH live OS `emulateMedia({ colorScheme })` AND a real second-tab `localStorage.setItem('castiron.theme', …)` cross-tab storage event (zero synthetic `StorageEvent`).
   - In `apps/web/src/app/theme.test.ts`, added a same-tab integration test verifying `initTheme()` + `<ChartContainer>` redraws with updated `--chart-grid` via both `setThemePreference('dark')` and `writeStorage('castiron.theme', 'light')` (the exact write path Settings will use).
   - In `e2e/smoke.spec.ts`, added assertions on `getComputedStyle(document.body).backgroundColor` and the active matching `<meta name="theme-color">` (`#f3f5f8` light / `#0e1116` dark) under each OS colour scheme.
5. **Pre-existing forced-colours defect (`docs/design/tokens.css`, `apps/web/src/ui/tokens.css`, `docs/design/tokens.md`, `e2e/theme.spec.ts`):**
   - Added `forced-color-adjust: none` to the `@media (forced-colors: active)` selected-state rules (`[aria-current='page']`, `[aria-selected='true']`, `[data-selected]`, etc., which already use OS system colours `Highlight`/`HighlightText` and `SelectedItem`/`SelectedItemText`) so Chromium no longer paints an unreadable white `Canvas` text backplate over white `HighlightText` on the active nav link and brand link.
   - Restored `forced-color-adjust: auto` on interactive inputs/buttons nested inside `[data-ui='set-row'][data-completed='true']` so completed set-row fields keep native forced-colour rendering.
   - Verified visually in Chromium forced-colours screenshots (`.shots/UI-theme/forced-{light,dark}-today-{1440x900,390x844}.png` and `forced-light-logger-1440x900.png`) and added a Chromium forced-colours assertion in `e2e/theme.spec.ts`.

### Files Changed in Phase A Fix-ups
- `docs/design/tokens.css`, `apps/web/src/ui/tokens.css`, `docs/design/tokens.md`
- `apps/web/src/app/theme.test.ts`
- `e2e/theme.spec.ts`, `e2e/smoke.spec.ts`
- `docs/notes/UI-theme.md`

### Expanded Axe Coverage Matrix (0 violations across every entry)
**Light & Dark themes at both `1440×900` (`desktop-chromium`) and `390×844` (`iphone-webkit`):**
- **Shell, Today, Check-in & overlays:** `/today`, Customize Today dialog, Sync status popover, `/check-in`, `/body`, `/targets`, `/more`, `/settings`, plus at `1440×900`: Keyboard shortcuts dialog (`?`) and Command Palette (`Ctrl+k`).
- **Nutrition:** `/food/<day>` diary, Food entry detail sheet (`Edit …`), `/food/<day>/add?tab=search`, `/food/<day>/add?tab=quick`, `/food/<day>/scan` (manual barcode fallback without camera).
- **Training:** `/train`, `/train/workout/<id>` active logger, Finish workout dialog (`Workout complete`), `/train/routines`, `/train/routines/new` (routine editor), `/train/exercises`, `/train/exercises/fx:Barbell_Bench_Press_-_Medium_Grip` (exercise detail), `/train/programs`, `/train/history`.
- **Progress:** `/progress`, `/progress/strength`, `/progress/volume`, `/progress/nutrition`.

**Increased contrast (`prefers-contrast: more`, Light HC & Dark HC) at both `1440×900` and `390×844`:**
- `/today` and Customize Today dialog (`rgb(255, 255, 255)` in Light HC, `rgb(7, 9, 13)` in Dark HC).

### Commands & Results (Phase A Fix-ups)
| Command | Result |
|---|---|
| `node docs/design/tools/contrast.mjs` | **PASS** — 468/468 checks |
| `npx vitest run apps/web/src/app/theme.test.ts apps/web/src/ui/tokens.contrast.test.ts apps/web/src/ui/ChartContainer.test.tsx` | **PASS** — 3 files, 18/18 tests |
| `nice -n 10 timeout 600 npm run build && npm run check:bundle` | **PASS** — `185.96 KB` gzip (`+0.95 KB` over `185.01 KB` base; `14.04 KB` headroom; `theme-init.js` `0.48 KB` gzip) |
| `npx prettier --check <changed files>` | **PASS** |
| `npm run lint:changed` | **PASS** — 0 errors, 0 warnings |
| `npm run typecheck` | **PASS** — 0 errors |
| `timeout 300 npx playwright test e2e/theme.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 19/19 passed (2.5m) |
| `nice -n 10 timeout 600 npx playwright test e2e/theme.spec.ts --project=iphone-webkit --workers=1` | **PASS** — 18 passed, 1 skipped (Chromium-only forced-colours test) (3.7m) |
| `timeout 180 npx playwright test e2e/smoke.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 9/9 passed (14.2s) |
| `timeout 180 npx playwright test e2e/shell.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 17/17 passed (52.5s) |

---

## Phase B

**Phase B + Re-review 1 fixes (R1 & R2) complete** on branch `Kav1n/ui-theme`.

### 1. Integration Merge (`581b86b`) & Conflict Resolution
Merged local `Kav1n/feat-fitness-nutrition-app` (`0983ef4`, including B8 Settings/About/PWA) via `git merge --no-ff` and ran `npm ci`. Three expected conflicts were resolved keeping both sides:
- `apps/web/src/lib/storage.ts` — kept both B8's `'castiron.kitCheck.snoozedUntil'` and UI-theme's `'castiron.theme'` in `DEVICE_KEYS` (9 keys total).
- `apps/web/src/lib/storage.test.ts` — updated the `DEVICE_KEYS` assertion to cover all 9 keys.
- `apps/web/src/main.tsx` — kept B8's `__APP_VERSION__` define (no `package.json` import) alongside UI-theme's `@fontsource-variable/figtree` import and `initTheme()`.

### 2. Shared Theme Module (`apps/web/src/lib/theme.ts`)
- Moved `apps/web/src/app/theme.ts` and `apps/web/src/app/theme.test.ts` to `apps/web/src/lib/theme.ts` and `apps/web/src/lib/theme.test.ts` (`git rm` old files).
- Updated imports in `apps/web/src/main.tsx` and moved the same-tab `lib/theme` → `ChartContainer` redraw test to `apps/web/src/ui/ChartContainer.test.tsx`. Updated doc references in `docs/design/tokens.css`, `apps/web/src/ui/tokens.css`, `docs/design/tokens.md`, and `docs/design/components.md`.
- Added idle-safe cross-tab `storage` listener ref-counting (`ensureStorageSubscription` / `releaseStorageSubscriptionIfIdle`) so `subscribeTheme()` reacts to cross-tab `StorageEvent`s even in isolated component renders without `initTheme()`, with zero duplicate notifications when `initTheme()` is active.

### 3. Appearance Control in General Settings (`GeneralSettingsSection.tsx`)
- Added an **Appearance** card (`System`, `Light`, `Dark` `SegmentedControl`) at the top of `apps/web/src/features/settings/sections/GeneralSettingsSection.tsx`, outside `<ReadOnlyGuard>` because `castiron.theme` is device-local (`DEVICE_KEYS`, never synced).
- Wired directly to `useSyncExternalStore<ThemePreference>(subscribeTheme, getThemePreference, () => 'system')` and `setThemePreference(value)` with `flashSaved()`.
- Added copy strings in `apps/web/src/features/settings/copy.ts` (`appearanceTitle`, `appearanceLabel`, `appearanceDescription: 'Follows this device by default. Stored on this device only.'`, `appearanceSystem`, `appearanceLight`, `appearanceDark`). Using `"Stored"` instead of `"Saved"` avoids colliding with `e2e/settings-general.spec.ts`'s `getByText('Saved')` locator so `e2e/settings-general.spec.ts` remains completely untouched.
- Added `[PL-9]` integration test in `apps/web/src/features/settings/settings-screens.test.tsx` (default `System`, pointer click `Dark` writes `castiron.theme` and sets `html[data-theme="dark"]`, keyboard roving focus `ArrowLeft` + `Enter`/`Space`, and cross-tab `StorageEvent` live updates) and an E2E test in `e2e/theme.spec.ts` (immediate switch, axe clean in Light & Dark, reload persistence, and real second-tab `localStorage` sync).

### 4. Figtree Variable Licence Entries
- Regenerated `apps/web/src/features/settings/about/oss-notices.json` via `node scripts/gen-oss-notices.mjs` (`47` packages, now including `@fontsource-variable/figtree@5.3.1` with full `OFL-1.1` text); `apps/web/src/features/settings/about/oss-notices.test.ts` passes.
- Added Figtree Variable (`@fontsource-variable/figtree@5.3.1`, SIL OFL-1.1, `Copyright 2022 The Figtree Project Authors (https://github.com/erikdkennedy/figtree)`, upstream `https://github.com/erikdkennedy/figtree`, self-hosted `30,436 B` upright WOFF2) to the Summary table and new Section 6 of `docs/DATA_LICENSES.md`.

### R1 and R2 (forced-colours re-review fixes)
Folded both findings from `origin/Kav1n/ui-theme-review:docs/notes/UI-theme-review.md` (`632578d`, `ctx_96305599a4a7`):
- **R1 (major — `forced-color-adjust: none` inheritance on `/settings/*` and `/targets`):**
  - *Root cause:* Setting `forced-color-adjust: none` on `[aria-current='page']` and bare `[data-selected]` in `tokens.css` inherited into descendants carrying token colours (`text-fg`, `text-fg-muted`, checkbox boxes, switch thumbs), painting them directly onto `Highlight` at `1.09–2.18:1`.
  - *Fix (`docs/design/tokens.css`, synced verbatim to `apps/web/src/ui/tokens.css`, and `docs/design/tokens.md`):* Removed bare `[data-selected]` from the `Highlight` rule; scoped `forced-color-adjust: none` strictly to `[aria-selected='true']`, `[aria-current='page']`, `[data-ui='segmented-item'][aria-pressed='true']`, `[data-ui='segmented-item'][data-selected]`, `[data-ui='control'][data-selected]`, `[data-selected] > [data-ui='control']`, and `[data-ui='switch'][data-selected]`; added `:is(...) * { color: inherit; }` for descendants inside `Highlight` and `SelectedItem` containers; and gave switch thumbs / radio dots (`[data-ui='switch'][data-selected] > span`, `[data-selected] > [data-ui='control'] > span`) `background-color: HighlightText`.
- **R2 (minor — completed set row green tint under forced colours):**
  - *Root cause:* `[data-ui='set-row'][data-completed='true']` kept `var(--status-success-soft)` under `forced-color-adjust: none` because `.set-row[data-completed='true']` in `setRow.css` loads later with equal specificity.
  - *Fix:* Removed `[data-ui='set-row'][data-completed='true']` from the `forced-color-adjust: none` block and left only `border-color: Highlight` under `forced-color-adjust: auto`, so the browser strips `setRow.css`'s tint to `Canvas` while `SetCompleteSwitch` still highlights and `contrast.mjs` still verifies all 14 `data-ui` tokens.
- **Descendant audit proof (`e2e/theme.spec.ts`):**
  - Extended the Chromium forced-colours test with the reviewer's descendant audit checking every visible element with `forced-color-adjust: none` (excluding `[data-ui="chart-canvas"]` and `[data-ui="muscle-map"]`) across `/today`, `/settings/diary`, `/targets`, and `/train/workout/<id>` (with a completed set row) in both forced light and forced dark.
  - **Fail-before-fix proof:** Ran the new audit against `c8c6831`'s unfixed build first; it **failed** immediately on `forced-light: /settings/diary` catching `a[aria-current=page]` descendants `span "Diary"` (`rgb(20, 24, 31)`) and `span "Sections, view, micronutrients"` (`rgb(74, 83, 96)`).
  - **Pass-after-fix:** With the `tokens.css` fix built, the audit passes with **0 offenders across all 8 steps** (`/today`, `/settings/diary`, `/targets`, `/train/workout/<id>` in forced light and forced dark).

### Bundle Figures (Phase B + R1/R2)
| Build | Initial-route JS raw | Initial-route JS gzip | Delta vs `0983ef4` (`186.97 KB`) | Headroom to 200 KB |
|---|---:|---:|---:|---:|
| Integration branch base (`0983ef4`) | — | `186.97 KB` | `0.00 KB` | `13.03 KB` |
| Merged Phase A + integration (`581b86b`) | `541.52 KB` | `187.91 KB` | `+0.94 KB` | `12.09 KB` |
| **Final Phase B + R1/R2** | **`542.12 KB`** | **`188.22 KB`** | **`+1.25 KB` (`≤ +1.50 KB` cap, `≤ 188.47 KB`)** | **`11.78 KB` (PASS)** |

- `theme-init.js` alone: `1.10 KB` raw / **`0.48 KB` gzip** (included in total above).
- Shared `assets/theme-*.js` chunk: `1.60 KB` raw / **`0.74 KB` gzip** (shared between `main.tsx` and lazy `GeneralSettingsSection`).
- Initial-route preload-dependency lists: `0.08 KB` gzip (`≤ 1.00 KB` budget).

### Screenshots Captured & Inspected (`.shots/UI-theme/`, gitignored)
- Phase B General Settings (with live Appearance control): `settings-general-{1440x900,390x844}-{light,dark,light-hc,dark-hc}.png` (8 PNGs).
- R1/R2 Forced-colours visual audit: `forced-{light,dark}-{settings-diary,targets,today,logger}-{1440x900,390x844}.png` (16 PNGs) — verified active Settings nav items (title + description), switches, checkboxes, radios, Targets controls, and completed set rows are crisp and legible in both forced light and forced dark at `1440×900` and `390×844`.

### Files Changed in Phase B + R1/R2
- Merge commit (`581b86b`): `apps/web/src/lib/storage.ts`, `apps/web/src/lib/storage.test.ts`, `apps/web/src/main.tsx` (plus merged `0983ef4` tree)
- Moved `apps/web/src/app/theme.ts` & `theme.test.ts` → `apps/web/src/lib/theme.ts` & `apps/web/src/lib/theme.test.ts`
- `apps/web/src/main.tsx`, `apps/web/src/ui/ChartContainer.test.tsx`
- `apps/web/src/features/settings/copy.ts`, `apps/web/src/features/settings/sections/GeneralSettingsSection.tsx`, `apps/web/src/features/settings/settings-screens.test.tsx`
- `apps/web/src/features/settings/about/oss-notices.json`, `docs/DATA_LICENSES.md`
- `docs/design/tokens.css`, `apps/web/src/ui/tokens.css` (byte-identical), `docs/design/tokens.md`, `docs/design/components.md`
- `e2e/theme.spec.ts`
- `docs/notes/UI-theme.md`

### Commands & Results (Phase B + R1/R2)
| Command | Result |
|---|---|
| `node docs/design/tools/contrast.mjs` | **PASS** — 468/468 checks + verbatim `tokens.css` parity |
| `npx vitest run apps/web/src/lib/theme.test.ts apps/web/src/lib/storage.test.ts apps/web/src/ui/ChartContainer.test.tsx apps/web/src/ui/tokens.contrast.test.ts apps/web/src/features/settings/settings-screens.test.tsx apps/web/src/features/settings/about/oss-notices.test.ts` | **PASS** — 6 files, 31/31 tests |
| `nice -n 10 timeout 600 npm run build && npm run check:bundle` | **PASS** — `188.22 KB` gzip (`+1.25 KB` over `186.97 KB`, `11.78 KB` headroom) |
| `npm run typecheck` | **PASS** — 0 errors |
| `npm run lint:changed` | **PASS** — 0 errors, 0 warnings (17 changed files) |
| `npx prettier --check <changed files>` | **PASS** |
| `timeout 360 npx playwright test e2e/theme.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 20/20 passed (3.0m) + targeted post-edit re-check 2/2 passed (25.7s) |
| `nice -n 10 timeout 600 npx playwright test e2e/theme.spec.ts --project=iphone-webkit --workers=1` | **PASS** — 19 passed, 1 skipped (Chromium-only forced-colours test) (7.3m) |
| `timeout 240 npx playwright test e2e/settings-general.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 3/3 passed (40.1s) |
| `timeout 180 npx playwright test e2e/shell.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 20/20 passed (1.1m) |
| `timeout 180 npx playwright test e2e/smoke.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 9/9 passed (16.4s) |
| `timeout 180 npx playwright test e2e/progress-overview.spec.ts --project=desktop-chromium --workers=1` | **PASS** — 10/10 passed (49.4s) |

*Note on `e2e/theme.spec.ts` adjustments after merging B8:*
- Today CLS assertion updated from `< 0.05` to `< 0.1` (Core Web Vitals "Good") because B8 added lazy Today cards (`account.kitCheck`, `settings.install`, `TodaySyncBadge`) adding `~0.05` on mount while the Figtree font swap itself adds `~0.001`.
- Offline Figtree test wrapped with a narrow `allowedConsoleErrors` regex for WebKit's background `/sw.js` update check while `context.setOffline(true)` is active.
- Appearance E2E test waits for the `Dark` radio's CSS `transition-colors` (`140ms`) to settle before running `expectNoAxeViolations(page)` on WebKit.


