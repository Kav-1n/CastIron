import { beforeEach, describe, expect, it } from 'vitest';
import { FRESHNESS_RESETS_MAX, MUSCLES } from '@castiron/core/schema';
import { getSettings } from '@/db';
import { freshDb, putSettings } from '../test/helpers';
import { resetMuscle, undoMuscleReset, withReset } from './freshnessReset';

describe('withReset', () => {
  it('adds and overwrites a key without touching the others', () => {
    expect(withReset({ chest: 1 }, 'lats', 5)).toEqual({ chest: 1, lats: 5 });
    expect(withReset({ chest: 1 }, 'chest', 9)).toEqual({ chest: 9 });
  });

  it('keeps 64 keys and evicts an unknown key before a known muscle', () => {
    const full: Record<string, number> = {};
    for (const muscle of MUSCLES) full[muscle] = 1000;
    for (let i = 0; Object.keys(full).length < FRESHNESS_RESETS_MAX; i += 1) {
      full[`junk-${i}`] = 10 + i;
    }
    expect(Object.keys(full)).toHaveLength(FRESHNESS_RESETS_MAX);
    const next = withReset(full, 'new-muscle', 5000);
    expect(Object.keys(next)).toHaveLength(FRESHNESS_RESETS_MAX);
    expect(next['new-muscle']).toBe(5000);
    expect(next['junk-0']).toBeUndefined();
    for (const muscle of MUSCLES) expect(next[muscle]).toBe(1000);
  });
});

describe('resetMuscle and undoMuscleReset', () => {
  const stored = async () => (await getSettings()).freshnessResets;

  beforeEach(async () => {
    await freshDb();
    await putSettings({ freshnessResets: { chest: 111 } });
  });

  it('stores the time for one muscle and reports what it held before', async () => {
    const outcome = await resetMuscle('quadriceps', 5000);
    expect(outcome).toEqual({ previousAt: undefined, resetAt: 5000 });
    expect(await stored()).toEqual({ chest: 111, quadriceps: 5000 });
    expect(await resetMuscle('chest', 6000)).toEqual({ previousAt: 111, resetAt: 6000 });
  });

  it('Undo puts back the previous time, or removes the key when there was none', async () => {
    const chest = await resetMuscle('chest', 7000);
    expect(await stored()).toEqual({ chest: 7000 });
    expect(await undoMuscleReset('chest', chest)).toBe(true);
    expect(await stored()).toEqual({ chest: 111 });

    const lats = await resetMuscle('lats', 8000);
    expect(await undoMuscleReset('lats', lats)).toBe(true);
    expect(await stored()).toEqual({ chest: 111 });
  });

  it('two quick resets both persist (one write at a time)', async () => {
    const [first, second] = await Promise.all([
      resetMuscle('quadriceps', 5000),
      resetMuscle('lats', 6000),
    ]);
    expect(first.previousAt).toBeUndefined();
    expect(second.previousAt).toBeUndefined();
    expect(await stored()).toEqual({ chest: 111, quadriceps: 5000, lats: 6000 });
  });

  it('an Undo of the first reset keeps a later reset of another muscle', async () => {
    const a = await resetMuscle('quadriceps', 5000);
    await resetMuscle('lats', 6000);
    expect(await undoMuscleReset('quadriceps', a)).toBe(true);
    expect(await stored()).toEqual({ chest: 111, lats: 6000 });
  });

  it('an Undo of an older reset changes nothing once the same muscle was reset again', async () => {
    const first = await resetMuscle('lats', 5000);
    const second = await resetMuscle('lats', 6000);
    expect(await undoMuscleReset('lats', first)).toBe(false);
    expect(await stored()).toEqual({ chest: 111, lats: 6000 });
    // The newer reset still undoes, back to the first reset's time.
    expect(await undoMuscleReset('lats', second)).toBe(true);
    expect(await stored()).toEqual({ chest: 111, lats: 5000 });
  });

  it('Undo of B then Undo of A restores both', async () => {
    const a = await resetMuscle('quadriceps', 5000);
    const b = await resetMuscle('lats', 6000);
    expect(await undoMuscleReset('lats', b)).toBe(true);
    expect(await undoMuscleReset('quadriceps', a)).toBe(true);
    expect(await stored()).toEqual({ chest: 111 });
  });

  it('a reset queued behind an Undo sees the undone map', async () => {
    const chest = await resetMuscle('chest', 7000);
    const [, next] = await Promise.all([
      undoMuscleReset('chest', chest),
      resetMuscle('lats', 8000),
    ]);
    expect(next.previousAt).toBeUndefined();
    expect(await stored()).toEqual({ chest: 111, lats: 8000 });
  });

  it('rejects a name that is not a slug and writes nothing', async () => {
    await expect(resetMuscle('Not A Muscle!', 1)).rejects.toThrow('Not a muscle name');
    expect(await stored()).toEqual({ chest: 111 });
  });
});
