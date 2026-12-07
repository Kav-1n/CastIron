/**
 * Set ordering helpers (ARCHITECTURE §4.9 `sets.order`, B6a deliverable 5 & fix round item 3).
 *
 * - Suggested (planned) rows own reserved order values `(i + 1) * ORDER_STEP` (`1000, 2000, ...`),
 *   and "Add set" appends at the next multiple of `ORDER_STEP` strictly above every visible row.
 * - Rows inserted between existing rows take the midpoint of their visible neighbours.
 * - Warm-ups are placed strictly before the first visible row (planned or stored).
 * - When repeated insertions between two rows exhaust IEEE-754 double precision (~53 bisections),
 *   `insertOrderWithRebalance` spreads ONLY the non-reserved items inside that one gap so records
 *   on reserved orders keep their exact reserved order values.
 */

export const ORDER_STEP = 1000;
export const WARMUP_ORDER_STEP = 100;

export interface OrderedItem {
  readonly id: string;
  readonly order: number;
}

export interface RebalanceResult {
  readonly newOrder: number;
  readonly rebalanced: readonly OrderedItem[];
}

/** Reserved order value for the `index`-th (0-based) planned suggestion row. */
export function reservedOrderForIndex(index: number): number {
  return (index + 1) * ORDER_STEP;
}

/** Next multiple of `ORDER_STEP` strictly above every visible row's order. */
export function nextAppendOrder(visibleOrders: readonly number[]): number {
  let maxOrder = 0;
  for (const order of visibleOrders) {
    if (Number.isFinite(order) && order > maxOrder) {
      maxOrder = order;
    }
  }
  return (Math.floor(maxOrder / ORDER_STEP) + 1) * ORDER_STEP;
}

/**
 * Generates `count` strictly ascending order values placed strictly before `firstVisibleOrder`
 * (planned or stored), avoiding any collision with reserved multiples of `ORDER_STEP`.
 */
export function warmupOrdersBefore(firstVisibleOrder: number | null, count: number): number[] {
  if (count <= 0) return [];
  const anchor = firstVisibleOrder ?? ORDER_STEP;
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(anchor - (count - i) * WARMUP_ORDER_STEP);
  }
  return out;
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
 * in a sorted list.
 *
 * When midpoint precision is exhausted:
 * - If `reservedOrders` is provided (or any boundary items are reserved), spreads ONLY the
 *   non-reserved items inside the enclosing reserved gap `(leftAnchor, rightAnchor)` so
 *   records sitting on reserved orders keep their exact order values.
 * - Otherwise renumbers the whole list cleanly with `ORDER_STEP` spacing.
 */
export function insertOrderWithRebalance(
  existingSorted: readonly OrderedItem[],
  insertIndex: number,
  reservedOrders?: ReadonlySet<number>,
): RebalanceResult {
  const clamped = Math.max(0, Math.min(existingSorted.length, insertIndex));
  const before = clamped > 0 ? (existingSorted[clamped - 1]?.order ?? null) : null;
  const after = clamped < existingSorted.length ? (existingSorted[clamped]?.order ?? null) : null;

  const direct = orderBetween(before, after);
  if (direct !== null) {
    return { newOrder: direct, rebalanced: [] };
  }

  // Gap-only rebalance preserving reserved orders.
  if (reservedOrders && reservedOrders.size > 0) {
    let leftAnchorIdx = -1;
    for (let i = clamped - 1; i >= 0; i -= 1) {
      const item = existingSorted[i];
      if (item !== undefined && reservedOrders.has(item.order)) {
        leftAnchorIdx = i;
        break;
      }
    }

    let rightAnchorIdx = existingSorted.length;
    for (let i = clamped; i < existingSorted.length; i += 1) {
      const item = existingSorted[i];
      if (item !== undefined && reservedOrders.has(item.order)) {
        rightAnchorIdx = i;
        break;
      }
    }

    const gapItems = existingSorted.slice(leftAnchorIdx + 1, rightAnchorIdx);
    const localInsert = clamped - (leftAnchorIdx + 1);
    const totalInGap = gapItems.length + 1;
    const leftBound = leftAnchorIdx >= 0 ? (existingSorted[leftAnchorIdx]?.order ?? null) : null;
    const rightBound =
      rightAnchorIdx < existingSorted.length
        ? (existingSorted[rightAnchorIdx]?.order ?? null)
        : null;

    const rebalanced: OrderedItem[] = [];
    let newOrder = ORDER_STEP;

    const orderAtSlot = (slotIdx: number): number => {
      if (leftBound !== null && rightBound !== null) {
        return leftBound + ((rightBound - leftBound) * (slotIdx + 1)) / (totalInGap + 1);
      }
      if (leftBound !== null) {
        return leftBound + (slotIdx + 1) * ORDER_STEP;
      }
      if (rightBound !== null) {
        return rightBound - (totalInGap - slotIdx) * ORDER_STEP;
      }
      return (slotIdx + 1) * ORDER_STEP;
    };

    let slotIdx = 0;
    for (let i = 0; i <= gapItems.length; i += 1) {
      if (i === localInsert) {
        newOrder = orderAtSlot(slotIdx);
        slotIdx += 1;
      }
      const item = gapItems[i];
      if (item !== undefined) {
        rebalanced.push({ id: item.id, order: orderAtSlot(slotIdx) });
        slotIdx += 1;
      }
    }
    return { newOrder, rebalanced };
  }

  // Fallback: renumber cleanly with ORDER_STEP gaps.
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
