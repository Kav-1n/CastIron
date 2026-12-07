/**
 * Quick add (NU-4): energy and macros typed straight in, with no food behind them. Pure, so the form and the tests
 * share one set of rules and one wording (D1 `content.md` §2.1).
 */
import { macroEnergyKcal } from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { kjToKcal } from '@castiron/core/units';
import { formatEnergy } from '@/lib/format';
import { localeExample, readDecimal } from '../numbers';

export const QUICK_ADD_LABEL_MAX = 200;
/** Macros may add up to this much above typed energy before the form asks the user to double-check. */
export const MACROS_OVER_ENERGY_RATIO = 1.25;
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

export type QuickAddWarning = 'zeroEnergyWithMacros' | 'macrosExceedEnergy';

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

  let typedKcal: number | null = null;
  if (!numbersLight) {
    const read = readDecimal(draft.energy, {
      max: QUICK_ADD_VALUE_MAX,
      ...(locale ? { locale } : {}),
    });
    if (read.ok) typedKcal = energyUnit === 'kj' ? kjToKcal(read.value) : read.value;
    else if (read.error === 'invalid') fieldErrors.energy = invalidAmountText(locale);
  }
  const label = draft.label.trim();
  if (label.length > QUICK_ADD_LABEL_MAX) fieldErrors.label = LABEL_TOO_LONG_TEXT;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors, formError: null };

  const derived = macroEnergyKcal(macros.values);
  if (typedKcal === null && derived === null) {
    return { ok: false, fieldErrors: {}, formError: noValueText(numbersLight) };
  }

  let warning: QuickAddWarning | null = null;
  let warningText: string | null = null;
  if (typedKcal !== null && derived !== null && derived > 0) {
    const derivedText = formatEnergy(derived, energyUnit);
    if (typedKcal === 0) {
      warning = 'zeroEnergyWithMacros';
      warningText = `Energy is 0, while the macros add up to about ${derivedText}. Double-check or add as typed.`;
    } else if (derived > typedKcal * MACROS_OVER_ENERGY_RATIO) {
      warning = 'macrosExceedEnergy';
      warningText = `These macros add up to about ${derivedText}, which is more than 25% above the ${formatEnergy(
        typedKcal,
        energyUnit,
      )} you entered. Double-check or add as typed.`;
    }
  }

  const energyDerived = typedKcal === null;
  const totals: Record<string, number> = { energyKcal: typedKcal ?? derived ?? 0 };
  for (const [key, value] of Object.entries(macros.values)) totals[key] = value;
  const snapshot: NutritionSnapshot = {
    foodKey: null,
    source: 'quick',
    name: label === '' ? 'Quick add' : label,
    brand: null,
    qty: 1,
    unit: 'serving',
    portionLabel: null,
    per: null,
    resolvedQty: null,
    portions: [],
    totals,
  };
  return { ok: true, snapshot, energyDerived, warning, warningText };
}
