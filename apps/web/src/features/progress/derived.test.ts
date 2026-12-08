import { beforeEach, describe, expect, it } from 'vitest';
import { CALC_VERSION } from '@castiron/core/training';
import { bumpTableVersions, getDb } from '@/db';
import {
  STRENGTH_HISTORY_CALC_VERSION,
  STRENGTH_HISTORY_INPUTS,
  STRENGTH_HISTORY_KEY,
  WEEKLY_VOLUME_CALC_VERSION,
  WEEKLY_VOLUME_INPUTS,
  WEEKLY_VOLUME_KEY,
  getStrengthHistory,
  getWeeklyVolume,
} from './derived';
import {
  BENCH_ID,
  ago,
  freshDb,
  putSession,
  putSettings,
  putWeighIn,
  seedCatalog,
} from './test/helpers';

describe('derived caches', () => {
  beforeEach(async () => {
    await freshDb();
    await seedCatalog();
    await putSettings({});
  });

  it('uses the two keys the architecture names and no tdee key', () => {
    expect(STRENGTH_HISTORY_KEY).toBe('strengthHistory');
    expect(WEEKLY_VOLUME_KEY).toBe('weeklyVolume');
  });

  it('reads the catalog and the settings, so a catalog load or a week-start change recomputes', () => {
    for (const inputs of [STRENGTH_HISTORY_INPUTS, WEEKLY_VOLUME_INPUTS]) {
      expect(inputs).toContain('catalogExercises');
      expect(inputs).toContain('settings');
      expect(inputs).toContain('sets');
      expect(inputs).toContain('workouts');
    }
    expect(STRENGTH_HISTORY_INPUTS).toContain('bodyMetrics');
  });

  it('versions the cache from the core training calc version', () => {
    expect(STRENGTH_HISTORY_CALC_VERSION).toBe(CALC_VERSION * 1000 + 1);
    expect(WEEKLY_VOLUME_CALC_VERSION).toBe(CALC_VERSION * 1000 + 1);
  });

  it('stores each value under its own key and does not register a tdee row', async () => {
    const strength = await getStrengthHistory();
    const volume = await getWeeklyVolume();
    expect(strength.points).toEqual([]);
    expect(volume.weekStart).toBeDefined();
    expect(await getDb().derived.get(STRENGTH_HISTORY_KEY)).toBeDefined();
    expect(await getDb().derived.get(WEEKLY_VOLUME_KEY)).toBeDefined();
    expect(await getDb().derived.get('tdee')).toBeUndefined();
  });

  it('recomputes the Strength Score when the catalog loads, with no set write', async () => {
    const db = await freshDb();
    await putSettings({ profile: { equationSex: 'male' } });
    await putWeighIn(ago(20), 80);
    await putSession(ago(3), BENCH_ID, 100, 5);

    const before = await getStrengthHistory(db);
    expect(before.scoredSetCount).toBe(0);
    expect(before.latest?.scored ?? 0).toBe(0);

    await seedCatalog();
    await bumpTableVersions(db, ['catalogExercises']);
    const after = await getStrengthHistory(db);
    expect(after.scoredSetCount).toBeGreaterThan(0);
    expect(after.latest?.scored).toBeGreaterThanOrEqual(1);
    expect(after.latest?.overall).toBeGreaterThan(0);
  });
});
