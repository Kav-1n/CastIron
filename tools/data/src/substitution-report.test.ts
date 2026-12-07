import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CatalogExercisesFile, EXERCISE_LEVELS, type CatalogExercise } from '@castiron/core/schema';
import {
  SUBSTITUTION_CHAINS,
  fitsGym,
  substituteFor,
  type SubstitutionCandidate,
} from '@castiron/core/training';
import {
  FIXTURES_DIR,
  REPORT_GYMS,
  REPORT_GYM_IDS,
  SCORE_BUCKETS,
  type SubstitutionPreviewReport,
  computeFallbackReport,
  computeMovementPatternBreakdown,
  computeNeedsBreakdown,
  computeSubstitutionPreview,
  scoreBucketFor,
} from './index.ts';

function chainPick(id: string) {
  return { id, reason: 'chain' as const };
}

const EXPECTED_SUBSTITUTION_PREVIEW: SubstitutionPreviewReport = {
  'fx:Barbell_Squat': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Dumbbell_Squat'),
    bodyweight: chainPick('fx:Bodyweight_Squat'),
    bodyweightPullUpBar: chainPick('fx:Bodyweight_Squat'),
  },
  'fx:Barbell_Bench_Press_-_Medium_Grip': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Dumbbell_Bench_Press'),
    bodyweight: chainPick('fx:Pushups'),
    bodyweightPullUpBar: chainPick('fx:Pushups'),
  },
  'fx:Barbell_Deadlift': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:cs-dumbbell-romanian-deadlift'),
    bodyweight: chainPick('fx:Single_Leg_Glute_Bridge'),
    bodyweightPullUpBar: chainPick('fx:Single_Leg_Glute_Bridge'),
  },
  'fx:Barbell_Shoulder_Press': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Dumbbell_Shoulder_Press'),
    bodyweight: chainPick('fx:cs-pike-push-up'),
    bodyweightPullUpBar: chainPick('fx:cs-pike-push-up'),
  },
  'fx:Bent_Over_Barbell_Row': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Bent_Over_Two-Dumbbell_Row'),
    bodyweight: null,
    bodyweightPullUpBar: chainPick('fx:Chin-Up'),
  },
  'fx:Romanian_Deadlift': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:cs-dumbbell-romanian-deadlift'),
    bodyweight: chainPick('fx:Single_Leg_Glute_Bridge'),
    bodyweightPullUpBar: chainPick('fx:Single_Leg_Glute_Bridge'),
  },
  'fx:Front_Barbell_Squat': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Dumbbell_Squat'),
    bodyweight: chainPick('fx:Bodyweight_Squat'),
    bodyweightPullUpBar: chainPick('fx:Bodyweight_Squat'),
  },
  'fx:Barbell_Incline_Bench_Press_-_Medium_Grip': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Incline_Dumbbell_Press'),
    bodyweight: chainPick('fx:Decline_Push-Up'),
    bodyweightPullUpBar: chainPick('fx:Decline_Push-Up'),
  },
  'fx:Close-Grip_Front_Lat_Pulldown': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Pullups'),
    dumbbellsBench: chainPick('fx:One-Arm_Dumbbell_Row'),
    bodyweight: null,
    bodyweightPullUpBar: chainPick('fx:Pullups'),
  },
  'fx:Pullups': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:One-Arm_Dumbbell_Row'),
    bodyweight: null,
    bodyweightPullUpBar: 'fits',
  },
  'fx:Seated_Cable_Rows': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Bent_Over_Barbell_Row'),
    dumbbellsBench: chainPick('fx:One-Arm_Dumbbell_Row'),
    bodyweight: null,
    bodyweightPullUpBar: chainPick('fx:Chin-Up'),
  },
  'fx:Dumbbell_Bench_Press': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: 'fits',
    bodyweight: chainPick('fx:Pushups'),
    bodyweightPullUpBar: chainPick('fx:Pushups'),
  },
  'fx:Dumbbell_Shoulder_Press': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: 'fits',
    bodyweight: chainPick('fx:cs-pike-push-up'),
    bodyweightPullUpBar: chainPick('fx:cs-pike-push-up'),
  },
  'fx:Leg_Press': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Barbell_Squat'),
    dumbbellsBench: chainPick('fx:Dumbbell_Squat'),
    bodyweight: chainPick('fx:Bodyweight_Squat'),
    bodyweightPullUpBar: chainPick('fx:Bodyweight_Squat'),
  },
  'fx:Lying_Leg_Curls': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Seated_Band_Hamstring_Curl'),
    dumbbellsBench: chainPick('fx:Stiff-Legged_Dumbbell_Deadlift'),
    bodyweight: chainPick('fx:Single_Leg_Glute_Bridge'),
    bodyweightPullUpBar: chainPick('fx:Single_Leg_Glute_Bridge'),
  },
  'fx:Leg_Extensions': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Split_Squat_with_Dumbbells'),
    dumbbellsBench: chainPick('fx:Split_Squat_with_Dumbbells'),
    bodyweight: chainPick('fx:Bodyweight_Squat'),
    bodyweightPullUpBar: chainPick('fx:Bodyweight_Squat'),
  },
  'fx:Side_Lateral_Raise': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: 'fits',
    bodyweight: null,
    bodyweightPullUpBar: null,
  },
  'fx:Face_Pull': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Band_Pull_Apart'),
    dumbbellsBench: chainPick('fx:Reverse_Flyes'),
    bodyweight: chainPick('fx:cs-prone-y-t-w-raise'),
    bodyweightPullUpBar: chainPick('fx:cs-prone-y-t-w-raise'),
  },
  'fx:Barbell_Curl': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Dumbbell_Bicep_Curl'),
    bodyweight: null,
    bodyweightPullUpBar: chainPick('fx:Chin-Up'),
  },
  'fx:EZ-Bar_Skullcrusher': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head'),
    dumbbellsBench: chainPick('fx:Lying_Dumbbell_Tricep_Extension'),
    bodyweight: chainPick('fx:Push-Ups_-_Close_Triceps_Position'),
    bodyweightPullUpBar: chainPick('fx:Push-Ups_-_Close_Triceps_Position'),
  },
  'fx:Seated_Calf_Raise': {
    fullGym: 'fits',
    homeGym: chainPick('fx:Barbell_Seated_Calf_Raise'),
    dumbbellsBench: chainPick('fx:Dumbbell_Seated_One-Leg_Calf_Raise'),
    bodyweight: chainPick('fx:cs-single-leg-calf-raise'),
    bodyweightPullUpBar: chainPick('fx:cs-single-leg-calf-raise'),
  },
  'fx:Hanging_Leg_Raise': {
    fullGym: 'fits',
    homeGym: 'fits',
    dumbbellsBench: chainPick('fx:Flat_Bench_Lying_Leg_Raise'),
    bodyweight: chainPick('fx:Reverse_Crunch'),
    bodyweightPullUpBar: 'fits',
  },
};

function makeCandidate(
  id: string,
  overrides: Partial<SubstitutionCandidate> = {},
): SubstitutionCandidate {
  return {
    id,
    name: id,
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: [],
    unilateral: false,
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    needs: [],
    ...overrides,
  };
}

describe('[PG-8] Substitution preview and report helpers (Deliverable 9)', () => {
  it('[PG-8] matches the pinned 22-template × 5-gym substitution preview on committed fixtures', async () => {
    const fixtureBundle = CatalogExercisesFile.parse(
      JSON.parse(await readFile(path.join(FIXTURES_DIR, 'exercises.json'), 'utf8')),
    );

    const preview = computeSubstitutionPreview(fixtureBundle.exercises);
    expect(preview).toEqual(EXPECTED_SUBSTITUTION_PREVIEW);
  });

  it('[PG-8] computes byNeeds and byMovementPattern breakdowns cleanly without mutating inputs', () => {
    const sample = Object.freeze([
      { movementPattern: 'squat' as const, needs: ['rack' as const] },
      { movementPattern: 'horizontalPush' as const, needs: ['rack' as const, 'bench' as const] },
      { movementPattern: 'core' as const },
    ]);

    expect(computeNeedsBreakdown(sample)).toEqual({
      rack: 2,
      bench: 1,
      pullUpBar: 0,
      dipBars: 0,
      none: 1,
    });

    const mp = computeMovementPatternBreakdown(sample);
    expect(mp.squat).toBe(1);
    expect(mp.horizontalPush).toBe(1);
    expect(mp.core).toBe(1);
    expect(mp.hinge).toBe(0);
    expect(Object.values(mp).reduce((sum, v) => sum + v, 0)).toBe(3);
  });

  it('[PG-8] checks scoreBucketFor edges (29.99, 30, 99.99, 100) and fallback reason totals and ascending lowest picks', () => {
    expect(SCORE_BUCKETS).toEqual(['30', '40', '50', '60', '70', '80', '90', '100']);
    expect(scoreBucketFor(Number.NaN)).toBeNull();
    expect(scoreBucketFor(29.99)).toBeNull();
    expect(scoreBucketFor(30)).toBe('30');
    expect(scoreBucketFor(39.99)).toBe('30');
    expect(scoreBucketFor(40)).toBe('40');
    expect(scoreBucketFor(99.99)).toBe('90');
    expect(scoreBucketFor(100)).toBe('100');
    expect(scoreBucketFor(105)).toBe('100');

    // Construct a synthetic catalog to exercise chain, samePattern, sharedPrimary, null,
    // exact bucket edges (below 30, 30, 90–99.99, 100), ascending sort, and tie-breaking:
    // Available in bodyweight gym:
    const bwSquat = makeCandidate('fx:Bodyweight_Squat', {
      equipment: 'bodyweight',
      loadType: 'none',
      movementPattern: 'squat',
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: [],
      unilateral: false,
      mechanic: 'compound',
      force: 'push',
    });
    const bwPushup = makeCandidate('fx:Pushups', {
      equipment: 'bodyweight',
      loadType: 'none',
      movementPattern: 'horizontalPush',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['shoulders', 'triceps'],
      unilateral: false,
      mechanic: 'compound',
      force: 'push',
    });

    // 1. Chain pick: Barbell Bench -> Pushups ('chain')
    const bbBench = makeCandidate('fx:Barbell_Bench_Press_-_Medium_Grip', {
      equipment: 'barbell',
      needs: ['rack', 'bench'],
      loadType: 'barbell',
      movementPattern: 'horizontalPush',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['shoulders', 'triceps'],
    });

    // 2. Score 100 ('100' bucket): machine squat with loadType 'none' (same loadType as bwSquat -> 40+15+15+10+10+10 = 100)
    const exact100 = makeCandidate('fx:Custom_Perfect_Squat', {
      equipment: 'machine',
      loadType: 'none',
      movementPattern: 'squat',
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: [],
      unilateral: false,
      mechanic: 'compound',
      force: 'push',
    });

    // 3. Score 98.75 ('90' bucket, just below 100): secondary Jaccard 11/12 * 15 = 13.75 -> 40+13.75+15+10+10+10 = 98.75
    const bwMultiSec = makeCandidate('fx:BW_Multi_Sec', {
      equipment: 'bodyweight',
      loadType: 'none',
      movementPattern: 'carry',
      primaryMuscles: ['forearms'],
      secondaryMuscles: [
        'abdominals',
        'abductors',
        'adductors',
        'biceps',
        'calves',
        'glutes',
        'hamstrings',
        'lats',
        'lower-back',
        'middle-back',
        'neck',
      ],
      unilateral: false,
      mechanic: 'compound',
      force: 'static',
    });
    const near100 = makeCandidate('fx:Custom_Near_100_Carry', {
      equipment: 'other',
      loadType: 'none',
      movementPattern: 'carry',
      primaryMuscles: ['forearms'],
      secondaryMuscles: [
        'abdominals',
        'abductors',
        'adductors',
        'biceps',
        'calves',
        'glutes',
        'hamstrings',
        'lats',
        'lower-back',
        'middle-back',
        'neck',
        'traps',
      ],
      unilateral: false,
      mechanic: 'compound',
      force: 'static',
    });

    // 4. Score 30 ('30' bucket): samePattern 'squat', disjoint primary (0), empty secondary (15),
    //    different loadType group (0), same mechanic (15), unilateral mismatch (0), force mismatch (0) => 30!
    const exact30B = makeCandidate('fx:Custom_Edge_30_B', {
      equipment: 'barbell',
      loadType: 'barbell',
      movementPattern: 'squat',
      primaryMuscles: ['glutes'],
      secondaryMuscles: [],
      unilateral: true,
      mechanic: 'compound',
      force: 'pull',
    });
    const exact30A = makeCandidate('fx:Custom_Edge_30_A', {
      equipment: 'barbell',
      loadType: 'barbell',
      movementPattern: 'squat',
      primaryMuscles: ['glutes'],
      secondaryMuscles: [],
      unilateral: true,
      mechanic: 'compound',
      force: 'pull',
    });

    // 5. Score < 30 -> rejected to `null` (29.99 / 15: samePattern 'squat', disjoint primary (0),
    //    empty secondary (15), different mechanic (0), unilateral mismatch (0), force mismatch (0), loadType 0 => 15 < 30)
    const below30 = makeCandidate('fx:Custom_Below_30', {
      equipment: 'barbell',
      loadType: 'barbell',
      movementPattern: 'squat',
      primaryMuscles: ['calves'],
      secondaryMuscles: [],
      unilateral: true,
      mechanic: 'isolation',
      force: 'pull',
    });

    // 6. sharedPrimary pick: isolationUpper chest fly -> bwPushup (shares 'chest', different pattern)
    const sharedPrimaryChest = makeCandidate('fx:Custom_Chest_Isolation', {
      equipment: 'cable',
      loadType: 'stack',
      movementPattern: 'isolationUpper',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['shoulders', 'triceps'],
      unilateral: false,
      mechanic: 'isolation',
      force: 'push',
    });

    const catalog = [
      bwSquat,
      bwPushup,
      bwMultiSec,
      bbBench,
      exact100,
      near100,
      exact30B,
      exact30A,
      below30,
      sharedPrimaryChest,
    ];

    const fallback = computeFallbackReport(catalog, { lowestLimit: 3 });

    for (const gymId of REPORT_GYM_IDS) {
      const entry = fallback[gymId];
      const sumReasons =
        entry.byReason.chain +
        entry.byReason.samePattern +
        entry.byReason.sharedPrimary +
        entry.byReason.null;
      expect(sumReasons, `${gymId} reason sum`).toBe(entry.notFitting);

      const sumBuckets = Object.values(entry.scoreBuckets).reduce((acc, n) => acc + n, 0);
      expect(sumBuckets, `${gymId} bucket sum`).toBe(
        entry.byReason.samePattern + entry.byReason.sharedPrimary,
      );
    }

    const bwReport = fallback.bodyweight;
    expect(bwReport.notFitting).toBe(7);
    expect(bwReport.byReason).toEqual({
      chain: 1,
      samePattern: 4,
      sharedPrimary: 1,
      null: 1,
    });
    expect(bwReport.scoreBuckets['30']).toBe(2);
    expect(bwReport.scoreBuckets['90']).toBe(1);
    expect(bwReport.scoreBuckets['100']).toBe(1);

    // Ascending order with deterministic tie-breaking (fx:Custom_Edge_30_A before fx:Custom_Edge_30_B) and limit=3
    expect(bwReport.lowestPicks).toEqual([
      { from: 'fx:Custom_Edge_30_A', to: 'fx:Bodyweight_Squat', score: 30 },
      { from: 'fx:Custom_Edge_30_B', to: 'fx:Bodyweight_Squat', score: 30 },
      { from: 'fx:Custom_Chest_Isolation', to: 'fx:Pushups', score: 75 },
    ]);
  });
});

/** B2c: the bodyweight substitutes added to the catalog, with the heads they serve and the declared job. */
const B2C_SUBSTITUTES = {
  'fx:cs-pike-push-up': {
    heads: ['fx:Barbell_Shoulder_Press', 'fx:Dumbbell_Shoulder_Press'],
    movementPattern: 'verticalPush',
    primaryMuscles: ['shoulders'],
  },
  'fx:cs-single-leg-calf-raise': {
    heads: ['fx:Seated_Calf_Raise'],
    movementPattern: 'isolationLower',
    primaryMuscles: ['calves'],
  },
  'fx:cs-prone-y-t-w-raise': {
    heads: ['fx:Face_Pull'],
    movementPattern: 'isolationUpper',
    primaryMuscles: ['shoulders', 'traps'],
  },
} as const;

/** The cells that stay empty because no candidate passed the five tests (see docs/notes/B2c.md). */
const B2C_EMPTY_CELLS: readonly (readonly [string, 'bodyweight' | 'bodyweightPullUpBar'])[] = [
  ['fx:Side_Lateral_Raise', 'bodyweight'],
  ['fx:Side_Lateral_Raise', 'bodyweightPullUpBar'],
  ['fx:Bent_Over_Barbell_Row', 'bodyweight'],
  ['fx:Seated_Cable_Rows', 'bodyweight'],
  ['fx:Pullups', 'bodyweight'],
  ['fx:Close-Grip_Front_Lat_Pulldown', 'bodyweight'],
  ['fx:Barbell_Curl', 'bodyweight'],
];

async function loadFixtureCatalog() {
  const bundle = CatalogExercisesFile.parse(
    JSON.parse(await readFile(path.join(FIXTURES_DIR, 'exercises.json'), 'utf8')),
  );
  return {
    exercises: bundle.exercises,
    lookup: new Map<string, SubstitutionCandidate>(bundle.exercises.map((e) => [e.id, e])),
    byId: new Map<string, CatalogExercise>(bundle.exercises.map((e) => [e.id, e])),
  };
}

describe('[PG-8] B2c bodyweight substitutes on committed fixtures', () => {
  it('[PG-8] fills each target cell with the new member, reason chain, in both bodyweight gyms', async () => {
    const { lookup } = await loadFixtureCatalog();
    for (const [member, spec] of Object.entries(B2C_SUBSTITUTES)) {
      for (const head of spec.heads) {
        for (const gymId of ['bodyweight', 'bodyweightPullUpBar'] as const) {
          expect(substituteFor(head, REPORT_GYMS[gymId], lookup), `${head} @ ${gymId}`).toEqual({
            id: member,
            reason: 'chain',
          });
        }
      }
    }
  });

  it('[PG-8] returns each new member directly when it is the only fitting chain entry', async () => {
    const { lookup } = await loadFixtureCatalog();
    for (const [member, spec] of Object.entries(B2C_SUBSTITUTES)) {
      for (const head of spec.heads) {
        const chain = Object.hasOwn(SUBSTITUTION_CHAINS, head)
          ? (SUBSTITUTION_CHAINS[head] ?? [])
          : [];
        expect(chain.at(-1), `${head} chain ends with ${member}`).toBe(member);
        const only = lookup.get(member);
        expect(only, member).toBeDefined();
        // Restrict the lookup to the head and the new member: the member must still be picked.
        const narrow = new Map<string, SubstitutionCandidate>([
          [head, lookup.get(head) as SubstitutionCandidate],
          [member, only as SubstitutionCandidate],
        ]);
        expect(substituteFor(head, REPORT_GYMS.bodyweight, narrow)).toEqual({
          id: member,
          reason: 'chain',
        });
      }
    }
  });

  it('[PG-8] keeps each new member only at the end of the chains of the heads it serves', () => {
    for (const [member, spec] of Object.entries(B2C_SUBSTITUTES)) {
      const containing = Object.entries(SUBSTITUTION_CHAINS)
        .filter(([, chain]) => chain.includes(member))
        .map(([head]) => head)
        .sort();
      expect(containing).toEqual([...spec.heads].sort());
    }
  });

  it('[PG-8] leaves the seven cells without a safe equipment-free substitute empty', async () => {
    const { lookup } = await loadFixtureCatalog();
    for (const [head, gymId] of B2C_EMPTY_CELLS) {
      expect(substituteFor(head, REPORT_GYMS[gymId], lookup), `${head} @ ${gymId}`).toBeNull();
    }
  });

  it('[PG-8] stores the new members as bodyweight, needing nothing, no harder than the heads they serve', async () => {
    const { byId: lookup } = await loadFixtureCatalog();
    const rank = (level: string) => (EXERCISE_LEVELS as readonly string[]).indexOf(level);
    for (const [member, spec] of Object.entries(B2C_SUBSTITUTES)) {
      const ex = lookup.get(member);
      expect(ex, member).toBeDefined();
      if (ex === undefined) continue;
      expect(ex.equipment).toBe('bodyweight');
      expect(ex.needs).toEqual([]);
      expect(ex.movementPattern).toBe(spec.movementPattern);
      expect([...ex.primaryMuscles]).toEqual([...spec.primaryMuscles]);
      expect(ex.anchor).toBeNull();
      expect(ex.kx).toBeNull();
      expect(rank(ex.level)).toBeLessThanOrEqual(rank('intermediate'));
      for (const head of spec.heads) {
        const headEx = lookup.get(head);
        expect(headEx, head).toBeDefined();
        expect(rank(ex.level)).toBeLessThanOrEqual(rank(headEx?.level ?? 'beginner'));
      }
      expect(fitsGym(ex, REPORT_GYMS.bodyweight)).toBe(true);
    }
  });
});
