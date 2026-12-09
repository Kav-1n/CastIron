/**
 * Text for the food diary (D1 `content.md` §2.1): amounts, energy and macro lines, and honest partial sums.
 * Pure functions, so every screen and the tests share one wording.
 */
import { nutrientAmount } from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { formatEnergy, formatMacro, formatNumber } from '@/lib/format';

/** Non-breaking space (U+00A0) for string-only props where spans cannot be rendered. */
export const NBSP = '\u00a0';

/** Replaces ASCII spaces in a value+unit string (e.g. "11 g", "415 kcal") with U+00A0. */
export function keepUnit(text: string): string {
  return text.replace(/ /g, NBSP);
}

/** Keeps unit tokens (g, kcal, kJ) attached to their leading number inside longer text. */
export function keepUnitsInText(text: string): string {
  return text.replace(/(\d) (kcal|kJ|g)\b/g, `$1${NBSP}$2`);
}

export interface UnitTextSegment {
  readonly text: string;
  readonly nowrap: boolean;
}

const UNIT_TOKEN_RE =
  /(?:[PCF] )?(?:\d[\d.,]*|—) (?:g(?: (?:P|C|F|fiber))?|kcal|kJ|oz|ml|fl oz)\b|— (?:P|C|F|fiber)\b/gu;

/**
 * Splits formatted nutrition text into plain runs and unbreakable value+unit tokens ("P 11 g",
 * "303 kcal", "148 g P", "80 g") so UI components can wrap each token in a nowrap span.
 */
export function splitUnitTokens(text: string): readonly UnitTextSegment[] {
  const out: UnitTextSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(UNIT_TOKEN_RE)) {
    const start = match.index;
    if (start > cursor) {
      out.push({ text: text.slice(cursor, start), nowrap: false });
    }
    out.push({ text: match[0], nowrap: true });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    out.push({ text: text.slice(cursor), nowrap: false });
  }
  return out;
}

/** The macro keys every diary summary shows, in display order. */
export const SUMMARY_KEYS = ['energyKcal', 'proteinG', 'carbsG', 'fatG', 'fiberG'] as const;
export type SummaryKey = (typeof SUMMARY_KEYS)[number];

export const MACRO_SHORT: Readonly<Record<'proteinG' | 'carbsG' | 'fatG', string>> = {
  proteinG: 'P',
  carbsG: 'C',
  fatG: 'F',
};

export const NUTRIENT_LABEL: Readonly<Record<SummaryKey, string>> = {
  energyKcal: 'Energy',
  proteinG: 'Protein',
  carbsG: 'Carbs',
  fatG: 'Fat',
  fiberG: 'Fiber',
};

/** Diary-entry fields the text helpers read. */
export type EntryText = Pick<
  NutritionSnapshot,
  'qty' | 'unit' | 'portionLabel' | 'source' | 'totals'
> & {
  /** Stored flags are a loose object, so B5a's `energyDerived` is read by key. */
  readonly flags?: Readonly<Record<string, unknown>> | undefined;
};

/** A quantity with up to two decimals in the user's locale ("1.5", "180"). */
export function formatQty(qty: number): string {
  return formatNumber(qty, { maximumFractionDigits: 2 });
}

/** "180 g", "2 servings", "1.5 × 1 cup"; quick-add entries have no amount and return ''. */
export function amountText(
  entry: Pick<NutritionSnapshot, 'qty' | 'unit' | 'portionLabel' | 'source'>,
): string {
  if (entry.source === 'quick') return '';
  const qty = formatQty(entry.qty);
  switch (entry.unit) {
    case 'g':
    case 'oz':
    case 'ml':
      return `${qty} ${entry.unit}`;
    case 'floz':
      return `${qty} fl oz`;
    case 'serving':
      return entry.qty === 1 ? '1 serving' : `${qty} servings`;
    case 'portion': {
      const label = entry.portionLabel ?? 'portion';
      if (entry.qty === 1) {
        return /^\d/u.test(label) ? label : `1 ${label}`;
      }
      return `${qty} × ${label}`;
    }
  }
}

/** \"180 grams\", \"2 fluid ounces\", \"1 serving\": the spoken form of {@link amountText}. */
export function amountSpoken(
  entry: Pick<NutritionSnapshot, 'qty' | 'unit' | 'portionLabel' | 'source'>,
): string {
  if (entry.source === 'quick') return '';
  const qty = formatQty(entry.qty);
  const one = entry.qty === 1;
  switch (entry.unit) {
    case 'g':
      return `${qty} ${one ? 'gram' : 'grams'}`;
    case 'oz':
      return `${qty} ${one ? 'ounce' : 'ounces'}`;
    case 'ml':
      return `${qty} ${one ? 'millilitre' : 'millilitres'}`;
    case 'floz':
      return `${qty} ${one ? 'fluid ounce' : 'fluid ounces'}`;
    case 'serving':
    case 'portion':
      return amountText(entry);
  }
}

/** Whether an entry's energy was worked out from its macros (quick add without typed energy). */
export function isEnergyDerived(entry: Pick<EntryText, 'flags'>): boolean {
  return entry.flags?.['energyDerived'] === true;
}

export interface EnergyText {
  /** What sighted users read, for example "415 kcal". */
  readonly text: string;
  /** "from macros" when the energy was derived, else null. */
  readonly marker: string | null;
  /** The accessible name, for example "415 kilocalories, energy estimated from macros". */
  readonly label: string;
}

/** Energy of one entry, or null when the entry has no energy value. */
export function entryEnergy(entry: EntryText, unit: EnergyUnit): EnergyText | null {
  const kcal = entry.totals['energyKcal'];
  if (kcal === undefined) return null;
  const text = formatEnergy(kcal, unit);
  const spoken = energySpoken(kcal, unit);
  if (isEnergyDerived(entry)) {
    return { text, marker: 'from macros', label: `${spoken}, energy estimated from macros` };
  }
  return { text, marker: null, label: spoken };
}

/** "415 kilocalories" or "1,736 kilojoules", for screen readers. */
export function energySpoken(kcal: number, unit: EnergyUnit): string {
  const [value = ''] = formatEnergy(kcal, unit).split(' ');
  return `${value} ${unit === 'kj' ? 'kilojoules' : 'kilocalories'}`;
}

export interface NutrientSum {
  /** Sum of the entries that have the value. */
  readonly sum: number;
  /** Entries with the value. */
  readonly known: number;
  /** Entries without it: show them as missing data, never as zero. */
  readonly unknown: number;
}

/**
 * Sums one nutrient over entries, counting the entries that lack it. Values are read with core `nutrientAmount`,
 * like `nutritionDaily`, so a NaN, infinite or negative amount counts as missing, never as a number.
 */
export function sumNutrient(
  entries: readonly Pick<NutritionSnapshot, 'totals'>[],
  key: string,
): NutrientSum {
  let sum = 0;
  let known = 0;
  for (const entry of entries) {
    const value = nutrientAmount(entry.totals, key);
    if (value === undefined) continue;
    sum += value;
    known += 1;
  }
  return { sum, known, unknown: entries.length - known };
}

/** A day's sums by nutrient, as the `nutritionDaily` derived value stores them. */
export interface DaySums {
  readonly entryCount: number;
  readonly nutrients: Readonly<Record<string, NutrientSum>>;
}

/** One nutrient of a day's sums; a nutrient no entry recorded is missing from every entry. */
export function daySum(day: DaySums, key: string): NutrientSum {
  const sum = Object.hasOwn(day.nutrients, key) ? day.nutrients[key] : undefined;
  return sum ?? { sum: 0, known: 0, unknown: day.entryCount };
}

/** The summary keys of a day's sums (the day header and Today's Nutrition card). */
export function daySummary(day: DaySums): Readonly<Record<SummaryKey, NutrientSum>> {
  return {
    energyKcal: daySum(day, 'energyKcal'),
    proteinG: daySum(day, 'proteinG'),
    carbsG: daySum(day, 'carbsG'),
    fatG: daySum(day, 'fatG'),
    fiberG: daySum(day, 'fiberG'),
  };
}

/** Sums of the summary keys over entries (a section's header). */
export function summarize(
  entries: readonly Pick<NutritionSnapshot, 'totals'>[],
): Readonly<Record<SummaryKey, NutrientSum>> {
  return {
    energyKcal: sumNutrient(entries, 'energyKcal'),
    proteinG: sumNutrient(entries, 'proteinG'),
    carbsG: sumNutrient(entries, 'carbsG'),
    fatG: sumNutrient(entries, 'fatG'),
    fiberG: sumNutrient(entries, 'fiberG'),
  };
}

/** "P 26 g · C 37 g · F 3 g": the numbers-light line, which never shows energy. Missing macros are skipped. */
export function macroLine(
  totals: Readonly<Record<string, number | undefined>>,
  isSingleFood = false,
): string {
  const parts: string[] = [];
  for (const key of ['proteinG', 'carbsG', 'fatG'] as const) {
    const value = totals[key];
    if (value === undefined) continue;
    parts.push(`${MACRO_SHORT[key]} ${formatMacro(value, { isSingleFood })}`);
  }
  return parts.join(' · ');
}

/** "Protein 26 grams, carbs 37 grams, fat 3 grams": the spoken form of {@link macroLine}. */
export function macroLineSpoken(totals: Readonly<Record<string, number | undefined>>): string {
  const parts: string[] = [];
  for (const key of ['proteinG', 'carbsG', 'fatG'] as const) {
    const value = totals[key];
    if (value === undefined) continue;
    const grams = formatMacro(value, { isSingleFood: true }).replace(/ g$/, '');
    parts.push(`${NUTRIENT_LABEL[key].toLowerCase()} ${grams} grams`);
  }
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Text of a summed value: "1,240 kcal" / "26 g", or "—" when every entry lacks it. */
export function sumText(key: SummaryKey, value: NutrientSum, unit: EnergyUnit): string {
  if (value.known === 0) return '—';
  return key === 'energyKcal' ? formatEnergy(value.sum, unit) : formatMacro(value.sum);
}

/** "Data incomplete (2 of 6 entries missing)", or null when nothing is missing. */
export function missingText(value: NutrientSum): string | null {
  if (value.unknown === 0) return null;
  const total = value.known + value.unknown;
  return `Data incomplete (${formatNumber(value.unknown)} of ${formatNumber(total)} ${
    total === 1 ? 'entry' : 'entries'
  } missing)`;
}

/** "1 food" / "3 foods". */
export function foodCount(n: number): string {
  return `${formatNumber(n)} ${n === 1 ? 'food' : 'foods'}`;
}
