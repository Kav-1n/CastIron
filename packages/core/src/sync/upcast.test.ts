import { describe, expect, it } from 'vitest';
import { TABLE_NAMES, type Envelope } from '../schema/index.ts';
import { merge } from './merge.ts';
import { renameField, upcast, UPCASTERS, UpcastError, type UpcasterChain } from './upcast.ts';

const ID = '3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f';
const h = (ms: number): string => `${String(1_765_000_000_000 + ms)}-0000-000000000000000a`;

function waterV1(fieldHlc: Record<string, string>, fields: Record<string, unknown> = {}): Envelope {
  return {
    id: ID,
    v: 1,
    deleted: false,
    day: '2026-12-06',
    loggedAt: 1,
    amount: { value: 250, unit: 'ml' },
    ...fields,
    fieldHlc,
    hlc: Object.values(fieldHlc).sort().at(-1) ?? h(0),
    updatedAt: 42,
  };
}

/** Test-only fixture: waterLogs v1 → v2 renames `amount` to `volume`. */
const RENAME_AMOUNT: UpcasterChain = [
  { from: 1, up: (record) => renameField(record, 'amount', 'volume') },
];
const V2 = { chain: RENAME_AMOUNT, targetVersion: 2 } as const;

describe('upcast', () => {
  it('ships an empty chain for every table in version 1', () => {
    for (const table of TABLE_NAMES) expect(UPCASTERS[table]).toEqual([]);
    expect(Object.isFrozen(UPCASTERS)).toBe(true);
  });

  it('returns a record at the current version as is', () => {
    const record = waterV1({ deleted: h(1), amount: h(1) });
    expect(upcast('waterLogs', record)).toBe(record);
  });

  it('returns a newer-version record as is, to merge raw', () => {
    const record = { ...waterV1({ deleted: h(1) }), v: 3 };
    expect(upcast('waterLogs', record, V2)).toBe(record);
  });

  it('moves a field and its fieldHlc key together, without stamping', () => {
    const record = waterV1({ deleted: h(1), 'g:placement': h(2), amount: h(3) });
    const before = structuredCloneJson(record);
    const up = upcast('waterLogs', record, V2);
    expect(up.v).toBe(2);
    expect(up['volume']).toEqual({ value: 250, unit: 'ml' });
    expect(Object.hasOwn(up, 'amount')).toBe(false);
    expect(up.fieldHlc).toEqual({ deleted: h(1), 'g:placement': h(2), volume: h(3) });
    expect(up.hlc).toBe(h(3));
    expect(up).toMatchObject({ id: ID, deleted: false, updatedAt: 42, day: '2026-12-06' });
    // The input is never changed.
    expect(record).toEqual(before);
  });

  it('keeps id, deleted and updatedAt even when a step tries to change them', () => {
    const chain: UpcasterChain = [
      { from: 1, up: (record) => ({ ...record, id: 'other', deleted: true, updatedAt: 0, v: 9 }) },
    ];
    const up = upcast('waterLogs', waterV1({ deleted: h(1) }), { chain, targetVersion: 2 });
    expect(up).toMatchObject({ id: ID, deleted: false, updatedAt: 42, v: 2 });
  });

  it('recomputes hlc from what is left, falling back to the old hlc when nothing is', () => {
    const dropAmount: UpcasterChain = [
      {
        from: 1,
        up: (record) => ({ ...record, fieldHlc: { deleted: record.fieldHlc['deleted'] ?? '' } }),
      },
    ];
    const record = waterV1({ deleted: h(1), amount: h(5) });
    expect(upcast('waterLogs', record, { chain: dropAmount, targetVersion: 2 }).hlc).toBe(h(1));
    const dropAll: UpcasterChain = [{ from: 1, up: (r) => ({ ...r, fieldHlc: {} }) }];
    expect(upcast('waterLogs', record, { chain: dropAll, targetVersion: 2 }).hlc).toBe(h(5));
  });

  it('runs the steps in order across several versions', () => {
    const chain: UpcasterChain = [
      { from: 2, up: (record) => renameField(record, 'volume', 'drink') },
      ...RENAME_AMOUNT,
    ];
    const up = upcast('waterLogs', waterV1({ deleted: h(1), amount: h(3) }), {
      chain,
      targetVersion: 3,
    });
    expect(up.v).toBe(3);
    expect(up['drink']).toEqual({ value: 250, unit: 'ml' });
    expect(up.fieldHlc).toEqual({ deleted: h(1), drink: h(3) });
  });

  it('throws UpcastError when a step is missing', () => {
    const record = waterV1({ deleted: h(1) });
    expect(() => upcast('waterLogs', record, { chain: [], targetVersion: 2 })).toThrow(UpcastError);
    expect(() => upcast('waterLogs', record, { chain: [], targetVersion: 2 })).toThrow(
      expect.objectContaining({
        table: 'waterLogs',
        from: 1,
        message: 'waterLogs: no upcaster from version 1',
      }),
    );
  });

  it('lets merge compare an old and a new record by the original write times', () => {
    const old = waterV1({ deleted: h(1), amount: h(9) }, { amount: { value: 1, unit: 'ml' } });
    const newer: Envelope = {
      ...waterV1({ deleted: h(2), volume: h(4) }),
      v: 2,
      volume: { value: 2, unit: 'ml' },
    };
    delete (newer as Record<string, unknown>)['amount'];
    const m = merge('waterLogs', old, newer, V2);
    expect(m.v).toBe(2);
    // The old write is later (h(9) > h(4)), and its HLC moved with the rename, so it wins.
    expect(m['volume']).toEqual({ value: 1, unit: 'ml' });
    expect(m.fieldHlc).toEqual({ deleted: h(2), volume: h(9) });
    expect(Object.hasOwn(m, 'amount')).toBe(false);
  });
});

describe('renameField', () => {
  it('is a no-op when the field and its HLC are absent', () => {
    const record = waterV1({ deleted: h(1) });
    const before = structuredCloneJson(record);
    expect(renameField(record, 'x_missing', 'x_new')).toEqual(before);
  });

  it('moves a value without an HLC, and an HLC without a value', () => {
    const valueOnly = renameField(waterV1({ deleted: h(1) }), 'amount', 'volume');
    expect(valueOnly['volume']).toEqual({ value: 250, unit: 'ml' });
    expect(valueOnly.fieldHlc).toEqual({ deleted: h(1) });
    const hlcOnly = renameField(waterV1({ deleted: h(1), x_gone: h(2) }), 'x_gone', 'x_moved');
    expect(hlcOnly.fieldHlc).toEqual({ deleted: h(1), x_moved: h(2) });
  });
});

function structuredCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
