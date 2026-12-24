import { createRoute, lazyRouteComponent } from '@tanstack/react-router';
import { retryableLazy } from '@/lib/quietLazy';
import type { CheckInInput } from '@castiron/core/nutrition';
import {
  LowIntakeCard,
  preloadLowIntakeCard,
  preloadSetupCard,
  TargetsSetupToday,
  WellbeingSection,
} from './lazyParts';
import { checkinCommands } from './checkin/commands';
import { checkinRoutes } from './checkin/routes';
import { CheckInDueToday, preloadCheckInDueCard } from './checkin/lazyParts';
import type { FeatureContributions } from '@/app/contributions';

export const contributions: FeatureContributions = {
  routes: (parent) => [
    createRoute({
      getParentRoute: () => parent,
      path: '/targets',
      component: lazyRouteComponent(() => import('./TargetsPage'), 'TargetsPage'),
    }),
    ...checkinRoutes(parent),
  ],
  todayCards: [
    {
      id: 'targets.lowIntake',
      title: 'Checking in on your intake',
      order: 5,
      awaitsData: true,
      Component: LowIntakeCard,
      preload: preloadLowIntakeCard,
    },
    {
      id: 'targets.setup',
      title: 'Finish setting up targets',
      order: 10,
      awaitsData: true,
      Component: TargetsSetupToday,
      preload: preloadSetupCard,
    },
    {
      id: 'checkin.due',
      title: 'Your weekly check-in is ready',
      order: 10,
      awaitsData: true,
      Component: CheckInDueToday,
      preload: preloadCheckInDueCard,
    },
  ],
  settingsSections: [
    {
      id: 'wellbeing',
      title: 'Wellbeing',
      description: 'Numbers-light mode, pregnancy or breastfeeding, and your targets',
      Component: WellbeingSection,
    },
  ],
  commands: [
    {
      id: 'targets.edit',
      label: 'Edit targets',
      scope: 'global',
      run: ({ navigate }) => navigate('/targets'),
    },
    {
      id: 'targets.wellbeing',
      // No "settings" in the label, so a search for "Settings" still lands on Go to Settings first.
      label: 'Wellbeing',
      scope: 'global',
      run: ({ navigate }) => navigate('/settings/wellbeing'),
    },
    ...checkinCommands,
  ],
};

export { useNumbersLight } from './wellbeing/useNumbersLight';
export { userFloorKcal } from './wellbeing/floor';
export { useTdee } from './checkin/tdee-cache';
export { useCheckInDue } from './checkin/due';
/**
 * Everything `proposeCheckIn` needs for `day` (see `checkInInput.ts`). Loaded on demand so the heavy imports stay out
 * of the initial route chunk.
 */
export async function buildCheckInInput(day: string): Promise<CheckInInput> {
  const module = await import('./checkInInput');
  return module.buildCheckInInput(day);
}
export {
  assessProfile,
  birthYearMonth,
  emptyProfileDraft,
  profileDraftFromSettings,
  type ProfileDraft,
} from './fields/profile';

export { LowIntakeCard } from './lazyParts';
export {
  INVALID_TARGETS_NOTICE,
  LIFE_STAGE_GOAL_NOTICE,
  LOW_BMI_NOTICE,
  NUMBERS_LIGHT_GOAL_NOTICE,
  UNDER_18_NOTICE,
  WB6_DISCLAIMER,
} from './copy';

export { MeasureInput } from './fields/MeasureInput';
export {
  ONBOARDING_MACRO_PRESETS,
  type OnboardingMacroPreset,
} from './sections/ManualMacroSections';

/** The proposal code onboarding needs, loaded on demand (see `kit.ts`). */
export function loadTargetsKit(): Promise<typeof import('./kit')> {
  return import('./kit');
}

/** The profile questions, shared with onboarding (lazy so the form stays out of the initial route). */
export const ProfileFields = retryableLazy(async () => {
  const module = await import('./fields/ProfileFields');
  return { default: module.ProfileFields };
});
