import { describe, expect, it } from 'vitest';
import { clockText, formatClock, normalizeClockText, parseClock } from './clock';

describe('nutrition/clock', () => {
  it('reads separated times with a colon or a dot', () => {
    expect(parseClock('8:05')).toEqual({ hours: 8, minutes: 5 });
    expect(parseClock('08:05')).toEqual({ hours: 8, minutes: 5 });
    expect(parseClock(' 19.30 ')).toEqual({ hours: 19, minutes: 30 });
    expect(parseClock('7.45')).toEqual({ hours: 7, minutes: 45 });
    expect(parseClock('00:00')).toEqual({ hours: 0, minutes: 0 });
    expect(parseClock('23:59')).toEqual({ hours: 23, minutes: 59 });
  });

  it('reads bare three- and four-digit times', () => {
    expect(parseClock('730')).toEqual({ hours: 7, minutes: 30 });
    expect(parseClock('0730')).toEqual({ hours: 7, minutes: 30 });
    expect(parseClock('1330')).toEqual({ hours: 13, minutes: 30 });
    expect(parseClock('000')).toEqual({ hours: 0, minutes: 0 });
  });

  it('reads 12-hour AM/PM times (Q3-2-11)', () => {
    expect(parseClock('7:30pm')).toEqual({ hours: 19, minutes: 30 });
    expect(parseClock('1:30 PM')).toEqual({ hours: 13, minutes: 30 });
    expect(parseClock('12:00 am')).toEqual({ hours: 0, minutes: 0 });
    expect(parseClock('12:15 pm')).toEqual({ hours: 12, minutes: 15 });
    expect(parseClock('0:30 am')).toBeNull();
    expect(parseClock('13:00 pm')).toBeNull();
  });

  it('rejects everything else', () => {
    for (const text of [
      '',
      '7',
      '73',
      '24:00',
      '12:60',
      '2400',
      '960',
      '12345',
      '1:5',
      '12:345',
      '12,30',
      '12 30',
      'noon',
      '-1:00',
      '１２:３０',
    ]) {
      expect(parseClock(text), text).toBeNull();
    }
  });

  it('formats and normalizes to HH:MM', () => {
    expect(formatClock({ hours: 7, minutes: 5 })).toBe('07:05');
    expect(normalizeClockText('730')).toBe('07:30');
    expect(normalizeClockText(' 9.15 ')).toBe('09:15');
    expect(normalizeClockText('later')).toBe('later');
    expect(clockText(new Date(2026, 0, 1, 8, 5).getTime())).toBe('08:05');
  });
});
