import { describe, expect, it } from 'vitest';
import type { Day } from '@/lib/dates';
import { buildCalendar } from './CalendarCard';

const TODAY = '2026-12-09' as Day; // Wednesday

describe('buildCalendar', () => {
  it('has 12 week columns of 7 cells, ending with the current week', () => {
    const model = buildCalendar({}, TODAY, 1);
    expect(model.columns).toHaveLength(12);
    expect(model.columns.every((c) => c.length === 7)).toBe(true);
    expect(model.weeks.at(-1)?.week).toBe('2026-12-07');
    expect(model.weeks[0]?.week).toBe('2026-09-21');
    expect(model.trainedDays).toBe(0);
  });

  it('leaves days after today empty', () => {
    const last = buildCalendar({}, TODAY, 1).columns.at(-1) ?? [];
    expect(last.slice(0, 3).every((cell) => cell !== null)).toBe(true);
    expect(last.slice(3).every((cell) => cell === null)).toBe(true);
  });

  it('counts trained days and workouts per week', () => {
    const model = buildCalendar({ '2026-12-07': 2, '2026-12-08': 1, '2026-12-01': 1 }, TODAY, 1);
    expect(model.trainedDays).toBe(3);
    expect(model.weeks.at(-1)).toEqual({ week: '2026-12-07', trainedDays: 2, workouts: 3 });
    expect(model.weeks.at(-2)).toEqual({ week: '2026-11-30', trainedDays: 1, workouts: 1 });
  });

  it('follows the Sunday week start', () => {
    const model = buildCalendar({}, TODAY, 0);
    expect(model.weeks.at(-1)?.week).toBe('2026-12-06');
  });

  it('ignores a workout day outside the window and inherited keys', () => {
    const model = buildCalendar({ '2026-01-01': 4, constructor: 3 }, TODAY, 1);
    expect(model.trainedDays).toBe(0);
  });
});
