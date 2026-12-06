VERDICT: FIX NEEDED

# D1 review — design system, IA, screen specs

Reviewer: independent (non-gemini). Reviewed `git diff 205cc25...HEAD` (3 commits: `b0cac86`, `2af36bd`, `5248eb7`) on 2026-12-06. Scratch scripts are in the OS temp dir (`...\AppData\Local\Temp\d1rev\`), not in the repo. Only this file was written.

No blockers. The design system is strong and its contrast maths is correct. There are 5 majors, all fixable as doc/CSS edits.

## Results

**`node docs/design/tools/contrast.mjs`** (exit 0):
`Checked 65 semantic pairs across 4 themes (260 checks): ALL PASS.`

**`npm run ci`** (exit 0, no port-4310 clash, run once):
- format:check, lint (`--max-warnings 0`) and typecheck pass.
- vitest: 11 files, 208 tests passed. Coverage 98.79 stmts / 95.71 branch / 98.86 funcs / 99.65 lines.
- build OK.
- Playwright: 27 passed, including axe light/dark, no-third-party-requests and CSP tests.
- `npm audit --audit-level=high`: exit 0 with 4 moderate advisories (`glob`/`minimatch` via `workbox-build` → `vite-plugin-pwa`). They are not D1's and not high.

D1 changes only docs, so CI says nothing about the design content. It does confirm the mockups are not wired into the build.

---

## Issues (most severe first)

### Major

**1. Single-character shortcuts have no off/remap path (WCAG 2.1.4 Character Key Shortcuts, Level A).**
- `docs/design/ia.md:171-197`. `n q w m c u a r p t [ ]` and the `g`-chords are active globally whenever focus is outside a text field.
- Evidence: grep for `2.1.4` or a shortcut-disable setting across `docs/design/**` finds nothing. The settings sections (`account-settings-data.md:18-27`) have no such toggle.
- Impact: voice-dictation and speech-input users trigger `w` (adds water) and `q` by accident. 2.1.4 requires one of: turn off, remap, or active only while a component has focus.
- Fix: add a "Keyboard shortcuts" switch (default on, desktop only) plus the remap or require-modifier note in the Settings spec. Store it device-locally. Mention it in `KeyboardShortcutsDialog` (`components.md:235`).

**2. `tokens.css` / `tokens.md` claim behaviour that is not in the file.**
- `tokens.css:9-11` says `data-contrast="more"` activates increased contrast and `@media (forced-colors: active)` is handled. `tokens.md:16` repeats the forced-colors claim. `tokens.md:119` says `html` sets `font-variant-numeric: tabular-nums`.
- Evidence: `Select-String 'data-contrast|forced-colors|tabular-nums' tokens.css` matches only comment lines 9-11. There is no selector or rule. The `@media` blocks in the file are `prefers-color-scheme` (237), `prefers-contrast` (440, 610) and `prefers-reduced-motion` (706).
- Impact: U1 copies this file verbatim (`docs/notes/D1.md:96`) and would ship with no forced-colors handling and no tabular numerals. A background-only indicator disappears under forced colours. Examples: `SegmentedControl` selected pill (`components.md:97`), progress-bar and ring fills, switch tracks, and the completed-set tint. `tokens.md` says `outline` must never be suppressed but does not say how background-only indicators survive.
- Fix: either implement them or drop the claims. Implement as:
  - a `@media (forced-colors: active)` block that sets `border: 1px solid ButtonText`, `forced-color-adjust: none` only for chart canvases, and uses `Highlight`/`SelectedItem` for selected states;
  - `:root[data-contrast='more']` selectors, or delete the testing hook;
  - the `html { font-variant-numeric: tabular-nums }` rule.

**3. Numbers-light (WB-2) is not specified for most food surfaces, and `train.md` has zero mentions.**
- Per-file count of `Numbers-light|numbersLight` in `screens/*.md`: food 1, train 0, today 3, body 5, progress 5, onboarding 2, settings 1. The only `food.md` mention is a wireframe comment (`food.md:27`).
- Missing for food: diary row kcal and section totals ("Breakfast · 520 kcal"), search-result kcal and serving-sheet energy preview, the **required** kcal field of Quick Add (`NU-4`), and the nutrition preview in custom foods, recipes and meals (`food.md:184-220`).
- `components.md:179` says `FoodRow` hides energy, but the screen specs a builder follows never repeat it.
- Also unspecified:
  - the Today check-in card's "Adaptive TDEE 2,725 ± 85 kcal" and `/check-in` rows (`body.md:96-98`);
  - the onboarding summary's "2,140 kcal" (`onboarding.md:130-137`) when the user ticked Numbers-light on the focus step (`onboarding.md:105`);
  - `/targets` kcal fields.
- `body.md:129` item 4 lists "Numbers-light mode" as a reason weekly adaptive check-ins are paused. PRD WB-2 says only that it hides calories and weight, and nothing links it to pausing check-ins. This is quiet scope.
- Fix: add one "Numbers-light" bullet to every food, check-in, targets, onboarding-summary and Today-card spec. State what replaces the number: qualitative text, protein, or hidden. Decide explicitly whether Quick Add still needs kcal (suggest P/C/F or "no energy" entry). Remove the check-in pause claim, or justify it in the PRD.

**4. The workout-logger `SetRow` cannot reflow at 320 px / 200 % / Dynamic Type as specified.**
- `components.md:185-196`. Fixed column widths: 44 + flexible `Previous` + (76–88) + (64–72) + 56 (RIR) + 44.
- Arithmetic: the fixed minimum with RIR on is 44 + 76 + 64 + 56 + 44 = **284 px** before gaps and before `Previous`.
  - 320 px viewport minus page padding (`--space-4` ≈ 16 × 2) minus card padding leaves roughly 256 px, which is less than 284.
  - The 390 px mockup works only because `Previous` takes whatever is left. It is not specified to wrap or drop.
- `tokens.md:120` promises "wrap cleanly at 320 px and 200 %". The set cells are px-wide (`44`, `76–88`, …) and show `kg` values that will clip at AX Dynamic Type sizes.
- WCAG 1.4.10 is met only if the layout is defined. A builder would have to guess.
- Fix: add a narrow rule to `SetRow`, for example "below 360 px or at font scale > 1.3, move `Previous` into a sub-line under the set number, and let weight/reps cells use `min-w` in `ch` or `rem`". Add the same line to `train.md`'s logger wireframe.

**5. `SetCompleteSwitch` (the 1-tap path) leaves focus, naming and structure ambiguous.**
- `components.md:84-86, 192-195`. It says "visually-hidden / opacity-0 overlaid `<input type=checkbox switch>` linked by `htmlFor` to the styled `<label>`". That is two different patterns.
- Not specified:
  - **Where the focus ring is drawn.** The native input has `opacity: 0`, so `:focus-visible` on it is invisible. Needed: `input:focus-visible + label` or `label:has(input:focus-visible)` with the 3 px `--focus-ring`. Without it this fails WCAG 2.4.7 and 2.4.13 on the busiest control in the app.
  - **Redundant naming.** It has both a `<label>` (whose content is the `✓` glyph) and `aria-label="Complete set 2, 80 kg by 8 reps"`. The glyph should be `aria-hidden` so the label does not read "check mark". Say whether a switch role is announced ("switch, off") or the checkbox default.
  - Whether the 44 × 44 hit area is the overlaid input or the label. The input, when overlaid, must be 44 × 44.
  - Whether the label click fires Taptic. The spec correctly flags this as unverified (ARCH §19 #10). It is still **unverified** here.
- Fix: pick one structure, for example input absolutely positioned over the label at full size with `opacity: 0`, and spell out the ring selector and the `aria-hidden` glyph.

### Minor

**6. `WorkoutNumberPad` primitive does not match RAC.**
- `components.md:68` says "`Dialog` inside non-modal bottom `Popover`/docked tray".
- RAC 1.23 `Popover` anchors to a `triggerRef` (verified in `Popover.d.ts`). It floats next to a trigger and does not dock to the bottom edge or keep the set row visible.
- That `isNonModal` is accepted by RAC `Popover` is **unverified** in this install (the package is not hoisted and I did not locate the type).
- Fix: specify a hand-rolled docked `role="group"` tray with its own focus management, not `Popover`.

**7. Two sources of truth for `SyncBadge` copy.**
- `components.md:143-150` has short labels `Retrying`, `Sign in`, `Sync issue`, `Update app`. `content.md:95-102` has `Retrying sync`, `Sign in to sync`, `Sync needs attention`, `Update required`.
- The 8 states and names match ARCH §7.6 (checked below). Only the labels disagree.
- Fix: keep the labels in `content.md` and have `components.md` refer to it.

**8. Shortcut references disagree with each other.**
- `README.md:51` says "press `g` `w` then `s`" to start a workout. `ia.md:186` defines `g s` as Settings, and the start-workout key is `n` (`ia.md:177`).
- `README.md:49` says "Press `n`" on Today. `ia.md:177` defines `n` only for Food, Train and Body.
- `ia.md:115` says the ⌘K palette "lists all 6 actions". `ia.md:176` says ⌘K / `/` "focus Food / Exercise search".
- `ia.md:171` exempts only `Escape` and `⌘/Ctrl+K` from the "not in an input" rule. `⌘/Ctrl+Enter` Finish workout (`ia.md:196`) will therefore not work from a weight field.
- Fix: pick one meaning for ⌘K, define `n` on Today, and correct the README path.

**9. Settings that have no home in ARCH §4.9.**
- `account-settings-data.md:20` adds "Readiness check-in at start (TR-10)" toggle. §4.9 `settings.training` is `{effort, autoStartRest, wakeLock, haptics, sound, weekStart}` (`ARCHITECTURE.md:458`), with no readiness flag. Only `workouts.readiness` exists (`:467`).
- `onboarding.md:100-105` stores a "focus" choice (PRD ON-2 requires the step). §4.9 has no field to keep it, unless it only drives step skipping.
- The author already flagged Today-card order (`docs/notes/D1.md:86`). The three should be decided together. Nothing here touches schema code.
- Fix: list these three as proposed additive fields, or make them device-local.

**10. Secondary routes are specified more thinly than the brief requires (states and layouts).**
- No loading/error/long-content, and no wireframes (prose only), for:
  - `/food/library/foods|recipes|meals` (`food.md:184-220`);
  - `/train/history`, `/train/routines`, `/train/programs`, `/train/exercises` (`train.md:160-205`).
- Progress routes use a combined line "Loading / Offline / Syncing / Read-only / Long content: computed locally" (`progress.md:48, 68, 84, 100`). "Loading" and "Error" are not really specified for derived-data hooks.
- Desktop `/train/routines` has left "Routine Editor" and right preview (`train.md:179`), but no routine list is placed.
- `/food/$day/scan` (`food.md:158-182`), `/food/$day` and `/food/$day/add` are fine.
- Fix: add a short states line (loading, error, long content) per route. Add a list placement for the desktop routines pane.

**11. Muscle-map ramp is low-contrast between steps and is not strengthened in the high-contrast themes.**
- Computed (`#e7e9ec` → `#b8d5ee`, light): `muscle-1` vs `muscle-0` = **1.25**; `muscle-0` vs `surface-raised` = **1.22**; dark `muscle-1` vs `muscle-0` = 1.15. Same in both HC themes, because no `--muscle-*` appears in lines 441-693 (HC blocks).
- Mitigated by the numeric table (`tokens.md:111`) and the stroke. It still fails 1.4.11 for the graphic taken alone. The HC themes should lift it.
- Fix: widen the low end of the ramp, and add `--muscle-*` overrides under the two `prefers-contrast: more` blocks.

**12. Chart series 2 and 4 are not CVD-safe on colour alone.**
- Script `cvd.mjs` (Machado matrices, CIE76 ΔE): light `chart-2 #b34700` vs `chart-4 #8a5600` ΔE = **0.3 protan, 6.8 deutan**. Dark pair `#ff8a4c`/`#f0c446` = 14.0 deutan. `chart-5` vs `chart-6` light = 3.9 deutan.
- Mitigated by dashes, markers and tables (`README.md:20`). `progress.md:113-114` plots `chart-1` + a dashed `chart-2` line, which is fine. The macro chart uses `--macro-*` with dash styles.
- Fix: state "never rely on colour alone, always dash or marker" as a hard rule in `ChartContainer`, or separate series 2 and 4 in lightness.

**13. Undo toast time limit.**
- `components.md:123` has ≥ 5 s, paused only by hover/focus. A touch or screen-reader user cannot hover. The toast never takes focus (`:126`), so a VoiceOver user must find the button inside 5 s (WCAG 2.2.1).
- Fix: keep PRD NU-2's ≥ 5 s as the floor, and extend or stop the timer when a screen reader is active or an element inside has focus. Document `⌘/Ctrl+Z` for desktop (already there).

**14. `@supports (font: -apple-system-body)` rule resets line-height.**
- `tokens.css:700-704`. The `font` shorthand sets `line-height: normal`. This rule is unlayered, so it beats Tailwind preflight's `html { line-height: 1.5 }` in `@layer base`. The same shorthand also overrides `font-family: var(--font-sans)` set in `styles.css`.
- I verified the layered preflight (`line-height: 1.5` appears under `@layer base` in the compile below). I did **not** run it in a real iOS browser, so the user-visible effect is **unverified**.
- Fix: use `font-size: -apple-system-body` is not valid; use `font: -apple-system-body; line-height: 1.5; font-family: var(--font-sans)`, or place the rule in `@layer base` after the line-height.

**15. Tailwind bridge: self-referencing entries and namespace collisions.**
- `tokens.css:764-771` (commented bridge). I compiled the bridge with the installed `tailwindcss 4.3.5` (`@tailwindcss/node`). Output, in `@layer theme { :root, :host { … } }`:
  `--font-sans: var(--font-sans); --font-mono: var(--font-mono); --radius-sm: var(--radius-sm); … --font-display: var(--font-display);`
- These are cyclic custom properties. They work today only because `tokens.css` declares the same names unlayered, which beats the layered theme. Move tokens into `@layer base` and fonts and radii become invalid. B0's `styles.css:11` already has the same `--font-sans: var(--font-sans)`.
- Also: `--text-*`, `--radius-*`, `--font-*`, `--ease-*` in `:root` are Tailwind v4 theme namespaces. Overriding with the same name silently changes `text-xl` etc. Tailwind's `--text-xl--line-height` still comes from its default theme.
- Fix: drop the self-referential lines from the bridge. Prefer `--color-*` aliases only, and note the namespace overlap in `tokens.md`.

**16. Duplicated dark and HC-dark palette blocks, checked only once.**
- Dark is in `tokens.css:238-332` (media) and `339-434` (`[data-theme='dark']`). HC-dark is in `525-607` and `610-693`. `contrast.mjs` parses only the `[data-theme]` copies.
- I diffed the property maps (`audit.mjs`): both pairs are **identical today**. The risk is future drift.
- Fix: add a "blocks identical" assertion to the checker.

### Nit

17. `food.md:81` says "12 nutrients" and lists 11 (PRD NU-7 lists 11).
18. `--text-disabled` is checked in light (4.64–4.84) but dark is 4.28 on `surface-raised` (`#7d8690` on `#1f2328`). Disabled controls are exempt from 1.4.3; the checker header should say so. `components.md` uses whole-component `opacity: 0.55` for disabled rather than the token.
19. `components.md:171` uses `role="progressbar"` with `aria-valuenow` above `aria-valuemax` when intake is over target. ARIA clamps this. RAC exports `ProgressBar` and `Meter` (checked), which handle it.
20. Today wireframe quick-action label `[Train]` (`today.md`, mockup) vs defined "Start workout" (`ia.md:112`). `today.md:48` has no "Resume" state when a workout is already active, so a second workout could be started. `train.md` hub does have Resume.
21. `ia.md:18` says `/more` "Redirects or renders hub" on desktop. `today.md:122` says it redirects/renders per width. Pick one.
22. Focus style: universal `outline 3px/offset 2px`, but `TextField` focus is `2px solid` (`components.md:45`). Pick one so the ring does not change thickness.
23. Mockup `workout-logger` header shows the odd subtitle "Wake lock on · kg" (cosmetic).

---

## Missing deliverables
None missing from `D1.md`. Present: `README.md` (story→screen table), `ia.md`, `tokens.css`, `tokens.md`, `components.md`, `content.md`, 7 screen files, `tools/contrast.mjs`, 3 mockups × 2 sizes × 2 themes (12 PNGs, 43–94 KB each, under the 300 KB limit), `assets/mark.svg` (661 B), and the author's note.
Partially missing: see issues **2** (claimed CSS), **3** (Numbers-light states) and **10** (states and wireframes for secondary routes).

## Checked and fine

**Contrast checker and tokens**
- Relative luminance and ratio match WCAG. The 0.04045 sRGB threshold is the sRGB standard and differs from the 0.03928 in WCAG 2.1 text by a negligible amount. No alpha compositing is needed because no text token uses alpha.
- Theme-block parsing and the cascade for light / dark / HC light / HC dark (including the combined `dark and prefers-contrast: more` block) are correct.
- Independent recompute of **55 pairs × 4 themes** (`audit.mjs`, own luminance code). Everything passes except the items listed above.
  - `focus-ring` on canvas, raised, overlay, interactive, selected, sunken and `accent-soft`: all ≥ 3 in all themes. Light on raised = 6.39.
  - `border-control` on all five surfaces: light 3.33–3.74, dark 3.80–5.05, HC ≥ 9.
  - `text-secondary` / `text-tertiary` on overlay, sunken, interactive, selected: all ≥ 4.5 (light tertiary on selected 5.31, dark on interactive 4.98).
  - `status-*-text` on canvas and on `-soft`; `status-*` on raised ≥ 3.
  - Chart series 1–6, `chart-axis` and `chart-grid` in all four themes; light `chart-2` = 5.50.
  - `accent-text` on overlay, `accent-soft`, `selected`; `text-on-accent` on `accent`.
  - Ghosted 65 % suggestion text over `surface-raised`: light 5.19, dark 6.71, HC light 7.00, HC dark 8.10 (all ≥ 4.5).
  - The **focus ring vs accent-filled** pair fails (1.05–1.14), but the ring is drawn with a 2 px offset, so it sits on the surface, not the fill. This is fine as specified and only breaks if a builder removes the offset.
- `tokens.css` aliases (`--surface`, `--text`, `--text-muted`, `--border`, `--accent`, `--font-sans`) keep B0's seed variables working (`tokens.css:227-230`).
- The bridge compiles with Tailwind 4.3.5 and the `@theme inline` utilities (`bg-surface-raised`, `text-fg-muted`, `border-line-control`, `rounded-md`, `font-mono`) are generated.
- No third-party fonts. Font stacks are system fonts, which fits ADR-0005 / CSP. No inline styles are needed by `tokens.css`.

**Accessibility**
- Reduced motion collapses all four duration tokens (`tokens.css:706-713`). 44 px is a token (`--target-min`) and used in every component's target line. Icon-only buttons require `aria-label` (`components.md:35`). Chart pairs always include a text summary and data table (progress, body).
- `Switch` / `Checkbox` use React Aria for settings. Tabs, `ToggleButtonGroup`, `FieldError`, `NumberField`, `Select`/`ComboBox`, `Calendar` and `Menu` exist in the installed RAC.

**Coverage and consistency**
- All 83 PRD Must/Should stories (regex `^- \*\*XX-n \((M|S)\)`) appear in the README coverage table (script: 0 missing). Spot-checked in screens: TR-10, NU-4, PL-2, PL-7, TG-5, WB-3/4/5/6, AC-1..6, DP-1..3, PL-4, BD-1..3 are really specified.
- Every ARCH §3.3 route has a screen spec: `/`, `/today`, `/more`, `/food[/$day[/add|/scan]]`, `/food/library/*`, `/train/*`, `/progress/*`, `/targets`, `/body[/photos]`, `/check-in`, `/welcome`, `/onboarding/$step` (6 steps), `/settings[/$section]`, `/account[/$flow]` (9 flows), `/data`, `/about[/licenses]`, `/diagnostics`, `*`. Search params (`?tab=`, `?template=`) match.
- 8 sync states match ARCH §7.6. Rest-timer announcements (start, 10 s, done) match ARCH §3.6/§16. Update behaviour (toast normally, "Update installs after your workout" during an active workout, never auto-reload) matches ARCH §12 and PL-2. Account transitions match ARCH §5.3 (merge/replace; local photos never synced; sign-out keep/remove).
- Settings field names match ARCH §4.9: `diary.showRemaining`, `wellbeing.numbersLight`, `training.effort/wakeLock/haptics`, `equipment.bars/plates`, `privacy.offLookups`, `profile.lifeStage`, `exercisePrefs.progressionPaused`, `settings.recoveryKitCheckedAt`. Exceptions are in issue 9.
- **WB-1 wording:** grep over every screen file, `components.md`, `ia.md`, `README.md`, `tokens.md` for `earn|burn|streak|cheat|over budget|projection|good/bad food|guilt|failed` found only the "forbidden" examples in `content.md:15,62-64`, README design principles, and "without guilt" (`train.md:69`). Over-target uses a neutral slate (`--nutrition-over`). No weight projection anywhere. The −0.35 kg/wk figures are trend rates, not forecasts.
- Strength Score copy says that "adding weight or swapping lifts never lowers your score". This matches PRD PR-1 AC and `science.md:22,341` (best decayed e1RM).
- Speed targets walk through as written. Planned set: 1 tap on the `✓` switch (`Done & ✓` combines edit and complete). Recent food from Today: Log food → `+` on the row = 2 taps (3 with the serving panel). Today's workout: 1 tap (2 with TR-10). Quick add: 2 interactions.

**Buildability and mockups**
- RAC 1.23.0 exports checked by runtime import: `Button` (has `isPending`), `ToggleButton`, `ToggleButtonGroup`, `Tabs*`, `Calendar*`, `Table*`, `Menu*`, `Popover`, `Modal*`, `Dialog`, `NumberField`, `SearchField`, `GridList*`, `ListBox*`, `Switch`, `Checkbox`, `FieldError`, `Link`, `Heading`, `ProgressBar`, `Meter`. Not exports: `Toast` (the spec hand-rolls one, deliberately), `IconButton`, `SegmentedControl`, `SetCompleteSwitch` (all are Castiron wrappers, not RAC names).
- Installed `uplot` 1.6.32, `lucide-react` 1.88.0.
- Mockups (`docs/design/mockups/*.html`) link only `../tokens.css` and `../assets/mark.svg`. No `http(s)`, `@import` or web-font references. Not referenced from `apps/web`, `vite.config`, `package.json` or workspaces. `docs` is in `.prettierignore`. They do use inline `style=` and `<script>`, which is fine for docs and does not touch the app's CSP.
- Screenshots: viewed `workout-logger-390x844-light.png` and `today-390x844-dark.png`; layout is consistent with the specs.

## Unverified
- iOS Taptic via label click on `<input type="checkbox" switch>` (ARCH §19 #10; needs a real device, B6).
- RAC `Popover` `isNonModal` prop in this install (issue 6).
- Real-browser effect of the `font` shorthand on line-height (issue 14).
- Real screen-reader announcement of the `switch` overlay pattern (issue 5), and layout at 320 px / 200 % (issue 4 is arithmetic from the spec, not a rendered test).
- Mockups were not rendered by me; I only looked at two of the 12 committed PNGs.


---

## Re-review (fix round 1)

Scope: `git diff 43dbbb2..7648a64` (`docs/design/**`, `docs/notes/D1.md`). Reviewer: independent, read-only.

**VERDICT: FIX NEEDED** (minor-only: 0 blocker, 0 major, 8 minor, 1 nit). All 5 original majors are resolved. The remaining items are small spec and checker corrections. None blocks U1 from starting once items A and H are settled.

### Verification run

| Check | Result |
|---|---|
| `node docs/design/tools/contrast.mjs` | exit 0. 72 semantic pairs across 4 themes + 2 CVD checks (290 checks): ALL PASS. Theme-block parity: identical. |
| `npm run ci` | exit 0. Vitest: 11 files passed, coverage 98.79 / 95.71 / 98.86 / 99.65. Build OK. Playwright: 27 passed. No port-4310 clash this time. `npm audit`: 4 moderate advisories (glob/minimatch via workbox-build), not failing. |
| Independent token audit (own script, selector-context parser) | Dark media block equals `[data-theme=dark]` (76 props). HC-light media equals `[data-contrast]` (72 props). All four HC-dark copies are identical (72 props). Every colour token exists in the dark and HC blocks. |
| Cascade traced | `data-contrast=more` combined with OS dark, `data-theme` dark/light and `prefers-contrast` all resolve correctly. The specificity-0,3,0 blocks win. |
| Hand spot-checks | Light focus ring on raised 6.39:1. Dark focus ring on canvas 8.46:1. Light chart-2 on raised 7.19:1 (matches `tokens.md`). |
| Tailwind bridge | Compiles with Tailwind 4.3.5 (`@tailwindcss/node`). `font-sans`, `bg-surface-raised` and the others generate. Not cyclic. |
| Mockups | Only `../tokens.css` is linked, so there are no third-party requests. The re-captured screenshots (today 390 light, logger 390 dark, today 1440 dark, logger 1440 light) look correct. |

Muscle ramp (adjacent step contrast, and m0 vs raised):

| Theme | Adjacent steps | m0 vs raised |
|---|---|---|
| Light | 1.51, 1.98, 1.90, 1.71 | 1.64 |
| Dark | 1.67, 1.83, 1.66, 1.51 | 1.73 |
| HC-light | 1.55, 2.08, 1.90, 1.61 | 1.81 |
| HC-dark | 1.70, 1.94, 1.76, 1.56 | 1.74 |

The end-to-end span is about 7.6–9.9:1. `--muscle-stroke` is at least 3:1.

### The 23 original issues

| # | Sev | Status | Evidence |
|---|---|---|---|
| 1 | major | Resolved | Shortcut off switch `castiron.shortcuts.enabled` is in `ia.md` §5, `components.md` §4.10 and `account-settings-data.md:22`. Single-character keys are gated, and the in-input rules match the coordinator list (except G below). |
| 2 | major | Partly | The `forced-colors` block and the `data-contrast` hooks now exist and the checker covers them. `tabular-nums` is declared on `html` but defeated by the `font:` shorthand under `@supports` (new issue A). |
| 3 | major | Mostly resolved | `content.md` §3.3 is the single source and matches the amended PRD WB-2. Every screen has Numbers-light bullets. Residual gaps are C, D (new). |
| 4 | major | Resolved | At 320 px: 320 − 24 − 16 = 280 px available. The primary line is 44 + 58 + 48 + 44 + 44 + 4 gaps × 4 = 254 px, so it fits. A RIR sub-line fallback exists. The trigger wording is caveated in F. |
| 5 | major | Resolved | One structure: 44×44 `<label>` with a native `<input type=checkbox switch>` at `opacity:0` overlaid, `aria-label` on the input, glyph `aria-hidden`. Focus ring is `label:has(input:focus-visible)` at 3px/2px. Taptic is still marked unverified. |
| 6 | minor | Resolved | NumberPad is a docked `role=group` tray with focus management. |
| 7 | minor | Partly | `content.md` §4.1 is now the SyncBadge source, but `components.md:159` still has live-region strings ("Sync up to date", "Offline, 2 changes saved locally") that differ from the §4.1 labels (see I). |
| 8 | minor | Resolved | Shortcut tables agree across `ia.md`, `components.md` and the screen specs, apart from the Mod+Z wording (G). |
| 9 | minor | Partly | Device-local keys are documented. The readiness prompt maps to `settings.training.readinessPrompt`, which is not in ARCH §4.9 or `packages/core` and is not flagged in `D1.md` §5 (H). |
| 10 | minor | Resolved | States lines were added for food library, train history/routines/programs/exercises, and progress. |
| 11 | minor | Resolved | Adjacent steps are ≥1.5:1 in all four themes and the span is ≥7.6:1 (table above). HC adjacent steps are 1.55–2.08, not ≥3:1. That is acceptable with the stroke and span, but the margin at 1.51 is thin. |
| 12 | minor | Partly | The hard non-colour rule is added in `ChartContainer`. The reported protan ΔE 28.7 is wrong (B). |
| 13 | minor | Resolved | Undo toasts last ≥8 s with a 5 s floor, pause on hover/focus, and `castiron.toast.persist` keeps them until dismissed. |
| 14 | minor | Resolved, with a regression | `line-height` and `font-family` are now restated after the shorthand. `font-variant-numeric` is not (A). |
| 15 | minor | Resolved | Cyclic bridge lines were removed. `tokens.md` §5 adds a namespace note and flags `apps/web/src/app/styles.css` line 11 (`--font-sans: var(--font-sans)`) for U1. |
| 16 | minor | Resolved | Duplicate dark blocks are now enforced by parity asserts in `contrast.mjs`. I confirmed they are identical. |
| 17 | minor | Resolved | Micronutrient count corrected to 11. |
| 18 | minor | Resolved | Disabled uses semantic tokens plus the WCAG 1.4.3 exemption note. |
| 19 | nit | Resolved | Meter/ProgressBar clamp specified. |
| 20 | nit | Resolved | Today label and Resume are fixed in the spec. The mockup card still says "Start Upper A" and the README says "Start workout" (nit, listed under I). |
| 21 | nit | Resolved | `/more` always renders the hub. |
| 22 | nit | Resolved | `TextField` focus ring unified to 3px/2px outline. |
| 23 | nit | Resolved | Mockup subtitle shows "Upper/Lower 4-day". |

### New issues

A. **minor (arguably major on iOS): `font:` shorthand resets `font-variant-numeric`.** `tokens.css:1002-1016` sets `html { font-variant-numeric: tabular-nums }`, then `@supports (font: -apple-system-body) { html { font: -apple-system-body; … } }`. A `font` shorthand resets `font-variant-numeric` to `normal`, so tabular figures are lost on iOS WebKit, the primary target. Proof with Playwright/Chromium (`font2.mjs`): the control without the shorthand reports `tabular-nums`. With a stand-in `@supports` rule that has the shorthand it reports `normal`. Chromium does not support `-apple-system-body`, so real WebKit behaviour is unverified, but the CSS rule is unambiguous. Fix: re-declare `font-variant-numeric: tabular-nums` inside the `@supports` block after the shorthand, and add a test or a comment.

B. **minor: CVD ΔE figures are miscomputed.** `contrast.mjs:221-224` (`simulateCvd`) applies the Machado matrices to gamma-encoded sRGB. They must be applied to linearised RGB. With linearisation (Lab ΔE76) the light-theme chart-2 (#a8240c) vs chart-4 (#755e00) is protan 14.8 (not 28.7) and deutan 1.9 (not 16.9). Light HC is protan 12.6 and deutan 2.0 (not 25.0 / 13.7). Dark is 28.0 / 14.0. HC-dark is 31.5 / 21.0. Protan still passes the ≥10 threshold, but light deutan is nearly indistinguishable, and the old pair was better on deutan. The wrong numbers appear in the checker output, `tokens.md` and `D1.md`. The hard non-colour rule mitigates it. Fix: linearise before the matrix, correct the quoted numbers, and either add a deutan threshold or separate chart-2/chart-4 further in lightness.

C. **minor: Quick Add contradicts PRD NU-4.** `food.md:141` says "Calories (required in standard mode)". NU-4 requires at least one of energy, protein, carbs or fat, and a blank energy is derived as 4P+4C+9F and marked as derived. There is also no "derived" marker in the spec text. In Numbers-light, `content.md:95` calls the energy field "hidden or optional", which is ambiguous. Fix: align the wording with NU-4, add the derived marker, and pick "hidden".

D. **minor: WB-5 low-intake check-in copy vs Numbers-light.** The card says "1,200 kcal" and offers "Turn on Numbers-light" (`body.md:128`, `content.md` §3.2, `today.md`). It is unspecified what happens when Numbers-light is already on, and whether the WB-2 check-in pause covers this card. The Today first-run state ("0 / 2,200 kcal") has no Numbers-light variant (nit). Fix: add one sentence to `content.md` §3.3 and a variant line in `today.md`.

E. **minor: forced-colors hooks are not a component contract.** `tokens.css` and `tokens.md` depend on `data-ui` values (`control`, `card`, `sheet`, `dialog`, `toast`, `banner`, `segmented-item`, `switch`, `progress-track`, `progress-fill`, `energy-ring` with `.ring-track`/`.ring-fill`, `muscle-map`). `components.md` mentions only `set-row` and `chart-canvas`, so U1 would have to guess. Fix: add a short table in `components.md` mapping each component to its `data-ui` value.

F. **minor/nit: SetRow reflow trigger is not CSS-implementable as written.** "Text scale > 1.3" cannot be read from CSS. Suggest a rem-based container query. By my arithmetic at 390 px, the Previous column starts to clip around scale 1.23, below the 1.3 trigger. This assumes 16 px outer padding, which the spec does not state. Beyond about 2× the fallback may still overflow (outside WCAG, so a nit). Fix: state the container-query breakpoint in rem and the padding assumption.

G. **minor: Mod+Z in inputs.** `ia.md:177` and the command-map row say Mod+Z works "when not editing text". The coordinator's list says Mod+Z also works inside inputs. Align the spec, or have the coordinator confirm that deferring to native text undo is intended.

H. **minor: `settings.training.readinessPrompt` is not in ARCH §4.9 or `packages/core`.** It needs an ARCH/schema amendment, or it should be device-local. `D1.md` §5 does not flag it. Fix: flag it in §5 as a proposed amendment, or move it to a `castiron.*` key.

I. **nit: assorted consistency.**
- `g`-chord disambiguation is unspecified: no pending-window timeout, and no statement about `g w` (Train) vs `w` (water) or `t` vs `g t`.
- `components.md:159` live-region strings differ from `content.md` §4.1 (see #7).
- The mockup Today card says "Start Upper A" while the README says "Start workout" (see #20).

### Checked and fine
- HC and forced-colors cascade, theme-block parity, and my 216-pair audit. The only 4 "fails" were focus-ring vs `--accent` fill, which I added as an over-strict pair. The ring sits at a 2 px offset on the surface, so it is not a defect.
- Muscle ramp numbers (above), Tailwind bridge compile, token names U1 will consume.
- Story coverage: all 83 PRD IDs are in the README table, with no Must/Should missing.
- WB-1 grep over the diff: only negations match.
- `content.md` §3.3 matches the amended PRD WB-2. All four device-local keys are documented in `account-settings-data.md`, `components.md` and `ia.md`.
- SetRow 320 px arithmetic and `SetCompleteSwitch` structure and focus ring.

### Unverified
- Real WebKit/iOS behaviour of `font: -apple-system-body` and of tabular-nums (A).
- Taptic feedback on `<input type=checkbox switch>`, and Safari version support for the `switch` attribute.
- VoiceOver announcements for the switch, the NumberPad tray and the live regions.


---

## Re-review (fix round 2)

Range `ac70816..0a15c43` (commits `e0b0a93`, `0a15c43`), scope `docs/design/**` and `docs/notes/D1.md`. Reviewed 2026-12-06.

**VERDICT: FIX NEEDED** (minor-only: 0 blocker, 0 major, 3 minor, 4 nit). All eleven coordinator items and the four partly-resolved originals are resolved or substantively resolved. Item F is only partly resolved: the mechanism is sound and verified, but the written arithmetic is inconsistent. New issues 1 and 2 are spec contradictions that U1 would implement, so I'm not passing them. None is a blocker, and each is a few-line doc fix. Once 1-3 are fixed this is a PASS; the nits are optional.

### Verification performed

- `node docs/design/tools/contrast.mjs`: exit 0. 72 contrast pairs + 84 CVD pairs, 456 checks, all pass. The static line reads "1 font shorthand rule(s) restate tabular-nums; 14 data-ui tokens matched in components.md".
- `npm run ci`: exit 0. Prettier clean, eslint 0 warnings, typecheck clean, vitest 16 files / 258 tests passed (coverage 97.57 % stmts, 92.52 % branches), build ok, Playwright 27 passed, audit step passed (it still prints "4 moderate severity vulnerabilities" for a glob advisory, which is not a failure). No port 4310 problem this round.
- Own linearised Machado (2009, severity 1.0) simulation, written independently of `contrast.mjs` (scratch outside the repo): sRGB to linear, protan/deutan/tritan matrix, clamp, back to sRGB, Lab, ΔE76. It parses `tokens.css` directly. All 84 pairs are at least 10 for protan and deutan, 0 below. The minima match the checker exactly.
- Checker robustness, run on a scratch copy (repo untouched). The checker fails correctly when I do each of these:
  - Set chart-5 close to chart-1 (exit 1).
  - Set macro-fat close to protein (#1d5fb0, protan 4.5).
  - Drop `tabular-nums` after the `font:` shorthand.
  - Remove `muscle-map` from `components.md`.
  - Add an undocumented `[data-ui='zzz']`.
  - The assertions are not vacuous: they throw on 0 matches.
- Custom-property names: 151 before (`7648a64`) and 151 at HEAD, none removed or renamed. Only hex values changed (chart-1..6, macro energy/carbs/fat and their `-text` variants). All `*-text` pairs pass.
- Graphics contrast (chart, macro, fiber, water) is at least 3:1 (HC at least 4.5:1) against raised, canvas and sunken surfaces. Normal-vision ΔE76 is at least 29 for chart and at least 34 for macros.
- Viewed all four `today-*.png` (390 and 1440, light and dark). They show "Start workout", the "Upper A · Upper/Lower 4-day" label, and labelled Protein/Carbs/Fat bars with values. `food-diary` and `workout-logger` don't use the changed tokens, so they need no re-capture.
- Chromium test of the SetRow container-query model (grid from the doc's column widths, the doc's queries, root font 1.0-3.0×). It is a model of the spec, not the real U1 component.

### Item table

| # | Item | Status | Evidence |
|---|---|---|---|
| A | `tabular-nums` re-declared after `font` shorthand, with static assertion | **Resolved** | `tokens.css` ~1002-1020: `html` in `@layer base`, shorthand inside `@supports (font: -apple-system-body)` is followed by font-family, line-height, font-variant-numeric. The comment lists the other reset properties and I confirmed none are set. Assertion verified to fail when removed. Real WebKit behaviour stays Unverified. |
| B | Linearised Machado CVD, chart 15 pairs and macro 6 pairs, ΔE76 at least 10 protan and deutan, 4 themes | **Resolved** | Own simulation (table below) matches the checker. `tokens.md` and `D1.md` figures match. Old 28.7/16.9/25.0/13.7 figures are gone. No contrast minimum lowered. Hard non-colour label rule is in `components.md`. Thin margins: Light HC chart 1/5 protan 10.2, Light HC macro energy/carbs protan 10.9, Dark HC chart 5/6 deutan 11.1 (nit 6). |
| C | Quick Add per NU-4 | **Resolved, minor gaps** | `food.md` 141-152, `content.md`, `ia.md`, README, `today.md` agree. Optional fields, at least one required, Energy auto-focused (Protein in Numbers-light), decimal input with 12.5 and 12,5, live "About N kcal from macros", "from macros" marker, warnings and error codes match core `quick-add.ts`, 200-char label matches `NAME_MAX`. Gaps are in new issue 3. |
| D | WB-5 safety card runs in Numbers-light, own floor, number-free copy, 14-day snooze | **Resolved** | `content.md` §3.2 has standard and Numbers-light variants (no number, no "Turn on Numbers-light" action). `castiron.lowIntake.snoozedUntil` (local YYYY-MM-DD) is consistent across `content.md`, `components.md` §5.2, `ia.md`, `account-settings-data.md`, `today.md`, `body.md`. `content.md:103` has the WB-2/WB-5 distinction. Nit 5 is residual. |
| E | `data-ui` contract table, asserted by checker | **Resolved** | `components.md` §5.1 covers all 14 values. The break test confirms the assertion. Weakness in nit 6. |
| F | SetRow reflow via container queries in rem with arithmetic | **Partly resolved** | Mechanism (`container-type: inline-size; container-name: set-list`, stages at 20.5/15.5/11.5rem) is sound. In Chromium there is no sideways page scroll at any root-font scale 1.0-3.0×, and stage 3 wraps at 2.5× and 3×. The arithmetic is inconsistent and leaves thin clipping windows (new issue 1). |
| G | Text-entry control definition, Mod+Z never intercepted in text-entry | **Resolved, one scope mismatch** | `ia.md` §5, `components.md` 132/209/255 and `U1` 80-84/100 agree on Mod+Z (native undo in text-entry; visible Undo elsewhere, including `SetCompleteSwitch`). Single-key scope contradicts U1 (new issue 2). |
| H | `readinessPrompt` is a schema field | **Resolved** | `D1.md` §5 records `settings.training.readinessPrompt` (boolean, default false) as a B1 schema field. The ARCH §4.9 amendment is with the coordinator. `account-settings-data.md` mentions it. |
| I | g-chord rules, SyncBadge strings from `content.md` §4.1, "Start workout" | **Resolved** | `ia.md` §5: 1,500 ms, cancel conditions, pending chord suppresses single keys. `components.md` live region cites the `content.md` §4.1 strings. Spec, README, mockup and screenshots all say "Start workout". Nit 4 is residual. |
| J | TG-5 floor copy shows only the user's own floor | **Resolved** | `content.md` §3.2 uses `{floor}` from `GOAL_RULE.floors` (core: female 1200, male 1500, neither 1350, kJ converted). The only remaining 1,200/1,350/1,500 mentions are the mapping notes. |
| K | Multi-Add copy aligned with parser error codes | **Resolved** | `food.md` 153-162 matches `food-lines.ts`: `FOOD_LINES_MAX` 50, `NOTE_MAX` 2000, `tooLong`, `tooManyItems`, `missingFood`, `invalidQuantity`. The `1 1/2 cups` example is covered by parser tests. Rows with errors stay editable and are excluded from "Add all (n)". Nit 7 is residual. |
| 2 | Font shorthand wipes tabular-nums | **Resolved** | See A. |
| 7 | SyncBadge strings | **Resolved** | See I. |
| 9 | `readinessPrompt` | **Resolved** | See H. |
| 12 | CVD separation | **Resolved** | See B. |

### Independent CVD table (ΔE76, protan / deutan; tritan informational)

Every pair is at least 10 for both protan and deutan. Format is `pair protan/deutan`.

**Chart, pairs 1-6 (15 pairs):**

| Theme | 1/2 | 1/3 | 1/4 | 1/5 | 1/6 | 2/3 | 2/4 | 2/5 |
|---|---|---|---|---|---|---|---|---|
| Light | 90.2/109.1 | 50.8/49.6 | 78.3/84.8 | **12.5**/32.5 | 38.6/40.8 | 40.5/59.7 | 19.8/33.7 | 80.1/76.8 |
| Dark | 83.4/101.2 | 56.2/53.6 | 109.4/112.9 | 23.8/24.6 | 25.9/34.0 | 33.1/48.0 | 40.6/23.1 | 81.1/79.8 |
| Light HC | 82.0/99.3 | 48.8/47.6 | 67.5/73.4 | **10.2**/29.6 | 41.9/43.9 | 34.7/52.0 | 23.2/36.2 | 74.2/69.9 |
| Dark HC | 75.9/92.6 | 51.9/48.9 | 94.6/99.9 | 16.5/19.9 | 22.0/29.0 | 31.4/44.2 | 35.0/21.1 | 73.9/73.4 |

| Theme | 2/6 | 3/4 | 3/5 | 3/6 | 4/5 | 4/6 | 5/6 |
|---|---|---|---|---|---|---|---|
| Light | 65.1/82.0 | 34.2/38.6 | 42.2/17.2 | 37.0/31.4 | 67.0/54.0 | 48.0/51.3 | 26.2/25.8 |
| Dark | 58.5/67.9 | 53.4/60.2 | 61.9/34.2 | 30.3/20.0 | 114.0/94.3 | 83.7/78.9 | 35.0/19.6 |
| Light HC | 56.3/71.9 | 29.3/31.8 | 42.3/18.0 | 37.3/32.3 | 58.3/46.4 | 34.6/37.5 | 31.7/29.3 |
| Dark HC | 54.0/63.7 | 42.8/51.6 | 56.0/30.8 | 31.3/20.1 | 98.0/82.4 | 73.9/71.6 | 25.1/**11.1** |

Tritan minimum is 11.2 (Dark HC 1/3). Other low tritan values: Dark 1/3 11.6, Light and Light HC 1/3 14.2.

**Macros (6 pairs):**

| Theme | energy/protein | energy/carbs | energy/fat | protein/carbs | protein/fat | carbs/fat |
|---|---|---|---|---|---|---|
| Light | 89.4/106.0 | 16.8/28.9 | 91.1/94.3 | 79.9/86.2 | 17.4/16.5 | 79.0/72.2 |
| Dark | 90.5/108.2 | 37.1/21.1 | 94.1/96.1 | 117.4/121.1 | 13.3/12.8 | 123.7/109.9 |
| Light HC | 77.5/92.4 | **10.9**/21.2 | 76.2/81.0 | 70.6/77.1 | 16.1/16.7 | 67.7/63.8 |
| Dark HC | 76.0/90.6 | 33.2/20.1 | 96.5/97.7 | 97.5/101.0 | 30.5/14.8 | 122.7/110.1 |

Macro tritan minimum is 15.6 (Light HC carbs/fat). Chart tritan 1/3 (about 11-14) is the lowest and is informational only.

### New issues

1. **minor — SetRow reflow arithmetic is inconsistent and leaves thin clipping windows** (`components.md` §4.5 ~192-210, `train.md:108-117`). The mechanism works, but the numbers written beside it don't add up:
   - Weight is `minmax(3.625rem,1fr)` and Reps `minmax(3rem,1fr)` at `components.md:196-197`, but 3.875rem and 3.125rem at line 202.
   - The 320 px Stage 1 arithmetic uses 9.375rem (150 px) and 4 px gaps. Weight+Reps+RIR is 9.75rem (156 px) with 5 px gaps. The real total is 264 px, which still fits 280 px.
   - Stage 2 says "6.625rem", but Weight+Reps is 7.0rem. The "312 px ≤ 334 px at 200 %" check uses the Stage 2 layout when Stage 3 is already active (it triggers at about 1.815× at 390).
   - `train.md:111` says `Previous` "would clip around ~1.23× without reflow" right after arithmetic showing it clips at about 1.005×.
   - The container at 390 px is 332 px in the real mockup (16 px content padding + 12 px card padding + 1 px borders ×2), not 334 px. Stage 0 clips 1 px at 1×.
   - Chromium measurements: at 390 px the row clips about 0.1-1.2 px at scale 1.005-1.01, until Stage 1 triggers at about 1.018×. At 320 px with the tightened padding (container 280), Stage 2 only triggers at about 1.129×, so the row clips up to about 4 px between 1.103× and 1.129×.
   - Fix: restate the arithmetic once, with one set of column widths, gaps and the real container width. Use a Stage 1 threshold of about 21.5rem and bring Stage 2 up to a matching value. Remove or correct the 1.23× sentence.
2. **minor — `ia.md` narrows the single-key exemption beyond what U1 will implement** (`ia.md` §5 vs `docs/task-specs/U1.md:80` and the coordinator decision "single-character keys never fire in inputs"). `ia.md` says single keys and chords never fire "inside a text-entry control or `<select>`". U1 says ignored in "input, textarea, select or contenteditable", so any input. Under the `ia.md` wording, `w`, `?` and chords would fire while focus is on the `SetCompleteSwitch` checkbox, a radio, or a date or range input. Fix: keep the text-entry definition for Mod+Z only, and state the single-key and chord suppression as "any input, textarea, select or contenteditable". Mirror this in `components.md`.
3. **minor — Quick Add warning rules are incomplete** (`food.md` 141-152). (a) Core can fire `macrosExceedEnergy` and `zeroEnergyWithMacros` together (its test shows both). The doc does not say what to show; suggest showing only `zeroEnergyWithMacros`. (b) "Clearly more" is not defined. Core uses `LABEL_ENERGY_TOLERANCE` 0.25 (macros kcal minus energy kcal above 25 % of energy). State it, or reference the constant. (c) `invalidAmount` also covers negative values, but the copy only says "valid number".
4. **nit — g-chord edge cases** (`ia.md` §5). A non-chord key cancels the chord, but it isn't stated whether that key then fires as a single-key shortcut. Shift and modifier handling is unstated.
5. **nit — `today.md` "Empty (onboarding skipped)" state shows "0 kcal logged today" with no Numbers-light variant.** Add the Protein 0 / 165 g form, as in the first-run state.
6. **nit — checker and margins.** The `data-ui` check in `contrast.mjs` is a substring match for `data-ui="X"` anywhere in `components.md`, so prose would satisfy it, not only the §5.1 table. Scope it to the table. Three Light HC and Dark HC margins are thin (10.2, 10.9, 11.1); a "≥12" target would leave headroom if a token is retuned.
7. **nit — Multi-Add helper text** says one per line or commas. The parser also splits on `;` and conjunctions.

### Checked and fine

- Machado matrices in `contrast.mjs` match the published values. Linearise, matrix, clamp, Lab is equivalent to the round trip.
- Token names are stable (151 vs 151). Macro-protein is unchanged in light and light-HC.
- Core alignment: floors, `FOOD_LINES_MAX`, `NOTE_MAX`, row error codes, Quick Add warning codes, `NAME_MAX`.
- No stale "Calories (required" or old CVD figures remain anywhere.
- Today mockups and screenshots are consistent with the spec after the token change.
- Parser edge cases such as "half and half", "2% milk" and dictation periods are a core follow-up and were not counted here.

### Unverified

- Real iOS WebKit behaviour of `font: -apple-system-body` combined with `tabular-nums`.
- Whether rem-based container queries respond to iOS Dynamic Type (the Chromium test scaled the root font size).
- Taptic feedback on `<input switch>` and VoiceOver announcements.
- The Chromium SetRow test models the documented grid, not the real U1 component.
- Colour-blindness results are a simulation (Machado, severity 1.0, ΔE76), not testing with users.


---

## Re-review (fix round 3)

Scope: `git diff a49877c 7899b3f` (single commit `7899b3f`, 15 files). Reviewed 2026-12-06 against the coordinator's seven fix-round-3 decisions.

**VERDICT: PASS** (0 blocker, 0 major, 1 minor, 4 nit). All seven items are resolved. The minor and the nits are follow-ups and do not block the merge.

### Scope check

- Changed files are only the allowed set: `components.md`, `content.md`, `ia.md`, `screens/food.md`, `screens/today.md`, `screens/train.md`, `tokens.md` (a note), `tools/contrast.mjs`, new `tools/setrow-reflow.mjs`, `mockups/workout-logger.html` with its 4 PNGs, and `docs/notes/D1.md`.
- `docs/design/tokens.css` is not in the diff, so token values are unchanged. The checker's CVD and contrast tables are identical to round 2 (456/456).
- `git status --short` shows only `?? docs/notes/D1-review.md`. Nothing is staged or committed by me.

### Commands run

| Command | Result |
|---|---|
| `node docs/design/tools/contrast.mjs` | exit 0. 72 contrast pairs + 84 CVD pairs, 456 checks, ALL PASS. Static line: "1 font shorthand rule(s) restate tabular-nums; 14 data-ui tokens matched in components.md". CVD minima unchanged (10.2 / 10.9 / 11.1 thin margins). |
| `node docs/design/tools/setrow-reflow.mjs` | exit 0. 4 widths × 426 scales (0.875×–3×, step 0.005): max overflow = 0 px (row, cell and page). Engage scales: 332 px = 0.875 / 1.025 / 1.240 / 1.510; 280 px = — / 0.875 / 1.045 / 1.275; 306 px = 0.875 / 0.945 / 1.145 / 1.395; 722 px = 0.875 / 2.230 / 2.695 / —. |
| `npm run ci` | exit 0 (about 1 min). Prettier clean, eslint 0 warnings (includes both tool scripts), typecheck clean, vitest 18 files / 269 tests passed (coverage 97.85 % stmts, 92.78 % branches), build ok, Playwright 27 passed, `npm audit --audit-level=high` passed (still lists 4 moderate advisories, not a failure). No port 4310 problem, so `E2E_PORT` was not needed. |
| Checker break tests (scratch copy outside the repo) | Each of these makes `contrast.mjs` exit 1 with a precise message: (B) delete the `set-row` table row while `data-ui="set-row"` stays in prose, giving "missing from components.md §5.1 contract table: set-row"; (C) add undocumented `[data-ui='zzz']`; (D) turn the `muscle-map` table row into a bullet; (E) rename the `### 5.1` heading, giving "Could not find `### 5.1`..."; (F) remove all table rows, giving "Found 0 `data-ui` entries...". Restored baseline exits 0. The assertion is now table-scoped and not vacuous. |
| `setrow-reflow.mjs` mutation tests (scratch copy) | Stage 1 threshold changed from 20.25rem to 17rem: exit 1, 33 px row overflow at 1.025×. Stage 3 threshold changed from 13.75rem to 8rem: exit 1, 61 px overflow at 2.18×. So the model really detects clipping and the written thresholds are the ones that matter. |
| Real mockup in Chromium (`workout-logger.html` at 320/359/360/390/1024/1440) | Container content width is 280 / 319 / 302 / 332 / 306 / 722 px, which matches the spec arithmetic exactly (332, 280, 722, 306). `.ex-card` has `container-type: inline-size; container-name: set-list`. No overflow at 390 and 1440. See new issue 1 for 320, 360 and 1024. |
| Screenshots | Viewed `workout-logger-390x844-light.png` and `workout-logger-1440x900-dark.png`. They show the 6-column Stage 0 row cleanly (Set, Prev, KG, Reps, RIR, ✓), no clipping. |

### Item table

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | SetRow reflow arithmetic stated once; real containers 332 and 280 px; Stage 0 spare at least 4 px; threshold formula; engage table; Chromium model; screenshots re-captured | **Resolved** | `components.md` §4.5 has one set of minimums (Set 44 px, Prev 3.25rem, Weight 3.5rem, Reps 3rem, RIR 2.75rem, ✓ 44 px, gap 0.25rem), the container arithmetic (390−32−24−2 = 332; 320−24−14−2 = 280; 722; 306) and a table. I recomputed every row: Stage 0 = 88 px + 13.75rem = 308 px at 1×, so 24 px spare at 332 (needs at least 4); thresholds 13.75+88/14 = 20.04 → 20.25, 10.25+6.29 = 16.54 → 16.75, 7.25+6.29 = 13.54 → 13.75; engage scales 332/(16·20.25) = 1.025, 332/(16·16.75) = 1.239, 332/(16·13.75) = 1.509, 280/(16·16.75) = 1.045, 280/(16·13.75) = 1.273, all matching the table and the tool. `train.md` now only points to §4.5 and the "~1.23×" sentence is gone. The tool shows 0 px overflow, and mutation tests prove it detects clipping. The mockup grid CSS matches the doc columns exactly, and the four PNGs were re-captured. The round 2 clipping windows (390 px at 1.005–1.018×, 320 px at 1.103–1.129×) no longer exist, since Stage 0 now has 24 px spare and each stage engages before overflow. |
| 2 | Single keys and g chords never fire in ANY input (all types, SetCompleteSwitch), textarea, select, contenteditable; focus entering cancels a pending chord; text-entry definition only for Mod+Z; agrees with U1.md 80-91 | **Resolved** | `ia.md` §5 lines 179 and 185-187 say exactly this and the `Mod+Z` bullet carries the narrower definition. `components.md` 218 (SetRow) and 264 (`?` dialog) mirror it; the 132 and 205 mentions of "text-entry" are Mod+Z only. `docs/task-specs/U1.md:80-84` and 100 agree: ignored in "input, textarea, select or contenteditable", Escape, Mod+K and Mod+Enter work there, Mod+Z native in text-entry controls and visible Undo elsewhere including the set-complete switch. A grep of `docs/design` finds no remaining narrower wording. |
| 3 | Quick Add: energy 0 + macros shows only `zeroEnergyWithMacros`; `macrosExceedEnergy` 25 % rule naming `LABEL_ENERGY_TOLERANCE`; `invalidAmount` covers negatives | **Resolved** | Against `packages/core/src/text/quick-add.ts` at the head: `zeroEnergyWithMacros` fires when `energy.value === 0 && macroKcal > 0`; `macrosExceedEnergy` fires when `macroKcal - energyKcal > energyKcal * LABEL_ENERGY_TOLERANCE` (kJ converted via `kjToKcal`); `invalidAmount` for `!Number.isFinite(value) || value < 0`. With energy 0 and macros both warnings are returned, and `food.md` 137-140 states the UI shows only `zeroEnergyWithMacros` in that case. `LABEL_ENERGY_TOLERANCE = 0.25` is at `packages/core/src/units/units.ts:21`. The `macrosExceedEnergy` copy now says "more than 25% above". `invalidAmount` copy is "Enter a number of 0 or more (for example, {localeExample})." in `food.md` and `content.md`. |
| 4 | Key matching: cancelling key consumed; no single key or chord with Ctrl/Meta/Alt; ignore `event.repeat` and `event.isComposing`; match `event.key`, letters case-insensitive, `?` is `event.key === '?'` | **Resolved** | `ia.md` 179 and 181-183 state each rule. See nit 3 for two unstated edge cases. |
| 5 | `today.md` onboarding skipped + Numbers-light: "0 g protein logged today", no invented target | **Resolved** | `today.md` 105-107 now has Standard (`0 kcal logged today`) and Numbers-light (`0 g protein logged today`, "never invents a target") variants, both with the "Set nutrition targets" link. |
| 6 | `contrast.mjs` data-ui assertion scoped to `components.md` §5.1 table rows, throws on 0, fails when a token is removed from the table; CVD unchanged with no token retuned; `tokens.md` lists the three thin margins | **Resolved** | See the break tests B-F above. The assertion isolates the §5.1 section and collects tokens only from table rows (hook column). `tokens.css` is not in the diff, and the checker CVD summary is unchanged. `tokens.md` now has a "Thin CVD margins note" naming Light HC chart 1/5 protan 10.2, Light HC macro energy/carbs protan 10.9 and Dark HC chart 5/6 deutan 11.1. |
| 7 | Multi-Add separators match `food-lines.ts` exactly, plus one line on B1c extensions | **Resolved** | `food.md` 148-151 lists new lines (`\r`, `\n`), `;`, commas not between two digits, and `and` / `plus` / `&` when followed by a quantity, keeping "one and a half" a single quantity. That matches `food-lines.ts` (`.split(/[\r\n;]|(?<!\d),|,(?!\d)/u)` then `splitConjunctions`). The B1c line covers dictation periods, "half and half" and "2% milk" (cf. `docs/task-specs/B1c.md` B1 and B3). |

### New issues

1. **minor — The stage 1–3 CSS exists only in the test fixture, and the mockup is Stage 0 only.** `components.md` §4.5 gives the stages, thresholds and arithmetic in prose and a table, but the grid placement for the sub-line (Prev spanning the row at Stage 1, Prev beside RIR at Stage 2) and the flex-wrap rules are written only in `tools/setrow-reflow.mjs`. `mockups/workout-logger.html` declares `container-type` and the Stage 0 grid but has no `@container` rules, so rendered in Chromium it overflows where the spec requires a later stage: 28 px at a 320 px viewport (container 280), 6 px at 360 px (302) and 2 px at 1024 px (306 px split pane). The checked-in screenshots (390 and 1440 px) are unaffected. Suggested fix: add the `@container` block from the tool to the mockup, or add the CSS to `components.md` §4.5 as the normative reference, or state that the mockup shows Stage 0 only and the tool is the reference for later stages. U1 can build from the table and the tool, so this is not a blocker.
2. **nit — `D1.md` §9 describes the model's sample content wrongly.** It says the worst-case content is Prev "225×12" and RIR "1.5". `setrow-reflow.mjs` actually uses Prev "100×10", Weight "102.5", Reps "12", RIR "2.5". The result is unaffected (cells are measured per `scrollWidth`), but the note should match the tool.
3. **nit — `ia.md` §5 key rules leave two edge cases open.** The cancelling key is consumed, but it is not stated whether a modifier shortcut such as `Cmd/Ctrl+K` pressed while a chord is pending runs (it should, and cancels the chord). AltGr layouts, where browsers report `ctrlKey` + `altKey` for characters like `@`, are covered only implicitly by "never fire with Ctrl/Alt held". One sentence would close both.
4. **nit — B1c wording.** `food.md` says the B1c extension splits on "sentence periods"; `docs/task-specs/B1c.md` B3 also covers `!` and `?`. Say "sentence punctuation".
5. **nit — Where `container-type` lives.** `components.md` says it is declared on the set list; the mockup declares it on `.ex-card` (the card, which contains the header and the "Add set" row) and the model on `.set-list`. The content-box width is the same (332 px in the mockup), so behaviour matches, but U1 should be told which element to use.

### Checked and fine

- Token values: `tokens.css` unchanged; CVD and contrast results identical to round 2.
- Core alignment: `quick-add.ts` warnings and errors, `LABEL_ENERGY_TOLERANCE`, `food-lines.ts` split rules, `FOOD_LINES_MAX` and `NOTE_MAX`.
- The mockup container widths equal the documented widths at 390, 320, 1024 and 1440.
- Prettier and eslint pass on the new `.mjs` files (CI).
- Stale wording is gone: no `20.5rem`, `334 px`, `1.23×`, `3.875rem`, `9.375rem`, `6.625rem` or "valid number" remains in `docs/design`.

### Unverified

- Real iOS Dynamic Type response of rem container queries, WebKit `font: -apple-system-body` with `tabular-nums`, VoiceOver and Taptic behaviour. These stay on the K5 real-iPhone checklist.
- The Chromium model is a fixture of the documented grid and not the real U1 component. Overflow was measured in Chromium only, not WebKit.
