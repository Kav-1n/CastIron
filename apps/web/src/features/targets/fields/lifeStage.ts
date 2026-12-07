import { LIFE_STAGE_KCAL, type LifeStage } from '@castiron/core/nutrition';

/** Plain-words names for the life stages (the energy increments are IOM values from `LIFE_STAGE_KCAL`). */
export const LIFE_STAGE_LABELS: Readonly<Record<LifeStage, string>> = {
  none: 'Neither',
  pregnancyT1: 'Pregnancy, trimester 1',
  pregnancyT2: 'Pregnancy, trimester 2',
  pregnancyT3: 'Pregnancy, trimester 3',
  lactation0to6: 'Lactation, 0–6 months',
  lactation7to12: 'Lactation, 7–12 months',
};

export const LIFE_STAGES_IN_ORDER = [
  'none',
  'pregnancyT1',
  'pregnancyT2',
  'pregnancyT3',
  'lactation0to6',
  'lactation7to12',
] as const satisfies readonly LifeStage[];

export function isPregnancyOrLactation(stage: LifeStage): boolean {
  return stage !== 'none';
}

/** The IOM energy increment of a stage in kcal (0 for `none` and trimester 1). */
export function lifeStageIncrementKcal(stage: LifeStage): number {
  return LIFE_STAGE_KCAL[stage];
}
