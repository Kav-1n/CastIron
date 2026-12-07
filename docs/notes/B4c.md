# B4c — Entry bundle diet: hand-off note

Branch `b4c-bundle`, based on `6f60c10`. Versions checked in `node_modules`: rolldown 1.3.4, vite 8.4.1,
zod 4.6.7.

## Outcome
Zod and the 16 synced-table schemas are no longer in the initial route. The initial route went from **191.61 KB to
165.31 KB gzip** (26.30 KB saved, 34.69 KB headroom under the 200 KB budget). `npm run check:bundle` now fails, naming
each module, when any `node_modules/zod/` or `packages/core/src/schema/tables/` module is in an initial-route chunk.
It also prints the 15 largest initial-route modules. Boot does the same reads, applies the same defaults and runs the
same validation. The settings check now runs as an idle step and logs as decision 3 says.

## Measurements (fresh `npm run build` then `npm run check:bundle`)

| | Before (`6f60c10`) | After |
|---|---|---|
| Initial route, raw | 613.88 KB | 502.71 KB |
| Initial route, gzip | **191.61 KB** | **165.31 KB** |
| Initial chunks | 2 | 12 (all `modulepreload`ed in `index.html`) |
| Guard result | would flag 35 modules (18 zod, 17 tables incl. `slots.ts`) | PASS |

Largest initial-route modules (rendered size, before minification):

| # | Before | After |
|---|---|---|
| 1 | 516.95 react-dom-client.production.js | 516.95 react-dom-client.production.js |
| 2 | 197.56 dexie.js | 197.56 dexie.js |
| 3 | 49.77 zod/v4/core/schemas.js | 35.28 router-core load-client.js |
| 4 | 35.28 router-core load-client.js | 33.30 router-core router.js |
| 5 | 33.30 router-core router.js | 17.74 react-aria usePress.mjs |
| 6 | 24.80 zod/v4/classic/schemas.js | 17.33 router-core new-process-route-tree.js |
| 7 | 17.81 react-aria usePress.mjs | 16.24 app/Shell.tsx |
| 8 | 17.33 router-core new-process-route-tree.js | 15.90 app/commands.tsx |
| 9 | 16.99 zod/v4/core/json-schema-processors.js | 15.60 react.production.js |
| 10 | 16.24 app/Shell.tsx | 9.96 react-router link.js |

After, ranks 11 to 15: @tanstack/history 9.75, react-aria useFocusVisible 9.74, scheduler 8.84, ui/Toast.tsx 8.68,
features/today/TodayPage.tsx 7.85.

The after build has 12 initial chunks because the new dynamic imports (`@castiron/core/schema`, `@/db/housekeeping`)
make Rolldown split out shared code. `check-bundle.ts` still counts the entry plus everything it imports statically,
and `index.html` preloads all 12 with `modulepreload`, so loading them is not a waterfall and the number is honest.

## Guard proof
I temporarily added `import { Settings } from '@castiron/core/schema'` and
`if (Settings.safeParse(null).success) log(...)` to `apps/web/src/app/boot.ts`, rebuilt, and ran `check:bundle`:

```
  TOTAL                                      raw 614.06 KB | gzip 197.66 KB
FAIL: 35 module(s) that only validation needs are in the initial route (B4c). ...
  node_modules/zod/v4/core/util.js (Zod, in assets/schema-BldgHPRW.js)
  node_modules/zod/v4/core/core.js (Zod, in assets/schema-BldgHPRW.js)
  ...
  packages/core/src/schema/tables/waterLogs.ts (a table schema, in assets/schema-BldgHPRW.js)
  packages/core/src/schema/tables/workouts.ts (a table schema, in assets/schema-BldgHPRW.js)
EXIT 1
```

That total (197.66 KB) is under the budget, so only the new guard caught it. I reverted the change and it was not
committed.

## Files changed
Core (`packages/core`):
- `package.json`: `exports` gains `"./schema/base": "./src/schema/base.ts"`. `sideEffects` unchanged.
- New zod-free modules under `src/schema/`:
  - `values.ts`: `SINGLETON_IDS`, `HLC_RE`, `REST_DEFAULTS_SEC`, `APPARATUS`, `GYM_EQUIPMENT`, moved verbatim with
    their comments.
  - `tableNames.ts`: `TABLE_NAMES` as a frozen literal tuple, `satisfies readonly TableName[]`.
  - `defaults.ts`: `deepFreeze`, the default ids, `SETTINGS_DEFAULTS`, `TARGETS_DEFAULTS` (blocks moved verbatim,
    same order and comments), and the zod-free `applyDefaultsFrom` helper.
  - `base.ts`: the `@castiron/core/schema/base` entry. It re-exports the above, plus the types `TableFields`,
    `TableName` and `TableRecord`.
- `common.ts`, `define.ts`, `registry.ts`, `tables/settings.ts` and `tables/targets.ts` now import and re-export the
  moved values, so every name the barrel exported before is still exported, as the same object. `registry.applyDefaults`
  keeps its signature and delegates to `applyDefaultsFrom`.
- `index.ts`: one added line, `export { applyDefaultsFrom }`. This is the only change to the public API, and it only
  adds a name.
- Tests:
  - `base.test.ts`: `base.ts` loads while zod, `zod.ts`, `common.ts`, `envelope.ts`, `define.ts`, `registry.ts` and
    `index.ts` are mocked to throw on load. A sanity test proves the mocks block.
  - `base-values.test.ts`: `TABLE_NAMES` equals `Object.keys(TABLES)`. The barrel and `base` export the same objects.
    The defaults are frozen and parse with each table's schema. `applyDefaultsFrom` equals `applyDefaults` for
    settings and targets with empty rows, tombstones, partial rows and full rows. Filled values are fresh copies.
- **Outside my allowed paths, approved by the coordinator (reply `msg_1bc3d3829c36`):**
  `src/sync/hlc.ts`, import lines only. It imported `HLC_RE` from the full schema barrel. `db/open.ts` reaches it
  through `@castiron/core/sync`, so zod and every table stayed on the first-render path even after the web changes.
  Rolldown put them in a shared `schema-*.js` chunk that the entry imports statically (197.62 KB in that build). It now
  has `import type { Hlc } from '../schema/common.ts'` and `import { HLC_RE } from '../schema/values.ts'`.
  `common.ts` re-exports `HLC_RE`, so `@castiron/core/schema` and `@castiron/core/sync` export the same names as
  before. No other `core/sync` module needed the change.

Web (`apps/web`):
- `src/db/schema.ts`, `src/db/read/settings.ts`, `src/db/bootSnapshot.ts`: take values from
  `@castiron/core/schema/base`, and use `import type` for anything from the barrel. These are mechanical import edits.
- `src/app/boot.ts`:
  - No static import of the schema barrel or of housekeeping.
  - The pre-render step is `Promise.all([ensureMeta, fillBootSnapshot])`. `boot/ready` logs only
    `{hasSyncedRecords}`.
  - New idle step `settings`. It imports `@castiron/core/schema` dynamically, then reads and validates the settings
    row. It logs `boot/settings.checked` with `{settings: 'none' | 'valid' | 'invalid'}` and still logs
    `boot/settings.invalid` (warn).
  - The housekeeping step does `await import('@/db/housekeeping')`.
  - Idle order is rest timer, settings, catalog, housekeeping. The step list stays a flat array, so B4b's `sync` step
    can go after catalog.
- `src/app/boot.test.ts`:
  - `ready` data is now `{hasSyncedRecords: false}`.
  - New tests for `settings.checked` with none, valid and invalid rows, and the invalid warning.
  - The order test asserts ready, rest timer, settings.checked, catalog, housekeeping.
  - The cancel test asserts no `settings.checked`.
- `vite.config.ts`: plugin `castiron:chunk-modules`. In `generateBundle` it writes `dist/.vite/chunk-modules.json`:
  for each chunk, its repo-relative module ids and their rendered lengths.
- `e2e/db-csp.spec.ts`: `expectBootReady` became `expectSettingsChecked(page, settings, count)`. It waits for `ready`
  and `settings.checked` with the expected value, and asserts no `settings.failed`. So the CSP spec still proves that
  Zod loads and validates under the production CSP, now in its lazy chunk.

Scripts:
- `scripts/check-bundle.ts`: reads `chunk-modules.json` for the initial chunks, prints the 15 largest modules, and
  fails (exit 1) listing every forbidden module and its chunk. It also fails if the JSON is missing, malformed or
  stale (an initial chunk is not in it), so the guard cannot pass silently.
- `scripts/check-bundle.test.ts`: tests the module listing and the forbidden-module detection against small fixtures
  (8 tests, `node:test`).

## Decisions
- **The settings check imports the parser before it reads the row, on every boot.** A fresh install has no settings
  row. If the import came after the read, Zod would never load there, and the CSP spec would no longer prove that
  Zod's code runs under the production CSP. The import is in an idle step, so first render does not wait for it.
- **Housekeeping is a lazy import** in its idle step. It used to be a static import that pulled the barrel in.
- **`applyDefaultsFrom` takes the defaults object** (`applyDefaultsFrom(SETTINGS_DEFAULTS, row)`), so boot can fill
  defaults without the registry. It is exported from `base` and, as an addition, from the barrel.
- **`deepFreeze` moved to `defaults.ts`**, so the defaults are frozen where they are defined. `define.ts` re-exports
  it.
- I did no optional extras from decision 8 (lazy `SyncBadge`/`Toast`, lucide icons by file). The main goal is met with
  room to spare. Ranks 7, 8 and 14 above show where a follow-up could save more.

## Follow-up from the coordinator: core `sideEffects: false` and dexie-react-hooks (`msg_14ccc1143cf8`)

**I did not change `packages/core` `sideEffects`. Setting it to `false` is not safe, and it would not keep zod out.**
Each experiment below was temporary: files under `apps/web/src/lib/b4cExp*.ts` plus a few lines in `boot.ts`. All of
it was reverted and none of it was committed.

The experiment copies the F1 shape:
- `b4cExpData.ts` imports `SINGLETON_IDS` from `@castiron/core/schema` (the full barrel) and also exports a plain
  constant.
- `b4cExpIndex.ts` re-exports both from `./b4cExpData`.
- `boot.ts` (eager) uses the constant only.
- A lazy chunk (a dynamic import, like a route page) uses the data function.

| Run | core `sideEffects` | `check:bundle` | Initial gzip | `z.config({jitless:true})` in the build |
|---|---|---|---|---|
| A: eager code uses nothing from the data module (re-export only) | `["./src/schema/zod.ts"]` | PASS | 165.41 KB | kept |
| B: eager code uses the constant from the data module | `["./src/schema/zod.ts"]` | **FAIL**, 35 modules | 197.87 KB | kept |
| C: as B | `false` | **FAIL**, the same 35 modules | 197.87 KB | **dropped** |
| D: as B, but the data module imports from `@castiron/core/schema/base` | `["./src/schema/zod.ts"]` | PASS | 165.68 KB | kept |

What the runs show (Rolldown 1.3.4):
- **Run A:** an unused re-export through a side-effect-free web module pulls nothing into the entry. Rolldown placed
  the data module in the lazy chunk.
- **Runs B and C:** once eager code uses any binding of a module that statically imports the barrel, that module joins
  the entry graph. Rolldown then puts the barrel's modules, including `common.ts`, `zod.ts` and zod itself, into a chunk
  the entry imports statically. The lazy schema chunk includes them anyway, so `sideEffects` does not change where they
  go. This is K29 (placement follows static reachability from the entry); side-effect flags only decide whether an
  unused module is kept at all.
- **Run C, why `false` is unsafe:** the minified output had no `jitless:!0`, only Zod's own reads of `jitless`. The
  build with the array has `T({jitless:!0})`. The coordinator's assumption was that `z.config` runs whenever a schema
  module uses the `z` export. It does not hold, because `zod.ts` does `export { z }` of an imported binding: Rolldown
  resolves every `import { z } from './zod.ts'` straight to the zod package. So `zod.ts` counts as unused, and with
  `sideEffects: false` it is dropped together with its `z.config` call. Zod would then probe `new Function` under the
  CSP. `side-effects.test.ts` guards exactly this, so I kept the array.
- **Run D, the fix that works:** eager-reachable code (a feature's `data.ts` that its `index.ts` re-exports, any `@/db`
  module) takes values from `@castiron/core/schema/base` and uses `import type` for types from the barrel. Proposal for
  `_feature-common.md`: "Modules that eager code can reach import values from `@castiron/core/schema/base`. Only
  validation code (lazy) imports `@castiron/core/schema`." The guard enforces it at merge time, naming the modules.
  Route search validation that calls zod directly is excluded, as the coordinator said.

**dexie-react-hooks: I checked it, and it is not worth the change, so it is not committed.** Rolldown 1.3.4 supports
`build.rolldownOptions.treeshake.moduleSideEffects` with rules (`ModuleSideEffectsRule[]`; unmatched modules keep their
`package.json` behaviour). I tried
`moduleSideEffects: [{ test: /[\\/]node_modules[\\/]dexie-react-hooks[\\/]/, sideEffects: false }]`:
- At this base, no shipped module calls a dexie-react-hooks hook. The library is in the entry only because
  `main.tsx` imports `loadCatalog` from `db/catalogStatus.ts`, which also imports `useLiveQuery`. The rule drops those
  919 bytes and saves only 0.09 KB gzip (165.31 to 165.22 KB).
- In the B7a2 shape (eager code uses a binding of a data module whose hooks come from `db/hooks.ts`, and a lazy chunk
  calls the hook), the build was byte-identical with and without the rule. dexie-react-hooks, `db/hooks.ts` and the
  data module share one chunk that the entry imports statically (0.96 KB gzip). The same happens when a lazy chunk
  calls `useCatalogStatus`: `catalogStatus.ts` and the library move into a shared chunk the entry imports.
- So the rule does not move the library out of the initial route in the case B7a2 hit. The fix is the same as for
  zod: keep eager-used bindings out of modules that import `@/db` hooks (for example, move `loadCatalog` into its own
  module, and keep feature constants out of `data.ts`).

## Commands and results
- `npm run build`, then `npm run check:bundle`, at base and at the end: the numbers above.
- Core vitest (`schema`, `sync`, `--maxWorkers=2`): all pass, including the new `base*` files (15 tests).
- Web vitest (`apps/web/src/app`, `apps/web/src/db`): 28 files, 446 tests passed.
- `node --test scripts/check-bundle.test.ts`: 8/8 passed.
- `npm run typecheck`: exit 0. eslint and prettier on the touched files: clean.
- `npm run ci` (`E2E_PORT=4960`): see the CI section below.

## CI
`npm run ci` with `E2E_PORT=4960` at `4f4b4dd`; the code has not changed since, only this note:
- `format:check`, `lint` and `typecheck` passed.
- `test:coverage`: 104 files, of which 102 passed. 2229 tests passed, 1 skipped, 2 failed. Both failures were
  load timeouts in files I didn't touch:
  - `apps/server/src/worker-routing.test.ts` "a missing UPC shard (cors)", 30 s (K24);
  - `apps/web/src/features/today/CustomizeTodaySheet.test.tsx`, 5 s.
- **K24 gate:** both files rerun alone passed (2 files, 29 tests). Then I ran the skipped stages one by one:
  - `build`: exit 0.
  - `check:bundle`: exit 0, 165.31 KB gzip, PASS.
  - `audit`: exit 0. Only the existing moderate advisories (glob via workbox-build) remain, below `--audit-level=high`.
  - `e2e`: exit 1. 116 passed, 2 skipped, 2 failed. Both failures are
    `e2e/shell.spec.ts:329` "has no horizontal overflow at 320 px and 720 px (200% zoom reflow)", in iphone-webkit
    and desktop-webkit. The error is a page error: "Fetch API cannot load http://localhost:4960/data/manifest.json
    due to access control checks". WebKit reports this when a navigation cancels the idle catalog fetch, and
    `db-sw.spec.ts` documents the same WebKit behaviour. The test does six `page.goto` calls in a row.
- **That failure is not from B4c.** With `--workers=1 --repeat-each=3` in both WebKit projects it failed 3 of 6 runs
  at HEAD, 3 of 6 with the catalog step moved ahead of the settings step, and 3 of 6 with `apps`, `packages`,
  `scripts` and `e2e` checked out at the base `6f60c10` (same error text). I restored all of those afterwards.
  Proposed follow-up, outside my allowed paths: in that test, wait for `networkidle` before each `page.goto`, as
  `db-sw.spec.ts` does. Or add a K-entry for the WebKit aborted-fetch page error.
- `npx playwright test e2e/db-csp.spec.ts` alone: 3/3 passed (desktop-chromium, desktop-webkit, iphone-webkit).
- `node --test scripts/check-bundle.test.ts`: 8/8 (not part of CI; see below).

## Open issues and follow-ups
- `scripts/check-bundle.test.ts` is not in CI. The root vitest projects don't include `scripts/`, and wiring it in
  needs a root `package.json` or vitest config change, which is outside my allowed paths. Proposal: add
  `"test:scripts": "node --test scripts/*.test.ts"` and run it in `ci`.
- `dist/.vite/chunk-modules.json` ships in `dist`. It holds only repo-relative module ids and sizes, and the service
  worker does not precache it. Moving it outside `dist`, or deleting it after `check:bundle`, is possible if that
  matters.
- Merge notes for the coordinator:
  - B5a, B7a1 and B7a2 add settings or targets defaults. Port those lines into `packages/core/src/schema/defaults.ts`;
    the table files now import their defaults from there.
  - B4b adds its `sync` idle step after `catalog` in `boot.ts`.
