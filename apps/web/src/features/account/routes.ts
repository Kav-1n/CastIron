/**
 * Account feature route tree (`B8.md` deliverable 1, `B8-review.md` #1).
 *
 * Zero Zod, zero `@castiron/core/schema` runtime values, and zero `@/db` or `@/sync` imports in
 * this file so the initial route bundle stays within budget.
 */
import {
  createRoute,
  lazyRouteComponent,
  notFound,
  redirect,
  type AnyRoute,
} from '@tanstack/react-router';
import { isAccountFlow } from './flowIds';

export { ACCOUNT_FLOWS, isAccountFlow, type AccountFlow } from './flowIds';

export function createAccountRoutes(parent: AnyRoute): readonly AnyRoute[] {
  const accountHubRoute = createRoute({
    getParentRoute: () => parent,
    path: '/account',
    component: lazyRouteComponent(() => import('./AccountPage'), 'AccountPage'),
  });

  const accountFlowRoute = createRoute({
    getParentRoute: () => parent,
    path: '/account/$flow',
    beforeLoad: async ({ params }) => {
      const rawFlow = (params as { readonly flow?: string }).flow ?? '';
      if (!isAccountFlow(rawFlow)) {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router control-flow sentinel
        throw notFound();
      }
      const { shouldRedirectFlowToAccount } = await import('./authGuard');
      if (await shouldRedirectFlowToAccount(rawFlow)) {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router control-flow sentinel
        throw redirect({ to: '/account', replace: true });
      }
    },
    component: lazyRouteComponent(() => import('./flows/AccountFlowPage'), 'AccountFlowPage'),
  });

  return [accountHubRoute, accountFlowRoute];
}
