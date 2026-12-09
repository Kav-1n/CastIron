# Open follow-ups after batch 16

_Coordinator note (server coordinator), 2026-12-09, written at the batch 16 merge. None of these items blocks the
private preview or the deploy. Each item names its source; a file name without a folder is a note in `docs/notes/`.
Take them up as small tasks after the final gate: an Opus or Neon author, a review by the other model family, and
Kavin's UI rules for UI items (keep or reduce taps, keep back links, keep key actions where users look)._

## From the batch 16 reviews (current on `1a747f0`)
- **Toast at 320 px with 200% text:** the shared `ToastCard` (`apps/web/src/ui/Toast.tsx:314,380`) uses rem-scaled
  insets, padding, gaps and icon, which leave about 76 px for the text, so it shows one word per line
  (`NAV-A-P9-fix-check.md:68-69`).
- **Add sheet swipe:** the shared `Sheet` has no swipe-down dismiss; tapping outside it, Escape and Close work
  (`NAV-A-P9-review.md`, minor 2).
- **NAV-D guards:** the program dialog focuses Keep editing while the routine dialog focuses the dialog itself (N1),
  and the routine editor link has only `onClick` (N2) (`NAV-D-fix2-check.md`).
- **NAV-B open items:** `usePinGuard` for the logger's sticky header at 320 × 568 with 200% text, its hooks out of
  `ui/PageHeader.tsx` into `ui/navBack.ts`, and a `--floating-w` token for the desktop floating width (`Shell.tsx`
  `lg:w-[380px]` and `CustomExerciseEditor.tsx:554`) (`NAV-B.md:174-178`).
- **Shell Q3-1-7** (`e2e/shell.spec.ts:1179-1228`) has 8 px to spare above the floating bar (`FLOATING_GAP_PX` is 8,
  was 24): firm up the test's scroll settle rather than raise the gap (`NAV-B-recheck.md`).
- **RadioGroup:** a card revealed upward with no sticky bar can stop with its focus ring 4 px above the viewport on
  WebKit (`RadioGroup.tsx:133-135`; drop the `topLimit > 0` guard), and the RR-2 comment at
  `components.test.tsx:1058-1060` promises a check the test does not make (`B16-UIKIT-recheck2.md`, n-1 and n-2).
- **Tabs test:** the RR-1 test in `e2e/ui-kit.spec.ts` waits a fixed 100 ms after each text-size change and checks
  once; move it to `expect.poll` on the selected tab's box if it flakes on iphone-webkit (`B16-UIKIT2.md`).
- **Chart year labels:** `YEAR_LABEL_RE` (`apps/web/src/ui/ChartContainer.tsx:73`) misses non-Latin digits, so those
  locales keep the old spacing (`B16-UIKIT2-review.md`, n5).
- **Sync:** the cross-tab stale sign-out mark, present before batch 16 (`B16-SYNC.md`, `B16-SYNC-review.md`).
- **Food:** `DiaryPage.tsx` still has 5 lines over 120 characters (`B16-FOOD-review.md:139`); in the 390 px, 200%
  pictures the Fat row stays on one line while the other rows wrap (`Progress.tsx:63`, `B16-FOOD-review.md:134`).
- **Progress at 320 px with 200% text** scrolls sideways because of the heat map (`NAV-A.md:379`).
- **Photos:** `PhotosPage` could take `?add=1`, so "Add progress photo" opens the picker at once (`NAV-A.md:430`).
- **Training nits:** `stickyFit.ts:4` is 121 characters, `weightLengthStep` in `SetRow.tsx:154-161`, and the
  forced-colours `NumberField` border (`B16-TRAIN-review.md`, nits 2 to 4).
- **Doc nits:** `NAV-A.md:496` should cite 187.76 KB for `8a02a8b` (`NAV-A-P9-fix-check.md`); the author line in
  `B16-TRAIN.md:3` (`B16-TRAIN-review.md`, nit 1); `FIX-K85-K86.md` changes words although it says "wrapping only",
  and a stale comment at `MuscleMap.tsx:53-54` (`MM-1N-review.md`, n1 and n2); the Licences before and after pictures
  do not show the change (`NAV-C-fix-check.md`, N1).
- **Flaky under load:** `e2e/a11y/keyboard.spec.ts:328` on WebKit, `e2e/progress-overview.spec.ts:365`, and
  `e2e/nutrition-add.spec.ts:168` on iphone-webkit; each passes when run alone.
- **npm audit:** 4 moderate advisories in glob and minimatch under workbox-build (build time only).

## From the batch 16 CI fix round (`B16-CI-FIX.md`)
- **Back stack in other tabs:** "Sign out & remove data" and "Delete account" without a local copy clear this tab's
  back stack (`castiron.navStack.v1`), but other open tabs keep their own (sessionStorage is per tab) until they
  close. The stack can hold page titles (workout, routine and food names), button names, History filters and search
  text in its links. A cross-tab clear needs a message from the stack (item 2).
- **Exercise history panel:** its loading state is now one text line, like the empty state at desktop width. At
  390 px the empty text wraps to two lines, so the cards below still move 21 px (54 px before), and an exercise with
  history still grows when its stats arrive (item 4; pictures in `.shots/B16-CI-FIX/item4/`).
- **Scan title:** the curated "Scan barcode" back title was checked in the code, not in a browser (item 3).
- **Bundle budget:** 6.79 KB headroom after batch 16 (12.24 KB at batch 15b). New work should pay for its bytes or
  raise the budget on purpose.

## Carried over from earlier reviews (not re-checked after batch 16)
- K73 (R2F's 4 s catalog wait can repeat for every query while IndexedDB is wedged) and R2F nit-2 (`R2F-review.md`,
  `R2F2-review.md`); K39, K43 and the other open rows in `docs/KNOWN_ISSUES.md`.
- Q3F-3a F5 (`FinishSummarySheet.tsx:370-374`, `Q3F-3a-recheck.md`); Q3F-3b n-6 (`programs/actions.ts`, `Q3F-3b.md`).
- Q3F-1 n-1: the `/diagnostics` heading breaks a word at 320 px with 200% text (`Q3F-1-check2.md:28`); NAV-C changed
  that page's header, so check it first.
- The K68 review's minors F1 to F3 (`K68-review.md`); NAV-1 n1, a bare `catch` in `e2e/visual/nav.visual.ts:71-77`
  (`NAV-1-confirm.md`); the R1F review's n-1, a 220-character comment in `e2e/chunk-recover.spec.ts:10`
  (`R1F-review.md`).
- On the not-found program page, the EmptyState button and the header link do the same thing with nearly the same
  name (`NAV-D-review.md:136`).
- The TR-6 timing assertion in `training/training.test.ts` can fail under load (`B1.md:599`).
- Item 4 of "Exact next steps" in the 2026-12-08 22:22 part of `docs/STATUS.md`: the `MiniBarChart` wrappers, new app
  icons, the `noticeHints.ts` parity test, the notice chunk, the perf-mode helper, a trace setting, `pwa.ts`
  `reg.update()`, the K57, K65 and K67 nits, and the rest of that list.
