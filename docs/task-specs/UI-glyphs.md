# UI-glyphs — Training: movement-pattern glyphs drawn for Castiron

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover). `AGENTS.md` and this spec win where they differ from those two files.
- Model: claude-opus-5-5-high (reviewer: gemini-4-neon-high). claude-sonnet-5-5-high wrote the first draft (`adc5591`)
  until Kavin moved UI work to Gemini Neon and Claude Opus on 2026-12-08.
- Worktree: `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs`, branch `Kav1n/ui-glyphs` (child of
  `Kav1n/feat-fitness-nutrition-app`); commit there and push the branch. E2E port 4968.
- Environment: the Linux build server. Use the bash lines in `AGENTS.md` (Environment, Linux build server), not the
  PowerShell lines in `_build-common.md`. Follow the server CPU rules and the kill rule there.
- Setup: `npm ci`, then `npm run data:ensure` (fixture data bundles, `docs/notes/B2.md`).
- Runs next to HV-1 (owns `actions.ts`, `history/`, `logger/`), HV-2 (owns `routines/`, `logger/ExerciseSlotCard.tsx`
  and the new `components/RestPresetControl.tsx`) and UI-theme (owns `ui/`, the tokens, `index.html`, `app/` and
  settings). Don't touch their files.
- Area: new files in `apps/web/src/features/training/components/`, plus `exercises/ExercisesPage.tsx` and
  `exercises/ExerciseDetailView.tsx`.
- Source: Kavin's decision of 2026-12-08: the UI refresh uses direction 2, Graphite Grid, with a lavender accent, and
  "yes to the about 14 movement-pattern glyphs drawn for the app on the exercise cards" (PRD PL-9, ADR-0002 amendment
  of 2026-12-08). His v1.1 pick 15 (exercise how-to images, the drawn option) later builds on the same style.

## Amendment (Kavin, 2026-12-08 04:09–04:13): quality bar
This section wins over the rest of the spec where they differ.
- **Grid and stroke:** Lucide's, as in the app's icons (lucide-react): a 24 × 24 `viewBox`, a 2 px stroke at 24 px,
  round caps and joins, a 2 px corner radius on rectangles, at least 1 px of padding, at least 2 px between separate
  elements, coordinates on whole or half units. This replaces the 32 × 32 `viewBox` and the 1.8 stroke under Read and
  Tests, and the unit test checks `viewBox="0 0 24 24"` instead. Another grid is allowed only if the figures cannot
  read at 24 px with a 2 px stroke, proven by a side-by-side image with Lucide icons and explained in the note.
- **Figures:** one canon for every glyph (head size, torso and limb lengths, upper arm about equal to forearm and
  thigh about equal to shin), joint angles plausible for each movement and taken from real movement references, drawn
  and never traced; the same scale, facing, ground line and moment of the movement in every glyph, and each piece of
  equipment drawn one way everywhere.
- **Clean geometry:** no stray nodes, tiny segments or wobbly paths. A unit test audits every glyph: no repeated
  consecutive points, no segment shorter than 0.5 units, every coordinate inside the padded canvas and on the
  half-unit grid, and the body within the byte limit.
- **Readability:** each glyph reads as its movement without its label at 20, 24 and 34 px in discs of 32, 40 and 56
  px, in today's dark theme, in the graphite-lavender light and dark values and in increased contrast; the set looks
  like one family made for Castiron, not clip art or generic stick figures.
- **Contact sheets** (besides deliverable 5): `contact-sheet-1x.png` and `contact-sheet-2x.png` (every glyph at its
  real sizes in its discs, light and dark side by side, labelled) and a strip with Lucide icons from the app at the
  same sizes, rendered with Playwright without third-party requests. The gemini-4-neon reviewer compares the glyphs at
  1x and 2x and rejects any that look generic; the coordinator sends the sheets to Kavin, and the branch merges only
  after his OK.

## Goal
Every exercise, catalog or custom, gets a small original line drawing of its movement pattern, so lists and cards
are quicker to scan. Hevy shows exercise thumbnails; Castiron draws its own. Build the glyph set, the mapping and a
reusable disc component, and use them in the exercise library now. The UI refresh (`UI-refresh` in
`docs/TASKS.md`) puts them on the logger cards, routines and the add-exercise sheet later.

## Read
- `docs/notes/UI-directions.md`: section "2. Icons & Exercise Illustration Strategy", the "Exercise cards" bullet of
  Direction 2 (a theme-matched 40 px circular glyph on a raised disc with a 1 px border) and "Lavender revision".
- `git show origin/Kav1n/ui-directions:design-directions/logger.html`: the three original mock glyphs (horizontal
  barbell press, overhead barbell press, cable lateral raise; `<span class="ex-thumb">`). Match their style: a
  32×32 `viewBox`, `fill="none"`, `stroke="currentColor"`, stroke width 1.8, round caps and joins, geometric line
  art, a small circle for a head.
- The picked look: `logger-light.png` and `logger-dark.png` (the disc in each exercise card header) in
  `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/.shots/directions/graphite-lavender/`.
- Code: `packages/core/src/schema/common.ts` (`MOVEMENT_PATTERNS`, `MUSCLES`, `TRACKING_MODES`);
  `apps/web/src/features/training/data.ts` (`ExerciseRecord`: catalog rows carry `movementPattern`, custom exercises
  have `movementPattern: null` and their own primary muscles); `exercises/ExercisesPage.tsx` (list rows);
  `exercises/ExerciseDetailView.tsx` (header); `components/MuscleMap.tsx` and its tests (an existing drawn SVG, for
  conventions); `docs/design/tokens.md` and `components.md` (today's token names; UI-theme changes their values,
  not their names).

## Deliverables
1. **Glyph set** (`apps/web/src/features/training/components/movementGlyphs.ts`): original drawings, one per id, at
   most 17 ids: `squat`, `hinge`, `lunge`, `horizontalPush`, `verticalPush`, `horizontalPull`, `verticalPull`,
   `carry`, `core`, `conditioning`, `mobility`, `curl` (elbow flexion), `extension` (elbow extension), `raise`
   (lateral raise or fly), `legIsolation` (knee extension or curl, hip abduction or adduction), optionally
   `calfRaise`, and `generic` (a neutral fallback such as a plate or a dumbbell). Each shows the movement rather than
   a particular machine, reads clearly at 24 px and at 40 px, and has an SVG body of at most 600 bytes. Draw them
   yourself: do not copy or trace any icon set, Hevy's thumbnails, free-exercise-db photos or any other image. They
   are licensed with the app (AGPL-3.0-only).
2. **Mapping** `movementGlyphFor(exercise: Pick<ExerciseRecord, 'movementPattern' | 'primaryMuscles' |
   'trackingMode'>): MovementGlyphId`, pure and deterministic, with a `switch` over `MovementPattern` that the
   compiler checks for exhaustiveness:
   - each compound pattern, `carry`, `core`, `conditioning` and `mobility` → its own glyph;
   - `isolationUpper` → by the first primary muscle: biceps or forearms → `curl`; triceps → `extension`; any other →
     `raise`;
   - `isolationLower` → calves → `calfRaise` (or `legIsolation` if you draw no calf glyph); any other →
     `legIsolation`;
   - `movementPattern: null` (custom exercises): `trackingMode` `distanceTime` → `conditioning`; otherwise by the
     first primary muscle: quadriceps → `squat`; glutes, hamstrings or lower back → `hinge`; chest →
     `horizontalPush`; shoulders → `verticalPush`; lats → `verticalPull`; middle back or traps → `horizontalPull`;
     biceps or forearms → `curl`; triceps → `extension`; abdominals → `core`; calves → `calfRaise` or
     `legIsolation`; abductors or adductors → `legIsolation`; neck or no muscle → `generic`.
   Record any change to this table, and why, in your note.
3. **Components** (`apps/web/src/features/training/components/MovementGlyph.tsx`):
   - `MovementGlyph({ glyph, size = 24, className })`: the bare SVG with `aria-hidden="true"`, `focusable="false"`,
     no `<title>`, and `data-glyph={glyph}`; colour comes only from `currentColor`.
   - `ExerciseGlyphBadge({ exercise, size = 40 })`: the glyph centred in a round disc as in the picked look
     (`rounded-full`, a 1 px `border-line-subtle` border, `bg-surface-raised` or the closest token today), the glyph
     in `text-fg-muted` or `text-fg`, whichever reaches at least 3:1 against the disc in today's theme and its
     increased-contrast mode (record the ratios). Sizes 32, 40 and 56. Decorative: the row's text names the
     exercise.
   - Use today's token names only: no new colours and no hex values. UI-theme gives the tokens their light and dark
     lavender values, and the badge follows.
4. **Wiring:** a 40 px badge at the start of each row of the exercise library list (`ExercisesPage.tsx`) and a 56 px
   badge beside the name in the exercise detail header (`ExerciseDetailView.tsx`, which also serves the desktop
   split pane and `/train/exercises/$id`). Keep rows at least 44 px tall and the text truncation working at 320 px
   wide, and do not move or rename anything existing tests select. Not in this task: the logger cards, routines,
   programs, history, Today and the add-exercise sheet (the UI refresh wires those).
5. **Contact sheet** in `.shots/UI-glyphs/` (gitignored, not committed): every glyph at 24, 40 and 56 px on today's
   dark theme and on the graphite-lavender light and dark surfaces (values from `git show
   origin/Kav1n/ui-directions:apps/web/public/design-directions/graphite-lavender.css`; a throwaway page under
   `.shots/` is fine), each labelled with its id and the patterns and muscles that map to it; plus the library list
   and the detail page at 390×844 and 1440×900.
6. **Licence record:** one row in `docs/DATA_LICENSES.md`: the movement glyphs are original artwork made for
   Castiron in this task, licensed with the app under AGPL-3.0-only, with no third-party source.

## Tests
Everything in `_feature-common.md`, except as below, plus:
- **Unit (Vitest):** every `MovementPattern`, and every `Muscle` with `movementPattern: null`, maps to a glyph id that
  has a drawing; each rule of the table above; every exercise in the fixture catalog (the bundle `npm run
  data:ensure` builds, through its `manifest.json`, or the catalog helper the training tests already use) maps to a
  glyph other than `generic`; every glyph's markup has `viewBox="0 0 32 32"`, `fill="none"`,
  `stroke="currentColor"`, no colour literal (`#`, `rgb(`, `hsl(`) and at most 600 bytes; `MovementGlyph` renders
  `aria-hidden="true"` and `focusable="false"`.
- **Integration (Vitest + Testing Library):** the library list shows one badge per visible row, and the detail header
  shows the badge for a catalog exercise and for a custom one.
- **E2E:** one added test in `e2e/training-library-gyms.spec.ts` (or a new `e2e/training-glyphs.spec.ts`): the
  library shows a glyph in each row and in the detail header at 390×844 and 1440×900, and `expectNoAxeViolations`
  passes there. Run that spec on desktop-chromium and on iphone-webkit (WebKit under `nice -n 10`), and
  `e2e/progress-exercise.spec.ts` on desktop-chromium.
- **Do not run `npm run ci`, full E2E or coverage runs.** Targeted checks only, as `AGENTS.md` says: `npx prettier
  --check` on your files, `npm run lint:changed`, `npm run typecheck`, the Vitest files you touch or add, `npm run
  build` then `npm run check:bundle`, and single E2E spec files with `--workers=1`, each under `timeout`. The
  coordinator's batch CI runs everything at the merge gate.
- **Bundle:** the initial-route gzip may grow by at most 0.05 KB over your base (measure the base first; 185.01 KB at
  `d65b64a`). The glyphs load only with the lazy training routes; report the growth of the training-route chunk
  (aim for at most 3 KB gzip for the whole set).

## Allowed paths
- New files in `apps/web/src/features/training/components/` (`movementGlyphs.ts`, `MovementGlyph.tsx` and their
  tests).
- Small edits, each listed in `docs/notes/UI-glyphs.md`, to `exercises/ExercisesPage.tsx` and
  `exercises/ExerciseDetailView.tsx`, and to the existing tests of those two screens where a test needs to see the
  badge.
- `e2e/training-library-gyms.spec.ts` (one added test) or a new `e2e/training-glyphs.spec.ts`.
- `docs/DATA_LICENSES.md` (one row), `docs/notes/UI-glyphs.md`, and the shared files in
  `docs/task-specs/_feature-common.md`.
- Not allowed: `packages/core`, `ui/`, `app/`, `db/`, `apps/web/index.html`, `logger/`, `routines/`, `history/`,
  `programs/`, `actions.ts`, `components/RestPresetControl.tsx`, root configs, `package.json` /
  `package-lock.json`.

## Done
The glyphs, the mapping, the components and the wiring are built and tested; the targeted checks pass; the contact
sheet and the screenshots are in `.shots/UI-glyphs/`; `docs/notes/UI-glyphs.md` (outcome, files changed, commands run
with results, the final mapping table, the contrast ratios, decisions and why, bundle before and after, open issues,
follow-ups for the UI refresh) is committed and pushed. Then send worker_done with the commit hash, the checks and
their results, the bundle figures and the contact-sheet path.
