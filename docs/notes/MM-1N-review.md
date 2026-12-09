# MM-1N review (task_92ad76cf255f)

- Reviewed: `Kav1n/mm-1n` at 0c242d3590e8b1582392b82b661777ed4e8fc32b (gemini-4-neon), 4 commits on 8a02a8b:
  af670d5 (stage-only boundary, volume comment), 80d3578 (E2E F1 and N2), f8431ae (contrast N1), 0c242d3 (F2, note).
- Answers: F1 and F2 of `docs/notes/FIX-K85-K86-review.md`, N1 and N2 of `docs/notes/MM-1-recheck.md`, and the
  `VolumePreviewPanel.tsx` comment from `MM-1.md`. Author's note: `docs/notes/MM-1N.md`.
- Reviewer: Claude Opus, worktree `ui-muscles-review`, branch `Kav1n/mm-1n-review`, port 4956.

## Verdict

**PASS WITH NITS: 0 blocking, 0 major, 0 minor, 2 nits.** Mergeable as is; both nits are optional doc fixes.

- F1 is fixed the preferred way: `ChunkCardBoundary` now wraps only the SVG stage inside `[data-muscle-map-stage]`
  and the legend renders in both states. Every case of my F1 table now moves 0.00 px on Try again, in light and dark,
  on desktop Chromium and desktop WebKit; Try again stays a real 44 px `BUTTON` outside `role="img"`.
- The new E2E cases fail on 8a02a8b's `MuscleMap.tsx` and pass on the tip. N1 and N2 are done, the volume comment
  is the only change in `VolumePreviewPanel.tsx`, and the branch still merges cleanly with the batch-16 branches.

## Findings

- **n1 (nit): `FIX-K85-K86.md` changes words, not only wrapping, while the note says "wrapping only".**
  `docs/notes/MM-1N.md:59` says "wrapped the 7 lines over 120 chars (wrapping only)" (`:17` says
  "Wrapped/shortened", which is accurate). `git diff --word-diff 8a02a8b HEAD -- docs/notes/FIX-K85-K86.md` shows
  the table header shortened ("Before" → "Pre", "After" → "Post", "delta" → "Δ", "(px)" dropped),
  `npx playwright` → `playwright` in the three fail-before command lines, and the project names
  (`desktop-chromium`) → (chromium), (`iphone-webkit`) → (webkit). The meaning is kept, but the commands are no
  longer copy-paste runnable as written (no `npx`) and the project names are no longer the real Playwright project
  names. Fix (optional): restore `npx` and the project names and break the lines elsewhere, or correct `:59`.
- **n2 (nit): stale comment `apps/web/src/features/training/components/MuscleMap.tsx:53-54`.** It still says the
  `ChunkCardBoundary` goes "around the whole figure"; after af670d5 it wraps only the SVG stage and the legend is
  outside. Line 54 is also 149 characters (it was already that long at 8a02a8b, so not counted against this branch
  beyond the stale wording). Fix (optional): "around the SVG stage (the legend stays outside)" and rewrap.

## 1. Scope

- `git diff --stat 8a02a8b HEAD`: 10 files, +386/-123, exactly the allowed list.
- `MuscleMap.tsx`: `muscleMapReservedMinHeight` (the hand-derived legend formula) and the outer wrapper are gone;
  `MUSCLE_MAP_STAGE_MIN_HEIGHT = calc(<SVG height> + 1.5rem)` (`:68`) covers SVG, gap and Front/Back caption. The
  boundary sits inside `[data-muscle-map-stage]` (`:162-182`) and wraps a new `div` with `role`/`aria-label`
  (`:168`); the legend (`:184-238`) is outside. No other importer of the removed export (`grep` on `apps`, `e2e`).
- `VolumePreviewPanel.tsx`: one comment line (`:6`). `muscle-colours.spec.ts`: the calendar query only (`:304-305`).
- `tokens.md`: the four ramp rows (`:111-114`) gain `(D 1.38, DHC 1.43)` in the Min column; no ratio or token value
  changed.
- `FIX-K85-K86.md`: wrapping plus word changes (n1 below).

## 2. F1 measurements (probe `e2e/_mr-probe.spec.ts`, deleted; next element below the map, document coordinates)

- Method: block the `MuscleMapCanvas` chunk, wait for the failure card, measure light then dark, allow the chunk,
  click Try again, measure dark then light. 200% text is `html { font-size: 200% }` set on `DOMContentLoaded`, as in
  my FIX-K85-K86 review. Next element = first following sibling of the map root or its ancestors.
- desktop-chromium (load 40.23) and desktop-webkit (load 47.89), identical; shift of the next element, light / dark:
  - routine editor heat, 390, 200%: 0.00 / 0.00 (was +44.00); next `UL` 3547.6 → 3547.6 px;
  - routine editor heat, 1440, 200%: 0.00 / 0.00 inside the volume pane (was +44.00). The whole sticky
    `aside` (`SplitPane.tsx:49`, `lg:sticky lg:top-6`) sits 241.81 px (WebKit 242.81) lower in page coordinates after
    the click scrolls the page, but the map root, stage (1061 px), legend and the root-to-list offset (482.4 px) are
    unchanged, so nothing moves relative to its container;
  - Bench Press roles, 390, 200%: 0.00 / 0.00 (was +54.00);
  - Barbell Deadlift roles, 390, 100%: 0.00 / 0.00 (was +48.00); next `DL` 654.9 → 654.9 px;
  - Barbell Deadlift roles, 390, 200%: 0.00 / 0.00 (was +234.00), legend 330 px tall in both states;
  - Barbell Deadlift roles, 1440, 200%: 0.00 / 0.00 (was +96.00);
  - extra: heat 390 100% and Bench 1440 100%: 0.00 / 0.00.
- Stage height failure card vs figure: 0.00 px difference in every case above.
- Try again: a `BUTTON`, 44 px high (84 or 168 px wide), `closest('[role="img"]')` null, in every case.
- Edge case beyond my table, 320x568 with 200% text: Deadlift, heat and Bench at
  320x568 with 200% text on desktop-chromium (load 58.14): 0.00 / 0.00 for all three, stage difference 0.00,
  Deadlift legend 372 px in both states, Try again 44 px high and 168 px wide, so the `calc(SVG + 1.5rem)` minimum
  holds the message plus the button even at the narrowest width. Deadlift 320/200% on desktop-webkit: the same.
- Break and revert:
  - `git show 8a02a8b:…/MuscleMap.tsx > …/MuscleMap.tsx`, build rc 0, `chunk-unload.spec.ts -g "MM-1N F1|keeps the
    editor"` desktop-chromium: 3 failed (load 63.12): Deadlift 100% `Received: 48`, routine heat 200%
    `Received: 44`, and the tightened K57-M1 case `Received: 30`.
  - `git checkout HEAD --` the file, `git diff HEAD` 0 lines, build rc 0, whole `chunk-unload.spec.ts` on
    desktop-chromium: 5 passed, 1 skipped (load 55.04).
- `e2e/chunk-unload.spec.ts`: the Deadlift case measures `main dl`, which the probe confirmed is the element right
  below the map (`dlAfterMap=true`, same top); the heat cases measure the volume list relative to its parent, which
  the sticky pane does not affect.

## 3. Semantics

- Exercise page (Bench Press, 390, desktop-chromium `ariaSnapshot`):
  - `img "Muscle map. Primary muscles: Chest. Secondary muscles: Shoulders, Triceps."` (figures Front and Back inside),
    then `text: "Primary: Chest Secondary: Shoulders, Triceps"`. The root `[data-ui="muscle-map"]` has no role now.
- Routine editor (heat): `img "Muscle activity map: Chest 13%, Shoulders 6%, Triceps 6%."`; the heat key is
  `aria-hidden`, so nothing is read twice there.
- Failure state (exercise page): `status` with "Couldn't load the muscle map." and `button "Try again"`, then the
  legend text. Try again is outside any `role="img"` (also asserted in `MuscleMap.retry.test.tsx:64-66`).
- Read twice in roles mode: yes, the muscle names come once in the image label and once in the legend text. I find it
  acceptable and on balance better: the legend is visible text that screen-reader and voice-control users can now
  reach (inside `role="img"` it was hidden), and in the failure state it is the only description of the muscles left.
  Optional polish, not counted: shorten the image label to "Muscle map, front and back" when the roles legend is
  shown.
- axe: `a11y/axe.spec.ts -g "loaded routines, programs, and exercises"` (routine editor and exercise detail, light and
  dark): 1 passed (load 60.91). `chunk-unload` K57-M1 runs axe after Try again: passed.
- Test queries on `[data-ui="muscle-map"]` expecting `role` or `aria-label` on the root: none on this branch,
  `origin/Kav1n/nav-d-exercise-links` (9d669ca) or `origin/Kav1n/b16-train` (0c43ebb). The only root query is
  `e2e/theme.spec.ts:506` (`closest(...)` to skip map internals), which still matches. Role queries use
  `getByRole('img', { name })` (`training-ui.test.tsx:170`, `CustomExerciseEditor.test.tsx:146`), which still work.

## 4. N1 and N2

- N1: `node docs/design/tools/contrast.mjs` rc 0; it prints `1.5:1 (D 1.38, DHC 1.43)` for the four ramp steps
  (`darkMin`/`darkHcMin` at `contrast.mjs:500-528`). All 104 non-blank output lines equal `tokens.md:33-139`
  (0 mismatches; tokens.md only adds the blank line between the two tables, as before).
  `tokens.contrast.test.ts` is unchanged and passes.
- N2: the query now takes the `svg[role="img"]` in the parent of `[data-testid="calendar-summary"]`
  (`muscle-colours.spec.ts:304-305`). NAV-D's `CalendarCard.tsx` diff (path
  `apps/web/src/features/progress/overview/CalendarCard.tsx`) touches only imports and the recent-PR list and
  skeleton (links, row classes); the summary `p` and the calendar `svg` stay siblings (`:131`, `:134` on NAV-D).
  So the query does not depend on NAV-D.

## 5. Bundle

- `npm run check:bundle` at the tip: rc 0, initial route TOTAL raw 555.86 KB, gzip 187.76 KB, PASS (12.24 KB
  headroom). The same at 8a02a8b (old `MuscleMap.tsx` swapped in, built, measured, then restored): 187.76 KB.
- Lazy chunks, raw / gzip -9 (`data-muscle-legend` present?):
  - `MuscleMap-*.js`: 4512 / 1777 at 8a02a8b → 4257 / 1680 at the tip (legend yes in both; the removed min-height
    formula makes it 97 B gzip smaller).
  - `MuscleMap-*.css`: 1665 / 362 in both. `MuscleMapCanvas-*.js`: 37435 / 15982 in both (no legend).
    `MuscleMapCanvas-*.css`: 2140 / 536 in both.
- So the legend did not move into or out of the canvas chunk; it renders from the `MuscleMap` chunk, which is why it
  shows while the canvas chunk is failing. `MuscleMap-*.js` is itself lazy, not in the initial route.

## 6. Fit

- `git merge-tree --write-tree --name-only HEAD origin/Kav1n/<branch>`: rc 0, no conflicts with nav-d-exercise-links
  (9d669ca), b16-train (0c43ebb), nav-a-headers (b26d350) and nav-b-back (b03065d). No change since 09:37.

## 7. Runs (Playwright `nice -n 10 --workers=1 --retries=0 --trace=off`, one spec file each)

- `npm run build`: rc 0 (load 38.85).
- `chunk-unload.spec.ts` desktop-chromium: 5 passed, 0 failed, 1 skipped (K57 unload race is WebKit-only), 51.3 s
  (load 55.04).
- `chunk-unload.spec.ts` iphone-webkit: 6 passed, 0 failed, 0 skipped, 1.4 m (load 54.82).
- `muscle-map.spec.ts` desktop-chromium: 3 passed, 0 failed, 0 skipped, 21.4 s (load 69.90).
- `muscle-colours.spec.ts` desktop-chromium: 3 passed, 0 failed, 0 skipped, 45.7 s (load 73.17).
- `training-routines.spec.ts` desktop-chromium: 6 passed, 0 failed, 0 skipped, 58.6 s (load 70.33).
- `a11y/axe.spec.ts -g "loaded routines, programs, and exercises"` desktop-chromium: 1 passed, 43.3 s (load 60.91).
- Vitest `--maxWorkers=2` on `MuscleMap.test.tsx`, `MuscleMap.retry.test.tsx`, `tokens.contrast.test.ts`:
  3 files, 15 passed, 0 failed (load 48.32).
- `npm run typecheck`: rc 0 (load 58.97).
- `LINT_BASE=8a02a8b npm run lint:changed`: 7 changed files linted, rc 0, no warnings (load 66.38).
- Probes: shift desktop-chromium 8 passed (load 40.23), desktop-webkit 8 passed (load 47.89), aria 1 passed
  (load 44.70), 320/200% desktop-chromium 3 passed (load 58.14), desktop-webkit heat 1440/200% and Deadlift 320/200%
  2 passed (load 53.99; the WebKit heat 1440 chain is the same sticky-pane artifact as on Chromium).

## 8. Pictures (`ui-muscles/.shots/MM-1N/index.html`, 4 composites, none missing)

- `compare/deadlift-390-100.png`: shows the claim clearly. Before, the card is shorter than figure plus legend and
  the cards below jump; after, the legend is visible under the failure card and figure, legend and "Equipment" tiles
  sit at the same height in the failed and restored frames, light and dark.
- `compare/routine-390-200.png`: after, the card and the heat key stay where the restored figure and key are; a
  "Saved Probe Routine" toast covers the key in three frames, so the key is only partly visible.
- `compare/deadlift-390-200.png`: the "after fail" frame is scrolled so the legend is below the fold, and the
  "after restored" frame is scrolled to the figure, so the pair does not show the 0 px or the kept legend by itself;
  the measurements above do.
- `compare/loaded-1440.png`: loaded figures before and after look identical; the only pixel difference (md5 79136e…
  vs 9c6e8b…) is the "Saved Probe Routine" toast in the before routine frame.
- `before/` and `after/` restored and Deadlift-1440 frames are byte-identical (same md5), as expected for an
  unchanged loaded figure.

## Seen, not counted

- The image's children (figures "Front" and "Back") appear in Playwright's aria snapshot inside `role="img"`; that was
  the same at 8a02a8b.
- The author's note (`MM-1N.md:29-45`) also records an axe fix on a separate branch (`Kav1n/b15b-axe286`, 85114dd);
  it is not part of this branch and not reviewed here.

## What is left

- Nothing blocks merging `Kav1n/mm-1n` at 0c242d3590e8b1582392b82b661777ed4e8fc32b.
- Optional follow-up, one small doc commit: n1 (restore `npx` and the project names in `FIX-K85-K86.md`, or
  correct `MM-1N.md:59`) and n2 (update the `MuscleMap.tsx:53-54` comment).
- Optional polish, not counted: a shorter image label in roles mode so the muscle names are not read twice.
- The axe fix on `Kav1n/b15b-axe286` (85114dd) needs its own review if it is to be merged.
