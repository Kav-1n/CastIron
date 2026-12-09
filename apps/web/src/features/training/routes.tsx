/**
 * Training feature route tree (ARCHITECTURE §3.3, B6a deliverable 1).
 *
 * Every screen loads lazily via `lazyRouteComponent` so zero feature screen code enters
 * the 200 KB initial bundle. Route search parameters are validated with plain, zod-free
 * parsers (`parseExercisesSearch`, `parseHistorySearch`) that never throw and drop
 * unknown or malformed values — keeping `zod`, `@castiron/core/schema` runtime values,
 * and `@/db` completely out of the initial entry chunk (B4c bundle guard).
 *
 * Extension seam for B6b: append `/train/routines`, `/train/routines/$id`, `/train/programs`,
 * and `/train/programs/$id` directly into the array returned by `createTrainingRoutes(parent)`.
 */
import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';
import type { Equipment, Muscle, ProgramTemplate } from '@castiron/core/schema';

export const SEARCH_PARAM_MAX = 200;

/** Local mirror of `Muscle.options` (verified equal in `training-core.test.ts`) to avoid pulling Zod into entry. */
export const ROUTE_MUSCLES: readonly Muscle[] = [
  'abdominals',
  'abductors',
  'adductors',
  'biceps',
  'calves',
  'chest',
  'forearms',
  'glutes',
  'hamstrings',
  'lats',
  'lower-back',
  'middle-back',
  'neck',
  'quadriceps',
  'shoulders',
  'traps',
  'triceps',
] as const;

/** Local mirror of `Equipment.options` (verified equal in `training-core.test.ts`) to avoid pulling Zod into entry. */
export const ROUTE_EQUIPMENT: readonly Equipment[] = [
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
  'cable',
  'machine',
  'smith',
  'band',
  'bodyweight',
  'other',
] as const;

export interface TrainHubSearch {
  readonly start?: boolean | undefined;
}

export interface ExercisesSearch {
  readonly q?: string | undefined;
  readonly muscle?: Muscle | undefined;
  readonly equipment?: Equipment | undefined;
  readonly custom?: boolean | undefined;
  readonly fits?: boolean | undefined;
  readonly selected?: string | undefined;
}

export interface HistorySearch {
  readonly q?: string | undefined;
  readonly selected?: string | undefined;
  /** A program id, or {@link HISTORY_NO_PROGRAM} for workouts outside any program. */
  readonly program?: string | undefined;
  /** A calendar month, `YYYY-MM`. */
  readonly month?: string | undefined;
}

/** The History program filter's value for workouts that belong to no program. */
export const HISTORY_NO_PROGRAM = 'none';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function optionalString(value: unknown): string | undefined {
  const text =
    typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
      ? String(value)
      : value;
  return typeof text === 'string' && text.length > 0 ? text.slice(0, SEARCH_PARAM_MAX) : undefined;
}

function optionalBool(value: unknown): boolean | undefined {
  if (value === true || value === 'true' || value === '1' || value === 1) return true;
  if (value === false || value === 'false' || value === '0' || value === 0) return false;
  return undefined;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/**
 * Parses `/train` search params (`?start=1` quick-action readiness start intent) without Zod.
 */
export function parseTrainHubSearch(search: Record<string, unknown>): TrainHubSearch {
  return {
    start: optionalBool(search['start']),
  };
}

/**
 * Parses `/train/exercises` search params without Zod; never throws, caps string params at
 * `SEARCH_PARAM_MAX`, and explicitly returns every owned key (with `undefined` when invalid)
 * so TanStack Router's `{ ...parentSearch, ...validated }` merge never leaks raw URL values.
 */
export function parseExercisesSearch(search: Record<string, unknown>): ExercisesSearch {
  return {
    q: optionalString(search['q']),
    muscle: oneOf(ROUTE_MUSCLES, search['muscle']),
    equipment: oneOf(ROUTE_EQUIPMENT, search['equipment']),
    custom: optionalBool(search['custom']),
    fits: optionalBool(search['fits']),
    selected: optionalString(search['selected']),
  };
}

/**
 * Parses `/train/history` search params without Zod; explicitly returns every owned key
 * (with `undefined` when invalid) so malformed raw URL params never leak through.
 */
export function parseHistorySearch(search: Record<string, unknown>): HistorySearch {
  const month = search['month'];
  return {
    q: optionalString(search['q']),
    selected: optionalString(search['selected']),
    program: optionalString(search['program']),
    month: typeof month === 'string' && MONTH_PATTERN.test(month) ? month : undefined,
  };
}

/** Local mirror of `PROGRAM_TEMPLATES` (verified equal in tests) to keep routes.tsx Zod-free. */
export const ROUTE_PROGRAM_TEMPLATES: readonly ProgramTemplate[] = [
  'ppl6',
  'upperLower4',
  'fullBody3',
  '531',
  'gzclp',
] as const;

export interface RoutinesSearch {
  readonly folder?: string | undefined;
  readonly q?: string | undefined;
  readonly archived?: boolean | undefined;
  readonly selected?: string | undefined;
}

export interface ProgramDetailSearch {
  readonly template?: ProgramTemplate | undefined;
}

/**
 * Parses `/train/routines` search params without Zod; returns every owned key explicitly.
 */
export function parseRoutinesSearch(search: Record<string, unknown>): RoutinesSearch {
  return {
    folder: optionalString(search['folder']),
    q: optionalString(search['q']),
    archived:
      optionalBool(search['archived']) ??
      (search['archived'] === 1 ? true : search['archived'] === 0 ? false : undefined),
    selected: optionalString(search['selected']),
  };
}

/**
 * Parses `/train/programs/$id` search params (`?template=`) without Zod; drops unknown templates.
 * Handles TanStack Router coercing numeric query values like `?template=531` into numbers.
 */
export function parseProgramDetailSearch(search: Record<string, unknown>): ProgramDetailSearch {
  const raw = search['template'];
  const normalized = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : raw;
  return {
    template: oneOf(ROUTE_PROGRAM_TEMPLATES, normalized),
  };
}

export function createTrainingRoutes(parent: AnyRoute): readonly AnyRoute[] {
  const trainHubRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train',
    validateSearch: parseTrainHubSearch,
    component: lazyRouteComponent(() => import('./hub/TrainHubPage'), 'TrainHubPage'),
  });

  const workoutRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/workout/$id',
    component: lazyRouteComponent(() => import('./logger/WorkoutLoggerPage'), 'WorkoutLoggerPage'),
  });

  const historyRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/history',
    validateSearch: parseHistorySearch,
    component: lazyRouteComponent(() => import('./history/HistoryPage'), 'HistoryPage'),
  });

  const exercisesRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/exercises',
    validateSearch: parseExercisesSearch,
    component: lazyRouteComponent(() => import('./exercises/ExercisesPage'), 'ExercisesPage'),
  });

  const exerciseDetailRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/exercises/$id',
    component: lazyRouteComponent(
      () => import('./exercises/ExerciseDetailPage'),
      'ExerciseDetailPage',
    ),
  });

  const routinesRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/routines',
    validateSearch: parseRoutinesSearch,
    component: lazyRouteComponent(() => import('./routines/RoutinesPage'), 'RoutinesPage'),
  });

  const routineDetailRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/routines/$id',
    component: lazyRouteComponent(
      () => import('./routines/RoutineDetailPage'),
      'RoutineDetailPage',
    ),
  });

  const programsRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/programs',
    component: lazyRouteComponent(() => import('./programs/ProgramsPage'), 'ProgramsPage'),
  });

  const programDetailRoute = createRoute({
    getParentRoute: () => parent,
    path: '/train/programs/$id',
    validateSearch: parseProgramDetailSearch,
    component: lazyRouteComponent(
      () => import('./programs/ProgramDetailPage'),
      'ProgramDetailPage',
    ),
  });

  return [
    trainHubRoute,
    workoutRoute,
    historyRoute,
    exercisesRoute,
    exerciseDetailRoute,
    routinesRoute,
    routineDetailRoute,
    programsRoute,
    programDetailRoute,
  ];
}
