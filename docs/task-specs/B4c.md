# B4c — Entry bundle diet: zod and the table schemas out of the initial route

Coordinator spec, 2026-12-07. Build task: `_build-common.md` applies. Reviewer: a different model family, using the
"Review checks" section below.

## Goal
- The initial route is 191.61 KB gzip of the 200 KB budget (ADR-0002, ARCH §16 table "Initial JS ≤ 200 KB gzip").
  Each F1 branch adds 2–4 KB on its own (B4b 194.24, B5a 195.49, B7a2 193.70 KB), and F2 adds more Today cards and
  routes, so the merged features would pass 200 KB.
- Take code the first render doesn't need out of the initial route, mainly zod and the 16 synced-table schemas, with
  **no behaviour change**. Expected saving 20–30 KB gzip; at least 12 KB, or a measured explanation of why not.
- Add a guard so zod and the table schemas stay out.

## Read
- `AGENTS.md`, `docs/task-specs/_build-common.md`, this spec.
- `docs/KNOWN_ISSUES.md` K29 (how Rolldown 1.3.4 places modules in the entry chunk; `sideEffects`) and K24 (WebKit
  E2E under load); `docs/task-specs/_feature-common.md`, the bundle rule (lines 62–77).
- `docs/ARCHITECTURE.md` §3.2 (boot), §4.1, §4.7 and §4.9 (registry, read-time defaults), §16 (budget); ADR-0002.
- Code: `scripts/check-bundle.ts`, `apps/web/vite.config.ts`, `apps/web/src/main.tsx`, `apps/web/src/app/boot.ts`
  and `boot.test.ts`, `apps/web/src/db/` (`schema.ts`, `bootSnapshot.ts`, `read/settings.ts`, `open.ts`, `meta.ts`,
  `housekeeping.ts`, `catalogStatus.ts`), `apps/web/src/lib/format.ts`, `packages/core/package.json`,
  `packages/core/src/schema/` (`index.ts`, `zod.ts`, `common.ts`, `registry.ts`, `define.ts`, `tables/settings.ts`,
  `tables/targets.ts`), `e2e/db-csp.spec.ts`.

## What the coordinator found (at `74d0181`; verify before relying on it)
- Initial route: 613 KB raw, 191.61 KB gzip. Largest parts (raw KB): react-dom 202, dexie 96, zod 91, router-core 51,
  react-aria 36, app 26, ui 14, `core/schema/tables` 14, `core/schema` 8.
- Paths that pull zod and every table schema into the entry:
  - `db/schema.ts` imports `TABLE_NAMES`, defined in `core/schema/registry.ts`, which imports all 16 `tables/*.ts`.
  - `app/boot.ts` `checkSettings()` calls `parseRecord('settings', row)` before the first render.
  - `db/bootSnapshot.ts` → `db/read/settings.ts` → `applyDefaults` (registry), `SETTINGS_DEFAULTS` and
    `TARGETS_DEFAULTS` (defined in zod modules `tables/settings.ts` and `tables/targets.ts`) and `SINGLETON_IDS`
    (defined in `common.ts`, which builds zod schemas at the top level).
  - `lib/format.ts` imports values from `@castiron/core/schema`.
  - `packages/core/package.json` lists `./src/schema/zod.ts` in `sideEffects`, and the schema barrel `index.ts` does
    `export * from './zod.ts'`, so any import through `@castiron/core/schema` may keep `zod.ts`, and with it zod, in
    the entry. A module with top-level `z.…()` calls is kept whole once any of its exports is used.
  - Also check `db/open.ts` (`ensureMeta`, the clock), `db/housekeeping.ts` (statically imported by `boot.ts`, runs at
    idle), `db/catalogStatus.ts` (imported by `main.tsx`), router search-param validation, and the shell and Today code.

## Decisions (binding)
1. **No behaviour change.** Boot reads the same data, applies the same defaults, validates the same row and logs the
   same codes (one log line may move to idle, see 3); the UI is identical.
2. **Real deferral only.** Code the first render needs stays static. Never await a dynamic import before the first
   render: that moves bytes out of the metric without making the app faster. Don't hide imports from
   `check-bundle.ts`'s regexes or change how it measures the initial route.
3. The settings validity check may move from before the first render to an idle step. That step lazy-imports
   the parser, logs `boot/settings.checked` with `settings: none | valid | invalid`, and still logs
   `boot/settings.invalid` (warn) for an invalid row. `boot/ready` then no longer carries `settings`. Update
   `boot.test.ts` and `e2e/db-csp.spec.ts` (which waits for the result) to match, keeping what they prove: zod runs
   under the CSP without errors. Idle order: rest timer (user-visible, so it stays first), settings check, catalog,
   housekeeping (B4b will add its sync step after the catalog).
4. **Keep `@castiron/core/schema`'s public API** (every export, same names and types), so other branches compile
   unchanged. Zod-free values move into new zod-free modules (names up to you) that the old modules re-export. The
   entry imports them through a new zod-free export subpath (for example `@castiron/core/schema/base`) added to
   `packages/core/package.json` `exports`; never through the full barrel.
5. `TABLE_NAMES` becomes a literal tuple in §4.9 order in a zod-free module, with a test that it equals
   `Object.keys(TABLES)`.
6. **One source of truth for defaults.** `SETTINGS_DEFAULTS`, `TARGETS_DEFAULTS` and anything they use (for example
   `REST_DEFAULTS_SEC`) are defined once, in zod-free modules, and the table definitions import them. Move each block
   verbatim (same order and comments) so other branches' added lines can be ported at merge time. Boot's read-time
   defaults use a zod-free helper; `registry.applyDefaults` keeps its signature (it may delegate).
7. **Guard.** `npm run check:bundle` fails, naming the modules, when any `node_modules/zod/` module or any
   `packages/core/src/schema/tables/` module is in an initial-route chunk (the entry plus its static imports, as
   `check-bundle.ts` defines it today). Suggested: a small plugin in `apps/web/vite.config.ts` that writes the module
   ids of each chunk to a JSON file under `dist/.vite/` in `generateBundle`, which `check-bundle.ts` reads. Verify the
   Rolldown output API in the installed package. `check-bundle.ts` also prints the 15 largest initial-route modules
   (rendered size) so later tasks can see what costs what.
8. Optional, only if the main goal is met with time left: lazy `SyncBadge`/`Toast` internals, lucide icons by file.
   Don't touch `apps/web/src/features/**`.

## Allowed paths
- `packages/core/src/schema/**` (new zod-free modules, re-exports, tests); `packages/core/package.json` (`exports`
  and, if needed, `sideEffects` only).
- `apps/web/src/main.tsx`; `apps/web/src/app/boot.ts`, `boot.test.ts` and other `apps/web/src/app/**` files only
  where an entry-time import must change; `apps/web/src/db/**`; `apps/web/src/lib/**`; `apps/web/vite.config.ts`;
  `apps/web/tsconfig*.json` and `eslint.config.*` only if the new subpath needs a mapping or a layer-rule entry.
- `scripts/check-bundle.ts` (and a test for it); `e2e/db-csp.spec.ts`.
- `docs/notes/B4c.md`.
- Not allowed: `apps/web/src/features/**`, `apps/web/src/sync/**`, `apps/server/**`, `tools/**`, root `package.json`
  and `package-lock.json` (no new dependencies), ADRs, PRD and ARCHITECTURE (propose changes in your note),
  coordinator-owned files.

## Keep conflicts small
Other branches change these files at the same time: `app/boot.ts`, `boot.test.ts` and `main.tsx` (B4b adds a
`startSync` idle step), `db/read/settings.ts` and the settings and targets tables (B7a1, B5a and B7a2 may add fields
and defaults), `app/Shell.test.tsx` (B5a, B7a1, B7a2). Keep edits there minimal and mechanical; don't reformat or
reorder code you don't need to change.

## Tests and verification
- Unit tests: the `TABLE_NAMES` equality; the zod-free defaults helper gives the same result as
  `registry.applyDefaults` for settings and targets (including rows that lack fields and tombstones); the defaults
  parse with each table's schema; boot's idle settings check (none, valid, invalid and its logs); the guard (for
  example against a small JSON fixture).
- Measure at your base and at the end: `check:bundle` totals and the 10 largest initial-route modules. Put both in
  your note.
- Prove the guard: temporarily import a zod-based value in `boot.ts`, show `check:bundle` failing with the module
  names, then remove it (don't commit it).
- `npm run ci` green at your final commit. K24 gate: when the only failures are WebKit timeouts in specs you don't
  touch, rerun those files alone with `--workers=1` and report any that still time out. `e2e/db-csp.spec.ts` must
  pass alone in all three projects.

## Done when
The initial route is at least 12 KB gzip smaller (target 20–30) with zod and the table schemas out of it, the guard
runs in `check:bundle`, CI is green, the tree is clean, and `docs/notes/B4c.md` is committed.

## Hand-off
`docs/notes/B4c.md` as `_build-common.md` says, then `worker_done` with: branch and final commit, check:bundle before
and after, the top initial-route modules before and after, files changed, and anything you changed from this spec or
couldn't do.

## Review checks
1. No behaviour change: the same boot reads, defaults and validation; the logs as decision 3 says.
2. Real deferral: nothing awaited before the first render was moved out of the metric.
3. The public API of `@castiron/core/schema` is unchanged (exports and types).
4. Defaults have one source of truth; the moved blocks are verbatim.
5. The guard works: the reviewer adds a zod import to `boot.ts` and sees `check:bundle` fail, then reverts it.
6. Edits to the shared files listed above are minimal.
7. CI green with the K24 gate; the numbers in the note match a fresh build.
