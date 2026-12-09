# NAV-D review: one tap to exercise history (P5) and P2 back links

- **Reviewed:** `Kav1n/nav-d-exercise-links` at `997d8f0` (base `582e214292e6586f9e927fa4d635e3cc668b6c2a`), commits
  `eda9854` feat, `da8023f` tests, `997d8f0` note. Author: gemini-4-neon.
- **Reviewer:** Claude Opus, worktree `ui-muscles-review`, branch `Kav1n/nav-d-review`, 2026-12-09 07:41-08:45 UTC.
- **Verdict: FAIL** (blocking 0, major 1, minor 1, nit 4). One short fix round: guard the program editor's new links
  the way the routine editor's are guarded, and test it. Everything else in P5 slices 1 and 2 and the P2 back links
  works as specified, measured on desktop-chromium and iphone-webkit.

## Findings

### M1 (major): the new program-day links drop unsaved program edits without asking

- **Where:** `apps/web/src/features/training/programs/ProgramDetailPage.tsx:86-122` (`ProgramDayExerciseLinks`), used
  in the saved-program rows (`:789-850`) and the template preview (`:765`). The page is an always-open editor
  (`routineIds` state `:257`, name, schedule, start date, deload; Save at `:913`) with no dirty state and no guard.
- **Measured** (probe, desktop-chromium and iphone-webkit, same result): on `/train/programs/<id>` tap Move Lower A
  up, Move Lower A down, Remove Lower A (rows `[Upper A]`), then tap "Barbell Bench Press". The app opens
  `/train/exercises/fx%3ABarbell_Bench_Press_-_Medium_Grip` at once with no dialog (`alertdialog` count 0).
  Browser Back shows the saved rows `[Upper A, Lower A]`: the edits are gone.
- **Why it matters:** the links sit right under the Move up, Move down and Remove buttons, so a user who is
  rearranging a program is one slip away from losing the work. The routine editor in the same task got a guard
  (`RoutineEditorView.tsx:877-891`, dialog `:1495-1531`); the note's decision 2 and its test only cover routines.
  NAV-1 P5 adds new ways out of the page, and they must not cost the user edits.
- **Suggested fix:** give `ProgramDetailPage` a `dirty` flag (set by every form setter, or compare the form with
  `existing` / the template defaults) and reuse the routine editor's pattern: in the link's `onClick`, when dirty and a
  plain primary click (no modifier keys), `preventDefault()` and open the same `AlertDialog` ("Discard unsaved
  changes?", Keep editing / Discard changes, Discard navigates to the exercise). Add an E2E step to
  `nav-exercise-links.spec.ts`: reorder, tap a name, Keep editing keeps the order, Discard opens the exercise.
- **Related, older:** Cancel (`:901-907`) and the header back link also leave without a guard; that predates NAV-D.
  The same flag can cover them, or log it as a follow-up.

### m1 (minor): the new spec misses the risky paths

- `e2e/nav-exercise-links.spec.ts:225-248` tests the routine guard by pointer only. Keyboard Enter on a dirty
  routine (which works, see 2a) is untested, and so is the program-editor case of M1.
- The program test (`:251-291`) does not check that Move up, Move down and Remove still work in the reshaped row
  (they do, measured; `training-programs.spec.ts` passes too, but it does not touch the new row layout).
- The Progress test (`:293-332`) does not check that the Progress tab stays `aria-current="page"` after the tap
  (it does, measured).
- **Fix:** add the M1 test, one keyboard step to the routine guard test, and one `aria-current` check.

### n1 (nit): note format

- `docs/notes/NAV-D.md` has 40 added lines over 120 characters (tables, Outcome and Decisions bullets, Commands
  table); the AGENTS rule is at most 120. Line 4 gives the base as `582e214292e6586f927fa4d635e3cc668b6c2a`, which
  drops "9e" (38 characters). Turn the tables into bullet lists and fix the SHA.

### n2 (nit): `COPY.overview.prLine` is now dead

- `apps/web/src/features/progress/copy.ts:423` has no caller left after `CalendarCard.tsx` stopped using it
  (`grep -rn prLine apps/web/src` finds only the definition). Remove it, or keep it on purpose and say so.

### n3 (nit): the program-day separator starts a line when the list wraps

- `ProgramDetailPage.tsx:110-114` puts the "·" before each link inside the same `li`, so a wrapped line begins
  with a lone dot (author's `after/program__390-light-100.png`: "· Standing Military Press"). Put the dot after the
  link of the previous item (it then trails the line) or drop it and rely on the gap.

### n4 (nit): one picture pair shows nothing

- `.shots/NAV-D/before/exercise__320-dark-200.png` and `after/exercise__320-dark-200.png` are byte-identical (md5
  `4e5565c3…`): both show the top of the page (title and aliases), so slice 2 at 320 with 200% text is not shown.
  Re-capture scrolled to the first card.

## Answers

### 1. State and scope

- `Kav1n/nav-d-review` created from `origin/Kav1n/nav-d-exercise-links` = `997d8f0`.
- `git diff --stat 582e214 997d8f0`: exactly the 10 files the note lists, +857/-89. Nothing out of scope.
  `package-lock.json` unchanged. `npm run build` rc 0 (load 27.1).

### 2a. Routine editor (`RoutineEditorView.tsx:871-896`)

- Each `h3` holds a number span and one `Link`; interactive elements per `h3`: `[1, 1]`; `button a`, `a button`,
  `a a` on the page: 0. Move up, Move down, Swap and Remove stay in their own group (`:899+`), not in the link.
- Link boxes at 390: 139x44 and 164x44 (chromium), 139x44 and 163x44 (webkit); `text-decoration-line: underline`
  (cue is not colour alone; text colour is `fg`). Focus by Tab (11 presses from the page): `:focus-visible`, ring
  `0 0 0 2px rgb(96, 70, 184)`. At 320x568 with 200% text the names wrap by word (no split words), min height 74.
- Guard by pointer: the spec's routine test covers it (Keep editing keeps "Upper A (unsaved)", Discard opens the
  exercise). Guard by keyboard (probe, both projects): Enter on the dirty link opens "Discard unsaved changes?" with
  focus in the dialog; Escape closes it, keeps the edit and returns focus to the link; Keep editing by Enter keeps the
  edit; Discard changes by Enter opens `/train/exercises/<id>`. A keyboard reorder (Move down) also makes the link ask.
  Clean state: the link opens at once (spec). Modifier and middle clicks skip the guard and open a new tab (code).
- No `useBlocker` in the routine pages (only `RecoveryKitStep.tsx`), so nothing double-guards or bypasses this.
- Drag to reorder: the link has `draggable={false}` and the `section` keeps `draggable`/`onDragStart`/`onDrop`
  (`:838-854`), so a drag from the name still starts on the section. Playwright could not prove it either way:
  `page.dragAndDrop` and a stepped mouse drag from the grip left the order unchanged on the tip **and** on 582e214's
  `RoutineEditorView.tsx` (the HTML5 drag does not fire under automation here), so this is no regression; a real
  pointer check belongs in the real-device checklist. Keyboard reorder works (`[Row, Bench]` after Move down).
- Back from the exercise page today: the header link is "Back to Exercises" → `/train/exercises` (webkit probe;
  `ExerciseDetailPage.tsx:47-51`). Browser Back returns to the routine, with the discarded edit gone ("Upper A").
  NAV-B owns the Back target.

### 2b. Program day lists (`ProgramDetailPage.tsx`)

- Saved program and the `upperLower4` preview both render `ul[aria-label="<day> exercises"]` of links: 44 px high,
  underlined, accent text, no nested controls (`button a` etc.: 0).
- Move up, Move down and Remove still work in the reshaped row: `[Upper A, Lower A]` → up `[Lower A, Upper A]` →
  down `[Upper A, Lower A]` → remove `[Upper A]` (both projects). Row height 100 px at 390 (was one 52 px row).
- 320x568 with 200% text: no horizontal overflow; routine 2 links, program 4, `ppl6` preview 30; the only word
  across two lines is "Bent-Over", broken at its hyphen, which is normal wrapping. `[overflow-wrap:anywhere]` never
  split a word mid-letters in these lists.
- Rest of the 187-line diff: the label row moved into an inner `div.flex.min-h-[44px]` with the same three
  IconButtons and handlers (re-indented, unchanged), links below in `div.pr-2`, the preview's joined text replaced
  by the component, and both headers' `backLink` got `ariaLabel` and `showLabel`. Nothing else changed.
- Density: a 5-6 exercise day in the preview takes 88-132 px at 390 because every name gets a 44 px line; fine for
  touch, a little loose to read (author's `after/program__390-light-100.png`).

### 2c. Progress recent PRs (`CalendarCard.tsx:291-307`)

- Tap opens `/progress/exercise/fx%3ABarbell_Bench_Press_-_Medium_Grip` at 390 and 1440; the only visible
  `aria-current="page"` is "Progress".
- Layout shift: skeleton and loaded rows are both 44 px at 390 and 1440. The phone skeleton always shows 3 rows
  (132 px) and the seed has 2 PRs (88 px), a 44 px shrink that predates NAV-D (row count logic unchanged). At 320
  with 200% text loaded rows wrap to 128 and 168 px while a skeleton row stays one line; the skeleton is on screen
  for under one frame on chromium (not seen at 1440), so I do not count it as a finding.

### 2d. Exercise page (`ExerciseDetailView.tsx`)

- Order at 390, 1024 and 1440 (Barbell Deadlift): h1 title, h2 History & PRs, h2 Muscles & setup, h2 Instructions,
  h2 Exercise preferences, top to bottom in one column (History at y 170 / 198 / 198). One `main`, four labelled
  sections in the same order. The diff only moves the Card and rewrites the doc comment.

### 2e. P2 back links

- `/train/programs` "Train" → `/train`, `/train/programs/<id>` and `/train/programs/<missing>` "Programs" →
  `/train/programs`, `/train/routines/<id>` "Routines" → `/train/routines`; accessible names "Back to <parent>";
  44 px high, 75-104 px wide at 390, 149-208 px at 320 with 200% text.
- 320x568 with 200% text, light and dark (body `rgb(243, 245, 248)` / `rgb(14, 17, 22)`): header overflow 0,
  document overflow 0, h1 not clipped. The sticky header grows to 154-247 px of the 568 px viewport (programs 247,
  program 207, routine 200, missing 154); that is the visible label P2 asks for, noted for the real-device check.
- Not-found program: exactly one h1 "Program", then h2 "Program not found"; the main's accessibility tree reads link
  "Back to Programs", heading "Program" level 1, heading "Program not found" level 2, the paragraph, button "Back to
  programs". The EmptyState button and the header link do the same thing with nearly the same name (older).

### 2f. Tap counts (probe; from Today)

- Search: Train → Exercises → type → row = 3 + typing; History & PRs top at 170 of 844 (iphone-webkit) and 198 of
  900 (desktop-chromium 1440): no scroll. Matches the note.
- Progress PR row: Progress → row = 2; the row sits at y 1594 of 844 (phone) and 1392 of 900 (1440): 2 + scroll at
  both widths. Matches.
- Routine, phone: Train → Routines → Upper A → Bench Press = 4 (webkit and chromium). Desktop 1440: Train → hub's
  Upper A → Bench Press = 3. Program, desktop 1440: Train → Active Program card Edit → Bench Press = 3; through the
  list (chromium, default size) Train → Programs → program → Bench Press = 4. Matches the note's 4 / 3. The webkit
  run of the program-list path read the list before it rendered, so the phone program path is counted from chromium.
- From an open routine or program page: 1 tap. Matches.

### 2g. Tests

- The five E2E tests check behaviour: the URL and h1 of the page that opens, the guard dialog and both of its
  choices, the card order in the DOM and on screen at 390 and 1440, href, accessible name, 44 px and fit at 320 with
  200%. Focus is checked only as "Enter works"; no focus-ring assertion (see m1 for the gaps).
- Fragile locators: `getByRole('list', { name: /exercises$/i }).first().getByRole('link').first()` (`:273-277`)
  depends on the first template day; acceptable. Exercise names and "Back to <parent>" are not text NAV-B or NAV-C
  change as far as their specs say; the exercise page's own back link (NAV-B) is not asserted.
- Long test titles at `:192`, `:251`, `:293`, `:370` exceed 120 characters (prettier keeps them; 3 such lines).
- Unit tests: `OverviewPage.test.tsx` now asserts both PR links and their hrefs (sound). The `[NAV-D]` test in
  `b6b1-integration.test.tsx` adds a `/train/exercises/$id` route and checks card order, routine and program links,
  the Keep editing path and all four back links in one long test; sound, though Discard is not exercised there.

## Break-and-revert (desktop-chromium, tree restored to `997d8f0` after each, `git diff HEAD` empty, rebuilt)

- Slice 1, 582e214's `RoutineEditorView.tsx`: the routine test fails (1 failed, "element(s) not found" for the
  link). Restored: passes (step 5 run, 5/5). Load 44.8.
- Slice 2, 582e214's `ExerciseDetailView.tsx`: the card-order test fails (1 failed, `toBe(true)` on DOM order).
  Restored: passes (5/5). Load 41.5.

## Checks

- `npx prettier --check` on the 10 changed files: clean (load 36.4).
- Added lines over 120 characters: code 11 (CalendarCard 3, ProgramDetailPage 2, RoutineEditorView 2, b6b1 test
  1, e2e spec 3; class strings and test titles prettier keeps), note 40 (n1).
- `npm run typecheck`: rc 0 (load 35.7). `LINT_BASE=582e214 npm run lint:changed`: 9 files, rc 0 (load 39.2).
- Vitest `OverviewPage.test.tsx` + `b6b1-integration.test.tsx` (`--maxWorkers=2`): 2 files, 43 passed, 44.5 s
  (load 42.2).
- `npm run check:bundle`: PASS, 12.24 KB headroom of 200 KB (187.76 KB, as the note says) (load 41.6).

## E2E (one spec file per run, `--workers=1 --retries=0`)

- `nav-exercise-links` desktop-chromium: 5 passed, 36.3 s (load 41.2).
- `nav-exercise-links` iphone-webkit: 5 passed, 1.2 m (load 42.1).
- `training-routines` iphone-webkit: 6 passed, 1.9 m (load 51.3).
- `training-programs` iphone-webkit: 7 passed, 1.2 m (load 56.8).
- `progress-overview` desktop-chromium: 13 passed, 1.1 m (load 51.6).

## Batch-15b fit

- Temporary branch `tmp/nd-15b` from `refs/coord/batch15b` at `8a02a8b`; `git merge --no-ff 997d8f0` was clean
  (`8500b2f`; `ExerciseDetailView.tsx` auto-merged). `npm ci` rc 0 (688 packages), build rc 0.
- On the merge, desktop-chromium: `nav-exercise-links` 5 passed, 22.8 s (load 22.5); `training-glyphs` 4 passed,
  19.3 s (load 22.4, so :94 and :102 pass); `chunk-unload` 3 passed, 1 skipped, 29.5 s (load 25.0).
- `a11y/axe` on the merge: 20 passed, 3 failed, 1 skipped, 12.1 m (load 25.5). None of the three is NAV-D's:
  - "not-found routes" (:286) failed once on `page-has-heading-one` while the snapshot showed the exercise
    not-found page with its h1; a rerun on the merge passed (40.5 s, load 27.3), and the same test on batch-15b
    alone (`8a02a8b`, rebuilt) failed the same way (load 36.6). So it is a timing flake that batch-15b already has.
  - "empty food library" (:71) and "loaded Food library" (:210) time out at 90 s waiting for an h1
    (`helpers.ts:237`); both failed again on a rerun on the merge (load 27.9), and both
    fail the same way on batch-15b alone (load 37.0). NAV-D touches no food file. Worth a batch-15b task.
- Q4-BUG-1 with only the programs route kept (`test.fixme` switched to `test` and the workout route removed,
  temporary edit): 1 passed on desktop-chromium (7.3 s, load 23.2) and 1 passed on iphone-webkit (7.5 s, load 23.7).
  So NAV-D's program not-found h1 fixes the programs half of Q4-BUG-1; the workout route was not checked here.
- Restored: `git checkout -- e2e/a11y/axe.spec.ts` (`git diff HEAD` 0 lines), then back to `Kav1n/nav-d-review`,
  `tmp/nd-15b` deleted, `npm ci` and build rerun there.

## Pictures

- Author's 12 pairs (`q1-journeys/.shots/NAV-D/`, read only): routine, program and progress-prs show the
  underlined names and the visible back labels clearly in light, dark and at 200%; the program 320 dark pair
  shows the word wrap ("Barbell Bench" / "Press"); exercise 390 and 1440 show History & PRs first. Weak spots:
  n4 (identical exercise 320 pair) and n3 (lone separator). The routine label in the program row truncates to
  "1. …" at 320 with 200% text in both before and after (older, not NAV-D).
- Mine in `.shots/NAV-D-review/` (iphone-webkit unless noted): `routine-390-{light,dark}.png`,
  `routine-320x200-{light,dark}.png`, `program-390-{light,dark}.png`, `program-320x200-{light,dark}.png` (full page,
  fixed bars hidden), `guard-dialog-390-light.png` (dialog over the routine after a name tap with an unsaved name),
  `exercise-1440-light.png` (desktop-chromium, Barbell Deadlift). The WebKit capture test ends with the known CSP
  console-guard failure from Playwright's screenshot styles; all PNGs were written.

## Notes on method

- Measurements come from a temporary probe spec (`e2e/_nd-probe.spec.ts`, deleted) using the new spec's seed.
- One probe run on chromium read focus and pressed Escape before the dialog had moved focus in; the rerun waited
  for focus and passed. The same run read the routine page's header after Discard (a race), so the exercise page's
  Back target is taken from the webkit run and the code.
