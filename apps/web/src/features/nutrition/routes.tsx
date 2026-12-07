/**
 * `/food` routes (B5a deliverable 1).
 *
 * - `/food` redirects to `/food/<local today>`.
 * - `/food/$day` is the diary. A day that isn't a real `YYYY-MM-DD` date is not found. `?mode=sections|timeline`
 *   overrides the diary setting for this view.
 * - `/food/$day/add?section=&q=&tab=&returnTo=` is Add Food, a child of the day: on desktop (≥ 1024 px) it opens in
 *   the diary's secondary pane, on iPhone it takes the whole screen.
 *
 * Seams for B5b and B5c: a new screen under a day (`/food/$day/scan`) is one more factory in
 * {@link DAY_CHILD_ROUTES}; a screen that isn't about one day (`/food/library/*`) is one more factory in
 * {@link FOOD_ROUTES}. Static segments rank above `$day`, so `/food/library` never reaches the diary. Both pages load
 * lazily, so the initial bundle carries only this file.
 */
import {
  createRoute,
  lazyRouteComponent,
  notFound,
  redirect,
  type AnyRoute,
} from '@tanstack/react-router';
import { isDay, todayDay } from '@/lib/dates';
import { parseReturnTo } from './returnTo';

export const DIARY_MODES = ['sections', 'timeline'] as const;
export type DiaryMode = (typeof DIARY_MODES)[number];

export const ADD_TABS = ['search', 'recent', 'frequent', 'mine', 'quick'] as const;
export type AddTab = (typeof ADD_TABS)[number];

/** Longest `q` and `section` accepted from a link. */
export const SEARCH_PARAM_MAX = 200;

export interface DiarySearch {
  readonly mode?: DiaryMode;
}

export interface AddFoodSearch {
  readonly section?: string;
  readonly q?: string;
  readonly tab?: AddTab;
  readonly returnTo?: string;
}

function shortText(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const text = String(value);
  return text.length > 0 && text.length <= SEARCH_PARAM_MAX ? text : undefined;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/** `?mode=`: anything but the two modes is dropped, so a bad link still opens the diary. */
export function parseDiarySearch(search: Record<string, unknown>): DiarySearch {
  const mode = oneOf(DIARY_MODES, search['mode']);
  return mode ? { mode } : {};
}

/** Add Food's search params; unknown or unsafe values are dropped. */
export function parseAddFoodSearch(search: Record<string, unknown>): AddFoodSearch {
  const section = shortText(search['section']);
  const q = shortText(search['q']);
  const tab = oneOf(ADD_TABS, search['tab']);
  const returnTo = parseReturnTo(search['returnTo']);
  return {
    ...(section ? { section } : {}),
    ...(q ? { q } : {}),
    ...(tab ? { tab } : {}),
    ...(returnTo ? { returnTo } : {}),
  };
}

export type RouteFactory = (parent: AnyRoute) => AnyRoute;

function addRoute(dayRoute: AnyRoute): AnyRoute {
  return createRoute({
    getParentRoute: () => dayRoute,
    path: 'add',
    validateSearch: parseAddFoodSearch,
    component: lazyRouteComponent(() => import('./add/AddFoodPage'), 'AddFoodRoute'),
  });
}

/** Screens under one diary day. B5b adds `scan` here. */
export const DAY_CHILD_ROUTES: readonly RouteFactory[] = [addRoute];

function foodIndexRoute(parent: AnyRoute): AnyRoute {
  return createRoute({
    getParentRoute: () => parent,
    path: '/food',
    beforeLoad: () => {
      redirect({ href: `/food/${todayDay()}`, replace: true, throw: true });
    },
  });
}

function dayRoute(parent: AnyRoute): AnyRoute {
  const route = createRoute({
    getParentRoute: () => parent,
    path: '/food/$day',
    validateSearch: parseDiarySearch,
    beforeLoad: ({ params }) => {
      if (!isDay((params as { readonly day: string }).day)) notFound({ throw: true });
    },
    component: lazyRouteComponent(() => import('./diary/DiaryPage'), 'DiaryRoute'),
  });
  return route.addChildren(DAY_CHILD_ROUTES.map((factory) => factory(route)));
}

/** Top-level `/food` routes. B5b adds `/food/library/*` here. */
export const FOOD_ROUTES: readonly RouteFactory[] = [foodIndexRoute, dayRoute];

/** The `routes` contribution. */
export function nutritionRoutes(parent: AnyRoute): readonly AnyRoute[] {
  return FOOD_ROUTES.map((factory) => factory(parent));
}
