import {
  cmToIn,
  flOzToMl,
  inToCm,
  kcalToKj,
  kgToLb,
  kjToKcal,
  lbToKg,
  mlToFlOz,
} from '@castiron/core/units';
import { NumericInput, type NumericInputProps } from './NumericInput';

export type MeasureUnit = 'kg' | 'lb' | 'cm' | 'in' | 'ml' | 'floz' | 'kcal' | 'kj';

interface Conversion {
  readonly toDisplay: (canonical: number) => number;
  readonly toCanonical: (display: number) => number;
  readonly suffix: string;
}

const CONVERSIONS: Readonly<Record<MeasureUnit, Conversion>> = {
  kg: { toDisplay: (v) => v, toCanonical: (v) => v, suffix: 'kg' },
  lb: { toDisplay: kgToLb, toCanonical: lbToKg, suffix: 'lb' },
  cm: { toDisplay: (v) => v, toCanonical: (v) => v, suffix: 'cm' },
  in: { toDisplay: cmToIn, toCanonical: inToCm, suffix: 'in' },
  ml: { toDisplay: (v) => v, toCanonical: (v) => v, suffix: 'ml' },
  floz: { toDisplay: mlToFlOz, toCanonical: flOzToMl, suffix: 'fl oz' },
  kcal: { toDisplay: (v) => v, toCanonical: (v) => v, suffix: 'kcal' },
  kj: { toDisplay: kcalToKj, toCanonical: kjToKcal, suffix: 'kJ' },
};

/** Round to the field's precision so a canonical round trip never differs from what was typed. */
export function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function toDisplayValue(
  unit: MeasureUnit,
  canonical: number | null,
  digits = 2,
): number | null {
  return canonical === null ? null : roundTo(CONVERSIONS[unit].toDisplay(canonical), digits);
}

export function toCanonicalValue(unit: MeasureUnit, display: number | null): number | null {
  return display === null ? null : CONVERSIONS[unit].toCanonical(display);
}

export interface MeasureInputProps extends Omit<
  NumericInputProps,
  'value' | 'onChange' | 'min' | 'max' | 'unit'
> {
  readonly unit: MeasureUnit;
  /** The stored value (kg, cm or ml), `null` while empty. */
  readonly canonical: number | null;
  readonly onCanonicalChange: (canonical: number | null) => void;
  /** Bounds in the stored unit. */
  readonly minCanonical?: number;
  readonly maxCanonical?: number;
}

/** A number typed in the user's unit and stored in the canonical one (kg, cm, ml). */
export function MeasureInput({
  unit,
  canonical,
  onCanonicalChange,
  minCanonical,
  maxCanonical,
  maximumFractionDigits = 1,
  ...rest
}: MeasureInputProps) {
  const conversion = CONVERSIONS[unit];
  const min =
    minCanonical === undefined
      ? undefined
      : toDisplayValue(unit, minCanonical, maximumFractionDigits);
  const max =
    maxCanonical === undefined
      ? undefined
      : toDisplayValue(unit, maxCanonical, maximumFractionDigits);
  return (
    <NumericInput
      {...rest}
      unit={conversion.suffix}
      maximumFractionDigits={maximumFractionDigits}
      value={toDisplayValue(unit, canonical, maximumFractionDigits)}
      {...(min !== undefined && min !== null ? { min } : {})}
      {...(max !== undefined && max !== null ? { max } : {})}
      onChange={(display) => {
        onCanonicalChange(display === null ? null : conversion.toCanonical(display));
      }}
    />
  );
}
