import { describe, expect, it } from 'vitest';
import {
  addBackOf,
  compareCheckIns,
  deficitHistory,
  isDueToday,
  isMaintenanceBreakDue,
  latestAdaptive,
  nextDueDay,
  sortedLive,
  targetsStartDay,
  type CheckInRecord,
} from './schedule';

const MONDAY = 1;

let counter = 0;
/** A check-in with just what the schedule reads. `deficit` makes the targets sit under maintenance. */
function record(
  effectiveFrom: string,
  kind: CheckInRecord['kind'] = 'adaptive',
  extra: Partial<CheckInRecord> & { deficit?: boolean; addBackKcal?: number } = {},
): CheckInRecord {
  counter += 1;
  const { deficit, addBackKcal, ...rest } = extra;
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    hlc: `h${String(counter).padStart(4, '0')}`,
    deleted: false,
    v: 1,
    effectiveFrom,
    kind,
    goal: 'lose',
    targets: {
      energyKcal: deficit === false ? 2600 : 2000,
      proteinG: 150,
      fatG: 60,
      carbsG: 200,
      fiberG: 30,
    },
    tdee: { estimateKcal: 2500, sdKcal: 80, source: 'adaptive' },
    inputs: addBackKcal === undefined ? {} : { budget: { addBackKcal } },
    note: '',
    ...rest,
  } as unknown as CheckInRecord;
}

describe('isDueToday', () => {
  it('is first due the Monday after a Monday start (a full week later)', () => {
    const log = [record('2026-12-07', 'initial')];
    expect(isDueToday(log, '2026-12-13', MONDAY)).toBe(false);
    expect(isDueToday(log, '2026-12-14', MONDAY)).toBe(true);
  });

  it('skips the next Monday after a Tuesday start (less than a week of data)', () => {
    const log = [record('2026-12-08', 'initial')];
    expect(isDueToday(log, '2026-12-14', MONDAY)).toBe(false);
    expect(isDueToday(log, '2026-12-21', MONDAY)).toBe(true);
  });

  it('keeps a missed week as one due check-in until a decision lands', () => {
    const log = [record('2026-12-07', 'initial'), record('2026-12-14')];
    // Skipped Dec 21, still due on Dec 24 (a missed date stays due), and not due twice.
    expect(isDueToday(log, '2026-12-21', MONDAY)).toBe(true);
    expect(isDueToday(log, '2026-12-24', MONDAY)).toBe(true);
    const caughtUp = [...log, record('2026-12-24')];
    expect(isDueToday(caughtUp, '2026-12-24', MONDAY)).toBe(false);
    expect(isDueToday(caughtUp, '2026-12-27', MONDAY)).toBe(false);
    expect(isDueToday(caughtUp, '2026-12-28', MONDAY)).toBe(true);
  });

  it('is never due without any record', () => {
    expect(isDueToday([], '2026-12-14', MONDAY)).toBe(false);
  });
});

describe('check-in log helpers', () => {
  it('orders by effective day, then hlc, then id, and drops tombstones', () => {
    const a = record('2026-12-07', 'initial');
    const b = record('2026-12-14');
    const gone = record('2026-12-21', 'adaptive', { deleted: true });
    expect(sortedLive([b, gone, a]).map((row) => row.id)).toEqual([a.id, b.id]);
    expect(compareCheckIns(a, b)).toBeLessThan(0);
    const sameDay = record('2026-12-14', 'adaptive', { hlc: 'h9999' });
    expect(compareCheckIns(b, sameDay)).toBeLessThan(0);
  });

  it('starts targets at the earliest initial, else the earliest record', () => {
    const initial = record('2026-12-07', 'initial');
    expect(targetsStartDay(sortedLive([record('2026-12-14'), initial]))).toBe('2026-12-07');
    expect(targetsStartDay(sortedLive([record('2026-12-14', 'goalChange')]))).toBe('2026-12-14');
    expect(targetsStartDay([])).toBeNull();
  });

  it('picks the latest adaptive record and never the initial or a goal change', () => {
    const log = sortedLive([
      record('2026-12-07', 'initial'),
      record('2026-12-14'),
      record('2026-12-16', 'goalChange'),
    ]);
    expect(latestAdaptive(log)?.effectiveFrom).toBe('2026-12-14');
    expect(latestAdaptive(sortedLive([record('2026-12-07', 'initial')]))).toBeNull();
  });

  it('finds the next due day after a decision (a decision on the weekday is next due a week later)', () => {
    expect(nextDueDay('2026-12-14', MONDAY)).toBe('2026-12-21');
    expect(nextDueDay('2026-12-16', MONDAY)).toBe('2026-12-21');
    expect(nextDueDay('2026-12-20', MONDAY)).toBe('2026-12-21');
  });
});

describe('maintenance break history', () => {
  it('maps live check-ins to what continuousDeficitStart reads, with the add-back from inputs.budget', () => {
    const withAddBack = record('2026-12-07', 'initial', { addBackKcal: 150 });
    const noTdee = record('2026-12-14', 'adaptive', { tdee: null as never });
    expect(deficitHistory([withAddBack, noTdee])).toEqual([
      {
        effectiveFrom: '2026-12-07',
        targets: { energyKcal: 2000 },
        tdee: { estimateKcal: 2500 },
        addBackKcal: 150,
      },
      { effectiveFrom: '2026-12-14', targets: { energyKcal: 2000 }, tdee: null },
    ]);
    expect(addBackOf({ budget: { addBackKcal: Number.NaN } })).toBeUndefined();
    expect(addBackOf(null)).toBeUndefined();
    expect(addBackOf({ budget: null })).toBeUndefined();
  });

  it('is due after twelve continuous weeks below maintenance, and a maintenance record resets it', () => {
    const start = '2026-01-05';
    const log = sortedLive([
      record(start, 'initial'),
      record('2026-01-12'),
      record('2026-02-02'),
      record('2026-03-02'),
    ]);
    expect(isMaintenanceBreakDue(log, '2026-03-29')).toBe(false); // 83 days
    expect(isMaintenanceBreakDue(log, '2026-03-30')).toBe(true); // 84 days = 12 weeks
    const reset = sortedLive([...log, record('2026-03-16', 'adaptive', { deficit: false })]);
    expect(isMaintenanceBreakDue(reset, '2026-03-30')).toBe(false);
  });

  it('adds the add-back to maintenance before comparing', () => {
    // 2,000 kcal against 2,500 maintenance is a deficit; against 1,900 + 0 it would not be.
    const log = sortedLive([
      record('2026-01-05', 'initial', {
        tdee: { estimateKcal: 1900, sdKcal: 50, source: 'formula' } as never,
      }),
    ]);
    expect(isMaintenanceBreakDue(log, '2026-06-01')).toBe(false);
    const withAddBack = sortedLive([
      record('2026-01-05', 'initial', {
        tdee: { estimateKcal: 1900, sdKcal: 50, source: 'formula' } as never,
        addBackKcal: 300,
      }),
    ]);
    expect(isMaintenanceBreakDue(withAddBack, '2026-06-01')).toBe(true);
  });
});
