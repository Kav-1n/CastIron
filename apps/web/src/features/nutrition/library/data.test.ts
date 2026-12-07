import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiaryEntry, NutritionSnapshot } from '@castiron/core/schema';
import { getRecord, put, putMany, type PutInput, type WriteOp } from '@/db';
import { pushToast } from '@/ui/Toast';
import { entryInput } from '../data';
import {
  archiveItem,
  logMealNow,
  saveFoodFixingEntry,
  saveItem,
  saveRecipeAndLog,
  unarchiveItem,
} from './data';

vi.mock('@/db', () => ({
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve([])),
  getRecord: vi.fn(() => Promise.resolve(undefined)),
  isReadOnlyRecord: (_table: string, record: { readonly v?: number }) => (record.v ?? 1) > 1,
}));

vi.mock('@/ui/Toast', () => ({
  DEFAULT_UNDO_DURATION_MS: 6000,
  pushToast: vi.fn(),
}));

const putMock = vi.mocked(put);
const putManyMock = vi.mocked(putMany);
const getRecordMock = vi.mocked(getRecord);
const toastMock = vi.mocked(pushToast);

const FOOD_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';

function food(overrides: Record<string, unknown> = {}): PutInput<'customFoods'> {
  return {
    id: FOOD_ID,
    name: 'My granola',
    brand: null,
    barcode: null,
    category: '',
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 200, proteinG: 10 } },
    gPerMl: null,
    portions: [],
    notes: '',
    archived: false,
    ...overrides,
  };
}

function snapshot(name: string, extra: Partial<NutritionSnapshot> = {}): NutritionSnapshot {
  return {
    foodKey: 'off:123',
    source: 'off',
    name,
    brand: 'Maker',
    qty: 50,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 900, proteinG: 1 } },
    resolvedQty: 50,
    portions: [],
    totals: { energyKcal: 450, proteinG: 0.5 },
    ...extra,
  };
}

function storedEntry(overrides: Record<string, unknown> = {}): DiaryEntry {
  const input = entryInput(
    snapshot('Label oops'),
    {
      day: '2026-12-05',
      sectionId: null,
      loggedAt: 1_000,
      flags: { checkLabel: true, estimated: true },
    },
    ENTRY_ID,
  );
  return { ...input, v: 1, hlc: 'h', fieldHlc: {}, deleted: false, updatedAt: 1, ...overrides };
}

const lastToast = () => toastMock.mock.calls.at(-1)?.[0];
const lastOps = (): readonly WriteOp[] => putManyMock.mock.calls.at(-1)?.[0] ?? [];

async function pressUndo(): Promise<void> {
  await lastToast()?.action?.onAction();
  await Promise.resolve();
}

beforeEach(() => {
  putMock.mockReset().mockImplementation(() => Promise.resolve(undefined as never));
  putManyMock.mockReset().mockImplementation(() => Promise.resolve([]));
  getRecordMock.mockReset().mockImplementation(() => Promise.resolve(undefined));
  toastMock.mockClear();
});

describe('saveItem, archiveItem, unarchiveItem', () => {
  it('writes once and reports a failure with an error toast', async () => {
    expect(await saveItem('customFoods', food())).toBe(true);
    expect(putMock).toHaveBeenCalledTimes(1);
    putMock.mockRejectedValueOnce(new Error('disk'));
    expect(await saveItem('customFoods', food())).toBe(false);
    expect(lastToast()?.variant).toBe('error');
  });

  it('archives with one Undo that puts the previous fields back', async () => {
    const record = { ...food(), v: 1, hlc: 'h', fieldHlc: {}, deleted: false, updatedAt: 1 };
    expect(await archiveItem('customFoods', record, 'Archived My granola')).toBe(true);
    expect(putMock.mock.calls[0]?.[1]).toMatchObject({ id: FOOD_ID, archived: true });
    expect(putMock.mock.calls[0]?.[1]).not.toHaveProperty('hlc');
    expect(lastToast()).toMatchObject({ variant: 'undo', durationMs: 6000 });
    await pressUndo();
    expect(putMock.mock.calls[1]?.[1]).toMatchObject({ id: FOOD_ID, archived: false });
  });

  it('shows no toast when the archive write fails', async () => {
    putMock.mockRejectedValueOnce(new Error('disk'));
    expect(await archiveItem('recipes', { id: FOOD_ID }, 'Archived')).toBe(false);
    expect(lastToast()?.variant).toBe('error');
  });

  it('restores an archived record', async () => {
    const archived = { id: FOOD_ID, archived: true };
    expect(await unarchiveItem('savedMeals', archived, 'Restored')).toBe(true);
    expect(putMock.mock.calls[0]?.[1]).toMatchObject({ archived: false });
    expect(lastToast()).toMatchObject({ message: 'Restored', variant: 'success' });
  });
});

describe('saveFoodFixingEntry', () => {
  it('writes the food and the re-pointed entry in ONE putMany, and one Undo restores both', async () => {
    const entry = storedEntry();
    getRecordMock.mockResolvedValueOnce(entry);
    expect(await saveFoodFixingEntry(food(), ENTRY_ID)).toBe(true);
    expect(putManyMock).toHaveBeenCalledTimes(1);
    const ops = lastOps();
    expect(ops).toHaveLength(2);
    expect(ops[0]).toMatchObject({ op: 'put', table: 'customFoods' });
    const written = (ops[1] as { record: Record<string, unknown> }).record;
    expect(ops[1]).toMatchObject({ op: 'put', table: 'diaryEntries' });
    expect(written).toMatchObject({
      id: ENTRY_ID,
      foodKey: `custom:${FOOD_ID}`,
      source: 'custom',
      name: 'My granola',
      qty: 50,
      unit: 'g',
      day: '2026-12-05',
    });
    expect(written['totals']).toEqual({ energyKcal: 100, proteinG: 5 });
    expect(written['flags']).toEqual({ checkLabel: false, estimated: true });

    await pressUndo();
    expect(putManyMock).toHaveBeenCalledTimes(2);
    const undo = lastOps();
    expect(undo[0]).toEqual({ op: 'remove', table: 'customFoods', id: FOOD_ID });
    expect(undo[1]).toMatchObject({ op: 'put', table: 'diaryEntries' });
    const restored = (undo[1] as { record: Record<string, unknown> }).record;
    expect(restored['foodKey']).toBe('off:123');
    expect(restored['flags']).toEqual({ checkLabel: true, estimated: true });
    expect(restored['totals']).toEqual({ energyKcal: 450, proteinG: 0.5 });
  });

  it('saves the food alone when the entry is missing or the lookup fails', async () => {
    expect(await saveFoodFixingEntry(food(), ENTRY_ID)).toBe(true);
    expect(lastOps()).toHaveLength(1);
    getRecordMock.mockRejectedValueOnce(new Error('closed'));
    expect(await saveFoodFixingEntry(food(), ENTRY_ID)).toBe(true);
    expect(lastOps()).toHaveLength(1);
    expect(await saveFoodFixingEntry(food(), null)).toBe(true);
    expect(getRecordMock).toHaveBeenCalledTimes(2);
    await pressUndo();
    expect(lastOps()).toEqual([{ op: 'remove', table: 'customFoods', id: FOOD_ID }]);
  });

  it('leaves a read-only (newer-version) entry untouched', async () => {
    getRecordMock.mockResolvedValueOnce(storedEntry({ v: 2 }));
    expect(await saveFoodFixingEntry(food(), ENTRY_ID)).toBe(true);
    expect(lastOps()).toHaveLength(1);
  });

  it('keeps the entry on its own amount when the food cannot log that unit', async () => {
    getRecordMock.mockResolvedValueOnce(storedEntry({ unit: 'ml', qty: 100, resolvedQty: 50 }));
    expect(await saveFoodFixingEntry(food(), ENTRY_ID)).toBe(true);
    const written = (lastOps()[1] as { record: Record<string, unknown> }).record;
    expect(written['unit']).toBe('g');
    expect(written['qty']).toBe(50);
  });

  it('writes nothing and reports an error when the write fails', async () => {
    putManyMock.mockRejectedValueOnce(new Error('disk'));
    expect(await saveFoodFixingEntry(food(), null)).toBe(false);
    expect(lastToast()?.variant).toBe('error');
  });
});

describe('logMealNow', () => {
  const items = [snapshot('Eggs'), snapshot('Toast')];

  it('writes every item in one putMany sharing one group, with one Undo', async () => {
    const ids = await logMealNow(
      { name: 'Usual breakfast', items },
      { day: '2026-12-05', sectionId: 'b', loggedAt: 5 },
    );
    expect(putManyMock).toHaveBeenCalledTimes(1);
    expect(ids).toHaveLength(2);
    const records = lastOps().map((op) => (op as { record: Record<string, unknown> }).record);
    const groups = records.map((record) => record['group'] as { id: string; label: string });
    expect(groups[0]?.label).toBe('Usual breakfast');
    expect(groups[0]?.id).toBe(groups[1]?.id);
    expect(records.map((record) => record['sectionId'])).toEqual(['b', 'b']);
    expect(lastToast()).toMatchObject({ message: 'Logged Usual breakfast', variant: 'undo' });
    await pressUndo();
    expect(lastOps()).toEqual(ids?.map((id) => ({ op: 'remove', table: 'diaryEntries', id })));
  });

  it('uses a fresh group id each time', async () => {
    await logMealNow({ name: 'Lunch', items }, { day: '2026-12-05', sectionId: null, loggedAt: 5 });
    const first = lastOps().map(
      (op) => (op as { record: { group: { id: string } } }).record.group.id,
    )[0];
    await logMealNow({ name: 'Lunch', items }, { day: '2026-12-05', sectionId: null, loggedAt: 6 });
    const second = lastOps().map(
      (op) => (op as { record: { group: { id: string } } }).record.group.id,
    )[0];
    expect(first).not.toBe(second);
  });

  it('returns null and shows an error when the write fails; an empty meal writes nothing', async () => {
    putManyMock.mockRejectedValueOnce(new Error('disk'));
    expect(
      await logMealNow(
        { name: 'Lunch', items },
        { day: '2026-12-05', sectionId: null, loggedAt: 5 },
      ),
    ).toBeNull();
    expect(lastToast()?.variant).toBe('error');
    putManyMock.mockClear();
    expect(
      await logMealNow(
        { name: 'Empty', items: [] },
        { day: '2026-12-05', sectionId: null, loggedAt: 5 },
      ),
    ).toEqual([]);
    expect(putManyMock).not.toHaveBeenCalled();
  });
});

describe('saveRecipeAndLog', () => {
  const recipe = {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'Stew',
    servings: 2,
    cookedWeightG: null,
    ingredients: [{ ...snapshot('Beef'), id: '55555555-5555-4555-8555-555555555555' }],
    notes: '',
    archived: false,
  } as unknown as PutInput<'recipes'>;
  const placement = { day: '2026-12-05' as const, sectionId: null, loggedAt: 9 };

  it('writes the recipe and one serving entry in one putMany; Undo removes a new recipe and the entry', async () => {
    expect(await saveRecipeAndLog(recipe, null, placement, 'your diary')).toBe(true);
    const ops = lastOps();
    expect(ops).toHaveLength(2);
    expect(ops[0]).toMatchObject({ table: 'recipes' });
    expect(ops[1]).toMatchObject({ table: 'diaryEntries' });
    const entry = (ops[1] as { record: Record<string, unknown> }).record;
    expect(entry['foodKey']).toBe(`recipe:${recipe.id}`);
    await pressUndo();
    const undo = lastOps();
    expect(undo[0]).toMatchObject({ op: 'remove', table: 'diaryEntries' });
    expect(undo[1]).toEqual({ op: 'remove', table: 'recipes', id: recipe.id });
  });

  it('puts the previous recipe back on Undo when editing', async () => {
    const previous = { ...recipe, name: 'Old stew' } as PutInput<'recipes'>;
    await saveRecipeAndLog(recipe, previous, placement, 'Dinner');
    await pressUndo();
    expect(lastOps()[1]).toMatchObject({
      op: 'put',
      table: 'recipes',
      record: { name: 'Old stew' },
    });
  });
});
