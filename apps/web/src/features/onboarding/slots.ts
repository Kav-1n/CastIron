/**
 * The onboarding step slot (ON-3 is B6b-1's). A feature adds one entry to `onboardingSteps`, importing its component
 * and callbacks through its own `index.ts`. See `docs/notes/B7a1.md` and `docs/notes/B6b-1.md` for the finish semantics.
 */
import type { ComponentType } from 'react';
import type { SettingsFields } from '@castiron/core/schema';
import type { WriteOp } from '@/db';
import {
  applyOnboardingProgramPrimary,
  applyOnboardingProgramSecondary,
  commitOnboardingProgram,
  onboardingProgramSummaryLine,
  patchOnboardingProgramSettings,
  ProgramOnboardingStep,
} from '@/features/training';

export interface OnboardingStepProps {
  /** `draft.slots[id]`, JSON-serialisable (it lives in `sessionStorage` until the finish). */
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
  /** Gates Next (or the slot footer's primary submit action); the default is valid. */
  readonly setValid: (valid: boolean) => void;
}

/** Optional custom primary + secondary footer actions owned by `OnboardingPage` (e.g. ON-3). */
export interface OnboardingStepFooter {
  /** Form submit button label (Enter submits; gated by `setValid`). */
  readonly primaryLabel: string;
  /** Secondary action label (never gated by `setValid`). */
  readonly secondaryLabel: string;
  /** Transforms the slot value before advancing on the primary submit action. */
  readonly onPrimary?: (value: unknown) => unknown;
  /** Transforms the slot value before advancing on the secondary action. */
  readonly onSecondary?: (value: unknown) => unknown;
}

export interface OnboardingCommitContext {
  /** The units the user finishes onboarding with (including when the Units step was skipped). */
  readonly units: SettingsFields['units'];
}

export interface OnboardingStepSlot {
  /** A reserved `$step` value. */
  readonly id: 'program';
  readonly position: 'afterGoal';
  /** The step's `h1`. */
  readonly title: string;
  /** Wrap it in `lazy()` so the step stays out of the initial route. */
  readonly Component: ComponentType<OnboardingStepProps>;
  /** Optional primary/secondary footer actions replacing the generic Next button. */
  readonly footer?: OnboardingStepFooter;
  /** Optional one-line summary rendered under `SummaryStep` when the slot chose something to commit. */
  readonly summaryLine?: (value: unknown) => string | null;
  /**
   * Ops that join the finish `putMany`. Do every read before returning. Never return a `settings` or `targets` op:
   * the finish owns both singletons, and a second full put of one in the same `putMany` would revert the first.
   */
  readonly commit?: (
    value: unknown,
    context?: OnboardingCommitContext,
  ) => readonly WriteOp[] | Promise<readonly WriteOp[]>;
  /** Settings changes, merged into the finish's one settings put (in array order, before the profile fields). */
  readonly settingsPatch?: (
    value: unknown,
    current: SettingsFields,
  ) => Partial<SettingsFields> | undefined;
}

/** The registered slots. A literal array: registrants add one entry each. */
export const onboardingSteps: readonly OnboardingStepSlot[] = [
  {
    id: 'program',
    position: 'afterGoal',
    title: 'Pick a starter program',
    Component: ProgramOnboardingStep,
    footer: {
      primaryLabel: 'Use this program',
      secondaryLabel: 'Not now',
      onPrimary: applyOnboardingProgramPrimary,
      onSecondary: applyOnboardingProgramSecondary,
    },
    summaryLine: onboardingProgramSummaryLine,
    settingsPatch: patchOnboardingProgramSettings,
    commit: commitOnboardingProgram,
  },
];
