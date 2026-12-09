# Q3F-1k re-check 2: fix round 2 (Kav1n/q3f-1k-uikit @ acb1a74)

Reviewer: Claude (Orca worker 5fa67f95), other model family from the author (Gemini, Neon).
Branch reviewed: `Kav1n/q3f-1k-uikit`, tip `acb1a74` (`ecd98ac` fix(ui), `48ca0eb` test(e2e), `acb1a74` docs(notes)
on top of `0ea7fa9`, which the first re-check reviewed). The branch has since moved to `0022d8b`, which only edits
`docs/notes/Q3F-1k.md` (it records the 3× R-M1 heavy.sh result); no code differs from `acb1a74`. Earlier re-check:
`docs/notes/Q3F-1k-recheck.md` on `origin/Kav1n/q3f-1k-recheck` (`e049cf6`). Author's claims: "Fix round 2" in
`docs/notes/Q3F-1k.md`. Re-check date: 2026-12-09, 05:36 to 06:10 UTC (server load 12 to 58 on 16 cores).

## Verdict: PASS WITH NITS (0 blocking, 0 major, 1 minor, 3 nit)

Rule used, as in the earlier reviews: any major finding makes the verdict FAIL; PASS WITH NITS allows only minor
findings and nits.

All nine findings that were the author's to fix (R-M1, R-M2, R-m1, R-m2, R-m3, R-n1 to R-n4) and the TR-3 / K81
Button regression are fixed, measured in both engines:

- **R-M1:** nine runtime toggles (100 → 200 → 100 … %) at 390 px on /settings/general (six controls) and on Quick add
  mode give the right layout at every step, read after two frames, after 300 ms and after 1 s, in WebKit and Chromium.
  There is no first-paint flip (0 `data-layout` mutations after load), no console error, and width sweeps change each
  control once each way with no flip-flop.
- **R-M2:** the Mine "Show" filter is a 2×2 grid (two rows, 102 px tall instead of 198 px) at 390 px and 1440 px with
  100% text, and a stack only where two columns do not fit (200% text). Every 2- and 3-option control has the same
  layout and size as at `0ea7fa9`.
- **R-m1:** list-row chevrons stay beside the text on /more and in the settings sub-nav at 200% text.
- **R-m2 / R-m3:** "Measurements" is on one line at 320 px with 200% text in both engines; `[Q3-4-11]` now catches the
  orphan break.
- **TR-3:** one-line sm and md buttons are the same height as at `c21c65c` (largest difference 0.4 px); TR-3 passes
  10/10 on WebKit.

Static checks are green and match the author's numbers. Every fix makes its test fail when reverted and pass when
restored, except R-M1: the `[R-M1]` test passes with the old `RadioGroup.tsx` too, because the old bug did not show up
in any run this time. That is the one minor finding: the fix looks right, but no test would catch the bug coming back.

Batch 15 fit: merged onto `sim/batch15-0533`, the branch builds and every requested test passes (TR-3 10/10,
`[R-M1]`, `[Q3-4-11]`, body-measure 18/18, onboarding-flow 15/15). There are four end-of-file test conflicts, not
two: `nutrition-add` and `nutrition-diary` conflict too. In all four, keeping both sides' appended tests is
correct.

## Answers to the brief's questions (2a to 2f)

**Scope.** `git diff --stat 0ea7fa9 acb1a74` changes 10 files: `Button.tsx`, `Card.tsx`, `RadioGroup.tsx`,
`components.test.tsx`, `docs/notes/Q3F-1k.md`, and the specs `body-measure`, `nutrition-add`, `onboarding-flow`,
`settings-general` and `shell`. The branch had already changed every one of these files since `c21c65c`, and each spec
hunk is inside the author's own Q3F-1k tests. Two items sit at the edge of the round's scope, and neither is counted
as a finding:

- `Button.tsx` is not one of the re-check's findings. It is the agreed TR-3 / K81 fix.
- `onboarding-flow.spec.ts:441-442` lowers the author's own `[Q3-4-17]` padding thresholds from 16 px to 8 px. This
  follows from the new fixed `py-[8px]` on lg buttons, so it is not a hidden weakening.

`package-lock.json` is unchanged.

**2a. R-M1 (runtime text-size changes).** Fixed in both engines. The test page sits at 390×844, toggles the root font
size nine times (100 → 200 → 100 → 200 → 100 → 200 → 100 → 200 → 100 %) and reads every SegmentedControl's
`data-layout` after two animation frames, after 300 ms and after 1 s. R means row and S means stack, one letter per
control:

| Page | Engine | After load | Every 200% step (frames / 300 ms / 1 s) | Every 100% step |
|---|---|---|---|---|
| /settings/general (6 controls) | iphone-webkit | `RRRRRR` | `SSSSSS/SSSSSS/SSSSSS` ×4 | `RRRRRR/RRRRRR/RRRRRR` ×4 |
| /settings/general (6 controls) | desktop-chromium | `RRRRRR` | `SSSSSS/SSSSSS/SSSSSS` ×4 | `RRRRRR/RRRRRR/RRRRRR` ×4 |
| Quick add mode | both | `R` | `S/S/S` ×4 | `R/R/R` ×4 |

Other checks:

- **First paint:** a MutationObserver installed before the app loads saw 0 `data-layout` changes after the first
  value on both pages and in both engines, so nothing flips in the first frames.
- **Console:** 0 console errors, so no ResizeObserver loop warning.
- **Flip-flop near the threshold:** width sweeps up and back down changed each control at most once each way, both
  engines:
  - /settings/general with 200% text, 300 to 760 px in 20 px steps: 2 changes per control;
  - with 100% text, 300 to 460 px in 10 px steps: 0 or 2 changes per control;
  - Mine with 100% text, 300 to 700 px: 2 changes (two-col to row at 500 px).
- **Keyboard and radio semantics:** checked in every layout in both engines: Appearance in a row (390 px, 100% text)
  and stacked (200% text); Mine "Show" in two columns (390 px, 100% text) and stacked (320 px, 200% text). ArrowDown,
  ArrowRight, ArrowUp, ArrowLeft, End and Home each moved focus and `aria-checked` to the expected radio (for example
  Show, two-col: ArrowDown → Custom foods, ArrowRight → Recipes, End → Saved meals, Home → All).
- **The `[R-M1]` test** (`e2e/settings-general.spec.ts`) uses `expect.poll` with a 5 s timeout at every step and no
  fixed waits. It passes on `acb1a74`.
- **Reproducing the bug on `0ea7fa9`:** I could not reproduce it. With `RadioGroup.tsx` reverted to `0ea7fa9`,
  `[R-M1]` passed on iphone-webkit and on desktop-chromium. My nine-toggle test was right at every step in two WebKit
  runs and one Chromium run. The author's note also reports `[R-M1]` 3/3 on `0ea7fa9`, and heavy.sh ticket 9 ran 3/3
  passes on the fix. The stuck layout of the first re-check showed up at load 33 to 48 on 8 cores and was timing
  dependent; at load 25 to 37 on 16 cores it did not appear. So the test would **not** reliably catch a return of the
  bug. That is finding R2-m1.

Code: `RadioGroup.tsx` keeps the current tier in `layoutRef` and builds `evaluateLayout` inside one `useLayoutEffect`
(lines 190-303) whose deps are `[options.length, optionsKey]`. The observers are no longer torn down when the layout
changes, and that tear-down was the likely cause in the first re-check. Measuring each label's unwrapped width with
`Range.getClientRects()` removes the cached thresholds. A rAF recheck follows every switch, and a MutationObserver on
`<html>` `style`/`class` catches root font-size changes that do not resize the parent.

**2b. R-M2 (Mine filter and the other controls).** Fixed. Measured `data-layout`, rows, button widths and group height:

| Control | 390 px 100% | 390 px 200% | 1440 px 100% | 1440 px 200% |
|---|---|---|---|---|
| Mine "Show" (4), `acb1a74` | two-col, 2 rows, 102 px | stack, 321 px | two-col, 2 rows, 102 px | stack, 321 px |
| Mine "Show" (4), `0ea7fa9` | stack, 4 rows, 198 px | stack, 321 px | stack, 4 rows, 198 px | stack, 321 px |
| Appearance (3) | row 105×3, 54 px | stack 243 px | row 207×3 | row 201×3, 88 px |
| Units ×4, Week start (2) | row 159×2 | stack 166 px | row 312×2 | row 306×2 |
| Onboarding Experience (3) / Days per week (3) | row / row | stack / row 97×3 | row / row | stack / row |
| Quick add mode (2) | row 87×2 | stack 166 px | row 87×2 | stack 166 px (panel) |
| Diary view (2) | — | — | row | row |

- Every row except Mine "Show" is identical, number for number, to a run with `RadioGroup.tsx` reverted to `0ea7fa9`
  (desktop-chromium), so the 2- and 3-option controls look as they did.
- Mine stacks at 200% text because two 172 px columns do not fit; in the 300 to 700 px sweep it never stacks at 100%
  text.
- Two columns are used only for an even count of 4 or more, so the 3-option controls cannot turn into a 2+1 grid.

**2c. R-m1 (chevrons).** Fixed.

- **What I measured:** at 390 px with 200% text, all 11 /more rows keep the chevron to the right of the text block in
  both engines; the chevron no longer wraps. The same holds for 8/8 settings sub-nav rows at 1440 px with 200% text and
  7/7 /settings rows at 390 px with 200% text.
- **Where the chevron sits:** it is centred on the row, as it was at `1dd26a9`, not aligned with the title's first
  line. On rows whose title or subtitle wraps (7 of 11 on /more, 7 of 8 in the sub-nav) it therefore sits beside the
  subtitle rather than beside the title. That matches the design the first re-check asked to restore, and is not a
  finding. The author's note says "inline on the title row"; "inline beside the text, centred" is the more exact
  wording.
- **Rows with trailing text** still wrap below 360 px as before; 0 trailing values wrapped on the measured pages.
- **Side effect:** keeping the chevron inline narrows the text column, so two titles wrap at 390 px with 200% text
  ("Targets & / Check-in", "About & / Licences"). They break between words and the page is shorter overall (the
  author's /more capture is 2094 px tall, down from 2204 px).

**2d. R-m2 / R-m3 ("Measurements" and card padding).**

- **"Measurements":** at 320 px with 200% text the heading is one line in both engines (235 px WebKit, 234 px
  Chromium, at 36 px font size), so there is no orphan.
- **`[Q3-4-11]`:** now counts characters per line and fails on a 1-2 letter fragment. It failed on the Card revert in
  the author's run (`lineCharCounts=[11,1]`).
- **Card padding at 320 px:** padding is 8 px below 360 px. An overflow scan of Today and /settings/general at 320 px
  with 100% and 200% text found 0 elements wider than their container in both engines. In the captures
  (`today-320-*`, `settings-general-320-*`, `body-320-200-*`), content stays inside the cards, with 8 px to the card
  edge.
- **Headroom:** "Measurements" fits the 238 px heading box with only 3 to 4 px to spare. A longer card title at 320 px
  with 200% text will wrap between words (as "Progress / photos" does), which is fine.

**2e. TR-3 Button.**

- **Button heights against `c21c65c`:** one-line buttons were compared with a clone styled as at `c21c65c` (no
  vertical padding, inherited line-height), on `/`, `/settings/general` and `/body` in both engines:
  - sm and md at 100% text: difference 0 px (`Log food` 44 vs 44, `Local only` 44 vs 44);
  - sm at 200% text: 0 px;
  - md at 200% text: +0.4 px (`+ Water` 50.4 vs 50).

  One-line buttons do not grow. Wrapped labels keep an inner margin of 4 px (sm), 5 px (md) or 8 px (lg); the
  finish-sheet "Share summary card" (three lines) keeps its margin. `[Q3-4-17]` passes, as part of onboarding-flow
  11/11.
- **Sticky logger header at 320×568 with 200% text:**

  | Engine | `acb1a74` | `Button.tsx` from `0ea7fa9` (py-2) |
  |---|---|---|
  | WebKit | 457.1 px | 489.1 px (+32 px) |
  | Chromium | 428.3 px | not run |

  The +32 px matches the author's 465 vs 497 px and K81's 434 vs 466 px. The absolute values differ by method: the
  header box measured after the seed workout loads.
- **Finish sheet at 320×700 with 200% text:** the footer fits. Done is at 625 to 675 px (50 px tall) inside the 700 px
  viewport, and the sheet body is the only scroller (167 px visible of 2786 px). "Save as new routine" is reached by
  scrolling the body. With the old Button.tsx, Done is 82 px and the visible body drops to 86 px, which is what TR-3
  failed on.

**2f. Nits and the new tests.**

- **R-n1:** fixed. Subtitles no longer carry `hyphens-auto`, and the unit test asserts its absence.
- **R-n2:** fixed. The EnergyRing test checks `h-full`/`w-full` again and adds a size rerender (`4rem`).
- **R-n3:** fixed. The SearchInput test checks `group` and `group-data-[empty]:hidden` again.
- **R-n4:** fixed. The Switch mid-word check now needs `hyphens: auto` and a narrow last rect (≤ 0.75 × font size) on
  line 1 instead of "two or more rects".
- **Are the new tests behavioural?**
  - The E2E tests are: `[R-M1]` polls `data-layout`; `[Q3-2-21]` counts rows and checks clipping at 1440 and 390 px;
    `[Q3-1-5]` compares chevron and text-block rects; `[Q3-4-11]` counts characters per line.
  - The new unit checks in `components.test.tsx` are mostly class-string checks (`p-[8px]`, `min-[360px]:flex-nowrap`,
    `py-[4px]`). That is acceptable next to the geometry E2E tests. The RadioGroup tier test is behavioural, driving
    row → two-col → stack → two-col → row with mocked widths.

## Findings

| ID | Severity | Where | Summary |
|---|---|---|---|
| R2-m1 | minor | `e2e/settings-general.spec.ts` `[R-M1]` (about lines 443-500) | The test passes with the `0ea7fa9` `RadioGroup.tsx`, so it does not guard the R-M1 fix |
| R2-n1 | nit | `apps/web/src/ui/RadioGroup.tsx:157-161` | When a label wraps, summing its line rects drops the collapsed space at each break, so the unwrapped width is a few px short |
| R2-n2 | nit | `e2e/body-measure.spec.ts:253-292` `[Q3-4-11]` | The hyphenation-dictionary probe (`engineHasHyphenDict`) is still computed and returned but no assertion uses it |
| R2-n3 | nit | `docs/notes/Q3F-1k.md` "Fix round 2", item 3 | Says chevrons stay "inline on the title row"; they are centred beside the whole text block, which is right but worded loosely |

### R2-m1 (minor): `[R-M1]` does not fail when the fix is reverted

- **Where:** `e2e/settings-general.spec.ts`, the `[R-M1]` test (100 → 200 → 100 → 200 → 100 % at 390 px, polling
  `data-layout`).
- **Measured:** with `apps/web/src/ui/RadioGroup.tsx` reverted to `0ea7fa9` and rebuilt, `[R-M1]` passed on
  iphone-webkit (15.0 s, load 32.66) and desktop-chromium (7.1 s, load 35.73). My stricter nine-toggle test, which
  reads after two frames, after 300 ms and after 1 s, was right at every step in two WebKit runs and one Chromium run.
  The author also reports 3/3 passes on `0ea7fa9`.
- **Why it matters:** the R-M1 bug was a timing race. The observer was swapped in a passive effect after a layout
  change, so a ResizeObserver callback in between ran a stale closure. It showed up only under heavy load. A test that
  passes both with and without the fix will not catch it coming back. For example, a later edit could put `layout`
  back into the effect's deps.
- **Suggested fix:** add a deterministic jsdom unit test in `components.test.tsx` alongside the tier test:
  1. Stub `ResizeObserver` to record its instances and `disconnect` calls.
  2. Drive the layout row → stack → row through mocked widths.
  3. Assert that one observer is created and never disconnected while the layout changes (`0ea7fa9` re-creates it on
     every change, so it would fail).
  4. Optionally, change only `document.documentElement.style.fontSize`, with no resize event, and assert that the
     layout updates through the MutationObserver path (`0ea7fa9` has no such path).

  The fix itself looks right: the code reading and every runtime measurement above agree.

### Nits

- **R2-n1** (`RadioGroup.tsx:157-161`, `measureUnwrappedLabelWidth`):
  - **Issue:** for a wrapped label (stack or two-col tier), the sum of `getClientRects()` widths leaves out the space
    that collapses at each line break, about 4 px at 100% text and 8 px at 200%. The control can then think a row fits
    when it is a few px short.
  - **Effect today:** none seen. The sweeps show one change each way and `[Q3-2-21]` finds no clipping, probably
    because the 2 px hysteresis and the rAF recheck absorb the error.
  - **Fix:** add one space width per extra rect, or measure a `white-space: nowrap` clone.
- **R2-n2** (`body-measure.spec.ts`, `[Q3-4-11]`): `engineHasHyphenDict` (line 275) is returned at line 292 and never
  asserted. Drop the probe, or use it in the failure message.
- **R2-n3** (author's note): change "inline on the title row" to "inline beside the text block, vertically centred" so
  the next reviewer does not measure against the title line, as my first pass did (7/11 "off the title line" on /more
  is by design).

### Observations (not counted)

- **WebKit screenshots trip the CSP guard:** `page.screenshot()` in WebKit makes `e2e/support/test.ts` record "Refused
  to apply a stylesheet … style-src" console errors. Every temp-spec test that took a screenshot failed only on that
  teardown check; the tests without screenshots passed. Playwright injects a style for screenshots; this is a harness
  effect, not an app error. A real-iPhone check is still the only proof for iOS.
- **K60:** `page-header.spec.ts` (K60 "Food diary (150%)") fails as it did on `0ea7fa9` and `1dd26a9`
  (pre-existing, known).
- **Chromium only, `R-m4` still open:** at 1440 px the add panel's tab row hides "Quick" behind the panel edge until
  it is scrolled (the author's `after-add-mine-1440-*` captures). This is the pre-existing `Tabs.tsx` item deferred
  to batch 16.
- **Finish sheet at 320×700 with 200% text:** the footer (Share in three lines, plus Done) takes about a third of the
  sheet, leaving 167 px for the scrolling summary. It works and TR-3 passes, but a one-line icon-only Share at that
  size would give the summary more room. That is feature work, not this diff.

## Break-and-revert (once each, sequential, tree back at `acb1a74` afterwards)

Each file was reverted with `git checkout 0ea7fa9 -- <file>`, the app rebuilt (`nice -n 10 npm run build`), and the
test run as one spec, then the file restored with `git checkout acb1a74 -- <file>`.

| File reverted to `0ea7fa9` | Test (engine) | Reverted (load 1m) | Restored, after rebuild (load 1m) |
|---|---|---|---|
| `RadioGroup.tsx` | nutrition-add `--grep Q3-2-21` (desktop-chromium) | **FAIL**: `Mine filter rows at 1440px: {"layout":"stack","rowCounts":[1,1,1,1]}` (31.87) | **PASS** 1/1 (18.95) |
| `RadioGroup.tsx` | settings-general `--grep R-M1` (iphone-webkit) | **pass** 1/1, 15.0 s (32.66): does not catch the revert, R2-m1 | (passes in the step-5 run, 6/6) |
| `RadioGroup.tsx` | settings-general `--grep R-M1` (desktop-chromium) | **pass** 1/1, 7.1 s (35.73) | — |
| `RadioGroup.tsx` | temp nine-toggle test (iphone-webkit ×2, desktop-chromium ×1) | right at every step, 3/3 runs (37.05, 32.09, 28.23): bug not reproduced | — |
| `Card.tsx` | shell `--grep Q3-1-5` (iphone-webkit) | **FAIL**: `chevron inline alignment at 390px (200% text)` (24.73) | **PASS** 1/1 (18.07) |
| `Button.tsx` | ui-refresh-training `-g TR-3` (iphone-webkit) | **FAIL**: `Save reachable at 320x700 200% text`, 1 failed / 9 passed (25.55) | **PASS** 10/10 (17.10) |
| `Button.tsx` | temp logger probe (iphone-webkit) | header 489.1 px, Done 82 px, sheet body 86 px visible (20.67) | header 457.1 px, Done 50 px, body 167 px |

Tallies:

- Real tests failed when their fix was reverted in 3 of 4 cases: Q3-2-21, Q3-1-5 and TR-3 failed; `[R-M1]` passed in
  both engines.
- All three passed again when the fixes were restored.
- After the last restore, `git diff` was empty (0 lines) and `dist/` was rebuilt from `acb1a74`.

## E2E at `acb1a74` (one spec file per run, `nice -n 10 --workers=1 --retries=0 --trace=off`, E2E_PORT 4970)

| Spec | Project | Result | Time | Load (1m / 5m / 15m) |
|---|---|---|---|---|
| shell | iphone-webkit | **21 passed** | 56.1 s | 21.75 / 23.16 / 24.86 |
| settings-general | iphone-webkit | **6 passed** | 24.8 s | 18.47 / 21.99 / 24.36 |
| body-measure | iphone-webkit | **17 passed** | 35.5 s | 15.41 / 20.99 / 23.96 |
| ui-refresh-training | iphone-webkit | **24 passed, 3 skipped** | 2.8 min | 17.50 / 20.67 / 23.72 |
| nutrition-add | desktop-chromium | **5 passed** | 11.5 s | 17.51 / 19.24 / 22.68 |
| onboarding-flow | desktop-chromium | **11 passed** | 24.9 s | 16.10 / 18.84 / 22.49 |
| theme | desktop-chromium | **20 passed** | 2.2 min | 16.10 / 18.61 / 22.32 |
| page-header | desktop-chromium | 1 failed (K60 "Food diary (150%) … title height/lineHeight < 1.6", known) | 14 s | 21.22 / 18.72 / 21.81 |

No timeouts, so nothing needed a rerun. The 3 skips in ui-refresh-training are its Chromium-only tests
(`test.skip(browserName !== 'chromium', …)`: forced colours and a layout check). `test-results/` was deleted after
each block.

## Pictures

**The author's captures** (`k37-sw-offline/.shots/Q3F-1k-fix2/`; `before-*` is `0ea7fa9`, `after-*` is `48ca0eb`).
I viewed all 18:

- `add-mine-390-100-{dark,light}-{webkit,chromium}` and `add-mine-1440-100-{dark,light}-chromium`: they show what
  the note says, a four-row stack turning into a 2×2 grid. "+ New custom food" moves up by about 96 px, and nothing is
  clipped. The meal name in the panel title differs between before and after (Snacks vs Breakfast), which is a seed
  or clock difference, not a regression.
- `settings-general-390-roundtrip-dark-webkit`: before and after are **byte-identical** (same md5). That is honest,
  since the bug did not reproduce on `0ea7fa9`, but this pair does not demonstrate the fix. It only shows that the
  round trip ends right on both.
- `more-390-200-dark-webkit`: before shows each chevron alone on a last line under the text; after shows it inline,
  centred beside the text. Two titles now wrap between words (see 2c). Nothing is broken.
- `body-320-200-dark-webkit`: "Measurement / s" becomes a single "Measurements". The page is 230 px shorter because
  the buttons are smaller ("Log weigh-in" and "Open progress photos" lose their py-2 bloat).

**My captures** (`ui-refresh-a/.shots/Q3F-1k-recheck2/`, `acb1a74`, light theme):

- `settings-general-390-roundtrip-{webkit,chromium}`: all six controls are back in a row after the round trip.
- `add-mine-{390,1440}-100-{light,dark}-{webkit,chromium}`: 2×2 grid in all eight.
- `more-390-200-light-{webkit,chromium}`, `settings-general-1440-200-light-*`: chevrons inline and centred.
- `body-320-200-light-*`: "Measurements" on one line.
- `today-320-{100,200}-light-*`, `settings-general-320-{100,200}-light-*`: content inside the 8 px card padding.
- `logger-320x568-200-*`, `finish-320x700-200{,-scrolled}-*`: the sticky header covers most of the 568 px viewport, a
  pre-existing K81 item; Done and Share are fully visible in the finish footer.
- `0ea7fa9-break/`: captures taken during break-and-revert. `add-mine-*` and `settings-general-390-roundtrip-*` are
  with `RadioGroup.tsx` reverted (Mine stacked; round trip still right). `logger-*` and `finish-*` are with
  `Button.tsx` reverted (header 489 px, Done 82 px).

Not counted: the logger's "Duration 25:02" splits as "25: / 02" at 320 px with 200% text. That is logger feature code
outside this diff.

## Batch-15 fit (question 6)

`git switch -c tmp/rc2-batch15 sim/batch15-0533` (checked: `a2ab364`), then
`git merge --no-edit origin/Kav1n/q3f-1k-uikit` (`0022d8b`, the same code as `acb1a74`). Four files conflicted, two
more than expected. In all four, both sides only appended tests at the end of the file:

| File | Conflict | Resolution | `test(` count: sim / uikit / base → merged |
|---|---|---|---|
| `e2e/body-measure.spec.ts` | expected | kept both: sim's block, then uikit's | 6 / 6 / 5 → 7 |
| `e2e/onboarding-flow.spec.ts` | expected | kept both: sim's block, then uikit's, before the final `});` | 12 / 11 / 9 → 14 |
| `e2e/nutrition-add.spec.ts` | **extra**: sim's q3f-2-food tests and uikit's `[Q3-2-21]` tests both appended | kept both | 3 / 5 / 2 → 6 |
| `e2e/nutrition-diary.spec.ts` | **extra**: sim's `[Q3-2-1]…[Q3-2-10]` and uikit's `[Q3-2-3]` EnergyRing tests both appended; git interleaved them into two hunks | kept both, as two whole tests | 7 / 7 / 6 → 8 |

- **Method:** for each file, I took the other non-overlapping hunks with `git merge-file` (for example uikit's
  `nutrition-diary` import line and sim's line-123 change in `onboarding-flow`). Then I inserted uikit's end block
  after sim's.
- **Checks on the result:** no conflict markers remain, `prettier --check` passes on the four files, and
  `npx tsc --noEmit -p e2e` passes. Each merged count equals sim + uikit − base.
- **Other files:** everything else merged cleanly (`ChartContainer.tsx`, `settings-general.spec.ts`,
  `shell.spec.ts`).

Build passed (load 44.59). Runs, one spec each:

| Run | Project | Result | Load (1m) |
|---|---|---|---|
| ui-refresh-training `-g TR-3` | iphone-webkit | **10 passed** (2.2 min) | 49.04 |
| settings-general `--grep R-M1` | iphone-webkit | **1 passed** | 55.09 |
| body-measure `--grep Q3-4-11` | iphone-webkit | **1 passed** | 50.89 |
| body-measure (full) | desktop-chromium | **18 passed** | 47.63 |
| onboarding-flow (full) | desktop-chromium | **15 passed** | 40.03 |
| nutrition-add (full, extra: it conflicted) | desktop-chromium | **6 passed** | 44.91 |
| nutrition-diary (full, extra: it conflicted) | desktop-chromium | **8 passed** | 40.00 |

Afterwards: `git merge --abort`, `git switch Kav1n/q3f-1k-recheck2`, `git branch -D tmp/rc2-batch15`, rebuild at
`acb1a74` (passed), and `test-results/` deleted. The branch fits batch 15. Whoever merges must resolve the
`nutrition-add` and `nutrition-diary` conflicts as well as the two expected ones, keeping both appended blocks in each.

## Commands and results (static, at `acb1a74`)

| Command | Result | Load (1m) |
|---|---|---|
| `nice -n 10 npm run build` | pass | 19.60 |
| `npx prettier --check` on the 9 non-svg changed files | pass | 14.40 |
| added code lines over 120 characters (`git diff 0ea7fa9 acb1a74`) | 0 | — |
| `npm run typecheck` | exit 0 | 14.40 |
| `LINT_BASE=c21c65c… npm run lint:changed` | exit 0, 18 files | 13.50 |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/ui)` | 8 files, **58/58** passed | 12.77 |
| `npm run check:bundle` | PASS, 550.79 KB raw / **185.66 KB gzip**, 14.34 KB headroom (as in the note; +0.02 KB vs `0ea7fa9`) | 12.40 |
| temp spec `e2e/zz-r2-tmp.spec.ts` (6 measuring tests, untracked, deleted afterwards), iphone-webkit | 2 passed, 4 failed **only** on the CSP teardown check caused by `page.screenshot()` (see Observations); every measurement was taken | 12.01 |
| same, desktop-chromium | **6 passed** | 19.35 |
| `git fetch`; `origin/Kav1n/q3f-1k-uikit:docs/notes/Q3F-1k.md` | the author's 3× `[R-M1]` repeat (heavy.sh ticket 9) is recorded at `0022d8b`: "**PASS — `3/3`** (`4.3s`, `4.5s`, `5.1s`)", load 17.12 / 16.23 / 15.49 | — |

The heavy.sh queue was not used. Every Playwright run was one spec file with `nice -n 10 --workers=1 --retries=0
--trace=off`. No `/tmp` copies were made. The temp spec and `test-results/` are deleted; `.shots/Q3F-1k-recheck2/`
stays.

## Recommended follow-ups

1. **R2-m1:** add the deterministic observer-lifetime / MutationObserver unit test, so the R-M1 fix has a guard that
   fails on `0ea7fa9`. This can ride with batch 16. It does not block the merge.
2. **Nits R2-n1 to R2-n3** whenever `RadioGroup.tsx` or `[Q3-4-11]` is next touched.
3. **Batch-15 merge:** resolve the four end-of-file test conflicts by keeping both sides.
