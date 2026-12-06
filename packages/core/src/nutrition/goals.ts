import { bmi } from '../body/composition.ts';
import type { EquationSex, LifeStage } from './energy.ts';
import { KCAL_PER_GRAM, type MacroTargets } from './macros.ts';

/** Goal and safety estimates (science.md §§3, 13 and PRD TG-6). Rates are percentage points per week. */
export const GOAL_RULE = {
  lossRates: [0.25, 0.5, 0.75, 1],
  gainRates: [0.1, 0.25, 0.5],
  defaultLoss: 0.5,
  defaultGain: 0.25,
  maxLossKgPerWeek: 1,
  minGoalBmi: 18.5,
  floors: { female: 1200, male: 1500, neither: 1350 },
  defaultShiftPct: 10,
  maintenanceBreakWeeks: 12,
  maintenanceDurationWeeks: [1, 2],
  breakScheduleWeeks: [6, 12],
} as const;

export type NutritionGoal = 'lose' | 'maintain' | 'gain' | 'track';

export interface GoalInput {
  goal: NutritionGoal;
  ratePctPerWeek?: number | null;
  goalWeightKg?: number | null;
  ageYears: number;
  lifeStage: LifeStage;
  equationSex: EquationSex;
  heightCm: number;
  trendWeightKg: number;
  bmrKcal: number;
  tdeeKcal: number;
  densityKcalPerKg: number;
}

export function energyGoal(input: GoalInput) {
  const {
    goal,
    goalWeightKg,
    ageYears,
    lifeStage,
    equationSex,
    heightCm,
    trendWeightKg,
    bmrKcal,
    tdeeKcal,
    densityKcalPerKg,
  } = input;
  if (goal === 'track') return { status: 'tracking' as const };
  if (!Number.isFinite(ageYears) || ageYears < 18) return { status: 'adultTargetsOnly' as const };
  if (goal === 'lose' && lifeStage !== 'none') return { status: 'lifeStage' as const };
  const currentBmi = bmi(trendWeightKg, heightCm);
  const goalBmi = goalWeightKg == null ? null : bmi(goalWeightKg, heightCm);
  if (
    currentBmi === null ||
    ![tdeeKcal, bmrKcal, densityKcalPerKg].every((value) => Number.isFinite(value) && value > 0) ||
    (input.ratePctPerWeek != null && !Number.isFinite(input.ratePctPerWeek))
  )
    return { status: 'invalid' as const };
  if (
    (goalWeightKg != null && (goalBmi === null || goalBmi < GOAL_RULE.minGoalBmi)) ||
    (goal === 'lose' && currentBmi <= GOAL_RULE.minGoalBmi)
  )
    return { status: 'lowBmi' as const };
  const rate = Math.abs(
    input.ratePctPerWeek ?? (goal === 'lose' ? GOAL_RULE.defaultLoss : GOAL_RULE.defaultGain),
  );
  const rateKgPerWeek =
    goal === 'lose'
      ? -Math.min(
          GOAL_RULE.maxLossKgPerWeek,
          (Math.min(rate, GOAL_RULE.lossRates[3]) * trendWeightKg) / 100,
        )
      : goal === 'gain'
        ? (Math.min(rate, GOAL_RULE.gainRates[2]) * trendWeightKg) / 100
        : 0;
  const deltaKcal = (rateKgPerWeek / 7) * densityKcalPerKg;
  const rawKcal = tdeeKcal + deltaKcal;
  if (!Number.isFinite(rawKcal)) return { status: 'invalid' as const };
  const floorKcal = GOAL_RULE.floors[equationSex];
  const energyKcal = Math.max(floorKcal, Math.round(rawKcal));
  return {
    status: 'ok' as const,
    energyKcal,
    rawKcal,
    floorKcal,
    deltaKcal,
    rateKgPerWeek,
    ratePctPerWeek: (rateKgPerWeek / trendWeightKg) * 100,
    currentBmi,
    goalBmi,
    floorApplied: rawKcal < floorKcal,
    belowBmr: energyKcal < bmrKcal,
  };
}

/** Automatic targets use the floor. Explicit manual overrides require acknowledgement. */
export function validateManualEnergy(
  energyKcal: number,
  floorKcal: number,
  belowFloorAck: boolean,
  minimumKcal = 0,
): 'invalid' | 'ackRequired' | 'ok' {
  if (!Number.isFinite(energyKcal) || energyKcal <= 0 || energyKcal < minimumKcal) return 'invalid';
  return energyKcal < floorKcal && !belowFloorAck ? 'ackRequired' : 'ok';
}

/** Move an integer share of the weekly base budget into training days, preserving the total and rest-day floor. */
export function trainingDayShift(
  baseKcal: number,
  trainingDays: readonly boolean[],
  floorKcal: number,
  pct: number = GOAL_RULE.defaultShiftPct,
) {
  if (
    trainingDays.length !== 7 ||
    !Number.isSafeInteger(baseKcal * 7) ||
    !Number.isFinite(floorKcal) ||
    floorKcal < 0 ||
    baseKcal < floorKcal ||
    !(pct >= 0 && pct <= 100) ||
    !Number.isSafeInteger(baseKcal)
  )
    return null;
  return shiftBudget(baseKcal, trainingDays, Math.ceil(floorKcal), pct);
}

function shiftBudget(base: number, trainingDays: readonly boolean[], floor: number, pct: number) {
  const training = trainingDays.filter(Boolean).length;
  const rest = 7 - training;
  const moved =
    training && rest ? Math.min(Math.floor(base * 7 * (pct / 100)), rest * (base - floor)) : 0;
  let trainingIndex = 0;
  let restIndex = 0;
  return trainingDays.map((isTraining) => {
    const count = isTraining ? training : rest;
    const index = isTraining ? trainingIndex++ : restIndex++;
    const share = Math.floor(moved / count) + Number(index < moved % count);
    return base + (isTraining ? share : -share);
  });
}

/** Shift whole grams of carbohydrate, holding the weekly energy and macro totals constant. */
export function trainingDayMacros(
  base: MacroTargets,
  trainingDays: readonly boolean[],
  floorKcal: number,
  pct: number = GOAL_RULE.defaultShiftPct,
) {
  if (
    !trainingDayShift(base.energyKcal, trainingDays, floorKcal, pct) ||
    !Number.isSafeInteger(base.carbsG) ||
    base.carbsG < 0 ||
    base.carbsG > base.energyKcal / KCAL_PER_GRAM.carbsG
  )
    return null;
  if (base.carbsG === 0) return trainingDays.map(() => ({ ...base }));
  const factor = KCAL_PER_GRAM.carbsG;
  const maxCarbsToRemove = Math.floor((base.energyKcal - floorKcal) / factor);
  const floorCarbs = Math.max(0, base.carbsG - maxCarbsToRemove);
  const carbPct = pct * (base.energyKcal / (base.carbsG * factor));
  return shiftBudget(base.carbsG, trainingDays, floorCarbs, carbPct).map((carbsG) => ({
    ...base,
    carbsG,
    energyKcal: base.energyKcal + factor * (carbsG - base.carbsG),
  }));
}
