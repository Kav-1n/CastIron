import type { ResolvedTodayCard } from './todayCardsStorage';

export type TodayCardRegion = 'main' | 'rail';

/**
 * Today-owned placement map for the desktop rail (`>= 1200 px`, `--breakpoint-rail: 75rem`).
 * Kept in `features/today` so feature `index.ts` contributions never carry layout knowledge.
 */
export const TODAY_RAIL_CARD_IDS: ReadonlySet<string> = new Set([
  'body.weightTrend',
  'progress-summary',
]);

export function todayCardRegion(cardId: string): TodayCardRegion {
  return TODAY_RAIL_CARD_IDS.has(cardId) ? 'rail' : 'main';
}

export interface PartitionedTodayCards {
  readonly main: readonly ResolvedTodayCard[];
  readonly rail: readonly ResolvedTodayCard[];
}

/** Splits visible Today cards into main-column and right-rail streams while keeping user order in each. */
export function partitionTodayCards(
  cards: readonly ResolvedTodayCard[],
): PartitionedTodayCards {
  const main: ResolvedTodayCard[] = [];
  const rail: ResolvedTodayCard[] = [];
  for (const entry of cards) {
    if (todayCardRegion(entry.card.id) === 'rail') {
      rail.push(entry);
    } else {
      main.push(entry);
    }
  }
  return { main, rail };
}
