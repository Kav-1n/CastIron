/**
 * The onboarding step slot (ON-3 is B6b-1's). A feature adds one entry to `onboardingSteps`, importing its component
 * and callbacks through its own `index.ts`. See `docs/notes/B7a1.md` for the finish semantics.
 */
import type { ComponentType } from 'react';
import type { SettingsFields } from '@castiron/core/schema';
import type { WriteOp } from '@/db';

export interface OnboardingStepProps {
  /** `draft.slots[id]`, JSON-serialisable (it lives in `sessionStorage` until the finish). */
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
  /** Gates Next; the default is valid. */
  readonly setValid: (valid: boolean) => void;
}

export interface OnboardingStepSlot {
  /** A reserved `$step` value. */
  readonly id: 'program';
  readonly position: 'afterGoal';
  /** The step's `h1`. */
  readonly title: string;
  /** Wrap it in `lazy()` so the step stays out of the initial route. */
  readonly Component: ComponentType<OnboardingStepProps>;
  /**
   * Ops that join the finish `putMany`. Do every read before returning. Never return a `settings` or `targets` op:
   * the finish owns both singletons, and a second full put of one in the same `putMany` would revert the first.
   */
  readonly commit?: (value: unknown) => readonly WriteOp[] | Promise<readonly WriteOp[]>;
  /** Settings changes, merged into the finish's one settings put (in array order, before the profile fields). */
  readonly settingsPatch?: (
    value: unknown,
    current: SettingsFields,
  ) => Partial<SettingsFields> | undefined;
}

/** The registered slots. A literal array: registrants add one entry each. */
export const onboardingSteps: readonly OnboardingStepSlot[] = [];
