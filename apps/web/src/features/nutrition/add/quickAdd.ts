/**
 * Quick add (NU-4): energy and macros typed straight in, with no food behind them. Each field is read with core's
 * `parseDecimal` and the locale's separator (`readDecimal`), then core's `quickAddEntry` builds the totals, the
 * derived-energy flag and the non-blocking warnings. Pure, so the form and the tests share one set of rules and one
 * wording (D1 `content.md` §2.1, `screens/food.md` Quick Add).
 */
import { macroEnergyKcal } from '@castiron/core/nutrition';
import {
  NAME_MAX,
  normalizeText,
  type EnergyUnit,
  type NutritionSnapshot,
} from '@castiron/core/schema';
import { quickAddEntry, type QuickAddWarning } from '@castiron/core/text';
import { kjToKcal } from '@castiron/core/units';
import { formatEnergy } from '@/lib/format';
import { localeExample, readDecimal } from '../numbers';

export type { QuickAddWarning } from '@castiron/core/text';

/** Longest label, in characters after core's `normalizeText` (NFC, trimmed): core `NAME_MAX`. */
export const QUICK_ADD_LABEL_MAX = NAME_MAX;
/** Largest value any one field accepts (kcal, kJ or grams): far above any meal, below anything absurd. */
export const QUICK_ADD_VALUE_MAX = 100_000;

export type QuickAddField = 'energy' | 'proteinG' | 'carbsG' | 'fatG' | 'label';

export interface QuickAddDraft {
  readonly energy: string;
  readonly proteinG: string;
  readonly carbsG: string;
  readonly fatG: string;
  readonly label: string;
}

export const EMPTY_QUICK_ADD: QuickAddDraft = {
  energy: '',
  proteinG: '',
  carbsG: '',
  fatG: '',
  label: '',
};

export interface QuickAddOptions {
  readonly energyUnit: EnergyUnit;
  /** Numbers-light: no energy field; energy is still derived from macros and stored. */
  readonly numbersLight: boolean;
  readonly locale?: string;
}

export type QuickAddResult =
  | {
      readonly ok: true;
      readonly snapshot: NutritionSnapshot;
      /** True when energy was worked out from the macros. */
      readonly energyDerived: boolean;
      readonly warning: QuickAddWarning | null;
      /** The warning sentence, or null. */
      readonly warningText: string | null;
    }
  | {
      readonly ok: false;
      readonly fieldErrors: Partial<Record<QuickAddField, string>>;
      /** "Enter energy or at least one macro." when every number is blank. */
      readonly formError: string | null;
    };

export function noValueText(numbersLight: boolean): string {
  return numbersLight
    ? 'Enter at least one macro (protein, carbs, or fat).'
    : 'Enter energy or at least one macro.';
}

export function invalidAmountText(locale?: string): string {
  return `Enter a number of 0 or more (for example, ${localeExample(locale)}).`;
}

export const LABEL_TOO_LONG_TEXT = 'Keep the label under 200 characters.';

/** "About 415 kcal from macros", or null when no macro is entered (or in numbers-light). */
export function derivedHelper(draft: QuickAddDraft, options: QuickAddOptions): string | null {
  if (options.numbersLight || draft.energy.trim() !== '') return null;
  const macros = readMacros(draft, options.locale);
  const derived = macroEnergyKcal(macros.values);
  if (derived === null || macros.invalid.length > 0) return null;
  return `About ${formatEnergy(derived, options.energyUnit)} from macros`;
}

interface MacroRead {
  readonly values: Partial<Record<'proteinG' | 'carbsG' | 'fatG', number>>;
  readonly invalid: QuickAddField[];
}

function readMacros(draft: QuickAddDraft, locale?: string): MacroRead {
  const values: Partial<Record<'proteinG' | 'carbsG' | 'fatG', number>> = {};
  const invalid: QuickAddField[] = [];
  for (const key of ['proteinG', 'carbsG', 'fatG'] as const) {
    const read = readDecimal(draft[key], {
      max: QUICK_ADD_VALUE_MAX,
      ...(locale ? { locale } : {}),
    });
    if (read.ok) values[key] = read.value;
    else if (read.error === 'invalid') invalid.push(key);
  }
  return { values, invalid };
}

/** Checks a draft and builds the quick-add snapshot it would log. */
export function checkQuickAdd(draft: QuickAddDraft, options: QuickAddOptions): QuickAddResult {
  const { energyUnit, numbersLight, locale } = options;
  const fieldErrors: Partial<Record<QuickAddField, string>> = {};
  const macros = readMacros(draft, locale);
  for (const key of macros.invalid) fieldErrors[key] = invalidAmountText(locale);

  let typed: number | null = null;
  if (!numbersLight) {
    const read = readDecimal(draft.energy, {
      max: QUICK_ADD_VALUE_MAX,
      ...(locale ? { locale } : {}),
    });
    if (read.ok) typed = read.value;
    else if (read.error === 'invalid') fieldErrors.energy = invalidAmountText(locale);
  }
  // Checked here too (core checks it again) so a long label shows next to any number error at once.
  if (normalizeText(draft.label).length > QUICK_ADD_LABEL_MAX)
    fieldErrors.label = LABEL_TOO_LONG_TEXT;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors, formError: null };

  const entry = quickAddEntry({
    energy: typed === null ? null : { value: typed, unit: energyUnit },
    proteinG: macros.values.proteinG ?? null,
    carbsG: macros.values.carbsG ?? null,
    fatG: macros.values.fatG ?? null,
    label: draft.label,
  });
  if (!entry.ok) {
    switch (entry.error) {
      case 'noValue':
        return { ok: false, fieldErrors: {}, formError: noValueText(numbersLight) };
      case 'labelTooLong':
        return { ok: false, fieldErrors: { label: LABEL_TOO_LONG_TEXT }, formError: null };
      case 'invalidAmount':
        return { ok: false, fieldErrors: {}, formError: invalidAmountText(locale) };
    }
  }

  // `zeroEnergyWithMacros` takes precedence (D1); core lists it first.
  const warning = entry.warnings[0] ?? null;
  const derived = macroEnergyKcal(macros.values) ?? 0;
  const derivedText = formatEnergy(derived, energyUnit);
  const typedKcal = typed === null ? 0 : energyUnit === 'kj' ? kjToKcal(typed) : typed;
  const warningText =
    warning === 'zeroEnergyWithMacros'
      ? `Energy is 0, while the macros add up to about ${derivedText}. Double-check or add as typed.`
      : warning === 'macrosExceedEnergy'
        ? `These macros add up to about ${derivedText}, which is more than 25% above the ${formatEnergy(
            typedKcal,
            energyUnit,
          )} you entered. Double-check or add as typed.`
        : null;

  const snapshot: NutritionSnapshot = {
    foodKey: null,
    source: 'quick',
    name: entry.label === '' ? 'Quick add' : entry.label,
    brand: null,
    qty: 1,
    unit: 'serving',
    portionLabel: null,
    per: null,
    resolvedQty: null,
    portions: [],
    totals: { ...entry.totals },
  };
  return { ok: true, snapshot, energyDerived: entry.energy.derived, warning, warningText };
}
