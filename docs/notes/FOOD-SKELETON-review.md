# FOOD-SKELETON review (db320826..394ebb31)

**Verdict: READY.** No blocking finding. The range holds one test file and one note; no app code.

## The cause: confirmed

- `apps/web/src/features/nutrition/diary/DiaryPage.tsx:258-269,391-396`: going from unknown to known targets only
  changes the placeholder's `min-h-*` class. A `childList` observer does not fire for that.
- Probe (desktop Chromium, 390×844, 200% text, targets on, one natural load): 536 px arrived with a `childList` record,
  828 px with `attributes:class` only. In that run the old observer still read 828, from a later unrelated node change.
  So it reads 828 only when such a change happens in time. I agree with accepting no forced failing run.

## Can a user see the 536 → 828 step? No

- `apps/web/src/ui/Feedback.tsx:56-66`: with `lines={2}` the placeholder has no background. Only two bars at its top
  are drawn, so the extra height paints nothing.
- `DiaryPage.tsx:389-396`: it is the only child of the content column, so nothing is below it.
- Probe: with the targets read held, the class was changed by hand and every element's box compared, at 390×844 (100%
  and 200%), 1024×768 (100%) and 1440×900 (100% and 200%). Only the placeholder's containers grew, plus two 1×1 boxes
  at x = -1 (off screen). The desktop Add Food pane, header and bars did not move. `clientWidth` did not change.
- At 1024 px and wider the diary column has a right border (`DiaryPage.tsx:70-71`). It lengthens only once the content
  is taller than the window, so below the fold.

"536 px" is not only the unknown-targets height: targets off with a week strip uses the same class
(`DiaryPage.tsx:259-262`). The forced tests seed targets on, so this does not affect them.

## Test change

- Coverage: the 15% check is still made at 390×844, 200% text, targets on, the only case the old test checked. It now
  runs on all three projects instead of Chromium only. The four CLS tests keep their sizes, modes and limit.
- Placeholder height changed for a moment, then restored (desktop Chromium, "totals arrive last"):
  - 25.875rem → 20.7rem (-20%): **fails**, 662 px against a 942 px card, 29.7%.
  - 25.875rem → 31.05rem (+20%): passes. The settled placeholder is 12.1% under the card, so a taller one gets closer
    to it first. This follows from the unchanged 15% limit and was true of the old check too.
- `holdReads`: each test has its own browser context, so a hold cannot reach another test. No fixed waits in it or in
  the new tests. 60 of 60 passed on WebKit and Chromium together.

## Findings (all minor, none blocks merging)

1. Low, `e2e/nutrition-layout.spec.ts:616-627`: neither forced test watches the 536 → 828 step itself. In the "totals
   last" order the header is first measured after the step; in the "targets last" order the targets are held until the
   end. So `docs/notes/FOOD-SKELETON.md:19-20` ("the forced tests check this in both orders") says more than the tests
   do for that step. The claim itself holds (probe above).
2. Low, `e2e/nutrition-layout.spec.ts:595`: the forced tests run at 390×844 only; no committed test covers the desktop
   columns.
3. Nit, `e2e/nutrition-layout.spec.ts:40-68`: `holdReads` has no `onabort`/`onerror` on the transaction and `open` is
   hard-coded to `castiron`. A wrong store or an abort would show as a test timeout, not a clear error.

## Checks

| Check | Result |
|---|---|
| `format:check`, `typecheck`, `lint` | pass |
| `build` | pass |
| New forced-order tests, three projects, `--repeat-each=10` | 60 passed |
| 200% targets-on CLS test, desktop Chromium, `--repeat-each=30` | 30 passed |
| Whole `nutrition-layout.spec.ts`, three projects | 41 passed, 10 skipped |
| Temporary probes (cause, geometry), desktop Chromium | 6 passed, then deleted |

Not rerun: unit tests, `check:case`, `check:bundle`, full CI.

## Unproven

- No real iPhone, and no real Windows or macOS window. The geometry probe ran on headless Chromium only, which does
  not show a classic scrollbar taking width. If the step made a short desktop window start scrolling, such a scrollbar
  could shift the page a moment before the taller card would have done the same.
- The old failure was not forced or reproduced here.
- The builder's probe counts (27 and 3 of 30) and its failed hold attempts were not repeated.
