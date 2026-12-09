/**
 * Serving math for logging a food: which units a food can be logged in, the snapshot a choice produces, and
 * the default serving the add-food flow pre-fills. Pure and synchronous; the web client and the search worker
 * both use it (ARCHITECTURE §3, B5a).
 */
import type { CatalogFood, UpcFood } from '../schema/catalog.ts';
import {
  PORTIONS_MAX,
  type FoodSource,
  type NutrientBasis,
  type NutritionSnapshot,
  type Portion,
  type ServingUnit,
} from '../schema/common.ts';
import type { CustomFood } from '../schema/tables/customFoods.ts';
import type { Recipe } from '../schema/tables/recipes.ts';
import { flOzToMl, lbToKg } from '../units/units.ts';
import { recipeTotals } from './recipes.ts';
import { resolveQuantity, snapshotTotals } from './totals.ts';

/** Every logged source except quick add, which has no food behind it. */
export type LoggedFoodSource = Exclude<FoodSource, 'quick'>;

/** A food in the one shape the serving picker and the snapshot builder need. */
export interface LoggableFood {
  readonly foodKey: string;
  readonly source: LoggedFoodSource;
  readonly name: string;
  readonly brand: string | null;
  readonly per: NutrientBasis;
  readonly portions: readonly Portion[];
  /** Density in grams per millilitre, so a food with a g or ml basis can also be logged in the other. */
  readonly gPerMl: number | null;
}

/** A serving the user picked: a quantity in a unit, plus the portion label when the unit is `portion`. */
export interface ServingChoice {
  readonly qty: number;
  readonly unit: ServingUnit;
  readonly portionLabel: string | null;
}

/** One entry in the serving picker. */
export interface ServingOption {
  readonly unit: ServingUnit;
  readonly portionLabel: string | null;
}

/** The label a recipe portion uses for one serving. */
export const SERVING_PORTION_LABEL = 'serving';

const validDensity = (value: number | null | undefined): number | null =>
  value != null && Number.isFinite(value) && value > 0 ? value : null;

const VOLUME_PORTION_RE =
  /^(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?)\s*(fl\.?\s*oz|fluid\s+ounces?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|cups?|tbsp|tablespoons?|tsp|teaspoons?)$/iu;

function parseSimpleFraction(raw: string): number {
  const parts = raw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]?.trim());
    const den = Number(parts[1]?.trim());
    return Number.isFinite(num) && Number.isFinite(den) && den > 0 ? num / den : NaN;
  }
  return Number(raw);
}

/**
 * Converts a household volume unit to millilitres using US FDA nutrition-labeling metric equivalents
 * (21 CFR 101.9(b)(5)(viii)): 1 cup = 8 fl oz = 240 ml, 1 fl oz = 30 ml, 1 tbsp = 15 ml, 1 tsp = 5 ml.
 * Keeping every household volume unit in one consistent table matches USDA FoodData Central portions and
 * `multiAdd.ts` (`cup: 240, tbsp: 15, tsp: 5`). Note: direct volume conversions (`flOzToMl`, 29.5735 ml)
 * in `resolveQuantity` / `snapshotDensity` remain US customary (~1.4% below the 30 ml label value).
 */
function unitToMl(rawUnit: string): number | null {
  const u = rawUnit.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  if (u === 'ml' || u.startsWith('millilit')) return 1;
  if (u === 'l' || u.startsWith('lit')) return 1000;
  if (u === 'fl oz' || u === 'floz' || u === 'fluid ounce' || u === 'fluid ounces') return 30;
  if (u === 'cup' || u === 'cups') return 240;
  if (u === 'tbsp' || u === 'tablespoon' || u === 'tablespoons') return 15;
  if (u === 'tsp' || u === 'teaspoon' || u === 'teaspoons') return 5;
  return null;
}

/**
 * Derives g/ml strictly from a g-basis food's own unqualified volume portion (for example "1 cup = 262 g" or
 * "1 tablespoon = 13.5 g"). Qualified solid portions ("1 cup, mashed") and foods without volume portions return
 * null — density is never assumed.
 */
export function densityFromPortions(
  basisUnit: NutrientBasis['unit'],
  portions: readonly Portion[],
): number | null {
  if (basisUnit !== 'g') return null;
  for (const portion of portions) {
    if (!Number.isFinite(portion.amount) || portion.amount <= 0) continue;
    const match = VOLUME_PORTION_RE.exec(portion.label.trim());
    if (!match) continue;
    const count = parseSimpleFraction(match[1] ?? '');
    const unitMl = unitToMl(match[2] ?? '');
    if (!Number.isFinite(count) || count <= 0 || unitMl === null) continue;
    const density = validDensity(portion.amount / (count * unitMl));
    if (density !== null) return density;
  }
  return null;
}

/** A generic USDA catalog food (`usda:<fdcId>`). */
export function catalogLoggable(food: CatalogFood): LoggableFood {
  const portions = food.portions.map((portion) => ({
    label: portion.label,
    amount: portion.amount,
  }));
  return {
    foodKey: food.key,
    source: 'usda',
    name: food.name,
    brand: null,
    per: { amount: 100, unit: food.basis, nutrients: { ...food.nutrients } },
    portions,
    gPerMl: validDensity(food.gPerMl) ?? densityFromPortions(food.basis, portions),
  };
}

/** A USDA Branded food from a UPC shard (`upc:<gtin14>`); its label serving becomes the `serving` portion. */
export function upcLoggable(gtin14: string, food: UpcFood): LoggableFood {
  const portions: Portion[] = [];
  if (food.servingSize !== null && food.servingUnit === food.basis) {
    portions.push({ label: SERVING_PORTION_LABEL, amount: food.servingSize });
    if (food.household !== null && food.household !== SERVING_PORTION_LABEL) {
      portions.push({ label: food.household, amount: food.servingSize });
    }
  }
  return {
    foodKey: `upc:${gtin14}`,
    source: 'usdaBranded',
    name: food.name,
    brand: food.brand,
    per: { amount: 100, unit: food.basis, nutrients: { ...food.nutrients } },
    portions,
    gPerMl: null,
  };
}

/** A custom food the user created (`custom:<uuid>`). */
export function customLoggable(
  food: Pick<CustomFood, 'id' | 'name' | 'brand' | 'per' | 'portions' | 'gPerMl'>,
): LoggableFood {
  const portions = food.portions.map((portion) => ({
    label: portion.label,
    amount: portion.amount,
  }));
  return {
    foodKey: `custom:${food.id}`,
    source: 'custom',
    name: food.name,
    brand: food.brand,
    per: { amount: food.per.amount, unit: food.per.unit, nutrients: { ...food.per.nutrients } },
    portions,
    gPerMl: validDensity(food.gPerMl) ?? densityFromPortions(food.per.unit, portions),
  };
}

/**
 * A recipe (`recipe:<uuid>`). With a cooked weight it is logged per 100 g cooked and keeps a `serving` portion
 * (cooked weight ÷ servings); without one it is logged per serving. Null when an ingredient has no totals.
 */
export function recipeLoggable(
  recipe: Pick<Recipe, 'id' | 'name' | 'servings' | 'cookedWeightG' | 'ingredients'>,
): LoggableFood | null {
  const totals = recipeTotals(recipe);
  if (!totals) return null;
  const base = { foodKey: `recipe:${recipe.id}`, source: 'recipe', name: recipe.name, brand: null };
  if (recipe.cookedWeightG != null && totals.per100CookedGrams) {
    return {
      ...base,
      source: 'recipe',
      per: { amount: 100, unit: 'g', nutrients: totals.per100CookedGrams },
      portions: [{ label: SERVING_PORTION_LABEL, amount: recipe.cookedWeightG / recipe.servings }],
      gPerMl: null,
    };
  }
  return {
    ...base,
    source: 'recipe',
    per: { amount: 1, unit: 'serving', nutrients: totals.perServing },
    portions: [],
    gPerMl: null,
  };
}

/**
 * The food behind a logged snapshot, so an entry can be re-edited or re-logged offline. Null for quick add.
 *
 * A snapshot always keeps the food's own reference amount (`per`) and `resolvedQty` in that unit, even when the
 * entry was logged across mass and volume (for example 250 ml of a food known per 100 g). Given `qty`, `unit` and
 * `resolvedQty`, the density is recovered from that pair (`resolvedQty` g ÷ `qty` ml, or the reverse), so the
 * entry can still switch between g, oz, ml and fl oz with no catalog or network lookup.
 */
export function snapshotLoggable(
  snapshot: Pick<NutritionSnapshot, 'foodKey' | 'source' | 'name' | 'brand' | 'per' | 'portions'> &
    Partial<Pick<NutritionSnapshot, 'qty' | 'unit' | 'resolvedQty'>>,
): LoggableFood | null {
  if (snapshot.source === 'quick' || snapshot.foodKey === null || snapshot.per === null) {
    return null;
  }
  return {
    foodKey: snapshot.foodKey,
    source: snapshot.source,
    name: snapshot.name,
    brand: snapshot.brand,
    per: {
      amount: snapshot.per.amount,
      unit: snapshot.per.unit,
      nutrients: { ...snapshot.per.nutrients },
    },
    portions: snapshot.portions.map((portion) => ({
      label: portion.label,
      amount: portion.amount,
    })),
    gPerMl: snapshotDensity(snapshot) ?? densityFromPortions(snapshot.per.unit, snapshot.portions),
  };
}

/** Grams per millilitre implied by a cross-unit snapshot (ml logged against a g basis, or g against ml). */
export function snapshotDensity(
  snapshot: Pick<NutritionSnapshot, 'per'> &
    Partial<Pick<NutritionSnapshot, 'qty' | 'unit' | 'resolvedQty'>>,
): number | null {
  const { per, qty, unit, resolvedQty } = snapshot;
  if (per === null || qty === undefined || unit === undefined || resolvedQty == null) return null;
  const ml = unit === 'ml' ? qty : unit === 'floz' ? flOzToMl(qty) : null;
  const grams = unit === 'g' ? qty : unit === 'oz' ? lbToKg(qty / 16) * 1000 : null;
  if (per.unit === 'g' && ml !== null) return validDensity(resolvedQty / ml);
  if (per.unit === 'ml' && grams !== null) return validDensity(grams / resolvedQty);
  return null;
}

const MASS_UNITS: readonly ServingUnit[] = ['g', 'oz'];
const VOLUME_UNITS: readonly ServingUnit[] = ['ml', 'floz'];

/** The units and portions a food can be logged in, in picker order: measures first, then named portions. */
export function servingOptionsFor(food: LoggableFood): ServingOption[] {
  const options: ServingOption[] = [];
  const add = (unit: ServingUnit): void => {
    options.push({ unit, portionLabel: null });
  };
  if (food.per.unit === 'serving') add('serving');
  else {
    const own = food.per.unit === 'g' ? MASS_UNITS : VOLUME_UNITS;
    const other = food.per.unit === 'g' ? VOLUME_UNITS : MASS_UNITS;
    own.forEach(add);
    if (food.gPerMl !== null) other.forEach(add);
  }
  const seen = new Set<string>();
  for (const portion of food.portions.slice(0, PORTIONS_MAX)) {
    if (seen.has(portion.label)) continue;
    seen.add(portion.label);
    options.push({ unit: 'portion', portionLabel: portion.label });
  }
  return options;
}

/**
 * Re-expresses a g-basis food in ml or an ml-basis food in g using its density, so `resolveQuantity` (which
 * never converts between mass and volume) can resolve the chosen unit. Returns the food unchanged otherwise.
 */
function rebaseFor(food: LoggableFood, unit: ServingUnit): LoggableFood | null {
  const wantsMass = unit === 'g' || unit === 'oz';
  const wantsVolume = unit === 'ml' || unit === 'floz';
  const density = food.gPerMl;
  if (wantsMass && food.per.unit === 'ml') {
    if (density === null) return null;
    return {
      ...food,
      per: { ...food.per, amount: food.per.amount * density, unit: 'g' },
      portions: food.portions.map((p) => ({ label: p.label, amount: p.amount * density })),
    };
  }
  if (wantsVolume && food.per.unit === 'g') {
    if (density === null) return null;
    return {
      ...food,
      per: { ...food.per, amount: food.per.amount / density, unit: 'ml' },
      portions: food.portions.map((p) => ({ label: p.label, amount: p.amount / density })),
    };
  }
  if ((wantsMass || wantsVolume) && food.per.unit === 'serving') return null;
  return food;
}

/**
 * The snapshot a serving choice produces: the food's reference amount, the quantity resolved into it, copied
 * portions and the scaled totals. Null when the choice cannot be resolved (for example grams of a food that is
 * only known per serving, or a portion the food does not have).
 */
export function buildSnapshot(food: LoggableFood, choice: ServingChoice): NutritionSnapshot | null {
  if (!Number.isFinite(choice.qty) || choice.qty <= 0) return null;
  const portionLabel = choice.unit === 'portion' ? choice.portionLabel : null;
  if (choice.unit === 'portion' && portionLabel === null) return null;
  const based = rebaseFor(food, choice.unit);
  if (!based) return null;
  const basedPortions = based.portions
    .slice(0, PORTIONS_MAX)
    .map((portion) => ({ label: portion.label, amount: portion.amount }));
  const basedPer: NutrientBasis = {
    amount: based.per.amount,
    unit: based.per.unit,
    nutrients: { ...based.per.nutrients },
  };
  const basedQty = resolveQuantity({
    qty: choice.qty,
    unit: choice.unit,
    portionLabel,
    portions: basedPortions,
    per: basedPer,
  });
  if (basedQty === null) return null;
  // Across mass and volume, store the food's own basis and convert the resolved amount back into it, so the
  // snapshot keeps the reference amount as logged and its density stays recoverable (`snapshotDensity`).
  const crossed = based !== food && food.gPerMl !== null;
  const per: NutrientBasis = crossed
    ? { amount: food.per.amount, unit: food.per.unit, nutrients: { ...food.per.nutrients } }
    : basedPer;
  const portions = crossed
    ? food.portions
        .slice(0, PORTIONS_MAX)
        .map((portion) => ({ label: portion.label, amount: portion.amount }))
    : basedPortions;
  const density = food.gPerMl ?? 1;
  const resolvedQty = !crossed
    ? basedQty
    : food.per.unit === 'g'
      ? basedQty * density
      : basedQty / density;
  if (!Number.isFinite(resolvedQty) || resolvedQty <= 0) return null;
  const totals = snapshotTotals({ per, resolvedQty, totals: {}, source: food.source });
  if (!totals) return null;
  return {
    foodKey: food.foodKey,
    source: food.source,
    name: food.name,
    brand: food.brand,
    qty: choice.qty,
    unit: choice.unit,
    portionLabel,
    per,
    resolvedQty,
    portions,
    totals,
  };
}

/**
 * The serving the add-food flow pre-fills: the user's usual serving when it still resolves, else one serving,
 * else the first named portion, else the reference amount (for example 100 g).
 */
export function defaultServing(food: LoggableFood, usual?: ServingChoice | null): ServingChoice {
  if (usual && buildSnapshot(food, usual)) {
    return { qty: usual.qty, unit: usual.unit, portionLabel: usual.portionLabel };
  }
  if (food.per.unit === 'serving') return { qty: 1, unit: 'serving', portionLabel: null };
  const serving = food.portions.find((portion) => portion.label === SERVING_PORTION_LABEL);
  if (serving) return { qty: 1, unit: 'portion', portionLabel: SERVING_PORTION_LABEL };
  const first = food.portions[0];
  if (first) return { qty: 1, unit: 'portion', portionLabel: first.label };
  return { qty: food.per.amount, unit: food.per.unit, portionLabel: null };
}

/**
 * Re-scales a logged snapshot to a new serving using only what the snapshot copied, so editing works offline
 * and never re-reads the food (snapshot immutability: the original `per` stays as logged). Quick-add
 * snapshots cannot be re-scaled and return null.
 */
export function rescaleSnapshot(
  snapshot: NutritionSnapshot,
  choice: ServingChoice,
): NutritionSnapshot | null {
  const food = snapshotLoggable(snapshot);
  return food ? buildSnapshot(food, choice) : null;
}

/** Energy in kcal implied by the macros (Atwater 4/4/9), or null when no macro is known. */
export function macroEnergyKcal(
  totals: Readonly<Partial<Record<'proteinG' | 'carbsG' | 'fatG', number>>>,
): number | null {
  const { proteinG, carbsG, fatG } = totals;
  if (proteinG === undefined && carbsG === undefined && fatG === undefined) return null;
  return 4 * (proteinG ?? 0) + 4 * (carbsG ?? 0) + 9 * (fatG ?? 0);
}
