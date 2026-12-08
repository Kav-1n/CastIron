import { beforeEach, describe, expect, it } from 'vitest';
import { FRESHNESS_RESETS_MAX, MUSCLES } from '@castiron/core/schema';
import { getSettings } from '@/db';
import { freshDb, putSettings } from '../test/helpers';
import { resetMuscle, restoreResets, withReset } from './freshnessReset';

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

describe('resetMuscle and restoreResets', () => {
  beforeEach(async () => {
    await freshDb();
    await putSettings({ freshnessResets: { chest: 111 } });
  });

  it('stores the time for one muscle and returns the exact previous map', async () => {
    const { previous } = await resetMuscle('quadriceps', 5000);
    expect(previous).toEqual({ chest: 111 });
    expect((await getSettings()).freshnessResets).toEqual({ chest: 111, quadriceps: 5000 });
  });

  it('Undo restores the exact map that was stored before', async () => {
    const { previous } = await resetMuscle('chest', 7000);
    expect((await getSettings()).freshnessResets).toEqual({ chest: 7000 });
    await restoreResets(previous);
    expect((await getSettings()).freshnessResets).toEqual({ chest: 111 });
  });

  it('two quick resets both persist (one write at a time)', async () => {
    const [first, second] = await Promise.all([
      resetMuscle('quadriceps', 5000),
      resetMuscle('lats', 6000),
    ]);
    expect(first.previous).toEqual({ chest: 111 });
    expect(second.previous).toEqual({ chest: 111, quadriceps: 5000 });
    expect((await getSettings()).freshnessResets).toEqual({
      chest: 111,
      quadriceps: 5000,
      lats: 6000,
    });
  });

  it('a reset queued behind an Undo sees the restored map', async () => {
    const { previous } = await resetMuscle('chest', 7000);
    const [, next] = await Promise.all([restoreResets(previous), resetMuscle('lats', 8000)]);
    expect(next.previous).toEqual({ chest: 111 });
    expect((await getSettings()).freshnessResets).toEqual({ chest: 111, lats: 8000 });
  });

  it('rejects a name that is not a slug and writes nothing', async () => {
    await expect(resetMuscle('Not A Muscle!', 1)).rejects.toThrow('Not a muscle name');
    expect((await getSettings()).freshnessResets).toEqual({ chest: 111 });
  });
});
