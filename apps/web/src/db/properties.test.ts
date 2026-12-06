/**
 * Property tests for the write path and import/export (B4a §19 #1, #4, #5): random operation sequences keep
 * `meta.clock` monotonic, bump each table version once per write and keep one outbox row per record; export →
 * import reproduces the live records, and importing the same file twice changes nothing.
 */
import fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { compareHlc } from '@castiron/core/sync';
import type { TableName } from '@castiron/core/schema';
import { recordArb } from '@castiron/core/testing';
import { getMeta, getTableVersions } from './meta.ts';
import { exportData, importData, type ExportFile } from './transfer.ts';
import { put, remove, restore } from './write.ts';
import { freshDb, resetDatabase, signIn, testId, water, weight } from './test/helpers.ts';

afterAll(async () => {
  await resetDatabase();
});

type OpKind = 'create' | 'update' | 'remove' | 'restore';
type WriteTable = 'waterLogs' | 'bodyMetrics';
interface Op {
  readonly kind: OpKind;
  readonly table: WriteTable;
  readonly pick: number;
  readonly value: number;
}

const opArb: fc.Arbitrary<Op> = fc.record({
  kind: fc.constantFrom<OpKind>('create', 'update', 'remove', 'restore'),
  table: fc.constantFrom<WriteTable>('waterLogs', 'bodyMetrics'),
  pick: fc.nat(),
  value: fc.integer({ min: 1, max: 2000 }),
});

function fields(table: WriteTable, id: string, value: number) {
  return table === 'waterLogs'
    ? ({ table, record: water({ amount: { value, unit: 'ml' } }, id) } as const)
    : ({ table, record: weight(value / 10, {}, id) } as const);
}

describe('write invariants (property)', () => {
  it('keeps the clock monotonic, one version bump per write and one outbox row per record', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 1, maxLength: 25 }), async (ops) => {
        const db = await freshDb();
        await signIn(db);
        const model = new Map<string, { table: WriteTable; deleted: boolean; writes: number }>();
        const versions: Record<string, number> = {};
        let clock = (await getMeta(db, 'clock')) as string;

        for (const op of ops) {
          const candidates = [...model.entries()].filter(
            ([, r]) =>
              r.table === op.table &&
              (op.kind === 'remove' || op.kind === 'update' ? !r.deleted : r.deleted),
          );
          const target = candidates[op.pick % Math.max(1, candidates.length)];
          let id: string;
          if (op.kind === 'create' || target === undefined) {
            if (op.kind === 'remove' || op.kind === 'restore') continue;
            id = testId();
            const { record } = fields(op.table, id, op.value);
            await (op.table === 'waterLogs'
              ? put('waterLogs', record as ReturnType<typeof water>, db)
              : put('bodyMetrics', record as ReturnType<typeof weight>, db));
            model.set(id, { table: op.table, deleted: false, writes: 1 });
          } else {
            const [targetId, state] = target;
            id = targetId;
            if (op.kind === 'update') {
              const { record } = fields(op.table, id, op.value);
              await (op.table === 'waterLogs'
                ? put('waterLogs', record as ReturnType<typeof water>, db)
                : put('bodyMetrics', record as ReturnType<typeof weight>, db));
            } else if (op.kind === 'remove') {
              await remove(op.table, id, db);
              state.deleted = true;
            } else {
              await restore(op.table, id, db);
              state.deleted = false;
            }
            state.writes += 1;
          }
          versions[op.table] = (versions[op.table] ?? 0) + 1;

          const next = (await getMeta(db, 'clock')) as string;
          expect(compareHlc(next, clock)).toBeGreaterThan(0);
          clock = next;
          const stored = (await db.table(op.table).get(id)) as { hlc: string; deleted: boolean };
          expect(stored.hlc).toBe(next);
          expect(stored.deleted).toBe(model.get(id)?.deleted);
        }

        const tableVersions = await getTableVersions(db);
        for (const table of ['waterLogs', 'bodyMetrics'] as const) {
          expect(tableVersions[table] ?? 0).toBe(versions[table] ?? 0);
        }
        const outbox = await db.outbox.toArray();
        expect(outbox).toHaveLength(model.size);
        for (const row of outbox) {
          const state = model.get(row.id);
          expect(row.table).toBe(state?.table);
          expect(row.rev).toBe(state?.writes);
        }
      }),
      { numRuns: 15 },
    );
  });
});

/** Tables without a logical key, so the dedupe step never removes a generated record. */
const ROUND_TRIP_TABLES = [
  'waterLogs',
  'bodyMetrics',
  'sets',
  'workouts',
  'customFoods',
  'checkIns',
  'programs',
] as const;

const fileArb = fc
  .tuple(
    ...ROUND_TRIP_TABLES.map((table) =>
      fc.uniqueArray(recordArb(table, { deleted: false }), { maxLength: 4, selector: (r) => r.id }),
    ),
  )
  .map((lists) => {
    const tables: Partial<Record<TableName, unknown[]>> = {};
    ROUND_TRIP_TABLES.forEach((table, i) => {
      tables[table] = lists[i] ?? [];
    });
    return {
      format: 'castiron-export',
      version: 1,
      exportedAt: '2026-12-06T00:00:00.000Z',
      app: { version: '0' },
      tables,
    };
  });

function sortedTables(file: ExportFile): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const [table, rows] of Object.entries(file.tables)) {
    out[table] = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  return out;
}

describe('export and import (property)', () => {
  it('reproduces the live records in an empty database, and a second import changes nothing', async () => {
    await fc.assert(
      fc.asyncProperty(fileArb, async (file) => {
        let db = await freshDb();
        const first = await importData(JSON.stringify(file), db);
        expect(first.ok).toBe(true);
        expect(first.failedTotal).toBe(0);
        const exported = JSON.parse(
          (await exportData({ appVersion: '0', now: 0 }, db)).text,
        ) as ExportFile;
        for (const table of ROUND_TRIP_TABLES) {
          const ids = (file.tables[table] as { id: string }[]).map((r) => r.id).sort();
          expect(exported.tables[table].map((r) => r.id).sort()).toEqual(ids);
        }

        const before = { clock: await getMeta(db, 'clock'), versions: await getTableVersions(db) };
        const again = await importData(JSON.stringify(exported), db);
        expect(again.imported).toBe(0);
        expect({ clock: await getMeta(db, 'clock'), versions: await getTableVersions(db) }).toEqual(
          before,
        );

        db = await freshDb();
        await importData(JSON.stringify(exported), db);
        const reexported = JSON.parse(
          (await exportData({ appVersion: '0', now: 0 }, db)).text,
        ) as ExportFile;
        expect(sortedTables(reexported)).toEqual(sortedTables(exported));
      }),
      { numRuns: 10 },
    );
  }, 30_000);
});
