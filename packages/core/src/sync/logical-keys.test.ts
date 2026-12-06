import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseRecord, type Envelope } from '../schema/index.ts';
import { fieldsArb, recordArb } from '../testing/arbitraries.ts';
import { canonicalJson } from './canonical.ts';
import { dedupeLogicalKeys } from './logical-keys.ts';
import { merge } from './merge.ts';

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
    it(`${table}: is deterministic and independent of input order`, () => {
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
              const live = records.filter((r) => !r.deleted && canonicalJson(r[key]) === group.key);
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
    });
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
});
