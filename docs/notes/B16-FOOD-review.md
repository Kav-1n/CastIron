# B16-FOOD review

- **Reviewed:** `Kav1n/b16-food` at `c947781` (gemini-4-neon), based on batch 15b `8a02a8b`; 3 commits
  (`4a62bfb` fix, `ddb7b52` e2e, `c947781` note), 18 files.
- **Reviewer:** Claude Opus (Orca worker), task `task_4fd117049978`, 2026-12-09 08:40-09:20Z.
- **Review branch:** `Kav1n/b16-food-review` (this note only).

## Verdict

**FAIL (1 blocking, 1 major, 2 minor, 5 nits).**

The blocking finding: an existing test, `e2e/charts.spec.ts:223` (`[NU-9] diary week strip ... (390x844)`), now
fails with a serious axe violation (`scrollable-region-focusable`, WCAG 2.1.1). The new `[&_td]:whitespace-nowrap`
on the week-strip card stops the data-table cells from wrapping, so at 390 px the table (432 px) overflows its
wrapper (338 px), which cannot take keyboard focus. The base passes the same test. The author's note does not list
`charts.spec.ts` among its runs. Typecheck, lint, 172 unit tests, the bundle budget and the other E2E specs pass.
Q4-BUG-4 is fixed and its test is a real guard: it fails on the base layout and passes on the fix.
The major finding is that the m1 guard does not guard. The new `[AskAI]` cold-load test passes with
`8a02a8b`'s `AddFoodPage.tsx` on both desktop-chromium and iphone-webkit. So nothing proves the m1 fix, and the
test would not catch m1 coming back. A deterministic unit test fixes that; the rest is small.

## Findings

### Blocking

**B1. The week-strip data table fails axe at 390 px: `charts.spec.ts:223` [NU-9] is red.**

- Where: `apps/web/src/features/nutrition/diary/WeekStrip.tsx:114-118`, the className now ends with
  `[&_td]:whitespace-nowrap`.
- Evidence (desktop-chromium, `-g "shows 7 days.*390x844"` or the whole spec):
  - fix, whole `charts.spec.ts`: 1 failed, 18 passed (load 54.58); the failure is this test, at
    `e2e/support/test.ts:230` via `charts.spec.ts:280`, after Show data table is opened: `serious:
    scrollable-region-focusable` on `<div id="_r_t_" class="overflow-x-auto rounded-[var(--radius-md)] border
    border-line-subtle">`;
  - fix, this test alone: failed again, same violation (29 s, load 70.94);
  - base (`WeekStrip.tsx` and `format.ts` from `8a02a8b`, rebuilt): passed (33.0 s, load 78.51);
  - restored with `git checkout HEAD --`, `git diff HEAD` empty, rebuilt (rc 0).
- Probe of the table wrapper after Show data table (scrollWidth / clientWidth, `tabIndex`):
  - fix: 390 px 432/338, 320 px 432/268, 1440 px 700/700; `tabIndex` null everywhere;
  - base: 390 px 338/338 (no overflow), 320 px 333/268, 1440 px 700/700.
  - The longest cells are "Data incomplete for 1 item" and "300 kcal above target". With `nowrap` they set the
    table width. The base already overflowed at 320 px (no test covers that width), but 390 px is new.
- Why it matters: CI goes red, and keyboard users cannot scroll the table at the iPhone width. It is an a11y
  regression in the screen this branch was meant to fix for narrow widths.
- Suggested fix (any one):
  - drop `[&_td]:whitespace-nowrap`; the summary already keeps units together through `NoBreakUnits`, and the
    value cells are short;
  - or keep units together only in the value column (wrap the formatted value in `NoBreakUnits`) and let the
    status column wrap;
  - or make the overflow wrapper focusable (`tabIndex={0}`, `role="region"`, `aria-label`) in `MiniBarChart.tsx`,
    which is outside this branch's file list, so ask first. Run `charts.spec.ts` afterwards.

### Major

**M1. The m1 cold-load test passes on the base code, so m1 has no regression guard.**

- Where: `e2e/nutrition-layout.spec.ts:820-897` (`[AskAI] cold load at 320x568 / 200% ...`);
  the fix is at `apps/web/src/features/nutrition/add/AddFoodPage.tsx:656-697`.
- Evidence: with `git checkout 8a02a8b -- apps/web/src/features/nutrition/add/AddFoodPage.tsx` and a rebuild,
  the test passed on desktop-chromium (9.3 s, load 47.03) and on iphone-webkit (10.4 s, load 52.16).
  It also passed after the restore (7.7 s and 9.2 s).
- My probe on the base tree saw the same thing at 320x568 with 200% text, after a cold load, Search, Ask AI and
  Not now: the link was focused and centred (page y=824 to y=288, link top 259) within one frame.
- The author's note has no fail-before proof for m1 (section 3 lists m2/n1, n5, n4, 2e and Q4-BUG-4 only).
- Why it matters: Q3F-2-recheck2 m1 was intermittent (2 of 3 runs on iphone-webkit). The supposed cause is
  the effect cleanup cancelling both rAFs when `focusAskAi` or `stateKey` changes. An E2E test that depends on
  that timing passes on the bug most of the time, so it proves neither the fix nor a future regression.
- Suggested fix: add a unit test in `AddFoodPage.test.tsx` that recreates the race on purpose:
  - render with `{ focusAskAi: true }` and stub `requestAnimationFrame` so frames do not run yet;
  - change the router state (new `stateKey`, or `focusAskAi` gone) and rerender;
  - then flush the frames and timers, and assert that `scrollIntoView({ block: 'center' })` was called.
  On the base code the cleanup cancels both frames, so the scroll never happens and the test fails. On the fix
  the scroll runs at once and again after 150 ms, so it passes. Keep the E2E test as a smoke test.

### Minor

**m1. The 19rem container threshold changes the desktop layout, and the note says it does not.**

- Where: `apps/web/src/features/nutrition/components/MacroSummary.tsx:168-170` (`@container`,
  `@[19rem]:flex-row`); `docs/notes/B16-FOOD.md:13` ("keeps ... desktop side-by-side layout unchanged") and `:94`.
- Evidence (desktop-chromium, summary width, base `8a02a8b` then fix):
  - `/food` at 1024x768, 100% text (desktop split pane): 273 px = 17.06 rem; base side-by-side with 173 px bars;
    fix **stacked**.
  - `/food` at 1280, 200% text: 449 px; base side-by-side with 249 px bars; fix stacked.
  - `/today` at 1280, 200% text: 518 px; base side-by-side; fix stacked.
  - Unchanged: 390 at 100% (`/food` 324 px, `/today` 332 px, side-by-side), 768, `/food` 1280 and 1440 at 100%,
    all `/today` widths at 100%.
- In container queries `rem` is the root size, so 19rem is 304 px at 100% text and 608 px at 200% text.
- The stacked pane looks fine (`food-1024-100-summary-light.png`): each meter fits on one line and the
  Remaining/Consumed control is full width. My forced side-by-side sweep found no overflow down to 12rem. But at
  15-18rem every meter wraps to two lines (meter 53 px high against 32 px at 19rem), so 19rem is a fair choice.
- Why it matters: the note asserts a behaviour that is false at the most common desktop width, and no test pins
  down the desktop layout.
- Suggested fix: keep 19rem, correct the note, and add a desktop assertion (`/food` 1024 stacked, `/today` 1280
  side-by-side at 100% text). If side-by-side is wanted in the split pane, use 17rem, which accepts two-line meters.

**m2. The Consumed label "/ 2,200 kcal" still touches the inner arc of the ring.**

- Where: `apps/web/src/ui/Progress.tsx:176-179` and `:221-225` (label is `whitespace-nowrap` at 0.6875rem).
- Evidence (390 px, text box corners from the centre against the inner radius, 34/92 of the ring width):
  - 100% text: 34.1 px against 32.5 px (desktop-chromium and iphone-webkit), for every consumed value;
  - 200% text: 68.7 px against 65 px (chromium), 68.5 px against 65 px (webkit);
  - visible in `.shots/B16-FOOD-review/ring5d-200-consumed-light.png`: the "/" and the "l" meet the arc.
- The base was worse (12 px label: 36.2 against 32.5; 77.9 against 65 at 200%), so this is an improvement that
  stops short. Nothing clips: `scrollWidth` equals `clientWidth` everywhere.
- 7-character values ("111,500") touch by 0.6 px on chromium at 100% (33.1 against 32.5); webkit fits (32.1).
  More than 100,000 kcal a day is not realistic, so this part is cosmetic.
- `[EnergyRing5d]` (`e2e/nutrition-layout.spec.ts:1053+`) only checks the value span, so it cannot see this.
- Suggested fix: step the label down one more size when it is 12 characters or longer, or break it into
  "/ 2,200" and "kcal" on two lines. Extend `[EnergyRing5d]` to check the label span in Consumed mode too.

### Nits

- **n1. The 150 ms follow-up can undo a fast user action.** `AddFoodPage.tsx:692-696`. Measured on chromium:
  a scroll to the top at +71 ms was pulled back to y=288 by +200 ms, and a blur to `body` at +71 ms got focus
  back on the link at +203 ms. The base left both alone. 150 ms is shorter than a human reaction, so the risk is
  low. Fix: only re-centre if `scrollY` has not changed since the effect ran, and never refocus from `body`.
- **n2. `[Reflow320]` now scans fewer places.** `e2e/nutrition-layout.spec.ts:972-978`. The new per-row join
  is better, but it only scans the summary `p` and meters, the strip `p`, section and timeline `h2` and
  `[data-entry-row]`. The old scan walked all text under the summary, the strip, the sections and the timeline,
  so strip table cells and other section text are no longer checked. The count floor also went from > 5 to > 8.
  Fix: add the old containers back as rows, for example the strip and each `[data-diary-section]`.
- **n3. Dead branch.** `e2e/nutrition-layout.spec.ts:793-797`: Not now is always visible on the first visit, so
  the `else` (Back to Search) never runs. Fix: assert Not now and drop the `else`.
- **n4. Fragile locator.** `e2e/nutrition-layout.spec.ts:1084` uses `div > span:first-child` inside the ring.
  Fix: add `data-ring-value` and `data-ring-label` to the spans and use those.
- **n5. Some unit tests check class names, not behaviour.** `summary.test.tsx:192-193` (`@container`,
  `@[19rem]:flex-row` in `innerHTML`), the `text-sm` class in `components.test.tsx`, `bg-accent-soft` in
  `AskAiEntry.test.tsx`. They break on a harmless refactor and pass on a broken layout. The E2E tests carry the
  real guard. Fine to keep, but say so in a comment.

### Seen, not counted

- In the 390 px, 200% `/today` and `/food` pictures the Fat row puts "Fat" and "14 / 70 g 56 g left" on one line
  while the other rows wrap to two. This comes from `Progress.tsx:63` (`flex-wrap justify-between`), which this
  branch does not change. It looks a little uneven but is readable.
- `AskAiPage.tsx:100-106`: no `askAiReturnTab` returns to Quick; an unknown value returns to Search. This is base
  behaviour and the unit test covers the unknown case.
- Q3F-2-recheck N7 also named `DiaryPage.tsx:73`. That file still has 5 lines over 120 characters. It is outside
  this branch's file list, so it is not counted here.

## Answers to 2a-2g

- **2a, m1 (focus after Not now on a cold load):** the code is right. The scroll now runs at once as well as after
  two frames, the frames and the 150 ms timer live in a ref, and only unmount cancels them (`:663-670`); a re-run
  cancels and reschedules. But the base already passes the new test (finding M1), and the follow-up can undo a
  fast user action (n1).
- **2b, m2/n1 (back label):** `copy.ts:19-30` maps all 5 tabs (`Record<AddTab, string>`; Quick keeps "Back to
  Quick add"). `AskAiPage.tsx:124` uses it. The unit test covers every tab and the unknown-tab fallback to Search,
  and the E2E presses the real "Back to Search" button. Done.
- **2c, Q4-BUG-4:** fixed. At 390x844 with 200% text the summary is 260 px (`/food`) and 300 px (`/today`) wide,
  stacked, with `scrollWidth` equal to `clientWidth`. The base overflowed to 425 px. No element sticks out of the
  summary at any of 320, 390, 768, 1024, 1280 and 1440, at 100% or 200% text, on `/food` or `/today`. The
  desktop changes are finding m1.
- **2d, units and Remaining/Consumed:**
  - `NBSP`, `keepUnit` and `keepUnitsInText` are gone; nothing in nutrition uses them. The two NBSPs left in
    `MiniBarChart.tsx` (`:283`, `:558`) are unrelated placeholders.
  - The week strip renders `<NoBreakUnits>` through the new optional `summaryContent`; `summary` stays the
    `aria-label` of the `role="img"` chart (`MiniBarChart.tsx:586`, `:663`) and the fallback text (`:745`, `:754`).
    Strip HTML on iphone-webkit: `average <span class="whitespace-nowrap">491 kcal</span> against ...`.
  - The meter is a React Aria `Meter` with `aria-label="Protein"` and `aria-valuetext="28 / 165 g"`. The new
    `inline-flex` on the value does not change what is announced. Playwright's ARIA snapshot on iphone-webkit:
    `meter "Protein": Protein 28 / 165 g 137 g left`. This is Playwright's tree, not VoiceOver; the real-iPhone
    check still applies.
  - Remaining/Consumed at 320 px with 200% text, light and dark: each segment is 172x70, stacked, and the control
    is 190x166 with `scrollWidth` equal to `clientWidth` (172/172). Same on chromium and webkit.
- **2e, 5-digit ring:** "19,251" now uses `--text-sm` (14 px; 28 px at 200%) and sits inside the inner arc:
  29.3 against 32.5 px, and 57.6 against 65 px at 200%. All values of 1 to 6 characters fit at both sizes on both
  engines. Over target shows "kcal over" with no minus sign. The label is finding m2.
- **2f, n4/n6:** the `\b` before `[PCF]` is in `format.ts:15`, and the unit test proves "XYZP 5 g" no longer
  glues. `[Reflow320]` now joins text across nodes per row; see n2 for what it no longer scans.
- **2g, the tests themselves:**
  - `Q4-BUG-4` (`reflow.spec.ts:360-...`): a real guard (break-and-revert below).
  - `[AskAI]` cold load: not a guard on this server (M1).
  - `[F3]`: the `MutationObserver` reads `getBoundingClientRect`, which forces layout, so the skeleton height is
    real even before paint. If the skeleton never mounts, `skelH` stays 0 and the test fails, which is a
    possible flake but not a false pass. It only runs at 200% text with targets on.
  - `[EnergyRing5d]`: right for the value; misses the label (m2); fragile locator (n4).
  - `[Reflow320]`: kept the target-size and overflow checks; narrower scan (n2).
  - Unit tests: 172 pass; `MiniBarChart.test.tsx` tests behaviour, including the fallback; some others check
    class names (n5).

## Break-and-revert (desktop-chromium; 1 run each)

- **`MacroSummary.tsx` back to `8a02a8b`:** the base file imports `keepUnit`, which this branch removed from
  `format.ts`, so on its own it does not build (`[MISSING_EXPORT] "keepUnit"`). I put back `format.ts` from
  `8a02a8b` as well, which only re-adds the helpers and drops the `\b`.
  - Broken: `reflow.spec.ts -g "Q4-BUG-4"` **failed** as expected: `scrollWidth=425 > clientWidth=390
    (span[r=425]:"137 g left", span[r=425]:"201 g left")` (load 44.52).
  - Restored: **passed** (6.8 s, load 45.00).
- **`AddFoodPage.tsx` back to `8a02a8b`:**
  - Broken: `nutrition-layout.spec.ts -g "cold load"` **passed** (9.3 s, load 47.03). Expected to fail.
  - Restored: passed (7.7 s, load 48.81).
  - Extra run on iphone-webkit: broken **passed** (10.4 s, load 52.16); restored passed (9.2 s, load 53.74).
- Tally: 1 of 2 guards caught its bug. After each restore `git diff HEAD` was empty and `dist` was rebuilt.
- One slip, caught: in the webkit restore `git checkout c947781` failed because the short SHA had become
  ambiguous (a tree object with the same prefix). So its "restored" run actually ran on the broken file. I
  restored with `git checkout HEAD -- ...`, checked that `git diff HEAD` was empty and rebuilt. The chromium
  restored run, made before that, is the valid one.

## Commands and results

Every bash session started with the AGENTS.md nvm line and `E2E_PORT=4956`. Loads are 1-minute averages on the
shared 8-core server.

- Setup: branch from `origin/Kav1n/b16-food` (= `c947781`); `git diff --stat 8a02a8b c947781` lists the same 18
  files as the author's note; the lockfile did not change. `npm ci` rc 0 (load 48.70); `npm run build` rc 0.
- `npx prettier --check` on the 18 files: clean (load 41.15).
- Added lines over 120 characters: 0 in code; 28 in `docs/notes/B16-FOOD.md` (markdown tables).
  `AddFoodPage.tsx` has 0 in the whole file.
- `npm run typecheck`: rc 0 (load 54.83).
- `LINT_BASE=8a02a8b npm run lint:changed`: rc 0, 17 changed files (load 78.76; run after deleting my probe).
  A first run with the probe file present failed only on that untracked probe.
- `npx vitest run --maxWorkers=2` on the 7 touched test files: 7 files, 172 tests passed, 41.4 s (load 56.23).
- `npm run check:bundle`: PASS, 187.76 KB gzip against 200 KB (12.24 KB headroom) (load 57.07).

### E2E (one spec file per run; `nice -n 10 timeout 900 npx playwright test <spec> --project=<p> --workers=1
--retries=0 --trace=off --reporter=line`; production build of `c947781`)

- `charts.spec.ts`, desktop-chromium: **1 failed, 18 passed** (160 s, load 54.58); [NU-9] at 390x844 fails (B1).
  `[NU-9] Major 3` (`:453`) passed.
- `charts.spec.ts -g "shows 7 days.*390x844"`: fix failed (29 s, load 70.94); base passed (37 s, load 78.51).
- `reflow.spec.ts`: desktop-chromium 6 passed, 2 skipped (81 s, load 52.86); iphone-webkit 6 passed, 2 skipped
  (92 s, load 69.89).
- `nutrition-layout.spec.ts`: desktop-chromium 14 passed (62 s, load 67.82); iphone-webkit 8 passed, 6 skipped
  (80 s, load 69.31).
- `nutrition-ask-ai.spec.ts`, desktop-chromium: 17 passed (114 s, load 90.11).
- `nutrition-today.spec.ts`, desktop-chromium: 3 passed (28 s, load 64.77).

### Probes (temporary spec, deleted before commit)

- Layout matrix: `/food` and `/today` at 320, 390, 768, 1024, 1280 and 1440 px, 16 px and 32 px root, on the
  fix and on the base (desktop-chromium; loads 43.16 and 51.88).
- Forced side-by-side sweep at 12-19rem, 16 px and 32 px root: no overflow at any width (load 59.04).
- Ring geometry for 1 to 7 character values, Remaining and Consumed, both sizes: chromium fix and base, iphone-webkit
  fix (load 51.78).
- ARIA snapshot, strip HTML and meter HTML on iphone-webkit.
- m1 timing at 320x568, 200% text, cold load, on the fix and on the base (desktop-chromium).
- Strip table: wrapper and table widths after Show data table at 390, 320 and 1440 px, fix and base
  (loads 77.20 and 83.34).
- 200% text is applied as `document.documentElement.style.fontSize = '32px'` (or `'200%'` before load, through
  an init script), like the author's tests.

## Pictures

- **The author's 28 pairs** (`ch1-charts/.shots/B16-FOOD/`): I opened the key ones. They match the claims.
  - `food-390-200`: before, the bars are squeezed to about 60 px with text broken over three lines; after, the ring
    sits above full-width bars.
  - `ring5d-390-200`: "19,251" fits inside the ring.
  - `food-toggle-320-200`: Remaining and Consumed are stacked and readable.
  - `add-quick-390`: Ask AI now matches Scan (soft button with the sparkle icon).
  - `ask-ai-back-390` and the `today-*` pairs: no problems.
- **Mine** (`.shots/B16-FOOD-review/`, gitignored):
  - `food-390-200-{light,dark}.png`, `today-390-200-{light,dark}.png` (iphone-webkit, 390x844, 200% text):
    stacked, nothing cut off, contrast fine in both themes.
  - `*-toggle.png`: the scroll did not move far enough to show the control; the author's toggle pictures and my
    measurements cover it.
  - `ring5d-200-{remaining,consumed}-{light,dark}.png`: "19,251 kcal over" fits; "/ 2,200 kcal" touches the arc
    (m2).
  - `food-1024-{100,200}-summary-light.png` (desktop-chromium): the stacked split pane (m1); it reads well.
  - `today-1280-{100,200}-summary-light.png`: the narrowest desktop Today container (586 px = 36.6 rem):
    side-by-side at 100%, stacked at 200%.

## What is left

- Author: B1 first (week-strip table overflow; rerun `charts.spec.ts`), then M1 (deterministic unit test for m1),
  m1 (correct the note and pin the desktop layout), m2 (ring label). The nits are optional.
- After that, a short recheck: `charts.spec.ts` green on both projects, and the new unit test must fail on
  `8a02a8b`'s `AddFoodPage.tsx`.
