import { describe, expect, expectTypeOf, it } from 'vitest';
import { CatalogExercise } from '../schema/index.ts';
import {
  fitsGym,
  gymFromPreset,
  rankSubstitutes,
  substituteFor,
  type SubstitutionCandidate,
} from './index.ts';

function toCandidate(exercise: CatalogExercise): SubstitutionCandidate {
  return exercise;
}

const SAMPLE_BARBELL_BENCH = CatalogExercise.parse({
  id: 'fx:Barbell_Bench_Press_-_Medium_Grip',
  name: 'Barbell Bench Press',
  aliases: ['bench press'],
  equipment: 'barbell',
  needs: ['rack', 'bench'],
  loadType: 'barbell',
  trackingMode: 'weightReps',
  movementPattern: 'horizontalPush',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['shoulders', 'triceps'],
  unilateral: false,
  anchor: 'bench',
  kx: 1,
  restClass: 'heavyCompound',
  defaultIncrement: { kg: 2.5, lb: 5 },
  bodyweightFraction: 0,
  instructions: ['Lie on a flat bench and press the barbell to lockout.'],
  level: 'intermediate',
  mechanic: 'compound',
  force: 'push',
});

const SAMPLE_DB_BENCH = CatalogExercise.parse({
  id: 'fx:Dumbbell_Bench_Press',
  name: 'Dumbbell Bench Press',
  aliases: ['db bench'],
  equipment: 'dumbbell',
  needs: ['bench'],
  loadType: 'dumbbell',
  trackingMode: 'weightReps',
  movementPattern: 'horizontalPush',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['shoulders', 'triceps'],
  unilateral: false,
  anchor: 'bench',
  kx: 0.8,
  restClass: 'compound',
  defaultIncrement: { kg: 2.5, lb: 5 },
  bodyweightFraction: 0,
  instructions: ['Lie on a flat bench holding dumbbells and press to lockout.'],
  level: 'beginner',
  mechanic: 'compound',
  force: 'push',
});

const SAMPLE_PUSHUPS = CatalogExercise.parse({
  id: 'fx:Pushups',
  name: 'Push-Up',
  aliases: ['push-up'],
  equipment: 'bodyweight',
  loadType: 'none',
  trackingMode: 'reps',
  movementPattern: 'horizontalPush',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['shoulders', 'triceps'],
  unilateral: false,
  anchor: null,
  kx: null,
  restClass: 'highRep',
  defaultIncrement: { kg: 0, lb: 0 },
  bodyweightFraction: 0.65,
  instructions: ['Hold a rigid plank and lower your chest to just above the floor.'],
  level: 'beginner',
  mechanic: 'compound',
  force: 'push',
});

const SAMPLE_NON_CHAIN_PRESS = CatalogExercise.parse({
  id: 'fx:cs-custom-press-sample',
  name: 'Sample Barbell Press',
  aliases: [],
  equipment: 'barbell',
  needs: ['rack', 'bench'],
  loadType: 'barbell',
  trackingMode: 'weightReps',
  movementPattern: 'horizontalPush',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['shoulders', 'triceps'],
  unilateral: false,
  anchor: null,
  kx: null,
  restClass: 'heavyCompound',
  defaultIncrement: { kg: 2.5, lb: 5 },
  bodyweightFraction: 0,
  instructions: ['Press the bar smoothly from the chest to lockout.'],
  level: 'intermediate',
  mechanic: 'compound',
  force: 'push',
});

describe('[PG-8] CatalogExercise compatibility with SubstitutionCandidate', () => {
  it('[PG-8] assigns CatalogExercise directly to SubstitutionCandidate at compile time and runtime', () => {
    expectTypeOf<CatalogExercise>().toExtend<SubstitutionCandidate>();
    expect(toCandidate(SAMPLE_BARBELL_BENCH).needs).toEqual(['rack', 'bench']);
    expect(toCandidate(SAMPLE_PUSHUPS).needs).toEqual([]);
  });

  it('[PG-8] runs fitsGym, rankSubstitutes, and substituteFor directly on parsed CatalogExercise records', () => {
    const homeGym = gymFromPreset('homeGym', {
      id: '00000000-0000-4000-8000-000000000301',
      name: 'Home',
    });
    const dumbbellsBench = gymFromPreset('dumbbellsBench', {
      id: '00000000-0000-4000-8000-000000000302',
      name: 'DB & Bench',
    });
    const bodyweightOnly = gymFromPreset('bodyweight', {
      id: '00000000-0000-4000-8000-000000000303',
      name: 'Bodyweight',
    });

    expect(fitsGym(SAMPLE_BARBELL_BENCH, homeGym)).toBe(true);
    expect(fitsGym(SAMPLE_BARBELL_BENCH, dumbbellsBench)).toBe(false);
    expect(fitsGym(SAMPLE_DB_BENCH, dumbbellsBench)).toBe(true);
    expect(fitsGym(SAMPLE_DB_BENCH, bodyweightOnly)).toBe(false);
    expect(fitsGym(SAMPLE_PUSHUPS, bodyweightOnly)).toBe(true);

    const catalog = [SAMPLE_BARBELL_BENCH, SAMPLE_DB_BENCH, SAMPLE_PUSHUPS, SAMPLE_NON_CHAIN_PRESS];
    const lookup = new Map<string, CatalogExercise>(catalog.map((ex) => [ex.id, ex]));

    const rankedForDbGym = rankSubstitutes(SAMPLE_BARBELL_BENCH, catalog, dumbbellsBench);
    expect(rankedForDbGym.map((r) => r.id)).toEqual(['fx:Dumbbell_Bench_Press', 'fx:Pushups']);
    expect(rankedForDbGym[0]?.reason).toBe('samePattern');

    expect(substituteFor('fx:Barbell_Bench_Press_-_Medium_Grip', dumbbellsBench, lookup)).toEqual({
      id: 'fx:Dumbbell_Bench_Press',
      reason: 'chain',
    });
    expect(substituteFor('fx:Barbell_Bench_Press_-_Medium_Grip', bodyweightOnly, lookup)).toEqual({
      id: 'fx:Pushups',
      reason: 'chain',
    });
    expect(substituteFor('fx:cs-custom-press-sample', dumbbellsBench, lookup)).toEqual({
      id: 'fx:Dumbbell_Bench_Press',
      reason: 'samePattern',
    });
  });
});
