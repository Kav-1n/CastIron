/**
 * Merge units and write groups (ARCHITECTURE §4.4). `fieldHlc` keys are merge-unit names: the write-group name
 * (always `g:` prefixed, for example `g:placement`) for a field in a group, otherwise the field name. Field names
 * never contain `:`, so the two never collide. Unknown fields (from newer clients) are units named after
 * themselves, and `deleted` is always its own unit. Envelope fields other than `deleted` are not units.
 */
import { DELETED_UNIT, isEnvelopeKey, isGroupName, isUnitName } from './envelope.ts';
import type { WriteGroups } from './define.ts';
import { TABLES, TABLE_NAMES, type TableName, type Tables } from './registry.ts';

/** The write groups of every table (§4.4): table → group → fields that change together. */
export const WRITE_GROUPS = Object.freeze(
  Object.fromEntries(TABLE_NAMES.map((name) => [name, TABLES[name].writeGroups])),
) as { readonly [T in TableName]: Tables[T]['writeGroups'] };

/** field → group name, per table. */
const GROUP_OF = new Map<TableName, ReadonlyMap<string, string>>(
  TABLE_NAMES.map((name) => {
    const groups: WriteGroups = TABLES[name].writeGroups;
    const map = new Map<string, string>();
    for (const [group, fields] of Object.entries(groups)) {
      for (const field of fields) map.set(field, group);
    }
    return [name, map];
  }),
);

/**
 * The merge unit a top-level record key belongs to: its write group, `deleted` for the tombstone flag, the key
 * itself for any other field (known or unknown), or null for the envelope fields that are not units.
 */
export function mergeUnitOf(table: TableName, field: string): string | null {
  if (field === DELETED_UNIT) return DELETED_UNIT;
  if (isEnvelopeKey(field)) return null;
  return GROUP_OF.get(table)?.get(field) ?? field;
}

/** The fields of one write group of a table, or null when `unit` is not a group of that table. */
export function groupFields(table: TableName, unit: string): readonly string[] | null {
  const groups: WriteGroups = TABLES[table].writeGroups;
  return Object.hasOwn(groups, unit) ? (groups[unit] ?? null) : null;
}

/**
 * True when `key` names a merge unit of `table`'s current version: `deleted`, one of its write groups, or a field
 * name outside every group (known or unknown). False for envelope keys, malformed names, unknown groups and a
 * grouped field's own name, which the current record schema rejects as `fieldHlc` keys (§4.4).
 */
export function isMergeUnit(table: TableName, key: string): boolean {
  if (!isUnitName(key)) return false;
  if (isGroupName(key)) return groupFields(table, key) !== null;
  return mergeUnitOf(table, key) === key;
}

/** The record keys that make up a merge unit: a group's fields, or the unit name itself. */
export function unitKeys(table: TableName, unit: string): readonly string[] {
  return groupFields(table, unit) ?? [unit];
}

/** Marks an absent unit value in {@link unitValue}; distinct from every JSON value, `null` included. */
export const ABSENT: unique symbol = Symbol('absent');

/**
 * A merge unit's value in `record`: for a group, an object of the group's fields the record has (absent when it
 * has none); otherwise the field's value. Absent keys give {@link ABSENT}.
 */
export function unitValue(table: TableName, record: object, unit: string): unknown {
  const source = record as Readonly<Record<string, unknown>>;
  const fields = groupFields(table, unit);
  if (fields === null) return Object.hasOwn(source, unit) ? source[unit] : ABSENT;
  const value: Record<string, unknown> = {};
  let present = false;
  for (const field of fields) {
    if (Object.hasOwn(source, field)) {
      value[field] = source[field];
      present = true;
    }
  }
  return present ? value : ABSENT;
}

/**
 * The merge units present in `record`: unit name → the record's keys in that unit, in key order. Unknown fields
 * are their own unit; `deleted` is its own unit; other envelope fields are left out.
 */
export function unitsOf(table: TableName, record: object): Map<string, string[]> {
  const units = new Map<string, string[]>();
  for (const key of Object.keys(record)) {
    const unit = mergeUnitOf(table, key);
    if (unit === null) continue;
    const keys = units.get(unit);
    if (keys === undefined) units.set(unit, [key]);
    else keys.push(key);
  }
  return units;
}
