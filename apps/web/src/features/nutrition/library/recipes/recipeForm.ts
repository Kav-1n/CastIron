/**
 * The recipe form as data (FD-6): typed servings and cooked weight, the ingredient snapshots, validation into one
 * `recipes` record, and the live nutrition preview. Totals are never stored: they come from core's `recipeTotals`, the
 * same math the logged entry uses, so the preview, the recipe's per-serving values and a logged entry agree.
 */
import { recipeTotals } from '@castiron/core/nutrition';
import {
  NAME_MAX,
  NOTE_MAX,
  RECIPE_INGREDIENTS_MAX,
  type Nutrients,
  type Recipe,
  type SnapshotItem,
} from '@castiron/core/schema';
import { SUMMARY_KEYS, type NutrientSum, type SummaryKey } from '../../format';
import { formatInputNumber, readDecimal } from '../../numbers';
import { LIBRARY_COPY } from '../copy';
import { fieldsOf } from '../fields';

export interface RecipeDraft {
  readonly name: string;
  readonly servings: string;
  readonly cookedWeight: string;
  readonly notes: string;
  readonly ingredients: readonly SnapshotItem[];
}

export const SERVINGS_MAX = 1000;
export const COOKED_WEIGHT_MAX = 100_000;

export function emptyRecipeDraft(): RecipeDraft {
  return { name: '', servings: '1', cookedWeight: '', notes: '', ingredients: [] };
}

export function draftFromRecipe(recipe: Recipe, locale?: string): RecipeDraft {
  return {
    name: recipe.name,
    servings: formatInputNumber(recipe.servings, locale),
    cookedWeight:
      recipe.cookedWeightG === null ? '' : formatInputNumber(recipe.cookedWeightG, locale),
    notes: recipe.notes,
    ingredients: recipe.ingredients,
  };
}

interface Reading {
  readonly servings: number | null;
  readonly cookedWeightG: number | null | undefined;
}

/** Servings (null when invalid) and cooked weight (`undefined` when invalid, null when blank). */
function readNumbers(draft: RecipeDraft, locale?: string): Reading {
  const options = (max: number) => ({ max, positive: true, ...(locale ? { locale } : {}) });
  const servings = readDecimal(draft.servings, options(SERVINGS_MAX));
  const weight = readDecimal(draft.cookedWeight, options(COOKED_WEIGHT_MAX));
  return {
    servings: servings.ok ? servings.value : null,
    cookedWeightG: weight.ok ? weight.value : weight.error === 'empty' ? null : undefined,
  };
}

export type RecipeFields = Omit<Recipe, 'id' | 'v' | 'fieldHlc' | 'hlc' | 'deleted' | 'updatedAt'>;

export interface RecipeResult {
  readonly fields: RecipeFields | null;
  readonly errors: Readonly<Record<string, string>>;
}

/**
 * The record the draft saves as: the one function Save and the size guard both build it with, so they cannot drift.
 * Typed servings and cooked weight go in when they parse; the stand-ins (1 and null) only when they do not, which
 * the size guard needs while the draft is unfinished (validation never uses a stand-in).
 */
export function recipeRecordFields(
  draft: RecipeDraft,
  locale: string | undefined,
  base: Recipe | null,
): RecipeFields {
  const read = readNumbers(draft, locale);
  const name = draft.name.trim();
  return {
    ...(base ? fieldsOf<'recipes'>(base) : { archived: false }),
    name: name === '' ? 'x' : name,
    servings: read.servings ?? 1,
    cookedWeightG: read.cookedWeightG ?? null,
    ingredients: [...draft.ingredients],
    notes: draft.notes.trimEnd(),
  };
}

/** Validates the draft into the fields of one record; `base` keeps unknown fields of a stored recipe. */
export function validateRecipe(
  draft: RecipeDraft,
  locale: string | undefined,
  base: Recipe | null,
): RecipeResult {
  const errors: Record<string, string> = {};
  const name = draft.name.trim();
  if (name === '') errors['name'] = LIBRARY_COPY.nameRequired;
  else if (name.length > NAME_MAX) errors['name'] = LIBRARY_COPY.nameTooLong;
  if (draft.notes.length > NOTE_MAX) errors['notes'] = LIBRARY_COPY.notesTooLong;
  const read = readNumbers(draft, locale);
  if (read.servings === null) errors['servings'] = LIBRARY_COPY.servingsInvalid;
  if (read.cookedWeightG === undefined) errors['cookedWeight'] = LIBRARY_COPY.cookedWeightInvalid;
  if (draft.ingredients.length === 0) errors['ingredients'] = LIBRARY_COPY.ingredientsNeeded;
  if (draft.ingredients.length > RECIPE_INGREDIENTS_MAX)
    errors['ingredients'] = LIBRARY_COPY.recipeFull;
  if (
    Object.keys(errors).length > 0 ||
    read.servings === null ||
    read.cookedWeightG === undefined
  ) {
    return { fields: null, errors };
  }
  return { fields: recipeRecordFields(draft, locale, base), errors };
}

export interface RecipePreview {
  readonly perServing: Readonly<Record<SummaryKey, NutrientSum>>;
  readonly per100Cooked: Readonly<Record<SummaryKey, NutrientSum>> | null;
  /** Ingredients with no data for a macro the recipe still has some of, by key, for the calm "missing" note. */
  readonly missing: Readonly<Record<string, number>>;
  readonly entryCount: number;
}

function sums(
  nutrients: Nutrients,
  missing: Readonly<Record<string, number>>,
  entryCount: number,
): Record<SummaryKey, NutrientSum> {
  const out = {} as Record<SummaryKey, NutrientSum>;
  for (const key of SUMMARY_KEYS) {
    const value = nutrients[key];
    out[key] =
      value === undefined
        ? { sum: 0, known: 0, unknown: missing[key] ?? entryCount }
        : { sum: value, known: entryCount, unknown: 0 };
  }
  return out;
}

/** The live preview, or null while the servings are not a valid number or an ingredient cannot be totalled. */
export function previewRecipe(draft: RecipeDraft, locale?: string): RecipePreview | null {
  const read = readNumbers(draft, locale);
  if (read.servings === null || read.cookedWeightG === undefined) return null;
  const totals = recipeTotals({
    ingredients: draft.ingredients,
    servings: read.servings,
    cookedWeightG: read.cookedWeightG,
  });
  if (!totals) return null;
  return {
    perServing: sums(totals.perServing, totals.missing, totals.entryCount),
    per100Cooked: totals.per100CookedGrams
      ? sums(totals.per100CookedGrams, totals.missing, totals.entryCount)
      : null,
    missing: totals.missing,
    entryCount: totals.entryCount,
  };
}
