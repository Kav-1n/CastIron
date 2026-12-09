VERDICT: FAIL (0 blocking, 1 major, 2 minor, 8 nits)

# Q3F-4 re-check — fix round on `Kav1n/q3f-4-body` at `b6aecc4`

Reviewer: Orca worker `c9364a50` (task `task_399df275063b`, dispatch `ctx_fa8da756e8b4`). Review only: no app code was
changed. The only edits to app code were temporary break-and-revert edits, and each was restored. This note is the only
file committed, on `Kav1n/q3f-4-recheck` (branched from `b6aecc4`).

## Summary

The fix round really fixes all six mandatory findings from my first review (`docs/notes/Q3F-4-review.md` at `3bd78aa`):
B1, M1, m1, m2 (its order part), m3 and m4. Each fix is sound and has a test that fails when the fix is removed (see
break-and-revert). Nits 1, 2, 3, 9, 13 and 14 are fixed, and nit 5 matches the author's shots.

The m2 fix adds a new problem. The sticky "Proposed targets" bar shown above the form on phones
(`TargetsEditor.tsx:679-713`) wraps one word per line when text is large, because the macro line shares a row with the
button. At **200 % text it is 538 px tall** at both 390×844 (64 % of the screen) and 320×568 (95 % on WebKit, 88 % on
Chromium). It stays stuck at the top while the user scrolls, so it covers most of the screen. **Every field the user
tabs to, or that gets focus in code, is completely hidden under it** (WCAG 2.2 SC 2.4.11 Focus Not Obscured, AA: fail).
The form can't be read under the bar, and after "Review & save" the "Your targets" heading is hidden. This is a major
finding. Most of it is fixed by keeping the bar to one or two lines and adding `scroll-padding-top`. The rest of the fix
round can merge once that is done. A one-file fix should be enough, plus one E2E.

## Findings

### MAJOR-1 — the sticky mobile summary covers the form at 200 % text (new, from the m2 fix)

- **Where:** `apps/web/src/features/targets/TargetsEditor.tsx:679-713`. Line 682 is the bar's className
  (`sticky top-0 … flex items-center justify-between gap-3 … lg:hidden`). Line 684 is the `min-w-0 flex-1` text
  column. Lines 695-699 are the macro `<span>`. Lines 709-711 are the `Review & save` button, which sits in the same row.
- **What happens** (measured in the probe below, `getBoundingClientRect`, root `font-size` 200 %):

  | Viewport, engine | Bar height | Share of viewport | Focused field after Shift+Tab upward (A1–A6) | Focus set in code on a covered field (B) | After Review & save |
  |---|---|---|---|---|---|
  | 320×568, iphone-webkit | 538 px | 94.7 % | A2–A6: 100 % hidden | 100 % hidden | heading hidden; Save (822–920) off screen; page 13,681 px tall |
  | 320×568, desktop-chromium | 502 px | 88.4 % | A2–A6: 100 % hidden | 100 % hidden | heading hidden |
  | 390×844, iphone-webkit | 538 px | 63.7 % | A1: 53 % covered; A2–A6: 100 % hidden | 100 % hidden | heading (25–74) hidden; Save in view |
  | 390×844, 100 % text, both engines | 84 px | 10 % | Year input and January select 66 % covered | 50 % covered | fine |

  The macro text "P 166 g · C 158 g · F 62 g" wraps one word per line ("P / 166 / g · / C / …"), because the button
  keeps its width and leaves the text column about 6 characters wide. The bar is `bg-surface-raised/95` with
  `backdrop-blur-sm`, so the covered form shows faintly through it, which makes it worse
  (`.shots/Q3F-4-recheck/iphone-webkit__targets__shift-tab-dark__text200-390.png`: the "Daily water" input and "Use
  default" sit behind the macro column).
- **Why it matters:** 200 % text is a normal iOS Dynamic Type setting (the accessibility sizes go higher). At that size
  the targets form is very hard to use on an iPhone. The WCAG 2.2 AA failures are 2.4.11 (a focused component is
  entirely hidden by author content) and, in spirit, 1.4.10 Reflow and 1.4.4 Resize Text (content can't be read under
  the bar). The existing E2E `[TG-1] (Q3-4-10 / m2)` (`e2e/targets-editor.spec.ts:379`) only tests 100 % text, so
  nothing catches this.
- **Fix (all small, in this file):**
  1. Keep the bar short. Put the button on its own row or under the numbers when space is tight (`flex-wrap`, with the
     text column `basis-full` on narrow containers, or a container query). Make the macro line `whitespace-nowrap`
     with `truncate`, or drop the macros from the bar when it is narrow (the energy and the button are enough).
  2. Drop `sticky` when the bar is tall: a container or media query (for example sticky only at `min-height` /
     `min-width` where it fits on one or two lines), or a `ResizeObserver` that removes `sticky` when the bar is taller
     than about 20 % of `innerHeight`.
  3. Set `scroll-padding-top` on the scroller (or `scroll-margin-top` on the form fields) equal to the bar's height, so
     focus and `scrollIntoView` keep fields out from under it. This also fixes MINOR-1.
  4. Add an E2E at 320×568 and at 390×844 with 200 % text that checks the bar is ≤ 25 % of the viewport height (or not
     sticky) and that a field focused with Shift+Tab is not covered by the bar.

### MINOR-1 — at 100 % text, fields reached by Shift+Tab end up mostly under the bar

- **Where:** same bar, `TargetsEditor.tsx:682`. The html element has `scroll-padding-top: auto` (checked in the probe).
- **What:** at 390×844 with 100 % text (both engines), going upward with Shift+Tab leaves the Year input and the
  January select 66 % under the 84 px bar. Setting focus in code on a covered Year input leaves it 50 % covered.
  It is not entirely hidden, so AA 2.4.11 passes, but AAA 2.4.12 fails and the field being typed into is hard to see.
- **Fix:** step 3 of MAJOR-1 (`scroll-padding-top` the height of the bar).

### MINOR-2 — "Review & save" lands on "Why these numbers?", not on Save

- **Where:** `TargetsEditor.tsx:219-233` (`focusPreview`): it scrolls the preview to the top and focuses the first
  button, which is the "Why these numbers?" disclosure.
- **What:** on a phone, saving from the top now takes two taps (Review & save, then Save) and a keyboard or switch
  user gets dropped on a disclosure. Compared with `d416ae8` (preview first on phones, Save near the top) that is one
  more tap. Compared with the pre-Q3F-4 baseline (preview at the bottom) a scroll became a tap, so it is roughly even
  under Kavin's rule (keep or reduce taps; keep key actions where users look), but the button's label promises "save".
- **Fix:** have the button focus Save (`preventScroll` then scroll Save into view), or relabel it "Review", or, when
  the draft is valid and changed, make it save directly with the same confirmation as Save.

### Nits

1. `GoalStep.tsx:198-200`: the loading state is an empty `sr-only` `role="status"` span with an `aria-label`. Most
   screen readers announce live-region text content, not `aria-label`, so nothing may be read. Put the text inside the
   span ("Loading target estimate") instead of in `aria-label`.
2. `GoalStep.tsx:75-182` repeats `planOnboarding`'s input building (`finish.ts:35-89`): settings, check-in input, day
   targets and `proposeForSave`. The two match today (goal weight affects only `lowBmi` status, `packages/core`
   `goals.ts:53-61`, so the kcal is the same), but they can drift apart. Share one helper.
3. The mobile summary bar is not `aria-hidden`, so screen-reader users hear the targets twice (bar, then "Your
   targets"), and "P 166 g · C 158 g · F 62 g" is read letter by letter. Hide the numbers from AT (keep the button), or
   give them full words in sr-only text ("Protein 166 grams …").
4. `docs/notes/Q3F-4.md` (fix round, checks table) says the onboarding + targets + body Vitest run has 32 files. It has
   33 (`StepChunkBoundary.test.tsx` and `q3f4Fixes.test.ts` are new). 404/404 tests matches.
5. `TargetsEditor.test.tsx:423-470`: the B1 absence regex `/Formula estimate|Estimate \(±|kcal|kJ/i` is
   case-insensitive. The lifeStage numbers-light blocker copy (`TargetsEditor.tsx:259`, "can't go below the formula
   estimate") would match it if a later fixture turned on a life stage inside the card. It is fine for today's
   fixture. Make "Formula estimate" case-sensitive, or assert on the test IDs only.
6. `StepChunkBoundary`: when Try again fails a second time, focus still goes to the step heading (`onRecovered` runs in
   the `setState` callback, `OnboardingPage.tsx:174-185`) rather than staying on or near the error card. My probe
   (temporary unit test, deleted) showed the card and Try again come back and `onFailedChange` goes `[true, false,
   true]`, so the state is right. Only focus is off.
7. The `[TG-1]` E2E does not cover 200 % text, the bar's height or the Review & save target (see MAJOR-1, fix 4).
8. New lines over 120 characters in the fix round (prettier passes and there is no lint rule):
   `TargetsEditor.tsx:682`, `ProposalCards.tsx:156/189/194/201/208/215` (re-indented classNames),
   `targets/lazyParts.tsx:60`, `pages.test.tsx:559`, `TargetsEditor.test.tsx:423`, `e2e/onboarding-flow.spec.ts:463`,
   `e2e/targets-editor.spec.ts:379/402`.

Deferred nits 4, 6, 7, 8, 10, 11, 12 and the SplitPane slot idea can wait until after the release. About nit 6: my
probe shows that in stacked mode (320 px with 200 % text on /check-in) the Chromium and WebKit accessibility trees name
the cells "Current 2,338 kcal", "Proposed 2,222 kcal" and "Change −116 kcal", because the CSS `content: attr(data-label)`
is included. A screen reader that also reads the column header will say "Current, Current 2,338 kcal". It only happens
in stacked mode, so it stays a deferred nit.

## Answers to the soundness questions

**2a — B1: is the test now deterministic and does it test the right thing?** Yes.
`TargetsEditor.test.tsx:423-470` waits for `NUMBERS_LIGHT_TARGETS_NOTICE` before any absence check, so the
settings-load race is gone. It scopes the absence checks to the `[data-ui="card"]` that holds "Your targets"
(`targets-preview-energy`, "Why these numbers?", and the regex) and checks that the mobile summary shows no kcal. In
that card the WB6 disclaimer ("general wellness estimates") does not match the regex, and the other numbers-light copy
has no figures. I ran the full file 3 times in a row: 16/16 each time (loads 59.94, 61.11, 63.98). Break-and-revert
fails it (below). Nit 5 notes one fixture-dependent risk.

**2b — M1: is the stale flag cleared on every exit path, and is a second failure handled?** Yes.
`OnboardingPage.tsx:160-164` (`componentWillUnmount`) clears the flag when a failed boundary unmounts (Back, browser
Back, Skip). `onRetry` (`:174-185`) clears it, bumps `attempt` and calls `onRecovered`. The setter at `:244-248` keeps
another step's flag. A temporary unit probe of a second failure after Try again showed the card and Try again again,
`onFailedChange` calls `[true, false, true]` and `onRecovered` once (nit 6 is about focus only). The new E2E `[ON-2]`
(`e2e/onboarding-flow.spec.ts:463`) fails on the `d416ae8` page and passes on `b6aecc4`.

**2c — m1: do the goal step, summary and /targets agree, and is there a wrong-number flash?** They agree, and there is
no flash. `GoalStep.tsx:75-102` loads the same kit, settings, check-in input and day targets as `planOnboarding`
(`finish.ts:35-89`), and `:128-182` calls `proposeForSave` with the same input except `goalWeightKg: null`, which only
changes `lowBmi` status, not kcal. My probe on both engines: goal step "(about 1,858 kcal/day)", summary 1,858 kcal,
/targets 1,854 kcal. The 4 kcal gap was accepted in the first review (the /targets re-run uses
`goalChange`/`previousTdee`). With the kit chunk delayed 2.5 s, the text reads "About 0.35 kg a week" (plus the sr-only
status) and then adds "(about 1,891 kcal/day)" for that fresh-user fixture. No wrong number is ever shown, only
added text. The formula fallback (`:155-181`) is used only on error.

**2d — m2: do DOM order, focus order and visual order match on desktop and phone, and is Save reachable?** The order
part is fixed. `TargetsEditor.tsx:715-720` renders the summary bar, then `<SplitPane primary={form} secondary={preview}/>`,
so the form comes before "Your targets" in the DOM, in focus order and on screen at both 390 and 1440 (`[TG-1]` and my
1440 shot). Save is reachable at 390 with 100 % text (Save at 575–625 after Review & save). The sticky bar added to
keep the numbers visible is the source of MAJOR-1, MINOR-1 and MINOR-2.

**2e — m3: is the goal weight dropped when the field is hidden, and are presets right?** Yes. `finish.ts:45-49` nulls
the goal weight when the goal weight field is hidden (life stage or "track"), and the under-18 preset is balanced.
`q3f4Fixes.test.ts:44-61` covers pregnancy T2 with goal weight 40 → status ok and `null` saved, plus "track".

**2f — m4: do the bundle numbers match?** Yes. `npm run check:bundle` at `b6aecc4`: total gzip 186.34 KB, 13.66 KB
headroom, as the note says. The eager `targets-*.js` chunk is 1.74 KB gzip (1.63 KB at `d416ae8`, +0.11 KB).

**2g — nits claimed fixed.** Nit 1 and nit 5: `targets/lazyParts.tsx` focuses the heading and reserves
`min-h-[396px] lg:min-h-[349px]`; I checked the author's shots in `.shots/Q3F-4-fix/shell/` but did not re-measure.
Nit 2: `TargetsEditor.tsx:590` adds a `flex flex-col gap-3` wrapper (seen in `targets loaded-dark 1440` and
`loaded-light 390`). Nit 3: `checkin/ProposalCards.tsx` ~`:147` adds `flex flex-col gap-4`, and the cells stack evenly
below `@[10rem]` (`check-in text200-dark 320`). Nit 9: `q3f4Fixes.test.ts:63-94`. Nit 13: `pages.test.tsx` ~`:468-478`,
`BodyPage.test.tsx:248-258` and `PhotosPage.test.tsx:330-337` find buttons by role and name, and
`TargetsPage.test.tsx:147-156` checks focus on `#targets-birth-year`. Nit 14: `StepChunkBoundary.test.tsx` (new) covers
the error card, retry, heading focus and clearing on unmount.

## Break-and-revert

| Finding | Break | Test | Broken | Restored | Load (before run) |
|---|---|---|---|---|---|
| B1 | removed `\|\| numbersLight` from `estimateLabel` and `mathRows` in `TargetsPreview.tsx:88,97` | `npx vitest run --maxWorkers=2 src/features/targets/TargetsEditor.test.tsx -t "Q3-4-10"` | **FAIL** 1 failed / 15 skipped | **PASS** 1 passed / 15 skipped | 68.46 / 69.12 |
| M1 | `OnboardingPage.tsx` replaced with the `d416ae8` version, rebuilt | `playwright test e2e/onboarding-flow.spec.ts -g "M1"` | **FAIL** on iphone-webkit and desktop-chromium (`expect(locator).toBeEnabled() failed` on Next) | **PASS** on both (full spec runs below) | 69.61 (build), 66.35, 65.60 |
| m2 | `TargetsEditor.tsx` replaced with the `d416ae8` version, rebuilt | `playwright test e2e/targets-editor.spec.ts -g "m2"` | **FAIL** on desktop-chromium and iphone-webkit (`expect(received).toBe(expected)`) | **PASS** on both (full spec runs below) | 60.29 (build), 59.51, 58.17 |

After the reverts `git diff` was empty, HEAD was `b6aecc4`, and `apps/web/dist` was rebuilt from `b6aecc4` before the
E2E runs below.

## Commands and results

All Playwright runs used `nice -n 10 timeout 900 npx playwright test <spec> --project=<p> --workers=1 --retries=0
--trace=off --reporter=list`, one spec file per run, against the production build (`E2E_PORT=4959`). Vitest used
`--maxWorkers=2`. No full CI and no full E2E.

| Command | Result | Load |
|---|---|---|
| `npm run build` (at `b6aecc4`) | exit 0 | 55.7 |
| `npx prettier --check` on the 16 changed `.ts`/`.tsx` files | PASS | 44.46 |
| `npm run typecheck` | exit 0 | 43.06 |
| `LINT_BASE=d416ae8 npm run lint:changed` | exit 0, 16 files linted | 45.31 |
| `npm run check:bundle` | PASS, 186.34 KB gzip, 13.66 KB headroom | 45.31 |
| `cd apps/web && npx vitest run --maxWorkers=2 src/features/onboarding src/features/targets src/features/body` | PASS, 33 files, 404/404 tests | 45.31 |
| `npx vitest run --maxWorkers=2 src/features/targets/TargetsEditor.test.tsx` × 3 in a row | 16/16, 16/16, 16/16 | 59.94, 61.11, 63.98 |
| Temporary unit probe: second failure after Try again (deleted) | as in 2b | 62.47 |
| Probe spec (temporary, deleted): /targets at 390, 1440, 320×568 and 390×844 with 200 % text, and onboarding parity, on iphone-webkit | data and PNGs collected; the runner marked 3 runs failed only because the fixture's CSP check caught WebKit's "Refused to apply a stylesheet" from Playwright's screenshot style injection (the root config has no `bypassCSP`; not an app issue) | 61.15, 74.64 |
| Same probe on desktop-chromium | 4/4 passed | 71.66 |
| Probe spec 2 (temporary, deleted): /check-in stacked cells at 320 with 200 % text, aria snapshot and CDP accessibility tree | desktop-chromium 1/1, iphone-webkit 1/1 | 65.77, 67.10 |
| Break-and-revert builds (M1 broken, m2 broken, restored) | exit 0, exit 0, exit 0 | 69.61, 60.29, 54.84 |
| E2E `onboarding-flow.spec.ts`, desktop-chromium | PASS 13/13 (51.9 s) | 54.55 |
| E2E `onboarding-flow.spec.ts`, iphone-webkit | PASS 10, 3 skipped (Chromium-only) (2.8 min) | 50.09 |
| E2E `targets-editor.spec.ts`, desktop-chromium | PASS 13/13 (1.1 min) | 62.68 |
| E2E `targets-editor.spec.ts`, iphone-webkit | PASS 12, 1 skipped (Chromium-only 200 % guard) (3.3 min) | 54.99 |
| E2E `checkin-flow.spec.ts`, desktop-chromium | PASS 12/12 (1.2 min) | 51.85 |
| E2E `body-measure.spec.ts`, desktop-chromium | PASS 17/17 (1.1 min) | 53.87 |

These match the author's E2E tallies. The `targets-editor` spec passes even with MAJOR-1 present, because none of its
tests measures the sticky bar at 200 % text.

## Pictures checked

Author's shots (`.shots/Q3F-4-fix/`): check-in `text200-dark 320` (nit 3 fixed, even stacking and a gap before
Note), onboarding-goal `loaded-light 390` (1,858 kcal/day), onboarding-profile `recovered-after-back-dark 390` (About
you form, Next enabled), targets `loaded-dark 1440` (gaps fixed, form left, preview right) and targets `loaded-light
390` full page (Your targets and Save at the bottom).

My captures (`.shots/Q3F-4-recheck/`, light and dark, `iphone-webkit__` and `desktop-chromium__` prefixes):

- `targets__top-light__390`, `top-dark__390`, `shift-tab-light__390`, `after-review-light__390`: clean at 100 % text.
  The bar is one compact row and Save is in view after Review & save.
- `targets__top-dark__text200-320`, `shift-tab-dark__text200-320`, `after-review-dark__text200-320`: MAJOR-1. The
  bar fills almost the whole screen above the tab bar.
- `targets__top-dark__text200-390`, `shift-tab-dark__text200-390`, `after-review-dark__text200-390`: MAJOR-1 at
  iPhone width. The bar covers the top two thirds and the form shows through it.
- `desktop-chromium__targets__top-dark__1440`: no bar (`lg:hidden`), layout unchanged.

## Recommended next step

One short fix round on `Kav1n/q3f-4-body` for MAJOR-1 (bar short at large text, or not sticky when tall, and
`scroll-padding-top`, which also fixes MINOR-1), MINOR-2 (Review & save focuses Save) and the E2E in MAJOR-1 fix 4.
The nits can go along with it or after the release. Everything else in the fix round is ready to merge.
