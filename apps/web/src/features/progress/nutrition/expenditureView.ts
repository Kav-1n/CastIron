/**
 * Adaptive Expenditure (TG-2): turns B7c's cached `useTdee` value into what the card shows. Pure and non-React. The
 * estimate itself is computed (and cached) by B7c; this file registers no `'tdee'` derived key and only describes it.
 */
import { TDEE_RULE } from '@castiron/core/nutrition';
import type { useTdee } from '@/features/targets';

/** The non-null `useTdee` value: core `adaptiveTdee`'s `hold`, `estimated` or `suspended` result. */
export type TdeeResult = NonNullable<ReturnType<typeof useTdee>['value']>;

export type ExpenditureView =
  | { readonly kind: 'incompleteProfile' }
  | { readonly kind: 'underAge' }
  | { readonly kind: 'suspended'; readonly estimateKcal: number; readonly sdKcal: number }
  | {
      readonly kind: 'warmup';
      readonly completeDaysNeeded: number;
      readonly weighInsNeeded: number;
      readonly daysNeeded: number;
      readonly held: { readonly estimateKcal: number; readonly sdKcal: number };
    }
  | {
      readonly kind: 'estimate';
      readonly estimateKcal: number;
      readonly sdKcal: number;
      readonly confidence: 'adaptive' | 'bounded';
    };

/** What the warm-up still needs, by core's own rule (`TDEE_RULE`). */
function remaining(coverage: { days: number; weighInDays: number; completeDays: number }) {
  const needsDays = Math.ceil(
    TDEE_RULE.minIntakeCoverage * Math.max(TDEE_RULE.minDays, coverage.days),
  );
  return {
    completeDaysNeeded: Math.max(0, needsDays - coverage.completeDays),
    weighInsNeeded: Math.max(0, TDEE_RULE.minWeighInDays - coverage.weighInDays),
  };
}

/**
 * @param tdee `useTdee(day).value`: `null` while the profile or the weight is incomplete.
 * @param ageYears The profile's age on that day, or `null` when unknown; under 18 the card declines to estimate.
 */
export function describeExpenditure(
  tdee: TdeeResult | null,
  ageYears: number | null,
): ExpenditureView {
  // Core's `bmr` is null under 18, so `useTdee` is null there too: tell that apart from a missing profile detail.
  if (ageYears !== null && ageYears < 18) return { kind: 'underAge' };
  if (tdee === null) return { kind: 'incompleteProfile' };
  if (tdee.status === 'suspended') {
    return { kind: 'suspended', estimateKcal: tdee.estimateKcal, sdKcal: tdee.sdKcal };
  }
  if (tdee.status === 'hold') {
    return {
      kind: 'warmup',
      ...remaining(tdee.coverage),
      daysNeeded: tdee.daysNeeded,
      held: { estimateKcal: tdee.estimateKcal, sdKcal: tdee.sdKcal },
    };
  }
  return {
    kind: 'estimate',
    estimateKcal: tdee.estimateKcal,
    sdKcal: tdee.sdKcal,
    confidence: tdee.confidence,
  };
}
