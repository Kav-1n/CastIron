import { describe, expect, it } from 'vitest';
import { backLinkForReturnTo, libraryHref } from './href';

describe('libraryHref', () => {
  it('is the bare tab path with no params', () => {
    expect(libraryHref('foods', null, {})).toBe('/food/library/foods');
    expect(libraryHref('recipes', 'new', {})).toBe('/food/library/recipes/new');
  });

  it('skips empty and undefined values', () => {
    expect(libraryHref('meals', null, { q: '', archived: undefined })).toBe('/food/library/meals');
  });

  it('encodes each value exactly once, including a nested returnTo', () => {
    const returnTo = '/food/2026-01-02?x=1&y=a b';
    const href = libraryHref('foods', 'new', { name: 'Mac & cheese', returnTo });
    expect(href).toBe(
      `/food/library/foods/new?name=Mac%20%26%20cheese&returnTo=${encodeURIComponent(returnTo)}`,
    );
    const parsed = new URL(href, 'https://app.test').searchParams;
    expect(parsed.get('returnTo')).toBe(returnTo);
    expect(parsed.get('name')).toBe('Mac & cheese');
  });

  it('keeps the creator params in a stable order', () => {
    const href = libraryHref('foods', 'new', {
      returnTo: '/food/x',
      fixEntryId: '11111111-1111-4111-8111-111111111111',
      barcode: '123',
      name: 'n',
      archived: '1',
      q: 'oat',
    });
    expect(
      href
        .split('?')[1]
        ?.split('&')
        .map((part) => part.split('=')[0]),
    ).toEqual(['q', 'archived', 'name', 'barcode', 'fixEntryId', 'returnTo']);
  });
});

describe('backLinkForReturnTo', () => {
  it('labels Add food, Scanner, Ask AI, and Food diary return targets', () => {
    expect(backLinkForReturnTo('/food/2026-12-06/add?meal=breakfast')).toEqual({
      label: 'Add food',
      ariaLabel: 'Back to Add food',
    });
    expect(backLinkForReturnTo('/food/2026-12-06/scan?section=lunch')).toEqual({
      label: 'Scanner',
      ariaLabel: 'Back to Scanner',
    });
    expect(backLinkForReturnTo('/food/2026-12-06/ask-ai')).toEqual({
      label: 'Ask AI',
      ariaLabel: 'Back to Ask AI',
    });
    expect(backLinkForReturnTo('/food/2026-12-06')).toEqual({
      label: 'Food diary',
      ariaLabel: 'Back to Food diary',
    });
    expect(backLinkForReturnTo('/food')).toEqual({
      label: 'Food diary',
      ariaLabel: 'Back to Food diary',
    });
  });

  it('labels food-library section return targets and falls back cleanly for other paths', () => {
    expect(backLinkForReturnTo('/food/library/foods?q=oats')).toEqual({
      label: 'Custom foods',
      ariaLabel: 'Back to Custom foods',
    });
    expect(backLinkForReturnTo('/food/library/recipes')).toEqual({
      label: 'Recipes',
      ariaLabel: 'Back to Recipes',
    });
    expect(backLinkForReturnTo('/food/library/meals/')).toEqual({
      label: 'Saved meals',
      ariaLabel: 'Back to Saved meals',
    });
    expect(backLinkForReturnTo('/food/custom-flow?x=1#top')).toEqual({
      label: 'Back',
      ariaLabel: 'Back to previous page',
    });
  });
});
