import { afterEach, describe, expect, it } from 'vitest';
import { getMeta, getTableVersions } from '../meta.ts';
import { freshDb, resetDatabase } from '../test/helpers.ts';
import { mulberry32, seedHeavyProfile } from './seed.ts';

afterEach(async () => {
  await resetDatabase();
});

describe('mulberry32', () => {
  it('is deterministic per seed and stays in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const values = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(values);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(mulberry32(43)()).not.toBe(values[0]);
  });
});

describe('seedHeavyProfile', () => {
  it('writes the same records for the same options, ending on endDay, and bumps versions once', async () => {
    let db = await freshDb();
    const first = await seedHeavyProfile({ scale: 0.02, endDay: '2026-12-06' }, db);
    const firstIds = (await db.diaryEntries.toCollection().primaryKeys()).sort();
    expect(first.to).toBe('2026-12-06');
    expect(first.from).toBe('2026-11-22');
    expect(first.counts.diaryEntries).toBe(firstIds.length);
    expect(first.counts.settings).toBe(1);
    expect(await db.workouts.get(first.sample.workoutId)).toBeDefined();
    const versions = await getTableVersions(db);
    expect(versions.diaryEntries).toBe(1);
    expect(versions.sets).toBe(1);
    const clock = await getMeta(db, 'clock');
    const newest = (await db.diaryEntries.toArray())
      .map((r) => r.hlc)
      .sort()
      .at(-1);
    expect(clock !== undefined && newest !== undefined && clock >= newest).toBe(true);

    db = await freshDb();
    const second = await seedHeavyProfile(
      { scale: 0.02, endDay: '2026-12-06', validate: false },
      db,
    );
    expect(second.counts).toEqual(first.counts);
    expect((await db.diaryEntries.toCollection().primaryKeys()).sort()).toEqual(firstIds);
  }, 30_000);
});
