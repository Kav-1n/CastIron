import { useSyncExternalStore } from 'react';
import type { ResolvedTodayCard } from './todayCardsStorage';

/** The card with "Start". Nothing may move it once it can be seen. */
export const TODAY_START_CARD_ID = 'training';

export type TodayCardRegion = 'main' | 'rail';

/**
 * Today-owned list of notice card IDs (`order < 20`) whose heights boot may reserve (A5).
 * Verified against the feature contribution registries by unit test so IDs cannot drift.
 */
export const TODAY_NOTICE_CARD_IDS = [
  'targets.lowIntake',
  'targets.setup',
  'checkin.due',
  'settings.install',
  'account.kitCheck',
] as const;

export type TodayNoticeCardId = (typeof TODAY_NOTICE_CARD_IDS)[number];

/**
 * Today-owned placement map for the desktop rail (`>= 1200 px`, `--breakpoint-rail: 75rem`).
 * Kept in `features/today` so feature `index.ts` contributions never carry layout knowledge.
 */
export type TodayRailCardId = 'body.weightTrend' | 'progress-summary';

export const TODAY_RAIL_CARD_IDS: ReadonlySet<TodayRailCardId> = new Set<TodayRailCardId>([
  'body.weightTrend',
  'progress-summary',
]);

export const RAIL_MEDIA_QUERY = '(min-width: 75rem)';

function railMql(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(RAIL_MEDIA_QUERY)
    : null;
}

function getIsRailSnapshot(): boolean {
  return railMql()?.matches ?? false;
}

function subscribeIsRail(listener: () => void): () => void {
  const mql = railMql();
  if (!mql) return () => {};
  mql.addEventListener('change', listener);
  return () => {
    mql.removeEventListener('change', listener);
  };
}

/**
 * Reactive `(min-width: 75rem)` media-query hook matching Tailwind's `rail:` breakpoint (`1200 px`).
 * Reads `matchMedia` synchronously on the first render so desktop never flips post-mount (no CLS)
 * and phone/tablet keep a single user-ordered card list.
 */
export function useIsRail(): boolean {
  return useSyncExternalStore(subscribeIsRail, getIsRailSnapshot, () => false);
}

export function todayCardRegion(cardId: string): TodayCardRegion {
  return TODAY_RAIL_CARD_IDS.has(cardId as TodayRailCardId) ? 'rail' : 'main';
}

export interface PartitionedTodayCards {
  readonly main: readonly ResolvedTodayCard[];
  readonly rail: readonly ResolvedTodayCard[];
}

/** Splits visible Today cards into main-column and right-rail streams while keeping user order in each. */
export function partitionTodayCards(cards: readonly ResolvedTodayCard[]): PartitionedTodayCards {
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
