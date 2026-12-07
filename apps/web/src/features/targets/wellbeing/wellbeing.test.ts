import { afterEach, describe, expect, it } from 'vitest';
import { readStorage } from '@/lib/storage';
import { formatUserFloor, userFloorKcal } from './floor';
import {
  isLowIntake,
  isSnoozed,
  LOW_INTAKE_SNOOZE_DAYS,
  LOW_INTAKE_WINDOW_DAYS,
  snoozeLowIntake,
  snoozeUntilFor,
} from './lowIntake';
import { SUPPORT_RESOURCES, SUPPORT_RESOURCES_RETRIEVED } from './resources';

describe('userFloorKcal', () => {
  it('is the floor of the equation sex the user chose', () => {
    expect(userFloorKcal({ profile: { equationSex: 'female' } })).toBe(1200);
    expect(userFloorKcal({ profile: { equationSex: 'neither' } })).toBe(1350);
    expect(userFloorKcal({ profile: { equationSex: 'male' } })).toBe(1500);
  });

  it('uses the middle floor while the sex is not set', () => {
    expect(userFloorKcal({ profile: { equationSex: null } })).toBe(1350);
  });

  it('formats in kcal or kJ per the energy unit', () => {
    expect(
      formatUserFloor({ profile: { equationSex: 'female' }, units: { energy: 'kcal' } }, 'en-US'),
    ).toBe('1,200 kcal');
    expect(
      formatUserFloor({ profile: { equationSex: 'female' }, units: { energy: 'kj' } }, 'en-US'),
    ).toBe('5,021 kJ');
  });
});

function days(count: number, kcal: number, today: string, complete: boolean | null = null) {
  const result = [];
  const base = new Date(`${today}T00:00:00Z`);
  for (let ago = 0; ago < count; ago++) {
    const d = new Date(base.getTime() - ago * 86_400_000).toISOString().slice(0, 10);
    result.push({ day: d, entryCount: 3, energyKcal: kcal, completeness: { manual: complete } });
  }
  return result;
}

describe('isLowIntake', () => {
  const today = '2026-12-06';

  it('reads the window the rule needs', () => {
    expect(LOW_INTAKE_WINDOW_DAYS).toBe(20);
  });

  it('flags two weeks of averages below the floor', () => {
    expect(isLowIntake(today, days(LOW_INTAKE_WINDOW_DAYS, 900, today), 1200)).toBe(true);
  });

  it('does not flag a week that reaches the floor', () => {
    const rows = [...days(10, 900, today), ...days(10, 2000, '2026-11-26')];
    expect(isLowIntake(today, rows, 1200)).toBe(false);
  });

  it('never counts days the user marked incomplete', () => {
    expect(isLowIntake(today, days(LOW_INTAKE_WINDOW_DAYS, 900, today, false), 1200)).toBe(false);
  });

  it('counts a day that was never marked (null)', () => {
    expect(isLowIntake(today, days(LOW_INTAKE_WINDOW_DAYS, 900, today, null), 1200)).toBe(true);
  });
});

describe('snooze', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('hides the card until 14 days later and returns on that day', () => {
    expect(LOW_INTAKE_SNOOZE_DAYS).toBe(14);
    const until = snoozeUntilFor('2026-12-06');
    expect(until).toBe('2026-12-20');
    expect(isSnoozed(until, '2026-12-19')).toBe(true);
    expect(isSnoozed(until, '2026-12-20')).toBe(false);
    expect(isSnoozed(null, '2026-12-06')).toBe(false);
    expect(isSnoozed('not a day', '2026-12-06')).toBe(false);
  });

  it('stores the day under the device key', () => {
    snoozeLowIntake('2026-12-06');
    expect(readStorage('castiron.lowIntake.snoozedUntil')).toBe('2026-12-20');
  });
});

describe('resources', () => {
  it('lists the four organisations, each with a link, and the retrieval date', () => {
    expect(SUPPORT_RESOURCES.map((r) => r.name)).toEqual([
      expect.stringContaining('ANAD'),
      expect.stringContaining('Beat'),
      expect.stringContaining('Butterfly'),
      expect.stringContaining('NEDIC'),
    ]);
    for (const resource of SUPPORT_RESOURCES) expect(resource.url).toMatch(/^https:\/\//);
    expect(SUPPORT_RESOURCES_RETRIEVED).toBe('2026-12-06');
  });
});
