import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiaryEntry, NutritionSnapshot } from '@castiron/core/schema';
import { MAX_RECORD_BYTES, SAVED_MEAL_ITEMS_MAX } from '@castiron/core/schema';
import { put, putMany, upsertByKey, type WriteOp } from '@/db';
import { DEFAULT_UNDO_DURATION_MS, pushToast } from '@/ui/Toast';
import {
  copyEntries,
  deleteEntries,
  entryFieldsOf,
  entryInput,
  logEntries,
  logWater,
  moveEntries,
  removeWater,
  saveMeal,
  saveMealProblem,
  SAVE_FAILED_MESSAGE,
  SAVE_MEAL_PROBLEM_TEXT,
  sectionAt,
  sectionName,
  setDayStatus,
  shiftToDay,
  updateDiarySettings,
  updateEntry,
} from './data';

vi.mock('@/db', () => ({
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve()),
  upsertByKey: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/ui/Toast', () => ({
  DEFAULT_UNDO_DURATION_MS: 6000,
  pushToast: vi.fn(),
}));

const putMock = vi.mocked(put);
const putManyMock = vi.mocked(putMany);
const toastMock = vi.mocked(pushToast);

function snapshot(name: string, extra: Partial<NutritionSnapshot> = {}): NutritionSnapshot {
  return {
    foodKey: `usda:${name}`,
    source: 'catalog',
    name,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 100, proteinG: 10 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: 100, proteinG: 10 },
    ...extra,
  } as NutritionSnapshot;
}

function stored(id: string, overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  const input = entryInput(
    snapshot(`food-${id}`),
    { day: '2026-12-05', sectionId: 'b', loggedAt: new Date(2026, 11, 5, 8, 5).getTime() },
    id,
  );
  return {
    ...input,
    v: 1,
    hlc: 'h',
    fieldHlc: {},
    deleted: false,
    updatedAt: 1,
    ...overrides,
  };
}

/** Runs the Undo of the last toast. */
async function pressUndo(): Promise<void> {
  const toast = toastMock.mock.calls.at(-1)?.[0];
  await toast?.action?.onAction();
  await Promise.resolve();
}

function lastOps(): readonly WriteOp[] {
  return putManyMock.mock.calls.at(-1)?.[0] ?? [];
}

beforeEach(() => {
  putMock.mockClear();
  putManyMock.mockClear();
  toastMock.mockClear();
});

afterEach(() => {
  putManyMock.mockImplementation(() => Promise.resolve([]));
});

describe('nutrition/data sections', () => {
  const sections = [
    { id: 'b', name: 'Breakfast', startsAt: '05:00' },
    { id: 'l', name: 'Lunch', startsAt: '11:00' },
    { id: 'd', name: 'Dinner', startsAt: '17:00' },
  ];

  it('picks the section for a time, wrapping before the first start', () => {
    expect(sectionAt(sections, new Date(2026, 11, 6, 12, 30).getTime())).toBe('l');
    expect(sectionAt(sections, new Date(2026, 11, 6, 5, 0).getTime())).toBe('b');
    expect(sectionAt(sections, new Date(2026, 11, 6, 2, 0).getTime())).toBe('d');
    expect(sectionAt([], Date.now())).toBeNull();
    expect(sectionName(sections, 'l')).toBe('Lunch');
    expect(sectionName(sections, null)).toBe('your diary');
  });

  it('carries the time of day onto another day', () => {
    const at = new Date(2026, 11, 5, 8, 5).getTime();
    const shifted = new Date(shiftToDay(at, '2026-12-06'));
    expect([shifted.getDate(), shifted.getHours(), shifted.getMinutes()]).toEqual([6, 8, 5]);
  });
});

describe('nutrition/data entries', () => {
  it('builds an entry with explicit fields and flags', () => {
    const input = entryInput(snapshot('Rice'), {
      day: '2026-12-06',
      sectionId: null,
      loggedAt: 5,
      flags: { estimated: true, energyDerived: true },
    });
    expect(input).toMatchObject({
      day: '2026-12-06',
      group: null,
      note: '',
      flags: { checkLabel: false, estimated: true, energyDerived: true },
    });
    expect(input.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('strips the envelope but keeps unknown fields', () => {
    const fields = entryFieldsOf({ ...stored('1'), futureField: 'kept' });
    expect(fields).not.toHaveProperty('hlc');
    expect(fields).not.toHaveProperty('v');
    expect(fields).toHaveProperty('futureField', 'kept');
  });

  it('logs several foods in one write with one Undo that removes them', async () => {
    const ids = await logEntries(
      [
        {
          snapshot: snapshot('Rice'),
          placement: { day: '2026-12-06', sectionId: 'l', loggedAt: 1 },
        },
        {
          snapshot: snapshot('Beans'),
          placement: { day: '2026-12-06', sectionId: 'l', loggedAt: 1 },
        },
      ],
      'Lunch',
    );
    expect(putManyMock).toHaveBeenCalledTimes(1);
    expect(lastOps()).toHaveLength(2);
    const toast = toastMock.mock.calls[0]?.[0];
    expect(toast).toMatchObject({
      message: 'Added 2 foods to Lunch',
      variant: 'undo',
      durationMs: DEFAULT_UNDO_DURATION_MS,
    });
    expect(DEFAULT_UNDO_DURATION_MS).toBeGreaterThanOrEqual(5000);
    await pressUndo();
    expect(lastOps()).toEqual(ids?.map((id) => ({ op: 'remove', table: 'diaryEntries', id })));
    expect(await logEntries([], 'Lunch')).toEqual([]);
  });

  it('names a single food and reports a failed write', async () => {
    await logEntries(
      [
        {
          snapshot: snapshot('Rice'),
          placement: { day: '2026-12-06', sectionId: 'l', loggedAt: 1 },
        },
      ],
      'Lunch',
    );
    expect(toastMock.mock.calls[0]?.[0].message).toBe('Added Rice to Lunch');
    putManyMock.mockImplementationOnce(() => Promise.reject(new Error('quota')));
    expect(
      await logEntries(
        [
          {
            snapshot: snapshot('Rice'),
            placement: { day: '2026-12-06', sectionId: 'l', loggedAt: 1 },
          },
        ],
        'Lunch',
      ),
    ).toBeNull();
    expect(toastMock.mock.calls.at(-1)?.[0]).toMatchObject({
      message: SAVE_FAILED_MESSAGE,
      variant: 'error',
    });
  });

  it('deletes with an Undo that restores', async () => {
    expect(await deleteEntries([{ id: 'a', name: 'Rice' }])).toBe(true);
    expect(toastMock.mock.calls[0]?.[0].message).toBe('Deleted Rice. Press Undo to restore.');
    await pressUndo();
    expect(lastOps()).toEqual([{ op: 'restore', table: 'diaryEntries', id: 'a' }]);
    await deleteEntries([
      { id: 'a', name: 'Rice' },
      { id: 'b', name: 'Beans' },
    ]);
    expect(toastMock.mock.calls.at(-1)?.[0].message).toBe(
      'Deleted 2 foods. Press Undo to restore.',
    );
    expect(await deleteEntries([])).toBe(true);
  });

  it('moves across days in one write and Undo puts entries back', async () => {
    const entries = [stored('1'), stored('2')];
    await moveEntries(entries, { day: '2026-12-07', sectionId: 'd' }, 'Dinner');
    expect(lastOps().map((op) => (op.op === 'put' ? op.record : null))).toMatchObject([
      { id: '1', day: '2026-12-07', sectionId: 'd' },
      { id: '2', day: '2026-12-07', sectionId: 'd' },
    ]);
    await pressUndo();
    expect(lastOps().map((op) => (op.op === 'put' ? op.record : null))).toMatchObject([
      { id: '1', day: '2026-12-05', sectionId: 'b' },
      { id: '2', day: '2026-12-05', sectionId: 'b' },
    ]);
  });

  it('copies with new ids, keeps time of day and snapshot, and regroups', async () => {
    const group = { id: 'g1', label: 'Oats bowl' };
    const entries = [stored('1', { group }), stored('2', { group })];
    const ids = await copyEntries(entries, { day: '2026-12-06' }, 'today');
    const records = lastOps().map((op) =>
      op.op === 'put' ? op.record : null,
    ) as unknown as DiaryEntry[];
    expect(ids).toHaveLength(2);
    expect(records.map((r) => r.id)).toEqual(ids);
    expect(records[0]?.group?.id).toBe(records[1]?.group?.id);
    expect(records[0]?.group?.id).not.toBe('g1');
    expect(records[0]).toMatchObject({
      day: '2026-12-06',
      sectionId: 'b',
      name: 'food-1',
      totals: entries[0]?.totals,
    });
    expect(new Date(records[0]?.loggedAt ?? 0).getHours()).toBe(8);
    expect(toastMock.mock.calls[0]?.[0].message).toBe('Copied 2 foods to today');
    // The source entries are untouched (snapshots are immutable).
    expect(entries[0]).toMatchObject({ id: '1', day: '2026-12-05' });
    await copyEntries([stored('3')], { day: '2026-12-06', sectionId: null }, 'today');
    expect(lastOps()[0]).toMatchObject({ record: { sectionId: null } });
    expect(await copyEntries([], { day: '2026-12-06' }, 'today')).toEqual([]);
  });

  it('updates one entry without a toast', async () => {
    expect(await updateEntry(entryFieldsOf(stored('1')))).toBe(true);
    expect(putMock).toHaveBeenCalledWith('diaryEntries', expect.objectContaining({ id: '1' }));
    expect(toastMock).not.toHaveBeenCalled();
  });
});

describe('nutrition/data water and day status', () => {
  it('logs water with an Undo and removes it with one', async () => {
    const id = await logWater('2026-12-06', { value: 250, unit: 'ml' }, 'ml', 10);
    expect(putMock).toHaveBeenCalledWith('waterLogs', {
      day: '2026-12-06',
      loggedAt: 10,
      amount: { value: 250, unit: 'ml' },
      id,
    });
    expect(toastMock.mock.calls[0]?.[0].message).toBe('+250 ml water added');
    await pressUndo();
    expect(lastOps()).toEqual([{ op: 'remove', table: 'waterLogs', id }]);
    await logWater('2026-12-06', { value: 8, unit: 'floz' }, 'floz');
    expect(toastMock.mock.calls.at(-1)?.[0].message).toMatch(/^\+8 fl oz water added$/);

    expect(await removeWater('w1', '250 ml')).toBe(true);
    expect(toastMock.mock.calls.at(-1)?.[0].message).toBe(
      'Removed 250 ml water. Press Undo to restore.',
    );
    await pressUndo();
    expect(lastOps()).toEqual([{ op: 'restore', table: 'waterLogs', id: 'w1' }]);
  });

  it('writes the day status and diary settings', async () => {
    expect(await setDayStatus('2026-12-06', true)).toBe(true);
    expect(vi.mocked(upsertByKey)).toHaveBeenCalledWith('dayStatus', '2026-12-06', {
      complete: true,
    });
    const settings = {
      diary: { mode: 'sections', showRemaining: true },
      units: {},
    } as unknown as Parameters<typeof updateDiarySettings>[0];
    await updateDiarySettings(settings, { mode: 'timeline' });
    expect(putMock).toHaveBeenCalledWith('settings', {
      diary: { mode: 'timeline', showRemaining: true },
      units: {},
    });
  });
});

describe('nutrition/data saved meals (NU-8)', () => {
  it('saves 30 items in one record', async () => {
    const items = Array.from({ length: SAVED_MEAL_ITEMS_MAX }, (_, i) =>
      snapshot(`Food ${String(i)}`),
    );
    expect(SAVED_MEAL_ITEMS_MAX).toBe(30);
    expect(saveMealProblem(items)).toBeNull();
    const id = await saveMeal('Big lunch', items, 'l');
    expect(id).not.toBeNull();
    expect(putMock).toHaveBeenCalledTimes(1);
    const record = putMock.mock.calls[0]?.[1] as unknown as {
      items: { id: string; name: string }[];
      sectionHint: string;
    };
    expect(record.items).toHaveLength(30);
    expect(new Set(record.items.map((item) => item.id)).size).toBe(30);
    expect(record.sectionHint).toBe('l');
  });

  it('writes nothing over the item cap, when too large, or when empty', async () => {
    const tooMany = Array.from({ length: SAVED_MEAL_ITEMS_MAX + 1 }, (_, i) =>
      snapshot(`Food ${String(i)}`),
    );
    expect(saveMealProblem(tooMany)).toBe('tooMany');
    expect(await saveMeal('Too many', tooMany, null)).toBeNull();

    const portions = Array.from({ length: 20 }, (_, i) => ({
      label: `${'portion label '.repeat(6)}${String(i)}`,
      amount: i + 1,
    }));
    const heavy = Array.from({ length: SAVED_MEAL_ITEMS_MAX }, (_, i) =>
      snapshot(`${'Long food name '.repeat(12)}${String(i)}`, { portions }),
    );
    expect(JSON.stringify(heavy).length).toBeGreaterThan(MAX_RECORD_BYTES);
    expect(saveMealProblem(heavy)).toBe('tooLarge');
    expect(await saveMeal('Heavy', heavy, null)).toBeNull();

    expect(saveMealProblem([])).toBe('empty');
    expect(putMock).not.toHaveBeenCalled();
    expect(SAVE_MEAL_PROBLEM_TEXT.tooMany).toBe('A saved meal holds up to 30 items.');
  });
});
