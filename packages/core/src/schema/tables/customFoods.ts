/** `customFoods`: a food the user created, stored per 100 g or 100 ml (ARCHITECTURE §4.9 Nutrition, FD-5). */
import { z } from '../zod.ts';
import { Gtin14, Name, Note, Nutrients, PORTIONS_MAX, Portion } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/** A custom food's reference amount: always 100 g or 100 ml (FD-5). */
export const CustomFoodBasis = z.looseObject({
  amount: z.literal(100),
  unit: z.enum(['g', 'ml']),
  nutrients: Nutrients,
});
export type CustomFoodBasis = z.infer<typeof CustomFoodBasis>;

/**
 * The largest density a custom food accepts, in g/ml. It is a sanity bound, not a physical one: real foods are
 * below 2 g/ml (honey is about 1.4), and the cap catches a per-100 value typed into the density by mistake.
 */
export const G_PER_ML_MAX = 5;

/**
 * A density in grams per millilitre: finite, above 0 and at most {@link G_PER_ML_MAX}. It converts between g and
 * ml, so a food can be logged in the unit its basis doesn't use.
 */
export const GPerMl = z.number().gt(0).max(G_PER_ML_MAX);
export type GPerMl = z.infer<typeof GPerMl>;

export const customFoodShape = {
  name: Name.min(1),
  brand: Name.nullable(),
  /** GTIN-14, or null when the food has no barcode. */
  barcode: Gtin14.nullable(),
  per: CustomFoodBasis,
  /**
   * The food's density, or null when unknown. It is allowed with either basis: on a per-100 g food it lets the
   * user log in ml, and on a per-100 ml food it lets the user log in grams. B2's catalog sets a density only on
   * ml foods because that is what its source data provides; custom foods allow both on purpose. Added after v1
   * as an additive field (§4.7), so it has a default and no version bump.
   */
  gPerMl: GPerMl.nullable(),
  /** Up to 20 portions in `per.unit`; the first is the default. */
  portions: z.array(Portion).max(PORTIONS_MAX),
  /** A free-text grouping such as "Snacks"; `''` when none. */
  category: Name,
  notes: Note,
  archived: z.boolean(),
};

type CustomFoodShaped = z.infer<z.ZodObject<typeof customFoodShape>>;

/** Portion labels are unique, so a snapshot's `portionLabel` names one portion. */
function checkCustomFood(food: CustomFoodShaped, ctx: z.RefinementCtx<CustomFoodShaped>): void {
  checkUnique(food.portions, (p) => p.label, ctx, ['portions'], 'portion label');
}

const CustomFoodFieldsBase = z.looseObject(customFoodShape);
export type CustomFoodFields = z.infer<typeof CustomFoodFieldsBase>;
export const CustomFoodFields = CustomFoodFieldsBase.superRefine(checkCustomFood);

export const CustomFood = withEnvelope(customFoodShape).superRefine(checkCustomFood);
export type CustomFood = z.infer<typeof CustomFood>;

export const customFoods = defineTable({
  name: 'customFoods',
  version: 1,
  fields: CustomFoodFields,
  record: CustomFood,
  fieldNames: Object.keys(customFoodShape),
  writeGroups: {},
  logicalKey: null,
  defaults: {
    brand: null,
    barcode: null,
    gPerMl: null,
    portions: [],
    category: '',
    notes: '',
    archived: false,
  },
});
