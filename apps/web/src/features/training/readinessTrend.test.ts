import { describe, expect, it, beforeEach } from 'vitest';
import { put } from '@/db';
import {
  SAMPLE_CATALOG,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  seedCatalogExercises,
} from './test/fixtures';
import { READINESS_TREND_LIMIT, getReadinessTrend } from './readinessTrend';

const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const PULLUP = 'fx:Pullups';
const EX_KEY = makeUuid(950);

describe('training/readinessTrend', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  it('returns the last 14 completed, non-deleted workouts with readiness, oldest first, excluding null/deleted/active', async () => {
    const base = Date.parse('2026-11-01T10:00:00Z');
    const dayMs = 86_400_000;

    // Seed 16 completed workouts with readiness (only the latest 14 should be returned).
    for (let i = 1; i <= 16; i += 1) {
      const wId = makeUuid(100 + i);
      const day = `2026-11-${String(i).padStart(2, '0')}`;
      const startedAt = base + (i - 1) * dayMs;
      await put(
        'workouts',
        makeWorkoutInput({
          id: wId,
          day,
          startedAt,
          endedAt: startedAt + 45 * 60_000,
          status: 'completed',
          name: `Session ${String(i)}`,
          readiness: ((i - 1) % 5) + 1,
        }),
      );
      await put(
        'sets',
        makeSetInput(wId, EX_KEY, BENCH, {
          weight: { value: 60 + i * 2, unit: 'kg' },
          reps: 10,
        }),
      );
    }

    // Completed workout with null readiness → excluded.
    await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(201),
        day: '2026-11-17',
        startedAt: base + 16 * dayMs,
        endedAt: base + 16 * dayMs + 30 * 60_000,
        status: 'completed',
        name: 'No readiness',
        readiness: null,
      }),
    );

    // Active workout with readiness → excluded.
    await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(202),
        day: '2026-11-18',
        startedAt: base + 17 * dayMs,
        endedAt: null,
        status: 'active',
        name: 'Still active',
        readiness: 5,
      }),
    );

    // Deleted workout with readiness → excluded.
    const deletedId = makeUuid(203);
    await put(
      'workouts',
      makeWorkoutInput({
        id: deletedId,
        day: '2026-11-19',
        startedAt: base + 18 * dayMs,
        endedAt: base + 18 * dayMs + 40 * 60_000,
        status: 'completed',
        name: 'Deleted workout',
        readiness: 4,
      }),
    );
    const { remove } = await import('@/db');
    await remove('workouts', deletedId);

    const trend = await getReadinessTrend();
    expect(trend).toHaveLength(READINESS_TREND_LIMIT);
    // Sessions 3..16 oldest first.
    expect(trend[0]?.name).toBe('Session 3');
    expect(trend[0]?.volumeKg).toBe(660); // (60 + 6) * 10
    expect(trend[13]?.name).toBe('Session 16');
    expect(trend[13]?.volumeKg).toBe(920); // (60 + 32) * 10
    for (let i = 1; i < trend.length; i += 1) {
      expect(trend[i]?.startedAt).toBeGreaterThan(trend[i - 1]?.startedAt ?? 0);
    }
  });

  it('resolves bodyweight exercise volume using trend weight on the workout day (matching FinishSummarySheet)', async () => {
    await put('bodyMetrics', {
      id: makeUuid(301),
      day: '2026-12-05',
      loggedAt: Date.parse('2026-12-05T08:00:00Z'),
      kind: 'weight',
      measure: { value: 80, unit: 'kg' },
      excludeFromTrend: false,
      note: '',
    });
    const wId = makeUuid(302);
    const start = Date.parse('2026-12-01T10:00:00Z');
    // Workout predates the first weigh-in: training's buildTrendWeightLookup falls back to earliest (80 kg).
    await put(
      'workouts',
      makeWorkoutInput({
        id: wId,
        day: '2026-12-01',
        startedAt: start,
        endedAt: start + 30 * 60_000,
        status: 'completed',
        name: 'Pull-ups',
        readiness: 4,
        bodyweight: null,
      }),
    );
    await put(
      'sets',
      makeSetInput(wId, EX_KEY, PULLUP, {
        weight: null,
        reps: 10,
      }),
    );

    const trend = await getReadinessTrend();
    expect(trend).toHaveLength(1);
    expect(trend[0]?.volumeKg).toBe(800);
    expect(trend[0]?.readiness).toBe(4);
    expect(trend[0]?.durationSec).toBe(1800);
  });
});
