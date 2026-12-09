import { describe, expect, it } from 'vitest';
import { shortDayLabel } from './dates';

describe('shortDayLabel (content.md §2, Q3-3-12 and Q3-3-29)', () => {
  it('drops the year within the current year', () => {
    expect(shortDayLabel('2026-12-06', '2026-12-08', 'en-US')).toBe('Dec 6');
    expect(shortDayLabel('2026-01-01', '2026-12-31', 'en-US')).toBe('Jan 1');
  });

  it('writes the full year for another year, never a two-digit one', () => {
    expect(shortDayLabel('2025-12-06', '2026-01-03', 'en-US')).toBe('Dec 6, 2025');
    expect(shortDayLabel('2025-12-06', '2026-01-03', 'en-US')).not.toMatch(/, 25$/);
  });

  it('follows the locale', () => {
    expect(shortDayLabel('2026-12-06', '2026-12-08', 'en-GB')).toBe('6 Dec');
  });
});
