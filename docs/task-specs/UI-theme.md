# UI-theme — Light and dark themes with a theme setting, Figtree, and the Graphite Grid lavender tokens

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover). `AGENTS.md` and this spec win where they differ from those two files.
- Model: gemini-4-neon-high (the designer of the UI directions; reviewer: claude-sonnet-5-5-high).
- Worktree: `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions` (the designer's), on a new branch
  `Kav1n/ui-theme` made from the local integration branch: `git switch -c Kav1n/ui-theme
  Kav1n/feat-fitness-nutrition-app`. The `Kav1n/ui-directions` branch stays as it is (pushed at `e0e9c93`); read its
  files with `git show origin/Kav1n/ui-directions:<path>`. Commit on `Kav1n/ui-theme` and push it. E2E port 4966.
- Environment: the Linux build server. Use the bash lines in `AGENTS.md` (Environment, Linux build server), not the
  PowerShell lines in `_build-common.md`. Follow the server CPU rules and the kill rule there.
- Setup after the switch: `npm ci` (the integration lockfile has no Figtree yet), then `npm run data:ensure`.
- Runs next to HV-1, HV-2 (training features) and UI-glyphs (training components). B8 (settings, about, data,
  diagnostics) is in its last fix round and merges into the integration branch in the next hours. Work in two
  phases (below); the Settings and licence parts wait for B8.
- Area: `apps/web/src/ui/tokens.css` and the tokens' tests, `apps/web/index.html`, `apps/web/public/theme-init.js`
  (new), a theme module, `ChartContainer`, `lib/storage.ts`, the app's global CSS and font, and after B8 the
  Settings and about/licences screens.
- Source: Kavin's decisions of 2026-12-08: light and dark themes that follow the device, with System, Light and Dark
  in Settings (02:35 UTC); Hevy's font where the licence allows, which is Figtree (02:45); direction 2, Graphite Grid,
  with Castiron's lavender instead of the steel blue (03:37). PRD PL-9; ADR-0002 amendment of 2026-12-08.
- Merge order: this task merges after B8, HV-1 and HV-2, so the new look applies once the features are in. The UI
  refresh (components and layout, `UI-refresh` in `docs/TASKS.md`) builds on it afterwards.

## Goal
Give Castiron a light theme next to the dark one, a System, Light and Dark setting that applies before the first
paint, the Figtree typeface served from the app's own origin, and the Graphite Grid lavender colour tokens in light,
dark and both increased-contrast modes. Components keep their shapes and layout in this task; the UI refresh changes
those.

## Read
- `docs/notes/UI-directions.md` (your own note): "Shared Foundations" 1 and 4, Direction 2, "Implementation Hour
  Estimates" rows 1, 2 and 5, and "Lavender revision".
- `git show origin/Kav1n/ui-directions:apps/web/public/design-directions/graphite-lavender.css` (the token values),
  `.../figtree.css`, `.../switcher.js`, and `design-directions/check-directions-contrast.mjs` (the 468-check audit).
- ADR-0002 §2, §3 and §4 with the A1x amendment (2026-12-06) and the 2026-12-08 amendment; PRD PL-8 and PL-9;
  `docs/design/tokens.md`, `docs/design/tokens.css`, `docs/design/tools/contrast.mjs`, `docs/design/components.md`.
- Code: `apps/web/src/ui/tokens.css` and `tokens.contrast.test.ts`; `apps/web/src/app/styles.css`; `apps/web/index.html`
  (the `color-scheme` and `theme-color` metas, `apple-mobile-web-app-status-bar-style`); `apps/web/vite.config.ts`
  (manifest colours; the precache globs already include `js` and `woff2`); `apps/web/src/lib/storage.ts`
  (`DEVICE_KEYS`) and `apps/web/src/db/account.ts` (Sign out and remove data clears every device key);
  `apps/web/src/ui/ChartContainer.tsx` (reads tokens once with `getComputedStyle`); `apps/web/public/_headers` and
  `apps/server/src/security-headers.ts` (the CSP: `script-src 'self'`, `style-src 'self'`, `font-src 'self'`);
  `e2e/support/test.ts` (`expectNoAxeViolations`) and `playwright.config.ts`.

## Deliverables
### Phase A (start now)
1. **Tokens.** Port the graphite-lavender palette into `apps/web/src/ui/tokens.css`: light and dark, each with its
   increased-contrast variant (`@media (prefers-contrast: more)` and the `[data-contrast='more']` mirror, kept
   property-identical), and keep the `forced-colors: active` rules working in both themes. Keep today's token names
   and add only the tokens the palette needs. With no stored choice, or if the boot script did not run, CSS alone
   follows `prefers-color-scheme`; an explicit Light or Dark choice is expressed as `data-theme` on `<html>`. Update
   `docs/design/tokens.css` and `tokens.md` to match, and extend `docs/design/tools/contrast.mjs` and
   `tokens.contrast.test.ts` to all four states (light, dark, light increased contrast, dark increased contrast): text
   4.5:1 (7:1 increased), controls and charts 3:1 (4.5:1 increased), the muscle-map ramp steps, and the colour-blind
   separation checks from your audit.
2. **Theme setting and boot.** A device-local key `castiron.theme` (`system` | `light` | `dark`, default `system`;
   added to `DEVICE_KEYS`, so Sign out and remove data clears it; never synced). A render-blocking same-origin
   classic script `/theme-init.js` in `apps/web/public/`, loaded from `<head>` before the styles, applies the stored
   choice before the first paint: no flash of the wrong theme, no inline script, no CSP change. A small typed theme
   module (for example `apps/web/src/app/theme.ts`) reads and writes the setting, follows `prefers-color-scheme`
   changes while on System, and keeps `<meta name="theme-color">` right (one meta per scheme with `media`, both
   rewritten for an explicit choice). `<meta name="color-scheme">` and `:root` declare `light dark`.
3. **iOS and the manifest.** The standalone iPhone status bar must stay legible in both themes: check what
   `apple-mobile-web-app-status-bar-style` does with a light page (WebKit and Apple documentation; cite the sources),
   choose, and record why. The manifest has one `theme_color` and one `background_color`: choose values that work
   with both themes (the launch screen) and record why.
4. **Charts.** `ChartContainer` re-reads the tokens and redraws when the theme or the contrast mode changes (a
   `MutationObserver` on `<html>` attributes plus `matchMedia` listeners), with no leak when unmounted.
5. **Figtree.** Add `@fontsource-variable/figtree` (SIL OFL 1.1) to `apps/web`, use the upright latin and latin-ext
   `wght` subsets only, with `font-display: swap` and `unicode-range`; the files are emitted by Vite and precached by
   the service worker, so the font works offline; no request leaves the app's origin. Put Figtree first in
   `--font-sans` (and the display stack), keep the system fallbacks, keep iOS Dynamic Type (`-apple-system-body`
   sets the size, Figtree the family), and keep `tabular-nums` where numbers line up. Keep the layout shift from the
   font swap small (fallback metrics with `size-adjust` or similar; measure the Today page's CLS) and report the font
   bytes against ADR-0002 §4.
6. **Hardcoded colours.** Find colours that bypass the tokens (`#…`, `rgb(…)`, `white`/`black` utilities, fixed
   overlays) and break the light theme; replace them with tokens. Exports with their own fixed palette (the share
   image) may stay as they are; say which in the note. No shape or layout changes.

### Phase B (when the coordinator says B8 is merged)
7. Merge `Kav1n/feat-fitness-nutrition-app` into your branch (`npm ci` if the lockfile changed), then add an
   **Appearance** control (System, Light, Dark; a radio group with visible labels, keyboard operable, announced
   state) at the top of B8's General settings section, with its copy in the settings copy module; the change applies
   at once and survives a reload.
8. **Licences:** Figtree's entry in B8's `features/settings/about/oss-notices.json` (its completeness test must pass)
   and a row in `docs/DATA_LICENSES.md` (name, version, SIL OFL 1.1, copyright line, upstream URL, self-hosted).

## Tests
Everything in `_feature-common.md`, except as below, plus:
- **Unit (Vitest):** the token contrast and parity checks in all four states; the theme module (read, write,
  System following the media query, the theme-color metas, the key in `DEVICE_KEYS`); `theme-init.js` (stored
  light, stored dark, System, a stored value that is not valid, storage that throws); `ChartContainer` redraws on a
  theme change and cleans up.
- **Integration (Vitest + Testing Library):** the Appearance control writes the key, updates `<html>` at once, and is
  keyboard operable (phase B).
- **E2E (Playwright), new `e2e/theme.spec.ts`:** the first paint already has the chosen theme's background for
  stored Light, stored Dark and System in both device schemes; the choice survives a reload; the theme-color metas
  follow; a chart redraws after a switch; no CSP violation and no third-party request (Figtree comes from the app's
  origin, also offline after the service worker installs). **Both themes in the axe gate:** Playwright's default
  colour scheme is light, so after this change the existing specs run in the light theme; add a dark pass that runs
  `expectNoAxeViolations` on every primary screen and its main dialogs, or set the projects' colour scheme and add
  the other pass, so that every primary screen is checked in both themes. Run at 390×844 and 1440×900.
- **Do not run `npm run ci`, full E2E or coverage runs.** Targeted checks only, as `AGENTS.md` says: `npx prettier
  --check` on your files, `npm run lint:changed`, `npm run typecheck`, the Vitest files you touch or add, `npm run
  build` then `npm run check:bundle`, and single E2E spec files with `--workers=1` (WebKit under `nice -n 10`), each
  under `timeout`. Run `e2e/theme.spec.ts` on desktop-chromium and iphone-webkit, and `e2e/shell.spec.ts`,
  `e2e/smoke.spec.ts` and one chart spec (`e2e/progress-overview.spec.ts`) on desktop-chromium. The coordinator's
  batch CI runs everything at the merge gate.
- **Bundle:** the initial-route gzip may grow by at most 1.5 KB over your base (measure the base first; 185.01 KB at
  `d65b64a`); the font files are reported separately (bytes per file, and that they are precached).

## Allowed paths
- `apps/web/src/ui/tokens.css`, `apps/web/src/ui/tokens.contrast.test.ts`, `apps/web/src/ui/ChartContainer.tsx` and its
  test, `apps/web/src/app/styles.css`, a new theme module in `apps/web/src/app/` with tests, `apps/web/src/main.tsx`
  (the font import), `apps/web/public/theme-init.js` (new), `apps/web/index.html`, `apps/web/vite.config.ts` (the
  manifest colours only), `apps/web/src/lib/storage.ts` (the key), `apps/web/package.json` and `package-lock.json`
  (Figtree only).
- Small colour-only edits in `apps/web/src/ui/` components and feature files where a hardcoded colour breaks the
  light theme, each listed in `docs/notes/UI-theme.md`.
- Phase B: B8's General settings section and settings copy module, and `features/settings/about/oss-notices.json`.
- `e2e/theme.spec.ts` (new); `e2e/support/test.ts` and `playwright.config.ts` only for the colour-scheme pass
  (keep every worker and thread cap as it is).
- `docs/design/tokens.css`, `docs/design/tokens.md`, `docs/design/tools/contrast.mjs`, `docs/design/components.md`
  (theme notes), `docs/DATA_LICENSES.md` (the Figtree row), `docs/notes/UI-theme.md`, and the shared files in
  `docs/task-specs/_feature-common.md`.
- Not allowed: `packages/core`, `db/` (except reading), `features/training/` (HV-1, HV-2 and UI-glyphs work there;
  colour fixes in training files go in your note as follow-ups for the UI refresh), `apps/server` and the CSP
  headers (no change is needed; if one is, stop and ask), the `Kav1n/ui-directions` branch.

## Done
Phase A and phase B are built and tested; the targeted checks pass; screenshots are in `.shots/UI-theme/` (Today,
the food diary, the logger, a chart screen and Settings at 390×844 and 1440×900, each in light, dark and both
increased-contrast modes); `docs/notes/UI-theme.md` (outcome, files changed, commands run with results, the token
mapping and every ratio, the status-bar and manifest choices with sources, the hardcoded colours fixed and left,
bundle and font bytes before and after, open issues, follow-ups for the UI refresh) is committed and pushed. When
phase A is done, commit, push and send worker_done with "phase A" in the subject (commit hash, checks, bundle); the
coordinator then hands you phase B, at once if B8 is already merged. Send worker_done again after phase B.
