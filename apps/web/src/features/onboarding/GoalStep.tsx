import { useEffect, useState } from 'react';
import { bmi } from '@castiron/core/body';
import { ageInYears, GOAL_RULE, proposeCheckIn } from '@castiron/core/nutrition';
import { getDayTargets, getSettings } from '@/db';
import { Banner } from '@/ui/Banner';
import { NumberField } from '@/ui/NumberField';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import {
  birthYearMonth,
  LIFE_STAGE_GOAL_NOTICE,
  loadTargetsKit,
  LOW_BMI_NOTICE,
  MeasureInput,
  NUMBERS_LIGHT_GOAL_NOTICE,
  ONBOARDING_MACRO_PRESETS,
  UNDER_18_NOTICE,
  type OnboardingMacroPreset,
} from '@/features/targets';
import { formatEnergy, formatMass } from '@/lib/format';
import {
  DEFAULT_GAIN_RATE,
  DEFAULT_LOSE_RATE,
  type OnboardingDraft,
  type OnboardingGoal,
} from './draft';
import { goalRestriction, shownGoal, type GoalRestriction } from './goal';
import type { ProfileStepProps } from './ProfileStep';

const LIMITS = {
  lose: { min: Math.min(...GOAL_RULE.lossRates), max: Math.max(...GOAL_RULE.lossRates) },
  gain: { min: Math.min(...GOAL_RULE.gainRates), max: Math.max(...GOAL_RULE.gainRates) },
} as const;

const LABELS: Readonly<Record<OnboardingGoal, string>> = {
  lose: 'Lose weight',
  maintain: 'Maintain',
  gain: 'Gain weight',
  track: 'Just track (no energy target)',
};

const NOTICES: Readonly<Record<Exclude<GoalRestriction, null>, string>> = {
  under18: UNDER_18_NOTICE,
  lifeStage: LIFE_STAGE_GOAL_NOTICE,
  numbersLight: NUMBERS_LIGHT_GOAL_NOTICE,
};

/** True when the optional goal weight puts BMI below the safe 18.5 threshold (WB-3 / TG-5). */
export function isGoalWeightLowBmi(draft: OnboardingDraft, today: string): boolean {
  if (goalRestriction(draft, today) !== null) return false;
  if (shownGoal(draft, today) === 'track') return false;
  const { goalWeightKg, profile } = draft;
  if (goalWeightKg === null || profile.heightCm === null) return false;
  const goalBmi = bmi(goalWeightKg, profile.heightCm);
  return goalBmi !== null && goalBmi < GOAL_RULE.minGoalBmi;
}

type LoadedTargetsKit = Awaited<ReturnType<typeof loadTargetsKit>>;
type LoadedDayTargets = NonNullable<Awaited<ReturnType<typeof getDayTargets>>>;

interface GoalPreviewContext {
  readonly kit: LoadedTargetsKit;
  readonly base: Awaited<ReturnType<LoadedTargetsKit['buildCheckInInput']>>;
  readonly rerun: boolean;
  readonly previousTdee: LoadedDayTargets['checkIn']['tdee'] | null;
  readonly previousTargets: LoadedDayTargets['base'] | null;
}

type GoalPreviewState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly context: GoalPreviewContext }
  | { readonly status: 'error' };

/** `goal` (TG-1): lose, maintain, gain or just track, with rate, optional goal weight and macro preset. */
export function GoalStep({ draft, update, today }: ProfileStepProps) {
  const [previewState, setPreviewState] = useState<GoalPreviewState>({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadTargetsKit(), getSettings()])
      .then(async ([kit, settings]) => {
        const [base, dayTargets] = await Promise.all([
          kit.buildCheckInInput(today),
          settings.onboardingCompletedAt === null ? Promise.resolve(null) : getDayTargets(today),
        ]);
        if (cancelled) return;
        setPreviewState({
          status: 'ready',
          context: {
            kit,
            base,
            rerun: dayTargets !== null,
            previousTdee: dayTargets?.checkIn.tdee ?? null,
            previousTargets: dayTargets?.base ?? null,
          },
        });
      })
      .catch(() => {
        if (!cancelled) setPreviewState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [today]);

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

  const ym = birthYearMonth(draft.profile);
  const ageYears = ym === null ? Number.NaN : (ageInYears(ym, today) ?? Number.NaN);
  const effectiveMacroPreset: OnboardingMacroPreset =
    restriction === 'under18' ? 'balanced' : draft.macroPreset;
  const canPreview =
    directional &&
    !draft.numbersLight &&
    draft.profile.equationSex !== null &&
    draft.profile.heightCm !== null &&
    weightKg !== null &&
    draft.profile.activityPal !== null &&
    Number.isFinite(ageYears);
  const preview = !canPreview
    ? null
    : previewState.status === 'ready'
      ? previewState.context.kit.proposeForSave({
          ...previewState.context.kit.applyProfileDraft(
            previewState.context.base,
            draft.profile,
            today,
            { useDraftWeight: true },
          ),
          mode: 'adaptive',
          goal,
          ratePctPerWeek: draft.ratePctPerWeek,
          goalWeightKg: null,
          macros: { preset: effectiveMacroPreset, custom: null, leanMassMode: false },
          manual: null,
          belowFloorAck: false,
          ...(previewState.context.rerun &&
          previewState.context.previousTdee !== null &&
          previewState.context.previousTargets !== null
            ? {
                goalChange: true,
                previousTdee: previewState.context.previousTdee,
                previousTargets: previewState.context.previousTargets,
              }
            : { goalChange: false, previousTdee: null, previousTargets: null }),
        }).proposal
      : previewState.status === 'error'
        ? proposeCheckIn({
            today,
            mode: 'adaptive',
            profile: {
              weightKg,
              heightCm: draft.profile.heightCm,
              ageYears,
              equationSex: draft.profile.equationSex,
            },
            trendWeightKg: weightKg,
            lifeStage: draft.profile.lifeStage,
            activityPal: draft.profile.activityPal,
            staticExercise: 'palIncludesExercise',
            netExerciseKcal: 0,
            goal,
            ratePctPerWeek: draft.ratePctPerWeek,
            goalWeightKg: null,
            macros: { preset: effectiveMacroPreset, custom: null, leanMassMode: false },
            manual: null,
            belowFloorAck: false,
            weighIns: [],
            intake: [],
            previousTdee: null,
            previousTargets: null,
            goalChange: false,
          })
        : null;
  const estimatedKcal = preview?.status === 'ok' ? preview.targets.energyKcal : null;

  const rateDescription =
    weekly === null
      ? 'Percent of body weight per week'
      : estimatedKcal === null
        ? `Percent of body weight per week. About ${formatMass(weekly, draft.units.mass)} a week`
        : `Percent of body weight per week. About ${formatMass(weekly, draft.units.mass)} a week (about ${formatEnergy(estimatedKcal, draft.units.energy)}/day)`;

  const showGoalWeight = restriction === null && goal !== 'track';
  const goalWeightError = isGoalWeightLowBmi(draft, today) ? LOW_BMI_NOTICE : undefined;
  const showMacroPreset = goal !== 'track' && restriction !== 'under18';

  return (
    <div className="flex flex-col gap-5">
      {canPreview && previewState.status === 'loading' ? (
        <span role="status" aria-label="Loading target estimate" className="sr-only">
          Loading target estimate
        </span>
      ) : null}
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
          unit="%"
          value={draft.ratePctPerWeek}
          minValue={limits.min}
          maxValue={limits.max}
          step={0.05}
          formatOptions={{ useGrouping: false, maximumFractionDigits: 2 }}
          description={rateDescription}
          onChange={(next) => {
            if (Number.isFinite(next)) update({ ratePctPerWeek: next });
          }}
        />
      ) : null}
      {showGoalWeight ? (
        <MeasureInput
          label="Goal weight (optional)"
          unit={draft.units.mass}
          canonical={draft.goalWeightKg}
          onCanonicalChange={(goalWeightKg) => {
            update({ goalWeightKg });
          }}
          minCanonical={20}
          maxCanonical={500}
          {...(goalWeightError !== undefined ? { errorMessage: goalWeightError } : {})}
        />
      ) : null}
      {showMacroPreset ? (
        <RadioGroup
          label="Macro preset"
          value={draft.macroPreset}
          onChange={(next) => {
            update({ macroPreset: next as OnboardingMacroPreset });
          }}
        >
          {ONBOARDING_MACRO_PRESETS.map((preset) => (
            <Radio key={preset.id} value={preset.id} description={preset.note}>
              {preset.label}
            </Radio>
          ))}
        </RadioGroup>
      ) : null}
    </div>
  );
}
