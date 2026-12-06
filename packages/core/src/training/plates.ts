import { toKg, type MassUnit, type Measure } from '../schema/common.ts';
import { kgToLb } from '../units/units.ts';

export const STANDARD_PLATES = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5, 0.25],
  lb: [45, 35, 25, 10, 5, 2.5, 1.25],
} as const;
/** Mixed-unit search estimate and synchronous work bound (science.md §12). */
export const PLATE_SEARCH = { ticksPerUnit: 20, maxStates: 12_000 } as const;
export interface PlateStock {
  weight: Measure<MassUnit>;
  pairs: number;
}
type Selection = {
  count: number;
  index: number;
  pairs: number;
  previous: Selection | null;
  actualPerSide: number;
};

function mostAtCurrentSize(selection: Selection | null, index: number): number {
  let count = 0;
  for (let node = selection; node?.index === index; node = node.previous) count += node.pairs;
  return count;
}

function convert(amount: Measure<MassUnit>, unit: MassUnit) {
  return amount.unit === unit ? amount.value : unit === 'kg' ? toKg(amount) : kgToLb(amount.value);
}

/**
 * Closest balanced load for standard single-unit inventories when the search runs to completion.
 * Mixed kg/lb inventories are estimated on a 0.05 target-unit grid. The review's enumeration
 * found up to about 0.14 kg of extra error for mixed inventory. Ties favor the lighter load,
 * then fewer plates at the same load.
 */
export function plateLoad(
  target: Measure<MassUnit>,
  bar: Measure<MassUnit>,
  stock: readonly PlateStock[],
  collar?: Measure<MassUnit> | null,
) {
  const unit = target.unit;
  const base = convert(bar, unit) + 2 * (collar == null ? 0 : convert(collar, unit));
  const ticksPerUnit = PLATE_SEARCH.ticksPerUnit;
  const goal = (target.value - base) * (ticksPerUnit / 2);
  if (
    ![target.value, bar.value, collar?.value ?? 0].every(
      (value) => Number.isFinite(value) && value >= 0,
    ) ||
    !Number.isFinite(base) ||
    Math.abs(goal) > Number.MAX_SAFE_INTEGER / 4
  )
    return null;
  const plates = stock
    .map(({ weight, pairs }) => {
      const converted = convert(weight, unit);
      return { weight, converted, ticks: Math.max(1, Math.round(converted * ticksPerUnit)), pairs };
    })
    .sort((a, b) => a.ticks - b.ticks);
  if (
    plates.some(
      (plate) =>
        !Number.isSafeInteger(plate.ticks) ||
        !(plate.converted > 0) ||
        !Number.isSafeInteger(plate.pairs) ||
        plate.pairs < 0,
    )
  )
    return null;
  // Any optimal sum above the target can overshoot by at most its largest plate.
  const bound = Math.min(
    Number.MAX_SAFE_INTEGER,
    Math.ceil(Math.max(0, goal)) + Math.max(0, ...plates.map((p) => p.ticks)),
  );
  const sums = new Map<number, Selection | null>([[0, null]]);
  let searchCapped = false;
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
          // When the cap is reached, retain the best candidates found and still improve existing states.
          if (existing === undefined && sums.size >= PLATE_SEARCH.maxStates) {
            searchCapped = true;
            continue;
          }
          if (
            existing === undefined ||
            (existing !== null &&
              (count < existing.count ||
                (count === existing.count &&
                  pairs + mostAtCurrentSize(previous, index) > mostAtCurrentSize(existing, index))))
          ) {
            sums.set(next, {
              count,
              index,
              pairs,
              previous,
              actualPerSide: (previous?.actualPerSide ?? 0) + pairs * plate.converted,
            });
          }
        }
      }
    }
  let best: Selection | null = null;
  let bestLoad = base;
  let below: number | null = null;
  let above: number | null = null;
  const tolerance = 1e-8;
  for (const selection of sums.values()) {
    const load = base + 2 * (selection?.actualPerSide ?? 0);
    if (!Number.isFinite(load)) continue;
    if (load <= target.value + tolerance && (below === null || load > below)) below = load;
    if (load >= target.value - tolerance && (above === null || load < above)) above = load;
    const gap = Math.abs(load - target.value);
    const bestGap = Math.abs(bestLoad - target.value);
    if (
      gap < bestGap - tolerance ||
      (Math.abs(gap - bestGap) <= tolerance && load < bestLoad - tolerance)
    ) {
      best = selection;
      bestLoad = load;
    }
  }
  const counts = new Map<number, number>();
  for (let pick = best; pick; pick = pick.previous) {
    counts.set(pick.index, (counts.get(pick.index) ?? 0) + pick.pairs);
  }
  const perSide = plates
    .flatMap(({ weight }, index) => {
      const count = counts.get(index);
      return count === undefined ? [] : [{ weight, count }];
    })
    .reverse();
  return {
    load: { value: bestLoad, unit },
    perSide,
    exact: Math.abs(bestLoad - target.value) <= tolerance,
    below,
    above,
    stateCount: sums.size,
    searchCapped,
  };
}
