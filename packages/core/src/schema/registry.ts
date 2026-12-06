/**
 * The registry of synced tables (ARCHITECTURE §4.9): name → definition, record parsing and read-time defaults.
 */
import type { z } from './zod.ts';
import { SINGLETON_IDS } from './common.ts';
import { Envelope } from './envelope.ts';
import { bodyMetrics } from './tables/bodyMetrics.ts';
import { checkIns } from './tables/checkIns.ts';
import { customExercises } from './tables/customExercises.ts';
import { customFoods } from './tables/customFoods.ts';
import { dayStatus } from './tables/dayStatus.ts';
import { diaryEntries } from './tables/diaryEntries.ts';
import { exercisePrefs } from './tables/exercisePrefs.ts';
import { programs } from './tables/programs.ts';
import { recipes } from './tables/recipes.ts';
import { routines } from './tables/routines.ts';
import { savedMeals } from './tables/savedMeals.ts';
import { sets } from './tables/sets.ts';
import { settings } from './tables/settings.ts';
import { targets } from './tables/targets.ts';
import { waterLogs } from './tables/waterLogs.ts';
import { workouts } from './tables/workouts.ts';

/** Every synced table, by name (§4.9). */
export const TABLES = Object.freeze({
  diaryEntries,
  customFoods,
  recipes,
  savedMeals,
  waterLogs,
  dayStatus,
  bodyMetrics,
  checkIns,
  targets,
  settings,
  workouts,
  sets,
  routines,
  programs,
  customExercises,
  exercisePrefs,
});

export type Tables = typeof TABLES;
/** The name of a synced table. */
export type TableName = keyof Tables;
/** A table's full record type: envelope plus fields. */
export type TableRecord<T extends TableName> = z.infer<Tables[T]['record']>;
/** A table's fields, envelope excluded. */
export type TableFields<T extends TableName> = z.infer<Tables[T]['fields']>;

/** All table names, in §4.9 order. */
export const TABLE_NAMES = Object.freeze(Object.keys(TABLES)) as readonly TableName[];

/** True when `name` is a synced table (for example a table name read from decrypted ciphertext). */
export function isTableName(name: string): name is TableName {
  return Object.hasOwn(TABLES, name);
}

/** The singleton tables and their fixed record ids (§4.1). */
export const SINGLETON_TABLES = Object.freeze({
  settings: SINGLETON_IDS.settings,
  targets: SINGLETON_IDS.targets,
}) satisfies Partial<Record<TableName, string>>;

/** Why a value is not a valid record: `invalid` (fails the schema) or `outdated` (`v` below current; upcast it). */
export type RecordParseErrorKind = 'invalid' | 'outdated';

/** A record failed validation. `issues` are Zod's, with paths into the record. */
export class RecordParseError extends Error {
  override readonly name = 'RecordParseError';
  readonly table: TableName;
  readonly kind: RecordParseErrorKind;
  readonly issues: readonly z.core.$ZodIssue[];

  constructor(table: TableName, kind: RecordParseErrorKind, issues: readonly z.core.$ZodIssue[]) {
    super(
      kind === 'outdated'
        ? `${table}: record version is below the current one; upcast it first`
        : `${table}: invalid record: ${issues
            .slice(0, 3)
            .map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`)
            .join('; ')}`,
    );
    this.table = table;
    this.kind = kind;
    this.issues = issues;
  }
}

/** The result of `parseRecord`. */
export type ParseRecordResult<T extends TableName> =
  /** A valid record of the current version. */
  | { ok: true; newer: false; record: TableRecord<T> }
  /**
   * A record from a newer client (`v` above this client's version, §4.7): only its envelope was checked. Merge
   * and store it raw, show it read-only and don't push it.
   */
  | { ok: true; newer: true; record: Envelope }
  | { ok: false; error: RecordParseError };

/**
 * Validates a local write, a pulled record after decryption, or an imported record (§4.1 "Validation").
 * Returns a typed result; it never throws for bad input. The returned record is Zod's copy, with unknown keys
 * preserved and, for a current-version record, the table's defaults filled in for fields it lacks
 * ({@link applyDefaults}, unstamped). Compare against that defaulted record, not the input, to detect a change.
 */
export function parseRecord<T extends TableName>(table: T, value: unknown): ParseRecordResult<T> {
  const def = TABLES[table];
  const envelope = Envelope.safeParse(value);
  if (!envelope.success) {
    return { ok: false, error: new RecordParseError(table, 'invalid', envelope.error.issues) };
  }
  if (envelope.data.v > def.version) return { ok: true, newer: true, record: envelope.data };
  if (envelope.data.v < def.version) {
    return { ok: false, error: new RecordParseError(table, 'outdated', []) };
  }
  // `record` is the table's own schema; the union over all tables is too wide for TypeScript to narrow.
  const schema = def.record as unknown as z.ZodType<TableRecord<T>>;
  // A current-version record may predate an additive field (§4.7): fill its default first. Defaults stay
  // unstamped (no fieldHlc entry), so an explicit write from another device still wins the merge.
  const parsed = schema.safeParse(applyDefaults(table, value as object));
  if (!parsed.success) {
    return { ok: false, error: new RecordParseError(table, 'invalid', parsed.error.issues) };
  }
  return { ok: true, newer: false, record: parsed.data };
}

function cloneJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cloneJson) as T;
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) out[key] = cloneJson(child);
    return out as T;
  }
  return value;
}

/**
 * Fills the fields a stored record lacks with the table's defaults (§4.7), for reads, which don't parse.
 * Present keys are never changed, including `null`s. Returns `record` itself when nothing is missing, otherwise
 * a shallow copy with fresh copies of the defaults.
 */
export function applyDefaults<R extends object>(table: TableName, record: R): R {
  let out: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(TABLES[table].defaults)) {
    if (!Object.hasOwn(record, key)) {
      const copy: Record<string, unknown> = out ?? { ...(record as Record<string, unknown>) };
      copy[key] = cloneJson(value);
      out = copy;
    }
  }
  return (out ?? record) as R;
}
