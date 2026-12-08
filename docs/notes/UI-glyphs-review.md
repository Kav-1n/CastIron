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

---

## Re-review 1 (`74834ac`)

**VERDICT: FIX NEEDED** — **0 blockers, 2 majors, 4 minors, 0 nits**

Reviewed commit `74834ac` (merged with `ce6a4fe` at `0b20c0e` on `Kav1n/ui-glyphs-review`). All code, test, geometry-audit, layout, 200% text zoom, CSP, contrast, and bundle findings from the first review are cleanly fixed, and the redraw is a huge visual leap into Lucide's outline language (10 of 16 glyphs now PASS cleanly with 70–74% disc fill and open rings). However, **2 glyphs (`verticalPull` and `extension`) still FAIL label-free recognition** (majors), and **4 glyphs (`hinge`, `horizontalPush`, `horizontalPull`, `mobility`) remain WEAK** at 32–40 px (minors).

### 1. First-review items 1–8 status (with break-test evidence)

| # | Original item | Status | Evidence |
|---|---|---|---|
| 1 | Major: all 16 glyphs failed quality bar | **Partly fixed** | 10/16 now PASS in crisp Lucide outline style (`r >= 2` open rings, `rx="2"` plates, 19–20 u centered, 70–74% disc fill); 2 FAIL (`verticalPull`, `extension`) and 4 WEAK (`hinge`, `horizontalPush`, `horizontalPull`, `mobility`). See per-glyph table below. |
| 2 | Major: 200% text zoom inflated `rem` discs to 80 px and clipped row pills | **Fixed** | `MovementGlyph.tsx:72-76` now uses `h-[32/40/56px] w-[32/40/56px]`; `ExercisesPage.tsx:246-261` uses `flex-wrap`, `min-w-0`, `wrap-anywhere`. **Break-test:** temporarily restoring `h-10 w-10` and `shrink-0` non-wrapping caused `e2e/training-glyphs.spec.ts` to fail both 390 px and 320 px 200%-text tests (`scrolls 4..138 px`, `spills out of the row`); reverted cleanly. |
| 3 | Major: desktop E2E clicked already-selected row 0; duplicate `library-detail-1440x900.png` | **Fixed** | `e2e/training-glyphs.spec.ts:79-114` picks the first row with a different `data-glyph`, asserts the split-pane `h2` and badge change, then navigates directly to `/train/exercises/$id` at 1440×900. All 19 author PNGs in `.shots/UI-glyphs/` have 19 unique MD5 hashes. **Break-test:** commenting out `updateSearch({ selected: ex.id })` in `ExercisesPage.tsx:238` failed line 94 (`heading '90/90 Hamstring' not found`); reverted cleanly. |
| 4 | Major: geometry audit blind spots & 1 u head exception | **Fixed** | Extracted to `movementGlyphAudit.ts` (test-only; absent from production bundle) with segment-level spacing (`MIN_CENTRE_GAP = 3.7`, no neck exception), `r >= 2`, `4×4` rects with `rx="2"`, `>= 30°` joints, `>= 19` extent, and `(12, 12) ± 0.5` centering. **Break-test:** mutating 6 glyphs (`rx="0"`, `r=0`, `extent 12`, `11.31°` joint, intra-path subpath `gap 3`, curl touching-ring `gap 1.5`) triggered 9 Vitest failures catching every fault class; reverted cleanly. **Independent parser second opinion** (`/tmp/audit-glyphs-r1.mjs`, upgraded copy of our scratch parser): **0 errors** across all 16 glyphs (`67–203 B` body, `196–332 B` total, `maxDim 19.0–20.0 u`, `minGap 3.70–4.36 u`, `ctr` within `0.5 u` of `(12, 12)`). |
| 5 | Minor: `bg-surface-raised` disc blended into list rows | **Fixed** | `MovementGlyph.tsx:90` now uses `bg-surface-sunken` + `border-line`. Verified exact contrast ratios across all 6 theme states: `text-fg` on `surface-sunken` **15.16–21.00:1** (`16.68:1` Today Dark, `21.00:1` Today Dark HC, `15.16:1` Light, `18.87:1` Light HC, `16.45:1` Dark, `19.33:1` Dark HC); `border-default` vs `raised` `1.40–5.94:1`. |
| 6 | Minor: equipment inconsistency & floating bodies | **Fixed** | Unified outline grammar (`movementGlyphs.ts:29-34`); `horizontalPush` and `legIsolation` rest directly on their bench/seat posts; `generic` uses `rx="2"` rounded-rect plates. |
| 7 | Nit: missing story → test table | **Fixed** | Added in `docs/notes/UI-glyphs.md:108-112`. |
| 8 | Nit: React keys without index | **Fixed** | `${String(index)}-...` keys in `MovementGlyph.tsx:53-54`. |

### 2. Per-glyph verdict (`74834ac` at 1x, 2x, and next to Lucide)

Reviewer independent renders (all from `74834ac`, zero external requests, `bg-surface-sunken` + `border-line`, `32/26`, `40/33`, `56/47` px):
- `.shots/UI-glyphs-review/r1-sheet-1x.png` & `.shots/UI-glyphs-review/r1-sheet-2x.png` (all 6 theme states)
- `.shots/UI-glyphs-review/r1-lucide-strip.png` (6 Lucide icons at 2 px absolute stroke vs 6 Castiron glyphs)
- `.shots/UI-glyphs-review/r1-zoom-grid.png` (4× zoomed 24×24 grid beside 32/40/56 px discs)

| Glyph ID | Verdict | Fill @ 40 px (W×H) | Assessment & concrete redraw fix (for WEAK / FAIL) |
|---|---|---|---|
| `squat` | **PASS** | 74% × 72% | Front-view back squat with rounded-rect barbell plates, open-ring head above, knees out; reads cleanly at 32–56 px and matches Lucide's density. |
| `hinge` | **WEAK** | 67% × 72% | Sound profile RDL mechanics, but the `r=3` plate ring is larger than the `r=2` head and sits tightly under the chest/knee while the head floats high at `(19, 4)`, reading slightly like a wheelbarrow/unicycle at 32 px. **Fix:** bring the head down along the torso's spinal line (`~(18.5, 6.5)`) and shift the plate slightly lower/forward at shin level (or use `r=2.5` with a short bar sleeve). |
| `lunge` | **PASS** | 57% × 72% | Crisp split-squat profile with upright torso, 90° front knee, trailing rear knee, and hand-on-hip cue; unmistakable at 32–56 px. |
| `horizontalPush` | **WEAK** | 72% × 72% | Mixing a side-profile body with a front-view two-plate barbell clusters three ovals/rings on the right (`rect` plate directly above the `r=2` head), reading cluttered/pipe-like at 32 px. **Fix:** keep one consistent perspective — either draw one end-on `r=3` plate ring directly over the vertical lockout arm on the side-profile bench lifter, or draw the whole bench press symmetrically head-on (two arms pressing a horizontal barbell above centered head and bench pad). |
| `verticalPush` | **PASS** | 74% × 74% | Symmetrical front-view overhead lockout in a high `Y` with open-ring dumbbells above the head; immediately distinct from `raise` at 32 px. |
| `horizontalPull` | **WEAK** | 72% × 58% | Reaching forward to a tiny handle tick keeps the low seated silhouette looking like a person at a laptop or a stapler at 32–40 px. **Fix:** draw the **finish (pulled-back)** row pose — elbow pulled behind the upright torso, forearm extending forward to a clear handle + vertical cable-stack stroke at the right edge (`x=21.5`). |
| `verticalPull` | **FAIL** | 70% × 72% | **Major:** Closed symmetrical pentagon (`(6,4)->(3,11)->(8,16)->(16,16)->(21,11)->(18,4)`) with the head ring trapped dead center reads as a **shield, ceiling lamp, or trophy** at 32, 40, and 56 px (confirmed by author's own open issue). **Fix:** break the closed shield — keep the wide bar at `y=4`, draw angled arms gripping the bar down to shoulders around `y=11..12`, place the open-ring head *above* the shoulders between the forearms (`y=7..8`), and draw a torso + two parted/bent legs below (a classic pull-up/pulldown silhouette matching the two-legged front-view canon of `squat`/`verticalPush`/`carry`/`raise`). |
| `carry` | **PASS** | 67% × 72% | Clean front-view farmer's carry with distinct open-ring kettlebells + top handles and striding legs; reads well at 32–56 px. |
| `core` | **PASS** | 72% × 50% | Crisp centered forearm plank, instantly readable at 32–56 px. *(Optional polish: mirror horizontally so it faces right like the other profile figures.)* |
| `conditioning` | **PASS** | 62% × 70% | Energetic open-ring runner, balanced and crisp beside Lucide's `person-running`. |
| `mobility` | **WEAK** | 70% × 58% | Smooth quarter-circle ramp (`A8 8`) with a floating circle at `(19.5, 6)` reads like a **ski jump / ramp with a sun / italic `i`** even at 56 px. **Fix:** articulate the hip and shoulder joints explicitly (flat legs, lifted chest to a clear shoulder joint, straight arm angled slightly forward to the floor, head closer along the gaze line) or switch to a clearer standing side-bend / seated stretch silhouette with unmistakable human limbs. |
| `curl` | **PASS** | 48% × 74% | Standing profile with clear separated elbow bend and open-ring dumbbell (`minGap 4.00 u`); huge improvement and readable at 32–56 px. |
| `extension` | **FAIL** | 46% × 74% | **Major:** Equal-weight vertical body (`x=8`), nearly straight diagonal arm (`(8,10)->(12,15)->(16,17.5)`), and vertical cable (`x=16, y=17.5..2`) fuse into **`°N` (capital letter N with a circle on top-left)** at 32, 40, and 56 px. **Fix:** redraw as an **overhead dumbbell triceps extension** (elbow pointed straight up beside the open-ring head, forearm dropping behind/over to an open-ring dumbbell — unmistakable silhouette, zero letter ambiguity), or bend the pushdown elbow sharply (vertical upper arm, horizontal forearm, clearly separated/angled pulley line) so the strokes cannot form an `N`. |
| `raise` | **PASS** | 74% × 74% | Balanced front-view lateral raise with open-ring dumbbells at shoulder height; crisp at 32–56 px and cleanly distinct from `verticalPush`. |
| `legIsolation` | **PASS** | 70% × 72% | Seated profile resting directly on the seat post, bracing arm, extended leg lifting an open-ring ankle pad; reads cleanly at 32–56 px. |
| `generic` | **PASS** | 70% × 46% | Clean Lucide-native dumbbell with `4×12` `rx="2"` rounded-rect plates; sits seamlessly beside Lucide's `Dumbbell`. |

**Family & Lucide parity (`.shots/UI-glyphs-review/r1-lucide-strip.png`):** Excellent. The 2 px absolute stroke, open rings, rounded-rect plates, sunken disc fill, and 70–74% disc occupancy now match Lucide's weight, airiness, and visual presence across Light, Light HC, Dark, and Dark HC at both 1x and 2x. Fixing the 2 FAIL glyphs (`verticalPull`, `extension`) — and ideally sharpening the 4 WEAK ones (`hinge`, `horizontalPush`, `horizontalPull`, `mobility`) — will bring the entire 16-glyph family to shippable quality.

### 3. Unchanged rules & targeted check results

| Check | Result |
|---|---|
| `npx prettier --check` on all 9 redraw files (`cb31848..74834ac`) | PASS |
| `LINT_BASE=ce6a4fe npm run lint:changed` | PASS (9 files) |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e) |
| `npx vitest run` (`movementGlyphs.test.ts`, `MovementGlyph.test.tsx`, `MovementGlyph.integration.test.tsx`, `training-logger.test.tsx`, `--maxWorkers=2`) | PASS (4 files, 96 tests: 62 + 24 + 3 + 7) |
| `npm run build && npm run check:bundle` | PASS — initial route **186.85 KB** gzip (`13.15 KB` headroom); clean `ce6a4fe` scratch build also measured **186.85 KB** (`13.15 KB` headroom) → **+0.00 KB** growth |
| Lazy glyph chunk check | `ExerciseDetailView-BBUs5C6T.js` is the sole chunk containing glyph data (**5,897 B** gzip, `+1.49 KB` over 4,367 B base, well under 3 KB target); `movementGlyphAudit.ts` is absent from `dist/assets/` |
| Stroke 2 px at every size | Verified in code (`glyphStrokeWidth`: `1.846` @ 26 px, `1.455` @ 33 px, `1.021` @ 47 px → `2.00 px`), unit tests, and independent parser |
| CSP & inline styles | `apps/web/public/_headers`, `apps/web/src/ui/`, and `e2e/support/test.ts` untouched; 0 inline styles / `dangerouslySetInnerHTML` in production code; 0 CSP violations on Chromium and WebKit |
| `e2e/training-glyphs.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (4 passed, 39.0s) |
| `e2e/training-glyphs.spec.ts` (`iphone-webkit`, `nice -n 10 --workers=1`) | PASS (3 passed, 1 skipped, 1.5m) |

### 4. Three outside 200%-text problems verified on clean `ce6a4fe`

Verified by checking out `ce6a4fe` cleanly in a detached scratch worktree (`/tmp/ce6a4fe-check`, removed after probing) with zero UI-glyphs changes (`git diff ce6a4fe...HEAD -- apps/web/src/app/ apps/web/src/features/training/components/MuscleMap.tsx apps/web/src/features/training/exercises/ExerciseDetailPage.tsx` is 0 lines):

1. **`MuscleMap.tsx` horizontal overflow at 200% text:** Confirmed pre-existing on `ce6a4fe` — `document.documentElement.scrollWidth - window.innerWidth` measured **21 px** at 390 px width and **56 px** at 320 px width (exact match to author's figures). Route to Training / `P2-polish` or `UI-refresh`.
2. **`ExerciseDetailPage.tsx` app bar back-link overlap at 200% text:** Confirmed pre-existing on `ce6a4fe` — the `"Exercises"` back link text right edge (`205 px`) overlaps `<h1>` left edge (`159 px` at 390 px → **46 px overlap**; `139 px` at 320 px → **66 px overlap**). Route to Training / `P2-polish` or `UI-refresh`.
3. **`Shell.tsx` bottom navigation (`aria-label="Bottom navigation"`) label collisions at 200% text:** Confirmed pre-existing on `ce6a4fe` (`apps/web/src/app/Shell.tsx:450-452` uses a `grid-cols-5` bar completely untouched by UI-glyphs, so 5 doubled-text labels collide in 78 px / 64 px cells). Route to Shell / `UI-refresh`.

---

## Re-review 2 (`9333ab2`)

VERDICT: PASS

Independent re-review of redraw round 2 (`9333ab2` / code `3460ada`, merged with integration `6874130` on `Kav1n/ui-glyphs-review`). Both round-1 `FAIL` glyphs (`verticalPull`, `extension`) are resolved, all four `WEAK` glyphs (`hinge`, `horizontalPush`, `horizontalPull`, `mobility`) are meaningfully sharpened, `core` is mirrored to face right, and zero new audit exceptions were added. Overall: **15 PASS, 1 WEAK (`extension` — minor, non-blocking), 0 FAIL**; **0 blockers, 0 majors, 1 minor, 0 nits**.

### 1. Per-glyph verdict (all 16 glyphs at 32/40/56 px, 1x & 2x, light & dark)

Reviewer independent renders from merged `9333ab2` (zero external requests, `bg-surface-sunken` + `border-line`, `32/26`, `40/33`, `56/47` px):
- `.shots/UI-glyphs-review/r2-sheet-1x.png` & `.shots/UI-glyphs-review/r2-sheet-2x.png`
- `.shots/UI-glyphs-review/r2-lucide-strip.png` (6 Lucide icons at 2 px absolute stroke vs the 6 redrawn/sharpened glyphs)
- `.shots/UI-glyphs-review/r2-zoom-grid.png` (4× zoomed 24×24 grid beside 32/40/56 px discs)

| Glyph ID | Verdict | Status | Fill @ 40 px | Reason / concrete fix (if WEAK) |
|---|---|---|---|---|
| `squat` | **PASS** | Unchanged | 74% × 72% | Unchanged, PASS in re-review 1; reads cleanly beside the round-2 set. |
| `hinge` | **PASS** | Redrawn (r2) | 70% × 63% | Head moved onto the spine line `(20, 5.5)` and plate ring shifted down to mid-shin `(14.5, 17.5)`; eliminates the wheelbarrow read and reads cleanly as an RDL/hinge at 32–56 px. |
| `lunge` | **PASS** | Unchanged | 57% × 72% | Unchanged, PASS in re-review 1. |
| `horizontalPush` | **PASS** | Redrawn (r2) | 72% × 72% | Single side-profile perspective with one end-on `r=3` plate ring directly over the vertical lockout arm; clears the round-1 clutter and reads immediately as bench press at 32–56 px. |
| `verticalPush` | **PASS** | Unchanged | 74% × 74% | Unchanged, PASS in re-review 1. |
| `horizontalPull` | **PASS** | Redrawn (r2) | 70% × 63% | Seated row finish pose with elbow pulled behind upright torso, forearm to handle tick, and level cable into an upright weight-stack stroke at `x=21.5`; reads unmistakably at 32–56 px. |
| `verticalPull` | **PASS** | Redrawn (r2) | 70% × 63% | Chin-over-the-bar pull-up from the front with wide hands, elbows pulled down/out, torso, and two parted legs hanging below; completely breaks the round-1 shield/lamp silhouette and reads as a pull-up even at 32 px (the parted legs underneath prevent a "behind a table" read). |
| `carry` | **PASS** | Unchanged | 67% × 72% | Unchanged, PASS in re-review 1. |
| `core` | **PASS** | Mirrored (r2) | 72% × 50% | Mirrored to face right so all profile glyphs share one facing; crisp plank at 32–56 px. |
| `conditioning` | **PASS** | Unchanged | 62% × 70% | Unchanged, PASS in re-review 1. |
| `mobility` | **PASS** | Redrawn (r2) | 70% × 58% | Articulated cobra with explicit hip `(10, 19.5)` and shoulder `(16, 11)` joints, straight forward-angled arm, and head on the chest line; eliminates the ski-jump read at 32–56 px. |
| `curl` | **PASS** | Unchanged | 48% × 74% | Unchanged, PASS in re-review 1. |
| `extension` | **WEAK** | Redrawn (r2) | 55% × 72% | **Minor (non-blocking):** Overhead dumbbell triceps extension completely eliminates the round-1 `°N` failure and reads clearly at 40 and 56 px (matching `curl`'s standing profile), though at 32 px the 3.7 u gap rule pushes the head forward at `(17.5, 4.5)` on a slightly long neck. **Optional polish (if Kavin wants it tightened):** shift the shoulder/arm 1 u left (e.g. body at `x=13`, elbow at `(9.5, 2.5)`, dumbbell at `(6, 10)`) so the head can sit slightly closer at `(16.5, 5)` while preserving the 3.7 u clearance. |
| `raise` | **PASS** | Unchanged | 74% × 74% | Unchanged, PASS in re-review 1. |
| `legIsolation` | **PASS** | Unchanged | 70% × 72% | Unchanged, PASS in re-review 1. |
| `generic` | **PASS** | Unchanged | 70% × 46% | Unchanged, PASS in re-review 1. |

### 2. Geometry, style & merge `9551cb8`

- **Independent parser (`/tmp/audit-glyphs-r1.mjs`) on `9333ab2`:** **0 errors** across all 16 glyphs (`69–202 B` body, `198–331 B` total SVG ≤ 600 B, max extent `19.0–20.0 u` = **70–74%** of each disc, centered within `0.5 u` of `(12, 12)`, minimum non-touching center-line gap `3.70–4.10 u`, open rings `r >= 2`, `rx="2"` rects, exact 2.00 px stroke at 32/40/56 px discs).
- **No new audit exception:** `git diff --stat 9551cb8 9333ab2` touches only `movementGlyphs.ts` and `docs/notes/UI-glyphs.md` (`movementGlyphAudit.ts` and `movementGlyphs.test.ts` are untouched).
- **Merge `9551cb8` (`git show --remerge-diff 9551cb8`):** Clean. Only `docs/DATA_LICENSES.md` had a merge conflict, resolved cleanly with the `Figtree Variable` row first (`line 22`) and the `Movement glyphs` row immediately after (`line 23`), plus section 6 (`Figtree Variable Typeface`) intact — nothing lost.

### 3. Targeted checks on merged tree (`9333ab2` + `6874130`)

| Check | Result |
|---|---|
| `npx prettier --check` on changed files | PASS |
| `LINT_BASE=6874130 npm run lint:changed` | PASS (9 files) |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e) |
| `npx vitest run` (`movementGlyphs.test.ts`, `MovementGlyph.test.tsx`, `MovementGlyph.integration.test.tsx`, `--maxWorkers=2`) | PASS (3 files, 89/89 tests: 62 + 24 + 3) |
| `npm run build && npm run check:bundle` | PASS — initial route **188.15 KB** gzip (`11.85 KB` headroom, **+0.00 KB** against the `188.15 KB` integration base at `6874130`) |
| Lazy glyph chunk | Sole chunk with glyphs: `ExerciseDetailView-CECkvKpa.js` (**5,901 B** gzip, `+1.50 KB` over `4,367 B` base, well under 3 KB target; `movementGlyphAudit.ts` absent) |
| `e2e/training-glyphs.spec.ts` (`desktop-chromium`, `--workers=1`) | PASS (4 passed, 28.4s) |
| `e2e/training-glyphs.spec.ts` (`iphone-webkit`, `nice -n 10 --workers=1`) | PASS (3 passed, 1 skipped, 57.4s; 0 CSP violations) |

### 4. Author's reshot sheet set (Kavin readiness)

Checked `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs/.shots/UI-glyphs/`:
- **Complete & unique:** All 19 PNGs (`contact-sheet-1x.png`, `contact-sheet-2x.png`, `lucide-comparison.png`, `library-{list,detail}-{390x844,1440x900}-{light,dark}.png`, `library-{list,detail}-text200-{390,320}x844-{light,dark}.png`) plus `CHANGED-round2.txt` are present with 19 unique MD5 hashes (zero duplicates).
- **Matches `9333ab2`:** Visually verified contact sheets (4 shipped Graphite Grid Lavender themes with yellow `★ round 2` tags on all 7 changed glyphs), Lucide comparison, and library list/detail/200% shots in light and dark (round-2 `mobility`, `horizontalPush`, `verticalPull` all appear in the rendered app screenshots).
- **Verdict on sheets:** **Ready to send to Kavin.**

---

## Re-review 3 (`e1090b3`)

VERDICT: FIX NEEDED

Independent re-review of redraw round 3 (`e1090b3`, filled solid silhouettes per Kavin's 15:09 UTC direction, merged cleanly into `Kav1n/ui-glyphs-review`). The filled-silhouette style direction itself is a clear visual upgrade (the 6 PASS glyphs look crisp, bold, and Castiron-native across Light, Dark, HC, and Forced Colors), and every glyph is clearly original capsule/geometric artwork with zero copying/tracing from Apple Fitness, Olympic pictograms, Hevy, MuscleWiki, or Noun Project staples. However, **6 glyphs FAIL** at real size (`mobility`, `carry`, `extension`, `curl`, `hinge`, `horizontalPush`), **4 glyphs are WEAK** (`verticalPull`, `horizontalPull`, `core`, `legIsolation`), `movementGlyphAudit.ts` has an exposed-gap exemption bug that silently passed a `1.25 u` gap in `horizontalPull`, and the `k = 0.95..1.41` length scale visibly stretches high-`k` limbs.

Counts: **0 blockers, 8 majors, 4 minors, 1 nit** (**6 PASS, 4 WEAK, 6 FAIL**).

Reviewer independent renders (`.shots/UI-glyphs-review/round3/`, gitignored):
- `r3-sheet-1x.png`, `r3-sheet-2x.png` — all 16 glyphs at 32/28, 40/35, 56/49 px across Light, Light HC, Dark, Dark HC
- `r3-zoom-grid.png` — 4× zoomed 24×24 grid with `k` labels beside 32/40/56 px discs + 40/35 px family proportion strip sorted by `k`
- `r3-app-light.png`, `r3-app-dark.png`, `r3-app-dark-hc.png`, `r3-app-forced-colors.png`, `r3-app-text200-390.png`, `r3-app-text200-320.png` — built app renders

### Per-glyph table (32/40/56 px discs, Light/Dark/HC/Forced Colors)

| Glyph ID | Verdict | Disc fill (32/40) | `k` | Original? | One-line verdict & concrete guidance (for WEAK / FAIL) |
|---|---|---:|---:|---|---|
| `squat` | **PASS** | 72.9% | 1.00 | Original | Crisp front-view back squat with hands on the barbell, plates, knees out, and clear head; reads immediately at 32–56 px. |
| `hinge` | **FAIL** | 72.0% | 1.20 | Original | Confirmed weak/unreadable at 32 px: steep torso + arm/kettlebell run parallel to the shins with only a thin slit, merging into a hunched blob; push hips back (`x≈3.5–4`), flatten torso (`~30°`) with head forward, and open a `≥3 u` white triangle between shins and hanging weight. |
| `lunge` | **PASS** | 72.1% | 1.37 | Original | Clean, readable bottom split-squat profile at 32–56 px (tightening `k` down toward `~1.18` will improve proportion match with standing glyphs). |
| `horizontalPush` | **FAIL** | 72.1% | 1.31 | Original | Confirmed unreadable at 32 px: torso swallows the bench pad and the large side-on barbell crowds right over the body/head into a tangled black knot; raise/slim the barbell (`≥3 u` air above chest), separate bench pad from back by a `1.5 u` gap, and simplify legs. |
| `verticalPush` | **PASS** | 74.7% | 0.99 | Original | Bold symmetrical Y-lockout overhead dumbbell press, instantly readable at 32–56 px and clearly distinct from `raise`. |
| `horizontalPull` | **WEAK** | 72.5% | 1.14 | Original | Exposed `1.25 u` cable-to-legs gap (slipped past audit) + barely protruding elbow merge into a flat boat/shoe at 32 px; open a `≥2.5 u` gap between level cable and legs and pull the bent elbow cleanly behind the torso. |
| `verticalPull` | **WEAK** | 74.7% | 0.96 | Original | Bar uprights point *upward* like bull horns/goalposts and fused legs read as a single pedestal post; flip uprights downward (or drop them for a clean bar) and part the two hanging legs (`≥1.5 u` gap between shins). |
| `carry` | **FAIL** | 73.0% | 0.96 | Original | Confirmed unreadable at 32–56 px: flared arms fuse directly into solid teardrop kettlebells with no handle gap, reading as penguin flippers/mittens; drop arms straighter (`~15°`) and draw clear dumbbells or open-handle kettlebells separated from the hands. |
| `core` | **WEAK** | 74.3% | 0.98 | Original | Only `8.0 u` tall with forearm tucked flush under the chest, reading as a flat torpedo/swimmer at 32–40 px; incline the plank body (`~18–22°`) over a vertical upper arm to open a clear white triangle under the torso. |
| `conditioning` | **PASS** | 72.1% | 1.25 | Original | Dynamic, clean running silhouette with strong limb separation; reads effortlessly at 32–56 px. |
| `mobility` | **FAIL** | 72.0% | 1.41 | Original | Anatomical error + worst `k` stretch (`1.41`): horizontal legs float `5 u` in mid-air (`y=13..15.5`) while the arm drops to `y=20.25`, reading as a pistol/microscope; put hips/legs on the floor (`y≈19–21`), arch torso up to `(16.5, 11.5)` with supporting arm to floor and open chest triangle. |
| `curl` | **FAIL** | 74.7% | 0.96 | Original | Confirmed unreadable at 32–40 px: solid upright H-dumbbell against the forearm/torso reads as a person holding a box/tablet; separate upper arm/elbow from torso (`≥2 u` pocket), angle forearm clearly upward (`~45–60°`), and use a cleaner, separated dumbbell shape. |
| `extension` | **FAIL** | 74.7% | 0.96 | Original | Confirmed unreadable at 32–56 px: elbow is buried inside torso and vertical cable + top `4×2.5` block read literally as a streetlamp/signpost; either pull elbow clear with a downward-angled forearm and no asymmetrical top block, or return to a clean overhead dumbbell triceps extension (4/10 catalog exercises). |
| `raise` | **PASS** | 74.3% | 0.95 | Original | Symmetrical front-view lateral raise with level arms and upright dumbbells; crisp at 32–56 px and distinct from `verticalPush`. |
| `legIsolation` | **WEAK** | 72.0% | 1.24 | Original | Vertical seat post sits directly under the torso and reads as standing legs while the kicking shin + square ankle pad read as a waiter carrying a tray; extend the bench pad back with a gap/distinct chair base and dangle the non-working leg down (or extend the kicking leg horizontally forward). |
| `generic` | **PASS** | 72.9% | — | Original | Balanced, bold solid barbell/dumbbell; fills 73% of the disc cleanly and belongs to the family. |

### Numbered issues

1. **[MAJOR] `mobility` legs float 5 units in mid-air above the floor** — `apps/web/src/features/training/components/movementGlyphs.ts:156`. The legs (`y=13..15.5`) sit 5 u higher than the hand on the floor (`y=20.25`), reading as a pistol/microscope/horizontal diver instead of cobra. Ground hips/legs along `y≈18.5..21`, arch the torso up to shoulder `(16.5, 11.5)`, drop the straight supporting arm to the floor, and keep `k <= 1.20`.
2. **[MAJOR] `carry` arms + teardrop kettlebells fuse into penguin flippers** — `apps/web/src/features/training/components/movementGlyphs.ts:138`. Flared `40°` arms merge into flat-based solid bells with zero handle separation. Drop arms closer to vertical (`~15°`) and switch to clean dumbbells (matching `verticalPush`/`raise`) or kettlebells with a visible negative-space handle opening.
3. **[MAJOR] `extension` reads as a person holding a streetlamp/signpost** — `apps/web/src/features/training/components/movementGlyphs.ts:168`. The upper arm is hidden inside the 4.5 u torso and the `4×2.5` pulley block on a tall pole dominates the silhouette. Either separate the elbow/downward-angled forearm and drop the asymmetrical top block (ending the cable cleanly at a small centered top bar), or draw a clean overhead dumbbell triceps extension.
4. **[MAJOR] `curl` solid H-dumbbell reads as a rectangular box/tablet against the chest** — `apps/web/src/features/training/components/movementGlyphs.ts:162`. The tight vertical dumbbell fills in at 32–40 px. Open a `≥2 u` gap between torso and flexed arm, angle the forearm clearly upward (`~45–60°`), and draw a cleaner dumbbell with clearer plate/handle separation.
5. **[MAJOR] `hinge` merges torso, shins, and kettlebell into a hunched blob at 32 px** — `apps/web/src/features/training/components/movementGlyphs.ts:102`. Open a crisp hip-hinge V-angle: push hips further back (`x≈3.5–4`), flatten the back (`~30°`) with head forward, keep shins vertical behind, and leave a `≥3 u` white triangle between shins and the hanging kettlebell/weight.
6. **[MAJOR] `horizontalPush` is an unreadable tangled knot at 32 px** — `apps/web/src/features/training/components/movementGlyphs.ts:114`. The torso (`y=13.25..17.75`) swallows the bench pad (`y=16.75..18.25`), and the large side-on barbell plates crowd directly over the body and head. Raise and slim the barbell (`≥3 u` air above the chest), separate the bench pad from the lifter's back with a `1.5 u` white gap, and simplify the legs.
7. **[MAJOR] `movementGlyphAudit.ts` hidden-gap exemption silently misses exposed `< 1.5 u` gaps** — `apps/web/src/features/training/components/movementGlyphAudit.ts:256-269, 323-325`. `gap(p, q)` returns only the first minimum-distance midpoint, and line 324 exempts the entire pair `(p, q)` if that single point lies inside a third part. In `horizontalPull`, `sp#3` (legs, `y=15.25..17.75`) and `sp#4` (cable, `y=12.50..14.00`) have an exposed **`1.25 u` gap** (`< MIN_GAP = 1.50 u`) across `x=9.5..18.0`, yet passed because the first minimum at `x=7.5` fell inside the torso (`sp#0`). Fix `gap()` to ignore vertex/edge pairs whose midpoint is inside another part and compute the minimum gap over all *exposed* points.
8. **[MAJOR] Per-glyph length scale `k` (`0.95..1.41`) visibly breaks same-figure proportions** — `apps/web/src/features/training/components/movementGlyphs.ts:18-20, 91-186`. See Family-consistency finding below.
9. **[MINOR] `verticalPull` upward-pointing uprights read as horns and fused legs read as a pedestal** — `apps/web/src/features/training/components/movementGlyphs.ts:132`. Flip uprights downward (or remove them) and separate the two hanging legs (`≥1.5 u` gap between shins).
10. **[MINOR] `horizontalPull` cable-to-legs pinch + tiny elbow read as a boat/shoe at 32 px** — `apps/web/src/features/training/components/movementGlyphs.ts:126`. Open `≥2.5 u` between cable and legs and pull the bent elbow further behind the torso.
11. **[MINOR] `core` is too flat (`8.0 u` tall) and reads as a torpedo/swimmer** — `apps/web/src/features/training/components/movementGlyphs.ts:144`. Angle the plank steeper (`~18–22°`) over a vertical upper arm to open a triangular white gap under the chest.
12. **[MINOR] `legIsolation` vertical seat post under the torso reads as standing legs holding a tray** — `apps/web/src/features/training/components/movementGlyphs.ts:180`. Shift/separate the bench pad & base back under the hip and dangle the non-working leg down (or kick straight forward) so the figure reads as seated.
13. **[NIT] `MAX_GLYPH_MARKUP_BYTES` raised from 600 to 800** — `apps/web/src/features/training/components/movementGlyphs.ts:69` (`squat` is `771 B` at 49 px / `700 B` body vs Deliverable 1's 600 B body cap). Documented in `docs/notes/UI-glyphs.md:68` and whole set is only `1,734 B` gzip; simplifying busy paths will naturally bring body bytes closer to 600 B.

### Family-consistency & movement-choice findings

- **Family consistency (`r3-zoom-grid.png` bottom proportion strip):** Keeping head radius (`r = 2.25`), torso width (`4.5`), and limb thickness (`2.5`) constant across all 15 figures gives the set a strong unified stroke/weight voice. However, stretching segment lengths via `k = 0.95..1.41` (`1.48×` ratio) while holding limb thickness constant makes high-`k` figures (`mobility k=1.41`, `lunge k=1.37`, `horizontalPush k=1.31`) visibly spindlier/longer-limbed than standing figures (`raise k=0.95`, `verticalPull/carry/curl/extension k=0.96`, `core k=0.98`, `squat k=1.00`) — noticeable even at 40 px when `mobility` sits beside `core` or `squat`. **Concrete fix:** keep fixed head/torso/limb widths AND clamp `k` to **`0.95..1.18`** (allowing compact floor poses down to `~18.0 u` extent / ~65% disc fill instead of +48% limb stretching).
- **Movement choices vs seed exercise catalog (`142` exercises):**
  - `squat` (14 exercises: 10 barbell/Smith/front/box/hack squats + DB/KB/BW/leg press): front back squat with hands on the bar is an ideal stand-in.
  - `lunge` (4 exercises: walking lunges + split/Bulgarian split squats): hanging-arm bottom lunge is a fair, clean stand-in.
  - `horizontalPush` (22 exercises: 14 bench presses + 3 push-ups + 3 dips + 2 cable presses): bench press is the right stand-in; only the tangled side-on barbell execution fails.
  - `hinge` (12 exercises: 6 barbell/Smith deadlifts & hip thrust, 2 DB RDL/SLDL, 2 KB deadlift/swing, good morning, pull-through, glute bridge): kettlebell RDL is a fair, recognizable stand-in once the silhouette shows a clear hip-hinge V-angle instead of merging into a blob.
  - `verticalPull` (6 exercises: 4 pull-ups/chin-ups + 2 lat pulldowns): pull-up is the right stand-in; just remove the upward-pointing uprights and separate the hanging legs.
  - `carry` (2 exercises: Farmer's Walk [dumbbell], Prowler Sled Push): farmer's carry is a fair stand-in; just replace the flipper-like kettlebells with readable dumbbells or open-handle bells.
  - `extension` (10 exercises: **only 1** cable pushdown — `Rope Triceps Pushdown` — vs **4** overhead extensions, **4** lying skullcrushers/extensions, and 1 machine): cable pushdown is culturally recognizable for triceps if drawn cleanly without a signpost block, **or** overhead dumbbell extension represents 4/10 of Castiron's actual catalog exercises. Either works once redrawn cleanly.

### Break-and-revert audit outputs

Temporarily mutated `core` in `apps/web/src/features/training/components/movementGlyphs.ts` (head radius `2.25 → 1.75` and appended counter-clockwise subpath `M4 4v2h2Z`), ran `npx vitest run apps/web/src/features/training/components/movementGlyphs.test.ts --maxWorkers=1`, reverted with `git checkout --`, and re-ran:

- **Failing run (broken `core`):** `Test Files 1 failed (1) | Tests 2 failed | 75 passed (77)`
  - `FAIL web src/features/training/components/movementGlyphs.test.ts > movement glyph set > core: one figure canon (one path and one head disc of the canon radius)` → `AssertionError: expected 1.75 to be 2.25`
  - `FAIL web src/features/training/components/movementGlyphs.test.ts > movement glyph geometry (filled silhouettes on the 24 grid) > core: clean closed outlines, fills the canvas, centred` → `Received: ["subpath 3 winds counter-clockwise (it would cut a hole)", "centre (11.81, 10) off (12, 12)"]`
- **Passing run (after revert, clean `git status`):** `Test Files 1 passed (1) | Tests 77 passed (77) (1.59s)`

### Commands and real results

| Command / check | Result |
|---|---|
| Scope since `bcbc61d` (`git diff --name-status bcbc61d e1090b3`) | Exact 7 expected files only (`MovementGlyph.tsx`, `MovementGlyph.test.tsx`, `movementGlyphs.ts`, `movementGlyphs.test.ts`, `movementGlyphAudit.ts`, `docs/DATA_LICENSES.md`, `docs/notes/UI-glyphs.md`). `apps/web/public/_headers`, `apps/web/src/ui/`, `e2e/support/test.ts` untouched. |
| `docs/DATA_LICENSES.md:24` | Accurate AGPL-3.0-only original filled-pictograms row, zero third-party source, Figtree & `react-native-body-highlighter` rows preserved above it. |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e; exit 0) |
| `LINT_BASE=bcbc61d npm run lint:changed` | PASS (`lint:changed: linting 5 changed file(s) (since bcbc61d).`, exit 0) |
| `npx vitest run apps/web/src/features/training/components/movementGlyphs.test.ts MovementGlyph.test.tsx MovementGlyph.integration.test.tsx --maxWorkers=2` | PASS (`Test Files 3 passed (3) \| Tests 104 passed (104)`) |
| `npm run build && npm run check:bundle` | PASS (`TOTAL raw 542.97 KB \| gzip 183.01 KB`, `16.99 KB headroom`, unchanged at `183.01 KB`). Sole glyph chunk: lazy `ExerciseDetailView-BEG7Jhdw.js` (`22,898 B` raw / **`7,033 B` gzip**; `movementGlyphAudit` absent). |
| `timeout 180 nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=desktop-chromium --workers=1` | PASS (`4 passed (24.2s)`) |
| `timeout 240 nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=iphone-webkit --workers=1` | PASS (`1 skipped, 3 passed (33.1s)`, 0 CSP violations) |
| `timeout 180 nice -n 10 npx playwright test e2e/progress-exercise.spec.ts --project=desktop-chromium --workers=1` | PASS (`5 passed (27.0s)`) |
| Built-app rendering probe (`/tmp/render-and-probe-r3.mjs`) | `fill` follows `currentColor` with `stroke="none"` in Light (`rgb(20, 24, 31)`), Dark (`rgb(241, 244, 248)`), Dark HC (`rgb(255, 255, 255)`), and Forced Colors (`rgb(0, 0, 159)` LinkText in list rows, `rgb(0, 0, 0)` CanvasText in detail header, 1 px borders visible); 200% text at 390 & 320 px: `docOverflow: 0`, `rowOverflows: 0`, `badgeW: 40`; `CSP violations: []`. |

**Closing verdict for Kavin:** **NO — the before/after sheet is not ready to show Kavin yet.** Before putting it in front of him, redraw the 6 FAIL silhouettes (`mobility` floating legs, `carry` flipper kettlebells, `extension` streetlamp, `curl` box, `hinge` blob, `horizontalPush` tangled bench/barbell), sharpen the 4 WEAK ones (`verticalPull` upward horns/fused legs, `horizontalPull` `1.25 u` cable pinch, `core` flat torpedo, `legIsolation` standing waiter), clamp `k` to `0.95..1.18`, fix `movementGlyphAudit.ts`'s exposed-gap exemption bug, and regenerate `before-after-{1x,2x}.png`.


---

## Re-review 4 (`f24f0e4`)

VERDICT: FIX NEEDED

Independent re-review of redraw round 4 (`f24f0e4` on `Kav1n/ui-glyphs`, comprising `083b551` audit fix, `8eec445` redraw, `f24f0e4` note; merged cleanly into `Kav1n/ui-glyphs-review`). Round 4 delivers major, undeniable progress: **6 more glyphs moved to clean PASS** (`hinge`, `horizontalPush`, `horizontalPull`, `core`, `mobility`, `legIsolation`), bringing the set to **12 PASS** with cohesive `k = 0.95..1.18` family proportions and a genuine fix to `movementGlyphAudit.ts`'s exposed-gap bug. However, **3 glyphs still FAIL** at real 32 px size (`carry`, `curl`, `extension`) and **1 glyph is WEAK** (`verticalPull`), so the set is 4 glyphs away from being ready to show Kavin.

Counts: **0 blockers, 3 majors, 2 minors, 1 nit** (**12 PASS, 1 WEAK, 3 FAIL**).

Reviewer independent renders (`.shots/UI-glyphs-review/round4/`, gitignored):
- `r4-sheet-1x.png`, `r4-sheet-2x.png` — all 16 glyphs at 32/28, 40/35, 56/49 px across Light, Light HC, Dark, Dark HC
- `r4-zoom-grid.png` — 4× zoomed 24×24 grid with `k` labels beside 32/40/56 px discs, `k`-sorted 40 px family proportion strip, and side-by-side comparison strips for points `4a`–`4e`
- `r4-app-light.png`, `r4-app-dark.png`, `r4-app-dark-hc.png`, `r4-app-forced-colors.png`, `r4-app-text200-390.png`, `r4-app-text200-320.png` — built-app renders

### Per-glyph table (32/40/56 px discs, Light/Dark/HC/Forced Colors)

| Glyph ID | Verdict | Disc fill (32/40) | `k` | Original? | One-line verdict & concrete guidance (for WEAK / FAIL) |
|---|---|---:|---:|---|---|
| `squat` | **PASS** | 72.9% | 1.00 | Original | Byte-identical to `e1090b3`; crisp front back squat with hands on the barbell, plates, and knees out at 32–56 px. |
| `hinge` | **PASS** | 72.0% | 1.12 | Original | Big upgrade: vertical shins, flat ~30° back, wide white triangle, and open-handle kettlebell read cleanly at 32–56 px. |
| `lunge` | **PASS** | 66.6% | 1.18 | Original | Same clean bottom lunge silhouette, now tightened from `k=1.37` to `1.18` so limb proportions match standing figures. |
| `horizontalPush` | **PASS** | 67.4% | 1.18 | Original | Big upgrade: `1.5 u` bench-pad clearance and raised slim plated barbell eliminate round 3's knot; reads cleanly as bench press at 32–56 px. |
| `verticalPush` | **PASS** | 74.7% | 0.99 | Original | Byte-identical to `e1090b3`; bold symmetrical Y-lockout overhead dumbbell press, instantly readable at 32–56 px. |
| `horizontalPull` | **PASS** | 72.1% | 1.15 | Original | Big upgrade: `2.50 u` cable-to-legs gap, elbow cleanly behind torso, and tall stack read immediately as seated cable row at 32–56 px. |
| `verticalPull` | **WEAK** | 74.5% | 0.96 | Original | Removing uprights left a shoulder-level bar with `4.5 u` naked tips and tiny `1.07 u` armpits that reads as a T-pose/arms-spread at 32–40 px (crowding `raise`); add short downward frame uprights (`y≈14–16`) or raise the bar near chin/top-of-head with wider grip and deeper elbow drop. |
| `carry` | **FAIL** | 73.0% | 0.96 | Original | At 32 px the `1.0 u` upright-dumbbell handle notch is swallowed by the `2.5 u` hand and the `32°` flared arms read directly as a person in a cape/wide A-line skirt; switch to a profile striding carry (open-handle kettlebell or level dumbbell) or front view with vertical forearms and open-handle weights. |
| `core` | **PASS** | 71.7% | 1.00 | Original | Big upgrade: ~19.5° inclined forearm plank with grounded toes and clear white triangle under the chest reads cleanly at 32–56 px. |
| `conditioning` | **PASS** | 69.9% | 1.18 | Original | Dynamic running silhouette scaled cleanly to `k=1.18`; reads effortlessly at 32–56 px. |
| `mobility` | **PASS** | 67.9% | 1.18 | Original | Big upgrade: grounded sphinx stretch fixes round 3's floating legs, arches clearly over the forearm, and reads distinctly from `core` at 32–56 px. |
| `curl` | **FAIL** | 74.2% | 0.99 | Original | Left arm fuses into left-shifted torso (reading like a profile pillar twin of `extension`) while high chest-level elbow + horizontal dumbbell reads as holding a camera/megaphone at 32–40 px; drop elbow(s) down to waist height (`y≈14`) in a two-arm front curl or clean low-elbow curl with unmistakable dumbbell separation. |
| `extension` | **FAIL** | 74.7% | 0.96 | Original | Skinny `9.5 u`-wide standing pillar gripping the bottom of a vertical shaft with a floating `3 u` T-cap reads as holding a pole/plunger at 32–56 px; anchor the cable to a right-hand weight-stack column + top pulley arm (matching `horizontalPull`'s grammar) or draw a lying skullcrusher / front diamond-elbow overhead extension. |
| `raise` | **PASS** | 74.3% | 0.95 | Original | Byte-identical to `e1090b3`; crisp symmetrical front-view lateral raise with level arms and upright dumbbells at 32–56 px. |
| `legIsolation` | **PASS** | 69.7% | 1.18 | Original | Big upgrade: seat pad, post, distinct base (`1.75 u` clear of hanging leg), and raised shin under ankle roller read clearly as seated leg extension at 32–56 px. |
| `generic` | **PASS** | 72.9% | — | Original | Byte-identical to `e1090b3`; bold solid dumbbell/barbell fallback that belongs to the family. |

### Numbered issues

1. **[MAJOR] `carry` reads as a person in a cape / wide A-line skirt at 32 px** — `apps/web/src/features/training/components/movementGlyphs.ts:139-142`. Each upright dumbbell is `3 × 5 u` with only a `0.75 × 1.0 u` (`0.87 × 1.17 px` at 32 px) handle notch, and the `2.5 u` arm capsule overlaps the entire inner notch, leaving a solid lump fused to a `32°` flared arm. Together with the legs, the silhouette forms a classic restroom-dress/cape trapezoid at 32 px. **Fix:** either draw a **profile striding farmer's carry** holding an open-handle kettlebell (same readable handle window as round-4 `hinge`) or level dumbbell hanging vertically from a straight arm, OR in front view bend elbows slightly out then drop **vertical forearms** holding open-handle farmer's weights / wider-spaced dumbbells so the outer contour drops straight down instead of flaring into a skirt.
2. **[MAJOR] `curl` reads as a person holding a camera / megaphone at 32–40 px** — `apps/web/src/features/training/components/movementGlyphs.ts:163-166`. The hanging left arm (`x=6..9.5`) merges completely into the torso (`x=7..11.5`), so the figure reads as a narrow profile pillar rather than a front view, while the working upper arm runs almost horizontally out at chest level (`(10.75, 8.5) → (12.75, 9.5)`) into a short stubby forearm and level dumbbell right beside the head, reading as a camcorder/megaphone/hairdryer. **Fix:** drop the elbow down to waist height (`y≈14`) so the classic bicep-curl V-bend (upper arm down, forearm sharply up) is unmistakable — e.g., a **two-arm front curl** (symmetric or alternating, elbows by the waist, forearms angled up with clear dumbbells) or a clean low-elbow curl whose dumbbell sits clearly forward/below the head.
3. **[MAJOR] `extension` reads as holding a vertical pole / plunger at 32–56 px** — `apps/web/src/features/training/components/movementGlyphs.ts:169-172`. A narrow `9.50 u`-wide left-shifted standing figure grasping the bottom of a vertical `1.5 u` shaft topped by a floating `3 × 1.5 u` bar has no machine context, so it reads as holding a rigid pole/plunger/torch upright — and shares `curl`'s narrow left-shifted standing pillar at 32 px. **Fix:** use the `11 u` of empty canvas on the right to add a **cable tower / weight stack column + top horizontal pulley bar** connecting over to the descending cable (matching `horizontalPull`'s equipment grammar, immediately turning "holding a pole" into a cable pushdown machine and separating `extension`'s silhouette cleanly from `curl`), OR draw a **lying skullcrusher** (4/10 catalog exercises) / **front-view overhead diamond-elbow extension**.
4. **[MINOR] `verticalPull` without uprights reads as a T-pose / arms-spread figure at 32–40 px** — `apps/web/src/features/training/components/movementGlyphs.ts:133-136`. Removing the uprights left a shoulder-level horizontal bar (`y=8.25..9.75`) extending `4.5 u` past each hand with tiny `~1.07 u` armpit notches; at 32–40 px (and right above `raise` in the built library list, `r4-app-dark.png`) it reads as a T-pose / person balancing a pole across their shoulders rather than pulling up on a bar. **Fix:** add short **downward-pointing** frame uprights from the bar ends (`y≈8.25..15.5`, framing a pull-up rig instead of round 3's upward horns), OR raise the bar near chin/top-of-head level with wider hands and lower elbows so wide open armpit triangles read clearly as hanging/pulling.
5. **[MINOR] `exposedGap` `MAX_NOTCH = 2` + pair-wide boolean `mouth` still allows short non-joint slits** — `apps/web/src/features/training/components/movementGlyphAudit.ts:46, 293-326`. While `exposedGap` properly fixes round 3's `horizontalPull` and `curl` bugs and zero round-4 glyphs abuse it (see Audit Check below), two synthetic non-joint slits still return `[]`: (a) a parallel `1.75 u × 1.0 u` slit covered at one end, and (b) a completely disjoint exposed `1.0 u` slit excused because a third part covers an unrelated crossing elsewhere on the same pair. **Fix:** check contiguity between exposed points and the covered crossing (and ideally confirm the gap widens away from the cover) rather than a single pair-wide `mouth` flag.
6. **[NIT] Stale "back pad" comment/note for `legIsolation`** — `apps/web/src/features/training/components/movementGlyphs.ts:26, 179` and `docs/notes/UI-glyphs.md:32`. The actual `legIsolation` path (`movementGlyphs.ts:182`) draws 8 subpaths (torso, arm, working leg, hanging leg, seat pad, seat post, base, ankle roller) with no separate back pad; align the comment/note with the path.

### Re-review 3 issues (1–13), author departures, and points `4a`–`4e`

#### Re-review 3 issues 1–13 status
1. **`mobility` floating legs** — **fixed** (grounded sphinx with pelvis/legs flat on floor and `k=1.18`).
2. **`carry` flipper kettlebells** — **partly fixed** (switched to upright dumbbells, but `32°` arms + swallowed `1 u` notches still read as a cape/skirt at 32 px).
3. **`extension` streetlamp** — **partly fixed** (removed asymmetrical block and cleared elbow, but floating `3 u` top cap on a vertical shaft still reads as holding a pole/plunger).
4. **`curl` rectangular box** — **partly fixed** (moved to front view with a pocket, but fused left arm + chest-level elbow + level dumbbell reads as a camera/megaphone).
5. **`hinge` hunched blob** — **fixed** (crisp ~30° flat back, vertical shins, wide white triangle, open-handle kettlebell).
6. **`horizontalPush` tangled bench/barbell** — **fixed** (`1.5 u` bench-pad separation + raised slim plated barbell read cleanly at 32–56 px).
7. **`movementGlyphAudit.ts` hidden-gap exemption** — **fixed** (`exposedGap` catches round 3's `horizontalPull` and `curl` slits; minor hardening note on `MAX_NOTCH = 2` / non-contiguous `mouth` in Issue 5).
8. **Per-glyph length scale `k` (`0.95..1.41`)** — **fixed** (clamped cleanly to `0.95..1.18`).
9. **`verticalPull` upward horns & fused legs** — **partly fixed** (shins parted `>= 1.5 u` and upward horns removed, but removing uprights entirely turned it into a T-pose bar).
10. **`horizontalPull` cable pinch & tiny elbow** — **fixed** (`2.50 u` cable-to-legs clearance and clear elbow behind torso).
11. **`core` flat torpedo** — **fixed** (~19.5° incline plank with toes on floor and clean under-chest white triangle).
12. **`legIsolation` standing waiter** — **fixed** (seat pad, post, distinct base `1.75 u` clear of hanging leg, raised shin under ankle roller).
13. **`MAX_GLYPH_MARKUP_BYTES` 600→800 nit** — **partly fixed** (documented; `horizontalPush`/`verticalPull`/`conditioning` shrank while `carry` 774 B / `curl` 678 B / `legIsolation` 648 B grew within the 800 B cap; whole set is 1,883 B gzip-9 under the 3 KB cap).

#### Rulings on the author's 4 departures
- **`carry` (arms 32° with upright dumbbells):** **Reject** — at 32 px the `1.0 u` notch vanishes inside the `2.5 u` hand overlap and the `32°` flared arms read directly as a cape/skirt.
- **`mobility` (sphinx instead of straight-arm cobra):** **Accept** — grounded legs/pelvis + arched chest on forearm read cleanly as a yoga stretch at 32–56 px and stay distinct from `core`.
- **`curl` (front view instead of side view):** **Reject (as drawn)** — the fused left arm still makes it read as a narrow profile pillar, and the high chest-level elbow + horizontal dumbbell reads as a camera/megaphone (front view itself is fine if redrawn with waist-level elbow(s) and unmistakable curl geometry).
- **`extension` (cable pushdown instead of overhead dumbbell):** **Reject (as drawn)** — without a cable tower/stack on the right, the floating `3 u` top bar on a vertical stick reads as holding a pole/plunger (the pushdown concept is acceptable if anchored to a real right-hand weight-stack column + top pulley arm).

#### Rulings on coordinator points `4a`–`4e`
- **`4a` (`carry` at 32 px):** Reads as a **person in a cape / wide A-line skirt**, not a farmer's carry.
- **`4b` (`verticalPull` without uprights vs `verticalPush`):** Stays clearly distinct from `verticalPush`, **but** without uprights the shoulder-level horizontal bar + tiny armpit notches read as a **T-pose / arms-spread figure** at 32–40 px and sit uncomfortably close to `raise` in the library list.
- **`4c` (`extension` pushdown vs holding a pole):** Reads as **holding a vertical pole / plunger / torch**, not a triceps pushdown.
- **`4d` (`curl` vs `extension` distinction at 32 px):** **Weak distinction** — both share the same narrow left-shifted standing pillar (`w=12.26` and `w=9.50`) with one arm out to the right, separated only by a small blocky lump vs a vertical stick.
- **`4e` (`horizontalPush` at 32 px):** **Reads cleanly as a bench press**, not busy clutter or a plain `T` — the separated bench pad/post below and plated barbell above make it legible even at 32 px.

### Family-consistency finding

- **Proportional cohesion (`r4-zoom-grid.png` `k`-sorted 40 px strip):** Clamping `k` to **`0.95..1.18`** (`1.24×` ratio vs round 3's `1.48×`) solved the spindly-limb mismatch. Head radius (`2.25`), torso width (`4.5`), and limb thickness (`2.5`) match uniformly across all 15 figures, and compact poses (`lunge` 66.6%, `horizontalPush` 67.4%, `mobility` 67.9%, `legIsolation` 69.7%, `conditioning` 69.9%) sit comfortably beside standing figures (72.0–74.7%) without looking undersized or stretched. The only remaining visual mass outlier is the narrow horizontal width of `curl` (`12.26 u`) and `extension` (`9.50 u`), which their redraws will resolve.

### Break-and-revert outputs & `exposedGap` / `MAX_NOTCH = 2` audit check

#### Reviewer gap-rule break-and-revert (on round-4 `horizontalPush`)
Temporarily shifted `horizontalPush`'s bench pad up by `0.5 u` in `apps/web/src/features/training/components/movementGlyphs.ts:116` (`M8 17.75h7.25v1.5h-7.25Z` → `M8 17.25h7.25v1.5h-7.25Z`, shrinking the exposed torso-to-bench gap from `1.5 u` to `1.0 u`), ran `npx vitest run apps/web/src/features/training/components/movementGlyphs.test.ts --maxWorkers=1`, reverted cleanly with `git checkout -- apps/web/src/features/training/components/movementGlyphs.ts`, and re-ran:
- **Failing run (broken `horizontalPush`):** `Test Files 1 failed (1) | Tests 1 failed | 76 passed (77)`
  - `FAIL web src/features/training/components/movementGlyphs.test.ts > movement glyph geometry (filled silhouettes on the 24 grid) > horizontalPush: parts overlap properly or keep a clear gap` → `Received: ["gap 1 between shape 0.0 and shape 0.3"]`
- **Passing run (after revert, clean `git status --short`):** `Test Files 1 passed (1) | Tests 77 passed (77) (2.49s)`

#### Audit check on `exposedGap` and `MAX_NOTCH = 2`
- **Shipped round-4 glyphs:** Independent inspection of every non-overlapping part pair across all 16 glyphs confirms **only 8 pairs** trigger the `MAX_NOTCH = 2` exemption, and all 8 are legitimate short joint notches (`<= 1.74 u` run, `>= 1.045 u` width): `squat` (`0.1/0.3` 1.045 u × 1.737 u; `0.2/0.4` 1.134 u × 1.725 u), `verticalPull` (`0.1/0.3` and `0.2/0.4` 1.066 u × 0.575 u), `curl` (`0.0/0.5` 1.105 u × 0.495 u; `0.1/0.3` 1.317 u × 0.065 u), `extension` (`0.1/0.4` 1.062 u × 0.641 u; `0.2/0.3` 1.174 u × 0.436 u). Zero shipped round-4 glyphs hide a slit.
- **Can `MAX_NOTCH = 2` let a real non-joint slit through? YES (Issue 5):**
  - Counter-example A (parallel `1.75 u × 1.0 u` non-joint slit): `glyphSpacingIssues(['M4 4h6v2h-6Z', 'M4 7h6v2h-6Z', 'M4 3h4.25v7h-4.25Z'])` → `[]`.
  - Counter-example B (disjoint exposed `1.0 u` slit at `x=12..12.5` excused by unrelated third-part cover at `x=2.5..6`): `glyphSpacingIssues(['M3 4h11v2h-11Z', 'M3 7h2v2h7v-2h0.5v3.5h-9.5Z', 'M2.5 3h3.5v8h-3.5Z'])` → `[]`.

### Commands and real results

| Command / check | Result |
|---|---|
| Scope since `e1090b3` (`git diff --name-status e1090b3 f24f0e4`) | Exact 6 expected files only (`MovementGlyph.tsx`, `movementGlyphAudit.ts`, `movementGlyphs.ts`, `movementGlyphs.test.ts`, `docs/DATA_LICENSES.md`, `docs/notes/UI-glyphs.md`). `apps/web/public/_headers`, `apps/web/src/ui/`, `e2e/support/test.ts` untouched. |
| Byte-identity vs `e1090b3` (`squat`, `verticalPush`, `raise`, `generic`) | All 4 `true` (byte-identical). |
| `docs/DATA_LICENSES.md:24` | Accurate AGPL-3.0-only row updated for round 4, no third-party source, Figtree & `react-native-body-highlighter` preserved. |
| Author round-4 PNGs (`.shots/UI-glyphs/*.png`) | 21 PNGs present, 21 unique MD5s (zero duplicates). |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e; exit 0) |
| `LINT_BASE=bcbc61d npm run lint:changed` | PASS (`lint:changed: linting 5 changed file(s) (since bcbc61d).`, exit 0) |
| `npx vitest run apps/web/src/features/training/components/movementGlyphs.test.ts apps/web/src/features/training/components/MovementGlyph.test.tsx apps/web/src/features/training/components/MovementGlyph.integration.test.tsx --maxWorkers=2` | PASS (`Test Files 3 passed (3) \| Tests 104 passed (104)`) |
| `npm run build && npm run check:bundle` | PASS (`TOTAL raw 542.97 KB \| gzip 183.00 KB`, `17.00 KB headroom`, unchanged). Lazy glyph chunk: `ExerciseDetailView-DIO95zKT.js` (`23,507 B` raw / `7,209 B` gzip-6 / `7,193 B` gzip-9; `movementGlyphAudit` absent). Largest glyph markup: `carry` `774 B` (`< 800 B`); whole set `1,883 B` gzip-9 (`< 3 KB`). |
| `timeout 180 nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=desktop-chromium --workers=1` | PASS (`4 passed (41.6s)`) |
| `timeout 240 nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=iphone-webkit --workers=1` | PASS (`1 skipped, 3 passed (37.2s)`) |
| `timeout 180 nice -n 10 npx playwright test e2e/progress-exercise.spec.ts --project=desktop-chromium --workers=1` | PASS (`5 passed (29.9s)`) |
| Built-app rendering probe (`/tmp/render-and-probe-r4.mjs`) | `fill` follows `currentColor` with `stroke="none"` in Light (`rgb(20, 24, 31)`), Dark (`rgb(241, 244, 248)`), Dark HC (`rgb(255, 255, 255)`), and Forced Colors (`rgb(0, 0, 159)` list, `rgb(0, 0, 0)` detail, borders visible); 200% text at 390 & 320 px: `docOverflow: 0`, `rowOverflows: 0`, `badgeWMin: 40`, `badgeWMax: 40`; `CSP violations: []`. |

**Closing verdict for Kavin:** **NO — `before-after-1x.png` and `before-after-2x.png` are not ready to show Kavin as-is.** Lock the 12 PASS glyphs byte-identical, redraw the 3 FAIL glyphs (`carry` cape/skirt, `curl` camera/megaphone, `extension` pole/plunger), sharpen `verticalPull` (T-pose bar), optionally harden `exposedGap`'s `mouth` contiguity check and drop the stale "back pad" comment in `legIsolation`, then regenerate `before-after-{1x,2x}.png`.


---

## Re-review 5 (`e4b9761`)

VERDICT: PASS

Independent re-review of redraw round 5 (`e4b9761` on `Kav1n/ui-glyphs`, comprising `8002ebe` local-run audit hardening, `fe3d1f5` four-glyph redraw, `e4b9761` note; merged cleanly into `Kav1n/ui-glyphs-review`). All four remaining glyphs (`verticalPull`, `carry`, `curl`, `extension`) are cleanly fixed and now **PASS** at 32, 40, and 56 px across Light, Dark, increased contrast, and Forced Colors; the twelve unchanged glyphs are verified byte-identical to `f24f0e4` and continue to read cohesively alongside the new four (`k = 0.95..1.18`, fill `66.6–74.7%`). All 6 issues from re-review 4 are fixed, the hardened `exposedGap` audit (`8002ebe`) rejects every adversarial slit class, and every targeted static, unit, bundle, rendering, and E2E check passes.

Counts: **0 blockers, 0 majors, 0 minors, 1 nit** (**16 PASS, 0 WEAK, 0 FAIL**).

Reviewer independent renders (`.shots/UI-glyphs-review/round5/`, gitignored):
- `r5-sheet-1x.png`, `r5-sheet-2x.png` — all 16 glyphs at 32/28, 40/35, 56/49 px across Light, Light HC, Dark, Dark HC
- `r5-zoom-grid.png` — 4× zoomed 24×24 grid with `k` labels beside 32/40/56 px discs, `k`-sorted 40 px family proportion strip, and side-by-side comparison strips for points `3a`–`3d`
- `r5-app-light.png`, `r5-app-dark.png`, `r5-app-dark-hc.png`, `r5-app-forced-colors.png`, `r5-app-text200-390.png`, `r5-app-text200-320.png` — built-app renders

### Per-glyph table (32/40/56 px discs, Light/Dark/HC/Forced Colors)

| Glyph ID | Verdict | Disc fill (32/40) | `k` | Changed? | One-line verdict |
|---|---|---:|---:|---|---|
| `verticalPull` ★ | **PASS** | 74.2% | 0.99 | Redrawn (r5) | Chin over wide bar with short downward uprights and low W-bent elbows reads unmistakably as a pull-up at 32–56 px, clearly distinct from `verticalPush` and `raise`. |
| `carry` ★ | **PASS** | 74.7% | 0.96 | Redrawn (r5) | Vertical forearms + two open-handle kettlebells cleanly separated from joined legs eliminate the cape/skirt silhouette and read immediately as a farmer's carry at 32–56 px. |
| `curl` ★ | **PASS** | 74.7% | 0.96 | Redrawn (r5) | Symmetrical two-arm front curl with waist-line elbow dips and level dumbbells reads cleanly as a dumbbell bicep curl at 32–56 px, clearly distinct from `raise` and `verticalPush`. |
| `extension` ★ | **PASS** | 74.7% | 0.96 | Redrawn (r5) | Profile standing figure pressing down on a cable bar anchored to a top pulley arm and weight-stack column reads clearly as a cable pushdown at 32–56 px, distinct from `curl` and `horizontalPull` (minor visual-weight nit on column width below). |
| `squat` | **PASS** | 72.9% | 1.00 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS, reads cohesively with round-5 glyphs. |
| `hinge` | **PASS** | 72.0% | 1.12 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS (open-handle kettlebell matches round-5 `carry`). |
| `lunge` | **PASS** | 66.6% | 1.18 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS. |
| `horizontalPush` | **PASS** | 67.4% | 1.18 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS. |
| `verticalPush` | **PASS** | 74.7% | 0.99 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS, stays clearly distinct beside round-5 `verticalPull` and `curl`. |
| `horizontalPull` | **PASS** | 72.1% | 1.15 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS, forms a clean cable-machine pair with round-5 `extension`. |
| `core` | **PASS** | 71.7% | 1.00 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS. |
| `conditioning` | **PASS** | 69.9% | 1.18 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS. |
| `mobility` | **PASS** | 67.9% | 1.18 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS. |
| `raise` | **PASS** | 74.3% | 0.95 | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS, reads cleanly apart from round-5 `verticalPull` and `curl`. |
| `legIsolation` | **PASS** | 69.7% | 1.18 | Byte-identical | Verified byte-identical to `f24f0e4` (stale "back pad" comment fixed); keeps PASS. |
| `generic` | **PASS** | 72.9% | — | Byte-identical | Verified byte-identical to `f24f0e4`; keeps PASS. |

### Numbered issues

1. **[NIT] `extension` weight-stack column (`4.0 × 20.5 u`) is the heaviest single block in the set** — `apps/web/src/features/training/components/movementGlyphs.ts:170`. The `M15.5 1.75h4v20.5h-4Z` column carries roughly 2.6× the ink area of `horizontalPull`'s `2.5 × 12.5 u` weight stack (`movementGlyphs.ts:128`). The standing figure, cable, handle bar, and pushing forearm remain clearly legible at 32–56 px across all themes, so this does not fail or block Kavin's review; if Kavin asks for lighter ink balance, slimming the column from `4 u` to `2.5–3 u` (matching `horizontalPull`) is a simple follow-up polish.

### Re-review 4 issues (1–6) status

1. **`carry` cape / wide A-line skirt at 32 px** — **fixed** (elbows out, vertical forearms, open-handle kettlebells clearly separated from legs).
2. **`curl` camera / megaphone at 32–40 px** — **fixed** (symmetrical two-arm front curl with waist-line elbow dips and clear level dumbbells).
3. **`extension` holding a vertical pole / plunger** — **fixed** (anchored to a right-hand weight-stack column and top pulley arm; reads as a cable pushdown and no longer resembles `curl`).
4. **`verticalPull` T-pose / arms-spread bar** — **fixed** (bar raised to chin level with short downward uprights and low W-bent elbows; clearly distinct from `raise` right beside it in the library list).
5. **`exposedGap` `MAX_NOTCH = 2` / pair-wide boolean `mouth` allowing short non-joint slits** — **fixed** (`8002ebe` evaluates each unbroken exposed run locally, requiring cover contiguity at one end, clear opening at the other, and monotonic widening `>= MIN_WIDEN = 0.1` per unit).
6. **Stale "back pad" comment/note for `legIsolation`** — **fixed** (`movementGlyphs.ts:25-26, 179` and `docs/notes/UI-glyphs.md:97-102, 163` now accurately describe seat pad, post, base, and ankle roller).

### Rulings on coordinator points `3a`–`3d` and author's two doubts

#### Coordinator points `3a`–`3d`
- **`3a` (`curl` at 32 px: double-biceps pose or front raise vs curl):** **Reject concern — reads cleanly as a bicep curl.** Because both hands hold visible horizontal dumbbells, a flexed-arm V silhouette with dumbbells in the hands IS the canonical bicep-curl contraction (not an empty double-biceps pose), and the clear downward elbow dip + horizontal dumbbells separate it cleanly from `raise` (flat straight arms + tall upright dumbbells) and `verticalPush` (high straight Y arms above the head).
- **`3b` (`extension` at 32 px: does the solid column overpower the figure, and does it still read as a pushdown?):** **Still reads cleanly as a cable pushdown; column weight is a minor nit, not a failure.** The standing figure's head, torso, pinned elbow, downward-pressing forearm, handle bar, and vertical cable stay cleanly separated and legible at 32 px in Light, Dark, HC, and Forced Colors. The `4 u` full-height column is noticeably heavier than `horizontalPull`'s `2.5 u` stack (logged as Nit 1), but does not obscure the figure or the pushdown motion.
- **`3c` (`carry` at 32 px: are the kettlebells distinct from the legs?):** **Confirm — clearly distinct.** A clean `~2.25 u` white channel separates both kettlebells from the vertical joined legs, and both open handle windows remain visibly crisp at 32 px across all four themes and forced colors.
- **`3d` (`verticalPull` and `verticalPush` side by side at 32 px: clearly different?):** **Confirm — unmistakably different.** `verticalPull` shows a framed top bar with downward uprights and low W-bent arms at shoulder height, whereas `verticalPush` shows open straight Y-arms lifting free dumbbells above the head (`r5-zoom-grid.png` strip `3d` and `r5-app-dark.png`).

#### Author's two doubts
- **Doubt 1 (`curl` elbows at the waist line rather than lower due to gap audit):** **Accept.** The waist-line elbow dip is clearly visible even at 32 px and already separates `curl` cleanly from `raise` and `verticalPush`; forcing lower elbows under the canon would break the `1.5 u` elbow-to-thigh clearance.
- **Doubt 2 (`extension` column is the heaviest shape in the set at 32 px):** **Accept for Kavin's review (logged as Nit 1).** The glyph reads clearly as a cable pushdown now and does not need to hold up showing the before/after sheets; if Kavin agrees it feels heavy, slimming the column width from `4 u` to `2.5–3 u` (matching `horizontalPull`) is an easy follow-up tweak.

### Audit check (`8002ebe`) & break-and-revert outputs

#### Audit check on `exposedGap` (`apps/web/src/features/training/components/movementGlyphAudit.ts:310-379`)
- Verified `exposedGap` classifies every outline sample (`SAMPLE_STEP = 0.125`) as `CLEAR`, `COVERED`, or `EXPOSED`, walks the closed outline from a non-exposed sample, and evaluates each unbroken `EXPOSED` run independently: a run passes only when it borders `COVERED` on one end and `CLEAR` on the other (`fromCover || toCover`), stays `>= MIN_JOIN` (`1.0`), spans `<= MAX_NOTCH` (`2.0`), and widens monotonically away from the cover by at least `MIN_WIDEN = 0.1` per unit along the midpoint path.
- Tested four adversarial non-joint slits directly against `glyphSpacingIssues`:
  - Parallel `1.75 u × 1.0 u` slit covered at one end → `['gap 1 between shape 0.0 and shape 1.0']` (caught)
  - Disjoint exposed `1.0 u` slit far from an unrelated cover on the same pair → `['gap 1 between shape 0.0 and shape 1.0']` (caught)
  - Trapped `1.25 u` slit covered at both ends → `['gap 1.25 between shape 0.0 and shape 1.0']` (caught)
  - Near-parallel `0.08/u` slow taper under `MIN_WIDEN = 0.1` → `['gap 1.283 between shape 0.0 and shape 1.0']` (caught)
- Zero real slits can slip through `8002ebe`'s `exposedGap`.

#### Reviewer gap-rule break-and-revert (on round-5 `extension`)
Temporarily shifted round-5 `extension`'s weight-stack column left by `1.75 u` in `apps/web/src/features/training/components/movementGlyphs.ts:170` (`M15.5 1.75h4v20.5h-4Z` → `M13.75 1.75h4v20.5h-4Z`, creating an exposed `1.25 u` parallel slit between cable `0.4` and column `0.6` running down from under the top pulley arm `0.5`, plus a `0.25 u` gap to handle `0.7`), ran `npx vitest run apps/web/src/features/training/components/movementGlyphs.test.ts --maxWorkers=1`, reverted cleanly with `git checkout -- apps/web/src/features/training/components/movementGlyphs.ts`, and re-ran:
- **Failing run (broken `extension`):** `Test Files 1 failed (1) | Tests 1 failed | 76 passed (77)`
  - `FAIL web src/features/training/components/movementGlyphs.test.ts > movement glyph geometry (filled silhouettes on the 24 grid) > extension: parts overlap properly or keep a clear gap` → `Received: ["gap 1.25 between shape 0.4 and shape 0.6", "gap 0.25 between shape 0.6 and shape 0.7"]`
- **Passing run (after revert, clean `git status --short`):** `Test Files 1 passed (1) | Tests 77 passed (77) (1.82s)`

### Commands and real results

| Command / check | Result |
|---|---|
| Scope since `f24f0e4` (`git diff --name-status f24f0e4 e4b9761`) | Exact 5 expected files only (`movementGlyphAudit.ts`, `movementGlyphs.test.ts`, `movementGlyphs.ts`, `docs/DATA_LICENSES.md`, `docs/notes/UI-glyphs.md`). `package-lock.json`, `apps/web/public/_headers`, `apps/web/src/ui/`, `e2e/support/test.ts` untouched. |
| Byte-identity vs `f24f0e4` (12 unchanged glyphs) | All 12 `true` (byte-identical). |
| `docs/DATA_LICENSES.md:24` | Accurate AGPL-3.0-only row updated for rounds 4 and 5, zero third-party source, Figtree & `react-native-body-highlighter` preserved. |
| Author round-5 PNGs (`.shots/UI-glyphs/*.png`) | 22 PNGs present, 22 unique MD5s (zero duplicates); `before-after-{1x,2x}.png` accurately show round 2 (outline) → round 5 (filled). |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e; exit 0) |
| `LINT_BASE=bcbc61d npm run lint:changed` | PASS (`lint:changed: linting 5 changed file(s) (since bcbc61d).`, exit 0) |
| `npx vitest run apps/web/src/features/training/components/movementGlyphs.test.ts apps/web/src/features/training/components/MovementGlyph.test.tsx apps/web/src/features/training/components/MovementGlyph.integration.test.tsx --maxWorkers=2` | PASS (`Test Files 3 passed (3) \| Tests 104 passed (104)`) |
| `npm run build && npm run check:bundle` | PASS (`TOTAL raw 542.97 KB \| gzip 183.01 KB`, `16.99 KB headroom`, unchanged raw `542.97 KB` / `+0.01 KB` chunk-hash gzip variance). Lazy glyph chunk: `ExerciseDetailView-Bkr7iJo2.js` (`23,499 B` raw / `7,157 B` gzip-6 / `7,148 B` gzip-9; `movementGlyphAudit` absent). Largest glyph markup: `squat` `748 B` (`771 B` at 49 px, `< 800 B`); whole set `1,843 B` gzip-9 (`1,865 B` at 28 px, `< 3 KB`). |
| `timeout 180 nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=desktop-chromium --workers=1` | PASS (`4 passed (29.8s)`) |
| `timeout 240 nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=iphone-webkit --workers=1` | PASS (`1 skipped, 3 passed (33.8s)`) |
| `timeout 180 nice -n 10 npx playwright test e2e/progress-exercise.spec.ts --project=desktop-chromium --workers=1` | PASS (`5 passed (30.7s)`) |
| Built-app rendering probe (`/tmp/render-and-probe-r5.mjs`) | `fill` follows `currentColor` with `stroke="none"` in Light (`rgb(20, 24, 31)`), Dark (`rgb(241, 244, 248)`), Dark HC (`rgb(255, 255, 255)`), and Forced Colors (`rgb(0, 0, 159)` list, `rgb(0, 0, 0)` detail, borders visible); 200% text at 390 & 320 px: `docOverflow: 0`, `rowOverflows: 0`, `badgeWMin: 40`, `badgeWMax: 40`; `CSP violations: []`. |

**Closing verdict for Kavin:** **YES — `before-after-1x.png` and `before-after-2x.png` are ready to show Kavin as-is.** All 16 glyphs pass across 32, 40, and 56 px in every theme and forced colors, with only one non-blocking nit (`extension`'s `4 u` weight-stack column could be slimmed to `2.5–3 u` if Kavin prefers lighter ink balance).
