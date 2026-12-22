# PERF-CHUNKS — Other routes stop paying for Today's shared chunk

## Outcome
- **Branch:** `Kav1n/perf-chunks` (branched from `refs/coord/batch18` at `587fd104`).
- **Summary:** Split `today-shared` in `apps/web/vite.config.ts` into acyclic lazy leaves (`ui-surfaces`, `ui-controls`,
  and `schema-zod` with DB CRUD/hooks) below `today-shared`, moved `useDayTargets` from `db/hooks.ts` to `db/targets.ts`
  (public `@/db` API unchanged), fixed 7 dead regex alternatives already present in `587fd104`, and added CI guards in
  `scripts/perf/route-chunks.ts` covering light-route static closures, leaf-chunk acyclicity, and live regex
  alternatives. Nothing the user sees changes.
- **Headline results:**
  - **Light routes static lazy closure:** `/more` (`MoreHub`) `119.39 -> 7.08 KB` gzip (**−94.1%**), `/settings` mobile
    (`SettingsHost`) `116.10 -> 3.78 KB` (**−96.7%**), `/about` (`AboutPage`) `117.03 -> 4.71 KB` (**−96.0%**).
  - **Settings sections, Licenses, Diagnostics, and background sync:** dropped `today-shared` (`54.35 KB` gzip)
    completely — `GeneralSettingsSection` `121.47 -> 67.53 KB` (**−44.4%**), `PrivacySettingsSection`
    `116.89 -> 62.99 KB`, `StorageSettingsSection` `116.63 -> 62.72 KB`, `LicensesPage` `127.01 -> 73.06 KB`,
    `DiagnosticsPage` `191.76 -> 137.74 KB`, and `sync/engine` `132.41 -> 60.25 KB` (**−54.5%**).
  - **Cold slow-4G live transfer (`heavy.sh`, report-only):** `/more` `305.3 -> 235.2 KB` (**−70.1 KB**), `/settings`
    mobile `302.0 -> 231.9 KB` (**−70.1 KB**, `h1` `5,338 -> 4,192 ms`, **−21.5%**), `/settings` desktop
    `311.6 -> 257.4 KB` (**−54.2 KB**, `h1` **−19.7%**), `/about` `302.9 -> 232.9 KB` (**−70.0 KB**, `h1` **−22.6%**).
  - **K100 gains preserved or improved:** `check:bundle` headroom improved `15.77 -> 16.11 KB` (`183.89 KB` gzip,
    `+0.34 KB` headroom); initial JS chunks dropped `11 -> 10` (budget tightened `13 -> 12`); `today-cards` stays at
    **5/6** reachable lazy chunks, depth **3/4**, `0` static importers, `0` lazy dynamic hops, `0` cycles; every route
    in §4 makes **1 to 3 fewer JS requests**.

## 1. Import Map on `587fd104`

### Route static lazy closures and what pulled `today-shared` / `schema-zod`

| Route / Entry | `587fd104` Lazy GZ | `today-shared` modules actually used | Import chain pulling `today-shared` / `schema-zod` | Module bringing Zod / table schemas at module level |
| --- | ---: | --- | --- | --- |
| `/more` (`MoreHub`) | `119.39 KB` | 1 (`ui/Card.tsx`) | `MoreHub -> ui/Card -> today-shared -> schema-zod` | None directly; transitive via `today-shared` (`db/write.ts`, `db/read/records.ts`, `schema/common.ts`) |
| `/settings` mobile (`SettingsHost`) | `116.10 KB` | 1 (`ui/Card.tsx`) | `SettingsHost -> ui/Card -> today-shared -> schema-zod` | None directly; transitive via `today-shared` |
| `/about` (`AboutPage`) | `117.03 KB` | 2 (`ui/Card.tsx`, `ui/Banner.tsx`) | `AboutPage -> ui/{Card,Banner} -> today-shared -> schema-zod` | None directly; transitive via `today-shared` |
| `/settings` desktop & `/settings/general` (`GeneralSettingsSection`) | `121.47 KB` | 8 (`ui/{Card,Banner,RadioGroup}`, `db/{hooks,write,read/records,targets,photos}`) | `GeneralSettingsSection -> ui/*`, `@/db` (`useSettings`, `useRecord`, `isReadOnlyRecord`, `put`), `@castiron/core/schema` (`SINGLETON_IDS`) | `schema/common.ts` (`SINGLETON_IDS`), `db/write.ts` (`parseRecord`, `TABLES`), `db/read/records.ts` (`applyDefaults`) |
| `/settings/privacy` (`PrivacySettingsSection`) | `116.89 KB` | 8 (same as General) | `PrivacySettingsSection -> ui/*`, `@/db`, `@castiron/core/schema` (`SINGLETON_IDS`) | Same as General (`common.ts`, `registry.ts`) |
| `/settings/storage` (`StorageSettingsSection`) | `116.63 KB` | 8 (`ui/{Card,Progress}`, `lib/{format,install}`, `db/hooks` -> `records`/`targets`/`photos`) | `StorageSettingsSection -> db/hooks (useMeta) -> read/records -> registry` & `lib/format -> core/units` | `db/read/records.ts` (`applyDefaults`), `db/targets.ts` (`addDays`), `lib/format.ts` (`core/units` in `schema-zod`) |
| `/about/licenses` (`LicensesPage`) | `127.01 KB` | 2 (`ui/Card.tsx`, `lucide-react/external-link`) + `TextField` -> React Aria | `LicensesPage -> ui/Card`, `ExternalLink`, `TextField -> react-aria` -> `today-shared`; `DATA_ATTRIBUTIONS` -> `schema-zod` | `packages/core/src/schema/catalog.ts` (`DATA_ATTRIBUTIONS`) |
| `/diagnostics` (`DiagnosticsPage`) | `191.76 KB` | 8 (`ui/{Card,Progress}`, `lib/{format,install}`, `db/{hooks,read/records}`) | `DiagnosticsPage -> ui/Card`, `lib/{format,install}`, `db/read/records (countLive)`, `StorageSettingsSection` | `db/read/records.ts` (`applyDefaults`), `db/housekeeping.ts` (`DELETED_UNIT` from `envelope.ts`) |
| Background sync (`sync/engine`) | `132.41 KB` | `db/{write,read/records}`, `core/sync/*` | `engine -> pull/push/merge -> db/write, db/read/records -> today-shared -> schema-zod` | `db/write.ts` (`parseRecord`, `TABLES`), `core/sync/protocol.ts` (`zod.ts`, `common.ts`) |
| `/food` (`DiaryPage`) | `213.85 KB` | 19 (32% of `today-shared`: `ui/*`, `features/nutrition/*`, `db/*`, `lib/format`) | Uses nutrition + DB + UI directly; paid for training/progress/body/targets in `today-shared` | `db/write.ts`, `db/read/records.ts`, `schema/tables/savedMeals.ts`, `schema/common.ts` |
| `/train` (`TrainHubPage`) | `185.33 KB` | 20 (26%: `features/training/*`, `core/training/*`, `db/*`, `ui/*`, `lib/format`) | Uses training + DB + UI directly; paid for nutrition/progress/body/targets in `today-shared` | `db/write.ts`, `db/read/records.ts`, `schema/tables/{routines,settings,slots,workouts}.ts` |
| `/progress` (`OverviewPage`) | `177.37 KB` | 3 direct + chart/session chunks (`features/progress/*`, `lib/format`, derived stores) | Uses progress + training/nutrition/body derived helpers | `db/read/records.ts`, `schema/common.ts` (`toKg`, `MUSCLES`) |
| `/body` (`BodyPage`) | `220.86 KB` | 17 (19%: `features/body/*`, `ui/*`, `db/*`, `lib/format`) | Uses body + DB + UI directly; paid for training/progress/nutrition/targets in `today-shared` | `db/write.ts`, `db/read/records.ts`, `schema/common.ts` |
| `/today` (`today-cards`) | `120.23 KB` | All 6 Today cards share `today-shared` + `schema-zod` + stray `Form` & `ShadowTreeWalker` | `today-cards -> today-shared -> (schema-zod, Form, ShadowTreeWalker)` | `db/write.ts`, `db/read/records.ts`, `schema/common.ts` (20+ domain helpers) |

### Dead regex alternatives already in `587fd104`'s `apps/web/vite.config.ts`
Expanding all `(?:...)` alternations against `chunk-modules.json` on `587fd104` surfaced **7 dead patterns**:
1. `shell-shared`: `apps/web/src/ui/ErrorBoundary\.[tj]sx?$` (component lives at `apps/web/src/app/ErrorBoundary.tsx`).
2. `app-shell`: `apps/web/src/features/account/routes\.tsx$` (file is `.ts`, leaking into an extra `routes-*.js` initial chunk).
3. `app-shell`: `apps/web/src/features/settings/routes\.tsx$` (file is `.ts`, leaking into `routes-*.js`).
4. `today-shared`: `apps/web/src/db/readOnly\.ts$` (`isReadOnlyRecord` lives in `db/write.ts`).
5. `today-shared`: `apps/web/src/features/nutrition/useCurrentDay\.[tj]sx?$` (lives at `apps/web/src/lib/useCurrentDay.ts`).
6. `today-shared`: `node_modules/lucide-react/dist/esm/icons/wifi-off\.mjs$` (moved out with `SyncBadge` in K100 fix round 1).
7. `today-shared`: `node_modules/react-aria/dist/private/utils/ShadowTreeWalker` (actual path is
   `utils/shadowdom/ShadowTreeWalker.mjs`, which leaked a stray `ShadowTreeWalker-*.js` chunk into `today-cards`).

## 2. Fix & Why (and Rejected Options)

### Chosen design
Keep `includeDependenciesRecursively: false`, keep Zod and all table schemas out of the initial route, and split the
lazy graph into four strictly acyclic groups (three 0-lazy-dep leaves strictly below `today-shared`):
1. **`ui-surfaces` (~2.8 KB gzip, leaf):** `ui/Card.tsx`, `ui/Banner.tsx`, and their 3 Lucide icons (`chevron-right`,
   `lock`, `shield-exclamation-point`). `/more`, `/settings` mobile, and `/about` stop here.
2. **`ui-controls` (~15.8 KB gzip, leaf):** `ui/{Progress,RadioGroup,ToggleButton}.tsx`, `circle-exclamation-point` and
   `external-link` icons, `@internationalized/number/NumberFormatter`, and the shared React Aria / React Stately
   primitives (folding the stray `Form.mjs`, `SelectionIndicator.mjs`, `SharedElementTransition.mjs`, and
   `utils/shadowdom/ShadowTreeWalker.mjs` chunks).
3. **`schema-zod` (~42.6 KB gzip, leaf):** Zod, `packages/core/src/units/`, table schemas, `packages/core/src/sync/*`
   (`canonical`, `merge`, `stamp`, `upcast`), pure DB CRUD/hooks (`db/{hooks,photos,write,read/catalog,read/records}`),
   and `lib/{format,install}`. Moving the 3-line `useDayTargets` hook from `db/hooks.ts` to `db/targets.ts` broke the
   sole edge from `db/hooks.ts` into feature domain math (`@castiron/core/nutrition`), leaving `schema-zod` with **0**
   lazy dependencies while keeping `GeneralSettingsSection`, `PrivacySettingsSection`, `StorageSettingsSection`,
   `LicensesPage`, `DiagnosticsPage`, and background `sync/engine` completely off `today-shared`.
4. **`today-shared` (~54.4 KB gzip):** `MiniBarChart`, `db/{derived,targets,derived/*}`, Today/feature domain helpers,
   `packages/core/{nutrition,training,body,text}/*`, and Today-only icons (`play`, `skip-forward`, `table`). Strictly
   above the three leaves.
5. **Initial-route cleanup:** Fixed `account/routes.ts` and `settings/routes.ts` in `app-shell` and folded the two
   sub-300 B initial fragments they uncovered (`settings/diagnosticsSearch.ts` and `nutrition/scan/eagerCopy.ts`),
   dropping initial JS chunks `11 -> 10` and raising `check:bundle` headroom `15.77 -> 16.11 KB`.

Because folding `Form` and `ShadowTreeWalker` into `ui-controls` freed two lazy chunk slots, `today-cards` stays at
**5 reachable lazy chunks** (`today-cards`, `today-shared`, `ui-surfaces`, `ui-controls`, `schema-zod`) and **depth 3**
— zero regression on `/today` on either HTTP/1.1 or HTTP/2. Zero files were touched in `apps/web/src/features/training`
or `apps/web/src/db/derived*` (clean alongside `PERF-K96d`).

### Rejected options (HTTP/1.1 and HTTP/2 costs)
1. **Extract only `Card.tsx` (without `ui-controls` or DB CRUD separation):**
   - Fixes `/more` and mobile `/settings`, but leaves desktop `/settings`, `/settings/{privacy,storage}`,
     `/about/licenses`, `/diagnostics`, and background `sync/engine` downloading 54 KB of Today/feature domain code.
   - *HTTP/1.1 cost:* increases `today-cards` lazy fan-out `5 -> 6` (hitting the cap) because `Form` and
     `ShadowTreeWalker` stay stray chunks.
   - *HTTP/2 cost:* wastes 54 KB on desktop `/settings` and 72 KB on background sync (~300–400 ms on slow 4G).
2. **Add a separate `db-crud` chunk between `today-shared` and `schema-zod`:**
   - *HTTP/1.1 & HTTP/2 cost:* adds a 4th static dependency hop on `/today` (`today-cards -> today-shared -> db-crud ->
     schema-zod`, depth `3 -> 4`, lazy fan-out `5 -> 6`), adding one full slow-4G RTT (`+562.5 ms`) to cold `/today` on
     both protocols for no real benefit (every caller of `db/write` or `db/read/records` unconditionally requires
     `schema-zod` anyway).
3. **Full Zod-free read path across `packages/core/src/schema/common.ts` and all 16 table defaults + lazy `db/write.ts`:**
   - `packages/core/src/schema/common.ts` mixes Zod schemas with pure helpers (`addDays`, `diffDays`, `weekdayOf`,
     `isDay`, `toKg`, `toMl`, `NUTRIENT_KEYS`, `MUSCLES`) imported by ~25 modules in `today-shared`, and `/today` cards
     (`WaterPanel`, `InstallTodayCard`, `KitCheckTodayCard`) import `put` directly. Refactoring all of `packages/core`
     and `db/write` touches 20+ files and is unnecessary to fix `/more`, `/settings`, and `/about` (which do not need
     `schema-zod` on their critical path at all).
   - *HTTP/1.1 & HTTP/2 cost:* adds a lazy dynamic-import hop (`+1 RTT`, `562.5 ms` on slow 4G) before the user's first
     write on cold visits, though it remains a worthwhile separate follow-up for cutting ~37 KB off cold `/today`.
4. **Move `Card.tsx` and `Banner.tsx` into initial `shell-shared`:**
   - *HTTP/1.1 & HTTP/2 cost:* adds ~2.8 KB gzip directly to the initial-route bundle before FCP on every route,
     regressing `check:bundle` headroom (`15.77 -> ~13.0 KB`).

## 3. Files Changed
- **App modules (DB hook separation, public `@/db` unchanged):**
  - `apps/web/src/db/targets.ts` — added `useDayTargets` (moved verbatim from `hooks.ts`) so `db/hooks.ts` no longer
    imports `db/targets.ts` / `@castiron/core/nutrition`.
  - `apps/web/src/db/hooks.ts` — removed `useDayTargets` and its `./targets.ts` import so `hooks.ts` can live in the
    0-lazy-dep `schema-zod` leaf.
  - `apps/web/src/db/index.ts` — re-exported `useDayTargets` from `./targets.ts` instead of `./hooks.ts`.
  - `apps/web/src/db/hooks.test.tsx` — updated its internal import of `useDayTargets` to `./targets.ts`.
- **Vite chunk config:**
  - `apps/web/vite.config.ts` — exported `CODE_SPLITTING_GROUPS` (8 acyclic groups: `shell-shared`, `db-open`,
    `app-shell`, `today-cards`, `ui-surfaces`, `ui-controls`, `today-shared`, `schema-zod`), emitted `groups` into
    `chunk-modules.json`, removed/fixed all 7 dead regex alternatives.
- **Guards & tests:**
  - `scripts/check-bundle.ts` & `scripts/check-bundle.test.ts` — extended `ChunkModulesReport` and
    `parseChunkModulesReport` to validate optional `groups`.
  - `scripts/perf/route-chunks.ts` & `scripts/perf/route-chunks.test.ts` — added `ROUTE_CLOSURE_SPECS` (9 guarded
    routes/entries with forbidden chunk regexes and tight gzip caps), `checkLeafGroupIsolation` (`ui-surfaces`,
    `ui-controls`, `schema-zod`), `expandRegexAlternatives` + `checkChunkGroupPatterns` (every expanded regex
    alternative must match ≥1 module inside its target `assets/<name>-*.js` chunk), tightened `MAX_INITIAL_JS_CHUNKS`
    (`13 -> 12`) and `FORBIDDEN_SHELL_WIDGET_DEP_RE`, and added 7 new unit test cases (`54/54` in `test:scripts`).
- **Note:** `docs/notes/PERF-CHUNKS.md`.

## 4. Guard & Fail-Before / Mutation Proofs
All throwaway edits were cleanly restored (`git status` clean) and tip rebuilt + verified after.

1. **Fail-before on `587fd104` build (`vite.config.ts` + `db/{hooks,targets,index}.ts` from `587fd104`, run against tip's
   `scripts/perf/route-chunks.ts`):** exited `1` with failures across all three new guards:
   - All 9 guarded routes/entries failed both forbidden-chunk and byte-cap checks (e.g. `MoreHub` `119.39 / 8.50 KB`,
     `SettingsHost` `116.10 / 4.80 KB`, `AboutPage` `117.03 / 6.00 KB`, `GeneralSettingsSection` `121.47 / 78.00 KB`,
     `engine` `132.41 / 70.00 KB`).
   - Leaf isolation failed: `Missing leaf chunk assets/ui-surfaces-*.js` and `assets/ui-controls-*.js`.
   - Pattern liveness failed: `chunk-modules.json has no codeSplitting groups`.
2. **Mutation 1 — silent rename / dead regex alternative on tip (`Card|Banner` -> `Card|Banner|RenamedCard`):** exited
   `1` with `FAIL: Chunk group "ui-surfaces" alternative "apps/web/src/ui/RenamedCard\.tsx$" matched no module in the
   build (dead pattern after rename/delete?; PERF-CHUNKS).`
3. **Mutation 2 — route regression on tip (`Card.tsx` moved back into `today-shared`):** exited `1` with `Route MoreHub`
   (`119.70 / 8.50 KB`), `Route SettingsHost` (`116.40 / 4.80 KB`), `Route AboutPage` (`117.36 / 6.00 KB`), and all
   settings/licenses/diagnostics routes pulling forbidden `today-shared` / `ui-controls` / `schema-zod`.
4. **Mutation 3 — leaf-group violation on tip (`db/targets.ts` moved into `ui-surfaces`):** exited `1` with
   `FAIL: Leaf chunk assets/ui-surfaces-*.js has lazy static import(s): assets/schema-zod-*.js, assets/today-shared-*.js`
   (plus `Today-cards static import graph has cycle(s)` and light-route closure failures).

## 5. Cold-Visit Measurements (`heavy.sh`, report-only)
Single `scripts/heavy.sh` ticket under `dbus-run-session`: cold visit, gzip-enabled local HTTP/1.1 server, fixture
build, slow 4G (`562.5 ms` RTT, `1,474.56 Kbps` down, `675 Kbps` up), 4x CPU, `serviceWorkers: 'block'`, 3 runs per
route (`412x823` DSF 1.75 mobile, matching K100 §4 / Case A; plus desktop `1440x900` `/settings` and mobile `/about`).
- Tip (`df55b6d1`): start load `22.32`, end load `16.41` (**report-only**).
- Base (`587fd104`): start load `17.14`, end load `22.40` (**report-only**).

| Route | JS reqs (`587fd104 -> tip`) | Gzip JS xfer (`587fd104 -> tip`) | Delta gz | Static depth (`587fd104 -> tip`) | `h1` med (`587fd104 -> tip`) | `h1` delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `/today` | `23 -> 22` | `311.6 -> 311.8 KB` | `+0.2 KB` | `8 -> 8` (lazy `3 -> 3`) | `3,461 -> 3,485 ms` (`allCards` `5,262 -> 5,212 ms`) | `+0.7%` (`allCards` `−1.0%`) |
| `/food` | `53 -> 52` | `400.6 -> 400.5 KB` | `−0.1 KB` | `15 -> 13` | `8,114 -> 8,196 ms` | `+1.0%` |
| `/train` | `43 -> 42` | `371.9 -> 371.9 KB` | `0.0 KB` | `15 -> 13` | `7,061 -> 7,037 ms` | `−0.3%` |
| `/progress` | `34 -> 33` | `364.5 -> 364.5 KB` | `0.0 KB` | `14 -> 12` | `6,811 -> 6,766 ms` | `−0.7%` |
| `/body` | `42 -> 41` | `407.7 -> 407.6 KB` | `−0.1 KB` | `14 -> 12` | `7,251 -> 7,217 ms` | `−0.5%` |
| `/more` | `22 -> 19` | `305.3 -> 235.2 KB` | **`−70.1 KB`** | `8 -> 7` | `5,311 -> 4,957 ms` | **`−6.7%`** |
| `/settings` (mobile) | `19 -> 16` | `302.0 -> 231.9 KB` | **`−70.1 KB`** | `8 -> 7` | `5,338 -> 4,192 ms` | **`−21.5%`** |
| `/settings` (desktop) | `28 -> 26` | `311.6 -> 257.4 KB` | **`−54.2 KB`** | `10 -> 8` | `5,330 -> 4,279 ms` | **`−19.7%`** |
| `/about` | `20 -> 17` | `302.9 -> 232.9 KB` | **`−70.0 KB`** | `8 -> 7` | `5,280 -> 4,086 ms` | **`−22.6%`** |

Note on `/more`, `/settings` mobile, and `/about` live transfer (`232–235 KB` vs `183.9 + 3.8–7.1 = 188–191 KB`): on a
fresh cold visit, `boot.ts:246-250` schedules the idle post-render `checkSettings(db)` step, which loads `schema-zod`
(`42.61 KB`) + `housekeeping` (`~1.6 KB`) *after* `h1` paints. Before this change, `MoreHub`, `SettingsHost`, and
`AboutPage` blocked `h1` on both `today-shared` and `schema-zod`; now `h1` depends only on `ui-surfaces` (`2.8 KB`),
cutting `h1` by up to `1.19 s` (`−22.6%`) and total transfer by `70 KB` (well below pre-K100 batch 17's `255–256 KB`).

## 6. Commands & Results

### Static, unit, build, and bundle checks
| Command | Result | Start load (1m) |
| --- | --- | ---: |
| `npx prettier --check` (9 edited files + note) | PASS | 24.33 |
| `npm run test:scripts` | PASS — 54/54 tests (19 suites) | 24.33 |
| `nice -n 10 npm run typecheck` | PASS | 24.33 |
| `LINT_BASE=587fd104 nice -n 10 npm run lint:changed` | PASS (9 files) | 24.33 |
| `nice -n 10 npx vitest run apps/web/src/db --maxWorkers=2` | PASS — 31 files, 487 tests | 24.33 |
| `nice -n 10 npm run build` + `npm run check:bundle` | PASS — `183.89 KB` gzip, `16.11 KB` headroom (`+0.34 KB` vs `587fd104`'s `15.77 KB`) | 24.33 |
| `npm run perf:chunks` | PASS — initial `10/12`, `today-cards` lazy `5/6` depth `3/4`, all 9 routes & 244 regex alts clean | 24.33 |

### Single-spec E2E (`REQUIRED_E2E_ASSETS` specs, `--workers=1 --retries=0`, `E2E_PORT=4966`)
All runs used `nice -n 10 timeout 900 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1 --retries=0`.

| Spec | `desktop-chromium` (start load) | `iphone-webkit` (start load) |
| --- | --- | --- |
| `e2e/chunk-unload.spec.ts` | PASS — 5 passed, 1 skipped (30.26) | PASS — 6 passed (31.69) |
| `e2e/chunk-recover.spec.ts` | PASS — 2 passed (31.30) | PASS — 1 passed, 1 skipped (29.44) |
| `e2e/shell.spec.ts` | PASS — 26 passed (31.69) | PASS — 26 passed (1.88) |
| `e2e/route-error.spec.ts` | PASS — 1 passed (28.21) | PASS — 1 passed (28.83) |
| `e2e/onboarding-flow.spec.ts` | PASS — 15 passed (14.18) | PASS — 12 passed, 3 skipped (17.66) |
| `e2e/sync.spec.ts` | PASS — 4 passed, 1 skipped (19.47) | PASS — 5 passed (18.10) |
| `e2e/ui-refresh-today.spec.ts` | PASS — 10 passed, strict CLS `0.0065–0.0202`, `0` fallbacks (~28) | PASS — 7 passed, 3 skipped (1.79) |
| `e2e/wellbeing-wellbeing.spec.ts` | PASS — 9 passed (28.28) | PASS — 8 passed, 1 skipped (27.54) |

### Merge Fit (`git merge-tree --write-tree`)
All ten target refs merge cleanly with zero conflicts:

| Target ref | SHA | Result |
| --- | --- | --- |
| `refs/coord/batch19` | `c665230f` | CLEAN (`cff6ae4dad`) |
| `origin/Kav1n/perf-k96c` | `f5995e97` | CLEAN (`07a6b1ed06`) |
| `origin/Kav1n/clock-parse` | `df08b630` | CLEAN (`b85b65062d`) |
| `origin/Kav1n/pal-note` | `f2f850a0` | CLEAN (`bb17b6269e`) |
| `origin/Kav1n/catalog-notice` | `2a956c02` | CLEAN (`3eba17b9a4`) |
| `origin/Kav1n/wipe-xtab` | `a367fbbc` | CLEAN (`350c91c96c`) |
| `origin/Kav1n/test-fd9-type` | `51ce6acc` | CLEAN (`e6357d5448`) |
| `origin/Kav1n/k99-ready` | `1df2f851` | CLEAN (`66fcd94540`) |
| `origin/Kav1n/perf-k96d` | `9eac2d05` | CLEAN (`858b856104`) |
| `origin/Kav1n/wipe-epoch` | `ef7948b8` | CLEAN (`8f4513fbe5`) |

## 7. Open Issues & Follow-ups
- **Zod-free read path (`packages/core/src/schema/common.ts` + table defaults):** extracting pure calendar/unit helpers
  out of `common.ts` and separating read-time defaults from Zod schemas remains a separate future optimization (~37 KB
  gzip potential savings on cold `/today` and read-only views like `/settings/storage`).
- **Idle `checkSettings` boot step (`boot.ts:246`):** runs post-`h1` via `runWhenIdle`, so it no longer blocks `/more`,
  `/settings`, or `/about` paint, though it still fetches `schema-zod` in the background on cold visits.
