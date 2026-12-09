/**
 * Multi-add (FD-8, B5a "Add food"): one food per line, comma, semicolon, sentence or "and", each with an optional
 * leading amount ("200 g chicken breast", "1 1/2 cups cooked rice", "2 large eggs"). Parsing is B1b's
 * `parseFoodLines`, always with the locale's decimal separator, so a de-DE "1,500 kg" reads as 1.5 kg. Pure: the
 * search worker matches each query, and {@link choiceFor} turns the parsed amount into a serving of the matched food.
 */
import {
  buildSnapshot,
  defaultServing,
  type LoggableFood,
  type ServingChoice,
} from '@castiron/core/nutrition';
import {
  decimalSeparatorFor,
  parseFoodLines,
  type FoodLine,
  type FoodLineAmount,
} from '@castiron/core/text';

export const MULTI_ADD_HELPER =
  'Enter one food per line or separate foods with commas — for example: 200 g chicken breast, 1 1/2 cups cooked rice, 2 large eggs.';

export type MultiAddListError = 'tooLong' | 'tooManyItems';
export type MultiAddLineError = 'missingFood' | 'invalidQuantity';

/** D1 copy (`screens/food.md` Route 3, Multi-Add text). The limits are core's `NOTE_MAX` and `FOOD_LINES_MAX`. */
export const MULTI_ADD_TEXT: Readonly<Record<MultiAddListError | MultiAddLineError, string>> = {
  tooLong:
    'That text is over 2,000 characters. Split it into two smaller lists and add them one at a time.',
  tooManyItems: 'You can parse up to 50 foods at once. Split the list into smaller batches.',
  missingFood: 'Add a food name for this line, or remove it.',
  invalidQuantity: 'Amount must be greater than 0 (for example, 150 g or 1.5 cups).',
};

export function noMatchText(query: string): string {
  return `No match found for '${query}'`;
}

export const UNIT_MISMATCH_TEXT =
  "This food can't be measured that way. Try grams or servings, for example 1 serving.";

/** One parsed item: core's `FoodLine`, either `{ source, amount, query }` or `{ source, error }`. */
export type ParsedLine = FoodLine;
/** A parsed item that names a food. */
export type ParsedFood = Extract<FoodLine, { readonly query: string }>;

export type MultiAddParse =
  | { readonly ok: true; readonly lines: readonly ParsedLine[] }
  | { readonly ok: false; readonly error: MultiAddListError };

/** Splits and parses a pasted or dictated list with the locale's decimal separator. */
export function parseMultiAdd(text: string, locale?: string): MultiAddParse {
  const result = parseFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) });
  return result.ok ? { ok: true, lines: result.items } : { ok: false, error: result.error };
}

export function lineError(line: ParsedLine): MultiAddLineError | null {
  return 'error' in line ? line.error : null;
}

/** Spoken and written portion words that name the same thing as a food's portion label. */
const PORTION_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  cup: ['cup', 'cups', 'c'],
  tbsp: ['tbsp', 'tablespoon', 'tablespoons', 'tbs'],
  tsp: ['tsp', 'teaspoon', 'teaspoons'],
  'extra large': ['extra large', 'xl', 'jumbo'],
};

/** Millilitres in one cup, tablespoon or teaspoon (US customary), for foods that have a density but no such portion. */
const VOLUME_ML: Readonly<Record<string, number>> = { cup: 240, tbsp: 15, tsp: 5 };

function portionFor(food: LoggableFood, label: string): string | null {
  const words = PORTION_SYNONYMS[label] ?? [label, `${label}s`];
  const found = food.portions.find((portion) => {
    const name = portion.label
      .toLowerCase()
      .replace(/^\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?\s*/u, '')
      .trim();
    return words.some(
      (word) => name === word || name.startsWith(`${word} `) || name.startsWith(`${word},`),
    );
  });
  return found ? found.label : null;
}

function valid(food: LoggableFood, choice: ServingChoice): ServingChoice | null {
  return buildSnapshot(food, choice) ? choice : null;
}

const NON_COUNT_PORTION_RE =
  /^\d*(?:[.,]\d+)?(?:\s*\/\s*\d+)?\s*(?:cups?|tbsp|tablespoons?|tsp|teaspoons?|fl\.?\s*oz|fluid\s+ounces?|oz|ounces?|ml|g|grams?|kg|lb|pounds?|nlea\s+serving|guideline)\b/iu;

/** For bare counts ("1 banana", "2 eggs"), prefer a medium/whole/unit portion over "1 cup, mashed". */
function countPortionFor(food: LoggableFood): string | null {
  const candidates = food.portions.filter(
    (portion) => !NON_COUNT_PORTION_RE.test(portion.label.trim()),
  );
  if (candidates.length === 0) return null;
  const preferred =
    candidates.find((portion) => /\bmedium\b/iu.test(portion.label)) ??
    candidates.find((portion) => /\b(whole|regular|large)\b/iu.test(portion.label)) ??
    candidates[0];
  return preferred?.label ?? null;
}

/** The serving a parsed amount asks for, of `food`; null when the food can't be measured that way. */
export function choiceFor(food: LoggableFood, amount: FoodLineAmount | null): ServingChoice | null {
  const usual = defaultServing(food);
  if (amount === null) return valid(food, usual);
  const qty = amount.quantity;
  const times = (): ServingChoice | null => valid(food, { ...usual, qty: usual.qty * qty });
  switch (amount.kind) {
    case 'measure':
      return valid(food, { qty, unit: amount.unit, portionLabel: null });
    case 'count': {
      const whole = countPortionFor(food);
      if (whole) {
        const picked = valid(food, { qty, unit: 'portion', portionLabel: whole });
        if (picked) return picked;
      }
      return times();
    }
    case 'portion': {
      if (amount.label === 'serving') {
        return food.per.unit === 'serving'
          ? valid(food, { qty, unit: 'serving', portionLabel: null })
          : times();
      }
      const label = portionFor(food, amount.label);
      if (label) return valid(food, { qty, unit: 'portion', portionLabel: label });
      const ml = VOLUME_ML[amount.label];
      if (ml !== undefined) return valid(food, { qty: qty * ml, unit: 'ml', portionLabel: null });
      return times();
    }
  }
}
