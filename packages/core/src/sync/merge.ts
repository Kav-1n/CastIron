/**
 * Record merge (ARCHITECTURE §4.6), used by pull, push conflicts, import and logical-key dedupe. Per merge unit
 * the side with the larger HLC wins; equal HLCs with different values go to the larger canonical JSON. So merge
 * is commutative, associative and idempotent, and `merge(a, stamp(a, …))` is `stamp(a, …)`.
 */
import {
  ABSENT,
  DELETED_UNIT,
  isMergeUnit,
  isUnitName,
  maxFieldHlc,
  TABLES,
  unitKeys,
  unitsOf,
  unitValue,
  type Envelope,
  type TableName,
} from '../schema/index.ts';
import { canonicalJson } from './canonical.ts';
import { maxHlc } from './hlc.ts';
import { upcast, type UpcastOptions } from './upcast.ts';

/** `merge` was given two different records. */
export class MergeIdMismatchError extends Error {
  override readonly name = 'MergeIdMismatchError';
  readonly table: TableName;

  constructor(table: TableName, a: string, b: string) {
    super(`${table}: can't merge record ${a} with record ${b}`);
    this.table = table;
  }
}

/**
 * Sets an own enumerable property, even for a key such as `__proto__` that plain assignment would treat as the
 * prototype. Records are untrusted JSON, so copies use this.
 */
export function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/** The HLC a record holds for a unit, or undefined. Only own keys count (`fieldHlc` is untrusted JSON). */
export function unitHlc(record: Envelope, unit: string): string | undefined {
  return Object.hasOwn(record.fieldHlc, unit) ? record.fieldHlc[unit] : undefined;
}

/** A unit value's canonical JSON; an absent value gives `''`, which sorts below every JSON text. */
export function canonicalUnitValue(value: unknown): string {
  return value === ABSENT ? '' : canonicalJson(value);
}

/**
 * True when merge and stamp honour `record.fieldHlc[key]`: for a record of the current version or older, a merge
 * unit of the table ({@link isMergeUnit}); for a record from a newer client, any well-formed unit name, since its
 * fields and groups may be ones this client doesn't know (§4.7). Other keys (an envelope key, a grouped field's
 * own name, an unknown group) are ignored, so they can't split a group or skew `hlc` (§4.4).
 */
export function honoursUnit(table: TableName, record: Envelope, key: string): boolean {
  return record.v > TABLES[table].version ? isUnitName(key) : isMergeUnit(table, key);
}

/** Every merge unit a record has a value or an honoured HLC for, `deleted` included. */
export function unitNames(table: TableName, record: Envelope): string[] {
  const names = [...unitsOf(table, record).keys()];
  for (const unit of Object.keys(record.fieldHlc)) {
    if (honoursUnit(table, record, unit)) names.push(unit);
  }
  return names;
}

/** Which side wins a unit: the larger HLC (missing is lowest), then the larger canonical value; ties go to `a`. */
function pickSide(table: TableName, a: Envelope, b: Envelope, unit: string): Envelope {
  const ha = unitHlc(a, unit);
  const hb = unitHlc(b, unit);
  if (ha !== hb) {
    if (ha === undefined) return b;
    if (hb === undefined) return a;
    return ha > hb ? a : b;
  }
  const va = canonicalUnitValue(unitValue(table, a, unit));
  const vb = canonicalUnitValue(unitValue(table, b, unit));
  return vb > va ? b : a;
}

/**
 * Merges two versions of one record (§4.6):
 * 1. Upcasts both to the table's current version. A record from a newer client (`v` above the current one) is
 *    merged raw, unit by unit, with this client's write groups (§4.7).
 * 2. Takes each merge unit, `deleted` included, from the side that wins it. Unknown fields are units of their
 *    own, so they survive. `fieldHlc` keys that are not merge units ({@link honoursUnit}) are dropped.
 * 3. `hlc` is the largest merged `fieldHlc` value; `updatedAt` and `v` take the max of both sides.
 *
 * Throws {@link MergeIdMismatchError} when the ids differ, and `UpcastError` when a side can't be upcast. Does not
 * validate the result: the caller parses it before storing it (§4.1).
 */
export function merge(
  table: TableName,
  a: Envelope,
  b: Envelope,
  options: UpcastOptions = {},
): Envelope {
  if (a.id !== b.id) throw new MergeIdMismatchError(table, a.id, b.id);
  const ua = upcast(table, a, options);
  const ub = upcast(table, b, options);
  const units = [...new Set([...unitNames(table, ua), ...unitNames(table, ub)])].sort();
  const fields: Record<string, unknown> = {};
  const fieldHlc: Record<string, string> = {};
  for (const unit of units) {
    const winner = pickSide(table, ua, ub, unit);
    for (const key of unitKeys(table, unit)) {
      if (Object.hasOwn(winner, key)) setOwn(fields, key, winner[key]);
    }
    const hlc = unitHlc(winner, unit);
    if (hlc !== undefined) setOwn(fieldHlc, unit, hlc);
  }
  return {
    ...fields,
    id: ua.id,
    v: Math.max(ua.v, ub.v),
    deleted: fields[DELETED_UNIT] === true,
    fieldHlc,
    // The envelope invariant: `hlc` is the largest merged fieldHlc value (never empty for valid inputs, whose
    // `deleted` unit is always stamped).
    hlc: maxFieldHlc(fieldHlc) ?? maxHlc(ua.hlc, ub.hlc),
    updatedAt: Math.max(ua.updatedAt, ub.updatedAt),
  };
}
