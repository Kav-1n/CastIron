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

/** Build an NU-4 diary entry from numeric form values. Use parseDecimal before calling this helper. */
export function quickAddEntry(input: QuickAddInput): QuickAddResult {
  const { energy, proteinG, carbsG, fatG } = input;
  const values = [energy?.value ?? null, proteinG, carbsG, fatG];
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
  const energyKcal =
    energy === null ? macroKcal : energy.unit === 'kj' ? kjToKcal(energy.value) : energy.value;
  const totals: Nutrients = { energyKcal };
  if (proteinG !== null) totals.proteinG = proteinG;
  if (carbsG !== null) totals.carbsG = carbsG;
  if (fatG !== null) totals.fatG = fatG;

  const warnings: QuickAddWarning[] = [];
  if (energy !== null) {
    if (energy.value === 0 && macroKcal > 0) warnings.push('zeroEnergyWithMacros');
    if (macroKcal - energyKcal > energyKcal * LABEL_ENERGY_TOLERANCE)
      warnings.push('macrosExceedEnergy');
  }
  return {
    ok: true,
    label,
    totals,
    energy:
      energy === null
        ? { value: energyKcal, unit: 'kcal', derived: true }
        : { ...energy, derived: false },
    warnings,
  };
}
