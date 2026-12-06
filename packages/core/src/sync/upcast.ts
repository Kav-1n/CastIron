/**
 * Upcasters (ARCHITECTURE §4.7). A breaking change to a table bumps its `v` and adds one upcaster `n → n + 1`
 * here. An upcaster transforms the fields **and** the matching `fieldHlc` keys consistently and never stamps: HLCs
 * move with their values, so merge still compares the original write times. A shipped upcaster never changes.
 *
 * Version 1 of every table ships with an empty chain.
 */
import {
  maxFieldHlc,
  TABLE_NAMES,
  TABLES,
  type Envelope,
  type TableName,
} from '../schema/index.ts';

/** One step of a table's chain: turns a record of version `from` into version `from + 1`. */
export interface Upcaster {
  readonly from: number;
  /**
   * Returns the record's fields and `fieldHlc` in the next version's shape. It receives a copy it may change.
   * It must not stamp: `id`, `deleted` and `updatedAt` are kept, `v` is set and `hlc` is recomputed for it.
   */
  readonly up: (record: Envelope) => Envelope;
}

/** A table's upcasters, ordered by `from`. */
export type UpcasterChain = readonly Upcaster[];

const EMPTY_CHAIN: UpcasterChain = Object.freeze([]);

/** Every table's upcaster chain. All empty in version 1. */
export const UPCASTERS: { readonly [T in TableName]: UpcasterChain } = Object.freeze(
  Object.fromEntries(TABLE_NAMES.map((name) => [name, EMPTY_CHAIN])) as Record<
    TableName,
    UpcasterChain
  >,
);

/** Overrides for tests: a fixture chain and the version to upcast to. */
export interface UpcastOptions {
  readonly chain?: UpcasterChain;
  readonly targetVersion?: number;
}

/** A record can't be upcast: the chain has no step from its version. */
export class UpcastError extends Error {
  override readonly name = 'UpcastError';
  readonly table: TableName;
  readonly from: number;

  constructor(table: TableName, from: number) {
    super(`${table}: no upcaster from version ${String(from)}`);
    this.table = table;
    this.from = from;
  }
}

/**
 * Upcasts a stored record to the table's current version (or `options.targetVersion`). Returns the record
 * itself when it is already at or above that version: a record from a newer client merges raw (§4.7).
 * Never stamps. Throws {@link UpcastError} when a step is missing.
 */
export function upcast<R extends Envelope>(
  table: TableName,
  record: R,
  options: UpcastOptions = {},
): R | Envelope {
  const target = options.targetVersion ?? TABLES[table].version;
  if (record.v >= target) return record;
  const chain = options.chain ?? UPCASTERS[table];
  let current: Envelope = record;
  while (current.v < target) {
    const from = current.v;
    const step = chain.find((s) => s.from === from);
    if (step === undefined) throw new UpcastError(table, from);
    const next = step.up({ ...current, fieldHlc: { ...current.fieldHlc } });
    const fieldHlc = { ...next.fieldHlc };
    current = {
      ...next,
      id: record.id,
      v: from + 1,
      fieldHlc,
      hlc: maxFieldHlc(fieldHlc) ?? record.hlc,
      deleted: record.deleted,
      updatedAt: record.updatedAt,
    };
  }
  return current;
}

/**
 * Renames a field that is its own merge unit, moving its `fieldHlc` key with it. A helper for upcasters; the
 * record is changed in place and returned.
 */
export function renameField(record: Envelope, from: string, to: string): Envelope {
  if (Object.hasOwn(record, from)) {
    record[to] = record[from];
    // Dynamic delete is the point: the old key must not survive the rename.
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete record[from];
  }
  if (Object.hasOwn(record.fieldHlc, from)) {
    const hlc = record.fieldHlc[from];
    if (hlc !== undefined) record.fieldHlc[to] = hlc;
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete record.fieldHlc[from];
  }
  return record;
}
