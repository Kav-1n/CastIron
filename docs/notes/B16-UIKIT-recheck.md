# B16-UIKIT fix-round re-check (Kav1n/b16-uikit @ 73c5d45)

- Reviewer: Claude (Orca worker fb871fcb), other model family from the author (Gemini, Neon).
- Branch: `Kav1n/b16-uikit`, tip `73c5d45` (`9e543ec`, `311553c`, `73c5d45`) on `6f81fae`, the tip of my FAIL review
  `0cac1c0`. Scope: the "Fix round" section of `docs/notes/B16-UIKIT.md` (R-1..R-6) and the B15B-FIX check items
  F1..F5 (`docs/notes/B15B-FIX-check.md` @ `9c6e525`). Short re-check, not a full review.
- Date: 2026-12-09, 10:23 to 10:45 UTC, server load 25 to 76 on 8 cores.

## Verdict: FAIL (0 blocking, 2 major, 1 minor, 3 nit)

- Rule, as in the earlier reviews: any major makes the verdict FAIL; PASS WITH NITS allows only minors and nits.
- Fixed and proven: R-1 (the R2-m1 test now fails with the MutationObserver off), R-4 (the three-rect case pins
  `rects.length - 1`), R-3 (light and dark), R-2/R-5/R-6 (note), F2 (exact `Dec 1` row header) and F3 (mouse and
  touch select without scrolling on both engines; Tab still reveals). F1 works for every normal-height card on both
  engines, and the new `[B16-F1]` and `[B16-F3]` tests fail on `6f81fae` and pass on the tip.
- Two majors. RR-1: the new reveal skips a card taller than the space above the tab bar, so at 320x568 with 200% text
  the focused "Static" card is left almost entirely under the tab bar (8 px visible), worse than `6f81fae`.
  RR-2: the new F4 unit test is flaky (2 failures in 5 runs) because the reveal's rAF re-check can call
  `scrollIntoView` a second time. Both fixes are small.

## Findings

### RR-1 (major): a focused card taller than the free space is left under the tab bar (regression from `6f81fae`)

- Where: `apps/web/src/ui/RadioGroup.tsx:93`,
  `if (!clipped || rect.height + ringPx > bottomLimit) return;`. Before (`6f81fae` `:86-87`) the limit was
  `window.innerHeight`, so a 498 px card still got `scrollIntoView({ block: 'nearest' })`; now the limit is the tab
  bar top (488 at 320x568), so the same card gets no reveal at all.
- Evidence (probe: Tab through every radio group on `/targets`, ArrowDown through each card, measure the focused
  label after two frames; same numbers on desktop-chromium and iphone-webkit):

  | Build | Focused card at 320x568 @ 200% | Card top..bottom | Tab bar top | What the user sees |
  | --- | --- | --- | --- | --- |
  | `6f81fae` | Target mode "Static" (h 498) | 70..568 | 488 | radio, title and 8 lines of text; bottom under bar |
  | `73c5d45` | Target mode "Static" (h 498) | 480..978 | 488 | an 8 px strip of the card's top border |

- Screenshots (local, not committed): `.shots/B16-UIKIT-recheck/desktop-chromium-static-320-{tip,base}.png`. On the
  tip the screen shows the previous card ("Adaptive") and the focus ring's top edge just above the tab bar.
- WCAG 2.2 2.4.11 Focus Not Obscured (Minimum) is only just met (8 px of the card is visible), and the selected radio,
  its name and the ring are hidden. This is the case F1 set out to improve, and the tip makes it worse. It is the only
  card on `/targets` taller than 488 px at that size (the probe counted 1 "tall" card of 12 per engine). Every other
  card at 320x568 @ 200% and 390x844 @ 100% ends with the ring 4 to 5 px above the tab bar.
- The `[B16-F1]` test (`e2e/targets-editor.spec.ts:650`) only walks the Activity level group (`:706`, 5 steps), so it
  cannot see this.
- Suggested fix: when the card does not fit, show its top instead of returning. For example, after `:92`:
  `if (rect.height + ringPx > bottomLimit) { if (rect.top < ringPx || rect.top + 48 > bottomLimit) window.scrollBy(0,
  rect.top - ringPx - 4); return; }` (or `scrollIntoView({ block: 'start' })` with a temporary
  `scrollMarginTop` of `ringPx + 4`, plus the sticky summary bar's height where it is sticky). Extend `[B16-F1]` to
  the Target mode group at 320x568 @ 200% and assert that the focused card's ring top is at least 0 and its control
  (`[data-ui="control"]`) is above the tab bar.

### RR-2 (major): the F4 unit test is flaky, about 2 runs in 5

- Where: `apps/web/src/ui/components.test.tsx:945-1003`, assertion `:1000`
  `expect(scrollSpy).toHaveBeenCalledTimes(1)`. Cause: `RadioFocusReveal` (`RadioGroup.tsx:101-120`) calls
  `revealRadioCard` once and again in a `requestAnimationFrame` (`:111-114`). The test's mocked label rect never
  moves, so the card is still "clipped" when the frame runs and `scrollIntoView` is called again. Whether that frame
  lands before `:1000` depends on timing inside `await user.tab()`.
- Evidence: `vitest run --maxWorkers=2 src/ui/components.test.tsx` five times on the tip, unchanged:
  passed (load 62.95), **failed** (28.57), **failed** (25.97,
  `AssertionError: expected "vi.fn()" to be called 1 times, but got 2 times` at `:1000`), passed (25.25), passed
  (25.07). It fails more often when the server is quiet, so it will also break `npm run ci` at the merge gate.
- Suggested fix: stub `requestAnimationFrame` with a manual queue in this test (as the R2-m1 test now does), assert one
  call after the Tab, then flush the queue and assert the re-check behaviour explicitly. Or make the mocked
  `scrollIntoView` move the rect clear of the bar so the re-check finds nothing to do. Re-run the file 5 times.

### RR-3 (minor): F5 rewrap of `B15B-FIX.md` changes words, not only wrapping

- Where: `docs/notes/B15B-FIX.md` checks table (about `:105-135`); claim at `docs/notes/B16-UIKIT.md` F5 bullet
  ("Rewrapped all lines to `<= 120` characters with no content changes").
- Evidence: `git diff --word-diff 6f81fae HEAD -- docs/notes/B15B-FIX.md` shows changed words in about 15 table rows,
  for example `Load average` → `Load`, `(expected FAIL:` → `(FAIL:`, `e2e/targets-editor.spec.ts:453`
  (`desktop-chromium`) → `targets-editor:453` (`Cr`), `headroom` → `left`, and `nice -n 10` dropped from two
  command cells. The meaning mostly survives, but the record of how the runs were made (`nice -n 10`, full spec
  paths, "expected") is lost, and the coordinator asked for wrapping only.
- Suggested fix: restore the original cell text and keep table rows long (prettier does not wrap tables), or move
  the long cells into a bullet list under the table; then correct the F5 claim.

### Nits

- n1: on iphone-webkit at 1440x900 (no tab bar) five of twelve cards end up to 13 px lower than on `6f81fae` (for
  example bottom 892 against 879; ring 896 ≤ 900, still fully visible), because the tip's reveal adds an 8 px
  margin where WebKit's own focus scroll used to stop. Desktop Chromium is identical to base for all twelve cards.
  The note's "0 inset when hidden/absent on desktop" is right; "nothing changed" holds for Chromium only.
- n2: the note's geometry table (`B16-UIKIT.md`, "Measured before / after") gives "before" clearance from the card
  bottom (−80, −57) and "after" from the ring bottom (+5, +4). By the ring, before is −84 and −61.
- n3: `progress-overview.spec.ts:365` no longer starts a test (the `[Q3-3-r3]` edit moved lines), so the known
  flaky keyboard test needs `-g` to run alone; the full spec passed 14/14, so no rerun was needed.

## Items

- R-1: OK. `RadioGroup.tsx:356-359` (the `mutationObserver?.observe(...)` call) commented out:
  `components.test.tsx -t R2-m1` fails at `:1125` ("Expected the element to have attribute"); restored with
  `git checkout HEAD --`, `git diff` empty, passes.
- R-4: OK. `RadioGroup.tsx:237` `(rects.length - 1)` replaced by `1`: `-t R2-n1` fails at `:1201` (the three-rect
  `stack` assertion); restored, passes.
- R-3: OK. `[Q3-3-r3]` (`progress-overview.spec.ts:401-425`) loops light and dark with `emulateMedia` and
  `documentElement.dataset.theme`, which is how the app applies the theme (`apps/web/src/lib/theme.ts:55`).
- R-2, R-5, R-6: the note text is corrected as described.
- F1: OK for every card that fits, both engines. On the tip, 11 of 12 cards at 320x568 @ 200% and 12 of 12 at
  390x844 @ 100% end with the ring at 483 (tab bar 488) or 783 (787). At 390x844 every card's top is also below the
  sticky "Proposed targets" bar (bar bottom 62 to 138). Base `6f81fae` had 11 and 10 bad cards at 320 (Chromium,
  WebKit) and 5 at 390. The exception is RR-1.
- F3: OK. At 320x568 @ 200% with the Active card 70 px above the tab bar, a mouse click and a touch tap
  (`page.touchscreen.tap`, `hasTouch`) select it with `scrollY` unchanged on both engines (Chromium 7075 → 7075,
  WebKit 7117 → 7117); base scrolled (+96 Chromium, +138 WebKit). Shift+Tab then Tab still reveals the card (ring
  bottom 483 under a 488 tab bar). The label carries no `data-focus-visible` after a pointer press.
- F2: OK. `journeys/training-session.spec.ts:314-325` matches the row with
  `getByRole('rowheader', { name: 'Dec 1', exact: true })` and drops the dead year branch. `movedDay` is
  `shiftDay(today, -5)` with the clock pinned to 2026-12-06 (`:28`, `:298`), so `Dec 1` is fixed, and `exact` rules out
  `Dec 10` to `Dec 19`.
- F4: the class-string checks are replaced by behaviour (pointer click does not scroll; Tab scrolls with an 88 px
  margin and restores it), but the test is flaky (RR-2).
- F5: see RR-3.
- Scope: `git diff --stat 6f81fae HEAD` lists exactly the 7 expected files (+541/−148): `RadioGroup.tsx`, its blocks in
  `components.test.tsx`, `targets-editor.spec.ts` (TG-1 guard at `:549-596`, `[B16-F1]` `:650`, `[B16-F3]` `:754`),
  `journeys/training-session.spec.ts` (`:313-325`), `progress-overview.spec.ts` (`[Q3-3-r3]` only), `B15B-FIX.md` and
  `B16-UIKIT.md`. The lockfile is the same as `ded7073`.
- Pictures: `k37-sw-offline/.shots/B16-UIKIT-fix/index.html`, 4 before/after pairs (320 @ 200% and 390 @ 100%, light
  and dark). They match the note's numbers: before, the Active card runs under the tab bar; after, the whole card and
  ring sit above it. They do not show the tall-card case (RR-1).

## Fail-before (tip tests against `6f81fae`'s `RadioGroup.tsx`, rebuilt; then restored and rebuilt)

| Check | Project | Load | `6f81fae` | Tip |
| --- | --- | ---: | --- | --- |
| `targets-editor -g B16-F1` | desktop-chromium | 73.87 | failed, Lightly active ring 545 > 488 | passed (54.60) |
| `targets-editor -g B16-F3` | desktop-chromium | 71.62 | failed, scrollY 7075 → 7171 | passed (full run) |
| `targets-editor -g B16-F1` | iphone-webkit | 72.38 | failed, ring 572 > 488 | passed (full run) |
| `targets-editor -g B16-F3` | iphone-webkit | 71.22 | failed, scrollY 7117 → 7255 | passed (full run) |
| probe walk + F3, both projects | both | 70.41 / 67.75 | 5 passed; 11/10 bad cards at 320 | 5 passed; 0 bad |

## Commands (1-minute load from `/proc/loadavg`)

- Playwright: `nice -n 10 npx playwright test <spec> --project=<p> --workers=1 --retries=0 --trace=off`, one spec file
  per run, production build, `E2E_PORT=4969`. Vitest: `nice -n 10 npx vitest run --maxWorkers=2` in `apps/web`.

| Command | Load | Result |
| --- | ---: | --- |
| `df -h /` | — | 16 GB free |
| `npm run build` (tip) | 61.42 | exit 0 |
| vitest `components.test.tsx` (tip, run 1) | 62.95 | 27/27 passed |
| R-1 break / restore (`-t R2-m1`) | 61.23 / 61.05 | 1 failed at `:1125` / 2 passed |
| R-4 break / restore (`-t R2-n1`) | 59.84 / 60.42 | 1 failed at `:1201` / 2 passed |
| probe spec (tip), desktop-chromium / iphone-webkit | 63.29 / 63.39 | 5 passed / 5 passed (numbers above) |
| `npm run build` (`6f81fae` RadioGroup) | 75.60 | exit 0 |
| fail-before runs and base probe | 67.75 to 73.87 | see table above |
| `npm run build` (tip, restored, `git diff` empty) | 56.57 | exit 0 |
| `targets-editor -g B16-F1`, desktop-chromium | 54.60 | 1 passed |
| `e2e/targets-editor.spec.ts`, desktop-chromium | 51.74 | 16 passed |
| `e2e/targets-editor.spec.ts`, iphone-webkit | 39.62 | 15 passed, 1 skipped (existing Chromium-only test) |
| `e2e/journeys/training-session.spec.ts`, desktop-chromium | 34.34 | 2 passed |
| `e2e/progress-overview.spec.ts`, desktop-chromium | 26.91 | 14 passed (`:365` keyboard test included) |
| `progress-overview.spec.ts:365` alone | 29.49 | "No tests found" (line moved, n3); not needed |
| vitest `components.test.tsx` runs 2 to 5 | 28.57, 25.97, 25.25, 25.07 | failed, failed, passed, passed (RR-2) |
| `LINT_BASE=8a02a8b npm run lint:changed` | 27.64 | exit 0 (8 files) |
| `npm run typecheck` | 28.13 | exit 0 |
| `npm run check:bundle` | 27.94 | PASS, 12.24 KB headroom |

- The probe spec `e2e/zz-b16r.spec.ts` was deleted before lint and typecheck; `test-results/`, `playwright-report/`
  and scratch scripts were deleted. Every break was reverted (`git diff` empty before this note).
