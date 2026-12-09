# B16-UIKIT2 review (Kav1n/b16-uikit2 @ 3ed540b)

Reviewer: Claude (Orca worker fb871fcb), other model family from the author (Gemini, Neon).
Branch reviewed: `Kav1n/b16-uikit2`, tip `3ed540b` (`fb60ff6`, `64734cf`, `3ed540b`) on `8a02a8b`
(`refs/coord/batch15b`). Sources: `docs/notes/Q3F-1k-recheck.md` (R-m4), `docs/notes/Q3F-1s-review.md` (nits 5
and 6), `docs/notes/Q3F-3c-recheck.md` (r5), `docs/notes/Q3F-1k-recheck2.md` (R2-n2), the author's
`docs/notes/B16-UIKIT2.md`. Review date: 2026-12-09, 09:44 to 10:05 UTC (server load 38 to 68 on 8 cores).

## Verdict: FAIL (0 blocking, 1 major, 1 minor, 5 nit)

Rule used, as in the earlier reviews: any major finding makes the verdict FAIL; PASS WITH NITS allows only minor
findings and nits.

Items c (Tabs), e (Dialog), f (ChartContainer) and h (body-measure) are done and correct, and each behaviour change
fails before on `8a02a8b`. Item d (Banner) fixes the 320 px word breaks, but when the Banner is dismissible it moves
the dismiss button in front of the title and body in the DOM, so focus order and screen-reader reading order now
start with "Dismiss notice". The worst case is the assertive `role="alert"` write-error banner in the workout logger
(R-1, major). The fix is small and stays in Banner.tsx: keep the DOM order and place the parts with CSS grid areas.
Everything else is clean: scope, typecheck, lint, bundle, 12/12 unit tests, six E2E spec runs on the tip (45 passed,
0 failed, 3 known `fixme` skips) and the fit with the four open B16 branches.

## Findings

### R-1 (major): dismissible Banner reads and focuses "Dismiss notice" before its content

- Where: `apps/web/src/ui/Banner.tsx:66-83`. When `onDismiss` is set, the icon and the dismiss button share a
  wrapper (`:68-71`) placed before the body (`:76-83`). From 360 px the wrapper is `min-[360px]:contents` and CSS
  `order` (`:59` `order-3`, `:78` `order-2`) draws the button last, but DOM order, and so tab order and the
  accessibility tree, stays button → body. The author's note (`B16-UIKIT2.md:18-20`) describes the visual layout
  only; the Banner unit tests (`Banner.test.tsx`) check class strings and do not cover order.
- Evidence (probe spec on both builds, same result on desktop-chromium and iphone-webkit at 390x844, 1440x900 and
  320x568 @ 200%; dismissible info banner with an action):

  | Build | Tab order inside the banner | Accessibility tree under `status` |
  | --- | --- | --- |
  | tip `3ed540b` | `Dismiss notice` → `Set up targets` | button Dismiss notice, title, text, button Set up targets |
  | base `8a02a8b` | `Set up targets` → `Dismiss notice` | title, text, button Set up targets, button Dismiss notice |

- Who sees it: the three dismissible Banners, `apps/web/src/features/targets/TodayCards.tsx:55` (info, with an
  action), `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:1103` (`variant="danger"`, so
  `role="alert"`, with "Export data" and "Open diagnostics" links) and `:1131` (warning). The danger one is
  announced the moment a write fails, and now starts with "Dismiss notice" instead of the error.
- WCAG 2.2: 1.3.2 Meaningful Sequence (DOM order no longer matches the reading order) and 2.4.3 Focus Order.
  Visually the button sits top-right on the title's line, so dismiss-first focus is arguable on its own; the
  announcement and reading order are the clear harm.
- At 390x844 with 100% text the rendered boxes are identical on tip and base (icon 35,316; button 321,310; title
  67,314; banner height 181 on chromium, 204 on webkit), so the fix below can keep the look exactly.
- Suggested fix: keep DOM order icon → body → button and lay it out with a grid instead of `contents` + `order`:
  below 360 px `grid-template-areas: 'icon . dismiss' 'body body body'`, from 360 px
  `'icon body dismiss'` with `grid-cols-[auto_1fr_auto]`; children get `[grid-area:icon]`, `[grid-area:body]`,
  `[grid-area:dismiss]`. Add a test that tabs through a dismissible banner and expects the action before "Dismiss
  notice" (or a unit test on DOM order), and re-run the `[Q3F-1s nit 5]` ui-kit test.

### R-2 (minor): Tabs re-sync snaps a swiped tab list back; the note says it does not

- Where: `apps/web/src/ui/Tabs.tsx:98-127`, claim in `docs/notes/B16-UIKIT2.md:125` ("without affecting manual
  scroll").
- Probe: on Add food at 390x844 @ 200%, after the user swipes the tab list away from the selected tab, a window
  `resize`, a root font-size change, a tab `childList` mutation or a viewport-height change scrolls it back to the
  selected tab. Base `8a02a8b` does the same on resize and mutation, so this is not a regression; the tip adds
  more triggers (`focusin`, per-tab ResizeObserver, two frames).
- Risk: on iOS Safari a window `resize` fires when the toolbar collapses during page scroll, so a user who swiped
  the list can see it jump back. Follow-up (not blocking): skip the re-sync after a user scroll of the list until
  the selection changes, and correct the note's claim.

### Nits

- n1, Dialog at 200% text on short screens (`apps/web/src/ui/Dialog.tsx:21-26`): `max(1rem, …)` is 32 px when 1rem
  is 32 px, so at 320x568 @ 200% the ModalDialog box is 32..536 (max-height 504) against base 28.4..539.6 (511.2),
  3.6 px less per side. Footer buttons stay on screen (Clear caches bottom 511). Arguably better; no action needed.
- n2, landscape inset test strength (`e2e/ui-kit.spec.ts:213-270`): at 844x390 both dialogs are centred and narrower
  than the 47 px side insets, so the left and right checks pass on base too. Only the bottom check (base 370.5 >
  369) catches the defect. A wide dialog or a narrower viewport would make the side checks bite.
- n3, pictures 6 and 7 (AlertDialog portrait and landscape) show no defect before: the base box was already inside
  the insets, so they only show the centring shift. The note's measured boxes (`:50-53`) are accurate.
- n4, the banner element screenshots in `.shots/B16-UIKIT2/` are partly covered by the fixed bottom tab bar.
- n5, `YEAR_LABEL_RE = /\b\d{4}\b/` (`apps/web/src/ui/ChartContainer.tsx:73`) does not match non-Latin digits (for
  example Arabic-Indic), so those locales keep `space` 80, the old behaviour.

## Items

- c, Tabs (`Tabs.tsx`): OK apart from R-2. All frames, listeners and observers are released on unmount
  (`cancelFrames` at `:89`/`:154`, removals and disconnects at `:156-159`). It only sets `scrollLeft` (`:34`, `:37`)
  with no smooth behaviour, and `styles.css` forces `scroll-behavior: auto` under reduced motion, so reduced motion
  is honoured and the page does not scroll vertically. Clicking Recent took the page from scrollY 60 to 0 on both
  tip and base, so that jump is not from Tabs. No caller uses `keyboardActivation="manual"`, so the `focusin`
  handler cannot fight a focused but unselected tab. Unit break check: with `8a02a8b`'s `Tabs.tsx` the R-m4 test
  fails ("expected undefined to be type of 'function'"); restored, 3/3 pass.
- d, Banner (`Banner.tsx`): word breaks fixed, but see R-1. At 320x568 @ 200% the tip stacks to a column with 0
  mid-word breaks and no document overflow; base is a row that breaks inside 10 words ("Finish", "setting", …).
- e, Dialog (`Dialog.tsx:21-26`, `:82`): OK. Built CSS is valid:
  `max-height:min(90dvh, calc(100dvh - max(1rem, var(--safe-top)) - max(1rem, var(--safe-bottom))))`. Computed
  padding 59/16/34/16 (portrait insets), 16/47/21/47 (landscape), 16 all round (zero insets); computed max-height
  is a length on both engines (759.6 / 751 / 351 px). The overlay is portalled to `body`, so the
  `--safe-top: 0px` override inside `main` (`styles.css:237`) does not apply. Zero-inset boxes at 100% text match
  base exactly. The Sheet (`:229-301`) is unchanged, which is in scope.
- f, ChartContainer (`ChartContainer.tsx:73-80`, `:205-211`): OK. Ticks render `labels[idx]` verbatim, so testing
  the input labels is the right signal. Callers: NutritionDetail, BodyCard and WeightTrendCard give month and day
  only; ExerciseDetail and the strength view use `shortDayLabel` (`apps/web/src/features/progress/dates.ts:8`), which adds the year only for
  past years. No caller passes a 4-digit number that is not a year; current-year charts stay at 80 by
  construction.
- h, body-measure (`e2e/body-measure.spec.ts` `[Q3-4-11]`): OK. Only the dead `engineHasHyphenDict` probe and its
  return field are removed; the assertions are unchanged. The spec passes 18/18.

## Fail-before (tip specs against `8a02a8b`'s four UI files, then restored and rebuilt)

| Check | Project | Load | Base result | Tip result |
| --- | --- | ---: | --- | --- |
| `e2e/ui-kit.spec.ts` (Tabs 390, Tabs 320, Banner, Dialog) | desktop-chromium | 64.17 | 4 failed | 4 passed |
| `e2e/ui-kit.spec.ts` | iphone-webkit | 59.07 | 3 failed, Tabs 320 passed | 4 passed |
| `e2e/progress-exercise.spec.ts -g "Q3F-3c r5"` | desktop-chromium | 52.08 | failed | passed |
| `Tabs.test.tsx` with base `Tabs.tsx` | vitest | 42.81 | R-m4 failed, 2 passed | 3 passed (44.11) |

Tabs at 320 does not fail before on WebKit; the note claims fail-before on desktop-chromium only, which holds.

## Pictures

`ui-glyphs-review/.shots/B16-UIKIT2/index.html`, viewed: tabs, banner-light, chart, modal-portrait-after and
alert-landscape-before. They match the note: Quick is off-screen before and in view after; the before banner has 5
mid-word breaks and the after has 0; the chart has 3 crowded ticks before and 2 after; the portrait modal sits at
59..810. See n3 and n4.

## Fit

`git merge-tree` of `3ed540b` against `Kav1n/b16-uikit` `6f81fae`, nav-a-headers `b26d350`, b16-food `c947781a` and
nav-b-back `b03065d`: 0 conflicts each (about 09:49 and again at 09:58), the same as the coordinator's 09:37 result.

## Scope

`git diff --stat 8a02a8b 3ed540b`: 12 files, +835/−60, all allowed by the task. `progress-exercise.spec.ts` only
adds the `[Q3F-3c r5]` test; `body-measure.spec.ts` only removes the probe. No unrelated reformatting; lockfile
unchanged.

## Commands (1-minute load from `/proc/loadavg`)

Playwright runs: `nice -n 10 npx playwright test <spec> --project=<p> --workers=1 --retries=0 --trace=off`, one
spec per run, against the tip production build, `E2E_PORT=4969`.

| Command | Load | Result |
| --- | ---: | --- |
| `npm run build` (tip) | 38 | exit 0 |
| `vitest run --maxWorkers=2` Tabs, Banner, Dialog, ChartContainer tests | 41.46 | 12/12 passed |
| Tabs unit break (base `Tabs.tsx`) / restored | 42.81 / 44.11 | 1 failed 2 passed / 3 passed |
| probe spec (tip), desktop-chromium / iphone-webkit | 41.67 / 42.53 | all passed (measurements above) |
| probe spec (base UI files), desktop-chromium / iphone-webkit | 53.83 / 56.97 | all passed (measurements above) |
| fail-before runs | 52.08 to 64.17 | see table above |
| `e2e/ui-kit.spec.ts`, desktop-chromium | 51.41 | 4 passed |
| `e2e/ui-kit.spec.ts`, iphone-webkit | 52.27 | 4 passed |
| `e2e/progress-exercise.spec.ts`, desktop-chromium | 63.23 | 8 passed |
| `e2e/body-measure.spec.ts`, desktop-chromium | 68.08 | 18 passed |
| `e2e/a11y/reflow.spec.ts`, desktop-chromium | 64.42 | 5 passed, 3 skipped (existing `fixme`) |
| `e2e/nutrition-add.spec.ts`, iphone-webkit | 59.95 | 6 passed |
| `npm run typecheck` | 64.26 | exit 0 |
| `LINT_BASE=8a02a8b npm run lint:changed` (11 files) | 66.80 | exit 0 |
| `npm run check:bundle` | 66.82 | PASS, 12.25 KB headroom |
| `git merge-tree` × 4 | — | 0 conflicts each |

The first typecheck and lint pass ran while my untracked probe spec was still present and failed only on that file
(2 TS errors, 3 lint errors in `e2e/zz-b16u2.spec.ts`). After deleting it both are clean (rows above). The probe
spec, `test-results/` and scratch scripts were deleted; every break was reverted (`git diff` empty before this note).
