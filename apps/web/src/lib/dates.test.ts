import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateFromDay,
  dayFromDate,
  diffDays,
  endOfWeek,
  formatDayHeading,
  formatLastSynced,
  formatRelativeDay,
  formatTimeOfDay,
  startOfWeek,
  todayDay,
  weekDays,
} from './dates';

describe('lib/dates', () => {
  it('converts local Dates to Day strings and back without shifting across DST transitions', () => {
    // US spring-forward (2026-03-08) and fall-back (2026-11-01) transitions.
    const dstDays = [
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ] as const;

    for (const day of dstDays) {
      const localDate = dateFromDay(day);
      expect(dayFromDate(localDate)).toBe(day);
      expect(localDate.getHours()).toBe(12);
    }

    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(diffDays('2026-03-07', '2026-03-09')).toBe(2);
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    expect(diffDays('2026-10-31', '2026-11-02')).toBe(2);
  });

  it('computes week starts and week days for Sunday (0) and Monday (1)', () => {
    // 2026-12-06 is a Sunday.
    expect(startOfWeek('2026-12-06', 0)).toBe('2026-12-06');
    expect(endOfWeek('2026-12-06', 0)).toBe('2026-12-12');
    expect(startOfWeek('2026-12-06', 1)).toBe('2026-11-30');
    expect(endOfWeek('2026-12-06', 1)).toBe('2026-12-06');
    expect(weekDays('2026-12-06', 1)).toHaveLength(7);
    expect(weekDays('2026-12-06', 1)[0]).toBe('2026-11-30');
    expect(weekDays('2026-12-06', 1)[6]).toBe('2026-12-06');
  });

  it('formats relative labels and day headings', () => {
    const today = '2026-12-06';
    expect(formatRelativeDay('2026-12-06', today)).toBe('Today');
    expect(formatRelativeDay('2026-12-05', today)).toBe('Yesterday');
    expect(formatRelativeDay('2026-12-07', today)).toBe('Tomorrow');
    expect(formatRelativeDay('2026-12-04', today)).toBeNull();

    expect(formatDayHeading('2026-12-06', { today, locale: 'en-US' })).toMatch(/^Today · Sun/);
    expect(formatDayHeading('2026-12-06', { today, locale: 'en-US', style: 'long' })).toMatch(
      /^Today · Sunday/,
    );
    expect(formatDayHeading('2026-12-04', { today, locale: 'en-US' })).not.toMatch(/^Today/);
    expect(todayDay(new Date(2026, 11, 6, 23, 59))).toBe('2026-12-06');
  });

  it('throws on invalid Day passed to dateFromDay', () => {
    expect(() => dateFromDay('2026-02-30')).toThrow(RangeError);
  });

  it('formats time of day and last synced labels', () => {
    const base = new Date(2026, 11, 6, 14, 20, 0).getTime();
    expect(formatTimeOfDay(base, 'en-US')).toMatch(/2:20/);
    expect(formatLastSynced(null, base)).toBe('Synced');
    expect(formatLastSynced(base - 20_000, base)).toBe('Synced just now');
    expect(formatLastSynced(base - 4 * 60_000, base)).toBe('Synced 4m ago');
    expect(formatLastSynced(base - 2 * 60 * 60_000, base, 'en-US')).toMatch(/^Synced at /);
    expect(formatLastSynced(base - 30 * 60 * 60_000, base, 'en-US')).toMatch(/^Synced Dec 5/);
  });
});
