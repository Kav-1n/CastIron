/**
 * Set ordering helpers (ARCHITECTURE §4.9 `sets.order`, B6a deliverable 5 & review item 2).
 *
 * New sets take the midpoint of their neighbours' `order` values. When repeated insertions
 * between the same two rows exhaust IEEE-754 double precision (~53 consecutive bisections),
 * `insertOrderWithRebalance` renumbers the slot's sets cleanly with a 1,000-unit step so
 * strict monotonic ordering is always preserved.
 */

export const ORDER_STEP = 1000;

export interface OrderedItem {
  readonly id: string;
  readonly order: number;
}

export interface RebalanceResult {
  readonly newOrder: number;
  readonly rebalanced: readonly OrderedItem[];
}

/**
 * Returns a finite number strictly between `before` and `after`, or `null` if IEEE-754
 * floating-point precision can no longer represent a value strictly between them.
 */
export function orderBetween(before: number | null, after: number | null): number | null {
  if (before === null && after === null) return ORDER_STEP;
  if (before === null) {
    const candidate = (after as number) - ORDER_STEP;
    return Number.isFinite(candidate) && candidate < (after as number) ? candidate : null;
  }
  if (after === null) {
    const candidate = before + ORDER_STEP;
    return Number.isFinite(candidate) && candidate > before ? candidate : null;
  }
  if (!(before < after)) return null;
  const mid = before + (after - before) / 2;
  if (Number.isFinite(mid) && mid > before && mid < after) {
    return mid;
  }
  return null;
}

/**
 * Computes the `order` for an item inserted at `insertIndex` (0..existingSorted.length)
 * in a sorted list. When midpoint precision is exhausted, returns `rebalanced` updates
 * for the existing items so every item (including the new one) is spaced by `ORDER_STEP`.
 */
export function insertOrderWithRebalance(
  existingSorted: readonly OrderedItem[],
  insertIndex: number,
): RebalanceResult {
  const clamped = Math.max(0, Math.min(existingSorted.length, insertIndex));
  const before = clamped > 0 ? (existingSorted[clamped - 1]?.order ?? null) : null;
  const after = clamped < existingSorted.length ? (existingSorted[clamped]?.order ?? null) : null;

  const direct = orderBetween(before, after);
  if (direct !== null) {
    return { newOrder: direct, rebalanced: [] };
  }

  // Precision exhausted between neighbours: renumber cleanly with ORDER_STEP gaps.
  const rebalanced: OrderedItem[] = [];
  let slot = 1;
  let newOrder = ORDER_STEP;
  for (let i = 0; i <= existingSorted.length; i += 1) {
    if (i === clamped) {
      newOrder = slot * ORDER_STEP;
      slot += 1;
    }
    const item = existingSorted[i];
    if (item !== undefined) {
      rebalanced.push({ id: item.id, order: slot * ORDER_STEP });
      slot += 1;
    }
  }
  return { newOrder, rebalanced };
}
