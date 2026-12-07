/**
 * Unit & data-layer integration tests for Training core logic (B6a).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GYM_ID,
  Equipment,
  GYM_EQUIPMENT,
  MAX_RECORD_BYTES,
  Muscle,
  NOTE_MAX,
  PROGRAM_DAY_INDEX_MAX,
  ROUTINE_EXERCISES_MAX,
  SETTINGS_DEFAULTS,
  SLOT_NOTE_MAX,
  WORKOUT_EXERCISES_MAX,
  type WorkoutExercise,
} from '@castiron/core/schema';
import { canonicalByteLength, initialClock, stamp } from '@castiron/core/sync';
import { anchorScore, strengthScore } from '@castiron/core/training';
import { bumpLocalStores, getDb, getMeta, getRecord, listAll, put, putMerged, remove } from '@/db';
import {
  deleteWorkoutAndSets,
  discardWorkout,
  finishWorkout,
  removeWorkoutExercise,
  replaceWorkoutExercise,
  startEmptyWorkout,
} from './actions';
import { formatNeedsLine } from './copy';
import { exerciseName, getLastSessionSets } from './data';
import { getSubstitutionLookup, prepareGyms } from './gyms';
import { writeGyms } from './gymWrite';
import { insertOrderWithRebalance, orderBetween } from './logger/order';
import { matchPreviousSet, prefillExerciseSlot } from './logger/prefill';
import {
  adjustRestTimer,
  clearRestTimer,
  evaluateSupersetStep,
  remainingRestSeconds,
  resolveRestDurationSec,
  startRestTimer,
} from './logger/restTimer';
import { canSaveWorkoutAsRoutine, saveWorkoutAsRoutine } from './logger/saveAsRoutine';
import { parseDurationInput } from './logger/SetRow';
import { createWakeLockController } from './logger/wakeLock';
import {
  parseExercisesSearch,
  parseHistorySearch,
  ROUTE_EQUIPMENT,
  ROUTE_MUSCLES,
  SEARCH_PARAM_MAX,
} from './routes';
import { searchExercises } from './search';
import { checkWorkoutSize, worstCaseWorkoutBytes } from './sizeGuards';
import { getExerciseStats } from './stats';
import { toScoredSets, type ExerciseInfo } from './strength';
import {
  makeCatalogExercise,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  SAMPLE_CATALOG,
  seedCatalogExercises,
} from './test/fixtures';

describe('Training core logic', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  describe('Prefill seam and Previous mapping', () => {
    it('[TR-3] offers 3 empty working rows when no history or target exists', () => {
      const slot: WorkoutExercise = {
        key: makeUuid(),
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        supersetGroup: null,
        restSec: null,
        notes: '',
        target: { sets: [], suggestion: null },
      };
      const rows = prefillExerciseSlot({ slot, trackingMode: 'weightReps', lastSessionSets: [] });
      expect(rows).toHaveLength(3);
      expect(rows.every((r) => r.kind === 'working' && r.weight === null && r.reps === null)).toBe(
        true,
      );
    });

    it('[TR-3] repeats last session working sets (ignoring warm-ups) and maps Previous per kind', async () => {
      const wId = makeUuid();
      const slotKey = makeUuid();
      const exId = 'fx:Barbell_Bench_Press_-_Medium_Grip';
      await put(
        'workouts',
        makeWorkoutInput({
          id: wId,
          status: 'completed',
          endedAt: Date.parse('2026-12-05T11:00:00Z'),
          startedAt: Date.parse('2026-12-05T10:00:00Z'),
          day: '2026-12-05',
          exercises: [
            {
              key: slotKey,
              exerciseId: exId,
              supersetGroup: null,
              restSec: null,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
        }),
      );
      await put(
        'sets',
        makeSetInput(wId, slotKey, exId, {
          order: 100,
          kind: 'warmup',
          weight: { value: 40, unit: 'kg' },
          reps: 10,
        }),
      );
      await put(
        'sets',
        makeSetInput(wId, slotKey, exId, {
          order: 200,
          kind: 'working',
          weight: { value: 80, unit: 'kg' },
          reps: 8,
          rir: 2,
        }),
      );
      await put(
        'sets',
        makeSetInput(wId, slotKey, exId, {
          order: 300,
          kind: 'working',
          weight: { value: 82.5, unit: 'kg' },
          reps: 7,
          rir: 1,
        }),
      );

      // Discarded workout more recent must be ignored by getLastSessionSets!
      const discardedId = makeUuid();
      const dSlot = makeUuid();
      await put(
        'workouts',
        makeWorkoutInput({
          id: discardedId,
          status: 'discarded',
          startedAt: Date.parse('2026-12-06T09:00:00Z'),
          endedAt: Date.parse('2026-12-06T09:10:00Z'),
        }),
      );
      await put(
        'sets',
        makeSetInput(discardedId, dSlot, exId, {
          order: 100,
          weight: { value: 200, unit: 'kg' },
          reps: 1,
        }),
      );

      const lastSets = await getLastSessionSets(exId);
      expect(lastSets).toHaveLength(3);
      expect(lastSets.every((s) => s.workoutId === wId)).toBe(true);

      const prefilled = prefillExerciseSlot({
        slot: {
          key: makeUuid(),
          exerciseId: exId,
          supersetGroup: null,
          restSec: null,
          notes: '',
          target: { sets: [], suggestion: null },
        },
        trackingMode: 'weightReps',
        lastSessionSets: lastSets,
      });
      expect(prefilled).toHaveLength(2);
      expect(prefilled[0]?.weight).toEqual({ value: 80, unit: 'kg' });
      expect(prefilled[1]?.weight).toEqual({ value: 82.5, unit: 'kg' });

      expect(matchPreviousSet(lastSets, 'warmup', 0)?.weight?.value).toBe(40);
      expect(matchPreviousSet(lastSets, 'working', 0)?.weight?.value).toBe(80);
      expect(matchPreviousSet(lastSets, 'working', 1)?.weight?.value).toBe(82.5);
      expect(matchPreviousSet(lastSets, 'working', 2)).toBeNull();
    });
  });

  describe('Set ordering and midpoint exhaustion rebalance', () => {
    it('[TR-3] preserves strict ordering across 70 consecutive inserts between the same two rows', () => {
      expect(orderBetween(null, null)).toBe(1000);
      expect(orderBetween(100, 200)).toBe(150);

      let items = [
        { id: 'a', order: 1 },
        { id: 'b', order: 2 },
      ];
      let rebalanceCount = 0;

      for (let i = 0; i < 70; i += 1) {
        const res = insertOrderWithRebalance(items, 1);
        if (res.rebalanced.length > 0) {
          rebalanceCount += 1;
          const map = new Map(res.rebalanced.map((r) => [r.id, r.order]));
          items = items.map((it) => ({ ...it, order: map.get(it.id) ?? it.order }));
        }
        items.splice(1, 0, { id: `n-${String(i)}`, order: res.newOrder });
        for (let j = 1; j < items.length; j += 1) {
          const curr = items[j];
          const prev = items[j - 1];
          expect(curr && prev && curr.order > prev.order).toBe(true);
        }
      }
      expect(rebalanceCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Rest timer chain, persistence and superset rule', () => {
    it('[TR-4] follows slot -> exercisePrefs -> settings.restDefaults precedence', () => {
      const defaults = { heavyCompound: 180, compound: 120, isolation: 90, highRep: 60 };
      expect(
        resolveRestDurationSec({
          restClass: 'heavyCompound',
          slotRestSec: 45,
          prefRestSec: 90,
          restDefaults: defaults,
        }),
      ).toBe(45);
      expect(
        resolveRestDurationSec({
          restClass: 'heavyCompound',
          slotRestSec: null,
          prefRestSec: 150,
          restDefaults: defaults,
        }),
      ).toBe(150);
      expect(
        resolveRestDurationSec({
          restClass: 'isolation',
          slotRestSec: null,
          prefRestSec: null,
          restDefaults: defaults,
        }),
      ).toBe(90);
    });

    it('[TR-4] persists restTimer in meta, adjusts by +/-15s and clears on skip', async () => {
      const now = 1_700_000_000_000;
      const started = await startRestTimer({
        workoutId: makeUuid(),
        exerciseKey: makeUuid(),
        durationSec: 90,
        nowMs: now,
      });
      expect(started?.endsAt).toBe(now + 90_000);
      expect(remainingRestSeconds(started, now + 10_000)).toBe(80);

      const extended = await adjustRestTimer(15, now + 10_000);
      expect(remainingRestSeconds(extended, now + 10_000)).toBe(95);

      const shortened = await adjustRestTimer(-15, now + 10_000);
      expect(remainingRestSeconds(shortened, now + 10_000)).toBe(80);

      await clearRestTimer();
      expect(await getMeta(getDb(), 'restTimer')).toBeNull();
    });

    it('[TR-5] starts no rest until the last exercise in a superset round', () => {
      const s1: WorkoutExercise = {
        key: makeUuid(),
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        supersetGroup: 'A',
        restSec: 120,
        notes: '',
        target: { sets: [], suggestion: null },
      };
      const s2: WorkoutExercise = {
        key: makeUuid(),
        exerciseId: 'fx:Barbell_Curl',
        supersetGroup: 'A',
        restSec: 90,
        notes: '',
        target: { sets: [], suggestion: null },
      };
      const first = evaluateSupersetStep([s1, s2], s1.key);
      expect(first.shouldStartRest).toBe(false);
      expect(first.nextSlotInRoundKey).toBe(s2.key);

      const second = evaluateSupersetStep([s1, s2], s2.key);
      expect(second.shouldStartRest).toBe(true);
      expect(second.nextSlotInRoundKey).toBe(s1.key);
    });
  });

  describe('Strength Score mapping (toScoredSets)', () => {
    it('[TR-9] maps completed working sets with dumbbell doubling, bodyweight load, and excludes custom/anchorless/warmups', async () => {
      const exercises = new Map<string, ExerciseInfo>([
        [
          'fx:Barbell_Bench_Press_-_Medium_Grip',
          {
            anchor: 'bench',
            kx: 1,
            bodyweightFraction: 0,
            equipment: 'barbell',
            loadType: 'barbell',
          },
        ],
        [
          'fx:Dumbbell_Bench_Press',
          {
            anchor: 'bench',
            kx: 0.8,
            bodyweightFraction: 0,
            equipment: 'dumbbell',
            loadType: 'dumbbell',
          },
        ],
        [
          'fx:Pullups',
          {
            anchor: 'pullup',
            kx: 1,
            bodyweightFraction: 1,
            equipment: 'bodyweight',
            loadType: 'bodyweight',
          },
        ],
        [
          'fx:Plank',
          {
            anchor: null,
            kx: null,
            bodyweightFraction: 0,
            equipment: 'bodyweight',
            loadType: 'none',
          },
        ],
      ]);

      const completedId = makeUuid();
      const activeId = makeUuid();
      const workoutsMap = new Map([
        [
          completedId,
          {
            day: '2026-12-06',
            status: 'completed' as const,
            bodyweight: { value: 90, unit: 'kg' as const },
          },
        ],
        [activeId, { day: '2026-12-06', status: 'active' as const, bodyweight: null }],
      ]);

      const baseSet = await put(
        'sets',
        makeSetInput(completedId, makeUuid(), 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 105, unit: 'kg' },
          reps: 1,
          rir: null,
        }),
      );
      const dbSet = await put(
        'sets',
        makeSetInput(completedId, makeUuid(), 'fx:Dumbbell_Bench_Press', {
          weight: { value: 40, unit: 'kg' },
          reps: 5,
          rir: null,
        }),
      );
      const pullupSet = await put(
        'sets',
        makeSetInput(completedId, makeUuid(), 'fx:Pullups', {
          weight: { value: -10, unit: 'kg' },
          reps: 5,
          rir: null,
        }),
      );
      const warmupSet = await put(
        'sets',
        makeSetInput(completedId, makeUuid(), 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          kind: 'warmup',
          weight: { value: 150, unit: 'kg' },
          reps: 1,
        }),
      );
      const activeSet = await put(
        'sets',
        makeSetInput(activeId, makeUuid(), 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 200, unit: 'kg' },
          reps: 1,
        }),
      );
      const customSet = await put(
        'sets',
        makeSetInput(completedId, makeUuid(), `custom:${makeUuid()}`, {
          weight: { value: 120, unit: 'kg' },
          reps: 5,
        }),
      );
      const anchorlessSet = await put(
        'sets',
        makeSetInput(completedId, makeUuid(), 'fx:Plank', {
          weight: null,
          reps: null,
          durationSec: 60,
        }),
      );

      const scored = toScoredSets(
        [baseSet, dbSet, pullupSet, warmupSet, activeSet, customSet, anchorlessSet],
        {
          exercises,
          prefs: new Map(),
          bodyweightKgOn: () => 90,
          workouts: workoutsMap,
        },
      );

      expect(scored).toHaveLength(3);
      // Barbell bench: 105 kg single at 90 kg male -> anchorScore 333 (science.md §9 worked example)
      expect(scored[0]?.loadKg).toBe(105);
      // Dumbbell bench: 40 kg per hand doubled -> 80 kg total, kx 0.8
      expect(scored[1]?.loadKg).toBe(80);
      expect(scored[1]?.mapping).toEqual({ anchor: 'bench', kx: 0.8 });
      // Assisted pull-up: 90 * 1 + (-10) = 80 kg
      expect(scored[2]?.loadKg).toBe(80);

      const firstScored = scored[0];
      expect(firstScored).toBeDefined();
      if (!firstScored) return;
      const score = strengthScore({
        sets: [firstScored],
        today: '2026-12-06',
        bodyweightKg: 90,
        equationSex: 'male',
      });
      expect(Math.round(score?.anchors.bench ?? 0)).toBe(
        Math.round(anchorScore('bench', 105, 90, 'male') ?? 0),
      );
      expect(Math.round(score?.anchors.bench ?? 0)).toBe(333);
    });
  });

  describe('exerciseStats derived cache', () => {
    it('[TR-9] ignores warmups, discarded, deleted, active workouts, orphan sets, and recomputes on bodyMetrics/custom/catalog changes', async () => {
      const completedId = makeUuid();
      const discardedId = makeUuid();
      const deletedId = makeUuid();
      const activeId = makeUuid();
      const slotKey = makeUuid();

      await put(
        'workouts',
        makeWorkoutInput({
          id: completedId,
          status: 'completed',
          endedAt: Date.parse('2026-12-06T11:00:00Z'),
        }),
      );
      await put(
        'workouts',
        makeWorkoutInput({
          id: discardedId,
          status: 'discarded',
          endedAt: Date.parse('2026-12-06T11:00:00Z'),
        }),
      );
      await put(
        'workouts',
        makeWorkoutInput({
          id: deletedId,
          status: 'completed',
          endedAt: Date.parse('2026-12-06T11:00:00Z'),
        }),
      );
      await remove('workouts', deletedId);
      await put('workouts', makeWorkoutInput({ id: activeId, status: 'active' }));

      // Valid working set + warmup + sets from invalid workouts + orphan set
      await put(
        'sets',
        makeSetInput(completedId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 100, unit: 'kg' },
          reps: 5,
          rir: null,
        }),
      );
      await put(
        'sets',
        makeSetInput(completedId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          kind: 'warmup',
          weight: { value: 150, unit: 'kg' },
          reps: 5,
        }),
      );
      await put(
        'sets',
        makeSetInput(discardedId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 200, unit: 'kg' },
          reps: 5,
        }),
      );
      await put(
        'sets',
        makeSetInput(deletedId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 210, unit: 'kg' },
          reps: 5,
        }),
      );
      await put(
        'sets',
        makeSetInput(activeId, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 220, unit: 'kg' },
          reps: 5,
        }),
      );
      await put(
        'sets',
        makeSetInput(makeUuid(), slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip', {
          weight: { value: 230, unit: 'kg' },
          reps: 5,
        }),
      );

      // Bodyweight set with no weigh-in yet -> load-based stats skipped, session still recorded.
      await put(
        'sets',
        makeSetInput(completedId, makeUuid(), 'fx:Pullups', { weight: null, reps: 8, rir: null }),
      );

      const benchStats = await getExerciseStats('fx:Barbell_Bench_Press_-_Medium_Grip');
      expect(benchStats?.maxLoadKg).toBe(100);
      expect(benchStats?.maxSetVolumeKg).toBe(500);
      expect(benchStats?.recentSessions).toHaveLength(1);

      const pullupBeforeBw = await getExerciseStats('fx:Pullups');
      expect(pullupBeforeBw?.maxLoadKg).toBeNull();
      expect(pullupBeforeBw?.lastCompletedAt).not.toBeNull();

      // Add a bodyMetrics weigh-in -> derived cache recomputes automatically!
      await put('bodyMetrics', {
        id: makeUuid(),
        kind: 'weight',
        day: '2026-12-06',
        loggedAt: Date.parse('2026-12-06T07:00:00Z'),
        measure: { value: 80, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
      });

      const pullupAfterBw = await getExerciseStats('fx:Pullups');
      expect(pullupAfterBw?.maxLoadKg).toBe(80);
      expect(pullupAfterBw?.maxSetVolumeKg).toBe(640);

      // Catalog load version bump triggers recompute as well.
      const db = getDb();
      await db.transaction('rw', 'meta', async () => {
        await bumpLocalStores(db, ['catalogExercises']);
      });
      const afterCatalogBump = await getExerciseStats('fx:Pullups');
      expect(afterCatalogBump?.maxLoadKg).toBe(80);
    });
  });

  describe('Wake lock controller', () => {
    it('[TR-3] acquires, re-acquires on visibilitychange -> visible, releases on dispose, and no-ops when unsupported', async () => {
      const listeners = new Map<string, Set<() => void>>();
      const releaseFn = vi.fn().mockResolvedValue(undefined);
      const requestFn = vi.fn().mockImplementation(() =>
        Promise.resolve({
          released: false,
          release: releaseFn,
          addEventListener: () => {},
          removeEventListener: () => {},
        }),
      );
      let vis: DocumentVisibilityState = 'visible';
      const mockDoc = {
        get visibilityState() {
          return vis;
        },
        addEventListener(type: string, fn: () => void) {
          const set = listeners.get(type) ?? new Set();
          set.add(fn);
          listeners.set(type, set);
        },
        removeEventListener(type: string, fn: () => void) {
          listeners.get(type)?.delete(fn);
        },
      };

      const ctrl = createWakeLockController({
        nav: { wakeLock: { request: requestFn } },
        doc: mockDoc,
      });

      expect(await ctrl.acquire()).toBe(true);
      expect(requestFn).toHaveBeenCalledTimes(1);

      // Simulate browser releasing sentinel while hidden, then returning to visible.
      await ctrl.release();
      expect(releaseFn).toHaveBeenCalledTimes(1);

      // Re-acquire when visible
      vis = 'hidden';
      expect(await ctrl.acquire()).toBe(false);
      vis = 'visible';
      for (const fn of listeners.get('visibilitychange') ?? []) fn();
      await vi.waitFor(() => {
        expect(requestFn).toHaveBeenCalledTimes(2);
      });

      ctrl.dispose();
      await vi.waitFor(() => {
        expect(releaseFn).toHaveBeenCalledTimes(2);
      });

      // Unsupported browser -> no-op
      const noopCtrl = createWakeLockController({ nav: {}, doc: mockDoc });
      expect(await noopCtrl.acquire()).toBe(false);
      noopCtrl.dispose();
    });
  });

  describe('Size guards (K17) and Save as routine', () => {
    it('[TR-8] [TR-9] enforces 40-exercise max, 500-char slot notes, 2000-char notes, MAX_RECORD_BYTES, and 30-slot routine cap', async () => {
      const makeSlot = (i: number): WorkoutExercise => ({
        key: makeUuid(1000 + i),
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        supersetGroup: null,
        restSec: null,
        notes: '',
        target: { sets: [], suggestion: null },
      });

      // 41 exercises rejected
      const tooMany = makeWorkoutInput({
        exercises: Array.from({ length: WORKOUT_EXERCISES_MAX + 1 }, (_, i) => makeSlot(i)),
      });
      expect(checkWorkoutSize(tooMany).ok).toBe(false);

      // 501-char slot note rejected
      const longSlotNote = makeWorkoutInput({
        exercises: [{ ...makeSlot(1), notes: 'x'.repeat(SLOT_NOTE_MAX + 1) }],
      });
      expect(checkWorkoutSize(longSlotNote).ok).toBe(false);

      // 2001-char workout note rejected
      const longWorkoutNote = makeWorkoutInput({ notes: 'y'.repeat(NOTE_MAX + 1) });
      expect(checkWorkoutSize(longWorkoutNote).ok).toBe(false);

      // Padded close to MAX_RECORD_BYTES -> next slot rejected
      const heavySlots = Array.from({ length: 35 }, (_, i) => ({
        ...makeSlot(i),
        notes: 'a'.repeat(500),
        target: {
          sets: Array.from({ length: 8 }, () => ({
            kind: 'working' as const,
            reps: { min: 8, max: 12 },
            load: { value: 100.5, unit: 'kg' as const },
            rir: 2,
            durationSec: null,
            distance: null,
          })),
          suggestion: null,
        },
      }));
      const oversized = makeWorkoutInput({ exercises: heavySlots });
      const check = checkWorkoutSize(oversized);
      expect(check.ok).toBe(false);
      expect(check.bytes).toBeGreaterThan(MAX_RECORD_BYTES);

      // Save as routine disabled for 31 slots
      const w31 = await put(
        'workouts',
        makeWorkoutInput({
          status: 'completed',
          endedAt: Date.parse('2026-12-06T11:00:00Z'),
          exercises: Array.from({ length: ROUTINE_EXERCISES_MAX + 1 }, (_, i) => makeSlot(i)),
        }),
      );
      expect(canSaveWorkoutAsRoutine(w31, []).ok).toBe(false);

      // worstCaseWorkoutBytes >= actual padded workout with programDayIndex 100000 and 30 gymAdapt keys
      const routineDraft = {
        name: 'Upper A',
        notes: 'Notes',
        exercises: [
          {
            key: makeUuid(2001),
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: 120,
            notes: 'Keep elbows tucked',
            sets: [
              {
                kind: 'working' as const,
                reps: { min: 8, max: 12 },
                load: { value: 80, unit: 'kg' as const },
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            progression: { rule: 'double' as const, increment: null },
          },
        ],
      };
      const worstBytes = worstCaseWorkoutBytes(routineDraft);
      expect(worstBytes).toBeGreaterThan(1500);
      expect(worstBytes).toBeLessThan(MAX_RECORD_BYTES);

      // Valid workout saves as routine cleanly
      const wValid = await put(
        'workouts',
        makeWorkoutInput({
          status: 'completed',
          name: 'Push Day',
          endedAt: Date.parse('2026-12-06T11:00:00Z'),
          exercises: [makeSlot(1)],
        }),
      );
      const savedRoutine = await saveWorkoutAsRoutine(wValid, []);
      expect(savedRoutine.name).toBe('Push Day');
      expect(savedRoutine.exercises[0]?.progression.rule).toBe('double');
      expect(PROGRAM_DAY_INDEX_MAX).toBe(100_000);
    });
  });

  describe('Gyms (PG-8) & Exercise Search (TR-1, TR-2)', () => {
    it('[PG-8] prepareGyms canonicalizes order and throws on >5 gyms or unknown activeId', () => {
      const prepared = prepareGyms({
        activeId: DEFAULT_GYM_ID,
        list: [
          {
            id: DEFAULT_GYM_ID,
            name: '  Home Gym  ',
            equipment: ['dumbbell', 'barbell'],
            apparatus: ['bench', 'rack'],
          },
        ],
      });
      expect(prepared.list[0]?.name).toBe('Home Gym');
      expect(prepared.list[0]?.equipment).toEqual(['barbell', 'dumbbell']);
      expect(prepared.list[0]?.apparatus).toEqual(['rack', 'bench']);

      // Unknown activeId throws
      const firstPrepared = prepared.list[0];
      expect(firstPrepared).toBeDefined();
      if (!firstPrepared) return;
      expect(() =>
        prepareGyms({
          activeId: makeUuid(9999),
          list: [firstPrepared],
        }),
      ).toThrow();

      // 6 gyms throws
      const sixGyms = Array.from({ length: 6 }, (_, i) => ({
        id: makeUuid(3000 + i),
        name: `Gym ${String(i + 1)}`,
        equipment: [...GYM_EQUIPMENT],
        apparatus: [],
      }));
      const firstOfSix = sixGyms[0];
      expect(firstOfSix).toBeDefined();
      if (!firstOfSix) return;
      expect(() =>
        prepareGyms({
          activeId: firstOfSix.id,
          list: sixGyms,
        }),
      ).toThrow();
    });

    it('[PG-8] formatNeedsLine matches content.md §6.2 verbatim', () => {
      expect(formatNeedsLine({ equipment: [], apparatus: [] })).toBe('');
      expect(formatNeedsLine({ equipment: [], apparatus: ['bench'] })).toBe('Needs a bench');
      expect(formatNeedsLine({ equipment: ['barbell'], apparatus: ['rack'] })).toBe(
        'Needs a barbell and a rack',
      );
      expect(formatNeedsLine({ equipment: ['barbell'], apparatus: ['rack', 'bench'] })).toBe(
        'Needs a barbell, a rack and a bench',
      );
    });

    it('[TR-1] [TR-2] [PG-8] search matches typos & aliases, excludes archived custom exercises from search & lookup, keeps name via exerciseName', async () => {
      const liveCustom = await put('customExercises', {
        id: makeUuid(),
        name: 'Meadows Row',
        aliases: ['landmine single arm row'],
        equipment: 'barbell',
        loadType: 'plateLoaded',
        trackingMode: 'weightReps',
        muscles: { primary: ['lats'], secondary: ['biceps'] },
        unilateral: true,
        increment: { value: 2.5, unit: 'kg' },
        bodyweightFraction: 0,
        restClass: 'compound',
        archived: false,
      });
      const archivedCustom = await put('customExercises', {
        id: makeUuid(),
        name: 'Retired Curl',
        aliases: [],
        equipment: 'dumbbell',
        loadType: 'dumbbell',
        trackingMode: 'weightReps',
        muscles: { primary: ['biceps'], secondary: [] },
        unilateral: false,
        increment: null,
        bodyweightFraction: 0,
        restClass: 'isolation',
        archived: true,
      });

      // Exact & typo within 1 edit
      const typoHits = await searchExercises('benh press');
      expect(typoHits.some((e) => e.id === 'fx:Barbell_Bench_Press_-_Medium_Grip')).toBe(true);

      // Alias match
      const aliasHits = await searchExercises('db bench');
      expect(aliasHits[0]?.id).toBe('fx:Dumbbell_Bench_Press');

      // Live custom included, archived excluded from search & substitution lookup
      const customHits = await searchExercises('meadows');
      expect(customHits.some((e) => e.id === `custom:${liveCustom.id}`)).toBe(true);
      const archivedHits = await searchExercises('retired');
      expect(archivedHits).toHaveLength(0);

      const lookup = await getSubstitutionLookup();
      expect(lookup.has(`custom:${liveCustom.id}`)).toBe(true);
      expect(lookup.has(`custom:${archivedCustom.id}`)).toBe(false);

      // Archived custom exercise still resolves its name for past workouts
      expect(await exerciseName(`custom:${archivedCustom.id}`)).toBe('Retired Curl');
      expect(await exerciseName('fx:Barbell_Squat')).toBe('Barbell Back Squat');

      // Fits gym filter
      const dbOnly = await searchExercises('', {
        fitsGym: { equipment: ['dumbbell'], apparatus: ['bench'] },
      });
      expect(dbOnly.some((e) => e.id === 'fx:Dumbbell_Bench_Press')).toBe(true);
      expect(dbOnly.some((e) => e.id === 'fx:Barbell_Bench_Press_-_Medium_Grip')).toBe(false);
    });

    it('[TR-3] [TR-8] actions: startEmptyWorkout, replace, remove+undo, discard+undo, delete+undo, and putMerged multi-device active workout', async () => {
      const started = await startEmptyWorkout();
      expect(started.status).toBe('active');
      expect(started.programId).toBeNull();
      expect(started.programDayIndex).toBeNull();
      expect(started.gymAdapt).toBeNull();

      const slotKey = makeUuid();
      const withSlot = await put('workouts', {
        ...started,
        exercises: [
          {
            key: slotKey,
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: null,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
      });
      const loggedSet = await put(
        'sets',
        makeSetInput(withSlot.id, slotKey, 'fx:Barbell_Bench_Press_-_Medium_Grip'),
      );

      // Replace keeps sets and updates exerciseId atomically
      await replaceWorkoutExercise(withSlot, slotKey, 'fx:Dumbbell_Bench_Press', [loggedSet]);
      const updatedSet = await getRecord('sets', loggedSet.id);
      expect(updatedSet?.exerciseId).toBe('fx:Dumbbell_Bench_Press');

      // Remove exercise + Undo
      const refreshedW = await getRecord('workouts', withSlot.id);
      expect(refreshedW).toBeDefined();
      expect(updatedSet).toBeDefined();
      if (!refreshedW || !updatedSet) return;
      const { undo: undoRemove } = await removeWorkoutExercise(refreshedW, slotKey, [updatedSet]);
      expect((await getRecord('workouts', withSlot.id))?.exercises).toHaveLength(0);
      expect(await getRecord('sets', loggedSet.id)).toBeUndefined();
      await undoRemove();
      expect((await getRecord('workouts', withSlot.id))?.exercises).toHaveLength(1);
      expect((await getRecord('sets', loggedSet.id))?.exerciseId).toBe('fx:Dumbbell_Bench_Press');

      // Discard + Undo
      const beforeDiscard = await getRecord('workouts', withSlot.id);
      expect(beforeDiscard).toBeDefined();
      if (!beforeDiscard) return;
      const { undo: undoDiscard } = await discardWorkout(beforeDiscard);
      expect((await getRecord('workouts', withSlot.id))?.status).toBe('discarded');
      expect(await getRecord('sets', loggedSet.id)).toBeDefined();
      await undoDiscard();
      expect((await getRecord('workouts', withSlot.id))?.status).toBe('active');

      // Finish + Delete + Undo
      const beforeFinish = await getRecord('workouts', withSlot.id);
      expect(beforeFinish).toBeDefined();
      if (!beforeFinish) return;
      const finished = await finishWorkout(beforeFinish);
      expect(finished.status).toBe('completed');
      const { undo: undoDelete } = await deleteWorkoutAndSets(finished.id);
      expect(await getRecord('workouts', finished.id)).toBeUndefined();
      expect(await getRecord('sets', loggedSet.id)).toBeUndefined();
      await undoDelete();
      expect((await getRecord('workouts', finished.id))?.status).toBe('completed');
      expect(await getRecord('sets', loggedSet.id)).toBeDefined();

      // Write an active workout via putMerged (as B4b sync pull does)
      const remoteInput = makeWorkoutInput({ name: 'Synced Device Workout', status: 'active' });
      const stamped = stamp(
        'workouts',
        null,
        remoteInput as unknown as Parameters<typeof stamp>[2],
        initialClock('1111222233334444'),
        '1111222233334444',
        Date.now(),
      );
      await putMerged('workouts', stamped.record);
      const allWorkouts = await listAll('workouts');
      expect(
        allWorkouts.some((w) => w.name === 'Synced Device Workout' && w.status === 'active'),
      ).toBe(true);
      expect(canonicalByteLength(stamped.record)).toBeLessThan(MAX_RECORD_BYTES);

      // parseDurationInput helper
      expect(parseDurationInput('1:30')).toBe(90);
      expect(parseDurationInput('1:02:05')).toBe(3725);
      expect(parseDurationInput('45')).toBe(45);
      expect(parseDurationInput('1:75')).toBeNull();

      // writeGyms persists settings.gyms cleanly
      await writeGyms({
        activeId: DEFAULT_GYM_ID,
        list: [
          {
            ...SETTINGS_DEFAULTS.gyms.list[0],
            name: 'Updated Gym',
          },
        ],
      });
      const updatedSettings = await getRecord('settings', '00000000-0000-4000-8000-000000000001');
      expect(updatedSettings?.gyms.list[0]?.name).toBe('Updated Gym');
    });
  });

  it('handles catalog exercise without needs field (pre-B2b bundle)', async () => {
    await seedCatalogExercises([makeCatalogExercise('fx:No_Needs_Lift')]);
    const hits = await searchExercises('No Needs', {
      fitsGym: { equipment: ['barbell'], apparatus: [] },
    });
    expect(hits.some((e) => e.id === 'fx:No_Needs_Lift')).toBe(true);
  });

  describe('Zod-free route search validation (B4c bundle guard)', () => {
    it('[TR-1] [TR-8] keeps ROUTE_MUSCLES and ROUTE_EQUIPMENT equal to core schema options and parses valid/malformed params without throwing', () => {
      expect(ROUTE_MUSCLES).toEqual(Muscle.options);
      expect(ROUTE_EQUIPMENT).toEqual(Equipment.options);

      expect(
        parseExercisesSearch({
          q: 'bench',
          muscle: 'chest',
          equipment: 'barbell',
          custom: '1',
          fits: 'true',
          selected: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          unknownKey: 'ignored',
        }),
      ).toEqual({
        q: 'bench',
        muscle: 'chest',
        equipment: 'barbell',
        custom: true,
        fits: true,
        selected: 'fx:Barbell_Bench_Press_-_Medium_Grip',
      });

      expect(
        parseExercisesSearch({
          q: '',
          muscle: 'not-a-muscle',
          equipment: 'laser-beam',
          custom: '0',
          fits: false,
          selected: 'x'.repeat(SEARCH_PARAM_MAX + 1),
        }),
      ).toEqual({
        custom: false,
        fits: false,
      });

      expect(
        parseExercisesSearch({
          q: 123,
          muscle: null,
          equipment: {},
          custom: 'maybe',
          fits: 42,
          selected: [],
        }),
      ).toEqual({});

      expect(
        parseHistorySearch({
          q: 'Push Day',
          selected: '00000000-0000-4000-8000-000000000010',
          extra: 'drop',
        }),
      ).toEqual({
        q: 'Push Day',
        selected: '00000000-0000-4000-8000-000000000010',
      });

      expect(
        parseHistorySearch({
          q: 'a'.repeat(SEARCH_PARAM_MAX + 5),
          selected: '',
        }),
      ).toEqual({});
    });
  });
});
