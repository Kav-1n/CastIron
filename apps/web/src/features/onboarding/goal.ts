/**
 * Which goals the setup may offer for a draft, and the goal that is effective for it. Shared by the goal step (what it
 * shows) and the finish (what it writes), so the two can never disagree.
 */
import { assessProfile } from '@/features/targets';
import { goalOf, type OnboardingDraft, type OnboardingGoal } from './draft';

export type GoalRestriction = 'under18' | 'lifeStage' | 'numbersLight' | null;

/** Under 18, pregnancy or lactation and Numbers-light offer only Maintain and "Just track" (WB-3, WB-2, TG-5). */
export function goalRestriction(draft: OnboardingDraft, today: string): GoalRestriction {
  if (assessProfile(draft.profile, today).under18) return 'under18';
  if (draft.profile.lifeStage !== 'none') return 'lifeStage';
  if (draft.numbersLight) return 'numbersLight';
  return null;
}

/** The effective goal: a restricted draft never means Lose or Gain, whatever an earlier answer left in `draft.goal`. */
export function shownGoal(draft: OnboardingDraft, today: string): OnboardingGoal {
  const goal = goalOf(draft);
  return goalRestriction(draft, today) !== null && (goal === 'lose' || goal === 'gain')
    ? 'maintain'
    : goal;
}
