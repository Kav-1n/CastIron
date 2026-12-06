/**
 * Deterministic natural-text parser for FD-8 multi-add food logging.
 *
 * Called by `apps/web` (B5a multi-add paste and dictation flow) before matching each parsed query
 * through the catalog search worker and presenting an editable review list.
 *
 * Deliberately unsupported: non-English number words and units, space-grouped quantities (`1 200 g`),
 * numeric ranges (`2-3 eggs`), trailing quantities (`chicken 200 g`), arithmetic expressions, and
 * inputs longer than `NOTE_MAX` or exceeding `FOOD_LINES_MAX` items.
 */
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
  | { kind: 'measure'; unit: 'g' | 'oz' | 'ml' | 'floz'; multiplier: number; compoundLb?: boolean }
  | { kind: 'portion'; label: string };

const ONES: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const TEENS: Readonly<Record<string, number>> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Readonly<Record<string, number>> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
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
const NUMBER_PREFIX = new RegExp('^' + NUMBER_TOKEN, 'u');
const LEAD_ASCII_WORD = /^[a-z]+(?![\p{L}\p{N}_])/iu;
const TENS_ONES_TAIL = /^(?:-|\s+)[a-z]+(?![\p{L}\p{N}_])/iu;
const HUNDRED_START =
  /^(?:a|one|two|three|four|five|six|seven|eight|nine)\s+hundred(?![\p{L}\p{N}_])/iu;
const HUNDRED_CONNECTOR = /^(?:\s+and)?\s+/iu;
const AND_A_HALF = /^\s+and\s+a\s+half(?![\p{L}\p{N}_])/iu;
const ARTICLE_FRACTION = /^a\s+(?:half|quarter)(?![\p{L}\p{N}_])/iu;
const HALF_ARTICLE = /^half\s+an?(?![\p{L}\p{N}_])/iu;
const BARE_FRACTION_WORD = /^(?:half|quarter)(?![\p{L}\p{N}_])/iu;
const ARTICLE_ONE = /^an?(?![\p{L}\p{N}_])/iu;
const BARE_DOZEN = /^dozen(?![\p{L}\p{N}_])/iu;
const TRAILING_DOZEN = /^\s+dozen(?![\p{L}\p{N}_])/iu;
const CONJUNCTION_START = /^(?:(?:and|plus)(?![\p{L}\p{N}_])|&)/iu;
const CONJUNCTION_ALL = /(?<![\p{L}\p{N}_])(?:and|plus)(?![\p{L}\p{N}_])|&/giu;
const OUNCE_UNIT = /^(?:oz|ounces?)(?![\p{L}\p{N}_])\.?/iu;

const MEASURE_UNITS: readonly {
  pattern: string;
  unit: 'g' | 'oz' | 'ml' | 'floz';
  multiplier: number;
  compoundLb?: boolean;
}[] = [
  { pattern: 'g|gm|gr|grams?|grammes?', unit: 'g', multiplier: 1 },
  { pattern: 'kg|kilos?|kilograms?', unit: 'g', multiplier: 1000 },
  { pattern: 'fl\\.?\\s*(?:oz|ounces?)|fluid\\s+ounces?', unit: 'floz', multiplier: 1 },
  { pattern: 'oz|ounces?', unit: 'oz', multiplier: 1 },
  { pattern: 'lbs?|pounds?', unit: 'oz', multiplier: 16, compoundLb: true },
  { pattern: 'ml|milliliters?|millilitres?', unit: 'ml', multiplier: 1 },
  { pattern: 'l|liters?|litres?', unit: 'ml', multiplier: 1000 },
];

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
  ...MEASURE_UNITS.map(({ pattern, unit, multiplier, compoundLb }) => ({
    token: new RegExp('^(?:' + pattern + ')' + END_WORD + '\\.?', 'iu'),
    unit: {
      kind: 'measure' as const,
      unit,
      multiplier,
      ...(compoundLb ? { compoundLb: true } : {}),
    },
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

const UNIT_DOT_WORDS = new Set([
  'g',
  'gm',
  'gr',
  'gram',
  'grams',
  'gramme',
  'grammes',
  'kg',
  'kilo',
  'kilos',
  'kilogram',
  'kilograms',
  'fl',
  'oz',
  'ounce',
  'ounces',
  'lb',
  'lbs',
  'pound',
  'pounds',
  'ml',
  'milliliter',
  'milliliters',
  'millilitre',
  'millilitres',
  'l',
  'liter',
  'liters',
  'litre',
  'litres',
  'cup',
  'cups',
  'tbsp',
  'tbsps',
  'tablespoon',
  'tablespoons',
  'tsp',
  'tsps',
  'teaspoon',
  'teaspoons',
  'slice',
  'slices',
  'piece',
  'pieces',
  'serving',
  'servings',
  'scoop',
  'scoops',
  'can',
  'cans',
  'bottle',
  'bottles',
  'bar',
  'bars',
  'clove',
  'cloves',
  'stick',
  'sticks',
  'packet',
  'packets',
  'handful',
  'handfuls',
  'small',
  'smalls',
  'medium',
  'mediums',
  'large',
  'larges',
]);

const ABBREVIATIONS = new Set([
  'dr',
  'mr',
  'mrs',
  'ms',
  'st',
  'mt',
  'jr',
  'sr',
  'vs',
  'approx',
  'no',
  'pkg',
  'pc',
  'pcs',
  'lg',
  'med',
  'sm',
  'fl',
]);

const QUANTITY_END_WORDS = new Set([
  'a',
  'an',
  'half',
  'quarter',
  'dozen',
  'hundred',
  ...Object.keys(ONES),
  ...Object.keys(TEENS),
  ...Object.keys(TENS),
]);

const VULGAR_SET = new Set(Object.keys(VULGAR_FRACTIONS));

function numberValue(text: string, decimalSeparator: Separator): number {
  const result = parseDecimal(text, {
    ...(decimalSeparator === undefined ? {} : { decimalSeparator }),
    allowNegative: true,
  });
  return result.ok ? result.value : NaN;
}

function unitAtStart(text: string): (Unit & { length: number }) | null {
  for (const { token, unit } of UNITS) {
    const match = token.exec(text);
    if (match) return { ...unit, length: match[0].length };
  }
  return null;
}

/** Parse cardinal English words 1..99 at the start of `text`. */
function underHundredAtStart(text: string): Quantity | null {
  const lead = LEAD_ASCII_WORD.exec(text);
  if (!lead) return null;
  const first = lead[0].toLowerCase();
  const tens = TENS[first];
  if (tens !== undefined) {
    const tail = TENS_ONES_TAIL.exec(text.slice(lead[0].length));
    if (tail) {
      const ones = ONES[tail[0].replace(/^(?:-|\s+)/u, '').toLowerCase()];
      if (ones !== undefined) {
        return { value: tens + ones, length: lead[0].length + tail[0].length };
      }
    }
    return { value: tens, length: lead[0].length };
  }
  const teen = TEENS[first];
  if (teen !== undefined) return { value: teen, length: lead[0].length };
  const one = ONES[first];
  return one === undefined ? null : { value: one, length: lead[0].length };
}

/** Parse English word quantities (articles, fractions, 1..999, `and a half`, bare `dozen`). */
function wordQuantityAtStart(text: string): Quantity | null {
  const articleFraction = ARTICLE_FRACTION.exec(text);
  if (articleFraction) {
    return {
      value: articleFraction[0].toLowerCase().endsWith('half') ? 0.5 : 0.25,
      length: articleFraction[0].length,
    };
  }
  const halfArticle = HALF_ARTICLE.exec(text);
  if (halfArticle) return { value: 0.5, length: halfArticle[0].length };
  const bareFraction = BARE_FRACTION_WORD.exec(text);
  if (bareFraction) {
    return {
      value: bareFraction[0].toLowerCase() === 'half' ? 0.5 : 0.25,
      length: bareFraction[0].length,
    };
  }
  const bareDozen = BARE_DOZEN.exec(text);
  if (bareDozen) return { value: 12, length: bareDozen[0].length };

  let base: Quantity | null;
  const hundredMatch = HUNDRED_START.exec(text);
  if (hundredMatch) {
    const word = hundredMatch[0].slice(0, hundredMatch[0].search(/\s/u)).toLowerCase();
    let value = (ONES[word] ?? 1) * 100;
    let length = hundredMatch[0].length;
    const connector = HUNDRED_CONNECTOR.exec(text.slice(length));
    if (connector) {
      const sub = underHundredAtStart(text.slice(length + connector[0].length));
      if (sub) {
        value += sub.value;
        length += connector[0].length + sub.length;
      }
    }
    base = { value, length };
  } else {
    base = underHundredAtStart(text);
  }

  if (base) {
    const andHalf = AND_A_HALF.exec(text.slice(base.length));
    return andHalf ? { value: base.value + 0.5, length: base.length + andHalf[0].length } : base;
  }

  const article = ARTICLE_ONE.exec(text);
  return article ? { value: 1, length: article[0].length } : null;
}

function rawQuantityAtStart(
  text: string,
  decimalSeparator: Separator,
): { value: number; length: number; numeric: boolean } | null {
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
    return { value, length: fraction[0].length, numeric: true };
  }
  const vulgar = VULGAR.exec(text);
  if (vulgar) {
    const whole = vulgar[1] === undefined ? 0 : numberValue(vulgar[1], decimalSeparator);
    const frac = Number(VULGAR_FRACTIONS[vulgar[0].slice(-1)]);
    return {
      value: whole < 0 ? NaN : whole + frac,
      length: vulgar[0].length,
      numeric: true,
    };
  }
  const number = NUMBER_PREFIX.exec(text);
  if (number) {
    const value = numberValue(number[0], decimalSeparator);
    const andHalf = AND_A_HALF.exec(text.slice(number[0].length));
    return {
      value: value + (andHalf && value >= 0 ? 0.5 : 0),
      length: number[0].length + (andHalf ? andHalf[0].length : 0),
      numeric: !andHalf,
    };
  }
  const word = wordQuantityAtStart(text);
  return word ? { ...word, numeric: false } : null;
}

function quantityAtStart(text: string, decimalSeparator: Separator): Quantity | null {
  const raw = rawQuantityAtStart(text, decimalSeparator);
  if (!raw) return null;
  let { value, length } = raw;
  const after = text.slice(length);
  // Percentages (`0%`, `2 %`) belong to the food name, never a quantity.
  if (/^\s*%/u.test(after)) return null;
  // Digits directly against letters (`200g` vs `7up`) are quantities only before a unit token.
  if (raw.numeric && /^[\p{L}_]/u.test(after) && !unitAtStart(after)) return null;

  const dozen = TRAILING_DOZEN.exec(after);
  if (dozen) {
    value *= 12;
    length += dozen[0].length;
  }
  return { value, length };
}

function consumeQuantityAndUnit(
  text: string,
  decimalSeparator: Separator,
): { value: number; unit: Unit | null; rest: string } | null {
  const trimmed = text.trimStart();
  const quantity = quantityAtStart(trimmed, decimalSeparator);
  if (!quantity) return null;
  let value = quantity.value;
  let rest = trimmed.slice(quantity.length).trimStart();
  let unit: Unit | null = unitAtStart(rest);
  if (unit) {
    const unitLength = (unit as Unit & { length: number }).length;
    rest = rest.slice(unitLength).trimStart();
    if (unit.kind === 'measure' && unit.compoundLb) {
      const ozQty = quantityAtStart(rest, decimalSeparator);
      if (ozQty) {
        const afterOzQty = rest.slice(ozQty.length).trimStart();
        const ozMatch = OUNCE_UNIT.exec(afterOzQty);
        if (ozMatch) {
          value = value > 0 && ozQty.value >= 0 ? value * 16 + ozQty.value : NaN;
          unit = { kind: 'measure', unit: 'oz', multiplier: 1 };
          rest = afterOzQty.slice(ozMatch[0].length).trimStart();
        }
      }
    }
    rest = rest.replace(/^of(?:\s+|$)/iu, '').trimStart();
  }
  // A quantity whose remaining text starts with a conjunction (`half and half`) is not a quantity.
  if (CONJUNCTION_START.test(rest)) return null;
  return { value, unit, rest };
}

function isSentencePunctuation(code: number): boolean {
  // '.' (0x2e), '!' (0x21), '?' (0x3f), '…' (0x2026)
  return code === 0x2e || code === 0x21 || code === 0x3f || code === 0x2026;
}

function stripSentencePunctuation(text: string): string {
  const trimmed = text.trim();
  let end = trimmed.length;
  while (end > 0 && isSentencePunctuation(trimmed.charCodeAt(end - 1))) {
    end--;
  }
  return trimmed.slice(0, end).trimEnd();
}

function hasFoodText(text: string): boolean {
  return /[^\s.!?…]/u.test(text);
}

function hasFoodBeyondQuantityAndUnit(text: string, decimalSeparator: Separator): boolean {
  const trimmed = text.trim();
  if (!hasFoodText(trimmed)) return false;
  if (unitAtStart(trimmed)?.length === trimmed.length) return false;
  const parsed = consumeQuantityAndUnit(trimmed, decimalSeparator);
  return parsed === null ? true : hasFoodText(parsed.rest);
}

function isPrecededByQuantity(text: string, start: number, wordStart: number): boolean {
  let p = text.slice(Math.max(start, wordStart - 48), wordStart).trimEnd();
  if (!p) return false;
  // Allow optional "fl" or "fl." between the quantity and unit (e.g. "8 fl. oz. juice", "8 fl oz. juice").
  const flMatch = /fl\.?$/iu.exec(p);
  if (flMatch) {
    const beforeFl = p.slice(0, p.length - flMatch[0].length);
    if (!/[\p{L}_]/u.test(beforeFl.slice(-1))) {
      p = beforeFl.trimEnd();
      if (!p) return false;
    }
  }
  const lastChar = p.slice(-1);
  if (VULGAR_SET.has(lastChar)) {
    return !/[\p{L}_]/u.test(p.slice(0, -1).slice(-1));
  }
  if (lastChar >= '0' && lastChar <= '9') {
    let i = p.length - 1;
    while (i > 0 && /[\d.,/]/u.test(p.charAt(i - 1))) i--;
    return !/[\p{L}_]/u.test(i > 0 ? p.charAt(i - 1) : '');
  }
  const wordTail = /[A-Za-z]+$/u.exec(p);
  if (!wordTail) return false;
  const prev = p.slice(0, p.length - wordTail[0].length).slice(-1);
  return !/[\p{L}\p{N}_]/u.test(prev) && QUANTITY_END_WORDS.has(wordTail[0].toLowerCase());
}

function isProtectedDot(text: string, start: number, dotIndex: number): boolean {
  const tail = text.slice(Math.max(start, dotIndex - 20), dotIndex);
  const match = /[A-Za-z]+$/u.exec(tail);
  if (!match) return false;
  const word = match[0].toLowerCase();
  const wordStart = dotIndex - word.length;
  const prev = wordStart > start ? text.charAt(wordStart - 1) : '';
  if (/[\p{L}_]/u.test(prev)) return false;
  if (/\p{N}/u.test(prev)) return UNIT_DOT_WORDS.has(word);
  if (ABBREVIATIONS.has(word)) return true;
  return UNIT_DOT_WORDS.has(word) && isPrecededByQuantity(text, start, wordStart);
}

function splitSentences(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (const match of text.matchAll(/[.!?…]+/gu)) {
    const index = match.index;
    const end = index + match[0].length;
    const next = text[end];
    if (next !== undefined && !/\s/u.test(next)) continue;
    if (match[0] === '.' && isProtectedDot(text, start, index)) continue;
    const segment = text.slice(start, index).trim();
    if (segment) parts.push(segment);
    start = end;
  }
  const last = text.slice(start).trim();
  if (last) parts.push(last);
  return parts;
}

function splitConjunctions(text: string, decimalSeparator: Separator): string[] {
  const items: string[] = [];
  let start = 0;
  for (const match of text.matchAll(CONJUNCTION_ALL)) {
    const end = match.index + match[0].length;
    const tail = text.slice(start);
    const content = tail.trimStart();
    const leadQty = quantityAtStart(content, decimalSeparator);
    const quantityEnd = start + tail.length - content.length + (leadQty?.length ?? 0);
    if (match.index < quantityEnd) continue; // "one and a half" / "one hundred and fifty" is one quantity.
    const afterParsed = consumeQuantityAndUnit(text.slice(end), decimalSeparator);
    if (!afterParsed || !hasFoodText(afterParsed.rest)) continue;
    const before = text.slice(start, match.index);
    if (!hasFoodBeyondQuantityAndUnit(before, decimalSeparator)) continue;
    items.push(before.trim());
    start = end;
  }
  items.push(text.slice(start).trim());
  return items;
}

function isMisreadRemainder(query: string): boolean {
  if (/^[-−/]/u.test(query)) return true;
  if (!/^\d/u.test(query)) return false;
  if (/^\d+(?:[.,]\d+)?\s*%/u.test(query)) return false;
  const attached = /^\d+(?:[.,]\d+)?(?=[\p{L}_])/u.exec(query);
  return attached === null || unitAtStart(query.slice(attached[0].length)) !== null;
}

function parseItem(source: string, decimalSeparator: Separator): FoodLine {
  const parsed = consumeQuantityAndUnit(source, decimalSeparator);
  if (parsed === null) {
    if (unitAtStart(source)?.length === source.length) return { source, error: 'missingFood' };
    const query = stripSentencePunctuation(source).replace(/\s+/gu, ' ');
    return { source, amount: null, query };
  }
  const value =
    parsed.unit?.kind === 'measure' ? parsed.value * parsed.unit.multiplier : parsed.value;
  if (!Number.isFinite(value) || value <= 0) return { source, error: 'invalidQuantity' };
  const query = stripSentencePunctuation(parsed.rest).replace(/\s+/gu, ' ');
  if (!query) return { source, error: 'missingFood' };
  if (isMisreadRemainder(query)) return { source, error: 'invalidQuantity' };
  const amount: FoodLineAmount =
    parsed.unit?.kind === 'measure'
      ? { kind: 'measure', unit: parsed.unit.unit, quantity: value }
      : parsed.unit?.kind === 'portion'
        ? { kind: 'portion', label: parsed.unit.label, quantity: value }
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
  // Commas between digits belong to a number. Sentence punctuation and conjunctions split inside each part.
  const sources = normalized
    .split(/[\r\n;]|(?<!\d),|,(?!\d)/u)
    .flatMap((part) => splitSentences(part))
    .flatMap((part) => splitConjunctions(part, options.decimalSeparator));
  if (sources.length > FOOD_LINES_MAX) return { ok: false, error: 'tooManyItems' };
  return { ok: true, items: sources.map((source) => parseItem(source, options.decimalSeparator)) };
}
