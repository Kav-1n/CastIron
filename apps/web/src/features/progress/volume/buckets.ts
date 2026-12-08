/**
 * Volume buckets for the muscle map and table. The ranges are contiguous and half-open, so a fractional total
 * (a secondary muscle counts 0.5 of a set) always lands in exactly one bucket:
 * `0` → 0, `0 < x ≤ 5.5` → 1, `5.5 < x ≤ 10` → 2, `10 < x ≤ 20` → 3, `> 20` → 4.
 */
import { VOLUME_RULE } from '@castiron/core/training';

export type VolumeBucket = 0 | 1 | 2 | 3 | 4;

/** The lower edge of the marked target band (6 sets) and its upper edge (20). */
export const TARGET_BAND = {
  from: VOLUME_RULE.greenBand[0],
  to: VOLUME_RULE.greenBand[1],
} as const;

export function volumeBucket(sets: number): VolumeBucket {
  if (!(sets > 0)) return 0;
  if (sets <= 5.5) return 1;
  if (sets <= 10) return 2;
  if (sets <= TARGET_BAND.to) return 3;
  return 4;
}

/** `MuscleMap` heat values (0–1) that land in the map's own tiers 0–4 (`<.25`, `<.5`, `<.75`, else). */
const HEAT_BY_BUCKET: Readonly<Record<VolumeBucket, number>> = {
  0: 0,
  1: 0.1,
  2: 0.35,
  3: 0.6,
  4: 0.9,
};

export function bucketHeat(bucket: VolumeBucket): number {
  return HEAT_BY_BUCKET[bucket];
}

/** True inside the marked 6–20 band. */
export function inTargetBand(sets: number): boolean {
  return sets >= TARGET_BAND.from && sets <= TARGET_BAND.to;
}

/** Freshness (0–100) as heat: the more fatigued, the hotter. 100 fresh is bucket 0. */
export function freshnessBucket(freshPercent: number): VolumeBucket {
  const fatigue = 100 - freshPercent;
  if (!(fatigue > 0.5)) return 0;
  if (fatigue <= 25) return 1;
  if (fatigue <= 50) return 2;
  if (fatigue <= 75) return 3;
  return 4;
}
