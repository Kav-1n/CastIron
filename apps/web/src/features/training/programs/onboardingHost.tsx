import type { ComponentType } from 'react';
import type { OnboardingStepProps } from '@/features/onboarding';
import { retryableLazy } from '@/lib/quietLazy';

/**
 * Lazy wrapper for the ON-3 onboarding `program` step.
 * Kept out of `hosts.tsx` so its `__vite__mapDeps` preload table never enters the initial-route bundle.
 */
export const ProgramOnboardingStep: ComponentType<OnboardingStepProps> = retryableLazy(async () => {
  const mod = await import('./ProgramOnboardingStep');
  return { default: mod.ProgramOnboardingStep };
});
