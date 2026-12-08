import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_RECORD_BYTES,
  SINGLETON_IDS,
  type Envelope,
  type TableName,
} from '@castiron/core/schema';
import { canonicalByteLength, initialClock, stamp, type StampInput } from '@castiron/core/sync';
import type { CastironDb } from './schema.ts';
import {
  IMPORT_ID_IN_FILE_TABLES,
  IMPORT_ID_IN_LOCAL_TABLE,
  IMPORT_MAX_CHARS,
  csvCell,
  exportCsv,
  importData,
} from './transfer.ts';
import { put } from './write.ts';
import { freshDb, resetDatabase, testId, water, weight } from './test/helpers.ts';

const REMOTE_NODE = 'cccccccccccccccc';
const NOW = Date.parse('2026-12-07T12:00:00Z');

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await resetDatabase();
});

function remote(table: TableName, fields: Record<string, unknown>, now: number = NOW): Envelope {
  return stamp(
    table,
    null,
    fields as unknown as StampInput,
    initialClock(REMOTE_NODE),
    REMOTE_NODE,
    now,
  ).record;
}

describe('JSON import security controls (Deliverable 5)', () => {
  it('[SEC-32] leaves Object.prototype untouched when __proto__, constructor, and prototype keys appear at any depth', async () => {
    const validId = testId(5001);
    const validWater = remote('waterLogs', water({}, validId));

    const rawJson = `{
      "format": "castiron-export",
      "version": 1,
      "__proto__": { "pollutedRoot": "yes" },
      "constructor": { "prototype": { "pollutedCtor": "yes" } },
      "tables": {
        "__proto__": [{ "pollutedTable": "yes" }],
        "constructor": [{ "pollutedTableCtor": "yes" }],
        "prototype": [{ "pollutedTableProto": "yes" }],
        "waterLogs": [
          {
            "id": "${validId}",
            "day": "${String(validWater['day' as never])}",
            "loggedAt": ${String(validWater['loggedAt' as never])},
            "amount": { "value": 500, "unit": "ml", "__proto__": { "pollutedNested": "yes" } },
            "hlc": "${validWater.hlc}",
            "v": 1,
            "deleted": false,
            "__proto__": { "pollutedRecord": "yes" },
            "constructor": { "prototype": { "pollutedRecCtor": "yes" } }
          }
        ]
      }
    }`;

    const report = await importData(rawJson, db);
    expect(report.ok).toBe(true);
    expect(Object.prototype).not.toHaveProperty('pollutedRoot');
    expect(Object.prototype).not.toHaveProperty('pollutedCtor');
    expect(Object.prototype).not.toHaveProperty('pollutedTable');
    expect(Object.prototype).not.toHaveProperty('pollutedTableCtor');
    expect(Object.prototype).not.toHaveProperty('pollutedTableProto');
    expect(Object.prototype).not.toHaveProperty('pollutedNested');
    expect(Object.prototype).not.toHaveProperty('pollutedRecord');
    expect(Object.prototype).not.toHaveProperty('pollutedRecCtor');
    expect(({} as Record<string, unknown>)['pollutedRoot']).toBeUndefined();
  });

  it('[SEC-32] rejects deep nesting and oversized payloads cleanly within time bounds without throwing', async () => {
    // Deep JSON nesting (15,000 nested brackets) fails cleanly as notJson / notExport in < 2s without uncaught RangeError.
    const t0 = performance.now();
    const deep = '{"a":'.repeat(15_000) + '1' + '}'.repeat(15_000);
    const deepReport = await importData(deep, db);
    expect(performance.now() - t0).toBeLessThan(2_000);
    expect(deepReport.ok).toBe(false);
    expect(['notJson', 'notExport']).toContain(deepReport.error);

    // Oversized string (> IMPORT_MAX_CHARS) fails immediately with 'tooLarge' before JSON.parse.
    expect(IMPORT_MAX_CHARS).toBe(100_000_000);
    const t1 = performance.now();
    const huge = 'x'.repeat(IMPORT_MAX_CHARS + 1);
    const hugeReport = await importData(huge, db);
    expect(performance.now() - t1).toBeLessThan(2_000);
    expect(hugeReport).toMatchObject({ ok: false, error: 'tooLarge', imported: 0 });
  });

  it('[SEC-32] rejects bad format/version, skips unknown tables, isolates bad/duplicate/oversized records in report.failed, and imports valid siblings', async () => {
    // Whole-file rejections write nothing.
    expect(await importData('{"format":"wrong","version":1,"tables":{}}', db)).toMatchObject({
      ok: false,
      error: 'notExport',
    });
    expect(
      await importData('{"format":"castiron-export","version":99,"tables":{}}', db),
    ).toMatchObject({
      ok: false,
      error: 'unsupportedVersion',
    });
    expect(
      await importData('{"format":"castiron-export","version":1,"tables":[]}', db),
    ).toMatchObject({
      ok: false,
      error: 'badTables',
    });

    // Seed one local bodyMetrics row so reusing its ID in waterLogs triggers IMPORT_ID_IN_LOCAL_TABLE.
    const localMetric = await put('bodyMetrics', weight(80, {}, testId(6001)), db);

    const dupInFileId = testId(6002);
    const oversizeId = testId(6003);
    const validId = testId(6004);
    const badSchemaId = testId(6005);

    const baseOversize = remote('waterLogs', { ...water({}, oversizeId), x_pad: '' });
    const padLen = MAX_RECORD_BYTES + 1 - canonicalByteLength(baseOversize);
    const oversizeRec = { ...baseOversize, x_pad: 'z'.repeat(padLen) };
    expect(canonicalByteLength(oversizeRec)).toBe(MAX_RECORD_BYTES + 1);

    const validRec = remote('waterLogs', water({ amount: { value: 750, unit: 'ml' } }, validId));
    const badSchemaRec = {
      ...remote('waterLogs', water({}, badSchemaId)),
      amount: { value: -5, unit: 'ml' },
    };

    const payload = JSON.stringify({
      format: 'castiron-export',
      version: 1,
      exportedAt: new Date(NOW).toISOString(),
      app: { version: '0.1.0' },
      tables: {
        unknownFutureTable: [{ id: testId(6099) }],
        waterLogs: [
          validRec,
          badSchemaRec,
          oversizeRec,
          remote('waterLogs', water({}, dupInFileId)),
          remote('waterLogs', water({}, localMetric.id)),
        ],
        bodyMetrics: [remote('bodyMetrics', weight(75, {}, dupInFileId))],
      },
    });

    const report = await importData(payload, db);
    expect(report.ok).toBe(true);
    expect(report.unknownTables).toEqual(['unknownFutureTable']);
    expect(report.imported).toBe(1);
    expect(report.failedTotal).toBe(5);

    // Every failed record lists table, index, id, and non-empty message, and none of the failed records wrote to DB!
    expect(report.failed).toEqual([
      expect.objectContaining({ table: 'waterLogs', index: 1, id: badSchemaId }),
      expect.objectContaining({ table: 'waterLogs', index: 2, id: oversizeId }),
      { table: 'waterLogs', index: 3, id: dupInFileId, message: IMPORT_ID_IN_FILE_TABLES },
      { table: 'waterLogs', index: 4, id: localMetric.id, message: IMPORT_ID_IN_LOCAL_TABLE },
      { table: 'bodyMetrics', index: 0, id: dupInFileId, message: IMPORT_ID_IN_FILE_TABLES },
    ]);

    expect((await db.waterLogs.toArray()).map((r) => r.id)).toEqual([validId]);
    expect((await db.bodyMetrics.toArray()).map((r) => r.id)).toEqual([localMetric.id]);
  });

  it('[SEC-32] never throws on arbitrary fuzzed inputs and never leaves two live rows for dayStatus or exercisePrefs logical keys', async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), async (randomInput) => {
        const text =
          typeof randomInput === 'string' ? randomInput : JSON.stringify({ v: randomInput });
        const res = await importData(text, db);
        expect(typeof res.ok).toBe('boolean');
      }),
      { numRuns: 100 },
    );

    // Logical-key uniqueness: importing two distinct IDs for the same dayStatus `day` and same exercisePrefs `exerciseId` leaves 1 live row each!
    const dayA = remote(
      'dayStatus',
      { id: testId(7001), day: '2026-12-01', complete: false, note: 'first' },
      NOW,
    );
    const dayB = remote(
      'dayStatus',
      { id: testId(7002), day: '2026-12-01', complete: true, note: 'second' },
      NOW + 5000,
    );
    const prefA = remote(
      'exercisePrefs',
      { id: testId(7003), exerciseId: 'fx:Barbell_Squat', restSec: 90, note: 'a' },
      NOW,
    );
    const prefB = remote(
      'exercisePrefs',
      { id: testId(7004), exerciseId: 'fx:Barbell_Squat', restSec: 180, note: 'b' },
      NOW + 5000,
    );

    const dedupeReport = await importData(
      JSON.stringify({
        format: 'castiron-export',
        version: 1,
        tables: {
          dayStatus: [dayA, dayB],
          exercisePrefs: [prefA, prefB],
        },
      }),
      db,
    );
    expect(dedupeReport.ok).toBe(true);
    expect(dedupeReport.deduped).toBe(2);

    const liveDays = (await db.dayStatus.toArray()).filter((r) => !r.deleted);
    const livePrefs = (await db.exercisePrefs.toArray()).filter((r) => !r.deleted);
    expect(liveDays).toHaveLength(1);
    expect(livePrefs).toHaveLength(1);
  });
});

describe('[SEC-34] CSV export formula-injection defense (CWE-1236)', () => {
  it('[SEC-34] prefixes cells starting with =, +, -, @, tab, or CR with single quote across sets.csv, diary.csv, and body.csv while keeping numbers numeric', async () => {
    for (const prefix of ['=', '+', '-', '@', '\t', '\r']) {
      const escaped = csvCell(`${prefix}cmd|' /C calc'!A0`);
      expect(escaped.startsWith(`'${prefix}`) || escaped.startsWith(`"'${prefix}`)).toBe(true);
    }
    // Negative numbers remain plain unprefixed numeric strings.
    expect(csvCell(-42.5)).toBe('-42.5');

    // Configure custom section name starting with '@' to test section column in diary.csv too.
    const secId = testId(8001);
    await db.settings.put({
      id: SINGLETON_IDS.settings,
      units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' },
      diary: { sections: [{ id: secId, name: '@AttackSection' }] },
      deleted: false,
    } as never);

    // 1. diary.csv with dangerous prefixes in food name, brand, portionLabel, and note.
    await db.diaryEntries.put({
      id: testId(8002),
      day: '2026-12-06',
      loggedAt: NOW,
      sectionId: secId,
      name: '=SUM(1,2)',
      brand: '+BrandCalc',
      source: 'custom',
      foodKey: 'custom:1',
      qty: 100,
      unit: 'g',
      portionLabel: '-PortionCalc',
      totals: { energyKcal: 250, proteinG: 20, carbsG: 10, fatG: 5 },
      flags: { estimated: false, checkLabel: false },
      note: '\tTabCalc',
      deleted: false,
    } as never);

    const diary = await exportCsv('diary', db);
    const diaryDataRow = diary.text.slice(1).trimEnd().split('\r\n')[1] ?? '';
    expect(diaryDataRow).toContain("'@AttackSection");
    expect(diaryDataRow).toContain("'=SUM(1,2)");
    expect(diaryDataRow).toContain("'+BrandCalc");
    expect(diaryDataRow).toContain("'-PortionCalc");
    expect(diaryDataRow).toContain("'\tTabCalc");

    // 2. sets.csv with dangerous prefixes in workout name, custom exercise name, and set note.
    const workoutId = testId(8003);
    const exId = testId(8004);
    await db.customExercises.put({ id: exId, name: '+EvilPress', deleted: false } as never);
    await db.workouts.put({
      id: workoutId,
      day: '2026-12-06',
      startedAt: NOW,
      name: '=EvilWorkout',
      exercises: [{ key: 'slot1', exerciseId: `custom:${exId}` }],
      deleted: false,
    } as never);
    await db.sets.put({
      id: testId(8005),
      workoutId,
      exerciseKey: 'slot1',
      exerciseId: `custom:${exId}`,
      order: 1,
      kind: 'working',
      weight: { value: 100, unit: 'kg' },
      reps: 5,
      rir: null,
      rpe: null,
      durationSec: null,
      distance: null,
      side: null,
      completedAt: NOW,
      pain: false,
      note: '\rCarriageCalc',
      deleted: false,
    } as never);

    const sets = await exportCsv('sets', db);
    const setsDataRow = sets.text.slice(1).trimEnd().split('\r\n')[1] ?? '';
    expect(setsDataRow).toContain("'=EvilWorkout");
    expect(setsDataRow).toContain("'+EvilPress");
    expect(setsDataRow).toContain('"\'\rCarriageCalc"');

    // 3. body.csv with dangerous prefix in note.
    await db.bodyMetrics.put({
      id: testId(8006),
      kind: 'weight',
      day: '2026-12-06',
      loggedAt: NOW,
      measure: { value: 82.4, unit: 'kg' },
      excludeFromTrend: false,
      note: '=HYPERLINK("https://evil.example")',
      deleted: false,
    } as never);

    const body = await exportCsv('body', db);
    const bodyDataRow = body.text.slice(1).trimEnd().split('\r\n')[1] ?? '';
    expect(bodyDataRow).toContain('"\'=HYPERLINK(""https://evil.example"")"');
  });
});
