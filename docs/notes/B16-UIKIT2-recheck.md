# B16-UIKIT2 fix-round re-check (Kav1n/b16-uikit2 @ 40bdf27)

- Reviewer: Claude (Orca worker fb871fcb), other model family from the author.
- Branch: `Kav1n/b16-uikit2`, tip `40bdf27` (`da0320f`, `d464698`, `40bdf27`) on `ded7073`, the tip of my FAIL
  review. Scope: the "Fix round" section of `docs/notes/B16-UIKIT2.md` (R-1, R-2, n2, n4). Short re-check, not a
  full review.
- Date: 2026-12-09, 10:42 to 11:00 UTC, server load 15 to 40 on 8 cores.

## Verdict: PASS WITH NITS (0 blocking, 0 major, 1 minor, 1 nit)

- Rule, as in the earlier reviews: any major makes the verdict FAIL; PASS WITH NITS allows only minors and nits.
- Fixed and proven: R-1 (DOM, Tab and accessibility-tree order are now title, body, action, Dismiss notice at
  390x844, 1440x900 and 320x568 @ 200% on both engines; boxes at 390x844 match `8a02a8b` exactly; a banner without
  `onDismiss` is pixel-for-pixel unchanged), R-2 (a swiped tab list stays put on resize, font change, mutation and
  focusin; a new selection by click, ArrowRight or End is revealed), n2 (the narrow landscape side checks fail with
  `8a02a8b`'s `Dialog.tsx`) and n4 (all five banner pairs are clear of the tab bar).
- One minor: RR-1, the new Tabs latch also takes a browser scroll clamp for a user swipe, so after a text-size change
  the selected tab can stay hidden (worse than `ded7073`). One nit: below 360 px the X is no longer centred on the
  icon. Both fixes are small; neither blocks the merge.

## Findings

### RR-1 (minor): a browser scroll clamp latches the manual-scroll flag, so text-size changes stop revealing the tab

- Where: `apps/web/src/ui/Tabs.tsx:134-139` (`onScroll`): any scroll more than 1 px from `lastProgrammaticScroll`
  outside the 2-frame settle sets `userScrolled = true`. When the content shrinks (root font-size drops), the browser
  clamps `scrollLeft` to the new maximum and fires `scroll` before the `ResizeObserver` callback runs, so no user input
  is needed to set the latch. Only a new selection clears it.
- Evidence (probe on `/food/<today>/add`, 390x844, root font changed in place with no reflow trick, two frames after
  each step; same numbers within 2 px on desktop-chromium and iphone-webkit):

  | Step | `ded7073` scrollLeft / selected tab visible | `40bdf27` scrollLeft / selected tab visible |
  | --- | --- | --- |
  | 200%, select "Quick" (last) | 374 / yes | 374 / yes |
  | font 130% (max 105, clamped) | 105 / yes | 105 / yes (latch now set) |
  | font back to 200% | 374 / yes | 105 / **no**, "Quick" 269 px past the right edge |
  | width 600 and back to 390 | 374 / yes | 105 / **no** |
  | 200%, select "Frequent", 130%, 200% | 198 / yes | 104 / **no**, 26 px past the right edge |

- Not affected: rotation (844x390 or 600x390 and back reveals "Quick" on both engines), because the window `resize`
  handler re-syncs before the clamp's `scroll` event. iOS text-size changes do not fire `resize`, so the font case
  is the real-device path (Settings, Text Size, back to the app with the Add food tabs open).
- Fix (a few lines): ignore a scroll that a clamp explains, for example at the top of `onScroll`
  `const max = list.scrollWidth - list.clientWidth;` and
  `if (lastProgrammaticScroll > max + 1 && list.scrollLeft >= max - 1)`
  `{ lastProgrammaticScroll = list.scrollLeft; return; }`, or set the latch only after `pointerdown`/`touchstart`/`wheel`/`keydown` on the list. Add a unit test: shrink the
  mocked `scrollWidth`, fire `scroll`, grow it back, fire `resize`, expect the selected tab revealed.

### RR-n1 (nit): below 360 px the X is 8 px higher and no longer centred on the icon

- Where: `apps/web/src/ui/Banner.tsx:52` (`items-start` for the whole grid) with `:85` (`-my-1` on the IconButton).
  `ded7073`'s top-row wrapper used `items-center`; the grid puts both at the top of row 1.
- Evidence: Today banner at 320x568 @ 200%, both engines: icon `67,896 40x40` (centre y 916), X `227,884 44x44`
  (centre y 906); on `ded7073` the X was `227,892` (centre 914). Visible in pair 3 of the author's `index.html`
  (the X sits above the icon's centre line); the note's box table records `892 -> 884` but calls the layout preserved.
- Fix: `max-[359px]:self-center` on the dismiss IconButton (and on the icon, dropping its `mt-0.5` there), or
  `max-[359px]:items-center` on the dismissible grid. At 360 px and up nothing changes.

## Items

- **R-1 (fixed).** `Banner.tsx` now renders icon, body, dismiss in DOM order and places them with
  `grid-template-areas` (`'icon gap dismiss' 'body body body'` below 360 px, `'icon body dismiss'` from 360 px; the
  emitted CSS in `dist/assets/index-*.css` is valid: `"icon gap dismiss""body body body"`). Probe on both engines:
  - Order at 390x844, 1440x900 and 320x568 @ 200%: DOM `icon, title, Set up targets, Dismiss notice`; Tab from the
    action goes to Dismiss notice, then out of the banner; Shift+Tab reverses it. Accessibility tree: `status` >
    paragraph, text, button "Set up targets", button "Dismiss notice". On `ded7073` the DOM began with Dismiss
    notice and Tab from the action left the banner.
  - Boxes at 390x844 @ 100%: icon `35,316`, X `321,310`, title `67,314`, banner height 181 (chromium) and 204
    (webkit), identical to my `8a02a8b` numbers. 1440x900: icon `291,184`, title `323,182`, X `1007,178`.
  - 320x568 @ 200%: 0 words broken outside a space or visible hyphen in either banner; banner and document overflow 0.
  - No `onDismiss` (`/account/delete` danger banner, signed in): boxes identical to `ded7073` at all three sizes on
    both engines (320 @ 200%: banner `32,239 256x824`, icon `67,268`, title `67,324`); the author's before/after
    PNGs of it are byte-identical.
- **R-2 (fixed, with RR-1).** `Tabs.tsx` +41/-6 lines, past the ~30-line budget; the coordinator allowed a note
  correction instead, but the code fix is tested and contained, so I accept it. Probe at 390x844 @ 200% after
  swiping to the end (scrollLeft 376): height resize 376, width 400 and back 366 (clamp), font 190/200% 337,
  childList mutation 337, focusin 337 (both engines; `ded7073` snapped to 0 at each step). Click "Recent" reveals it
  (91 px left, 95 px right inside the list); after another swipe, ArrowRight reveals "Frequent" and End reveals
  "Quick". The R-m4 tests stay green (ui-kit 6/6 on both engines). Cleanup at `:187-196` removes the scroll, focusin
  and resize listeners, disconnects both observers and cancels both frames; `fonts.ready` (`:182`) checks `cancelled`.
  The note's earlier line-125 claim is superseded by the fix-round paragraph, which is now accurate apart from RR-1.
- **n2 (fixed).** With `8a02a8b`'s `Dialog.tsx` in place (rebuilt), a soft-assert copy of the Dialog test shows the
  new side checks fail on both engines: AlertDialog at 480x390 left 32 (< 46.5) and right 448 (> 433.5),
  ModalDialog at 540x390 left 16 and right 524 (> 493.5). In the real test an earlier assert stops first on that
  build, as expected.
- **n4 (fixed).** All five pairs in `ui-glyphs-review/.shots/B16-UIKIT2-fix/index.html` are clear of the tab bar.
  The tables match `before/` and `after/measurements.json` and my probe; the 390 light/dark and danger pairs are
  byte-identical before and after, as the note claims.
- Scope: `git diff --stat ded7073 40bdf27` lists only `Banner.tsx`, `Banner.test.tsx`, `Tabs.tsx`, `Tabs.test.tsx`,
  `e2e/ui-kit.spec.ts` and `docs/notes/B16-UIKIT2.md`.

## Fail-before (each break restored with `git checkout HEAD --`; `git diff` empty afterwards)

| Break | Test | Result on break | Load |
| --- | --- | --- | ---: |
| `ded7073` `Banner.tsx` | vitest `Banner.test.tsx` | 1 failed / 1 passed (`isBefore` false) | 20.24 |
| `ded7073` `Tabs.tsx` | vitest `Tabs.test.tsx` | 1 failed / 3 passed (R-2: 0, expected 220) | 22.70 |
| `ded7073` Banner + Tabs, rebuilt | ui-kit `-g "R-1\|R-2"` desktop-chromium | 2 failed (snap to 0; DOM order) | 38.71 |
| same | ui-kit `-g "R-1\|R-2"` iphone-webkit | 2 failed (same two) | 33.96 |
| `8a02a8b` `Dialog.tsx`, rebuilt | soft copy of the Dialog test, both engines | narrow side checks fail (above) | 31.36 |

## Commands (on `40bdf27`; Playwright `nice -n 10 --workers=1 --retries=0 --trace=off`, one spec per run)

| Command | Load | Result |
| --- | ---: | --- |
| `df -h /` | — | 16 GB free |
| `npm run build` (tip; again after each break) | 15.87 | PASS |
| probe spec (banner + tabs), desktop-chromium / iphone-webkit, tip and `ded7073` | 19-36 | data above |
| vitest `Banner.test.tsx Tabs.test.tsx --maxWorkers=2`, 3 runs | 18.6-19.2 | 6/6 each run |
| `e2e/ui-kit.spec.ts` desktop-chromium | 34.26 | 6 passed (23.4s) |
| `e2e/ui-kit.spec.ts` iphone-webkit | 35.21 | 6 passed (34.8s) |
| `e2e/nutrition-add.spec.ts` iphone-webkit | 33.16 | 6 passed (21.7s) |
| `e2e/ui-refresh-today.spec.ts` desktop-chromium | 31.78 | 10 passed (6.9m) |
| `LINT_BASE=8a02a8b npm run lint:changed` (probe deleted) | 34.26 | PASS, 11 files |
| `npm run typecheck` | 33.93 | PASS |
| `npm run check:bundle` | 33.22 | PASS, 12.25 KB headroom |

- Probe spec, soft-assert copy, `test-results/` and `/tmp/b16u2r` deleted; my screenshots are in
  `.shots/B16-UIKIT2-recheck/` (git-ignored, not committed). Worktree clean on `Kav1n/b16-uikit2-recheck`.
