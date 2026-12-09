/**
 * `useWorkoutSummaries` and the exercise catalog (Q3-3-14 follow-up): a first visit can compute the summaries before
 * the catalog has loaded, when a bodyweight exercise is still unknown and only its added load counts. When the catalog
 * arrives during the visit, the hook recomputes once, so the hub and History show the same volume.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { bumpLocalStores, getDb, put, setMeta } from '@/db';
import {
  SAMPLE_CATALOG,
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
} from '../test/fixtures';
import { useWorkoutSummaries } from './workoutSummaries';

const PULLUP = 'fx:Pullups';
const WORKOUT = makeUuid(4201);
const SLOT = makeUuid(4202);

async function seedWorkout(): Promise<void> {
  await put(
    'workouts',
    makeWorkoutInput({
      id: WORKOUT,
      status: 'completed',
      bodyweight: { value: 80, unit: 'kg' },
      startedAt: Date.parse('2026-12-06T10:00:00Z'),
      endedAt: Date.parse('2026-12-06T10:45:00Z'),
      exercises: [
        {
          key: SLOT,
          exerciseId: PULLUP,
          supersetGroup: null,
          restSec: 90,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
    }),
  );
  await put(
    'sets',
    makeSetInput(WORKOUT, SLOT, PULLUP, {
      id: makeUuid(4203),
      weight: { value: 10, unit: 'kg' },
      reps: 10,
      completedAt: Date.parse('2026-12-06T10:10:00Z'),
    }),
  );
}

/** What the catalog loader's last step does: store the rows, then swap `meta.catalog` and bump the versions. */
async function loadCatalog(): Promise<void> {
  const db = getDb();
  await db.catalogExercises.bulkPut([...SAMPLE_CATALOG]);
  await db.transaction('rw', ['meta'], async () => {
    await setMeta(db, 'catalog', {
      source: 'fixtures',
      release: 'test-1',
      hashes: {},
      loadedAt: Date.now(),
    });
    await bumpLocalStores(db, ['catalogExercises']);
  });
}

describe('training/history/useWorkoutSummaries', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedWorkout();
  });

  it('recomputes once when the catalog loads during the visit', async () => {
    const { result } = renderHook(() => useWorkoutSummaries([WORKOUT]));
    // Before the catalog: the exercise is unknown, so only the added 10 kg x 10 counts.
    await waitFor(() => {
      expect(result.current.value?.[WORKOUT]?.volumeKg).toBe(100);
    });

    await loadCatalog();
    // A pull-up counts the 80 kg bodyweight plus the added 10 kg, as History computes it after the catalog is in.
    await waitFor(() => {
      expect(result.current.value?.[WORKOUT]?.volumeKg).toBe(900);
    });
  });
});
