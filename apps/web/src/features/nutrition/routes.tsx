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
 *
 * A day child says how it sits next to the diary with `staticData: { foodLayout }` ({@link FoodChildLayout}); the
 * diary route reads it and never needs editing for a new child. On iPhone every child takes the whole screen.
 */
import {
  createRoute,
  lazyRouteComponent,
  notFound,
  redirect,
  type AnyRoute,
} from '@tanstack/react-router';
import { isDay, todayDay } from '@/lib/dates';
import { askAiRoute } from './ask-ai/routes';
import { parseReturnTo } from './returnTo';

export const DIARY_MODES = ['sections', 'timeline'] as const;
export type DiaryMode = (typeof DIARY_MODES)[number];

export const ADD_TABS = ['search', 'recent', 'frequent', 'mine', 'quick'] as const;
export type AddTab = (typeof ADD_TABS)[number];

/** Longest `q` and `section` accepted from a link: a longer `q` is cut to this length, a longer `section` dropped. */
export const SEARCH_PARAM_MAX = 200;

/**
 * How a screen under a diary day sits next to the diary on desktop (≥ 1024 px):
 * - `pane`: in the diary's secondary pane, beside the diary (Add Food, B5c's Ask AI).
 * - `modal`: the diary stays full width and the child renders over it; the child draws its own `ModalDialog`
 *   (B5b's scanner).
 *
 * On iPhone every child takes the whole screen. A child without `foodLayout` is a `pane`.
 */
export type FoodChildLayout = 'pane' | 'modal';

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** Set on the routes under `/food/$day`; see {@link FoodChildLayout}. */
    foodLayout?: FoodChildLayout;
  }
  interface HistoryState {
    /** Add Food's Quick tab opens with Multi-Add selected and the text box focused (`screens/food.md` Route 3). */
    quickMode?: 'multi';
    /** Add Food's Quick tab puts focus on its Ask AI button: set when Ask your AI closes or goes back (B5c). */
    focusAskAi?: boolean;
  }
}

/*
 * Every parser returns every key its route owns, `undefined` when the value is missing or invalid. TanStack Router
 * builds a route's search as `{ ...parentSearch, ...validated }` and the root route's search is the raw URL search, so
 * a key left out would keep its raw value (`?returnTo=https://evil.example` would reach the page). `undefined` values
 * are never written back to the URL. Pages apply the parser to `useSearch({ strict: false })`; they never cast it.
 * The default search parser has already turned `true`/`false` into booleans, numeric strings into numbers and a
 * repeated key into an array.
 */

export interface DiarySearch {
  readonly mode?: DiaryMode | undefined;
}

export interface AddFoodSearch {
  readonly section?: string | undefined;
  readonly q?: string | undefined;
  readonly tab?: AddTab | undefined;
  readonly returnTo?: string | undefined;
}

/** A string param: a string, or a finite number or boolean through `String()`; empty is missing. */
function textParam(value: unknown): string | undefined {
  const typed = typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
  const text = typed ? String(value) : value;
  return typeof text === 'string' && text.length > 0 ? text : undefined;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/** `?mode=`: anything but the two modes is `undefined`, so a bad link still opens the diary. */
export function parseDiarySearch(search: Record<string, unknown>): DiarySearch {
  return { mode: oneOf(DIARY_MODES, search['mode']) };
}

/**
 * Add Food's search params. An unknown tab, an unsafe `returnTo` (only {@link parseReturnTo} decides) and a section id
 * longer than {@link SEARCH_PARAM_MAX} are `undefined`; a longer query is cut to that length.
 */
export function parseAddFoodSearch(search: Record<string, unknown>): AddFoodSearch {
  const section = textParam(search['section']);
  return {
    section: section !== undefined && section.length <= SEARCH_PARAM_MAX ? section : undefined,
    q: textParam(search['q'])?.slice(0, SEARCH_PARAM_MAX),
    tab: oneOf(ADD_TABS, search['tab']),
    returnTo: parseReturnTo(search['returnTo']),
  };
}

export type RouteFactory = (parent: AnyRoute) => AnyRoute;

function addRoute(dayRoute: AnyRoute): AnyRoute {
  return createRoute({
    getParentRoute: () => dayRoute,
    path: 'add',
    staticData: { foodLayout: 'pane' },
    validateSearch: parseAddFoodSearch,
    component: lazyRouteComponent(() => import('./add/AddFoodPage'), 'AddFoodRoute'),
  });
}

export interface ScanFoodSearch {
  readonly section?: string | undefined;
  readonly returnTo?: string | undefined;
}

/** The scanner's search params: the section it logs into and a safe `returnTo` (Add Food's rules, reused). */
export function parseScanFoodSearch(search: Record<string, unknown>): ScanFoodSearch {
  const { section, returnTo } = parseAddFoodSearch(search);
  return { section, returnTo };
}

/** The scanner: full screen on iPhone, a 560 px dialog over the single-column diary on desktop (B5b-1). */
function scanRoute(dayRoute: AnyRoute): AnyRoute {
  return createRoute({
    getParentRoute: () => dayRoute,
    path: 'scan',
    staticData: { foodLayout: 'modal' },
    validateSearch: parseScanFoodSearch,
    component: lazyRouteComponent(() => import('./scan/ScanPage'), 'ScanRoute'),
  });
}

/** Screens under one diary day: Add Food, the scanner (B5b-1) and Ask AI (B5c, `ask-ai/routes.tsx`). */
export const DAY_CHILD_ROUTES: readonly RouteFactory[] = [addRoute, scanRoute, askAiRoute];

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
