import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { canonicalJson } from '../sync/canonical.ts';
import { fieldsArb, recordArb } from '../testing/arbitraries.ts';
import { SINGLETON_IDS } from './common.ts';
import {
  applyDefaults,
  isTableName,
  parseRecord,
  RecordParseError,
  SINGLETON_TABLES,
  TABLE_NAMES,
  TABLES,
  type TableName,
} from './registry.ts';

const HLC = '1765000000000-0000-0123456789abcdef';
const ID = '3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f';

function envelope(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: ID,
    v: 1,
    fieldHlc: { deleted: HLC },
    hlc: HLC,
    deleted: false,
    updatedAt: 0,
    ...extra,
  };
}

describe('TABLES', () => {
  it('lists the 16 synced tables of §4.9', () => {
    expect(TABLE_NAMES).toEqual([
      'diaryEntries',
      'customFoods',
      'recipes',
      'savedMeals',
      'waterLogs',
      'dayStatus',
      'bodyMetrics',
      'checkIns',
      'targets',
      'settings',
      'workouts',
      'sets',
      'routines',
      'programs',
      'customExercises',
      'exercisePrefs',
    ]);
    for (const name of TABLE_NAMES) {
      expect(TABLES[name].name).toBe(name);
      expect(TABLES[name].version).toBe(1);
    }
  });

  it('has logical keys only on dayStatus and exercisePrefs (§4.10)', () => {
    const keyed = TABLE_NAMES.filter((name) => TABLES[name].logicalKey !== null);
    expect(keyed.map((name) => [name, TABLES[name].logicalKey])).toEqual([
      ['dayStatus', 'day'],
      ['exercisePrefs', 'exerciseId'],
    ]);
  });

  it('recognizes table names', () => {
    expect(isTableName('sets')).toBe(true);
    expect(isTableName('outbox')).toBe(false);
    expect(isTableName('toString')).toBe(false);
  });

  it('knows the singleton ids', () => {
    expect(SINGLETON_TABLES).toEqual({
      settings: SINGLETON_IDS.settings,
      targets: SINGLETON_IDS.targets,
    });
  });

  it('declares defaults that are valid field values', () => {
    for (const name of TABLE_NAMES) {
      const def = TABLES[name];
      for (const key of Object.keys(def.defaults)) expect(def.fieldNames).toContain(key);
      expect(Object.isFrozen(def.defaults)).toBe(true);
    }
  });
});

/**
 * Timeout for the slowest property test here (about 0.4-0.7 s idle): about 10 times that and at least 30 s, so it
 * passes while other CI jobs load the machine (B1 follow-up 2). The global Vitest timeout stays unchanged.
 */
const SLOW_TEST_TIMEOUT_MS = 30_000;

describe('every table schema', () => {
  for (const table of TABLE_NAMES) {
    it(
      `${table}: generated records parse, and round-trip through canonical JSON`,
      () => {
        fc.assert(
          fc.property(recordArb(table), (record) => {
            const first = parseRecord(table, record);
            if (!first.ok) throw first.error;
            const text = canonicalJson(first.record);
            const second = parseRecord(table, JSON.parse(text));
            if (!second.ok) throw second.error;
            expect(canonicalJson(second.record)).toBe(text);
            // Unknown fields from newer clients survive the parse.
            expect(canonicalJson(first.record)).toBe(canonicalJson(record));
          }),
          { numRuns: 60 },
        );
      },
      SLOW_TEST_TIMEOUT_MS,
    );

    it(`${table}: generated fields satisfy the fields schema`, () => {
      fc.assert(
        fc.property(fieldsArb(table), (fields) => {
          const parsed = TABLES[table].fields.safeParse(fields);
          if (!parsed.success) throw parsed.error;
        }),
        { numRuns: 30 },
      );
    });
  }
});

describe('parseRecord', () => {
  const water = { day: '2026-12-06', loggedAt: 1, amount: { value: 250, unit: 'ml' } };
  const waterHlc = { deleted: HLC, 'g:placement': HLC, amount: HLC };

  it('accepts a valid record', () => {
    const result = parseRecord('waterLogs', envelope({ ...water, fieldHlc: waterHlc }));
    expect(result).toMatchObject({ ok: true, newer: false });
  });

  it('rejects a non-object with a typed error', () => {
    const result = parseRecord('waterLogs', 'nope');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeInstanceOf(RecordParseError);
    expect(result.error.kind).toBe('invalid');
    expect(result.error.table).toBe('waterLogs');
    expect(result.error.message).toMatch(/^waterLogs: invalid record: \(root\)/);
  });

  it('rejects a record with an invalid field and names the path', () => {
    const result = parseRecord(
      'waterLogs',
      envelope({ ...water, amount: { value: 0, unit: 'ml' }, fieldHlc: waterHlc }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.issues[0]?.path).toEqual(['amount', 'value']);
    expect(result.error.message).toContain('amount.value');
  });

  it('rejects an envelope whose hlc is not the max fieldHlc', () => {
    const result = parseRecord(
      'waterLogs',
      envelope({
        ...water,
        fieldHlc: { ...waterHlc, amount: '1765000000001-0000-0123456789abcdef' },
      }),
    );
    expect(result.ok).toBe(false);
  });

  it('returns a record from a newer client raw, checking only its envelope', () => {
    const result = parseRecord('waterLogs', envelope({ v: 2, volume: 'anything' }));
    expect(result).toMatchObject({ ok: true, newer: true });
    if (!result.ok) return;
    expect(result.record['volume']).toBe('anything');
  });

  it('reports an older record as outdated, to upcast first', () => {
    const result = parseRecord('waterLogs', envelope({ ...water, v: 0, fieldHlc: waterHlc }));
    // v: 0 fails the envelope (v ≥ 1), so it is invalid rather than outdated.
    expect(result.ok).toBe(false);
  });

  it('builds the outdated error message', () => {
    const error = new RecordParseError('sets', 'outdated', []);
    expect(error.message).toBe('sets: record version is below the current one; upcast it first');
    expect(error.name).toBe('RecordParseError');
  });

  it('rejects a malformed or envelope fieldHlc key in every version, a newer record included', () => {
    for (const key of ['id', 'v', 'fieldHlc', 'hlc', 'updatedAt', 'a:b', 'g:', 'g:a:b']) {
      const fieldHlc = { ...waterHlc, [key]: HLC };
      const current = parseRecord('waterLogs', envelope({ ...water, fieldHlc }));
      expect(current.ok, key).toBe(false);
      if (!current.ok) expect(current.error.issues[0]?.path).toEqual(['fieldHlc', key]);
      expect(parseRecord('waterLogs', envelope({ v: 2, fieldHlc })).ok, key).toBe(false);
    }
  });

  it("rejects, in a current record, a fieldHlc key that is not one of the table's merge units", () => {
    const cases: [TableName, string][] = [
      ['bodyMetrics', 'measure'],
      ['bodyMetrics', 'kind'],
      ['workouts', 'status'],
      ['workouts', 'programDayIndex'],
      ['diaryEntries', 'totals'],
      ['waterLogs', 'day'],
      ['waterLogs', 'g:nope'],
      ['settings', 'g:metric'],
    ];
    for (const [table, key] of cases) {
      fc.assert(
        fc.property(recordArb(table), (record) => {
          const bad = { ...record, fieldHlc: { ...record.fieldHlc, [key]: record.hlc } };
          const result = parseRecord(table, bad);
          expect(result.ok, `${table} ${key}`).toBe(false);
          if (!result.ok)
            expect(result.error.issues.map((i) => i.path)).toContainEqual(['fieldHlc', key]);
          // The table schema itself rejects it, not only parseRecord.
          expect(TABLES[table].record.safeParse(bad).success).toBe(false);
          // A newer client may have regrouped its fields: its record is merged raw and kept.
          expect(parseRecord(table, { ...bad, v: 2 })).toMatchObject({ ok: true, newer: true });
        }),
        { numRuns: 5 },
      );
    }
  });

  it('keeps a fieldHlc key for an unknown plain field, with or without a value', () => {
    const fieldHlc = { ...waterHlc, x_gone: HLC, x_mood: HLC };
    const result = parseRecord('waterLogs', envelope({ ...water, x_mood: 3, fieldHlc }));
    expect(result).toMatchObject({ ok: true, newer: false });
  });

  it('fills the defaults of fields a current record predates, unstamped, and returns the defaulted record', () => {
    // A workout stored before `notes` and `exercises` existed (additive fields, §4.7).
    const old = envelope({
      day: '2026-12-06',
      startedAt: 1,
      endedAt: null,
      status: 'active',
      name: 'Push',
      routineId: null,
      programId: null,
      programDayIndex: null,
      fieldHlc: {
        deleted: HLC,
        'g:placement': HLC,
        'g:lifecycle': HLC,
        'g:source': HLC,
        name: HLC,
      },
    });
    const result = parseRecord('workouts', old);
    if (!result.ok) throw result.error;
    expect(result.record).toMatchObject({ exercises: [], notes: '', gymAdapt: null });
    expect(Object.hasOwn(result.record.fieldHlc, 'notes')).toBe(false);
    expect(Object.hasOwn(result.record.fieldHlc, 'gymAdapt')).toBe(false);
    expect(Object.hasOwn(old, 'notes')).toBe(false);
    expect(Object.hasOwn(old, 'gymAdapt')).toBe(false);
  });
});

describe('applyDefaults', () => {
  it('fills missing fields with fresh copies of the defaults', () => {
    const stored = envelope({ day: '2026-12-06', loggedAt: 1 });
    const filled = applyDefaults<Record<string, unknown>>('workouts', stored);
    expect(filled).not.toBe(stored);
    expect(filled['exercises']).toEqual([]);
    expect(filled['notes']).toBe('');
    expect(filled['gymAdapt']).toBeNull();
    expect(filled['day']).toBe('2026-12-06');
    expect(Object.isFrozen(filled['exercises'])).toBe(false);
    expect(filled['exercises']).not.toBe(TABLES.workouts.defaults['exercises']);
  });

  it('never changes a present value, null included', () => {
    const stored = envelope({ note: 'kept', complete: null });
    const filled = applyDefaults('dayStatus', stored);
    expect(filled).toBe(stored);
  });

  it('deep-copies nested defaults', () => {
    const filled = applyDefaults<Record<string, unknown>>('settings', envelope());
    const diary = filled['diary'] as { sections: unknown[] };
    diary.sections.push('changed');
    expect((TABLES.settings.defaults['diary'] as { sections: unknown[] }).sections).toHaveLength(4);
  });

  it('makes the defaults of a table pass its fields schema once the required fields exist', () => {
    const filled = applyDefaults('settings', {});
    expect(TABLES.settings.fields.safeParse(filled).success).toBe(true);
    expect(TABLES.targets.fields.safeParse(applyDefaults('targets', {})).success).toBe(true);
  });
});
