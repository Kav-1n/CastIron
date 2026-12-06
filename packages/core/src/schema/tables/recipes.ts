/** `recipes`: a recipe built from ingredient snapshots (ARCHITECTURE §4.9 Nutrition, FD-6). */
import { z } from '../zod.ts';
import { Name, Note, SnapshotItem } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/**
 * Most ingredients one recipe holds (§4.9). Being within this does not guarantee a recipe fits: about 30 typical
 * USDA snapshots fill MAX_RECORD_BYTES, and the write path throws RecordTooLargeError past it.
 */
export const RECIPE_INGREDIENTS_MAX = 50;

export const recipeShape = {
  name: Name.min(1),
  /** How many servings the whole recipe makes (> 0). */
  servings: z.number().positive(),
  /** Final cooked weight in grams, or null; enables logging by cooked weight. */
  cookedWeightG: z.number().positive().nullable(),
  /** Up to `RECIPE_INGREDIENTS_MAX` snapshots, each with its own id. Totals are computed from them, never stored. */
  ingredients: z.array(SnapshotItem).max(RECIPE_INGREDIENTS_MAX),
  notes: Note,
  archived: z.boolean(),
};

type RecipeShaped = z.infer<z.ZodObject<typeof recipeShape>>;

function checkRecipe(recipe: RecipeShaped, ctx: z.RefinementCtx<RecipeShaped>): void {
  checkUnique(recipe.ingredients, (item) => item.id, ctx, ['ingredients'], 'ingredient id');
}

const RecipeFieldsBase = z.looseObject(recipeShape);
export type RecipeFields = z.infer<typeof RecipeFieldsBase>;
export const RecipeFields = RecipeFieldsBase.superRefine(checkRecipe);

export const Recipe = withEnvelope(recipeShape).superRefine(checkRecipe);
export type Recipe = z.infer<typeof Recipe>;

export const recipes = defineTable({
  name: 'recipes',
  version: 1,
  fields: RecipeFields,
  record: Recipe,
  fieldNames: Object.keys(recipeShape),
  writeGroups: {},
  logicalKey: null,
  defaults: { cookedWeightG: null, ingredients: [], notes: '', archived: false },
});
