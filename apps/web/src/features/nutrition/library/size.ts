/**
 * The size guard of the library: would this record still be accepted by the write path?
 *
 * `put` throws `RecordTooLargeError` when the stamped record's canonical JSON is over `MAX_RECORD_BYTES` (40,960
 * bytes; exactly 40,960 is allowed). The editors never let that happen: before every growing edit and before Save
 * they stamp the candidate the way the write path does and disable the action with calm copy. The probe stamps with
 * a fixed node id and the current time; the envelope (version, clocks, `hlc`, `updatedAt`) has the same width for
 * every device, so the probe's size is the stored size.
 */
import { RecordTooLargeError, initialClock, stamp, type StampInput } from '@castiron/core/sync';

export type LibraryTable = 'customFoods' | 'recipes' | 'savedMeals';

const PROBE_NODE_ID = '0000000000000000';

/** True when `fields` (with its `id`) fits in one record. Any other stamping problem is left to the write path. */
export function fitsRecord<T extends LibraryTable>(
  table: T,
  fields: StampInput<T> & { readonly id: string },
): boolean {
  try {
    stamp(table, null, fields, initialClock(PROBE_NODE_ID), PROBE_NODE_ID, Date.now());
    return true;
  } catch (error) {
    return !(error instanceof RecordTooLargeError);
  }
}
