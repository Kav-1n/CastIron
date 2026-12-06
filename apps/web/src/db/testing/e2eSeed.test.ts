import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../open.ts';
import { resetDatabase, water, weight } from '../test/helpers.ts';
import { buildSeedFile, importFile, SEED_NODE_ID, SEED_NOW_MS, seedRecords } from './e2eSeed.ts';

const WATER_ID = '0b5c3b9e-9d0a-4c47-8f0e-2b1d6f3a7c11';
const BODY_ID = '5e2a1f04-3c6b-4d8e-9a71-0f4b2c8d6e33';

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  await resetDatabase();
});

describe('buildSeedFile', () => {
  it('stamps every record deterministically and lists every synced table', () => {
    const records = { waterLogs: [water({}, WATER_ID)], bodyMetrics: [weight(80, {}, BODY_ID)] };
    const file = buildSeedFile(records);
    expect(buildSeedFile(records)).toEqual(file);
    expect(file.exportedAt).toBe(new Date(SEED_NOW_MS).toISOString());
    expect(file.tables.waterLogs).toHaveLength(1);
    expect(file.tables.bodyMetrics).toHaveLength(1);
    expect(file.tables.diaryEntries).toEqual([]);
    const hlcs = [file.tables.bodyMetrics[0]?.hlc, file.tables.waterLogs[0]?.hlc];
    for (const hlc of hlcs) expect(hlc?.endsWith(SEED_NODE_ID)).toBe(true);
    // One clock across tables: every stamp is distinct.
    expect(new Set(hlcs).size).toBe(2);
  });

  it('honours a custom node id and time', () => {
    const file = buildSeedFile(
      { waterLogs: [water({}, WATER_ID)] },
      { nodeId: '00000000000000ff', now: 1_000 },
    );
    expect(file.tables.waterLogs[0]?.hlc).toBe('0000000001000-0000-00000000000000ff');
  });

  it('rejects a key that is not a synced table', () => {
    expect(() => buildSeedFile({ catalogFoods: [] } as never)).toThrow(
      'seed: catalogFoods is not a synced table',
    );
  });
});

describe('seedRecords', () => {
  it('imports the records through the import path, and a second seed changes nothing', async () => {
    const records = { waterLogs: [water({}, WATER_ID)], bodyMetrics: [weight(80, {}, BODY_ID)] };
    const report = await seedRecords(records);
    expect(report).toMatchObject({ ok: true, imported: 2, failedTotal: 0 });
    const db = getDb();
    expect((await db.waterLogs.get(WATER_ID))?.amount).toEqual({ value: 500, unit: 'ml' });
    expect((await db.bodyMetrics.get(BODY_ID))?.measure).toEqual({ value: 80, unit: 'kg' });

    const again = await seedRecords(records);
    expect(again).toMatchObject({ ok: true, imported: 0, unchanged: 2, failedTotal: 0 });
  });

  it('reports a record that fails validation and writes nothing for it', async () => {
    const report = await seedRecords({
      waterLogs: [water({ amount: { value: -1, unit: 'ml' } }, WATER_ID)],
    });
    expect(report.failedTotal).toBe(1);
    expect(report.failed[0]).toMatchObject({ table: 'waterLogs', id: WATER_ID });
    expect(await getDb().waterLogs.get(WATER_ID)).toBeUndefined();
  });

  it('importFile rejects a file that is not an export', async () => {
    expect(await importFile({ hello: 'world' })).toMatchObject({ ok: false, error: 'notExport' });
  });
});
