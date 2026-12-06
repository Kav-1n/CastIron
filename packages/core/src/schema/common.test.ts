import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { z } from './zod.ts';
import {
  ANCHORS,
  DISTANCE_UNITS,
  Day,
  EQUIPMENT,
  EXERCISE_ID_RE,
  EpochMs,
  ExerciseId,
  FOOD_KEY_PREFIX,
  FOOD_SOURCES,
  FoodKey,
  type FoodSource,
  Hlc,
  LENGTH_UNITS,
  LOAD_TYPES,
  MASS_UNITS,
  MAX_RECORD_BYTES,
  MOVEMENT_PATTERNS,
  MUSCLES,
  Muscle,
  NAME_MAX,
  NOTE_MAX,
  NUTRIENT_KEYS,
  NUTRIENT_KEY_RE,
  NUTRIENT_UNITS,
  Name,
  Note,
  NutrientBasis,
  Nutrients,
  NutritionSnapshot,
  PORTIONS_MAX,
  Portion,
  REST_CLASSES,
  REST_DEFAULTS_SEC,
  SINGLETON_IDS,
  TRACKING_MODES,
  Uuid,
  VOLUME_UNITS,
  addDays,
  checkNutritionSnapshot,
  diffDays,
  isDay,
  measure,
  normalizeText,
  nutritionSnapshotShape,
  toCm,
  toKg,
  toMeters,
  toMl,
  weekdayOf,
} from './index.ts';

const U1 = '3f2b8c1e-5d4a-4b6c-9e8f-0a1b2c3d4e5f';
const U2 = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

const pad = (n: number, width: number): string => String(n).padStart(width, '0');
const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Independent Gregorian oracle for month lengths. */
const monthLength = (y: number, m: number): number =>
  m === 2 && isLeap(y) ? 29 : (MONTH_DAYS[m - 1] ?? 0);

/** Real calendar days in 1950–2950, so ±10,000-day moves stay inside 1900–2999. */
const dayArb = fc
  .record({
    y: fc.integer({ min: 1950, max: 2950 }),
    m: fc.integer({ min: 1, max: 12 }),
    d: fc.integer({ min: 1, max: 31 }),
  })
  .map(({ y, m, d }) => `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`)
  .filter(isDay);

describe('Uuid', () => {
  it('accepts lowercase v4 ids and the singleton ids', () => {
    expect(Uuid.safeParse(U1).success).toBe(true);
    expect(Uuid.safeParse(SINGLETON_IDS.settings).success).toBe(true);
    expect(Uuid.safeParse(SINGLETON_IDS.targets).success).toBe(true);
    expect(SINGLETON_IDS.settings).not.toBe(SINGLETON_IDS.targets);
  });

  it('accepts every generated v4 id', () => {
    fc.assert(
      fc.property(fc.uuid({ version: 4 }), (id) => {
        expect(Uuid.safeParse(id).success).toBe(true);
      }),
    );
  });

  it.each([
    ['uppercase', U1.toUpperCase()],
    ['version 1', '6ba7b810-9dad-11d1-80b4-00c04fd430c8'],
    ['version 7', '01890a5d-ac96-774b-bcce-b302099a8057'],
    ['wrong variant', '3f2b8c1e-5d4a-4b6c-ce8f-0a1b2c3d4e5f'],
    ['no dashes', U1.replaceAll('-', '')],
    ['braces', `{${U1}}`],
    ['trailing newline', `${U1}\n`],
    ['empty', ''],
  ])('rejects %s', (_label, value) => {
    expect(Uuid.safeParse(value).success).toBe(false);
  });
});

describe('Day and isDay', () => {
  it.each([
    '2026-12-06',
    '2024-02-29',
    '2000-02-29',
    '1900-01-01',
    '2999-12-31',
    '2026-01-31',
    '2026-04-30',
  ])('accepts %s', (value) => {
    expect(isDay(value)).toBe(true);
    expect(Day.safeParse(value).success).toBe(true);
  });

  it.each([
    '2023-02-29',
    '2100-02-29',
    '1900-02-29',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-01-00',
    '1899-12-31',
    '3000-01-01',
    '2026-1-01',
    '26-12-06',
    '2026/12/06',
    '2026-12-06T00:00',
    ' 2026-12-06',
    '2026-12-06\n',
    '',
  ])('rejects %j', (value) => {
    expect(isDay(value)).toBe(false);
    expect(Day.safeParse(value).success).toBe(false);
  });

  it('matches the Gregorian calendar for every year, month and day number', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1900, max: 2999 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 31 }),
        (y, m, d) => {
          const value = `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
          expect(isDay(value)).toBe(d <= monthLength(y, m));
        },
      ),
    );
  });
});

describe('calendar math', () => {
  it('moves across month, year and leap-day boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2023-02-28', 1)).toBe('2023-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-06', 0)).toBe('2026-12-06');
    expect(addDays('2026-12-06', 365)).toBe('2027-12-06');
    expect(addDays('1900-01-01', 0)).toBe('1900-01-01');
    expect(addDays('2999-12-30', 1)).toBe('2999-12-31');
  });

  it('counts days between dates', () => {
    expect(diffDays('2026-12-06', '2026-12-13')).toBe(7);
    expect(diffDays('2026-12-13', '2026-12-06')).toBe(-7);
    expect(diffDays('2024-01-01', '2025-01-01')).toBe(366);
    expect(diffDays('2025-01-01', '2026-01-01')).toBe(365);
    expect(diffDays('2026-12-06', '2026-12-06')).toBe(0);
  });

  it('knows the weekday (0 = Sunday)', () => {
    expect(weekdayOf('2026-12-06')).toBe(0);
    expect(weekdayOf('2026-12-12')).toBe(6);
    expect(weekdayOf('2000-01-01')).toBe(6);
    expect(weekdayOf('1900-01-01')).toBe(1);
  });

  it('throws RangeError on bad input or results outside 1900–2999', () => {
    expect(() => addDays('2026-12-06', 1.5)).toThrow(RangeError);
    expect(() => addDays('2026-12-06', Number.NaN)).toThrow(RangeError);
    expect(() => addDays('2026-12-06', Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => addDays('2026-12-06', Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
    expect(() => addDays('2999-12-31', 1)).toThrow(RangeError);
    expect(() => addDays('1900-01-01', -1)).toThrow(RangeError);
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
    expect(() => diffDays('2026-12-06', 'tomorrow')).toThrow(RangeError);
    expect(() => weekdayOf('2026-02-30')).toThrow(RangeError);
  });

  it('round-trips addDays through diffDays', () => {
    fc.assert(
      fc.property(dayArb, fc.integer({ min: -10_000, max: 10_000 }), (day, n) => {
        const moved = addDays(day, n);
        expect(isDay(moved)).toBe(true);
        expect(diffDays(day, moved)).toBe(n);
        expect(addDays(moved, -n)).toBe(day);
      }),
    );
  });

  it('composes moves and keeps string order equal to calendar order', () => {
    fc.assert(
      fc.property(
        dayArb,
        fc.integer({ min: -5000, max: 5000 }),
        fc.integer({ min: -5000, max: 5000 }),
        (day, a, b) => {
          expect(addDays(addDays(day, a), b)).toBe(addDays(day, a + b));
          const later = addDays(day, a);
          expect(Math.sign(diffDays(day, later))).toBe(Number(later > day) - Number(later < day));
        },
      ),
    );
  });

  it('advances the weekday with the date', () => {
    fc.assert(
      fc.property(dayArb, fc.integer({ min: -10_000, max: 10_000 }), (day, n) => {
        expect(weekdayOf(addDays(day, n))).toBe((((weekdayOf(day) + n) % 7) + 7) % 7);
      }),
    );
  });
});

describe('EpochMs', () => {
  it.each([0, 1_765_000_000_000, Number.MAX_SAFE_INTEGER])('accepts %d', (value) => {
    expect(EpochMs.safeParse(value).success).toBe(true);
  });

  it.each([
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '1765000000000',
    null,
  ])('rejects %j', (value) => {
    expect(EpochMs.safeParse(value).success).toBe(false);
  });
});

describe('text', () => {
  it('limits names and notes without transforming them', () => {
    expect(Name.safeParse('').success).toBe(true);
    expect(Name.safeParse('a'.repeat(NAME_MAX)).success).toBe(true);
    expect(Name.safeParse('a'.repeat(NAME_MAX + 1)).success).toBe(false);
    expect(Note.safeParse('a'.repeat(NOTE_MAX)).success).toBe(true);
    expect(Note.safeParse('a'.repeat(NOTE_MAX + 1)).success).toBe(false);
    expect(Name.parse('  Oats  ')).toBe('  Oats  ');
  });

  it('normalizes to NFC and trims', () => {
    expect(normalizeText('  Cafe\u0301 ')).toBe('Caf\u00e9');
    expect(normalizeText('\tGreek yogurt\n')).toBe('Greek yogurt');
    expect(normalizeText('\u00a0\u2003Tofu\u3000')).toBe('Tofu');
    expect(normalizeText('')).toBe('');
  });

  it('is idempotent', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (text) => {
        const once = normalizeText(text);
        expect(normalizeText(once)).toBe(once);
      }),
    );
  });
});

describe('Hlc and size limits', () => {
  it('accepts well-formed clocks', () => {
    expect(Hlc.safeParse('1765000000000-0000-0123456789abcdef').success).toBe(true);
    expect(Hlc.safeParse('0000000000000-ffff-ffffffffffffffff').success).toBe(true);
  });

  it.each([
    '1765000000000-000-0123456789abcdef',
    '1765000000000-0000-0123456789ABCDEF',
    '176500000000-0000-0123456789abcdef',
    '1765000000000-0000-0123456789abcdef0',
    '1765000000000-0000-0123456789abcdef\n',
    '1765000000000_0000_0123456789abcdef',
    '',
  ])('rejects %j', (value) => {
    expect(Hlc.safeParse(value).success).toBe(false);
  });

  it('pins the record size limit', () => {
    expect(MAX_RECORD_BYTES).toBe(40_960);
  });
});

describe('measures', () => {
  const Weight = measure(MASS_UNITS);
  const Water = measure(VOLUME_UNITS, { min: 0 });
  const Height = measure(LENGTH_UNITS, { min: 50, max: 300 });
  const Distance = measure(DISTANCE_UNITS, { min: 0 });

  it('accepts any finite value in the allowed units', () => {
    expect(Weight.safeParse({ value: -20, unit: 'lb' }).success).toBe(true);
    expect(Weight.safeParse({ value: 100, unit: 'kg' }).success).toBe(true);
    expect(Water.safeParse({ value: 0, unit: 'floz' }).success).toBe(true);
    expect(Height.safeParse({ value: 300, unit: 'cm' }).success).toBe(true);
    expect(Distance.safeParse({ value: 5, unit: 'km' }).success).toBe(true);
  });

  it.each([
    ['an unknown unit', { value: 1, unit: 'g' }],
    ['Infinity', { value: Number.POSITIVE_INFINITY, unit: 'kg' }],
    ['NaN', { value: Number.NaN, unit: 'kg' }],
    ['a missing value', { unit: 'kg' }],
    ['a string value', { value: '1', unit: 'kg' }],
  ])('rejects %s', (_label, value) => {
    expect(Weight.safeParse(value).success).toBe(false);
  });

  it('applies the bounds', () => {
    expect(Water.safeParse({ value: -1, unit: 'ml' }).success).toBe(false);
    expect(Height.safeParse({ value: 49, unit: 'cm' }).success).toBe(false);
    expect(Height.safeParse({ value: 301, unit: 'cm' }).success).toBe(false);
  });

  it('keeps keys written by newer clients', () => {
    expect(Weight.parse({ value: 1, unit: 'kg', source: 'scale' })).toEqual({
      value: 1,
      unit: 'kg',
      source: 'scale',
    });
  });

  it('converts every unit to the base unit', () => {
    expect(toKg({ value: 100, unit: 'kg' })).toBe(100);
    expect(toKg({ value: 1, unit: 'lb' })).toBe(0.45359237);
    expect(toCm({ value: 180, unit: 'cm' })).toBe(180);
    expect(toCm({ value: 1, unit: 'in' })).toBe(2.54);
    expect(toMl({ value: 250, unit: 'ml' })).toBe(250);
    expect(toMl({ value: 1, unit: 'floz' })).toBe(29.5735295625);
    expect(toMeters({ value: 400, unit: 'm' })).toBe(400);
    expect(toMeters({ value: 5, unit: 'km' })).toBe(5000);
    expect(toMeters({ value: 1, unit: 'mi' })).toBe(1609.344);
  });
});

describe('nutrients', () => {
  const SUFFIX_UNITS = [
    ['Kcal', 'kcal'],
    ['Mcg', 'mcg'],
    ['Mg', 'mg'],
    ['G', 'g'],
  ] as const;
  const unitFromSuffix = (key: string): string | undefined =>
    SUFFIX_UNITS.find(([suffix]) => key.endsWith(suffix))?.[1];

  it('lists 17 unique keys whose suffix is their unit', () => {
    expect(NUTRIENT_KEYS).toHaveLength(17);
    expect(new Set(NUTRIENT_KEYS).size).toBe(NUTRIENT_KEYS.length);
    expect(Object.keys(NUTRIENT_UNITS).sort()).toEqual([...NUTRIENT_KEYS].sort());
    for (const key of NUTRIENT_KEYS) {
      expect(key).toMatch(NUTRIENT_KEY_RE);
      expect(NUTRIENT_UNITS[key]).toBe(unitFromSuffix(key));
    }
  });

  it('accepts known zeros and keeps unknown camelCase keys', () => {
    expect(Nutrients.parse({ energyKcal: 250, proteinG: 0, omega3G: 1.2 })).toEqual({
      energyKcal: 250,
      proteinG: 0,
      omega3G: 1.2,
    });
    expect(Nutrients.safeParse({}).success).toBe(true);
  });

  it.each([
    ['a negative amount', { proteinG: -1 }],
    ['NaN', { proteinG: Number.NaN }],
    ['Infinity', { energyKcal: Number.POSITIVE_INFINITY }],
    ['a string amount', { proteinG: '3' }],
    ['a capitalized key', { ProteinG: 1 }],
    ['a snake_case key', { protein_g: 1 }],
    ['an empty key', { '': 1 }],
    ['a key starting with a digit', { '1abc': 1 }],
    ['a 49-character key', { ['a'.repeat(49)]: 1 }],
  ])('rejects %s', (_label, value) => {
    expect(Nutrients.safeParse(value).success).toBe(false);
  });

  it('drops a __proto__ key from untrusted JSON without touching the prototype', () => {
    // Zod skips __proto__ in records, so the output can never get a replaced prototype.
    const parsed = Nutrients.parse(JSON.parse('{"__proto__": 1, "proteinG": 2}'));
    expect(Object.hasOwn(parsed, '__proto__')).toBe(false);
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(parsed).toEqual({ proteinG: 2 });
  });
});

describe('FoodKey', () => {
  it.each([
    'usda:171705',
    'usda:1',
    'usda:9999999999',
    'upc:00012345678905',
    'off:3017620422003',
    'off:0',
    `custom:${U1}`,
    `recipe:${U1}`,
    `meal:${U2}`,
  ])('accepts %s', (value) => {
    expect(FoodKey.safeParse(value).success).toBe(true);
  });

  it.each([
    'usda:0',
    'usda:0123',
    'usda:12345678901',
    'upc:0001234567890',
    'upc:000123456789050',
    'off:',
    'off:abc',
    `off:${'1'.repeat(25)}`,
    'custom:not-a-uuid',
    `custom:${U1.toUpperCase()}`,
    'Usda:1',
    'usda:1 ',
    'quick:1',
    '',
  ])('rejects %j', (value) => {
    expect(FoodKey.safeParse(value).success).toBe(false);
  });

  it('has one prefix per source, none for quick add', () => {
    expect(Object.keys(FOOD_KEY_PREFIX).sort()).toEqual([...FOOD_SOURCES].sort());
    expect(FOOD_KEY_PREFIX.quick).toBeNull();
  });
});

describe('portions and bases', () => {
  it('validates a portion', () => {
    expect(Portion.safeParse({ label: '1 cup', amount: 240 }).success).toBe(true);
    expect(Portion.safeParse({ label: '', amount: 240 }).success).toBe(false);
    expect(Portion.safeParse({ label: 'x'.repeat(101), amount: 240 }).success).toBe(false);
    expect(Portion.safeParse({ label: '1 cup', amount: 0 }).success).toBe(false);
  });

  it('validates a nutrient basis and keeps unknown keys', () => {
    expect(
      NutrientBasis.parse({ amount: 100, unit: 'g', nutrients: { proteinG: 3 }, density: 1.03 }),
    ).toEqual({ amount: 100, unit: 'g', nutrients: { proteinG: 3 }, density: 1.03 });
    expect(NutrientBasis.safeParse({ amount: 100, unit: 'oz', nutrients: {} }).success).toBe(false);
    expect(NutrientBasis.safeParse({ amount: 0, unit: 'g', nutrients: {} }).success).toBe(false);
  });
});

describe('NutritionSnapshot', () => {
  const usda = {
    foodKey: 'usda:171705',
    source: 'usda',
    name: 'Chicken breast, roasted',
    brand: null,
    qty: 150,
    unit: 'g',
    portionLabel: null,
    per: {
      amount: 100,
      unit: 'g',
      nutrients: { energyKcal: 165, proteinG: 31, fatG: 3.6, carbsG: 0 },
    },
    resolvedQty: 150,
    portions: [{ label: '1 breast', amount: 172 }],
    totals: { energyKcal: 247.5, proteinG: 46.5, fatG: 5.4, carbsG: 0 },
  };
  const quick = {
    foodKey: null,
    source: 'quick',
    name: 'Coffee with milk',
    brand: null,
    qty: 1,
    unit: 'serving',
    portionLabel: null,
    per: null,
    resolvedQty: null,
    portions: [],
    totals: { energyKcal: 40 },
  };

  const issuePaths = (value: unknown): string[] => {
    const result = NutritionSnapshot.safeParse(value);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
  };

  it('accepts a catalog entry, a portion entry and a quick add', () => {
    expect(issuePaths(usda)).toEqual([]);
    expect(issuePaths({ ...usda, qty: 1, unit: 'portion', portionLabel: '1 breast' })).toEqual([]);
    expect(issuePaths(quick)).toEqual([]);
  });

  it.each([
    ['quick add with a food key', { ...quick, foodKey: 'usda:1' }, 'foodKey'],
    ['quick add with a basis', { ...quick, per: usda.per }, 'per'],
    ['quick add with a resolved quantity', { ...quick, resolvedQty: 1 }, 'resolvedQty'],
    ['quick add with portions', { ...quick, portions: usda.portions }, 'portions'],
    ['a catalog entry without a food key', { ...usda, foodKey: null }, 'foodKey'],
    ['a key from another source', { ...usda, foodKey: 'off:3017620422003' }, 'foodKey'],
    ['a saved-meal key', { ...usda, source: 'custom', foodKey: `meal:${U1}` }, 'foodKey'],
    ['a catalog entry without a basis', { ...usda, per: null }, 'per'],
    ['a catalog entry without a resolved quantity', { ...usda, resolvedQty: null }, 'resolvedQty'],
    ['a portion unit without a label', { ...usda, unit: 'portion' }, 'portionLabel'],
    ['a label without the portion unit', { ...usda, portionLabel: '1 cup' }, 'portionLabel'],
    ['a zero quantity', { ...usda, qty: 0 }, 'qty'],
    [
      'too many portions',
      { ...usda, portions: Array.from({ length: PORTIONS_MAX + 1 }, () => usda.portions[0]) },
      'portions',
    ],
  ])('rejects %s', (_label, value, path) => {
    expect(issuePaths(value)).toEqual([path]);
  });

  it('accepts each source only with its own key prefix', () => {
    const sampleKeys: Record<Exclude<FoodSource, 'quick'>, string> = {
      usda: 'usda:171705',
      usdaBranded: 'upc:00012345678905',
      off: 'off:3017620422003',
      custom: `custom:${U1}`,
      recipe: `recipe:${U2}`,
    };
    const sources = Object.keys(sampleKeys) as (keyof typeof sampleKeys)[];
    for (const source of sources) {
      for (const keySource of sources) {
        const valid = NutritionSnapshot.safeParse({
          ...usda,
          source,
          foodKey: sampleKeys[keySource],
        }).success;
        expect(valid, `${source} with a ${keySource} key`).toBe(source === keySource);
      }
    }
  });

  it('keeps keys written by newer clients, at the top level and nested', () => {
    const value = { ...usda, mood: 'good', per: { ...usda.per, density: 1 } };
    expect(NutritionSnapshot.parse(value)).toEqual(value);
  });

  it('keeps the cross-field check when composed into a table schema', () => {
    const Entry = NutritionSnapshot.extend({ day: Day });
    expect(Entry.safeParse({ ...usda, day: '2026-12-06' }).success).toBe(true);
    expect(Entry.safeParse({ ...usda, foodKey: null, day: '2026-12-06' }).success).toBe(false);

    const Ingredient = z
      .looseObject({ ...nutritionSnapshotShape, position: z.int().min(0) })
      .superRefine(checkNutritionSnapshot);
    expect(Ingredient.safeParse({ ...quick, position: 0 }).success).toBe(true);
    expect(Ingredient.safeParse({ ...quick, position: 0, per: usda.per }).success).toBe(false);
  });
});

describe('training vocabularies', () => {
  it.each([
    'fx:3_4_Sit-Up',
    'fx:Barbell_Bench_Press_-_Medium_Grip',
    "fx:Farmer's_Walk",
    'fx:Push-Ups_(Close_and_Wide_Hand_Positions)',
    'fx:cs-hip-thrust',
    `fx:${'a'.repeat(120)}`,
    `custom:${U1}`,
  ])('accepts exercise id %s', (value) => {
    expect(ExerciseId.safeParse(value).success).toBe(true);
    expect(value).toMatch(EXERCISE_ID_RE);
  });

  it.each([
    'fx:',
    'fx:Bench Press',
    'fx:/x',
    'fx:_x',
    `fx:${'a'.repeat(121)}`,
    'custom:xyz',
    'FX:Deadlift',
    'fx:Deadlift\n',
    'Deadlift',
  ])('rejects exercise id %j', (value) => {
    expect(ExerciseId.safeParse(value).success).toBe(false);
  });

  it('uses 17 kebab-case muscles', () => {
    expect(MUSCLES).toHaveLength(17);
    expect(new Set(MUSCLES).size).toBe(MUSCLES.length);
    for (const muscle of MUSCLES) expect(muscle).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
    expect(Muscle.safeParse('lower back').success).toBe(false);
    expect(Muscle.safeParse('lower-back').success).toBe(true);
  });

  it('has unique values in every vocabulary', () => {
    const lists: readonly (readonly string[])[] = [
      EQUIPMENT,
      LOAD_TYPES,
      TRACKING_MODES,
      MOVEMENT_PATTERNS,
      ANCHORS,
    ];
    for (const list of lists) expect(new Set(list).size).toBe(list.length);
    for (const anchor of ['squat', 'bench', 'deadlift'] as const) expect(ANCHORS).toContain(anchor);
  });

  it('defines a default rest for every rest class', () => {
    expect(Object.keys(REST_DEFAULTS_SEC).sort()).toEqual([...REST_CLASSES].sort());
    expect(REST_DEFAULTS_SEC).toEqual({
      heavyCompound: 180,
      compound: 120,
      isolation: 90,
      highRep: 60,
    });
  });
});
