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
 * loads lazily. Search parsers are plain functions: they never throw, drop unknown values, cap lengths, and return
 * every key their route owns (`undefined` when invalid) so a raw URL value can never reach a page. Pages apply the
 * parser to `useSearch({ strict: false })` and never cast it.
 */
import {
  createRoute,
  lazyRouteComponent,
  notFound,
  redirect,
  type AnyRoute,
} from '@tanstack/react-router';
import { parseReturnTo } from '../returnTo';

/** Longest text param accepted from a link. */
export const LIBRARY_PARAM_MAX = 200;

export const LIBRARY_TABS = ['foods', 'recipes', 'meals'] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const DIGITS_RE = /^\d{1,32}$/u;

/** True for `new` or a UUID: the only ids the `$id` segment accepts. */
export function isLibraryId(value: unknown): value is string {
  return typeof value === 'string' && (value === 'new' || UUID_RE.test(value));
}

/** True for a UUID (a stored record id). */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** A string param: a string, or a finite number or boolean through `String()`; empty is missing. */
function textParam(value: unknown): string | undefined {
  const typed = typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
  const text = typed ? String(value) : value;
  return typeof text === 'string' && text.length > 0 ? text : undefined;
}

export interface LibraryListSearch {
  readonly q?: string | undefined;
  /** `1` shows archived items too; any other value is ignored. */
  readonly archived?: '1' | undefined;
}

export interface FoodsSearch extends LibraryListSearch {
  readonly name?: string | undefined;
  readonly barcode?: string | undefined;
  readonly fixEntryId?: string | undefined;
  readonly returnTo?: string | undefined;
}

/** `?q=&archived=` of the recipes and meals lists. */
export function parseLibraryListSearch(search: Record<string, unknown>): LibraryListSearch {
  return {
    q: textParam(search['q'])?.slice(0, LIBRARY_PARAM_MAX),
    archived: textParam(search['archived']) === '1' ? '1' : undefined,
  };
}

/** `?q=&archived=` plus the creator's `?name=&barcode=&fixEntryId=&returnTo=` (`foods/new`). */
export function parseFoodsSearch(search: Record<string, unknown>): FoodsSearch {
  const barcode = textParam(search['barcode']);
  const fixEntryId = textParam(search['fixEntryId']);
  return {
    ...parseLibraryListSearch(search),
    name: textParam(search['name'])?.slice(0, LIBRARY_PARAM_MAX),
    barcode: barcode !== undefined && DIGITS_RE.test(barcode) ? barcode : undefined,
    fixEntryId: isUuid(fixEntryId) ? fixEntryId : undefined,
    returnTo: parseReturnTo(search['returnTo']),
  };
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
  validateSearch: (search: Record<string, unknown>) => LibraryListSearch,
): AnyRoute {
  const route = createRoute({
    getParentRoute: () => parent,
    path: `/food/library/${tab}`,
    validateSearch,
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
    tabRoute(parent, 'foods', 'FoodsRoute', parseFoodsSearch),
    tabRoute(parent, 'recipes', 'RecipesRoute', parseLibraryListSearch),
    tabRoute(parent, 'meals', 'MealsRoute', parseLibraryListSearch),
  ];
}
