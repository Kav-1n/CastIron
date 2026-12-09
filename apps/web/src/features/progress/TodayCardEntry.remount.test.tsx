import { screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshDb, stubCanvas, stubMatchMedia } from './test/helpers';
import { renderInRouter } from './test/render';
import { TodayCardEntry } from './TodayCardEntry';

const SKELETON = '[role="status"][aria-label="Loading progress"]';
const CARD = '[data-testid="today-progress"]';

/** Records, after every DOM change, whether the card slot held the card, the skeleton, or neither. */
function watchSlot(): { readonly states: string[]; readonly stop: () => void } {
  const states: string[] = [];
  const sample = () => {
    const state = document.querySelector(CARD)
      ? 'card'
      : document.querySelector(SKELETON)
        ? 'skeleton'
        : 'empty';
    if (states.at(-1) !== state) states.push(state);
  };
  const observer = new MutationObserver(sample);
  observer.observe(document.body, { childList: true, subtree: true });
  return {
    states,
    stop: () => {
      observer.disconnect();
    },
  };
}

describe('Today card entry loading (Q3-0 follow-up)', () => {
  beforeAll(async () => {
    await import('./lazyPages');
    await import('./TodayCard');
  }, 180_000);

  beforeEach(async () => {
    stubCanvas();
    stubMatchMedia();
    await freshDb();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('goes from skeleton straight to the card, then paints the card at once on a remount', async () => {
    const firstWatch = watchSlot();
    const first = renderInRouter(<TodayCardEntry />);
    await screen.findByTestId('today-progress');
    firstWatch.stop();
    // One suspension: no empty frame between the two chunk levels (lazyPages, then TodayCard).
    const shown = firstWatch.states.slice(firstWatch.states.findIndex((s) => s !== 'empty'));
    expect(shown).not.toContain('empty');
    expect(shown.at(-1)).toBe('card');
    first.unmount();

    // Back to Today: the module keeps its resolved lazy(), so the skeleton never shows again.
    const secondWatch = watchSlot();
    renderInRouter(<TodayCardEntry />);
    await screen.findByTestId('today-progress');
    secondWatch.stop();
    expect(secondWatch.states).not.toContain('skeleton');
  });
});
