# B5a — Food diary, add food, food search, water: hand-off note

## Outcome
B5a is done on `Kav1n/b5a-food-diary`. It adds the food diary (`/food/$day`), Add Food (`/food/$day/add`, with the
search, recent, frequent, mine and quick tabs and natural-text multi-add), the local search worker, water, day
completeness, the micronutrient drawer, multi-select (delete, move, copy, save as meal), the Today nutrition and water
cards, the quick actions, the `/food` commands and the Diary settings section. Pure serving math and `foodUsage`
derivation are new files in `packages/core/src/nutrition/`.

## Files changed
- `apps/web/src/features/nutrition/**` (no `scan/` or `library/`):
  - `index.ts` (contributions and exports), `routes.tsx`, `lazy.tsx`, `commands.ts`, `commandChannel.ts`;
  - `data.ts` (every diary write), `usage.ts`, `format.ts`, `numbers.ts`, `returnTo.ts`, `useCurrentDay.ts`,
    `useMediaQuery.ts`;
  - `diary/`: `DiaryPage`, `EntryList`, `EntryEditSheet`, `BulkBar`, `CompletenessPill`, `DayPickerDialog`,
    `MicrosSheet`, `WaterPanel`, `micros.ts`;
  - `add/`: `AddFoodPage`, `ServingPicker`, `ServingFields`, `QuickAddForm` with `quickAdd.ts`, `MultiAddPanel` with
    `multiAdd.ts`;
  - `components/`: `MacroSummary`, `FoodRow`, `ProvenancePill`, `EntryBadges`;
  - `search/`: `client.ts` (comlink client), `perf.ts` and `perfEntry.ts` (performance harness);
  - `settings/DiarySettingsSection.tsx`, `today/NutritionCard.tsx`, `today/WaterCard.tsx`;
  - unit and component tests next to each module.
- `apps/web/src/workers/search.worker.ts` and `search.worker.test.ts`.
- `packages/core/src/nutrition/serving.ts`, `usage.ts`, their tests, and two export lines in `index.ts`.
- `e2e/nutrition-diary.spec.ts`, `nutrition-add.spec.ts`, `nutrition-today.spec.ts`, `nutrition-search-perf.spec.ts`,
  and from the fix round `nutrition-edit.spec.ts`, `nutrition-search.spec.ts`, `nutrition-wellbeing.spec.ts`,
  `nutrition-links.spec.ts`; `e2e/fixtures/nutrition/` (`records.ts`, `searchPerf.ts`, `axe.ts`, `toast.ts`, `shots.ts`).
- `vitest.config.ts`: one line (coverage floor for the nutrition feature, see `_feature-common.md`).
- After the integration merge (74d0181): `components/MacroSummary.tsx` imports `ToggleButton` from `@/ui/ToggleButton`.

- After the review of the spec against the code (this round):
  - `add/multiAdd.ts` now parses with core's `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })`
    (`parseMultiAdd`); the old local grammar is gone. `choiceFor(food, amount)` maps core's `FoodLineAmount`.
  - `add/quickAdd.ts` now builds the entry with core's `quickAddEntry` after reading each field with `readDecimal`
    (core `parseDecimal` with `decimalSeparatorFor(locale)`). The local 1.25 ratio is gone; core's
    `LABEL_ENERGY_TOLERANCE` decides `macrosExceedEnergy`.
  - `add/RowSearch.tsx` (new): "Search again" for one review row (D1 `food.md` Route 3, no-match row and food swap).
  - `add/MultiAddPanel.tsx`: uses the above; an edited row that now names several foods becomes several rows.
  - `diary/EntryList.tsx` (accessible-name spacing), `diary/MicrosSheet.tsx` (definition list flattened for axe),
    `lazy.tsx` (unused lazy wrappers removed), `index.ts` (pure re-exports instead of lazy wrappers).
  - `e2e/fixtures/nutrition/axe.ts` and `toast.ts` (new helpers), and the three E2E specs use them.
  - `lazyChunk.ts` and `lazyChunk.test.tsx` (new): `retryableLazy(load)` wraps each card and settings lazy import (the
    error boundary's Try again imports the chunk again), on top of `quietChunk(load)`: a chunk download cancelled
    because the page is unloading (WebKit: "Importing a module script failed") stays pending instead of reaching an
    error boundary; any other failure still rejects after `CHUNK_FAILURE_GRACE_MS` (1.5 s), and a failure held during
    `pagehide` rejects on `pageshow`. Found by `e2e/shell.spec.ts:329` on iPhone WebKit, which leaves Today while the
    cards load.

## Edits outside the allowed paths (approved by the coordinator)
- `apps/web/src/app/Shell.test.tsx`: the test "redirects `/` to `/today`, ... and empty Today hub" now builds its
  registry from `ALL_FEATURE_CONTRIBUTIONS` with `todayCards: []` (import line 13 and the test's setup), the exact
  lines B7a1 (d457265) and B7a2 (d2abcf5) use, so the three branches merge cleanly. The assertions are unchanged.
  Reason: the B5a Nutrition and Water cards replace the empty hub, so the old test failed every time.
- `apps/web/src/db/read/foods.ts`: new `listFoodCache()` (every `foodCache` row, without touching `lastUsedAt`) for
  the search worker (review item 10), with its test in `apps/web/src/db/foodCache.test.ts`.

## Commands and results (first round)
The fix round's CI run is under "Fix round" at the end.

All with `. .\scripts\env.ps1` and `$env:E2E_PORT = '4940'`, on a machine shared with five or six other CI runs.
- `npm run ci` on f0b88ed (final code), 03:12-03:34: format:check, lint, typecheck pass;
  `test:coverage` **121 files, 2410 passed, 1 skipped**; build passes; `check:bundle` PASS (195.63 KB); `e2e` 128
  passed, 6 skipped, 19 failed, so CI exited 1 at e2e. `npm run audit` run separately afterwards: exit 0 (4
  moderate, none high, all pre-existing).
  - 18 of the 19 were WebKit tests that hit the 60 s test timeout or a visibility wait under load (14 nutrition tests
    and 4 shell tests); the 19th was `db-perf.spec.ts:93` on desktop-chromium (query budget under load).
  - Rerun alone, one worker: `npx playwright test e2e/nutrition-add.spec.ts e2e/nutrition-diary.spec.ts
    e2e/nutrition-today.spec.ts --project=desktop-webkit --project=iphone-webkit --workers=1`: **18 passed**.
    `npx playwright test e2e/db-perf.spec.ts --project=desktop-chromium --workers=1`: **1 passed**.
  - Shell spec rerun alone: see the last bullet.
- Previous full run on c5f368f (02:06-02:21, before the two fixes below): unit 2404 passed, 1 skipped, 1 failed
  (`Shell.test.tsx` empty hub, fixed by the approved edit); E2E **146 passed, 6 skipped, 1 failed**: every nutrition
  spec passed in all three projects, the one failure was `shell.spec.ts:329` on desktop-webkit (see below);
  `npm audit --audit-level=high` exit 0.
- Coverage (vitest v8): all files 95.28% statements, 96.44% lines; `features/nutrition` 92.3% statements, 89.88%
  branches, 88.12% functions, 94.58% lines (floor met); `packages/core/src/nutrition` 97.86% statements, 99.3% lines.
- Search performance (`nutrition-search-perf.spec.ts`, Chromium): 13,600 foods, 240 mixed queries: p50 5.8 ms,
  p95 19.7 ms, max 38.3 ms, index build 346 ms; the served fixture bundle p95 0.5 ms. The spec skips on WebKit (the
  budget is defined for Chromium), which is 4 of the 6 skipped tests.
- `e2e/shell.spec.ts:329` ("no horizontal overflow at 320 px and 720 px"), WebKit only, not a B5a spec:
  - before `lazyChunk.ts`: iPhone WebKit failed with `console.error: TypeError: Importing a module script failed`
    (a Today card chunk cancelled by the next `page.goto`). That came from B5a and is fixed (see Files changed).
  - after the fix, rerun alone with one worker (twice): 33 passed and 1 failed (desktop-webkit), then 31 passed and 1
    failed (iphone-webkit), with `pageerror: Fetch API cannot load
    http://localhost:4940/data/exercises.5e0eec65f8a7.json due to access control checks.` and
    `.../data/foods-generic.93c38237a5f6.json` respectively. That is the boot catalog load (`db/catalog.ts`, started by
    `main.tsx`) being cancelled by the navigation, which WebKit reports as a page error. Not B5a code; see follow-ups.

## Bundle (initial route, gzip, `npm run check:bundle`, first round)
The fix round's figure after the B4c merge is under "Fix round": **174.83 KB**.
- Before B5a: 191.83 KB (integration base); integration after the 74d0181 fix: 191.61 KB.
- After B5a (f0b88ed): **195.63 KB**, PASS with 4.37 KB headroom (budget 200 KB, ADR-0002).
- The entry carries only `index.ts`, `routes.tsx`, `lazy.tsx` with `lazyChunk.ts`, `commands.ts` and `returnTo.ts`
  (about 4.5 KB raw before gzip), plus small shared code the bundler hoists into the entry; no `@/db` import and no
  data module (`data.ts`, `usage.ts`, `db/write`) is in the entry chunk.

## Decisions
- **Lazy per route and per card.** `/food/$day` and `/food/$day/add` are lazy route components, and the Today cards
  and the Diary settings section are `React.lazy` wrappers in `lazy.tsx`. The eager code is only `index.ts`
  (contributions and pure re-exports), `routes.tsx` (route definitions and search parsing), `lazy.tsx`, `commands.ts`
  and `returnTo.ts`. Nothing in the entry imports `@/db` statically; no data module (`data.ts`, `usage.ts`, `db/write`)
  is in the entry chunk (checked by sourcemap and by a string scan of the entry chunk).
- **Pure re-exports in `index.ts`.** `MacroSummary`, `FoodRow`, `ProvenancePill`, `ServingPicker`, `QuickAddForm`,
  `MultiAdd` (with their props types, `QuickAddSubmit`, `ReviewLine`), `entryInput`, `logEntries` and the types
  `DiaryEntryRecord`, `DiarySection`, `EntryFlags`, `EntryPlacement`. Re-exports are tree-shaken from the entry
  because no eager module uses them.
- **Multi-add parsing is core's.** `parseMultiAdd(text, locale)` in `add/multiAdd.ts` is a thin wrapper over
  `parseFoodLines` that always passes `decimalSeparatorFor(locale)` (de-DE `1,500 kg` is 1.5 kg). `tooLong`
  (`NOTE_MAX`, 2,000 characters) and `tooManyItems` (`FOOD_LINES_MAX`, 50, dictation sentences included) block before
  any matching. `missingFood` and `invalidQuantity` (`0 g rice`, `-1 egg`, `2-3 eggs`, `1 lb 2 g steak`) stay in the
  review list as editable rows with D1's copy and are left out of `Add all (n)`. Tests: `add/parsing.test.ts`.
- **Amount to serving.** `choiceFor` maps `measure` to g/oz/ml/fl oz, `count` to the food's usual serving times the
  count, and `portion` to the food's matching portion (`cup`, `tbsp`, `tsp`, size words and so on, with spelled-out
  synonyms), else to millilitres for cup/tbsp/tsp when the food has a density, else to the usual serving times the
  count. A food that can't be measured that way shows "This food can't be measured that way. Try grams or servings,
  for example 1 serving." (my copy; D1 has none for this case).
- **Quick add is core's.** `checkQuickAdd` reads each field with `readDecimal` (core `parseDecimal` plus
  `decimalSeparatorFor`), shows per-field errors next to each field, then calls `quickAddEntry` for the totals, the
  `energy.derived` flag (stored as `flags.energyDerived`) and the warnings. `zeroEnergyWithMacros` wins over
  `macrosExceedEnergy` (core lists it first). The label limit is core's `NAME_MAX` after `normalizeText`.
- **Search again.** Every review row that names a food has "Search again", which opens a search box prefilled with the
  row's food name and up to five local food matches (saved meals are not offered). Picking one swaps the food and
  keeps the parsed amount. "Create food" on a no-match row is B5b-2's link (its spec, item 4).
- **`flags.energyDerived` (proposal for core).** Quick-add entries whose energy was worked out from the macros carry
  `flags.energyDerived: true` (only when true), so the diary shows "from macros". The schema accepts the extra flag
  today; I propose B1 adds it to `DiaryEntry.flags` explicitly.
- **Saved-meal limits copy** (`data.ts` `SAVE_MEAL_PROBLEM_TEXT`; D1 has no copy yet, please add it to `content.md`):
  - `tooMany`: "A saved meal holds up to 30 items."
  - `tooLarge`: "This saved meal is over the 40 KB sync limit. Split it into two smaller meals." (matches B5b-2).
  - `empty`: "Select at least one food to save as a meal."
  The would-be record is measured with `canonicalByteLength` against `MAX_RECORD_BYTES` minus
  `ENVELOPE_ALLOWANCE_BYTES` (1 KB) before the write, and Save is disabled with the reason when it would not fit.
- **E2E helpers.** `e2e/fixtures/nutrition/toast.ts` `toast(page, text)` scopes toast lookups to the "Notifications"
  region (the live announcer repeats the text). `e2e/fixtures/nutrition/axe.ts` `expectAxeClean(page)` runs the shared
  `expectNoAxeViolations` directly (the K33 live-announcer mask was removed in the polish round). NU-3 focuses Undo
  before the axe pass, which pauses the 8 s toast timer (`ui/Toast.tsx` pauses on focus and hover), so the toast is
  still there for the assertion on slow WebKit runs.
- **Offline re-edit of an ml entry.** An entry logged in millilitres can be re-edited offline from its snapshot alone,
  with no catalog or food lookup. The snapshot fields that carry it are `per` (the nutrients per basis amount and
  unit), `qty` and `unit` (what the user chose), `resolvedQty` (the grams that choice resolved to) and `portions`
  (the food's named portions). The density is recovered as `resolvedQty` g / `qty` ml (or the reverse for a gram
  entry of a food with a density). Code: `snapshotDensity`, `snapshotLoggable`, `rescaleSnapshot` and
  `servingOptionsFor` in `packages/core/src/nutrition/serving.ts`; tests at `serving.test.ts:281` and `:318`.
- **`calcVersion`.** `foodUsage` rows are derived with `FOOD_USAGE_CALC_VERSION = 2` (`features/nutrition/usage.ts`).
- **Micros wording.** Missing data reads "Data incomplete (1 of 2 entries missing)" (`diary/micros.ts`), never zero.

## Seams for B5b (scan and library)
- Routes: `routes.tsx` `DAY_CHILD_ROUTES` (add the `scan` child here; each factory receives the `/food/$day` route) and
  `FOOD_ROUTES` (add `/food/library/*` here). `RouteFactory = (parent: AnyRoute) => AnyRoute`.
- Return paths: `returnTo.ts` `safeReturnTo(value)` (same-origin, `/`-rooted, at most `RETURN_TO_MAX` = 512) and the
  plain parser `parseReturnTo(value)` for a route's search parser (no zod in eager code).
- `features/nutrition/scan/` and `features/nutrition/library/` are untouched.

## Seams for B5c (Ask your AI), per `B5c.md` lines 35-36
### `/food/$day` child-route seam
`apps/web/src/features/nutrition/routes.tsx`: `DAY_CHILD_ROUTES: readonly RouteFactory[]` and
`type RouteFactory`. Add an `askAiRoute` factory next to `addRoute`; it gets the day route as `parent`, so its path is
`ask-ai` and it can read `$day`. Validate its search with a plain parser like `parseAddFoodSearch` (section, `returnTo`) that returns every key it
owns (`undefined` when invalid), and have the page apply it to `useSearch({ strict: false })` (item 17).
### Quick tab and Multi-Add components
- `add/QuickAddForm.tsx`: `QuickAddForm` (`QuickAddFormProps`: `sections`, `sectionId`, `energyUnit`, `numbersLight`,
  `initial?: QuickAddDraft`, `submitLabel?`, `onSubmit(QuickAddSubmit)`), with the rules in `add/quickAdd.ts`
  (`checkQuickAdd`, `EMPTY_QUICK_ADD`, `QuickAddDraft`). It owns no write.
- `add/MultiAddPanel.tsx`: `MultiAdd` (the whole paste, review and add flow), `MultiAddReview` (the editable review
  list on its own: `lines`, `onChange`, `energyUnit`, `numbersLight`, `locale?`), `resolveLines(parsedLines)` (matches
  on the search worker and builds rows) and `type ReviewLine` (`key`, `text`, `resolvedText`, `snapshot`, `error`,
  optional `query` and `amount`). Parse first with `parseMultiAdd(text, locale)` from `add/multiAdd.ts`.
- `MultiAdd`, `QuickAddForm`, `ReviewLine` and `QuickAddSubmit` are also re-exported from `features/nutrition/index.ts`.
### Review and save API
`data.ts`: `entryInput(snapshot, placement)` builds one diary-entry input; `EntryPlacement` carries `day`, `sectionId`,
`loggedAt` and `flags` (`EntryFlags`: `checkLabel`, `estimated`, `energyDerived?`). `logEntries(items, where)` writes
every item in one `putMany` and shows one Undo toast ("Added {n} foods to {where}"); it resolves to the new ids or
`null` on failure (it then shows "Couldn't save entry. Try again."). For AI rows pass `flags: { estimated: true }`.
### Undo toast
`data.ts` private `undoToast(message, undo)` calls `pushToast({ variant: 'undo', durationMs:
DEFAULT_UNDO_DURATION_MS })` from `@/ui/Toast` (8 s, paused on hover and focus). Every B5a write that can be undone
goes through it; `logEntries` is the one B5c needs, so B5c gets the same toast without touching it.
### Estimated badge
`components/EntryBadges.tsx`: `EntryBadges({ kinds })` (the chips), `EntryBadgeNotes({ kinds })` (the plain
explanations in the edit sheet), `entryBadgeKinds(flags)` (flags to kinds) and `ENTRY_BADGE_TEXT` (label and
explanation per kind; `estimated` reads "Estimated"). An entry saved with `flags.estimated: true` shows the badge in
the diary and the edit sheet automatically.

## Console-guard allowances
One, approved by the coordinator for this test only: `e2e/nutrition-today.spec.ts`, describe "Today offline", test
"[NU-1] Today: a card whose chunk fails to load offers Try again, which loads it". It aborts the NutritionCard chunk on
purpose, so the browser logs the failed fetch. Pattern: `/\/assets\/NutritionCard-[\w-]+\.js|Importing a module
script failed/` (Chromium names the chunk; WebKit logs the generic message), set with `test.use` inside that describe
only, with the reason in a comment. It is one regex because Playwright reads a two-item array in `test.use` as a
`[value, options]` fixture tuple. Every other nutrition test runs with no allowance.

## Open issues
- WebKit under heavy machine load: axe passes can take 10-60 s. NU-1 Today has `test.setTimeout(60_000)`; the specs
  pass, but a loaded runner can still time out. Rerun before treating a WebKit timeout as a bug.
- `components/MacroSummary.tsx` and `components/FoodRow.tsx` are generic enough to become `ui` components later.
- "Create food" on a no-match multi-add row is not shown yet; B5b-2 adds it with the custom food editor.

## Recommended follow-ups
- B1 (core): add `energyDerived?: boolean` to `DiaryEntry.flags` explicitly (see Decisions).
- D1: add the saved-meal limit copy and the unit-mismatch copy above to `content.md`.
- B4a: tighten the ESLint rule for `features/**` so relative or non-normal paths into `db`, `sync` or `app` fail.
- B5b-2: wire "Create food" on multi-add no-match rows (`add/MultiAddPanel.tsx`, next to "Search again").
- B4a / boot: a catalog bundle fetch cancelled by a navigation shows up in WebKit as a page error ("Fetch API cannot
  load …/data/exercises.….json due to access control checks") and trips the console guard in
  `shell.spec.ts:329`. Either let the shell spec wait for the catalog load before navigating, or have the console
  guard ignore cancelled `/data/` fetches with a reason.
- Other features with lazy Today cards (B6a, B7a2) can reuse the `retryableLazy` pattern or move it to `ui`/`lib`.
- ui owner: `ui/Tabs.tsx` should put `outline-none` on the Tabs root (or the global `[data-focus-visible]` rule should
  skip `.react-aria-Tabs`). React Aria's Tabs root uses `useFocusRing({ within: true })`, so it gets
  `data-focus-visible` whenever a field inside a panel has keyboard focus and the global outline rings the whole
  panel. Add Food passes `className="outline-none"` for now (1cace84); it is the only user of `Tabs` today.
- B4a / B4c owner: `e2e/db-liveupdate.spec.ts:45` races the boot catalog load (see Fix round, CI). The test should
  wait for the boot catalog load before installing its post counter, or count only posts after it.
- D1: check the micronutrient button wording; it now reads "Micronutrients" (review item 15), not "Micros".

## Fix round (review `docs/notes/B5a-review.md`, coordinator items 16 and 17)

All on `Kav1n/b5a-food-diary`, after the merge fd6e9a9 and before the B4c merge f1bb44f. Every item from the review is fixed. The accepted deferrals
stay: "Create food" on no-match rows (B5b-2), the D1 copy for saved-meal limits and the unit mismatch, and the
`energyDerived` core proposal.

| # | Commit | What changed | Tests |
|---|---|---|---|
| 1 blocker | 0048d95 | Clock fields (entry edit time, section start times) drop `inputMode="numeric"` (the standard keyboard has `:`), and `clock.ts` reads bare 24-hour times (`730`, `1330`) and `H:MM`/`H.MM`, then shows `HH:MM`. | `clock.test.ts` (4 tests); `EntryEditSheet.test.tsx` "takes a bare 24-hour time from the standard keyboard and shows it as HH:MM", "keeps an invalid time as typed on blur"; `widgets.test.tsx` "takes a bare start time from the standard keyboard…"; E2E `nutrition-edit.spec.ts` [NU-2] types `1330`. |
| 2 blocker | 0048d95, 68f260b | Diary settings group headings sit one level below the section title (h2 on iPhone, h3 on desktop); `ServingPicker` takes `headingLevel` from its page. | `widgets.test.tsx` "puts its group headings one level below the Diary title…"; axe in `nutrition-search.spec.ts` [FD-1][FD-2] (picker open) and `nutrition-wellbeing.spec.ts` "the Diary settings section passes axe", both at 390×844 and desktop. |
| 3 | 76a3928 | `retryableLazy` (in `lazyChunk.ts`): the boundary's Try again imports the chunk again (a deferred `setTimeout(0)` swap of the lazy component; an immediate swap looped). `quietChunk` no longer listens to `beforeunload` (it fires without leaving); a failure held during `pagehide` is rejected on `pageshow` from the BFCache. | `lazyChunk.test.tsx` (8 tests, including "imports the chunk again when the error boundary retries" and "rejects a held failure when the page comes back from the back/forward cache"); E2E `nutrition-today.spec.ts` "Today: a card whose chunk fails to load offers Try again, which loads it". |
| 4 | 6d8c19b | `returnTo.ts` has no zod: `parseReturnTo(value)` is a plain parser; `returnToSearchField` is gone. | `returnTo.test.ts` "parseReturnTo". |
| 5 | ef8f91f | Add Food follows `?section=` and `?q=` while mounted (desktop pane): a new section retargets the header and closes a picker opened for the old one; a new `q` replaces the search text. | `AddFoodPage.test.tsx` "follows a new section while it stays open…", "writes the typed query to the URL, keeps it across tabs and follows a new q"; E2E `nutrition-search.spec.ts` [NU-2] "the pane follows the section it was opened for". |
| 6 | 3ca97ac | Day totals and micros come from `nutritionDaily` (DiaryPage header, MicrosSheet, NutritionCard); section headers still sum their own entries with core rules. A skeleton shows until the derivation exists. | `DiaryPage.test.tsx` "shows a skeleton in the header until the day totals are derived", "takes the header totals from the day derivation, not the listed entries", "opens the micronutrients sheet with the day sums"; `format.test.ts` (2 tests). |
| 7 | 8bf5629, ef8f91f | Quick Add warnings show live under the field (`data-quick-add-warning`) and never block Add. | `AddFoodPage.test.tsx` "warns live under Energy and still adds on the first press"; E2E `nutrition-search.spec.ts` [FD-8][NU-4]. |
| 8 | ef8f91f | Multi-Add moved to `tab=quick` behind a `Quick Add \| Multi-Add` toggle; "Add several at once" and the Search shortcut open it with history state `quickMode: 'multi'`, text box focused. | `AddFoodPage.test.tsx` "opens from the Search shortcut with Multi-Add selected…", "reviews a list…", "removes a line…"; E2E `nutrition-search.spec.ts` [FD-8][NU-4], `nutrition-add.spec.ts` multi-add. |
| 9 | 9492c99 | Smart Recents drop USDA foods a ready catalog no longer has; while no catalog is stored (or it errors) the logged snapshot stands in. `FoodUsage.latest` keeps the serving (density fields). `FOOD_USAGE_CALC_VERSION` is 2. | `usage.test.ts` (web) "drops catalog foods the stored release no longer has…", "re-resolves when a catalog becomes stored"; core `usage.test.ts` "keeps the latest serving so a cross-unit snapshot keeps its density"; E2E `nutrition-search.spec.ts` [FD-10]. |
| 10 | ef8f91f, 032819e | The client tells a superseded query (quiet) from a worker failure ("Search isn't available right now…"). The worker indexes every `foodCache` row via `listFoodCache` (no `lastUsedAt` touch), follows writes and clears, skips unreadable rows. | `AddFoodPage.test.tsx` "warns when the search worker fails…", "stays quiet when a newer query replaced this one"; `search.worker.test.ts` (3 tests); `foodCache.test.ts` "lists every cached food without touching lastUsedAt". |
| 11 | bed57df | New specs `nutrition-edit`, `nutrition-search`, `nutrition-wellbeing`, `nutrition-links`; Today additions; screenshots in `.shots/B5a/`. See the story table below. | — |
| 12 | 8bf5629 | Number fields pre-fill stored decimals exactly (re-save changes nothing); a single grouping mark before three digits is rejected, not read as a thousand; a Timeline entry stays in "No section" unless one is picked. | `numbers.test.ts` (2 tests); `EntryEditSheet.test.tsx` "pre-fills stored decimals exactly…", "keeps a Timeline quick entry out of every section…", "keeps a Timeline food entry out of every section, and can move it into one", "saves a quick entry with unchanged decimals exactly as stored". |
| 13 | 3ca97ac, 70e1a1f | Numbers-light hides every energy figure and keeps fiber and the section macros; the Today card offers "Set nutrition targets" when the day has none. | `summary.test.tsx` "hides all energy but keeps fiber when numbers-light"; `widgets.test.tsx` "offers to set targets when the day has none…"; E2E `nutrition-wellbeing.spec.ts` [WB-2], `nutrition-today.spec.ts` [NU-1] targets link. |
| 14 | 70e1a1f | Food names and the 390 px day heading wrap instead of truncating. | Screenshots `diary-*-390x844`, `add-search-390x844`. |
| 15 | 68f260b, 8bf5629, 70e1a1f, 1cace84 | The custom 2 px focus outlines are gone, so the shared focus ring applies; the Add Food `Tabs` root no longer rings the whole panel while a field inside has focus (1cace84); ServingPicker `banner` slot; EntryEditSheet `extraActions` slot; copy fixed ("Micronutrients"; the saved-meal `tooLarge` text now matches B5b-2: "This saved meal is over the 40 KB sync limit. Split it into two smaller meals."). | `EntryEditSheet.test.tsx` "shows caller actions beside Delete in both editors (the B5b-2 slot)". |
| 16 | merge + check | Eager modules (`index.ts`, `routes.tsx`, `lazy.tsx`, `lazyChunk.ts`, `commands.ts`, `returnTo.ts`) import no values from `@castiron/core/schema`, zod or `@/db`. | `npm run check:bundle` after the integration merge (below). |
| 17 | efd4f44 | `parseDiarySearch` and `parseAddFoodSearch` return every key they own (`undefined` when invalid), typed `key?: T \| undefined`; string params accept finite numbers and booleans through `String()`; a `q` over 200 characters is cut to 200, a longer `section` is dropped; `returnTo` only comes from `parseReturnTo`. `DiaryRoute` and `AddFoodRoute` apply the parser to `useSearch({ strict: false })` instead of casting it. | `routes.test.ts` (4 tests: every key present and `undefined` when invalid, typed values, the cap); `AddFoodPage.test.tsx` "parses the raw merged search, so a hand-edited returnTo or tab never reaches the page"; E2E `nutrition-links.spec.ts` (off-site and protocol-relative `returnTo`, `tab=x`, a 300-character `q`, `mode=grid`, and a same-app `returnTo` still honoured). |

### Story → test

| Story | Tests (E2E unless marked) |
|---|---|
| NU-1 diary and Today | `nutrition-diary.spec.ts:46`; `nutrition-today.spec.ts` (card totals, targets link, chunk retry); `nutrition-links.spec.ts` [NU-1] (4 tests, hand-edited links, item 17) |
| NU-2 edit and delete | `nutrition-edit.spec.ts` [NU-2] amount, section and time; `nutrition-diary.spec.ts` [NU-2] delete with Undo; `nutrition-search.spec.ts` [NU-2] pane follows the section |
| NU-3 copy a day | `nutrition-edit.spec.ts` [NU-3] copy yesterday, Undo |
| NU-4 quick add | `nutrition-diary.spec.ts:72`; `nutrition-search.spec.ts` [FD-8][NU-4] live warning |
| NU-5 water | `nutrition-diary.spec.ts` water |
| NU-6, NU-7 completeness and micros | `nutrition-diary.spec.ts:112` |
| NU-8 multi-select | `nutrition-diary.spec.ts:142` |
| FD-1, FD-2 search and serving | `nutrition-search.spec.ts` [FD-1][FD-2] (worker search, unit g → oz, live preview, add); `nutrition-search-perf.spec.ts` [FD-1] performance |
| FD-8 multi-add | `nutrition-add.spec.ts` [FD-8] multi-add; `nutrition-search.spec.ts` [FD-8][NU-4] toggle |
| FD-10 smart recents | `nutrition-add.spec.ts` [FD-10] recent food from Today in three taps; `nutrition-search.spec.ts` [FD-10] |
| WB-2 numbers-light | `nutrition-wellbeing.spec.ts` [WB-2] (Today, diary, Quick add, each with axe; the Diary settings section passes axe) |

Each Must story above runs at 390×844 and at the project's desktop size: iPhone WebKit is 390×844, and desktop
Chromium runs the phone size as well (`addsPhoneRun`). The fixture foods (`e2e/fixtures/nutrition/records.ts`) are real
catalog records (OATS = FDC 173904, YOGURT = FDC 2259794), so Recents and the worker see the same food as the catalog.

### Screenshots (`.shots/B5a/`, gitignored)
Chromium only (see `e2e/fixtures/nutrition/shots.ts`: WebKit's screenshot path injects a `<style>` the CSP refuses,
and the console guard fails the test on it), at 390×844 and 1440×900 unless noted: `add-multi`, `add-quick`,
`add-quick-numbers-light`, `add-search`, `add-serving`, `diary-copied`, `diary-empty`, `diary-numbers-light`,
`entry-edit`, `settings-diary`, `today` (1440 only), `today-numbers-light`. 23 files.

### Route-layout seam and B5b slots
- A day child declares its desktop layout with `staticData: { foodLayout: 'pane' | 'modal' }` (`FoodChildLayout`,
  `routes.tsx`); `DiaryPage` reads it, so B5b's `scan` child is one factory in `DAY_CHILD_ROUTES` with
  `foodLayout: 'modal'` and no diary edit. A child without it is a pane. On iPhone every child takes the screen.
- Add Food's Quick tab opens Multi-Add from history state `quickMode: 'multi'` (typed in `routes.tsx`); Quick Add rows
  carry `data-quick-mode-row`.
- B5b slots: `ServingPicker` `banner` (node above the fields) and `headingLevel`; `EntryEditSheet` `extraActions`
  (beside Delete, both editors); `parseReturnTo(value)` for a `returnTo` param; the `foodCache` row contract the
  search worker reads accepts both the UPC and Open Food Facts shapes and skips rows it can't read.
- Search params (item 17): a new route's parser returns every key it owns, `undefined` when invalid, and its page
  applies the parser to `useSearch({ strict: false })`. `apps/web/src/app/README.md` "Contributing lazy routes with search params" has the rule.

### Other decisions this round
- **Lazy retry:** `retryableLazy` swaps in a fresh `React.lazy` on retry, deferred with `setTimeout(0)` (an immediate
  swap re-rendered into the same failure forever). `quietChunk` holds a failure while the page is hidden for unload
  (`pagehide`) and rejects it on `pageshow` (BFCache restore); it no longer listens to `beforeunload`.
- **Numbers:** a single grouping mark before exactly three digits (`1,500` in en-US) is rejected rather than read as a
  thousand, so a typo can't become 1000×; pre-filled fields show stored values exactly.
- **No section:** a Timeline entry has no section; the editors offer "No section" first and keep it unless the user
  picks one.
- **Catalog error:** when the catalog fails to load, Recents keep showing the logged snapshots (the food is still
  loggable from its snapshot); only a ready catalog that lacks the id drops it.
- **Day totals:** `nutritionDaily` is the single source for the header totals, the micronutrients sheet and the Today
  card; section headers sum their own entries with core's rules.
- **E2E screenshots** are Chromium-only (above).

### Console-guard allowances
See "Console-guard allowances" above: one, approved, scoped to the chunk-retry test.

### Integration merge
f1bb44f merges `Kav1n/feat-fitness-nutrition-app` at 62cc2fd (B4c and its follow-ups included) with no conflicts.
1cace84 (the Tabs outline) comes after it.

### Bundle (item 16)
`npm run build` then `npm run check:bundle` on f1bb44f: **TOTAL gzip 174.83 KB**, "PASS: Within 200 KB gzip budget
(25.17 KB headroom)." The module guard names nothing: no `node_modules/zod/` or `packages/core/src/schema/tables/`
module is in an initial-route chunk.
- Before the fix round: 195.63 KB (f0b88ed). Integration at 62b9778: 165.31 KB (coordinator's figure).
- B5a's eager modules in initial chunks (from `apps/web/node_modules/.vite/chunk-modules.json`): `index.ts`,
  `commands.ts`, `lazy.tsx` and `lazyChunk.ts` in the `commands-*` chunk, `routes.tsx` and `returnTo.ts` in the
  `routes-*` chunk, about 8 KB rendered before gzip together. None imports `@castiron/core/schema`, zod or `@/db`.

### CI on f1bb44f (fix round)
`. .\scripts\env.ps1; $env:E2E_PORT = '4940'; npm run ci` with `CI=1`, 14 min, on a shared, loaded machine. The build in
it already had the 1cace84 change (committed after the run, same code).
- format:check, lint, typecheck: pass.
- test:coverage: **124 files, 2474 passed, 1 skipped**. Coverage: all files 95.41% statements, 88.41% branches,
  94.13% functions, 96.57% lines.
- test:scripts: **8/8** passed.
- build: pass; check:bundle: PASS (174.83 KB, above).
- e2e: **194 passed, 19 skipped, 3 failed** (the console-guard "x" lines are its expected-fail self-tests). Every
  nutrition spec passed in all three projects.
  1. `db-liveupdate.spec.ts:45` on desktop-chromium: expected 0 `castiron-data` posts, received 1.
  2. The same test on iphone-webkit.
  3. `shell.spec.ts:121` on desktop-webkit: `page.goto` timeout (load). Rerun alone on desktop-webkit with one worker
     (`--workers=1`): **1 passed** (K24).
- `npx playwright test e2e/db-liveupdate.spec.ts --workers=1` (all projects): Chromium passed, both WebKit projects
  failed again. With a temporary instrumented copy of the test (deleted), the extra post is
  `{"type":"tables","tables":["catalogFoods","catalogExercises"]}` from page A, sent by the `open-*` chunk: the boot
  catalog load (`db/catalog.ts`, a boot step in `app/boot.ts` started from `main.tsx`) committing after the test has
  installed its counter. B4c's boot and idle steps make that load later. Not B5a code and outside my paths; see the
  follow-up.
- Targeted runs for the fix-round specs on the rebuilt code: `nutrition-links.spec.ts` 12/12 in all three projects;
  `nutrition-edit`, `nutrition-search`, `nutrition-wellbeing` and `nutrition-today` passed in all three projects; the
  Add Food "Quick tab" test passed 2/2 on Chromium after 1cace84, and the `add-quick-390x844` screenshot shows no
  panel ring.

## Polish round
The four items from `docs/notes/B5a-review.md` (lines 487-497), on top of 5311dd0. Integration is not merged in
(the coordinator merges these commits).

### Items
1. **[minor] Error states for a failed first derive.** `useDerived` returns status `'error'` with no value and stops
   retrying when the first derive fails; until now each place showed its skeleton forever.
   - `diary/DiaryPage.tsx` and `today/NutritionCard.tsx` throw after their last hook, so the route and card error
     boundaries show `ErrorState`, and their Try again remounts (a remount derives again).
   - `diary/MicrosSheet.tsx` derives the day itself (`useNutritionDaily`, the cached `nutritionDaily` row) in an inner
     `MicrosRows`; on error it shows `ErrorState` ("Couldn't add up this day") inside the sheet, and Try again bumps a
     key that remounts the rows. The `sums` prop is gone: DiaryPage now throws before the sheet could see the error.
   - `add/AddFoodPage.tsx` `UsageTab` is a wrapper holding a retry key around `UsageList`, which shows `ErrorState`
     ("Couldn't list your recent foods" or "Couldn't list your frequent foods", with a "Search foods" button).
   - Tests (the first derive rejects, ErrorState shows, Try again recovers; the mocks fail for the life of a mount,
     like `useDerived`):
     - `DiaryPage.test.tsx` "nutrition/day derive failures": "shows the diary error instead of a skeleton forever, and
       Try again derives again" and "shows an error inside the micronutrients sheet, and Try again derives again".
     - `widgets.test.tsx` "hands a failed first derive to the card boundary, whose Try again derives again" (a local
       boundary, because features cannot import `@/app`).
     - `AddFoodPage.test.tsx` "shows an error when the first usage derive fails, and Try again derives again".
2. **[nit] K33.** Buttons that unmount when the save finishes use `isDisabled` instead of `isPending`:
   `add/ServingPicker.tsx` (Add), `diary/EntryEditSheet.tsx` (`isDisabled={isReadOnly || isPending}`) and both submit
   buttons in `add/MultiAddPanel.tsx`. `QuickAddForm` keeps `isPending`: its button stays mounted, and the review did
   not list it.
   - **Mask decision: removed.** `e2e/fixtures/nutrition/axe.ts` `expectAxeClean` now calls `expectNoAxeViolations`
     directly (the export stays for its call sites). No nutrition axe check failed in any project without the mask,
     and no run logged `role-img-alt`.
3. **[nit] E2E titles.** `nutrition-links.spec.ts` (4 tests) get `[NU-1]`, `nutrition-wellbeing.spec.ts:71` gets
   `[WB-2]`, and `nutrition-add.spec.ts` uses `[FD-10]` (line 30) and `[FD-8]` (line 55). The story table above
   matches.
4. **[nit] `routes.tsx` JSDoc.** B5c's Ask AI is listed as a pane child; the modal bullet keeps B5b's scanner.

### Checks
Every session ran `. .\scripts\env.ps1; $env:E2E_PORT = '4940'` first, on a machine at 100% CPU (other worktrees).
- `npm run format:check`, `npm run lint`, `npm run typecheck`: pass.
- `npx vitest run apps/web/src/features/nutrition packages/core/src/nutrition apps/web/src/workers --maxWorkers=2`:
  **25 files, 351 passed**.
- `npm run build`: pass. `npm run check:bundle`: **TOTAL gzip 174.85 KB**, "PASS: Within 200 KB gzip budget (25.15 KB
  headroom)."
- `npx playwright test e2e/nutrition-` (all 3 projects): **61 passed, 17 skipped, 15 failed**. Chromium passed
  everything, axe included. All 15 failures were WebKit timeouts (60 s test timeout or 10-15 s expect timeouts).
- WebKit rerun of the diary, add, edit and search specs with `--workers=1`: **23 passed, 9 skipped, 4 failed**, a
  different set, all 60 s test timeouts.
- Those 4 rerun alone: iphone-webkit `nutrition-diary.spec.ts:142` passed; desktop-webkit `nutrition-add.spec.ts:55`
  and `nutrition-diary.spec.ts:72` passed; desktop-webkit `nutrition-diary.spec.ts:112` ([NU-6][NU-7]) failed twice
  more, once at `page.goto` and once with a test timeout.
  - Its trace shows no stuck step: navigation took 5.5 s and each axe evaluate took 2-3 s. The sheet had rendered
    "Data incomplete (1 of 2 entries missing)", and the test ran out of time during its second axe pass. It passed on
    Chromium and on iphone-webkit. I count it as a load timeout (K24), not a regression; worth a rerun on a quiet
    machine.
