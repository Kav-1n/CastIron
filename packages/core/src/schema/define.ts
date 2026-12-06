/**
 * Building blocks for the table modules in `schema/tables/`: the table definition type, `defineTable` (which checks
 * a definition's internal consistency when the module loads) and small refinement helpers.
 */
import type { z } from './zod.ts';
import { GROUP_PREFIX, isEnvelopeKey, isFieldName, isGroupName } from './envelope.ts';

/** Write groups of one table: group name (`g:` prefixed) → the fields that change together (§4.4). */
export type WriteGroups = Readonly<Record<string, readonly string[]>>;

/** Everything the data layer and the sync primitives need to know about one synced table (§4.9). */
export interface TableDef<
  N extends string = string,
  F extends z.ZodType = z.ZodType,
  R extends z.ZodType = z.ZodType,
> {
  /** The table (and Dexie store) name. */
  readonly name: N;
  /** The table's current schema version `v` (§4.7). */
  readonly version: number;
  /** Schema of the table fields alone, envelope excluded. */
  readonly fields: F;
  /** Schema of a full record: envelope plus table fields. */
  readonly record: R;
  /** The table's known field names, envelope excluded. */
  readonly fieldNames: readonly string[];
  /** The table's write groups (§4.4); `{}` when it has none. */
  readonly writeGroups: WriteGroups;
  /** The field that allows only one live record per value (§4.10), or null. */
  readonly logicalKey: string | null;
  /**
   * Values for fields a stored record may lack, applied on read by `applyDefaults` (§4.7). An additive change
   * (a new field) adds its default here instead of bumping `version`.
   */
  readonly defaults: Readonly<Record<string, unknown>>;
}

/** Deep-freezes a JSON-like value, so shared defaults cannot be mutated by accident. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/**
 * Declares a table. Checks, when the module loads, that the write groups, the logical key and the defaults
 * only name known fields, that no field sits in two groups, that every group name has the `g:` prefix and no
 * field name contains `:` (so groups and fields never share a `fieldHlc` key, now or in a later version), and
 * that no field is named like an envelope key. The returned definition's `record` schema also rejects a
 * `fieldHlc` key that is not one of the table's merge units: a grouped field's own name or an unknown group.
 */
export function defineTable<N extends string, F extends z.ZodType, R extends z.ZodType>(
  def: TableDef<N, F, R>,
): TableDef<N, F, R> {
  const fail = (message: string): never => {
    throw new Error(`Table ${def.name}: ${message}`);
  };
  if (!Number.isSafeInteger(def.version) || def.version < 1) fail('version must be an integer ≥ 1');
  const fields = new Set(def.fieldNames);
  if (fields.size !== def.fieldNames.length) fail('duplicate field name');
  for (const field of fields) {
    if (isEnvelopeKey(field)) fail(`field "${field}" is an envelope name`);
    if (!isFieldName(field)) fail(`field "${field}" contains ":" (reserved for group names)`);
  }
  const grouped = new Set<string>();
  for (const [group, members] of Object.entries(def.writeGroups)) {
    if (!isGroupName(group)) {
      fail(`group "${group}" must be named "${GROUP_PREFIX}<name>"`);
    }
    if (members.length === 0) fail(`group "${group}" is empty`);
    for (const member of members) {
      if (!fields.has(member)) fail(`group "${group}" names unknown field "${member}"`);
      if (grouped.has(member)) fail(`field "${member}" is in two groups`);
      grouped.add(member);
    }
  }
  if (def.logicalKey !== null && !fields.has(def.logicalKey)) {
    fail(`logical key "${def.logicalKey}" is not a field`);
  }
  for (const key of Object.keys(def.defaults)) {
    if (!fields.has(key)) fail(`default for unknown field "${key}"`);
  }
  deepFreeze(def.defaults);
  const groups = def.writeGroups;
  // In a current-version record, a fieldHlc key must be one of this table's merge units: a grouped field is
  // stamped under its group's name only, and a group must exist. Unknown plain names stay allowed (fields from a
  // newer client keep their own HLC). Otherwise merge would split a group or invent one (§4.4).
  const record = def.record.superRefine((value: unknown, ctx: IssueSink) => {
    const fieldHlc = (value as { fieldHlc?: unknown }).fieldHlc;
    if (typeof fieldHlc !== 'object' || fieldHlc === null) return;
    for (const key of Object.keys(fieldHlc)) {
      const unknownGroup = isGroupName(key) && !Object.hasOwn(groups, key);
      if (unknownGroup || grouped.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['fieldHlc', key],
          message: unknownGroup
            ? `"${key}" is not a write group of ${def.name}`
            : `"${key}" is in a write group; its HLC belongs under the group's name`,
        });
      }
    }
  });
  return Object.freeze({ ...def, record });
}

/** The minimal context `superRefine` passes that the helpers below need. */
export interface IssueSink {
  addIssue(issue: { code: 'custom'; path: PropertyKey[]; message: string }): void;
}

/**
 * Adds an issue for every item whose `keyOf` value repeats an earlier item's, for example two recipe
 * ingredients with the same `id`. `path` is the array's path.
 */
export function checkUnique<T>(
  items: readonly T[],
  keyOf: (item: T) => string | number,
  ctx: IssueSink,
  path: readonly PropertyKey[],
  what: string,
): void {
  const seen = new Set<string | number>();
  items.forEach((item, index) => {
    const key = keyOf(item);
    if (seen.has(key)) {
      ctx.addIssue({ code: 'custom', path: [...path, index], message: `Duplicate ${what}` });
    }
    seen.add(key);
  });
}

/** A record-level check that a singleton record (§4.1) has its fixed id. */
export function checkSingletonId(expected: string) {
  return (record: { id: string }, ctx: IssueSink): void => {
    if (record.id !== expected) {
      ctx.addIssue({ code: 'custom', path: ['id'], message: `This singleton's id is ${expected}` });
    }
  };
}
