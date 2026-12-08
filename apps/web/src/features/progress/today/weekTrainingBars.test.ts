import { describe, expect, it } from 'vitest';
import type { MuscleSet } from '@castiron/core/training';
import type { Day } from '@/lib/dates';
import { buildWeekTrainingBars, WEEK_TRAINING_COPY } from './weekTrainingBars';

function makeSet(day: Day, kind: MuscleSet['kind'] = 'working'): MuscleSet {
  return {
    day,
    kind,
    rir: 2,
    rpe: null,
    completedAt: Date.UTC(2026, 11, 7, 12, 0, 0),
    primary: ['quadriceps'],
    secondary: ['glutes'],
  };
}

describe('buildWeekTrainingBars', () => {
  it('follows weekStart Monday (1) and Sunday (0), excludes warm-ups, and labels past/future/today', () => {
    // 2026-12-09 is a Wednesday.
    const recentSets: MuscleSet[] = [
      makeSet('2026-12-06', 'working'), // Sunday (previous week for Monday start; day 0 for Sunday start)
      makeSet('2026-12-07', 'warmup'), // Monday warm-up — must be excluded
      makeSet('2026-12-07', 'working'),
      makeSet('2026-12-07', 'working'),
      makeSet('2026-12-07', 'drop'),
      makeSet('2026-12-09', 'failure'),
      makeSet('2026-12-09', 'working'),
    ];

    const monModel = buildWeekTrainingBars({
      volume: { recentSets, weekStart: 1 },
      today: '2026-12-09',
      locale: 'en-US',
    });
    expect(monModel.bars.map((b) => b.id)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(monModel.bars.map((b) => b.value)).toEqual([3, null, 2, null, null, null, null]);
    // Past day without workout -> "No workout"; future day -> null + "Upcoming".
    expect(monModel.bars[1]?.emptyLabel).toBe(WEEK_TRAINING_COPY.noWorkout);
    expect(monModel.bars[3]?.value).toBeNull();
    expect(monModel.bars[3]?.emptyLabel).toBe(WEEK_TRAINING_COPY.upcoming);
    // Today carries non-colour cues: isCurrent, ariaCurrent, and "Today" label.
    expect(monModel.bars[2]).toMatchObject({
      isCurrent: true,
      ariaCurrent: 'date',
      shortLabel: 'Today',
    });
    expect(monModel.bars[2]?.fullLabel).toContain('(Today)');
    expect(monModel.totalSets).toBe(5);
    expect(monModel.activeDays).toBe(2);
    expect(monModel.summary).toBe('5 sets over 2 days this week');

    // Sunday week start includes 2026-12-06 in the current week.
    const sunModel = buildWeekTrainingBars({
      volume: { recentSets, weekStart: 0 },
      today: '2026-12-09',
      locale: 'en-US',
    });
    expect(sunModel.bars.map((b) => b.id)).toEqual([
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]);
    expect(sunModel.bars.map((b) => b.value)).toEqual([1, 3, null, 2, null, null, null]);
    expect(sunModel.totalSets).toBe(6);
    expect(sunModel.activeDays).toBe(3);
    expect(sunModel.summary).toBe('6 sets over 3 days this week');
  });

  it('produces an empty-week summary and singular wording when 0 or 1 set is logged', () => {
    const empty = buildWeekTrainingBars({
      volume: { recentSets: [makeSet('2026-12-07', 'warmup')], weekStart: 1 },
      today: '2026-12-09',
      locale: 'en-US',
    });
    expect(empty.totalSets).toBe(0);
    expect(empty.activeDays).toBe(0);
    expect(empty.summary).toBe('No working sets logged this week.');
    expect(empty.bars.every((b) => b.value === null)).toBe(true);
    expect(empty.bars[0]?.emptyLabel).toBe('No workout');
    expect(empty.bars[2]?.isCurrent).toBe(true);

    const single = buildWeekTrainingBars({
      volume: { recentSets: [makeSet('2026-12-09', 'working')], weekStart: 1 },
      today: '2026-12-09',
      locale: 'en-US',
    });
    expect(single.summary).toBe('1 set over 1 day this week');
  });

  it('handles DST spring-forward and fall-back weeks without duplicating or skipping days', () => {
    // US spring-forward (2026-03-08) and EU spring-forward (2026-03-29)
    const springMon = buildWeekTrainingBars({
      volume: { recentSets: [makeSet('2026-03-08', 'working')], weekStart: 1 },
      today: '2026-03-08',
      locale: 'en-US',
    });
    expect(springMon.bars.map((b) => b.id)).toEqual([
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
    ]);
    expect(springMon.bars[6]?.value).toBe(1);

    // US fall-back (2026-11-01) with Sunday start
    const fallSun = buildWeekTrainingBars({
      volume: {
        recentSets: [
          makeSet('2026-11-01', 'working'),
          makeSet('2026-11-02', 'working'),
          makeSet('2026-11-02', 'working'),
        ],
        weekStart: 0,
      },
      today: '2026-11-04',
      locale: 'en-US',
    });
    expect(fallSun.bars.map((b) => b.id)).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
    ]);
    expect(fallSun.bars.map((b) => b.value)).toEqual([1, 2, null, null, null, null, null]);
    expect(fallSun.summary).toBe('3 sets over 2 days this week');
  });
});
