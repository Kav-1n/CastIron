import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  SINGLETON_IDS,
  TARGETS_DEFAULTS,
  weekdayOf,
  type DailyTargets,
} from '@castiron/core/schema';
import type { CastironDb } from './schema.ts';
import { settingsFrom } from './read/settings.ts';
import {
  computeDayTargets,
  getDayTargets,
  getTargetsRange,
  TARGETS_RANGE_MAX_DAYS,
  type CheckIn,
  type Program,
} from './targets.ts';
import { put, remove, type PutInput } from './write.ts';
import { freshDb, resetDatabase, testId } from './test/helpers.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await resetDatabase();
});

const BASE: DailyTargets = { energyKcal: 2500, proteinG: 150, carbsG: 300, fatG: 70, fiberG: 30 };

function checkIn(effectiveFrom: string, targets: DailyTargets = BASE): PutInput<'checkIns'> {
  return {
    id: testId(),
    effectiveFrom,
    kind: 'manual',
    goal: 'maintain',
    targets,
    tdee: null,
    inputs: { ruleVersion: 1 },
    note: '',
  };
}

function program(overrides: Partial<PutInput<'programs'>> = {}): PutInput<'programs'> {
  return {
    id: testId(),
    name: 'Upper/lower',
    templateId: null,
    routineIds: [],
    schedule: { type: 'weekdays', days: [1, 3, 5] },
    startDay: '2026-01-01',
    deloadEveryWeeks: null,
    active: true,
    endedDay: null,
    schemeState: {},
    ...overrides,
  };
}

async function setTargets(overrides: Partial<PutInput<'targets'>> = {}): Promise<void> {
  await put('targets', {
    id: SINGLETON_IDS.targets,
    ...structuredClone(TARGETS_DEFAULTS),
    ...overrides,
  });
}

async function enableShift(): Promise<void> {
  await setTargets({ trainingDayShift: { enabled: true, pct: 10 } });
}

describe('getDayTargets', () => {
  it('is null before the first check-in and when targets are off', async () => {
    expect(await getDayTargets('2026-12-01', db)).toBeNull();
    await put('checkIns', checkIn('2026-12-01'));
    expect(await getDayTargets('2026-11-30', db)).toBeNull();
    expect((await getDayTargets('2026-12-01', db))?.targets).toEqual(BASE);
    await setTargets({ mode: 'off' });
    expect(await getDayTargets('2026-12-01', db)).toBeNull();
  });

  it('uses the last live check-in effective on the day; on a tie the larger hlc wins', async () => {
    await put('checkIns', checkIn('2026-11-01', { ...BASE, energyKcal: 2000 }));
    await put('checkIns', checkIn('2026-12-01', { ...BASE, energyKcal: 2200 }));
    const later = await put('checkIns', checkIn('2026-12-01', { ...BASE, energyKcal: 2400 }));
    const future = await put('checkIns', checkIn('2026-12-10', { ...BASE, energyKcal: 2600 }));
    const day = await getDayTargets('2026-12-05', db);
    expect(day?.checkIn.id).toBe(later.id);
    expect(day?.targets.energyKcal).toBe(2400);
    expect(day?.shift).toEqual({ applied: false, deltaKcal: 0 });

    await remove('checkIns', later.id);
    expect((await getDayTargets('2026-12-05', db))?.targets.energyKcal).toBe(2200);
    expect((await getDayTargets('2026-12-10', db))?.checkIn.id).toBe(future.id);
  });
});

describe('training-day shift', () => {
  it('moves carbohydrate to the scheduled weekdays; any seven days add up to seven unshifted days', async () => {
    await put('checkIns', checkIn('2026-11-01'));
    await put('programs', program());
    await enableShift();
    const range = await getTargetsRange('2026-12-01', '2026-12-07', db);
    let total = 0;
    for (const { day, value } of range) {
      if (value === null) throw new Error(`no targets on ${day}`);
      total += value.targets.energyKcal;
      expect(value.base).toEqual(BASE);
      expect(value.targets.proteinG).toBe(BASE.proteinG);
      expect(value.targets.fatG).toBe(BASE.fatG);
      const training = [1, 3, 5].includes(weekdayOf(day));
      expect(value.shift.applied).toBe(true);
      expect(Math.sign(value.shift.deltaKcal)).toBe(training ? 1 : -1);
      expect(value.targets.energyKcal - BASE.energyKcal).toBe(value.shift.deltaKcal);
    }
    expect(total).toBe(7 * BASE.energyKcal);
  });

  it('does not shift for a rotation schedule, a disabled shift, or a day the program does not cover', async () => {
    await put('checkIns', checkIn('2026-11-01'));
    const rotation = await put('programs', program({ schedule: { type: 'rotation' } }));
    await enableShift();
    expect((await getDayTargets('2026-12-02', db))?.shift.applied).toBe(false);

    await remove('programs', rotation.id);
    await put('programs', program({ startDay: '2026-12-05' }));
    const before = await getTargetsRange('2026-12-01', '2026-12-04', db);
    expect(before.every((d) => d.value?.shift.applied === false)).toBe(true);

    await setTargets({ trainingDayShift: { enabled: false, pct: 10 } });
    const after = await getTargetsRange('2026-12-05', '2026-12-11', db);
    expect(after.every((d) => d.value?.shift.applied === false)).toBe(true);
  });

  it('applies an ended program up to its end day only, and an inactive open program never', async () => {
    await put('checkIns', checkIn('2026-11-01'));
    await put('programs', program({ active: false, endedDay: '2026-12-03' }));
    await put('programs', program({ active: false, startDay: '2026-12-04' }));
    await enableShift();
    const range = await getTargetsRange('2026-11-30', '2026-12-06', db);
    for (const { day, value } of range) {
      expect(value?.shift.applied).toBe(day <= '2026-12-03');
    }
  });

  it('prefers the program with the latest start when several apply', async () => {
    await put('checkIns', checkIn('2026-11-01'));
    await put(
      'programs',
      program({ startDay: '2026-01-01', schedule: { type: 'weekdays', days: [0] } }),
    );
    await put(
      'programs',
      program({ startDay: '2026-06-01', schedule: { type: 'weekdays', days: [2] } }),
    );
    await enableShift();
    const range = await getTargetsRange('2026-12-01', '2026-12-07', db);
    const training = range
      .filter((d) => (d.value?.shift.deltaKcal ?? 0) > 0)
      .map((d) => weekdayOf(d.day));
    expect(training).toEqual([2]);
  });

  it('gives no shift when the base cannot be shifted (non-integer energy)', async () => {
    await put('checkIns', checkIn('2026-11-01', { ...BASE, energyKcal: 2500.5 }));
    await put('programs', program());
    await enableShift();
    expect((await getDayTargets('2026-12-02', db))?.targets.energyKcal).toBe(2500.5);
  });
});

describe('computeDayTargets', () => {
  // Rows from two devices can share an effective day and an hlc; the id decides, so every device agrees.
  const HLC = '0000000000001-0000-aaaaaaaaaaaaaaaa';
  const row = (id: string, fields: Record<string, unknown>): Record<string, unknown> => ({
    id,
    v: 1,
    hlc: HLC,
    fieldHlc: {},
    updatedAt: 0,
    deleted: false,
    ...fields,
  });
  const tiedCheckIn = (id: string, energyKcal: number, hlc = HLC): CheckIn =>
    row(id, { ...checkIn('2026-12-01', { ...BASE, energyKcal }), id, hlc }) as unknown as CheckIn;
  const tiedProgram = (id: string, days: number[], hlc = HLC): Program =>
    row(id, {
      ...program({ schedule: { type: 'weekdays', days } }),
      id,
      hlc,
    }) as unknown as Program;

  it('breaks check-in and program ties by id when effective day and hlc are equal', () => {
    const older = '0000000000000-0000-aaaaaaaaaaaaaaaa';
    const input = {
      checkIns: [
        tiedCheckIn('c-b', 2400),
        tiedCheckIn('c-z', 3000, older),
        tiedCheckIn('c-c', 2600),
        tiedCheckIn('c-a', 2200),
      ],
      programs: [
        tiedProgram('p-b', [3]),
        tiedProgram('p-z', [0], older),
        tiedProgram('p-c', [5]),
        tiedProgram('p-a', [1]),
      ],
      targets: {
        id: SINGLETON_IDS.targets,
        ...structuredClone(TARGETS_DEFAULTS),
        trainingDayShift: { enabled: true, pct: 10 },
      },
      settings: settingsFrom(undefined),
    };
    const days = [
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
    ];
    const result = computeDayTargets(days, input);
    // The last check-in in (effectiveFrom, hlc, id) order: the largest id.
    expect(result.every((d) => d?.checkIn.id === 'c-c')).toBe(true);
    // The first program in descending (startDay, hlc, id) order: the largest id, which trains on Fridays.
    const training = result
      .filter((d) => (d?.shift.deltaKcal ?? 0) > 0)
      .map((d) => weekdayOf(d?.day ?? ''));
    expect(training).toEqual([5]);
    // The same answer whatever order the rows arrive in.
    const reversed = computeDayTargets(days, {
      ...input,
      checkIns: [...input.checkIns].reverse(),
      programs: [...input.programs].reverse(),
    });
    expect(reversed).toEqual(result);
  });
});

describe('getTargetsRange', () => {
  it('matches the per-day answer for every day, with one query per input table', async () => {
    await put('checkIns', checkIn('2026-11-15'));
    await put('checkIns', checkIn('2026-12-03', { ...BASE, energyKcal: 2300 }));
    await put('programs', program());
    await enableShift();
    const spies = [db.checkIns, db.programs, db.targets, db.settings].map((t) =>
      vi.spyOn(t, t === db.checkIns ? 'where' : t === db.programs ? 'toArray' : 'get'),
    );
    const range = await getTargetsRange('2026-11-10', '2026-12-10', db);
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
    expect(range).toHaveLength(31);
    for (const { day, value } of range) expect(await getDayTargets(day, db)).toEqual(value);
  });

  it('rejects an inverted or too long range', async () => {
    await expect(getTargetsRange('2026-12-02', '2026-12-01', db)).rejects.toThrow(RangeError);
    await expect(
      getTargetsRange('2026-01-01', addDays('2026-01-01', TARGETS_RANGE_MAX_DAYS), db),
    ).rejects.toThrow(RangeError);
  });
});
