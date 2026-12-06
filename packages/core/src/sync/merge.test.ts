import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  groupFields,
  maxFieldHlc,
  mergeUnitOf,
  parseRecord,
  TABLE_NAMES,
  TABLES,
  type BodyMetric,
  type Envelope,
  type TableName,
  type WaterLog,
} from '../schema/index.ts';
import {
  epochMsArb,
  farFutureHlcArb,
  fieldsArb,
  hlcArb,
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

/**
 * Timeout for the slowest property test here (about 0.3-0.8 s idle): about 10 times that and at least 30 s, so it
 * passes while other CI jobs load the machine (B1 follow-up 2). The global Vitest timeout stays unchanged.
 */
const SLOW_TEST_TIMEOUT_MS = 30_000;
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
      it(
        'is commutative, associative and idempotent',
        () => {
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
        },
        SLOW_TEST_TIMEOUT_MS,
      );

      it('merge(a, stamp(a, â€¦)) = stamp(a, â€¦), for puts and deletes, and the result parses', () => {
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
      { deleted: h(1), 'g:placement': h(5), amount: h(1) },
      { day: '2026-12-07', loggedAt: 7, amount: { value: 1, unit: 'ml' } },
    );
    const b = water(
      { deleted: h(2), 'g:placement': h(1), amount: h(6) },
      { day: '2026-12-05', loggedAt: 5, amount: { value: 2, unit: 'floz' } },
    );
    const m = merge('waterLogs', a, b);
    // The g:placement group moves whole: day and loggedAt both come from a.
    expect(m).toMatchObject({ day: '2026-12-07', loggedAt: 7, amount: { value: 2, unit: 'floz' } });
    expect(m.fieldHlc).toEqual({ deleted: h(2), 'g:placement': h(5), amount: h(6) });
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
    // Neither side has an HLC for 'g:placement': the larger value wins.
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
    const base = water({ deleted: h(1), 'g:placement': h(1), amount: h(1) }, {}) as WaterLog;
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

describe('fieldHlc keys that are not merge units (review Â§2)', () => {
  it('(a) an envelope key in fieldHlc: rejected by parseRecord, ignored by merge and stamp', () => {
    const a = water({ deleted: h(1), 'g:placement': h(1), amount: h(1), id: h(99) }, {});
    const b = water({ deleted: h(2), 'g:placement': h(2), amount: h(2) }, { loggedAt: 2 });
    expect(a.hlc).toBe(h(99));
    const bad = parseRecord('waterLogs', a);
    expect(bad.ok).toBe(false);
    if (!bad.ok)
      expect(bad.error.issues.map((i) => i.path.map(String).join('.'))).toContain('fieldHlc.id');
    expect(parseRecord('waterLogs', b).ok).toBe(true);

    const ab = merge('waterLogs', a, b);
    expect(ab.hlc).toBe(h(2));
    expect(ab.fieldHlc).toEqual({ deleted: h(2), 'g:placement': h(2), amount: h(2) });
    expect(c(merge('waterLogs', b, a))).toBe(c(ab));
    const parsed = parseRecord('waterLogs', ab);
    if (!parsed.ok) throw parsed.error;

    const clean: Envelope = {
      ...a,
      fieldHlc: { deleted: h(1), 'g:placement': h(1), amount: h(1) },
      hlc: h(1),
    };
    expect(c(merge('waterLogs', a, a))).toBe(c(clean));
    const next = { ...(clean as WaterLog), amount: { value: 300, unit: 'ml' as const } };
    const stamped = stamp('waterLogs', a, next, h(5), NODE_A, 30).record;
    expect(Object.hasOwn(stamped.fieldHlc, 'id')).toBe(false);
    expect(c(merge('waterLogs', a, stamped))).toBe(c(stamped));
    expect(c(stamped)).toBe(c(stamp('waterLogs', clean, next, h(5), NODE_A, 30).record));
  });

  it("(b) a grouped field's own name in fieldHlc: rejected, and it can't split the group in a merge", () => {
    const base = {
      id: ID,
      v: 1,
      deleted: false,
      day: '2026-12-06',
      loggedAt: 1,
      note: '',
      excludeFromTrend: false,
      updatedAt: 10,
    };
    const units = (metric: string) => ({
      deleted: h(1),
      'g:placement': h(1),
      'g:metric': metric,
      note: h(1),
      excludeFromTrend: h(1),
    });
    const a: Envelope = {
      ...base,
      kind: 'weight',
      measure: { value: 80, unit: 'kg' },
      fieldHlc: { ...units(h(1)), measure: h(99) },
      hlc: h(99),
    };
    const b: Envelope = {
      ...base,
      kind: 'waist',
      measure: { value: 80, unit: 'cm' },
      fieldHlc: units(h(50)),
      hlc: h(50),
    };
    const bad = parseRecord('bodyMetrics', a);
    expect(bad.ok).toBe(false);
    if (!bad.ok)
      expect(bad.error.issues.map((i) => i.path.map(String).join('.'))).toContain(
        'fieldHlc.measure',
      );
    for (const m of [merge('bodyMetrics', a, b), merge('bodyMetrics', b, a)] as BodyMetric[]) {
      expect({ kind: m.kind, measure: m.measure }).toEqual({
        kind: 'waist',
        measure: { value: 80, unit: 'cm' },
      });
      expect(m.hlc).toBe(h(50));
      const parsed = parseRecord('bodyMetrics', m);
      if (!parsed.ok) throw parsed.error;
    }
  });

  /** Keys a hand-made or corrupted record may put in fieldHlc that are never merge units of a current record. */
  const dirtyKeys = (table: TableName): string[] => [
    'id',
    'hlc',
    'v',
    'updatedAt',
    'fieldHlc',
    'a:b',
    'g:',
    'g:nope',
    ...Object.values(TABLES[table].writeGroups as Record<string, readonly string[]>).flat(),
  ];
  const dirty = (table: TableName, record: Envelope, keys: readonly string[], clock: string) => {
    const fieldHlc: Record<string, string> = { ...record.fieldHlc };
    for (const key of keys) fieldHlc[key] = clock;
    return { ...record, fieldHlc, hlc: maxFieldHlc(fieldHlc) ?? record.hlc };
  };

  for (const table of TABLE_NAMES) {
    it(`${table}: dirty fieldHlc keys fail parsing and change nothing in merge or stamp`, () => {
      fc.assert(
        fc.property(
          sameIdRecordsArb(table, 2),
          fc.subarray(dirtyKeys(table), { minLength: 1 }),
          fc.subarray(dirtyKeys(table), { minLength: 1 }),
          farFutureHlcArb,
          fc.option(fieldsArb(table), { nil: null }),
          nearHlcArb,
          ([a, b], keysA, keysB, clock, nextFields, stampClock) => {
            const da = dirty(table, a, keysA, clock);
            const db = dirty(table, b, keysB, clock);
            expect(parseRecord(table, da).ok).toBe(false);
            expect(parseRecord(table, db).ok).toBe(false);
            expect(c(merge(table, da, db))).toBe(c(merge(table, a, b)));
            expect(c(merge(table, da, da))).toBe(c(a));
            const next =
              nextFields === null
                ? { id: a.id, deleted: true as const }
                : { ...nextFields, id: a.id };
            expect(c(stamp(table, da, next, stampClock, NODE_A, 1).record)).toBe(
              c(stamp(table, a, next, stampClock, NODE_A, 1).record),
            );
          },
        ),
        { numRuns: 30 },
      );
    });
  }
});

describe('merge laws on records with partial fieldHlc, stray units and far-future HLCs', () => {
  const options = {
    partialFieldHlc: true,
    strayUnits: true,
    hlc: fc.oneof(nearHlcArb, farFutureHlcArb),
  } as const;
  /** Records the generator produced are valid: this asserts it, so the laws below are about valid inputs. */
  const valid = <T extends Envelope>(table: TableName, record: T): T => {
    const parsed = parseRecord(table, record);
    if (!parsed.ok) throw parsed.error;
    return record;
  };

  for (const table of TABLE_NAMES) {
    describe(table, () => {
      it('the merge parses and is commutative, associative and idempotent', () => {
        fc.assert(
          fc.property(sameIdRecordsArb(table, 3, options), ([a, b, x]) => {
            for (const r of [a, b, x]) valid(table, r);
            const ab = merge(table, a, b);
            const parsed = parseRecord(table, ab);
            if (!parsed.ok) throw parsed.error;
            expect(c(ab)).toBe(c(merge(table, b, a)));
            expect(c(merge(table, ab, x))).toBe(c(merge(table, a, merge(table, b, x))));
            expect(c(merge(table, a, a))).toBe(c(a));
            expect(ab.hlc).toBe(maxFieldHlc(ab.fieldHlc));
          }),
          { numRuns: 40 },
        );
      });

      it('merge(a, stamp(a, â€¦)) = stamp(a, â€¦) for puts and deletes, also when a is stamped far in the future', () => {
        fc.assert(
          fc.property(
            recordArb(table, options),
            fc.option(fieldsArb(table), { nil: null }),
            unknownFieldsArb,
            fc.oneof(nearHlcArb, hlcArb),
            nodeIdArb,
            epochMsArb,
            (a, nextFields, extra, clock, nodeId, now) => {
              valid(table, a);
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

      it('merges records from a newer client raw: commutative, associative, idempotent, and still newer', () => {
        const v = TABLES[table].version + 1;
        const either = (id: string) =>
          fc.oneof(
            recordArb(table, { ...options, id: fc.constant(id), v }),
            recordArb(table, { ...options, id: fc.constant(id) }),
          );
        const arb = recordArb(table, { ...options, v }).chain((first) =>
          fc.tuple(fc.constant(first as Envelope), either(first.id), either(first.id)),
        );
        fc.assert(
          fc.property(arb, ([a, b, x]) => {
            const ab = merge(table, a, b);
            expect(c(ab)).toBe(c(merge(table, b, a)));
            expect(c(merge(table, ab, x))).toBe(c(merge(table, a, merge(table, b, x))));
            expect(c(merge(table, a, a))).toBe(c(a));
            expect(ab.v).toBe(v);
            const parsed = parseRecord(table, ab);
            if (!parsed.ok) throw parsed.error;
            expect(parsed.newer).toBe(true);
          }),
          { numRuns: 40 },
        );
      });
    });
  }
});

describe('bodyMetrics: kind and measure merge as one g:metric unit', () => {
  const T0 = h(1);
  const BASE: BodyMetric = {
    id: ID,
    v: 1,
    deleted: false,
    kind: 'weight',
    day: '2026-12-06',
    loggedAt: 1,
    measure: { value: 80, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
    fieldHlc: { deleted: T0, 'g:placement': T0, 'g:metric': T0, note: T0, excludeFromTrend: T0 },
    hlc: T0,
    updatedAt: 10,
  };
  const pair = (r: Envelope) => ({ kind: r['kind'], measure: r['measure'] });
  /** Stamps an edit made on one device from BASE; a later clock gives a later stamp. */
  const edit = (changes: Partial<BodyMetric>, clockMs: number, node: string): BodyMetric =>
    stamp('bodyMetrics', BASE, { ...BASE, ...changes }, h(clockMs), node, 20).record;

  it('two devices each changing one of the pair converge on one whole pair, never a mix', () => {
    const base: BodyMetric = { ...BASE, kind: 'waist', measure: { value: 80, unit: 'cm' } };
    // Device A changes only the kind; device B, later, changes only the measure.
    const onA = stamp('bodyMetrics', base, { ...base, kind: 'hips' }, h(2), NODE_A, 20).record;
    const onB = stamp(
      'bodyMetrics',
      base,
      { ...base, measure: { value: 32, unit: 'in' } },
      h(3),
      NODE_B,
      20,
    ).record;
    const ab = merge('bodyMetrics', onA, onB);
    expect(c(ab)).toBe(c(merge('bodyMetrics', onB, onA)));
    // B's whole pair wins: waist 32 in, not the per-field mix hips 32 in.
    expect(pair(ab)).toEqual({ kind: 'waist', measure: { value: 32, unit: 'in' } });
    expect(ab.fieldHlc['g:metric']).toBe(onB.fieldHlc['g:metric']);
    const parsed = parseRecord('bodyMetrics', ab);
    if (!parsed.ok) throw parsed.error;
  });

  it("never pairs a kind with the other device's unit (no weight in cm)", () => {
    // A switches the entry to a waist measurement; B corrects the weight value.
    const toWaist = { kind: 'waist', measure: { value: 80, unit: 'cm' } } as const;
    const fixWeight = { measure: { value: 81, unit: 'kg' } } as const;
    for (const [aMs, bMs, winner] of [
      [2, 3, 'b'],
      [3, 2, 'a'],
    ] as const) {
      const onA = edit(toWaist, aMs, NODE_A);
      const onB = edit(fixWeight, bMs, NODE_B);
      const ab = merge('bodyMetrics', onA, onB);
      expect(c(ab)).toBe(c(merge('bodyMetrics', onB, onA)));
      expect(pair(ab)).toEqual(pair(winner === 'a' ? onA : onB));
      const parsed = parseRecord('bodyMetrics', ab);
      if (!parsed.ok) throw parsed.error;
    }
  });

  it("on generated records, the merged pair is always one side's whole pair", () => {
    fc.assert(
      fc.property(sameIdRecordsArb('bodyMetrics', 2), ([a, b]) => {
        const m = merge('bodyMetrics', a, b);
        const merged = c(pair(m));
        expect([c(pair(a)), c(pair(b))]).toContain(merged);
        const parsed = parseRecord('bodyMetrics', m);
        if (!parsed.ok) throw parsed.error;
      }),
      { numRuns: 100 },
    );
  });
});

describe('exercisePrefs g:pause and workouts g:source merge as whole groups', () => {
  const ROUTINE_1 = '00000000-0000-4000-8000-000000000301';
  const ROUTINE_2 = '00000000-0000-4000-8000-000000000302';
  const PROGRAM = '00000000-0000-4000-8000-000000000401';
  const PAUSE = groupFields('exercisePrefs', 'g:pause') ?? [];
  const SOURCE = groupFields('workouts', 'g:source') ?? [];
  const group = (record: object, keys: readonly string[]): string =>
    c(Object.fromEntries(keys.map((key) => [key, (record as Record<string, unknown>)[key]])));

  const pref = stamp(
    'exercisePrefs',
    null,
    {
      id: ID,
      exerciseId: 'fx:Barbell_Squat',
      restSec: null,
      increment: null,
      progressionPaused: true,
      pausedReason: 'pain',
      barId: null,
      notes: '',
    },
    h(1),
    NODE_A,
    10,
  ).record;
  const workout = stamp(
    'workouts',
    null,
    {
      id: ID,
      day: '2026-12-06',
      startedAt: 1,
      endedAt: 2,
      status: 'completed',
      name: 'Legs',
      routineId: ROUTINE_1,
      programId: null,
      programDayIndex: null,
      isDeload: false,
      notes: '',
      readiness: null,
      bodyweight: null,
      exercises: [],
      gymAdapt: null,
    },
    h(1),
    NODE_A,
    10,
  ).record;

  it('exercisePrefs: an unpause and a reason change converge on one whole pair (never unpaused with a reason)', () => {
    PAUSE.forEach((field) => {
      expect(mergeUnitOf('exercisePrefs', field)).toBe('g:pause');
    });
    for (const [aMs, bMs, winner] of [
      [2, 3, 'b'],
      [3, 2, 'a'],
    ] as const) {
      // A resumes progression; B only changes why it is paused.
      const onA = stamp(
        'exercisePrefs',
        pref,
        { ...pref, progressionPaused: false, pausedReason: null },
        h(aMs),
        NODE_A,
        20,
      ).record;
      const onB = stamp(
        'exercisePrefs',
        pref,
        { ...pref, pausedReason: 'manual' },
        h(bMs),
        NODE_B,
        20,
      ).record;
      const ab = merge('exercisePrefs', onA, onB);
      expect(c(ab)).toBe(c(merge('exercisePrefs', onB, onA)));
      expect(group(ab, PAUSE)).toBe(group(winner === 'a' ? onA : onB, PAUSE));
      const parsed = parseRecord('exercisePrefs', ab);
      if (!parsed.ok) throw parsed.error;
    }
  });

  it('workouts: two source changes converge on one whole source (never a routine of one with the program of the other)', () => {
    SOURCE.forEach((field) => {
      expect(mergeUnitOf('workouts', field)).toBe('g:source');
    });
    for (const [aMs, bMs, winner] of [
      [2, 3, 'b'],
      [3, 2, 'a'],
    ] as const) {
      // A re-files the workout under a program day; B only points it at another routine.
      const onA = stamp(
        'workouts',
        workout,
        { ...workout, routineId: null, programId: PROGRAM, programDayIndex: 3 },
        h(aMs),
        NODE_A,
        20,
      ).record;
      const onB = stamp(
        'workouts',
        workout,
        { ...workout, routineId: ROUTINE_2 },
        h(bMs),
        NODE_B,
        20,
      ).record;
      const ab = merge('workouts', onA, onB);
      expect(c(ab)).toBe(c(merge('workouts', onB, onA)));
      expect(group(ab, SOURCE)).toBe(group(winner === 'a' ? onA : onB, SOURCE));
      const parsed = parseRecord('workouts', ab);
      if (!parsed.ok) throw parsed.error;
    }
  });

  it("on generated records, each merged group is always one side's whole group", () => {
    fc.assert(
      fc.property(sameIdRecordsArb('exercisePrefs', 2), ([a, b]) => {
        const m = merge('exercisePrefs', a, b);
        expect([group(a, PAUSE), group(b, PAUSE)]).toContain(group(m, PAUSE));
      }),
      { numRuns: 100 },
    );
    fc.assert(
      fc.property(sameIdRecordsArb('workouts', 2), ([a, b]) => {
        const m = merge('workouts', a, b);
        expect([group(a, SOURCE), group(b, SOURCE)]).toContain(group(m, SOURCE));
      }),
      { numRuns: 100 },
    );
  });
});
