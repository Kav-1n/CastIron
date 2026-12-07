import { weightTrend, type WeighIn } from '@castiron/core/body';
import { listByDayRange, type CastironDb } from '@/db';
import { massToKg } from './entry';
import type { BodyMetricRow, WeightTrendValue } from './data';

/*
 * The compute step of the cached weight trend. It lives in its own module so the eager feature entry
 * (`index.ts`, which re-exports `useWeightTrend`) loads it with a dynamic import instead of carrying the
 * smoothing maths in the initial route (ARCHITECTURE §3, 200 KB budget).
 */

const ALL_DAYS_FROM = '0000-01-01';
const ALL_DAYS_TO = '9999-12-31';

/** A stored weigh-in as the trend maths wants it, or `null` for a row it cannot read (for example a newer shape). */
export function weighInOf(row: BodyMetricRow): WeighIn | null {
  if (row.kind !== 'weight') return null;
  const value: unknown = row.measure.value;
  const unit: unknown = row.measure.unit;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  if (unit !== 'kg' && unit !== 'lb') return null;
  return { day: row.day, weightKg: massToKg(value, unit), excludeFromTrend: row.excludeFromTrend };
}

/** Reads every live weigh-in and smooths it. */
export async function computeWeightTrend(db: CastironDb): Promise<WeightTrendValue> {
  const rows = await listByDayRange('bodyMetrics', ALL_DAYS_FROM, ALL_DAYS_TO, {}, db);
  const entries: WeighIn[] = [];
  for (const row of rows) {
    const entry = weighInOf(row);
    if (entry) entries.push(entry);
  }
  return { points: weightTrend(entries) };
}
