# B5a-review — Independent review of task B5a (food diary, add food, food search, water)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: B5a (`docs/task-specs/B5a.md`), author **claude-opus-5-5**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b5a-nutrition` (branch `Kav1n/b5a-nutrition`).
- Output: `docs/notes/B5a-review.md`, committed alone as `docs(notes): B5a review`.
- Extra reading: PRD §6.3 NU-1–NU-8, §6.4 FD-1, FD-2, FD-8, FD-10, §6.13 WB-1, WB-2; `docs/design/screens/food.md`
  (diary and add food) and `screens/today.md`; ADR-0006 §2 (source tiers); `docs/notes/B1b.md` and
  `docs/notes/B1c.md` (call-site guidance for number fields, Quick Add and FD-8); `docs/notes/B4a.md`.

## Focus items (in addition to the common checks)
1. **Numbers in and out.** Every number field reads with `parseDecimal` and `decimalSeparatorFor(locale)`; every
   pre-filled field is formatted with `Intl.NumberFormat(locale, {useGrouping: false})` and parses back unchanged.
   Try `de-DE` (`1,5`), `en-US` (`1.5`), grouping input (`1.000,5`), negative, empty, `NaN`-like and huge values.
2. **Quick Add (NU-4).** It is a form, not a text line; at least one value is required; blank energy is derived as
   4P + 4C + 9F, stored and marked as derived; the `quickAddEntry` warnings (`zeroEnergyWithMacros`,
   `macrosExceedEnergy`) show D1's copy and never block Add; the errors (`noValue`, `invalidAmount`,
   `labelTooLong`) do; in Numbers-light the energy field is not shown at all. Check all four entry points (diary,
   `tab=quick`, the Today quick action, the `q` command).
3. **Snapshots and servings.** Logging writes a NutritionSnapshot, so editing or deleting the food later changes no
   past entry (prove it). The serving picker's maths matches B1b for portions, grams, ml (offered only when the
   food has `gPerMl`), number of servings and recipe cooked weight; the preview equals what is stored.
4. **Totals and micronutrients.** Day totals and the Today card come from B4a's `nutritionDaily` (no second
   aggregation); per-section totals add up to the day; targets come from the day-targets helper (`off` → totals
   only; `showRemaining`); the micronutrient drawer says "Not recorded for N of M items" and never treats missing as
   zero.
5. **Search worker.** MiniSearch over the five sources through `db/read/*` only (check the worker's imports against
   §2.1); B2's `normalize` for indexing and queries; incremental updates on `castiron-data` messages (add, edit and
   delete a custom food and search again without a rebuild); ranking by personal usage, then ADR-0006 §2 tiers;
   stale queries cancelled (type fast and check no older result overwrites a newer one); the "Food database is
   loading" state with the user's own foods still searchable. Re-run the §16 search benchmark and report your p95.
6. **Smart recents (FD-10).** Ranked by section and time of day from `foodUsage`; a food that a newer catalog
   release removed is left out of recent and frequent without errors; `foodUsage` excludes tombstoned entries and
   bumps its `calcVersion` honestly.
7. **Multi-add (FD-8).** `tooLong` and `tooManyItems` are shown before parsing; rejected lines stay editable with
   D1's copy; every match and amount can be changed; one `putMany` with one Undo. Try pasted text with blank lines,
   bullets, unicode fractions and 2,000 characters.
8. **Copy, move, multi-select (NU-3, NU-8).** Copies get new ids and fresh stamps (never the source ids); one
   `putMany` and one Undo per operation; moving across days updates both days' totals; saving a selection as a meal
   allows 30 items and refuses the 31st or an over-size record (`canonicalByteLength` vs `MAX_RECORD_BYTES`) with
   Save disabled, the explanation shown and nothing written.
9. **Days and routes.** `/food` redirects to the local day through `lib/dates.ts`; an invalid `$day` renders the
   not-found page; `?mode=` overrides the setting for that view only; the add sub-route uses `SplitPane` on desktop
   and a full-screen route on iPhone; entries logged just before and just after local midnight land on the right
   days. Say whether B5b-1 (scan) and B5b-2 (food library) can add `/food/$day/scan` and `/food/library/*` with small
   additive edits, as the note claims.
10. **Completeness and water (NU-5, NU-6).** The manual day status uses `upsertByKey` on `dayStatus` and the wording
    explains that incomplete days are left out of the adaptive TDEE; water presets, custom amounts, Undo and
    progress against `targets.waterMl`.
11. **Diary settings.** Adding, renaming, reordering and removing sections: say what happens to existing entries in
    a removed or renamed section (they must stay visible and editable, never vanish).
12. **Speed target.** The E2E test logs a recent food from Today in at most 3 taps, counting every tap.
13. **Shared components and shell e2e (U1 deferrals).** MacroSummary and FoodRow with ProvenancePill match
    `components.md` §4.3–§4.4 (text plus colour, never colour alone; long names and brands wrap at 390 px), live in
    `features/nutrition/components/` and are exported from `features/nutrition/index.ts` for B5b-1 and B5b-2. The
    production-build E2E opens the Customize sheet and an Undo toast, checks focus return and runs
    `expectNoAxeViolations` in light and dark, through `e2e/support/test.ts`. The search worker re-indexes on the
    `tables` message for `foodCache` (B4a D4).
