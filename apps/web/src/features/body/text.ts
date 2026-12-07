import type { LengthUnit, MassUnit } from '@castiron/core/schema';
import type { PhotoPose } from '@/db';
import { dateFromDay, type Day } from '@/lib/dates';
import { formatLength, formatMass, formatNumber, formatSignedNumber } from '@/lib/format';
import { kgToLb } from '@castiron/core/units';
import type { BodyMetricRow, TrendPoint } from './data';
import { lengthToCm, massToKg, type OutlierCheck } from './entry';

export type { LengthUnit, MassUnit };

/** Body weight to one decimal in the user's unit (`78.4 kg`). */
export function weightText(kg: number, unit: MassUnit, locale?: string): string {
  return formatMass(kg, unit, { precision: 'bodyweight', ...(locale ? { locale } : {}) });
}

/** Signed rate with a true minus and two decimals (`−0.35 kg/wk`), per content.md §2.1. */
export function weeklyRateText(rateKg: number, unit: MassUnit, locale?: string): string {
  const value = unit === 'lb' ? kgToLb(rateKg) : rateKg;
  return `${formatSignedNumber(value, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...(locale ? { locale } : {}),
  })} ${unit}/wk`;
}

/**
 * The chart's plain-English summary: `Trend 81.4 kg, down 0.3 kg in 7 days`. Neutral on purpose: no projection,
 * no verdict (WB-1).
 */
export function trendSummary(
  latest: TrendPoint | undefined,
  weeklyRateKg: number | null,
  unit: MassUnit,
  locale?: string,
): string {
  if (!latest) return '';
  const base = `Trend ${weightText(latest.trendKg, unit, locale)}`;
  if (weeklyRateKg === null) return base;
  const amount = unit === 'lb' ? kgToLb(Math.abs(weeklyRateKg)) : Math.abs(weeklyRateKg);
  const rounded = Math.round(amount * 10) / 10;
  if (rounded === 0) return `${base}, no change in 7 days`;
  const shown = formatNumber(rounded, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    ...(locale ? { locale } : {}),
  });
  return `${base}, ${weeklyRateKg < 0 ? 'down' : 'up'} ${shown} ${unit} in 7 days`;
}

/** The outlier prompt's sentence (BD-1). */
export function outlierMessage(check: OutlierCheck, unit: MassUnit, locale?: string): string {
  const diff = weightText(Math.abs(check.diffKg), unit, locale);
  const direction = check.diffKg > 0 ? 'above' : 'below';
  return (
    `${weightText(check.weightKg, unit, locale)} is ${diff} ${direction} your recent trend ` +
    `(${weightText(check.trendKg, unit, locale)}). Is this right, or would you like to exclude it from your trend?`
  );
}

export const POSE_LABELS: Readonly<Record<PhotoPose, string>> = {
  front: 'Front',
  side: 'Side',
  back: 'Back',
  other: 'Other',
};

/** `December 1, 2026` for the device locale. */
export function longDate(day: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(dateFromDay(day));
}

/** Short grid caption, `Dec 1 · Front`. */
export function photoCaption(day: Day, pose: PhotoPose, locale?: string): string {
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(
    dateFromDay(day),
  );
  return `${date} · ${POSE_LABELS[pose]}`;
}

/** Accessible name of a photo button: `Front photo, December 1, 2026`. */
export function photoLabel(day: Day, pose: PhotoPose, locale?: string): string {
  return `${POSE_LABELS[pose]} photo, ${longDate(day, locale)}`;
}

/** A stored measurement shown in the user's units. Weights go through kilograms, lengths through centimetres. */
export function metricValueText(
  row: Pick<BodyMetricRow, 'kind' | 'measure'>,
  units: { readonly mass: MassUnit; readonly length: LengthUnit },
  locale?: string,
): string {
  const { value, unit } = row.measure;
  if (row.kind === 'weight') return weightText(massToKg(value, unit), units.mass, locale);
  if (row.kind === 'bodyFat') {
    return `${formatNumber(value, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      ...(locale ? { locale } : {}),
    })}%`;
  }
  return formatLength(lengthToCm(value, unit), units.length, locale);
}

export const COPY = {
  emptyWeight:
    "Log your first weigh-in. Once you have a few days logged, Castiron draws a smooth trend line so normal daily water shifts don't distract you.",
  numbersLightWeight:
    'Weight numbers are hidden while Numbers-light is on. You can still log a weigh-in.',
  readOnly: 'Update Castiron to edit this',
  weighInSaved: 'Weigh-in saved',
  photosPrivacy:
    'Photos stay on this device and are never synced. Include them in backups via Export & Import.',
  photoUnreadable: "This image couldn't be read.",
  storageFull:
    'Not enough browser storage to save this photo. Export and free space in Settings → Storage.',
} as const;
