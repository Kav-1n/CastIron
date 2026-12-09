# NAV-C fix check

Reviewer: Antigravity (Claude Opus), task `task_f84bd525020a`, 2026-12-09.
Checked: the NAV-C fix round on `Kav1n/nav-c-backlinks` at `cef9d34` (4 commits on `2bfbbe2`: `7d8d569`,
`f1075e7`, `92c6604`, `cef9d34`), against my review `docs/notes/NAV-C-review.md` (`67f7cdb`) and the author's
note `docs/notes/NAV-C-fix.md`. Only the fix round was checked, not the whole of NAV-C again.

Branch: `Kav1n/nav-c-fix-check`, from `origin/Kav1n/nav-c-backlinks`. **It carries a merge of
`origin/Kav1n/q4-fix2` (`72b6ce2`, merge commit `538fdf4`)** so the Food library axe tests no longer time out
(step 9). That merge touches only `docs/notes/Q4.md`, `e2e/a11y/helpers.ts` and `e2e/a11y/keyboard.spec.ts`.
This note is the only other commit.

## Verdict

**PASS WITH NITS (0 blocking, 0 major, 0 minor, 1 nit).**

F1, F2, F4, F5, F6 and G are fixed as the note says, and I found nothing new. Every returnTo kind gives a label,
an accessible name and a target that agree, and unsafe values fall back to "Custom foods". The two new tests fail
when their fix is reverted and pass again when it is restored. F3 is still open and goes to NAV-B's fix round.
The one nit is about the evidence only: the before and after Licences pictures don't show the rows that were
fixed.

## Findings

### N1 — NIT: the Licences before and after pictures don't show what changed

- Where: `ui-directions/.shots/NAV-C-fix/{before,after}/about-licenses__320-200-{light,dark}.png`.
- Evidence: both pictures show only the first screen (header, "Datasets & reference tables", the USDA card top) and
  look the same. The overflow was further down, in the open-source package rows (`@internationalized/number@3.6.10`)
  and the dataset licence links. The E2E test and my numbers prove the fix, so this is only about the pictures.
- My captures of the fixed row: `.shots/NAV-C-fix-check/licenses-oss-row__320-200-{light,dark}-iphone-webkit.png`.
  The package name wraps inside its card ("@international / ized/number@3. / 6.10"), and nothing sticks out.

### Observations (not findings)

- `/food/library/recipes?q=chili&archived=1` as a returnTo: the back link reads "Recipes" with that href. After the
  tap the router rewrites the URL to `archived=%221%22`. That comes from the router's search serialisation, and the
  href itself is unchanged from `2bfbbe2`; the fix round did not cause it.
- `returnTo=/food/%2F%2Fevil.example` passes `safeReturnTo` (it is an inert in-app path). The link reads "Back" /
  "Back to previous page" and lands on the app's "Page not found". That is safe; only a hand-made URL gets there.
- At 1440 the editor's back link is `lg:hidden` (master-detail), as in the review. Its hidden attributes still agree,
  and Cancel goes to the returnTo.
- At 320/200% the long package names break inside a word because of `[overflow-wrap:anywhere]`. That is the usual
  reflow trade-off and is better than sideways scrolling.

## 1. Scope

`git diff --stat 2bfbbe2 cef9d34` lists 14 files, the 14 that `NAV-C-fix.md` names:
- `library/EditorShell.tsx`, `LibraryPage.test.tsx`, `copy.ts`, `foods/FoodEditor.tsx`, `href.ts`, `href.test.ts`,
  `meals/MealEditor.tsx`, `recipes/RecipeEditor.tsx`;
- `settings/about/AboutPage.tsx`, `LicensesPage.tsx`;
- `docs/notes/NAV-C-fix.md`, `docs/notes/NAV-C.md`, `e2e/nav-backlinks.spec.ts`, `e2e/nutrition-library.spec.ts`.

Nothing is under `features/nutrition/add/`, `apps/web/src/ui/` or `PageHeader.tsx`. The lockfile is the same as
`8a02a8b`'s, so there was no `npm ci`.

## 2. F1 — `backLinkForReturnTo` (`library/href.ts:35-73`, `foods/FoodEditor.tsx:234-237`)

`FoodEditor` uses the derived label only when `!stored && returnTo`. `returnTo` is `safeReturnTo(search.returnTo)`,
so it must start with `/food/` and contain no `//`, backslash, whitespace or control characters. Otherwise the
header defaults stay: `/food/library/foods`, "Custom foods", "Back to Custom foods".

I tried each value as `/food/library/foods/new?name=Probe&returnTo=<encoded value>`. At 390×844 on iphone-webkit I
tapped the visible link. At 1440×900 on desktop-chromium I read the link, which is in the DOM but `lg:hidden`. The
label, name and href were the same at both widths.

| returnTo | Label | Accessible name | Lands on (390, h1) |
|---|---|---|---|
| `/food/2026-12-06/add?meal=breakfast` | Add food | Back to Add food | same URL, "Add to Breakfast · …" |
| `/food/2026-12-06/add` | Add food | Back to Add food | same URL, "Add to Breakfast · …" |
| `/food/2026-12-06` | Food diary | Back to Food diary | same URL, "Food diary, Sun, Dec 6" |
| `/food/2026-12-06/scan` | Scanner | Back to Scanner | same URL, "Scan barcode" |
| `/food/2026-12-06/ask-ai` | Ask AI | Back to Ask AI | same URL, "Ask your AI" |
| `/food/library/foods?q=oats` | Custom foods | Back to Custom foods | same URL, "Food library" |
| `/food/library/recipes?q=chili&archived=1` | Recipes | Back to Recipes | recipes list (see observations) |
| `/food/library/meals` | Saved meals | Back to Saved meals | same URL, "Food library" |
| `/food/library` (other safe path) | Back | Back to previous page | `/food/library/foods`, "Food library" |
| `//evil.example` | Custom foods | Back to Custom foods | `/food/library/foods` |
| `https://evil.example` | Custom foods | Back to Custom foods | `/food/library/foods` |
| `javascript:alert(1)` | Custom foods | Back to Custom foods | `/food/library/foods` |
| `/food\evil` (backslash) | Custom foods | Back to Custom foods | `/food/library/foods` |
| `/food//evil.example` | Custom foods | Back to Custom foods | `/food/library/foods` |
| `/foo` | Custom foods | Back to Custom foods | `/food/library/foods` |

- A new food without a returnTo, and a stored food opened with `?returnTo=…add…`, both keep "Custom foods" /
  "Back to Custom foods" with href `/food/library/foods`, at both widths.
- Cancel with returnTo `/food/2026-12-06/add?meal=breakfast` lands there, and with `/food/2026-12-06` lands on the
  diary. That holds on iphone-webkit and desktop-chromium.
- Save (per 100 g, 300 kcal, 75 g carbohydrate) lands on the same two returnTo values on both projects. The save and
  cancel code (`FoodEditor.tsx:224`, `:230`) is unchanged from `2bfbbe2`.
- Unit coverage: `href.test.ts` covers Add food (with a query), Scanner, Ask AI, Food diary (`/food/<day>`, `/food`),
  the three sections (with a query and a trailing slash) and the fallback. `/food` is reachable through `/food/`,
  which `pathnameOf` trims. `LibraryPage.test.tsx` checks the Add food label and href, the Food diary label and the
  default. Unsafe values are filtered by `safeReturnTo`, which has its own tests, and by
  `nutrition-library.spec.ts:393` (Cancel with `https://evil.example`).

## 3. F2 — `EditorLoading` (`library/EditorShell.tsx:94-101`)

- It renders `<h1 className="sr-only">{backLabel}</h1>` only when `headingLevel === 1` (phone), plus the skeleton.
  All three editors use it in their `stored === undefined` branch: `FoodEditor.tsx:70`, `RecipeEditor.tsx`,
  `MealEditor.tsx`.
- On desktop `headingLevel` is 2, so the only h1 is LibraryPage's "Food library".
- The new `LibraryPage.test.tsx` case really keeps the record loading. It sets `data.customFoods`, `data.recipes`
  and `data.savedMeals` to `undefined`, and the `useRecord` mock (`LibraryPage.test.tsx:193-198`) returns
  `undefined` when the rows are `undefined`. That is the exact loading state of `useLibraryRecord`.
- The test asserts one h1 named "Custom foods", "Recipes" and "Saved meals" on the phone. On desktop
  (`useMediaQuery` true) it asserts one h1, "Food library".
- `npx vitest run href.test.ts LibraryPage.test.tsx --maxWorkers=2`: 2 files, 34 passed (load 78.5).

## 4. F4 — the 320×568 200% sweep (`e2e/nav-backlinks.spec.ts:445-507`)

- It loops over `[...ALL_CASES, long-name food (c104), RETURN_TO_ADD_HREF]`. `ALL_CASES` (`:356`) is STEP3 plus
  STEP4, which includes /about, /about/licenses and /data. On /about/licenses it waits for the notices to load
  before measuring.
- For each case it sets 200% root text, then checks: back link count 1 with the exact label, before the h1, no
  overlap with the h1, at least 44×44, and `documentElement.scrollWidth <= clientWidth`.
- That last check measures real overflow. With `2bfbbe2`'s AboutPage the same measurement gives 336 > 320 (step 7),
  and my probe measured /about/licenses at 681 on the reverted LicensesPage.

## 5. F5 and F6

- Lines over 120 characters: 0 in `e2e/nav-backlinks.spec.ts`, `docs/notes/NAV-C.md`, `docs/notes/NAV-C-fix.md`
  and `e2e/nutrition-library.spec.ts`. The added app lines over 120 are all Tailwind `className` strings, as accepted
  in the review.
- F6: `openLibrary` (`e2e/nutrition-library.spec.ts:48-49`) now waits for the `library-editor` testid and then for
  `getByRole('heading', { level: 1 })`.

## 6. G — /about and /about/licenses

Measured on desktop-chromium at the tip and on builds with `2bfbbe2`'s AboutPage (or LicensesPage) put back.
The numbers are `documentElement.scrollWidth` at a 320 px client width.

| Page, size | Tip | 2bfbbe2 file |
|---|---|---|
| /about 320×568 200%, both schemes | 320; h2 238 px wide, own row under the mark | 336; h2 110 px, clipped |
| /about/licenses 320×568 200%, both schemes | 320; 0 elements past the edge | 681; 33 past the edge |
| /about 390×844 100% | mark at x 29, h2 at x 93, same top 98: side by side | identical |
| /licenses 390×844 100% | cards identical | identical |
| /about 1440×900 | same positions; h2 box 566 vs 399 px wide (`flex-1`) | — |
| /licenses 1440×900 | identical metrics | — |

- iphone-webkit gives the same numbers.
- Pictures:
  - the author's `.shots/NAV-C-fix/index.html` (5 pairs): the About pairs show "Castiron" clipped before and wrapped
    under the mark after; the Licences pairs: see N1;
  - mine, in `.shots/NAV-C-fix-check/` (iphone-webkit): `about-card__320-200-{light,dark}`, `about__390-light`
    ("Castiron v0.1.0" beside the mark) and `licenses-oss-row__320-200-{light,dark}`.

## 7. Break and revert (2 of 2 caught)

All on desktop-chromium; `:511` and `:540` are in `e2e/nav-backlinks.spec.ts`.

| Step | Build | Test | Result | Load |
|---|---|---|---|---|
| `2bfbbe2` `FoodEditor.tsx` back | 0 | F1 (`:511`) | failed: "one Back to Add food link", 0 not 1 | 77.2 |
| restored (`git diff` empty) | — | — | — | — |
| `2bfbbe2` `AboutPage.tsx` back | 0 | G (`:540`) | failed: "/about scrollWidth 336 <= 320" | 78.0 |
| restored (`git diff` empty), rebuilt | 0 | F1 | 1 passed | 66.3 |
| same build | — | G | 1 passed | 70.6 |

I also put back `2bfbbe2`'s `LicensesPage.tsx` once, only to measure the 1440 comparison in step 6, and restored it.
`git diff` was empty afterwards.

## 8. F3

`NAV-C-fix.md` §F3 lists EditorShell on NAV-B's `useBackTarget` as open, to be done by whichever of NAV-B and NAV-C
lands second. It goes to NAV-B's fix round.

## 9 and 10. Runs on the merged branch (`538fdf4`)

Each run is one spec file with `nice -n 10 --workers=1 --retries=0 --trace=off`, against a fresh `npm run build`
(build 0, load 70.3).

| Command | Project | Passed | Failed | Skipped | Load |
|---|---|---|---|---|---|
| `e2e/a11y/axe.spec.ts -g "Food library"` (`:71`, `:210`) | desktop-chromium | 2 | 0 | 0 | 70.8 |
| `e2e/nav-backlinks.spec.ts` | desktop-chromium | 5 | 0 | 0 | 77.2 |
| `e2e/nav-backlinks.spec.ts` | iphone-webkit | 5 | 0 | 0 | 65.9 |
| `e2e/nutrition-library.spec.ts` | iphone-webkit | 7 | 0 | 5 | 65.9 |
| `npm run typecheck` | — | exit 0 | | | 63.7 |
| `LINT_BASE=8a02a8b npm run lint:changed` (31 files) | — | exit 0 | | | 54.3 |
| Vitest `href.test.ts`, `LibraryPage.test.tsx` (`--maxWorkers=2`) | — | 34 | 0 | 0 | 78.5 |

There were no timeouts.

Probe runs (a temporary `e2e/zz-navcf-probe.spec.ts`, now deleted):
- desktop-chromium: 3 passed (load 73.5); the save re-run passed (load 78.6).
- iphone-webkit F1 kinds: complete data (load 70.5). The test failed only on the console guard,
  "Importing a module script failed", raised when my next `goto` cut a lazy load short.
- iphone-webkit save and G: data complete (load 81.1). The G test failed only on the CSP guard from
  `page.screenshot` style injection (a known WebKit capture artefact).

Neither probe failure comes from the app.

## Clean-up

The probe spec, `test-results/`, and `/tmp/navcf-*` are deleted. My `.shots/NAV-C-fix-check/` pictures are kept.
