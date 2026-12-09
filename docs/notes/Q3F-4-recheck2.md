VERDICT: PASS WITH NITS (0 blocking, 0 major, 0 minor, 3 nits)

# Q3F-4 re-check 2: fix round 2 on `Kav1n/q3f-4-body` at `f31c330`

Reviewer: Orca worker `c9364a50` (task `task_aae2da8d5d25`, dispatch `ctx_6e280f5e3bb7`). This was a review only. No
app code was changed except for temporary break-and-revert edits, and each one was restored (`git diff` was empty
afterwards and `dist` was rebuilt at `f31c330`). This note is the only file committed, on `Kav1n/q3f-4-recheck2`
(branched from `f31c330521ac1c6aa4dccbeaf260d336a5d9dc49`).

## Summary

Fix round 2 fixes everything my first re-check (`docs/notes/Q3F-4-recheck.md` at `089a8bc`) asked for. That is
MAJOR-1, MINOR-1 and MINOR-2, plus nits 1, 3, 4, 5 and 6. Deferring nits 2 and 8 is fine.

- **MAJOR-1.** The sticky summary bar is now 80 px at 390×844 with 100 % text and 138 px with 200 % text (9.5 % and
  16.4 % of the screen). At 320×568 with 200 % text it is 138 px (24.3 %) and **static**, so it scrolls away. While
  sticky it is never more than 20 % of the screen. When I resized and rotated the page it switched cleanly, with no
  sticky/static loop at the threshold.
- **MINOR-1.** Going up with Shift+Tab, no focused field ends up under the bar at any size on either engine. This
  covers 18 steps per size, on 4 sizes and 2 engines.
- **MINOR-2.** "Review & save" focuses "Save targets" and puts it in the lower middle of the screen. The scroll is
  smooth, or instant when reduced motion is on.
- **Break-and-revert.** Every fix has a test that fails without it.
- **Throwaway batch-15 merge.** Merging with Q3F-1 (shell) and Q3F-1k (UI kit) gives two conflicts, both "both sides
  added tests at the end of the file". Keeping both sides resolves them, and `targets-editor` passes on iphone-webkit
  after the merge.

The three nits are below, and none of them needs another fix round:

- the new E2E's coverage of the 320×568 static case;
- where focus goes when Save is disabled;
- one onboarding E2E that failed once under load and passed when run alone.

## Findings

### Nit 1: `[TG-1]` does not check that the bar is static at 320×568 with 200 % text

- **Where:** `e2e/targets-editor.spec.ts:453` (the test) and `:512-513` (the height check).
- **What:** for a sticky bar, the test only checks `height ≤ ceil(25 % of viewport) + 1`. At 320×568 with 200 % text
  the bar is 138 px, which is 24.3 %. So if the bar stayed sticky there (for example, if someone raised the 20 % cut-off
  in `TargetsEditor.tsx:230-232`), the test would still pass. Also, on `b6aecc4` the test stops at its first loop step
  (390×844 with 100 % text, Shift+Tab overlap; see break-and-revert). So the 200 % height check has never been seen to
  fail, even though the bar there was 538 px.
- **Why it matters:** the guard against the original MAJOR-1 symptom (a tall bar that stays stuck) is weaker than the
  note claims. It still passes today.
- **Fix:** at 320×568 with 200 % text, assert `data-sticky="false"` (or computed `position: static`). Optionally loop
  over the sizes without stopping early, so each size reports its own failure.

### Nit 2: with Save disabled, "Review & save" leaves focus on itself and says nothing

- **Where:** `apps/web/src/features/targets/TargetsEditor.tsx:288-296` (the `focusPreview` fallback).
- **What:** I tested Manual mode with 900 kcal, which is below the floor, so the `ackRequired` blocker applies and Save
  is disabled. Pressing "Review & save" scrolls the preview to the top (Save ends up at top 575 of 844). But the preview
  has no enabled button in Manual mode (no "Why these numbers?" disclosure, and the blocker banner has no action). So
  `querySelector('button:not([disabled]), …')` finds nothing and focus stays on "Review & save" in the sticky bar. The
  floor warning with the "I understand" checkbox is in the form, 1,465 px above the viewport. It sits in a
  `role="status"` region, but that region was announced when it appeared, not when the button was pressed. I measured
  the same on both engines.
- **Why it matters:** a sighted user sees the preview and its blocker text. A screen-reader or keyboard user hears
  nothing, and focus stays where it was, so the press seems to do nothing. Focus is still visible, so this is not a
  WCAG fail.
- **Fix:** when Save is disabled, focus the first blocker banner in the preview, or the preview card's heading (with
  `tabIndex={-1}` and `preventScroll`). Or, for the `ackRequired` case, focus the floor checkbox in the form.

### Nit 3: `[ON-2] (Q3-4-6 / M1)` failed once on iphone-webkit under load

- **Where:** `e2e/onboarding-flow.spec.ts:463` (from fix round 1; not changed in fix round 2).
- **What:** in the full-spec run at load 56, `Try again` was not visible within 20 s (`:508`). Run alone right
  afterwards (load 58.8) it passed in 14.8 s. The other 9 tests passed and 3 were skipped.
- **Why it matters:** the batch-15 CI runs it on WebKit. If it flakes there, the merge gate stops.
- **Fix:** nothing for now. If it fails again in CI, check whether the `ProfileFields` chunk comes from an earlier
  navigation's module cache before the route abort, and wait for the error card rather than the button.

### Pre-existing, not counted (follow-ups)

- **Forward Tab can leave a field under the fixed bottom tab bar.** Tabbing down from "Review & save" to "Save
  targets":
  - on iphone-webkit, 5, 6, 8 and 10 of 18 fields (390@100, 390@200, 320@100, 320@200) end partly under the bar, and a
    few are entirely below the viewport with no scroll;
  - on desktop-chromium it is 2, 4, 1 and 7, each covered by at most 25 px, except the tall radio cards.

  `b6aecc4` shows the same thing on WebKit (4, 17, 4 and 18). The bottom nav covers the field, not the summary bar, and
  WebKit's keyboard scrolling does not honour the `scroll-margin-bottom: 88px` in `apps/web/src/app/styles.css:103` for the RAC radio
  cards (their input is visually hidden, but the label box is taller). This is outside MINOR-1. A cheap follow-up is to
  make `ensureFocusedVisible` (`TargetsEditor.tsx:252-272`) also scroll when `rect.bottom` is past the tab bar's top.
  A shell-wide fix would be better.
- **At 320 px with 200 % text the bottom tab bar labels overlap** ("Train", "Progress" and "More" run together in
  `.shots/Q3F-4-fix2/after/targets__after-320-text200-dark__year.png`). That is the shell, not Q3F-4.
- **`focusDetails` (`TargetsEditor.tsx:204-220`, older code) calls `target.focus()` without `preventScroll` straight
  after a smooth `scrollIntoView`.** Now that `ensureFocusedVisible` can also `scrollBy` on that focus, the smooth
  scroll may be cut short. The end position is still clear of the bar by construction. I read this in the code and did
  not measure it.

### Deferred nits 2 and 8

Accepted. Fix round 2 adds three lines over 120 characters, and they belong to nit 8:

- `TargetsEditor.tsx:748` (the bar's className template);
- `e2e/targets-editor.spec.ts:453` (the test title);
- `e2e/targets-editor.spec.ts:512` (a message template).

Prettier passes on all three.

## Answers to 2a-2f

### 2a: MAJOR-1, the bar (iphone-webkit, `getBoundingClientRect`, light and dark identical)

| Size, text | Bar height | Share of viewport | Position | `scroll-padding-top` (inline) | Author's table |
| --- | --- | --- | --- | --- | --- |
| 390×844, 100 % | 80 px | 9.5 % | sticky | `96px` | 80 px, 9.5 %, sticky, 96px: matches |
| 390×844, 200 % | 138 px | 16.4 % | sticky | `154px` | 138 px, 16.4 %, sticky, 154px: matches |
| 320×568, 100 % | 62 px | 10.9 % | sticky | `78px` | not in the table |
| 320×568, 200 % | 138 px | 24.3 % | **static** | restored (`''`, computed `auto`) | 138 px, 24.3 %, static: matches |

desktop-chromium measures the same heights and states. Before the fix (`b6aecc4`, same probe) the bar was 84, 538, 102
and 538 px (10.0, 63.7, 18.0 and 94.7 %), sticky every time.

At 200 % the bar shows only the energy ("1,854 kcal") and the button. The "Proposed targets" eyebrow and the macro line
are hidden below the `@[18rem]` container width. That is fine: they are in the preview.

**Resize and rotate without a reload** (`MutationObserver` on `data-sticky` and on the root `style`):

- 390×844 → 844×390 at 100 %: 80 px is 20.5 % of 390, so the bar turns static. Back to 390×844, it turns sticky again.
  Each switch made exactly one `data-sticky` mutation and one `scroll-padding-top` mutation.
- At 200 % in landscape: 158 px, 40.5 %, static.
- Changing the text size from 200 % to 100 % and back made two or three intermediate `scroll-padding-top` values while
  the layout settled (for example 96 → 78 → 154 px), then it was stable. That is harmless.

**Threshold sweep at 200 %** (bar 138 px, cut-off `floor(innerHeight × 0.2)`):

- heights 684 and 689 are static; 690, 691 and 695 are sticky;
- held at 690 for 2 s there were **0 mutations**, so there is no `ResizeObserver` feedback loop. The bar does not
  change height when it switches, so the observer cannot loop.

**It is never sticky above 20 %** (the largest share while sticky was 16.4 % at the test sizes, and 20.0 % at the
threshold).

### 2b: MINOR-1, `scrollPaddingTop` and `ensureFocusedVisible`

**Restore** (`TargetsEditor.tsx:222-250`, effect with `[]` dependencies; cleanup disconnects and restores):

- On /today it was inline `''` (computed `auto`). On /targets it was `96px`.
- Navigating in the app to /today while scrolled and sticky restored `''`/`auto`, and tabbing on /today was normal
  (scrollY 0, focus order Sync status → Customize → Log food …).
- Back on /targets it was `96px`. Unsticking at 320×568 with 200 % gave `''`, re-sticking at 320×568 with 100 % gave
  `78px`, and at 1440 px (bar `lg:hidden`, height 0) it was `''`.

**Override:** the app sets no `scroll-padding` anywhere else (`grep` over `apps/web/src` finds only
`TargetsEditor.tsx`). The /targets `PageHeader` is not sticky (`TargetsPage.tsx:61`), and it is still not sticky after
the Q3F-1 shell merge. The effect saves and restores only the inline value, so it would also leave a stylesheet value
alone.

**Touch and screen-reader scrolling:** `ensureFocusedVisible` runs only on focus inside the form (`:513`), never on
scroll. Tapping a field that was fully visible did not scroll (scrollY 2229 before and after). By the code, a tap or a
VoiceOver focus on a field under the bar scrolls it clear. That is the intended behaviour, and it only happens when
the field is covered.

**Fighting `scrollIntoView`:** `focusPreview` focuses Save with `preventScroll`, and Save is outside the form wrapper,
so the two never fight. See "pre-existing" above for `focusDetails`.

**Shift+Tab up through every field** (18 steps from Save to the bar's button):

| Size | iphone-webkit fields not whole | desktop-chromium fields not whole | Covered by the summary bar |
| --- | --- | --- | --- |
| 390×844, 100 % | 0 | 0 | 0 |
| 390×844, 200 % | 0 | 2 | 0 |
| 320×568, 100 % | 0 | 0 | 0 |
| 320×568, 200 % | 2 | 4 | 0 (bar static) |

- Every field that is not whole is a radio card **taller than the space between the bar and the bottom tab bar**
  ("Adaptive", "Training-day shift" and "Lightly active", 318 to 522 px tall). Their bottoms are under the tab bar
  (`coverTopPx` 0 every time), so they cannot be whole.
- On `b6aecc4` the same run gave 6, 17, 6 and 17 fields not whole on WebKit, with `coverTopPx` up to 311 px.
- After pressing Shift+Tab from Height with Height in the middle of the screen, the Year field is at 309-353 (bar
  bottom 80) at 390 with 100 %, at 278-328 (bar bottom 138) at 390 with 200 %, and at 63-113 at 320 with 200 % (bar
  static). See the pictures.

### 2c: MINOR-2, Review & save

From scrollY 0, after 1.2 s:

| Size | Engine | Focused | Save box | Centre of Save |
| --- | --- | --- | --- | --- |
| 390×844, 100 % | both | Save targets | 575-625 | 71 % |
| 390×844, 200 % | webkit / chromium | Save targets | 474-524 / 508-558 | 59 / 63 % |
| 320×568, 100 % | both | Save targets | 298-348 | 57 % |
| 320×568, 200 % | webkit / chromium | Save targets | 235-333 / 302-400 | 50 / 62 % |

- `block: 'center'` cannot centre Save at 390×844 with 100 % because the page ends: the disclaimer is under it.
- **Smooth vs reduced motion:**
  - With `no-preference`, Chromium's per-frame scrollY rises gradually (0, 2, 9, 22, 162, 232, 326, 452 …).
  - With `reduce`, it is already at the end on the first sample (3029 ×8), on both engines.
  - WebKit's smooth scroll waits a few frames and then jumps, which is how WebKit does it.
- **Save disabled:** see nit 2. Focus stays on "Review & save" (top 9) and nothing is announced.

### 2d: Nits 1 and 3-6

- **Nit 1:** fixed. `GoalStep.tsx:199-201` has the text "Loading target estimate" inside the `sr-only`
  `role="status"` span.
- **Nit 3:** fixed. The bar's text column is `aria-hidden="true"` (`TargetsEditor.tsx:751`). The ARIA snapshot of the
  bar is only `button "Review & save"`. A screen-reader user still reaches every number in the preview: the snapshot
  shows region "Your targets", the paragraph "1,854 kcal a day", "Estimate (±80 kcal)", term/definition pairs for
  Protein 166 g, Carbs 158 g, Fat 62 g and Fiber 26 g, then "Why these numbers?" and "Save targets". This holds on both
  engines.
- **Nit 4:** fixed. `docs/notes/Q3F-4.md:281` says 33/33 files. My run has 33 files and 405 tests (fix round 2 added
  one test).
- **Nit 5:** fixed. `TargetsEditor.test.tsx:471` uses `/Formula estimate|Estimate \(±|kcal|kJ/` without `i`.
- **Nit 6:** fixed. `OnboardingPage.tsx:151-192` (`pendingRecovery`, plus `errorRef` on a `tabIndex={-1}` wrapper).
  A temporary unit probe (deleted) showed that after the 2nd and the 3rd failure (Try again by click and by Enter),
  focus is on the error wrapper that holds the title, there is one `role="alert"`, and the next Tab goes to "Try
  again".

### 2e: Bundle

`npm run check:bundle` gives 186.34 KB gzip (PASS, 13.66 KB headroom). I built base `c34b9f5` (185.63 KB), `b6aecc4`
(186.34 KB) and `f31c330` (186.34 KB) and compared every asset:

- **Initial route, base → `f31c330`:** only `assets/targets-*.js` grew, from 1.03 to 1.74 KB gzip (**+0.71 KB**).
  - That chunk holds `onboarding/steps.ts`, `targets/lazyParts.tsx`, `targets/index.ts` and the check-in commands,
    routes and lazy parts.
  - The growth is fix round 1's `WellbeingSectionBoundary` class, plus the `LoadingSkeleton`, `Button` and `log`
    imports in the eager `targets/lazyParts.tsx` (fix-round-1 nits 1 and 5).
- **Fix round 2 adds 0 to the initial route** (`b6aecc4` → `f31c330`). Only lazy chunks grew: `TargetsPage` by 549 B
  gzip (7,295 → 7,844) and `OnboardingPage` by 86 B.

### 2f: `[TG-1]` on `b6aecc4`

It fails on both engines, for the right reason (MINOR-1 overlap at the first size):

- **iphone-webkit:** `Focused "Lightly active5,000–7,500 step" overlapped sticky bar at 390x844 @ 100%` (top 5, bar
  bottom 84).
- **desktop-chromium:** `Focused "targets-birth-year" overlapped sticky bar at 390x844 @ 100%` (top 57, bar bottom 84).

The test loops over 390×844 @100, 390×844 @200 and 320×568 @200, so 320×568 with 200 % is in the loop. But it only
checks the height there, not that the bar is static, and on `b6aecc4` it never reaches the 200 % height check (nit 1).

## Break-and-revert

| Fix | Break | Test | Broken | Restored |
| --- | --- | --- | --- | --- |
| MAJOR-1 + MINOR-1 | `b6aecc4`'s `TargetsEditor.tsx`, rebuild | `[TG-1]` on iphone-webkit | **FAIL** (overlap, above) | **PASS** 1/1 (31.0 s) |
| MAJOR-1 + MINOR-1 | same | `[TG-1]` on desktop-chromium | **FAIL** (overlap, above) | not rerun (same build as the webkit pass) |
| MINOR-2 | removed `saveButton.focus({ preventScroll: true })` (`:282`) | `TargetsEditor.test.tsx -t "Q3-4-10"` | **FAIL** (`toHaveFocus`) | **PASS** 1/1 |
| Nit 6 | `b6aecc4`'s `OnboardingPage.tsx` | `StepChunkBoundary.test.tsx` | **FAIL** 1 of 3 (the nit-6 test) | **PASS** 3/3 |

Afterwards `git diff` was empty and `dist` was rebuilt at `f31c330`.

## Throwaway batch-15 merge

I ran `git switch -c tmp/q3f4-b15 f31c330`, then merged `origin/Kav1n/q3f-1-shell` (`3d17c4b`), which was clean, and
then `origin/Kav1n/q3f-1k-uikit` (`0ea7fa9`), which conflicted in two files.

- **`e2e/body-measure.spec.ts`:** ours adds the top-level test `[BD-2] (Q3-4-12) Measurements sparkline …`. Theirs
  adds `test.describe('Q3F-1k Card title wrapping (Q3-4-11, K56)')`. Both end at the same closing `});`.
  - **Resolution:** keep both. Put ours first and close it with its own `});`, then theirs' describe, then the shared
    closing line.
- **`e2e/onboarding-flow.spec.ts`:** ours adds `[ON-2] (Q3-4-2) birth Month, Year …` to the main describe, closes it,
  and adds `test.describe('onboarding lazy step chunk failure (Q3-4-6)')` with the M1 test. Theirs adds `[Q3-4-3]
  /onboarding/program SegmentedControl …` and `[Q3-4-17] /welcome buttons …` to the end of the main describe.
  - **Resolution:** keep everything. Put theirs' two tests inside the main describe right after ours' Q3-4-2 test and
    before its closing `});`, then ours' lazy-chunk describe unchanged.
  - Final order: Q3-4-2 (324), Q3-4-3 (409), Q3-4-17 (491), close main (529), lazy describe (531) with M1 (584).

Results on the merged tree:

- Prettier passes on both files, `tsc -p e2e/tsconfig.json` is clean, and `playwright test --list` finds 33 tests in
  the two files;
- `npm run build` exit 0;
- `e2e/targets-editor.spec.ts` on iphone-webkit: **13 passed, 1 skipped** (load 44.09).

The Q3F-1 shell adds a pinned `PageHeader` only on pages that ask for `sticky` (Today, Diary, Progress and others), not
on /targets, so nothing collides with the bar's `top-0`, and no `scroll-padding` is set anywhere else. I then switched
back, deleted the branch (never pushed) and rebuilt.

## Pictures

**The author's shots** (`.shots/Q3F-4-fix2/`, 37 files: before/after × top/year/review × 390@100, 390@200, 320@200 ×
light/dark, plus one after shot at 1440):

- `before/…390-text200-light__top.png` shows the 538 px bar with the macros one word per line.
- `after/…390-text200-light__top.png` shows a short bar ("1,862 kcal" with the button under it) and the form starting
  right below.
- `after/…320-text200-dark__year.png` shows the Year field focused at the top with no bar (static).

They match my measurements.

**My shots** (`.shots/Q3F-4-recheck2/`, iphone-webkit, seeded, Q3-0 harness `startSession`/`setTextScale`/`settle`):

- `iphone-webkit__targets__top-{light,dark}__{390-100,390-200,320-200}.png`: the top of /targets.
- `iphone-webkit__targets__year-{light,dark}__{390-100,390-200,320-200}.png`: Shift+Tab from Height to Year.
  - Year is whole and below the bar at 390 (top 309 with bar bottom 80 at 100 %; top 278 with bar bottom 138 at 200 %).
  - At 320 with 200 % Year is at the top with the bar scrolled away (static).

## Commands

All runs used `nice -n 10 --workers=1 --retries=0 --trace=off --reporter=list`, one spec file per run.

| Command | Result | Load (1 m) |
| --- | --- | --- |
| `git switch -c Kav1n/q3f-4-recheck2 f31c330`; `git diff --stat b6aecc4 f31c330` | 7 files, +439/−48, all in scope | n/a |
| `npm run build` (f31c330) | exit 0 | 15.69 |
| `npm run check:bundle` (f31c330) | PASS, 186.34 KB, 13.66 KB headroom | 13.07 |
| detached builds of c34b9f5 and b6aecc4, plus `check:bundle` | 185.63 KB / 186.34 KB | about 10 |
| `vitest TargetsEditor.test.tsx -t "Q3-4-10"`, Save focus removed / restored | FAIL / PASS | 22.30 / 21.68 |
| `vitest StepChunkBoundary.test.tsx`, b6aecc4 file / restored | FAIL 1 of 3 / PASS 3/3 | 20.13 / 20.13 |
| temporary nit-6 unit probe (deleted) | focus on the error wrapper after the 2nd and 3rd failure | 18.60 |
| temporary probe `zz-q3r2.visual.ts` on iphone-webkit (deleted) | 11/11 passed (measurements above) | 24.48 |
| same probe on desktop-chromium | 10 passed, 1 skipped (touch) | 35.21 |
| b6aecc4 `TargetsEditor.tsx`: build, `[TG-1]` iphone-webkit | build 0; **FAIL** as expected | 39.31 |
| same, `[TG-1]` desktop-chromium | **FAIL** as expected | 40.27 |
| same, probe `bars light` and `shift-tab all` on iphone-webkit | 538 px bars; 6/17/6/17 fields not whole | 41.45 |
| restored, build, `[TG-1]` iphone-webkit | **PASS** 1/1 | 40.84 |
| `npx prettier --check` (6 changed code and test files) | pass | n/a |
| added lines over 120 characters (code and tests) | 3 (nit 8) | n/a |
| `npm run typecheck` | exit 0 | 49.62 |
| `LINT_BASE=b6aecc45463d063cfa6e338a0a811dc7aa6b570c npm run lint:changed` | exit 0 (6 files) | 49.62 |
| `vitest run --maxWorkers=2 src/features/onboarding src/features/targets src/features/body` | 33 files, 405/405 | 49.62 |
| `e2e/targets-editor.spec.ts` desktop-chromium | 14 passed | 66.87 |
| `e2e/targets-editor.spec.ts` iphone-webkit | 13 passed, 1 skipped | 72.38 |
| `e2e/onboarding-flow.spec.ts` desktop-chromium | 13 passed | 61.10 |
| `e2e/onboarding-flow.spec.ts` iphone-webkit | 9 passed, **1 failed** (M1, `:508` timeout), 3 skipped | 56.03 |
| rerun of that test alone (`-g "failing profile chunk, going Back"`) | **PASS** 1/1 (14.8 s) | 58.76 |
| `e2e/journeys/onboarding-targets.spec.ts` desktop-chromium | 1 passed | 56.59 |
| `e2e/checkin-flow.spec.ts` desktop-chromium | 12 passed | 60.02 |
| `e2e/body-measure.spec.ts` desktop-chromium | 17 passed | 62.68 |
| throwaway merge: build, `e2e/targets-editor.spec.ts` iphone-webkit | 13 passed, 1 skipped | 44.09 |
| switch back, `git branch -D tmp/q3f4-b15`, `npm run build` | exit 0 | 44.78 |
| temporary year-shot spec on iphone-webkit (deleted) | 6/6 passed, shots above | 44.78 |

Visual runs rewrite the `.shots/Q3` manifests. I backed them up before my runs and restored them afterwards. I made no
copies under `/tmp`.
