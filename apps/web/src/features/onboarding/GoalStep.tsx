import { GOAL_RULE } from '@castiron/core/nutrition';
import { Banner } from '@/ui/Banner';
import { NumberField } from '@/ui/NumberField';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import {
  assessProfile,
  LIFE_STAGE_GOAL_NOTICE,
  NUMBERS_LIGHT_GOAL_NOTICE,
  UNDER_18_NOTICE,
} from '@/features/targets';
import { formatMass } from '@/lib/format';
import {
  DEFAULT_GAIN_RATE,
  DEFAULT_LOSE_RATE,
  goalOf,
  type OnboardingDraft,
  type OnboardingGoal,
} from './draft';
import type { ProfileStepProps } from './ProfileStep';

const LIMITS = {
  lose: { min: Math.min(...GOAL_RULE.lossRates), max: Math.max(...GOAL_RULE.lossRates) },
  gain: { min: Math.min(...GOAL_RULE.gainRates), max: Math.max(...GOAL_RULE.gainRates) },
} as const;

const LABELS: Readonly<Record<OnboardingGoal, string>> = {
  lose: 'Lose weight',
  maintain: 'Maintain',
  gain: 'Gain weight',
  track: 'Just track (no calorie target)',
};

export type GoalRestriction = 'under18' | 'lifeStage' | 'numbersLight' | null;

/** Under 18, pregnancy or lactation and Numbers-light offer only Maintain and "Just track" (WB-3, WB-2, TG-5). */
export function goalRestriction(draft: OnboardingDraft, today: string): GoalRestriction {
  if (assessProfile(draft.profile, today).under18) return 'under18';
  if (draft.profile.lifeStage !== 'none') return 'lifeStage';
  if (draft.numbersLight) return 'numbersLight';
  return null;
}

const NOTICES: Readonly<Record<Exclude<GoalRestriction, null>, string>> = {
  under18: UNDER_18_NOTICE,
  lifeStage: LIFE_STAGE_GOAL_NOTICE,
  numbersLight: NUMBERS_LIGHT_GOAL_NOTICE,
};

/** The goal the step shows as selected: a restricted draft never shows Lose or Gain. */
export function shownGoal(draft: OnboardingDraft, today: string): OnboardingGoal {
  const goal = goalOf(draft);
  return goalRestriction(draft, today) !== null && (goal === 'lose' || goal === 'gain')
    ? 'maintain'
    : goal;
}

/** `goal` (TG-1): lose, maintain, gain or just track, with the weekly rate for a directional goal. */
export function GoalStep({ draft, update, today }: ProfileStepProps) {
  const restriction = goalRestriction(draft, today);
  const goal = shownGoal(draft, today);
  const options: readonly OnboardingGoal[] =
    restriction === null ? ['lose', 'maintain', 'gain', 'track'] : ['maintain', 'track'];
  const directional = goal === 'lose' || goal === 'gain';
  const limits = goal === 'lose' ? LIMITS.lose : LIMITS.gain;
  const weightKg = draft.profile.weightKg;
  const weekly =
    directional && weightKg !== null && !draft.numbersLight
      ? (draft.ratePctPerWeek / 100) * weightKg
      : null;

  return (
    <div className="flex flex-col gap-4">
      {restriction === null ? null : <Banner variant="wellbeing">{NOTICES[restriction]}</Banner>}
      <RadioGroup
        label="Goal"
        value={goal}
        onChange={(next) => {
          const nextGoal = next as OnboardingGoal;
          update({
            goal: nextGoal,
            ...(nextGoal === 'lose'
              ? { ratePctPerWeek: DEFAULT_LOSE_RATE }
              : nextGoal === 'gain'
                ? { ratePctPerWeek: DEFAULT_GAIN_RATE }
                : {}),
          });
        }}
      >
        {options.map((id) => (
          <Radio key={id} value={id}>
            {LABELS[id]}
          </Radio>
        ))}
      </RadioGroup>
      {directional ? (
        <NumberField
          label="Weekly rate"
          unit="% of body weight"
          value={draft.ratePctPerWeek}
          minValue={limits.min}
          maxValue={limits.max}
          step={0.05}
          formatOptions={{ useGrouping: false, maximumFractionDigits: 2 }}
          {...(weekly === null
            ? {}
            : { description: `About ${formatMass(weekly, draft.units.mass)} a week` })}
          onChange={(next) => {
            if (Number.isFinite(next)) update({ ratePctPerWeek: next });
          }}
        />
      ) : null}
    </div>
  );
}
