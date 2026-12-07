/**
 * Per-workout local `meta` storage for dismissed reserved planned-row orders (B6a fix round, item 3).
 *
 * Stored in Dexie's local-only `meta` table under key `training.dismissedOrders.<workoutId>`
 * (value: `Record<slotKey, number[]>`), so dismissed suggestions survive page reloads and are
 * cleared on workout finish, discard, or delete (and restored on Undo).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from '@/db';

const META_PREFIX = 'training.dismissedOrders.';
const EMPTY_SET: ReadonlySet<number> = new Set();

export type DismissedOrdersMap = Readonly<Record<string, readonly number[]>>;

export function dismissedOrdersMetaKey(workoutId: string): string {
  return `${META_PREFIX}${workoutId}`;
}

function parseDismissedMap(raw: unknown): Record<string, number[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number[]> = {};
  for (const [slotKey, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const nums = list.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    if (nums.length > 0) {
      out[slotKey] = [...new Set(nums)].sort((a, b) => a - b);
    }
  }
  return out;
}

export async function getDismissedOrdersMap(workoutId: string): Promise<Record<string, number[]>> {
  const row = await getDb().meta.get(dismissedOrdersMetaKey(workoutId));
  return parseDismissedMap(row?.value);
}

export async function setDismissedOrdersMap(
  workoutId: string,
  map: DismissedOrdersMap,
): Promise<void> {
  const key = dismissedOrdersMetaKey(workoutId);
  const cleaned = parseDismissedMap(map);
  if (Object.keys(cleaned).length === 0) {
    await getDb().meta.delete(key);
  } else {
    await getDb().meta.put({ key, value: cleaned });
  }
}

export async function dismissPlannedOrder(
  workoutId: string,
  slotKey: string,
  order: number,
): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.meta, async () => {
    const map = await getDismissedOrdersMap(workoutId);
    const existing = map[slotKey] ?? [];
    if (existing.includes(order)) return;
    map[slotKey] = [...existing, order].sort((a, b) => a - b);
    await setDismissedOrdersMap(workoutId, map);
  });
}

export async function undismissPlannedOrder(
  workoutId: string,
  slotKey: string,
  order: number,
): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.meta, async () => {
    const map = await getDismissedOrdersMap(workoutId);
    const existing = map[slotKey];
    if (!existing || !existing.includes(order)) return;
    const next = existing.filter((n) => n !== order);
    const updated: Record<string, number[]> = {};
    for (const [key, val] of Object.entries(map)) {
      if (key === slotKey) {
        if (next.length > 0) updated[key] = next;
      } else {
        updated[key] = val;
      }
    }
    await setDismissedOrdersMap(workoutId, updated);
  });
}

export async function clearDismissedOrdersForSlot(
  workoutId: string,
  slotKey: string,
): Promise<readonly number[]> {
  const db = getDb();
  return db.transaction('rw', db.meta, async () => {
    const map = await getDismissedOrdersMap(workoutId);
    const prev = map[slotKey] ?? [];
    if (prev.length === 0) return [];
    const updated: Record<string, number[]> = {};
    for (const [key, val] of Object.entries(map)) {
      if (key !== slotKey) updated[key] = val;
    }
    await setDismissedOrdersMap(workoutId, updated);
    return prev;
  });
}

export async function restoreDismissedOrdersForSlot(
  workoutId: string,
  slotKey: string,
  orders: readonly number[],
): Promise<void> {
  if (orders.length === 0) return;
  const db = getDb();
  await db.transaction('rw', db.meta, async () => {
    const map = await getDismissedOrdersMap(workoutId);
    map[slotKey] = [...new Set([...(map[slotKey] ?? []), ...orders])].sort((a, b) => a - b);
    await setDismissedOrdersMap(workoutId, map);
  });
}

export async function clearDismissedOrders(workoutId: string): Promise<Record<string, number[]>> {
  const db = getDb();
  return db.transaction('rw', db.meta, async () => {
    const prev = await getDismissedOrdersMap(workoutId);
    if (Object.keys(prev).length > 0) {
      await db.meta.delete(dismissedOrdersMetaKey(workoutId));
    }
    return prev;
  });
}

export function useDismissedOrders(workoutId: string, slotKey: string): ReadonlySet<number> {
  const set = useLiveQuery(async (): Promise<ReadonlySet<number>> => {
    const map = await getDismissedOrdersMap(workoutId);
    const list = map[slotKey];
    return list && list.length > 0 ? new Set(list) : EMPTY_SET;
  }, [workoutId, slotKey]);
  return set ?? EMPTY_SET;
}
