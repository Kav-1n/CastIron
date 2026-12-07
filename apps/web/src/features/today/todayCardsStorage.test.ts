import { describe, expect, it } from 'vitest';
import type { TodayCardContribution } from '@/app/contributions';
import {
  EMPTY_TODAY_CARDS_PREF,
  TODAY_NOTICE_ORDER_LIMIT,
  isTodayNoticeCard,
  moveTodayCard,
  resolveTodayCards,
  toggleTodayCardHidden,
} from './todayCardsStorage';

const Dummy = () => null;

function makeCard(id: string, title: string, order: number): TodayCardContribution {
  return { id, title, order, Component: Dummy };
}

describe('features/today/todayCardsStorage', () => {
  it('treats order < 20 as a notice card (19 is a notice, 20 is not)', () => {
    expect(TODAY_NOTICE_ORDER_LIMIT).toBe(20);
    expect(isTodayNoticeCard({ order: 10 })).toBe(true);
    expect(isTodayNoticeCard({ order: 19 })).toBe(true);
    expect(isTodayNoticeCard({ order: 20 })).toBe(false);
    expect(isTodayNoticeCard({ order: 30 })).toBe(false);
  });

  it('pins notices ahead of non-notice cards even when saved last or missing from saved order', () => {
    const noticeLate = makeCard('notice.late', 'Late notice', 15);
    const noticeEarlyA = makeCard('notice.earlyA', 'Early notice A', 10);
    const noticeEarlyB = makeCard('notice.earlyB', 'Early notice B', 10);
    const nutrition = makeCard('card.nutrition', 'Nutrition', 20);
    const workout = makeCard('card.workout', "Today's workout", 30);
    const weight = makeCard('card.weight', 'Weight trend', 40);

    // Notice saved last, another notice missing from saved order, unknown id present,
    // and non-notice cards reordered (workout before nutrition, weight missing -> appended).
    const resolved = resolveTodayCards(
      [nutrition, noticeLate, noticeEarlyA, workout, noticeEarlyB, weight],
      {
        order: ['card.workout', 'unknown.card', 'card.nutrition', 'notice.late', 'notice.earlyB'],
        hidden: ['notice.earlyA', 'unknown.hidden', 'card.weight'],
      },
    );

    expect(resolved.map((entry) => entry.card.id)).toEqual([
      'notice.earlyA',
      'notice.earlyB',
      'notice.late',
      'card.workout',
      'card.nutrition',
      'card.weight',
    ]);
    expect(resolved.map((entry) => entry.hidden)).toEqual([true, false, false, false, false, true]);
  });

  it('resolves notices by order when preference is empty and keeps non-notice order', () => {
    const cards = [
      makeCard('card.weekly', 'Weekly summary', 50),
      makeCard('notice.checkin', 'Weekly check-in', 10),
      makeCard('card.nutrition', 'Nutrition', 20),
    ];

    const resolved = resolveTodayCards(cards, EMPTY_TODAY_CARDS_PREF);
    expect(resolved.map((entry) => entry.card.id)).toEqual([
      'notice.checkin',
      'card.nutrition',
      'card.weekly',
    ]);
    expect(resolved.every((entry) => !entry.hidden)).toBe(true);
  });

  it('preserves moveTodayCard and toggleTodayCardHidden behaviour', () => {
    expect(moveTodayCard(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveTodayCard(['a', 'b', 'c'], 'b', 'down')).toEqual(['a', 'c', 'b']);
    expect(moveTodayCard(['a', 'b', 'c'], 'a', 'up')).toEqual(['a', 'b', 'c']);
    expect(moveTodayCard(['a', 'b', 'c'], 'c', 'down')).toEqual(['a', 'b', 'c']);
    expect(moveTodayCard(['a', 'b', 'c'], 'missing', 'up')).toEqual(['a', 'b', 'c']);

    expect(toggleTodayCardHidden(['a'], 'b', false)).toEqual(['a', 'b']);
    expect(toggleTodayCardHidden(['a', 'b'], 'b', false)).toEqual(['a', 'b']);
    expect(toggleTodayCardHidden(['a', 'b'], 'a', true)).toEqual(['b']);
  });
});
