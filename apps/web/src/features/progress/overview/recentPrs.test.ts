import { beforeEach, describe, expect, it } from 'vitest';
import type { Day } from '@/lib/dates';
import { listAll, listCatalogExercises, type CastironDb } from '@/db';
import { BENCH_ID, SQUAT_ID, freshDb, putSession, seedCatalog } from '../test/helpers';
import { MAX_RECENT_PRS, PR_WEEKS, computeRecentPrs } from './recentPrs';

const TODAY = '2026-12-09' as Day;

async function prs(db: CastironDb) {
  const [sets, workouts, bodyMetrics, custom, catalog] = await Promise.all([
    listAll('sets', db),
    listAll('workouts', db),
    listAll('bodyMetrics', db),
    listAll('customExercises', db),
    listCatalogExercises(db),
  ]);
  return computeRecentPrs({ sets, workouts, bodyMetrics, custom, catalog }, TODAY);
}

describe('computeRecentPrs', () => {
  let db: CastironDb;
  beforeEach(async () => {
    db = await freshDb();
    await seedCatalog();
  });

  it('is empty with no history, and a first session is a baseline, not a record', async () => {
    expect(await prs(db)).toEqual([]);
    await putSession('2026-12-01', BENCH_ID, 100, 5);
    expect(await prs(db)).toEqual([]);
  });

  it('lists a session whose best e1RM beat everything before it, newest first', async () => {
    await putSession('2026-08-01', BENCH_ID, 100, 5);
    await putSession('2026-09-20', BENCH_ID, 105, 5);
    await putSession('2026-10-01', BENCH_ID, 100, 5);
    await putSession('2026-11-01', BENCH_ID, 110, 5);
    await putSession('2026-11-10', SQUAT_ID, 100, 5);
    await putSession('2026-11-20', SQUAT_ID, 120, 5);
    const result = await prs(db);
    expect(result.map((p) => [p.name, p.day])).toEqual([
      ['Barbell Back Squat', '2026-11-20'],
      ['Barbell Bench Press', '2026-11-01'],
      ['Barbell Bench Press', '2026-09-20'],
    ]);
  });

  it('leaves out records older than 12 weeks but still measures against them', async () => {
    expect(PR_WEEKS).toBe(12);
    await putSession('2026-01-05', BENCH_ID, 120, 5);
    await putSession('2026-11-01', BENCH_ID, 110, 5);
    expect(await prs(db)).toEqual([]);
  });

  it('shows at most five', async () => {
    expect(MAX_RECENT_PRS).toBe(5);
    await putSession('2026-10-01', BENCH_ID, 100, 5);
    for (let i = 1; i <= 7; i += 1) {
      await putSession(`2026-11-${String(i).padStart(2, '0')}`, BENCH_ID, 100 + i * 2, 5);
    }
    expect(await prs(db)).toHaveLength(5);
  });
});
