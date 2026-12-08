import { describe, expect, it } from 'vitest';
import { PORTIONS_MAX } from '@castiron/core/schema';
import { draftFromPrefill, fillEmpty, readPrefill, type Prefill } from './prefill';
import { emptyDraft, type FormContext } from './foodForm';

const CTX: FormContext = { locale: 'en-US', energyUnit: 'kcal', numbersLight: false };

function must(value: unknown): Prefill {
  const read = readPrefill(value);
  if (!read) throw new Error('expected a prefill');
  return read;
}

describe('readPrefill', () => {
  it.each([undefined, null, 'text', 7, [], [{ name: 'x' }], {}, { name: '   ' }, { per: 'oops' }])(
    'ignores %j',
    (value) => {
      expect(readPrefill(value)).toBeNull();
    },
  );

  it('keeps a complete, valid prefill', () => {
    const read = readPrefill({
      name: '  Oat bar ',
      brand: 'Maker',
      barcode: '5000112637922',
      per: { amount: 50, unit: 'g', nutrients: { energyKcal: 200, proteinG: 5 } },
      portions: [{ label: '1 bar', amount: 50 }],
      gPerMl: 1.03,
    });
    expect(read).toMatchObject({
      name: 'Oat bar',
      brand: 'Maker',
      barcode: '05000112637922',
      per: { amount: 50, unit: 'g', nutrients: { energyKcal: 200, proteinG: 5 } },
      portions: [{ label: '1 bar', amount: 50 }],
      gPerMl: 1.03,
    });
  });

  it('drops values that do not fit instead of trusting them', () => {
    const read = readPrefill({
      name: 'Soup',
      barcode: '123',
      per: { amount: 0, unit: 'g', nutrients: { energyKcal: 10 } },
      portions: [
        { label: '', amount: 5 },
        { label: 'ok', amount: -1 },
        { label: 'fine', amount: 30 },
        'junk',
      ],
      gPerMl: -2,
    });
    expect(read).not.toBeNull();
    expect(read?.barcode).toBeNull();
    expect(read?.per).toBeNull();
    expect(read?.gPerMl).toBeNull();
    expect(read?.portions).toEqual([{ label: 'fine', amount: 30 }]);
  });

  it('drops negative, non-finite and absurd nutrient values', () => {
    const read = readPrefill({
      name: 'Soup',
      per: {
        amount: 100,
        unit: 'ml',
        nutrients: { energyKcal: 40, proteinG: -3, fatG: Number.NaN, carbsG: 1e12, fiberG: 'x' },
      },
    });
    expect(read?.per?.nutrients).toEqual({ energyKcal: 40 });
  });

  it('caps the portions list', () => {
    const portions = Array.from({ length: PORTIONS_MAX + 5 }, (_, i) => ({
      label: `p${String(i)}`,
      amount: 1,
    }));
    expect(readPrefill({ name: 'x', portions })?.portions).toHaveLength(PORTIONS_MAX);
  });
});

describe('draftFromPrefill', () => {
  it('scales the values to per 100 and keeps the unit', () => {
    const prefill = must({
      name: 'Juice',
      per: { amount: 250, unit: 'ml', nutrients: { energyKcal: 100, carbsG: 25 } },
      gPerMl: 1.04,
    });
    const draft = draftFromPrefill(prefill, CTX);
    expect(draft.mode).toBe('per100');
    expect(draft.unit).toBe('ml');
    expect(draft.nutrients.energy).toBe('40');
    expect(draft.nutrients['carbsG']).toBe('10');
    expect(draft.gPerMl).toBe('1.04');
  });

  it('shows the energy in kJ when the person uses kJ', () => {
    const prefill = must({
      name: 'x',
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 100 } },
    });
    const draft = draftFromPrefill(prefill, { ...CTX, energyUnit: 'kj' });
    expect(Number(draft.nutrients.energy)).toBeCloseTo(418.4, 0);
  });

  it('has no values when the prefill has none', () => {
    const draft = draftFromPrefill(must({ name: 'Plain' }), CTX);
    expect(draft.name).toBe('Plain');
    expect(draft.nutrients).toEqual({});
  });
});

describe('fillEmpty', () => {
  it('fills only empty fields from the link', () => {
    const filled = fillEmpty(emptyDraft(), { name: 'Bread', barcode: '5000112637922' });
    expect(filled.name).toBe('Bread');
    expect(filled.barcode).not.toBe('');
  });

  it('never overwrites what a prefill already set', () => {
    const base = draftFromPrefill(must({ name: 'Mine', barcode: '5000112637922' }), CTX);
    const filled = fillEmpty(base, { name: 'Other', barcode: '4006381333931' });
    expect(filled.name).toBe('Mine');
    expect(filled.barcode).toBe(base.barcode);
  });

  it('ignores a link barcode that is not valid', () => {
    expect(fillEmpty(emptyDraft(), { barcode: '12' }).barcode).toBe('');
  });
});
