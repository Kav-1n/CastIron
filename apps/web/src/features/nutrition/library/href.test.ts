import { describe, expect, it } from 'vitest';
import { libraryHref } from './href';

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
    expect(href.split('?')[1]?.split('&').map((part) => part.split('=')[0])).toEqual([
      'q',
      'archived',
      'name',
      'barcode',
      'fixEntryId',
      'returnTo',
    ]);
  });
});
