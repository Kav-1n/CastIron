import type { ReactNode } from 'react';
import { GOAL_RULE } from '@castiron/core/nutrition';
import type { MassUnit } from '@castiron/core/schema';
import { formatMass } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { NumberField } from '@/ui/NumberField';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import { MeasureInput } from '../fields/MeasureInput';
import { NUMBERS_LIGHT_GOAL_NOTICE, UNDER_18_NOTICE } from '../copy';
import type { TargetGuards, TargetsDraft } from '../proposal';

export interface SectionProps {
  readonly draft: TargetsDraft;
  readonly onDraft: (patch: Partial<TargetsDraft>) => void;
  readonly isDisabled: boolean;
  readonly numbersLight: boolean;
}

/** Copy from content.md §3.2 (WB-3). */
export { UNDER_18_NOTICE };

export const INCOMPLETE_PROFILE_NOTICE =
  'Complete your profile (height, age, activity) to enable Adaptive or Static targets';

/**
 * The Card above each group already shows the group's name as its heading, so the group's own label stays for assistive
 * technology only (the radio group keeps its accessible name).
 */
// ui/RadioGroup renders the React Aria group label as a first-child <span>, not a <label>.
const GROUP_LABEL_HIDDEN = '[&>span:first-child]:sr-only';

const MODE_OPTIONS = [
  {
    id: 'adaptive',
    label: 'Adaptive',
    note: 'Calibrates every week from your weigh-ins and logged days. Exercise calories are informational only.',
  },
  {
    id: 'static',
    label: 'Static',
    note: 'A formula estimate (Mifflin-St Jeor, or Katch-McArdle when body fat is known) times your activity level.',
  },
  {
    id: 'manual',
    label: 'Manual',
    note: 'You set energy, protein, carbs, fat and fiber yourself.',
  },
  {
    id: 'off',
    label: 'Off',
    note: 'Tracking only. Hides target and remaining bars across Today and Diary.',
  },
] as const;

export interface ModeSectionProps extends SectionProps {
  readonly guards: TargetGuards;
  /** Adaptive and Static need a complete profile. */
  readonly profileComplete: boolean;
  readonly onMode: (mode: TargetsDraft['mode']) => void;
}

export function ModeSection({
  draft,
  onDraft,
  onMode,
  guards,
  isDisabled,
  numbersLight,
}: ModeSectionProps) {
  const isModeDisabled = (id: (typeof MODE_OPTIONS)[number]['id']): boolean => {
    if (id === 'off') return false;
    if (guards.under18) return true;
    if (id === 'manual') return numbersLight;
    // Keep Adaptive and Static selectable while the profile is incomplete so a selected radio is never
    // rendered disabled; the single incomplete-profile banner explains what is needed before Save enables.
    return false;
  };
  const note = (option: (typeof MODE_OPTIONS)[number]): string => {
    if (option.id === 'manual' && numbersLight && !guards.under18) {
      return 'Turn off Numbers-light to enter energy targets.';
    }
    return option.note;
  };
  return (
    <div className="flex flex-col gap-4">
      <RadioGroup
        label="Target mode"
        className={GROUP_LABEL_HIDDEN}
        value={draft.mode}
        isDisabled={isDisabled}
        onChange={(next) => {
          onMode(next as TargetsDraft['mode']);
        }}
      >
        {MODE_OPTIONS.map((option) => (
          <Radio
            key={option.id}
            value={option.id}
            description={note(option)}
            isDisabled={isModeDisabled(option.id)}
          >
            {option.label}
          </Radio>
        ))}
      </RadioGroup>
      {draft.mode === 'static' ? (
        <RadioGroup
          label="Exercise in Static mode"
          value={draft.staticExercise}
          isDisabled={isDisabled}
          onChange={(next) => {
            onDraft({ staticExercise: next as TargetsDraft['staticExercise'] });
          }}
        >
          <Radio value="palIncludesExercise">PAL includes exercise (default)</Radio>
          <Radio value="addBack50">Low PAL + 50% of logged exercise</Radio>
        </RadioGroup>
      ) : null}
    </div>
  );
}

const GOAL_OPTIONS = [
  { id: 'lose', label: 'Lose weight' },
  { id: 'maintain', label: 'Maintain' },
  { id: 'gain', label: 'Gain weight' },
] as const;

const RATE_LIMITS = {
  lose: { min: Math.min(...GOAL_RULE.lossRates), max: Math.max(...GOAL_RULE.lossRates) },
  gain: { min: Math.min(...GOAL_RULE.gainRates), max: Math.max(...GOAL_RULE.gainRates) },
} as const;

export function defaultRateFor(goal: 'lose' | 'gain'): number {
  return goal === 'lose' ? GOAL_RULE.defaultLoss : GOAL_RULE.defaultGain;
}

export interface GoalSectionProps extends SectionProps {
  readonly guards: TargetGuards;
  readonly massUnit: MassUnit;
  /** Trend weight in kg for the weekly amount, `NaN` when unknown. */
  readonly trendWeightKg: number;
  /** The notice for a `lowBmi` proposal, shown beside the goal weight. */
  readonly goalWeightError?: string;
  readonly children?: ReactNode;
}

export function GoalSection({
  draft,
  onDraft,
  guards,
  massUnit,
  trendWeightKg,
  goalWeightError,
  isDisabled,
  numbersLight,
  children,
}: GoalSectionProps) {
  if (guards.under18) {
    return <Banner variant="wellbeing">{UNDER_18_NOTICE}</Banner>;
  }
  // Numbers-light offers Maintain only: a weekly rate and goal weight are numbers the mode hides (WB-2).
  const goal = numbersLight || draft.goal === 'track' ? 'maintain' : draft.goal;
  const directional = goal === 'lose' || goal === 'gain';
  const limits = goal === 'lose' ? RATE_LIMITS.lose : RATE_LIMITS.gain;
  const weekly =
    directional && Number.isFinite(trendWeightKg)
      ? (draft.ratePctPerWeek / 100) * trendWeightKg
      : null;
  const showRate = directional && !guards.lifeStage && !numbersLight;
  return (
    <div className="flex flex-col gap-4">
      {numbersLight ? <Banner variant="wellbeing">{NUMBERS_LIGHT_GOAL_NOTICE}</Banner> : null}
      <RadioGroup
        label="Goal"
        className={GROUP_LABEL_HIDDEN}
        value={goal}
        isDisabled={isDisabled}
        onChange={(next) => {
          const nextGoal = next as 'lose' | 'maintain' | 'gain';
          onDraft({
            goal: nextGoal,
            ...(nextGoal === 'maintain' ? {} : { ratePctPerWeek: defaultRateFor(nextGoal) }),
          });
        }}
      >
        {GOAL_OPTIONS.map((option) => (
          <Radio
            key={option.id}
            value={option.id}
            isDisabled={(guards.lifeStage || numbersLight) && option.id !== 'maintain'}
          >
            {option.label}
          </Radio>
        ))}
      </RadioGroup>
      {showRate ? (
        <NumberField
          label="Weekly rate"
          unit="%"
          value={draft.ratePctPerWeek}
          minValue={limits.min}
          maxValue={limits.max}
          step={0.05}
          formatOptions={{ useGrouping: false, maximumFractionDigits: 2 }}
          isDisabled={isDisabled}
          description={
            weekly === null
              ? 'Percent of body weight per week'
              : `Percent of body weight per week. About ${formatMass(weekly, massUnit)} a week`
          }
          onChange={(next) => {
            if (Number.isFinite(next)) onDraft({ ratePctPerWeek: next });
          }}
        />
      ) : null}
      {numbersLight || guards.lifeStage ? null : (
        <MeasureInput
          label="Goal weight (optional)"
          unit={massUnit}
          canonical={draft.goalWeightKg}
          onCanonicalChange={(kg) => {
            onDraft({ goalWeightKg: kg });
          }}
          minCanonical={20}
          maxCanonical={500}
          isDisabled={isDisabled}
          {...(goalWeightError !== undefined ? { errorMessage: goalWeightError } : {})}
        />
      )}
      {children}
    </div>
  );
}
