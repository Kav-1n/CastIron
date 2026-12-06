/**
 * Builder and validator for NU-4 Quick Add nutrition diary entries from parsed numeric form fields.
 *
 * Called by `apps/web` (B5a Quick Add tab, Today quick action, and `q` shortcut) after parsing each
 * field with `parseDecimal` and `decimalSeparatorFor`.
 *
 * Deliberately unsupported: free-text single-line macro grammars (removed in B1b round 2), negative
 * nutrient amounts, micronutrient or alcohol fields, and blocking saves on macro/energy warnings.
 */
import { NAME_MAX, normalizeText, type EnergyUnit, type Nutrients } from '../schema/common.ts';
import { KCAL_PER_GRAM, LABEL_ENERGY_TOLERANCE, kjToKcal } from '../units/units.ts';

export type QuickAddWarning = 'zeroEnergyWithMacros' | 'macrosExceedEnergy';

export interface QuickAddInput {
  energy: { value: number; unit: EnergyUnit } | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  label: string;
}

export type QuickAddResult =
  | {
      ok: true;
      label: string;
      totals: Nutrients;
      energy: { value: number; unit: EnergyUnit; derived: boolean };
      warnings: QuickAddWarning[];
    }
  | { ok: false; error: 'noValue' | 'invalidAmount' | 'labelTooLong' };

const MACRO_TOLERANCE_EPSILON = 1e-9;

function normalizeNonNegative(value: number | null): number | null {
  if (value === null) return null;
  return value === 0 ? 0 : value;
}

/** Build an NU-4 diary entry from numeric form values. Use parseDecimal before calling this helper. */
export function quickAddEntry(input: QuickAddInput): QuickAddResult {
  const energyValue = normalizeNonNegative(input.energy?.value ?? null);
  const proteinG = normalizeNonNegative(input.proteinG);
  const carbsG = normalizeNonNegative(input.carbsG);
  const fatG = normalizeNonNegative(input.fatG);
  const values = [energyValue, proteinG, carbsG, fatG];
  if (values.every((value) => value === null)) return { ok: false, error: 'noValue' };
  if (values.some((value) => value !== null && (!Number.isFinite(value) || value < 0))) {
    return { ok: false, error: 'invalidAmount' };
  }
  const label = normalizeText(input.label);
  if (label.length > NAME_MAX) return { ok: false, error: 'labelTooLong' };

  const macroKcal =
    (proteinG ?? 0) * KCAL_PER_GRAM.proteinG +
    (carbsG ?? 0) * KCAL_PER_GRAM.carbsG +
    (fatG ?? 0) * KCAL_PER_GRAM.fatG;
  if (!Number.isFinite(macroKcal)) return { ok: false, error: 'invalidAmount' };
  const energyUnit = input.energy?.unit ?? 'kcal';
  const energyKcal =
    energyValue === null ? macroKcal : energyUnit === 'kj' ? kjToKcal(energyValue) : energyValue;
  const totals: Nutrients = { energyKcal };
  if (proteinG !== null) totals.proteinG = proteinG;
  if (carbsG !== null) totals.carbsG = carbsG;
  if (fatG !== null) totals.fatG = fatG;

  const warnings: QuickAddWarning[] = [];
  if (energyValue !== null) {
    if (energyValue === 0 && macroKcal > 0) warnings.push('zeroEnergyWithMacros');
    if (macroKcal - energyKcal > energyKcal * LABEL_ENERGY_TOLERANCE + MACRO_TOLERANCE_EPSILON)
      warnings.push('macrosExceedEnergy');
  }
  return {
    ok: true,
    label,
    totals,
    energy:
      energyValue === null
        ? { value: energyKcal, unit: 'kcal', derived: true }
        : { value: energyValue, unit: energyUnit, derived: false },
    warnings,
  };
}
