/**
 * Public entry and shell contributions for Account & Sync (`apps/web/src/features/account/index.ts`,
 * B8 deliverables 1, 5, 6, 7, 13).
 *
 * Eager code here imports zero Zod, zero `@/db`, and zero `@/sync` runtime values so the initial
 * route bundle stays within budget.
 */
import type { ErrorCode } from '@castiron/core/sync';
import type { FeatureContributions } from '@/app/contributions';
import type { AccountFailure } from '@/sync';
import type { UnauthorizedContext } from './errors';
import { KitCheckTodayCardHost, preloadKitCheckCard } from './hosts';
import { createAccountRoutes } from './routes';

export const contributions: FeatureContributions = {
  routes: createAccountRoutes,
  todayCards: [
    {
      id: 'account.kitCheck',
      title: 'Recovery-kit check',
      order: 10,
      awaitsData: true,
      Component: KitCheckTodayCardHost,
      preload: preloadKitCheckCard,
    },
  ],
};

export type { UnauthorizedContext };
export { KIT_CHECK_INTERVAL_MS } from './kitCheck';

export async function errorCopy(
  code: ErrorCode,
  context: UnauthorizedContext = 'session',
  retryAfterSec?: number | null,
): Promise<string> {
  const mod = await import('./errors');
  return mod.errorCopy(code, context, retryAfterSec);
}

export async function accountFailureCopy(
  failure: AccountFailure,
  context: UnauthorizedContext = 'session',
): Promise<string> {
  const mod = await import('./errors');
  return mod.accountFailureCopy(failure, context);
}
