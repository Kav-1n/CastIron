# NAV-C review: one back-link style (NAV-1 §5 P2)

Reviewer: Antigravity (Claude Opus), task `task_5ac19d6297b6`, 2026-12-09.
Branch reviewed: `origin/Kav1n/nav-c-backlinks` at `2bfbbe2` (NAV-C work, then batch 15b `8a02a8b` merged as
`639b5b8`; NAV-C's own base was `582e214`). Review branch: `Kav1n/nav-c-review` (this note only).

## Verdict

**FAIL (0 blocking, 1 major, 3 minor, 2 nits).**

The style itself is good: every back link I measured is a chevron plus a visible parent name, 44 px tall, with the
accessible name "Back to <parent>", placed before the h1, and it never overlaps the h1 at 390 px or at 320 px with 200%
text in light or dark. The moved headers on /about, /about/licenses and /data match PageHeader, and the library h1
swap by width is correct. The one major finding is a regression: a new food opened from Add food (or a label fix)
now says "‹ Custom foods" but goes back to Add food (F1). A short fix round should fix F1 and F2; F3 belongs with the
NAV-B merge.

## Setup

- `git diff --stat 8a02a8b 2bfbbe2`: 28 files (19 app source, 8 test, the note), matching the list in `NAV-C.md`.
- `npm ci`, `npm run build`, E2E port 4967. Every Playwright run: one spec, `--workers=1 --retries=0 --trace=off`,
  under `nice -n 10`, against the production build. Load is the 1-minute load average when the run started.
- A temporary probe spec (deleted) measured the headers on 20 routes at 390, 1023, 1024, 1440 and 320/200% in light
  and dark on the tip and on an `8a02a8b` build.

## Findings

### F1 — MAJOR (regression): a new food's back link names the wrong parent

- Where: `apps/web/src/features/nutrition/library/foods/FoodEditor.tsx:239`
  `const backHref = stored ? header.backHref : (returnTo ?? header.backHref);` while the label and accessible name
  stay fixed at `LIBRARY_COPY.backLabel.foods` / `backAria.foods` (`FoodEditor.tsx:60-61`, `library/copy.ts:20-29`).
- What happens: Add food, search with no results, "Create custom food" opens
  `/food/library/foods/new?name=…&returnTo=/food/<day>/add?…`. The back link reads "‹ Custom foods" with the
  accessible name "Back to Custom foods", but its href is the returnTo, and tapping it lands on Add food
  (h1 "Add to Breakfast"). Cancel (`:229`, `:235`) also goes to returnTo. The same holds for every entry with
  returnTo: `nutrition/add/AddFoodPage.tsx:908` (and the second create action near `:1005`) and
  `library/CheckLabelFix.tsx` (label fix). Evidence: walk A1 below, the probe, and
  `.shots/NAV-C-review/new-food-from-add__390-light.png`.
- Why it matters: the base said a generic "Back", which was vague but true. Now the label lies, which fails WCAG 2.4.4
  (link purpose) for screen-reader users and breaks NAV-1 P3 ("labels must not lie"). Phone only (`lg:hidden`), but
  that is the main path for creating a food while logging. No test covers a new food with returnTo.
- Fix: derive the label from the returnTo, for example "Add food" for `/food/<day>/add…`, "Food diary" for
  `/food/<day>`, otherwise the generic "Back" with "Back to previous page"; or, once NAV-B lands, use
  `useBackTarget({ to: returnTo ?? listHref, label })`. Add a `nav-backlinks` case that opens `new?returnTo=…` and
  checks both the label and where the link lands.

### F2 — MINOR: no h1 while an existing library item loads on the phone

- Where: `library/LibraryPage.tsx:106-109` drops the PageHeader when `hideList` (editing below `lg`), and the loading
  branches render only a skeleton: `foods/FoodEditor.tsx:73`, `recipes/RecipeEditor.tsx:58`,
  `meals/MealEditor.tsx:55`.
- Why it matters: the base kept a `max-lg:sr-only` "Food library" h1, so a screen reader always had a page heading.
  Now there is none until the record arrives (short with local data, but real on a cold start or slow device).
- Fix: render an sr-only h1 (the section name, for example "Custom foods") in the loading branch, or keep the
  EditorShell header with a placeholder title while loading.

### F3 — MINOR (fit with NAV-B, follow-up): editor back links ignore the history stack

- Where: `library/EditorShell.tsx` (header back link and `NotFoundPanel`, about lines 95-115) render their own `<a>`
  with a fixed parent (the list href with `q`/`archived`, or returnTo).
- What happens on the NAV-B merge: Today, command palette "New custom food", back lands on the Custom foods list;
  Today, palette "Open custom foods" (PageHeader), back lands on Today (`data-back-source=stack`). Two back links on
  neighbouring screens follow different rules.
- Fix: after NAV-B merges, have EditorShell use `useBackTarget` with the list href (or returnTo) as the fallback. This
  also fixes F1 for the stack case. It fits the NAV-B or NAV-C fix round, whichever lands second.

### F4 — MINOR (test gap): the 320/200% test skips the moved and longest headers

- Where: `e2e/nav-backlinks.spec.ts:439` loops only over `STEP3_CASES` (`:161`), not `ALL_CASES` (`:348`).
- Not covered: the moved headers on /about, /about/licenses and /data at 320/200%, library items with long names,
  returnTo, and modifier or middle clicks. My probe shows all of these fit and behave today, so this is only a guard
  for later changes.
- Fix: loop over `ALL_CASES` plus one long-name library item, and add the F1 returnTo case.

### F5 — NIT: lines over 120 characters

- `e2e/nav-backlinks.spec.ts:351` (139) and `:392` (137).
- `library/EditorShell.tsx:45` (284, `BACK_LINK_CLASS`), `:62`, `:76`, `:104`: Tailwind class strings; the base had
  similar header lines, and Prettier leaves strings alone.
- `docs/notes/NAV-C.md`: 56 lines over 120.

### F6 — NIT: `openLibrary` waits on a testid instead of the heading

- `e2e/nutrition-library.spec.ts:48` now waits for `getByTestId('library-editor')` instead of the h1. That is a
  little weaker (it no longer proves a heading exists). Waiting for `getByRole('heading', { level: 1 })` would
  keep both.

## Answers to 2a–2h

**2a. Library h1 by width.** At 390 and 1023 px the item page has one h1, the item name ("Overnight oats blend",
"Turkey chili pot", "New custom food"). At 1024 and 1440 the h1 is "Food library" and the item name is an h2.
Resizing across 1024 swaps them correctly. A new food with an empty name keeps the h1 "New custom food". Not-found at
390: h1 "Food library", back link "Custom foods" to /food/library/foods, 117×44.

**2b. Back-link href, keys, modifier clicks.** The href keeps the list search: `?q=oats` gives
`/food/library/foods?q=oats`; `?q=chili&archived=1` gives `/food/library/recipes?q=chili&archived=1`; meals gives
`/food/library/meals`. Enter lands on `/food/library/foods?q=oats` with h1 "Food library". Ctrl-click and middle
click open the list in a new tab; the editor tab stays and the draft name ("Edited oats name") survives. A plain click
on a new food with returnTo goes to `/food/2026-12-06/add?meal=breakfast` while reading "Custom foods" (F1).

**2c. Moved headers against base (`8a02a8b`).** 390 px: header 69 px before and after, content top 85 px both; the h1
weight on About, Licenses and Data goes from 600 to 700, matching PageHeader and Account. 1440 px: About and Data
headers shrink from 79 to 71 px (content moves up 8 px); Licenses stays 81 px and its h1 moves from x=328 to 363
because "About" is now visible next to the chevron. 320/200%: the base headers were always pinned (181-313 px on a
568 px viewport); PageHeader's pin guard now unpins a 207 px header, an improvement. The Licenses accessible name
changes from "Back to About Castiron" to "Back to About", which matches the visible label.

**2d. Header fit, 390 and 320/200%, light and dark, 20 routes.** Back link and h1 never overlap; no header children
overlap; the back link precedes the h1 in DOM order; every back link is 44 px tall. `scrollWidth > clientWidth` only on
/about (336 vs 320) and /about/licenses (681 vs 320), identical on `8a02a8b`: pre-existing, from content (licence rows
such as `@internationalized/number@3.6.10 Apache-2.0`, and the About card clipping "Castiron"), not from the header.

**2e. 1440 visibility rule.** No back link on sidebar roots, and none on library items (master-detail). Visible back
links on /check-in ("Today"; /check-in is not a sidebar root, so this follows P2), /about/licenses ("About"),
/body/photos, /train/routines and /train/exercises. /diagnostics `hideOnDesktop` is unchanged from base.

**2f. ExercisesPage.** NAV-C changed no links there; `showTitle` and `showLabel: true` are kept.

**2g. Spec edits.** They change labels and heading expectations only. The layout breakpoint test (416→480) still
checks both sides (479 and 480). `settings-general:670` (`/^Back to Settings$/`) is the same edit NAV-B made, so the
two branches merge cleanly. F6 is the one weaker wait.

**2h. targets-editor.** `e2e/targets-editor.spec.ts` on desktop-chromium at the tip: 13 passed, 1 failed (load
23.7). The failure is `:453` [TG-1], assertion `:589`: the "Lightly active" label is 402 px tall, bottom 637 > 568,
barBottom −7813, bar static. On an `8a02a8b` build (load 28.7) `:453` fails with the identical error, so it predates
NAV-C (batch 15b or earlier); NAV-B's note reports the same.

## Step 3 — break and revert (2 of 2 caught)

- `library/EditorShell.tsx` reverted to `8a02a8b`: typecheck fails (TS2339 `LIBRARY_COPY.back`, TS2305
  `EditorHeaderConfig`), the vite build passes, and the `nav-backlinks` phone test fails at `:363`
  (`/food/library/foods/…c101: expected h1 "Overnight oats blend"`, not found). Restored: 1 passed (load 36.6).
- `body/BodyPage.tsx` reverted to `8a02a8b`: typecheck 0, build 0, and the phone test fails at `:367`
  (`/body: one visible back link "Back to More"`, load 39.8). Restored: 1 passed (load 39.5).

The tree was clean afterwards.

## Step 4 — static checks

| Command | Result |
|---|---|
| `npx prettier --check` on the 28 changed files | clean |
| `npm run typecheck` | 0 |
| `LINT_BASE=8a02a8b npm run lint:changed` | 0 (27 files); a first run failed only on my untracked probe spec |
| Vitest: LibraryPage, LibraryPage.history, FoodEditor.scan, TargetsPage (`--maxWorkers=2`) | 4 files, 48 passed |
| `npm run check:bundle` | PASS, 187.75 KB gzip (12.25 KB headroom); the note says 187.76 |
| `awk 'length>120'` on changed files | F5 |

## Step 5 — E2E at the tip, each spec alone

| Spec | Project | Result | Load |
|---|---|---|---|
| nav-backlinks | desktop-chromium | 3 passed | 30.0 |
| nav-backlinks | iphone-webkit | 3 passed | 32.2 |
| nutrition-library | iphone-webkit | 7 passed, 5 skipped | 35.7 |
| nutrition-library-layout | iphone-webkit | 7 passed, 5 skipped | 32.1 |
| settings-general | desktop-chromium | 7 passed | 25.7 |
| checkin-flow | desktop-chromium | 12 passed | 27.6 |
| a11y/semantics | desktop-chromium | 8 passed | 30.8 |
| targets-editor | desktop-chromium | 13 passed, 1 failed (pre-existing, 2h) | 23.7 |

No timeouts or hangs.

## Step 6 — fit with NAV-B

A temporary branch from `2bfbbe2` merged `origin/Kav1n/nav-b-back` (`b03065d`) with no conflicts; typecheck 0 and
build 0. The branch is deleted.

| Spec (on the merge) | Project | Result | Load |
|---|---|---|---|
| nav-backlinks | desktop-chromium | 3 passed | 47.1 |
| nav-back | desktop-chromium | 10 passed, 1 skipped | 51.4 |
| nav-backlinks | iphone-webkit | 3 passed | 41.7 |
| nav-back | iphone-webkit | 10 passed, 1 skipped | 45.1 |

**Back links by kind.**

- Through PageHeader (they get NAV-B's stack after the merge): SettingsHost (subpages to /settings; hub to /more),
  Account, Body, Targets, Diagnostics, About, Data (to /more), Licenses (to /about), Photos (to /body), Routines (to
  /train), CheckIn (to /today), the LibraryPage list header (to /more, `LIBRARY_COPY.backMoreLabel`).
- Own `<a>`, fixed parent: EditorShell (food, recipe and meal editors: list href with `q`/`archived`, or returnTo for a
  new food) and its NotFoundPanel. ItemsSection has no back link; only its heading level changed.

**Walks (390, desktop-chromium; the same on the tip and the merge unless noted).**

- A1: Add food, no results, "Create custom food": "Custom foods" / "Back to Custom foods", href = returnTo, lands on
  Add food (F1).
- A2: Today, palette "New custom food": "Custom foods", lands on the Custom foods list, also on the merge (F3).
- A3: Today, palette "Open custom foods" (PageHeader): tip "More" to /more; merge "Today" / "Back to Today",
  `data-back-source=stack`, to /today.
- B: Today, "Review", /check-in: "Today" / "Back to Today", lands on /today at 390 and 1440; stack on the merge, and a
  cold /check-in falls back to "Today".
- An existing library item opens only from its own list (code search). New foods open from outside: Add food
  (returnTo), `nutrition/add/MultiAddPanel.tsx:261` (no returnTo), CheckLabelFix (returnTo), the scan fix and the
  command palette.

**NAV-B note.** PageHeader's `useBackTarget` uses `previous.title` for both the visible label and "Back to <title>",
so NAV-C's explicit `ariaLabel` props stay consistent after the merge. NAV-B lists three failures that also fail on
`8a02a8b` (targets-editor:453, journeys/training-session:279, a11y/keyboard:328 on webkit) and its own open item
Q4-BUG-1.

## Step 7 — pictures

**Author's set** (`ui-directions/.shots/NAV-C/`, 57 before and 57 after, `index.html`; build hash reads `582e214`). I
viewed library-food-item at 390, 1440 and 320/200-dark; about 320/200-dark; check-in 1440 and 390; settings 390;
library-foods 320/200-dark; body 390. All match the note: labelled back links, nothing broken in the headers. In
about 320/200-dark the About card clips "Castiron" (pre-existing). At 320/200 a long item name is clamped to two lines
(`line-clamp-2` was already in the base EditorShell; the full name is in the Name field).

**My captures** (`.shots/NAV-C-review/`, gitignored; phone from iphone-webkit, desktop from chromium):

- `custom-food__390-light.png`, `custom-food__1440-light.png`
- `new-food-from-add__390-light.png` (F1)
- `about__320-200-light.png`, `about__320-200-dark.png`, `data__320-200-light.png`, `data__320-200-dark.png`
- `check-in__1440-light.png`, `settings-hub__390-light.png`

The data shot at 200% breaks "unencryp/ted" inside the Banner (pre-existing content).

## Pre-existing issues seen (not NAV-C's)

- 320/200% horizontal overflow on /about (336 vs 320) and /about/licenses (681 vs 320), identical on `8a02a8b`.
- `targets-editor.spec.ts:453` [TG-1] fails on `8a02a8b` too.
- The /data Banner breaks "unencrypted" mid-word at 320/200%.

## Recommended fix round

1. F1: a truthful label for new foods with returnTo, plus a `nav-backlinks` case for it.
2. F2: an h1 in the editors' loading branch on the phone.
3. F4 and F6 in the same round (cheap); F5 optional.
4. F3 after NAV-B merges: EditorShell on `useBackTarget`.
