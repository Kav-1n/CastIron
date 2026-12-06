import { expect, it } from 'vitest';
import { quickAddEntry, type QuickAddInput } from './index.ts';

const empty: QuickAddInput = { energy: null, proteinG: null, carbsG: null, fatG: null, label: '' };

it('[NU-4] builds form entries and derives energy when only macros are given', () => {
  expect(
    quickAddEntry({ ...empty, proteinG: 30, carbsG: 40, fatG: 15, label: '  Cafe\u0301 lunch  ' }),
  ).toEqual({
    ok: true,
    label: 'Café lunch',
    totals: { energyKcal: 415, proteinG: 30, carbsG: 40, fatG: 15 },
    energy: { value: 415, unit: 'kcal', derived: true },
    warnings: [],
  });
  expect(quickAddEntry({ ...empty, proteinG: 30 })).toMatchObject({
    totals: { energyKcal: 120, proteinG: 30 },
  });
  expect(quickAddEntry({ ...empty, proteinG: 0 })).toMatchObject({
    totals: { energyKcal: 0, proteinG: 0 },
  });
});

it('[NU-4] preserves entered energy and flags only macros that exceed it', () => {
  const kj = quickAddEntry({ ...empty, energy: { value: 418.4, unit: 'kj' }, proteinG: 5 });
  if (!kj.ok) throw new Error('Expected a quick entry');
  expect(kj.energy).toEqual({ value: 418.4, unit: 'kj', derived: false });
  expect(kj.totals.energyKcal).toBeCloseTo(100);
  expect(kj.warnings).toEqual([]);
  expect(
    quickAddEntry({ ...empty, energy: { value: 0, unit: 'kcal' }, proteinG: 30 }),
  ).toMatchObject({
    warnings: ['zeroEnergyWithMacros', 'macrosExceedEnergy'],
  });
  expect(
    quickAddEntry({ ...empty, energy: { value: 96, unit: 'kcal' }, proteinG: 30 }),
  ).toMatchObject({ warnings: [] });
  expect(
    quickAddEntry({ ...empty, energy: { value: 95, unit: 'kcal' }, proteinG: 30 }),
  ).toMatchObject({ warnings: ['macrosExceedEnergy'] });
  expect(
    quickAddEntry({ ...empty, energy: { value: 0, unit: 'kcal' }, proteinG: 0 }),
  ).toMatchObject({ warnings: [] });
});

it('[NU-4] rejects empty, non-finite, negative and overlong form values', () => {
  expect(quickAddEntry(empty)).toEqual({ ok: false, error: 'noValue' });
  for (const proteinG of [-1, NaN, Infinity, Number.MAX_VALUE]) {
    expect(quickAddEntry({ ...empty, proteinG })).toEqual({ ok: false, error: 'invalidAmount' });
  }
  expect(quickAddEntry({ ...empty, energy: { value: -12, unit: 'kj' } })).toEqual({
    ok: false,
    error: 'invalidAmount',
  });
  expect(quickAddEntry({ ...empty, proteinG: 30, label: 'x'.repeat(201) })).toEqual({
    ok: false,
    error: 'labelTooLong',
  });
});
