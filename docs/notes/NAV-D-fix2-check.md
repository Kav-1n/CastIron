# NAV-D fix round 2 check (task_0fd3ec11b943)

- Checked: `Kav1n/nav-d-exercise-links` at ca805a6 (gemini-4-neon's fix round 2), range `6d814f8..ca805a6`:
  8018656 (fix), 9c8c5e7 (tests), ca805a6 (note).
- Answers: m1, n1 and n2 of `docs/notes/NAV-D-fix-check.md`; the author's section is `docs/notes/NAV-D.md:225-298`.
- Scope: this round only, no full review. Checker: Claude Opus, worktree `ui-glyphs`, branch
  `Kav1n/nav-d-fix2-check`, port 4967.

## Verdict

**PASS WITH NITS**: 0 blocking, 0 major, 0 minor, 2 nits.

- m1 is fixed: on iphone-webkit, Enter on a program exercise link with unsaved edits puts focus on Keep editing at
  once; Escape and Keep editing both close the dialog and return focus to the link. Reverting the page file makes the
  new test fail at the new focus step (`:384`); restoring it makes it pass.
- n1 and n2 are done: focus steps after Escape and Keep editing, the template form dirtied through all five fields,
  and the row locator scoped to the routines region.
- The change is 17 lines in `ProgramDetailPage.tsx`, adds no timers and leaves `apps/web/src/ui/` untouched.
  Taps are unchanged apart from the first focus target in the dialog.

## Findings

### N1 (nit): the program and routine discard dialogs now put first focus in different places

- Where: `apps/web/src/features/training/programs/ProgramDetailPage.tsx:1112` (`autoFocus` on Keep editing) vs
  `apps/web/src/features/training/routines/RoutineEditorView.tsx:1506-1521` (same `AlertDialog`, no `autoFocus`).
- Evidence (probe, fixed build, Enter on a link with unsaved edits): program page `activeElement = BUTTON:Keep
  editing` on iphone-webkit and desktop-chromium; routine editor `activeElement = SECTION:Discard unsaved changes?`
  on both. The template form uses the program page's dialog, so it matches the program page.
- Judgement: focusing the least destructive button is what the WAI-ARIA APG suggests for an alertdialog, so the
  program dialog's choice is a good one. The two "Discard unsaved changes?" dialogs just differ now.
- `autoFocus` is not needed for m1: the `onKeyDown` change alone keeps the keyboard modality, so `useDialog` would
  focus the dialog at once. React Aria's `useFocusable` runs `autoFocus` through the same `focusSafely`, so it adds
  no new timing path.
- Suggested fix: in the accepted Cancel/header-back follow-up, add `autoFocus` to the routine editor's Keep
  editing, or move it into `AlertDialog` for every caller. Either way the two dialogs then behave the same.

### N2 (nit): the routine editor's exercise link keeps the path that caused m1

- Where: `RoutineEditorView.tsx:878-896`. The link has only `onClick`, so Enter still reaches it as WebKit's
  synthetic click (`detail=0`, no `pointerType`). React Aria counts that click as `virtual`, and `focusSafely`
  then moves focus later, in `runAfterTransition`.
- Evidence: on the reverted program page the bug depends on timing. In one probe the first Enter left focus on
  `BODY` and reached the dialog section only after 1 s. In another the first Enter focused the section at once and
  the second, after Escape, stayed on the link. In my probes and in the earlier fix check the routine editor always
  focused the dialog in time, but I did not find out why the two pages differ.
- Suggested fix: when the follow-up touches these guards, move the program page's `onKeyDown` into a small shared
  helper and use it on the routine editor link too.

## Answers to the brief

### 2. Code

- Cause vs code: confirmed in `node_modules/react-aria/dist/private/interactions/focusSafely.mjs`. With
  `getInteractionModality() === 'virtual'`, focus moves inside `runAfterTransition`; otherwise
  `focusWithoutScrolling` runs at once. My reverted-build probe matches the note: after Enter, focus was on `BODY`
  at first and on the dialog section 1 s later. When Escape comes before that late focus, the key goes to the page,
  not the dialog, which is the fix check's "Escape does nothing".
- Smallest change: `preventDefault()` on a plain Enter `keydown` stops the synthetic click, so the modality stays
  `keyboard` and focus moves at once. It ignores `repeat`, modifier keys and `defaultPrevented`, and runs only when
  `isDirty`, so clean links still navigate natively. No timers, and nothing changed in `ui/`.
- Pointer and desktop: `onClick` is unchanged, and taps still open the dialog; Discard still opens the exercise.
  The only change is the first focus target, which is now Keep editing on taps too, with no focus ring
  (`:focus-visible` false). On desktop-chromium a keyboard Enter now goes through `keydown` and focuses Keep
  editing instead of the dialog section. Escape and Keep editing return focus to the link on every project.
- Held Enter (keydown ×3 with `repeat`, then keyup): the dialog opens once and stays open with focus on Keep
  editing. The repeats neither activate Keep editing nor navigate.

### 3. Break and revert

- `git checkout 6d814f8 -- …/ProgramDetailPage.tsx`, build, program test on iphone-webkit: **1 failed** at
  `e2e/nav-exercise-links.spec.ts:384` (`expect(focusedOnSecondEnter).toBe(true)`, received false), the new focus
  step. This is the same line the author reports.
- `git checkout HEAD -- …`, `git diff HEAD` empty, build, rerun: **1 passed** (43.4 s).
- Observation: the first focus step (`:374`) passed on the reverted build in both my run and the author's, because
  of the timing above. The second Enter (`:384`) is the one that catches the revert, and it did so every time.

### 5. Hand probe (temporary spec, deleted)

- Dirty saved program, iphone-webkit, fixed build:
  - Enter → `BUTTON:Keep editing`, still there 1 s later.
  - Escape → dialog hidden, focus on the link.
  - Enter again → Keep editing; Enter on Keep editing closes the dialog and keeps the URL.
  - Mouse click on Keep editing → focus on the link; still one row (Remove kept).
- Tap on the link (Move up made it dirty): the dialog opens with focus on Keep editing and no focus ring; tapping
  Discard opens `/train/exercises/fx%3ABarbell_Bench_Press_-_Medium_Grip` with its h1.
- Routine editor, dirty name, iphone-webkit: Enter → focus on the dialog section; Escape → hidden, focus on the
  link; Keep editing → focus on the link, name kept.
- Program and routine keyboard steps on desktop-chromium give the same results (2 passed).

### 6. New tests

- Focus steps (`:371-387`): right after Enter they check, without waiting, that `activeElement` is inside the
  alertdialog. Then Escape and Keep editing are each checked with `toBeFocused()` on the link. Checking without
  waiting is right here: a polling check would also pass on the late focus of the broken build.
- Template loop (`:391-456`): each of schedule (Rotation), weekday (Wed), start date (2027-01-04), deload (Off) and
  name starts from a fresh `goto` and must open the dialog. A field that did not make the form dirty would fail the
  test, so each one proves itself. The last case takes Discard and checks the exercise page.
  - Style only: `templateEdits[i]` with `edit?.apply()` would silently skip a missing entry; `for…of` reads better.
- Row locator (`:298-299`): scoped to `getByRole('region', { name: /^Program routines/ })`, so other lists on the
  page cannot join. It resolves on all three projects.
- The pictures under `.shots/NAV-D/fix2/` are in the author's worktree (not in git), so I did not check them.

## Commands (with result and load 1/5/15)

- `git status` clean on `Kav1n/nav-c-fix-check` (395b8d0), none of my processes running;
  `git fetch origin`; `git switch -c Kav1n/nav-d-fix2-check origin/Kav1n/nav-d-exercise-links` (ca805a6).
- `df -h /`: 16 GB free.
- `npm run build` (ca805a6): exit 0 (load 58.59 → 58.46).
- Break: `git checkout 6d814f8 -- apps/web/src/features/training/programs/ProgramDetailPage.tsx`, build exit 0
  (52.83 → 53.66); `nav-exercise-links -g "program exercise links guard"` iphone-webkit: 1 failed at `:384`
  (53.66 → 59.82).
- Probe on the reverted build, iphone-webkit: tap and routine passed; program keyboard failed as expected, at my
  Enter-on-Keep-editing step (59.07 → 61.87, then two program-only reruns ending at 63.56 and 54.04).
- Revert: `git checkout HEAD -- …`, `git diff HEAD` empty, build exit 0 (54.59 → 55.18); program test
  iphone-webkit: 1 passed (55.18 → 56.12).
- Probe on the fixed build, iphone-webkit: 3 passed (load after 59.57); desktop-chromium keyboard cases: 2 passed.
- `e2e/nav-exercise-links.spec.ts` desktop-chromium: 6 passed (60.62 → 61.29).
- `e2e/nav-exercise-links.spec.ts` iphone-webkit: 6 passed (61.29 → 63.84).
- `e2e/nav-exercise-links.spec.ts` desktop-webkit: 6 passed (63.05 → 63.81).
- `e2e/training-programs.spec.ts` iphone-webkit: 7 passed (63.81 → 73.77).
- Every Playwright run: `nice -n 10 timeout … npx playwright test <one spec> --project=… --workers=1 --retries=0
  --trace=off`. The probe spec was deleted, and no app or test code was changed.
