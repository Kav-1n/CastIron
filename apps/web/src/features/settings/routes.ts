/**
 * Settings feature route tree (`B8.md` deliverable 1).
 *
 * Zero Zod, zero `@castiron/core/schema` runtime values, and zero `@/db` imports so the initial
 * entry chunk stays lean.
 */
import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';
import { parseDiagnosticsSearch } from './diagnosticsSearch';

export { parseDiagnosticsSearch, type DiagnosticsSearch } from './diagnosticsSearch';

export function createSettingsRoutes(parent: AnyRoute): readonly AnyRoute[] {
  const dataRoute = createRoute({
    getParentRoute: () => parent,
    path: '/data',
    component: lazyRouteComponent(() => import('./data/DataPage'), 'DataPage'),
  });

  const aboutRoute = createRoute({
    getParentRoute: () => parent,
    path: '/about',
    component: lazyRouteComponent(() => import('./about/AboutPage'), 'AboutPage'),
  });

  const licensesRoute = createRoute({
    getParentRoute: () => parent,
    path: '/about/licenses',
    component: lazyRouteComponent(() => import('./about/LicensesPage'), 'LicensesPage'),
  });

  const diagnosticsRoute = createRoute({
    getParentRoute: () => parent,
    path: '/diagnostics',
    validateSearch: parseDiagnosticsSearch,
    component: lazyRouteComponent(
      () => import('./diagnostics/DiagnosticsPage'),
      'DiagnosticsPage',
    ),
  });

  return [dataRoute, aboutRoute, licensesRoute, diagnosticsRoute];
}
