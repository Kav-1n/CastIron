/**
 * One accept and one reject case for every validation rule of the synced tables (ARCHITECTURE §4.9), on the
 * fields schema and, for the singleton rule, on the record schema.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fieldsArb } from '../../testing/arbitraries.ts';
import { SINGLETON_IDS } from '../common.ts';
import { applyDefaults, TABLES, type TableName } from '../registry.ts';
import { DEFAULT_GYM_ID, SETTINGS_DEFAULTS, type SettingsFields } from './settings.ts';
import { TARGETS_DEFAULTS } from './targets.ts';

type Json = Record<string, unknown>;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const id = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const times = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i));

function base(table: TableName): Json {
  if (table === 'settings') return clone(SETTINGS_DEFAULTS);
  if (table === 'targets') return clone(TARGETS_DEFAULTS);
  const [sample] = fc.sample(fieldsArb(table), { numRuns: 1, seed: 7 });
  return clone(sample) as Json;
}

const valid = (table: TableName, fields: Json): boolean =>
  TABLES[table].fields.safeParse(fields).success;

const QUICK = {
  foodKey: null,
  source: 'quick',
  name: 'Coffee',
  brand: null,
  qty: 1,
  unit: 'serving',
  portionLabel: null,
  per: null,
  resolvedQty: null,
  portions: [],
  totals: { energyKcal: 5 },
};
const EGG = {
  foodKey: 'usda:171287',
  source: 'usda',
  name: 'Egg, whole, raw',
  brand: null,
  qty: 50,
  unit: 'g',
  portionLabel: null,
  per: { amount: 100, unit: 'g', nutrients: { energyKcal: 143, proteinG: 12.6 } },
  resolvedQty: 50,
  portions: [{ label: '1 large', amount: 50 }],
  totals: { energyKcal: 71.5, proteinG: 6.3 },
};
const portions = (n: number) => times(n, (i) => ({ label: `portion ${String(i)}`, amount: i + 1 }));
const item = (n: number) => ({ ...EGG, id: id(n) });
const slot = (n: number, sets: unknown[] = []) => ({
  key: id(n),
  exerciseId: 'fx:Barbell_Squat',
  supersetGroup: null,
  restSec: null,
  notes: '',
  target: { sets, suggestion: null },
});
const routineSlot = (n: number, sets: unknown[] = []) => ({
  key: id(n),
  exerciseId: 'fx:Barbell_Squat',
  supersetGroup: null,
  restSec: 120,
  notes: '',
  sets,
  progression: { rule: 'double', increment: null },
});
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const muscle = (i: number) => `m${LETTERS.charAt(i % 26)}${LETTERS.charAt(Math.floor(i / 26))}`;
const reason = (length: number) => `r${'x'.repeat(length - 1)}`;
const suggested = (n: number, code: string) => ({
  ...slot(n),
  target: { sets: [], suggestion: { load: null, reps: 8, reason: code } },
});
const plannedSet = (min: number, max: number) => ({
  kind: 'working',
  reps: { min, max },
  load: null,
  rir: 2,
  durationSec: null,
  distance: null,
});

interface Rule {
  readonly table: TableName;
  readonly rule: string;
  readonly accept: (b: Json) => Json;
  readonly reject: (b: Json) => Json;
}

const settingsWith = (patch: (s: Json & typeof SETTINGS_DEFAULTS) => void) => (b: Json) => {
  const s = clone(b) as Json & typeof SETTINGS_DEFAULTS;
  patch(s);
  return s;
};
const s = (b: Json) => clone(b) as SettingsFields & Json;
const section = (n: number) => ({ id: id(n), name: `Meal ${String(n)}`, startsAt: '08:00' });
const bar = (n: number) => ({
  id: id(n),
  name: `Bar ${String(n)}`,
  weight: { value: 20, unit: 'kg' as const },
});
const gym = (n: number) => ({
  id: id(n),
  name: `Gym ${String(n)}`,
  equipment: ['barbell', 'dumbbell'] as const,
  apparatus: ['rack', 'bench'] as const,
});

const RULES: readonly Rule[] = [
  // diaryEntries: the NutritionSnapshot rules.
  {
    table: 'diaryEntries',
    rule: 'a quick-add entry has no food key, reference amount, resolved quantity or portions',
    accept: (b) => ({ ...b, ...QUICK }),
    reject: (b) => ({ ...b, ...QUICK, foodKey: 'usda:1' }),
  },
  {
    table: 'diaryEntries',
    rule: 'a quick-add entry has no portions',
    accept: (b) => ({ ...b, ...QUICK, portions: [] }),
    reject: (b) => ({ ...b, ...QUICK, portions: portions(1) }),
  },
  {
    table: 'diaryEntries',
    rule: 'a food entry needs a food key with its source prefix',
    accept: (b) => ({ ...b, ...EGG }),
    reject: (b) => ({ ...b, ...EGG, foodKey: 'off:3017620422003' }),
  },
  {
    table: 'diaryEntries',
    rule: 'a food entry needs a reference amount and a resolved quantity',
    accept: (b) => ({ ...b, ...EGG }),
    reject: (b) => ({ ...b, ...EGG, per: null, resolvedQty: null }),
  },
  {
    table: 'diaryEntries',
    rule: 'portionLabel is set exactly when unit is portion',
    accept: (b) => ({ ...b, ...EGG, unit: 'portion', portionLabel: '1 large', qty: 1 }),
    reject: (b) => ({ ...b, ...EGG, unit: 'portion', portionLabel: null }),
  },
  {
    table: 'diaryEntries',
    rule: 'at most 20 portions',
    accept: (b) => ({ ...b, ...EGG, portions: portions(20) }),
    reject: (b) => ({ ...b, ...EGG, portions: portions(21) }),
  },
  {
    table: 'diaryEntries',
    rule: 'quantity is positive',
    accept: (b) => ({ ...b, ...EGG, qty: 0.5 }),
    reject: (b) => ({ ...b, ...EGG, qty: 0 }),
  },
  // customFoods
  {
    table: 'customFoods',
    rule: 'portion labels are unique',
    accept: (b) => ({ ...b, portions: portions(2) }),
    reject: (b) => ({ ...b, portions: [...portions(1), ...portions(1)] }),
  },
  {
    table: 'customFoods',
    rule: 'at most 20 portions',
    accept: (b) => ({ ...b, portions: portions(20) }),
    reject: (b) => ({ ...b, portions: portions(21) }),
  },
  {
    table: 'customFoods',
    rule: 'nutrients are per 100 g or ml',
    accept: (b) => ({ ...b, per: { amount: 100, unit: 'ml', nutrients: {} } }),
    reject: (b) => ({ ...b, per: { amount: 50, unit: 'g', nutrients: {} } }),
  },
  {
    table: 'customFoods',
    rule: 'a barcode is a GTIN-14',
    accept: (b) => ({ ...b, barcode: '00012345678905' }),
    reject: (b) => ({ ...b, barcode: '12345678905' }),
  },
  {
    table: 'customFoods',
    rule: 'a name is not empty',
    accept: (b) => ({ ...b, name: 'Overnight oats' }),
    reject: (b) => ({ ...b, name: '' }),
  },
  {
    table: 'customFoods',
    rule: 'a density is above 0 and at most 5 g/ml, or null',
    accept: (b) => ({ ...b, gPerMl: 5 }),
    reject: (b) => ({ ...b, gPerMl: 0 }),
  },
  // recipes
  {
    table: 'recipes',
    rule: 'ingredient ids are unique',
    accept: (b) => ({ ...b, ingredients: [item(1), item(2)] }),
    reject: (b) => ({ ...b, ingredients: [item(1), item(1)] }),
  },
  {
    table: 'recipes',
    rule: 'each ingredient follows the snapshot rules',
    accept: (b) => ({ ...b, ingredients: [{ ...QUICK, id: id(1) }] }),
    reject: (b) => ({ ...b, ingredients: [{ ...QUICK, id: id(1), resolvedQty: 2 }] }),
  },
  {
    table: 'recipes',
    rule: 'at most 50 ingredients',
    accept: (b) => ({ ...b, ingredients: times(50, item) }),
    reject: (b) => ({ ...b, ingredients: times(51, item) }),
  },
  {
    table: 'recipes',
    rule: 'servings are positive',
    accept: (b) => ({ ...b, servings: 0.5 }),
    reject: (b) => ({ ...b, servings: 0 }),
  },
  // savedMeals
  {
    table: 'savedMeals',
    rule: 'item ids are unique',
    accept: (b) => ({ ...b, items: [item(1), item(2)] }),
    reject: (b) => ({ ...b, items: [item(1), item(1)] }),
  },
  {
    table: 'savedMeals',
    rule: 'at most 30 items',
    accept: (b) => ({ ...b, items: times(30, item) }),
    reject: (b) => ({ ...b, items: times(31, item) }),
  },
  // waterLogs
  {
    table: 'waterLogs',
    rule: 'an amount is positive',
    accept: (b) => ({ ...b, amount: { value: 8, unit: 'floz' } }),
    reject: (b) => ({ ...b, amount: { value: 0, unit: 'ml' } }),
  },
  // dayStatus
  {
    table: 'dayStatus',
    rule: 'day is a real calendar day',
    accept: (b) => ({ ...b, day: '2028-02-29' }),
    reject: (b) => ({ ...b, day: '2027-02-29' }),
  },
  // bodyMetrics
  {
    table: 'bodyMetrics',
    rule: 'a percentage is at most 100',
    accept: (b) => ({ ...b, kind: 'bodyFat', measure: { value: 100, unit: 'percent' } }),
    reject: (b) => ({ ...b, kind: 'bodyFat', measure: { value: 100.5, unit: 'percent' } }),
  },
  {
    table: 'bodyMetrics',
    rule: 'a measure is positive',
    accept: (b) => ({ ...b, kind: 'weight', measure: { value: 0.1, unit: 'kg' } }),
    reject: (b) => ({ ...b, kind: 'weight', measure: { value: 0, unit: 'kg' } }),
  },
  {
    table: 'bodyMetrics',
    rule: "a measure's unit fits its kind",
    accept: (b) => ({ ...b, kind: 'waist', measure: { value: 80, unit: 'cm' } }),
    reject: (b) => ({ ...b, kind: 'weight', measure: { value: 80, unit: 'cm' } }),
  },
  {
    table: 'bodyMetrics',
    rule: 'body fat is measured in percent',
    accept: (b) => ({ ...b, kind: 'bodyFat', measure: { value: 18, unit: 'percent' } }),
    reject: (b) => ({ ...b, kind: 'bodyFat', measure: { value: 18, unit: 'kg' } }),
  },
  // checkIns
  {
    table: 'checkIns',
    rule: 'targets are not negative',
    accept: (b) => ({
      ...b,
      targets: { energyKcal: 0, proteinG: 0, fatG: 0, carbsG: 0, fiberG: 0 },
    }),
    reject: (b) => ({
      ...b,
      targets: { energyKcal: -1, proteinG: 0, fatG: 0, carbsG: 0, fiberG: 0 },
    }),
  },
  {
    table: 'checkIns',
    rule: 'the rule version is at least 1',
    accept: (b) => ({ ...b, inputs: { ruleVersion: 1 } }),
    reject: (b) => ({ ...b, inputs: { ruleVersion: 0 } }),
  },
  {
    table: 'checkIns',
    rule: 'the goal at decision time is a targets goal',
    accept: (b) => ({ ...b, goal: 'gain' }),
    reject: (b) => ({ ...b, goal: 'bulk' }),
  },
  {
    table: 'checkIns',
    rule: 'the goal is required',
    accept: (b) => ({ ...b, goal: 'track' }),
    reject: (b) => Object.fromEntries(Object.entries(b).filter(([key]) => key !== 'goal')),
  },
  // targets
  {
    table: 'targets',
    rule: 'the custom macro preset needs a split',
    accept: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 2, fatPct: 30 }, leanMassMode: false },
    }),
    reject: (b) => ({ ...b, macros: { preset: 'custom', custom: null, leanMassMode: false } }),
  },
  {
    table: 'targets',
    rule: 'the weekly rate is at most 1%',
    accept: (b) => ({ ...b, ratePctPerWeek: 1 }),
    reject: (b) => ({ ...b, ratePctPerWeek: 1.01 }),
  },
  {
    table: 'targets',
    rule: 'the training-day shift is at most 50%',
    accept: (b) => ({ ...b, trainingDayShift: { enabled: true, pct: 50 } }),
    reject: (b) => ({ ...b, trainingDayShift: { enabled: true, pct: 51 } }),
  },
  {
    table: 'targets',
    rule: 'the check-in weekday is 0 to 6',
    accept: (b) => ({ ...b, checkInWeekday: 6 }),
    reject: (b) => ({ ...b, checkInWeekday: 7 }),
  },
  {
    table: 'targets',
    rule: 'custom protein is 0.8 to 4 g/kg',
    accept: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 0.8, fatPct: 30 }, leanMassMode: true },
    }),
    reject: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 4.1, fatPct: 30 }, leanMassMode: true },
    }),
  },
  {
    table: 'targets',
    rule: 'custom protein is at least 0.8 g/kg',
    accept: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 4, fatPct: 30 }, leanMassMode: true },
    }),
    reject: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 0.79, fatPct: 30 }, leanMassMode: true },
    }),
  },
  {
    table: 'targets',
    rule: 'custom fat is at least 20% of energy',
    accept: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 2, fatPct: 20 }, leanMassMode: false },
    }),
    reject: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 2, fatPct: 19.9 }, leanMassMode: false },
    }),
  },
  {
    table: 'targets',
    rule: 'custom fat is at most 80% of energy',
    accept: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 2, fatPct: 80 }, leanMassMode: false },
    }),
    reject: (b) => ({
      ...b,
      macros: { preset: 'custom', custom: { proteinGPerKg: 2, fatPct: 80.1 }, leanMassMode: false },
    }),
  },
  // settings
  {
    table: 'settings',
    rule: 'diary section ids are unique',
    accept: settingsWith((x) => {
      (x.diary as Json)['sections'] = [section(1), section(2)];
    }),
    reject: settingsWith((x) => {
      (x.diary as Json)['sections'] = [section(1), section(1)];
    }),
  },
  {
    table: 'settings',
    rule: 'one to 12 diary sections',
    accept: (b) => {
      const x = s(b);
      x.diary.sections = times(12, section);
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.diary.sections = [];
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'at most 12 diary sections',
    accept: (b) => {
      const x = s(b);
      x.diary.sections = times(1, section);
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.diary.sections = times(13, section);
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'a section starts at a valid time of day',
    accept: (b) => {
      const x = s(b);
      x.diary.sections = [{ ...section(1), startsAt: '23:59' }];
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.diary.sections = [{ ...section(1), startsAt: '24:00' }];
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'pinned micronutrients are unique',
    accept: (b) => {
      const x = s(b);
      x.diary.microsShown = ['fiberG', 'sodiumMg'];
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.diary.microsShown = ['fiberG', 'fiberG'];
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'at most 40 pinned micronutrients',
    accept: (b) => {
      const x = s(b);
      x.diary.microsShown = times(40, (i) => `nutrient${String(i)}`);
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.diary.microsShown = times(41, (i) => `nutrient${String(i)}`);
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'at most 8 water presets',
    accept: (b) => {
      const x = s(b);
      x.diary.waterPresets = times(8, (i) => ({ value: 100 + i, unit: 'ml' }));
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.diary.waterPresets = times(9, (i) => ({ value: 100 + i, unit: 'ml' }));
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'bar ids are unique',
    accept: (b) => {
      const x = s(b);
      x.equipment.bars = [bar(1), bar(2)];
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.equipment.bars = [bar(1), bar(1)];
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'at most 20 bars, 30 plate sizes and 100 dumbbells',
    accept: (b) => {
      const x = s(b);
      x.equipment.bars = times(20, bar);
      x.equipment.plates = times(30, (i) => ({ weight: { value: i + 1, unit: 'kg' }, pairs: 1 }));
      x.equipment.dumbbells = times(100, (i) => ({ value: i + 1, unit: 'kg' }));
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.equipment.bars = times(21, bar);
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'at most 30 plate sizes',
    accept: (b) => b,
    reject: (b) => {
      const x = s(b);
      x.equipment.plates = times(31, (i) => ({ weight: { value: i + 1, unit: 'kg' }, pairs: 1 }));
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'at most 100 dumbbells',
    accept: (b) => b,
    reject: (b) => {
      const x = s(b);
      x.equipment.dumbbells = times(101, (i) => ({ value: i + 1, unit: 'kg' }));
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'a birth month is YYYY-MM from 1900',
    accept: (b) => {
      const x = s(b);
      x.profile.birthYearMonth = '1990-07';
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.profile.birthYearMonth = '1899-12';
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'a rest default is 0 to 3600 s',
    accept: (b) => {
      const x = s(b);
      x.restDefaults.compound = 3600;
      return x;
    },
    reject: (b) => {
      const x = s(b);
      x.restDefaults.compound = 3601;
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'freshness resets are keyed by muscle slugs, including ones this build does not know',
    accept: (b) => ({
      ...b,
      freshnessResets: { chest: 1_765_000_000_000, quadriceps: 0, 'hip-flexors': 1, wings: 2 },
    }),
    reject: (b) => ({ ...b, freshnessResets: { Chest: 1_765_000_000_000 } }),
  },
  {
    table: 'settings',
    rule: 'a freshness reset key is at most 32 characters',
    accept: (b) => ({ ...b, freshnessResets: { [`a${'b'.repeat(31)}`]: 1 } }),
    reject: (b) => ({ ...b, freshnessResets: { [`a${'b'.repeat(32)}`]: 1 } }),
  },
  {
    table: 'settings',
    rule: 'at most 64 freshness resets',
    accept: (b) => ({
      ...b,
      freshnessResets: Object.fromEntries(times(64, (i) => [muscle(i), i])),
    }),
    reject: (b) => ({
      ...b,
      freshnessResets: Object.fromEntries(times(65, (i) => [muscle(i), i])),
    }),
  },
  {
    table: 'settings',
    rule: 'a freshness reset time is a valid epoch ms',
    accept: (b) => ({ ...b, freshnessResets: {} }),
    reject: (b) => ({ ...b, freshnessResets: { chest: -1 } }),
  },
  {
    table: 'settings',
    rule: 'the readiness prompt is a boolean',
    accept: (b) => {
      const x = s(b);
      x.training.readinessPrompt = true;
      return x;
    },
    reject: (b) => {
      const x = s(b);
      (x.training as Json)['readinessPrompt'] = 'yes';
      return x;
    },
  },
  {
    table: 'settings',
    rule: 'the readiness prompt is required',
    accept: (b) => {
      const x = s(b);
      x.training.readinessPrompt = false;
      return x;
    },
    reject: (b) => {
      const x = s(b);
      delete (x.training as Json)['readinessPrompt'];
      return x;
    },
  },
  {
    table: 'settings',
    rule: '[PG-8] at least one gym profile',
    accept: (b) => ({ ...b, gyms: { activeId: id(1), list: [gym(1)] } }),
    reject: (b) => ({ ...b, gyms: { activeId: id(1), list: [] } }),
  },
  {
    table: 'settings',
    rule: '[PG-8] at most 5 gym profiles',
    accept: (b) => ({ ...b, gyms: { activeId: id(0), list: times(5, gym) } }),
    reject: (b) => ({ ...b, gyms: { activeId: id(0), list: times(6, gym) } }),
  },
  {
    table: 'settings',
    rule: '[PG-8] gym profile ids are unique',
    accept: (b) => ({ ...b, gyms: { activeId: id(1), list: [gym(1), gym(2)] } }),
    reject: (b) => ({ ...b, gyms: { activeId: id(1), list: [gym(1), gym(1)] } }),
  },
  {
    table: 'settings',
    rule: '[PG-8] activeId matches a gym in the list',
    accept: (b) => ({ ...b, gyms: { activeId: id(2), list: [gym(1), gym(2)] } }),
    reject: (b) => ({ ...b, gyms: { activeId: id(99), list: [gym(1), gym(2)] } }),
  },
  {
    table: 'settings',
    rule: '[PG-8] gym equipment items are unique',
    accept: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), equipment: ['barbell', 'dumbbell'] }] },
    }),
    reject: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), equipment: ['barbell', 'barbell'] }] },
    }),
  },
  {
    table: 'settings',
    rule: '[PG-8] gym apparatus items are unique',
    accept: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), apparatus: ['rack', 'bench'] }] },
    }),
    reject: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), apparatus: ['rack', 'rack'] }] },
    }),
  },
  {
    table: 'settings',
    rule: '[PG-8] bodyweight is not listed in gym equipment',
    accept: (b) => ({ ...b, gyms: { activeId: id(1), list: [{ ...gym(1), equipment: [] }] } }),
    reject: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), equipment: ['bodyweight'] }] },
    }),
  },
  {
    table: 'settings',
    rule: '[PG-8] apparatus only allows known items',
    accept: (b) => ({
      ...b,
      gyms: {
        activeId: id(1),
        list: [{ ...gym(1), apparatus: ['rack', 'bench', 'pullUpBar', 'dipBars'] }],
      },
    }),
    reject: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), apparatus: ['sled'] }] },
    }),
  },
  {
    table: 'settings',
    rule: '[PG-8] gym profile name is not empty',
    accept: (b) => ({ ...b, gyms: { activeId: id(1), list: [{ ...gym(1), name: 'G' }] } }),
    reject: (b) => ({ ...b, gyms: { activeId: id(1), list: [{ ...gym(1), name: '' }] } }),
  },
  {
    table: 'settings',
    rule: '[PG-8] gym profile name is at most 40 characters',
    accept: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), name: 'a'.repeat(40) }] },
    }),
    reject: (b) => ({
      ...b,
      gyms: { activeId: id(1), list: [{ ...gym(1), name: 'a'.repeat(41) }] },
    }),
  },
  // workouts
  {
    table: 'workouts',
    rule: 'an active workout has no end',
    accept: (b) => ({ ...b, status: 'active', endedAt: null }),
    reject: (b) => ({ ...b, status: 'active', endedAt: 1_765_000_000_000 }),
  },
  {
    table: 'workouts',
    rule: 'a completed workout has an end',
    accept: (b) => ({ ...b, status: 'completed', endedAt: 1_765_000_000_000 }),
    reject: (b) => ({ ...b, status: 'completed', endedAt: null }),
  },
  {
    table: 'workouts',
    rule: 'slot keys are unique',
    accept: (b) => ({ ...b, status: 'discarded', exercises: [slot(1), slot(2)] }),
    reject: (b) => ({ ...b, status: 'discarded', exercises: [slot(1), slot(1)] }),
  },
  {
    table: 'workouts',
    rule: 'at most 40 exercises',
    accept: (b) => ({ ...b, status: 'discarded', exercises: times(40, slot) }),
    reject: (b) => ({ ...b, status: 'discarded', exercises: times(41, slot) }),
  },
  {
    table: 'workouts',
    rule: 'a slot snapshots at most 20 planned sets',
    accept: (b) => ({
      ...b,
      status: 'discarded',
      exercises: [
        slot(
          1,
          times(20, () => plannedSet(5, 8)),
        ),
      ],
    }),
    reject: (b) => ({
      ...b,
      status: 'discarded',
      exercises: [
        slot(
          1,
          times(21, () => plannedSet(5, 8)),
        ),
      ],
    }),
  },
  {
    table: 'workouts',
    rule: 'the planned-set snapshot uses the routine rules (rep range min at most max)',
    accept: (b) => ({ ...b, status: 'discarded', exercises: [slot(1, [plannedSet(8, 8)])] }),
    reject: (b) => ({ ...b, status: 'discarded', exercises: [slot(1, [plannedSet(9, 8)])] }),
  },
  {
    table: 'workouts',
    rule: 'readiness is 1 to 5',
    accept: (b) => ({ ...b, status: 'discarded', readiness: 5 }),
    reject: (b) => ({ ...b, status: 'discarded', readiness: 6 }),
  },
  {
    table: 'workouts',
    rule: 'a program day is set exactly when the program is',
    accept: (b) => ({ ...b, programId: id(5), programDayIndex: 0 }),
    reject: (b) => ({ ...b, programId: id(5), programDayIndex: null }),
  },
  {
    table: 'workouts',
    rule: 'a program day needs a program',
    accept: (b) => ({ ...b, programId: null, programDayIndex: null }),
    reject: (b) => ({ ...b, programId: null, programDayIndex: 3 }),
  },
  {
    table: 'workouts',
    rule: 'a program day index is at most 100000',
    accept: (b) => ({ ...b, programId: id(5), programDayIndex: 100_000 }),
    reject: (b) => ({ ...b, programId: id(5), programDayIndex: 100_001 }),
  },
  {
    table: 'workouts',
    rule: 'a suggestion reason is a code, including codes this build does not know',
    accept: (b) => ({
      ...b,
      status: 'discarded',
      exercises: [suggested(1, 'increaseLoad'), suggested(2, 'futureCode2')],
    }),
    reject: (b) => ({ ...b, status: 'discarded', exercises: [suggested(1, 'Has space')] }),
  },
  {
    table: 'workouts',
    rule: 'a suggestion reason is at most 32 characters',
    accept: (b) => ({ ...b, status: 'discarded', exercises: [suggested(1, reason(32))] }),
    reject: (b) => ({ ...b, status: 'discarded', exercises: [suggested(1, reason(33))] }),
  },
  {
    table: 'workouts',
    rule: 'slot notes are at most 500 characters',
    accept: (b) => ({
      ...b,
      status: 'discarded',
      exercises: [{ ...slot(1), notes: 'n'.repeat(500) }],
    }),
    reject: (b) => ({
      ...b,
      status: 'discarded',
      exercises: [{ ...slot(1), notes: 'n'.repeat(501) }],
    }),
  },
  {
    table: 'workouts',
    rule: '[PG-8] gymAdapt accepts null or a valid object with a UUID gymId',
    accept: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [id(2)], leftOutKeys: [id(3)] },
    }),
    reject: (b) => ({
      ...b,
      gymAdapt: { gymId: 'not-a-uuid', swappedKeys: [], leftOutKeys: [] },
    }),
  },
  {
    table: 'workouts',
    rule: '[PG-8] gymAdapt accepts null and rejects a non-UUID slot key in swappedKeys',
    accept: (b) => ({ ...b, gymAdapt: null }),
    reject: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: ['bad-key'], leftOutKeys: [] },
    }),
  },
  {
    table: 'workouts',
    rule: '[PG-8] gymAdapt rejects a non-UUID slot key in leftOutKeys',
    accept: (b) => ({ ...b, gymAdapt: { gymId: id(1), swappedKeys: [], leftOutKeys: [id(2)] } }),
    reject: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [], leftOutKeys: ['bad-key'] },
    }),
  },
  {
    table: 'workouts',
    rule: '[PG-8] gymAdapt swappedKeys are unique',
    accept: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [id(2), id(3)], leftOutKeys: [] },
    }),
    reject: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [id(2), id(2)], leftOutKeys: [] },
    }),
  },
  {
    table: 'workouts',
    rule: '[PG-8] gymAdapt leftOutKeys are unique',
    accept: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [], leftOutKeys: [id(2), id(3)] },
    }),
    reject: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [], leftOutKeys: [id(2), id(2)] },
    }),
  },
  {
    table: 'workouts',
    rule: '[PG-8] gymAdapt rejects a key in both swappedKeys and leftOutKeys',
    accept: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [id(2)], leftOutKeys: [id(3)] },
    }),
    reject: (b) => ({
      ...b,
      gymAdapt: { gymId: id(1), swappedKeys: [id(2)], leftOutKeys: [id(2)] },
    }),
  },
  {
    table: 'workouts',
    rule: '[PG-8] gymAdapt allows at most 30 keys in total (30 accepted, 31 rejected)',
    accept: (b) => ({
      ...b,
      gymAdapt: {
        gymId: id(1),
        swappedKeys: times(15, (i) => id(100 + i)),
        leftOutKeys: times(15, (i) => id(200 + i)),
      },
    }),
    reject: (b) => ({
      ...b,
      gymAdapt: {
        gymId: id(1),
        swappedKeys: times(16, (i) => id(100 + i)),
        leftOutKeys: times(15, (i) => id(200 + i)),
      },
    }),
  },
  // sets
  {
    table: 'sets',
    rule: 'reps are a whole number up to 1000',
    accept: (b) => ({ ...b, reps: 1000 }),
    reject: (b) => ({ ...b, reps: 1001 }),
  },
  {
    table: 'sets',
    rule: 'reps are whole',
    accept: (b) => ({ ...b, reps: 8 }),
    reject: (b) => ({ ...b, reps: 8.5 }),
  },
  {
    table: 'sets',
    rule: 'RIR is 0 to 10 and RPE 1 to 10',
    accept: (b) => ({ ...b, rir: 0, rpe: 1 }),
    reject: (b) => ({ ...b, rir: 0, rpe: 0.5 }),
  },
  // routines
  {
    table: 'routines',
    rule: 'a rep range has min at most max',
    accept: (b) => ({ ...b, exercises: [routineSlot(1, [plannedSet(8, 8)])] }),
    reject: (b) => ({ ...b, exercises: [routineSlot(1, [plannedSet(9, 8)])] }),
  },
  {
    table: 'routines',
    rule: 'slot keys are unique',
    accept: (b) => ({ ...b, exercises: [routineSlot(1), routineSlot(2)] }),
    reject: (b) => ({ ...b, exercises: [routineSlot(1), routineSlot(1)] }),
  },
  {
    table: 'routines',
    rule: 'at most 30 exercises',
    accept: (b) => ({ ...b, exercises: times(30, (i) => routineSlot(i)) }),
    reject: (b) => ({ ...b, exercises: times(31, (i) => routineSlot(i)) }),
  },
  {
    table: 'routines',
    rule: 'at most 20 planned sets per exercise',
    accept: (b) => ({
      ...b,
      exercises: [
        routineSlot(
          1,
          times(20, () => plannedSet(5, 8)),
        ),
      ],
    }),
    reject: (b) => ({
      ...b,
      exercises: [
        routineSlot(
          1,
          times(21, () => plannedSet(5, 8)),
        ),
      ],
    }),
  },
  {
    table: 'routines',
    rule: 'slot notes are at most 500 characters',
    accept: (b) => ({ ...b, exercises: [{ ...routineSlot(1), notes: 'n'.repeat(500) }] }),
    reject: (b) => ({ ...b, exercises: [{ ...routineSlot(1), notes: 'n'.repeat(501) }] }),
  },
  {
    table: 'routines',
    rule: 'a planned distance is positive',
    accept: (b) => ({
      ...b,
      exercises: [routineSlot(1, [{ ...plannedSet(1, 1), distance: { value: 400, unit: 'm' } }])],
    }),
    reject: (b) => ({
      ...b,
      exercises: [routineSlot(1, [{ ...plannedSet(1, 1), distance: { value: 0, unit: 'm' } }])],
    }),
  },
  // programs
  {
    table: 'programs',
    rule: 'scheduled weekdays are unique',
    accept: (b) => ({ ...b, schedule: { type: 'weekdays', days: [1, 3, 5] } }),
    reject: (b) => ({ ...b, schedule: { type: 'weekdays', days: [1, 1] } }),
  },
  {
    table: 'programs',
    rule: 'a weekday schedule has at least one day',
    accept: (b) => ({ ...b, schedule: { type: 'rotation' } }),
    reject: (b) => ({ ...b, schedule: { type: 'weekdays', days: [] } }),
  },
  {
    table: 'programs',
    rule: 'at most 14 routines',
    accept: (b) => ({ ...b, routineIds: times(14, id) }),
    reject: (b) => ({ ...b, routineIds: times(15, id) }),
  },
  // customExercises
  {
    table: 'customExercises',
    rule: 'a muscle is either primary or secondary',
    accept: (b) => ({ ...b, muscles: { primary: ['chest'], secondary: ['triceps'] } }),
    reject: (b) => ({ ...b, muscles: { primary: ['chest'], secondary: ['chest'] } }),
  },
  {
    table: 'customExercises',
    rule: 'muscles are unique',
    accept: (b) => ({ ...b, muscles: { primary: ['chest', 'shoulders'], secondary: [] } }),
    reject: (b) => ({ ...b, muscles: { primary: ['chest', 'chest'], secondary: [] } }),
  },
  {
    table: 'customExercises',
    rule: 'at most 20 aliases',
    accept: (b) => ({ ...b, aliases: times(20, (i) => `alias ${String(i)}`) }),
    reject: (b) => ({ ...b, aliases: times(21, (i) => `alias ${String(i)}`) }),
  },
  {
    table: 'customExercises',
    rule: 'the bodyweight fraction is 0 to 1',
    accept: (b) => ({ ...b, bodyweightFraction: 1 }),
    reject: (b) => ({ ...b, bodyweightFraction: 1.1 }),
  },
  // exercisePrefs
  {
    table: 'exercisePrefs',
    rule: 'the exercise id is fx: or custom:',
    accept: (b) => ({ ...b, exerciseId: `custom:${id(1)}` }),
    reject: (b) => ({ ...b, exerciseId: 'Deadlift' }),
  },
  {
    table: 'exercisePrefs',
    rule: 'a running progression has no pause reason',
    accept: (b) => ({ ...b, progressionPaused: false, pausedReason: null }),
    reject: (b) => ({ ...b, progressionPaused: false, pausedReason: 'pain' }),
  },
  {
    table: 'exercisePrefs',
    rule: 'a paused progression may omit its reason',
    accept: (b) => ({ ...b, progressionPaused: true, pausedReason: null }),
    reject: (b) => ({ ...b, progressionPaused: 'yes', pausedReason: null }),
  },
];

describe('table validation rules', () => {
  for (const { table, rule, accept, reject } of RULES) {
    it(`${table}: ${rule}`, () => {
      const b = base(table);
      expect(valid(table, b), 'the base sample is valid').toBe(true);
      const accepted = TABLES[table].fields.safeParse(accept(clone(b)));
      if (!accepted.success) throw accepted.error;
      expect(valid(table, reject(clone(b)))).toBe(false);
    });
  }

  it('every table has at least one rule case', () => {
    const covered = new Set(RULES.map((r) => r.table));
    const missing = Object.keys(TABLES).filter((t) => !covered.has(t as TableName));
    expect(missing).toEqual([]);
  });
});

describe('record-level rules', () => {
  const envelope = {
    v: 1,
    deleted: false,
    fieldHlc: { deleted: '1765000000000-0000-000000000000000a' },
    hlc: '1765000000000-0000-000000000000000a',
    updatedAt: 1,
  };

  it('a singleton has its fixed id', () => {
    for (const table of ['settings', 'targets'] as const) {
      const fields = base(table);
      const ok = TABLES[table].record.safeParse({
        ...fields,
        ...envelope,
        id: SINGLETON_IDS[table],
      });
      if (!ok.success) throw ok.error;
      const wrong = TABLES[table].record.safeParse({ ...fields, ...envelope, id: id(99) });
      expect(wrong.success).toBe(false);
    }
  });

  it('a table refinement also runs on the record schema', () => {
    const fields = { ...base('workouts'), status: 'active', endedAt: 5 };
    expect(TABLES.workouts.record.safeParse({ ...fields, ...envelope, id: id(1) }).success).toBe(
      false,
    );
    const ok = TABLES.workouts.record.safeParse({
      ...fields,
      endedAt: null,
      ...envelope,
      id: id(1),
    });
    if (!ok.success) throw ok.error;
  });

  it('the bodyMetrics kind/unit check also runs on the record schema', () => {
    const fields = { ...base('bodyMetrics'), kind: 'weight', measure: { value: 80, unit: 'cm' } };
    const bad = TABLES.bodyMetrics.record.safeParse({ ...fields, ...envelope, id: id(1) });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.path).toEqual(['measure', 'unit']);
    expect(bad.error?.issues[0]?.message).toBe('A weight is measured in kg or lb');
    const ok = TABLES.bodyMetrics.record.safeParse({
      ...fields,
      measure: { value: 80, unit: 'kg' },
      ...envelope,
      id: id(1),
    });
    if (!ok.success) throw ok.error;
  });

  it('the readiness prompt is off by default', () => {
    expect(SETTINGS_DEFAULTS.training.readinessPrompt).toBe(false);
  });

  it('[PG-8] keeps unknown keys inside a gym profile and fills gyms default on older records', () => {
    const withUnknown: Json = {
      ...base('settings'),
      gyms: {
        activeId: DEFAULT_GYM_ID,
        x_gymVersion: 2,
        list: [{ ...gym(1), id: DEFAULT_GYM_ID, x_note: 'basement' }],
      },
    };
    const parsed = TABLES.settings.fields.safeParse(withUnknown);
    if (!parsed.success) throw parsed.error;
    expect(parsed.data.gyms).toMatchObject({
      x_gymVersion: 2,
      list: [{ id: DEFAULT_GYM_ID, x_note: 'basement' }],
    });

    const older: Json = { ...base('settings') };
    delete older['gyms'];
    const defaulted = applyDefaults('settings', older);
    expect(defaulted['gyms']).toEqual(SETTINGS_DEFAULTS.gyms);
    expect(TABLES.settings.fields.safeParse(defaulted).success).toBe(true);
  });

  it('[PG-8] workouts.gymAdapt reports path/message for overlap, keeps unknown keys, and defaults to null', () => {
    const overlap = {
      ...base('workouts'),
      gymAdapt: { gymId: id(1), swappedKeys: [id(2)], leftOutKeys: [id(3), id(2)] },
    };
    const bad = TABLES.workouts.fields.safeParse(overlap);
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.path).toEqual(['gymAdapt', 'leftOutKeys', 1]);
    expect(bad.error?.issues[0]?.message).toBe(
      'A slot key is either swapped or left out, not both',
    );

    const withUnknown = {
      ...base('workouts'),
      gymAdapt: { gymId: id(1), swappedKeys: [id(2)], leftOutKeys: [], x_source: 'auto' },
    };
    const parsed = TABLES.workouts.fields.safeParse(withUnknown);
    if (!parsed.success) throw parsed.error;
    expect(parsed.data.gymAdapt).toMatchObject({ gymId: id(1), x_source: 'auto' });

    const older: Json = { ...base('workouts') };
    delete older['gymAdapt'];
    const defaulted = applyDefaults('workouts', older);
    expect(defaulted['gymAdapt']).toBeNull();
    expect(TABLES.workouts.fields.safeParse(defaulted).success).toBe(true);
  });

  it('keeps unknown fields at the top level and in nested objects', () => {
    const fields: Json = { ...base('waterLogs'), x_new: { a: 1 } };
    (fields['amount'] as Json)['x_precise'] = true;
    const parsed = TABLES.waterLogs.fields.safeParse(fields);
    if (!parsed.success) throw parsed.error;
    expect(parsed.data).toMatchObject({ x_new: { a: 1 }, amount: { x_precise: true } });
  });

  it('rejects an optional (absent) known field: null, [] or empty text is required instead', () => {
    const fields = base('customFoods');
    delete fields['brand'];
    expect(valid('customFoods', fields)).toBe(false);
  });
});
