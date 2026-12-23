import type {
  DistanceUnit,
  EnergyUnit,
  LengthUnit,
  MassUnit,
  Measure,
  VolumeUnit,
} from '@castiron/core/schema';
import {
  cmToIn,
  kcalToKj,
  kgToLb,
  mToMi,
  mlToFlOz,
  roundBodyWeight,
  roundKg,
  roundLb,
} from '@castiron/core/units';

/** True typographic minus (U+2212) per D1 `content.md` §2.1. */
export const MINUS_SIGN = '\u2212';
/** Plus-minus symbol (U+00B1) for uncertainty ranges per D1 `content.md` §2.1. */
export const PLUS_MINUS = '\u00b1';

export interface FormatNumberOptions extends Intl.NumberFormatOptions {
  readonly locale?: string;
}

const numberFormats = new Map<string, Intl.NumberFormat>();

/**
 * One `Intl.NumberFormat` per locale and options: constructing one costs far more than formatting with it, and a
 * screen formats hundreds of numbers per render. A call without a locale keeps its own entries, keyed by the device
 * language: `Intl`'s default can differ from that language, so it never shares a formatter with an explicit locale.
 */
function numberFormat(
  locale: string | undefined,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const language =
    locale ?? `default ${typeof navigator === 'undefined' ? '' : navigator.language}`;
  const key = `${language}|${JSON.stringify(options)}`;
  let format = numberFormats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(locale, options);
    numberFormats.set(key, format);
  }
  return format;
}

/** Locale-aware number formatter using `Intl.NumberFormat` and true minus sign. */
export function formatNumber(value: number, options: FormatNumberOptions = {}): string {
  const { locale, ...intlOptions } = options;
  const safe = Object.is(value, -0) ? 0 : value;
  const formatted = numberFormat(locale, intlOptions).format(safe);
  return formatted.replace(/-/g, MINUS_SIGN);
}

/** Formats a signed numeric delta with explicit `+` or true minus `−`. */
export function formatSignedNumber(value: number, options: FormatNumberOptions = {}): string {
  const safe = Object.is(value, -0) ? 0 : value;
  const absFormatted = formatNumber(Math.abs(safe), options);
  if (safe > 0) return `+${absFormatted}`;
  if (safe < 0) return `${MINUS_SIGN}${absFormatted}`;
  return absFormatted;
}

/** Formats energy stored in canonical `kcal` into the user's preferred unit (`kcal` or `kJ`). */
export function formatEnergy(kcal: number, unit: EnergyUnit, locale?: string): string {
  const converted = unit === 'kj' ? kcalToKj(kcal) : kcal;
  const rounded = Math.round(converted);
  const label = unit === 'kj' ? 'kJ' : 'kcal';
  return `${formatNumber(rounded, { maximumFractionDigits: 0, ...(locale ? { locale } : {}) })} ${label}`;
}

/** Formats an energy delta (e.g. `+140 kcal`, `−200 kcal`) calmly without moralising labels. */
export function formatEnergyDelta(kcalDelta: number, unit: EnergyUnit, locale?: string): string {
  const converted = unit === 'kj' ? kcalToKj(kcalDelta) : kcalDelta;
  const rounded = Math.round(converted);
  const label = unit === 'kj' ? 'kJ' : 'kcal';
  return `${formatSignedNumber(rounded, { maximumFractionDigits: 0, ...(locale ? { locale } : {}) })} ${label}`;
}

export interface FormatMacroOptions {
  readonly isSingleFood?: boolean;
  readonly locale?: string;
}

/**
 * Formats macro grams per D1 `content.md` §2.1:
 * Totals are whole integers (`162 g`); single foods under 10 g keep 1 decimal (`4.5 g`).
 */
export function formatMacro(grams: number, options: FormatMacroOptions = {}): string {
  const { isSingleFood = false, locale } = options;
  const useDecimal = isSingleFood && Math.abs(grams) < 10 && Math.abs(grams) > 0;
  const formatted = formatNumber(grams, {
    maximumFractionDigits: useDecimal ? 1 : 0,
    ...(locale ? { locale } : {}),
  });
  return `${formatted} g`;
}

export interface FormatMassOptions {
  readonly precision?: 'load' | 'bodyweight' | 'e1rm';
  readonly locale?: string;
}

/**
 * Formats a mass stored in canonical `kg` into `kg` or `lb` per D1 `content.md` §2.1:
 * - `load`: up to 2 decimals without trailing `.0` (`62.5 kg`, `80 kg`)
 * - `bodyweight`: always 1 decimal (`78.4 kg`, `172.8 lb`)
 * - `e1rm`: rounded to 0.5 kg / 1 lb
 */
export function formatMass(kg: number, unit: MassUnit, options: FormatMassOptions = {}): string {
  const { precision = 'load', locale } = options;
  const raw = unit === 'lb' ? kgToLb(kg) : kg;

  if (precision === 'bodyweight') {
    const val = roundBodyWeight(raw);
    return `${formatNumber(val, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      ...(locale ? { locale } : {}),
    })} ${unit}`;
  }

  if (precision === 'e1rm') {
    const val = unit === 'lb' ? roundLb(raw) : roundKg(raw);
    return `${formatNumber(val, {
      maximumFractionDigits: unit === 'lb' ? 0 : 1,
      ...(locale ? { locale } : {}),
    })} ${unit}`;
  }

  return `${formatNumber(raw, {
    maximumFractionDigits: 2,
    ...(locale ? { locale } : {}),
  })} ${unit}`;
}

/** Formats a stored-as-entered mass `Measure` without conversion drift or trailing `.0`. */
export function formatMeasureMass(measure: Measure<MassUnit>, locale?: string): string {
  return `${formatNumber(measure.value, {
    maximumFractionDigits: 2,
    ...(locale ? { locale } : {}),
  })} ${measure.unit}`;
}

/** Formats a body length stored in canonical `cm` into `cm` or `in` (1 decimal). */
export function formatLength(cm: number, unit: LengthUnit, locale?: string): string {
  const raw = unit === 'in' ? cmToIn(cm) : cm;
  return `${formatNumber(raw, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    ...(locale ? { locale } : {}),
  })} ${unit}`;
}

/** Formats liquid volume stored in canonical `ml` into `ml` or `fl oz` (whole units). */
export function formatVolume(ml: number, unit: VolumeUnit, locale?: string): string {
  const raw = unit === 'floz' ? mlToFlOz(ml) : ml;
  const label = unit === 'floz' ? 'fl oz' : 'ml';
  return `${formatNumber(Math.round(raw), {
    maximumFractionDigits: 0,
    ...(locale ? { locale } : {}),
  })} ${label}`;
}

/** Formats a cardio distance stored in canonical `m` into `m`, `km` (2 dec), or `mi` (2 dec). */
export function formatDistance(meters: number, unit: DistanceUnit, locale?: string): string {
  if (unit === 'm') {
    return `${formatNumber(Math.round(meters), {
      maximumFractionDigits: 0,
      ...(locale ? { locale } : {}),
    })} m`;
  }
  const raw = unit === 'mi' ? mToMi(meters) : meters / 1000;
  return `${formatNumber(raw, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...(locale ? { locale } : {}),
  })} ${unit}`;
}

/** Formats a duration in seconds as `m:ss`, `h:mm:ss`, or summary minutes (`42 min`). */
export function formatDuration(
  totalSeconds: number,
  mode: 'countdown' | 'elapsed' | 'summary' = 'countdown',
): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  if (mode === 'summary') {
    const minutes = Math.round(clamped / 60);
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const remMin = minutes % 60;
    return remMin === 0 ? `${hours} h` : `${hours} h ${remMin} min`;
  }
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const secStr = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secStr}`;
  }
  return `${minutes}:${secStr}`;
}

/** Formats an estimate with its ± range (e.g. `2,725 ± 85 kcal/day`). */
export function formatUncertainty(
  value: number,
  sd: number,
  unitLabel: string,
  locale?: string,
): string {
  const numOpts: FormatNumberOptions = {
    maximumFractionDigits: 0,
    ...(locale ? { locale } : {}),
  };
  return `${formatNumber(Math.round(value), numOpts)} ${PLUS_MINUS} ${formatNumber(Math.round(Math.abs(sd)), numOpts)} ${unitLabel}`;
}
