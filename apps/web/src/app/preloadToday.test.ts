import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTodayCardsPreference, writeTodayCardsPreference } from '@/features/today';
import { preloadToday } from './preloadToday';
import { appRegistry, type AppRegistry } from './registry';

function desktop(matches: boolean): void {
  vi.stubGlobal('matchMedia', () => ({ matches }));
}

function serviceWorker(controller: object | null): void {
  Object.defineProperty(navigator, 'serviceWorker', { value: { controller }, configurable: true });
}

beforeEach(() => {
  desktop(false);
  serviceWorker({});
});

afterEach(() => {
  resetTodayCardsPreference();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('app/preloadToday (PERF-START)', () => {
  it('every Today card in the app has a preload', () => {
    expect(appRegistry.todayCards.length).toBeGreaterThan(0);
    const missing = appRegistry.todayCards.filter((card) => !card.preload).map((card) => card.id);
    expect(missing).toEqual([]);
  });

  it.each([
    [
      'no worker controls the page yet (first visit)',
      () => {
        serviceWorker(null);
      },
    ],
    [
      'service workers are unsupported',
      () => {
        Reflect.deleteProperty(navigator, 'serviceWorker');
      },
    ],
  ])('preloads nothing when %s', (_name, arrange) => {
    arrange();
    const preload = vi.fn(() => Promise.resolve());
    const registry = {
      todayCards: [{ id: 'shown', title: 'shown', order: 20, Component: () => null, preload }],
    } as unknown as AppRegistry;

    preloadToday(undefined, registry);
    preloadToday(new Set(['shown']), registry);
    expect(preload).not.toHaveBeenCalled();
  });

  it('preloads the cards Today shows, then only the hinted notices', () => {
    const preload = () => vi.fn(() => Promise.resolve());
    const [shown, hidden, hinted, unhinted] = [preload(), preload(), preload(), preload()];
    const Component = () => null;
    const card = (id: string, order: number, fn: () => Promise<void>) => ({
      id,
      title: id,
      order,
      Component,
      preload: fn,
    });
    const registry = {
      todayCards: [
        card('hinted', 5, hinted),
        card('unhinted', 10, unhinted),
        card('shown', 20, shown),
        card('hidden', 30, hidden),
      ],
    } as unknown as AppRegistry;
    writeTodayCardsPreference({ order: [], hidden: ['hidden'] });

    preloadToday(undefined, registry);
    expect(shown).toHaveBeenCalledTimes(1);
    expect(hidden).not.toHaveBeenCalled();
    expect(hinted).not.toHaveBeenCalled();

    preloadToday(new Set(['hinted']), registry);
    expect(hinted).toHaveBeenCalledTimes(1);
    expect(unhinted).not.toHaveBeenCalled();
    expect(shown).toHaveBeenCalledTimes(1);
  });
});
