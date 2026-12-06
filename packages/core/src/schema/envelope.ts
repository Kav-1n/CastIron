/**
 * The record envelope every synced record carries next to its table fields (ARCHITECTURE §4.2), and the helper
 * that composes it with a table's fields into the table's record schema.
 *
 * Cross-field rules (`superRefine`) on a table must only relate fields **inside one merge unit** (§4.4): a nested
 * object, an array, or a write group. Merge combines units from different writes, so a rule spanning two units
 * could reject a record that merge produced from two valid ones, and a pulled record would then land in `foreign`.
 */
import { z } from './zod.ts';
import { EpochMs, Hlc, Uuid } from './common.ts';

/** The envelope field names, in the order of §4.2. None of them is a merge unit except `deleted`. */
export const ENVELOPE_KEYS = ['id', 'v', 'fieldHlc', 'hlc', 'deleted', 'updatedAt'] as const;
export type EnvelopeKey = (typeof ENVELOPE_KEYS)[number];

const ENVELOPE_KEY_SET: ReadonlySet<string> = new Set(ENVELOPE_KEYS);

/** True for the envelope field names of §4.2. */
export function isEnvelopeKey(key: string): key is EnvelopeKey {
  return ENVELOPE_KEY_SET.has(key);
}

/** The name of the tombstone flag, which is always a merge unit of its own (§4.4). */
export const DELETED_UNIT = 'deleted';

/** Longest merge-unit name accepted as a `fieldHlc` key. Field and group names are short camelCase words. */
export const UNIT_NAME_MAX = 64;

/**
 * Every write-group name starts with `g:` (for example `g:placement`), and no field name may contain a `:`, so a
 * present or future field can never share a `fieldHlc` key with a group (§4.4).
 */
export const GROUP_PREFIX = 'g:';

/** True for a write-group name: the {@link GROUP_PREFIX} followed by a valid field-style name (`g:placement`). */
export function isGroupName(name: string): boolean {
  return name.startsWith(GROUP_PREFIX) && isFieldName(name.slice(GROUP_PREFIX.length));
}

/** True for a valid record key: non-empty and without `:`, which is reserved for group names. */
export function isFieldName(name: string): boolean {
  return name.length > 0 && !name.includes(':');
}

/** A table's schema version: an integer ≥ 1 (§4.7). */
export const TableVersion = z.int().min(1);
export type TableVersion = z.infer<typeof TableVersion>;

/** `fieldHlc`: the last-change HLC per merge unit (§4.4). */
export const FieldHlc = z.record(z.string().min(1).max(UNIT_NAME_MAX), Hlc);
export type FieldHlc = z.infer<typeof FieldHlc>;

/** The envelope's Zod shape, for composing a record schema. */
export const envelopeShape = {
  /** Record id, unique across all tables. */
  id: Uuid,
  /** Schema version of the record's table. */
  v: TableVersion,
  /** Last-change HLC per merge unit. */
  fieldHlc: FieldHlc,
  /** The largest `fieldHlc` value: the record's last change. */
  hlc: Hlc,
  /** Tombstone flag; a merge unit of its own. */
  deleted: z.boolean(),
  /** Wall clock of the last local write. Display only; never used to merge. */
  updatedAt: EpochMs,
};

/** The largest HLC in `fieldHlc` (string order is clock order), or null when it is empty. */
export function maxFieldHlc(fieldHlc: Readonly<Record<string, string>>): string | null {
  let max: string | null = null;
  for (const value of Object.values(fieldHlc)) {
    if (max === null || value > max) max = value;
  }
  return max;
}

const EnvelopeBase = z.looseObject(envelopeShape);
export type Envelope = z.infer<typeof EnvelopeBase>;

/**
 * True for a well-formed `fieldHlc` key (§4.4): `deleted`, a field name that is not an envelope key, or a group
 * name. Whether the key is a merge unit of a given table is checked by the table's record schema
 * (`defineTable`), since newer clients may add fields and groups.
 */
export function isUnitName(key: string): boolean {
  if (key === DELETED_UNIT) return true;
  if (isEnvelopeKey(key)) return false;
  return isFieldName(key) || isGroupName(key);
}

/**
 * Envelope invariants: the `deleted` unit is always stamped (every write stamps it, §4.5), `hlc` equals the
 * largest `fieldHlc` value, no top-level key contains `:` (reserved for group names, {@link GROUP_PREFIX}), and
 * every `fieldHlc` key is a well-formed unit name ({@link isUnitName}). Merge keeps all of them: it takes the
 * larger HLC per unit, sets `hlc` to the largest merged `fieldHlc` value, and adds no keys.
 */
export function checkEnvelope(envelope: Envelope, ctx: z.RefinementCtx<Envelope>): void {
  for (const key of Object.keys(envelope)) {
    if (!isFieldName(key)) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: 'A field name may not contain ":" (reserved for write groups)',
      });
    }
  }
  for (const key of Object.keys(envelope.fieldHlc)) {
    if (!isUnitName(key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['fieldHlc', key],
        message: 'A fieldHlc key must be "deleted", a field name or a write-group name',
      });
    }
  }
  if (!Object.hasOwn(envelope.fieldHlc, DELETED_UNIT)) {
    ctx.addIssue({
      code: 'custom',
      path: ['fieldHlc'],
      message: 'fieldHlc must stamp the deleted unit',
    });
  }
  const max = maxFieldHlc(envelope.fieldHlc);
  if (max !== null && max !== envelope.hlc) {
    ctx.addIssue({
      code: 'custom',
      path: ['hlc'],
      message: 'hlc must equal the largest fieldHlc value',
    });
  }
}

/** The envelope on its own: what can be checked of a record from a newer client (§4.7). */
export const Envelope = EnvelopeBase.superRefine(checkEnvelope);

/**
 * Composes the envelope and a table's field shape into the table's record schema: a loose object with the
 * envelope checks. Add the table's own cross-field check with `.superRefine(check)` on the result.
 * Throws if the shape redefines an envelope field.
 */
export function withEnvelope<const S extends z.core.$ZodLooseShape>(shape: S) {
  for (const key of Object.keys(shape)) {
    if (isEnvelopeKey(key)) throw new Error(`A table field may not be named "${key}"`);
  }
  return z.looseObject({ ...envelopeShape, ...shape }).superRefine((value, ctx) => {
    // The output type over a generic shape is a deferred conditional type that TypeScript cannot relate to
    // Envelope, but every record schema contains the envelope shape, so the value is an Envelope here.
    checkEnvelope(value as unknown as Envelope, ctx as unknown as z.RefinementCtx<Envelope>);
  });
}
