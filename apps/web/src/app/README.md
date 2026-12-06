# App Shell & Contributions Registry (`apps/web/src/app/`)

Feature tasks (`B5`–`B8`) plug into the Castiron shell exclusively by exporting `contributions: FeatureContributions`
from `apps/web/src/features/<area>/index.ts`. Features never import each other's internals and never edit `src/app/`
to register screens, cards, quick actions, settings sections, shell slots or shortcuts.

## Import rule

Features may import **only types** from `app/`, and only from `app/contributions.ts`:

```ts
import type { FeatureContributions } from '@/app/contributions';
```

## Contributing lazy routes with Zod search params

Use TanStack Router's `createRoute` + `lazyRouteComponent` so every feature screen stays out of the initial 200 KB gzip
bundle (ADR-0002), and validate every search parameter with Zod:

```ts
import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { z } from 'zod';
import type { FeatureContributions } from '@/app/contributions';

const diarySearchSchema = z.object({
  mode: z.enum(['sections', 'timeline']).optional(),
});

export const contributions: FeatureContributions = {
  routes: (parent) => [
    createRoute({
      getParentRoute: () => parent,
      path: '/food/$day',
      validateSearch: (search) => diarySearchSchema.parse(search),
      component: lazyRouteComponent(() => import('./DiaryPage'), 'DiaryPage'),
    }),
  ],
};
```

> **Type-safe navigation:** Within your feature, create typed links against your own route objects or standard ARCH §3.3
> paths (`from` / `to`), or use TanStack Router's `useNavigate()`. Keep route paths aligned with `docs/ARCHITECTURE.md` §3.3.

## Contributing Today cards, Quick Actions, Settings sections, Shell slots & Commands

- **`todayCards`:** `{ id, title, order, Component }`. Standard orders from `docs/design/screens/today.md`:
  `10` notices · `20` Nutrition & Water · `30` Today's Workout · `40` Weight Trend · `50` Weekly Summary.
- **`quickActions`:** `{ id, label, icon, order?, to?, run?, shortcut?, variant? }`. A `shortcut` registers as a
  global command and is checked for key clashes automatically.
- **`settingsSections`:** `id` must be one of `SettingsSectionId` (`general`, `diary`, `training`, `equipment`,
  `wellbeing`, `privacy`, `storage`). Duplicate ids throw in `buildRegistry()` and fail unit tests.
- **`shellSlots`:** `{ id, area: 'floating' | 'banner', order?, Component }`. Use `'floating'` for the unified active
  workout + rest timer bar (`B6`).
- **`commands`:** `{ id, keys, label, scope, run }`. `scope` is `'global'` or a route prefix (`'/food'`, `'/train'`).
  Keys may be reused only across non-overlapping scopes (`/food` and `/train` may both use `'n'`; `'global'` and
  `'/food'` may not).
- **`moreLinks` (optional):** contributes dynamic subtitles or extra items to `/more`.
- **`initialRouteRedirect` (optional):** `B7` returns `'/welcome'` when onboarding is incomplete and stores are empty;
  otherwise returns `null` so `/` redirects to `/today`.

## Strict CSP notes (ADR-0005)

- **Zod 4 JIT probe:** Zod 4 calls `Function('')` at schema construction time unless `z.config({ jitless: true })` is set
  before schemas evaluate, which triggers a `script-src` CSP violation. Keep runtime Zod imports out of the initial
  shell bundle (lazy feature chunks only) and configure `z.config({ jitless: true })` before constructing Zod schemas in
  the browser (B4a boot).
- **React Aria `usePress`:** `apps/web/index.html` includes `<meta id="react-aria-pressable-style">` and
  `src/app/styles.css` defines `[data-react-aria-pressable] { touch-action: pan-x pan-y pinch-zoom; }` so React Aria
  never injects an inline `<style>` element.
