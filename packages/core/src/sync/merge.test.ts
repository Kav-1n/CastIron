import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseRecord, TABLE_NAMES, type Envelope, type WaterLog } from '../schema/index.ts';
import {
  epochMsArb,
  fieldsArb,
  nearHlcArb,
  nodeIdArb,
  recordArb,
  sameIdRecordsArb,
  unknownFieldsArb,
} from '../testing/arbitraries.ts';
import { canonicalJson } from './canonical.ts';
import { merge, MergeIdMismatchError } from './merge.ts';
import { stamp } from './stamp.ts';

const c = canonicalJson;
const ID = '3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f';
const NODE_A = '000000000000000a';
const NODE_B = '000000000000000b';
const h = (ms: number, counter = 0, node = NODE_A): string =>
  `${String(1_765_000_000_000 + ms).padStart(13, '0')}-${counter.toString(16).padStart(4, '0')}-${node}`;

function water(fieldHlc: Record<string, string>, fields: Record<string, unknown>): Envelope {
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
    updatedAt: 10,
  };
}

describe('merge laws on generated records of every table', () => {
  for (const table of TABLE_NAMES) {
    describe(table, () => {
      it('is commutative, associative and idempotent', () => {
        fc.assert(
          fc.property(sameIdRecordsArb(table, 3), ([a, b, x]) => {
            expect(c(merge(table, a, b))).toBe(c(merge(table, b, a)));
            expect(c(merge(table, merge(table, a, b), x))).toBe(
              c(merge(table, a, merge(table, b, x))),
            );
            expect(c(merge(table, a, a))).toBe(c(a));
          }),
          { numRuns: 40 },
        );
      });

      it('merge(a, stamp(a, …)) = stamp(a, …), for puts and deletes, and the result parses', () => {
        fc.assert(
          fc.property(
            recordArb(table),
            fc.option(fieldsArb(table), { nil: null }),
            unknownFieldsArb,
            nearHlcArb,
            nodeIdArb,
            epochMsArb,
            (a, nextFields, extra, clock, nodeId, now) => {
              const next =
                nextFields === null
                  ? { id: a.id, deleted: true as const }
                  : { ...nextFields, ...extra, id: a.id };
              const { record } = stamp(table, a, next, clock, nodeId, now);
              expect(c(merge(table, a, record))).toBe(c(record));
              expect(c(merge(table, record, a))).toBe(c(record));
              const parsed = parseRecord(table, record);
              if (!parsed.ok) throw parsed.error;
            },
          ),
          { numRuns: 40 },
        );
      });

      it('keeps every unit HLC at the max of both sides', () => {
        fc.assert(
          fc.property(sameIdRecordsArb(table, 2), ([a, b]) => {
            const m = merge(table, a, b);
            for (const [unit, hlc] of Object.entries(m.fieldHlc)) {
              const sides = [a.fieldHlc[unit], b.fieldHlc[unit]].filter(
                (x): x is string => x !== undefined,
              );
              expect(hlc).toBe(sides.sort().at(-1));
            }
            expect(m.hlc).toBe([a.hlc, b.hlc].sort().at(-1));
            expect(m.updatedAt).toBe(Math.max(a.updatedAt, b.updatedAt));
            const parsed = parseRecord(table, m);
            if (!parsed.ok) throw parsed.error;
          }),
          { numRuns: 40 },
        );
      });
    });
  }
});

describe('merge', () => {
  it('takes each unit from the side with the larger HLC', () => {
    const a = water(
      { deleted: h(1), placement: h(5), amount: h(1) },
      { day: '2026-12-07', loggedAt: 7, amount: { value: 1, unit: 'ml' } },
    );
    const b = water(
      { deleted: h(2), placement: h(1), amount: h(6) },
      { day: '2026-12-05', loggedAt: 5, amount: { value: 2, unit: 'floz' } },
    );
    const m = merge('waterLogs', a, b);
    // The placement group moves whole: day and loggedAt both come from a.
    expect(m).toMatchObject({ day: '2026-12-07', loggedAt: 7, amount: { value: 2, unit: 'floz' } });
    expect(m.fieldHlc).toEqual({ deleted: h(2), placement: h(5), amount: h(6) });
    expect(m.hlc).toBe(h(6));
  });

  it('breaks an HLC tie with the larger canonical JSON, in either order', () => {
    const a = water({ deleted: h(1), amount: h(3) }, { amount: { value: 9, unit: 'ml' } });
    const b = water({ deleted: h(1), amount: h(3) }, { amount: { value: 10, unit: 'ml' } });
    // '{"unit":"ml","value":9}' > '{"unit":"ml","value":10}' as strings.
    expect(merge('waterLogs', a, b)['amount']).toEqual({ value: 9, unit: 'ml' });
    expect(merge('waterLogs', b, a)['amount']).toEqual({ value: 9, unit: 'ml' });
  });

  it('treats a missing HLC as lowest, and an absent value as lowest on a tie', () => {
    const a = water({ deleted: h(1) }, { x_note: 'a' });
    const b = water({ deleted: h(1), x_note: h(0) }, { x_note: 'b' });
    expect(merge('waterLogs', a, b)['x_note']).toBe('b');
    expect(merge('waterLogs', b, a)['x_note']).toBe('b');
    // Neither side has an HLC for placement: the larger value wins.
    const p = water({ deleted: h(1) }, { loggedAt: 2 });
    const q = water({ deleted: h(1) }, { loggedAt: 3 });
    expect(merge('waterLogs', p, q)['loggedAt']).toBe(3);
    expect(merge('waterLogs', p, q).fieldHlc).toEqual({ deleted: h(1) });
    // A unit with an HLC but no value on the winning side is removed.
    const gone = water({ deleted: h(1), x_old: h(5) }, {});
    const kept = water({ deleted: h(1), x_old: h(4) }, { x_old: 1 });
    expect(Object.hasOwn(merge('waterLogs', gone, kept), 'x_old')).toBe(false);
  });

  it('keeps unknown fields from a newer client', () => {
    const a = water({ deleted: h(1), x_mood: h(2) }, { x_mood: { level: 3 } });
    const b = water({ deleted: h(3), amount: h(3) }, { amount: { value: 5, unit: 'ml' } });
    const m = merge('waterLogs', a, b);
    expect(m['x_mood']).toEqual({ level: 3 });
    expect(m.fieldHlc['x_mood']).toBe(h(2));
    expect(m['amount']).toEqual({ value: 5, unit: 'ml' });
  });

  it('copies an own __proto__ field as data', () => {
    const a = water({ deleted: h(1), ['__proto__']: h(2) }, {});
    Object.defineProperty(a, '__proto__', { value: 'x', enumerable: true });
    const m = merge('waterLogs', a, water({ deleted: h(1) }, {}));
    expect(Object.getPrototypeOf(m)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(m, '__proto__')?.value).toBe('x');
  });

  it('ignores fieldHlc keys that name envelope fields other than deleted', () => {
    const a = water({ deleted: h(1), id: h(9), hlc: h(9) }, {});
    const m = merge('waterLogs', a, water({ deleted: h(0) }, {}));
    expect(m.id).toBe(ID);
    expect(m.fieldHlc).toEqual({ deleted: h(1) });
  });

  it('lets a newer delete win and a newer edit resurrect', () => {
    const live = water({ deleted: h(1), amount: h(1) }, {});
    const tombstone = water({ deleted: h(2), amount: h(1) }, { deleted: true });
    expect(merge('waterLogs', live, tombstone).deleted).toBe(true);
    const edited = water({ deleted: h(3), amount: h(3) }, { amount: { value: 1, unit: 'ml' } });
    const m = merge('waterLogs', tombstone, edited);
    expect(m.deleted).toBe(false);
    expect(m['amount']).toEqual({ value: 1, unit: 'ml' });
  });

  it('takes the max of v, and merges a newer-version record raw', () => {
    const old = water({ deleted: h(1), amount: h(1) }, {});
    const newer: Envelope = {
      ...water({ deleted: h(2), volume: h(2) }, { volume: 300 }),
      v: 2,
    };
    const m = merge('waterLogs', old, newer);
    expect(m.v).toBe(2);
    expect(m['volume']).toBe(300);
    expect(m['amount']).toEqual({ value: 250, unit: 'ml' });
    expect(c(merge('waterLogs', newer, old))).toBe(c(m));
  });

  it('throws when the ids differ', () => {
    const a = water({ deleted: h(1) }, {});
    const b = { ...a, id: '00000000-0000-4000-8000-0000000000ff' };
    expect(() => merge('waterLogs', a, b)).toThrow(MergeIdMismatchError);
    expect(() => merge('waterLogs', a, b)).toThrow(/waterLogs: can't merge record/);
  });

  it('converges when concurrent edits from two devices are merged in any order', () => {
    const base = water({ deleted: h(1), placement: h(1), amount: h(1) }, {}) as WaterLog;
    const onA = stamp('waterLogs', base, { ...base, loggedAt: 99 }, h(2), NODE_A, 1).record;
    const onB = stamp(
      'waterLogs',
      base,
      { ...base, amount: { value: 1, unit: 'floz' } },
      h(2),
      NODE_B,
      1,
    ).record;
    const ab = merge('waterLogs', onA, onB);
    expect(c(ab)).toBe(c(merge('waterLogs', onB, onA)));
    expect(ab).toMatchObject({ loggedAt: 99, amount: { value: 1, unit: 'floz' } });
  });
});
