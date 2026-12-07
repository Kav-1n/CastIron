/**
 * Library writes (B5b-2). Every write goes through `@/db`; each user action is one `put` or `putMany` and, where the
 * action can be regretted, one Undo toast that reverses exactly that write. A success message, announcement or
 * navigation happens only after the write resolved (callers check the returned boolean).
 *
 * B5a's `undoToast`/`attempt` are private to its `data.ts`, so the few lines they take are repeated here.
 */
import {
  buildSnapshot,
  customLoggable,
  defaultServing,
  recipeLoggable,
  type LoggableFood,
  type ServingChoice,
} from '@castiron/core/nutrition';
import type { DiaryEntry, NutritionSnapshot } from '@castiron/core/schema';
import { getRecord, isReadOnlyRecord, put, putMany, type PutInput, type WriteOp } from '@/db';
import { errorCode, log } from '@/lib/log';
import { DEFAULT_UNDO_DURATION_MS, pushToast } from '@/ui/Toast';
import {
  entryFieldsOf,
  entryInput,
  snapshotFields,
  type EntryPlacement,
} from '../data';
import { LIBRARY_COPY } from './copy';
import { fieldsOf } from './fields';
import type { LibraryTable } from './size';

function reportFailure(error: unknown): void {
  pushToast({ message: LIBRARY_COPY.saveFailed, variant: 'error' });
  log('warn', 'nutrition', 'write.failed', { error: errorCode(error) });
}

function undoToast(message: string, undo: () => Promise<unknown>): void {
  pushToast({
    message,
    variant: 'undo',
    durationMs: DEFAULT_UNDO_DURATION_MS,
    action: {
      label: 'Undo',
      onAction: () => {
        undo().catch(reportFailure);
      },
    },
  });
}

async function attempt(work: () => Promise<void>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    reportFailure(error);
    return false;
  }
}

/** Creates or updates one library record. Resolves false (after an error toast) when the write failed. */
export async function saveItem<T extends LibraryTable>(
  table: T,
  fields: PutInput<T>,
): Promise<boolean> {
  return attempt(async () => {
    await put(table, fields);
  });
}

/** Archives a record with one Undo that puts the previous fields back. */
// T ties the table to its record type inside the body (fieldsOf/PutInput), which the rule cannot see.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export async function archiveItem<T extends LibraryTable>(
  table: T,
  record: object & { readonly id: string },
  message: string,
): Promise<boolean> {
  const before = fieldsOf<T>(record);
  const archived = { ...before, archived: true } as PutInput<T>;
  const ok = await attempt(async () => {
    await put(table, archived);
  });
  if (!ok) return false;
  undoToast(message, () => put(table, before));
  return true;
}

/** Brings an archived record back (an Undo of its own is not needed: Archive is one press away). */
// T ties the table to its record type inside the body (fieldsOf/PutInput), which the rule cannot see.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export async function unarchiveItem<T extends LibraryTable>(
  table: T,
  record: object & { readonly id: string },
  message: string,
): Promise<boolean> {
  const before = fieldsOf<T>(record);
  const restored = { ...before, archived: false } as PutInput<T>;
  const ok = await attempt(async () => {
    await put(table, restored);
  });
  if (!ok) return false;
  pushToast({ message, variant: 'success' });
  return true;
}

/** The entry fields a Fix rebuilds the snapshot from. */
export interface FixSource {
  readonly qty: number;
  readonly unit: ServingChoice['unit'];
  readonly portionLabel: string | null;
  readonly resolvedQty: number | null;
}

/**
 * The snapshot of an entry re-built from the new custom food: at the entry's own amount when the food can log it,
 * else at the entry's resolved amount in the food's unit, else at the food's default serving.
 */
export function snapshotForFix(food: LoggableFood, entry: FixSource): NutritionSnapshot | null {
  return (
    buildSnapshot(food, { qty: entry.qty, unit: entry.unit, portionLabel: entry.portionLabel }) ??
    (entry.resolvedQty !== null && entry.resolvedQty > 0
      ? buildSnapshot(food, { qty: entry.resolvedQty, unit: food.per.unit, portionLabel: null })
      : null) ??
    buildSnapshot(food, defaultServing(food))
  );
}
/**
 * Saves a new custom food and, when `entryId` still names a live diary entry, re-points that entry at the new food
 * (name, per-100 values, totals; amount kept) and clears its Check-the-label flag: ONE `putMany`, ONE Undo that
 * removes the food and puts the entry back as it was. A missing, deleted or read-only entry is not an error: the
 * food is saved on its own.
 */
export async function saveFoodFixingEntry(
  food: PutInput<'customFoods'>,
  entryId: string | null,
): Promise<boolean> {
  let entry: DiaryEntry | undefined;
  if (entryId !== null) {
    try {
      entry = await getRecord('diaryEntries', entryId);
    } catch {
      entry = undefined;
    }
  }
  const usable = entry !== undefined && !isReadOnlyRecord('diaryEntries', entry) ? entry : undefined;
  const snapshot = usable ? snapshotForFix(customLoggable(food), usable) : null;
  const ops: WriteOp[] = [{ op: 'put', table: 'customFoods', record: food }];
  let undoOps: WriteOp[] = [{ op: 'remove', table: 'customFoods', id: food.id }];
  if (usable && snapshot) {
    const before = entryFieldsOf(usable);
    ops.push({
      op: 'put',
      table: 'diaryEntries',
      record: {
        ...before,
        ...snapshotFields(snapshot),
        flags: { ...usable.flags, checkLabel: false },
      },
    });
    undoOps = [...undoOps, { op: 'put', table: 'diaryEntries', record: before }];
  }
  const ok = await attempt(async () => {
    await putMany(ops);
  });
  if (!ok) return false;
  if (usable && snapshot) {
    undoToast(LIBRARY_COPY.fixSaved(food.name), () => putMany(undoOps));
  } else {
    undoToast(LIBRARY_COPY.savedFood(food.name), () => putMany(undoOps));
  }
  return true;
}

/**
 * Saves a recipe and logs one serving of it, in ONE `putMany` with ONE Undo (which removes the entry and puts the
 * recipe back, or removes a recipe that did not exist before). Resolves null when the write failed.
 */
export async function saveRecipeAndLog(
  recipe: PutInput<'recipes'>,
  previous: PutInput<'recipes'> | null,
  placement: EntryPlacement,
  where: string,
): Promise<boolean> {
  const food = recipeLoggable(recipe);
  const snapshot = food ? buildSnapshot(food, defaultServing(food)) : null;
  if (!snapshot) return saveItem('recipes', recipe);
  const entry = entryInput(snapshot, placement);
  const ok = await attempt(async () => {
    await putMany([
      { op: 'put', table: 'recipes', record: recipe },
      { op: 'put', table: 'diaryEntries', record: entry },
    ]);
  });
  if (!ok) return false;
  undoToast(LIBRARY_COPY.loggedRecipe(recipe.name, where), () =>
    putMany([
      { op: 'remove', table: 'diaryEntries', id: entry.id },
      previous
        ? { op: 'put', table: 'recipes', record: previous }
        : { op: 'remove', table: 'recipes', id: recipe.id },
    ]),
  );
  return true;
}

/** The items of a saved meal as diary entries of one group. */
export interface MealToLog {
  readonly name: string;
  readonly items: readonly NutritionSnapshot[];
}

/** Logs every item of a saved meal in one write (one group, one section), with one Undo. */
export async function logMealNow(
  meal: MealToLog,
  placement: Omit<EntryPlacement, 'group'>,
): Promise<string[] | null> {
  if (meal.items.length === 0) return [];
  const group = { id: crypto.randomUUID(), label: meal.name };
  const records = meal.items.map((snapshot) => entryInput(snapshot, { ...placement, group }));
  const ids = records.map((record) => record.id);
  const ok = await attempt(async () => {
    await putMany(records.map((record) => ({ op: 'put', table: 'diaryEntries', record }) as const));
  });
  if (!ok) return null;
  undoToast(LIBRARY_COPY.loggedMeal(meal.name), () =>
    putMany(ids.map((id) => ({ op: 'remove', table: 'diaryEntries', id }) as const)),
  );
  return ids;
}
