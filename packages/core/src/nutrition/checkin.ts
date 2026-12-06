import { bmi, bodyComposition, estimateBodyFatPct } from '../body/composition.ts';
import { diffDays, weekdayOf, type Day } from '../schema/common.ts';
import { completeIntakeDays, type IntakeDay } from './completeness.ts';
import { bmr, formulaTdee, type EnergyProfile, type LifeStage } from './energy.ts';
import { exerciseBudget, type StaticExercise, type TargetMode } from './exercise-energy.ts';
import { energyGoal, GOAL_RULE, validateManualEnergy, type NutritionGoal } from './goals.ts';
import { macroTargets, type MacroInput, type MacroTargets } from './macros.ts';
import {
  adaptiveTdee,
  clampWeeklyChange,
  tissueEnergyDensity,
  TDEE_RULE,
  type AdaptiveTdeeInput,
  type TdeePoint,
} from './tdee.ts';
import { CALC_VERSION } from './version.ts';

/** Low-intake prompt thresholds (science.md §13 / PRD WB-5). */
export const LOW_INTAKE_RULE = { rollingDays: 7, consecutiveDays: 14 } as const;

export function isCheckInDue(input: { today: Day; weekday: number; lastDecisionDay?: Day | null }) {
  if (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6) return false;
  const daysSinceScheduled = (weekdayOf(input.today) + 7 - input.weekday) % 7;
  return input.lastDecisionDay == null
    ? daysSinceScheduled === 0
    : diffDays(input.lastDecisionDay, input.today) > daysSinceScheduled;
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

/** Missing or partial days break the streak. A 7-day average is only computed with 7 complete days. */
export function lowIntakeCheckIn(today: Day, intake: readonly IntakeDay[], floorKcal: number) {
  if (!Number.isFinite(floorKcal) || floorKcal <= 0) return false;
  const { rollingDays, consecutiveDays } = LOW_INTAKE_RULE;
  const values = new Map<number, number>();
  for (const day of completeIntakeDays(intake)) {
    const ago = diffDays(day.day, today);
    if (ago >= 0 && ago < rollingDays + consecutiveDays - 1) values.set(ago, day.energyKcal);
  }
  for (let end = 0; end < consecutiveDays; end++) {
    let average = 0;
    for (let offset = 0; offset < rollingDays; offset++) {
      const kcal = values.get(end + offset);
      if (kcal === undefined) return false;
      average += kcal / rollingDays;
    }
    if (average >= floorKcal) return false;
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
    return { status: 'invalid' as const };
  const formula = formulaTdee(basal.kcal, budget.pal, lifeStage);
  if (!formula) return { status: 'invalid' as const };
  const adaptive =
    mode === 'adaptive'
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
  if (mode === 'adaptive' && adaptive === null) return { status: 'invalid' as const };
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
    adaptive?.status === 'estimated' && previousTdee && !goalChange
      ? clampWeeklyChange(previousTdee.estimateKcal, estimate.estimateKcal)
      : estimate.estimateKcal;
  if (activeEstimateKcal === null) return { status: 'invalid' as const };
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
  if (density === null) return { status: 'invalid' as const };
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
  if (result.status !== 'ok') return result;

  let targets: MacroTargets;
  let macroDetails: ReturnType<typeof macroTargets> = null;
  let macroInput: MacroInput | null = null;
  let minimumKcal =
    lifeStage === 'none' ? result.floorKcal : Math.max(result.floorKcal, goalInput.tdeeKcal);
  let maximumKcal: number | undefined;
  if (mode === 'manual') {
    if (!manual || !finiteTargets(manual)) return { status: 'invalid' as const };
    const status = validateManualEnergy(
      manual.energyKcal,
      result.floorKcal,
      belowFloorAck,
      lifeStage === 'none' ? 0 : tdee.estimateKcal,
    );
    if (status !== 'ok') return { status };
    targets = manual;
  } else {
    if (
      mode === 'adaptive' &&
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
    macroInput = {
      ...input.macros,
      energyKcal,
      weightKg: trendWeightKg,
      heightCm: profile.heightCm,
      bodyFatPct: profile.bodyFatPct ?? null,
      deficit: energyKcal < goalInput.tdeeKcal,
    };
    macroDetails = macroTargets(macroInput, minimumKcal, maximumKcal);
    if (!macroDetails) return { status: 'invalid' as const };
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
    goalChange,
    tdee,
    adaptive: adaptive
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
    belowBmr: targets.energyKcal < basal.kcal,
  };
}

function finiteTargets({ energyKcal, proteinG, fatG, carbsG, fiberG }: MacroTargets): boolean {
  return [energyKcal, proteinG, fatG, carbsG, fiberG].every(
    (value) => Number.isFinite(value) && value >= 0,
  );
}

type ProposedCheckIn = Extract<ReturnType<typeof proposeCheckIn>, { status: 'ok' }>;

/** Both choices produce an append-only decision, so keeping the current targets also closes the prompt. */
export function decideCheckIn(proposal: ProposedCheckIn, decision: 'accept' | 'keepCurrent') {
  const { effectiveFrom, kind, targets, tdee, inputs } = proposal;
  if (decision === 'keepCurrent' && !inputs.previousTargets) return null;
  return {
    effectiveFrom,
    kind,
    targets: decision === 'keepCurrent' ? (inputs.previousTargets ?? targets) : targets,
    tdee: decision === 'keepCurrent' ? inputs.previousTdee : tdee,
    inputs: { ...inputs, proposedTargets: targets, decision },
  };
}
