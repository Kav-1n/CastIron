import { Suspense, useState } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  useNavigate,
  useParams,
  type AnyRoute,
  type RouterHistory,
} from '@tanstack/react-router';
import { TodayPage } from '@/features/today';
import { retryableLazy } from '@/lib/quietLazy';
import { LoadingSkeleton } from '@/ui/Feedback';
import { consumeTodayNoticeHints } from './boot';
import { CardErrorBoundary } from './ErrorBoundary';
import { attachNavStack } from './navStack';
import { appRegistry, useAppRegistry, type AppRegistry } from './registry';
import {
  guardLazyRouteComponent,
  installPreloadErrorLogger,
  type PreloadableRouteComponent,
} from './routeChunkGuard';
import { RouteErrorScreen } from './RouteErrorScreen';
import { NotFound, Shell } from './Shell';

const LazySettingsHost = retryableLazy(() =>
  import('./SettingsHost').then((mod) => ({ default: mod.SettingsHost })),
);

function SettingsHostFallback() {
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 p-4 lg:p-6">
      <LoadingSkeleton className="h-[420px] w-full" label="Loading settings" />
    </div>
  );
}

/**
 * Shown while a lazy route's chunk downloads (cold load or a slow network), so the page is never blank (Q3-2-18).
 * Neutral on purpose: one page-header-height bar and one content block, in the route's padding.
 */
const PENDING_BLOCK = 'motion-safe:animate-pulse rounded-[var(--radius-md)] bg-surface-sunken';

function RoutePending() {
  return (
    <div role="status" aria-label="Loading page" className="flex flex-col gap-4 p-4 lg:p-6">
      <div aria-hidden="true" className={`h-9 w-48 max-w-full ${PENDING_BLOCK}`} />
      <div aria-hidden="true" className={`h-64 w-full ${PENDING_BLOCK}`} />
    </div>
  );
}

function TodayRouteComponent() {
  const registry = useAppRegistry();
  const navigate = useNavigate();
  const [noticeHints] = useState(consumeTodayNoticeHints);
  return (
    <TodayPage
      todayCards={registry.todayCards}
      quickActions={registry.quickActions}
      noticeHints={noticeHints}
      onNavigate={(to) => navigate({ href: to })}
      renderCardWrapper={(cardId, child) => (
        <CardErrorBoundary cardId={cardId}>{child}</CardErrorBoundary>
      )}
    />
  );
}

function SettingsIndexRouteComponent() {
  return (
    <Suspense fallback={<SettingsHostFallback />}>
      <LazySettingsHost />
    </Suspense>
  );
}

function SettingsSectionRouteComponent() {
  // Read the matched route's `$section` param rather than `useLocation().pathname`: while TanStack
  // Router loads the next lazy route, `location.pathname` has already changed, so slicing the URL
  // here dropped `sectionSlug` and briefly flashed the `/settings` index (`<h1>Settings</h1>`) over
  // `<NotFound />` (batch-15b `axe.spec.ts:286`).
  const rawParams: unknown = useParams({ strict: false });
  const rawSection =
    typeof rawParams === 'object' &&
    rawParams !== null &&
    'section' in rawParams &&
    typeof rawParams.section === 'string'
      ? rawParams.section
      : undefined;
  // The router has already percent-decoded the param once. Decoding it again would open the General section at
  // `/settings/%2567eneral` instead of showing `<NotFound />`.
  const slug = rawSection;
  return (
    <Suspense fallback={<SettingsHostFallback />}>
      <LazySettingsHost {...(slug !== undefined ? { sectionSlug: slug } : {})} />
    </Suspense>
  );
}

export const rootRoute = createRootRoute({
  component: Shell,
  notFoundComponent: NotFound,
});

function createIndexRoute(registry: AppRegistry) {
  return createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    beforeLoad: () => {
      for (const hook of registry.initialRouteRedirects) {
        const target = hook();
        if (target) {
          redirect({ href: target, replace: true, throw: true });
        }
      }
      redirect({ to: '/today', replace: true, throw: true });
    },
  });
}

export const todayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/today',
  component: TodayRouteComponent,
});

export const moreRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/more',
  component: lazyRouteComponent(() => import('./MoreHub'), 'MoreHub'),
});

export const settingsIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsIndexRouteComponent,
});

export const settingsSectionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/$section',
  component: SettingsSectionRouteComponent,
});

function guardRouteComponents(routes: readonly AnyRoute[]): void {
  for (const route of routes) {
    const comp = route.options.component as PreloadableRouteComponent | undefined;
    if (comp && typeof comp.preload === 'function') {
      route.options.component = guardLazyRouteComponent(comp);
    }
    const children = route.children as readonly AnyRoute[] | undefined;
    if (Array.isArray(children) && children.length > 0) {
      guardRouteComponents(children);
    }
  }
}

function buildRouteTree(registry: AppRegistry) {
  const featureRoutes: AnyRoute[] = [];
  for (const factory of registry.routeFactories) {
    featureRoutes.push(...factory(rootRoute));
  }
  const children = [
    createIndexRoute(registry),
    todayRoute,
    moreRoute,
    settingsIndexRoute,
    settingsSectionRoute,
    ...featureRoutes,
  ];
  guardRouteComponents(children);
  return rootRoute.addChildren(children);
}

installPreloadErrorLogger();

const routeTree = buildRouteTree(appRegistry);

export function createAppRouter(history?: RouterHistory, registry: AppRegistry = appRegistry) {
  const tree = registry === appRegistry ? routeTree : buildRouteTree(registry);
  const appRouter = createRouter({
    routeTree: tree,
    defaultPreload: 'intent',
    defaultErrorComponent: RouteErrorScreen,
    defaultPendingComponent: RoutePending,
    // Show it only when a chunk is slow, and keep it briefly once shown so it does not flash.
    defaultPendingMs: 150,
    defaultPendingMinMs: 200,
    ...(history ? { history } : {}),
  });
  // Before RouterProvider mounts, so the stack hears every history notification before the router loads the next
  // page (NAV-B P3). Only the browser router keeps it in sessionStorage.
  attachNavStack(appRouter, { persist: history === undefined });
  return appRouter;
}

export const router = createAppRouter();

/** A router on in-memory history, for component tests (optionally with an isolated registry). */
export function createTestRouter(initialPath = '/', registry: AppRegistry = appRegistry) {
  return createAppRouter(createMemoryHistory({ initialEntries: [initialPath] }), registry);
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
