VERDICT: PASS

# UI-theme phase A: independent review

- Reviewer: Claude Opus on Antigravity (Kavin's rule since 2026-12-08: Gemini Neon authors UI work and Claude Opus
  reviews it; this replaces the Sonnet reviewer named in the spec's Model line).
- Reviewed: `git diff d95ea21...HEAD` on `Kav1n/ui-theme-review` at cf78642 (the author's dbfe702 with integration
  d95ea21 merged in), plus `git log 6521625..dbfe702`.
- Contract: `docs/task-specs/UI-theme.md` phase A deliverables 1 to 6, its Tests section (without the phase B
  integration test), Allowed paths and Done; `docs/task-specs/reviews/_feature-review-common.md`; the coordinator's
  decisions of 2026-12-08 04:29 UTC (the `theme-init.js` entry in `chunkModules()`, rewriting smoke.spec.ts 126-142 and
  shell.spec.ts 418-431).
- **CI: skipped.** The coordinator ruled that reviews skip the full CI and that the batch CI on the merged result is
  the gate. I ran the targeted checks and probes listed under "Commands and evidence" instead.

## Issues (most severe first)

No blockers and no majors. I found no defect in the shipped behaviour: the boot script, the four token states, live
chart redraw, Figtree and the colour audit all hold up in the built app on Chromium and WebKit. The issues below are
test-coverage gaps, statements in the note that are wrong, and follow-ups.

1. **minor: the dark-theme axe pass covers fewer screens and dialogs than the spec asks for.**
   `e2e/theme.spec.ts:434-533` checks Today (plus Customize when visible), the food diary, the Train hub, the logger,
   Progress, Body, Targets, More and Settings, and on desktop also the shortcuts dialog and the command palette. The
   increased-contrast pass (`:535`) checks `/today` only. The spec (Tests, E2E) asks for "every primary screen and its
   main dialogs" in both themes. Missing from the dark pass: the Add food sheet (search, scan, quick add), food
   detail, the weekly check-in, routines and the routine editor, the exercise library and exercise detail, Programs,
   History, the finish dialog and summary, the share sheet, the Progress sub-tabs (Strength, Volume, Nutrition,
   Exercise), the Body sheets and photos, the sync popover and onboarding. Existing specs run those screens in light
   only, since Playwright defaults to light.
   Evidence: my sweep (below) made **156 axe runs** (WCAG 2.2 AA tags) and found **0 violations**. It covered up to 41
   screens and states per theme and viewport: 34 in light and 40 in dark at 1440x900, and 41 in each theme at 390x844. So nothing fails today, but nothing stops a dark-only regression either.
   Fix: add these routes to the theme loop in theme.spec.ts: `/food/<day>/add?tab=search`, `/checkin`,
   `/train/routines`, `/train/exercises`, `/train/history`, `/progress/strength`, `/progress/volume`,
   `/progress/nutrition`, plus the finish dialog on a seeded active workout. Seeds already exist in
   `e2e/fixtures/progress` and `e2e/fixtures/nutrition`. Run the HC pass on at least one dialog as well as `/today`.
2. **minor: the share image now follows the active theme, and the note doesn't say so.**
   `features/training/share/renderShareCard.ts:6,37-39` reads `:root` tokens at render time through
   `getComputedStyle(document.documentElement)`. The header comment still says "dark-theme tokens". After this change
   a user in the light theme exports a light PNG, and a dark-theme user exports a dark one. Deliverable 6 asks the note
   to say which exports keep their own fixed palette. `docs/notes/UI-theme.md:88` only says the training folder has
   "zero hardcoded colour hexes". Nothing breaks, because every token pair is a checked pair. Still, the share card's
   look now depends on a device setting, and that should be a conscious product choice.
   Fix: in the note, record that the share card follows the theme. Add a UI-refresh follow-up (training is
   off-limits here) to decide whether the card should always render with the dark palette, for example by reading
   tokens from a detached element with `data-theme="dark"`, and to fix the stale comment.
3. **minor: the manifest colour doesn't match the icon, though the note says it does.**
   `apps/web/vite.config.ts:118-119` sets `background_color` and `theme_color` to `#0e1116`.
   `docs/notes/UI-theme.md:76` says this "matches the dark forged-plate app icon … without an icon box seam". It
   doesn't. Sampled with sharp, the background of `public/icons/icon-512.png` and `icon-192.png` is **`#16191d`**
   (`BrandMark.tsx` also uses `#16191d`). The difference is small (about 3 L* units), and on the targets that matter
   (iOS, desktop) the manifest colour shows only briefly, so the user impact is close to zero.
   Recommendation for the launch colour: **keep `#0e1116`.** The manifest allows one value. A dark launch colour
   avoids a white flash in a dark room for dark-theme users. For light-theme users the pre-load frame is short and
   both `theme-color` metas take over at once: probe 1 shows the metas are correct before the module script runs.
   `#0e1116` also matches the dark canvas, the colour the app paints first in dark. Fix: correct the note's claim. As
   an option, regenerate the icons on `#0e1116` in the UI refresh. Whether iOS uses `background_color` for the
   standalone launch screen is **unverified** (real-iPhone checklist).
4. **nit: the "first paint" E2E reads computed styles, not a held paint.** `e2e/theme.spec.ts:229-277` samples the
   background at DOMContentLoaded. That shows the boot script ran before the module, not that no wrong frame was
   painted. My probe 1 closes this gap: with the module script held and the CSS loaded, pixel samples of real
   screenshots were exactly `rgb(243,245,248)` or `rgb(14,17,22)` in all 10 scenarios. Optional fix: hold
   `/assets/*.js` with `page.route` and sample a screenshot pixel, as probe 1 does.
5. **nit: the chart-redraw E2E uses a synthetic `StorageEvent`, and it compares only `toDataURL()` inequality.**
   `e2e/theme.spec.ts:400-431`. The comment says it is "the same path Settings uses", but Settings will call
   `writeStorage`, which notifies listeners in the same tab. Inequality would also pass on a blank canvas. My probe 6
   drove the real paths (a second tab writing `localStorage`, plus live `emulateMedia`) and checked the dominant
   canvas colours (below). Optional fix: assert that the grid colour equals `--chart-grid` before and after.
6. **nit: the smoke test can't tell the two schemes apart by `color-scheme`.** The rewritten `e2e/smoke.spec.ts` asserts
   computed `color-scheme: light dark` under both OS schemes. That is correct for System, since `:root` declares
   `light dark`, but it doesn't prove the resolved scheme. The token assertions do prove it. The shell HC test
   (`e2e/shell.spec.ts:418-431`) doesn't assert colour scheme at all. Optional: assert the active `theme-color` meta, or
   compare `getComputedStyle(body).backgroundColor` with the canvas token, which the test already partly does.
7. **nit: in Light HC, `--surface-raised` equals `--surface-canvas` (`#ffffff`, ratio 1.00).** Cards in Light HC are
   separated by borders alone. The borders pass 4.5:1 (contrast.mjs), so this is a design note, not an accessibility
   failure. In normal light the ratio is 1.09 and sunken against canvas is 1.07; both are deliberate and quiet.
8. **nit: `ChartContainer` also redraws when the OS scheme changes under an explicit Light or Dark choice.** That
   redraw changes nothing. It's harmless, cheap, and the listeners are cleaned up (probe 6).
9. **nit: `'Figtree Fallback'` uses one set of metric overrides for five different `local()` fonts**
   (`styles.css:4-14`). The overrides fit one face better than the others. The measured swap shift is tiny, so no
   action is needed: 0.0004 CLS with a 1500 ms font delay and 0.0000 attributable to the font at 300 ms (Chromium,
   390x844, seeded Today).

## Missing deliverables

None for phase A. Deliverables 1 to 6 are present. The phase B items (the Appearance control, the Figtree licence
entries, the phase B integration test) are out of scope for this review. Issue 1 is a partial gap in the Tests
section, not a missing deliverable.

## View on the author's deviations

- **vite.config.ts `chunkModules()` entry for `theme-init.js`:** matches the coordinator's decision exactly. The key is
  `"theme-init.js"` with one module, `"apps/web/public/theme-init.js"`, using the real `readFileSync(...).byteLength`.
  It throws if the file is missing, with no wildcard and no skip. `scripts/check-bundle.ts` is unchanged
  (`git diff d95ea21...HEAD -- scripts` is empty). Fine.
- **smoke.spec.ts and shell.spec.ts rewrites:** inside the permitted ranges (the shell edit stays within 418-431).
  They assert light and dark tokens and HC under both schemes, with values taken from the tokens. Fine, apart from
  the nit in issue 6.
- **`apple-mobile-web-app-status-bar-style` changed to `default`:** the right call. `black-translucent` gives white
  status-bar glyphs, which would be unreadable over the light canvas. Whether `default` plus `theme-color` tints the
  standalone bar correctly in both themes is **unverified on a real iPhone**, as the author says (K5).
- **ChartContainer fallback hexes updated to the new dark tokens:** fine (used only when a custom property is empty).

## Integration

- `git merge-tree --write-tree origin/Kav1n/feat-fitness-nutrition-app HEAD` (integration at 1437354): **clean**.
- `git merge-tree --write-tree origin/Kav1n/b8-review HEAD`: conflicts **only** in `apps/web/src/lib/storage.ts`,
  `apps/web/src/lib/storage.test.ts` and `apps/web/src/main.tsx`, as expected. `apps/web/package.json`,
  `vite.config.ts`, `e2e/shell.spec.ts` and `package-lock.json` auto-merge. UI-theme's side of each conflict is small
  and easy to resolve: storage.ts adds one line (`'castiron.theme'` in `DEVICE_KEYS`), storage.test.ts changes 3
  lines (the expected key list), and main.tsx adds 3 lines (the `initTheme` import, the Figtree import, the
  `initTheme()` call). Keep both sides in each file.

## Checked and fine

**Scope.** `git diff --stat d95ea21...HEAD` lists 23 files, all within Allowed paths and the coordinator's decisions.
Nothing changed under `packages/`, `apps/web/src/db`, `apps/web/src/features` (training included), `apps/server`,
`apps/web/public/_headers` (CSP) or `scripts/`. Allowed paths also covers `components.md` and the tests.

**Static checks.**
- `npx prettier --check` on the changed files: exit 0.
- `npm run lint:changed`: exit 0.
- `npm run typecheck`: exit 0.
- `npx vitest run apps/web/src/ui apps/web/src/app apps/web/src/lib --maxWorkers=2`: **21 files, 150 tests passed.**
- `node docs/design/tools/contrast.mjs`: **468 checks, all pass** (75 pairs x 4 states plus 84 CVD pairs; text 4.5:1,
  7:1 in HC; UI and charts 3:1, 4.5:1 in HC; muscle ramp steps of at least 1.5:1 and a span of at least 3:1; protan and
  deutan ΔE76 of at least 10).

**Bundle.** `npm run build` then `npm run check:bundle`: **PASS, 185.96 KB gzip** (cap 186.51 KB = 185.01 + 1.5;
14.04 KB headroom to 200 KB). `theme-init.js` is 1.10 KB raw and 0.48 KB gzip, counted in that total. I did not
rebuild the base; the base figure is the author's.

**Tokens (deliverable 1).** Checked with a script (`/tmp/uitr/tokens-check.mjs`):
- `docs/design/tokens.css` and `apps/web/src/ui/tokens.css` are byte-identical (`cmp`).
- `:root` has 152 custom properties before and after, **none removed or renamed**.
- The Light HC and Dark HC media and attribute mirrors are property-identical (3 mirror pairs).
- The dark `@media` block equals `[data-theme='dark']` except that `color-scheme: dark` appears only on the attribute
  block, which is intentional because `:root` keeps `light dark` for System.
- The `forced-colors: active` block is byte-identical to d95ea21.
- Every `var(--x)` used in `apps/web/src` is defined, apart from `--tabbar-height` (it has a fallback) and
  `--trigger-width` (set by React Aria at runtime).
- Computed contrast in the browser matches contrast.mjs. Light values: text-primary on canvas 16.29, text-tertiary on
  canvas 5.25, border-control 3.72, focus ring 6.27, chart-3 4.40, chart-4 4.24. I also checked one pair contrast.mjs
  doesn't list: text-tertiary on surface-sunken in light is 4.89 (passes).
- All 8 combinations of `data-theme`/media and `data-contrast`/media resolve to the same tokens.

**Boot and first paint (deliverable 2), probe 1** (`.shots/UI-theme-review/probe1.mjs`, built app on :4989).
Scenarios: stored light, stored dark, no key, stored `"purple"` and a throwing `Storage`, each under OS light and OS
dark; Chromium, then WebKit.
- With the module script held (CSS loaded, React not mounted), `data-theme` is set only for an explicit choice. The
  background is the right canvas in every case: on Chromium, screenshot pixel samples are exactly `243,245,248` or
  `14,17,22` in all 10 scenarios.
- The `color-scheme` meta is `light`, `dark` or `light dark`. The `theme-color` metas are both set to the chosen
  colour for an explicit choice, and `#f3f5f8` and `#0e1116` with media for System.
- With the CSS also held, Chromium paints nothing (render-blocked), so no paint happens before the stylesheet.
- Built `dist/index.html` order: `<script src="/theme-init.js">` (classic, line 10), then the module script (line 20),
  then the stylesheet (line 80). There is no inline script or style.
- Chromium logged zero CSP violations and zero console errors. In WebKit the DOM values are identical. The single
  `style-src-elem inline` report in WebKit comes from Playwright's screenshot style injection, not from the app:
  `csp-wk.mjs` gives `[]` without a screenshot and one report with one.
- The served `/theme-init.js` has `cache-control: no-cache` (it is unhashed, so revalidating is correct). The Figtree
  woff2 has `public, max-age=31536000, immutable`.

**Theme module, probe 2.**
- System follows live `emulateMedia` changes without a reload.
- Real cross-tab `localStorage` writes all apply in the other tab: `dark`, `light`, remove, invalid (`sepia`) and
  `clear()`.
- An explicit choice ignores OS changes.
- IndexedDB (`castiron`, 360 records) holds no theme anywhere, so it is never synced.
- `castiron.theme` is in `DEVICE_KEYS`. `deleteDatabase()` (`db/account.ts:126-133`, called on Sign out and remove)
  clears every device key, which `db/store-lifecycle.test.ts:312` covers.
- Unit tests cover read and write, System following the media query, the metas, `DEVICE_KEYS`, and `theme-init.js`
  with stored light, stored dark, System, an invalid value and throwing storage.

**Charts (deliverable 4), probe 6** (`.shots/UI-theme-review/specs/charts.spec.ts`, 1440x900).
- On `/progress`, `/progress/nutrition` and `/progress/exercise/<bench>`, the dominant canvas colours switch correctly
  through this sequence: System light, live OS dark, explicit light from a second tab, explicit dark from a second
  tab, explicit dark with `prefers-contrast: more`, and back to System light. Grid `221,226,233` becomes `38,46,58`
  becomes `102,114,130` (HC). The series becomes lavender `84,43,166` in light, `184,166,248` in dark and
  `200,184,255` in dark HC. Axis text matches the tokens.
- **Leak test:** after 10 in-app round trips Today ↔ Progress there is 1 live theme MutationObserver (11 created) and
  the MediaQueryList listener counts are unchanged. After leaving Progress there are 0 observers, the
  `prefers-contrast` listener count is 0, and the remaining `prefers-color-scheme` listener is `theme.ts`'s global
  one. No leak.

**Figtree (deliverable 5), probe 7.**
- Exactly two woff2 files are emitted: latin 20,156 B and latin-ext 10,280 B, 30,436 B in total, well inside the
  ADR-0002 §4 budget. No italic files are emitted.
- The CSS uses `font-display: swap` and `unicode-range`. Both woff2 files and `theme-init.js` are in the `sw.js`
  precache.
- `document.fonts.check` passes and Figtree is the computed family in Chromium and WebKit; offline use is covered by
  theme.spec on both projects.
- Figtree honours `tabular-nums`: `1111` and `0000` are both 100 px wide with tnum, against 68 and 104 px without, in
  Chromium (WebKit gives 99.69 and 99.69).
- The `html` computed `font-variant-numeric` is `tabular-nums`, and the `-apple-system-body` `@supports` block
  restates family, line-height and tnum.
- CLS on a seeded Today at 390x844 (Chromium):
  - normal load: 0.129
  - font delayed 300 ms: 0.134
  - font delayed 1500 ms: 0.134, with the swap itself 0.0004
  - font blocked: 0.134

  The 0.11 shift comes from lazy Today cards, not from the font, as the author says. That is a UI-refresh follow-up.
  WebKit has no Layout Instability API, so the WebKit CLS can't be measured.

**Hardcoded colours (deliverable 6).** A repo scan found only `ask-ai/photo.ts:146` `#ffffff` (a JPEG matte, fine),
the ChartContainer fallbacks, `BrandMark.tsx`'s fixed logo colours (fine on both themes) and `theme.ts`
`THEME_COLORS` (equal to the canvas tokens). There are no Tailwind palette or white/black utilities, no literal SVG
fills, and every shadow and scrim goes through tokens (light scrim `#0e11167a`, dark `#07090db3`).

**Forced colours.** The focus outline is a solid, visible 3 px in both themes. See follow-up 3 for a forced-colours
issue that predates this task.

**Design (sweep).** Spec `.shots/UI-theme-review/specs/sweep.spec.ts` against the built app on :4989. It seeds
records, then visits 32 routes plus the finish dialog and summary, the share flow, the sync popover, a toast and 5
empty states, in light and dark, at 1440x900 and 390x844 (Chromium). That came to 156 axe runs with 0 violations.
The first 1440 light run stopped after the finish summary because a share click hung in my script; I did not rerun
it, because the same steps passed at 390. I looked at Today, the food diary, Add food with results, the
logger, the finish summary with the muscle map, Progress overview and Volume, Body, check-in and onboarding in light,
and Today and the sync popover in dark. The light theme reads as the Graphite Grid direction and doesn't look
generic:
- The cool `#f3f5f8` canvas and white cards are separated by hairlines.
- Lavender is kept to primary actions, the active nav item, links and the chart series.
- The uPlot grid and axes are quiet.
- The muscle map ramp stays legible in light.
- Dark keeps the same hierarchy.

I found no unreadable text, no invisible control and no element left with dark-only colours. The blue `--info` stripe
on Today's active-workout card sits next to the lavender accent. That is a palette choice for the UI refresh, not a
defect.

**E2E** (one spec file per run, desktop-chromium unless noted, `--workers` at most 2, port 4969, built app):

| Spec | Result |
|---|---|
| theme | 12/12 (50 s) |
| theme on iphone-webkit (nice, `--workers=1`) | 12/12 (2.3 min) |
| shell | 17/17 |
| nutrition-diary | 6/6 |
| nutrition-add | 2/2 |
| nutrition-today | 3/3 |
| training-logger | 5/5 |
| onboarding-flow | 9/9 |
| body-weight | 20/20 |
| targets-editor | 11/11 |
| checkin-flow | 10/10 |
| progress-nutrition | 13/13 |
| db-csp | 1/1 |
| smoke | 9/9 |

There were no WebKit timeouts, so no reruns were needed.

## Unverified

- Everything on a real iPhone (K5):
  - the standalone status bar with `default` plus `theme-color` in both themes
  - the launch screen colour
  - Dynamic Type with Figtree, and the real `-apple-system-body` size: Playwright WebKit reports 16 px, while iOS
    defaults to 17 pt
  - whether the `local('SF Pro Text')` fallback resolves on iOS
- Pixel-level first paint in WebKit: the screenshot timed out while scripts were held, so only DOM and computed-style
  values were checked there.
- The base bundle (185.01 KB) was not re-measured.

## Follow-ups (not findings against this task)

1. UI refresh: decide whether the share card always renders with the dark palette, and fix its "dark-theme tokens"
   comment (issue 2).
2. UI refresh: size the Today card placeholders to remove the 0.11 CLS caused by lazy cards.
3. Pre-existing, forced colours: in Chromium's forced-colours emulation (light), the active nav item
   (`[aria-current='page']` with `Highlight`/`HighlightText`) and the brand link show their label as a white box.
   Chromium paints its Canvas-coloured text backplate behind white `HighlightText`, so the label is unreadable
   (`.shots/UI-theme-review/forced-light-today-1440.png`). The forced-colours block is byte-identical to d95ea21, so
   UI-theme didn't introduce this; I didn't re-check it on a base build. Likely fix: `forced-color-adjust: none` on
   the selected-state rule (it already uses system colours). Real Windows High Contrast is unverified.
4. Optional: regenerate the app icons on `#0e1116` so the manifest colour and the icon tile match (issue 3).

## Commands and evidence

The bash env line from the dispatch, with `E2E_PORT=4969`, ran first in every session.

- Static: `npx prettier --check <changed files>`; `npm run lint:changed`; `npm run typecheck`;
  `npx vitest run apps/web/src/ui apps/web/src/app apps/web/src/lib --maxWorkers=2`;
  `node docs/design/tools/contrast.mjs`.
- Build and bundle: `npm run build`; `npm run check:bundle`.
- E2E: a sequential chain of single-spec runs, `timeout … npx playwright test e2e/<spec>.spec.ts
  --project=desktop-chromium`, plus theme on iphone-webkit under `nice -n 10` with `--workers=1`.
- Probes: a probe server I started on :4989 (`node apps/server/src/node.ts` serving the built dist, in-memory DB),
  stopped at the end. Probe scripts, specs and screenshots are in the gitignored `.shots/UI-theme-review/`:
  - `probe1.mjs`: first paint
  - `probe2.mjs`: live and cross-tab
  - `probe3.mjs`: computed contrast and forced colours
  - `probe7.mjs`: fonts, CLS and tnum
  - `csp-wk.mjs`: the WebKit CSP origin check
  - `specs/charts.spec.ts`: redraw and leak
  - `specs/sweep.spec.ts`: axe and screenshots
  - `forced.mjs`

  These ran with `pw.config.ts` (1 worker, no web server).
- Headers: `curl -sI http://localhost:4989/theme-init.js` and `/assets/figtree-latin-ext-wght-normal-*.woff2`.
- Icons: background pixels sampled from `apps/web/public/icons/icon-{192,512}.png` with sharp.
- Merges: `git merge-tree --write-tree --name-only origin/Kav1n/feat-fitness-nutrition-app HEAD` and the same for
  `origin/Kav1n/b8-review`.
