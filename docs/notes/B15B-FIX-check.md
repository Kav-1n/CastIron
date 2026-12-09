# B15B-FIX-check — quick check of the B15B-FIX round before it merges into batch 15b

Checked `origin/Kav1n/b15b-fix` at e68569d (4 commits on `refs/coord/batch15b` = 8a02a8b, 5 files) on branch
`Kav1n/b15b-fix-check`, worktree p2b-review, port 4985. No app code or test was changed; the only new file is this
note. Pictures: `.shots/B15B-FIX-check/` (`before/` = 8a02a8b RadioGroup, `after/` = e68569d, `pxonly/` = the px
change without the focus handler).

## Verdict: PASS WITH NITS

All four items are handled in the right place, the A cause is proven, the break and revert works, and every requested
spec passes on both engines. Nothing blocks the merge. Counts: blocking 0, major 0, minor 2, nit 4.

The most important finding (minor, F1): the new focus reveal measures against `window.innerHeight` and ignores the
fixed bottom tab bar (80 px tall at 320 × 568 with 200% text). Every card it reveals ends under the tab bar, with the
bottom of its focus ring hidden. The author's claim "27 px clear of the bottom edge" is measured against the viewport;
the card is 53 px under the tab bar. The fix still beats both 8a02a8b and the px change alone (table under 3c).

## Findings

- **F1, minor, `apps/web/src/ui/RadioGroup.tsx:83-93`.** The reveal checks `rect.bottom > innerHeight` and calls
  `scrollIntoView({ block: 'nearest' })`, which lines the card up with the viewport bottom. The 80 px tab bar (top 488
  at 320 × 568, 200%) covers the last 53–80 px of each revealed card and the bottom edge of its focus ring. WCAG 2.4.11
  (AA, not entirely hidden) is met; 2.4.12 (AAA) is not. The E2E guard at `e2e/targets-editor.spec.ts:585-590`
  compares with `viewportHeight`, so it cannot see this.
  Fix: give the label a bottom scroll margin equal to the tab bar height (as `apps/web/src/app/styles.css:103` does
  for inputs with `scroll-margin-bottom: 88px`, but rem-aware, e.g. a `--tabbar-h` token) and test
  `rect.bottom > innerHeight - tabBarHeight`; make the TG-1 guard use the tab bar's top.
- **F2, minor, `e2e/journeys/training-session.spec.ts:316-331`.** The test was loosened. Playwright's
  `hasText: 'Dec 1'` is a case-insensitive substring match, so it also matches "Dec 1, 2026" (the label Q3F-3c
  removed) and "Dec 10" to "Dec 19"; the old filter was exact. The year-aware branch is dead code: the clock is pinned
  to 2026-12-06 (line 28), so `movedDay` is always 2026-12-01.
  Fix: assert the date exactly, e.g. `.filter({ has: page.getByRole('cell', { name: 'Dec 1', exact: true }) })`,
  or a regex anchored on the cell text; keep the computed label only if the clock is ever unpinned.
- **F3, nit, `apps/web/src/ui/RadioGroup.tsx:79-94`.** The reveal also runs on mouse and touch focus. A click or tap
  on a card partly below the fold still selects it with one press, but the page then scrolls about 100 px (8a02a8b
  and px only: no scroll).
  Fix: run the reveal only for keyboard focus (e.g. when the input matches `:focus-visible`), or keep it and record
  the choice.
- **F4, nit, `apps/web/src/ui/components.test.tsx:945-984`.** The unit test asserts Tailwind class strings
  (`p-[12px]`, `gap-[12px]`, `min-w-0`) and a mocked rect. It proves the code shape, not the behaviour; the E2E test
  carries the real proof.
  Fix: optional; assert only the scroll call and leave the sizes to the E2E fit check.
- **F5, nit, `docs/notes/B15B-FIX.md`.** 36 lines exceed the 120-character doc rule. Fix: rewrap.
- **F6, nit, author pictures in `k37-sw-offline/.shots/B15B-FIX/`.** The 390 × 844 pair is a full-page shot of an
  empty profile, scaled so small the radios cannot be compared, with the fixed tab bar drawn mid-page. The 320 "after"
  picture shows F1 (the card's bottom under the tab bar) while the caption says the clip is fixed. The 320 "before"
  picture and the box numbers (402 px, bottom 637) match my run.
  Fix: use element or viewport shots; caption the tab bar overlap.

## Item by item (step 2)

- **A, `e2e/targets-editor.spec.ts:453` [TG-1].** The cause is proven. `Radio` itself did not change in Q3F-1k: the
  198-line RadioGroup diff in ead66ea is all `SegmentedControl` (checked with `git diff 2b4a3d2 ead66ea`). Card padding
  did change (`apps/web/src/ui/Card.tsx:7-12`, `p-3` → `p-[8px] min-[360px]:p-[12px]`), which widened the radio from
  206 to 238 px. The card's height fell from over 428 px to 402 px, under the guard at
  `targets-editor.spec.ts:585` (`height <= viewportHeight - 140`). So the card was clipped before too (at 2b4a3d2 it
  was taller and the bottom check was skipped); Q3F-1k exposed it rather than causing it. The fix is in the right
  place (the kit `Radio`). px padding and gap are pixel-identical at 100% text and stop growing with text size, the
  same rule Q3F-1k applied to `Card`. `break-words`, `min-w-0` and `flex-1` on the text column are correct. No
  assertion was loosened.
- **B, `e2e/charts.spec.ts:453` [NU-9].** Only `test(` → `test.fixme(` plus a one-line comment naming Q4-BUG-4 (K92)
  and B16-FOOD. Nothing else in the file changed. It is the only new skip.
- **C, `e2e/journeys/training-session.spec.ts:22`.** The cause is proven: `apps/web/src/features/progress/dates.ts:8-14`
  (`shortDayLabel`, Q3F-3c) drops the year inside the current year. The computed label matches the app's rule in
  December and in January (checked with node: 2026-12-01 with today 2026-12-06 → "Dec 1" in both; 2026-12-29 with today
  2027-01-03 → "Dec 29, 2026" in both). But the filter became a looser substring match (F2).
- **D, `e2e/progress-overview.spec.ts:365`.** No change, as recorded. It passed in my full spec runs on both engines
  (below).

## RadioGroup in the browser (step 3)

Probe: a throwaway `e2e/b15c.probe.spec.ts` (deleted), Targets "Activity level", seeded returning user.

### 3a. Rendered DOM, roles, arrow keys

- DOM chain from the input: `input` → `span` (visually hidden) → `label.group` → `div.contents` → `div` (RadioField) →
  `div.flex` (the group list). The `div.contents` wraps the label; it is not inside it (`label div` count 0). Valid
  HTML; no span needed.
- The accessibility tree is unchanged: radiogroup "Activity level" with 5 radios, names "Lightly active 5,000–7,500
  steps a day, or 1–3 workouts a week." and so on, `[checked]` on the saved one. Same on desktop-chromium and
  iphone-webkit.
- Arrow keys: from the checked radio (index 1), ArrowDown focuses and checks index 2, ArrowUp returns to index 1. Both
  engines.

### 3b. Pointer on a card partly below the fold (320 × 568, 200% text)

The card's top was set 70 px above the tab bar (top 488); the press was at y 463.

| Build | Engine, input | Selected with one press | Page scroll after the press |
|---|---|---|---|
| 8a02a8b | chromium click / press-hold 120 ms | yes / yes | 0 / 0 |
| e68569d | chromium click / press-hold 120 ms | yes / yes | +102 px / +96 px |
| e68569d | iphone-webkit tap / press-hold 120 ms | yes / yes | +103 px / +97 px |
| px only | chromium click / press-hold 120 ms | yes / yes | 0 / 0 |

The scroll happens after the press, so the card never moves away between press and release; taps stay at one (F3).

### 3c. Keyboard: Tab into the group, arrow through (320 × 568, 200% text)

Every focused card had a 2 px solid focus ring (`data-focus-visible`). Pixels of the focused card under the tab bar:

| Step | 8a02a8b | px only | e68569d chromium | e68569d webkit |
|---|---|---|---|---|
| Tab → Lightly active | 149 | 53 | 53 | 80 |
| ArrowDown → Active | 101 | **238** | 80 | 80 |
| ArrowDown → Very active | 107 | 5 | 80 | 80 |
| ArrowDown → Extremely active | 65 | **244** | 80 | 80 |
| ArrowDown → Mostly seated (wraps) | 149 | 11 | 11 | 0 |
| ArrowUp, back to Lightly active | 65–149 | 5–53 | 5–53 | 0–80 |

So the handler is needed for arrow keys: with px only, "Active" and "Extremely active" sit almost entirely under
the tab bar (8 px of the card showing). With the handler, every card shows except its last 80 px (F1). No jump when
the card already shows: at 390 × 844, 100% text, ArrowDown, ArrowUp and a click on a visible card left `scrollY` at
2488 every time, on both engines.

### 3d. Looks at 100% text, 390 × 844 and 1440 × 900, before vs after

- Targets Activity level group (element shots): byte-identical at both sizes (heights 510 and 447 px).
- Onboarding Units step: byte-identical at both sizes.
- Settings Privacy (uses `Radio`): pixel-identical at both sizes. Settings General uses `SegmentedControl` only (no
  `Radio`): pixel-identical at 1440. The 390 before shot was taken before the page settled (844 vs 1396 px tall), so
  it is not compared; the diff does not touch `SegmentedControl`.

## Break and revert (step 4), desktop-chromium

| Build | `targets-editor.spec.ts:453` | Load |
|---|---|---|
| RadioGroup.tsx from 8a02a8b | 1 failed at :589, `height 402, bottom 637 > 569` | 78.5 / 70.6 / 58.6 |
| px change only (no onFocus handler) | 1 passed | 77.3 / 73.0 / 60.9 |
| e68569d restored | 1 passed | 69.2 / 71.4 / 61.2 |

The px change alone passes :453, so the test does not need the handler; arrow-key use does (3c).

## E2E (step 5), one spec file per run, `--workers=1 --retries=0 --trace=off`, `nice -n 10`

| Project | Spec | Passed / failed / skipped | Load at start |
|---|---|---|---|
| desktop-chromium | targets-editor | 14 / 0 / 0 | 69.19 / 71.25 / 61.92 |
| desktop-chromium | charts | 18 / 0 / 1 (the new fixme) | 72.93 / 71.83 / 62.89 |
| desktop-chromium | journeys/training-session | 2 / 0 / 0 | 81.05 / 77.33 / 67.20 |
| desktop-chromium | progress-overview | 13 / 0 / 0 | 77.96 / 77.79 / 68.03 |
| desktop-chromium | settings-general | 7 / 0 / 0 | 69.67 / 75.21 / 68.29 |
| desktop-chromium | nutrition-add | 6 / 0 / 0 | 74.14 / 75.40 / 68.79 |
| desktop-chromium | onboarding-flow | 15 / 0 / 0 | 75.62 / 75.58 / 69.09 |
| iphone-webkit | targets-editor | 13 / 0 / 1 (:312, chromium-only guard) | 74.50 / 74.92 / 69.43 |
| iphone-webkit | settings-general | 7 / 0 / 0 | 73.51 / 73.67 / 69.66 |
| iphone-webkit | progress-overview | 13 / 0 / 0 | 68.60 / 72.52 / 69.68 |

## Other commands

- `git fetch origin Kav1n/b15b-fix`; `git switch -c Kav1n/b15b-fix-check origin/Kav1n/b15b-fix`: ok. Same lock as
  8a02a8b, no `npm ci`.
- `npm run build`: ok on e68569d, on the 8a02a8b RadioGroup, on the px-only variant and on the restored tip.
- Probe runs: 3a–3d on desktop-chromium after (load 65–84), 3a–3c on iphone-webkit after (load 65; its two
  screenshot tests end with the console guard's CSP error for Playwright's screenshot style injection on WebKit, a
  probe artefact; the data were logged first), 3b–3d before (load 82), 3b–3c px only (load 71).
- `node` check of the C date rule for December and January: both match the app (above).
- test-results and `/tmp/b15c-*` deleted at the end.
