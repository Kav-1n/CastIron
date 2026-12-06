# D2-review — Independent review of task D2 (dark-only theme, lavender accent)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: D2 (`docs/task-specs/D2.md`), author **gemini-4-neon**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/d2-dark-lavender` (branch `Kav1n/d2-dark-lavender`).
- Output: `docs/notes/D2-review.md`, committed alone as `docs(notes): D2 review`.
- Extra reading: `docs/design/tokens.md` and `tools/contrast.mjs` as they were before D2
  (`git show Kav1n/feat-fitness-nutrition-app:docs/design/tokens.md`), and `docs/notes/D1-review.md` for the checks D1
  had to pass.

## Focus items (in addition to the common checks)
1. **Dark only, everywhere D2 owns.** Search `apps/`, `e2e/`, `scripts/` and `docs/design/` (except `ia.md`,
   `content.md` and `screens/`) for `prefers-color-scheme`, `data-theme`, `castiron.theme`, `theme-init`,
   `light-dark(` and `color-scheme: light`: no hits. Task specs, ARCHITECTURE, PRD and those three design docs are
   swept on the integration branch, so old theme lines there are expected on this branch and are not a finding. With
   `emulateMedia({ colorScheme: 'light' })` the app still renders the dark canvas. `lib/theme.ts` and
   `public/theme-init.js` are gone and nothing imports them.
2. **Lavender, really.** Read the final accent ramp. `--accent` is a soft lavender (hue about 250–262°, light, not
   blue and not pink). Hover and pressed states are visibly different from rest. `--accent-soft` reads as a lavender
   tint on the dark surfaces. Text on accent fills is dark ink. Judge the screenshots at full size and say whether the
   result looks deliberate and polished, not just compliant.
3. **Contrast holds.** Run `node docs/design/tools/contrast.mjs` yourself: exit 0, two themes (Dark, Dark HC), all
   pairs at or above D1's minimums. Recompute three pairs by hand from the hex values (accent text on canvas, text on
   accent fill, focus ring on raised surface). `tokens.contrast.test.ts` fails if you lower one value below its
   minimum or make the two `tokens.css` files differ (try both, then restore).
4. **Colour-vision checks kept.** `contrast.mjs` still enforces the Machado 2009 protan and deutan ΔE76 ≥ 10 rule for
   every chart and macro pair. No threshold was relaxed. If a series hue moved, the note says why.
5. **Increased contrast and forced colours.** The `prefers-contrast: more` blocks and their `[data-contrast='more']`
   mirrors are property-identical. Accent text reaches 7:1 on every surface in HC. The forced-colors rules are
   unchanged from D1.
6. **Icons and head.** The PNG icons are regenerated from the recoloured SVG by `npm run icons` and match it. The
   maskable artwork stays inside the 80% safe zone (check the 512 PNG: nothing outside the central circle of
   radius 205 px). `index.html` has one `theme-color`, `color-scheme` dark and the `black-translucent` status bar. The
   shell pads `env(safe-area-inset-top)`.
7. **Mockups.** The three mockups exist at both sizes in the dark theme only. No `-light.png` remains.
8. **Scope.** `git diff --stat Kav1n/feat-fitness-nutrition-app...HEAD` touches only D2's allowed paths. Nothing
   under `apps/web/src/db/**`, `main.tsx`, `boot.ts`, `docs/design/{ia.md,content.md,screens/**}`, PRD, ARCHITECTURE
   or `docs/task-specs/**` changed.
