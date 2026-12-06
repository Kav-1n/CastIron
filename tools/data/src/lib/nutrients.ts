/**
 * USDA FoodData Central nutrient ID mapping, energy fallback chain and physical-plausibility
 * bounds (ARCHITECTURE §11.2–11.3 as amended in B2 fix round 1; ADR-0006 §1).
 *
 * Verified against `nutrient.csv` in USDA FDC `2026-10-29` (Foundation / Branded),
 * `2018-04` (SR Legacy) and `2024-10-31` (Survey / FNDDS).
 *
 * Important USDA CSV quirk handled here:
 * In `FoodData_Central_survey_food_csv_2024-10-31.zip`, `food_nutrient.csv` puts `nutrient_nbr`
 * (e.g. `208`, `203`, `204`, `205`, `269`, `301`) in the `nutrient_id` column instead of
 * `nutrient.id` (`1008`, `1003`, `1004`, `1005`, `2000`, `1087`). In `nutrient.csv`, the 477
 * `id` values and 465–466 `nutrient_nbr` values have zero overlap, so `normalizeUsdaNutrientId`
 * resolves both unambiguously to the canonical `nutrient.id`.
 */
import type { CatalogBasisUnit, NutrientKey, Nutrients } from '@castiron/core/schema';
import { KJ_PER_KCAL } from '@castiron/core/units';
import { round3 } from './deterministic.ts';

export type CanonicalUsdaNutrientId =
  | '1008'
  | '2047'
  | '2048'
  | '1062'
  | '1003'
  | '1004'
  | '1085'
  | '1005'
  | '1050'
  | '1079'
  | '2000'
  | '1063'
  | '1235'
  | '1258'
  | '1257'
  | '1253'
  | '1093'
  | '1092'
  | '1087'
  | '1089'
  | '1114'
  | '1110'
  | '1162'
  | '1018';

/** Maps both `nutrient.id` and `nutrient.nutrient_nbr` (from `nutrient.csv`) to canonical `nutrient.id`. */
export const USDA_NUTRIENT_ID_LOOKUP: Readonly<Record<string, CanonicalUsdaNutrientId>> = {
  // Energy
  '1008': '1008',
  '208': '1008',
  '2047': '2047',
  '957': '2047',
  '2048': '2048',
  '958': '2048',
  '1062': '1062',
  '268': '1062',
  // Macros
  '1003': '1003',
  '203': '1003',
  '1004': '1004',
  '204': '1004',
  '1085': '1085',
  '298': '1085',
  '1005': '1005',
  '205': '1005',
  '1050': '1050',
  '205.2': '1050',
  '1079': '1079',
  '291': '1079',
  '2000': '2000',
  '269': '2000',
  '1063': '1063',
  '269.3': '1063',
  '1235': '1235',
  '539': '1235',
  // Fats & cholesterol
  '1258': '1258',
  '606': '1258',
  '1257': '1257',
  '605': '1257',
  '1253': '1253',
  '601': '1253',
  // Minerals & vitamins & alcohol
  '1093': '1093',
  '307': '1093',
  '1092': '1092',
  '306': '1092',
  '1087': '1087',
  '301': '1087',
  '1089': '1089',
  '303': '1089',
  '1114': '1114',
  '328': '1114',
  '1110': '1110',
  '324': '1110',
  '1162': '1162',
  '401': '1162',
  '1018': '1018',
  '221': '1018',
};

export function normalizeUsdaNutrientId(rawId: string): CanonicalUsdaNutrientId | null {
  return USDA_NUTRIENT_ID_LOOKUP[rawId] ?? null;
}

export type EnergySource = '1008' | '2047' | '2048' | '1062_kj' | '4p_4c_9f';

export type NutrientDropReason = 'invalid_nutrient_value' | 'missing_energy' | 'implausible';

export type ResolvedNutrientsResult =
  | { readonly ok: true; readonly nutrients: Nutrients; readonly energySource: EnergySource }
  | { readonly ok: false; readonly reason: NutrientDropReason };

const IU_PER_MCG_VITAMIN_D = 40;

/**
 * Per-100-unit physical + FDA label-rounding upper bounds (multiplied by 1.5 when `basis === 'ml'`,
 * coordinator decision in B2 fix round 2 R2):
 * - `energyKcal`: 950 kcal (keeps FDA-rounded oils/shortenings such as 130 kcal / 14 g = 928.571 kcal);
 * - `singleGramNutrient`: 105 g on each of protein, carbs, fat, sugars and fiber;
 * - `macroSumG`: 115 g on `round3(protein + carbs + fat)`;
 * - `sodiumMg`: 40,000 mg.
 */
export const PLAUSIBILITY_PER_100G = {
  energyKcal: 950,
  singleGramNutrient: 105,
  macroSumG: 115,
  sodiumMg: 40_000,
  mlMultiplier: 1.5,
} as const;

/**
 * Returns `true` when `nutrients` (per 100 `basis` units) stay within `PLAUSIBILITY_PER_100G`:
 * - energy ≤ 950 kcal;
 * - each of protein, carbs, fat, sugars and fiber ≤ 105 g;
 * - protein + carbs + fat ≤ 115 g;
 * - sodium ≤ 40,000 mg;
 * with every bound multiplied by 1.5 when `basis === 'ml'` (for dense liquids such as honey/syrups).
 * Shipped values are never clamped or rewritten.
 */
export function isPhysicallyPlausible(
  nutrients: Nutrients,
  basis: CatalogBasisUnit = 'g',
): boolean {
  const mult = basis === 'ml' ? PLAUSIBILITY_PER_100G.mlMultiplier : 1;
  const maxEnergy = PLAUSIBILITY_PER_100G.energyKcal * mult;
  const maxSingleG = PLAUSIBILITY_PER_100G.singleGramNutrient * mult;
  const maxSumG = PLAUSIBILITY_PER_100G.macroSumG * mult;
  const maxSodiumMg = PLAUSIBILITY_PER_100G.sodiumMg * mult;

  if ((nutrients.energyKcal ?? 0) > maxEnergy) return false;

  const p = nutrients.proteinG ?? 0;
  const c = nutrients.carbsG ?? 0;
  const f = nutrients.fatG ?? 0;
  const sugars = nutrients.sugarsG ?? 0;
  const fiber = nutrients.fiberG ?? 0;

  if (
    p > maxSingleG ||
    c > maxSingleG ||
    f > maxSingleG ||
    sugars > maxSingleG ||
    fiber > maxSingleG
  ) {
    return false;
  }
  if (round3(p + c + f) > maxSumG) {
    return false;
  }
  if ((nutrients.sodiumMg ?? 0) > maxSodiumMg) {
    return false;
  }
  return true;
}

export interface ResolveNutrientsOptions {
  /** Multiplier applied before the single 3-decimal rounding step (e.g. `gramsPerMl` on `ml`-basis generic foods). */
  readonly scaleFactor?: number;
  /** Basis unit for physical-plausibility ceiling checks (`'g'` default, `'ml'` scales bounds by 1.5). */
  readonly basis?: CatalogBasisUnit;
}

/**
 * Resolves a map of canonical USDA nutrient IDs → raw numeric amounts into Castiron's
 * `Nutrients` object (scaled once by `scaleFactor` if provided and rounded once to 3 decimals):
 *
 * - Rejects records containing any non-finite or negative mapped nutrient (`invalid_nutrient_value`).
 * - Energy fallback chain: `1008` → `2047` → `2048` → `1062 ÷ 4.184` → `4P + 4C + 9F` **only**
 *   when protein (`1003`), carbs (`1005`/`1050`) and fat (`1004`/`1085`) are **all** present.
 *   Otherwise returns `missing_energy`.
 * - Enforces `isPhysicallyPlausible` (`implausible`).
 * - Missing nutrients remain absent (never synthesized as `0`).
 */
export function resolveUsdaNutrients(
  rawById: ReadonlyMap<CanonicalUsdaNutrientId, number>,
  options: ResolveNutrientsOptions = {},
): ResolvedNutrientsResult {
  for (const val of rawById.values()) {
    if (!Number.isFinite(val) || val < 0) {
      return { ok: false, reason: 'invalid_nutrient_value' };
    }
  }

  const scale = options.scaleFactor ?? 1;
  const basis = options.basis ?? 'g';
  const get = (id: CanonicalUsdaNutrientId): number | undefined => rawById.get(id);

  const protein = get('1003');
  const fat = get('1004') ?? get('1085');
  const carbs = get('1005') ?? get('1050');
  const fiber = get('1079');
  const sugars = get('2000') ?? get('1063');
  const addedSugars = get('1235');
  const satFat = get('1258');
  const transFat = get('1257');
  const cholesterol = get('1253');
  const sodium = get('1093');
  const potassium = get('1092');
  const calcium = get('1087');
  const iron = get('1089');
  const vitDMcg =
    get('1114') ??
    (get('1110') !== undefined ? (get('1110') ?? 0) / IU_PER_MCG_VITAMIN_D : undefined);
  const vitC = get('1162');
  const alcohol = get('1018');

  let energyKcal: number | undefined;
  let energySource: EnergySource | undefined;

  const e1008 = get('1008');
  const e2047 = get('2047');
  const e2048 = get('2048');
  const e1062 = get('1062');

  if (e1008 !== undefined) {
    energyKcal = e1008;
    energySource = '1008';
  } else if (e2047 !== undefined) {
    energyKcal = e2047;
    energySource = '2047';
  } else if (e2048 !== undefined) {
    energyKcal = e2048;
    energySource = '2048';
  } else if (e1062 !== undefined) {
    energyKcal = e1062 / KJ_PER_KCAL;
    energySource = '1062_kj';
  } else if (protein !== undefined && carbs !== undefined && fat !== undefined) {
    energyKcal = 4 * protein + 4 * carbs + 9 * fat;
    energySource = '4p_4c_9f';
  }

  if (energyKcal === undefined || energySource === undefined) {
    return { ok: false, reason: 'missing_energy' };
  }

  const out: Nutrients = {
    energyKcal: round3(energyKcal * scale),
  };

  const setIfDefined = (key: NutrientKey, val: number | undefined): void => {
    if (val !== undefined) {
      out[key] = round3(val * scale);
    }
  };

  setIfDefined('proteinG', protein);
  setIfDefined('carbsG', carbs);
  setIfDefined('fatG', fat);
  setIfDefined('fiberG', fiber);
  setIfDefined('sugarsG', sugars);
  setIfDefined('addedSugarsG', addedSugars);
  setIfDefined('satFatG', satFat);
  setIfDefined('transFatG', transFat);
  setIfDefined('cholesterolMg', cholesterol);
  setIfDefined('sodiumMg', sodium);
  setIfDefined('potassiumMg', potassium);
  setIfDefined('calciumMg', calcium);
  setIfDefined('ironMg', iron);
  setIfDefined('vitaminDMcg', vitDMcg);
  setIfDefined('vitaminCMg', vitC);
  setIfDefined('alcoholG', alcohol);

  if (!isPhysicallyPlausible(out, basis)) {
    return { ok: false, reason: 'implausible' };
  }

  return {
    ok: true,
    nutrients: out,
    energySource,
  };
}
