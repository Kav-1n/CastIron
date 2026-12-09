# Design Tokens

- **Source of truth:** [`tokens.css`](./tokens.css) (copied verbatim into `apps/web/src/ui/tokens.css`, guarded by `tokens.contrast.test.ts`, with non-cyclic `--color-*` `@theme inline` aliases in `apps/web/src/app/styles.css`).
- **Verification tool:** `node docs/design/tools/contrast.mjs` (zero dependencies; verifies all 85 semantic pairs across 4 themes — Light, Light HC, Dark, and Dark HC — enforces linearised Machado 2009 protan & deutan ΔE76 ≥ 10 across all 15 chart pairs, all 6 core macro pairs, and all 3 muscle role pairs in every state with tritan printed as info, asserts every media/attribute mirror block stays property-identical and properly ordered, asserts every `font:` shorthand restates `font-variant-numeric: tabular-nums`, asserts every `data-ui` hook is documented in `components.md`, and exits non-zero on any failure).

---

## 1. Visual identity & theme resolution

By user decision (2026-12-08; ADR-0002 amendment & PRD PL-9), Castiron ships **Light and Dark themes** built on the **Graphite Grid Lavender** palette — cool mineral paper surfaces in Light (`#f3f5f8` canvas, `#ffffff` raised, `#eaedf2` sunken) and deep forged slate in Dark (`#0e1116` canvas, `#171b22` raised, `#12161c` sunken), paired with **Castiron Lavender** as the primary interactive accent (`#6046b8` light / `#b8a6f8` dark) and **Cool Teal** on Energy (`#0c877c` light / `#2fd4a5` dark) so calorie rings and bars never collide with primary action buttons.

### Theme resolution
- **System default via CSS alone:** `:root` declares `color-scheme: light dark` and defines the Light tokens; `@media (prefers-color-scheme: dark)` applies the Dark tokens to `:root:not([data-theme='light'])`. With no stored choice — or even if JavaScript does not run — CSS alone follows the device colour scheme.
- **Explicit choice before first paint (`castiron.theme`):** A device-local `localStorage` key `castiron.theme` (`'system' | 'light' | 'dark'`, default `'system'`, registered in `DEVICE_KEYS` and never synced) is read by the render-blocking same-origin classic script `/theme-init.js` in `<head>` before stylesheets. For `'light'` or `'dark'`, it sets `data-theme="light"` or `data-theme="dark"` on `<html>`, updates `<meta name="color-scheme">`, and rewrites both `<meta name="theme-color">` tags (`#f3f5f8` light / `#0e1116` dark) before first paint so there is no flash of the wrong theme and no inline script (strict CSP unchanged). At runtime, `apps/web/src/lib/theme.ts` manages reads/writes, reacts to `prefers-color-scheme` changes while on `'system'`, and syncs cross-tab changes.
- **Increased contrast:** `@media (prefers-contrast: more)` upgrades both Light and Dark to AAA text contrast (≥ 7.0:1), ≥ 4.5:1 UI boundaries/charts, and enhanced muscle-map contrast. Identical `[data-contrast='more']` attribute selectors mirror every media query as automated testing hooks, and all Dark HC blocks sit after Light HC so Dark HC always wins when the effective theme is Dark (`contrast.mjs` and `tokens.contrast.test.ts` enforce exact property identity and ordering).
- **Forced colors (Windows High Contrast):** `@media (forced-colors: active)` is implemented directly in `tokens.css`:
  - Interactive controls (`button`, `input`, `select`, `textarea`, `[role='button'|'switch'|'tab']`, `[data-ui='control']`) receive `border: 1px solid ButtonText`; cards, sheets, dialogs, toasts, and banners (`[data-ui='card'|'sheet'|'dialog'|'toast'|'banner']`) receive `border: 1px solid CanvasText`, and highlighted cards (`[data-ui='card'][data-highlight='true']`) add `border-left: 3px solid Highlight`. Focus rings render as `2px solid Highlight` (`outline-offset: 2px`).
  - Selected and active states (`[aria-selected='true']`, `[aria-current='page']`, `[data-ui='segmented-item'][aria-pressed='true'|data-selected]`, `[data-ui='control'][data-selected]`, `[data-selected] > [data-ui='control']`, `[data-ui='switch'][data-selected]`) switch to `Highlight` / `HighlightText` (and `SelectedItem` / `SelectedItemText` on list/table rows) with `forced-color-adjust: none` and `color: inherit` on descendants so Chromium does not paint a `Canvas` text backplate over `HighlightText` and nested labels never retain author token colours. React Aria checkbox, switch, and radio `<label>` roots and completed set rows (`[data-ui='set-row'][data-completed='true']`) stay `forced-color-adjust: auto` so author tints/text tokens never leak under `none`.
  - Progress bars, meters, and energy rings draw with explicit `ButtonText` borders/strokes and `Highlight` fills.
  - Non-system author colours are preserved with `forced-color-adjust: none` only on `[data-ui='chart-canvas']` and `[data-ui='muscle-map']`, both of which always ship an accessible text summary and data table.

### Calm nutrition colour rule (PRD WB-1)
`--status-danger` is reserved strictly for **destructive actions** (deleting an account or record), **system/validation errors**, and **injury/pain flags** during training. It is **never** used when a user exceeds a calorie or macro target. Over-target nutrition bars and labels switch to `--nutrition-over` / `--nutrition-over-soft` (neutral slate) with plain numeric copy (`+140 kcal above target`).

---

## 2. Colour tokens & verified contrast table

Every text/background pair meets WCAG 2.2 AA (≥ 4.5:1) in Light and Dark, and WCAG AAA (≥ 7.0:1) in Light HC and Dark HC. Every interactive UI boundary, icon, macro bar fill, and chart line meets ≥ 3.0:1 in Light/Dark and ≥ 4.5:1 in Light HC/Dark HC. Muscle-map roles meet ≥ 3.0:1 primary vs body (≥ 4.5:1 HC), ≥ 2.0:1 secondary vs body (≥ 3.0:1 HC), ≥ 1.5:1 primary vs secondary, and ≥ 1.5:1 body vs `surface-raised`. Muscle-map heat step 0 vs `surface-raised` meets ≥ 1.5:1 and end-to-end span meets ≥ 3.0:1 (3.73:1–9.12:1 achieved); adjacent heat steps meet ≥ 1.5:1 in Light and Light HC, and ≥ 1.38:1 in Dark / ≥ 1.43:1 in Dark HC (recorded exception per Kavin's 2026-12-09 03:45 UTC decision so the Dark ramp also runs grey → amber → orange → red with a coral-red top step). Progress overview calendar tokens (`--calendar-day-active` = `--accent`, `--calendar-day-empty` = `--muscle-0`) meet ≥ 3.0:1 active vs card/empty (≥ 4.5:1 HC) and ≥ 1.5:1 empty vs card. Per WCAG 2.2 SC 1.4.3, disabled controls (`--text-disabled`) are exempt from minimum contrast requirements.

_Output of `node docs/design/tools/contrast.mjs`:_

| Foreground | Background | Role | Min | Light | Light HC | Dark | Dark HC | Status |
|---|---|---|---:|---:|---:|---:|---:|---|
| `--text-primary` | `--surface-canvas` | Text | 4.5:1 | 16.29:1 | 21.00:1 | 17.14:1 | 19.93:1 | PASS |
| `--text-primary` | `--surface-raised` | Text | 4.5:1 | 17.79:1 | 21.00:1 | 15.65:1 | 18.29:1 | PASS |
| `--text-primary` | `--surface-sunken` | Text | 4.5:1 | 15.16:1 | 18.87:1 | 16.45:1 | 19.33:1 | PASS |
| `--text-primary` | `--surface-interactive` | Text | 4.5:1 | 15.58:1 | 17.85:1 | 13.57:1 | 15.39:1 | PASS |
| `--text-primary` | `--surface-selected` | Text | 4.5:1 | 14.86:1 | 16.89:1 | 14.53:1 | 15.62:1 | PASS |
| `--text-secondary` | `--surface-canvas` | Text | 4.5:1 | 7.13:1 | 13.34:1 | 8.60:1 | 14.82:1 | PASS |
| `--text-secondary` | `--surface-raised` | Text | 4.5:1 | 7.79:1 | 13.34:1 | 7.85:1 | 13.61:1 | PASS |
| `--text-secondary` | `--surface-sunken` | Text | 4.5:1 | 6.63:1 | 11.99:1 | 8.26:1 | 14.38:1 | PASS |
| `--text-tertiary` | `--surface-canvas` | Text | 4.5:1 | 5.25:1 | 9.87:1 | 6.46:1 | 11.52:1 | PASS |
| `--text-tertiary` | `--surface-raised` | Text | 4.5:1 | 5.73:1 | 9.87:1 | 5.90:1 | 10.58:1 | PASS |
| `--text-tertiary` | `--surface-sunken` | Text | 4.5:1 | 4.89:1 | 8.86:1 | 6.20:1 | 11.18:1 | PASS |
| `--text-on-accent` | `--accent` | Text | 4.5:1 | 6.85:1 | 10.45:1 | 9.37:1 | 11.76:1 | PASS |
| `--text-on-accent` | `--accent-hover` | Text | 4.5:1 | 8.52:1 | 12.69:1 | 11.53:1 | 14.61:1 | PASS |
| `--text-on-accent` | `--accent-pressed` | Text | 4.5:1 | 10.46:1 | 14.82:1 | 6.98:1 | 9.28:1 | PASS |
| `--accent-text` | `--surface-canvas` | Text | 4.5:1 | 7.49:1 | 11.63:1 | 10.91:1 | 14.17:1 | PASS |
| `--accent-text` | `--surface-raised` | Text | 4.5:1 | 8.18:1 | 11.63:1 | 9.96:1 | 13.01:1 | PASS |
| `--accent-text` | `--surface-overlay` | Text | 4.5:1 | 8.18:1 | 11.63:1 | 8.87:1 | 11.90:1 | PASS |
| `--accent-text` | `--surface-selected` | Text | 4.5:1 | 6.83:1 | 9.35:1 | 9.24:1 | 11.11:1 | PASS |
| `--accent-text` | `--accent-soft` | Text | 4.5:1 | 7.05:1 | 9.35:1 | 9.19:1 | 11.11:1 | PASS |
| `--accent` | `--surface-canvas` | UI | 3.0:1 | 6.27:1 | 10.45:1 | 8.87:1 | 11.15:1 | PASS |
| `--accent` | `--surface-raised` | UI | 3.0:1 | 6.85:1 | 10.45:1 | 8.10:1 | 10.24:1 | PASS |
| `--accent` | `--surface-sunken` | UI | 3.0:1 | 5.84:1 | 9.39:1 | 8.51:1 | 10.82:1 | PASS |
| `--focus-ring` | `--surface-canvas` | UI | 3.0:1 | 6.27:1 | 10.45:1 | 10.24:1 | 13.23:1 | PASS |
| `--focus-ring` | `--surface-raised` | UI | 3.0:1 | 6.85:1 | 10.45:1 | 9.35:1 | 12.14:1 | PASS |
| `--border-control` | `--surface-canvas` | UI | 3.0:1 | 3.72:1 | 9.87:1 | 5.12:1 | 12.38:1 | PASS |
| `--border-control` | `--surface-raised` | UI | 3.0:1 | 4.06:1 | 9.87:1 | 4.68:1 | 11.37:1 | PASS |
| `--border-strong` | `--surface-canvas` | UI | 3.0:1 | 6.60:1 | 21.00:1 | 8.21:1 | 19.93:1 | PASS |
| `--text-on-status` | `--status-success` | Text | 4.5:1 | 5.43:1 | 8.08:1 | 9.14:1 | 12.76:1 | PASS |
| `--status-success-text` | `--surface-raised` | Text | 4.5:1 | 7.32:1 | 9.95:1 | 9.99:1 | 12.73:1 | PASS |
| `--status-success-text` | `--status-success-soft` | Text | 4.5:1 | 6.55:1 | 8.84:1 | 8.61:1 | 10.23:1 | PASS |
| `--status-success` | `--surface-raised` | UI | 3.0:1 | 5.43:1 | 8.08:1 | 8.05:1 | 11.12:1 | PASS |
| `--text-on-status` | `--status-warning` | Text | 4.5:1 | 5.86:1 | 8.59:1 | 10.10:1 | 13.11:1 | PASS |
| `--status-warning-text` | `--surface-raised` | Text | 4.5:1 | 7.98:1 | 10.39:1 | 10.42:1 | 13.07:1 | PASS |
| `--status-warning-text` | `--status-warning-soft` | Text | 4.5:1 | 7.26:1 | 9.29:1 | 8.97:1 | 10.53:1 | PASS |
| `--status-warning` | `--surface-raised` | UI | 3.0:1 | 5.86:1 | 8.59:1 | 8.90:1 | 11.42:1 | PASS |
| `--text-on-status` | `--status-danger` | Text | 4.5:1 | 5.63:1 | 8.24:1 | 7.82:1 | 10.28:1 | PASS |
| `--status-danger-text` | `--surface-raised` | Text | 4.5:1 | 7.54:1 | 9.91:1 | 8.46:1 | 11.02:1 | PASS |
| `--status-danger-text` | `--status-danger-soft` | Text | 4.5:1 | 6.60:1 | 8.38:1 | 7.56:1 | 9.27:1 | PASS |
| `--status-danger` | `--surface-raised` | UI | 3.0:1 | 5.63:1 | 8.24:1 | 6.89:1 | 8.96:1 | PASS |
| `--text-on-status` | `--status-info` | Text | 4.5:1 | 5.76:1 | 8.44:1 | 7.66:1 | 9.86:1 | PASS |
| `--status-info-text` | `--surface-raised` | Text | 4.5:1 | 6.81:1 | 9.60:1 | 8.46:1 | 10.70:1 | PASS |
| `--status-info-text` | `--status-info-soft` | Text | 4.5:1 | 5.93:1 | 8.02:1 | 7.37:1 | 9.00:1 | PASS |
| `--status-info` | `--surface-raised` | UI | 3.0:1 | 5.76:1 | 8.44:1 | 6.75:1 | 8.59:1 | PASS |
| `--nutrition-over-text` | `--surface-raised` | Text | 4.5:1 | 9.13:1 | 13.34:1 | 10.20:1 | 14.27:1 | PASS |
| `--nutrition-over-text` | `--nutrition-over-soft` | Text | 4.5:1 | 7.92:1 | 11.55:1 | 8.31:1 | 11.58:1 | PASS |
| `--nutrition-over` | `--surface-raised` | UI | 3.0:1 | 6.38:1 | 9.40:1 | 6.90:1 | 10.90:1 | PASS |
| `--macro-energy-text` | `--surface-raised` | Text | 4.5:1 | 7.13:1 | 9.47:1 | 11.13:1 | 13.50:1 | PASS |
| `--macro-energy-text` | `--macro-energy-soft` | Text | 4.5:1 | 6.33:1 | 8.28:1 | 9.38:1 | 10.67:1 | PASS |
| `--macro-energy` | `--surface-raised` | UI | 3.0:1 | 4.40:1 | 6.57:1 | 9.11:1 | 10.91:1 | PASS |
| `--macro-protein-text` | `--surface-raised` | Text | 4.5:1 | 6.81:1 | 9.60:1 | 8.46:1 | 10.70:1 | PASS |
| `--macro-protein-text` | `--macro-protein-soft` | Text | 4.5:1 | 5.93:1 | 8.02:1 | 7.37:1 | 9.00:1 | PASS |
| `--macro-protein` | `--surface-raised` | UI | 3.0:1 | 4.92:1 | 7.98:1 | 5.96:1 | 7.15:1 | PASS |
| `--macro-carbs-text` | `--surface-raised` | Text | 4.5:1 | 6.43:1 | 8.99:1 | 13.28:1 | 15.05:1 | PASS |
| `--macro-carbs-text` | `--macro-carbs-soft` | Text | 4.5:1 | 5.88:1 | 8.04:1 | 11.02:1 | 11.80:1 | PASS |
| `--macro-carbs` | `--surface-raised` | UI | 3.0:1 | 4.24:1 | 6.23:1 | 12.14:1 | 14.03:1 | PASS |
| `--macro-fat-text` | `--surface-raised` | Text | 4.5:1 | 9.31:1 | 11.99:1 | 9.30:1 | 11.14:1 | PASS |
| `--macro-fat-text` | `--macro-fat-soft` | Text | 4.5:1 | 8.28:1 | 10.39:1 | 8.03:1 | 9.28:1 | PASS |
| `--macro-fat` | `--surface-raised` | UI | 3.0:1 | 7.31:1 | 10.18:1 | 7.37:1 | 9.02:1 | PASS |
| `--macro-fiber-text` | `--surface-raised` | Text | 4.5:1 | 7.32:1 | 9.95:1 | 9.99:1 | 12.73:1 | PASS |
| `--macro-fiber-text` | `--macro-fiber-soft` | Text | 4.5:1 | 6.55:1 | 8.84:1 | 8.61:1 | 10.23:1 | PASS |
| `--macro-fiber` | `--surface-raised` | UI | 3.0:1 | 5.43:1 | 8.08:1 | 8.05:1 | 11.12:1 | PASS |
| `--macro-water-text` | `--surface-raised` | Text | 4.5:1 | 7.56:1 | 10.27:1 | 10.17:1 | 13.05:1 | PASS |
| `--macro-water-text` | `--macro-water-soft` | Text | 4.5:1 | 6.77:1 | 9.07:1 | 8.53:1 | 10.11:1 | PASS |
| `--macro-water` | `--surface-raised` | UI | 3.0:1 | 5.46:1 | 8.12:1 | 8.39:1 | 11.44:1 | PASS |
| `--chart-1` | `--surface-raised` | Chart | 3.0:1 | 9.24:1 | 13.65:1 | 8.10:1 | 10.24:1 | PASS |
| `--chart-2` | `--surface-raised` | Chart | 3.0:1 | 4.92:1 | 7.98:1 | 5.96:1 | 7.15:1 | PASS |
| `--chart-3` | `--surface-raised` | Chart | 3.0:1 | 4.40:1 | 6.57:1 | 9.11:1 | 10.91:1 | PASS |
| `--chart-4` | `--surface-raised` | Chart | 3.0:1 | 4.24:1 | 6.23:1 | 12.14:1 | 14.03:1 | PASS |
| `--chart-5` | `--surface-raised` | Chart | 3.0:1 | 7.31:1 | 10.18:1 | 7.37:1 | 9.02:1 | PASS |
| `--chart-6` | `--surface-raised` | Chart | 3.0:1 | 8.71:1 | 12.06:1 | 6.90:1 | 8.39:1 | PASS |
| `--chart-axis` | `--surface-raised` | Text | 4.5:1 | 6.38:1 | 13.34:1 | 7.85:1 | 13.61:1 | PASS |
| `--muscle-body` | `--surface-raised` | Muscle role | 1.5:1 | 1.54:1 | 1.54:1 | 1.59:1 | 1.51:1 | PASS |
| `--muscle-primary` | `--muscle-body` | Muscle role | 3.0:1 | 3.67:1 | 5.51:1 | 3.18:1 | 4.60:1 | PASS |
| `--muscle-secondary` | `--muscle-body` | Muscle role | 2.0:1 | 2.07:1 | 3.12:1 | 6.74:1 | 9.40:1 | PASS |
| `--muscle-primary` | `--muscle-secondary` | Muscle role | 1.5:1 | 1.78:1 | 1.76:1 | 2.12:1 | 2.04:1 | PASS |
| `--muscle-0` | `--surface-raised` | Ramp | 1.5:1 | 1.54:1 | 1.54:1 | 1.59:1 | 1.51:1 | PASS |
| `--muscle-1` | `--muscle-0` | Ramp | 1.5:1 (D 1.38, DHC 1.43) | 1.58:1 | 1.80:1 | 1.40:1 | 1.45:1 | PASS |
| `--muscle-2` | `--muscle-1` | Ramp | 1.5:1 (D 1.38, DHC 1.43) | 1.53:1 | 1.66:1 | 1.39:1 | 1.43:1 | PASS |
| `--muscle-3` | `--muscle-2` | Ramp | 1.5:1 (D 1.38, DHC 1.43) | 1.62:1 | 1.61:1 | 1.38:1 | 1.44:1 | PASS |
| `--muscle-4` | `--muscle-3` | Ramp | 1.5:1 (D 1.38, DHC 1.43) | 1.86:1 | 1.90:1 | 1.39:1 | 1.44:1 | PASS |
| `--muscle-4` | `--muscle-0` | Ramp span | 3.0:1 | 7.29:1 | 9.12:1 | 3.73:1 | 4.30:1 | PASS |
| `--muscle-stroke` | `--surface-raised` | UI | 3.0:1 | 7.21:1 | 13.34:1 | 5.90:1 | 13.61:1 | PASS |
| `--calendar-day-active` | `--surface-raised` | Calendar | 3.0:1 | 6.85:1 | 10.45:1 | 8.10:1 | 10.24:1 | PASS |
| `--calendar-day-empty` | `--surface-raised` | Calendar | 1.5:1 | 1.54:1 | 1.54:1 | 1.59:1 | 1.51:1 | PASS |
| `--calendar-day-active` | `--calendar-day-empty` | Calendar | 3.0:1 | 4.44:1 | 6.78:1 | 5.09:1 | 6.76:1 | PASS |

CVD separation (linearised Machado 2009 severity 1.0, CIE76 ΔE; protan & deutan >= 10 enforced, tritan informational):

| Group | Theme | Min protan ΔE (worst pair) | Min deutan ΔE (worst pair) | Min tritan ΔE (info) | Status |
|---|---|---|---|---|---|
| Chart series 1–6 (15 pairs) | Light | 20.2 (1/2) | 15.4 (1/2) | 14.0 (2/3) | PASS |
| Chart series 1–6 (15 pairs) | Light HC | 18.1 (1/2) | 14.5 (1/2) | 13.3 (2/3) | PASS |
| Chart series 1–6 (15 pairs) | Dark | 14.1 (1/2) | 18.7 (3/6) | 10.9 (1/6) | PASS |
| Chart series 1–6 (15 pairs) | Dark HC | 16.3 (1/2) | 19.0 (3/6) | 11.9 (1/6) | PASS |
| Core macros (6 pairs) | Light | 30.0 (carbs/fat) | 18.3 (carbs/fat) | 14.0 (energy/protein) | PASS |
| Core macros (6 pairs) | Light HC | 26.1 (carbs/fat) | 15.3 (carbs/fat) | 13.3 (energy/protein) | PASS |
| Core macros (6 pairs) | Dark | 27.1 (energy/fat) | 26.8 (carbs/fat) | 21.7 (energy/protein) | PASS |
| Core macros (6 pairs) | Dark HC | 23.7 (energy/fat) | 21.9 (carbs/fat) | 21.1 (energy/protein) | PASS |
| Muscle roles (3 pairs) | Light | 38.5 (primary/secondary) | 25.5 (primary/secondary) | 27.1 (primary/secondary) | PASS |
| Muscle roles (3 pairs) | Light HC | 30.2 (primary/secondary) | 21.5 (primary/secondary) | 19.8 (primary/secondary) | PASS |
| Muscle roles (3 pairs) | Dark | 35.9 (primary/body) | 29.4 (primary/secondary) | 58.9 (primary/secondary) | PASS |
| Muscle roles (3 pairs) | Dark HC | 42.6 (primary/body) | 31.0 (primary/secondary) | 56.9 (primary/secondary) | PASS |

Static assertions: theme block parity IDENTICAL; 1 font shorthand rule(s) restate tabular-nums; 14 data-ui tokens matched in components.md.
Checked 85 contrast pairs across 4 themes + 96 CVD pairs (protan & deutan) (532 checks): ALL PASS.

### Colour-vision deficiency (CVD) & non-colour cues
Chart series 1–6 (`15` pairs per theme) and the 4 core macro colours (`--macro-energy`, `--macro-protein`, `--macro-carbs`, `--macro-fat`; `6` pairs per theme) are verified by converting sRGB to **linear RGB**, applying the **Machado, Oliveira & Fernandes (2009)** severity 1.0 matrices (`protan`, `deutan`, `tritan`), and computing CIE76 L*a*b* ΔE. Every single pair across Light, Light HC, Dark, and Dark HC achieves **ΔE76 ≥ 14.1 under protanopia and ≥ 14.5 under deuteranopia** (and ≥ 10.9 under tritanopia) with zero contrast compromises. Primary series `--chart-1` carries Castiron Lavender (`#542ba6` light / `#b8a6f8` dark), `--chart-2` carries Cobalt/Azure Blue, and `--macro-energy` / `--chart-3` use Cool Teal (`#0c877c` / `#2fd4a5`) so energy metrics stay visually distinct from lavender interactive controls. **Hard rule in `ChartContainer` and `MacroSummary`: no series or macro may ever rely on colour alone.** Every chart series pairs colour with a distinct dash pattern or marker shape plus a plain-English summary and data-table toggle, and every macro bar/ring segment/total always displays its explicit text label (`P`, `C`, `F`, or energy unit):

| Series / Role | Token | Line style / stroke | Point marker | Non-colour cue |
|---|---|---|---|---|
| Series 1 (primary trend) | `--chart-1` | Solid, 2.5 px | Filled circle | Direct label + legend swatch |
| Series 2 (target / comparison) | `--chart-2` | Dashed `6 4`, 2 px | Square | Direct label + legend swatch |
| Series 3 (secondary metric) | `--chart-3` | Dotted `2 3`, 2.5 px | Triangle | Direct label + legend swatch |
| Series 4 | `--chart-4` | Dash-dot `8 3 2 3`, 2 px | Diamond | Legend + table column |
| Series 5 | `--chart-5` | Long dash `10 4`, 2 px | Hollow circle | Legend + table column |
| Series 6 (raw points / baseline) | `--chart-6` | Raw dots (3 px radius) or thin solid 1.5 px | Cross / dot | Legend + table column |
| Macros | `--macro-*` | Always paired with explicit label (`Protein`, `Carbs`, `Fat`, `Energy`) and unit (`g`, `kcal`/`kJ`) | — | Never icon/bar only |
| Muscle-map roles | `--muscle-primary`, `--muscle-secondary`, `--muscle-body` | Warm red primary + lighter orange/yellow secondary on neutral grey body (≥ 3:1 primary vs body, ≥ 2:1 secondary vs body, ≥ 1.5:1 primary vs secondary; protan & deutan ΔE76 ≥ 21.5) | — | Paired with visible Primary/Secondary colour key and text list |
| Muscle-map heatmap | `--muscle-0..4` | Monotonic warm luminance ramp from neutral grey body through amber/orange to red in every theme (≥ 1.5:1 per step in Light/Light HC, ≥ 1.38:1 Dark / ≥ 1.43:1 Dark HC, ≥ 3.73:1 span) + colour key | — | Paired with visible colour key and numeric set/freshness list or table |
| Progress calendar | `--calendar-day-active`, `--calendar-day-empty` | App accent (`--accent`) on workout days with centred `--surface-raised` dot; neutral grey (`--muscle-0`) on rest days | Filled dot on active days | Paired with expandable weekly summary table |

---

## 3. Typography & Dynamic Type

- **Self-hosted Figtree Variable + system fallbacks (ADR-0002 amendment, 2026-12-08):** `--font-sans` and `--font-display` load **Figtree Variable** (`@fontsource-variable/figtree`, SIL OFL-1.1, upright `latin` + `latin-ext` `wght` WOFF2 subsets only, `font-display: swap`, `unicode-range`, precached by the service worker for offline use — zero requests leave the app's origin), followed by a metric-matched `'Figtree Fallback'` (`size-adjust` / ascent / descent overrides in `apps/web/src/app/styles.css` to minimise swap CLS) and native SF Pro / Segoe UI fallbacks. `--font-mono` stays system monospace for recovery kits (`XXXXX-XXXXX-…`), barcodes, and diagnostics logs.
- **iOS Dynamic Type (real-device effect unverified until K5):** Inside `@layer base`, `tokens.css` sets `html { line-height: 1.5; font-family: var(--font-sans); font-variant-numeric: tabular-nums; }` followed by `@supports (font: -apple-system-body) { html { font: -apple-system-body; font-family: var(--font-sans); line-height: 1.5; font-variant-numeric: tabular-nums; } }`. `-apple-system-body` drives the root font size from iOS Dynamic Type while the restated `font-family: var(--font-sans)` keeps Figtree active. Because the CSS `font` shorthand resets `font-family`, `line-height`, and `font-variant-numeric` (as well as `font-feature-settings`, `font-kerning`, and `font-optical-sizing`), every declared property is restated after it, and `contrast.mjs` statically asserts `font-variant-numeric: tabular-nums` follows every `font:` shorthand in the same rule.
- **Tabular numerals:** `html { font-variant-numeric: tabular-nums; }` is declared in `tokens.css` so calorie counters, rest countdowns, weights, reps, and table columns align vertically without jitter.
- **Reflow & 200% zoom:** Avoid fixed heights on text containers; use `ch`/`rem` minimums on numeric cells where layouts narrow (`SetRow` narrow rule in `components.md`); allow button labels and metric rows to wrap cleanly at 320 px width and 200% browser zoom. Line length on prose/help screens is capped at `--measure-prose` (`65ch`).

| Token | Size | Line height | Weight | Use |
|---|---|---|---|---|
| `--text-2xs` | `0.6875rem` | `1.3` | `700` | Uppercase section & KPI micro-labels (`--tracking-caps: 0.06em`, `--text-tertiary`) |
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
| Desktop (`--bp-desktop`) | `1024px` | Persistent `248px` (`--sidebar-w`) left sidebar + main content; split panes activate (`1fr` + `420px`) |
| Rail (`--bp-rail` / `--breakpoint-rail: 75rem`) | `1200px` | Today activates its 2-region grid (`minmax(0, 1fr)` main column + `336px` right `<aside>` rail) |
| Wide (`--bp-wide`) | `1440px` (tested up to `2560px`) | Centered shell max `1440px` (`--shell-max-w`) so reading widths never over-stretch |

### Spacing & radii
- **Base rhythm:** 4 px increments (`--space-1` = 4 px through `--space-16` = 64 px). Page outer padding is `--space-4` (16 px) on phone and `--space-6` (24 px) on desktop. Card internal padding is `--space-3` (12 px) on phone and `--space-5` (20 px) on desktop; gap between stacked cards is `--space-3` (12 px) on phone and `--space-4` (16 px) on desktop.
- **Radii (Graphite Grid):** Buttons & compact controls `--radius-sm` (8 px), inputs & cards `--radius-md` (10 px), sheets & modals `--radius-lg` (14 px), pills/badges `--radius-full`.
- **Elevation:** Relies primarily on surface step luminance (`--surface-canvas` → `--surface-raised` → `--surface-overlay`) paired with 1 px `--border-subtle` / `--border-default` hairlines and theme-tuned shadows (`--shadow-sm` on cards, `--shadow-lg` on sheets/modals — crisp neutral shadows in Light, deeper ambient shadows in Dark).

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
