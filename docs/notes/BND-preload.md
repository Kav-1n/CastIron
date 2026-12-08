# BND-preload — Trim Vite preload-dependency lists out of the initial route

## 1. Outcome

- **Initial-route JS gzip (`npm run check:bundle`):** `184.09 KB` (`188,511 B`, raw `535.77 KB` / `548,626 B`, `15.91 KB` headroom at `2846a52`) → **`178.34 KB`** (`182,616 B`, raw `521.88 KB` / `534,402 B`, **`21.66 KB` headroom**), saving **`5.76 KB` (`5,895 B`) gzip** and `13.89 KB` (`14,224 B`) raw.
- **Initial-route preload-dependency list cost:** `5.54 KB` (`5,670 B`) gzip across 6 initial chunks → **`0.00 KB` (`0 B`)**, guarded in `scripts/check-bundle.ts` (`MAX_INITIAL_PRELOAD_GZIP_BYTES = 1024`, i.e. `1.00 KB`).
- **Service-worker precache total (`dist/sw.js`):** `2325.04 KiB` (151 entries) → `2310.21 KiB` (151 entries), saving `14.83 KiB` raw across all precached chunks.
- **`index.html` `<link rel="modulepreload">` tags:** preserved unchanged (`42` tags + `1` `<script type="module">` = `43` initial-route JS files).
- **Regression guard:** `scripts/check-bundle.ts` now prints the gzip cost of Vite `__vite__mapDeps` / `m.f=[...]` lists in initial-route chunks and fails when it exceeds `1.00 KB` (or if a future Vite upgrade alters the `__vite__mapDeps` syntax), covered by unit tests in `scripts/check-bundle.test.ts`.

---

## 2. Vite 8.4.1 / Rolldown 1.3.4 verification (installed source citations)

Installed versions: `vite@8.4.1` (`node_modules/vite/package.json`) and `rolldown@1.3.4` (`node_modules/rolldown/package.json`).

1. **`modulePreload: false` vs `{ resolveDependencies }`, and `hostType` values:**
   - Option types (`node_modules/vite/dist/node/index.d.ts:3052-3078`): `ResolveModulePreloadDependenciesFn` receives `(filename: string, deps: string[], context: { hostId: string; hostType: "html" | "js" }) => string[]`. Only two `hostType` values exist for `resolveDependencies`: `'html'` (`node_modules/vite/dist/node/chunks/node.js:17630`) and `'js'` (`node_modules/vite/dist/node/chunks/node.js:28515`). (`'css'` at `index.d.ts:3087` belongs only to `experimental.renderBuiltUrl`.)
   - Option resolution (`resolveBuildEnvironmentOptions`, `node_modules/vite/dist/node/chunks/node.js:34993, 35049-35058`): default `modulePreload: true` resolves to `{ polyfill: true }`; `modulePreload: false` stays `false`; passing `{ resolveDependencies }` merges over `{ polyfill: true }` unless `polyfill: false` is also set.
2. **Effect of `modulePreload: false` on `index.html`:**
   - In `buildHtmlPlugin` (`generateBundle`, `node_modules/vite/dist/node/chunks/node.js:17623-17633`), Vite emits `<link rel="modulepreload">` tags only inside `if (modulePreload !== false)`. Setting `build.modulePreload: false` **drops all 42 `<link rel="modulepreload">` tags from `index.html`**, breaking parallel initial-route loading and removing the `<link>` hints that `scripts/check-bundle.ts` (`findHtmlEntryScripts`) reads alongside static imports.
   - With `modulePreload: { polyfill: false, resolveDependencies }`, `modulePreload !== false` is `true`, so `buildHtmlPlugin` calls `resolveDependencies(chunk.fileName, importsFileNames, { hostId: relativeUrlPath, hostType: "html" })` (`node.js:17628-17631`) and emits all 42 `<link rel="modulepreload">` tags unchanged when `deps` is returned for `hostType === 'html'`.
   - Setting `polyfill: false` omits `vite:modulepreload-polyfill` (`\0vite/modulepreload-polyfill.js`, `1,185 B` rendered in `index-*.js`, `node.js:17173-17194, 17552, 34520`), a `MutationObserver` polyfill whose first check (`link.relList.supports('modulepreload')`) exits immediately on every browser in `build.target` (`safari18.4`, `chrome130`, `firefox130`, `edge130`; native support shipped in Safari 17.0, Chrome 66, Firefox 115, Edge 79). In `preload-helper.js`, `polyfill: false` replaces `'modulepreload'` with `detectScriptRel()` (`node.js:28285`, `+52 B` gzip), for a net `-225 B` (`-0.22 KB`) gzip saving on top of Option a.
3. **How an emptied dependency list is rendered:**
   - During chunk generation, Rolldown's native `viteBuildImportAnalysisPlugin` wraps dynamic `import('./X.js')` calls as `__vitePreload(() => import('./X.js'), __VITE_PRELOAD__)` (`node_modules/vite/dist/node/chunks/node.js:28154, 28566-28574`).
   - In `vite:build-import-analysis` (`generateBundle`, `node.js:28508-28517`), Vite splits each dynamic import's transitive preload set into `cssDeps` (`.css`) and `otherDeps` (JS), passes only `otherDeps` to `resolveDependencies(normalizedFile, otherDeps, { hostId: file, hostType: "js" })`, and re-appends `...cssDeps`. Any CSS dependency of a lazy chunk would therefore still preload automatically even when `resolveDependencies` returns `[]`.
   - At `node.js:28526`, Vite replaces the marker with `renderedDeps.length > 0 ? '__vite__mapDeps([...])' : '[]'`. When `renderedDeps` is empty, the call site renders as `e(() => import('./X.js'), [])`.
   - At `node.js:28531-28535`, Vite prepends `const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=[...])))=>i.map(i=>d[i]);\n` **only when `fileDeps.length > 0`**. When every dynamic import in a chunk resolves to `[]`, the entire `__vite__mapDeps` helper and `m.f` array are omitted from the chunk (saving `5.54 KB` gzip across the 6 initial chunks, slightly more than the `5.15 KB` measured by emptying `m.f=[]` while leaving the wrapper declaration in place).
4. **Plugin hook order (verified for Option b):**
   - In `resolvePlugins` and `resolveBuildPlugins` (`node.js:34492-34570, 35062-35085`), normal user plugins (`normalPlugins`, `node.js:34556`) and `rolldownOptions.plugins` (`buildPlugins.pre`, `node.js:34562, 35067`) run `generateBundle` **before** both `buildHtmlPlugin` (`node.js:17561, 34559`) and `vite:build-import-analysis` (`buildPlugins.post`, `node.js:28362, 34566, 35074`). Computing the entry's static `chunk.imports` closure in a normal plugin's `generateBundle` therefore populates the set before `resolveDependencies` runs.
5. **Failed lazy-import rejection and `vite:preloadError`:**
   - In `\0vite/preload-helper.js` (`preload`, `node.js:28202-28282`), when `deps` is `[]`, `if (__VITE_IS_MODERN__ && deps && deps.length > 0)` (`node.js:28204`) is skipped, `promise` is `Promise.resolve()`, and `.then(...)` returns `baseModule().catch(handlePreloadError)` (`node.js:28280`). Even when `deps` is non-empty, JS `<link rel="modulepreload">` elements never attach `load`/`error` listeners (`if (isCss)` at `node.js:28254` is the only branch returning a `Promise`); JS fetch failures have always rejected through `baseModule().catch(handlePreloadError)`.
   - `handlePreloadError` (`node.js:28269-28274`) dispatches cancelable `new Event("vite:preloadError", { cancelable: true })` on `window` and, when `!e.defaultPrevented`, rethrows the original `err` (`throw err`), rejecting the `import()` promise identically.
   - Repo-wide search (`grep -rn "preloadError" apps/ packages/ e2e/ scripts/`) found **zero** listeners for `vite:preloadError`.
   - Both app recovery mechanisms operate directly on the rejected `() => import(...)` promise and work identically:
     - Nutrition's `quietChunk` and `retryableLazy` (`apps/web/src/features/nutrition/lazyChunk.ts:51-104`, `apps/web/src/features/nutrition/lazy.tsx:10-12`) catch the rejected promise, wait `CHUNK_FAILURE_GRACE_MS`, swap in a fresh `React.lazy` instance, and rethrow to the card's error boundary ("Try again").
     - Sync's lazy lifecycle/engine loaders (`apps/web/src/sync/start.ts:46-55`, `apps/web/src/sync/lifecycle.ts:74-86`, `apps/web/src/sync/index.ts:47-58`, `apps/web/src/sync/shared.ts:89-106`) catch the rejected `import()` and schedule `retryLoadLater` (exponential backoff or immediate retry on `online`).

---

## 3. Options built and measured (`npm run build && npm run check:bundle`)

### Summary across options

| Option | Description | Initial files | `index.html` preloads | Preload-list gzip | Total raw | Total gzip | Delta vs `2846a52` | Headroom (`200 KB`) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Baseline (`2846a52`)** | Default `modulePreload: true` (`polyfill: true`) | 43 | 42 | `5.54 KB` (`5,670 B`) | `535.77 KB` (`548,626 B`) | `184.09 KB` (`188,511 B`) | — | `15.91 KB` |
| **Option a** | `resolveDependencies` returns `[]` for `hostType === 'js'`, `deps` for `'html'` (`polyfill: true`) | 43 | 42 | `0.00 KB` (`0 B`) | `522.39 KB` (`534,926 B`) | `178.56 KB` (`182,841 B`) | `-5.54 KB` (`-5,670 B`) | `21.44 KB` |
| **Option b** | `resolveDependencies` drops only the entry's static import closure (`!initialChunks.has(dep)`) | 43 | 42 | `3.66 KB` (`3,749 B`) | `530.66 KB` (`543,396 B`) | `182.22 KB` (`186,590 B`) | `-1.88 KB` (`-1,921 B`) | `17.78 KB` |
| **Option c1 (chosen: Option a + `polyfill: false`)** | Option a + `modulePreload.polyfill: false` (removes unused `\0vite/modulepreload-polyfill.js` from `index-*.js`) | 43 | 42 | `0.00 KB` (`0 B`) | `521.88 KB` (`534,402 B`) | **`178.34 KB` (`182,616 B`)** | **`-5.76 KB` (`-5,895 B`)** | **`21.66 KB`** |
| **Option c2 (Rolldown eager-file regex + Option b)** | `codeSplitting.groups` regex over current eager files (`includeDependenciesRecursively: false`) + Option b | 43 | 42 | `2.06 KB` (`2,113 B`) | `526.87 KB` (`539,518 B`) | `180.06 KB` (`184,384 B`) | `-4.03 KB` (`-4,127 B`) | `19.94 KB` |
| **Option c3 (Rolldown `tags: ['$initial']` experiments)** | Grouping `$initial` `apps/web/src/` modules (`174.26 KB` / `172.59 KB` gzip with `includeDependenciesRecursively: false`) | 28 | 28 | `1.67 KB` / `0.00 KB` | `523.29 KB` | _rejected (invalid)_ | — | — |

**Why Rolldown `codeSplitting.groups` options (`c2` / `c3`) were rejected:**
- With `tags: ['$initial']` and default `includeDependenciesRecursively: true`, Rolldown traverses unused barrel re-exports in `features/*/index.ts` and pulls Zod + all 16 table schemas into the initial route (`283.42 KB` gzip, failing `FORBIDDEN_INITIAL_MODULES`).
- With `tags: ['$initial']` and `includeDependenciesRecursively: false` (`c3`), omitting `strictExecutionOrder: true` produces a circular static import between `index-*.js` and `app-initial-*.js` that throws at runtime in Chromium before `Today` mounts; enabling Rolldown's recommended `strictExecutionOrder: true` (`define-config-*.d.mts:1201-1205`) wraps modules in `__esm`, defeating tree-shaking of `packages/core/src/schema/common.ts` and pulling Zod back into the initial route (`210.86 KB` gzip, failing `FORBIDDEN_INITIAL_MODULES`).
- Manual filename regexes (`c2`) still leave `2.06 KB` of preload lists, save less than Option a/c1 (`180.06 KB` vs `178.34 KB`), and break whenever a new feature adds an un-listed eager file or matches a lazy module (`292.92 KB` when `app/` matched broadly).

### Per-file measurements across all 43 initial-route chunks

Chunk stems are identical across Baseline (`2846a52`), Option a, Option b, and Chosen (`Option c1`, `cbb723b`); hashes below are shown from `2846a52` (in `cbb723b`, the 7 chunks whose content changed received new hashes: `Shell-YB1IE8xp.js`, `catalogStatus-Daxp20uI.js`, `commands-Cb_OAqaF.js`, `index-wwVwg4tj.js`, `preload-helper-C_TS3VOc.js`, `routes-BIRNYkgg.js`, `targets-C88ux4mu.js`).

| Initial-route chunk (`2846a52` name) | Raw (`2846a52`) | Baseline gzip | Option a gzip | Option b gzip | Chosen (`c1`) gzip | Delta (`c1` − base) |
|---|---:|---:|---:|---:|---:|---:|
| `assets/BrandMark-DH0Or-vW.js` | `0.61 KB` | `0.39 KB` (`398 B`) | `0.39 KB` (`398 B`) | `0.39 KB` (`398 B`) | `0.39 KB` (`398 B`) | `0 B` |
| `assets/Button-BTe0eFXT.js` | `50.32 KB` | `16.75 KB` (`17,157 B`) | `16.75 KB` (`17,157 B`) | `16.75 KB` (`17,157 B`) | `16.75 KB` (`17,157 B`) | `0 B` |
| `assets/Feedback-lV_luqNO.js` | `2.07 KB` | `0.74 KB` (`762 B`) | `0.74 KB` (`762 B`) | `0.74 KB` (`762 B`) | `0.74 KB` (`762 B`) | `0 B` |
| `assets/Matches-DzXeMEvg.js` | `1.74 KB` | `0.93 KB` (`956 B`) | `0.93 KB` (`956 B`) | `0.93 KB` (`956 B`) | `0.93 KB` (`956 B`) | `0 B` |
| **`assets/Shell-BE2RAKiH.js`** _(9 deps, 1 import)_ | `27.75 KB` | `9.30 KB` (`9,525 B`) | `9.14 KB` (`9,363 B`) | `9.27 KB` (`9,490 B`) | **`9.14 KB` (`9,362 B`)** | **`-0.16 KB` (`-163 B`)** |
| `assets/Toast-BYL3n2Zb.js` | `4.92 KB` | `2.11 KB` (`2,165 B`) | `2.11 KB` (`2,165 B`) | `2.11 KB` (`2,165 B`) | `2.11 KB` (`2,165 B`) | `0 B` |
| `assets/bootSnapshot-CpSFotiN.js` | `0.47 KB` | `0.31 KB` (`320 B`) | `0.31 KB` (`320 B`) | `0.31 KB` (`320 B`) | `0.31 KB` (`320 B`) | `0 B` |
| **`assets/catalogStatus-CZckVwMz.js`** _(6 deps, 1 import)_ | `1.25 KB` | `0.68 KB` (`696 B`) | `0.56 KB` (`575 B`) | `0.64 KB` (`655 B`) | **`0.56 KB` (`575 B`)** | **`-0.12 KB` (`-121 B`)** |
| `assets/circle-question-mark-CZ-Uu1me.js` | `4.86 KB` | `1.98 KB` (`2,023 B`) | `1.98 KB` (`2,023 B`) | `1.98 KB` (`2,023 B`) | `1.98 KB` (`2,023 B`) | `0 B` |
| **`assets/commands-DysVG8uY.js`** _(100 deps, 11 imports)_ | `20.97 KB` | `7.83 KB` (`8,020 B`) | `6.07 KB` (`6,216 B`) | `7.33 KB` (`7,503 B`) | **`6.07 KB` (`6,216 B`)** | **`-1.76 KB` (`-1,804 B`)** |
| `assets/dates-xRVEZbR7.js` | `1.90 KB` | `0.91 KB` (`936 B`) | `0.91 KB` (`936 B`) | `0.91 KB` (`936 B`) | `0.91 KB` (`936 B`) | `0 B` |
| `assets/defaults-Dbm6SEJi.js` | `2.16 KB` | `1.09 KB` (`1,112 B`) | `1.09 KB` (`1,112 B`) | `1.09 KB` (`1,112 B`) | `1.09 KB` (`1,112 B`) | `0 B` |
| `assets/dexie-react-hooks-BO6QNiJ9.js` | `1.38 KB` | `0.65 KB` (`667 B`) | `0.65 KB` (`667 B`) | `0.65 KB` (`667 B`) | `0.65 KB` (`667 B`) | `0 B` |
| `assets/diagnostics-Cpb2a6T7.js` | `0.82 KB` | `0.47 KB` (`484 B`) | `0.47 KB` (`484 B`) | `0.47 KB` (`484 B`) | `0.47 KB` (`484 B`) | `0 B` |
| `assets/focusRestore-vvD2ifg4.js` | `1.53 KB` | `0.69 KB` (`704 B`) | `0.69 KB` (`704 B`) | `0.69 KB` (`704 B`) | `0.69 KB` (`704 B`) | `0 B` |
| `assets/glass-water-LQabK_S8.js` | `0.31 KB` | `0.24 KB` (`247 B`) | `0.24 KB` (`247 B`) | `0.24 KB` (`247 B`) | `0.24 KB` (`247 B`) | `0 B` |
| `assets/idle-B89p2L66.js` | `0.32 KB` | `0.21 KB` (`217 B`) | `0.21 KB` (`217 B`) | `0.21 KB` (`217 B`) | `0.21 KB` (`217 B`) | `0 B` |
| **`assets/index-cQVmqPI1.js`** _(59 deps, 6 imports + polyfill)_ | `219.71 KB` | `69.48 KB` (`71,151 B`) | `68.52 KB` (`70,160 B`) | `68.98 KB` (`70,639 B`) | **`68.24 KB` (`69,879 B`)** | **`-1.24 KB` (`-1,272 B`)** |
| `assets/info-DnW4bbyJ.js` | `0.23 KB` | `0.19 KB` (`198 B`) | `0.19 KB` (`198 B`) | `0.19 KB` (`198 B`) | `0.19 KB` (`198 B`) | `0 B` |
| `assets/installPrompt-BDZgKeyW.js` | `0.51 KB` | `0.30 KB` (`305 B`) | `0.30 KB` (`305 B`) | `0.30 KB` (`305 B`) | `0.30 KB` (`305 B`) | `0 B` |
| `assets/lazyRouteComponent-ChkpgZll.js` | `3.45 KB` | `1.30 KB` (`1,333 B`) | `1.30 KB` (`1,333 B`) | `1.30 KB` (`1,333 B`) | `1.30 KB` (`1,333 B`) | `0 B` |
| `assets/link-BIRWCIHr.js` | `4.11 KB` | `2.13 KB` (`2,178 B`) | `2.13 KB` (`2,178 B`) | `2.13 KB` (`2,178 B`) | `2.13 KB` (`2,178 B`) | `0 B` |
| `assets/matchContext-Ce45ySwg.js` | `54.13 KB` | `19.11 KB` (`19,566 B`) | `19.11 KB` (`19,566 B`) | `19.11 KB` (`19,566 B`) | `19.11 KB` (`19,566 B`) | `0 B` |
| `assets/open-DfNJzmSA.js` | `101.94 KB` | `32.82 KB` (`33,612 B`) | `32.82 KB` (`33,612 B`) | `32.82 KB` (`33,612 B`) | `32.82 KB` (`33,612 B`) | `0 B` |
| `assets/plus-CVkCL4bX.js` | `0.18 KB` | `0.17 KB` (`169 B`) | `0.17 KB` (`169 B`) | `0.17 KB` (`169 B`) | `0.17 KB` (`169 B`) | `0 B` |
| **`assets/preload-helper-DdBB-4Xk.js`** | `1.68 KB` | `0.86 KB` (`883 B`) | `0.86 KB` (`883 B`) | `0.86 KB` (`883 B`) | **`0.91 KB` (`935 B`)** | **`+0.05 KB` (`+52 B`)** |
| `assets/react-DFmRXFOZ.js` | `7.69 KB` | `2.94 KB` (`3,014 B`) | `2.94 KB` (`3,014 B`) | `2.94 KB` (`3,014 B`) | `2.94 KB` (`3,014 B`) | `0 B` |
| `assets/rolldown-runtime-BLXQ4ufn.js` | `0.76 KB` | `0.44 KB` (`448 B`) | `0.44 KB` (`448 B`) | `0.44 KB` (`448 B`) | `0.44 KB` (`448 B`) | `0 B` |
| **`assets/routes-DEMMA2FH.js`** _(80 deps, 2 imports)_ | `4.79 KB` | `2.27 KB` (`2,321 B`) | `0.95 KB` (`974 B`) | `1.79 KB` (`1,836 B`) | **`0.96 KB` (`979 B`)** | **`-1.31 KB` (`-1,342 B`)** |
| `assets/search-BbP5GWjY.js` | `0.59 KB` | `0.35 KB` (`362 B`) | `0.35 KB` (`362 B`) | `0.35 KB` (`362 B`) | `0.35 KB` (`362 B`) | `0 B` |
| `assets/settings-ay0AJ7tH.js` | `0.53 KB` | `0.29 KB` (`292 B`) | `0.29 KB` (`292 B`) | `0.29 KB` (`292 B`) | `0.29 KB` (`292 B`) | `0 B` |
| `assets/shared-DkezCoDA.js` | `1.13 KB` | `0.60 KB` (`614 B`) | `0.60 KB` (`614 B`) | `0.60 KB` (`614 B`) | `0.60 KB` (`614 B`) | `0 B` |
| `assets/shim-DVoq_Qez.js` | `0.84 KB` | `0.45 KB` (`464 B`) | `0.45 KB` (`464 B`) | `0.45 KB` (`464 B`) | `0.45 KB` (`464 B`) | `0 B` |
| `assets/steps-DL5y7mJ6.js` | `0.12 KB` | `0.12 KB` (`118 B`) | `0.12 KB` (`118 B`) | `0.12 KB` (`118 B`) | `0.12 KB` (`118 B`) | `0 B` |
| `assets/storage-CwP193js.js` | `1.11 KB` | `0.52 KB` (`537 B`) | `0.52 KB` (`537 B`) | `0.52 KB` (`537 B`) | `0.52 KB` (`537 B`) | `0 B` |
| **`assets/targets-DcP2kE70.js`** _(71 deps, 6 imports)_ | `4.59 KB` | `1.95 KB` (`1,997 B`) | `0.73 KB` (`752 B`) | `1.63 KB` (`1,666 B`) | **`0.73 KB` (`752 B`)** | **`-1.22 KB` (`-1,245 B`)** |
| `assets/todayCardsStorage-C-xckF1a.js` | `1.20 KB` | `0.58 KB` (`590 B`) | `0.58 KB` (`590 B`) | `0.58 KB` (`590 B`) | `0.58 KB` (`590 B`) | `0 B` |
| `assets/triangle-exclamation-point-D3nDZ85I.js` | `0.34 KB` | `0.26 KB` (`262 B`) | `0.26 KB` (`262 B`) | `0.26 KB` (`262 B`) | `0.26 KB` (`262 B`) | `0 B` |
| `assets/useLocation-DpIjAdHM.js` | `0.17 KB` | `0.15 KB` (`151 B`) | `0.15 KB` (`151 B`) | `0.15 KB` (`151 B`) | `0.15 KB` (`151 B`) | `0 B` |
| `assets/useNavigate-f3rexqRs.js` | `0.28 KB` | `0.21 KB` (`219 B`) | `0.21 KB` (`219 B`) | `0.21 KB` (`219 B`) | `0.21 KB` (`219 B`) | `0 B` |
| `assets/useSearch-BpdomhOl.js` | `1.80 KB` | `0.90 KB` (`920 B`) | `0.90 KB` (`920 B`) | `0.90 KB` (`920 B`) | `0.90 KB` (`920 B`) | `0 B` |
| `assets/values-Kv2ulPON.js` | `0.36 KB` | `0.24 KB` (`246 B`) | `0.24 KB` (`246 B`) | `0.24 KB` (`246 B`) | `0.24 KB` (`246 B`) | `0 B` |
| `assets/x-Cayn8nGF.js` | `0.18 KB` | `0.17 KB` (`172 B`) | `0.17 KB` (`172 B`) | `0.17 KB` (`172 B`) | `0.17 KB` (`172 B`) | `0 B` |
| **TOTAL (43 chunks)** | **`535.77 KB`** | **`184.09 KB` (`188,511 B`)** | **`178.56 KB` (`182,841 B`)** | **`182.22 KB` (`186,590 B`)** | **`178.34 KB` (`182,616 B`)** | **`-5.76 KB` (`-5,895 B`)** |

---

## 4. First-visit cold-cache timing (Chromium, no service worker)

Method: Headless Playwright Chromium (`1440×900`) against the production Node server (`apps/server/src/node.ts` on `PORT=4956`). Every run created a fresh `BrowserContext` with `serviceWorkers: 'block'` and CDP `Network.clearBrowserCache`, applied CDP `Network.emulateNetworkConditions` before navigation, opened `/today`, waited for `networkidle` (initial render + idle boot steps settled, still with no service worker), and timed client-side navigation via in-page `performance.now()` + `MutationObserver` until the target lazy route finished rendering (`Settings` heading with no `LoadingSkeleton` for `/settings`; `Close Add food` button for `Add food` `/food/$day/add`). Baseline (`2846a52`) and After (`Option c1`) were interleaved pair-by-pair (1 warm-up pair + 5 measured pairs per condition) under `nice -n 10` to cancel shared-server load drift.

| Network profile | Lazy navigation from `/today` | Baseline (`2846a52`) 5 runs (ms) | Baseline median | After (`c1`) 5 runs (ms) | After median | Median delta | Lazy JS files fetched |
|---|---|---|---:|---|---:|---:|---:|
| **Unthrottled** | `/settings` | `331.1, 324.9, 329.2, 339.3, 334.7` | **`331.1 ms`** | `327.2, 326.6, 334.1, 334.0, 330.8` | **`330.8 ms`** | **`-0.3 ms`** | 10 |
| **Unthrottled** | `Add food` (`/food/$day/add`) | `167.1, 79.1, 139.5, 166.8, 84.4` | **`139.5 ms`** | `87.8, 138.7, 109.4, 183.3, 110.0` | **`110.0 ms`** | **`-29.5 ms`** | 15 |
| **4G LTE (`40 ms` RTT, `9 Mbps` down, `3 Mbps` up)** | `/settings` | `326.9, 329.6, 334.9, 328.8, 337.2` | **`329.6 ms`** | `334.9, 324.3, 324.3, 325.6, 338.3` | **`325.6 ms`** | **`-4.0 ms`** | 10 |
| **4G LTE (`40 ms` RTT, `9 Mbps` down, `3 Mbps` up)** | `Add food` (`/food/$day/add`) | `234.8, 224.5, 213.2, 208.7, 213.3` | **`213.3 ms`** | `258.0, 260.7, 267.7, 273.9, 269.2` | **`267.7 ms`** | **`+54.4 ms`** | 15 |

_(Additional synthetic worst-case check starting directly on `/more` — where zero Today cards pre-warm shared `db`/`ui` chunks — over a harsher `70 ms` RTT / `4 Mbps` link: `Add food` median was `835.0 ms` → `942.2 ms` (`+107.2 ms`), and `/settings` was `708.8 ms` → `840.8 ms` (`+132.0 ms`) in batch 1 and `699.5 ms` → `883.9 ms` (`+184.4 ms`) under server load 17–31 because `/settings` crosses two nested `React.lazy` boundaries `SettingsHost` → `DiarySettingsSection` over local HTTP/1.1 without HTTP/2 multiplexing.)_

---

## 5. Choice and justification

**Chosen option:** **Option c1** — `build.modulePreload: { polyfill: false, resolveDependencies: (_filename, deps, { hostType }) => (hostType === 'js' ? [] : deps) }` in `apps/web/vite.config.ts`.

Why:
1. **Saves the full preload-list tax now and for every incoming feature (`-5.76 KB` gzip now, plus ~1 KB per new lazy route):** Option b saves only `1.88 KB` (`3.66 KB` of non-initial chunk names remain repeated across `commands`, `routes`, `targets`, and `index`, and every new lazy route in B5b-2, B6a, B6b, B7b, and B8 would still duplicate non-initial chunk names across those lists). Option c1 drops initial-route preload lists to **`0.00 KB`** permanently.
2. **Unnoticeable first-visit cost (`-4.0 ms` to `+54.4 ms` on 4G from `/today`, well below the `150 ms` threshold) and zero repeat-visit cost:** Workbox `injectManifest` precaches `**/*.{js,css,html,svg,png,woff2,wasm}` (`apps/web/vite.config.ts:121`), so once the service worker installs on the first visit, every lazy chunk is served locally from Cache Storage with zero network hops. Even before SW installation on a cold-cache 4G first visit, `/today` already loads shared `db`/`ui` chunks, leaving only 1–2 short module hops (`+54.4 ms` on `Add food`, `-4.0 ms` on `/settings`).
3. **Preserves `index.html` parallel initial preloading and CSS preloading:** Returning `deps` when `hostType === 'html'` keeps all 42 `<link rel="modulepreload">` tags in `index.html`, and Vite's `vite:build-import-analysis` (`node.js:28510-28516`) preserves CSS dependencies of dynamic imports even when `resolveDependencies` returns `[]`.
4. **Conflict-free with B8 and zero extra build surface:** The entire change is 9 lines inside `build` in `apps/web/vite.config.ts` (no edits to `define`, `plugins`, `tsconfig`, `eslint`, or `vitest`).

---

## 6. Files changed

- `apps/web/vite.config.ts` — added `build.modulePreload` (`polyfill: false` and `resolveDependencies` returning `[]` for `hostType === 'js'`, `deps` for `'html'`) with explanatory comment.
- `scripts/check-bundle.ts` — added `MAX_INITIAL_PRELOAD_GZIP_BYTES` (`1024`), `stripPreloadLists`, `preloadListGzipBytes`, and `checkInitialPreloadLists`; printed initial-route preload-list gzip usage and failed on regressions above `1.00 KB` or unrecognized `__vite__mapDeps` formats, leaving initial-file discovery unchanged.
- `scripts/check-bundle.test.ts` — added unit tests for emptied lists (`0 B`), Vite `__vite__mapDeps` / `m.f=[...]` stripping, loud failure on format drift, and `1 KB` budget pass/fail reporting.
- `docs/notes/BND-preload.md` — this hand-off note.

---

## 7. Commands and CI results

- **Targeted checks while building:**
  - `npm run lint:changed` → PASS (3 changed files, 0 warnings/errors).
  - `npm run typecheck` → PASS (all workspaces, root `tsconfig.json`, `e2e/tsconfig.json`).
  - `npm run test:scripts` → PASS (`17/17` tests across 8 suites).
  - `npm run build && npm run check:bundle` → PASS (`178.34 KB` gzip, `0.00 KB` preload lists, `21.66 KB` headroom, 0 forbidden modules).
  - Targeted lazy-chunk failure/offline E2E (`--project=desktop-chromium`):
    - `e2e/nutrition-today.spec.ts` (`retryableLazy` "Try again" card after failed chunk download) → `3/3` passed.
    - `e2e/sync.spec.ts` (`retryLoadLater` sync chunk reload, lazy sync isolation, offline convergence) → `4/4` passed (`1` skipped by design).
    - `e2e/db-sw.spec.ts` (SW precache & offline routing) → `2/2` passed.
- **Full CI gate (`heavy.sh timeout 3600 npm run ci` on `cbb723b`, port `4956`):**
  - Run 1 (under server load average `31.24`): `format:check`, `lint`, `typecheck` passed; `test:coverage` timed out in 4 unrelated server/jsdom files (`auth.test.ts`, `sync.test.ts`, `widgets.test.tsx`, `TargetsPage.test.tsx`), all 4 of which passed `306/306` when rerun with `--maxWorkers=1`.
  - Run 2 (`heavy.sh timeout 3600 npm run ci`, ticket 43):
    - `format:check` → PASS
    - `lint` → PASS
    - `typecheck` → PASS
    - `test:coverage` → PASS (`166/166` files, **`3,071` passed**, `3` skipped; Statements `94.89%`, Branches `88.08%`, Functions `93.30%`, Lines `96.25%`)
    - `test:scripts` → PASS (`17/17` passed)
    - `build` → PASS (`151` precache entries, `2310.21 KiB`)
    - `check:bundle` → PASS (`178.34 KB` gzip, `0.00 KB` preload lists, `21.66 KB` headroom)
    - `e2e` (all 3 Playwright projects) → **`443` passed**, `36` skipped, `1` known K24 failure: `[iphone-webkit] › e2e/shell.spec.ts:133:3` (`returns focus to opener on Escape and Close for Command Palette (main and button)` — owned by the in-flight `K24-shell` task; `desktop-chromium` and `desktop-webkit` passed 100%). Rerunning `e2e/shell.spec.ts --project=iphone-webkit --workers=1` passed `16/17` with the same `shell.spec.ts:133` K24 focus race. Zero console-guard allowances added.
    - `npm run audit` → PASS (exit `0`; 0 high/critical vulnerabilities).

---

## 8. Follow-ups

1. **`apps/web/src/features/training/hosts.tsx` split on B6a + B7b (expected to be largely neutralized once B7b merges; `features/training/hosts.tsx` from B6a is present on this branch, while B7b's `MuscleMap` / `ExerciseHistoryPanel` cross-feature import was not yet merged here):** B7b observed `+1.45 KB` gzip when Rolldown split `apps/web/src/features/training/hosts.tsx` (8 lazy host wrappers) out of `commands-*.js` into its own initial chunk after another feature's lazy chunk imported `MuscleMap` / `ExerciseHistoryPanel`. On `2846a52`, the analogous splits (`routes-*.js` and `targets-*.js`, 2 and 6 lazy imports) carried `1.32 KB` and `1.22 KB` gzip of `m.f=[...]` preload lists and only `0.96 KB` and `0.73 KB` of actual code+wrappers. With `BND-preload` merged, `apps/web/src/features/training/hosts.tsx` splitting into its own chunk is expected to carry `0 B` of JS preload lists — leaving only ~`0.15–0.25 KB` gzip of chunk-header/export overhead instead of `+1.45 KB`. Re-homing `MuscleMap` and `ExerciseHistoryPanel` into their own lazy-only wrapper file (`apps/web/src/features/training/lazyPanels.tsx`, outside the eager `apps/web/src/features/training/hosts.tsx` imported by `apps/web/src/features/training/index.ts`) is optional if that remaining ~`0.2 KB` is ever needed, not urgent.
2. **Cold-cache `/settings` double-lazy waterfall (optional polish):** Navigating to `/settings` on a cold cache without SW first loads `SettingsHost` (`lazy` in `router.tsx`) and only after `SettingsHost` mounts triggers the active section's `lazy` wrapper (`DiarySettingsSection` / `WellbeingSettings`). Both resolve within ~`326 ms` from `/today` on 4G LTE, so no action is needed unless future settings sections grow deep static import chains.
