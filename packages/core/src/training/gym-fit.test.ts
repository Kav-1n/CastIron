import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  APPARATUS,
  EQUIPMENT,
  GYM_EQUIPMENT,
  LOAD_TYPES,
  MOVEMENT_PATTERNS,
  MUSCLES,
  SETTINGS_DEFAULTS,
  type Apparatus,
  type Equipment,
  type GymEquipment,
  type GymProfile,
  type GymSettings,
  type LoadType,
  type Muscle,
} from '../schema/index.ts';
import { canonicalJson } from '../sync/canonical.ts';
import {
  activeGym,
  BARBELL_PROGRAM_REQUIREMENT,
  BODYWEIGHT_REP_MAX,
  BODYWEIGHT_REP_MIN,
  bodyweightRepTarget,
  canonicalGym,
  COMPOUND_MOVEMENT_PATTERNS,
  customExerciseCandidate,
  fitsGym,
  GYM_PRESET_IDS,
  GYM_PRESETS,
  gymFromPreset,
  meetsRequirement,
  missingFor,
  presetOf,
  rankSubstitutes,
  SUBSTITUTE_LOAD_TYPE_GROUPS,
  SUBSTITUTE_WEIGHTS,
  type GymLike,
  type GymPresetId,
  type SubstitutionCandidate,
} from './gym-fit.ts';

function ex(id: string, overrides: Partial<SubstitutionCandidate> = {}): SubstitutionCandidate {
  return {
    id,
    name: id,
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    unilateral: false,
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    needs: [],
    ...overrides,
  };
}

const SYNTHETIC_CATALOG: readonly SubstitutionCandidate[] = [
  ex('fx:Barbell_Bench_Press_-_Medium_Grip', {
    name: 'Barbell Bench Press',
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    needs: ['rack', 'bench'],
  }),
  ex('fx:Dumbbell_Bench_Press', {
    name: 'Dumbbell Bench Press',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    needs: ['bench'],
  }),
  ex('fx:Machine_Bench_Press', {
    name: 'Machine Bench Press',
    equipment: 'machine',
    loadType: 'stack',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    needs: [],
  }),
  ex('fx:Pushups', {
    name: 'Pushups',
    equipment: 'bodyweight',
    loadType: 'bodyweight',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    needs: [],
  }),
  ex('fx:Barbell_Squat', {
    name: 'Barbell Squat',
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes', 'hamstrings'],
    level: 'intermediate',
    needs: ['rack'],
  }),
  ex('fx:Smith_Machine_Squat', {
    name: 'Smith Machine Squat',
    equipment: 'smith',
    loadType: 'plateLoaded',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes', 'hamstrings'],
    needs: [],
  }),
  ex('fx:Goblet_Squat', {
    name: 'Goblet Squat',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    needs: [],
  }),
  ex('fx:Bodyweight_Squat', {
    name: 'Bodyweight Squat',
    equipment: 'bodyweight',
    loadType: 'none',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    needs: [],
  }),
  ex('fx:Glute_Squat', {
    name: 'Glute Dominant Squat',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'squat',
    primaryMuscles: ['glutes'],
    secondaryMuscles: ['hamstrings'],
    needs: [],
  }),
  ex('fx:Barbell_Curl', {
    name: 'Barbell Curl',
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'isolationUpper',
    primaryMuscles: ['biceps'],
    secondaryMuscles: ['forearms'],
    mechanic: 'isolation',
    force: 'pull',
    needs: [],
  }),
  ex('fx:Dumbbell_Bicep_Curl', {
    name: 'Dumbbell Bicep Curl',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'isolationUpper',
    primaryMuscles: ['biceps'],
    secondaryMuscles: ['forearms'],
    unilateral: true,
    mechanic: 'isolation',
    force: 'pull',
    needs: [],
  }),
  ex('fx:Side_Lateral_Raise', {
    name: 'Side Lateral Raise',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'isolationUpper',
    primaryMuscles: ['shoulders'],
    secondaryMuscles: [],
    mechanic: 'isolation',
    force: 'push',
    needs: [],
  }),
  ex('fx:Box_Jump_Sprint', {
    name: 'Box Jump Sprint',
    equipment: 'bodyweight',
    loadType: 'none',
    movementPattern: 'conditioning',
    primaryMuscles: ['quadriceps', 'glutes'],
    secondaryMuscles: ['calves'],
    needs: [],
  }),
  ex('fx:Bike_Interval', {
    name: 'Bike Interval',
    equipment: 'other',
    loadType: 'none',
    movementPattern: 'conditioning',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: [],
    mechanic: null,
    force: null,
    needs: [],
  }),
  ex('fx:Row_Sprint', {
    name: 'Row Sprint',
    equipment: 'other',
    loadType: 'none',
    movementPattern: 'conditioning',
    primaryMuscles: ['lats'],
    secondaryMuscles: [],
    mechanic: null,
    force: null,
    needs: [],
  }),
  ex('fx:Hip_Opener', {
    name: 'Hip Opener',
    equipment: 'bodyweight',
    loadType: 'none',
    movementPattern: 'mobility',
    primaryMuscles: ['quadriceps', 'glutes'],
    secondaryMuscles: [],
    mechanic: null,
    force: 'static',
    needs: [],
  }),
  ex('fx:Quad_Stretch', {
    name: 'Quad Stretch',
    equipment: 'bodyweight',
    loadType: 'none',
    movementPattern: 'mobility',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: [],
    mechanic: null,
    force: 'static',
    needs: [],
  }),
  ex('fx:Expert_Pistol_Squat', {
    name: 'Expert Pistol Squat',
    equipment: 'bodyweight',
    loadType: 'bodyweight',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    unilateral: true,
    level: 'expert',
    needs: [],
  }),
  ex('fx:Pullups', {
    name: 'Pullups',
    equipment: 'bodyweight',
    loadType: 'bodyweight',
    movementPattern: 'verticalPull',
    primaryMuscles: ['lats'],
    secondaryMuscles: ['biceps', 'middle-back'],
    force: 'pull',
    needs: ['pullUpBar'],
  }),
  ex('fx:Dips_-_Chest_Version', {
    name: 'Chest Dips',
    equipment: 'bodyweight',
    loadType: 'bodyweight',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    needs: ['dipBars'],
  }),
  ex('fx:Same_Name_B', {
    name: 'Cable Press',
    equipment: 'cable',
    loadType: 'stack',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    needs: [],
  }),
  ex('fx:Same_Name_A', {
    name: 'Cable Press',
    equipment: 'cable',
    loadType: 'stack',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    needs: [],
  }),
  ex('fx:Case_Lower', {
    name: 'ab press',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: [],
    needs: [],
  }),
  ex('fx:Case_Upper', {
    name: 'Zercher press',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: [],
    needs: [],
  }),
  customExerciseCandidate('00000000-0000-4000-8000-000000000901', {
    name: 'My Floor Press',
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    muscles: { primary: ['chest'], secondary: ['triceps'] },
    unilateral: false,
  }),
];

const byId = (id: string): SubstitutionCandidate => {
  const found = SYNTHETIC_CATALOG.find((item) => item.id === id);
  if (!found) throw new Error(`Missing synthetic fixture: ${id}`);
  return found;
};

const FULL_GYM: GymLike = GYM_PRESETS.fullGym;
const EMPTY_GYM: GymLike = { equipment: [], apparatus: [] };

const gymArb: fc.Arbitrary<GymLike> = fc.record({
  equipment: fc.shuffledSubarray([...GYM_EQUIPMENT]),
  apparatus: fc.shuffledSubarray([...APPARATUS]),
});

const NAME_POOL = [
  'Alpha',
  'beta',
  'Zercher',
  'ab',
  'Press',
  'Row',
  'Squat',
  'Übung',
  'Αλφα',
] as const;

const candidateArb = (idArb: fc.Arbitrary<string>): fc.Arbitrary<SubstitutionCandidate> =>
  fc.record({
    id: idArb,
    name: fc.oneof(
      { weight: 3, arbitrary: fc.constantFrom(...NAME_POOL) },
      { weight: 1, arbitrary: fc.string({ unit: 'grapheme', minLength: 1, maxLength: 12 }) },
    ),
    equipment: fc.constantFrom(...EQUIPMENT),
    loadType: fc.constantFrom(...LOAD_TYPES),
    movementPattern: fc.option(fc.constantFrom(...MOVEMENT_PATTERNS), { nil: null, freq: 5 }),
    primaryMuscles: fc.shuffledSubarray([...MUSCLES], { minLength: 0, maxLength: 3 }),
    secondaryMuscles: fc.shuffledSubarray([...MUSCLES], { minLength: 0, maxLength: 3 }),
    unilateral: fc.boolean(),
    mechanic: fc.constantFrom('compound', 'isolation', null, undefined),
    force: fc.constantFrom('push', 'pull', 'static', null, undefined),
    level: fc.constantFrom('beginner', 'intermediate', 'expert', null, undefined),
    needs: fc.option(fc.shuffledSubarray([...APPARATUS]), { nil: undefined, freq: 4 }),
  });

describe('[PG-8] gym presets, canonicalGym, activeGym and requirements', () => {
  it('[PG-8] exported heuristic and preset constants are deep-frozen', () => {
    expect(Object.isFrozen(GYM_PRESET_IDS)).toBe(true);
    expect(Object.isFrozen(GYM_PRESETS)).toBe(true);
    expect(Object.isFrozen(GYM_PRESETS.bodyweight.offered)).toBe(true);
    expect(Object.isFrozen(BARBELL_PROGRAM_REQUIREMENT)).toBe(true);
    expect(Object.isFrozen(BARBELL_PROGRAM_REQUIREMENT.apparatus)).toBe(true);
    expect(Object.isFrozen(COMPOUND_MOVEMENT_PATTERNS)).toBe(true);
    expect(Object.isFrozen(SUBSTITUTE_WEIGHTS)).toBe(true);
    expect(Object.isFrozen(SUBSTITUTE_LOAD_TYPE_GROUPS)).toBe(true);
  });

  it('[PG-8] [ON-3] round-trips every preset and respects offered extras', () => {
    const id = '00000000-0000-4000-8000-000000000501';
    for (const presetId of GYM_PRESET_IDS) {
      const gym = gymFromPreset(presetId, { id, name: presetId });
      expect(presetOf(gym)).toBe(presetId);
      expect(gym).toEqual(canonicalGym(gym));
    }

    const bwNoBar = gymFromPreset('bodyweight', { id, name: 'BW' });
    expect(bwNoBar.equipment).toEqual([]);
    expect(bwNoBar.apparatus).toEqual([]);
    expect(presetOf(bwNoBar)).toBe('bodyweight');

    const bwWithBar = gymFromPreset('bodyweight', {
      id,
      name: 'BW+',
      extras: ['pullUpBar', 'pullUpBar', 'bench', 'barbell'],
    });
    expect(bwWithBar.equipment).toEqual([]);
    expect(bwWithBar.apparatus).toEqual(['pullUpBar']);
    expect(presetOf(bwWithBar)).toBe('bodyweight');

    // Extras outside offered are ignored on other presets too.
    const dbIgnored = gymFromPreset('dumbbellsBench', {
      id,
      name: 'DB',
      extras: ['rack', 'pullUpBar', 'barbell'],
    });
    expect(dbIgnored.equipment).toEqual(['dumbbell']);
    expect(dbIgnored.apparatus).toEqual(['bench']);

    // Unrecognized combinations return null; out-of-order / duplicate lists still match.
    expect(presetOf({ equipment: [], apparatus: ['bench'] })).toBeNull();
    expect(presetOf({ equipment: ['kettlebell'], apparatus: [] })).toBeNull();
    expect(
      presetOf({
        equipment: ['band', 'dumbbell', 'barbell', 'band'],
        apparatus: ['pullUpBar', 'rack', 'bench'],
      }),
    ).toBe('homeGym');

    expect(() => gymFromPreset('constructor' as GymPresetId, { id, name: 'Bad' })).toThrow(
      RangeError,
    );
  });

  it('[PG-8] canonicalGym deduplicates, orders canonically, keeps unknown keys and does not mutate input', () => {
    const input = {
      id: '00000000-0000-4000-8000-000000000502',
      name: 'Garage',
      equipment: ['other', 'barbell', 'dumbbell', 'barbell'] as GymEquipment[],
      apparatus: ['dipBars', 'rack', 'dipBars'] as Apparatus[],
      x_custom: 42,
    };
    const snapshot = JSON.stringify(input);
    const out = canonicalGym(input);
    expect(out.equipment).toEqual(['barbell', 'dumbbell', 'other']);
    expect(out.apparatus).toEqual(['rack', 'dipBars']);
    expect(out.x_custom).toBe(42);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it('[PG-8] activeGym resolves activeId, falls back to list[0], then SETTINGS_DEFAULTS, returning a copy', () => {
    const g1: GymProfile = {
      id: '00000000-0000-4000-8000-000000000601',
      name: 'One',
      equipment: ['dumbbell'],
      apparatus: ['bench'],
    };
    const g2: GymProfile = {
      id: '00000000-0000-4000-8000-000000000602',
      name: 'Two',
      equipment: ['barbell'],
      apparatus: ['rack'],
    };

    const hit = activeGym({ activeId: g2.id, list: [g1, g2] });
    expect(hit).toEqual(g2);
    hit.equipment.push('cable');
    expect(g2.equipment).toEqual(['barbell']);

    expect(activeGym({ activeId: '00000000-0000-4000-8000-000000000699', list: [g1, g2] })).toEqual(
      g1,
    );
    expect(activeGym({ activeId: g1.id, list: [] })).toEqual(SETTINGS_DEFAULTS.gyms.list[0]);
    const missingList = { activeId: 'x' } as unknown as GymSettings;
    expect(activeGym(missingList)).toEqual(SETTINGS_DEFAULTS.gyms.list[0]);
    expect(activeGym(null)).toEqual(SETTINGS_DEFAULTS.gyms.list[0]);
    expect(activeGym(undefined)).toEqual(SETTINGS_DEFAULTS.gyms.list[0]);
  });

  it('[PG-8] [ON-3] meetsRequirement checks BARBELL_PROGRAM_REQUIREMENT', () => {
    expect(meetsRequirement(GYM_PRESETS.fullGym, BARBELL_PROGRAM_REQUIREMENT)).toBe(true);
    expect(meetsRequirement(GYM_PRESETS.homeGym, BARBELL_PROGRAM_REQUIREMENT)).toBe(true);
    expect(meetsRequirement(GYM_PRESETS.dumbbellsBench, BARBELL_PROGRAM_REQUIREMENT)).toBe(false);
    expect(meetsRequirement(GYM_PRESETS.bodyweight, BARBELL_PROGRAM_REQUIREMENT)).toBe(false);
    expect(
      meetsRequirement(
        { equipment: ['barbell'], apparatus: ['rack'] },
        BARBELL_PROGRAM_REQUIREMENT,
      ),
    ).toBe(false);
    expect(
      meetsRequirement(
        { equipment: ['barbell'], apparatus: ['bench'] },
        BARBELL_PROGRAM_REQUIREMENT,
      ),
    ).toBe(false);
    expect(meetsRequirement(null, BARBELL_PROGRAM_REQUIREMENT)).toBe(true);
  });
});

describe('[PG-8] fitsGym and missingFor', () => {
  const cases: readonly {
    label: string;
    exercise: { equipment: Equipment; needs?: readonly Apparatus[] };
    gym: GymLike | null;
    fits: boolean;
    missing: { equipment: GymEquipment[]; apparatus: Apparatus[] };
  }[] = [
    {
      label: 'bodyweight without needs fits an empty gym',
      exercise: { equipment: 'bodyweight' },
      gym: EMPTY_GYM,
      fits: true,
      missing: { equipment: [], apparatus: [] },
    },
    {
      label: 'bodyweight with needs requires apparatus',
      exercise: { equipment: 'bodyweight', needs: ['pullUpBar'] },
      gym: EMPTY_GYM,
      fits: false,
      missing: { equipment: [], apparatus: ['pullUpBar'] },
    },
    {
      label: 'other equipment requires the other tick',
      exercise: { equipment: 'other', needs: [] },
      gym: { equipment: ['barbell'], apparatus: [] },
      fits: false,
      missing: { equipment: ['other'], apparatus: [] },
    },
    {
      label: 'other equipment fits when ticked',
      exercise: { equipment: 'other' },
      gym: { equipment: ['other'], apparatus: [] },
      fits: true,
      missing: { equipment: [], apparatus: [] },
    },
    {
      label: 'needs must be a subset of apparatus; missing returned in canonical order',
      exercise: { equipment: 'barbell', needs: ['bench', 'rack', 'bench'] },
      gym: { equipment: [], apparatus: [] },
      fits: false,
      missing: { equipment: ['barbell'], apparatus: ['rack', 'bench'] },
    },
    {
      label: 'null gym fits any exercise',
      exercise: { equipment: 'barbell', needs: ['rack', 'bench'] },
      gym: null,
      fits: true,
      missing: { equipment: [], apparatus: [] },
    },
  ];

  for (const row of cases) {
    it(`[PG-8] ${row.label}`, () => {
      expect(fitsGym(row.exercise, row.gym)).toBe(row.fits);
      expect(missingFor(row.exercise, row.gym)).toEqual(row.missing);
      const isEmpty = row.missing.equipment.length === 0 && row.missing.apparatus.length === 0;
      expect(isEmpty).toBe(row.fits);
    });
  }
});

describe('[PG-8] [TR-8] customExerciseCandidate and rankSubstitutes', () => {
  it('[PG-8] customExerciseCandidate maps a custom exercise cleanly without aliasing arrays', () => {
    const record = {
      name: 'Landmine Press',
      equipment: 'barbell' as const,
      loadType: 'barbell' as const,
      muscles: { primary: ['shoulders'] as Muscle[], secondary: ['triceps'] as Muscle[] },
      unilateral: true,
    };
    const cand = customExerciseCandidate('00000000-0000-4000-8000-000000000701', record);
    expect(cand).toEqual({
      id: 'custom:00000000-0000-4000-8000-000000000701',
      name: 'Landmine Press',
      equipment: 'barbell',
      loadType: 'barbell',
      movementPattern: null,
      primaryMuscles: ['shoulders'],
      secondaryMuscles: ['triceps'],
      unilateral: true,
      mechanic: null,
      force: null,
      level: null,
      needs: [],
    });
    record.muscles.primary.push('chest');
    expect(cand.primaryMuscles).toEqual(['shoulders']);
  });

  it('[PG-8] [TR-8] computes the hand-worked barbell vs dumbbell bench score (95) and rounding (13.33)', () => {
    const bbBench = byId('fx:Barbell_Bench_Press_-_Medium_Grip');
    const dbBench = byId('fx:Dumbbell_Bench_Press');
    const [top] = rankSubstitutes(bbBench, [dbBench], FULL_GYM);
    // 40 (primary 1/1) + 15 (secondary 1/1) + 15 (mechanic) + 10 (unilateral) + 10 (force) + 5 (same freeWeight group) = 95
    expect(top).toEqual({ id: dbBench.id, fits: true, score: 95, reason: 'samePattern' });

    // Primary Jaccard 1/3 -> 13.333... of 40; secondary both empty -> 15; mechanic/force null -> 0;
    // unilateral different -> 0; loadType different groups (barbell vs stack) -> 0.
    // Total = 13.333... + 15 = 28.333... -> 28.33.
    const target = ex('fx:Target_Third', {
      movementPattern: 'horizontalPush',
      primaryMuscles: ['chest', 'shoulders'],
      secondaryMuscles: [],
      unilateral: false,
      mechanic: null,
      force: null,
      loadType: 'barbell',
    });
    const cand = ex('fx:Cand_Third', {
      movementPattern: 'horizontalPush',
      primaryMuscles: ['chest', 'triceps'],
      secondaryMuscles: [],
      unilateral: true,
      mechanic: null,
      force: null,
      loadType: 'stack',
    });
    const [rounded] = rankSubstitutes(target, [cand], FULL_GYM);
    expect(rounded?.score).toBe(28.33);

    // Primary both empty on compound samePattern yields finite 0 for primary Jaccard.
    const emptyPrimaryA = ex('fx:EmptyA', {
      movementPattern: 'squat',
      primaryMuscles: [],
      secondaryMuscles: [],
      mechanic: undefined,
      force: undefined,
      loadType: 'barbell',
    });
    const emptyPrimaryB = ex('fx:EmptyB', {
      movementPattern: 'squat',
      primaryMuscles: [],
      secondaryMuscles: [],
      mechanic: undefined,
      force: undefined,
      loadType: 'barbell',
    });
    const [emptyRes] = rankSubstitutes(emptyPrimaryA, [emptyPrimaryB], FULL_GYM);
    // 0 (primary) + 15 (secondary both empty) + 0 + 10 (unilateral) + 0 + 10 (same loadType) = 35
    expect(emptyRes).toEqual({ id: 'fx:EmptyB', fits: true, score: 35, reason: 'samePattern' });

    // Prototype-safe loadType group lookup when an unknown loadType arrives at runtime.
    const protoCand = ex('fx:ProtoLoad', {
      movementPattern: 'horizontalPush',
      primaryMuscles: ['chest'],
      secondaryMuscles: [],
      loadType: 'constructor' as LoadType,
      mechanic: null,
      force: null,
      unilateral: true,
    });
    const [protoRes] = rankSubstitutes(
      ex('fx:ProtoTarget', {
        movementPattern: 'horizontalPush',
        primaryMuscles: ['chest'],
        secondaryMuscles: [],
        loadType: 'barbell',
        mechanic: null,
        force: null,
        unilateral: false,
      }),
      [protoCand],
      FULL_GYM,
    );
    // 40 (primary) + 15 (secondary) + 0 (loadType) = 55
    expect(protoRes?.score).toBe(55);
  });

  it('[PG-8] [TR-8] enforces tier rules for compound, isolation, conditioning, mobility and custom exercises', () => {
    // Isolation without shared primary is excluded (curl vs lateral raise).
    const curl = byId('fx:Barbell_Curl');
    const curlSubs = rankSubstitutes(curl, SYNTHETIC_CATALOG, FULL_GYM);
    expect(curlSubs.map((s) => s.id)).toContain('fx:Dumbbell_Bicep_Curl');
    expect(curlSubs.map((s) => s.id)).not.toContain('fx:Side_Lateral_Raise');
    expect(curlSubs.find((s) => s.id === 'fx:Dumbbell_Bicep_Curl')?.reason).toBe('samePattern');

    // Compound samePattern qualifies even without a shared primary muscle.
    const squat = byId('fx:Barbell_Squat');
    const squatSubs = rankSubstitutes(squat, SYNTHETIC_CATALOG, FULL_GYM, { limit: Infinity });
    expect(squatSubs.find((s) => s.id === 'fx:Glute_Squat')?.reason).toBe('samePattern');

    // Conditioning and mobility candidates are excluded for a squat target despite sharing quadriceps.
    expect(squatSubs.map((s) => s.id)).not.toContain('fx:Box_Jump_Sprint');
    expect(squatSubs.map((s) => s.id)).not.toContain('fx:Hip_Opener');

    // Conditioning target matches conditioning candidate with shared primary (samePattern),
    // excludes conditioning without shared primary, and allows non-conditioning with shared primary (sharedPrimary).
    const sprint = byId('fx:Box_Jump_Sprint');
    const sprintSubs = rankSubstitutes(sprint, SYNTHETIC_CATALOG, FULL_GYM, { limit: Infinity });
    expect(sprintSubs.find((s) => s.id === 'fx:Bike_Interval')?.reason).toBe('samePattern');
    expect(sprintSubs.map((s) => s.id)).not.toContain('fx:Row_Sprint');
    expect(sprintSubs.find((s) => s.id === 'fx:Bodyweight_Squat')?.reason).toBe('sharedPrimary');
    expect(sprintSubs.map((s) => s.id)).not.toContain('fx:Hip_Opener');

    // Mobility target matches mobility candidate with shared primary as samePattern.
    const hipOpener = byId('fx:Hip_Opener');
    const mobSubs = rankSubstitutes(hipOpener, SYNTHETIC_CATALOG, FULL_GYM, { limit: Infinity });
    expect(mobSubs.find((s) => s.id === 'fx:Quad_Stretch')?.reason).toBe('samePattern');

    // Custom exercise (movementPattern: null) lands in sharedPrimary only.
    const bench = byId('fx:Barbell_Bench_Press_-_Medium_Grip');
    const benchSubs = rankSubstitutes(bench, SYNTHETIC_CATALOG, FULL_GYM, { limit: Infinity });
    const customSub = benchSubs.find((s) => s.id.startsWith('custom:'));
    expect(customSub?.reason).toBe('sharedPrimary');
  });

  it('[PG-8] [TR-8] breaks ties by name then id in UTF-16 code-unit order and respects options', () => {
    const bench = byId('fx:Barbell_Bench_Press_-_Medium_Grip');
    // 'Zercher press' (Z=90) must sort before 'ab press' (a=97); same-name candidates tie-break by id.
    const tied = rankSubstitutes(
      bench,
      [
        byId('fx:Case_Lower'),
        byId('fx:Case_Upper'),
        byId('fx:Same_Name_B'),
        byId('fx:Same_Name_A'),
      ],
      FULL_GYM,
      { limit: Infinity },
    );
    const zercherIdx = tied.findIndex((s) => s.id === 'fx:Case_Upper');
    const abIdx = tied.findIndex((s) => s.id === 'fx:Case_Lower');
    expect(zercherIdx).toBeGreaterThanOrEqual(0);
    expect(zercherIdx).toBeLessThan(abIdx);

    const sameAIdx = tied.findIndex((s) => s.id === 'fx:Same_Name_A');
    const sameBIdx = tied.findIndex((s) => s.id === 'fx:Same_Name_B');
    expect(sameAIdx).toBeGreaterThanOrEqual(0);
    expect(sameAIdx).toBeLessThan(sameBIdx);

    // limit edge cases
    expect(rankSubstitutes(bench, SYNTHETIC_CATALOG, FULL_GYM, { limit: 0 })).toEqual([]);
    expect(rankSubstitutes(bench, SYNTHETIC_CATALOG, FULL_GYM, { limit: -1 })).toEqual([]);
    expect(rankSubstitutes(bench, SYNTHETIC_CATALOG, FULL_GYM, { limit: Number.NaN })).toEqual([]);
    expect(rankSubstitutes(bench, SYNTHETIC_CATALOG, FULL_GYM, { limit: 2.7 })).toHaveLength(2);
    expect(
      rankSubstitutes(bench, SYNTHETIC_CATALOG, FULL_GYM, { limit: Number.POSITIVE_INFINITY })
        .length,
    ).toBeGreaterThan(2);
    expect(rankSubstitutes(bench, SYNTHETIC_CATALOG, FULL_GYM, { minScore: Number.NaN })).toEqual(
      [],
    );

    // includeUnavailable reports non-fitting candidates with fits: false and does not affect order.
    const bwOnly = rankSubstitutes(bench, SYNTHETIC_CATALOG, EMPTY_GYM, {
      includeUnavailable: false,
      limit: Infinity,
    });
    expect(bwOnly.every((s) => s.fits)).toBe(true);
    expect(bwOnly.map((s) => s.id)).toEqual(['fx:Pushups']);

    const withUnavail = rankSubstitutes(bench, SYNTHETIC_CATALOG, EMPTY_GYM, {
      includeUnavailable: true,
      limit: Infinity,
    });
    expect(withUnavail[0]).toEqual({
      id: 'fx:Dumbbell_Bench_Press',
      fits: false,
      score: 95,
      reason: 'samePattern',
    });
    expect(withUnavail.find((s) => s.id === 'fx:Pushups')?.fits).toBe(true);

    // exclude accepts a Set; candidates accepts Map.values(); duplicate ids keep the first occurrence.
    const dupFirst = ex('fx:Dup', { name: 'Dup First', equipment: 'barbell', loadType: 'barbell' });
    const dupSecond = ex('fx:Dup', {
      name: 'Dup Second',
      equipment: 'bodyweight',
      loadType: 'bodyweight',
    });
    expect(rankSubstitutes(bench, [dupFirst, dupSecond], EMPTY_GYM)).toEqual([]);

    const excluded = rankSubstitutes(
      bench,
      new Map(SYNTHETIC_CATALOG.map((c) => [c.id, c])).values(),
      FULL_GYM,
      { exclude: new Set(['fx:Dumbbell_Bench_Press']), minScore: 85, limit: Infinity },
    );
    expect(excluded.map((s) => s.id)).not.toContain('fx:Dumbbell_Bench_Press');
    expect(excluded.every((s) => s.score >= 85)).toBe(true);
  });

  it('[PG-8] handles 2,000 synthetic candidates cleanly', () => {
    const bench = byId('fx:Barbell_Bench_Press_-_Medium_Grip');
    const many = Array.from({ length: 2000 }, (_, i) =>
      ex(`fx:Bulk_${String(i).padStart(4, '0')}`, {
        name: `Press ${String(i)}`,
        equipment: i % 2 === 0 ? 'dumbbell' : 'cable',
        loadType: i % 2 === 0 ? 'dumbbell' : 'stack',
      }),
    );
    const top10 = rankSubstitutes(bench, many, FULL_GYM, { limit: 10 });
    expect(top10).toHaveLength(10);
    expect(top10[0]?.score).toBe(95);
  });
});

describe('[PG-8] bodyweightRepTarget', () => {
  it('[PG-8] clamps slotMin to [8, 15] and sets max to 15', () => {
    expect(BODYWEIGHT_REP_MIN).toBe(8);
    expect(BODYWEIGHT_REP_MAX).toBe(15);
    expect(bodyweightRepTarget(null)).toEqual({ min: 8, max: 15 });
    expect(bodyweightRepTarget(undefined)).toEqual({ min: 8, max: 15 });
    expect(bodyweightRepTarget(5)).toEqual({ min: 8, max: 15 });
    expect(bodyweightRepTarget(10)).toEqual({ min: 10, max: 15 });
    expect(bodyweightRepTarget(20)).toEqual({ min: 15, max: 15 });
    expect(bodyweightRepTarget(Number.POSITIVE_INFINITY)).toEqual({ min: 15, max: 15 });
    expect(bodyweightRepTarget(Number.NEGATIVE_INFINITY)).toEqual({ min: 8, max: 15 });
    expect(bodyweightRepTarget(Number.NaN)).toEqual({ min: 8, max: 15 });
    expect(bodyweightRepTarget(8.5)).toEqual({ min: 9, max: 15 });
    expect(bodyweightRepTarget(14.4)).toEqual({ min: 14, max: 15 });
    expect(bodyweightRepTarget(14.6)).toEqual({ min: 15, max: 15 });
  });
});

describe('[PG-8] [TR-8] property tests for gym-fit', () => {
  it('[PG-8] [TR-8] rankSubstitutes invariants: fit, exclusion, uniqueness, permutation invariance, order and score bounds', () => {
    const poolArb = fc
      .uniqueArray(fc.integer({ min: 1, max: 500 }), { minLength: 2, maxLength: 24 })
      .chain((nums) =>
        fc.tuple(
          ...nums.map((n) => candidateArb(fc.constant(`fx:Ex_${String(n).padStart(3, '0')}`))),
        ),
      );

    fc.assert(
      fc.property(
        poolArb,
        gymArb,
        fc.boolean(),
        fc.subarray(
          Array.from({ length: 12 }, (_, i) => `fx:Ex_${String(i + 1).padStart(3, '0')}`),
        ),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 30 }),
        (pool, gym, includeUnavailable, exclude, minScore, seed) => {
          const [target, ...rest] = pool;
          if (!target) return;
          const byIdMap = new Map(rest.map((c) => [c.id, c]));
          const excludeSet = new Set(exclude);

          const result = rankSubstitutes(target, rest, gym, {
            includeUnavailable,
            exclude,
            minScore,
            limit: Number.POSITIVE_INFINITY,
          });

          const seen = new Set<string>();
          for (const item of result) {
            expect(item.id).not.toBe(target.id);
            expect(excludeSet.has(item.id)).toBe(false);
            expect(seen.has(item.id)).toBe(false);
            seen.add(item.id);
            const cand = byIdMap.get(item.id);
            expect(cand).toBeDefined();
            if (cand) expect(item.fits).toBe(fitsGym(cand, gym));
            if (!includeUnavailable) expect(item.fits).toBe(true);
            expect(Number.isFinite(item.score)).toBe(true);
            expect(item.score).toBeGreaterThanOrEqual(minScore);
            expect(item.score).toBeLessThanOrEqual(100);
            expect(Math.round(item.score * 100) / 100).toBe(item.score);
          }

          // Order rule: samePattern before sharedPrimary, score desc, name asc, id asc (UTF-16 code units).
          for (let i = 1; i < result.length; i++) {
            const prev = result[i - 1];
            const curr = result[i];
            if (!prev || !curr) continue;
            const prevTier = prev.reason === 'samePattern' ? 0 : 1;
            const currTier = curr.reason === 'samePattern' ? 0 : 1;
            if (prevTier !== currTier) {
              expect(prevTier).toBeLessThan(currTier);
            } else if (prev.score !== curr.score) {
              expect(prev.score).toBeGreaterThan(curr.score);
            } else {
              const prevName = byIdMap.get(prev.id)?.name ?? '';
              const currName = byIdMap.get(curr.id)?.name ?? '';
              if (prevName !== currName) {
                expect(prevName < currName).toBe(true);
              } else {
                expect(prev.id < curr.id).toBe(true);
              }
            }
          }

          // Permutation invariance (unique ids).
          const rotated =
            rest.length === 0
              ? rest
              : [...rest.slice(seed % rest.length), ...rest.slice(0, seed % rest.length)].reverse();
          const resultShuffled = rankSubstitutes(target, rotated, gym, {
            includeUnavailable,
            exclude,
            minScore,
            limit: Number.POSITIVE_INFINITY,
          });
          expect(resultShuffled).toEqual(result);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('[PG-8] fitsGym is monotone and agrees with missingFor', () => {
    const reqArb = fc.record({
      equipment: fc.constantFrom(...EQUIPMENT),
      needs: fc.option(fc.shuffledSubarray([...APPARATUS]), { nil: undefined }),
    });
    fc.assert(
      fc.property(reqArb, gymArb, gymArb, (req, gym, added) => {
        const fits = fitsGym(req, gym);
        const missing = missingFor(req, gym);
        expect(missing.equipment.length === 0 && missing.apparatus.length === 0).toBe(fits);
        const superset: GymLike = {
          equipment: [...gym.equipment, ...added.equipment],
          apparatus: [...gym.apparatus, ...added.apparatus],
        };
        if (fits) expect(fitsGym(req, superset)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('[PG-8] canonicalGym is idempotent and equal sets produce equal canonical JSON', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...GYM_EQUIPMENT), { maxLength: 15 }),
        fc.array(fc.constantFrom(...APPARATUS), { maxLength: 10 }),
        (eq, app) => {
          const gymA: GymLike = { equipment: eq, apparatus: app };
          const gymB: GymLike = { equipment: [...eq].reverse(), apparatus: [...app].reverse() };
          const canonA = canonicalGym(gymA);
          expect(canonicalGym(canonA)).toEqual(canonA);
          expect(canonicalJson(canonA)).toBe(canonicalJson(canonicalGym(gymB)));
        },
      ),
      { numRuns: 150 },
    );
  });
});
