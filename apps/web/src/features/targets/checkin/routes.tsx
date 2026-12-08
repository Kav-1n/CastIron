/**
 * The `/check-in` route. It owns no search params (`validateSearch` returns an empty object, so a hand-edited
 * `?junk=1` is dropped), and its page loads on demand.
 */
import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';

export function checkinRoutes(parent: AnyRoute): AnyRoute[] {
  return [
    createRoute({
      getParentRoute: () => parent,
      path: '/check-in',
      validateSearch: () => ({}),
      component: lazyRouteComponent(() => import('./CheckInPage'), 'CheckInPage'),
    }),
  ];
}
