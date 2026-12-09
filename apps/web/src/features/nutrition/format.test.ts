import { describe, expect, it } from 'vitest';
import {
  amountSpoken,
  amountText,
  daySum,
  daySummary,
  energySpoken,
  entryEnergy,
  foodCount,
  isEnergyDerived,
  keepUnit,
  keepUnitsInText,
  macroLine,
  macroLineSpoken,
  missingText,
  splitUnitTokens,
  sumNutrient,
  sumText,
  summarize,
} from './format';
import { microLabel, microRows, microUnit, MICRO_KEYS, referencesFor } from './diary/micros';

const base = { portionLabel: null, source: 'usda' as const };

describe('nutrition/format amounts', () => {
  it('writes and speaks every unit', () => {
    expect(amountText({ ...base, qty: 180, unit: 'g' })).toBe('180 g');
    expect(amountText({ ...base, qty: 2, unit: 'floz' })).toBe('2 fl oz');
    expect(amountText({ ...base, qty: 1, unit: 'serving' })).toBe('1 serving');
    expect(amountText({ ...base, qty: 1.5, unit: 'serving' })).toBe('1.5 servings');
    expect(amountText({ ...base, qty: 1, unit: 'portion', portionLabel: '1 cup' })).toBe('1 cup');
    expect(amountText({ ...base, qty: 1, unit: 'portion', portionLabel: 'serving' })).toBe(
      '1 serving',
    );
    expect(amountText({ ...base, qty: 2, unit: 'portion', portionLabel: '1 cup' })).toBe(
      '2 × 1 cup',
    );
    expect(amountText({ ...base, qty: 2, unit: 'portion' })).toBe('2 × portion');
    expect(amountText({ ...base, qty: 1, unit: 'portion' })).toBe('1 portion');
    expect(amountText({ ...base, source: 'quick', qty: 1, unit: 'serving' })).toBe('');

    expect(amountSpoken({ ...base, qty: 1, unit: 'g' })).toBe('1 gram');
    expect(amountSpoken({ ...base, qty: 180, unit: 'g' })).toBe('180 grams');
    expect(amountSpoken({ ...base, qty: 3, unit: 'oz' })).toBe('3 ounces');
    expect(amountSpoken({ ...base, qty: 1, unit: 'ml' })).toBe('1 millilitre');
    expect(amountSpoken({ ...base, qty: 2, unit: 'floz' })).toBe('2 fluid ounces');
    expect(amountSpoken({ ...base, qty: 2, unit: 'serving' })).toBe('2 servings');
    expect(amountSpoken({ ...base, source: 'quick', qty: 1, unit: 'serving' })).toBe('');
  });
});

describe('nutrition/format energy', () => {
  const entry = { ...base, qty: 1, unit: 'serving' as const, totals: { energyKcal: 415 } };

  it('marks energy derived from macros in text and accessible name', () => {
    expect(entryEnergy(entry, 'kcal')).toEqual({
      text: '415 kcal',
      marker: null,
      label: '415 kilocalories',
    });
    const derived = { ...entry, flags: { energyDerived: true } };
    expect(isEnergyDerived(derived)).toBe(true);
    expect(entryEnergy(derived, 'kcal')).toEqual({
      text: '415 kcal',
      marker: 'from macros',
      label: '415 kilocalories, energy estimated from macros',
    });
    expect(entryEnergy({ ...entry, totals: {} }, 'kcal')).toBeNull();
    expect(energySpoken(415, 'kj')).toMatch(/kilojoules$/);
    expect(isEnergyDerived({ flags: undefined })).toBe(false);
  });
});

describe('nutrition/format sums', () => {
  const entries = [
    { totals: { energyKcal: 100, proteinG: 10 } },
    { totals: { energyKcal: 200 } },
    { totals: { energyKcal: 50, proteinG: 5, fiberG: 2 } },
  ];

  it('counts missing values instead of treating them as zero', () => {
    expect(sumNutrient(entries, 'proteinG')).toEqual({ sum: 15, known: 2, unknown: 1 });
    const sums = summarize(entries);
    expect(sums.energyKcal.sum).toBe(350);
    expect(sums.carbsG).toEqual({ sum: 0, known: 0, unknown: 3 });
    expect(sumText('carbsG', sums.carbsG, 'kcal')).toBe('—');
    expect(sumText('energyKcal', sums.energyKcal, 'kcal')).toBe('350 kcal');
    expect(sumText('proteinG', sums.proteinG, 'kcal')).toBe('15 g');
    expect(missingText(sums.proteinG)).toBe('Data incomplete (1 of 3 entries missing)');
    expect(missingText({ sum: 0, known: 0, unknown: 1 })).toBe(
      'Data incomplete (1 of 1 entry missing)',
    );
    expect(missingText(sums.energyKcal)).toBeNull();
  });

  it('counts NaN, negative and infinite amounts as missing, like the day totals do', () => {
    const odd = [
      { totals: { proteinG: Number.NaN } },
      { totals: { proteinG: -4 } },
      { totals: { proteinG: Number.POSITIVE_INFINITY } },
      { totals: { proteinG: 6 } },
    ];
    expect(sumNutrient(odd, 'proteinG')).toEqual({ sum: 6, known: 1, unknown: 3 });
  });

  it('reads day sums, treating an unrecorded or inherited key as missing from every entry', () => {
    const day = { entryCount: 3, nutrients: { proteinG: { sum: 15, known: 2, unknown: 1 } } };
    expect(daySum(day, 'proteinG')).toEqual({ sum: 15, known: 2, unknown: 1 });
    expect(daySum(day, 'carbsG')).toEqual({ sum: 0, known: 0, unknown: 3 });
    expect(daySum(day, 'toString')).toEqual({ sum: 0, known: 0, unknown: 3 });
    const summary = daySummary(day);
    expect(Object.keys(summary)).toEqual(['energyKcal', 'proteinG', 'carbsG', 'fatG', 'fiberG']);
    expect(summary.proteinG.sum).toBe(15);
    expect(summary.fiberG).toEqual({ sum: 0, known: 0, unknown: 3 });
  });

  it('writes macro lines without energy', () => {
    expect(macroLine({ proteinG: 26, carbsG: 37, fatG: 3 })).toBe('P 26 g · C 37 g · F 3 g');
    expect(macroLine({ proteinG: 26 })).toBe('P 26 g');
    expect(macroLineSpoken({ proteinG: 26, fatG: 3 })).toBe('Protein 26 grams, fat 3 grams');
    expect(foodCount(1)).toBe('1 food');
    expect(foodCount(3)).toBe('3 foods');
  });

  it('splits value+unit tokens for nowrap rendering and keeps string-only units non-breaking', () => {
    expect(splitUnitTokens(macroLine({ proteinG: 11, carbsG: 53, fatG: 5.5 }, true))).toEqual([
      { text: 'P 11 g', nowrap: true },
      { text: ' · ', nowrap: false },
      { text: 'C 53 g', nowrap: true },
      { text: ' · ', nowrap: false },
      { text: 'F 5.5 g', nowrap: true },
    ]);
    expect(splitUnitTokens('1,840 kcal · 148 g P · — C · 56 g F · 21 g fiber')).toEqual([
      { text: '1,840 kcal', nowrap: true },
      { text: ' · ', nowrap: false },
      { text: '148 g P', nowrap: true },
      { text: ' · ', nowrap: false },
      { text: '— C', nowrap: true },
      { text: ' · ', nowrap: false },
      { text: '56 g F', nowrap: true },
      { text: ' · ', nowrap: false },
      { text: '21 g fiber', nowrap: true },
    ]);
    expect(splitUnitTokens('80 g')).toEqual([{ text: '80 g', nowrap: true }]);
    expect(splitUnitTokens('2 fl oz')).toEqual([{ text: '2 fl oz', nowrap: true }]);
    expect(keepUnit('150 g')).toBe('150\u00a0g');
    expect(keepUnitsInText('average 462 kcal against 2,200 kcal')).toBe(
      'average 462\u00a0kcal against 2,200\u00a0kcal',
    );
  });
});

describe('nutrition/diary micros', () => {
  it('labels known and unknown keys with their unit', () => {
    expect(MICRO_KEYS.length).toBeGreaterThan(5);
    expect(microLabel('sodiumMg')).toBe('Sodium');
    expect(microLabel('newThingMg')).toBe('New thing');
    expect(microUnit('vitaminAMcgRae')).toBe('mcg');
    expect(microUnit('sodiumMg')).toBe('mg');
    expect(microUnit('fiberG')).toBe('g');
  });

  it('reports missing data, never zero, and references when the profile allows', () => {
    const rows = microRows(
      { entryCount: 2, nutrients: { sodiumMg: { sum: 400, known: 1, unknown: 1 } } },
      ['sodiumMg', 'ironMg'],
      { sodiumMg: { goal: 1500, upper: 2300 } },
    );
    expect(rows[0]).toMatchObject({
      text: '400 mg',
      missing: 'Data incomplete (1 of 2 entries missing)',
      reference: 'Daily reference 1,500 mg · Upper limit 2,300 mg',
    });
    // A key the day's sums don't have was missing from every entry.
    expect(rows[1]).toMatchObject({
      text: '—',
      missing: 'Data incomplete (2 of 2 entries missing)',
      reference: null,
    });
    expect(microRows({ entryCount: 0, nutrients: {} }, ['sodiumMg'], null)[0]?.missing).toBeNull();
  });

  it('gives no references without age and sex', () => {
    const profile = {
      birthYearMonth: null,
      equationSex: null,
      lifeStage: 'none',
    } as unknown as Parameters<typeof referencesFor>[0];
    expect(referencesFor(profile, '2026-12-06', 2000)).toBeNull();
    const adult = {
      ...profile,
      birthYearMonth: '1990-01',
      equationSex: 'female',
    } as typeof profile;
    const refs = referencesFor(adult, '2026-12-06', 2000);
    expect(refs).not.toBeNull();
  });
});
