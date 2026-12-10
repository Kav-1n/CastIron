# FIX-RO-LOOP — ResizeObserver loop on /progress/nutrition (CI 18 v1)

Worker: claude-opus (Orca task task_21592b2f7066). Branch `Kav1n/fix-ro-loop`, from
`origin/Kav1n/feat-fitness-nutrition-app` at ffac5161.

## Outcome

- **Cause: the app's own ResizeObserver set-up, not batch 18.** The "Days shown" SegmentedControl on Progress →
  Nutrition watched its parent with a ResizeObserver, and that parent was the whole page column
  (`div.flex.flex-col.gap-5`, DOM depth 12, 348 → 1716 → 2604 px tall while the page fills in). When anything grows
  the page column while ResizeObserver callbacks run, the column's notification can no longer be delivered in that
  frame (its depth is not deeper than the shallowest target already delivered), and WebKit throws
  `ResizeObserver loop completed with undelivered notifications.` as a page error. The console guard fails the test.
- /progress/nutrition is the only one of the four routes in theme.spec.ts:965 where the control sits directly in the
  page column; Volume, Strength and the chart headers put it inside a one-row flex container.
- **Fix:** wrap the control in `<div className="flex flex-col">` in `NutritionDetail.tsx`, so the observed parent is
  one row tall. The flex column keeps the control's layout exactly as it was (measured, below). No change to taps,
  links, actions or visuals.
- **Regression test** (`e2e/progress-nutrition.spec.ts`, "the range control does not watch the page column, …"):
  grows the page column by 2 px from inside a ResizeObserver callback and collects window `error` events. It fails
  before the fix on all three projects with exactly the CI message and passes after.
- The natural trigger in CI (what grew the column mid-frame at load ~30) was **not reproduced** in 80 loop runs and
  40 probe runs (below). The test makes that situation deterministic instead of waiting for the race.

## Evidence

### Instrumentation (not a guess)

An init script wrapped `window.ResizeObserver` and logged every observer (callback source and creation stack), every
delivery (frame, targets with DOM depth and size), observations still changed after each callback and after its
microtasks, and the page error. Observers on /progress/nutrition (iphone-webkit, 390 px, dark):

- Shell floating-room `update` on the fixed aside "Active session controls" (d6).
- chrome.tsx SectionNav `reveal` on the current tab link (d14) and its list (d12); writes only `scrollLeft`.
- PageHeader pin guard on the header (d10); only `setState`.
- **SegmentedControl `evaluateLayout` on its layout parent = the page column (d12) and on the radiogroup (d14).**
  It reads only, then `setLayout` (async React lane) and an rAF recheck. Because it watches the page column, every
  change to the page height is a shallow observation.
- ChartContainer on each of the two chart hosts (d15); calls `uPlot.setSize`.
- In the frame where the two charts mount, the column (d12) and both chart hosts (d15) are delivered together,
  which is the frame shape the CI failure points at.

### The CI failure (trace of CI 18 v1, theme.spec.ts:965 axe [dark], iphone-webkit)

- goto /progress/nutrition, h1 visible, settle-animations, then the axe injection (a ~115 ms task) at load ~30.
- Screencast: skeleton at 3455738; content committed (charts with empty hosts) at 3455864; `pageerror` at 3455878,
  i.e. in the first rendering update after the skeleton → content commit, while the page column was growing.

### Ruled out

- **ChartContainer `setSize`:** setting both chart hosts to 300, 250.5, 200 px and back (the RO width differs from the
  build width each time) changed neither host height (220/220) nor the column (2604.39); no loop error.
- **Second chart building before uPlot's CSS applies:** the Vite preload helper memoizes the CSS promise per href.
- **Synchronous app writes in callbacks:** no app callback changes a size synchronously; React updates from the
  callbacks are default-lane and commit in a later task.

### Repeat loops (theme.spec.ts:965 on iphone-webkit, `--repeat-each=20`, through heavy.sh, own build per variant)

`:965` matches the light and the dark test, so 40 runs per variant. Each loop was followed by 15 runs of the
instrumented probe (four Progress routes with axe, 30 ms main-thread busy loop every 50 ms).

- Batch 18 (bf267bad, `refs/coord/batch18`), output `test-results-roloop-b18`: 40 passed, 0 failed; probe 15 passed,
  0 ResizeObserver errors. 05:34:21–05:46:00 UTC, load 12.6 at start, 36.6 and 44.7 later (report only).
- Base (ffac5161), output `test-results-roloop-base`: 40 passed, 0 failed; probe 15 passed, 0
  ResizeObserver errors. 05:47:28–05:59:07 UTC, load 45.7 at start, 29.9 and 12.6 later (report only).
- Single probe runs before the loops: 10 runs at load 12–22 with 0, 15, 30, 45 and 60 ms pressure: 0 errors.

So batch 18 is not involved: its app diff does not touch Progress, RadioGroup, ChartContainer, Shell, chrome or
PageHeader, and neither variant reproduced the failure on its own.

### Deterministic repro of the mechanism (synthetic probe, base build, iphone-webkit)

Append a 10 px div to the page column, observe it, and in its callback grow a sibling by 2 px:

- /progress/nutrition: `ResizeObserver loop completed with undelivered notifications.` Delivered: column (d12) and
  the probe div (d13), then the column again — the column change was left over.
- /progress/volume (control inside a row): no error with the same steps.

## Files changed

- `apps/web/src/features/progress/nutrition/NutritionDetail.tsx`: the wrapper and a comment explaining it.
- `e2e/progress-nutrition.spec.ts`: the regression test.
- `docs/notes/FIX-RO-LOOP.md`: this note.

## Commands and results (Linux server, Node 26)

- New test before the fix (build of ffac5161 + test), `--workers=1`, under `nice -n 10 dbus-run-session`, load ~26:
  iphone-webkit, desktop-chromium and desktop-webkit all **failed** with the loop error (webkit also through the
  console guard as `pageerror`).
- Layout check before/after (throwaway spec, deleted): the radiogroup box and the next sibling's box are identical at
  320, 390 and 1440 px on iphone-webkit and desktop-chromium.
- After the fix (one production build), `--workers=1`, `--retries=0`, under `nice -n 10 dbus-run-session`:
  - `e2e/progress-nutrition.spec.ts` (whole file, 14 tests): iphone-webkit 14 passed (05:50:59, load 26.6);
    desktop-chromium 14 passed (05:52:12, load 25.4); desktop-webkit 14 passed (05:53:08, load 23.3).
  - `e2e/theme.spec.ts:965` (light and dark): 2 passed on each of iphone-webkit (load 26.0), desktop-chromium
    (load 20.4) and desktop-webkit (load 29.1).
  - The new test again with its final lint-clean text: 1 passed on each project (05:55, load ~32).
  - All runs started above load 12, so they are report only under the CPU rules.
- `npm run typecheck`: rc 0.
- `LINT_BASE=origin/Kav1n/feat-fitness-nutrition-app npm run lint:changed`: rc 0 (2 files) after fixing one
  `no-confusing-void-expression` in the test.
- `npx prettier --check` on both changed files: clean.
- `npx vitest run apps/web/src/features/progress/nutrition/NutritionDetail.test.tsx --maxWorkers=2`: 22 passed.

## Decisions

- Fix at the call site, not in SegmentedControl: a wrapper inside SegmentedControl would become the flex item in
  rows (chart headers, Volume) and shrink to the control, so the control could never measure room to go back to one
  row. Not observing the parent at all would lose the re-check when the parent narrows without a window resize.
- `flex flex-col` on the wrapper (not a plain block) keeps the control a flex item, so its width and alignment are
  unchanged; measured identical.
- No ChartContainer change: no evidence ties it to the error (see Ruled out).

## Open issues and follow-ups

- Other screens put a SegmentedControl directly in a tall column (candidates to check: DiaryPage, AddFoodPage,
  settings sections, PhotosPage, ProgramDetailPage). They carry the same latent risk; the same one-line wrapper
  would remove it. Not changed here to stay in scope.
- Optional hardening (no evidence): ChartContainer could defer `setSize` to rAF and skip it when the width equals
  `instance.width`, to keep uPlot's commit out of the ResizeObserver step.
- The natural trigger that grew the column mid-frame in CI was not identified (likely late content or a font swap
  under load ~30); the fix removes the column from observation, so the trigger no longer matters for this page.
