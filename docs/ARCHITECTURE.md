# Castiron — System architecture

- Status: **Accepted v1** (2026-12-06; amended by A1x, 2026-12-06). Coordinator-owned: workers propose changes in
  their task note.
- ADRs decide; this document specifies how. If this document and an accepted ADR disagree, that is a bug: report it
  in your note instead of silently picking one.
- Inputs: `docs/PRD.md`, ADR-0001…0008, `docs/research/*.md`, the B0 scaffold (commit `7491783`).

## Executive summary
Castiron is an installable PWA (React 19 + TypeScript + Vite) for the iPhone Home Screen (iOS 18.4+) and desktop
browsers. It is **local-first**: every read and write goes to IndexedDB on the device through Dexie, and the app is
fully usable with no account and no network. An optional account turns on **end-to-end encrypted sync**. The device
encrypts each record (AES-256-GCM; keys derived on the device with Argon2id) and pushes opaque blobs to one Hono
server. That server runs either on a free Cloudflare Worker + D1 or on Node + SQLite for self-hosting. The server
orders changes with a per-user sequence number and never sees content. Conflicts merge per field with hybrid logical
clocks (HLC), deterministically. Foods (≈13.4k USDA generics) and exercises (900 curated, free-exercise-db + Castiron
additions) ship as static data bundles. Barcodes resolve locally first, then from static USDA Branded shards on our own
origin, then (with consent) from Open Food Facts. All domain math lives in `packages/core` as pure functions: targets,
adaptive TDEE, e1RM, Strength Score, progression and volume. Each device recomputes it, and the results are never
synced.

| § | Specifies |
|---|---|
| 1–2 | Context, principles, module boundaries and import rules |
| 3 | Threads, startup, routes, shell, state, timers |
| 4 | Synced data model: envelope, HLC, merge, every table |
| 5 | Local database, write path, account transitions, export/import |
| 6 | Derived data and caches |
| 7–8 | Sync engine and wire protocol (all endpoints) |
| 9 | Server: middleware, DDL, SQL, limits, jobs, config |
| 10 | Crypto worker |
| 11 | Data pipeline (bundles) |
| 12 | Service worker |
| 13 | Security and privacy |
| 14–17 | Testing, dev/build/deploy, budgets and a11y, diagnostics |
| 18 | Build plan: tasks, owners, models, dependencies |
| 19 | Open items and claims still to verify |
| 20 | Changelog |

## 1. System context and principles

```mermaid
flowchart LR
  subgraph Device["Device: iPhone Home Screen PWA or desktop browser"]
    UI["React UI - main thread"]
    DB[("IndexedDB via Dexie - record of truth")]
    SRCH["search.worker"]
    CRY["crypto.worker"]
    BAR["barcode.worker"]
    SW["Service worker - caches only"]
    UI <--> DB
    SRCH --> DB
    CRY <--> DB
    UI <--> SRCH
    UI <--> CRY
    UI <--> BAR
  end
  subgraph Origin["Our origin: Cloudflare Worker + D1, or Node + SQLite"]
    ST["Static assets: shell, data bundles, UPC shards"]
    API["Hono /api: auth and sync"]
    SQL[("D1 or SQLite: ciphertext rows")]
    API <--> SQL
  end
  OFF["Open Food Facts - only with consent"]
  SW --> ST
  UI -- "encrypted push and pull" --> API
  UI -. "barcode or name lookup" .-> OFF
```

Principles:
1. **Local-first.** The UI never waits on the network for user data. Every Must story works offline except account
   actions, sync and remote food lookups (PRD §9).
2. **The server knows nothing.** It authenticates, orders, stores and serves ciphertext. It never merges or queries
   payloads (ADR-0003/0005).
3. **Pure core.** Domain math is in `packages/core`, deterministic and tested against the worked examples in
   `docs/research/science.md`. UI code renders results; it doesn't compute them.
4. **Snapshots over references.** A diary entry copies the nutrients it logged. History never changes when a catalog,
   custom food or recipe changes (ADR-0006 §3).
5. **Derived, not synced.** PRs, Strength Score history, TDEE estimates and aggregates are recomputed per device (§6).
6. **Explicit over magic.** No ORM, explicit SQL, explicit Zod schemas, a code-based route tree.
7. **Free to run.** Fits the Cloudflare free tier; self-hosts as one Node process with one SQLite file.
8. **Private by default.** No analytics or telemetry, no email, no third-party request without consent.

## 2. Repository and module boundaries

```
apps/web/                    PWA (Vite 8, React 19)
  public/                    _headers, icons, data/ (generated, gitignored)
  src/app/                   shell, router assembly, providers, contributions registry, pwa.ts, error boundary
  src/ui/                    design system: tokens.css, React Aria primitives, layout, charts (uPlot wrapper)
  src/db/                    Dexie schema and versions, write path, repositories, read helpers, export/import
  src/sync/                  engine, transport, leader election, account flows, crypto client
  src/workers/               search.worker.ts, crypto.worker.ts, barcode.worker.ts
  src/features/<area>/       today, nutrition, training, progress, body, targets, onboarding, settings, account
  src/lib/                   small shared helpers (dates, formatting, broadcast, storage, ids, log, updateStatus,
                             install)
  src/sw.ts                  service worker (vite-plugin-pwa injectManifest)
apps/server/                 Hono app; src/worker.ts (Workers + D1), src/node.ts (Node + node:sqlite)
  migrations/                NNNN_name.sql, forward-only
  src/                       app.ts, pipeline.ts, spa.ts, client-ip.ts, misconfigured.ts, routes/, auth/, sync/,
                             db/{types,d1,node-sqlite,migrate}.ts, jobs/, config.ts, rate-limit.ts,
                             security-headers.ts, static.ts
packages/core/src/           pure TypeScript shared by web, server and tools (no DOM, Dexie or Node APIs)
  units/                     exact conversions, display rounding (B0)
  schema/                    zod.ts, Zod schemas of every synced table, envelope, ids, WRITE_GROUPS, catalog and
                             bundle schemas; base.ts (`@castiron/core/schema/base`, Zod-free: values.ts,
                             tableNames.ts, defaults.ts; B4c)
  sync/                      hlc, canonical JSON, stamp, merge, upcast, logical keys, protocol (wire schemas)
  nutrition/                 targets, adaptive TDEE, nutrient math, validation, recipes, GTIN, barcode
  training/                  e1RM, RPE table, Strength Score, progression, volume, freshness, warm-ups, plates,
                             gym-fit, substitution
  body/                      trend weight, body-composition helpers (navy.ts in B7a2)
  text/                      search normalization, decimal & food-lines parsers, quick-add builder, username
                             normalization, assistant-reply.ts (`extractAssistantFoodLines`, `ASK_AI_PROMPT`,
                             `ASK_AI_PROMPT_VERSION` = 1, `ASK_AI_REPLY_MAX` = 10,000)
tools/data/                  ETL scripts, curation CSVs, committed fixtures, .cache/ (gitignored)
e2e/                         Playwright specs
```

`features/today/` and `features/targets/` are added to the ADR-0002 §1 area list. `features/today/` renders the Today
screen from cards that other features contribute (§3.4); `features/targets/` owns `/targets` (B7a1) and `/check-in`
(B7c).

### 2.1 Import rules
Enforced with ESLint `no-restricted-imports` overrides (`eslint.config.js`): B1 adds the core rules and B4a adds the
web rules.

- **Zod `jitless` gate:** `zod` is imported **only** in `packages/core/src/schema/zod.ts`, which calls
  `z.config({ jitless: true })` (`packages/core/package.json` `"sideEffects": ["./src/schema/zod.ts"]`) and re-exports
  `z` through `@castiron/core/schema`. ESLint bans direct `zod` and `zod/*` imports everywhere else in
  `packages/core/src` and `apps/**` (§13).
- **Zod-free first render (B4c):** code the entry chunk runs (`main.tsx`, `app/boot.ts`, the `db/` modules on the boot
  path, and every feature's contributions: route definitions and `validateSearch`, commands, Today cards, settings
  entries, shell slots), and any module whose exports that code uses, imports values only from
  `@castiron/core/schema/base` (§4.8). It imports the `@castiron/core/schema` barrel, which loads Zod and every table
  schema, as `import type` only; validation code loads the barrel lazily. `getBootSnapshot` (`@/db`) is the one
  allowed boot-path read for a synchronous `initialRouteRedirect`. `npm run check:bundle` fails, naming each module,
  when a `node_modules/zod/` or `packages/core/src/schema/tables/` module is in an initial-route chunk. It reads the
  report that the `castiron:chunk-modules` plugin (`apps/web/vite.config.ts`) writes to
  `apps/web/node_modules/.vite/chunk-modules.json`, outside `dist/` so it is never served. Keep core's
  `"sideEffects": ["./src/schema/zod.ts"]`: with `false`, Rolldown drops `zod.ts` and its `z.config({ jitless: true })`
  call, because `zod.ts` only re-exports an imported binding (K29).
- **Logging sink (`lib/log.ts`):** `web/lib` never imports `db`; `db/diagnostics.ts` registers the persistent Dexie
  sink at boot via `setLogSink(...)` (§17).

| Module | May import |
|---|---|
| `core/units` | nothing |
| `core/schema` | `./zod.ts` (`zod`), `core/units` |
| `core/sync` | `core/schema` (including `z`), `core/units` |
| `core/nutrition` | `core/schema`, `core/units`, `core/body` |
| `core/training`, `core/body` | `core/schema`, `core/units` |
| `core/text` | `core/schema/common.ts`, `core/schema/zod.ts`, `core/units` |
| `web/lib` | `@castiron/core/*`, `react`, `date-fns` (never `db`, `sync`, `ui`, `features`, `app` or `workers`) |
| `web/ui` | `lib`, `@castiron/core/*`, `react`, `react-dom`, `react-aria-components`, `lucide-react`, `uplot` (never `db`, `sync`, `features`, `app` or `workers`) |
| `web/db` | `lib`, `@castiron/core/*`, `dexie`, `dexie-react-hooks`, `react` (never `ui`, `sync`, `features`, `app` or `workers`; `db/read/*` imports only siblings, `../schema.ts`, `../open.ts`, `lib`, `@castiron/core/*` and `dexie`, never the write path) |
| `web/sync` | `db`, `lib`, `@castiron/core/*`, `dexie`, `comlink`, `react` (never `ui`, `features` or `app`; imports `workers/*` as `import type` only and starts workers via `new Worker(new URL(…, import.meta.url), { type: 'module' })`) |
| `web/workers` | installed npm packages (`comlink`, `minisearch`, `hash-wasm`, `zxing-wasm`, `barcode-detector`) and `?url` assets, plus `lib/**`, `db/read/**`, `db/keys.ts` and `@castiron/core/*` (never the write path; B4a D13) |
| `web/features/<a>` | `ui`, `db/index.ts` (`@/db`), `sync/index.ts` (`@/sync`), `lib`, `@castiron/core/*`, another feature's `index.ts` only, `app/contributions.ts` as `import type` only, `workers/*` as `import type` only (starting workers via `new Worker(new URL(…, import.meta.url), { type: 'module' })`), plus `@tanstack/react-router`, `react-aria-components`, `lucide-react`, `minisearch`, `fflate` |
| `web/app` | anything in `apps/web/src`, `@tanstack/react-router`, `workbox-window`, `lucide-react` |
| `apps/server` | `hono`, `@hono/node-server`, `@castiron/core/schema` (`z`), `@castiron/core/sync` (protocol only), `@castiron/core/text` (username only), `node:*` (Node entry, adapter and jobs only) |
| `tools/data` | `zod`, `@castiron/core/schema` (catalog), `@castiron/core/nutrition` (GTIN), `@castiron/core/training` (`SUBSTITUTION_CHAINS`, `TEMPLATE_EXERCISE_IDS`, `missingChainIds`, `unreachableChainMembers`, `fitsGym`, `gymFromPreset`, `rankSubstitutes`, `substituteFor`: the chain/template build checks and the preview and fallback reports of B2b and B2c), `@castiron/core/text` (normalize), `@castiron/core/units` |

Only `db/` and `sync/` import `dexie`. Nothing imports from `apps/server`. Prefer the contributions registry (§3.4)
over feature-to-feature imports, so feature tasks can run in parallel.

### 2.2 Code ownership in `packages/core` and shared `apps/web` seams
Parallel tasks own separate files. Each owner adds its own export line to the subpath `index.ts`, and the coordinator
resolves those one-line conflicts at merge.

| Files | Owner task |
|---|---|
| `schema/common.ts` (§4.8) | C0 (coordinator) writes it before wave 1 so B1, B1b and B2 share it; B1 owns it afterwards (B1d adds `APPARATUS` and `GYM_EQUIPMENT`) |
| `schema/zod.ts`, `schema/*` except `common.ts` and `catalog.ts`; `sync/{hlc,canonical,stamp,merge,logical-keys,upcast}.ts` | B1 (B1d adds `settings.gyms` in `schema/tables/settings.ts` and `workouts.gymAdapt` in `schema/tables/workouts.ts`) |
| `schema/catalog.ts`, `nutrition/gtin.ts`, `text/normalize.ts` | B2 (`needs` in `schema/catalog.ts`, `training/substitution-catalog.test.ts` and `tools/data/**` owned by B2b) |
| `sync/protocol.ts` (wire schemas; B0 created it with `PROTOCOL_VERSION`), `text/username.ts` | B3 |
| `nutrition/*` (except `gtin.ts` and `barcode.ts`), `training/*` (except `gym-fit.ts` and `substitution.ts`), `body/trend.ts`, `text/{decimal,food-lines,quick-add}.ts` | B1b, hardened + custom macro split (`CUSTOM_MACRO_LIMITS`) in B1c |
| `training/gym-fit.ts`, `training/substitution.ts` | B1d |
| `nutrition/barcode.ts` | B5b-1 |
| `text/assistant-reply.ts` (pure, exported from `@castiron/core/text`: `extractAssistantFoodLines`, `ASK_AI_PROMPT`, `ASK_AI_PROMPT_VERSION` = 1, `ASK_AI_REPLY_MAX` = 10,000) | B5c |
| `body/navy.ts` | B7a2 |
| `units/*` | B0 (done); later changes go to whoever needs them, with tests |

In `apps/web/src/`, **B6a** owns gym state (`useGyms`, `prepareGyms`, `writeGyms`), the `equipment` Settings section,
the `"Fits <gym>"` chip, the swap sheet, `GymSwitcher` and `GymEquipmentChecklist`; **B6b-1** owns
`features/training/programs/adapt.ts`, the workout start sheet, the program equipment notice and the `ON-3` onboarding
equipment row. Under the B7 split, **B7a1** owns `features/onboarding/`, `features/targets/` (except `checkin/`, owned
by **B7c**), wellbeing, `lib/install.ts` and the low-intake notice; **B7a2** owns `features/body/`; **B7b** owns
`features/progress/`.

## 3. Web runtime

### 3.1 Threads

| Thread | Owns | Talks to |
|---|---|---|
| Main | React UI, router, Dexie (through `db/`), sync engine (leader tab only), rest timer, wake lock | workers via `comlink`; SW via `workbox-window` |
| `search.worker` | Food search: MiniSearch index over `catalogFoods` + `customFoods` + `recipes` + `savedMeals` + `foodCache`, usage boosts (B5a, B5b-2). Exercise search (≈900 items) runs on the main thread (B6a) | Dexie read helpers |
| `crypto.worker` | Argon2id (hash-wasm), HKDF, key wrap/unwrap, record encrypt/decrypt, the `keys` store (§10) | `db/keys.ts` |
| `barcode.worker` | zxing-wasm decoding of `ImageBitmap` frames (transferred) | main only |
| Service worker | precache, runtime caches, update lifecycle (§12) | never opens the app's `castiron` database (Workbox's `ExpirationPlugin` keeps its own `workbox-expiration` metadata store) |

Every context that opens Dexie imports the same schema declaration (`db/schema.ts`), so they always agree on the
version.

### 3.2 Startup

```mermaid
sequenceDiagram
  participant H as index.html
  participant M as main.tsx
  participant D as Dexie
  participant S as Sync engine
  H->>H: meta color-scheme dark makes the first paint dark
  H->>M: load module bundle
  M->>M: register SW in prompt mode (workbox-window)
  M->>D: openDb() runs upgrades if needed
  D-->>M: ready, or blocked by an old tab
  M->>D: ensure meta.nodeId and meta.clock, read settings with defaults and fill the boot snapshot (no Zod)
  M->>M: render shell and the first route
  M->>M: idle - restore rest timer and wake lock
  M->>M: idle - settings check (loads Zod and the table schemas, validates the settings row)
  M->>M: idle - check catalog manifest, load changed bundles in chunks
  M->>S: idle - startSync hook (B4b) registers setForeignRetry; if syncIdentity exists, join leader election
  M->>M: idle - housekeeping if due (loaded on demand)
```

- **Theme:** dark only (user decision, 2026-12-06), with no theme setting, stored key or script. `index.html` has
  `<meta name="color-scheme" content="dark">` and `:root` sets `color-scheme: dark`, so the first paint is dark.
- **`blocked` upgrade:** show "Close other Castiron windows to finish updating." A tab that receives `versionchange`
  closes its connection and shows a reload banner. It never reloads by itself during an active workout.
- **First route:** `/welcome` if `settings.onboardingCompletedAt` is null and no synced table has records (`boot()`
  captures `getBootSnapshot()`, read synchronously via `initialRouteRedirect`). Otherwise `/today`.
- **Catalog load:** only `catalogFoods` and `catalogExercises` are Dexie stores; the EFF word list and passphrase
  blocklist are fetched through `/data/manifest.json` by B4b's `db/keys.ts` (`crypto.worker`, §10). At idle, the
  loader fetches `/data/manifest.json`; if the `foods` or `exercises` hash differs from `meta.catalog`, it fetches the
  changed bundle, verifies SHA-256, validates with `core/schema/catalog.ts`,
  bulk-puts in transactions of 400 (`foods`) or 2,000 (`exercises`, one transaction at current size) with relaxed
  durability for catalog-only writes, reads stored keys in pages to delete rows missing from the new bundle, and swaps
  `meta.catalog` last with default durability. On the first start after a load that wrote a bundle, the loader also
  reads each stored bundle's row count, and a bundle reloads when its count differs from the manifest's; once every
  count matches, `meta.catalog.countsVerified` records it (default durability) and later starts skip the counts until
  the next load that writes a bundle, whose swap leaves the flag out. Diagnostics always checks the counts on manual reload.
  The swap bumps `meta.tableVersions` and posts `tables` on `castiron-data`. The UI stays usable meanwhile.
  Search shows "Food database is loading" until
  the first load completes.
- **Reading the catalog on screens:** the exercise list is read once per catalog version and shared
  (`db/catalogExerciseList.ts`). `useCatalogExercises()` follows `meta.catalog` (source, release, hashes and
  `loadedAt` form the version; `countsVerified` does not) and never subscribes to the catalog stores, so the loader's
  chunk commits re-run no screen query; after the swap one read serves every screen (`useAllExercises`, the
  substitution lookup, the Strength anchors) and derived computes (`listCatalogExercisesShared`). Point lookups
  (`useExercise(id)`) stay live queries on their key.
- Call `navigator.storage.persist()` after the first meaningful write and store the result in `meta.storagePersisted`
  (ADR-0001).
- **Sync startup (`app/boot.ts`):** B4b adds an optional `startSync` hook in `app/boot.ts`, run as the idle step after
  the catalog load, and registers `setForeignRetry` when the sync engine starts (§5.4, §7.1).
- **No Zod before the first render (B4c):** `ensureMeta` and `fillBootSnapshot` run in parallel and take their values
  from `@castiron/core/schema/base`. The idle `settings` step imports `@castiron/core/schema` on every boot, before it
  reads the row, so every boot also proves that Zod runs under the production CSP (`e2e/db-csp.spec.ts`). It
  Zod-checks the stored settings row and logs `boot/settings.checked` with `{settings: 'none' | 'valid' | 'invalid'}`;
  an invalid row is logged as `boot/settings.invalid` and still read with defaults, as `useSettings()` does. Idle order:
  rest timer, settings, catalog, sync (B4b), housekeeping; each failure is logged as `boot/<step>.failed` and the next
  step still runs.

### 3.3 Routes
TanStack Router with a code-based tree. Every search param is validated in the route's `validateSearch` with a plain
parser, not Zod, because route definitions are eager code (§2.1): it never throws, drops unknown values and caps
string length, so a hand-edited link still opens the page (`apps/web/src/app/README.md` has an example). The parser
returns every key its route owns, as `undefined` when invalid, because TanStack builds a route's search as
`{ ...parentSearch, ...validated }` on top of the raw URL search, and pages read only the parsed value. **Paths are
stable once U1 ships** (deep links, bookmarks). Screens are lazy-loaded per feature (`lazyRouteComponent`) to keep the
initial JS budget.

| Path | Screen | Feature (task) | Stories |
|---|---|---|---|
| `/` | redirect to `/welcome` or `/today` | app (U1) | ON-1 |
| `/welcome` | privacy promise, Get started, sign in | onboarding (B7a1) | ON-1, ON-4 |
| `/onboarding/$step` | steps `units`, `focus`, `profile`, `goal`, `program`, `summary` | onboarding (B7a1; `program` slot B6b-1) | ON-2, ON-3 |
| `/today` | Today cards and quick actions | today (U1 + cards from B5a, B6a, B6b-1, B7a1, B7a2, B7b, B7c, B8) | TD-1, TD-2 |
| `/food` | redirect to `/food/<today>` | nutrition (B5a) | |
| `/food/$day` | diary day view (`?mode=sections\|timeline` overrides the setting) | nutrition (B5a) | NU-1–8 |
| `/food/$day/add` | add food (`?section=&q=&tab=search\|recent\|frequent\|mine\|quick`) | nutrition (B5a, B5b-1, B5b-2) | FD-1, FD-2, NU-4, FD-8–10 |
| `/food/$day/scan` | barcode scanner (`?section=&returnTo=`) | nutrition (B5b-1) | FD-3, FD-4 |
| `/food/$day/ask-ai` | Ask your AI: photo, prompt, paste, review (`?section=`) | nutrition (B5c) | FD-11, ADR-0008 |
| `/food/library/foods[/$id]` | custom foods list and editor (`$id` = `new` to create; `/food/library` redirects here) | nutrition (B5b-2) | FD-5 |
| `/food/library/recipes[/$id]` | recipes | nutrition (B5b-2) | FD-6 |
| `/food/library/meals[/$id]` | saved meals | nutrition (B5b-2) | FD-7 |
| `/train` | next planned workout, start, recent workouts | training (B6a, B6b-1, B6b-2) | PG-3, PG-5, PG-8 |
| `/train/workout/$id` | logger (active) or past workout (view and edit) | training (B6a, B6b-2) | TR-3–11, PG-4, PG-6 |
| `/train/history` | workout history | training (B6a) | TR-8 |
| `/train/routines[/$id]` | routines and editor (`$id` = `new`) | training (B6b-1) | PG-1, PG-7 |
| `/train/programs[/$id]` | programs, templates (`$id` = `new?template=`), schedule | training (B6b-1, B6b-2) | PG-2, PG-3, PG-5, PG-8 |
| `/train/exercises[/$id]` | exercise library and detail; custom exercise editor (`$id` = `new`) | training (B6a) | TR-1, TR-2, PG-8 |
| `/progress` | overview: Strength Score, volume, nutrition and body summaries | progress (B7b) | PR-1–7 |
| `/progress/strength` | Strength Score detail, history, method and thresholds | progress (B7b) | PR-1 |
| `/progress/exercise/$id` | e1RM, PRs and session history for one exercise | progress (B7b) | PR-2 |
| `/progress/volume` | weekly volume per muscle, muscle-map heatmap, freshness | progress (B7b) | PR-3 |
| `/progress/nutrition` | 7/30/90-day averages vs targets | progress (B7b) | PR-4, PR-7 |
| `/targets` | targets mode, goal, rate, macros, manual values, check-in weekday | targets (B7a1) | TG-1, TG-4–6 |
| `/check-in` | weekly check-in (Accept or Keep current) | targets (B7c) | TG-2, TG-3, TG-7, WB-5 |
| `/body` | weigh-ins, trend, measurements | body (B7a2) | BD-1, BD-2, PR-5 |
| `/body/photos` | progress photos, compare | body (B7a2) | BD-3 |
| `/more` | iPhone "More" hub: body, targets, library, settings, account, data, about, diagnostics | app (U1) | PL-6 |
| `/settings` and `/settings/$section` | settings host (U1) mounting sections from the registry (§3.4) | app host (U1) + sections from B5a, B6a, B7a1, B8 | PL-8, PL-3 |
| `/account` | account status; sign up, sign in, recover, manage | account (B8) | AC-1–6 |
| `/account/$flow` | `signup`, `signin`, `recover`, `passphrase`, `kit`, `sessions`, `reset`, `delete`, `signout` | account (B8) | AC-1–6 |
| `/data` | export and import | settings (B8) | DP-1–3 |
| `/about` and `/about/licenses` | version, privacy, data sources and licences | settings (B8) | PL-5, AC-5 |
| `/diagnostics` | diagnostics drawer as a page | settings (B8) | PL-4 |

Canonical `/settings/$section` slugs (`docs/design/ia.md`): `general`, `privacy` and `storage` (B8); `diary` (B5a);
`training` and `equipment` (B6a, plus the `readinessPrompt` row from B6b-2); `wellbeing` (B7a1). Unknown paths render
the accessible not-found page owned by U1.

### 3.4 Shell and contributions registry
- **iPhone (< 1024 px):** bottom tab bar Today · Food · Train · Progress · More. Safe-area insets are respected in
  standalone mode. The active-workout bar and rest timer float above the tabs (PRD §7).
- **Desktop (≥ 1024 px):** left sidebar with the same sections plus Settings. Content uses split panes: diary + add
  food, logger + exercise history, program editor + preview.
- The shell shows the sync status (TD-3) from `useSyncStatus()` in `sync/index.ts`, and the update toast from
  `app/pwa.ts`.
- **Registry.** Each feature's `index.ts` exports `contributions: FeatureContributions`. `app/` collects them; no
  feature imports another to plug itself in. U1 defines the type in `app/contributions.ts`:

| Field | Purpose |
|---|---|
| `routes(parent)` | Returns the feature's route subtree |
| `todayCards` | `{id, title, order, Component}`; rendered by `features/today` in order (`order < 20` is the non-reorderable notice tier, U1f) |
| `quickActions` | `{id, label, icon, to or run, shortcut}` for Today, the add menu and keyboard shortcuts (TD-2, PL-7) |
| `settingsSections` | `{id, title, description?, Component}` mounted at `/settings/$section` (no `order`: ordered by index in `SETTINGS_SECTION_IDS`; an id outside that list throws in dev/test and is skipped with a console warning in production) |
| `shellSlots` | Floating components, such as the training feature's active-workout bar and rest timer |
| `commands` | `{id, keys?, label, scope, run}` for desktop keyboard shortcuts and the command palette (`keys` optional for palette-only commands, U1f; PL-7) |
| `moreLinks` | Optional extra destinations on `/more` (`{id, label, description?, to, icon, group}`) |
| `initialRouteRedirect` | `() => '/welcome' \| '/today'`; wired at boot from `getBootSnapshot()` |
| `useUpdateDeferral` | `() => string \| null` (B8 adds `useUpdateDeferral`); one `<UpdateDeferralProbe>` per hook in `Shell.tsx` (§12) |

### 3.5 State
- **Persisted state is Dexie.** Components read through `useLiveQuery` hooks exported by `db/` repositories. There is
  no global store library.
- **Navigational state is the URL:** the selected day, tabs and filters, as validated search params (§3.3).
- **Ephemeral UI state** uses React state and context.
- **Settings and targets** come from `useSettings()` / `useTargets()`, with defaults applied at read time.
- **Theme** is dark only: no setting, no `localStorage` key. Increased contrast and forced colours adapt it (§16).
- **Cross-tab signals** go over `BroadcastChannel('castiron-sync')` (dirty, status), `BroadcastChannel('castiron-data')`
  (tables changed) and `BroadcastChannel('castiron-device')` (`sessionWipe`: another tab removed this device's data,
  so each tab runs its session-data owners and removes its `SESSION_KEYS`). `liveQuery` is expected to refresh across
  tabs by itself (§19 #6). Tabs that miss the message (restored from the back/forward cache, discarded, or away from
  the app) are covered by the device data epoch: `castiron.dataEpoch` in `localStorage`, made at a page load or on
  deliberate navigation after a local wipe and
  removed with the device's data, and the tab's copy `castiron.dataEpoch.tab` in `sessionStorage`. At every page
  load (`attachNavStack`, before the stack or the onboarding draft is read) and every back/forward cache restore
  (`pageshow`), a tab whose copy is missing or differs drops its session data the same way (`lib/storage.ts`
  `checkSessionEpoch`). Each cached document also remembers its own epoch so that a newer document in the same
  tab cannot mask a wipe. Cached content stays hidden until the owners have reset.

### 3.6 Timers, wake lock and feedback
- **Rest timer** state lives in `meta.restTimer`:
  `{workoutId, exerciseKey, startedAt, endsAt, durationSec, pausedRemainingSec | null} | null`.
  - The UI computes the remaining time from `endsAt − Date.now()` once a second. It survives reloads, tab switches and
    app restarts.
  - −15 s / +15 s / skip rewrite `endsAt`. A superset starts its rest after the last exercise of the round (TR-5).
- **On completion:** a short tone generated with Web Audio (no asset), using an `AudioContext` unlocked by the ✓ tap
  that started the timer. Plus Taptic feedback through the iOS 18 `<input type="checkbox" switch>` toggle where it
  works (§19 #10). A visible banner always appears.
- **Wake lock:** while a workout is active and `settings.training.wakeLock` is on, hold `navigator.wakeLock` and
  re-acquire it on `visibilitychange → visible` (ADR-0001).
- **Background:** there is no notification when the app is backgrounded until B9 (Web Push). The rest timer copy says
  so.

## 4. Synced data model
B1 implements this section in `packages/core/src/schema` and `packages/core/src/sync`. Every synced record is a plain
JSON object; the device encrypts it whole (§10), so nothing here is visible to the server.

### 4.1 Conventions
- **Units.** Domain math runs in canonical metric units (kg, cm, ml, kcal). Quantities the user typed are stored as
  entered, as `Measure = {value: number, unit}`, so they display back exactly. Conversions use `core/units`.
- **Days.** `day` is a local calendar date `'YYYY-MM-DD'`, fixed when the record is created or moved. It is
  authoritative for grouping: a record never changes day because the device changed time zone. Timestamps
  (`loggedAt`, `startedAt`, …) are epoch milliseconds, used for ordering within a day and for display.
- **Ids.** `crypto.randomUUID()` (UUIDv4), unique across all tables: the server stores records by id alone and the
  table name travels inside the ciphertext (ADR-0003). Singletons have fixed ids: `settings` =
  `00000000-0000-4000-8000-000000000001`, `targets` = `00000000-0000-4000-8000-000000000002`.
- **Text.** Names ≤ 200 characters (`NAME_MAX`), notes ≤ 2,000 (`NOTE_MAX`), slot notes ≤ 500 (`SLOT_NOTE_MAX`);
  NFC-normalized and trimmed on write.
- **Size.** A record's canonical JSON, envelope included, is at most `MAX_RECORD_BYTES` = 40,960 bytes (§4.11).
  Before every write that grows a record, features check the schema bounds and `canonicalByteLength`, disable the
  growing action and explain why, and never fail a write on size; the write path enforces `MAX_RECORD_BYTES` as a hard
  guard.
- **No optional properties.** A missing value is `null`, `[]` or `''`, never an absent key. The one exception is
  `Nutrients` (§4.8), where an absent key means "unknown".
- **Forward compatibility.** Record schemas use `z.looseObject`, so fields written by a newer client survive a round
  trip through an older one.
- **Validation.** Zod parses every local write, every pulled record after decryption and every imported record. Reads
  trust the database.

### 4.2 Envelope
Every synced record carries these fields next to its table fields:

| Field | Type | Meaning |
|---|---|---|
| `id` | UUID | Record id |
| `v` | integer ≥ 1 | Schema version of the record's table (§4.7) |
| `fieldHlc` | `Record<string, HLC>` | Last-change HLC per merge unit (§4.4) |
| `hlc` | HLC | Max of the `fieldHlc` values: the record's last change |
| `deleted` | boolean | Tombstone flag, a merge unit of its own |
| `updatedAt` | epoch ms | Wall clock of the last local write. Display only; never used to merge |

### 4.3 Hybrid logical clock
- Format `<ms: 13 digits>-<counter: 4 hex>-<nodeId: 16 hex>`, zero-padded and lowercase, so string order is clock
  order. The regex lives in `core/schema`; the 13-digit ceiling is `HLC_MAX_MS` = `9_999_999_999_999`
  (`core/sync/hlc.ts:9`). Carrying past `HLC_MAX_MS` throws `HlcError` (`reason: 'overflow'`).
- **One clock per device**, in `meta.clock`, shared by all tabs and read and written inside every write transaction
  (ADR-0007). `meta.nodeId` is 8 random bytes per install; "sign out and remove data" makes a new one.
- Operations in `core/sync/hlc.ts` are pure; `now` is passed in:

| Operation | Result |
|---|---|
| `tick(clock, now)` | `(now, 0)` if `now > clock.ms`, else `(clock.ms, counter + 1)`. A counter past `ffff` carries into `ms + 1` (bounded by `HLC_MAX_MS`) |
| `recv(clock, remote, now)` | If `remote > clock` and `remote.ms ≤ now + 24 h`, the clock becomes `(remote.ms, remote.counter)` with our nodeId; otherwise it is unchanged. A remote HLC beyond `now + 24 h` still merges normally, but logs `hlc.future` and sets `needsAttention` (ADR-0007) |
| `succ(h, nodeId)` | `(h.ms, h.counter + 1, nodeId)` with the same carry (bounded by `HLC_MAX_MS`). It does **not** advance the clock |

### 4.4 Merge units and write groups
- `fieldHlc` keys are **merge-unit names**: the `'g:'`-prefixed write-group key for fields in a group, otherwise the
  field name (field names never contain `':'`). Unknown fields from newer clients (`v > current`) are units named
  after themselves; on current-version records (`v === current`), `fieldHlc` keys are restricted to valid merge units
  of that table (`isMergeUnit`, `core/schema/groups.ts`). `deleted` is always its own unit.
- A unit's value is replaced whole on merge. Nested objects and arrays (for example `workouts.exercises` or
  `settings.training`) are single units, and cross-field refinements stay inside one merge unit so field-level merges
  never assemble an invalid record. Changing a table's write groups requires a `v` bump and a `fieldHlc` upcaster
  (§4.7).
- `WRITE_GROUPS` (`core/schema/groups.ts` and `core/schema/tables/*.ts`) bind fields that must change together:

| Table | Group key | Fields |
|---|---|---|
| `diaryEntries` | `g:placement` | `day`, `loggedAt`, `sectionId` |
| `diaryEntries` | `g:nutrition` | `foodKey`, `source`, `name`, `brand`, `qty`, `unit`, `portionLabel`, `per`, `resolvedQty`, `portions`, `totals` |
| `waterLogs` | `g:placement` | `day`, `loggedAt` |
| `bodyMetrics` | `g:placement` | `day`, `loggedAt` |
| `bodyMetrics` | `g:metric` | `kind`, `measure` |
| `workouts` | `g:placement` | `day`, `startedAt` |
| `workouts` | `g:lifecycle` | `status`, `endedAt` |
| `workouts` | `g:source` | `routineId`, `programId`, `programDayIndex` |
| `exercisePrefs` | `g:pause` | `progressionPaused`, `pausedReason` |

### 4.5 Stamping
`stamp(table, prev | null, next, clock, nodeId, now)` in `core/sync/stamp.ts` returns `{record, clock}`. One write is
one `tick`:
1. `t = tick(clock, now)`. The returned clock is `t` (upcasting `prev` first if `prev.v < current`).
2. Every merge unit whose canonical value differs from `prev` (every unit when `prev` is null) gets
   `fieldHlc[unit] = max(t, succ(prev.fieldHlc[unit]))`; a missing previous HLC gives `t`. When `prev` is non-null
   and `prev.fieldHlc[unit]` is absent, `next` is compared against `applyDefaults(table, prev)` so an untouched
   additive top-level field stays unstamped (`stamp.ts:148-169`). This **causal stamp** guarantees a local edit beats
   the value it replaced, even when that value carries a future-dated HLC (ADR-0007).
3. A non-delete write sets `deleted: false` and stamps the `deleted` unit the same way, even when nothing else
   changed. So an edit newer than a delete resurrects the record, and a delete newer than every edit wins.
4. A delete sets `deleted: true` and stamps only the `deleted` unit. Tombstones keep their fields (ADR-0007).
   **Restore** (undo) is a non-delete write with no field changes.
5. `hlc = max(fieldHlc)`, `updatedAt = prev ? Math.max(now, prev.updatedAt) : now`, `v` = the table's current version.

### 4.6 Merge
`merge(table, a, b, options?)` in `core/sync/merge.ts` serves pull, push conflicts, import and logical-key dedupe:
1. Upcast both sides to the current `v` (§4.7). The ids must match; otherwise it throws.
2. For each honoured merge unit present on either side (dropping non-merge-unit `fieldHlc` keys when `v <= current`),
   take the side with the larger unit HLC; a missing HLC is lowest. On an equal HLC with different values, take the
   value whose canonical JSON is larger.
3. `hlc` is the max of the merged `fieldHlc` (or `maxHlc(a.hlc, b.hlc)` if empty); `updatedAt` and `v` take the max of
   both sides.

Canonical JSON (`core/sync/canonical.ts`): keys sorted by UTF-16 code unit, no whitespace, numbers in JavaScript's
shortest round-trip form, `-0` written as `0`. Merge is commutative, associative and idempotent, and
`merge(table, a, stamp(table, a, …).record) = stamp(table, a, …).record`. B1 proves these with fast-check (§14).

### 4.7 Schema evolution
- **Additive change:** covers **only** new top-level ungrouped fields, each its own merge unit with a default in
  `TABLES[table].defaults` (no `v` bump). Anything else — renaming, retyping, splitting, changing write groups or
  adding fields inside nested objects — bumps `v` with an upcaster. Repositories apply `applyDefaults(table, record)`
  on read, and `parseRecord(table, value)` (`core/schema/registry.ts`) applies `applyDefaults` on current-version
  records before Zod validation while leaving missing `fieldHlc` keys unstamped so an explicit remote write wins in
  `merge`.
- **Breaking change:** bump the table's `v` and add an upcaster `n → n + 1` in `core/sync/upcast.ts`
  (`upcast(table, record, options?)`). Callers (`stamp`, `merge`, `dedupeLogicalKeys`, pull decrypt and import) upcast
  `v < current` records before calling `parseRecord` (`parseRecord` rejects un-upcast `v < current` records with
  `kind: 'outdated'` because `core/schema` does not import `core/sync`). Upcasters transform fields **and** matching
  `fieldHlc` keys consistently and never stamp. The same release raises `MIN_CLIENT_VERSION` (§8). A shipped upcaster
  never changes.
- **A record newer than this client** (`v` above the known version): merge it raw, unit by unit, and store it. The UI
  shows it read-only ("Update Castiron to edit this"), the sync status becomes `updateRequired`, and the record is
  **not pushed**: its outbox row waits until the app updates.

### 4.8 Shared value types (`core/schema/common.ts`)
- **Measure** units by use: mass `kg|lb`, length `cm|in`, body fat `percent`, volume `ml|floz`, distance `m|km|mi`.
- **Nutrients** = `Record<string, number>`, each value finite and ≥ 0. An absent key means unknown; `0` means a known
  zero; unknown keys are preserved. Energy is always stored in kcal. Known keys: `energyKcal`, `proteinG`, `carbsG`,
  `fatG`, `fiberG`, `sugarsG`, `addedSugarsG`, `satFatG`, `transFatG`, `cholesterolMg`, `sodiumMg`, `potassiumMg`,
  `calciumMg`, `ironMg`, `vitaminDMcg`, `vitaminCMg`, `alcoholG`.
- **FoodKey**: `usda:<fdcId>` (generic catalog), `upc:<gtin14>` (USDA Branded shard), `off:<code>`, `custom:<id>`,
  `recipe:<id>`, and `meal:<id>` (search and usage only; a logged meal becomes one entry per item).
- **NutritionSnapshot**, the copy a diary entry, recipe ingredient or meal item keeps of what was logged:

| Field | Type and meaning |
|---|---|
| `foodKey` | FoodKey, or null for quick add |
| `source` | `usda \| usdaBranded \| off \| custom \| recipe \| quick` |
| `name`, `brand` | string; string or null |
| `qty`, `unit` | quantity as entered (> 0); `g \| oz \| ml \| floz \| serving \| portion` |
| `portionLabel` | the portion's label when `unit` is `portion` (for example "1 cup"), else null |
| `per` | `{amount, unit: g \| ml \| serving, nutrients}`, the food's reference amount; null for quick add |
| `resolvedQty` | `qty` converted into `per.unit`, or null for quick add |
| `portions` | up to 20 `{label, amount}` in `per.unit`, copied so the entry can be re-edited offline |
| `totals` | Nutrients for this entry: `per.nutrients × resolvedQty / per.amount`, or as typed for quick add |

- **Energy constants and `(unit, per.unit)` conversion:** `KCAL_PER_GRAM` (`{proteinG: 4, carbsG: 4, fatG: 9,
  alcoholG: 7}`) and `LABEL_ENERGY_TOLERANCE` (`0.25`) live in `core/units/units.ts` (re-exported from
  `core/nutrition`). The `4P + 4C + 9F` energy fallback applies only when all three macros (`proteinG`, `carbsG`,
  `fatG`) are present; NU-4 Quick Add (`quickAddEntry` in `core/text/quick-add.ts`) derives blank energy from the
  entered macros and returns `derived: true`. In `resolveQuantity(qty, unit, per, portions, portionLabel)`
  (`core/nutrition/totals.ts`), `'portion'` (matched by `portionLabel`) and `'serving'` when `per.unit !== 'serving'`
  look up `portions` and return `qty * portion.amount`; `unit === per.unit` returns `qty`; `'oz'` with
  `per.unit === 'g'` converts via `lbToKg(qty / 16) * 1000` (`28.349523125` g/oz); `'floz'` with `per.unit === 'ml'`
  converts via `flOzToMl(qty)` (`29.5735295625` ml/fl oz); cross-dimensional mass/volume pairs without a matching
  portion return `null`.
- **Exercise ids**: `fx:<free-exercise-db id>`, `fx:cs-<slug>` (Castiron additions to the catalog), `custom:<uuid>`.
- **Exercise and gym enums**, shared by the catalog (§11.4), `customExercises` and `settings.gyms`:
  - `Equipment`: `barbell`, `ezBar`, `dumbbell`, `kettlebell`, `cable`, `machine`, `smith`, `band`, `bodyweight`,
    `other`.
  - `GYM_EQUIPMENT` (`GymEquipment`, B1d): `EQUIPMENT` without `bodyweight` (`barbell`, `ezBar`, `dumbbell`,
    `kettlebell`, `cable`, `machine`, `smith`, `band`, `other`); `bodyweight` is always available.
  - `APPARATUS` (`Apparatus`, B1d): `rack`, `bench`, `pullUpBar`, `dipBars`. Adding a value to `GYM_EQUIPMENT` or
    `APPARATUS` later requires a `settings` `v` bump and upcaster; adding to `APPARATUS` also requires a catalog
    `format` bump (§11.4).
  - `LoadType`, which says how load is entered: `barbell` (total including the bar; plate math applies), `dumbbell`
    (per hand), `stack` (machine or cable stack), `plateLoaded` (plates on a machine, no bar), `bodyweight`
    (bodyweight × `bodyweightFraction` + added load; negative means assistance), `none` (no external load).
  - `TrackingMode`: `weightReps`, `reps`, `time`, `distanceTime`, `weightTime`.
  - `MovementPattern`: `squat`, `hinge`, `lunge`, `horizontalPush`, `verticalPush`, `horizontalPull`,
    `verticalPull`, `isolationUpper`, `isolationLower`, `core`, `carry`, `conditioning`, `mobility`.
  - `RestClass`: `heavyCompound`, `compound`, `isolation`, `highRep` (science.md §11 defaults 3:00, 2:00, 1:30, 1:00).
  - `Anchor`: `squat`, `bench`, `deadlift`, `ohp`, `pullup`, `row`, `curl` (science.md §9).
- **Muscles** (the 17 of free-exercise-db, kebab-case): `abdominals`, `abductors`, `adductors`, `biceps`, `calves`,
  `chest`, `forearms`, `glutes`, `hamstrings`, `lats`, `lower-back`, `middle-back`, `neck`, `quadriceps`,
  `shoulders`, `traps`, `triceps`.
- **Zod-free values (B4c):** `SINGLETON_IDS`, `HLC_RE`, `REST_DEFAULTS_SEC`, `APPARATUS` and `GYM_EQUIPMENT` live in
  `core/schema/values.ts`; the table-name tuple (`TABLE_NAMES`) in `tableNames.ts`; `deepFreeze`, the default ids,
  `SETTINGS_DEFAULTS`, `TARGETS_DEFAULTS` and `applyDefaultsFrom(defaults, row)` in `defaults.ts`. `base.ts`
  (`@castiron/core/schema/base`) exports them, plus the types `TableFields`, `TableName` and `TableRecord`, without
  loading Zod. `common.ts`, `define.ts`, `registry.ts` and the `settings` and `targets` table modules re-export the
  same objects, so the barrel's API is unchanged; `applyDefaultsFrom` is the one addition, and
  `registry.applyDefaults` delegates to it. `base.test.ts` proves `base.ts` loads with Zod blocked;
  `base-values.test.ts` proves the barrel and `base` export the same frozen objects.

### 4.9 Synced tables
Each table lives in `core/schema/tables/<table>.ts` with its Zod schema, `v`, write groups and logical key, if any.
Fields below exclude the envelope. Every top-level field that isn't in a write group is its own merge unit.

**Nutrition**
- **`diaryEntries`**: the NutritionSnapshot fields, plus `day`; `loggedAt`; `sectionId` (a `settings.diary.sections`
  id, or null in timeline mode); `group` (`{id, label}` linking the entries of one logged meal, or null); `note`;
  `flags` `{checkLabel: boolean, estimated: boolean}`.
- **`customFoods`**: `name`; `brand`; `barcode` (GTIN-14 or null); `per` `{amount: 100, unit: g|ml, nutrients}`;
  `portions` (≤ 20, the first is the default); `gPerMl` (finite number `> 0` and `≤ G_PER_ML_MAX` [5], or `null`,
  default `null`, allowed with either `'g'` or `'ml'` basis; the catalog allows `gPerMl` only on `'ml'` foods);
  `category` (`Name`, default `''`); `notes`; `archived`.
- **`recipes`**: `name`; `servings` (> 0); `cookedWeightG` (number or null; enables logging by cooked weight);
  `ingredients` (≤ `RECIPE_INGREDIENTS_MAX` = 50 NutritionSnapshots, each with its own `id`); `notes`; `archived`.
  Totals are computed from the ingredients, never stored.
- **`savedMeals`**: `name`; `items` (≤ `SAVED_MEAL_ITEMS_MAX` = 30 NutritionSnapshots with `id`); `sectionHint`
  (section id or null); `archived`.
- **`waterLogs`**: `day`; `loggedAt`; `amount` (Measure `ml|floz`).
- **`dayStatus`**, logical key `day`: `complete` (true, false, or null for automatic, where the day "looks
  incomplete" when its energy is below half the median of the previous 28 logged days; B1b owns the exact rule);
  `note`.

**Targets and body**
- **`bodyMetrics`**: `kind` (`weight|bodyFat|waist|hips|chest|neck|arm|thigh|calf`) and `measure` (Measure
  `kg|lb|percent|cm|in`) in `g:metric`; `day` and `loggedAt` in `g:placement`; `note`; `excludeFromTrend`.
- **`checkIns`**, append-only (a new decision is a new record; deleting one is an undo): `effectiveFrom` (day);
  `kind` (`initial|adaptive|static|manual|goalChange`); `goal` (`lose|maintain|gain|track`); `targets` `{energyKcal,
  proteinG, fatG, carbsG, fiberG}`; `tdee` (`{estimateKcal, sdKcal, source}` or null); `inputs` (loose object with
  `ruleVersion` and the numbers used, for "why this number"); `note`. The targets for a day come from the last live
  check-in with `effectiveFrom ≤ day`, ordered by `(effectiveFrom, hlc, id)`.
- **`targets`** (singleton): `mode` (`adaptive|static|manual|off`); `goal` (`lose|maintain|gain|track`);
  `ratePctPerWeek`; `goalWeight` (Measure or null); `macros` `{preset: balanced|highProtein|lowCarb|keto|custom,
  custom: {proteinGPerKg, fatPct}|null, leanMassMode}` (`lowFat` was removed; `custom` bounds are `0.8–4` g/kg and
  `20–80` %, exported as `CUSTOM_MACRO_LIMITS` in `core/nutrition/macros.ts` and verified against the B1 schema by a
  contract test); `staticExercise` (`palIncludesExercise|addBack50`); `manual` (targets object or null);
  `checkInWeekday` (0–6); `trainingDayShift` `{enabled, pct}` (`pct` 0–50); `waterMl` (number or null);
  `belowFloorAck` (boolean).
- **`settings`** (singleton):
  - `profile` `{equationSex: female|male|neither|null, birthYearMonth: 'YYYY-MM'|null, heightCm|null,
    activityPal|null, lifeStage: none|pregnancyT1|pregnancyT2|pregnancyT3|lactation0to6|lactation7to12}`;
  - `units` `{mass: kg|lb, length: cm|in, volume: ml|floz, energy: kcal|kj}`;
  - `diary` `{mode: sections|timeline, sections: [{id, name, startsAt: 'HH:MM'}], showRemaining, microsShown:
    string[], waterPresets: Measure[]}`;
  - `training` `{effort: rir|rpe|off, autoStartRest, wakeLock, haptics, sound, weekStart: 0|1, readinessPrompt:
    boolean}` (`readinessPrompt` defaults to `false`);
  - `restDefaults` `{heavyCompound, compound, isolation, highRep}` in seconds;
  - `equipment` `{bars: [{id, name, weight: Measure}], plates: [{weight: Measure, pairs}], collars: Measure|null,
    dumbbells: Measure[]}`;
  - `gyms` `{activeId: Uuid, list: GymProfile[]}` (1–`GYMS_MAX` [5] profiles with unique ids, `activeId` in `list`;
    `GymProfile = {id, name: 1..GYM_NAME_MAX [40], equipment: GymEquipment[], apparatus: Apparatus[]}` with unique
    items in both lists; one merge unit added without a `v` bump, defaulting to one `'Gym'` profile with
    `DEFAULT_GYM_ID` = `'00000000-0000-4000-8000-000000000301'` and all equipment and apparatus; UI presets
    `GYM_PRESETS` / `GYM_PRESET_IDS` [`fullGym`, `homeGym`, `dumbbellsBench`, `bodyweight`] are never stored;
    `settings.equipment` stays shared across gyms in v1, and concurrent `gyms` edits behave per K27);
  - `freshnessResets` (`Record<string, EpochMs>`, slug keys matching `/^[a-z][a-z0-9-]{0,31}$/`, at most
    `FRESHNESS_RESETS_MAX` = 64 entries, default `{}`, one merge unit per K15);
  - `wellbeing` `{numbersLight}`; `privacy` `{offLookups: ask|allow|deny}`;
  - `onboardingCompletedAt` and `recoveryKitCheckedAt` (epoch ms or null).

**Training**
- **`workouts`**: `day` and `startedAt` (`g:placement`); `status` (`active|completed|discarded`) and `endedAt` (or
  null) (`g:lifecycle`); `name`; `routineId`, `programId` and `programDayIndex` (`g:source`, where `programId` and
  `programDayIndex` [0..`PROGRAM_DAY_INDEX_MAX` = 100,000] are both `null` or both set); `isDeload`; `notes`;
  `readiness` (1–5 or null); `bodyweight` (Measure or null); `exercises`, up to `WORKOUT_EXERCISES_MAX` = 40 of
  `{key, exerciseId, supersetGroup: string|null, restSec: number|null, notes (≤ 500), target: {sets: PlannedSet[]
  (≤ 20 snapshot), suggestion: {load: Measure|null, reps: number|null, reason}|null}}`, where `Suggestion.reason` is
  one code of 1–`SUGGESTION_REASON_MAX` (32) characters matching `/^[a-z][A-Za-z0-9]{0,31}$/` (unknown codes are
  valid); `gymAdapt` (`{gymId: Uuid, swappedKeys: Uuid[], leftOutKeys: Uuid[]} | null`, default `null`, its own merge
  unit, unique and disjoint key lists with combined length ≤ `ROUTINE_EXERCISES_MAX` = 30). `key` is a slot id (UUID),
  so one exercise can appear twice in a workout.
- **`sets`**: `workoutId`; `exerciseKey`; `exerciseId`; `order` (float; an insert takes the midpoint of its
  neighbours); `kind` (`warmup|working|drop|failure`); `weight` (Measure or null; negative means assistance); `reps`,
  `rir`, `rpe`, `durationSec` (each number or null); `distance` (Measure or null); `side` (`left|right|null`);
  `completedAt` (epoch ms or null); `pain` (boolean); `note`. A set record is created on its first edit or completion;
  untouched planned sets are never stored.
- **`routines`**: `name`; `folder`; `notes`; `archived`; `exercises`, up to `ROUTINE_EXERCISES_MAX` = 30 of `{key,
  exerciseId, supersetGroup, restSec, notes (≤ SLOT_NOTE_MAX = 500), sets, progression}`. `sets` holds up to
  `PLANNED_SETS_MAX` = 20 `PlannedSet` rows of `{kind, reps: {min, max}|null, load: Measure|null, rir: number|null,
  durationSec: number|null, distance: Measure(m|km|mi)|null}`, and `progression` is `{rule: double|linear|rpe|none,
  increment: Measure|null}`.
- **`programs`**: `name`; `templateId` (`ppl6|upperLower4|fullBody3|531|gzclp|null`); `routineIds` (≤
  `PROGRAM_ROUTINES_MAX` = 14); `schedule` (`{type: 'weekdays', days: number[]}` or `{type: 'rotation'}`); `startDay`;
  `deloadEveryWeeks` (or null); `active`; `endedDay` (or null); `schemeState` (loose per-template state, such as 5/3/1
  training maxes, GZCLP stages, `skippedDays?: Day[]`, `rotationCursor?: number`, `deloadDismissedUntil?: Day` and
  `hiddenGymNotices?: Uuid[]`).
- **`customExercises`**: `name`; `aliases`; `equipment`; `loadType`; `trackingMode`
  (`weightReps|reps|time|distanceTime|weightTime`); `muscles` `{primary, secondary}`; `unilateral`; `increment`
  (Measure or null); `bodyweightFraction` (0–1); `restClass` (`heavyCompound|compound|isolation|highRep`); `archived`.
  Custom exercises are not scored in the v1 Strength Score.
- **`exercisePrefs`**, logical key `exerciseId`: `restSec`; `increment`; `progressionPaused` and `pausedReason`
  (`pain|manual|null`, in write group `g:pause`, with `!progressionPaused => pausedReason === null`); `barId`; `notes`.
- Progression misses (stalls) are derived from sets, never stored. If two workouts are `active` at once (two devices),
  the logger offers to finish or discard one.

### 4.10 Logical keys
`dayStatus` (key `day`) and `exercisePrefs` (key `exerciseId`) allow one live record per key, but two offline devices
can each create one. After every pull and import, `dedupeLogicalKeys(table, records, options?)` in
`core/sync/logical-keys.ts` upcasts every record, folds duplicate entries sharing an `id` with `merge`, skips any key
group containing a `v > current` record, and dedupes the rest deterministically:
- Among the live records sharing a key, the one with the max `hlc` wins; a tie goes to the larger id.
- The winner absorbs each loser's units through `merge` (the loser's id is rewritten first; absorbed units keep their
  HLCs). The losers are deleted with a normal stamp. Both writes go through the write path and the outbox.

Deterministic ids, such as a hash of the day, were rejected: they would leak dates to the server.

### 4.11 Record and protocol size limits
All record-size, collection and wire bounds are exported from `@castiron/core/schema` or `@castiron/core/sync`:

| Constant | Value | Defining module | Notes |
|---|---|---|---|
| `MAX_RECORD_BYTES` | `40,960` | `core/schema/common.ts` | Canonical UTF-8 JSON bytes per synced record, envelope included |
| `NAME_MAX` | `200` | `core/schema/common.ts` | NFC-normalized, trimmed name strings |
| `NOTE_MAX` | `2,000` | `core/schema/common.ts` | Record-level notes |
| `SLOT_NOTE_MAX` | `500` | `core/schema/tables/slots.ts` | Exercise-slot `notes` on `workouts` and `routines` |
| `PORTIONS_MAX` / `PORTION_LABEL_MAX` | `20` / `100` | `core/schema/common.ts` | Portions per food/snapshot; label characters |
| `WORKOUT_EXERCISES_MAX` | `40` | `core/schema/tables/workouts.ts` | Exercise slots per workout (realistic 12 × 6 workout with 32-char reason, 30-key `gymAdapt` and 500-char slot notes is `20,548` B ≈ 20.5 kB; at 12 / 20 / 30 / 40 slots with 200-char slot notes, at most `20 / 11 / 6 / 4` planned sets fit within `MAX_RECORD_BYTES`, B1d) |
| `ROUTINE_EXERCISES_MAX` | `30` | `core/schema/tables/routines.ts` | Exercise slots per routine (also caps `workouts.gymAdapt` combined keys) |
| `PLANNED_SETS_MAX` | `20` | `core/schema/tables/slots.ts` | `PlannedSet` items per workout or routine slot |
| `SUGGESTION_REASON_MAX` | `32` | `core/schema/tables/workouts.ts` | `Suggestion.reason` code (`[a-z][A-Za-z0-9]{0,31}`) |
| `PROGRAM_DAY_INDEX_MAX` | `100,000` | `core/schema/tables/workouts.ts` | `workouts.programId` and `programDayIndex` are both `null` or both set |
| `PROGRAM_ROUTINES_MAX` | `14` | `core/schema/tables/programs.ts` | `programs.routineIds` length |
| `RECIPE_INGREDIENTS_MAX` | `50` | `core/schema/tables/recipes.ts` | `recipes.ingredients` length |
| `SAVED_MEAL_ITEMS_MAX` | `30` | `core/schema/tables/savedMeals.ts` | `savedMeals.items` length |
| `G_PER_ML_MAX` | `5` | `core/schema/tables/customFoods.ts` | Upper bound on `customFoods.gPerMl` (`> 0`) |
| `FRESHNESS_RESETS_MAX` | `64` | `core/schema/tables/settings.ts` | `settings.freshnessResets` entries |
| `GYMS_MAX` / `GYM_NAME_MAX` | `5` / `40` | `core/schema/tables/settings.ts` | `settings.gyms.list` count; gym profile name length |
| `DEVICE_NAME_MAX` | `100` | `core/sync/protocol.ts` | `1–100` code points after NFC + trim, no C0/C1 control characters |
| `LIMITS.maxChanges` | `200` | `core/sync/protocol.ts` | Max changes per `POST /api/sync/push` batch |
| `LIMITS.maxBodyBytes` | `1,048,576` | `core/sync/protocol.ts` | 1 MiB raw HTTP body limit on `/api/*` |
| `LIMITS.maxBlobBytes` / `LIMITS.maxBlobChars` | `65,536` / `87,382` | `core/sync/protocol.ts` | 64 KiB ciphertext per record (87,382 unpadded base64url chars) |
| `LIMITS.pullLimit` / `LIMITS.pullPageBytes` | `500` / `2,097,152` | `core/sync/protocol.ts` | Max rows and blob-text bytes per pull page (and push conflict-blob budget) |

- **Feature write-size rule:** before every write that grows a record, features check the schema bounds and
  `canonicalByteLength` (for routines, also `worstCaseWorkoutBytes`; B6a adds `worstCaseWorkoutBytes`), disable the
  growing action and explain why, and never fail a write on size.
- **Client 413 handling (`B4b.md` follow-up 10):** before sending a push batch, the sync engine checks
  `pushLimitError(changes)`; any single record whose encrypted blob exceeds `LIMITS.maxBlobChars` is held locally with
  `needsAttention` and a Diagnostics entry (never retried in a loop), while a multi-record `413` drops `pendingBatch`
  and halves the batch size down to 1.

## 5. Local database
B4a implements this section in `apps/web/src/db/`, except `db/keys.ts`, which B4b owns (§10). Features read and write
only through the `db/` public API (`db/index.ts`); feature-specific queries live in `features/<area>/data.ts` and use
that API.

### 5.1 Dexie schema, version 1
`db/schema.ts` declares version 1. A shipped Dexie version is never edited: a record-shape change goes through `v` and
an upcaster (§4.7); a new index goes through a new Dexie version.

Synced stores:

| Store | Indexes |
|---|---|
| `diaryEntries` | `id, day, [day+loggedAt], foodKey, group.id` |
| `customFoods` | `id, barcode` |
| `recipes`, `savedMeals` | `id` |
| `waterLogs`, `dayStatus` | `id, day` |
| `bodyMetrics` | `id, day, [kind+loggedAt]` |
| `checkIns` | `id, effectiveFrom` |
| `targets`, `settings` | `id` |
| `workouts` | `id, day, startedAt, status, programId` |
| `sets` | `id, workoutId, exerciseId, [exerciseId+completedAt]` (sets with a null `completedAt` are not in that index) |
| `routines`, `programs`, `customExercises` | `id` |
| `exercisePrefs` | `id, exerciseId` |

Local-only stores (never synced):

| Store | Indexes | Contents |
|---|---|---|
| `outbox` | `id, queuedAt` | `{id, table, rev, queuedAt}`: one row per record with unpushed changes |
| `recordSeq` | `id` | `{id, table, seq}`: the server seq this device last saw for each record |
| `syncState` | `key` | `identity` `{userId, username, dekGen, deviceName, signedIn}`, `cursor`, `pendingBatch` (`{batchId, userId, dekGen, changes}`), `status`, `firstSyncPending`, `fullResync` |
| `keys` | `id` | `{id: 'dek', userId, dekGen, key, storedAt}`; `key` is a non-extractable `CryptoKey` (`db/keys.ts`, owned by B4b) |
| `meta` | `key` | `nodeId`, `clock`, `tableVersions`, `catalog`, `restTimer`, `housekeepingAt`, `storagePersisted`, `lastAppVersion`, and one `training.dismissedOrders.<workoutId>` row per workout (a typed template-literal key in `MetaValues`: `Record<slotKey, number[]>`, the suggested set rows the user deleted; device-local, never synced; the finish, discard and delete actions clear it, housekeeping sweeps the rows of workouts that no longer exist, §5.4) |
| `catalogFoods` | `key` | CatalogFood (§11) |
| `catalogExercises` | `id` | CatalogExercise (§11) |
| `foodCache` | `key, lastUsedAt, gtin` | `{key, gtin, food, fetchedAt, lastUsedAt}` for UPC-shard and OFF foods; LRU of 5,000 |
| `photos` | `id, day, takenAt` | `{id, day, takenAt, pose: front\|side\|back\|other, blob, thumb, width, height}` (photos never sync, ADR-0004) |
| `derived` | `key` | `{key, calcVersion, inputs: Record<table, version>, value, computedAt}` (§6) |
| `foreign` | `id` | `{id, seq, deleted, blob: Uint8Array, error, receivedAt, appVersion}`: pulled rows this client can't read yet |
| `diagnostics` | `++seq, at` | `{seq, at, level, area, code, data}`, a ring of 500 (§17) |

There are no HLC indexes. Repositories filter tombstones in JavaScript, and derived data checks staleness with
`meta.tableVersions`, a counter per table bumped by every write transaction.

### 5.2 Write path (`db/write.ts`)
API: `put(table, next)`, `remove(table, id)`, `restore(table, id)`, `putMany(ops)`, `upsertByKey(table, key, patch)`
(logical-key tables), and `putMerged(table, record, {enqueue}?)` (plus batch `putMergedMany`; used by sync, import and
dedupe to store an already-merged record without stamping). Each call runs **one read-write transaction** over the
touched tables plus `outbox`, `meta` and `syncState`, with no non-IndexedDB `await` inside (no fetch, crypto or
timers):
1. Read the previous record, `meta.clock` and `meta.nodeId`.
2. `stamp` (§4.5); write the new clock.
3. Zod-parse the result and check `MAX_RECORD_BYTES`; a failure aborts the transaction.
4. Put the record and bump `meta.tableVersions[table]`.
5. If `syncState.identity` exists, upsert the outbox row: `rev` + 1, keeping the existing `queuedAt`.

`putMerged(table, record, {enqueue}?)` parses `record` (accepting `v > current` raw records), compares its
`canonicalJson` against the stored row, and writes nothing (no put, no clock change, no `tableVersions` bump, no
`castiron-data` message, no outbox row) when equal. When changed, it advances `meta.clock` via `recv(clock, record.hlc,
now)`, puts the record and bumps `meta.tableVersions[table]`. With `enqueue: true` (import and logical-key dedupe
only; pull and push-conflict apply omit it), it rejects records over `MAX_RECORD_BYTES` and upserts the outbox when
`syncState.identity` exists — including `v > current` records, whose outbox rows wait until the app updates (§4.7).

After commit, post `{type: 'dirty'}` on `castiron-sync` (when the outbox changed) and `{type: 'tables', tables}` on
`castiron-data`. Deletes show an Undo toast that calls `restore`.

### 5.3 Account transitions
Every account transition below except re-signing in with the same `userId` and `dekGen` clears `syncState.pendingBatch`
(§7.3).

| Transition | Local effect |
|---|---|
| Create account | Keys and registration (§10). Store `identity`, clear `pendingBatch`, enqueue every synced record (tombstones younger than 90 days included), push |
| Sign in with local data, choose **Merge** | Set `firstSyncPending`, clear `pendingBatch`, and pull everything first. Remote singletons replace local ones (their outbox rows are dropped). If the account already has `targets`, local `checkIns` are hard-deleted so the account's targets history wins. Then enqueue every local record without a `recordSeq` |
| Sign in, choose **Use the account's data** | Wipe the synced stores, `outbox`, `recordSeq`, `derived`, `foreign` and `pendingBatch`, ask whether to keep local photos, then pull |
| Sign in again as the same user with the same `dekGen` | Keep everything and resume from the cursor |
| Different user, or `dekGen` changed (account reset elsewhere) | Clear `pendingBatch`. Ask: merge this device's data into the account (clear `recordSeq`, `cursor` and `foreign`, then the Merge flow) or discard it |
| Reset account on this device | Server wipes records and increments `dek_gen` (§9.5); clear `pendingBatch`, `recordSeq`, `cursor` and `foreign`, store the new DEK and `dekGen`, then re-enqueue every local synced record |
| Sign out, keep data | Clear `keys` and `pendingBatch` and call the crypto worker's `forget()`. Keep `identity` (with `signedIn: false`), the cursor, `recordSeq` and the outbox, and keep enqueueing writes, so the next sign-in pushes them |
| Sign out, remove data | Delete the whole database (including photos, `foodCache`, `derived`, `diagnostics` and `keys`), every registered `castiron.*` device key (`lib/storage.ts`, including the data epoch `castiron.dataEpoch`), and every `upc-*` Cache Storage cache (keeping the Workbox precache so the app still loads offline). In every open tab, remove the `castiron.*` sessionStorage keys (`SESSION_KEYS` in `lib/storage.ts`: the navigation stack `castiron.navStack.v1`, with page titles, focus marks and page state; the onboarding draft `castiron.onboarding.draft`; the sign-out mark `castiron.signOutIntent`; and the tab's epoch copy `castiron.dataEpoch.tab`) and their in-memory copies (the stack in `app/navStack.ts`; an open onboarding starts over on its first step). A tab restored from the back/forward cache, discarded or away from the app drops them at its next load or restore, because its epoch copy no longer matches. The next start creates a new `nodeId` and a new data epoch |

### 5.4 Housekeeping
Daily, at idle, in one tab (Web Lock `castiron-housekeeping`):
- Hard-delete tombstones whose `deleted` unit HLC is more than 90 days old and that have no outbox row; drop their
  `recordSeq` rows.
- Trim `foodCache` to 5,000 rows by `lastUsedAt` and `diagnostics` to 500.
- After an app version change, retry the `foreign` rows through the pull apply step (`setForeignRetry`, registered by
  B4b when the sync engine starts via `app/boot.ts`'s optional `startSync` hook; §3.2, §7.2).
- Delete the `training.dismissedOrders.<workoutId>` `meta` rows whose workout is missing or deleted (for example
  deleted on another device).
- Write `meta.housekeepingAt`.

### 5.5 Export and import
B4a implements the data functions (`db/transfer.ts`); B8 builds the screens (DP-1–3).
- **JSON export:** `{format: 'castiron-export', version: 1, exportedAt, app: {version}, tables: {<table>: records}}`,
  where B4b reads the version `boot()` already receives and B8 switches to `__APP_VERSION__` (root `package.json`),
  envelopes included so an import can merge, tombstones excluded. File `castiron-export-YYYY-MM-DD.json`.
- **Import (`importData`):** never throws for bad input — files exceeding `IMPORT_MAX_CHARS` (`100,000,000`) or
  failing top-level shape checks return an `ImportErrorCode` report (`'tooLarge'`, `'notJson'`, `'notExport'`,
  `'unsupportedVersion'`, `'badTables'`). Per record, invalid schemas, records exceeding `MAX_RECORD_BYTES`,
  cross-table duplicate IDs (within the file or against another local synced table, live or tombstoned) and
  logical-key records whose merged winner would exceed `MAX_RECORD_BYTES` (`ImportFailure.message` constant
  `IMPORT_KEY_TOO_LARGE`) write nothing and are listed in `report.failed` (capped at `1,000` entries, with all
  counted in `failedTotal`), while valid records merge by id in transactions of 500 via `putMergedMany(..., {enqueue:
  true, mergeStored: true, onInvalid: 'skip'})` with no new stamps. Logical keys are deduped afterwards and never end
  with two live rows. A record from a newer client (`v > current`) is size-checked and stored raw, and its outbox row
  waits until the app updates (§4.7). Importing the same valid file twice changes nothing.
- **CSV exports:** `sets.csv`, `diary.csv`, `body.csv` with ISO dates, the user's display units and spreadsheet
  formula-injection prefixing (`'` before leading `=`, `+`, `-`, `@`, tab or CR).
- **Photos:** a separate ZIP export built with `fflate`, or a STORE zip (`ZipPassThrough` in `fflate`) for already
  compressed photos (B8).

## 6. Derived data and caches
Derived values are recomputed on each device and never synced (principle 5).
- `db/derived.ts` exports `getDerived(key, inputTables, calcVersion, compute)`. It returns the stored value when
  `calcVersion` and the input tables' `meta.tableVersions` match; otherwise it computes, stores and returns.
- `useDerived(…)` is **stale-while-revalidate**: it renders the stored value at once, then recomputes at idle
  (`requestIdleCallback`, with a `setTimeout` fallback) when it is stale.
- A catalog load bumps `catalogExercises` in `meta.tableVersions`, so every value with that input recomputes once
  with no user write. Computes that join the history with the catalog read their whole history tables through
  `listAllVersioned(table)` (`db/versionedRead.ts`), which keeps a table's rows for 60 s keyed by (database handle,
  the table's version, read before the rows): that recompute joins the new catalog with the kept rows in memory, and
  a change to live rows bumps the version and makes the next compute read again. Purging tombstones leaves the
  version unchanged because the live list already excludes them. Wipes and database deletion clear the cache.
  Per-exercise
  values read only that exercise's rows by index and key (`readExerciseStats(id)`: sets by
  `[exerciseId+completedAt]`, its catalog or custom row, the workouts of its sets by id).
- Every algorithm change bumps its `calcVersion`. The math lives in `packages/core` (B1b); the cache only stores
  results.

| Key | Inputs | Value | Owner (consumers) |
|---|---|---|---|
| `nutritionDaily` | `diaryEntries`, `dayStatus`, `waterLogs` | per day: totals, entry count, water, completeness (28 prior logged days) | B4a (B5a, B7a1, B7b, B7c) |
| `foodUsage` | `diaryEntries` | per FoodKey: count, `lastUsedAt`, hour-of-day histogram over 90 days (Recent, Frequent, search boosts) | B5a |
| `exerciseStats` | `sets`, `workouts`, `bodyMetrics`, `customExercises`, `catalogExercises` | per exercise: best e1RM, PRs (weight, reps at weight, e1RM, volume), last session | B6a (B7b) |
| `weightTrend` | `bodyMetrics` | daily trend-weight series (science.md) | B7a2 (B7b, B7c) |
| `tdee` | `nutritionDaily` inputs, `bodyMetrics`, `checkIns`, `targets`, `settings` | adaptive TDEE estimate and SD | B7c (B7b) |
| `strengthHistory` | `sets`, `workouts`, `settings`, `bodyMetrics`, `exercisePrefs`, `customExercises`, `catalogExercises` | weekly Strength Score and per-anchor scores | B7b |
| `weeklyVolume` | `sets`, `workouts`, `customExercises`, `catalogExercises`, `settings` | hard sets per muscle per week, freshness | B7b |

Computed on demand and not cached: the logger's Previous column (through the `[exerciseId+completedAt]` index),
progression suggestions, deload fatigue signals (B6b-2), whether a check-in is due, the low-intake prompt (WB-5) and
the maintenance-break prompt (TG-7).

## 7. Sync engine
B4b implements this section in `apps/web/src/sync/`. It runs only while `syncState.identity.signedIn` is true and the
DEK is in `keys`.

### 7.1 Roles and triggers
- **Leader only.** The tab holding the Web Lock `castiron-sync` syncs. `navigator.locks.request` waits for the lock
  and holds it for the tab's lifetime, so a new leader takes over when the leader closes or crashes (ADR-0007). An
  in-memory mutex stops overlapping runs inside the leader.
- Other tabs post `dirty` on `castiron-sync` after their writes; the leader posts `status`.
- **A run** is: pull every page, then push (at most 5 rounds).
- **Triggers:** start-up, a local write (debounced 2 s), `online`, `visibilitychange` to `visible`, every 5 minutes
  while visible (amending ADR-0003 §12), sign-in and "Sync now", plus a best-effort push on `visibilitychange` to
  `hidden` and `pagehide` (§7.5).

### 7.2 Pull
1. `GET /api/sync/pull?since=<cursor>` (with `&mode=full` on every page during a full resync, §7.4). Each `200` page
   returns `{changes, nextSeq, hasMore, dekGen, minValidSeq}`; if `dekGen !== identity.dekGen`, apply nothing and
   enter `needsAttention` (§5.3).
2. Decrypt the page in the crypto worker, **outside** any transaction. Each change becomes `{table, record}` or an
   error. The decrypted record is authoritative; the wire `deleted` flag is only a purge hint (ADR-0005 §6).
3. Apply the page in **one** transaction over the synced stores, `outbox`, `recordSeq`, `syncState`, `meta` and
   `foreign`. For each change, in seq order:
   - Skip it if `recordSeq[id] ≥ seq` (our own push coming back).
   - Undecryptable, unknown table or invalid record: upsert it into `foreign` and continue.
   - Otherwise upcast and parse `remote` (with `applyDefaults`), compute `merged = local ? merge(table, local,
     remote) : remote`, `putMerged(table, merged)` (without `enqueue`, advancing `clock` via `recv`), and set
     `recordSeq[id] = seq`.
   - Compare `canonicalJson(merged)` against the parsed `remote`: if equal, delete any outbox row (the server already
     has everything); if different and there is no outbox row, add one so the server converges too.
   - Store the page's `nextSeq` verbatim as `cursor` (on the final page `!hasMore`, `nextSeq = max(lastSeq ?? since,
     users.seq)`, which can exceed every returned `seq`).
4. Dedupe logical keys in the touched tables (§4.10).
5. Repeat while `hasMore`.

### 7.3 Push
Each round:
1. If `syncState.pendingBatch` exists and its `userId` and `dekGen` match `identity`, resend it unchanged (same
   `batchId`); if either mismatches, drop `pendingBatch` and build a fresh batch with a new `batchId`.
2. Otherwise build a batch from outbox rows in `queuedAt` order: at most 200 changes and about 900 KiB of body. Each
   change takes the current record, `baseSeq = recordSeq[id]` (0 if none) and the outbox `rev`. Records with a `v`
   newer than this client are skipped (§4.7). Encrypt in the crypto worker, check `pushLimitError` (holding any single
   record over `LIMITS.maxBlobChars` locally with `needsAttention`, §4.11), then **persist
   `pendingBatch = {batchId, userId, dekGen, changes: [{id, baseSeq, deleted, blob, rev}]}` before sending**.
3. `POST /api/sync/push` (without `userId` or `rev`).
4. Decrypt every conflict's `current` blob, outside any transaction (replayed responses also carry current conflict
   rows).
5. Apply the results in one transaction, then clear `pendingBatch` in it:
   - `ok`: set `recordSeq[id] = Math.max(recordSeq[id] ?? 0, seq)`; delete the outbox row if its `rev` still equals
     the pushed `rev`.
   - `conflict` with `current`: `putMerged(table, merge(table, local, current))` (without `enqueue`) and set
     `recordSeq[id] = Math.max(recordSeq[id] ?? 0, current.seq)`. Delete the outbox row only if the merged record
     canonically equals the parsed `current` and `rev` is unchanged; otherwise the next round pushes the merged record
     against the new base.
   - `conflict` with `current: null` (the server has no such record, for example a purged tombstone): set
     `recordSeq[id] = 0` and keep the outbox row.
   - `conflict` with `{refetch: true}` (conflicts exceeded the 2 MiB response budget): keep the outbox row and
     `recordSeq`, finish this push round, and run a pull before the next push round.
6. Stop when the outbox is empty, after 5 rounds, or on an error.

### 7.4 Errors and backoff

| Response | Action |
|---|---|
| Network error, 5xx | Keep `pendingBatch`; retry with backoff from 2 s doubling to 5 min, ±20% jitter. Status `offline` or `retrying` |
| 429 | As above, waiting at least `Retry-After` |
| 401 | Status `signedOut` (session expired or revoked, including by an account reset). Keep the outbox; the shell offers sign-in |
| 403 `forbidden` | Non-retryable `needsAttention` error surfaced in sync status and Diagnostics (`originCheck` or `hostCheck` mismatch); never loop |
| 409 `stale_key` | Clear `pendingBatch`; `needsAttention`: the account was reset on another device (§5.3) |
| 410 on pull (`purged` or `cursorAhead`) | Call `GET /api/auth/session`. A changed `dekGen` means a reset: `needsAttention`. Otherwise run a full resync |
| 413 | Drop `pendingBatch` (the server applied nothing) and rebuild at half the count down to 1. A single change over `LIMITS.maxBlobChars` is held locally → `needsAttention` (§4.11) |
| 422 `batch_id_reused` | Drop `pendingBatch`, rebuild with a new `batchId`, log it |
| 426 | `updateRequired`: no syncing until the app updates |
| 507 | `needsAttention` ("Your sync storage is full"); pulls continue |

**Full resync:** persist `syncState.fullResync` (and clear `pendingBatch`), set `cursor = 0`, and pull every page with
`mode=full` until `!hasMore`, tracking seen ids in memory (if interrupted while `fullResync` is set, restart from
`since = 0` with `mode=full`). Once `!hasMore`, in one transaction handle each local record with `recordSeq > 0` that
wasn't seen — hard-delete tombstones (and drop their `recordSeq`), set `recordSeq = 0` and add an outbox row on live
records — and clear `fullResync`.

### 7.5 Leaving the page
On `pagehide`, if a `pendingBatch` exists and its body is ≤ 60 KiB, resend it with `fetch(…, {keepalive: true})` (the
keepalive body limit is 64 KiB; no new batch is encrypted inside `pagehide`). On `visibilitychange` to `hidden`,
resend an existing `pendingBatch` ≤ 60 KiB with `keepalive: true`, or start one best-effort push round when no
`pendingBatch` exists and the outbox has rows. The next start resends `pendingBatch`, and `batchId` idempotency makes
a double send harmless.

### 7.6 Status
`useSyncStatus()` in `sync/index.ts` returns `{state, pending, lastSyncAt, message}`. `state` is one of `localOnly`,
`signedOut`, `syncing`, `upToDate`, `offline`, `retrying`, `needsAttention` or `updateRequired`; `pending` is the
outbox row count. The leader persists it in `syncState.status` and broadcasts it, so every tab shows the same thing
(TD-3).

### 7.7 Invariants (tested in §14)
1. **No acknowledged write is lost.** An outbox row is deleted only when the server holds a version that includes it:
   an `ok` for the same `rev`, or a merge equal to the server's copy.
2. **Convergence.** When all devices have synced and nobody writes, every device holds identical records (canonical
   JSON).
3. **Idempotency.** Replaying a push with the same `batchId`, or re-applying a pull page, changes nothing.
4. **Monotonic clock.** `meta.clock` never decreases.
5. **Atomic cursor.** The cursor advances in the transaction that applies its page.

## 8. Wire protocol
B3 owns `packages/core/src/sync/protocol.ts`: the Zod schemas of every request and response below, shared by server
and client.

### 8.1 Conventions
- Same origin as the app, under `/api`. Every `/api` response sets `Cache-Control: no-store`. Bodies are JSON with
  `Content-Type: application/json`; missing or wrong `Content-Type` on a body route returns `400 bad_request` before
  the stream is read (there is no `415` code). Binary values are unpadded base64url; times are epoch ms; `DeviceName`
  is `1–100` code points after NFC + trim with no C0/C1 control characters (`DEVICE_NAME_MAX` = 100).
- Every `/api` request on a matched route except `GET /api/health` sends `X-Castiron-Protocol: 1` and
  `X-Castiron-Client: <semver>`. A missing header, another protocol or a client below `MIN_CLIENT_VERSION` gets **426**
  `{error: {code: 'update_required', message}, minClientVersion}`.
- `kdf` is pinned to `V1_KDF` = `{alg: 'argon2id', v: 19, m: 65536, t: 3, p: 1}` (memory in KiB); `salt` is 16 bytes;
  `WrappedDek` is 60 bytes (80 base64url chars).
- Errors are `{error: {code, message}}`. `message` is for logs and diagnostics; the client maps `code` to its own copy.

| Code | HTTP | When |
|---|---|---|
| `bad_request` | 400 | Wrong/missing `Content-Type`, invalid JSON, schema failure, duplicate ids in one push, malformed blob header or blob header `dekGen !== body.dekGen` |
| `unauthorized` | 401 | No valid session, or wrong credentials (one uniform response) |
| `forbidden` | 403 | `originCheck` (`Origin` / `Sec-Fetch-Site`) or Node `hostCheck` failed |
| `signup_closed` | 403 | `ALLOW_SIGNUP` is off or `MAX_USERS` is reached |
| `not_found` | 404 | Unknown `/api` route (including bare `/api`), unsupported method on an `/api` route, or unknown session id |
| `username_taken` | 409 | Register with an existing username |
| `stale_key` | 409 | `body.dekGen` in the push differs from `users.dek_gen` |
| `gone` | 410 | `0 < since < min_valid_seq` (without `mode=full`) or `since > users.seq`; body is `{error, minValidSeq, reason: 'purged' \| 'cursorAhead'}` |
| `payload_too_large` | 413 | Body over 1 MiB, over 200 changes, or a blob over `LIMITS.maxBlobChars` (87,382 chars / 64 KiB) |
| `batch_id_reused` | 422 | Known `batchId` with a different request hash |
| `update_required` | 426 | See above |
| `rate_limited` | 429 | With `Retry-After` in seconds |
| `quota_exceeded` | 507 | The user's stored bytes exceed `QUOTA_BYTES` and the push adds bytes |
| `server_error` | 500 | Anything else; details only in server logs |

**Error precedence in two layers** (`apps/server/src/app.ts:92`, `pipeline.ts`):
1. **Pipeline (before any handler):** `404` route/method matcher (`GET /api/health` skips the rest) → Node `hostCheck`
   (`403`) → `426` client-version/protocol gate → `bodyRules`: media-type check (`400`, from headers before reading
   the stream) then 1 MiB body cap (`413`, from `Content-Length` here, or while the handler streams the body) →
   `originCheck` CSRF rule (`403 forbidden`).
2. **Handler:** authorization (`401`, before `readJson`) → JSON, schema and blob-header framing (`400`) → count and
   blob limits (`413`, `pushLimitError`) → stored-batch hash (`422`) → stale key (`409`, re-checking user and session
   at a fresh `now` so `401` precedes `409`) → quota (`507`) → `200` with per-record conflicts. Clients treat `401` as
   session expiry wherever it appears and never rely on `401`, `403` or `413` precedence.

### 8.2 Endpoints
"Session" means the `__Host-sid` cookie (`sid` on HTTP loopback in `ENVIRONMENT=development`; ADR-0005 §5). Every
query is scoped by the session's user id.

| Endpoint | Auth | Request → response |
|---|---|---|
| `GET /api/health` | none | → `{ok, version, protocol, minClientVersion, limits: {maxChanges: 200, maxBodyBytes: 1048576, maxBlobBytes: 65536, pullLimit: 500}}` (`maxBlobChars` and `pullPageBytes` are `LIMITS` constants in `packages/core/src/sync/protocol.ts` that clients import; §4.11) |
| `POST /api/auth/prelogin` | none | `{username}` → `{salt, kdf}`. Unknown users get the deterministic fake salt (ADR-0005 §3) |
| `POST /api/auth/register` | none | `{username, salt, kdf, authKey, recoveryAuthKey, wrappedDekPw, wrappedDekRec, deviceName}` → `{userId, dekGen: 1}` + cookie. The server generates `userId` |
| `POST /api/auth/login` | none | `{username, authKey, deviceName}` → `{userId, wrappedDekPw, dekGen}` + cookie (new session id) |
| `POST /api/auth/logout` | session | → `{ok: true}`; revokes this session and clears the cookie |
| `GET /api/auth/session` | session | → `{userId, username, dekGen, sessionId}` |
| `POST /api/auth/recover/start` | none | `{username, recoveryAuthKey}` → `{userId, wrappedDekRec, dekGen, token}`; the token is single-use, valid 10 min |
| `POST /api/auth/recover/finish` | token | `{token, salt, kdf, authKey, wrappedDekPw, recoveryAuthKey, wrappedDekRec, deviceName}` → `{userId, dekGen}` + cookie; revokes every other session |
| `GET /api/account` | session | → `{username, createdAt, bytesUsed, quotaBytes, recordCount}` |
| `GET /api/account/keys` | session | → `{salt, kdf, wrappedDekPw, dekGen}` (re-unlock after a passphrase change on another device) |
| `POST /api/account/passphrase` | session | `{oldAuthKey, salt, kdf, authKey, wrappedDekPw}` → `{ok: true}`; revokes the other sessions |
| `POST /api/account/recovery-kit` | session | `{authKey, recoveryAuthKey, wrappedDekRec}` → `{ok: true}` (`authKey` proves the passphrase) |
| `POST /api/account/reset` | session | `{confirm: 'RESET <username>', salt, kdf, authKey, wrappedDekPw, recoveryAuthKey, wrappedDekRec}` (all new material) → `{dekGen}`. Wipes records, increments `seq = seq + 1` and sets `min_valid_seq = seq + 1`, increments `dek_gen`, revokes the other sessions (§9.5) |
| `DELETE /api/account` | session | `{authKey}` → `{ok: true}`; hard-deletes the user (`DELETE … RETURNING`), records and sessions, clears the cookie |
| `GET /api/account/sessions` | session | → `{sessions: [{id, deviceName, createdAt, lastUsedAt, current}]}` |
| `DELETE /api/account/sessions/:id` | session | → `{ok: true}` |
| `GET /api/sync/pull?since=<seq>[&mode=full]` | session | → `{changes: [{id, seq, deleted, blob}], nextSeq, hasMore, dekGen, minValidSeq}`. At most 500 rows and 2 MiB of blob text per page, always returning at least one row when any match. `nextSeq` is the last returned `seq` while `hasMore` is true, and `max(lastSeq ?? since, users.seq)` when `hasMore` is false |
| `POST /api/sync/push` | session | `{batchId, dekGen, changes: [{id, baseSeq, deleted, blob}]}` → `{results: [{id, status: 'ok', seq} \| {id, status: 'conflict', current: {seq, deleted, blob} \| null} \| {id, status: 'conflict', refetch: true}]}`, in request order |

Push rules: ids must be unique within a batch. A blob is at most `LIMITS.maxBlobChars` = 87,382 base64url characters
(64 KiB decoded); its 5-byte header must carry version `0x01` and `body.dekGen` (else `400 bad_request`), and
`body.dekGen` must equal `users.dek_gen` (else `409 stale_key`). On the client, `MAX_RECORD_BYTES` = 40,960 plaintext
bytes of canonical JSON (§4.1, §4.11).

Open Food Facts is called directly from the client; the CSP already allows it (`Access-Control-Allow-Origin: *`
verified in S2), so v1 has no proxy endpoint. If B5b-1's real-device test shows that Safari refuses the direct call,
B5b-1 and B3 add ADR-0006's `GET /api/off/product/:code` (forwards with an app User-Agent, caches nothing,
rate-limited per user) and record it here.

## 9. Server
B3 implements this section in `apps/server/`. The same Hono app runs on Cloudflare Workers + D1 (`src/worker.ts`) and
on Node + `node:sqlite` (`src/node.ts`); only the `Db` adapter differs (ADR-0004).

### 9.1 Request pipeline
1. `securityHeaders()` (B0) on every response.
2. **Static assets and SPA routing parity (`apps/server/src/spa.ts`):** `apps/server/wrangler.jsonc:31-32` sets
   `"not_found_handling": "none"` and `"run_worker_first": ["/api", "/api/*"]`. On Workers, Static Assets serves
   existing files with `_headers` and hands misses to the Worker; the Worker and the Node entry (`static.ts`) share
   `spa.ts` and route by the same decoded, dot-segment-free `staticPath`. A malformed percent-escape or NUL byte is a
   plain `no-store` `400`; an existing `…/index.html` redirects with `307` to its directory; a missing file under
   `/data` (such as an unbuilt shard) or `/assets` is a plain `no-store` `404`, never HTML `200`. The one accepted
   difference: an encoded name for an existing file (`/%64ata/manifest.json`) is a `307` to the canonical path on
   Workers and served directly on Node (K12).
3. **For `/api/*`, in order (`app.ts`, `pipeline.ts`):** `Cache-Control: no-store` → `404` route/method matcher (the
   bare `/api` root returns JSON `404`; `GET /api/health` skips the gates below) → Node `hostCheck` (`403` when `Host`
   differs from `ORIGIN`) → `426` protocol/client-version gate (§8.1) → `bodyRules`: JSON `Content-Type` check (`400`,
   before reading the stream) and 1 MiB body limit (`413`) → Origin check on every non-`GET`/`HEAD` request (`Origin`
   equals `ORIGIN`, or `Sec-Fetch-Site: same-origin` when `Origin` is absent; the server's own `originCheck`, not Hono
   `csrf()`) → session loader (`requireSession`) → rate limits → route handler with Zod validation.
4. Errors become `{error: {code, message}}`; anything unexpected is a 500 `server_error` plus one log line.

**Sessions** (ADR-0005 §5): the cookie token is 32 random bytes, stored as `SHA-256(token)`. The session loader
updates `last_used_at` and slides `expires_at = min(now + 60 days, absolute_expires_at)` at most once an hour,
re-sending the cookie then. Login, registration and recovery always create a new session row.

### 9.2 Schema (`migrations/0001_init.sql`)
Binary values are stored as **base64url TEXT**, which avoids BLOB conversion cost in D1. Foreign keys are on (D1
enforces them; the Node adapter sets the pragma, B0).

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,                 -- UUIDv4, generated by the server
  username TEXT NOT NULL UNIQUE,       -- normalized by core/text/username.ts
  salt TEXT NOT NULL,
  kdf TEXT NOT NULL,                   -- JSON
  auth_hash TEXT NOT NULL,             -- HMAC-SHA256(PEPPER, authKey)
  recovery_hash TEXT NOT NULL,         -- HMAC-SHA256(PEPPER, recoveryAuthKey)
  wrapped_dek_pw TEXT NOT NULL,        -- client wrap, then WRAP_KEY layer (AAD userId|pw)
  wrapped_dek_rec TEXT NOT NULL,       -- client wrap, then WRAP_KEY layer (AAD userId|rec)
  dek_gen INTEGER NOT NULL DEFAULT 1,
  seq INTEGER NOT NULL DEFAULT 0,
  min_valid_seq INTEGER NOT NULL DEFAULT 0,
  bytes_used INTEGER NOT NULL DEFAULT 0,
  bytes_checked_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  deleted INTEGER NOT NULL,
  blob TEXT NOT NULL,
  size INTEGER NOT NULL,               -- length of blob
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE UNIQUE INDEX records_user_seq ON records(user_id, seq);
CREATE INDEX records_tombstones ON records(deleted, updated_at) WHERE deleted = 1;
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  absolute_expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expires ON sessions(expires_at);
CREATE TABLE push_batches (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,          -- SHA-256 of the canonical request body
  result TEXT NOT NULL,                -- JSON {hi, n, applied: [[id, seq], ...]}
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, batch_id)
);
CREATE INDEX push_batches_created ON push_batches(created_at);
CREATE TABLE recovery_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE rate_limits (
  key TEXT NOT NULL,                   -- e.g. 'ip:' || HMAC(PEPPER, ip); never a raw IP or username
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);
```

### 9.3 Push
All SQL in `apps/server` uses dense positional `?1..?N` binds (D1 does not support named `:param` binds, and the Node
adapter enforces dense `?1..?N` numbering).

**Before the write batch (`snapshot`, one read `db.batch()` at a fresh `now`):**
1. Validate `PushRequest` (`400`), each blob's 5-byte header (`0x01` and `body.dekGen`, else `400`), and
   `pushLimitError` (`413`). Compute `requestHash` = SHA-256 of canonical `{batchId, dekGen, changes}`.
2. In one `db.batch()`, read the user row, verify the session is still valid at `now` (else `401`), look up
   `push_batches (user_id, batch_id)` and fetch `REPLAY_CONFLICTS`. If `push_batches` matches `requestHash`, rebuild
   the response from `result` (`parseStored` accepts `applied` as either a parsed JSON array or a JSON-encoded string
   from `json_group_array`) and current conflict rows; a different `requestHash` → `422 batch_id_reused`.
3. Check `users.dek_gen === body.dekGen` (else `409 stale_key`). If `bytes_used` already exceeds `QUOTA_BYTES` and the
   batch adds bytes, return `507 quota_exceeded` (a soft quota).

**One write `db.batch()`** (a single transaction; it counts as one D1 query). Every statement carries an atomic guard
checking `users.dek_gen = ?2` and `sessionValid(userId, sessionId, now)` at a fresh `now` (the pseudo-binds `:u`,
`:dekGen`, `:sid`, `:now`, `:meta`, `:n` below denote dense `?1..?N` positional parameters):

```sql
-- S0: reserve n sequence numbers and account for the bytes of the changes that will apply
UPDATE users SET
  seq = seq + :n,
  bytes_used = bytes_used + COALESCE((
    SELECT SUM(json_extract(c.value, '$[2]') - COALESCE(r.size, 0))
    FROM json_each(:meta) c
    LEFT JOIN records r ON r.user_id = :u AND r.id = json_extract(c.value, '$[0]')
    WHERE (json_extract(c.value, '$[1]') = 0 AND r.id IS NULL)
       OR (json_extract(c.value, '$[1]') > 0 AND r.seq = json_extract(c.value, '$[1]'))
  ), 0),
  updated_at = :now
WHERE id = :u AND dek_gen = :dekGen
  AND EXISTS (SELECT 1 FROM sessions WHERE id = :sid AND user_id = :u AND expires_at > :now)
RETURNING seq;

-- S1..Sn: change i (0-based) gets seq = hi - k with k = n - 1 - i; it applies only if the guard and baseSeq match
INSERT INTO records (user_id, id, seq, deleted, blob, size, updated_at)
SELECT :u, :id, u.seq - :k, :deleted, :blob, :size, :now
FROM users u
WHERE u.id = :u AND u.dek_gen = :dekGen
  AND EXISTS (SELECT 1 FROM sessions WHERE id = :sid AND user_id = :u AND expires_at > :now)
  AND (:base = 0 OR EXISTS (SELECT 1 FROM records WHERE user_id = :u AND id = :id AND seq = :base))
ON CONFLICT (user_id, id) DO UPDATE SET
  seq = excluded.seq, deleted = excluded.deleted, blob = excluded.blob,
  size = excluded.size, updated_at = excluded.updated_at
WHERE records.seq = :base;

-- Last: record the outcome for idempotent replays (followed by FRESH_CONFLICTS SELECT in the same batch)
INSERT INTO push_batches (user_id, batch_id, request_hash, result, created_at)
SELECT :u, :batchId, :hash,
  json_object('hi', u.seq, 'n', :n, 'applied',
    (SELECT json_group_array(json_array(r.id, r.seq)) FROM records r
     WHERE r.user_id = :u AND r.seq > u.seq - :n AND r.seq <= u.seq)),
  :now
FROM users u
WHERE u.id = :u AND u.dek_gen = :dekGen
  AND EXISTS (SELECT 1 FROM sessions WHERE id = :sid AND user_id = :u AND expires_at > :now);
```

**After the batch:** if `S0` matched 0 rows (concurrent session revocation, user delete or key reset), the server
re-checks the user and session at a fresh `now` and returns **`401` before `409 stale_key`**. Otherwise changes listed
in `applied` are `ok` with their `seq`, and unapplied ids take their current rows from `FRESH_CONFLICTS` (`null` if
absent), capped at `LIMITS.pullPageBytes` (2 MiB) of conflict blobs before remaining conflicts become `{id, status:
'conflict', refetch: true}`. Skipped seqs leave harmless gaps. If the `push_batches` insert hits its primary key (two
identical batches raced), the batch rolls back and the server answers as a replay. A change with `baseSeq = 0` for an
existing record never applies, because no row has `seq = 0`. Clients treat `401` as session expiry wherever it appears
and never rely on `401`, `403` or `413` precedence.

### 9.4 Pull
In one guarded `db.batch()` at a fresh `now` (`PULL_USER` verifying the session, plus `PULL_ROWS`):
- If `since > users.seq`, return `410 gone` with `{minValidSeq, reason: 'cursorAhead'}`.
- If `0 < since < users.min_valid_seq` and `mode !== 'full'`, return `410 gone` with `{minValidSeq, reason:
  'purged'}`. A pull from `0` or with `mode=full` bypasses `min_valid_seq`.
- `PULL_ROWS` scans `LIMIT 501` metadata rows `(id, seq, deleted, size)` ordered by `seq` before joining `blob`,
  accumulating rows until `LIMITS.pullLimit` (500 rows) or `LIMITS.pullPageBytes` (2 MiB of blob text), always
  returning at least one row when any match. `hasMore` is true if any row was held back; `nextSeq` is the last
  returned `seq` while `hasMore` is true, and `max(lastSeq ?? since, users.seq)` when `hasMore` is false.
- Writes are serialized (D1 and SQLite have one writer) and a push is one transaction, so a reader never sees seq
  `N + 1` committed without `N`.

### 9.5 Account operations
- **Reset** (one guarded batch): delete the user's records and push batches; set new key material, `dek_gen = dek_gen
  + 1`, `seq = seq + 1`, `min_valid_seq = seq + 1` (so every other device's cursor is invalid, even when no records
  were pushed since the previous reset), `bytes_used = 0`; delete the other sessions. The client then clears its
  `pendingBatch`, cursor, `recordSeq` and `foreign` and re-uploads (§5.3).
- **Delete:** check `authKey` (counted under the username lockout), then run `DELETE FROM users WHERE id = ?1 AND …
  RETURNING id` in a guarded batch (returning `401` if no row was deleted); foreign keys cascade, and the cookie is
  cleared.
- **Passphrase change, recovery finish and recovery-kit rotation:** check the old secret (`authKey`, counted under the
  username lockout) or single-use recovery token, swap the material and revoke sessions (`passphrase`: other sessions;
  `recover/finish`: every session, then create the new one) in one guarded batch.

### 9.6 Rate limits
- Auth limits live in `rate_limits`, using fixed windows:
  `INSERT … ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1 RETURNING count`.
  - `ip:<hmac>`: 10 requests per 60 s per IP (IPv6 per `/64`; IPv4-mapped IPv6 treated as IPv4) across prelogin,
    login, register and recovery start.
  - `user:<hmac>`: 10 failed attempts per 15 min across `login`, `recover/start` (unknown usernames count identically,
    A2) and authenticated `authKey` checks on `passphrase`, `recovery-kit` and `DELETE /api/account` (A3). Each
    further lockout of the same username within 24 h doubles the wait (`15 min × 2^(k−1)`: 15 min, 30 min, **capped at
    1 h**), tracked atomically under `lock:<hmac>`.
  - The IP comes from `CF-Connecting-IP` on Workers. On Node it is the socket address, unless that peer is listed in
    `TRUSTED_PROXIES` (exact IPs, comma-separated); then `X-Forwarded-For` is walked right to left past the trusted
    proxies. The server refuses to start if the retired `TRUST_PROXY` is set.
- Sync: 120 requests per minute per user, counted in memory per isolate or process. This is best effort; D1 writes
  are too scarce to count every sync request.

### 9.7 Daily job
Workers: a Cron Trigger once a day. Node: 60 s after start, then every 24 h. Each run, within the platform limits:
1. For users with tombstones older than 90 days (at most 20,000 tombstones per run): delete them, raise
   `min_valid_seq` to the highest purged seq, and subtract their bytes.
2. Delete push batches older than 7 days, expired sessions and recovery tokens, and rate-limit rows older than a day.
3. Recompute `bytes_used` exactly for up to 20 users, the least recently checked first (`bytes_checked_at`), to
   correct drift.

### 9.8 Configuration
| Variable | Default | Notes |
|---|---|---|
| `PEPPER` | required | 32 random bytes, unpadded base64url (43 chars); secret |
| `WRAP_KEY` | required | 32 random bytes, unpadded base64url (43 chars); secret |
| `ORIGIN` | required | e.g. `https://castiron.<account>.workers.dev` |
| `ENVIRONMENT` | `production` | `development` allows the plain `sid` cookie on HTTP loopback (`localhost`, `127.0.0.1`, `[::1]`) |
| `ALLOW_SIGNUP` | `true` | |
| `MAX_USERS` | `500` | sign-ups stop at this count (ADR-0004) |
| `QUOTA_BYTES` | `52428800` | 50 MiB per user, soft |
| `SYNC_RATE_PER_MIN` | `120` | |
| `MIN_CLIENT_VERSION` | `MIN_CLIENT_VERSION` constant in `core/sync/protocol.ts` (`0.1.0`) | Raised only by breaking schema or protocol changes (§4.7), never by an ordinary deploy. The variable can raise it, never lower it |
| `DB_PATH`, `PORT`, `HOST`, `STATIC_DIR`, `TRUSTED_PROXIES`, `BACKUP_DIR`, `BACKUP_KEEP` | B0 / B3 / B3b defaults (`TRUSTED_PROXIES` unset: trust no proxy; `BACKUP_KEEP` = `7`, `0` = off) | Node only |

`npm run dev:secrets` writes a gitignored `.dev.vars` (used by `wrangler dev`, preserving non-inherited Windows user
ACEs on reruns); Node reads the same file with `--env-file-if-exists`. Logs are JSON lines of auth events and errors
only, without bodies, IPs or usernames.

## 10. Crypto worker
B4b implements `apps/web/src/db/keys.ts`, `apps/web/src/workers/crypto.worker.ts` and its typed client
`sync/crypto-client.ts` (comlink). Raw key material never leaves the worker; the main thread sees only request bodies,
blobs, and the recovery key to display.

| Function | Does |
|---|---|
| `generatePassphrase()` | 6 words from the EFF large list (`/data/words.*.json`, verified via `/data/manifest.json`), uniform by rejection sampling, joined with single spaces |
| `checkPassphrase(passphrase, username)` | 15–128 characters after NFKC, not in the blocklist (`/data/blocklist.*.json`), doesn't contain the username, not one repeated character → `{ok, reason}` |
| `prepareSignup(username, passphrase)` | salt, Argon2id, HKDF, a new DEK, a recovery key, both wraps → `{handle, body, recoveryKey}` |
| `commitSignup(handle, userId)` | store the DEK (non-extractable) with `userId` and `dekGen: 1` |
| `deriveLogin(passphrase, salt, kdf)` | → `{handle, authKey}` |
| `completeLogin(handle, userId, wrappedDekPw, dekGen)` | unwrap the DEK as non-extractable and store it |
| `prepareRecovery(recoveryKeyInput)` | normalize the kit, derive → `{handle, recoveryAuthKey}` |
| `completeRecovery(handle, wrappedDekRec, newPassphrase)` | unwrap an extractable DEK, new salt and keys, a new recovery key, re-wrap → `{body, recoveryKey}` |
| `commitRecovery(handle, userId, dekGen)` | store the DEK |
| `preparePassphraseChange(oldPassphrase, newPassphrase, keys)` | → body for `/api/account/passphrase` |
| `prepareKitRotation(passphrase, keys)` | → `{body, recoveryKey}` for `/api/account/recovery-kit` |
| `prepareReset(newPassphrase)`, `commitReset(handle, dekGen)` | new DEK, passphrase material and kit for `/api/account/reset` |
| `encryptBatch(userId, dekGen, items)` | `[{id, table, record}]` → `[{id, blob}]` (ADR-0005 §6) |
| `decryptBatch(userId, items)` | `[{id, blob}]` → `[{id, table, record} \| {id, error}]` |
| `benchmarkKdf()` | runs one `V1_KDF` Argon2id derivation and returns elapsed ms (Diagnostics / K5 check) |
| `forget()` | drop pending material and cached keys |

- **Argon2id:** hash-wasm `argon2id` pinned to `V1_KDF` (`memorySize 65536`, `iterations 3`, `parallelism 1`,
  `hashLength 32`, `outputType 'binary'`; `protocol.ts:171-190`). The passphrase is NFKC-normalized and otherwise used
  as typed (single spaces separate generated words because the EFF list contains 4 hyphenated words).
- **HKDF-SHA-256** with an empty salt and the ADR-0005 info strings: `castiron/auth/v1` (32-byte `authKey`) and
  `castiron/kek/v1` (AES-GCM-256 KEK); for the kit, `castiron/recovery-auth/v1` and `castiron/recovery-kek/v1`.
- **Recovery key:** 30 Crockford base32 symbols from `crypto.getRandomValues` (displayed as 6 groups of 5). The
  canonical form is the 30 uppercase symbols; input is normalized (uppercase; spaces and hyphens removed; `I`/`L` →
  `1`, `O` → `0`). The HKDF input key material is the UTF-8 of the canonical string.
- **DEK:** generated extractable only to wrap it twice (`iv12 ‖ AES-GCM(kek, rawDek)` = 60 bytes, 80 base64url chars),
  then re-imported non-extractable and stored in `keys` through `db/keys.ts`.
- **Recorded auth trade-offs (`B3.md:285-288`, ADR-0005 amendment, K14):** under A3, a stolen session cookie lets an
  attacker fail `authKey` re-entry 10 times to trigger a 1 h username lockout without knowing the passphrase (accepted
  to cap online guessing if a cookie leaks); and a `recover/start` that races a concurrent `passphrase` change still
  succeeds at `recover/finish` (rotating both credentials and revoking all sessions), because `passphrase` leaves
  `recovery_hash` and `dek_gen` unchanged.
- Pending material behind a `handle` expires after 10 minutes.

## 11. Data pipeline
B2 implements this section in the `tools/data` workspace (created by B0) and in the core files it owns (§2.2):
`core/schema/catalog.ts`, `core/nutrition/gtin.ts` and `core/text/normalize.ts`. Scripts run with Node type
stripping (`node tools/data/src/<script>.ts`), like the server.

### 11.1 Scripts and rules

| Root script | Input | Output in `apps/web/public/data/` (gitignored) |
|---|---|---|
| `data:foods` | USDA FDC Foundation, SR Legacy and FNDDS (release 2026-10-29); `tools/data/aliases.csv` | `foods-generic.<hash>.json` |
| `data:upc` | USDA FDC Branded (same release) | `upc/<release>/<ddd>.json`, 1,000 shards |
| `data:exercises` | free-exercise-db `dist/exercises.json` at a pinned commit; `tools/data/curation/*.csv` | `exercises.<hash>.json` |
| `data:words` | EFF large wordlist, 7,776 words (CC BY 3.0 US) | `words.<hash>.json` |
| `data:blocklist` | SecLists common-password lists (MIT): entries of ≥ 15 characters after NFKC and lowercasing | `blocklist.<hash>.json` |
| `data:manifest` | the outputs above | `manifest.json` |
| `data:build` | runs all of the above in order | |
| `data:fixtures` | the full outputs | committed `tools/data/fixtures/` |
| `data:ensure` | runs before every web build: recovers an interrupted full-data swap if staged, does nothing if `manifest.json` exists, otherwise builds every output from the fixtures | |
| `data:check-dist` | `apps/web/public/data/` | deploy guard (§15): verifies `manifest.source === 'full'`, `shardCount === 1000`, every named bundle and shard exists, and no extra files remain |

- **Pinned inputs.** `tools/data/sources.json` lists every download: URL, SHA-256, licence and retrieval date.
  Downloads are cached in `tools/data/.cache/` (gitignored) and verified; a mismatch fails the script.
- **Crash-safe staging.** Builds stage outputs under `tools/data/.cache/staging/`, an interrupted full-data swap
  recovers from staging on the next run (`data:manifest` never labels fixture outputs as `full`), and
  `apps/web/public/data.*/` is gitignored.
- **Deterministic.** The same inputs give byte-identical outputs: keys sorted, arrays in a documented order, numbers
  rounded to 3 decimal places, no timestamps. `<hash>` is the first 12 hex digits of the file's SHA-256. A test builds
  the fixtures twice and compares the bytes.
- **Validated.** Every output is parsed with the `core/schema/catalog.ts` schemas before it is written.
- **Reports.** Each script writes `tools/data/reports/<script>.json` (committed, small): input counts, items dropped
  per reason, output sizes raw/gzip/Brotli, for UPC the shard size distribution (min, median, p95, max), and for
  exercises (B2b) two sections in `reports/exercises.json`: `substitutionPreview` (what `substituteFor` returns for
  each template exercise in five preset gyms) and `fallback` (how `rankSubstitutes` fares over the whole catalog per
  gym). Reports and fixture files are written through `canonicalPrettierJson`, so reruns give no diff.
- **Fixtures** are a strict subset of the full outputs (same keys, same content), chosen by
  `tools/data/fixtures/select.json`: about 200 foods covering every source and edge case, 3 UPC shards, every exercise
  id named in `SUBSTITUTION_CHAINS` or `TEMPLATE_EXERCISE_IDS` plus every anchor, tracking mode and load type (up to
  160 exercise ids, B2b; every `fx:cs-*` bodyweight substitute that a chain names is in the list too, B2c), the full
  word list and about 1,000 blocklist entries. `data:exercises` fails on a missing template or chain id, on an
  unreachable chain member (one whose requirements include the head's, so it can never be picked) and on an unresolved instruction-audit hit;
  `data:fixtures` fails on a fixture lacking a chain or template id or holding an unreachable member. Unit tests and
  E2E specs rely only on fixture items, so they pass on both the fixture build and the full build.
- **Licences.** B2 writes `docs/DATA_LICENSES.md` and `DATA_ATTRIBUTIONS` in `core/schema/catalog.ts` (each entry
  carries `licenseUrl` and `notice`, including `SECLISTS_MIT_NOTICE`; ADR-0006 §5).

### 11.2 Foods
- **Nutrient ids** (verified against the 2026-10-29 `nutrient.csv` in `docs/notes/B2.md`):
  - energy `1008` → `2047` → `2048` → `1062 ÷ 4.184` → `4P + 4C + 9F`, where the `4P + 4C + 9F` fallback applies
    **only when all three macros (`proteinG`, `carbsG`, `fatG`) are present** (ADR-0006 §1);
  - protein `1003`; fat `1004` (else `1085`); carbs `1005` (else `1050`); fiber `1079`; sugars `2000` (else `1063`);
    added sugars `1235`;
  - saturated fat `1258`; trans fat `1257`; cholesterol `1253`; sodium `1093`; potassium `1092`; calcium `1087`;
    iron `1089`; vitamin D `1114` (else IU `1110` ÷ 40); vitamin C `1162`; alcohol `1018`.
  - A nutrient USDA doesn't report is absent, never 0.
- **ETL plausibility drops (validated before deduplication; coordinator decision, B2 fix round 2):** drop foods
  without usable energy, with negative or non-finite values, or exceeding per-100 g bounds: `energyKcal ≤ 950`,
  `proteinG`, `carbsG`, `fatG`, `sugarsG` and `fiberG` each `≤ 105` g, `P + C + F ≤ 115` g, `sodiumMg ≤ 40,000` mg,
  scaled `×1.5` (`1,425` kcal) for `'ml'`-basis foods. Energy is never clamped.
- Deduplicate surviving rows on the normalized name (`core/text/normalize.ts`), preferring Foundation > SR Legacy >
  FNDDS.
- **Portions** come from `food_portion`: the label as USDA writes it (amount, unit, modifier), weight > 0, at most 20
  in USDA order (`RACC` and `undetermined` dropped); density `gPerMl` (`> 0` and `≤ 5`) is recorded on `'ml'`-basis
  foods (`null` on `'g'` foods).

```ts
type CatalogFood = {
  key: `usda:${number}`; fdcId: number; source: 'foundation' | 'sr' | 'fndds';
  name: string; aliases: string[]; category: string | null;       // category ≤ 100 chars
  basis: 'g' | 'ml'; gPerMl: number | null; nutrients: Nutrients; // per 100 g or per 100 ml
  portions: { label: string; amount: number }[];                  // amount in basis units
};
// file: { format: 1, release: '2026-10-29', count, foods: CatalogFood[] }, sorted by key
```

### 11.3 UPC shards
- `normalizeGtin(code, format?)` in `core/nutrition/gtin.ts` keeps digits only, expands UPC-E to UPC-A, left-pads
  EAN-8, UPC-A and EAN-13 to 14 digits and validates the check digit (`null` when invalid). Ambiguous **8-digit**
  codes without a format are read as **UPC-E first**, then EAN-8; **11-digit** codes (UPC-A missing check digit) are
  recovered via `computeGtinCheckDigit` when no exact 12–14-digit row holds that GTIN.
- **Restricted-circulation codes are dropped.** Core `restrictedCirculationClass(gtin14)` in
  `packages/core/src/nutrition/gtin.ts` (`'restricted_regional' | 'restricted_company' | 'reserved' | null`) is the
  single GS1 classifier: the ETL drops those codes, and B5b-1's `scanCodeClass` builds on it so a scanned restricted
  code gets a calm card and never fetches. UPC number system 9 is a normal product code.
- **Plausibility before dedupe:** rows are validated against the §11.2 plausibility bounds (per 100 g, `×1.5` per
  100 ml, no energy clamping) **before** deduplicating on GTIN (preferring latest `available_date`, then highest
  `fdcId`), so an older valid FDC row survives if a newer submission is corrupt. The ±25% macro-vs-label check is not
  dropped in the ETL: B5b-1's `shouldCheckLabel` runs `foodLabelPlausibility` (±25%) together with the same `950` /
  `1,425` kcal ceiling and shows "Check the label" (ADR-0006 §3).
- `UPC_SHARD_COUNT` is the literal `1000` in every build (`shardKey(gtin14) = gtin14.slice(10, 13)`), and `data:upc`
  writes all 1,000 shards (empty shards carry `items: {}`), so an HTTP `404` for a shard is a clean miss. Names and
  brands in all-caps become title case by a fixed rule; basis is `'ml'` when the serving unit is a volume.

```ts
type UpcFood = {
  name: string; brand: string | null; basis: 'g' | 'ml'; nutrients: Nutrients;   // per 100 basis units
  servingSize: number | null; servingUnit: 'g' | 'ml' | null; household: string | null;
  discontinued: boolean; fdcId: number;
};
// file: { format: 1, release, items: Record<gtin14, UpcFood> }, keys sorted
```

### 11.4 Exercises
- Start from free-exercise-db (Unlicense) at a pinned commit; ids become `fx:<id>`. Castiron additions (modern lifts and
  machines) get `fx:cs-<slug>` and live in `tools/data/curation/additions.csv`.
- `tools/data/curation/exercises.csv` sets or overrides, per id: name, aliases, equipment, load type, tracking mode,
  movement pattern, unilateral, anchor and `kx` (seeds in science.md §9, such as DB bench → bench 0.80), rest class,
  default increment (science.md §10), bodyweight fraction and rewritten instructions. Machines have no anchor in v1.
- In B2b (`docs/task-specs/B2b.md`), each catalog exercise carries `needs: Apparatus[]` in canonical `APPARATUS` order
  (default `[]`, no duplicates; the union of the rules in `NEEDS_RULES` and the rows of
  `tools/data/curation/needs.csv`, which replace the rule result for that id); the catalog `format` stays `1`.
- In B2c (`docs/task-specs/B2c.md`), a bar or dip-bar exercise that is done with body weight is `equipment:
  'bodyweight'` plus the matching `needs` (`pullUpBar`, `dipBars`), set by a partial row in `exercises.csv` where
  upstream calls it `other` (rings stay `other`). Weighted-bodyweight tracking (`loadType: 'bodyweight'`,
  `weightReps`, `bodyweightFraction: 1`) comes from a name heuristic, `WEIGHTED_BODYWEIGHT_NAME_HEURISTIC` in
  `tools/data/src/exercises.ts`, applied to the equipment after overrides; it matches pull-ups, chin-ups, chins and
  dips and skips bench dips, crunches and stretches, and a curated row always wins. Bodyweight substitutes for
  heads that otherwise have none are additions (`fx:cs-*`) appended to the end of the head's chain.
- Every catalog exercise must have at least one primary muscle and at least one instruction step. No images or videos
  (ADR-0006 §4).

```ts
type CatalogExercise = {
  id: string; name: string; aliases: string[];
  equipment: Equipment; needs: Apparatus[];             // canonical APPARATUS order, default [] (B2b)
  loadType: LoadType; trackingMode: TrackingMode; movementPattern: MovementPattern;
  primaryMuscles: Muscle[]; secondaryMuscles: Muscle[]; unilateral: boolean;
  anchor: Anchor | null; kx: number | null;             // both null, or both set
  restClass: RestClass; defaultIncrement: { kg: number; lb: number }; bodyweightFraction: number;  // 0–1
  instructions: string[]; level: 'beginner' | 'intermediate' | 'expert';
  mechanic: 'compound' | 'isolation' | null; force: 'push' | 'pull' | 'static' | null;
};
// file: { format: 1, source: { repo: 'yuhonas/free-exercise-db', commit }, count, exercises: CatalogExercise[] }
```

### 11.5 Words, blocklist and manifest
- `words`: `{format: 1, source, count: 7776, words: string[]}` in list order.
- `blocklist`: `{format: 1, source, count, entries: string[]}`, sorted and deduplicated, at most 200 KB Brotli. The
  crypto worker checks membership with binary search.
- `manifest.json`: `{format: 1, source: 'full' | 'fixtures', foods, exercises, words, blocklist, upc}`, where each
  bundle entry is `{url, sha256, count}` and `upc` is `{release, shardCount: 1000, baseUrl: '/data/upc/<release>/'}`.
  The catalog loader (§3.2) and `db/keys.ts` (§10) verify each bundle's SHA-256 before loading it.

## 12. Service worker
B4a owns `src/sw.ts`, `db/dataRoutes.ts` and the `VitePWA` options (`workbox-expiration` is a runtime dependency in
`apps/web/package.json`). B8 owns the update UX in `app/pwa.ts`, whose hooks B0 created.
- **HTTP `Cache-Control` for `/data/*` (`apps/web/public/_headers`):** content-hashed `/data/*` bundles and
  `/data/upc/<release>/*` shards carry `Cache-Control: public, max-age=31536000, immutable`; `/data/manifest.json`
  overrides that rule (`! Cache-Control`) with `Cache-Control: no-cache` so updates are detected immediately.
- **Precache** (`precacheAndRoute(self.__WB_MANIFEST)`): the app shell
  (`**/*.{js,css,html,ico,png,svg,webmanifest,wasm}`) plus `data/*.json` (the manifest and the four hashed
  `foods-generic`, `exercises`, `words` and `blocklist` bundles), with `globIgnores: ['data/upc/**']` and
  `maximumFileSizeToCacheInBytes` set to 8 MiB because the raw foods bundle exceeds Workbox's 2 MiB default.
  - Precaching ties each data release to an app release. A new worker activates only once its bundles are
    downloaded, and the app can load them from the cache offline (ADR-0006 §1).
- **zxing:** B5b-1 imports `zxing_reader.wasm` with Vite `?url` (hashed, so the `wasm` glob precaches it) and passes
  it to `prepareZXingModule({overrides: {locateFile: () => wasmUrl}, fireImmediately: true})` (`zxing-wasm` 3.1.8,
  replacing the deprecated `setZXingModuleOverrides`), because the CSP blocks the default CDN URL.
- **UPC shards:** `CacheFirst` for same-origin `/data/upc/<release>/<ddd>.json` (`isUpcShardPath`) in the cache
  `upc-<release>`, with `ExpirationPlugin({maxEntries: 200})`. Vite injects `manifest.upc.release` as
  `__UPC_RELEASE__`; on `activate`, `staleUpcCacheNames` deletes every `upc-*` cache other than `upc-<release>`.
- **Navigation:** a `NavigationRoute` to the precached `/index.html`, with a denylist of `/api/` and `/data/`.
- **Not handled:** `/api/*` and every cross-origin request (Open Food Facts). They are network-only and never cached.
- **Updates** (ADR-0001), prompt mode:
  - `registration.update()` runs at start, on `visibilitychange → visible` at most once an hour, and from Diagnostics.
  - When a new worker is waiting, `useUpdateAvailable()` shows "Update ready · Restart". `applyUpdate()` posts
    `SKIP_WAITING` and reloads on `controlling`.
  - During an active workout the shell suppresses the update toast (`useUpdateDeferral`, §3.4; B8 adds
    `useUpdateDeferral`), `applyUpdate()` does nothing, and the ActiveWorkoutBar subtext reads 'Update installs after
    your workout' (`useUpdateWaiting()` from U1f's `lib/updateStatus.ts`, components.md §4.6). Nothing reloads until
    the workout ends.
  - `clientsClaim()` matters only for the first install (B0).
- The service worker never opens the app's `castiron` database (Workbox's `ExpirationPlugin` keeps its own
  `workbox-expiration` metadata store) and handles no other requests. B9 adds a `push` handler.

## 13. Security and privacy
Build tasks implement these controls; Q2 verifies each one (§14).

**What leaves the device**

| Destination | What | When |
|---|---|---|
| Our server | Encrypted records; record ids, seqs, sizes, deleted flags and timestamps; username; salt, KDF parameters and wrapped keys; session device names | Only with an account |
| Our server | Requests for static files, including which UPC shard was fetched (3 digits of a barcode, 1 of 1,000) | Normal use |
| Our server, transiently | The IP address: rate limits store only `HMAC(PEPPER, ip)`, rows deleted within a day; IPs are never logged | Account actions |
| Open Food Facts | The barcode or search text, and the IP | Only after consent (`settings.privacy.offLookups`) |
| User's chosen AI assistant (`FD-11`, ADR-0008) | Only what the user explicitly shares or pastes outside Castiron: a device-re-encoded JPEG (long edge ≤ 2,048 px, EXIF and GPS stripped) and `ASK_AI_PROMPT`. Castiron itself makes zero network requests | Only when the user runs Ask your AI |
| Anyone else | Nothing: no analytics, telemetry, crash reporting, third-party fonts, CDNs or OFF images | Never |

**CSP and static `_headers` as built (`apps/web/public/_headers`):**
- `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'` with **no `unsafe-inline` and no `unsafe-eval`**.
- Zod 4 probes `new Function("")` when building object schemas unless `jitless` is enabled, so `packages/core` sets
  `z.config({ jitless: true })` once in `core/schema/zod.ts` (§2.1).
- React Aria's `usePress` injects an inline `<style>` unless a node with id `react-aria-pressable-style` exists:
  `apps/web/index.html` carries `<meta id="react-aria-pressable-style">` and the rule lives in `src/ui/styles.css`.
- The Playwright `cspGuard` auto fixture (`e2e/support/test.ts`) fails on any `securitypolicyviolation` on every route.
- In `_headers`, `/` gets `Cache-Control: no-cache` alongside `/index.html`, `/sw.js` and `/manifest.webmanifest`, so
  Workers Static Assets and the Node entry agree on root caching (`apps/server/test/routing.ts`, `"the root /"`).
- **Ask your AI privacy (`FD-11`, ADR-0008):** the photo is re-encoded on the device (EXIF and GPS dropped), held in
  memory only, and never stored, synced or uploaded; the flow makes no network request; the pasted answer is untrusted
  plain text and is dropped after saving; only the saved `diaryEntries` and the device key `castiron.askAi.noticeSeen`
  persist. CSP and `Permissions-Policy` are unchanged, and the assistant links open with `target="_blank"
  rel="noopener noreferrer"` and no query string.

**Threat model**

| Threat | Mitigation |
|---|---|
| Server database stolen | Ciphertext (plus plaintext usernames and session device names; §15 Backups). Guessing a passphrase also needs `WRAP_KEY` and `PEPPER` (Worker secrets) and costs one Argon2id (64 MiB, t = 3) per guess (ADR-0005) |
| Malicious server operator | Can't read or forge records: AES-GCM with AAD `castiron:rec:v1\|userId\|recordId\|dekGen` binds each blob to its user, id and key generation, so a swapped blob fails to decrypt and goes to `foreign`. It can replay old blobs (merge ignores older HLCs) or withhold data (availability only) |
| Malicious deploy of the app itself | The known limit of E2E on the web. Mitigated by open source, self-hosting, user-applied prompt-mode updates and a strict CSP |
| XSS | React escaping. No `dangerouslySetInnerHTML`, `eval`, `new Function`, `innerHTML`/`outerHTML` assignment, `insertAdjacentHTML` or `document.write` (lint-enforced in `eslint.config.js`). CSP `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'` with no inline scripts or styles. Remote and pasted text (OFF, USDA, AI reply) is rendered as plain text |
| CSRF | `__Host-sid` cookie with `SameSite=Strict`; the server's own `originCheck` (`Origin` equal to `ORIGIN`, or `Sec-Fetch-Site: same-origin` when `Origin` is absent; plus Node `hostCheck`) on every non-`GET`/`HEAD` `/api/*` request; JSON-only bodies |
| Account enumeration | Deterministic fake salt for unknown users; one uniform `unauthorized`; rate limits on prelogin and register |
| Online guessing | Per-IP (IPv6 per `/64`) and per-username limits with doubling lockouts capped at 1 h (§9.6) |
| Lost or stolen device | The OS protects data at rest (passcode, disk encryption). The DEK is a non-extractable `CryptoKey`. Sessions can be revoked from another device (AC-4) |
| Weak passphrase | 15–128 characters, blocklist, and a generated 6-word default (§10) |
| Supply chain | Lockfile with exact versions, `npm audit` in CI, `allowScripts` (esbuild and workerd only), no third-party code at runtime |

Rules for every task:
- Never log record contents, keys, passphrases, recovery keys, cookies, usernames or IPs.
- Never add a third-party origin to the CSP.
- Show every string from remote data as plain text.

## 14. Testing
- Test titles carry the PRD story id where one applies, for example `test('[TR-3] logs a set with one tap', …)`.
- Coverage gates (ADR-0002): `packages/core` ≥ 90% lines, `core/sync` ≥ 90% branches, `apps/web` ≥ 70% lines. B1 and
  B4a set the per-directory thresholds in the Vitest configs.

| Layer | Owner | What |
|---|---|---|
| Core domain math | B1b | Every worked example in science.md as a test vector (Mifflin, DOTS P(80) = 725.114, the 21-day TDEE vector landing on 2,725 kcal, e1RM and the RPE table, Strength Score 333 and 352, plate math, freshness 49/74/86%), plus property tests: monotonicity, no NaN, unit round-trips |
| Sync primitives | B1 | fast-check: merge is commutative, associative and idempotent; `merge(a, stamp(a, …)) = stamp(a, …)`; the HLC stays monotonic under any `now` sequence, including clocks that go backwards; a causal stamp beats a future-dated unit; canonical JSON is stable; every table schema round-trips; upcaster fixtures |
| Data pipeline | B2 | GTIN normalization (UPC-E expansion, check digits, EAN-8), the energy fallback chain, determinism (build twice, compare), the fixture-subset property, schema validation of every output |
| Server | B3 | One adapter conformance suite run on `node:sqlite` and on D1 (wrangler/Miniflare); `app.request()` tests for every endpoint and error code in §8; push edge cases (base mismatch, replay, a concurrent duplicate batch, 413, 507, stale key); auth (fake salt, lockouts, session sliding, revocation); the daily job |
| Web data layer | B4a | Dexie on `fake-indexeddb`: write-path atomicity and the outbox, `putMerged`, housekeeping, export/import idempotency, the catalog loader (hash mismatch, resuming a partial load), derived-cache staleness |
| Sync engine | B4b | A seeded simulation: 3 devices against an in-memory server with random edits, deletes, restores, offline periods, ±3-day clock skew, duplicated and dropped responses, and pagehide resends; asserts the §7.7 invariants once quiet. Plus crypto worker vectors (HKDF, wrap/unwrap, AAD mismatch) |
| UI | U1, B5a–B8 | Testing Library with `fake-indexeddb`; axe on each screen; keyboard paths |
| E2E | Q1; each feature task adds its journeys | Playwright on `desktop-chromium`, `iphone-webkit` and `desktop-webkit`: the PRD journeys, offline use (context offline after load), two-context sync against the local Node server, axe on every primary screen and open dialog; U1's auto fixture `cspGuard` (`e2e/support/test.ts`, extended by U1f) fails any test on a CSP violation, a `console.error` or an uncaught page error unless the test declares that error; Q1's `e2e/support/journey.ts` adds journey checks |
| Security | Q2 | Every §13 control and ADR-0005 checked against OWASP ASVS 5.0 L2: `*.security.test.ts` next to the code, `e2e/security/`, `docs/security/Q2-report.md` with a first-deploy checklist |
| Visual | Q3 | Screenshots of every main screen at 390×844 and 1440×900, dark theme only |
| Performance and accessibility | Q4 | §16 budgets (`perf:*`, `e2e/perf/`), the axe sweep, keyboard and reflow specs in `e2e/a11y/`, `docs/qa/Q4-report.md`, `docs/qa/iphone-checklist.md` |

## 15. Development, build and deploy

| Command | Does |
|---|---|
| `npm run dev` | Vite on 5173 (proxies `/api`) and `dev:server` on 8787 (B0) |
| `npm run dev:server` | Node server (`apps/server/src/node.ts`) on 8787 (B0) |
| `npm run dev:worker` | `wrangler dev --local` on 8787 with a local D1 (needs a build) (B0) |
| `npm run dev:secrets` | Writes a gitignored `apps/server/.dev.vars` with random `PEPPER` and `WRAP_KEY` (B3) |
| `npm run backup -w @castiron/server` | Runs one on-demand SQLite `VACUUM INTO` backup into `BACKUP_DIR` (B3b adds it) |
| `npm run data:build`, `data:ensure`, `data:check-dist` | §11 (`data:check-dist` guards full-data deploys) |
| `npm run ci` | format → lint → typecheck → coverage → build → e2e → audit (B0) |

- **Versions.** The root `package.json` version (`0.1.0`) is the app version (B4b reads the version `boot()` already
  receives; B8 switches to `__APP_VERSION__`), and the server reports its version in `/api/health`.
  `MIN_CLIENT_VERSION` (`0.1.0` in `core/sync/protocol.ts`, §9.8) gates `/api/*` against `X-Castiron-Client` and is
  raised only on breaking schema or protocol changes, never on ordinary deploys.
- **Production build and deploy guard:** `npm run data:build` (full data, about 485 MB of cached downloads), then
  `npm run build`, then `npm run data:check-dist` (`manifest.source === 'full'`, `shardCount === 1000`, every file it
  names present, and nothing else left in `apps/web/public/data/`). Every deploy path runs `data:check-dist` first, and
  L1's deploy guide documents it.
- **iPhone testing** needs HTTPS for the service worker and `crypto.subtle`. The options are mkcert with its root CA
  installed on the iPhone, Tailscale Serve, or a `workers.dev` preview (needs the user's Cloudflare login). This is a
  user decision (§19 #14). Until then, iPhone checks run on Playwright WebKit (`iphone-webkit`).
- **First deploy**, only with the user's explicit OK and their own Cloudflare login:
  1. `wrangler d1 create castiron`, then put the id in `wrangler.jsonc`.
  2. Generate `PEPPER` and `WRAP_KEY` locally and set them with `wrangler secret put`. The operator must keep an
     offline copy: losing `WRAP_KEY` makes every account unrecoverable.
  3. Add `ORIGIN` to `vars` in `wrangler.jsonc` (the server refuses to start without it), run `npm run data:check-dist`
     and `wrangler d1 migrations apply castiron --remote`, then `wrangler deploy`.
  4. Smoke test: `/api/health`, sign-up, sync between two browsers.
- **Self-hosting:** Node 26 runs `apps/server/src/node.ts` behind Caddy (automatic TLS), with the SQLite file
  backed up as below and the §9.8 variables in an env file. L1 writes the guide.
- **Backups:** Workers: D1 Time Travel plus a documented `wrangler d1 export`. Node: a nightly `VACUUM INTO` copy, 7
  kept by default (B3b; `BACKUP_DIR`, `BACKUP_KEEP`), or Litestream if the operator prefers. Records stay ciphertext,
  but a backup also holds plaintext usernames, device names, auth hashes and wrapped keys, so keep backup files
  private. Each user also has their own JSON export.

## 16. Performance budgets and accessibility
**Budgets** (ADR-0002, PRD §9 and FD-1, `docs/task-specs/Q4.md`):

| Budget | Measured by | Owner |
|---|---|---|
| Initial JS ≤ 200 KB gzip | `scripts/check-bundle.ts` after `npm run build`, in CI; it also fails when Zod or a table schema reaches the initial route (B4c, §2.1) | U1 creates; every task keeps it green |
| LCP < 2.0 s | Lighthouse on `/today`, production build: default mobile profile and the iPhone 15 Pro descriptor (4G), cold and warm | Q4 |
| Food search p95 < 50 ms per keystroke | Full-bundle benchmark: desktop-chromium in CI with fixtures; desktop-chromium and iphone-webkit for release (PRD FD-1) | B5a, Q4 |
| Today and diary queries p95 < 50 ms | Seeded heavy profile (2 years, ~15k diary entries, 20k sets): `e2e/db-perf.spec.ts` on desktop-chromium; all three projects for release | B4a (helpers), Q4 |
| Interactions p95 < 100 ms | Input to the frame that shows the result: tick a set, log a recent food, switch tabs, open Add Food, open the number pad (`perf:interactions`) | Q4 measures; a miss goes to the screen's feature task |
| Startup, no budget | Report-only (coordinator decision, 2026-12-06): median and p95 for cold and warm start (navigation start to Today showing data) on desktop-chromium and iphone-webkit; a finding with an owner task if warm-start p95 exceeds 1 s | Q4 |

**Accessibility** (WCAG 2.2 AA):
- React Aria components for every interactive control, visible focus, and targets of at least 44 × 44 px.
- Type in `rem` from `font: -apple-system-body` on iOS, so Dynamic Type works. Layouts reflow at 320 px width and at
  200% zoom.
- Honour `prefers-reduced-motion`, `prefers-contrast` and `forced-colors`. Contrast is at least 4.5:1 for text and
  3:1 for UI parts and chart lines. Colour is never the only signal.
- Charts (uPlot) always have a text summary and a data-table view.
- Live regions: the rest timer announces start, 10 s left and done (polite), never every second. Sync status changes
  are polite; errors are assertive.
- Forms: visible labels, inline errors tied with `aria-describedby`, and `inputMode="decimal"` for numbers.

## 17. Diagnostics
- `lib/log.ts` exports `log(level, area, code, data?)` and `setLogSink(...)` (`db/diagnostics.ts` registers the
  persistent `diagnostics` 500-row ring sink at boot, so `lib/` never imports `db/`). In development it also logs to
  the console. `data` holds only numbers, codes and ids; sensitive keys and free-form strings are redacted.
- Captured automatically: `window.onerror`, `unhandledrejection`, the React error boundary, worker `error` events, sync
  errors, service worker lifecycle events and the `persist()` result.
- `/diagnostics` (B8, PL-4) shows:
  - app version and build hash; service worker state and any waiting version;
  - storage estimate and `persisted`; Dexie version and row counts per store; catalog release and hashes;
  - sync status, cursor, outbox count, `pendingBatch` size, last error and the `needsAttention` reason;
  - `meta.clock` (with its trailing node segment truncated to 4 hex digits), the first 4 hex digits of the nodeId, the
    `foreign` count, and the last 100 log lines.
- Actions: Copy report, Sync now, Reload data bundles (`reloadCatalog`), Clear caches, Check for update, Retry
  unreadable records (`retryForeign`).
  - **Clear caches:** never deletes the Workbox precache (`workbox-precache-*`) while the service worker controls the
    page. It clears runtime caches (`upc-<release>`) and `foodCache` (`clearFoodCache()`). The precache changes only
    through a service-worker update, or an unregister followed by a reload.
- The report never includes record contents, keys, the passphrase, the recovery key, cookies or the username.

## 18. Build plan
Each task gets `docs/task-specs/<ID>.md` (shared rules in `_build-common.md` and `_feature-common.md`) and writes
`docs/notes/<ID>.md`. A model from a different family reviews each task's output before the coordinator merges it.

| Task | Scope | Depends on | Primary model / fallback |
|---|---|---|---|
| B0 | Monorepo scaffold, CI, headers, adapters | — | done (`7491783`) |
| C0 | Coordinator: `core/schema/common.ts` from §4.8, so wave 1 shares one set of types | B0 | coordinator |
| A1v | Independent review of this document against the ADRs, PRD and research | — | gemini-4-carbon-high / codex high |
| A1x | Architecture and ADR amendment pass from merged code, notes, reviews and specs | B1–B4a, U1, D2, S1, S2 | gemini-4-carbon-high / claude-opus-5-5-high |
| S1 | Draft feature specs `B7a1`, `B7a2`, `B7c`, `B8` and `_feature-common.md` | PRD, ARCH, D1 | claude-opus-5-5-high / gemini-4-carbon-high |
| S2 | Draft feature specs `B5b-1`, `B5b-2`, `B6b-1`, `B6b-2`, `B7b` | PRD, ARCH, D1 | gemini-4-carbon-high / claude-opus-5-5-high |
| D1 | Design system, information architecture and screen specs in `docs/design/` | PRD | gemini-4-neon-high / claude-sonnet-5-5-high |
| D2 | Dark-only theme with lavender accent, tokens, contrast gate, icons and mockups | D1, U1 | gemini-4-neon-high / claude-sonnet-5-5-high |
| B1 | Core schemas and sync primitives (§4) | C0 | claude-opus-5-5-high / codex high |
| B1b | Core domain math: nutrition, training, body, quick-add (science.md) | C0 | codex high / claude-opus-5-5-high |
| B1c | Text parser hardening (locales, FD-8, quick-add) and custom macro split (`CUSTOM_MACRO_LIMITS`) | B1b | gemini-4-carbon-high / claude-opus-5-5-high |
| B1d | Gym profiles, equipment-aware substitution and `gymAdapt` in core (PG-8) | B1, B1b | gemini-4-neon-high / claude-sonnet-5-5-high |
| B2 | Data pipeline (§11) | C0 | gemini-4-carbon-high / gemini-4-neon-high |
| B2b | Exercise catalog `needs` apparatus tags and substitution/fixture audit (PG-8) | B2, B1d | gemini-4-carbon-high / claude-opus-5-5-high |
| B3 | Server (§8–9) | B0 | claude-opus-5-5-high / codex high |
| B3b | Self-host Node backups: nightly off-thread `VACUUM INTO` and backup CLI | B3 | gemini-4-neon-high / claude-sonnet-5-5-high |
| U1 | Shell, design-system components, registry, Today, More, bundle check | D1 | gemini-4-neon-high / claude-sonnet-5-5-high |
| U1f | Shell follow-ups: optional command `keys`, Today notice tier (`order < 20`), `useUpdateWaiting` | U1, D2 | gemini-4-neon-high / claude-sonnet-5-5-high |
| B4a | Web data layer, `nutritionDaily`, catalog loader, service worker (§5, §6, §12) | B1, B1b, B2, U1 | claude-opus-5-5-high / gemini-4-carbon-high |
| B4b | Sync engine, crypto worker, `db/keys.ts`, account logic (§7, §10) | B4a, B3 | claude-opus-5-5-high / Claude via `--agent claude` |
| B5a | Food diary, `search.worker`, Quick Add, Multi-Add, water, Today nutrition card | U1, B4a, B1b, B1c, B2 | claude-opus-5-5-high / gemini-4-carbon-high |
| B5b-1 | Barcode scan (`barcode.worker`) and Open Food Facts lookups | B5a | claude-sonnet-5-5-high / gemini-4-neon-high |
| B5b-2 | Food library: custom foods, recipes, saved meals | B5a | claude-sonnet-5-5-high / gemini-4-neon-high |
| B5c | Ask your AI: meal photo share, prompt, paste and review (`FD-11`, ADR-0008) | B5a, D2, U1f | claude-sonnet-5-5-high / gemini-4-neon-high |
| B6a | Exercise library, workout logger, rest timer, gym state and swap sheet | U1, U1f, B4a, B1b, B1d | gemini-4-neon-high / claude-opus-5-5-high |
| B6b-1 | Routines, programs, schedule, onboarding program step, "Adapt for `<gym>`" | B6a, B7a1, B1d, B2b | gemini-4-neon-high / claude-sonnet-5-5-high |
| B6b-2 | Readiness check-in, deloads, routine template update, share card | B6b-1 | gemini-4-neon-high / claude-sonnet-5-5-high |
| B7a1 | Onboarding, targets (reads `nutritionDaily` from B4a), wellbeing, `lib/install.ts`, low-intake notice | U1, U1f, B4a, B1b, B1c, B2 | claude-sonnet-5-5-high / gemini-4-neon-high |
| B7a2 | Body metrics, `core/body/navy.ts`, weight trend and progress photos | U1, U1f, B4a, B1b, B2 | claude-sonnet-5-5-high / gemini-4-neon-high |
| B7b | Progress screens (Strength Score, volume, freshness, nutrition & body trends) | B5a, B6a, B7a1, B7a2 | claude-sonnet-5-5-high / gemini-4-neon-high |
| B7c | Weekly check-in flow and `tdee` derived cache | B7a1, B7a2, U1f, B1c | claude-sonnet-5-5-high / gemini-4-neon-high |
| B8 | Account, settings, data, about, diagnostics, install/update UX (`useActiveWorkout` from B6a) | U1, U1f, B4a, B4b, B6a, B7a1 | gemini-4-carbon-high / claude-sonnet-5-5-high |
| B9 | Web Push for the rest timer (Should) | B6a, B3 | chosen at dispatch |
| Q1 | E2E journeys across all features | B4b, B5a–B5c, B6a–B6b-2, B7a1–B7c, B8 | gemini-4-hydrogen-high |
| Q2 | Security review (§13) | B4b, B8 | gemini-4-carbon-high, verified by claude-opus-5-5-high |
| Q3 | UX review with screenshots | B4b, B5a–B5c, B6a–B6b-2, B7a1–B7c, B8 | chosen at dispatch |
| Q4 | Performance and accessibility (§16) | B4b, B5a–B5c, B6a–B6b-2, B7a1–B7c, B8 | gemini-4-carbon-high |
| L1 | User guide, self-hosting and deploy docs (`data:check-dist` in deploy pipeline) | Q1–Q4 | chosen at dispatch |

```mermaid
flowchart LR
  B0 --> C0
  C0 --> B1
  C0 --> B1b
  C0 --> B2
  B1b --> B1c
  B1 --> B1d
  B1b --> B1d
  B2 --> B2b
  B1d --> B2b
  B0 --> B3
  B3 --> B3b
  PRD --> D1
  D1 --> U1
  D1 --> D2
  U1 --> D2
  U1 --> U1f
  D2 --> U1f
  B1 --> B4a
  B1b --> B4a
  B2 --> B4a
  U1 --> B4a
  B4a --> B4b
  B3 --> B4b
  U1 --> B5a
  B4a --> B5a
  B1c --> B5a
  B2 --> B5a
  B5a --> B5b1["B5b-1"]
  B5a --> B5b2["B5b-2"]
  B5a --> B5c
  U1f --> B5c
  U1f --> B6a
  B4a --> B6a
  B1d --> B6a
  U1f --> B7a1
  B4a --> B7a1
  B1c --> B7a1
  B2 --> B7a1
  U1f --> B7a2
  B4a --> B7a2
  B1b --> B7a2
  B2 --> B7a2
  B6a --> B6b1["B6b-1"]
  B7a1 --> B6b1
  B2b --> B6b1
  B6b1 --> B6b2["B6b-2"]
  B5a --> B7b
  B6a --> B7b
  B7a1 --> B7b
  B7a2 --> B7b
  B7a1 --> B7c
  B7a2 --> B7c
  U1f --> B7c
  B1c --> B7c
  U1f --> B8
  B4a --> B8
  B4b --> B8
  B6a --> B8
  B7a1 --> B8
  B6a --> B9
  B3 --> B9
  B4b --> Q["Q1-Q4"]
  B5b1 --> Q
  B5b2 --> Q
  B5c --> Q
  B6b2 --> Q
  B7b --> Q
  B7c --> Q
  B8 --> Q
  Q --> L1
```

## 19. Open items and claims to verify
Numbers are stable; other sections cite them.

| # | Item | Who checks |
|---|---|---|
| 1 | D1 and `node:sqlite` both run the §9.3 SQL as written (`UPDATE … RETURNING`, `json_each`, the upsert `WHERE`) | B3 (verified locally on `node:sqlite` and Miniflare D1, `docs/notes/B3.md`) |
| 2 | D1 `batch()` is atomic: one failing statement rolls back the whole batch | B3 (verified locally on Miniflare D1, `docs/notes/B3.md`) |
| 3 | Argon2id (64 MiB, t = 3) takes under 1.5 s on a real iPhone | B4b (`benchmarkKdf`); needs the user's iPhone (K5) |
| 4 | `workers.dev` is on the Public Suffix List, so `__Host-` cookies are isolated without a custom domain | B3 (verified in PSL, `docs/research/sync-backend.md` / `docs/notes/B3.md`) |
| 5 | The 64 KiB `keepalive` body limit and `pagehide` behaviour in an iOS Home Screen app | B4b; needs the user's iPhone (K5) |
| 6 | Dexie `liveQuery` refreshes across tabs on its own (fallback: the `castiron-data` channel) | B4a (verified in Playwright Chromium & WebKit, `docs/notes/B4a.md`) |
| 7 | Web Locks work in iOS 18.4+ standalone mode | B4a (verified in Playwright WebKit; real-iPhone standalone check in K5) |
| 8 | Self-hosted zxing-wasm runs under the CSP; whether camera permission persists in standalone mode | B5b-1; real-iPhone standalone check in K5 |
| 9 | iOS `persist()`, quota and the Home Screen exemption from the 7-day storage wipe | B4a (verified in Playwright; real-iPhone check in K5) |
| 10 | iOS 18 `<input type="checkbox" switch>` haptics fire from script | B6a; real-iPhone check in K5 |
| 11 | UPC shard sizes stay within Workers static asset limits (file count and per-file size) | B2 (verified: 1,000 shards, max shard 518 KB raw, `docs/notes/B2.md`) |
| 12 | iOS Web Push for the rest timer | B9 |
| 13 | Science heuristics flagged in science.md (strength thresholds, `kx`, freshness constants) | product; calibrate after launch (K7) |
| 14 | User decisions before deploy: Cloudflare login, origin name, iPhone HTTPS test method | user |
| 15 | Web Share with files (`navigator.canShare` / `navigator.share`) works in an iOS Home Screen web app as in Safari (ADR-0008 §8, partly verified from secondary source) | B5c fallback + user on a real iPhone (K5) |
| 16 | Single-tap `clipboard.writeText` started synchronously before `navigator.share({ files })` preserves transient user activation on a real iPhone (ADR-0008 §8, spec-verified only) | B5c (`Copy prompt` fallback) + user on a real iPhone (K5) |
| 17 | Whether ChatGPT, Claude and Gemini iOS apps register as image share-sheet targets (`Save Image` fallback always shown; `?q=` URL prefill is unofficial/undocumented and intentionally unused; ADR-0008 §8) | B5c + user on a real iPhone (K5) |
| 18 | Whether iOS's own `canvas.toBlob('image/jpeg')` encoder omits APP1/EXIF/GPS metadata like desktop Chromium and WebKit (ADR-0008 §8, locally verified in Playwright Chromium & WebKit) | B5c E2E + user on a real iPhone (K5) |
| 19 | Whether iOS Safari `<input type="file" accept="image/*">` reliably hands a decodable JPEG copy of HEIC camera-roll photos (ADR-0008 §8, partly verified from community reports; no HEIC decoder bundled) | B5c (`Choose another` / `Describe instead` fallback) + user on a real iPhone (K5) |

## 20. Changelog

| Section | Change | Source |
|---|---|---|
| Header, Summary | Marked A1x amendment pass, added ADR-0008 input, updated bundle counts (`13,390` generic foods, `900` curated exercises) and TOC §20 | `docs/task-specs/A1x.md:5-6,358`, `docs/notes/B2.md:66,295,327` (`c30a714`) |
| §2 | Added `features/targets`, `lib/{log,updateStatus,install}`, server `pipeline/spa/client-ip/misconfigured`, `core/schema/zod.ts`, `core/sync/upcast`, `core/training/{gym-fit,substitution}` and `core/text/assistant-reply.ts` | `docs/notes/A1v.md` issue 6.1, `docs/notes/B1.md` (`dc0998e`), `docs/notes/B1d.md` (`729f6b2`), `docs/notes/B3.md` (`317e82d`), `docs/task-specs/B5c.md:148-156` |
| §2.1 | Recorded Zod `jitless` single-entry import gate (`core/schema/zod.ts`), `lib/log.ts` `setLogSink` rule, `core/text` imports, `tools/data` `@castiron/core/training` import, and web ESLint layer rules (`db/index.ts`, `sync/index.ts`, `import type` for `workers/*` and `app/contributions.ts`, worker npm/`?url` allowances) | `packages/core/src/schema/zod.ts:1-8`, `packages/core/package.json:26`, `apps/web/src/lib/log.ts:39-46`, `eslint.config.js:44-47,329-579`, `docs/notes/B1.md` fix 3 (`922bb8e`), `docs/notes/B4a.md` D13 & fix 1 #4 (`94dd3e5`, `60e69ef`), `docs/notes/B4a-review.md` issue 4, `docs/task-specs/B2b.md` |
| §2.2 | Added `packages/core` and `apps/web` ownership for `B1c`, `B1d`, `B2b`, `B5b-1`, `B5c` (`text/assistant-reply.ts`), `B6a`/`B6b-1` gym UI and `B7a1`/`B7a2`/`B7b`/`B7c` split | `docs/notes/B1c.md` (`4e69a39`), `docs/notes/B1d.md` (`729f6b2`), `docs/task-specs/B2b.md`, `docs/task-specs/B5b-1.md:68-88`, `docs/task-specs/B5c.md:148-156`, `docs/task-specs/B6a.md`, `docs/task-specs/B6b-1.md`, `docs/notes/S1.md` issue 11 (`80b4a6f`) |
| §3.1, §12 | Clarified that the service worker never opens the app's `castiron` database while Workbox's `ExpirationPlugin` keeps its own `workbox-expiration` metadata store | `docs/notes/B4a.md` phase 2, `docs/notes/B4a-review.md` |
| §3.2 | Specified `getBootSnapshot` initial redirect, `app/boot.ts`'s optional `startSync` hook (B4b), `catalogFoods`/`catalogExercises` as the only catalog Dexie stores (`words`/`blocklist` fetched by B4b's `db/keys.ts`), and stale-row deletion before swapping `meta.catalog` | `apps/web/src/db/catalog.ts`, `docs/notes/A1v.md` issue 14.2, `docs/CHECKPOINTS.md` 06:54 & `:607-608`, `docs/notes/B4a.md` phases 2–3 (`25902f5`, `75d6be3`) |
| §3.3 | Aligned route owners with task splits (`B5a`/`B5b-1`/`B5b-2`/`B5c`, `B6a`/`B6b-1`/`B6b-2`, `B7a1`/`B7a2`/`B7b`/`B7c`), moved `/targets` and `/check-in` to `targets (B7a1, B7c)`, added `/food/$day/ask-ai` and `?returnTo=` on scan, and recorded U1's `/settings` host and canonical section slugs | `docs/task-specs/B5b-1.md:48` & `docs/design/screens/food.md:193-207` (`?returnTo=`), `docs/design/ia.md` (routes & slugs), `docs/notes/U1.md` (`3667dcc`), `docs/notes/S1.md:179-183` follow-up 9 & issue 11, `docs/notes/S2.md` (`0c2fdff`), `docs/adr/0008-ask-your-ai.md` §2, `docs/task-specs/B5c.md:50` |
| §3.4 | Updated `FeatureContributions`: `settingsSections` without `order` (ordered by `SETTINGS_SECTION_IDS`), Today notice tier (`order < 20`), optional command `keys`, `moreLinks`, `initialRouteRedirect` and `useUpdateDeferral` (B8 adds `useUpdateDeferral`) | `apps/web/src/app/contributions.ts:105-113`, `docs/notes/U1.md` fix 1 (`aae4ea9`), `docs/task-specs/U1f.md` (`17e98ab`), `docs/notes/S1.md:179-183` follow-up 9 |
| §4.1, §4.11 | Added §4.11 record and protocol size limits table (`MAX_RECORD_BYTES` = 40,960, collection/note caps, B1d workout bound `20,548` B and `20/11/6/4` sets, `DEVICE_NAME_MAX` = 100, `LIMITS.*`), feature pre-write check rule (`worstCaseWorkoutBytes`; B6a adds `worstCaseWorkoutBytes`) and client 413 handling | `packages/core/src/schema/common.ts:131-148,339-341`, `packages/core/src/schema/tables/*.ts`, `packages/core/src/sync/protocol.ts:40-47,201`, `docs/notes/B1.md` fix 3 S1–S3 (`922bb8e`), `docs/notes/B1d.md:136-139`, `docs/task-specs/B6a.md`, `docs/task-specs/B4b.md` follow-up 10 |
| §4.3 | Recorded `HLC_MAX_MS` (`9_999_999_999_999`) overflow ceiling | `packages/core/src/sync/hlc.ts:9,29-40,96-100`, `docs/notes/B1.md` |
| §4.4 | Listed all `'g:'`-prefixed `WRITE_GROUPS` (`g:placement`, `g:nutrition`, `g:metric`, `g:lifecycle`, `g:source`, `g:pause`), restricted current-version `fieldHlc` keys to valid merge units (`isMergeUnit`), and required a `v` bump + upcaster to change write groups | `packages/core/src/schema/groups.ts:12-14`, `packages/core/src/schema/envelope.ts`, `packages/core/src/schema/tables/*.ts`, `docs/notes/B1-review.md` issue 2 (`922bb8e`) |
| §4.5, §4.6, §4.10 | Added `table` as first parameter of `stamp`, `merge`, `upcast` and `dedupeLogicalKeys`; documented untouched additive-default comparison in `stamp`, monotonic `updatedAt = prev ? max(now, prev.updatedAt) : now`, and `v <= current` unit filtering in `merge` | `packages/core/src/sync/stamp.ts:148-169`, `packages/core/src/sync/{merge,upcast,logical-keys}.ts`, `docs/notes/A1v.md` issue 4.1, `docs/notes/B1.md:74` (`dc0998e`) |
| §4.7 | Restricted non-breaking additive changes to new top-level ungrouped fields; documented `upcast` before `parseRecord` and `applyDefaults` during `parseRecord` | `packages/core/src/schema/registry.ts:108-127`, `packages/core/src/sync/upcast.ts`, `docs/notes/B1-review.md` issue 3 & line 380 (`922bb8e`) |
| §4.8 | Documented `KCAL_PER_GRAM` in `core/units/units.ts`, 3-macro requirement on `4P + 4C + 9F`, Quick Add `derived: true`, `resolveQuantity` `(unit, per.unit)` rules, and B1d's `APPARATUS` and `GYM_EQUIPMENT` enums with version/format bump rules | `packages/core/src/units/units.ts:18-21`, `packages/core/src/nutrition/totals.ts:12-30`, `packages/core/src/text/quick-add.ts`, `packages/core/src/schema/common.ts:562-586`, `docs/notes/A1v.md` issue 8, `docs/notes/B2.md` fix 1 (`83ed609`), `docs/notes/B1d.md` (`729f6b2`) |
| §4.9 | Updated table fields: `customFoods.{category,gPerMl}`, `recipes` ≤ 50, `savedMeals` ≤ 30, `checkIns.goal`, `targets.macros` (`lowFat` removed, `CUSTOM_MACRO_LIMITS` 0.8–4 & 20–80), `settings.{training.readinessPrompt,freshnessResets,gyms}`, `workouts` (`g:source`, `PlannedSet[]` snapshot with `distance`, `Suggestion.reason` ≤ 32, `gymAdapt`), `programs.schemeState.hiddenGymNotices` and `exercisePrefs` `g:pause` | `packages/core/src/schema/tables/*.ts`, `packages/core/src/nutrition/macros.ts:30-33`, `docs/notes/B1.md` fix 3 (`922bb8e`) & follow-up 1 (`8c77f76`), `docs/notes/B1c.md` (`6b86f1e`), `docs/notes/B1d.md` (`729f6b2`), `docs/task-specs/B6b-1.md`, `docs/KNOWN_ISSUES.md` K15 & K27 |
| §5.1–§5.4 | Assigned `db/keys.ts` to B4b; documented `syncState.{pendingBatch,fullResync}`, `foreign.blob: Uint8Array`, `putMerged(table, record, {enqueue}?)` (including `enqueue: true` on `v > current`), `pendingBatch` clearing on account transitions, `wipeSyncedStores` clearing `foreign`, and `setForeignRetry` (registered via `app/boot.ts`'s `startSync` hook) | `apps/web/src/db/{schema,write,account,housekeeping}.ts`, `docs/task-specs/B4a.md` deliverable 3, `docs/notes/B4a.md` & fix 1 #3 & #5 (`94dd3e5`), `docs/notes/A1v.md` issue 11, `docs/CHECKPOINTS.md:607-608` |
| §5.5 | Recorded export app version (B4b reads the version `boot()` already receives; B8 switches to `__APP_VERSION__`), B4a's non-throwing `importData` (`'tooLarge'`, `'notJson'`, `'notExport'`, `'unsupportedVersion'`, `'badTables'`) and per-record failure report (`ImportFailure.message` constant `IMPORT_KEY_TOO_LARGE`, cross-table ID guard, logical-key dedupe, `v > current` size check + outbox wait), CSV formula-injection prefixing, and `fflate` / STORE photo ZIP export | `apps/web/src/db/transfer.ts:121-139,266`, `docs/notes/B4a.md` fix 1 #2 (`94dd3e5`), `docs/notes/S1.md:183` follow-up 9, `docs/CHECKPOINTS.md:603-604`, `docs/task-specs/B8.md:141-143` |
| §6 | Updated derived-cache owners (`nutritionDaily` B4a, `foodUsage` B5a, `exerciseStats` B6a, `weightTrend` B7a2, `tdee` B7c, `strengthHistory` & `weeklyVolume` B7b), added missing catalog/body/settings inputs, and listed deload signals as computed on demand | `apps/web/src/db/nutritionDaily.ts`, `docs/notes/B4a.md` fix 1 #1, `docs/notes/S2-review.md` issue 4, `docs/task-specs/{B5a,B6a,B6b-2,B7a1,B7a2,B7b,B7c}.md` |
| §7.1, §7.5 | Updated sync triggers (5 min visible interval, `visibilitychange` → `hidden` best-effort push alongside `pagehide`) | `docs/notes/A1v.md` issue 14.1, `docs/CHECKPOINTS.md` 06:54, `docs/task-specs/B4b.md` deliverable 3 & follow-up 7 |
| §7.2–§7.4 | Added `pendingBatch.{userId,dekGen}`, `Math.max` `recordSeq` on replay, replayed current conflicts, conflict `{refetch: true}`, verbatim `nextSeq` cursor, parsed-remote canonical comparison, non-retryable `403`, `410` `purged`/`cursorAhead` reasons, and persisted `fullResync` with `mode=full` on every page | `apps/server/src/sync/{push,pull}.ts`, `docs/notes/A1v.md` issue 11, `docs/notes/B3.md` F1–F7, `docs/task-specs/B4b.md` deliverables 3–4 & follow-ups 1–10 |
| §8.1, §8.2 | Synced wire contract with B3: `no-store` `/api`, no `415` code, `DeviceName` 1–100 chars, pinned `V1_KDF`, two-layer error precedence (and client `401` rule), `400` vs `409` `dekGen` checks, `410` `{minValidSeq, reason}`, `pull` `mode=full` & `nextSeq` watermark, `push` `refetch: true`, reset `seq = seq + 1`, `DELETE … RETURNING`, and `MAX_RECORD_BYTES` = 40,960 B | `packages/core/src/sync/protocol.ts:30-322`, `apps/server/src/{app,pipeline}.ts`, `apps/server/src/sync/{push,pull}.ts`, `apps/server/src/routes/account.ts`, `docs/notes/B3.md` (`20deef3`, `317e82d`), `docs/notes/S1.md:182`, `docs/CHECKPOINTS.md:597-599` |
| §9.1, §9.3–§9.6, §9.8 | Recorded `spa.ts` Worker/Node static parity (K12), custom `originCheck` replacing Hono `csrf()`, dense `?1..?N` binds, guarded push/pull/account batches (`401` before `409`; client `401` rule), 1 h lockout cap + A2/A3 scope, `TRUSTED_PROXIES`, unpadded base64url secrets, dev loopback `sid`, `MIN_CLIENT_VERSION` = `0.1.0` and Node backup vars | `apps/server/wrangler.jsonc:31-32`, `apps/server/src/{spa,pipeline,config,rate-limit,client-ip}.ts`, `apps/server/src/sync/{push,pull}.ts`, `docs/notes/B3.md` fix 1–3 & A1–A7 (`317e82d`), `docs/notes/S1.md:181`, `docs/task-specs/B3b.md` (`0150ea3`), `docs/CHECKPOINTS.md:597-599`, `docs/KNOWN_ISSUES.md` K12 |
| §10 | Assigned `db/keys.ts` to B4b, changed generated EFF passphrase separator to single spaces, added `benchmarkKdf()`, and recorded B3's A3 and recovery-vs-passphrase race trade-offs | `packages/core/src/sync/protocol.ts:171-190`, `docs/notes/B2-review.md:206`, `docs/task-specs/B4b.md:22-37`, `docs/notes/B3.md:285-288`, `docs/KNOWN_ISSUES.md` K14 |
| §11.1–§11.5 | Recorded B2 & B2b decisions: `data:check-dist`, crash-safe staging, `DATA_ATTRIBUTIONS`, 3-macro energy fallback, pre-dedupe plausibility bounds (`950`/`1,425` kcal, `105` g, `P+C+F ≤ 115` g, `40,000` mg Na), `gPerMl`, `UPC_SHARD_COUNT = 1000`, UPC-E first & 11-digit recovery, `restrictedCirculationClass`, `manifest.source`, and B2b `CatalogExercise.needs` + substitution/fixture checks | `packages/core/src/schema/catalog.ts`, `packages/core/src/nutrition/gtin.ts`, `tools/data/src/check-dist.ts`, `docs/notes/B2.md` fixes 1–3 (`c30a714`), `docs/task-specs/B2b.md` |
| §12 | Added `workbox-expiration`, `/data/*` `Cache-Control` rules, `prepareZXingModule` (`zxing-wasm` 3.1.8), SW `/data` precache + `upc-<release>` expiry and `activate` cleanup, and active-workout update deferral (`useUpdateDeferral`, added by B8, + `useUpdateWaiting`) | `apps/web/package.json:30`, `apps/web/public/_headers:34-39`, `apps/web/src/sw.ts`, `apps/web/src/db/dataRoutes.ts`, `docs/notes/A1v.md` issue 13, `docs/notes/S2-review.md` issue 25, `docs/notes/S1-review.md` issue 14, `docs/task-specs/U1f.md` (`17e98ab`), `docs/notes/B4a.md` phase 2 |
| §13 | Documented CSP as built (no `unsafe-inline`/`unsafe-eval`, Zod `jitless`, React Aria `<meta id="react-aria-pressable-style">` sentinel, `cspGuard`, `/` `no-cache`), `originCheck` CSRF, `(AC-4)` session revocation ref, plaintext metadata note on DB theft, and Ask your AI (`FD-11`) privacy rules | `apps/web/public/_headers:5,19-20`, `apps/web/index.html:14`, `e2e/support/test.ts`, `docs/notes/B1.md` fix 3 (`922bb8e`), `docs/notes/U1.md` (`97f8485`), `docs/notes/B3.md` fix 3 (`317e82d`), `docs/PRD.md` AC-4, `docs/adr/0008-ask-your-ai.md` §§3–7, `docs/task-specs/B5c.md`, `docs/task-specs/B3b.md` decision 11 |
| §14 | Updated E2E row (`axe` on every primary screen and open dialog, `cspGuard` + `journey.ts`) and added `Q2` Security and `Q4` Performance and accessibility rows | `e2e/support/test.ts`, `docs/task-specs/U1f.md` (`17e98ab`), `docs/task-specs/{Q1,Q2,Q4}.md` (`5123cb8`) |
| §15 | Added `dev:server`, `data:check-dist` and `backup` (B3b) scripts, `MIN_CLIENT_VERSION` vs app version, updated First deploy step 3, and updated Self-hosting and Backups for B3b's `VACUUM INTO` rotation and backup privacy warning | `package.json:18-20,32`, `tools/data/src/check-dist.ts`, `apps/server/wrangler.jsonc:10-17`, `docs/notes/B2.md` fix 2 (`ede20e1`), `docs/task-specs/B3b.md` decisions 2–12 (`0150ea3`) |
| §16 | Replaced and expanded performance budget rows (`LCP`, `Food search`, `Today and diary queries`, `Interactions p95 < 100 ms`, report-only `Startup`) to match Q4 | `docs/PRD.md` §9 & FD-1, `docs/adr/0002-frontend-stack.md` §4, `docs/task-specs/Q4.md` (`5123cb8`) |
| §17 | Documented `setLogSink` & log redaction, and specified that `"Clear caches"` preserves the active Workbox precache while clearing runtime caches and `foodCache` | `apps/web/src/lib/log.ts:15-46`, `docs/notes/A1v.md` issue 14.3, `docs/CHECKPOINTS.md` 06:54, `docs/notes/B4a.md` phase 2, `docs/task-specs/B8.md` |
| §18 | Expanded build plan table and Mermaid dependency graph with `A1x`, `S1`, `S2`, `D2`, `B1c`, `B1d`, `B2b`, `B3b`, `U1f`, split `B5`/`B6`/`B7` tasks, `B4a` and `B8` dependencies, and `Q1–Q4` | `docs/TASKS.md:30-86` |
| §19 | Recorded local verification status on #1–#11, updated task splits on #8/#10, and added #15–#19 for the unverified / partly-verified rows of ADR-0008 §8 | `docs/notes/{B2,B3,B4a}.md`, `docs/adr/0008-ask-your-ai.md:140-148` |
| §2, §2.1, §3.2, §3.3, §3.5, §4.8, §16 | B4c: Zod-free `@castiron/core/schema/base` (`values.ts`, `tableNames.ts`, `defaults.ts`, `applyDefaultsFrom`), the Zod-free first-render import rule and the `check:bundle` module guard (report in `apps/web/node_modules/.vite/chunk-modules.json`, outside `dist/`), the idle `settings` check and idle order, and plain-parser search params | `docs/notes/B4c.md` (`4495e36`), `docs/notes/B4c-review.md` (`981fe49`), merge `62b9778` |
| §3.3 | Search parsers return every key their route owns (`undefined` when missing or invalid), because TanStack builds a route's search as `{ ...parentSearch, ...validated }` on top of the raw URL search; string params accept numbers and booleans (the default parser types them); pages read only the parsed value. Example in `apps/web/src/app/README.md`, rule in `_feature-common.md` | `docs/notes/B6a-review.md` (`b9b6f0d`, issue 4) |
