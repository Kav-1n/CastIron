# FIX-K85-K86 review

- **Reviewed:** `Kav1n/fix-k85-k86` at `cc53229b4022281dc0b0b7ccd2cdd5cb075630d9` (gemini-4-neon), base `b12cf60`.
  Commits `db3e448` fix(training), `cb591b1` test(e2e), `cc53229` the note.
- **Reviewer:** Claude Opus (Orca task `task_8bfb5f799beb`), 2026-12-09 07:18–07:40 UTC.
- **Verdict: PASS WITH NITS.** Blocking 0, major 0, minor 1, nit 1.

Both issues are fixed for the cases they were recorded for. K85: from 1024 px the split pane shows the exercise name
as an h2 under the page's one h1 ("Exercises"), in Chromium and WebKit, light and dark; the detail page keeps exactly
one name heading (its h1). K86: in the routine editor (heat mode) and for a one-line roles legend the failure message
now has the figure's exact height at 390 and 1440 px (delta 0.00 px), so Try again no longer moves the content below.
Both restored checks fail without their fix. The minor finding: the reserved height is a fixed rem formula that
assumes every legend row fits on one line, so the swap still jumps when the legend wraps (48 px on the Barbell
Deadlift page at 390 px, 44–54 px at 200 % text). It is a rare error-recovery path, so it is a follow-up, not a
reason for another fix round.

## Findings

### F1 — minor: the reservation assumes one line per legend row; a wrapping legend still jumps on Try again

- **Where:** `apps/web/src/features/training/components/MuscleMap.tsx:66-87` (`muscleMapReservedMinHeight`), used at
  `MuscleMap.tsx:134`; the legend markup it mirrors is at `MuscleMap.tsx:209-262` (`flex-wrap` rows).
- **What:** the formula adds one `--text-sm × 1.5` line per roles row and one `--text-xs × 1.5` line for the heat key.
  The real legend wraps when the muscle list or the text is long. Measured (failure card vs restored figure, desktop
  Chromium; desktop WebKit gave identical numbers):

  | Surface                                | 390, 100 % | 1440, 100 % | 390, 200 % text | 1440, 200 % text |
  | -------------------------------------- | ---------- | ----------- | --------------- | ---------------- |
  | Routine editor, heat (Probe Routine)   | 0.00       | 0.00        | **+44.00**      | **+44.00**       |
  | Exercise detail, roles (Bench Press)   | 0.00       | 0.00        | **+54.00**      | 0.00             |
  | Exercise detail, roles (Barbell Deadlift, 8 secondary muscles) | **+48.00** | 0.00 | **+234.00** | **+96.00** |

  The content below the map moves down by the same amount when the figure replaces the message (for example
  Deadlift at 390 px: next element top 606.9 → 654.9 px). 200 % text is set as the root font size (`html { font-size:
  200% }`), which scales every rem the formula uses, so the extra height is purely the wrapping.
- **Why it matters:** K86 is "the swap shifts the content"; the fix removes it for the recorded case but not in
  general, and the derivation duplicates Tailwind classes by hand (`gap-3`, `gap-1.5`, `--text-sm × 1.5`), so the next
  change to the legend can reopen K86 silently. The unit test (`MuscleMap.test.tsx:283-317`) only pins the formula's
  strings, and the E2E check (`e2e/chunk-unload.spec.ts:184,193`) covers only the one-line heat key. Impact is limited:
  the path needs a failed chunk download and a tap on Try again, and nothing is lost or overlapped.
- **Suggested fix (follow-up issue):** keep the legend and caption out of the swapped area. The legend and caption
  do not depend on the lazy canvas chunk, so the boundary can wrap only the SVG stage (fixed `MUSCLE_MAP_SVG_STYLE`
  height) while the legend renders in both states; then the reserved height is the SVG height alone and cannot drift.
  The `role="img"` concern at `MuscleMap.tsx:124-125` can be kept by putting the boundary as a sibling of the image
  root inside a wrapper, not inside it. If that is too large, at least reserve for wrapping (for example measure the
  legend once with a `ResizeObserver` and pass it as `minHeight`) and add a roles-mode case with a long secondary list
  at 390 px to `chunk-unload.spec.ts`.

### F2 — nit: seven added lines over 120 characters in the author's note

- **Where:** `docs/notes/FIX-K85-K86.md` (the measurement table header, the two fail-before command lines, the K85
  failure line and the E2E result table rows). The code and spec changes have no line over 120 characters.
- **Why:** the 120-character rule applies to added lines; the note is still readable.
- **Suggested fix:** wrap or shorten those lines the next time the note is touched; no fix round needed.

## Step 1 — state and scope

- `git switch --detach origin/Kav1n/fix-k85-k86`: HEAD `cc53229` equals origin; the tree was clean. The lock file is
  unchanged against `b12cf60`.
- `git diff --stat b12cf60 cc53229`: 8 files, +267/−28. All are in the allowed list except
  `apps/web/src/features/training/components/MovementGlyph.integration.test.tsx` (+15). That file is the unit test of
  the exercise detail hero (it renders `ExerciseDetailView` with `showTitle` and checks the h2 and the 56 px badge), so
  it belongs to K85; accepted, not a finding.
  - `ExerciseDetailView.tsx`: only the hero (the `showTitle` prop, `HERO_TITLE_CLASS`, the h2 at line 165).
  - `ExercisesPage.tsx`: one line (`:300`, `showTitle` on the pane).
  - `MuscleMap.tsx`, `MuscleMap.test.tsx`, `e2e/chunk-unload.spec.ts`, `e2e/training-glyphs.spec.ts`,
    `docs/notes/FIX-K85-K86.md`.
- `npm run build`: rc 0 (load 15.2).

## Step 2 — soundness

### 2a K85 (probe, 1440×900 unless noted)

| Check | desktop-chromium | desktop-webkit |
| --- | --- | --- |
| After clicking "Arnold Press" (light): h1 count / text | 1 / "Exercises" | 1 / "Exercises" |
| Pane h2 with the name | yes, 22 px / 700, `rgb(20,24,31)` | yes, same |
| Same in dark | 1 h1; h2 22 px / 700, `rgb(241,244,248)` | same |
| Heading order (below) | H1, then H2 Arnold Press and the four section h2s | same |
| URL after the click | `/train/exercises?selected=fx%3AArnold_Dumbbell_Press` | same |
| Badge | 56×56 at (1021,105); h2 at x 1089, top-aligned with the badge | same |
| 1023×900 | navigates to `/train/exercises/fx%3A…`, list hidden, name is the h1, no name h2 | same |
| 1024×900 | stays on the list (`?selected=`), name is the pane h2, no name h1 | same |
| Detail page (Barbell Deadlift) at 390 and 1440 | 1 h1 with the name; no other name heading | same |

Heading order in the split pane: H1 Exercises, H2 Arnold Press, H2 Muscles & setup, H2 Instructions, H2 History &
PRs, H2 Exercise preferences. The detail page was opened at `/train/exercises/fx:Barbell_Deadlift`.

- Code: `ExerciseDetailView.tsx:163-176`. The h2 sits first in the existing badges row (`flex-wrap … empty:hidden`),
  so with `showTitle` off (the detail page, `ExerciseDetailPage.tsx:90`) the row renders exactly as at `b12cf60`; the
  badge (`:160`, size 56), aliases and the needs line are untouched. With Custom/Archived badges the h2 and the badge
  pills share one wrapping row, which reads as a title with tags.
- Kavin's rule: no tap added or removed, the back link and the Custom exercise button are where they were.

### 2b K86

- The reservation is derived, not a fixed number: `muscleMapReservedMinHeight` builds `calc(<SVG height> + Xrem)`
  from the mode, the legend flag and which roles rows are present (`MuscleMap.tsx:66-87`). It mirrors the Tailwind
  sizes by hand rather than reading them from the DOM (see F1).
- Measured at 100 % text (desktop-chromium; desktop-webkit identical): routine editor heat 390: 361.89 = 361.89;
  1440: 373.81 = 373.81. Exercise detail roles (two one-line rows) 390: 384.56 = 384.56; 1440: 420.00 = 420.00. The
  author's numbers are reproduced exactly. No visible jump on Try again in these cases: the next element's top is
  unchanged (heat 390: 1926.5 → 1926.5 px; roles 390: 606.9 → 606.9 px).
- Not within 8 px: wrapped legends (Deadlift at 390 px, +48) and 200 % text (+44 to +234); see F1.
- The new outer `div` with `container-type: inline-size` (`MuscleMap.tsx:130`) does not change the normal figure: the
  figure boxes with `b12cf60`'s `MuscleMap.tsx` and with `cc53229` are identical to the pixel on all six surfaces
  (for example heat 390: 340×361.89 at (25,1548.56); roles Deadlift 390: 332×432.56).

### 2c Do the restored checks test behaviour, and fail without their fix?

- `e2e/training-glyphs.spec.ts:96-100`: from 1024 px it now asserts a visible h2 with the clicked row's name, which
  is the user-visible behaviour (the row is chosen so its glyph differs from the first, so the pane must change).
  Fails without the fix (below).
- `e2e/chunk-unload.spec.ts:163-193`: the annotation-only `known-issue` is replaced by two assertions, card vs figure
  at 1440 (`:184`) and at 390 (`:193`), each ≤ 8 px. Comparing like with like at both widths is stricter than one
  comparison; the 2-rAF `waitForLayout` (`:9-20`) only lets WebKit settle container-query units and does not mask a
  difference. Fails without the fix (below). Limitation: only the heat mode with a one-line key is covered (F1).
- Unit tests: `MovementGlyph.integration.test.tsx` checks the h2 role and name and the 56 px badge (behaviour);
  `MuscleMap.test.tsx:283-317` checks the formula strings only.

## Step 3 — break-and-revert (desktop-chromium, `--workers=1 --retries=0 --trace=off`)

- **K85:** put back `b12cf60`'s `ExercisesPage.tsx` and `ExerciseDetailView.tsx`, build, run
  `training-glyphs.spec.ts -g "project's own size"` (load 48.6): **FAIL** at line 97,
  `getByRole('heading', { name: '90/90 Hamstring', level: 2 })` not found. Restored: PASS (4 passed in step 5).
- **K86:** put back `b12cf60`'s `MuscleMap.tsx`, build, run `chunk-unload.spec.ts -g "K57-M1"` (load 49.1):
  **FAIL**, `Expected <= 8, Received 15.8125`. Restored: PASS (3 passed, 1 skipped in step 5).

Tally: 2 of 2 checks fail without their fix and pass with it. After the restore `git diff HEAD` was empty (0 lines)
and the app was rebuilt (rc 0) before the step 5 runs.

## Step 4 — static checks

| Check | Result | Load |
| --- | --- | --- |
| `npx prettier --check` (8 changed files) | pass | 22.9 |
| Added lines over 120 characters | 0 in code and specs; 7 in the author's note (F2) | — |
| `npm run typecheck` | rc 0 | 22.9 |
| `LINT_BASE=b12cf60 npm run lint:changed` | rc 0 (7 files linted) | 22.9 |
| Vitest on the 2 touched unit test files (`--maxWorkers=2`) | 2 files, 10 tests passed | 33.6 |
| `npm run check:bundle` | PASS, 12.24 KB headroom = 187.76 KB, as the author claims | 35.9 |

## Step 5 — E2E (each spec file alone, `nice -n 10`, `--workers=1 --retries=0 --trace=off`)

| Spec | Project | Result | Load at start |
| --- | --- | --- | --- |
| `training-glyphs.spec.ts` | desktop-chromium | 4 passed (36.1 s) | 40.9 |
| `training-glyphs.spec.ts` | iphone-webkit | 3 passed, 1 skipped (expected: the extra phone run) | 42.7 |
| `training-glyphs.spec.ts` | desktop-webkit | 3 passed, 1 skipped (expected: the extra phone run) | 39.2 |
| `chunk-unload.spec.ts` | desktop-chromium | 3 passed, 1 skipped (expected: `[K57]` is WebKit-only) | 44.8 |
| `chunk-unload.spec.ts` | iphone-webkit | 4 passed (51.4 s) | 43.8 |
| `muscle-colours.spec.ts` | desktop-chromium | 3 passed (39.1 s) | 46.0 |
| `training-library-gyms.spec.ts` (library list and pane) | desktop-chromium | 6 passed (47.3 s) | 53.6 |

No timeouts, so no reruns.

## Step 6 — batch-15b fit

- `refs/coord/batch15b-wip` re-fetched: now **`1defa986dc5e3db1ff3d9097280af79d3f3d2caf`** ("Merge batch 15 docs
  (9f9b1a1) into the batch 15b candidate"; it moved from `1e88825` by the batch 15 docs merge, Q4 has not joined).
  The lock file equals `cc53229`'s.
- `git switch -c tmp/fk-15b refs/coord/batch15b-wip` then `git merge --no-ff origin/Kav1n/fix-k85-k86`: **no
  conflicts** (8 files, +267/−28), merge `7e20438` (local only).
- Build and specs on the merge: see the table below. Then `git switch --detach cc53229`, `git branch -D tmp/fk-15b`,
  rebuild.

| On the merge `7e20438` | Result | Load at start |
| --- | --- | --- |
| `npm run build` | rc 0 | 48.5 |
| `training-glyphs.spec.ts`, desktop-chromium | 4 passed (29.1 s) | 48.5 |
| `chunk-unload.spec.ts`, desktop-chromium | 3 passed, 1 skipped (expected `[K57]`) | 48.8 |

The temporary branch is deleted; the worktree is back at `cc53229` and rebuilt (rc 0). FIX-K85-K86 fits batch 15b.

## Step 7 — pictures

Author's PNGs (`ui-muscles/.shots/FIX-K85-K86/`, read only):

- `compare/exercise-library-1440.png`: before has no name in the pane, after shows "90/90 Hamstring" beside the
  badge, light and dark. Matches the note; nothing else changes.
- `compare/routine-recovery-390.png`: failure message and restored figure, before and after; after, the message box
  and the figure with its heat key occupy the same height and the Chest/Shoulders/Triceps list stays put. Matches.
- `before|after/exercise-library-1440-light|dark.png`: 1440×900; after shows the h2 in the pane, top-aligned with the
  56 px badge, readable in both themes; list, filters and pane otherwise identical.
- `before|after/routine-failure-390-light.png`, `routine-restored-390-light.png`: 390×844; the failure card with a
  44 px Try again, then the figure with "No sets … More sets". Nothing broken.

Own captures (`.shots/FIX-K85-K86-review/`, gitignored):

- `library-selected-1440-light|dark-desktop-chromium.png`, `library-selected-1440-light|dark-desktop-webkit.png`:
  "Arnold Press" selected; the pane shows the badge, the h2 and "Also known as: arnold db press". Good in both
  engines and themes. (The WebKit run reports the known CSP console error from Playwright's screenshot style; the
  PNGs are written.)
- `detail-390-light-desktop-webkit.png`: Barbell Deadlift detail page; one name heading in the top bar, the hero has
  the badge and aliases only. It also shows the wrapped two-line secondary list behind F1.
  `detail-390-light-desktop-chromium.png` was taken before the canvas loaded (grey placeholders); use the WebKit one.
- `routine-restored-390-light.png`: the routine editor after Try again; figure and heat key in the reserved room,
  the list below in place.

## Commands not in a table

- Probe: a temporary `e2e/_fk-probe.spec.ts` (headings, card vs figure heights, normal figure boxes), run on
  desktop-chromium (rc 0, load 29.8) and desktop-webkit (K86 rc 0; the K85 part failed only on the CSP console guard
  after collecting all data, load 35.9). Deleted after the review, with `test-results/`.
- Normal figure boxes with `b12cf60`'s `MuscleMap.tsx`: probe `-g "normal figure"`, rc 0, load 48.0.
