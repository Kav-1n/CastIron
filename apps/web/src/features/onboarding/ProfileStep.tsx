import { Suspense } from 'react';
import { LoadingSkeleton } from '@/ui/Feedback';
import { ProfileFields } from '@/features/targets';
import type { StepProps } from './UnitsStep';
import { goalOf } from './draft';
import { goalRestriction } from './goal';

export interface ProfileStepProps extends StepProps {
  /** `YYYY-MM-DD`, for the age checks. */
  readonly today: string;
}

/** `profile`: the questions behind the starting estimate. The form is the one `/targets` uses, loaded on demand. */
export function ProfileStep({ draft, update, today }: ProfileStepProps) {
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-[length:var(--text-base)] text-fg-muted">
        Used only on your device to estimate starting energy targets.
      </p>
      <Suspense fallback={<LoadingSkeleton lines={5} label="Loading questions" />}>
        <ProfileFields
          value={draft.profile}
          onChange={(profile) => {
            // A profile that restricts the goal (under 18, pregnancy or lactation) turns an earlier Lose or Gain into
            // Maintain right away, so Back and Next can never leave a stale directional goal behind.
            const goal = goalOf(draft);
            const restricted = goalRestriction({ ...draft, profile }, today) !== null;
            update(
              restricted && (goal === 'lose' || goal === 'gain')
                ? { profile, goal: 'maintain' }
                : { profile },
            );
          }}
          units={draft.units}
          today={today}
          numbersLight={draft.numbersLight}
          markRequired
          idPrefix="onboarding"
        />
      </Suspense>
    </div>
  );
}
