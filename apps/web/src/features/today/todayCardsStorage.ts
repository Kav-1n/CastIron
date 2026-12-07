import {
  readJsonStorage,
  removeStorage,
  subscribeDeviceKey,
  writeJsonStorage,
} from '@/lib/storage';
import type { TodayCardContribution } from '@/app/contributions';

export interface TodayCardsPreference {
  readonly order: readonly string[];
  readonly hidden: readonly string[];
}

export const EMPTY_TODAY_CARDS_PREF: TodayCardsPreference = {
  order: [],
  hidden: [],
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function readTodayCardsPreference(): TodayCardsPreference {
  const raw = readJsonStorage<unknown>('castiron.today.cards', null);
  if (!raw || typeof raw !== 'object') return EMPTY_TODAY_CARDS_PREF;
  const obj = raw as Record<string, unknown>;
  const order = isStringArray(obj.order) ? obj.order : [];
  const hidden = isStringArray(obj.hidden) ? obj.hidden : [];
  return { order, hidden };
}

export function writeTodayCardsPreference(pref: TodayCardsPreference): void {
  writeJsonStorage('castiron.today.cards', {
    order: [...pref.order],
    hidden: [...pref.hidden],
  });
}

export function resetTodayCardsPreference(): void {
  removeStorage('castiron.today.cards');
}

export function subscribeTodayCardsPreference(listener: () => void): () => void {
  return subscribeDeviceKey('castiron.today.cards', listener);
}

export const TODAY_NOTICE_ORDER_LIMIT = 20;

/** True when a Today card belongs to the pinned notice tier (`order < 20`). */
export function isTodayNoticeCard(card: Pick<TodayCardContribution, 'order'>): boolean {
  return card.order < TODAY_NOTICE_ORDER_LIMIT;
}

export interface ResolvedTodayCard {
  readonly card: TodayCardContribution;
  readonly hidden: boolean;
}

/**
 * Resolves contributed Today cards against device-local `{ order, hidden }` preferences (TD-1):
 * - Notice cards (`order < 20`) always resolve ahead of all other cards, sorted stably by `order`
 *   (ties keep contributed order); their saved positions in `pref.order` are ignored.
 * - Unknown card ids in `pref.order` / `pref.hidden` are ignored.
 * - Non-notice cards present in `pref.order` keep their saved relative order.
 * - Non-notice cards missing from `pref.order` are placed after ordered cards in their contributed `order`.
 * - Hidden flags are kept as stored for every card, including notices.
 */
export function resolveTodayCards(
  contributed: readonly TodayCardContribution[],
  pref: TodayCardsPreference,
): readonly ResolvedTodayCard[] {
  const byId = new Map<string, TodayCardContribution>();
  for (const card of contributed) {
    byId.set(card.id, card);
  }

  const hiddenSet = new Set(pref.hidden.filter((id) => byId.has(id)));
  const notices = contributed
    .filter((card) => isTodayNoticeCard(card))
    .sort((a, b) => a.order - b.order);

  const ordered: TodayCardContribution[] = [...notices];
  const placed = new Set<string>(notices.map((card) => card.id));

  for (const id of pref.order) {
    const card = byId.get(id);
    if (card && !placed.has(id)) {
      ordered.push(card);
      placed.add(id);
    }
  }

  const remaining = contributed
    .filter((card) => !placed.has(card.id))
    .sort((a, b) => a.order - b.order);

  for (const card of remaining) {
    ordered.push(card);
  }

  return ordered.map((card) => ({
    card,
    hidden: hiddenSet.has(card.id),
  }));
}

/** Returns a new order array with `id` shifted by one slot up or down. */
export function moveTodayCard(
  currentOrder: readonly string[],
  id: string,
  direction: 'up' | 'down',
): string[] {
  const index = currentOrder.indexOf(id);
  if (index === -1) return [...currentOrder];
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= currentOrder.length) return [...currentOrder];
  const next = [...currentOrder];
  const current = next[index];
  const swap = next[target];
  if (current === undefined || swap === undefined) return next;
  next[index] = swap;
  next[target] = current;
  return next;
}

/** Returns a new hidden array with `id` toggled on or off. */
export function toggleTodayCardHidden(
  currentHidden: readonly string[],
  id: string,
  visible: boolean,
): string[] {
  const filtered = currentHidden.filter((item) => item !== id);
  return visible ? filtered : [...filtered, id];
}
