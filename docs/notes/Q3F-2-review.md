# Q3F-2 review: food UX fixes from the Q3-2 audit

- **Reviewed:** branch `Kav1n/q3f-2-food`, tip `01607dd6f4adf7d97b6153565f6543168f2767d7` (6 commits on `2d336a6`),
  author's note `docs/notes/Q3F-2.md`. Author: Gemini (Neon). Reviewer: the other model family.
- **Review branch:** `Kav1n/q3f-2-review` (this note is its only change).
- **Date:** 2026-12-09, about 00:52 to 02:20 UTC, on google-cloud-orca-server. Load average 23 to 35.

## Verdict: FAIL (blocking 0, major 2, minor 6, nit 10)

Most of the fixes are sound and well tested. The scanner copy, BulkBar, the density fallback, AM/PM parsing, the
Remaining | Consumed control, the search box above the tabs and the diary header all hold up. Each P1 I reverted made
its unit test fail, and the BulkBar and header fixes also have e2e guards. Two things need a fix before merge:

1. **The new desktop split pane breaks while scrolling (Q3-2-8, the primary desktop view).** The embedded Add Food
   pane is stretched to the grid row, so SplitPane's sticky aside no longer sticks. The Recent list then sets the page
   length (2858 px pane against a 1909 px diary). At 1440×900 the search box scrolls off screen, and at the bottom of
   the page the diary column is empty.
2. **A unit test hard-codes a date and fails from 2026-12-09 on (Q3-2-16).** It turns `npm run ci` red, so the
   pre-merge gate fails for every branch built on this one.

Both fixes are small (below). The minor findings can go into a follow-up.

## Findings

| # | Sev | Where | What, why it matters | Fix |
|---|---|---|---|---|
| F1 | **major** | `apps/web/src/features/nutrition/diary/DiaryPage.tsx:615` (and `:637`), `ui/SplitPane.tsx:46-49` | The wrapper's `[&_[data-split-pane]]:lg:items-stretch` overrides SplitPane's `lg:items-start`, so the `<aside class="lg:sticky lg:top-6">` is as tall as the grid row and cannot stick. The embedded Add Food pane (Recent list) is then the tallest item. Measured at 1440×900 (`.shots/Q3F-2-review/split-1440.json`): aside 2858 px, document 2890 px, diary 1909 px. At scrollY 900 the search input's top is at −716 px. At the bottom, the diary's bottom is at −81 px, so the left column is blank. Only the pane's own sticky "Add to Dinner" + Meal section header stays visible; the search box and tabs scroll away. See `split-scrolled-900-light-1440.png` and `split-scrolled-bottom-light-1440.png`. The audit's fix #3 for Q3-2-8 asked for an inner sticky or scroll container; it was not built. The `:637` branch (child routes such as `/food/$day/add` at desktop) has the same wrapper. | Give the aside its own scroll region: `lg:self-start lg:sticky lg:top-0 lg:max-h-[100dvh] lg:overflow-y-auto`, or a pane-local scroll container inside AddFoodPage when `embedded`. Drop `items-stretch`, or apply the full height only to the divider line. Add an e2e that scrolls the 1440 diary and asserts the search input stays in the viewport. |
| F2 | **major** | `apps/web/src/features/nutrition/diary/DiaryPage.test.tsx:571` | `const yesterday = '2026-12-07'` is hard-coded, but `DAY = todayDay()` (`:96`). The "Nothing logged yesterday" copy (`DiaryPage.tsx:427`) only appears when the day is really yesterday. Since 2026-12-09 the page says "Nothing logged on …" (`:428`) and the test fails (`getByText('Nothing logged yesterday')` at `:575`). It failed in every Vitest run of this review, at the tip and in each break-and-revert run, so `npm run ci` is red. | `const yesterday = addDays(DAY, -1)` (`addDays` is already imported at `:19`), or pin the clock with `vi.setSystemTime`. |
| F3 | minor | `DiaryPage.tsx:319-327` (skeletons `min-h-[210px]` / `min-h-[340px]`) | The diary still shifts on load when targets are off. Chromium CLS at 390×844: **0.161** with targets off (two shifts, 0.075 and 0.085, from `div.flex.flex-col.gap-4` and the toolbar row), 0.029 with targets on. At 1440: 0.031 with targets on, 0.052 with targets off. The 0.1 "good" threshold is passed only when targets are off. The likely cause: targets load after the first paint, the default (adaptive) mode draws the 340 px skeleton first, and then the real card is about 266 px. The 210 px variant doesn't match the real card plus week strip either. (Base not measured. WebKit has no layout-shift API, so its 0 means nothing.) | Hold the summary skeleton until the targets record has loaded, then size it to the mode, and match the real heights (card + week strip). |
| F4 | minor | `DiaryPage.tsx:613-626` | Crossing 1024 px changes the React tree: the diary moves from the top level into `SplitPane.primary`. DiaryPage remounts, so selection mode, the selected ids and an open entry sheet are lost. Measured: select 1 entry at 1440, resize to 1000 → bulk-bar count 0, back to 1440 → 0. A rotated iPad or a resized desktop window loses work in progress. | Render the same tree at both widths (always SplitPane, with the secondary hidden below `lg`), or lift the selection state above the switch. |
| F5 | minor | `DiaryPage.tsx:37`, `scan/ScanPage.tsx:26`, `ask-ai/AskAiPage.tsx:15`, `usage.ts:53-66` | Load cost. The diary chunk statically imports AddFoodPage, so iPhone diary visits download the Add Food code (AddFoodPage chunk 40.7 KB / 13.0 KB gz, plus 27.2 KB / 10.3 KB gz). ScanPage and AskAiPage import `DiaryErrorBoundary` from `../diary/DiaryPage` instead of `../diary/DiaryErrorBoundary`, which pulls the diary and add chunks into those routes. `useFoodUsage` starts the search worker on every desktop diary visit, even when no one searches. The initial bundle grows only 0.28 KB (185.93 KB, within budget). | Import the boundary from `./DiaryErrorBoundary`; `React.lazy` the embedded pane, rendered only when `isDesktop`; start the worker on first focus of the search box. |
| F6 | minor | `add/AddFoodPage.tsx:1078-1085`, `:1035`, `add/QuickAddForm.tsx:200` | The new "Meal section" select in the sticky Add header duplicates Quick Add's own "Section" select, so both show on one screen (`quick-add-light-390.png`). QuickAddForm is keyed on `sectionId` (`:1035`), so changing the header select remounts the form and discards typed values. At 390 with 200 % text, the sticky header grows from about 115 to about 300 CSS px. The content is clipped under it: the "Search foods" label is half hidden, the input loses its placeholder, and Calories leaves the first screen (`quick-add-text200-light-390.png` against frozen `add-quick` text200 390 `.first`). This is the same problem Q3-2-1 fixed for the diary header. | Hide the header select on the Quick tab (or drop Quick Add's own select). Stop keying the form on the section. Make the header non-sticky below a height breakpoint, as the diary header does (`[@media(max-height:700px)]:static`). |
| F7 | minor | `diary/EntryEditSheet.tsx:278`, `ui/Dialog.tsx` | The sticky footer (`-mx-5 -mb-4`) leaves a strip of about 17 CSS px below Delete / Save where the content scrolls through. It shows in the author's dark image and in my light image (`sheet-entry-light-390.png`). The Sheet does not use `--keyboard-inset`, so on an iPhone with the keyboard open the footer may sit behind the keyboard. The server can't verify this. | Match the footer's negative margin to the sheet's real bottom padding (or put the footer outside the scroll body). Add "entry sheet footer with keyboard open" to the real-iPhone checklist. |
| F8 | minor | `DiaryPage.tsx:620` | A crash in the embedded Add pane shows the diary's copy, "Couldn't show this day", next to a working diary. That is misleading. | Give the embedded boundary its own title ("Couldn't load Add Food"), or add a `title` prop. |
| N1 | nit | `packages/core/src/nutrition/serving.ts:73` | Cup = 240 ml, while fl oz = 29.57 ml (8 fl oz = 236.6 ml): a 1.5 % inconsistency between two units in the same table. | Use 236.588 (US customary) or note why 240 (US FDA labelling cup). |
| N2 | nit | `serving.ts:56` against `:72` | The regex accepts "floz" (`fl\.?\s*oz`), but `unitToMl` only knows "fl oz", so "1 floz" is silently skipped. | Normalise "floz" to "fl oz" in `unitToMl`. |
| N3 | nit | `add/multiAdd.ts:90-91` | `NON_COUNT_PORTION_RE` has no word boundary after the units, so labels such as "1 grape" or "1 large" match "g" / "l…" and are excluded as non-count portions. | Add `\b` after the unit group. |
| N4 | nit | `features/nutrition/clock.ts` | The 12-hour parser is correct (below), but "7pm" and "1:30 p.m." are rejected. The header comment still says 24-hour. Training's `parseClockTime` is a separate parser. | Accept `\s*` and dotted forms; update the comment; share one parser. |
| N5 | nit | `scan/copy.ts:86` | `notFoundTitle()` is now unused (`git grep` finds only the definition). | Delete it. |
| N6 | nit | `DiaryPage.tsx:264-270` | `max-lg:static` is redundant when `sticky` is already false on mobile, and the class string repeats PageHeader's sticky classes. | Simplify. |
| N7 | nit | `e2e/nutrition-diary.spec.ts` (BulkBar geometry) | The 56 px tab bar height is hard-coded in the assertion. | Read the tab bar's bounding box instead. |
| N8 | nit | `features/nutrition/today/NutritionCard.tsx` | First run, no entries: the "0 / 2,200 kcal" line repeats what the ring shows right below it. | Hide the line when the ring is shown. |
| N9 | nit | `diary/EntryList.tsx:350-357` | The new empty-section "Log food" button got `aria-label="Log food to <section>"`, but its neighbour "Copy yesterday" did not, so every empty section has a button with the same accessible name. | Add the section name (`aria-label="Copy yesterday's Lunch"`). |
| N10 | nit | layout at 1024 and 320 | At 1024 the diary column is about 355 px and the week-strip labels wrap (`split-light-1024.png`). At 320 with 200 % text the (non-sticky) header fills about 414 of 568 px, and the ring's "kcal left" touches the ring stroke (probably pre-existing). | Consider a 1280 px split breakpoint; tune the ring label at 200 %. |

## Answers to the soundness questions (step 3)

**a. Q3-2-1 diary header.** `DiaryPage.tsx:264-275`: `<PageHeader title={<>Food <span className="sr-only">diary,
{headingLabel}</span></>}>`. The h1's accessible name is "Food diary, <full date>" (checked in the DOM). The visible
"Food" plus the date in DateStrip matches docs/design food.md Route 2 and ia.md (one h1 per route, short visible
title, context in the date control). The header is sticky only on desktop (`sticky={isDesktopLayout}`) and turns
static at heights of 700 px or less, so at 390 and 320 it scrolls away (fixed the 107 px → ≥200 px visible-list
problem; the e2e checks this). OK.

**b. Q3-2-8 split pane.**
- **Search worker and K65:** `getSearchClient()` is a module singleton (`search/client.ts:207`), so the embedded pane
  and `/food/$day/add` share one worker. The K65 catalog-ready gate is a per-client WeakMap, so it isn't doubled.
- **Ids, landmarks, headings:** measured at 1440: 1 `h1` (the diary's), 1 `main`, no duplicate ids. The embedded pane
  is an `<aside>` with h2 "Add to Dinner" and h3 section titles.
- **Focus order:** Tab goes through the whole diary first, then the pane (Meal section select, search input, Scan,
  tabs, rows). This is acceptable, but a "Skip to Add food" link would help keyboard users.
- **Standalone route:** `/food/$day/add?tab=quick` at 1440 renders one Add page (the outlet branch at `:636-639`, no
  second embedded pane) with the Quick tab selected (`add-route-quick-light-1440.png`, `add-route-quick-1440.json`).
  The embedded mode has `autoFocus` off and makes no URL writes; the focusSearch command goes to AddFoodPage.
- **Loading:** the embedded pane is in the diary chunk (F5). Initial bundle +0.28 KB.
- **1024 px switch:** correct at 1024 (split) and 1023 (single column; `split-light-1023.png`), but resizing across it
  remounts the diary (F4).
- **Scrolling:** broken, F1.
- **DiaryErrorBoundary** (`diary/DiaryErrorBoundary.tsx`): a verbatim move. Same title and text, logs
  `diary.render.failed`, and retry resets the state. Re-exported from `DiaryPage.tsx:65`, so its behaviour is
  unchanged. Its only new use is the embedded pane (F8).

**c. Q3-2-17 density.** `densityFromPortions` (`serving.ts:83-101`) returns null unless the basis is grams. It reads
only unqualified volume portion labels anchored at both ends (`^… unit$`), so "1 cup, mashed" never matches. It
returns null when there are no volume portions or only qualified ones. Units: ml 1, l 1000, fl oz `flOzToMl(1)` =
29.57, cup 240 (N1), tbsp 15, tsp 5. Fractions ("1/2 cup") are handled. Density is used only as a fallback
(`validDensity(x) ?? densityFromPortions(...)`) in `catalogLoggable`, `customLoggable` and `snapshotLoggable`, so it
is never assumed. **Stored data is unchanged:** snapshots don't store g/ml. `buildSnapshot` still stores per/portions,
and when an entry crosses mass and volume it stores the converted quantity. `snapshotDensity` recovers the density
from the stored portions. No schema change.

**d. Q3-2-10 / Q3-1-21 Remaining | Consumed.** `components/MacroSummary.tsx:146` uses
`<SegmentedControl aria-label="Macro display">` with the options "Remaining" and "Consumed". It shows only when
targets exist (`diary-targets-off-light-390.png` has none). Default: Remaining. The choice persists in
`settings.diary.showRemaining` and is shared by the Diary and Today's nutrition card. Numbers-light: no ring, the
values read "x g left" or "x g". The labels are clear and the accessible name is right. OK.

**e. Q3-2-11 time.** `clock.ts`: 12 AM → 00, 12 PM → 12, 1–11 PM → +12. Hour 0 or 13 and above with AM/PM is
rejected. Plain 24-hour input still parses, and the field is prefilled with 24-hour time, so 24-hour locales work.
Invalid input is rejected with the field error (N4 for forms it misses). Sticky footer: see F7. The keyboard case
needs a real iPhone.

**f. Q3-2-2, 4, 6, 7.**
- **BulkBar** (`diary/BulkBar.tsx:88`): `sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)]`. These
  tokens exist; the old `--tabbar-height` did not, which was the bug. Verified in `bulk-select-light-390.png` and by
  the e2e geometry check, which failed when the fix was reverted.
- **Quick Add at 390:** the submit button clears the tab bar. At 320 it fits. At 200 % text it is clipped by the
  sticky header (F6).
- **Skeletons:** the heights changed, but CLS is still 0.161 when targets are off (F3).
- **MiniBarChart:** `isolate` with the target tick at `z-[1]` keeps the tick inside the chart's own stacking context.
  `git grep MiniBarChart` callers: nutrition WeekStrip, progress TodayCard, ReadinessCard, training
  SessionComparison. None of them depends on the tick escaping its container, so the risk is low. I didn't check
  their visuals.

**g. Q3-2-5 scanner.** New titles: "You're offline", "Couldn't reach Open Food Facts", "Lookup unavailable", with the
GTIN in monospace (`scan-error-light-390.png`, `scan-not-found-light-390.png`). Consent: "Look up once" is the primary
button and "Always allow" the secondary, with neutral copy (`scan-consent-light-390.png`). The dialog is shared with
`OffSearch.tsx:299`, which gets the same neutral copy. `onOnce` / `onAlways` are unchanged, so the stored consent
values and their meaning are unchanged.

**h. Q3-2-9 / Q3-2-19 search.** The search box sits above the tabs (`AddFoodPage.tsx:887-912`). Typing on Recent
switches to Results while focus stays in the input. The K65 gate is untouched. Zero results offers "Create custom
food". Rows show P · C · F inline, and in Numbers-light the energy is hidden. OK.

**i. E2E edits.** No assertion was weakened or removed. `journeys/onboarding-targets.spec.ts` replaces `aria-pressed`
checks with `toBeChecked()` on radios, which follows the new control's semantics. `q3-2-extra` (visual) only adds
scoping. `nutrition-add`, `nutrition-diary` and `nutrition-edit` only add tests and assertions.

**j. Other areas.** Shared code touched: `foodDetail` (library and add), MacroSummary (Today), the OFF consent dialog
(OffSearch), MiniBarChart (training and progress), `serving.ts` (search worker, library, recipes). The unit tests
pass for all of them, apart from F2. All nine e2e runs pass, including onboarding-targets and wellbeing (below). I saw no
breakage. The risks are F5 (chunk graph) and the MiniBarChart visuals noted in f.

## Break-and-revert (step 4)

One at a time: the app change reverted with the tests kept, then `git checkout 01607dd -- apps/web/src`, a rebuild
for E2E, and a check that the tree was clean. Logs: `scratch/br-r1.log` … `br-r4.log` in the reviewer's brain folder.

| Item | Reverted | Unit (reverted → restored) | E2E (reverted → restored) |
|---|---|---|---|
| Q3-2-1 | DiaryPage header back to the base sticky date h1 | `DiaryPage.test.tsx` Q3-2-1 test: FAIL → PASS | `nutrition-diary --grep Q3-2-1` desktop-chromium: FAIL (visible list 107.4 px < 200) → PASS (5.6 s) |
| Q3-2-2 | BulkBar class back to the base | `BulkBar.test.tsx` Q3-2-2 test: FAIL → PASS | nutrition-diary BulkBar geometry: FAIL (Save as meal bottom 827 > 787) → PASS (10.2 s) |
| Q3-2-5 | `scan/cards.tsx`, `scan/copy.ts` from 2d336a6 | `ScanPage.test.tsx` Q3-2-5 test: FAIL → PASS | `nutrition-scan --grep FD-3`: 14/14 → 14/14. **The e2e does not guard Q3-2-5**; only the unit test does. |
| Q3-2-8 | DiaryRoute embedded pane removed | `DiaryPage.test.tsx` "mounts the always-ready Add Food split pane": FAIL → PASS; `AddFoodPage.test.tsx` passes both ways | `nutrition-add --grep "Q3-2-9\|FD-10"`: 2/2 → 2/2. **No e2e covers the embedded pane** (see F1's fix). |

The Q3-2-16 test (F2) failed in every run, reverted and restored alike; it is independent of these reverts. The tree
was back at 01607dd after each run (`git status` empty).

## Pictures (step 7)

Sources: the frozen before set (`…/13568aaf-…/scratch/q3-shots-58b48a3/food/`), the auditor's extras (`.shots/Q3/food`),
the author's dark after images (`.shots/Q3F-2/`), and my light captures in `.shots/Q3F-2-review/`. I made these with
temporary specs on the Q3-0 harness pattern, on port 4991; the specs were deleted and `.shots/Q3` was restored
byte for byte.

| State | Before | After (author, dark) | After (mine, light) | Result |
|---|---|---|---|---|
| Diary 390 | frozen food-day 390 | `.shots/Q3F-2` timeline | `diary-light-390.png` (+ `.full`) | Header no longer sticky; more list visible. OK |
| Diary 320, 200 % text | frozen food-day-scrolled text200 320 | — | `diary-text200-light-320.png`, `diary-text200-scrolled-light-320.png` | Header scrolls away; list readable. N10 |
| Bulk bar 390 | frozen | `bulk-select` 390 | `bulk-select-light-390.png` | Above the tab bar with the safe area. OK |
| Quick Add 390 | frozen add-quick loaded-light 390 | none (note has none) | `quick-add-light-390.png`, `quick-add-light-320.png` | Fits; duplicate section selects (F6) |
| Quick Add 390, 200 % | frozen add-quick text200 390 `.first` | — | `quick-add-text200-light-390.png` | Sticky header about 300 px, clips the search label (F6) |
| Split 1440 | — | timeline 1440 (`.first`, full) | `split-light-1440.png`, `split-scrolled-900-light-1440.png`, `split-scrolled-bottom-light-1440.png` | Top OK; scrolled: search gone, diary column blank (F1) |
| Split 1024 / 1023 | — | — | `split-light-1024.png`, `split-light-1023.png` | Switch correct; narrow column (N10) |
| Add route ?tab=quick 1440 | — | — | `add-route-quick-light-1440.png` | One add page, Quick tab. OK |
| Entry sheet 390 | frozen | `sheet-entry` 390 | `sheet-entry-light-390.png` | Footer strip gap (F7) |
| Scanner consent / not found / error 390 | frozen | `scan-consent`, `scan-error` 390 | `scan-consent-light-390.png`, `scan-not-found-light-390.png`, `scan-error-light-390.png` | Neutral consent, clear titles, light contrast fine. OK |
| Diary targets off 390 | — | — | `diary-targets-off-light-390.png` | No macro toggle without targets. OK |

Desktop skeleton artefact check: the split images are viewport-only captures (`fullPage: false`) taken after the
diary had loaded, so no skeleton appears in them. Metrics JSON: `split-1440.json`, `split-1024.json`,
`add-route-quick-1440.json`, `cls-*.json`, `diary-text200-scrolled-320.json`.

## Commands and results

Every bash session: `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false;
export NPM_CONFIG_AUDIT=false; export E2E_PORT=4990`.

| Step | Command | Load | Result |
|---|---|---|---|
| 1 | `df -h /` | — | 15 GB free |
| 1 | `git fetch origin; git switch -c Kav1n/q3f-2-review 01607dd…; git rev-parse HEAD` | — | HEAD 01607dd |
| 1 | `npm run build` | — | OK |
| 2 | `git diff --stat 2d336a6...01607dd` | — | 52 files, +1609 / −520; no config, console guard, coordinator doc, package or docs/qa change |
| 5 | `npx prettier --check <changed files>` | 32.7 | PASS |
| 5 | `npm run typecheck` | 33.1 | exit 0 |
| 5 | `LINT_BASE=2d336a6… npm run lint:changed` | 35.1 | 51 files, exit 0 |
| 5 | `npx vitest run --maxWorkers=2 <22 changed unit test files> packages/core/src/nutrition` | 34.2 | **exit 1**: 22 files (21 passed, 1 failed), 437 tests (436 passed, 1 failed: `DiaryPage.test.tsx:575`, F2), 88.5 s |
| 5 | `npm run check:bundle` | — | PASS, 185.93 KB gzip (matches the note), 14.07 KB headroom |
| 4 | break-and-revert, 4 items | 23–33 | see the table above |
| 7 | light captures, desktop-chromium | — | 4 passed, 4 skipped (other project), 49.6 s |
| 7 | light captures, iphone-webkit | — | 4 passed, 4 skipped, 1.4 min |
| 7 | CLS measurement, desktop-chromium at 390 and 1440 | — | 2 passed (F3) |
| 6 | `nutrition-diary.spec.ts` desktop-chromium | 24.9 | 7 passed (47.2 s) |
| 6 | `nutrition-diary.spec.ts` iphone-webkit | 26.5 | 7 passed (1.6 min) |
| 6 | `nutrition-add.spec.ts` desktop-chromium | 34.8 | 3 passed (23.2 s) |
| 6 | `nutrition-add.spec.ts` iphone-webkit | 32.6 | 3 passed (35.5 s) |
| 6 | `nutrition-edit.spec.ts` desktop-chromium | 33.9 | 4 passed (38.1 s) |
| 6 | `nutrition-search.spec.ts` desktop-chromium | 33.6 | 6 passed (47.1 s) |
| 6 | `food-search-catalog-ready.spec.ts` desktop-chromium | 38.4 | 1 passed (12.9 s) |
| 6 | `nutrition-wellbeing.spec.ts` desktop-chromium | 41.6 | 4 passed (51.5 s) |
| 6 | `journeys/onboarding-targets.spec.ts` desktop-chromium | 47.6 | 1 passed (18.9 s) |

E2E: `timeout 1200 nice -n 10 npx playwright test <spec> --project=<p> --workers=1 --retries=0 --trace=off
--reporter=line`, one spec file per run, against the production build of 01607dd. All 9 runs passed first time (36 tests, no retries, no timeouts). Generated `test-results/` was deleted; the pre-existing `playwright-report/` (00:16 UTC, the author's) was left alone.

## Recommended follow-ups

1. Fix F1 and F2 on the author's branch, and add an e2e that scrolls the 1440 diary and asserts the search input stays
   visible. Then merge.
2. A follow-up for F3–F8 (CLS with targets off, the remount at 1024 px, lazy-loading the pane and the boundary import,
   the duplicate section select and 200 % header, the sheet footer, the embedded boundary copy).
3. Real-iPhone checklist: the entry sheet footer with the keyboard open (F7), and BulkBar above the tab bar in
   standalone PWA mode.
4. A visual pass over the other MiniBarChart callers (WeekStrip, TodayCard, ReadinessCard, SessionComparison) in
   light and dark.
