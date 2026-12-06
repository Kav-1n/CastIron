# Design Tokens

- **Source of truth:** [`tokens.css`](./tokens.css) (U1 copies it verbatim into `apps/web/src/ui/tokens.css` and maps the non-cyclic `--color-*` `@theme inline` bridge in `apps/web/src/app/styles.css`).
- **Verification tool:** `node docs/design/tools/contrast.mjs` (zero dependencies; verifies all 72 semantic pairs across 4 themes, enforces linearised Machado 2009 protan & deutan ΔE76 ≥ 10 across all 15 chart pairs and all 6 core macro pairs with tritan printed as info, asserts duplicated media vs attribute theme blocks are property-identical, asserts every `font:` shorthand restates `font-variant-numeric: tabular-nums`, asserts every `data-ui` hook is documented in `components.md`, and exits non-zero on any failure).

---

## 1. Visual identity & theme resolution

Castiron's palette is built around **warm cast-iron stone** surfaces and a **burnt ember terracotta** primary accent (`#a3380a` in light, `#ff8a4c` in dark) — calm, grounded, and unmistakable without neon gym clichés or ad-tech clutter.

### Theme switching
- **Default (`system`):** follows OS `prefers-color-scheme`.
- **Manual override:** `settings` stores theme per device in `localStorage['castiron.theme']` (`system | light | dark`; never synced per ARCH §3.5). `public/theme-init.js` sets `data-theme="light"` or `data-theme="dark"` on `<html>` before first paint to prevent flashes.
- **Increased contrast:** `@media (prefers-contrast: more)` automatically upgrades both light and dark themes to AAA text contrast (≥ 7.0:1), stronger structural borders (≥ 4.5:1), and enhanced muscle-map contrast. Identical `:root[data-contrast='more']` selectors mirror every media block as an automated testing hook (`contrast.mjs` asserts all duplicated blocks stay property-identical).
- **Forced colors (Windows High Contrast):** `@media (forced-colors: active)` is implemented directly in `tokens.css`:
  - Interactive controls (`button`, `input`, `select`, `textarea`, `[role='button'|'switch'|'tab']`, `[data-ui='control']`) receive `border: 1px solid ButtonText`; cards, sheets, dialogs, toasts, and banners (`[data-ui='card'|'sheet'|'dialog'|'toast'|'banner']`) receive `border: 1px solid CanvasText`.
  - Selected and active states (`[aria-selected='true']`, `[aria-current='page']`, `[data-selected]`, `[data-ui='segmented-item'][aria-pressed='true']`, `[data-ui='switch'][data-selected]`, `[data-ui='set-row'][data-completed='true']`) switch to `Highlight` / `HighlightText` (and `SelectedItem` / `SelectedItemText` on list/table rows) so no state disappears when background colours are stripped.
  - Progress bars, meters, and energy rings draw with explicit `ButtonText` borders/strokes and `Highlight` fills.
  - `forced-color-adjust: none` is restricted strictly to `[data-ui='chart-canvas']` and `[data-ui='muscle-map']`, both of which always ship an accessible text summary and data table.

### Calm nutrition colour rule (PRD WB-1)
`--status-danger` is reserved strictly for **destructive actions** (deleting an account or record), **system/validation errors**, and **injury/pain flags** during training. It is **never** used when a user exceeds a calorie or macro target. Over-target nutrition bars and labels switch to `--nutrition-over` / `--nutrition-over-soft` (neutral slate) with plain numeric copy (`+140 kcal above target`).

---

## 2. Colour tokens & verified contrast table

Every text/background pair meets WCAG 2.2 AA (≥ 4.5:1) in Light and Dark, and WCAG AAA (≥ 7.0:1) in Light HC and Dark HC. Every interactive UI boundary, icon, macro bar fill, and chart line meets ≥ 3.0:1 in Light and Dark, and ≥ 4.5:1 in HC. Adjacent muscle-map steps and step 0 vs `surface-raised` meet ≥ 1.5:1, with end-to-end span ≥ 3.0:1 (7.6:1–9.9:1 achieved). Per WCAG 2.2 SC 1.4.3, disabled controls (`--text-disabled`) are exempt from minimum contrast requirements.

_Output of `node docs/design/tools/contrast.mjs`:_

| Foreground | Background | Role | Min | Light | Dark | Light HC | Dark HC | Status |
|---|---|---|---:|---:|---:|---:|---:|---|
| `--text-primary` | `--surface-canvas` | Text | 4.5:1 | 15.87:1 | 15.58:1 | 21.00:1 | 19.47:1 | PASS |
| `--text-primary` | `--surface-raised` | Text | 4.5:1 | 16.58:1 | 13.96:1 | 21.00:1 | 17.99:1 | PASS |
| `--text-primary` | `--surface-sunken` | Text | 4.5:1 | 14.76:1 | 16.47:1 | 18.57:1 | 21.00:1 | PASS |
| `--text-primary` | `--surface-interactive` | Text | 4.5:1 | 15.06:1 | 12.42:1 | 18.05:1 | 15.24:1 | PASS |
| `--text-primary` | `--surface-selected` | Text | 4.5:1 | 14.39:1 | 12.80:1 | 17.03:1 | 13.56:1 | PASS |
| `--text-secondary` | `--surface-canvas` | Text | 4.5:1 | 7.73:1 | 8.50:1 | 15.07:1 | 14.77:1 | PASS |
| `--text-secondary` | `--surface-raised` | Text | 4.5:1 | 8.08:1 | 7.61:1 | 15.07:1 | 13.65:1 | PASS |
| `--text-tertiary` | `--surface-canvas` | Text | 4.5:1 | 5.85:1 | 6.24:1 | 10.69:1 | 11.51:1 | PASS |
| `--text-tertiary` | `--surface-raised` | Text | 4.5:1 | 6.11:1 | 5.59:1 | 10.69:1 | 10.64:1 | PASS |
| `--text-on-accent` | `--accent` | Text | 4.5:1 | 6.71:1 | 7.76:1 | 9.32:1 | 10.80:1 | PASS |
| `--text-on-accent` | `--accent-hover` | Text | 4.5:1 | 8.72:1 | 9.07:1 | 11.93:1 | 12.50:1 | PASS |
| `--accent-text` | `--surface-canvas` | Text | 4.5:1 | 7.40:1 | 8.56:1 | 10.04:1 | 11.26:1 | PASS |
| `--accent-text` | `--surface-raised` | Text | 4.5:1 | 7.72:1 | 7.67:1 | 10.04:1 | 10.41:1 | PASS |
| `--accent-text` | `--accent-soft` | Text | 4.5:1 | 6.71:1 | 7.29:1 | 8.37:1 | 8.46:1 | PASS |
| `--accent` | `--surface-canvas` | UI | 3.0:1 | 6.43:1 | 7.55:1 | 9.32:1 | 10.01:1 | PASS |
| `--accent` | `--surface-raised` | UI | 3.0:1 | 6.71:1 | 6.76:1 | 9.32:1 | 9.25:1 | PASS |
| `--focus-ring` | `--surface-canvas` | UI | 3.0:1 | 6.11:1 | 8.46:1 | 9.81:1 | 11.45:1 | PASS |
| `--focus-ring` | `--surface-raised` | UI | 3.0:1 | 6.39:1 | 7.58:1 | 9.81:1 | 10.58:1 | PASS |
| `--border-control` | `--surface-canvas` | UI | 3.0:1 | 3.58:1 | 4.77:1 | 15.07:1 | 12.21:1 | PASS |
| `--border-control` | `--surface-raised` | UI | 3.0:1 | 3.74:1 | 4.28:1 | 15.07:1 | 11.29:1 | PASS |
| `--border-strong` | `--surface-canvas` | UI | 3.0:1 | 5.67:1 | 7.07:1 | 21.00:1 | 19.47:1 | PASS |
| `--text-on-status` | `--status-success` | Text | 4.5:1 | 6.15:1 | 8.18:1 | 8.64:1 | 12.85:1 | PASS |
| `--status-success-text` | `--surface-raised` | Text | 4.5:1 | 8.00:1 | 8.59:1 | 10.36:1 | 12.38:1 | PASS |
| `--status-success-text` | `--status-success-soft` | Text | 4.5:1 | 7.05:1 | 7.71:1 | 8.84:1 | 8.96:1 | PASS |
| `--status-success` | `--surface-raised` | UI | 3.0:1 | 6.15:1 | 7.13:1 | 8.64:1 | 11.01:1 | PASS |
| `--text-on-status` | `--status-warning` | Text | 4.5:1 | 6.39:1 | 9.01:1 | 9.18:1 | 13.03:1 | PASS |
| `--status-warning-text` | `--surface-raised` | Text | 4.5:1 | 8.06:1 | 9.07:1 | 10.30:1 | 12.51:1 | PASS |
| `--status-warning-text` | `--status-warning-soft` | Text | 4.5:1 | 7.31:1 | 8.19:1 | 8.76:1 | 9.33:1 | PASS |
| `--status-warning` | `--surface-raised` | UI | 3.0:1 | 6.39:1 | 7.85:1 | 9.18:1 | 11.17:1 | PASS |
| `--text-on-status` | `--status-danger` | Text | 4.5:1 | 6.57:1 | 7.19:1 | 9.03:1 | 10.22:1 | PASS |
| `--status-danger-text` | `--surface-raised` | Text | 4.5:1 | 8.08:1 | 7.37:1 | 10.05:1 | 10.54:1 | PASS |
| `--status-danger-text` | `--status-danger-soft` | Text | 4.5:1 | 7.02:1 | 7.11:1 | 8.08:1 | 8.50:1 | PASS |
| `--status-danger` | `--surface-raised` | UI | 3.0:1 | 6.57:1 | 6.27:1 | 9.03:1 | 8.75:1 | PASS |
| `--text-on-status` | `--status-info` | Text | 4.5:1 | 6.47:1 | 8.16:1 | 9.16:1 | 11.58:1 | PASS |
| `--status-info-text` | `--surface-raised` | Text | 4.5:1 | 8.29:1 | 8.26:1 | 10.86:1 | 11.63:1 | PASS |
| `--status-info-text` | `--status-info-soft` | Text | 4.5:1 | 7.27:1 | 7.53:1 | 8.89:1 | 8.96:1 | PASS |
| `--status-info` | `--surface-raised` | UI | 3.0:1 | 6.47:1 | 7.11:1 | 9.16:1 | 9.92:1 | PASS |
| `--nutrition-over-text` | `--surface-raised` | Text | 4.5:1 | 9.60:1 | 9.05:1 | 15.07:1 | 13.65:1 | PASS |
| `--nutrition-over-text` | `--nutrition-over-soft` | Text | 4.5:1 | 8.10:1 | 7.74:1 | 12.02:1 | 10.69:1 | PASS |
| `--nutrition-over` | `--surface-raised` | UI | 3.0:1 | 6.72:1 | 6.31:1 | 12.08:1 | 10.64:1 | PASS |
| `--macro-energy-text` | `--surface-raised` | Text | 4.5:1 | 7.72:1 | 7.67:1 | 10.04:1 | 10.41:1 | PASS |
| `--macro-energy-text` | `--macro-energy-soft` | Text | 4.5:1 | 6.71:1 | 7.29:1 | 8.37:1 | 8.46:1 | PASS |
| `--macro-energy` | `--surface-raised` | UI | 3.0:1 | 4.87:1 | 6.10:1 | 6.75:1 | 7.72:1 | PASS |
| `--macro-protein-text` | `--surface-raised` | Text | 4.5:1 | 8.29:1 | 8.26:1 | 10.86:1 | 11.63:1 | PASS |
| `--macro-protein-text` | `--macro-protein-soft` | Text | 4.5:1 | 7.20:1 | 7.53:1 | 8.89:1 | 8.96:1 | PASS |
| `--macro-protein` | `--surface-raised` | UI | 3.0:1 | 6.47:1 | 6.97:1 | 9.16:1 | 9.64:1 | PASS |
| `--macro-carbs-text` | `--surface-raised` | Text | 4.5:1 | 9.60:1 | 11.10:1 | 10.81:1 | 13.80:1 | PASS |
| `--macro-carbs-text` | `--macro-carbs-soft` | Text | 4.5:1 | 8.62:1 | 10.05:1 | 9.09:1 | 10.27:1 | PASS |
| `--macro-carbs` | `--surface-raised` | UI | 3.0:1 | 9.60:1 | 11.10:1 | 10.81:1 | 13.80:1 | PASS |
| `--macro-fat-text` | `--surface-raised` | Text | 4.5:1 | 10.24:1 | 8.43:1 | 13.80:1 | 12.16:1 | PASS |
| `--macro-fat-text` | `--macro-fat-soft` | Text | 4.5:1 | 8.76:1 | 8.20:1 | 10.80:1 | 10.02:1 | PASS |
| `--macro-fat` | `--surface-raised` | UI | 3.0:1 | 10.24:1 | 5.52:1 | 13.80:1 | 5.76:1 | PASS |
| `--macro-fiber-text` | `--surface-raised` | Text | 4.5:1 | 8.51:1 | 8.91:1 | 10.36:1 | 12.38:1 | PASS |
| `--macro-fiber-text` | `--macro-fiber-soft` | Text | 4.5:1 | 7.50:1 | 7.99:1 | 8.84:1 | 8.96:1 | PASS |
| `--macro-fiber` | `--surface-raised` | UI | 3.0:1 | 6.60:1 | 7.65:1 | 8.64:1 | 11.01:1 | PASS |
| `--macro-water-text` | `--surface-raised` | Text | 4.5:1 | 8.08:1 | 8.98:1 | 10.65:1 | 12.67:1 | PASS |
| `--macro-water-text` | `--macro-water-soft` | Text | 4.5:1 | 7.15:1 | 8.12:1 | 8.90:1 | 9.51:1 | PASS |
| `--macro-water` | `--surface-raised` | UI | 3.0:1 | 6.17:1 | 7.76:1 | 9.08:1 | 11.25:1 | PASS |
| `--chart-1` | `--surface-raised` | Chart | 3.0:1 | 7.10:1 | 8.12:1 | 8.75:1 | 9.98:1 | PASS |
| `--chart-2` | `--surface-raised` | Chart | 3.0:1 | 4.30:1 | 5.74:1 | 5.54:1 | 7.09:1 | PASS |
| `--chart-3` | `--surface-raised` | Chart | 3.0:1 | 5.16:1 | 8.28:1 | 6.24:1 | 10.64:1 | PASS |
| `--chart-4` | `--surface-raised` | Chart | 3.0:1 | 9.50:1 | 11.49:1 | 12.69:1 | 13.80:1 | PASS |
| `--chart-5` | `--surface-raised` | Chart | 3.0:1 | 6.82:1 | 4.82:1 | 8.28:1 | 7.39:1 | PASS |
| `--chart-6` | `--surface-raised` | Chart | 3.0:1 | 14.68:1 | 8.56:1 | 17.67:1 | 9.32:1 | PASS |
| `--chart-axis` | `--surface-raised` | Text | 4.5:1 | 6.72:1 | 6.31:1 | 15.07:1 | 13.65:1 | PASS |
| `--muscle-0` | `--surface-raised` | Ramp | 1.5:1 | 1.64:1 | 1.73:1 | 1.81:1 | 1.74:1 | PASS |
| `--muscle-1` | `--muscle-0` | Ramp | 1.5:1 | 1.51:1 | 1.67:1 | 1.55:1 | 1.70:1 | PASS |
| `--muscle-2` | `--muscle-1` | Ramp | 1.5:1 | 1.98:1 | 1.83:1 | 2.08:1 | 1.94:1 | PASS |
| `--muscle-3` | `--muscle-2` | Ramp | 1.5:1 | 1.90:1 | 1.66:1 | 1.90:1 | 1.76:1 | PASS |
| `--muscle-4` | `--muscle-3` | Ramp | 1.5:1 | 1.71:1 | 1.51:1 | 1.61:1 | 1.56:1 | PASS |
| `--muscle-4` | `--muscle-0` | Ramp span | 3.0:1 | 9.78:1 | 7.64:1 | 9.88:1 | 9.03:1 | PASS |
| `--muscle-stroke` | `--surface-raised` | UI | 3.0:1 | 6.11:1 | 5.33:1 | 15.07:1 | 13.65:1 | PASS |

CVD separation (linearised Machado 2009 severity 1.0, CIE76 ΔE; protan & deutan >= 10 enforced, tritan informational):

| Group | Theme | Min protan ΔE (worst pair) | Min deutan ΔE (worst pair) | Min tritan ΔE (info) | Status |
|---|---|---|---|---|---|
| Chart series 1–6 (15 pairs) | Light | 12.5 (1/5) | 17.2 (3/5) | 14.2 (1/3) | PASS |
| Chart series 1–6 (15 pairs) | Dark | 23.8 (1/5) | 19.6 (5/6) | 11.6 (1/3) | PASS |
| Chart series 1–6 (15 pairs) | Light HC | 10.2 (1/5) | 18.0 (3/5) | 14.2 (1/3) | PASS |
| Chart series 1–6 (15 pairs) | Dark HC | 16.5 (1/5) | 11.1 (5/6) | 11.2 (1/3) | PASS |
| Core macros (6 pairs) | Light | 16.8 (energy/carbs) | 16.5 (protein/fat) | 17.2 (carbs/fat) | PASS |
| Core macros (6 pairs) | Dark | 13.3 (protein/fat) | 12.8 (protein/fat) | 28.0 (carbs/fat) | PASS |
| Core macros (6 pairs) | Light HC | 10.9 (energy/carbs) | 16.7 (protein/fat) | 15.6 (carbs/fat) | PASS |
| Core macros (6 pairs) | Dark HC | 30.5 (protein/fat) | 14.8 (protein/fat) | 35.0 (carbs/fat) | PASS |

Static assertions: theme block parity IDENTICAL; 1 font shorthand rule(s) restate tabular-nums; 14 data-ui tokens matched in components.md.
Checked 72 contrast pairs across 4 themes + 84 CVD pairs (protan & deutan) (456 checks): ALL PASS.

> **Thin CVD margins note (recheck if retuning tokens):** Every enforced pair meets ΔE76 ≥ 10, but three high-contrast pairs sit close to the floor — **Light HC chart `1/5` protan `10.2`**, **Light HC macro `energy/carbs` protan `10.9`**, and **Dark HC chart `5/6` deutan `11.1`**. Always re-run `node docs/design/tools/contrast.mjs` after any palette adjustment.

### Colour-vision deficiency (CVD) & non-colour cues
Chart series 1–6 (`15` pairs per theme) and the 4 core macro colours (`--macro-energy`, `--macro-protein`, `--macro-carbs`, `--macro-fat`; `6` pairs per theme) are verified by converting sRGB to **linear RGB**, applying the **Machado, Oliveira & Fernandes (2009)** severity 1.0 matrices (`protan`, `deutan`, `tritan`), and computing CIE76 L*a*b* ΔE. Every single pair across all four themes achieves **ΔE76 ≥ 10 under both protanopia and deuteranopia** (and ≥ 11.2 under tritanopia) with zero contrast compromises. **Hard rule in `ChartContainer` and `MacroSummary`: no series or macro may ever rely on colour alone.** Every chart series pairs colour with a distinct dash pattern or marker shape plus a plain-English summary and data-table toggle, and every macro bar/ring segment/total always displays its explicit text label (`P`, `C`, `F`, or energy unit):

| Series / Role | Token | Line style / stroke | Point marker | Non-colour cue |
|---|---|---|---|---|
| Series 1 (primary trend) | `--chart-1` | Solid, 2.5 px | Filled circle | Direct label + legend swatch |
| Series 2 (target / comparison) | `--chart-2` | Dashed `6 4`, 2 px | Square | Direct label + legend swatch |
| Series 3 (secondary metric) | `--chart-3` | Dotted `2 3`, 2.5 px | Triangle | Direct label + legend swatch |
| Series 4 | `--chart-4` | Dash-dot `8 3 2 3`, 2 px | Diamond | Legend + table column |
| Series 5 | `--chart-5` | Long dash `10 4`, 2 px | Hollow circle | Legend + table column |
| Series 6 (raw points / baseline) | `--chart-6` | Raw dots (3 px radius) or thin solid 1.5 px | Cross / dot | Legend + table column |
| Macros | `--macro-*` | Always paired with explicit label (`Protein`, `Carbs`, `Fat`, `Energy`) and unit (`g`, `kcal`/`kJ`) | — | Never icon/bar only |
| Muscle-map heatmap | `--muscle-0..4` | Monotonic blue luminance ramp (≥ 1.5:1 per step, ≥ 7.6:1 span) + numeric table | — | Every muscle lists set count / `%` in an accessible table below the SVG |

---

## 3. Typography & Dynamic Type

- **System fonts only (ADR-0002):** `--font-sans` resolves to SF Pro on Apple devices and Segoe UI Variable on Windows; `--font-mono` is reserved for recovery kits (`XXXXX-XXXXX-…`), barcodes, and diagnostics logs. Zero web fonts, zero font CDNs.
- **iOS Dynamic Type (real-device effect unverified until K5):** Inside `@layer base`, `tokens.css` sets `html { line-height: 1.5; font-family: var(--font-sans); font-variant-numeric: tabular-nums; }` followed by `@supports (font: -apple-system-body) { html { font: -apple-system-body; font-family: var(--font-sans); line-height: 1.5; font-variant-numeric: tabular-nums; } }`. Because the CSS `font` shorthand resets `font-family`, `line-height`, and `font-variant-numeric` (as well as `font-feature-settings`, `font-kerning`, and `font-optical-sizing`), every declared property is restated after it, and `contrast.mjs` statically asserts `font-variant-numeric: tabular-nums` follows every `font:` shorthand in the same rule.
- **Tabular numerals:** `html { font-variant-numeric: tabular-nums; }` is declared in `tokens.css` so calorie counters, rest countdowns, weights, reps, and table columns align vertically without jitter.
- **Reflow & 200% zoom:** Avoid fixed heights on text containers; use `ch`/`rem` minimums on numeric cells where layouts narrow (`SetRow` narrow rule in `components.md`); allow button labels and metric rows to wrap cleanly at 320 px width and 200% browser zoom. Line length on prose/help screens is capped at `--measure-prose` (`65ch`).

| Token | Size | Line height | Weight | Use |
|---|---|---|---|---|
| `--text-xs` | `0.75rem` | `1.35` | `500` | Provenance pills, table column labels, chart axis ticks, timestamps |
| `--text-sm` | `0.875rem` | `1.4` | `400/500` | Secondary metadata, logger `Previous` column, helper text, error hints |
| `--text-base` | `1rem` | `1.5` | `400/500` | Primary body copy, list rows, form inputs (≥ 16 px prevents iOS Safari auto-zoom) |
| `--text-lg` | `1.125rem` | `1.35` | `600` | Card headings, meal section headers, exercise titles in logger |
| `--text-xl` | `1.375rem` | `1.25` | `600` | Mobile screen titles, prominent summary numbers |
| `--text-2xl` | `1.75rem` | `1.2` | `700` | Desktop page headings, daily kcal remaining, Strength Score headline |
| `--text-3xl` | `2.25rem` | `1.15` | `700` | Welcome hero, active rest-timer countdown display |

> **iOS Safari input zoom rule:** All `<input>`, `<select>`, and `<textarea>` elements use `font-size: var(--text-base)` (`1rem`, ≥ 16 px) so iOS Safari never auto-zooms the viewport on focus.

---

## 4. Layout, spacing, elevation, motion & safe areas

### Breakpoints
| Name | Width | Shell layout |
|---|---|---|
| Phone (`--bp-phone`) | `390px` (tested down to `320px`) | Single column, bottom tab bar (`56px + safe-bottom`), bottom sheets |
| Tablet (`--bp-tablet`) | `768px` | Centered 2-column card grid (max `840px`), bottom tab bar, centered modal sheets |
| Desktop (`--bp-desktop`) | `1024px` | Persistent `240px` left sidebar + main content; split panes activate (`1fr` + `420px`) |
| Wide (`--bp-wide`) | `1440px` (tested up to `2560px`) | Centered shell max `1440px` (`--shell-max-w`) so reading widths never over-stretch |

### Spacing & radii
- **Base rhythm:** 4 px increments (`--space-1` = 4 px through `--space-16` = 64 px). Page outer padding is `--space-4` (16 px) on phone and `--space-6` (24 px) on desktop. Card internal padding is `--space-4` (16 px; `--space-3` = 12 px on compact phone cards such as logger exercise cards); gap between stacked cards is `--space-3` (12 px) on phone and `--space-4` (16 px) on desktop.
- **Radii:** Inputs & buttons `--radius-md` (10 px), cards `--radius-lg` (14 px), bottom sheets & modals `--radius-xl` (20 px top corners on sheets), pills/badges `--radius-full`.
- **Elevation:** Light theme pairs `--border-subtle` (1 px) with `--shadow-sm` on cards and `--shadow-lg` on sheets/modals. Dark theme relies primarily on surface step luminance (`--surface-canvas` → `--surface-raised` → `--surface-overlay`) plus 1 px `--border-default` hairlines.

### Touch targets & safe areas
- **Minimum interactive target:** `--target-min: 44px` (`min-height: 44px; min-width: 44px`). Compact visual elements expand their hit area to `44×44 px` via padding or overlaid hit targets.
- **Safe areas (ADR-0001):** `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. Top sticky headers pad by `--safe-top`; bottom tab bar and bottom sheets pad by `--safe-bottom`. Landscape left/right notches pad by `--safe-left` / `--safe-right`.
- **Keyboard inset (`--keyboard-inset`):** U1 binds a `window.visualViewport` listener on iOS that updates `--keyboard-inset` (`max(0, window.innerHeight - vv.height - vv.offsetTop)`) so sticky action bars and toolbars float cleanly above the software keyboard without clipping inputs.

### Z-index layers
| Token | Value | Residents |
|---|---|---|
| `--z-base` | `0` | Page flow content |
| `--z-sticky` | `10` | Date strip, exercise headers, section headers |
| `--z-nav` | `20` | Bottom tab bar (mobile) & left sidebar (desktop) |
| `--z-floating` | `30` | Unified active-workout + rest-timer bar |
| `--z-banner` | `40` | Offline / sync-attention / install / update banners |
| `--z-sheet` | `50` | Bottom sheets, custom workout numpad, side drawers |
| `--z-modal` | `60` | Confirmation dialogs, OFF consent modal, barcode scanner overlay |
| `--z-toast` | `70` | Undo toasts, update-ready toast, quick confirmations |
| `--z-tooltip` | `80` | Desktop tooltips & keyboard-shortcut popovers |

### Motion & reduced motion
- **CSS transitions first (ADR-0002):** No heavy animation library on the critical path. Use GPU-composited properties (`transform`, `opacity`) only.
- **Durations:** `--duration-instant` (75 ms: button press, set check), `--duration-fast` (140 ms: hover, toggle, tab indicator), `--duration-normal` (220 ms: sheet slide, toast enter), `--duration-slow` (320 ms: modal fade, chart update).
- **`prefers-reduced-motion: reduce`:** All duration tokens collapse to `0.01ms`, slide transitions become instant opacity swaps, and auto-scrolling uses `behavior: auto`.

---

## 5. Tailwind CSS v4 namespace & `@theme inline` rules

Tailwind CSS v4 reserves several CSS custom property namespaces (`--text-*`, `--radius-*`, `--font-*`, `--ease-*`, `--color-*`) inside `@theme`:
- **Never write self-referential aliases** such as `--font-sans: var(--font-sans)` or `--radius-md: var(--radius-md)` inside `@theme inline`. Those produce cyclic custom properties inside `@layer theme` that resolve to invalid if the base token ever moves into `@layer base`. Keep `@theme inline` strictly to non-cyclic `--color-*` semantic aliases (e.g., `--color-fg: var(--text-primary)`).
- **Namespace overlap caution:** Because `:root` in `tokens.css` defines `--text-xs`..`--text-3xl`, `--radius-xs`..`--radius-full`, `--font-sans`/`--font-display`/`--font-mono`, and `--ease-*` directly, Tailwind's utility classes (`text-xl`, `rounded-md`, `font-mono`) automatically read those values from `:root`. Builders **must not** redefine `--text-*--line-height` inconsistently (always pair explicit leading utilities like `leading-tight` / `leading-snug` when overriding Tailwind's default `--text-xl` size) and **must not** re-declare `--font-*`, `--radius-*`, or `--ease-*` inside `@theme inline`.
