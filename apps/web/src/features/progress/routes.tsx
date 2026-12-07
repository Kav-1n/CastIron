import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';

/** `/progress` and its four detail screens: path and the screen's export in `./lazyPages`. */
const SCREENS = [
  ['/progress', 'OverviewPage'],
  ['/progress/strength', 'StrengthPage'],
  ['/progress/exercise/$id', 'ExercisePage'],
  ['/progress/volume', 'VolumePage'],
  ['/progress/nutrition', 'NutritionPage'],
] as const;

/**
 * Every screen loads on demand (ARCHITECTURE §3). The search params are parsed in each screen (`./search`, never
 * throws), so the initial route holds no parser code.
 */
export function progressRoutes(parent: AnyRoute): AnyRoute[] {
  return SCREENS.map(([path, screen]) =>
    createRoute({
      getParentRoute: () => parent,
      path,
      component: lazyRouteComponent(() => import('./lazyPages'), screen),
    }),
  );
}
