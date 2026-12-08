/**
 * Pure data builder for Today's TD-4 weekly training bars (`progress-summary` card).
 *
 * Counts completed working sets per calendar day in the active week (starting on `weekStart`),
 * excluding warm-up sets, from the same `WeeklyVolumeValue` source as `useWeeklyVolume`.
 */
import { dateFromDay, weekDays, type Day, type WeekStart } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import type { MiniBarDatum } from '@/ui/MiniBarChart';
import type { WeeklyVolumeValue } from '../volume/weeklyVolumeCompute';

export const WEEK_TRAINING_COPY = {
  chartTitle: "This week's training",
  sectionLabel: 'This week',
  dayColumn: 'Day',
  setsColumn: 'Working sets',
  noWorkout: 'No workout',
  upcoming: 'Upcoming',
  todayShort: 'Today',
  todaySuffix: '(Today)',
  emptySummary: 'No working sets logged this week.',
  summary: (sets: number, days: number, locale?: string): string => {
    const setsText =
      sets === 1 ? '1 set' : `${formatNumber(sets, { ...(locale ? { locale } : {}) })} sets`;
    const daysText =
      days === 1 ? '1 day' : `${formatNumber(days, { ...(locale ? { locale } : {}) })} days`;
    return `${setsText} over ${daysText} this week`;
  },
  formatSets: (sets: number, locale?: string): string =>
    sets === 1 ? '1 set' : `${formatNumber(sets, { ...(locale ? { locale } : {}) })} sets`,
} as const;

export interface WeekTrainingBarsInput {
  readonly volume: Pick<WeeklyVolumeValue, 'recentSets' | 'weekStart'>;
  readonly today: Day;
  readonly locale?: string;
}

export interface WeekTrainingBarsModel {
  readonly bars: readonly MiniBarDatum[];
  readonly totalSets: number;
  readonly activeDays: number;
  readonly summary: string;
}

/**
 * Builds the 7-day bar model for the week containing `today` according to `volume.weekStart`.
 *
 * - Warm-up sets (`kind === 'warmup'`) are excluded; all other completed sets in `recentSets` count.
 * - Past days (and today) without working sets have `value: null` and `emptyLabel: 'No workout'`.
 * - Future days have `value: null` and `emptyLabel: 'Upcoming'`.
 * - Today is marked with `isCurrent: true`, `ariaCurrent: 'date'`, and a visible `"Today"` label
 *   (in addition to MiniBarChart's bar outline) so it never relies on colour alone.
 */
export function buildWeekTrainingBars({
  volume,
  today,
  locale,
}: WeekTrainingBarsInput): WeekTrainingBarsModel {
  const days = weekDays(today, volume.weekStart);
  const weekSet = new Set<Day>(days);
  const counts = new Map<Day, number>();

  for (const set of volume.recentSets) {
    if (set.kind === 'warmup') continue;
    if (!weekSet.has(set.day)) continue;
    counts.set(set.day, (counts.get(set.day) ?? 0) + 1);
  }

  const shortFmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
  const narrowFmt = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  const fullFmt = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  let totalSets = 0;
  let activeDays = 0;

  const bars: MiniBarDatum[] = days.map((day) => {
    const date = dateFromDay(day);
    const isToday = day === today;
    const isFuture = day > today;
    const count = isFuture ? 0 : (counts.get(day) ?? 0);

    if (count > 0) {
      totalSets += count;
      activeDays += 1;
    }

    const baseFull = fullFmt.format(date);
    const fullLabel = isToday ? `${baseFull} ${WEEK_TRAINING_COPY.todaySuffix}` : baseFull;
    const shortLabel = isToday ? WEEK_TRAINING_COPY.todayShort : shortFmt.format(date);
    const narrowLabel = narrowFmt.format(date);

    return {
      id: day,
      shortLabel,
      narrowLabel,
      fullLabel,
      value: isFuture || count === 0 ? null : count,
      emptyLabel: isFuture ? WEEK_TRAINING_COPY.upcoming : WEEK_TRAINING_COPY.noWorkout,
      ...(isToday ? { isCurrent: true, ariaCurrent: 'date' as const } : {}),
    };
  });

  const summary =
    totalSets === 0
      ? WEEK_TRAINING_COPY.emptySummary
      : WEEK_TRAINING_COPY.summary(totalSets, activeDays, locale);

  return { bars, totalSets, activeDays, summary };
}

export type { WeekStart };
