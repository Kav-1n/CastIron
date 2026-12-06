import { NOTE_MAX, normalizeText } from '../schema/common.ts';
import { parseDecimal } from './decimal.ts';

/** Maximum number of review rows for FD-8 multi-add. */
export const FOOD_LINES_MAX = 50;

export type FoodLineAmount =
  | { kind: 'measure'; quantity: number; unit: 'g' | 'oz' | 'ml' | 'floz' }
  | { kind: 'portion'; quantity: number; label: string }
  | { kind: 'count'; quantity: number };

export type FoodLine =
  | { source: string; amount: FoodLineAmount | null; query: string }
  | { source: string; error: 'invalidQuantity' | 'missingFood' };

export type FoodLinesResult =
  { ok: true; items: FoodLine[] } | { ok: false; error: 'tooLong' | 'tooManyItems' };

type Separator = NonNullable<Parameters<typeof parseDecimal>[1]>['decimalSeparator'];
type Quantity = { value: number; length: number };
type Unit =
  | { kind: 'measure'; unit: 'g' | 'oz' | 'ml' | 'floz'; multiplier: number }
  | { kind: 'portion'; label: string };

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  half: 0.5,
  quarter: 0.25,
};
const VULGAR_FRACTIONS: Readonly<Record<string, number>> = {
  '¼': 1 / 4,
  '½': 1 / 2,
  '¾': 3 / 4,
  '⅐': 1 / 7,
  '⅑': 1 / 9,
  '⅒': 1 / 10,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};

// Use Unicode word boundaries for unit and quantity words so they cannot eat a food prefix.
const END_WORD = '(?![\\p{L}\\p{N}_])';
const NUMBER_TOKEN = '[-−]?(?:\\d[\\d.,]*|[.,]\\d[\\d.,]*)';
const WHOLE = '[-−]?\\d+';
const FRACTION = new RegExp('^(?:(' + WHOLE + ')\\s+)?(' + WHOLE + ')\\s*/\\s*([-−]?\\d+)', 'u');
const VULGAR = new RegExp(
  '^(?:(' + WHOLE + ')\\s*)?([' + Object.keys(VULGAR_FRACTIONS).join('') + '])',
  'u',
);
const NUMBER = new RegExp('^(' + NUMBER_TOKEN + ')(\\s+and\\s+a\\s+half' + END_WORD + ')?', 'iu');
const WORD_NUMBER = new RegExp(
  '^(?:a\\s+(half|quarter)|(?:(half)\\s+an?)|(' +
    Object.keys(WORD_NUMBERS).join('|') +
    ')(\\s+and\\s+a\\s+half' +
    END_WORD +
    ')?)' +
    END_WORD,
  'iu',
);

const MEASURE_UNITS = [
  { pattern: 'g|gm|gr|grams?|grammes?', unit: 'g', multiplier: 1 },
  { pattern: 'kg|kilos?|kilograms?', unit: 'g', multiplier: 1000 },
  { pattern: 'oz|ounces?', unit: 'oz', multiplier: 1 },
  { pattern: 'lbs?|pounds?', unit: 'oz', multiplier: 16 },
  { pattern: 'ml|milliliters?|millilitres?', unit: 'ml', multiplier: 1 },
  { pattern: 'l|liters?|litres?', unit: 'ml', multiplier: 1000 },
  { pattern: 'fl\\s*oz|fluid\\s+ounces?', unit: 'floz', multiplier: 1 },
] as const;

const PORTION_LABELS = [
  'cup',
  'tbsp',
  'tsp',
  'slice',
  'piece',
  'serving',
  'scoop',
  'can',
  'bottle',
  'bar',
  'clove',
  'stick',
  'packet',
  'handful',
  'small',
  'medium',
  'large',
  'extra large',
] as const;

const UNITS: readonly { token: RegExp; unit: Unit }[] = [
  ...MEASURE_UNITS.map(({ pattern, unit, multiplier }) => ({
    token: new RegExp('^(?:' + pattern + ')' + END_WORD + '\\.?', 'iu'),
    unit: { kind: 'measure' as const, unit, multiplier },
  })),
  ...PORTION_LABELS.map((label) => {
    const pattern =
      label === 'tbsp'
        ? 'tbsps?|tablespoons?'
        : label === 'tsp'
          ? 'tsps?|teaspoons?'
          : label.replace(' ', '\\s+') + 's?';
    return {
      token: new RegExp('^(?:' + pattern + ')' + END_WORD + '\\.?', 'iu'),
      unit: { kind: 'portion' as const, label },
    };
  }),
];

function numberValue(text: string, decimalSeparator: Separator): number {
  const result = parseDecimal(text, {
    ...(decimalSeparator === undefined ? {} : { decimalSeparator }),
    allowNegative: true,
  });
  return result.ok ? result.value : NaN;
}

function quantityAtStart(text: string, decimalSeparator: Separator): Quantity | null {
  const fraction = FRACTION.exec(text);
  if (fraction) {
    const [, whole, numerator = '', denominator = ''] = fraction;
    const wholeValue = whole === undefined ? 0 : numberValue(whole, decimalSeparator);
    const denominatorValue = numberValue(denominator, decimalSeparator);
    const fractionValue = numberValue(numerator, decimalSeparator) / denominatorValue;
    const value =
      denominatorValue > 0 && fractionValue >= 0 && wholeValue >= 0
        ? wholeValue + fractionValue
        : NaN;
    return { value, length: fraction[0].length };
  }
  const vulgar = VULGAR.exec(text);
  if (vulgar) {
    const whole = vulgar[1] === undefined ? 0 : numberValue(vulgar[1], decimalSeparator);
    return {
      value:
        whole < 0 || Object.is(whole, -0)
          ? NaN
          : whole + (VULGAR_FRACTIONS[vulgar[2] ?? ''] ?? NaN),
      length: vulgar[0].length,
    };
  }
  const number = NUMBER.exec(text);
  if (number) {
    const raw = number[1] ?? '';
    const value = numberValue(raw, decimalSeparator);
    return { value: value + (number[2] && value >= 0 ? 0.5 : 0), length: number[0].length };
  }
  const word = WORD_NUMBER.exec(text);
  if (!word) return null;
  const base = (word[1] ?? word[2] ?? word[3] ?? '').toLowerCase();
  return { value: (WORD_NUMBERS[base] ?? NaN) + (word[4] ? 0.5 : 0), length: word[0].length };
}

function unitAtStart(text: string) {
  for (const { token, unit } of UNITS) {
    const match = token.exec(text);
    if (match) return { ...unit, length: match[0].length };
  }
  return null;
}

function splitConjunctions(text: string, decimalSeparator: Separator) {
  const items: string[] = [];
  let start = 0;
  for (const match of text.matchAll(/(?<![\p{L}\p{N}_])(?:and|plus)(?![\p{L}\p{N}_])|&/giu)) {
    const end = match.index + match[0].length;
    if (!quantityAtStart(text.slice(end).trimStart(), decimalSeparator)) continue;
    const tail = text.slice(start);
    const content = tail.trimStart();
    const quantity = quantityAtStart(content, decimalSeparator);
    const quantityEnd = start + tail.length - content.length + (quantity?.length ?? 0);
    if (match.index < quantityEnd) continue; // "one and a half" is a single quantity.
    const item = text.slice(start, match.index).trim();
    if (item) items.push(item);
    start = end;
  }
  const last = text.slice(start).trim();
  if (last) items.push(last);
  return items;
}

function parseItem(source: string, decimalSeparator: Separator): FoodLine {
  const quantity = quantityAtStart(source, decimalSeparator);
  if (quantity === null && unitAtStart(source)?.length === source.length)
    return { source, error: 'missingFood' };
  let rest = source.slice(quantity?.length ?? 0).trimStart();
  const unit = quantity ? unitAtStart(rest) : null;
  if (unit)
    rest = rest
      .slice(unit.length)
      .trimStart()
      .replace(/^of(?:\s+|$)/iu, '');
  const query = rest.trim().replace(/\s+/gu, ' ');
  if (quantity === null) return { source, amount: null, query };
  const value = unit?.kind === 'measure' ? quantity.value * unit.multiplier : quantity.value;
  if (!Number.isFinite(value) || value <= 0) return { source, error: 'invalidQuantity' };
  if (!query) return { source, error: 'missingFood' };
  const amount: FoodLineAmount =
    unit?.kind === 'measure'
      ? { kind: 'measure', unit: unit.unit, quantity: value }
      : unit?.kind === 'portion'
        ? { kind: 'portion', label: unit.label, quantity: value }
        : { kind: 'count', quantity: value };
  return { source, amount, query };
}

/** Deterministically parse FD-8 multi-add text for review. The caller matches queries against the catalog. */
export function parseFoodLines(
  text: string,
  options: { decimalSeparator?: '.' | ',' } = {},
): FoodLinesResult {
  const normalized = normalizeText(text);
  if (normalized.length > NOTE_MAX) return { ok: false, error: 'tooLong' };
  // Commas between digits belong to a number. All other commas separate food items.
  const sources = normalized
    .split(/[\r\n;]|(?<!\d),|,(?!\d)/u)
    .flatMap((part) => splitConjunctions(part, options.decimalSeparator));
  if (sources.length > FOOD_LINES_MAX) return { ok: false, error: 'tooManyItems' };
  return { ok: true, items: sources.map((source) => parseItem(source, options.decimalSeparator)) };
}
