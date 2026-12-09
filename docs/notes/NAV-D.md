# NAV-D — One tap to exercise history (P5) and P2 back-link style

- **Task:** `task_b4085cbbf2a5` (build) + `task_390a4702bcd1` (fix 1) + `task_5173c71b3984` (fix 2) —
  `docs/qa/NAV-1.md` §5 P5 both slices + P2 back-link style on owned pages.
- **Branch:** `Kav1n/nav-d-exercise-links` (cut from `refs/coord/batch15b-wip` at
  `582e214292e6586f9e927fa4d635e3cc668b6c2a`; merged `refs/coord/batch15b` at
  `8a02a8b99b5a2ee0141f72d3593e9cbf3d52b22b` via merge commit `7e2a8f77528f06e2c1454fb7ec70249d3f0945cb`).
- **Date:** 2026-12-09

## Outcome

- **Slice 1 — Exercise names link directly to exercise history in one tap:**
  - **Routine editor (`RoutineEditorView.tsx`):** Each exercise slot name in the banded card header is a real
    `<Link>` to `/train/exercises/$id` (`min-h-[44px]`, visible underline cue, visible focus ring, `draggable={false}`
    so drag-to-reorder keeps working, zero nested interactive controls, `flex-wrap` on `<h3>` so names wrap by word
    cleanly at `320×568` / 200% text). Following a link while unsaved edits exist opens the existing
    `"Discard unsaved changes?"` dialog.
  - **Program day lists (`ProgramDetailPage.tsx`):** Exercise names in both starter-template preview day lists
    (`/train/programs/new?template=...`) and saved/custom program routine rows (`/train/programs/$id`) render via
    `ProgramDayExerciseLinks` as real `<Link>`s to `/train/exercises/$id` (`min-h-[44px]`, visible underline cue,
    visible focus ring, trailing `·` separator so no wrapped line begins with a dot, zero nested interactive controls;
    Move up / Move down / Remove buttons stay untouched in the row header). When any saved field is dirty, plain
    primary click or Enter triggers the same `"Discard unsaved changes?"` AlertDialog.
  - **Progress recent personal records (`CalendarCard.tsx`):** Each exercise name in `RecentPrsList` is a real
    `<RouterLink>` (`STANDALONE_LINK_CLASS`, `min-h-[44px]`, underline, focus ring) to `/progress/exercise/$id` via
    `exerciseHref(pr.exerciseId)`. `RecentPrsSkeleton` matches the `min-h-[44px]` row height for zero CLS.
- **Slice 2 — `History & PRs` first on the exercise page (`ExerciseDetailView.tsx`):**
  - Moved `<Card title="History & PRs">` above `<Card title="Muscles & setup">` (followed by `Instructions` and
    `Exercise preferences`), so personal records, recent sessions, and the `Full history` link appear above the fold
    at both mobile (`390×844`) and desktop (`1440×900`) widths while keeping headings and landmarks in natural order.
- **P2 back-link style on owned pages:**
  - `ProgramsPage.tsx`: `backLink={{ to: '/train', label: 'Train', ariaLabel: 'Back to Train', showLabel: true }}`.
  - `ProgramDetailPage.tsx` (both valid and not-found headers):
    `backLink={{ to: '/train/programs', label: 'Programs', ariaLabel: 'Back to Programs', showLabel: true }}`.
  - `RoutineDetailPage.tsx`:
    `backLink={{ to: '/train/routines', label: 'Routines', ariaLabel: 'Back to Routines', showLabel: true }}`.
  - Verified all four headers fit cleanly at `320×568` with 200% text (`>= 44 px` tall, 0 px horizontal overflow).

## Files changed

- `apps/web/src/features/training/routines/RoutineEditorView.tsx`: Exercise slot names link to `/train/exercises/$id`
  with underline cue, 44 px hit target, `draggable={false}`, `flex-wrap`, and reuse of the unsaved-changes leave guard
  (`pendingLeave`).
- `apps/web/src/features/training/routines/RoutineDetailPage.tsx`: P2 back link (`Routines`,
  `ariaLabel: 'Back to Routines'`, `showLabel: true`).
- `apps/web/src/features/training/programs/ProgramsPage.tsx`: P2 back link (`Train`, `ariaLabel: 'Back to Train'`,
  `showLabel: true`).
- `apps/web/src/features/training/programs/ProgramDetailPage.tsx`: `ProgramDayExerciseLinks` on starter-template
  preview and saved/custom program day rows (trailing `·` separator), P2 back link on both headers (`Programs`,
  `ariaLabel: 'Back to Programs'`, `showLabel: true`), computed `dirty` state comparing all saved fields against the
  saved program or template defaults, and `"Discard unsaved changes?"` AlertDialog guard on exercise link clicks.
- `apps/web/src/features/training/exercises/ExerciseDetailView.tsx`: Reordered `<Card title="History & PRs">` before
  `<Card title="Muscles & setup">`.
- `apps/web/src/features/progress/overview/CalendarCard.tsx`: Linked recent PR exercise names to
  `/progress/exercise/$id` (`exerciseHref`) with `STANDALONE_LINK_CLASS` and matching 44 px skeleton rows.
- `apps/web/src/features/progress/copy.ts`: Removed dead `COPY.overview.prLine` helper (n2).
- `apps/web/src/features/progress/overview/OverviewPage.test.tsx`: Asserted recent PR rows render
  `/progress/exercise/$id` links.
- `apps/web/src/features/training/programs/b6b1-integration.test.tsx`: Added `[NAV-D]` integration test covering card
  order, routine and program exercise links, both routine and program unsaved-edits guards (Keep editing + Discard),
  and all P2 back links.
- `e2e/nav-exercise-links.spec.ts`: 6-test E2E suite covering Slice 1 links, keyboard navigation, axe checks, routine
  and program unsaved-edits guards (pointer + keyboard Enter + Move up/down/Remove + clean/reverted no-dialog),
  Progress tab `aria-current="page"`, Slice 2 card order, and P2 back links at `320×568` / 200%.
- `e2e/a11y/axe.spec.ts`: Split `Q4-BUG-1` into a passing test for `/train/programs/${A11Y_IDS.missingId}` and a
  `test.fixme` for `/train/workout/${A11Y_IDS.missingId}` (owner: B6a / NAV-B).
- `docs/notes/NAV-D.md`: This hand-off note.

No coordinator-owned docs or shared files owned by NAV-A / NAV-B / NAV-C were touched. `e2e/visual/nav.visual.ts`
required no changes (its `history-exercise` job now sees `History & PRs` without scrolling).

## Tap counts before and after (NAV-1 §5 P5 paths)

- **Exercise history via Train → Exercises → search (type name), phone 390 / desktop 1440:**
  - Before (`582e214`): `3 + typing + scroll` / `3 + typing + scroll`.
  - After (NAV-D): **`3 + typing, no scroll` / `3 + typing, no scroll`** (`History & PRs` is above the fold).
- **Recent PR exercise history via Progress → Recent PR row, phone 390 / desktop 1440:**
  - Before (`582e214`): no link (`none`).
  - After (NAV-D): **`2 + scroll` / `2 + scroll`** (no typing; opens `/progress/exercise/$id` with Personal records
    and Sessions, keeping the Progress tab active).
- **Exercise history via a routine or program day (no typing), phone 390 / desktop 1440:**
  - Before (`582e214`): no link (`none`).
  - After (NAV-D): **`4` / `3`** (phone: Train → Routines/Programs → item → exercise; desktop: Train hub card →
    item → exercise; directly **`1` tap** from any open routine or program page).

## Decisions

- **Link targets:**
  - Routine exercise list and program day lists open `/train/exercises/$id`, where Slice 2 places `History & PRs` first
    (with `Full history` one tap away and `Muscles & setup` / preferences right below).
  - Progress recent PR rows open `/progress/exercise/$id` via `exerciseHref(pr.exerciseId)`. Verified
    `apps/web/src/features/progress/pages/ExercisePage.tsx` and `ExerciseDetail.tsx`: the Progress tab and `SectionNav`
    stay active, Personal records / chart / Sessions display, and `Exercise info` links to `/train/exercises/$id`.
- **Unsaved edits guard (routines and programs):**
  - Reused the `"Discard unsaved changes?"` AlertDialog pattern (`Keep editing` / `Discard changes`) on both
    `RoutineEditorView` and `ProgramDetailPage` instead of disabling links when dirty.
  - On `ProgramDetailPage`, `dirty` compares every saved field (`name`, `scheduleType`, sorted `weekdays`, `startDay`,
    `deloadWeeks`, `routineIds`, `active`, and 5/3/1 `tmTexts` or GZCLP `gzclpTexts`) against the saved program or the
    template defaults. Reverting an edit (such as Move up then Move down) returns `dirty` to `false` so leaving costs
    no extra tap. Modifier clicks (Cmd/Ctrl/Shift/Alt/middle-click) preserve browser defaults.
- **Saved program days alongside template previews:**
  - Added exercise links to both starter-template preview days and saved/custom program routine cards because
    NAV-1 §5 P5 includes opening a program via the Active Program card's `Edit` link.
- **Word wrapping and separator placement at 320×568 / 200% text:**
  - Added `flex-wrap` to `<h3>` in `RoutineEditorView.tsx` so exercise names wrap by word (`Barbell / Bench / Press`).
  - Placed the `aria-hidden` `·` separator after each non-final link in `ProgramDayExerciseLinks` so wrapped lines
    never start with a lone dot (n3).

## Fail-before proof (initial NAV-D vs base `582e214292e6586f9e927fa4d635e3cc668b6c2a`)

- `e2e/nav-exercise-links.spec.ts` on base `582e214` (`desktop-chromium`): **5 failed** (1m34s, load 21.09).
- `e2e/nav-exercise-links.spec.ts` on base `582e214` (`iphone-webkit`): **5 failed** (1m36s, load 18.90).
- `e2e/nav-exercise-links.spec.ts` on initial tip `997d8f0` (`desktop-chromium`): **5 passed** (32.4s, load 42.90).
- `e2e/nav-exercise-links.spec.ts` on initial tip `997d8f0` (`iphone-webkit`): **5 passed** (53.9s, load 46.00).

On base `582e214`, all five tests failed on their first assertions: missing exercise links in routines, programs, and
Progress recent PRs; `History & PRs` positioned after `Muscles & setup`; and missing `Back to Train` P2 back link.

## Pictures

Before (`582e214` / `8a02a8b` for n4) and after (NAV-D + fix round) screenshots are saved in `.shots/NAV-D/`
(`before/`, `after/`, and `.shots/NAV-D/index.html` with 12 labelled before/after pairs plus the M1 guard dialog shot):

- **Surfaces (4 pairs × 3 viewports/themes = 12 pairs):** `routine` (`/train/routines/$id`), `program`
  (`/train/programs/$id`), `progress-prs` (`/progress`), `exercise` (`/train/exercises/$id`) at `390×844` light 100%
  (`iphone-webkit`), `320×568` dark 200% (`iphone-webkit`), and `1440×900` light 100% (`desktop-chromium`).
- **Fix-round refreshed & added shots (`iphone-webkit`):**
  - `before/exercise__320-dark-200.png` (md5 `8df4553a…`) and `after/exercise__320-dark-200.png` (md5 `7077f3b0…`),
    scrolled to the first card so `Muscles & setup` (before) vs `History & PRs` (after) are both visible (n4).
  - `after/program__390-light-100.png` and `after/program__320-dark-200.png` confirming no wrapped line starts with a
    dot (n3).
  - `after/program-guard-dialog__390-light-100.png` showing the M1 `"Discard unsaved changes?"` AlertDialog open over
    the reordered program.

## Initial build commands run (on base `582e214` -> `997d8f0`)

All commands ran with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false;`
`export NPM_CONFIG_AUDIT=false; export E2E_PORT=4963` and Playwright flags `--workers=1 --retries=0 --trace=off` under
`nice -n 10` and `timeout`.

- `nice -n 10 npm run build` (base `582e214`): exit 0 (2.22s, SW 85ms, 338 precache).
- Before pictures capture (`iphone-webkit` + `desktop-chromium`): 12 PNGs in `.shots/NAV-D/before/` (load
  `22.97, 22.47, 22.12` / `22.48, 22.46, 22.13`).
- Fail-before `e2e/nav-exercise-links.spec.ts` on `582e214` (`desktop-chromium`): **5 failed**, 1m34s (load
  `21.09, 22.40, 22.18`).
- Fail-before `e2e/nav-exercise-links.spec.ts` on `582e214` (`iphone-webkit`): **5 failed**, 1m36s (load
  `18.90, 21.83, 22.04`).
- `npx prettier --check` (9 files), `npm run typecheck`, `LINT_BASE=582e214 npm run lint:changed` (9 files): exit 0.
- Vitest (`--maxWorkers=2`, 5 touched test files): **5 files, 62 passed**, 43.31s.
- `nice -n 10 npm run build` (`997d8f0`): exit 0 (2.56s, SW 119ms, 338 precache); `npm run check:bundle`: PASS,
  `187.76 KB` gzip (`12.24 KB` headroom).
- Initial E2E runs (`desktop-chromium`, heavy.sh / post-polish): `nav-exercise-links` **5 passed** (32.4s, load 42.90),
  `training-routines` **6 passed** (1.1m, load 79.24), `training-programs` **7 passed** (1.2m, load 70.36),
  `progress-overview` **13 passed** (1.9m, load 62.97), `progress-exercise` **7 passed** (50.4s, load 70.09),
  `training-library-gyms` **6 passed** (1.1m, load 68.13), `training-glyphs` 2 passed / 2 pre-existing failures on
  `582e214` (47.2s, load 64.33; fixed after merging `batch15b` below), `muscle-colours` **3 passed** (32.1s, load
  54.60), `ui-refresh-training` **27 passed** (4.0m, load 50.79).
- Initial E2E runs (`iphone-webkit`): `training-routines` **6 passed** (1.1m, load 44.70), `nav-exercise-links`
  **5 passed** (53.9s, load 46.00).

## Fix round (responding to `docs/notes/NAV-D-review.md` at `e4e2234`)

### Findings addressed

- **Setup (batch 15b merge):** Merged `refs/coord/batch15b` (`8a02a8b99b5a2ee0141f72d3593e9cbf3d52b22b`) via
  `git merge --no-ff` (`7e2a8f77528f06e2c1454fb7ec70249d3f0945cb`), ran `npm ci` (688 packages) and `npm run build`.
- **M1 (major — guard program editor exercise links):** Added computed `dirty` state in `ProgramDetailPage.tsx`
  comparing every saved field (`name`, `scheduleType`, sorted `weekdays`, `startDay`, `deloadWeeks`, `routineIds`,
  `active`, 5/3/1 `tmTexts`, GZCLP `gzclpTexts`) against the saved program or template defaults so reverting an edit
  (Move up then Move down) is not dirty and costs no extra tap. Plain primary click or Enter on any link in
  `ProgramDayExerciseLinks` (both saved rows and template preview) calls `preventDefault()` when `dirty` and opens the
  `"Discard unsaved changes?"` AlertDialog (`Keep editing` / `Discard changes`); modifier clicks keep browser defaults.
- **m1 (minor — missing E2E paths):** Added a dedicated M1 test to `e2e/nav-exercise-links.spec.ts` covering clean
  1-tap open (no dialog), Move up + Move down reverting to clean (no dialog), reorder → tap → Keep editing preserves
  order → Discard opens exercise, Remove + keyboard Enter guard, and dirty template preview guard. Added a keyboard
  Enter guard step to the routine test and asserted the Progress bottom-nav tab keeps `aria-current="page"` after
  tapping a Progress recent PR. Also extended the `[NAV-D]` test in `b6b1-integration.test.tsx` to cover M1.
- **n1 (nit — note format & base SHA):** Converted all tables in `docs/notes/NAV-D.md` to bullet lists, wrapped every
  line to at most 120 characters, and corrected the base SHA to `582e214292e6586f9e927fa4d635e3cc668b6c2a`. Also
  wrapped all added code lines and shortened test titles so zero added lines across the branch exceed 120 characters.
- **n2 (nit — dead copy helper):** Removed `COPY.overview.prLine` from `apps/web/src/features/progress/copy.ts:423`.
- **n3 (nit — leading separator dot on wrap):** Moved the `aria-hidden` `·` separator in `ProgramDayExerciseLinks`
  after each non-final link (`slotIdx < slots.length - 1`) so wrapped lines never begin with a dot.
- **n4 (nit — identical exercise 320×568 pair):** Re-captured `before/exercise__320-dark-200.png` (on `8a02a8b`'s
  `ExerciseDetailView.tsx`) and `after/exercise__320-dark-200.png` scrolled to the first card, visually verified
  `Muscles & setup` (before) vs `History & PRs` (after), and refreshed `.shots/NAV-D/index.html`.
- **Q4-BUG-1 split (`e2e/a11y/axe.spec.ts`):** Split the `Q4-BUG-1` test into a passing normal test for
  `/train/programs/${A11Y_IDS.missingId}` (fixed by NAV-D's not-found `PageHeader` `<h1>`) and a `test.fixme` for
  `/train/workout/${A11Y_IDS.missingId}` noting NAV-B's fix round adds that `<h1>` (`owner: B6a / NAV-B`).

### Break-and-revert proof for M1 (`e2e/nav-exercise-links.spec.ts -g "program exercise links guard unsaved edits"`)

- **Break (`997d8f0`'s `ProgramDetailPage.tsx`, rebuilt, `desktop-chromium`):** **1 failed** (17.8s, load
  `58.16, 47.92, 39.38`) — `expect(dialog).toBeVisible()` timed out (`element(s) not found`) after reordering and
  clicking `Barbell Bench Press`.
- **Revert (restored fix, rebuilt, `desktop-chromium`):** **1 passed** (18.6s, load `53.63, 47.93, 39.66`).

### Fix-round commands run (with result and load 1/5/15 min)

- `df -h /`: 17 GB free (above 12 GB floor).
- `git merge --no-ff refs/coord/batch15b` (`8a02a8b`): clean merge commit `7e2a8f77528f06e2c1454fb7ec70249d3f0945cb`.
- `npm ci && nice -n 10 npm run build`: exit 0 (688 packages in 39s; Vite build 3.53s, SW 95ms, 338 precache).
- `npx prettier --check` on all 12 changed files: exit 0.
- Added line length check (`git diff 8a02a8b` across `apps/`, `e2e/`, `docs/notes/NAV-D.md`): 0 lines over 120 chars.
- `npm run typecheck`: exit 0.
- `LINT_BASE=8a02a8b npm run lint:changed` (11 files): exit 0.
- Vitest (`--maxWorkers=2`, 5 touched test files): **5 files, 63 passed**, 45.64s (load `50.13, 47.79, 39.97`).
- `nice -n 10 npm run build` (final tip): exit 0 (4.51s, SW 223ms, 338 precache).
- `npm run check:bundle`: PASS, `187.76 KB` gzip (`12.24 KB` headroom of 200 KB budget).
- `e2e/nav-exercise-links.spec.ts` (`desktop-chromium`): **6 passed**, 1.0m (load `71.90, 68.28, 56.52`).
- `e2e/nav-exercise-links.spec.ts` (`iphone-webkit`): **6 passed**, 2.1m (load `70.32, 67.96, 57.12`).
- `e2e/a11y/axe.spec.ts -g "Q4-BUG-1"` (`desktop-chromium`): **1 passed, 1 skipped**, 12.6s (load
  `79.26, 72.83, 60.32`).
- `e2e/a11y/axe.spec.ts -g "Q4-BUG-1"` (`iphone-webkit`): **1 passed, 1 skipped**, 14.1s (load `73.85, 71.99, 60.24`).
- `e2e/training-programs.spec.ts` (`desktop-chromium`): **7 passed**, 1.1m (load `79.22, 73.26, 60.97`).
- `e2e/training-programs.spec.ts` (`iphone-webkit`): first run hit a transient WebKit `sw.js` access-control
  `pageerror` in test 3 (6 passed, 1 failed, 1.7m, load `69.20, 71.37, 61.20`); immediate rerun **7 passed**, 1.5m
  (load `71.60, 71.73, 62.48`).
- `e2e/training-routines.spec.ts` (`desktop-chromium`): **6 passed**, 1.7m (load `70.11, 71.16, 63.17`).
- `e2e/progress-overview.spec.ts` (`desktop-chromium`): **13 passed**, 2.1m (load `85.52, 76.62, 66.01`).
- `e2e/training-glyphs.spec.ts` (`desktop-chromium`): **4 passed**, 41.1s (load `85.25, 79.12, 68.29`).
- Fix-round screenshots capture (`iphone-webkit`): after shots (4 PNGs, 25.2s, load `75.60, 76.93, 68.43`) + before n4
  shot on `8a02a8b` `ExerciseDetailView.tsx` (1 PNG, 12.9s, load `69.47, 75.26, 68.27`), restored tip and rebuilt.

## Fix round 2 (responding to `docs/notes/NAV-D-fix-check.md` at `6d814f8`)

### Root cause and measured evidence (m1: `iphone-webkit` Enter focus & Escape)

- Instrumented `keydown`, `keyup`, `click` (`detail`, `pointerType`, `isTrusted`), `focus`, `blur`, `transition*`,
  `rAF`, and `HTMLElement.prototype.focus` call stacks on `iphone-webkit`, `desktop-webkit`, and `desktop-chromium`.
- Pressing `Enter` on `<Link>` (`<a>`) fires `keydown (Enter)` (setting React Aria `currentModality = 'keyboard'`),
  followed 4–13 ms later by a native synthetic `click` with `detail=0, pointerType="", isTrusted=true`.
- React Aria's capture-phase `useFocusVisible.handleClickEvent` treats that click as `isVirtualClick(e) === true` and
  overwrites `currentModality` from `'keyboard'` to `'virtual'` before React's `onClick` handler runs.
- When `<AlertDialog>` mounts, `useDialog` calls `focusSafely(ref.current)`, which checks
  `getInteractionModality() === 'virtual'` and defers focus into `runAfterTransition` (`window.requestAnimationFrame`
  plus waiting for any active CSS transitions) instead of calling `focusWithoutScrolling` synchronously.
- Measured on `iphone-webkit` (program editor after `Move Lower A up` -> `Enter`): `click` at `+1627 ms` ->
  `DLG_VISIBLE` at `+1790 ms` with `activeElement = A` inside `[inert]` -> `CALL_FOCUS` from `runAfterTransition` did
  not run until `+2304 ms` (677 ms later). A dedicated `rAF` probe confirmed `BEFORE_ENTER` at `+3549 ms` ->
  `DLG_VISIBLE` at `+3660 ms` (`active=A`) -> `rAF#1` delayed until `+4097 ms` (548 ms later).
- Across a 6-scenario `iphone-webkit` matrix (Move up click/tap, Remove click, edit name, toggle Wed, JS `.focus()`),
  0/6 moved focus before `Escape`: all 6 left `activeElement` on `A` or `BODY` and `Escape` left the dialog open.

### Changes

- **m1 (`ProgramDetailPage.tsx`, no `ui/Dialog.tsx` edits, zero timers):**
  - Added an `onKeyDown` handler on `<Link>` in `ProgramDayExerciseLinks` for plain `Enter` when `isDirty` (ignores
    `repeat` and modifier keys): calls `event.preventDefault()` and `onGuardLeave(slot.exerciseId)`. Cancelling the
    `keydown` default prevents WebKit's synthetic `click(detail=0, pointerType="")`, so React Aria stays in
    `'keyboard'` modality and opens the dialog with synchronous focus.
  - Added `autoFocus` to the safe `Keep editing` `<Button>` in `ProgramDetailPage.tsx`'s `AlertDialog` so focus lands
    immediately on `Keep editing` with a visible focus ring; `Escape` and `Keep editing` both return focus to the link.
  - Re-running the 6-scenario `iphone-webkit` matrix passed 6/6 immediately (`BUTTON:Keep editing`, `inDlg=true`,
    `Escape` -> `dlgPresent=false` and `active=A:Barbell Bench Press`).
- **Tests (`e2e/nav-exercise-links.spec.ts`):**
  - m1: after `Enter` on a link of a dirty saved program, immediately asserted `document.activeElement` is inside
    `[role="alertdialog"]`, then `Escape` hides the dialog and returns focus to the link.
  - n1: asserted focus returns to the link after `Keep editing`, and added a loop over `/train/programs/new?template=`
    making the template form dirty via schedule (`Rotation`), weekday (`Wed`), start date (`2027-01-04`), deload
    (`Off`), and name (`Custom Upper / Lower`), verifying each opens the dialog.
  - n2: scoped `routineRows` to `page.getByRole('region', { name: /^Program routines/ }).locator('ol > li')`.

### Fail-before proof on `iphone-webkit` (`nav-exercise-links.spec.ts -g "program exercise links guard"`)

- **Reverted (`6d814f8` `ProgramDetailPage.tsx`, new tests kept, rebuilt):** **1 failed** (25.8s, load
  `50.53, 54.96, 58.91`) at line 384 (`expect(focusedOnSecondEnter).toBe(true)` received `false`).
- **Restored (fixed `ProgramDetailPage.tsx`, rebuilt):** **1 passed** (58.0s, load `56.55, 55.92, 59.06`).

### Fix-round 2 pictures (`.shots/NAV-D/fix2/` + `.shots/NAV-D/index.html`)

- `before-enter-focus__390-light-100.png` (`6d814f8`, `iphone-webkit` 390×844 light): focus ring stays on
  `Barbell Bench Press` behind the modal scrim (`activeElement = A:Barbell Bench Press`, `inDlg=false`).
- `after-enter-focus__390-light-100.png` (fix round 2, `iphone-webkit` 390×844 light): focus ring moves immediately
  onto `Keep editing` inside the dialog (`activeElement = BUTTON:Keep editing`, `inDlg=true`).

### Fix-round 2 commands run (with result and load 1/5/15 min)

- `df -h /`: 16 GB free (above 10 GB floor).
- `git fetch origin && git merge --ff-only origin/Kav1n/nav-d-fix-check`: fast-forwarded to `6d814f8`.
- `nice -n 10 npm run build` (`6d814f8`): exit 0 (2.87s, SW 89ms, 338 precache).
- Focus measurement probes (`iphone-webkit`, `desktop-chromium`, `desktop-webkit`; temporary specs deleted): reproduced
  m1 6/6 on `iphone-webkit` (load `54.07, 53.12, 59.77`), traced `runAfterTransition` 677 ms delay (load
  `70.33, 60.19, 61.59`), and verified 6/6 immediate pass after fix (load `55.49, 59.82, 61.02`).
- `npx prettier --check` on changed files + 0 added lines over 120 chars + `docs/notes/NAV-D.md` <= 120 chars: exit 0.
- `npm run typecheck`: exit 0 (load `54.25, 54.74, 57.14`).
- `LINT_BASE=8a02a8b npm run lint:changed` (11 files): exit 0 (load `54.25, 54.74, 57.14`).
- `nice -n 10 npm run build` + `npm run check:bundle`: exit 0, PASS `187.75 KB` gzip (`12.25 KB` headroom).
- `e2e/nav-exercise-links.spec.ts` (`desktop-chromium`): **6 passed, 0 failed, 0 skipped**, 53.0s (load
  `49.35, 54.89, 58.30`).
- `e2e/nav-exercise-links.spec.ts` (`iphone-webkit`): **6 passed, 0 failed, 0 skipped**, 1.6m (load
  `45.76, 52.86, 57.40`).
- `e2e/nav-exercise-links.spec.ts` (`desktop-webkit`): **6 passed, 0 failed, 0 skipped**, 1.4m (load
  `57.42, 54.44, 57.47`).
- `e2e/training-programs.spec.ts` (`iphone-webkit`): **7 passed, 0 failed, 0 skipped**, 1.1m (load
  `59.37, 56.06, 57.79`).
- Fix-round 2 focus shots (`iphone-webkit`): after (9.6s, load `60.20, 57.62, 59.37`) + before on `6d814f8` (8.0s,
  load `58.60, 57.36, 59.26`), restored tip and rebuilt.

## Open issues and follow-ups

- **Older program-editor leave paths (from review M1 "Related, older"):** `Cancel` (`ProgramDetailPage.tsx`) and the
  `PageHeader` back link on `/train/programs/$id` leave without an unsaved-changes prompt; this predates NAV-D and was
  kept out of scope here. A small follow-up can wire both to the same `dirty` flag and `pendingLeave` AlertDialog.
- **Workout not-found `<h1>` (`Q4-BUG-1`):** `/train/workout/$id` remains a `test.fixme` in `e2e/a11y/axe.spec.ts`;
  NAV-B's fix round adds that `<h1>`.
- **Back from exercise page:** NAV-B owns `ExerciseDetailPage.tsx` and `/progress/exercise/$id`'s Back target so Back
  returns to the actual originating routine, program, or Progress page.
