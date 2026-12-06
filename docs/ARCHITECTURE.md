# Castiron — System architecture

- Status: **Accepted v1** (2026-12-06). Coordinator-owned: workers propose changes in their task note.
- ADRs decide; this document specifies how. If this document and an accepted ADR disagree, that is a bug: report it
  in your note instead of silently picking one.
- Inputs: `docs/PRD.md`, ADR-0001…0007, `docs/research/*.md`, the B0 scaffold (commit `7491783`).

## Executive summary
Castiron is an installable PWA (React 19 + TypeScript + Vite) for the iPhone Home Screen (iOS 18.4+) and desktop
browsers. It is **local-first**: every read and write goes to IndexedDB on the device through Dexie, and the app is
fully usable with no account and no network. An optional account turns on **end-to-end encrypted sync**. The device
encrypts each record (AES-256-GCM; keys derived on the device with Argon2id) and pushes opaque blobs to one Hono
server. That server runs either on a free Cloudflare Worker + D1 or on Node + SQLite for self-hosting. The server
orders changes with a per-user sequence number and never sees content. Conflicts merge per field with hybrid logical
clocks (HLC), deterministically. Foods (≈13.6k USDA generics) and exercises (880, free-exercise-db) ship as static data
bundles. Barcodes resolve locally first, then from static USDA Branded shards on our own origin, then (with consent)
from Open Food Facts. All domain math lives in `packages/core` as pure functions: targets, adaptive TDEE, e1RM,
Strength Score, progression and volume. Each device recomputes it, and the results are never synced.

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
  src/features/<area>/       today, nutrition, training, progress, body, onboarding, settings, account
  src/lib/                   small shared helpers (dates, formatting, broadcast, storage, ids)
  src/sw.ts                  service worker (vite-plugin-pwa injectManifest)
apps/server/                 Hono app; src/worker.ts (Workers + D1), src/node.ts (Node + node:sqlite)
  migrations/                NNNN_name.sql, forward-only
  src/                       app.ts, routes/, auth/, sync/, db/{types,d1,node-sqlite,queries,migrate}.ts,
                             jobs/, config.ts, rate-limit.ts, security-headers.ts, static.ts
packages/core/src/           pure TypeScript shared by web, server and tools (no DOM, Dexie or Node APIs)
  units/                     exact conversions, display rounding (B0)
  schema/                    Zod schemas of every synced table, envelope, ids, WRITE_GROUPS, upcasters,
                             catalog and bundle schemas
  sync/                      hlc, canonical JSON, stamp, merge, logical keys, protocol (wire schemas)
  nutrition/                 targets, adaptive TDEE, nutrient math, validation, recipes, GTIN
  training/                  e1RM, RPE table, Strength Score, progression, volume, freshness, warm-ups, plates
  body/                      trend weight, body-composition helpers
  text/                      search normalization, quick-add parser, username normalization
tools/data/                  ETL scripts, curation CSVs, committed fixtures, .cache/ (gitignored)
e2e/                         Playwright specs
```

`features/today/` is added to the ADR-0002 §2 area list. It renders the Today screen from cards that other features
contribute (§3.4).

### 2.1 Import rules
Enforced with ESLint `no-restricted-imports` overrides: B1 adds the core rules and B4a adds the web rules.

| Module | May import |
|---|---|
| `core/units` | nothing |
| `core/schema` | `zod`, `core/units` |
| `core/sync` | `zod`, `core/schema`, `core/units` |
| `core/nutrition`, `core/training`, `core/body` | `zod`, `core/schema`, `core/units` |
| `core/text` | `zod`, `core/units` |
| `web/lib` | `core/*` |
| `web/ui` | `lib`, `core/*`, `react-aria-components`, `lucide-react`, `uplot` |
| `web/db` | `lib`, `core/*`, `dexie`, `dexie-react-hooks` |
| `web/sync` | `db`, `lib`, `core/*` (talks to `crypto.worker` through `comlink`) |
| `web/workers` | `lib`, `core/*`, `db/read/*` and `db/keys.ts` only (never the write path) |
| `web/features/<a>` | `ui`, `db`, `lib`, `core/*`, `sync/index.ts`, and another feature's `index.ts` only |
| `web/app` | anything in `apps/web/src` |
| `apps/server` | `hono`, `@hono/node-server`, `zod`, `@castiron/core/sync` (protocol only), `@castiron/core/text` (username only) |
| `tools/data` | `zod`, `@castiron/core/schema` (catalog), `@castiron/core/nutrition` (GTIN), `@castiron/core/text` (normalize), `@castiron/core/units` |

Only `db/` and `sync/` import `dexie`. Nothing imports from `apps/server`. Prefer the contributions registry (§3.4)
over feature-to-feature imports, so feature tasks can run in parallel.

### 2.2 Code ownership in `packages/core`
Parallel tasks own separate files. Each owner adds its own export line to the subpath `index.ts`, and the coordinator
resolves those one-line conflicts at merge.

| Files | Owner task |
|---|---|
| `schema/common.ts` (§4.8) | C0 (coordinator) writes it before wave 1 so B1, B1b and B2 share it; B1 owns it afterwards |
| `schema/*` except `common.ts` and `catalog.ts`; `sync/{hlc,canonical,stamp,merge,logical-keys,upcast}.ts` | B1 |
| `schema/catalog.ts`, `nutrition/gtin.ts`, `text/normalize.ts` | B2 |
| `sync/protocol.ts` (wire schemas; B0 created it with `PROTOCOL_VERSION`), `text/username.ts` | B3 |
| everything else in `nutrition/`, `training/`, `body/`, `text/quick-add.ts` | B1b |
| `units/*` | B0 (done); later changes go to whoever needs them, with tests |

## 3. Web runtime

### 3.1 Threads

| Thread | Owns | Talks to |
|---|---|---|
| Main | React UI, router, Dexie (through `db/`), sync engine (leader tab only), rest timer, wake lock | workers via `comlink`; SW via `workbox-window` |
| `search.worker` | Food search: MiniSearch index over `catalogFoods` + `customFoods` + `recipes` + `savedMeals` + `foodCache`, usage boosts (B5). Exercise search (≈900 items) runs on the main thread (B6) | Dexie read helpers |
| `crypto.worker` | Argon2id (hash-wasm), HKDF, key wrap/unwrap, record encrypt/decrypt, the `keys` store (§10) | `db/keys.ts` |
| `barcode.worker` | zxing-wasm decoding of `ImageBitmap` frames (transferred) | main only |
| Service worker | precache, runtime caches, update lifecycle (§12) | never touches IndexedDB |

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
  M->>D: ensure meta.nodeId and meta.clock
  M->>M: read settings and targets (defaults applied at read)
  M->>M: render shell and the first route
  M->>M: idle - check catalog manifest, load changed bundles in chunks
  M->>S: if syncIdentity exists, join leader election
  M->>M: idle - housekeeping if due, restore rest timer and wake lock
```

- **Theme:** dark only (user decision, 2026-12-06), with no theme setting, stored key or script. `index.html` has
  `<meta name="color-scheme" content="dark">` and `:root` sets `color-scheme: dark`, so the first paint is dark.
- **`blocked` upgrade:** show "Close other Castiron windows to finish updating." A tab that receives `versionchange`
  closes its connection and shows a reload banner. It never reloads by itself during an active workout.
- **First route:** `/welcome` if `settings.onboardingCompletedAt` is null and no synced table has records. Otherwise
  `/today`.
- **Catalog load:** fetch `/data/manifest.json`. If its hashes differ from `meta.catalog`, fetch the changed bundles,
  validate them with the `core/schema/catalog.ts` schemas and bulk-put them in transactions of 2,000. Swap
  `meta.catalog` last. The UI stays usable meanwhile: search shows "Food database is loading" until the first load
  completes.
- Call `navigator.storage.persist()` after the first meaningful write and store the result in `meta.storagePersisted`
  (ADR-0001).

### 3.3 Routes
TanStack Router with a code-based tree. Every search param is validated with Zod. **Paths are stable once U1 ships**
(deep links, bookmarks). Screens are lazy-loaded per feature (`lazyRouteComponent`) to keep the initial JS budget.

| Path | Screen | Feature (task) | Stories |
|---|---|---|---|
| `/` | redirect to `/welcome` or `/today` | app (U1) | ON-1 |
| `/welcome` | privacy promise, Get started, sign in | onboarding (B7) | ON-1, ON-4 |
| `/onboarding/$step` | steps `units`, `focus`, `profile`, `goal`, `program`, `summary` | onboarding (B7) | ON-2, ON-3 |
| `/today` | Today cards and quick actions | today (U1 + cards from B5–B7) | TD-1, TD-2 |
| `/food` | redirect to `/food/<today>` | nutrition (B5) | |
| `/food/$day` | diary day view (`?mode=sections\|timeline` overrides the setting) | nutrition (B5) | NU-1–8 |
| `/food/$day/add` | add food (`?section=&q=&tab=search\|recent\|frequent\|mine\|quick`) | nutrition (B5) | FD-1, FD-2, NU-4, FD-8–10 |
| `/food/$day/scan` | barcode scanner (`?section=`) | nutrition (B5) | FD-3, FD-4 |
| `/food/library/foods[/$id]` | custom foods list and editor (`$id` = `new` to create) | nutrition (B5) | FD-5 |
| `/food/library/recipes[/$id]` | recipes | nutrition (B5) | FD-6 |
| `/food/library/meals[/$id]` | saved meals | nutrition (B5) | FD-7 |
| `/train` | next planned workout, start, recent workouts | training (B6) | PG-3 |
| `/train/workout/$id` | logger (active) or past workout (view and edit) | training (B6) | TR-3–11 |
| `/train/history` | workout history | training (B6) | TR-8 |
| `/train/routines[/$id]` | routines and editor (`$id` = `new`) | training (B6) | PG-1, PG-7 |
| `/train/programs[/$id]` | programs, templates (`$id` = `new?template=`), schedule | training (B6) | PG-2, PG-3, PG-5 |
| `/train/exercises[/$id]` | exercise library and detail; custom exercise editor (`$id` = `new`) | training (B6) | TR-1, TR-2 |
| `/progress` | overview: Strength Score, volume, nutrition and body summaries | progress (B7) | PR-1–6 |
| `/progress/strength` | Strength Score detail, history, method and thresholds | progress (B7) | PR-1 |
| `/progress/exercise/$id` | e1RM, PRs and session history for one exercise | progress (B7) | PR-2 |
| `/progress/volume` | weekly volume per muscle, muscle-map heatmap, freshness | progress (B7) | PR-3 |
| `/progress/nutrition` | 7/30/90-day averages vs targets | progress (B7) | PR-4, PR-7 |
| `/targets` | targets mode, goal, rate, macros, manual values, check-in weekday | progress (B7) | TG-1, TG-4–6 |
| `/check-in` | weekly check-in (Accept or Keep current) | progress (B7) | TG-2, TG-3, TG-7, WB-5 |
| `/body` | weigh-ins, trend, measurements | body (B7) | BD-1, BD-2, PR-5 |
| `/body/photos` | progress photos, compare | body (B7) | BD-3 |
| `/more` | iPhone "More" hub: body, library, settings, account, data, about | app (U1) | PL-6 |
| `/settings` and `/settings/$section` | settings sections from the registry (§3.4) | settings (B8) | PL-8, PL-3 |
| `/account` | account status; sign up, sign in, recover, manage | account (B8) | AC-1–6 |
| `/account/$flow` | `signup`, `signin`, `recover`, `passphrase`, `kit`, `sessions`, `reset`, `delete`, `signout` | account (B8) | AC-1–6 |
| `/data` | export and import | settings (B8) | DP-1–3 |
| `/about` and `/about/licenses` | version, privacy, data sources and licences | settings (B8) | PL-5, AC-5 |
| `/diagnostics` | diagnostics drawer as a page | settings (B8) | PL-4 |

Unknown paths render the accessible not-found page from B0.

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
| `todayCards` | `{id, order, Component}`; rendered by `features/today` in order |
| `quickActions` | `{id, label, icon, to or run, shortcut}` for Today, the add menu and keyboard shortcuts (TD-2, PL-7) |
| `settingsSections` | `{id, title, order, Component}` mounted at `/settings/$section` |
| `shellSlots` | Floating components, such as the training feature's active-workout bar and rest timer |
| `commands` | Desktop keyboard commands (PL-7) |

### 3.5 State
- **Persisted state is Dexie.** Components read through `useLiveQuery` hooks exported by `db/` repositories. There is
  no global store library.
- **Navigational state is the URL:** the selected day, tabs and filters, as Zod-validated search params.
- **Ephemeral UI state** uses React state and context.
- **Settings and targets** come from `useSettings()` / `useTargets()`, with defaults applied at read time.
- **Theme** is dark only: no setting, no `localStorage` key. Increased contrast and forced colours adapt it (§16).
- **Cross-tab signals** go over `BroadcastChannel('castiron-sync')` (dirty, status) and `BroadcastChannel('castiron-data')`
  (tables changed). `liveQuery` is expected to refresh across tabs by itself (§19 #6).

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
- **Text.** Names ≤ 200 characters, notes ≤ 2,000; NFC-normalized and trimmed on write.
- **Size.** A record's canonical JSON, envelope included, is at most `MAX_RECORD_BYTES` = 40,960 bytes, so its
  encrypted plaintext stays under 48 KiB (§8.2). The write path rejects a bigger record with a clear error, for
  example "This recipe is too large; split it into two".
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
  order. The regex lives in `core/schema`.
- **One clock per device**, in `meta.clock`, shared by all tabs and read and written inside every write transaction
  (ADR-0007). `meta.nodeId` is 8 random bytes per install; "sign out and remove data" makes a new one.
- Operations in `core/sync/hlc.ts` are pure; `now` is passed in:

| Operation | Result |
|---|---|
| `tick(clock, now)` | `(now, 0)` if `now > clock.ms`, else `(clock.ms, counter + 1)`. A counter past `ffff` carries into `ms + 1` |
| `recv(clock, remote, now)` | If `remote > clock` and `remote.ms ≤ now + 24 h`, the clock becomes `(remote.ms, remote.counter)` with our nodeId; otherwise it is unchanged. A remote HLC beyond `now + 24 h` still merges normally, but logs `hlc.future` and sets `needsAttention` (ADR-0007) |
| `succ(h, nodeId)` | `(h.ms, h.counter + 1, nodeId)` with the same carry. It does **not** advance the clock |

### 4.4 Merge units and write groups
- `fieldHlc` keys are **merge-unit names**: the write-group name for fields in a group, otherwise the field name.
  Unknown fields (from newer clients) are units named after themselves. `deleted` is always its own unit.
- A unit's value is replaced whole on merge. Nested objects and arrays (for example `workouts.exercises` or
  `settings.training`) are single units.
- `WRITE_GROUPS` in `core/schema/groups.ts` bind fields that must change together:

| Table | Group | Fields |
|---|---|---|
| `diaryEntries` | `placement` | `day`, `loggedAt`, `sectionId` |
| `diaryEntries` | `nutrition` | `foodKey`, `source`, `name`, `brand`, `qty`, `unit`, `portionLabel`, `per`, `resolvedQty`, `portions`, `totals` |
| `waterLogs`, `bodyMetrics` | `placement` | `day`, `loggedAt` |
| `workouts` | `placement` | `day`, `startedAt` |
| `workouts` | `lifecycle` | `status`, `endedAt` |

### 4.5 Stamping
`stamp(prev | null, next, clock, nodeId, now)` in `core/sync/stamp.ts` returns `{record, clock}`. One write is one
`tick`:
1. `t = tick(clock, now)`. The returned clock is `t`.
2. Every merge unit whose canonical value differs from `prev` (every unit when `prev` is null) gets
   `fieldHlc[unit] = max(t, succ(prev.fieldHlc[unit]))`; a missing previous HLC gives `t`. This **causal stamp**
   guarantees a local edit beats the value it replaced, even when that value carries a future-dated HLC (ADR-0007).
3. A non-delete write sets `deleted: false` and stamps the `deleted` unit the same way, even when nothing else
   changed. So an edit newer than a delete resurrects the record, and a delete newer than every edit wins.
4. A delete sets `deleted: true` and stamps only the `deleted` unit. Tombstones keep their fields (ADR-0007).
   **Restore** (undo) is a non-delete write with no field changes.
5. `hlc = max(fieldHlc)`, `updatedAt = now`, `v` = the table's current version.

### 4.6 Merge
`merge(a, b)` in `core/sync/merge.ts` serves pull, push conflicts, import and logical-key dedupe:
1. Upcast both sides to the current `v` (§4.7). The ids must match; otherwise it throws.
2. For each merge unit present on either side, take the side with the larger unit HLC; a missing HLC is lowest. On an
   equal HLC with different values, take the value whose canonical JSON is larger.
3. `hlc`, `updatedAt` and `v` take the max of both sides.

Canonical JSON (`core/sync/canonical.ts`): keys sorted by UTF-16 code unit, no whitespace, numbers in JavaScript's
shortest round-trip form, `-0` written as `0`. Merge is commutative, associative and idempotent, and
`merge(a, stamp(a, …)) = stamp(a, …)`. B1 proves these with fast-check (§14).

### 4.7 Schema evolution
- **Additive change** (a new field with a default): no `v` bump. Repositories apply table defaults when they read
  (`applyDefaults(table, record)`), because reads don't parse.
- **Breaking change** (rename, retype, split): bump the table's `v` and add an upcaster `n → n + 1` in
  `core/sync/upcast.ts`. Upcasters transform the fields **and** the matching `fieldHlc` keys consistently and never
  stamp. The same release raises `MIN_CLIENT_VERSION` (§8). A shipped upcaster never changes.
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

- **Exercise ids**: `fx:<free-exercise-db id>`, `fx:cs-<slug>` (Castiron additions to the catalog), `custom:<uuid>`.
- **Exercise enums**, shared by the catalog (§11.4) and `customExercises`:
  - `Equipment`: `barbell`, `ezBar`, `dumbbell`, `kettlebell`, `cable`, `machine`, `smith`, `band`, `bodyweight`,
    `other`.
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

### 4.9 Synced tables
Each table lives in `core/schema/tables/<table>.ts` with its Zod schema, `v`, write groups and logical key, if any.
Fields below exclude the envelope. Every top-level field that isn't in a write group is its own merge unit.

**Nutrition**
- **`diaryEntries`**: the NutritionSnapshot fields, plus `day`; `loggedAt`; `sectionId` (a `settings.diary.sections`
  id, or null in timeline mode); `group` (`{id, label}` linking the entries of one logged meal, or null); `note`;
  `flags` `{checkLabel: boolean, estimated: boolean}`.
- **`customFoods`**: `name`; `brand`; `barcode` (GTIN-14 or null); `per` `{amount: 100, unit: g|ml, nutrients}`;
  `portions` (≤ 20, the first is the default); `category`; `notes`; `archived`.
- **`recipes`**: `name`; `servings` (> 0); `cookedWeightG` (number or null; enables logging by cooked weight);
  `ingredients` (≤ 100 NutritionSnapshots, each with its own `id`); `notes`; `archived`. Totals are computed from the
  ingredients, never stored.
- **`savedMeals`**: `name`; `items` (≤ 50 NutritionSnapshots with `id`); `sectionHint` (section id or null);
  `archived`.
- **`waterLogs`**: `day`; `loggedAt`; `amount` (Measure `ml|floz`).
- **`dayStatus`**, logical key `day`: `complete` (true, false, or null for automatic, where the day "looks
  incomplete" when its energy is below half the median of the previous 28 logged days; B1b owns the exact rule);
  `note`.

**Targets and body**
- **`bodyMetrics`**: `kind` (`weight|bodyFat|waist|hips|chest|neck|arm|thigh|calf`); `day`; `loggedAt`; `measure`
  (Measure `kg|lb|percent|cm|in`); `note`; `excludeFromTrend`.
- **`checkIns`**, append-only (a new decision is a new record; deleting one is an undo): `effectiveFrom` (day);
  `kind` (`initial|adaptive|static|manual|goalChange`); `targets` `{energyKcal, proteinG, fatG, carbsG, fiberG}`;
  `tdee` (`{estimateKcal, sdKcal, source}` or null); `inputs` (loose object with `ruleVersion` and the numbers used,
  for "why this number"); `note`. The targets for a day come from the last live check-in with
  `effectiveFrom ≤ day`, ordered by `(effectiveFrom, hlc, id)`.
- **`targets`** (singleton): `mode` (`adaptive|static|manual|off`); `goal` (`lose|maintain|gain|track`);
  `ratePctPerWeek`; `goalWeight` (Measure or null); `macros` `{preset, custom, leanMassMode}`; `staticExercise`
  (`palIncludesExercise|addBack50`); `manual` (targets object or null); `checkInWeekday` (0–6); `trainingDayShift`
  `{enabled, pct}`; `waterMl` (number or null); `belowFloorAck` (boolean).
- **`settings`** (singleton):
  - `profile` `{equationSex: female|male|neither|null, birthYearMonth: 'YYYY-MM'|null, heightCm|null,
    activityPal|null, lifeStage: none|pregnancyT1|pregnancyT2|pregnancyT3|lactation0to6|lactation7to12}`;
  - `units` `{mass: kg|lb, length: cm|in, volume: ml|floz, energy: kcal|kj}`;
  - `diary` `{mode: sections|timeline, sections: [{id, name, startsAt: 'HH:MM'}], showRemaining, microsShown:
    string[], waterPresets: Measure[]}`;
  - `training` `{effort: rir|rpe|off, autoStartRest, wakeLock, haptics, sound, weekStart: 0|1}`;
  - `restDefaults` `{heavyCompound, compound, isolation, highRep}` in seconds;
  - `equipment` `{bars: [{id, name, weight: Measure}], plates: [{weight: Measure, pairs}], collars: Measure|null,
    dumbbells: Measure[]}`;
  - `wellbeing` `{numbersLight}`; `privacy` `{offLookups: ask|allow|deny}`;
  - `onboardingCompletedAt` and `recoveryKitCheckedAt` (epoch ms or null).

**Training**
- **`workouts`**: `day`; `startedAt`; `endedAt` (or null); `status` (`active|completed|discarded`); `name`;
  `routineId`, `programId`, `programDayIndex` (each or null); `isDeload`; `notes`; `readiness` (1–5 or null);
  `bodyweight` (Measure or null); `exercises`, up to 40 of `{key, exerciseId, supersetGroup: string|null,
  restSec: number|null, notes, target: {sets, suggestion: {load: Measure|null, reps: number|null, reason}|null}}`.
  `key` is a slot id (UUID), so one exercise can appear twice in a workout.
- **`sets`**: `workoutId`; `exerciseKey`; `exerciseId`; `order` (float; an insert takes the midpoint of its
  neighbours); `kind` (`warmup|working|drop|failure`); `weight` (Measure or null; negative means assistance); `reps`,
  `rir`, `rpe`, `durationSec` (each number or null); `distance` (Measure or null); `side` (`left|right|null`);
  `completedAt` (epoch ms or null); `pain` (boolean); `note`. A set record is created on its first edit or completion;
  untouched planned sets are never stored.
- **`routines`**: `name`; `folder`; `notes`; `archived`; `exercises`, up to 30 of `{key, exerciseId, supersetGroup,
  restSec, notes, sets, progression}`. `sets` holds up to 20 of `{kind, reps: {min, max}|null, load: Measure|null,
  rir: number|null, durationSec: number|null}`, and `progression` is `{rule: double|linear|rpe|none,
  increment: Measure|null}`.
- **`programs`**: `name`; `templateId` (`ppl6|upperLower4|fullBody3|531|gzclp|null`); `routineIds`; `schedule`
  (`{type: 'weekdays', days: number[]}` or `{type: 'rotation'}`); `startDay`; `deloadEveryWeeks` (or null); `active`;
  `endedDay` (or null); `schemeState` (loose per-template state, such as 5/3/1 training maxes or GZCLP stages).
- **`customExercises`**: `name`; `aliases`; `equipment`; `loadType`; `trackingMode`
  (`weightReps|reps|time|distanceTime|weightTime`); `muscles` `{primary, secondary}`; `unilateral`; `increment`
  (Measure or null); `bodyweightFraction` (0–1); `restClass` (`heavyCompound|compound|isolation|highRep`); `archived`.
  Custom exercises are not scored in the v1 Strength Score.
- **`exercisePrefs`**, logical key `exerciseId`: `restSec`; `increment`; `progressionPaused`; `pausedReason`
  (`pain|manual|null`); `barId`; `notes`.
- Progression misses (stalls) are derived from sets, never stored. If two workouts are `active` at once (two devices),
  the logger offers to finish or discard one.

### 4.10 Logical keys
`dayStatus` (key `day`) and `exercisePrefs` (key `exerciseId`) allow one live record per key, but two offline devices
can each create one. After every pull and import, `core/sync/logical-keys.ts` dedupes them deterministically:
- Among the live records sharing a key, the one with the max `hlc` wins; a tie goes to the larger id.
- The winner absorbs each loser's units through `merge` (the loser's id is rewritten first; absorbed units keep their
  HLCs). The losers are deleted with a normal stamp. Both writes go through the write path and the outbox.

Deterministic ids, such as a hash of the day, were rejected: they would leak dates to the server.

## 5. Local database
B4a implements this section in `apps/web/src/db/`. Features read and write only through the `db/` public API
(`db/index.ts`); feature-specific queries live in `features/<area>/data.ts` and use that API.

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
| `syncState` | `key` | `identity` `{userId, username, dekGen, deviceName, signedIn}`, `cursor`, `pendingBatch`, `status`, `firstSyncPending` |
| `keys` | `id` | `{id: 'dek', userId, dekGen, key, storedAt}`; `key` is a non-extractable `CryptoKey` |
| `meta` | `key` | `nodeId`, `clock`, `tableVersions`, `catalog`, `restTimer`, `housekeepingAt`, `storagePersisted`, `lastAppVersion` |
| `catalogFoods` | `key` | CatalogFood (§11) |
| `catalogExercises` | `id` | CatalogExercise (§11) |
| `foodCache` | `key, lastUsedAt, gtin` | `{key, gtin, food, fetchedAt, lastUsedAt}` for UPC-shard and OFF foods; LRU of 5,000 |
| `photos` | `id, day, takenAt` | `{id, day, takenAt, pose: front\|side\|back\|other, blob, thumb, width, height}` (photos never sync, ADR-0004) |
| `derived` | `key` | `{key, calcVersion, inputs: Record<table, version>, value, computedAt}` (§6) |
| `foreign` | `id` | `{id, seq, deleted, blob, error, receivedAt, appVersion}`: pulled rows this client can't read yet |
| `diagnostics` | `++seq, at` | `{seq, at, level, area, code, data}`, a ring of 500 (§17) |

There are no HLC indexes. Repositories filter tombstones in JavaScript, and derived data checks staleness with
`meta.tableVersions`, a counter per table bumped by every write transaction.

### 5.2 Write path (`db/write.ts`)
API: `put(table, next)`, `remove(table, id)`, `restore(table, id)`, `putMany(ops)`, `upsertByKey(table, key, patch)`
(logical-key tables), and `putMerged(table, record)` (sync, import and dedupe; it stores an already-merged record
without stamping). Each call runs **one read-write transaction** over the touched tables plus `outbox`, `meta` and
`syncState`, with no non-IndexedDB `await` inside (no fetch, crypto or timers):
1. Read the previous record, `meta.clock` and `meta.nodeId`.
2. `stamp` (§4.5); write the new clock.
3. Zod-parse the result; a failure aborts the transaction.
4. Put the record and bump `meta.tableVersions[table]`.
5. If `syncState.identity` exists, upsert the outbox row: `rev` + 1, keeping the existing `queuedAt`.

After commit, post `{type: 'dirty'}` on `castiron-sync` and `{type: 'tables', tables}` on `castiron-data`. Deletes
show an Undo toast that calls `restore`.

### 5.3 Account transitions

| Transition | Local effect |
|---|---|
| Create account | Keys and registration (§10). Store `identity`, enqueue every synced record (tombstones younger than 90 days included), push |
| Sign in with local data, choose **Merge** | Set `firstSyncPending` and pull everything first. Remote singletons replace local ones (their outbox rows are dropped). If the account already has `targets`, local `checkIns` are hard-deleted so the account's targets history wins. Then enqueue every local record without a `recordSeq` |
| Sign in, choose **Use the account's data** | Wipe the synced stores and the outbox, ask whether to keep local photos, then pull |
| Sign in again as the same user with the same `dekGen` | Keep everything and resume from the cursor |
| Different user, or `dekGen` changed (account reset elsewhere) | Ask: merge this device's data into the account (clear `recordSeq` and the cursor, then the Merge flow) or discard it |
| Sign out, keep data | Clear `keys` and call the crypto worker's `forget()`. Keep `identity` (with `signedIn: false`), the cursor, `recordSeq` and the outbox, and keep enqueueing writes, so the next sign-in pushes them |
| Sign out, remove data | Delete the whole database (including photos, `foodCache`, `derived`, `diagnostics` and `keys`) and every registered `castiron.*` device key (`lib/storage.ts`). The next start creates a new `nodeId` |

### 5.4 Housekeeping
Daily, at idle, in one tab (Web Lock `castiron-housekeeping`):
- Hard-delete tombstones whose `deleted` unit HLC is more than 90 days old and that have no outbox row; drop their
  `recordSeq` rows.
- Trim `foodCache` to 5,000 rows by `lastUsedAt` and `diagnostics` to 500.
- After an app version change, retry the `foreign` rows through the pull apply step (§7.2).
- Write `meta.housekeepingAt`.

### 5.5 Export and import
B4a implements the data functions; B8 builds the screens (DP-1–3).
- **JSON export:** `{format: 'castiron-export', version: 1, exportedAt, app: {version}, tables: {<table>: records}}`,
  envelopes included so an import can merge, tombstones excluded. File `castiron-export-YYYY-MM-DD.json`.
- **Import:** validate every record with Zod, then `merge` by id into local records in transactions of 500, with no
  new stamps. Changed records go to the outbox when signed in, then logical keys are deduped. Importing the same file
  twice changes nothing.
- **CSV exports:** `sets.csv`, `diary.csv`, `body.csv` with ISO dates and the user's display units.
- **Photos:** a separate ZIP export built with `fflate` (B8).

## 6. Derived data and caches
Derived values are recomputed on each device and never synced (principle 5).
- `db/derived.ts` exports `getDerived(key, inputTables, calcVersion, compute)`. It returns the stored value when
  `calcVersion` and the input tables' `meta.tableVersions` match; otherwise it computes, stores and returns.
- `useDerived(…)` is **stale-while-revalidate**: it renders the stored value at once, then recomputes at idle
  (`requestIdleCallback`, with a `setTimeout` fallback) when it is stale.
- Every algorithm change bumps its `calcVersion`. The math lives in `packages/core` (B1b); the cache only stores
  results.

| Key | Inputs | Value | Owner (consumers) |
|---|---|---|---|
| `nutritionDaily` | `diaryEntries`, `dayStatus`, `waterLogs` | per day: totals, entry count, water, completeness | B5 (B7) |
| `foodUsage` | `diaryEntries` | per FoodKey: count, `lastUsedAt`, hour-of-day histogram over 90 days (Recent, Frequent, search boosts) | B5 |
| `exerciseStats` | `sets`, `workouts` | per exercise: best e1RM, PRs (weight, reps at weight, e1RM, volume), last session | B6 (B7) |
| `weightTrend` | `bodyMetrics` | daily trend-weight series (science.md) | B7 |
| `tdee` | `nutritionDaily` inputs, `bodyMetrics`, `checkIns`, `targets`, `settings` | adaptive TDEE estimate and SD | B7 |
| `strengthHistory` | `sets`, `workouts`, `settings`, `bodyMetrics`, `exercisePrefs` | weekly Strength Score and per-anchor scores | B7 |
| `weeklyVolume` | `sets`, `workouts`, `customExercises` | hard sets per muscle per week, freshness | B7 |

Computed on demand and not cached: the logger's Previous column (through the `[exerciseId+completedAt]` index),
progression suggestions, whether a check-in is due, the low-intake prompt (WB-5) and the maintenance-break prompt
(TG-7).

## 7. Sync engine
B4b implements this section in `apps/web/src/sync/`. It runs only while `syncState.identity.signedIn` is true and the
DEK is in `keys`.

### 7.1 Roles and triggers
- **Leader only.** The tab holding the Web Lock `castiron-sync` syncs. `navigator.locks.request` waits for the lock
  and holds it for the tab's lifetime, so a new leader takes over when the leader closes or crashes (ADR-0007). An
  in-memory mutex stops overlapping runs inside the leader.
- Other tabs post `dirty` on `castiron-sync` after their writes; the leader posts `status`.
- **A run** is: pull every page, then push (at most 5 rounds).
- **Triggers:** start-up, a local write (debounced 2 s), `online`, `visibilitychange` to visible, every 5 minutes while
  visible, sign-in, and "Sync now".

### 7.2 Pull
1. `GET /api/sync/pull?since=<cursor>`.
2. Decrypt the page in the crypto worker, **outside** any transaction. Each change becomes `{table, record}` or an
   error. The decrypted record is authoritative; the wire `deleted` flag is only a purge hint (ADR-0005 §6).
3. Apply the page in **one** transaction over the synced stores, `outbox`, `recordSeq`, `syncState`, `meta` and
   `foreign`. For each change, in seq order:
   - Skip it if `recordSeq[id] ≥ seq` (our own push coming back).
   - Undecryptable, unknown table or invalid record: upsert it into `foreign` and continue.
   - Otherwise `merged = local ? merge(local, remote) : remote`; `clock = recv(clock, remote.hlc, now)`; put
     `merged`; set `recordSeq[id] = seq`; bump the table version.
   - If `merged` canonically equals `remote`, delete any outbox row: the server already has everything. If it
     differs and there is no outbox row, add one, so the server converges too.
   - Finally set `cursor = nextSeq`.
4. Dedupe logical keys in the touched tables (§4.10).
5. Repeat while `hasMore`.

### 7.3 Push
Each round:
1. If `syncState.pendingBatch` exists, resend it unchanged (same `batchId`).
2. Otherwise build a batch from outbox rows in `queuedAt` order: at most 200 changes and about 900 KiB of body. Each
   change takes the current record, `baseSeq = recordSeq[id]` (0 if none) and the outbox `rev`. Records with a `v`
   newer than this client are skipped (§4.7). Encrypt in the crypto worker, then **persist
   `pendingBatch = {batchId, dekGen, changes: [{id, baseSeq, deleted, blob, rev}]}` before sending**.
3. `POST /api/sync/push` (without the `rev` fields).
4. Decrypt every conflict's `current` blob, outside any transaction.
5. Apply the results in one transaction, then clear `pendingBatch` in it:
   - `ok`: set `recordSeq[id] = seq`; delete the outbox row if its `rev` still equals the pushed `rev`.
   - `conflict` with `current`: `putMerged(merge(local, current))` and set `recordSeq[id] = current.seq`. Delete the
     outbox row only if the merged record canonically equals `current` and `rev` is unchanged; otherwise the next
     round pushes the merged record against the new base.
   - `conflict` with `current: null` (the server has no such record, for example a purged tombstone): set
     `recordSeq[id] = 0` and keep the outbox row.
6. Stop when the outbox is empty, after 5 rounds, or on an error.

### 7.4 Errors and backoff

| Response | Action |
|---|---|
| Network error, 5xx | Keep `pendingBatch`; retry with backoff from 2 s doubling to 5 min, ±20% jitter. Status `offline` or `retrying` |
| 429 | As above, waiting at least `Retry-After` |
| 401 | Status `signedOut` (session expired or revoked, including by an account reset). Keep the outbox; the shell offers sign-in |
| 409 `stale_key` | `needsAttention`: the account was reset on another device (§5.3) |
| 410 on pull | Call `GET /api/auth/session`. A changed `dekGen` means a reset: `needsAttention`. Otherwise run a full resync |
| 413 | Drop `pendingBatch` (the server applied nothing) and rebuild at half the size. A single change that is still too large → `needsAttention` |
| 422 `batch_id_reused` | Drop `pendingBatch`, rebuild with a new `batchId`, log it |
| 426 | `updateRequired`: no syncing until the app updates |
| 507 | `needsAttention` ("Your sync storage is full"); pulls continue |

**Full resync:** set the cursor to 0 and pull everything, tracking the seen ids in memory. Then each local record with
`recordSeq > 0` that wasn't seen is handled: a tombstone is hard-deleted; a live record gets `recordSeq = 0` and an
outbox row.

### 7.5 Leaving the page
On `pagehide`, if a `pendingBatch` exists and its body is ≤ 60 KiB, send it with `fetch(…, {keepalive: true})`; the
keepalive body limit is 64 KiB. No new batch is built then, because encryption is asynchronous. The next start resends
`pendingBatch`, and `batchId` idempotency makes a double send harmless.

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
- Same origin as the app, under `/api`. Bodies are JSON with `Content-Type: application/json`; anything else is
  `bad_request`. Binary values are base64url without padding; times are epoch ms.
- Every `/api` request except `GET /api/health` sends `X-Castiron-Protocol: 1` and `X-Castiron-Client: <semver>`. A
  missing header, another protocol or a client below `MIN_CLIENT_VERSION` gets **426**
  `{error: {code: 'update_required', message}, minClientVersion}`.
- `kdf` is `{alg: 'argon2id', v: 19, m: 65536, t: 3, p: 1}` (memory in KiB). `salt` is 16 bytes.
- Errors are `{error: {code, message}}`. `message` is for logs and diagnostics; the client maps `code` to its own copy.

| Code | HTTP | When |
|---|---|---|
| `bad_request` | 400 | Not JSON, schema failure, duplicate ids in one push |
| `unauthorized` | 401 | No valid session, or wrong credentials (one uniform response) |
| `forbidden` | 403 | Origin or `Sec-Fetch-Site` check failed |
| `signup_closed` | 403 | `ALLOW_SIGNUP` is off or `MAX_USERS` is reached |
| `not_found` | 404 | Unknown route or session id |
| `username_taken` | 409 | Register with an existing username |
| `stale_key` | 409 | `dekGen` in the push (body or blob header) differs from the account's |
| `gone` | 410 | `0 < since < min_valid_seq`; body includes `minValidSeq` |
| `payload_too_large` | 413 | Body over 1 MiB, over 200 changes, or a blob over the limit |
| `batch_id_reused` | 422 | Known `batchId` with a different request hash |
| `update_required` | 426 | See above |
| `rate_limited` | 429 | With `Retry-After` in seconds |
| `quota_exceeded` | 507 | The user's stored bytes exceed `QUOTA_BYTES` and the push adds bytes |
| `server_error` | 500 | Anything else; details only in server logs |

### 8.2 Endpoints
"Session" means the `__Host-sid` cookie (ADR-0005 §5). Every query is scoped by the session's user id.

| Endpoint | Auth | Request → response |
|---|---|---|
| `GET /api/health` | none | → `{ok, version, protocol, minClientVersion, limits: {maxChanges: 200, maxBodyBytes: 1048576, maxBlobBytes: 65536, pullLimit: 500}}` |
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
| `POST /api/account/reset` | session | `{confirm: 'RESET <username>', salt, kdf, authKey, wrappedDekPw, recoveryAuthKey, wrappedDekRec}` (all new material) → `{dekGen}`. Wipes records, sets `min_valid_seq = seq + 1`, increments `dek_gen`, revokes the other sessions (§9.5) |
| `DELETE /api/account` | session | `{authKey}` → `{ok: true}`; hard-deletes the user, records and sessions, clears the cookie |
| `GET /api/account/sessions` | session | → `{sessions: [{id, deviceName, createdAt, lastUsedAt, current}]}` |
| `DELETE /api/account/sessions/:id` | session | → `{ok: true}` |
| `GET /api/sync/pull?since=<seq>` | session | → `{changes: [{id, seq, deleted, blob}], nextSeq, hasMore}`. At most 500 rows and 2 MiB of blob text per page, but always at least one row if any exist. `nextSeq` is the last returned seq, or `since` when empty |
| `POST /api/sync/push` | session | `{batchId, dekGen, changes: [{id, baseSeq, deleted, blob}]}` → `{results: [{id, status: 'ok', seq} \| {id, status: 'conflict', current: {seq, deleted, blob} \| null}]}`, in request order |

Push rules: ids must be unique within a batch. A blob is at most 87,382 base64url characters (64 KiB decoded); its
first bytes must be `0x01` and the account's `dekGen`, otherwise `stale_key`. On the client, `MAX_RECORD_BYTES` (§4.1)
keeps every plaintext under 48 KiB.

Open Food Facts is called directly from the client; the CSP already allows it, so v1 has no proxy endpoint. If B5's
real-device test shows that Safari refuses the direct call, B5 and B3 add ADR-0006's `GET /api/off/product/:code`
(forwards with an app User-Agent, caches nothing, rate-limited per user) and record it here.

## 9. Server
B3 implements this section in `apps/server/`. The same Hono app runs on Cloudflare Workers + D1 (`src/worker.ts`) and
on Node + `node:sqlite` (`src/node.ts`); only the `Db` adapter differs (ADR-0004).

### 9.1 Request pipeline
1. `securityHeaders()` (B0) on every response.
2. Static assets: on Workers the platform serves them with `_headers`; on Node, `static.ts` (B0).
3. For `/api/*`, in order: protocol gate (§8.1, skipped for health) → body limit 1 MiB and JSON content type on
   requests with a body → Origin check on non-GET requests (`Origin` equals `ORIGIN`, or `Sec-Fetch-Site:
   same-origin`; Hono `csrf()`) → session loader → rate limits → route handler with Zod validation.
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
**Before the batch:**
1. Look up `push_batches (user, batchId)`. If found with the same `request_hash`, rebuild the response from `result`
   (ids not in `applied` are re-read as conflicts). A different hash → 422.
2. Read the user row: `dekGen` must match the body and every blob header (else 409 `stale_key`). If `bytes_used`
   already exceeds `QUOTA_BYTES` and the batch adds bytes, return 507 (a soft quota).

**One `db.batch()`** (a single transaction; it counts as one D1 query). `:meta` is a JSON array of
`[id, baseSeq, size]`, one per change, and `n` is the change count:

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
WHERE id = :u
RETURNING seq;

-- S1..Sn: change i (0-based) gets seq = hi - k with k = n - 1 - i; it applies only if baseSeq matches
INSERT INTO records (user_id, id, seq, deleted, blob, size, updated_at)
SELECT :u, :id, (SELECT seq FROM users WHERE id = :u) - :k, :deleted, :blob, :size, :now
WHERE :base = 0 OR EXISTS (SELECT 1 FROM records WHERE user_id = :u AND id = :id AND seq = :base)
ON CONFLICT (user_id, id) DO UPDATE SET
  seq = excluded.seq, deleted = excluded.deleted, blob = excluded.blob,
  size = excluded.size, updated_at = excluded.updated_at
WHERE records.seq = :base;

-- Last: record the outcome for idempotent replays
INSERT INTO push_batches (user_id, batch_id, request_hash, result, created_at)
SELECT :u, :batchId, :hash,
  json_object('hi', u.seq, 'n', :n, 'applied',
    (SELECT json_group_array(json_array(r.id, r.seq)) FROM records r
     WHERE r.user_id = :u AND r.seq > u.seq - :n AND r.seq <= u.seq)),
  :now
FROM users u WHERE u.id = :u;
```

**After the batch:** changes listed in `applied` are `ok` with their seq. The rest are conflicts: read their current
rows with `SELECT id, seq, deleted, blob FROM records WHERE user_id = :u AND id IN (SELECT value FROM
json_each(:ids))`; a missing row is `current: null`. Skipped seqs leave gaps, which are harmless. If the final
`push_batches` insert hits its primary key (the same batch arrived twice at once), the whole batch rolls back and the
server answers as a replay (step 1). A change with `baseSeq = 0` for an existing record never applies, because no row
has seq 0.

### 9.4 Pull
- If `0 < since < users.min_valid_seq`, return 410 with `minValidSeq`. A pull from 0 is always valid.
- `SELECT id, seq, deleted, blob FROM records WHERE user_id = :u AND seq > :since ORDER BY seq LIMIT 501`. Return rows
  until 500 rows or 2 MiB of blob text (at least one row); `hasMore` is true if any row was held back.
- Writes are serialized (D1 and SQLite have one writer) and a push is one transaction, so a reader never sees seq
  `N + 1` committed without `N`.

### 9.5 Account operations
- **Reset** (one batch): delete the user's records and push batches; set new key material, `dek_gen = dek_gen + 1`,
  `min_valid_seq = seq + 1` (so every other device's cursor is invalid), `bytes_used = 0`; delete the other sessions.
  The client then clears its cursor and `recordSeq` and re-uploads (§5.3).
- **Delete:** check `authKey`, then `DELETE FROM users WHERE id = :u`; the foreign keys cascade.
- **Passphrase change and recovery finish:** check the old secret (or token), swap the material, delete the other
  sessions (recovery: all sessions, then create the new one), in one batch.

### 9.6 Rate limits
- Auth limits live in `rate_limits`, using fixed windows:
  `INSERT … ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1 RETURNING count`.
  - `ip:<hmac>`: 10 requests per 60 s across prelogin, login, register and recovery start.
  - `user:<hmac>`: 10 failed logins or recovery attempts per 15 min. Each further lockout of the same username within
    24 h doubles the wait (15 min, 30 min, … capped at 24 h), tracked under `lock:<hmac>`.
  - The IP comes from `CF-Connecting-IP` on Workers; on Node, from the socket, or from the first `X-Forwarded-For` hop
    when `TRUST_PROXY=1`.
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
| `PEPPER` | required | 32 random bytes, base64url; secret |
| `WRAP_KEY` | required | 32 random bytes, base64url; secret |
| `ORIGIN` | required | e.g. `https://castiron.<account>.workers.dev` |
| `ENVIRONMENT` | `production` | `development` allows the plain `sid` cookie on `http://localhost` |
| `ALLOW_SIGNUP` | `true` | |
| `MAX_USERS` | `500` | sign-ups stop at this count (ADR-0004) |
| `QUOTA_BYTES` | `52428800` | 50 MiB per user, soft |
| `SYNC_RATE_PER_MIN` | `120` | |
| `MIN_CLIENT_VERSION` | `MIN_CLIENT_VERSION` constant in `core/sync/protocol.ts` (`1.0.0`) | Raised only by breaking schema or protocol changes (§4.7), never by an ordinary deploy. The variable can raise it, never lower it |
| `DB_PATH`, `PORT`, `HOST`, `STATIC_DIR`, `TRUST_PROXY` | B0 defaults | Node only |

`npm run dev:secrets` writes a gitignored `.dev.vars` (used by `wrangler dev`); Node reads the same file with
`--env-file-if-exists`. Logs are JSON lines of auth events and errors only, without bodies, IPs or usernames.

## 10. Crypto worker
B4b implements `apps/web/src/workers/crypto.worker.ts` and its typed client `sync/crypto-client.ts` (comlink). Raw key
material never leaves the worker; the main thread sees only request bodies, blobs, and the recovery key to display.

| Function | Does |
|---|---|
| `generatePassphrase()` | 6 words from the EFF large list (`/data/words.*.json`), uniform by rejection sampling, joined with hyphens |
| `checkPassphrase(passphrase, username)` | 15–128 characters after NFKC, not in the blocklist, doesn't contain the username, not one repeated character → `{ok, reason}` |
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
| `forget()` | drop pending material and cached keys |

- **Argon2id:** hash-wasm `argon2id` with `memorySize 65536`, `iterations 3`, `parallelism 1`, `hashLength 32`,
  `outputType 'binary'`. The passphrase is NFKC-normalized and otherwise used as typed.
- **HKDF-SHA-256** with an empty salt and the ADR-0005 info strings: `castiron/auth/v1` (32-byte `authKey`) and
  `castiron/kek/v1` (AES-GCM-256 KEK); for the kit, `castiron/recovery-auth/v1` and `castiron/recovery-kek/v1`.
- **Recovery key:** 30 Crockford base32 symbols from `crypto.getRandomValues`. The canonical form is the 30 uppercase
  symbols; input is normalized (uppercase; spaces and hyphens removed; `I`/`L` → `1`, `O` → `0`). The HKDF input key
  material is the UTF-8 of the canonical string.
- **DEK:** generated extractable only to wrap it twice (`iv12 ‖ AES-GCM(kek, rawDek)`), then re-imported
  non-extractable and stored in `keys` through `db/keys.ts`.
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
| `data:ensure` | runs before every web build: does nothing if `manifest.json` exists, otherwise builds every output from the fixtures | |

- **Pinned inputs.** `tools/data/sources.json` lists every download: URL, SHA-256, licence and retrieval date.
  Downloads are cached in `tools/data/.cache/` (gitignored) and verified; a mismatch fails the script.
- **Deterministic.** The same inputs give byte-identical outputs: keys sorted, arrays in a documented order, numbers
  rounded to 3 decimal places, no timestamps. `<hash>` is the first 12 hex digits of the file's SHA-256. A test builds
  the fixtures twice and compares the bytes.
- **Validated.** Every output is parsed with the `core/schema/catalog.ts` schemas before it is written.
- **Reports.** Each script writes `tools/data/reports/<script>.json` (committed, small): input counts, items dropped
  per reason, output sizes raw/gzip/Brotli and, for UPC, the shard size distribution (min, median, p95, max).
- **Fixtures** are a strict subset of the full outputs (same keys, same content), chosen by
  `tools/data/fixtures/select.json`: about 200 foods covering every source and edge case, 3 UPC shards, about 60
  exercises (every anchor, tracking mode and load type), the full word list and about 1,000 blocklist entries. Unit
  tests and E2E specs rely only on fixture items, so they pass on both the fixture build and the full build.
- **Licences.** B2 writes `docs/DATA_LICENSES.md` and the attribution strings that About shows (ADR-0006 §5).

### 11.2 Foods
- Deduplicate on the normalized name (`core/text/normalize.ts`), preferring Foundation > SR Legacy > FNDDS.
- **Nutrient ids.** Verify each against the release's `nutrient.csv` and record the final mapping in the B2 note:
  - energy `1008` → `2047` → `2048` → `1062 ÷ 4.184` → `4P + 4C + 9F` (ADR-0006 §1);
  - protein `1003`; fat `1004` (else `1085`); carbs `1005` (else `1050`); fiber `1079`; sugars `2000` (else `1063`);
    added sugars `1235`;
  - saturated fat `1258`; trans fat `1257`; cholesterol `1253`; sodium `1093`; potassium `1092`; calcium `1087`;
    iron `1089`; vitamin D `1114` (else IU `1110` ÷ 40); vitamin C `1162`; alcohol `1018`.
  - A nutrient USDA doesn't report is absent, never 0.
- **Portions** come from `food_portion`: the label as USDA writes it (amount, unit, modifier), gram weight > 0, at most
  20 in USDA order. `RACC` and `undetermined` portions are dropped.
- Foods without a usable energy value are dropped and reported.

```ts
type CatalogFood = {
  key: `usda:${number}`; fdcId: number; source: 'foundation' | 'sr' | 'fndds';
  name: string; aliases: string[]; category: string | null;
  basis: 'g' | 'ml'; nutrients: Nutrients;         // per 100 g or per 100 ml
  portions: { label: string; amount: number }[];   // amount in basis units
};
// file: { format: 1, release: '2026-10-29', count, foods: CatalogFood[] }, sorted by key
```

### 11.3 UPC shards
- `normalizeGtin(code, format?)` in `core/nutrition/gtin.ts` keeps digits only, expands UPC-E to UPC-A, left-pads
  EAN-8, UPC-A and EAN-13 to 14 digits and validates the check digit. It returns `null` for an invalid code. The scanner
  (B5) passes the detected format; an 8-digit code without a format is tried as EAN-8 first, then as UPC-E.
- Keep the latest record per GTIN (by `available_date`, then the highest `fdcId`). The shard key is
  `shardKey(gtin14) = gtin14.slice(10, 13)`: the three digits before the check digit (ADR-0006 §3).
- Names and brands written in capitals become title case by a fixed, documented rule. Nutrients are the per-100 g or
  per-100 ml values; the basis is `ml` when the serving unit is a volume.
- Drop items without usable energy or with negative or non-finite values. The ±25% plausibility rule is **not** applied
  here: the client runs `core/nutrition/validate.ts` (B1b) and shows "Check the label" (ADR-0006 §3).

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
- Every catalog exercise must have at least one primary muscle. No images or videos (ADR-0006 §4).

```ts
type CatalogExercise = {
  id: string; name: string; aliases: string[];
  equipment: Equipment; loadType: LoadType; trackingMode: TrackingMode; movementPattern: MovementPattern;
  primaryMuscles: Muscle[]; secondaryMuscles: Muscle[]; unilateral: boolean;
  anchor: Anchor | null; kx: number | null;                  // both null, or both set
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
- `manifest.json`: `{format: 1, foods, exercises, words, blocklist, upc}`, where each bundle entry is
  `{url, sha256, count}` and `upc` is `{release, shardCount: 1000, baseUrl: '/data/upc/<release>/'}`. The catalog
  loader (§3.2) verifies each bundle's SHA-256 before loading it.

## 12. Service worker
B4a owns `src/sw.ts` and the `VitePWA` options. B8 owns the update UX in `app/pwa.ts`, whose hooks B0 created.
- **Precache** (`precacheAndRoute(self.__WB_MANIFEST)`): the app shell (B0's globs) plus `data/*.json`, meaning the data
  manifest and the hashed foods, exercises, words and blocklist bundles. Set `globIgnores: ['data/upc/**']` and raise
  `maximumFileSizeToCacheInBytes` to 8 MiB, because the raw foods bundle exceeds Workbox's 2 MiB default.
  - Precaching ties each data release to an app release. A new worker activates only once its bundles are
    downloaded, and the app can load them from the cache offline (ADR-0006 §1).
- **zxing:** B5 imports `zxing_reader.wasm` with Vite `?url` (hashed, so the `wasm` glob precaches it) and passes it
  to `setZXingModuleOverrides({locateFile})`, because the CSP blocks the default CDN URL.
- **UPC shards:** `CacheFirst` for same-origin `/data/upc/<release>/…` in the cache `upc-<release>`, with
  `ExpirationPlugin({maxEntries: 200})`. The build injects the release from `public/data/manifest.json` as
  `__UPC_RELEASE__`; `activate` deletes the other `upc-*` caches.
- **Navigation:** a `NavigationRoute` to the precached `/index.html`, with a denylist of `/api/` and `/data/`.
- **Not handled:** `/api/*` and every cross-origin request (Open Food Facts). They are network-only and never cached.
- **Updates** (ADR-0001), prompt mode:
  - `registration.update()` runs at start, on `visibilitychange → visible` at most once an hour, and from Diagnostics.
  - When a new worker is waiting, `useUpdateAvailable()` shows "Update ready · Restart". `applyUpdate()` posts
    `SKIP_WAITING` and reloads on `controlling`.
  - During an active workout the toast becomes "Update installs after your workout" in the workout bar. Nothing
    reloads until the workout ends.
  - `clientsClaim()` matters only for the first install (B0).
- The service worker never opens IndexedDB and handles no other requests. B9 adds a `push` handler.

## 13. Security and privacy
Build tasks implement these controls; Q2 verifies each one (§14).

**What leaves the device**

| Destination | What | When |
|---|---|---|
| Our server | Encrypted records; record ids, seqs, sizes, deleted flags and timestamps; username; salt, KDF parameters and wrapped keys; session device names | Only with an account |
| Our server | Requests for static files, including which UPC shard was fetched (3 digits of a barcode, 1 of 1,000) | Normal use |
| Our server, transiently | The IP address: rate limits store only `HMAC(PEPPER, ip)`, rows deleted within a day; IPs are never logged | Account actions |
| Open Food Facts | The barcode or search text, and the IP | Only after consent (`settings.privacy.offLookups`) |
| Anyone else | Nothing: no analytics, telemetry, crash reporting, third-party fonts, CDNs or OFF images | Never |

**Threat model**

| Threat | Mitigation |
|---|---|
| Server database stolen | Ciphertext only. Guessing a passphrase also needs `WRAP_KEY` and `PEPPER` (Worker secrets) and costs one Argon2id (64 MiB, t = 3) per guess (ADR-0005) |
| Malicious server operator | Can't read or forge records: AES-GCM with AAD `castiron:rec:v1\|userId\|recordId\|dekGen` binds each blob to its user, id and key generation, so a swapped blob fails to decrypt and goes to `foreign`. It can replay old blobs (merge ignores older HLCs) or withhold data (availability only) |
| Malicious deploy of the app itself | The known limit of E2E on the web. Mitigated by open source, self-hosting, user-applied prompt-mode updates and a strict CSP |
| XSS | React escaping. No `dangerouslySetInnerHTML`, `eval` or `new Function` (lint-enforced). CSP `script-src 'self' 'wasm-unsafe-eval'` with no inline scripts. Remote text (OFF, USDA) is rendered as plain text |
| CSRF | `__Host-sid` cookie with `SameSite=Strict`; Origin or `Sec-Fetch-Site` check on every non-GET; JSON-only bodies |
| Account enumeration | Deterministic fake salt for unknown users; one uniform `unauthorized`; rate limits on prelogin and register |
| Online guessing | Per-IP and per-username limits with doubling lockouts (§9.6) |
| Lost or stolen device | The OS protects data at rest (passcode, disk encryption). The DEK is a non-extractable `CryptoKey`. Sessions can be revoked from another device (AC-6) |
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
| UI | U1, B5–B8 | Testing Library with `fake-indexeddb`; axe on each screen; keyboard paths |
| E2E | Q1; each feature task adds its journeys | Playwright on `desktop-chromium`, `iphone-webkit` and `desktop-webkit`: the PRD journeys, offline use (context offline after load), two-context sync against the local Node server, axe on every main screen, and a global hook that fails a test on any console error or `securitypolicyviolation` |
| Visual | Q3 | Screenshots of every main screen at 390×844 and 1440×900, dark theme only |

## 15. Development, build and deploy

| Command | Does |
|---|---|
| `npm run dev` | Vite on 5173 (proxies `/api`) and the Node server on 8787 (B0) |
| `npm run dev:worker` | `wrangler dev --local` on 8787 with a local D1 (needs a build) (B0) |
| `npm run dev:secrets` | Writes a gitignored `apps/server/.dev.vars` with random `PEPPER` and `WRAP_KEY` (B3) |
| `npm run data:build`, `data:ensure` | §11 |
| `npm run ci` | format → lint → typecheck → coverage → build → e2e → audit (B0) |

- **Versions.** The root `package.json` version is the app version. Vite defines `__APP_VERSION__`, and the server
  reports its version in `/api/health`.
- **Production build:** `npm run data:build` (full data, about 450 MB of cached downloads), then `npm run build`.
- **iPhone testing** needs HTTPS for the service worker and `crypto.subtle`. The options are mkcert with its root CA
  installed on the iPhone, Tailscale Serve, or a `workers.dev` preview (needs the user's Cloudflare login). This is a
  user decision (§19 #14). Until then, iPhone checks run on Playwright WebKit (`iphone-webkit`).
- **First deploy**, only with the user's explicit OK and their own Cloudflare login:
  1. `wrangler d1 create castiron`, then put the id in `wrangler.jsonc`.
  2. Generate `PEPPER` and `WRAP_KEY` locally and set them with `wrangler secret put`. The operator must keep an
     offline copy: losing `WRAP_KEY` makes every account unrecoverable.
  3. `wrangler d1 migrations apply castiron --remote`, then `wrangler deploy`, then set `ORIGIN`.
  4. Smoke test: `/api/health`, sign-up, sync between two browsers.
- **Self-hosting:** Node 26 runs `apps/server/src/node.ts` behind Caddy (automatic TLS), with the SQLite file
  replicated by Litestream and the §9.8 variables in an env file. L1 writes the guide.
- **Backups:** D1 Time Travel (point-in-time restore within the plan's retention window), plus each user's own JSON
  export.

## 16. Performance budgets and accessibility
**Budgets** (ADR-0002):

| Budget | Measured by | Owner |
|---|---|---|
| Initial JS ≤ 200 KB gzip | `scripts/check-bundle.ts` after `npm run build`, in CI | U1 creates; every task keeps it green |
| LCP < 2 s | Lighthouse mobile profile on `/today` against the production build | Q4 |
| Food search p95 < 50 ms | Benchmark over the full 13.6k-food bundle on desktop Chromium; fixtures in CI | B5 |
| Today and diary queries < 50 ms | A seeded heavy profile (2 years: about 15k diary entries, 20k sets) | B4a (helpers), Q4 |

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
- `lib/log.ts` exports `log(level, area, code, data?)`. It writes to the `diagnostics` ring (500 rows) and, in
  development, to the console. `data` holds only numbers, codes and ids.
- Captured automatically: `window.onerror`, `unhandledrejection`, the React error boundary, worker `error` events, sync
  errors, service worker lifecycle events and the `persist()` result.
- `/diagnostics` (B8, PL-4) shows:
  - app version and build hash; service worker state and any waiting version;
  - storage estimate and `persisted`; Dexie version and row counts per store; catalog release and hashes;
  - sync status, cursor, outbox count, `pendingBatch` size, last error and the `needsAttention` reason;
  - `meta.clock`, the first 4 hex digits of the nodeId, the `foreign` count, and the last 100 log lines.
- Actions: Copy report, Sync now, Reload data bundles, Clear caches (service worker caches only), Check for update,
  Retry unreadable records.
- The report never includes record contents, keys, the passphrase, the recovery key, cookies or the username.

## 18. Build plan
Each task gets `docs/task-specs/<ID>.md` (shared rules in `_build-common.md`) and writes `docs/notes/<ID>.md`. A model
from a different family reviews each task's output before the coordinator merges it.

| Task | Scope | Depends on | Primary model / fallback |
|---|---|---|---|
| B0 | Monorepo scaffold, CI, headers, adapters | — | done (`7491783`) |
| C0 | Coordinator: `core/schema/common.ts` from §4.8, so wave 1 shares one set of types | B0 | coordinator |
| A1v | Independent review of this document against the ADRs, PRD and research | — | gemini-4-carbon-high / codex high |
| D1 | Design system, information architecture and screen specs in `docs/design/` | PRD | gemini-4-neon-high / claude-sonnet-5-5-high |
| B1 | Core schemas and sync primitives (§4) | C0 | claude-opus-5-5-high / codex high |
| B1b | Core domain math: nutrition, training, body, quick-add (science.md) | C0 | codex high / claude-opus-5-5-high |
| B2 | Data pipeline (§11) | C0 | gemini-4-carbon-high / gemini-4-neon-high |
| B3 | Server (§8–9) | B0 | claude-opus-5-5-high / codex high |
| U1 | Shell, design-system components, registry, Today, More, bundle check | D1 | gemini-4-neon-high / claude-sonnet-5-5-high |
| B4a | Web data layer, catalog loader, service worker (§5, §6, §12) | B1, B2 | claude-opus-5-5-high / gemini-4-carbon-high |
| B4b | Sync engine, crypto worker, account logic (§7, §10) | B4a, B3 | claude-opus-5-5-high / Claude via `--agent claude` |
| B5 | Nutrition: diary, search worker, scanner, foods, recipes, meals | U1, B4a, B1b, B2 | claude-sonnet-5-5-high / gemini-4-neon-high |
| B6 | Training: logger, routines, programs, exercises, rest timer | U1, B4a, B1b | gemini-4-neon-high / claude-sonnet-5-5-high |
| B7 | Onboarding, targets, check-ins, body, progress, wellbeing | U1, B4a, B1b | claude-sonnet-5-5-high / gemini-4-neon-high |
| B8 | Account, settings, data, about, diagnostics, install and update UX | U1, B4b | gemini-4-carbon-high / claude-sonnet-5-5-high |
| B9 | Web Push for the rest timer (Should) | B6, B3 | chosen at dispatch |
| Q1 | E2E journeys across all features | B5–B8 | gemini-4-hydrogen-high |
| Q2 | Security review (§13) | B4b, B8 | gemini-4-carbon-high, verified by claude-opus-5-5-high |
| Q3 | UX review with screenshots | B5–B8 | chosen at dispatch |
| Q4 | Performance and accessibility (§16) | B5–B8 | gemini-4-carbon-high |
| L1 | User guide, self-hosting and deploy docs | Q1–Q4 | chosen at dispatch |

```mermaid
flowchart LR
  B0 --> C0
  C0 --> B1
  C0 --> B1b
  C0 --> B2
  B0 --> B3
  PRD --> D1
  D1 --> U1
  B1 --> B4a
  B2 --> B4a
  B4a --> B4b
  B3 --> B4b
  U1 --> B5
  U1 --> B6
  U1 --> B7
  B4a --> B5
  B4a --> B6
  B4a --> B7
  B1b --> B5
  B1b --> B6
  B1b --> B7
  B2 --> B5
  U1 --> B8
  B4b --> B8
  B6 --> B9
  B3 --> B9
  B5 --> Q["Q1-Q4"]
  B6 --> Q
  B7 --> Q
  B8 --> Q
  Q --> L1
```

## 19. Open items and claims to verify
Numbers are stable; other sections cite them.

| # | Item | Who checks |
|---|---|---|
| 1 | D1 and `node:sqlite` both run the §9.3 SQL as written (`UPDATE … RETURNING`, `json_each`, the upsert `WHERE`) | B3 |
| 2 | D1 `batch()` is atomic: one failing statement rolls back the whole batch | B3 |
| 3 | Argon2id (64 MiB, t = 3) takes under 1.5 s on a real iPhone | B4b; needs the user's iPhone |
| 4 | `workers.dev` is on the Public Suffix List, so `__Host-` cookies are isolated without a custom domain | B3 |
| 5 | The 64 KiB `keepalive` body limit and `pagehide` behaviour in an iOS Home Screen app | B4b |
| 6 | Dexie `liveQuery` refreshes across tabs on its own (fallback: the `castiron-data` channel) | B4a |
| 7 | Web Locks work in iOS 18.4+ standalone mode | B4a |
| 8 | Self-hosted zxing-wasm runs under the CSP; whether camera permission persists in standalone mode | B5 |
| 9 | iOS `persist()`, quota and the Home Screen exemption from the 7-day storage wipe | B4a |
| 10 | iOS 18 `<input type="checkbox" switch>` haptics fire from script | B6 |
| 11 | UPC shard sizes stay within Workers static asset limits (file count and per-file size) | B2 |
| 12 | iOS Web Push for the rest timer | B9 |
| 13 | Science heuristics flagged in science.md (strength thresholds, `kx`, freshness constants) | product; calibrate after launch |
| 14 | User decisions before deploy: Cloudflare login, origin name, iPhone HTTPS test method | user |
