# B16-FOOD fix-round re-check

- Task: task_be4fb7c0d78f (dispatch ctx_9e98b9ecc96b), reviewer Claude Opus, 2026-12-09 10:35-11:35Z.
- Reviewed: gemini-4-neon's fix round on `Kav1n/b16-food` at 8d00adf, which answers my review 103b2a7
  (FAIL 1/1/2/5 of c947781a).
- First-parent commits checked: 4a2524d (merge of 9c6e525), 8df9dc6 (fix), 1083577 (tests and K92),
  8d00adf (note). The author's section is `docs/notes/B16-FOOD.md` "## 7. Fix round" (line 102 on).
- Scope: a re-check of the fix round only (B1, M1, m1, m2, n1-n5, K92), not a new full review.
- Review branch: `Kav1n/b16-food-recheck`, created from 8d00adf; this note is its only change.

## Verdict

- **PASS WITH NITS: 0 blocking, 0 major, 1 minor, 2 nits.**
- Every earlier finding is fixed: B1, M1, m1, m2, n1, n2, n3, n4, n5 and K92.
- The minor is a small regression introduced by the B1 fix (number and unit split onto two lines in the
  week-strip table). It can merge as is with a follow-up, or be fixed in one line before the merge.

## Findings

### Minor

- **m1-new: the week-strip table splits every number from its unit.**
  - Where: `apps/web/src/features/nutrition/diary/WeekStrip.tsx:114-118` (the table class lost
    `[&_td]:whitespace-nowrap`)
    together with `WeekStrip.tsx:129` (`formatValue` no longer uses `keepUnit`, the n4 change).
  - Evidence: a probe counted value cells whose number and unit sit on different lines.
    - Head, desktop-chromium and iphone-webkit: 14 of 14 value cells split at 390x844 and at 320x568.
    - Base 8a02a8b (its WeekStrip.tsx and format.ts swapped in, built, then restored with an empty diff and
      rebuilt): 1 split at both sizes, only the Notes cell.
    - The author's own picture `.shots/B16-FOOD-fix/after/strip-table-390.png` shows "1,850 / kcal" on two lines.
  - Simulated fix (nowrap on every cell except Day and Notes, set through CSSOM in the probe):
    - 390x844: 1 split, wrapper 338/338, so the table still fits with no region.
    - 320x568: wrapper 336/268, so it stays a focusable scroll region, which is the B1 design.
  - Suggested fix: `[&_td:not(:first-child):not(:last-child)]:whitespace-nowrap` on the table, or render the
    value cells with a non-breaking space between number and unit; then rerun `e2e/charts.spec.ts`.

### Nits

- **n-a: the note overstates the m1 threshold result.**
  - Where: `docs/notes/B16-FOOD.md:94-97` says @[16rem] "keeps 100% text side by side across mobile and desktop".
  - Evidence: /food at 320x568 and 100% text stacks (summary width 15.88rem). The note also does not mention
    that Protein and Carbs meters run to two lines (53/53/32/32 px) at /food 1024x768 and /today 320x568.
  - Suggested fix: say "side by side from about 16rem of summary width; /food at 320 stacks", and mention
    the two-line meters. The layout itself is fine in every case measured.
- **n-b: the ring label uses 0.625rem (10 px), below the type-scale floor.**
  - Where: `apps/web/src/ui/Progress.tsx:236` (the split is at :180-185); the smallest token is `--text-2xs`
    0.6875rem (11 px) at `apps/web/src/ui/tokens.css:41`.
  - Evidence: the label fits with room (corner distance 25.2 px against inner radius 32.5 px at 100%), so 11 px
    should still fit (estimate about 27.5 px).
  - Suggested fix: use `text-2xs`. The ring is `role="img"` with an `aria-label`, so the two-line split does
    not change what screen readers announce.

### Seen, not counted

- The new 320 test (`e2e/charts.spec.ts:893`) asserts the region attributes only `if (sw > cw + 1)`. At 320x568
  the table does overflow in both engines today (281/268), so the branch runs, but the test would pass silently
  if it stopped overflowing. An unconditional assert at 320 would be stricter.
- `tableOverflows` keeps its last value while the table is closed, so on reopening the region attributes may
  show for one frame before the ResizeObserver measures. Not visible in practice.
- ReadinessCard at 320x568 already overflowed (276/268, WebKit 274/268); it is now a focusable named region
  ("Readiness & volume data table"), which is an improvement.

## Step 1: setup

- The worktree was clean on 8f3ba87 with nothing of mine running; `df -h /home`: 16 GB free.
- `git switch -c Kav1n/b16-food-recheck origin/Kav1n/b16-food` (8d00adf).
- `npm run build`: rc 0 (load 31.73).

## Step 2: scope

- `git diff --stat 4a2524d HEAD`: 13 files, +645/-166. All are B16-FOOD files or files the spec allows:
  - nutrition: AddFoodPage.tsx (7), AddFoodPage.test.tsx (+109), AskAiEntry.test.tsx (2), MacroSummary.tsx (6),
    WeekStrip.tsx (2), summary.test.tsx (3);
  - charts and progress: MiniBarChart.tsx (39), MiniBarChart.test.tsx (60), Progress.tsx (29),
    components.test.tsx (19); Progress.tsx and components.test.tsx were already B16 files;
  - docs and E2E: B16-FOOD.md (90), e2e/charts.spec.ts (228, only 78 with `-w`, mostly re-indent),
    e2e/nutrition-layout.spec.ts (217).
- charts.spec.ts: a 390 width check in [NU-9] (sw <= cw + 1, no tabindex); the fixme is removed from
  "[NU-9] Major 3" (line 471); a new top-level test at line 893 checks the 320x568 region and runs axe in light
  and dark.
- Merge 4a2524d: `RadioGroup.tsx` equals 9c6e525 (B16 never touched it); `components.test.tsx` at the merge is
  9c6e525 plus the B16 side (the added and removed line sets match exactly).
- Added lines over 120 characters in the fix round: 0.

## Step 3: B1 (week-strip table reflow)

- Code: `WeekStrip.tsx:117` drops `[&_td]:whitespace-nowrap`. `apps/web/src/ui/MiniBarChart.tsx:461-483`
  and `:791-805` add ResizeObserver, rAF and resize measurement; while `scrollWidth > clientWidth + 1` the
  wrapper gets `tabIndex=0`, `role="region"`, an `aria-label` from the caption and focus-visible outline classes
  (`focus-visible:outline-focus` compiles to `var(--focus-ring)`).
- Probe results, identical on desktop-chromium and iphone-webkit (desktop-webkit gave the same 320 values):
  - strip 390x844, 100% text: 338/338, no attributes, not reached in 25 Tabs;
  - strip 390x844, 200% text: 558/290 (WebKit 561/290), region added;
  - strip 320x568: 281/268, `tabindex=0`, region, label "Last 7 days, energy data table";
  - strip 1440: 700/700, no attributes;
  - resize 320 to 390 removes the attributes, 390 to 320 adds them again;
  - TodayCard 390 and 320: 304/304 and 242/242, no attributes (unchanged); ReadinessCard 390: 330/330.
- Keyboard at 320: the wrapper is reached 8 Tabs after the table toggle; ArrowRight scrolls it (scrollLeft 13);
  the focus outline is solid 2px rgb(96, 70, 184).
- Result: B1 fixed. New minor m1-new above.

## Step 4: M1 and n1 (AddFoodPage focus re-centre)

- Code: `AddFoodPage.tsx:683-699` stores `settledScrollY` and re-centres only when the link still has focus
  and `scrollY` equals `settledScrollY`.
- In apps/web: `npx vitest run src/features/nutrition/add/AddFoodPage.test.tsx -t "B16 M1|B16 n1"
  --maxWorkers=2`:
  - with AddFoodPage.tsx from 8a02a8b: M1 fails ("expected vi.fn() to be called with [{block:'center'}]"),
    n1 passes (load 20.15);
  - with AddFoodPage.tsx from merge 4a2524d: M1 passes, n1 fails ("expected not to be called, called 1 times")
    (load 19.42);
  - at HEAD (restored with `git checkout HEAD --`, empty diff, nothing staged): 2 passed (load 18.66).
- The tests cover both follow-ups: the user scrolls away, and focus moves to body. Result: M1 and n1 fixed.

## Step 5: m1 (macro summary layout)

- Code: container threshold `@[16rem]` at `MacroSummary.tsx:161`, `:170` and `:205`.
- Probe, same result on desktop-chromium and desktop-webkit, zero overflow in every case:
  - side by side: /food 1024x768 100% (17.06rem, meters 53/53/32/32 px), /today 1280x800 100% (36.63rem),
    /food 768, 1280 and 1440 at 100%, /food 390 100% (20.25rem), /today 320x568 100% (16.88rem, meters
    53/53/32/32), /today 390 125% (16.2rem, meters 65/65);
  - stacked: /food and /today at 390 and 320 with 200% text (/food 8.13rem and 5.94rem), /food 320x568 100%
    (15.88rem), /food 390 125% (15.40rem) and 150%, /food 1024 125%, /food 1280 200%.
- Screenshots of /today 320 and /food 1024 are readable; the two-line meters are uneven but clear.
- Result: m1 fixed. Nit n-a on the note's wording.

## Step 6: m2 and n4 (ring label and units)

- Code: `Progress.tsx:180-185` splits labels of 11 or more characters at the last space ("/ 2,200" and "kcal")
  at 0.625rem with `leading-[1.05]`; `data-ring-value` and `data-ring-label` added.
- Probe at 390, largest corner distance against the inner radius (32.5 px at 100%, 65 px at 200%):
  - 303 Consumed label: 25.2 / 25.7 px at 100%, 51.1 / 51.4 px at 200% (chromium / webkit);
  - 21,451 Consumed label: 23.7 / 24.2 px at 100%, 48.1 / 48.5 px at 200%;
  - 21,451 Consumed value: 30.1 / 29.6 px at 100%, 59.8 / 59.3 px at 200%;
  - Remaining "kcal left" and "kcal over": inside in both modes.
- `[EnergyRing5d]` now checks the label in both modes (5-digit seed only).
- n4: `keepUnit` removed from the week-strip `formatValue`; this is what exposes m1-new once nowrap went.
- Result: m2 and n4 fixed. Nit n-b on the 10 px size.

## Step 7: K92 and nits n2, n3, n5

- K92: the fixme on "[NU-9] Major 3" is gone; it passes on desktop-chromium (step 8).
- n2: the Reflow320 rows now include `[data-testid="diary-week-strip"]` and `[data-diary-section]`.
- n3: `await expect(notNow).toBeVisible()` with the silent else dropped; the desktop Recent block moved after.
- n5: the requested comments are in summary.test.tsx, components.test.tsx and AskAiEntry.test.tsx.
- Result: all fixed.

## Step 8: checks run

- Vitest, the 5 touched test files (AddFoodPage, AskAiEntry, summary, MiniBarChart, components),
  `--maxWorkers=2`: 85 passed, rc 0 (load 18.88).
- `npm run typecheck`: rc 0 (load 19.95).
- `LINT_BASE=8a02a8b npm run lint:changed`: 20 files, rc 0 (load 18.56).
- `npm run check:bundle`: rc 0, TOTAL 187.76 KB gzip, PASS with 12.24 KB headroom (load 22.70).
- Playwright, each `nice -n 10 timeout 1200 npx playwright test <spec> --workers=1 --retries=0 --trace=off`,
  one spec per run on one production build, E2E_PORT 4956:
  - `e2e/charts.spec.ts` desktop-chromium: 20 passed, rc 0, 115 s (load 17.88); "[NU-9] Major 3" (line 471,
    K92) passes; the new 320x568 test (line 893) passes.
  - `e2e/charts.spec.ts` iphone-webkit: 8 passed, 12 skipped, rc 0, 93 s (load 26.36); the new 320x568 test
    passes; "Major 3" is skipped because its describe is Chromium-only by design (`charts.spec.ts:442-445`).
  - `e2e/nutrition-layout.spec.ts` desktop-chromium: 15 passed, rc 0, 48 s (load 36.38).
  - `e2e/nutrition-layout.spec.ts` iphone-webkit: 9 passed, 6 skipped, rc 0, 35 s (load 36.48).
  - `e2e/a11y/reflow.spec.ts` desktop-chromium: 6 passed, 2 skipped, rc 0, 46 s (load 33.72).
  - `e2e/nutrition-add.spec.ts` desktop-chromium: 6 passed, rc 0, 26 s (load 32.08).
  - `e2e/nutrition-ask-ai.spec.ts` desktop-chromium: 17 passed, rc 0, 77 s (load 35.27).
  - `e2e/nutrition-today.spec.ts` desktop-chromium: 3 passed, rc 0, 15 s (load 33.00).
  - Every count matches the author's fix-round note; no failures, no flakes, no retries.

## Step 9: pictures

- `.shots/B16-FOOD-fix/index.html` holds 7 before/after pairs (14 files), matching the note: strip-table-390,
  strip-table-320, food-1024-100, ring-consumed-390-{100,200}-{light,dark}.
- The after pictures match the claims: the 390 table fits, /food 1024 is side by side, the ring label sits on
  two lines inside the ring. `after/strip-table-390.png` also shows m1-new.

## Errors during the check (mine, not the app's)

- WebKit probe runs reported "CSP console errors: Refused to apply a stylesheet". The cause was my probe's
  Playwright screenshots injecting a caret style (the repo's `shot` helper uses `caret: 'initial'`). The
  measurements were valid.
- Source swaps for the base comparisons were restored with `git checkout HEAD --`, checked with an empty
  `git diff`, and rebuilt (rc 0) before the E2E runs.

## What is left

- Author: fix m1-new (one class or NBSP) and rerun `e2e/charts.spec.ts` on desktop-chromium and iphone-webkit;
  optionally fix n-a and n-b.
- Coordinator: the full `npm run ci` through the heavy queue at the pre-merge gate (not run here, by design).
