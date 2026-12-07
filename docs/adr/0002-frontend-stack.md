# ADR-0002: Frontend stack, monorepo layout and tooling

- Status: Accepted (2026-12-06)
- Inputs: `docs/research/data-and-libs.md` (R7) §2, §4–6; `docs/research/platform.md` (R4) §4; ADR-0001, ADR-0003

## Context
- We need one PWA for iPhone and desktop (ADR-0001). It must be local-first on Dexie (ADR-0003), TypeScript
  strict, WCAG 2.2 AA, responsive from 390×844 to 1440+, and fast on a mid-range iPhone.
- Several AI workers build it in parallel, so module boundaries and conventions must be explicit.
- Everything must be free/OSS. Versions below were checked with `npm view` on 2026-12-06 (R7 §5).

## Decision

### 1. Monorepo (npm workspaces, Node 26.14 LTS, npm 11)
```
apps/web        @castiron/web     React PWA (Vite)
apps/server     @castiron/server  Hono API: Cloudflare Worker + Node entry points (ADR-0004)
packages/core   @castiron/core    pure TypeScript domain + sync logic, shared by web and server
tools/data      @castiron/data    ETL that builds the food/UPC/exercise bundles (ADR-0006)
```
- **`packages/core` is pure.** No DOM, no Dexie, no Node APIs. The only globals it may use are
  `crypto.randomUUID`/`getRandomValues`. Subpath exports:
  - `schema`: entity types + Zod 4 schemas
  - `nutrition`, `training`, `body`: calculators from `docs/research/science.md`
  - `sync`: HLC, merge, protocol schemas
  - `units`
  - `text`: natural-language food/set parsers

  Each calculator is a pure function with unit tests that use the science.md worked examples as test vectors.
- **`apps/web` layout:**

  | Folder | Contents |
  |---|---|
  | `src/app/` | Shell, routes, providers |
  | `src/ui/` | Design-system components and tokens |
  | `src/db/` | Dexie schema, repositories, migrations |
  | `src/sync/` | Engine, crypto client |
  | `src/workers/` | `search.worker.ts`, `crypto.worker.ts`, `barcode.worker.ts` |
  | `src/features/<area>/` | Areas: `nutrition`, `training`, `progress`, `body`, `onboarding`, `settings`, `account` |
  | `src/lib/` | Small shared helpers |
- **Dependency rules:**
  - Features import `ui`, `db`, `lib` and `core`. They never import another feature's internals (only its
    `index.ts`).
  - Only `db/` and `sync/` touch Dexie tables directly.
  - Nothing imports from `apps/server`.
- **TypeScript:**
  - Flags: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`,
    `erasableSyntaxOnly`.
  - Erasable syntax only: no enums, no namespaces, no parameter properties. Relative imports carry the `.ts`
    extension, so Node 26 can run server/core source directly with built-in type stripping. B0 verifies this through
    workspace symlinks; the fallback is an esbuild bundle for the Node server.
  - Use the **newest TypeScript that `typescript-eslint` officially supports**: 7.0.x if supported, otherwise the
    latest 6.x/5.9. B0 records the choice.
- **Pinning:** exact versions (`save-exact=true` in `.npmrc`), with `package-lock.json` committed. `engines.node`
  is `>=26.14`.

### 2. Web app libraries
| Concern | Choice (version) | Notes |
|---|---|---|
| UI runtime | React 19.3 + React DOM | Function components + hooks only |
| Build | Vite 8.4 + `@vitejs/plugin-react` 6.3 | Code-split per route; workers via `new Worker(new URL(...), {type:'module'})` |
| PWA | `vite-plugin-pwa` 2.0, **`injectManifest`** strategy, `workbox-window` 7.4 | A hand-written TS service worker keeps control of caching and the future push handler |
| Routing | TanStack Router 1.171, **code-based route tree** (no codegen) | Search params validated with Zod, e.g. `?date=YYYY-MM-DD` |
| Local data | Dexie 4.4 + `dexie-react-hooks` 4.4 | `useLiveQuery` is the only way the UI reads user data |
| Validation | Zod 4.6 | Shared from `@castiron/core/schema` |
| Styling | Tailwind CSS 4.3 (`@tailwindcss/vite`) | Design tokens are CSS custom properties in `src/ui/tokens.css`, from D1. Light/dark via `prefers-color-scheme` plus a manual override (`data-theme`) |
| Accessible primitives | **React Aria Components 1.23**, the only headless library | No Radix, so we don't mix two focus/overlay systems |
| Icons | `lucide-react` (ISC) | Tree-shaken named imports |
| Dates | `date-fns` 4 | Diary days are local `YYYY-MM-DD` strings (see ARCHITECTURE) |
| Charts | **uPlot 1.6** for dense time series; **hand-rolled SVG** for small charts (rings, 7-day bars, muscle maps) | Every chart has a text summary and a data-table toggle |
| Search | MiniSearch 7.2 in `search.worker.ts` | ADR-0006 |
| Barcode | `barcode-detector` 3.2 ponyfill + self-hosted `zxing-wasm` reader | In `barcode.worker.ts`; ADR-0006 |
| Crypto | WebCrypto (AES-GCM, HKDF) + `hash-wasm` Argon2id | In `crypto.worker.ts`; ADR-0005 |
| Worker RPC | `comlink` 4.x (verify license/version in B0), or a typed `postMessage` helper of under 80 lines | — |
| Motion | CSS transitions first; `motion` 15 allowed for gestures/layout | Everything respects `prefers-reduced-motion` |

- **Not by default:** TanStack Query, zustand, form libraries, CSS-in-JS, UI kits. A worker may add one only by
  justifying it in their task note. Remote lookups (UPC shards, Open Food Facts, account endpoints) use small typed
  fetch helpers with timeouts and retries.
- **Fonts:** a system font stack (SF Pro on Apple, Segoe UI Variable on Windows), or one self-hosted OFL font under
  100 KB. No font CDNs (CSP, ADR-0005). Numbers use `font-variant-numeric: tabular-nums`.
- **Language:** English UI at MVP. Units are metric/imperial, and numbers/dates go through `Intl`. Strings live with
  their components; no i18n framework yet.

### 3. Quality tooling
- **Unit tests:** Vitest 5 (+ `@vitest/coverage-v8`), Testing Library 16, `fake-indexeddb`, `fast-check` for
  property tests (sync/merge, calculators, parsers). Component tests run in jsdom.
- **E2E tests:** Playwright 1.65 with these projects:
  - `desktop-chromium` (1440×900)
  - `iphone-webkit` (`devices['iPhone 15 Pro']`)
  - `desktop-webkit`

  Run `@axe-core/playwright` on every primary screen in light and dark.
- **Lint and format:** ESLint 10 flat config + `typescript-eslint` (strict-type-checked) + `eslint-plugin-react-hooks`,
  plus `eslint-plugin-jsx-a11y` if it supports ESLint 10 (otherwise axe tests carry a11y). Prettier 3 formats; no
  stylistic lint rules.
- **Root scripts:** `dev`, `build`, `test`, `e2e`, `lint`, `typecheck`, `format`, and **`ci`**, which runs all of
  them in order. There is no remote CI (no git remote), so `npm run ci` is the merge gate for every build task.
- **Coverage gates:** `packages/core` ≥ 90% lines; sync code ≥ 90% branches; `apps/web` ≥ 70% lines.

### 4. Budgets (checked in Q4)
| Budget | Limit |
|---|---|
| Initial route JS | ≤ 200 KB gzip, excluding lazy routes, workers and WASM |
| LCP (iPhone 15 Pro emulation, 4G throttling) | < 2.0 s |
| Food search p95 over the bundled foods | < 50 ms |
| Logging a set or a food | ≤ 2 taps from the active screen, with no network wait |

## Consequences
- One language end to end. Pure `core` code is testable without browsers and shared with the server.
- React Aria + Tailwind gives accessible behaviour, but we build our own visual components (D1 specifies them).
- No codegen, no ORM, no state library: fewer moving parts for parallel workers.

## Alternatives
- **Svelte/SolidJS:** smaller bundles, but weaker accessible-primitive ecosystem; React has the most mature a11y
  libraries.
- **Next.js/Remix:** server-first frameworks; we are offline-first with a static shell.
- **Radix UI:** good, but React Aria's touch/keyboard/i18n handling is stronger; one library only.
- **Recharts/ECharts:** Recharts is DOM-heavy above ~1k points; ECharts is ~150–300 KB.
- **pnpm/Turborepo:** not installed; npm workspaces are enough at four packages.

## Verification
| Owner | Check |
|---|---|
| B0 | `npm run ci` green on the empty scaffold (lint, typecheck, unit, build, Playwright Chromium + WebKit smoke with axe). |
| B0 | TypeScript/typescript-eslint compatibility decision recorded. Node runs `apps/server` TS source via type stripping through workspace symlinks, or the fallback is in place. |
| Q4 | Budgets in §4 measured and recorded. |

## Amendments

### 2026-12-06 — Dark-only theme, axe gate and feature areas (A1x)
- **§2 Styling (line 66):** Replaced `"Light/dark via prefers-color-scheme plus a manual override (data-theme)"` with
  one dark theme (`color-scheme: dark` on `:root`, lavender accent `#b8a6f8`) with no theme setting, no
  `castiron.theme` storage key and no `theme-init.js`. Increased contrast comes from `prefers-contrast: more` plus
  the `[data-contrast='more']` mirror, and `forced-colors: active` rules are kept (user decision, 2026-12-06;
  `docs/task-specs/D2.md`, `docs/notes/D2.md`, commit `6d13007`).
- **§3 E2E axe check (line 93):** `"on every primary screen in light and dark"` becomes `"on every primary screen"`,
  enforced with zero violations at any impact level across WCAG 2.0–2.2 A/AA tags plus `best-practice` on primary
  screens and open dialogs (`e2e/support/test.ts:12,75`, `docs/notes/U1.md`, commit `c760e94`).
- **§1 Web layout (line 39):** `src/features/<area>/` also includes `today` and `targets` (`docs/ARCHITECTURE.md` §2,
  `docs/notes/A1v.md` issue 6, `docs/notes/S1.md:74`).
