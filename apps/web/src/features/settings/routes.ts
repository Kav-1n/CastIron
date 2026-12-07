/**
 * Settings feature route tree (`B8.md` deliverable 1).
 *
 * Zero Zod, zero `@castiron/core/schema` runtime values, and zero `@/db` imports so the initial
 * entry chunk stays lean.
 */
import { createRoute, lazyRouteComponent, type AnyRoute } from '@tanstack/react-router';
import { LOG_LEVELS, type LogLevel } from '@/lib/log';

const SEARCH_AREA_MAX = 64;

export interface DiagnosticsSearch {
  readonly level?: LogLevel | undefined;
  readonly area?: string | undefined;
}

export function parseDiagnosticsSearch(search: Record<string, unknown>): DiagnosticsSearch {
  const rawLevel = search['level'];
  const level =
    typeof rawLevel === 'string' && (LOG_LEVELS as readonly string[]).includes(rawLevel)
      ? (rawLevel as LogLevel)
      : undefined;

  const rawArea = search['area'];
  const areaText =
    typeof rawArea === 'string'
      ? rawArea
      : typeof rawArea === 'number' && Number.isFinite(rawArea)
        ? String(rawArea)
        : undefined;
  const trimmedArea = areaText?.trim().slice(0, SEARCH_AREA_MAX);

  return {
    level,
    area: trimmedArea && trimmedArea.length > 0 ? trimmedArea : undefined,
  };
}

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
