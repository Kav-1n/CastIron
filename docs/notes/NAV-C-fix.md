# NAV-C fix round (review 67f7cdb)

- **Branch:** `Kav1n/nav-c-backlinks` (no new branch, no merges)
- **Base of fix round:** `2bfbbe2` (`NAV-C` + batch 15b `8a02a8b`)
- **Review source:** `origin/Kav1n/nav-c-review:docs/notes/NAV-C-review.md` (`67f7cdb`)
- **Pictures:** `.shots/NAV-C-fix/index.html` (`iphone-webkit`, 5 before + 5 after PNGs: new food from Add
  food at `390×844` light; `/about` and `/about/licenses` at `320×568` 200% text in light and dark)

## Fixes by finding

### F1 (major, regression) — New-food back link matches `returnTo`

- **Fix:** Added pure `backLinkForReturnTo(returnTo)` in
  `apps/web/src/features/nutrition/library/href.ts` (with copy constants in `library/copy.ts`) that maps
  `/food/<day>/add*` → `"Add food"` / `"Back to Add food"`, `/food/<day>` and `/food` → `"Food diary"` /
  `"Back to Food diary"`, `/food/<day>/scan*` → `"Scanner"` / `"Back to Scanner"`, `/food/<day>/ask-ai` →
  `"Ask AI"` / `"Back to Ask AI"`, library section paths to their section labels, and any other safe path to
  `"Back"` / `"Back to previous page"`. `FoodEditor.tsx` applies this only when creating a new food with a
  safe `returnTo`; without `returnTo` (or when editing a stored food) it keeps `"Custom foods"` /
  `"Back to Custom foods"`.
- **Tests:** Unit tests in `apps/web/src/features/nutrition/library/href.test.ts` and
  `apps/web/src/features/nutrition/library/LibraryPage.test.tsx`; new E2E block in
  `e2e/nav-backlinks.spec.ts` opening
  `/food/library/foods/new?name=Custom%20granola&returnTo=%2Ffood%2F2026-12-06%2Fadd%3Fmeal%3Dbreakfast`.
- **Fail-before proof on `2bfbbe2`:**
  - `desktop-chromium` (load `49.12 53.72 46.89`): FAILED — `Expected: 1, Received: 0` for
    `Back to Add food` (link read `"Custom foods"` / `"Back to Custom foods"`).
  - `iphone-webkit` (load `54.11 54.24 47.42`): FAILED — identical assertion failure (`Expected: 1,
    Received: 0`).
- **Pass-after:** Passed on both `desktop-chromium` and `iphone-webkit`.

### F2 (minor) — Loading state keeps one `<h1>` on phone

- **Fix:** Added `EditorLoading` in `apps/web/src/features/nutrition/library/EditorShell.tsx` rendering
  `<h1 className="sr-only">{backLabel}</h1>` when `headingLevel === 1` (phone) alongside
  `<LoadingSkeleton lines={6} />`, and `<LoadingSkeleton lines={6} />` alone on desktop (`headingLevel === 2`,
  where `"Food library"` is already the page `<h1>`). Wired into `FoodEditor.tsx`, `RecipeEditor.tsx`, and
  `MealEditor.tsx`.
- **Test:** New unit test in `apps/web/src/features/nutrition/library/LibraryPage.test.tsx` holding
  `useRecord` pending (`undefined`) on `/food/library/{foods,recipes,meals}/$id` on phone (single `<h1>` =
  section name) and desktop (single `<h1>` = `"Food library"`).

### F4 (minor, test gap) — Expanded 320×568 200% test

- **Fix:** Updated the `320x568` 200% reflow test in `e2e/nav-backlinks.spec.ts` to loop over all 19 routes
  in `ALL_CASES` (including `/about`, `/about/licenses`, `/data`), plus a seeded long-name custom food
  (`Extra crunchy cinnamon almond buckwheat breakfast granola clusters`) and the F1 `returnTo` URL. Waits
  for OSS notices to finish loading on `/about/licenses` before measuring `scrollWidth`.

### F5 (nit) — Wrap lines ≤ 120 characters

- **Fix:** Wrapped `e2e/nav-backlinks.spec.ts` test titles and new lines to ≤ 120 chars; rewrapped
  `docs/notes/NAV-C.md` so every line is ≤ 120 chars; kept Tailwind class strings in `EditorShell.tsx`
  unchanged as instructed.

### F6 (nit) — `openLibrary` asserts level-1 heading

- **Fix:** Updated `openLibrary` in `e2e/nutrition-library.spec.ts` so the phone-editor branch waits for
  both `[data-testid="library-editor"]` and `page.getByRole('heading', { level: 1 })`.

### G (pre-existing reflow bug) — `/about` and `/about/licenses` at 320×568 200%

- **Fix:**
  - `apps/web/src/features/settings/about/AboutPage.tsx`: wrapped the brand card row with `flex-wrap`, gave
    the text column `min-w-[min(100%,11rem)] flex-1` (keeps `BrandMark` and title side-by-side at
    `390×844` 100%, wraps cleanly beneath `BrandMark` at `320×568` 200% so `"Castiron"` never clips), and
    added `min-w-0` + `[overflow-wrap:anywhere]` on card text.
  - `apps/web/src/features/settings/about/LicensesPage.tsx`: added `min-w-0` on flex wrappers and
    `[overflow-wrap:anywhere]` on dataset attribution/licence links, OSS package names
    (`@internationalized/number@3.6.10`), licence strings, and expanded `<pre>` blocks.
- **Test:** New E2E block in `e2e/nav-backlinks.spec.ts` verifying `document.documentElement.scrollWidth <=
  320` on both `/about` and `/about/licenses` (after OSS notices load) and verifying the `/about` brand
  heading is neither clipped nor overflowing its card.
- **Fail-before proof on `2bfbbe2`:**
  - `desktop-chromium` (load `49.12 53.72 46.89`): FAILED — `/about scrollWidth 336 <= 320` (`Received: 336`).
  - `iphone-webkit` (load `54.11 54.24 47.42`): FAILED — `/about scrollWidth 334 <= 320` (`Received: 334`).
- **Pass-after:** Passed on both `desktop-chromium` and `iphone-webkit`.

### F3 (open, no change now)

- `EditorShell.tsx` still renders its own `<a href>` back link rather than `NAV-B`'s `useBackTarget`
  history stack (not present on this branch). Deferred to whichever of `NAV-B` and `NAV-C` lands second.

## Decisions

- Kept `backLinkForReturnTo` inside `features/nutrition/library/href.ts` so `features/nutrition/add/**`
  stays completely untouched (`B16-FOOD` edits it in parallel) and `PageHeader.tsx` / `apps/web/src/ui/**`
  stay untouched.
- Used `min-w-[min(100%,11rem)]` on the `/about` brand card text column so `390×844` at 100% text stays
  identical (`11rem` = 176 px fits beside the 48 px `BrandMark`) while `320×568` at 200% text wraps the text
  cleanly under the 96 px `BrandMark`.

## Commands, results, and server load

Environment: `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false;
export NPM_CONFIG_AUDIT=false; export E2E_PORT=4966`. Playwright ran one spec per command with
`nice -n 10 --workers=1 --retries=0 --trace=off`; Vitest used `--maxWorkers=2`.

| Check | Result | Load (start) |
| --- | --- | --- |
| Base build (`nice -n 10 npm run build` on `2bfbbe2`) | PASS | `49.12 53.72 46.89` |
| Before shots (`.shots/NAV-C-fix/before/`, `iphone-webkit`) | PASS (5/5) | `48.54 53.46 46.88` |
| Fail-before F1 & G (`nav-backlinks`, `desktop-chromium`) | FAIL 2/2 (expected) | `49.12 53.72 46.89` |
| Fail-before F1 & G (`nav-backlinks`, `iphone-webkit`) | FAIL 2/2 (expected) | `54.11 54.24 47.42` |
| `npx prettier --check` (changed files) | PASS | `68.62 60.27 51.48` |
| Line-length check (> 120 chars, non-Tailwind) | PASS (0 violations) | `68.62 60.27 51.48` |
| Vitest (6 touched test files, `--maxWorkers=2`) | PASS (6/6, 60/60) | `68.62 60.27 51.48` |
| `npm run typecheck` | PASS | `68.62 60.27 51.48` |
| `LINT_BASE=2bfbbe2 npm run lint:changed` | PASS (0 errors) | `68.62 60.27 51.48` |
| Tip build (`nice -n 10 npm run build`) | PASS | `68.62 60.27 51.48` |
| `npm run check:bundle` | PASS (187.76 KB gzip) | `77.49 68.68 56.01` |
| After shots + sheet (`.shots/NAV-C-fix/after/`, `iphone-webkit`) | PASS (5/5) | `72.53 68.13 56.10` |
| `e2e/nav-backlinks.spec.ts` (`desktop-chromium`) | 5 pass, 0 fail, 0 skip | `71.90 68.28 56.52` |
| `e2e/nav-backlinks.spec.ts` (`iphone-webkit`) | 5 pass, 0 fail, 0 skip | `75.64 69.31 57.79` |
| `e2e/nutrition-library.spec.ts` (`iphone-webkit`) | 7 pass, 0 fail, 5 skip | `70.40 71.33 62.68` |
| `e2e/nutrition-library-layout.spec.ts` (`iphone-webkit`) | 7 pass, 0 fail, 5 skip | `85.65 75.42 65.22` |
| `e2e/nutrition-add.spec.ts` (`desktop-chromium`) | 6 pass, 0 fail, 0 skip | `73.49 72.32 60.92` |
| `e2e/settings-general.spec.ts` (`desktop-chromium`) | 7 pass, 0 fail, 0 skip | `70.10 71.62 61.17` |
| `e2e/a11y/reflow.spec.ts` (`desktop-chromium`) | 5 pass, 0 fail, 3 skip | `72.40 72.00 61.95` |
