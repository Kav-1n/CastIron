# UI-glyphs — movement-pattern glyphs drawn for Castiron

Worker: Antigravity, Claude Opus (took over from the Claude Sonnet worker, dispatch ctx_30ee17d23a63, at 04:12 UTC).
Reviewer: Gemini Neon. Branch `Kav1n/ui-glyphs`, on top of the Sonnet snapshot `adc5591`.

## Outcome
- 16 glyphs drawn for Castiron: `squat`, `hinge`, `lunge`, `horizontalPush`, `verticalPush`, `horizontalPull`,
  `verticalPull`, `carry`, `core`, `conditioning`, `mobility`, `curl`, `extension`, `raise`, `legIsolation` and
  `generic`. There is no `calfRaise` glyph (see Decisions).
- `movementGlyphFor()` maps every exercise to one of them; `MovementGlyph` and `ExerciseGlyphBadge` (discs of 32, 40
  and 56 px) render them. The library list shows a 40 px badge in every row and the detail header a 56 px badge.
- I reviewed the Sonnet draft (a 32×32 grid with a 1.8 stroke) and redrew every glyph on Lucide's grid and stroke,
  as Kavin asked at 04:13 UTC. I kept the draft's components, wiring, mapping and tests, and fixed its WebKit E2E
  failure.
- Every glyph passes a geometry audit and a spacing audit in the unit tests.

## Files changed (on top of `adc5591`)
| File | Change |
|---|---|
| `apps/web/src/features/training/components/movementGlyphs.ts` | Redrawn on a 24×24 grid with stroke 2; 16 ids; header comment with the canon and the equipment rules; one comment per glyph naming the pose; calves map to `legIsolation` |
| `apps/web/src/features/training/components/movementGlyphs.test.ts` | Checks for the 24 grid and stroke 2; 14–17 ids; calves → `legIsolation`; new geometry audit and spacing audit, plus a test that the audit catches each fault |
| `apps/web/src/features/training/components/MovementGlyph.test.tsx` | viewBox `0 0 24 24` |
| `e2e/training-glyphs.spec.ts` | Screenshots in Chromium only, without an injected `<style>`; one test at the project's own size and one at 390×844 (desktop Chromium only, the repo pattern); checks the 40 px row badge; drops the WebKit `networkidle` wait |
| `docs/DATA_LICENSES.md` | The row says 16 glyphs and notes the Lucide grid |
| `docs/notes/UI-glyphs.md` | This note |

From the Sonnet draft, kept after review (`adc5591`):
- `MovementGlyph.tsx`: it reads `GLYPH_VIEW_BOX` and `GLYPH_STROKE_WIDTH` from the module, so it needed no change.
- `MovementGlyph.integration.test.tsx`.
- `ExercisesPage.tsx`: the row link becomes `flex items-center gap-3`, a 40 px badge comes first, and the existing
  text block moves into a `min-w-0 flex-1` column. Text, classes and test selectors are unchanged and rows stay
  56 px tall.
- `ExerciseDetailView.tsx`: a 56 px badge sits beside the name block in a `flex min-w-0 items-start gap-3` wrapper.
  The name, the chips, the aliases and the needs line are unchanged.

## Commands and results
Every bash session started with the `AGENTS.md` lines, plus `E2E_PORT=4968`.

| Command | Result |
|---|---|
| `npx prettier --write` on the changed files | clean |
| `npm run lint:changed` | pass (8 files) |
| `npm run typecheck` | pass (server, web, core, data) |
| `npx vitest run apps/web/src/features/training/components/` | 3 files, 86 tests passed |
| `npx vitest run` on `training-ui`, `training-logger`, `programs/b6b1-integration` and the components | 6 files, 123 tests passed |
| `npm run build && npm run check:bundle` | PASS; initial route 185.01 KB gzip (14.99 KB headroom) |
| `npx playwright test e2e/training-glyphs.spec.ts --project=desktop-chromium --workers=1` | 2 passed |
| `nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=iphone-webkit --workers=1` | 1 passed, 1 skipped (the 390×844 copy runs only on desktop Chromium; iPhone WebKit is already 390×844) |
| `e2e/training-library-gyms.spec.ts` on desktop-chromium | 5 passed |
| `nice -n 10 npx playwright test e2e/training-library-gyms.spec.ts --project=iphone-webkit --workers=1` | 4 passed, 1 skipped (its own skip) |
| `e2e/progress-exercise.spec.ts` on desktop-chromium | 5 passed |
| `node .shots/UI-glyphs/tools/contact.mjs` | wrote the contact sheets and the Lucide comparison |

## Final mapping table
The spec's table, with one change: calves map to `legIsolation` (the spec allows this when no calf glyph is drawn).

| Input | Glyph |
|---|---|
| `squat`, `hinge`, `lunge`, `horizontalPush`, `verticalPush`, `horizontalPull`, `verticalPull`, `carry`, `core`, `conditioning`, `mobility` | the glyph with the same name |
| `isolationUpper`, first muscle biceps or forearms | `curl` |
| `isolationUpper`, first muscle triceps | `extension` |
| `isolationUpper`, any other first muscle or none | `raise` |
| `isolationLower`, any first muscle (calves included) | `legIsolation` |
| no pattern (custom), `trackingMode` `distanceTime` | `conditioning` |
| no pattern: quadriceps | `squat` |
| no pattern: glutes, hamstrings, lower back | `hinge` |
| no pattern: chest | `horizontalPush` |
| no pattern: shoulders | `verticalPush` |
| no pattern: lats | `verticalPull` |
| no pattern: middle back, traps | `horizontalPull` |
| no pattern: biceps, forearms | `curl` |
| no pattern: triceps | `extension` |
| no pattern: abdominals | `core` |
| no pattern: calves, abductors, adductors | `legIsolation` |
| no pattern: neck, or no muscle | `generic` |

In the fixture catalog (142 exercises), these are the counts per glyph:

| Glyph | Count | Glyph | Count |
|---|---|---|---|
| horizontalPush | 22 | core | 10 |
| horizontalPull | 15 | extension | 10 |
| squat | 14 | raise | 10 |
| verticalPush | 13 | curl | 8 |
| legIsolation | 13 | verticalPull | 6 |
| hinge | 12 | lunge | 4 |
| carry | 2 | conditioning | 2 |
| mobility | 1 | generic | 0 |

## Contrast ratios
The glyph is drawn in `text-fg` (`--text-primary`) on `bg-surface-raised`. `text-fg-muted` would also pass 3:1, but
`text-fg` reads better at 20 px.

| Theme | text-fg on raised | text-fg-muted on raised | text-fg, increased contrast | text-fg-muted, increased contrast |
|---|---|---|---|---|
| Today's dark (`ui/tokens.css`) | 14.14:1 | 7.61:1 | 17.99:1 | 13.65:1 |
| Graphite-lavender light | 17.79:1 | 7.79:1 | 21:1 | 13.34:1 |
| Graphite-lavender dark | 15.65:1 | 7.85:1 | 18.29:1 | 13.61:1 |

The disc border against the canvas measures 1.19 to 1.38:1. This is fine because the border is decoration and the
glyph carries the shape (WCAG 1.4.11 does not apply to decorative parts). The lavender values come from
`git show origin/Kav1n/ui-directions:apps/web/public/design-directions/graphite-lavender.css`, used only on the
contact sheet. The app still uses token names only.

## Decisions and why
1. **Lucide's grid and stroke instead of the spec's 32 grid with a 1.8 stroke** (Kavin, 04:13 UTC).
   - At 24 px the draft's stroke rendered at about 1.35 px, lighter than the Lucide icons beside it.
   - Now: a 24×24 `viewBox`, stroke 2, round caps and joins, every coordinate on a whole or half unit, every stroke at
     least 1 unit inside the canvas (centre lines within 2..22), and at least 2 units between separate elements.
   - The figures read at 20 px with this stroke, so I needed no other grid. Proof: `.shots/UI-glyphs/lucide-comparison.png`
     shows the glyphs beside nine Lucide icons from lucide-react 1.88.0, at the same sizes in lavender light and dark.
   - The spec's unit test asked for `viewBox="0 0 32 32"`; it now checks `0 0 24 24` and stroke 2.
2. **One figure canon.** Limb ratios come from adult proportion charts (upper arm about equal to forearm, thigh
   about equal to shin, legs about half the standing height), scaled to a 15–16 unit standing figure. The head is
   larger than life, about 4 heads tall instead of 7.5, as in every pictogram figure, so it still reads at 20 px.
   - Head: a solid dot (`r` 1 under the 2-wide stroke, a 4-unit disc). Lucide's person-standing, person-running and
     person-walking draw the head the same way.
   - Neck: 4 from the head centre to the shoulder, leaving a 1-unit gap as in Lucide's person icons. With a neck of
     5 the heads looked detached.
   - Lengths: torso 5, upper arm 3, forearm 3, thigh 4, shin 4; a straight standing leg is 8.
   - No feet and no hands: at 20 px they turn into blobs.
3. **One pose logic.**
   - Profile figures face right. Front views appear only where the movement is in the frontal plane (overhead press,
     carry, lateral raise) or where a profile cannot show it (deadlift, decision 6).
   - The lowest point of each drawing sits at y 22, and the ground is not drawn.
   - Each glyph shows the position a coach names as the key one. References: the ExRx.net exercise pages, NSCA
     *Essentials of Strength Training and Conditioning* exercise technique chapters, and Rippetoe, *Starting Strength*,
     for the barbell lifts. I did not re-verify the URLs this session.

   | Glyph | Moment drawn |
   |---|---|
   | squat | Bottom: hip crease below the knee, shins forward over the mid-foot, torso inclined, arms forward |
   | hinge | Deadlift floor start, front view: bar and plates on the floor, straight arms, flat back seen foreshortened |
   | lunge | Bottom: front thigh level, front shin vertical, rear knee just off the floor, torso upright |
   | horizontalPush | Bench press lockout on a bench: arm vertical over the shoulder, knees bent, feet down |
   | verticalPush | Dumbbell press start, front view: forearms vertical, weights beside the head |
   | horizontalPull | Seated cable row finish: torso upright, elbow behind the body, cable level |
   | verticalPull | Seated lat pulldown: elbow driven to the side, cable straight up (the seat is left out, as in Lucide's person-sitting) |
   | carry | Farmer's carry, front view: arms straight and pushed out by the kettlebells, mid-stride |
   | core | Forearm plank: one line from ankle to shoulder, upper arm vertical |
   | conditioning | Running, flight phase: arms opposite the legs |
   | mobility | Cobra: hips down, arm straight, chest up |
   | curl | Dumbbell curl at 90°: elbow at the side, forearm level |
   | extension | Triceps pushdown at 90°: elbow at the side, cable rising to the high pulley |
   | raise | Lateral raise top, front view: arms level at shoulder height |
   | legIsolation | Seated leg extension lockout on a bench: thigh and shin form one level line |
   | generic | A barbell from the front |
4. **Equipment drawn one way everywhere.**

   | Equipment | How it is drawn |
   |---|---|
   | Barbell seen end-on | A plate circle, `r` 2.5 |
   | Barbell from the front | A bar with a 5-unit plate stroke at each end |
   | Dumbbell | A 3-unit stroke across the hand |
   | Kettlebell | A circle, `r` 1.5, hanging from the hand |
   | Bench | A pad line on two legs, drawn only when the exercise is done on a bench |
   | Cable | A straight line from the hand to the canvas edge, in the direction of the pull or push |
5. **Clean geometry, enforced by tests** (`movementGlyphs.test.ts`):
   - Only straight segments (M, L, H, V) and true circles.
   - No repeated consecutive points and no redundant collinear nodes. The audit caught one in the row's legs and I
     removed it.
   - No segment shorter than 0.5.
   - Every coordinate on the half-unit grid and inside 2..22.
   - Separate shapes either touch (a hand on a bar, a body on a bench) or keep a 2-unit gap; the gap to the head dot
     may be 1.
   - Markup at most 600 bytes.
   - A test proves the audit catches each fault.
6. **Dropped ideas**, tried on the grid and rejected because they did not read at 20 px:
   - a profile deadlift (the plate hides the legs);
   - an overhead lockout and a pull-up (the arms collide with the head on a 24 grid);
   - a calf raise (the heel lift is under one unit);
   - a hip thrust, a single-leg RDL, a cat stretch and a forward fold (they read as letters or furniture);
   - a bench press without a bench.
7. **`calfRaise` removed.** It was optional in the spec and could not be read at 20 px. Calves map to `legIsolation`
   in both places (`isolationLower`, and custom exercises with no pattern).
8. **WebKit E2E failure (the draft failed 2/2 on iphone-webkit).**
   - Cause: Playwright's WebKit screenshot path injects an inline `<style>`. The app's CSP refuses it ("style-src-elem
     blocked inline"), and the console guard fails the test on that report. The app code creates no inline style
     element.
   - Fix: screenshots are taken in Chromium only, with `caret: 'initial'` and `animations: 'allow'`, the same pattern
     as `e2e/fixtures/nutrition/shots.ts`.
   - The CSP (`apps/web/public/_headers`) and the console guard are unchanged.

## Bundle before and after
Base: 185.01 KB gzip at `d65b64a`; after: this branch.

| Chunk | Before (gzip) | After (gzip) | Change |
|---|---|---|---|
| Initial route (check:bundle TOTAL) | 185.01 KB | 185.01 KB | 0 |
| `ExerciseDetailView` (lazy; holds the glyph data) | 4,367 B | 5,712 B | +1,345 B (1.31 KB) |
| `ExercisesPage` (lazy) | 2,558 B | 2,582 B | +24 B |
| `index.css` | 12,192 B | 12,210 B | +18 B (the `h-14 w-14` disc classes and the new row layout) |

The whole set costs about 1.4 KB gzip, under the 3 KB target. Other chunks moved by ±2 B from hash churn. The two
assets named `commands-*.js` share a name once the hash is stripped, which made a fake +7 KB line in my diff script;
the sizes themselves are unchanged.

## Contact sheets and screenshots (`.shots/UI-glyphs/`, gitignored)
- `contact-sheet-1x.png` and `contact-sheet-2x.png`:
  - every glyph at 20, 24 and 34 px in its 32, 40 and 56 px disc;
  - six themes: today's dark and its increased contrast, graphite-lavender light and dark, and the increased-contrast
    version of each;
  - each row labelled with its id, the patterns and muscles that map to it, and its fixture-catalog count.
- `lucide-comparison.png`: Lucide icons from lucide-react 1.88.0 (dumbbell, timer, play, calendar, scan-barcode, zap,
  pencil, trash, person-arms-spread, person-running) beside the glyphs at 20, 24 and 34 px and in 40 px discs, in
  lavender light and dark.
- `library-list-390x844.png`, `library-list-1440x900.png`, `library-detail-390x844.png`, `library-detail-1440x900.png`:
  from the E2E spec on desktop Chromium.
- `tools/contact.mjs` regenerates the sheets from the real module, with no network. Run it from the repo root:
  `node .shots/UI-glyphs/tools/contact.mjs`. The `tools/` folder also keeps my drafts (v1 to v9) and the
  audit and preview helpers.

## Open issues
- None known in this task's scope.

## Follow-ups for the UI refresh
- Use `ExerciseGlyphBadge` with `size={40}` on the logger exercise cards, routines and the add-exercise sheet, and
  `size={32}` in dense lists.
- UI-theme brings in the graphite-lavender tokens; the badge follows through `bg-surface-raised`,
  `border-line-subtle` and `text-fg`, with no code change.
- v1.1 pick 15 (drawn how-to images) can extend the same canon and equipment rules at a larger grid, for example
  48×48 with stroke 2 and the same proportions doubled.
- If calves get enough exercises to deserve their own glyph, draw it at 34 px first and check it at 20 px before
  adding it to the mapping.
