/** `savedMeals`: a reusable set of food snapshots logged in one tap (ARCHITECTURE §4.9 Nutrition, FD-7). */
import { z } from '../zod.ts';
import { Name, SnapshotItem, Uuid } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/**
 * Most items one saved meal holds (§4.9). Being within this does not guarantee a meal fits: the write path throws
 * RecordTooLargeError when the record is over MAX_RECORD_BYTES.
 */
export const SAVED_MEAL_ITEMS_MAX = 30;

export const savedMealShape = {
  name: Name.min(1),
  /** Up to `SAVED_MEAL_ITEMS_MAX` snapshots, each with its own id. Logging the meal creates one diary entry per item. */
  items: z.array(SnapshotItem).max(SAVED_MEAL_ITEMS_MAX),
  /** The diary section the meal is usually logged to, or null. */
  sectionHint: Uuid.nullable(),
  archived: z.boolean(),
};

type SavedMealShaped = z.infer<z.ZodObject<typeof savedMealShape>>;

function checkSavedMeal(meal: SavedMealShaped, ctx: z.RefinementCtx<SavedMealShaped>): void {
  checkUnique(meal.items, (item) => item.id, ctx, ['items'], 'item id');
}

const SavedMealFieldsBase = z.looseObject(savedMealShape);
export type SavedMealFields = z.infer<typeof SavedMealFieldsBase>;
export const SavedMealFields = SavedMealFieldsBase.superRefine(checkSavedMeal);

export const SavedMeal = withEnvelope(savedMealShape).superRefine(checkSavedMeal);
export type SavedMeal = z.infer<typeof SavedMeal>;

export const savedMeals = defineTable({
  name: 'savedMeals',
  version: 1,
  fields: SavedMealFields,
  record: SavedMeal,
  fieldNames: Object.keys(savedMealShape),
  writeGroups: {},
  logicalKey: null,
  defaults: { items: [], sectionHint: null, archived: false },
});
