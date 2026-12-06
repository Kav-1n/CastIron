import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseRecord, type Envelope } from '../schema/index.ts';
import { fieldsArb, recordArb } from '../testing/arbitraries.ts';
import { canonicalJson } from './canonical.ts';
import { dedupeLogicalKeys } from './logical-keys.ts';
import { merge } from './merge.ts';
import { renameField, type UpcastOptions } from './upcast.ts';

const h = (ms: number, counter = 0): string =>
  `${String(1_765_000_000_000 + ms)}-${counter.toString(16).padStart(4, '0')}-000000000000000a`;
const id = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

function day(n: number, d: string, hlc: string, fields: Record<string, unknown> = {}): Envelope {
  return {
    id: id(n),
    v: 1,
    deleted: false,
    day: d,
    complete: null,
    note: '',
    ...fields,
    fieldHlc: { deleted: hlc, day: hlc, complete: hlc, note: hlc },
    hlc,
    updatedAt: 1,
  };
}

/** Records of `table` whose logical key comes from a pool of two values, so groups are common. */
function keyedRecordsArb(
  table: 'dayStatus' | 'exercisePrefs',
  key: string,
  pool: readonly string[],
) {
  const fields = fc
    .tuple(fieldsArb(table), fc.constantFrom(...pool))
    .map(([f, value]) => ({ ...f, [key]: value }));
  return fc.uniqueArray(recordArb(table, { fields }), { selector: (r) => r.id, maxLength: 7 });
}

/**
 * Timeout for the slowest property test here (about 0.2-0.5 s idle): about 10 times that and at least 30 s, so it
 * passes while other CI jobs load the machine (B1 follow-up 2). The global Vitest timeout stays unchanged.
 */
const SLOW_TEST_TIMEOUT_MS = 30_000;

describe('dedupeLogicalKeys', () => {
  it('returns nothing for a table without a logical key', () => {
    const a = { ...day(1, '2026-12-06', h(1)) };
    expect(dedupeLogicalKeys('waterLogs', [a, { ...a, id: id(2) }])).toEqual([]);
  });

  const cases = [
    ['dayStatus', 'day', ['2026-12-06', '2026-12-07']],
    ['exercisePrefs', 'exerciseId', ['fx:Barbell_Squat', 'fx:Pushups']],
  ] as const;
  for (const [table, key, pool] of cases) {
    it(
      `${table}: is deterministic and independent of input order`,
      () => {
        fc.assert(
          fc.property(
            keyedRecordsArb(table, key, pool).chain((records) =>
              fc.tuple(
                fc.constant(records),
                fc.shuffledSubarray(records, { minLength: records.length }),
              ),
            ),
            ([records, shuffled]) => {
              const result = dedupeLogicalKeys(table, records);
              expect(canonicalJson(dedupeLogicalKeys(table, shuffled))).toBe(canonicalJson(result));
              for (const group of result) {
                const live = records.filter(
                  (r) => !r.deleted && canonicalJson(r[key]) === group.key,
                );
                expect(live.length).toBeGreaterThan(1);
                const best = [...live].sort((a, b) =>
                  a.hlc === b.hlc ? (a.id < b.id ? 1 : -1) : a.hlc < b.hlc ? 1 : -1,
                )[0];
                expect(group.winner.id).toBe(best?.id);
                expect(group.losers.map((r) => r.id)).toEqual(
                  live
                    .map((r) => r.id)
                    .filter((x) => x !== best?.id)
                    .sort(),
                );
                expect(group.winner.deleted).toBe(false);
                const parsed = parseRecord(table, group.winner);
                if (!parsed.ok) throw parsed.error;
              }
              // Every key held by two or more live records has a group, in key order.
              const counts = new Map<string, number>();
              for (const r of records) {
                if (!r.deleted)
                  counts.set(canonicalJson(r[key]), (counts.get(canonicalJson(r[key])) ?? 0) + 1);
              }
              const expected = [...counts]
                .filter(([, n]) => n > 1)
                .map(([k]) => k)
                .sort();
              expect(result.map((g) => g.key)).toEqual(expected);
            },
          ),
          { numRuns: 60 },
        );
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  }

  it('picks the max hlc as the winner and absorbs newer units from the losers', () => {
    const older = day(1, '2026-12-06', h(1), { note: 'from phone' });
    older.fieldHlc = { ...older.fieldHlc, note: h(5) };
    older.hlc = h(5);
    const newer = day(2, '2026-12-06', h(3), { complete: true });
    newer.fieldHlc = { ...newer.fieldHlc, note: h(2) };
    newer.hlc = h(6);
    const [group] = dedupeLogicalKeys('dayStatus', [newer, older]);
    expect(group?.key).toBe('"2026-12-06"');
    expect(group?.winner).toMatchObject({ id: id(2), complete: true, note: 'from phone' });
    expect(group?.winner.fieldHlc['note']).toBe(h(5));
    expect(group?.changed).toBe(true);
    expect(group?.losers.map((r) => r.id)).toEqual([id(1)]);
    expect(group?.winner).toEqual(merge('dayStatus', newer, { ...older, id: id(2) }));
  });

  it('breaks an hlc tie with the larger id, and reports no change when the winner dominates', () => {
    const records = [3, 1, 2].map((n) => day(n, '2026-12-06', n === 3 ? h(9) : h(1)));
    const tie = records.map((r) => ({ ...r, hlc: h(9), fieldHlc: { ...r.fieldHlc } }));
    const [group] = dedupeLogicalKeys('dayStatus', records);
    expect(group?.winner.id).toBe(id(3));
    expect(group?.changed).toBe(false);
    expect(group?.losers.map((r) => r.id)).toEqual([id(1), id(2)]);
    expect(dedupeLogicalKeys('dayStatus', tie)[0]?.winner.id).toBe(id(3));
  });

  it('ignores tombstones and keys held by one live record', () => {
    const live = day(1, '2026-12-06', h(1));
    const dead = { ...day(2, '2026-12-06', h(2)), deleted: true };
    const alone = day(3, '2026-12-07', h(1));
    expect(dedupeLogicalKeys('dayStatus', [live, dead, alone])).toEqual([]);
  });

  it('ignores records without the key field', () => {
    const a = day(1, '2026-12-06', h(1));
    const b = day(2, '2026-12-06', h(1));
    delete (b as Record<string, unknown>)['day'];
    expect(dedupeLogicalKeys('dayStatus', [a, b])).toEqual([]);
  });

  it('leaves a group with a newer-version record alone', () => {
    const a = day(1, '2026-12-06', h(1));
    const b = { ...day(2, '2026-12-06', h(2)), v: 2 };
    const c = day(3, '2026-12-07', h(1));
    const d = day(4, '2026-12-07', h(2));
    const result = dedupeLogicalKeys('dayStatus', [a, b, c, d]);
    expect(result.map((g) => g.key)).toEqual(['"2026-12-07"']);
  });

  it('never changes its input', () => {
    const records = [day(1, '2026-12-06', h(1)), day(2, '2026-12-06', h(2), { note: 'x' })];
    const before = canonicalJson(records);
    dedupeLogicalKeys('dayStatus', records);
    expect(canonicalJson(records)).toBe(before);
  });

  describe('entries sharing an id (review §8)', () => {
    it('folds them with merge first, so the winner is never among the losers', () => {
      const early = day(1, '2026-12-06', h(2));
      const late = { ...day(1, '2026-12-06', h(2), { note: 'later' }), hlc: h(9) };
      late.fieldHlc = { ...late.fieldHlc, note: h(9) };
      const other = day(2, '2026-12-06', h(5));
      for (const records of [
        [early, late, other],
        [other, late, early],
        [late, other, early],
      ]) {
        const [group] = dedupeLogicalKeys('dayStatus', records);
        expect(group?.winner.id).toBe(id(1));
        expect(group?.losers.map((r) => r.id)).toEqual([id(2)]);
        expect(group?.winner).toMatchObject({ note: 'later', hlc: h(9) });
        expect(group?.changed).toBe(true);
      }
    });

    it('lists a losing id once, however many entries it had', () => {
      const a = day(1, '2026-12-06', h(1));
      const b = day(2, '2026-12-06', h(5));
      const [group] = dedupeLogicalKeys('dayStatus', [a, b, { ...a }, { ...a }]);
      expect(group?.winner.id).toBe(id(2));
      expect(group?.losers.map((r) => r.id)).toEqual([id(1)]);
      expect(group?.changed).toBe(false);
    });

    it('a duplicated id alone on its key makes no group', () => {
      const a = day(1, '2026-12-06', h(1));
      const a2 = { ...day(1, '2026-12-06', h(3), { note: 'x' }) };
      expect(dedupeLogicalKeys('dayStatus', [a, a2])).toEqual([]);
    });

    it('property: with duplicate entries, the winner id is never a loser and the result ignores order', () => {
      fc.assert(
        fc.property(
          keyedRecordsArb('dayStatus', 'day', ['2026-12-06', '2026-12-07']).chain((records) =>
            fc.tuple(
              fc.constant(records),
              fc.shuffledSubarray([...records, ...records.slice(0, 3)], {
                minLength: records.length + Math.min(3, records.length),
              }),
            ),
          ),
          ([records, withDuplicates]) => {
            const result = dedupeLogicalKeys('dayStatus', withDuplicates);
            for (const group of result) {
              expect(group.losers.map((r) => r.id)).not.toContain(group.winner.id);
              expect(new Set(group.losers.map((r) => r.id)).size).toBe(group.losers.length);
            }
            // Exact duplicates fold to themselves, so the groups match the deduplicated input's.
            const plain = dedupeLogicalKeys('dayStatus', records);
            expect(result.map((g) => [g.key, g.winner.id, g.losers.map((r) => r.id)])).toEqual(
              plain.map((g) => [g.key, g.winner.id, g.losers.map((r) => r.id)]),
            );
          },
        ),
        { numRuns: 60 },
      );
    });
  });

  describe('upcasts before reading the key, ordering and comparing (review §8)', () => {
    /** A dayStatus v1 record as a hypothetical older schema stored it: the key field was called `date`. */
    const dated = (n: number, d: string, hlc: string): Envelope => {
      const r = day(n, d, hlc);
      const { day: key, ...rest } = r;
      const { day: keyHlc, ...fieldHlc } = r.fieldHlc;
      return { ...rest, date: key, fieldHlc: { ...fieldHlc, date: keyHlc ?? hlc } };
    };
    const RENAME_DATE: UpcastOptions = {
      chain: [{ from: 1, up: (record) => renameField(record, 'date', 'day') }],
      targetVersion: 2,
    };
    const v2 = (r: Envelope): Envelope => ({ ...r, v: 2 });

    it('reads the logical key from the upcast record', () => {
      const old = dated(1, '2026-12-06', h(1));
      const current = v2(day(2, '2026-12-06', h(2)));
      const [group] = dedupeLogicalKeys('dayStatus', [old, current], RENAME_DATE);
      expect(group?.key).toBe('"2026-12-06"');
      expect(group?.winner.id).toBe(id(2));
      expect(group?.losers.map((r) => r.id)).toEqual([id(1)]);
      expect(group?.losers[0]).toMatchObject({ v: 2, day: '2026-12-06' });
    });

    it('orders by the upcast hlc', () => {
      // The upcaster drops a removed field whose HLC was the old record's largest.
      const old = { ...day(1, '2026-12-06', h(1), { x_gone: 1 }), hlc: h(9) };
      old.fieldHlc = { ...old.fieldHlc, x_gone: h(9) };
      const current = v2(day(2, '2026-12-06', h(5)));
      const drop: UpcastOptions = {
        chain: [
          {
            from: 1,
            up: (record) => {
              const keep = ([key]: [string, unknown]) => key !== 'x_gone';
              const rest = Object.fromEntries(Object.entries(record).filter(keep));
              const fieldHlc = Object.fromEntries(Object.entries(record.fieldHlc).filter(keep));
              return { ...(rest as Envelope), fieldHlc };
            },
          },
        ],
        targetVersion: 2,
      };
      const [group] = dedupeLogicalKeys('dayStatus', [old, current], drop);
      expect(group?.winner.id).toBe(id(2));
      expect(group?.losers.map((r) => r.id)).toEqual([id(1)]);
      expect(group?.changed).toBe(false);
    });

    it('reports a change when the winner was stored at an older version, even if nothing is absorbed', () => {
      const old = dated(1, '2026-12-06', h(9));
      const current = v2(day(2, '2026-12-06', h(1)));
      const [group] = dedupeLogicalKeys('dayStatus', [old, current], RENAME_DATE);
      expect(group?.winner).toMatchObject({ id: id(1), v: 2, day: '2026-12-06' });
      expect(Object.hasOwn(group?.winner ?? {}, 'date')).toBe(false);
      expect(group?.changed).toBe(true);
    });
  });
});
