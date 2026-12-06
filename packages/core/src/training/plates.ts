import { toKg, type MassUnit, type Measure } from '../schema/common.ts';
import { kgToLb } from '../units/units.ts';

export const STANDARD_PLATES = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5, 0.25],
  lb: [45, 35, 25, 10, 5, 2.5, 1.25],
} as const;
const TICKS_PER_UNIT = 1_000_000_000;
export interface PlateStock {
  weight: Measure<MassUnit>;
  pairs: number;
}
type Selection = { count: number; index: number; pairs: number; previous: Selection | null };

function mostAtCurrentSize(selection: Selection | null, index: number): number {
  let count = 0;
  for (let node = selection; node?.index === index; node = node.previous) count += node.pairs;
  return count;
}

function convert(amount: Measure<MassUnit>, unit: MassUnit) {
  return amount.unit === unit ? amount.value : unit === 'kg' ? toKg(amount) : kgToLb(amount.value);
}

/** Closest load with balanced sides. Ties go lighter, then use fewer plates for the same load. */
export function plateLoad(
  target: Measure<MassUnit>,
  bar: Measure<MassUnit>,
  stock: readonly PlateStock[],
  collar?: Measure<MassUnit> | null,
) {
  const unit = target.unit;
  const base = convert(bar, unit) + 2 * (collar == null ? 0 : convert(collar, unit));
  const goal = (target.value - base) * (TICKS_PER_UNIT / 2);
  if (
    ![target.value, bar.value, collar?.value ?? 0].every(
      (value) => Number.isFinite(value) && value >= 0,
    ) ||
    !Number.isFinite(base) ||
    Math.abs(goal) > Number.MAX_SAFE_INTEGER / 4
  )
    return null;
  const plates = stock
    .map(({ weight, pairs }) => ({
      weight,
      ticks: Math.round(convert(weight, unit) * TICKS_PER_UNIT),
      pairs,
    }))
    .sort((a, b) => a.ticks - b.ticks);
  if (
    plates.some(
      (plate) =>
        !Number.isSafeInteger(plate.ticks) ||
        plate.ticks <= 0 ||
        !Number.isSafeInteger(plate.pairs) ||
        plate.pairs < 0,
    )
  )
    return null;
  // Any optimal sum above the target can overshoot by at most its largest plate.
  const bound = Math.min(
    Number.MAX_SAFE_INTEGER,
    Math.max(0, goal) + Math.max(0, ...plates.map((p) => p.ticks)),
  );
  const sums = new Map<number, Selection | null>([[0, null]]);
  if (goal > 0)
    for (const [index, plate] of plates.entries()) {
      let remaining = Math.min(plate.pairs, Math.floor(bound / plate.ticks));
      for (let chunk = 1; remaining > 0; chunk *= 2) {
        const pairs = Math.min(chunk, remaining);
        remaining -= pairs;
        // Each binary bundle may be used once. Snapshot both keys and back pointers.
        for (const [sum, previous] of [...sums]) {
          const next = sum + pairs * plate.ticks;
          if (next > bound) continue;
          const count = (previous?.count ?? 0) + pairs;
          const existing = sums.get(next);
          if (
            existing === undefined ||
            (existing !== null &&
              (count < existing.count ||
                (count === existing.count &&
                  pairs + mostAtCurrentSize(previous, index) > mostAtCurrentSize(existing, index))))
          ) {
            sums.set(next, { count, index, pairs, previous });
          }
        }
      }
    }
  let best = 0;
  let below: number | null = goal >= 0 ? 0 : null;
  let above: number | null = goal <= 0 ? 0 : null;
  const epsilonTicks = 1;
  for (const sum of sums.keys()) {
    if (sum <= goal + epsilonTicks && (below === null || sum > below)) below = sum;
    if (sum >= goal - epsilonTicks && (above === null || sum < above)) above = sum;
    const gap = Math.abs(sum - goal);
    const bestGap = Math.abs(best - goal);
    if (gap < bestGap - epsilonTicks || (Math.abs(gap - bestGap) <= epsilonTicks && sum < best))
      best = sum;
  }
  const counts = new Map<number, number>();
  for (let pick = sums.get(best); pick; pick = pick.previous) {
    counts.set(pick.index, (counts.get(pick.index) ?? 0) + pick.pairs);
  }
  const perSide = plates
    .flatMap(({ weight }, index) => {
      const count = counts.get(index);
      return count === undefined ? [] : [{ weight, count }];
    })
    .reverse();
  const loadFor = (ticks: number) => base + 2 * (ticks / TICKS_PER_UNIT);
  return {
    load: { value: loadFor(best), unit },
    perSide,
    exact: Math.abs(best - goal) <= epsilonTicks,
    below: below === null ? null : loadFor(below),
    above: above === null ? null : loadFor(above),
  };
}
