# Q3F-1k review: UI-kit fixes (Kav1n/q3f-1k-uikit @ 1dd26a9)

Reviewer: Claude (Orca worker 5fa67f95), other model family from the author (Gemini, Neon).
Branch reviewed: `Kav1n/q3f-1k-uikit`, tip `1dd26a9b5a519943ed4b69fb58e0839d06e99cf9`, 6 commits on `c21c65c`.
Audits: `c21c65c:docs/qa/Q3-1.md`, `b6e168d:docs/qa/Q3-2.md`, `01e061c:docs/qa/Q3-4.md`. Author's note:
`docs/notes/Q3F-1k.md`. Review date: 2026-12-09, 01:09 to about 02:30 UTC, server load 30 to 45 on 8 cores.

## Verdict (final): FAIL (0 blocking, 2 major, 3 minor, 5 nit)

The break-and-revert is done and changes nothing in the counts: every reverted fix made its unit test and its E2E
tests fail, and every restored fix passed again (4/4 unit, 7/7 E2E each way). No test survives its revert, so no
finding is added for a weak test.

Rule used: any major finding makes the verdict FAIL; PASS WITH NITS allows only minor findings and nits.

Eleven of the thirteen items are fixed well: the SegmentedControl (Q3-1-2, Q3-4-3, Q3-2-21), the Switch thumb
(Q3-1-11), the Tabs scroll and fades (Q3-2-12), the EnergyRing (Q3-2-3), the SearchInput clear button (Q3-2-14),
the Button padding (Q3-4-17), the chart swatch and guard (Q3-4-18, Q3-1-21) and the icons (Q3-1-16). All checks
are green: typecheck, lint, 57/57 unit tests, the bundle budget and every named E2E spec on both engines.

The two majors are both in `apps/web/src/ui/Card.tsx`, the fix for Q3-1-5 and Q3-4-11:

- The card and list-row titles now shrink with the container (`cqi` clamps), so at 320 px with 200% text they reach
  only 74% of the 200% size. List-row titles become smaller than their own subtitles.
- The list-row subtitles still break mid-word at 320 px with 200% text ("measuremen/ts" on /more). The new test only
  checks titles, so it does not see this.

Both should be fixed in one small follow-up on Card.tsx and its two tests. The minors and nits can go in the same
follow-up or a later one.

## Findings

| # | Severity | Where | Summary |
|---|---|---|---|
| M1 | major | `apps/web/src/ui/Card.tsx:66`, `:157` | cqi clamps shrink titles to 74% of the 200% size at 320 px; list-row titles end up smaller than subtitles |
| M2 | major | `apps/web/src/ui/Card.tsx:161`, `e2e/shell.spec.ts:856` | Q3-1-5 is only partly fixed: list-row subtitles still break mid-word at 320 px with 200% text; the test checks titles only |
| m1 | minor | `apps/web/src/ui/Switch.tsx:21-30` | Switch labels and descriptions now break mid-word at 320 px with 200% text ("Keyboar/d shortcut/s", "notificatio/ns") |
| m2 | minor | `apps/web/src/ui/RadioGroup.tsx:188` | The add-sheet Mine filter wraps 3+1 at 1440 px, leaving "Saved meals" alone on a full-width second row |
| m3 | minor | `apps/web/src/ui/Tabs.tsx:28-29` vs `:13-18` | The scroll pad is a fixed 24 px but the fade is 2rem (32 px, or 64 px at 200% text), so the tab scrolled into view sits partly in the fade |
| n1 | nit | `apps/web/src/ui/RadioGroup.tsx:188` | `flex-[1_0_auto]` makes segment widths unequal (Appearance 118/99/97 px at 390 px) |
| n2 | nit | `docs/design/assets/mark.svg:3`, `:14` | The design mark still uses `#16191d`, unlike the shipped icons' `#0e1116` (the author already noted this) |
| n3 | nit | `e2e/settings-general.spec.ts:398`, `e2e/body-measure.spec.ts:189` | Test gaps: `[Q3-1-11]` skips the HC themes and the on state; `[Q3-4-11]` asserts one line, which encodes the shrink in M1 |
| n4 | nit | `apps/web/src/ui/components.test.tsx`, `Tabs.test.tsx` | The new unit tests mostly assert class-name strings, not behaviour |
| n5 | nit | `docs/notes/Q3F-1k.md:49` | The note says the list-row title is 26.7 px at 320 px with 200% text; it measures 23.7 px (cqi resolves against the content box, 226 px, not 254 px) |

### M1 (major): titles stop scaling with the text size at narrow widths

- **Where:** `apps/web/src/ui/Card.tsx:66` sets the Card title to `text-[length:clamp(14px,13cqi,var(--text-lg))]`.
  `Card.tsx:157` sets the ListRow title to `clamp(14px,10.5cqi,var(--text-base))`. Both sit inside containers with
  `[container-type:inline-size]` (`Card.tsx:59-60`, `:145`).
- **Measured on desktop-chromium:**

  | Viewport and text size | List-row title vs full size | Card title vs full size |
  |---|---|---|
  | 320 px, 200% text | 23.7 of 32 px (74%), on every list row of /more and /settings | 26.8 of 36 px (74%) on settings and body cards; "Start lifting" on /train 28.9 px (80%) |
  | 390 px, 200% text | 31.1 of 32 px (97%) | 35.9 of 36 px (100%) |
  | 390 and 1440 px, 100% text | full size everywhere measured | full size everywhere measured |

  At 320 px with 200% text the row subtitle (`text-sm`, not clamped, `Card.tsx:161`) is 28 px, so the title is
  smaller than its own subtitle. Card titles drop below the 32 px body text.
- **Why it matters:** our 200% text checks stand for WCAG 1.4.4 (Resize Text). A title that reaches only about 149% of
  its base size when the user asks for 200% defeats the user's setting; it is the pattern of failure F94
  (viewport-relative text that does not scale), here with container units. The hierarchy is also inverted. The audit
  (Q3-1-5) proposed only `flex-1` plus `break-words`; the clamp is the author's own addition.
- **Why the author did it:** at 320 px with 200% text, words like "Measurements", "Measurement units" and "Diagnostics"
  are wider than the title column, so `break-words` alone breaks them mid-word. The clamp avoids that by shrinking the
  font.
- **Suggested fix:** keep the token size (`text-[length:var(--text-lg)]` and `var(--text-base)`) and let long words
  wrap with `hyphens-auto` plus `overflow-wrap:break-word` (the document has `lang`). Keep the px-pinned padding,
  gaps and icons, which already free most of the width. At 320 px with 200% text, also let the row's trailing
  value/chevron move below the text, or the card-header action wrap onto its own line (the header already has
  `flex-wrap`). Then change `body-measure.spec.ts:189` to assert "no mid-word break without a hyphen, and
  font-size equals the token size" instead of "one line".

### M2 (major): Q3-1-5 is only partly fixed; list-row subtitles still break mid-word

- **Where:** the ListRow subtitle at `apps/web/src/ui/Card.tsx:161` (`text-sm ... break-words`) shares the narrow text
  column (226 px content box at 320 px). The test `e2e/shell.spec.ts:856` only selects titles
  (`main [data-ui=card] a .font-medium`).
- **Seen:** in my capture `.shots/Q3F-1k-review/more__text200-dark__320.png` and in the author's own after image
  `k37-sw-offline/.shots/Q3F-1k/shell/more__text200-dark__320.png`, the subtitle "Body weight and
  measurements" on /more breaks as "measuremen / ts". Other long subtitle words do the same.
- **Why it matters:** Q3-1-5 is "list rows break words mid-word at 320 px with 200% text". The fix covers the title
  and not the subtitle, and the test is written so that it cannot see the subtitle.
- **Suggested fix:** the same treatment as M1 (`hyphens-auto` on title and subtitle). Extend the shell test to every
  text node in the row (`[data-ui=card] a span`), not just `.font-medium`.

### m1 (minor): Switch labels break mid-word at 320 px with 200% text

- **Where:** `apps/web/src/ui/Switch.tsx:21-30`. The label column is `flex min-w-0 flex-1 flex-col` with `break-words`
  on the label and the description, next to a 48 px track and a `gap-3`.
- **Measured on /settings/general at 320 px with 200% text:** the switch button is 206 px wide, the label column
  134 px, the card 256 px (capture log `SHOT switch geometry`).
- **Seen:** `.shots/Q3F-1k-review/settings-general-switch-card__text200-dark__320.png` and
  `settings-general__text200-dark__320.png` show "Keyboar / d / shortcut / s" and "notificatio / ns". In the before
  image the labels were whole words, but the switch spilled out of the card (Q3-1-2). The fix trades overflow for
  mid-word breaks, which is better (nothing is cut off), but it is still hard to read.
- **Why minor:** no content is lost and nothing overflows; this is a readability problem at the far end (320 px plus
  200% text).
- **Suggested fix:** `hyphens-auto` on the label and description. Or at narrow widths put the track above or below
  the label (for example, `flex-wrap` on the button with the label column `basis-[12rem]`) so the text gets the full
  206 px.

### m2 (minor): the Mine filter wraps 3+1 at 1440 px

- **Where:** `apps/web/src/ui/RadioGroup.tsx:188` (`flex-[1_0_auto]`) with `flex-wrap` on the group (`:178`).
- **Measured:** the add sheet's Mine tab, "Show" filter at 1440x900 with 100% text. The group is 347 px wide. All is
  74 px, Custom foods 147 px and Recipes 109 px; "Saved meals" goes alone onto a second row, stretched to 337 px
  (`.shots/Q3F-1k-review/food-day-add-mine__loaded-dark__1440.first.png`).
- **Why it matters:** a segmented control that breaks into an uneven 3+1 grid at the default desktop size looks
  broken, and the full-width orphan reads as a different control. Before this branch, `flex-1` gave four equal,
  clipped segments; this is better than clipping but untidy.
- **Suggested fix:** let the control choose one row or a full stack. For example, use a container query on the group
  that switches to `flex-col` when the segments do not fit. Or give the sheet's filter shorter labels (B5a owns the
  MineTab labels; Q3-2-21's label half).

### m3 (minor): the tab scrolled into view sits partly under the fade

- **Where:** `apps/web/src/ui/Tabs.tsx:28-29` scrolls with `const pad = 24` (px), and the comment says it leaves room
  for "the 2rem edge fade". The masks at `:13-18` are `2rem` wide: 32 px at 100% text, 64 px at 200% text.
- **Measured in iphone-webkit at 320 px with 200% text,** with the Mine tab selected and focused (capture log
  `SHOT tabs mine focused webkit`): the tab's left edge is 24.5 px from the list's left edge, and the fade is 64 px.
  In `.shots/Q3F-1k-review/food-day-add-tabs-mine-focused__text200-dark__320.png` the left part of the focus
  outline fades out. In desktop-chromium at 320 px with 200% text the fade is also 64 px against the 24 px pad.
- **Why it matters:** the fix is meant to bring the selected tab fully into view. Even at 100% text the 24 px pad is
  smaller than the 32 px fade.
- **Suggested fix:** use the same unit for both, for example
  `const pad = 2 * parseFloat(getComputedStyle(list).fontSize)`. Or use `scroll-padding-inline: 2rem` on the list and
  `selected.scrollIntoView({ block: 'nearest', inline: 'nearest' })`, after checking that it does not scroll the page.

### Nits

- **n1** (`RadioGroup.tsx:188`): segments are now as wide as their content plus an equal share of what is left, so
  widths are unequal: Appearance System/Light/Dark is 118/99/97 px at 390 px. Units at 1440 px (Kilograms 322 vs
  Pounds 308) are also unequal (`settings-general__loaded-light__1440.first.png`). Hard to see; fine to keep. If equal
  widths matter, use `grid grid-flow-col auto-cols-fr` with a narrow-width fallback to a stack.
- **n2** (`docs/design/assets/mark.svg:3,14`): still `#16191d`. Change both to `#0e1116` to match
  `apps/web/icons/mark.svg` and the manifest.
- **n3:** `[Q3-1-11]` (`settings-general.spec.ts:398`) checks only the off thumb in light and dark; add the two HC
  themes and the on thumb. `[Q3-4-11]` (`body-measure.spec.ts:189`) asserts "Measurements" stays on one line, which
  passes only because of the M1 shrink. `[Q3-1-2]` checks that switches stay inside their cards but not that the
  labels do not break mid-word (m1).
- **n4:** the new unit tests in `components.test.tsx` and `Tabs.test.tsx` mostly assert class strings (for example,
  that the thumb has `bg-fg-muted`). They pass while the visible result is wrong, and fail on harmless refactors.
  The Tabs test that drives scrollLeft is the useful kind; prefer that.
- **n5:** the author's note claims 26.7 px for the list-row title at 320 px with 200% text; it measures 23.7 px.

### Observation outside this branch (not counted)

The food diary at 320 px with 200% text is 38 px wider than the viewport (scrollWidth 358). This capture found it;
the earlier measurement run gave 41 px. The cause is the meal-section header action group
`apps/web/src/features/nutrition/diary/EntryList.tsx:295` (`flex items-center gap-1`, right edge 358 px), which this
branch does not touch (`git diff c21c65c...1dd26a9 -- apps/web/src/features` is empty). IconButton is unchanged:
the Button.tsx diff only adds `py-*` to the text sizes. It is pre-existing; worth a KNOWN_ISSUES entry or a Q3-2
follow-up (the header should let the actions wrap under the title).

## Answers to 3a-3j

### 3a. Card titles (Q3-1-5, Q3-4-11)

See M1 for the measurements:

- At 320 px with 200% text, titles reach **74%** of the full 200% size (list rows 23.7/32 px, cards 26.8/36 px;
  "Start lifting" 80%).
- At 390 px with 200% text they reach **97-100%**.
- At 1440 px and 390 px with 100% text they reach **100%**.

That is not acceptable as our 1.4.4 stand-in: titles should keep the token size and wrap at whole words, with
hyphenation for single long words.

- **Callers:** `Card` (and its title) is used in 48 files, including every Today card, settings sections, the body page
  and train. `ListRow` (the 10.5cqi title) is used by GeneralSettingsSection, StorageSettingsSection,
  PrivacySettingsSection, AboutPage, AccountPage, MoreHub and SettingsHost. Today (/) and the food pages have no cqi
  titles in rows (food rows use their own markup).
- **At 100% text:**
  - no title rendered below its token size at 390 or 1440 px;
  - no element with `container-type` was narrower than 120 px on the measured screens;
  - the Today 1440 capture (`today__loaded-dark__1440.first.png`) and the settings 1440 captures show titles
    unchanged against the before set.
  - A Card header narrower than 138 px would shrink an 18 px title at 100% text (13cqi), but I found none.

### 3b. SegmentedControl (Q3-1-2, Q3-4-3, Q3-2-21)

- **At 100% text,** every segment is 44 px high and on one line:
  - 390 px: Appearance 118/99/97 px (n1), Quick Add 91, Multi-Add 87, onboarding Experience 115/115/110;
  - 1440 px: units and theme are tidy, but the add-sheet Mine filter wraps 3+1 (m2).
  - Quick Add stays on one line at 1440 px (`[Q3-2-21]` passes; my capture
    `food-day-add-quick__loaded-light__390.first.png` and the author's 1440 image agree).
- **Stacked layout at 320 px with 200% text:** segments stack full-width (188 px) and keep the selected state.
- **Keyboard and focus:** focus-visible draws a solid 2 px outline at a 2 px offset. ArrowRight from "System" moved
  focus to "Light" and checked it (react-aria radio semantics are unchanged).
- The onboarding program-level control at 320 px with 200% text stacks cleanly in the author's after image
  (`body/onboarding-program__text200-dark__320.first.png`).

### 3c. Switch (Q3-1-11)

Thumb-to-track contrast measured on /settings/general at 390 px (WCAG 1.4.11 needs 3:1):

| Theme | Off thumb vs track | On thumb vs accent track | Off track border vs card |
|---|---|---|---|
| light | 6.63 | 6.85 | 4.06 |
| dark | 8.26 | 9.37 | 4.68 |
| light-HC | 11.99 | 10.45 | 9.87 |
| dark-HC | 14.38 | 11.76 | 11.37 |

- **Disabled:** the thumb is `bg-fg-disabled`, and disabled controls are exempt from 1.4.11.
- **Focus:** the focus ring is drawn around the whole label and switch (`switch-focused__{light,dark,light-hc,dark-hc}__390.png`)
  and does not change the thumb.
- **Token coverage:** `tokens.contrast.test.ts` covers it indirectly. `:158` checks `--text-secondary` on
  `--surface-sunken` (4.5, HC 7.0), and fg-muted maps to text-secondary (`tokens.css:1190`). `:164` checks
  `--text-on-accent` on `--accent` (4.5, HC 7.0), and fg-on-accent maps to text-on-accent (`tokens.css:1192`).
  So both thumb pairs are under a 4.5:1 floor, above the 3:1 need.
- **Label column:** it is safe at 390 px and wider, including the two switches with long descriptions. At 320 px with
  200% text the 134 px column breaks words mid-word (m1). It no longer overflows the card (the Q3-1-2 regression is
  fixed).
- **The 17 px overflow Q3F-1 measured on c21c65c is gone on 1dd26a9.** On /settings/general at 320 px with 200% text,
  the capture reports `scrollWidth 320 = viewport 320`, with no element past the right edge (`SHOT overflow
  settings-general 320 200%`). The switch buttons are 206 px wide inside 256 px cards. `[Q3-1-2]`
  (`settings-general.spec.ts:289`, switches inside their cards) passes on desktop-chromium and iphone-webkit. Not a
  finding.

### 3d. Tabs (Q3-2-12)

- **Fighting the user:** no. Scrolling the list by hand to 0 at 320 px stayed at 0. The re-snap runs only on a
  selection change (MutationObserver with `attributeFilter: ['aria-selected']` plus `childList`), on a list resize
  (ResizeObserver), on window resize and once after `document.fonts.ready` (`Tabs.tsx:79-114`). A window resize
  snaps the selected tab back into view, which is intended.
- **Scrolling the page:** no. It sets `list.scrollLeft` only, never `scrollIntoView`; window.scrollY was unchanged
  across a resize.
- **Loops:** no. 3 mutations in 1.5 s. `setOverflow` changes only `data-overflow-*` on the list, which the observer's
  attribute filter ignores, and it bails out when the value is unchanged.
- **Cleanup on unmount:** yes. The cleanup removes the scroll and resize listeners, disconnects both observers and
  cancels the fonts promise (`Tabs.tsx:107-113`).
- **Focus under the fade:** the focus outline of a tab next to the edge is partly faded, because the 24 px pad is less
  than the 2rem fade (m3). A focused tab is still clearly marked by its bold label and the accent underline.
- **Themes:** `mask-image` is alpha-only, so it works the same in light, dark and HC.
- **WebKit:** the build targets safari18.4 (`vite.config.ts:174`), which supports unprefixed `mask-image`, so the
  missing `-webkit-mask` is fine. The iphone-webkit capture shows the computed mask applied
  (`linear-gradient(90deg, … 64px …)`).
- **Users:** AddFoodPage (the add sheet's Search/Mine/Quick tabs) and LibraryPage.
- **Measured at 320 px:**

  | Text size | scrollLeft | Fade | Note |
  |---|---|---|---|
  | 100% | 67 | 32 px | Quick (the last tab) flush right |
  | 200% | 444 | 64 px | — |

### 3e. EnergyRing (Q3-2-3)

- **Fit:** at 200% text the ring is 176 px (`Progress.tsx:169`, `size/16` rem, with `aspect-square max-w-full` at
  `:176`). On Today and in the food diary, at both 320 and 390 px, it stacks centred above the macro bars, with no
  overlap.
- **Labels inside the arc:** the farthest label point is 64.2 px from the centre, against an inner radius of 65 px.
- **Pictures:** `food-day__text200-dark__{320,390}` (author) and `food-day__text200-dark__320` (mine) match. The ring
  is fine.

### 3f. Button padding (Q3-4-17)

- **Single-line heights at 100% text are unchanged.** I removed the new `py-*` classes in the browser and re-measured
  every button on /, the food diary, the add sheet, /welcome, /train and /body: no height changed. The 44 px and
  50 px `min-h` still decide the height at one line (`Button.tsx:159-161`).
- **IconButton** does not use these size classes, so icon buttons and dense rows are unaffected.
- **Logger:** not captured separately. /train's buttons were measured, and the logger's buttons use the same sizes.

### 3g. ChartContainer (Q3-4-18, Q3-1-21)

- **Guard:** `hasData` (`ChartContainer.tsx:132-134`) changed from "some value is not null" to "some value is a finite
  number". Values are typed `number | null`, so the only charts that newly show the empty state are those whose
  every value is NaN or ±Infinity. Before, they drew an empty plot with a table toggle; now they get the empty state,
  which is correct. Nothing with real data changes; the unit tests cover the empty, all-null, NaN and finite cases.
- **Swatch:** `s.pointsOnly` gives a dot instead of a line (`:295-311`).
- **Title row:** the Estimate row (now `:257-269`, Q3F-3c's) has identical content; the diff has hunks only at
  `:132` and `:292-310`.
- **Pictures:** the Today 1440 capture shows the weight-trend and strength charts rendering normally.

### 3h. Icons (Q3-1-16)

- **Made by the repo's own script:** yes. `npm run icons -w @castiron/web` (`apps/web/scripts/generate-icons.mjs`,
  Playwright Chromium, already in the repo) regenerated byte-identical PNGs (`git status` clean afterwards). No new
  tool or dependency.
- **Colours agree:** the first pixel of every PNG is (14,17,22) = `#0e1116`. This matches
  `vite.config.ts:144-145` (background_color, theme_color) and `index.html:8` (theme-color).
- **Precache:** `dist/sw.js` precaches favicon.svg, apple-touch-icon and the three icons, and the md5s match public/.
- **Docs drift:** `docs/design/assets/mark.svg` still has `#16191d` (n2).

### 3i. E2E edits

- **Nothing weakened or removed:** `git diff c21c65c...1dd26a9 -- e2e/ apps/web/src/ui/*.test.tsx` has no removed
  lines; every change is an addition.
- **Not Chromium-only:** 200% text is set with `document.documentElement.style.fontSize = '200%'`, which works in
  WebKit too (settings-general and onboarding-flow pass on iphone-webkit).
- **Weaknesses** (n3, M2):
  - `[Q3-1-5]` checks titles only;
  - `[Q3-4-11]` encodes the shrink;
  - `[Q3-1-11]` checks light and dark only, off state only;
  - `[Q3-1-2]` does not check for mid-word breaks in switch labels.

### 3j. Effects on other areas

I checked the after images (author's 104 and my 27) against the before set:

- **Today** at 320 px with 200% text and at 1440 px: unchanged apart from the ring. At 1440 px the viewport-only image
  shows no desktop skeleton.
- **Food diary and add sheet:**
  - the ring is fine;
  - the tabs are fixed but with a fade overlap (m3);
  - the Mine filter wraps 3+1 (m2);
  - the 38 px diary overflow predates this branch.
- **Settings:**
  - the switch spill is fixed, but labels now break mid-word (m1);
  - titles are smaller at 320 px with 200% text (M1).
- **/more:** subtitles break mid-word, and titles are smaller than subtitles (M1, M2).
- **Onboarding:** the program and level controls stack cleanly; the /welcome buttons are fine.
- **Body:** "Measurements" stays on one line, but at 74% size (M1).
- **Logger:** no image in either set; its buttons are covered by 3f.

No other regression was found.

## Break-and-revert

**How it was run:** the script waited in heavy.sh from 01:44 to 02:23 UTC (ticket 234, position 3, both slots held).
On the coordinator's instruction I stopped the ticket and ran it directly as single-spec runs, 02:24 to 02:34 UTC,
with load 55 to 71 (script `scratch/q3f1k-break-revert.sh`):

- one revert at a time, then `nice -n 10 npm run build`;
- then each spec file in its own `nice -n 10 timeout 900 npx playwright test <spec> --grep <id> --project=desktop-chromium --workers=1 --retries=0 --trace=off`;
- then restore with `git checkout -- <file>`.

The tests were never edited. The `exit=0` that the script prints for E2E is the exit of the subshell, not of
Playwright, so read the passed/failed counts.

| Reverted fix | How | Unit test, broken | E2E, broken | Unit test, restored |
|---|---|---|---|---|
| Q3-1-2, Q3-4-3, Q3-2-21 | `RadioGroup.tsx` from c21c65c | `components.test.tsx`: 1 failed, 23 passed (SegmentedControl flex basis) | `settings-general [Q3-1-2]`: failed (12 issues at 320 px with 200% text; the `[Q3-1-11]` test the grep also matched passed). `onboarding-flow [Q3-4-3]`: failed (4 issues at 320 px with 200% text). `nutrition-add [Q3-2-21]`: failed ("Quick Add" 2 lines at 1440 px) | 24/24 passed |
| Q3-1-11 | Switch thumb back to `bg-surface-raised` (label column kept) | 1 failed, 23 passed (off thumb) | `settings-general [Q3-1-11]`: failed, dark off thumb rgb(23,27,34) on track rgb(18,22,28) = 1.05:1, needs 3 | 24/24 passed |
| Q3-2-12 | `Tabs.tsx` from c21c65c | `Tabs.test.tsx`: 1 failed (1) | `nutrition-add [Q3-2-12]`: failed, Quick tab right edge 371 px, needs at most 305 px at 320 px | 1/1 passed |
| Q3-1-5, Q3-4-11 | `Card.tsx` from c21c65c | 1 failed, 23 passed (ListRowContent) | `shell [Q3-1-5]`: failed (19 mid-word breaks at 320 px with 200% text). `body-measure [Q3-4-11]`: failed ("Measurements" on 2 lines) | 24/24 passed |

**Restored tree:** after a rebuild, every targeted E2E test passed:

| Spec | Tests (grep) | Result |
|---|---|---|
| `settings-general` | `Q3-1-2\|Q3-1-11` | 2 passed |
| `onboarding-flow` | `Q3-4-3` | 1 passed |
| `nutrition-add` | `Q3-2-21\|Q3-2-12` | 2 passed |
| `shell` | `Q3-1-5` | 1 passed |
| `body-measure` | `Q3-4-11` | 1 passed |

`git status --short` was empty at the end, and `git diff --stat 1dd26a9 HEAD` shows only this note.

**Tally:**

| | Broken | Restored |
|---|---|---|
| Unit tests | 4/4 failed | 4/4 passed |
| Targeted E2E tests | 7/7 failed | 7/7 passed |

The tests catch the reverts, but they do not catch what M1, M2 and m1 describe: subtitles, the shrunken font
size and mid-word breaks in switch labels. That is n3, not a new finding.

**A note for the M1 fix:** with the old Card, `[Q3-4-11]` fails because "Measurements" wraps to two lines. The fix
round must change that assertion (see M1) rather than keep the cqi shrink to satisfy it.

## Pictures checked

Before set: `/home/kav1nraavii/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/scratch/q3-shots-58b48a3/`.
After set (author): `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/k37-sw-offline/.shots/Q3F-1k/`.
My captures: `.shots/Q3F-1k-review/` in this worktree (27 files, not committed). I made them with a temporary
Q3-0 harness spec, `e2e/visual/zz-q3f1k-review.visual.ts`, on desktop-chromium and iphone-webkit, and deleted the
spec afterwards.

| Item | Before | After (author) | My capture | Result |
|---|---|---|---|---|
| Q3-1-5 /more | `shell/more__text200-dark__320.png` | `shell/more__text200-dark__320.png` | `more__text200-dark__320{,.first}.png` | subtitle "measuremen/ts"; titles smaller than subtitles (M1, M2) |
| Q3-1-2 settings switches | `shell/settings-general__text200-dark__320.png` | same name | `settings-general__text200-dark__320{,.first}.png`, `settings-general-switch-card__text200-dark__320.png` | spill fixed; mid-word label breaks (m1) |
| Q3-1-2 settings at 1440 | — | — | `settings-general__loaded-{light,dark}__1440{,.first}.png` | tidy; unequal widths (n1) |
| Q3-1-11 switch thumb | `shell/settings-wellbeing__loaded-dark__390.png` | same name | `switch__{light,dark,light-hc,dark-hc}__390.png`, `switch-focused__*__390.png` | thumb visible in all four themes; focus ring fine |
| Q3-2-3 ring | `food/food-day__text200-dark__{320,390}.png` | same names | `food-day__text200-dark__320{,.first}.png` | ring fits, labels inside |
| Q3-2-12 tabs | `food/food-day-add-quick__text200-dark__320.png`, `food-day-add-quick__loaded-light__1440.png` | same names | `food-day-add-tabs__loaded-light__390.png`, `food-day-add-tabs-mine-focused__text200-dark__320.png` (WebKit) | selected tab in view; fade overlaps the focus ring (m3) |
| Q3-2-21 Quick Add | `food/food-day-add-quick__loaded-light__1440.png` | same name | `food-day-add-quick__loaded-light__390.first.png` | one line |
| Mine filter | — | — | `food-day-add-mine__loaded-dark__1440.first.png` | 3+1 wrap (m2) |
| Q3-4-3 onboarding | `body/onboarding-program__text200-dark__320.png` | same name | — | stacks cleanly |
| Q3-4-11 body | `body/body__text200-dark__320.png` | same name | — | one line at 74% size (M1) |
| Q3-4-17 welcome | `body/welcome__text200-dark__{320,390}.png` | same names | — | fine |
| Today | — | — | `today__text200-dark__320{,.first}.png`, `today__loaded-dark__1440{,.first}.png` | fine; no desktop skeleton in the viewport-only image |

## Commands and results

All runs used `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false;
export NPM_CONFIG_AUDIT=false; export E2E_PORT=4970`, in
`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-refresh-a` on `Kav1n/q3f-1k-review` at 1dd26a9.

| Command | Result |
|---|---|
| `df -h /home` | 14 GB free |
| `git fetch origin; git switch -c Kav1n/q3f-1k-review 1dd26a9…; git rev-parse HEAD` | 1dd26a9b5a519943ed4b69fb58e0839d06e99cf9 |
| `nice npm run build` | PASS, 326 precache entries |
| `git diff --stat c21c65c...1dd26a9` | 25 files, +1270/-53: 9 ui sources, 3 ui tests, 6 icon files, 6 e2e specs, the note; no tokens/feature/router/config/package/console-guard/coordinator-doc change |
| `git diff c21c65c...1dd26a9 -- apps/web/src/ui/ChartContainer.tsx` | hunks at :132 and :292-310 only; the title row (now 257-269) is unchanged |
| `git diff c21c65c...1dd26a9 -- e2e/ apps/web/src/ui/*.test.tsx \| grep '^-[^-]'` | no removed lines |
| `npx prettier --check` on the 19 changed non-image files | "All matched files use Prettier code style!", exit 0 (the SVGs give "No parser could be inferred", as expected) |
| `npm run icons -w @castiron/web; git status --short` | PNGs regenerated byte-identical; tree clean |
| `nice -n 10 npm run typecheck` | PASS, exit 0 |
| `LINT_BASE=c21c65cbf550cea65a03f68d422b6f60f23a0f48 npm run lint:changed` | PASS, 18 changed files, exit 0 |
| `cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/ui` | PASS, 8 files, 57/57 tests, 27.97 s |
| `npm run check:bundle` | PASS, 550.74 KB raw, **185.64 KB gzip**, 14.36 KB headroom (matches the note) |
| Temporary measurement spec `e2e/zz-q3f1k-review-measure.spec.ts`, desktop-chromium, `--workers=1` | 5/5 passed, 2.9 min (load 33.9 → 44.9); spec deleted |
| Temporary capture spec `e2e/visual/zz-q3f1k-review.visual.ts`, desktop-chromium | 1 passed, 2 skipped, 17.0 s (load 33.2); spec deleted |
| Same capture spec, iphone-webkit | 2 passed, 1 skipped, 1.3 min (load 32.6) |
| `nice -n 10 timeout 900 npx playwright test e2e/settings-general.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` (load 36.7) | 5 passed, 45.5 s |
| same, `--project=iphone-webkit` (load 37.0) | 5 passed, 2.5 min |
| `… e2e/onboarding-flow.spec.ts --project=desktop-chromium` (load 46.1) | 11 passed, 1.4 min |
| same, `--project=iphone-webkit` (load 51.8) | 11 passed, 2.9 min |
| `… e2e/nutrition-add.spec.ts --project=desktop-chromium` (load 49.9) | 5 passed, 27.9 s |
| `… e2e/nutrition-diary.spec.ts --project=desktop-chromium` (load 49.2) | 7 passed, 1.1 min |
| `… e2e/shell.spec.ts --project=desktop-chromium` (load 53.7) | 21 passed, 2.1 min |
| `… e2e/body-measure.spec.ts --project=desktop-chromium` (load 59.6) | 17 passed, 1.5 min |
| `… e2e/nutrition-today.spec.ts --project=desktop-chromium` (load 60.1) | 3 passed, 35.7 s |
| `… e2e/theme.spec.ts --project=desktop-chromium` (load 62.6) | 20 passed, 4.7 min |
| `rm -rf test-results` after the E2E runs | done; no timeouts, so no reruns were needed |
| `heavy.sh timeout 3600 bash scratch/q3f1k-break-revert.sh` | queued 01:44 to 02:23 UTC and never started; stopped on the coordinator's instruction |
| `bash scratch/q3f1k-break-revert.sh` (single-spec runs, `nice -n 10`, `--workers=1`, desktop-chromium), 02:24 to 02:34 | broken: 4/4 unit and 7/7 E2E failed; restored: 4/4 unit and 7/7 E2E passed; tree clean at the end; see Break-and-revert |
| `git status --short; git rev-parse HEAD` (02:24) | clean; 1dd26a9b5a519943ed4b69fb58e0839d06e99cf9 |
| `rm -f` of my own /tmp logs (`r2rev-build.log`, `r2f2-tc.log`, `tc.log`) | deleted, per the disk rule |
