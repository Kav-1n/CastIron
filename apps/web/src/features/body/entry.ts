import {
  isDay,
  type BodyMetricKind,
  type Day,
  type LengthUnit,
  type MassUnit,
} from '@castiron/core/schema';
import { isWeightOutlier } from '@castiron/core/body';
import { cmToIn, inToCm, kgToLb, lbToKg } from '@castiron/core/units';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';

/** Length kinds in the order the measurements panel lists them. */
export const LENGTH_KINDS = ['waist', 'hips', 'chest', 'neck', 'arm', 'thigh', 'calf'] as const;
export type LengthKind = (typeof LENGTH_KINDS)[number];

/** Every non-weight kind in display order: body fat first, then the circumferences. */
export const MEASURE_KINDS = ['bodyFat', ...LENGTH_KINDS] as const;
export type MeasureKind = (typeof MEASURE_KINDS)[number];

export const KIND_LABELS: Readonly<Record<BodyMetricKind, string>> = {
  weight: 'Weight',
  bodyFat: 'Body fat',
  waist: 'Waist',
  hips: 'Hips',
  chest: 'Chest',
  neck: 'Neck',
  arm: 'Arm',
  thigh: 'Thigh',
  calf: 'Calf',
};

export type EntryUnit = MassUnit | LengthUnit | 'percent';

export function isLengthKind(kind: BodyMetricKind): kind is LengthKind {
  return (LENGTH_KINDS as readonly string[]).includes(kind);
}

/** The unit a kind is entered in, from the user's unit settings. */
export function unitForKind(
  kind: BodyMetricKind,
  units: { readonly mass: MassUnit; readonly length: LengthUnit },
): EntryUnit {
  if (kind === 'weight') return units.mass;
  if (kind === 'bodyFat') return 'percent';
  return units.length;
}

/**
 * What a typed value may be, in kilograms, percent or centimetres. `parseDecimal` accepts `1.234,5` as 1234.5
 * (a valid grouped number), so this plausibility check is what rejects it: nobody weighs 1,234.5 kg.
 */
export const PLAUSIBLE = {
  weightKg: { min: 20, max: 500 },
  bodyFatPct: { min: 2, max: 70 },
  lengthCm: { min: 15, max: 300 },
} as const;

export interface Range {
  readonly min: number;
  readonly max: number;
}

/** The plausible range of `kind` expressed in `unit`. */
export function plausibleRange(kind: BodyMetricKind, unit: EntryUnit): Range {
  if (kind === 'weight') {
    const r = PLAUSIBLE.weightKg;
    return unit === 'lb' ? { min: kgToLb(r.min), max: kgToLb(r.max) } : r;
  }
  if (kind === 'bodyFat') return PLAUSIBLE.bodyFatPct;
  const r = PLAUSIBLE.lengthCm;
  return unit === 'in' ? { min: cmToIn(r.min), max: cmToIn(r.max) } : r;
}

export type EntryResult =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly error: 'empty' | 'invalid' | 'range' };

/** Reads a typed value in the locale's decimal style and checks it is plausible for the kind and unit. */
export function parseEntry(
  kind: BodyMetricKind,
  text: string,
  unit: EntryUnit,
  locale?: string,
): EntryResult {
  const parsed = parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) });
  if (!parsed.ok) return parsed;
  const range = plausibleRange(kind, unit);
  // Two decimals is finer than any scale or tape; it also removes float noise (72.5 stays 72.5).
  const value = Math.round(parsed.value * 100) / 100;
  if (!Number.isFinite(value) || value < range.min || value > range.max) {
    return { ok: false, error: 'range' };
  }
  return { ok: true, value };
}

/** Pre-fills a field: locale decimal separator, no grouping, at most two decimals. */
export function formatForInput(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 2 }).format(
    value,
  );
}

/** Field-level message for a failed entry. */
export function entryErrorMessage(
  kind: BodyMetricKind,
  error: 'empty' | 'invalid' | 'range',
  unit: EntryUnit,
  locale?: string,
): string {
  const label = KIND_LABELS[kind].toLowerCase();
  if (error === 'empty') return `Enter a ${label}.`;
  if (error === 'invalid') return `Enter a number, like ${formatForInput(72.5, locale)}.`;
  const range = plausibleRange(kind, unit);
  const fmt = (n: number) => formatForInput(Math.round(n * 10) / 10, locale);
  const suffix = unit === 'percent' ? '%' : ` ${unit}`;
  return `Enter a ${label} between ${fmt(range.min)}${suffix} and ${fmt(range.max)}${suffix}.`;
}

/** Entered mass converted to kilograms (stored values keep their entered unit). */
export function massToKg(value: number, unit: string): number {
  return unit === 'lb' ? lbToKg(value) : value;
}

export function lengthToCm(value: number, unit: string): number {
  return unit === 'in' ? inToCm(value) : value;
}

/** A stored value expressed in the unit the sheet is entering (a row saved in lb edits in kg when the setting moved). */
export function valueInUnit(
  row: {
    readonly kind: BodyMetricKind;
    readonly measure: { readonly value: number; readonly unit: string };
  },
  entryUnit: EntryUnit,
): number {
  const { value, unit } = row.measure;
  if (row.kind === 'weight') {
    const kg = massToKg(value, unit);
    return entryUnit === 'lb' ? Math.round(kgToLb(kg) * 100) / 100 : Math.round(kg * 100) / 100;
  }
  if (row.kind === 'bodyFat') return value;
  const cm = lengthToCm(value, unit);
  return entryUnit === 'in' ? Math.round(cmToIn(cm) * 100) / 100 : Math.round(cm * 100) / 100;
}

export interface OutlierCheck {
  readonly weightKg: number;
  readonly trendKg: number;
  /** Positive when the entry is above the trend. */
  readonly diffKg: number;
}

/**
 * The outlier prompt's trigger: core's `isWeightOutlier` against the latest trend value. The very first weigh-in
 * (no trend yet) never prompts.
 */
export function checkOutlier(
  value: number,
  unit: string,
  latestTrendKg: number | undefined,
): OutlierCheck | null {
  if (latestTrendKg === undefined) return null;
  const weightKg = massToKg(value, unit);
  if (!isWeightOutlier(weightKg, latestTrendKg)) return null;
  return { weightKg, trendKg: latestTrendKg, diffKg: weightKg - latestTrendKg };
}

/** `HH:MM` for a time input from an epoch. */
export function timeInputOf(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local `day` + `HH:MM` as an epoch, or `null` when either is malformed. */
export function loggedAtOf(day: string, time: string): number | null {
  if (!isDay(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const at = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
  return Number.isFinite(at) && at >= 0 ? at : null;
}

export type { Day };
