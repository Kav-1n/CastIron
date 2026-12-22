import { describe, expect, it } from 'vitest';
import { formatClock, parseClock, type Clock } from './clock';

const VALID_CASES: readonly (readonly [string, Clock])[] = [
  // 24-hour separated (colon or dot, with or without surrounding whitespace)
  ['8:05', { hours: 8, minutes: 5 }],
  ['08:05', { hours: 8, minutes: 5 }],
  ['8.05', { hours: 8, minutes: 5 }],
  [' 19.30 ', { hours: 19, minutes: 30 }],
  ['7.45', { hours: 7, minutes: 45 }],
  ['07.45', { hours: 7, minutes: 45 }],
  ['00:00', { hours: 0, minutes: 0 }],
  ['23:59', { hours: 23, minutes: 59 }],
  // 24-hour bare 3-4 digits
  ['730', { hours: 7, minutes: 30 }],
  ['0730', { hours: 7, minutes: 30 }],
  ['1330', { hours: 13, minutes: 30 }],
  ['000', { hours: 0, minutes: 0 }],
  ['2359', { hours: 23, minutes: 59 }],
  // 12-hour separated with AM/PM suffix
  ['7:30pm', { hours: 19, minutes: 30 }],
  ['1:30 PM', { hours: 13, minutes: 30 }],
  ['12:00 am', { hours: 0, minutes: 0 }],
  ['12:15 pm', { hours: 12, minutes: 15 }],
  ['1:30 p.m.', { hours: 13, minutes: 30 }],
  ['1.30 a.m.', { hours: 1, minutes: 30 }],
  ['7:30 P.M.', { hours: 19, minutes: 30 }],
  ['1:30\u202FPM', { hours: 13, minutes: 30 }],
  ['12:00 a.m.', { hours: 0, minutes: 0 }],
  ['12:00 p.m.', { hours: 12, minutes: 0 }],
  ['07:30 am', { hours: 7, minutes: 30 }],
  // 12-hour hour-only with AM/PM suffix
  ['7pm', { hours: 19, minutes: 0 }],
  ['7 pm', { hours: 19, minutes: 0 }],
  ['7 PM', { hours: 19, minutes: 0 }],
  ['7\u202Fpm', { hours: 19, minutes: 0 }],
  ['12am', { hours: 0, minutes: 0 }],
  ['12 p.m.', { hours: 12, minutes: 0 }],
  ['7 a.m', { hours: 7, minutes: 0 }],
  ['7 pm.', { hours: 19, minutes: 0 }],
  ['7am', { hours: 7, minutes: 0 }],
  [' 7 pm ', { hours: 19, minutes: 0 }],
  // 12-hour 3-4 bare digits with AM/PM suffix
  ['730pm', { hours: 19, minutes: 30 }],
  ['1130 am', { hours: 11, minutes: 30 }],
  ['0730pm', { hours: 19, minutes: 30 }],
  ['1200am', { hours: 0, minutes: 0 }],
  ['1230pm', { hours: 12, minutes: 30 }],
];

const INVALID_CASES: readonly string[] = [
  '',
  '   ',
  '7',
  '73',
  '77',
  '12345',
  '7:5',
  '1:5',
  '7:60',
  '12:60',
  '24:00',
  '2400',
  '960',
  '12:345',
  '12,30',
  '12 30',
  '-1:00',
  '１２:３０',
  '0:30 am',
  '0 am',
  '00 am',
  '000am',
  '0030am',
  '13:00 pm',
  '13pm',
  '1330pm',
  '7:30 pmm',
  '7 p',
  '7.5pm',
  '7:5pm',
  '7:60 pm',
  '760pm',
  '7.30.pm',
  '12 30 pm',
  'pm',
  'am',
  'a.m.',
  'noon',
  '7:30 utc',
  '7pm!',
  '12345pm',
];

describe('lib/clock', () => {
  it.each(VALID_CASES)('parses %j as %o', (input, expected) => {
    expect(parseClock(input)).toEqual(expected);
  });

  it.each(INVALID_CASES)('rejects %j', (input) => {
    expect(parseClock(input)).toBeNull();
  });

  it('formats hours and minutes as 24-hour HH:MM', () => {
    expect(formatClock({ hours: 0, minutes: 0 })).toBe('00:00');
    expect(formatClock({ hours: 7, minutes: 5 })).toBe('07:05');
    expect(formatClock({ hours: 19, minutes: 30 })).toBe('19:30');
  });
});
