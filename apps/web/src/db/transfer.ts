/**
 * Export and import (ARCHITECTURE §5.5). B8 builds the screens; this module only produces and consumes text.
 *
 * - JSON export: `{format: 'castiron-export', version: 1, exportedAt, app: {version}, tables: {<table>: records}}`,
 *   stored envelopes included (so an import can merge), tombstones excluded.
 * - Import: every record is Zod-validated, then merged by id into the stored record (`putMergedMany` with
 *   `mergeStored`, batches of 500), with no new stamps. Changed records go to the outbox when `syncState.identity`
 *   exists. Logical keys (`dayStatus`, `exercisePrefs`) are deduped afterwards; a record whose key would then merge
 *   into a record over `MAX_RECORD_BYTES` is rejected first (folded in memory against the stored rows of its key).
 *   Importing the same file twice changes nothing. A record that fails validation is reported and skipped; the rest
 *   is imported. Bad input never makes `importData` throw.
 * - Import guards beyond the schema, because import merges without stamping (S1 review, issue 16): a record over
 *   `MAX_RECORD_BYTES` would block sync on 413, and an id in two tables would overwrite itself on the server (records
 *   are keyed by id alone; the table travels inside the ciphertext). So a record is rejected when it is too large,
 *   when its id appears in more than one table of the file, or when its id already exists (live or tombstoned) in a
 *   different synced table on this device.
 * - CSV: `sets.csv`, `diary.csv`, `body.csv` with ISO dates, the user's display units, RFC 4180 quoting and
 *   formula-injection protection.
 *
 * Diagnostics get counts only, never record content (§17).
 */
import {
  SINGLETON_IDS,
  MAX_RECORD_BYTES,
  NUTRIENT_KEYS,
  TABLES,
  parseRecord,
  RecordParseError,
  toCm,
  toKg,
  type Envelope,
  type TableName,
  type TableRecord,
} from '@castiron/core/schema';
import {
  canonicalByteLength,
  dedupeLogicalKeys,
  merge as mergeRecords,
  RecordTooLargeError,
} from '@castiron/core/sync';
import type { Table } from 'dexie';
import { cmToIn, kcalToKj, kgToLb } from '@castiron/core/units';
import { errorCode, log } from '../lib/log.ts';
import { getDb } from './open.ts';
import { settingsFrom, type SettingsValue } from './read/settings.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb } from './schema.ts';
import { putMany, putMergedMany, type WriteOp } from './write.ts';

// --- JSON export ----------------------------------------------------------------------------------------------------

export const EXPORT_FORMAT = 'castiron-export';
export const EXPORT_VERSION = 1;

/** The export file (§5.5). `tables` holds every synced table, each with its live stored envelopes in id order. */
export interface ExportFile {
  readonly format: typeof EXPORT_FORMAT;
  readonly version: typeof EXPORT_VERSION;
  /** ISO 8601 timestamp. */
  readonly exportedAt: string;
  readonly app: { readonly version: string };
  readonly tables: { readonly [T in TableName]: readonly Envelope[] };
}

export interface ExportResult {
  /** `castiron-export-YYYY-MM-DD.json`, in the device's local date. */
  readonly filename: string;
  /** The JSON text. */
  readonly text: string;
  /** Live records exported per table. */
  readonly counts: Readonly<Record<TableName, number>>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** `YYYY-MM-DD` in the device's local time zone. */
export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Builds the JSON export from one read transaction over every synced table, so the file is a consistent snapshot.
 * `now` is for tests.
 */
export async function exportData(
  options: { readonly appVersion: string; readonly now?: number },
  db: CastironDb = getDb(),
): Promise<ExportResult> {
  const now = options.now ?? Date.now();
  const tables = await db.transaction('r', [...SYNCED_TABLES], async () => {
    const out: Partial<Record<TableName, Envelope[]>> = {};
    for (const table of SYNCED_TABLES) {
      const rows = (await syncedTable(db, table).toArray()) as unknown as Envelope[];
      out[table] = rows.filter((r) => !r.deleted);
    }
    return out as Record<TableName, Envelope[]>;
  });
  const counts = {} as Record<TableName, number>;
  for (const table of SYNCED_TABLES) counts[table] = tables[table].length;
  const file: ExportFile = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date(now).toISOString(),
    app: { version: options.appVersion },
    tables,
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  log('info', 'transfer', 'export.json', { records: total });
  return {
    filename: `castiron-export-${localDate(now)}.json`,
    text: JSON.stringify(file),
    counts,
  };
}

// --- JSON import ----------------------------------------------------------------------------------------------------

/** Records merged per transaction (§5.5). */
export const IMPORT_BATCH = 500;
/** The largest import accepted, in UTF-16 code units of the text (about 100 MB). */
export const IMPORT_MAX_CHARS = 100_000_000;
/** At most this many failures are listed in the report; `failedTotal` counts all of them. */
export const IMPORT_MAX_FAILURES_LISTED = 1000;
const MESSAGE_MAX = 200;

/** Why a whole file was rejected (nothing imported). */
export type ImportErrorCode =
  /** Larger than {@link IMPORT_MAX_CHARS}. */
  | 'tooLarge'
  /** Not valid JSON. */
  | 'notJson'
  /** Valid JSON, but not a Castiron export (`format` missing or different). */
  | 'notExport'
  /** A Castiron export of a format version this app can't read. */
  | 'unsupportedVersion'
  /** `tables` is missing, or not an object of arrays. */
  | 'badTables';

/** A record that was not imported. `message` is the first validation issues, in `path: message` form. */
export interface ImportFailure {
  readonly table: TableName;
  /** Index of the record in `tables[table]` of the file. */
  readonly index: number;
  /** The record's id when it had a string one. */
  readonly id: string | null;
  readonly message: string;
}

export interface ImportReport {
  /** False when the whole file was rejected; then nothing was written. */
  readonly ok: boolean;
  readonly error?: ImportErrorCode;
  /** Records whose stored row changed. */
  readonly imported: number;
  /** Valid records that changed nothing (already present, or older than what is stored). */
  readonly unchanged: number;
  /** Records skipped because they failed validation (at most {@link IMPORT_MAX_FAILURES_LISTED} listed). */
  readonly failed: readonly ImportFailure[];
  readonly failedTotal: number;
  /** Keys of `tables` that are not synced tables of this app; skipped. */
  readonly unknownTables: readonly string[];
  /** Duplicate logical-key records removed by the dedupe step (§4.10). */
  readonly deduped: number;
  /** Imported records with an HLC more than 24 h in the future (§4.3). */
  readonly future: number;
}

function rejected(error: ImportErrorCode): ImportReport {
  return {
    ok: false,
    error,
    imported: 0,
    unchanged: 0,
    failed: [],
    failedTotal: 0,
    unknownTables: [],
    deduped: 0,
    future: 0,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const SYNCED_TABLE_SET: ReadonlySet<string> = new Set(SYNCED_TABLES);

function isSyncedTable(name: string): name is TableName {
  return SYNCED_TABLE_SET.has(name);
}

function recordId(value: unknown): string | null {
  if (!isPlainObject(value)) return null;
  const id = Object.hasOwn(value, 'id') ? value['id'] : undefined;
  return typeof id === 'string' ? id.slice(0, 64) : null;
}

/**
 * A short message for an invalid record: up to three Zod issues as `path: message` (the table name left out, since
 * the report has it), or the error's message (an outdated record, a record that can't be upcast).
 */
function failureMessage(error: Error): string {
  const message =
    error instanceof RecordParseError && error.issues.length > 0
      ? error.issues
          .slice(0, 3)
          .map((issue) => {
            const path = issue.path.map(String).join('.');
            return path === '' ? issue.message : `${path}: ${issue.message}`;
          })
          .join('; ')
      : error.message;
  return message.length > MESSAGE_MAX ? `${message.slice(0, MESSAGE_MAX - 1)}…` : message;
}

/** The failure message of a record whose id appears in another table of the same file. */
export const IMPORT_ID_IN_FILE_TABLES = 'id appears in more than one table of the file';
/** The failure message of a record whose id already belongs to another table on this device. */
export const IMPORT_ID_IN_LOCAL_TABLE = 'id already exists in another table on this device';

/**
 * Ids that appear in more than one table of the file. Every record with a string id counts, valid or not, so a
 * record is never imported next to a same-id record of another table that the file also claims.
 */
function idsInSeveralTables(tables: ReadonlyMap<TableName, readonly unknown[]>): Set<string> {
  const firstTable = new Map<string, TableName>();
  const conflicts = new Set<string>();
  for (const [table, records] of tables) {
    for (const record of records) {
      if (!isPlainObject(record) || !Object.hasOwn(record, 'id')) continue;
      const id = record['id'];
      if (typeof id !== 'string') continue;
      const seen = firstTable.get(id);
      if (seen === undefined) firstTable.set(id, table);
      else if (seen !== table) conflicts.add(id);
    }
  }
  return conflicts;
}

/** Which of `ids` exist, live or tombstoned, in a synced table other than `table` (primary-key reads only). */
async function idsInOtherTables(
  db: CastironDb,
  table: TableName,
  ids: readonly string[],
): Promise<Set<string>> {
  const others = SYNCED_TABLES.filter((t) => t !== table);
  return db.transaction('r', others, async () => {
    const found = new Set<string>();
    for (const other of others) {
      const keys = await syncedTable(db, other).where(':id').anyOf(ids).primaryKeys();
      for (const key of keys) found.add(key);
    }
    return found;
  });
}

/** Tables whose live rows share a logical key (§4.10). */
const LOGICAL_KEY_TABLES = SYNCED_TABLES.filter((t) => TABLES[t].logicalKey !== null);

/** The failure message of a logical-key record whose key would merge into a record over the size limit. */
export const IMPORT_KEY_TOO_LARGE =
  'merging it with the other records of its logical key would exceed the record size limit';

/** A record's value at `field` when it is a string (logical keys are strings), else null. */
function stringField(record: Envelope | undefined, field: string): string | null {
  if (record === undefined) return null;
  const value: unknown = (record as unknown as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : null;
}

/**
 * What `putMergedMany` (with `mergeStored`, `enqueue` and `onInvalid: 'skip'`) would store for `incoming` over
 * `prev`, or null when it would skip it (merge or parse failure, not plain JSON, too large).
 */
function foldIncoming(
  table: TableName,
  prev: Envelope | undefined,
  incoming: Envelope,
): Envelope | null {
  try {
    const merged = prev === undefined ? incoming : mergeRecords(table, prev, incoming);
    const parsed = parseRecord(table, merged);
    if (!parsed.ok || canonicalByteLength(parsed.record) > MAX_RECORD_BYTES) return null;
    return parsed.record;
  } catch {
    return null;
  }
}

/**
 * Logical-key tables (§4.10): the records of `batch` (by position) whose import would make the dedupe merge their
 * key into a record over `MAX_RECORD_BYTES`, which could be neither stored by the dedupe nor pushed. The batch is
 * folded into the stored rows in memory, in file order, the way `putMergedMany` and `dedupeLogicalKeys` will do it;
 * a record that would push the merged winner of its key (old or new) over the limit is rejected and left out, so
 * the later records see the state without it. Records are kept greedily: the first ones that fit are imported.
 */
async function oversizedKeyRecords(
  db: CastironDb,
  table: TableName,
  batch: readonly { readonly record: Envelope }[],
): Promise<Set<number>> {
  const rejectedAt = new Set<number>();
  const keyField = TABLES[table].logicalKey;
  if (keyField === null) return rejectedAt;
  const tbl = syncedTable(db, table) as unknown as Table<Envelope, string>;
  // The stored rows that can join a touched group: the rows of every incoming id, and every row holding a key that
  // an incoming record or one of those rows holds (a merge takes its key from one of the two).
  const rows = await db.transaction('r', [table], async () => {
    const ids = [...new Set(batch.map((b) => b.record.id))];
    const byId = (await tbl.bulkGet(ids)).filter((r): r is Envelope => r !== undefined);
    const keys = new Set<string>();
    for (const r of [...byId, ...batch.map((b) => b.record)]) {
      const key = stringField(r, keyField);
      if (key !== null) keys.add(key);
    }
    const keyed =
      keys.size === 0
        ? []
        : await tbl
            .where(keyField)
            .anyOf([...keys])
            .toArray();
    return [...keyed, ...byId];
  });

  const view = new Map<string, Envelope>();
  const idsByKey = new Map<string, Set<string>>();
  const place = (id: string, record: Envelope | undefined): void => {
    const old = stringField(view.get(id), keyField);
    if (old !== null) idsByKey.get(old)?.delete(id);
    if (record === undefined) {
      view.delete(id);
      return;
    }
    view.set(id, record);
    const key = stringField(record, keyField);
    if (key === null) return;
    let ids = idsByKey.get(key);
    if (ids === undefined) idsByKey.set(key, (ids = new Set()));
    ids.add(id);
  };
  const fits = (key: string | null): boolean => {
    if (key === null) return true;
    const live = [...(idsByKey.get(key) ?? [])]
      .map((id) => view.get(id) as Envelope)
      .filter((r) => !r.deleted);
    if (live.length < 2) return true;
    for (const group of dedupeLogicalKeys(table, live)) {
      const parsed = parseRecord(table, group.winner);
      if (canonicalByteLength(parsed.ok ? parsed.record : group.winner) > MAX_RECORD_BYTES)
        return false;
    }
    return true;
  };

  for (const r of rows) place(r.id, r);
  for (const [position, { record }] of batch.entries()) {
    const prev = view.get(record.id);
    const next = foldIncoming(table, prev, record);
    // putMergedMany will skip it too (and report it when it's invalid); the stored row stays.
    if (next === null) continue;
    place(record.id, next);
    let ok: boolean;
    try {
      ok = fits(stringField(next, keyField)) && fits(stringField(prev, keyField));
    } catch {
      ok = false;
    }
    if (!ok) {
      place(record.id, prev);
      rejectedAt.add(position);
    }
  }
  return rejectedAt;
}

/**
 * Logical-key dedupe of one table (§4.10), in one transaction: the merged winner of each key is stored with
 * `putMerged` semantics (enqueued), and each loser is deleted with a normal stamp. Returns the losers deleted.
 * A winner that can't be stored (over `MAX_RECORD_BYTES`; import rejects the records that would cause it, so only a
 * concurrent write can) leaves its group as it is rather than failing the import.
 */
async function dedupeTable(db: CastironDb, table: TableName): Promise<number> {
  return db.transaction('rw', [table, 'outbox', 'meta', 'syncState'], async () => {
    const rows = (await syncedTable(db, table).toArray()) as unknown as Envelope[];
    const groups = dedupeLogicalKeys(table, rows);
    const changed = groups.filter((g) => g.changed);
    const result = await putMergedMany(
      table,
      changed.map((g) => g.winner),
      { enqueue: true, onInvalid: 'skip' },
      db,
    );
    const skipped = new Set(result.invalid.map(({ index }) => changed[index]?.key));
    if (skipped.size > 0) log('warn', 'transfer', 'import.dedupeSkipped', { keys: skipped.size });
    const removes: WriteOp[] = groups
      .filter((g) => !skipped.has(g.key))
      .flatMap((g) => g.losers.map((l) => ({ op: 'remove' as const, table, id: l.id })));
    await putMany(removes, db);
    return removes.length;
  });
}

/**
 * Imports an export file (the text, or an already parsed value). Never throws for bad input: the report says what
 * happened. A structurally bad file (see {@link ImportErrorCode}) imports nothing; otherwise every valid record is
 * merged and each invalid one is listed in `failed`.
 */
export async function importData(input: unknown, db: CastironDb = getDb()): Promise<ImportReport> {
  let value: unknown = input;
  if (typeof input === 'string') {
    if (input.length > IMPORT_MAX_CHARS) return rejected('tooLarge');
    try {
      value = JSON.parse(input) as unknown;
    } catch {
      return rejected('notJson');
    }
  }
  if (!isPlainObject(value) || value['format'] !== EXPORT_FORMAT) return rejected('notExport');
  if (value['version'] !== EXPORT_VERSION) return rejected('unsupportedVersion');
  const rawTables = Object.hasOwn(value, 'tables') ? value['tables'] : undefined;
  if (!isPlainObject(rawTables)) return rejected('badTables');

  // Collect into a Map keyed by known table names only, so keys such as `__proto__` or `constructor` are never used
  // to index an object.
  const tables = new Map<TableName, readonly unknown[]>();
  const unknownTables: string[] = [];
  for (const key of Object.keys(rawTables)) {
    if (!isSyncedTable(key)) {
      unknownTables.push(key.slice(0, 64));
      continue;
    }
    const records = rawTables[key];
    if (!Array.isArray(records)) return rejected('badTables');
    tables.set(key, records);
  }

  const inSeveralTables = idsInSeveralTables(tables);
  const failed: ImportFailure[] = [];
  let failedTotal = 0;
  const fail = (table: TableName, index: number, record: unknown, error: Error): void => {
    failedTotal += 1;
    if (failed.length < IMPORT_MAX_FAILURES_LISTED) {
      failed.push({ table, index, id: recordId(record), message: failureMessage(error) });
    }
  };

  let imported = 0;
  let unchanged = 0;
  let future = 0;
  let deduped = 0;
  const changedTables = new Set<TableName>();
  try {
    // Registry order (§4.9), so parents come before the records that point at them.
    for (const table of SYNCED_TABLES) {
      const records = tables.get(table);
      if (records === undefined) continue;
      // Validate first, so the batches hold only records that can be written.
      const valid: { index: number; record: Envelope }[] = [];
      for (const [index, record] of records.entries()) {
        // Anything thrown while checking one record (a value canonical JSON refuses, such as `undefined`, `NaN`, a
        // `Date` or a cycle in an already parsed input; nesting too deep for the stack) fails that record only.
        try {
          const parsed = parseRecord(table, record);
          if (!parsed.ok) {
            fail(table, index, record, parsed.error);
            continue;
          }
          const bytes = canonicalByteLength(parsed.record);
          if (bytes > MAX_RECORD_BYTES) {
            fail(table, index, record, new RecordTooLargeError(table, bytes));
          } else if (inSeveralTables.has(parsed.record.id)) {
            fail(table, index, record, new Error(IMPORT_ID_IN_FILE_TABLES));
          } else {
            valid.push({ index, record: parsed.record });
          }
        } catch (err) {
          fail(table, index, record, err instanceof Error ? err : new Error('invalid record'));
        }
      }
      for (let start = 0; start < valid.length; start += IMPORT_BATCH) {
        const slice = valid.slice(start, start + IMPORT_BATCH);
        // Checked right before the batch's write. Another tab could only race this with a freshly generated id, which
        // never matches an imported one.
        const taken = await idsInOtherTables(
          db,
          table,
          slice.map((b) => b.record.id),
        );
        const free = slice.filter((b) => {
          if (!taken.has(b.record.id)) return true;
          fail(table, b.index, b.record, new Error(IMPORT_ID_IN_LOCAL_TABLE));
          return false;
        });
        // Logical-key tables: refuse the records that would make the dedupe below build a record over the limit.
        const oversized = await oversizedKeyRecords(db, table, free);
        const batch = free.filter((b, position) => {
          if (!oversized.has(position)) return true;
          fail(table, b.index, b.record, new Error(IMPORT_KEY_TOO_LARGE));
          return false;
        });
        if (batch.length === 0) continue;
        const result = await putMergedMany(
          table,
          batch.map((b) => b.record),
          { enqueue: true, mergeStored: true, onInvalid: 'skip' },
          db,
        );
        for (const { index, error } of result.invalid) {
          // `index` is a position in `batch`, which putMergedMany got whole.
          const item = batch[index] as (typeof batch)[number];
          fail(table, item.index, item.record, error);
        }
        imported += result.changed;
        unchanged += batch.length - result.changed - result.invalid.length;
        future += result.future;
        if (result.changed > 0) changedTables.add(table);
      }
    }
    for (const table of LOGICAL_KEY_TABLES) {
      if (changedTables.has(table)) deduped += await dedupeTable(db, table);
    }
  } catch (err) {
    // A storage failure (quota, a closed database) mid-import: the batches already committed stay; a retry with the
    // same file completes it, because import is idempotent.
    log('error', 'transfer', 'import.failed', { error: errorCode(err), imported });
    throw err;
  }
  log('info', 'transfer', 'import', {
    imported,
    unchanged,
    failed: failedTotal,
    unknownTables: unknownTables.length,
    deduped,
    future,
  });
  return {
    ok: true,
    imported,
    unchanged,
    failed,
    failedTotal,
    unknownTables,
    deduped,
    future,
  };
}

// --- CSV ------------------------------------------------------------------------------------------------------------

/** The CSV exports (§5.5). */
export type CsvKind = 'sets' | 'diary' | 'body';

export interface CsvResult {
  /** `sets.csv`, `diary.csv` or `body.csv`. */
  readonly filename: string;
  /** UTF-8 text with a byte-order mark (so spreadsheet apps detect UTF-8) and CRLF line ends (RFC 4180). */
  readonly text: string;
  /** Data rows (without the header). */
  readonly rows: number;
}

type Cell = string | number | boolean | null;

const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One CSV cell (RFC 4180): quoted when it holds `"`, `,`, CR or LF, with quotes doubled. A text cell that a
 * spreadsheet would run as a formula (starting with `=`, `+`, `-`, `@`, tab or CR) gets a leading `'`. Numbers are
 * written by this module, never typed by the user, so a negative number stays a number.
 */
export function csvCell(value: Cell): string {
  if (value === null) return '';
  let text: string;
  if (typeof value === 'number') {
    text = Number.isFinite(value) ? String(value) : '';
  } else if (typeof value === 'boolean') {
    text = value ? 'true' : 'false';
  } else {
    text = FORMULA_START.test(value) ? `'${value}` : value;
  }
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The CSV text of a header and rows: BOM, CRLF line ends, a final CRLF. */
export function toCsv(header: readonly string[], rows: readonly (readonly Cell[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** Rounds to 3 decimals, never `-0`. */
function round3(value: number): number {
  const r = Math.round(value * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

function iso(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString();
}

interface MassValue {
  readonly value: number;
  readonly unit: 'kg' | 'lb';
}

function massIn(measure: MassValue, unit: 'kg' | 'lb'): number {
  const kg = toKg(measure);
  return round3(unit === 'kg' ? kg : kgToLb(kg));
}

function exerciseLabel(id: string): string {
  // A catalog id such as `fx:Barbell_Squat` without its catalog row: the id's name part, readable.
  return id.startsWith('fx:') ? id.slice(3).replaceAll('_', ' ') : id;
}

async function exerciseNames(db: CastironDb): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const row of await db.catalogExercises.toArray()) {
    if (typeof row['name'] === 'string') names.set(row.id, row['name']);
  }
  for (const row of await db.customExercises.toArray()) {
    if (!row.deleted) names.set(`custom:${row.id}`, row.name);
  }
  return names;
}

const SETS_HEADER = [
  'date',
  'workout',
  'workout_started_at',
  'exercise',
  'exercise_id',
  'set',
  'kind',
  'weight',
  'weight_unit',
  'reps',
  'rir',
  'rpe',
  'duration_sec',
  'distance',
  'distance_unit',
  'side',
  'completed_at',
  'pain',
  'note',
] as const;

async function setsCsv(db: CastironDb, settings: SettingsValue): Promise<(readonly Cell[])[]> {
  const mass = settings.units.mass;
  const workouts = new Map<string, TableRecord<'workouts'>>();
  for (const w of await db.workouts.toArray()) if (!w.deleted) workouts.set(w.id, w);
  const names = await exerciseNames(db);
  const sets = (await db.sets.toArray()).filter((s) => !s.deleted && workouts.has(s.workoutId));
  const slotIndex = (w: TableRecord<'workouts'>, key: string): number => {
    const i = w.exercises.findIndex((e) => e.key === key);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  sets.sort((a, b) => {
    const wa = workouts.get(a.workoutId) as TableRecord<'workouts'>;
    const wb = workouts.get(b.workoutId) as TableRecord<'workouts'>;
    if (wa.id !== wb.id) {
      if (wa.day !== wb.day) return wa.day < wb.day ? -1 : 1;
      if (wa.startedAt !== wb.startedAt) return wa.startedAt - wb.startedAt;
      return wa.id < wb.id ? -1 : 1;
    }
    const sa = slotIndex(wa, a.exerciseKey);
    const sb = slotIndex(wb, b.exerciseKey);
    if (sa !== sb) return sa - sb;
    if (a.exerciseKey !== b.exerciseKey) return a.exerciseKey < b.exerciseKey ? -1 : 1;
    return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  const rows: (readonly Cell[])[] = [];
  let number = 0;
  let lastSlot = '';
  for (const s of sets) {
    const w = workouts.get(s.workoutId) as TableRecord<'workouts'>;
    const slot = `${w.id}/${s.exerciseKey}`;
    number = slot === lastSlot ? number + 1 : 1;
    lastSlot = slot;
    rows.push([
      w.day,
      w.name,
      iso(w.startedAt),
      names.get(s.exerciseId) ?? exerciseLabel(s.exerciseId),
      s.exerciseId,
      number,
      s.kind,
      s.weight === null ? null : massIn(s.weight, mass),
      s.weight === null ? null : mass,
      s.reps,
      s.rir,
      s.rpe,
      s.durationSec,
      s.distance === null ? null : round3(s.distance.value),
      s.distance === null ? null : s.distance.unit,
      s.side,
      iso(s.completedAt),
      s.pain,
      s.note,
    ]);
  }
  return rows;
}

function snake(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

/** The micronutrient columns after the macros, in `NUTRIENT_KEYS` order. */
const DIARY_NUTRIENTS = NUTRIENT_KEYS.filter((k) => k !== 'energyKcal');

function diaryHeader(energy: 'kcal' | 'kj'): string[] {
  return [
    'date',
    'logged_at',
    'section',
    'food',
    'brand',
    'source',
    'food_key',
    'quantity',
    'unit',
    'portion',
    energy === 'kcal' ? 'energy_kcal' : 'energy_kj',
    ...DIARY_NUTRIENTS.map(snake),
    'estimated',
    'note',
  ];
}

async function diaryCsv(db: CastironDb, settings: SettingsValue): Promise<(readonly Cell[])[]> {
  const energy = settings.units.energy;
  const sections = new Map(settings.diary.sections.map((s) => [s.id, s.name]));
  const entries = (await db.diaryEntries.orderBy('[day+loggedAt]').toArray()).filter(
    (e) => !e.deleted,
  );
  return entries.map((e) => {
    const kcal = e.totals['energyKcal'];
    const energyValue =
      kcal === undefined ? null : round3(energy === 'kcal' ? kcal : kcalToKj(kcal));
    return [
      e.day,
      iso(e.loggedAt),
      e.sectionId === null ? null : (sections.get(e.sectionId) ?? null),
      e.name,
      e.brand,
      e.source,
      e.foodKey,
      round3(e.qty),
      e.unit,
      e.portionLabel,
      energyValue,
      ...DIARY_NUTRIENTS.map((k) => {
        const v = e.totals[k];
        // A nutrient the food doesn't record stays empty: missing is never 0.
        return v === undefined ? null : round3(v);
      }),
      e.flags.estimated,
      e.note,
    ];
  });
}

const BODY_HEADER = [
  'date',
  'logged_at',
  'kind',
  'value',
  'unit',
  'exclude_from_trend',
  'note',
] as const;

async function bodyCsv(db: CastironDb, settings: SettingsValue): Promise<(readonly Cell[])[]> {
  const { mass, length } = settings.units;
  const metrics = (await db.bodyMetrics.toArray()).filter((m) => !m.deleted);
  metrics.sort((a, b) =>
    a.day !== b.day
      ? a.day < b.day
        ? -1
        : 1
      : a.loggedAt - b.loggedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return metrics.map((m) => {
    const { unit } = m.measure;
    let value: number;
    let shown: string;
    if (unit === 'kg' || unit === 'lb') {
      value = massIn({ value: m.measure.value, unit }, mass);
      shown = mass;
    } else if (unit === 'cm' || unit === 'in') {
      const cm = toCm({ value: m.measure.value, unit });
      value = round3(length === 'cm' ? cm : cmToIn(cm));
      shown = length;
    } else {
      value = round3(m.measure.value);
      shown = unit;
    }
    return [m.day, iso(m.loggedAt), m.kind, value, shown, m.excludeFromTrend, m.note];
  });
}

/**
 * Builds one CSV export from one read transaction. Tombstones are excluded, as are sets whose workout is deleted
 * (the app no longer shows them).
 */
export async function exportCsv(kind: CsvKind, db: CastironDb = getDb()): Promise<CsvResult> {
  const stores: string[] =
    kind === 'sets'
      ? ['settings', 'workouts', 'sets', 'customExercises', 'catalogExercises']
      : kind === 'diary'
        ? ['settings', 'diaryEntries']
        : ['settings', 'bodyMetrics'];
  const result = await db.transaction('r', stores, async () => {
    const settings = settingsFrom(await db.settings.get(SINGLETON_IDS.settings));
    if (kind === 'sets') return { header: [...SETS_HEADER], rows: await setsCsv(db, settings) };
    if (kind === 'diary') {
      return { header: diaryHeader(settings.units.energy), rows: await diaryCsv(db, settings) };
    }
    return { header: [...BODY_HEADER], rows: await bodyCsv(db, settings) };
  });
  log('info', 'transfer', 'export.csv', { kind, rows: result.rows.length });
  return {
    filename: `${kind}.csv`,
    text: toCsv(result.header, result.rows),
    rows: result.rows.length,
  };
}
