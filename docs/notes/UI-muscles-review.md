VERDICT: FIX NEEDED

# UI-muscles review (Claude Opus, independent reviewer)

- Reviewed: `git diff c8c6831 41c37ee` (the author's 11 files) and `git show --remerge-diff d6384e8`, on
  `Kav1n/ui-muscles-review` at `da4d46e`. This is the tree that lands after UI-theme phase B and the integration branch
  at 1aef4ca.
- Contract: the author brief, `_build-common.md`, `_feature-common.md` and `reviews/_feature-review-common.md`.
- CI: **full CI skipped by coordinator ruling**; the coordinator's batch CI on the merged result is the gate. I ran these
  targeted checks instead:
  - `prettier --check` on the changed files and `docs/DATA_LICENSES.md`: pass.
  - `LINT_BASE=1aef4ca npm run lint:changed`: pass.
  - `npm run typecheck`: pass.
  - Vitest, 2 workers: `MuscleMap.test`, `training-ui.test`, `training-logger.test`, `tokens.contrast.test` and
    `features/progress/volume/`. 9 files and 79 tests passed.
  - `node docs/design/tools/contrast.mjs`: exit 0.
  - `npm run build` and `npm run check:bundle`: pass.
  - Eight E2E specs, one per run, on desktop-chromium with 1 worker. `progress-volume` also ran on iphone-webkit under
    `nice -n 10`. Results are in "E2E" below.
  - My own probe specs, Chromium only, kept under the gitignored `.shots/UI-muscles-review/probe/`.
  - A base build for comparison: the author's 11 files reverted with `git apply`, `npm run build`, the 200% text and
    search-timing probes, then `git apply -R` and a rebuild. `git status` was clean afterwards.

The art itself is a big step up from the old mannequin. Licence, provenance, the lazy chunk, bundle size, CLS, CSP,
axe and the token contrast all hold up, and every contrast number in the author's table reproduces exactly. Three things
stop a PASS:

- The selected-muscle highlight on the Progress volume map disappears for common heat tiers, so the brief's "visible
  focus ring" is not met.
- The figure is too small on desktop, which is Kavin's concern.
- At 200% text the figures overflow and the front one is cut off, 30 px worse than the old map.

The sheet should be reshot after the fix round (see "Sheet readiness").

## Issues

### 1. major: the selected-muscle ring is invisible when the muscle's heat tier matches `--focus-ring`
- **Where:** `apps/web/src/features/training/components/muscle-map/MuscleMapCanvas.tsx:204-207` (the
  `data-muscle-focus-overlay` path, stroke `var(--focus-ring)` 2.5) and `:77/:86/:95/:103` (the selected part's own
  stroke is also `var(--focus-ring)`).
- **What is wrong:** `--focus-ring` is drawn from the same lavender ramp as the heat fills. The ring therefore vanishes
  on these tiers:

  | Theme | Tier | Ring against fill |
  |---|---|---|
  | Light | 2 (6–10 sets) | 1.13:1 |
  | Dark | 3 (10–20 sets) | 1.00:1 (the ring is `#c4b5fd`, tier 3 is `#c4b5f9`) |
  | Dark | 4 | about 1.3:1 |

  In roles mode in light, `--focus-ring` equals `--accent`, so a focused primary muscle has a ring of 1.00:1. The brief
  (step 5) asks for "the selectedMuscle highlight with a visible focus ring".
- **Evidence** (Chromium, 3x crops of the Progress volume card, in `.shots/UI-muscles-review/`):
  - `zoom-volume-quads-dark.png`: quadriceps are selected (tier 3) and no ring is visible at all.
  - `zoom-volume-chest-light.png` against `zoom-volume-none-light.png`: chest is selected (tier 2). The only change is
    that the white seam around the pecs disappears.
  - Numbers: `/tmp/ui-muscles-review-probe/results/contrast.json`.
  - Selection itself works: clicking a map part selects the table row and adds 2 overlay paths, and keyboard selection
    through the table row adds the overlay. Only its visibility fails.
- **Fix:** draw the selection as a two-tone ring that contrasts with any fill. For example, an under-stroke of about
  4.5 in `var(--surface-raised)` (the card colour), then the 2.5 ring on top in `var(--fg)` or `var(--focus-ring)`.
  This is the usual halo pattern: one of the two strokes always clears 3:1. Use the same pair for `:focus-visible`
  and hover in `MuscleMap.css:39-51`.
  - In forced colours, the ring is `Highlight` (`MuscleMap.css:125-130`), and tier 4 is also filled `Highlight`. Use a
    `Canvas` halo with a `CanvasText` ring, or `Highlight` over a `Canvas` halo.
  - Add a unit test that the overlay renders both strokes.

### 2. major (design, Kavin's concern): the figure is too small on desktop
- **Where:** `muscle-map/MuscleMap.css:14-27` (`height: 14rem`, `15rem` from 640 px up) and the matching placeholder in
  `MuscleMap.tsx:51-52` (`h-56 sm:h-60`).
- **Evidence** (probe `layout.json`; shots `review-pullup-1440-{light,dark}.png` and `review-pullup-1920-light.png`):
  - At 1440 and at 1920 each figure is 123×240 px inside a 678 px wide map row. The two figures and their gap use
    about 270 px of 678, which leaves wide empty bands on both sides.
  - The author's own `pull-up-1440x900-*.png` shows the same.
  - Muscles like forearms, adductors and abductors are only a few pixels wide at that size.
- **Fix:**
  - Let the figure size follow its container. Put `container-type: inline-size` on the map's figure row and set the
    svg height to `min(22rem, calc((100cqi - gap) / 2 * 1280 / 656))`. A simpler alternative is `lg:` heights of about
    20–22 rem.
  - Keep the placeholder on the same rule, so CLS stays 0.
  - Optionally place the legend beside the figures at wide widths.
  - The same change fixes issue 3.

### 3. major (WCAG 1.4.4): at 200% text the figures overflow and the front figure is cut off; 30 px worse than base
- **Where:** same CSS (`MuscleMap.css:14-27`). The heights are in rem, but nothing caps them by the available width.
- **Evidence:** probes `probe3`/`probe4`, root font size set to 200%, Chromium. "Base" is my own build of `da4d46e`
  with the author's 11 files reverted (old MuscleMap), measured with the same probe the same hour. Results are in
  `/tmp/ui-muscles-review-probe/results/text200-*.json` and `finish200-*.json`.

  | Page, viewport | Base (old map) | UI-muscles | Change |
  |---|---|---|---|
  | Exercise detail, 390×844: page overflow | 21 px (svgs 192×352, front at x = −21) | 51 px (svgs 230×448, front at x = −51) | worse by 30 px |
  | Exercise detail, 320×568: page overflow | 56 px (front at x = −56) | 86 px (front at x = −86) | worse by 30 px |
  | Finish summary sheet, 390×844: sheet body overflow | 58 px (sw 366 / cw 308, front at x = −25) | 88 px (sw 396 / cw 308, front at x = −55) | worse by 30 px |
  | Finish summary sheet, 320×568: sheet body overflow | 93 px (sw 331 / cw 238, front at x = −60) | 123 px (sw 361 / cw 238, front at x = −90) | worse by 30 px |
  | Workout logger page, 390 and 320 | 0 px | 0 px | same (the inspector map is `hidden lg:block`) |

  - With the map hidden, the exercise detail has no overflow (`scrollWidthWithoutMap` = viewport), so all of it is the
    map's. The front figure's left part is at negative x: it cannot be scrolled to, and the "Front" caption is cut
    (`review-finish-390-text200.png`, `review-exercise-{390,320}-text200.png`, `review-pullup-390-text200.png`).
  - The base numbers match what the UI-glyphs author reported as "logger" overflow (21 px at 390, 56 px at 320), so
    that report was this exercise-detail case. The logger page itself does not overflow in either build.
  - Separate and pre-existing: with the finish sheet open at 200%, the page behind it is 476 px wide in both builds
    because of a `span` at x 189–451 outside the map. Not a UI-muscles finding.
- **Why major:** the brief and `_build-common.md` require WCAG 2.2 AA; content loss at 200% text fails 1.4.4. The
  old map already failed it, but this task rewrote the sizing and made it 30 px worse in every case.
- **Fix:** the width cap from issue 2 (`min(<rem height>, width-derived height)` with a container query on the figure
  row), plus `max-width: 100%` and `min-width: 0` on the row and its figures so they shrink instead of overflowing.
  Add an E2E or unit check: at 320×568 with 200% root font size, the exercise detail has
  `scrollWidth <= clientWidth` and both svgs have `left >= 0`.

### 4. minor: "middle-back" lights infraspinatus and teres major, not the mid-back muscles; the docs say "anatomically accurate"
- **Where:** `muscle-map/generate-body-art.mjs:271` (and `bodyArt.ts:318-336`); `docs/notes/UI-muscles.md:18` calls
  the split "anatomically accurate"; `docs/design/components.md:246`.
- **Evidence:** each upstream `upper-back` path rendered alone (`.shots/UI-muscles-review/anatomy-*.png`, script
  `/tmp/ui-muscles-review-probe/anatomy.mjs`):

  | Path | What it is | Maps to |
  |---|---|---|
  | left[1], right[2] | latissimus dorsi | lats (correct) |
  | left[0], right[0] | infraspinatus and teres minor, on the upper outer shoulder blade | middle-back |
  | left[2], right[1] | teres major (a small crescent) | middle-back |

  The rhomboids and middle trapezius between the shoulder blades belong to the single back trapezius path on each side.
  So Face Pull, Rear Delt Row, Y-T-W and Band Pull Apart (all `middle-back` in the catalog) light two patches out
  near the armpits. For Pull-Up the result looks plausible.
  - The art has no better split. The trapezius is one path per side.
  - The gluteal split is correct: [0] is the upper outer gluteus medius (abductors) and [1] is gluteus maximus (glutes).
  - The front calves split is anatomically right.
- **Fix:** pick one of these, and correct the wording either way:
  - (a) Keep the mapping and change the note and `components.md` to say what it is: "middle-back is drawn as the
    infraspinatus/teres region; the art has no separate rhomboid region".
  - (b) Move teres major (left[2], right[1]) to `lats`, its functional partner, so `middle-back` is only the
    infraspinatus region.
  - (c) Follow-up: in the generator, derive a mid and lower trapezius region by clipping the trapezius path. This
    must be precomputed; a runtime `clipPath` with `url(#…)` is not allowed.

  I recommend (a) now, with (c) recorded in `KNOWN_ISSUES` as a later improvement. Kavin should see the Face Pull map
  before deciding.
- `components.md:246` also lists `obliques` and `tibialis` as "non-muscle landmarks". They are muscles that the catalog
  does not name; reword to "regions with no catalog muscle".

### 5. minor: the obliques never light up
- **Where:** `generate-body-art.mjs` (the slug map) and `bodyArt.ts` (front `obliques` has `muscle: null`).
- **What is wrong:** free-exercise-db has no obliques muscle; oblique work (Side Bridge, Side Jackknife, Farmer's Walk)
  is tagged `abdominals`. Those exercises light only the rectus abdominis and leave the obliques as base, which is
  exactly where the user expects to see them.
- **Fix:** map the upstream `obliques` slug to `abdominals`. In heat mode they then share the abdominals tier, which is
  correct because the volume counts the same sets. Keep `tibialis` as base; it is a dorsiflexor and not in `MUSCLES`.

### 6. minor: forced colours tell primary from secondary by hue only, and heat tiers 0 and 1 collapse
- **Where:** `muscle-map/MuscleMap.css:78-140`.
- **Evidence** (probe `contrast.json`, `probe2` output; shots `review-forced-{light,dark}-pullup-1440.png`):
  - **Roles mode:**
    - Forced light: primary `Highlight` (navy, 5,0,72) against secondary `GrayText` (maroon, 96,0,0) is 1.36:1. At the
      shipped size both read as "dark".
    - Forced dark: cyan against green is 1.02:1.
    - `GrayText` also means "disabled" to forced-colour users.
    - The text legend is still there, so this is not a WCAG failure. It is weaker than the brief's "must still be told
      apart".
  - **Heat mode:**
    - Tier 0 (`Canvas`) and tier 1 (`ButtonFace`) both resolve to white in forced light and black in forced dark, so
      "none" and "under 6 sets" look the same.
    - The `VolumeDetail` legend swatches sit outside the map and are forced to `Canvas` (all five white or black), so
      the legend does not key the map.
    - The selected ring is `Highlight` on tier 4's `Highlight` fill (issue 1).
- **Fix:**
  - **Secondary:** use `Canvas` fill with a 2.5 `Highlight` stroke (outlined against filled is a shape cue, not hatching).
  - **Heat:** drop `ButtonFace` and use `Canvas`, `GrayText`, `LinkText` and `Highlight` with a heavier stroke on the
    upper tiers, or reuse the selected-ring approach.
  - **Volume legend:** put `forced-color-adjust: none` and the same system colours on the `VolumeDetail` legend
    swatches. `VolumeDetail.tsx` is outside the author's file list, so the coordinator decides whether that belongs in
    this fix round or in UI-refresh.

### 7. minor: the tests do not guard the anatomy split or the secondary colour
Break-and-revert proofs, each run as `npx vitest run …/MuscleMap.test.tsx`; I restored each change with `git checkout`
and `git status` is clean. Script and log: `/tmp/ui-muscles-review-probe/breaks.{sh,log}`.

| Break | Lines | Result |
|---|---|---|
| B1: Enter/Space handler disabled | `MuscleMapCanvas.tsx:127` | the keyboard test **fails** (good) |
| B3: a `<defs><pattern id="hatch">` added inside the svg | `MuscleMapCanvas.tsx` | the no-pattern test **fails** (good) |
| B2: middle-back path 0 swapped with lats path 0 | `bodyArt.ts:322` ↔ `:334` | **all 4 tests pass** |
| B4: secondary fill set to `var(--muscle-map-primary)` | `MuscleMapCanvas.tsx:94` | **all 4 tests pass**; also no hit in `training-ui` or `training-logger`, which only assert `data-muscle-role` |

- **Fix:**
  - Pin the lats paths, for example by their upstream index or by asserting that the lats bounding boxes start below
    the shoulder-blade line. A snapshot of `BODY_ART.back.parts.map(p => [p.id, p.paths.map(d => d.slice(0, 12))])`
    would also do.
  - Assert the rendered `fill` for primary, secondary and idle.

### 8. nit: generator output differs from the committed file until prettier runs
- **Where:** `generate-body-art.mjs` header (usage, lines 4-8).
- **Evidence:** I ran it against the npm-packed 3.2.0 (`/tmp/ui-muscles-review-probe/package`, shasum
  `f3d698ed48a3e6619c23cdafc1a3ef386f07f813`, matching the note):
  - The raw output has different indentation (429 lines added, 431 removed).
  - After `npx prettier --write` it is **byte-identical** to the committed `bodyArt.ts`.
- **Fix:** format inside the script (`scripts/gen-oss-notices.mjs` already imports prettier), or add the prettier step
  to the usage comment.

### 9. nit: the logger downloads the map chunks for a hidden inspector below `lg`
- **Where:** `WorkoutLoggerPage.tsx:1524` (`hidden lg:block` still mounts `MuscleMap`).
- **Evidence:** at 390 the logger requests `MuscleMap-*.js`, `MuscleMapCanvas-*.css` and `MuscleMapCanvas-*.js`
  (about 17.9 KB gzip) for a map that is not displayed. This works as a prefetch for the finish summary, which is
  always reached from the logger, so I would keep it. Mention it only if the logger's mobile weight becomes a concern.
  This is not a defect of UI-muscles; the inspector mounted the old map the same way.

## E2E
One spec per run, `--project=desktop-chromium --workers=1`, against one production build of `da4d46e` on port 4956.
Logs: `/tmp/ui-muscles-review-probe/e2e/`.

| Spec | Project | Result |
|---|---|---|
| `progress-volume` | desktop-chromium | 5 passed |
| `progress-volume` | iphone-webkit (`nice -n 10`) | 5 passed |
| `theme` | desktop-chromium | 20 passed |
| `training-library-gyms` | desktop-chromium | 4 passed, 1 failed (see below) |
| `training-routines` | desktop-chromium | 2 passed |
| `training-programs` | desktop-chromium | 6 passed |
| `training-logger` | desktop-chromium | 5 passed |
| `progress-exercise` | desktop-chromium | 5 passed |
| `db-csp` | desktop-chromium | 1 passed |

- The one failure is `[TR-1] exercise search p95 stays under 50 ms`: `Search p95 was 68.5 ms` at load average about 40.
  Rerun alone (`-g p95`, 1 worker): failed again, `87.7 ms`, at load average 52 on 8 cores.
- I count it as **machine load, not a UI-muscles finding**, but I checked, because the map *is* on that path: on
  desktop the detail pane shows `results[0]` (`ExercisesPage.tsx:87`), so every query re-renders `MuscleMap`.
  My probe `probe5` repeats the test's loop (205 queries, p95 of the last 200), two rounds each, on my base build
  (author's files reverted) and on the UI-muscles build, at load average about 30:

  | Mode | Base p50 / p95 (ms) | UI-muscles p50 / p95 (ms) |
  |---|---|---|
  | Detail follows the first result (the test's case) | 20.8 / 38.7, 17.6 / 31.5 | 15.8 / 31.1, 19.9 / 30.9 |
  | Detail fixed with `?selected=` | 15.2 / 26.4, 15.7 / 29.1 | 12.3 / 23.0, 15.2 / 22.7 |
  | Canvas chunk blocked (placeholder only) | 20.4 / 39.2, 17.9 / 34.6 | 14.5 / 25.2, 21.3 / 34.7 |

  The new map is no slower than the old one (if anything slightly faster), and both builds sit under 50 ms when the
  load is about 30. The failures came at load 40 to 52. Results: `/tmp/ui-muscles-review-probe/results/search-ab-*.json`.

## Probe results (Chromium; numbers from computed styles)

**Contrast.** Every value the author published reproduces exactly:

| Scheme | Primary / body | Secondary / body | Outline / body | Primary / secondary (luminance) |
|---|---|---|---|---|
| Light | 6.00 | 3.85 | 6.31 | 1.56 |
| Light, more contrast | 8.88 | 5.58 | 11.34 | 1.59 |
| Dark | 7.02 | 7.90 | 5.11 | 1.13 |
| Dark, more contrast | 8.62 | 9.18 | 11.45 | 1.07 |

- **Pairs the author did not report:**
  - Outline against the card: light 7.21, dark 5.90, more-contrast 13.3 and 13.6. So the coordinator's dark-outline
    concern is fine.
  - Body against the card is 1.14 to 1.19. That is fine: the outline carries the silhouette.
  - Primary against the card: 6.85 and 8.10. Secondary against the card: 4.40 and 9.11.
- **Primary against secondary:** they differ by hue, not lightness. Dark is only 1.13:1 in luminance. My CVD
  simulation (Machado 2009, full severity, `/tmp/ui-muscles-review-probe/cvd.mjs`) keeps them clearly apart for
  protan, deutan and tritan vision (ΔE76 at least 28 in every scheme). Only achromatopsia merges them (dark ΔE 4); the
  text legend covers that case. Teal is the right choice over the lighter-lavender alternative, which fails 3:1
  against the body.
- **Heat ramp:** adjacent steps are 1.52 to 2.04:1 in all four schemes. Tier 1 against the card is 3.03 (light) and
  3.01 (dark), but 2.86 in dark more-contrast. The ramp is a pre-existing token set, and the table carries the values.
- **Legend swatches** match the fills in all four schemes and in both forced modes. The volume legend colours match
  tiers 0–4 exactly.
- **Tier mapping:** checked against the seeded hard sets. Biceps 24 sets gives tier 4, forearms 11 and quadriceps 12
  give tier 3, chest 8 and calves 6 give tier 2, lats 4 and middle back 2 give tier 1, traps 0 gives tier 0. All match
  the legend bins.

**Layout.**
- Front and back stay side by side at 320, 390, 1440 and 1920 at 100% text, with no horizontal scroll. At 200%
  text they overflow (issue 3).
- At 320 each figure is 115×224 px in a 254 px card.

**CLS and lazy loading.**
- On the exercise detail at 390 and 1440, with the canvas chunk held back for 1.5 s, CLS is **0** and there are no
  layout-shift entries. The placeholder reserves the exact box.
- The canvas JS and CSS load only when a map mounts. `index.html` references neither.
- The finish sheet scored 0.64 CLS. Every shifted node is a dialog or page `DIV`, none inside the map, and the map
  chunk was already loaded by the logger. So the shift is not from UI-muscles, most likely the sheet's entrance. I did
  not verify whether it predates this task.

**Bundle.**
- Initial route: 188.10 KB gzip both with and without the author's changes (I rebuilt `da4d46e` with the author's diff
  reverted), so **+0.00 KB**.
- The `MuscleMap` wrapper chunk is 1.36 KB gzip (was 2.44 KB). The `MuscleMapCanvas` chunk is 15.92 KB JS plus 0.62 KB
  CSS gzip.
- The author's 185.96 KB was measured on the older base.

**CSP.**
- There are no `<style>` elements and no `style` attributes inside the map after it renders.
- The placeholder's `aspect-ratio` is set through React's style prop, which goes through CSSOM and is allowed under
  `style-src 'self'`.
- The probe saw no console CSP errors.

**Accessibility.**
- axe is clean on the exercise detail at 390 and 1440, light and dark, and on the Progress volume page, light and
  dark.
- The non-interactive map is a single `role="img"` with the summary label "Muscle map. Primary muscles: Lats.
  Secondary muscles: Biceps, Middle back.". Both svgs are `aria-hidden` and the text legend sits beside the map.
- On Progress volume the map sits inside `aria-hidden` with 0 focusables. Tab goes from the mode radios straight to
  the table row, and selection still works by pointer (map) and keyboard (table).
- Map parts under 24 px (neck 14×14, front trapezius 30×6, abductors 39×9) are covered by WCAG 2.5.8's
  equivalent-control exception, because the 44 px table rows do the same thing.

**Precision reduction.**
- I rendered the original and the reduced paths at 2x (480 px tall). Only 1 front pixel and 0 back pixels differ by
  more than 50% intensity; everything else is anti-aliasing. At 960 px tall it is 8 and 13 pixels. No visible drift.
- Images: `.shots/UI-muscles-review/precision-{front,back}-{480,960}.png`.

## Checked and fine
- **Licence:** the npm-packed `LICENSE` (MIT, "Copyright (c) 2022 ELABBASSI Hicham") matches, verbatim, the notices in
  the `bodyArt.ts` header and `DATA_LICENSES.md` §7. The summary row and `components.md` §4.8 name the same holder and
  version. Vendored, not the `@mjcdev` port; no npm dependency added.
- **Merge:** the `d6384e8` remerge-diff is correct. Figtree is §6 and the muscle art is §7, both summary rows are kept,
  and nothing was lost.
- **Colour tokens:** none of the three new files contains hex, `rgb(`, `hsl(`, `url(#`, `<pattern` or hatch code. The
  only "hatch" matches are comments that say there is none. Only `var(--…)` tokens and forced-colour system colours
  are used. No token changes: `tokens.css` and `docs/design/tokens.css` are untouched.
- **API:** the MuscleMap API is unchanged (`mode`, `primary`, `secondary`, `heat`, `selectedMuscle`,
  `onSelectMuscle`, `showLegend`, `className`). All six users compile and render: exercise detail, finish summary,
  logger inspector, routine volume preview, Progress volume and the `hosts.tsx` wrapper.
- **Interactive map:** when `onSelectMuscle` is set and no ancestor is `aria-hidden`, muscles become `role="button"`
  with `aria-pressed`, tabIndex 0 and Enter/Space handling (guarded by B1). Under `aria-hidden` they become
  pointer-only (a unit test covers this).
- **Mapping:** all 17 `MUSCLES` are mapped. Base slugs (head, hair, hands, feet, knees, ankles, obliques, tibialis)
  keep the body free of holes.
- **Seams:**
  - `git merge-tree` of HEAD with `Kav1n/ch1-charts` (73ca51b), `Kav1n/p2b-polish` (0983ef4, committed state only;
    its work is still uncommitted) and `Kav1n/ui-theme` (6585e71): clean.
  - With `origin/Kav1n/ui-glyphs` (74834ac): one conflict, in the `DATA_LICENSES.md` summary table. Both sides append
    a row; keep all three (Figtree, body art, movement glyphs).
- **UI-refresh** (`Kav1n/ui-refresh-spec`, B5) already fences off `MuscleMap.tsx` and the `muscle-map/` files. When it
  restyles the exercise detail, finish summary, volume preview and Progress volume, it must keep:
  - the `<MuscleMap>` props as passed today;
  - the `aria-hidden` wrapper plus the keyboard table in `VolumeDetail`;
  - the `VolumeDetail` legend on `var(--muscle-0..4)`;
  - no `overflow: hidden` on the card around the map (the svgs use `overflow: visible` for strokes);
  - a card width of at least 254 px at 320.

  Any change to `--accent`, `--chart-3`, `--surface-interactive`, `--surface-raised`, `--border-default`,
  `--muscle-stroke`, `--focus-ring` or `--muscle-0..4` must re-run the map pairs above. If issue 2 is fixed with a
  container query on the map, UI-refresh does not need to touch the map's size.

## LicensesPage row (to add after this review)
- **Where it goes:** `scripts/gen-oss-notices.mjs` builds `oss-notices.json` from `package-lock.json`, starting at the
  `apps/web` and `packages/core` workspaces. The art is vendored source, not a dependency, so the generator will never
  list it, and it should not be added to the lock file. The right home is `DATA_ATTRIBUTIONS` in
  `packages/core/src/schema/catalog.ts`, the list that `LicensesPage.tsx` renders under "Data sources". SecLists set
  the precedent: vendored MIT data with a full notice.
- **The entry:**
  ```ts
  export const BODY_HIGHLIGHTER_MIT_NOTICE = `MIT License\n\nCopyright (c) 2022 ELABBASSI Hicham\n\n…`; // verbatim upstream LICENSE
  {
    id: 'react-native-body-highlighter',
    name: 'react-native-body-highlighter (muscle map body art)',
    license: 'MIT',
    licenseUrl: 'https://opensource.org/licenses/MIT',
    sourceUrl: 'https://github.com/HichamELBSI/react-native-body-highlighter',
    redistributed: true,
    attribution:
      'Front and back body artwork in the muscle map adapted from react-native-body-highlighter 3.2.0 by ELABBASSI Hicham (MIT). Modified: path precision reduced and the upper-back and gluteal regions split.',
    notice: BODY_HIGHLIGHTER_MIT_NOTICE,
  }
  ```
  `checkDataAttribution` already rejects an MIT entry without a notice.
- **Tests and docs:**
  - Add a `catalog.test.ts` assertion like the SecLists one: the notice starts with "MIT License\n\nCopyright (c) 2022
    ELABBASSI Hicham" and contains "Permission is hereby granted".
  - Add the same strings to `DATA_LICENSES.md` "Exact In-App Attribution Strings (`DATA_ATTRIBUTIONS`)", which mirrors
    that list verbatim.
- **Source of the text:** copy it from the npm tarball's `LICENSE` (identical to the `bodyArt.ts` header). Do not parse
  the header at runtime; that would pull the art chunk into the licences page.
- **Scope:** this touches `packages/core`, outside the author's current file list. The coordinator should allow those
  three files in the fix round.

## Sheet readiness
**Not ready to show Kavin yet.** The author's sheet
(`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-muscles/.shots/UI-muscles/`, 19 PNGs, no duplicates)
contains everything the brief asked for:
- 12 exercise shots;
- `sheet-1x` and `sheet-2x` with the alternative-secondary row labelled as failing 3:1;
- `before-after`;
- the two volume heat shots;
- the two forced-colour shots.

Issue 2 changes the size of every 1440 shot, and issue 1 (if a selected state is shown) and issue 6 change the volume
and forced shots. After the fix round, reshoot all 12 exercise shots, both sheets, `before-after`, both
`volume-heat-*` and both `forced-*`. Add one shot of a selected muscle on Progress volume in each theme, so Kavin sees
the ring. Add a 320×568 shot of the exercise detail and of the finish sheet at 200% text, so the issue 3 fix is visible.

If issues 4 and 5 change the mapping, add a Face Pull or Band Pull Apart shot and a Side Bridge shot, so Kavin can
judge the back and obliques.

`before-after.png` is a composed page with its own title. That is fine for the sheet, but say in the hand-off that it
is not an app screen.

## Unverified
- A real iPhone, as always: Safari rendering of `vector-effect: non-scaling-stroke` at device pixel ratio 3, and tap
  accuracy on small parts.
- Real Windows High Contrast themes. Chromium's emulated forced palette is synthetic, so the hue-only separation in
  issue 6 may be better or worse in Windows' own themes.
- Whether the finish-sheet CLS (0.64) predates UI-muscles. Its sources are outside the map.
- Screenshots were taken on Chromium only (the WebKit CSP limitation); WebKit was used for behaviour only.

---

## Re-review 1

VERDICT: PASS

- Reviewed: fix round 1, `git diff 05a1e4c bf4b11f` (15 files), merged into `Kav1n/ui-muscles-review` as 6192743
  together with the integration branch at c706f2d (5f138aa). `docs/DATA_LICENSES.md` and `docs/design/components.md`
  differ from c706f2d only by UI-muscles' own changes. `package-lock.json` is unchanged, so no `npm ci`.
- All measurements below are mine, on one production build of 5f138aa (port 4956), Chromium unless stated. Probe specs
  are under the gitignored `.shots/UI-muscles-review/probe/specs/` (`rr1.spec.ts`, `rr1b.spec.ts`, and `probe3`/`probe4`
  rerun with `PROBE_LABEL=rr1`). Results: `/tmp/ui-muscles-review-probe/results/rr1-*.json`.
- Issues 1, 2 and 3 (the majors) are fixed, and every number the author published for them reproduces. Issues 4-8 and
  10 are fixed. What is left is nits, none of which blocks a merge.

### Findings

| # | Issue | Status | My evidence |
|---|---|---|---|
| 1 | Selected ring invisible on some heat tiers | **Fixed** | Halo + ring overlay. On the volume page I selected quadriceps (tier 3), biceps (tier 4) and chest (tier 2) and read the computed strokes. The lowest max(halo, ring) against the card and every tier fill is 5.87 (light), 5.43 (light more), 5.19 (dark), 5.36 (dark more), 13.99 (forced light) and 13.76 (forced dark); ring against halo is 15.65 to 21. Hover shows the same pair (8 halo + 8 ring paths with chest selected and quadriceps hovered). Shots `rr1-volume-biceps-*.png`, `rr1-volume-hover-{light,dark}.png`. |
| 2 | Figure too small on desktop | **Fixed** | Pull-Up detail: each figure is 172×336 at 1440×900 and 1920×1080, 150×293 at 390, 117×229 at 320, side by side with no horizontal scroll. Break test: `21rem` → `16rem` in `layout.ts` makes the desktop E2E test fail (`front.height >= 300`). |
| 3 | 200% text overflow | **Fixed** | Exercise detail at 200%: 0 px overflow at 390×844 (was 51) and 320×568 (was 86); figures 120×235 and 87×170, both `left >= 0`, captions inside. Finish sheet at 200%: the map adds 0 px (sheet scroller sw/cw 317/308 at 390 and 270/238 at 320, identical with the map hidden; was +30 px over base). Logger page: 0 px at both widths. Break test: the old rem-only sizing (no `cqi` cap, no `max-width`) makes both 200% E2E tests fail. |
| 4 | "middle-back" wording and split | **Fixed** | Teres major moved to `lats` (my option b); `middle-back` is now upstream `upper-back` left[0], right[0] only, the infraspinatus region. `components.md` now says "regions with no catalog muscle" and makes no rhomboid claim. B2 (swap a middle-back path with a lats path) now fails the unit test. Face Pull shot shows two patches on the outer shoulder blades. |
| 5 | Obliques never light | **Fixed** | `front-abdominals` has slug `abs+obliques` with 24 paths; there is no separate obliques part; `front-tibialis` stays `muscle: null`. Side Bridge shot lights the obliques with the abs. |
| 6 | Forced colours | **Fixed** | Roles: primary `Highlight` fill with 1.5 `CanvasText` stroke, secondary `Canvas` fill with 2.5 `Highlight` outline, idle `Canvas` with 0.75 `CanvasText`, so primary and secondary differ by shape as well as colour. Heat: tier 0 `Canvas`/`CanvasText` 0.75 and tier 1 `Canvas`/`Highlight` 2.25 no longer collapse; tiers 2-4 are `GrayText`, `LinkText`, `Highlight`. The `VolumeDetail` legend swatches now take the same fill and border colour as their tier in both forced modes (shot `rr1-volume-biceps-forced-dark.png`). |
| 7 | Tests miss the anatomy split and the secondary colour | **Fixed** | B2 now fails "maps every member… pins the anatomy splits"; B4 (secondary fill → primary) now fails the distinct-fills test. Both reverted; `git status` clean. |
| 8 | Generator output needs prettier | **Fixed** | Ran the generator twice against the npm-packed 3.2.0: both outputs are byte-identical to the committed `bodyArt.ts` (40,228 bytes) and pass `prettier --check`. |
| 9 | Logger prefetch | Closed | Coordinator decision. |
| 10 | Licenses row | **Fixed** | `DATA_ATTRIBUTIONS` entry as recommended, with "obliques mapped to abdominals, teres major grouped with lats" added to the modifications. Scripted checks: the attribution string occurs verbatim twice in `DATA_LICENSES.md` (§7 and the in-app strings list); `BODY_HIGHLIGHTER_MIT_NOTICE` equals the npm tarball's `LICENSE` (whitespace-normalised) and all 17 lines appear in `DATA_LICENSES.md`. `catalog.test.ts` asserts the notice. `DataAttributionId` is used only inside `catalog.ts`, so nothing is persisted or synced. `about-diagnostics` E2E (covers `/about/licenses` offline) passes. |

### Nits (no fix needed before merge)
- **Stale wording in the author's note.** `docs/notes/UI-muscles.md:18` still calls the old split "completely distinct,
  anatomically accurate regions" with the old index list, and line 62 still lists `obliques` among the `--muscle-0`
  regions and calls the base slugs "non-muscle landmarks". The "Fix round 1" section is correct; the coordinator can
  ask for a one-line correction or leave it, since the note is history.
- **Fixed waits in `e2e/muscle-map.spec.ts`:** `waitForTimeout(150)` at lines 28 and 143 and `(200)` at line 243, after
  setting the root font size and before reading layout. They pass, but a `expect.poll` on the svg width would be the
  house style.
- **CLS on WebKit is vacuous** in the desktop test: WebKit has no `layout-shift` entries, so `cls` stays 0 there. The
  Chromium run is the real check (and my own probe agrees: CLS 0 at 390 and 1440 with the canvas chunk held back
  1.5 s, placeholder box = final box, 150×317 and 172×360 figures).
- **Forced-colour swatch borders** render 1/2/1/2/2 px against map strokes of 0.75/2.25/1/1.5/2.5. Chromium rounds
  border widths down, so the legend reads the same; no action.
- **Notice placement.** The full MIT notice lands in the lazy `schema-*.js` chunk (shared by the exercise detail,
  Licenses, Data and Volume pages), about 0.6 KB gzip. That is where the SecLists notice already lives; not on the
  initial route.
- **Pre-existing, not the map:** at 200% text the finish sheet body still overflows by 9 px (390) and 32 px (320) with
  the map hidden, and the page behind the sheet is 476 px wide because of the "Share summary card" button label. Both
  are the same with and without the map; they belong to the finish summary owner (UI-refresh).

### Checks
- `prettier --check` on the 15 changed files: pass.
- `LINT_BASE=c706f2d npm run lint:changed` (13 files): pass.
- `npm run typecheck`: pass.
- Vitest, 2 workers: `MuscleMap.test`, `training-ui.test`, `training-logger.test`, `tokens.contrast.test`,
  `features/progress/volume/` and `catalog.test`: 10 files, 93 tests passed.
- `node docs/design/tools/contrast.mjs`: exit 0.
- Unit break tests B2 and B4: both now fail as they should (`/tmp/ui-muscles-review-probe/rr-breaks.log`).
- E2E break tests on `muscle-map.spec` (build, run, `git checkout`, rebuild; final canvas chunk hash matches the
  original `MuscleMapCanvas-CAXqHxTL.js`): rem-only sizing fails tests 1 and 2; `16rem` fails test 3.
- E2E, one spec per run, 1 worker, logs `/tmp/ui-muscles-review-probe/e2e/rr-*.log`:

  | Spec | Project | Result |
  |---|---|---|
  | `muscle-map` | desktop-chromium | 3 passed |
  | `muscle-map` | iphone-webkit (`nice -n 10`) | 3 passed |
  | `progress-volume` | desktop-chromium | 5 passed |
  | `progress-volume` | iphone-webkit (`nice -n 10`) | 5 passed |
  | `training-library-gyms` | desktop-chromium | 4 passed, 1 failed: `[TR-1] search p95` at 51.1 ms (load about 33). Rerun alone with `-g p95`: passed. Machine load, as in the first review. |
  | `training-logger` | desktop-chromium | 5 passed |
  | `progress-exercise` | desktop-chromium | 5 passed |
  | `about-diagnostics` | desktop-chromium | 3 passed |
  | `theme` | desktop-chromium | 20 passed |
  | `db-csp` | desktop-chromium | 1 passed |

### Bundle
- `npm run check:bundle`: PASS. Initial route 183.00 KB gzip (542.97 KB raw), equal to the coordinator's integration
  figure, so **+0.00 KB**; 17.00 KB headroom.
- Lazy chunks, as Vite reports them (gzip): `MuscleMap` wrapper 1.36 KB, `MuscleMapCanvas` JS 16.18 KB, CSS 0.67 KB.
  My own `gzip -9`: 1.38, 15.98 and 0.71 KB. The overlay and forced-colour rules add a few hundred bytes to the lazy
  chunks only.

### Sheet readiness
**Ready to show Kavin.** `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-muscles/.shots/UI-muscles/` has 29
PNGs, no duplicates (md5), and every shot my review asked for: the 12 exercise shots, both sheets, `before-after`, both
volume heat shots, both volume selected shots, the four forced shots, the two 200% text shots, and Face Pull and Side
Bridge in both themes. They were taken at 07:47-07:49, 20 minutes before the commit, but every one I checked matches
the committed tree (1440 figures 172×336, halo + ring on the selected quadriceps, teres major in lats, obliques lit,
no 200% overflow). `before-after.png` and the two `sheet-*` files are composed pages, not app screens.

Open these first:
1. `before-after.png`: old mannequin against the new art, three exercises.
2. `sheet-1x.png`: chosen palette in light and dark, phone and desktop, plus the rejected secondary colour.
3. `pull-up-1440x900-light.png`
4. `pull-up-390x844-dark.png`
5. `face-pull-1440x900-light.png`: how "middle back" is drawn.
6. `side-bridge-390x844-dark.png`: obliques now light with the abs.
7. `volume-selected-light-1440x900.png` and `volume-selected-dark-1440x900.png`: the selected-muscle ring on Progress.
8. `forced-dark-volume-1440x900.png`: Windows high-contrast style.
9. `text200-exercise-320x568.png`: the map at 200% text on the smallest phone.

**My view, as a user would see it:** The new figures look like a real fitness app: proper muscle shapes, front and
back side by side, big enough on a desktop to read at a glance, and purple versus teal makes "main muscle" versus
"also works" obvious. The Progress heat map now reads well too, and the selected muscle gets a clear dark-and-light
outline in every theme. The one thing a lifter may notice is that "middle back" lights two patches on the outer
shoulder blades rather than the strip between them, because the art has no separate region there; the wording no
longer over-claims, and a finer back split stays a possible follow-up.

### Unverified
- A real iPhone (Safari rendering of the halo and ring at device pixel ratio 3, tap accuracy on small parts) and real
  Windows High Contrast themes; Chromium's forced palette is emulated.
- Screenshots were taken on Chromium only; WebKit ran behaviour only (`muscle-map` and `progress-volume`).
- I did not open `/about/licenses` by hand; the `about-diagnostics` E2E covers it offline and the strings are checked by
  script.
