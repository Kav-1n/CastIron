/**
 * The pure side of the targets editor and the onboarding summary: the draft the user is editing, the overlay of that
 * draft on a stored `CheckInInput`, the live proposal, the custom-split fit warning, K22's balanced fallback and the
 * guards that come from `proposeCheckIn`'s own statuses.
 */
import {
  GOAL_RULE,
  ageInYears,
  customSplitMinimumKcal,
  proposeCheckIn,
  type CheckInInput,
  type CheckInProposal,
} from '@castiron/core/nutrition';
import type { DailyTargets, Measure, TargetsFields } from '@castiron/core/schema';
import { lbToKg } from '@castiron/core/units';
import { birthYearMonth, type ProfileDraft } from './fields/profile';

export interface TargetsDraft {
  readonly mode: TargetsFields['mode'];
  readonly goal: TargetsFields['goal'];
  readonly ratePctPerWeek: number;
  /** Canonical kg, `null` for none. */
  readonly goalWeightKg: number | null;
  readonly macros: TargetsFields['macros'];
  readonly staticExercise: TargetsFields['staticExercise'];
  readonly manual: DailyTargets | null;
  readonly checkInWeekday: TargetsFields['checkInWeekday'];
  readonly trainingDayShift: TargetsFields['trainingDayShift'];
  readonly waterMl: number | null;
  readonly belowFloorAck: boolean;
}

function goalWeightKgOf(goalWeight: Measure<'kg' | 'lb'> | null): number | null {
  if (goalWeight === null) return null;
  return goalWeight.unit === 'lb' ? lbToKg(goalWeight.value) : goalWeight.value;
}

export function targetsDraftFrom(targets: TargetsFields): TargetsDraft {
  return {
    mode: targets.mode,
    goal: targets.goal,
    ratePctPerWeek: targets.ratePctPerWeek,
    goalWeightKg: goalWeightKgOf(targets.goalWeight),
    macros: targets.macros,
    staticExercise: targets.staticExercise,
    manual: targets.manual,
    checkInWeekday: targets.checkInWeekday,
    trainingDayShift: targets.trainingDayShift,
    waterMl: targets.waterMl,
    belowFloorAck: targets.belowFloorAck,
  };
}

/** The draft's fields over the stored record (unknown fields of a newer record stay as they are). */
export function mergeDraftIntoTargets(current: TargetsFields, draft: TargetsDraft): TargetsFields {
  const { goalWeightKg, ...fields } = draft;
  return {
    ...current,
    ...fields,
    goal: draft.mode === 'off' ? 'track' : draft.goal,
    goalWeight: goalWeightKg === null ? null : { value: goalWeightKg, unit: 'kg' },
  };
}

/** The draft overlaid on `base` (the stored data): the input of a live preview or of Save. */
export function applyTargetsDraft(base: CheckInInput, draft: TargetsDraft): CheckInInput {
  return {
    ...base,
    mode: draft.mode,
    goal: draft.mode === 'off' ? 'track' : draft.goal,
    goalWeightKg: draft.goalWeightKg,
    ratePctPerWeek: draft.ratePctPerWeek,
    macros: draft.macros,
    staticExercise: draft.staticExercise,
    manual: draft.manual,
    belowFloorAck: draft.belowFloorAck,
    goalChange: true,
  };
}

/**
 * The profile answers over `base`. The weight in the draft stands in for the trend when there is no weigh-in yet
 * (first setup); an existing trend wins unless `useDraftWeight` is set (onboarding asks for today's weight).
 */
export function applyProfileDraft(
  base: CheckInInput,
  draft: ProfileDraft,
  today: string,
  { useDraftWeight = false }: { readonly useDraftWeight?: boolean } = {},
): CheckInInput {
  const ym = birthYearMonth(draft);
  const age = ym === null ? Number.NaN : (ageInYears(ym, today) ?? Number.NaN);
  const weightKg =
    draft.weightKg !== null && (useDraftWeight || !Number.isFinite(base.trendWeightKg))
      ? draft.weightKg
      : base.trendWeightKg;
  return {
    ...base,
    profile: {
      ...base.profile,
      weightKg,
      heightCm: draft.equationSex !== null && draft.heightCm !== null ? draft.heightCm : Number.NaN,
      ageYears: age,
      equationSex: draft.equationSex ?? 'neither',
    },
    trendWeightKg: weightKg,
    lifeStage: draft.lifeStage,
    activityPal: draft.activityPal ?? Number.NaN,
  };
}

export interface SaveProposal {
  readonly proposal: CheckInProposal;
  /** K22: the custom split did not fit, so the check-in was computed with Balanced. */
  readonly fellBackToBalanced: boolean;
}

/**
 * The proposal Save writes. K22: when the custom split does not fit the energy target, the check-in comes from the
 * same input with the `balanced` preset (the stored targets keep the custom split).
 */
export function proposeForSave(input: CheckInInput): SaveProposal {
  const proposal = proposeCheckIn(input);
  if (proposal.status === 'invalid' && proposal.reason === 'customSplit') {
    return {
      proposal: proposeCheckIn({ ...input, macros: { ...input.macros, preset: 'balanced' } }),
      fellBackToBalanced: true,
    };
  }
  return { proposal, fellBackToBalanced: false };
}

/** Whether `energyKcal` is under the minimum the custom split needs (`null`: no minimum is known). */
export function splitDoesNotFit(energyKcal: number, minimumKcal: number | null): boolean {
  return minimumKcal !== null && Number.isFinite(energyKcal) && energyKcal < minimumKcal;
}

/**
 * The minimum the custom split needs in kcal per day, when the energy target is below it (B1c-review issue 3);
 * `null` shows no warning.
 */
export function customSplitWarningKcal(
  input: CheckInInput,
  proposal: CheckInProposal,
): number | null {
  const custom = input.macros.custom;
  if (input.macros.preset !== 'custom' || custom == null) return null;
  if (proposal.status === 'invalid' && proposal.reason === 'customSplit') {
    return splitDoesNotFit(proposal.energyKcal, proposal.minimumKcal) ? proposal.minimumKcal : null;
  }
  if (proposal.status !== 'ok' || proposal.inputs.macroInput === null) return null;
  const minimum = customSplitMinimumKcal({
    weightKg: input.profile.weightKg,
    heightCm: input.profile.heightCm,
    bodyFatPct: input.profile.bodyFatPct ?? null,
    deficit: proposal.inputs.macroInput.deficit,
    preset: 'custom',
    leanMassMode: input.macros.leanMassMode ?? false,
    custom,
  });
  return splitDoesNotFit(proposal.targets.energyKcal, minimum) ? minimum : null;
}

export interface TargetGuards {
  /** Under 18: no loss, gain, rate, goal weight or BMI wording. */
  readonly under18: boolean;
  /** Pregnancy or lactation: no loss, deficit or rate. */
  readonly lifeStage: boolean;
}

/**
 * The guards, read from `proposeCheckIn`'s own statuses by asking for a loss goal. Placeholder body numbers are used
 * only when the real ones are missing, so a half-filled profile still gets the right guard.
 */
export function targetGuards(input: CheckInInput): TargetGuards {
  const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);
  const probe = proposeCheckIn({
    ...input,
    mode: 'adaptive',
    goal: 'lose',
    ratePctPerWeek: GOAL_RULE.defaultLoss,
    goalWeightKg: null,
    goalChange: true,
    profile: {
      ...input.profile,
      weightKg: finite(input.profile.weightKg, 70),
      heightCm: finite(input.profile.heightCm, 170),
    },
    trendWeightKg: finite(input.trendWeightKg, 70),
    activityPal: finite(input.activityPal, 1.55),
  });
  return {
    under18: probe.status === 'adultTargetsOnly',
    lifeStage: probe.status === 'lifeStage' || input.lifeStage !== 'none',
  };
}
