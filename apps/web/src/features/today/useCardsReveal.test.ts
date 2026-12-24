import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedTodayCard } from './todayCardsStorage';
import { TODAY_REVEAL_DEADLINE_MS, useCardsReveal } from './useCardsReveal';

const entry = (id: string, awaitsData = true): ResolvedTodayCard => ({
  card: { id, title: id, order: 20, Component: () => null, awaitsData },
  hidden: false,
});

const CARDS = [entry('notice'), entry('nutrition'), entry('training'), entry('body')];
const ids = (cards: readonly ResolvedTodayCard[]) => cards.map(({ card }) => card.id);

describe('useCardsReveal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the column once every card down to "Today\'s workout" has read, and no sooner', () => {
    const { result } = renderHook(() => useCardsReveal(CARDS));
    act(() => {
      result.current.onReady('notice');
      result.current.onReady('training');
    });
    expect(result.current.shown).toBe(false);
    act(() => {
      result.current.onReady('nutrition');
    });
    // "body" stands below and is not waited for.
    expect(result.current.shown).toBe(true);
    expect(ids(result.current.cards)).toEqual(['notice', 'nutrition', 'training', 'body']);
  });

  it('at the deadline shows it with the unread cards below "Today\'s workout", for this visit', () => {
    const { result } = renderHook(() => useCardsReveal(CARDS));
    act(() => {
      result.current.onReady('nutrition');
    });
    act(() => {
      vi.advanceTimersByTime(TODAY_REVEAL_DEADLINE_MS - 1);
    });
    expect(result.current.shown).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.shown).toBe(true);
    expect(ids(result.current.cards)).toEqual(['nutrition', 'training', 'notice', 'body']);
    act(() => {
      result.current.onReady('notice');
    });
    expect(ids(result.current.cards)).toEqual(['nutrition', 'training', 'notice', 'body']);
  });

  it('shows the column at the deadline when "Today\'s workout" itself is still reading', () => {
    const { result } = renderHook(() => useCardsReveal(CARDS));
    act(() => {
      vi.advanceTimersByTime(TODAY_REVEAL_DEADLINE_MS);
    });
    expect(result.current.shown).toBe(true);
    expect(ids(result.current.cards)).toEqual(['training', 'notice', 'nutrition', 'body']);
  });

  it('waits for nothing when "Today\'s workout" is hidden', () => {
    const cards = [entry('nutrition'), entry('body')];
    const { result } = renderHook(() => useCardsReveal(cards));
    expect(result.current.shown).toBe(true);
  });
});
