import { createRoute, lazyRouteComponent, notFound } from '@tanstack/react-router';
import { getBootSnapshot } from '@/db';
import type { FeatureContributions } from '@/app/contributions';
import { isStepId } from './steps';

export const contributions: FeatureContributions = {
  routes: (parent) => [
    createRoute({
      getParentRoute: () => parent,
      path: '/welcome',
      component: lazyRouteComponent(() => import('./WelcomePage'), 'WelcomePage'),
    }),
    createRoute({
      getParentRoute: () => parent,
      path: '/onboarding/$step',
      // Anything but the six reserved step ids is not found.
      beforeLoad: ({ params }) => {
        const { step } = params as { readonly step?: unknown };
        if (typeof step !== 'string' || !isStepId(step)) {
          // TanStack Router's documented way to render the not-found screen from `beforeLoad`.
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw notFound();
        }
      },
      component: lazyRouteComponent(() => import('./OnboardingPage'), 'OnboardingPage'),
    }),
  ],
  // First run (ON-1): nothing answered and nothing synced in yet. Synchronous: never opens IndexedDB.
  initialRouteRedirect: () => {
    const { settings, hasSyncedRecords } = getBootSnapshot();
    return settings.onboardingCompletedAt === null && !hasSyncedRecords ? '/welcome' : null;
  },
  commands: [
    {
      id: 'onboarding.rerun',
      label: 'Run setup again',
      scope: 'global',
      run: ({ navigate }) => navigate('/onboarding/units'),
    },
  ],
};

export { onboardingSteps } from './slots';
export type { OnboardingStepProps, OnboardingStepSlot } from './slots';
