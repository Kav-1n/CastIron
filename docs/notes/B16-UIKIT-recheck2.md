# B16-UIKIT re-check, round 2 (Kav1n/b16-uikit @ 5c0d1ea)

- Task: task_ed5c3e03a565 (dispatch ctx_f679dc4bc5e8), reviewer Claude Opus, 2026-12-09 10:56 to 11:35 UTC.
- Reviewed: gemini-4-neon's fix round 2 on `Kav1n/b16-uikit` at 5c0d1ea (835f344 fix, cd8cecb tests, 5c0d1ea note)
  on 368fa01, which answers the round-1 re-check `docs/notes/B16-UIKIT-recheck.md` (FAIL 0/2/1/3 of 73c5d45).
- Scope: RR-1, RR-2, RR-3 and nits n1 to n3 only, and the "Fix round 2" section of `docs/notes/B16-UIKIT.md`.
  Short re-check, not a full review.
- Review branch: `Kav1n/b16-uikit-recheck2`, created from 5c0d1ea; this note is its only change.

## Verdict: PASS WITH NITS (0 blocking, 0 major, 0 minor, 2 nits)

- RR-1 fixed: the 498 px "Static" card now lands at top 8 (ring top 4, control bottom 45, tab bar top 488) on
  desktop-chromium and iphone-webkit, and the extended `[B16-F1]` test fails on 368fa01's `RadioGroup.tsx` and passes
  on the tip. Every normal card still ends with its ring above the tab bar: 108 focused cards measured in down and
  up walks on both engines, 0 under the tab bar; 1 ring 4 px above the viewport top on WebKit (n-1, pre-existing).
- RR-2 fixed: the F4 test drives a manual rAF queue; 5 of 5 runs of `components.test.tsx` passed through the queue.
- RR-3 fixed: `git diff --word-diff 6f81fae HEAD -- docs/notes/B15B-FIX.md` shows 0 changed words; n1 to n3 are in
  the note.
- Both nits are small; the first is pre-existing (identical numbers on 368fa01) and outside the RR-1 brief.

## Findings

### Nits

- **n-1: a normal card revealed upward with no sticky bar can stop with its focus ring 4 px above the viewport.**
  - Where: `apps/web/src/ui/RadioGroup.tsx:133-135`. The clipped check at `:128` now counts the ring
    (`rect.top - ringPx < topLimit`), but `scrollMarginTop` is set only `if (topLimit > 0)`. With no sticky bar,
    `scrollIntoView({ block: 'nearest' })` aligns the card top to 0, so the ring top stays at -4 and the re-check
    frame repeats the same no-op. The tall path at `:122` already sets `topLimit + ringPx + 4` even when topLimit is 0.
  - Evidence: probe on iphone-webkit at 320x568 with 200% text, Target mode, focus on "Off" with its bottom 12 px
    above the tab bar, then ArrowUp to "Manual": card top 0, ring top -4, control 17..37, scrollY 1346. Same numbers
    on 368fa01's `RadioGroup.tsx`, so it is not a regression. Desktop-chromium lands the same card at top 191. The
    card, radio and name are fully visible; only the top 4 px of the ring are cut by the viewport edge.
  - Suggested fix: set `label.style.scrollMarginTop` to `topLimit + ringPx + 4` px in the normal path as well (drop
    the `topLimit > 0` guard), and add an upward step to `[B16-F1]` that asserts `ringTop >= stickyBottom`.
- **n-2: the RR-2 test comment promises a check the test does not make.**
  - Where: `apps/web/src/ui/components.test.tsx:1058-1060`: "Re-check runs while still unmoved ..., then stops when
    clear", but the test ends after asserting the third call.
  - Suggested fix: after `:1060`, move `labelRect` to `{ top: 8, bottom: 506, height: 498 }` and `ctrlBottom` to 45,
    flush again and assert `toHaveBeenCalledTimes(3)`; or shorten the comment.

### Seen, not counted

- Desktop-chromium only: ArrowUp onto a card half hidden under the sticky "Proposed targets" bar at 390x844 and
  320x568 (100% text) lands it mid-screen (top 426 at 390, 279 at 320; gap 346 and 217 px below the bar) instead of
  just below the bar. iphone-webkit lands it 21 px below the bar. The numbers are identical on 368fa01, so this is
  Chromium's own focus scroll, not the fix round. The card is fully visible and the ring is clear.
- `getStickyTopBottom` (`RadioGroup.tsx:82-99`) finds sticky bars by the `.sticky` class. Every Radio page that has a
  sticky header uses that class today (the only other form, `lg:sticky` on the sidebar at `Shell.tsx:327`, sits
  beside the content and is excluded by the horizontal-overlap check anyway), so this is fine now but would miss a
  bar made sticky by other CSS.

## Step 1: setup

- The worktree was clean on `Kav1n/b16-food-recheck` with nothing of mine running; `df -h /`: 16 GB free.
- `git fetch origin; git switch -c Kav1n/b16-uikit-recheck2 origin/Kav1n/b16-uikit` (5c0d1ea). The lockfile equals
  `Kav1n/b16-food-recheck`'s, so no `npm ci`.
- `npm run build`: rc 0 (load 11.56).

## Step 2: scope

- `git diff --stat 368fa01 HEAD`: exactly the 5 expected files, +309/-43: `apps/web/src/ui/RadioGroup.tsx` (45),
  `apps/web/src/ui/components.test.tsx` (83), `e2e/targets-editor.spec.ts` (+83), `docs/notes/B15B-FIX.md` (40),
  `docs/notes/B16-UIKIT.md` (101). Nothing else.

## Step 3: RR-1 (tall card) with F1 and F3

- Code: `RadioGroup.tsx:82-99` adds `getStickyTopBottom` (the lowest bottom of a `position: sticky` element that
  overlaps the card horizontally, sits at the top, and is under 40% of the viewport). `:114-125`: when the card plus
  ring is taller than the band between that bar and the tab bar, reveal only if its top ring is above the bar or its
  control is under the tab bar, then `scrollIntoView({ block: 'start' })` with a temporary
  `scrollMarginTop = topLimit + 8`. `:128-139`: the normal path also counts the sticky bar.
- Probe (throwaway spec, deleted), both projects: Tab from the page top through every radio group and ArrowDown
  through each card; then for each group ArrowUp from the last card placed just above the tab bar; measured after
  two frames.
  - "Static" by Tab and ArrowDown at 320x568 @ 200%: card 8..506 (h 498), ring top 4, control 25..45, name "Static"
    26..64, tab bar top 488, no sticky bar (dropped at 200%), `data-focus-visible` set. Identical on desktop-chromium
    and iphone-webkit. Screenshot (WebKit, local only): radio, name, ring and 9 lines of text visible above the bar.
  - Down walks: 12 cards at 320x568 @ 200% and 12 at 390x844 @ 100% per engine; 0 bad. Every normal card ends with
    its ring at 483 (tab bar 488) or 783 (787), or higher.
  - Up walks: 15 cards per size per engine; 0 under the tab bar. "Static" reached upward stays at top 246 (Chromium)
    or 12 (WebKit) with the control above the bar. One WebKit card stops with its ring at -4 (n-1).
  - Sticky bar (390x844 and 320x568 at 100%, bar bottom 80 and 62): ArrowUp onto a card half under the bar ends with
    ring top 97 and 79 on WebKit and 422 and 275 on Chromium; never under the bar.
  - F3 at 320x568 @ 200%, card top 70 px above the tab bar: mouse click (Chromium) and `touchscreen.tap` (WebKit)
    select "Active" and "Very active" with `scrollY` unchanged (7075 and 7333; 7117 and 7417) and no
    `data-focus-visible`.
- Break and revert: `git show 368fa01:apps/web/src/ui/RadioGroup.tsx > apps/web/src/ui/RadioGroup.tsx`, build rc 0:
  - `targets-editor -g B16-F1` desktop-chromium: failed, "Target mode Static control under tab bar at 320x568 @ 200%",
    top 480, controlBottom 517 > 488 (load 12.82);
  - the same on iphone-webkit: failed with the same numbers (load 12.28);
  - `components.test.tsx -t "reveals a Radio card"`: failed, "expected vi.fn() to be called 2 times, but got 1 times"
    (load 12.82);
  - the probe on base: the n-1 case and the Chromium sticky-bar positions are identical to the tip.
  - `git checkout HEAD -- apps/web/src/ui/RadioGroup.tsx`, `git diff` empty, build rc 0; `-g B16-F1`
    desktop-chromium: 1 passed (load 19.45). Both projects pass in the full runs below.

## Step 4: RR-2 (F4 unit test)

- `components.test.tsx:945-1067` stubs `requestAnimationFrame` and `cancelAnimationFrame` with a manual queue:
  pointer click gives 0 calls and an empty queue; Tab gives 1 call with bottom margin 88px and 1 queued frame;
  flushing after the card moved clear adds no call; the 498 px card gets `block: 'start'` with top margin 8px, and
  flushing while it is unmoved adds the third call.
- `heavy.sh bash -c 'for i in 1 2 3 4 5; do npx vitest run --maxWorkers=2 apps/web/src/ui/components.test.tsx ...'`
  (queue ticket 34, slot 2): run 1 27/27 passed (load 8.95), run 2 27/27 (9.91), run 3 27/27 (10.56), run 4 27/27
  (11.48), run 5 27/27 (12.80). Note: the round-1 failures came at loads of 25 to 29; these runs were quieter, and
  the manual queue removes the timing dependence either way.

## Step 5: RR-3 and nits n1 to n3

- `git diff --word-diff 6f81fae HEAD -- docs/notes/B15B-FIX.md`: 0 changed words; the file differs from 6f81fae
  only in whitespace (checked with `tr -s` on both). The 11 remaining lines over 120 characters are all table rows.
- The F5 bullet (`B16-UIKIT.md:170-171`) now says prose and bullets were rewrapped with table rows intact and zero
  word changes, which is correct.
- n1: `B16-UIKIT.md:153-155` now says 1440x900 is unchanged on Chromium and WebKit lands 5 of 12 cards up to 13 px
  lower. n2: the geometry table (`:180-183`) gives -84 and -61 px from the ring bottom. n3: `:209` gives the new line
  359, which matches `e2e/progress-overview.spec.ts:359`. All handled.

## Step 6: runs

- Playwright, each `nice -n 10 timeout 1200 npx playwright test <spec> --workers=1 --retries=0 --trace=off`, one spec
  per run on one production build, E2E_PORT 4956:
  - `e2e/targets-editor.spec.ts` desktop-chromium: 16 passed, rc 0, 30 s (load 16.03);
  - `e2e/targets-editor.spec.ts` iphone-webkit: 15 passed, 1 skipped (`:308`, the Chromium-only Q3-4-4 grid check),
    rc 0, 51 s (load 16.24);
  - `e2e/settings-general.spec.ts` iphone-webkit: 7 passed, rc 0, 32 s (load 17.19);
  - `e2e/nutrition-add.spec.ts` iphone-webkit: 6 passed, rc 0, 21 s (load 17.24).
  - The counts match the author's fix-round-2 table. No timeouts, so no reruns.
- `npm run typecheck`: rc 0 (load 19.05).
- `LINT_BASE=8a02a8b npm run lint:changed`: 8 files, rc 0 (load 18.06).
- `npm run check:bundle`: rc 0, TOTAL 187.75 KB gzip, PASS with 12.25 KB headroom (load 15.11).

## Step 7: pictures

- `k37-sw-offline/.shots/B16-UIKIT-fix2/index.html` shows 3 before/after pairs side by side (6 files): Static at
  320x568 @ 200% light and dark, Active at 390x844 @ 100% light. Before: the "Adaptive" card fills the screen and
  only the top edge of the focused Static ring shows above the tab bar. After: Static's ring, radio, name and text
  sit above the tab bar. The Active pair shows the card and ring above the tab bar under the sticky summary.
  This matches the note's geometry table.

## Errors during the check (mine, not the app's)

- The WebKit run of the probe's screenshot test failed on "CSP console errors: Refused to apply a stylesheet",
  caused by Playwright's screenshot style injection; the measurements were printed before it.
- Two probe attempts for the sticky-bar case failed on my own locators (a click under the sticky bar, then a nested
  `has:` locator); the third attempt worked. Wall time lost: about 13 minutes.

## What is left

- Author, optional: fix n-1 (drop the `topLimit > 0` guard at `RadioGroup.tsx:133`) and n-2 (one more flush and
  assert, or a shorter comment).
- Coordinator: the full `npm run ci` through the heavy queue at the pre-merge gate (not run here, by design).
