VERDICT: FIX NEEDED

Independent review of **UI-glyphs** (`cb31848`, reviewed on `Kav1n/ui-glyphs-review` at `7605026`, which merges integration `0983ef4` cleanly on top of `cb31848`). Author: Claude Opus (`cb31848`, on top of Claude Sonnet's draft `adc5591`). Reviewer: Gemini Neon.

> Note: Per coordinator handoff (2026-12-08 05:36 UTC), Kavin already ordered a full redraw of all 16 glyphs in Lucide outline style (2 px outline strokes, open-ring heads, outline equipment, larger disc fill). This review completes the full audit of `cb31848` so all glyph, geometry-audit, layout, and E2E findings carry directly into the redraw.

## Targeted checks (full CI skipped per coordinator ruling)

Full `npm run ci`, full E2E, and coverage runs were skipped per the coordinator's server-CPU ruling (batch CI on the merged result is the gate). All targeted checks ran after `npm run build` on `E2E_PORT=4961`:

| Check | Result |
|---|---|
| `npx prettier --check` on all 10 changed files | PASS |
| `LINT_BASE=0983ef4 npm run lint:changed` | PASS (8 files) |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e) |
| `npx vitest run apps/web/src/features/training/components apps/web/src/features/training/exercises --maxWorkers=2` | PASS (4 files, 91 tests) |
| `npm run build && npm run check:bundle` | PASS — initial route **186.97 KB** gzip (13.03 KB headroom; **+0.00 KB** over integration `0983ef4`) |
| `e2e/training-glyphs.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (2 passed, 20.7s) |
| `e2e/training-glyphs.spec.ts` (`iphone-webkit`, `nice -n 10 --workers=1`) | PASS (1 passed, 1 skipped, 27.9s) |
| `e2e/training-library-gyms.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (5 passed, 41.4s) |
| `e2e/training-library-gyms.spec.ts` (`iphone-webkit`, `nice -n 10 --workers=1`) | PASS (4 passed, 1 skipped, 1.0m) |
| `e2e/progress-exercise.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (5 passed, 27.6s) |
| `e2e/db-csp.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (1 passed, 5.5s) |

## Reviewer contact sheets & evidence renders (`.shots/UI-glyphs-review/`, gitignored)

All rendered independently from this branch's `movementGlyphs.ts` and `lucide-react@1.88.0` in `node_modules` with third-party requests aborted, using Today's Dark / Dark HC (`apps/web/src/ui/tokens.css`) and UI-theme Light / Light HC / Dark / Dark HC (`origin/Kav1n/ui-theme:apps/web/src/ui/tokens.css`):

- `.shots/UI-glyphs-review/sheet-1x.png` — all 16 glyphs at 20/24/34 px in 32/40/56 px discs across all 6 theme states (`deviceScaleFactor: 1`)
- `.shots/UI-glyphs-review/sheet-2x.png` — same at `deviceScaleFactor: 2`
- `.shots/UI-glyphs-review/lucide-strip.png` — 6 Lucide icons the app uses (`Dumbbell`, `Timer`, `Calendar`, `ScanBarcode`, `Search`, `Zap`) next to 6 Castiron glyphs at 20/24/34 px bare and in 32/40/56 px discs (UI-theme Light, UI-theme Dark, Today's Dark)
- `.shots/UI-glyphs-review/zoom-grid.png` — 4× zoomed (96 px) view of all 16 glyphs on the 24×24 grid with safe-area box and center crosshairs beside their 32/40/56 px discs
- `.shots/UI-glyphs-review/forced-colors.png` — Chromium `forcedColors: 'active'` on `/train/exercises`
- `.shots/UI-glyphs-review/reflow-320px.png` — `/train/exercises` at 320 px width (100% text)
- `.shots/UI-glyphs-review/zoom-200pct-list.png` — `/train/exercises` list rows at 390×844 with 200% text zoom (`32px` root) showing the 80 px disc / 24 px SVG mismatch and horizontal pill clipping
- `.shots/UI-glyphs-review/standalone-detail-1440x900.png` — standalone `/train/exercises/fx:90_90_Hamstring` at 1440×900

---

## Per-glyph verdict & redraw guidance

Measured from the serialized `<svg>` markup (`viewBox="0 0 24 24"`, `stroke-width="2"`, including 1 u stroke half-width on each side). **Disc fill @ 40 px** is `(bboxW / 40) × (bboxH / 40)` because `ExerciseGlyphBadge` draws a 24 px SVG inside a 40 px disc (1 viewBox unit = 1 CSS px). Optical center target is `(12.0, 12.0)`.

| Glyph ID | Verdict | Bbox (u) / Center | Disc fill @ 40 px | Why / what to redraw (carries into Lucide-outline redraw) |
|---|---|---|---|---|
| `squat` | **REDRAW** | `10.5×14.5` · `(11.3, 15.8)` | 26% × 36% | Reads as a lightning bolt (`⚡`) with a dot on top at 20–34 px; no barbell/load cue; hip crease is only 0.5 u below knee so thigh reads flat; pushed down and far too small. Redraw centered and larger (~18–20 u) with an open-ring head, clear squat hip-below-knee angle, and barbell/plate outline on the upper back. |
| `hinge` | **REDRAW** | `21.0×15.5` · `(12.0, 15.3)` | 53% × 39% | Front view omits legs completely ("hidden behind bar"), so it reads as a tent/bell or person behind a counter rather than a hip hinge. Redraw in side or 3/4 profile showing actual hip-hinge mechanics (hips pushed back, flat angled torso, near-vertical shins, arms hanging straight down to an outline barbell/plate or kettlebell), centered vertically. |
| `lunge` | **REDRAW** | `11.0×16.0` · `(10.5, 15.0)` | 28% × 40% | No arms at all; at 20–24 px it reads as a backwards lowercase `h` or kneeling/tripping figure; narrow and off-center. Redraw wider and centered with an open-ring head, clearer front/rear stride separation, and subtle arms or hanging dumbbell outlines so the split-squat stance is unmistakable. |
| `horizontalPush` | **REDRAW** | `16.0×16.5` · `(11.5, 14.8)` | 40% × 41% | Confusing double-circle silhouette: the `r=2.5` barbell plate sits over the chest like a giant hollow head larger than the solid head dot floating off the right end of the bench; torso floats 2 visual units in mid-air above a tiny 6 u bench; arm at lockout is only 3.5 u (canon is 6 u); head sits only 1.27 u from the bench and 1.71 u from the plate. Rest the lifter's back ON the bench, use an open-ring head and outline barbell/plates clearly above the torso (or a clear front/elevated view), and fill more of the disc. |
| `verticalPush` | **REDRAW** | `16.0×20.0` · `(12.0, 13.0)` | 40% × 50% | Draws the *start* position (weights at ear height `y=7`) instead of overhead lockout, making it nearly indistinguishable from `raise` at 20–24 px (both read as tiny `T`-shaped stick men); dumbbells are 3 u dashes only 1.47 u from the solid head dot. Redraw at **overhead lockout** (arms pressed high above the open-ring head holding an outline barbell or rounded-rect dumbbells) so it separates cleanly from `raise`. |
| `horizontalPull` | **REDRAW** | `20.5×13.0` · `(12.8, 16.5)` | 51% × 33% | Cable (`M3.5 17.5H22`) is one unbroken line running straight *through* the torso/belly so forearm and cable merge; crushed into the bottom third of the disc so it reads as a stapler/sled/submarine. Center vertically, separate the pulled elbow/forearm from a distinct handle + cable outline, and give the seated torso and head open-outline proportions. |
| `verticalPull` | **REDRAW** | `7.5×22.0` · `(8.8, 12.0)` | 19% × 55% | Extremely narrow vertical squiggle (7.5 u wide, shifted 3.2 u left of center); at 20–24 px reads as a musical clef or seahorse, not a lat pulldown/pull-up. A symmetrical front-view lat pulldown or pull-up (wide bar at top, open-ring head centered, arms pulling down in a strong `W`/`Y` shape) will fill ~70% of the disc width and read instantly at 20 px. |
| `carry` | **REDRAW** | `18.0×20.0` · `(12.0, 13.0)` | 45% × 50% | Kettlebells (`r=1.5`, stroke 2) leave only a 1 u pinhole and read as pom-poms/maracas at 20–24 px; static inverted-V legs are identical to `verticalPush`/`raise` with no walking/carry motion cue. Redraw with open-ring head, distinct outline kettlebell/handle or suitcase-dumbbell shapes, and a walking stride cue (or 3/4 view). |
| `core` | **REDRAW** | `20.0×7.0` · `(11.5, 19.5)` | 50% × 18% | Worst disc-fill ratio in the set: a 7 u-tall horizontal line jammed at `y=16..23` (top two-thirds of the disc is empty); at 20–24 px reads as a minus sign or tiny caterpillar. Vertically center the pose around `y=12`, use an open-ring head and fuller forearm-plank (or angled hollow/crunch) geometry that uses at least 14–16 u vertically. |
| `conditioning` | **REDRAW** | `13.0×18.0` · `(10.0, 14.0)` | 33% × 45% | Best pose recognition in the set (reads as running even at 20 px), **but** fails Kavin's Lucide-outline bar: solid-dot head, thin stick limbs, shifted left/down (`ctr=(10.0, 14.0)`), fills only 33%×45% of the disc, and has a 1.60 u gap between leg and arm subpaths. Keep the dynamic running pose, scale up and center it in the disc with an open-ring head and clean 2 u spacing. |
| `mobility` | **REDRAW** | `16.5×10.5` · `(10.3, 17.8)` | 41% × 26% | Tiny cobra curve crammed into the lower-left (`y=12.5..23`); straight arm is only 4.12 u (canon is 6 u); at 20–24 px reads as a snail/shoe/seal rather than mobility/stretching. Center vertically, open-ring head, fuller silhouette (e.g. larger centered cobra or overhead reach/child's-pose/hip-opener outline) filling far more of the disc. |
| `curl` | **REDRAW** | `6.0×20.0` · `(11.0, 13.0)` | 15% × 50% | Narrowest glyph in the set (6 u wide = 15% of disc width): upper arm is merged invisibly into the vertical torso stick and the dumbbell (`x=13`) sits only 1.0 u (edge-to-edge) from the torso (`x=10`), collapsing at 20–24 px into a lowercase `i` with a wart. Redraw with a clearly separated upper arm, flexed elbow, forearm, and outline dumbbell (or focused upper-body/arm-curl outline) filling the disc width. |
| `extension` | **REDRAW** | `10.0×22.0` · `(13.0, 12.0)` | 25% × 55% | Upper arm is again invisible inside the torso stick; the diagonal cable rising to `(17, 2)` makes it read as a person holding a flag, wand, or lowercase `y` rather than triceps extension. Redraw with unmistakable triceps geometry (e.g. overhead dumbbell extension with bent elbow behind an open-ring head, or a wide, separated cable pushdown with clear upper arm, elbow, forearm, and handle). |
| `raise` | **REDRAW** | `18.0×20.0` · `(12.0, 13.0)` | 45% × 50% | Generic T-pose scarecrow stick figure (`M4 9h16` bar through shoulders) that collides visually with `verticalPush` at 20–24 px; tiny 3 u tick dumbbells; solid head dot. Redraw with open-ring head, distinct outline dumbbells (`rx="2"`), and slight abduction arc/motion cue so it looks crafted for Castiron and clearly distinct from overhead press. |
| `legIsolation` | **REDRAW** | `12.5×18.5` · `(9.8, 13.8)` | 31% × 46% | Body floats 2 visual units in mid-air above a tiny stool with zero arms; reads as a floating `L` over a table; shifted left (`x=9.8`). Redraw centered with the seated figure resting ON the seat, an open-ring head, a bracing arm, and an extended leg with a clear ankle-pad/roller circle outline. |
| `generic` | **REDRAW** | `22.0×12.0` · `(12.0, 12.0)` | 55% × 30% | Bare `++` / `H`-bar (`M2 12h20`, `M6 7v10M18 7v10`); violates the file's own equipment rule (10 u plate strokes here vs 5 u in `hinge`), looks like generic railroad-track clip art, and sits as a thin strip. Draw proper Lucide-style outline barbell plates (`rx="2"` rounded rects) with real visual weight matching `lucide-react`'s `Dumbbell`. |

### Family judgment next to Lucide icons (`.shots/UI-glyphs-review/lucide-strip.png`)

- **Stroke weight & caps/joins:** Technically identical (`viewBox="0 0 24 24"`, `stroke-width="2"`, `stroke-linecap="round"`, `stroke-linejoin="round"`).
- **Visual density, scale & style mismatch:** Side by side with `Dumbbell`, `Timer`, `Calendar`, `ScanBarcode`, `Search`, and `Zap`, the Castiron set does **not** belong to the same icon family yet. Lucide icons are built from **open, geometric outlines** that optically center at `(12, 12)` and fill ~75–85% of the 24×24 box. The Castiron glyphs read as tiny, bottom-heavy stick figures with solid 4 u head blobs (`r=1` + `stroke-width=2` fills the circle completely) pinned to `y=22` — leaving huge empty space in the upper half of every crouched/seated/floor disc.
- **Two structural levers for the redraw:**
  1. **Drop the `y=22` ground-line pin** and optically center every glyph around `(12, 12)` using the full `2..22` safe area (18–20 u in the dominant axis), with open-ring heads (`r >= 2`, ideally `r=2`–`2.5`, leaving a true hollow center) and outlined equipment (`<rect rx="2">` / hollow rings).
  2. **Increase the glyph-to-disc ratio in `ExerciseGlyphBadge`** (`MovementGlyph.tsx:60`) from 60% (`20/32`, `24/40`, `34/56`) to ~65–70% (or verify 24 px inside 36–40 px once the figures fill 18–20 u of the 24×24 canvas — filling 20 u at 24 px already doubles `squat`/`core`/`curl`'s disc coverage from 15–36% to 50%+, while keeping 1:1 2 px stroke parity with Lucide!).

---

## Numbered issues

### 1. [MAJOR] All 16 glyphs fail Kavin's quality bar (recognisability, Lucide outline style, proportions, optical centering & disc fill)
- **File:** `apps/web/src/features/training/components/movementGlyphs.ts:68-130` (and `MovementGlyph.tsx:60`)
- **What is wrong:** Every glyph uses solid-dot heads (`r=1` with `stroke-width=2` renders as a solid 4 u disc) and stick-figure strokes pinned to `y=22`. Most fail label-free recognition at 20–24 px (`squat` → lightning bolt, `curl` → `i` with a lump, `extension` → flagpole/`y`, `horizontalPush` → double-head scooter, `hinge` → legless tent, `verticalPull` → seahorse/clef, `horizontalPull` → cable slicing through torso, `core` → bottom-pinned dash, `verticalPush` vs `raise` → indistinguishable `T` stickmen). Disc fill averages ~36%×40% (down to 15% width for `curl` and 18% height for `core`).
- **Evidence:** `.shots/UI-glyphs-review/sheet-1x.png`, `.shots/UI-glyphs-review/sheet-2x.png`, `.shots/UI-glyphs-review/lucide-strip.png`, `.shots/UI-glyphs-review/zoom-grid.png`, and the per-glyph table above.
- **Suggested fix:** Redraw all 16 glyphs in Lucide's open-outline language (2 px strokes, open-ring heads `r >= 2`, outline equipment with `rx="2"` where rectangular, optically centered around `(12, 12)`, filling 18–20 u of the 24×24 canvas, following the per-glyph pose recommendations above).

### 2. [MAJOR] 200% text zoom balloons the disc to 80 px while leaving the SVG at 24 px and clips equipment pills in library rows
- **File:** `apps/web/src/features/training/components/MovementGlyph.tsx:60-66`, `apps/web/src/features/training/exercises/ExercisesPage.tsx:241-259`
- **What is wrong:** `DISC_CLASS_FOR_SIZE` sizes the disc using Tailwind `rem` classes (`h-8 w-8`, `h-10 w-10`, `h-14 w-14`), whereas `MovementGlyph` renders fixed-pixel `width={20|24|34}` / `height={20|24|34}`. At 200% text zoom (`html { font-size: 32px }`, mirroring iOS Accessibility Dynamic Type / WCAG 1.4.4 text resize), the row badge inflates to **80×80 px** while the SVG inside remains **24×24 px**. Combined with `shrink-0` on the badge and `shrink-0` on the equipment pill inside a non-wrapping `flex items-center justify-between` header row, every visible row at 390 px width overflows horizontally (`a.scrollWidth = 359–494 px` inside `a.clientWidth = 324 px`) and `ul.overflow-hidden` silently clips the equipment pill off the right edge (`Cables` → `Cable`).
- **Evidence:** Built-app Chromium probe at `390×844` with `32px` root (`ulW=326`, all 8 sampled rows `aScrollW=359..494 > aClientW=324`, `badgeW=80`, `svgW=24`); screenshot `.shots/UI-glyphs-review/zoom-200pct-list.png`.
- **Suggested fix:** Size the disc in fixed pixels matching `MovementGlyph` (`h-[32px] w-[32px]`, `h-[40px] w-[40px]`, `h-[56px] w-[56px]`), matching the app's existing `min-h-[44px]` / `min-h-[56px]` pattern so the decorative disc stays proportional to its SVG and doesn't steal 80 px of row width at 200% text zoom; and add `flex-wrap` on the name+pills flex row in `ExercisesPage.tsx:245` so equipment pills wrap cleanly instead of clipping at high text zoom.

### 3. [MAJOR] Desktop E2E clicks the already-selected first row (no-op), producing a duplicate `library-detail-1440x900.png` and leaving `/train/exercises/$id` untested at 1440×900
- **File:** `e2e/training-glyphs.spec.ts:65-75` (interacting with `apps/web/src/features/training/exercises/ExercisesPage.tsx:88, 226-240`)
- **What is wrong:** At 1440×900 (`>= 1024 px`), `ExercisesPage` auto-selects `results[0]` ("45-Degree Leg Press") into the right split pane on initial load (`ExercisesPage.tsx:88`), and row link `onClick` calls `event.preventDefault(); updateSearch({ selected: ex.id })` (`ExercisesPage.tsx:237-238`) instead of navigating to `/train/exercises/$id`. Therefore `await rows.first().getByRole('link').click()` in `e2e/training-glyphs.spec.ts:66` clicks the already-selected row and changes nothing visually; line 67's `page.getByRole('heading', { level: 1 }).last()` still matches `<h1>Exercises</h1>`; and line 68's `main [data-testid="exercise-glyph-badge"]` `.last()` matches the split-pane badge that was already rendered before the click.
- **Evidence:** `sha256sum` confirms `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs/.shots/UI-glyphs/library-list-1440x900.png` and `library-detail-1440x900.png` are byte-for-byte identical (`2d3e669f3f2fb78dc4fa963a7a3d0ede384bb4792ff1ccabf3d5f007e963635f`, both 177,621 bytes). Our independent probe navigated directly to `/train/exercises/fx%3A90_90_Hamstring` at 1440×900 (`.shots/UI-glyphs-review/standalone-detail-1440x900.png`) and confirmed the standalone detail route does render a 56×56 badge.
- **Suggested fix:** On desktop (`!phone`), (a) click `rows.nth(1)` and assert the split-pane `<h2>` and badge `data-glyph` actually change, AND (b) navigate directly to the row's `href` (`/train/exercises/$id`) to assert the standalone detail page's 56 px badge, run `expectNoAxeViolations`, and shoot `library-detail-1440x900.png`.

### 4. [MAJOR] Geometry audit test has 3 real blind spots and weakens the spec's 2 px spacing rule
- **File:** `apps/web/src/features/training/components/movementGlyphs.test.ts:101-207`
- **What is wrong:** Running `movementGlyphs.test.ts` on a scratch copy with 8 injected faults confirmed it catches the 5 faults it explicitly tests (repeated points, segments `< 0.5`, out-of-bounds `< 2` / `> 22`, off-half-grid coordinates, and `< 2 u` gaps between separate non-head shapes), **but** it misses 3 fault classes and relaxes the spec:
  1. **Intra-path `M` subpaths are never checked against each other:** `glyphSpacingIssues` compares `MOVEMENT_GLYPH_SHAPES[id][i]` vs `[j]`, ignoring separate `M` subpaths packed into one `<path d="...">`. Our independent parser found `conditioning`'s leg and arm subpaths inside shape 0 have only a `1.60 u` visual gap (`< 2 u`), and `horizontalPush`'s bench subpath vs head has `1.72 u`.
  2. **Touching shapes skip all non-joining segment checks:** `if (d < 1e-9) return;` in `glyphSpacingIssues:199` suppresses the gap check for an entire pair of shapes if they touch anywhere — letting a parallel non-joining segment overlap or sit `< 2 u` away pass silently (proven in scratch test on `raise` with a `-0.5 u` overlap, and active in real `curl` where the dumbbell at `x=13` sits only `1.0 u` visually from the torso at `x=10`).
  3. **Zero/negative circle radii (`r <= 0`) pass:** proven in scratch test with `[10, 5, 0]`.
  4. **Head-dot exception (`isHeadDot`, line 192 & 201):** relaxes the spec's "at least 2 px between separate elements" to `1 u` for any circle with `r <= 1`, which also hid `horizontalPush`'s head-to-bench (`1.27 u`) and head-to-plate (`1.71 u`) and `verticalPush`'s head-to-dumbbell (`1.47 u`) cramping.
  5. **No `<rect rx="2">` audit yet:** harmless today because no rects are used, but needed once the Lucide-outline redraw introduces rounded-rectangle equipment.
- **Evidence:** Independent parser output (`/tmp/audit-glyphs.mjs`) and scratch-copy Vitest run against 8 injected faults (5 caught, 3 missed).
- **Suggested fix:** Split spacing checks to subpath/primitive granularity (checking non-incident segments across subpaths), enforce `r >= 1.5` (or `>= 2` for open rings), enforce the full `2 u` gap everywhere (including open-ring heads — or document a strict neck-only gap rule that still requires `>= 2 u` to equipment/benches), and add `<rect rx="2">` validation if rects are added in the redraw.

### 5. [MINOR] On non-selected exercise library rows, `bg-surface-raised` disc blends into the `bg-surface-raised` list container
- **File:** `apps/web/src/features/training/components/MovementGlyph.tsx:80`, `apps/web/src/features/training/exercises/ExercisesPage.tsx:215`
- **What is wrong:** The library `<ul>` uses `bg-surface-raised`, and `ExerciseGlyphBadge` also uses `bg-surface-raised` with `border-line-subtle`. On non-selected rows, disc background equals row background (`rgb(31, 35, 40)` on `rgb(31, 35, 40)` in Today's Dark; `#ffffff` on `#ffffff` in UI-theme Light), leaving only a `1.19:1` (Today's Dark) / `1.30:1` (UI-theme Light) 1 px border to distinguish the disc. (On `ExerciseDetailView` and selected rows it sits on `bg-surface` / `bg-surface-selected`, where the disc separates cleanly.)
- **Evidence:** Computed styles from built-app probe (`rowBadge bg = rgb(31, 35, 40)`, `ulBg = rgb(31, 35, 40)`, `border-to-listBg = 1.19:1`) and `.shots/UI-glyphs/library-list-1440x900.png` / `.shots/UI-glyphs-review/sheet-2x.png`.
- **Suggested fix:** Confirm with Kavin / `UI-refresh` whether badges inside `bg-surface-raised` cards should use `bg-surface-sunken` or `bg-surface` (as a recessed/canvas disc inside raised cards) or stay `bg-surface-raised` with a slightly stronger border (`border-line` instead of `border-line-subtle`), since the current spec literally named `bg-surface-raised` + `border-line-subtle`.

### 6. [MINOR] Internal equipment & contact-line inconsistencies in `movementGlyphs.ts`
- **File:** `apps/web/src/features/training/components/movementGlyphs.ts:22-25, 75, 81-86, 127, 129`
- **What is wrong:** The header comment states a front-view barbell uses a 5-unit plate stroke (`hinge`: `M4.5 17v5M19.5 17v5`), but `generic` uses 10-unit strokes (`M6 7v10M18 7v10`). Similarly, `horizontalPush` and `legIsolation` draw the figure floating 2 visual units above the bench pad rather than resting on it.
- **Evidence:** Segment length audit of `MOVEMENT_GLYPH_SHAPES`.
- **Suggested fix:** Fix during the Lucide-outline redraw: define one shared outline plate/barbell, dumbbell, kettlebell, bench, and cable grammar and keep bodies in contact with benches.

### 7. [NIT] Author hand-off note omits the `_feature-common.md` story → test table
- **File:** `docs/notes/UI-glyphs.md`
- **What is wrong:** `_feature-common.md` asks for a `story → test` table (e.g. `TR-1`, `TR-2`, `PL-9` → exact test files and test names). `docs/notes/UI-glyphs.md` lists commands and results instead.
- **Suggested fix:** Add a short `Story → test` table when updating `docs/notes/UI-glyphs.md` after the redraw.

### 8. [NIT] React `key` on SVG primitives uses raw `shape` string without index
- **File:** `apps/web/src/features/training/components/MovementGlyph.tsx:45-51`
- **What is wrong:** `key={shape}` and `key={shape.join(',')}` work today because every shape in a glyph is unique, but a duplicate shape (or a future rect primitive) would trigger duplicate-key warnings.
- **Suggested fix:** Key by `${index}-${typeof shape === 'string' ? shape : shape.join(',')}` (or include `tag` once rects are supported).

---

## Deliverables check

| # | Deliverable | Status | Evidence |
|---|---|---|---|
| 1 | Glyph set (`movementGlyphs.ts`, ≤17 ids, ≤600 B, Lucide 24×24 / stroke 2, Kavin quality bar) | **Partly done (REDRAW)** | 16 ids, 47–153 B body (176–282 B total SVG), zero third-party copies, Lucide 24×24 stroke 2 — but fails Kavin's quality bar (Issue 1). |
| 2 | Mapping `movementGlyphFor` (exhaustive switch, spec table, catalog coverage) | **Done** | `movementGlyphs.ts:151-226`; exhaustive `switch` over `MovementPattern` and `Muscle` (no `default:`); 142/142 fixture catalog exercises map to non-`generic` (15/16 glyphs exercised; 8 calf exercises → `legIsolation`, documented in note). |
| 3 | Components (`MovementGlyph`, `ExerciseGlyphBadge`, tokens, contrast ≥3:1, forced-colors) | **Partly done** | `MovementGlyph.tsx:29-85`: `aria-hidden="true"`, `focusable="false"`, no `<title>`, `data-glyph`, `currentColor` only, 32/40/56 sizes, contrast 14.14–21.00:1, forced-colors visible — fails 200% text zoom sizing (Issue 2). |
| 4 | Wiring (`ExercisesPage.tsx` 40 px rows, `ExerciseDetailView.tsx` 56 px header, ≥44 px rows, 320 px & 200% zoom, selectors unchanged) | **Partly done** | 40 px badge in 60/60 rows (`minH=68 px` at 320 px, `0 px` overflow at 320 px/100% text, CLS `0.0184`), 56 px badge in split pane and `/train/exercises/$id`, all existing selectors pass — clips pills at 200% text zoom (Issue 2). |
| 5 | Contact sheets & screenshots (`.shots/UI-glyphs/`) | **Partly done** | `contact-sheet-1x.png`, `contact-sheet-2x.png`, `lucide-comparison.png`, phone shots present; `library-detail-1440x900.png` is a byte-for-byte duplicate of `library-list-1440x900.png` (Issue 3). |
| 6 | Licence record (`docs/DATA_LICENSES.md`) | **Done** | `docs/DATA_LICENSES.md:22`: accurate AGPL-3.0-only original artwork row with no third-party source. |

---

## Contrast verification (computed in built app + UI-theme tokens)

| Theme state | Source | `text-fg` on `surface-raised` | `text-fg-muted` on `surface-raised` | `border-subtle` on `canvas` / `raised` | Matches author note? |
|---|---|---:|---:|---:|---|
| Today's Dark | Built app computed (`rgb(242,242,245)` on `rgb(31,35,40)`) | **14.14:1** | 7.61:1 | 1.33:1 / 1.19:1 | Exact (`14.14:1`) |
| Today's Dark HC | Built app computed (`rgb(255,255,255)` on `rgb(20,23,26)`) | **17.99:1** | 13.65:1 | 4.10:1 / 3.79:1 | Exact (`17.99:1`) |
| UI-theme Light | `origin/Kav1n/ui-theme:apps/web/src/ui/tokens.css` (`#14181f` on `#ffffff`) | **17.79:1** | 7.79:1 | 1.19:1 / 1.30:1 | Exact (`17.79:1`) |
| UI-theme Light HC | `origin/Kav1n/ui-theme:apps/web/src/ui/tokens.css` (`#000000` on `#ffffff`) | **21.00:1** | 13.34:1 | 3.37:1 / 3.37:1 | Exact (`21:1`) |
| UI-theme Dark | `origin/Kav1n/ui-theme:apps/web/src/ui/tokens.css` (`#f1f4f8` on `#171b22`) | **15.65:1** | 7.85:1 | 1.38:1 / 1.26:1 | Exact (`15.65:1`) |
| UI-theme Dark HC | `origin/Kav1n/ui-theme:apps/web/src/ui/tokens.css` (`#ffffff` on `#11151c`) | **18.29:1** | 13.61:1 | 4.07:1 / 3.74:1 | Exact (`18.29:1`) |

All 6 theme states exceed 3:1 by a wide margin (minimum 14.14:1).

---

## Bundle, CSP, scope & integration

- **Bundle (`npm run build && npm run check:bundle`):**
  - Initial route: **186.97 KB** gzip (13.03 KB headroom; **+0.00 KB** over integration `0983ef4`, which includes B8 at 186.97 KB). Zero glyph symbols appear in any initial-route chunk.
  - Lazy glyph chunk: `ExerciseDetailView-Bci1RI8Y.js` is **5,710 B** gzip (`+1,343 B` / **+1.31 KB** over the 4,367 B base, well within the 3 KB target). `ExercisesPage-DyDuJF8W.js` is 2,579 B gzip; `index-BGb_uR4K.css` is 12,519 B gzip.
- **CSP & DOM construction:**
  - `apps/web/public/_headers` (`style-src 'self'`) and `e2e/support/test.ts` are **unchanged**.
  - Diff search for `<style`, `style=`, `dangerouslySetInnerHTML`, `innerHTML`, `insertAdjacentHTML` found zero occurrences in production code (only `MovementGlyph.test.tsx:18,27` uses `innerHTML` in a unit test to verify markup parity). Production glyphs reach the DOM purely via React JSX (`<svg><path /><circle /></svg>` in `MovementGlyph.tsx:31-52`).
  - Independent Playwright probes on both `desktop-chromium` and `iphone-webkit` (opening `/train/exercises`, scrolling, toggling `prefers-contrast: more`, opening detail) recorded **0** `securitypolicyviolation` events, **0** `console.error`, and **0** `pageerror`.
  - Author's WebKit CSP diagnosis is verified: Playwright's WebKit screenshot path injects an inline `<style>` rejected by `style-src 'self'`; guarding screenshots to Chromium with `caret: 'initial'` and `animations: 'allow'` fixes it cleanly without weakening CSP.
- **Scope:** All 10 files in `git diff 0983ef4...HEAD` are strictly inside Allowed paths (no edits to `packages/core`, `ui/`, `app/`, `db/`, `index.html`, `logger/`, `routines/`, `history/`, `programs/`, `actions.ts`, configs, or `package*.json`).
- **Integration (`git merge-tree --write-tree`):**
  - `Kav1n/feat-fitness-nutrition-app` (`3815f80`, 2 commits past `0983ef4`) vs `HEAD`: **CLEAN**.
  - `origin/Kav1n/ui-theme` (`c8c6831`, 2 commits past `0983ef4`) vs `HEAD`: conflicts **only** in `apps/web/src/lib/storage.ts`, `storage.test.ts`, and `main.tsx` (B8 vs pre-B8 `ui-theme`, already tracked for `ui-theme` phase B); **zero conflicts with UI-glyphs' files**. Note: `ui-theme` phase B will append a Figtree row at the end of `docs/DATA_LICENSES.md`'s table, adjacent to UI-glyphs' row (trivial additive merge).
  - `origin/Kav1n/p2a-polish` (`c9b9b3c`, 3 commits past `0983ef4`) vs `HEAD`: **CLEAN**.
  - `Kav1n/p2b-polish` (`0983ef4`) and `Kav1n/ch1-charts` (`d0e3fa3`) vs `HEAD`: **CLEAN**.

---

## Checked and fine

- **Mapping exhaustiveness & catalog:** Every `MovementPattern`, every `Muscle` with `movementPattern: null`, `distanceTime` override, and all 142 fixture catalog exercises verified independently (`0` generic fallbacks; 8 calf exercises mapped to `legIsolation`, documented).
- **Accessibility & forced-colors:** `MovementGlyph` and `ExerciseGlyphBadge` are strictly decorative (`aria-hidden="true"`, `focusable="false"`, no `<title>`, empty `textContent`); axe passes cleanly on library and detail routes on Chromium and WebKit; under Chromium `forcedColors: 'active'` (`.shots/UI-glyphs-review/forced-colors.png`), both the glyph stroke (`LinkText`/`CanvasText`) and 1 px disc border remain crisp and visible.
- **320 px reflow (100% text) & CLS:** Zero horizontal overflow at 320 px width (`overflowX: 0`, `minH: 68 px`, badges stay `40×40 px`), CLS `0.0184` during library load.
- **No architecture / F1 pitfall regressions:** No `dexie` imports, no Zod/schema barrel leaks into eager chunks, no URL search-param changes, no WB-1/Numbers-light strings introduced, no existing test selectors renamed or moved.
- **Unverified:** Real-iPhone Safari/standalone PWA rendering and Dynamic Type scaling remain **unverified** (Linux build server only).
