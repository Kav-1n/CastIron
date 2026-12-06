# B5b-2-review — Independent review of task B5b-2 (food library: custom foods, recipes, saved meals, label fix)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: B5b-2 (`docs/task-specs/B5b-2.md`), author **claude-sonnet-5-5**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b5b2-library` (branch `Kav1n/b5b2-library`).
- Output: `docs/notes/B5b-2-review.md`, committed alone as `docs(notes): B5b-2 review`.
- Extra reading: PRD §6.3 NU-2, NU-8, §6.4 FD-4–FD-7, §6.12 PL-6; `docs/design/screens/food.md` Routes 2, 3 and
  5–7; ARCHITECTURE §4.7–4.9; `docs/notes/B1.md` (`GPerMl`, size caps) and `docs/notes/B5a.md` (D10, D16, the
  serving-picker and entry-edit props or slot); `docs/task-specs/B5b-1.md` Deliverables 1 and 5. B5b-1 is built in
  parallel: simulate it with the URL and `history.state` it sends.

## Focus items (in addition to the common checks)
1. **Routes.** `/food/library` redirects with `replace: true` (Back never lands on it again). For foods, recipes and
   meals, `new` opens the creator, a live UUID the editor, and an unknown or tombstoned UUID not-found. Feed bad
   params (`archived=2`, a non-UUID `fixEntryId`) and check the shared `returnTo` rule (B5b-2.md:94–98): Save goes to
   `returnTo` only when it is at most 512 characters, starts with `/food/` and has no `//`, backslash, whitespace or
   control character, else to `/food/library/foods`. Try `https://…`, `/settings`, `//evil.example`, `/food/\evil`,
   `/food/a b` and 513 characters (512 still works); nothing calls `decodeURIComponent` on it (grep). Desktop shows
   the `380 px` `SplitPane` list; iPhone goes list → full-screen editor.
2. **Label basis.** **Per serving (label)** is the default and normalizes to `per: {amount: 100, unit: 'g'|'ml'}`
   with the serving saved as `portions[0]`: a 30 g serving of 120 kcal stores 400 kcal per 100 g. Portions stop at
   20 unique labels (try the 21st and a duplicate). Blank optional nutrients stay absent, never 0; energy or ≥ 1
   macro is required, and blank energy becomes 4P + 4C + 9F labelled "Calculated from macros".
3. **`gPerMl` bounds.** `5` is accepted; `5.01`, `0` and `-1` are refused inline with `FieldError`; blank stores
   `null` with either basis; `1,03` works in `de-DE`. The limit comes from core `GPerMl` / `G_PER_ML_MAX` (grep the
   library for a local `5`), `packages/core` has no diff, and logging the food in ml through B5a's picker gives the
   right grams.
4. **Barcode field.** It follows core `gtin.ts`: `07342646` is read as UPC-E first, an 11-digit code gets its check
   digit, and all-zero codes and bad check digits are refused. A GTIN used by another active custom food shows the
   calm notice (an archived one should not); say whether the notice blocks Save.
5. **Draft round trip through Scan.** Fill name, nutrients and a portion, press the inline `[Scan]`: it opens
   `/food/${today()}/scan` with search `{ returnTo }` set to the current form URL (B5b-2.md:71–75). Simulate B5b-1's
   return to that URL with `barcode` set: every field is restored and the barcode applied. The draft lives only in
   memory (no `localStorage`, `sessionStorage` or IndexedDB write) and is dropped on Save and on Cancel. Repeat from a
   Fix flow with `fixEntryId` and `returnTo=/food/<day>`: both survive the round trip (the inner value still reads
   `/food/<day>`, not `%2Ffood%2F<day>`), and Save still updates the entry and lands on `/food/<day>`.
6. **Size caps.** The 50th recipe ingredient is added; adding a 51st is disabled with "A recipe holds up to 50
   ingredients. Split larger dishes into sub-recipes." A recipe under 50 ingredients but over 40,960 bytes (long
   names, 2,000-character notes) shows the recipe 40 KB copy. Saved meals stop at 30 items with "A saved meal holds up
   to 30 items." and have their own 40 KB copy; custom foods check `MAX_RECORD_BYTES` too. Each time Save is disabled
   and IndexedDB is unchanged; the guard measures `canonicalByteLength` of the stamped candidate before every growing
   edit and allows exactly 40,960.
7. **Fix → save as my food.** From a seeded `checkLabel: true` entry (entry edit and serving picker), save: one
   `putMany` writes the custom food and the entry, whose snapshot has `foodKey: 'custom:<id>'`, `source: 'custom'`
   and totals scaled to the entry's quantity, with the other `flags` kept and `checkLabel: false`. One Undo restores
   both, and the day totals follow. Prefill from `history.state.prefillCustomFood`, `?barcode=` and `?name=` (say
   which wins when several are present). A `fixEntryId` for a missing or tombstoned entry must not throw.
8. **Recipes.** The ingredient picker excludes `meal:*` and the recipe itself; say what an indirect loop (A in B, then
   B in A) does. Move up / Move down work from the keyboard and focus follows the moved row. The "Editing updates
   future logs only — past diary entries stay unchanged." banner shows. With `cookedWeightG` set, logging 1 serving
   and 150 g matches `recipeTotals`; with `null` the snapshot is per serving. `servings` and `cookedWeightG` of `0`
   are refused.
9. **Saved meals.** `[Log meal now]` and `+` on `meal:<id>` write one entry per item in one `putMany`, sharing a fresh
   `group.id` (log twice: two ids) and `label: meal.name`; the section is the target or `sectionHint`; one Undo
   removes them all; "Logged <meal.name>" is announced politely. Say what happens when `sectionHint` names a removed
   section.
10. **Archive and search.** Archive with Undo works on all three types; archived rows show only with `?archived=1`.
    `search.worker` skips `archived: true` rows on the first build and drops or re-adds them on `tables` messages:
    archive, search at once, Undo, search again, with no reload. The worker diff is only this filter.
11. **Numbers-light editors.** The energy input and previews are hidden and `energyKcal` is derived from macros. Edit
    an existing food with a label energy while Numbers-light is on and say whether Save keeps or replaces it.
12. **`ReadOnlyGuard`.** A `v: 2` food, recipe and meal open read-only with the `content.md` §4.2 copy and nothing
    writable, while a `v: 2` meal whose items parse can still use `[Log meal now]`.
13. **Shared files.** `features/nutrition/index.ts` changes only `routes` (B5a's factory plus `libraryRoutes`) and
    `commands`, imported from `library/contributions.ts`, and adds no `quickActions` or `moreLinks` entry (U1's static
    `/more` rows already cover the library, so a contributed link would be a duplicate row).
    `features/nutrition/routes.tsx` and `tab=search` are untouched; picker and entry-edit edits use B5a's props or
    slot and are listed in the note. Multi-add's "Create food" opens `foods/new?name=…` with the name filled in.
