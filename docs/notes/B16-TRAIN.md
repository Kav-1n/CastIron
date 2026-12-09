# B16-TRAIN — logger fit at large text (K80, K81, K82) and LG-1 review fixes

Branch `Kav1n/b16-train`, cut from `refs/coord/batch15b` (8a02a8b). Worker: Antigravity (gemini). Port 4959.

## Outcome

| Item | Result |
|---|---|
| a. K80 long weights fit the logger cell | **Fixed.** Weights of 6+ characters step down one type token per extra character (`sm`, `xs`, `2xs`) and give up half their side padding. Five-character weights ("102.5", "−22.5") keep the 16 px font and only give up the padding (`pad`). Up to four characters ("99.5", "100") change nothing. |
| b. K81 sticky header at 320x568 / 200% | **Fixed.** The header stays sticky only while it takes at most a third of the viewport; taller, it scrolls away with the page. 390x844 at 100% stays sticky exactly as before. Only the header's opening tag in WorkoutLoggerPage.tsx changed (one class, line 1570). |
| c. K82 pad labels at 200% | **Fixed.** Below a 16rem pad width the actions take two of five columns and drop most of their side padding. Gaps at 200%: Next 29.3 px / Done 12.3 px (390), 15.3 / 12.5 px (320); before 2.8 / 0.0 px and −2.5 / −5.2 px. 100% text is unchanged. |
| d. LG-1 review N1 | **Fixed.** Compact NumberField with a unit gets its own stacked width (`calc(90px+4rem)`); the routine editor's Duration field no longer clips its value at 140–200 px. |
| d. LG-1 review N2 | **Kept and explained** in a doc comment on `STACKED` in NumberField.tsx (see Decisions). |
| d. LG-1 review N3 | **Added** an E2E geometry check (logger-stepper-overlap, "routine editor compact Duration"); NumberField.layout.test.tsx is kept and extended. |
| e. LG-1 fix-check N1 | **Fixed.** Pairs no longer sits 2 px high: the NumberField frame is now an inset outline, so the group is 44 px like the select beside it. |
| e. LG-1 fix-check N2 | **Added** an assertion that Plate weight and Pairs share one line (boxes and labels within 0.5 px) at 390 and 1440 px. EquipmentSettingsSection.tsx did not need a change. |

## Files changed

- `apps/web/src/features/training/logger/SetRow.tsx` — `weightLengthStep(text)` (exported) and `data-long` on the coarse weight button and on the fine-pointer weight input.
- `apps/web/src/features/training/logger/setRow.css` — `.set-row-cell[data-long]` padding and the `sm` / `xs` / `2xs` font steps (type tokens, so they still follow text size).
- `apps/web/src/features/training/logger/WorkoutNumberPad.tsx` — `@container` on the pad root; keypad grid `@max-[16rem]:grid-cols-5`; action column `@max-[16rem]:col-span-2`; +/−, Next and Done `@max-[16rem]:px-1!`.
- `apps/web/src/features/training/logger/WorkoutKpiStrip.tsx` — a root ref and `useStickyFit(rootRef)`.
- `apps/web/src/features/training/logger/stickyFit.ts` — **new**: `STICKY_MAX_SHARE = 1/3`, `stickyFitFor`, `useStickyFit`. It is outside the listed files; it holds the K81 logic so WorkoutLoggerPage.tsx gets no new import or hook and changes only inside the header's opening tag. Only WorkoutKpiStrip uses it.
- `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx` — **only the header's opening tag (lines 1568–1571); the one changed line is 1570**: `data-[sticky-fit=tall]:static` added after `z-[var(--z-sticky)]` in the className. Nothing else in the file changed (`git diff -U0` shows one hunk, `@@ -1570 +1570 @@`).
- `apps/web/src/ui/NumberField.tsx` — `compactUnit` entry in `STACKED`; N2 doc comment; the frame (`FRAME` const) is an inset outline instead of a border, with the focus ring restated.
- Unit tests: `apps/web/src/ui/NumberField.layout.test.tsx` (updated + 2 tests), `logger/stickyFit.test.tsx` (**new**, 5 tests), `logger/SetRow.weightLength.test.ts` (**new**, 10 tests).
- E2E: `e2e/training-setrow-reflow.spec.ts` (K80 test), `e2e/training-logger.spec.ts` (describe "B16-TRAIN logger at large text (K81, K82)"), `e2e/logger-stepper-overlap.spec.ts` (Pairs one-line check, compact Duration test).
- This note. Shots in `.shots/B16-TRAIN/{before,after}/` with `index.html` (side by side); `.shots/` is git-ignored, so they are in the worktree only.

## Boxes before and after (iphone-webkit unless named)

**K80 weight cell** (text width vs content box of the cell):

| Value | Viewport | Before | After |
|---|---|---|---|
| "1102.5" (lb) | 390x844 | 16 px font, needs 54 px, content 50 px → clipped | 14 px font, text 47.3 px in 54 px content |
| "1102.5" | 320x568 | needs 54, content 48 → clipped | 14 px, text 47.3 in 52 px |
| "1102.25" | 390x844 | clipped | 12 px, text 48.1 px |
| "102.5" | 390x844 | 16 px, fits | 16 px, content 54 (padding halved only) |
| desktop-chromium input "1102.5" / "1002.5" / "102.5" | 390 / 320 | need 54/44 px, content 42 (390) / 40 (320) → all clipped | all fit (`pad` step fixes "102.5" with the font unchanged) |

**K81 logger header** (height; sticky or static):

| Viewport, text | Before | After |
|---|---|---|
| 390x844, 100% | 133.5 px, sticky | 133.5 px, sticky (unchanged) |
| 320x568, 100% | 176.4 px, sticky | 176.4 px, sticky (unchanged; 176 < 189) |
| 390x844, 200% | 406.3 px, sticky, room 437.7, weight cell not hittable at set 3 | 406.3 px, **static** (406 > 281) |
| 320x568, 200% | 433.7 px, sticky, room 134.3 px, header over the rows | 433.7 px, **static**, room 568 px at a centred set, weight cell hittable |

**K82 pad** (gap between label and key edge, each side):

| Viewport, text | Before | After |
|---|---|---|
| 390x844, 200% | keys 87 px wide; Next 2.8/2.8 px; "Done & ✓" 0.0/−0.0 px and overflowing | keys 129.6 px; Next 29.3; Done 12.3 |
| 320x568, 200% | Next −2.5; Done −5.2 (overflow) | keys 101.6 px; Next 15.3; Done 12.5 |
| 390x844 / 320x568, 100% | action key 87 / 69.5 px | unchanged (87 / 69.5 px; as wide as digit "1") |

**LG-1 Equipment, Plate weight vs Pairs** (y range of the control box; label top):

| Width | Before | After |
|---|---|---|
| 390 | Pairs 354.6–400.6 (46 px) vs select 356.6–400.6; labels 327.6 vs 329.6 | both 355.6–399.6 (44 px); labels aligned |
| 1440 | same 2 px offset | both 480.6–524.6; labels aligned |

**LG-1 compact Duration** (routine editor, value clipping): before 14 px clipped at 140 px and 4 px at 150 px; after no clipping at 140, 150, 160 and 200 px.

## Fail before, pass after

Before = the base build of 8a02a8b with the new tests; after = this branch. One spec per run, `--workers=1 --retries=0`.

| Project | Test | Before | After |
|---|---|---|---|
| desktop-chromium | setrow-reflow `[TR-3] K80` | **failed** (input clipped at 390 and 320) | passed |
| iphone-webkit | setrow-reflow `[TR-3] K80` | **failed** (54 needed vs 50 / 48) | passed |
| desktop-chromium | K81 320x568@200% | **failed** (room 134.3 < 284) | passed |
| iphone-webkit | K81 320x568@200% | **failed** | passed |
| both | K81 390x844@100% (guard: still sticky) | passed | passed |
| iphone-webkit | K82 390/320 @100% (guard) | passed | passed |
| iphone-webkit | K82 390x844@200% | **failed** (Next 2.8; Done 0.0, overflow) | passed |
| iphone-webkit | K82 320x568@200% | **failed** (Next −2.5; Done −5.2) | passed |
| desktop-chromium | K82 (all four) | skipped (iphone-webkit only: the pad is the coarse-pointer UI) | skipped |
| both | logger-stepper Pairs one line (390, 1440) | **failed** (2 px offset) | passed |
| both | logger-stepper compact Duration | **failed** (clipped 14 / 4 px) | passed |

Unit tests that fail before: `NumberField.layout.test.tsx` compact-with-unit width and outline tests; `stickyFit.test.tsx` and `SetRow.weightLength.test.ts` are new modules (they cannot import on the base).

## Commands and results

All with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; E2E_PORT=4959`. Load on 8 cores was 22–38 throughout.

- `npx vitest run apps/web/src/features/training/logger/ apps/web/src/ui/ apps/web/src/features/training/training-logger.test.tsx --maxWorkers=2` → **19 files, 120 tests passed**.
- `npm run typecheck` → exit 0.
- `LINT_BASE=8a02a8b npm run lint:changed` → exit 0 (12 files). Note: a stale ESLint cache entry (`node_modules/.cache/eslint/`) kept reporting errors from an older version of training-logger.spec.ts after the file was fixed; plain `npx eslint` on the file was clean, and deleting this worktree's cache file made lint:changed clean too.
- `npx prettier --check` on every changed and new file → clean.
- `nice -n 10 npm run build` → exit 0; `npm run check:bundle` → **PASS, 187.75 KB gzip (12.25 KB headroom of 200 KB)**.
- Final E2E (after build, `nice -n 10 timeout 1500 npx playwright test <spec> --project=<p> --workers=1 --retries=0 --trace=off --reporter=list`):

| Project | Spec | Result | Time | Load (1/5/15 min) |
|---|---|---|---|---|
| desktop-chromium | training-setrow-reflow | 2 passed | 13 s | 37.4 / 32.0 / 31.7 |
| desktop-chromium | logger-stepper-overlap | 7 passed | 32 s | 37.7 / 32.3 / 31.7 |
| desktop-chromium | training-logger | 17 passed, 5 skipped (touch-pad tests are iphone-webkit only) | 168 s | 37.1 / 32.7 / 31.9 |
| iphone-webkit | training-setrow-reflow | 2 passed | 16 s | 44.7 / 39.4 / 34.7 |
| iphone-webkit | logger-stepper-overlap | 7 passed | 56 s | 49.4 / 40.8 / 35.3 |
| iphone-webkit | training-logger | 19 passed, 3 skipped (desktop-only and Chromium-only tests) | 243 s | 42.5 / 40.2 / 35.4 |
| desktop-chromium | ui-refresh-training | 27 passed | 226 s | 59.1 / 48.5 / 39.6 |
| desktop-chromium | training-library-gyms | 6 passed | 46 s | 43.6 / 47.9 / 41.5 |
| desktop-chromium | a11y/reflow | 5 passed, 3 skipped | 58 s | 43.4 / 47.1 / 41.5 |

No retries were needed. The full CI and desktop-webkit were not run here (pre-merge gate).

## Decisions

- **K81 measured in JS, rule "one third".** On iOS the root font follows Dynamic Type (`-apple-system-body`), which media queries cannot see, and the header height depends on how its rows wrap; so the header is measured (ResizeObserver + window resize) and `data-sticky-fit="tall"` turns it `static`. A third keeps the 390x844@100% header (133.5 of 844) and the 320x568@100% header (176 of 568, limit 189) sticky, and lets go at large text. It also makes 390x844@200% static (406 > 281), where the sticky header was covering set rows too. The attribute is written on the element directly, so a resize re-renders nothing. The keypad-scroll logic that reads `headerRef` still works when the header is static, because it uses `getBoundingClientRect`. Taps are unchanged: the totals are one scroll up, the back link and Finish stay in the header.
- **K82 with a container query below 16rem.** At 100% text the pad is 22.9rem wide at 390 and 18.5rem at 320, so the change never applies there; it starts at about 150% (390) and 125% (320). Five columns give the actions 2/5 of the width instead of 1/4; key positions and the number of taps are unchanged.
- **K80 steps are type tokens** (`--text-sm`, `--text-xs`, `--text-2xs`), so long weights still scale with text size. Length is counted in UTF-16 units of the trimmed text; every character a weight can show is one unit.
- **N2: the stacked order stays −, value, +.** Both buttons have `tabIndex={-1}`, so Tab reaches only the input (the arrow keys step it); each button's accessible name includes its field ("Decrease Pairs"), so screen-reader users hear which field they change. Reordering the DOM would make reading order differ from what sighted users see.
- **NumberField frame is an inset outline, not a border.** That makes the group 44 px (the select's height) without changing its inner layout. The base-layer `[data-focus-visible]` ring would be overridden by the outline utilities, so the focus ring is restated in the frame classes (`data-[focus-visible]:outline-2 outline-offset-2 outline-focus`); the invalid state uses a 2 px danger outline.
- **Text scale in E2E is set before first paint.** In WebKit, changing the root font-size after paint leaves some elements with stale rem-based font sizes (seen: pad labels at 16 px under a 32 px root while their rem padding grew). The new tests therefore set the scale with an init script; it waits for `<html>` with a MutationObserver, because WebKit init scripts can run before `documentElement` exists. Each test asserts the root font is 16 × scale before measuring.
- **K82 opens the pad with focus + Enter.** At 200% the bottom tab bar or the header can lie over the weight cell, so a click would hit them; keyboard opening is the same code path.

## Open issues

- Weights of 9+ characters (e.g. "10002.25") use the smallest step and may still be tight at 320 px; no realistic weight is that long.
- At 200% text the long-value font steps also apply although the cells are wider there; the value stays readable (it still scales), just a step smaller than it could be.
- "Done & ✓" wraps to two lines at 200% text; both lines sit inside the key with ≥12 px side gaps.
- Three className lines exceed 120 characters (logger header, pad root, `STACKED` value). They follow the existing pattern for long Tailwind strings and Prettier leaves them.

## Recommended follow-ups

- `e2e/support` (not mine) could offer a shared load-time `setTextScale` like the one in training-logger.spec.ts. The existing dynamic helper changes the root font after paint, which is unreliable in WebKit and may make other large-text specs flaky.
- The K82 container-query pattern could also suit other bottom sheets with action columns.
