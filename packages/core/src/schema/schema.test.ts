import { describe, expect, it } from 'vitest';
import { z } from './zod.ts';
import {
  checkSingletonId,
  checkUnique,
  deepFreeze,
  defineTable,
  type IssueSink,
  type TableDef,
} from './define.ts';
import {
  DELETED_UNIT,
  Envelope,
  ENVELOPE_KEYS,
  FieldHlc,
  GROUP_PREFIX,
  isEnvelopeKey,
  isFieldName,
  isGroupName,
  maxFieldHlc,
  TableVersion,
  UNIT_NAME_MAX,
  withEnvelope,
} from './envelope.ts';
import {
  ABSENT,
  groupFields,
  mergeUnitOf,
  unitKeys,
  unitsOf,
  unitValue,
  WRITE_GROUPS,
} from './groups.ts';
import { TABLE_NAMES, TABLES } from './registry.ts';

const H1 = '1765000000000-0000-000000000000000a';
const H2 = '1765000000001-0000-000000000000000a';
const ID = '3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f';
const envelope = { id: ID, v: 1, fieldHlc: { deleted: H1 }, hlc: H1, deleted: false, updatedAt: 0 };

describe('envelope', () => {
  it('lists the §4.2 keys', () => {
    expect(ENVELOPE_KEYS).toEqual(['id', 'v', 'fieldHlc', 'hlc', 'deleted', 'updatedAt']);
    for (const key of ENVELOPE_KEYS) expect(isEnvelopeKey(key)).toBe(true);
    expect(isEnvelopeKey('day')).toBe(false);
    expect(isEnvelopeKey('__proto__')).toBe(false);
  });

  it('accepts a valid envelope and keeps table fields', () => {
    const parsed = Envelope.safeParse({ ...envelope, day: '2026-12-06' });
    if (!parsed.success) throw parsed.error;
    expect(parsed.data['day']).toBe('2026-12-06');
  });

  it('requires the deleted unit to be stamped', () => {
    const result = Envelope.safeParse({ ...envelope, fieldHlc: {}, hlc: H1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('fieldHlc must stamp the deleted unit');
  });

  it('requires hlc to be the largest fieldHlc value', () => {
    expect(
      Envelope.safeParse({ ...envelope, fieldHlc: { deleted: H1, amount: H2 }, hlc: H2 }).success,
    ).toBe(true);
    const result = Envelope.safeParse({
      ...envelope,
      fieldHlc: { deleted: H1, amount: H2 },
      hlc: H1,
    });
    expect(result.error?.issues[0]?.path).toEqual(['hlc']);
  });

  it('validates each envelope field', () => {
    expect(Envelope.safeParse({ ...envelope, id: 'nope' }).success).toBe(false);
    expect(Envelope.safeParse({ ...envelope, v: 0 }).success).toBe(false);
    expect(Envelope.safeParse({ ...envelope, hlc: '1' }).success).toBe(false);
    expect(Envelope.safeParse({ ...envelope, deleted: 'no' }).success).toBe(false);
    expect(Envelope.safeParse({ ...envelope, updatedAt: -1 }).success).toBe(false);
    const missing: Record<string, unknown> = { ...envelope };
    delete missing['updatedAt'];
    expect(Envelope.safeParse(missing).success).toBe(false);
  });

  it('bounds versions and unit names', () => {
    expect(TableVersion.safeParse(1).success).toBe(true);
    expect(TableVersion.safeParse(1.5).success).toBe(false);
    expect(FieldHlc.safeParse({ ['a'.repeat(UNIT_NAME_MAX)]: H1 }).success).toBe(true);
    expect(FieldHlc.safeParse({ ['a'.repeat(UNIT_NAME_MAX + 1)]: H1 }).success).toBe(false);
    expect(FieldHlc.safeParse({ '': H1 }).success).toBe(false);
    expect(FieldHlc.safeParse({ amount: 'later' }).success).toBe(false);
    expect(FieldHlc.safeParse({ 'g:placement': H1, deleted: H1 }).success).toBe(true);
  });

  it('tells group names from field names by the g: prefix', () => {
    expect(GROUP_PREFIX).toBe('g:');
    for (const name of ['g:placement', 'g:a', 'g:x_1']) expect(isGroupName(name)).toBe(true);
    for (const name of ['placement', 'g:', 'g:a:b', 'G:a', ':a', '']) {
      expect(isGroupName(name)).toBe(false);
    }
    for (const name of ['day', 'x_future', 'gx']) expect(isFieldName(name)).toBe(true);
    for (const name of ['', 'g:placement', 'a:b', ':']) expect(isFieldName(name)).toBe(false);
  });

  it('rejects a top-level key containing a colon, which only group names may use', () => {
    for (const key of ['g:placement', 'a:b']) {
      const result = Envelope.safeParse({ ...envelope, [key]: 1 });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual([key]);
      expect(result.error?.issues[0]?.message).toBe(
        'A field name may not contain ":" (reserved for write groups)',
      );
    }
    expect(Envelope.safeParse({ ...envelope, '': 1 }).success).toBe(false);
    const schema = withEnvelope({ day: z.string() });
    expect(schema.safeParse({ ...envelope, day: 'x', 'g:day': 'y' }).success).toBe(false);
  });

  it('finds the largest fieldHlc value', () => {
    expect(maxFieldHlc({})).toBeNull();
    expect(maxFieldHlc({ a: H2, b: H1 })).toBe(H2);
  });

  it('composes a record schema and refuses a field named like an envelope key', () => {
    const schema = withEnvelope({ day: z.string() });
    expect(schema.safeParse({ ...envelope, day: 'x' }).success).toBe(true);
    expect(schema.safeParse({ ...envelope }).success).toBe(false);
    expect(schema.safeParse({ ...envelope, day: 'x', hlc: H2 }).success).toBe(false);
    expect(() => withEnvelope({ hlc: z.string() })).toThrow('A table field may not be named "hlc"');
  });
});

describe('defineTable', () => {
  const good: TableDef = {
    name: 'demo',
    version: 1,
    fields: z.looseObject({}),
    record: z.looseObject({}),
    fieldNames: ['a', 'b', 'c'],
    writeGroups: { 'g:ab': ['a', 'b'] },
    logicalKey: 'c',
    defaults: { c: { nested: [1] } },
  };

  it('accepts a consistent definition and freezes it with its defaults', () => {
    const def = defineTable({ ...good, defaults: { c: { nested: [1] } } });
    expect(Object.isFrozen(def)).toBe(true);
    expect(Object.isFrozen((def.defaults['c'] as { nested: number[] }).nested)).toBe(true);
  });

  const bad: [string, Partial<TableDef>, string][] = [
    ['a zero version', { version: 0 }, 'version must be an integer ≥ 1'],
    ['a fractional version', { version: 1.5 }, 'version must be an integer ≥ 1'],
    ['a duplicate field', { fieldNames: ['a', 'a', 'b', 'c'] }, 'duplicate field name'],
    [
      'an envelope field',
      { fieldNames: ['a', 'b', 'c', 'hlc'] },
      'field "hlc" is an envelope name',
    ],
    [
      'a field containing a colon',
      { fieldNames: ['a', 'b', 'c', 'x:y'] },
      'field "x:y" contains ":" (reserved for group names)',
    ],
    [
      'a group without the g: prefix',
      { writeGroups: { ab: ['a', 'b'] } },
      'group "ab" must be named "g:<name>"',
    ],
    [
      'a group named like a field',
      { writeGroups: { a: ['b'] } },
      'group "a" must be named "g:<name>"',
    ],
    ['a group named deleted', { writeGroups: { deleted: ['a'] } }, 'group "deleted" must be named'],
    [
      'a group named like an envelope key',
      { writeGroups: { v: ['a'] } },
      'group "v" must be named',
    ],
    ['a bare g: group', { writeGroups: { 'g:': ['a'] } }, 'group "g:" must be named'],
    ['a group with a second colon', { writeGroups: { 'g:a:b': ['a'] } }, 'group "g:a:b" must be'],
    ['an empty group', { writeGroups: { 'g:g': [] } }, 'group "g:g" is empty'],
    [
      'a group with an unknown field',
      { writeGroups: { 'g:g': ['zz'] } },
      'group "g:g" names unknown field "zz"',
    ],
    [
      'a field in two groups',
      { writeGroups: { 'g:g': ['a'], 'g:h': ['a'] } },
      'field "a" is in two groups',
    ],
    ['an unknown logical key', { logicalKey: 'zz' }, 'logical key "zz" is not a field'],
    ['a default for an unknown field', { defaults: { zz: 1 } }, 'default for unknown field "zz"'],
  ];
  for (const [what, patch, message] of bad) {
    it(`rejects ${what}`, () => {
      expect(() => defineTable({ ...good, defaults: {}, ...patch })).toThrow(
        `Table demo: ${message}`,
      );
    });
  }

  it('deep-freezes nested values and leaves primitives alone', () => {
    const value = deepFreeze({ a: [{ b: 1 }] });
    expect(Object.isFrozen(value.a[0])).toBe(true);
    expect(deepFreeze(3)).toBe(3);
    expect(deepFreeze(null)).toBeNull();
  });
});

describe('refinement helpers', () => {
  const sink = (): IssueSink & { issues: { path: PropertyKey[]; message: string }[] } => {
    const issues: { path: PropertyKey[]; message: string }[] = [];
    return { issues, addIssue: (issue) => issues.push(issue) };
  };

  it('checkUnique flags every repeat with its index', () => {
    const ctx = sink();
    checkUnique(['a', 'b', 'a', 'a'], (x) => x, ctx, ['items'], 'item');
    expect(ctx.issues).toEqual([
      { code: 'custom', path: ['items', 2], message: 'Duplicate item' },
      { code: 'custom', path: ['items', 3], message: 'Duplicate item' },
    ]);
    const clean = sink();
    checkUnique([1, 2, 3], (x) => x, clean, [], 'number');
    expect(clean.issues).toEqual([]);
  });

  it('checkSingletonId accepts the fixed id only', () => {
    const check = checkSingletonId(ID);
    const ok = sink();
    check({ id: ID }, ok);
    expect(ok.issues).toEqual([]);
    const wrong = sink();
    check({ id: 'other' }, wrong);
    expect(wrong.issues[0]?.path).toEqual(['id']);
  });
});

describe('write groups and merge units', () => {
  it('matches the §4.4 table', () => {
    expect(WRITE_GROUPS).toEqual({
      diaryEntries: {
        'g:placement': ['day', 'loggedAt', 'sectionId'],
        'g:nutrition': [
          'foodKey',
          'source',
          'name',
          'brand',
          'qty',
          'unit',
          'portionLabel',
          'per',
          'resolvedQty',
          'portions',
          'totals',
        ],
      },
      customFoods: {},
      recipes: {},
      savedMeals: {},
      waterLogs: { 'g:placement': ['day', 'loggedAt'] },
      dayStatus: {},
      bodyMetrics: { 'g:placement': ['day', 'loggedAt'], 'g:metric': ['kind', 'measure'] },
      checkIns: {},
      targets: {},
      settings: {},
      workouts: {
        'g:placement': ['day', 'startedAt'],
        'g:lifecycle': ['status', 'endedAt'],
        'g:source': ['routineId', 'programId', 'programDayIndex'],
      },
      sets: {},
      routines: {},
      programs: {},
      customExercises: {},
      exercisePrefs: { 'g:pause': ['progressionPaused', 'pausedReason'] },
    });
    expect(Object.keys(WRITE_GROUPS).sort()).toEqual([...TABLE_NAMES].sort());
    for (const groups of Object.values(WRITE_GROUPS)) {
      for (const group of Object.keys(groups)) expect(isGroupName(group)).toBe(true);
    }
    for (const name of TABLE_NAMES) {
      for (const field of TABLES[name].fieldNames) expect(isFieldName(field)).toBe(true);
    }
  });

  it('maps a field to its group, itself, deleted, or no unit', () => {
    expect(mergeUnitOf('diaryEntries', 'qty')).toBe('g:nutrition');
    expect(mergeUnitOf('bodyMetrics', 'kind')).toBe('g:metric');
    expect(mergeUnitOf('bodyMetrics', 'measure')).toBe('g:metric');
    expect(mergeUnitOf('diaryEntries', 'note')).toBe('note');
    expect(mergeUnitOf('diaryEntries', 'x_future')).toBe('x_future');
    expect(mergeUnitOf('diaryEntries', 'deleted')).toBe(DELETED_UNIT);
    for (const key of ['id', 'v', 'fieldHlc', 'hlc', 'updatedAt']) {
      expect(mergeUnitOf('diaryEntries', key)).toBeNull();
    }
    expect(mergeUnitOf('settings', 'freshnessResets')).toBe('freshnessResets');
    expect(mergeUnitOf('settings', 'gyms')).toBe('gyms');
    expect(mergeUnitOf('settings', 'training')).toBe('training');
    for (const field of ['routineId', 'programId', 'programDayIndex']) {
      expect(mergeUnitOf('workouts', field)).toBe('g:source');
    }
    expect(mergeUnitOf('workouts', 'gymAdapt')).toBe('gymAdapt');
    expect(mergeUnitOf('exercisePrefs', 'progressionPaused')).toBe('g:pause');
    expect(mergeUnitOf('exercisePrefs', 'pausedReason')).toBe('g:pause');
    expect(mergeUnitOf('exercisePrefs', 'restSec')).toBe('restSec');
  });

  it('lists group fields and unit keys', () => {
    expect(groupFields('workouts', 'g:lifecycle')).toEqual(['status', 'endedAt']);
    expect(groupFields('workouts', 'lifecycle')).toBeNull();
    expect(groupFields('workouts', 'status')).toBeNull();
    expect(groupFields('workouts', 'toString')).toBeNull();
    expect(unitKeys('workouts', 'g:lifecycle')).toEqual(['status', 'endedAt']);
    expect(unitKeys('workouts', 'notes')).toEqual(['notes']);
  });

  it('collects the units of a record: unknown fields alone, deleted alone, envelope left out', () => {
    const record = { ...envelope, day: 'd', loggedAt: 1, amount: {}, x_new: 1 };
    expect([...unitsOf('waterLogs', record)]).toEqual([
      ['deleted', ['deleted']],
      ['g:placement', ['day', 'loggedAt']],
      ['amount', ['amount']],
      ['x_new', ['x_new']],
    ]);
  });

  it('reads a unit value, with ABSENT for missing fields', () => {
    expect(unitValue('waterLogs', { day: 'd' }, 'g:placement')).toEqual({ day: 'd' });
    expect(unitValue('waterLogs', { day: 'd', loggedAt: null }, 'g:placement')).toEqual({
      day: 'd',
      loggedAt: null,
    });
    expect(unitValue('waterLogs', {}, 'g:placement')).toBe(ABSENT);
    expect(unitValue('waterLogs', { amount: null }, 'amount')).toBeNull();
    expect(unitValue('waterLogs', {}, 'amount')).toBe(ABSENT);
    expect(unitValue('waterLogs', Object.create({ amount: 1 }) as object, 'amount')).toBe(ABSENT);
  });

  it('every table defines version 1 and only names its own fields', () => {
    for (const name of TABLE_NAMES) {
      const def = TABLES[name];
      expect(def.name).toBe(name);
      expect(def.version).toBe(1);
      for (const key of Object.keys(def.defaults)) expect(def.fieldNames).toContain(key);
    }
  });
});
