# D2 review — dark-only theme, lavender accent

VERDICT: PASS

Reviewer: claude-sonnet (high). Author: gemini-neon. Branch `Kav1n/d2-dark-lavender`, HEAD `2c5cb5c`.
Issues: 0 blocker, 0 major, 1 minor (pre-existing, not a D2 regression), 3 nit.

## CI and checks

| Check | Result |
|---|---|
| `npm run ci` (E2E on `E2E_PORT=4961`) | exit 0 |
| Vitest | 61 files passed (61), 1596 tests passed (1596) |
| E2E (desktop-chromium, iphone-webkit, desktop-webkit) | 75 passed, first run, no flake and no re-run needed |
| `check:bundle` | PASS, 123.96 KB gzip initial JS (76.04 KB headroom) |
| `npm audit --audit-level=high` | exit 0 (4 moderate advisories in `workbox-build`, pre-existing) |
| `node docs/design/tools/contrast.mjs` | exit 0. 75 pairs across Dark and Dark HC, 42 CVD pairs, 234 checks, ALL PASS. Block parity IDENTICAL |
| Hand-computed contrast | `--accent-text` `#c4b5fd` on canvas `#16191d` = 9.55; `--text-on-accent` `#141619` on `#b8a6f8` = 8.50; `--focus-ring` `#7cb7ff` on raised `#1f2328` = 7.58; HC `--accent-text` `#d4c8ff` on overlay = 10.78 and on selected = 9.20. All match the tool |
| Tamper 1: `--accent-text` lowered to `#5a4a9a` in both `tokens.css` files | `tokens.contrast.test.ts` fails with the exact pair and ratio (2.42:1 < 4.5:1) |
| Tamper 2: only the web copy differs by one hex digit | "matches docs/design/tokens.css verbatim" fails |
| Restore | Both files restored byte for byte; `git status` clean |

## Focus items

1. **Dark only.** Grep over `apps/`, `e2e/`, `scripts/` and `docs/design/` (minus `ia.md`, `content.md`, `screens/`) for `prefers-color-scheme`, `data-theme`, `castiron.theme`, `theme-init`, `light-dark(`, `color-scheme: light`: the only hits are the two required negative assertions (`tokens.contrast.test.ts:207`, `e2e/smoke.spec.ts:114-129`) and one prose line in the `tokens.css` header. `lib/theme.ts`, `theme.test.ts` and `public/theme-init.js` are gone, `lib/index.ts` no longer exports them, `castiron.theme` is out of `DEVICE_KEYS`, and nothing imports them. Own run with `colorScheme: 'light'` at 390x844 and 1440x900: canvas `rgb(22, 25, 29)` and `localStorage` has no keys. PASS.
2. **Lavender.** `--accent #b8a6f8` is 253° 85% 81%, soft lavender, neither blue nor pink. Hover `#cabcfc` and pressed `#9f89f2` are clearly different from rest. `--accent-soft #29223f` reads as a lavender tint; the selected sidebar row and the Add/Review buttons look deliberate. Text on accent fills is dark ink (8.50:1). No leftover orange in `apps/`, `e2e/`, `scripts/`, `docs/design/` (grep for `ff8a4c`, ember, orange, burnt, `fafaf9`, `#1b1f23`: clean). PASS.
3. **Contrast holds.** See table. `contrast.mjs` thresholds are unchanged from D1 (diff shows only theme-block removal, plus three added accent pairs: on-accent/pressed, accent-text/overlay and accent-text/selected). PASS.
4. **Colour vision.** Machado protan and deutan dE76 >= 10 is still enforced for all 15 chart pairs and 6 core macro pairs, both themes. Worst protan is 14.1 and worst deutan is 20.8. The note says why `--macro-fat`/`--chart-5` moved (plum too close to lavender) and why protein/`--chart-1` moved (protan dE 1.2 against the new accent). PASS.
5. **Increased contrast and forced colours.** `@media (prefers-contrast: more)` and `:root[data-contrast='more']` blocks are property-identical (`contrast.mjs` and the unit test both check it). Accent text is at least 9.20:1 on every surface in HC. The forced-colors block is unchanged from the base apart from its header comment. HC screenshot (own and author's) is readable throughout. See issue 1 for a forced-colours rendering problem that predates D2.
6. **Icons and head.** `apps/web/icons/mark.svg` is byte-identical to `docs/design/assets/mark.svg` (`fc /b`). I rendered `mark.svg` with the generator's own method and all four committed PNGs (`icon-192`, `icon-512`, `icon-maskable-512`, `apple-touch-icon`) are hash-identical. Maskable 512: farthest non-canvas pixel is 178.1 px from the centre and 0 pixels lie outside r=205. The favicon uses the same art with rounded corners. `index.html` has one `theme-color #16191d` with no media attribute, `color-scheme dark`, and `black-translucent`, and no `theme-init.js` script. `vite.config.ts` manifest `background_color` and `theme_color` are both `#16191d`. `BrandMark.tsx` fills match the icon. PASS.
7. **Mockups.** Three HTML files and six `-dark.png` exist (390x844 and 1440x900). No `-light.png` remains. I looked at today, food-diary and workout-logger: no light surfaces, macro colours distinct (azure, gold, apricot, lavender ring), focus and selected states readable. PASS.
8. **Scope.** `git diff --stat Kav1n/feat-fitness-nutrition-app...HEAD` touches only allowed paths plus the four coordinator-approved extras (`apps/web/icons/mark.svg`, `generate-icons.mjs`, `MoreHub.tsx`, `Shell.tsx`) and `Shell.test.tsx` (nit 2). Nothing under `db/`, `main.tsx`, `boot.ts`, `ia.md`, `content.md`, `screens/`, PRD, ARCHITECTURE or `docs/task-specs/**` changed. PASS.

## Safe-area top (Shell.tsx / styles.css)

`.shell-banners` wraps the banner slot and pads `var(--safe-top)` only when non-empty (`:empty` collapses it), `.shell-banners:not(:empty) + main { --safe-top: 0px }` stops page headers from padding it a second time, `NotFound` adds it once, and the skip link is moved above the inset. The author's `--safe-top: 47px` screenshots show the banner at y=59 (47+12) and no double padding; the unit and E2E tests assert the pixel values. MoreHub subtitle is now "Units, diary and training".

## Looks (own screenshots, 390x844 and 1440x900, `colorScheme: 'light'` emulated)

Today, More, Settings, Not-found (what `/food` and `/train` render until their features land), command palette (1440), Keyboard-shortcuts dialog (both sizes), HC and the author's safe-top shots. Everything is dark with lavender used sparingly and consistently: primary button, active nav icon/label, switch track, focus ring (blue, 8.46:1), links. Text is readable everywhere, including HC. The look is deliberate and polished. The PNG icon (lavender open C with a white sleeve on iron) is clean at 512.

## Issues

1. **minor (pre-existing, not caused by D2; recommend a follow-up task)** — `docs/design/tokens.css:~490-500` (forced-colors selected rule, unchanged from D1) with `apps/web/src/app/Shell.tsx:221,241` and the mobile tab bar. With `emulateMedia({ forcedColors: 'active' })` at 390x844 (Chromium), the active bottom-tab label ("Today" on /today, "More" on /more) renders as a solid white box under the icon: the text is `HighlightText` white and a white rectangle sits behind it, so the label is unreadable. Computed styles on the anchor and span are fine (white text on `rgb(55,0,110)`), so the cause is likely Chromium's forced-colors text backplate; I did not confirm that. Real Windows High Contrast may differ, so check it on a real device. The forced-colors rules did not change in D2, so it is not a D2 regression. Fix in a later UI task: in the forced-colors block add `[aria-current='page'] * { background-color: transparent; }` (and the same for `[aria-selected='true']`), re-screenshot the tab bar with forced colours on, and add that screenshot to the shell E2E.
2. **nit** — `apps/web/src/app/Shell.test.tsx` is not in the D2 allowed paths or the coordinator's list. The change is paired with the approved Shell.tsx and MoreHub edits (banner slot, safe-top, subtitle), so I accept it; the next note should list it as a scope exception from the start. No fix needed.
3. **nit** — `apps/web/src/ui/tokens.contrast.test.ts:97-193` re-declares the full pair list that `docs/design/tools/contrast.mjs` (`PAIRS`) already holds, so the two can drift. Exact fix (optional): export `PAIRS` from a small shared module, or add a test that asserts the test's pair count equals the `contrast.mjs` count (75 checks / 2 themes).
4. **nit** — `apps/web/src/ui/ChartContainer.tsx:123-132` keeps hard-coded hex fallbacks (`#9aa5b1`, `#2b3037`, `#3b9aff`) that duplicate token values and will drift on the next palette change. Exact fix (optional): derive the fallbacks from one exported constant next to the tokens, or drop them and fail loudly in headless tests.

## Real-iPhone follow-ups (from the author's note, agreed)

Status bar dark and content not covered (standalone mode, with and without a banner and on NotFound); Home Screen icon has no white border; Increased Contrast on iOS switches to Dark HC. Add: Windows High Contrast active-tab label (issue 1).

## Cleanup

Probe scripts and screenshots were written to the OS temp dir and removed. The CI output directories (`coverage/`, `playwright-report/`, `test-results/`, `apps/web/dist/`) were removed; the author's gitignored `.shots/` is left in place. No tracked file was changed apart from this note.
