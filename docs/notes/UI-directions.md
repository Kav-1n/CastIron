# Castiron UI Refresh — Visual Directions Proposal (Hevy-Based, Light & Dark)

_Design proposal only (throwaway branch `Kav1n/ui-directions`, never merged). Prepared 2026-12-08._

## Executive Summary

This proposal presents **three Hevy-inspired visual directions** for Castiron's post-feature-complete UI refresh, each engineered in **both Light and Dark themes** (plus `prefers-contrast: more` / `[data-contrast='more']` AAA increased-contrast variants and `forced-colors: active` preservation) using self-hosted **Figtree Variable** (SIL OFL-1.1, `20,156 B` latin woff2, verified OpenType `tnum` tabular figures).

Every direction preserves 100% of Castiron's existing features, accessibility guarantees (WCAG 2.2 AA, 44 px touch targets, Dynamic Type, reduced motion, WB-1 calm over-target nutrition, Numbers-light mode), and strict privacy/CSP posture (`style-src 'self'`, `font-src 'self'`, zero third-party requests). No Hevy names, logos, copy, or asset files are copied.

| Direction | Slug | One-Line Summary | Est. Apply Hours |
|---|---|---|---|
| **1. Clean Sheet** | `clean-sheet` | Faithful Hevy grammar: `#f7f9fb` cool mist & pure white flat hairline cards in light, true `#000000` OLED dark, AA-hardened Cobalt Blue (`#0068d6`), white-ringed circular exercise glyphs, zero drop shadows. | **29–37 h** |
| **2. Graphite Grid** *(Recommended)* | `graphite-grid` | Precision Castiron–Hevy hybrid: mineral `#f3f5f8` light & anti-smear `#0e1116` deep slate dark, crisp 10 px cards with framed sweaty-hand numeric cells, Steel Blue actions + quiet Castiron Lavender signature on Energy/Strength, tighter mobile density. | **32–41 h** |
| **3. Tactile Studio** | `tactile-studio` | Warm editorial Hevy journal: warm alabaster `#f8f7f4` light & warm obsidian `#111110` dark, deep athletic Teal-Slate (`#0f6e6e` / `#3ec4bd`), 16 px cards + full-pill controls, open Hevy-iOS mobile logger sections, soft ambient elevation. | **33–42 h** |

**Recommendation:** Pick **Direction 2: Graphite Grid (`graphite-grid`)**. It captures Hevy's calm legibility, circular exercise thumbnails, and asymmetric desktop rail while solving real gym-floor ergonomics (framed numeric tap targets, anti-smear deep-slate dark canvas, +1–2 more visible set rows above the fold on 390×844) and naturally unifying Castiron's dual strength + nutrition identity without making the accent colour the brand's sole crutch.

### Deliverables & Screenshot Index
- **Browser overview (all shots + contact sheets):** `.shots/directions/index.html`
- **Before baseline (current dark app, real production build):** `.shots/directions/before/{today,logger,diary,desktop}.png`
- **Per-direction Light & Dark shots (8 per direction):** `.shots/directions/<slug>/{today,logger,diary,desktop}-{light,dark}.png`
- **Contact sheets (Before + Light + Dark side by side):** `.shots/directions/<slug>/contact-sheet.png`
- **Desktop screen chosen (`1440×900`):** **Today** — chosen over a single-domain page because Today is Castiron's primary desktop landing view and lets us show Hevy's fixed sidebar + asymmetric main-stream / right-companion-rail architecture unifying Workout, Nutrition, Water, Body Weight, and Strength Score in one frame.

### Real App vs. Static HTML Mock Transparency
All screenshots use the **exact same seeded dataset** (`Upper Push` active workout at 34m with Barbell Bench Press, Standing Barbell Shoulder Press, and Cable Lateral Raise; 10 food entries totaling `1,936 / 2,200 kcal`, `264 kcal left`, `164 g P / 193 g C / 56 g F / 24 g fiber`, `1,750 / 2,500 ml water`; 14-day weight trend `81.7 kg`; Strength Score `376 · Intermediate`).

| Screen | Viewport | Rendering Method | Why |
|---|---|---|---|
| **Before** (`today`, `logger`, `diary`, `desktop`) | 390×844 & 1440×900 | **Real app** (unmodified dark build) | Baseline reference with `castiron.designDirection` unset. |
| **Today** (`today-{light,dark}`) | 390×844 | **Real app** via same-origin CSS switcher | Proves tokens, self-hosted Figtree, light/dark themes, and strict CSP work live on React components with 0 axe violations. |
| **Food Diary** (`diary-{light,dark}`) | 390×844 | **Real app** via same-origin CSS switcher | Proves real macro ring, meter bars, meal cards, and tabs re-theme cleanly with 0 axe violations. |
| **Workout Logger** (`logger-{light,dark}`) | 390×844 | **Static HTML mock** (`design-directions/logger.html`) using the exact same `/design-directions/<slug>.css` & `figtree.css` under strict CSP | Expresses Hevy-style markup changes not yet in JSX: sticky 3-column Duration/Volume/Sets KPI strip, circular exercise glyphs, inline rest-timer row, and borderless/framed set-row variants. |
| **Desktop Today** (`desktop-{light,dark}`) | 1440×900 | **Static HTML mock** (`design-directions/desktop.html`) using the exact same `/design-directions/<slug>.css` & `figtree.css` under strict CSP | Expresses Hevy-style desktop markup changes: sidebar wordmark/search rhythm, asymmetric wide feed + 328–340 px right companion rail, and Direction 2's inline quick-action toolbar. |

---

## Shared Foundations (All Three Directions)

### 1. Typography & Self-Hosted Font Verification
- **Font family:** **Figtree Variable** (`@fontsource-variable/figtree@5.3.1`, upstream <https://github.com/erikdkennedy/figtree>).
- **Licence:** **SIL Open Font License 1.1** (`Copyright 2022 The Figtree Project Authors`), verified directly from `node_modules/@fontsource-variable/figtree/LICENSE`. Permits free bundling and self-hosting in commercial and open-source software with the copyright/OFL notice included in `docs/DATA_LICENSES.md` and `/about/licenses`.
- **Byte cost (woff2, self-hosted from app origin — zero third-party requests):**
  - `figtree-latin-wght-normal.woff2` (weights `300..900`, upright latin subset): **`20,156` bytes (19.7 KiB)**
  - `figtree-latin-ext-wght-normal.woff2` (weights `300..900`, upright latin-ext subset, optional unicode-range fallback): **`10,280` bytes (10.0 KiB)**
  - Combined upright variable font: **`30,436` bytes (29.7 KiB)** — well under ADR-0002's 100 KB OFL font budget (italic is not needed; UI uses upright weights 400–700).
- **Tabular figures (`tnum`) verification:**
  - OpenType binary inspection of `figtree-latin-wght-normal.woff2` confirmed `tnum`, `pnum`, `zero`, `frac`, and `kern` features are present.
  - Empirical Chromium measurement in `e2e/ui-directions.spec.ts` (`24px Figtree Variable`):
    - `font-variant-numeric: tabular-nums` → `"111111"` = **`90.0 px`**, `"888888"` = **`90.0 px`** (exact `0.0 px` delta).
    - `font-variant-numeric: proportional-nums` → `"111111"` = `60.0 px`, `"888888"` = `90.0 px`.
  - Conclusion: **Figtree natively supports tabular numerals**; set rows, timers, calories, and macros stay aligned using `font-variant-numeric: tabular-nums` without needing a separate monospace fallback font.

### 2. Icons & Exercise Illustration Strategy
- **UI icons (shipped now & after refresh):** `lucide-react` (**ISC Licence**), tree-shaken named imports (`1.75–2 px` stroke). Already installed and recorded in ADR-0002.
- **Circular exercise placeholders in mocks:** Original Castiron geometric line-art movement glyphs (horizontal barbell press, overhead barbell press, cable lateral raise) authored inline for this proposal (~350–450 bytes SVG each; dedicated CC0 / Castiron app licence).
- **Openly licensed exercise-illustration options for the post-feature-complete refresh** (to be recorded in `docs/DATA_LICENSES.md` when adopted):
  1. **Castiron Movement-Pattern SVG Set (Recommended):** ~14–18 custom minimalist geometric vector glyphs keyed by `movementPattern` + `loadType` (already curated in `tools/data/curation/exercises.csv`), ~4–6 KB total gzipped, CC0 / project licence, zero third-party attribution burden, 100% catalog coverage across all 880+ exercises, crisp at any DPR and theme.
  2. **Programmatic Castiron `MuscleMap` Circular Thumbnails:** Circular crop of Castiron's existing `MuscleMap` SVG highlighting each exercise's primary/secondary muscles — `0` extra asset bytes, 100% catalog coverage.
  3. **wger / Everkinetic Vector Illustrations (`CC BY-SA 3.0 / 4.0`):** Referenced in ADR-0006 §4 as a possible post-MVP add-on. Covers ~200–300 common exercises (partial coverage of Castiron's 880+ catalog), requires per-item attribution and share-alike obligations for modified files, and adds ~1–4 MB if bundled statically.
  - **Excluded (never used, per ADR-0006 §5):** `free-exercise-db` upstream JPG photos (unverified provenance, ~84 MB), ExerciseDB (proprietary/scraped), and Hevy's proprietary illustrations.

### 3. Screenrove Hevy Reference Register
All Hevy screens below were captured **2026-10-22** on Screenrove (<https://screenrove.com/hevy>) and inspected locally in gitignored `.shots/refs/`:
- `hevy-product-feed` (2026-10-22) — <https://screenrove.com/hevy/product/hevy-product-feed> — Fixed 257 px white sidebar, `#f7f9fb` canvas, flat hairline white cards, asymmetric main feed + right profile/summary rail.
- `hevy-routine-sets` (2026-10-22) — <https://screenrove.com/hevy/flows#hevy-routine-sets> — Stacked exercise cards with drag handle, circular thumbnails, pinned note, rest timer select, `SET / KG / REPS` rows, flat grey `+ Add Set` bar, right Summary + Library rail.
- `hevy-product-routine` (2026-10-22) — <https://screenrove.com/hevy/product/hevy-product-routine> — Circular 66 px exercise rows, blue Edit CTA + grey secondary CTA, Routine Summary card with muscle figures and horizontal blue sets-per-muscle bars.
- `hevy-routine-detail-dark` (2026-10-22) — <https://screenrove.com/hevy/flows#hevy-routine-detail-dark> — Pure `#000000` dark canvas, `#161618` sidebar, `#1c1c1e` cards, white circular thumbnail discs preserved on dark cards.
- `hevy-settings-dark` (2026-10-22) — <https://screenrove.com/hevy/flows#hevy-settings-dark> — Dark sidebar active pill, bordered select, quiet hairline dividers.
- `hevy-product-exercises` (2026-10-22) — <https://screenrove.com/hevy/product/hevy-product-exercises> — Exercise header card, blue-underlined Statistics/History/How-to tabs, library search rail.
- `hevy-product-profile` (2026-10-22) — <https://screenrove.com/hevy/product/hevy-product-profile> — Statistics tabs + 12-week chart + right-rail calendar card.
- `hevy-product-routines` (2026-10-22) — <https://screenrove.com/hevy/product/hevy-product-routines> — Two-column list + right-rail action card (`New Routine`).
- `hevy-marketing-home` (2026-10-22, hero & section 2 "Log workouts") — <https://screenrove.com/hevy/marketing/hevy-marketing-home> — Mobile iOS workout logger pattern: top `Finish` CTA, 3-column `Time / Volume / Sets` strip, circular exercise thumb + blue title, rest timer line, full-row green completed sets with check buttons, `+ Add Set` bar.
- `hevy-signup` (2026-10-22) — <https://screenrove.com/hevy/flows#hevy-signup> — Laptop + phone mockup confirming green ticked sets and warm-up `W` badge treatment.

### 4. Owner Decisions & ADR-0002 Amendments (Shared by All Three Directions)
Applying **any** of the three directions updates the following accepted decisions (all other prior decisions — WB-1 calm over-target nutrition, Numbers-light mode, 44 px touch targets, Dynamic Type, reduced motion, forced-colors, WCAG 2.2 AA, zero third-party requests — stay intact):

1. **ADR-0002 §2 & 2026-12-06 Amendment (Theme):** Reverse the dark-only A1x amendment. Re-introduce Light & Dark themes with **System (default) / Light / Dark** in Settings, device-local `castiron.theme` storage key (registered for "Sign out and remove data" cleanup), a render-blocking same-origin external `/theme-init.js` boot script (no inline script, strict `script-src 'self'` preserved), dual `<meta name="theme-color">` tags updated on change, and `<meta name="color-scheme" content="light dark">`.
2. **ADR-0002 §2 (Fonts):** Move from system-only font stack to self-hosted **Figtree Variable** (`@fontsource-variable/figtree`, OFL-1.1, `20.2 KB` latin woff2, precached by Workbox). Already permitted in spirit by ADR-0002 line 80 ("or one self-hosted OFL font under 100 KB"), but `tokens.css` header comment and `docs/DATA_LICENSES.md` / `/about/licenses` must be updated to record the OFL-1.1 notice.
3. **ADR-0002 §3 (E2E axe gate):** Restore the original line-93 scope: `@axe-core/playwright` runs on primary screens in **both Light and Dark** (with zero violations at any impact level).
4. **Direction-specific note on Lavender (`#b8a6f8`):**
   - Direction 1 (`clean-sheet`) & Direction 3 (`tactile-studio`) retire lavender as a brand accent (retaining a CVD-safe violet only as `--chart-2`).
   - Direction 2 (`graphite-grid`) replaces lavender as the primary action accent with Steel Blue while keeping lavender (`#5c2ea8` light / `#c4b2ff` dark) in a restrained signature role on the Energy ring and Strength badge.

---

## Direction 1: Clean Sheet (`clean-sheet`)

**One-line summary:** Faithful Hevy grammar — cool `#f7f9fb` mist & pure white flat hairline cards in light, true `#000000` OLED dark, AA-hardened Cobalt Blue (`#0068d6`), white-ringed circular exercise glyphs, zero drop shadows.

### Rationale & Screenrove References
Clean Sheet translates Hevy's web and mobile aesthetic directly to Castiron with minimal deviation, fixing only where Hevy's `#008cff` blue fails WCAG 2.2 AA (`3.4:1` on white → darkened to `#0068d6` at `5.31:1` light and bright `#4aa3ff` with `#050a12` dark ink at `7.53:1` dark).
- **Canvas, flat hairline cards & right-rail desktop feed:** `hevy-product-feed` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-feed>), `hevy-product-routines` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-routines>).
- **Dark mode OLED contrast & white circular exercise discs:** `hevy-routine-detail-dark` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-routine-detail-dark>), `hevy-settings-dark` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-settings-dark>).
- **Mobile workout logger KPI strip, cobalt exercise title, green ticked rows & grey `+ Add Set`:** `hevy-marketing-home` (2026-10-22, <https://screenrove.com/hevy/marketing/hevy-marketing-home>), `hevy-routine-sets` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-routine-sets>), `hevy-signup` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-signup>).
- **Horizontal muscle-volume bars:** `hevy-product-routine` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-routine>).

### Token Changes (Light & Dark)
| Role | Current Dark | Clean Sheet Light | Clean Sheet Dark | Light HC / Dark HC |
|---|---|---|---|---|
| `--surface-canvas` | `#16191d` | `#f7f9fb` | `#000000` | `#ffffff` / `#000000` |
| `--surface-raised` | `#1f2328` | `#ffffff` | `#1c1c1e` | `#ffffff` / `#121316` |
| `--surface-sunken` | `#101316` | `#ffffff` | `#161618` | `#f5f7fa` / `#0a0b0d` |
| `--surface-interactive` | `#272c33` | `#f2f4f7` | `#262629` | `#eef2f6` / `#212328` |
| `--surface-selected` | `#2b2442` | `#edf5ff` | `#10243b` | `#e3f0ff` / `#0c233d` |
| `--text-primary` | `#f2f2f5` | `#191a1b` | `#f5f6f8` | `#000000` / `#ffffff` |
| `--text-secondary` | `#adb5bd` | `#535a62` | `#a1a7b0` | `#2d3339` / `#d8dee6` |
| `--text-tertiary` | `#919ba5` | `#656d76` | `#8d949e` | `#3f474f` / `#bcc5cf` |
| `--border-subtle` | `#2b3037` | `#e4e6e9` | `#2c2c2e` | `#8b949e` / `#69727c` |
| `--accent` / `--text-on-accent` | `#b8a6f8` / `#141619` | `#0068d6` / `#ffffff` | `#4aa3ff` / `#050a12` | `#004da3` / `#6eb8ff` |
| `--status-success` / `-soft` | `#4cc38a` / `#163024` | `#147a47` / `#e7f7ee` | `#42c983` / `#112b1e` | `#0b5c34` / `#66e0a2` |
| `--macro-energy` | `#b8a6f8` | `#0068d6` | `#4aa3ff` | `#004da3` / `#6eb8ff` |
| `--macro-protein` / `-carbs` / `-fat` | `#3b9aff` / `#ffd447` / `#f29157` | `#147a47` / `#9e7400` / `#9e2d15` | `#42c983` / `#ffd447` / `#f5945c` | `#0b5c34` / `#7d5b00` / `#7d1e0c` (L) · `#66e0a2` / `#ffe066` / `#ff9f6b` (D) |

- **Type scale:** Figtree Variable; `--text-base: 0.9375rem` (15 px), `--text-lg: 1.0625rem` (17 px, 600), `--text-2xl: 1.5rem` (24 px, 600).
- **Spacing & radii:** `--radius-md: 8px` (buttons/inputs), `--radius-lg: 12px` (cards), `--sidebar-w: 256px`, generous `22–24 px` desktop card padding.
- **Elevation:** `--shadow-sm: none` (flat cards separated strictly by canvas contrast and `1px` hairlines); subtle shadows reserved for popovers/sheets (`--shadow-md`, `--shadow-lg`).

### Key Shared Component Shapes
- **Cards:** Flat `12px` white (`#ffffff`) or `#1c1c1e` cards, `1px` `--border-subtle`, zero drop shadow.
- **Exercise cards:** White-disc `46px` circular movement glyph (white circle preserved on dark cards, matching `hevy-routine-detail-dark`), cobalt `--accent-text` title (`16px/600`), muted muscle subtitle, inline cobalt rest-timer row, full-width flat grey `+ Add Set` bar.
- **Set rows:** Borderless-feel cells on subtle alternating zebra rows; completed rows switch to full-row `--status-success-soft` wash with a `32×32px` solid green check inside a `44×44px` hit target.
- **List rows:** Hairline-divided rows (`min-height: 52px`), muted metadata right-aligned, subtle hover fill.
- **Buttons:** `8px` radius, `min-height: 44px`; primary solid cobalt, secondary borderless soft neutral (`#f2f4f7` / `#262629`).
- **Inputs:** `8px` radius, `1px` `--border-control` (`>= 3:1` in standard, `>= 4.5:1` in HC), crisp `3px` cobalt focus ring.
- **Tab bar & sidebar:** Mobile 5-tab bar on `--surface-raised` with `1px` top hairline; desktop `256px` sidebar (`#ffffff` light / `#161618` dark) with soft blue pill active item (`--surface-selected`).
- **Sheets & dialogs:** `16px` top radius, `--surface-overlay`, `--shadow-lg`, scrim backdrop.

### What Changes vs. Today
- Replaces dark-only slate (`#16191d`) + lavender (`#b8a6f8`) with Hevy's bright light-first `#f7f9fb`/`#ffffff` and pure-black `#000000`/`#1c1c1e` OLED dark.
- Switches system sans to Figtree Variable; removes card shadows; simplifies secondary button borders to soft neutral fills.
- Adds Hevy's 3-column workout KPI strip + circular exercise badges on mobile logger and asymmetric main + right-rail Today desktop layout.

### WCAG 2.2 AA & Increased-Contrast Audit (Clean Sheet — 468 / 468 Checks PASS)
Full automated verification via `node design-directions/check-directions-contrast.mjs` (same luminance & Machado 2009 CVD engine as `docs/design/tools/contrast.mjs`; `@media (prefers-contrast: more)` and `[data-contrast='more']` verified property-identical):

| Key Pair (Foreground / Background) | Role (Min / HC) | Light | Light HC | Dark | Dark HC |
|---|---|---:|---:|---:|---:|
| `--text-primary` / `--surface-canvas` | Text (4.5 / 7.0) | 16.51:1 | 21.00:1 | 19.42:1 | 21.00:1 |
| `--text-primary` / `--surface-raised` | Text (4.5 / 7.0) | 17.43:1 | 21.00:1 | 15.73:1 | 18.58:1 |
| `--text-secondary` / `--surface-raised` | Text (4.5 / 7.0) | 6.98:1 | 12.77:1 | 7.02:1 | 13.72:1 |
| `--text-tertiary` / `--surface-raised` | Text (4.5 / 7.0) | 5.25:1 | 9.44:1 | 5.56:1 | 10.64:1 |
| `--text-on-accent` / `--accent` | Text (4.5 / 7.0) | 5.31:1 | 8.11:1 | 7.53:1 | 9.96:1 |
| `--accent-text` / `--surface-raised` | Text (4.5 / 7.0) | 6.18:1 | 9.39:1 | 8.18:1 | 11.00:1 |
| `--accent` / `--surface-raised` | UI (3.0 / 4.5) | 5.31:1 | 8.11:1 | 6.46:1 | 8.81:1 |
| `--border-control` / `--surface-raised` | UI (3.0 / 4.5) | 3.73:1 | 9.44:1 | 4.56:1 | 11.54:1 |
| `--focus-ring` / `--surface-raised` | UI (3.0 / 4.5) | 5.57:1 | 8.89:1 | 7.84:1 | 11.00:1 |
| `--text-on-status` / `--status-success` | Text (4.5 / 7.0) | 5.38:1 | 8.09:1 | 9.37:1 | 12.75:1 |
| `--status-success-text` / `-soft` | Text (4.5 / 7.0) | 6.61:1 | 8.68:1 | 8.77:1 | 10.26:1 |
| `--text-on-status` / `--status-danger` | Text (4.5 / 7.0) | 5.62:1 | 8.11:1 | 7.87:1 | 10.28:1 |
| `--nutrition-over-text` / `--surface-raised` | Text (4.5 / 7.0) | 8.60:1 | 12.77:1 | 9.87:1 | 14.35:1 |
| `--macro-carbs` / `--surface-raised` (worst macro UI) | UI (3.0 / 4.5) | 4.24:1 | 6.23:1 | 11.96:1 | 14.25:1 |
| `--chart-1..6` min vs `--surface-raised` | Chart (3.0 / 4.5) | 4.24:1 | 6.23:1 | 5.88:1 | 7.26:1 |
| `--muscle-0..4` min adjacent / span | Ramp (1.5 / 3.0) | 1.53 / 9.69 | 1.57 / 9.60 | 1.56 / 8.41 | 1.57 / 9.07 |
| **CVD Chart 1–6 (min protan / deutan ΔE76)** | `>= 10.0` | **17.2 / 12.3** | **15.5 / 10.9** | **18.9 / 23.0** | **18.1 / 20.6** |
| **CVD Core Macros (min protan / deutan ΔE76)** | `>= 10.0` | **18.4 / 18.3** | **15.0 / 15.3** | **12.5 / 26.8** | **17.4 / 21.6** |

---

## Direction 2: Graphite Grid (`graphite-grid`) — Recommended

**One-line summary:** Precision Castiron–Hevy hybrid — cool mineral `#f3f5f8` light & anti-smear `#0e1116` deep slate dark, crisp 10 px structural cards with framed sweaty-hand numeric cells, Steel Blue actions + quiet Castiron Lavender signature on Energy/Strength, tighter mobile density.

### Rationale & Screenrove References
Graphite Grid keeps Hevy's calm layout grammar and scannable data hierarchy while refining three practical points for heavy daily strength + nutrition use:
1. **Anti-smear dark canvas (`#0e1116` vs `#000000`):** Pure black OLED canvases cause purple/grey smearing when scrolling dense set tables on iPhone; `#0e1116` over `#171b22` cards stays deep and calm with zero scroll smear.
2. **Sweaty-hand tap affordances on numeric cells:** Where Hevy's mobile logger uses borderless floating numbers on white (`hevy-marketing-home`), Graphite Grid gives each editable `kg`, `Reps`, and `RIR` cell a subtle recessed well (`--surface-sunken` + `1px` `--border-subtle`) so lifters immediately see every tappable cell mid-set.
3. **Brand continuity without accent overload:** Primary actions use restrained Steel Blue (`#1463c8` / `#5ca4ff`), while Castiron's signature lavender is preserved only as a quiet secondary accent on the Energy Ring and Strength Score tier pill — never dominating chrome or buttons.

Screenrove references used:
- **Card hierarchy & exercise header rhythm:** `hevy-routine-sets` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-routine-sets>), `hevy-product-routine` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-routine>).
- **Mobile 3-column KPI strip & completed-set cadence:** `hevy-marketing-home` (2026-10-22, <https://screenrove.com/hevy/marketing/hevy-marketing-home>), `hevy-signup` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-signup>).
- **Desktop sidebar + right companion rail:** `hevy-product-feed` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-feed>), `hevy-product-profile` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-profile>), `hevy-settings-dark` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-settings-dark>).

### Token Changes (Light & Dark)
| Role | Current Dark | Graphite Grid Light | Graphite Grid Dark | Light HC / Dark HC |
|---|---|---|---|---|
| `--surface-canvas` | `#16191d` | `#f3f5f8` | `#0e1116` | `#ffffff` / `#07090d` |
| `--surface-raised` | `#1f2328` | `#ffffff` | `#171b22` | `#ffffff` / `#11151c` |
| `--surface-sunken` | `#101316` | `#eaedf2` | `#12161c` | `#f0f3f7` / `#0b0e13` |
| `--surface-interactive` | `#272c33` | `#edf0f5` | `#212733` | `#e8edf4` / `#1e2531` |
| `--surface-selected` | `#2b2442` | `#e8f0fc` | `#162842` | `#dfecfd` / `#102542` |
| `--text-primary` | `#f2f2f5` | `#14181f` | `#f1f4f8` | `#000000` / `#ffffff` |
| `--text-secondary` | `#adb5bd` | `#4a5360` | `#a5b0be` | `#28303a` / `#d7dfe9` |
| `--text-tertiary` | `#919ba5` | `#5d6775` | `#8c98a8` | `#3a4452` / `#bbc6d4` |
| `--border-subtle` | `#2b3037` | `#dde2e9` | `#262e3a` | `#828d9c` / `#667282` |
| `--accent` / `--text-on-accent` | `#b8a6f8` / `#141619` | `#1463c8` / `#ffffff` | `#5ca4ff` / `#070c14` | `#0b4a9e` / `#73b6ff` |
| `--status-success` / `-soft` | `#4cc38a` / `#163024` | `#13794c` / `#e6f6ee` | `#45c78b` / `#132c22` | `#0b5c37` / `#66e0a4` |
| `--macro-energy` *(quiet lavender)* | `#b8a6f8` | `#5c2ea8` | `#c4b2ff` | `#371073` / `#d4c6ff` |
| `--macro-protein` / `-carbs` / `-fat` | `#3b9aff` / `#ffd447` / `#f29157` | `#1463c8` / `#9e7400` / `#9e2f16` | `#3b9aff` / `#ffd447` / `#f29157` | `#0b4a9e` / `#7d5b00` / `#7d1e0c` (L) · `#4ca6ff` / `#ffe066` / `#ff9e6b` (D) |

- **Type scale:** Figtree Variable with tighter display tracking (`-0.025em` on headings and bold `700` KPI figures), `11px/700` uppercase `0.06em`-tracked micro-headers on KPI strips & set columns.
- **Spacing & radii:** `--radius-md: 8px`, `--radius-lg: 10px` (architectural cards), `--sidebar-w: 248px`, `18–20 px` desktop card padding and tighter `10 px` mobile card gaps so more sets fit above the fold.
- **Elevation:** Minimal crisp `--shadow-sm: 0 1px 2px rgba(14, 17, 22, 0.04)` in light, `0 1px 2px rgba(0, 0, 0, 0.35)` in dark, relying primarily on crisp `1px` borders and tonal header bands.

### Key Shared Component Shapes
- **Cards:** `10px` radius, `1px` `--border-subtle`, optional recessed `--surface-sunken` header band separating title metadata from dense content.
- **Exercise cards:** Recessed tonal header bar containing a theme-matched `40px` circular movement glyph (`--surface-raised` disc with `1px` border), bold `--text-primary` title (highest contrast on gym lighting), boxed 3-KPI strip with vertical hairlines above, bordered `+ Add Set` footer.
- **Set rows:** Framed `44px`-high inset numeric wells (`6px` radius) for weight/reps/RIR; completed rows carry a `3px` emerald left accent bar + soft `--status-success-soft` wash + crisp white/raised cells so checked values pop without harsh neon glare.
- **List rows:** Compact `52px` rows with clear tabular subtotals and subtle hairline dividers.
- **Buttons:** `8px` radius, `44px` min height; Steel Blue primary, subtle `1px`-bordered interactive secondary (`#edf0f5` / `#212733`).
- **Inputs:** `6px–8px` radius, `--surface-sunken` inset fill, `--border-control` outline, `3px` Steel Blue focus ring.
- **Tab bar & sidebar:** Recessed `248px` sidebar (`#eaedf2` light / `#12161c` dark) with a `3px` left Steel Blue accent bar on the active nav item; desktop Today puts a compact inline 1-row Quick Actions toolbar directly below the heading (reclaiming vertical space in the right rail for Body Weight & Strength).
- **Sheets & dialogs:** `14px` top radius, crisp `1px` `--border-default`, subtle elevation shadow.

### What Changes vs. Today
- Refines Castiron's slate palette into a cohesive Light + anti-smear Dark pair, moves actions to Steel Blue while keeping Castiron's forged-plate mark and quiet lavender signature on Energy/Strength.
- Replaces bulky 2×3 quick-action button blocks on desktop Today with a single slim toolbar and asymmetric main + right-rail summary cards.
- Upgrades the workout logger with a boxed 3-KPI strip, circular movement glyphs, and tonal exercise headers while tightening mobile vertical rhythm without reducing 44 px tap areas.

### WCAG 2.2 AA & Increased-Contrast Audit (Graphite Grid — 468 / 468 Checks PASS)
| Key Pair (Foreground / Background) | Role (Min / HC) | Light | Light HC | Dark | Dark HC |
|---|---|---:|---:|---:|---:|
| `--text-primary` / `--surface-canvas` | Text (4.5 / 7.0) | 16.29:1 | 21.00:1 | 17.14:1 | 19.93:1 |
| `--text-primary` / `--surface-raised` | Text (4.5 / 7.0) | 17.79:1 | 21.00:1 | 15.65:1 | 18.29:1 |
| `--text-secondary` / `--surface-raised` | Text (4.5 / 7.0) | 7.79:1 | 13.34:1 | 7.85:1 | 13.61:1 |
| `--text-tertiary` / `--surface-raised` | Text (4.5 / 7.0) | 5.73:1 | 9.87:1 | 5.90:1 | 10.58:1 |
| `--text-on-accent` / `--accent` | Text (4.5 / 7.0) | 5.76:1 | 8.44:1 | 7.66:1 | 9.86:1 |
| `--accent-text` / `--surface-raised` | Text (4.5 / 7.0) | 6.81:1 | 9.60:1 | 8.46:1 | 10.70:1 |
| `--accent` / `--surface-raised` | UI (3.0 / 4.5) | 5.76:1 | 8.44:1 | 6.75:1 | 8.59:1 |
| `--border-control` / `--surface-raised` | UI (3.0 / 4.5) | 4.06:1 | 9.87:1 | 4.68:1 | 11.37:1 |
| `--focus-ring` / `--surface-raised` | UI (3.0 / 4.5) | 5.76:1 | 8.94:1 | 7.99:1 | 10.70:1 |
| `--text-on-status` / `--status-success` | Text (4.5 / 7.0) | 5.43:1 | 8.08:1 | 9.14:1 | 12.76:1 |
| `--status-success-text` / `-soft` | Text (4.5 / 7.0) | 6.55:1 | 8.84:1 | 8.61:1 | 10.23:1 |
| `--text-on-status` / `--status-danger` | Text (4.5 / 7.0) | 5.63:1 | 8.24:1 | 7.82:1 | 10.28:1 |
| `--nutrition-over-text` / `--surface-raised` | Text (4.5 / 7.0) | 9.13:1 | 13.34:1 | 10.20:1 | 14.27:1 |
| `--macro-energy` / `--surface-raised` *(lavender)* | UI (3.0 / 4.5) | 8.71:1 | 14.15:1 | 9.17:1 | 11.61:1 |
| `--macro-carbs` / `--surface-raised` (worst macro UI) | UI (3.0 / 4.5) | 4.24:1 | 6.23:1 | 12.14:1 | 14.03:1 |
| `--chart-1..6` min vs `--surface-raised` | Chart (3.0 / 4.5) | 4.24:1 | 6.23:1 | 5.96:1 | 7.15:1 |
| `--muscle-0..4` min adjacent / span | Ramp (1.5 / 3.0) | 1.56 / 9.93 | 1.50 / 8.32 | 1.58 / 8.04 | 1.57 / 8.93 |
| **CVD Chart 1–6 (min protan / deutan ΔE76)** | `>= 10.0` | **14.7 / 10.1** | **17.7 / 13.0** | **19.9 / 24.7** | **18.1 / 18.9** |
| **CVD Core Macros (min protan / deutan ΔE76)** | `>= 10.0` | **14.7 / 10.1** | **17.7 / 14.4** | **19.9 / 26.8** | **24.2 / 21.9** |

---

## Direction 3: Tactile Studio (`tactile-studio`)

**One-line summary:** Warm editorial Hevy journal — warm alabaster `#f8f7f4` light & warm obsidian `#111110` dark, deep athletic Teal-Slate (`#0f6e6e` / `#3ec4bd`), 16 px cards + full-pill controls, open Hevy-iOS mobile logger sections, soft ambient elevation.

### Rationale & Screenrove References
Tactile Studio interprets Hevy's calm minimalism through a warmer, wellbeing-first lens. Replacing cool icy greys and corporate blue with warm alabaster stone, warm obsidian charcoal, and deep athletic teal makes Castiron's Food Diary and WB-1 non-judgemental nutrition experience feel noticeably calmer and more human, while preserving Hevy's open full-bleed mobile workout-logger flow (`hevy-marketing-home`) and right-rail desktop layout (`hevy-product-feed`).
- **Open continuous mobile logger flow:** `hevy-marketing-home` (2026-10-22, <https://screenrove.com/hevy/marketing/hevy-marketing-home>), `hevy-signup` (2026-10-22, <https://screenrove.com/hevy/flows#hevy-signup>).
- **Desktop sidebar, airy cards & right-rail summary:** `hevy-product-feed` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-feed>), `hevy-product-routine` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-routine>), `hevy-product-exercises` (2026-10-22, <https://screenrove.com/hevy/product/hevy-product-exercises>).

### Token Changes (Light & Dark)
| Role | Current Dark | Tactile Studio Light | Tactile Studio Dark | Light HC / Dark HC |
|---|---|---|---|---|
| `--surface-canvas` | `#16191d` | `#f8f7f4` | `#111110` | `#ffffff` / `#090908` |
| `--surface-raised` | `#1f2328` | `#ffffff` | `#1b1b19` | `#ffffff` / `#141412` |
| `--surface-sunken` | `#101316` | `#f2f0ea` | `#161614` | `#f5f3ee` / `#0e0e0d` |
| `--surface-interactive` | `#272c33` | `#f1efe9` | `#262522` | `#eeece6` / `#23221f` |
| `--surface-selected` | `#2b2442` | `#e6f4f3` | `#142c2b` | `#dcf0ef` / `#0e2c2b` |
| `--text-primary` | `#f2f2f5` | `#1a1917` | `#f5f4f0` | `#000000` / `#ffffff` |
| `--text-secondary` | `#adb5bd` | `#57534d` | `#b0aca4` | `#302d29` / `#dedad2` |
| `--text-tertiary` | `#919ba5` | `#6a655e` | `#969188` | `#423f3a` / `#c4bfb5` |
| `--border-subtle` | `#2b3037` | `#e6e3dc` | `#2d2c28` | `#8c877e` / `#706c64` |
| `--accent` / `--text-on-accent` | `#b8a6f8` / `#141619` | `#0f6e6e` / `#ffffff` | `#3ec4bd` / `#081212` | `#075454` / `#5ee0d9` |
| `--status-success` / `-soft` | `#4cc38a` / `#163024` | `#227648` / `#e8f5ed` | `#52cc8a` / `#152e21` | `#115c33` / `#6ce0a2` |
| `--macro-energy` | `#b8a6f8` | `#0f6e6e` | `#3ec4bd` | `#075454` / `#5ee0d9` |
| `--macro-protein` / `-carbs` / `-fat` | `#3b9aff` / `#ffd447` / `#f29157` | `#1b65b8` / `#9e7400` / `#9e2f16` | `#5ea9ff` / `#ffd447` / `#f2925a` | `#0c4b9c` / `#7d5b00` / `#7d1e0c` (L) · `#78baff` / `#ffe066` / `#ff9f6b` (D) |

- **Type scale:** Airy Figtree Variable (`--text-xl: 1.4375rem`, `--text-2xl: 1.625rem`), sentence-case set-table column labels (`Set`, `Previous`, `kg`, `Reps`, `RIR`) for a softer editorial tone.
- **Spacing & radii:** Generous `--radius-lg: 16px` cards, `--radius-md: 12px` controls, `9999px` full-pill primary/secondary buttons, nav pills, rest chips, and `+ Add Set` buttons; `--sidebar-w: 260px`.
- **Elevation:** Soft warm ambient shadows (`--shadow-sm: 0 1px 3px rgba(24, 22, 18, 0.05)` light / `rgba(0,0,0,0.35)` dark).

### Key Shared Component Shapes
- **Cards:** Warm `16px` rounded surfaces with `1px` warm hairline borders and soft ambient lift.
- **Exercise cards (mobile logger):** Unboxed full-bleed sections on one continuous surface separated by warm `1px` dividers (closest to Hevy's iOS mobile app canvas), `44px` soft teal-tinted circular glyphs, bold `--text-primary` title, pill-shaped `Rest Timer` chip, pill `+ Add Set` button.
- **Set rows:** `12px` rounded rows with sentence-case headers, generous padding, and `10px` rounded-square emerald completion checks.
- **List rows:** Airy `54px` rows with warm hairline separators and pill trailing controls.
- **Buttons:** Full-pill (`9999px`) `44px` buttons — deep teal primary, borderless warm stone (`#f1efe9` / `#262522`) secondary.
- **Inputs:** `12px` radius, warm `--border-control` outline, `3px` teal focus ring.
- **Tab bar & sidebar:** Warm `260px` sidebar (`#ffffff` light / `#1b1b19` dark) with full-pill active navigation item (`--surface-selected`); mobile bottom tab bar with warm surface and teal active icon/label.
- **Sheets & dialogs:** `22px` top radius, `--surface-overlay`, soft ambient `--shadow-lg`.

### What Changes vs. Today
- Shifts from cool dark slate + lavender to warm stone/obsidian + deep athletic teal with full-pill controls and generous `16px` card geometry.
- Removes nested card boxes inside the mobile workout logger in favour of open full-bleed exercise sections with hairline dividers.
- Slightly lower vertical density on mobile (~1 fewer set row above the fold than Graphite Grid) in exchange for maximal visual calm.

### WCAG 2.2 AA & Increased-Contrast Audit (Tactile Studio — 468 / 468 Checks PASS)
| Key Pair (Foreground / Background) | Role (Min / HC) | Light | Light HC | Dark | Dark HC |
|---|---|---:|---:|---:|---:|
| `--text-primary` / `--surface-canvas` | Text (4.5 / 7.0) | 16.40:1 | 21.00:1 | 17.17:1 | 19.92:1 |
| `--text-primary` / `--surface-raised` | Text (4.5 / 7.0) | 17.57:1 | 21.00:1 | 15.67:1 | 18.44:1 |
| `--text-secondary` / `--surface-raised` | Text (4.5 / 7.0) | 7.64:1 | 13.70:1 | 7.63:1 | 13.23:1 |
| `--text-tertiary` / `--surface-raised` | Text (4.5 / 7.0) | 5.78:1 | 10.48:1 | 5.51:1 | 10.07:1 |
| `--text-on-accent` / `--accent` | Text (4.5 / 7.0) | 6.04:1 | 8.73:1 | 8.90:1 | 13.14:1 |
| `--accent-text` / `--surface-raised` | Text (4.5 / 7.0) | 7.56:1 | 10.07:1 | 10.32:1 | 13.85:1 |
| `--accent` / `--surface-raised` | UI (3.0 / 4.5) | 6.04:1 | 8.73:1 | 8.08:1 | 11.54:1 |
| `--border-control` / `--surface-raised` | UI (3.0 / 4.5) | 4.38:1 | 10.48:1 | 4.27:1 | 10.96:1 |
| `--focus-ring` / `--surface-raised` | UI (3.0 / 4.5) | 6.30:1 | 9.38:1 | 10.20:1 | 13.88:1 |
| `--text-on-status` / `--status-success` | Text (4.5 / 7.0) | 5.60:1 | 8.07:1 | 9.77:1 | 12.82:1 |
| `--status-success-text` / `-soft` | Text (4.5 / 7.0) | 6.93:1 | 8.77:1 | 8.79:1 | 10.21:1 |
| `--text-on-status` / `--status-danger` | Text (4.5 / 7.0) | 5.63:1 | 8.24:1 | 7.91:1 | 10.28:1 |
| `--nutrition-over-text` / `--surface-raised` | Text (4.5 / 7.0) | 9.37:1 | 13.70:1 | 9.43:1 | 13.88:1 |
| `--macro-carbs` / `--surface-raised` (worst macro UI) | UI (3.0 / 4.5) | 4.24:1 | 6.23:1 | 12.12:1 | 14.15:1 |
| `--chart-1..6` min vs `--surface-raised` | Chart (3.0 / 4.5) | 4.21:1 | 6.23:1 | 5.96:1 | 7.21:1 |
| `--muscle-0..4` min adjacent / span | Ramp (1.5 / 3.0) | 1.53 / 9.01 | 1.52 / 8.41 | 1.53 / 8.44 | 1.52 / 9.17 |
| **CVD Chart 1–6 (min protan / deutan ΔE76)** | `>= 10.0` | **19.1 / 13.3** | **17.8 / 14.4** | **12.6 / 16.7** | **15.1 / 15.0** |
| **CVD Core Macros (min protan / deutan ΔE76)** | `>= 10.0` | **30.0 / 18.3** | **26.1 / 15.3** | **40.9 / 27.7** | **33.8 / 21.6** |

---

## Implementation Hour Estimates (Post-Feature-Complete)

Estimates assume the app is feature-complete and merged, and include strict CSP preservation, zero bundle-cap regression, and full Light/Dark/HC verification.

| Workstream | Direction 1: Clean Sheet | Direction 2: Graphite Grid *(Rec.)* | Direction 3: Tactile Studio | Notes |
|---|---:|---:|---:|---|
| **1. Theme mechanism (shared)** | 7–9 h | 7–9 h | 7–9 h | Light/Dark + HC token structure, Settings System/Light/Dark control, `castiron.theme` device-key registration & wipe-on-sign-out, render-blocking external `/theme-init.js` (no inline script under strict CSP), dual/dynamic `<meta name="theme-color">` & `color-scheme`, `ChartContainer` uPlot redraw listener on theme/contrast change (`MutationObserver` + `matchMedia`). |
| **2. Font self-hosting** | 2–3 h | 2–3 h | 2–3 h | Self-host `@fontsource-variable/figtree` latin woff2 (`20.2 KB`), Workbox precache rule, `@font-face` + `-apple-system-body` Dynamic Type restatement in `tokens.css`, `DATA_LICENSES.md` + `/about/licenses` OFL-1.1 entry, LCP & bundle-guard verification. |
| **3. Token & component changes** | 6–7 h | 7–9 h | 8–10 h | `docs/design/tokens.css` & `apps/web/src/ui/tokens.css`, extend `contrast.mjs` & `tokens.contrast.test.ts` for 4 theme states, `Card`, `Button`, `Input`, `Switch`, `Progress`, `Tabs`, `Sheet`, `BrandMark` polish. Direction 2 adds tonal card header variant & framed inset numeric cells; Direction 3 adds full-pill control sizing & open-section logger borders. |
| **4. Layout changes** | 6–8 h | 8–10 h | 8–10 h | Workout Logger sticky 3-KPI strip + circular movement-pattern SVG glyph component (~14 glyphs) + Hevy-style set-row presentation; Desktop Today asymmetric main + right companion rail (Direction 2 also builds compact inline desktop Quick Actions toolbar); responsive reflow verification at 320–1440 px (`setrow-reflow.mjs`). |
| **5. Test & axe updates (both themes)** | 5–6 h | 5–6 h | 5–6 h | Extend E2E axe suite to run primary routes in both Light & Dark, add `theme-init.js` no-flash + CSP + `ChartContainer` theme-switch unit/E2E tests, verify forced-colors & `prefers-contrast: more`. |
| **6. Review & polish round** | 3–4 h | 3–4 h | 3–4 h | Cross-screen visual QA at 390×844 & 1440×900 in Light/Dark/HC (including WebKit/Safari check), ADR-0002 amendment doc, fix pass. |
| **Total** | **29–37 h** | **32–41 h** | **33–42 h** | ~4–5 focused engineering days post-feature-complete. |

---

## Recommendation

**Recommended direction: Direction 2 — Graphite Grid (`graphite-grid`).**

Why it wins for Castiron:
1. **Best gym-floor usability:** Clearly framed `44 px` numeric wells on set rows make weight/reps/RIR taps unmistakable mid-workout, and tighter vertical cadence fits more sets above the fold on a 390×844 iPhone without compromising any touch target.
2. **Better dark mode on iPhone OLEDs:** Deep slate-black (`#0e1116` canvas / `#171b22` cards) avoids the black-smear ghosting of `#000000` when scrolling dense tables while staying crisp and calm.
3. **Strongest Castiron identity within Hevy's grammar:** Rather than copying Hevy's bright blue verbatim or abandoning Castiron's heritage completely, Graphite Grid leads with layout, Figtree typography, and architectural clarity — using restrained Steel Blue for controls while keeping Castiron's lavender in a subtle, non-dominant role on the Energy Ring and Strength badge.
4. **Best desktop efficiency:** Moving quick actions into a slim top toolbar below the Today heading frees the right companion rail for Body Weight and Strength & Sets above the fold at 1440×900.

When to choose an alternative:
- Pick **Direction 1 (Clean Sheet)** if maximal visual familiarity with Hevy (pure white / pure `#000000` black, flat zero-shadow cards, cobalt blue) and saving ~3–4 hours of component polish is the top priority.
- Pick **Direction 3 (Tactile Studio)** if you want Castiron to feel distinctly warmer and more editorial/journal-like — especially appealing if daily nutrition & wellbeing tracking is the dominant feel you want to project.

---

## Lavender revision (Kavin's pick, 2026-12-08)

Kavin selected **Direction 2: Graphite Grid** with **Castiron's lavender** as the action accent instead of Steel Blue (`slug: graphite-lavender`, leaving the three original directions unchanged). All structural identity from Graphite Grid stays verbatim: cool mineral light theme (`#f3f5f8` / `#ffffff`), anti-smear deep blue-black dark theme (`#0e1116` / `#171b22`), Figtree Variable typography, recessed `248 px` sidebar with `3 px` left active bar, inline desktop quick-action toolbar, tonal exercise headers, framed `44 px` numeric wells, and tighter mobile set-row density. The ~14 movement-pattern exercise glyphs are confirmed as a separate production task.

### What Changed Against Graphite Grid & Why
1. **Action accent family → Castiron Lavender:**
   - **Dark** restores Castiron's exact signature `#b8a6f8` (`--accent`), `#cabcfc` (`--accent-hover` & `--accent-text`), `#9f89f2` (`--accent-pressed`), `#090712` (`--text-on-accent`), `#241d3d` (`--accent-soft`), `#231d3b` (`--surface-selected`), and `#c4b5fd` (`--focus-ring`).
   - **Light** introduces an AA-hardened deep royal lavender `#6046b8` (`6.85:1` with `#ffffff`, `6.27:1` against `#f3f5f8`), paired with `#5138a6` hover, `#432c91` pressed, `#543ba8` text, `#f0ecfc` soft tint, and `#ede8fb` selected row/nav fill.
2. **Resolving the Energy Ring & Strength Tier Pill collision → Cool Teal (`#0c877c` / `#2fd4a5`):**
   - In Graphite Grid, lavender was the quiet secondary colour for `--macro-energy` (Energy ring) and the Strength Score tier pill while Steel Blue handled primary actions. Once lavender becomes the primary action accent across buttons, active nav, links, and `--chart-1`, leaving Energy and Strength lavender would blur data meters into interactive controls and weaken lavender-vs-blue macro separation.
   - Moving `--macro-energy` (and the Strength tier pill) to **Cool Teal** (`#0c877c` light / `#066960` light HC; `#2fd4a5` dark / `#40e0b2` dark HC) keeps Energy visually distinct from Lavender controls and Cobalt Protein (`#196fd4` / `#3b9aff`), pairs naturally with cool mineral surfaces, and strengthens Machado CVD separation across all four core macros (`minP >= 23.7`, `minD >= 15.3`).
3. **Charts & Muscle Map series swap:**
   - `--chart-1` (primary trend / weight EWMA sparkline) becomes **Lavender** (`#542ba6` light, `#391378` light HC, `#b8a6f8` dark, `#c8b8ff` dark HC) and `--chart-2` swaps to **Cobalt Blue** (`#196fd4` light, `#0b4ea3` light HC, `#3b9aff` dark, `#4ca6ff` dark HC). Light `--chart-6` deepens slightly (`#434c57` / `#2f3740` HC) to keep `>= 14.5 ΔE` separation from Cool Teal `--chart-3` under deutanopia.
   - `--muscle-0..4` shifts from Steel Blue to a 5-step **Lavender ramp** (`#cbc7dc` → `#230e66` light; `#434057` → `#ebe5ff` dark) matching the lavender 7-day sets bars.
   - `--status-info` remains semantic blue (`#1463c8` light / `#5ca4ff` dark, mirroring Castiron's current `tokens.css`) so informational banners never masquerade as brand actions.

### Token Table (`graphite-lavender` vs. `graphite-grid`)
*(All unchanged neutral surface, text, border, status-success/warning/danger, nutrition-over, carbs, fat, fiber, water, typography, spacing, and radius tokens match Graphite Grid verbatim; see `apps/web/public/design-directions/graphite-lavender.css`.)*

| Token | Graphite Grid (L / D) | Graphite Lavender Light | Graphite Lavender Light HC | Graphite Lavender Dark | Graphite Lavender Dark HC |
|---|---|---|---|---|---|
| `--surface-selected` | `#e8f0fc` / `#162842` | `#ede8fb` | `#eae3fc` | `#231d3b` | `#261d45` |
| `--focus-ring` | `#1463c8` / `#74b4ff` | `#6046b8` | `#442899` | `#c4b5fd` | `#d6ccff` |
| `--accent` | `#1463c8` / `#5ca4ff` | `#6046b8` | `#442899` | `#b8a6f8` | `#c8b8ff` |
| `--accent-hover` | `#1053ab` / `#7ab6ff` | `#5138a6` | `#361e80` | `#cabcfc` | `#dcd1ff` |
| `--accent-pressed` | `#0d458f` / `#3f91fa` | `#432c91` | `#2a1669` | `#9f89f2` | `#b49eff` |
| `--accent-soft` | `#e7f0fd` / `#152740` | `#f0ecfc` | `#eae3fc` | `#241d3d` | `#261d45` |
| `--accent-text` | `#1058b5` / `#7fb9ff` | `#543ba8` | `#3d228c` | `#cabcfc` | `#ddd4ff` |
| `--text-on-accent` | `#ffffff` / `#070c14` | `#ffffff` | `#ffffff` | `#090712` | `#000000` |
| `--macro-energy` | `#5c2ea8` / `#c4b2ff` | `#0c877c` | `#066960` | `#2fd4a5` | `#40e0b2` |
| `--macro-energy-soft` | `#f1edfc` / `#26203d` | `#e4f5f3` | `#dff4f1` | `#102e28` | `#0c2f28` |
| `--macro-energy-text` | `#4d2491` / `#d4c6ff` | `#07635b` | `#044f48` | `#5ee6be` | `#7ef2d0` |
| `--macro-protein` | `#1463c8` / `#3b9aff` | `#196fd4` | `#0b4ea3` | `#3b9aff` | `#4ca6ff` |
| `--chart-1` | `#1463c8` / `#3b9aff` | `#542ba6` | `#391378` | `#b8a6f8` | `#c8b8ff` |
| `--chart-2` | `#5c2ea8` / `#c4b2ff` | `#196fd4` | `#0b4ea3` | `#3b9aff` | `#4ca6ff` |
| `--chart-3` | `#0f886b` / `#2fd498` | `#0c877c` | `#066960` | `#2fd4a5` | `#40e0b2` |
| `--chart-6` | `#677280` / `#99a5b4` | `#434c57` | `#2f3740` | `#99a5b4` | `#a3b1c2` |
| `--muscle-0..4` | Steel Blue ramp | `#cbc7dc` → `#230e66` | `#beb9d4` → `#140645` | `#434057` → `#ebe5ff` | `#3c3952` → `#ede8ff` |

### Audit Results (`graphite-lavender` — 468 / 468 Checks PASS)
Verified via `node design-directions/check-directions-contrast.mjs` (`@media (prefers-contrast: more)` and `[data-contrast='more']` property-identical across Light and Dark) and Playwright Chromium (`e2e/ui-directions.spec.ts --grep "graphite-lavender"` → **0 axe-core violations, 0 console/CSP errors, 0 third-party requests** across Light and Dark):

| Key Pair (Foreground / Background) | Role (Min / HC) | Light | Light HC | Dark | Dark HC |
|---|---|---:|---:|---:|---:|
| `--text-primary` / `--surface-canvas` | Text (4.5 / 7.0) | 16.29:1 | 21.00:1 | 17.14:1 | 19.93:1 |
| `--text-primary` / `--surface-selected` | Text (4.5 / 7.0) | 14.86:1 | 16.89:1 | 14.53:1 | 15.62:1 |
| `--text-on-accent` / `--accent` | Text (4.5 / 7.0) | 6.85:1 | 10.45:1 | 9.37:1 | 11.76:1 |
| `--text-on-accent` / `--accent-hover` | Text (4.5 / 7.0) | 8.52:1 | 12.69:1 | 11.53:1 | 14.61:1 |
| `--text-on-accent` / `--accent-pressed` | Text (4.5 / 7.0) | 10.46:1 | 14.82:1 | 6.98:1 | 9.28:1 |
| `--accent-text` / `--surface-raised` | Text (4.5 / 7.0) | 8.18:1 | 11.63:1 | 9.96:1 | 13.01:1 |
| `--accent-text` / `--surface-selected` | Text (4.5 / 7.0) | 6.83:1 | 9.35:1 | 9.24:1 | 11.11:1 |
| `--accent` / `--surface-canvas` | UI (3.0 / 4.5) | 6.27:1 | 10.45:1 | 8.87:1 | 11.15:1 |
| `--accent` / `--surface-raised` | UI (3.0 / 4.5) | 6.85:1 | 10.45:1 | 8.10:1 | 10.24:1 |
| `--focus-ring` / `--surface-raised` | UI (3.0 / 4.5) | 6.85:1 | 10.45:1 | 9.35:1 | 12.14:1 |
| `--macro-energy-text` / `--surface-raised` *(teal)* | Text (4.5 / 7.0) | 7.13:1 | 9.47:1 | 11.13:1 | 13.50:1 |
| `--macro-energy` / `--surface-raised` *(teal)* | UI (3.0 / 4.5) | 4.40:1 | 6.57:1 | 9.11:1 | 10.91:1 |
| `--chart-1..6` min vs `--surface-raised` | Chart (3.0 / 4.5) | 4.24:1 | 6.23:1 | 5.96:1 | 7.15:1 |
| `--muscle-0..4` min adjacent / span | Ramp (1.5 / 3.0) | 1.52 / 9.61 | 1.55 / 9.70 | 1.52 / 8.15 | 1.58 / 9.26 |
| **CVD Chart 1–6 (min protan / deutan ΔE76)** | `>= 10.0` | **20.2 / 15.4** | **18.1 / 14.5** | **14.1 / 18.7** | **16.3 / 19.0** |
| **CVD Core Macros (min protan / deutan ΔE76)** | `>= 10.0` | **30.0 / 18.3** | **26.1 / 15.3** | **27.1 / 26.8** | **23.7 / 21.9** |

### Impact on Implementation Hours (vs. Graphite Grid `32–41 h`)
- **Accent revision delta (`Steel Blue` → `Castiron Lavender`): `0 h`.** Every CSS custom property, HC parity block, and CVD pair drops straight into the exact same token/component architecture with zero extra engineering work.
- **Splitting out the ~14 movement-pattern glyphs:** The original `32–41 h` Graphite Grid estimate included ~2–3 h inside Workstream 4 (Layout changes) to draw and wire the ~14 movement-pattern SVGs. Because Kavin confirmed those glyphs are a **separate production task**, applying the core `graphite-lavender` UI refresh (with circular placeholder/monogram slots ready for the glyph component) takes **`30–38 h`** (`32–41 h` total when the separate ~2–3 h glyph task is included).

### Exact Screenshot Paths (`graphite-lavender`, gitignored)
- Mobile Today (390×844, real app):
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/today-light.png`
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/today-dark.png`
- Mobile Workout Logger (390×844, Hevy-layout mock):
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/logger-light.png`
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/logger-dark.png`
- Mobile Food Diary (390×844, real app):
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/diary-light.png`
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/diary-dark.png`
- Desktop Today (1440×900, Hevy-layout mock):
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/desktop-light.png`
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/desktop-dark.png`
- Contact sheet & combined index:
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/contact-sheet.png`
  - `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/index.html`

---

## Worker Hand-Off Note

- **Outcome:** Succeeded. Designed and verified 3 Hevy-based visual directions in Light & Dark (+ Light HC & Dark HC), captured all 28 screenshots (4 before + 24 direction), generated 3 contact-sheet PNGs and `.shots/directions/index.html`, and wrote this proposal.
- **Files changed/added on throwaway branch `Kav1n/ui-directions`:**
  - `apps/web/index.html` (1 line: `<script src="/design-directions/switcher.js"></script>`)
  - `apps/web/package.json`, `package-lock.json` (`@fontsource-variable/figtree@5.3.1`)
  - `apps/web/public/design-directions/{figtree.css,switcher.js,clean-sheet.css,graphite-grid.css,tactile-studio.css}` + `fonts/figtree-latin{,-ext}-wght-normal.woff2`
  - `design-directions/{check-directions-contrast.mjs,mock-shared.css,logger.html,desktop.html,build-sheets.mjs}`
  - `e2e/ui-directions.spec.ts`
  - `docs/notes/UI-directions.md`
  - Gitignored outputs (never committed): `.shots/refs/*`, `.shots/directions/{before,clean-sheet,graphite-grid,tactile-studio}/*`, `.shots/directions/index.html`
- **Commands & checks run:**
  - `node design-directions/check-directions-contrast.mjs` → **1,404 / 1,404 checks PASS** (468 per direction across Light, Light HC, Dark, Dark HC; exact HC media/attribute parity; Machado 2009 protan & deutan CVD ΔE76 >= 10 on all chart & core macro pairs).
  - `nice -n 10 timeout 600 npm run build` → PASS (`vite build` 1.48 s + SW build 44 ms; zero heavy-queue slots used).
  - `E2E_PORT=4966 timeout 300 npx playwright test e2e/ui-directions.spec.ts --project=desktop-chromium --workers=1` → **1 passed (1.3 m)**: captured all 28 screenshots, verified Figtree Variable `tnum` (`111111` = `90 px`, `888888` = `90 px`), **0 axe-core violations**, **0 console/CSP errors**, **0 third-party requests**.
  - `node design-directions/build-sheets.mjs` → generated all 3 `contact-sheet.png` files and `.shots/directions/index.html`.
- **Open issues / follow-ups (for after direction pick & feature-complete):**
  - Real iPhone check of `-apple-system-body` Dynamic Type combined with self-hosted Figtree Variable `tabular-nums` (tracked under K5).
  - Confirm exercise illustration path (Castiron movement-pattern SVG set vs MuscleMap crops vs wger CC BY-SA) before writing the refresh task spec.
