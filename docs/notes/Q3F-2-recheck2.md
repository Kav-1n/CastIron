# Q3F-2 re-check 2: fix round 2 on the food UX fixes

- **Reviewed:** branch `Kav1n/q3f-2-food`, tip `8eb1095f8cb9381645cb5f762b04b82b8532e373` (4 commits on `204f20b`:
  `9301936` pause checkpoint, `62d5aa2` fix, `465b71a` tests, `8eb1095` note). The author's claims are in the "Fix
  round 2" section of `docs/notes/Q3F-2.md`. Reviewer: Claude Opus (the other model family).
- **Previous re-check:** PASS WITH NITS (blocking 0, major 0, minor 4, nit 7),
  `db7c83c:docs/notes/Q3F-2-recheck.md`. The author fixed M1–M4, N1–N4 and N6. N5 and N7 wait for batch 16, as
  agreed.
- **Re-check branch:** `Kav1n/q3f-2-recheck2`, created at `8eb1095`. This note is its only change.
- **Date:** 2026-12-09, 05:08 to 05:40 UTC, on google-cloud-orca-server. Load average 20 to 52, usually 25 to 35.

## Verdict: PASS WITH NITS (blocking 0, major 0, minor 2, nit 6)

All four minors from the last re-check are fixed in the cases the author tested, and Kavin's new units rule holds:

- Ask AI is now one click away on every Add tab, on the desktop pane and on the phone.
- CLS at 390×844 with 200% text dropped from 0.13–0.14 to 0.0035.
- The desktop aside stays at top 0 at the bottom of the page.
- No number is split from its unit at 320 px with 200% text, even with 4- and 5-digit values.

Four of the five breaks made a guard fail. The M2 break did not (details below). The branch merges cleanly with
`origin/Kav1n/q3f-1-shell`. The merged build passes `[F1]` and `[AskAI]`.

Neither minor blocks the batch-15 merge. Both have small fixes for a follow-up:

1. **M3 still fails on a cold load.** At 320×568 with 200% text on WebKit, the first Ask AI → Not now of a session,
   started by loading `/add?tab=search` directly, left the focused link off screen in 2 of 3 runs. The link was at
   −73 px, with the page at its bottom. It stayed there for the full 1.5 s sampled. Every later return in the same
   session was centred. The `[AskAI]` test reaches Search from the diary by a client-side navigation, so it never
   covers this path.
2. **The Back button still says "Back to Quick add".** Since M1, Back returns to the tab that opened Ask your AI
   (Recent, Search …), so the accessible name is now wrong on every tab except Quick.

## Findings

| # | Sev | Where | What, why it matters | Fix |
|---|---|---|---|---|
| m1 | minor | `apps/web/src/features/nutrition/add/AddFoodPage.tsx:644-663`; `e2e/nutrition-layout.spec.ts:719-805` | At 320×568 with 200% text (iphone-webkit), I loaded `/food/<day>/add?tab=search` cold, tapped Ask AI, then Not now. In 2 of 3 runs, focus landed on "Ask AI about a meal photo" while the page stayed at scrollY 620 (its bottom, docH 1188). The link sat at −73 to −23 px, the same numbers as before the fix, for the whole 1.5 s I sampled (runs 1 and 3, loads 31 and 23). In run 2 it moved to scrollY 288 within 10 ms. All 9 later returns in the same sessions were on screen (Recent Not now, Search Back, Recent Back: link at 259–309 px, tab bar at 468). So the two-rAF `scrollIntoView` sometimes does not run, or something undoes it. A likely cause, not verified: the effect's cleanup cancels both frames when `focusAskAi` or `stateKey` changes before they fire. The synchronous `focus()` has already run, but the scroll is cancelled. Removing `scrollIntoView` makes `[AskAI]` fail at −73, so the guard catches the warm path but not this cold one. | Call `link.scrollIntoView({ block: 'center' })` straight after the first `focus()` as well as in the rAF. Or scroll from a `ref` callback or `useLayoutEffect` that a state change cannot cancel. Add a cold-load case to `[AskAI]`: `page.goto('/food/<day>/add?tab=search')` with 200% text set by an init script, then Ask AI, Not now, then check the box after about 500 ms, not after 3 rAFs. |
| m2 | minor | `apps/web/src/features/nutrition/ask-ai/AskAiPage.tsx:124`, `ask-ai/copy.ts:16` | The header back button keeps the static name `BACK_LABEL = 'Back to Quick add'`, but `goBackToAdd` now returns to `returnTab` (`AskAiPage.tsx:100-111`). From Recent, a screen-reader user hears "Back to Quick add" and lands on Recent. That breaks WCAG 2.4.6 (labels describe purpose) and Kavin's rule to keep back links clear. On desktop, the pane opens on Recent, so most users get the wrong label. | Build the label from `returnTab`, for example "Back to Recent" or "Back to Add food", and update the unit tests at `AskAiPage.test.tsx:1083-1120`. |
| n1 | nit | `e2e/nutrition-layout.spec.ts:694-699` and `:768-773`; `AskAiPage.test.tsx:1335-1365` | Back with a non-Quick return tab is not tested anywhere. Both `[AskAI]` branches click Not now whenever the privacy notice shows, which it always does in a fresh session. The `else` branch clicks a button named "Back to Add food", which does not exist, so it would fail if it ever ran. The M1 unit test covers Not now for all five tabs, but Back only for the no-state → Quick case. My probe checked it by hand: after Continue, Back returns to Search and to Recent with focus on the link, at 320 and 390. | Accept the notice (Continue) in one case, then click the real Back button and assert the tab and the focus. |
| n2 | nit | `diary/DiaryPage.tsx:271-286`; `e2e/nutrition-layout.spec.ts:435` | `[F3]` at 200% text does not guard the rem skeleton heights. With the 204f20b px heights put back, both 200% cases still passed. CLS stays low because `bodyLoading` keeps the whole body on the skeleton until targets, the day row and the week have all loaded, so nothing visible can move. The rem heights are harmless but untested. | Either keep the rem heights and drop the claim that `[F3]` guards them, or add a check that the skeleton height is within, say, 15% of the loaded card at 200% text. |
| n3 | nit | `diary/DiaryPage.tsx:156`, `:271` | The entry list now waits for the week query as well (`bodyLoading = targetsLoading \|\| dayRow === undefined \|\| weekLoading`). On 204f20b the rows appeared about 300 ms before the summary. Now they appear in the same frame. Time to the first entry row at 390×844 (fresh context, includes seeding, desktop-chromium): 204f20b 4.3–5.1 s; 8eb1095 4.3–6.1 s (run 1) and 4.8–5.4 s (run 2), at loads 23–43. The difference is within the noise, so there is no measurable cost on this dataset. A slow week query on a large history would hold back the list, though. | Fine as built. If week loading gets slow, give the strip its own fixed-height skeleton and drop `weekLoading` from `bodyLoading`. |
| n4 | nit | `components/MacroSummary.tsx:92`, `:142`; `diary/WeekStrip.tsx:119`, `:124`; `format.ts:29` | There are two unit mechanisms. `NoBreakUnits` keeps ASCII spaces in nowrap spans, as the note says. `keepUnit` and `keepUnitsInText` put U+00A0 into the MeterBar text and value text, the "/ 2,200 kcal" label and the week-strip summary and cells. Copy-paste and accessible names there get NBSP; screen readers read it as a space. `UNIT_TOKEN_RE` has no `\b` before `[PCF] `, so "XYZP 5 g" would glue the P to the number (cosmetic). | Pick one approach (nowrap spans are the cleaner one) and add `\b` before `[PCF]`. |
| n5 | nit | `add/AddFoodPage.tsx:1049-1070` (`LINK_BUTTON_CLASSES`) against `:88` (`SEARCH_ASK_AI_LINK_CLASSES`) | On Quick, Ask AI is an outlined neutral button with no icon (`pane-quick-*-1440.png`, `phone-add-quick-light-390.png`). On the other four tabs it is a soft purple button with the sparkle icon. The same action looks different by tab. | Use the soft style with the sparkle on Quick too, or say in the note why Quick differs. |
| n6 | nit | `e2e/nutrition-layout.spec.ts:807-911` (`[Reflow320]`) | The units E2E checks each text node on its own, so a split across two elements would pass. It seeds two short entries in Sections mode only. My cross-node scan found no split in Sections, Timeline or targets off, with 3,000 g and 2,153 g entries and an 11,370 kcal row. So the code is fine, but the guard is narrow. | Join the text nodes per row before matching, and add one long-value entry and the Timeline mode. |

Not counted (they are the same on 204f20b, in files this round does not own):

- At 320 px with 200% text, the "Remaining" and "Consumed" segments overflow their 82 px buttons (scrollWidth 108 and
  109, in both trees; `SegmentedControl`, ui).
- A 5-digit EnergyRing number ("19,251") is wider than the ring and overlaps its arc (also on 204f20b; ui `EnergyRing`,
  related to uikit `[Q3-2-3]`).
- The tab bar labels run together at 320 px with 200% text (`Shell.tsx`, already known).
- "Quick Add" wraps to two lines in the Quick mode segmented control at the 1440 pane and at 390.

## Answers to 2a–2f

**2a — M1, one Ask AI link per tab.** Fixed.

- **Link count per tab.** Visible links counted per tab (`pane-1440.json`, `phone-add-390.json`): Search, Recent,
  Frequent and Mine have exactly one each, beside Scan (104×44 px). Quick has only its mode-row link (80×44,
  `modeRow: true`). The same holds at 1440 and at 390.
- **Default and href.** The desktop pane opens on Recent with Ask AI already visible, so it is one click away. The href
  keeps the meal: `/food/2026-12-06/ask-ai?section=…103`.
- **Return tab.** `askAiReturnTab` is the tab. From Recent, Not now returns to `…&tab=recent` with focus on the link.
  After a reload on Ask your AI, Not now still returns to Recent with focus, because TanStack keeps `history.state`.
- **Fallbacks.** A deep link with no state falls back to Quick, which has its own link, with focus there. An unknown
  tab falls back to Search. Both are sensible, because AddFoodPage is the only way into `/ask-ai`.
- **Targets and layout.** All targets are at least 44 px, and Scan and Ask AI are soft buttons with no second primary
  action. At 1024 the row is 44 px high with items 94 and 104 px wide. At 320 with 200% text, Scan and Ask AI stack
  without overflow (`[AskAI]` checks 0 px overflow). The phone row moved Scan and Ask AI under the search box, which
  costs about 100 px of the Recent list on a 390 screen. That is acceptable for the gain.

**2b — M3, focus on screen.** Partly fixed (finding m1).

- **Warm path.** At 320×568 with 200% text on WebKit, focus is on screen after every warm return: Search Back, Recent
  Not now and Recent Back, all at scrollY 288, with the link at 259–309 above the tab bar at 468.
- **Cold load.** The cold-load Search + Not now case failed in 2 of 3 runs.
- **Effect scope.** The rAF/`scrollIntoView` effect runs only with `focusAskAi`. A normal visit leaves focus in the
  search input at scrollY 0.
- **390, 100% text.** No jump: scrollY 0 and the link at 239–283 in all four cases, sampled for 1.5 s.

**2c — M2/N6, CLS.** Fixed.

| CLS at 390×844, Chromium (fresh context) | 204f20b | 8eb1095 run 1 | 8eb1095 run 2 |
|---|---|---|---|
| 100% text, targets off | 0.002 | 0.0018 | 0.0018 |
| 100% text, targets on | 0.078 | 0.0018 | 0.0018 |
| 200% text, targets off | 0.142 | 0.0035 | 0.0035 |
| 200% text, targets on | 0.132 | 0.0035 | 0.0035 |

- **WebKit.** There is no layout-shift API, so I used a proxy: I tracked the first section heading or entry row at 390
  with 200% text. It first appeared at y 1988 and moved once by 29 px to 1959 within 17 ms. That is far below the
  844 px fold, so no visible shift.
- **Delay.** `bodyLoading` holds back the list until the week loads (n3), with no measurable cost here.
- **CompletenessPill.** The pill is 248×44 px with 28 px text on one line (`nowrap`, no overflow). On 204f20b it was
  268×88 px, two lines.

**2d — M4/N3, desktop bottom.** Fixed.

- **Aside position.** At the bottom of the page, at 1440×900 and 1024×700 and on a short day (only breakfast), `aside`
  is at top 0, bottom = innerHeight. Its scroll region has no overflow (sh = ch), so there is no second scrollbar.
- **Main and divider.** `main` has sh = ch (no inner scroll). The primary column runs the full document height with
  its 1 px divider.
- **Bottom content.** The last element (Water's last row) ends 73 px above the viewport bottom at both widths, so
  nothing is hidden.
- **Fit with Q3F-1.** `main` keeps `lg:pb-8` (32 px) as in Q3F-1's Shell `3d17c4b`, and the split cancels it with
  `lg:-mb-8`. `[F1]` passes on the merged tree.

**2e — Units rule.** Holds; it is the strongest part of this round.

- **Probe setup.** At 320×568 with 200% text on iphone-webkit, I seeded entries of 3,000 g oats (11,370 kcal) and a
  2,153 g long-name food. I scanned every number+unit token across text nodes, outside `.sr-only`.
- **Splits.** 55 tokens in Sections, 55 in Timeline and the targets-off totals line: none splits between number and
  unit. The scan's one hit, "619,251kcal", is the EnergyRing number running into its stacked label, which is stacked
  by design.
- **Overflow.** Nothing goes past 320 px.
- **Before and after.** On 204f20b, "1,279 / 165 g" broke as "165" / "g" (`204f20b/summary-top-long-320.png`); now
  "165 g" stays together (`summary-top-long-320.png`).
- **Water.** The water amounts ("1,000 ml of 2,500 ml", "500 ml · 8:00 AM") also stayed whole at 320.
- **Unit tests.** `format.test.ts` and `summary.test.tsx` fail when the helpers lose their nowrap/NBSP, and
  `[Reflow320]` fails too, though its coverage is narrow (n6).

**2f — Comments and K60.**

- **N1.** The `serving.ts` change is a comment only: the 30 ml FDA labelling value against `flOzToMl` for density.
- **N2.** The `AddFoodPage.tsx:640-641` comment now names Not now, Back and the return tab.
- **N4.** `[K60]` asserts the h1's accessible name with the clock pinned; it passed in both projects.

## Break-and-revert (one run each; tree restored with `git checkout 8eb1095 -- apps/web/src` and rebuilt after each)

| Break | Guard | Result | Load |
|---|---|---|---|
| M1: `tab !== 'quick'` → `tab === 'search'` at `AddFoodPage.tsx:948` | `AskAiEntry.test.tsx` | **failed** ("shows one Ask AI link on Recent, Frequent and Mine …"), 1 of 8 | 49.41 |
|  | `[AskAI]` desktop-chromium | **failed** at `:689` (Recent has no Ask AI link) | 45.80 |
| M3: remove `link.scrollIntoView({ block: 'center' })` | `[AskAI]` iphone-webkit | **failed** at `:800`, link top −73 | 52.02 |
| M2: 204f20b px skeleton heights | `[F3]` 200% (2 tests) desktop-chromium | **passed**, not caught (n2) | 49.90 |
| M2 stronger: px heights + `bodyLoading = targetsLoading` | `[F3]` 200% | failed, but on a page crash (`Cannot read properties of undefined (reading 'nutrients')`), not on CLS, so it proves nothing about the heights | 45.50 |
| M4: remove `lg:-mb-8` | `[F1]` desktop-chromium | **failed**: "1440px: aside top stays at 0 at page bottom (M4)", top −32 | 51.02 |
| Units: `keepUnit` and `keepUnitsInText` return the text unchanged, `splitUnitTokens` returns one breakable run | `format.test.ts` and `summary.test.tsx` | **failed**, 2 of 22 | 49.58 |
|  | `[Reflow320]` iphone-webkit | **failed** at `:911`, 7 split tokens | 49.67 |
| Restored | the three Vitest files | 30 of 30 passed; `git diff` empty; rebuilt | 47.95 |

Tally: 4 of 5 breaks caught as specified, and all 7 guard runs on those 4 failed as expected. The M2 break was not
caught (n2).

## Batch-15 fit (step 6)

- **Q3F-1 shell.** On a temporary local branch `tmp/q3f2rc2-merge-shell` (never pushed, deleted), I merged
  `origin/Kav1n/q3f-1-shell` (`3d17c4bc8a9e`). Result: no conflicts (ort, 34 files from the shell side), merge commit
  `0494c84`, `npm run build` exit 0. `[F1]` and `[AskAI]` on desktop-chromium: 2 passed (9.9 s, load 24.35). I then
  switched back to `Kav1n/q3f-2-recheck2` at `8eb1095` and rebuilt.
- **Q3F-1k uikit.** `git merge-tree` against `origin/Kav1n/q3f-1k-uikit` at `0ea7fa9dd392` (merge base `c34b9f5`)
  gives 2 content conflicts, both in test files. Neither comes from fix round 2; they come from the earlier Q3F-2
  commits `3f53eda` and `916ee17`:
  - `e2e/nutrition-add.spec.ts`: this branch adds the `[Q3-2-9][Q3-2-17]` test where uikit adds the `[Q3-2-12]` and
    `[Q3-2-14]` tests.
  - `e2e/nutrition-diary.spec.ts`: this branch adds the `[Q3-2-1][Q3-2-2][Q3-2-4][Q3-2-7][Q3-2-10]` phone-geometry
    test, and uikit adds the `[Q3-2-3]` EnergyRing rem test. The hunks interleave.
  - Resolution: keep both whole test blocks one after the other, with no logic change.

## Checks (all at `8eb1095`)

| Command | Result | Load |
|---|---|---|
| `npm run build` | exit 0 | — |
| `git diff --name-only 204f20b..8eb1095` | the 16 files the note lists (+607/−240); nothing under `ui/`, no `Shell.tsx` | — |
| grep of added lines for `test.only`, `console.log`, `debugger`, `TODO`, `FIXME` | none | — |
| `npx prettier --check` (changed ts/tsx) | pass | 35.37 |
| added lines over 120 characters | 5, all Tailwind class strings | — |
| `npm run typecheck` | exit 0 | 36.70 |
| `LINT_BASE=204f20b… npm run lint:changed` | exit 0, 15 files | 35.24 |
| `vitest run` packages/core nutrition | 8 files, 156 passed | 35.24 |
| `vitest run --maxWorkers=2 src/features/nutrition` (web) | 61 files, 698 passed (86 s) | 35.94 |
| `npm run check:bundle` | PASS, 14.36 KB headroom | 32.01 |

## E2E (`nice -n 10 timeout 900 … --workers=1 --retries=0 --trace=off`, one spec and project per run)

| Spec | Project | Result | Load |
|---|---|---|---|
| `nutrition-layout` | desktop-chromium | 12 passed (20.2 s) | 32.01 |
| `nutrition-layout` | iphone-webkit | 6 passed (13.8 s) | 26.98 |
| `nutrition-add` | desktop-chromium | 3 passed (10.6 s) | 22.83 |
| `nutrition-diary` | desktop-chromium | 7 passed (27.3 s) | 21.05 |
| `nutrition-search` | desktop-chromium | 6 passed (24.6 s) | 19.75 |
| `nutrition-ask-ai` | desktop-chromium | 17 passed (57.2 s) | 22.14 |
| `page-header` | desktop-chromium | 1 passed (7.1 s) | 23.14 |
| `page-header-stable` | desktop-chromium | 2 passed (7.0 s) | 24.69 |
| `journeys/food-logging` | desktop-chromium | 1 passed (15.7 s) | 25.54 |
| `security/privacy-and-ask-ai` | desktop-chromium | 2 passed (21.8 s) | 24.54 |

**Probe** (temporary `e2e/visual/zz-q3f2-rc2.visual.ts` under the visual config, deleted; `.shots/Q3` restored from a
backup and checked with `diff -r`):

| Run | Result | Load |
|---|---|---|
| desktop-chromium, all | 3 passed, 5 skipped (phone-only); pane counts re-run after fixing the probe's `aside` selector: 1 passed | 24.83 / 43.02 |
| iphone-webkit, all | 3 passed, 2 failed (probe used a wrong Back name), 3 skipped; re-run fixed: 3 passed | 27.85 / 30.83 |
| 204f20b tree: CLS/first row (chromium), summary viewport (webkit) | 1 passed, 1 passed | 34.35 / 28.14 |
| 8eb1095: focus + summary (webkit), CLS (chromium) | 3 passed, 1 passed | 28.27 / 23.75 |
| 8eb1095: focus 320 third run (webkit) | 1 passed (records m1) | 22.71 |

## Pictures

**The author's set (`.shots/Q3F-2-fix2/`, 12 after, 8 before).** It matches the claims:

- `after-diary-recent-*-1440` shows Ask AI beside Scan on the Recent pane. Before, there was none.
- `after-diary-bottom-*-1440` shows "Add to Dinner" flush at the top, a full-height divider and Water in full. Before,
  the header was clipped and a blank strip showed.
- `after-not-now-text200-*-320` shows the focused Ask AI on screen. Before, the page was at the bottom. This is the
  warm path; the cold path is m1.
- `after-diary-macros-text200-*-320` shows "80 g ·", "P 11 g ·", "C 54 g ·", "F 5.2 g" and "303 kcal", each whole.
- `after-add-recent-*-390` shows Scan and Ask AI under the search box.
- `after-diary-search-dark-1440` is fine.
- The tab bar overlap at 320 is the known Shell issue.

**Mine (`.shots/Q3F-2-recheck2/`):**

- `pane-frequent-{light,dark}-1440.png`, `pane-quick-{light,dark}-1440.png`: one Ask AI per tab; the Quick style
  differs (n5).
- `phone-add-quick-light-390.png`: Quick has only the mode-row link.
- `diary-units-text200-{light,dark}-320(.full).png`, `diary-units-summary-*`, `diary-units-longrow-*`,
  `diary-units-targets-off-text200-light-320.png`, `summary-top-*-320.png`, `summary-toggle-*-320.png`, with the same
  for 204f20b under `204f20b/`.
- `bottom-light-1024.png`, `bottom-short-light-1024.png`: the aside at top 0, a full divider and Water visible.
- `cls-390-text200-on.png`, `focus-after-back-*`.
- JSON: `pane-1440`, `phone-add-390`, `bottom`, `cls-390`, `focus-320`, `focus-390`, `units-320`, `summary-320`,
  `webkit-layout-390-text200`.

## Recommended follow-ups

1. m1: make the scroll-into-view survive a state change, and add a cold-load case to `[AskAI]`.
2. m2: name the Back button after the return tab.
3. n1, n2, n6: test Back with a return tab, make `[F3]` or a unit test guard the skeleton heights, and widen
   `[Reflow320]`.
4. n4, n5: one unit mechanism, and one Ask AI style.
5. For uikit or batch 16: the Remaining/Consumed overflow and the EnergyRing number at 320 with 200% text.
