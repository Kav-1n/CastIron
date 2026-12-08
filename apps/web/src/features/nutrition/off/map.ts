/**
 * Open Food Facts product -> Castiron food (B5b-1 D4).
 *
 * Open Food Facts data is crowd-sourced (ODbL), so every product is untrusted: numbers are checked, text is clamped and
 * a product without usable energy is dropped rather than shown with a made-up zero. The `*_100g` nutriment fields are
 * already normalized by Open Food Facts (mass nutrients in grams, `energy-kcal_100g` in kcal, `energy-kj_100g` in kJ);
 * the `*_unit` and `*_value` fields describe the label as printed and are ignored.
 *
 * A cached or searched product is stored in `foodCache` (`off:<gtin14>`) in the UPC-shard shape (`basis`, per-100
 * `nutrients`, `servingSize`, `servingUnit`, `household`), which the search worker already reads.
 */
import type { LoggableFood } from '@castiron/core/nutrition';
import { NAME_MAX, normalizeText, PORTION_LABEL_MAX } from '@castiron/core/schema';
import { kjToKcal } from '@castiron/core/units';

/** The fields of a product that the mapper reads (the Zod schema in `schema.ts` produces this shape). */
export interface OffProductData {
  readonly code?: string | number | null | undefined;
  readonly product_name?: string | null | undefined;
  /** A comma-separated string on the product API, an array of taxonomy tags (`xx:Nordic`) on the search API. */
  readonly brands?: string | readonly string[] | null | undefined;
  readonly nutriments?: Readonly<Record<string, unknown>> | null | undefined;
  readonly serving_size?: string | number | null | undefined;
  readonly serving_quantity?: string | number | null | undefined;
  readonly nutrition_data_per?: string | null | undefined;
}

type Nutrients = LoggableFood['per']['nutrients'];

/** A mapped product, per 100 `basis` units; what `foodCache` stores under `off:<gtin14>`. */
export interface OffFood {
  readonly name: string;
  readonly brand: string | null;
  readonly basis: 'g' | 'ml';
  readonly nutrients: Nutrients;
  readonly servingSize: number | null;
  readonly servingUnit: 'g' | 'ml' | null;
  readonly household: string | null;
}

/** Largest serving a product may declare; a larger `serving_quantity` is a data error. */
const SERVING_MAX = 5000;
const SERVING_PORTION_LABEL = 'serving';

/** A finite number from a JSON number or a numeric string; anything else is undefined. */
function numberOf(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && /^\s*-?\d+(?:[.,]\d+)?\s*$/.test(value)) {
    const parsed = Number(value.trim().replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** A non-negative finite per-100 value, or undefined. */
function amountOf(
  nutriments: Readonly<Record<string, unknown>>,
  field: string,
): number | undefined {
  const value = numberOf(nutriments[field]);
  return value !== undefined && value >= 0 ? value : undefined;
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = normalizeText(value.replace(/\s+/g, ' '));
  if (text === '') return null;
  return text.length > max ? text.slice(0, max).trimEnd() : text;
}

/** A leading language prefix of a taxonomy tag: `xx:` (unknown language), `en:`, `fr:`, ... */
const LANGUAGE_PREFIX_RE = /^[a-z]{2,3}(?:-[a-z]{2,4})?:/i;

/**
 * The first brand: the first non-empty entry of the search API's tag array, or the first part of the product API's
 * comma-separated string. A leading language prefix is dropped; the tag's own capitalisation is kept as sent.
 */
function firstBrand(value: unknown): string | null {
  const parts: readonly unknown[] =
    typeof value === 'string' ? value.split(',') : Array.isArray(value) ? value : [];
  for (const part of parts) {
    const text = cleanText(
      typeof part === 'string' ? part.replace(LANGUAGE_PREFIX_RE, '') : part,
      NAME_MAX,
    );
    if (text !== null) return text;
  }
  return null;
}

/** Energy per 100: kcal, else kJ / 4.184, else 4P + 4C + 9F when all three macros are present. */
function energyKcal(nutriments: Readonly<Record<string, unknown>>): number | undefined {
  const kcal = amountOf(nutriments, 'energy-kcal_100g');
  if (kcal !== undefined) return round(kcal, 2);
  const kj = amountOf(nutriments, 'energy-kj_100g');
  if (kj !== undefined) return round(kjToKcal(kj), 2);
  const protein = amountOf(nutriments, 'proteins_100g');
  const carbs = amountOf(nutriments, 'carbohydrates_100g');
  const fat = amountOf(nutriments, 'fat_100g');
  if (protein === undefined || carbs === undefined || fat === undefined) return undefined;
  return round(4 * protein + 4 * carbs + 9 * fat, 2);
}

/** Per-100 nutrients, or null when the product has no usable energy. Unreported nutrients are left out, never 0. */
export function mapOffNutrients(
  nutriments: Readonly<Record<string, unknown>> | null | undefined,
): Nutrients | null {
  if (!nutriments) return null;
  const energy = energyKcal(nutriments);
  if (energy === undefined) return null;
  const out: Record<string, number> = { energyKcal: energy };
  const grams = (field: string, key: string): void => {
    const value = amountOf(nutriments, field);
    if (value !== undefined) out[key] = round(value, 3);
  };
  /** Open Food Facts reports minerals and cholesterol in grams per 100; Castiron stores milligrams. */
  const milligrams = (field: string, key: string): number | undefined => {
    const value = amountOf(nutriments, field);
    if (value === undefined) return undefined;
    const converted = round(value * 1000, 3);
    out[key] = converted;
    return converted;
  };
  grams('proteins_100g', 'proteinG');
  grams('carbohydrates_100g', 'carbsG');
  grams('fat_100g', 'fatG');
  grams('fiber_100g', 'fiberG');
  grams('sugars_100g', 'sugarsG');
  grams('added-sugars_100g', 'addedSugarsG');
  grams('saturated-fat_100g', 'satFatG');
  grams('trans-fat_100g', 'transFatG');
  grams('alcohol_100g', 'alcoholG');
  grams('polyols_100g', 'polyolsG');
  milligrams('cholesterol_100g', 'cholesterolMg');
  if (milligrams('sodium_100g', 'sodiumMg') === undefined) {
    // Salt is 40 % sodium by mass.
    const salt = amountOf(nutriments, 'salt_100g');
    if (salt !== undefined) out['sodiumMg'] = round(salt * 0.4 * 1000, 3);
  }
  milligrams('potassium_100g', 'potassiumMg');
  milligrams('calcium_100g', 'calciumMg');
  milligrams('iron_100g', 'ironMg');
  milligrams('vitamin-c_100g', 'vitaminCMg');
  const vitaminD = amountOf(nutriments, 'vitamin-d_100g');
  if (vitaminD !== undefined) out['vitaminDMcg'] = round(vitaminD * 1_000_000, 3);
  return out;
}

const LIQUID_RE =
  /(?:\bml\b|\bcl\b|\bdl\b|\bl\b|\blitres?\b|\bliters?\b|\bfl\.?\s?oz\b|\d(?:ml|cl|dl|l)\b)/i;
const BARE_AMOUNT_RE = /^[\d.,\s]+(?:g|ml|oz|fl\.?\s?oz|cl|dl|l)\.?$/i;

/** The serving a product declares: an amount in the basis unit plus the household label when it says more. */
function servingOf(
  product: OffProductData,
  basis: 'g' | 'ml',
): Pick<OffFood, 'servingSize' | 'servingUnit' | 'household'> {
  const quantity = numberOf(product.serving_quantity);
  if (quantity === undefined || quantity <= 0 || quantity > SERVING_MAX) {
    return { servingSize: null, servingUnit: null, household: null };
  }
  const label = cleanText(
    typeof product.serving_size === 'number' ? null : product.serving_size,
    400,
  );
  const household =
    label !== null &&
    label.length <= PORTION_LABEL_MAX &&
    label.toLowerCase() !== SERVING_PORTION_LABEL &&
    !BARE_AMOUNT_RE.test(label)
      ? label
      : null;
  return { servingSize: round(quantity, 2), servingUnit: basis, household };
}

/**
 * The unit the per-100 values are in. Open Food Facts says so in `nutrition_data_per` (`100g`, `100ml`, or `serving`
 * when the label is per serving); only when that field is missing or says something else does the serving text
 * decide (a litre-like unit means ml).
 */
function basisOf(product: OffProductData): 'g' | 'ml' {
  const per = typeof product.nutrition_data_per === 'string' ? product.nutrition_data_per : '';
  const declared = per.replace(/\s+/g, '').toLowerCase();
  if (declared === '100ml') return 'ml';
  if (declared === '100g') return 'g';
  const servingText = typeof product.serving_size === 'string' ? product.serving_size : '';
  return LIQUID_RE.test(servingText) ? 'ml' : 'g';
}

/** Maps a product, or null when it has no name or no usable energy. */
export function mapOffProduct(product: OffProductData): OffFood | null {
  const name = cleanText(product.product_name, NAME_MAX);
  if (name === null) return null;
  const nutrients = mapOffNutrients(product.nutriments);
  if (nutrients === null) return null;
  const basis = basisOf(product);
  return {
    name,
    brand: firstBrand(product.brands),
    basis,
    nutrients,
    ...servingOf(product, basis),
  };
}

/** The code Open Food Facts is asked about: the GTIN-14 without its leading zero (the API wants GTIN-13 for EAN/UPC). */
export function offCode(gtin14: string): string {
  return gtin14.startsWith('0') ? gtin14.slice(1) : gtin14;
}

/** The `foodCache` key of a product. */
export function offKey(gtin14: string): string {
  return `off:${gtin14}`;
}

/** A search hit's code as a GTIN-14, or null when it isn't an 8-14 digit code. */
export function gtin14OfCode(code: unknown): string | null {
  const text = typeof code === 'number' ? String(code) : code;
  if (typeof text !== 'string' || !/^\d{8,14}$/.test(text)) return null;
  return text.padStart(14, '0');
}

/** A cached or mapped product as a loggable food (`off:<gtin14>`, source `off`). */
export function offLoggable(gtin14: string, food: OffFood): LoggableFood {
  const portions: { label: string; amount: number }[] = [];
  if (food.servingSize !== null && food.servingUnit === food.basis) {
    portions.push({ label: SERVING_PORTION_LABEL, amount: food.servingSize });
    if (food.household !== null && food.household !== SERVING_PORTION_LABEL) {
      portions.push({ label: food.household, amount: food.servingSize });
    }
  }
  return {
    foodKey: offKey(gtin14),
    source: 'off',
    name: food.name,
    brand: food.brand,
    per: { amount: 100, unit: food.basis, nutrients: { ...food.nutrients } },
    portions,
    gPerMl: null,
  };
}
