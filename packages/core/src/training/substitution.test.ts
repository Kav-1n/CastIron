import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  APPARATUS,
  EQUIPMENT,
  EXERCISE_ID_RE,
  GYM_EQUIPMENT,
  LOAD_TYPES,
  MOVEMENT_PATTERNS,
  MUSCLES,
} from '../schema/index.ts';
import { fitsGym, GYM_PRESETS, type GymLike, type SubstitutionCandidate } from './gym-fit.ts';
import {
  fitRoutineToGym,
  missingChainIds,
  SUBSTITUTE_LEVEL_ORDER,
  SUBSTITUTE_MIN_SCORE,
  substituteFor,
  SUBSTITUTION_CHAINS,
  TEMPLATE_EXERCISE_IDS,
  unreachableChainMembers,
} from './substitution.ts';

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

const SYNTHETIC_LOOKUP: ReadonlyMap<string, SubstitutionCandidate> = new Map(
  [
    ex('fx:Barbell_Bench_Press_-_Medium_Grip', {
      name: 'Barbell Bench Press',
      equipment: 'barbell',
      loadType: 'barbell',
      movementPattern: 'horizontalPush',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['shoulders', 'triceps'],
      needs: ['rack', 'bench'],
    }),
    ex('fx:Smith_Machine_Bench_Press', {
      name: 'Smith Machine Bench Press',
      equipment: 'smith',
      loadType: 'plateLoaded',
      movementPattern: 'horizontalPush',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['shoulders', 'triceps'],
      needs: ['bench'],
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
    ex('fx:Unchained_Press', {
      name: 'Unchained Press',
      equipment: 'barbell',
      loadType: 'barbell',
      movementPattern: 'verticalPush',
      primaryMuscles: ['shoulders'],
      secondaryMuscles: ['triceps'],
      level: 'beginner',
      needs: ['rack'],
    }),
    ex('fx:Expert_HSPU', {
      name: 'Handstand Pushup',
      equipment: 'bodyweight',
      loadType: 'bodyweight',
      movementPattern: 'verticalPush',
      primaryMuscles: ['shoulders'],
      secondaryMuscles: ['triceps'],
      level: 'expert',
      needs: [],
    }),
    ex('fx:Pike_Press', {
      name: 'Pike Press',
      equipment: 'bodyweight',
      loadType: 'bodyweight',
      movementPattern: 'verticalPush',
      primaryMuscles: ['shoulders'],
      secondaryMuscles: ['triceps'],
      level: 'beginner',
      needs: [],
    }),
    ex('fx:Unknown_Level_Press', {
      name: 'Overhead Band Press',
      equipment: 'band',
      loadType: 'none',
      movementPattern: 'verticalPush',
      primaryMuscles: ['shoulders'],
      secondaryMuscles: ['triceps'],
      level: null,
      needs: [],
    }),
    ex('fx:Unrelated_Carry', {
      name: 'Farmer Carry',
      equipment: 'bodyweight',
      loadType: 'none',
      movementPattern: 'carry',
      primaryMuscles: ['forearms'],
      secondaryMuscles: ['traps'],
      needs: [],
    }),
    ex('fx:Low_Score_Target', {
      name: 'Low Score Target',
      equipment: 'barbell',
      loadType: 'barbell',
      movementPattern: 'carry',
      primaryMuscles: ['forearms', 'traps', 'abdominals'],
      secondaryMuscles: ['glutes'],
      unilateral: false,
      mechanic: 'compound',
      force: 'static',
      level: 'intermediate',
      needs: [],
    }),
    ex('fx:Low_Score_Candidate', {
      name: 'Low Score Candidate',
      equipment: 'bodyweight',
      loadType: 'none',
      movementPattern: 'carry',
      primaryMuscles: ['forearms', 'calves', 'adductors'],
      secondaryMuscles: ['chest'],
      unilateral: true,
      mechanic: 'isolation',
      force: 'pull',
      level: 'beginner',
      needs: [],
    }),
    ex('fx:Only_Equipment_Move', {
      name: 'Cable Hip Abduction',
      equipment: 'cable',
      loadType: 'stack',
      movementPattern: 'isolationLower',
      primaryMuscles: ['abductors'],
      secondaryMuscles: [],
      mechanic: 'isolation',
      force: 'pull',
      needs: [],
    }),
  ].map((item) => [item.id, item] as const),
);

describe('[PG-8] substitution chain constants and validators', () => {
  it('[PG-8] TEMPLATE_EXERCISE_IDS and SUBSTITUTION_CHAINS are well-formed and deep-frozen', () => {
    expect(TEMPLATE_EXERCISE_IDS).toHaveLength(22);
    expect(new Set(TEMPLATE_EXERCISE_IDS).size).toBe(22);
    expect(Object.isFrozen(TEMPLATE_EXERCISE_IDS)).toBe(true);
    expect(Object.isFrozen(SUBSTITUTION_CHAINS)).toBe(true);
    expect(Object.isFrozen(SUBSTITUTE_LEVEL_ORDER)).toBe(true);
    expect(SUBSTITUTE_MIN_SCORE).toBe(30);

    const chainKeys = Object.keys(SUBSTITUTION_CHAINS);
    expect(new Set(chainKeys)).toEqual(new Set(TEMPLATE_EXERCISE_IDS));
    expect(SUBSTITUTION_CHAINS['fx:Romanian_Deadlift']).toEqual(
      SUBSTITUTION_CHAINS['fx:Barbell_Deadlift'],
    );

    for (const [head, members] of Object.entries(SUBSTITUTION_CHAINS)) {
      expect(Object.isFrozen(members)).toBe(true);
      expect(head.startsWith('fx:')).toBe(true);
      expect(EXERCISE_ID_RE.test(head)).toBe(true);
      expect(members.length).toBeGreaterThan(0);
      expect(new Set(members).size).toBe(members.length);
      expect(members).not.toContain(head);
      for (const member of members) {
        expect(member.startsWith('fx:')).toBe(true);
        expect(EXERCISE_ID_RE.test(member)).toBe(true);
      }
    }
  });

  it('[PG-8] missingChainIds returns sorted unique missing heads and members', () => {
    const chains = {
      'fx:Head_B': ['fx:Mem_Z', 'fx:Mem_A', 'fx:Present'],
      'fx:Head_A': ['fx:Mem_A', 'fx:Present'],
    };
    const present = new Set(['fx:Present', 'fx:Head_A']);
    expect(missingChainIds(chains, (id) => present.has(id))).toEqual([
      'fx:Head_B',
      'fx:Mem_A',
      'fx:Mem_Z',
    ]);
    expect(missingChainIds(chains, () => true)).toEqual([]);
  });

  it('[PG-8] unreachableChainMembers detects members whose requirement set contains the head', () => {
    const lookup = new Map<string, SubstitutionCandidate>([
      ['fx:BB_Squat', ex('fx:BB_Squat', { equipment: 'barbell', needs: ['rack'] })],
      ['fx:BB_Front_Squat', ex('fx:BB_Front_Squat', { equipment: 'barbell', needs: ['rack'] })],
      [
        'fx:BB_Rack_Bench',
        ex('fx:BB_Rack_Bench', { equipment: 'barbell', needs: ['rack', 'bench'] }),
      ],
      ['fx:DB_Squat', ex('fx:DB_Squat', { equipment: 'dumbbell', needs: undefined })],
      ['fx:BW_Squat', ex('fx:BW_Squat', { equipment: 'bodyweight', needs: undefined })],
      ['fx:BW_Pushup', ex('fx:BW_Pushup', { equipment: 'bodyweight', needs: [] })],
    ]);
    const chains = {
      'fx:BB_Squat': [
        'fx:BB_Front_Squat',
        'fx:BB_Rack_Bench',
        'fx:DB_Squat',
        'fx:BW_Squat',
        'fx:Missing_Member',
      ],
      'fx:BW_Pushup': ['fx:DB_Squat'],
      'fx:Missing_Head': ['fx:DB_Squat'],
    };
    expect(unreachableChainMembers(chains, lookup)).toEqual([
      { head: 'fx:BB_Squat', member: 'fx:BB_Front_Squat' },
      { head: 'fx:BB_Squat', member: 'fx:BB_Rack_Bench' },
      { head: 'fx:BW_Pushup', member: 'fx:DB_Squat' },
    ]);
  });
});

describe('[PG-8] [TR-8] substituteFor', () => {
  it('[PG-8] walks chains in order and skips missing, non-fitting and avoided members', () => {
    // Full gym: first chain member present in lookup is fx:Smith_Machine_Bench_Press.
    expect(
      substituteFor('fx:Barbell_Bench_Press_-_Medium_Grip', GYM_PRESETS.fullGym, SYNTHETIC_LOOKUP),
    ).toEqual({ id: 'fx:Smith_Machine_Bench_Press', reason: 'chain' });

    // Avoid Smith -> Dumbbell Bench Press.
    expect(
      substituteFor('fx:Barbell_Bench_Press_-_Medium_Grip', GYM_PRESETS.fullGym, SYNTHETIC_LOOKUP, {
        avoid: ['fx:Smith_Machine_Bench_Press'],
      }),
    ).toEqual({ id: 'fx:Dumbbell_Bench_Press', reason: 'chain' });

    // Bodyweight gym: skips Smith, DB, missing Machine/Cable/Band/Floor/Dips -> Pushups.
    expect(
      substituteFor(
        'fx:Barbell_Bench_Press_-_Medium_Grip',
        GYM_PRESETS.bodyweight,
        SYNTHETIC_LOOKUP,
      ),
    ).toEqual({ id: 'fx:Pushups', reason: 'chain' });

    // null gym picks first present non-avoided chain member.
    expect(substituteFor('fx:Barbell_Squat', null, SYNTHETIC_LOOKUP)).toEqual({
      id: 'fx:Goblet_Squat',
      reason: 'chain',
    });
  });

  it('[PG-8] [TR-8] uses ranked fallback with SUBSTITUTE_MIN_SCORE and level guard', () => {
    // Unchained_Press is beginner -> skips Expert_HSPU (expert) even if it scores higher, picks Pike_Press (beginner).
    expect(substituteFor('fx:Unchained_Press', GYM_PRESETS.bodyweight, SYNTHETIC_LOOKUP)).toEqual({
      id: 'fx:Pike_Press',
      reason: 'samePattern',
    });

    // When Pike_Press is avoided, only Expert_HSPU fits on bodyweight -> skipped by level guard -> null.
    expect(
      substituteFor('fx:Unchained_Press', GYM_PRESETS.bodyweight, SYNTHETIC_LOOKUP, {
        avoid: ['fx:Pike_Press'],
      }),
    ).toBeNull();

    // Unknown candidate level bypasses the level guard.
    expect(
      substituteFor(
        'fx:Unchained_Press',
        { equipment: ['band'], apparatus: [] },
        SYNTHETIC_LOOKUP,
        { avoid: ['fx:Pike_Press'] },
      ),
    ).toEqual({ id: 'fx:Unknown_Level_Press', reason: 'samePattern' });

    // Unknown target level (null or prototype key) bypasses the level guard -> Expert_HSPU allowed.
    const unknownTargetLookup = new Map(SYNTHETIC_LOOKUP);
    unknownTargetLookup.set(
      'fx:Unchained_Press',
      ex('fx:Unchained_Press', {
        equipment: 'barbell',
        movementPattern: 'verticalPush',
        primaryMuscles: ['shoulders'],
        secondaryMuscles: ['triceps'],
        level: 'toString',
      }),
    );
    expect(
      substituteFor('fx:Unchained_Press', GYM_PRESETS.bodyweight, unknownTargetLookup, {
        avoid: ['fx:Pike_Press'],
      }),
    ).toEqual({ id: 'fx:Expert_HSPU', reason: 'samePattern' });

    // Score below SUBSTITUTE_MIN_SCORE (30) is rejected:
    // Low_Score_Target vs Low_Score_Candidate: primary Jaccard 1/5 * 40 = 8, secondary 0, all else 0 -> score 8 < 30.
    const lowTarget = SYNTHETIC_LOOKUP.get('fx:Low_Score_Target');
    const lowCand = SYNTHETIC_LOOKUP.get('fx:Low_Score_Candidate');
    if (!lowTarget || !lowCand) throw new Error('missing low-score fixtures');
    const lowScoreLookup = new Map<string, SubstitutionCandidate>([
      [lowTarget.id, lowTarget],
      [lowCand.id, lowCand],
    ]);
    expect(substituteFor('fx:Low_Score_Target', GYM_PRESETS.bodyweight, lowScoreLookup)).toBeNull();
  });

  it('[PG-8] handles missing ids and Object.prototype keys safely without returning self', () => {
    expect(substituteFor('fx:Does_Not_Exist', GYM_PRESETS.fullGym, SYNTHETIC_LOOKUP)).toBeNull();
    expect(substituteFor('constructor', GYM_PRESETS.fullGym, SYNTHETIC_LOOKUP)).toBeNull();
    expect(substituteFor('toString', GYM_PRESETS.fullGym, SYNTHETIC_LOOKUP)).toBeNull();
    expect(substituteFor('__proto__', GYM_PRESETS.fullGym, SYNTHETIC_LOOKUP)).toBeNull();
    expect(substituteFor('fx:constructor', GYM_PRESETS.fullGym, SYNTHETIC_LOOKUP)).toBeNull();

    // Never returns exerciseId itself even when exerciseId fits the gym.
    const res = substituteFor('fx:Pushups', GYM_PRESETS.bodyweight, SYNTHETIC_LOOKUP);
    expect(res?.id).not.toBe('fx:Pushups');
  });
});

describe('[PG-8] fitRoutineToGym', () => {
  it('[PG-8] memos repeated exercises, avoids kept exercises, flags unfit, skips unknowns and keeps input unchanged', () => {
    const slots = [
      { exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip' }, // 0: unfit -> replaced
      { exerciseId: 'fx:Goblet_Squat' }, // 1: fits DB gym -> kept (added to avoid!)
      { exerciseId: 'fx:Barbell_Squat' }, // 2: unfit -> would pick Goblet_Squat, must skip it -> Bodyweight_Squat
      { exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip' }, // 3: repeated -> same substitute as slot 0
      { exerciseId: 'fx:Only_Equipment_Move' }, // 4: unfit -> no substitute -> unfit
      { exerciseId: 'fx:Only_Equipment_Move' }, // 5: repeated unfit -> also in unfit (cached null)
      { exerciseId: 'fx:Unknown_Exercise_From_Newer_Bundle' }, // 6: unknown -> left alone
    ] as const;
    const before = JSON.stringify(slots);

    const dbGym: GymLike = { equipment: ['dumbbell'], apparatus: ['bench'] };
    const result = fitRoutineToGym(slots, dbGym, SYNTHETIC_LOOKUP);

    expect(result).toEqual({
      replacements: [
        {
          slotIndex: 0,
          from: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          to: 'fx:Dumbbell_Bench_Press',
          reason: 'chain',
        },
        {
          slotIndex: 2,
          from: 'fx:Barbell_Squat',
          to: 'fx:Bodyweight_Squat',
          reason: 'chain',
        },
        {
          slotIndex: 3,
          from: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          to: 'fx:Dumbbell_Bench_Press',
          reason: 'chain',
        },
      ],
      unfit: [4, 5],
    });
    expect(JSON.stringify(slots)).toBe(before);
  });

  it('[PG-8] returns empty lists for null gym or empty slots', () => {
    expect(fitRoutineToGym([{ exerciseId: 'fx:Barbell_Squat' }], null, SYNTHETIC_LOOKUP)).toEqual({
      replacements: [],
      unfit: [],
    });
    expect(fitRoutineToGym([], GYM_PRESETS.bodyweight, SYNTHETIC_LOOKUP)).toEqual({
      replacements: [],
      unfit: [],
    });
  });
});

describe('[PG-8] [TR-8] property tests for substitution and fitRoutineToGym', () => {
  const gymArb: fc.Arbitrary<GymLike> = fc.record({
    equipment: fc.shuffledSubarray([...GYM_EQUIPMENT]),
    apparatus: fc.shuffledSubarray([...APPARATUS]),
  });

  const catalogArb = fc
    .uniqueArray(fc.integer({ min: 1, max: 60 }), { minLength: 3, maxLength: 18 })
    .chain((nums) =>
      fc.tuple(
        ...nums.map((n) =>
          fc.record({
            id: fc.constant<string>(`fx:Rand_${String(n).padStart(2, '0')}`),
            name: fc.constantFrom('Alpha', 'Beta', 'Press', 'Squat', 'Row', 'Curl'),
            equipment: fc.constantFrom(...EQUIPMENT),
            loadType: fc.constantFrom(...LOAD_TYPES),
            movementPattern: fc.option(fc.constantFrom(...MOVEMENT_PATTERNS), { nil: null }),
            primaryMuscles: fc.shuffledSubarray([...MUSCLES], { minLength: 1, maxLength: 2 }),
            secondaryMuscles: fc.shuffledSubarray([...MUSCLES], { minLength: 0, maxLength: 2 }),
            unilateral: fc.boolean(),
            mechanic: fc.constantFrom('compound', 'isolation', null),
            force: fc.constantFrom('push', 'pull', 'static', null),
            level: fc.constantFrom('beginner', 'intermediate', 'expert', null),
            needs: fc.shuffledSubarray([...APPARATUS]),
          }),
        ),
      ),
    );

  it('[PG-8] [TR-8] non-null substituteFor always fits, is not in avoid, and is not the input', () => {
    fc.assert(
      fc.property(catalogArb, gymArb, fc.nat(), fc.nat(), (catalog, gym, pickIdx, avoidMask) => {
        const lookup = new Map(catalog.map((c) => [c.id, c]));
        const target = catalog[pickIdx % catalog.length];
        if (!target) return;
        const avoid = catalog
          .filter((_, idx) => ((avoidMask >> (idx % 16)) & 1) === 1)
          .map((c) => c.id);
        const avoidSet = new Set(avoid);

        const res = substituteFor(target.id, gym, lookup, { avoid });
        if (res !== null) {
          expect(res.id).not.toBe(target.id);
          expect(avoidSet.has(res.id)).toBe(false);
          const chosen = lookup.get(res.id);
          expect(chosen).toBeDefined();
          if (chosen) expect(fitsGym(chosen, gym)).toBe(true);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('[PG-8] fitRoutineToGym partitions slots, keeps valid substitutes, avoids kept exercises, and leaves full gym unchanged', () => {
    fc.assert(
      fc.property(
        catalogArb,
        gymArb,
        fc.array(fc.integer({ min: 0, max: 25 }), { minLength: 0, maxLength: 12 }),
        (catalog, gym, picks) => {
          const lookup = new Map(catalog.map((c) => [c.id, c]));
          const slots = picks.map((p) => ({
            exerciseId:
              p < catalog.length ? (catalog[p]?.id ?? 'fx:Missing') : `fx:Unknown_${String(p)}`,
          }));
          const before = JSON.stringify(slots);

          // Full gym changes nothing.
          expect(fitRoutineToGym(slots, GYM_PRESETS.fullGym, lookup)).toEqual({
            replacements: [],
            unfit: [],
          });

          const res = fitRoutineToGym(slots, gym, lookup);
          expect(JSON.stringify(slots)).toBe(before);

          // Both lists sorted by slotIndex.
          for (let i = 1; i < res.replacements.length; i++) {
            const prev = res.replacements[i - 1];
            const curr = res.replacements[i];
            if (prev && curr) expect(prev.slotIndex).toBeLessThan(curr.slotIndex);
          }
          for (let i = 1; i < res.unfit.length; i++) {
            const prev = res.unfit[i - 1];
            const curr = res.unfit[i];
            if (prev !== undefined && curr !== undefined) expect(prev).toBeLessThan(curr);
          }

          const keptIds = new Set<string>();
          const fittingIdx = new Set<number>();
          const unknownIdx = new Set<number>();
          slots.forEach((slot, idx) => {
            const exItem = lookup.get(slot.exerciseId);
            if (!exItem) {
              unknownIdx.add(idx);
            } else if (fitsGym(exItem, gym)) {
              fittingIdx.add(idx);
              keptIds.add(slot.exerciseId);
            }
          });

          const replacedIdx = new Set<number>();
          for (const rep of res.replacements) {
            replacedIdx.add(rep.slotIndex);
            expect(keptIds.has(rep.to)).toBe(false);
            const chosen = lookup.get(rep.to);
            expect(chosen).toBeDefined();
            if (chosen) expect(fitsGym(chosen, gym)).toBe(true);
          }
          const unfitIdx = new Set(res.unfit);

          // Disjoint partition of 0..slots.length-1.
          for (let i = 0; i < slots.length; i++) {
            const count =
              Number(replacedIdx.has(i)) +
              Number(unfitIdx.has(i)) +
              Number(fittingIdx.has(i)) +
              Number(unknownIdx.has(i));
            expect(count).toBe(1);
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});
