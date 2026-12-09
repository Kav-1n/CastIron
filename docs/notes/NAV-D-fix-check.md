# NAV-D fix check (task_c733e54fa5c6)

- Reviewed: `Kav1n/nav-d-exercise-links` at 9d669caf47359fbfa16a23aa7774fe2ee4701623 (gemini-4-neon's fix round).
- Fix round range: merge 7e2a8f7 (batch 15b, 8a02a8b, into 997d8f0), then 9971931, 5494124 and 9d669ca.
- Answers: my review `docs/notes/NAV-D-review.md` on `origin/Kav1n/nav-d-review` (e4e2234); the author's "Fix round"
  section is `docs/notes/NAV-D.md:161-233`.
- Scope: the fix round only. The older Cancel and header-back guards stay the accepted follow-up.
- Reviewer: Claude Opus, worktree `ui-muscles-review`, branch `Kav1n/nav-d-fix-check`, port 4956.

## Verdict

**PASS WITH NITS**: 0 blocking, 0 major, 1 minor, 2 nits.

- M1 (program exercise links dropped unsaved edits) is fixed: the guard covers every field the page saves, on the
  saved program and on the template form, on both engines, and the new test fails when the fix is reverted.
- The review's m1 (tests), n1 (note), n2 (`prLine`), n3 (separator dots), n4 (pictures) and item 4 (Q4-BUG-1 split)
  are all done.
- The minor is a keyboard-focus gap of the new program dialog on iphone-webkit only; it does not block the merge and
  can ride with the accepted Cancel/header-back follow-up.

## Findings

### m1 (minor): iphone-webkit, Enter on a program exercise link leaves focus behind the dialog; Escape does nothing

- Where: `apps/web/src/features/training/programs/ProgramDetailPage.tsx:143-157` (link `onClick` → `onGuardLeave`)
  and the `AlertDialog` at `:1086-1121`.
- Evidence (probe, iphone-webkit, dirty saved program, focus the link and press Enter; 2 runs, same result):
  - the "Discard unsaved changes?" dialog opens, but `document.activeElement` is still `A:Barbell Bench Press`
    behind the modal;
  - Escape leaves the dialog open (`dialogVisible=true`); Tab moves to Keep editing, so it is not a trap;
  - Keep editing returns focus to the link and keeps the order, so the data path is fine.
- Not affected:
  - desktop-chromium: Enter puts focus in the dialog (`SECTION`) and Escape closes it;
  - desktop-webkit: Enter and pointer click put focus in the dialog and Escape closes it (`dialogVisible=false`);
  - the routine editor on iphone-webkit with the same `AlertDialog`: Enter puts focus in the dialog, Escape closes it.
- The two link handlers are the same code (`RoutineEditorView.tsx:884-895` vs `ProgramDetailPage.tsx:143-157`), so the
  cause sits in the program page around the dialog (not isolated in this check). Affects iPhone users with a hardware
  keyboard or Full Keyboard Access; VoiceOver activation goes through click and was not probed.
- Suggested fix: find why focus is not moved on this page (for example open the dialog after the event with
  `requestAnimationFrame`, or give the dialog the same placement as the routine editor's), and add a focus-in-dialog
  plus Escape assertion to the program test on iphone-webkit.

### n1 (nit): the new program test is thinner than the behaviour it guards

- `e2e/nav-exercise-links.spec.ts:292-390` ("program exercise links guard unsaved edits and keep row actions"):
  - no focus assertion after Keep editing (focus does return to the link on both engines; the probe checked it);
  - the template form is made dirty through the name only; schedule, start date, deload and weekday were probed
    by hand (all show the dialog) but are not covered.

### n2 (nit): broad row locator

- `e2e/nav-exercise-links.spec.ts:298` uses `page.locator('ol > li')`; any other ordered list on the page would join
  the match. A list scoped by its accessible name or a `getByRole('listitem')` inside the routines region is sturdier.

## Answers to the review items

### 1. M1, dirty matrix (probe, desktop-chromium and iphone-webkit, identical)

- Saved program, the dialog appears after editing: name, schedule (Rotation), weekday (Wed), start date, deload Off,
  Active switch, Remove routine.
- Saved program, no dialog (opens at once): no edit, name edited and put back, weekday toggled twice, Move up then
  Move down.
- Template form `/train/programs/new?template=upperLower4`: no edit opens at once; schedule, start date, deload and
  weekday each show the dialog.
- Code: the `dirty` memo (`ProgramDetailPage.tsx:~351-430`) compares the same values the init/reset sets
  (`:281-347`) and every field `handleSave` writes (`:528-610`): name, scheduleType, sorted weekdays (only for the
  weekdays schedule), startDay, deloadWeeks, routineIds and active (skipped for the template form, which hides and
  does not save them), 5/3/1 TM texts and GZCLP texts. `setPendingLeave(null)` runs on sync.
- Modifier clicks are left to the browser (no dialog, no `preventDefault`): Ctrl, Shift and middle click open a new
  page on both engines.
- Tap on iphone-webkit: dialog opens; Discard opens `/train/exercises/fx%3ABarbell_Bench_Press_-_Medium_Grip`.

### 2. Break and revert

- `git checkout 997d8f0 -- ProgramDetailPage.tsx` (pre-fix page), build, run the new program test on desktop-chromium:
  1 failed (`getByRole('alertdialog', { name: 'Discard unsaved changes?' })` not found at `:342`), as it must.
- `git checkout HEAD --` the file, `git diff HEAD` 0 lines, build, same test: 1 passed (14.2 s).

### 3. The review's m1 (tests)

- New program test covers: clean click opens at once; Move up/down work and leave the page clean; reorder → click →
  Keep editing keeps the order → Discard opens the exercise; Remove works → Enter opens the dialog → Keep editing;
  template name edit → Discard.
- Routine test now uses keyboard Enter then Discard, and the pointer click then Keep editing.
- Progress test asserts `aria-current="page"` on the bottom-nav Progress link at 390 wide.
- `b6b1-integration.test.tsx` adds the program reorder → Keep editing → Discard path.

### 4. Q4-BUG-1 split

- `e2e/axe.spec.ts`: the program test is a plain `test(...)` and passes; the workout test is `test.fixme` with the
  owner comment "NAV-B's fix round adds that h1 (owner: B6a / NAV-B)". Run: 1 passed, 1 skipped.

### 5. n1-n4

- n1: `NAV-D.md` has 0 lines over 120 characters, no tables, and the full base SHA
  582e214292e6586f9e927fa4d635e3cc668b6c2a at line 6; 0 added code lines over 120 characters.
- n2: only the `prLine` line was removed from `copy.ts`; `grep -rn prLine apps/web/src` finds nothing.
- n3 (probe, iphone-webkit, 320x568, 200% text, saved program and template): each dot sits after its own link inside
  an `inline-flex` `li`; dotBeforeLink 0, dotAtLineStart 0, no dot after the last item.
- n4, in `q1-journeys/.shots/NAV-D/`:
  - `before/exercise__320-dark-200.png` (md5 8df4553a…) shows "Muscles & setup"; `after/` (md5 7077f3b0…) shows
    "History & PRs"; they now differ;
  - `after/program-guard-dialog__390-light-100.png` shows the dialog;
  - `after/program__390-light-100.png` and `after/program__320-dark-200.png` show the dot trailing its link;
  - `index.html` references 25 images, none missing, including the guard-dialog shot.

### 6. Fit with NAV-B

- `git merge-tree --write-tree --name-only origin/Kav1n/nav-b-back HEAD` (NAV-B tip b03065d): clean, rc 0, tree
  04676994…; merge base 8a02a8b; no file is changed by both branches.

### 7. Scope of the other edits

- `RoutineEditorView.tsx` (+14/-2) and `CalendarCard.tsx` only move class strings and template text into constants
  or arrays joined with spaces; the output strings are identical (checked), as are `PROGRAM_ROUTINE_ROW_CLASS` and
  `DAY_EXERCISE_LINK_CLASS`. The review did not ask for them (its n1 was about the note), but they change no
  behaviour, so not counted.

## Commands (all under `nice -n 10`; Playwright `--workers=1 --retries=0 --trace=off`, one spec file per run)

- `npm run build`: rc 0 (load 71.02).
- `nav-exercise-links.spec.ts`, desktop-chromium: 6 passed, 1.3 m (load 72.36).
- `nav-exercise-links.spec.ts`, iphone-webkit: 6 passed, 1.8 m (load 72.13).
- `training-programs.spec.ts`, desktop-chromium: 7 passed, 1.3 m (load 81.12).
- `axe.spec.ts -g "Q4-BUG-1"`, desktop-chromium: 1 passed, 1 skipped, 17.6 s (load 78.31).
- `npm run typecheck`: rc 0 (load 78.51).
- Probe spec (temporary, deleted): dirty matrix desktop-chromium (load 70.19) and iphone-webkit (load 68.75);
  focus/modifier probes on both; desktop-webkit focus probe 2 passed, 39.8 s (load 64.20).
- Break run: build rc 0; 1 failed, 23 s wall (load 65.54).
- Restore run: `git diff HEAD` 0 lines, build rc 0; 1 passed, 14.2 s (load 56.75).
- `LINT_BASE=8a02a8b npm run lint:changed` (after deleting the probe): rc 0, 11 changed files (load 49.49).
- `git merge-tree --write-tree --name-only origin/Kav1n/nav-b-back HEAD`: rc 0, clean.

## Seen, not counted

- Meta-click on Linux navigates in the same tab and the edits are lost; that is the browser's Linux default for Meta
  (the app does not intercept modifier clicks; on macOS Meta opens a new tab).
- The routine name truncates to "1. …" at 320 wide with 200% text; the before picture shows the same, so it is older
  than this round.

## What is left

- m1 (iphone-webkit Enter focus and Escape on the program dialog) and the two test nits, as a follow-up with the
  accepted Cancel and header-back guards.
