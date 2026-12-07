/**
 * The defaults of the singleton tables `settings` and `targets` (§3.5, §4.7) and the helper that fills them in, without
 * Zod (B4c). They are defined here once: the table modules import them for `defineTable`, `registry.applyDefaults`
 * delegates to {@link applyDefaultsFrom}, and the first render reads them through `@castiron/core/schema/base`
 * without loading Zod or a table schema. Keep this module free of Zod: only type imports from `common.ts` and the
 * table modules (`base.test.ts` and `npm run check:bundle` check it).
 */
import type { MassUnit } from './common.ts';
import type { SettingsFields } from './tables/settings.ts';
import type { TargetsFields } from './tables/targets.ts';
import { APPARATUS, GYM_EQUIPMENT, REST_DEFAULTS_SEC } from './values.ts';

/** Deep-freezes a JSON-like value, so shared defaults cannot be mutated by accident. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

// --- settings (moved from tables/settings.ts) --------------------------------------------------------------------

/** Fixed ids of the default diary sections, so two fresh installs converge on the same sections. */
export const DEFAULT_SECTION_IDS = {
  breakfast: '00000000-0000-4000-8000-000000000101',
  lunch: '00000000-0000-4000-8000-000000000102',
  dinner: '00000000-0000-4000-8000-000000000103',
  snacks: '00000000-0000-4000-8000-000000000104',
} as const;

/** Fixed id of the default barbell. */
export const DEFAULT_BAR_ID = '00000000-0000-4000-8000-000000000201';
/** Fixed id of the default gym profile. */
export const DEFAULT_GYM_ID = '00000000-0000-4000-8000-000000000301';

const kg = (value: number): { value: number; unit: MassUnit } => ({ value, unit: 'kg' });

/** The settings a new install starts with (metric; onboarding offers imperial). */
export const SETTINGS_DEFAULTS = {
  profile: {
    equationSex: null,
    birthYearMonth: null,
    heightCm: null,
    activityPal: null,
    lifeStage: 'none',
  },
  units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' },
  diary: {
    mode: 'sections',
    sections: [
      { id: DEFAULT_SECTION_IDS.breakfast, name: 'Breakfast', startsAt: '05:00' },
      { id: DEFAULT_SECTION_IDS.lunch, name: 'Lunch', startsAt: '11:00' },
      { id: DEFAULT_SECTION_IDS.dinner, name: 'Dinner', startsAt: '16:00' },
      { id: DEFAULT_SECTION_IDS.snacks, name: 'Snacks', startsAt: '20:00' },
    ],
    showRemaining: true,
    microsShown: [
      'fiberG',
      'sugarsG',
      'addedSugarsG',
      'sodiumMg',
      'satFatG',
      'cholesterolMg',
      'potassiumMg',
      'calciumMg',
      'ironMg',
      'vitaminCMg',
      'vitaminDMcg',
    ],
    waterPresets: [{ value: 250, unit: 'ml' }],
  },
  training: {
    effort: 'rir',
    autoStartRest: true,
    wakeLock: true,
    haptics: true,
    sound: false,
    weekStart: 1,
    readinessPrompt: false,
  },
  restDefaults: { ...REST_DEFAULTS_SEC },
  equipment: {
    bars: [{ id: DEFAULT_BAR_ID, name: 'Barbell', weight: kg(20) }],
    plates: [
      { weight: kg(25), pairs: 4 },
      { weight: kg(20), pairs: 2 },
      { weight: kg(15), pairs: 2 },
      { weight: kg(10), pairs: 2 },
      { weight: kg(5), pairs: 2 },
      { weight: kg(2.5), pairs: 2 },
      { weight: kg(1.25), pairs: 2 },
    ],
    collars: null,
    dumbbells: [],
  },
  wellbeing: { numbersLight: false },
  privacy: { offLookups: 'ask' },
  onboardingCompletedAt: null,
  recoveryKitCheckedAt: null,
  freshnessResets: {},
  gyms: {
    activeId: DEFAULT_GYM_ID,
    list: [
      {
        id: DEFAULT_GYM_ID,
        name: 'Gym',
        equipment: [...GYM_EQUIPMENT],
        apparatus: [...APPARATUS],
      },
    ],
  },
} as const satisfies SettingsFields;

// --- targets (moved from tables/targets.ts) ----------------------------------------------------------------------

/** The targets a new install starts with; onboarding fills in the rest. */
export const TARGETS_DEFAULTS = {
  mode: 'adaptive',
  goal: 'maintain',
  ratePctPerWeek: 0.5,
  goalWeight: null,
  macros: { preset: 'balanced', custom: null, leanMassMode: false },
  staticExercise: 'palIncludesExercise',
  manual: null,
  checkInWeekday: 1,
  trainingDayShift: { enabled: false, pct: 10 },
  waterMl: null,
  belowFloorAck: false,
} as const satisfies TargetsFields;

// Frozen here, as `defineTable` freezes every table's defaults, so they are frozen before any table module loads.
deepFreeze(SETTINGS_DEFAULTS);
deepFreeze(TARGETS_DEFAULTS);

// --- read-time defaults (moved from registry.ts) -----------------------------------------------------------------

function cloneJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cloneJson) as T;
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) out[key] = cloneJson(child);
    return out as T;
  }
  return value;
}

/**
 * Fills the fields `record` lacks with `defaults` (a table's `defaults`, §4.7), for reads, which don't parse.
 * Present keys are never changed, including `null`s. Returns `record` itself when nothing is missing, otherwise
 * a shallow copy with fresh copies of the defaults. `registry.applyDefaults(table, record)` is this with the table's
 * defaults; the first render calls it directly with {@link SETTINGS_DEFAULTS} or {@link TARGETS_DEFAULTS}.
 */
export function applyDefaultsFrom<R extends object>(
  defaults: Readonly<Record<string, unknown>>,
  record: R,
): R {
  let out: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(defaults)) {
    if (!Object.hasOwn(record, key)) {
      const copy: Record<string, unknown> = out ?? { ...(record as Record<string, unknown>) };
      copy[key] = cloneJson(value);
      out = copy;
    }
  }
  return (out ?? record) as R;
}
