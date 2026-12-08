/**
 * Adaptive Expenditure (TG-2): a pure, uncached wrapper over core `adaptiveTdee`. It registers no `'tdee'` derived
 * key, because B7c owns that cache; when B7c has merged, the card reads `useTdee` instead and this file goes away.
 */
import type { WeighIn } from '@castiron/core/body';
import { weightTrend } from '@castiron/core/body';
import {
  TDEE_RULE,
  adaptiveTdee,
  ageInYears,
  bmr,
  type LifeStage,
  type TdeePoint,
} from '@castiron/core/nutrition';
import type { IntakeDay } from '@castiron/core/nutrition';
import { toKg } from '@castiron/core/schema';
import {
  getDayTargets,
  getNutritionDaily,
  getSettings,
  listByDayRange,
  type CastironDb,
  type SettingsValue,
} from '@/db';
import { addDays, type Day } from '@/lib/dates';

/** How far back the weigh-ins and intake reach: the adaptive model works backwards over 28-day windows. */
export const ADAPTIVE_LOOKBACK_DAYS = 120;

export type ProfileGap = 'sex' | 'birthYearMonth' | 'height' | 'activity' | 'weight';

export type AdaptiveExpenditure =
  | { readonly kind: 'needsProfile'; readonly missing: readonly ProfileGap[] }
  | { readonly kind: 'underAge' }
  | { readonly kind: 'suspended'; readonly estimateKcal: number; readonly sdKcal: number }
  | {
      readonly kind: 'warmup';
      readonly completeDaysNeeded: number;
      readonly weighInsNeeded: number;
      readonly daysNeeded: number;
      readonly held: TdeePoint;
    }
  | {
      readonly kind: 'estimate';
      readonly estimateKcal: number;
      readonly sdKcal: number;
      readonly confidence: 'adaptive' | 'bounded';
    };

export interface AdaptiveExpenditureInput {
  readonly today: Day;
  readonly profile: Pick<
    SettingsValue['profile'],
    'equationSex' | 'birthYearMonth' | 'heightCm' | 'activityPal' | 'lifeStage'
  >;
  /** Weigh-ins; `excludeFromTrend` is honoured by core. */
  readonly weighIns: readonly WeighIn[];
  readonly intake: readonly IntakeDay[];
  /** The latest body-fat reading, when there is one. */
  readonly bodyFatPct?: number | null;
  /** The check-in's stored estimate, held while the data is thin. */
  readonly previous?: TdeePoint | null;
}

/** What the screen needs to say about the numbers still missing (core's own rule, `TDEE_RULE`). */
function remaining(coverage: { days: number; weighInDays: number; completeDays: number }) {
  const needsDays = Math.ceil(
    TDEE_RULE.minIntakeCoverage * Math.max(TDEE_RULE.minDays, coverage.days),
  );
  return {
    completeDaysNeeded: Math.max(0, needsDays - coverage.completeDays),
    weighInsNeeded: Math.max(0, TDEE_RULE.minWeighInDays - coverage.weighInDays),
  };
}

export function computeAdaptiveExpenditure(input: AdaptiveExpenditureInput): AdaptiveExpenditure {
  const { today, profile } = input;
  const missing: ProfileGap[] = [];
  if (profile.equationSex === null) missing.push('sex');
  if (profile.birthYearMonth === null) missing.push('birthYearMonth');
  if (profile.heightCm === null) missing.push('height');
  if (profile.activityPal === null) missing.push('activity');
  const trend = weightTrend(input.weighIns.filter((w) => w.day <= today)).at(-1);
  if (trend === undefined) missing.push('weight');
  if (
    missing.length > 0 ||
    profile.equationSex === null ||
    profile.birthYearMonth === null ||
    profile.heightCm === null ||
    profile.activityPal === null ||
    trend === undefined
  ) {
    return { kind: 'needsProfile', missing };
  }
  const ageYears = ageInYears(profile.birthYearMonth, today);
  if (ageYears === null) return { kind: 'needsProfile', missing: ['birthYearMonth'] };
  if (ageYears < 18) return { kind: 'underAge' };

  const energyProfile = {
    weightKg: trend.trendKg,
    heightCm: profile.heightCm,
    ageYears,
    equationSex: profile.equationSex,
    bodyFatPct: input.bodyFatPct ?? null,
  };
  const base = bmr(energyProfile);
  if (base === null) return { kind: 'needsProfile', missing: [] };
  const lifeStage: LifeStage = profile.lifeStage;
  const result = adaptiveTdee({
    today,
    profile: energyProfile,
    trendWeightKg: trend.trendKg,
    bmrKcal: base.kcal,
    pal: profile.activityPal,
    lifeStage,
    weighIns: input.weighIns,
    intake: input.intake,
    previous: input.previous ?? null,
  });
  if (result === null) return { kind: 'needsProfile', missing: [] };
  if (result.status === 'suspended') {
    return { kind: 'suspended', estimateKcal: result.estimateKcal, sdKcal: result.sdKcal };
  }
  if (result.status === 'hold') {
    return {
      kind: 'warmup',
      ...remaining(result.coverage),
      daysNeeded: result.daysNeeded,
      held: {
        estimateKcal: result.estimateKcal,
        sdKcal: result.sdKcal,
        source: result.source,
      },
    };
  }
  return {
    kind: 'estimate',
    estimateKcal: result.estimateKcal,
    sdKcal: result.sdKcal,
    confidence: result.confidence,
  };
}

/** Reads the stored data and computes the card's state. Uncached: every call reads the tables. */
export async function readAdaptiveExpenditure(
  day: Day,
  db?: CastironDb,
): Promise<AdaptiveExpenditure> {
  const from = addDays(day, -ADAPTIVE_LOOKBACK_DAYS);
  const [settings, dayTargets, metricRows, nutrition] = await Promise.all([
    getSettings(db),
    getDayTargets(day, db),
    listByDayRange('bodyMetrics', from, day, {}, db),
    getNutritionDaily(from, day, db),
  ]);
  const weighIns: WeighIn[] = [];
  let bodyFat: { day: Day; loggedAt: number; value: number } | null = null;
  for (const row of metricRows) {
    if (row.kind === 'weight') {
      const value: unknown = row.measure.value;
      const unit: unknown = row.measure.unit;
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
      if (unit !== 'kg' && unit !== 'lb') continue;
      weighIns.push({
        day: row.day,
        weightKg: toKg({ value, unit }),
        excludeFromTrend: row.excludeFromTrend,
      });
    } else if (row.kind === 'bodyFat') {
      if (
        !bodyFat ||
        row.day > bodyFat.day ||
        (row.day === bodyFat.day && row.loggedAt >= bodyFat.loggedAt)
      ) {
        bodyFat = { day: row.day, loggedAt: row.loggedAt, value: row.measure.value };
      }
    }
  }
  const tdee = dayTargets?.checkIn.tdee ?? null;
  return computeAdaptiveExpenditure({
    today: day,
    profile: settings.profile,
    weighIns,
    intake: nutrition.map((d) => ({
      day: d.day,
      energyKcal: d.energyKcal,
      entryCount: d.entryCount,
      complete: d.completeness.manual,
    })),
    bodyFatPct: bodyFat?.value ?? null,
    previous:
      tdee === null
        ? null
        : { estimateKcal: tdee.estimateKcal, sdKcal: tdee.sdKcal, source: tdee.source },
  });
}
