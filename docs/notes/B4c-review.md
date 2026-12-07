VERDICT: PASS

# B4c Review — Entry bundle diet (`Kav1n/b4c-bundle` @ `4495e36`, base `6f60c10`)

- **Reviewer:** Gemini 4 Carbon (High) — independent cross-family review
- **Author:** Claude Opus 5.5 (`4495e36`, 5 commits over `6f60c10`)
- **Diff reviewed:** `git diff Kav1n/feat-fitness-nutrition-app...HEAD` (24 files: 23 code/test files + `docs/notes/B4c.md`)
- **Issue counts:** **0 blocker · 0 major · 2 minor · 2 nit**

---

## 1. `npm run ci` and Test Results (`E2E_PORT=4965`)

Ran a fresh build and full CI (`apps/web/dist` deleted before starting):

| Stage | Exit | Result |
|---|---|---|
| `format:check` | `0` | Prettier clean across repo |
| `lint` | `0` | ESLint clean (`--max-warnings 0`) |
| `typecheck` | `0` | Workspaces + root + `e2e/tsconfig.json` clean |
| `test:coverage` | `0` | **104/104 files passed**, **2,231 passed**, 1 skipped (`150.33s`). Coverage: all files `97.17%` lines / `89.09%` branches; `packages/core/src/schema` `99.52%` lines (`defaults.ts`, `tableNames.ts`, `values.ts`, `zod.ts`, `common.ts` all `100%`; `base.ts` is pure re-exports `0/0`); `apps/web/src/db` `100%` lines / `94.86%` branches; `apps/web/src/app/boot.ts` `100%` lines |
| `build` | `0` | `data:ensure` + `vite build` clean from empty `apps/web/dist` |
| `check:bundle` | `0` | **165.31 KB gzip** (`502.71 KB` raw), **12 initial chunks**, `34.69 KB` headroom, **0 forbidden modules** (`PASS`) |
| `e2e` | `1` | **115 passed**, 2 skipped, **3 failed** — all 3 in untouched `e2e/shell.spec.ts` on WebKit (see below) |
| `audit` (run standalone after `e2e`) | `0` | Only the 4 known K20 moderate `glob`/`minimatch` advisories under `workbox-build` (below `--audit-level=high`) |

### Targeted Reruns & Standalone Checks
- **`npx playwright test e2e/db-csp.spec.ts` (alone, all 3 projects):** **3/3 passed (`14.6s`)** — `desktop-chromium` (`2.2s`), `desktop-webkit` (`9.6s`), `iphone-webkit` (`10.4s`).
- **Author's unit load-timeout files (`--maxWorkers=2`):** both passed in our full `npm run ci` run AND when rerun alone:
  - `npx vitest run --maxWorkers=2 apps/server/src/worker-routing.test.ts`: **28/28 passed** (`a missing UPC shard (cors): 404` `6,452 ms`, exit `0`).
  - `npx vitest run --maxWorkers=2 apps/web/src/features/today/CustomizeTodaySheet.test.tsx`: **1/1 passed** (`1,553 ms`, exit `0`).
- **`node --test scripts/check-bundle.test.ts`:** **8/8 passed** (`123 ms` directly, `207 ms` via `cmd /c "node --test scripts/*.test.ts"`, exit `0`).
- **WebKit failures in untouched `e2e/shell.spec.ts` (K24 & pre-`ec06a91` base):** In full parallel CI, `[iphone-webkit] shell.spec.ts:80` timed out at `90s` on `page.goto('/today')` under CPU load, and `[iphone-webkit]` + `[desktop-webkit]` failed at `shell.spec.ts:329` (200% zoom reflow) with `pageerror: Fetch API cannot load http://localhost:4965/data/manifest.json due to access control checks` (plus `foods-generic.93c38237a5f6.json` on `desktop-webkit`). Rerunning `npx playwright test e2e/shell.spec.ts --workers=1` alone passed **46/48** (`shell.spec.ts:80` passed in `10.1s`; only the two `shell.spec.ts:329` aborted-catalog-fetch pageerrors remained, already fixed on integration in `ec06a91` after B4c's `6f60c10` base, and B4c touches no shell code).

---

## 2. Issues Found

### 1. [minor] `dist/.vite/chunk-modules.json` is emitted into `dist/` and publicly served by both server entries
- **Location:** `apps/web/vite.config.ts:31,56-60`, `scripts/check-bundle.ts:11`
- **What is wrong:** `chunkModules()` emits `.vite/chunk-modules.json` (`32,886` bytes, growing as F1/F2 features land) as a Rollup/Rolldown build asset inside `apps/web/dist/`. While it is **not** precached by the service worker, both the Node self-host server and Cloudflare Workers Static Assets serve `apps/web/dist` directly without filtering dot-directories, exposing build-only CI metadata as a public HTTP endpoint.
- **Evidence:**
  - **Service worker precache:** Not precached. `apps/web/vite.config.ts:112` sets `globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}', 'data/*.json']`; verified `apps/web/dist/sw.js` contains neither `.vite` nor `chunk-modules.json`.
  - **Node server (`apps/server/src/static.ts:68-114`):** Live probe against `node apps/server/src/node.ts` confirmed `GET http://localhost:4965/.vite/chunk-modules.json` returns **`200 OK`** (`content-type: application/json; charset=utf-8`, `cache-control: no-cache`, `32,886` bytes) because `removeDotSegments` only strips `.` and `..`, not `.vite`.
  - **Cloudflare Workers Static Assets (`apps/server/wrangler.jsonc:29`):** Wrangler's `createAssetsIgnoreFunction` (`node_modules/wrangler/wrangler-dist/cli.js`) ignores only `/.assetsignore`, `/_redirects`, and `/_headers` unless a `.assetsignore` file is present (none exists in `apps/web/public/`), so `.vite/chunk-modules.json` will be uploaded to Cloudflare's edge.
  - **Contents exposed:** Top-level `{ "chunks": { ... } }` listing all 23 client JS chunk filenames (including lazy chunks not yet visited), 478 module entries with repo-relative source paths (`apps/web/src/...`, `packages/core/src/...`), exact `node_modules/...` internal paths (revealing library internal layouts such as `node_modules/zod/v4/...`), 3 virtual IDs (`\u0000rolldown/runtime.js`, `\u0000vite/modulepreload-polyfill.js`, `\u0000vite/preload-helper.js`), and pre-minification `renderedLength` integers. Confirmed `0` absolute paths, `0` `..` escapes, and `0` secrets.
- **Suggested fix:** Write the report **outside `dist/`** in a `writeBundle` hook (`mkdirSync` + `writeFileSync`) to `apps/web/node_modules/.vite/chunk-modules.json` (already gitignored, ESLint-ignored, and outside static serving; content-hashed chunk names in `initialModules()` still fail on stale reports). In Q2/server hardening, also consider rejecting dot-prefixed path segments in `apps/server/src/static.ts` (or adding `.vite` to `apps/web/public/.assetsignore`).

### 2. [minor] `scripts/check-bundle.test.ts` is not executed by `npm run ci`
- **Location:** `scripts/check-bundle.test.ts:1-2` (root `package.json:43` was outside B4c's allowed paths)
- **What is wrong:** `scripts/check-bundle.test.ts` uses `node:test` rather than Vitest and is not invoked by `npm test`, `npm run test:coverage`, or `npm run ci`. A regression in `parseChunkModulesReport`, `forbiddenModules`, or `findStaticImports` would pass CI's unit stage silently.
- **Evidence:** `vitest.config.ts:6` runs only `projects: ['packages/core', 'apps/server', 'apps/web', 'tools/data']`, and root `package.json:43` has no `node --test` step. Verified `cmd /c "node --test scripts/*.test.ts"` passes 8/8 in `207 ms` on Windows PowerShell / `cmd.exe` (Node 26 expands the glob internally).
- **Suggested fix:** Smallest wiring in root `package.json`: add `"test:scripts": "node --test scripts/*.test.ts"` and insert `&& npm run test:scripts` right after `npm run test:coverage` in `"ci"` (2 lines changed, `+0.2s` CI runtime, no Vitest workspace config needed).

### 3. [nit] Stale test filename in `tableNames.ts` doc comment
- **Location:** `packages/core/src/schema/tableNames.ts:3`
- **What is wrong:** The header comment states `` `base.test.ts` checks that it equals `Object.keys(TABLES)`, in order ``, whereas `base.test.ts` mocks `./registry.ts` to throw and only checks `expect(base.TABLE_NAMES).toHaveLength(16)` (`base.test.ts:20`). The `Object.keys(TABLES)` equality check lives in `base-values.test.ts:15-18`.
- **Evidence:** `packages/core/src/schema/tableNames.ts:3` vs `packages/core/src/schema/base-values.test.ts:16` (`expect(base.TABLE_NAMES).toEqual(Object.keys(TABLES))`).
- **Suggested fix:** Change `base.test.ts` to `base-values.test.ts` on line 3 of `packages/core/src/schema/tableNames.ts`.

### 4. [nit] Follow-up doc proposals needed for `ARCHITECTURE.md` and eager route `validateSearch` in `_feature-common.md`
- **Location:** `docs/notes/B4c.md:170-173` (proposing doc updates outside B4c's allowed paths)
- **What is wrong:** B4c rightly avoided editing `docs/ARCHITECTURE.md` and `docs/task-specs/_feature-common.md`, and proposed adding the `@castiron/core/schema/base` rule to `_feature-common.md`. Two additional doc alignments should accompany that update when the coordinator amends docs:
  1. `docs/ARCHITECTURE.md` §2.1 / ADR-0002 §1 (`@castiron/core/schema/base` export), §3.2 Startup sequence (idle `settings` check logging `boot/settings.checked` between `restTimer` and `catalog`), and §4.8 / §4.11 (`values.ts` and `defaults.ts` as the defining modules re-exported by `common.ts`, `settings.ts`, and `targets.ts`).
  2. `_feature-common.md:55` and `docs/ARCHITECTURE.md:234` currently state `"Every search param is validated with Zod"`. Because feature route factories (`routes.tsx`) are registered eagerly in `apps/web/src/app/router.tsx:110-125`, calling `z` inside `routes.tsx` pulls `node_modules/zod/` into the initial route and **fails B4c's new `check:bundle` guard**!
- **Evidence:** Inspected all F1 branches: `Kav1n/b6a-training` (`apps/web/src/features/training/routes.tsx:5-8`) explicitly wrote zod-free search-param parsers to stay under the bundle guard, whereas **`Kav1n/b5a-food-diary`** (`features/nutrition/routes.tsx:22` → `./returnTo.ts:6` `import { z } from '@castiron/core/schema'`) and **`Kav1n/b7a2-body`** (`features/body/routes.tsx:2` → `./search.ts:1` `import { z } from '@castiron/core/schema'`) both pull Zod into the eager route graph and will fail `npm run check:bundle` upon merging with B4c (see §8 below).
- **Suggested fix:** Amend `_feature-common.md` §5 and `ARCHITECTURE.md` §3.3 to specify lightweight zod-free `validateSearch` functions on eager route definitions (optionally contract-tested against Zod schemas in unit tests, as B6a did), and strip the top-level `z` import from `b5a`'s `returnTo.ts` (keep `safeReturnTo` in `returnTo.ts` and move `returnToSearchField` out or drop it if unused eagerly) and `b7a2`'s `search.ts` when merging those branches.

---

## 3. `docs/task-specs/B4c.md` Review Checks Matrix

| # | Spec Check | Status | Evidence |
|---|---|---|---|
| 1 | **No behaviour change:** same boot reads, defaults, validation; logs per decision 3 | **PASS** | `boot.ts:156-162` runs `openDb()` then `Promise.all([ensureMeta(db), fillBootSnapshot(db)])` and logs `boot/ready { hasSyncedRecords }` (`boot.ts:162`). `db/read/settings.ts:32-43` uses `applyDefaultsFrom(SETTINGS_DEFAULTS, row)` / `applyDefaultsFrom(TARGETS_DEFAULTS, row)`, proven identical (values, tombstones, partial rows, reference identity, deep-clone isolation) in `base-values.test.ts:42-77`. Idle order (`boot.ts:167-190`): `restTimer` → `settings` (`boot/settings.checked { settings: 'none' \| 'valid' \| 'invalid' }` + `warn` `boot/settings.invalid { error: 'RecordParseError' }`) → `catalog` → `housekeeping` (tested in `boot.test.ts:22-160,190-198`). Grepped entire repo and all 5 F1 branches for `boot/ready` / `code === 'ready'` / `settings.invalid`: no Diagnostics or other reader read `boot/ready`'s `settings` field; only `boot.test.ts` and `e2e/db-csp.spec.ts` did, and both are updated. Zero UI files changed. |
| 2 | **Real deferral:** nothing awaited before first render moved out of metric | **PASS** | `main.tsx` (untouched) and `boot.ts:142-163` execute zero `await import(...)` calls before `boot()` resolves and React renders `<RouterProvider>`. Dynamic `import('@castiron/core/schema')` (`boot.ts:100`) and `import('@/db/housekeeping')` (`boot.ts:187`) run strictly inside `runWhenIdle` steps. `scripts/check-bundle.ts` measurement functions (`findHtmlEntryScripts`, `findStaticImports`, `collectInitialJsFiles`, `gzipSync(..., { level: 9 })`) are unchanged line-for-line except `export` keywords. |
| 3 | **Public API of `@castiron/core/schema` (and `@castiron/core/sync`) unchanged** | **PASS** | Verified against `6f60c10` both at runtime (Node dynamic import) and at compile time (`ts.TypeChecker.getExportsOfModule`): `@castiron/core/schema` has `339 → 340` runtime exports and `353 → 354` TS symbols (`0` removed, `0` retyped, `1` additive export `applyDefaultsFrom`, plus new subpath `@castiron/core/schema/base`); `@castiron/core/sync` has `99 → 99` runtime exports and `109 → 109` TS symbols (`0` removed, `0` added). `packages/core/src/sync/hlc.ts:6-7` is import-only (`type Hlc` from `../schema/common.ts`, `HLC_RE` from `../schema/values.ts`) and listed in `docs/notes/B4c.md:84-90`. |
| 4 | **Defaults have one source of truth; moved blocks are verbatim** | **PASS** | Python substring comparison against `git show 6f60c10:...` confirmed **byte-identical** moves (including comments and key order) for `SINGLETON_IDS`, `HLC_RE`, `REST_DEFAULTS_SEC`, `APPARATUS`, `GYM_EQUIPMENT` (`common.ts` → `values.ts`), `deepFreeze` (`define.ts` → `defaults.ts`), `DEFAULT_SECTION_IDS`, `DEFAULT_BAR_ID`, `DEFAULT_GYM_ID`, `kg`, `SETTINGS_DEFAULTS` (`tables/settings.ts` → `defaults.ts`), `TARGETS_DEFAULTS` (`tables/targets.ts` → `defaults.ts`), and `cloneJson` (`registry.ts` → `defaults.ts`). `base-values.test.ts:28-33` verifies `toBe` reference identity across `base`, barrel, table modules, and `TABLES.*.defaults`. `TABLE_NAMES` in `tableNames.ts:9-26` is a frozen literal tuple in §4.9 order, tested equal to `Object.keys(TABLES)` in `base-values.test.ts:15-18`. |
| 5 | **Guard works:** fails naming Zod and `tables/` modules when imported in `boot.ts` | **PASS** | Verified with two throwaway builds in `apps/web/src/app/boot.ts` (reverted afterwards; see §6 below): importing `z` (`197.39 KB` gzip) and importing `Settings` (`197.40 KB` gzip) both exited `1` in `npm run check:bundle` despite staying under the `200.00 KB` gzip cap, naming all `35` forbidden modules (`18` `node_modules/zod/...` + `17` `packages/core/src/schema/tables/...`) and their chunk filename. |
| 6 | **Edits to shared files are minimal** | **PASS** | `main.tsx` (`0` lines), `Shell.test.tsx` (`0` lines), `db/bootSnapshot.ts` (`+2/-1`), `db/read/settings.ts` (`+5/-6`), `db/schema.ts` (`+9/-9`), `sync/hlc.ts` (`+2/-1`), `app/boot.ts` (`+32/-17`, flat `steps` array preserved so B4b's `sync` step slots right after `catalog`). |
| 7 | **CI green with K24 gate; numbers match fresh build** | **PASS** | Fresh build (`apps/web/dist` deleted first) reproduced **exact** totals (`502.71 KB` raw / **`165.31 KB` gzip**, 12 chunks, all 15 module sizes identical to `docs/notes/B4c.md:25-38`). Unit/coverage `104/104` green, `db-csp` `3/3` green, `audit` green. |

---

## 4. Zod `jitless` under CSP & `packages/core` `sideEffects: false` Verification

### Every Lazy Zod Path Goes Through `zod.ts`
1. **ESLint & source audit:** `git grep "from ['\"]zod"` across `packages/core/src/` and `apps/` matches **only** `packages/core/src/schema/zod.ts:14` (enforced by `eslint.config.js:44-47,210-220,519-529`). Every schema file in `packages/core/src/schema/` (`common.ts`, `catalog.ts`, `envelope.ts`, all 17 `tables/*.ts`), `packages/core/src/sync/protocol.ts`, and `packages/core/src/text/` imports `{ z }` from `zod.ts`, and `packages/core/src/schema/index.ts:1` begins with `export * from './zod.ts'`.
2. **Compiled chunk audit:** Inspecting `apps/web/dist/.vite/chunk-modules.json` across all 23 client chunks confirms that **only one chunk** (`assets/schema-xfASFXeu.js`, lazy-loaded) contains any `zod` or `schema/tables/` module, and `packages/core/src/schema/zod.ts` is bundled inside that same chunk. At byte offset `93983` of `assets/schema-xfASFXeu.js`, `T({jitless:!0});` executes immediately after Zod's class/function declarations and strictly before `var yc="[0-9a-f]{8}-..."` (`UUID_SOURCE` in `common.ts:25`, the first schema built). Thus every lazy consumer — the idle `checkSettings()` import, `db/transfer.ts` import/export, `db/write.ts`, `db/catalog.ts`, B4b's sync engine and `crypto.worker.ts`, and lazy feature forms — evaluates `z.config({ jitless: true })` before constructing or parsing any schema.
3. **Live browser CSP verification:** Beyond `e2e/db-csp.spec.ts` (`3/3` passed across `desktop-chromium`, `desktop-webkit`, `iphone-webkit`), ran a live Playwright script against `node apps/server/src/node.ts` (full production CSP `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`) in both **Chromium** and **WebKit**: loaded `/today`, waited for idle `boot/settings.checked`, `catalog/updated`, and `housekeeping/done` (`schema-*.js`, `catalog-*.js`, `housekeeping-*.js`), opened lazy `CommandOverlays` (`Ctrl+K` palette and `?` shortcuts), navigated to lazy `/more` (`MoreHub-*.js`), `/settings` (`SettingsHost-*.js`), and `/data` (`NotFound`, as B8 is not yet built). Result in both browsers: **`0` `securitypolicyviolation` events, `0` console errors, `0` page errors**.

### Throwaway Build Verification of `"sideEffects": false` Claim
Temporarily changed `"sideEffects"` in `packages/core/package.json` from `["./src/schema/zod.ts"]` to `false`, ran `npm run build`, inspected `apps/web/dist`, and reverted:
- `packages/core/src/schema/zod.ts` **disappeared completely** from `dist/.vite/chunk-modules.json` (`False`).
- Searching every `dist/**/*.js` file for `jitless` found **only** Zod's 3 internal reads inside `assets/schema-DdYEqm8E.js` (`w.jitless`, `!w.jitless`, `f.jitless!==!0`); **`T({jitless:!0})` was completely tree-shaken out**.
- **Verdict on author's decision:** **I agree completely with B4c.** Because `zod.ts` re-exports an imported binding (`export { z }`), Rolldown 1.3.4 resolves downstream `z` references directly to `node_modules/zod`, treats `zod.ts` as having no used exports, and drops its `z.config({ jitless: true })` body when `sideEffects: false` — which would reintroduce `new Function('')` probes and fail under the production CSP. Keeping `"sideEffects": ["./src/schema/zod.ts"]` + importing eager constants from `@castiron/core/schema/base` is the right rule.

---

## 5. Initial Chunks, Fresh Bundle Verification & Browser Support

### Fresh Build Output (`apps/web/dist` deleted first)
Total: **`502.71 KB` raw | `165.31 KB` gzip** (`34.69 KB` headroom under `200.00 KB` gzip; down from `613.88 KB` raw / `191.61 KB` gzip at `6f60c10`, saving **`26.30 KB` gzip**).

All **12 initial-route chunks** (verified identical across `dist/index.html` `<script>` + `<link rel="modulepreload">` tags, the recursive static-import closure from `assets/index-DYf21kqf.js` alone, and `scripts/check-bundle.ts` `collectInitialJsFiles()`, with `0` missing chunks and `0` `zod` or `tables/` modules):

| # | Chunk | Raw | Gzip | Contents |
|---:|---|---:|---:|---|
| 1 | `assets/index-DYf21kqf.js` | 222.53 KB | 70.25 KB | Entry (`main.tsx`, `boot.ts`, `router.tsx`, `react-dom`, `router-core`, `TodayPage.tsx`) |
| 2 | `assets/open-Ck50G5ey.js` | 100.65 KB | 32.34 KB | `dexie`, `db/open.ts`, `db/schema.ts`, `core/sync/hlc.ts`, `tableNames.ts` |
| 3 | `assets/Shell-Cd6JA2z9.js` | 93.85 KB | 31.92 KB | `app/Shell.tsx`, `ui/Toast.tsx`, `ui/SyncBadge.tsx`, React Aria hooks |
| 4 | `assets/Button-BwPJRiIb.js` | 57.11 KB | 18.89 KB | `ui/Button.tsx`, React Aria `usePress` / `useFocusVisible`, `lib/format.ts` |
| 5 | `assets/commands-wkK1PjaG.js` | 18.82 KB | 7.08 KB | `app/commands.tsx`, keyboard shortcut dispatcher |
| 6 | `assets/focusRestore-C2TW9dDa.js` | 2.69 KB | 1.18 KB | `ui/focusRestore.ts`, `lib/storage.ts`, `lucide-react` `x` icon |
| 7 | `assets/defaults-QGUce2Ax.js` | 2.45 KB | 1.21 KB | `core/schema/values.ts`, `core/schema/defaults.ts` |
| 8 | `assets/dates-B5aFCX_X.js` | 1.49 KB | 0.73 KB | `lib/dates.ts` |
| 9 | `assets/todayCardsStorage-BSblbCXy.js` | 1.21 KB | 0.58 KB | `features/today/todayCardsStorage.ts` |
| 10 | `assets/diagnostics-DEOsQ56m.js` | 0.82 KB | 0.47 KB | `db/diagnostics.ts` |
| 11 | `assets/rolldown-runtime-BLXQ4ufn.js` | 0.76 KB | 0.44 KB | `\0rolldown/runtime.js` |
| 12 | `assets/idle-B89p2L66.js` | 0.32 KB | 0.21 KB | `lib/idle.ts` |

### Top 10 Largest Initial-Route Modules (rendered size before minification)
1. `516.95 KB` — `node_modules/react-dom/cjs/react-dom-client.production.js`
2. `197.56 KB` — `node_modules/dexie/dist/dexie.js`
3. `35.28 KB` — `node_modules/@tanstack/router-core/dist/esm/load-client.js`
4. `33.30 KB` — `node_modules/@tanstack/router-core/dist/esm/router.js`
5. `17.74 KB` — `node_modules/react-aria/dist/private/interactions/usePress.mjs`
6. `17.33 KB` — `node_modules/@tanstack/router-core/dist/esm/new-process-route-tree.js`
7. `16.24 KB` — `apps/web/src/app/Shell.tsx`
8. `15.90 KB` — `apps/web/src/app/commands.tsx`
9. `15.60 KB` — `node_modules/react/cjs/react.production.js`
10. `9.96 KB` — `node_modules/@tanstack/react-router/dist/esm/link.js`

### Are 12 `modulepreload` Chunks Fine, and Should Tiny Chunks Be Merged?
- **Browser support & transport:** **Yes, 12 preloaded chunks are completely fine on all target platforms (iOS Safari 18.4+ and evergreen desktop browsers):**
  - Native `<link rel="modulepreload">` is supported in **Safari and iOS Safari since 17.0** (well ahead of Castiron's iOS 18.4+ floor), **Chrome 66+**, **Edge 79+**, and **Firefox 115+** — fetching, parsing, and compiling all 11 static dependency chunks in parallel alongside `index-*.js` with zero waterfall ([MDN `<link rel="modulepreload">`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/modulepreload); [WHATWG HTML Standard §4.6.7 `modulepreload`](https://html.spec.whatwg.org/multipage/links.html#link-type-modulepreload)). WebKit also fixed stuck failed `modulepreload` memory-cache entries prior to Safari 18 ([WebKit Bugzilla / Safari release notes](https://webkit.org/)).
  - On **cold first visit**, Cloudflare Workers Static Assets serves over **HTTP/2 and HTTP/3 by default**, multiplexing all 12 immutable `/assets/*.js` requests over a single TLS/QUIC connection ([Cloudflare HTTP/2 & HTTP/3 docs](https://developers.cloudflare.com/speed/optimization/protocol/http2/)).
  - On **every repeat/offline visit**, all 12 chunks are served locally in `< 1 ms` from Workbox's Cache Storage precache (`sw.ts:27`) with zero network round-trips.
- **Should the 7 sub-3 KB chunks (`0.32 KB`–`2.69 KB` raw, totaling `9.74 KB` raw / `4.82 KB` gzip) be merged?** **No — leave Rolldown's default splitting as-is for now.**
  - Rolldown split those 7 micro-chunks (`idle`, `rolldown-runtime`, `diagnostics`, `todayCardsStorage`, `dates`, `defaults`, `focusRestore`) because each is shared between the entry and one or more lazy chunks (`housekeeping`, `SettingsHost`, `CustomizeTodaySheet`, `CommandOverlays`, `schema`).
  - Checking `node_modules/rolldown/dist/shared/define-config-8qWQAt7e.d.mts` shows two ways to merge small chunks in Rolldown 1.3.4, and both have downsides here:
    1. `output.codeSplitting.experimentalInlineCommonChunks` automatically turns on `strictExecutionOrder: true`, which Rolldown explicitly warns *"increases bundle size because wrapped modules need runtime init helpers"*.
    2. Manual `codeSplitting.groups` runs the exact K29 risk of pulling lazy-only sibling modules into a shared initial group as F1/F2 branches land, whereas separate content-hashed shared chunks preserve fine-grained HTTP/SW cache reuse across deploys. Revisit only in Q4 if Lighthouse cold-4G LCP shows header overhead.

---

## 6. Guard Probe Summary

Ran two temporary edits in `apps/web/src/app/boot.ts` (both reverted; `git status` clean):
1. **Zod import (`import { z } from '@castiron/core/schema'`):** `npm run build` succeeded (`197.39 KB` gzip, below the `200.00 KB` budget), and `npm run check:bundle` **exited `1`**, printing `FAIL: 35 module(s) that only validation needs are in the initial route (B4c)` and naming all 18 `node_modules/zod/... (Zod, in assets/schema-C5REJpOL.js)` and 17 `packages/core/src/schema/tables/...` modules.
2. **Table-schema import (`import { Settings } from '@castiron/core/schema'`):** `npm run build` succeeded (`197.40 KB` gzip), and `npm run check:bundle` **exited `1`**, naming `packages/core/src/schema/tables/settings.ts (a table schema, in assets/schema-CVGLMrd0.js)` alongside the other table and Zod modules. Independent regex matching for `packages/core/src/schema/tables/` without Zod is also unit-tested in `scripts/check-bundle.test.ts:68-82`.

---

## 7. Merge-Ability with F1 Branches

Ran `git merge-tree --write-tree HEAD <branch>` and inspected every branch's diff against its merge-base with `6f60c10`:

| Branch | `HEAD` SHA | `merge-tree` Exit | Conflicting Files | `settings` / `targets` Fields Added | Bundle-Guard / Merge Notes |
|---|---|:---:|---|---|---|
| `Kav1n/b4b-sync` | `493e554` | `1` | `apps/web/src/app/boot.ts` (1 file; `boot.test.ts` and `main.tsx` auto-merged cleanly) | None | Mechanical 3-line merge in `boot.ts`: keep B4c's `@castiron/core/schema/base` import + `settings` idle step + lazy `housekeeping` import, and insert B4b's `startSync` option and `['sync', () => startSync(options.appVersion)]` right after `catalog`. |
| `Kav1n/b5a-food-diary` | `4cfcc0f` | `0` | None (`0` conflicts) | None (`settings.diary` already existed in B1) | **Will fail `check:bundle` after merge unless adjusted:** `features/nutrition/routes.tsx:22` (eager) imports `safeReturnTo` from `./returnTo.ts`, which top-level imports `{ z } from '@castiron/core/schema'` (`returnTo.ts:6`) to build `returnToSearchField`. Split `returnToSearchField` out of `returnTo.ts` (or drop it if unused) so `routes.tsx` stays zod-free; also check `features/nutrition/data.ts:15` (`MAX_RECORD_BYTES`, `SAVED_MEAL_ITEMS_MAX`) is only dynamically imported from `index.ts`. |
| `Kav1n/b6a-training` | `36f6e1b` | `0` | None (`0` conflicts) | None (`settings.training`, `equipment`, `gyms` already existed in B1/B1d) | Clean — `features/training/routes.tsx` already uses zod-free search validators. |
| `Kav1n/b7a1-onboarding` | `9dd484f` | `0` | None (`0` conflicts; `main.tsx` auto-merged cleanly) | None (`settings.profile`, `wellbeing`, `targets` already existed in B1/B1c) | Clean — `features/onboarding/index.ts` and `features/targets/index.ts` lazy-load all Zod/schema consumers. |
| `Kav1n/b7a2-body` | `15e51b4` | `0` | None (`0` conflicts) | None | **Will fail `check:bundle` after merge unless adjusted:** `features/body/routes.tsx:2` (eager) imports `validateBodySearch` from `./search.ts`, which top-level imports `{ z } from '@castiron/core/schema'` (`search.ts:1`). Replace `validateBodySearch` in `search.ts` with a 3-line plain check (`BODY_SHEETS.includes(...)`) so `routes.tsx` stays zod-free. |

_(Note on defaults porting: none of the five F1 branches add fields to `tables/settings.ts`, `tables/targets.ts`, or `db/read/settings.ts` — all F1 singleton fields were already defined in B1, B1c, and B1d. If any future branch adds a singleton field, its default ports mechanically into `packages/core/src/schema/defaults.ts` instead of `tables/settings.ts` or `tables/targets.ts`.)_

---

## 8. Checked and Fine / Unverified

### Checked and Fine
- **Scope compliance:** Only allowed paths in `docs/task-specs/B4c.md` + coordinator-approved import-only edit in `packages/core/src/sync/hlc.ts` were touched; `package-lock.json`, root `package.json`, `features/**`, `apps/web/src/sync/**`, `apps/server/**`, `tools/**`, `docs/ARCHITECTURE.md`, `docs/PRD.md`, `docs/adr/**`, and coordinator-owned files are untouched.
- **Zod-free isolation test (`base.test.ts`):** Mocks `zod`, `./zod.ts`, `./common.ts`, `./envelope.ts`, `./define.ts`, `./registry.ts`, and `./index.ts` via `vi.hoisted` to throw on load, plus a non-vacuity test proving `./common.ts` and `./tables/settings.ts` reject under the mocks.
- **Deep-freeze & clone safety (`defaults.ts`, `base-values.test.ts`):** `SETTINGS_DEFAULTS` and `TARGETS_DEFAULTS` are deep-frozen at module load (`defaults.ts:133-134`), parse cleanly against `TABLES.settings.fields` and `TABLES.targets.fields`, and `applyDefaultsFrom` returns fresh deep-cloned defaults when filling missing keys while returning the input reference unchanged when complete.
- **Stale/missing manifest fail-safe (`scripts/check-bundle.ts:144-149,204-210`):** `check:bundle` exits `1` if `dist/.vite/chunk-modules.json` is missing, malformed, or lacks any initial chunk from `dist/index.html`, preventing silent false passes.

### Unverified
- **Real-iPhone Safari 18.4+ Home Screen PWA runtime** (cold/warm startup timing with 12 `modulepreload` chunks and real Safari CSP enforcement on physical iOS hardware; Playwright `iphone-webkit` on Windows covers WebKit engine behavior per K5).
