# Q3F-1k re-check: fix round (Kav1n/q3f-1k-uikit @ 0ea7fa9)

Reviewer: Claude (Orca worker 5fa67f95), other model family from the author (Gemini, Neon).
Branch reviewed: `Kav1n/q3f-1k-uikit`, tip `0ea7fa9dd392e0b34cd0110eefa88769ac966e7e` (commits `b42a242`,
`9149810`, `0ea7fa9` on top of the reviewed `1dd26a9`). Earlier review: `docs/notes/Q3F-1k-review.md` on
`origin/Kav1n/q3f-1k-review`. Author's claims: the "Fix round" section of `docs/notes/Q3F-1k.md`. Re-check date:
2026-12-09, 03:27 to 03:49 UTC (paused), server load 33 to 48 on 8 cores.

## Verdict: none yet (paused for the VM shutdown)

The findings below are provisional. The draft verdict is FAIL (0 blocking, 2 major, 4 minor, 4 nit), to be
confirmed after the open checks in "Paused 2026-12-09 (VM shutdown)".

Rule used, as in the first review: any major finding makes the verdict FAIL; PASS WITH NITS allows only minor findings
and nits.

The two majors of the first review are fixed. Card and list-row titles are at full token size at every width and text
size measured (Card title 36 px and row title 32 px at 200% text), subtitles are smaller than titles, and /more and
/settings rows no longer break words at 320 px or 390 px with 200% text. m1 (Switch), m3 (Tabs pad), n2 (mark.svg),
n3 (contrast test now covers HC themes and the on thumb) and n4 (more behavioural unit tests) are fixed too. All static
checks are green and match the author's numbers (58/58 unit tests, 14.36 KB bundle headroom).

The fix for m2 and n1 (SegmentedControl: equal widths, all-or-nothing row/stack switch in `RadioGroup.tsx`) brings two
new majors:

- **WebKit leaves SegmentedControls in the wrong layout after a runtime text-size change.** On iphone-webkit,
  toggling the root font size between 100% and 200% on /settings/general left all six controls in a row at 200% text
  in one cycle and stacked at 100% text in another (Chromium was right in all four cycles). This is the case iPhone
  users hit when they change Dynamic Type / Safari text size with the app open.
- **The Mine "Show" filter is now always a four-row vertical stack, even at 100% text on a 390 px iPhone and in the
  1440 px desktop add panel.** It used to be one row plus one wrapped item. It pushes the saved foods (the thing the
  user came to log) about 190 px further down.

The rest are minors and nits, listed below. One fix round on `RadioGroup.tsx` (plus small Card.tsx changes) should
clear everything.

## Findings

| # | Severity | Where | Summary |
|---|---|---|---|
| R-M1 | major | `apps/web/src/ui/RadioGroup.tsx:137-201`, `:207-235` | WebKit: controls stay stacked at 100% text or stay in a row at 200% text after a runtime text-size change |
| R-M2 | major | `apps/web/src/ui/RadioGroup.tsx:159-190`, `:293` | The 4-option Mine "Show" filter is always a 4-row stack at default text (390 px and the 1440 px panel) |
| R-m1 | minor | `apps/web/src/ui/Card.tsx:145-147` | List rows wrap the trailing chevron onto its own line at 200% text (11/11 /more rows at 390 px; 7/8 settings sub-nav rows at 1440 px) |
| R-m2 | minor | `apps/web/src/ui/Card.tsx:66` (rendered on /body) | "Measurements" still breaks "Measurement / s" at 320 px with 200% text (WebKit and Chromium); iOS hyphenation of a capitalised word is unverified |
| R-m3 | minor | `e2e/body-measure.spec.ts` `[Q3-4-11]` | The rewritten test cannot catch R-m2: its hyphenation-dictionary probe uses a capitalised word, so the mid-word check never runs |
| R-m4 | minor | `apps/web/src/ui/Tabs.tsx:20-38` (pre-existing) | Chromium, 390 px, 200% text: clicking "Quick" leaves the tab fully off-screen (scroll stays 0 of 374) |
| R-n1 | nit | `apps/web/src/ui/Card.tsx:161` | `hyphens-auto` on row subtitles hyphenates lowercase words at 100% text ("col-lars", "stor-age", "sum-mary") |
| R-n2 | nit | `apps/web/src/ui/components.test.tsx` ("sizes EnergyRing in rem…") | The `h-full`/`w-full` assertions were replaced by role/label checks; the title no longer describes what is tested |
| R-n3 | nit | `apps/web/src/ui/components.test.tsx` (SearchInput) | The `group-data-[empty]:hidden` check was dropped; the clear button's hidden-when-empty state is untested |
| R-n4 | nit | `e2e/settings-general.spec.ts` (Switch mid-word check) | "2 or more rects on the first line means a hyphenated break" is an unverified heuristic |

### R-M1 (major): WebKit keeps the wrong SegmentedControl layout after a runtime text-size change

- **Where:** `apps/web/src/ui/RadioGroup.tsx:137-201` (`evaluateLayout`, `useCallback` with deps
  `[options.length, stacked]`) and `:207-235` (the ResizeObserver and `window` `resize` listener, re-created in a
  `useEffect`, so after paint).
- **Measured (temp spec, iphone-webkit, 390×844):** the root font size was toggled 100% → 200% → 100% four times on
  /settings/general (six controls) and on the Quick add panel. Each cycle was read right away and again after 1 s
  (`R` = row, `S` = stack, one letter per control):

  | Page | Engine | Readings (load, then `200%:now/1 s` and `100%:now/1 s` per cycle) |
  |---|---|---|
  | /settings/general | iphone-webkit | `load RRRRRR`, `200% RRRRRR/SSSSSS`, `100% SSSSSS/RRRRRR`, **`200% RRRRRR/RRRRRR`**, `100% RRRRRR/RRRRRR`, `200% RRRRRR/SSSSSS`, **`100% SSSSSS/SSSSSS`**, `200% SSSSSS/SSSSSS`, **`100% SSSSSS/SSSSSS`** |
  | /settings/general | desktop-chromium | right in all four cycles (`SSSSSS/SSSSSS` at 200%, `RRRRRR/RRRRRR` at 100%) |
  | Quick add mode | both | right in all four cycles |

  The bold readings are wrong: in cycle 2 the controls stay in a row at 200% text (the state Q3-1-2 was about), and
  from cycle 3 on they stay stacked at 100% text. The capture run also left the Quick add mode control stacked at
  390 px with 100% text on WebKit once (`.shots/Q3F-1k-recheck/add-quick-390-100-light-webkit.png`).
- **Why it matters:** iPhone users change the text size (Settings → Display → Text Size, or Safari's page zoom) while
  the PWA is open, and the app is iPhone-first. A stuck stack makes settings two to three times taller than needed; a
  stuck row brings back the clipped labels Q3-1-2 fixed. It is also not deterministic, so it is hard to report.
- **Likely cause (not proven):** each `stacked` change makes a new `evaluateLayout`, but the observer that calls it is
  only swapped in the passive effect after paint. A ResizeObserver callback delivered in between runs the old closure
  with the old `stacked` value, takes the wrong branch, and does nothing; nothing calls it again because no size
  changes afterwards. The row branch also never un-stacks, and the stack branch only un-stacks on a size or font
  change it actually sees.
- **Suggested fix:** keep `stacked` in a ref (`stackedRef.current`) and make `evaluateLayout` stable (`useCallback`
  with `[options.length]`), set up the observer once in `useLayoutEffect`, and re-run `evaluateLayout` in a
  `requestAnimationFrame` after a layout switch. Simpler and sturdier: let CSS decide with a container query on the
  parent (row when the container is at least N `em` wide) and drop the measuring. Add an iphone-webkit E2E that
  toggles the root font size 100 → 200 → 100 → 200 → 100 on /settings/general and asserts `data-layout` (or the grid
  columns) of every control after each step.

### R-M2 (major): the Mine "Show" filter is always a four-row stack

- **Where:** `apps/web/src/ui/RadioGroup.tsx:159-190` (row needs `options.length × widest item`) and `:293`
  (`auto-cols-fr` row, or `grid-cols-1` stack, nothing in between). Used by the add sheet's Mine tab.
- **Measured:** "All / Custom foods / Recipes / Saved meals" stacks into four full-width rows (about 192 px tall) at
  100% text at 390 px on both engines and in the 1440 px desktop add panel
  (`.shots/Q3F-1k-recheck/add-mine-390-100-light-chromium.png`, `add-mine-1440-200-light-chromium.png`, and the
  author's own `add-mine-1440-dark.png` and `add-mine-390-dark.png` in `.shots/Q3F-1k-fix/`). At `1dd26a9` it was one
  row of three plus "Saved meals" on a second row
  (`.shots/Q3F-1k-review/food-day-add-mine__loaded-dark__1440.first.png`), which the first review called m2.
- **Why it matters:** this is the screen for logging saved foods, one of the most used flows. The list now starts
  about 190 px lower, below the fold of the panel on a phone, and the filter looks like a menu rather than a
  filter. Kavin's rule is to keep key actions where users look; this moves them down. The m2 fix was meant to remove
  a lonely wrapped item, not to make the control four times taller.
- **Suggested fix:** add a middle tier: if the row does not fit, try two columns (`grid-cols-2`, 2×2 for four options)
  before one column, or let the row size each segment to its content when equal widths do not fit. Shorter labels
  ("Foods", "Meals") would also make the row fit at 390 px. Extend `[Q3-2-21]` to assert the Mine filter is at most
  two rows high at 390 px and at 1440 px with 100% text.

### R-m1 (minor): list-row chevrons drop to their own line at 200% text

- **Where:** `apps/web/src/ui/Card.tsx:145` (`flex-wrap` on the row) with `:147` (left block
  `flex-[1_1_8.5rem]`, which is 272 px at 200% text).
- **Measured:** at 390 px with 200% text the chevron sits alone on a second line under the title on 11 of 11 /more rows,
  in both engines (`.shots/Q3F-1k-recheck/more-390-200-light-webkit.png`), and on 7 of 8 settings sub-nav rows at
  1440 px with 200% text (`settings-general-1440-200-light-chromium.png`) and the "Targets & goals" row at 390 px. At
  `1dd26a9` the chevron sat inline and centred (`k37-sw-offline/.shots/Q3F-1k/shell/more__text200-dark__390.png`).
- **Why it matters:** the rows get one line taller each (11 rows on /more), and a chevron under the text no longer
  reads as "this row opens a page".
- **Suggested fix:** do not let the trailing block wrap when it is only a chevron (keep `flex-nowrap` and
  `flex-1 min-w-0` on the left block); allow wrapping only when trailing text exists, or use a much smaller flex basis.

### R-m2 (minor): "Measurements" still breaks mid-word at 320 px with 200% text

- **Where:** the Card title at `apps/web/src/ui/Card.tsx:66` (`hyphens-auto break-words`), on /body.
- **Measured:** the heading box is 230 px wide; the word is 235.2 px in WebKit and 234.4 px in Chromium, so it breaks
  as "Measurement / s" with no hyphen (`.shots/Q3F-1k-recheck/body-320-200-light-webkit.png`). At 390 px it fits. The
  author reports the same and expects iPhone Safari to hyphenate it. That is unverified: browsers commonly skip
  capitalised words when hyphenating, and I found no Apple documentation either way. It needs the real-iPhone check.
- **Why it matters:** a two-letter orphan in a card title at the largest text size, on the one title the audit named.
- **Suggested fix:** any of: a soft hyphen in the title (`Measure&shy;ments`), a shorter title ("Measures" or "Sizes"),
  or 8 px card padding below 360 px (the word needs only 5 px more).

### R-m3 (minor): the rewritten `[Q3-4-11]` test cannot catch R-m2

- **Where:** `e2e/body-measure.spec.ts:189-270`. It probes the engine's dictionary with the word "Measurements"
  (`:241`) and sets `engineHasHyphenDict` when `hyphens:auto` changes the first line width (`:250`). It only asserts
  no unhyphenated break when that probe is true (`:257`).
- **Why it matters:** the probe word is capitalised, so no engine I ran hyphenates it, the probe is always false, and
  the mid-word assertion never runs. The test passes while the screen shows "Measurement / s". It now only fails on
  `1dd26a9` through its font-size check.
- **Suggested fix:** probe with a lowercase word ("measurements"), and assert the heading's last line holds more than
  two characters (or no single-word mid-break) whether or not a dictionary exists, once R-m2 is fixed.

### R-m4 (minor, pre-existing): Chromium leaves the "Quick" tab off-screen at 390 px with 200% text

- **Where:** `apps/web/src/ui/Tabs.tsx:20-38` (`scrollSelectedTabIntoView`); only `pad` changed in this round.
- **Measured:** desktop-chromium at 390×844 with 200% text: after clicking "Quick" the tab is at left 577 px, right
  edge −374 px past the list, scroll 0 of 374, with and without reduced motion. The Quick panel autofocuses its
  Calories input. WebKit scrolls it into view correctly at 100% and 200%, and every other tab passes in both engines.
- **Why it matters:** the selected tab is invisible. The fade padding fix (m3) is otherwise met.
- **Suggested fix:** separate follow-up: run the scroll after the panel's autofocus (for example in a
  `requestAnimationFrame` after selection) or scroll on `selectionchange` instead of on focus. Not needed for this
  merge.

### Nits

- **R-n1** (`apps/web/src/ui/Card.tsx:161`): `hyphens-auto` on row subtitles hyphenates ordinary lowercase words at
  100% text where nothing overflows: "col-lars", "stor-age", "sum-mary", "pregnancy", "persistence" in the desktop
  settings sub-nav at 1440 px. iPhone Safari has a dictionary and will do the same. Keep `hyphens-auto` on titles and
  rely on `break-words` (overflow only) for subtitles, or apply hyphens only below `sm`.
- **R-n2** (`apps/web/src/ui/components.test.tsx:831`): the title says the EnergyRing is sized in rem so it scales, but
  the size assertions were replaced by role and `aria-label` checks. Assert the computed size at two root font sizes, or
  rename the test.
- **R-n3** (`apps/web/src/ui/components.test.tsx:851`): the test now types and clears, which is better, but the
  `group-data-[empty]:hidden` check was removed, so nothing asserts the clear button is hidden when the field is empty.
- **R-n4** (`e2e/settings-general.spec.ts:396-400`): the Switch mid-word check treats two or more rects on a word's
  first line as a hyphenated break. That holds in the runs I saw but is not documented behaviour; a comment or a
  check on the rendered hyphen would make it sturdier.

### Observations outside the diff (not counted)

- Quick add mode at 390 px with 200% text: ArrowDown selects "Multi-Add" with focus kept; the next arrow selects "Quick
  Add" and focus is lost (`document.activeElement` is the body), in both engines. The panel probably remounts. Not
  checked against `1dd26a9`.
- Arrow keys in the add-sheet tab list stop at "Quick" because its panel autofocuses the Calories input.
- Desktop sidebar at 1440 px with 200% text clips "Settings" and the "Local only" pill
  (`today-1440-200-light-chromium.png`).
- The "Finish setting up targets" banner on Today at 390 px with 200% text sets one word per line
  (`apps/web/src/features/targets/TodayCards.tsx`), and the "Log weigh-in" button breaks as "weigh- / in"
  (`features/body`). Both are feature code, not the UI kit.
- In dark mode the "+ Measure" icon on /body has low contrast (seen in the 320 px shots; not measured).


## Paused 2026-12-09 (VM shutdown)

**Step I was on:** the targeted E2E runs (one spec per command, `nice -n 10`, `--workers=1`, `--retries=0`,
`E2E_PORT=4970`), before the break-and-revert. I stopped my own run of `e2e/ui-refresh-training.spec.ts`
(iphone-webkit) at 03:49 UTC. No source file was reverted at that point; `git status` was clean, HEAD `0ea7fa9`,
`test-results` removed, temp specs deleted.

**Checks done (all on `0ea7fa9`):**

| Command | Result | Load (1m) |
|---|---|---|
| `nice -n 10 npm run build` | pass | 33.9 |
| `npx prettier --check` on the 11 changed non-svg files | pass | 33.12 |
| `npm run typecheck` | exit 0 | 33.12 |
| `LINT_BASE=1dd26a9 npm run lint:changed` | exit 0 (10 files) | 36.77 |
| `nice -n 10 npx vitest run --maxWorkers=2 src/ui` (apps/web) | 8 files, 58/58 passed | 40.60 |
| `npm run check:bundle` | pass, 14.36 KB headroom | 40.27 |
| Temp capture and measuring specs (deleted), iphone-webkit and desktop-chromium | pass; 42 PNGs in `.shots/Q3F-1k-recheck/` | 40 to 46 |
| `e2e/shell.spec.ts` iphone-webkit | 21/21 passed (3.9m) | 47.37 |
| `e2e/settings-general.spec.ts` iphone-webkit | 5/5 passed (1.6m) | 43.57 |

Added lines over 120 characters: 21 code lines (Prettier-accepted class strings, test titles, template literals) and
36 prose lines in `Q3F-1k.md`; informational only.

**Checks still open:**

1. E2E, one spec each: `ui-refresh-training` (iphone-webkit); `body-measure`, `nutrition-add`, `page-header`,
   `progress-overview` (desktop-chromium).
2. Break-and-revert, one at a time, restoring after each: `Tabs.tsx` from `1dd26a9` with `vitest Tabs.test.tsx`;
   `Card.tsx` from `1dd26a9`, build, `shell --grep Q3-1-5` and `body-measure --grep Q3-4-11`; `RadioGroup.tsx` from
   `1dd26a9`, build, `nutrition-add --grep Q3-2-21`; then a final build at `0ea7fa9` and the three grep tests again.
   The script is `rc-chain.sh` in my scratch folder (`brain/a5f388ec-…/scratch/`); skip its first steps.
3. Final counts, verdict and the 2a to 2f summary.

**First after the restart:** check `git status` is clean and HEAD is `0ea7fa9` on the source files (if not,
`git checkout 0ea7fa9 -- apps/web/src/ui/{Card,RadioGroup,Tabs}.tsx`), run `nice -n 10 npm run build`, then open
check 1.
