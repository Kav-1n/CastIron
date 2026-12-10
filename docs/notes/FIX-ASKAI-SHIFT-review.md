# FIX-ASKAI-SHIFT review

**Verdict: PASS WITH NITS** (blocking 0, major 0, minor 2, nit 3)

- Reviewed: `origin/Kav1n/fix-askai-shift` at `803d3e99`, based on `587fd104` (`refs/coord/batch18`).
  - The fix: `4111f20b`.
  - The tests: `2fab9547`.
  - The note: `803d3e99`.
  - The triage note: `bc964cd2`.
- Worktree: `ch1-review`, `E2E_PORT=4945`.
- Reviewer: claude-opus, 2026-12-10, 08:45–09:35 UTC. The batch 18 gate paused the work from 08:47 to 09:07.
- Load at start: 10.78 at 08:45:54. Batch 18 CI and the other project kept the host at load 13 to 44 after the
  pause, so every browser run from 09:08 on is report only. The results were the same on every engine and in every
  repeat, so the load did not change any verdict here.

## Summary

The fix works, and it touches only what it should.

- **WebKit:** the shift is gone on iphone-webkit and desktop-webkit. Per-frame samples show no painted frame with
  shifted content. Ask AI ends at 260 instead of -64, and the 390 list row ends at 294 instead of 233.
- **Chromium:** ScrollAnchor makes no scroll call at all in the 3 spec scenarios. It makes none in 4 more
  scenarios either (unclamped, banner partly above the top, banner on screen, embedded aside).
- **Scrolls the app or the user starts:** focus return, Back to Search, the tab switch, typing and the serving picker
  behave exactly as on `587fd104`.
- **Clamp explanation:** it matches. On the base, WebKit anchors natively when nothing is clamped and shifts only
  when the clamp applies.
- **Tests:** mutations (a) and (c) fail the e2e spec on WebKit, and (b) and (c) fail Vitest.
  Mutation (b), the Chromium double-scroll guard, is caught only by Vitest (M2).
- **Cost:** about 11 to 12 `getComputedStyle` calls per keystroke and no added layout. The time is within noise
  (M1).
- **Static checks, build, bundle and merge fit:** all clean.

## Findings

### M1 (minor): ScrollAnchor measures on every AddFoodPage render, banner or not

- [ScrollAnchor.tsx:76-83](../../apps/web/src/features/nutrition/add/ScrollAnchor.tsx):
  `getSnapshotBeforeUpdate` runs on every ScrollAnchor update. Because `children` is a new element on each render,
  that means every AddFoodPage render: each keystroke, each catalog status change and each tab change.
- It calls `findScrollContainer` before it checks `scrollTop <= 0`, so it walks the ancestors with
  `getComputedStyle` even at the top of the page and long after the banner has gone.
- **Measured** on desktop-chromium with 4x CPU throttle: typing " oat bar 0" (10 characters, 80 ms apart) with the
  search row scrolled to 8 px from the scroller top; 40 foods; 4 timed runs per build plus 1 counted run.

| Width (scroller) | Build    | Script ms | Recalc style ms | Layout ms | Layouts | Style recalcs | `getComputedStyle` | `getBoundingClientRect` |
| ---------------- | -------- | --------: | --------------: | --------: | ------: | ------------: | -----------------: | ----------------------: |
| 1440 (aside)     | 587fd104 |      1536 |              71 |        95 |    20.2 |          44.5 |                  0 |                       0 |
| 1440 (aside)     | 803d3e99 |      1372 |              68 |        77 |    20.0 |          48.8 |                114 |                       8 |
| 390 (window)     | 587fd104 |      1312 |              53 |        81 |    20.0 |          40.5 |                  0 |                       0 |
| 390 (window)     | 803d3e99 |      1496 |              85 |        94 |    20.0 |          48.0 |                120 |                       4 |

The table gives means per 10-character burst.

- **Reading the numbers:**
  - The layout count does not change, so the post-commit `getBoundingClientRect` moves the frame's layout earlier
    but does not add one.
  - Style recalcs rise by about 0.4 to 0.75 per keystroke.
  - The time differences go both ways (1440 faster, 390 slower) and are inside the run-to-run spread, roughly ±15 %
    at load 30 to 40.
  - The search itself costs about 130 ms of script per keystroke at 4x. Even the worst reading (+3 ms of style
    recalc per keystroke at 4x, under 1 ms unthrottled) is small next to that.
  - **The cost does not matter today.**
- **Cheaper trigger (report only):**
  - `getSnapshotBeforeUpdate(prevProps)` already receives the previous props. Return `null` unless
    `prevProps.children != null && this.props.children == null`, or pass a boolean `active` prop and measure only
    when it turns false.
  - Also read `window.scrollY` before the ancestor walk.
  - Either change removes all reads except the one render where the banner unmounts. The doc comment says
    "unmounts or shrinks"; the only caller only unmounts.

### M2 (minor): the Chromium "never double-scrolls" claim has no e2e guard

- Mutation (b) removes the `viewportShift` guard
  ([ScrollAnchor.tsx:69](../../apps/web/src/features/nutrition/add/ScrollAnchor.tsx)). With it removed, all 3 e2e
  tests pass on iphone-webkit and desktop-chromium. Chromium has already anchored to 288, so a second
  `scrollTo(288)` is a silent no-op that no position check can see.
- Only Vitest catches it
  ([ScrollAnchor.test.tsx:66-70](../../apps/web/src/features/nutrition/add/ScrollAnchor.test.tsx) and `:181-211`).
- That is acceptable coverage. A cheap e2e guard, which my probe used, would close the gap:
  - an init script wraps `window.scrollTo` and counts calls whose options include `behavior: 'instant'`;
  - [askai-shift.spec.ts](../../e2e/askai-shift.spec.ts) then expects 0 calls on Chromium and 1 on WebKit.

### N1 (nit): the spec header says WebKit lacks scroll anchoring

- [askai-shift.spec.ts:10](../../e2e/askai-shift.spec.ts) says "WebKit (which lacks CSS Scroll Anchoring)".
- The author's note (lines 28-38) and the ScrollAnchor doc comment say the opposite, and they are right. My
  `frames unclamped` probe on the 587fd104 build shows it:
  - setup: scrollY 240, max 3569, banner just above the top;
  - iphone-webkit and desktop-webkit anchor natively (scrollY 240 → 156, row top 772 in all 60 frames);
  - Chromium does the same.
- Suggested wording: "WebKit drops scroll anchoring when the unmount clamps scrollY".
- Whether shipped Safari supports scroll anchoring is unverified here. A web search says Safari 27; I did not check
  a primary source. The guard handles both cases.

### N2 (nit): fractional targets land 1 px off on WebKit

- ScrollAnchor asks for `top: 287.875` (Ask AI) and `634.8125` (390 list), measured in the probe calls.
- WebKit lands on 287 and 634, so the anchor ends at 260 instead of 259 and at 294 instead of 293. That is +1 px,
  inside the spec's 2 px tolerance and the same "delta 1 px" the sheet shows.
- `Math.round` in `computeAnchoredScrollTop`
  ([ScrollAnchor.tsx:72](../../apps/web/src/features/nutrition/add/ScrollAnchor.tsx)) would land on 288 and 635,
  the values Chromium reaches natively.

### N3 (nit): the sheet's two "pre-unmount" images are the same file, and "after" has no SHA

- The image pairs are byte-identical:
  - `img/s1-320-before-pre.png` and `img/s1-320-after-pre.png` (md5 `06435bf8…`);
  - `img/s2-390-before-pre.png` and `img/s2-390-after-pre.png` (md5 `0fcbb8f1…`).
- They were written 9 minutes apart (08:26 and 08:35).
- Deterministic WebKit rendering of an identical state explains it. ScrollAnchor adds no DOM, and my probes measure
  the same pre-unmount state on both builds: 259 / 699 and 293 / 719.
- So the images are probably honest. Still, the header names the after build only as "Kav1n/fix-askai-shift"; it
  should name `4111f20b`.
- All 8 captions match my numbers: before 259 → -64 (scrollY 699 → 611) and 293 → 233 (719 → 695); after 259 → 260
  (→ 287) and 293 → 294 (→ 634).

### Not counted

- **Embedded aside path:** the container branch
  ([ScrollAnchor.tsx:97-98](../../apps/web/src/features/nutrition/add/ScrollAnchor.tsx)) never fires in a real
  browser for the one embedded caller, `DiaryPage.tsx:685`, which renders only on desktop (`:672`).
  - With the aside scrolled to its bottom, the clamp lands exactly where anchoring would: scrollTop 3422 → 3338, row
    top -181 before and after, on both engines and both builds.
  - The aside has no minimum height, unlike the window page. With the aside not at its bottom, native anchoring
    applies.
  - So only the Vitest container test covers that branch. At 390 the embedded page is not rendered.
- **Unit test quality:** the 5 tests exercise real logic through mocked `scrollY` and `getBoundingClientRect`.
  Mutation (c) is caught only by the window test (`:133-179`). The container test (`:213-253`) cannot see it,
  because its mocked container never clamps.
- **Typing while scrolled jumps to the top, on the base too:** typing in the search field while scrolled sets
  scrollY to 0 on `587fd104` and on `803d3e99` alike.
  - The cost probe shows scrollY 152 → 0 at 390 and aside scrollTop 160 → 0 at 1440.
  - The `intent typing` probe shows scrollY 240 → 0 in all 3 projects.
  - This change neither causes nor alters it. See follow-ups.

## Triage check (item 2)

- **Build A** (`587fd104` app code: AddFoodPage.tsx checked out at the base, ScrollAnchor unused) reproduces the bug
  in every run.
- **Spec:** `askai-shift.spec.ts` fails 3 of 3 on iphone-webkit and desktop-webkit (-64, -64, 293 → 233) and passes
  3 of 3 on desktop-chromium.
- **Probe:** holding the catalog until "Not now" has returned, then releasing it:
  - iphone-webkit samples go 259 / 699 → -64 / 611 on the first frame after the unmount, and 49 of 60 frames show
    the shift;
  - desktop-chromium stays at 259, scrollY 699 → 288, with 0 shifted frames.
- **Clamp explanation:** it matches. WebKit shifts only when the unmount clamps scrollY:
  - 699 → 611 at 320 / 200 %;
  - 719 → 695 at 390.
    It anchors natively when nothing is clamped (N1). With the banner fully on screen (scrollY 30, banner at 130-202),
    both engines move the content up by the banner's 84 px, which is correct because the banner leaves the screen.

## Logic and probes (item 3)

Each guard of `computeAnchoredScrollTop` and the class, with the probe that exercised it on the 803d3e99 build.

| Guard                                                         | Probe                                                                                   | iphone-webkit                               | desktop-webkit                 | desktop-chromium     |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------ | -------------------- |
| `before.scrollTop <= 0` (and the snapshot's `scrollTop <= 0`) | cost probe after the first keystroke (scrollY 0)                                        | n/a                                         | n/a                            | 0 calls              |
| `viewportShift <= 0.5` (native anchoring ran)                 | `frames notnow`, `frames back`, `frames scroll390`, `frames unclamped`, `guard partial` | unclamped and partial: 0 calls              | unclamped and partial: 0 calls | **0 calls in all 5** |
| `docDelta <= 0.5` (no shrink above)                           | typing and tab while the banner is gone                                                 | 0 calls                                     | 0 calls                        | 0 calls              |
| `after.docTop >= before.scrollTop` (banner on screen)         | `guard on screen`: scrollY 30, banner at 130-202                                        | 0 calls, natural 84 px shift (same as base) | same                           | same                 |
| compensation path                                             | `frames notnow`, `frames back`, `frames scroll390`                                      | 1 call each, 0 shifted frames               | 1 call each, 0 shifted frames  | not reached          |
| container path                                                | `embedded 1440` (aside)                                                                 | n/a                                         | 0 calls (clamp = anchor)       | 0 calls              |

- **Per-frame samples** cover 60 frames from the release, sampling scrollY and the anchor top. They show no painted
  frame with the content shifted after the unmount on WebKit:
  - Ask AI stays at 259 to 260 in every frame;
  - the 390 row stays at 293 to 294.
  - On the base, every frame after the unmount is shifted (44 to 49 of 60).
- **Chromium counter:** an init script counted `scrollTo`, `scroll`, `scrollBy`, the `scrollTop` setter and
  `scrollIntoView` calls. No call carried ScrollAnchor's `behavior: 'instant'` signature in any Chromium scenario,
  the 3 spec scenarios included.
- **Banner partly above the top** (scrollY 196, banner at 160-232): Chromium and WebKit both pick an anchor outside
  the banner and keep the row at 816 (scrollY → 112) with no ScrollAnchor call. My worry that Chromium would anchor
  inside the banner and need compensation did not occur.

**Scrolls the app or the user starts in the same moment.** On every engine they behave exactly as on 587fd104 and
make no ScrollAnchor call unless the clamp applies.

| Scenario                                                         | 587fd104 WebKit                     | 803d3e99 WebKit                                                         | Chromium (both builds) |
| ---------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------- | ---------------------- |
| Release, then click "Not now" at once (`intent notnow-now`)      | Ask AI focused, top -64             | focused, top 260 (1 compensating call after the app's `scrollIntoView`) | focused, 259           |
| Release, then click Back to Search at once (`intent back-now`)   | focused, -64                        | focused, 260                                                            | focused, 259           |
| Click the Recent tab while scrolled, banner held (`intent tab`)  | Recent selected, scrollY 240 → 0    | same, 0 ScrollAnchor calls                                              | same                   |
| Type " oa", release, type "t bar" (`intent typing`)              | value kept, focus kept, scrollY → 0 | identical trace, 0 calls                                                | identical              |
| Click "Zorblat oat bar 006" during the release (`intent picker`) | serving form shown, scrollY 719 → 0 | same, 0 calls                                                           | same                   |

## Mutations (item 5)

Each mutation was scratch only: the build, then `askai-shift.spec.ts` on iphone-webkit and desktop-chromium, then
`ScrollAnchor.test.tsx`. App code was restored with `git checkout HEAD -- apps/web/src` after each one.

| Mutation                                                                              | iphone-webkit e2e                              | desktop-chromium e2e | Vitest (5 tests)                                                                              |
| ------------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| (a) remove the `<ScrollAnchor>` wrapper                                               | **3 failed** (-64, -64, 293 → 233)             | 3 passed             | 5 passed (not wired)                                                                          |
| (b) drop `if (viewportShift <= 0.5) return null;`                                     | 3 passed                                       | 3 passed             | **2 failed**: helper `:66-70` (288, not null) and "never double-scrolls" `:207` (called once) |
| (c) target from the clamped scrollTop after the update (`after.scrollTop - docDelta`) | **3 failed** (259 → 348, 259 → 348, 293 → 318) | 3 passed             | **1 failed**: window clamp test `:172` (wants 288)                                            |

## Fail before, pass after (item 6)

| Spec                                         | Project          | 587fd104 app code     | 803d3e99                                  |
| -------------------------------------------- | ---------------- | --------------------- | ----------------------------------------- |
| `e2e/askai-shift.spec.ts`                    | iphone-webkit    | 3 failed (load 10.26) | 3 passed, 13.1 s (load 26.98)             |
| `e2e/askai-shift.spec.ts`                    | desktop-webkit   | 3 failed (load 16.37) | 3 passed, 16.3 s (load 28.72)             |
| `e2e/askai-shift.spec.ts`                    | desktop-chromium | 3 passed (load 16.98) | 3 passed, 12.2 s (load 29.46)             |
| `e2e/nutrition-layout.spec.ts` (with `:822`) | iphone-webkit    | not run               | 9 passed, 6 skipped, 40.7 s (load 33.69)  |
| `e2e/nutrition-layout.spec.ts` (with `:822`) | desktop-webkit   | not run               | 11 passed, 4 skipped, 56.0 s (load 35.54) |
| `e2e/nutrition-layout.spec.ts` (with `:822`) | desktop-chromium | not run               | 15 passed, 43.7 s (load 39.36)            |

## Other routes where the clamp could shift content (item 7, follow-ups only)

Status lines or reserved space that collapse above content. Each needs the same check: hold the load, scroll near the
bottom on WebKit, release.

1. [ExercisesPage.tsx:102-104](../../apps/web/src/features/training/exercises/ExercisesPage.tsx): the training
   catalog banner, directly above "Search exercises". It is the closest copy of this bug: window scroll, and the
   list below can be short when filtered.
2. [AddExerciseSheet.tsx:144-146](../../apps/web/src/features/training/logger/AddExerciseSheet.tsx): the same
   banner inside the Add exercise sheet, a scroll container, above the suggested list and the results.
3. [TodayPage.tsx:60-100](../../apps/web/src/features/today/TodayPage.tsx): `NoticeSlot` releases a reserved notice
   height, at once or by the 6 s safety timer (`:73-78`), above the Today cards. The user can scroll within 6 s on a
   short Today page.
4. [Shell.tsx:683-690](../../apps/web/src/app/Shell.tsx): `[data-shell-banners]` above `<main>`. No contribution
   registers `area: 'banner'` today (`contributions.ts:68` is the type only), so this is latent. Any future shell
   banner that unmounts while the user is scrolled near the bottom would shift every page.
5. [NutritionDetail.tsx:179](../../apps/web/src/features/progress/nutrition/NutritionDetail.tsx): the numbers-light
   banner. It changes only through settings, so the risk is low.

Separate, from the base: typing in Add Food search while scrolled resets scrollY to 0 (see "Not counted"). Worth a
triage task. It may be the result list collapsing for a moment, then the clamp.

## Visual sheet and Kavin's UI rule (item 8)

- The sheet is at `p2b-polish/.shots/ASKAI-sheet/` (read only).
- Its 8 images match their builds and all captions match my measurements (N3).
- Apart from the shift, nothing users see changes:
  - ScrollAnchor renders only its children, so it adds no DOM;
  - the banner copy (`AddFoodPage.tsx:76`), its variant and its place are unchanged;
  - the search row gains only a `ref`.
- **UI rule:** no copy, step order or tap count change. Back to Search and "Not now" still return focus to Ask AI.
  The key action, Ask AI, now stays where the user is looking instead of leaving the screen. The response to taps
  is unchanged.

## Merge fit (item 10)

`git merge-tree --write-tree 803d3e99 <ref>`; all rc 0 with no conflicts.

| Ref                                  | SHA                          | Tree              |
| ------------------------------------ | ---------------------------- | ----------------- |
| `origin/Kav1n/segctrl-ro`            | `d6af4722`                   | `7d124fae`, clean |
| `origin/Kav1n/fix-onboarding-footer` | `9fad3199` (base `ffac5161`) | `93f22fc8`, clean |
| `origin/Kav1n/test-as177`            | `cd1d2ba1`                   | `1e78679e`, clean |
| `origin/Kav1n/sync-import-fail`      | `496eec7e`                   | `ed0064d3`, clean |

segctrl-ro changes AddFoodPage.tsx only in `MineTab`, where it wraps `SegmentedControl` in a `div` (`:510-526`). In
the merged file the ScrollAnchor import is at `:70`, `searchRowRef` at `:636`, the wrapper at `:953-957` and the
`ref` at `:958`. Both changes are intact and do not overlap.

## Commands

`nice -n 10 timeout 1200 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1 --reporter=line`.
Every browser run started above load 12 is report only.

| Command                                                                |         Load at start | Result                                          |
| ---------------------------------------------------------------------- | --------------------: | ----------------------------------------------- |
| `npm run build` (build A, 587fd104 AddFoodPage.tsx)                    |                 10.78 | ok                                              |
| `askai-shift.spec.ts` × 3 projects on build A                          | 10.26 / 16.37 / 16.98 | WebKit 3 failed ×2, Chromium 3 passed           |
| probe spec on build A: iphone-webkit, desktop-chromium, desktop-webkit |  7.56 / 13.97 / 19.99 | 10+2 skipped / 12 / 11+1 skipped passed         |
| probe spec `-g "cost typing"` on build A, desktop-chromium             |                 32.84 | 2 passed                                        |
| `npm run build` (build B, 803d3e99)                                    |                 29.00 | ok                                              |
| `askai-shift.spec.ts` × 3 projects on build B                          | 26.98 / 28.72 / 29.46 | 3 passed ×3                                     |
| probe spec × 3 projects on build B                                     | 30.07 / 37.09 / 32.09 | 11+3 skipped / 12+2 skipped / 14 passed         |
| `nutrition-layout.spec.ts` × 3 projects on build B                     | 33.69 / 35.54 / 39.36 | 9+6 / 11+4 / 15 passed                          |
| mutations (a), (b), (c): build, e2e ×2, Vitest                         |         36.31 – 43.79 | see the mutation table                          |
| `npm run typecheck`                                                    |                 28.52 | rc 0                                            |
| `LINT_BASE=587fd104 npm run lint:changed`                              |                 36.47 | rc 0 (4 files)                                  |
| `npx prettier --check` (4 changed code files)                          |                 43.12 | rc 0                                            |
| `npx vitest run apps/web/src/features/nutrition --maxWorkers=2`        |                 43.12 | 63 files, 724 tests passed                      |
| `npm run build` (final, HEAD)                                          |                 40.67 | ok                                              |
| `npm run check:bundle`                                                 |                 41.25 | PASS, initial 184.22 KB gzip, 15.78 KB headroom |
| `git merge-tree --write-tree` × 4                                      |                   n/a | all clean                                       |

- **Bundle:** ScrollAnchor ships in the lazy `AddFoodPage-*.js` chunk, not in the initial route. The initial total
  of 184.22 KB gzip matches the author's figure.
- **Scratch files:** the probe spec (scratch, not committed) and its JSON output are in
  `.shots/askai-shift-review/{before,after}/`, uncommitted.

## Recommended follow-ups

1. M1: gate the snapshot on the banner unmounting, and read scrollY before the ancestor walk.
2. M2: add a scroll-call counter assertion to `askai-shift.spec.ts` (Chromium 0, WebKit 1).
3. N1 and N2: fix the spec comment; round the target in `computeAnchoredScrollTop`.
4. Run the WebKit clamp check on the 5 places listed under item 7.
5. Triage the scroll-to-top when typing in Add Food search while scrolled. It is present on the base.
