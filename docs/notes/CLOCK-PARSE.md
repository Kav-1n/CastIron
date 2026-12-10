# CLOCK-PARSE — Unified clock parser with 12-hour AM/PM support

## Outcome

Unified the nutrition and training clock parsers into a single shared implementation at `apps/web/src/lib/clock.ts`
(re-exported from `apps/web/src/lib/index.ts`) and extended it to accept common 12-hour AM/PM forms such as `"7pm"`,
`"7 pm"`, `"12am"`, `"12 p.m."`, `"1:30 p.m."`, `"1.30 a.m."`, `"730pm"`, and `"1130 am"` (including narrow no-break
space U+202F). Existing callers, wrapper signatures, error copy, and 24-hour `HH:MM` blur normalization are unchanged.

## What changed for the user

- In the nutrition diary entry **Time** field (`EntryEditSheet.tsx`) and diary section **Starts at** field
  (`DiarySettingsSection.tsx`), typing 12-hour inputs like `"7pm"`, `"7 pm"`, `"12 p.m."`, `"1:30 p.m."`, `"1.30 a.m."`,
  `"730pm"`, or `"1130 am"` now parses cleanly and normalizes to 24-hour `HH:MM` (for example `"19:00"`) when the field
  loses focus, instead of triggering a validation error.
- All previously accepted 24-hour separated (`"8:05"`, `"19.30"`), 3–4 bare-digit (`"730"`, `"1330"`), and 12-hour
  separated (`"1:30 PM"`, `"7:30pm"`) inputs continue to parse identically.
- Invalid inputs (such as `"7"`, `"0 am"`, `"13pm"`, `"7:5"`, `"7.5pm"`, `"7:30 pmm"`, `"pm"`, `"noon"`) are still
  rejected with the existing unchanged copy (`TIME_ERROR_TEXT`, `SECTION_TIME_ERROR`).

## Where the parser lives and why

- Placed the shared parser (`Clock`, `parseClock`, `formatClock`) in `apps/web/src/lib/clock.ts` and exported it via
  `apps/web/src/lib/index.ts` (`export * from './clock';`), matching the existing barrel pattern for `dates`, `format`,
  and `storage`.
- `docs/adr/0002-frontend-stack.md` (line 40) designates `src/lib/` for small shared helpers, and `eslint.config.js`
  (lines 532 and 559) forbids cross-feature imports between `features/nutrition` and `features/training` while allowing
  both features to import from `@/lib/*` (as `workoutTimes.ts` already does for `@/lib/dates`).
- Kept `apps/web/src/features/nutrition/clock.ts` (`parseClock`, `formatClock`, `Clock`, `normalizeClockText`,
  `clockText`) and `apps/web/src/features/training/history/workoutTimes.ts` (`parseClockTime`) as thin wrappers with
  their existing names, signatures, and return shapes so no caller changed.

## Training `type="time"` invariance (Requirement 7)

All three workout time inputs in `apps/web/src/features/training/logger/WorkoutTimesDialog.tsx` render `<TextField>`
with `type="time"`:

- Line 253: completed workout **Start time** (`type="time"`)
- Line 270: completed workout **End time** (`type="time"`)
- Line 304: active workout **Start time** (`type="time"`)

Because HTML `type="time"` inputs only supply `HH:MM` (or `""`) to JavaScript, and the shared `parseClock` maps every
valid `HH:MM` identically to the previous `parseClockTime` (returning `{ hh, mm, normalized }` via the wrapper), what
training saves is completely unchanged. Both `hv1-unit.test.ts` (unchanged) and `e2e/training-repeat-times.spec.ts`
(desktop-chromium and iphone-webkit) pass without modification.

## Files changed

- `apps/web/src/lib/clock.ts` (new) — shared `Clock`, `parseClock`, and `formatClock`.
- `apps/web/src/lib/clock.test.ts` (new) — table-driven Vitest suite covering 40 valid cases, 41 invalid cases, and
  `formatClock` formatting.
- `apps/web/src/lib/index.ts` — added `export * from './clock';`.
- `apps/web/src/features/nutrition/clock.ts` — delegated `parseClock`/`formatClock`/`Clock` to `@/lib/clock` and
  updated header/doc comments to list 24-hour, bare-digit, and 12-hour AM/PM formats.
- `apps/web/src/features/training/history/workoutTimes.ts` — delegated `parseClockTime` to `@/lib/clock` (`parseClock`
  + `formatClock`) and updated its doc comment.
- `e2e/nutrition-edit.spec.ts` — added `[NU-2] accepts 12-hour "7 pm" in entry Time, normalizes to 19:00, and saves`.
- `docs/notes/CLOCK-PARSE.md` — this hand-off note.

Existing unit test files `apps/web/src/features/nutrition/clock.test.ts` and
`apps/web/src/features/training/history/hv1-unit.test.ts` were left untouched and continue to pass.

## Fail-before vs pass-after (new E2E `"7 pm"` case)

- **Fail-before on `869f8e0c`** (`npm run build -w @castiron/web` on base commit, then `-g "7 pm"`):
  - `desktop-chromium` (load `13.62`): **FAIL** at `e2e/nutrition-edit.spec.ts:152` — `Expected: "19:00"`,
    `Received: "7 pm"` (the old parser rejected `"7 pm"`, leaving the raw text on blur).
  - `iphone-webkit` (load `15.33`): **FAIL** at `e2e/nutrition-edit.spec.ts:152` — `Expected: "19:00"`,
    `Received: "7 pm"`.
- **Pass-after on branch tip** (`npm run build` on `Kav1n/clock-parse`, full `e2e/nutrition-edit.spec.ts`):
  - `desktop-chromium` (load `14.39`): **PASS** (`5 passed`, `"7 pm"` test passed in `1.9s`).
  - `iphone-webkit` (load `20.71`): **PASS** (`3 passed, 2 skipped`, `"7 pm"` test passed in `2.3s`).

## Commands run

| Command | Load (1m) | Result |
| --- | --- | --- |
| `npm run build -w @castiron/web` (base `869f8e0c`) | 12.81 | PASS |
| `playwright test e2e/nutrition-edit.spec.ts -g "7 pm" --project=desktop-chromium` (base `869f8e0c`) | 13.62 | FAIL (`"7 pm"` != `"19:00"`, expected fail-before) |
| `playwright test e2e/nutrition-edit.spec.ts -g "7 pm" --project=iphone-webkit` (base `869f8e0c`) | 15.33 | FAIL (`"7 pm"` != `"19:00"`, expected fail-before) |
| `npx prettier --check <6 changed files>` | 25.25 | PASS (all 6 files formatted) |
| `npm run typecheck` | 25.25 | PASS (all workspaces + root + e2e) |
| `LINT_BASE=869f8e0c npm run lint:changed` | 25.25 | PASS (6 changed files, 0 issues) |
| `npx vitest run src/lib/clock.test.ts nutrition/clock.test.ts hv1-unit.test.ts --maxWorkers=2` | 25.25 | PASS (3 files, 99/99 tests: 81 + 5 + 13) |
| `nice -n 10 npm run build` | 14.94 | PASS (`4317` modules; manifest `fixtures`) |
| `nice -n 10 npm run check:bundle` | 14.94 | PASS (`6.79 KB` headroom under 200 KB gz) |
| `nice -n 10 npm run perf:chunks` | 14.94 | PASS (`50` initial, `275` lazy, `1` WASM) |
| `playwright test e2e/nutrition-edit.spec.ts --project=desktop-chromium --workers=1` | 14.39 | PASS (`5 passed`, 20.6s) |
| `playwright test e2e/nutrition-edit.spec.ts --project=iphone-webkit --workers=1` | 20.71 | PASS (`3 passed, 2 skipped`, 14.5s) |
| `playwright test e2e/training-repeat-times.spec.ts --project=desktop-chromium --workers=1` | 17.60 | PASS (`4 passed`, 18.5s) |
| `playwright test e2e/training-repeat-times.spec.ts --project=iphone-webkit --workers=1` | 15.85 | PASS (`4 passed`, 25.1s) |

All Playwright runs used `nice -n 10 timeout 600 dbus-run-session -- ... --workers=1 --retries=0 --trace=off` with
`E2E_PORT=4964`.

## Merge fit

Checked with `git merge-tree --write-tree HEAD <ref>` after `git fetch origin`:

- `refs/coord/batch18` (`587fd104`): **CLEAN** (no conflicts).
- `refs/coord/batch19` (`225e1b91`): **CLEAN** (no conflicts).
- `origin/Kav1n/catalog-notice`: absent on `origin` at check time; local `refs/heads/Kav1n/catalog-notice` (`92bbf9c8`)
  also merged **CLEAN** (no conflicts).

## Open issues and follow-ups

None.
