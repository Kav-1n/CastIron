/**
 * Multi-add parsing (B5a "Add food" multi-add): one food per line or comma, each with an optional leading amount and
 * unit ("200 g chicken breast", "1 1/2 cups cooked rice", "2 large eggs"). Pure: the worker matches the food names,
 * and {@link choiceFor} turns the amount into a serving of the matched food.
 */
import {
  buildSnapshot,
  defaultServing,
  type LoggableFood,
  type ServingChoice,
} from '@castiron/core/nutrition';

export const MULTI_ADD_TEXT_MAX = 2_000;
export const MULTI_ADD_ITEMS_MAX = 50;

export const MULTI_ADD_HELPER =
  'Enter one food per line or separate foods with commas — for example: 200 g chicken breast, 1 1/2 cups cooked rice, 2 large eggs.';

export type MultiAddListError = 'tooLong' | 'tooManyItems';
export type MultiAddLineError = 'missingFood' | 'invalidQuantity';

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

/** How a line's unit word is measured. */
type UnitKind =
  | { readonly kind: 'measure'; readonly unit: 'g' | 'oz' | 'ml' | 'floz'; readonly factor: number }
  | { readonly kind: 'volumeWord'; readonly word: string; readonly ml: number }
  | { readonly kind: 'serving' }
  | { readonly kind: 'portionWord'; readonly word: string };

export interface ParsedLine {
  readonly raw: string;
  /** Null when the line has no amount (log one usual serving). */
  readonly qty: number | null;
  readonly unit: UnitKind | null;
  /** The food name to search for. */
  readonly query: string;
  readonly error: MultiAddLineError | null;
}

const MEASURES: Readonly<Record<string, UnitKind>> = {
  g: { kind: 'measure', unit: 'g', factor: 1 },
  gr: { kind: 'measure', unit: 'g', factor: 1 },
  gram: { kind: 'measure', unit: 'g', factor: 1 },
  grams: { kind: 'measure', unit: 'g', factor: 1 },
  kg: { kind: 'measure', unit: 'g', factor: 1000 },
  kilogram: { kind: 'measure', unit: 'g', factor: 1000 },
  kilograms: { kind: 'measure', unit: 'g', factor: 1000 },
  oz: { kind: 'measure', unit: 'oz', factor: 1 },
  ounce: { kind: 'measure', unit: 'oz', factor: 1 },
  ounces: { kind: 'measure', unit: 'oz', factor: 1 },
  lb: { kind: 'measure', unit: 'oz', factor: 16 },
  lbs: { kind: 'measure', unit: 'oz', factor: 16 },
  pound: { kind: 'measure', unit: 'oz', factor: 16 },
  pounds: { kind: 'measure', unit: 'oz', factor: 16 },
  ml: { kind: 'measure', unit: 'ml', factor: 1 },
  milliliter: { kind: 'measure', unit: 'ml', factor: 1 },
  milliliters: { kind: 'measure', unit: 'ml', factor: 1 },
  millilitre: { kind: 'measure', unit: 'ml', factor: 1 },
  millilitres: { kind: 'measure', unit: 'ml', factor: 1 },
  l: { kind: 'measure', unit: 'ml', factor: 1000 },
  liter: { kind: 'measure', unit: 'ml', factor: 1000 },
  liters: { kind: 'measure', unit: 'ml', factor: 1000 },
  litre: { kind: 'measure', unit: 'ml', factor: 1000 },
  litres: { kind: 'measure', unit: 'ml', factor: 1000 },
  floz: { kind: 'measure', unit: 'floz', factor: 1 },
  cup: { kind: 'volumeWord', word: 'cup', ml: 240 },
  cups: { kind: 'volumeWord', word: 'cup', ml: 240 },
  tbsp: { kind: 'volumeWord', word: 'tbsp', ml: 15 },
  tablespoon: { kind: 'volumeWord', word: 'tbsp', ml: 15 },
  tablespoons: { kind: 'volumeWord', word: 'tbsp', ml: 15 },
  tsp: { kind: 'volumeWord', word: 'tsp', ml: 5 },
  teaspoon: { kind: 'volumeWord', word: 'tsp', ml: 5 },
  teaspoons: { kind: 'volumeWord', word: 'tsp', ml: 5 },
  serving: { kind: 'serving' },
  servings: { kind: 'serving' },
};

/** Size and piece words matched against a food's named portions ("2 large eggs" → the "large" portion). */
const PORTION_WORDS: Readonly<Record<string, string>> = {
  large: 'large',
  medium: 'medium',
  small: 'small',
  slice: 'slice',
  slices: 'slice',
  piece: 'piece',
  pieces: 'piece',
  scoop: 'scoop',
  scoops: 'scoop',
};

const VULGAR: Readonly<Record<string, number>> = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅛': 1 / 8,
};

/** Splits a pasted list into lines (newlines, and commas not followed by a digit, so "1,5 cups" stays whole). */
export function splitMultiAdd(text: string): {
  readonly lines: string[];
  readonly error: MultiAddListError | null;
} {
  if (text.length > MULTI_ADD_TEXT_MAX) return { lines: [], error: 'tooLong' };
  const lines = text
    .split(/\r?\n|,(?!\d)/u)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length > MULTI_ADD_ITEMS_MAX) return { lines: [], error: 'tooManyItems' };
  return { lines, error: null };
}

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const AMOUNT_RE = new RegExp(
  String.raw`^(-?)(?:(\d+)\s+(\d+)\s*/\s*(\d+)|(\d+)\s*/\s*(\d+)|(\d+)?\s*([½⅓⅔¼¾⅛])|(${NUMBER}))(?=\s|[a-z]|$)`,
  'iu',
);

function readAmount(line: string): {
  readonly qty: number | null;
  readonly rest: string;
  readonly negative: boolean;
} {
  const match = AMOUNT_RE.exec(line);
  if (!match) return { qty: null, rest: line, negative: false };
  const [whole, minus, mixedInt, mixedNum, mixedDen, num, den, vulgarInt, vulgar, plain] = match;
  let qty: number;
  if (mixedInt !== undefined && mixedNum !== undefined && mixedDen !== undefined) {
    qty = Number(mixedInt) + Number(mixedNum) / Number(mixedDen);
  } else if (num !== undefined && den !== undefined) {
    qty = Number(num) / Number(den);
  } else if (vulgar !== undefined) {
    qty = Number(vulgarInt ?? 0) + (VULGAR[vulgar] ?? 0);
  } else {
    qty = Number((plain ?? '').replace(',', '.'));
  }
  return { qty, rest: line.slice(whole.length).trim(), negative: minus === '-' };
}

/** Reads one line: amount, unit word and food name. */
export function parseLine(raw: string): ParsedLine {
  const line = raw.trim();
  const amount = readAmount(line);
  let rest = amount.rest;
  let unit: UnitKind | null = null;
  const flOz = /^(fl\.?\s*oz\.?|fluid\s+ounces?)(?=\s|$)/iu.exec(rest);
  if (flOz) {
    unit = MEASURES['floz'] ?? null;
    rest = rest.slice(flOz[0].length).trim();
  } else {
    const word = /^([a-z]+)\.?(?=\s|$)/iu.exec(rest);
    const key = word?.[1]?.toLowerCase();
    if (word && key !== undefined && amount.qty !== null) {
      const measure = MEASURES[key];
      const portion = PORTION_WORDS[key];
      if (measure) {
        unit = measure;
        rest = rest.slice(word[0].length).trim();
      } else if (portion) {
        unit = { kind: 'portionWord', word: portion };
        rest = rest.slice(word[0].length).trim();
      }
    }
  }
  rest = rest.replace(/^of\s+/iu, '').trim();
  const invalid =
    amount.negative || (amount.qty !== null && (!Number.isFinite(amount.qty) || amount.qty <= 0));
  const error: MultiAddLineError | null = invalid
    ? 'invalidQuantity'
    : rest === ''
      ? 'missingFood'
      : null;
  return { raw: line, qty: amount.qty, unit, query: rest, error };
}

function portionFor(food: LoggableFood, word: string): string | null {
  const wanted = word.toLowerCase();
  const found = food.portions.find((portion) => {
    const label = portion.label.toLowerCase().replace(/^\d+(?:[.,]\d+)?\s*/u, '');
    return label === wanted || label.startsWith(`${wanted} `) || label.startsWith(`${wanted},`);
  });
  return found ? found.label : null;
}

function valid(food: LoggableFood, choice: ServingChoice): ServingChoice | null {
  return buildSnapshot(food, choice) ? choice : null;
}

/** The serving a parsed line asks for, of `food`; null when the food can't be measured that way. */
export function choiceFor(food: LoggableFood, line: ParsedLine): ServingChoice | null {
  const usual = defaultServing(food);
  if (line.qty === null) return valid(food, usual);
  const qty = line.qty;
  const times = (): ServingChoice | null => valid(food, { ...usual, qty: usual.qty * qty });
  const unit = line.unit;
  if (unit === null) return times();
  switch (unit.kind) {
    case 'measure':
      return valid(food, { qty: qty * unit.factor, unit: unit.unit, portionLabel: null });
    case 'serving':
      return food.per.unit === 'serving'
        ? valid(food, { qty, unit: 'serving', portionLabel: null })
        : times();
    case 'volumeWord': {
      const label = portionFor(food, unit.word);
      if (label) return valid(food, { qty, unit: 'portion', portionLabel: label });
      return valid(food, { qty: qty * unit.ml, unit: 'ml', portionLabel: null });
    }
    case 'portionWord': {
      const label = portionFor(food, unit.word);
      if (label) return valid(food, { qty, unit: 'portion', portionLabel: label });
      return times();
    }
  }
}
