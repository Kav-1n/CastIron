/**
 * Unit tests for HV-1 (`TR-12` repeat workout & `TR-13` workout times):
 * - `buildRepeatedWorkout`: warm-ups kept, deleted/uncompleted sets skipped, `order` respected,
 *   reps, RIR from RPE, distance 0 -> null, 20-set cap, fallback to source targets when no
 *   completed sets, unique UUIDs, copied & cleared fields, readiness & bodyweight pass-through,
 *   and `prefillExerciseSlot` compatibility.
 * - `repeatWorkout`: blocked by `checkWorkoutSize` without a write (error toast shown), blocked
 *   when another workout is active, blocked on read-only records, and copies latest trend weight.
 * - `buildRoutineDraftFromWorkout`: maps logged distance 0 -> null.
 * - `validateWorkoutTimes` & `resolveCompletedWorkoutTimes` / `resolveActiveWorkoutTimes`:
 *   every rule and exact boundary (including 1-minute allowance and 24-hour cap), next-day end
 *   across midnight, and `day` written for a start just before midnight.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  PLANNED_SETS_MAX,
  WORKOUT_EXERCISES_MAX,
  type PlannedSet,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import { listAll, put } from '@/db';
import { prefillExerciseSlot } from '../logger/prefill';
import {
  buildRoutineDraftFromWorkout,
  canSaveWorkoutAsRoutine,
  saveWorkoutAsRoutine,
} from '../logger/saveAsRoutine';
import { checkWorkoutSize } from '../sizeGuards';
import { makeSetInput, makeUuid, makeWorkoutInput, resetTrainingTestDb } from '../test/fixtures';
import { HISTORY_COPY } from './copy';
import { buildRepeatedWorkout, repeatWorkout } from './repeat';
import {
  formatLocalDateInput,
  formatLocalTimeInput,
  localDateTimeToEpochMs,
  MAX_WORKOUT_DURATION_MS,
  parseClockTime,
  resolveActiveWorkoutTimes,
  resolveCompletedWorkoutTimes,
  validateWorkoutTimes,
  WORKOUT_TIME_FUTURE_ALLOWANCE_MS,
} from './workoutTimes';

function makeStoredSet(
  workoutId: string,
  exerciseKey: string,
  exerciseId: string,
  overrides: Partial<TableRecord<'sets'>> = {},
): TableRecord<'sets'> {
  const base = makeSetInput(workoutId, exerciseKey, exerciseId);
  return {
    ...base,
    v: 1,
    hlc: '1765000000000-0000-0000000000000001',
    fieldHlc: {},
    deleted: false,
    updatedAt: 1_765_000_000_000,
    ...overrides,
  };
}

describe('HV-1 unit: buildRepeatedWorkout & repeatWorkout (TR-12)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
  });

  it('keeps warm-ups, skips deleted and uncompleted sets, respects order, maps reps / RIR-from-RPE / distance 0 -> null, and clears source/program metadata', () => {
    const sourceId = makeUuid(1001);
    const slotBenchKey = makeUuid(1002);
    const slotRowKey = makeUuid(1003);
    const slotUnloggedKey = makeUuid(1004);
    const fallbackTargets: PlannedSet[] = [
      {
        kind: 'working',
        reps: { min: 10, max: 12 },
        load: { value: 20, unit: 'kg' },
        rir: 2,
        durationSec: null,
        distance: null,
      },
    ];

    const source = {
      ...makeWorkoutInput({
        id: sourceId,
        day: '2026-12-01',
        startedAt: new Date(2026, 11, 1, 9, 0, 0).getTime(),
        endedAt: new Date(2026, 11, 1, 10, 0, 0).getTime(),
        status: 'completed',
        name: 'Upper Power',
        routineId: makeUuid(1005),
        programId: makeUuid(1006),
        programDayIndex: 3,
        isDeload: true,
        notes: 'Felt tired at the end',
        readiness: 2,
        bodyweight: { value: 80, unit: 'kg' },
        gymAdapt: {
          gymId: makeUuid(1007),
          swappedKeys: [slotBenchKey],
          leftOutKeys: [],
        },
        exercises: [
          {
            key: slotBenchKey,
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: 'A',
            restSec: 150,
            notes: 'Arch and leg drive',
            target: {
              sets: [],
              suggestion: {
                load: { value: 85, unit: 'kg' },
                reps: 5,
                reason: 'increaseLoad',
              },
            },
          },
          {
            key: slotRowKey,
            exerciseId: 'fx:Rowing_Stationary',
            supersetGroup: 'A',
            restSec: 0,
            notes: 'Steady damper 5',
            target: { sets: [], suggestion: null },
          },
          {
            key: slotUnloggedKey,
            exerciseId: 'fx:Barbell_Curl',
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: {
              sets: fallbackTargets,
              suggestion: { load: { value: 22.5, unit: 'kg' }, reps: 10, reason: 'repeat' },
            },
          },
        ],
      }),
    };

    // Provide sets intentionally out of order, plus deleted, uncompleted, and foreign-workout sets.
    const sets: TableRecord<'sets'>[] = [
      // Working set 2 (RPE only -> RIR = 10 - 8.5 = 1.5)
      makeStoredSet(sourceId, slotBenchKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        order: 3000,
        kind: 'working',
        weight: { value: 82.5, unit: 'kg' },
        reps: 5,
        rir: null,
        rpe: 8.5,
      }),
      // Warm-up set (kept! order 1000)
      makeStoredSet(sourceId, slotBenchKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        order: 1000,
        kind: 'warmup',
        weight: { value: 60, unit: 'kg' },
        reps: 8,
        rir: null,
        rpe: null,
      }),
      // Working set 1 (explicit RIR takes precedence even if RPE also present)
      makeStoredSet(sourceId, slotBenchKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        order: 2000,
        kind: 'working',
        weight: { value: 82.5, unit: 'kg' },
        reps: 6,
        rir: 2,
        rpe: 9,
      }),
      // Deleted set -> skipped
      makeStoredSet(sourceId, slotBenchKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        order: 2500,
        kind: 'working',
        weight: { value: 90, unit: 'kg' },
        reps: 3,
        deleted: true,
      }),
      // Uncompleted set -> skipped
      makeStoredSet(sourceId, slotBenchKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        order: 4000,
        kind: 'drop',
        weight: { value: 70, unit: 'kg' },
        reps: 8,
        completedAt: null,
      }),
      // Set from another workout -> skipped
      makeStoredSet(makeUuid(1099), slotBenchKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
        order: 500,
        kind: 'working',
        weight: { value: 120, unit: 'kg' },
        reps: 1,
      }),
      // Cardio set 1: distance 0 -> null, reps null -> null
      makeStoredSet(sourceId, slotRowKey, 'fx:Rowing_Stationary', {
        order: 1000,
        kind: 'working',
        weight: null,
        reps: null,
        rir: null,
        rpe: null,
        durationSec: 300,
        distance: { value: 0, unit: 'km' },
      }),
      // Cardio set 2: positive distance preserved
      makeStoredSet(sourceId, slotRowKey, 'fx:Rowing_Stationary', {
        order: 2000,
        kind: 'working',
        weight: null,
        reps: null,
        rir: null,
        rpe: null,
        durationSec: 600,
        distance: { value: 2.5, unit: 'km' },
      }),
      // Uncompleted set on slotUnloggedKey -> slot has 0 completed sets, so keeps fallbackTargets
      makeStoredSet(sourceId, slotUnloggedKey, 'fx:Barbell_Curl', {
        order: 1000,
        completedAt: null,
      }),
    ];

    const now = new Date(2026, 11, 8, 18, 15, 0);
    const repeated = buildRepeatedWorkout(source, sets, {
      now,
      readiness: 4,
      bodyweight: { value: 79.35, unit: 'kg' },
    });

    expect(checkWorkoutSize(repeated).ok).toBe(true);

    // Top-level new, copied & cleared fields
    expect(repeated.id).not.toBe(sourceId);
    expect(repeated.day).toBe('2026-12-08');
    expect(repeated.startedAt).toBe(now.getTime());
    expect(repeated.endedAt).toBeNull();
    expect(repeated.status).toBe('active');
    expect(repeated.name).toBe('Upper Power');
    expect(repeated.routineId).toBeNull();
    expect(repeated.programId).toBeNull();
    expect(repeated.programDayIndex).toBeNull();
    expect(repeated.isDeload).toBe(false);
    expect(repeated.gymAdapt).toBeNull();
    expect(repeated.notes).toBe('');
    expect(repeated.readiness).toBe(4);
    expect(repeated.bodyweight).toEqual({ value: 79.35, unit: 'kg' });

    // Slot order, new unique keys, copied metadata & cleared suggestions
    expect(repeated.exercises).toHaveLength(3);
    const [benchSlot, rowSlot, curlSlot] = repeated.exercises;
    expect(benchSlot).toBeDefined();
    expect(rowSlot).toBeDefined();
    expect(curlSlot).toBeDefined();

    const newKeys = new Set(repeated.exercises.map((s) => s.key));
    expect(newKeys.size).toBe(3);
    expect(newKeys.has(slotBenchKey)).toBe(false);
    expect(newKeys.has(slotRowKey)).toBe(false);
    expect(newKeys.has(slotUnloggedKey)).toBe(false);

    expect(benchSlot?.exerciseId).toBe('fx:Barbell_Bench_Press_-_Medium_Grip');
    expect(benchSlot?.supersetGroup).toBe('A');
    expect(benchSlot?.restSec).toBe(150);
    expect(benchSlot?.notes).toBe('Arch and leg drive');
    expect(benchSlot?.target.suggestion).toBeNull();
    expect(benchSlot?.target.sets).toEqual([
      {
        kind: 'warmup',
        reps: { min: 8, max: 8 },
        load: { value: 60, unit: 'kg' },
        rir: null,
        durationSec: null,
        distance: null,
      },
      {
        kind: 'working',
        reps: { min: 6, max: 6 },
        load: { value: 82.5, unit: 'kg' },
        rir: 2,
        durationSec: null,
        distance: null,
      },
      {
        kind: 'working',
        reps: { min: 5, max: 5 },
        load: { value: 82.5, unit: 'kg' },
        rir: 1.5,
        durationSec: null,
        distance: null,
      },
    ]);

    // Prefill check: logger prefills warm-up + working rows with exact loads, reps, and RPE = 10 - RIR
    if (benchSlot) {
      const prefilled = prefillExerciseSlot({
        slot: benchSlot,
        trackingMode: 'weightReps',
        lastSessionSets: [],
      });
      expect(prefilled).toEqual([
        {
          kind: 'warmup',
          weight: { value: 60, unit: 'kg' },
          reps: 8,
          rir: null,
          rpe: null,
          durationSec: null,
          distance: null,
        },
        {
          kind: 'working',
          weight: { value: 82.5, unit: 'kg' },
          reps: 6,
          rir: 2,
          rpe: 8,
          durationSec: null,
          distance: null,
        },
        {
          kind: 'working',
          weight: { value: 82.5, unit: 'kg' },
          reps: 5,
          rir: 1.5,
          rpe: 8.5,
          durationSec: null,
          distance: null,
        },
      ]);
    }

    // Cardio slot: restSec 0 (Off) preserved, distance 0 mapped to null, positive distance kept
    expect(rowSlot?.restSec).toBe(0);
    expect(rowSlot?.target.sets).toEqual([
      {
        kind: 'working',
        reps: null,
        load: null,
        rir: null,
        durationSec: 300,
        distance: null,
      },
      {
        kind: 'working',
        reps: null,
        load: null,
        rir: null,
        durationSec: 600,
        distance: { value: 2.5, unit: 'km' },
      },
    ]);

    // Slot with 0 completed sets keeps restSec null (Use default) and source target.sets
    expect(curlSlot?.restSec).toBeNull();
    expect(curlSlot?.target.suggestion).toBeNull();
    expect(curlSlot?.target.sets).toEqual(fallbackTargets);
  });

  it('caps planned sets at PLANNED_SETS_MAX (20) per slot', () => {
    const sourceId = makeUuid(1100);
    const slotKey = makeUuid(1101);
    const source = makeWorkoutInput({
      id: sourceId,
      status: 'completed',
      endedAt: Date.parse('2026-12-06T11:00:00Z'),
      exercises: [
        {
          key: slotKey,
          exerciseId: 'fx:Barbell_Squat',
          supersetGroup: null,
          restSec: null,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
    });

    const sets = Array.from({ length: 25 }, (_, i) =>
      makeStoredSet(sourceId, slotKey, 'fx:Barbell_Squat', {
        id: makeUuid(1200 + i),
        order: (i + 1) * 100,
        reps: i + 1,
      }),
    );

    const repeated = buildRepeatedWorkout(source, sets, {
      now: new Date(2026, 11, 8, 9, 0, 0),
      readiness: null,
      bodyweight: null,
    });

    expect(repeated.exercises[0]?.target.sets).toHaveLength(PLANNED_SETS_MAX);
    expect(repeated.exercises[0]?.target.sets[0]?.reps).toEqual({ min: 1, max: 1 });
    expect(repeated.exercises[0]?.target.sets[19]?.reps).toEqual({ min: 20, max: 20 });
  });

  it('blocks repeatWorkout without writing when checkWorkoutSize fails', async () => {
    const sourceId = makeUuid(1300);
    // 25 slots * 20 sets with long notes exceeds MAX_RECORD_BYTES (40,960 B) while staying <= 40 slots.
    const heavyExercises: WorkoutExercise[] = Array.from({ length: 25 }, (_, idx) => ({
      key: makeUuid(1310 + idx),
      exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
      supersetGroup: 'SUPERSET-GROUP-LABEL',
      restSec: 180,
      notes: 'x'.repeat(500),
      target: { sets: [], suggestion: null },
    }));

    // Save a minimal completed workout in DB, then pass heavy completed sets that overflow the repeated candidate.
    const storedSource = await put(
      'workouts',
      makeWorkoutInput({
        id: sourceId,
        status: 'completed',
        endedAt: Date.parse('2026-12-06T11:00:00Z'),
        exercises: heavyExercises.slice(0, 1),
      }),
    );

    const oversizedSource: TableRecord<'workouts'> = {
      ...storedSource,
      exercises: heavyExercises,
    };

    const heavySets: TableRecord<'sets'>[] = heavyExercises.flatMap((slot, sIdx) =>
      Array.from({ length: PLANNED_SETS_MAX }, (_, i) =>
        makeStoredSet(sourceId, slot.key, slot.exerciseId, {
          id: makeUuid(2000 + sIdx * 25 + i),
          order: i * 100,
          weight: { value: 123.45, unit: 'kg' },
          reps: 12,
          rir: 2,
          durationSec: 120,
          distance: { value: 1.25, unit: 'km' },
        }),
      ),
    );

    const result = await repeatWorkout(oversizedSource, {
      sets: heavySets,
      now: new Date(2026, 11, 8, 12, 0, 0),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('tooLarge');
      expect(result.reason).toContain('sync size limit');
    }

    // Also test > WORKOUT_EXERCISES_MAX (41 exercises)
    const tooManySlotsSource: TableRecord<'workouts'> = {
      ...storedSource,
      exercises: Array.from({ length: WORKOUT_EXERCISES_MAX + 1 }, (_, idx) => ({
        key: makeUuid(3000 + idx),
        exerciseId: 'fx:Barbell_Squat',
        supersetGroup: null,
        restSec: null,
        notes: '',
        target: { sets: [], suggestion: null },
      })),
    };
    const resTooMany = await repeatWorkout(tooManySlotsSource, { sets: [] });
    expect(resTooMany.ok).toBe(false);

    // Verify no second workout was written to IndexedDB.
    const allWorkouts = await listAll('workouts');
    expect(allWorkouts).toHaveLength(1);
    expect(allWorkouts[0]?.id).toBe(sourceId);
  });

  it('refuses to start a second active workout when one is already in progress', async () => {
    const completedWorkout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1400),
        status: 'completed',
        endedAt: Date.parse('2026-12-05T11:00:00Z'),
        name: 'Lower A',
      }),
    );
    const activeWorkout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1401),
        status: 'active',
        endedAt: null,
        name: 'In Progress',
      }),
    );

    const res = await repeatWorkout(completedWorkout);
    expect(res).toEqual({
      ok: false,
      code: 'activeWorkout',
      reason: HISTORY_COPY.repeatActiveGuard,
      activeWorkoutId: activeWorkout.id,
    });

    const allWorkouts = await listAll('workouts');
    expect(allWorkouts).toHaveLength(2);
  });

  it('writes a new active workout with latest EWMA trend bodyweight and readiness when valid', async () => {
    await put('bodyMetrics', {
      id: makeUuid(1500),
      day: '2026-12-07',
      loggedAt: Date.parse('2026-12-07T08:00:00Z'),
      kind: 'weight',
      measure: { value: 81.4, unit: 'kg' },
      note: '',
      excludeFromTrend: false,
    });

    const slotKey = makeUuid(1502);
    const completedWorkout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1501),
        status: 'completed',
        endedAt: Date.parse('2026-12-06T11:00:00Z'),
        name: 'Pull Day',
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Pullups',
            supersetGroup: null,
            restSec: 120,
            notes: 'Dead hang',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    await put(
      'sets',
      makeSetInput(completedWorkout.id, slotKey, 'fx:Pullups', {
        id: makeUuid(1503),
        kind: 'working',
        weight: { value: 10, unit: 'kg' },
        reps: 8,
      }),
    );

    const now = new Date(2026, 11, 8, 17, 30, 0);
    const res = await repeatWorkout(completedWorkout, { now, readiness: 5 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.workout.status).toBe('active');
      expect(res.workout.name).toBe('Pull Day');
      expect(res.workout.readiness).toBe(5);
      expect(res.workout.bodyweight).toEqual({ value: 81.4, unit: 'kg' });
      expect(res.workout.exercises[0]?.target.sets).toEqual([
        {
          kind: 'working',
          reps: { min: 8, max: 8 },
          load: { value: 10, unit: 'kg' },
          rir: 2,
          durationSec: null,
          distance: null,
        },
      ]);
    }
  });

  it('maps logged distance of 0 to null in buildRoutineDraftFromWorkout so past cardio workouts save cleanly', async () => {
    const slotKey = makeUuid(1601);
    const workout = await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(1600),
        status: 'completed',
        endedAt: Date.parse('2026-12-06T11:00:00Z'),
        name: 'Conditioning',
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Rowing_Stationary',
            supersetGroup: null,
            restSec: 60,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      }),
    );
    const zeroDistSet = await put(
      'sets',
      makeSetInput(workout.id, slotKey, 'fx:Rowing_Stationary', {
        id: makeUuid(1602),
        weight: null,
        reps: null,
        durationSec: 600,
        distance: { value: 0, unit: 'km' },
      }),
    );

    const draft = buildRoutineDraftFromWorkout(workout, [zeroDistSet]);
    expect(draft.exercises[0]?.sets[0]?.distance).toBeNull();
    expect(canSaveWorkoutAsRoutine(workout, [zeroDistSet]).ok).toBe(true);

    const saved = await saveWorkoutAsRoutine(workout, [zeroDistSet]);
    expect(saved.name).toBe('Conditioning');
    expect(saved.exercises[0]?.sets[0]?.distance).toBeNull();
  });
});

describe('HV-1 unit: validateWorkoutTimes & local-time resolution (TR-13)', () => {
  const baseNow = new Date(2026, 11, 8, 15, 0, 0).getTime();

  it('enforces start <= now + 1 min boundary', () => {
    const exactBoundary = baseNow + WORKOUT_TIME_FUTURE_ALLOWANCE_MS;
    expect(validateWorkoutTimes({ startedAt: exactBoundary, endedAt: null, now: baseNow })).toEqual(
      { ok: true },
    );

    expect(
      validateWorkoutTimes({ startedAt: exactBoundary + 1, endedAt: null, now: baseNow }),
    ).toEqual({
      ok: false,
      code: 'startInFuture',
      field: 'startTime',
      message: "The start can't be in the future.",
    });
  });

  it('enforces end > start boundary (equal start and end is invalid)', () => {
    const start = baseNow - 3_600_000;
    expect(validateWorkoutTimes({ startedAt: start, endedAt: start, now: baseNow })).toEqual({
      ok: false,
      code: 'endNotAfterStart',
      field: 'endTime',
      message: 'The end must be after the start.',
    });

    expect(validateWorkoutTimes({ startedAt: start, endedAt: start - 1, now: baseNow })).toEqual({
      ok: false,
      code: 'endNotAfterStart',
      field: 'endTime',
      message: 'The end must be after the start.',
    });

    expect(validateWorkoutTimes({ startedAt: start, endedAt: start + 1, now: baseNow })).toEqual({
      ok: true,
    });
  });

  it('enforces end <= now + 1 min boundary', () => {
    const start = baseNow - 1_800_000;
    const endBoundary = baseNow + WORKOUT_TIME_FUTURE_ALLOWANCE_MS;

    expect(validateWorkoutTimes({ startedAt: start, endedAt: endBoundary, now: baseNow })).toEqual({
      ok: true,
    });

    expect(
      validateWorkoutTimes({ startedAt: start, endedAt: endBoundary + 1, now: baseNow }),
    ).toEqual({
      ok: false,
      code: 'endInFuture',
      field: 'endTime',
      message: "The end can't be in the future.",
    });
  });

  it('enforces duration <= 24 h boundary', () => {
    const end = baseNow;
    const exact24hStart = end - MAX_WORKOUT_DURATION_MS;
    expect(validateWorkoutTimes({ startedAt: exact24hStart, endedAt: end, now: baseNow })).toEqual({
      ok: true,
    });

    expect(
      validateWorkoutTimes({ startedAt: exact24hStart - 1, endedAt: end, now: baseNow }),
    ).toEqual({
      ok: false,
      code: 'durationTooLong',
      field: 'endTime',
      message: HISTORY_COPY.durationTooLongError,
    });
  });

  it('returns the first problem in order when multiple rules fail', () => {
    // Both start and end in the future -> startInFuture wins
    expect(
      validateWorkoutTimes({
        startedAt: baseNow + 120_000,
        endedAt: baseNow + 180_000,
        now: baseNow,
      }),
    ).toMatchObject({ ok: false, code: 'startInFuture', field: 'startTime' });
  });

  it('resolves overnight workouts across midnight, keeping day on the local start date', () => {
    const now = new Date(2026, 11, 8, 12, 0, 0).getTime();
    const res = resolveCompletedWorkoutTimes({
      date: '2026-12-06',
      startTime: '23:45',
      endTime: '00:35',
      now,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.day).toBe('2026-12-06');
      expect(res.endsNextDay).toBe(true);
      expect(res.durationSec).toBe(50 * 60);
      expect(formatLocalDateInput(res.startedAt)).toBe('2026-12-06');
      expect(formatLocalTimeInput(res.startedAt)).toBe('23:45');
      expect(formatLocalDateInput(res.endedAt)).toBe('2026-12-07');
      expect(formatLocalTimeInput(res.endedAt)).toBe('00:35');
    }

    // Equal start and end time does NOT roll to next day; fails with endNotAfterStart
    const equalRes = resolveCompletedWorkoutTimes({
      date: '2026-12-06',
      startTime: '18:00',
      endTime: '18:00',
      now,
    });
    expect(equalRes).toEqual({
      ok: false,
      field: 'endTime',
      message: 'The end must be after the start.',
      endsNextDay: false,
      durationSec: null,
    });
  });

  it('parses flexible clock formats and rejects empty/invalid inputs cleanly', () => {
    expect(parseClockTime('7:30')).toEqual({ hh: 7, mm: 30, normalized: '07:30' });
    expect(parseClockTime('07.45')).toEqual({ hh: 7, mm: 45, normalized: '07:45' });
    expect(parseClockTime('730')).toEqual({ hh: 7, mm: 30, normalized: '07:30' });
    expect(parseClockTime('2359')).toEqual({ hh: 23, mm: 59, normalized: '23:59' });
    expect(parseClockTime('24:00')).toBeNull();
    expect(parseClockTime('')).toBeNull();
    expect(localDateTimeToEpochMs('2026-02-30', '10:00')).toBeNull();

    const activeInvalid = resolveActiveWorkoutTimes({
      workoutDay: '2026-12-08',
      startTime: '16:00',
      now: new Date(2026, 11, 8, 15, 0, 0).getTime(),
    });
    expect(activeInvalid).toEqual({
      ok: false,
      field: 'startTime',
      message: "The start can't be in the future.",
    });
  });
});
