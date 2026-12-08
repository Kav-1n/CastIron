/**
 * Test fixtures and DB reset helper for Training unit & component tests.
 * Uses only public `@/db` and `@castiron/core/*` exports (ESLint feature-layer compliant).
 */
import type { CatalogExercise, TableRecord } from '@castiron/core/schema';
import { clearDerived, deleteDatabase, ensureMeta, getDb, openDb, type PutInput } from '@/db';
import { resetToastsForTests } from '@/ui/Toast';
import { resetRestAudioForTests } from '../logger/restTimer';
import { resetExerciseSearchIndexForTests } from '../search';

let uuidCounter = 100;

export function makeUuid(n: number = ++uuidCounter): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

export async function resetTrainingTestDb(): Promise<void> {
  await deleteDatabase();
  await openDb();
  await ensureMeta(getDb());
  await clearDerived();
  resetToastsForTests();
  resetRestAudioForTests();
  resetExerciseSearchIndexForTests();
}

export function makeCatalogExercise(
  id: string,
  overrides: Partial<CatalogExercise> = {},
): CatalogExercise {
  return {
    id,
    name: id.replace(/^fx:/, '').replace(/_/g, ' '),
    aliases: [],
    equipment: 'barbell',
    needs: [],
    loadType: 'barbell',
    trackingMode: 'weightReps',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps', 'shoulders'],
    unilateral: false,
    anchor: null,
    kx: null,
    restClass: 'heavyCompound',
    defaultIncrement: { kg: 2.5, lb: 5 },
    bodyweightFraction: 0,
    instructions: ['Perform with control.'],
    level: 'beginner',
    mechanic: 'compound',
    force: 'push',
    ...overrides,
  };
}

export async function seedCatalogExercises(items: readonly CatalogExercise[]): Promise<void> {
  const db = getDb();
  await db.catalogExercises.bulkPut([...items]);
}

export function makeWorkoutInput(
  overrides: Partial<PutInput<'workouts'>> = {},
): PutInput<'workouts'> {
  return {
    id: makeUuid(),
    day: '2026-12-06',
    startedAt: Date.parse('2026-12-06T10:00:00Z'),
    endedAt: null,
    status: 'active',
    name: 'Morning workout',
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness: null,
    bodyweight: null,
    exercises: [],
    gymAdapt: null,
    ...overrides,
  };
}

export function makeSetInput(
  workoutId: string,
  exerciseKey: string,
  exerciseId: string,
  overrides: Partial<PutInput<'sets'>> = {},
): PutInput<'sets'> {
  return {
    id: makeUuid(),
    workoutId,
    exerciseKey,
    exerciseId,
    order: 1000,
    kind: 'working',
    weight: { value: 80, unit: 'kg' },
    reps: 8,
    rir: 2,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt: Date.parse('2026-12-06T10:10:00Z'),
    pain: false,
    note: '',
    ...overrides,
  };
}

export const SAMPLE_CATALOG: readonly CatalogExercise[] = [
  makeCatalogExercise('fx:Barbell_Bench_Press_-_Medium_Grip', {
    name: 'Barbell Bench Press',
    aliases: ['bench press', 'flat bench'],
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    anchor: 'bench',
    kx: 1,
    restClass: 'heavyCompound',
  }),
  makeCatalogExercise('fx:Dumbbell_Bench_Press', {
    name: 'Dumbbell Bench Press',
    aliases: ['db bench', 'flat dumbbell press'],
    equipment: 'dumbbell',
    loadType: 'dumbbell',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    anchor: 'bench',
    kx: 0.8,
    restClass: 'compound',
  }),
  makeCatalogExercise('fx:Barbell_Squat', {
    name: 'Barbell Back Squat',
    aliases: ['back squat', 'squat'],
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes', 'hamstrings'],
    anchor: 'squat',
    kx: 1,
    restClass: 'heavyCompound',
  }),
  makeCatalogExercise('fx:Pullups', {
    name: 'Pull-Up',
    aliases: ['pull-up', 'pull up'],
    equipment: 'bodyweight',
    loadType: 'bodyweight',
    movementPattern: 'verticalPull',
    primaryMuscles: ['lats'],
    secondaryMuscles: ['biceps', 'middle-back'],
    anchor: 'pullup',
    kx: 1,
    bodyweightFraction: 1,
    restClass: 'compound',
  }),
  makeCatalogExercise('fx:Barbell_Curl', {
    name: 'Barbell Biceps Curl',
    aliases: ['bb curl', 'bicep curl'],
    equipment: 'barbell',
    loadType: 'barbell',
    movementPattern: 'isolationUpper',
    primaryMuscles: ['biceps'],
    secondaryMuscles: ['forearms'],
    anchor: 'curl',
    kx: 1,
    mechanic: 'isolation',
    force: 'pull',
    restClass: 'isolation',
  }),
  makeCatalogExercise('fx:Plank', {
    name: 'Forearm Plank',
    aliases: ['plank'],
    equipment: 'bodyweight',
    loadType: 'none',
    trackingMode: 'time',
    movementPattern: 'core',
    primaryMuscles: ['abdominals'],
    secondaryMuscles: [],
    restClass: 'highRep',
  }),
  makeCatalogExercise('fx:Rowing_Stationary', {
    name: 'Rowing Ergometer',
    aliases: ['erg row', 'concept2'],
    equipment: 'machine',
    loadType: 'none',
    trackingMode: 'distanceTime',
    movementPattern: 'conditioning',
    primaryMuscles: ['middle-back'],
    secondaryMuscles: ['quadriceps'],
    restClass: 'highRep',
  }),
];

export type AnyWorkout = TableRecord<'workouts'>;
