# WIN-1 — Windows preview build fixes (coordinator, 2026-12-09)

Kavin's preview step 1.3.1 on Windows (Node 26.14.0, commit `b582e9b`) failed twice. Both fixes went to the integration
branch with targeted checks only, at the owner's request ("commits on the feature branch with a targeted check are
enough for the preview"); the full `npm run ci` runs in batch 15.

## 1. `npm run build`: MISSING_EXPORT for `WeekStrip` and `SessionComparison`

- **Cause:** two folders held a logic module and a component whose names differed only in case: `weekStrip.ts` and
  `WeekStrip.tsx` in `apps/web/src/features/nutrition/diary/`, and `sessionComparison.ts` and `SessionComparison.tsx`
  in `apps/web/src/features/training/logger/`. On a case-insensitive file system `import './WeekStrip'` tries `.ts`
  before `.tsx` and finds `weekStrip.ts`, which has no `WeekStrip` export.
- **Fix:** the logic modules and their tests are now `weekStripModel.ts`, `weekStripModel.test.ts`,
  `sessionComparisonModel.ts` and `sessionComparisonModel.test.ts`; the six importers are updated.
- **Guard:** `npm run check:case` (`scripts/check-case-clash.ts`, tests in `scripts/check-case-clash.test.ts`, run by
  `npm run test:scripts`) fails when tracked paths, folders, or import paths without their extension differ only in
  case. It runs in `npm run ci` right after `format:check`. On the tree of `74b230e` it reports exactly the four
  clashes above; on this branch it reports none. `SetRow.tsx` and `setRow.css` are not a clash: an import of a CSS
  file always names its extension.
- **Branches in flight:** Q3F-2 (diary) and Q3F-3a (logger) edit importers of these modules. Git follows the renames;
  an importer that a branch edits keeps its other changes, and only the import line needs `Model` added if git
  reports a conflict there.

## 2. `npm run data:build`: SHA-256 mismatch for `usda-branded`

- **Cause:** `fdc.nal.usda.gov` sends two copies of `FoodData_Central_branded_food_csv_2026-10-29.zip`. L1's verifier
  saw both on 2026-12-08 (`docs/notes/L1-verify.md`, finding 8): ETag `6ae24372-1af04656` (SHA-256 `17f1e52e…`, the
  pin) and ETag `6aff0739-1af04656`, Last-Modified 2026-11-19 (SHA-256 `8083c1ee…`). The server cache copies from
  2026-12-08 08:45 and 23:08 UTC have the pinned digest; Kavin's three downloads and the server's download at
  2026-12-09 00:32 UTC got `8083c1ee…`.
- **Check:** both ZIPs are 451,954,262 bytes and hold the same 18 entries with equal names, sizes, compressed sizes and
  CRC-32s; only the entry timestamps differ (2026-10-23 and 2026-10-26). Python's `ZipFile.testzip()` passes on the
  new copy. The data is the same, so the build output is the same.
- **Fix:** `tools/data/sources.json` lists `8083c1ee…` in a new optional `sha256Alternates` field, with the check in
  `sha256AlternatesNote`. `tools/data/src/lib/sources.ts` accepts the pinned digest or a listed alternate, and its
  error message names every accepted digest. Two tests in `tools/data/src/lib/sources.test.ts` cover an alternate
  from a download and from the cache, and the message when nothing matches. `docs/DATA_LICENSES.md` names both.
- **If a third copy appears**, the build stops with the same clear message and keeps nothing in the cache. Compare
  the new ZIP's entries with the pinned one before adding its digest.

## Checks run (project dir, branch `Kav1n/win-case-fix` from `74b230e`)

- `node scripts/check-case-clash.ts`: no clash; the same function on the `74b230e` tree: the four clashes, exit 1.
- `node --test scripts/check-case-clash.test.ts`: 5/5. `npm run test:scripts`, `npm run typecheck`,
  `npm run lint:changed` (12 files) and Prettier on the changed files: pass.
- Vitest, 11 files and 79 tests: the four renamed or component tests, `sources.test.ts`, and the seven tests that
  import `DiaryPage` or `FinishSummarySheet`.
- `npm run build`: pass. `npm run check:bundle`: PASS, 14.37 KB headroom under the 200 KB gzip limit (185.63 KB).
- Not run: Windows itself (not available here), E2E (the change is renames and data-tool code; the batch runs it).
