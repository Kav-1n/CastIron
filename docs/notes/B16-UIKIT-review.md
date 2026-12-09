# B16-UIKIT review (Kav1n/b16-uikit @ 6f81fae)

Reviewer: Claude (Orca worker fb871fcb), other model family from the author (Gemini, Neon).
Branch reviewed: `Kav1n/b16-uikit`, tip `6f81fae` (`c5f20fd`, `8f36a10`, `6f81fae`) on `e68569d` (B15B-FIX tip).
Sources: `docs/notes/Q3F-1k-recheck2.md` (R2-m1, R2-n1, R2-n3), `docs/notes/Q3F-3c-recheck.md` (r3), the author's
`docs/notes/B16-UIKIT.md`. Review date: 2026-12-09, 09:29 to 09:45 UTC (server load 57 to 85 on 8 cores).

## Verdict: FAIL (0 blocking, 1 major, 2 minor, 3 nit)

Rule used, as in the earlier reviews: any major finding makes the verdict FAIL; PASS WITH NITS allows only minor
findings and nits.

Items b, g and i are done and correct. Item a is half done: the new R2-m1 test proves the single ResizeObserver
(it fails on `0ea7fa9`), but its last step, "reacts via MutationObserver", still passes with the MutationObserver
switched off, because a pending rAF re-check from the previous step does the work (R-1). That is the item's stated
goal ("a deterministic jsdom test for the RadioGroup observers"), so it is major. The fix is about ten lines of test;
no runtime code changes. Everything else is clean: scope, typecheck, lint, bundle, unit tests, five E2E spec runs
(55 passed, 0 failed) and the fit with the four open B16 branches.

## Findings

### R-1 (major): the R2-m1 test does not prove the MutationObserver path

- Where: `apps/web/src/ui/components.test.tsx:1073-1080`, the "Mutate only documentElement.style.fontSize" step of
  `keeps one ResizeObserver across row->stack->row and reacts via MutationObserver (R2-m1)` (:988).
- Cause: the step just before (:1065-1069, stack → row) changes layout, so `evaluateLayout` calls
  `scheduleRecheck()` (`apps/web/src/ui/RadioGroup.tsx:294-297`, rAF at :232-239). That rAF is still pending when
  :1074 sets `itemWidth = 140`. `vi.waitFor` (:1078) polls on real timers, the rAF fires, `evaluateLayout` re-reads
  `itemWidth` 140 and stacks. The test passes whether or not the MutationObserver (:314-319) fires.
- Evidence (vitest, `components.test.tsx -t "R2-m1"`, each change reverted after, `git diff` empty):

  | Run | Change to `RadioGroup.tsx` | Load | Result |
  | --- | --- | ---: | --- |
  | a1 | `0ea7fa9` version (observers torn down per layout) | 78.31 | FAIL, `expected 2 to be 1` (RO half proven) |
  | a2 | tip, `mutationObserver?.observe(...)` (:316) disabled | 77.51 | **PASS** (MO half not proven) |
  | a3 | tip, MO disabled and the `scheduleRecheck` rAF disabled | 78.71 | FAIL, `Expected the element to have attribute` |
  | b1 | tip, only the collapsed-space hunk (:194-197) reverted | 80.70 | R2-n1 FAIL, R2-m1 pass |

- It is also not deterministic in the sense asked: the outcome depends on a real rAF landing inside the
  `vi.waitFor` window, not on the code under test.
- Suggested fix: drain the pending frame before the mutation, e.g.
  `await act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));` after :1071 (or stub
  `requestAnimationFrame` with a manual queue via `vi.spyOn`), then mutate inside
  `await act(async () => { document.documentElement.style.fontSize = '200%'; await Promise.resolve(); });` (MO
  callbacks are microtasks) and assert synchronously instead of `vi.waitFor`. Re-run a2: it must fail.

### R-2 (minor): the author's note describes an R2-n1 test that is not the one shipped

- Where: `docs/notes/B16-UIKIT.md:25-30`.
- The note names `counts collapsed inter-word spaces when measuring wrapped labels (R2-n1)` with the arithmetic
  `2 * (56 + 56 + 24) + 12 = 284 <= 286` and `ceil(14 * 0.3)`, and a fail-before message `expected "row" to be
  "stack"`. The shipped test (`components.test.tsx:1092-1148`) is `adds collapsed space width for multi-line wrapped
  labels when measuring row fit (R2-n1)`, with rects 50 + 40, padding 10, font 16 px, container 208 → stack and
  220 → row, and asserts with `toHaveAttribute`, which cannot print that message. The fail-before claim still holds
  (run b1 above), but the note's numbers cannot be checked against the code.

### R-3 (minor): the `[Q3-3-r3]` E2E checks the pill in one theme only

- Where: `e2e/progress-overview.spec.ts:383-419`. It runs in the default (light) theme. Geometry does not depend on
  theme today and my probe found the same numbers in dark (table below), so this is low risk; a dark pass (or a
  comment saying why one theme is enough) would match the other `[Q3-3-*]` checks.

### R-4 (nit): the R2-n1 unit test covers only the two-line case

- `components.test.tsx:1097-1101` mocks two rects. The one-rect path (:188-189, unchanged) and the three-rect path
  (`(rects.length - 1)` multiplier at `RadioGroup.tsx:197`) are not exercised. One extra assertion with three rects
  would pin the multiplier.

### R-5 (nit): "Restored `e68569d` `RadioGroup.tsx`"

- `docs/notes/B16-UIKIT.md:18`: the a1 restore put back the tip's `RadioGroup.tsx`, not `e68569d`'s (the fail-before
  step used `0ea7fa9`'s file). Wording only.

### R-6 (nit): the screenshot path is in another worktree

- `docs/notes/B16-UIKIT.md:61` points at `.shots/B16-UIKIT/index.html`. The files are in the `k37-sw-offline`
  worktree (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/k37-sw-offline/.shots/B16-UIKIT/`), not in the
  branch's worktree. Give the absolute path.

## Item checks

### Scope

`git diff --stat e68569d 6f81fae`: 7 files, +334/−15, all in scope: `chrome.tsx` (1 line, SECTIONS volume label →
`COPY.nav.volumePill`; `PageShell` untouched), `copy.ts` (+1, `volumePill: 'Volume'`), `RadioGroup.tsx` (one hunk in
`measureUnwrappedLabelWidth`, :191-198), `components.test.tsx` (an `act` import and the new describe block at
:987-1149), `progress-overview.spec.ts` (five link names → `'Volume'`, new `[Q3-3-r3]`), `Q3F-1k.md` (1 line),
`B16-UIKIT.md` (new). No reformatting. The B15B-FIX A change (px-pinned Radio padding and gap, focus
`scrollIntoView`) is intact.

### a (R2-m1): see R-1

The ResizeObserver half is good: one instance and zero disconnects across row → stack → row, one disconnect on
unmount, and it fails on `0ea7fa9`.

### b (R2-n1): correct, conservative

`RadioGroup.tsx:191-198` adds `(rects.length - 1) * ceil(0.3 * font)` when the label wraps. Real collapsed-space
width measured in the DOM (width of `x x` minus `xx` in the label font) at 320×568 with 200% text (28 px):

| Engine | Real space | Added per break |
| --- | ---: | ---: |
| Chromium | 7.0 px | 9 px |
| WebKit | 6.7-6.8 px | 9 px |

So it overestimates by about 2 px per break, which errs towards stacking a little early and never towards clipping.
A mid-word break (`overflow-wrap`) would add a space that is not there; also conservative. On `/settings/general` at
320×568 with 200% text the result is the same on `e68569d` and the tip in both engines: all six controls `stack`
(group 238 px, buttons 220 px), wrapped labels two lines (108 px tall), no clipping, document scrollWidth 320. The
change matters only for labels within a few px of the row limit, which is what R2-n1 asked for. Screenshots:
`.shots/B16-UIKIT-review/settings-general-320-200-{base,tip2}.png` (reviewer worktree, not committed).

### g (Q3F-3c r3): correct

The pill reads "Volume"; the h1 and `VolumeDetail.tsx:47` (`DerivedGate name={COPY.nav.volume}`) keep
"Volume & Freshness". Probe at the tip, light and dark, Chromium and WebKit (same numbers in all four):

| Viewport / text | Volume pill (x, width) | Row |
| --- | --- | --- |
| 320×568 @ 200% | whole, 32..176 (144) | `ul` 28..292 (264), scrolling row |
| 390×844 @ 100% | whole, 229..301 | `ul` 14..376; Nutrition, Targets off-row as before (scrolling row by design) |
| 390×844 @ 200% | whole | scrolling row |
| 1440×900 @ 100% | whole | all five links whole |

Accessible name equals the visible text ("Volume", one exact and one loose match in the sub-nav; WCAG 2.5.3). No
document overflow. The author's before value (pill 32..334, width 302, in a 264 px row) is consistent with the old
label. Opinion: "Volume" reads clearly beside Overview, Strength Score, Nutrition and Targets, the h1 gives the full
title, and taps are unchanged.

### i (R2-n3): correct

`docs/notes/Q3F-1k.md:317`: "inline on the title row" → "inline beside the text block, vertically centred". One line.

### Fit with open B16 branches

`git merge-tree --write-tree` against the tip: 0 conflicts with `Kav1n/nav-a-headers` (`b26d350`), `Kav1n/b16-food`
(`c947781a`), `Kav1n/b16-train` (`0c43ebb`), `Kav1n/nav-b-back` (`b03065d`). `nav-a-headers` changes only `PageShell`
(a phone-only status slot), not the sub-nav; `b16-food` touches another area of `components.test.tsx`.

## Commands and results

All on `6f81fae` (production build, port 4969), Playwright one spec file per run, `nice -n 10 --workers=1
--retries=0 --trace=off`.

| Command | Load at start | Result |
| --- | ---: | --- |
| `npm run build` | 72 | exit 0 |
| `vitest run src/ui/components.test.tsx` | 76.15 | 27/27 passed |
| `vitest run OverviewPage.test.tsx chrome.test.tsx` | 74.99 | 20/20 passed |
| Break-and-revert a1, a2, a3, b1 (table in R-1) | 77-81 | as listed; `git diff` empty after each |
| `npm run typecheck` | 81.34 | exit 0 |
| `LINT_BASE=e68569d npm run lint:changed` | 64.49 | exit 0 (5 files) |
| `npm run check:bundle` | 66.65 | PASS, 12.24 KB headroom under 200 KB |
| `e2e/progress-overview` desktop-chromium | 81.34 | 14 passed |
| `e2e/progress-overview` iphone-webkit | 64.90 | 14 passed |
| `e2e/settings-general` iphone-webkit | 68.68 | 7 passed |
| `e2e/nutrition-add` iphone-webkit | 62.86 | 6 passed, incl. `[Q3-2-14]` (:168) |
| `e2e/targets-editor` desktop-chromium | 56.75 | 14 passed |
| Probes (untracked, deleted): Volume pill, settings radiogroups tip vs `e68569d` | 65-76 | all passed |

No full CI or full E2E run was made (review scope). Probe specs and `.shots` were not committed.
