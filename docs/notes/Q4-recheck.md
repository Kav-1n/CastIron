# Q4 re-check: fix round 1 on `Kav1n/q4-perf-a11y`

- **Reviewer:** claude-opus (Orca worker), 2026-12-09, task `task_d5387f365573`.
- **Tip reviewed:** `dd2237e` (`872d887` test(a11y) + `dd2237e` docs on top of merge `6645b29`).
- **Earlier review:** `docs/notes/Q4-review.md` (`2345c74`, verdict FAIL).

## Verdict: FAIL

| Severity | Count |
|---|---:|
| Blocking | 1 |
| Major | 0 |
| Minor | 3 |
| Nit | 2 |

The fix round itself is good: M1, M2 and B15-1..3 are fixed as asked, and the breaks I tried were
caught. But the extra "hardening" in `e2e/a11y/helpers.ts` makes two axe tests fail every time on
`desktop-chromium`, and the author's results table never re-ran desktop axe after that change.
The blocker is a one-line fix; after it, Q4 can join batch 15b.

## Findings

### Blocking

**R-1. `navigateSpaAndWaitForHeading` now waits 15 s on every hop between routes that share an h1,
so both Food library axe tests time out on desktop-chromium.**
- Where: `e2e/a11y/helpers.ts:202-221` (new in `872d887`).
- What: the `waitForFunction` returns only when the h1 text differs from the previous route's
  h1. `likelySameHeading` covers only the same pathname and `/settings/*`. Every
  `/food/library/*` route has the h1 "Food library", so each of the 5 hops in
  `axe.spec.ts:71` ("empty food library routes") and `axe.spec.ts:210` ("loaded Food library
  routes") waits the full 15 s before the `.catch`. 5 × 15 s plus 12 axe scans is over the
  90 s Chromium test timeout (`a11yTimeoutMs`, `helpers.ts:57-59`). WebKit has 240 s, so it
  passes there, slowly (1.7 m and 1.6 m).
- Proof:
  - Per-spec run at `dd2237e`: 21 passed, **2 failed**, 1 skipped (load 27.95). Both failures are
    "Test timeout of 90000ms exceeded" on these two tests.
  - The two tests alone, re-run: **2 failed** (1.5 m each, load 47.17).
  - Same build with only `helpers.ts:220` set back to a flat `{ timeout: 1_500 }`: **2 passed**
    in 28.4 s and 24.9 s (load 32.56). Restored afterwards; `git status` clean.
  - Batch-15b fit (`1defa98` + `dd2237e`): the same 2 failures (see the fit section).
- Why it matters: `npm run ci` fails on desktop-chromium, so Q4 cannot join batch 15b as is.
  The note's desktop totals (45 passed, 0 failed) come from an axe run made before the
  `helpers.ts` change; only WebKit test 18 was re-run after it (§12 table, rows 1-3).
- Fix: keep the long wait for the path, the skeleton and a non-empty h1, but require a
  *changed* h1 only for the first 1.5 s. For example, pass `start: Date.now()` into the
  predicate and return
  `h1Text.length > 0 && (h1Text !== prevH1 || Date.now() - start > 1_500)`. That keeps the
  WebKit lazy-chunk fix for test 18 and stops shared-h1 hops from waiting 15 s. Then re-run
  `axe.spec.ts` on both projects.

### Minor

**R-2. The new shadow branch of `expectVisibleFocus` cannot accept a real Tailwind ring.**
- Where: `e2e/a11y/keyboard.spec.ts:25-38` (`recordUnfocusedShadows`), `:96-99`
  (`extractShadowColor`), `:117-131`.
- What, two parts:
  1. `recordUnfocusedShadows` skips the active element. When the target already has focus (the
     Add Food searchbox has `autoFocus`, `AddFoodPage.tsx:934`), `tabToElement` records no
     snapshot and presses no Tab, so the shadow branch is never reachable for that control.
  2. `extractShadowColor` takes the first `rgba()` in the shadow. Tailwind v4 rings put
     transparent layers first (`rgba(0, 0, 0, 0) 0px 0px 0px 0px, …, rgb(96, 70, 184) 0px 0px 0px 2px, …`),
     so the ring colour would be read as transparent. That composites to the background, and
     the contrast would be 1:1. (Checked by running the same regex on the shadow string from
     break B in Node: it returns `rgba(0, 0, 0, 0)`.)
- Proof: break B (searchbox `outline-none focus-visible:ring-2 focus-visible:ring-focus`, a real
  visible ring) **failed** with "Visible focus missing … shadow=rgba(0, 0, 0, 0) …, rgb(96, 70,
  184) 0px 0px 0px 2px, …".
- Why only minor: the error is strict, not loose. Nothing passes that should fail, and every
  tested control uses the global outline today. But a later ring-only design would fail
  wrongly.
- Fix: in `tabToElement`, if the target already has focus, blur it (or Shift+Tab), record the
  snapshot, then Tab back. In `extractShadowColor`, split the layers and take the first one
  whose colour is not transparent and whose spread or blur is above 0.

**R-3. `hitsControl` counts points outside the viewport as hits.**
- Where: `e2e/a11y/reflow.spec.ts:89-97` (the early `return true` on `:90`).
- What: when `cx ± 20` or `cy ± 20` is outside the viewport, the helper returns true without a
  hit test. Every control below the fold, or at the screen edge, that has a `::before` of 44 px or
  more is therefore counted at the `::before` size without checking that taps reach it.
- Fix: scroll the control into view before the hit test (`scrollIntoView({ block: 'center' })`),
  and return false for points that are still outside the viewport.

**R-4. The outline branch accepts any outline, even one that does not depend on focus.**
- Where: `e2e/a11y/keyboard.spec.ts:109-123`.
- What: an element with a permanent outline (for example a bordered card that uses `outline`)
  passes without any change on focus. The shadow branch already compares against an unfocused
  snapshot; the outline branch does not.
- Fix: snapshot `outline-style/width/color` in `recordUnfocusedShadows` too, and require a
  change, as the shadow branch does.

### Nits

**R-5. The line references in Q4.md §12 are out of date.** They are off by 8-14 lines after the
same commit added code above them:
- B15-2 is at `keyboard.spec.ts:306-309`, not `294-298`.
- Q4-BUG-3 is at `keyboard.spec.ts:548-551`, not `535-538`.
- Q4-BUG-2 is at `reflow.spec.ts:177-179`, not `163-165`.
- Q4-BUG-4 starts at `reflow.spec.ts:363`, not `355`.
- The "8-vCPU host" text is on `Q4.md:147`, not `146`.

**R-6. A stale comment in `helpers.ts:200-201`.** It still says "Allow a brief (<= 300ms) settle
window", but the wait is now 1.5 s or 15 s. Update it together with R-1.

### Not a finding: the batch-15b ref has moved on
The author merged `582e214`. While I worked, `refs/coord/batch15b-wip` moved to `b12cf60` and
then to `1defa98` (batch 15 integration fix Y and the K88 test fix). The fit check below uses
`1defa98`.

## What the fix round got right (checked)

- **M1** (`keyboard.spec.ts:20-169`): the `:focus-visible` and data-attribute shortcuts and the
  parent fallback are gone. Candidates are now only the active element, `label[data-set-complete]`
  and `[data-focus-within]`. It waits for focus animations (300 ms cap) and checks 3:1 against
  the first background that is not transparent. Break A (global outline removed) is caught.
- **M2** (`semantics.spec.ts:34-55, 172-227`): an empty submit must show a `role="alert"` with
  text, scoped to the form, plus a matching assertive entry in the log. Typing `abc` must give
  `aria-invalid="true"` and an `aria-describedby` that points at visible text. Break D2 is caught.
- **B15-1** (`axe.spec.ts:461-477`): it clicks "Finish", scans the undone-sets alertdialog in both
  themes, confirms, then scans "Workout complete". Correct.
- **B15-2** (`keyboard.spec.ts:306-309`): the searchbox is found inside `main` by its name.
  Correct.
- **B15-3** (`reflow.spec.ts:78-120`): the `::before` size counts only when its `content` is not
  `none` and a hit test reaches the control. Break E2 is caught. (R-3 is a small gap.)
- **The Q4-BUG-1 fixme** is honest: as a normal test it fails at the missing h1 ("waiting for
  locator('h1').first() to be visible", `helpers.ts:166`). The longer wait in `helpers.ts`
  cannot hide a missing h1.
- **The Q4-BUG-4 fixme** is honest, and its title is right. The probe at 390×844 with 200% text
  found only overflowing elements inside `[data-testid="macro-summary"]`:
  - desktop-chromium: `scrollWidth` 425; "137 g left" and "201 g left".
  - iphone-webkit: `scrollWidth` 428; also "56 g left" and "25 g left".
  - At 100% text there is no overflow (ring 88 px). Forcing the first MacroSummary row to
    `flex-direction: column` removes all overflow on both engines. That confirms the cause:
    `MacroSummary.tsx:161` `min-[360px]:flex-row` together with the 176 px EnergyRing from
    `063721b` (Q3F-1k). Screenshots are in `.shots/Q4-recheck/` (not committed).
- **The text nits** (BUG-3 title, BUG-2 comment, "8-vCPU host") are done.

## Break-and-revert tally

Each break: edit, `npm run build`, one test on desktop-chromium with `--workers=1 --retries=0
--trace=off -g`, then `git checkout`. `git diff` was empty after each one, and a final rebuild
followed.

| # | Break | Test | Load | Expected | Result |
|---|---|---|---:|---|---|
| A | `styles.css:109` global focus `outline: none` | keyboard "onboarding flow" | 51.88 | FAIL | **FAIL** ✓ (Visible focus missing at Welcome Get started) |
| B | Searchbox `outline-none focus-visible:ring-2 focus-visible:ring-focus` (`TextField.tsx:180`) | keyboard "food search" | 52.40 | PASS | **FAIL** ✗ → R-2 |
| C | Searchbox `outline-none` only, no ring | keyboard "food search" | 50.76 | FAIL | **FAIL** ✓ |
| D | `QuickAddForm.tsx:132` drop `isInvalid: true` | semantics "sync status announces" | 49.45 | FAIL | PASS. Not a valid break: `TextField.tsx:41` derives `invalid` from `errorMessage` |
| D2 | `TextField.tsx:65` `<Input aria-invalid={false}`; error text and describedby kept | semantics "sync status announces" | 38.75 | FAIL | **FAIL** ✓ (expected "true", received "false") |
| E | `Button.tsx:160` sm 32 px | reflow "44x44 … every" | 46.47 | FAIL | PASS. Not a valid break: wrong line, sed matched nothing |
| E2 | `Button.tsx:161` sm `min-h-[32px]`, no `::before` | reflow "44x44 … every" | 33.77 | FAIL | **FAIL** ✓ (Controls smaller than 44x44 px) |
| P1 | Q4-BUG-1 fixme run as a normal test (untracked copy) | axe "Q4-BUG-1" | 32.28 | FAIL | **FAIL** ✓ (no h1) |
| P2 | Q4-BUG-4 overflow probe (untracked, `bypassCSP`) | both projects | 27.49 / 28.01 | MacroSummary only | ✓ (see above) |
| P3 | `helpers.ts:220` flat `1_500` cap | axe "ood library routes" | 32.56 | — | 2 passed → R-1 |

The probe specs were deleted after use and never committed.

## E2E on `dd2237e`, one spec file per run

`nice -n 10 npx playwright test e2e/a11y/<spec> --project=<p> --workers=1 --retries=0 --trace=off`
against one production build (`npm run build`, fixtures). Port 4969.

| Spec | Project | Load at start | Result | Time |
|---|---|---:|---|---|
| axe | desktop-chromium | 27.95 | 21 passed, **2 failed**, 1 skipped | 13.3 m |
| axe ("ood library routes", re-run) | desktop-chromium | 47.17 | **2 failed** | 3.1 m |
| keyboard | desktop-chromium | 40.66 | 5 passed, 1 skipped | 42.6 s |
| reflow | desktop-chromium | 40.61 | 5 passed, 3 skipped | 1.1 m |
| semantics | desktop-chromium | 45.61 | 8 passed | 1.0 m |
| themes | desktop-chromium | 43.75 | 4 passed | 33.6 s |
| axe | iphone-webkit | 53.30 | 22 passed, 2 skipped | 14.9 m |
| keyboard | iphone-webkit | 41.61 | 5 passed, 1 skipped | 46.3 s |
| reflow | iphone-webkit | 45.58 | 5 passed, 3 skipped | 1.4 m |

- desktop-chromium: 43 passed, **2 failed**, 5 skipped. Both failures are R-1.
- iphone-webkit (axe, keyboard, reflow): 32 passed, 0 failed, 6 skipped. This matches the author's
  counts for those specs.
- Skips are the fixmes Q4-BUG-1..4, K56 and, on WebKit, forced-colors.

## Batch-15b fit

- Base: `refs/coord/batch15b-wip` = `1defa98` (it moved from `582e214` to `b12cf60`, then to
  `1defa98`). Throwaway branch `tmp/q4-b15b`, then
  `git merge --no-ff origin/Kav1n/q4-perf-a11y` gave merge `77b8b72`.
- **Conflicts: none.** `package.json` and `package-lock.json` at the merge equal `dd2237e`, so the
  installed `node_modules` covers them (`npm ls lighthouse` shows lighthouse 13.7.0 and
  chrome-launcher 1.2.3). The merge changes 8 files compared with `dd2237e`: the batch's own work
  since `582e214`.
- `npm run build`: exit 0 (load 27.57).
- axe.spec.ts on desktop-chromium (load 27.03, 15.3 m): 21 passed, **2 failed**, 1 skipped. The
  two failures are the same Food library tests (R-1). Every other axe test passes on the merge.
- The temp branch was deleted and never pushed.

## Static checks on `dd2237e`

- `git diff --stat 6645b29 dd2237e`: 6 files (Q4.md and five `e2e/a11y` files), +406/−63, nothing
  under `apps/` or `packages/`. `package-lock.json` is unchanged from `6645b29`.
- `npx prettier --check` on the changed files: pass.
- Added lines over 120 characters: 0.
- `npm run typecheck`: exit 0.
- `LINT_BASE=6645b29 npm run lint:changed`: exit 0 (5 files).
- `npm run build`: exit 0.

## Recommended next steps

1. **The author (fix round 2, about 20 minutes):** fix R-1 and R-6 in `helpers.ts`. Then re-run
   `axe.spec.ts` on desktop-chromium and iphone-webkit, one run each, and update the §12 table.
2. If both pass, Q4 joins batch 15b. No re-review is needed beyond that re-run.
3. **Batch 16:** R-2, R-3, R-4 and R-5.
