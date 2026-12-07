# App Shell & Contributions Registry (`apps/web/src/app/`)

Feature tasks (`B5`–`B8`) plug into the Castiron shell exclusively by exporting `contributions: FeatureContributions`
from `apps/web/src/features/<area>/index.ts`. Features never import each other's internals and never edit `src/app/`
to register screens, cards, quick actions, settings sections, shell slots or shortcuts.

## Import rule

Features may import **only types** from `app/`, and only from `app/contributions.ts`:

```ts
import type { FeatureContributions } from '@/app/contributions';
```

## Contributing lazy routes with search params

Use TanStack Router's `createRoute` + `lazyRouteComponent` so every feature screen stays out of the initial 200 KB gzip
bundle (ADR-0002). Route definitions run in the entry chunk, so validate search params with a small plain parser, not
Zod: a value import from `@castiron/core/schema` there pulls Zod and every table schema into the initial route. The
parser never throws, drops unknown values and caps string length, so a hand-edited link still opens the page.

- **Return every key the route owns,** as `undefined` when it is missing or invalid, and type the fields
  `key?: T | undefined`. TanStack Router builds a route's search as `{ ...parentSearch, ...validated }`, and the root
  route's search is the raw URL search, so a key the parser leaves out keeps its raw value (B6a review, issue 4).
  `undefined` values are never written back to the URL.
- **Values arrive typed:** the default search parser turns `true`/`false` into booleans and numeric strings into numbers
  (`?q=1234` arrives as `1234`), a repeated key into an array, and JSON-looking strings into objects. A string param
  accepts a string, or a finite number or a boolean converted with `String()`; anything else is invalid.
- **Pages read the parsed value:** `useSearch()` on the route, or the parser applied to `useSearch({ strict: false })`.
  Never cast the raw object to the route's search type.

```ts
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import type { FeatureContributions } from '@/app/contributions';

const DIARY_MODES = ['sections', 'timeline'] as const;
type DiaryMode = (typeof DIARY_MODES)[number];
const QUERY_MAX = 200;

export interface DiarySearch {
  readonly mode?: DiaryMode | undefined;
  readonly q?: string | undefined;
}

function optionalText(value: unknown): string | undefined {
  const typed = typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
  const text = typed ? String(value) : value;
  return typeof text === 'string' && text.length > 0 ? text.slice(0, QUERY_MAX) : undefined;
}

/** Both keys are always present, so an invalid `mode` or `q` overrides the raw value from the URL. */
export function parseDiarySearch(search: Record<string, unknown>): DiarySearch {
  const mode = search['mode'];
  return {
    mode: (DIARY_MODES as readonly unknown[]).includes(mode) ? (mode as DiaryMode) : undefined,
    q: optionalText(search['q']),
  };
}

export const contributions: FeatureContributions = {
  routes: (parent) => [
    createRoute({
      getParentRoute: () => parent,
      path: '/food/$day',
      validateSearch: parseDiarySearch,
      component: lazyRouteComponent(() => import('./DiaryPage'), 'DiaryPage'),
    }),
  ],
};
```

> **Type-safe navigation:** Within your feature, create typed links against your own route objects or standard ARCH §3.3
> paths (`from` / `to`), or use TanStack Router's `useNavigate()`. Keep route paths aligned with `docs/ARCHITECTURE.md` §3.3.

## Contributing Today cards, Quick Actions, Settings sections, Shell slots & Commands

- **`todayCards`:** `{ id, title, order, Component }`. Standard orders from `docs/design/screens/today.md`:
  `10` notices · `20` Nutrition & Water · `30` Today's Workout · `40` Weight Trend · `50` Weekly Summary. Below 20 is
  the notice tier, always shown first and never reordered by the user.
- **`quickActions`:** `{ id, label, icon, order?, to?, run?, shortcut?, variant? }`. A `shortcut` registers as a
  global command and is checked for key clashes automatically.
- **`settingsSections`:** `{ id, title, description?, Component }`. `id` must be one of `SettingsSectionId`
  (`general`, `diary`, `training`, `equipment`, `wellbeing`, `privacy`, `storage`). Sections always render in
  canonical `SETTINGS_SECTION_IDS` order; unknown ids throw in dev/test (warn and skip in production), and
  duplicate ids throw in `buildRegistry()`.
- **`shellSlots`:** `{ id, area: 'floating' | 'banner', order?, Component }`. Use `'floating'` for the unified active
  workout + rest timer bar (`B6`).
- **`commands`:** `{ id, keys?, label, scope, run }`. Omit `keys` for a palette-only command (listed in the command
  palette; no shortcut; not in the `?` dialog). `scope` is `'global'` or a route prefix (`'/food'`, `'/train'`). Keys
  may be reused only across non-overlapping scopes (`/food` and `/train` may both use `'n'`; `'global'` and `'/food'`
  may not).
- **`moreLinks` (optional):** contributes dynamic subtitles or extra items to `/more`. Any feature route that
  belongs to the iPhone `More` tab must either be a registered `moreLinks` destination (prefix-matched
  automatically) or be added to `MORE_STATIC_PATHS` in `apps/web/src/app/morePaths.ts` in that feature's task
  (B7c's `/check-in` is already listed).
- **`initialRouteRedirect` (optional):** `B7` returns `'/welcome'` when onboarding is incomplete and stores are empty;
  otherwise returns `null` so `/` redirects to `/today`.

## Strict CSP notes (ADR-0005)

- **Zod 4 JIT probe:** `packages/core/src/schema/zod.ts` is the single place that imports `zod` and calls
  `z.config({ jitless: true })` at module evaluation before any schema is constructed, avoiding Zod 4's
  `new Function('')` probe under strict CSP (`script-src 'self' 'wasm-unsafe-eval'`). ESLint bans direct `zod`
  imports elsewhere, so features must import `z` from `@castiron/core/schema` and keep runtime Zod imports in
  lazy feature chunks (not the initial shell bundle). `B4a` owns the first E2E CSP guard covering a real core schema.
- **React Aria `usePress`:** `apps/web/index.html` includes `<meta id="react-aria-pressable-style">` and
  `src/app/styles.css` defines `[data-react-aria-pressable] { touch-action: pan-x pan-y pinch-zoom; }` so React Aria
  never injects an inline `<style>` element. Guarded on dependency upgrades by
  `apps/web/src/app/react-aria-csp.test.ts` and verified in production builds by `e2e/shell.spec.ts`.
