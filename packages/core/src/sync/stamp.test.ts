import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  MAX_RECORD_BYTES,
  parseRecord,
  SINGLETON_TABLES,
  TABLE_NAMES,
  unitsOf,
  type Envelope,
  type WaterLog,
} from '../schema/index.ts';
import { epochMsArb, fieldsArb, hlcArb, nodeIdArb, recordArb } from '../testing/arbitraries.ts';
import { canonicalByteLength, canonicalJson, CanonicalJsonError } from './canonical.ts';
import { compareHlc, HlcError, parseHlc, succ } from './hlc.ts';
import { merge } from './merge.ts';
import { RecordTooLargeError, stamp, StampError, type StampInput } from './stamp.ts';

const ID = '3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f';
const NODE_A = '000000000000000a';
const NODE_B = '000000000000000b';
const BASE_MS = 1_765_000_000_000;
const h = (ms: number, counter = 0, node = NODE_A): string =>
  `${String(BASE_MS + ms).padStart(13, '0')}-${counter.toString(16).padStart(4, '0')}-${node}`;

function water(fieldHlc: Record<string, string>, fields: Record<string, unknown> = {}): WaterLog {
  const hlc = Object.values(fieldHlc).sort().at(-1) ?? h(0);
  return {
    id: ID,
    v: 1,
    deleted: false,
    day: '2026-12-06',
    loggedAt: 1,
    amount: { value: 250, unit: 'ml' },
    ...fields,
    fieldHlc,
    hlc,
    updatedAt: BASE_MS,
  };
}

const LIVE = water({ deleted: h(1), 'g:placement': h(1), amount: h(1) });
const put = (record: Envelope, changes: Record<string, unknown> = {}): StampInput<'waterLogs'> =>
  ({ ...record, ...changes, deleted: false }) as unknown as StampInput<'waterLogs'>;

describe('stamp on generated records of every table', () => {
  for (const table of TABLE_NAMES) {
    it(`${table}: a create stamps every unit with one tick, and the result parses`, () => {
      fc.assert(
        fc.property(
          fieldsArb(table),
          hlcArb,
          nodeIdArb,
          epochMsArb,
          (fields, clock, nodeId, now) => {
            const id = (SINGLETON_TABLES as Partial<Record<string, string>>)[table] ?? ID;
            const next = { ...fields, id } as StampInput;
            const { record, clock: t } = stamp(table, null, next, clock, nodeId, now);
            expect(compareHlc(t, clock)).toBeGreaterThan(0);
            expect(parseHlc(t).nodeId).toBe(nodeId);
            expect(record.hlc).toBe(t);
            expect(record.v).toBe(1);
            expect(record.updatedAt).toBe(now);
            expect(record.deleted).toBe(false);
            expect(Object.keys(record.fieldHlc).sort()).toEqual(
              [...unitsOf(table, record).keys()].sort(),
            );
            for (const hlc of Object.values(record.fieldHlc)) expect(hlc).toBe(t);
            const parsed = parseRecord(table, record);
            if (!parsed.ok) throw parsed.error;
          },
        ),
        { numRuns: 30 },
      );
    });

    it(`${table}: re-putting the same record stamps only deleted`, () => {
      fc.assert(
        fc.property(
          recordArb(table, { deleted: false }),
          hlcArb,
          nodeIdArb,
          epochMsArb,
          (prev, clock, nodeId, now) => {
            // Give every unit an HLC, so none counts as changed for lacking one.
            const { record: full } = stamp(
              table,
              null,
              { ...prev, deleted: false },
              clock,
              nodeId,
              now,
            );
            const { record } = stamp(table, full, { ...full, deleted: false }, clock, nodeId, now);
            const { deleted: before, ...restBefore } = full.fieldHlc;
            const { deleted: after, ...restAfter } = record.fieldHlc;
            expect(restAfter).toEqual(restBefore);
            expect(compareHlc(after ?? '', before ?? '')).toBeGreaterThan(0);
          },
        ),
        { numRuns: 20 },
      );
    });
  }
});

describe('stamp', () => {
  it('stamps only the units whose value changed, and the whole group of a changed field', () => {
    const { record, clock } = stamp(
      'waterLogs',
      LIVE,
      put(LIVE, { loggedAt: 2 }),
      h(5),
      NODE_B,
      BASE_MS,
    );
    expect(clock).toBe(h(5, 1, NODE_B));
    expect(record.fieldHlc).toEqual({ deleted: clock, 'g:placement': clock, amount: h(1) });
    expect(record.hlc).toBe(clock);
    expect(record.loggedAt).toBe(2);
    expect(record.day).toBe('2026-12-06');
  });

  it('stamps a unit the previous record has no HLC for', () => {
    const prev = water({ deleted: h(1), amount: h(1) });
    const { record, clock } = stamp('waterLogs', prev, put(prev), h(2), NODE_A, BASE_MS);
    expect(record.fieldHlc).toEqual({ deleted: clock, 'g:placement': clock, amount: h(1) });
  });

  it('gives a change to a future-dated unit the causal stamp, which wins the merge', () => {
    const DAY = 86_400_000;
    const future = h(30 * DAY, 7, NODE_B);
    const prev = water({ deleted: h(1), 'g:placement': h(1), amount: future });
    const changed = put(prev, { amount: { value: 1, unit: 'floz' } });
    const { record, clock } = stamp('waterLogs', prev, changed, h(10), NODE_A, BASE_MS + 10);
    expect(clock).toBe(h(10, 1));
    expect(record.fieldHlc['amount']).toBe(succ(future, NODE_A));
    expect(compareHlc(record.fieldHlc['amount'] ?? '', future)).toBeGreaterThan(0);
    expect(record.hlc).toBe(record.fieldHlc['amount']);
    expect(merge('waterLogs', prev, record).amount).toEqual({ value: 1, unit: 'floz' });
    expect(merge('waterLogs', record, prev).amount).toEqual({ value: 1, unit: 'floz' });
  });

  it('ignores envelope keys in the write', () => {
    const next = {
      ...put(LIVE, { amount: { value: 3, unit: 'ml' } }),
      v: 9,
      hlc: 'junk',
      fieldHlc: {},
    };
    const { record, clock } = stamp(
      'waterLogs',
      LIVE,
      next as StampInput<'waterLogs'>,
      h(2),
      NODE_A,
      5,
    );
    expect(record.v).toBe(1);
    expect(record.hlc).toBe(clock);
    expect(record.fieldHlc['g:placement']).toBe(h(1));
  });

  it('deletes: keeps the fields and stamps only deleted', () => {
    const { record, clock } = stamp('waterLogs', LIVE, { id: ID, deleted: true }, h(3), NODE_A, 7);
    expect(record.deleted).toBe(true);
    expect(record.fieldHlc).toEqual({ ...LIVE.fieldHlc, deleted: clock });
    expect(record.amount).toEqual(LIVE.amount);
    expect(record.day).toBe(LIVE.day);
    const parsed = parseRecord('waterLogs', record);
    if (!parsed.ok) throw parsed.error;
  });

  it('restores (undo of a delete) with a put that changes no field', () => {
    const deleted = stamp('waterLogs', LIVE, { id: ID, deleted: true }, h(3), NODE_A, 7);
    const tombstone = deleted.record;
    const { record, clock } = stamp(
      'waterLogs',
      tombstone,
      put(tombstone),
      deleted.clock,
      NODE_A,
      8,
    );
    expect(record.deleted).toBe(false);
    expect(record.fieldHlc).toEqual({ ...LIVE.fieldHlc, deleted: clock });
    expect(merge('waterLogs', tombstone, record).deleted).toBe(false);
  });

  it('resurrects: an edit made after a delete on another device wins; an older one loses', () => {
    const tombstone = stamp('waterLogs', LIVE, { id: ID, deleted: true }, h(5), NODE_A, 7).record;
    const change = put(LIVE, { amount: { value: 9, unit: 'ml' } });
    const later = stamp('waterLogs', LIVE, change, h(6), NODE_B, 8).record;
    const resurrected = merge('waterLogs', tombstone, later);
    expect(resurrected.deleted).toBe(false);
    expect(resurrected.amount).toEqual({ value: 9, unit: 'ml' });
    const earlier = stamp('waterLogs', LIVE, change, h(2), NODE_B, 8).record;
    const stillDeleted = merge('waterLogs', earlier, tombstone);
    expect(stillDeleted.deleted).toBe(true);
    // The edit itself is kept on the tombstone, so a later restore shows it.
    expect(stillDeleted.amount).toEqual({ value: 9, unit: 'ml' });
  });

  it("keeps the previous record's unknown fields, and stamps them when the write changes them", () => {
    const prev = water({ ...LIVE.fieldHlc, x_mood: h(1) }, { x_mood: 3 });
    const kept = stamp('waterLogs', prev, put(LIVE), h(2), NODE_A, 5).record;
    expect(kept['x_mood']).toBe(3);
    expect(kept.fieldHlc['x_mood']).toBe(h(1));
    const { record, clock } = stamp('waterLogs', prev, put(prev, { x_mood: 4 }), h(2), NODE_A, 5);
    expect(record['x_mood']).toBe(4);
    expect(record.fieldHlc['x_mood']).toBe(clock);
  });

  it('keeps updatedAt from going backwards when the wall clock does', () => {
    const prev = { ...LIVE, updatedAt: 2_000 };
    expect(stamp('waterLogs', prev, put(prev), h(1), NODE_A, 1_000).record.updatedAt).toBe(2_000);
    expect(stamp('waterLogs', prev, put(prev), h(1), NODE_A, 3_000).record.updatedAt).toBe(3_000);
  });

  it('keeps the clock monotonic when now is behind the clock', () => {
    const { clock } = stamp('waterLogs', LIVE, put(LIVE), h(50, 3), NODE_A, BASE_MS);
    expect(clock).toBe(h(50, 4));
  });

  it('rejects a write for another record', () => {
    const next = { ...put(LIVE), id: '00000000-0000-4000-8000-0000000000ff' };
    expect(() => stamp('waterLogs', LIVE, next, h(1), NODE_A, 1)).toThrow(
      expect.objectContaining({ name: 'StampError', reason: 'idMismatch', table: 'waterLogs' }),
    );
  });

  it('rejects a delete with nothing to delete', () => {
    expect(() => stamp('waterLogs', null, { id: ID, deleted: true }, h(1), NODE_A, 1)).toThrow(
      expect.objectContaining({ reason: 'deleteWithoutRecord' }),
    );
  });

  it("rejects an edit of a newer client's record", () => {
    const newer = { ...LIVE, v: 2 };
    expect(() => stamp('waterLogs', newer, put(newer), h(1), NODE_A, 1)).toThrow(StampError);
    expect(() => stamp('waterLogs', newer, put(newer), h(1), NODE_A, 1)).toThrow(
      /newer app version/,
    );
  });

  it('rejects a bad node id, clock or now, and non-JSON values', () => {
    expect(() => stamp('waterLogs', null, put(LIVE), h(1), 'not-a-node', 1)).toThrow(HlcError);
    expect(() => stamp('waterLogs', null, put(LIVE), 'junk', NODE_A, 1)).toThrow(HlcError);
    expect(() => stamp('waterLogs', null, put(LIVE), h(1), NODE_A, Number.NaN)).toThrow(HlcError);
    const bad = put(LIVE, { amount: { value: Number.POSITIVE_INFINITY, unit: 'ml' } });
    expect(() => stamp('waterLogs', LIVE, bad, h(1), NODE_A, 1)).toThrow(CanonicalJsonError);
  });

  describe('size limit', () => {
    const sized = (padLength: number): StampInput<'waterLogs'> =>
      put(LIVE, { x_pad: 'a'.repeat(padLength) });
    const base = canonicalByteLength(stamp('waterLogs', null, sized(0), h(1), NODE_A, 1).record);
    const exact = MAX_RECORD_BYTES - base;

    it('accepts a record of exactly MAX_RECORD_BYTES', () => {
      expect(MAX_RECORD_BYTES).toBe(40_960);
      const { record } = stamp('waterLogs', null, sized(exact), h(1), NODE_A, 1);
      expect(canonicalByteLength(record)).toBe(MAX_RECORD_BYTES);
    });

    it('rejects a record one byte over, with the table and the size', () => {
      let error: unknown;
      try {
        stamp('waterLogs', null, sized(exact + 1), h(1), NODE_A, 1);
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(RecordTooLargeError);
      expect(error).toMatchObject({ table: 'waterLogs', bytes: 40_961, limit: 40_960 });
      expect(String(error)).toMatch(/waterLogs: record is 40961 bytes; the limit is 40960/);
    });

    it('counts UTF-8 bytes, not UTF-16 units', () => {
      // 'é' is 2 bytes in UTF-8 but one UTF-16 unit.
      const pad = 'é'.repeat(Math.floor(exact / 2)) + 'a'.repeat(exact % 2);
      const fits = stamp('waterLogs', null, put(LIVE, { x_pad: pad }), h(1), NODE_A, 1).record;
      expect(canonicalByteLength(fits)).toBe(MAX_RECORD_BYTES);
      expect(canonicalJson(fits).length).toBeLessThan(MAX_RECORD_BYTES);
      expect(() =>
        stamp('waterLogs', null, put(LIVE, { x_pad: `${pad}é` }), h(1), NODE_A, 1),
      ).toThrow(expect.objectContaining({ bytes: MAX_RECORD_BYTES + 2 }));
    });
  });
});
