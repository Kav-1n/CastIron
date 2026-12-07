/**
 * The `tdee:{day}` derived cache (ARCHITECTURE section 6): the adaptive expenditure estimate for one day, computed
 * on this device from the weigh-ins and diary and recomputed when any input table or the core math changes. B7b reads
 * it through `useTdee` (re-exported by `features/targets/index.ts`).
 */
import {
  adaptiveTdee,
  bmr,
  exerciseBudget,
  CALC_VERSION as NUTRITION_CALC,
} from '@castiron/core/nutrition';
import { CALC_VERSION as BODY_CALC } from '@castiron/core/body';
import { getDerived, NUTRITION_DAILY_INPUTS, useDerived, type DerivedState } from '@/db';
import { buildCheckInInput } from '../checkInInput';
import type { TdeeValue } from './view';

/** The cache's calcVersion: the nutrition math (adaptive TDEE) × 1000 + the body math (the trend weight). */
export const TDEE_CALC_VERSION = NUTRITION_CALC * 1000 + BODY_CALC;

/** The tables the estimate reads: the diary, the weigh-ins, the earlier check-ins, the targets and the profile. */
export const TDEE_INPUT_TABLES: readonly string[] = [
  ...NUTRITION_DAILY_INPUTS,
  'bodyMetrics',
  'checkIns',
  'targets',
  'settings',
];

export const tdeeKey = (day: string): string => `tdee:${day}`;

/** `adaptiveTdee` over the live trend weight, or `null` while the profile or weight is incomplete. */
export async function computeTdee(day: string): Promise<TdeeValue> {
  const input = await buildCheckInInput(day);
  const basal = bmr(input.profile);
  const budget = exerciseBudget(
    input.mode,
    input.staticExercise,
    input.activityPal,
    input.netExerciseKcal ?? 0,
  );
  if (!basal || !budget || !Number.isFinite(input.trendWeightKg)) return null;
  return adaptiveTdee({
    today: day,
    profile: input.profile,
    trendWeightKg: input.trendWeightKg,
    bmrKcal: basal.kcal,
    pal: budget.pal,
    lifeStage: input.lifeStage,
    weighIns: input.weighIns,
    intake: input.intake,
    previous: input.previousTdee ?? null,
  });
}

/** The cached estimate of `day` (`getDerived`, for code outside React). */
export function getTdee(day: string): Promise<TdeeValue> {
  return getDerived(tdeeKey(day), TDEE_INPUT_TABLES, TDEE_CALC_VERSION, () => computeTdee(day));
}

/** The cached estimate of `day`, live (`value` is `undefined` until the first compute, `null` for no profile). */
export function useTdee(day: string): DerivedState<TdeeValue> {
  return useDerived(tdeeKey(day), TDEE_INPUT_TABLES, TDEE_CALC_VERSION, () => computeTdee(day));
}
