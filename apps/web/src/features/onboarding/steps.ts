/**
 * The onboarding steps as the user sees them. `program` is a reserved id that stays hidden until a feature registers
 * a step in `slots.ts`, so "Step N of M" counts only what is shown.
 */
import type { OnboardingStepSlot } from './slots';

export const STEP_IDS = ['units', 'focus', 'profile', 'goal', 'program', 'summary'] as const;
export type StepId = (typeof STEP_IDS)[number];

const TITLES: Readonly<Record<Exclude<StepId, 'program'>, string>> = {
  units: 'Units',
  focus: 'Your focus',
  profile: 'About you',
  goal: 'Your goal',
  summary: 'Your starting targets',
};

export function isStepId(value: string): value is StepId {
  return (STEP_IDS as readonly string[]).includes(value);
}

/** The steps shown, in order: `program` appears after `goal` once a slot is registered. */
export function visibleSteps(slots: readonly OnboardingStepSlot[]): readonly StepId[] {
  const hasProgram = slots.length > 0;
  return STEP_IDS.filter((id) => id !== 'program' || hasProgram);
}

export function stepTitle(id: StepId, slots: readonly OnboardingStepSlot[]): string {
  if (id === 'program') return slots[0]?.title ?? 'Starter program';
  return TITLES[id];
}
