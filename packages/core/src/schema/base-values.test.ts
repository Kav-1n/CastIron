/**
 * The zod-free values in `@castiron/core/schema/base` (B4c) are the ones the full barrel has always exported: the
 * same objects, the same table order, and the same read-time defaults as `registry.applyDefaults`.
 */
import { describe, expect, it } from 'vitest';
import * as base from './base.ts';
import * as schema from './index.ts';
import { applyDefaults, TABLES, type TableName } from './registry.ts';
import { SETTINGS_DEFAULTS } from './tables/settings.ts';
import { TARGETS_DEFAULTS } from './tables/targets.ts';

describe('schema/base values', () => {
  /** A deep copy of JSON-like defaults (core has no DOM or Node lib, so no `structuredClone`). */
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  it('lists the table names in §4.9 order, equal to the keys of TABLES', () => {
    expect(base.TABLE_NAMES).toEqual(Object.keys(TABLES));
    expect(schema.TABLE_NAMES).toBe(base.TABLE_NAMES);
    expect(Object.isFrozen(base.TABLE_NAMES)).toBe(true);
  });

  it('exports every value under the same name, and the same object, from @castiron/core/schema', () => {
    const barrel: Record<string, unknown> = schema;
    for (const [name, value] of Object.entries(base)) {
      expect(barrel[name], name).toBe(value);
    }
  });

  it('defines the singleton defaults once: the table modules and the table definitions use them', () => {
    expect(SETTINGS_DEFAULTS).toBe(base.SETTINGS_DEFAULTS);
    expect(TARGETS_DEFAULTS).toBe(base.TARGETS_DEFAULTS);
    expect(TABLES.settings.defaults).toBe(base.SETTINGS_DEFAULTS);
    expect(TABLES.targets.defaults).toBe(base.TARGETS_DEFAULTS);
  });

  it('keeps the defaults deep-frozen and valid for their tables', () => {
    expect(Object.isFrozen(base.SETTINGS_DEFAULTS.gyms.list[0].equipment)).toBe(true);
    expect(Object.isFrozen(base.TARGETS_DEFAULTS.macros)).toBe(true);
    expect(TABLES.settings.fields.safeParse(base.SETTINGS_DEFAULTS).success).toBe(true);
    expect(TABLES.targets.fields.safeParse(base.TARGETS_DEFAULTS).success).toBe(true);
  });

  const rows: Record<string, object> = {
    empty: {},
    'a tombstone': { id: base.SINGLETON_IDS.settings, deleted: true },
    'a partial row': {
      id: base.SINGLETON_IDS.settings,
      units: { mass: 'lb', length: 'in', volume: 'floz', energy: 'kcal' },
      profile: null,
      future: { kept: true },
    },
    'a full row': { ...copy(base.SETTINGS_DEFAULTS), ...copy(base.TARGETS_DEFAULTS) },
  };
  const singletons: [TableName, Readonly<Record<string, unknown>>][] = [
    ['settings', base.SETTINGS_DEFAULTS],
    ['targets', base.TARGETS_DEFAULTS],
  ];

  for (const [table, defaults] of singletons) {
    for (const [label, row] of Object.entries(rows)) {
      it(`applyDefaultsFrom matches applyDefaults('${table}') for ${label}`, () => {
        const fromBase = base.applyDefaultsFrom(defaults, row);
        const fromRegistry = applyDefaults(table, row);
        expect(fromBase).toEqual(fromRegistry);
        // Same identity rule: the row itself when nothing is missing, otherwise a copy.
        expect(fromBase === row).toBe(fromRegistry === row);
      });
    }
  }

  it('fills in fresh copies, so a caller cannot mutate the shared defaults', () => {
    const filled = base.applyDefaultsFrom(
      base.SETTINGS_DEFAULTS,
      {},
    ) as typeof base.SETTINGS_DEFAULTS;
    expect(filled.diary).not.toBe(base.SETTINGS_DEFAULTS.diary);
    expect(Object.isFrozen(filled.diary)).toBe(false);
  });
});
