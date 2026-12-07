/**
 * Reads for the library screens (B4a hooks only). Lists are live: a change on this device or from sync updates every
 * open screen. Tombstoned rows never reach a hook (`@/db` filters them), archived rows are filtered here.
 */
import type { CustomFood, Recipe, SavedMeal } from '@castiron/core/schema';
import { useByIndex, useRecord } from '@/db';
import type { LibraryTable } from './size';

export interface LibraryRecords {
  readonly customFoods: CustomFood;
  readonly recipes: Recipe;
  readonly savedMeals: SavedMeal;
}

/** Every live record of a library table (`undefined` while loading). */
export function useLibraryRecords<T extends LibraryTable>(
  table: T,
): readonly LibraryRecords[T][] | undefined {
  return useByIndex(table, 'id', { between: ['', '\uffff'] }) as
    readonly LibraryRecords[T][] | undefined;
}

/** One record by id: `undefined` while loading, `null` when it does not exist (or was deleted). */
export function useLibraryRecord<T extends LibraryTable>(
  table: T,
  id: string | null,
): LibraryRecords[T] | null | undefined {
  return useRecord(table, id) as LibraryRecords[T] | null | undefined;
}

interface Listed {
  readonly name: string;
  readonly archived: boolean;
  readonly brand?: string | null;
}

/** Items by name, archived ones only when asked for, filtered by a case-insensitive match on name or brand. */
export function listItems<R extends Listed>(
  records: readonly R[],
  query: string,
  showArchived: boolean,
): R[] {
  const needle = query.trim().toLocaleLowerCase();
  return records
    .filter((record) => showArchived || !record.archived)
    .filter(
      (record) =>
        needle === '' ||
        record.name.toLocaleLowerCase().includes(needle) ||
        (record.brand ?? '').toLocaleLowerCase().includes(needle),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}
