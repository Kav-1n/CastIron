/**
 * Pure view helpers for the Strength Score screens: the summary line, the chart's range and columns, the level
 * band table (scanned from core's own `strengthLevel`, never re-derived) and the threshold rows.
 */
import {
  STRENGTH_RULE,
  STRENGTH_THRESHOLDS,
  strengthLevel,
  type StrengthLevel,
} from '@castiron/core/training';
import type { Anchor } from '@castiron/core/schema';
import { addDays, dateFromDay, type Day } from '@/lib/dates';
import { COPY, LEVEL_LABELS } from '../copy';
import { shortDayLabel } from '../dates';
import type { StrengthRange } from '../search';
import type { StrengthGap, StrengthPoint } from './strengthHistory';

const RANGE_DAYS: Readonly<Record<Exclude<StrengthRange, 'all'>, number>> = {
  '3m': 91,
  '6m': 182,
  '1y': 365,
};

/** The first week-end a range shows, or `null` for all history. */
export function rangeStart(range: StrengthRange, today: Day): Day | null {
  return range === 'all' ? null : addDays(today, -RANGE_DAYS[range]);
}

export function pointsInRange(
  points: readonly StrengthPoint[],
  range: StrengthRange,
  today: Day,
): StrengthPoint[] {
  const from = rangeStart(range, today);
  return from === null ? [...points] : points.filter((p) => p.weekEnd >= from);
}

/**
 * `<score> · Building · k/5 groups` below 5/5 groups (no level), `<score> · <Level>` at 5/5. The level label is
 * core's `strengthLevel` result carried on the point; the UI only names it.
 */
export function scoreSummary(point: {
  readonly overall: number | null;
  readonly level: StrengthLevel | null;
  readonly scored: number;
}): string | null {
  if (point.overall === null) return null;
  const score = Math.round(point.overall);
  return point.level === null
    ? COPY.strength.summaryBuilding(score, point.scored)
    : COPY.strength.summaryLevel(score, LEVEL_LABELS[point.level]);
}

/** Why a week has no score, in the words of the score card (`noWeighIn`, `noSex`) or the generic fallback. */
export function gapWeekLabel(gap: StrengthGap | null): string {
  switch (gap) {
    case 'noWeighIn':
      return COPY.strength.gapWeek;
    case 'noSex':
      return COPY.strength.gapWeekNoSex;
    case 'unavailable':
    case null:
      return COPY.strength.unavailable;
  }
}

export interface LevelBand {
  readonly level: StrengthLevel;
  readonly label: string;
  readonly from: number;
  readonly to: number;
}

/** Bands from scanning every whole score through core's `strengthLevel`. */
export function levelBands(): LevelBand[] {
  const bands: LevelBand[] = [];
  for (let score = 0; score <= STRENGTH_RULE.max; score += 1) {
    const level = strengthLevel(score);
    if (level === null) continue;
    const last = bands.at(-1);
    if (last && last.level === level) bands[bands.length - 1] = { ...last, to: score };
    else bands.push({ level, label: LEVEL_LABELS[level], from: score, to: score });
  }
  return bands;
}

export const ANCHORS: readonly Anchor[] = [
  'squat',
  'bench',
  'deadlift',
  'ohp',
  'pullup',
  'row',
  'curl',
];

export interface ThresholdRow {
  readonly anchor: Anchor;
  readonly ratios: readonly number[];
}

export function thresholdRows(sex: 'male' | 'female'): ThresholdRow[] {
  return ANCHORS.map((anchor) => ({ anchor, ratios: STRENGTH_THRESHOLDS[sex][anchor] }));
}

export const THRESHOLD_POINTS: readonly number[] = [1, 2, 3, 4, 5].map(
  (n) => n * STRENGTH_RULE.levelPoints,
);

export interface StrengthChartData {
  readonly labels: string[];
  readonly values: (number | null)[];
  readonly summary: string;
  readonly hasScore: boolean;
}

function weekLabel(day: Day, locale: string | undefined, withYear: boolean): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: '2-digit' } : {}),
  }).format(dateFromDay(day));
}

/** Chart columns for a range: one per week, `null` (a gap) for a week without a score. */
export function buildStrengthChart(
  points: readonly StrengthPoint[],
  range: StrengthRange,
  today: Day,
  locale?: string,
): StrengthChartData {
  const visible = pointsInRange(points, range, today);
  const spansYears =
    visible.length > 0 && visible[0]?.weekEnd.slice(0, 4) !== visible.at(-1)?.weekEnd.slice(0, 4);
  const labels = visible.map((p) => weekLabel(p.weekEnd, locale, spansYears));
  const values = visible.map((p) => (p.overall === null ? null : Math.round(p.overall)));
  const scored = values.filter((v): v is number => v !== null);
  const first = scored[0];
  const last = scored.at(-1);
  const summary =
    first === undefined || last === undefined
      ? COPY.strength.chartEmpty
      : COPY.strength.chartSummary(first, last, scored.length);
  return { labels, values, summary, hasScore: scored.length > 0 };
}

/** A history-table date: "Dec 6" within the current year, "Dec 6, 2025" for a past year (Q3-3-29). */
export function weekEndLabel(day: Day, today: Day, locale?: string): string {
  return shortDayLabel(day, today, locale);
}
