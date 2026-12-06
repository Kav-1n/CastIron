/**
 * Stamping (ARCHITECTURE §4.5): turns one local write into a record with fresh HLCs. One write is one `tick`.
 * Pure: the write path passes the previous record, `meta.clock`, `meta.nodeId` and `now`, then stores the returned
 * record and clock in the same transaction (§5.2).
 */
import {
  applyDefaults,
  DELETED_UNIT,
  isEnvelopeKey,
  maxFieldHlc,
  MAX_RECORD_BYTES,
  TABLES,
  unitsOf,
  unitValue,
  type Envelope,
  type Hlc,
  type TableFields,
  type TableName,
  type TableRecord,
} from '../schema/index.ts';
import { canonicalByteLength } from './canonical.ts';
import { assertNodeId, maxHlc, succ, tick, withNodeId } from './hlc.ts';
import { canonicalUnitValue, honoursUnit, setOwn, unitHlc } from './merge.ts';
import { upcast } from './upcast.ts';

/**
 * What a write passes to `stamp`:
 * - a put: the record's fields and its `id` (envelope keys other than `id` are ignored, so `{...prev, ...changes}`
 *   works);
 * - a delete: `{id, deleted: true}` (other fields are ignored; the tombstone keeps the previous fields);
 * - a restore (undo): `{...prev, deleted: false}`, a put with no field changes.
 */
export type StampInput<T extends TableName = TableName> =
  | (TableFields<T> & { readonly id: string; readonly deleted?: false })
  | { readonly id: string; readonly deleted: true };

/** The stamped record and the device's new clock. */
export interface StampResult<R = Envelope> {
  /** The stamped record, typed as the table's record. It isn't validated: the write path parses it (§5.2). */
  readonly record: R;
  /** The new `meta.clock`. */
  readonly clock: Hlc;
}

/** The stamped record's canonical JSON is over `MAX_RECORD_BYTES` (§4.1). */
export class RecordTooLargeError extends Error {
  override readonly name = 'RecordTooLargeError';
  readonly table: TableName;
  /** The record's canonical-JSON size in UTF-8 bytes. */
  readonly bytes: number;
  readonly limit: number;

  constructor(table: TableName, bytes: number, limit: number = MAX_RECORD_BYTES) {
    super(`${table}: record is ${String(bytes)} bytes; the limit is ${String(limit)}`);
    this.table = table;
    this.bytes = bytes;
    this.limit = limit;
  }
}

/** Why a write can't be stamped. */
export type StampErrorReason = 'idMismatch' | 'deleteWithoutRecord' | 'newerRecord';

/** A write that can't be stamped: it targets another record, deletes nothing, or edits a newer client's record. */
export class StampError extends Error {
  override readonly name = 'StampError';
  readonly table: TableName;
  readonly reason: StampErrorReason;

  constructor(table: TableName, reason: StampErrorReason, message: string) {
    super(`${table}: ${message}`);
    this.table = table;
    this.reason = reason;
  }
}

/**
 * Stamps one write (§4.5):
 * 1. `t = tick(clock, now)`, on our node id; the returned clock is `t`.
 * 2. Every merge unit whose canonical value differs from `prev` (every unit when `prev` is null) gets
 *    `max(t, succ(prev.fieldHlc[unit]))`: the causal stamp, which beats the value it replaced even when that value
 *    is future-dated. Unchanged units keep their HLCs. A unit `prev` has no HLC for is compared with
 *    `applyDefaults(table, prev)` instead: an additive field the write leaves at its default stays unstamped (no
 *    `fieldHlc` entry), so it never beats an explicit write from another device (merge treats a missing HLC as
 *    lowest).
 * 3. A put sets `deleted: false` and always stamps `deleted`, so an edit after a delete resurrects the record.
 * 4. A delete sets `deleted: true` and stamps only `deleted`; the tombstone keeps its fields.
 * 5. `hlc = max(fieldHlc)`, `v` = the table's version, `updatedAt = max(now, prev.updatedAt)`.
 *
 * `prev` is upcast first. Fields of `prev` this client doesn't know (from a newer client) are kept when `next`
 * lacks them. Throws {@link StampError}, {@link RecordTooLargeError}, `HlcError` (bad clock, node id or `now`),
 * `CanonicalJsonError` (a non-JSON value in `next`) and `UpcastError`.
 */
export function stamp<T extends TableName>(
  table: T,
  prev: Envelope | null,
  next: StampInput<T>,
  clock: Hlc,
  nodeId: string,
  now: number,
): StampResult<TableRecord<T>> {
  const def = TABLES[table];
  assertNodeId(nodeId);
  if (prev !== null && prev.id !== next.id) {
    throw new StampError(table, 'idMismatch', `write for ${next.id} given record ${prev.id}`);
  }
  if (prev !== null && prev.v > def.version) {
    throw new StampError(
      table,
      'newerRecord',
      'record is from a newer app version; update to edit it',
    );
  }
  const p = prev === null ? null : upcast(table, prev);
  const t = tick(withNodeId(clock, nodeId), now);
  const stampUnit = (unit: string): Hlc => {
    const before = p === null ? undefined : unitHlc(p, unit);
    return before === undefined ? t : maxHlc(t, succ(before, nodeId));
  };

  let fields: Record<string, unknown>;
  let fieldHlc: Record<string, string>;
  let deleted: boolean;
  if (next.deleted === true) {
    if (p === null) {
      throw new StampError(table, 'deleteWithoutRecord', `nothing to delete for ${next.id}`);
    }
    fields = withoutEnvelope(p);
    fieldHlc = honouredFieldHlc(table, p);
    setOwn(fieldHlc, DELETED_UNIT, stampUnit(DELETED_UNIT));
    deleted = true;
  } else {
    const known = new Set(def.fieldNames);
    fields = {};
    if (p !== null) {
      for (const [key, value] of Object.entries(p)) {
        if (!isEnvelopeKey(key) && !known.has(key)) setOwn(fields, key, value);
      }
    }
    for (const [key, value] of Object.entries(withoutEnvelope(next))) setOwn(fields, key, value);
    fieldHlc = p === null ? {} : honouredFieldHlc(table, p);
    const units = new Set([
      ...unitsOf(table, fields).keys(),
      ...(p ? unitsOf(table, p).keys() : []),
    ]);
    units.delete(DELETED_UNIT);
    for (const unit of units) {
      // No HLC in prev: compare with prev's defaults, so an untouched additive default stays unstamped.
      const before =
        p === null ? null : unitHlc(p, unit) === undefined ? applyDefaults(table, p) : p;
      const changed =
        before === null ||
        canonicalUnitValue(unitValue(table, before, unit)) !==
          canonicalUnitValue(unitValue(table, fields, unit));
      if (changed) setOwn(fieldHlc, unit, stampUnit(unit));
    }
    setOwn(fieldHlc, DELETED_UNIT, stampUnit(DELETED_UNIT));
    deleted = false;
  }

  const record = {
    id: next.id,
    v: def.version,
    ...fields,
    deleted,
    fieldHlc,
    hlc: maxFieldHlc(fieldHlc) ?? t,
    updatedAt: p === null ? now : Math.max(now, p.updatedAt),
  };
  const bytes = canonicalByteLength(record);
  if (bytes > MAX_RECORD_BYTES) throw new RecordTooLargeError(table, bytes);
  // Not validated here: the write path parses the stamped record before storing it (§5.2).
  return { record: record as unknown as TableRecord<T>, clock: t };
}

function withoutEnvelope(record: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!isEnvelopeKey(key)) setOwn(out, key, value);
  }
  return out;
}

/** A copy of `record.fieldHlc` without the keys merge ignores ({@link honoursUnit}), as merge would see it. */
function honouredFieldHlc(table: TableName, record: Envelope): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(record.fieldHlc)) {
    if (honoursUnit(table, record, key)) setOwn(out, key, value);
  }
  return out;
}
