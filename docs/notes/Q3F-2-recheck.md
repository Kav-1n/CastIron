# Q3F-2 re-check: fix round on the food UX fixes

- **Reviewed:** branch `Kav1n/q3f-2-food`, tip `204f20becfd622893209aaacf72ed42746f238ad` (5 commits on `01607dd`:
  `c489509` F1–F8 and nits, `4cd847b` tests, `2b8d4ea` Ask AI on the Search tab and the 320 px diary reflow, `d9c8b72`
  their tests, `204f20b` note). The author's claims are in the "Fix round" section of `docs/notes/Q3F-2.md`. Author:
  Gemini (Neon). Reviewer: Claude Opus (the other model family).
- **Previous review:** FAIL (blocking 0, major 2, minor 6, nit 10), `032c3f2:docs/notes/Q3F-2-review.md`.
- **Re-check branch:** `Kav1n/q3f-2-recheck`, created at `204f20b`. This note is its only change.
- **Date:** 2026-12-09, 02:56 to 03:25 UTC, on google-cloud-orca-server. Load average 29 to 60, usually 50 to 55.

## Verdict: PASS WITH NITS (blocking 0, major 0, minor 4, nit 7)

Both majors from the first review are fixed. The aside now has its own scroll region and stays in view at 1440, 1280
and 1024. The hard-coded date is gone, and the nutrition Vitest suite is green. The six minors are fixed as well, and
so are the nits the author took on, K60, the Ask AI link on the Search tab and the 320 px diary reflow. Each fix has a
guard: every break I made that changed behaviour made a test fail.

None of the four minor findings blocks a merge, and each has a small fix that can go into a follow-up:

1. On desktop, Ask AI is still out of sight by default. The embedded pane opens on Recent, and the new link appears
   only on Search and Quick. That is the screen where Kavin said Ask AI was hard to find.
2. With 200% text, CLS on the diary is still above 0.1 (0.13 to 0.14, and one run reached 0.75) because the skeleton
   heights are fixed px.
3. At 320×568 with 200% text, Not now moves focus to the Ask AI link while the page stays scrolled to the bottom, so
   the focused link is off screen.
4. At the bottom of the desktop page, the sticky aside slides up 32 px, because `main` keeps its `lg:pb-8`.

The tab bar labels running together at 320 px with 200% text was not caused by this branch: `Shell.tsx` and the styles
are the same as on `42f749b`. It is listed as a follow-up and is not counted.

## Findings

| # | Sev | Where | What, why it matters | Fix |
|---|---|---|---|---|
| M1 | minor | `apps/web/src/features/nutrition/diary/DiaryPage.tsx:666`, `add/AddFoodPage.tsx:930` and `:1031` | Desktop users still don't see Ask AI. The embedded Add Food pane renders with `search={{ tab: 'recent' }}`, and the new link renders only when `tab === 'search'` (the Quick tab keeps its own link). At 1440, 1280 and 1024, the pane opens on Recent with no Ask AI link (`split-1440.json`: `selectedTab: "Recent"`, `askLink: false`; also in `desktop-f5-f4.json`). It appears only after the user clicks Search or Quick, or types in the box. Kavin's feedback was that Ask AI was hard to find, and on desktop this is the main view. This breaks his rule to keep key actions where users look. | Show the link on every tab except Quick (which has its own), for example in the shared search-actions row. Or open the embedded pane on Search. |
| M2 | minor | `diary/DiaryPage.tsx:273-283` (summary skeleton `min-h-[268px]` / `[414px]` …) and `:346` | F3 is fixed at 100% text, but the px skeleton heights don't scale with text size. Chromium CLS at 390×844 with 200% text: at 204f20b, targets on was 0.132 and 0.750 in two runs (the 0.75 run, at load 51, had one 0.715 shift at 2118 ms from `div.mx-auto … max-w-3xl`); targets off was 0.142 and 0.139. At 01607dd, with the same probe, targets on was 0.120 and targets off 0.219. So targets off improved, targets on stayed about the same, and both stay above the 0.1 "good" line. A late load can still make the whole page jump. At 1440 (100% text) CLS is fine: 0.039 with targets on, 0.028 with targets off. | Use rem-based min-heights (for example `min-h-[16.75rem]` instead of `268px`), so they scale with the root font size. Or keep one skeleton until both the day row and the targets have loaded. Add a 200% text case to `[F3]`. |
| M3 | minor | `add/AddFoodPage.tsx:640-645` | At 320×568 with 200% text (iphone-webkit), after Ask AI then Not now, focus is on "Ask AI about a meal photo", but the page is at scrollY 620, which is its bottom (docH 1188 − 568). The link sits at −73 to −23, above the viewport (`ask-ai-focus-320-bigtrue.json`, `ask-ai-focus-after-not-now-320-bigtrue.png`). A sighted keyboard or switch user can't see where focus went. At 390×844 with 100% text, it is fine: scrollY 0, link at 239 to 283. The tab bar never covers it (hiddenPx 0 in both). | After `focus()`, call `scrollIntoView({ block: 'center' })` once the route's scroll handling has run (for example in a `requestAnimationFrame`). Or scroll to the top on that navigation before focusing. Add the visibility check to `[AskAI]`. |
| M4 | minor | `apps/web/src/app/Shell.tsx:565` (`lg:pb-8`) against `DiaryPage.tsx:73` (`lg:[&>aside]:top-0 lg:[&>aside]:max-h-dvh`) | At the bottom of the page, the sticky aside slides up by the main element's 32 px bottom padding. Its top goes to −32 and its bottom to 868 at 1440×900, and the same happens at 1280 and 1024. The pane's sticky "Add to Dinner" header is cut off by 32 px, and below the divider is a 32 px blank strip (`split-bottom-light-1440.png`). The task asked for the divider to run the full height. The document is primary + 32 px (1941 against 1909). | Cancel the padding on this route (for example `lg:-mb-8` on the split, or no `lg:pb-8` when the split is shown), or move the padding inside the primary column. Extend `[F1]` to check that `aside.top === 0` at the bottom. |
| N1 | nit | `packages/core/src/nutrition/serving.ts:78` against `:232` | `unitToMl` now uses 1 fl oz = 30 ml (the FDA labelling value), but `snapshotDensity` and the volume conversion still use `flOzToMl` (29.5735 ml). A food whose portion is "1 fl oz = 30 g" gets a density of 1.0, so logging 1 fl oz gives 29.57 g (−1.4%); before, it gave 30 g. No stored data changes: entries store totals, and `snapshotDensity` takes precedence (details under 2f). | Use one fl oz constant in both places, or note the difference in the doc comment. |
| N2 | nit | `add/AddFoodPage.tsx:640` | The comment says focus goes to the Ask AI link "when the Quick tab opens". It now also goes to the Search tab's link, through `askAiReturnTab`. Both links share the `askAiLink` ref. | Update the comment. |
| N3 | nit | `e2e/nutrition-layout.spec.ts:184` (`[F1]`) | The guard runs only at 1440 and doesn't check the aside's top at the bottom of the page, so it misses M4. | Check at 1024 as well, and assert `aside.top >= 0` at the bottom. |
| N4 | nit | `e2e/nutrition-layout.spec.ts` (`[K60]`) | `[K60]` measures the date button, not the `h1` accessible name. The name is correct (see 2g), but nothing guards it. | Add `getByRole('heading', { level: 1, name: 'Food diary, Today · Wed, Dec 23' })` with the clock pinned. |
| N5 | nit | `add/AddFoodPage.test.tsx` (`Q3F-2 F6`) | Only Quick Add's typed values are tested across a section change. Multi-Add (`MultiAddPanel.tsx`, render-time `prevSectionId` sync) is not. | Add a Multi-Add case. |
| N6 | nit | `e2e/nutrition-layout.spec.ts` (`[F3]`) | The guard covers 100% text only, and its margin is thin: putting back the 01607dd skeleton gave 0.1104 against the 0.1 limit. | Add a 200% text case (see M2). |
| N7 | nit | `diary/DiaryPage.tsx:73` (208 chars), `add/AddFoodPage.tsx:89` (353 chars), and others | Lines over 120 characters. They are class strings that Prettier doesn't wrap, and `prettier --check` passes. | Split long class lists into arrays or `cn(...)` parts. |

Not counted, follow-up: at 320 px with 200% text, the tab bar labels run together ("Progress" is 94 px of text in a
64 px cell, so the bar reads "TrainProgressMore"). `Shell.tsx` and the styles are the same at `42f749b` and `204f20b`
(the diff touches only `ui/MiniBarChart`), so this was not caused by this branch.

## Answers to the task's questions

**2a. F1 at 1440, 1280 and 1024.** Fixed, apart from M4.

- The aside is `position: sticky`, as high as the viewport (900, 800 and 700 px) and `overflow-y: auto`, with
  scrollHeight 2787 against clientHeight 900.
- `main` does not scroll (scrollHeight equals clientHeight) and the window scrolls, so there is no second scrollbar on
  the page.
- At scrollY 900, the search input stays at 184 to 228.
- Tabbing 40 times from the search box kept every focused aside control in view, and `aside.scrollTop` moved from 0 to
  1755, 1969 and 1955.
- The divider runs the full height of the primary column, except for the 32 px strip at the bottom (M4).
- The child route `/food/$day/add?tab=recent` behaves the same.
- An empty past day (`/food/2026-11-01`) has a document height of 2206 for 2174 px of content, so there is no extra
  scroll beyond the 32 px padding.

**2b. F3.** At 100% text, it is fixed: 0.039 and 0.028 at 1440, and `[F3]` passes at 390. At 200% text, CLS is still
above 0.1 (M2).

**2c. F4 and F5.**

- **F4:** the bulk-bar count stayed 1 → 1 → 1 across 1440 → 1000 → 1440, so one tree serves both sides of 1024 px.
- **Phone chunk:** the phone never fetches the AddFoodPage chunk. `[F5]` passes in Chromium and WebKit.
- **Suspense fallback:** it sits in the aside (`DiaryPage.tsx:662`, `min-h-[240px]`). The CLS sources at 1440 are all
  in the diary column, so the fallback does not shift the page.
- **Deferred worker:** on desktop, the search worker, OffSearch, foodCache and api chunks load only after the search
  box is focused. The first result for "oats" still came back in 586 ms.
- **Ctrl+K:** the palette's "Search foods to add" option and the `n` key both focus the search box.
- **Banner at 390, on both tips:**

  | Tip | Cold: appears | Cold: visible | Warm: visible |
  |---|---|---|---|
  | 01607dd | 615 ms | 78 ms | 85 ms |
  | 204f20b | 1890 ms | 100 ms | 117 ms |

  On both tips the banner is a flash of about 0.1 s. The author's picture of a lasting banner comes from capture
  timing, not from the app.

**2d. F6.**

- The `key={sectionId}` remount is gone. `QuickAddForm.tsx:88-93` and `MultiAddPanel.tsx` sync the section during
  render through `prevSectionId` and report changes through `onSectionChange`. The parent ignores `null`.
- Typed Quick Add values survive a section change (unit test). Multi-Add is not tested (N5).
- The header select is hidden on the Quick tab (`AddFoodPage.tsx:1129`), so only one Section select shows there.
- On phones the header is static: `max-lg:static [@media(max-height:700px)]:static` (`:1105`). `[F6]` passes in
  Chromium and WebKit.

**2e. F7, F8, N2, N3, N5 and N9.** All match the author's note:

- **F7:** `sticky -bottom-4` is at `EntryEditSheet.tsx:278` and in QuickAddForm's sticky footer. `[F7]` checks a gap
  of 1 px or less.
- **F8:** `DiaryErrorBoundary` takes a `title` prop, and the embedded boundary shows "Couldn't load Add Food".
- **N2:** `floz` is normalised (`serving.ts:78`).
- **N3:** `\b` was added after the unit group (`multiAdd.ts:91`).
- **N5:** `notFoundTitle` is deleted.
- **N9:** EntryList's "Copy yesterday" has a `Copy yesterday's <section>` label.

**2f. N1, the effect on data.** Only fl oz changed in `unitToMl`, from 29.5735 to 30 ml; the cup was already 240. The
function is used only by `densityFromPortions` (`serving.ts:100`), so:

- Stored diary entries keep their totals, and `snapshotDensity` takes precedence when an entry is edited.
- `densityFromPortions` is not on the integration branch yet, so no saved data was ever computed with 29.57.
- Custom foods and recipes compute density at runtime.
- The Check Label prefill (`gPerMl`, `AddFoodPage.tsx:865`) shows the value and lets the user edit it.

The only side effect is the 1.4% round-trip difference in N1.

**2g. K60.** With the clock at 2026-12-23, the `h1` accessible name is exactly "Food diary, Today · Wed, Dec 23"
(`getByRole('heading', { level: 1, name })` matched; `k60-h1-390.json`). At 320 px with 200% text, the date button
wraps to 3 lines, which `[K60]` accepts. Coverage: N4.

**2h. Ask AI.**

- **href:** `/food/2026-12-06/ask-ai?section=…103`, which keeps the meal (Dinner).
- **Taps:** diary → "Add food to Dinner" → Ask AI is 2 taps.
- **History state:** `askAiReturnTab` is declared at `AskAiPage.tsx:36-41`, and the return happens in `goBackToAdd`
  (`AskAiPage.tsx:99-104`).
- **Not now:** goes to `/add?section=…&tab=search` and focuses "Ask AI about a meal photo". After reloading Ask AI and
  then pressing Not now, the URL, the focus and the Search tab are the same. The browser Back button also lands on the
  Search tab (`ask-ai-flow-390.json`).
- **Autofocus:** a normal visit to Add focuses the search input. The input's autofocus gives way only when
  `focusAskAi` is set (`AddFoodPage.tsx:916`).
- **Targets:** the link is 104×44 at 390 and 207×50 at 200% text; Scan is 94×44.
- **One primary action:** the link uses the soft Button style, so it is a secondary action next to Scan, not a second
  primary.
- **Problems:** focus off screen at 320 with 200% text (M3), and hidden by default on desktop (M1).
- **Pictures:** Kavin still has to approve them.

**2i. Reflow320.**

- At 320 px with 200% text, the diary's document, body and `main` scrollWidth are all 320, and no element extends past
  the viewport (`diary-320.json`).
- On the Search page at 320 px with 200% text, the only elements past the viewport are the add tabs inside the
  scrollable TabList, which is fine.
- At 100% text, the layouts at 390 and 1440 match 01607dd in my captures. The author's 1440 "after" shows the Search
  tab because it was clicked; the default is Recent (M1).

## Break-and-revert (one run each; every one restored with `git checkout 204f20b -- apps/web/src`)

| Break | Change | Result | Load |
|---|---|---|---|
| f1, as specified | add `lg:items-stretch` to `DESKTOP_SPLIT_CLASS` | `[F1]` **passed**. `max-h-dvh` and `overflow-y-auto` still cap the aside, so behaviour did not change; this is not a test gap. | 50.86 |
| f1b | remove `lg:[&>aside]:max-h-dvh lg:[&>aside]:overflow-y-auto` and add `lg:items-stretch` (the 01607dd behaviour) | `[F1]` **failed**: aside height 1750 > 902 | 53.34 |
| f3 | put back the 01607dd skeleton (one 210/340 px box, no `targetsLoading` box) | `[F3]` targets off **failed** (0.1104, limit 0.1); targets on passed | 52.27 |
| ask | show the Search tab's link only when `tab === 'never'` | `AskAiEntry.test.tsx` "shows the Ask AI link on the Search tab…" **failed**; `[AskAI]` **failed** (link not found) | 55.15 |
| reflow, as specified | remove `flex-wrap` from the section header (`EntryList.tsx` about :285) | `[Reflow320]` **passed**. `min-w-0`, `shrink-0` and the row wrapping still keep the header inside 320 px, so behaviour did not change. | 54.00 |
| reflowb | `EntryList.tsx` from 01607dd | `[Reflow320]` **failed**: scrollWidth 394 > 320 | 54.50 |

Tally: 6 breaks. All 4 that changed behaviour were caught. The 2 that did not change behaviour passed, as they should.

After restoring to 204f20b: `git diff` was empty, the rebuild exited 0, Vitest `AskAiEntry.test.tsx` passed, and
`[F1]`, `[F3]`, `[AskAI]` and `[Reflow320]` passed on desktop-chromium (see below).

## Commands and results

Every bash session ran
`source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4990`.
`df -h /home` showed 16 GB free. HEAD was `204f20b`, the same as `origin/Kav1n/q3f-2-food`.

**Scope:** `git diff --stat 01607dd 204f20b` shows 21 files, +1417/−245. Nothing under `apps/web/src/ui` changed.
Outside nutrition, only the note, `e2e/nutrition-layout.spec.ts` and `packages/core` `serving.ts` and its test changed.

**Checks:**

| Check | Result | Load |
|---|---|---|
| `npm run build` | exit 0 | about 50 |
| `npx prettier --check` on the changed .ts/.tsx | pass | 54.12 |
| `npm run typecheck` | exit 0 | 53.39 |
| `LINT_BASE=01607dd npm run lint:changed` | exit 0, 20 files | 52.20 |
| `npx vitest run packages/core/src/nutrition --maxWorkers=2` | 8 files, 156 tests passed | 51.54 |
| `npx vitest run apps/web/src/features/nutrition --maxWorkers=2` | 61 files, 697 tests passed, 122 s | 51.54 |
| `npm run check:bundle` | PASS, 185.92 KB (14.08 KB headroom) | about 50 |

**E2E** (`nice -n 10 npx playwright test <spec> --project=<p> --workers=1 --retries=0 --trace=off`):

| Spec | Project | Result | Load |
|---|---|---|---|
| nutrition-layout | desktop-chromium | 10 passed, 44.3 s | 54.12 |
| nutrition-layout | iphone-webkit | 6 passed, 4 skipped (desktop only), 1.7 min | 51.46 |
| nutrition-add | desktop-chromium | 3 passed, 32.3 s | 53.71 |
| nutrition-diary | desktop-chromium | 7 passed, 57.5 s | 52.32 |
| nutrition-search | desktop-chromium | 6 passed, 42.9 s | 59.59 |
| page-header | desktop-chromium | 1 passed, 14.8 s | 52.39 |
| nutrition-ask-ai | desktop-chromium | 17 passed, 1.9 min | 49.46 |
| nutrition-layout `--grep "[F1]\|[F3]\|[AskAI]\|[Reflow320]"`, after restore | desktop-chromium | 5 passed, 12.4 s | 26.82 |

**Probes and captures** (temporary specs in `e2e/visual/`, since deleted; run with
`-c e2e/visual/playwright.visual.config.ts`, `nice -n 10`, `--workers=1 --retries=0 --trace=off`; output in
`.shots/Q3F-2-recheck/`):

| Probe | Project | Result | Load |
|---|---|---|---|
| captures at 204f20b (split, CLS, search, diary 320, banner, Ask AI flow, K60) | desktop-chromium | 8 passed, 2.3 min | 51.01 |
| the same | iphone-webkit | 6 passed, 3.2 min | 56.03 |
| tips probe at 01607dd (banner, CLS at 390 with 200% text) → `01607dd/` | iphone-webkit | 1 passed, 2 skipped | 37.59 |
| the same | desktop-chromium | 2 passed, 1 skipped | 40.93 |
| tips probe at 204f20b, to confirm CLS → `204f20b/` | desktop-chromium | 2 passed, 1 skipped | 29.17 |
| Ask AI focus after Not now, 320×568 with 200% text and 390×844 with 100% text | iphone-webkit | 2 passed (measurements in M3) | 31.60 |

`.shots/Q3` was backed up before the captures (the visual teardown rewrites its `manifest.json`), restored afterwards,
and checked with `diff -r`. The author's `.shots/Q3F-2-fix/` was not touched.

## Pictures

- I compared the author's 28 PNGs in `.shots/Q3F-2-fix/` and `ask-ai/` with my captures. The split at 1440, the Search
  page at 390 (light and dark) and the Ask AI link next to Scan look the same as mine.
- `after-search-text200-dark-320.png` is a full-page capture, so the fixed tab bar is drawn in the middle of the page,
  over Ask AI. In my viewport shots (`search-text200-askai-visible-{light,dark}-320.png`) the tab bar is at the bottom
  and Ask AI is clear of it. This is an artifact of the full-page capture, not a bug.
- The tab bar labels run together at 320 px with 200% text on both tips, and `Shell.tsx` is the same as on `42f749b`
  (not counted; see Findings).
- **Kavin still has to approve the Ask AI pictures** (`.shots/Q3F-2-fix/ask-ai/` and
  `.shots/Q3F-2-recheck/search-*.png`).

## Recommended follow-ups

1. M1: show Ask AI on the Recent tab, or open the desktop pane on Search.
2. M2 and N6: rem-based skeleton heights, plus a 200% text `[F3]` case.
3. M3: scroll the focused Ask AI link into view after Not now and Back.
4. M4 and N3: cancel `main`'s `lg:pb-8` on the split route, and extend `[F1]`.
5. Tab bar labels at 320 px with 200% text (Shell, not caused by this branch).
6. N1, N2, N4, N5 and N7 when the files are next touched.
