import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  applyDefaults,
  MAX_RECORD_BYTES,
  maxFieldHlc,
  mergeUnitOf,
  parseRecord,
  PLANNED_SETS_MAX,
  ROUTINE_EXERCISES_MAX,
  SETTINGS_DEFAULTS,
  SINGLETON_IDS,
  SINGLETON_TABLES,
  SLOT_NOTE_MAX,
  SUGGESTION_REASON_MAX,
  TABLE_NAMES,
  TABLES,
  unitsOf,
  WORKOUT_EXERCISES_MAX,
  type Envelope,
  type Settings,
  type TableName,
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
/**
 * Timeout for the slowest tests here (about 0.5-1 s idle): about 10 times that and at least 30 s, so they pass while
 * other CI jobs load the machine (B1 follow-up 2). The global Vitest timeout stays unchanged.
 */
const SLOW_TEST_TIMEOUT_MS = 30_000;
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

  it('stamps a unit the previous record has no HLC for only when its value changes', () => {
    const prev = water({ deleted: h(1), amount: h(1) });
    const same = stamp('waterLogs', prev, put(prev), h(2), NODE_A, BASE_MS);
    expect(same.record.fieldHlc).toEqual({ deleted: same.clock, amount: h(1) });
    const moved = stamp('waterLogs', prev, put(prev, { loggedAt: 2 }), h(2), NODE_A, BASE_MS);
    expect(moved.record.fieldHlc).toEqual({
      deleted: moved.clock,
      'g:placement': moved.clock,
      amount: h(1),
    });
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

  describe('realistic workout sizes (A1v §7)', () => {
    const note = (label: string, length = 200): string => `${label} `.padEnd(length, 'x');
    /** The longest suggestion reason code (`SUGGESTION_REASON_MAX` characters). */
    const longReason = 'increaseLoad'.padEnd(SUGGESTION_REASON_MAX, 'X');
    const slotId = (n: number): string =>
      `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
    /**
     * A workout of `slots` slots with `perSlot` planned sets each, every field filled as fully as the app does:
     * slot notes of `slotNote` characters and the longest suggestion reason code.
     */
    const workout = (slots: number, perSlot: number, slotNote = 200): StampInput<'workouts'> => ({
      id: ID,
      day: '2026-12-06',
      startedAt: BASE_MS,
      endedAt: BASE_MS + 5_400_000,
      status: 'completed',
      name: 'Upper body A (week 3, heavy)',
      routineId: slotId(9001),
      programId: slotId(9002),
      programDayIndex: 17,
      isDeload: false,
      notes: note('Workout notes.'),
      readiness: 4,
      bodyweight: { value: 82.4, unit: 'kg' },
      exercises: Array.from({ length: slots }, (_, i) => ({
        key: slotId(i + 1),
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        supersetGroup: 'A',
        restSec: 180,
        notes: note(`Slot ${String(i)} notes.`, slotNote),
        target: {
          sets: Array.from({ length: perSlot }, () => ({
            kind: 'working' as const,
            reps: { min: 8, max: 12 },
            load: { value: 102.5, unit: 'kg' as const },
            rir: 2,
            durationSec: null,
            distance: null,
          })),
          suggestion: {
            load: { value: 105, unit: 'kg' as const },
            reps: 10,
            reason: longReason,
          },
        },
      })),
      gymAdapt: {
        gymId: slotId(9003),
        swappedKeys: Array.from({ length: Math.floor(ROUTINE_EXERCISES_MAX / 2) }, (_, i) =>
          slotId(1000 + i),
        ),
        leftOutKeys: Array.from(
          { length: ROUTINE_EXERCISES_MAX - Math.floor(ROUTINE_EXERCISES_MAX / 2) },
          (_, i) => slotId(2000 + i),
        ),
      },
    });
    /** The stamped record's canonical size, also when it is over the limit. */
    const bytesOf = (slots: number, perSlot: number, slotNote = 200): number => {
      try {
        return canonicalByteLength(
          stamp('workouts', null, workout(slots, perSlot, slotNote), h(1), NODE_A, BASE_MS).record,
        );
      } catch (error) {
        if (error instanceof RecordTooLargeError) return error.bytes;
        throw error;
      }
    };
    const mostSetsPerSlot = (slots: number): number => {
      let most = -1;
      for (let perSlot = 0; perSlot <= PLANNED_SETS_MAX; perSlot++) {
        if (bytesOf(slots, perSlot) <= MAX_RECORD_BYTES) most = perSlot;
      }
      return most;
    };

    it('12 slots × 6 planned sets with 500-character slot notes fit, and the record parses', () => {
      const { record } = stamp(
        'workouts',
        null,
        workout(12, 6, SLOT_NOTE_MAX),
        h(1),
        NODE_A,
        BASE_MS,
      );
      const bytes = canonicalByteLength(record);
      expect(bytes).toBe(20_548);
      expect(bytes).toBeLessThanOrEqual(MAX_RECORD_BYTES);
      const parsed = parseRecord('workouts', record);
      if (!parsed.ok) throw parsed.error;
    });

    it(
      'with 200-character slot notes fits at most 20, 11, 6 and 4 planned sets per slot with 12, 20, 30 and 40 slots; past that the write throws',
      () => {
        expect([12, 20, 30, 40].map((slots) => mostSetsPerSlot(slots))).toEqual([20, 11, 6, 4]);
        // Within the array maximums, yet over the byte limit: the write path gets RecordTooLargeError.
        expect(() => stamp('workouts', null, workout(40, 5), h(1), NODE_A, BASE_MS)).toThrow(
          RecordTooLargeError,
        );
        expect(bytesOf(WORKOUT_EXERCISES_MAX, PLANNED_SETS_MAX)).toBeGreaterThan(MAX_RECORD_BYTES);
      },
      SLOW_TEST_TIMEOUT_MS,
    );
  });
});

describe('untouched additive defaults (A1v §5)', () => {
  const SETTINGS_ID = SINGLETON_IDS.settings;
  const asInput = <T extends TableName>(value: object): StampInput<T> =>
    value as unknown as StampInput<T>;
  const without = (object: object, key: string): Record<string, unknown> =>
    Object.fromEntries(Object.entries(object).filter(([k]) => k !== key));
  /** `record` as written by a client from before `field` existed: no value and no HLC for it. */
  const predating = (record: Envelope, field: string): Envelope => {
    const fieldHlc = without(record.fieldHlc, field) as Record<string, string>;
    return {
      ...without(record, field),
      fieldHlc,
      hlc: maxFieldHlc(fieldHlc) ?? record.hlc,
    } as unknown as Envelope;
  };
  const fresh = stamp(
    'settings',
    null,
    asInput<'settings'>({ ...SETTINGS_DEFAULTS, id: SETTINGS_ID }),
    h(1),
    NODE_A,
    BASE_MS,
  ).record;
  /** Device A's later edit of another field, made the way the app writes: defaults filled, then the change. */
  const editUnits = (prev: Envelope) =>
    stamp(
      'settings',
      prev,
      asInput<'settings'>({
        ...applyDefaults('settings', prev),
        units: { ...fresh.units, mass: 'lb' },
      }),
      h(9),
      NODE_A,
      BASE_MS + 9,
    ).record;

  it('keeps readinessPrompt set on device B when device A, holding the old record, edits another field later', () => {
    const oldTraining = without(fresh.training, 'readinessPrompt');
    const old = { ...fresh, training: oldTraining } as unknown as Envelope;
    const onB = stamp(
      'settings',
      old,
      asInput<'settings'>({ ...old, training: { ...oldTraining, readinessPrompt: true } }),
      h(2),
      NODE_B,
      BASE_MS + 2,
    ).record;
    const onA = editUnits(old);
    expect(onA.fieldHlc['training']).toBe(fresh.fieldHlc['training']);
    for (const merged of [merge('settings', onA, onB), merge('settings', onB, onA)] as Settings[]) {
      expect(merged.training.readinessPrompt).toBe(true);
      expect(merged.units.mass).toBe('lb');
    }
  });

  it('leaves a top-level additive field unstamped when the write keeps its default, so the explicit write wins', () => {
    const old = predating(fresh, 'freshnessResets');
    const onB = stamp(
      'settings',
      old,
      asInput<'settings'>({
        ...applyDefaults('settings', old),
        freshnessResets: { chest: BASE_MS },
      }),
      h(2),
      NODE_B,
      BASE_MS + 2,
    ).record;
    const onA = editUnits(old);
    expect(onA.freshnessResets).toEqual({});
    expect(Object.hasOwn(onA.fieldHlc, 'freshnessResets')).toBe(false);
    for (const merged of [merge('settings', onA, onB), merge('settings', onB, onA)] as Settings[]) {
      expect(merged.freshnessResets).toEqual({ chest: BASE_MS });
      expect(merged.units.mass).toBe('lb');
    }
    // A second edit on A, from its own record, still leaves the default unstamped.
    expect(Object.hasOwn(editUnits(onA).fieldHlc, 'freshnessResets')).toBe(false);
  });

  it('stamps an additive field the write genuinely changes', () => {
    const old = predating(fresh, 'freshnessResets');
    const { record, clock } = stamp(
      'settings',
      old,
      asInput<'settings'>({ ...applyDefaults('settings', old), freshnessResets: { quads: 5 } }),
      h(3),
      NODE_A,
      BASE_MS + 3,
    );
    expect(record.fieldHlc['freshnessResets']).toBe(clock);
    expect(record.fieldHlc['units']).toBe(fresh.fieldHlc['units']);
  });

  it('accepts a record with a present field that has no fieldHlc entry', () => {
    const onA = editUnits(predating(fresh, 'freshnessResets'));
    expect(Object.hasOwn(onA, 'freshnessResets')).toBe(true);
    const parsed = parseRecord('settings', onA);
    if (!parsed.ok) throw parsed.error;
  });

  it('parses a record from before an additive field with the default filled in and no fieldHlc entry (review §3)', () => {
    const oldRemote = predating(fresh, 'freshnessResets');
    expect(Object.hasOwn(oldRemote, 'freshnessResets')).toBe(false);
    const parsed = parseRecord('settings', oldRemote);
    if (!parsed.ok) throw parsed.error;
    if (parsed.newer) throw new Error('expected a current-version record');
    expect(parsed.record.freshnessResets).toEqual({});
    expect(Object.hasOwn(parsed.record.fieldHlc, 'freshnessResets')).toBe(false);
    expect(parsed.record.hlc).toBe(oldRemote.hlc);
    // The input is not mutated, and the parsed record is what a merge with it produces (B4b compares the two).
    expect(Object.hasOwn(oldRemote, 'freshnessResets')).toBe(false);
    expect(canonicalJson(merge('settings', parsed.record, parsed.record))).toBe(
      canonicalJson(parsed.record),
    );
  });

  it('[PG-8] fills default gyms on a pre-gyms settings record without stamping it and merges gyms as one unit', () => {
    const old = predating(fresh, 'gyms');
    expect(Object.hasOwn(old, 'gyms')).toBe(false);
    const parsed = parseRecord('settings', old);
    if (!parsed.ok) throw parsed.error;
    if (parsed.newer) throw new Error('expected a current-version record');
    expect(parsed.record.gyms).toEqual(SETTINGS_DEFAULTS.gyms);
    expect(Object.hasOwn(parsed.record.fieldHlc, 'gyms')).toBe(false);

    const homeGym = {
      activeId: ID,
      list: [
        { id: ID, name: 'Home', equipment: ['dumbbell'] as const, apparatus: ['bench'] as const },
      ],
    };
    const onB = stamp(
      'settings',
      old,
      asInput<'settings'>({ ...applyDefaults('settings', old), gyms: homeGym }),
      h(2),
      NODE_B,
      BASE_MS + 2,
    ).record;
    const onA = editUnits(old);
    expect(Object.hasOwn(onA.fieldHlc, 'gyms')).toBe(false);
    for (const merged of [merge('settings', onA, onB), merge('settings', onB, onA)] as Settings[]) {
      expect(merged.gyms).toEqual(homeGym);
      expect(merged.units.mass).toBe('lb');
    }

    // Concurrent edits to gyms on two devices keep the one with the larger HLC (one merge unit).
    const bwGym = {
      activeId: ID,
      list: [{ id: ID, name: 'Travel', equipment: [] as const, apparatus: [] as const }],
    };
    const laterOnA = stamp(
      'settings',
      onA,
      asInput<'settings'>({ ...onA, gyms: bwGym }),
      h(12),
      NODE_A,
      BASE_MS + 12,
    ).record;
    for (const merged of [
      merge('settings', laterOnA, onB),
      merge('settings', onB, laterOnA),
    ] as Settings[]) {
      expect(merged.gyms).toEqual(bwGym);
    }
  });

  /** Every top-level field with a default that is its own merge unit: the fields a release may add. */
  const ADDITIVE: readonly (readonly [TableName, string])[] = TABLE_NAMES.flatMap((table) =>
    Object.keys(TABLES[table].defaults)
      .filter((field) => mergeUnitOf(table, field) === field)
      .map((field) => [table, field] as const),
  );

  it(
    'property: an untouched default never wins over an explicit write, in either merge order',
    () => {
      expect(ADDITIVE.length).toBeGreaterThan(0);
      fc.assert(
        fc.property(
          fc.constantFrom(...ADDITIVE).chain(([table, field]) =>
            fc.record({
              table: fc.constant(table),
              field: fc.constant(field),
              base: recordArb(table, { deleted: false }),
              explicit: fieldsArb(table).map(
                (fields) => (fields as Record<string, unknown>)[field],
              ),
              edits: fc.array(fieldsArb(table), { minLength: 1, maxLength: 4 }),
            }),
          ),
          hlcArb,
          fc.array(hlcArb, { minLength: 4, maxLength: 4 }),
          ({ table, field, base, explicit, edits }, clockB, clocksA) => {
            const fallback: unknown = (TABLES[table].defaults as Record<string, unknown>)[field];
            fc.pre(canonicalJson(explicit) !== canonicalJson(fallback));
            const old = predating(base, field);
            const onB = stamp(
              table,
              old,
              asInput({ ...applyDefaults(table, old), [field]: explicit }),
              clockB,
              NODE_B,
              BASE_MS,
            ).record;
            let onA: Envelope = old;
            edits.forEach((edit, i) => {
              const kept: unknown = (applyDefaults(table, onA) as Record<string, unknown>)[field];
              const next = { ...edit, id: old.id, [field]: kept };
              onA = stamp(table, onA, asInput(next), clocksA[i] ?? clockB, NODE_A, BASE_MS).record;
            });
            expect(Object.hasOwn(onA.fieldHlc, field)).toBe(false);
            for (const merged of [merge(table, onA, onB), merge(table, onB, onA)]) {
              expect(canonicalJson((merged as Record<string, unknown>)[field])).toBe(
                canonicalJson(explicit),
              );
            }
          },
        ),
        { numRuns: 200 },
      );
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});
