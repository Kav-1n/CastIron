/**
 * Unit conversions and display rounding. Pure functions, no I/O.
 *
 * Conversion factors are the exact legal definitions, so a conversion followed by its inverse
 * only drifts by floating-point error.
 */

/** Kilograms in one avoirdupois pound (exact, by international definition). */
export const KG_PER_LB = 0.45359237;
/** Centimetres in one inch (exact). */
export const CM_PER_IN = 2.54;
/** Millilitres in one US fluid ounce (exact: 1 US gallon = 3.785411784 L, 1 gallon = 128 fl oz). */
export const ML_PER_US_FL_OZ = 29.5735295625;
/** Kilojoules in one thermochemical kilocalorie (exact). */
export const KJ_PER_KCAL = 4.184;

/** General Atwater factors in kcal per gram. */
export const KCAL_PER_GRAM = { proteinG: 4, carbsG: 4, fatG: 9, alcoholG: 7 } as const;

/** Fractional tolerance for macro and energy plausibility checks (ADR-0006 §3). */
export const LABEL_ENERGY_TOLERANCE = 0.25;
/** Metres in one international mile (exact: 1 mile = 5,280 ft, 1 ft = 0.3048 m). */
export const M_PER_MI = 1609.344;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

export function cmToIn(cm: number): number {
  return cm / CM_PER_IN;
}

export function inToCm(inches: number): number {
  return inches * CM_PER_IN;
}

export function mlToFlOz(ml: number): number {
  return ml / ML_PER_US_FL_OZ;
}

export function flOzToMl(flOz: number): number {
  return flOz * ML_PER_US_FL_OZ;
}

export function kcalToKj(kcal: number): number {
  return kcal * KJ_PER_KCAL;
}

export function kjToKcal(kj: number): number {
  return kj / KJ_PER_KCAL;
}

export function miToM(mi: number): number {
  return mi * M_PER_MI;
}

export function mToMi(m: number): number {
  return m / M_PER_MI;
}

/**
 * Rounds `value` to the nearest multiple of `step`, with halves rounded away from zero.
 * The quotient is first cleaned to 12 significant digits so that binary noise such as
 * `0.15 / 0.1 = 1.4999999999999998` does not flip a tie, and the result is returned without
 * trailing float noise (`80.3`, not `80.30000000000001`).
 */
export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value)) return value;
  if (!(step > 0) || !Number.isFinite(step)) {
    throw new RangeError(`step must be a positive finite number, got ${String(step)}`);
  }
  const quotient = Number((Math.abs(value) / step).toPrecision(12));
  const rounded = Math.sign(value) * Math.round(quotient) * step;
  // Normalise float noise from the multiplication by `step` (e.g. 803 * 0.1).
  return Number(rounded.toPrecision(12)) + 0;
}

/** Display rounding for kilogram weights and kilogram e1RM: nearest 0.5 kg. */
export function roundKg(kg: number): number {
  return roundToStep(kg, 0.5);
}

/** Display rounding for pound weights and pound e1RM: nearest 1 lb. */
export function roundLb(lb: number): number {
  return roundToStep(lb, 1);
}

/** Display rounding for body weight in either unit: nearest 0.1. */
export function roundBodyWeight(value: number): number {
  return roundToStep(value, 0.1);
}
