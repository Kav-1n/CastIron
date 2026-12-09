# NAV-D — One tap to exercise history (P5) and P2 back-link style

- **Task:** `task_b4085cbbf2a5` (Batch 16 — `docs/qa/NAV-1.md` §5 P5 both slices + P2 back-link style on owned pages)
- **Branch:** `Kav1n/nav-d-exercise-links` (cut from `refs/coord/batch15b-wip` at `582e214292e6586f927fa4d635e3cc668b6c2a`)
- **Date:** 2026-12-09

## Outcome

1. **Slice 1 — Exercise names link directly to exercise history in one tap:**
   - **Routine editor (`RoutineEditorView.tsx`):** Each exercise slot's name in the banded card header is now a real `<Link>` to `/train/exercises/$id` (`min-h-[44px]`, visible underline cue, visible focus ring, `draggable={false}` so drag-to-reorder keeps working, zero nested interactive controls, `flex-wrap` on `<h3>` so names wrap by word cleanly at `320×568` / 200% text). Following a link while unsaved edits exist triggers the editor's existing `"Discard unsaved changes?"` guard.
   - **Program day lists (`ProgramDetailPage.tsx`):** Exercise names in both starter-template preview day lists (`/train/programs/new?template=...`) and saved/custom program routine rows (`/train/programs/$id`) render via `ProgramDayExerciseLinks` as real `<Link>`s to `/train/exercises/$id` (`min-h-[44px]`, visible underline cue, visible focus ring, zero nested interactive controls; Move up / Move down / Remove icon buttons stay untouched in the row header).
   - **Progress recent personal records (`CalendarCard.tsx`):** Each exercise name in `RecentPrsList` is now a real `<RouterLink>` (`STANDALONE_LINK_CLASS`, `min-h-[44px]`, underline, focus ring) to `/progress/exercise/$id` via `exerciseHref(pr.exerciseId)`. `RecentPrsSkeleton` matches the `min-h-[44px]` loaded row height to preserve zero CLS.
2. **Slice 2 — `History & PRs` first on the exercise page (`ExerciseDetailView.tsx`):**
   - Moved `<Card title="History & PRs">` above `<Card title="Muscles & setup">` (followed by `Instructions` and `Exercise preferences`), so personal records, recent sessions, and the `Full history` link appear immediately above the fold at both mobile (`390×844`) and desktop (`1440×900`) widths while keeping headings and landmarks in natural reading order.
3. **P2 back-link style on owned pages:**
   - `ProgramsPage.tsx`: `backLink={{ to: '/train', label: 'Train', ariaLabel: 'Back to Train', showLabel: true }}`
   - `ProgramDetailPage.tsx` (both valid and not-found headers): `backLink={{ to: '/train/programs', label: 'Programs', ariaLabel: 'Back to Programs', showLabel: true }}`
   - `RoutineDetailPage.tsx`: `backLink={{ to: '/train/routines', label: 'Routines', ariaLabel: 'Back to Routines', showLabel: true }}`
   - Verified all four headers fit cleanly at `320×568` with 200% text (`>= 44 px` tall, 0 px horizontal overflow).

## Files changed

| File | Change |
|---|---|
| `apps/web/src/features/training/routines/RoutineEditorView.tsx` | Exercise slot names link to `/train/exercises/$id` with underline cue, 44 px hit target, `draggable={false}`, `flex-wrap`, and reuse of the unsaved-changes leave guard (`pendingLeave`) |
| `apps/web/src/features/training/routines/RoutineDetailPage.tsx` | P2 back link (`Routines`, `ariaLabel: 'Back to Routines'`, `showLabel: true`) |
| `apps/web/src/features/training/programs/ProgramsPage.tsx` | P2 back link (`Train`, `ariaLabel: 'Back to Train'`, `showLabel: true`) |
| `apps/web/src/features/training/programs/ProgramDetailPage.tsx` | `ProgramDayExerciseLinks` on starter-template preview and saved/custom program day rows + P2 back link on both headers (`Programs`, `ariaLabel: 'Back to Programs'`, `showLabel: true`) |
| `apps/web/src/features/training/exercises/ExerciseDetailView.tsx` | Reordered `<Card title="History & PRs">` before `<Card title="Muscles & setup">` |
| `apps/web/src/features/progress/overview/CalendarCard.tsx` | Linked recent PR exercise names to `/progress/exercise/$id` (`exerciseHref`) with `STANDALONE_LINK_CLASS` and matching 44 px skeleton rows |
| `apps/web/src/features/progress/overview/OverviewPage.test.tsx` | Asserted recent PR rows render `/progress/exercise/$id` links |
| `apps/web/src/features/training/programs/b6b1-integration.test.tsx` | Added `[NAV-D]` integration test covering card order, routine & program exercise links, unsaved-edits guard, and all P2 back links |
| `e2e/nav-exercise-links.spec.ts` | New 5-test E2E suite covering Slice 1, unsaved-edits guard, axe checks, Slice 2 card order, and P2 back links at 320×568 / 200% |
| `docs/notes/NAV-D.md` | This hand-off note |

No existing E2E specs or `e2e/visual/nav.visual.ts` required changes (all existing assertions remained valid, and `nav.visual.ts`'s `history-exercise` job now sees `History & PRs` without scrolling). No coordinator-owned docs or shared files owned by NAV-A / NAV-B / NAV-C were touched.

## Tap counts before and after (NAV-1 §5 P5 paths)

| Path (from Today; phone 390 / desktop 1440) | Before (`582e214`) | After (NAV-D) |
|---|---|---|
| Exercise history via Train → Exercises → search (type name) | `3 + typing + scroll` / `3 + typing + scroll` | **`3 + typing, no scroll` / `3 + typing, no scroll`** (`History & PRs` is now above the fold) |
| Recent PR exercise history via Progress → Recent PR row | No link (`none`) | **`2 + scroll` / `2 + scroll`** (no typing; opens `/progress/exercise/$id` with Personal records + Sessions) |
| Exercise history via a routine or program day (no typing) | No link (`none`) | **`4` / `3`** (phone: Train → Routines/Programs → item → exercise; desktop: Train hub card → item → exercise; directly **`1` tap** from any open routine or program page) |

## Decisions

1. **Link targets:**
   - Routine exercise list and program day lists open `/train/exercises/$id`, where Slice 2 now places `History & PRs` first (with `Full history` one tap away and `Muscles & setup` / preferences right below).
   - Progress recent PR rows open `/progress/exercise/$id` via `exerciseHref(pr.exerciseId)`. Verified `apps/web/src/features/progress/pages/ExercisePage.tsx` and `ExerciseDetail.tsx`: it keeps the Progress tab and `SectionNav` active, displays `Personal records`, the metric chart, and `Sessions`, and includes an `Exercise info` link to `/train/exercises/$id`. (`RecentPr` already carried `exerciseId`, so `recentPrs.ts` and `useRecentPrs.ts` did not need edits.)
2. **Unsaved routine edits choice (Step 2):**
   - Chose to **reuse `RoutineEditorView`'s existing leave guard** (`AlertDialog` with `"Discard unsaved changes?"`, `Keep editing`, `Discard changes`) rather than turning off links while dirty.
   - Rationale: keeps the visual link affordance consistent, opens in 1 tap when clean, preserves every unsaved edit when the user clicks `Keep editing`, proceeds to `/train/exercises/$id` when the user confirms `Discard changes`, and allows Cmd/Ctrl/middle-click to open the exercise in a new tab without losing edits. Works on both `/train/routines/$id` and desktop `/train/routines` split-pane.
3. **Saved program days alongside template previews:**
   - Added exercise links to both starter-template preview days (`ProgramDetailPage.tsx:704-722`) and saved/custom program routine cards (`ProgramDetailPage.tsx:724-800`) because NAV-1 §5 P5 explicitly includes opening a program via the Active Program card's `Edit` link.
4. **Word wrapping at 320×568 / 200% text:**
   - Visual inspection of `.shots/NAV-D/after/routine__320-dark-200.png` initially caught a mid-word break (`Barb / ell`) when `<h3>` was single-line flex beside `1.`. Adding `flex-wrap` to `<h3>` restored clean word wrapping (`Barbell / Bench / Press`) while keeping `1.` and the link on one line at 100% text.

## Fail-before proof (`e2e/nav-exercise-links.spec.ts`)

| Build | `desktop-chromium` | `iphone-webkit` |
|---|---|---|
| Base `582e214` (before NAV-D) | **5 failed** (1m34s, load 21.09) | **5 failed** (1m36s, load 18.90) |
| Tip (`Kav1n/nav-d-exercise-links`) | **5 passed** (32.4s, load 42.90) | **5 passed** (53.9s, load 46.00) |

On base `582e214`, all five tests failed on their first assertions: missing exercise links in routines, programs, and Progress recent PRs; `History & PRs` positioned after `Muscles & setup`; and missing `Back to Train` visible P2 back link.

## Pictures

Before (`582e214`) and after (NAV-D) screenshots are saved in `.shots/NAV-D/` (`before/`, `after/`, and `.shots/NAV-D/index.html` displaying all 12 labelled side-by-side pairs):

- **Surfaces (4):** `routine` (`/train/routines/$id`), `program` (`/train/programs/$id`), `progress-prs` (`/progress`), `exercise` (`/train/exercises/$id`).
- **Viewports / themes (3 each):** `390×844` light 100% (`iphone-webkit`), `320×568` dark 200% (`iphone-webkit`), `1440×900` light 100% (`desktop-chromium`).

## Commands run

All bash commands ran with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4963`. All Playwright runs used `nice -n 10`, `timeout`, `--workers=1 --retries=0 --trace=off`; multi-spec runs ran through `/home/kav1nraavii/orca/shared/heavy.sh`.

| Command | Result | Load (1/5/15 min) |
|---|---|---|
| `nice -n 10 npm run build` (base `582e214`) | exit 0 (2.22 s, SW 85 ms, 338 precache) | — |
| Before pictures capture (`iphone-webkit`, `desktop-chromium`) | 8 + 4 = 12 PNGs in `.shots/NAV-D/before/` | `22.97, 22.47, 22.12` / `22.48, 22.46, 22.13` |
| Fail-before: `e2e/nav-exercise-links.spec.ts` on base `582e214` (`desktop-chromium`) | **5 failed** (1m34s) | `21.09, 22.40, 22.18` |
| Fail-before: `e2e/nav-exercise-links.spec.ts` on base `582e214` (`iphone-webkit`) | **5 failed** (1m36s) | `18.90, 21.83, 22.04` |
| `npx prettier --check` (9 changed files) | exit 0 (clean) | — |
| `npm run typecheck` | exit 0 | — |
| `LINT_BASE=582e214 npm run lint:changed` (9 files) | exit 0 | — |
| `cd apps/web && npx vitest run --maxWorkers=2` (5 touched test files) | **5 files, 62 passed** (43.31 s) | — |
| `nice -n 10 npm run build` (tip) | exit 0 (2.56 s, SW 119 ms, 338 precache) | — |
| `npm run check:bundle` | PASS, `187.76 KB` gzip (`12.24 KB` headroom) | — |
| `e2e/nav-exercise-links.spec.ts` (`desktop-chromium`, heavy.sh & final post-polish) | **5 passed** (54.5 s / 32.4 s) | `75.31, 51.95, 34.83` / `42.90, 44.60, 42.08` |
| `e2e/training-routines.spec.ts` (`desktop-chromium`, heavy.sh) | **6 passed** (1.1 m) | `79.24, 57.17, 37.69` |
| `e2e/training-programs.spec.ts` (`desktop-chromium`, heavy.sh) | **7 passed** (1.2 m) | `70.36, 59.15, 39.79` |
| `e2e/progress-overview.spec.ts` (`desktop-chromium`, heavy.sh) | **13 passed** (1.9 m) | `62.97, 59.68, 41.51` |
| `e2e/progress-exercise.spec.ts` (`desktop-chromium`, heavy.sh) | **7 passed** (50.4 s) | `70.09, 63.81, 45.24` |
| `e2e/training-library-gyms.spec.ts` (`desktop-chromium`, heavy.sh) | **6 passed** (1.1 m) | `68.13, 64.40, 46.52` |
| `e2e/training-glyphs.spec.ts` (`desktop-chromium`, heavy.sh) | **2 passed, 2 failed (pre-existing on `582e214`, see Open issues)** (47.2 s) | `64.33, 63.67, 47.55` |
| `e2e/muscle-colours.spec.ts` (`desktop-chromium`, heavy.sh) | **3 passed** (32.1 s) | `54.60, 38.15, 38.71` |
| `e2e/ui-refresh-training.spec.ts` (`desktop-chromium`, heavy.sh) | **27 passed** (4.0 m) | `50.79, 39.19, 39.05` |
| `e2e/training-routines.spec.ts` (`iphone-webkit`, heavy.sh) | **6 passed** (1.1 m) | `44.70, 41.56, 40.03` |
| `e2e/nav-exercise-links.spec.ts` (`iphone-webkit`, initial & final post-polish) | **5 passed** (1.2 m / 53.9 s) | `50.64, 35.71, 27.42` / `46.00, 45.66, 42.73` |
| After pictures capture (`iphone-webkit`, `desktop-chromium`) | 8 + 4 = 12 PNGs in `.shots/NAV-D/after/` + `index.html` | `43.29, 44.91, 42.08` / `51.02, 45.35, 41.64` |

## Open issues and follow-ups

- **Pre-existing failure on `refs/coord/batch15b-wip` (`582e214`) in `e2e/training-glyphs.spec.ts:94,102`:** Tests 1 and 2 assert `page.getByRole('heading', { level: 2, name, exact: true })` in the exercise detail view, but Q3F-3d (`Q3-3-18`, already in `582e214`) intentionally removed that duplicate `<h2>` from `ExerciseDetailView.tsx:150-151` because the page header `<h1>` carries the name. Left untouched in NAV-D since it is unrelated to P5/P2; recommend updating `training-glyphs.spec.ts` in a dedicated fix or alongside NAV-C (`ExercisesPage.tsx`).
- **Back from exercise page:** NAV-B owns `ExerciseDetailPage.tsx` and `/progress/exercise/$id`'s Back target so Back returns to the actual originating routine, program, or Progress page.
