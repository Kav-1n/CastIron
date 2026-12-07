/**
 * Step titles and the list of visible steps. Only the lazy onboarding page imports this, so the titles stay out of the
 * entry chunk; `steps.ts` keeps just the ids the route redirect needs.
 */
import type { OnboardingStepSlot } from './slots';
import { STEP_IDS, type StepId } from './steps';

const TITLES: Readonly<Record<Exclude<StepId, 'program'>, string>> = {
  units: 'Units',
  focus: 'Your focus',
  profile: 'About you',
  goal: 'Your goal',
  summary: 'Your starting targets',
};

/** The steps shown, in order: `program` appears after `goal` once a slot is registered. */
export function visibleSteps(slots: readonly OnboardingStepSlot[]): readonly StepId[] {
  const hasProgram = slots.length > 0;
  return STEP_IDS.filter((id) => id !== 'program' || hasProgram);
}

export function stepTitle(id: StepId, slots: readonly OnboardingStepSlot[]): string {
  if (id === 'program') return slots[0]?.title ?? 'Starter program';
  return TITLES[id];
}
