import { describe, expect, it } from 'vitest';
import type { Day } from '@/lib/dates';
import { COPY } from '../copy';
import type { StrengthPoint } from './strengthHistory';
import { buildStrengthChart, gapWeekLabel, levelBands, scoreSummary } from './strengthView';

function point(
  weekEnd: string,
  overall: number | null,
  over: Partial<StrengthPoint> = {},
): StrengthPoint {
  return {
    weekEnd,
    overall,
    level: null,
    scored: overall === null ? 0 : 5,
    complete: overall !== null,
    groups: null,
    gap: null,
    ...over,
  };
}

describe('scoreSummary', () => {
  it('names the level at 5/5 groups', () => {
    expect(scoreSummary({ overall: 50, level: 'beginner', scored: 5 })).toBe('50 · Beginner');
  });

  it('shows Building below 5/5 groups, with the count', () => {
    expect(scoreSummary({ overall: 120, level: null, scored: 3 })).toBe(
      '120 · Building · 3/5 groups',
    );
  });

  it('rounds the score and is null for a gap week', () => {
    expect(scoreSummary({ overall: 199.6, level: 'novice', scored: 5 })).toBe('200 · Novice');
    expect(scoreSummary({ overall: null, level: null, scored: 0 })).toBeNull();
  });
});

describe('levelBands', () => {
  const bands = levelBands();

  it('covers 0 to 600 in order with no gap between bands', () => {
    expect(bands[0]?.from).toBe(0);
    expect(bands.at(-1)?.to).toBe(600);
    for (let i = 1; i < bands.length; i += 1) {
      expect(bands[i]?.from).toBe((bands[i - 1]?.to ?? 0) + 1);
    }
  });

  it.each([
    [199, 200],
    [299, 300],
    [399, 400],
    [499, 500],
  ])('splits two bands between %i and %i', (low, high) => {
    const lower = bands.find((b) => b.from <= low && low <= b.to);
    const upper = bands.find((b) => b.from <= high && high <= b.to);
    expect(lower).toBeDefined();
    expect(upper).toBeDefined();
    expect(lower?.level).not.toBe(upper?.level);
    expect(lower?.to).toBe(low);
    expect(upper?.from).toBe(high);
  });
});

describe('gapWeekLabel', () => {
  it('gives each gap its own reason', () => {
    expect(gapWeekLabel('noWeighIn')).toBe(COPY.strength.gapWeek);
    expect(gapWeekLabel('noSex')).toBe(COPY.strength.gapWeekNoSex);
    expect(gapWeekLabel('unavailable')).toBe(COPY.strength.unavailable);
  });
});

describe('buildStrengthChart', () => {
  const today = '2026-12-09' as Day;
  const points = [
    point('2026-11-15', 100),
    point('2026-11-22', null, { gap: 'noWeighIn' }),
    point('2026-11-29', 140),
    point('2026-12-06', 160),
  ];

  it('plots one column per week with a gap as null and rounded scores', () => {
    const chart = buildStrengthChart(points, 'all', today, 'en-US');
    expect(chart.values).toEqual([100, null, 140, 160]);
    expect(chart.labels).toHaveLength(4);
    expect(chart.hasScore).toBe(true);
    expect(chart.summary).toBe(COPY.strength.chartSummary(100, 160, 3));
  });

  it('limits a range to the weeks inside it', () => {
    const old = [point('2025-01-05', 80), ...points];
    expect(buildStrengthChart(old, '3m', today, 'en-US').values).toEqual([100, null, 140, 160]);
    expect(buildStrengthChart(old, 'all', today, 'en-US').values).toHaveLength(5);
  });

  it('labels each week like the history table: the year in full for a past year, none for this year', () => {
    const across = [point('2025-12-28', 90), point('2026-01-04', 95), ...points];
    expect(buildStrengthChart(across, 'all', today, 'en-US').labels).toEqual([
      'Dec 28, 2025',
      'Jan 4',
      'Nov 15',
      'Nov 22',
      'Nov 29',
      'Dec 6',
    ]);
    // A history that lies wholly in a past year still names the year.
    const lastYear = [point('2025-11-30', 100), point('2025-12-07', 110)];
    expect(buildStrengthChart(lastYear, 'all', today, 'en-US').labels).toEqual([
      'Nov 30, 2025',
      'Dec 7, 2025',
    ]);
  });

  it('says there is nothing to plot when no week has a score', () => {
    const chart = buildStrengthChart([point('2026-12-06', null, { gap: 'noSex' })], 'all', today);
    expect(chart.hasScore).toBe(false);
    expect(chart.summary).toBe(COPY.strength.chartEmpty);
  });
});
