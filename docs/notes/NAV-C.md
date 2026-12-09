# NAV-C — Consistent header back links across sub-pages (NAV-1 P2)

- **Branch:** `Kav1n/nav-c-backlinks`
- **Base:** `582e214292e6586f9e927fa4d635e3cc668b6c2a` (`refs/coord/batch15b-wip`)
- **Date:** 2026-12-09
- **Pictures:** `.shots/NAV-C/index.html` (57 before + 57 after PNGs: 19 changed routes × `390×844` light, `320×568` 200% text dark, `1440×900` light)

## Outcome

Built proposal **P2** from `docs/qa/NAV-1.md` §5 without changing `PageHeader.tsx` (its prop shape stays untouched for `NAV-B`):

1. **Unified back-link style** on every sub-page owned by `NAV-C`: chevron + visible parent name (`showLabel: true`) + accessible name `"Back to <parent>"` (`ariaLabel`), matching `AccountFlowPage.tsx`, rendered as a real `<a href>` before `<h1>` with a ≥ 44×44 px target. Hidden on desktop (`hideOnDesktop: true` / `lg:hidden`) where the route is a desktop sidebar root or master-detail editor; kept visible on non-sidebar sub-pages (`/check-in`, `/about/licenses`, `/body/photos`, `/train/routines`, `/train/exercises`).
2. **Added missing back links (Step 3):**
   - `/body` → `‹ More` (`Back to More`, hidden on desktop)
   - `/targets` → `‹ More` (`Back to More`, hidden on desktop)
   - `/settings` hub → `‹ More` (`Back to More`, hidden on desktop)
   - `/food/library/foods`, `/food/library/recipes`, `/food/library/meals` → `‹ More` (`Back to More`, hidden on desktop)
   - `/food/library/{foods,recipes,meals}/$id` → real `<a href>` link reading `‹ Custom foods` (`Back to Custom foods`), `‹ Recipes` (`Back to Recipes`), or `‹ Saved meals` (`Back to Saved meals`) in place of the old `"Back"` button; on phone the page's single `<h1>` is the item's name (or `"New custom food"` / `"New recipe"` / `"New saved meal"` on `/new`) and section headings inside the editor step cleanly to `<h2>` so axe `heading-order` stays clean.
   - `/check-in` → keeps Q3F-4's `/today` target, now visible as `‹ Today` (`Back to Today`) on both phone and desktop (since `/check-in` is not a desktop sidebar root).
3. **Unified existing back links (Step 4):**
   - `/settings/$section` (`SettingsHost.tsx`): added `ariaLabel: 'Back to Settings'`.
   - `/account` (`AccountPage.tsx`) and `/diagnostics` (`DiagnosticsPage.tsx`): switched from icon-only `"Back to More"` to `label: 'More'`, `ariaLabel: 'Back to More'`, `showLabel: true`, `hideOnDesktop: true`.
   - `/about` (`AboutPage.tsx`), `/about/licenses` (`LicensesPage.tsx`), `/data` (`DataPage.tsx`): replaced hand-rolled `<header>` elements with shared `<PageHeader sticky ... />` (`‹ More` hidden on desktop for `/about` and `/data`; `‹ About` visible on desktop too for `/about/licenses`).
   - `/body/photos` (`PhotosPage.tsx`): added `ariaLabel: 'Back to Body'`.
   - `/train/routines` (`RoutinesPage.tsx`) and `/train/exercises` (`ExercisesPage.tsx`): switched from icon-only to `label: 'Train'`, `ariaLabel: 'Back to Train'`, `showLabel: true`.
4. **320×568 at 200% text:** Every Step 3 header (and inspected Step 4 headers) fits with zero horizontal scroll, zero back-link/`<h1>` overlap, and ≥ 44×44 targets.

## Files changed

### App source & copy
- `apps/web/src/features/body/BodyPage.tsx` — add `‹ More` (`Back to More`, `hideOnDesktop: true`)
- `apps/web/src/features/body/photos/PhotosPage.tsx` — add `ariaLabel: 'Back to Body'`
- `apps/web/src/features/targets/TargetsPage.tsx` — add `‹ More` (`Back to More`, `hideOnDesktop: true`)
- `apps/web/src/features/targets/checkin/CheckInPage.tsx` — show `‹ Today` (`Back to Today`, `showLabel: true`, visible on desktop too)
- `apps/web/src/app/SettingsHost.tsx` — add `‹ More` on `/settings` hub (`hideOnDesktop: true`) and `ariaLabel: 'Back to Settings'` on `/settings/$section`
- `apps/web/src/features/nutrition/library/copy.ts` — add `backMoreLabel`, `backMoreAria`, `backLabel`, `backAria`
- `apps/web/src/features/nutrition/library/LibraryPage.tsx` — add `‹ More` on library lists (`hideOnDesktop: true`), omit `"Food library"` `<h1>` on phone item screens, pass `EditorHeaderConfig` (`headingLevel: isDesktop ? 2 : 1`) to editors
- `apps/web/src/features/nutrition/library/EditorShell.tsx` — real `<a href>` back link with section name & `"Back to <section>"`, dynamic `<h1>`/`<h2>` heading, `30rem` single-row breakpoint for wider section labels, mobile header with back link + `<h1>` on `NotFoundPanel`
- `apps/web/src/features/nutrition/library/ItemsSection.tsx` — optional `headingLevel?: 2 | 3` so section headings follow `<h1>` → `<h2>` on phone and `<h2>` → `<h3>` on desktop
- `apps/web/src/features/nutrition/library/foods/FoodEditor.tsx` — pass stored item name as title, propagate `EditorHeaderConfig` and `returnTo` href
- `apps/web/src/features/nutrition/library/recipes/RecipeEditor.tsx` — pass stored item name as title, align section heading level (`h2` on phone, `h3` on desktop)
- `apps/web/src/features/nutrition/library/meals/MealEditor.tsx` — pass stored item name as title, align section heading level (`h2` on phone, `h3` on desktop)
- `apps/web/src/features/account/AccountPage.tsx` — unify `‹ More` (`showLabel: true`, `ariaLabel: 'Back to More'`, `hideOnDesktop: true`)
- `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx` — unify `‹ More` (`showLabel: true`, `ariaLabel: 'Back to More'`, `hideOnDesktop: true`)
- `apps/web/src/features/settings/about/AboutPage.tsx` — switch hand-rolled `<header>` to shared `<PageHeader>` (`‹ More`, `hideOnDesktop: true`)
- `apps/web/src/features/settings/about/LicensesPage.tsx` — switch hand-rolled `<header>` to shared `<PageHeader>` (`‹ About`, visible on desktop)
- `apps/web/src/features/settings/data/DataPage.tsx` — switch hand-rolled `<header>` to shared `<PageHeader>` (`‹ More`, `hideOnDesktop: true`)
- `apps/web/src/features/training/routines/RoutinesPage.tsx` — unify `‹ Train` (`ariaLabel: 'Back to Train'`, `showLabel: true`)
- `apps/web/src/features/training/exercises/ExercisesPage.tsx` — add `showLabel: true`

### Tests
- `e2e/nav-backlinks.spec.ts` (**new**) — Step 7 verification on `desktop-chromium` and `iphone-webkit`
- `apps/web/src/features/targets/TargetsPage.test.tsx` — mock `@tanstack/react-router` `Link` for the new `<PageHeader backLink>`
- `apps/web/src/features/nutrition/library/LibraryPage.history.test.tsx` — mock `@tanstack/react-router` `Link`
- `apps/web/src/features/nutrition/library/LibraryPage.test.tsx` — mock `Link`, verify phone `<h1>` (item name + creator) vs desktop `<h2>` under `<h1>Food library</h1>`
- `apps/web/src/features/nutrition/library/foods/FoodEditor.scan.test.tsx` — update back control query from `button` (`Back to list`) to `link` (`Back to Custom foods`)
- `e2e/nutrition-library-layout.spec.ts` — updated tests that pinned the old food-library editor header: (a) editor heading is now `h1` on phone (`< 1024px`) and `h2` on desktop; (b) stored item title is the item's name (`Zorblat granola` / `Zorblat loaf` / `Zorblat lunch`); (c) back control is `<a aria-label="Back to <section>">` instead of `<button aria-label="Back to list">` with `30rem` (`480px`) single-row breakpoint; (d) picker test waits for `[data-testid="library-editor"]` on `/recipes/new` instead of `<h1>Food library</h1>`.
- `e2e/nutrition-library.spec.ts` — updated tests that pinned the old phone editor heading: (a) `openLibrary` waits for `[data-testid="library-editor"]` when opening an editor URL directly on phone; (b) `'New custom food'` heading assertion checks `level: 1` on phone (`< 1024px`) and `level: 2` on desktop.
- `e2e/settings-general.spec.ts` — updated line 670 from `/^Settings$/` to `/^Back to Settings$/` to match the new `ariaLabel` added in Step 4.
- `e2e/visual/nav.visual.ts` — verified no edits required: `readScreen()` already detects `<a href>` header chevron/back links with `aria-label="Back to ..."` and none of the tap-count jobs broke.

## Decisions

- **Desktop food-library `<h1>` (master-detail):** On desktop (`≥ 1024px`), `LibraryPage` shows the list column and the editor side by side, so the page keeps `"Food library"` as its single `<h1>` (with the list back link hidden via `hideOnDesktop: true` because Food Library is a desktop sidebar root) and the editor renders the item's name as an `<h2>` with no back link (`lg:hidden`). On phone (`< 1024px`), opening an item unmounts the `"Food library"` `<PageHeader>` so the editor header carries the page's single `<h1>` (the item's name) preceded by the section back link (`‹ Custom foods`, `‹ Recipes`, or `‹ Saved meals`), and inner section headings (`Ingredients`, `Items`, `Nutrition`) automatically drop from `<h3>` to `<h2>` so WCAG/axe `heading-order` stays valid on both viewports.
- **Real `<a href>` in `EditorShell`:** Used an `<a href={backHref}>` that calls `onBack()` on unmodified primary click (preserving draft cleanup, `returnTo`, and modifier-click new-tab behaviour) so VoiceOver rotor and keyboard users see a real link rather than a button (`NAV-1.md` §5 P2).
- **`/check-in` on desktop:** Kept `‹ Today` visible on desktop (removed Q3F-4's `hideOnDesktop: true`) because `/check-in` is not a desktop sidebar root, following Step 2's rule.

## Tap counts before and after (NAV-1 P2)

| Flow | Phone (390×844) before | Phone (390×844) after | Desktop (1440×900) before | Desktop (1440×900) after |
|---|---:|---:|---:|---:|
| Back from `/body`, `/targets`, `/settings`, `/food/library/{foods,recipes,meals}` to `More` | none (tab bar → More, 1–2+ taps / dead end in PWA) | **1** (`‹ More` header link) | sidebar (1) | sidebar (1, unchanged) |
| Back from `/food/library/{foods,recipes,meals}/$id` to section list | 1 (vague `"‹ Back"` button, kept `"Food library"` `h1`) | **1** (`‹ Custom foods` / `‹ Recipes` / `‹ Saved meals` link, item name as `h1`) | master-detail (0) | master-detail (0, unchanged) |
| Back from `/check-in` to `Today` | 1 (icon-only chevron from Q3F-4) | **1** (`‹ Today` labelled link) | none (hidden on desktop; sidebar Today = 1) | **1** (`‹ Today` labelled link + sidebar) |
| Back from `/settings/$section`, `/account`, `/diagnostics`, `/about`, `/about/licenses`, `/data`, `/body/photos`, `/train/routines`, `/train/exercises` | 1 (mixed icon-only / missing `ariaLabel`) | **1** (unified `‹ <Parent>` + `"Back to <Parent>"`) | 1 (sidebar or header) | 1 (unchanged; consistent style) |

No job gets longer.

## Fail-before proof (base build `582e214`)

Ran `e2e/nav-backlinks.spec.ts` against a fresh production build of base `582e214` before any source edits:

- **`desktop-chromium`** (load `20.47 22.07 22.12`): **3 failed / 0 passed** (exit 1)
  - Test 1 (`phone 390x844`): `/body: one visible back link "Back to More"` — `Expected: 1, Received: 0`
  - Test 2 (`desktop 1440x900`): `/food/library/foods/<id>` — `heading level 2 "Overnight oats blend"` not found (rendered `"Edit custom food"`)
  - Test 3 (`320x568 200%`): `/body @ 320x568 200%: back link visible` — `Expected: 1, Received: 0`
- **`iphone-webkit`** (load `15.66 20.59 21.61`): **3 failed / 0 passed** (exit 1) — identical 3 product assertion failures.

## Commands run, results, and server load

Every run used `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4966`, Vitest `--maxWorkers=2`, and Playwright `nice -n 10 --workers=1 --retries=0 --trace=off`.

| Check | Result | Load average (at start) |
|---|---|---|
| Base build (`nice -n 10 npm run build` at `582e214`) | PASS | `18.89 19.95 21.30` |
| Before shots (`.shots/NAV-C/before/`, 57 PNGs) | PASS (57/57) | `24.22 23.03 22.39` |
| Fail-before `e2e/nav-backlinks.spec.ts` (`desktop-chromium`) | FAIL 3/3 (expected) | `20.47 22.07 22.12` |
| Fail-before `e2e/nav-backlinks.spec.ts` (`iphone-webkit`) | FAIL 3/3 (expected) | `20.92 22.40 22.23` |
| `npx prettier --check` (27 changed files) | PASS | `39.27 44.71 42.74` |
| `npm run typecheck` (all workspaces + `e2e`) | PASS | `46.44 40.68 39.59` |
| `LINT_BASE=582e214 npm run lint:changed` (27 files) | PASS (0 errors, 0 warnings) | `39.27 44.71 42.74` |
| `npx vitest run --maxWorkers=2` (14 touched unit test files) | PASS (14/14 files, 168/168 tests) | `38.85 44.54 42.70` |
| Final build (`nice -n 10 npm run build`) | PASS | `42.67 40.48 39.58` |
| `npm run check:bundle` | PASS (`187.75 KB` gzip, `12.25 KB` headroom) | `42.67 40.48 39.58` |
| After shots + contact sheet (`.shots/NAV-C/after/`, 57 PNGs + `index.html`) | PASS (57/57) | `54.05 37.96 28.43` |
| `e2e/nav-backlinks.spec.ts` (`desktop-chromium`) | PASS (3/3, 23.3s) | `38.07 43.39 42.41` |
| `e2e/nav-backlinks.spec.ts` (`iphone-webkit`) | PASS (3/3, 45.9s) | `31.22 41.29 41.73` |
| `e2e/nutrition-library-layout.spec.ts` (`desktop-chromium`) | PASS (12/12) | `47.56 45.84 42.27` |
| `e2e/nutrition-library.spec.ts` (`desktop-chromium`) | 11/12 passed; 1 pre-existing fail (see Open issues) | `46.91 45.47 42.47` |
| `e2e/body-measure.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS | `33.27 38.65 42.93` |
| `e2e/body-photos.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS | `33.21 38.04 42.55` |
| `e2e/body-weight.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS | `31.23 36.55 41.81` |
| `e2e/targets-editor.spec.ts` (`desktop-chromium`) | 13/14 passed; 1 pre-existing fail (see Open issues) | `50.81 46.14 42.13` |
| `e2e/checkin-flow.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS | `17.07 31.55 39.74` |
| `e2e/checkin-states.spec.ts` (`desktop-chromium`) | PASS (12/12) | `50.61 45.52 41.75` |
| `e2e/settings-general.spec.ts` (`desktop-chromium`) | PASS (7/7) | `52.60 44.89 41.37` |
| `e2e/account-flows.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS | `22.40 28.39 37.75` |
| `e2e/account-safety.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS | `19.49 26.81 36.68` |
| `e2e/data-portability.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS | `29.82 28.16 36.56` |
| `e2e/about-diagnostics.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS (5/5) | `36.55 29.86 36.94` |
| `e2e/training-routines.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS (6/6) | `33.08 29.60 36.67` |
| `e2e/training-library-gyms.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS (6/6) | `34.69 30.43 36.57` |
| `e2e/page-header.spec.ts` (`desktop-chromium`, via `heavy.sh`) | PASS (2/2) | `49.83 35.49 37.89` |

## Open issues (pre-existing on base `582e214`, outside `NAV-C` scope)

1. **`e2e/nutrition-library.spec.ts:384`:** Test asserts `page.getByText('We could not find that item')`, whereas `apps/web/src/features/nutrition/library/copy.ts:19` on base `582e214` already uses contracted `"We couldn't find that item"` (from Q3-2-15; `LibraryPage.test.tsx:436-437` explicitly asserts the contraction). Left untouched as outside header scope.
2. **`e2e/targets-editor.spec.ts:589`:** At `320×568 @ 200%`, `Shift+Tab` from `Save targets` focuses the `"Lightly active"` radio input (`activeTop: 234`, `activeBottom: 247`) while its 402 px `<label>` extends to `bottom: 637 > 568` with the mobile summary bar `static` at `barBottom: -7813` (8,000 px below `TargetsPage`'s non-sticky header). Untouched by `NAV-C`; `TargetsEditor.tsx` and radio-group styling were not edited.

## Batch 15b merge

- **Merge commit:** `639b5b8eebc61e890ea1aa1246e274535af86d38` (`git merge --no-ff refs/coord/batch15b`, where `refs/coord/batch15b` = `8a02a8b99b5a2ee0141f72d3593e9cbf3d52b22b`)
- **Conflicts:** None (`ort` auto-merged `apps/web/src/features/training/exercises/ExercisesPage.tsx` and `e2e/nutrition-library.spec.ts` cleanly). Verified `FIX-K85-K86`'s `showTitle` prop on `ExerciseDetailView` in `ExercisesPage.tsx` is preserved (diff vs `8a02a8b` is only `+ showLabel: true`), and `AccountPage.tsx` touches only `<PageHeader backLink>` (lines 198–210, leaving the recovery-kit link untouched for `B16-SYNC`).
- **Disk before / after `npm ci`:** `14G` free on `/` both before and after `npm ci`.

| Check (post-merge `639b5b8`) | Result | Load average (start) |
|---|---|---|
| `nice -n 10 npm ci` | PASS (688 packages, 49 s) | `29.93 34.29 38.74` |
| `npm run typecheck` | PASS | `35.36 35.11 38.78` |
| `LINT_BASE=refs/coord/batch15b npm run lint:changed` | PASS (27 files, 0 errors, 0 warnings) | `39.72 36.38 39.00` |
| `nice -n 10 npm run build` | PASS | `41.36 37.19 39.18` |
| `npm run check:bundle` | PASS (`187.76 KB` gzip, `12.24 KB` headroom) | `43.34 37.74 39.34` |
| `e2e/nav-backlinks.spec.ts` (`desktop-chromium`) | PASS (3/3, 1.1 m) | `40.12 37.40 39.19` |
| `e2e/nav-backlinks.spec.ts` (`iphone-webkit`) | PASS (3/3, 1.2 m) | `47.63 40.05 39.98` |
| `e2e/nutrition-library.spec.ts` (`desktop-chromium`) | **PASS (12/12, 1.6 m)** — K88 contraction fix in batch 15b resolved the prior failure | `47.17 42.48 40.88` |
| `e2e/targets-editor.spec.ts` (`desktop-chromium`) | 13/14 passed, 1 failed (`:589`, same pre-existing 402 px `"Lightly active"` radio label clipped at 320×568 200% with static summary bar at `barBottom: -7813`) | `41.97 41.82 40.82` |
| `e2e/a11y/axe.spec.ts` (`desktop-chromium`) | 21 passed, 1 skipped (`:19`), 2 failed — **only** the two known batch 15b **R-1** timeouts (`:71` empty food library routes and `:210` loaded Food library routes timing out at 90 s in `navigateSpaAndWaitForHeading`); all other 21 axe sweeps (light, dark, high-contrast, forced-colors, dialogs, error states) passed clean | `38.54 36.72 36.75` |
| `e2e/a11y/reflow.spec.ts` (`desktop-chromium`) | PASS (5 passed, 3 skipped, 0 failed, 47.7 s) | `45.70 37.25 36.91` |

## iPhone check for Kavin

Open Castiron from your **iPhone Home Screen** (standalone PWA, no Safari toolbar):

1. Tap **More** → **Body & Weight**. Check that `< More` sits above/beside **Body**, tap `< More`, and confirm you return to **More**.
2. Tap **Targets & Check-in**. Check `< More` at the top, tap it, and confirm you return to **More**.
3. Tap **Settings**. Check `< More` on the Settings list, tap any section (e.g. **Units & Display**), tap `< Settings` to return to Settings, then tap `< More` to return to **More**.
4. Tap **Food Library** (check **Foods**, **Recipes**, and **Meals** tabs). On each tab check `< More`, then open one item (or tap `+ New …`): confirm the page title is the item's name and the top-left link says `< Custom foods`, `< Recipes`, or `< Saved meals`. Tap it to return to the list, then `< More` to return to **More**.
5. Open **Today**, tap **Review** on the weekly check-in card (or open `/check-in` from Targets), check `< Today` at the top, and tap it to return to **Today**.
6. On two or three of those pages (e.g. Body, Settings, a Custom food), **swipe from the left edge of the screen** to see whether iOS Home Screen edge-swipe navigates back smoothly alongside the header link.
