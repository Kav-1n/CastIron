/**
 * When Today shows its main column (TODAY-STILL). Cards above "Today's workout" read their data at different times and
 * each changes height when it does, so the column is shown in one frame, once every card down to that one has read.
 * A card still reading at the deadline (a slow or failed read) takes its place below "Today's workout" for this visit,
 * where its height moves nothing above; the next visit puts it back.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TODAY_START_CARD_ID } from './layout';
import type { ResolvedTodayCard } from './todayCardsStorage';

export const TODAY_REVEAL_DEADLINE_MS = 3000;

export interface CardsReveal {
  /** The main column in the order to draw it. */
  readonly cards: readonly ResolvedTodayCard[];
  readonly shown: boolean;
  readonly onReady: (id: string) => void;
}

export function useCardsReveal(cards: readonly ResolvedTodayCard[]): CardsReveal {
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  const [expired, setExpired] = useState(false);
  /** The cards moved down, set once when the column is shown; `null` until then. */
  const [late, setLate] = useState<ReadonlySet<string> | null>(null);

  const onReady = useCallback((id: string) => {
    setReady((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);

  const start = cards.findIndex((entry) => entry.card.id === TODAY_START_CARD_ID);
  const missing = cards
    .slice(0, start + 1)
    .filter((entry) => entry.card.awaitsData === true && !ready.has(entry.card.id))
    .map((entry) => entry.card.id);

  if (late === null && (missing.length === 0 || expired)) {
    setLate(new Set(missing.filter((id) => id !== TODAY_START_CARD_ID)));
  }
  const shown = late !== null;

  useEffect(() => {
    if (shown) return;
    const timer = setTimeout(() => {
      setExpired(true);
    }, TODAY_REVEAL_DEADLINE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown]);

  const ordered = useMemo(() => {
    if (!late?.size) return cards;
    const rest = cards.filter((entry) => !late.has(entry.card.id));
    const at = rest.findIndex((entry) => entry.card.id === TODAY_START_CARD_ID) + 1 || rest.length;
    return [...rest.slice(0, at), ...cards.filter((e) => late.has(e.card.id)), ...rest.slice(at)];
  }, [cards, late]);

  return { cards: ordered, shown, onReady };
}
