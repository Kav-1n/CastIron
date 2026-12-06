import type { EquationSex, LifeStage } from './energy.ts';

/** Beverage intake estimates in ml (science.md §6), using 80% of total water for life-stage AIs. */
export const WATER_ML = {
  male: 3000,
  female: 2200,
  neither: 2600,
  pregnancy: 2400,
  lactation: 3040,
  perTrainingHour: 500,
} as const;

export function waterTargetMl(input: {
  equationSex: EquationSex;
  lifeStage?: LifeStage;
  trainingHours?: number;
  overrideMl?: number | null;
}) {
  const { equationSex, lifeStage = 'none', trainingHours = 0, overrideMl } = input;
  if (overrideMl !== undefined)
    return overrideMl != null && overrideMl >= 0 && Number.isFinite(overrideMl) ? overrideMl : null;
  const base = lifeStage.startsWith('pregnancy')
    ? WATER_ML.pregnancy
    : lifeStage.startsWith('lactation')
      ? WATER_ML.lactation
      : WATER_ML[equationSex];
  const ml = base + WATER_ML.perTrainingHour * trainingHours;
  return trainingHours >= 0 && Number.isFinite(ml) ? ml : null;
}
