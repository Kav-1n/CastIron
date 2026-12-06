# B5a — Food diary, add food, food search, water

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first).
- Model: claude-opus-5-5-high (fallback: claude-sonnet-5-5-high).
- Worktree: your own child worktree; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes. Worktrees don't share `node_modules`.
- Depends on U1, B4a, B1b and B2, all merged into your base.
- Area: `apps/web/src/features/nutrition/`. **B5b** extends the same area later with the scanner, Open Food Facts
  and the food library. Keep `features/nutrition/scan/` and `features/nutrition/library/` free for it.

## Goal
Build the everyday nutrition loop: the diary day, adding food in a few taps from an offline search over the bundled
catalog and the user's own foods, quick add, natural-text multi-add, water, day completeness and the micronutrient
drawer. It must beat MyFitnessPal on speed and calm: no ads, no paywalled barcode or search, honest data badges, and
no judgement words (WB-1).

## Read
- `docs/design/screens/food.md` (diary and add food in full; skim scan and library, which are B5b's),
  `screens/today.md` (the nutrition and water cards, quick actions), design `README.md` §3 (speed targets).
- PRD §6.3 NU-1–NU-8, §6.4 FD-1, FD-2, FD-8, FD-10 (the rest of §6.4 is B5b's), §6.13 WB-1 and WB-2.
- ARCHITECTURE §3.1 (`search.worker`), §3.3 (the `/food` routes), §4.8 (NutritionSnapshot), §4.9 (nutrition tables
  and `dayStatus`), §6 (`nutritionDaily`, `foodUsage`), §11 (catalog bundles), §16 (the search budget).
- `docs/adr/0006-data-sources-and-licensing.md` §2 (source tiers and how results rank).
- `docs/research/data-and-libs.md`: Executive summary and the MiniSearch section.
- Core you call: B1b's `nutrition/` (snapshot scaling, nutrient math, `completeness.ts`, reference intakes) and
  `text/` (`parseDecimal`, `decimalSeparatorFor`, `quickAddEntry`, and `parseFoodLines` in `text/food-lines.ts`);
  B2's `text/normalize.ts` and `schema/catalog.ts`; B4a's `db/index.ts` (including the day-targets helper,
  `getNutritionDaily`/`useNutritionDaily` and `db/read/*`).
- `docs/notes/B1c.md` and `docs/notes/B1b.md`: the call-site guidance for B5a (number fields, Quick Add, FD-8).
- `docs/design/components.md` §4.3 (MacroSummary) and §4.4 (FoodRow and ProvenancePill). U1 deferred both to this
  task (deliverable 16).

## Deliverables
All paths under `apps/web/src/` unless stated.

1. **Routes** (`features/nutrition/routes.tsx`), paths exactly as ARCHITECTURE §3.3:
   - `/food` redirects to `/food/<today>` (the local day, through `lib/dates.ts`);
   - `/food/$day`: an invalid `$day` renders the not-found page; `?mode=sections|timeline` overrides
     `settings.diary.mode` for that view;
   - `/food/$day/add` with `?section=&q=&tab=search|recent|frequent|mine|quick`, nested under `/food/$day`: on
     desktop it renders in the diary's secondary pane (`SplitPane`, as D1's IA §1.3 specifies), on iPhone as a
     full-screen sub-route.
   - Build the route tree so B5b can add `/food/$day/scan` and `/food/library/*` with small, additive edits. Say how in
     your note.
   - **`returnTo` validator for B5b-1 and B5b-2** (`features/nutrition/returnTo.ts`, `Decision (coordinator)`): export
     `safeReturnTo(value: unknown): string | null` and an optional Zod search field built on it. A value is valid only
     if it is a string of at most 512 characters that starts with `/food/` and contains no `//`, no backslash and no
     whitespace or control characters; it is returned unchanged and never decoded. Unit tests: `/food/2026-12-06`
     and `/food/library/foods/new?fixEntryId=x&returnTo=%2Ffood%2F2026-12-06` pass; `//evil.example`,
     `https://evil.example`, `/food/\evil`, `/food//x`, `/food/a b`, a tab or newline, a 513-character path and a
     non-string return `null`. B5a doesn't use it itself; both B5b tasks import it so there is one validator.
2. **Diary day view (NU-1).**
   - Date strip: previous, next, today; `[`, `]` and `t` on desktop.
   - Totals against the day's targets from B4a's day-targets helper: energy, protein, carbs, fat, fiber, and a
     "remaining" view controlled by `settings.diary.showRemaining`. When targets are `off`, show totals only.
   - Sections (from `settings.diary.sections`) or a timeline, with per-section totals.
   - Empty, partially logged and long days all look intentional (D1).
3. **Entry editing (NU-2).** Change the amount or serving, move to another section or day, delete with Undo, and show
   the `checkLabel` and `estimated` flags as badges with plain explanations.
4. **Copy (NU-3).** Copy yesterday, another day, or one section to the selected day as one `putMany` with one Undo.
5. **Quick add (NU-4).** Energy and/or protein, carbs and fat, plus an optional label, from the diary, `tab=quick`,
   the Today quick action and the `q` command. At least one value is required. Blank energy is derived as
   4P + 4C + 9F, stored, and marked as derived; in numbers-light mode the energy field is not shown at all, so the
   user enters macros only (D1 `content.md` Numbers-light rule).
   - It is a form (D1 `food.md`, Quick tab), not a text line. Read each number field with B1b's `parseDecimal` and
     the separator from `decimalSeparatorFor(locale)`, then build the entry with `quickAddEntry`, which returns the
     totals, the energy with its `derived` flag, and the non-blocking warnings (`zeroEnergyWithMacros`,
     `macrosExceedEnergy`) or an error (`noValue`, `invalidAmount`, `labelTooLong`). Show the warnings and errors
     with D1's copy; a warning never blocks Add.
6. **Water (NU-5).**
   - One-tap presets from `settings.diary.waterPresets`, plus a custom amount. Every add can be undone.
   - Progress against `targets.waterMl` when it is set.
   - A Today water card, the "+ Water" quick action (1 tap) and the `w` command.
7. **Day completeness (NU-6).**
   - The automatic "looks incomplete" state comes from B1b's `completeness.ts`.
   - The user can mark a day complete or incomplete with `upsertByKey` on `dayStatus`. B7c reads it to leave
     incomplete days out of the adaptive TDEE, so the wording must explain that.
8. **Micronutrient drawer (NU-7).**
   - The day's micronutrients against B1b's reference intakes; `settings.diary.microsShown` picks the rows.
   - Missing data is shown honestly, for example "Not recorded for 3 of 9 items". Never treat missing as zero.
   - `u` opens it on desktop.
9. **Multi-select (NU-8).** Select entries, then delete (one Undo), move, copy, or save them as a meal
   (`savedMeals`). B5b builds the meal library and editor. A saved meal holds at most `SAVED_MEAL_ITEMS_MAX` (30)
   items and must fit `MAX_RECORD_BYTES`: check the would-be record with `canonicalByteLength` before writing, and
   when it would not fit, disable Save and explain why in D1's voice (`content.md`), for example "A saved meal holds
   up to 30 items." D1 has no copy for this case yet; add yours to your note.
10. **Add food (FD-1, FD-2, FD-8, FD-10).**
    - Tabs search, recent, frequent, mine and quick. "Mine" lists custom foods, recipes and saved meals.
    - **Number fields** everywhere in this task read with `parseDecimal` and the locale's separator. When a field is
      pre-filled from a stored number, format it with `Intl.NumberFormat(locale, {useGrouping: false})`, so the
      value always parses back unchanged (B1c guidance).
    - Each result row has a one-tap `+` that logs the default serving (D1's speed target). Tapping the row opens the
      serving picker: the food's portions, grams, ml only when the food has `gPerMl`, number of servings, and cooked
      weight for recipes that have `cookedWeightG`. It previews the nutrients before logging.
    - **Smart recents (FD-10):** ranked by section and time of day from `foodUsage`. A food that a newer catalog
      release removed no longer resolves: leave it out of recent and frequent, and never fail on it.
    - **Natural-text multi-add (FD-8):** parse with B1b's `parseFoodLines` (`text/food-lines.ts`), match each item
      through the search worker, and show a review list where every match and amount can be changed before one
      `putMany`. Items the parser rejects (`missingFood`, `invalidQuantity`) stay in the list as editable rows with
      D1's copy; `tooLong` and `tooManyItems` are shown before parsing anything.
      - Always call `parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })`. Without the option a
        de-DE `1,500 kg` is read as 1,500,000 g instead of 1.5 kg (B1c review issue 2).
      - Dictation sentence splits count toward `FOOD_LINES_MAX` (50 rows; row 51 gives `tooManyItems`), and
        `invalidQuantity` covers zero, negative, range and mixed-unit amounts such as `0 g rice`, `-1 egg`,
        `2-3 eggs` and `1 lb 2 g steak` (see `food-lines.test.ts`).
    - Logging writes a NutritionSnapshot, so later edits to a food never change past entries.
    - While the catalog is loading, show "Food database is loading" with the user's own foods still searchable.
11. **Search worker.**
    - `workers/search.worker.ts`: a MiniSearch index over `catalogFoods`, `customFoods`, `recipes`, `savedMeals` and
      `foodCache`, read through `db/read/*` only. Tokenize with B2's `normalize`.
    - Update the index incrementally on `castiron-data` table messages; never rebuild it per keystroke.
    - Rank by personal frequency and recency (`foodUsage`), then by the source tiers of ADR-0006 §2.
    - Client: `features/nutrition/search/client.ts` over `comlink`, with typed results and cancellation of stale
      queries.
12. **Derived data.** `foodUsage` (per food: count, last used, usual serving, section and hour histogram) with an
    exported `calcVersion`. `nutritionDaily` is B4a's (`getNutritionDaily` / `useNutritionDaily` in `db/index.ts`):
    use it for the day totals, the micronutrient drawer and the Today card, and don't build a second one.
13. **Contributions.**
    - Today cards: nutrition (numbers-light hides energy) and water.
    - Quick actions: Log food (`/food/<today>/add?tab=recent`), Quick add, + Water.
    - Commands scoped to `/food` (U1's command scopes): `[`, `]`, `t` (date strip), `m` (sections or timeline),
      `c` (copy yesterday), `u` (micronutrients), `n` (focus the add-food search). Global, as the quick actions'
      `shortcut`s: `q` (Quick add) and `w` (+ Water).
    - Settings section `diary`: mode, sections (add, rename, reorder, remove), show remaining, micronutrients shown,
      water presets.
14. **Exports for other features** (in `features/nutrition/index.ts`): anything B5b needs from this task (for
    example the serving picker and the add-food result row), with documented types. B7b and B7c read daily
    nutrition from B4a's `nutritionDaily`, not from this feature.
15. **Core.** If you need a pure function that B1b didn't write (for example, copying entries to another day), add it
    as a new file in `packages/core/src/nutrition/` with tests.
16. **Shared nutrition components** (deferred from U1). Build `MacroSummary` (components.md §4.3, with its standard,
    numbers-light and targets-off modes) and `FoodRow` with `ProvenancePill` (§4.4) in `features/nutrition/components/`
    as `ui/` candidates. Use them in the diary, add food and the Today nutrition card, and export them from
    `features/nutrition/index.ts` so B5b's library and scan screens reuse them. Component tests cover every mode and
    run axe at every impact.

## Tests
Everything in `_feature-common.md`, plus:
- **Search performance (§16):** a Playwright test on Chromium that loads a deterministic synthetic catalog of 13,600
  foods in a real browser and asserts p95 < 50 ms over at least 200 mixed queries. Also run it once locally against
  the real bundle and record the numbers in your note.
- Search quality: an exact-name match beats a fuzzy one; typos within one edit still match; personal usage boosts a
  result; the incremental update shows a new custom food without a rebuild.
- Unit tests for the `foodUsage` compute (counts, usual serving, section and hour histogram) and that tombstoned
  entries are excluded.
- Saving a selection as a meal: 30 items save; a selection that exceeds the item cap or the record size disables
  Save with the explanation and writes nothing.
- E2E for D1's speed target: log a recent food from Today in at most 3 taps.
- E2E for natural-text multi-add with a correction in the review list.
- **Shell pieces on the production build** (moved here from U1's review, because this is the first task with real
  Today cards and Undo): on `/today`, open the Customize sheet, hide and reorder a nutrition card, and run
  `expectNoAxeViolations` with the sheet open; then delete a diary entry, check that the Undo toast is announced and
  that Mod+Z (desktop) or the Undo button (iPhone) restores the entry, and run `expectNoAxeViolations` with the toast
  showing. Use `test` and `expect` from `e2e/support/test.ts`, so any CSP violation fails the test.

## Allowed paths
- `apps/web/src/features/nutrition/**`, except `scan/` and `library/`.
- `apps/web/src/workers/search.worker.ts` and its test.
- New files in `packages/core/src/nutrition/` with tests, and their export lines in
  `packages/core/src/nutrition/index.ts`.
- `e2e/nutrition-*.spec.ts`; `e2e/fixtures/nutrition/**` (generated fixtures must be deterministic and small, or
  generated at test time).
- The shared files listed in `_feature-common.md`.
