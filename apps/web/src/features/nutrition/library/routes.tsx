/**
 * `/food/library/*` routes (B5b-2). Registered through the `routes` key of the nutrition contributions, not through
 * `FOOD_ROUTES`, so `features/nutrition/routes.tsx` stays untouched.
 *
 * - `/food/library` redirects (replace) to `/food/library/foods`.
 * - `/food/library/{foods,recipes,meals}` is the list; the child `$id` route (`new` or a UUID) opens the editor in
 *   the same page (the list stays mounted beside it on desktop, the editor takes the screen on iPhone). A path id that
 *   is neither is not found; a well-formed id nothing stores is a not-found panel inside the page.
 *
 * This module is eager (the contributions import it), so it imports no zod, schema value or database code. The page
 * loads lazily, with the search parsers (`search.ts`).
 */
import {
  createRoute,
  lazyRouteComponent,
  notFound,
  redirect,
  type AnyRoute,
} from '@tanstack/react-router';

export const LIBRARY_TABS = ['foods', 'recipes', 'meals'] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number];
export type { FoodsSearch, LibraryListSearch } from './search';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** True for `new` or a UUID: the only ids the `$id` segment accepts. */
export function isLibraryId(value: unknown): value is string {
  return typeof value === 'string' && (value === 'new' || UUID_RE.test(value));
}

/** True for a UUID (a stored record id). */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

const SEARCH_KEYS = ['q', 'archived', 'name', 'barcode', 'fixEntryId', 'returnTo'] as const;

/**
 * The route's `validateSearch`: keeps the keys the library owns as strings (a number or boolean through `String()`)
 * and drops everything else. It never throws. The page runs `parseFoodsSearch` over this, so no unchecked value
 * reaches a component; the checks live in the lazy `search.ts`.
 */
function keepSearch(search: Record<string, unknown>): Record<string, string | undefined> {
  const kept: Record<string, string | undefined> = {};
  for (const key of SEARCH_KEYS) {
    const value = search[key];
    kept[key] =
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value)) ||
      typeof value === 'boolean'
        ? String(value)
        : undefined;
  }
  return kept;
}

function libraryIndexRoute(parent: AnyRoute): AnyRoute {
  return createRoute({
    getParentRoute: () => parent,
    path: '/food/library',
    beforeLoad: () => {
      redirect({ href: '/food/library/foods', replace: true, throw: true });
    },
  });
}

function tabRoute(
  parent: AnyRoute,
  tab: LibraryTab,
  exportName: 'FoodsRoute' | 'RecipesRoute' | 'MealsRoute',
): AnyRoute {
  const route = createRoute({
    getParentRoute: () => parent,
    path: `/food/library/${tab}`,
    validateSearch: keepSearch,
    component: lazyRouteComponent(() => import('./LibraryPage'), exportName),
  });
  const editor = createRoute({
    getParentRoute: () => route,
    path: '$id',
    beforeLoad: ({ params }) => {
      if (!isLibraryId((params as { readonly id?: unknown }).id)) notFound({ throw: true });
    },
  });
  return route.addChildren([editor]);
}

/** The `routes` contribution of the library: one factory call per parent route. */
export function libraryRoutes(parent: AnyRoute): readonly AnyRoute[] {
  return [
    libraryIndexRoute(parent),
    tabRoute(parent, 'foods', 'FoodsRoute'),
    tabRoute(parent, 'recipes', 'RecipesRoute'),
    tabRoute(parent, 'meals', 'MealsRoute'),
  ];
}
