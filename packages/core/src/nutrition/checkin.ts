/**
 * Use proposeCheckIn or validateManualTargets when setting targets. The lower-level
 * macroTargets and validateManualEnergy helpers default minimumKcal to 0.
 */
import { bmi, bodyComposition, estimateBodyFatPct } from '../body/composition.ts';
import { diffDays, weekdayOf, type Day } from '../schema/common.ts';
import { completeIntakeDays, isLoggedDay, type IntakeDay } from './completeness.ts';
import { bmr, formulaTdee, type EnergyProfile, type LifeStage } from './energy.ts';
import { exerciseBudget, type StaticExercise, type TargetMode } from './exercise-energy.ts';
import { energyGoal, GOAL_RULE, validateManualEnergy, type NutritionGoal } from './goals.ts';
import {
  customSplitMinimumKcal,
  KCAL_PER_GRAM,
  MACRO_RULE,
  macroTargets,
  type MacroInput,
  type MacroTargets,
} from './macros.ts';
import {
  adaptiveTdee,
  clampWeeklyChange,
  tissueEnergyDensity,
  TDEE_RULE,
  type AdaptiveTdeeInput,
  type TdeePoint,
} from './tdee.ts';
import { CALC_VERSION } from './version.ts';
import { LABEL_ENERGY_TOLERANCE } from './validate.ts';

/** Low-intake prompt thresholds (science.md §13 / PRD WB-5). */
export const LOW_INTAKE_RULE = {
  rollingDays: 7,
  minimumLoggedDays: 4,
  consecutiveDays: 14,
} as const;
export const FIRST_CHECK_IN_MIN_DAYS = 7;

/** The first chosen weekday must be at least a week after targets start. A missed date stays due. */
export function isCheckInDue(input: {
  today: Day;
  weekday: number;
  targetsStartDay: Day;
  lastDecisionDay?: Day | null;
}) {
  if (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6) return false;
  const daysSinceScheduled = (weekdayOf(input.today) + 7 - input.weekday) % 7;
  if (input.lastDecisionDay != null)
    return diffDays(input.lastDecisionDay, input.today) > daysSinceScheduled;
  return (
    diffDays(input.targetsStartDay, input.today) - daysSinceScheduled >= FIRST_CHECK_IN_MIN_DAYS
  );
}

export function maintenanceBreakDue(
  today: Day,
  deficitStarted: Day | null,
  scheduledWeeks: number = GOAL_RULE.maintenanceBreakWeeks,
) {
  if (
    deficitStarted === null ||
    !Number.isFinite(scheduledWeeks) ||
    scheduledWeeks < GOAL_RULE.breakScheduleWeeks[0] ||
    scheduledWeeks > GOAL_RULE.breakScheduleWeeks[1]
  )
    return false;
  return diffDays(deficitStarted, today) >= scheduledWeeks * 7;
}

/** Use live check-ins in effective order, including their HLC/id tie-breakers. */
export function continuousDeficitStart(
  today: Day,
  history: readonly {
    effectiveFrom: Day;
    targets: { energyKcal: number };
    tdee: { estimateKcal: number } | null;
    /** Static exercise add-back recorded in inputs.budget, if enabled. */
    addBackKcal?: number;
  }[],
) {
  let start: Day | null = null;
  for (const entry of history) {
    if (entry.effectiveFrom > today) break;
    const maintenance = (entry.tdee?.estimateKcal ?? 0) + (entry.addBackKcal ?? 0);
    start =
      entry.tdee && entry.targets.energyKcal < maintenance ? (start ?? entry.effectiveFrom) : null;
  }
  return start;
}

/** WB-5 uses logged intake, excluding manually incomplete days. Automatic completeness is for adaptive TDEE. */
export function lowIntakeCheckIn(today: Day, intake: readonly IntakeDay[], floorKcal: number) {
  if (!Number.isFinite(floorKcal) || floorKcal <= 0) return false;
  const { rollingDays, minimumLoggedDays, consecutiveDays } = LOW_INTAKE_RULE;
  const values = new Map<number, number>();
  for (const day of intake) {
    if (day.complete === false || !isLoggedDay(day)) continue;
    const ago = diffDays(day.day, today);
    if (ago >= 0 && ago < rollingDays + consecutiveDays - 1) values.set(ago, day.energyKcal);
  }
  for (let end = 0; end < consecutiveDays; end++) {
    let average = 0;
    let count = 0;
    for (let offset = 0; offset < rollingDays; offset++) {
      const kcal = values.get(end + offset);
      if (kcal === undefined) continue;
      count++;
      average += (kcal - average) / count;
    }
    if (count < minimumLoggedDays || average >= floorKcal) return false;
  }
  return true;
}

export interface CheckInInput {
  today: Day;
  mode: TargetMode;
  profile: EnergyProfile;
  trendWeightKg: number;
  lifeStage: LifeStage;
  activityPal: number;
  /** Previously published baseline expenditure (pre-exercise add-back). */
  previousTdee?: TdeePoint | null;
  previousTargets?: MacroTargets | null;
  /** Explicit changes to goals or modes establish a fresh target immediately. */
  goalChange?: boolean;
  staticExercise: StaticExercise;
  netExerciseKcal?: number;
  weighIns: AdaptiveTdeeInput['weighIns'];
  intake: readonly IntakeDay[];
  goal: NutritionGoal;
  goalWeightKg?: number | null;
  ratePctPerWeek?: number | null;
  macros: Pick<MacroInput, 'preset' | 'custom' | 'leanMassMode'>;
  manual?: MacroTargets | null;
  belowFloorAck?: boolean;
  previousTrendWeightKg?: number | null;
}

/**
 * Reason codes on `{ status: 'invalid', ... }` from `proposeCheckIn`:
 * - `'customSplit'`: `macros.preset === 'custom'` has valid bounds, but the clamped `energyKcal` is below
 *   `minimumKcal` (`customSplitMinimumKcal`); carries both `energyKcal` and `minimumKcal`.
 * - `'manualTargets'`: `mode === 'manual'` with a missing, non-finite, negative, or non-positive-energy `manual` target.
 * - `'macroOverflow'`: a non-custom preset's protein and fat floors exceed the target or clamped energy budget.
 * - `'inputs'`: malformed profile, activity/exercise budget, prior TDEE/targets, weigh-in/composition inputs,
 *   non-finite goal rate, or an out-of-bounds/missing `macros.custom` object.
 */
export type CheckInInvalidReason = 'customSplit' | 'manualTargets' | 'macroOverflow' | 'inputs';

export type CheckInInvalid =
  | { status: 'invalid'; reason: 'customSplit'; energyKcal: number; minimumKcal: number }
  | { status: 'invalid'; reason: 'manualTargets' | 'macroOverflow' | 'inputs' };

/**
 * Propose energy and macro targets for an initial setup, goal/mode switch, or weekly adaptive check-in.
 *
 * When `macros.preset === 'custom'` and the clamped energy `E` is at or above `customSplitMinimumKcal`,
 * `macroTargets` receives `maximumKcal + 4.5` (`KCAL_PER_GRAM.fatG / 2`) so whole-gram macro rounding
 * cannot reject a fitting split; `minimumKcal` (WB-5 and life-stage floors) is never relaxed. For preset
 * `'custom'`, a fractional clamped energy is rounded to a whole kcal (up, or down when up would exceed the
 * weekly cap) before `macroTargets`, so `inputs.macroInput.energyKcal` can differ from it by less than 1 kcal.
 *
 * Invalid proposals always include a `reason` (`'customSplit'`, `'manualTargets'`, `'macroOverflow'`, or `'inputs'`).
 */
export function proposeCheckIn(input: CheckInInput) {
  const {
    today,
    mode,
    profile,
    trendWeightKg,
    lifeStage,
    activityPal,
    staticExercise,
    goal,
    goalWeightKg,
    ratePctPerWeek,
    weighIns,
    intake,
    previousTdee,
    previousTargets,
    goalChange = false,
    manual,
    belowFloorAck = false,
    netExerciseKcal = 0,
    previousTrendWeightKg = null,
  } = input;
  if (mode === 'off' || goal === 'track') return { status: 'tracking' as const };
  if (profile.ageYears < 18) return { status: 'adultTargetsOnly' as const };
  const basal = bmr(profile);
  const budget = exerciseBudget(mode, staticExercise, activityPal, netExerciseKcal);
  if (
    !basal ||
    !budget ||
    !Number.isFinite(activityPal) ||
    !Number.isFinite(netExerciseKcal) ||
    (previousTrendWeightKg !== null && !Number.isFinite(previousTrendWeightKg)) ||
    (previousTdee &&
      (!Number.isFinite(previousTdee.estimateKcal) || !Number.isFinite(previousTdee.sdKcal))) ||
    (previousTargets && !finiteTargets(previousTargets))
  )
    return { status: 'invalid' as const, reason: 'inputs' as const };
  const formula = formulaTdee(basal.kcal, budget.pal, lifeStage);
  if (!formula) return { status: 'invalid' as const, reason: 'inputs' as const };
  // B7c reads adaptiveSuspended to explain formula use in adaptive mode. Kind records the decision type.
  const adaptiveSuspended =
    mode === 'adaptive' && lifeStage !== 'none' ? ('lifeStage' as const) : null;
  const shouldAdapt = mode === 'adaptive' && adaptiveSuspended === null;
  const adaptive = shouldAdapt
    ? adaptiveTdee({
        today,
        profile,
        trendWeightKg,
        bmrKcal: basal.kcal,
        pal: budget.pal,
        lifeStage,
        weighIns,
        intake,
        previous: previousTdee ?? null,
      })
    : null;
  if (shouldAdapt && adaptive === null) {
    return { status: 'invalid' as const, reason: 'inputs' as const };
  }
  if (
    adaptive?.status === 'hold' &&
    previousTargets &&
    previousTdee?.source === 'adaptive' &&
    !goalChange
  ) {
    return { status: 'hold' as const, adaptive };
  }

  const estimate = adaptive ?? formula;
  const activeEstimateKcal =
    previousTdee &&
    shouldAdapt &&
    (previousTdee.source === 'adaptive' || (adaptive?.status === 'estimated' && !goalChange))
      ? clampWeeklyChange(previousTdee.estimateKcal, estimate.estimateKcal)
      : estimate.estimateKcal;
  if (activeEstimateKcal === null) {
    return { status: 'invalid' as const, reason: 'inputs' as const };
  }
  const tdee: TdeePoint = {
    estimateKcal: activeEstimateKcal,
    sdKcal: estimate.sdKcal,
    source: estimate.source,
  };
  const currentBmi = bmi(trendWeightKg, profile.heightCm);
  const bodyFatPct =
    profile.bodyFatPct ??
    (currentBmi === null
      ? null
      : estimateBodyFatPct(currentBmi, profile.ageYears, profile.equationSex));
  const composition = bodyFatPct === null ? null : bodyComposition(trendWeightKg, bodyFatPct);
  const density = composition && tissueEnergyDensity(composition.fatMassKg);
  if (density === null) return { status: 'invalid' as const, reason: 'inputs' as const };
  const goalInput = {
    goal,
    goalWeightKg: goalWeightKg ?? null,
    ratePctPerWeek: ratePctPerWeek ?? null,
    ageYears: profile.ageYears,
    equationSex: profile.equationSex,
    lifeStage,
    heightCm: profile.heightCm,
    trendWeightKg,
    bmrKcal: basal.kcal,
    tdeeKcal: tdee.estimateKcal + budget.addBackKcal,
    densityKcalPerKg: density,
  };
  const result = energyGoal(goalInput);
  if (result.status === 'invalid') {
    return { status: 'invalid' as const, reason: 'inputs' as const };
  }
  if (result.status !== 'ok') return result;

  let targets: MacroTargets;
  let macroDetails: ReturnType<typeof macroTargets> = null;
  let macroInput: MacroInput | null = null;
  let warnings: ManualTargetWarning[] = [];
  const lifeStageMinimumKcal = lifeStage === 'none' ? 0 : formula.estimateKcal;
  let minimumKcal = Math.max(result.floorKcal, lifeStageMinimumKcal);
  let maximumKcal: number | undefined;
  if (mode === 'manual') {
    if (!manual || !finiteTargets(manual)) {
      return { status: 'invalid' as const, reason: 'manualTargets' as const };
    }
    const validation = validateManualTargets({
      targets: manual,
      profile,
      activityPal: budget.pal,
      trendWeightKg,
      lifeStage,
      belowFloorAck,
    });
    if (validation.status === 'invalid') {
      return { status: 'invalid' as const, reason: 'manualTargets' as const };
    }
    if (validation.status !== 'ok') return validation;
    warnings = validation.warnings;
    targets = manual;
  } else {
    if (
      shouldAdapt &&
      previousTargets &&
      previousTargets.energyKcal >= minimumKcal &&
      !goalChange
    ) {
      const previousKcal = previousTargets.energyKcal;
      const range = Math.max(
        TDEE_RULE.minWeeklyLimitKcal,
        previousKcal * TDEE_RULE.weeklyLimitFraction,
      );
      minimumKcal = Math.max(minimumKcal, previousKcal - range);
      maximumKcal = previousKcal + range;
    }
    const energyKcal = Math.max(
      minimumKcal,
      Math.min(maximumKcal ?? result.energyKcal, result.energyKcal),
    );
    let targetEnergyKcal = energyKcal;
    if (input.macros.preset === 'custom') {
      const splitMinimumKcal = customSplitMinimumKcal({
        ...input.macros,
        weightKg: trendWeightKg,
        heightCm: profile.heightCm,
        bodyFatPct: profile.bodyFatPct ?? null,
        deficit: energyKcal < goalInput.tdeeKcal,
      });
      if (splitMinimumKcal === null) {
        return { status: 'invalid' as const, reason: 'inputs' as const };
      }
      if (energyKcal < splitMinimumKcal) {
        return {
          status: 'invalid' as const,
          reason: 'customSplit' as const,
          energyKcal,
          minimumKcal: splitMinimumKcal,
        };
      }
      if (!Number.isInteger(energyKcal)) {
        targetEnergyKcal =
          maximumKcal !== undefined && Math.ceil(energyKcal) > maximumKcal
            ? Math.floor(energyKcal)
            : Math.ceil(energyKcal);
      }
    }
    const macroMaximumKcal =
      maximumKcal !== undefined && input.macros.preset === 'custom'
        ? maximumKcal + KCAL_PER_GRAM.fatG / 2
        : maximumKcal;
    macroInput = {
      ...input.macros,
      energyKcal: targetEnergyKcal,
      weightKg: trendWeightKg,
      heightCm: profile.heightCm,
      bodyFatPct: profile.bodyFatPct ?? null,
      deficit: targetEnergyKcal < goalInput.tdeeKcal,
    };
    macroDetails = macroTargets(macroInput, minimumKcal, macroMaximumKcal);
    if (!macroDetails) {
      return { status: 'invalid' as const, reason: 'macroOverflow' as const };
    }
    targets = macroDetails.targets;
  }

  // Explicitly retain the scalars used in the proposal without storing the user's raw diary or weigh-in series.
  const weeklyIntake = completeIntakeDays(intake.filter((entry) => entry.day <= today)).filter(
    (entry) => diffDays(entry.day, today) < LOW_INTAKE_RULE.rollingDays,
  );
  const averageIntakeKcal = weeklyIntake.length
    ? weeklyIntake.reduce((sum, entry) => sum + entry.energyKcal / weeklyIntake.length, 0)
    : null;
  const inputs = {
    ruleVersion: CALC_VERSION,
    mode,
    profile,
    trendWeightKg,
    lifeStage,
    activityPal,
    basal,
    staticExercise,
    netExerciseKcal,
    budget,
    formula,
    previousTdee: previousTdee ?? null,
    previousTargets: previousTargets ?? null,
    adaptiveSuspended,
    goalChange,
    tdee,
    adaptive:
      adaptive && adaptive.status !== 'suspended'
        ? {
            status: adaptive.status,
            confidence: adaptive.confidence,
            coverage: adaptive.coverage,
            estimateKcal: adaptive.estimateKcal,
            sdKcal: adaptive.sdKcal,
            details: adaptive.inputs,
          }
        : null,
    goal: goalInput,
    goalResult: result,
    currentBmi,
    bodyFatPct,
    composition,
    macroInput,
    macroDetails,
    minimumKcal,
    lifeStageMinimumKcal,
    maximumKcal: maximumKcal ?? null,
    belowFloorAck,
    previousTrendWeightKg,
    trendChangeKg: previousTrendWeightKg !== null ? trendWeightKg - previousTrendWeightKg : null,
    averageIntakeKcal:
      averageIntakeKcal === null || !Number.isFinite(averageIntakeKcal) ? null : averageIntakeKcal,
    completeIntakeDays: weeklyIntake.length,
  };
  return {
    status: 'ok' as const,
    effectiveFrom: today,
    kind:
      mode === 'manual'
        ? ('manual' as const)
        : goalChange
          ? ('goalChange' as const)
          : tdee.source === 'adaptive'
            ? ('adaptive' as const)
            : previousTargets
              ? ('static' as const)
              : ('initial' as const),
    targets,
    tdee,
    inputs,
    warnings,
    adaptiveSuspended,
    belowBmr: targets.energyKcal < basal.kcal,
  };
}

function finiteTargets({ energyKcal, proteinG, fatG, carbsG, fiberG }: MacroTargets): boolean {
  return [energyKcal, proteinG, fatG, carbsG, fiberG].every(
    (value) => Number.isFinite(value) && value >= 0,
  );
}

type ManualTargetWarning = 'macroEnergyMismatch' | 'proteinBelowMinimum' | 'fatBelowMinimum';

export function validateManualTargets(input: {
  targets: MacroTargets;
  profile: EnergyProfile;
  activityPal: number;
  trendWeightKg: number;
  lifeStage: LifeStage;
  belowFloorAck: boolean;
}) {
  const { targets, profile, activityPal, trendWeightKg, lifeStage, belowFloorAck } = input;
  if (profile.ageYears < 18) return { status: 'adultTargetsOnly' as const };
  const basal = bmr(profile);
  const formula = basal && formulaTdee(basal.kcal, activityPal, lifeStage);
  if (!formula || !finiteTargets(targets) || !Number.isFinite(trendWeightKg) || trendWeightKg <= 0)
    return { status: 'invalid' as const };
  const { energyKcal, proteinG, carbsG, fatG } = targets;
  if (lifeStage !== 'none' && energyKcal < formula.estimateKcal) {
    return { status: 'lifeStage' as const, minimumKcal: formula.estimateKcal };
  }
  const status = validateManualEnergy(
    energyKcal,
    GOAL_RULE.floors[profile.equationSex],
    belowFloorAck,
  );
  if (status === 'invalid') return { status: 'invalid' as const };
  if (status === 'ackRequired') return { status: 'ackRequired' as const };
  const warnings: ManualTargetWarning[] = [];
  const macroKcal =
    KCAL_PER_GRAM.proteinG * proteinG + KCAL_PER_GRAM.carbsG * carbsG + KCAL_PER_GRAM.fatG * fatG;
  if (Math.abs(macroKcal - energyKcal) > energyKcal * LABEL_ENERGY_TOLERANCE)
    warnings.push('macroEnergyMismatch');
  if (proteinG < Math.ceil(MACRO_RULE.proteinFloor * trendWeightKg))
    warnings.push('proteinBelowMinimum');
  if (fatG < Math.ceil((energyKcal * MACRO_RULE.fatFloor) / KCAL_PER_GRAM.fatG))
    warnings.push('fatBelowMinimum');
  return { status: 'ok' as const, warnings };
}

export type CheckInProposal = ReturnType<typeof proposeCheckIn>;

/** Return an append-only decision for a successful choice, or pass through a non-ok proposal unchanged. */
export function decideCheckIn(proposal: CheckInProposal, decision: 'accept' | 'keepCurrent') {
  if (proposal.status !== 'ok') return proposal;
  const { effectiveFrom, kind, targets, tdee, inputs } = proposal;
  const previous = inputs.previousTargets;
  if (decision === 'keepCurrent') {
    if (!previous) return null;
    const reasons: ('adultTargetsOnly' | 'invalidTargets' | 'belowMinimum' | 'lifeStage')[] = [];
    if (inputs.profile.ageYears < 18) reasons.push('adultTargetsOnly');
    if (previous.energyKcal <= 0 || !finiteTargets(previous)) reasons.push('invalidTargets');
    if (previous.energyKcal < inputs.minimumKcal) reasons.push('belowMinimum');
    if (previous.energyKcal < inputs.lifeStageMinimumKcal) reasons.push('lifeStage');
    if (reasons.length) return { status: 'unsafe' as const, reasons };
    if (inputs.mode !== 'adaptive')
      return { status: 'unsafe' as const, reasons: ['adaptiveOnly' as const] };
  }
  return {
    status: 'ok' as const,
    effectiveFrom,
    kind: decision === 'keepCurrent' ? ('adaptive' as const) : kind,
    goal: inputs.goal.goal,
    targets: decision === 'keepCurrent' ? (previous ?? targets) : targets,
    tdee:
      decision === 'keepCurrent' && !proposal.adaptiveSuspended
        ? (inputs.previousTdee ?? tdee)
        : tdee,
    inputs: { ...inputs, proposedTargets: targets, decision },
  };
}
