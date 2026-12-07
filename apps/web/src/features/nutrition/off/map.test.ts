import { describe, expect, it } from 'vitest';
import {
  gtin14OfCode,
  mapOffNutrients,
  mapOffProduct,
  offCode,
  offKey,
  offLoggable,
  type OffProductData,
} from './map';

describe('offCode / offKey / gtin14OfCode', () => {
  it('drops exactly one leading zero of a GTIN-14', () => {
    expect(offCode('00011110869562')).toBe('0011110869562');
    expect(offCode('00012345678905')).toBe('0012345678905');
    expect(offCode('10012345678902')).toBe('10012345678902');
  });

  it('keys the cache by the GTIN-14', () => {
    expect(offKey('00011110869562')).toBe('off:00011110869562');
  });

  it('pads an 8-14 digit hit code and rejects anything else', () => {
    expect(gtin14OfCode('0011110869562')).toBe('00011110869562');
    expect(gtin14OfCode(4006381333931)).toBe('04006381333931');
    expect(gtin14OfCode('12345678')).toBe('00000012345678');
    expect(gtin14OfCode('1234567')).toBeNull();
    expect(gtin14OfCode('123456789012345')).toBeNull();
    expect(gtin14OfCode('12AB5678')).toBeNull();
    expect(gtin14OfCode(null)).toBeNull();
  });
});

describe('mapOffNutrients', () => {
  it('reads kcal and converts grams to milligrams', () => {
    const n = mapOffNutrients({
      'energy-kcal_100g': 250,
      proteins_100g: 5,
      sodium_100g: 0.4,
      sodium_unit: 'mg',
      potassium_100g: 0.35,
      cholesterol_100g: 0.02,
    });
    expect(n).toMatchObject({
      energyKcal: 250,
      proteinG: 5,
      sodiumMg: 400,
      potassiumMg: 350,
      cholesterolMg: 20,
    });
  });

  it('derives sodium from salt only when sodium is absent', () => {
    expect(mapOffNutrients({ 'energy-kcal_100g': 1, salt_100g: 1 })).toMatchObject({
      sodiumMg: 400,
    });
    expect(
      mapOffNutrients({ 'energy-kcal_100g': 1, salt_100g: 9, sodium_100g: 0.1 }),
    ).toMatchObject({
      sodiumMg: 100,
    });
  });

  it('falls back to kJ, then to 4P + 4C + 9F when all three macros are present', () => {
    expect(mapOffNutrients({ 'energy-kj_100g': 418.4 })).toMatchObject({ energyKcal: 100 });
    expect(
      mapOffNutrients({ proteins_100g: 10, carbohydrates_100g: 20, fat_100g: 5 }),
    ).toMatchObject({
      energyKcal: 165,
    });
  });

  it('drops the product when energy is unknown and a macro is missing', () => {
    expect(mapOffNutrients({ proteins_100g: 10, carbohydrates_100g: 20 })).toBeNull();
    expect(mapOffNutrients({})).toBeNull();
    expect(mapOffNutrients(null)).toBeNull();
  });

  it('leaves unreported nutrients absent and ignores negative or junk values', () => {
    const n = mapOffNutrients({
      'energy-kcal_100g': '120,5',
      fat_100g: -1,
      fiber_100g: 'lots',
      sugars_100g: '3.2',
    });
    expect(n).toEqual({ energyKcal: 120.5, sugarsG: 3.2 });
    expect(n).not.toHaveProperty('fatG');
    expect(n).not.toHaveProperty('sodiumMg');
  });
});

describe('mapOffProduct', () => {
  const base: OffProductData = {
    code: '0011110869562',
    product_name: '  Chewy   Granola Bar ',
    brands: 'Kroger, Other',
    nutriments: { 'energy-kcal_100g': 400 },
    serving_size: '1 bar (40 g)',
    serving_quantity: 40,
  };

  it('cleans the name, takes the first brand and the declared serving', () => {
    expect(mapOffProduct(base)).toMatchObject({
      name: 'Chewy Granola Bar',
      brand: 'Kroger',
      basis: 'g',
      servingSize: 40,
      servingUnit: 'g',
      household: '1 bar (40 g)',
    });
  });

  it('treats a liquid serving as millilitres', () => {
    expect(
      mapOffProduct({ ...base, serving_size: '250 ml', serving_quantity: '250' }),
    ).toMatchObject({
      basis: 'ml',
      servingSize: 250,
      servingUnit: 'ml',
      household: null,
    });
  });

  it('takes a comma-separated product-API brand string as before', () => {
    expect(mapOffProduct({ ...base, brands: 'Ferrero, Nutella' })?.brand).toBe('Ferrero');
    expect(mapOffProduct({ ...base, brands: ' , Second' })?.brand).toBe('Second');
    expect(mapOffProduct({ ...base, brands: '' })?.brand).toBeNull();
    expect(mapOffProduct({ ...base, brands: undefined })?.brand).toBeNull();
  });

  it('takes the first non-empty search-API brand tag and strips its language prefix, keeping its case', () => {
    expect(mapOffProduct({ ...base, brands: ['xx:Nordic'] })?.brand).toBe('Nordic');
    expect(mapOffProduct({ ...base, brands: ['xx:happy-happy'] })?.brand).toBe('happy-happy');
    expect(mapOffProduct({ ...base, brands: ['xx:Chef Kim', 'xx:Other'] })?.brand).toBe('Chef Kim');
    expect(mapOffProduct({ ...base, brands: ['', '  ', 'en:Mooville'] })?.brand).toBe('Mooville');
    expect(mapOffProduct({ ...base, brands: ['xx:', 'fr:Lu'] })?.brand).toBe('Lu');
    expect(mapOffProduct({ ...base, brands: ['Plain'] })?.brand).toBe('Plain');
    expect(mapOffProduct({ ...base, brands: [] })?.brand).toBeNull();
    expect(mapOffProduct({ ...base, brands: ['xx:'] })?.brand).toBeNull();
  });

  it('takes the basis from nutrition_data_per: 100ml with no serving_size is millilitres', () => {
    const noServing = { ...base, serving_size: undefined, serving_quantity: undefined };
    expect(mapOffProduct({ ...noServing, nutrition_data_per: '100ml' })).toMatchObject({
      basis: 'ml',
      servingSize: null,
      servingUnit: null,
    });
    expect(mapOffProduct({ ...noServing, nutrition_data_per: ' 100 ML ' })?.basis).toBe('ml');
  });

  it('keeps millilitres for 100ml with a household serving', () => {
    expect(
      mapOffProduct({
        ...base,
        nutrition_data_per: '100ml',
        serving_size: '1 glass',
        serving_quantity: 200,
      }),
    ).toMatchObject({ basis: 'ml', servingSize: 200, servingUnit: 'ml', household: '1 glass' });
  });

  it('keeps grams for 100g even when the serving text looks like a liquid', () => {
    expect(
      mapOffProduct({
        ...base,
        nutrition_data_per: '100g',
        serving_size: '1 portion (330 ml)',
        serving_quantity: 330,
      }),
    ).toMatchObject({ basis: 'g', servingSize: 330, servingUnit: 'g' });
  });

  it('falls back to the serving text when nutrition_data_per is missing or says serving', () => {
    const liquid = { ...base, serving_size: '250 ml', serving_quantity: 250 };
    expect(mapOffProduct(liquid)?.basis).toBe('ml');
    expect(mapOffProduct({ ...liquid, nutrition_data_per: null })?.basis).toBe('ml');
    expect(mapOffProduct({ ...liquid, nutrition_data_per: 'serving' })?.basis).toBe('ml');
    expect(mapOffProduct({ ...base, nutrition_data_per: 'serving' })?.basis).toBe('g');
  });

  it('ignores an implausible serving and returns null without a name or energy', () => {
    expect(mapOffProduct({ ...base, serving_quantity: 99999 })?.servingSize).toBeNull();
    expect(mapOffProduct({ ...base, product_name: '  ' })).toBeNull();
    expect(mapOffProduct({ ...base, nutriments: {} })).toBeNull();
  });
});

describe('offLoggable', () => {
  it('is an off-sourced food per 100 with a serving portion', () => {
    const food = mapOffProduct({
      code: '0011110869562',
      product_name: 'Bar',
      nutriments: { 'energy-kcal_100g': 400 },
      serving_size: '1 bar (40 g)',
      serving_quantity: 40,
    });
    if (food === null) throw new Error('expected a food');
    const loggable = offLoggable('00011110869562', food);
    expect(loggable).toMatchObject({
      foodKey: 'off:00011110869562',
      source: 'off',
      per: { amount: 100, unit: 'g' },
      gPerMl: null,
    });
    expect(loggable.portions).toEqual([
      { label: 'serving', amount: 40 },
      { label: '1 bar (40 g)', amount: 40 },
    ]);
  });
});
