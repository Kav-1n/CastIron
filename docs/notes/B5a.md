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
- `e2e/nutrition-diary.spec.ts`, `nutrition-add.spec.ts`, `nutrition-today.spec.ts`, `nutrition-search-perf.spec.ts`;
  `e2e/fixtures/nutrition/` (`records.ts`, `searchPerf.ts`, `axe.ts`, `toast.ts`).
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
  - `lazyChunk.ts` and `lazyChunk.test.ts` (new): `quietChunk(load)` wraps each card and settings `React.lazy` import.
    A chunk download cancelled because the page is unloading (WebKit: "Importing a module script failed") stays
    pending instead of reaching an error boundary; any other failure still rejects after `CHUNK_FAILURE_GRACE_MS`
    (1.5 s). Found by `e2e/shell.spec.ts:329` on iPhone WebKit, which leaves Today while the cards load.

## Edits outside the allowed paths (approved by the coordinator)
- `apps/web/src/app/Shell.test.tsx`: the test "redirects `/` to `/today`, ... and empty Today hub" now builds its
  registry from `ALL_FEATURE_CONTRIBUTIONS` with `todayCards: []` (import line 13 and the test's setup), the exact
  lines B7a1 (d457265) and B7a2 (d2abcf5) use, so the three branches merge cleanly. The assertions are unchanged.
  Reason: the B5a Nutrition and Water cards replace the empty hub, so the old test failed every time.

## Commands and results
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

## Bundle (initial route, gzip, `npm run check:bundle`)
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
  - `tooLarge`: "These foods carry too much detail to fit in one saved meal. Save fewer foods, or split them into two
    meals."
  - `empty`: "Select at least one food to save as a meal."
  The would-be record is measured with `canonicalByteLength` against `MAX_RECORD_BYTES` minus
  `ENVELOPE_ALLOWANCE_BYTES` (1 KB) before the write, and Save is disabled with the reason when it would not fit.
- **E2E helpers.** `e2e/fixtures/nutrition/toast.ts` `toast(page, text)` scopes toast lookups to the "Notifications"
  region (the live announcer repeats the text). `e2e/fixtures/nutrition/axe.ts` `expectAxeClean(page)` waits until
  React Aria's live-announcer nodes have their labels, then runs the shared `expectNoAxeViolations`. NU-3 focuses Undo
  before the axe pass, which pauses the 8 s toast timer (`ui/Toast.tsx` pauses on focus and hover), so the toast is
  still there for the assertion on slow WebKit runs.
- **Offline re-edit of an ml entry.** An entry logged in millilitres can be re-edited offline from its snapshot alone,
  with no catalog or food lookup. The snapshot fields that carry it are `per` (the nutrients per basis amount and
  unit), `qty` and `unit` (what the user chose), `resolvedQty` (the grams that choice resolved to) and `portions`
  (the food's named portions). The density is recovered as `resolvedQty` g / `qty` ml (or the reverse for a gram
  entry of a food with a density). Code: `snapshotDensity`, `snapshotLoggable`, `rescaleSnapshot` and
  `servingOptionsFor` in `packages/core/src/nutrition/serving.ts`; tests at `serving.test.ts:281` and `:318`.
- **`calcVersion`.** `foodUsage` rows are derived with `FOOD_USAGE_CALC_VERSION = 1` (`features/nutrition/usage.ts`).
- **Micros wording.** Missing data reads "Data incomplete (1 of 2 entries missing)" (`diary/micros.ts`), never zero.

## Seams for B5b (scan and library)
- Routes: `routes.tsx` `DAY_CHILD_ROUTES` (add the `scan` child here; each factory receives the `/food/$day` route) and
  `FOOD_ROUTES` (add `/food/library/*` here). `RouteFactory = (parent: AnyRoute) => AnyRoute`.
- Return paths: `returnTo.ts` `safeReturnTo(value)` (same-origin, `/`-rooted, at most `RETURN_TO_MAX` = 512) and the
  zod field `returnToSearchField` for route search schemas.
- `features/nutrition/scan/` and `features/nutrition/library/` are untouched.

## Seams for B5c (Ask your AI), per `B5c.md` lines 35-36
### `/food/$day` child-route seam
`apps/web/src/features/nutrition/routes.tsx`: `DAY_CHILD_ROUTES: readonly RouteFactory[]` and
`type RouteFactory`. Add an `askAiRoute` factory next to `addRoute`; it gets the day route as `parent`, so its path is
`ask-ai` and it can read `$day`. Validate its search with a parser like `parseAddFoodSearch` (section, `returnTo`).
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
None. Every nutrition E2E test runs under U1f's console guard with no allowance.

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
- Other features with lazy Today cards (B6a, B7a2) can reuse the `quietChunk` pattern or move it to `ui`/`lib`.
