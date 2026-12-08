/**
 * Turns the answer a user pastes back from their own AI assistant (ChatGPT, Claude, Gemini) into FD-8
 * Multi-Add lines for FD-11 "Ask your AI" (ADR-0008), and holds the prompt that asks for that format.
 *
 * Called by `apps/web` (`features/nutrition/ask-ai`) when the user taps `Find foods`. The result feeds B5a's
 * Multi-Add review, which matches every line against Castiron's own food database; nothing the AI says about
 * nutrition is kept.
 *
 * Deliberately unsupported (known limits): a food name that starts with a number loses it (`7 Up – 330 ml`
 * gives `330 ml Up`) or cannot be read (`7-layer dip – 100 g`); `cl` and `dl` are not units; once the first
 * code block yields items, later blocks are not read; escaped pipes (`\|`) inside table cells; non-English
 * words and units.
 */
import { normalizeText } from '../schema/common.ts';
import { KG_PER_LB, ML_PER_US_FL_OZ } from '../units/units.ts';
import { parseDecimal } from './decimal.ts';
import { FOOD_LINES_MAX, parseFoodLines } from './food-lines.ts';

/** Bump when the prompt text changes, and re-run the extractor tests (ADR-0008 §3). */
export const ASK_AI_PROMPT_VERSION = 1;

/**
 * The prompt the user sends with the photo: `docs/design/content.md` §5.1, character for character.
 * It carries no user data. LF line endings, straight quotes, no trailing new line.
 */
export const ASK_AI_PROMPT = [
  'List every food and drink in this photo for my food diary.',
  '',
  'Reply with one code block and nothing else. Put one item per line, amount first,',
  'for example "120 g cooked white rice" or "250 ml orange juice".',
  '',
  "- Estimate each food's weight as served, in whole grams. Use ml for drinks.",
  '- Give one number per item, never a range.',
  '- Say how it was cooked when you can tell (grilled, fried, boiled).',
  '- Put cooking oil, butter, sauces and dressings on their own lines.',
  '- Add a brand only if you can read it in the photo.',
  '- No calories, macros, totals or comments.',
].join('\n');

/** Longest answer, in characters, that `extractAssistantFoodLines` reads. */
export const ASK_AI_REPLY_MAX = 10_000;

export type AssistantSkipReason = 'heading' | 'total' | 'prose' | 'noAmount' | 'unreadable';

export interface AssistantSkippedLine {
  /** The answer's line, trimmed. */
  replyLine: string;
  /** `replyLine` after the markdown and nutrition-note rules; the review shows this. */
  text: string;
  reason: AssistantSkipReason;
}

export interface AssistantFoodLine {
  /** Equals `AssistantFoodItem.line`. */
  source: string;
  /** A whole number, at least 1. */
  amount: { kind: 'measure'; quantity: number; unit: 'g' | 'ml' };
  query: string;
}

export interface AssistantFoodItem {
  /** The answer's line, trimmed. */
  replyLine: string;
  /** `<q> g <food>` or `<q> ml <food>`. */
  line: string;
  /** The one item `parseFoodLines(line)` returns. */
  parsed: AssistantFoodLine;
}

export type AssistantReplyResult =
  | {
      ok: true;
      items: AssistantFoodItem[];
      skipped: AssistantSkippedLine[];
      usedCodeBlock: boolean;
    }
  | {
      ok: false;
      error: 'empty' | 'tooLong' | 'noFoods' | 'tooManyItems';
      skipped: AssistantSkippedLine[];
    };

type Separator = '.' | ',' | undefined;

// ---------------------------------------------------------------------------------------------------------
// Units: a copy of food-lines.ts's private MEASURE_UNITS, with the factor that converts to g or ml.
// ---------------------------------------------------------------------------------------------------------

const END_WORD = '(?![\\p{L}\\p{N}_])';
const G_PER_OZ = 28.349523125;
const G_PER_LB = 1000 * KG_PER_LB;

interface UnitDef {
  key: 'g' | 'kg' | 'floz' | 'oz' | 'lb' | 'ml' | 'l';
  pattern: string;
  /** Unit the line is written in. */
  out: 'g' | 'ml';
  /** Multiplier from this unit to `out`. */
  factor: number;
  /** Metric amounts win over imperial ones. */
  metric: boolean;
  compoundLb?: boolean;
}

const UNIT_DEFS: readonly UnitDef[] = [
  { key: 'g', pattern: 'g|gm|gr|grams?|grammes?', out: 'g', factor: 1, metric: true },
  { key: 'kg', pattern: 'kg|kilos?|kilograms?', out: 'g', factor: 1000, metric: true },
  {
    key: 'floz',
    pattern: 'fl\\.?\\s*(?:oz|ounces?)|fluid\\s+ounces?',
    out: 'ml',
    factor: ML_PER_US_FL_OZ,
    metric: false,
  },
  { key: 'oz', pattern: 'oz|ounces?', out: 'g', factor: G_PER_OZ, metric: false },
  {
    key: 'lb',
    pattern: 'lbs?|pounds?',
    out: 'g',
    factor: G_PER_LB,
    metric: false,
    compoundLb: true,
  },
  { key: 'ml', pattern: 'ml|milliliters?|millilitres?', out: 'ml', factor: 1, metric: true },
  { key: 'l', pattern: 'l|liters?|litres?', out: 'ml', factor: 1000, metric: true },
];

/**
 * For the drift test only (assistant-reply.test.ts imports it from this file; index.ts re-exports by name, so
 * it is not public): the unit table as data, so a unit added to `UNIT_DEFS` alone fails the test.
 */
export const UNIT_TABLE_FOR_TESTS = UNIT_DEFS.map(({ key, pattern, out, factor, metric }) => ({
  key,
  pattern,
  out,
  factor,
  metric,
}));

const UNIT_RES: readonly { def: UnitDef; re: RegExp }[] = UNIT_DEFS.map((def) => ({
  def,
  re: new RegExp('(?:' + def.pattern + ')' + END_WORD + '\\.?', 'iuy'),
}));
const OUNCE_RE = new RegExp('(?:oz|ounces?)' + END_WORD + '\\.?', 'iuy');

// A number: optionally grouped with a space (`1 200`), then plain or decimal. Grouped numbers are matched
// so the whole line can be called unreadable; parseDecimal would accept them.
const NUMBER_SRC = '\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)*|[.,]\\d+';
const NUMBER_SCAN = new RegExp('(?<![\\p{L}\\p{N}_×])(?:' + NUMBER_SRC + ')', 'gu');
const NUMBER_STICKY = new RegExp('(?:' + NUMBER_SRC + ')', 'uy');
const RANGE_SEPARATOR = /\s*(?:[-–—]|\bto\b)\s*/uy;
const GROUP_SPACE = /[ \u00a0\u202f]/u;

interface Amount {
  start: number;
  end: number;
  /** Value in `out`, not yet rounded; NaN when the number could not be read. */
  value: number;
  out: 'g' | 'ml';
  metric: boolean;
}

function readUnit(text: string, from: number): { def: UnitDef; end: number } | null {
  const spaces = /\s*/uy;
  spaces.lastIndex = from;
  spaces.exec(text);
  const at = spaces.lastIndex;
  for (const { def, re } of UNIT_RES) {
    re.lastIndex = at;
    if (re.exec(text)) return { def, end: re.lastIndex };
  }
  return null;
}

function numberValue(token: string, separator: Separator): number {
  if (GROUP_SPACE.test(token)) return Number.NaN;
  const result = parseDecimal(
    token,
    separator === undefined ? {} : { decimalSeparator: separator },
  );
  return result.ok ? result.value : Number.NaN;
}

function readNumber(text: string, from: number): { token: string; end: number } | null {
  NUMBER_STICKY.lastIndex = from;
  const match = NUMBER_STICKY.exec(text);
  return match ? { token: match[0], end: from + match[0].length } : null;
}

/** Reads `<sep> <number> <unit>` right after `from`; the unit must be `unitKey` when one is given. */
function readRangeTail(
  text: string,
  from: number,
  separator: Separator,
  unitKey: UnitDef['key'] | null,
): { value: number; def: UnitDef; end: number } | null {
  RANGE_SEPARATOR.lastIndex = from;
  if (!RANGE_SEPARATOR.exec(text)) return null;
  const second = readNumber(text, RANGE_SEPARATOR.lastIndex);
  if (!second) return null;
  const unit = readUnit(text, second.end);
  if (!unit || (unitKey !== null && unit.def.key !== unitKey)) return null;
  return { value: numberValue(second.token, separator), def: unit.def, end: unit.end };
}

/** Find every amount in a piece of text: a number and a metric or imperial unit. */
function scanAmounts(text: string, separator: Separator): Amount[] {
  const amounts: Amount[] = [];
  const scan = new RegExp(NUMBER_SCAN.source, 'gu');
  let from = 0;
  for (;;) {
    scan.lastIndex = from;
    const match = scan.exec(text);
    if (!match) break;
    const start = match.index;
    const numberEnd = start + match[0].length;
    from = numberEnd;
    // A number touching `/` (`1/2 kg`) is not an amount.
    if (text[start - 1] === '/' || text[numberEnd] === '/') continue;
    const first = numberValue(match[0], separator);
    const unit = readUnit(text, numberEnd);
    if (unit) {
      let value = first * unit.def.factor;
      let end = unit.end;
      if (unit.def.compoundLb) {
        const ounces = readNumber(text, skipSpaces(text, end));
        if (ounces) {
          const ounceUnit = readOunce(text, skipSpaces(text, ounces.end));
          if (ounceUnit !== null) {
            value = first * G_PER_LB + numberValue(ounces.token, separator) * G_PER_OZ;
            end = ounceUnit;
          }
        }
      }
      if (end === unit.end) {
        const tail = readRangeTail(text, end, separator, unit.def.key);
        if (tail) {
          value = ((first + tail.value) / 2) * unit.def.factor;
          end = tail.end;
        }
      }
      amounts.push({ start, end, value, out: unit.def.out, metric: unit.def.metric });
      from = end;
      continue;
    }
    const tail = readRangeTail(text, numberEnd, separator, null);
    if (tail) {
      amounts.push({
        start,
        end: tail.end,
        value: ((first + tail.value) / 2) * tail.def.factor,
        out: tail.def.out,
        metric: tail.def.metric,
      });
      from = tail.end;
    }
  }
  return amounts;
}

function skipSpaces(text: string, from: number): number {
  let at = from;
  while (at < text.length && /\s/u.test(text.charAt(at))) at++;
  return at;
}

function readOunce(text: string, from: number): number | null {
  OUNCE_RE.lastIndex = from;
  return OUNCE_RE.exec(text) ? OUNCE_RE.lastIndex : null;
}

/** Round half up to a whole number; (0, 1) becomes 1; 0 and unreadable numbers give 0. */
function wholeAmount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value < 1 ? 1 : Math.floor(value + 0.5);
}

type Chosen = { ok: true; quantity: number; unit: 'g' | 'ml' } | { ok: false };

/** The line's first metric amount, otherwise its first imperial one; two different metric values fail. */
function chooseAmount(amounts: readonly Amount[]): Chosen {
  if (amounts.some((amount) => !Number.isFinite(amount.value))) return { ok: false };
  const metric = amounts.filter((amount) => amount.metric);
  const pool = metric.length > 0 ? metric : amounts.slice(0, 1);
  const seen = new Set(pool.map((amount) => `${amount.out}:${wholeAmount(amount.value)}`));
  if (seen.size !== 1) return { ok: false };
  const [chosen] = pool;
  if (!chosen) return { ok: false };
  const quantity = wholeAmount(chosen.value);
  return quantity > 0 ? { ok: true, quantity, unit: chosen.out } : { ok: false };
}

// ---------------------------------------------------------------------------------------------------------
// Cleaning: markdown, headings, totals, nutrition notes and hedges.
// ---------------------------------------------------------------------------------------------------------

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/u;
const HORIZONTAL_RULE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/u;
const LIST_MARKER = /^(?:[-*+•·–—](?=\s)|\d+[.)](?=\s)|\(\d+\)(?=\s))\s*/u;
const BLOCKQUOTE = /^(?:>\s?)+/u;
const TASK_BOX = /^\[[ xX]\]\s*/u;
// Neither the label nor the address holds another bracket: a scan over `[[[[` would otherwise read to the
// end of the line from each one (quadratic).
const MARKDOWN_LINK = /\[([^[\]]*)\]\([^()]*\)/gu;
const EMPHASIS_PAIRS = /\*\*|__|~~/gu;
const EMPHASIS_EDGE = /(?<![\p{L}\p{N}])[*_]+|[*_]+(?![\p{L}\p{N}])/gu;

const HEDGE_WORD =
  '(?:about|approximately|approximate|approx\\.?|around|roughly|est\\.|estimated|circa|ca\\.)';
const HEDGES = new RegExp('(?<![\\p{L}\\p{N}_])' + HEDGE_WORD + '(?![\\p{L}\\p{N}_])|[~≈]', 'giu');
// Cap leading hedges at four (`{0,4}`) so JavaScriptCore's YARR engine does not fall back from its JIT on long
// repeated hedge prefixes; five or more leading hedges intentionally do not parse as a total line.
const TOTAL_FIRST_WORD = new RegExp(
  '^(?:(?:' +
    HEDGE_WORD +
    '|[~≈])\\s*){0,4}(?:total|totals|subtotal|sum)(?:\\s*(?::|[-–—(])|\\s+[~≈]?\\d|\\s*$)',
  'iu',
);
const TOTAL_PHRASE =
  /(?<![\p{L}\p{N}_])(?:grand total|meal total|in total|total weight|total calories|total energy|altogether|overall)(?![\p{L}\p{N}_])/iu;
const TOTAL_TABLE_ROW = /^\|\s*totals?\s*(?:\||$)/iu;

/** A number: digits, then groups after a single `.` or `,` (`1,200.5`); never two separators in a row. */
const NUMBER = '\\d+(?:[.,]\\d+)*';
const RANGE_NUMBER = '[~≈]?\\s{0,2}' + NUMBER + '(?:\\s*(?:[-–—]|to)\\s*' + NUMBER + ')?';
const LEFT = '(?<![\\p{L}\\p{N}_])';
/**
 * A number never starts inside another one (`1.2.3`): a scan that began at each digit of a long number
 * would read to its end every time, which is quadratic. The match that began at its first digit has already
 * tried every end the later ones could. The spaces before a number are bounded for the same reason.
 */
const LEFT_NUMBER = LEFT + '(?<!\\d[.,])';
const ENERGY_UNIT = '(?:kcal|cals?|calories?|kj|kilojoules?)' + END_WORD;
const ENERGY_AMOUNT = new RegExp(LEFT_NUMBER + RANGE_NUMBER + '\\s*' + ENERGY_UNIT, 'giu');
/**
 * `kcal: 180`, `calories: 250 kcal`, `energy: 690 kJ`: the label goes with its number and its unit. Without a
 * colon (`calories 250 kcal`) it goes only when an energy unit follows, so `Monster Energy 500 ml` and
 * `Energy bar 40 g` keep their name.
 */
const ENERGY_LABEL = new RegExp(
  LEFT +
    '(?:calories|kcal|energy)(?:\\s*:\\s*' +
    RANGE_NUMBER +
    '(?:\\s*' +
    ENERGY_UNIT +
    ')?|\\s+' +
    RANGE_NUMBER +
    '\\s*' +
    ENERGY_UNIT +
    ')',
  'giu',
);
const MILLIGRAMS = new RegExp(
  LEFT_NUMBER + NUMBER + '\\s*mg' + END_WORD + '(?:\\s+\\p{L}+)?',
  'giu',
);
const MACRO_NAMES = '(?:proteins?|carbs?|carbohydrates?|fats?|fiber|fibre)';
const MACRO_AMOUNT = new RegExp(
  LEFT_NUMBER +
    NUMBER +
    '\\s*g\\s*(?:of\\s+)?' +
    MACRO_NAMES +
    '(?![\\p{L}\\p{N}_-])(?=\\.?\\s*(?:[,;|()\\[\\]]|$))',
  'giu',
);
const MACRO_LABEL = new RegExp(
  LEFT + '(?:' + MACRO_NAMES + '|[pcf])\\s*:\\s*' + NUMBER + '\\s*g' + END_WORD,
  'giu',
);
/**
 * A pair of brackets with only punctuation, symbols and spaces inside. The inside never holds a bracket, so
 * a scan stops at the next one instead of reading to the end of the line from every opening bracket
 * (quadratic); `dropNotes` peels nested pairs from the inside out by running this until nothing changes.
 */
const EMPTY_BRACKETS = /\((?:(?![()[\]])[\p{P}\p{S}\s])*\)|\[(?:(?![()[\]])[\p{P}\p{S}\s])*\]/gu;

/** Each pass peels one level of nested empty pairs; sixteen levels is far past any note, and bounds the cost. */
const EMPTY_BRACKET_PASSES = 16;

function collapse(text: string): string {
  return text.replace(/[ \t]+/gu, ' ').trim();
}

interface Cleaned {
  text: string;
  /** The line began with a list marker or a task box. */
  list: boolean;
}

/** Rule 3: leading list marker, blockquote, task box, emphasis, backticks and links. */
function cleanMarkdown(line: string): Cleaned {
  let text = line.trim();
  let list = false;
  text = text.replace(BLOCKQUOTE, '').trimStart();
  const marker = LIST_MARKER.exec(text);
  if (marker) {
    list = true;
    text = text.slice(marker[0].length);
  }
  const box = TASK_BOX.exec(text);
  if (box) {
    list = true;
    text = text.slice(box[0].length);
  }
  text = text
    .replace(MARKDOWN_LINK, '$1')
    .replaceAll('`', '')
    .replace(EMPHASIS_PAIRS, '')
    .replace(EMPHASIS_EDGE, '');
  return { text: collapse(text), list };
}

/** Rule 5: nothing the AI says about nutrition is kept, and neither are hedges. */
function dropNotes(text: string): string {
  let next = text
    .replace(ENERGY_LABEL, ' ')
    .replace(ENERGY_AMOUNT, ' ')
    .replace(MILLIGRAMS, ' ')
    .replace(MACRO_AMOUNT, ' ')
    .replace(MACRO_LABEL, ' ')
    .replace(HEDGES, ' ');
  for (let pass = 0; pass < EMPTY_BRACKET_PASSES; pass++) {
    const before = next;
    next = next.replace(EMPTY_BRACKETS, ' ');
    if (next === before) break;
  }
  return collapse(next);
}

function isTotal(text: string): boolean {
  return TOTAL_FIRST_WORD.test(text) || TOTAL_PHRASE.test(text) || TOTAL_TABLE_ROW.test(text);
}

// ---------------------------------------------------------------------------------------------------------
// Name: what is left of the line once every amount is removed.
// ---------------------------------------------------------------------------------------------------------

// One character per match, never a run: `[.!?…]+` reads a run again from each of its characters when a letter
// follows it (quadratic). A run before a space or the end still splits once, at its last character; the rest of
// the run ends the part before the split, and `buildName` trims that.
const NAME_SPLIT = /[()[\]|:,;]|(?<![^\s])[-–—−](?![^\s])|[.!?…](?=\s|$)|(?<=\s)[-–—−]$/u;
const MULTIPLIER = /(?<![\p{L}\p{N}_])(?:[x×]\s?\d+|\d+\s?[x×])(?![\p{L}\p{N}_])/giu;
const LEADING_ARTICLE = /^(?:of|a|an|the)(?:\s+|$)/iu;
const TRAILING_PUNCTUATION = /[\s.,;:!?…\-–—−]/u;
const SENTENCE_END = /[\s.,;:!?…]/u;
const NAME_WORDS_MAX = 12;
const NAME_CHARS_MAX = 100;

/**
 * `text` without the characters at its end that `set` (one character) matches. A reverse scan, linear by
 * construction: `/[…]+$/` runs to the end of a long run from each of its characters when a letter follows it
 * (quadratic), and `$` cannot be moved to the front.
 */
function trimEndMatching(text: string, set: RegExp): string {
  let end = text.length;
  while (end > 0 && set.test(text.charAt(end - 1))) end--;
  return text.slice(0, end);
}

/** `text` without a bracket group that ends it: `(`, no bracket, `)`; or the `[` form. Reverse scan, as above. */
function withoutLastBracketGroup(text: string): string {
  const closer = text.charAt(text.length - 1);
  if (closer !== ')' && closer !== ']') return text;
  for (let at = text.length - 2; at >= 0; at--) {
    const character = text.charAt(at);
    if (character === '(' || character === '[') return text.slice(0, at);
    if (character === ')' || character === ']') return text;
  }
  return text;
}

function removeSpans(text: string, spans: readonly { start: number; end: number }[]): string {
  let out = '';
  let at = 0;
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    if (span.start < at) continue;
    out += text.slice(at, span.start) + ' ';
    at = span.end;
  }
  return out + text.slice(at);
}

/** Keep what a part of the line says about the food; return `null` when it is only an amount. */
function partName(part: string, separator: Separator): string | null {
  const parsed = parseFoodLines(
    part,
    separator === undefined ? {} : { decimalSeparator: separator },
  );
  if (!parsed.ok || parsed.items.length !== 1) return part;
  const [item] = parsed.items;
  if (!item) return part;
  if ('error' in item) return item.error === 'missingFood' ? null : part;
  const quantified = item.amount?.kind === 'count' || item.amount?.kind === 'portion';
  return quantified && item.query ? item.query : part;
}

function buildName(withoutAmounts: string, separator: Separator): string | null {
  const parts: string[] = [];
  for (const raw of withoutAmounts.split(NAME_SPLIT)) {
    const part = trimEndMatching(collapse(raw), TRAILING_PUNCTUATION).trim();
    if (!part) continue;
    const name = partName(part, separator);
    if (name) parts.push(name);
  }
  let name = collapse(parts.join(' ').replace(MULTIPLIER, ' '));
  for (let guard = 0; guard < 3 && LEADING_ARTICLE.test(name); guard++) {
    name = name.replace(LEADING_ARTICLE, '');
  }
  name = name.trim();
  if (
    !/[\p{L}\p{N}]/u.test(name) ||
    name.length > NAME_CHARS_MAX ||
    name.split(' ').length > NAME_WORDS_MAX
  ) {
    return null;
  }
  return name;
}

// ---------------------------------------------------------------------------------------------------------
// One line.
// ---------------------------------------------------------------------------------------------------------

type Outcome =
  | { kind: 'item'; item: AssistantFoodItem }
  | { kind: 'skip'; skipped: AssistantSkippedLine }
  | null;

interface LineContext {
  /** The line is inside a code block: every line is a candidate. */
  fromBlock: boolean;
  separator: Separator;
}

function skip(replyLine: string, text: string, reason: AssistantSkipReason): Outcome {
  return { kind: 'skip', skipped: { replyLine, text, reason } };
}

/** The text before the first and after the last amount decides if a loose sentence is a food line. */
function startsOrEndsWithAmount(text: string, amounts: readonly Amount[]): boolean {
  const first = amounts[0];
  const last = amounts[amounts.length - 1];
  if (!first || !last) return false;
  if (first.start === 0) return true;
  // Trailing punctuation, a closing bracket (`Rice: 1 cup (160 g)`) or one bracket group right after the amount
  // may follow it. `last.end` can include the unit's own dot (`30 g.`).
  const tail = trimEndMatching(
    withoutLastBracketGroup(trimEndMatching(text, SENTENCE_END)),
    SENTENCE_END,
  );
  return last.end >= tail.length;
}

function writeLine(
  replyLine: string,
  text: string,
  chosen: Extract<Chosen, { ok: true }>,
  name: string,
  separator: Separator,
): Outcome {
  const line = `${String(chosen.quantity)} ${chosen.unit} ${name}`;
  const back = parseFoodLines(line, separator === undefined ? {} : { decimalSeparator: separator });
  if (back.ok && back.items.length === 1) {
    const [item] = back.items;
    if (
      item &&
      'amount' in item &&
      item.amount?.kind === 'measure' &&
      (item.amount.unit === 'g' || item.amount.unit === 'ml') &&
      item.amount.unit === chosen.unit &&
      item.amount.quantity === chosen.quantity &&
      item.query.trim() !== '' &&
      item.source === line
    ) {
      const parsed: AssistantFoodLine = {
        source: item.source,
        amount: { kind: 'measure', quantity: item.amount.quantity, unit: item.amount.unit },
        query: item.query,
      };
      return { kind: 'item', item: { replyLine, line, parsed } };
    }
  }
  return skip(replyLine, text, 'unreadable');
}

function evaluateRow(replyLine: string, cleaned: string, context: LineContext): Outcome {
  const cells = cleaned.split('|').map((cell) => cell.trim());
  if (cells[0] === '') cells.shift();
  if (cells[cells.length - 1] === '') cells.pop();
  const text = cells.filter((cell) => cell !== '').join(' | ');
  const scanned = cells.map((cell) => ({ cell, amounts: scanAmounts(cell, context.separator) }));
  const withAmount = scanned.find((entry) => entry.amounts.length > 0);
  if (!withAmount) return skip(replyLine, text, 'noAmount');
  const chosen = chooseAmount(withAmount.amounts);
  if (!chosen.ok) return skip(replyLine, text, 'unreadable');
  const named =
    scanned.find((entry) => /\p{L}/u.test(entry.cell) && entry.amounts.length === 0) ?? withAmount;
  const name = buildName(removeSpans(named.cell, named.amounts), context.separator);
  if (name === null) return skip(replyLine, text, 'unreadable');
  return writeLine(replyLine, text, chosen, name, context.separator);
}

function evaluateLine(rawLine: string, context: LineContext): Outcome {
  const replyLine = rawLine.trim();
  const { text: cleaned, list } = cleanMarkdown(replyLine);
  if (cleaned.startsWith('#')) return skip(replyLine, cleaned, 'heading');
  if (isTotal(cleaned)) return skip(replyLine, cleaned, 'total');
  if (cleaned.endsWith(':') && scanAmounts(cleaned, context.separator).length === 0) {
    return skip(replyLine, cleaned, 'heading');
  }
  const text = dropNotes(cleaned);
  if (!/[\p{L}\p{N}]/u.test(text)) return null;
  if (text.startsWith('|')) return evaluateRow(replyLine, text, context);
  const amounts = scanAmounts(text, context.separator);
  const candidate = context.fromBlock || list || startsOrEndsWithAmount(text, amounts);
  if (!candidate) return skip(replyLine, text, 'prose');
  if (amounts.length === 0) return skip(replyLine, text, 'noAmount');
  const chosen = chooseAmount(amounts);
  if (!chosen.ok) return skip(replyLine, text, 'unreadable');
  const name = buildName(removeSpans(text, amounts), context.separator);
  if (name === null) return skip(replyLine, text, 'unreadable');
  return writeLine(replyLine, text, chosen, name, context.separator);
}

// ---------------------------------------------------------------------------------------------------------
// The whole answer.
// ---------------------------------------------------------------------------------------------------------

function isSeparatorRow(trimmed: string): boolean {
  return trimmed.includes('|') && trimmed.includes('-') && /^[\s|:-]+$/u.test(trimmed);
}

interface Pass {
  items: AssistantFoodItem[];
  skipped: AssistantSkippedLine[];
}

function runPass(lines: readonly string[], context: LineContext): Pass {
  const pass: Pass = { items: [], skipped: [] };
  lines.forEach((raw, index) => {
    const trimmed = raw.trim();
    if (trimmed === '') return;
    if (!context.fromBlock && FENCE_OPEN.test(raw)) return;
    if (HORIZONTAL_RULE.test(trimmed) || isSeparatorRow(trimmed)) return;
    // A table's header row is the row just before its separator row.
    if (trimmed.includes('|') && isSeparatorRow((lines[index + 1] ?? '').trim())) return;
    const outcome = evaluateLine(raw, context);
    if (outcome === null) return;
    if (outcome.kind === 'item') pass.items.push(outcome.item);
    else pass.skipped.push(outcome.skipped);
  });
  return pass;
}

/** The lines of the first code block, or `null` when the answer has none. */
function firstCodeBlock(lines: readonly string[]): string[] | null {
  for (let open = 0; open < lines.length; open++) {
    const fence = FENCE_OPEN.exec(lines[open] ?? '');
    const marker = fence?.[1];
    if (!marker) continue;
    const character = marker.charAt(0) === '`' ? '`' : '~';
    const closing = new RegExp(`^ {0,3}${character}{${String(marker.length)},}\\s*$`, 'u');
    const inside: string[] = [];
    for (let at = open + 1; at < lines.length; at++) {
      const line = lines[at] ?? '';
      if (closing.test(line)) break;
      inside.push(line);
    }
    return inside;
  }
  return null;
}

function finish(pass: Pass, usedCodeBlock: boolean): AssistantReplyResult {
  if (pass.items.length > FOOD_LINES_MAX) {
    return { ok: false, error: 'tooManyItems', skipped: pass.skipped };
  }
  if (pass.items.length === 0) return { ok: false, error: 'noFoods', skipped: pass.skipped };
  return { ok: true, items: pass.items, skipped: pass.skipped, usedCodeBlock };
}

/**
 * Read the answer a user pasted from their AI assistant into Multi-Add lines (`<q> g <food>` or
 * `<q> ml <food>`), with the lines it left out and why. Pure and deterministic.
 */
export function extractAssistantFoodLines(
  reply: string,
  options: { decimalSeparator?: '.' | ',' } = {},
): AssistantReplyResult {
  const normalized = normalizeText(reply).replace(/\r\n?/gu, '\n');
  if (normalized === '') return { ok: false, error: 'empty', skipped: [] };
  if (normalized.length > ASK_AI_REPLY_MAX) return { ok: false, error: 'tooLong', skipped: [] };

  const separator = options.decimalSeparator;
  const lines = normalized.split('\n');
  const block = firstCodeBlock(lines);
  const blockPass = block === null ? null : runPass(block, { fromBlock: true, separator });
  if (blockPass && blockPass.items.length > 0) return finish(blockPass, true);
  const wholePass = runPass(lines, { fromBlock: false, separator });
  if (wholePass.items.length > 0 || blockPass === null) return finish(wholePass, false);
  return finish(blockPass, false);
}
