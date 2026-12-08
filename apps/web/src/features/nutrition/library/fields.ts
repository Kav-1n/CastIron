/**
 * The writable fields of a stored record. Pure, so forms can keep a stored record's unknown fields (written by a newer
 * client) without importing the write path.
 */
import type { PutInput } from '@/db';
import type { LibraryTable } from './size';

/** Keys the write path owns; everything else of a stored record is a writable field (known or from a newer client). */
const ENVELOPE_KEYS: ReadonlySet<string> = new Set([
  'v',
  'fieldHlc',
  'hlc',
  'deleted',
  'updatedAt',
]);

/** The writable fields of a stored record (envelope removed), so it can be re-put with changes. */
export function fieldsOf<T extends LibraryTable | 'diaryEntries'>(record: object): PutInput<T> {
  return Object.fromEntries(
    Object.entries(record).filter(([key]) => !ENVELOPE_KEYS.has(key)),
  ) as PutInput<T>;
}
