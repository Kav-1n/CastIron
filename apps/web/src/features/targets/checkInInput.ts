/**
 * The one place that turns the stored data into a `CheckInInput` (for the targets editor, the onboarding summary and,
 * later, B7c's weekly check-in). Reads only; the caller overlays what the user is editing.
 */
import { TDEE_RULE, ageInYears, type CheckInInput } from '@castiron/core/nutrition';
import { weightTrend } from '@castiron/core/body';
import { lbToKg } from '@castiron/core/units';
import { getDayTargets, getNutritionDaily, getSettings, getTargets, listByDayRange } from '@/db';
import { addDays } from '@/lib/dates';

/** How far back the weigh-ins reach: enough for the trend to settle and for the adaptive window. */
export const WEIGH_IN_LOOKBACK_DAYS = 120;

type IntakeRows = CheckInInput['intake'];
type NutritionRows = readonly {
  readonly day: string;
  readonly entryCount: number;
  readonly energyKcal: number | null;
  readonly completeness: { readonly manual: boolean | null };
}[];

/**
 * The intake rows the adaptive estimate and the low-intake check read. `complete` is the day's **manual**
 * completeness flag: a day the user marked incomplete never counts, an unmarked day does.
 */
export function intakeFromNutritionDays(days: NutritionRows): IntakeRows {
  return days.map((day) => ({
    day: day.day,
    energyKcal: day.energyKcal,
    entryCount: day.entryCount,
    complete: day.completeness.manual,
  }));
}

/**
 * Everything `proposeCheckIn` needs for `day`: settings, targets, the previous check-in (`getDayTargets`), the weight
 * trend, the intake of the adaptive window and the latest body-fat estimate. A missing profile answer becomes `NaN`
 * so the proposal reads `{ status: 'invalid', reason: 'inputs' }` instead of guessing.
 *
 * `netExerciseKcal` is left at 0 until the training log feeds it (a follow-up for B6b).
 */
export async function buildCheckInInput(day: string): Promise<CheckInInput> {
  const [settings, targets, dayTargets, metricRows, nutrition] = await Promise.all([
    getSettings(),
    getTargets(),
    getDayTargets(day),
    listByDayRange('bodyMetrics', addDays(day, -WEIGH_IN_LOOKBACK_DAYS), day),
    getNutritionDaily(addDays(day, -(TDEE_RULE.windowDays - 1)), day),
  ]);

  const weighIns = metricRows
    .filter((row) => row.kind === 'weight' && !row.excludeFromTrend)
    .map((row) => ({
      day: row.day,
      weightKg: row.measure.unit === 'lb' ? lbToKg(row.measure.value) : row.measure.value,
    }));
  const trend = weightTrend(weighIns).at(-1);
  const previousTrend = weightTrend(weighIns.filter((entry) => entry.day < day)).at(-1);

  const latestBodyFat = metricRows
    .filter((row) => row.kind === 'bodyFat')
    .sort((a, b) => (a.day === b.day ? a.loggedAt - b.loggedAt : a.day.localeCompare(b.day)))
    .at(-1);

  const { profile } = settings;
  const profileComplete = profile.equationSex !== null && profile.birthYearMonth !== null;
  const heightCm = profile.heightCm ?? Number.NaN;
  const equationSex = profile.equationSex ?? 'neither';

  return {
    today: day,
    mode: targets.mode,
    profile: {
      weightKg: trend?.trendKg ?? Number.NaN,
      heightCm: profileComplete ? heightCm : Number.NaN,
      ageYears:
        profile.birthYearMonth === null
          ? Number.NaN
          : (ageInYears(profile.birthYearMonth, day) ?? Number.NaN),
      equationSex,
      bodyFatPct: latestBodyFat === undefined ? null : latestBodyFat.measure.value,
    },
    trendWeightKg: trend?.trendKg ?? Number.NaN,
    previousTrendWeightKg: previousTrend?.trendKg ?? null,
    lifeStage: profile.lifeStage,
    activityPal: profile.activityPal ?? Number.NaN,
    previousTdee: dayTargets?.checkIn.tdee ?? null,
    previousTargets: dayTargets?.base ?? null,
    staticExercise: targets.staticExercise,
    netExerciseKcal: 0,
    weighIns,
    intake: intakeFromNutritionDays(nutrition),
    goal: targets.goal,
    goalWeightKg:
      targets.goalWeight === null
        ? null
        : targets.goalWeight.unit === 'lb'
          ? lbToKg(targets.goalWeight.value)
          : targets.goalWeight.value,
    ratePctPerWeek: targets.ratePctPerWeek,
    macros: targets.macros,
    manual: targets.manual,
    belowFloorAck: targets.belowFloorAck,
  };
}
