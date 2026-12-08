/**
 * Unit tests for B6b-2: deload signals, scheduled cadence, snooze window,
 * deload prescription, trailing-deload progression isolation, and "Update routine template"
 * (PRD PG-5, TR-9, PG-8; `docs/task-specs/B6b-2.md` §§2–3).
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_RECORD_BYTES,
  SETTINGS_DEFAULTS,
  type RoutineExercise,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import { addDays } from '@/lib/dates';
import { catalogRowToExercise, type ExerciseRecord } from '../data';
import { makeCatalogExercise, makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import { formatDeloadBannerMessage, formatSuggestionReason } from './copy';
import {
  applyDeloadToSlotTarget,
  applyDeloadToWorkoutSlots,
  buildFatigueSessions,
  computeWeeksSinceDeload,
  evaluateDeloadSignals,
  isDeloadBannerVisible,
  readDeloadDismissedUntil,
  withDeloadDismissedUntil,
} from './deload';
import { buildExerciseExposures, computeWorkoutSlotTarget } from './engine';
import {
  buildUpdatedRoutineFromWorkout,
  canUpdateRoutineTemplate,
  isRoutineUpdatable,
} from './updateRoutineTemplate';

function stampLike<T extends Record<string, unknown>>(
  base: T,
  overrides: { readonly v?: number; readonly deleted?: boolean } = {},
): T & {
  readonly v: number;
  readonly hlc: string;
  readonly updatedAt: number;
  readonly deleted: boolean;
} {
  return {
    ...base,
    v: overrides.v ?? 1,
    hlc: '0000000000000-0000-a',
    updatedAt: 1_700_000_000_000,
    deleted: overrides.deleted ?? false,
  };
}

function makeCompletedWorkout(
  overrides: Parameters<typeof makeWorkoutInput>[0] = {},
): TableRecord<'workouts'> {
  return stampLike(
    makeWorkoutInput({
      status: 'completed',
      endedAt: Date.parse('2026-12-06T11:00:00Z'),
      ...overrides,
    }),
  ) as unknown as TableRecord<'workouts'>;
}

function makeSetRecord(
  workoutId: string,
  exerciseKey: string,
  exerciseId: string,
  overrides: Parameters<typeof makeSetInput>[3] = {},
): TableRecord<'sets'> {
  return stampLike(
    makeSetInput(workoutId, exerciseKey, exerciseId, overrides),
  ) as unknown as TableRecord<'sets'>;
}

function makeRoutineRecord(
  exercises: RoutineExercise[],
  overrides: {
    readonly id?: string;
    readonly name?: string;
    readonly notes?: string;
    readonly archived?: boolean;
    readonly deleted?: boolean;
    readonly v?: number;
  } = {},
): TableRecord<'routines'> {
  return stampLike(
    {
      id: overrides.id ?? makeUuid(500),
      name: overrides.name ?? 'Upper A',
      folder: 'Split',
      notes: overrides.notes ?? 'Focus on control',
      archived: overrides.archived ?? false,
      exercises,
    },
    {
      ...(overrides.v !== undefined ? { v: overrides.v } : {}),
      ...(overrides.deleted !== undefined ? { deleted: overrides.deleted } : {}),
    },
  ) as unknown as TableRecord<'routines'>;
}

function makeExercisesMap(): Map<string, ExerciseRecord> {
  const list = [
    makeCatalogExercise('fx:Barbell_Bench_Press_-_Medium_Grip', {
      name: 'Barbell Bench Press',
      equipment: 'barbell',
      loadType: 'barbell',
      defaultIncrement: { kg: 2.5, lb: 5 },
    }),
    makeCatalogExercise('fx:Barbell_Squat', {
      name: 'Barbell Squat',
      equipment: 'barbell',
      loadType: 'barbell',
      defaultIncrement: { kg: 2.5, lb: 5 },
    }),
    makeCatalogExercise('fx:Pullups', {
      name: 'Pull-Up',
      equipment: 'bodyweight',
      loadType: 'bodyweight',
      bodyweightFraction: 1,
      defaultIncrement: { kg: 2.5, lb: 5 },
    }),
  ].map(catalogRowToExercise);
  return new Map(list.map((e) => [e.id, e]));
}

describe('[PG-5] deloadSignals mapping, scheduled cadence, snooze & banner copy', () => {
  const TODAY = '2026-12-08';
  const exercisesById = makeExercisesMap();
  const bw80 = () => 80;

  it('computes weeksSinceDeload before/after first completed deload and ignores active/discarded', () => {
    expect(computeWeeksSinceDeload([], TODAY)).toBe(0);

    // First workout 27 days ago -> 3 weeks (< 4); 28 days ago -> 4 weeks (scheduled due!).
    const w27 = makeCompletedWorkout({ day: addDays(TODAY, -27) });
    expect(computeWeeksSinceDeload([w27], TODAY)).toBe(3);
    const eval27 = evaluateDeloadSignals({
      completedWorkouts: [w27],
      allSets: [],
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: 4,
    });
    expect(eval27.signals.scheduled).toBe(false);
    expect(eval27.signals.suggest).toBe(false);

    const w28 = makeCompletedWorkout({ day: addDays(TODAY, -28) });
    expect(computeWeeksSinceDeload([w28], TODAY)).toBe(4);
    const eval28 = evaluateDeloadSignals({
      completedWorkouts: [w28],
      allSets: [],
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: 4,
    });
    expect(eval28.signals.scheduled).toBe(true);
    expect(eval28.signals.suggest).toBe(true);
    expect(formatDeloadBannerMessage(eval28.signals, 4)).toBe(
      'Deload week due — your program plans one every 4 weeks. Start a deload week (−50% sets, −10% load)?',
    );

    // An active or discarded deload workout does NOT reset weeksSinceDeload.
    const activeDeload = stampLike(
      makeWorkoutInput({ day: TODAY, status: 'active', isDeload: true }),
    ) as unknown as TableRecord<'workouts'>;
    const discardedDeload = stampLike(
      makeWorkoutInput({
        day: TODAY,
        status: 'discarded',
        endedAt: Date.parse('2026-12-08T10:30:00Z'),
        isDeload: true,
      }),
    ) as unknown as TableRecord<'workouts'>;
    expect(computeWeeksSinceDeload([w28, activeDeload, discardedDeload], TODAY)).toBe(4);

    // A completed deload workout resets weeksSinceDeload to 0.
    const completedDeload = makeCompletedWorkout({ day: addDays(TODAY, -2), isDeload: true });
    expect(computeWeeksSinceDeload([w28, completedDeload], TODAY)).toBe(0);
  });

  it('requires at least 2 signals when unscheduled: 2 declining lifts alone do not suggest, adding 3 low readiness or +1 RPE does', () => {
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const squat = 'fx:Barbell_Squat';
    const kBench = makeUuid(1);
    const kSquat = makeUuid(2);

    const w1 = makeCompletedWorkout({
      id: makeUuid(10),
      day: addDays(TODAY, -10),
      startedAt: Date.parse('2026-11-28T10:00:00Z'),
      readiness: 4,
    });
    const w2 = makeCompletedWorkout({
      id: makeUuid(11),
      day: addDays(TODAY, -5),
      startedAt: Date.parse('2026-12-03T10:00:00Z'),
      readiness: 4,
    });
    const w3 = makeCompletedWorkout({
      id: makeUuid(12),
      day: addDays(TODAY, -1),
      startedAt: Date.parse('2026-12-07T10:00:00Z'),
      readiness: 4,
    });

    // Bench drops 100x5 -> 90x5 (-10%); Squat drops 140x5 -> 125x5 (-10.7%) -> 2 declining lifts (1 signal).
    const setsBase = [
      makeSetRecord(w1.id, kBench, bench, { weight: { value: 100, unit: 'kg' }, reps: 5, rir: 2 }),
      makeSetRecord(w1.id, kSquat, squat, { weight: { value: 140, unit: 'kg' }, reps: 5, rir: 2 }),
      makeSetRecord(w3.id, kBench, bench, { weight: { value: 90, unit: 'kg' }, reps: 5, rir: 2 }),
      makeSetRecord(w3.id, kSquat, squat, { weight: { value: 125, unit: 'kg' }, reps: 5, rir: 2 }),
    ];

    const oneSignal = evaluateDeloadSignals({
      completedWorkouts: [w1, w2, w3],
      allSets: setsBase,
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: null,
    });
    expect(oneSignal.signals.decliningLifts).toBe(2);
    expect(oneSignal.signals.signalCount).toBe(1);
    expect(oneSignal.signals.suggest).toBe(false);

    // Add 3 low-readiness sessions (1..2) -> 2 signals -> suggest: true!
    const lowReadinessWorkouts = [
      { ...w1, readiness: 2 as const },
      { ...w2, readiness: 1 as const },
      { ...w3, readiness: 2 as const },
    ];
    const twoSignalsReadiness = evaluateDeloadSignals({
      completedWorkouts: lowReadinessWorkouts,
      allSets: setsBase,
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: null,
    });
    expect(twoSignalsReadiness.signals.signalCount).toBe(2);
    expect(twoSignalsReadiness.signals.suggest).toBe(true);
    expect(formatDeloadBannerMessage(twoSignalsReadiness.signals, null)).toBe(
      'Deload suggested — 2 lifts trending down and 3 low-readiness sessions over the last 2 weeks. Start a deload week (−50% sets, −10% load)?',
    );

    // Instead of low readiness, add a +1 matched RPE rise at 100 kg (via RIR 3 -> RPE 7 to RIR 1 -> RPE 9).
    const setsWithRpeRise = [
      makeSetRecord(w1.id, kBench, bench, {
        weight: { value: 100, unit: 'kg' },
        reps: 5,
        rir: 3,
        rpe: null,
      }),
      makeSetRecord(w1.id, kSquat, squat, {
        weight: { value: 140, unit: 'kg' },
        reps: 5,
        rir: 2,
      }),
      makeSetRecord(w2.id, kBench, bench, {
        weight: { value: 100, unit: 'kg' },
        reps: 5,
        rir: null,
        rpe: 9,
      }),
      makeSetRecord(w3.id, kBench, bench, {
        weight: { value: 90, unit: 'kg' },
        reps: 5,
        rir: 2,
      }),
      makeSetRecord(w3.id, kSquat, squat, {
        weight: { value: 125, unit: 'kg' },
        reps: 5,
        rir: 2,
      }),
    ];
    const twoSignalsRpe = evaluateDeloadSignals({
      completedWorkouts: [w1, w2, w3],
      allSets: setsWithRpeRise,
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: null,
    });
    expect(twoSignalsRpe.signals.avgMatchedRpeChange).toBeGreaterThanOrEqual(1);
    expect(twoSignalsRpe.signals.signalCount).toBe(2);
    expect(twoSignalsRpe.signals.suggest).toBe(true);
    expect(formatDeloadBannerMessage(twoSignalsRpe.signals, null)).toBe(
      'Deload suggested — 2 lifts trending down and the same weights feeling harder over the last 2 weeks. Start a deload week (−50% sets, −10% load)?',
    );

    // All 3 signals join with ", " and a final " and ".
    const allThree = evaluateDeloadSignals({
      completedWorkouts: lowReadinessWorkouts,
      allSets: setsWithRpeRise,
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: null,
    });
    expect(allThree.signals.signalCount).toBe(3);
    expect(formatDeloadBannerMessage(allThree.signals, null)).toBe(
      'Deload suggested — 2 lifts trending down, the same weights feeling harder and 3 low-readiness sessions over the last 2 weeks. Start a deload week (−50% sets, −10% load)?',
    );
  });

  it('produces one lift entry per exerciseId across duplicate slots, falls back to last set when no e1RM, and skips warmup-only exercises', () => {
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const squat = 'fx:Barbell_Squat';
    const pullup = 'fx:Pullups';
    const slot1 = makeUuid(21);
    const slot2 = makeUuid(22);
    const slot3 = makeUuid(23);
    const slot4 = makeUuid(24);

    const w = makeCompletedWorkout({
      id: makeUuid(20),
      day: TODAY,
      exercises: [
        {
          key: slot1,
          exerciseId: bench,
          supersetGroup: null,
          restSec: null,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        {
          key: slot2,
          exerciseId: bench,
          supersetGroup: null,
          restSec: null,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        {
          key: slot3,
          exerciseId: squat,
          supersetGroup: null,
          restSec: null,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        {
          key: slot4,
          exerciseId: pullup,
          supersetGroup: null,
          restSec: null,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
    });

    const sets = [
      // Duplicate bench slots -> must collapse into ONE entry picking the higher e1RM set (100x5).
      makeSetRecord(w.id, slot1, bench, {
        order: 1000,
        weight: { value: 80, unit: 'kg' },
        reps: 5,
        rpe: 7,
        rir: null,
      }),
      makeSetRecord(w.id, slot2, bench, {
        order: 1000,
        weight: { value: 100, unit: 'kg' },
        reps: 5,
        rpe: 8.5,
        rir: null,
      }),
      // Squat has only a warmup + an incomplete working set -> MUST get no entry!
      makeSetRecord(w.id, slot3, squat, {
        order: 500,
        kind: 'warmup',
        weight: { value: 60, unit: 'kg' },
        reps: 5,
      }),
      makeSetRecord(w.id, slot3, squat, {
        order: 1000,
        kind: 'working',
        completedAt: null,
        weight: { value: 120, unit: 'kg' },
        reps: 5,
      }),
      // Pullup has high reps (>12 -> e1rm is null) -> falls back to LAST working set with e1rmKg: null and bodyweightLoadKg (80 + 5 = 85).
      makeSetRecord(w.id, slot4, pullup, {
        order: 1000,
        weight: { value: 0, unit: 'kg' },
        reps: 15,
        rir: 3,
        rpe: null,
      }),
      makeSetRecord(w.id, slot4, pullup, {
        order: 2000,
        weight: { value: 5, unit: 'kg' },
        reps: 15,
        rir: 1,
        rpe: null,
      }),
    ];

    const sessions = buildFatigueSessions({
      completedWorkouts: [w],
      allSets: sets,
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
    });
    expect(sessions).toHaveLength(1);
    const lifts = sessions[0]?.lifts ?? [];
    expect(lifts).toHaveLength(2);

    const benchEntry = lifts.find((l) => l.id === bench);
    expect(benchEntry).toBeDefined();
    expect(benchEntry?.loadKg).toBe(100);
    expect(benchEntry?.rpe).toBe(8.5);
    expect(benchEntry?.e1rmKg).toBeGreaterThan(100);

    const pullupEntry = lifts.find((l) => l.id === pullup);
    expect(pullupEntry).toBeDefined();
    expect(pullupEntry?.loadKg).toBe(85); // 80 kg bw * 1.0 + 5 kg added
    expect(pullupEntry?.e1rmKg).toBeNull();
    expect(pullupEntry?.rpe).toBe(9); // 10 - rir(1)
  });

  it('snoozes via deloadDismissedUntil (hidden on day 6, visible on day 7) while preserving other schemeState keys', () => {
    const existing = {
      rotationCursor: 3,
      skippedDays: ['2026-12-01'],
      trainingMaxes: { squat: { value: 140, unit: 'kg' } },
    };
    const next = withDeloadDismissedUntil(existing, TODAY);
    expect(next['rotationCursor']).toBe(3);
    expect(next['skippedDays']).toEqual(['2026-12-01']);
    expect(next['trainingMaxes']).toEqual({ squat: { value: 140, unit: 'kg' } });

    const until = readDeloadDismissedUntil(next);
    expect(until).toBe('2026-12-15');
    expect(isDeloadBannerVisible({ suggest: true }, addDays(TODAY, 6), until)).toBe(false);
    expect(isDeloadBannerVisible({ suggest: true }, addDays(TODAY, 7), until)).toBe(true);
    expect(isDeloadBannerVisible({ suggest: false }, addDays(TODAY, 7), until)).toBe(false);
  });

  it('hides fatigue banner the day after a completed deload, excludes deload sessions from lifts, and keeps scheduled reset', () => {
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const squat = 'fx:Barbell_Squat';
    const k1 = makeUuid(160);
    const k2 = makeUuid(161);

    // E2E scenario: 2 declining lifts (bench & squat) + 3 low-readiness sessions in the last 14 days.
    const w1 = makeCompletedWorkout({
      id: makeUuid(162),
      day: addDays(TODAY, -10),
      startedAt: Date.parse('2026-11-28T10:00:00Z'),
      readiness: 2,
    });
    const w2 = makeCompletedWorkout({
      id: makeUuid(163),
      day: addDays(TODAY, -6),
      startedAt: Date.parse('2026-12-02T10:00:00Z'),
      readiness: 2,
    });
    const w3 = makeCompletedWorkout({
      id: makeUuid(164),
      day: addDays(TODAY, -2),
      startedAt: Date.parse('2026-12-06T10:00:00Z'),
      readiness: 1,
    });
    const baseSets = [
      makeSetRecord(w1.id, k1, bench, { weight: { value: 100, unit: 'kg' }, reps: 8, rpe: 8 }),
      makeSetRecord(w1.id, k2, squat, { weight: { value: 140, unit: 'kg' }, reps: 5, rpe: 8 }),
      makeSetRecord(w2.id, k1, bench, { weight: { value: 92.5, unit: 'kg' }, reps: 8, rpe: 8.5 }),
      makeSetRecord(w2.id, k2, squat, { weight: { value: 130, unit: 'kg' }, reps: 5, rpe: 8.5 }),
      makeSetRecord(w3.id, k1, bench, { weight: { value: 87.5, unit: 'kg' }, reps: 8, rpe: 9 }),
      makeSetRecord(w3.id, k2, squat, { weight: { value: 122.5, unit: 'kg' }, reps: 5, rpe: 9 }),
    ];

    // Before deload: banner fires (2+ signals).
    const beforeRes = evaluateDeloadSignals({
      completedWorkouts: [w1, w2, w3],
      allSets: baseSets,
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: null,
    });
    expect(beforeRes.signals.suggest).toBe(true);
    expect(beforeRes.signals.signalCount).toBeGreaterThanOrEqual(2);

    // Complete a deload workout with lighter (-10%) loads yesterday; check banner on TODAY (next day).
    const deloadDay = addDays(TODAY, -1);
    const deloadWorkout = makeCompletedWorkout({
      id: makeUuid(165),
      day: deloadDay,
      startedAt: Date.parse('2026-12-07T10:00:00Z'),
      isDeload: true,
      readiness: 2,
    });
    const deloadSets = [
      makeSetRecord(deloadWorkout.id, k1, bench, {
        weight: { value: 77.5, unit: 'kg' },
        reps: 8,
        rpe: 6,
      }),
      makeSetRecord(deloadWorkout.id, k2, squat, {
        weight: { value: 110, unit: 'kg' },
        reps: 5,
        rpe: 6,
      }),
    ];

    const sessionsAfterDeload = buildFatigueSessions({
      completedWorkouts: [w1, w2, w3, deloadWorkout],
      allSets: [...baseSets, ...deloadSets],
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
    });
    expect(sessionsAfterDeload).toEqual([]);

    // Scheduled path (first workout 35 days ago, deloadEveryWeeks: 4) also resets after completed deload.
    const wOld = makeCompletedWorkout({
      id: makeUuid(166),
      day: addDays(TODAY, -35),
      startedAt: Date.parse('2026-11-03T10:00:00Z'),
    });
    const allWorkouts = [wOld, w1, w2, w3, deloadWorkout];
    const afterRes = evaluateDeloadSignals({
      completedWorkouts: allWorkouts,
      allSets: [...baseSets, ...deloadSets],
      exercisesById,
      bodyweightKgOn: bw80,
      today: TODAY,
      deloadEveryWeeks: 4,
    });
    expect(afterRes.signals.suggest).toBe(false);
    expect(afterRes.signals.decliningLifts).toBe(0);
    expect(afterRes.signals.lowReadinessSessions).toBe(0);
    expect(afterRes.signals.scheduled).toBe(false);
    expect(computeWeeksSinceDeload(allWorkouts, TODAY)).toBe(0);
  });

  it('uses singular "every week" for 1-week deload cadence and plural "every N weeks" otherwise', () => {
    const scheduledInput = {
      signalCount: 0,
      decliningLifts: 0,
      avgMatchedRpeChange: null,
      lowReadinessSessions: 0,
      scheduled: true,
    };
    expect(formatDeloadBannerMessage(scheduledInput, 1, 'en-US')).toBe(
      'Deload week due — your program plans one every week. Start a deload week (−50% sets, −10% load)?',
    );
    expect(formatDeloadBannerMessage(scheduledInput, 4, 'en-US')).toBe(
      'Deload week due — your program plans one every 4 weeks. Start a deload week (−50% sets, −10% load)?',
    );
  });
});

describe('[PG-5] deloadPrescription transforms and trailing-deload progression isolation', () => {
  const exercisesById = makeExercisesMap();

  it('halves working sets (4->2, 3->2, 1->1), keeps warmups, reduces loaded slots -10% rounded down on tie, and raises unloaded RIR +3 capped at 10', () => {
    // Loaded slot: 1 warmup + 4 working sets at 100 kg -> 1 warmup + 2 working sets at 90 kg, rir kept, reason 'deload'.
    const loadedTarget: WorkoutExercise['target'] = {
      sets: [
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
          reps: { min: 8, max: 10 },
          load: { value: 100, unit: 'kg' },
          rir: 2,
          durationSec: null,
          distance: null,
        },
        {
          kind: 'working',
          reps: { min: 8, max: 10 },
          load: { value: 100, unit: 'kg' },
          rir: 2,
          durationSec: null,
          distance: null,
        },
        {
          kind: 'working',
          reps: { min: 8, max: 10 },
          load: { value: 100, unit: 'kg' },
          rir: 2,
          durationSec: null,
          distance: null,
        },
        {
          kind: 'working',
          reps: { min: 8, max: 10 },
          load: { value: 100, unit: 'kg' },
          rir: 2,
          durationSec: null,
          distance: null,
        },
      ],
      suggestion: { load: { value: 100, unit: 'kg' }, reps: 8, reason: 'repeat' },
    };
    const deloaded = applyDeloadToSlotTarget({
      target: loadedTarget,
      incrementKg: 2.5,
      massUnit: 'kg',
    });
    expect(deloaded.sets).toHaveLength(3); // 1 warmup + 2 working
    expect(deloaded.sets[0]?.kind).toBe('warmup');
    expect(deloaded.sets[0]?.load).toEqual({ value: 60, unit: 'kg' });
    expect(deloaded.sets[1]?.load).toEqual({ value: 90, unit: 'kg' });
    expect(deloaded.sets[1]?.rir).toBe(2);
    expect(deloaded.sets[2]?.load).toEqual({ value: 90, unit: 'kg' });
    expect(deloaded.suggestion).toEqual({
      load: { value: 90, unit: 'kg' },
      reps: 8,
      reason: 'deload',
    });
    expect(formatSuggestionReason({ suggestion: deloaded.suggestion, massUnit: 'kg' })).toBe(
      'Deload week — lighter target to recover: 90 kg × 8',
    );

    // 3 working sets -> 2 (core rounds 1.5 up); 1 working set -> 1.
    const threeWorking: WorkoutExercise['target'] = {
      sets: [0, 1, 2].map(() => ({
        kind: 'working' as const,
        reps: { min: 5, max: 5 },
        load: { value: 85, unit: 'kg' as const }, // 85 * 0.9 = 76.5 -> 77.5 on 2.5 grid
        rir: 2,
        durationSec: null,
        distance: null,
      })),
      suggestion: null,
    };
    const deload3 = applyDeloadToSlotTarget({
      target: threeWorking,
      incrementKg: 2.5,
      massUnit: 'kg',
    });
    expect(deload3.sets).toHaveLength(2);
    expect(deload3.sets[0]?.load).toEqual({ value: 77.5, unit: 'kg' });

    const oneWorking: WorkoutExercise['target'] = {
      sets: [
        {
          kind: 'working',
          reps: { min: 10, max: 10 },
          load: { value: 50, unit: 'kg' },
          rir: 2,
          durationSec: null,
          distance: null,
        },
      ],
      suggestion: null,
    };
    expect(
      applyDeloadToSlotTarget({ target: oneWorking, incrementKg: 2.5, massUnit: 'kg' }).sets,
    ).toHaveLength(1);

    // Unloaded / assisted slot with rir: 8 -> rir capped at 10, load kept unchanged.
    const assistedTarget: WorkoutExercise['target'] = {
      sets: [0, 1, 2, 3].map(() => ({
        kind: 'working' as const,
        reps: { min: 8, max: 12 },
        load: { value: -15, unit: 'kg' as const },
        rir: 8,
        durationSec: null,
        distance: null,
      })),
      suggestion: null,
    };
    const deloadAssisted = applyDeloadToSlotTarget({
      target: assistedTarget,
      incrementKg: 2.5,
      massUnit: 'kg',
    });
    expect(deloadAssisted.sets).toHaveLength(2);
    expect(deloadAssisted.sets[0]?.load).toEqual({ value: -15, unit: 'kg' });
    expect(deloadAssisted.sets[0]?.rir).toBe(10);
    expect(deloadAssisted.suggestion?.reason).toBe('deload');

    // Unloaded slot with rir: null -> only fewer sets, rir stays null.
    const noRirTarget: WorkoutExercise['target'] = {
      sets: [0, 1, 2, 3].map(() => ({
        kind: 'working' as const,
        reps: { min: 12, max: 15 },
        load: null,
        rir: null,
        durationSec: null,
        distance: null,
      })),
      suggestion: null,
    };
    const deloadNoRir = applyDeloadToSlotTarget({
      target: noRirTarget,
      incrementKg: 2.5,
      massUnit: 'kg',
    });
    expect(deloadNoRir.sets).toHaveLength(2);
    expect(deloadNoRir.sets[0]?.rir).toBeNull();
    expect(deloadNoRir.suggestion?.reason).toBe('deload');

    // Warmups-only slot (no working sets) is left unchanged.
    const warmupOnly: WorkoutExercise['target'] = {
      sets: [
        {
          kind: 'warmup',
          reps: { min: 10, max: 10 },
          load: { value: 20, unit: 'kg' },
          rir: null,
          durationSec: null,
          distance: null,
        },
      ],
      suggestion: null,
    };
    expect(applyDeloadToSlotTarget({ target: warmupOnly, incrementKg: 2.5, massUnit: 'kg' })).toBe(
      warmupOnly,
    );
  });

  it('transforms duplicate exerciseId slots independently', () => {
    const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const slots: WorkoutExercise[] = [
      {
        key: makeUuid(31),
        exerciseId: bench,
        supersetGroup: null,
        restSec: null,
        notes: '',
        target: {
          sets: [0, 1, 2, 3].map(() => ({
            kind: 'working',
            reps: { min: 5, max: 5 },
            load: { value: 100, unit: 'kg' },
            rir: 2,
            durationSec: null,
            distance: null,
          })),
          suggestion: null,
        },
      },
      {
        key: makeUuid(32),
        exerciseId: bench,
        supersetGroup: null,
        restSec: null,
        notes: '',
        target: {
          sets: [0, 1, 2, 3].map(() => ({
            kind: 'working',
            reps: { min: 10, max: 12 },
            load: { value: 70, unit: 'kg' },
            rir: 2,
            durationSec: null,
            distance: null,
          })),
          suggestion: null,
        },
      },
    ];
    const transformed = applyDeloadToWorkoutSlots({
      slots,
      exercisesById,
      prefsByExId: new Map(),
      massUnit: 'kg',
    });
    expect(transformed[0]?.target.sets).toHaveLength(2);
    expect(transformed[0]?.target.sets[0]?.load).toEqual({ value: 90, unit: 'kg' });
    expect(transformed[1]?.target.sets).toHaveLength(2);
    expect(transformed[1]?.target.sets[0]?.load).toEqual({ value: 62.5, unit: 'kg' }); // 70 * 0.9 = 63 -> 62.5
  });

  it('never lets a completed deload workout advance or regress the next normal progression suggestion', () => {
    const benchId = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const ex = exercisesById.get(benchId);
    if (!ex) throw new Error('Expected bench exercise');
    const slotKey = makeUuid(40);
    const wNormal = makeCompletedWorkout({
      id: makeUuid(41),
      day: '2026-12-01',
      startedAt: Date.parse('2026-12-01T10:00:00Z'),
      isDeload: false,
    });
    const wDeload = makeCompletedWorkout({
      id: makeUuid(42),
      day: '2026-12-05',
      startedAt: Date.parse('2026-12-05T10:00:00Z'),
      isDeload: true,
    });
    const normalSets = [
      makeSetRecord(wNormal.id, slotKey, benchId, {
        order: 1000,
        weight: { value: 100, unit: 'kg' },
        reps: 8,
        rir: 2,
      }),
      makeSetRecord(wNormal.id, slotKey, benchId, {
        order: 2000,
        weight: { value: 100, unit: 'kg' },
        reps: 8,
        rir: 2,
      }),
    ];
    const deloadSets = [
      makeSetRecord(wDeload.id, slotKey, benchId, {
        order: 1000,
        weight: { value: 90, unit: 'kg' },
        reps: 10,
        rir: 3,
      }),
    ];
    const routineSlot: RoutineExercise = {
      key: slotKey,
      exerciseId: benchId,
      supersetGroup: null,
      restSec: null,
      notes: '',
      sets: [0, 1].map(() => ({
        kind: 'working',
        reps: { min: 8, max: 10 },
        load: null,
        rir: 2,
        durationSec: null,
        distance: null,
      })),
      progression: { rule: 'double', increment: null },
    };

    const beforeDeloadExposures = buildExerciseExposures({
      exercise: ex,
      completedWorkouts: [wNormal],
      setsForExercise: normalSets,
      bodyweightKgOn: () => 80,
    });
    const afterDeloadExposures = buildExerciseExposures({
      exercise: ex,
      completedWorkouts: [wNormal, wDeload],
      setsForExercise: [...normalSets, ...deloadSets],
      bodyweightKgOn: () => 80,
    });

    const targetBefore = computeWorkoutSlotTarget({
      slot: routineSlot,
      exercise: ex,
      pref: null,
      settings: SETTINGS_DEFAULTS,
      exposures: beforeDeloadExposures,
      currentBodyweightKg: 80,
    });
    const targetAfter = computeWorkoutSlotTarget({
      slot: routineSlot,
      exercise: ex,
      pref: null,
      settings: SETTINGS_DEFAULTS,
      exposures: afterDeloadExposures,
      currentBodyweightKg: 80,
    });
    expect(targetAfter.suggestion).toEqual(targetBefore.suggestion);
    expect(targetAfter.suggestion?.load).toEqual({ value: 100, unit: 'kg' });
  });
});

describe('[TR-9] [PG-8] Update routine template: slot matching, gymAdapt & K17 size guards', () => {
  const bench = 'fx:Barbell_Bench_Press_-_Medium_Grip';
  const squat = 'fx:Barbell_Squat';
  const pullup = 'fx:Pullups';

  function makeRoutineSlot(
    key: string,
    exerciseId: string,
    rule: RoutineExercise['progression']['rule'] = 'double',
    incrementValue: number | null = null,
    notes = '',
  ): RoutineExercise {
    return {
      key,
      exerciseId,
      supersetGroup: null,
      restSec: 120,
      notes,
      sets: [
        {
          kind: 'working',
          reps: { min: 8, max: 10 },
          load: { value: 80, unit: 'kg' },
          rir: 2,
          durationSec: null,
          distance: null,
        },
      ],
      progression: {
        rule,
        increment: incrementValue !== null ? { value: incrementValue, unit: 'kg' } : null,
      },
    };
  }

  function makeWorkoutSlot(key: string, exerciseId: string, notes = ''): WorkoutExercise {
    return {
      key,
      exerciseId,
      supersetGroup: null,
      restSec: 90,
      notes,
      target: { sets: [], suggestion: null },
    };
  }

  it("copies rest Off (0) and Use default (null) from the workout slot unchanged, and keeps a kept gym-adapted slot's own rest", () => {
    const kOff = makeUuid(701);
    const kDefault = makeUuid(702);
    const kCustom = makeUuid(703);
    const kLeftOut = makeUuid(704);
    const kLeftOutDefault = makeUuid(705);
    const routine = makeRoutineRecord([
      makeRoutineSlot(kOff, bench),
      makeRoutineSlot(kDefault, squat),
      makeRoutineSlot(kCustom, pullup),
      { ...makeRoutineSlot(kLeftOut, bench), restSec: 0 },
      { ...makeRoutineSlot(kLeftOutDefault, squat), restSec: null },
    ]);
    const workout = makeCompletedWorkout({
      id: makeUuid(700),
      routineId: routine.id,
      gymAdapt: {
        gymId: makeUuid(799),
        swappedKeys: [],
        leftOutKeys: [kLeftOut, kLeftOutDefault],
      },
      exercises: [
        { ...makeWorkoutSlot(kOff, bench), restSec: 0 },
        { ...makeWorkoutSlot(kDefault, squat), restSec: null },
        { ...makeWorkoutSlot(kCustom, pullup), restSec: 45 },
      ],
    });
    const sets = [
      makeSetRecord(workout.id, kOff, bench, {
        order: 1000,
        weight: { value: 80, unit: 'kg' },
        reps: 8,
      }),
      makeSetRecord(workout.id, kDefault, squat, {
        order: 1000,
        weight: { value: 100, unit: 'kg' },
        reps: 5,
      }),
      makeSetRecord(workout.id, kCustom, pullup, { order: 1000, weight: null, reps: 10 }),
    ];

    const updated = buildUpdatedRoutineFromWorkout(routine, workout, sets);
    expect(updated.exercises.map((slot) => [slot.key, slot.restSec])).toEqual([
      [kOff, 0],
      [kDefault, null],
      [kCustom, 45],
      [kLeftOut, 0],
      [kLeftOutDefault, null],
    ]);
  });

  it('checks eligibility (live, non-archived, writable)', () => {
    expect(isRoutineUpdatable(null)).toBe(false);
    expect(isRoutineUpdatable(makeRoutineRecord([]))).toBe(true);
    expect(isRoutineUpdatable(makeRoutineRecord([], { archived: true }))).toBe(false);
    expect(isRoutineUpdatable(makeRoutineRecord([], { deleted: true }))).toBe(false);
    expect(isRoutineUpdatable(makeRoutineRecord([], { v: 2 }))).toBe(false);
  });

  it('preserves k-th progression rules counting skipped slots, drops warmups/unchecked sets, and defaults new exercises to double', () => {
    const k1 = makeUuid(101);
    const k2 = makeUuid(102);
    const k3 = makeUuid(103);
    const routine = makeRoutineRecord([
      makeRoutineSlot(k1, bench, 'linear', 5),
      makeRoutineSlot(k2, bench, 'rpe', 2.5),
    ]);

    const workout = makeCompletedWorkout({
      id: makeUuid(100),
      routineId: routine.id,
      exercises: [
        makeWorkoutSlot(k1, bench, 'skipped slot'), // 0 completed working sets -> skipped, still counts as k=0!
        makeWorkoutSlot(k2, bench, 'kept second'), // k=1 -> must keep k=1 old progression ('rpe', 2.5)!
        makeWorkoutSlot(k3, squat, 'new lift'), // new exercise -> default { rule: 'double', increment: null }
      ],
    });

    const sets = [
      // k1 has only a warmup + unchecked working set -> skipped
      makeSetRecord(workout.id, k1, bench, { order: 500, kind: 'warmup', reps: 10 }),
      makeSetRecord(workout.id, k1, bench, {
        order: 1000,
        kind: 'working',
        completedAt: null,
        reps: 8,
      }),
      // k2 has 1 warmup + 2 completed working sets (8 reps and 10 reps -> rep range 8..10)
      makeSetRecord(workout.id, k2, bench, { order: 500, kind: 'warmup', reps: 10 }),
      makeSetRecord(workout.id, k2, bench, {
        order: 1000,
        kind: 'working',
        weight: { value: 85, unit: 'kg' },
        reps: 8,
        rir: 2,
      }),
      makeSetRecord(workout.id, k2, bench, {
        order: 2000,
        kind: 'working',
        weight: { value: 85, unit: 'kg' },
        reps: 10,
        rir: 1,
      }),
      // k3 has 1 completed working set
      makeSetRecord(workout.id, k3, squat, {
        order: 1000,
        kind: 'working',
        weight: { value: 120, unit: 'kg' },
        reps: 5,
        rir: 2,
      }),
    ];

    const updated = buildUpdatedRoutineFromWorkout(routine, workout, sets);
    expect(updated.exercises).toHaveLength(2);
    expect(updated.exercises[0]?.key).toBe(k2);
    expect(updated.exercises[0]?.progression).toEqual({
      rule: 'rpe',
      increment: { value: 2.5, unit: 'kg' },
    });
    expect(updated.exercises[0]?.sets).toHaveLength(2);
    expect(updated.exercises[0]?.sets[0]?.reps).toEqual({ min: 8, max: 10 });
    expect(updated.exercises[1]?.key).toBe(k3);
    expect(updated.exercises[1]?.progression).toEqual({ rule: 'double', increment: null });
  });

  it('keeps gym-adapted swapped and left-out slots intact in exact positions, excludes them from k-th matching, and skips missing swapped keys', () => {
    const kFirstLeftOut = makeUuid(201);
    const kDoneA = makeUuid(202);
    const kMidLeftOut = makeUuid(203);
    const kSwapped = makeUuid(204);
    const kDoneB = makeUuid(205);
    const kGoneSwap = makeUuid(206);

    const oldFirst = makeRoutineSlot(kFirstLeftOut, squat, 'linear', 5, 'original squat');
    const oldDoneA = makeRoutineSlot(kDoneA, bench, 'rpe', 2.5, 'old bench');
    const oldMid = makeRoutineSlot(kMidLeftOut, pullup, 'none', null, 'original pullup');
    const oldSwapped = makeRoutineSlot(kSwapped, bench, 'linear', 5, 'original barbell bench');
    const oldDoneB = makeRoutineSlot(kDoneB, bench, 'double', 2.5, 'second unadapted bench');

    const routine = makeRoutineRecord([oldFirst, oldDoneA, oldMid, oldSwapped, oldDoneB]);

    const workout = makeCompletedWorkout({
      id: makeUuid(200),
      routineId: routine.id,
      gymAdapt: {
        gymId: makeUuid(299),
        swappedKeys: [kSwapped, kGoneSwap],
        leftOutKeys: [kFirstLeftOut, kMidLeftOut],
      },
      exercises: [
        makeWorkoutSlot(kDoneA, bench, 'done A'),
        makeWorkoutSlot(kSwapped, pullup, 'swapped in workout'), // must restore oldSwapped right here!
        makeWorkoutSlot(kGoneSwap, pullup, 'routine no longer has this key'), // skipped!
        makeWorkoutSlot(kDoneB, bench, 'done B'), // k=1 for unadapted bench -> gets oldDoneB's progression!
      ],
    });

    const sets = [
      makeSetRecord(workout.id, kDoneA, bench, {
        order: 1000,
        weight: { value: 90, unit: 'kg' },
        reps: 8,
      }),
      makeSetRecord(workout.id, kSwapped, pullup, { order: 1000, weight: null, reps: 12 }),
      makeSetRecord(workout.id, kGoneSwap, pullup, { order: 1000, weight: null, reps: 10 }),
      makeSetRecord(workout.id, kDoneB, bench, {
        order: 1000,
        weight: { value: 70, unit: 'kg' },
        reps: 12,
      }),
    ];

    const updated = buildUpdatedRoutineFromWorkout(routine, workout, sets);
    expect(updated.exercises.map((s) => s.key)).toEqual([
      kFirstLeftOut, // left-out first slot stays first
      kDoneA,
      kMidLeftOut, // left-out middle slot goes right after nearest earlier old slot (kDoneA)
      kSwapped, // swapped slot kept in place of workout slot kSwapped
      kDoneB,
    ]);
    expect(updated.exercises[0]).toEqual(oldFirst);
    expect(updated.exercises[2]).toEqual(oldMid);
    expect(updated.exercises[3]).toEqual(oldSwapped);
    // Unadapted bench slots kDoneA (k=0) and kDoneB (k=1) matched oldDoneA and oldDoneB (skipping kept oldSwapped!).
    expect(updated.exercises[1]?.progression).toEqual({
      rule: 'rpe',
      increment: { value: 2.5, unit: 'kg' },
    });
    expect(updated.exercises[4]?.progression).toEqual({
      rule: 'double',
      increment: { value: 2.5, unit: 'kg' },
    });
  });

  it('enforces K17 caps (30 slots excluding skipped, kept slots counted, 20 sets per slot, worstCaseWorkoutBytes <= 40,960)', () => {
    const routine = makeRoutineRecord([]);

    // 31 workout slots, 1 skipped (0 working sets) -> 30 routine slots -> OK!
    const slots31 = Array.from({ length: 31 }, (_, i) => makeWorkoutSlot(makeUuid(300 + i), bench));
    const workout31 = makeCompletedWorkout({
      id: makeUuid(399),
      routineId: routine.id,
      exercises: slots31,
    });
    const sets30 = slots31.slice(0, 30).map((s) => makeSetRecord(workout31.id, s.key, bench));
    expect(canUpdateRoutineTemplate(routine, workout31, sets30).ok).toBe(true);

    // All 31 slots have completed working sets -> BLOCKED (> 30)!
    const sets31 = slots31.map((s) => makeSetRecord(workout31.id, s.key, bench));
    const blocked31 = canUpdateRoutineTemplate(routine, workout31, sets31);
    expect(blocked31.ok).toBe(false);
    if (!blocked31.ok) expect(blocked31.code).toBe('maxExercises');

    // Kept gymAdapt slot counts toward the 30-slot cap (30 done + 1 left-out kept = 31 -> BLOCKED).
    const keptKey = makeUuid(450);
    const routineWithKept = makeRoutineRecord([makeRoutineSlot(keptKey, squat)]);
    const workout30PlusKept = makeCompletedWorkout({
      id: makeUuid(451),
      routineId: routineWithKept.id,
      gymAdapt: { gymId: makeUuid(452), swappedKeys: [], leftOutKeys: [keptKey] },
      exercises: slots31.slice(0, 30),
    });
    const setsFor30 = slots31
      .slice(0, 30)
      .map((s) => makeSetRecord(workout30PlusKept.id, s.key, bench));
    const blockedKept = canUpdateRoutineTemplate(routineWithKept, workout30PlusKept, setsFor30);
    expect(blockedKept.ok).toBe(false);
    if (!blockedKept.ok) expect(blockedKept.code).toBe('maxExercises');

    // 21 completed working sets in one slot -> BLOCKED (> 20)!
    const oneSlot = makeWorkoutSlot(makeUuid(460), bench);
    const workout21 = makeCompletedWorkout({
      id: makeUuid(461),
      routineId: routine.id,
      exercises: [oneSlot],
    });
    const sets21 = Array.from({ length: 21 }, (_, i) =>
      makeSetRecord(workout21.id, oneSlot.key, bench, {
        id: makeUuid(500 + i),
        order: (i + 1) * 1000,
      }),
    );
    const blocked21 = canUpdateRoutineTemplate(routine, workout21, sets21);
    expect(blocked21.ok).toBe(false);
    if (!blocked21.ok) expect(blocked21.code).toBe('maxPlannedSets');

    // Worst-case workout bytes > 40,960 (25 slots x 15 working sets x 500-char slot notes) -> BLOCKED!
    const bigSlots = Array.from({ length: 25 }, (_, i) =>
      makeWorkoutSlot(makeUuid(600 + i), bench, 'x'.repeat(500)),
    );
    const bigWorkout = makeCompletedWorkout({
      id: makeUuid(699),
      routineId: routine.id,
      exercises: bigSlots,
    });
    const bigSets: TableRecord<'sets'>[] = [];
    for (let i = 0; i < bigSlots.length; i += 1) {
      const slot = bigSlots[i];
      if (!slot) continue;
      for (let j = 0; j < 15; j += 1) {
        bigSets.push(
          makeSetRecord(bigWorkout.id, slot.key, bench, {
            id: makeUuid(700 + i * 20 + j),
            order: (j + 1) * 1000,
          }),
        );
      }
    }
    const blockedBytes = canUpdateRoutineTemplate(routine, bigWorkout, bigSets);
    expect(blockedBytes.ok).toBe(false);
    if (!blockedBytes.ok) {
      expect(blockedBytes.code).toBe('maxBytes');
      expect(blockedBytes.worstCaseWorkoutBytes).toBeGreaterThan(MAX_RECORD_BYTES);
    }

    // 0 completed working sets -> BLOCKED ('empty').
    const emptyBlocked = canUpdateRoutineTemplate(routine, workout21, []);
    expect(emptyBlocked.ok).toBe(false);
    if (!emptyBlocked.ok) expect(emptyBlocked.code).toBe('empty');
  });
});
