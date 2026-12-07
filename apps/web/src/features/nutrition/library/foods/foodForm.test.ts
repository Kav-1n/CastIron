import { describe, expect, it } from 'vitest';
import { G_PER_ML_MAX, NutrientBasis, Portion, type CustomFood } from '@castiron/core/schema';
import { LIBRARY_COPY } from '../copy';
import {
  derivedEnergyKcal,
  draftFromFood,
  emptyDraft,
  errorKey,
  newRowKey,
  switchMode,
  validateFood,
  type FoodDraft,
  type FoodResult,
  type FormContext,
} from './foodForm';

const CTX: FormContext = { locale: 'en-US', energyUnit: 'kcal', numbersLight: false };
const LIGHT: FormContext = { ...CTX, numbersLight: true };
const DE: FormContext = { locale: 'de-DE', energyUnit: 'kcal', numbersLight: false };

/** The validated record's fields (loose objects type their keys as unknown, so read them through the schema). */
function fieldsOf(result: FoodResult): { portions: { label: string; amount: number }[] } {
  if (!result.fields) throw new Error('expected fields');
  return { portions: Portion.array().parse(result.fields['portions']) };
}

function perOf(result: FoodResult): NutrientBasis {
  if (!result.fields) throw new Error('expected fields');
  return NutrientBasis.parse(result.fields['per']);
}

function draft(overrides: Partial<FoodDraft> = {}): FoodDraft {
  return { ...emptyDraft(), name: 'Oat bar', mode: 'per100', ...overrides };
}

function stored(overrides: Partial<CustomFood> = {}): CustomFood {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    v: 1,
    fieldHlc: {},
    hlc: 'h1',
    deleted: false,
    updatedAt: 1,
    name: 'Granola',
    brand: 'Home',
    barcode: null,
    category: 'snacks',
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 450, proteinG: 10, alcoholG: 2 } },
    gPerMl: null,
    portions: [{ label: '1 cup', amount: 80 }],
    notes: '',
    archived: false,
    ...overrides,
  } as unknown as CustomFood;
}

describe('validateFood: label basis', () => {
  it('stores a 30 g serving of 120 kcal as 400 kcal per 100 g with the serving as portions[0]', () => {
    const result = validateFood(
      draft({ mode: 'serving', servingSize: '30', nutrients: { energy: '120', proteinG: '3' } }),
      CTX,
      null,
    );
    expect(result.errors).toEqual({});
    expect(result.fields?.per).toEqual({
      amount: 100,
      unit: 'g',
      nutrients: { energyKcal: 400, proteinG: 10 },
    });
    expect(result.fields?.portions).toEqual([{ label: 'serving', amount: 30 }]);
  });

  it('uses the household label for the serving portion', () => {
    const result = validateFood(
      draft({
        mode: 'serving',
        servingSize: '45',
        household: '1 scoop',
        nutrients: { energy: '90' },
      }),
      CTX,
      null,
    );
    expect(fieldsOf(result).portions[0]).toEqual({ label: '1 scoop', amount: 45 });
  });

  it('refuses a serving size of 0 or a blank one', () => {
    for (const servingSize of ['0', '', 'x']) {
      const result = validateFood(
        draft({ mode: 'serving', servingSize, nutrients: { energy: '90' } }),
        CTX,
        null,
      );
      expect(result.fields).toBeNull();
      expect(result.errors['servingSize']).toBe(LIBRARY_COPY.servingSizeInvalid);
    }
  });

  it('converts between modes without changing the food', () => {
    const per100 = draft({ nutrients: { energy: '400', proteinG: '10' } });
    const label = switchMode(per100, 'serving', CTX);
    expect(label.servingSize).toBe('100');
    expect(label.nutrients).toEqual({ energy: '400', proteinG: '10' });
    const sized = { ...label, servingSize: '30' };
    const back = switchMode(
      { ...sized, nutrients: { energy: '120', proteinG: '3' } },
      'per100',
      CTX,
    );
    expect(back.nutrients).toEqual({ energy: '400', proteinG: '10' });
    expect(switchMode(per100, 'per100', CTX)).toBe(per100);
  });
});

describe('validateFood: nutrients', () => {
  it('leaves blank optional nutrients absent and keeps a real 0', () => {
    const result = validateFood(
      draft({ nutrients: { energy: '100', proteinG: '0', fatG: '' } }),
      CTX,
      null,
    );
    expect(perOf(result).nutrients).toEqual({ energyKcal: 100, proteinG: 0 });
    expect(perOf(result).nutrients).not.toHaveProperty('fatG');
  });

  it('needs energy or at least one macro', () => {
    const none = validateFood(draft({ nutrients: { sodiumMg: '10' } }), CTX, null);
    expect(none.fields).toBeNull();
    expect(none.errors['energy']).toBe(LIBRARY_COPY.energyNeeded);
    const light = validateFood(draft({ nutrients: {} }), LIGHT, null);
    expect(light.errors['energy']).toBe(LIBRARY_COPY.energyNeededLight);
  });

  it('derives blank energy from 4P + 4C + 9F', () => {
    const result = validateFood(
      draft({ nutrients: { proteinG: '10', carbsG: '20', fatG: '5' } }),
      CTX,
      null,
    );
    expect(result.energyDerived).toBe(true);
    expect(perOf(result).nutrients['energyKcal']).toBe(4 * 10 + 4 * 20 + 9 * 5);
    expect(
      derivedEnergyKcal(draft({ nutrients: { proteinG: '10', carbsG: '20', fatG: '5' } }), CTX),
    ).toBe(165);
  });

  it('reads kJ as typed and stores kcal', () => {
    const result = validateFood(
      draft({ nutrients: { energy: '418.4' } }),
      { ...CTX, energyUnit: 'kj' },
      null,
    );
    expect(perOf(result).nutrients['energyKcal']).toBeCloseTo(100, 1);
  });

  it('refuses an unreadable number with the locale example and a mixed separator', () => {
    const result = validateFood(
      draft({ nutrients: { energy: '100', fatG: '1,234.5' } }),
      CTX,
      null,
    );
    expect(result.fields).toBeNull();
    expect(result.errors[errorKey.nutrient('fatG')]).toBe(LIBRARY_COPY.numberInvalid('1.5'));
    const de = validateFood(draft({ nutrients: { energy: '100', fatG: 'x' } }), DE, null);
    expect(de.errors[errorKey.nutrient('fatG')]).toBe(LIBRARY_COPY.numberInvalid('1,5'));
  });

  it('refuses a per-100 value above the sanity cap after scaling', () => {
    const result = validateFood(
      draft({ mode: 'serving', servingSize: '0.0001', nutrients: { energy: '100' } }),
      CTX,
      null,
    );
    expect(result.fields).toBeNull();
    expect(result.errors[errorKey.nutrient('energy')]).toBeDefined();
  });
});

describe('validateFood: density', () => {
  const food = (gPerMl: string, ctx: FormContext = CTX) =>
    validateFood(draft({ gPerMl, nutrients: { energy: '50' } }), ctx, null);

  it('accepts the limit and stores blank as null', () => {
    expect(G_PER_ML_MAX).toBe(5);
    expect(food('5').fields?.gPerMl).toBe(5);
    expect(food('1.03').fields?.gPerMl).toBe(1.03);
    expect(food('').fields?.gPerMl).toBeNull();
  });

  it('refuses 5.01, 0 and negative values inline', () => {
    for (const text of ['5.01', '0', '-1', 'abc']) {
      const result = food(text);
      expect(result.fields).toBeNull();
      expect(result.errors['gPerMl']).toBe(LIBRARY_COPY.densityInvalid);
    }
  });

  it('reads 1,03 in de-DE', () => {
    expect(food('1,03', DE).fields?.gPerMl).toBe(1.03);
  });

  it('is independent of the basis unit', () => {
    const ml = validateFood(
      draft({ unit: 'ml', gPerMl: '1.03', nutrients: { energy: '50' } }),
      CTX,
      null,
    );
    expect(perOf(ml).unit).toBe('ml');
    expect(ml.fields?.gPerMl).toBe(1.03);
  });
});

describe('validateFood: portions, names, barcode', () => {
  it('keeps unique portions up to 20 and refuses the 21st', () => {
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        key: newRowKey(),
        label: `Portion ${String(i)}`,
        amount: '10',
      }));
    expect(
      validateFood(draft({ portions: rows(20), nutrients: { energy: '1' } }), CTX, null).fields,
    ).not.toBeNull();
    const over = validateFood(draft({ portions: rows(21), nutrients: { energy: '1' } }), CTX, null);
    expect(over.fields).toBeNull();
    expect(over.errors['portions']).toBe(LIBRARY_COPY.portionsMax);
  });

  it('counts the label serving as one of the 20', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      key: newRowKey(),
      label: `P${String(i)}`,
      amount: '10',
    }));
    const result = validateFood(
      draft({ mode: 'serving', servingSize: '30', portions: rows, nutrients: { energy: '1' } }),
      CTX,
      null,
    );
    expect(result.errors['portions']).toBe(LIBRARY_COPY.portionsMax);
  });

  it('refuses a duplicate label (case-insensitive), a blank one and a zero amount', () => {
    const a = { key: 'a', label: '1 cup', amount: '80' };
    const b = { key: 'b', label: '1 CUP', amount: '90' };
    const dup = validateFood(draft({ portions: [a, b], nutrients: { energy: '1' } }), CTX, null);
    expect(dup.errors[errorKey.portionLabel('b')]).toBe(LIBRARY_COPY.portionDuplicate);
    const blank = validateFood(
      draft({ portions: [{ key: 'c', label: ' ', amount: '5' }], nutrients: { energy: '1' } }),
      CTX,
      null,
    );
    expect(blank.errors[errorKey.portionLabel('c')]).toBe(LIBRARY_COPY.portionInvalid);
    const zero = validateFood(
      draft({ portions: [{ key: 'd', label: 'x', amount: '0' }], nutrients: { energy: '1' } }),
      CTX,
      null,
    );
    expect(zero.errors[errorKey.portionAmount('d')]).toBe(LIBRARY_COPY.portionInvalid);
  });

  it('refuses a portion that repeats the label serving', () => {
    const result = validateFood(
      draft({
        mode: 'serving',
        servingSize: '30',
        household: '1 scoop',
        portions: [{ key: 'e', label: '1 Scoop', amount: '20' }],
        nutrients: { energy: '1' },
      }),
      CTX,
      null,
    );
    expect(result.errors[errorKey.portionLabel('e')]).toBe(LIBRARY_COPY.portionDuplicate);
  });

  it('requires a name of at most 200 characters and notes of at most 2,000', () => {
    expect(
      validateFood(draft({ name: '  ', nutrients: { energy: '1' } }), CTX, null).errors['name'],
    ).toBe(LIBRARY_COPY.nameRequired);
    expect(
      validateFood(draft({ name: 'x'.repeat(201), nutrients: { energy: '1' } }), CTX, null).errors[
        'name'
      ],
    ).toBe(LIBRARY_COPY.nameTooLong);
    expect(
      validateFood(draft({ notes: 'n'.repeat(2001), nutrients: { energy: '1' } }), CTX, null)
        .errors['notes'],
    ).toBe(LIBRARY_COPY.notesTooLong);
    expect(
      validateFood(
        draft({ name: 'x'.repeat(200), notes: 'n'.repeat(2000), nutrients: { energy: '1' } }),
        CTX,
        null,
      ).fields,
    ).not.toBeNull();
  });

  it('stores a validated barcode as a GTIN-14 and refuses a bad one', () => {
    const ok = validateFood(
      draft({ barcode: '4006381333931', nutrients: { energy: '1' } }),
      CTX,
      null,
    );
    expect(ok.fields?.barcode).toBe('04006381333931');
    const bad = validateFood(
      draft({ barcode: '4006381333932', nutrients: { energy: '1' } }),
      CTX,
      null,
    );
    expect(bad.errors['barcode']).toBe(LIBRARY_COPY.barcodeInvalid);
    expect(
      validateFood(draft({ barcode: '', nutrients: { energy: '1' } }), CTX, null).fields?.barcode,
    ).toBeNull();
  });
});

describe('editing a stored food', () => {
  it('shows the stored per-100 values and keeps unknown nutrients, category and archived', () => {
    const food = stored({ archived: true });
    const form = draftFromFood(food, CTX);
    expect(form.mode).toBe('per100');
    expect(form.nutrients['energy']).toBe('450');
    expect(form.portions.map((row) => row.label)).toEqual(['1 cup']);
    const result = validateFood(form, CTX, food);
    expect(result.errors).toEqual({});
    expect(result.fields?.category).toBe('snacks');
    expect(result.fields?.archived).toBe(true);
    expect(perOf(result).nutrients['alcoholG']).toBe(2);
  });

  it('keeps a stored label energy under Numbers-light until a macro is edited, then derives it', () => {
    const food = stored();
    const form = draftFromFood(food, LIGHT);
    expect(perOf(validateFood(form, LIGHT, food)).nutrients['energyKcal']).toBe(450);
    expect(
      perOf(
        validateFood({ ...form, nutrients: { ...form.nutrients, proteinG: '20' } }, LIGHT, food),
      ).nutrients['energyKcal'],
    ).toBe(450);
    const edited = validateFood(
      { ...form, nutrients: { ...form.nutrients, proteinG: '20' }, macrosEdited: true },
      LIGHT,
      food,
    );
    expect(edited.energyDerived).toBe(true);
    expect(perOf(edited).nutrients['energyKcal']).toBe(80);
  });

  it('shows energy in kJ when that is the unit', () => {
    const form = draftFromFood(stored(), { ...CTX, energyUnit: 'kj' });
    expect(Number(form.nutrients['energy'])).toBeCloseTo(1882.8, 0);
  });
});
