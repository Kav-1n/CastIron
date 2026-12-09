import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/db';
import { readAllExerciseStats } from './stats.ts';
import { resetTrainingTestDb } from './test/fixtures.ts';

beforeEach(async () => {
  vi.restoreAllMocks();
  await resetTrainingTestDb();
});

describe('readAllExerciseStats (PERF-K96b)', () => {
  it('never reads the whole sets table in one transaction', async () => {
    // One `toArray()` of the table held a read-only transaction over every set for 1.3 s on the heavy profile, and the
    // logger's tick saves waited behind it.
    const db = getDb();
    const whole = vi.spyOn(db.table('sets'), 'toArray');
    expect(await readAllExerciseStats(db)).toEqual({});
    expect(whole).not.toHaveBeenCalled();
  });
});
