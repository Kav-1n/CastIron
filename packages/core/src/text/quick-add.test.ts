import { expect, it } from 'vitest';
import fc from 'fast-check';
import { parseQuickAdd } from './index.ts';

it('[NU-4] parses energy, preserves blank macros and accepts a label', () => {
  expect(parseQuickAdd('450')).toEqual({
    ok: true,
    label: '',
    totals: { energyKcal: 450 },
    energy: { value: 450, unit: 'kcal' },
  });
  expect(parseQuickAdd(' 450 kcal 30p 40c 15f : lunch ')).toMatchObject({
    ok: true,
    label: 'lunch',
    totals: { energyKcal: 450, proteinG: 30, carbsG: 40, fatG: 15 },
  });
  const converted = parseQuickAdd('418.4 kJ 0f Meal');
  expect(converted).toMatchObject({ ok: true, label: 'Meal', totals: { fatG: 0 } });
  if (converted.ok) expect(converted.totals.energyKcal).toBeCloseTo(100, 12);
  expect(parseQuickAdd('418.4 kJ: 2p breakfast')).toMatchObject({
    ok: true,
    label: '2p breakfast',
  });
  expect(parseQuickAdd('300 vanilla coffee')).toMatchObject({ ok: true, label: 'vanilla coffee' });
});

it('[NU-4] returns typed parse errors and handles arbitrary Unicode', () => {
  expect(parseQuickAdd('lunch')).toEqual({ ok: false, error: 'missingEnergy' });
  expect(parseQuickAdd('-450')).toEqual({ ok: false, error: 'invalidAmount' });
  expect(parseQuickAdd('450 -1p')).toEqual({ ok: false, error: 'invalidAmount' });
  expect(parseQuickAdd('450 1p 2P')).toEqual({ ok: false, error: 'duplicateMacro' });
  expect(parseQuickAdd('450 ' + 'a'.repeat(201))).toEqual({ ok: false, error: 'labelTooLong' });
  fc.assert(
    fc.property(fc.string(), (value) => {
      const result = parseQuickAdd(value);
      if (result.ok) expect(Object.values(result.totals).every(Number.isFinite)).toBe(true);
    }),
  );
});

it('[NU-4] accepts food-calorie aliases and comma amounts and warns for macros with zero energy', () => {
  expect(parseQuickAdd('450 Cal')).toMatchObject({
    ok: true,
    label: '',
    energy: { value: 450, unit: 'kcal' },
  });
  expect(parseQuickAdd('450 cal')).toMatchObject({ ok: true, label: '' });
  expect(parseQuickAdd('1,200 kcal 12,5 g protein')).toMatchObject({
    ok: true,
    totals: { energyKcal: 1200, proteinG: 12.5 },
  });
  expect(parseQuickAdd('12,5 g protein')).toMatchObject({
    ok: true,
    energy: { value: 12.5, unit: 'kcal' },
  });
  expect(parseQuickAdd('0 kcal 30p')).toMatchObject({ ok: true, warning: 'zeroEnergyWithMacros' });
});
