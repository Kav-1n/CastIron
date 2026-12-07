# Feature task — common rules (B5a, B5b-1, B5b-2, B5c, B6a, B6b-1, B6b-2, B7a1, B7a2, B7b, B7c, B8)

Read `docs/task-specs/_build-common.md` first; everything in it applies. This file adds what every feature task
shares. Your own spec (`docs/task-specs/<ID>.md`) wins where the two differ.

## What you build on
All of this is merged into your base branch before you start.

| Layer | Where | Read |
|---|---|---|
| Design | `docs/design/` (D1) | `README.md`, `ia.md`, `components.md`, `content.md`, `tokens.md`, and your `screens/<area>.md` in full |
| Shell, UI kit, registry | `apps/web/src/{app,ui,lib}` (U1) | `apps/web/src/app/README.md` (how to add routes and contributions), `docs/notes/U1.md` |
| Local data layer | `apps/web/src/db` (B4a) | `db/index.ts` (the only public entry), `docs/notes/B4a.md` |
| Schemas and sync primitives | `packages/core/src/{schema,sync}` (B1) | the tables you use in `schema/tables/`, `docs/notes/B1.md` |
| Domain math | `packages/core/src/{nutrition,training,body,text}` (B1b) | `docs/notes/B1b.md` and the functions your spec names |
| Catalog data | `tools/data`, `core/schema/catalog.ts` (B2) | `docs/notes/B2.md`: how to build the fixture bundles for dev and E2E |
| Sync and account API | `apps/web/src/sync` (B4b) | `sync/index.ts`, `docs/notes/B4b.md` (B8 only) |

Also read these parts of `docs/ARCHITECTURE.md`:

| § | What |
|---|---|
| §2.1 | Import rules (enforced by ESLint) |
| §3.3 | Routes. The paths are fixed: deep links and bookmarks depend on them |
| §3.4, §3.5 | The contributions registry; where state lives |
| §4.8, §4.9 | Shared value types; the synced tables and their fields |
| §5.2, §6 | The write path; derived data and its owners |
| §16 | Budgets and accessibility (binding) |

Read your PRD §6 stories in full, plus PRD §1 (principles).

## Architecture rules
1. **Your folder.**
   - Code lives in `apps/web/src/features/<area>/`, in the sub-folders your spec names.
   - You plug into the app only through `contributions` in `features/<area>/index.ts`: routes, Today cards, quick
     actions, settings sections, shell slots and commands.
   - Import another feature only through its `index.ts`, and only the exports its spec or note lists.
2. **Data.**
   - Read with the `db/` hooks. Put feature-specific queries in `features/<area>/data.ts`.
   - Write only through the `db/` write API: `put`, `remove`, `restore`, `putMany`, `upsertByKey`. Never import
     `dexie`.
   - Deletes and moves offer **Undo** for at least 5 s, through `remove` → `restore`.
   - The targets that apply to a day come from B4a's day-targets helper. Never re-derive them from `checkIns` yourself.
   - **IndexedDB reads (K25):** on hot paths (boot, Today, diary, active workout, search) read each store in its own
     transaction, in parallel where useful, never one read transaction spanning many stores. In WebKit one read
     transaction over ~20 stores costs ~230 ms against 11–46 ms for separate ones (`docs/KNOWN_ISSUES.md` K25).
3. **Math lives in core.**
   - Use B1b's functions. Never re-implement a formula in a component or hook.
   - If core lacks a pure function you need, add it in a **new** file in `packages/core` with tests, but only where
     your spec allows it. Otherwise propose it in your note.
4. **Derived data.** Use `getDerived` / `useDerived` for the ARCHITECTURE §6 keys you own, each with an exported
   `calcVersion` constant. Bump it whenever its algorithm changes.
5. **URLs.**
   - Paths exactly as ARCHITECTURE §3.3.
   - Every search param is validated in the route's `validateSearch` with a plain parser, not Zod (route definitions
     are eager code, see Bundle below). The parser never throws, drops unknown values and caps string length, so a
     hand-edited link still opens the page; unit-test it. `apps/web/src/app/README.md` has an example.
     - It returns every key the route owns, as `undefined` when missing or invalid (fields typed `key?: T | undefined`).
       TanStack Router builds a route's search as `{ ...parentSearch, ...validated }` and the root route's search is
       the raw URL search, so a key the parser leaves out keeps its raw value (B6a review, issue 4).
     - Values arrive typed (`?q=1234` is the number 1234, `true` a boolean, a repeated key an array): a string param
       accepts a string, or a finite number or boolean converted with `String()`.
     - Pages read the parsed value (`useSearch()` on the route, or the parser applied to `useSearch({ strict: false })`),
       never a cast of the raw object. Add an E2E check that opens hand-edited URLs (an over-long string, an unknown
       enum value) and sees them dropped.
   - The selected day, tab and filters live in the URL, so reload and back/forward keep them.
6. **UI.**
   - Build from U1's `ui/` components and tokens. No hard-coded colours, sizes or font stacks.
   - If a component you need is missing, build it in your feature's `components/` folder and list it in your note as a
     candidate for `ui/`. Don't edit `ui/`.
   - Icons come from `lucide-react`. Charts go only through U1's chart wrapper.
   - **Bundle:** the initial-route budget is 200 KB gzip (`npm run check:bundle`, part of `npm run ci`), and a
     feature task never raises it. B4c cut the initial route to 165.31 KB (`62b9778`); the five F1 features add
     roughly 17 KB as they merge, and what is left is shared by every remaining feature, so keep eager code small. A
     feature's `index.ts` holds only metadata, `lazy()` components and re-exports for other features; screens, Today
     cards, settings sections, heavy libraries and data load on demand. Your hand-off note reports the initial-route
     gzip size before and after your change.
     - The bundler (Rolldown) puts a module in the entry chunk when code the entry runs imports it statically, as
       soon as any lazy chunk uses it. The entry runs your `contributions` (through `app/registry.ts`) and
       everything they reference statically: commands, Today cards, settings sections and route definitions. None
       of that imports from `@/db`; commands and contributions that need data call `await import('@/db')` or live
       in a lazy chunk. Pure re-exports in `index.ts` for other features and type-only imports are fine, for
       example `export { useWeightTrend } from './data'`: `apps/web` declares `sideEffects`, so the entry skips
       re-exports it doesn't use. Check it in your build: none of your data modules may appear in the entry chunk
       (search `apps/web/dist/assets/index-*.js` for a string only they contain, or use a sourcemap build).
     - Eager code, and any module whose exports eager code calls or reads, imports no values from
       `@castiron/core/schema` or `zod`: the schema barrel loads Zod and every table schema. Type-only imports are
       fine, and so is a re-export that eager code doesn't use. Take constants such as table names and defaults from
       the Zod-free `@castiron/core/schema/base` (B4c); only lazy validation code imports
       `@castiron/core/schema`. B4c's `check:bundle` guard fails the build, naming the modules, if Zod or any
       `packages/core/src/schema/tables` module reaches the initial route. A synchronous `initialRouteRedirect` may
       call `getBootSnapshot` from `@/db` (it is in the entry already).
     - Import `ui/` components by file (`@/ui/Button`), never through the `@/ui` barrel.
     - If `check:bundle` fails although your own eager code is small, find which shared modules moved into the
       entry chunk and ask the coordinator. Don't edit `ui/`, `db/`, `main.tsx` or `app/boot.ts` to fix it.
7. **Words and numbers.**
   - Every string follows `docs/design/content.md`. WB-1 applies everywhere: no good or bad foods, no "earn/burn", no
     red over-target alarms, no failure streaks, no weight projections.
   - **Numbers-light (WB-2):** when `settings.wellbeing.numbersLight` is on, your screens hide every energy value
     and every body-weight value, exactly as the Numbers-light rule in `docs/design/content.md` says (the single
     source). Habits, macros, micronutrients and training stay; weekly check-ins pause.
   - Format numbers and units only with `lib/format.ts`, in the user's units (kg/lb, kcal/kJ, ml/fl oz).
   - **Numeric input:** every free-typed number uses U1's `TextField` with `inputMode="decimal"`, reads the text
     with `parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) })` from `@castiron/core/text`
     (grouped or mixed strings such as `1.234,5` are rejected) and pre-fills with
     `new Intl.NumberFormat(locale, { useGrouping: false })`. U1's `NumberField` is only for steppers and sliders,
     with `formatOptions={{ useGrouping: false }}`, and works on numbers directly.
8. **Offline.** Everything works offline. The only network calls a feature makes are consented Open Food Facts
   lookups (B5b) and the sync/account API through `sync/` (B8).
9. **Layouts.**
   - iPhone 390×844 and desktop 1440×900, exactly as your screen spec.
   - Desktop split panes use U1's `SplitPane`.
   - Respect safe areas in standalone mode. Reflow at 320 px width and at 200% zoom.
10. **Accessibility (WCAG 2.2 AA).**
    - React Aria for every interactive control; visible focus; 44×44 px targets; reduced motion respected.
    - Focus moves to the page heading on route change, and back to the trigger when a dialog or sheet closes.
    - Announcements per §16 through U1's live-region helpers.

## Pitfalls from the F1 reviews
Each of these failed an F1 review (`docs/notes/<ID>-review.md`). Check your work against the list before you send
worker_done; reviewers check it too.
- **Clock and duration fields:** the iPhone keypad that `inputMode="numeric"` opens has no `:` or `.`, so a field
  that needs one (a clock time, mm:ss) doesn't use it, unless the field inserts the colon itself. A clock field
  accepts `H:MM`, `HH:MM`, `H.MM`, `HH.MM` and 3 or 4 bare digits (`730` is 07:30), and shows `HH:MM` on blur (B5a
  issue 1, B6a issue 7).
- **Heading order:** a sheet or section continues the page's heading levels without skipping one (no h1 → h3), and
  the levels can differ between the iPhone and desktop layouts. Run axe with each sheet open at both sizes (B5a
  issue 2).
- **Lazy chunks:** `React.lazy` keeps a rejected import, so an error boundary's "Try again" must create a fresh lazy
  component to load the chunk again (or reload the page where the browser keeps the failed import). Test it with
  the network off, then on (B5a issue 3).
- **One write per user action:** never write a record on every keystroke. Keep a draft and write once when the user
  commits it. Serialize writes to the same record, find records by id (never by list position), and include a
  typed but unsaved value in the write that a ✓ button or a shortcut makes (B6a issues 1–3).
- **Side effects after a write:** start a timer, toast, sound or navigation only after the write succeeded (B6a
  issue 5).
- **Validate before storing:** an empty or invalid value (a cleared date field) never reaches IndexedDB, and a page
  still renders when a stored row is malformed (B7a2 issue 1).
- **Every async state ends:** a load or computation that fails shows an error state with a retry, never a skeleton
  forever (B7a2 issue 5). While the catalog loads, show a skeleton and a neutral accessible name, never raw ids (B6a
  issue 9).
- **Reuse shared reads and math:** day totals come from B4a's `nutritionDaily` and unit conversions from
  `@castiron/core/units`; never a second aggregation or an inline conversion constant (B5a issue 6, B6a issue 8).
- **Numbers-light on every screen:** goal words (Lose, Gain) and energy units go too, not only the numbers; test
  each of your screens with it on (B7a1 issue 1).
- **Multi-step flows:** when an earlier step changes, recompute what later steps derived from it; finishing or
  skipping steps never keeps a stale value (B7a1 issues 2 and 3).
- **Charts and controls:** axis labels, series styles and excluded points match the table or list next to the
  chart, and a control does what its label says (B7a2 issues 2 and 3).
- **Public exports:** everything your note calls public is exported from `features/<area>/index.ts` (B7a2 issue 4).
- **Busy buttons:** use `isDisabled`, not `isPending`, on a button that navigates away or closes a modal
  (`docs/KNOWN_ISSUES.md` K33).
- **E2E:** Playwright serves the production build, so run `npm run build` before you run E2E on its own. In WebKit,
  wait for `networkidle` before navigating away from a page that just loaded: navigating cancels the idle catalog
  fetch, and WebKit reports that as an error (see `e2e/shell.spec.ts`).

## Tests (definition of done)
- **Unit and component (Vitest + Testing Library).**
  - Every query and pure helper you write.
  - Every screen in its key states: empty, loaded, long content, numbers-light, error, and offline where relevant.
- **E2E (Playwright, Chromium and both WebKit projects).**
  - Import `test` and `expect` from `e2e/support/test.ts` (U1), never from `@playwright/test`. Its auto fixture
    fails any test during which the page logs a `console.error`, throws a `pageerror`, or reports a Content Security
    Policy violation (U1f), unless the test declares that message as expected through the fixture's allow option.
  - At least one test per **Must** story in your scope, in `e2e/<area>-*.spec.ts`.
  - Each test title starts with its story id in brackets, one bracket per id, for example
    `[NU-2] edit amount and undo a delete` (ARCH §14).
  - Seed data through the app's own UI or `seedRecords(page, records)` from `e2e/support/seed.ts` (B4a). It imports
    through `importData`, so records keep their stamps and reach the outbox when signed in. Never write IndexedDB
    directly; `db/testing/seed.ts` is only Q4's perf profile and bypasses the outbox.
  - Open your feature's route directly (for example `page.goto('/food')`), not `/`. Once B7a1 is on integration,
    `/` sends a first-run user (no `settings.onboardingCompletedAt` and no records) to `/welcome`; deep links never
    redirect. A test that asserts `/` → `/today` first seeds a returning user through `seedRecords` (a settings row
    with `onboardingCompletedAt`).
  - Run at 390×844 (the `iphone-webkit` project's viewport; `playwright.config.ts` overrides the iPhone 15 Pro
    descriptor's 393×659), and also at 1440×900 wherever the layout differs.
  - Where D1 sets a speed target for your area (taps to log a set, a recent food, a quick add, today's workout),
    write a test that performs it with exactly that many taps.
- **axe:** `expectNoAxeViolations(page)` from `e2e/support/test.ts` (WCAG 2.0–2.2 A and AA tags plus
  `best-practice`, violations of every impact) passes on each of your primary screens and with each dialog or sheet
  you add open. Disable a rule only for a confirmed false positive, with a code comment giving the reason.
- **Coverage:** add `'apps/web/src/features/<area>/**': { lines: 80 }` to the thresholds in the root
  `vitest.config.ts` for each area your spec's Allowed paths name, if it has no line yet. Touch only those lines.
- **Screenshots for the reviewer:** save PNGs of each primary screen at 390×844 and 1440×900 to
  `.shots/<ID>/` in your worktree (gitignored). List them in your note.
- `npm run ci` is green at your final commit.

## Hand-off note additions
Besides the hand-off items in `_build-common.md`, `docs/notes/<ID>.md` must include:
- a **story → test table**: story id → test file and test name;
- the public exports you added to `features/<area>/index.ts`, with one line each on what they are for;
- `ui/` candidates, core proposals and design deviations, each with the reason.

## Shared files
Every feature task may also edit, beyond its spec's paths:
- its own `apps/web/src/features/<area>/index.ts`;
- new `e2e/<area>-*.spec.ts` files;
- the coverage line(s) your spec's Allowed paths name, in the root `vitest.config.ts`;
- `docs/notes/<ID>.md`.

Never edit these unless your spec says so: `app/`, `ui/`, `db/`, `sync/`, `lib/`, `sw.ts`, other features' folders,
root configs, `packages/core`. Edit `package.json` / `package-lock.json` only for a dependency your spec allows.
