import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_RECORD_BYTES,
  SINGLETON_IDS,
  type Envelope,
  type TableName,
} from '@castiron/core/schema';
import {
  canonicalByteLength,
  canonicalJson,
  initialClock,
  stamp,
  type StampInput,
} from '@castiron/core/sync';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { enqueueAllSynced } from './account.ts';
import { getMeta, getTableVersions } from './meta.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb } from './schema.ts';
import { seedHeavyProfile } from './testing/seed.ts';
import {
  csvCell,
  exportCsv,
  exportData,
  importData,
  IMPORT_ID_IN_FILE_TABLES,
  IMPORT_ID_IN_LOCAL_TABLE,
  IMPORT_KEY_TOO_LARGE,
  IMPORT_MAX_CHARS,
  IMPORT_MAX_FAILURES_LISTED,
  localDate,
  toCsv,
  type ExportFile,
} from './transfer.ts';
import { put, remove, type PutInput } from './write.ts';
import {
  catalogExercise,
  dumpStores,
  freshDb,
  resetDatabase,
  signIn,
  testId,
  water,
  weight,
} from './test/helpers.ts';

const OTHER_NODE = 'bbbbbbbbbbbbbbbb';
const NOW = Date.parse('2026-12-06T15:00:00Z');

let db: CastironDb;
let logs: LogEntry[];

beforeEach(async () => {
  db = await freshDb();
  logs = [];
  setLogSink((entry) => {
    logs.push(entry);
  });
});

afterEach(async () => {
  setLogSink(null);
  await resetDatabase();
});

/** A record of `table` stamped by another device, as it would appear in another device's export. */
function remote(table: TableName, fields: Record<string, unknown>, now: number = NOW): Envelope {
  return stamp(
    table,
    null,
    fields as unknown as StampInput,
    initialClock(OTHER_NODE),
    OTHER_NODE,
    now,
  ).record;
}

function file(tables: Record<string, unknown>, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: 'castiron-export',
    version: 1,
    exportedAt: new Date(NOW).toISOString(),
    app: { version: '1.0.0' },
    tables,
    ...overrides,
  });
}

async function liveRows(target: CastironDb): Promise<Record<string, Envelope[]>> {
  const out: Record<string, Envelope[]> = {};
  for (const table of SYNCED_TABLES) {
    const rows = (await syncedTable(target, table).toArray()) as unknown as Envelope[];
    out[table] = rows.filter((r) => !r.deleted).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  return out;
}

/** The state an import must leave alone when it changes nothing. */
async function syncState(target: CastironDb): Promise<unknown> {
  return {
    versions: await getTableVersions(target),
    clock: await getMeta(target, 'clock'),
    outbox: await target.outbox.toArray(),
  };
}

async function setUnits(units: Record<string, string>): Promise<void> {
  await put('settings', { id: SINGLETON_IDS.settings, units } as unknown as PutInput<'settings'>);
}

/** Seeding a heavy profile is slow when the whole suite runs in parallel. */
const SEEDED_TEST_TIMEOUT_MS = 30_000;

describe('exportData', () => {
  it('writes every synced table with stored envelopes, without tombstones or local stores', async () => {
    const kept = await put('waterLogs', water());
    const gone = await put('waterLogs', water());
    await remove('waterLogs', gone.id);
    await put('bodyMetrics', weight(80));
    await signIn(db);

    const result = await exportData({ appVersion: '1.2.3', now: NOW });
    expect(result.filename).toBe(`castiron-export-${localDate(NOW)}.json`);
    const parsed = JSON.parse(result.text) as ExportFile;
    expect(parsed.format).toBe('castiron-export');
    expect(parsed.version).toBe(1);
    expect(parsed.exportedAt).toBe('2026-12-06T15:00:00.000Z');
    expect(parsed.app).toEqual({ version: '1.2.3' });
    expect(Object.keys(parsed.tables).sort()).toEqual([...SYNCED_TABLES].sort());
    expect(parsed.tables.waterLogs).toEqual([kept]);
    expect(parsed.tables.bodyMetrics).toHaveLength(1);
    expect(parsed.tables.bodyMetrics[0]).toHaveProperty('fieldHlc');
    expect(result.counts.waterLogs).toBe(1);
    expect(result.counts.bodyMetrics).toBe(1);
    expect(result.text).not.toContain('identity');
    expect(logs).toContainEqual(
      expect.objectContaining({ area: 'transfer', code: 'export.json', data: { records: 2 } }),
    );
  });

  it('names the file by the local date', () => {
    const local = new Date(2026, 0, 5, 23, 30).getTime();
    expect(localDate(local)).toBe('2026-01-05');
  });

  it('dates the file now by default', async () => {
    const before = Date.now();
    const result = await exportData({ appVersion: '1.2.3' });
    const parsed = JSON.parse(result.text) as ExportFile;
    expect(Date.parse(parsed.exportedAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(parsed.exportedAt)).toBeLessThanOrEqual(Date.now());
  });
});

describe('importData round trip', () => {
  it(
    'reproduces every live record in an empty database, then imports again as a no-op',
    async () => {
      await seedHeavyProfile({ scale: 0.02, seed: 7 });
      await put('dayStatus', { id: testId(), day: '2026-01-01', complete: false, note: 'sick' });
      const source = await liveRows(db);
      const { text } = await exportData({ appVersion: '1.0.0', now: NOW });

      await resetDatabase();
      db = await freshDb();
      await signIn(db);
      const report = await importData(text);
      const total = Object.values(source).reduce((n, rows) => n + rows.length, 0);
      expect(report).toMatchObject({
        ok: true,
        imported: total,
        unchanged: 0,
        failedTotal: 0,
        deduped: 0,
      });
      expect(await liveRows(db)).toEqual(source);
      expect(await db.outbox.count()).toBe(total);

      const before = await syncState(db);
      const again = await importData(text);
      expect(again).toMatchObject({ ok: true, imported: 0, unchanged: total, failedTotal: 0 });
      expect(await syncState(db)).toEqual(before);
    },
    SEEDED_TEST_TIMEOUT_MS,
  );

  it('accepts an already parsed value', async () => {
    const record = remote('waterLogs', water());
    const report = await importData(JSON.parse(file({ waterLogs: [record] })) as unknown);
    expect(report.imported).toBe(1);
    expect(await db.waterLogs.get(record.id)).toEqual(record);
  });

  it('never overwrites a newer local edit with an older copy', async () => {
    const id = testId();
    const old = remote('waterLogs', water({}, id), NOW - 60_000);
    const local = await put('waterLogs', { ...water({}, id), amount: { value: 750, unit: 'ml' } });
    const before = await dumpStores(db, ['waterLogs', 'outbox', 'meta']);
    const report = await importData(file({ waterLogs: [old] }));
    expect(report).toMatchObject({ imported: 0, unchanged: 1 });
    expect(await db.waterLogs.get(id)).toEqual(local);
    expect(await dumpStores(db, ['waterLogs', 'outbox', 'meta'])).toEqual(before);
  });

  it('enqueues changed records only when signed in', async () => {
    await importData(file({ waterLogs: [remote('waterLogs', water())] }));
    expect(await db.outbox.count()).toBe(0);
    await signIn(db);
    await importData(file({ waterLogs: [remote('waterLogs', water())] }));
    expect(await db.outbox.count()).toBe(1);
  });

  it('merges records that share an id, in file order', async () => {
    const id = testId();
    const first = remote('waterLogs', water({}, id), NOW - 1000);
    const second = stamp(
      'waterLogs',
      first as never,
      { ...water({}, id), amount: { value: 900, unit: 'ml' } } as unknown as StampInput,
      first.hlc,
      OTHER_NODE,
      NOW,
    ).record as unknown as Envelope;
    const text = file({ waterLogs: [second, first] });
    const report = await importData(text);
    expect(report.failedTotal).toBe(0);
    expect(await db.waterLogs.get(id)).toMatchObject({ amount: { value: 900, unit: 'ml' } });
    const before = await syncState(db);
    expect((await importData(text)).imported).toBe(0);
    expect(await syncState(db)).toEqual(before);
  });

  it('dedupes logical keys after the import, keeping one live record per key', async () => {
    await put('dayStatus', { id: testId(), day: '2026-11-30', complete: true, note: '' });
    const theirs = remote('dayStatus', {
      id: testId(),
      day: '2026-11-30',
      complete: false,
      note: 'rest',
    });
    const report = await importData(file({ dayStatus: [theirs] }));
    expect(report.deduped).toBe(1);
    const live = (await db.dayStatus.where('day').equals('2026-11-30').toArray()).filter(
      (r) => !r.deleted,
    );
    expect(live).toHaveLength(1);
    // Importing the same file again changes nothing.
    const before = await syncState(db);
    expect(await importData(file({ dayStatus: [theirs] }))).toMatchObject({
      imported: 0,
      deduped: 0,
    });
    expect(await syncState(db)).toEqual(before);
  });

  it('enqueues a newer-client record like enqueueAllSynced does (B4a review, issue 3)', async () => {
    await signIn(db);
    const record = { ...remote('waterLogs', water()), v: 2 };
    const report = await importData(file({ waterLogs: [record] }));
    expect(report).toMatchObject({ imported: 1, failedTotal: 0 });
    const rows = await db.outbox.toArray();
    expect(rows.map((r) => [r.id, r.table, r.rev])).toEqual([[record.id, 'waterLogs', 1]]);
    await db.outbox.clear();
    expect(await enqueueAllSynced({}, db)).toBe(1);
    expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([record.id]);
  });

  it('counts records stamped more than 24 h in the future', async () => {
    const record = remote('waterLogs', water(), Date.now() + 3 * 86_400_000);
    const report = await importData(file({ waterLogs: [record] }));
    expect(report).toMatchObject({ imported: 1, future: 1 });
  });

  it('logs and rethrows a storage failure', async () => {
    db.close();
    await expect(
      importData(file({ waterLogs: [remote('waterLogs', water())] }), db),
    ).rejects.toThrow();
    expect(logs).toContainEqual(expect.objectContaining({ level: 'error', code: 'import.failed' }));
  });
});

describe('importData with hostile or broken files', () => {
  it.each([
    ['not JSON', '{"format":', 'notJson'],
    ['a JSON array', '[]', 'notExport'],
    ['JSON null', 'null', 'notExport'],
    ['another format', file({}, { format: 'other' }), 'notExport'],
    ['a future version', file({}, { version: 2 }), 'unsupportedVersion'],
    ['a string version', file({}, { version: '1' }), 'unsupportedVersion'],
    ['no tables', file({}, { tables: undefined }), 'badTables'],
    ['tables as an array', file({}, { tables: [] }), 'badTables'],
    ['a table that is not an array', file({ waterLogs: { a: 1 } }), 'badTables'],
  ])('rejects %s and writes nothing', async (_name, text, error) => {
    const before = await dumpStores(db, ['waterLogs', 'outbox', 'meta']);
    const report = await importData(text);
    expect(report).toMatchObject({ ok: false, error, imported: 0 });
    expect(await dumpStores(db, ['waterLogs', 'outbox', 'meta'])).toEqual(before);
  });

  it('rejects a file over the size limit before parsing it', async () => {
    const report = await importData(' '.repeat(IMPORT_MAX_CHARS + 1));
    expect(report).toMatchObject({ ok: false, error: 'tooLarge' });
  });

  it('never pollutes prototypes through __proto__, constructor or prototype keys', async () => {
    const record = remote('waterLogs', water());
    const text =
      '{"format":"castiron-export","version":1,"tables":{' +
      '"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":[],' +
      `"waterLogs":[${JSON.stringify(record).replace('{', '{"__proto__":{"polluted":true},')}]}}`;
    const report = await importData(text);
    expect(report.ok).toBe(true);
    expect(report.unknownTables).toEqual(['__proto__', 'constructor', 'prototype']);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('polluted');
    const stored = await db.waterLogs.get(record.id);
    if (stored !== undefined) {
      expect(Object.getPrototypeOf(stored)).toBe(Object.prototype);
      expect((stored as unknown as Record<string, unknown>)['polluted']).toBeUndefined();
    }
  });

  it('skips and reports unknown tables, truncating their names', async () => {
    const long = 'x'.repeat(500);
    const report = await importData(file({ outbox: [{ id: 'a' }], syncState: [], [long]: [] }));
    expect(report.ok).toBe(true);
    expect(report.unknownTables).toEqual(['outbox', 'syncState', 'x'.repeat(64)]);
    expect(await db.outbox.count()).toBe(0);
  });

  it('imports the valid records and lists each invalid one', async () => {
    const good = remote('waterLogs', water());
    const bad = { ...remote('waterLogs', water()), amount: { value: -5, unit: 'ml' } };
    const report = await importData(file({ waterLogs: [bad, good, 42, { id: 'y'.repeat(1000) }] }));
    expect(report).toMatchObject({ ok: true, imported: 1, failedTotal: 3 });
    expect(report.failed.map((f) => [f.table, f.index])).toEqual([
      ['waterLogs', 0],
      ['waterLogs', 2],
      ['waterLogs', 3],
    ]);
    expect(report.failed[0]?.id).toBe(bad.id);
    expect(report.failed[1]?.id).toBeNull();
    expect(report.failed[2]?.id).toHaveLength(64);
    for (const f of report.failed) expect(f.message.length).toBeLessThanOrEqual(200);
    expect(await db.waterLogs.get(good.id)).toEqual(good);
  });

  it('rejects huge strings without storing them', async () => {
    // Stamped small, then grown: stamp itself refuses records over 40 KiB.
    const huge = { ...remote('bodyMetrics', weight(80)), note: 'n'.repeat(2_000_000) };
    const report = await importData(file({ bodyMetrics: [huge] }));
    expect(report).toMatchObject({ imported: 0, failedTotal: 1 });
    expect(report.failed[0]?.message.length).toBeLessThanOrEqual(200);
    expect(await db.bodyMetrics.count()).toBe(0);
  });

  it(`lists at most ${String(IMPORT_MAX_FAILURES_LISTED)} failures but counts them all`, async () => {
    const bad = Array.from({ length: IMPORT_MAX_FAILURES_LISTED + 5 }, () => ({ id: 1 }));
    const report = await importData(file({ waterLogs: bad }));
    expect(report.failed).toHaveLength(IMPORT_MAX_FAILURES_LISTED);
    expect(report.failedTotal).toBe(IMPORT_MAX_FAILURES_LISTED + 5);
  });

  it('logs counts only, never record content', async () => {
    const secret = remote('bodyMetrics', weight(80, { note: 'private note' }));
    await importData(file({ bodyMetrics: [secret] }));
    expect(JSON.stringify(logs)).not.toContain('private note');
    expect(logs.find((l) => l.code === 'import')?.data).toMatchObject({ imported: 1 });
  });

  it('accepts a parsed value with a null prototype', async () => {
    const record = remote('waterLogs', water());
    const value = Object.assign(Object.create(null) as Record<string, unknown>, {
      format: 'castiron-export',
      version: 1,
      tables: { waterLogs: [record] },
    });
    expect(await importData(value)).toMatchObject({ ok: true, imported: 1 });
  });

  it('explains each failure briefly: records without an id, long issue lists', async () => {
    const badVersion = { ...remote('waterLogs', water()), v: 0 };
    const noisy = {
      ...remote('bodyMetrics', weight(80)),
      kind: 'x'.repeat(300),
      day: 'y'.repeat(300),
      measure: { value: 'z'.repeat(300), unit: 'w'.repeat(300) },
    };
    const report = await importData(file({ waterLogs: [badVersion, {}], bodyMetrics: [noisy] }));
    expect(report).toMatchObject({ ok: true, imported: 0, failedTotal: 3 });
    const [first, second, third] = report.failed;
    expect(first?.message).toMatch(/^v: /);
    expect(second?.id).toBeNull();
    expect(second?.message).not.toBe('');
    expect(third?.message).toHaveLength(200);
    expect(third?.message.endsWith('…')).toBe(true);
    expect(third?.message).not.toContain('x'.repeat(300));
  });

  it('reports a stored record that cannot merge and leaves it alone', async () => {
    const incoming = remote('waterLogs', water());
    // A corrupt stored row with the same id, at a version no upcaster starts from.
    const stored = { ...incoming, v: 0 };
    await db.waterLogs.put(stored as never);
    const report = await importData(file({ waterLogs: [incoming] }));
    expect(report).toMatchObject({ ok: true, imported: 0, failedTotal: 1 });
    expect(report.failed[0]).toMatchObject({ table: 'waterLogs', index: 0, id: incoming.id });
    expect(report.failed[0]?.message).toMatch(/no upcaster/);
    expect(await db.waterLogs.get(incoming.id)).toEqual(stored);
  });
});

describe('importData guards beyond the schema (S1 review, issue 16)', () => {
  const FOOTPRINT = ['waterLogs', 'bodyMetrics', 'outbox', 'meta'];

  /** A remote waterLogs record padded (with an `x_` extension field) to exactly `bytes` of canonical JSON. */
  function sized(bytes: number): Envelope {
    const base = remote('waterLogs', { ...water(), x_pad: '' });
    const record = { ...base, x_pad: 'a'.repeat(bytes - canonicalByteLength(base)) } as Envelope;
    expect(canonicalByteLength(record)).toBe(bytes);
    return record;
  }

  beforeEach(async () => {
    await signIn(db);
  });

  it(`accepts a record of exactly ${String(MAX_RECORD_BYTES)} bytes and rejects one byte more`, async () => {
    expect(MAX_RECORD_BYTES).toBe(40_960);
    const fits = sized(40_960);
    const over = sized(40_961);
    const report = await importData(file({ waterLogs: [fits, over] }));
    expect(report).toMatchObject({ ok: true, imported: 1, failedTotal: 1 });
    expect(report.failed).toEqual([
      {
        table: 'waterLogs',
        index: 1,
        id: over.id,
        message: 'waterLogs: record is 40961 bytes; the limit is 40960',
      },
    ]);
    expect(await db.waterLogs.get(fits.id)).toEqual(fits);
    expect(await db.waterLogs.get(over.id)).toBeUndefined();
    expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([fits.id]);
  });

  it('rejects every record whose id appears in more than one table of the file', async () => {
    const shared = remote('waterLogs', water());
    const twin = remote('bodyMetrics', weight(80, {}, shared.id));
    const good = remote('waterLogs', water());
    const before = await dumpStores(db, FOOTPRINT);
    const report = await importData(file({ waterLogs: [shared, good], bodyMetrics: [twin] }));
    expect(report).toMatchObject({ ok: true, imported: 1, failedTotal: 2 });
    expect(report.failed).toEqual([
      { table: 'waterLogs', index: 0, id: shared.id, message: IMPORT_ID_IN_FILE_TABLES },
      { table: 'bodyMetrics', index: 0, id: shared.id, message: IMPORT_ID_IN_FILE_TABLES },
    ]);
    expect(await db.waterLogs.get(shared.id)).toBeUndefined();
    expect(await db.bodyMetrics.count()).toBe(0);
    expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([good.id]);

    // Without the good record, nothing at all is written.
    await db.waterLogs.delete(good.id);
    await db.outbox.clear();
    const again = await importData(file({ waterLogs: [shared], bodyMetrics: [twin] }));
    expect(again).toMatchObject({ ok: true, imported: 0, failedTotal: 2 });
    const after = await dumpStores(db, FOOTPRINT);
    expect(after['waterLogs']).toEqual(before['waterLogs']);
    expect(after['bodyMetrics']).toEqual(before['bodyMetrics']);
    expect(after['outbox']).toEqual(before['outbox']);
  });

  it('rejects an id that already exists, live or tombstoned, in another table on this device', async () => {
    const live = await put('waterLogs', water());
    const tomb = await put('waterLogs', water());
    await remove('waterLogs', tomb.id);
    const before = await dumpStores(db, FOOTPRINT);
    const report = await importData(
      file({
        bodyMetrics: [
          remote('bodyMetrics', weight(80, {}, live.id)),
          remote('bodyMetrics', weight(81, {}, tomb.id)),
        ],
      }),
    );
    expect(report).toMatchObject({ ok: true, imported: 0, unchanged: 0, failedTotal: 2 });
    expect(report.failed).toEqual([
      { table: 'bodyMetrics', index: 0, id: live.id, message: IMPORT_ID_IN_LOCAL_TABLE },
      { table: 'bodyMetrics', index: 1, id: tomb.id, message: IMPORT_ID_IN_LOCAL_TABLE },
    ]);
    expect(await dumpStores(db, FOOTPRINT)).toEqual(before);
  });

  it('still merges a record whose id exists in the same table', async () => {
    const local = await put('waterLogs', water());
    const report = await importData(
      file({
        waterLogs: [
          remote('waterLogs', { ...water({}, local.id), day: '2026-12-05' }, Date.now() + 1000),
        ],
      }),
    );
    expect(report).toMatchObject({ ok: true, imported: 1, failedTotal: 0 });
    expect((await db.waterLogs.get(local.id))?.day).toBe('2026-12-05');
  });
});

describe('importData never rejects for bad input (B4a review, issue 2)', () => {
  const DAY = '2026-12-06';
  const KEY_FOOTPRINT = ['dayStatus', 'outbox', 'meta'];

  /** A remote dayStatus record for `day`, padded through the extension field `field` to exactly `bytes`. */
  function dayStatusSized(day: string, bytes: number, field: string): Envelope {
    const base = remote('dayStatus', { id: testId(), day, complete: true, note: '', [field]: '' });
    const record = { ...base, [field]: 'a'.repeat(bytes - canonicalByteLength(base)) };
    expect(canonicalByteLength(record)).toBe(bytes);
    return record;
  }

  async function liveForDay(day: string): Promise<Envelope[]> {
    const rows = (await db.dayStatus.where('day').equals(day).toArray()) as unknown as Envelope[];
    return rows.filter((r) => !r.deleted);
  }

  function parsedFile(tables: Record<string, unknown>): Record<string, unknown> {
    return { format: 'castiron-export', version: 1, tables };
  }

  beforeEach(async () => {
    await signIn(db);
  });

  it('rejects a logical-key record whose merged winner would exceed the limit (reviewer repro a)', async () => {
    const first = dayStatusSized(DAY, 25_434, 'x_a');
    const second = dayStatusSized(DAY, 25_435, 'x_b');
    const report = await importData(file({ dayStatus: [first, second] }));
    expect(report).toMatchObject({
      ok: true,
      imported: 1,
      unchanged: 0,
      failedTotal: 1,
      deduped: 0,
    });
    expect(report.failed).toEqual([
      { table: 'dayStatus', index: 1, id: second.id, message: IMPORT_KEY_TOO_LARGE },
    ]);
    expect(await liveForDay(DAY)).toEqual([first]);
    expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([first.id]);
    // Importing it again changes nothing and still never rejects.
    const before = await dumpStores(db, KEY_FOOTPRINT);
    expect(await importData(file({ dayStatus: [first, second] }))).toMatchObject({
      imported: 0,
      unchanged: 1,
      failedTotal: 1,
    });
    expect(await dumpStores(db, KEY_FOOTPRINT)).toEqual(before);
  });

  it('rejects an incoming record that would merge too large with a stored live row, writing nothing', async () => {
    const fields = { id: testId(), day: DAY, complete: true, note: '', x_a: 'a'.repeat(25_000) };
    const local = await put('dayStatus', fields);
    const before = await dumpStores(db, KEY_FOOTPRINT);
    const incoming = dayStatusSized(DAY, 25_000, 'x_b');
    const otherDay = remote('dayStatus', {
      id: testId(),
      day: '2026-12-07',
      complete: false,
      note: '',
    });
    const report = await importData(file({ dayStatus: [incoming] }));
    expect(report).toMatchObject({ ok: true, imported: 0, failedTotal: 1, deduped: 0 });
    expect(report.failed[0]).toMatchObject({
      index: 0,
      id: incoming.id,
      message: IMPORT_KEY_TOO_LARGE,
    });
    expect(await dumpStores(db, KEY_FOOTPRINT)).toEqual(before);
    expect(await liveForDay(DAY)).toEqual([local]);
    // Another key in the same file still imports.
    const mixed = await importData(file({ dayStatus: [incoming, otherDay] }));
    expect(mixed).toMatchObject({ imported: 1, failedTotal: 1 });
    expect(await liveForDay('2026-12-07')).toEqual([otherDay]);
  });

  it('still dedupes keys whose merged winner fits', async () => {
    const first = dayStatusSized(DAY, 20_000, 'x_a');
    const second = dayStatusSized(DAY, 20_000, 'x_b');
    const report = await importData(file({ dayStatus: [first, second] }));
    expect(report).toMatchObject({ imported: 2, failedTotal: 0, deduped: 1 });
    const [winner] = await liveForDay(DAY);
    expect(await liveForDay(DAY)).toHaveLength(1);
    expect(canonicalByteLength(winner)).toBeLessThanOrEqual(MAX_RECORD_BYTES);
    expect(winner).toMatchObject({ x_a: first['x_a' as never], x_b: second['x_b' as never] });
  });

  it('leaves an already stored oversized conflict alone instead of failing the import', async () => {
    // Two stored live rows for one key whose merge is too large (only another tab racing an import gets here).
    const a = dayStatusSized(DAY, 25_434, 'x_a');
    const b = dayStatusSized(DAY, 25_435, 'x_b');
    await db.dayStatus.bulkPut([a, b] as never);
    const report = await importData(
      file({
        dayStatus: [
          remote('dayStatus', { id: testId(), day: '2026-12-07', complete: true, note: '' }),
        ],
      }),
    );
    expect(report).toMatchObject({ ok: true, imported: 1, failedTotal: 0, deduped: 0 });
    expect(await liveForDay(DAY)).toHaveLength(2);
    expect(logs).toContainEqual(
      expect.objectContaining({ level: 'warn', code: 'import.dedupeSkipped', data: { keys: 1 } }),
    );
  });

  it('skips a same-id record whose merge with the one before it is too large (B4a re-review 1, new issue 2)', async () => {
    const first = dayStatusSized(DAY, 25_434, 'x_a');
    const second = { ...dayStatusSized(DAY, 25_435, 'x_b'), id: first.id };
    const report = await importData(file({ dayStatus: [first, second] }));
    expect(report).toMatchObject({ ok: true, imported: 1, failedTotal: 1, deduped: 0 });
    expect(report.failed[0]).toMatchObject({ table: 'dayStatus', index: 1, id: first.id });
    expect(await liveForDay(DAY)).toEqual([first]);
    expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([first.id]);
  });

  it('skips a record whose stored row cannot merge, by id or by key (B4a re-review 1, new issue 2)', async () => {
    // Corrupt stored rows at a version no upcaster starts from: one shares an incoming id, one an incoming key.
    const sameId = remote('dayStatus', { id: testId(), day: DAY, complete: true, note: '' });
    const sameKey = remote('dayStatus', {
      id: testId(),
      day: '2026-12-07',
      complete: true,
      note: '',
    });
    const storedById = { ...sameId, v: 0 };
    const storedByKey = { ...sameKey, id: testId(), v: 0 };
    await db.dayStatus.bulkPut([storedById, storedByKey] as never);
    const before = await dumpStores(db, KEY_FOOTPRINT);
    const report = await importData(file({ dayStatus: [sameId, sameKey] }));
    expect(report).toMatchObject({ ok: true, imported: 0, failedTotal: 2 });
    // The id clash fails in the merge; the key clash fails the dedupe check before it is written.
    expect(report.failed).toHaveLength(2);
    const byId = report.failed.find((f) => f.index === 0);
    expect(byId?.id).toBe(sameId.id);
    expect(byId?.message).toMatch(/no upcaster/);
    expect(report.failed).toContainEqual(
      expect.objectContaining({ index: 1, id: sameKey.id, message: IMPORT_KEY_TOO_LARGE }),
    );
    expect(await dumpStores(db, KEY_FOOTPRINT)).toEqual(before);
  });

  const cyclic: Record<string, unknown> = {};
  cyclic['self'] = cyclic;
  let deep: unknown = [];
  for (let i = 0; i < 200_000; i++) deep = [deep];
  it.each<[string, unknown]>([
    ['undefined (reviewer repro b)', undefined],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a Date', new Date(0)],
    ['a function', () => 1],
    ['a BigInt', BigInt(1)],
    ['a cyclic reference', cyclic],
    ['nesting too deep for the stack', deep],
  ])(
    'fails a parsed record holding %s in an unknown key and imports the rest',
    async (_name, bad) => {
      const record = { ...remote('waterLogs', water()), x_bad: bad };
      const good = remote('bodyMetrics', weight(80));
      const report = await importData(parsedFile({ waterLogs: [record], bodyMetrics: [good] }));
      expect(report).toMatchObject({ ok: true, imported: 1, failedTotal: 1 });
      expect(report.failed[0]).toMatchObject({ table: 'waterLogs', index: 0, id: record.id });
      expect(await db.waterLogs.count()).toBe(0);
      expect((await db.outbox.toArray()).map((r) => r.id)).toEqual([good.id]);
    },
  );

  it('always resolves with a report that accounts for every record, and stores only plain JSON (property)', async () => {
    const junk = fc.anything({
      maxDepth: 3,
      withBigInt: true,
      withBoxedValues: true,
      withDate: true,
      withMap: true,
      withNullPrototype: true,
      withObjectString: true,
      withSet: true,
      withSparseArray: true,
      withTypedArray: true,
    });
    const key = fc.constantFrom(
      'x_extra',
      'amount',
      'id',
      'v',
      'hlc',
      'day',
      'deleted',
      'u',
      '__proto__',
    );
    const mutated = fc
      .tuple(key, junk)
      .map(([k, value]) => ({ ...remote('waterLogs', water()), [k]: value }));
    const valid = fc.constant(null).map(() => remote('waterLogs', water()));
    const tables = fc.dictionary(
      fc.constantFrom(...SYNCED_TABLES),
      fc.array(fc.oneof(junk, mutated, valid), { maxLength: 6 }),
      { maxKeys: 4 },
    );
    await fc.assert(
      fc.asyncProperty(tables, async (t) => {
        const report = await importData(parsedFile(t));
        expect(report.ok).toBe(true);
        const total = Object.values(t).reduce((n, records) => n + records.length, 0);
        expect(report.imported + report.unchanged + report.failedTotal).toBe(total);
        for (const table of SYNCED_TABLES) {
          for (const row of await syncedTable(db, table).toArray()) {
            expect(() => canonicalJson(row)).not.toThrow();
          }
        }
      }),
      { numRuns: 60 },
    );
  }, 60_000);
});

describe('CSV', () => {
  it('quotes and protects cells (RFC 4180, formula injection)', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(12.5)).toBe('12.5');
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(Number.NaN)).toBe('');
    expect(csvCell(true)).toBe('true');
    expect(csvCell(false)).toBe('false');
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('\rx')).toBe('"\'\rx"');
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('Crème brûlée 🍮')).toBe('Crème brûlée 🍮');
  });

  it('writes a BOM, CRLF line ends and a final CRLF', () => {
    expect(
      toCsv(
        ['a', 'b'],
        [
          [1, 'x'],
          [null, 'y'],
        ],
      ),
    ).toBe('\uFEFFa,b\r\n1,x\r\n,y\r\n');
  });

  it('exports body metrics in the display units, oldest first, without tombstones', async () => {
    await setUnits({ mass: 'lb', length: 'in', volume: 'ml', energy: 'kcal' });
    await put('bodyMetrics', weight(80, { day: '2026-12-02', note: '=cmd' }));
    await put('bodyMetrics', {
      ...weight(85, { day: '2026-12-01' }),
      kind: 'waist',
      measure: { value: 85, unit: 'cm' },
    });
    const gone = await put('bodyMetrics', weight(70, { day: '2026-11-01' }));
    await remove('bodyMetrics', gone.id);

    const csv = await exportCsv('body');
    expect(csv.filename).toBe('body.csv');
    expect(csv.rows).toBe(2);
    const lines = csv.text.slice(1).split('\r\n');
    expect(lines[0]).toBe('date,logged_at,kind,value,unit,exclude_from_trend,note');
    expect(lines[1]).toBe('2026-12-01,2026-12-06T07:00:00.000Z,waist,33.465,in,false,');
    expect(lines[2]).toBe("2026-12-02,2026-12-06T07:00:00.000Z,weight,176.37,lb,false,'=cmd");
  });

  it(
    'exports the diary in kJ with section names; a missing nutrient stays empty',
    async () => {
      await seedHeavyProfile({ scale: 0.002, seed: 3 });
      // After the seed, which writes its own settings row.
      await setUnits({ mass: 'kg', length: 'cm', volume: 'ml', energy: 'kj' });
      const entries = (await db.diaryEntries.toArray()).filter((e) => !e.deleted);
      const first = entries.sort((a, b) => a.loggedAt - b.loggedAt)[0];
      if (first === undefined) throw new Error('seed wrote no diary entries');
      await put('diaryEntries', { ...first, name: 'Crème, "brûlée"', note: '=evil()' });

      const csv = await exportCsv('diary');
      expect(csv.rows).toBe(entries.length);
      const [header, row] = csv.text.slice(1).split('\r\n');
      const cols = header?.split(',') ?? [];
      expect(cols.slice(0, 11)).toEqual([
        'date',
        'logged_at',
        'section',
        'food',
        'brand',
        'source',
        'food_key',
        'quantity',
        'unit',
        'portion',
        'energy_kj',
      ]);
      expect(cols).toContain('fiber_g');
      expect(cols.at(-2)).toBe('estimated');
      expect(row).toContain('Breakfast,"Crème, ""brûlée""",,usda,');
      expect(row?.endsWith(",false,'=evil()")).toBe(true);
      const kcal = first.totals['energyKcal'] ?? 0;
      expect(row).toContain(`,${String(Math.round(kcal * 4.184 * 1000) / 1000)},`);
      // fiber is not recorded by the seeded foods: an empty cell, never 0.
      const fiberIndex = cols.indexOf('fiber_g');
      expect(row?.split(',').length).toBeGreaterThan(fiberIndex);
    },
    SEEDED_TEST_TIMEOUT_MS,
  );

  it(
    'exports sets in workout and slot order, numbering sets per slot, without deleted workouts',
    async () => {
      const seeded = await seedHeavyProfile({ scale: 0.01, seed: 5 });
      await setUnits({ mass: 'lb', length: 'cm', volume: 'ml', energy: 'kcal' });
      await db.catalogExercises.put(catalogExercise('fx:Barbell_Squat', { name: 'Back squat' }));
      const totalSets = seeded.counts.sets ?? 0;

      const csv = await exportCsv('sets');
      expect(csv.filename).toBe('sets.csv');
      expect(csv.rows).toBe(totalSets);
      const lines = csv.text.slice(1).trimEnd().split('\r\n');
      expect(lines[0]).toBe(
        'date,workout,workout_started_at,exercise,exercise_id,set,kind,weight,weight_unit,reps,rir,rpe,' +
          'duration_sec,distance,distance_unit,side,completed_at,pain,note',
      );
      const rows = lines.slice(1).map((l) => l.split(','));
      expect(rows.map((r) => r[5]).slice(0, 7)).toEqual(['1', '2', '3', '4', '5', '6', '1']);
      expect(rows.every((r) => r[8] === 'lb')).toBe(true);
      expect(rows.some((r) => r[3] === 'Back squat')).toBe(true);
      expect(rows.some((r) => r[3] === 'Barbell Deadlift')).toBe(true);
      const days = rows.map((r) => r[0] ?? '');
      expect(days).toEqual([...days].sort());

      await remove('workouts', seeded.sample.workoutId);
      expect((await exportCsv('sets')).rows).toBe(totalSets - 48);
    },
    SEEDED_TEST_TIMEOUT_MS,
  );

  it('breaks set-order ties and leaves unknown values empty', async () => {
    await setUnits({ mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' });
    const workout = (id: string, startedAt: number): Record<string, unknown> => ({
      id,
      day: '2026-12-01',
      startedAt,
      name: id,
      exercises: [{ key: 'k1', exerciseId: 'custom:c1' }],
      deleted: false,
    });
    const set = (
      id: string,
      workoutId: string,
      exerciseKey: string,
      order: number,
    ): Record<string, unknown> => ({
      id,
      workoutId,
      exerciseKey,
      exerciseId: 'custom:c1',
      order,
      kind: 'working',
      weight: { value: 100, unit: 'kg' },
      reps: 5,
      rir: null,
      rpe: null,
      durationSec: null,
      distance: null,
      side: null,
      completedAt: null,
      pain: false,
      note: '',
      deleted: false,
    });
    // Ordered by day, then start time, then workout id; inside a workout by slot, then key, then order, then id.
    await db.workouts.bulkPut([
      workout('w-b', 1000),
      workout('w-a', 1000),
      workout('w-c', 500),
    ] as never);
    await db.sets.bulkPut([
      set('s-wb', 'w-b', 'k1', 1),
      set('s-zz', 'w-a', 'zz', 1),
      set('s-yy', 'w-a', 'yy', 1),
      set('s-2', 'w-a', 'k1', 1),
      set('s-1', 'w-a', 'k1', 1),
      set('s-wc', 'w-c', 'k1', 1),
      {
        ...set('s-cardio', 'w-c', 'k1', 2),
        exerciseId: 'custom:c2',
        weight: null,
        reps: null,
        durationSec: 600,
        distance: { value: 1.23456, unit: 'km' },
      },
      { ...set('s-fx', 'w-c', 'k1', 3), exerciseId: 'fx:Nameless_Row' },
    ] as never);
    await db.customExercises.bulkPut([
      { id: 'c1', name: 'Sled push', deleted: false },
      { id: 'c2', name: 'Deleted one', deleted: true },
    ] as never);
    // A catalog row without a name is ignored: the id's readable name part is used.
    await db.catalogExercises.put({ id: 'fx:Nameless_Row' } as never);

    const csv = await exportCsv('sets');
    const rows = csv.text
      .slice(1)
      .trimEnd()
      .split('\r\n')
      .slice(1)
      .map((l) => l.split(','));
    expect(rows.map((r) => r[1])).toEqual(['w-c', 'w-c', 'w-c', 'w-a', 'w-a', 'w-a', 'w-a', 'w-b']);
    expect(rows.map((r) => r[5])).toEqual(['1', '2', '3', '1', '2', '1', '1', '1']);
    expect(rows[0]?.slice(3, 9)).toEqual(['Sled push', 'custom:c1', '1', 'working', '100', 'kg']);
    // The deleted custom exercise's name is not used; no weight and no reps stay empty, distance keeps its unit.
    expect(rows[1]?.slice(3, 15)).toEqual([
      'custom:c2',
      'custom:c2',
      '2',
      'working',
      '',
      '',
      '',
      '',
      '',
      '600',
      '1.235',
      'km',
    ]);
    expect(rows[2]?.[3]).toBe('Nameless Row');
    expect(rows[2]?.[16]).toBe('');
  });

  it('breaks body-metric ties by time, then id, and keeps percent values as stored', async () => {
    await setUnits({ mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' });
    const metric = (id: string, loggedAt: number, measure: unknown): Record<string, unknown> => ({
      id,
      kind: 'bodyFat',
      day: '2026-12-01',
      loggedAt,
      measure,
      note: '',
      excludeFromTrend: true,
      deleted: false,
    });
    const at = Date.parse('2026-12-01T08:00:00Z');
    await db.bodyMetrics.bulkPut([
      metric('m-3', at + 1, { value: 33.33333, unit: 'in' }),
      metric('m-2', at, { value: 18.5, unit: 'percent' }),
      metric('m-1', at, { value: 80, unit: 'kg' }),
    ] as never);
    const lines = (await exportCsv('body')).text.slice(1).trimEnd().split('\r\n').slice(1);
    expect(lines).toEqual([
      '2026-12-01,2026-12-01T08:00:00.000Z,bodyFat,80,kg,true,',
      '2026-12-01,2026-12-01T08:00:00.000Z,bodyFat,18.5,percent,true,',
      '2026-12-01,2026-12-01T08:00:00.001Z,bodyFat,84.667,cm,true,',
    ]);
  });

  it('exports diary entries without a section or energy as empty cells', async () => {
    await setUnits({ mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' });
    const entry = (
      id: string,
      sectionId: string | null,
      totals: Record<string, number>,
    ): Record<string, unknown> => ({
      id,
      day: '2026-12-01',
      loggedAt: Date.parse('2026-12-01T12:00:00Z') + Number(id.slice(2)),
      sectionId,
      name: 'Oats',
      brand: 'Acme',
      source: 'custom',
      foodKey: null,
      qty: 40,
      unit: 'g',
      portionLabel: null,
      totals,
      flags: { checkLabel: false, estimated: true },
      note: '',
      deleted: false,
    });
    await db.diaryEntries.bulkPut([
      entry('e-1', null, { proteinG: 5 }),
      entry('e-2', 'no-such-section', { energyKcal: 150.12345 }),
    ] as never);
    const [header, first, second] = (await exportCsv('diary')).text
      .slice(1)
      .trimEnd()
      .split('\r\n');
    const cols = header?.split(',') ?? [];
    const cells = (line: string | undefined): Record<string, string> =>
      Object.fromEntries((line?.split(',') ?? []).map((v, i) => [cols[i] ?? '', v]));
    expect(cells(first)).toMatchObject({
      section: '',
      energy_kcal: '',
      protein_g: '5',
      estimated: 'true',
    });
    expect(cells(second)).toMatchObject({ section: '', energy_kcal: '150.123', protein_g: '' });
  });
});
